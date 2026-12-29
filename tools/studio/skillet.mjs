import {W,K,N,sin,cos,PI,abs,path,oval,disc,g,at,rot,scale,t,ease} from './ink.mjs';

// Long, tapering ink strokes. Give the center of the action a quiet area.
export function rush(x,y,radius,u,phase,count=25){
  let strokes='';
  for(let i=0;i<count;i++){
    const a=(i+.22*sin(7*i))*360/count;
    const r=radius*(.87+.28*sin(24*i+phase));
    const w=(1.5+1.2*cos(19*i))*u;
    strokes+=rot(a,0,0,path('M'+r+' 0L147 '+w+'L138 '+(-w)+'Z'));
  }
  return at(x,y,strokes);
}
export function steam(x,y,sway,mag=1){
  let a=[],b=[];
  for(let i=0;i<=28;i++){
    const z=i/28, center=sin(sway-z*6.2)*3*(.4+z);
    const r=1.45*sin(PI*z)*(1+.41*cos(sway-6*z));
    a.push([center+r,-23*z]);b.unshift([center-r,-23*z]);
  }
  return at(x,y,g('scale('+mag+')',path('M'+a.concat(b).map(p=>p.join(' ')).join(' L')+'Z')));
}
function fire(x,y,mag,phase,lean) {
  const shift=sin(phase)*3;
  return at(x,y,g('skewX('+lean+') scale('+mag+')',
    path('M0 0 Q-11 -1 -5 -13 Q-5 -9 -3 -8 C-4 -16 5 -18 '+shift+' -25 Q9 -21 5 -12 Q10 -14 9 -16 Q10 -3 0 0Z'),
    path('M0 1 Q-6 -2 -2 -9 L-1 -5 Q3 -10 2 -14 Q8 -7 4 -4 L7 -6 Q6 -1 0 1Z',K)));
}
export function discCake(x,y,r,depth,angle,flip) {
  // Orthographic projection of a turning round griddle cake. The sign of
  // the apparent depth switches the lit face when the cake rolls over.
  const h=Math.max(.025,abs(depth));
  const visible=(depth>0)!==flip;
  const ink=visible?W:K,spots=visible?K:W;
  let body=path('M-30 0L-30 4 Q-27 '+(30*h+9)+' 0 '+(30*h+4)+' Q27 '+(30*h+8)+' 30 4 L30 0Z',K,W,1.8);
  body+=g('scale(1 '+h+')',
    oval(0,0,30,30,ink,K,3),oval(0,0,29.6,29.6,N,W,1.5),
    path('M-28 -2 Q-20 -28 3 -26 Q-14 -22 -23 -7Z M-10 24 Q8 28 24 12 Q16 28 -10 24Z',spots),
    ...[[-14,2,1.8],[-10,-4,.8],[6,-15,1.5],[10,-12,.7],[13,9,2.4],[16,4,1],[-6,14,1.3],[-2,11,.7]].map(([a,b,m])=>disc(a,b,m,spots)));
  return at(x,y,rot(angle,0,0,g('scale('+r/30+')',body)));
}
function pan(){
  return path('M38 -1L52 -9 L56 -8 L97 -24 L101 -16 L54 -3 L43 6Z',W,K,2.8)+
    path('M52 -6L94 -21L99 -18L59 -5Z',K)+
    path('M-49 0Q-43 17 -32 19 Q-1 25 31 19Q46 14 49 -1Z',K,W,2)+
    path('M-45 5 Q-38 15 -19 19 Q-39 18 -45 5 M-13 18 Q12 21 34 15 Q12 18 -13 18 M35 12L45 5L42 11Z')+
    oval(0,0,49,12.5,K,W,2.2)+
    path('M-45 -1Q-27 -14 19 -9 Q-23 -9 -45 -1 M-34 5 Q1 14 38 4 Q26 13 -24 9Z')+
    oval(38,-3,3,1.55)+oval(43,-1,2,1.2);
}
function burner(f){
  let rear=path('M-4 68 L12 54 L41 53 L42 56 L12 57 L10 62 L60 62 L64 65Z M75 64L78 62 L113 62 L109 57 L74 57 L76 54 L111 54 L136 66Z');
  rear+=path('M4 63L19 56H96L126 63Z',K);
  for(let i=0;i<11;i++){
    const x=13+i*8.9;
    const phase=i*2.83+f*.68;
    const size=(.86+.23*sin(phase)+.13*cos(phase*.7))*(1+.24*ease(f,9,16)-.55*ease(f,17,28));
    rear+=fire(x,61-(i%3),size,phase,(5-i)*2.7);
  }
  return rear;
}
export function sear(f){
  const push=ease(f,0,13), wind=ease(f,9,17), launch=ease(f,17,23), fly=t(f,20,32);
  const px=48+16*wind-19*launch+7*ease(f,24,32), py=31+5*wind-11*launch+21*ease(f,22,31);
  const tip=-3+13*wind-23*launch+18*ease(f,24,30);
  let layer=burner(f);
  for(let i=0;i<4;i++)layer+=steam(px-24+i*16,py-6-fly*12,f*.33+i*2.1,.9+.19*sin(i+f*.12));
  // A pair of radiant strokes and streaks of light on the back splash.
  layer+=path('M0 8 L17 2 L0 5Z M0 13L10 9L0 11Z M128 3L103 7L128 6Z M128 8L115 10L128 10Z');
  layer+=at(px,py,rot(tip,0,0,pan()));
  if(f>20)layer+=rush(56,15,55-28*fly,1,1+fly*3,29);
  // Hot oil jumps and then falls back into the pan.
  for(let j=0;j<17;j++){
    const u=((j*5+f)%17)/17;
    const dx=(j%2===0?1:-1)*(22+j*.9+7*u);
    const dy=-(13+8*(j%3))*4*u*(1-u);
    if(u>.1 && u<.93)layer+=rot(dx*.4,px+dx,py+dy,oval(px+dx,py+dy,.72+.45*(j%3),1+.95*(j%3),W,K,.6));
  }
  const roll=fly*1.58*PI+.17;
  layer+=discCake(px-3-6*wind+12*launch+8*fly,py-4-84*fly*(1-fly),31+fly**4*75,sin(roll),tip-15*fly,false);
  const zoom=.92+.11*push-.04*launch;
  return scale(zoom,59,42,layer);
}
