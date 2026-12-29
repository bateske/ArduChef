import {W,K,N,at,rot,path,g,box} from './ink.mjs';
// Two custom brush-lettered words. A baseline that rises to the right, a
// teardrop cut in the C, and a long return from the f under the whole name.
export function ardu(){
  return rot(-5,31,14,g('translate(9 3) scale(.84 .86) skewX(-12)',
    path('M-1 21 L8 2 Q10 0 16 1 L19 21 L13 21 L12 16 L7 16 L5 21Z M8 12 L12 12 L12 5Z'),
    path('M-3 17 Q2 11 16 12 L17 15 Q5 14 -3 17Z'),
    at(1,0,path('M20 21 L20 8 Q23 7 25 7 L25 10 Q28 6 32 7 L31 12 Q27 10 25 15 L25 21Z')),
    at(3.6,0,path('M46 0 L46 21 L41 21 L41 19 Q38 22 35 21 Q29 21 31 13 Q33 5 40 8 L40 1Z M40 11 Q37 10 36 14 Q35 19 38 18 Q41 16 40 11Z')),
    at(4.7,0,path('M48 8 L53 7 L53 16 Q53 19 56 16 L56 8 L61 7 L61 21 L56 21 L56 19 Q54 22 50 21 Q47 21 48 15Z'))
  ));
}
export function chefWord(){
  return rot(-6,30,34,g('translate(8 24) scale(.86 .92) skewX(-11)',
    path('M14 10 C21 2 6 4 7 15 Q8 22 20 14 Q19 22 10 22 C-7 22 0 -2 15 0 C24 0 24 13 14 10Z'),
    at(1.4,0,path('M22 1 L28 0 L27 10 Q31 6 34 8 Q35 9 35.5 13 L35 21 L29 21 L30 13 Q27 11 27 16 L26 21 L20 21Z')),
    at(3.3,0,path('M51 16 Q48 23 40 21 C33 19 37 7 46 7 C54 7 51 16 42 16 Q43 20 51 16Z M41 14 Q47 13 47 9.6 Q43 9 41 14Z')),
    at(4,0,path('M51 10 L53 10 Q54 -1 64 1 L63 5 Q59 4 59 9 L64 9 L63 13 L58 13 L57 20 Q56 27 52 27 Q21 25 7 27 Q18 23 49 23 Q52 23 52 14 L50 14Z'))
  ));
}
const letters={
  A:[14,17,17,31,17,17,17], C:[15,16,16,16,16,16,15], D:[30,17,17,17,17,17,30],
  E:[31,16,16,30,16,16,31], G:[15,16,16,23,17,17,14], H:[17,17,17,31,17,17,17],
  I:[14,4,4,4,4,4,14],K:[17,18,20,24,20,18,17], N:[17,25,25,21,19,19,17],
  O:[14,17,17,17,17,17,14],P:[30,17,17,30,16,16,16],R:[30,17,17,30,20,18,17],
  S:[15,16,16,14,1,1,30],T:[31,4,4,4,4,4,4],W:[17,17,17,21,21,21,10],
  '>':[0,4,2,31,2,4,0], 'v':[4,4,4,21,14,4,0],' ':[]
};
export function prompt(id='A START'){
  let out='';
  for(const [i,c] of Array.from(id).entries()){
    const key=i===0&&id[0]==='A';
    if(key)out+=box(8,52,11,11,W,4);
    for(const [y,bits] of letters[c].entries())for(let x=0;x<5;x++)
      if(bits&(16>>x))out+=box(x+11+i*7,54+y,1,1,key?K:W);
  }
  return out;
}
