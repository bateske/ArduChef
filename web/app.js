import {inspectBook, inspectMovie, packBook, unpackBook, tiers, recipeText, ascii, MAX_SAVE} from './codec.js';
import {inspectCart, patchCart, readCart, writeCart} from './cart.js';
import {importRecipes} from './imports.js';
import {intro} from './art.js';
import {featured} from './catalog.js';
import {initTour} from './tour.js';
import {initSounds} from './sounds.js';
import {initDevices} from './devices.js';
import {fetchFirst,fetchSoon,openKitchen,stockUp} from './loading.js';
import {$,ui,icon,decorate,asset,tell,safe,on,modal,action,status,progress,download} from './ui.js';

decorate();
const play=initSounds();
let rows=[],selected=-1,dirty=false,cursor=0,image=null,live=false,backedUp=false;
let sessionOnly=false,restoring=true,current,rank=-1;
const pageSize=12;
const dishPath=(i,folder='dishes')=>folder+'/'+String(i+1).padStart(3,'0')+'.webp';
const dishURL=(i,folder)=>asset(dishPath(i,folder));
const same=(r,k)=>r.title===k.title && r.source===k.source &&
  r.ingredients.join('\n')===k.ingredients.join('\n') && r.steps.join('\n')===k.steps.join('\n');
const match=(r,q)=>!q||[r.title,...r.ingredients].some(v=>v.toLowerCase().includes(q));
const rankOf=r=>featured.findIndex(item=>same(item,r));
const random=()=>Math.floor(Math.random()*featured.length);
const linked=featured.findIndex(r=>location.hash==='#'+r.title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/-$/,''));
const initial=linked<0?random():linked;
const checks=new WeakMap();
const seen=[];
const main=document.querySelector('main');
function scrollToStart(){
  main.scrollTop=0;
  window.scrollTo(0,0);
}
function active(id){
  document.body.classList.toggle('discover',id==='discover');
  for(const item of ['discover','library']){
    if(item===id)$(item).setAttribute('aria-current','page');
    else $(item).removeAttribute('aria-current');
  }
}
function showBook(){
  $('recipe').hidden=$('more').hidden=true;
  $('book').hidden=false;active('library');list();scrollToStart();
}
function card(r,index,fn,compact=false){
  const el=document.createElement('button');
  el.className='card';el.dataset.sound='turn';
  const title=document.createElement('span');
  // Keep alternate names in the open recipe and accessible button name.
  title.textContent=compact?r.title.split(' (')[0]:r.title;
  if(title.textContent!==r.title)el.setAttribute('aria-label',r.title);
  const picture=document.createElement('div');
  if(index>=0){
    const img=new Image();img.loading='lazy';img.alt='';
    picture.className='meal';
    // The preview site can be used while new cutouts are still in progress.
    img.onerror=()=>{img.onerror=null;picture.className='';img.src=dishURL(index);};
    img.src=dishURL(index,'thumbs');
    picture.append(img);
  }else picture.innerHTML=icon('book');
  el.append(picture,title);
  el.onclick=fn;
  return el;
}
function pick(i,{remember=true,stay=false}={}){
  if(remember && rank>=0 && selected<0 && rank!==i){
    seen.push(rank);
    if(seen.length>100)seen.shift();
  }
  selected=-1;rank=i;current=featured[i];
  $('suggestions').replaceChildren(...[1,2,3,4].map(n=>{
    const j=(i+n)%featured.length;
    return card(featured[j],j,()=>pick(j),true);
  }));
  displayRecipe(stay);
  fetchSoon([1,-1].map(n=>dishPath((i+n+featured.length)%featured.length)));
}
function showMine(i){
  selected=i;current=rows[i];rank=rankOf(current);displayRecipe();
}
function displayRecipe(stay=false){
  $('book').hidden=true;$('recipe').hidden=false;
  $('more').hidden=selected>=0;
  active(selected>=0?'library':'discover');
  const img=$('hero');
  if(rank>=0) {
    img.src=dishURL(rank);img.alt='The little chef presenting '+current.title;
  } else {img.removeAttribute('src');img.alt='';}
  img.hidden=rank<0;$('handmade').hidden=rank>=0;
  $('picker').hidden=selected>=0;$('back').hidden=selected<0;
  $('origin').textContent=selected<0?'Chef’s pick':'My cookbook';
  const title=selected<0?current.title.split(' (')[0]:current.title;
  $('name').textContent=title;
  if(title!==current.title){
    const subtitle=document.createElement('small');
    subtitle.textContent=current.title.slice(title.length);
    $('name').append(subtitle);
  }
  $('name').className=title.length>31?'long':title.length>17?'medium':'';
  const totals=(element,n,unit)=>element.replaceChildren(element.firstChild,n+' '+unit+(n===1?'':'s'));
  totals($('total'),current.ingredients.length,'ingredient');
  totals($('stepsCount'),current.steps.length,'step');
  $('credit').textContent=current.source?'Recipe credit · '+current.source:'';
  const saved=selected<0 && rows.some(r=>same(current,r));
  $('add').innerHTML=selected>=0?icon('edit')+'Edit recipe':saved?icon('check')+'In my cookbook':icon('heart')+'Add to cookbook';
  $('add').classList.toggle('added',saved);
  renderLines(false);
  if(!stay)scrollToStart();
}
// Preserve ingredient amounts from the source, including fractional units.
function ingredientParts(line){
  const m=line.match(/^(\d+(?:[.\/-]\d+)?(?: \d+\/\d+)?(?:\s*(?:kg|mg|ml|tbsp|tsp|cups?|g|oz|lb|l|slices?|cloves?|cans?|sprigs?|pinches?|scoops?|bunch(?:es)?|sticks?|tablespoons?|teaspoons?))?\b|pinch)\s+(.+)$/i);
  return m && !m[2].startsWith('(')?[m[2].replace(/^of /,''),m[1]]:[line,''];
}
function renderLines(method){
  $('items').setAttribute('aria-pressed',!method);
  $('directions').setAttribute('aria-pressed',method);
  paper.setAttribute('aria-labelledby',method?'name directions':'name items');
  const data=method?current.steps:current.ingredients;
  const marked=checks.get(current)||new Set();
  checks.set(current,marked);
  $('lines').replaceChildren(...data.map((s,i)=>{
    const row=document.createElement('label');
    row.className='line'+(method?' step':'');
    const box=document.createElement('input');
    box.type='checkbox';
    const k=method?'s'+i:'i'+i;
    box.checked=marked.has(k);
    box.onchange=()=>box.checked?marked.add(k):marked.delete(k);
    const tick=document.createElement('span');tick.className='tick';
    tick.innerHTML=icon('check')+(method?'<span>'+(i+1)+'</span>':'');
    const label=document.createElement('span');
    const amount=document.createElement('b');
    const [what,qty]=method?[s,'']:ingredientParts(s);
    label.textContent=what;amount.textContent=qty;
    row.append(box,tick,label);
    if(qty)row.append(Object.assign(document.createElement('i'),{className:'dots'}),amount);
    return row;
  }));
  $('credit').hidden=!method;
  paper.scrollTop=0;
  updateScroll();
}
// On small screens the whole page scrolls. On desktop the ingredients
// share the height of the illustration, so make the rest easy to find.
const paper=document.querySelector('.paper');
function updateScroll(){
  const more=$('moreLines');
  more.hidden=paper.clientHeight===0||paper.scrollHeight<=paper.clientHeight+2;
  if(more.hidden)return;
  const end=paper.scrollTop+paper.clientHeight>=paper.scrollHeight-2;
  const label=end?'Back to top':$('items').getAttribute('aria-pressed')==='true'?'More ingredients':'More directions';
  if(more.textContent!==label)more.innerHTML=label+icon(end?'left':'right');
}
on('moreLines',()=>{
  const end=paper.scrollTop+paper.clientHeight>=paper.scrollHeight-2;
  paper.scrollTo({top:end?0:paper.scrollTop+paper.clientHeight*.85,
    behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
});
paper.addEventListener('scroll',updateScroll);
const observer=new ResizeObserver(updateScroll);
observer.observe(paper);observer.observe($('lines'));
on('items',()=>renderLines(false));on('directions',()=>renderLines(true));
// Keep the page anchored under the picker even in short, scrolling windows.
on('previous',()=>pick(seen.pop()??(rank+featured.length-1)%featured.length,{remember:false,stay:true}));
on('following',()=>pick((rank+1)%featured.length,{stay:true}));
on('shuffle',()=>pick((rank+1+Math.floor(Math.random()*(featured.length-1)))%featured.length,{stay:true}));
on('home',()=>pick(random()));on('library',showBook);
on('back',showBook);on('emptyDiscover',()=>pick(random()));
on('discover',()=>pick(selected<0 && rank>=0?rank:random()));
on('add',async()=>{
  if(selected>=0)return editRecipe(selected);
  const i=rows.findIndex(r=>same(r,current));
  if(i>=0)return showMine(i);
  if(image && !confirm('Add this recipe to the open FX cookbook?'))return;
  if(image)image.modified=true;
  rows.unshift(structuredClone(current));
  checks.set(rows[0],new Set(checks.get(current)));
  $('add').innerHTML=icon('check')+'In my cookbook';$('add').classList.add('added');
  await persist();
  if(!sessionOnly)tell('Saved to My cookbook');
});
function browse(){
  modal('Find a recipe','<label class="query"><i data-icon="search"></i><input type="search" id="query" placeholder="Search by recipe or ingredient" aria-label="Search recipes"></label><div id="matches"></div>');
  const search=()=>{
    const q=$('query').value.toLowerCase().trim();
    $('matches').replaceChildren();
    for(const [items,heading] of [[rows,'My cookbook'],[featured,'Discover']]){
      const block=document.createElement('div');
      block.className='matches';
      for(let i=0;i<items.length;i++)if(match(items[i],q)){
        block.append(card(items[i],items===rows?rankOf(items[i]):i,()=>{
          $('dialog').close();
          if(items===rows)showMine(i);else pick(i);
        }));
        if(items===rows && block.childElementCount>=8)break;
      }
      if(block.childElementCount){
        const h=document.createElement('h3');h.textContent=heading;
        $('matches').append(h,block);
      }
    }
    if(!$('matches').childElementCount)$('matches').textContent='No recipes found. Try a different ingredient.';
  };
  $('query').oninput=search;search();$('query').focus();
}
on('search',browse);on('browse',browse);
const listLines=value=>value.split(/\r?\n/).map(t=>t.trim()).filter(Boolean);
function draft() {
  return {title:$('title').value.trim(),ingredients:listLines($('ingredients').value),
    steps:listLines($('steps').value),source:$('source').value.trim()};
}
function changed() {
  const r=draft();
  const n=r.title||r.ingredients.length||r.steps.length ? [r.title,...r.ingredients,'',...r.steps].map(ascii).join('\n').length:0;
  $('size').value=n;$('size').classList.toggle('over',n>MAX_SAVE);
  $('bytes').textContent=n+' / '+MAX_SAVE+' B';
  $('fits').textContent=ascii(r.title).length>60?'Title exceeds 60 characters':n>MAX_SAVE?'FX cookbook only · Too long for a slot':'Fits on Classic and FX';
}
function leaveDraft(){return !dirty||confirm('Discard your changes?');}
window.onbeforeunload=e=>{if(dirty||ui.busy||pending||sessionOnly){e.preventDefault();e.returnValue=true;}};
let db, pending=0;
async function persist() {
  if(!db) {sessionOnly=!!rows.length;if(sessionOnly)tell('Only saved for this visit. Export a copy to keep it.',true);$('saved').textContent='Session only · Export to keep';return;}
  pending++;
  $('saved').textContent='Saving…';
  try {
    await new Promise((ok,no)=>{
      const tx=db.transaction('state','readwrite');
      tx.oncomplete=ok;tx.onabort=()=>no(tx.error);
      tx.objectStore('state').put({rows,image},'book');
    });
    sessionOnly=false;
    if(!dirty) $('saved').textContent='Saved in this browser';
  } catch(e) {
    sessionOnly=true;
    $('saved').textContent='Session only · Export to keep';
    tell('Local storage failed. Export a backup before leaving.',true);
  } finally {pending--;}
}
function list() {
  const q=$('filter').value.trim().toLowerCase();
  const hits=[];
  rows.forEach((r,i)=>{if(!q||r.title.toLowerCase().includes(q)||r.ingredients.some(v=>v.toLowerCase().includes(q))) hits.push(i);});
  if(cursor>=hits.length) cursor=0;
  $('count').textContent=rows.length.toLocaleString();
  $('empty').hidden=!!rows.length;
  $('list').replaceChildren();
  if(!hits.length&&rows.length) $('list').textContent='No matching recipes';
  for(const i of hits.slice(cursor,cursor+pageSize)) {
    $('list').append(card(rows[i],rankOf(rows[i]),()=>showMine(i)));
  }
  $('pager').hidden=hits.length<=pageSize;
  $('prev').disabled=!cursor;$('next').disabled=cursor+pageSize>=hits.length;
  $('range').textContent=(cursor+1)+'–'+Math.min(cursor+pageSize,hits.length)+' / '+hits.length;
  $('attachment').hidden=!image;
  $('binName').textContent=image?image.name+' · '+Math.floor((image.capacity-(image.movieBytes||0))/1024)+' KiB'+(image.movieBytes?' + intro':''):'';
}
let editing=-1;
function editRecipe(i){
  editing=i;
  const r=rows[i];
  $('title').value=r?.title||'';$('ingredients').value=r?.ingredients.join('\n')||'';
  $('steps').value=r?.steps.join('\n')||'';$('source').value=r?.source||'';
  $('mode').textContent=r?'Editing recipe':'New recipe';$('remove').hidden=!r;
  $('saved').textContent=db&&!sessionOnly?(r?'Saved in this browser':'Stored locally when saved'):'Session only · Export to keep';
  changed();$('editor').showModal();$('title').focus();
}
function chooseAbsolute(i){
  $('filter').value='';cursor=i<0?0:Math.floor(i/pageSize)*pageSize;showBook();
}
on('closeEditor',()=>{if(leaveDraft())$('editor').close();});
$('editor').oncancel=e=>{if(!leaveDraft())e.preventDefault();};
$('editor').onclose=()=>{
  dirty=false;
  if(!pending)$('saved').textContent=db&&!sessionOnly?'Saved in this browser':'Session only · Export to keep';
};
$('edit').oninput=()=>{dirty=true;$('saved').textContent='Unsaved changes';changed();};
$('filter').oninput=()=>{cursor=0;list();};
on('prev',()=>{cursor-=pageSize;list();});
on('next',()=>{cursor+=pageSize;list();});
on('new',()=>editRecipe(-1));
$('edit').onsubmit=safe(async e=>{
  e.preventDefault();
  const r=draft();
  if(!r.title||!r.ingredients.length||!r.steps.length)return $('title').focus();
  if(image)image.modified=true;
  if(editing<0){rows.unshift(r);editing=0;}else rows[editing]={...rows[editing],...r};
  dirty=false;$('editor').close();chooseAbsolute(editing);await persist();
});
on('remove',async()=>{
  if(editing<0||!confirm('Remove “'+rows[editing].title+'” from this cookbook?'))return;
  if(image)image.modified=true;
  rows.splice(editing,1);dirty=false;$('editor').close();chooseAbsolute(0);await persist();
});
on('detach',async()=>{
  if(!confirm('Keep these recipes in My cookbook and detach the FX file? Export any edits to the cartridge first. Your original file stays unchanged.'))return;
  image=null;live=backedUp=false;list();await persist();
});


$('dialog').oncancel=e=>{if(ui.busy)e.preventDefault();};
on('close',()=>$('dialog').close());
function openImage(bytes,name,fromDevice) {
  const isCart=new TextDecoder().decode(bytes.subarray(0,7))==='ARDUBOY';
  const data=isCart?inspectCart(bytes).data:bytes;
  const {capacity,saveBytes,movieBytes}=inspectBook(data);
  const recipes=unpackBook(data);
  if(rows.length&&!confirm('Replace the '+rows.length.toLocaleString()+' recipes in My cookbook with '+recipes.length.toLocaleString()+' from this FX book? To keep your current recipes, cancel and export a JSON copy first.'))return false;
  image={name,capacity,saveBytes,movieBytes,cart:isCart?bytes:null,raw:isCart?null:bytes,modified:false};
  live=fromDevice;backedUp=false;
  rows=recipes;chooseAbsolute(rows.length?0:-1);
  tell(name+' opened. Export an edited copy when ready.');return true;
}
async function importFiles(files) {
  if(!files.length||ui.busy||restoring||!leaveDraft())return;
  modal('Import','<p>Reading local files…</p>');ui.busy=true;$('close').disabled=true;
  try {
    if(files.some(f=>/\.bin$/i.test(f.name))) {
      if(files.length!==1||files[0].size>16777216) throw Error('Open a single ArduChef data or cart BIN up to 16 MiB.');
      openImage(new Uint8Array(await files[0].arrayBuffer()),files[0].name,false);
    } else {
      const warnings=[];
      const add=await importRecipes(files,{onProgress:n=>status(n.toLocaleString()+' recipes read'),onWarning:s=>warnings.push(s)});
      const first=rows.length;
      if(image)image.modified=true;
      rows=rows.concat(add);chooseAbsolute(first);
      tell('Added '+add.length.toLocaleString()+' recipes. '+warnings.join(' '));
    }
    $('dialog').close();await persist();
  } finally {ui.busy=false;$('close').disabled=false;}
}
const accept=$('files').accept;
function openFiles(bin=false) {
  $('files').accept=bin?'.bin':accept;$('files').multiple=!bin;$('files').value='';$('files').click();
}
// Both the first-use cards and Help draw from the same instructions.
const fileGuides={
  import:{
    title:'Bring in recipes',next:'Choose recipe files',icon:'import',
    body:`<p>Import adds recipes to <b>My cookbook</b> in this browser. Each recipe needs a title, ingredients and directions. You can also drop files onto the page.</p>
      <p>Choose JSON, JSON-LD, JSONL, NDJSON, CSV, TSV, SQLite, RecipeML (XML), Markdown, plain text or a saved HTML page with recipe JSON-LD.</p>
      <div class="recipe-sources">
        <h3>Looking for a collection?</h3>
        <p>Open a collection on GitHub, choose <b>Download raw file</b>, then come back and import the saved file.</p>
        <a target="_blank" rel="noopener noreferrer" href="https://github.com/farcrak/unitools-recipes/blob/main/unitools-recipes-v1.json">UniTools World Recipes · JSON</a>
        <a target="_blank" rel="noopener noreferrer" href="https://github.com/AdamBouhmad/open-recipe-archive/blob/main/collections/cucina-italiana/recipes.jsonl">Open Recipe Archive · Italy (JSONL)</a>
      </div>
      <p>For an Arduboy <b>.bin</b> file, use <b>Edit FX book</b>. Opening one replaces your cookbook after you confirm.</p>`
  },
  export:{
    title:'Keep a copy',next:'See export options',icon:'export',
    body:`<p>Export downloads a copy of all the recipes in <b>My cookbook</b>. Your saved recipes stay here.</p>
      <p><b>Choose JSON</b> for a backup. It keeps full names, directions and credits. Share the file with a friend or use <b>Import</b> on another device to add the recipes there.</p>
      <p><b>Choose a data BIN</b> to make a compact cookbook for an Arduboy FX. Pick the edition that fits. You’ll need the matching ArduChef program to use it.</p>
      <p>For a complete installation, go to <b>My Arduboy → Install ArduChef</b>.</p>`
  },
  openBin:{
    title:'Edit an FX book',next:'Choose a .bin file',icon:'chip',
    body:`<p><b>Edit FX book</b> opens a <b>.bin</b> file on your computer. It can be a saved ArduChef cookbook or a whole Arduboy FX cartridge backup with ArduChef on it.</p>
      <p>Opening the file replaces the recipes in <b>My cookbook</b> after you confirm. Export a JSON backup first to keep them.</p>
      <p>Edit the recipes here, then <b>Export</b> a new file. For a cartridge, choose <b>Download edited cart BIN</b> to keep the other games and saves. Your original file and Arduboy stay untouched.</p>
      <p><b>Detach file</b> keeps the recipes here and removes the link to the backup.</p>`
  }
};
const seenGuides=new Set();
function fileAction(id,proceed){
  const key='ArduChef.fileGuide.v1.'+id;
  try{if(localStorage.getItem(key)==='seen')seenGuides.add(id);}catch{/* Session only. */}
  on(id,()=>{
    if(seenGuides.has(id))return proceed();
    const {title,body,next,icon:name}=fileGuides[id];
    modal(title,body+'<button class="accent" id="fileContinue">'+icon(name)+next+'</button>');
    on('fileContinue',()=>{
      seenGuides.add(id);
      try{localStorage.setItem(key,'seen');}catch{/* Keep the session preference. */}
      // A file picker must open directly from the user's click.
      $('dialog').close();
      return proceed();
    });
  });
}
fileAction('import',()=>openFiles());
fileAction('openBin',()=>openFiles(true));
$('files').onchange=safe(()=>importFiles(Array.from($('files').files)));
window.ondragover=e=>{e.preventDefault();if(!$('dialog').open)document.body.classList.add('drag');};
window.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove('drag');};
window.ondrop=safe(async e=>{e.preventDefault();document.body.classList.remove('drag');if(!$('dialog').open)await importFiles(Array.from(e.dataTransfer.files));});

function packed(target,allowFit=false) {
  if(target===image) {
    const bytes=image.cart?inspectCart(image.cart).data:image.raw;
    if(image.modified===false) return {...inspectBook(bytes),bytes};
    // All three write paths use the original image as the source of the
    // intro. Never replace the animation to make a larger recipe list fit.
    const movie=inspectMovie(bytes);
    if(image.movieBytes && !movie) throw Error('The original intro is missing. Reopen your FX backup.');
    target={...target,movie};
  }
  let shortened=0,unsupported=0;
  const normalized=rows.map(r=>{
    let title=ascii(r.title);
    if(title.length>60) {shortened++;title=title.slice(0,57)+'...';}
    if([r.title,...r.ingredients,...r.steps,r.source||''].some(s=>(ascii(s).match(/\?/g)||[]).length>(s.match(/\?/g)||[]).length)) unsupported++;
    return {...r,title};
  });
  if((shortened||unsupported)&&!confirm(shortened+' long titles will be shortened. '+unsupported+' recipes contain unsupported characters that become “?”. Continue with the ASCII copy?'))return;
  const book=packBook(normalized,target,allowFit);
  if(!book.count && rows.length) throw Error('The first recipe exceeds this allocation.');
  if(book.count!==rows.length&&!confirm('Only the first '+book.count+' of '+rows.length+' recipes fit. Export that selection?'))return;
  return book;
}
function exportPanel() {
  modal('Export cookbook','<p id="scope"></p><button id="json" class="accent">Download JSON</button><hr>'+
    '<label for="target">FX edition<select id="target"></select></label>'+
    (image?'':'<label for="opening">Title screen<select id="opening"><option>Animated · 5 seconds</option><option>Still illustration</option></select></label>')+'<p id="capacity"></p>'+
    '<button id="bin">Download data BIN</button>'+
    (image?.cart?'<button id="patched">Download edited cart BIN</button><button id="backup">Download original cart</button>':'')+
    '<p>Device files use ASCII text. Keep JSON for full titles, credits and original spelling.</p>'+
    '<hr><button id="clear">Clear local cookbook</button>');
  $('scope').textContent=rows.length.toLocaleString()+' saved '+(rows.length===1?'recipe':'recipes')+'. Choose JSON to back up or share your cookbook.'+(dirty?' Unsaved form changes are excluded.':'');
  const targets=image?[image]:tiers;
  targets.forEach((t,i)=>$('target').add(new Option(t.label||t.name,i)));
  const target=()=>{
    const t=targets[+$('target').value];
    if(image || $('opening').selectedIndex===1)return t;
    return {...t,movie:intro,movieBytes:intro.length+16};
  };
  $('target').onchange=()=>{
    const {capacity,movieBytes=0}=target();
    const detail=image?(movieBytes?'The animated intro stays intact.':'This image contains no intro movie.'):
      (movieBytes?'Includes the FX intro. ':'Includes the still title. ')+'Use the matching ArduChef 1.1 sketch and save BIN.';
    $('capacity').textContent=(capacity-movieBytes).toLocaleString()+' bytes available for recipes. '+detail;
  };
  if(!image)$('opening').onchange=$('target').onchange;
  $('target').onchange();
  action('json',()=>{
    download('ArduChef.json',JSON.stringify(rows,null,2),'application/json');
    if(sessionOnly){sessionOnly=false;$('saved').textContent='Keep your JSON backup';}
  });
  for(const editCart of image?.cart?[false,true]:[false]) action(editCart?'patched':'bin',async()=>{
    status('Compressing cookbook…');await new Promise(ok=>setTimeout(ok,10));
    const book=packed(target(),!editCart);if(!book){status('Export cancelled.');return;}
    const bytes=editCart?await patchCart(image.cart,book.bytes):book.bytes;
    download(editCart?'ArduChef-edited-cart.bin':'ArduChef-'+(target().label?.replace(' ','')||'edited')+'-data.bin',bytes);
    status(book.count.toLocaleString()+' recipes · '+book.used.toLocaleString()+' recipe bytes'+(book.movieBytes?' · Animated intro':''));
  });
  if(image?.cart) action('backup',backup);
  action('clear',async()=>{
    if(!confirm('Remove all local recipes, unsaved edits and the attached image? Export a backup first.'))return;
    image=null;live=backedUp=false;rows=[];chooseAbsolute(-1);$('dialog').close();tell('');await persist();
  });
}
fileAction('export',exportPanel);
function backup() {
  download('ArduChef-backup.bin',image.cart);backedUp=true;
  status('Keep the full backup until you have verified the device.');
  if($('writeFX'))$('writeFX').hidden=false;
}
function cartTools(){
  modal('FX cartridge','<p>To change recipes on an existing cart, open the games menu on your Arduboy. We’ll read a backup before editing.</p>'+
    '<button id="readFX">Read FX cart</button>'+
    (live?'<button id="backup">Download full backup</button><button id="writeFX" class="dark" hidden>Write edited book to FX</button>':''));
  action('readFX',async()=>{
    if(!leaveDraft())return;
    const bytes=await readCart(progress);
    if(openImage(bytes,'Arduboy FX.bin',true)){await persist();cartTools();backup();}else status("Kept your existing cookbook.");
  });
  if(live) {
    $('writeFX').hidden=!backedUp;
    action('backup',backup);
    action('writeFX',async()=>{
      if(!backedUp||dirty)throw Error('Download a backup and save your changes first.');
      const book=packed(image);if(!book)return;
      modal('Confirm FX update','<p id="writeSummary"></p><p>Check that your full backup is saved. Leave the console on the FX bootloader menu. Do not unplug it while writing. A disconnect can damage neighboring games in the same block.</p><button class="accent" id="writeNow">Choose port and write</button>');
      $('writeSummary').textContent='Replace the ArduChef library with '+book.count.toLocaleString()+' recipes. Personal slots stay intact.';
      action('writeNow',async()=>{
        image.cart=await writeCart(image.cart,book.bytes,progress);
        image.modified=false;
        live=false;backedUp=false;await persist();cartTools();status('FX cart updated and verified.');
      });
    });
  }
}

on('help',()=>{
  modal('A few kitchen notes',`
    <button id="tourReplay" data-sound="breeze" data-icon="chef">Take a tour with Biscuit</button>
    <div class="kitchen-notes">
      <details><summary>Discover and cook</summary>
        <p>Start with one of 100 dishes. Tap the arrows beside <b>Surprise me</b> to flip through recipes, or search for an ingredient.</p>
        <p>On a big screen the picture and arrows stay put. Scroll inside <b>Ingredients</b> or <b>Directions</b> to see the rest. On a smaller screen, scroll down the page.</p>
        <p>Tap each item to check it off as you go. Keep this page open while you use the <b>Timer</b>.</p>
      </details>
      <details><summary>Save a favorite</summary>
        <p>Choose <b>Add to cookbook</b> to keep a dish, or write one with <b>My cookbook → New recipe</b>. Open a saved recipe to edit it.</p>
        <p>My cookbook stays in this browser. Export a JSON copy before clearing your browsing data or changing devices.</p>
      </details>
      <details><summary>Import recipes and find collections</summary>${fileGuides.import.body}
        <p>For a text file, put the recipe name first. Give <b>Ingredients</b> and <b>Directions</b> their own headings, with one item per line.</p>
      </details>
      <details><summary>Export a copy to keep or share</summary>${fileGuides.export.body}</details>
      <details><summary>Edit FX book</summary>${fileGuides.openBin.body}</details>
      <details><summary>Try an Arduboy</summary>
        <p>Open <b>My Arduboy</b> to try the little console here. Connect your own Arduboy to install ArduChef or share personal recipes with <b>USB sync</b>.</p>
      </details>
      <details><summary>Play with Biscuit</summary>
        <p>Tap the fish beside Search, then tap where you’d like Biscuit to run. Press Enter twice on the fish to drop a treat in the middle. Tap the fish again or press Escape to put a treat away.</p>
        <p>Right-click nearby to snap the glove’s fingers and catch his eye. Hold and stroke up to fluff his fur, then down to smooth it. Keep scratching to hear him purr.</p>
        <p>Choose <b>Play yarn</b> or tap the ball of yarn on a phone. Roll it gently, flick it for a higher bounce or tap for a little lob. Biscuit will keep batting it around. With reduced motion, tap to play one turn at a time.</p>
        <p>Tap the <b>paw</b> to play Find me. Catch Biscuit peeking around the edges three times. To finish either game, tap <b>Finish</b> or the <b>checkmark</b> on a phone.</p>
        <p>Choose <b>Replay tour</b> or tap the curved arrow to start the tour again. Tap the <b>fish</b> for another treat or <b>×</b> to send Biscuit home.</p>
      </details>
    </div>
    <p>Some recipes come from historical cookbooks or translations. Check quantities and cooking times. The pictures are illustrations, and serving suggestions may vary.</p>
    <a id="credits" download="ArduChef-credits.txt">Download recipe credits &amp; sources</a>`);
  $('credits').href=asset('credits.txt');
});

let deadline=0,left=300,beeps;
function clock(){
  const n=deadline?Math.max(0,Math.ceil((deadline-Date.now())/1000)):left;
  const display=String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
  if(deadline&&!n){
    deadline=0;left=300;
    $('alarm').hidden=false;
    document.title='Time’s up! · ArduChef';
    play?.('almond');
    let repeats=0;
    beeps=setInterval(()=>{play?.('almond');if(++repeats===6)clearInterval(beeps);},900);
    if($('dialog').open&&$('clockFace'))$('dialog').close();
    const top=document.querySelector('dialog[open]:last-of-type')||document.querySelector('dialog[open]');
    if(top)top.prepend($('alarm'));
  }
  $('timer').lastChild.nodeValue=deadline||left!==300?display:'Timer';
  if($('clockFace'))$('clockFace').textContent=display;
}
on('alarm',()=>{clearInterval(beeps);$('alarm').hidden=true;document.title='ArduChef · A pocket cookbook';});
for(const d of document.querySelectorAll('dialog'))d.addEventListener('close',()=>{if(d.contains($('alarm')))document.body.append($('alarm'));});
function timerPanel(){
  if(!$('alarm').hidden)$('alarm').click();
  modal('Kitchen timer','<div id="clockFace"></div><div class="actions"><button id="less">−1 min</button><button id="extra">+10 sec</button><button id="moreTime">+1 min</button></div><button id="startTimer" class="accent">'+(deadline?'Pause':'Start timer')+'</button><button id="resetTime">Reset</button><p>Keep this page open as you cook.</p>');
  clock();
  for(const [id,amount] of [['less',-60],['extra',10],['moreTime',60]]){
    $(id).disabled=!!deadline;
    on(id,()=>{left=Math.min(5999,Math.max(0,left+amount));clock();});
  }
  on('resetTime',()=>{left=300;deadline=0;timerPanel();});
  on('startTimer',()=>{
    if(deadline){left=Math.max(0,Math.ceil((deadline-Date.now())/1000));deadline=0;timerPanel();}
    else if(left>0){deadline=Date.now()+left*1000;clock();$('dialog').close();}
    else status('Choose a time to start.');
  });
}
setInterval(clock,500);
on('timer',timerPanel);

const devices=initDevices({
  cartTools,
  recipe:()=>$('book').hidden?current:null,
  recipes:()=>rows,
  async saveRead(r){
    if(image && !confirm('Add this recipe to the open FX cookbook?'))return;
    if(image)image.modified=true;
    rows.unshift(r);chooseAbsolute(0);await persist();
    return true;
  }
});
async function restore() {
  try {
    db=await new Promise((ok,no)=>{
      const req=indexedDB.open('ArduChef',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('state');
      req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error);
    });
    const saved=await new Promise((ok,no)=>{
      const req=db.transaction('state').objectStore('state').get('book');
      req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error);
    });
    if(saved) {
      rows=saved.rows;image=saved.image;
      // Existing browser workspaces predate the optional intro metadata.
      if(image && image.movieBytes===undefined)
        image.movieBytes=inspectBook(image.cart?inspectCart(image.cart).data:image.raw).movieBytes;
    }
  } catch {db=null;}
  $('saved').textContent=db?'Saved in this browser':'Session only · Export to keep';
  pick(initial);
}
document.body.inert=true;
const tour=initTour(play,()=>{if($('recipe').hidden||selected>=0)pick(initial);});
fetchFirst([dishPath(initial),...[1,2,3,4].map(n=>dishPath((initial+n)%featured.length,'thumbs'))])
  .then(restore).finally(async()=>{
    restoring=false;
    await openKitchen([
      ()=>Promise.all(['620 20px Fredoka','650 17px Nunito'].map(font=>document.fonts.load(font))),
      ()=>Promise.all([...document.images].filter(img=>img.src).map(img=>{img.loading='eager';return img.decode().catch(()=>{});})),
      play.warm,tour.warm
    ]);
    document.body.inert=false;
    tour.greet();
    await stockUp();
    devices.warm().catch(()=>{});
  });
