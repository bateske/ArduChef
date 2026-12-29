// Optional. Rebuild the checked-in headless WebAssembly player from source.
import {spawnSync} from 'node:child_process';
import {join,resolve,dirname} from 'node:path';
import {existsSync,readdirSync} from 'node:fs';

const flags=['--no-entry','-std=c++17','-flto','-O3','-fno-exceptions','-fno-rtti',
  '-DNDEBUG','-DARDENS_NO_DEBUGGER','-DARDENS_NO_GUI','-DARDENS_NO_SNAPSHOTS',
  '-DARDENS_NO_ARDUBOY_FILE','-sSTANDALONE_WASM','-sFILESYSTEM=0',
  '-sINITIAL_MEMORY=16777216','-sSTACK_SIZE=262144'];
const root='tools/emulator/ardens';
const compile=['tools/emulator/player.cpp',...readdirSync(root).filter(s=>s.endsWith('.cpp')).map(s=>join(root,s))];
const args=[...flags,'-I'+root,...compile,'-o','web/vendor/emulator/Ardens.wasm'];
const sdk=resolve(process.env.EMSDK||'../CH32EMU/.tools/emsdk');
process.env.EM_CACHE??=resolve('build/emscripten-cache');
process.env.EMCC_CORES??='4';
let driver='em++';
// An SDK that has not been activated in this shell can be supplied explicitly.
if (process.platform==='win32' && existsSync(join(sdk,'upstream','emscripten','em++.py'))) {
  process.env.EM_CONFIG=join(sdk,'.emscripten');
  driver=join(sdk,'python',readdirSync(join(sdk,'python')).find(s=>s.endsWith('64bit')),'python.exe');
  process.env.PATH=dirname(driver)+';'+process.env.PATH;
  args.unshift('-E',join(sdk,'upstream','emscripten','em++.py'));
}
const result=spawnSync(driver,args,{stdio:'inherit',windowsHide:true});
if(result.error)throw result.error;
process.exitCode=result.status||0;
