import {describe,expect,it} from 'vitest';
import {autoSignInAllowed,localSampleAllowed} from './signIn';
describe('private-first sign-in',()=>{
 it('never enables sample mode on a hosted origin even with a demo query',()=>{
  for(const host of ['taiyous-manga-library.pages.dev','preview.taiyous-manga-library.pages.dev','example.com']){
   expect(localSampleAllowed(host,'?demo=1')).toBe(false);
  }
  expect(localSampleAllowed('127.0.0.1','')).toBe(true);
  expect(localSampleAllowed('localhost','?private=1')).toBe(false);
 });
 it('permits one automatic attempt and stops on callback errors or explicit logout',()=>{
  expect(autoSignInAllowed('',false)).toBe(true);
  expect(autoSignInAllowed('',true)).toBe(false);
  expect(autoSignInAllowed('?oauth_error=invalid_callback',false)).toBe(false);
  expect(autoSignInAllowed('?auth=signed-out',false)).toBe(false);
 });
});
