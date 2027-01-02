import {test,expect,type Page} from '@playwright/test';
import {createHash} from 'node:crypto';
/** Synthetic private library only: no credentials, real catalogue or artwork. */
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/IX8AAAAASUVORK5CYII=','base64');
const sha256=createHash('sha256').update(png).digest('hex');
const owner='AdityaSreevatsaK',repo='AdityaSreevatsaK/Taiyous-Manga';
const mangaId='mng_'+'e'.repeat(24),progressKey='taiyou-manga:progress:v1:'+mangaId;
const chapterIds=['1','2','3'].map(n=>'ch_'+n.repeat(24));
const pageId=(chapter:number,page:number)=>'pg_'+String(chapter)+page.toString(16).padStart(23,'0');
const chapterUrl=(chapter:number,page:number)=>'/manga/'+mangaId+'/chapters/'+chapterIds[chapter]+'?page='+page;
// The service worker would answer for scripts these tests make unavailable.
test.use({serviceWorkers:'block'});
async function mockLibrary(page:Page,{pages=6,width=800,height=1200}={}){
 const state={revision:'a'.repeat(40)};
 const manga={kind:'manga',id:mangaId,title:'Synthetic Reading Trial',aliases:[],creators:[],tags:[],publicationStatus:'ongoing',direction:'vertical',
  chapters:chapterIds.map((id,sequence)=>({id,label:'Chapter '+(sequence+1),sequence,pageCount:pages}))};
 await page.route('**/api/library',route=>route.fulfill({json:{connected:true,owner,repo,revision:'a'.repeat(40),entries:[manga]}}));
 await page.route('**/api/media/manifest?*',route=>{
  const chapterId=new URL(route.request().url()).searchParams.get('chapterId')!,chapter=chapterIds.indexOf(chapterId);
  return route.fulfill({json:{revision:state.revision,manifest:{schemaVersion:1,mediaKind:'manga',chapterId,
   pages:Array.from({length:pages},(_,i)=>({id:pageId(chapter,i),assetPath:'manga/'+mangaId+'/'+chapterId+'/'+pageId(chapter,i)+'.png',
    mimeType:'image/png',width,height,byteSize:png.length,sha256}))}}});
 });
 await page.route('**/api/media/page?*',route=>new URL(route.request().url()).searchParams.get('revision')!==state.revision
  ?route.fulfill({status:409}):route.fulfill({body:png,headers:{'Content-Type':'image/png','Content-Length':String(png.length)}}));
 return state;
}
const savedProgress=(page:Page)=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)??'null')?.progress??null,progressKey);
const seed=(page:Page,chapter:number,index:number)=>page.addInitScript(([key,value])=>{
 if(!localStorage.getItem(key!))localStorage.setItem(key!,value!);
},[progressKey,JSON.stringify({schemaVersion:1,mediaKind:'manga',progress:{mangaId,chapterId:chapterIds[chapter],
 pageIndex:index,pageId:pageId(chapter,index),updatedAt:'2026-12-01T00:00:00.000Z',readingMode:'vertical'}})] as const);

test('a chapter opened from a link saves over a place in another chapter',async({page})=>{
 await seed(page,0,3);await mockLibrary(page);
 await page.goto('/library');
 await expect(page.locator('.book-progress')).toContainText('Chapter 1 of 3');
 await page.locator('.book-card').click();
 await expect(page.locator('.manga-journey-card')).toContainText('1 / 3');
 await page.goto(chapterUrl(1,1));
 await expect(page.locator('.vertical-page-image').first()).toBeVisible();
 await expect.poll(async()=>(await savedProgress(page))?.chapterId).toBe(chapterIds[1]);
 await expect(page.locator('.storage-notice')).toHaveCount(0);
});
test('reloading and reopening a tall page repeatedly keeps the same position',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await mockLibrary(page,{height:6000});
 await page.goto(chapterUrl(0,2));
 const top=()=>page.locator('.vertical-page').nth(1).evaluate(node=>node.getBoundingClientRect().top);
 await expect(page.locator('.vertical-page-image').first()).toBeVisible();
 await expect(page.locator('.chapter-preload-message')).toContainText('Chapter verified');
 await page.evaluate(()=>window.scrollBy(0,900));
 const start=await top();
 await expect.poll(async()=>(await savedProgress(page))?.verticalOffsetRatio).toBeGreaterThan(0.3);
 for(let visit=0;visit<4;visit++){
  if(visit%2)await page.reload();
  else{
   // Not the Series details link: reaching it scrolls the chapter back to its start.
   await page.goto('/manga/'+mangaId);
   await page.getByRole('button',{name:/Resume at saved position/}).click();
  }
  await expect(page.locator('.vertical-page-image').first()).toBeVisible();
  await expect(page.locator('.chapter-preload-message')).toContainText('Chapter verified');
  await expect.poll(async()=>Math.abs(await top()-start)).toBeLessThanOrEqual(24);
 }
});
test('short pages fill the viewport, and a failed chapter recovers without reopening',async({page})=>{
 test.setTimeout(60_000);
 await page.setViewportSize({width:390,height:844});
 await mockLibrary(page,{pages:20,width:1600,height:700});
 let broken=true;
 await page.route('**/api/media/page?*',route=>broken?route.abort():route.fallback());
 await page.goto(chapterUrl(0,1));
 await expect(page.locator('.chapter-preload-message')).toContainText('missing pages',{timeout:20_000});
 broken=false;
 await page.getByRole('button',{name:'Retry all'}).click();
 await expect(page.locator('.chapter-preload-message')).toContainText('Chapter verified');
 await expect(page.locator('.vertical-page-error')).toHaveCount(0);
 await page.locator('.vertical-page').nth(9).evaluate(node=>node.scrollIntoView({block:'start'}));
 await expect.poll(()=>page.evaluate(()=>[...document.querySelectorAll('.vertical-page')].filter(node=>{
  const box=node.getBoundingClientRect();
  return box.bottom>1&&box.top<window.innerHeight-1&&!node.querySelector('img');
 }).length)).toBe(0);
 expect(await page.locator('.vertical-page-image').count()).toBeLessThanOrEqual(12);
});
test('a library change while reading keeps later pages loading',async({page})=>{
 const state=await mockLibrary(page,{pages:12});
 await page.goto(chapterUrl(0,1));
 await expect(page.locator('.chapter-preload-message')).toContainText('Chapter verified');
 state.revision='b'.repeat(40);
 await page.locator('.vertical-page').nth(8).evaluate(node=>node.scrollIntoView({block:'start'}));
 await expect(page.locator('.vertical-page').nth(8).locator('img')).toBeVisible();
 await expect(page.locator('.vertical-page-error')).toHaveCount(0);
});
test('a place in a removed chapter is set aside unchanged, then progress saves again',async({page})=>{
 const old=JSON.stringify({schemaVersion:1,mediaKind:'manga',progress:{mangaId,chapterId:'ch_removed0001',pageIndex:0,
  pageId:'pg_removed0001',updatedAt:'2026-12-01T00:00:00.000Z'}});
 await page.addInitScript(([key,value])=>{if(!Object.keys(localStorage).some(name=>name.includes('progress')))localStorage.setItem(key!,value!);},[progressKey,old]);
 await mockLibrary(page);
 await page.goto(chapterUrl(1,1));
 await expect(page.locator('.vertical-page-image').first()).toBeVisible();
 expect(await page.evaluate(key=>localStorage.getItem(key),progressKey)).toBe(old);
 await page.getByRole('button',{name:'Set aside and continue'}).click();
 await expect(page.getByRole('button',{name:'Set aside and continue'})).toHaveCount(0);
 await expect.poll(async()=>(await savedProgress(page))?.chapterId).toBe(chapterIds[1]);
 expect(await page.evaluate(()=>Object.entries(localStorage).filter(([key])=>key.includes('progress-recovery')).map(([,value])=>value))).toEqual([old]);
});
test('leaving while a chapter loads stays away and keeps unsaved comments',async({page})=>{
 await mockLibrary(page);
 let release=()=>{};
 const held=new Promise<void>(resolve=>{release=resolve;});
 await page.route('**/api/media/manifest?*',async route=>{await held;await route.fallback();});
 await page.goto('/manga/'+mangaId);
 const comments=page.getByLabel('My comments / reading notes');
 await comments.fill('Not saved yet');
 const manifest=page.waitForResponse('**/api/media/manifest?*');
 await page.getByRole('button',{name:/Start reading/}).click();
 await page.getByRole('link',{name:"Taiyou's Manga Library home"}).click();
 await expect(comments).toHaveCount(0);
 release();await manifest;
 await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,300)));
 await expect(page).toHaveURL(url=>url.pathname==='/');
 await page.goBack();
 await expect(comments).toHaveValue('Not saved yet');
});
test('a missing Journal script leaves the rest of the app usable',async({page})=>{
 await mockLibrary(page);
 await page.route(/MangaJournal[^/]*\.(?:js|tsx)/,route=>route.abort());
 await page.goto('/journal');
 await expect(page.getByRole('heading',{name:'Reading Journal could not be opened'})).toBeVisible();
 await page.getByRole('link',{name:'Taiyou Manga home'}).click();
 await expect(page.locator('.manga-editorial-home')).toBeVisible();
});
