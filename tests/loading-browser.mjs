// Run with Playwright and Chromium, optionally passing the local development
// URL. Without a URL this checks the offline edition, which has nothing to
// download but still warms up behind the same loading screen.
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync as read} from 'node:fs';
import assert from 'node:assert/strict';
import {featured} from '../web/catalog.js';

const {chromium}=createRequire(import.meta.url)('playwright');
const target=process.argv[2]?new URL(process.argv[2]):pathToFileURL(resolve('build/ArduChef.html'));
if(process.argv[2])assert.ok(['127.0.0.1','localhost'].includes(target.hostname));
const online=target.protocol!=='file:';
const pantry=JSON.parse(read('web/pantry.json','utf8'));
const media=/\/(?:dishes|thumbs|biscuit|sounds|vendor\/emulator)\//;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM});
const errors=[];

async function open({reducedMotion}={}) {
  const context=await browser.newContext({viewport:{width:1200,height:800},reducedMotion});
  const page=await context.newPage();
  page.setDefaultTimeout(40000);
  page.on('pageerror',e=>errors.push(e.message));
  page.requests=[];
  // The browser fetches the tab's icon in its own time.
  page.on('request',r=>{if(/^http/.test(r.url())&&!r.url().endsWith('/chef-hat.svg'))page.requests.push(new URL(r.url()));});
  await page.addInitScript(()=>{
    localStorage.setItem('ArduChef.tour.v1','done');
    window.bar=[];
    function watch(){
      const el=document.getElementById('loading');
      if(el&&!el.classList.contains('open'))bar.push(Number(el.getAttribute('aria-valuenow')));
      if(el?.classList.contains('open'))window.early??=Object.keys(chefFiles).length;
      requestAnimationFrame(watch);
    }
    watch();
    // The glove is still being made. It must never join the native pointer.
    window.gloveEarly=0;
    document.addEventListener('pointermove',()=>requestAnimationFrame(()=>{
      const hand=document.getElementById('gloveCanvas');
      if(document.getElementById('loading')&&hand&&!hand.hidden)window.gloveEarly++;
    }),true);
  });
  return page;
}
const opened=page=>page.waitForSelector('#loading',{state:'detached'});
const fetched=page=>page.requests.filter(url=>media.test(url.pathname)).length;
const stocked=page=>page.waitForFunction(n=>Object.values(chefFiles).filter(url=>url.startsWith('blob:')).length===n,pantry.length);
const shelf=page=>page.evaluate(()=>Object.values(chefFiles).filter(url=>url.startsWith('blob:')).length);

async function visits() {
  const page=await open();
  await page.goto(target.href);
  assert.ok(await page.isVisible('#loading .toque'),'No chef hat');
  assert.ok(await page.evaluate(()=>document.body.inert),'Page was usable while loading');
  let nudge=0;
  while(await page.locator('#loading').count())await page.mouse.move(500+(nudge+=3)%200,400);
  assert.ok(nudge>30,'The pointer barely moved while loading');
  assert.equal(await page.evaluate(()=>window.gloveEarly),0,'The glove came out during loading');
  await page.mouse.move(640,420,{steps:3});
  await page.waitForSelector('body.gloved #gloveCanvas');
  const bar=await page.evaluate(()=>window.bar);
  assert.ok(bar.every((n,i)=>!i||n>=bar[i-1]),'The bar ran backwards');
  assert.ok(new Set(bar).size>8,'The bar jumped');
  assert.equal(bar.at(-1),100,'Opened before the bar was full');
  assert.equal(await page.evaluate(()=>document.body.inert),false);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  if(online)assert.ok(await page.evaluate(()=>window.early)<pantry.length/2,'Waited for every picture');
  // Once the background work is done, everything comes from memory.
  if(online)await stocked(page);
  await page.waitForTimeout(500);
  page.requests.length=0;
  for(let i=0;i<4;i++)await page.click('#shuffle');
  await page.waitForFunction(()=>document.querySelector('#hero').complete&&document.querySelector('#hero').naturalWidth);
  await page.click('#search');
  await page.locator('#query').pressSequentially('ri');
  await page.click('#close');
  await page.click('#device');
  await page.waitForSelector('#screen canvas');
  await page.click('#closePanel');
  await page.click('#treat');
  await page.mouse.click(500,450);
  await page.waitForSelector('#biscuit[data-state="idle"]',{state:'attached'});
  await page.click('#yarn');
  assert.equal(page.requests.length,0,'Downloaded after opening: '+page.requests.map(String).slice(0,5));
  if(!online)return page.context().close();

  await page.reload();
  await opened(page);
  await stocked(page);
  assert.equal(fetched(page),0,'A return visit downloaded media again');
  // A new version of one file replaces just that file.
  const changed=pantry.map((row,i)=>i===5?[row[0],row[1],'0123456789abcdef']:row);
  await page.route('**/pantry.json',route=>route.fulfill({json:changed}));
  page.requests.length=0;
  await page.reload();
  await opened(page);
  await stocked(page);
  await page.waitForTimeout(500);
  assert.equal(fetched(page),1,'An update should fetch only the changed file');
  const kept=await page.evaluate(async path=>(await (await caches.open('ArduChef.pantry')).keys())
    .map(r=>r.url).filter(url=>url.includes(path)),pantry[5][0]);
  assert.equal(kept.length,1,'An old copy was left behind');
  assert.ok(kept[0].endsWith('0123456789abcdef'));
  await page.context().close();
}

async function trouble() {
  // Pictures that never arrive, even the first dish, a missing sound and no file list must not
  // keep anyone out of the kitchen.
  const busy=await open();
  await busy.route(/\/(dishes|thumbs)\/.*\?v=/,route=>{
    if(!busy.first)return route.continue();
  });
  const slow=await open();
  await slow.route(/\/dishes\/0[5-9]/,()=>{});
  await slow.route(/purr\.mp3/,route=>route.fulfill({status:404}));
  const none=await open({reducedMotion:'reduce'});
  await none.route('**/pantry.json',route=>route.abort());
  const broken=await open();
  await broken.route('**/app.js',route=>route.abort());
  await Promise.all([
    (async()=>{
      // Hold back every picture that is not on the first page. The page still
      // opens, and a recipe asks for its own picture straight away.
      await busy.goto(target.href,{waitUntil:'commit'});
      await busy.waitForSelector('#loading.open',{state:'attached'});
      busy.first=true;
      await opened(busy);
      assert.ok(await busy.evaluate(()=>[...document.images].filter(i=>i.checkVisibility()).every(i=>i.naturalWidth)),
        'Opened before the first page was ready');
      const before=await busy.getAttribute('#hero','src');
      await busy.click('#shuffle');
      await busy.waitForFunction(src=>{const el=document.querySelector('#hero');return el.getAttribute('src')!==src&&el.complete&&el.naturalWidth;},before);
      assert.ok(await shelf(busy)<pantry.length);
    })(),
    (async()=>{
      const slug=featured[4].title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/-$/,'');
      await slow.goto(target.href+'#'+slug,{waitUntil:'commit'});
      await opened(slow);
      const time=await slow.evaluate(()=>performance.now());
      assert.ok(time<14000,'Slow pictures held the door for '+time);
    })(),
    (async()=>{
      await none.goto(target.href);
      await opened(none);
      await none.click('#shuffle');
      await none.waitForFunction(()=>document.querySelector('#hero').naturalWidth);
    })(),
    (async()=>{
      await broken.goto(target.href);
      await broken.waitForSelector('#loadingHelp');
      await broken.unroute('**/app.js');
      await broken.click('#loadingHelp button');
      await opened(broken);
    })()
  ]);
}

try {
  await Promise.all([visits(),online?trouble():null]);
  assert.deepEqual(errors,[]);
  console.log('Loading screen, warm-up'+(online?', saved copies, updates and slow or failed downloads':'')+' passed.');
} finally {await browser.close();}
