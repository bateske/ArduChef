import test from 'node:test';
import assert from 'node:assert/strict';
import {crc32, inspectBook, inspectMovie, packBook, tiers, unpackBook} from '../web/codec.js';
import {inspectCart, patchCart} from '../web/cart.js';
import {buildCart} from '../tools/cart-build.mjs';

const card={title:'Tea',ingredients:['Water','Tea leaves'],steps:['Steep.']};
// An opaque, deliberately non-page-aligned payload larger than a 16-bit offset.
const movie=Uint8Array.from({length:68351},(_,i)=>(i*37+11)&255);
const footer=16;

test('animated books report recipe and film sizes separately and preserve v1 recipe bytes',()=>{
  const profile=tiers[0], plain=packBook([card],profile);
  assert.equal(inspectMovie(plain.bytes),null);
  assert.equal(inspectBook(plain.bytes).movieBytes,0);
  const legacy=plain.bytes.slice();
  legacy[legacy.length-1]=255;
  assert.deepEqual(unpackBook(legacy),[card]);
  const film=packBook([card],{...profile,movie});
  const end=profile.capacity-footer;
  assert.equal(film.used,plain.used);
  assert.deepEqual(film.bytes.subarray(0,end-movie.length),plain.bytes.subarray(0,end-movie.length));
  assert.equal(film.movieBytes,movie.length+footer);
  assert.equal(inspectBook(film.bytes).movieBytes,film.movieBytes);
  const v=new DataView(film.bytes.buffer);
  assert.equal(v.getUint32(end,true),movie.length);
  assert.equal(v.getUint32(end+4,true),crc32(movie));
  assert.equal(new TextDecoder().decode(film.bytes.subarray(end+8)),'ACMOVIE1');
  assert.deepEqual(inspectMovie(film.bytes),movie);
  assert.deepEqual(unpackBook(film.bytes),[card]);
});

test('exact and overflow fits keep the intro fixed and the recipe prefix intact',()=>{
  const size=packBook([card],{capacity:512}).used;
  const exact={capacity:size+movie.length+footer,movie};
  const packed=packBook([card],exact);
  assert.equal(packed.used+packed.movieBytes,packed.bytes.length);
  assert.deepEqual(unpackBook(packed.bytes),[card]);
  const tiny={...exact,capacity:exact.capacity-1};
  assert.throws(()=>packBook([card],tiny),/recipes fit/);
  const empty=packBook([card],tiny,true);
  assert.deepEqual(unpackBook(empty.bytes),[]);
  assert.deepEqual(inspectMovie(empty.bytes),movie);
  assert.throws(()=>packBook([],{movie,capacity:movie.length+footer+31},true),/intro/);
  for(const invalid of [[],new Uint8Array(0),'abc'])
    assert.throws(()=>packBook([],{...tiers[0],movie:invalid},true),/intro/);
  const cards=Array.from({length:400},(_,i)=>({...card,title:'Tea '+String(i).padStart(3,'0')}));
  const prefix=packBook(cards,{capacity:movie.length+footer+1024,movie},true);
  assert.ok(prefix.count>0 && prefix.count<cards.length);
  assert.deepEqual(unpackBook(prefix.bytes),cards.slice(0,prefix.count));
  assert.deepEqual(inspectMovie(prefix.bytes),movie);
});

test('damaged movie, invalid footer or recipe overlap stops editing',()=>{
  const {bytes,used}=packBook([card],{...tiers[0],movie});
  for(const change of [
    a=>{a[a.length-footer-1]^=1;},
    a=>{a[a.length-footer+4]^=1;},
    a=>{a[a.length-1]^=1;},
    a=>{a[a.length-8]^=1;},
    a=>new DataView(a.buffer).setUint32(a.length-footer,0,true),
    a=>new DataView(a.buffer).setUint32(a.length-footer,a.length-footer-used+1,true)
  ]) {
    const bad=bytes.slice();
    change(bad);
    assert.throws(()=>inspectMovie(bad),/intro/);
    assert.throws(()=>unpackBook(bad),/intro/);
  }
});

test('opening and editing an animated cart preserves its intro at the exact same offset',async()=>{
  const profile=tiers[0];
  const initial=packBook([card],{...profile,movie});
  const original=await buildCart(new Uint8Array(16738),initial.bytes,new Uint8Array(profile.saveBytes).fill(0xb3));
  const slot=inspectCart(original);
  const embedded=inspectMovie(slot.data);
  assert.equal(embedded.buffer,original.buffer);
  assert.equal(embedded.byteOffset,slot.offset+profile.capacity-footer-movie.length);
  const changed={...card,title:'Afternoon tea'};
  const updated=packBook([changed],{...profile,movie:embedded});
  const edited=await patchCart(original,updated.bytes);
  const after=inspectCart(edited);
  assert.deepEqual(unpackBook(after.data),[changed]);
  assert.deepEqual(edited.subarray(embedded.byteOffset),original.subarray(embedded.byteOffset));
  assert.deepEqual(inspectMovie(after.data),movie);
});
