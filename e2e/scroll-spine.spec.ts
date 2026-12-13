import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';

const palettes={"sepia":"#94703e","paper":"#5d7688","charcoal":"#a5aeb6","midnight":"#638fd9","ocean":"#387ca0","plum":"#b480b6","night":"#929292","sage":"#527958"};
const tracks:Record<string,string>={"sepia":"#efe4d1","paper":"#f3f5f5","charcoal":"#23292e","midnight":"#12243a","ocean":"#dcecf6","plum":"#2a2134","night":"#000000","sage":"#dce7d7"};
// Vite's CSS minifier may serialise equivalent colours with short hex.
function canonicalHex(value:string){return value.toLowerCase().replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/, '#$1$1$2$2$3$3');}
// Firefox's headless environment can override native scrollbar widths to none.
// Compare against an independent native control in the same browser, rather
// than accepting a hidden application scrollbar unconditionally.
async function nativeWidth(page:Page,width:'auto'|'thin'){
 return page.evaluate(value=>{
  const probe=document.createElement('div');
  probe.style.cssText='position:fixed;left:-10000px;width:100px;height:100px;overflow:scroll;scrollbar-width:'+value;
  document.body.append(probe);
  try{return getComputedStyle(probe).scrollbarWidth;}finally{probe.remove();}
 },width);
}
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
  await page.getByRole('button',{name:/Choose colour theme/}).click();
  await page.getByRole('button',{name:'Use '+name+' theme'}).click();
  await expect(page.locator('.app-shell')).toHaveClass(new RegExp('theme-'+id));
  for(const selector of ['html','.manga-nav-links']){
   const style=await spine(page,selector);
   expect(canonicalHex(style.colour)).toBe(colour);expect(canonicalHex(style.track)).toBe(tracks[id]);
   if(browserName==='chromium'){
    expect(style.standard).toBe('auto');expect(style.pseudoWidth).toBe(selector==='html'?'18px':'10px');
    expect(style.gradient).toContain('linear-gradient');expect(style.glow).toContain('inset');expect(style.radius).toBe('999px');
   }else if(browserName==='firefox'){
    expect(style.standard).not.toBe('auto');expect(style.width).toBe(await nativeWidth(page,selector==='html'?'auto':'thin'));
   }
  }
 }
 await page.reload();await expect(page.locator('.app-shell')).toHaveClass(/theme-sage/);
 expect((await spine(page,'html')).colour).toBe(palettes.sage);
});
test('reader and nested chapter picker retain native scrolling and theme',async({page,browserName})=>{
 await page.setViewportSize({width:390,height:768});
 await page.goto('/');
 await page.getByRole('button',{name:/Choose colour theme/}).click();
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
  expect(style.standard).toBe('auto');expect(style.width).toBe(await nativeWidth(page,'auto'));
  if(browserName==='chromium')expect(style.gradient).toBe('none');
 }
});

test('native thumb hover and active rules strengthen the glow without animation',async({page,browserName})=>{
 // Verify the authored rules directly, independently of browser CSSOM
 // serialisation/minification. The all-theme test verifies the actual computed
 // gradient and inset shadow in Chromium.
 const source=readFileSync('src/scroll-spine.css','utf8');
 const normal=source.match(/::\-webkit-scrollbar-thumb\s*\{([^}]+)\}/)?.[1];
 const interaction=source.match(/::\-webkit-scrollbar-thumb:hover\s*,[^{}]*::\-webkit-scrollbar-thumb:active\s*\{([^}]+)\}/)?.[1];
 expect(normal).toBeDefined();expect(interaction).toBeDefined();
 expect(normal).toMatch(/box-shadow:\s*inset 0 0 4px 1px/);
 expect(interaction).toMatch(/box-shadow:\s*inset 0 0 5px 2px/);
 expect(source).not.toMatch(/(?:animation|transition|scroll-behavior)\s*:/);
 expect(source).toMatch(/scrollbar-width:thin/);
 expect(source).toMatch(/html,\.app-shell \.reader-shell:fullscreen\{scrollbar-width:auto\}/);
 expect(source).toMatch(/@media \(forced-colors:active\)[^}]*scrollbar-width:auto;scrollbar-color:auto/);
 await page.goto('/');
 await expect(page.locator('.app-shell')).toBeVisible();
 if(browserName==='chromium'){
  const style=await spine(page,'html');
  expect(style.glow).toContain('inset');
  // Native scrollbar pseudo-state is browser-controlled (including in
  // headless touch contexts); either authored state is valid at this instant.
  // The source checks above independently require BOTH exact strengths.
  expect(style.glow).toMatch(/0px 0px (?:4px 1px|5px 2px) inset$/);
  expect(style.gradient).toContain('linear-gradient');
 }
});
