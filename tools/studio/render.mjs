// Optional art build. All device-ready originals live in art/, so ordinary
// builds don't require a rasterizer. Run from the ArduChef root.
import {mkdirSync,writeFileSync as write} from 'node:fs';
import {draw,proof,at} from './ink.mjs';
import {vignette} from './menu.mjs';
import {title} from './stage.mjs';
import {film} from './film.mjs';
import {packMovie,unpackMovie} from '../reel.mjs';
import assert from 'node:assert/strict';

for(const dir of ['art','build/proof','docs']) mkdirSync(dir,{recursive:true});
const cover=await draw(title());
write('art/title.raw',cover);
write('art/right.raw',await draw(title('RIGHT >')));
write('art/down.raw',await draw(title('DOWN v')));
await proof(cover,'docs/title.png',6);

const poses=[];
let preview='';
for(let i=0;i<10;i++){
  const art=vignette(i%5,i>=5);
  preview+=at((i%3)*43,0,art);
  const full=await draw(art);
  for(let row=0;row<6;row++)poses.push(full.subarray(128*row,128*row+40));
  if(i%3===2||i===9){
    await proof(await draw(preview),'build/proof/props'+i+'.png',6);
    preview='';
  }
}
write('art/menu.raw',Buffer.concat(poses));
const images=[];
for(let f=0;f<125;f++)images.push(await draw(film(f)));
assert.deepEqual(images.at(-1),cover);
const raw=Buffer.concat(images);
write('art/intro.raw',raw);
const movie=packMovie(raw);
assert.deepEqual(Buffer.from(unpackMovie(movie)),raw);
console.log(images.length+' frames, '+raw.length+' raw bytes, '+(movie.length+16)+' bytes with compression and footer.');
await proof(Buffer.concat([1,17,23,28,41,47,55,66,75,85,100,119].map(i=>images[i])),'build/proof/story.png',3,3);
