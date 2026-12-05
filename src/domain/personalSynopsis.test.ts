import {describe,it,expect} from 'vitest';
import {parseSynopsisState,validateSynopsis} from './personalSynopsis';
describe('personal synopsis validation',()=>{
 it('preserves explicit reset and zero-revision absence',()=>{
  expect(parseSynopsisState({revision:0,synopsis:null})).toEqual({revision:0,synopsis:null});
  expect(parseSynopsisState({revision:2,synopsis:null})).toEqual({revision:2,synopsis:null});
  expect(()=>parseSynopsisState({revision:0,synopsis:'x'})).toThrow();
 });
 it('rejects invalid revisions, fields, oversized text and control characters',()=>{
  for(const v of [{revision:-1,synopsis:null},{revision:1.2,synopsis:null},{revision:1,synopsis:null,other:1},{revision:1,synopsis:42}])expect(()=>parseSynopsisState(v)).toThrow();
  for(const v of [' ','x'.repeat(2001),'bad\u0000text'])expect(()=>validateSynopsis(v)).toThrow();
  expect(validateSynopsis('  Synthetic text\nAnother line  ')).toBe('Synthetic text\nAnother line');
 });
});
