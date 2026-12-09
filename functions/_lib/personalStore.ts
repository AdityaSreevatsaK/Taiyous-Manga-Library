import {hfFetch,privateRepo,REPO,type SessionData} from './mangaAuth';
import {SYNOPSIS_ID} from '../../src/domain/personalSynopsis';
export const JOURNAL_PATH='data/personal/manga-journal/v1/state.json';
export const synopsisPath=(id:string)=>{if(!SYNOPSIS_ID.test(id))throw Error('Invalid manga ID');return 'data/personal/manga-synopsis/v1/'+id+'.json';};
const MAX=4*1024*1024;
const SHA=/^[a-f0-9]{40}$/;
const allowed=(path:string)=>path===JOURNAL_PATH||/^data\/personal\/manga-synopsis\/v1\/mng_[A-Za-z0-9_-]{8,64}\.json$/.test(path);
export class PersonalStoreError extends Error{constructor(readonly status:number,message:string){super(message);}}
export const canWrite=(session:SessionData)=>new Set(session.scope?.split(/\s+/)).has('write-repos');
export function requireWrite(session:SessionData){if(!canWrite(session))throw new PersonalStoreError(428,'Reconnect Hugging Face with write access before saving.');}
async function boundedText(response:Response):Promise<string>{
 if(!response.body||Number(response.headers.get('Content-Length')||0)>MAX)throw Error('Personal file too large');
 const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let size=0,text='';
 try{while(true){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>MAX)throw Error('Personal file too large');text+=decoder.decode(r.value,{stream:true});}return text+decoder.decode();}
 catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
}
async function readAt(token:string,sha:string,path:string){
 if(!SHA.test(sha)||!allowed(path))throw Error('Invalid personal path');
 const result=await hfFetch('/datasets/'+REPO+'/resolve/'+sha+'/'+path,token);
 // Only an explicit missing entry permits bootstrap. A masked repository/permission
 // 404, missing revision, invalid document or transport failure never implies empty.
 if(result.status===404&&result.headers.get('X-Error-Code')==='EntryNotFound')return null;
 if(!result.ok)throw Error('Personal file unavailable');
 return boundedText(result);
}
export async function readPersonal<T>(session:SessionData,path:string,parse:(raw:unknown)=>T,empty:()=>T){
 const parent=await privateRepo(session.access);if(!parent)throw new PersonalStoreError(503,'Private Hugging Face storage unavailable.');
 const text=await readAt(session.access,parent.sha,path);
 return {parent:parent.sha,value:text===null?empty():parse(JSON.parse(text))};
}
export async function savePersonal<T>(session:SessionData,path:string,parent:string,value:T,parse:(raw:unknown)=>T):Promise<void>{
 requireWrite(session);
 if(!allowed(path)||!SHA.test(parent))throw Error('Invalid commit path');
 const content=JSON.stringify(parse(value))+'\n';
 if(new TextEncoder().encode(content).length>MAX)throw new PersonalStoreError(413,'Personal storage limit reached; export a backup before expanding storage.');
 const operations=[{key:'header',value:{summary:'Save private manga personal state',parentCommit:parent}},
  {key:'file',value:{path,content,encoding:'utf-8'}}];
 const result=await fetch('https://huggingface.co/api/datasets/'+REPO+'/commit/main',{
  method:'POST',headers:{Authorization:'Bearer '+session.access,'Content-Type':'application/x-ndjson',Accept:'application/json'},
  body:operations.map(x=>JSON.stringify(x)).join('\n')+'\n',cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(25000)});
 if(result.status===409||result.status===412)throw new PersonalStoreError(409,'Cloud state changed; reload and review before saving.');
 if(result.status===401||result.status===403)throw new PersonalStoreError(428,'Reconnect Hugging Face with write access before saving.');
 if(!result.ok)throw Error('Provider rejected personal commit');
 const resultBody=await result.json() as {commitOid?:unknown};
 if(typeof resultBody.commitOid!=='string'||!SHA.test(resultBody.commitOid)||resultBody.commitOid===parent)throw Error('Commit verification pending');
 // Verify the actual committed immutable revision, not whatever main points to now.
 if(!await privateRepo(session.access)||await readAt(session.access,resultBody.commitOid,path)!==content)throw Error('Commit verification pending; reload before retrying');
}
