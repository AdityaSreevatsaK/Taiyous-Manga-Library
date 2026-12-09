export const ORIGIN='https://taiyous-manga-library.pages.dev';
export const REPO='AdityaSreevatsaK/Taiyous-Manga';
export const CALLBACK=ORIGIN+'/api/auth/callback';
export const SESSION='__Host-taiyou_manga_session';
export const FLOW='__Host-taiyou_manga_flow';
// Honour the provider lifetime, bounded to the same 30-day maximum as Novel.
export const MAX_SESSION_SECONDS=30*86400;
const te=new TextEncoder(),td=new TextDecoder();
export interface Env{HF_REPO_ID?:string;HF_OWNER_USERNAME?:string;HF_CLIENT_ID?:string;HF_CLIENT_SECRET?:string;SESSION_SECRET?:string}
export interface SessionData{access:string;owner:string;expires:number;scope?:string;refresh?:string}
export interface FlowData{state:string;verifier:string;expires:number}
export const HEADERS={'Cross-Origin-Resource-Policy':'same-origin','Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"};
const owner=(env:Env)=>env.HF_OWNER_USERNAME?.toLowerCase()===REPO.split('/')[0]!.toLowerCase();
function keyData(env:Env):Uint8Array|null{
 try{const input=env.SESSION_SECRET||'';if(!/^(?:[A-Za-z0-9+/]{43}=|[A-Za-z0-9+/]{44})$/.test(input))return null;
 const bytes=Uint8Array.from(atob(input),c=>c.charCodeAt(0));return bytes.length===32?bytes:null;}catch{return null;}
}
export function configured(env:Env):boolean{return env.HF_REPO_ID===REPO&&owner(env)&&!!keyData(env)&&
 typeof env.HF_CLIENT_ID==='string'&&env.HF_CLIENT_ID.length>5&&env.HF_CLIENT_ID.length<1024&&
 typeof env.HF_CLIENT_SECRET==='string'&&env.HF_CLIENT_SECRET.length>9&&env.HF_CLIENT_SECRET.length<4096;}
function b64(bytes:Uint8Array):string{let raw='';for(const b of bytes)raw+=String.fromCharCode(b);return btoa(raw).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function from64(value:string):Uint8Array{if(!/^[A-Za-z0-9_-]{1,7000}$/.test(value))throw Error('cookie');
 return Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-value.length%4)%4)),c=>c.charCodeAt(0));}
const key=async(env:Env)=>{const bytes=new ArrayBuffer(32);new Uint8Array(bytes).set(keyData(env)!);
 return crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt']);};
export const random=(n=32)=>b64(crypto.getRandomValues(new Uint8Array(n)));
export const challenge=async(v:string)=>b64(new Uint8Array(await crypto.subtle.digest('SHA-256',te.encode(v))));
export async function seal(data:unknown,env:Env,aad:string):Promise<string>{const iv=crypto.getRandomValues(new Uint8Array(12));
 const crypt=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:te.encode(aad)},await key(env),te.encode(JSON.stringify(data))));
 const payload=new Uint8Array(iv.length+crypt.length);payload.set(iv);payload.set(crypt,iv.length);return b64(payload);}
export async function unseal<T>(text:string,env:Env,aad:string):Promise<T|null>{try{const bytes=from64(text);if(bytes.length<29)return null;
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:te.encode(aad)},await key(env),bytes.slice(12));
 return JSON.parse(td.decode(plain)) as T;}catch{return null;}}
const cv=(req:Request,name:string)=>(req.headers.get('Cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='))?.slice(name.length+1)||'';
const cookie=(name:string,value:string,seconds:number)=>name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+Math.max(0,Math.floor(seconds));
export const clear=(name:string)=>cookie(name,'',0);
export const flowCookie=async(flow:FlowData,env:Env)=>cookie(FLOW,await seal(flow,env,'manga-flow:v1'),600);
export async function getFlow(req:Request,env:Env):Promise<FlowData|null>{const v=await unseal<FlowData>(cv(req,FLOW),env,'manga-flow:v1');
 return v&&typeof v.state==='string'&&v.state.length>=30&&typeof v.verifier==='string'&&v.verifier.length>=40&&
 typeof v.expires==='number'&&v.expires>Date.now()?v:null;}
export const validRefresh=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=1600&&!/[\u0000-\u0020\u007f]/u.test(value);
export async function sessionCookie(s:SessionData,env:Env){
 const sealed=await seal(s,env,'manga-session:v1');
 if(sealed.length>3700&&s.refresh)return sessionCookie({...s,refresh:undefined},env);
 return cookie(SESSION,sealed,s.refresh?MAX_SESSION_SECONDS:Math.min(MAX_SESSION_SECONDS,Math.max(1,(s.expires-Date.now())/1000)));
}
export async function readSession(req:Request,env:Env):Promise<SessionData|null>{if(!configured(env))return null;
 const s=await unseal<SessionData>(cv(req,SESSION),env,'manga-session:v1');return s&&typeof s.owner==='string'&&s.owner.toLowerCase()===env.HF_OWNER_USERNAME!.toLowerCase()&&
 typeof s.access==='string'&&s.access.startsWith('hf_')&&s.access.length<4500&&typeof s.expires==='number'&&
 Number.isFinite(s.expires)&&s.expires<=Date.now()+MAX_SESSION_SECONDS*1000+1000&&s.expires>Date.now()-MAX_SESSION_SECONDS*1000&&(s.refresh===undefined||validRefresh(s.refresh))?s:null;}
export async function getSession(req:Request,env:Env):Promise<SessionData|null>{
 const s=await readSession(req,env);return s&&s.expires>Date.now()?s:null;
}
export const production=(r:Request)=>new URL(r.url).origin===ORIGIN;
export function json(value:unknown,status=200):Response{return new Response(JSON.stringify(value),{status,headers:{...HEADERS,'Content-Type':'application/json; charset=utf-8'}});}
export function redirect(to:string,cookies:string[]=[]):Response{const headers=new Headers({...HEADERS,Location:to});for(const c of cookies)headers.append('Set-Cookie',c);return new Response(null,{status:303,headers});}
/** HF resolve may redirect to a signed media URL. Never forward credentials to
 * another origin, regardless of the Cloudflare compatibility date. */
export async function hfFetch(path:string,token:string):Promise<Response>{
 const origin='https://huggingface.co';
 let url=new URL(origin+path);
 if(!path.startsWith('/')||url.origin!==origin)throw Error('Invalid provider path');
 let authorised=true;
 const signal=AbortSignal.timeout(15000);
 for(let hop=0;hop<5;hop++){
  const response=await fetch(url.href,{headers:authorised?{Authorization:'Bearer '+token}:{},cache:'no-store',redirect:'manual',signal});
  if(response.status<300||response.status>=400)return response;
  const location=response.headers.get('Location');
  if(response.body)await response.body.cancel().catch(()=>{});
  if(!location)throw Error('Missing provider redirect');
  const next=new URL(location,url);
  if(next.protocol!=='https:'||next.username||next.password||next.port)throw Error('Unsafe provider redirect');
  if(next.origin!==origin){
   // API calls must never leave the HF origin; signed file delivery is restricted
   // to the provider's HTTPS CDN domains. No bearer token is needed there.
   if(!path.startsWith('/datasets/'+REPO+'/resolve/')||
     !(/^(?:[a-z0-9-]+\.)+(?:hf\.co|huggingface\.co)$/i.test(next.hostname)))throw Error('Unexpected provider redirect');
   authorised=false;
  }
  url=next;
 }
 throw Error('Too many provider redirects');
}
export async function privateRepo(token:string):Promise<{sha:string}|null>{try{const r=await hfFetch('/api/datasets/'+REPO,token);
 if(!r.ok)return null;const info=await r.json() as {private?:unknown;sha?:unknown};
 return info.private===true&&typeof info.sha==='string'&&/^[a-f0-9]{40}$/.test(info.sha)?{sha:info.sha}:null;}catch{return null;}}
export async function accountOwner(token:string,env:Env):Promise<string|null>{try{const r=await hfFetch('/api/whoami-v2',token);
 if(!r.ok)return null;const info=await r.json() as {name?:unknown};
 return typeof info.name==='string'&&info.name.toLowerCase()===env.HF_OWNER_USERNAME!.toLowerCase()?info.name:null;}catch{return null;}}
