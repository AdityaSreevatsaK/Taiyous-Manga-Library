import {fetchWithSession} from './sessionFetch';
import {parseSynopsisState,type SynopsisState} from '../domain/personalSynopsis';
export async function cloudSynopsis(id:string,signal?:AbortSignal,change?:SynopsisState):Promise<SynopsisState>{
 const res=await fetchWithSession('/api/synopsis/'+encodeURIComponent(id),{signal,
  ...(change?{method:'PUT',headers:{'Content-Type':'application/json','X-Taiyou-Request':'synopsis'},body:JSON.stringify(change)}:{})});
 if(!res.ok)throw Error(res.status===428?'Reconnect Hugging Face with write access before saving.':res.status===409?'Changed on another device. Reload the cloud version and review before saving.':res.status===401?'Sign in to edit your cloud synopsis.':'Cloud synopsis unavailable. Your existing device copy and draft are preserved.');
 return parseSynopsisState(await res.json());
}
