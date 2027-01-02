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
async function mockLibrary(page:Page,{pages=6,width=800,height=1200}={}){
 const state={revision:'a'.repeat(40),pinned:true,requests:[] as string[]};
 const manga={kind:'manga',id:mangaId,title:'Synthetic Reading Trial',aliases:[],creators:[],tags:[],publicationStatus:'ongoing',direction:'vertical',
  chapters:chapterIds.map((id,sequence)=>({id,label:'Chapter '+(sequence+1),sequence,pageCount:pages}))};
 await page.route('**/api/library',route=>route.fulfill({json:{connected:true,owner,repo,revision:'a'.repeat(40),entries:[manga]}}));
 await page.route('**/api/media/manifest?*',route=>{
  const chapterId=new URL(route.request().url()).searchParams.get('chapterId')!,chapter=chapterIds.indexOf(chapterId);
  return route.fulfill({json:{revision:state.revision,manifest:{schemaVersion:1,mediaKind:'manga',chapterId,
   pages:Array.from({length:pages},(_,i)=>({id:pageId(chapter,i),assetPath:'manga/'+mangaId+'/'+chapterId+'/'+pageId(chapter,i)+'.png',
    mimeType:'image/png',width,height,byteSize:png.length,sha256}))}}});
 });
 await page.route('**/api/media/page?*',route=>route.fulfill({body:png,headers:{'Content-Type':'image/png','Content-Length':String(png.length)}}));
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
