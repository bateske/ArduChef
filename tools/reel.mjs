// AF1. Each picture is 8 OLED pages, 128 bytes per page. The AVR updates
// the existing screen in place. Bytes before the cursor belong to the new
// frame, bytes at and after it still belong to the preceding one.
//
//   00         keep the rest of the picture
//   01..3f     keep 1..63 bytes
//   40..7f     literal 1..64 bytes
//   80..bf     fill 2..33 with 00 or FF (bit 5)
//   c0..cf     fill 3..18 with the next byte
//   d0..df     move 3..18 from a signed byte offset in the screen
//   e0..ff     copy 4..35 from earlier on the reel, u16 LE distance
// Reaching byte 1024 also completes a picture. The envelope's CRC and
// allocation live in the book footer, outside this stream.
import {spec} from '../web/reel.js';
export {unpackMovie} from '../web/reel.js';
const {size,frames,header,maxLength}=spec;

function key(a,p) {
  const v=a[p]|a[p+1]<<8|a[p+2]<<16|a[p+3]<<24;
  return Math.imul(v,0x9e3779b1)>>>16;
}

export function packMovie(raw) {
  if(!(raw instanceof Uint8Array) || raw.length!==size*frames)
    throw Error('Expected 125 native 1024-byte OLED frames.');
  const out=new Uint8Array(maxLength);
  out.set(header);
  const prev=new Int32Array(maxLength), head=new Int32Array(65536).fill(-1);
  const cost=new Uint16Array(size+1), lengths=new Uint16Array(size);
  const tags=new Uint8Array(size), args=new Uint16Array(size);
  const black=new Uint8Array(size);
  let used=header.length, seen=header.length;
  for(let f=0; f<frames; f++) {
    const src=raw.subarray(f*size,f*size+size);
    const old=f?raw.subarray((f-1)*size,f*size):black;
    // A copy source must be on the chip before the current frame. No
    // decoded history buffer is needed for repeated backgrounds and poses.
    while(seen+4<=used) {
      const hash=key(out,seen);
      prev[seen]=head[hash]; head[hash]=seen++;
    }
    // Pick the least expensive command sequence for each remaining suffix.
    let keep=0, run=0;
    for(let i=size-1;i>=0;i--) {
      keep=src[i]===old[i]?keep+1:0;
      run=src[i]===src[i+1]?run+1:1;
      const left=size-i;
      if(keep===left) {
        cost[i]=1; lengths[i]=left; tags[i]=0;
        continue;
      }
      let best=65535, tag=0, len=0, arg=0;
      for(let n=Math.min(keep,63);n;n--) {
        const c=1+cost[i+n];
        if(c<best) {best=c;tag=n;len=n;}
      }
      const binary=src[i]===0 || src[i]===255;
      for(let n=Math.min(run,binary?33:18);n>=(binary?2:3);n--) {
        const c=(binary?1:2)+cost[i+n];
        if(c<best) {
          best=c;len=n;arg=src[i];
          tag=binary?(src[i]?160:128)+n-2:192+n-3;
        }
      }
      for(let n=Math.min(left,64);n;n--) {
        const c=1+n+cost[i+n];
        if(c<best) {best=c;tag=64+n-1;len=n;}
      }
      // A short displacement often describes a sideways camera move.
      // Match across the old/new boundary exactly as memmove will see it.
      const local=Math.min(left,18);
      let matched=Math.max(keep,run,2);
      if(matched<local) {
        const end=Math.min(size-3,i+127);
        for(let at=Math.max(0,i-128);at<=end;at++) {
          if((at<i?src:old)[at]!==src[i])continue;
          let n=1;
          while(n<local && at+n<size && (at+n<i?src:old)[at+n]===src[i+n])n++;
          for(let q=matched+1;q<=n;q++) {
            const c=2+cost[i+q];
            if(c<best) {best=c;tag=208+q-3;len=q;arg=(at-i)&255;}
          }
          matched=Math.max(matched,n);
          if(matched===local)break;
        }
      }
      const remote=Math.min(left,35);
      matched=Math.min(18,matched);
      matched=Math.max(matched,3,keep,binary?run:0);
      if(matched<remote) {
        let depth=0;
        for(let at=head[key(src,i)];at>=0 && used-at+1040<=65535 && ++depth<=40;at=prev[at]) {
          let n=0;
          while(n<remote && at+n<used && out[at+n]===src[i+n])n++;
          for(let q=matched+1;q<=n;q++) {
            const c=3+cost[i+q];
            if(c<best) {best=c;tag=224+q-4;len=q;arg=at;}
          }
          matched=Math.max(matched,n);
          if(matched===remote)break;
        }
      }
      cost[i]=best; lengths[i]=len; tags[i]=tag;
      // Recompute distant references at emission because the stream position
      // depends on how the optimal prefix was encoded.
      args[i]=tag>=224?used-arg:arg;
    }
    const start=used;
    for(let i=0;i<size;i+=lengths[i]) {
      const op=tags[i], n=lengths[i];
      out[used++]=op;
      if(op>=224) {
        const d=used-1-start+args[i];
        if(d>65535)throw Error('Reel reference exceeds window.');
        out[used++]=d;out[used++]=d>>8;
      } else if(op>=192) out[used++]=args[i];
      else if(op>=64 && op<128) {out.set(src.subarray(i,i+n),used);used+=n;}
    }
  }
  return out.slice(0,used);
}
