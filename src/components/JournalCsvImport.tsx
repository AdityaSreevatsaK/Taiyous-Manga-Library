import {useEffect,useMemo,useRef,useState,type ChangeEvent} from 'react';
import {IMPORT_COLUMNS,IMPORT_BATCH_LIMIT,parseCsv,suggestMapping,mapCsvRow,previewCandidates,normaliseImportTitle,legacyReadingList,type ImportPolicy,type Mapping,type ImportCandidate,type ImportPreviewRow} from '../domain/journalImport';
import {JOURNAL_STATUSES,type JournalRecord,type JournalStatus} from '../domain/journal';
import type {SheetData} from '../data/journalXlsx';
type Props={records:JournalRecord[];onCommitted:()=>void;onBusyChange?:(busy:boolean)=>void};
type SheetConfig={mapping:Mapping;policy:ImportPolicy};
type ReviewRow=ImportPreviewRow&{sheet:string;physicalRow:number;rawStatus:string;duplicate:boolean};
const labels:Record<(typeof IMPORT_COLUMNS)[number],string>={title:'Title',status:'Reading status',type:'Manga type',publicationStatus:'Publication status',lastReadChapter:'Last-read chapter',authors:'Authors',artists:'Artists',alternativeTitles:'Alternative titles',tags:'Genres / tags',totalChapters:'Total chapters',chaptersRead:'Chapters read',rating:'Rating',favourite:'Favourite',startedOn:'Started on',finishedOn:'Finished on',notes:'Opinion / notes',readingLinks:'Reading links'};
async function post(action:string,body:unknown){
 const res=await fetch('/api/journal/import/'+action,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Taiyou-Request':'journal'},body:JSON.stringify(body)});
 if(!res.ok)throw Error(res.status===409?'The Journal changed. Review remaining entries and try again.':res.status===428?'Reconnect Hugging Face with write access before saving.':res.status===401?'Sign in again.':res.status===503?'Private Hugging Face storage unavailable. Recheck before retrying.':'Import request rejected.');
 return res.json();
}
export default function JournalCsvImport({records,onCommitted,onBusyChange}:Props){
 const [sheets,setSheets]=useState<SheetData[]>([]),[configs,setConfigs]=useState<SheetConfig[]>([]);
 const [sheetIndex,setSheetIndex]=useState(0),[fileName,setFileName]=useState('');
 const [overrides,setOverrides]=useState<Record<number,JournalStatus>>({}),[choices,setChoices]=useState<Record<string,number>>({});
 const [done,setDone]=useState<number[]>([]),[serverConflicts,setServerConflicts]=useState<Record<number,string>>({});
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[progress,setProgress]=useState('');
 const [review,setReview]=useState(false),[showAll,setShowAll]=useState(false);
 const live=useRef(true),running=useRef(false);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 function lock(value:boolean){running.current=value;setBusy(value);onBusyChange?.(value);}
 function resetReview(){setReview(false);setNotice('');}
 async function readFile(event:ChangeEvent<HTMLInputElement>){
  if(running.current)return;
  setSheets([]);setConfigs([]);setFileName('');setDone([]);setOverrides({});setChoices({});setServerConflicts({});setSheetIndex(0);setShowAll(false);setProgress('');resetReview();
  const file=event.target.files?.[0];if(!file)return;lock(true);
  try{
   if(file.size>2*1024*1024)throw Error('Choose an XLSX or CSV file of at most 2 MB.');
   let parsed:SheetData[];
   if(file.name.toLowerCase().endsWith('.xlsx')){const {readJournalXlsx}=await import('../data/journalXlsx');parsed=await readJournalXlsx(await file.arrayBuffer());}
   else if(file.name.toLowerCase().endsWith('.csv'))parsed=[{name:'CSV',...parseCsv(await file.text())}];else throw Error('Choose XLSX or CSV.');
   if(!live.current)return;
   setSheets(parsed);setFileName(file.name);
   setConfigs(parsed.map(s=>{const known=legacyReadingList(s.headers);return {mapping:suggestMapping(s.headers),policy:{blankMeansPlanToRead:known,yellowMeansFavourite:known}};}));
  }catch(e){if(live.current)setNotice(e instanceof Error?e.message:'Could not read spreadsheet');}
  finally{if(live.current)lock(false);}
 }
 const rows=useMemo(()=>{
  let sourceRow=1;
  const mapped:ReviewRow[]=sheets.flatMap((sheet,i)=>sheet.rows.map(row=>{
   const config=configs[i];const uid=++sourceRow;
   if(!config)return {sourceRow:uid,title:'',status:'invalid' as const,reason:'Sheet mapping unavailable',sheet:sheet.name,physicalRow:row.sourceRow,rawStatus:'',duplicate:false};
   const col=config.mapping.status,rawStatus=col===undefined?'':row.cells[col]??'';
   const cells=[...row.cells];if(overrides[uid]&&col!==undefined)cells[col]=overrides[uid]!;
   const result=mapCsvRow({...row,sourceRow:uid,cells},config.mapping,sheet.headers.length,config.policy);
   return {...result,sheet:sheet.name,physicalRow:row.sourceRow,rawStatus,duplicate:false};
  }));
  const groups=new Map<string,ReviewRow[]>();
  for(const x of mapped){const key=normaliseImportTitle(x.title);if(key)groups.set(key,[...(groups.get(key)??[]),x]);}
  // Include all rows (even unresolved rows) in duplicate detection. Never select a
  // different conflicting row on the owner's behalf.
  const selected=mapped.filter(x=>{
   const key=normaliseImportTitle(x.title),group=groups.get(key)??[];
   return x.fields&&(group.length<2||choices[key]===x.sourceRow)&&!done.includes(x.sourceRow)&&!serverConflicts[x.sourceRow];
  });
  const existingKeys=new Set(records.flatMap(x=>[x.title,...x.alternativeTitles].map(normaliseImportTitle)));
  const checked=new Map(previewCandidates(selected.map(x=>({sourceRow:x.sourceRow,fields:x.fields!})),records).map(x=>[x.sourceRow,x]));
  return mapped.map(x=>{
   if(done.includes(x.sourceRow))return x;
   const key=normaliseImportTitle(x.title),group=groups.get(key)??[],duplicate=group.length>1;
   const conflict=serverConflicts[x.sourceRow];
   if(conflict)return {...x,duplicate,status:'conflict' as const,reason:conflict};
   if(existingKeys.has(key))return {...x,duplicate,status:'conflict' as const,reason:'Already in your Journal'};
   if(!x.fields)return {...x,duplicate};
   if(duplicate&&choices[key]!==x.sourceRow)return {...x,duplicate,status:'conflict' as const,reason:choices[key]===undefined?'Choose which duplicate to keep':'Other duplicate selected'};
   const match=checked.get(x.sourceRow);
   return {...x,duplicate,...(match?{status:match.status,reason:match.reason}:{})};
  });
 },[sheets,configs,overrides,choices,records,done,serverConflicts]);
 const doneSet=new Set(done);
 const ready=rows.filter(x=>!doneSet.has(x.sourceRow)&&x.status==='addition'&&x.fields);
 const issues=rows.filter(x=>!doneSet.has(x.sourceRow)&&x.status!=='addition');
 const reviewable=issues.filter(x=>x.status==='invalid'||x.duplicate&&x.reason==='Choose which duplicate to keep');
 const known=sheets.length>0&&sheets.every(s=>legacyReadingList(s.headers));
 const active=sheets[sheetIndex],config=configs[sheetIndex];
 function changeConfig(next:SheetConfig){resetReview();setConfigs(old=>old.map((c,i)=>i===sheetIndex?next:c));setChoices({});setOverrides({});setServerConflicts({});}
 async function commitAll(){
  if(running.current||!review||!ready.length)return;
  const queue:ImportCandidate[]=ready.map(x=>({sourceRow:x.sourceRow,fields:x.fields!}));let imported=0,skipped=0,completed=0;
  lock(true);setNotice('');setProgress('Checking against your cloud Journal…');
  try{
   while(queue.length&&live.current){
    const batch=queue.splice(0,IMPORT_BATCH_LIMIT);
    while(batch.length>1&&new TextEncoder().encode(JSON.stringify({rows:batch,version:0})).length>60*1024)queue.unshift(batch.pop()!);
    if(new TextEncoder().encode(JSON.stringify({rows:batch,version:0})).length>60*1024)throw Error('One entry is too large. Review its fields before importing.');
    const result=await post('preview',{rows:batch}) as {version:number;rows:ImportPreviewRow[]};
    if(!Number.isSafeInteger(result.version)||!Array.isArray(result.rows)||result.rows.length!==batch.length||result.rows.some((row,i)=>row.sourceRow!==batch[i]?.sourceRow||!['addition','conflict'].includes(row.status)))throw Error('Invalid cloud preview response.');
    if(!live.current)break;
    const additions=batch.filter((_,i)=>result.rows[i]!.status==='addition');
    const conflicts=result.rows.filter(x=>x.status==='conflict');
    if(conflicts.length){skipped+=conflicts.length;setServerConflicts(old=>({...old,...Object.fromEntries(conflicts.map(x=>[x.sourceRow,x.reason??'Already in your Journal']))}));}
    if(additions.length){
     const saved=await post('commit',{version:result.version,rows:additions}) as {count:number};
     if(saved.count!==additions.length)throw Error('Unexpected import result. Refresh the Journal before retrying.');
     imported+=saved.count;if(live.current)setDone(old=>[...new Set([...old,...additions.map(x=>x.sourceRow)])]);
    }
    completed+=batch.length;if(live.current)setProgress('Processed '+completed+' of '+(completed+queue.length)+' entries…');
   }
   if(live.current){setNotice('Imported '+imported+' new entries.'+(skipped?' '+skipped+' existing or conflicting entries were skipped.':''));setReview(false);}
  }catch(e){if(live.current){setNotice((imported?imported+' entries saved before stopping. ':'')+(e instanceof Error?e.message:'Import failed'));setReview(false);}}
  finally{if(live.current){setProgress('');lock(false);if(imported)onCommitted();}}
 }
 return <section className="journal-editor journal-simple-import" aria-label="Spreadsheet import">
  <h2>Import your reading list</h2>
  <p>Choose your spreadsheet. We'll detect the columns, check for duplicates and import your reading history without overwriting existing entries.</p>
  <label>Choose XLSX or CSV<input type="file" accept=".xlsx,.csv,text/csv" disabled={busy} onChange={e=>void readFile(e)}/></label>
  {sheets.length>0&&<>
   <p><strong>{fileName}</strong> · {sheets.length} worksheet{sheets.length===1?'':'s'} · {rows.length} manga rows</p>
   {known?<p>Reading list recognised. Both publication and reading status are kept separately. Blank reading status means Plan to Read; yellow titles are favourites. Missing ratings remain unrated.</p>:<p>Columns detected automatically. Adjust them only if needed.</p>}
   <details><summary>Column settings (optional)</summary>
    {sheets.length>1&&<label>Worksheet<select disabled={busy||done.length>0} value={sheetIndex} onChange={e=>setSheetIndex(Number(e.target.value))}>{sheets.map((s,i)=><option key={i} value={i}>{s.name}</option>)}</select></label>}
    {active&&config&&<div className="journal-filters">
     <label className="journal-check"><input type="checkbox" disabled={busy||done.length>0} checked={!!config.policy.blankMeansPlanToRead} onChange={e=>changeConfig({...config,policy:{...config.policy,blankMeansPlanToRead:e.target.checked}})}/>Blank reading status means Plan to Read</label>
     <label className="journal-check"><input type="checkbox" disabled={busy||done.length>0} checked={!!config.policy.yellowMeansFavourite} onChange={e=>changeConfig({...config,policy:{...config.policy,yellowMeansFavourite:e.target.checked}})}/>Yellow title cells mean Favourite (XLSX only)</label>
     {IMPORT_COLUMNS.map(key=><label key={key}>{labels[key]}<select disabled={busy||done.length>0} value={config.mapping[key]??''} onChange={e=>{
      const col=e.target.value===''?undefined:Number(e.target.value);
      const mapping={...config.mapping};if(col!==undefined)for(const k of IMPORT_COLUMNS)if(mapping[k]===col)delete mapping[k];
      mapping[key]=col;changeConfig({...config,mapping});
     }}><option value="">Not mapped</option>{active.headers.map((h,i)=><option key={i} value={i}>{h}</option>)}</select></label>)}
    </div>}
   </details>
   <div className="journal-import-counts" aria-label="Import summary">
    <span><strong>{ready.length}</strong> ready to import</span><span><strong>{issues.length}</strong> skipped / need review</span><span><strong>{done.length}</strong> imported</span>
   </div>
   {reviewable.length>0&&<details><summary>Review {reviewable.length} ambiguous rows (optional)</summary>
    <p>Import the ready entries now, or resolve these first. Nothing here is guessed.</p>
    <div className="journal-import-preview">{reviewable.map(x=><div key={x.sourceRow} className="journal-import-row">
     <strong>{x.title||'(missing title)'}</strong><p>{x.sheet}, row {x.physicalRow} · {x.reason}{x.rawStatus?' · Reading status: '+x.rawStatus:''}</p>
     {x.reason?.includes('reading status needs review')&&<label>Reading status for {x.title}<select disabled={busy} value={overrides[x.sourceRow]??''} onChange={e=>{resetReview();setOverrides(old=>({...old,[x.sourceRow]:e.target.value as JournalStatus}));}}>
      <option value="">Skip for now</option>{JOURNAL_STATUSES.map(s=><option key={s}>{s}</option>)}</select></label>}
     {x.duplicate&&x.fields&&<button type="button" className="secondary" disabled={busy} onClick={()=>{resetReview();setChoices(old=>({...old,[normaliseImportTitle(x.title)]:x.sourceRow}));}}>Keep this version ({x.fields.status}{x.fields.favourite?', favourite':''})</button>}
    </div>)}</div></details>}
   {issues.length>0&&<details><summary>See all skipped / unresolved entries ({issues.length})</summary><div className="journal-import-preview">{issues.map(x=><p key={x.sourceRow}>{x.title||'(missing title)'} · {x.sheet}, row {x.physicalRow} · {x.reason}</p>)}</div></details>}
   <details onToggle={e=>setShowAll(e.currentTarget.open)}><summary>Preview entries ready to import ({ready.length})</summary>
    {showAll&&<div className="journal-import-preview">{ready.map(x=><p key={x.sourceRow}>{x.title} · {x.fields!.status}{x.fields!.favourite?' · Favourite':''}</p>)}</div>}</details>
   <div className="journal-actions">{!review?<button type="button" className="primary" disabled={busy||!ready.length} onClick={()=>{setReview(true);setNotice('');}}>Review import</button>:<>
    <p>Import {ready.length} ready entries from all worksheets? {issues.length} other rows will be left untouched. Cloud checks run automatically.</p>
    <button type="button" className="primary" disabled={busy||!ready.length} onClick={()=>void commitAll()}>Import {ready.length} manga</button>
    <button type="button" className="secondary" disabled={busy} onClick={()=>setReview(false)}>Cancel</button></>}</div>
  </>}
  {progress&&<p role="status">{progress}</p>}
  {notice&&<p role="status">{notice}</p>}{notice.includes('Reconnect Hugging Face')&&<a className="secondary" href="/api/auth/login-write">Reconnect with write access</a>}
 </section>;
}
