// Record the release sketch in Ardens and export a native-rate GIF of the intro.
import {execFileSync as run} from 'node:child_process';
import {resolve} from 'node:path';
import {readFileSync as read,writeFileSync as write} from 'node:fs';
const runner=resolve(process.env.ARDENS_TEST||'../CascadePathFX/CascadePathFX/build/ardens-test.exe');
const cwd=resolve('build/smoke/FX-512KiB');
const events=['record demo','6300 -'];
function press(button,wait=650,file='') {events.push('96 '+button,wait+' -'+(file?' '+file+'.pgm':''));}
press('A',900,'book');
for(const item of ['find','mine','clock','usb'])press('D',475,item);
press('D',450);
press('D',550);
press('A',480);
for(let i=0;i<15;i++)press('D',i===14?550:75); // jump to P
press('A',500);
press('R',260);
for(let i=0;i<6;i++)press('D',i===5?700:95); // select Pancakes
press('A',1550,'pancakes');
press('D',1500);press('D',1500);press('D',1600);
press('A',650);press('D',160);press('D',380);press('A',900);press('B',1650);
events.push('stop');
run(runner,['FX',resolve('build/ArduChef-FX-512KiB/ArduChef-FX-512KiB.hex'),'memory.bin','last.bin'],
  {input:events.join('\n')+'\n',cwd,windowsHide:true});
const frames=read(cwd+'/demo.gray');
const start=Math.floor(frames.findIndex(x=>x>64)/8192);
if(start<0)throw Error('Missing Ardens display output');
const audio=read(cwd+'/demo.s16');
let peak=0;
for(let i=0;i<audio.length;i+=2)peak=Math.max(peak,Math.abs(audio.readInt16LE(i)));
if(!peak)throw Error('Missing intro sound');
console.log('First visible frame',start,'audio peak',peak);
const common=['-nostdin','-loglevel','error','-y','-f','rawvideo','-pix_fmt','gray','-s','128x64','-r'];
function encode(args,file) {
  run('ffmpeg',[...common,...args,resolve(file)],{cwd,windowsHide:true});
}
encode(['125/4','-i','demo.gray','-f','s16le','-ar','50000','-ac','1','-i','demo.s16','-ss',String(start*.032),
  '-vf','scale=1024:512:flags=neighbor,format=yuv420p','-c:v','libx264','-crf','12',
  '-af','volume='+Math.min(12,10000/peak),'-c:a','aac','-ar','48000','-movflags','+faststart'],'build/ArduChef.mp4');

// Use the same frames as the device for the looping preview. This avoids
// OLED scan tearing and uneven cadence from the emulator's 31.25 Hz capture.
const film=read('art/intro.raw');
const pixels=Buffer.alloc(8192*165);
for(let f=0;f<165;f++)for(let i=0;i<8192;i++)
  if(film[1024*Math.min(124,f)+(i>>10)*128+(i%128)]&(1<<((i>>7)&7)))pixels[8192*f+i]=255;
write(cwd+'/intro.gray',pixels);
// Pair the exact animation frames with the effects synthesized by the AVR.
encode(['25','-i','intro.gray','-ss',String(start*.032),'-f','s16le','-ar','50000','-ac','1','-i','demo.s16',
  '-vf','scale=1024:512:flags=neighbor,format=yuv420p','-c:v','libx264','-crf','12','-shortest',
  '-af','volume='+Math.min(12,10000/peak),'-c:a','aac','-ar','48000','-movflags','+faststart'],'build/ArduChef-intro.mp4');
encode(['25','-i','intro.gray','-vf','scale=512:256:flags=neighbor','-loop','0'],'docs/ArduChef.gif');
