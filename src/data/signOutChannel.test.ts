import {expect,it,vi} from 'vitest';
import {openSignOutChannel} from './signOutChannel';
it('tells other tabs, but not the tab that signed out',async()=>{
 const here=vi.fn(),there=vi.fn();
 const own=openSignOutChannel(here),other=openSignOutChannel(there);
 try{
  own.announce();
  await vi.waitFor(()=>expect(there).toHaveBeenCalledTimes(1));
  expect(here).not.toHaveBeenCalled();
 }finally{own.close();other.close();}
});
