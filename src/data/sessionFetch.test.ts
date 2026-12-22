import {afterEach,describe,expect,it,vi} from 'vitest';
import {fetchWithSession,RenewalUnavailableError,resetSessionRenewalForTests,SessionExpiredError} from './sessionFetch';
import {fetchPrivateChapter} from './privateMedia';
import {JournalError,saveJournal} from './journalGateway';
import {parseJournalFields} from '../domain/journal';
const RENEW='/api/auth/renew';
/** Fake same-origin API: requests succeed only while the session is valid. */
function api(renewStatus:number,startValid=false){
 let valid=startValid;
 const calls:string[]=[],bodies:unknown[]=[];
 vi.spyOn(globalThis,'fetch').mockImplementation(async(input,init)=>{
  const path=String(input);calls.push(path);
  if(path===RENEW){await Promise.resolve();valid=renewStatus===200;return new Response('{}',{status:renewStatus});}
  bodies.push(init?.body);
  return new Response('{}',{status:valid?200:401});
 });
 return {calls,bodies,renewals:()=>calls.filter(path=>path===RENEW).length};
}
afterEach(()=>{resetSessionRenewalForTests();vi.restoreAllMocks();vi.useRealTimers();});
describe('shared session renewal',()=>{
 it('leaves a working request alone',async()=>{
  const {calls}=api(200,true);
  expect((await fetchWithSession('/api/library')).status).toBe(200);
  expect(calls).toEqual(['/api/library']);
 });
 it('shares one renewal between concurrent requests and replays each once',async()=>{
  const {calls,renewals}=api(200);
  const results=await Promise.all(['/a','/b','/c'].map(path=>fetchWithSession(path)));
  expect(results.map(r=>r.status)).toEqual([200,200,200]);
  expect(renewals()).toBe(1);
  for(const path of ['/a','/b','/c'])expect(calls.filter(call=>call===path)).toHaveLength(2);
 });
 it('replays a rejected write with the same body',async()=>{
  const {bodies}=api(200);
  expect((await fetchWithSession('/write',{method:'POST',body:'{"title":"Test"}'})).status).toBe(200);
  expect(bodies).toEqual(['{"title":"Test"}','{"title":"Test"}']);
 });
 it('never replays more than once',async()=>{
  const spy=vi.spyOn(globalThis,'fetch').mockImplementation(async input=>new Response('{}',{status:String(input)===RENEW?200:401}));
  expect((await fetchWithSession('/a')).status).toBe(401);
  expect(spy).toHaveBeenCalledTimes(3);
 });
 it('does not repeat a refused renewal for every page, then allows a later attempt',async()=>{
  vi.useFakeTimers({toFake:['Date']});
  const {renewals}=api(401);
  for(let page=0;page<5;page++)expect((await fetchWithSession('/page')).status).toBe(401);
  expect(renewals()).toBe(1);
  vi.setSystemTime(Date.now()+11_000);
  await fetchWithSession('/page');
  expect(renewals()).toBe(2);
 });
 it('reports a failed renewal attempt without replaying or claiming a missing sign-in',async()=>{
  const {calls}=api(503);
  await expect(fetchWithSession('/write',{method:'POST'})).rejects.toBeInstanceOf(RenewalUnavailableError);
  expect(calls).toEqual(['/write',RENEW]);
 });
 it('gives the reader and Journal a recognisable expiry when renewal is refused',async()=>{
  api(401);
  await expect(fetchPrivateChapter('mng_synthetic01','ch_synthetic01')).rejects.toBeInstanceOf(SessionExpiredError);
  const error=await saveJournal(parseJournalFields({title:'Test',status:'Reading'})).catch((e:unknown)=>e);
  expect(error).toBeInstanceOf(JournalError);expect((error as JournalError).status).toBe(401);
 });
});
