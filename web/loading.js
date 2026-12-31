// Get the first page and Biscuit ready behind a loading screen, then stock the
// rest of the kitchen in the background while someone is cooking.
//
// pantry.json lists each picture, sound and model with its size and a hash of
// its contents. Files are kept in Cache Storage under that hash and handed to
// the page as blobs through the same chefFiles table as the offline edition.
// A return visit reads everything from this computer, and a changed file gets
// a new name, so an old copy can never outlive an update.
import {$,breathe} from './ui.js';

const packed=!!globalThis.chefFiles;
const shelf=globalThis.chefFiles??={};
const LANES=4;
const saver=!!globalThis.navigator?.connection?.saveData;
const sleep=ms=>new Promise(ok=>setTimeout(ok,ms));

const screen=$('loading'),still=matchMedia('(prefers-reduced-motion: reduce)');
const queue=[],jobs=new Map();
let total=0,got=0,warmed=0,shown=.02,opening=false,filled,last=0;
const full=new Promise(ok=>{filled=ok;});

function goal(){
  if(opening)return 1;
  return .02+(packed?0:.86*(total?got/total:0))+(packed?.96:.10)*warmed;
}
function paint(now){
  // Ease towards the real progress. Even a fully stocked visit gets one
  // quick, smooth sweep, and the bar never runs backwards.
  const dt=Math.min(.05,(now-last)/1000||0);last=now;
  const left=goal()-shown;
  if(left>0)shown+=Math.min(left,dt*Math.min(1.7,.12+left*7));
  const length=shown*100;
  for(const [bean,inset] of [['beanEdge',0],['beanBody',0],['beanShine',1.6]]){
    const el=$(bean);
    el.style.strokeDasharray=Math.max(.01,length-inset*2)+' 200';
    el.style.strokeDashoffset=-inset;
  }
  screen.setAttribute('aria-valuenow',Math.round(length));
  if(shown>=.999)filled();
  else requestAnimationFrame(paint);
}
requestAnimationFrame(paint);

const cupboard=packed?null:globalThis.caches?.open('ArduChef.pantry').catch(()=>null);
async function shelve([path,bytes,hash]){
  // The hash in the address also skips a stale copy in any cache between
  // here and the server just after an update.
  const key=path+'?v='+hash,store=await cupboard;
  const kept=await store?.match(key).catch(()=>null);
  if(kept){
    const blob=await kept.blob();
    if(blob.size===bytes){shelf[path]=URL.createObjectURL(blob);got+=bytes;return;}
  }
  let counted=0;
  for(let attempt=0;attempt<2;attempt++)try{
    // Once the page is open, give way to anything the cook asks for.
    const response=await fetch(key,{priority:opening?'low':'auto'});
    if(!response.ok)throw Error(path);
    const parts=[],reader=response.body.getReader();
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      parts.push(value);
      const n=Math.min(value.length,bytes-counted);
      counted+=n;got+=n;
    }
    const blob=new Blob(parts,{type:response.headers.get('content-type')||''});
    shelf[path]=URL.createObjectURL(blob);
    // Keep only a complete copy of the exact file in the list.
    if(blob.size===bytes)store?.put(key,new Response(blob)).catch(()=>{});
    break;
  }catch{
    // A missing file still loads from its own address when it is needed.
    got-=counted;counted=0;
  }
  got+=bytes-counted;
}
function begin(item){
  if(!jobs.has(item[0]))jobs.set(item[0],shelve(item).catch(()=>{}));
  return jobs.get(item[0]);
}
async function lane(){
  while(queue.length)await begin(queue.shift());
}
const list=(async()=>{
  if(packed)return [];
  try{
    const response=await fetch('pantry.json',{cache:'no-cache'});
    return response.ok?await response.json():[];
  }catch{return [];}
})();
// Biscuit runs in soon after opening, so he and the sounds come first. The
// emulator and the other pictures are not on the first page and can follow.
const upfront=([path])=>/^(biscuit|sounds)\//.test(path);
function need(items){
  return Promise.all(items.map(item=>{
    if(!jobs.has(item[0]))total+=item[1];
    return begin(item);
  }));
}
const essentials=list.then(items=>need(items.filter(upfront)));
async function tidy(items){
  const store=await cupboard;
  if(!store||!items.length)return;
  const current=new Set(items.map(([path,,hash])=>new URL(path+'?v='+hash,location.href).href));
  try{for(const old of await store.keys())if(!current.has(old.url))await store.delete(old);}catch{/* Storage closed. */}
}

// Bring particular files forward and give them a fair chance to arrive.
export async function fetchFirst(paths){
  const items=await list;
  await Promise.race([sleep(5000),need(items.filter(([path])=>paths.includes(path)))]);
}

// Run each warm-up in turn once its files are here, then open the doors.
export async function openKitchen(steps){
  await Promise.race([essentials,sleep(20000)]);
  for(const step of steps){
    try{await Promise.race([step(),sleep(4000)]);}catch{/* It can still load later. */}
    warmed+=1/steps.length;
    await breathe();
  }
  opening=true;
  // Background tabs do not paint, so do not wait on the bar for long.
  await Promise.race([full,sleep(1500)]);
  screen.setAttribute('aria-valuenow',100);
  if(!still.matches)await sleep(160);
  screen.classList.add('open');
  setTimeout(()=>screen.remove(),still.matches?0:700);
}

// Fetch everything else a few files at a time, in the order of the list.
// With data saving on, pictures wait until a recipe shows them.
export async function stockUp(){
  const items=await list;
  queue.push(...items.filter(([path])=>!saver||!/^(dishes|thumbs)\//.test(path)));
  fetchSoon(soon);
  await Promise.all(Array.from({length:LANES},lane));
  tidy(items);
}
// The arrows lead to these next, so move them to the front of the line.
let soon=[];
export function fetchSoon(paths){
  soon=paths;
  const next=queue.filter(([path])=>paths.includes(path));
  if(next.length)queue.unshift(...next.map(item=>queue.splice(queue.indexOf(item),1)[0]));
}
