// Optional Playwright integration. Default to the single-file release. Pass
// a localhost URL to run the same tests on a development server.
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {inspectMovie,unpackBook} from '../web/codec.js';
import {inspectCart} from '../web/cart.js';
import {font} from '../web/art.js';
import {featured} from '../web/catalog.js';

const {chromium}=createRequire(import.meta.url)('playwright');
const offline=!process.argv[2];
const target=offline?pathToFileURL(resolve('build/ArduChef.html')):new URL(process.argv[2]);
if(!offline)assert.ok(['127.0.0.1','localhost'].includes(target.hostname));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM});
try {
  const page=await browser.newPage({viewport:{width:1366,height:920}});
  const errors=[];
  // Emulate only the USB board. The onscreen Arduboy runs real AVR code in
  // Ardens and has its own flash image. Tests verify the two stay separate.
  await page.addInitScript(()=>{
    // This flow starts as a returning cook. The separate kitten browser
    // test exercises first-run onboarding, replay and playtime.
    localStorage.setItem('ArduChef.tour.v1','done');
    const serial=new EventTarget();
    const usb=window.testUSB={connected:false,opens:0,closes:0,scans:0,asks:0,slots:['','']};
    let busy=false;
    const port={
      getInfo(){return {usbVendorId:0x2341,usbProductId:0x8036};},
      async setSignals(){},
      async open({baudRate}){
        if(busy||!usb.connected||baudRate!==115200)throw Error('Unexpected mock port open.');
        busy=true;usb.opens++;
        let controller;
        this.readable=new ReadableStream({start(c){controller=c;}});
        const reply=s=>controller.enqueue(new TextEncoder().encode(s+'\0'));
        this.writable=new WritableStream({write(chunk){
          const command=new TextDecoder().decode(chunk);
          if(command==='?\n')return reply('AC1 2 44');
          if(command.startsWith('G'))return reply('D'+usb.slots[+command[1]]);
          if(command.startsWith('W')){
            usb.slots[+command[1]]=command.slice(command.indexOf('\n')+1);
            return reply('OK');
          }
          reply('E');
        }});
      },
      async close(){busy=false;usb.closes++;}
    };
    serial.getPorts=async()=>{usb.scans++;return usb.connected?[port]:[];};
    serial.requestPort=async()=>{usb.asks++;usb.connected=true;return port;};
    usb.plug=connected=>{
      usb.connected=connected;
      const e=new Event(connected?'connect':'disconnect');
      Object.defineProperty(e,'port',{value:port});
      serial.dispatchEvent(e);
    };
    Object.defineProperty(navigator,'serial',{value:serial});
  });
  page.on('pageerror',e=>{errors.push(e);console.error(e);});
  page.on('dialog',prompt=>prompt.accept());
  if(offline)await page.context().setOffline(true);
  page.setDefaultTimeout(12500);
  const click=id=>page.click('#'+id);
  const fill=(id,s)=>page.fill('#'+id,s);
  const text=id=>page.textContent('#'+id);
  const expectText=(id,part)=>page.waitForFunction(([id,part])=>document.getElementById(id)?.textContent.includes(part),[id,part]);
  const download=async id=>{
    const [file]=await Promise.all([page.waitForEvent('download'),click(id)]);
    return read(await file.path());
  };
  const upload=async(id,file)=>{
    const [picker]=await Promise.all([page.waitForEvent('filechooser'),click(id)]);
    await picker.setFiles(file);
  };
  const toast={title:'Orange toast',ingredients:['1 slice of bread','1 tbsp marmalade'],
    steps:['Toast the bread.','Spread on the marmalade and serve.']};
  const stored=()=>expectText('saved','Saved in this browser');
  const ready=async()=>{
    await page.waitForFunction(()=>!document.body.inert && document.getElementById('name')?.textContent);
    await page.evaluate(()=>document.fonts.ready);
  };
  const mobile=async(label)=>{
    await page.setViewportSize({width:390,height:844});
    const width=await page.evaluate(()=>document.documentElement.scrollWidth);
    assert.ok(width<=390,label+' extends to '+width+'px on a 390px wide screen.');
  };
  const desktop=()=>page.setViewportSize({width:1366,height:920});
  const usb=fn=>page.evaluate(fn);
  const plug=connected=>page.evaluate(value=>window.testUSB.plug(value),connected);
  // Match complete rows against the display font, including selection inversion.
  const oled=async (s,x,row,selected=true)=>{
    const expected=Array.from(s,(c,i)=>font.slice((c.charCodeAt(0)-32)*5,(c.charCodeAt(0)-31)*5)
      .map((v,j)=>[x+6*i+j,selected?v^255:v])).flat();
    await page.waitForFunction(({expected,row})=>{
      const pixels=document.querySelector('#screen canvas').getContext('2d').getImageData(0,row*8,128,8).data;
      return expected.every(([x,bits])=>{
        for(let dy=0;dy<8;dy++)if(!!pixels[(128*dy+x)*4]!==!!(bits&(1<<dy)))return false;
        return true;
      });
    },{expected,row});
  };

  await page.clock.install();
  await page.goto(target.href);
  await ready();
  const first=await text('name');
  const dish=featured.find(r=>r.title===first);
  assert.ok(dish && featured.length===100);
  assert.equal(await page.locator('#lines input').count(),dish.ingredients.length);
  await page.screenshot({path:'build/editor.png',fullPage:true});
  await click('help');
  const help=await text('content');
  for(const topic of ['Ingredients','Right-click','Play yarn','Import','JSON','Edit FX book','cartridge backup'])
    assert.ok(help.includes(topic),'Missing Help topic '+topic);
  const sources=()=>page.locator('.recipe-sources a').evaluateAll(links=>links.map(a=>a.href));
  const links=await sources();
  assert.ok(links.some(a=>a.endsWith('/unitools-recipes-v1.json')));
  assert.ok(links.some(a=>a.endsWith('/recipes.jsonl')));
  assert.match((await download('credits')).toString('utf8'),/Recipe credits for the 100 featured dishes/);
  await click('close');
  await click('browse');
  assert.equal(await page.locator('#matches button').count(),100);
  const decoded=await page.locator('#matches img').evaluateAll(async images=>{
    images.forEach(img=>img.loading='eager');
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const url=path=>globalThis.chefFiles?.[path]||new URL(path,location.href).href;
    const swatch=document.createElement('canvas');
    swatch.width=swatch.height=48;
    const ctx=swatch.getContext('2d',{willReadFrequently:true});
    const hero=new Image();
    for(const [i,img] of images.entries()){
      const file=String(i+1).padStart(3,'0')+'.webp';
      await img.decode();
      if(img.src!==url('thumbs/'+file))throw Error('Incorrect thumbnail '+file);
      ctx.clearRect(0,0,48,48);ctx.drawImage(img,0,0,48,48);
      const alpha=ctx.getImageData(0,0,48,48).data.filter((_,k)=>k%4===3);
      if(!alpha.some(a=>a<16)||!alpha.some(a=>a>223))throw Error('Expected a transparent meal cutout '+file);
      hero.src=url('dishes/'+file);
      await hero.decode();
      if(hero.naturalWidth!==900||hero.naturalHeight!==900)throw Error('Incorrect hero '+file);
    }
    return images.length;
  });
  assert.equal(decoded,100);
  await fill('query','Butter chicken');
  await page.locator('#matches button').first().click();
  await page.emulateMedia({reducedMotion:'reduce'});
  await click('moreLines');
  if(await page.locator('.paper').evaluate(p=>p.scrollTop+p.clientHeight<p.scrollHeight-2))await click('moreLines');
  await expectText('moreLines','Back to top');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await click('send');
  assert.ok(await page.isDisabled('#push'));
  await click('openCard');
  await oled('Butter chicken',1,0);
  await click('restart');
  await click('closePanel');
  if(first!=='Butter chicken')await click('previous');
  assert.equal(await text('name'),first);
  await click('browse');
  await click('close');
  await page.locator('#lines .line').first().click();
  await click('directions');
  assert.deepEqual(await page.locator('#lines .step > span:nth-of-type(2)').allTextContents(),dish.steps);
  await click('items');
  assert.ok(await page.locator('#lines input').first().isChecked());
  await click('shuffle');
  assert.notEqual(await text('name'),first);
  await click('previous');
  assert.equal(await text('name'),first);
  await click('add');
  await expectText('notice','Saved to My cookbook');
  await click('library');
  assert.equal(await text('count'),'1');
  await page.locator('#list .meal img').evaluate(img=>img.decode());
  await click('new');
  await fill('title',toast.title);
  await fill('ingredients',toast.ingredients.join('\n'));
  await fill('steps',toast.steps.join('\n'));
  await click('save');
  await stored();
  await click('sound');
  assert.equal(await page.getAttribute('#sound','aria-pressed'),'false');
  await page.reload();
  await ready();
  assert.equal(await page.getAttribute('#sound','aria-pressed'),'false');
  await click('sound');
  await click('library');
  assert.equal(await text('count'),'2');
  assert.deepEqual(await page.locator('#list button span').allTextContents(),[toast.title,first]);
  await click('search');
  await fill('query','marmalade');
  await page.locator('#matches button').filter({hasText:toast.title}).first().click();
  await click('add');
  assert.equal(await page.inputValue('#title'),toast.title);
  await click('closeEditor');
  await click('timer');
  for(let i=0;i<5;i++)await click('less');
  await click('extra');
  assert.equal(await text('clockFace'),'00:10');
  await click('startTimer');
  await click('directions');
  await page.clock.fastForward(11000);
  await click('alarm');
  assert.equal(await text('timer'),'Timer');
  console.log('Featured dishes, checklists, saving, editing, search, sound preference and timer passed.');

  await click('send');
  await expectText('connection','Emulator');
  await click('push');
  await expectText('status','Saved in Emulator slot 1');
  await click('close');
  await page.waitForFunction(()=>{
    const canvas=document.querySelector('#screen canvas');
    return canvas?.width===128 && canvas.height===64 &&
      canvas.getContext('2d').getImageData(0,0,128,64).data.some((x,i)=>!(i%4)&&x);
  });
  await page.click('[data-key=A]');
  await oled('Cookbook',19,1);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('a');
  await oled(toast.title,1,1);
  assert.equal(await usb(()=>window.testUSB.asks),0);
  await click('connect');
  await click('virtual');
  await page.waitForFunction(()=>window.testUSB.closes===1);
  // Another device enumeration while still plugged in must keep our choice.
  await plug(true);
  await page.waitForFunction(()=>window.testUSB.scans>0);
  assert.equal(await usb(()=>window.testUSB.opens),1);
  await click('transfer');
  await expectText('connection','Emulator');
  await click('close');
  await plug(false);
  await plug(true);
  // A lost connection while the switcher is open must not carry a stale
  // "keep using emulator" preference onto a future plug-in.
  await page.waitForSelector('#switcher[open]');
  await plug(false);
  await page.waitForFunction(()=>window.testUSB.closes===2);
  await plug(true);
  await click('physical');
  await expectText('targetLabel','Arduboy connected');
  assert.ok(await page.isHidden('#game'));
  await click('transfer');
  await expectText('connection','Arduboy');
  await click('push');
  await expectText('status','Saved in Arduboy slot 1');
  await page.click('#content summary');
  const savedSlots=[{...toast,slot:1}];
  assert.deepEqual(JSON.parse(await download('personal')),savedSlots);
  await click('erase');
  await click('pull');
  await expectText('status','That slot is empty.');
  await plug(false);
  await expectText('targetLabel','Emulator');
  await click('transfer');
  await page.click('#content summary');
  assert.deepEqual(JSON.parse(await download('personal')),savedSlots);
  await click('close');
  await click('closePanel');
  await plug(true);
  await page.waitForFunction(()=>!document.querySelector('.signal').hidden);
  assert.ok(await page.isHidden('#switcher'));
  await click('send');
  await expectText('connection','Arduboy');
  await click('close');
  await click('connect');
  await expectText('targetLabel','Emulator');
  assert.equal(await usb(()=>window.testUSB.asks),1);
  await click('install');
  assert.equal(await page.locator('#edition option').count(),5);
  for(const i of [0,1,2,3,4]){
    await page.selectOption('#edition',String(i));
    await click('loadEdition');
    await page.waitForSelector('#readBackup');
    await click('anotherEdition');
  }
  assert.equal(await usb(()=>window.testUSB.asks),1);
  await click('close');
  await click('closePanel');
  await page.reload();
  await ready();
  await click('device');
  await click('transfer');
  await expectText('connection','Emulator');
  await page.click('#content summary');
  assert.deepEqual(JSON.parse(await download('personal')),savedSlots,'Emulator save survived reload');
  await click('close');
  await click('closePanel');
  console.log('Ardens display, controls, transfers, USB switching and all five installer packages passed.');

  await click('library');
  // Each explanation is remembered separately, only after continuing.
  let pickers=0;
  page.on('filechooser',()=>pickers++);
  await click('import');
  assert.deepEqual(await sources(),links);
  await click('close');
  await click('import');
  assert.equal(pickers,0);
  assert.match(await text('content'),/JSON-LD/);
  await upload('fileContinue',{name:'recipes.json',mimeType:'application/json',buffer:Buffer.from('[{"title":"Test","ingredients":["zest"],"steps":["Stir."]}]')});
  await expectText('count','3');
  await stored();
  await click('export');
  assert.match(await text('content'),/backup/);
  assert.equal(await page.locator('#json').count(),0);
  await click('fileContinue');
  assert.equal(JSON.parse(await download('json')).length,3);
  for(const animated of [true,false]){
    await page.selectOption('#opening',{index:animated?0:1});
    const bin=await download('bin');
    assert.equal(!!inspectMovie(bin),animated);
    assert.equal(unpackBook(bin).length,3);
  }
  await click('close');
  await page.reload();
  await ready();
  await click('library');
  const [again]=await Promise.all([page.waitForEvent('filechooser'),click('import')]);
  assert.ok(again.isMultiple());
  await again.setFiles([]);
  assert.equal(pickers,2);
  const before=gunzipSync(read('web/releases/ArduChef-FX-512KiB.pack'));
  await click('openBin');
  assert.match(await text('content'),/other games/);
  assert.equal(pickers,2);
  await upload('fileContinue',{name:'ArduChef-cart.bin',mimeType:'application/octet-stream',buffer:before});
  await page.waitForSelector('#detach:visible');
  await stored();
  await click('export');
  assert.deepEqual(await download('patched'),before);
  await click('close');
  await fill('filter','pancakes');
  await page.locator('#list button').first().click();
  const title=await text('name');
  await click('add');
  await fill('title','A new name');
  await click('save');
  await stored();
  await page.screenshot({path:'build/editor-full.png',fullPage:true});
  await click('export');
  const after=await download('patched');
  const {offset,capacity,slot}=inspectCart(before);
  assert.deepEqual(inspectMovie(inspectCart(after).data),inspectMovie(inspectCart(before).data));
  const records=unpackBook(inspectCart(after).data);
  assert(records.some(r=>r.title==='A new name'));
  assert(!records.some(r=>r.title===title));
  for(let i=0;i<before.length;i++)if(i<offset||i>=offset+capacity){
    if(i<slot+25||i>=slot+57)assert.equal(after[i],before[i]);
  }
  await click('close');
  console.log('Import, export and unchanged neighboring cart bytes passed.');
  await mobile('My cookbook');
  await page.clock.fastForward(5000);
  await click('discover');
  await click('search');
  await fill('query','Banana Bread');
  await page.locator('#matches button').filter({hasText:'Banana Bread'}).last().click();
  await mobile('Discover');
  await page.locator('#hero').evaluate(img=>img.decode());
  // Keep the fixed navigation at the bottom of the actual phone viewport.
  await page.screenshot({path:'build/mobile.png'});
  const all=await page.evaluate(()=>{
    const cards=[],paper=document.querySelector('.paper');
    for(let i=0;i<100;i++){
      const title=document.querySelector('#name').textContent;
      if(document.documentElement.scrollWidth>innerWidth || paper.scrollWidth>paper.clientWidth+1)
        throw Error('Mobile overflow in '+title);
      cards.push(title);
      document.querySelector('#following').click();
    }
    return cards;
  });
  assert.deepEqual(all,featured.map(r=>r.title));
  await click('device');
  await page.locator('#panel').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
  for(const width of [320,390,768]){
    await page.setViewportSize({width,height:844});
    const fits=await page.locator('#panel').evaluate(el=>el.scrollWidth<=el.clientWidth);
    assert.ok(fits,'Arduboy panel overflows a '+width+'px screen.');
  }
  await click('closePanel');
  await desktop();
  assert.deepEqual(errors,[]);
  console.log('JSON and FX imports, edited image preservation, desktop and mobile layouts passed.');
} finally {await browser.close();}
