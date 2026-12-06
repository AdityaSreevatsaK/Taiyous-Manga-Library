import {test,expect,type Page} from '@playwright/test';
const id='mng_synthetic_synopsis',key='taiyou-manga:personal-synopsis:v1:'+id;
const entry={kind:'manga',id,title:'Synthetic Cloud Synopsis',aliases:[],creators:['Synthetic Author'],tags:[],publicationStatus:'ongoing',direction:'vertical',synopsis:'Original source synopsis.',chapters:Array.from({length:61},(_,i)=>({id:'ch_synthetic_synopsis_'+String(i+1).padStart(3,'0'),label:'Chapter '+(i+1),sequence:i+1,pageCount:1}))};
async function mockCatalogue(page:Page){
 await page.route('**/api/library',r=>r.fulfill({json:{connected:true,owner:'AdityaSreevatsaK',repo:'AdityaSreevatsaK/Taiyous-Manga',entries:[entry],revision:'a'.repeat(40)}}));
}
async function open(page:Page){await page.goto('/library');await page.locator('.book-card').filter({hasText:entry.title}).click();}
test('two independent browser contexts see the same cloud synopsis and reject stale edits',async({browser,baseURL})=>{
 let state:{revision:number;synopsis:string|null}={revision:0,synopsis:null};
 const first=await browser.newContext({baseURL}),second=await browser.newContext({baseURL});
 try{
  async function configure(page:Page){
   await mockCatalogue(page);
   await page.route('**/api/synopsis/'+id,r=>{
    if(r.request().method()==='GET')return r.fulfill({json:state});
    const body=r.request().postDataJSON();if(body.revision!==state.revision)return r.fulfill({status:409,json:{error:'Conflict'}});
    state={revision:state.revision+1,synopsis:body.synopsis};return r.fulfill({json:state});
   });
  }
  const a=await first.newPage(),b=await second.newPage();await configure(a);await configure(b);
  await a.addInitScript(({key})=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem(key,'Existing device copy.');sessionStorage.setItem('seeded','1');}},{key});
  await open(a);await open(b);
  await expect(a.getByRole('button',{name:'Edit summary'})).toBeEnabled();
  await expect(b.getByRole('button',{name:'Edit summary'})).toBeEnabled();
  await expect(b.getByRole('button',{name:'Reload cloud synopsis'})).toHaveCount(0);
  await expect(a.getByText('A previous device-local edit is available.',{exact:false})).toBeVisible();
  await a.getByRole('button',{name:'Use device copy in cloud'}).click();
  await expect(a.getByRole('region',{name:'Manga synopsis text'})).toHaveText('Existing device copy.');
  await expect(a.getByRole('button',{name:'Reload cloud synopsis'})).toHaveCount(0);
  expect(await a.evaluate(key=>localStorage.getItem(key),key)).toBeNull();
  await b.getByRole('button',{name:'Edit summary'}).click();
  await b.getByLabel('Personal cloud synopsis').fill('Stale draft.');
  await b.getByRole('button',{name:'Save synopsis'}).click();
  await expect(b.getByRole('status').filter({hasText:'Changed on another device'})).toBeVisible();
  await expect(b.getByLabel('Personal cloud synopsis')).toHaveValue('Stale draft.');
  await b.getByRole('button',{name:'Cancel',exact:true}).click();
  await b.getByRole('button',{name:'Reload cloud synopsis'}).click();
  await expect(b.getByRole('region',{name:'Manga synopsis text'})).toHaveText('Existing device copy.');
  await b.getByRole('button',{name:'Restore original'}).click();
  await expect(b.getByRole('region',{name:'Manga synopsis text'})).toHaveText(entry.synopsis);
  await a.reload();await expect(a.getByRole('region',{name:'Manga synopsis text'})).toHaveText(entry.synopsis);
  expect(state).toEqual({revision:2,synopsis:null});
 }finally{await first.close();await second.close();}
});
test('unconfigured cloud storage preserves the previous device copy',async({page})=>{
 await mockCatalogue(page);
 await page.route('**/api/synopsis/'+id,r=>r.fulfill({status:503,json:{error:'Missing binding'}}));
 await page.addInitScript(({key})=>localStorage.setItem(key,'Existing device copy.'),{key});
 await open(page);
 await expect(page.getByRole('region',{name:'Manga synopsis text'})).toHaveText('Existing device copy.');
 await expect(page.getByRole('button',{name:'Edit summary'})).toBeDisabled();
 await expect(page.getByText('Showing your existing device copy until cloud storage is available.')).toBeVisible();
 expect(await page.evaluate(key=>localStorage.getItem(key),key)).toBe('Existing device copy.');
});
test('chapter list uses 25 items per page and preserves filtering',async({page})=>{
 await mockCatalogue(page);await page.route('**/api/synopsis/'+id,r=>r.fulfill({json:{revision:0,synopsis:null}}));
 await open(page);
 const list=page.getByRole('list',{name:'Available chapters'}),nav=page.getByRole('navigation',{name:'Chapter list pages'});
 await expect(list.getByRole('listitem')).toHaveCount(25);
 await expect(nav).toContainText(/Showing 1–25 of 61/);
 for(const width of [320,390,768,1280]){
  await page.setViewportSize({width,height:900});
  const gaps=await nav.locator('.chapter-page-actions').evaluateAll(groups=>groups.map(g=>{const [a,b]=Array.from(g.querySelectorAll('button')).map(x=>x.getBoundingClientRect());return Math.max(b!.left-a!.right,b!.top-a!.bottom);}));
  expect(gaps.every(g=>g>=6)).toBe(true);
 }
 await nav.getByRole('button',{name:'Next ›'}).click();
 await expect(list.getByRole('listitem')).toHaveCount(25);
 await expect(nav).toContainText(/Showing 26–50 of 61/);
 await nav.getByRole('button',{name:'Last page ›'}).click();
 await expect(list.getByRole('listitem')).toHaveCount(11);
 await page.getByRole('searchbox',{name:'Search chapters'}).fill('61');
 await expect(list.getByRole('listitem')).toHaveCount(1);
 await expect(list).toContainText('Chapter 61');
});
