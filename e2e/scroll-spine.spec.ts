import {test,expect,type Page} from '@playwright/test';

const palettes={"sepia":"#94703e","paper":"#5d7688","charcoal":"#a5aeb6","midnight":"#638fd9","ocean":"#387ca0","plum":"#b480b6","night":"#929292","sage":"#527958"};
async function spine(page:Page,selector:string){
 return page.locator(selector).evaluate(el=>{
  const s=getComputedStyle(el),thumb=getComputedStyle(el,'::-webkit-scrollbar-thumb');
  return {colour:s.getPropertyValue('--library-scroll-thumb').trim(),track:s.getPropertyValue('--library-scroll-track').trim(),
   standard:s.scrollbarColor,width:s.scrollbarWidth,pseudoWidth:getComputedStyle(el,'::-webkit-scrollbar').width,
   gradient:thumb.backgroundImage,glow:thumb.boxShadow,radius:thumb.borderTopLeftRadius,overflow:s.overflowY};
 });
}
test('all eight palettes follow the active theme on the document and nested navigation',async({page,browserName})=>{
 await page.setViewportSize({width:1280,height:900});
 await page.goto('/');
 for(const [id,colour] of Object.entries(palettes)){
  const name=id[0]!.toUpperCase()+id.slice(1);
  await page.getByRole('button',{name:'Use '+name+' theme'}).click();
  await expect(page.locator('.app-shell')).toHaveClass(new RegExp('theme-'+id));
  for(const selector of ['html','.manga-nav-links']){
   const style=await spine(page,selector);
   expect(style.colour).toBe(colour);expect(style.track).toMatch(/^#[a-f0-9]{6}$/);
   if(browserName==='chromium'){
    expect(style.standard).toBe('auto');expect(style.pseudoWidth).toBe(selector==='html'?'18px':'10px');
    expect(style.gradient).toContain('linear-gradient');expect(style.glow).toContain('inset');expect(style.radius).toBe('999px');
   }else if(browserName==='firefox'){
    expect(style.standard).not.toBe('auto');expect(style.width).toBe(selector==='html'?'auto':'thin');
   }
  }
 }
 await page.reload();await expect(page.locator('.app-shell')).toHaveClass(/theme-sage/);
 expect((await spine(page,'html')).colour).toBe(palettes.sage);
});
test('reader and nested chapter picker retain native scrolling and theme',async({page,browserName})=>{
 await page.setViewportSize({width:390,height:768});
 await page.goto('/');
 await page.getByRole('button',{name:'Use Night theme'}).click();
 await page.goto('/manga/mng_lanternarchive/chapters/ch_lanternopening');
 await expect(page.locator('.vertical-page')).toHaveCount(5);
 expect((await spine(page,'html')).colour).toBe(palettes.night);
 expect((await spine(page,'.reader-shell')).colour).toBe(palettes.night);
 await page.locator('.vertical-page').nth(2).evaluate(el=>el.scrollIntoView({block:'start'}));
 await expect(page.locator('.page-navigation')).toContainText('Page 3 of 5');
 await page.getByRole('button',{name:'Jump to chapter'}).click();
 await expect(page.getByRole('dialog',{name:'Choose chapter'})).toBeVisible();
 const panel=await spine(page,'.manga-picker-results');
 expect(panel.colour).toBe(palettes.night);expect(panel.overflow).toBe('auto');
 if(browserName==='chromium'){expect(panel.pseudoWidth).toBe('10px');expect(panel.gradient).toContain('linear-gradient');}
 if(browserName==='firefox')expect(panel.standard).not.toBe('auto');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
});
test('system high-contrast mode restores native unstyled scrollbars',async({page,browserName})=>{
 test.skip(browserName==='webkit','WebKit does not expose forced-colour emulation');
 await page.goto('/');
 await expect(page.locator('.manga-nav-links')).toBeVisible();
 await page.emulateMedia({forcedColors:'active'});
 for(const selector of ['html','.manga-nav-links']){
  const style=await spine(page,selector);
  expect(style.standard).toBe('auto');expect(style.width).toBe('auto');
  if(browserName==='chromium')expect(style.gradient).toBe('none');
 }
});

test('native thumb hover and active rules strengthen the glow without animation',async({page,browserName})=>{
 test.skip(browserName!=='chromium','Chromium exposes the native thumb rule CSSOM');
 await page.goto('/');
 await expect(page.locator('.app-shell')).toBeVisible();
 const rules=await page.evaluate(()=>{
  const matches:string[]=[];
  function walk(list:CSSRuleList){for(const rule of Array.from(list)){
   if(rule instanceof CSSStyleRule&&rule.selectorText.includes('::-webkit-scrollbar-thumb'))matches.push(rule.cssText);
   if('cssRules' in rule)walk((rule as CSSGroupingRule).cssRules);
  }}
  for(const sheet of Array.from(document.styleSheets)){try{walk(sheet.cssRules);}catch{/* cross-origin sheets are unrelated */}}
  return matches;
 });
 const normal=rules.find(rule=>rule.includes('linear-gradient')&&rule.includes('box-shadow'));
 const hover=rules.find(rule=>rule.includes('::-webkit-scrollbar-thumb:hover')&&rule.includes('::-webkit-scrollbar-thumb:active'));
 expect(normal).toContain('4px 1px');expect(hover).toContain('5px 2px');
 expect([normal,hover].join(' ')).not.toMatch(/(?:animation|transition)\\s*:/);
});
