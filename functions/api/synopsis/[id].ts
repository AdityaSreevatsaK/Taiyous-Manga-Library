import {configured,getSession,json,ORIGIN,production,type Env} from '../../_lib/mangaAuth';
import {SYNOPSIS_ID,parseSynopsisState,validateSynopsis,type SynopsisState} from '../../../src/domain/personalSynopsis';
interface Statement {bind(...v:(string|number|null)[]):Statement;first<T>():Promise<T|null>}
interface Context {request:Request;env:Env&{JOURNAL_DB?:{prepare(sql:string):Statement}};params:{id:string|string[]}}
const error=(message:string,status:number)=>json({error:message},status);
export async function onRequest({request,env,params}:Context):Promise<Response>{
 if(!production(request))return error('Production only',403);
 if(!configured(env))return error('Owner authentication unavailable',503);
 if(!await getSession(request,env))return error('Sign in',401);
 const id=params.id;if(typeof id!=='string'||!SYNOPSIS_ID.test(id))return error('Invalid manga ID',400);
 if(!['GET','PUT'].includes(request.method))return error('Method not allowed',405);
 const db=env.JOURNAL_DB;if(!db)return error('Personal cloud storage is not configured',503);
 if(request.method==='PUT'&&(request.headers.get('Origin')!==ORIGIN||request.headers.get('X-Taiyou-Request')!=='synopsis'||request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase()!=='application/json'))return error('Same-origin request required',403);
 try{
  if(request.method==='GET'){
   const row=await db.prepare('SELECT revision,synopsis FROM manga_personal_synopsis WHERE manga_id=?').bind(id).first<SynopsisState>();
   return json(parseSynopsisState(row??{revision:0,synopsis:null}));
  }
  let state:SynopsisState;
  try{
   if(!request.body||Number(request.headers.get('Content-Length')||0)>16384)throw Error('Invalid size');
   const reader=request.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let n=0,body='';
   try{while(true){const {value,done}=await reader.read();if(done)break;n+=value.byteLength;if(n>16384)throw Error('Too large');body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}
   catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
   const raw=JSON.parse(body);
   if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).sort().join(',')!=='revision,synopsis'||!Number.isSafeInteger(raw.revision)||raw.revision<0||raw.revision>=Number.MAX_SAFE_INTEGER)throw Error('Invalid revision');
   state={revision:raw.revision,synopsis:validateSynopsis(raw.synopsis)};
  }catch{return error('Invalid synopsis request',400);}
  const row=state.revision===0?
   await db.prepare('INSERT OR IGNORE INTO manga_personal_synopsis(manga_id,revision,synopsis) VALUES (?,1,?) RETURNING revision,synopsis').bind(id,state.synopsis).first<SynopsisState>():
   await db.prepare('UPDATE manga_personal_synopsis SET revision=revision+1,synopsis=? WHERE manga_id=? AND revision=? RETURNING revision,synopsis').bind(state.synopsis,id,state.revision).first<SynopsisState>();
  return row?json(parseSynopsisState(row)):error('Synopsis changed on another device; review before saving',409);
 }catch{return error('Personal synopsis storage unavailable',503);}
}
