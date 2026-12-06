import {test,expect} from '@playwright/test';
test('guided import automatically processes more than one safe batch',async({page})=>{
 await page.route('**/api/library',route=>route.fulfill({status:503,json:{error:'Synthetic outage'}}));
 await page.route('**/api/journal?*',route=>route.fulfill({json:{schemaVersion:1,entries:[],nextCursor:null}}));
 const batches:number[]=[];let version=0;
 await page.route('**/api/journal/import/preview',async route=>{
  const body=route.request().postDataJSON();
  await route.fulfill({json:{version,rows:body.rows.map((r:{sourceRow:number;fields:{title:string}})=>({...r,title:r.fields.title,status:'addition'}))}});
 });
 await page.route('**/api/journal/import/commit',async route=>{
  const body=route.request().postDataJSON();expect(body.version).toBe(version++);batches.push(body.rows.length);
  await route.fulfill({json:{count:body.rows.length,batchId:'synthetic',replayed:false}});
 });
 await page.goto('/journal');await expect(page).toHaveTitle('TML - Reading Journal');
 await page.getByRole('button',{name:'Import spreadsheet'}).click();
 const lines=['Title,Reading status',...Array.from({length:61},(_,i)=>'Synthetic '+(i+1)+',Reading')];
 await page.getByLabel('Choose XLSX or CSV').setInputFiles({name:'synthetic.csv',mimeType:'text/csv',buffer:Buffer.from(lines.join('\n'))});
 await expect(page.getByLabel('Import summary')).toContainText('61 ready to import');
 await page.getByRole('button',{name:'Review import'}).click();
 await expect(batches).toEqual([]);
 await page.getByRole('button',{name:'Import 61 manga'}).click();
 await expect(page.getByText('Imported 61 new entries.')).toBeVisible();
 expect(batches).toEqual([50,11]);
 await expect(page.getByLabel('Import summary')).toContainText('61 imported');
});
test('browser tab title follows navigation and bookmarks',async({page})=>{
 await page.goto('/');await expect(page).toHaveTitle('TML - Home Page');
 await page.goto('/library');await expect(page).toHaveTitle('TML - All Manga');
 await page.goto('/master');await expect(page).toHaveTitle('TML - Master Controls');
 await page.goto('/master?view=analytics');await expect(page).toHaveTitle('TML - Analytics');
 await page.goto('/manga/mng_lanternarchive');await expect(page).toHaveTitle('TML - The Lantern Archive');
 await page.goto('/journal');await expect(page).toHaveTitle('TML - Reading Journal');
});

test('ambiguous reading status is distinct from duplicate titles and can be corrected',async({page})=>{
 await page.route('**/api/journal?*',route=>route.fulfill({json:{schemaVersion:1,entries:[],nextCursor:null}}));
 await page.goto('/journal');
 await page.getByRole('button',{name:'Import spreadsheet'}).click();
 await page.getByLabel('Choose XLSX or CSV').setInputFiles({name:'synthetic.csv',mimeType:'text/csv',buffer:Buffer.from('Title,Reading status\nSynthetic ambiguous,?\nSynthetic valid,Reading')});
 await expect(page.getByLabel('Import summary')).toContainText('1 other rows need review');
 await page.getByText('Review other entries (1)',{exact:true}).click();
 await expect(page.getByText('Original reading status: ?', {exact:true})).toBeVisible();
 await page.getByLabel('Reading status for Synthetic ambiguous').selectOption('On Hold');
 await expect(page.getByLabel('Import summary')).toContainText('2 ready to import');
});
