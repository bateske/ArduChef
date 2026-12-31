// Run with Playwright and Chromium, optionally passing the local development
// URL. Without a URL this checks the data embedded in the offline edition.
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const {chromium}=createRequire(import.meta.url)('playwright');
const address=process.argv.slice(2).find(arg=>arg.startsWith('http'));
const target=address?new URL(address):pathToFileURL(resolve('build/ArduChef.html'));
if(address)assert.ok(['127.0.0.1','localhost'].includes(target.hostname));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM});
const memoryKey='ArduChef.tour.v1';
const targets={pick:'shuffle',find:'search',save:'add',cook:'timer',pocket:'device',pet:null};
const lessons=Object.keys(targets);
const errors=[];

async function visit({phone=false,webgl=true,viewport={width:1366,height:920}}={}) {
  const page=await browser.newPage({viewport,isMobile:phone,hasTouch:phone});
  page.setDefaultTimeout(15000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',msg=>{
    if(/Shader Error|VALIDATE_STATUS false|program not valid|shader failed/i.test(msg.text()))
      errors.push(msg.text().slice(0,500));
  });
  if(target.protocol==='file:')await page.context().setOffline(true);
  await page.addInitScript(webgl=>{
    Object.defineProperty(navigator,'serial',{value:undefined});
    // Inspect the browser's real contextmenu event after dispatch.
    document.addEventListener('contextmenu',e=>{window.latestMenu=e;},true);
    // Observe the card's animation on insertion without changing the timing.
    const entry=new MutationObserver(()=>{
      const card=document.getElementById('tourCard');
      if(card?.dataset.step==='hi'){
        window.greetingAnimated=card.getAnimations().some(a=>
          a.effect.getKeyframes().some(frame=>frame.transform?.includes('scale')));
        entry.disconnect();
      }
    });
    entry.observe(document,{childList:true,subtree:true});
    if(!webgl) {
      const get=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,...args) {
        return type.includes('webgl')?null:get.call(this,type,...args);
      };
    }
  },webgl);
  await page.clock.install();
  await page.goto(target.href);
  await ready(page);
  return page;
}

async function ready(page) {
  await page.waitForFunction(()=>!document.body.inert && document.querySelector('#name')?.textContent);
  await page.evaluate(()=>document.fonts.ready);
}

async function inside(page,selector) {
  const box=await page.locator(selector).boundingBox();
  const {width,height}=page.viewportSize();
  assert.ok(box && box.width>0 && box.height>0 && box.x>=-1 && box.y>=-1 &&
    box.x+box.width<=width+1 && box.y+box.height<=height+1,
    selector+' runs outside '+width+'×'+height+' '+JSON.stringify(box));
}

const click=async(page,id)=>page.locator('#'+id).click();
const state=async(page,id)=>page.waitForSelector('#biscuit[data-state="'+id+'"]',{state:'attached'});
const saved=page=>page.evaluate(key=>localStorage.getItem(key),memoryKey);

async function checkHighlight(page,id) {
  const {width,height}=page.viewportSize();
  const label=width+'×'+height+' '+id;
  const before=errors.length;
  const ring=await page.locator('#tourRing').boundingBox();
  assert.ok(ring,label+' missing highlight');
  for(const selector of ['#tourCard','#tourRepeat']){
    const box=await page.locator(selector).boundingBox();
    const dx=Math.min(box.x+box.width,ring.x+ring.width)-Math.max(box.x,ring.x);
    const dy=Math.min(box.y+box.height,ring.y+ring.height)-Math.max(box.y,ring.y);
    if(dx>0&&dy>0)errors.push(label+' highlight overlaps '+selector+' by '+Math.ceil(dx)+'×'+Math.ceil(dy));
  }
  // Wait for the guide to move away. No forced clicks or scrolling.
  await page.waitForFunction(key=>{
    const el=document.getElementById(key), r=el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  },targets[id],{timeout:3000}).catch(()=>errors.push(label+' target is not clickable'));
  if(errors.length>before)await page.screenshot({path:'build/kitten-'+width+'-'+id+'.png'});
}

async function step(page,id) {
  await page.waitForSelector('#tourCard[data-step="'+id+'"]');
  await page.locator('#biscuit').evaluate(el=>Promise.allSettled(el.getAnimations({subtree:true})
    .filter(a=>Number.isFinite(a.effect.getComputedTiming().endTime)).map(a=>a.finished)));
  for(const selector of ['#tourCard','#tourNext','#tourSkip','#tourRepeat'])await inside(page,selector);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),
    id+' causes horizontal scrolling');
  if(targets[id])await checkHighlight(page,id);
}

async function introduction(page,renderer) {
  await step(page,'hi');
  assert.ok(await page.evaluate(()=>window.greetingAnimated),'Greeting did not ease into view');
  await page.waitForSelector('#biscuit[data-renderer="'+renderer+'"]',{state:'attached'});
  assert.equal(await page.locator('#biscuitCanvas').evaluate(el=>getComputedStyle(el).pointerEvents),'none');
  await state(page,'tour');
  await page.waitForSelector('#tourRepeat');
  await page.waitForSelector('#biscuitHit');
  assert.match(await page.textContent('#tourCard'),/Biscuit/i);
  if(renderer==='webgl'){
    await page.waitForSelector('#biscuitCanvas');
    await inside(page,'#biscuitCanvas');
    assert.ok(await page.locator('#biscuitCanvas').evaluate(el=>el.width && el.height && !!el.getContext('webgl2')));
  }else{
    await page.waitForSelector('#biscuitPoster');
    await page.locator('#biscuitPoster').evaluate(el=>el.decode());
  }
}

async function unhurried() {
  // A first visit starts with the recipe alone. Biscuit waits for a quiet
  // moment, runs in from beyond the edge, and speaks once he has arrived.
  const page=await visit();
  assert.ok(await page.locator('#tourCard').isHidden(),'Greeting did not wait');
  assert.equal(await saved(page),null);
  await page.waitForTimeout(1500);
  assert.ok(await page.locator('#tourCard').isHidden(),'Greeting came too soon');
  await click(page,'search');
  await page.locator('#query').pressSequentially('rice');
  await page.waitForTimeout(4500);
  assert.ok(await page.locator('#tourCard').isHidden(),'Greeting interrupted a search');
  assert.equal(await page.inputValue('#query'),'rice');
  await page.evaluate(()=>{
    const probe=window.entryProbe={path:[],early:false};
    const hit=document.querySelector('#biscuitHit'),bubble=document.querySelector('#tourRepeat');
    function sample(){
      const box=hit.getBoundingClientRect();
      if(box.width){
        probe.path.push(box.x+box.width/2);
        if(bubble.checkVisibility({visibilityProperty:true})){
          probe.early=box.x+box.width/2<innerWidth*.45;
          return;
        }
      }
      requestAnimationFrame(sample);
    }
    sample();
  });
  await click(page,'close');
  await page.waitForSelector('#tourCard[data-step="hi"]');
  await page.waitForSelector('#tourRepeat');
  const {path,early}=await page.evaluate(()=>window.entryProbe);
  assert.ok(path[0]<0,'Biscuit did not start offscreen');
  assert.ok(path.filter(x=>x>0).length>8,'Biscuit did not run in');
  assert.ok(path.every((x,i)=>!i||x>=path[i-1]-1),'Biscuit doubled back');
  assert.ok(!early,'Biscuit spoke before he arrived');
  assert.equal(await saved(page),'seen');
  await click(page,'tourSkip');
  await state(page,'away');
  await page.close();
}

async function voiceClips(page) {
  // Exercise the browser decoder on the same URLs the guide uses, including
  // data URLs embedded in the single-file release.
  await page.evaluate(async ids=>{
    const decoder=new OfflineAudioContext(1,1,24000);
    for(const id of ids){
      const path='biscuit/say/'+id+'.mp3';
      const response=await fetch(globalThis.chefFiles?.[path]||path);
      if(!response.ok)throw Error('Missing voice clip '+path);
      const clip=await decoder.decodeAudioData(await response.arrayBuffer());
      if(!clip.getChannelData(0).some(sample=>Math.abs(sample)>.001))
        throw Error('Silent voice clip '+path);
    }
  },['hi',...lessons,'bye']);
}

async function fullTour(page) {
  await introduction(page,'webgl');
  await voiceClips(page);
  await page.screenshot({path:'build/kitten-intro.png'});
  await click(page,'tourRepeat');
  await page.waitForSelector('#tourRepeat.speaking');
  await click(page,'tourMute');
  assert.equal(await page.getAttribute('#tourMute','aria-pressed'),'false');
  await page.waitForSelector('#tourRepeat.speaking',{state:'hidden'});
  await click(page,'tourMute');
  await page.waitForSelector('#tourRepeat.speaking');
  await click(page,'tourNext');
  await step(page,'pick');
  await click(page,'tourBack');
  await step(page,'hi');
  for(const id of lessons){
    await click(page,'tourNext');
    await step(page,id);
  }
  await click(page,'tourNext');
  await state(page,'bye');
  await state(page,'away');
  assert.equal(await saved(page),'done');
  await page.waitForSelector('#treat');
  assert.ok(await page.locator('#tourCard').isHidden());
}

async function drop(page) {
  await click(page,'treat');
  await state(page,'treat');
  await page.locator('#toys').evaluate(async tray=>{
    await Promise.allSettled(tray.getAnimations().map(a=>a.finished));
  });
  await inside(page,'#toys');
  const y=(await page.locator('#toys').boundingBox()).y;
  await page.mouse.click(300,540);
  for(const stage of ['run','eat','idle']){
    await state(page,stage);
    assert.ok(await page.isVisible('#toys:not([inert])'),'Lost tray during '+stage);
    assert.equal((await page.locator('#toys').boundingBox()).y,y,'Tray moved during '+stage);
  }
}

async function sendHome(page) {
  // Sample actual movement throughout the exit, including the final
  // offscreen frames before Biscuit's canvas is put away.
  await page.evaluate(()=>{
    const tray=document.querySelector('#toys'),hit=document.querySelector('#biscuitHit');
    const start=tray.getBoundingClientRect().top;
    const probe=window.exitProbe={slid:false,ranOff:false};
    function sample(){
      const stage=document.querySelector('#biscuit').dataset.state;
      if(stage==='away')return;
      if(stage==='leaving'){
        const box=hit.getBoundingClientRect(),top=tray.getBoundingClientRect().top;
        if(tray.inert&&top>start+1&&top<innerHeight)probe.slid=true;
        if(box.width>0&&(box.right<0||box.left>innerWidth))probe.ranOff=true;
      }
      requestAnimationFrame(sample);
    }
    sample();
  });
  await click(page,'sendHome');
  await state(page,'away');
  assert.deepEqual(await page.evaluate(()=>window.exitProbe),{slid:true,ranOff:true});
  assert.ok(await page.isHidden('#toys'));
}

async function listenForPurr(page) {
  // Meter only the looping source's gain on its path to the speakers. The
  // browser still decodes, plays and stops the clip. Button sounds don't count.
  await page.evaluate(()=>{
    const probe=window.purrProbe={started:0,active:0,heard:false};
    const connect=AudioNode.prototype.connect, loops=new WeakMap();
    AudioNode.prototype.connect=function(to,...args) {
      const result=connect.call(this,to,...args);
      if(this instanceof AudioBufferSourceNode && this.loop && this.buffer?.duration>0)loops.set(to,this);
      const source=loops.get(this);
      if(source && to===this.context.destination){
        const meter=this.context.createAnalyser();
        meter.fftSize=8192;
        const samples=new Float32Array(meter.fftSize);
        connect.call(this,meter);
        probe.started++;probe.active++;
        source.addEventListener('ended',()=>probe.active--,{once:true});
        function listen(){
          meter.getFloatTimeDomainData(samples);
          if(samples.some(v=>Math.abs(v)>.0001))probe.heard=true;
          else if(probe.active)requestAnimationFrame(listen);
        }
        requestAnimationFrame(listen);
      }
      return result;
    };
    probe.restore=()=>{AudioNode.prototype.connect=connect;};
  });
}

async function watchCoat(page) {
  // The blue channel of each 256-wide fluffData row carries strand lift.
  // Check for the same roots rising then smoothing on real WebGL uploads.
  await page.locator('#biscuitCanvas').evaluate(canvas=>{
    const gl=canvas.getContext('webgl2'),upload=gl.texSubImage2D;
    const lifted=new Set();
    const probe=window.coatProbe={ruffled:false,smooth:false};
    gl.texSubImage2D=function(...args){
      const result=upload.apply(this,args),pixels=args[8];
      if(args[4]===256 && pixels instanceof Float32Array){
        for(let i=2;i<pixels.length;i+=4){
          if(pixels[i]>.2)lifted.add(i);
          if(pixels[i]<-.2 && lifted.has(i))probe.smooth=true;
        }
        probe.ruffled=lifted.size>5;
      }
      return result;
    };
    probe.restore=()=>{delete gl.texSubImage2D;};
  });
}

async function scratch(page) {
  await listenForPurr(page);
  const hit=await page.locator('#biscuitHit').boundingBox();
  assert.ok(hit);
  const x=hit.x+hit.width*.3,y=hit.y+hit.height*.52,up=y-hit.height*.26;
  const coat=mode=>page.waitForSelector('#biscuitCanvas[data-groom="'+mode+'"]');
  await coat('rest');
  await page.mouse.move(x,y);
  await page.mouse.down();
  for(const offset of [15,-15,15,-15,0])await page.mouse.move(x+offset,y,{steps:2});
  await state(page,'pet');
  await watchCoat(page);
  await page.mouse.move(x,up,{steps:6});
  await coat('ruffled');
  await page.waitForFunction(()=>window.coatProbe.ruffled);
  await page.mouse.move(x,y,{steps:6});
  await coat('smooth');
  await page.waitForFunction(()=>window.coatProbe.smooth);
  await page.evaluate(()=>window.coatProbe.restore());
  await page.waitForFunction(()=>window.purrProbe.heard);
  await page.mouse.up();
  await page.waitForFunction(()=>!window.purrProbe.active);
  await state(page,'idle');
  const starts=await page.evaluate(()=>window.purrProbe.started);
  await click(page,'sound');
  assert.equal(await page.getAttribute('#sound','aria-pressed'),'false');
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x,up,{steps:6});
  await coat('ruffled');
  await page.mouse.up();
  await state(page,'idle');
  assert.equal(await page.evaluate(()=>window.purrProbe.started),starts,'Muted stroke started a purr');
  await page.evaluate(()=>window.purrProbe.restore());
  await click(page,'sound');
}

async function controls(page) {
  // The transparent 3D layer leaves normal clicks and keyboard events to
  // the recipe beneath it. Use actual hit tests and browser key presses.
  await click(page,'directions');
  await page.locator('#items').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.getAttribute('#items','aria-pressed'),'true');
  await click(page,'search');
  await page.locator('#query').pressSequentially('banana');
  assert.equal(await page.inputValue('#query'),'banana');
  await click(page,'close');
  await page.waitForSelector('#dialog',{state:'hidden'});
}

async function cursor(page,enabled) {
  await page.waitForFunction(on=>{
    const canvas=document.querySelector('#gloveCanvas');
    const visible=!!canvas?.checkVisibility({opacityProperty:true,visibilityProperty:true});
    return visible===on && document.body.classList.contains('gloved')===on;
  },enabled);
}

async function rightClick(page,selector,expectSnap) {
  await page.evaluate(()=>window.latestMenu=null);
  await page.locator(selector).click({button:'right'});
  assert.equal(await page.evaluate(()=>window.latestMenu?.defaultPrevented),expectSnap,
    'Unexpected context menu handling on '+selector);
  if(!expectSnap)assert.equal(await page.locator('#gloveLayer[data-snap=true], #biscuit[data-looking=true]').count(),0);
}

// Count drops as they are added, since each one lasts under half a second.
async function icing(page,action) {
  await page.evaluate(()=>{
    window.icingCount=0;
    window.icingWatch=new MutationObserver(list=>{
      for(const {addedNodes} of list)for(const node of addedNodes)if(node.matches?.('.icingDrop'))window.icingCount++;
    });
    window.icingWatch.observe(document.querySelector('#gloveLayer'),{childList:true});
  });
  await action();
  return page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
    window.icingWatch.disconnect();done(window.icingCount);
  }))));
}

// Text, pictures and switched-off buttons don't squirt.
async function plain(page) {
  await click(page,'discover');
  // locator.click also checks that nothing, such as Biscuit's tray, is in the way.
  for(const spot of ['#name','#hero','#more h2'])
    assert.equal(await icing(page,()=>page.locator(spot).click({position:{x:40,y:12}})),0,'Icing on '+spot);
  const box=await page.locator('#shuffle').boundingBox();
  const press=()=>page.mouse.click(box.x+box.width/2,box.y+box.height/2);
  await page.locator('#shuffle').evaluate(el=>el.disabled=true);
  assert.equal(await icing(page,press),0,'Icing on a disabled button');
  await page.locator('#shuffle').evaluate(el=>el.disabled=false);
  for(const spot of ['#items','.line'])
    assert.ok(await icing(page,()=>page.locator(spot).first().click())>=1,'No icing on '+spot);
  await page.locator('.line').first().click();
  await click(page,'library');
}

async function glove(page) {
  await page.locator('#name').hover();
  await cursor(page,true);
  assert.ok(await page.locator('#gloveCanvas').evaluate(el=>
    getComputedStyle(el).pointerEvents==='none' && !!el.getContext('webgl2')));
  await page.mouse.move(-10,-10);
  await cursor(page,false);
  await page.locator('#library').hover();
  await cursor(page,true);
  const drops='#gloveLayer .icingDrop';
  await page.waitForSelector(drops,{state:'detached'});
  await click(page,'library');
  await page.waitForSelector(drops,{state:'attached'});
  const count=await page.locator(drops).count();
  assert.ok(count>=1&&count<=3,'Expected 1–3 icing drops per click, saw '+count);
  await plain(page);
  await page.locator('#filter').hover();
  await cursor(page,false);
  await rightClick(page,'#filter',false);
  await click(page,'help');
  await rightClick(page,'#credits',false);
  await click(page,'close');
  await click(page,'discover');
  await cursor(page,true);
  await page.waitForSelector(drops,{state:'detached'});
}

async function snap(page,stage) {
  // The head can tilt and lift. The feet should stay planted throughout.
  const feet=()=>page.locator('#biscuitHit').evaluate(el=>{
    const r=el.getBoundingClientRect();
    return {x:r.x+r.width/2,y:r.bottom};
  });
  const start=await feet();
  await rightClick(page,stage==='sleep'?'#biscuitHit':'#name',true);
  const glove='#gloveLayer[data-snap=true]', eyes='#biscuit[data-looking=true]';
  for(const action of ['attached','detached']){
    await page.waitForSelector(glove,{state:action});
    await page.waitForSelector(eyes,{state:action});
    assert.equal(await page.getAttribute('#biscuit','data-state'),stage);
    const now=await feet();
    assert.ok(Math.hypot(now.x-start.x,now.y-start.y)<3,'Biscuit moved during a snap');
  }
}

async function playtime(page) {
  await click(page,'treat');
  await page.keyboard.press('Escape');
  await state(page,'away');
  await drop(page);
  await click(page,'moreTreat');
  await state(page,'treat');
  await page.keyboard.press('Enter');
  await state(page,'eat');
  await state(page,'idle');
  await inside(page,'#toys');
  await glove(page);
  await snap(page,'idle');
  await controls(page);
  await scratch(page);
  await click(page,'seek');
  await state(page,'seek');
  for(let i=0;i<3;i++){
    await page.waitForSelector('#biscuitHit:enabled');
    await click(page,'biscuitHit');
  }
  await state(page,'idle');
  await click(page,'yarn');
  await state(page,'play');
  const bats=()=>page.locator('#woolBall').evaluate(el=>Number(el.dataset.bats));
  await page.waitForFunction(()=>Number(document.getElementById('woolBall').dataset.bats)>=2);
  const count=await bats();
  await page.locator('#woolBall').press('Enter');
  await page.waitForFunction(n=>Number(document.getElementById('woolBall').dataset.bats)>n,count);
  await sendHome(page);
  await drop(page);
  await page.clock.fastForward(27000);
  await state(page,'sleep');
  await snap(page,'sleep');
  for(let i=0;i<2;i++){
    const first=await page.locator('#biscuitHit').boundingBox();
    await click(page,'biscuitHit');
    await state(page,'run');
    await state(page,'sleep');
    const second=await page.locator('#biscuitHit').boundingBox();
    assert.ok(Math.hypot(first.x-second.x,first.y-second.y)>5,'Biscuit did not move');
  }
  await click(page,'biscuitHit');
  await state(page,'zoom');
  await state(page,'away');
  await controls(page);
}

async function revisit(page) {
  await page.reload();
  await ready(page);
  await page.waitForSelector('#treat');
  assert.ok(await page.locator('#tourCard').isHidden());
  await click(page,'help');
  await click(page,'tourReplay');
  await step(page,'hi');
  await click(page,'tourSkip');
  await state(page,'away');
  assert.equal(await saved(page),'done');
}

async function replayFromTray(page,touch=false) {
  const replay=page.getByRole('button',{name:'Replay tour with Biscuit'});
  await page.locator('#toys').evaluate(async tray=>{
    await Promise.allSettled(tray.getAnimations().map(a=>a.finished));
  });
  await inside(page,'#trayReplay');
  await inside(page,'#sendHome');
  if(touch)await replay.tap();
  else await replay.press('Enter');
  await step(page,'hi');
  assert.ok(await page.locator('#tourNext').evaluate(el=>el===document.activeElement));
  for(const id of ['toys','snack','gameHint','woolBall'])assert.ok(await page.isHidden('#'+id));
  assert.ok(await page.isVisible('#recipe'));
  await click(page,'tourSkip');
  await state(page,'away');
}

async function phone(width,height,label,webgl) {
  const page=await visit({phone:true,webgl,viewport:{width,height}});
  await introduction(page,webgl?'webgl':'poster');
  await page.screenshot({path:'build/kitten-'+label+'.png'});
  for(const id of lessons){
    await page.locator('#tourNext').tap();
    await step(page,id);
  }
  await page.locator('#tourSkip').tap();
  await state(page,'away');
  await page.locator('#treat').tap();
  await page.touchscreen.tap(140,250);
  await state(page,'eat');
  await inside(page,'#toys');
  await inside(page,'#sendHome');
  await state(page,'idle');
  const controls=page.locator('#toys button');
  // Layout boxes exclude the brief squish on touch.
  const targets=()=>controls.evaluateAll(nodes=>nodes.map(el=>[
    el.offsetLeft,el.offsetTop,el.offsetWidth,el.offsetHeight
  ]));
  const initial=await targets();
  assert.equal(initial.length,5);
  assert.ok(initial.every(([,,w,h])=>w>=44&&h>=44));
  assert.equal(await page.locator('#toys button>span:visible').count(),0);
  assert.ok(await controls.evaluateAll(nodes=>nodes.every(el=>el.getAttribute('aria-label')&&
    el.firstElementChild.getBoundingClientRect().width>0)));
  await page.getByRole('button',{name:'Play yarn',exact:true}).tap();
  await state(page,'play');
  assert.deepEqual(await targets(),initial);
  await inside(page,'#woolBall');
  await page.getByRole('button',{name:'Find me',exact:true}).tap();
  await state(page,'seek');
  assert.ok(await page.isHidden('#woolBall'));
  assert.deepEqual(await targets(),initial);
  await page.getByRole('button',{name:'Finish Find me',exact:true}).tap();
  await state(page,'idle');
  await page.locator('#biscuitHit').tap();
  await state(page,'pet');
  await cursor(page,false);
  await page.locator('#sendHome').tap();
  await state(page,'away');
  await page.locator('#library').tap();
  await page.locator('#treat').tap();
  await state(page,'treat');
  await replayFromTray(page,true);
  await revisit(page);
  await page.close();
}

async function desktop() {
  const page=await visit();
  await fullTour(page);
  console.log('First visit, voice clips, back, next, farewell and saved completion passed.');
  await playtime(page);
  console.log('Treat return, fur strokes, purring, mute, hide and seek, yarn, sleep, wake, zoom and page controls passed.');
  await revisit(page);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.reload();
  await ready(page);
  await page.locator('#name').hover();
  await cursor(page,false);
  await click(page,'treat');
  await page.keyboard.press('Enter');
  await state(page,'eat');
  await page.locator('#sendHome').press('Enter');
  assert.equal(await page.getAttribute('#biscuit','data-state'),'away');
  assert.equal(await page.locator('#toys').evaluate(el=>el.getAnimations().length),0);
  await click(page,'treat');
  await page.keyboard.press('Enter');
  await click(page,'yarn');
  await state(page,'play');
  await replayFromTray(page);
  console.log('Glove, icing, snapping, native context menus and reduced motion passed.');
  await page.close();
}
async function landscape() {
  await unhurried();
  console.log('The greeting waited its turn and Biscuit ran in.');
  await phone(932,430,'wide-phone',false);
  await phone(780,360,'landscape',false);
  console.log('Checked the landscape tour, highlights and touch controls.');
}
async function portrait() {
  await phone(320,568,'compact',true);
  await phone(390,844,'phone',false);
  console.log('Replay, skip, touch input, narrow layout and WebGL fallback passed.');
}

// Name one part to run it alone, or to run the parts side by side.
const parts={desktop,landscape,portrait};
const chosen=process.argv.slice(2).filter(arg=>Object.hasOwn(parts,arg));
try {
  for(const name of chosen.length?chosen:Object.keys(parts))await parts[name]();
  assert.deepEqual(errors,[]);
} finally {await browser.close();}
