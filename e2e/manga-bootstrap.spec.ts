import {test,expect} from '@playwright/test';
const owner='AdityaSreevatsaK',repo='AdityaSreevatsaK/Taiyous-Manga';
const connected={connected:true,owner,repo,entries:[],revision:'a'.repeat(40)};
test('themed opening screen hides sign-in and sample UI while existing session restores',async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('taiyou-manga:reader-preferences',JSON.stringify({schemaVersion:1,mediaKind:'manga',preferences:{direction:null,fit:'page',theme:'night'}})));
 let release!:()=>void;const wait=new Promise<void>(r=>{release=r});
 await page.route('**/api/library',async r=>{await wait;await r.fulfill({json:connected});});
 await page.goto('/');
 const splash=page.locator('.library-bootstrap');
 await expect(splash).toBeVisible();await expect(splash).toContainText("Taiyou's Manga Library");
 await expect(splash).toContainText('Opening your library');
 await expect(splash).toHaveCSS('background-color','rgb(0, 0, 0)');
 await expect(page.locator('.site-header')).toHaveCount(0);
 await expect(page.getByText('Sign in with Hugging Face',{exact:true})).toHaveCount(0);
 release();
 await expect(splash).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'Your manga library awaits'})).toBeVisible();
 await expect(page.locator('.cloud-status-toggle')).toHaveAttribute('aria-label','Cloud settings, connected');
 await expect(page).toHaveTitle('TML - Home Page');
});
test('eligible expired session renews before showing the library; no forced login',async({page})=>{
 let reads=0,renewals=0;
 await page.route('**/api/library',r=>{reads++;return r.fulfill(reads===1?{status:401,json:{connected:false}}:{json:connected})});
 await page.route('**/api/auth/renew',r=>{renewals++;expect(r.request().method()).toBe('POST');return r.fulfill({json:{connected:true}})});
 await page.goto('/journal');
 await expect(page.getByRole('heading',{name:'Manga Reading Journal'})).toBeVisible();
 await expect(page.locator('.library-bootstrap')).toHaveCount(0);
 expect(reads).toBe(2);expect(renewals).toBe(1);
 await expect(page).toHaveURL(/\/journal$/);
});
test('no existing session leaves manual recovery available without redirect or indefinite loading',async({page})=>{
 await page.route('**/api/library',r=>r.fulfill({status:401,json:{connected:false}}));
 await page.route('**/api/auth/renew',r=>r.fulfill({status:401,json:{connected:false}}));
 await page.goto('/');
 await expect(page.locator('.library-bootstrap')).toHaveCount(0);
 await page.locator('.cloud-status-toggle').click();
 await expect(page.getByRole('link',{name:'Sign in with Hugging Face'})).toHaveAttribute('href','/api/auth/login');
 await expect(page).toHaveURL(/\/$/);
});

test('sample catalogue remains accessible after anonymous session discovery completes',async({page})=>{
 await page.route('**/api/library',r=>r.fulfill({status:401,json:{connected:false}}));
 await page.route('**/api/auth/renew',r=>r.fulfill({status:401,json:{connected:false}}));
 await page.goto('/');
 await expect(page.getByRole('heading',{name:/Every panel holds a story/})).toBeVisible();
 for(const selector of ['.editorial-grand','.editorial-journal','.editorial-shelves','.editorial-all-books','.manga-nav-links'])await expect(page.locator(selector)).toBeVisible();
 const theme=page.getByRole('button',{name:'Choose colour theme, currently Sepia'});
 await expect(theme).toBeVisible();
 await expect(theme).toHaveAttribute('aria-expanded','false');
 await theme.click();
 const palette=page.getByRole('group',{name:'Choose reading colour theme'});
 await expect(palette.getByRole('button')).toHaveCount(8);
 await expect(palette.getByRole('button',{name:'Use Sepia theme'})).toHaveAttribute('aria-pressed','true');
 await page.keyboard.press('Escape');
 await expect(palette).toHaveCount(0);
 await expect(theme).toBeFocused();
 await page.locator('.cloud-status-toggle').click();
 await expect(page.getByText('Sample stories are fictional.',{exact:false})).toBeVisible();
});

// Use the production gate on the local build without changing the other fixture suites.
test('private-first startup redirects once and never shows the sample catalogue',async({page})=>{
 let logins=0;
 await page.route('**/api/library',r=>r.fulfill({status:401,json:{connected:false}}));
 await page.route('**/api/auth/renew',r=>r.fulfill({status:401,json:{connected:false}}));
 await page.route('**/api/auth/login',r=>{logins++;return r.fulfill({contentType:'text/html',body:'<h1>Mock OAuth login</h1>'});});
 await page.goto('/?private=1');
 await expect(page).toHaveURL(/\/api\/auth\/login$/);
 expect(logins).toBe(1);
 await page.goto('/?private=1');
 await expect(page.getByRole('link',{name:'Sign in with Hugging Face'})).toBeVisible();
 await expect(page.locator('.site-header,.editorial-grand')).toHaveCount(0);
 expect(logins).toBe(1);
});
test('private gate handles OAuth callback errors without re-entering sign-in',async({page})=>{
 let logins=0;
 await page.route('**/api/library',r=>r.fulfill({status:401,json:{connected:false}}));
 await page.route('**/api/auth/renew',r=>r.fulfill({status:401,json:{connected:false}}));
 await page.route('**/api/auth/login',r=>{logins++;return r.fulfill({body:'Unexpected redirect'});});
 await page.goto('/?private=1&oauth_error=invalid_callback');
 await expect(page.getByRole('status')).toContainText('Hugging Face sign-in was not completed');
 await expect(page.getByRole('link',{name:'Sign in with Hugging Face'})).toBeVisible();
 await expect(page.locator('.editorial-grand')).toHaveCount(0);
 expect(logins).toBe(0);
});
test('private gate keeps temporary failures separate from missing sessions',async({page})=>{
 await page.route('**/api/library',r=>r.fulfill({status:503,json:{error:'Unavailable'}}));
 await page.goto('/?private=1');
 await expect(page.getByRole('button',{name:'Retry connection'})).toBeVisible();
 await expect(page.locator('.site-header,.editorial-grand')).toHaveCount(0);
 await expect(page.getByRole('link',{name:'Sign in with Hugging Face'})).toHaveCount(0);
});
test('private gate restores a healthy session and signs out without a sample fallback',async({page})=>{
 await page.route('**/api/library',r=>r.fulfill({json:connected}));
 await page.route('**/api/auth/logout',r=>r.fulfill({json:{revoked:true}}));
 await page.goto('/?private=1');
 await expect(page.getByRole('heading',{name:'Your manga library awaits'})).toBeVisible();
 await page.locator('.cloud-status-toggle').click();
 await expect(page.getByRole('button',{name:'Try the sample reader'})).toHaveCount(0);
 await page.getByRole('button',{name:'Sign out of Hugging Face'}).click();
 await expect(page.getByRole('link',{name:'Sign in with Hugging Face'})).toBeVisible();
 await expect(page.locator('.site-header,.editorial-grand')).toHaveCount(0);
 await expect(page).toHaveURL(/auth=signed-out/);
});
