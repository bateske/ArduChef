import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createEmulator} from '../web/emulator.js';
import {featured} from '../web/catalog.js';
import {inspectCart} from '../web/cart.js';
import {inspectBook,unpackBook} from '../web/codec.js';

const files=name=>read('web/vendor/emulator/'+name);
const load=async name=>files(name);
const makeStorage=()=>{
  const map=new Map();
  return {getItem:key=>map.get(key),setItem:(key,value)=>map.set(key,value)};
};
const sample={title:'Apple pie',ingredients:['1 apple','Pie crust'],steps:['Bake the pie.']};

test('browser emulator runs the same code and data as the 512 KiB installer',()=>{
  const bundle=files('ArduChef.bin');
  const cart=gunzipSync(read('web/releases/ArduChef-FX-512KiB.pack'));
  const {code,offset,data}=inspectCart(cart);
  // A physical flashcart adds two relocation vectors at 20 and 24.
  assert.ok(bundle.subarray(0,20).equals(cart.subarray(code,code+20)));
  assert.ok(bundle.subarray(28,offset-code).equals(cart.subarray(code+28,offset)));
  assert.ok(bundle.subarray(28672).equals(data));
});

test('emulator slots preserve neighbors across sector commits, browser reloads, and erases',async()=>{
  const storage=makeStorage();
  const emu=createEmulator({storage,load:async()=>assert.fail('No download expected')});
  assert.equal(emu.slots,32);
  for(let i=0;i<32;i++) {
    assert.equal(await emu.get(i),null);
    const card={...sample,title:sample.title+' '+i};
    assert.deepEqual(await emu.put(i,{...card,source:'removed'}),card);
  }
  const after=createEmulator({storage});
  await after.put(0,null);
  await after.put(16,null);
  for(let i=0;i<32;i++){
    const title=sample.title+' '+i;
    assert.deepEqual(await after.get(i),i%16?{...sample,title}:null);
  }
  await assert.rejects(after.put(-1,sample));
  await assert.rejects(after.get(32));
  await assert.rejects(after.put(0,{...sample,steps:['x'.repeat(494)]}));
  assert.equal(await after.get(0),null);
});

test('emulated built-in reads come from the exact packed library and remain isolated',async()=>{
  const book=files('ArduChef.bin').subarray(28672);
  const cards=unpackBook(book);
  let loads=0;
  const emu=createEmulator({load:async name=>{
    assert.equal(name,'ArduChef.bin');
    loads++;
    return files(name);
  }});
  assert.equal(emu.count,inspectBook(book).count);
  const [first,last]=await Promise.all([emu.read(0),emu.read(emu.count-1)]);
  assert.equal(loads,1);
  assert.deepEqual(first,cards[0]);
  assert.deepEqual(last,cards.at(-1));
  first.ingredients[0]='changed';
  assert.deepEqual(await emu.read(0),cards[0]);
  await assert.rejects(emu.read(emu.count));
});

test('emulator keeps a session copy and reports unavailable persistent storage',async()=>{
  let errors=0;
  const storage={getItem:()=>null,setItem:()=>{throw Error();}};
  const emu=createEmulator({storage,load,onError:()=>{errors++;}});
  await emu.put(0,sample);
  assert.equal(emu.persistent,false);
  assert.equal(errors,1);
  assert.deepEqual(await emu.get(0),sample);
});

// The AVR instructions, OLED, sound pins and FX chip run in the real
// shipped WebAssembly module. Supply only a clock and a 2D canvas sink.
for(const fxC of [true,false])test((fxC?'FX-C':'FX')+' executes the opening, OLED button flow and bidirectional live recipe saves',async t=>{
  const storage=makeStorage();
  const emu=createEmulator({storage,load,fxC,onError:e=>assert.fail(e)});
  let callback,ms=1,image;
  globalThis.requestAnimationFrame=fn=>{callback=fn;return 1;};
  globalThis.cancelAnimationFrame=()=>{callback=null;};
  t.after(()=>{delete globalThis.requestAnimationFrame;delete globalThis.cancelAnimationFrame;});
  const context={
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    putImageData:obj=>{image=obj.data;}
  };
  const ownerDocument={createElement:()=>({style:{},setAttribute(){},getContext:()=>context,remove(){}})};
  const panel={ownerDocument,replaceChildren(){}};
  const advance=n=>{
    while(n>0) {
      const delta=Math.min(24,n);
      callback(ms+=delta);
      n-=delta;
    }
  };
  const press=s=>{
    for(const code of s.replaceAll(' ','')) {
      emu.key(code,true);advance(96);
      emu.key(code,false);advance(96);
    }
  };
  const font=read('deps/Arduboy2-master/src/Arduboy2Data.cpp','utf8').split('font5x7[] = {')[1]
    .split('};')[0].match(/0x\w\w/g).map(Number);
  const screen=()=>{
    const data=Buffer.alloc(1024);
    for(let y=0;y<64;y++)for(let x=0;x<128;x++)
      if(image[4*(128*y+x)])data[128*(y>>3)+x]|=1<<(y%8);
    return data;
  };
  const expectText=(x,y,text)=>{
    const oled=screen();
    const matches=m=>[...text].every((c,i)=>Array.from({length:5},(_,j)=>j).every(j=>
      oled[128*y+x+6*i+j]===(font[c.charCodeAt(0)*5+j]^m)));
    assert.ok(matches(0)||matches(255),'Expected '+text+' at '+x+','+y);
  };
  await emu.put(0,sample);
  await emu.mount(panel);callback(ms);
  const film=read('art/intro.raw');
  const pictures=Array.from({length:125},(_,i)=>film.subarray(i*1024,i*1024+1024));
  const seen=new Set();
  while(ms<5600) {
    advance(16);
    const current=screen();
    if(!current.some(Boolean))continue;
    const i=pictures.findIndex(frame=>current.equals(frame));
    assert.ok(i>=0,'No partial OLED scan at '+ms+' ms');
    seen.add(i);
  }
  assert.equal(seen.size,new Set(pictures.map(p=>p.toString('base64'))).size);
  const cover=read('art/title.raw');
  assert.ok(screen().equals(cover));
  press('A DD A');
  expectText(1,1,'Apple pie');
  await emu.put(0,{...sample,title:'Banana pie'});
  advance(256);
  expectText(1,1,'Banana pie');
  await emu.unmount();
  assert.equal(callback,null);
  await emu.mount(panel);callback(ms);
  press('UA');
  expectText(1,0,'Title');
  // Same Oats entry sequence as tools/smoke.mjs, now on the WASM build.
  press('DDR A LU A D RRRRRR A L A UUU L A');
  press('A RRRRR A UR A U A LLLLLL A');
  press('ULL A D RRRRRRRR A UR A');
  press('A UL A D LLLL A');
  press('B D A');
  advance(1500);
  const oats={title:'Oats',ingredients:['1 cup oats','milk'],steps:['Mix','Serve']};
  const saved=await emu.get(31);
  assert.deepEqual({...saved,steps:saved?.steps.map(s=>s.trim())},oats);
  assert.deepEqual(await createEmulator({storage}).get(31),saved);
  await emu.reset();
  advance(1100);
  press('A DD A U A');
  expectText(1,0,'Oats');
  expectText(1,2,'1 cup oats');
  if(fxC) {
    assert.equal(await emu.locate(sample),-1);
    for(const dish of featured) {
      await emu.openCard(dish);
      expectText(1,0,dish.title.slice(0,19));
      expectText(1,1,'- Ingredients -');
    }
    assert.equal((await emu.get(31)).title,'Oats');
  }
  await emu.close();
});
