// The browser runs the release AVR program in Ardens. The only shared
// state is the same 32 KiB virtual save area the firmware accesses by SPI.
import {recipeText,parseRecipe,unpackBook,inspectBook,MAX_SAVE} from './codec.js';
import {editions} from './catalog.js';

const SKETCH=28672, BOOK=440*1024, SAVE=32*1024, SLOTS=32;
const RECORD=504, SECTOR=4096, MAGIC=0xc41f, COMMIT=4080;
const PORT={A:1,B:2,D:4,L:8,R:16,U:32};
const SAVE_KEY='ArduChef.emulator.512KiB.v1';

async function asset(name) {
  const embedded=globalThis.arduChefEmulation?.[name];
  if(embedded)return Uint8Array.from(atob(embedded),c=>c.charCodeAt(0));
  const path='vendor/emulator/'+name;
  const response=await fetch(globalThis.chefFiles?.[path]||path);
  if(!response.ok)throw Error('The Arduboy preview could not load. Try again when online.');
  return new Uint8Array(await response.arrayBuffer());
}
function encoded(bytes) {
  let value='';
  for(let i=0;i<bytes.length;i+=4096)value+=String.fromCharCode(...bytes.subarray(i,i+4096));
  return btoa(value);
}
function checkIndex(i,length) {
  if(!Number.isInteger(i)||i<0||i>=length)throw RangeError('Recipe number out of range.');
}
function crc16(bytes) {
  let c=65535;
  for(const b of bytes) {
    c^=b;
    for(let i=0;i<8;i++)c=c&1?(c>>>1)^0xa001:c>>>1;
  }
  return c;
}

// Eight 504-byte records share two alternating sectors. Use the same
// rollover rule and commit marker as activeSector() in src/storage.h.
function active(view,slot) {
  const first=(slot>>3)*2*SECTOR;
  let pos=first,seq=0,found=false;
  for(const sector of [first,first+SECTOR]) {
    const marker=sector+COMMIT;
    const id=view.getUint16(marker+2,true);
    if(view.getUint16(marker,true)===MAGIC && view.getUint16(marker+4,true)===(id^65535) &&
        (!found || ((id-seq)<<16>>16)>0)) {
      pos=sector; seq=id; found=true;
    }
  }
  return {pos,seq};
}
function slotText(bytes,i) {
  const view=new DataView(bytes.buffer,bytes.byteOffset);
  const offset=active(view,i).pos+(i%8)*RECORD;
  if(view.getUint16(offset,true)!==MAGIC)return '';
  const length=view.getUint16(offset+2,true);
  const body=bytes.subarray(offset+8,offset+8+length);
  if(length>MAX_SAVE || bytes[offset+8+length]!==0 || crc16(body)!==view.getUint16(offset+4,true))
    throw Error('The saved recipe in slot '+(i+1)+' is damaged.');
  return String.fromCharCode(...body);
}
function putSlot(bytes,i,text) {
  const copy=bytes.slice();
  const view=new DataView(copy.buffer);
  const {pos,seq}=active(view,i);
  const dest=pos^SECTOR;
  copy.fill(255,dest,dest+SECTOR);
  copy.set(bytes.subarray(pos,pos+8*RECORD),dest);
  const offset=dest+(i%8)*RECORD;
  const payload=new TextEncoder().encode(text);
  copy.fill(0,offset,offset+RECORD);
  view.setUint16(offset,MAGIC,true);
  view.setUint16(offset+2,payload.length,true);
  view.setUint16(offset+4,crc16(payload),true);
  copy.set(payload,offset+8);
  view.setUint16(dest+COMMIT,MAGIC,true);
  view.setUint16(dest+COMMIT+2,seq+1,true);
  view.setUint16(dest+COMMIT+4,~(seq+1),true);
  if(slotText(copy,i)!==text)throw Error('The preview could not verify this recipe.');
  return copy;
}

async function player(wasm) {
  // Emscripten standalone startup requires a WASI environment. No host
  // files or environment variables are exposed to the guest.
  let memory;
  const {instance}=await WebAssembly.instantiate(wasm,{wasi_snapshot_preview1:{
    environ_sizes_get(entries,size) {
      const view=new DataView(memory.buffer);
      view.setUint32(entries,0,true);view.setUint32(size,0,true);
      return 0;
    },
    environ_get(){return 0;},
    random_get(ptr,size){crypto.getRandomValues(new Uint8Array(memory.buffer,ptr,size));return 0;}
  }});
  memory=instance.exports.memory;
  instance.exports._initialize();
  return instance.exports;
}

// Audio is independent of the screen. A restricted audio context must not
// prevent the player from working. Ardens samples the two pins at 50 kHz.
function speaker() {
  let context,volume,end=0,enabled=false;
  function enable(value) {
    enabled=value;
    if(!value) {
      if(volume)volume.gain.value=0;
      end=0;
      return;
    }
    try {
      const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;
      if(!Audio)return;
      if(!context) {
        context=new Audio();
        volume=context.createGain();
        volume.connect(context.destination);
      }
      volume.gain.value=1;
      if(context.state==='suspended')context.resume().catch(()=>{});
    } catch {enabled=false;}
  }
  function feed(data) {
    if(!enabled || context?.state!=='running'||!data.length)return;
    const now=context.currentTime;
    if(end<now || end>now+.12)end=now+.04;
    if(data.some(x=>x!==0)) {
      const output=context.createBuffer(1,data.length,50000);
      const channel=output.getChannelData(0);
      for(let i=0;i<data.length;i++)channel[i]=data[i]/32768;
      const src=context.createBufferSource();
      src.buffer=output;
      src.connect(volume);
      src.start(end);
    }
    end+=data.length/50000;
  }
  async function close() {
    const prev=context;
    context=volume=null;end=0;enabled=false;
    if(prev)await prev.close().catch(()=>{});
  }
  return {enable,feed,close};
}

export function createEmulator({storage,load=asset,onError=()=>{},muted=true,fxC=true}={}) {
  const sound=speaker();
  let core,ram,screen,rom,romPromise,corePromise,cards;
  let save=new Uint8Array(SAVE).fill(255);
  let canvas,ctx,frame,loop=0,paused=false,lastTime=0;
  let held=0,wanted=0,delay=0;
  const changes=[];
  const count=editions.find(e=>e.name==='ArduChef-FX-512KiB').count;

  try {
    if(storage===undefined)storage=globalThis.localStorage;
    const stored=storage?.getItem(SAVE_KEY);
    if(stored) {
      const data=Uint8Array.from(atob(stored),c=>c.charCodeAt(0));
      if(data.length!==SAVE)throw Error('Invalid save length.');
      save=data;
    }
  } catch {
    storage=null;
    onError(Error('The preview cannot open its saved recipes. Changes will last for this visit only.'));
  }
  function persist() {
    if(!storage)return;
    try {storage.setItem(SAVE_KEY,encoded(save));}
    catch {
      storage=null;
      onError(Error('The preview cannot keep its recipes after you leave. Export a backup first.'));
    }
  }
  async function game() {
    if(rom)return rom;
    return romPromise??=(async()=>{
      const bytes=await load('ArduChef.bin');
      if(bytes.length!==SKETCH+BOOK)throw Error('Incomplete ArduChef game.');
      const meta=inspectBook(bytes.subarray(SKETCH));
      if(meta.saveBytes!==SAVE || meta.count!==count)throw Error('The preview and cookbook versions differ. Reload ArduChef.');
      return rom=bytes;
    })().finally(()=>{romPromise=null;});
  }
  function clearKeys() {
    held=wanted=delay=0;
    changes.length=0;
  }
  function start() {
    clearKeys();
    ram.set(save,core.storage());
    core.boot(+!!fxC);
  }
  async function loadCore() {
    if(core)return;
    return corePromise??=(async()=>{
      const [bytes,machine]=await Promise.all([game(),Promise.resolve(load('Ardens.wasm')).then(player)]);
      core=machine;
      ram=new Uint8Array(core.memory.buffer);
      ram.set(bytes.subarray(0,SKETCH),core.sketch());
      ram.set(bytes.subarray(SKETCH),core.book());
      screen=ram.subarray(core.pixels(),core.pixels()+8192);
      start();
    })().finally(()=>{corePromise=null;});
  }

  // Sample even very short touch presses for a full firmware polling cycle.
  // Release events get their own cycle, so two quick taps stay distinct.
  function step(ms) {
    while(ms>0) {
      if(!delay && changes.length) {held=changes.shift();delay=64;}
      const chunk=Math.min(ms,delay||64);
      const n=core.advance(chunk,held);
      sound.feed(new Int16Array(ram.buffer,core.samples(),n));
      if(core.syncOut()) {
        save.set(ram.subarray(core.storage(),core.storage()+SAVE));
        persist();
      }
      ms-=chunk;
      delay-=Math.min(chunk,delay);
    }
  }
  function paint() {
    for(let i=0;i<8192;i++) {
      const c=screen[i]?255:0;
      frame.data[i*4]=frame.data[i*4+1]=frame.data[i*4+2]=c;
      frame.data[i*4+3]=255;
    }
    ctx.putImageData(frame,0,0);
  }
  function animate(now) {
    loop=0;
    if(paused||!canvas||!core)return;
    const elapsed=lastTime?Math.max(0,Math.floor(now-lastTime)):0;
    lastTime=lastTime && elapsed<200?lastTime+elapsed:now;
    try {
      step(Math.min(200,elapsed));
      paint();
      loop=requestAnimationFrame(animate);
    } catch(e) {
      pause(true);
      onError(e);
    }
  }
  function pause(value) {
    paused=Boolean(value);
    if(paused) {
      clearKeys();
      if(loop)cancelAnimationFrame(loop);
      loop=0;
      lastTime=0;
    } else if(canvas && core && !loop)loop=requestAnimationFrame(animate);
    sound.enable(!!canvas && !paused && !muted);
  }
  function key(code,down) {
    const bit=PORT[code];
    if(!bit || paused || !canvas || !core)return;
    const next=down?wanted|bit:wanted&~bit;
    if(next===wanted)return;
    if(down&&!muted)sound.enable(true);
    wanted=next;
    changes.push(next);
  }
  async function mount(host) {
    if(!host)throw Error('Choose a display for the Arduboy preview.');
    if(!canvas) {
      canvas=host.ownerDocument.createElement('canvas');
      canvas.width=128;canvas.height=64;
      canvas.setAttribute('aria-label','ArduChef running in Ardens');
      canvas.style.cssText='width:100%;height:100%;display:block;image-rendering:pixelated;background:black';
      ctx=canvas.getContext('2d',{alpha:false});
      frame=ctx.createImageData(128,64);
    }
    const target=canvas;
    host.replaceChildren(canvas);
    pause(false);
    await loadCore();
    if(canvas===target && !paused)pause(false);
  }
  async function unmount() {
    pause(true);
    canvas?.remove();
    canvas=ctx=frame=null;
    await sound.close();
  }
  async function locate(recipe) {
    cards??=unpackBook((await game()).subarray(SKETCH));
    const text=recipeText(recipe);
    return cards.findIndex(card=>card.title===recipe.title && recipeText(card)===text);
  }
  // Navigate with the normal firmware controls. Starting from a known boot
  // state keeps this independent of the AVR's RAM addresses and UI state.
  async function openCard(recipe) {
    const index=await locate(recipe);
    if(index<0 || !core || !canvas)throw Error('Open the emulator and choose a built-in recipe.');
    function moves(offset) {
      const tens=Math.round(offset/10),single=offset-10*tens;
      return (tens<0?'L':'R').repeat(Math.abs(tens))+(single<0?'U':'D').repeat(Math.abs(single));
    }
    const routes=['AA'+moves(index),'AA'+moves(index-count)];
    const initial=recipe.title[0].toUpperCase();
    const n='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 '.indexOf(initial);
    if(n>=0){
      const first=cards.findIndex(r=>r.title[0].toUpperCase()===initial);
      routes.push('ADA'+(n>18?'U'.repeat(37-n):'D'.repeat(n))+'A'+moves(index-first));
    }
    const path=routes.sort((a,b)=>a.length-b.length)[0]+'A';
    start();
    for(let i=0;i<7;i++)core.advance(64,0);
    for(const code of path){
      core.advance(64,PORT[code]);
      core.advance(64,0);
    }
    core.advance(64,0);
    core.advance(64,0);
    lastTime=0;
    paint();
  }
  return {
    slots:SLOTS,
    get count(){return count;},
    get persistent(){return !!storage;},
    prepare:loadCore,mount,unmount,key,pause,locate,openCard,
    mute(value){muted=!!value;sound.enable(!!canvas&&!paused&&!muted);},
    async reset(){if(core){start();lastTime=0;}},
    close:unmount,
    async get(i) {
      checkIndex(i,SLOTS);
      const text=slotText(save,i);
      return text?parseRecipe(text):null;
    },
    async put(i,recipe) {
      checkIndex(i,SLOTS);
      const text=recipe===null?'':recipeText(recipe,true);
      save=putSlot(save,i,text);
      if(core) {
        ram.set(save,core.storage());
        core.syncIn();
      }
      persist();
      return text?parseRecipe(text):null;
    },
    async read(i) {
      cards??=unpackBook((await game()).subarray(SKETCH));
      checkIndex(i,cards.length);
      const r=cards[i];
      return {...r,ingredients:[...r.ingredients],steps:[...r.steps]};
    }
  };
}
