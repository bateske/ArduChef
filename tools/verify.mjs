// Verify release data, packed subsets, cart geometry, and byte-identical saves.
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {createHash} from 'node:crypto';
import {inspectCart} from '../web/cart.js';
import {intro,cover} from '../web/art.js';
import {unpackMovie} from './reel.mjs';
import {inspectMovie, inspectBook, unpackBook, tiers, recipeText} from '../web/codec.js';
import {readHex} from './cart-build.mjs';

assert.ok(read('art/title.raw').equals(Uint8Array.from(cover)));
assert.ok(read('art/intro.raw').equals(unpackMovie(intro)));
const catalog=read('data/recipes.jsonl','utf8').trim().split('\n').map(JSON.parse);
const releases=JSON.parse(read('build/manifest.json'));
assert.equal(releases.length,5);
for(const [i,meta] of releases.entries()) {
  const prefix='build/'+meta.name+'/'+meta.name;
  const code=Buffer.from(readHex(read(prefix+'.hex','utf8')));
  assert.equal(code.length,meta.flash);
  assert.ok(meta.flash<=28672 && meta.ram<2560);
  assert.ok(code.includes(read('art/title.raw')));
  assert.ok(code.includes(read('art/menu.raw').subarray(0,i?2400:240)));
  let book;
  if(!i) {
    const offset=code.indexOf('ARDUCHEF\x01\x00','ascii');
    assert.ok(offset>0);
    book=code.subarray(offset,offset+meta.capacity);
  } else {
    const chip=read(prefix+'-cart.bin');
    const {capacity,saveBytes,bytes}=tiers[i-1];
    assert.equal(chip.length,bytes);
    const info=inspectCart(chip);
    assert.equal(info.capacity,capacity);
    assert.equal(info.saveBytes,saveBytes);
    assert.deepEqual(chip.subarray(info.saveOffset,info.saveOffset+saveBytes),read(prefix+'-save.bin'));
    code.set(chip.subarray(info.code+20,info.code+28),20);
    assert.deepEqual(chip.subarray(info.code,info.code+code.length),code);
    assert.deepEqual(chip.subarray(info.slot+256,info.slot+1280),read('art/title.raw'));
    book=info.data;
    assert.ok(read('art/intro.raw').equals(unpackMovie(inspectMovie(book))), 'FX frames must match the animation');
    assert.deepEqual(book,read(prefix+'-data.bin'));
  }
  assert.equal(inspectBook(book).used,meta.used);
  assert.equal(inspectBook(book).movieBytes,meta.movieBytes);
  const cards=unpackBook(book);
  assert.equal(cards.length,meta.count);
  assert.deepEqual(cards.map(r=>recipeText(r)).sort(),catalog.slice(0,meta.count).map(r=>recipeText(r)).sort());
  console.log(meta.name,meta.count,'records match the ranked catalog');
}
assert.equal(releases.at(-1).count,catalog.length);
for(const line of read('build/SHA256SUMS.txt','utf8').trim().split('\n')) {
  const [digest,file]=line.split('  ');
  assert.equal(createHash('sha256').update(read('build/'+file)).digest('hex'),digest);
}
console.log('SHA-256 checks passed.');
