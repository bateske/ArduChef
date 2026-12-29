// Publish just the FX-512 sketch and matching compressed card data. Ardens
// and ArduChef don't need a ZIP reader, Emscripten loader or runtime network.
import {existsSync,mkdirSync,readFileSync as read,writeFileSync as write} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {readHex} from './cart-build.mjs';
import {inspectBook} from '../web/codec.js';

const dir='web/vendor/emulator/';
export function buildEmulator() {
  const base='build/ArduChef-FX-512KiB/ArduChef-FX-512KiB';
  if(!existsSync(base+'.hex') || !existsSync(base+'-data.bin')) {
    if(existsSync(dir+'ArduChef.bin'))return;
    throw Error('Build ArduChef FX 512 KiB first.');
  }
  const program=readHex(read(base+'.hex','utf8'));
  const book=read(base+'-data.bin');
  const {capacity,saveBytes,count}=inspectBook(book);
  if(program.length>28672 || capacity!==440*1024 || saveBytes!==32768)
    throw Error('The Ardens host expects the 512 KiB edition.');
  const result=Buffer.alloc(28672+capacity,0xff);
  result.set(program);
  result.set(book,28672);
  mkdirSync(dir,{recursive:true});
  write(dir+'ArduChef.bin',result);
  console.log('Packaged '+count+' recipes for browser emulation');
}
export function inlineEmulator() {
  buildEmulator();
  const files=['ArduChef.bin','Ardens.wasm'];
  const assets=Object.fromEntries(files.map(f=>[f,read(dir+f).toString('base64')]));
  return 'globalThis.arduChefEmulation='+JSON.stringify(assets)+';\n';
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)buildEmulator();
