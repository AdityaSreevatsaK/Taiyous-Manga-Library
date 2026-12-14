// Local fixture mode exists only for loopback development/production-build CI.
// A query parameter can opt into private mode locally, never enable a hosted demo.
export function localSampleAllowed(hostname:string,search:string):boolean{
 return ['localhost','127.0.0.1','[::1]'].includes(hostname)&&new URLSearchParams(search).get('private')!=='1';
}
const KEY='taiyou-manga:sign-in-attempt';
function internalRoute(value:string):string|null{
 if(!value.startsWith('/')||value.startsWith('//')||value.includes('\\')||value.length>4096)return null;
 try{
  const url=new URL(value,'https://taiyou.invalid');
  if(url.origin!=='https://taiyou.invalid'||url.pathname.startsWith('/api/'))return null;
  url.searchParams.delete('oauth_error');url.searchParams.delete('auth');
  return url.pathname+url.search;
 }catch{return null;}
}
export function autoSignInAllowed(search:string,pending:boolean):boolean{
 const query=new URLSearchParams(search);
 return !pending&&!query.has('oauth_error')&&!query.has('auth');
}
export function beginMangaSignIn(automatic:boolean):void{
 let recorded=false;
 try{
  const storage=window.sessionStorage;
  const pending=storage.getItem(KEY);
  if(automatic&&!autoSignInAllowed(window.location.search,pending!==null))return;
  const route=(pending&&internalRoute(pending))||internalRoute(window.location.pathname+window.location.search)||'/';
  storage.setItem(KEY,route);recorded=true;
 }catch{/* Block automatic navigation if storage is unavailable; manual sign-in stays possible. */}
 if(!automatic||recorded)window.location.assign('/api/auth/login');
}
export function clearMangaSignIn():void{
 try{window.sessionStorage.removeItem(KEY);}catch{/* storage unavailable */}
}
/** Restore the same-tab bookmark only after the authenticated catalogue loads.
 * No destination is ever sent to OAuth or accepted as an external redirect. */
export function restoreMangaSignInRoute():boolean{
 try{
  const stored=window.sessionStorage.getItem(KEY);
  clearMangaSignIn();
  if(!stored||window.location.pathname!=='/'||new URLSearchParams(window.location.search).has('oauth_error'))return false;
  const route=internalRoute(stored);
  if(!route)return false;
  window.history.replaceState(null,'',route);return true;
 }catch{return false;}
}
