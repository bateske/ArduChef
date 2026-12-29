// Exercise the actual vector-patched program with its slot at the bottom of
// flash. The ordinary smoke test covers the unpatched top-of-flash layout.
import {spawnSync} from 'node:child_process';
import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {inspectCart} from '../web/cart.js';
import {readHex} from './cart-build.mjs';

const runner=resolve(process.env.ARDENS_TEST||'../CascadePathFX/CascadePathFX/build/ardens-test.exe');
const prefix='build/ArduChef-FX-512KiB/ArduChef-FX-512KiB';
const cart=read(prefix+'-cart.bin'), info=inspectCart(cart);
const length=readHex(read(prefix+'.hex','utf8')).length;
const rom=cart.subarray(info.code,info.code+length);
const tmp=resolve('build/smoke/cart');
mkdirSync(tmp,{recursive:true});
let hex='';
for(let i=0;i<rom.length;i+=16) {
  const bytes=rom.subarray(i,i+16);
  const line=Buffer.from([bytes.length,i>>8,i&255,0,...bytes]);
  const check=(-line.reduce((a,b)=>a+b))&255;
  hex+=':'+line.toString('hex')+check.toString(16).padStart(2,'0')+'\n';
}
write(tmp+'/relocated.hex',hex.toUpperCase()+':00000001FF\n');
const data=Buffer.alloc(16777216-8192,255);
data.set(cart);
function run(input) {
  write(tmp+'/data.bin',data);
  const res=spawnSync(runner,['FX','relocated.hex','data.bin'],{cwd:tmp,encoding:'utf8',windowsHide:true,input,timeout:30000});
  assert.equal(res.status,0,res.stderr);
}
const events=read('build/smoke/FX-512KiB/commands.txt','utf8');
run(events);
const expected=read('build/smoke/FX-512KiB/reopened.pgm');
assert.deepEqual(read(tmp+'/reopened.pgm'),expected);
const end=cart.readUInt16BE(info.slot+10)-16;
data.writeUInt16BE(end,info.slot+10);
data.writeUInt16BE(end-info.slot/256,info.slot+12);
run('1200 - error.pgm\n150 A\n150 - error2.pgm\n');
const error=read(tmp+'/error.pgm');
assert.deepEqual(error,read(tmp+'/error2.pgm'));
const font=read('deps/Arduboy2-master/src/Arduboy2Data.cpp','utf8').split('font5x7[] = {')[1].split('};')[0].match(/0x\w\w/g).map(Number);
for(const [i,char] of [...'No matching FX book'].entries()) {
  for(let x=0;x<5;x++) for(let y=0;y<8;y++) {
    const lit=font[char.charCodeAt(0)*5+x]&(1<<y);
    assert.equal(!!error[error.length-8192+(16+y)*128+1+i*6+x],!!lit);
  }
}
console.log('Patched FX cart boots, saves, resets and reads correctly. Truncated save allocation rejected.');
