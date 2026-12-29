import {W,K,t,path,line,oval,disc,g,at,rot,scale} from './ink.mjs';

// The chef's face and toque are built separately so the hat can follow the
// ears a beat late, and the gaze can track the pancake on its way down.
function eye(x,y,closed,gaze,side,track) {
  const blink=t(closed), h=5.2*(1-blink);
  if(blink>.8) return at(x,y,g('scale('+side+' 1)',path('M-5 2 Q-1 -6 5 -2 Q1 -2 -1 0 L5 1.5 L4.5 3 Q0 1 -5 2Z',K)));
  return at(x+track,y+gaze*2,oval(0,0,4.2,h,K),oval(-1.25,-1.7,1.5,1.5*(1-blink)),disc(1.55,1.7,.8*(1-blink)));
}
function toque(tilt) {
  return rot(tilt,94,21,
    path('M78 22 L76 15 C68 14 69 4 78 5 C81 0 88 -1 93 3 Q101 -1 106 5 C115 4 117 14 108 16 L106 22 Q93 18 78 22Z',W,K,1.8),
    path('M78 17 Q92 13 108 17 Q95 15 78 19Z M82 16 Q83 14 81 9 Q85 12 84 16Z M103 16 Q105 12 104 9 Q101 13 101 16Z M90 14 Q89 11 90 7 Q92 11 92 14Z M77 6 Q80 5 83 7 L81 3Z M106 5 Q101 5 100 8 Q102 6 108 7Z',K),
    path('M76 13 Q74 11 75 8 Q72 10 76 13Z M111 8 Q115 12 109 14Z',K));
}
export function chef({wink=1,look=0,tilt=-5,hat=0,smile=1,blink=0,track=0}={}) {
  return rot(tilt,94,34,
    // Outside silhouette with ear tufts, folded triangles, three tabby stripes.
    path('M71 28 Q65 18 66 9 Q75 10 84 18 Q94 15 104 18 Q111 12 120 10 Q120 18 116 28 Q118 32 119 36 L116 36 L118 40 Q109 50 94 49 Q77 49 68 40 L71 36 L68 37 Q68 33 71 28Z',W,K,2.5),
    path('M69 13 Q76 15 80 19 L73 25Z M109 20 Q112 16 117 15 L114 25Z',K),
    path('M85 18 Q88 30 89 18 L94 27 L96 18 L101 25 L103 18Z M70 29 L77 31 L69 32Z M117 28 L111 31 L118 32Z',K),
    eye(84,31,blink,look,-1,track),eye(103,31,Math.max(blink,wink),look,1,track),
    path('M91 32 Q94 31 96 32 L94 35 L92 34Z',K),
    smile>.25?path('M87 35 Q90 37 93.5 34 Q97 37 100 35 Q99 43 93.5 43 Q89 43 87 35Z',K)+
      oval(93.7,41,2.7,1.1):line('M89 37Q91 39 93.5 36Q96 39 99 37',K,1.65),
    // Whisker roots and black separation from the cheek.
    path('M74 36 L76 35 L75 39 L73 39Z M78 36 L80 35 L78 39 L76.8 39Z M107 37 L109 35 L109 38 L107 39Z M111 36 L113 35 L112 39 L110 39Z',K),
    ...[-1,1].map(s=>at(93.5,36,g('scale('+s+' 1)',line('M22 -1L30 -3 M22 2L29 4',K,3.8),line('M22 -1L30 -3 M22 2L29 4',W,1.45)))),
    scale(.92,94,20,toque(hat)));
}
export function jacket() {
  return path('M64 67Q64 47 80 43 Q94 46 109 43 Q121 46 126 68Z',W,K,2)+
    path('M75 45L82 56 L88 47 L102 50 L111 46 L103 63 L69 65Z M116 47 L114 57 L119 60Z',K)+
    path('M107 45 Q116 40 122 45 Q120 45 120 47 L124 49 Q118 50 107 45Z',W,K,1.5);
}
export function paws() {
  return [[68,54,-1],[114,55,1]].map(([x,y,s])=>
    at(x,y,g('scale('+s+' 1)',
      path('M-5 4 Q-6 -3 -2 -5 Q2 -7 3 -3 Q9 -3 8 2 Q9 8 2 9 Q-3 9 -5 4Z',W,K,2.2),
      line('M-2 -1L-2 2M2 -2L2 1',K,1.35),path('M0 8 Q5 7 7 4 L6 8Z',K)))).join('');
}
// Pancakes are built in local coordinates. The underside is a dark band,
// sugar and reflected light run along the leading edge.
export function cake(x,y,sx=1,sy=1,angle=0){
  return at(x,y,rot(angle,0,0,g('scale('+sx+' '+sy+')',
    path('M-19 0Q-19 -4 0 -4 Q18 -4 19 0 L19 2 C16 6 -17 6 -19 2Z',W,K,1.6),
    path('M-15 -1L-9 -2.2L-11 -1Z',K))));
}
export function plate(){
  return path('M-29 11Q-26 8 -19 8L21 8Q28 8 29 11Q22 19 0 19Q-22 19 -29 11Z',W,K,1.8)+
    path('M-26 11Q1 18 26 11Q14 18 -15 16Z',K);
}
export function syrup(amount=1){
  const drop=amount*8;
  return path('M-14 0 Q-11 -2 -2 -2 C4 -2 13 -2 14 -1 L13 1 Q11 2 11 '+(2+drop*.42)+
    ' q-1 3 -3 1 L7 2 Q6 1 4 2 Q1 2 1 4 L1 '+(3+drop*.75)+' q-2.5 4 -4 .5 L-3 4 Q-4 1 -7 2Q-10 2 -10 4 L-10 '+(4+drop*.93)+
    'q-2 3 -4 -.2 L-14 3 Q-15 2 -14 0Z',K)+
    path('M-13 1 Q-12 -1 -8 0 L-12 2 L-12 '+(3+drop*.6)+' L-13 '+(2+drop*.5)+'Z M-2 4 L-1 3 L-1 '+(4+drop*.45)+' L-2 '+(5+drop*.3)+'Z M3 -.5 Q11 -1.5 11 .5 L8 .5Z');
}
export function butter(y=-3,angle=0) {
  return at(0,y,rot(angle,0,0,path('M-6 -1 L0 -3 L6 -1 L6 2 L1 4 L-6 2Z',W,K,1.4),
    path('M-6 0 L.5 .8 L6 -.5 L1 2 L1 3 L0 3 L0 2Z',K)));
}
export function stack(x,y,{height=1,spread=1,paw=true,angle=0}={}){
  return at(x,y,rot(angle,0,0,
    plate(),
    g('scale('+spread+' '+height+')',
      cake(0,8,1.05,1),cake(.1,4,1,1),cake(0,0,.98,1),syrup(.82),at(-5,0,butter(-2))),
    paw?at(-91,-46,paws()):''));
}
