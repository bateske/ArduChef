import test from 'node:test';
import assert from 'node:assert/strict';
import {packBook,unpackBook,inspectBook,tiers,recipeText,parseRecipe,crc32,ascii} from '../web/codec.js';

const card={title:'Toast',ingredients:['1 slice bread','1 tsp butter'],steps:['Toast.','Butter.'],source:'My notes'};
test('device conversion keeps amounts, degrees, attribution and section boundaries',()=>{
  assert.equal(ascii('2½  cups — 175°C'), '2 1/2 cups - 175 deg C');
  assert.equal(ascii('1⅕ cup, 1⁄4 tsp'), '1 1/5 cup, 1/4 tsp');
  assert.deepEqual(parseRecipe(recipeText(card)),card);
  assert.equal(recipeText(card,true).includes('notes'),false);
  for(const r of [{...card,title:' '},{...card,ingredients:[]},{...card,steps:['']},{...card,title:'a'.repeat(61)}])
    assert.throws(()=>recipeText(r));
  assert.throws(()=>recipeText({...card,steps:['a'.repeat(495)]},true),/495/);
});
test('absolute sizes include menu, library and paired save sectors',()=>{
  assert.deepEqual(tiers.map(t=>t.saveBytes/1024),[32,64,512,1024]);
  for(const t of tiers) assert.equal(t.saveBytes+t.capacity+40960,t.bytes);
});
test('ranked prefix is selected before alphabetizing. overflows require explicit fit mode',()=>{
  const rows=Array.from({length:300},(_,i)=>({...card,title:'Dish '+String(300-i).padStart(3,'0')}));
  assert.throws(()=>packBook(rows,{capacity:900}),/fit/);
  const {bytes,count,used}=packBook(rows,{capacity:900},true);
  assert.ok(count>0 && count<300 && used<=900);
  assert.deepEqual(unpackBook(bytes),rows.slice(0,count).reverse());
  assert.deepEqual(bytes,packBook(rows,{capacity:900},true).bytes);
});
test('both dictionary widths, zero second bytes and 24-bit offsets round-trip',()=>{
  const rows=Array.from({length:2100},(_,i)=>({...card,title:'Dish '+String(i).padStart(4,'0'),
    ingredients:Array.from({length:15},(_,j)=>'spices'+((j+i)%999)+' powder'),
    steps:['Chop the onion. Mix everything and serve.']}));
  const {bytes,words,used,raw}=packBook(rows,tiers[0]);
  assert.ok(words>512 && used>65535 && used<raw);
  assert.deepEqual(unpackBook(bytes),rows);
  const offset=new Uint8Array(bytes.length+5);offset.set(bytes,5);
  assert.equal(inspectBook(offset.subarray(5)).count,2100);
  assert.deepEqual(unpackBook(packBook([],tiers[0]).bytes),[]);
});
test('detect truncated, corrupted and ill-formed books',()=>{
  const {bytes,used}=packBook([card],tiers[0]);
  assert.throws(()=>inspectBook(bytes.subarray(0,bytes.length-1)));
  bytes[used-1]=1;
  assert.throws(()=>inspectBook(bytes));
  new DataView(bytes.buffer).setUint32(24,crc32(bytes.subarray(32,used)),true);
  assert.throws(()=>unpackBook(bytes));
  assert.equal(crc32(new TextEncoder().encode('123456789')),0xcbf43926);
});
