import {configured,getSession,json,ORIGIN,production,type Env,type SessionData} from './mangaAuth';
import {JOURNAL_ID,parseJournalFields,parseJournalRecord,journalFields,type JournalRecord} from '../../src/domain/journal';
import {parseImportCandidates,previewCandidates,type ImportCandidate} from '../../src/domain/journalImport';
import {parseBackupEntries,recoveryPreview} from '../../src/domain/journalBackup';
import {JOURNAL_PATH,readPersonal,savePersonal,requireWrite,PersonalStoreError} from './personalStore';
interface Context {request:Request;env:Env&{JOURNAL_DB?:unknown}}
interface Receipt {id:string;count:number}
interface State {schemaVersion:1;version:number;entries:JournalRecord[];receipts:Receipt[]}
const MAX_RECORDS=10000,MAX_RECEIPTS=10000;
const empty=():State=>({schemaVersion:1,version:0,entries:[],receipts:[]});
const validVersion=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<Number.MAX_SAFE_INTEGER;
export function parseState(raw:unknown):State{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid Journal state');
 const x=raw as Record<string,unknown>;
 if(Object.keys(x).sort().join(',')!=='entries,receipts,schemaVersion,version'||x.schemaVersion!==1||!validVersion(x.version)||!Array.isArray(x.receipts)||x.receipts.length>MAX_RECEIPTS)throw Error('Invalid Journal state');
 const ids=new Set<string>();
 const receipts=x.receipts.map(r=>{
  if(!r||typeof r!=='object'||Object.keys(r).sort().join(',')!=='count,id'||typeof r.id!=='string'||!/^(?:backup:)?[a-f0-9]{64}$/.test(r.id)||ids.has(r.id)||!Number.isSafeInteger(r.count)||r.count<1||r.count>50)throw Error('Invalid receipt');
  ids.add(r.id);return {id:r.id as string,count:r.count as number};
 });
 const entries=parseBackupEntries(x.entries,MAX_RECORDS).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 if(x.version===0&&(entries.length||receipts.length))throw Error('Invalid empty version');
 return {schemaVersion:1,version:x.version,entries,receipts};
}
const error=(message:string,status:number)=>json({error:message},status);
const failure=(e:unknown)=>e instanceof PersonalStoreError?error(e.message,e.status):error('Private Hugging Face storage unavailable; reload before retrying',503);
async function authenticate({request,env}:Context,marker='journal'):Promise<SessionData|Response>{
 if(!production(request))return error('Journal is production-only',403);
 if(!configured(env))return error('Owner authentication unavailable',503);
 const session=await getSession(request,env);if(!session)return error('Sign in with Hugging Face',401);
 // Do not silently strand an unexpected previous D1 deployment.
 if(env.JOURNAL_DB)return error('Previous database binding detected; review migration before switching storage',503);
 if(request.method!=='GET'&&(request.headers.get('Origin')!==ORIGIN||request.headers.get('X-Taiyou-Request')!==marker||request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase()!=='application/json'))return error('Same-origin Journal request required',403);
 return session;
}
async function input(request:Request):Promise<Record<string,unknown>>{
 if(Number(request.headers.get('Content-Length')||0)>65536||!request.body)throw Error('Invalid body');
 const reader=request.body.getReader();let size=0,text='';const decoder=new TextDecoder('utf-8',{fatal:true});
 try{while(true){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>65536)throw Error('Body too large');text+=decoder.decode(r.value,{stream:true});}text+=decoder.decode();}
 catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
 const raw:unknown=JSON.parse(text);if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid body');return raw as Record<string,unknown>;
}
const read=(session:SessionData)=>readPersonal(session,JOURNAL_PATH,parseState,empty);
async function write(session:SessionData,parent:string,state:State,entries:JournalRecord[],receipt?:Receipt){
 if(entries.length>MAX_RECORDS||state.receipts.length+(receipt?1:0)>MAX_RECEIPTS)throw new PersonalStoreError(413,'Journal storage limit reached; export a backup.');
 await savePersonal(session,JOURNAL_PATH,parent,{schemaVersion:1,version:state.version+1,entries,receipts:receipt?[...state.receipts,receipt]:state.receipts},parseState);
}
const linkConflict=(entries:JournalRecord[],record:JournalRecord)=>record.deletedAt===null&&record.libraryMangaId!==null&&entries.some(x=>x.id!==record.id&&x.deletedAt===null&&x.libraryMangaId===record.libraryMangaId);
const newRecord=(fields:ReturnType<typeof parseJournalFields>,now:string)=>parseJournalRecord({...fields,schemaVersion:1,id:'jrn_'+crypto.randomUUID().replace(/-/g,''),revision:1,createdAt:now,updatedAt:now,deletedAt:null});
function page(entries:JournalRecord[],after:string){const matched=entries.filter(x=>x.id>after),shown=matched.slice(0,100);return {entries:shown,nextCursor:matched.length>100?shown.at(-1)!.id:null};}
export async function journalRequest(context:Context,id?:string):Promise<Response>{
 const session=await authenticate(context);if(session instanceof Response)return session;
 const {request}=context,method=request.method;
 if(id!==undefined&&!JOURNAL_ID.test(id))return error('Invalid journal ID',400);
 if(!((id===undefined&&['GET','POST'].includes(method))||(id!==undefined&&['PATCH','DELETE'].includes(method))))return error('Method not allowed',405);
 try{
  if(method==='GET'){
   const q=new URL(request.url).searchParams,after=q.get('after')??'',deleted=q.get('deleted');
   if(after&&!JOURNAL_ID.test(after)||deleted!==null&&deleted!=='true')return error('Invalid list query',400);
   const {value}=await read(session);
   return json({schemaVersion:1,...page(value.entries.filter(x=>(x.deletedAt!==null)===(deleted==='true')),after)});
  }
  requireWrite(session);
  let body;try{body=await input(request);}catch{return error('Invalid Journal request',400);}
  const {parent,value}=await read(session),entries=value.entries;
  if(method==='POST'){
   let fields;try{fields=parseJournalFields(body);}catch{return error('Invalid Journal entry',400);}
   const record=newRecord(fields,new Date().toISOString());
   if(linkConflict(entries,record))return error('Archive link conflict',409);
   await write(session,parent,value,[...entries,record]);return json(record,201);
  }
  const {revision,restore,...patch}=body;
  if(!validVersion(revision)||revision<1)return error('Record revision required',400);
  const previous=entries.find(x=>x.id===id);if(!previous)return error('Journal entry not found',404);
  if(previous.revision!==revision)return error('Record changed; reload before editing',409);
  const now=new Date(Math.max(Date.now(),Date.parse(previous.updatedAt))).toISOString();
  let fields=journalFields(previous),deletedAt=previous.deletedAt;
  if(method==='DELETE'){if(Object.keys(patch).length||restore!==undefined||deletedAt!==null)return error('Invalid deletion',400);deletedAt=now;}
  else if(restore===true){if(Object.keys(patch).length||deletedAt===null)return error('Invalid restoration',400);deletedAt=null;}
  else{if(restore!==undefined||deletedAt!==null||!Object.keys(patch).length)return error('Invalid update',400);try{fields=parseJournalFields({...fields,...patch});}catch{return error('Invalid Journal entry',400);}}
  const record=parseJournalRecord({...fields,schemaVersion:1,id,revision:revision+1,createdAt:previous.createdAt,updatedAt:now,deletedAt});
  if(linkConflict(entries,record))return error('Archive link conflict',409);
  await write(session,parent,value,entries.map(x=>x.id===id?record:x));return json(record);
 }catch(e){return failure(e);}
}
async function digest(value:unknown){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)))),x=>x.toString(16).padStart(2,'0')).join('');}
export async function journalImportRequest(context:Context,action:string):Promise<Response>{
 const session=await authenticate(context);if(session instanceof Response)return session;
 const {request}=context;if(request.method!=='POST'||!['preview','commit'].includes(action))return error('Method not allowed',405);
 let rows:ImportCandidate[],version:unknown;
 try{const body=await input(request);if(Object.keys(body).sort().join(',')!==(action==='preview'?'rows':'rows,version'))throw Error('Invalid request');rows=parseImportCandidates(body.rows);version=body.version;if(action==='commit'&&!validVersion(version))throw Error('Invalid version');}
 catch{return error('Invalid import request',400);}
 try{
  if(action==='commit')requireWrite(session);
  const {parent,value}=await read(session);
  const preview=previewCandidates(rows,value.entries);
  if(action==='preview')return json({version:value.version,rows:preview});
  const id=await digest(rows),receipt=value.receipts.find(x=>x.id===id);
  if(receipt)return json({batchId:id,count:receipt.count,replayed:true});
  if(value.version!==version||preview.some(x=>x.status!=='addition'))return error('Journal changed or title conflict; preview again',409);
  const now=new Date().toISOString();
  await write(session,parent,value,[...value.entries,...rows.map(x=>newRecord(x.fields,now))],{id,count:rows.length});
  return json({batchId:id,count:rows.length,replayed:false},201);
 }catch(e){return failure(e);}
}
export async function journalBackupRequest(context:Context,action:string):Promise<Response>{
 const session=await authenticate(context);if(session instanceof Response)return session;
 const {request}=context;
 if(action==='export'&&request.method==='GET'){
  const q=new URL(request.url).searchParams,after=q.get('after')??'',version=q.get('version');
  if(after&&!JOURNAL_ID.test(after)||after&&version===null||version!==null&&!/^\d+$/.test(version))return error('Invalid backup cursor',400);
  try{const {value}=await read(session);if(version!==null&&Number(version)!==value.version)return error('Journal changed during backup; start again',409);return json({version:value.version,...page(value.entries,after)});}catch(e){return failure(e);}
 }
 if(request.method!=='POST'||!['preview','restore'].includes(action))return error('Method not allowed',405);
 let entries:JournalRecord[],version:unknown;
 try{const body=await input(request);if(Object.keys(body).sort().join(',')!==(action==='preview'?'entries':'entries,version'))throw Error('Invalid request');entries=parseBackupEntries(body.entries,50);version=body.version;if(!entries.length||action==='restore'&&!validVersion(version))throw Error('Invalid batch');}
 catch{return error('Invalid recovery batch',400);}
 try{
  if(action==='restore')requireWrite(session);
  const {parent,value}=await read(session),rows=recoveryPreview(entries,value.entries);
  if(action==='preview')return json({version:value.version,rows});
  const id='backup:'+await digest(entries),receipt=value.receipts.find(x=>x.id===id);
  if(receipt)return json({count:receipt.count,replayed:true});
  if(value.version!==version||rows.some(x=>x.status!=='addition'))return error('Recovery has conflicts; review again',409);
  await write(session,parent,value,[...value.entries,...entries],{id,count:entries.length});return json({count:entries.length,replayed:false},201);
 }catch(e){return failure(e);}
}
