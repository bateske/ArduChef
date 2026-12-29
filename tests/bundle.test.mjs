import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {crc32, inflateRawSync, inflateSync} from 'node:zlib';
import {bundle} from '../tools/bundle.mjs';

function unzip(bytes) {
  const end = bytes.subarray(-22);
  assert.equal(end.readUInt32LE(),0x06054b50);
  const count = end.readUInt16LE(10);
  let p = end.readUInt32LE(16);
  assert.equal(p + end.readUInt32LE(12),bytes.length - 22);
  const files = new Map();
  for (let i = 0; i < count; ++i) {
    assert.equal(bytes.readUInt32LE(p),0x02014b50);
    const size = bytes.readUInt32LE(p+20), length = bytes.readUInt16LE(p+28);
    const offset = bytes.readUInt32LE(p+42);
    const filename = bytes.toString('utf8',p+46,p+46+length);
    assert.equal(bytes.readUInt32LE(offset),0x04034b50);
    assert.equal(bytes.readUInt16LE(offset+8),8);
    assert.equal(bytes.toString('utf8',offset+30,offset+30+length),filename);
    assert.deepEqual(bytes.subarray(offset+4,offset+30),bytes.subarray(p+6,p+32));
    const start = offset + 30 + length;
    const data = inflateRawSync(bytes.subarray(start,start+size));
    assert.equal(data.length,bytes.readUInt32LE(p+24));
    assert.equal(crc32(data),bytes.readUInt32LE(p+16));
    assert.equal(files.has(filename),false);
    files.set(filename,data);
    p += 46 + length;
  }
  assert.equal(p,bytes.length-22);
  return files;
}

function checkArt(png,art) {
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  const chunks = {};
  for (let at = 8; at < png.length;) {
    const len = png.readUInt32BE(at);
    const type = png.toString('ascii',at+4,at+8);
    chunks[type] = png.subarray(at+8,at+8+len);
    assert.equal(crc32(png.subarray(at+4,at+8+len)),png.readUInt32BE(at+8+len));
    at += len + 12;
  }
  assert.equal(chunks.IHDR.toString('hex'),'00000080000000400100000000');
  assert.equal(chunks.IEND.length,0);
  const pixels = inflateSync(chunks.IDAT);
  assert.equal(pixels.length,64*17);
  for (let i=0;i<art.length;++i) {
    const x = i%128;
    let byte = 0;
    for (let bit=0;bit<8;++bit) {
      const y = (i >> 7)*8+bit;
      assert.equal(pixels[y*17],0);
      if (pixels[y*17+1+(x>>3)] & (128 >> (x%8))) byte |= 1<<bit;
    }
    assert.equal(byte,art[i]);
  }
}

for (const fx of [false,true]) {
  const name = fx ? 'ArduChef-FX-512KiB' : 'ArduChef-Classic';
  test(name + ' .arduboy carries reproducible binaries, OLED art and credits', t => {
    const root = mkdtempSync(join(tmpdir(),'arduchef-package-'));
    t.after(() => rmSync(root,{recursive:true}));
    mkdirSync(join(root,name));
    const path = join(root,name,name);
    const art = Uint8Array.from({length:1024},(_,i) => (i*173 + (i>>7)) & 255);
    const meta = {name,count:7,capacity:440*1024,saveBytes:32*1024};
    const hex = ':00000001FF\r\n';
    const data = Buffer.alloc(meta.capacity,42), save = Buffer.alloc(meta.saveBytes,255);
    save[save.length-1] = 0;
    writeFileSync(path+'.hex',hex);
    if (fx) {
      writeFileSync(path+'-data.bin',data);
      writeFileSync(path+'-save.bin',save);
      assert.throws(()=>bundle(path,{...meta,saveBytes:1},true,art),/partition size/);
    }
    assert.throws(()=>bundle(path,meta,fx,art.slice(1)),/OLED/);
    const output = bundle(path,meta,fx,art);
    assert.equal(output,join(root,name+'.arduboy'));
    const bytes = readFileSync(output);
    bundle(path,meta,fx,art);
    assert.deepEqual(readFileSync(output),bytes);
    const files = unzip(bytes);
    const info = JSON.parse(files.get('info.json'));
    assert.equal(info.schemaVersion,4);
    assert.equal(info.author,'ArduChef');
    assert.match(info.license,/MIT for original ArduChef code only/);
    assert.deepEqual(files.get('LICENSE'),readFileSync('LICENSE'));
    assert.equal(info.binaries.length,1);
    const [binary] = info.binaries;
    assert.equal(binary.device,fx ? 'ArduboyFX' : 'Arduboy');
    assert.equal(files.get(binary.filename).toString(),hex);
    checkArt(files.get(binary.cartimage),art);
    assert.equal(files.has('Arduboy2-LICENSE.txt'),true);
    assert.equal(files.has('DabFX-LICENSE.txt'),true);
    assert.deepEqual(files.get('credits.json'),readFileSync('data/credits.json'));
    if (existsSync('docs/SOURCES.md')) assert.deepEqual(files.get('SOURCES.md'),readFileSync('docs/SOURCES.md'));
    if (fx) {
      assert.deepEqual(files.get(binary.flashdata),data);
      assert.deepEqual(files.get(binary.flashsave),save);
    } else {
      assert.equal('flashdata' in binary,false);
      assert.equal('flashsave' in binary,false);
      assert.ok([...files.keys()].every(f => !f.endsWith('.bin')));
    }
  });
}
