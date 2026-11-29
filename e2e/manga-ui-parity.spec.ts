import {test,expect} from '@playwright/test';

/** Owner-directed parity checks against the established Novel Library patterns.
 * Manga-specific continuous chapter rendering remains unchanged. */
test('journal labels and masthead are centred on the same desktop axis',async({page})=>{
  await page.setViewportSize({width:1280,height:900});
  await page.goto('/');
  const rule=page.locator('.editorial-journal-rule > span:nth-child(2)');
  const heading=page.locator('.editorial-journal-masthead h2');
  await expect(rule).toBeVisible();
  await expect(heading).toBeVisible();
  const a=await rule.boundingBox(),b=await heading.boundingBox();
  expect(a&&b).toBeTruthy();
  expect(Math.abs((a!.x+a!.width/2)-(b!.x+b!.width/2))).toBeLessThanOrEqual(2);
  await expect(page.locator('.editorial-kicker svg')).toBeVisible();
});

test('collection management lives under Master, not the All Manga catalogue',async({page})=>{
  await page.goto('/library');
  await expect(page.locator('.collections-manager')).toHaveCount(0);
  await expect(page.locator('.book-micro')).not.toContainText('Explore series');
  await expect(page.getByRole('searchbox',{name:'Search manga'})).toBeVisible();
  await expect(page.locator('.book-card-cover-link').first()).toHaveAttribute('href',/\/manga\//);
  await page.goto('/master');
  await expect(page.getByRole('heading',{name:'Personal collections'})).toBeVisible();
  await expect(page.getByText('Manage my collections (0)')).toBeVisible();
});

test('manga detail header and management patterns follow the Novel Library',async({page})=>{
  for(const width of [390,768,1280]){
    await page.setViewportSize({width,height:900});
    await page.goto('/manga/mng_lanternarchive');
    await expect(page.locator('.manga-detail-back')).toHaveCount(0);
    await expect(page.locator('.manga-details-hero .manga-hero-title-panel')).toBeVisible();
    await expect(page.getByText('MANGA DETAILS',{exact:true})).toBeVisible();
    await expect(page.locator('.manga-chapter-completion')).toHaveCount(0);
    await expect(page.locator('.manga-management-card .manga-open-master')).toHaveAttribute('href','/master');
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1);
    expect(overflow).toBe(false);
    if(width>700){
      const border=await page.locator('.manga-hero-rating .hero-rating-fieldset')
        .evaluate(el=>getComputedStyle(el).borderTopWidth);
      expect(border).toBe('0px');
    }
  }
});

test('cloud connection dot stays inside the cloud icon and not on the cloud centre',async({page})=>{
  await page.setViewportSize({width:1280,height:900});
  await page.goto('/');
  const icon=page.locator('.manga-cloud-menu .cloud-status-icon');
  const dot=icon.locator('.cloud-status-dot');
  const iconBounds=await icon.boundingBox(),dotBounds=await dot.boundingBox();
  expect(iconBounds&&dotBounds).toBeTruthy();
  expect(dotBounds!.x).toBeGreaterThan(iconBounds!.x+iconBounds!.width/2);
  expect(dotBounds!.y).toBeGreaterThan(iconBounds!.y+iconBounds!.height/2);
  expect(dotBounds!.x+dotBounds!.width).toBeLessThanOrEqual(iconBounds!.x+iconBounds!.width+2);
  expect(dotBounds!.y+dotBounds!.height).toBeLessThanOrEqual(iconBounds!.y+iconBounds!.height+2);
});
