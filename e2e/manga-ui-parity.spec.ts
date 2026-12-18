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
  await expect(page.getByText('Explore series',{exact:true})).toHaveCount(0);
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

test('closed Lucide cloud and centre status dot match Novel across eight themes and mobile',async({page})=>{
  const themes=['Sepia','Paper','Charcoal','Midnight','Ocean','Plum','Night','Sage'];
  for(const width of [390,1280]){
    await page.setViewportSize({width,height:900});
    await page.goto('/');
    const icon=page.locator('.manga-cloud-menu .cloud-status-icon');
    const dot=icon.locator('.cloud-status-dot');
    for(const theme of themes){
      await page.getByRole('button',{name:/Choose colour theme/}).click();
      await page.getByRole('button',{name:'Use '+theme+' theme'}).click();
      await expect(icon.locator('svg path')).toHaveCount(1);
      await expect(icon.locator('svg path')).toHaveAttribute('d','M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z');
      const a=await icon.boundingBox(),b=await dot.boundingBox();
      expect(a&&b).toBeTruthy();
      expect(b!.width).toBe(6);
      expect(b!.height).toBe(6);
      expect(Math.abs(b!.x+b!.width/2-(a!.x+a!.width*.51))).toBeLessThanOrEqual(1);
      expect(Math.abs(b!.y+b!.height/2-(a!.y+a!.height*.56))).toBeLessThanOrEqual(1);
    }
  }
});

test('desktop hero fills viewport like Novel while cover keeps its aspect ratio',async({page})=>{
 for(const width of [390,768,1000,1280,1920]){
  await page.setViewportSize({width,height:900});
  await page.goto('/manga/mng_lanternarchive');
  const hero=page.locator('.manga-details-hero'),cover=hero.locator('.detail-cover');
  const a=await hero.boundingBox(),b=await cover.boundingBox();
  expect(a&&b).toBeTruthy();
  expect(Math.abs(b!.width/b!.height-2/3)).toBeLessThan(.025);
  if(width>=1000){
   const viewport=await page.evaluate(()=>document.documentElement.clientWidth);
   expect(a!.x).toBeGreaterThanOrEqual(0);
   expect(a!.x+a!.width).toBeLessThanOrEqual(viewport+1);
   expect(viewport-a!.width).toBeLessThanOrEqual(52);
   expect(b!.width).toBeGreaterThanOrEqual(219);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1)).toBe(false);
 }
});
test('Night and Sage persist and Night reading canvas is truly black',async({page})=>{
 await page.goto('/');
 for(const theme of ['Night','Sage','Night']){
  await page.getByRole('button',{name:/Choose colour theme/}).click();
  await page.getByRole('button',{name:'Use '+theme+' theme'}).click();
  await page.reload();
  await expect(page.locator('.app-shell')).toHaveClass(new RegExp('theme-'+theme.toLowerCase()));
 }
 await page.goto('/manga/mng_lanternarchive');
 await page.getByRole('link',{name:/Read from beginning/}).click();
 await expect(page.locator('.reader-shell')).toBeVisible();
 expect(await page.locator('.reader-shell').evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgb(0, 0, 0)');
});

test('rating controls share a baseline on desktop and wrap safely at split widths',async({page})=>{
 for(const width of [768,1000,1280,1920]){
  await page.setViewportSize({width,height:900});await page.goto('/manga/mng_lanternarchive');
  const controls=page.locator('.manga-hero-rating .hero-rating-choices button');
  await expect(controls).toHaveCount(12);
  const boxes=await controls.evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};}));
  for(const b of boxes){expect(b.h).toBeCloseTo(34,0);expect(b.x+b.w).toBeLessThanOrEqual(width+1);}
  if(width>=1280){for(const b of boxes)expect(Math.abs(b.y-boxes[0]!.y)).toBeLessThanOrEqual(1);}
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
 }
});

test('compact theme palette and hub link preserve navigation across widths',async({page})=>{
 test.setTimeout(90000);
 for(const width of [320,390,768,1280]){
  await page.setViewportSize({width,height:820});
  for(const route of ['/','/manga/mng_lanternarchive']){
   await page.goto(route);
   const trigger=page.getByRole('button',{name:/Choose colour theme/});
   const panel=page.locator('.manga-theme-menu-panel');
   await expect(trigger).toHaveAttribute('aria-expanded','false');
   await expect(panel).toHaveCount(0);
   await trigger.click();
   await expect(panel.getByRole('button')).toHaveCount(8);
   const box=await panel.boundingBox();expect(box).toBeTruthy();
   expect(box!.x).toBeGreaterThanOrEqual(0);expect(box!.x+box!.width).toBeLessThanOrEqual(width+1);
   await expect(panel.locator('[aria-pressed=true]')).toBeFocused();
   await page.keyboard.press('Escape');await expect(trigger).toBeFocused();
   await trigger.click();await page.locator('main').click({position:{x:5,y:5}});
   await expect(panel).toHaveCount(0);
   await trigger.click();await panel.getByRole('button',{name:'Use Sage theme'}).click();
   await expect(trigger).toBeFocused();await expect(panel).toHaveCount(0);
   await page.reload();await expect(trigger).toHaveAccessibleName('Choose colour theme, currently Sage');
   const hub=page.getByRole('link',{name:'Back to Taiyou Hub'});
   await expect(hub).toHaveAttribute('href','https://taiyous-shared-core.pages.dev/');
   await expect(hub).toHaveAttribute('rel','noreferrer');await hub.scrollIntoViewIfNeeded();
   await hub.click({trial:true});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
  }
 }
 await page.goto('/manga/mng_lanternarchive/chapters/ch_lanternopening');
 await expect(page.getByRole('link',{name:'Back to Taiyou Hub'})).toHaveCount(0);
});

test('Advanced search launch matches Novel desktop label and compact responsive control',async({page})=>{
  test.setTimeout(60000);
  await page.setViewportSize({width:1280,height:900});
  await page.goto('/');
  const launch=page.getByRole('button',{name:'Advanced search',exact:true});
  const label=launch.locator('span');
  const search=page.locator('.manga-global-search');
  const theme=page.getByRole('button',{name:/Choose colour theme/});
  for(const name of ['Sepia','Paper','Charcoal','Midnight','Ocean','Plum','Night','Sage']){
    await theme.click();
    await page.getByRole('button',{name:'Use '+name+' theme'}).click();
    await expect(label).toHaveText('Advanced search');
    await expect(label).toBeVisible();
    const style=await launch.evaluate(el=>{
      const s=getComputedStyle(el);
      const luminance=(value:string)=>{
        const rgb=value.match(/[\d.]+/g)!.slice(0,3).map(Number).map(v=>v/255)
          .map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
        return 0.2126*rgb[0]!+0.7152*rgb[1]!+0.0722*rgb[2]!;
      };
      const a=luminance(s.color),b=luminance(s.backgroundColor);
      return {display:s.display,gap:s.gap,radius:s.borderTopLeftRadius,
        font:s.fontSize,weight:s.fontWeight,padding:s.padding,contrast:(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05)};
    });
    // Flex items are blockified by CSS layout: inline-flex computes to flex
    // in this flex masthead. Check the effective layout, not the source token.
    expect(style).toMatchObject({display:'flex',gap:'8px',radius:'10px',font:'12px',weight:'650',padding:'9px 12px'});
    expect(style.contrast).toBeGreaterThanOrEqual(4.5);
  }
  for(const width of [320,390,768,1100,1101,1280,1920]){
    await page.setViewportSize({width,height:900});
    if(width<=1100)await expect(label).toBeHidden();
    else await expect(label).toBeVisible();
    await expect(launch).toBeVisible();
    await expect(launch.locator('svg')).toHaveAttribute('width','16');
    const a=await search.boundingBox(),b=await launch.boundingBox(),c=await theme.boundingBox();
    expect(a&&b&&c).toBeTruthy();
    expect(b!.x).toBeGreaterThanOrEqual(a!.x+a!.width-1);
    expect(c!.x).toBeGreaterThanOrEqual(b!.x+b!.width-1);
    expect(c!.x+c!.width).toBeLessThanOrEqual(width+1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    await launch.click({trial:true});
  }
  await page.setViewportSize({width:1280,height:900});
  await launch.focus();await page.keyboard.press('Enter');
  await expect(page.locator('.advanced-search')).toBeVisible();
  await expect(launch).toHaveAttribute('aria-expanded','true');
  await launch.click();
  await expect(page.locator('.advanced-search')).toHaveCount(0);
});
