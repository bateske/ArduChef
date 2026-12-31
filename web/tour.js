import {$,icon,asset} from './ui.js';
import {createKitten} from './kitten.js';
import {initPointer} from './pointer.js';
import {Yarn} from './yarn.js';
import {Gait,planRun,follow,TALL} from './gait.js';

const lessons=[
  ['hi',null,'A little kitchen tour?',
    'Meet Biscuit, your little sous-chef. He’ll show you how to find a recipe, keep it, and take it along.',
    'Oh! Hi! I’m Biscuit. Welcome to ArduChef!'],
  ['pick','shuffle','What sounds good?',
    'Tap Surprise me for a fresh idea. Use the arrows beside it to peek at another dish or go back.',
    'Surprise me! Ooh, I hope it’s pancakes!'],
  ['find','search','Start with what you have',
    'Tap the magnifying glass and type an ingredient or the name of a dish. Pick a recipe to open it.',
    'Got a banana? Let’s see what we can make!'],
  ['save','add','Keep a favorite',
    'Tap Add to cookbook. You’ll find it in My cookbook on this browser, along with your own recipes.',
    'Into the cookbook it goes. For keeps!'],
  ['cook','timer','One step at a time',
    'Check off ingredients as you go, then follow Directions. Set the Timer and keep this page open while it ticks.',
    'You stir. I’ll keep an eye on the timer!'],
  ['pocket','device','Take it with you',
    'Open My Arduboy to try the pocket cookbook right here. You can also connect your own Arduboy to share recipes.',
    'Look, a tiny kitchen! I fit in there, too!'],
  ['pet',null,'One last thing…',
    'Stroke up to fluff his fur, then down to smooth it. Hear him purr? Later, tap the fish by Search and drop a treat to call him back.',
    'A little scratch behind the ears? Pretty please?'],
  ['bye',null,'See you in the kitchen!',
    'For another tour, tap the curved arrow in Biscuit’s tray or open Help & recipe credits.',
    'Happy cooking! Drop me a treat and I’ll come running. Bye!']
];
const fish=`<svg viewBox="0 0 44 44" aria-hidden="true"><g transform="rotate(-23 22 22)">
<path d="M4 22Q17 4 31 18L39 13Q42 22 39 31L31 26Q16 40 4 22Z" fill="#eda448" stroke="#ae471e" stroke-width="2.3" stroke-linejoin="round"/>
<path d="M8 21Q17 11 27 18" fill="none" stroke="#ffdf91" stroke-linecap="round" stroke-width="3"/>
<path d="M19 16Q25 22 19 28" fill="none" stroke="#ce6220" stroke-width="2"/>
<circle cx="14" cy="21" r="2.15" fill="#713116"/></g></svg>`;
const key='ArduChef.tour.v1',voiceKey='ArduChef.voice';
const read=k=>{try{return localStorage.getItem(k);}catch{return null;}};
function remember(k,v){try{localStorage.setItem(k,v);}catch{/* Private browsing. */}}
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const mix=(a,b,t)=>a+(b-a)*t;
// The kitchen floor tips away from the cook, the same way it does in yarn.js.
// A step up the screen covers more ground than it looks.
const tilt=.6;
const pos=(el,x,y)=>{el.style.left=Math.round(x)+'px';el.style.top=Math.round(y)+'px';};
function rect(el,x,y,w,h){
  pos(el,x,y);el.style.width=w+'px';el.style.height=h+'px';
}

// The red buttons stand on a solid lip painted below their box. Count it as
// part of the button, so a highlight sits evenly around what people see.
function lip(el){
  const edge=getComputedStyle(el).boxShadow.match(/\) 0px (\d+)px 0px 0px(?! inset)/);
  return edge?Number(edge[1]):0;
}

export function initTour(play,discover) {
  $('sound').insertAdjacentHTML('beforebegin',`<button id="treat" class="circle" hidden aria-label="Give Biscuit a treat" title="Give Biscuit a treat" aria-pressed="false" data-sound="almond">${fish}</button>`);
  document.body.insertAdjacentHTML('beforeend',`
    <aside id="biscuit" aria-label="Biscuit, your kitchen guide">
      <div id="tourGlow" hidden></div>
      <div id="tourRing" hidden></div>
      <section id="tourCard" role="dialog" aria-labelledby="tourTitle" aria-describedby="tourCopy" hidden>
        <div class="tourTools">
          <button class="link" id="tourMute" title="Biscuit’s voice" aria-label="Biscuit’s voice"></button>
          <span id="crumbs"></span>
          <button class="link" id="tourSkip">Skip</button>
        </div>
        <div aria-live="polite" aria-atomic="true"><h2 id="tourTitle"></h2><p id="tourCopy"></p></div>
        <div id="tourActions">
          <button id="tourBack" class="circle" aria-label="Previous tip" data-sound="turn">${icon('left')}</button>
          <button id="tourNext" class="accent" data-sound="turn"></button>
        </div>
      </section>
      <div id="pawShadow" hidden></div>
      <div id="yarnShadow" hidden></div>
      <div id="sugarStars" hidden aria-hidden="true"><i></i><i></i><i></i><i></i></div>
      <img id="biscuitPoster" alt="" hidden>
      <canvas id="biscuitCanvas" aria-hidden="true" hidden></canvas>
      <button id="biscuitHit" hidden aria-label="Pet Biscuit" title="Scratch behind my ears" data-sound="breeze"></button>
      <div id="purr" aria-hidden="true"></div>
      <button id="tourRepeat" title="Hear Biscuit" hidden><span id="tourLine"></span>${icon('volume')}</button>
      <div id="toys" role="group" aria-label="Play with Biscuit" inert>
        <button id="moreTreat" aria-label="Give another treat" title="Give another treat" aria-pressed="false" data-sound="almond">${fish}</button>
        <button id="yarn" data-sound="turn" aria-pressed="false"><i class="wool"></i> <span>Play yarn</span></button>
        <button id="seek" data-sound="breeze" aria-pressed="false"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16q6-12 12 0c5 8-5 4-6 4s-11 4-6-4" fill="currentColor"/><circle cx="3" cy="10" r="1.5"/><circle cx="9" cy="5" r="2"/><circle cx="15" cy="5" r="2"/><circle cx="21" cy="10" r="1.5"/></svg> <span>Find me</span></button>
        <button id="trayReplay" aria-label="Replay tour with Biscuit" title="Replay tour with Biscuit" data-sound="turn">${icon('reset')}<span><span>Replay </span>tour</span></button>
        <button id="sendHome" aria-label="Send Biscuit home" title="Send Biscuit home" data-sound="breeze">${icon('x')}</button>
      </div>
      <button id="woolBall" hidden aria-label="Toss the yarn" data-sound="almond"><i class="wool"></i></button>
      <div id="snack" hidden>${fish}</div>
      <div id="gameHint" role="status" hidden></div>
    </aside>`);
  const host=$('biscuit'),card=$('tourCard'),bubble=$('tourRepeat'),hit=$('biscuitHit'),
    ring=$('tourRing'),canvas=$('biscuitCanvas'),poster=$('biscuitPoster'),shadow=$('pawShadow'),
    treat=$('treat'),moreTreat=$('moreTreat'),snack=$('snack'),ball=$('woolBall'),hint=$('gameHint'),toys=$('toys');
  const ballShadow=$('yarnShadow');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const brush=[];
  let lastPoint=null,lastStroke=0,pressure=0;
  canvas.dataset.groom='rest';
  function stopPetting(){
    if(grab!==null&&hit.hasPointerCapture(grab))hit.releasePointerCapture(grab);
    grab=lastPoint=null;brush.length=0;lastStroke=0;pressure=0;
    canvas.dataset.groom='rest';
    play.purr(0);
  }
  const audio=new Audio();
  audio.volume=.76;
  let muted=read(voiceKey)==='off',index=0,stage='away',since=0,lastTouch=0,goodbye=0;
  let loaded=false,draw,visible=false,frame=0,previous=0,started=0,layoutPending=false;
  let x=0,y=0,size=0,move=null,eyeX=0,eyeY=0,tx=0,ty=0,point=0;
  let stroke=0,petUntil=0,wakes=0,zoom=0,nap=0,grab=null,hunger=0,game=null;
  let swat=0,lift=0,targetPoint=0,armedFrom='away';
  const gait=new Gait(-.182);
  // Every mood fades in and out. Nothing he does switches on in one frame.
  let moods={};
  const mood=(name,to,rate,dt)=>follow(moods[name]??={x:0,v:0},to,rate,dt);
  let found=0,nextPeek=0,peekSide=0;
  let greeting=0,visiting=false,ready=false,coat;
  const W=()=>host.clientWidth,H=()=>host.clientHeight;
  // offsetTop follows the footer and safe area, ignoring the sliding transform.
  const bottom=()=>toys.offsetTop-10;
  const normalSize=()=>Math.min(W()*.37,H()*.31,205);
  const eyes=(px,py)=>{tx=px;ty=py;};
  const active=()=>stage==='tour'||stage==='bye';
  let glance=null,attention=0;
  function look(px,py){
    if(!visible||document.querySelector('dialog[open]'))return;
    // A snap only attracts attention. It never wakes Biscuit, changes his
    // destination, feeds him or advances a tour step.
    if(stage==='idle')lastTouch=Date.now();
    glance={x:px,y:py,until:Date.now()+1950};
    host.dataset.looking='true';request();
  }
  function state(name){
    stage=host.dataset.state=name;
    since=Date.now();
    const home=name==='away';
    // Keep one tray mounted from picking up a fish through Biscuit's
    // entrance, snack, play and nap. Inert takes it out of the tab order
    // immediately while the closing slide is still visible.
    const leaving=name==='leaving'||name==='zoom';
    const busy=leaving||name==='run';
    const hideTray=active()||home||leaving;
    if(hideTray&&toys.contains(document.activeElement))treat.focus({preventScroll:true});
    toys.inert=hideTray;
    // Retain the current game buttons and tray width during the exit.
    if(!hideTray){
      moreTreat.setAttribute('aria-pressed',name==='treat');
      moreTreat.disabled=busy;
      for(const [id,label,playing] of [['yarn','Play yarn',name==='play'],['seek','Find me',name==='seek']]){
        const button=$(id);
        button.disabled=busy||name==='treat';
        button.setAttribute('aria-pressed',String(playing));
        button.lastElementChild.textContent=playing?'Finish':label;
        button.title=playing?'Finish '+(id==='yarn'?'playing yarn':'Find me'):label;
        button.setAttribute('aria-label',button.title);
      }
    }
    hit.disabled=busy||name==='eat'||name==='treat';
    hit.title=name==='sleep'?'Wake Biscuit':'Scratch behind my ears';
    hit.setAttribute('aria-label',name==='sleep'?'Wake Biscuit':'Pet Biscuit');
    treat.hidden=active();
    treat.setAttribute('aria-pressed',name==='treat');
    treat.setAttribute('aria-disabled',busy);
    document.body.classList.toggle('feeding',name==='treat');
    snack.hidden=name!=='treat'&&name!=='eat'&&!(name==='run'&&hunger);
    ball.hidden=ballShadow.hidden=name!=='play';
    hint.hidden=!['treat','play'].includes(name);
    $('sugarStars').hidden=!active()||index!==0;
    if(name==='seek'){
      hit.title='Found me?';hit.setAttribute('aria-label','Catch Biscuit');
      hint.hidden=false;hint.textContent='Catch me peeking out three times!';
    }else if(name==='treat')hint.textContent='Tap anywhere to drop a treat';
    if(name==='play')hint.textContent='Tap or flick the yarn. Biscuit loves a chase!';
    if(name!=='play'){game=null;swat=0;}
    if(name==='idle')lastTouch=since;
    if(home) {
      stopPetting();
      glance=null;attention=0;delete host.dataset.looking;
      move=null;visible=false;grab=null;hunger=stroke=petUntil=wakes=nap=swat=point=targetPoint=peekSide=0;moods={};
      canvas.hidden=poster.hidden=hit.hidden=shadow.hidden=true;
      $('purr').replaceChildren();
    }
    request();
  }
  function fallback(){
    draw=null;host.dataset.renderer='poster';canvas.hidden=true;
    poster.src=asset('biscuit/poster.webp');poster.hidden=!visible;
  }
  canvas.addEventListener('webglcontextlost',fallback);
  function load(){
    if(loaded)return coat;
    loaded=true;
    poster.src=asset('biscuit/poster.webp');
    return coat=createKitten(canvas).then(render=>{
      draw=render;host.dataset.renderer='webgl';
      if(!visible){
        // Compile his shaders on one unseen frame, so his first steps on
        // the page are not spent waiting for the graphics card.
        canvas.hidden=false;
        draw({t:0,x:-600,y:300,size:200,still:true});
      }
      request();
    }).catch(fallback).finally(()=>{ready=true;});
  }
  function welcome(){
    visible=true;
    hit.hidden=shadow.hidden=false;
    load();
    request();
  }
  function mutedUI(){
    const off=muted||$('sound').getAttribute('aria-pressed')==='false';
    $('tourMute').innerHTML=icon(off?'muted':'volume');
    $('tourMute').setAttribute('aria-pressed',String(!off));
    if(off)audio.pause();
    return off;
  }
  function say(){
    audio.pause();
    bubble.classList.remove('listen');
    if(mutedUI()||document.hidden)return;
    audio.src=asset('biscuit/say/'+lessons[index][0]+'.mp3');
    const step=index;
    audio.play().catch(()=>{
      if(step===index&&active()&&!audio.error)bubble.classList.add('listen');
    });
  }
  audio.onplaying=()=>bubble.classList.add('speaking');
  audio.onloadedmetadata=()=>{
    if(stage==='bye'&&!card.hidden&&Number.isFinite(audio.duration))
      goodbye=Date.now()+Math.max(3850,1000*audio.duration+230);
  };
  audio.onended=audio.onpause=()=>bubble.classList.remove('speaking');
  function listen(){
    muted=false;remember(voiceKey,'on');
    if($('sound').getAttribute('aria-pressed')==='false'&&!$('sound').disabled)$('sound').click();
    say();
    if(stage==='bye')goodbye=Date.now()+5600;
  }
  $('tourMute').onclick=()=>{
    if(mutedUI()){listen();return;}
    muted=true;remember(voiceKey,'off');mutedUI();
  };
  $('sound').addEventListener('click',mutedUI);
  bubble.onclick=listen;

  // Set off for a spot on the page. Anything further than a step or two is a
  // run of whole bounds, so he always arrives on his paws. `curve` takes him
  // round in an arc that ends facing the cook. See planRun() for the rest.
  function journey(X,Y,S,duration,done,{curve=false,climb=false,...style}={}) {
    const dx=X-x,dy=climb?0:(Y-y)/tilt,length=Math.hypot(dx,dy),unit=S/TALL;
    if(!visible||reduce.matches||!Math.hypot(x-X,y-Y)||!duration){
      x=X;y=Y;size=S;move=null;done?.();return;
    }
    const seconds=duration/1000;
    const plan=length>unit*1.1?planRun(length/unit,seconds,style):null;
    let bowX=0,bowY=0;
    if(curve&&plan){
      // Swing out away from the cook, or towards the middle on the way up or
      // down the page. Keep his hat and whiskers on the screen.
      const side=Math.abs(dx)>length*.35?Math.sign(dx):Math.sign(dy)*(Math.sign(W()/2-x)||1);
      const out=side*Math.min(length*.17,S*.46)/length;
      const middle=(x+X)/2;
      bowX=clamp(middle+dy*out,S*.5,W()-S*.5)-middle;
      bowY=clamp(-dx*out*tilt,Math.min(0,S+8-Math.min(y,Y)),Math.max(0,bottom()-Math.max(y,Y)));
    }
    move={x,y,size,X,Y,S,begin:performance.now(),seconds,done,plan,bowX,bowY,climb};
  }
  // His place on the floor part of the way along. The arc is gentle at first
  // and tightest as he comes round to the end.
  function route(m,way){
    const out=Math.sin(Math.PI*way**1.3);
    return [mix(m.x,m.X,way)+m.bowX*out,mix(m.y,m.Y,way)+m.bowY*out];
  }
  // Biscuit bounds in from the left to the place layout() chose for him. When
  // the card has open floor beside it, he leaps up onto its edge on the way.
  function arrive(done){
    const X=x,Y=y,S=size,edge=card.offsetLeft,unit=S/TALL;
    const climb=Math.abs(Y-card.offsetTop)<S*.2&&edge>S*.7;
    x=-S*.75;
    if(climb)y=Y+S*.48;
    started=-10000;gait.stand(1.2,true);
    const from=(edge-S*.3-x)/unit;
    journey(X,Y,S,clamp((X-x)*1.6,1050,1750),done,{
      climb,rolling:true,leap:climb?[from,Math.min((X-x)/unit*.94,from+2.4)]:null
    });
    if(!move)return;
    move.enter=true;move.asked=move.begin;move.begin+=330;
  }
  // Leave a real hole in the shade around the live control. On phones the
  // recipe scrolls under the tour. Fixed navigation stays exactly where it is.
  function layout(scroll=false,run=false){
    if(!active()||card.hidden)return;
    const [,target]=lessons[index],w=W(),h=H(),wide=w>=870||w>h*1.32;
    const el=target?$(target):null;
    if(el&&scroll){
      if(target==='search'||target==='device')window.scrollTo(0,0);
      else {
        const r=el.getBoundingClientRect();
        if(h<570||!wide||r.bottom>h-22||r.top<22)
          window.scrollTo(0,scrollY+r.top-(h<620?21:h*.11));
      }
    }
    const b=el?.getBoundingClientRect();
    const spotlight=b&&b.width&&b.bottom>0&&b.top<h;
    ring.hidden=!spotlight;$('tourGlow').hidden=!!spotlight;
    if(spotlight){
      // Keep the fractions. Rounding would nudge the ring off center.
      ring.style.left=b.left-7+'px';ring.style.top=b.top-7+'px';
      ring.style.width=b.width+14+'px';ring.style.height=b.height+14+lip(el)+'px';
    }
    const cw=card.offsetWidth,ch=card.offsetHeight,bh=bubble.offsetHeight,bw=bubble.offsetWidth;
    const side=wide&&(spotlight||h<570);
    let cx=(w-cw)/2,cy=(h-ch)/2,X=w*.5,Y,S,by,below=false;
    const large=Math.min(277,w*.59,h*.345);
    targetPoint=0;
    if(side){
      const left=spotlight?b.left+b.width/2<w*.5:true;
      cx=clamp((left?.745:.255)*w-cw/2,12,w-cw-12);
      // A landscape phone has room for two columns but wide recipe
      // buttons can occupy both. Keep the entire highlighted row clear.
      if(spotlight&&b.right+14>cx&&b.left-14<cx+cw){
        cy=b.top<h*.5?Math.max(cy,b.bottom+17):Math.min(cy,b.top-ch-17);
      }
      const lo=left?7:cx+cw+8,hi=left?cx-8:w-7;
      X=spotlight?clamp(b.left+b.width*.5,lo+bw/2,hi-bw/2):(lo+hi)*.5;
      below=spotlight&&b.top<h*.49;
      const gap=spotlight?(below?h-b.bottom:b.top):h;
      S=Math.min(large,(hi-lo)*.73,Math.max(76,gap-bh-54));
      Y=!spotlight?(h+S+bh)*.5:below?b.bottom+21+S:b.top-18;
      targetPoint=spotlight?(b.left+b.width/2>X?1:-1):0;
    } else if(spotlight){
      const up=target==='device'||b.top>h*.54;
      cy=up?12:h-ch-13;
      const gap=up?b.top-cy-ch:cy-b.bottom;
      S=Math.min(large,Math.max(78,gap-bh-43));
      below=!up;
      X=clamp(b.left+b.width/2,Math.max(S*.54,bw/2+10),w-Math.max(S*.54,bw/2+10));
      Y=below?b.bottom+S+19:b.top-15;
      targetPoint=b.left+b.width/2>X?1:-1;
    }else{
      S=Math.min(large,Math.max(74,h-ch-bh-50));
      cy=(h+bh+S-ch+12)/2;
      Y=cy+4;
    }
    cy=clamp(cy,6,h-ch-6);
    pos(card,cx,cy);
    Y=clamp(Y,S+3,h-7);
    by=below?Y+10:Y-S-bh-10;
    const bx=clamp(X-bw/2,7,w-bw-7);
    pos(bubble,bx,clamp(by,6,h-bh-6));
    bubble.style.setProperty('--tip',clamp(X-bx,24,bw-24)+'px');
    bubble.classList.toggle('below',below);
    eyes(spotlight?b.left+b.width/2:X,spotlight?b.top+b.height/2:Y-S*.53);
    if(!run&&move?.enter){move.X=X;move.Y=Y;move.S=S;return;}
    if(!run&&move&&Math.abs(move.X-X)<1&&Math.abs(move.Y-Y)<1&&Math.abs(move.S-S)<1)return;
    const duration=run?clamp(Math.hypot(X-x,Y-y)*1.15,420,1080):0;
    journey(X,Y,S,duration,null,{curve:true});
  }
  function lips(){
    if(!mouths.hi)fetch(asset('biscuit/say/mouths.json')).then(r=>r.json()).then(v=>mouths=v).catch(()=>{});
  }
  // A greeting that arrives by itself leaves the reader's page and scroll
  // position alone. The tour opens the recipe page once they say yes.
  function step(n,greet=false){
    const [id,,title,body,line]=lessons[n];
    clearTimeout(greeting);
    lips();
    const entry=card.hidden,bye=id==='bye';
    if(greet)visiting=true;
    else if(entry||visiting||$('picker').hidden||$('recipe').hidden){
      visiting=false;discover();window.scrollTo(0,0);
    }
    index=n;
    state(bye?'bye':'tour');
    card.hidden=bubble.hidden=false;
    card.dataset.step=id;
    $('tourTitle').textContent=title;
    $('tourCopy').textContent=body;
    $('tourLine').textContent=line;
    bubble.setAttribute('aria-label','Hear Biscuit. '+line);
    $('crumbs').innerHTML=lessons.slice(0,-1).map((_,i)=>'<i class="'+(i===Math.min(n,6)?'here':'')+'"></i>').join('');
    $('crumbs').setAttribute('aria-label','Step '+Math.min(n+1,7)+' of 7');
    $('tourSkip').textContent=bye?'Close':'Skip';
    $('tourActions').hidden=bye;
    $('tourBack').hidden=n===0;
    $('tourNext').innerHTML=(n===0?'Show me around':n===6?'Let’s cook!':'Next')+icon('right');
    mutedUI();
    layout(true,!entry);
    welcome();
    for(const el of [card,bubble])el.getAnimations().forEach(a=>a.cancel());
    bubble.style.visibility='';
    if(entry){
      // Loading here, inside the click that asked for a replay, also lets
      // Safari play the line once he has finished running in.
      audio.src=asset('biscuit/say/'+id+'.mp3');audio.load();
      if(!reduce.matches){
        const ease='cubic-bezier(.16,1,.3,1)';
        $('tourGlow').animate([{opacity:0},{opacity:1}],{duration:900,easing:'ease-out'});
        card.animate([{transform:'translateY(46px) scale(.965)',opacity:0},{transform:'none',opacity:1}],
          {duration:1000,easing:ease});
        bubble.style.visibility='hidden';
        $('sugarStars').hidden=true;
      }
      arrive(()=>{
        since=Date.now();
        bubble.style.visibility='';
        $('sugarStars').hidden=false;
        if(!reduce.matches)bubble.animate([{transform:'translateY(12px) scale(.86)',opacity:0},{transform:'none',opacity:1}],
          {duration:460,easing:'cubic-bezier(.2,1.25,.4,1)'});
        say();
      });
    }else if(!reduce.matches){
      for(const el of [card,bubble]) {
        el.animate([{transform:'translateY(28px) scale(.58)',opacity:0},
          {transform:'translateY(-6px) scale(1.045)',opacity:1,offset:.60},
          {transform:'translateY(2px) scale(.981)',offset:.82},
          {transform:'none',opacity:1}],{duration:340,delay:el===bubble?240:0,fill:'backwards'});
      }
    }
    (bye?$('tourSkip'):$('tourNext')).focus({preventScroll:true});
    if(!entry)say();
    if(bye){remember(key,'done');goodbye=Date.now()+5600;}
  }
  function finish(skip=false){
    audio.pause();remember(key,'done');
    card.hidden=bubble.hidden=ring.hidden=$('tourGlow').hidden=true;
    if(!visiting)window.scrollTo(0,0);
    $('sugarStars').hidden=true;
    if(skip||reduce.matches)state('away');
    else{
      goodbye=Infinity;
      journey(W()+size,y,size,clamp((W()+size-x)*.95,730,1150),()=>state('away'),{through:true});
    }
    if(card.contains(document.activeElement)||document.activeElement===bubble)$('shuffle').focus({preventScroll:true});
  }
  $('tourNext').onclick=()=>step(index+1);
  $('tourBack').onclick=()=>step(index-1);
  $('tourSkip').onclick=()=>finish(true);
  document.addEventListener('click',e=>{
    if(e.target.closest('#tourReplay,#trayReplay')){
      if($('dialog').open)$('dialog').close();
      // Put away any treat, game or pending run before the greeting.
      state('away');step(0);
    }else if(active()&&e.target.closest('#library,#home,#back'))finish(true);
  });


  // Only the next intentional drop takes a page click. A second tap on the
  // fish or Escape puts it away without opening the control underneath.
  function carry(px,py){
    const glove=document.body.classList.contains('gloved');
    pos(snack,clamp(px+(glove?-23:9),0,W()-46),clamp(py-(glove?27:38),0,H()-46));
  }
  treat.onclick=moreTreat.onclick=e=>{
    if(treat.getAttribute('aria-disabled')==='true')return;
    if(stage==='treat'){state(armedFrom);return;}
    move=null;
    armedFrom=visible?'idle':'away';
    hunger=0;state('treat');
    carry(e.clientX,e.clientY);
    if(e.detail===0)carry(W()/2,H()/2);
  };
  function drop(px,py){
    const S=normalSize(),X=clamp(px,S*.48,W()-S*.48),Y=clamp(py+S*.18,S+12,bottom());
    const rolling=!visible;
    if(rolling){
      x=X<W()/2?-S:W()+S;y=Y;size=S;started=-10000;welcome();
      gait.stand(x<X?1.2:-1.2,true);
    }
    hunger=1;wakes=0;
    state('run');eyes(X,Y);
    pos(snack,X-23,Y-44);
    if(!reduce.matches)snack.animate([
      {transform:'translateY(-36px) rotate(-38deg)'},{transform:'none',offset:.7},
      {transform:'translateY(-6px)',offset:.85},{transform:'none'}],{duration:425});
    journey(X,Y,S,clamp(Math.hypot(x-X,y-Y)*1.05,550,1280),()=>{
      state('eat');play('almond');
    },{curve:!rolling,rolling});
  }
  document.addEventListener('click',e=>{
    if(stage!=='treat'||treat.contains(e.target)||toys.contains(e.target))return;
    if(!e.detail){state(armedFrom);return;}
    e.preventDefault();e.stopImmediatePropagation();drop(e.clientX,e.clientY);
  },true);
  document.addEventListener('keydown',e=>{
    if(document.querySelector('dialog[open]'))return;
    if(e.key==='Escape'){
      if(active())finish(true);
      else if(stage==='treat')state(armedFrom);
      else if(stage==='seek')endSeek();
      else if(stage==='play')state('idle');
      else if(visible)sendHome();
    }else if(stage==='treat'&&e.key==='Enter'&&[treat,moreTreat].includes(document.activeElement)){
      e.preventDefault();drop(W()/2,H()*.61);
    }
  });
  function sendHome(){
    if(stage==='leaving'||stage==='zoom')return;
    if(!visible||reduce.matches){state('away');return;}
    stopPetting();
    hunger=petUntil=0;
    state('leaving');
    const exit=x<W()/2?-size:W()+size;
    journey(exit,y,size,clamp(Math.abs(exit-x)*1.12,560,1250),()=>state('away'),{through:true});
  }
  $('sendHome').onclick=sendHome;
  function spark(text='♥'){
    const el=document.createElement('span');
    el.innerText=text;
    pos(el,x+size*(Math.random()*.24+.22),y-size*(stage==='sleep'?.59:.83));
    $('purr').append(el);
    setTimeout(()=>el.remove(),1080);
  }
  function dash(){
    if(zoom>=4){state('away');return;}
    const sign=x>W()/2?-1:1;
    const X=zoom===3?(sign>0?W()+size:-size):sign>0?W()-size*.41:size*.41;
    const Y=mix(size+10,bottom(),[.12,.83,.31,.58][zoom++]);
    play('breeze');
    journey(X,Y,size,reduce.matches?0:clamp(W()*.56,470,860),dash,{power:1.15,through:zoom>3});
  }
  function wake(){
    if(++wakes>=3){
      zoom=0;state('zoom');dash();return;
    }
    state('run');
    const X=x>W()/2?size*.62:W()-size*.62;
    journey(X,bottom()-15,size,clamp(Math.abs(X-x)*1.25,820,1500),()=>state('sleep'),{curve:true});
  }
  let lastHeart=0;
  function rub(event){
    const now=Date.now();
    if(event){
      const bx=event.clientX,by=event.clientY;
      const a=lastPoint??{x:bx,y:by+Math.min(12,size*.06)};
      lastPoint={x:bx,y:by,now};
      if(Math.abs(bx-x)>size*.50||by<y-size*1.05||by>y+size*.05){
        lastPoint=null;
        return;
      }
      const dx=bx-a.x,dy=by-a.y,length=Math.hypot(dx,dy);
      if(length<.4)return;
      if(draw&&!reduce.matches){
        if(brush.length>=10){
          const tail=brush[brush.length-1];
          tail.bx=bx;tail.by=by;
        }else brush.push({ax:a.x,ay:a.y,bx,by});
        lastStroke=now;
        canvas.dataset.groom=dy>Math.abs(dx)*.4?'smooth':'ruffled';
      }
      // Estimate speed in kitten heights per second. A high-rate pen
      // reports smaller movements than a mouse for an equally fast stroke.
      const speed=length*1000/(Math.max(1,size)*Math.max(6,now-(a.now??now-60)));
      pressure=mix(pressure,Math.min(1,speed*.61),.32);
      play.purr(.36+.64*pressure);
    }else play.purr(.54);
    petUntil=now+1180;
    if(stage==='idle')state('pet');
    if(now-lastHeart>230){spark();lastHeart=now;}
  }
  hit.onpointerdown=e=>{
    if(stage==='sleep'||stage==='seek'||!e.isPrimary||e.button!==0)return;
    grab=e.pointerId;hit.setPointerCapture(grab);lastPoint=null;rub(e);
    if(stage==='tour'&&index===0&&bubble.classList.contains('listen'))listen();
  };
  hit.onlostpointercapture=()=>{grab=lastPoint=null;pressure=0;};
  hit.onclick=e=>{
    if(stage==='sleep')wake();
    else if(stage==='seek'&&!move){
      spark();play('almond');
      if(++found===3)endSeek(true);
      else{
        hint.textContent=found===1?'You got me! Two more.':'Once more!';
        peek();
      }
    }
    else if(!e.detail)rub();
  };
  document.addEventListener('pointermove',e=>{
    if(stage==='treat')carry(e.clientX,e.clientY);
    if(grab===e.pointerId)rub(e);
    if(visible&&stage!=='play'&&stage!=='sleep'&&(!active()||!lessons[index][1]))eyes(e.clientX,e.clientY);
  },{passive:true});

  function peek(){
    const side=peekSide||1;
    nextPeek=Infinity;
    hit.disabled=true;
    journey(side<0?-size:W()+size,y,size,420,()=>{
      peekSide=-side;
      x=peekSide<0?-size:W()+size;
      y=mix(size+12,bottom(),Math.random());
      journey(peekSide<0?size*.106:W()-size*.106,y,size,400,()=>{
        hit.disabled=false;
        nextPeek=Date.now()+(reduce.matches?10000:2650);
      },{rolling:true});
    },{through:true});
  }
  function endSeek(win=false){
    peekSide=0;
    state('run');
    journey(W()/2,bottom(),size,clamp(W()*.7,650,1050),()=>{
      state('idle');
      if(win){rub();spark('✦');}
    },{curve:true,power:win?1.25:1});
  }
  $('seek').onclick=()=>{
    if(stage==='seek'){endSeek();return;}
    move=null;hunger=petUntil=0;
    lastTouch=Date.now();found=0;peekSide=x<W()/2?-1:1;
    state('seek');peek();
  };

  $('yarn').onclick=()=>{
    move=null;hunger=petUntil=0;
    if(game){state('idle');return;}
    state('play');
    game=new Yarn(W(),bottom(),size,reduce.matches);
    ball.dataset.bats='0';
    paintYarn();
  };
  ball.onpointerdown=e=>{
    if(!game||!e.isPrimary||e.button!==0)return;
    ball.setPointerCapture(e.pointerId);
    game.hold(e.clientX,e.clientY,e.timeStamp);
  };
  ball.onpointermove=e=>{
    if(game?.grip&&ball.hasPointerCapture(e.pointerId))game.drag(e.clientX,e.clientY,e.timeStamp);
  };
  ball.onpointerup=e=>{
    if(game?.grip&&ball.hasPointerCapture(e.pointerId))game.release(e.clientX,e.clientY,e.timeStamp);
  };
  ball.onlostpointercapture=ball.onpointercancel=e=>{
    if(game?.grip)game.release(0,0,e.timeStamp,true);
  };
  ball.onclick=e=>{if(!e.detail&&game)game.toss();};
  function paintYarn(){
    const g=game,p=g.screen;
    p.held=!!g.grip;
    // Keep a finger-sized target as the wool recedes. The poster renderer
    // uses a small CSS ball inside the same button.
    const d=Math.max(46,p.r*2);
    rect(ball,p.x-d/2,p.y-d/2,d,d);
    const blur=Math.min(1,p.lift/155);
    const w=p.r*(2.45+1.45*blur);
    rect(ballShadow,p.x-w/2,p.ground-w*.23,w,w*.55);
    ballShadow.style.opacity=.54-.39*blur;
    if(!draw){
      g.angle=(g.angle||0)-p.dx-p.dz*.6;
      ball.firstElementChild.style.transform='scale('+p.r/23+') rotate('+g.angle+'rad)';
    }
  }
  function gameTick(dt,now){
    const g=game;
    g.resize(W(),bottom(),size);
    if(g.step(dt,x,y)){
      swat=g.side;
      ball.dataset.bats=String(g.hits);
      play('tap');
      if(!reduce.matches)spark('✦');
    }
    x=g.catX;y=g.catY;
    if(now-since>4200)hint.hidden=true;
    paintYarn();
    eyes(g.screen.x,g.screen.y);
  }

  let nextZ=0,mouths={},talk=0;
  function request(){
    if(!frame&&visible&&!document.hidden)frame=requestAnimationFrame(tick);
  }
  function tick(ms){
    frame=0;
    if(!visible||document.hidden)return;
    request();
    if(document.querySelector('dialog[open]'))return;
    const dt=Math.min(.085,(ms-previous)/1000);
    const rest=stage==='sleep'&&!move&&nap>.99&&!glance&&attention<.01;
    if(ms-previous<(move||game||gait.busy?15:rest?115:reduce.matches?75:31))return;
    previous=ms;
    const now=Date.now(),t=ms/1000,age=now-since,still=reduce.matches;
    if(glance&&now>=glance.until){glance=null;delete host.dataset.looking;}
    const x0=x,y0=y;
    if(layoutPending){layoutPending=false;layout();}
    if(stage==='bye'&&now>=goodbye&&(audio.paused||audio.ended||now>goodbye+8000))finish();
    if(lastStroke&&now-lastStroke>4600){lastStroke=0;canvas.dataset.groom='rest';}
    if(stage==='eat'){
      if(age>650){snack.hidden=true;hunger=0;}
      if(age>1420){spark();state('idle');}
    }
    if(stage==='pet'&&now>petUntil&&grab===null)state('idle');
    if(stage==='idle'&&now-lastTouch>25000)state('sleep');
    if(stage==='seek'&&now>=nextPeek){
      if(age>25000)endSeek();
      else peek();
    }
    if(stage==='sleep'&&!glance&&now>nextZ){nextZ=now+1540;spark('z');}
    if(game)gameTick(dt,now);
    let run=null,heading=null;
    lift=0;
    if(move){
      const m=move;
      // On a slow connection he waits offstage for his coat.
      if(m.enter&&!ready&&ms-m.asked<4000)m.begin=ms+60;
      const spent=clamp((ms-m.begin)/1000,0,m.seconds),u=spent/m.seconds;
      run=m.plan?.at(spent)??null;
      const way=run?run.way:u*u*(3-2*u);
      [x,y]=route(m,way);
      if(m.climb){
        // The hop up onto the card is height, not a stroll across the floor.
        y=mix(m.y,m.Y,run?run.up:way);
        if(run)lift=Math.sin(Math.PI*run.up)*.10;
      }
      size=mix(m.size,m.S,way);
      const a=route(m,Math.max(0,way-.03)),b=route(m,Math.min(1,way+.03));
      heading=Math.atan2(b[0]-a[0],m.climb?0:(b[1]-a[1])/tilt);
      if(u>=1){move=null;m.done?.();}
    }
    if(!visible)return;
    const ease=1-Math.exp(-dt*12),unit=size/TALL,face=stage==='eat'?-.045:-.182;
    const pose=still?gait.stand(face):gait.step(dt,{
      dx:(x-x0)/unit,dz:run&&lift?0:(y-y0)/(tilt*unit),face,run,heading
    });
    const speed=pose.go;
    nap=mood('nap',stage==='sleep'?1:0,move?16:7,dt);
    stroke=mood('stroke',now<petUntil||grab!==null?1:0,16,dt);
    swat=Math.sign(swat)*Math.max(0,Math.abs(swat)-dt*2.7);
    attention=mood('attention',glance?1:0,17,dt);
    const aimX=glance?.x??tx,aimY=glance?.y??ty;
    eyeX=mix(eyeX,clamp((aimX-x)/size,-1,1),ease*.62);
    eyeY=mix(eyeY,clamp((aimY-y+size*.52)/size,-1,1),ease*.62);
    point=mood('point',move||!active()||glance?0:targetPoint,13,dt);
    const entry=still?1:clamp((ms-started)/800,0,1);
    const pop=1-Math.cos(entry*Math.PI*3.5)*Math.exp(-5.1*entry);
    const s=size*(.29+.71*pop);
    const f=y-size*lift;
    if(!$('sugarStars').hidden)rect($('sugarStars'),x-s*.5,f-s,s,s);
    const hello=active()&&(index===0||index===7);
    const soft=(name,to,rate)=>still?to:mood(name,to,rate,dt);
    const wave=soft('wave',hello&&!move&&age<3700?1:0,11);
    const bite=soft('bite',stage==='eat'?1:0,14);
    const paw=soft('swat',swat,30);
    const speak=mouths[lessons[index][0]]?.[Math.floor(audio.currentTime*25)];
    talk=mix(talk,audio.paused?0:Number(speak||0)/9,1-Math.exp(-dt*27));
    const wink=hello&&((age>460&&age<1670)||(age%6500>5140&&age%6500<5670));
    const hopped=Math.max(0,pose.height)*s/TALL;
    rect(hit,x-s*.325,f-hopped-s*(.94-.22*nap),s*.65,s*(.924-.22*nap));
    // The shadow stays on the floor and pulls in while he is off it.
    const clear=Math.min(1,(pose.air+lift*TALL)*1.7),spread=1-.30*clear;
    rect(shadow,x+s*(.03-.38*spread),y-s*(.008+.075*spread),s*.76*spread,s*.15*spread);
    shadow.style.opacity=1-.5*clear;
    if(draw) {
      canvas.hidden=false;poster.hidden=true;
      try {
        draw({t:still?.73:t,time:ms/1000,brush,x,y:f,size:s,gait:pose,nap,pet:stroke,swat:paw,attention,yarn:game?.screen,
          gazeX:still?0:eyeX*(1-speed)*(.67+.88*attention),gazeY:still?0:eyeY*(1-speed)*(.66+.69*attention),
          bite:bite*(.7+.21*Math.sin(t*16)),
          point:point*(.77+.09*Math.sin(t*5)),wink:still?0:Number(wink),talk,
          wave:wave*(.85+.1*Math.sin(t*8)),
          squish:Math.abs(1-pop),still});
      }catch{fallback();}
      brush.length=0;
    }else {
      poster.hidden=false;
      rect(poster,x-s*.413,f-hopped-s*(1-.26*nap),s*.985,s*(1-.26*nap));
      poster.style.transform='scaleX('+(pose.yaw>.4?-1:1)+') rotate('+(still?0:Math.sin(t*5)*stroke*6)+'deg)';
    }
  }
  function adjust(){
    if(active())layout(true);
    else if(stage==='leaving'&&move)move.X=move.X<0?-size:W()+size;
    else if(visible){
      size=normalSize();x=clamp(x,size*.49,W()-size*.49);y=clamp(y,size,bottom());
      if(move&&stage!=='zoom'){
        move.X=clamp(move.X,size*.49,W()-size*.49);
        move.Y=clamp(move.Y,size,bottom());move.S=size;
      }
    }
  }
  window.addEventListener('resize',adjust);
  reduce.addEventListener('change',()=>{if(game)state('idle');});
  window.addEventListener('scroll',()=>{if(active())layoutPending=true;},{passive:true});
  const sizes=new ResizeObserver(adjust);
  sizes.observe(card);
  sizes.observe(document.querySelector('footer'));
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){audio.pause();stopPetting();}
    else request();
  });
  state('away');
  const glove=initPointer(look,play);
  function greet(){
    if(read(key)||active())return;
    // Let the page settle and the cook look around before Biscuit drops in.
    // The beat only counts while the page is on screen, and he never cuts in
    // on a click, a scroll, some typing, an open window or a treat.
    let waited=0,touched=-Infinity;
    const busy=()=>{touched=performance.now();};
    const signs=['pointerdown','keydown','wheel','touchmove','scroll'];
    for(const type of signs)document.addEventListener(type,busy,{passive:true,capture:true});
    const wait=()=>{
      if(!document.hidden)waited+=150;
      if(waited>=3600&&(ready||waited>=8000)&&!document.hidden&&stage==='away'&&
          performance.now()-touched>1300&&!document.querySelector('dialog[open]')&&
          !document.activeElement?.matches('input,textarea,select')){
        for(const type of signs)document.removeEventListener(type,busy,{capture:true});
        step(0,true);remember(key,'seen');
      }else greeting=setTimeout(wait,150);
    };
    greeting=setTimeout(wait,150);
  }
  async function warm(){
    glove();lips();
    await load();
  }
  return {warm,greet};
}
