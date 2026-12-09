import {afterEach,describe,expect,it,vi} from 'vitest';
import {hfFetch,ORIGIN,REPO,sessionCookie} from './mangaAuth';
import {onRequest as auth} from '../api/auth/[action]';
import {onRequest as library} from '../api/library';
import {onRequest as media} from '../api/media/[kind]';
import {onRequest as master} from '../api/master';
import {onRequest as synopsis} from '../api/synopsis/[id]';
import {journalRequest,journalImportRequest,journalBackupRequest} from './journal';
const env={HF_REPO_ID:REPO,HF_OWNER_USERNAME:'AdityaSreevatsaK',HF_CLIENT_ID:'synthetic-client',HF_CLIENT_SECRET:'synthetic-secret',SESSION_SECRET:btoa('x'.repeat(32)),TAIYOU_OWNER_PASSPHRASE:'synthetic-owner-secret'};
const id='mng_securitytest';
afterEach(()=>vi.restoreAllMocks());
describe('public attack-surface regression',()=>{
 it('denies anonymous, forged and wrong-owner sessions on every private read and write before provider access',async()=>{
  const fetcher=vi.spyOn(globalThis,'fetch');
  const wrong=(await sessionCookie({access:'hf_synthetic',owner:'other',expires:Date.now()+60000},env)).split(';')[0]!;
  for(const cookie of ['', '__Host-taiyou_manga_session=not-a-valid-cookie',wrong]){
   const ctx=(path:string,method='GET')=>({request:new Request(ORIGIN+path,{method,headers:{Cookie:cookie,Origin:ORIGIN,'Content-Type':'application/json','X-Taiyou-Request':'journal'},...(method==='GET'?{}:{body:'{}'})}),env});
   const handlers=[
    library(ctx('/api/library')),media(ctx('/api/media/cover')),media(ctx('/api/media/manifest')),media(ctx('/api/media/page')),
    master(ctx('/api/master?action=status')),master(ctx('/api/master?action=unlock','POST')),master(ctx('/api/master?action=update-metadata','POST')),
    journalRequest(ctx('/api/journal')),journalRequest(ctx('/api/journal','POST')),journalRequest(ctx('/api/journal/jrn_'+'a'.repeat(32),'DELETE'),'jrn_'+'a'.repeat(32)),
    journalImportRequest(ctx('/api/journal/import/commit','POST'),'commit'),journalBackupRequest(ctx('/api/journal/backup/export'),'export'),
    journalBackupRequest(ctx('/api/journal/backup/restore','POST'),'restore'),
    synopsis({...ctx('/api/synopsis/'+id),params:{id}}),synopsis({...ctx('/api/synopsis/'+id,'PUT'),params:{id}}),
   ];
   for(const res of await Promise.all(handlers)){expect(res.status).toBe(401);expect(res.headers.get('Cache-Control')).toContain('no-store');}
  }
  expect(fetcher).not.toHaveBeenCalled();
 });
 it('never forwards the HF bearer to a signed CDN redirect',async()=>{
  const spy=vi.spyOn(globalThis,'fetch').mockResolvedValueOnce(new Response(null,{status:302,headers:{Location:'https://cdn-lfs.hf.co/synthetic'}})).mockResolvedValueOnce(new Response('synthetic'));
  expect(await (await hfFetch('/datasets/'+REPO+'/resolve/'+'a'.repeat(40)+'/data/test.json','hf_synthetic')).text()).toBe('synthetic');
  expect(spy).toHaveBeenCalledTimes(2);
  expect(new Headers(spy.mock.calls[0]![1]?.headers).get('Authorization')).toBe('Bearer hf_synthetic');
  expect(new Headers(spy.mock.calls[1]![1]?.headers).has('Authorization')).toBe(false);
  expect(spy.mock.calls.every(x=>x[1]?.redirect==='manual')).toBe(true);
 });
 it('rejects an off-provider redirect without making a second request',async()=>{
  const spy=vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response(null,{status:302,headers:{Location:'https://outside.example/redirect'}}));
  await expect(hfFetch('/datasets/'+REPO+'/resolve/'+'a'.repeat(40)+'/data/test.json','hf_synthetic')).rejects.toThrow('Unexpected provider redirect');
  expect(spy).toHaveBeenCalledTimes(1);
 });
 it('clears the Master grant at logout as well as the main session',async()=>{
  const response=await auth({request:new Request(ORIGIN+'/api/auth/logout',{method:'POST',headers:{Origin:ORIGIN,'X-Taiyou-Request':'logout'}}),env});
  expect(response.status).toBe(200);
  const cookies=response.headers.get('Set-Cookie')!;
  for(const name of ['session','flow','master'])expect(cookies).toContain('__Host-taiyou_manga_'+name+'=;');
 });
 it('rejects streamed oversized Master input before upstream access',async()=>{
  const cookie=(await sessionCookie({access:'hf_synthetic',owner:'AdityaSreevatsaK',expires:Date.now()+60000,scope:'read-repos write-repos'},env)).split(';')[0]!;
  const spy=vi.spyOn(globalThis,'fetch');
  const response=await master({request:new Request(ORIGIN+'/api/master?action=unlock',{method:'POST',headers:{Cookie:cookie,Origin:ORIGIN,'X-Taiyou-Request':'master-controls','Content-Type':'application/json'},body:JSON.stringify({passphrase:'x'.repeat(11000)})}),env});
  expect(response.status).toBe(400);expect(spy).not.toHaveBeenCalled();
 });
});
describe('session revocation and throttling',()=>{
 it('revokes both sealed OAuth credentials on intentional sign-out',async()=>{
  const cookie=(await sessionCookie({access:'hf_synthetic_access',refresh:'synthetic-refresh',owner:'AdityaSreevatsaK',expires:Date.now()+60000,scope:'read-repos'},env)).split(';')[0]!;
  const spy=vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response(null,{status:202}));
  const request=new Request(ORIGIN+'/api/auth/logout',{method:'POST',headers:{Cookie:cookie,Origin:ORIGIN,'X-Taiyou-Request':'logout'}});
  const response=await auth({request,env});
  expect(await response.json()).toEqual({connected:false,revoked:true});
  expect(spy).toHaveBeenCalledExactlyOnceWith('https://huggingface.co/api/credentials/revoke',expect.objectContaining({redirect:'manual',body:JSON.stringify({credentials:['hf_synthetic_access','synthetic-refresh']})}));
 });
 it('reports unconfirmed revocation but clears the local cookie',async()=>{
  const cookie=(await sessionCookie({access:'hf_synthetic',owner:'AdityaSreevatsaK',expires:Date.now()+60000},env)).split(';')[0]!;
  vi.spyOn(globalThis,'fetch').mockRejectedValue(Error('offline'));
  const response=await auth({request:new Request(ORIGIN+'/api/auth/logout',{method:'POST',headers:{Cookie:cookie,Origin:ORIGIN,'X-Taiyou-Request':'logout'}}),env});
  expect(await response.json()).toEqual({connected:false,revoked:false});
  expect(response.headers.get('Set-Cookie')).toContain('Max-Age=0');
 });
 it('limits authenticated passphrase attempts without calling the provider',async()=>{
  const cookie=(await sessionCookie({access:'hf_synthetic',owner:'AdityaSreevatsaK',expires:Date.now()+60000},env)).split(';')[0]!;
  const spy=vi.spyOn(globalThis,'fetch');
  for(let i=0;i<6;i++){
   const response=await master({request:new Request(ORIGIN+'/api/master?action=unlock',{method:'POST',headers:{Cookie:cookie,Origin:ORIGIN,'X-Taiyou-Request':'master-controls','Content-Type':'application/json'},body:JSON.stringify({passphrase:'wrong'})}),env});
   expect(response.status).toBe(i<5?403:429);
  }
  expect(spy).not.toHaveBeenCalled();
 });
 it('requires live upstream permission before reusing cached private artwork',async()=>{
  const cookie=(await sessionCookie({access:'hf_synthetic',owner:'AdityaSreevatsaK',expires:Date.now()+60000},env)).split(';')[0]!;
  const bytes=new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0]);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
  const path='/api/media/cover?'+new URLSearchParams({mangaId:id,revision:'a'.repeat(40),sha256:hash,mimeType:'image/png',extension:'png',byteSize:String(bytes.length)});
  const spy=vi.spyOn(globalThis,'fetch').mockResolvedValueOnce(new Response(bytes)).mockResolvedValueOnce(new Response(null,{status:401}));
  const call=()=>media({request:new Request(ORIGIN+path,{headers:{Cookie:cookie}}),env});
  expect((await call()).status).toBe(200);
  expect((await call()).status).toBe(403);
  expect(String(spy.mock.calls[1]![0])).toContain('/api/datasets/'+REPO);
 });
});
