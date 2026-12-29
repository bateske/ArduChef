// Optional Playwright test of native ESM and the inline offline path. No
// outside requests, hardware, browser profile or Web Serial access.
import {createRequire} from 'node:module';
import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {inlineEmulator} from '../emulator-build.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM});
const dir='build/emulator';
mkdirSync(dir,{recursive:true});
const html='<!doctype html><div style="width:256px;height:128px" id="screen"></div>';
const init='window.emu=createEmulator({onError:e=>{throw e}});';
const code=read('web/emulator.js','utf8');
const bare=code.replace(/^import .*from .\.\/(?:codec|catalog)\.js.;$/gm,'');
write(dir+'/offline.html',html+'<script type="module">'+inlineEmulator()+
  read('web/codec.js','utf8')+'\n'+read('web/catalog.js','utf8')+'\n'+bare+'\n'+init+'</script>');
try {
  for(const local of [false,true]) {
    const page=await browser.newPage({viewport:{width:360,height:740}});
    const errors=[];
    page.on('pageerror',err=>errors.push(err));
    await page.route('https://arduchef.test/**',route=>{
      const file=new URL(route.request().url()).pathname.slice('/project/'.length);
      if(!file)return route.fulfill({contentType:'text/html',body:html+
        '<script type="module">import {createEmulator} from "./emulator.js";'+init+'</script>'});
      if(!['emulator.js','codec.js','catalog.js','vendor/emulator/Ardens.wasm','vendor/emulator/ArduChef.bin'].includes(file))
        return route.abort();
      return route.fulfill({contentType:file.endsWith('.js')?'text/javascript':'application/octet-stream',body:read('web/'+file)});
    });
    await page.goto(local?pathToFileURL(resolve(dir+'/offline.html')).href:'https://arduchef.test/project/');
    await page.waitForFunction(()=>!!window.emu,null,{timeout:4000});
    const label=local?'offline':'web';
    const card={title:'Orange toast',ingredients:['Bread','Marmalade'],steps:['Toast the bread.']};
    await page.evaluate(async r=>{
      await emu.put(0,r);
      emu.mute(false);
      await emu.mount(document.getElementById('screen'));
    },card);
    await page.waitForFunction(()=>{
      const pixels=document.querySelector('canvas').getContext('2d').getImageData(0,0,128,64).data;
      return pixels.some((value,i)=>i%4===0&&value>100);
    },null,{timeout:4000});
    await page.evaluate(()=>{for(const c of 'ADDAA'){emu.key(c,true);emu.key(c,false);}});
    await page.waitForTimeout(1100);
    await page.locator('canvas').screenshot({path:dir+'/'+label+'.png'});
    const font=read('deps/Arduboy2-master/src/Arduboy2Data.cpp','utf8')
      .split('font5x7[] = {')[1].split('};')[0].match(/0x\w\w/g).map(Number);
    const header=await page.evaluate(()=>{
      const p=document.querySelector('canvas').getContext('2d').getImageData(0,0,128,8).data;
      return Array.from({length:128},(_,x)=>Array.from({length:8},(_,y)=>y)
        .reduce((v,y)=>p[(128*y+x)*4]?(1<<y)|v:v,0));
    });
    for(const [i,c] of [...card.title].entries())for(let j=0;j<5;j++)
      assert.equal(header[1+i*6+j],font[c.charCodeAt(0)*5+j]^255,label+' recipe missing from OLED');
    await page.reload();
    await page.waitForFunction(()=>!!window.emu);
    assert.deepEqual(await page.evaluate(()=>emu.get(0)),card);
    assert.deepEqual(errors,[]);
    await page.close();
    console.log(label+' passed boot, quick buttons, save, OLED readback and reload');
  }
} finally {await browser.close();}
