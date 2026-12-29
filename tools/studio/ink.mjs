// OLED storyboard primitives. Work at six times final resolution and integrate
// coverage before the single black/white decision. All coordinates in OLED px.
import {createRequire} from 'node:module';
const sharp=createRequire(import.meta.url)('sharp');
export const W='white',K='black',N='none';
export const mix=(a,b,x)=>a+(b-a)*x;
export const t=(u,a=0,b=1)=>Math.max(0,Math.min(1,(u-a)/(b-a)));
export const ease=(u,a,b)=>{const x=t(u,a,b);return x*x*(3-2*x);};
export const {sin,cos,PI,abs}=Math;
export const g=(transform,...shapes)=>'<g transform="'+transform+'">'+shapes.join('')+'</g>';
export const at=(x,y,...shapes)=>g('translate('+x+' '+y+')',...shapes);
export const rot=(a,x,y,...shapes)=>g('rotate('+a+' '+x+' '+y+')',...shapes);
export const scale=(z,x,y,...shapes)=>at(x,y,g('scale('+z+')',at(-x,-y,...shapes)));
const stroke=(c,w)=>c===N?'':' stroke="'+c+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"';
export const path=(d,f=W,c=N,w=1)=>'<path d="'+d+'" fill="'+f+'" fill-rule="evenodd"'+stroke(c,w)+'/>';
export const line=(d,c=K,w=1.3)=>path(d,N,c,w);
export const oval=(x,y,a,b,f=W,c=N,w=1)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+a+'" ry="'+b+'" fill="'+f+'"'+stroke(c,w)+'/>';
export const disc=(x,y,r,...ink)=>oval(x,y,r,r,...ink);
export const star=(x,y,r)=>at(x,y,g('scale('+r/5+')',path('M0 -6 Q.7 -.8 5 0 Q.7 .8 0 6 Q-.7 .8 -5 0 Q-.7 -.8 0 -6Z')));
export const box=(x,y,w,h,color=W,r=0)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+color+'"/>';
export async function draw(shapes){
  const full='<svg xmlns="http://www.w3.org/2000/svg" width="768" height="384" viewBox="0 0 128 64">'+box(0,0,128,64,K)+shapes+'</svg>';
  const b=await sharp(Buffer.from(full)).removeAlpha().greyscale().raw().toBuffer();
  const buf=Buffer.alloc(1024);
  for(let i=0;i<8192;i++){
    let v=0,p=((i>>7)*768+(i&127))*6;
    for(let y=0;y<6;y++,p+=768)for(let x=0;x<6;x++)v+=b[p+x];
    if(v>=128*36)buf[(i>>10)*128+(i&127)]|=1<<((i>>7)&7);
  }
  return buf;
}
export function proof(raw,path,zoom=6,cols=1){
  const n=raw.length/1024, rows=Math.ceil(n/cols), gap=n===1?0:2;
  const width=cols*(128+gap)-gap,height=rows*(64+gap)-gap;
  const pix=Buffer.alloc(width*height,75);
  for(let i=0;i<n;i++)for(let y=0;y<64;y++)for(let x=0;x<128;x++){
    const p=(Math.floor(i/cols)*(64+gap)+y)*width+(i%cols)*(128+gap)+x;
    pix[p]=(raw[i*1024+(y>>3)*128+x]&(1<<(y&7)))?255:0;
  }
  return sharp(pix,{raw:{width,height,channels:1}}).resize(width*zoom,height*zoom,{kernel:'nearest'}).png().toFile(path);
}
