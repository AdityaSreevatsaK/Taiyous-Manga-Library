import {Component,type ReactNode} from 'react';
import {unsavedDrafts,type UnsavedDraft} from '../domain/unsavedDrafts';
import {UnsavedDraftCopies} from './UnsavedDraftCopies';

/**
 * Keeps the rest of the app usable when a page loaded on demand is missing, for
 * example offline or after a new release replaced its files. Reloading is always
 * the reader's choice, so it cannot loop or discard unsaved text by itself.
 */
export class LazyRouteBoundary extends Component<{label:string;children:ReactNode},{failed:boolean;drafts:UnsavedDraft[]}>{
 state={failed:false,drafts:[] as UnsavedDraft[]};
 // Runs before the failed page is removed, while its drafts are still registered.
 static getDerivedStateFromError(){return {failed:true,drafts:unsavedDrafts()};}
 render(){
  if(!this.state.failed)return this.props.children;
  return <div className="empty-state" role="alert">
   <h2>{this.props.label} could not be opened</h2>
   <p>You may be offline, or the app was updated while this tab was open. Check your connection, then reload the page. Your saved records are unchanged.</p>
   <UnsavedDraftCopies drafts={this.state.drafts} before="reloading"/>
   <button className="secondary" type="button" onClick={()=>window.location.reload()}>Reload page</button>
  </div>;
 }
}
