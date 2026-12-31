// Prepare the tracked static site from a full device build, or repack the
// offline edition from the published assets in a clean checkout.
import {existsSync, mkdirSync, readFileSync as read, writeFileSync as write} from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync, gunzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {tiers, inspectBook, recipeText} from '../web/codec.js';
import {inspectCart} from '../web/cart.js';
import {readHex} from './cart-build.mjs';
import {pantry} from './pantry.mjs';

const names=['ArduChef-Classic',...tiers.map(t=>'ArduChef-FX-'+t.label.replace(' ',''))];
const sourcePath=name=>name+'/'+name+(name.endsWith('Classic')?'.hex':'-cart.bin');
const digest=b=>createHash('sha256').update(b).digest('hex');
const text=file=>read(file,'utf8').replaceAll('\r\n','\n');
const parse=file=>JSON.parse(text(file));

function cardCount(raw,i) {
  if(i) {
    if(raw.length!==tiers[i-1].bytes)throw Error('Unexpected FX image size.');
    return inspectBook(inspectCart(raw).data).count;
  }
  const sketch=Buffer.from(readHex(raw.toString('ascii')));
  const at=sketch.indexOf('ARDUCHEF\x01\x00','ascii');
  if(at<0||sketch.length>28672)throw Error('Invalid ArduChef Classic HEX.');
  return inspectBook(sketch.subarray(at,at+sketch.readUInt32LE(at+16))).count;
}

async function loadEditions(check) {
  const fresh=!check&&existsSync('build/manifest.json')&&existsSync('build/SHA256SUMS.txt')&&
    names.every(name=>existsSync('build/'+sourcePath(name)));
  // Always verify existing pack files against their saved hashes, never
  // manufacture a new hash from an unchecked release after a failed build.
  const manifest=fresh?parse('build/manifest.json'):(await import('../web/catalog.js')).editions;
  const checksums=fresh?new Map(text('build/SHA256SUMS.txt').trim().split('\n').map(line=>{
    const [sha,file]=line.split('  ');
    return [file,sha];
  })):null;
  const packs=[];
  const editions=names.map((name,i)=>{
    const path='releases/'+name+'.pack';
    const file=sourcePath(name);
    const meta=manifest.find(e=>e.name===name);
    const raw=fresh?read('build/'+file):gunzipSync(read('web/'+path),{maxOutputLength:16777216});
    const sha256=digest(raw);
    if(!meta||sha256!==(fresh?checksums.get(file):meta.sha256)||meta.count!==cardCount(raw,i))
      throw Error('Mismatched '+name+' release. Rebuild all five editions before packaging.');
    if(fresh)packs.push([path,gzipSync(raw,{level:9})]);
    return {name,count:meta.count,sha256,path};
  });
  if(fresh) {
    mkdirSync('web/releases',{recursive:true});
    for(const [path,bytes] of packs)write('web/'+path,bytes);
  }
  console.log('Checked five installers from '+(fresh?'build/':'web/releases/'));
  return editions;
}

// Include direct citations for the featured dishes and the full credit
// index for the larger collections inside the installer and emulator.
function makeCredits(featured) {
  const c=parse('data/credits.json');
  const featuredLines=featured.map(({title,source},i)=>{
    const [kind,id,book]=source.split(' ');
    let credit;
    if(kind==='ORC') {
      const entry=c.ORC.recipes[id];
      credit=[entry.attribution,entry.url,entry.history_url,entry.license].join('\n   ');
    } else if(kind==='UniTools') {
      credit=c.UniTools.credit+' · '+c.UniTools.recipes[id]+' · '+c.UniTools.site;
    } else if(kind==='Archive') {
      const entry=c.Archive.books[book.split(':')[0]];
      credit=[entry.author,entry.title,entry.year,entry.url].filter(Boolean).join(' · ');
    } else if(kind==='ArduChef')credit='Original recipe by ArduChef';
    else throw Error('Unknown recipe source '+source);
    return (i+1)+'. '+title+' — '+source+'\n   '+credit;
  });
  const notices=['web/vendor/Fredoka-OFL.txt','web/vendor/Nunito-OFL.txt',
    'web/vendor/emulator/LICENSE.txt','web/vendor/Arduboy2-LICENSE.txt','web/vendor/three-LICENSE.txt',
    'deps/DabFX-LICENSE.txt','deps/GPL-2.txt','deps/LGPL-2.txt','deps/LGPL-2.1.txt'];
  return [
    'ArduChef · At the kitchen table',
    'Recipe credits for the 100 featured dishes',
    c.changes+'\n'+c.pocket.changes+'\n'+c.ORC.translation+'\n'+c.license,
    ...featuredLines,
    text('docs/SOURCES.md').trim(),
    'ArduChef website and equipment',
    'The MIT License below covers ArduChef’s original code only. Recipes, artwork, audio and third-party components keep their own terms.',
    text('LICENSE').trim(),
    'The kitchen effects were made with Sound. Two foley recordings were trimmed, filtered and mixed into four short cues.',
    'Biscuit’s voice was performed with Chatterbox from a reference take made with OpenAI Sound. His purr was generated with OpenAI Sound.',
    'The dish illustrations and meal thumbnails were made with OpenAI image generation.',
    'Arduboy Webtools\n'+text('docs/CART.md').split('## Arduboy Webtools attribution').pop().trim(),
    ...notices.map(file=>file+'\n'+text(file).trim()),
    'Complete credit index for the Arduboy editions (data/credits.json)',
    text('data/credits.json').trim()
  ].join('\n\n')+'\n';
}

function readWebP(path) {
  const data=read('web/'+path);
  if(data.toString('ascii',0,4)!=='RIFF'||data.toString('ascii',8,12)!=='WEBP'||
      data.readUInt32LE(4)+8!==data.length)throw Error('Damaged WebP '+path);
  return data;
}

// Extended WebP advertises alpha in the feature flags. Lossless WebP stores
// the alpha bit after the two 14-bit dimensions. Browser tests inspect pixels.
function hasAlpha(data) {
  const format=data.toString('ascii',12,16);
  return (format==='VP8X' && !!(data[20]&16)) ||
         (format==='VP8L' && data[20]===0x2f && !!(data[24]&16));
}

// Load the shipped model with the same parser as the site. A valid glTF can
// still be unusable for the tour if a Blender export lost its skin or joints.
async function checkBiscuit() {
  const {GLTFLoader}=await import('../web/vendor/three.js');
  const raw=read('web/biscuit/Biscuit.glb');
  const {scene}=await new GLTFLoader().parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length),'');
  const coat=scene.getObjectByName('Coat');
  if(!coat?.isSkinnedMesh||!coat.geometry.hasAttribute('color'))throw Error('Missing Biscuit coat skin or vertex colors.');
  for(const name of ['Root','Hip','Loin','Back','Chest','Head','Hat','Jaw','PawL','PawR','FootL','FootR','Tail5']) {
    if(!coat.skeleton.getBoneByName(name))throw Error('Missing Biscuit joint '+name);
  }
  readWebP('biscuit/poster.webp');
  if(!read('web/biscuit/purr.mp3').length)throw Error('Empty purr recording.');
  const times=parse('web/biscuit/say/timing.json');
  const envelopes=parse('web/biscuit/say/mouths.json');
  const voices=new Set();
  for(const id of ['hi','pick','find','save','cook','pocket','pet','bye']) {
    const clip=read('web/biscuit/say/'+id+'.mp3');
    if(!clip.length||!Number.isFinite(times[id])||times[id]<=0)throw Error('Check Biscuit recording and timing for '+id);
    if(!/^[0-9]+$/.test(envelopes[id]||'')||Math.abs(envelopes[id].length-times[id]/40)>1)
      throw Error('Regenerate Biscuit lip movement for '+id+' with node tools/biscuit-mouth.mjs');
    const hash=digest(clip);
    if(voices.has(hash))throw Error('Duplicate Biscuit recording for '+id);
    voices.add(hash);
  }
  console.log('Verified Biscuit rig, fallback picture, purr and '+voices.size+' voice clips');
}

export async function kitchen({check=false}={}) {
  const featured=read('data/recipes.jsonl','utf8').split('\n',100).map(JSON.parse);
  if(featured.length!==100)throw Error('Need 100 featured recipes.');
  for(const item of featured)recipeText(item);
  const editions=await loadEditions(check);
  const list=rows=>'[\n'+rows.map(row=>'  '+JSON.stringify(row)).join(',\n')+'\n]';
  const catalog='// Generated by tools/kitchen.mjs from the ranked cookbook and release images.\n'+
    'export const featured='+list(featured)+';\nexport const editions='+list(editions)+';\n';
  for(const [file,value] of [['web/catalog.js',catalog],['web/credits.txt',makeCredits(featured)],['web/pantry.json',pantry()]]) {
    if(!check)write(file,value);
    else if(text(file)!==value)throw Error(file+' is stale. Run node tools/kitchen.mjs.');
  }
  const seen=new Set();
  function images(dir) {
    const paths=featured.map((_,i)=>dir+'/'+String(i+1).padStart(3,'0')+'.webp');
    const present=paths.filter(path=>existsSync('web/'+path));
    if(present.length!==paths.length) {
      const message='Missing '+(paths.length-present.length)+' images, starting at '+paths.find(p=>!present.includes(p))+'.';
      if(check)throw Error(message);
      console.warn(message);
    }
    if(check)for(const path of present) {
      const bytes=readWebP(path);
      if(dir==='thumbs'&&!hasAlpha(bytes))throw Error('Thumbnail needs a transparent background: '+path);
      const hash=digest(bytes);
      if(seen.has(hash))throw Error('Duplicate illustration '+path);
      seen.add(hash);
    }
    return present;
  }
  const dishes=images('dishes'),thumbs=images('thumbs');
  if(check) {
    console.log('Verified '+dishes.length+' dish illustrations, '+thumbs.length+' transparent thumbnails and recipe credits');
    await checkBiscuit();
  }
  return {editions,dishes,thumbs};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  await kitchen({check:process.argv.includes('--check')});
