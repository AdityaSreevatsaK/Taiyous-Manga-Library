/** One authenticated same-origin request path for catalogue, media, Journal and synopsis. */
export const SESSION_EXPIRED='Your Hugging Face sign-in expired.';
/** The server refused the session and it could not be renewed. */
export class SessionExpiredError extends Error{}
/** Renewal could not be attempted. This is never proof of a missing sign-in. */
export class RenewalUnavailableError extends Error{}
const NO_CACHE:RequestInit={credentials:'same-origin',cache:'no-store'};
// Serialise renewal and sign-out across tabs when Web Locks is available.
// Same-tab fallback still prevents a late renewal from undoing sign-out.
let authQueue:Promise<unknown>=Promise.resolve();
export function withCloudAuthLock<T>(operation:()=>Promise<T>):Promise<T>{
 if(typeof navigator!=='undefined'&&navigator.locks)return Promise.resolve(navigator.locks.request('taiyou-manga-auth',operation));
 const next=authQueue.then(operation,operation);authQueue=next.catch(()=>{});return next;
}
// A long chapter must not repeat a refused renewal for every remaining page.
const REFUSAL_HOLD_MS=10_000;
let renewal:Promise<boolean>|null=null,refusedAt=-Infinity;
function renewSession():Promise<boolean>{
 if(Date.now()-refusedAt<REFUSAL_HOLD_MS)return Promise.resolve(false);
 renewal??=withCloudAuthLock(async()=>{
  const response=await fetch('/api/auth/renew',{...NO_CACHE,method:'POST',headers:{'X-Taiyou-Request':'renew'},signal:AbortSignal.timeout(30_000)});
  if(response.ok)return true;
  if(response.status!==401)throw new RenewalUnavailableError('Session renewal is temporarily unavailable. Retry the connection; do not sign out.');
  refusedAt=Date.now();return false;
 }).finally(()=>{renewal=null;});
 return renewal;
}
/** On 401, share one renewal between concurrent callers and replay once.
 * Replaying writes is safe only for handlers that return 401 solely from the
 * session check, before reading the body or contacting the provider. Library,
 * media, Journal (including import/backup) and synopsis do; provider 401s on
 * writes are reported as 428. Recheck the handler before adding another caller.
 */
export async function fetchWithSession(input:string,init:RequestInit={}):Promise<Response>{
 const request={...NO_CACHE,...init};
 const response=await fetch(input,request);
 return response.status===401&&await renewSession()?fetch(input,request):response;
}
export function resetSessionRenewalForTests():void{renewal=null;refusedAt=-Infinity;}
