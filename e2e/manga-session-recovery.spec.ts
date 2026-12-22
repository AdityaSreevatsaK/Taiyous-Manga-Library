import {test,expect,type BrowserContext} from '@playwright/test';
import {createHash} from 'node:crypto';
import {parseJournalFields} from '../src/domain/journal';
const owner='AdityaSreevatsaK',repo='AdityaSreevatsaK/Taiyous-Manga',now='2026-01-01T00:00:00.000Z';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/IX8AAAAASUVORK5CYII=','base64');
const sha256=createHash('sha256').update(png).digest('hex');
const mangaId='mng_'+'e'.repeat(24),chapterId='ch_'+'d'.repeat(24);
const pages=Array.from({length:5},(_,i)=>({id:'pg_'+i.toString(16).padStart(24,'0'),mimeType:'image/png',width:800,height:1200,byteSize:png.length,sha256}))
 .map(page=>({...page,assetPath:'manga/'+mangaId+'/'+chapterId+'/'+page.id+'.png'}));
const manga={kind:'manga',id:mangaId,title:'Synthetic Session Trial',aliases:[],creators:[],tags:[],publicationStatus:'ongoing',direction:'vertical',
 chapters:[{id:chapterId,label:'Chapter 1',sequence:0,pageCount:pages.length}]};
/** Synthetic same-origin API shared by every tab in one browser profile. */
async function mockApi(context:BrowserContext){
 const state={valid:true,renewable:false,revision:'a'.repeat(40),logins:0,renewals:0,writes:0,refusedPages:0};
 const denied={status:401,json:{error:'Sign in'}};
 await context.route('**/api/library',r=>r.fulfill(state.valid?{json:{connected:true,owner,repo,revision:state.revision,entries:[manga]}}:denied));
 await context.route('**/api/auth/renew',r=>{state.renewals++;if(state.renewable)state.valid=true;return r.fulfill(state.renewable?{json:{connected:true}}:{status:401,json:{connected:false}});});
 await context.route('**/api/auth/logout',r=>{state.valid=false;return r.fulfill({json:{revoked:true}});});
 await context.route('**/api/auth/login',r=>{state.logins++;return r.fulfill({contentType:'text/html',body:'<h1>Mock OAuth login</h1>'});});
 await context.route(/\/api\/journal(\?.*)?$/,r=>{
  if(r.request().method()==='GET')return r.fulfill(state.valid?{json:{schemaVersion:1,entries:[],nextCursor:null}}:denied);
  state.writes++;
  return r.fulfill(state.valid?{status:201,json:{...parseJournalFields(r.request().postDataJSON()),schemaVersion:1,id:'jrn_'+'a'.repeat(32),revision:1,createdAt:now,updatedAt:now,deletedAt:null}}:denied);
 });
 await context.route('**/api/media/manifest?*',r=>r.fulfill(state.valid?{json:{revision:state.revision,manifest:{schemaVersion:1,mediaKind:'manga',chapterId,pages}}}:denied));
 await context.route('**/api/media/page?*',r=>{
  if(!state.valid)return r.fulfill(denied);
  // Mirrors the gateway: only a pinned descriptor may name an older revision.
  const query=new URL(r.request().url()).searchParams;
  if(!query.has('sha256')&&query.get('revision')!==state.revision){state.refusedPages++;return r.fulfill({status:409,json:{error:'Changed'}});}
  return r.fulfill({body:png,headers:{'Content-Type':'image/png','Content-Length':String(png.length)}});
 });
 return state;
}
test('signing out in one tab clears the others, keeps unsaved text and does not sign in again',async({context})=>{
 const state=await mockApi(context);
 const first=await context.newPage(),journal=await context.newPage(),shelf=await context.newPage();
 await first.goto('/?private=1');await journal.goto('/journal?private=1');await shelf.goto('/library?private=1');
 await expect(shelf.locator('.book-card')).toHaveCount(1);
 await journal.getByRole('button',{name:'Add manga'}).click();
 await journal.getByLabel('Title',{exact:true}).fill('Unsaved synthetic title');
 await journal.getByLabel('Personal notes').fill('Unsaved synthetic notes');
 await first.locator('.cloud-status-toggle').click();
 await first.getByRole('button',{name:'Sign out of Hugging Face'}).click();
 for(const tab of [journal,shelf]){
  await expect(tab.getByText('Signed out in another tab.')).toBeVisible();
  await expect(tab.locator('.site-header,.book-card,.journal-page')).toHaveCount(0);
  await expect(tab).toHaveURL(/auth=signed-out/);
 }
 await expect(shelf.locator('textarea')).toHaveCount(0);
 await expect(journal.getByLabel(/Journal entry: not saved/)).toHaveValue(/Unsaved synthetic title[\s\S]*Unsaved synthetic notes/);
 // Signing in again must not replace the page that still holds the text.
 const opened=context.waitForEvent('page');
 expect(state.logins).toBe(0);
 await journal.getByRole('link',{name:'Sign in with Hugging Face'}).click();
 await expect((await opened).getByRole('heading',{name:'Mock OAuth login'})).toBeVisible();
 await expect(journal.getByLabel(/Journal entry: not saved/)).toBeVisible();
});
test('an expired Journal save keeps the draft, offers sign-in and can then be saved',async({page,context})=>{
 const state=await mockApi(context);
 await page.goto('/journal');
 await page.getByRole('button',{name:'Add manga'}).click();
 await page.getByLabel('Title',{exact:true}).fill('Kept title');
 state.valid=false;
 await page.getByRole('button',{name:'Save entry'}).click();
 await expect(page.getByRole('alert')).toContainText('Sign in');
 await expect(page.getByLabel('Title',{exact:true})).toHaveValue('Kept title');
 expect(state.writes).toBe(1);
 const opened=context.waitForEvent('page');
 await page.getByRole('link',{name:'Sign in again'}).click();
 await opened;state.valid=true;
 await page.getByRole('button',{name:'Save entry'}).click();
 await expect(page.locator('.journal-editor')).toHaveCount(0);
 expect(state.writes).toBe(2);
});
test('a renewable session saves a Journal entry without interrupting the user',async({page,context})=>{
 const state=await mockApi(context);
 await page.goto('/journal');
 await page.getByRole('button',{name:'Add manga'}).click();
 await page.getByLabel('Title',{exact:true}).fill('Renewed title');
 state.valid=false;state.renewable=true;
 await page.getByRole('button',{name:'Save entry'}).click();
 await expect(page.locator('.journal-editor')).toHaveCount(0);
 await expect(page.getByRole('alert')).toHaveCount(0);
 expect(state.renewals).toBe(1);expect(state.writes).toBe(2);
});
async function openChapter(page:import('@playwright/test').Page){
 await page.getByRole('button',{name:/Chapter 1/}).click();
 await expect(page.locator('.vertical-page')).toHaveCount(pages.length);
}
test('reader offers sign-in when the session expires and asks for one renewal only',async({page,context})=>{
 const state=await mockApi(context);
 await context.route('**/api/media/page?*',r=>{state.valid=false;return r.fulfill({status:401,json:{error:'Sign in'}});});
 await page.goto('/library');await page.locator('.book-card').click();await openChapter(page);
 await expect(page.locator('.chapter-preload-progress').getByRole('link',{name:'Sign in again'})).toBeVisible();
 expect(state.renewals).toBe(1);
});
test('an already-read chapter reopens after the library revision changes',async({page,context})=>{
 const state=await mockApi(context);
 await page.goto('/library');await page.locator('.book-card').click();await openChapter(page);
 await expect(page.locator('.chapter-preload-message')).toContainText('Chapter verified');
 await page.getByRole('link',{name:'Shelf ↗'}).click();
 state.revision='b'.repeat(40);
 await page.locator('.cloud-status-toggle').click();
 await page.getByRole('button',{name:'Refresh cloud'}).click();
 await expect(page.getByText('Publication metadata refreshed.',{exact:false})).toBeVisible();
 await page.keyboard.press('Escape');
 await page.locator('.book-card').click();await openChapter(page);
 await expect(page.locator('.vertical-page-image').first()).toBeVisible();
 await expect(page.locator('.chapter-preload-message')).toContainText('Chapter verified');
 expect(state.refusedPages).toBe(0);
});
