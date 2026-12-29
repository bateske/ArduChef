import test from 'node:test';
import assert from 'node:assert/strict';
import {packMovie,unpackMovie} from '../tools/reel.mjs';

const size=1024, frames=125, header=[65,70,1,frames];
function script(commands,used=1) {
  return Uint8Array.from([...header,...commands,...new Uint8Array(frames-used)]);
}
function roundTrip(raw) {
  const bytes=packMovie(raw);
  assert.deepEqual(unpackMovie(bytes),raw);
  return bytes;
}

test('AF1 retains stationary frames, with a black starting screen',()=>{
  assert.deepEqual(roundTrip(new Uint8Array(frames*size)),script([0]));
  const poster=new Uint8Array(frames*size);
  for(let i=0;i<poster.length;i++)poster[i]=(i*17)&255;
  const encoded=roundTrip(poster);
  assert.ok(encoded.length<=4+1040+frames-1);
  assert.deepEqual(encoded.subarray(-124),new Uint8Array(124));
});

test('AF1 handles noisy frames with more than 64 KiB of reel history',()=>{
  const raw=new Uint8Array(frames*size);
  let seed=53417;
  for(let i=0;i<raw.length;i++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    raw[i]=seed>>>24;
  }
  raw.set(raw.subarray(0,1024),64*size);
  assert.ok(roundTrip(raw).length>65535);
});

test('AF1 in-place movement across OLED pages reconstructs every byte',()=>{
  const raw=new Uint8Array(frames*size);
  for(let t=0;t<frames;t++) {
    for(let i=0;i<1024;i++) {
      const x=(i%128+Math.abs(t-60))%128;
      if(x>40&&x<92)raw[t*size+i]=((x*71)^(i>>7)*43)&255;
    }
  }
  const bytes=roundTrip(raw);
  assert.ok(bytes.length<raw.length/6);
  assert.deepEqual(packMovie(raw),bytes);
});

test('AF1 reads filled spans, overlapping old/new moves and earlier literals',()=>{
  const movie=script([
    69,1,2,3,4,5,6, 160, 192,42, 128, 0,
    208,2, 210,254, 0,
    226,16,0, 0
  ],3);
  const result=unpackMovie(movie);
  assert.deepEqual([...result.slice(0,13)],[1,2,3,4,5,6,255,255,42,42,42,0,0]);
  assert.deepEqual([...result.slice(size,size+8)],[3,4,5,4,5,4,5,6]);
  assert.deepEqual([...result.slice(2*size,2*size+6)],[1,2,3,4,5,6]);
});

test('AF1 rejects bad dimensions, truncated operands and out-of-range moves',()=>{
  assert.throws(()=>packMovie(new Uint8Array(1024)),/125/);
  const last=new Uint8Array(124);
  const valid=script([0]);
  for(const invalid of [
    valid.slice(1),valid.slice(0,-1),Uint8Array.from([...valid,0]),
    script([208,255,0]), script([224,0,0,0]),
    script([...new Array(16).fill(63),31,0]),
    script([...new Array(16).fill(63),208,16,0]),
    script([...last,67,1,2],frames),script([...last,192],frames),
    script([...last,224,1],frames)
  ])assert.throws(()=>unpackMovie(invalid),/Invalid AF1/);
});
