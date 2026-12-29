// Node 22+ and avr-gcc (Arduino AVR Boards). No npm dependencies.
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {readFileSync as read,writeFileSync as write,mkdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {packBook,tiers,unpackBook} from '../web/codec.js';
import {buildCart,menuImage,readHex} from './cart-build.mjs';
import {bundle} from './bundle.mjs';

const local = join(process.env.USERPROFILE || '.', 'AppData/Local/Arduino15/packages/arduino/tools/avr-gcc/7.3.0-atmel3.6.1-arduino7/bin');
const bin = process.env.AVR_BIN || (existsSync(local) ? local : '');
const avr = (tool, ...args) => execFileSync(join(bin,'avr-'+tool+(process.platform==='win32'?'.exe':'')),args,{encoding:'utf8',stdio:['ignore','pipe','inherit']});
const deps = 'deps/ArduinoCore-avr-master', core=deps+'/cores/arduino', ard='deps/Arduboy2-master/src';
const flags = ['-mmcu=atmega32u4','-Os','-flto','-mcall-prologues','-ffunction-sections','-fdata-sections',
  '-DF_CPU=16000000L','-DARDUINO=10819','-DARDUINO_AVR_LEONARDO','-DARDUINO_ARCH_AVR','-DUSB_VID=0x2341',
  '-DUSB_PID=0x8036','-DUSB_PRODUCT="ArduChef"', '-I'+core,'-I'+deps+'/variants/leonardo',
  '-I'+deps+'/libraries/EEPROM/src','-I'+ard,'-Ibuild/obj'];
mkdirSync('build/obj',{recursive:true});
function compile(file) {
  const obj='build/obj/'+file.split('/').pop()+'.o';
  if(file.endsWith('.cpp')) avr('g++',...flags,'-std=gnu++11','-fno-exceptions','-fno-threadsafe-statics','-fno-use-cxa-atexit','-c',file,'-o',obj);
  else avr('gcc',...flags,'-std=gnu11','-c',file,'-o',obj);
  return obj;
}
const objects = [
  ...'wiring.c hooks.c wiring_digital.c abi.cpp main.cpp PluggableUSB.cpp CDC.cpp USBCore.cpp Print.cpp Stream.cpp WString.cpp new.cpp'.split(' ').map(f=>core+'/'+f),
  ...['Arduboy2','Arduboy2Core','Arduboy2Audio','Arduboy2Beep'].map(f=>ard+'/'+f+'.cpp')
].map(compile);
import {packMovie} from './reel.mjs';
const art=menuImage('A START'), poses=read('art/menu.raw'), movie=packMovie(read('art/intro.raw'));
const font = read(ard+'/Arduboy2Data.cpp','utf8').split('font5x7[] = {')[1].split('};')[0].match(/0x\w\w/g).slice(32*5,127*5);
const arr = (name,bytes) => 'const uint8_t '+name+'[] PROGMEM={'+bytes.join(',')+'};\n';
function link(name,tier,embed=[]) {
  const dir='build/'+name;
  mkdirSync(dir,{recursive:true});
  const path=dir+'/'+name;
  const defs='#define FX_BUILD '+(+!!tier)+'\n#define SAVE_BYTES '+(tier?.saveBytes||0)+'UL\n#define BOOK_BYTES '+(tier?.capacity||0)+'UL\n';
  write('build/obj/generated.h',defs+arr('glyphs',font)+arr('poses',tier?poses:poses.subarray(0,240))+arr('cover',art)+arr('embedded',embed));
  const app=compile('src/ArduChef.cpp');
  avr('g++','-mmcu=atmega32u4','-Os','-flto','-mcall-prologues','-fuse-linker-plugin','-Wl,--gc-sections,--relax',...objects,app,'-lm','-o',path+'.elf');
  const [text,data,bss] = avr('size',path+'.elf').trim().split('\n').pop().trim().split(/\s+/).map(Number);
  const flash=text+data, ram=data+bss;
  console.log(name,flash,'bytes flash,',ram,'bytes RAM');
  if (flash>28672 || ram>2150) throw Error('Exceeded ATmega32U4 budget.');
  avr('objcopy','-O','ihex','-R','.eeprom',path+'.elf',path+'.hex');
  return {dir,path,flash,ram};
}
const input = read(process.env.RECIPES || 'data/recipes.jsonl','utf8').trim();
const recs = input.startsWith('[') ? JSON.parse(input) : input.split('\n').map(s=>JSON.parse(s));
const manifest=[];
for(const tier of [null,...tiers]) {
  const name=tier?'ArduChef-FX-'+tier.label.replace(' ',''):'ArduChef-Classic';
  if(process.argv[2] && !name.includes(process.argv[2])) continue;
  const profile=tier ? {...tier,movie} : {capacity:28672-link(name,null,new Uint8Array(32)).flash+16};
  const book=packBook(recs,profile,true);
  if (!book.count || unpackBook(book.bytes).length!==book.count) throw Error('Bad book');
  if (!tier) {
    profile.capacity=book.used;
    book.bytes=book.bytes.slice(0,book.used);
    new DataView(book.bytes.buffer).setUint32(16,book.used,true);
  }
  const {dir,path,flash,ram}=link(name,tier,tier?[]:book.bytes);
  const {count,raw,used,words}=book;
  console.log({count,raw,used,words});
  if(tier) {
    const save=new Uint8Array(tier.saveBytes).fill(255);
    save[save.length-1]=0; // preserve unused sectors when repacked by Webtools
    write(path+'-data.bin',book.bytes);
    write(path+'-save.bin',save);
    write(path+'-cart.bin',await buildCart(readHex(read(path+'.hex','utf8')),book.bytes,save,art));
  }
  const meta={name,count,raw,used,words,flash,ram,movieBytes:book.movieBytes,frames:tier?125:0,capacity:profile.capacity,saveBytes:tier?.saveBytes||1008};
  manifest.push(meta);
  bundle(path,meta,!!tier,art);
}
if(!process.argv[2]) {
  write('build/manifest.json',JSON.stringify(manifest,null,2)+'\n');
  const files=manifest.flatMap(({name})=>[name+'.arduboy',name+'/'+name+'.hex',...(name.includes('FX')?['-cart','-save','-data'].map(s=>name+'/'+name+s+'.bin'):[])]);
  write('build/SHA256SUMS.txt',files.map(f=>createHash('sha256').update(read('build/'+f)).digest('hex')+'  '+f+'\n').join(''));
  await import('./offline.mjs');
}
