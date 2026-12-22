import {useEffect,useState,useRef} from 'react';
import type {MangaEntry} from '../domain/types';
import {SYNOPSIS_LIMIT as LIMIT,validateSynopsis,type SynopsisState} from '../domain/personalSynopsis';
import {cloudSynopsis} from '../data/personalSynopsis';
import {PencilIcon} from './SharedLibraryIcons';
import {SignInAgain} from './SignInAgain';
import {holdDraft} from '../domain/unsavedDrafts';
const KEY='taiyou-manga:personal-synopsis:v1:';
function readLocal(id:string):string|null{
 try{const v=localStorage.getItem(KEY+id);return v===null?null:validateSynopsis(v);}catch{return null;}
}
export function MangaSynopsisCard({entry,demo=false}:{entry:MangaEntry;demo?:boolean}){
 const [local,setLocal]=useState(()=>readLocal(entry.id)),[state,setState]=useState<SynopsisState|null>(null);
 const [editing,setEditing]=useState(false),[draft,setDraft]=useState(local??entry.synopsis??'');
 const [busy,setBusy]=useState(!demo),[message,setMessage]=useState(''),[refresh,setRefresh]=useState(0),[needsReload,setNeedsReload]=useState(false);
 const live=useRef(true);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{
  if(demo)return;
  const controller=new AbortController();setBusy(true);setState(null);
  void cloudSynopsis(entry.id,controller.signal).then(value=>{
   if(!controller.signal.aborted){setState(value);setMessage('');setNeedsReload(false);}
  }).catch(e=>{if(!controller.signal.aborted){setMessage(e.message);setNeedsReload(true);}}).finally(()=>{if(!controller.signal.aborted)setBusy(false);});
  return()=>controller.abort();
 },[entry.id,demo,refresh]);
 const override=demo?local:state===null?local:state.synopsis;
 const current=override??entry.synopsis??'';
 const unsaved=!demo&&editing&&draft.trim()!==current.trim();
 useEffect(()=>{if(unsaved)return holdDraft('Synopsis for '+entry.title,draft);},[unsaved,draft,entry.title]);
 const deviceDiff=!demo&&local!==null&&state!==null&&local!==state.synopsis;
 function clearMatchingLocal(expected:string|null){
  if(expected===null)return;
  try{if(localStorage.getItem(KEY+entry.id)===expected){localStorage.removeItem(KEY+entry.id);setLocal(null);}}catch{/* Existing local copy is preserved. */}
 }
 async function save(value:string|null){
  if(busy||(!demo&&!state))return;
  setBusy(true);setMessage('');
  try{
   const normalized=value===null||!value.trim()||value.trim()===entry.synopsis?null:validateSynopsis(value);
   if(demo){if(normalized===null)localStorage.removeItem(KEY+entry.id);else localStorage.setItem(KEY+entry.id,normalized);setLocal(normalized);}
   else {
    const next=await cloudSynopsis(entry.id,undefined,{revision:state!.revision,synopsis:normalized});
    if(!live.current)return;
    setState(next);setNeedsReload(false);
    // Remove only the exact migrated copy, never an unrelated edit from another tab.
    if(local===normalized)clearMatchingLocal(local);
   }
   if(live.current){setEditing(false);setDraft(normalized??entry.synopsis??'');setMessage(demo?'Demo synopsis saved on this device.':normalized===null?'Original synopsis restored across devices.':'Personal synopsis saved to cloud.');}
  }catch(e){if(live.current){setMessage(e instanceof Error?e.message:'Save failed. Draft preserved.');if(!demo)setNeedsReload(true);}}
  finally{if(live.current)setBusy(false);}
 }
 return <section className="manga-detail-card manga-synopsis-card">
  <div className="manga-synopsis-heading details-section-header">
   <div><p className="manga-card-overline">ABOUT THE STORY</p><h2>Synopsis</h2></div>
   <button type="button" className="manga-synopsis-edit details-text-action" disabled={busy||(!demo&&!state&&!editing)} aria-expanded={editing} onClick={()=>{
    if(editing)setEditing(false);else{setDraft(current);setEditing(true);}setMessage('');
   }}><PencilIcon size={15}/>{editing?'Cancel':'Edit summary'}</button>
  </div>
  {editing?<><label htmlFor={'manga-synopsis-draft-'+entry.id} className="manga-synopsis-label">{demo?'Demo synopsis':'Personal cloud synopsis'}</label>
   <textarea id={'manga-synopsis-draft-'+entry.id} value={draft} maxLength={LIMIT} rows={6} onChange={e=>setDraft(e.target.value)}/>
   <div className="manga-synopsis-actions"><span>{draft.length} / {LIMIT}</span>
    <button type="button" className="primary" disabled={busy||(!demo&&!state)||draft.trim()===current.trim()} onClick={()=>void save(draft)}>Save synopsis</button>
   </div></>:<p className="detail-description" role="region" aria-label="Manga synopsis text" tabIndex={0}>{current||'A synopsis has not been added yet.'}</p>}
  {override!==null&&(demo||state!==null)&&<div className="manga-synopsis-hint">{demo&&<span>Demo version, stored on this device.</span>}
   <button type="button" className="secondary" disabled={busy} onClick={()=>void save(null)}>Restore original</button></div>}
  {deviceDiff&&<div className="manga-synopsis-migration"><p>A previous device-local edit is available. The cloud version has not been overwritten.</p>
   <details><summary>Review device copy</summary><p>{local}</p></details>
   <div className="manga-synopsis-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>void save(local)}>Use device copy in cloud</button>
    <button type="button" className="secondary" disabled={busy} onClick={()=>clearMatchingLocal(local)}>Keep cloud version</button></div></div>}
  {!demo&&local!==null&&state===null&&<p className="manga-synopsis-hint">Showing your existing device copy until cloud storage is available.</p>}
  {!demo&&needsReload&&<button type="button" className="secondary manga-synopsis-reload" disabled={busy} onClick={()=>setRefresh(n=>n+1)}>Reload cloud synopsis</button>}
  {message.includes('Reconnect Hugging Face')&&<a className="secondary" href="/api/auth/login-write">Reconnect with write access</a>}
  {message.startsWith('Sign in')&&<SignInAgain/>}
  {message&&<p className="manga-synopsis-message" role={!demo&&!state?"alert":"status"}>{message}</p>}
 </section>;
}
