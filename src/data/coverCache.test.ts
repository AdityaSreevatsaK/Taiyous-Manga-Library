import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {clearMangaCoverCache,isCurrentCatalogueRevision,loadMangaCover,setCoverCatalogueRevision} from './coverCache';
import {demoEntries} from './fixtures';
import type {MangaEntry} from '../domain/types';

const image='cover-binary';
const entries:MangaEntry[]=Array.from({length:8},(_,i)=>{
 const id='mng_testcover'+String(i);
 return {...demoEntries[0]!,id,cover:{assetPath:'covers/'+id+'.webp',
  mimeType:'image/webp',width:2,height:3,byteSize:image.length,sha256:'a'.repeat(64)}};
});
const validResponse=()=>new Response(image,{headers:{'Content-Type':'image/webp'}});
function controlledFetch(){
 const releases:Array<(response:Response)=>void>=[];
 const spy=vi.spyOn(globalThis,'fetch').mockImplementation(()=>new Promise<Response>(resolve=>releases.push(resolve)));
 return {spy,releases};
}
beforeEach(async()=>{
 vi.stubGlobal('navigator',{onLine:true});
 vi.stubGlobal('indexedDB',undefined);
 await clearMangaCoverCache();
 setCoverCatalogueRevision('a'.repeat(40));
});
afterEach(async()=>{
 await clearMangaCoverCache();
 vi.restoreAllMocks();vi.unstubAllGlobals();
});
describe('cached chapter manifest revision',()=>{
 it('stops matching once the library revision changes or the user signs out',async()=>{
  const first='a'.repeat(40),second='b'.repeat(40);
  expect(isCurrentCatalogueRevision(first)).toBe(true);
  setCoverCatalogueRevision(second);
  expect(isCurrentCatalogueRevision(first)).toBe(false);
  expect(isCurrentCatalogueRevision(second)).toBe(true);
  await clearMangaCoverCache();
  expect(isCurrentCatalogueRevision(second)).toBe(false);
 });
});
describe('private cover download concurrency',()=>{
 it('limits cold requests to four, shares duplicates and releases a failed slot',async()=>{
  const {spy,releases}=controlledFetch();
  const tasks=entries.map(loadMangaCover);
  expect(loadMangaCover(entries[0]!)).toBe(tasks[0]);
  await vi.waitFor(()=>expect(spy).toHaveBeenCalledTimes(4));
  releases[0]!(new Response('',{status:503}));
  expect(await tasks[0]).toBeNull();
  await vi.waitFor(()=>expect(spy).toHaveBeenCalledTimes(5));
  releases[1]!(validResponse());
  await vi.waitFor(()=>expect(spy).toHaveBeenCalledTimes(6));
  releases[2]!(validResponse());releases[3]!(validResponse());
  await vi.waitFor(()=>expect(spy).toHaveBeenCalledTimes(8));
  releases.slice(4).forEach(release=>release(validResponse()));
  const result=await Promise.all(tasks);
  expect(result.slice(1).every(blob=>blob?.size===image.length)).toBe(true);
  expect(spy).toHaveBeenCalledTimes(8);
 });
 it('serves a hot cache hit immediately while four other downloads are blocked',async()=>{
  const {spy,releases}=controlledFetch();
  const first=loadMangaCover(entries[0]!);
  await vi.waitFor(()=>expect(spy).toHaveBeenCalledTimes(1));
  releases[0]!(validResponse());
  const cached=await first;
  expect(cached).not.toBeNull();
  const tasks=entries.slice(1,6).map(loadMangaCover);
  await vi.waitFor(()=>expect(spy).toHaveBeenCalledTimes(5));
  expect(await loadMangaCover(entries[0]!)).toBe(cached);
  expect(spy).toHaveBeenCalledTimes(5);
  releases[1]!(validResponse());
  await vi.waitFor(()=>expect(spy).toHaveBeenCalledTimes(6));
  releases.slice(2).forEach(release=>release(validResponse()));
  await Promise.all(tasks);
 });
 it('discards pending and queued old-session results on sign-out without new requests',async()=>{
  const {spy,releases}=controlledFetch();
  const tasks=entries.map(loadMangaCover);
  await vi.waitFor(()=>expect(spy).toHaveBeenCalledTimes(4));
  expect(await clearMangaCoverCache()).toBe(true);
  releases.forEach(release=>release(validResponse()));
  expect(await Promise.all(tasks)).toEqual(entries.map(()=>null));
  expect(spy).toHaveBeenCalledTimes(4);
  setCoverCatalogueRevision('b'.repeat(40));
  const fresh=loadMangaCover(entries[0]!);
  await vi.waitFor(()=>expect(spy).toHaveBeenCalledTimes(5));
  expect(String(spy.mock.calls[4]![0])).toContain('revision='+'b'.repeat(40));
  releases[4]!(validResponse());expect(await fresh).not.toBeNull();
 });
});
