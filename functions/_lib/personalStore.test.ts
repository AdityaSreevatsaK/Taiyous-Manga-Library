import {beforeEach,afterEach,describe,expect,it,vi} from 'vitest';
import {ORIGIN,REPO,sessionCookie} from './mangaAuth';
import {journalRequest,journalImportRequest,journalBackupRequest} from './journal';
import {onRequest as synopsis} from '../api/synopsis/[id]';
import {JOURNAL_PATH,synopsisPath} from './personalStore';
const env={HF_REPO_ID:REPO,HF_OWNER_USERNAME:'AdityaSreevatsaK',HF_CLIENT_ID:'synthetic-client',HF_CLIENT_SECRET:'synthetic-secret',SESSION_SECRET:btoa('x'.repeat(32))};
const manga='mng_synthetic_synopsis',path=synopsisPath(manga);
let sha:string,history:Map<string,Map<string,string>>,commits:number,mode:'ok'|'masked'|'public'|'conflict'|'badReadback'|'interrupt'|'unauthorised';
let owner:string,readOnly:string;
const response=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json'}});
function latest(){return history.get(sha)!;}
async function cookie(write:boolean){return (await sessionCookie({owner:env.HF_OWNER_USERNAME,access:'hf_synthetic',expires:Date.now()+600000,scope:'openid profile read-repos'+(write?' write-repos':'')},env)).split(';')[0]!;}
beforeEach(async()=>{
 sha='a'.repeat(40);history=new Map([[sha,new Map()]]);commits=0;mode='ok';owner=await cookie(true);readOnly=await cookie(false);
 vi.stubGlobal('fetch',vi.fn(async(input:string|URL|Request,init?:RequestInit)=>{
  const url=new URL(String(input));expect(url.origin).toBe('https://huggingface.co');
  expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer hf_synthetic');
  if(url.pathname==='/api/datasets/'+REPO)return response({private:mode!=='public',sha});
  const prefix='/datasets/'+REPO+'/resolve/';
  if(url.pathname.startsWith(prefix)){
   const suffix=url.pathname.slice(prefix.length),split=suffix.indexOf('/'),rev=suffix.slice(0,split),key=suffix.slice(split+1);
   const value=history.get(rev)?.get(key);
   if(mode==='masked')return new Response('not found',{status:404});
   if(mode==='badReadback'&&commits>0)return new Response('unexpected bytes');
   return value===undefined?new Response('Entry not found',{status:404,headers:{'X-Error-Code':'EntryNotFound'}}):new Response(value);
  }
  if(url.pathname==='/api/datasets/'+REPO+'/commit/main'){
   expect(init?.method).toBe('POST');expect(init?.redirect).toBe('manual');
   const ops=String(init?.body).trim().split('\n').map(line=>JSON.parse(line));
   expect(ops).toHaveLength(2);expect(ops[0].key).toBe('header');expect(ops[1].key).toBe('file');
   const {parentCommit}=ops[0].value,{path:target,content,encoding}=ops[1].value;
   expect([JOURNAL_PATH,path]).toContain(target);expect(encoding).toBe('utf-8');
   if(mode==='unauthorised')return response({error:'expired'},401);
   if(mode==='conflict'||parentCommit!==sha)return response({error:'conflict'},409);
   const next=new Map(latest());next.set(target,content);sha=(++commits).toString(16).padStart(40,'0');history.set(sha,next);
   if(mode==='interrupt')throw Error('Network interrupted after commit');
   return response({commitOid:sha});
  }
  throw Error('Unexpected provider request');
 }));
});
afterEach(()=>vi.unstubAllGlobals());
function req(route:string,method='GET',body?:unknown,cookieValue=owner,origin=ORIGIN,marker='journal'){
 return new Request(ORIGIN+route,{method,headers:{Cookie:cookieValue,Origin:origin,'Content-Type':'application/json','X-Taiyou-Request':marker},...(body===undefined?{}:{body:JSON.stringify(body)})});
}
async function result(r:Promise<Response>){const v=await r;expect(v.headers.get('Cache-Control')).toContain('no-store');return {status:v.status,body:await v.json()};}
const call=(method='GET',body?:unknown,id?:string,query='',c=owner)=>result(journalRequest({request:req('/api/journal'+(id?'/'+id:'')+query,method,body,c),env},id));
const batch=(action:string,body:unknown)=>result(journalImportRequest({request:req('/api/journal/import/'+action,'POST',body),env},action));
const backup=(action:string,body?:unknown,query='')=>result(journalBackupRequest({request:req('/api/journal/backup/'+action+query,body===undefined?'GET':'POST',body),env},action));
const syn=(method='GET',body?:unknown,c=owner,origin=ORIGIN)=>result(synopsis({request:req('/api/synopsis/'+manga,method,body,c,origin,'synopsis'),env,params:{id:manga}}));
describe('401 contract relied on by the browser to replay a write once',()=>{
 const entry={title:'Test',status:'Reading'},state={revision:0,synopsis:'x'};
 it('rejects an expired session before contacting the provider',async()=>{
  const expired=(await sessionCookie({owner:env.HF_OWNER_USERNAME,access:'hf_synthetic',expires:Date.now()-1000,scope:'read-repos write-repos',refresh:'synthetic-refresh'},env)).split(';')[0]!;
  expect((await call('POST',entry,undefined,'',expired)).status).toBe(401);
  expect((await syn('PUT',state,expired)).status).toBe(401);
  expect((await result(journalImportRequest({request:req('/api/journal/import/commit','POST',{},expired),env},'commit'))).status).toBe(401);
  expect((await result(journalBackupRequest({request:req('/api/journal/backup/restore','POST',{},expired),env},'restore'))).status).toBe(401);
  expect(fetch).not.toHaveBeenCalled();
 });
 it('never reports a provider 401 on a write as a session 401',async()=>{
  mode='unauthorised';
  expect((await call('POST',entry)).status).toBe(428);
  expect((await syn('PUT',state)).status).toBe(428);
 });
});
describe('private HF JSON persistence: actual handlers with synthetic provider',()=>{
 it('only bootstraps explicit missing entries, requires private dataset and write scope, rejects ambiguous 404s and corrupt data',async()=>{
  expect((await call()).body.entries).toEqual([]);
  expect((await call('POST',{title:'Test',status:'Reading'},undefined,'',readOnly)).status).toBe(428);
  expect(commits).toBe(0);
  expect((await syn('PUT',{revision:0,synopsis:'x'},readOnly)).status).toBe(428);
  mode='masked';expect((await call()).status).toBe(503);expect((await call('POST',{title:'Test',status:'Reading'})).status).toBe(503);
  mode='public';expect((await syn()).status).toBe(503);
  mode='ok';latest().set(JOURNAL_PATH,'{"schemaVersion":1}');expect((await call()).status).toBe(503);
  expect(commits).toBe(0);
 });
 it('creates, edits, rejects stale edits and link collisions, preserves tombstones and unrelated paths',async()=>{
  latest().set('data/library.json','DO NOT TOUCH');
  const a=await call('POST',{title:'Synthetic alpha',status:'Plan to Read',libraryMangaId:manga});expect(a.status).toBe(201);
  const id=a.body.id;expect((await call('GET',undefined,undefined,'',readOnly)).body.entries[0].id).toBe(id);
  expect((await call('POST',{title:'Duplicate link',status:'Reading',libraryMangaId:manga})).status).toBe(409);
  expect((await call('PATCH',{revision:1,status:'Reading'},id)).body.revision).toBe(2);
  expect((await call('PATCH',{revision:1,rating:8},id)).status).toBe(409);
  expect((await call('DELETE',{revision:2},id)).status).toBe(200);
  expect((await call()).body.entries).toHaveLength(0);
  expect((await call('GET',undefined,undefined,'?deleted=true')).body.entries).toHaveLength(1);
  expect((await call('PATCH',{revision:3,restore:true},id)).status).toBe(200);
  expect(latest().get('data/library.json')).toBe('DO NOT TOUCH');
  mode='conflict';expect((await call('PATCH',{revision:4,rating:8},id)).status).toBe(409);
  expect(commits).toBe(4);
 });
 it('imports atomically, rejects stale snapshots and replays an interrupted commit by receipt',async()=>{
  const rows=[{sourceRow:2,fields:{title:'Synthetic beta',status:'Completed'}},{sourceRow:3,fields:{title:'Synthetic gamma',status:'Plan to Read'}}];
  const p=await batch('preview',{rows});expect(p.body.rows.map((x:{status:string})=>x.status)).toEqual(['addition','addition']);
  await call('POST',{title:'Synthetic delta',status:'Reading'});
  expect((await batch('commit',{version:p.body.version,rows})).status).toBe(409);
  const fresh=await batch('preview',{rows});mode='interrupt';
  expect((await batch('commit',{version:fresh.body.version,rows})).status).toBe(503);
  mode='ok';const replay=await batch('commit',{version:fresh.body.version,rows});
  expect(replay.body).toMatchObject({count:2,replayed:true});expect(commits).toBe(2);
  expect((await call()).body.entries).toHaveLength(3);
  expect((await batch('preview',{rows})).body.rows[0].status).toBe('conflict');
 });
 it('exports consistent paged snapshots and restores missing identities without overwriting',async()=>{
  for(let start=0;start<105;start+=50){
   const rows=Array.from({length:Math.min(50,105-start)},(_,i)=>({sourceRow:i+2,fields:{title:'Synthetic '+(start+i),status:'Reading'}}));
   const p=await batch('preview',{rows});expect((await batch('commit',{version:p.body.version,rows})).status).toBe(201);
  }
  const first=await backup('export');expect(first.body.entries).toHaveLength(100);
  const second=await backup('export',undefined,'?after='+first.body.nextCursor+'&version='+first.body.version);
  expect(second.body.entries).toHaveLength(5);
  const existing=first.body.entries[0];
  expect((await backup('preview',{entries:[existing]})).body.rows[0].status).toBe('unchanged');
  const missing={...existing,id:'jrn_'+'f'.repeat(32),title:'Recovered synthetic'};
  const review=await backup('preview',{entries:[missing]});
  expect((await backup('restore',{version:review.body.version,entries:[missing]})).status).toBe(201);
  expect((await backup('restore',{version:review.body.version,entries:[missing]})).body.replayed).toBe(true);
  expect((await backup('export',undefined,'?after='+first.body.nextCursor+'&version='+first.body.version)).status).toBe(409);
  const changed={...missing,title:'Conflict'};const p=await backup('preview',{entries:[changed]});expect(p.body.rows[0].status).toBe('conflict');
  expect((await backup('restore',{version:p.body.version,entries:[changed]})).status).toBe(409);
 });
 it('isolates synopsis state, authenticates both devices, checks conflicts, read-back and reset',async()=>{
  expect((await syn('GET',undefined,'')).status).toBe(401);
  expect((await syn('PUT',{revision:0,synopsis:'x'},owner,'https://foreign.example')).status).toBe(403);
  expect((await syn()).body).toEqual({revision:0,synopsis:null});
  expect((await syn('PUT',{revision:0,synopsis:'x'.repeat(2001)})).status).toBe(400);
  expect((await syn('PUT',{revision:0,synopsis:'Synthetic cloud synopsis'})).body).toEqual({revision:1,synopsis:'Synthetic cloud synopsis'});
  expect((await syn('GET',undefined,await cookie(true))).body.revision).toBe(1);
  expect((await syn('PUT',{revision:0,synopsis:'Stale'})).status).toBe(409);
  expect((await syn('PUT',{revision:1,synopsis:null})).body).toEqual({revision:2,synopsis:null});
  expect((await syn('PUT',{revision:1,synopsis:'Stale'})).status).toBe(409);
  expect(latest().has(JOURNAL_PATH)).toBe(false);
 });
 it('does not acknowledge a save with failed read-back',async()=>{
  mode='badReadback';expect((await syn('PUT',{revision:0,synopsis:'Synthetic text'})).status).toBe(503);expect(commits).toBe(1);
  mode='ok';expect((await syn()).body.synopsis).toBe('Synthetic text');
 });
});
