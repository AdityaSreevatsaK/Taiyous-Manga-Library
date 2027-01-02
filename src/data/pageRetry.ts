import {TemporaryMediaError} from './privateMedia';

/** Waits between attempts at one page. A short network drop ends within them. */
const RETRY_DELAYS_MS=[800,2000,4000];
function pause(ms:number,signal:AbortSignal):Promise<void>{
 return new Promise(resolve=>{
  const done=()=>{clearTimeout(timer);signal.removeEventListener('abort',done);resolve();};
  const timer=setTimeout(done,ms);
  signal.addEventListener('abort',done);
  if(signal.aborted)done();
 });
}
/**
 * Bounded retry shared by one chapter. Waiting holds the caller's download slot,
 * so a dropped connection pauses the queue instead of failing every page. After
 * one page uses up its attempts, later pages fail at once until something loads.
 */
export function createPageRetry(wait=pause){
 let outage=false;
 return {
  resume(){outage=false;},
  async run<T>(load:()=>Promise<T>,signal:AbortSignal):Promise<T>{
   for(let attempt=0;;attempt++){
    try{
     const value=await load();
     outage=false;
     return value;
    }catch(error){
     // fetch() and interrupted bodies reject with TypeError.
     if(signal.aborted||!(error instanceof TypeError||error instanceof TemporaryMediaError))throw error;
     if(outage||attempt>=RETRY_DELAYS_MS.length){outage=true;throw error;}
     await wait(RETRY_DELAYS_MS[attempt]!,signal);
     if(signal.aborted)throw error;
    }
   }
  },
 };
}
