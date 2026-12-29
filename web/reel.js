// Shared AF1 playback format. The opcode list lives in tools/reel.mjs.
const size=1024, frames=125, header=[65,70,1,frames];
const maxLength=header.length+frames*(size+size/64);

export const spec={size,frames,header,maxLength};

export function unpackMovie(payload) {
  const bad=()=>{throw Error('Invalid AF1 reel.');};
  if(!(payload instanceof Uint8Array)||payload.length>maxLength||
      header.some((v,i)=>payload[i]!==v))bad();
  let p=header.length;
  function take(n) {
    if(p+n>payload.length)bad();
    const start=p;p+=n;return start;
  }
  const screen=new Uint8Array(size), output=new Uint8Array(size*frames);
  for(let f=0;f<frames;f++) {
    const start=p;
    for(let i=0;i<size;) {
      const addr=take(1), op=payload[addr];
      if(!op)break;
      const n=op<64?op:op<128?(op&63)+1:op<192?(op&31)+2:op<224?(op&15)+3:(op&31)+4;
      if(i+n>size)bad();
      if(op>=224) {
        const offset=take(2), at=addr-(payload[offset]|payload[offset+1]<<8);
        if(at<header.length || at+n>start)bad();
        screen.set(payload.subarray(at,at+n),i);
      } else if(op>=208) {
        const at=i+(payload[take(1)]<<24>>24);
        if(at<0 || at+n>size)bad();
        screen.copyWithin(i,at,at+n);
      } else if(op>=192)screen.fill(payload[take(1)],i,i+n);
      else if(op>=128)screen.fill(op&32?255:0,i,i+n);
      else if(op>=64) {
        const at=take(n);screen.set(payload.subarray(at,at+n),i);
      }
      i+=n;
    }
    output.set(screen,f*size);
  }
  if(p!==payload.length)bad();
  return output;
}
