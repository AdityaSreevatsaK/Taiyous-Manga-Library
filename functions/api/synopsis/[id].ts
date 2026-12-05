import {configured,getSession,json,ORIGIN,production,type Env} from '../../_lib/mangaAuth';
import {readPersonal,savePersonal,synopsisPath,requireWrite,PersonalStoreError} from '../../_lib/personalStore';
import {SYNOPSIS_ID,parseSynopsisState,validateSynopsis,type SynopsisState} from '../../../src/domain/personalSynopsis';
interface Context {request:Request;env:Env&{JOURNAL_DB?:unknown};params:{id:string|string[]}}
const error=(message:string,status:number)=>json({error:message},status);
export async function onRequest({request,env,params}:Context):Promise<Response>{
 if(!production(request))return error('Production only',403);
 if(!configured(env))return error('Owner authentication unavailable',503);
 const session=await getSession(request,env);if(!session)return error('Sign in',401);
 const id=params.id;if(typeof id!=='string'||!SYNOPSIS_ID.test(id))return error('Invalid manga ID',400);
 if(!['GET','PUT'].includes(request.method))return error('Method not allowed',405);
 if(env.JOURNAL_DB)return error('Previous database binding detected; review migration before switching storage',503);
 if(request.method==='PUT'&&(request.headers.get('Origin')!==ORIGIN||request.headers.get('X-Taiyou-Request')!=='synopsis'||request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase()!=='application/json'))return error('Same-origin request required',403);
 try{
  const path=synopsisPath(id);
  const empty=():SynopsisState=>({revision:0,synopsis:null});
  if(request.method==='GET'){const {value}=await readPersonal(session,path,parseSynopsisState,empty);return json(value);}
  requireWrite(session);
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
  const {parent,value}=await readPersonal(session,path,parseSynopsisState,empty);
  if(value.revision!==state.revision)return error('Synopsis changed on another device; review before saving',409);
  const next={revision:state.revision+1,synopsis:state.synopsis};
  await savePersonal(session,path,parent,next,parseSynopsisState);return json(next);
 }catch(e){return e instanceof PersonalStoreError?error(e.message,e.status):error('Personal synopsis storage unavailable; reload before retrying',503);}
}
