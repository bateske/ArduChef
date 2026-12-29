// Run against the offline cookbook, or pass a localhost URL to test the site.
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const {chromium}=createRequire(import.meta.url)('playwright');
const target=process.argv[2]?new URL(process.argv[2]):pathToFileURL(resolve('build/ArduChef.html'));
if(process.argv[2])assert.ok(['127.0.0.1','localhost'].includes(target.hostname));
target.hash='banana-bread';
const browser=await chromium.launch({
  headless:true,executablePath:process.env.CHROMIUM,
  // Playwright hides scrollbars by default, masking shifts on Windows.
  ignoreDefaultArgs:['--hide-scrollbars'],args:['--disable-features=OverlayScrollbar']
});
try {
  const page=await browser.newPage({reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>localStorage.setItem('ArduChef.tour.v1','done'));
  if(target.protocol==='file:')await page.context().setOffline(true);
  await page.goto(target.href);
  await page.waitForFunction(()=>!document.body.inert&&document.querySelector('#name')?.textContent);
  await page.evaluate(()=>document.fonts.ready);

  const bounds=selectors=>page.evaluate(list=>list.map(selector=>{
    const {x,y,width,height}=document.querySelector(selector).getBoundingClientRect();
    return [selector,x,y,width,height];
  }),selectors);
  const header=()=>bounds(['.mast','.toprow','.brand img','nav','#discover','#library','#device','#search','#treat','#sound']);
  const footer=()=>bounds(['footer','#help']);
  const sizes=[[1366,768],[1920,1200],[861,660],[1200,575],[780,360],[390,844],[320,568]];

  for(const full of [false,true]){
    if(full){
      // Fill one whole page and leave one recipe for the next page.
      await page.evaluate(()=>{
        for(let i=0;i<13;i++){
          document.querySelector('#add').click();
          document.querySelector('#following').click();
        }
      });
      await page.waitForSelector('#notice',{state:'hidden'});
    }
    for(const [width,height] of sizes){
      const label=width+'×'+height+(full?' full':' empty');
      await page.setViewportSize({width,height});
      await page.evaluate(()=>window.scrollTo(0,0));
      // Keyboard navigation avoids measuring a temporary button hover.
      await page.mouse.move(0,0);
      const top=await header();
      await page.locator('#library').press('Enter');
      assert.equal(await page.textContent('#count'),full?'13':'0');
      assert.deepEqual(await header(),top,label+' header shifted');
      const bottom=await footer();
      if(width<=860){
        const mobile=await page.evaluate(()=>{
          const start=scrollY,main=document.querySelector('main');
          window.scrollTo(0,document.documentElement.scrollHeight);
          const {top,bottom}=document.querySelector('footer').getBoundingClientRect();
          return {start,offset:scrollY,inner:main.scrollTop,top,bottom,
            nav:document.querySelector('nav').getBoundingClientRect().top,
            end:document.querySelector('#book').getBoundingClientRect().bottom};
        });
        assert.equal(mobile.start,0,label+' starts scrolled');
        assert.equal(mobile.inner,0,label+' nested phone scroll');
        if(full)assert.ok(bottom[0][2]>=height&&mobile.offset>0,label+' expected footer below recipes');
        assert.ok(mobile.top>=mobile.end-1&&mobile.top>=0&&mobile.bottom<=mobile.nav+1,label+' unreachable footer');
      }else{
        const scroll=await page.evaluate(()=>{
          const main=document.querySelector('main'),foot=document.querySelector('footer').getBoundingClientRect();
          const nav=document.querySelector('nav').getBoundingClientRect();
          const edge=nav.y>=foot.bottom?nav.y:innerHeight;
          const initial=main.scrollTop;
          main.scrollTop=main.scrollHeight;
          return {initial,offset:main.scrollTop,gutter:main.offsetWidth-main.clientWidth,
            gap:edge-foot.bottom,outer:document.documentElement.scrollHeight-innerHeight,
            overflow:main.scrollWidth-main.clientWidth};
        });
        assert.equal(scroll.initial,0,label+' starts scrolled');
        assert.ok(scroll.gap>=-1&&scroll.gap<=10,label+' footer detached from bottom');
        assert.ok(scroll.outer<=1&&scroll.overflow<=1,label+' outer or horizontal overflow');
        if(full)assert.ok(scroll.offset>0&&scroll.gutter>0,label+' expected classic scrolling');
        assert.deepEqual(await header(),top,label+' header moved on scroll');
        assert.deepEqual(await footer(),bottom,label+' footer moved on scroll');
      }
      await page.click('#help');
      assert.ok(await page.isVisible('#tourReplay'),label+' Help did not open');
      await page.click('#close');
      if(full){
        await page.click('#next');
        assert.equal(await page.locator('#list .card').count(),1);
        await page.click('#prev');
        const last=page.locator('#list .card').last();
        const name=await last.textContent();
        // A card can be taller than the reading area on a landscape phone.
        await last.locator('span').click();
        assert.equal(await page.textContent('#name'),name);
        assert.deepEqual(await header(),top,label+' saved recipe changed header');
        if(width>860)assert.deepEqual(await footer(),bottom,label+' saved recipe changed footer');
      }
      await page.locator('#discover').press('Enter');
      assert.deepEqual(await header(),top,label+' header shifted on return');
    }
    console.log((full?'Full':'Empty')+' cookbook header, footer and Help passed at '+sizes.length+' sizes.');
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
