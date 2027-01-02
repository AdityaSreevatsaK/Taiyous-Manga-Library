/** In-memory register of unsaved Journal, synopsis and comment text. Never persisted or
 * sent; it lets the app keep typed text when a session ends. */
export interface UnsavedDraft{label:string;text:string}
const held=new Set<UnsavedDraft>();
/** Returns a release function, so it can be used directly as an effect clean-up. */
export function holdDraft(label:string,value:string|object):()=>void{
 const draft={label,text:typeof value==='string'?value:Object.entries(value)
  .filter(([,field])=>field&&String(field))
  .map(([key,field])=>key+': '+(typeof field==='string'?field:JSON.stringify(field))).join('\n')};
 held.add(draft);
 return ()=>{held.delete(draft);};
}
export const unsavedDrafts=():UnsavedDraft[]=>[...held];
