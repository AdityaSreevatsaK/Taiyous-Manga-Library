import {afterEach,describe,expect,it,vi} from 'vitest';
import {fetchPrivateLibrary,withCloudAuthLock} from '../data/privateLibrary';
import {resetSessionRenewalForTests} from '../data/sessionFetch';
import {demoEntries} from '../data/fixtures';
afterEach(()=>{resetSessionRenewalForTests();vi.restoreAllMocks();});
const owner='AdityaSreevatsaK',repo='AdityaSreevatsaK/Taiyous-Manga';
describe('browser private catalogue connection',()=>{
 it('does not assume a cloud session exists',async()=>{
   const spy=vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response('',{status:401}));
   expect(await fetchPrivateLibrary()).toMatchObject({status:'disconnected'});
   expect(spy).toHaveBeenCalledTimes(2);
   expect(spy).toHaveBeenNthCalledWith(2,'/api/auth/renew',expect.objectContaining({method:'POST',credentials:'same-origin',headers:{'X-Taiyou-Request':'renew'}}));
 });
 it('renews an expired authorised session and retries catalogue once',async()=>{
   const spy=vi.spyOn(globalThis,'fetch').mockResolvedValueOnce(new Response('',{status:401})).mockResolvedValueOnce(Response.json({connected:true})).mockResolvedValueOnce(Response.json({connected:true,owner,repo,entries:[]}));
   expect(await fetchPrivateLibrary()).toMatchObject({status:'connected'});
   expect(spy.mock.calls.map(x=>x[0])).toEqual(['/api/library','/api/auth/renew','/api/library']);
 });
 it('does not misreport a temporary renewal failure as a missing sign-in',async()=>{
   vi.spyOn(globalThis,'fetch').mockResolvedValueOnce(new Response('',{status:401})).mockResolvedValueOnce(new Response('',{status:503}));
   expect(await fetchPrivateLibrary()).toMatchObject({status:'unavailable',message:expect.stringContaining('Retry the connection')});
 });
 it('serialises same-tab renewal and sign-out operations',async()=>{
  const order:string[]=[];let release!:()=>void;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  const a=withCloudAuthLock(async()=>{order.push('renew');await gate;order.push('renew completed');});
  const b=withCloudAuthLock(async()=>{order.push('sign out');});
  await Promise.resolve();expect(order).toEqual(['renew']);release();await Promise.all([a,b]);
  expect(order).toEqual(['renew','renew completed','sign out']);
 });
 it('does not initiate OAuth for missing API routes or upstream errors',async()=>{
   for(const status of [404,403,502]){
     const spy=vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response('',{status}));
     expect(await fetchPrivateLibrary()).toMatchObject({status:'unavailable'});
     expect(spy).toHaveBeenCalledTimes(1);vi.restoreAllMocks();
   }
 });
 it('reports missing runtime configuration without fetching an invented catalogue',async()=>{
   const spy=vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response('',{status:503}));
   expect(await fetchPrivateLibrary()).toMatchObject({status:'unconfigured'});
   expect(spy).toHaveBeenCalledTimes(1);
 });
 it('loads an authenticated empty private dataset in one request without exposing tokens',async()=>{
   const spy=vi.spyOn(globalThis,'fetch').mockResolvedValue(
     Response.json({connected:true,owner,repo,entries:[]}));
   expect(await fetchPrivateLibrary()).toEqual({status:'connected',owner,repo,entries:[]});
   expect(spy).toHaveBeenCalledTimes(1);
   expect(spy.mock.calls[0]![0]).toBe('/api/library');
   expect(spy.mock.calls[0]![1]?.credentials).toBe('same-origin');
 });
 it('validates catalogue metadata at the browser boundary',async()=>{
   const spy=vi.spyOn(globalThis,'fetch').mockResolvedValue(
     Response.json({connected:true,owner,repo,entries:demoEntries}));
   expect(await fetchPrivateLibrary()).toMatchObject({status:'connected',entries:demoEntries});
   expect(spy).toHaveBeenCalledTimes(1);
 });
 it('rejects forged account, wrong repo and invalid catalogue',async()=>{
   for(const payload of [
     {connected:true,owner:'OtherUser',repo,entries:[]},
     {connected:true,owner,repo:'other/repo',entries:[]},
     {connected:true,repo,entries:[]},
     {connected:true,owner,repo,entries:[{title:'unverified and incomplete'}]},
   ]){
     vi.spyOn(globalThis,'fetch').mockResolvedValue(Response.json(payload));
     expect(await fetchPrivateLibrary()).toMatchObject({status:'unavailable'});
     vi.restoreAllMocks();
   }
 });
 it('preserves recovery messaging for invalid canonical catalogue',async()=>{
   vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response('',{status:409}));
   expect(await fetchPrivateLibrary()).toMatchObject({
     status:'unavailable',message:expect.stringContaining('recovery'),
   });
 });
});
