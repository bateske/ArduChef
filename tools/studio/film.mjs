import {W,K,sin,cos,PI,abs,path,oval,g,at,rot,scale,star,t,mix,ease} from './ink.mjs';
import {sear,rush,steam,discCake} from './skillet.mjs';
import {chef,jacket,stack,cake,plate,butter,syrup,paws} from './chef.mjs';
import {ardu,chefWord,prompt} from './lettering.mjs';
import {title} from './stage.mjs';

function chase(f){
  // A counter-angle on the chef, tracking the throw. Pupils lead the head.
  const u=t(f,32,59), sweep=ease(f,35,55), gaze=ease(f,36,52);
  const roll=14-23*sweep, blink=Math.max(0,1-abs(f-36)/2);
  const z=1.53+.52*ease(f,32,53)-.18*ease(f,54,59);
  const x=mix(69,58,sweep),y=58-14*ease(f,32,44)+5*ease(f,54,59);
  let shot=rush(64,35,52+13*sin(u*PI),1.9,f*.21,34);
  shot+=at(x,y,g('scale('+z+')',at(-94,-31,chef({
    tilt:roll,hat:3*sin(u*PI*2),blink,look:-.25-.57*sin(u*PI),track:-2.45+gaze*4.9,wink:0,smile:0
  }))));
  // The hot cake turns through its edge as it passes the camera, then falls.
  const cx=-18+169*u,cy=44-36*4*u*(1-u);
  const radius=24+40*(1-ease(f,32,41))+11*ease(f,50,59);
  const trails=path('M-24 -3 Q-46 -6 -65 -2 L-24 -1Z M-29 2Q-47 2 -54 6L-29 4Z');
  shot+=at(cx,cy,rot(-42+92*u,0,0,trails));
  shot+=at(cx,cy,rot(-26+48*u,0,0,
    oval(0,1,radius+2,abs(cos(PI*u*2.22))*radius*.46+4,K),
    discCake(0,0,radius,-.46*cos(PI*u*2.22),0,false)));
  if(f>40 && f<47)shot+=star(98,6,5*sin((f-40)*PI/7));
  if(f>45 && f<53)shot+=star(26,10,5*sin((f-45)*PI/8));
  return shot;
}
function landing(f){
  const arrive=t(f,60,68), hit=f-68, squash=hit>=0?sin((hit+1)*.96)*Math.exp(-hit*.33):0;
  const x=63+2*ease(f,60,89),y=24+3*squash;
  const camera=2.1+.18*ease(f,60,67)-.16*ease(f,70,80);
  const syrupLevel=ease(f,69,80);
  const pat=t(f,79,85), bounce=f-85;
  const by=-17+15*pat*pat-(bounce>=0&&bounce<=6?3.5*sin(bounce*PI/6):0);
  let layer=plate()+cake(0,8,1.05,1)+cake(.1,4,1,1);
  if(f>=68)layer+=cake(0,0,.98,1);
  if(f<68)layer+=discCake(9*(1-arrive),-18*(1-arrive*arrive),18.6,.2+.23*(1-arrive),-11+11*arrive,false);
  if(f>=69) {
    layer+=g('scale('+(syrupLevel*.9+.1)+' '+(.35+.65*syrupLevel)+')',syrup(ease(f,70,88)*.82));
    if(f<80) {
      // Syrup stream tapers and separates from its last drop.
      const end=-1-21*ease(f,75,79);
      const dx=3*sin((f-70)*.48);
      layer+=path('M'+(dx+2)+' -20 Q'+dx+' -9 1 '+end+' l4 0 Q'+(dx+5)+' -8 '+(dx+7)+' -20Z',K,W,1);
      if(f>=76)layer+=oval(4,-11+2.4*(f-76),1.4,2,K,W,1);
    }
  }
  if(f>=79)layer+=at(-5,0,butter(by,80*(1-pat)+6*sin(bounce*1.02)*(1-ease(bounce,0,5))));
  let shot='';
  if(hit>=-1&&hit<6)shot+=rush(x,y,35+4*hit,2.4-.32*hit,.1,29);
  if(hit>=0&&hit<9)for(let i=0;i<10;i++){
    const d=hit/(8+i%2),side=i%2?1:-1;
    const ox=x+side*(28+(7+i*3)*d),oy=y-(12+i*2)*4*d*(1-d)+i-4;
    shot+=rot(side*(30+5*i),ox,oy,oval(ox,oy,.95,2+.15*i));
  }
  if(f>70) shot+=steam(29,24,f*.34,.85*ease(f,70,76))+steam(98,22,f*.3+2,1.2*ease(f,70,76));
  if(f>83)shot+=star(92,9,5*sin(PI*t(f,83,91)));
  return shot+at(x,y,g('scale('+camera+') scale('+(1+.07*squash)+' '+(1-.23*squash)+')',layer));
}
function finish(f){
  const reveal=ease(f,91,106);
  const z=mix(2.12,1,reveal);
  const x=mix(65,93,reveal),y=mix(24,45,reveal);
  const appear=ease(f,92,103);
  const bounce=2.4*sin(PI*t(f,101,109));
  const pose={wink:ease(f,110,113),tilt:3-8*ease(f,105,113),
    hat:5*sin(PI*t(f,107,117)),look:1-ease(f,102,108),blink:0};
  let shot=steam(29,24,f*.34,.85)+steam(98,22,f*.3+2,1.2);
  if(f>93)shot='';
  const cat=at(0,38*(1-appear)-bounce,jacket(),at(1,0,scale(.93,94,0,chef(pose))));
  const tray=stack(93,45,{paw:false});
  shot+=at(x,y,g('scale('+z+')',at(-93,-45,cat,tray,at(2,-1+16*(1-appear),paws()))));
  for(const [first,word] of [[98,ardu()],[102,chefWord()]]) {
    if(f<first)continue;
    const enter=ease(f,first,first+7);
    const settle=sin(PI*t(f,first+7,first+12));
    const dx=-68*(1-enter)+3*settle;
    shot+=at(dx,3*(1-enter),rot((1-enter)*-12,30,25,word));
  }
  if(f>110) {
    const a=ease(f,110,116);
    shot+=star(67,5,a*3)+star(120,5,a*3)+star(124,40,a*3);
    if(f<119)shot+=star(113,27,5.8*sin(PI*t(f,110,119)));
  }
  if(f>=113)shot+=at(0,Math.round((1-ease(f,113,118))*13),prompt());
  return shot;
}
export function film(f) {
  if(f<32)return sear(f);
  if(f<60)return chase(f);
  if(f<92)return landing(f);
  if(f<120)return finish(f);
  return title();
}
