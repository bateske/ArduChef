import {W,K,g,path,line,at,rot,oval,box,disc} from './ink.mjs';
import {chef} from './chef.mjs';
// A small pose for each menu item, held in the FX program itself.
const book=path('M3 27Q12 26 20 31 Q27 26 37 27 L37 42 Q27 42 20 46 Q12 42 3 42Z',W,K,2)+
  path('M19 31L20 45L21 30 M7 31Q13 31 16 34 L7 33Z M7 35Q13 35 16 38 L7 37Z M24 34Q28 31 33 31L33 33Z M24 38 Q28 35 33 35L33 37Z',K)+
  line('M2 44Q13 44 18 47 M22 47Q28 44 38 44',W,1);
const glass=blink=>rot(36,14,24,box(10,31,8,15,K,2),box(12,31,4,15,W,1),disc(14,24,10,K,K,2),
  disc(14,24,8,K,W,1.75),disc(14,24,5.5),blink?line('M10 26L14 23L18 24',K,2):oval(14,24,3.4,4,K)+disc(12,23,1.3));
const pencil=rot(29,26,32,path('M21 15L30 15L30 36L26 44L21 36Z',W,K,2),
  box(22,19,7,2,K),line('M24 23L24 34 M22 36H29 M25 40H27',K,1.6));
const dial=box(15,23,10,6,W,1)+disc(20,37,10,K,K,2)+disc(20,37,9,K,W,2)+line('M20 31V37L24 39',W,2)+
  box(19,44,2,1)+box(12,36,2,1)+box(26,36,2,1);
const plug=rot(-17,20,34,box(13,19,14,14,K,1),box(15,21,10,10,W),box(17,24,2,3,K),box(21,24,2,3,K),
  box(11,29,18,13,K,3),box(13,30,14,10,W,2),box(18,40,4,8,W),line('M16 34H24',K,1.5));
export function vignette(index,blink=false) {
  const tilt=[-7,8,5,-2,-8][index];
  const portrait=at(20,2,g('scale(.6)',at(-94,0,chef({wink:index===3,tilt,look:.45,smile:index!==2,blink:blink?1:0}))));
  const prop=[book,glass(blink),book+pencil,dial,plug][index];
  let base=path('M3 44Q3 27 16 26L24 26 Q35 26 37 43Z',W,K,1.8)+path('M10 28 L20 33 L30 28 L27 43 L13 43Z',K);
  const arms=[0,1].map(j=>at(j?34:6,37,oval(0,0,4.7,4,W,K,1.5),box(-2,-2,1,2,K),box(1,-2,1,2,K))).join('');
  return base+portrait+prop+arms;
}
