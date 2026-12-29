import {unpackMovie,spec} from './reel.js';
import {font,cover,intro} from './art.js';
import {ascii} from './codec.js';

function wrap(text) {
  const lines=[];
  while(text.length>21) {
    let n=text.lastIndexOf(' ',21);
    if(n<=0) n=21;
    lines.push(text.slice(0,n));
    text=text.slice(n).trimStart();
  }
  return [...lines,text];
}

// Same 5x7 glyphs, cover and 21-column layout as the physical screen.
export function preview(canvas, guide) {
  const ctx=canvas.getContext('2d');
  let page=0, title='', lines=[], mode='read', deadline=0, left=300, tick=0;
  function text(x,row,s,ink='#fbfff0') {
    ctx.fillStyle=ink;
    for (const c of s) {
      const addr=(c.charCodeAt(0)-32)*5;
      for(let j=0;j<5;j++) for(let b=0;b<8;b++) if(font[addr+j]&(1<<b)) ctx.fillRect(x+j,row*8+b,1,1);
      x+=6;
    }
  }
  const black='#101412', white='#f8ffe9';
  function bar(row,s) {
    ctx.fillStyle=white;ctx.fillRect(0,row*8,128,8);
    text(1,row,s,black);
  }
  let reel, start=0, playing=false;
  const onTitle=()=>mode==='title' || !title && !lines.length && mode==='read';
  function play() {
    reel??=unpackMovie(intro);
    start=performance.now();
    playing=true;
    function step(){
      if(!playing)return;
      render();
      if(playing)requestAnimationFrame(step);
    }
    step();
  }
  function render() {
    ctx.fillStyle=black;ctx.fillRect(0,0,128,64);
    const seconds=deadline ? Math.max(0,Math.ceil((deadline-Date.now())/1000)) : left;
    const time=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
    if(!onTitle() || (deadline && !seconds))playing=false;
    if(deadline && !seconds) {
      bar(0,'KITCHEN TIMER');text(30,3,'Time is up!');text(24,6,'A / B Dismiss');
      guide.textContent='Timer finished';
    } else if(mode==='time') {
      bar(0,deadline?'COUNTING DOWN':'KITCHEN TIMER');
      ctx.save();ctx.scale(3,3);text(7,.65,time);ctx.restore();
      if(!deadline) text(4,5,'^v 1 min   <> 10 sec');
      text(1,7,deadline?'A Pause       B Back':'A Start       B Back');
      guide.textContent='A to start or pause · B to return';
    } else if(onTitle()) {
      const index=Math.floor((performance.now()-start)/40);
      if(index>=spec.frames)playing=false;
      const frame=playing?reel.subarray(index*spec.size,(index+1)*spec.size):cover;
      ctx.fillStyle=white;
      for(let i=0;i<frame.length;i++) for(let b=0;b<8;b++) if(frame[i]&(1<<b))
        ctx.fillRect(i%128,(i>>7)*8+b,1,1);
      guide.textContent=playing?'A to skip · B for title':'A to preview · B to play intro';
    } else if(!lines.length && !title) {
      bar(0,'MY RECIPES');text(4,2,'+ New recipe');text(2,7,'A Timer       B Back');
      guide.textContent='Type a recipe or press A for timer';
    } else {
      const head=title||'Untitled';
      const shift=head.length>21?Math.max(0,(tick%(head.length+5))-3):0;
      bar(0,(head+'    '+head).slice(shift,shift+Math.min(head.length,21)));
      lines.slice(page*6,page*6+6).forEach((line,i)=>text(1,i+1,line));
      bar(7,(page?'^':' ')+(page*6+6<lines.length?'v':' ')+' A Time '+(deadline?time:String(page+1).padStart(5,' '))+' B Up');
      guide.textContent='Page '+(page+1)+' / '+Math.max(1,Math.ceil(lines.length/6))+'   ·   A for timer';
    }
  }
  document.querySelectorAll('[data-key]').forEach(button=>button.onclick=()=>{
    const key=button.dataset.key;
    if(deadline && deadline<=Date.now()) {deadline=0;left=300;mode='read';}
    else if(mode==='time') {
      if(key==='B') mode='read';
      else if(key==='A') {
        if(deadline) {left=Math.max(1,Math.ceil((deadline-Date.now())/1000));deadline=0;}
        else if(left) deadline=Date.now()+left*1000;
      } else if(!deadline) left=Math.max(0,Math.min(5999,left+({U:60,D:-60,L:-10,R:10}[key])));
    } else if(onTitle() && key==='B') {
      if(!playing)return play();
      playing=false;
    } else if(key==='B') mode='title';
    else if(onTitle()) mode='blank';
    else if(key==='A') mode='time';
    else page=Math.max(0,Math.min(Math.ceil(lines.length/6)-1,page+('DR'.includes(key)?1:-1)));
    render();
  });
  setInterval(()=>{tick++;render();},350);
  return r=>{
    title=ascii(r.title);page=tick=0;
    if(mode!=='time') mode='read';
    lines=r.ingredients.length||r.steps.length ? ['- Ingredients -',...r.ingredients,'- Directions -',...r.steps,
      ...(r.source?['- Source -',r.source]:[])].flatMap(s=>wrap(ascii(s))) : [];
    render();
  };
}
