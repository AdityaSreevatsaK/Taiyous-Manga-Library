import {beginMangaSignIn} from '../domain/signIn';
import {unsavedDrafts} from '../domain/unsavedDrafts';
/** Uses a new tab whenever leaving this page would lose unsaved text. */
export function SignInAgain({label='Sign in again',className='secondary',keepPage=false}:
 {label?:string;className?:string;keepPage?:boolean}){
 return <a className={className} href="/api/auth/login" onClick={event=>{
  if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  event.preventDefault();
  if(keepPage||unsavedDrafts().length)window.open('/api/auth/login','_blank','noopener');
  else beginMangaSignIn(false);
 }}>{label}</a>;
}
