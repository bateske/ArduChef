// An envelope sampled every 40 ms lets the tiny jaw follow recorded speech
// without keeping an AudioContext alive or decoding a second copy at runtime.
import {execFileSync} from 'node:child_process';
import {readdirSync,writeFileSync} from 'node:fs';
const dir='web/biscuit/say/',mouths={};
for(const name of readdirSync(dir).filter(f=>f.endsWith('.mp3'))){
  const pcm=execFileSync('ffmpeg',['-v','error','-i',dir+name,'-ac','1','-ar','8000','-f','f32le','-']);
  const levels=[];
  for(let i=0;i<pcm.length;i+=1280) {
    let power=0;
    for(let j=i;j<Math.min(i+1280,pcm.length);j+=4)power+=pcm.readFloatLE(j)**2;
    levels.push(Math.min(9,Math.round((power/320)**.33*39)));
  }
  mouths[name.slice(0,-4)]=levels.join('');
}
writeFileSync(dir+'mouths.json',JSON.stringify(mouths,null,2)+'\n');
