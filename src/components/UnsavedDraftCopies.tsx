import type {UnsavedDraft} from '../domain/unsavedDrafts';
/** Read-only copies of text that would be lost with the page. */
export function UnsavedDraftCopies({drafts,before}:{drafts:readonly UnsavedDraft[];before:string}){
 return <>{drafts.map((draft,index)=><label key={index}>{draft.label}: not saved. Copy this text before {before}.
  <textarea readOnly rows={8} value={draft.text} style={{display:'block',width:'min(40rem,85vw)'}}/></label>)}</>;
}
