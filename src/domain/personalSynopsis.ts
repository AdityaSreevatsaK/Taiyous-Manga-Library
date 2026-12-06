export const SYNOPSIS_LIMIT=2000;
export const SYNOPSIS_ID=/^mng_[A-Za-z0-9_-]{8,64}$/;
export interface SynopsisState {revision:number;synopsis:string|null}
export function validateSynopsis(value:unknown):string|null{
 if(value===null)return null;
 if(typeof value!=='string'||!value.trim()||value.length>SYNOPSIS_LIMIT||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value))throw Error('Invalid synopsis');
 return value.trim();
}
export function parseSynopsisState(value:unknown):SynopsisState{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid synopsis state');
 const o=value as Record<string,unknown>;
 if(Object.keys(o).sort().join(',')!=='revision,synopsis'||typeof o.revision!=='number'||!Number.isSafeInteger(o.revision)||o.revision<0||(o.revision===0&&o.synopsis!==null))throw Error('Invalid synopsis revision');
 return {revision:o.revision,synopsis:validateSynopsis(o.synopsis)};
}
