import {describe,expect,it} from 'vitest';
import {createPageRetry} from './pageRetry';
import {ChangedMediaError,TemporaryMediaError} from './privateMedia';

describe('bounded page retry',()=>{
 it('recovers from a short drop, stops at its limit, then fails fast until a page loads',async()=>{
  const waits:number[]=[];
  const retry=createPageRetry(async ms=>{waits.push(ms);});
  const signal=new AbortController().signal;
  let calls=0;
  const failing=(times:number)=>async()=>{if(calls++<times)throw new TypeError('Failed to fetch');return 'page';};
  await expect(retry.run(failing(2),signal)).resolves.toBe('page');
  expect(waits).toEqual([800,2000]);
  calls=0;
  await expect(retry.run(failing(99),signal)).rejects.toThrow('Failed to fetch');
  expect(calls).toBe(4);
  calls=0;
  await expect(retry.run(failing(99),signal)).rejects.toThrow();
  expect(calls).toBe(1);
  retry.resume();calls=0;
  await expect(retry.run(async()=>{if(calls++<1)throw new TemporaryMediaError('502');return 1;},signal)).resolves.toBe(1);
 });
 it('never repeats integrity or access failures, or a closed chapter',async()=>{
  const retry=createPageRetry(async()=>{});
  let calls=0;
  for(const error of [new ChangedMediaError('409'),Error('Private image checksum mismatch')]){
   calls=0;
   await expect(retry.run(async()=>{calls++;throw error;},new AbortController().signal)).rejects.toBe(error);
   expect(calls).toBe(1);
  }
  const closed=new AbortController();closed.abort();calls=0;
  await expect(retry.run(async()=>{calls++;throw new TypeError('aborted');},closed.signal)).rejects.toThrow();
  expect(calls).toBe(1);
 });
});
