import {THREE} from './vendor/three.js';
import {makeGlove} from './glove.js';

// Retain the native caret for writing. The invisible checkbox over each
// painted tick is part of the same glove target as the rest of its label.
const editable='input:not([type="checkbox"],[type="radio"]),textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]';
const hot='button,a[href],summary,label,input[type="checkbox"],input[type="radio"],[role="button"],[role="tab"],[data-key]';
const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
const random=(min,max)=>min+Math.random()*(max-min);

// Read only the one local illustration pixel under the pointer. CSS surfaces
// use their own solid paint or their gradient stops, including pressed states.
function dyeAt(target,x,y) {
  if(target instanceof HTMLImageElement && target.complete&&target.naturalWidth){
    const r=target.getBoundingClientRect(),w=target.naturalWidth,h=target.naturalHeight;
    const fit=getComputedStyle(target).objectFit;
    const scale=fit==='cover'?Math.max(r.width/w,r.height/h):Math.min(r.width/w,r.height/h);
    const u=(x-r.left-r.width/2)/scale+w/2,v=(y-r.top-r.height/2)/scale+h/2;
    if(u>=0&&u<w&&v>=0&&v<h){
      try{
        const square=document.createElement('canvas');
        square.width=square.height=1;
        const sample=square.getContext('2d');
        sample.drawImage(target,Math.floor(u),Math.floor(v),1,1,0,0,1,1);
        const [r,g,b,a]=sample.getImageData(0,0,1,1).data;
        if(a>112)return 'rgb('+r+','+g+','+b+')';
      }catch{/* A restricted image still has a CSS surface. */}
    }
  }
  if(target.closest('#biscuitHit'))return '#ffb973';
  for(let node=target;node;node=node.parentElement){
    const style=getComputedStyle(node);
    const stops=(style.backgroundImage.match(/rgb\([^)]+\)/g)||[]);
    if(stops.length) {
      const r=node.getBoundingClientRect();
      const t=clamp((y-r.top)/Math.max(1,r.height),0,1);
      const k=t*(stops.length-1),i=Math.floor(k);
      const a=stops[i].match(/\d+/g),b=stops[Math.ceil(k)].match(/\d+/g);
      return 'rgb('+a.map((v,j)=>Math.round(+v+(b[j]-v)*(k-i))).join(',')+')';
    }
    if(style.backgroundColor!=='rgba(0, 0, 0, 0)'&&style.backgroundColor!=='transparent')return style.backgroundColor;
    if(node.matches(hot+',h1,h2,h3'))return style.color;
  }
  return '#ffd691';
}

function splash(layer,target,x,y){
  const dye=dyeAt(target,x,y);
  const count=1+Math.floor(Math.random()*3);
  const rim=target.closest('button,summary,.line')?.getBoundingClientRect();
  // Start just inside a button's lip so jam of the same color shows up
  // against the paper beyond it. Keep large pictures anchored to the tap.
  const lip=rim&&rim.height<92&&rim.top>25?clamp(y-rim.top-5,0,28):0;
  const centre=x<40?1:x>innerWidth-40?-1:random(-.56,.09);
  for(let i=0;i<count;i++){
    const angle=centre+(i-(count-1)/2)*.65+random(-.13,.13)+(y<30?Math.PI:0);
    const distance=random(21,33),dx=Math.sin(angle)*distance,dy=-Math.cos(angle)*distance;
    const drop=document.createElementNS('http://www.w3.org/2000/svg','svg');
    drop.classList.add('jamDrop');
    drop.setAttribute('viewBox','0 0 12 21');
    drop.style.cssText='color:'+dye+';left:'+x+'px;top:'+(y-lip)+'px;width:'+random(7.5,11.5)+'px';
    drop.innerHTML='<path fill="currentColor" stroke="#88351345" d="M6 20C5 15 1 12 1 7a5 5 0 0 1 10-1c1 5-3 9-5 14Z"/><path stroke="#fff" stroke-linecap="round" stroke-width="1.6" fill="none" d="M3.3 7Q3.1 4.8 5 4"/>';
    layer.append(drop);
    const key=(at,lift,sx,sy,opacity)=>({
      transform:'translate(-50%,-50%) translate('+dx*at+'px,'+(dy*at+lift)+'px) rotate('+angle+'rad) scale('+sx+','+sy+')',opacity
    });
    const anim=drop.animate([key(.08,0,1.2,.15,0),key(.44,-2,.9,1.15,1),
      key(.83,-2,.87,.93,1),key(1,0,.84,.56,.92),key(1.14,8,.46,.23,0)],
      {duration:random(415,520),easing:'ease-out'});
    anim.onfinish=anim.oncancel=()=>drop.remove();
  }
}

// The fingertip follows the native hot spot exactly. Only the wrist has
// inertia. A small independent canvas keeps this usable while Biscuit is away.
export function initPointer(look,play){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const fine=matchMedia('(any-hover:hover) and (any-pointer:fine)');
  const contrast=matchMedia('(forced-colors: active)');
  const layer=document.createElement('div');
  layer.id='gloveLayer';layer.setAttribute('aria-hidden','true');
  layer.innerHTML='<canvas id="gloveCanvas" hidden></canvas><i id="snapMarks" hidden></i>';
  const canvas=layer.firstElementChild,marks=layer.lastElementChild;
  document.body.append(layer);
  let blocked=false,hand,renderer,scene,camera,pivot,frame=0,previous=0;
  let x=0,y=0,lastMove=0,lean=0,vy=0,omega=0,angle=0,down=false,show=false;
  let hover=0,press=0,pet=0,carry=0,started=-Infinity,lastDown=-Infinity;
  let target=null,button=null,snapTimer=0,finger=null;
  const allowed=()=>fine.matches&&!reduced.matches&&!contrast.matches&&!blocked;
  function front(){
    if(!layer.showPopover)return;
    if(layer.matches(':popover-open'))layer.hidePopover();
    layer.popover='manual';layer.showPopover();
  }
  function dismiss(){
    show=down=false;target=button=null;lastMove=0;omega=angle=0;
    canvas.hidden=marks.hidden=true;
    document.body.classList.remove('gloved');
    layer.removeAttribute('data-snap');started=-Infinity;
    clearTimeout(snapTimer);cancelAnimationFrame(frame);frame=0;
  }
  function disable(){blocked=true;dismiss();}
  canvas.addEventListener('webglcontextlost',disable);
  function setup(){
    if(renderer||!allowed())return;
    try {
      const context=canvas.getContext('webgl2',{alpha:true,antialias:true});
      if(!context)return disable();
      renderer=new THREE.WebGLRenderer({canvas,context,alpha:true,antialias:true});
      renderer.setPixelRatio(clamp(devicePixelRatio,1.5,2.5));
      renderer.setSize(156,156,false);
      scene=new THREE.Scene();camera=new THREE.OrthographicCamera(-78,78,78,-78,.1,500);
      camera.position.z=240;
      hand=makeGlove();pivot=new THREE.Group();scene.add(pivot);pivot.add(hand.object);
      pivot.scale.setScalar(41);renderer.render(scene,camera);
      front();
    }catch{disable();}
  }
  function request(){if(show&&!frame)frame=requestAnimationFrame(draw);}
  function draw(ms){
    frame=0;
    if(!show)return;
    const dt=clamp((ms-previous)/1000,.001,.05);
    previous=ms;
    const ease=1-Math.exp(-dt*19),snapping=ms-started;
    const snap=snapping>=0&&snapping<1100?snapping/1100:-1;
    const holding=document.body.classList.contains('feeding');
    const rubbing=target?.id==='biscuitHit'&&down;
    const touching=down||ms-lastDown<97;
    const goal=button?.isConnected?1:0;
    hover+=(goal-hover)*ease;
    press+=(Number(touching)-press)*(1-Math.exp(-dt*34));
    pet+=(Number(rubbing)-pet)*ease;
    carry+=(Number(holding)-carry)*ease;
    // Point a little into controls and let the cuff trail a change of course.
    let aim=0;
    if(goal){
      const r=button.getBoundingClientRect();
      aim=clamp((x-r.left-r.width*.5)*.005,-.25,.25);
    }
    omega+=(aim-angle)*dt*134;
    omega*=Math.exp(-dt*16);
    angle=clamp(angle+omega*dt,-.46,.46);
    lean*=Math.exp(-dt*10);vy*=Math.exp(-dt*8);
    pivot.rotation.set(vy*.17,lean*.18,angle);
    pivot.scale.setScalar(40+hover*5+pet*16+carry*4-press*3+(snap>=0?17*Math.sin(Math.PI*snap)**.65:0));
    hand.pose({t:ms/1000,press,pet,snap,lean,carry,hover});
    try{renderer.render(scene,camera);}catch{disable();return;}
    if(canvas.hidden){
      canvas.hidden=false;
      document.body.classList.add('gloved');
    }
    if(ms-lastMove<680||snap>=0||pet>.01||Math.abs(aim-angle)>.005||Math.abs(Number(holding)-carry)>.005)request();
  }
  function track(e){
    const node=e.target;
    if(e.pointerType==='touch'||!allowed()||node.closest?.(editable)||node.isContentEditable||
       !node.closest||(!layer.showPopover&&document.querySelector('dialog[open]'))){
      if(show)dismiss();return;
    }
    setup();
    if(!renderer||blocked)return;
    const now=performance.now(),dx=e.clientX-x,dy=e.clientY-y;
    if(show){
      omega=clamp(omega-dx*.062+dy*.022,-8,8);
      lean=clamp(lean-dx*.016,-1,1);vy=clamp(vy+dy*.018,-1,1);
    }
    x=e.clientX;y=e.clientY;
    target=node;button=node.closest(hot);
    lastMove=now;show=true;
    canvas.style.transform='translate3d('+(x-78)+'px,'+(y-78)+'px,0)';
    request();
  }
  const nativeMenu=e=>!allowed()||e.shiftKey||e.button!==2||e.pointerType==='touch'||
    e.target.isContentEditable||e.target.closest(editable+',a[href]')||window.getSelection()?.isCollapsed===false;
  function beckon(){
    if(!show)return;
    started=performance.now();
    const stamp=started,sx=x,sy=y;
    clearTimeout(snapTimer);layer.dataset.snap='true';request();
    setTimeout(()=>{
      if(stamp!==started||!show)return;
      play('almond');
      look(sx,sy);
      marks.style.left=sx+'px';marks.style.top=sy+'px';marks.hidden=false;
      marks.animate([{opacity:0,transform:'scale(.26)'},{opacity:1,transform:'scale(1)'},{opacity:0,transform:'scale(1.22)'}],{duration:310,fill:'forwards'});
    },255);
    snapTimer=setTimeout(()=>{
      layer.removeAttribute('data-snap');marks.hidden=true;lastMove=performance.now();request();
    },1100);
  }
  document.addEventListener('pointermove',track,{capture:true,passive:true});
  document.addEventListener('pointerover',track,{capture:true,passive:true});
  document.addEventListener('pointerdown',e=>{
    track(e);
    if(!e.isPrimary||e.button!==0)return;
    if(show){down=true;lastDown=performance.now();request();}
    if(reduced.matches||contrast.matches||e.target.closest(editable)||e.target.isContentEditable||
       document.body.classList.contains('feeding'))return;
    if(e.pointerType==='touch')finger={x:e.clientX,y:e.clientY,id:e.pointerId};
    else splash(layer,e.target,e.clientX,e.clientY);
  },true);
  window.addEventListener('pointerup',e=>{
    if(e.button!==0)return;
    if(finger?.id===e.pointerId){
      if(Math.hypot(e.clientX-finger.x,e.clientY-finger.y)<10)splash(layer,e.target,e.clientX,e.clientY);
      finger=null;
    }
    down=false;lastMove=performance.now();request();
  },true);
  document.addEventListener('contextmenu',e=>{
    if(nativeMenu(e))return;
    track(e);
    if(!show)return;
    e.preventDefault();beckon();
  },true);
  document.documentElement.addEventListener('pointerleave',dismiss);
  window.addEventListener('blur',dismiss);
  window.addEventListener('pointercancel',()=>{finger=null;dismiss();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)dismiss();});
  for(const query of [fine,reduced,contrast])query.addEventListener('change',dismiss);
  // A manual popover can paint above a native dialog without taking focus.
  const dialogs=new MutationObserver(()=>{
    if(renderer&&document.querySelector('dialog[open]'))front();
  });
  for(const dialog of document.querySelectorAll('dialog'))dialogs.observe(dialog,{attributes:true,attributeFilter:['open']});
  // The loading screen draws the first glove, ready for the first movement.
  return setup;
}
