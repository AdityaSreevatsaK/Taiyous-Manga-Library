import { test, expect, type Page } from '@playwright/test';

/** Lightweight synthetic-only parity checks, never downloads real manga. */
async function noHorizontalScroll(page: Page) {
  const bounds = await page.evaluate(() => ({
    viewport: window.innerWidth,
    actual: document.documentElement.scrollWidth,
  }));
  expect(bounds.actual).toBeLessThanOrEqual(bounds.viewport);
}
test('home, desktop navigation and transparent brand assets work on both engines', async ({page}) => {
  await page.setViewportSize({width:1280,height:900});
  await page.goto('/');
  await expect(page.getByRole('heading',{name:/Every panel holds a story/})).toBeVisible();
  await expect(page.locator('.manga-nav-links > .site-nav-link')).toHaveCount(6);
  await expect(page.locator('.manga-journal-nav-item').getByRole('link',{name:'Journal'})).toHaveAttribute('href','/journal');
  await expect(page.locator('.wordmark .brand-sun')).toHaveAttribute('src',/sun-light.webp$/);
  await expect(page.locator('#taiyou-favicon')).toHaveAttribute('type','image/svg+xml');
  await expect(page.locator('#taiyou-favicon')).toHaveAttribute('href','/branding/favicon-transparent-light.svg');
  await expect(page.locator('.app-shell')).toHaveClass(/theme-sepia/);
  await expect(page.locator('.editorial-journal')).toBeVisible();
  await expect(page.locator('.editorial-all-books')).toBeVisible();
  await noHorizontalScroll(page);
});
test('mobile More and eight themes stay accessible at narrow widths', async ({page}) => {
  await page.setViewportSize({width:320,height:768});
  await page.goto('/');
  await expect(page.locator('.manga-nav-links > .site-nav-link')).toHaveCount(3);
  await page.locator('.nav-more summary').click();
  await expect(page.locator('.nav-more-menu')).not.toContainText('Analytics');
  await expect(page.locator('.nav-more-menu').getByRole('link',{name:'Journal'})).toHaveAttribute('href','/journal');
  await page.locator('.nav-more-menu').getByRole('link',{name:'All Manga'}).click();
  await expect(page).toHaveURL('/library');
  await page.getByRole('link',{name:'Master',exact:true}).click();
  await expect(page).toHaveURL('/master');
  await page.getByRole('navigation',{name:'Master Controls sections'})
    .getByRole('link',{name:'Analytics'}).click();
  await expect(page).toHaveURL('/master?view=analytics');
  await expect(page.locator('.manga-master-page').getByRole('heading',{name:'Analytics'})).toBeVisible();
  await page.getByRole('button',{name:/Choose colour theme/}).click();
  await expect(page.locator('.manga-theme-menu-choice')).toHaveCount(8);
  const theme=page.getByRole('button',{name:'Use Night theme'});
  await theme.click();
  await expect(page.locator('.app-shell')).toHaveClass(/theme-night/);
  await expect(page.locator('#taiyou-favicon')).toHaveAttribute('href','/branding/favicon-transparent-dark.svg');
  await page.reload();
  await page.getByRole('button',{name:/Choose colour theme/}).click();
  await expect(theme).toHaveAttribute('aria-pressed','true');
  await page.keyboard.press('Escape');
  await noHorizontalScroll(page);
});
test('a whole manga chapter scrolls vertically with original page ratios', async ({page}) => {
  await page.goto('/manga/mng_lanternarchive/chapters/ch_lanternopening');
  const reader=page.getByRole('region',{name:'Manga reader, continuous chapter view'});
  await expect(reader).toBeVisible();
  const pages=page.locator('.vertical-page');
  await expect(pages).toHaveCount(5);
  await expect(page.getByRole('button',{name:/Next page/})).toHaveCount(0);
  const ratios=await pages.evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).aspectRatio));
  expect(ratios).toHaveLength(5);
  for(const ratio of ratios)expect(ratio).toMatch(/680\s*\/\s*920/);
  await page.locator('.vertical-page').nth(2).evaluate(el=>el.scrollIntoView({block:'start'}));
  await expect(page.locator('.page-navigation')).toContainText('Page 3 of 5');
  await expect(page.locator('.vertical-page-image')).toHaveCount(3);
  await noHorizontalScroll(page);
});
test('chapter navigation never advances an individual image', async ({page}) => {
  await page.goto('/manga/mng_lanternarchive/chapters/ch_lanternopening');
  await expect(page.locator('.vertical-page')).toHaveCount(5);
  await page.getByRole('button',{name:/Next chapter/}).click();
  await expect(page).toHaveURL(/\/manga\/the-lantern-archive\/chapters\/02-above-the-rooftops/);
  await expect(page.locator('.vertical-page')).toHaveCount(4);
  await expect(page.locator('.page-navigation')).toContainText('Chapter 2 of 3');
  await page.getByRole('button',{name:/Previous chapter/}).click();
  await expect(page).toHaveURL(/\/manga\/the-lantern-archive\/chapters\/01-the-forgotten-key/);
  await expect(page.locator('.vertical-page')).toHaveCount(5);
  await page.getByRole('button',{name:'Jump to chapter'}).click();
  await expect(page.getByRole('dialog',{name:'Choose chapter'})).toBeVisible();
  await page.locator('.manga-picker-result').filter({hasText:'Afterglow'}).click();
  await expect(page.locator('.vertical-page')).toHaveCount(6);
  await expect(page.getByRole('button',{name:/Next chapter/})).toBeDisabled();
});
test('personal shelves persist without changing publication status',async({page})=>{
  await page.goto('/manga/mng_lanternarchive');
  const original=await page.locator('.detail-sub').textContent();
  await page.getByRole('button',{name:'Add to Trying Out'}).click();
  await expect(page.locator('.collection-change-toast')).toContainText('Trying Out');
  await page.goto('/trying');
  await expect(page.locator('.book-card')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.book-card')).toHaveCount(1);
  await page.goto('/manga/mng_lanternarchive');
  await expect(page.locator('.detail-sub')).toHaveText(original);
});

test('shelf notifications match Novel Library appearance, auto-dismiss and leave on navigation',async({page})=>{
  await page.goto('/manga/mng_lanternarchive');
  await page.getByRole('button',{name:'Add to Trying Out'}).click();
  const toast=page.locator('.collection-change-toast');
  await expect(toast).toContainText('Trying Out');
  await expect(toast).toContainText('Saved to your personal library on this device');
  // Measure the settled toast position, not an intermediate frame of its
  // existing entrance animation (starts 7px above the final 66px anchor).
  await expect.poll(()=>toast.evaluate(el=>getComputedStyle(el).transform)).toBe('none');
  const appearance=await toast.evaluate(el=>{
    const s=getComputedStyle(el),r=el.getBoundingClientRect();
    return {background:s.backgroundColor,color:s.color,borderRadius:s.borderRadius,
      rightGap:window.innerWidth-r.right,top:r.top};
  });
  expect(appearance.background).toBe('rgb(20, 60, 44)');
  expect(appearance.color).toBe('rgb(220, 255, 236)');
  expect(appearance.borderRadius).toBe('11px');
  expect(appearance.rightGap).toBeGreaterThanOrEqual(15);
  expect(appearance.top).toBeGreaterThanOrEqual(60);
  await expect(toast).toHaveCount(0,{timeout:7000});
  await page.locator('.manga-trying-button').click();
  await expect(toast).toHaveCount(1);
  await page.locator('.manga-details-brand-link').click();
  await expect(page).toHaveURL('/');
  await expect(toast).toHaveCount(0);
});

// Network-mocked private reloads must not run behind a service worker.
// Dedicated offline suites continue to exercise real service-worker behaviour.
test.describe('private details scroll with deterministic API interception',()=>{
  test.use({serviceWorkers:'block'});
test('details open at the top from a scrolled private catalogue, history and reload',async({page,context})=>{
  await page.setViewportSize({width:1280,height:720});
  const entries=Array.from({length:32},(_,i)=>({
    kind:'manga',id:'mng_scrolltest'+String(i).padStart(4,'0'),
    title:'Scroll fixture '+String(i).padStart(2,'0'),aliases:[],creators:[],tags:[],
    publicationStatus:'completed',direction:'vertical',
    chapters:Array.from({length:30},(_,j)=>({
      id:'ch_scroll'+String(i).padStart(4,'0')+String(j).padStart(4,'0'),
      label:'Chapter '+(j+1),sequence:j,pageCount:1
    }))
  }));
  let catalogueReads=0;
  await context.route('**/api/library',route=>{
    catalogueReads++;
    return route.fulfill({json:{
      connected:true,owner:'AdityaSreevatsaK',repo:'AdityaSreevatsaK/Taiyous-Manga',
      revision:'a'.repeat(40),entries
    }});
  });
  const scroll=()=>page.evaluate(()=>window.scrollY);
  const atTop=async()=>{
    await expect(page.locator('.manga-details-hero')).toBeVisible();
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await expect.poll(scroll).toBe(0);
    expect(await page.evaluate(()=>history.scrollRestoration)).toBe('manual');
  };
  const scrollDetails=async()=>{
    await page.locator('.manga-tags-card').scrollIntoViewIfNeeded();
    await expect.poll(scroll).toBeGreaterThan(300);
  };
  await page.goto('/library');
  const card=page.getByRole('link',{name:'View Scroll fixture 31',exact:true});
  await card.scrollIntoViewIfNeeded();
  await expect.poll(scroll).toBeGreaterThan(600);
  await card.click();
  await atTop();
  await scrollDetails();
  const beforeReload=catalogueReads;
  await page.reload();
  await expect.poll(()=>catalogueReads).toBeGreaterThan(beforeReload);
  await atTop();
  await scrollDetails();
  await page.goBack();
  await expect(page.locator('.book-card')).toHaveCount(32);
  expect(await page.evaluate(()=>history.scrollRestoration)).toBe('auto');
  await page.goForward();
  await atTop();
});
});

test('returning from a scrolled chapter opens series details at the top',async({page})=>{
  await page.goto('/manga/mng_lanternarchive/chapters/ch_lanternopening');
  await page.locator('.vertical-page').nth(3).evaluate(el=>el.scrollIntoView({block:'start'}));
  await expect(page.locator('.page-navigation')).toContainText('Page 4 of 5');
  await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBeGreaterThan(500);
  // Trigger the real same-tab details link without Playwright pre-scrolling it.
  await page.getByRole('link',{name:/Series details/}).evaluate((el:HTMLElement)=>el.click());
  await expect(page.locator('.manga-details-hero')).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBe(0);
});
