// Deterministic, dependency-free .arduboy packages (schema 4).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { deflateRawSync, deflateSync } from 'node:zlib';
import { crc32 } from '../web/codec.js';

function pngChunk(type, data) {
  const chunk = Buffer.alloc(data.length + 12);
  chunk.writeUInt32BE(data.length);
  chunk.write(type, 4, 4, 'ascii');
  chunk.set(data, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
  return chunk;
}

function cartPng(art) {
  if (art.length !== 1024) throw new Error('Cart image requires 1024 OLED bytes.');
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(128);
  ihdr.writeUInt32BE(64, 4);
  ihdr[8] = 1; // one-bit grayscale
  // OLED pages run vertically, LSB first. PNG scanlines run horizontally,
  // MSB first, and each starts with a zero (no filter).
  const scanlines = Buffer.alloc(17 * 64);
  for (let y = 0; y < 64; ++y) {
    for (let x = 0; x < 128; ++x) {
      const lit = (art[(y >> 3) * 128 + x] >> (y & 7)) & 1;
      scanlines[y * 17 + 1 + (x >> 3)] |= lit << (7 - (x & 7));
    }
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(scanlines, {level:9})),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

// Small ZIP32 archives with known entry sizes, no descriptors or extra fields.
export function zip(files) {
  const payload = [], directory = [];
  let offset = 0;
  for (const [name, bytes] of files) {
    const filename = Buffer.from(name);
    const compressed = deflateRawSync(bytes, {level:9});
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x800, 6); // UTF-8 filenames
    header.writeUInt16LE(8, 8); // DEFLATE
    header.writeUInt16LE(0x21, 12); // fixed DOS date 1980-01-01
    header.writeUInt32LE(crc32(bytes), 14);
    header.writeUInt32LE(compressed.length, 18);
    header.writeUInt32LE(bytes.length, 22);
    header.writeUInt16LE(filename.length, 26);
    payload.push(header, filename, compressed);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50);
    entry.writeUInt16LE(20, 4);
    header.copy(entry, 6, 4);
    entry.writeUInt32LE(offset, 42);
    directory.push(entry, filename);
    offset += header.length + filename.length + compressed.length;
  }
  const index = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(index.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...payload, index, end]);
}

export function bundle(path, meta, fx, art) {
  const {name, count, capacity, saveBytes} = meta;
  const title = name.replaceAll('-', ' ');
  const binary = {device:fx ? 'ArduboyFX' : 'Arduboy', title, filename:name+'.hex', cartimage:'cart.png'};
  const slots = fx ? saveBytes / 1024 : 2;
  const info = {
    schemaVersion:4, title, version:'1.1', author:'ArduChef', genre:'Utility',
    description:count+' recipes, a kitchen timer and '+slots+' personal recipe slots. A selects and B returns. Use USB sync to exchange recipes.',
    license:'MIT for original ArduChef code only. See SOURCES.md, credits.json and the included licenses for other terms.',
    contributors:[], binaries:[binary]
  };
  const files = [[binary.filename,readFileSync(path+'.hex')], ['cart.png',cartPng(art)]];
  if (fx) {
    const data = readFileSync(path+'-data.bin'), save = readFileSync(path+'-save.bin');
    if (data.length !== capacity || save.length !== saveBytes) throw new Error('FX partition size mismatch.');
    binary.flashdata = name+'-data.bin';
    binary.flashsave = name+'-save.bin';
    files.push([binary.flashdata, data], [binary.flashsave, save]);
  }
  files.unshift(['info.json',Buffer.from(JSON.stringify(info,null,2)+'\n')]);
  files.push(
    ['LICENSE',readFileSync('LICENSE')],
    ['Arduboy2-LICENSE.txt',readFileSync('deps/Arduboy2-master/LICENSE.txt')],
    ['DabFX-LICENSE.txt',readFileSync('deps/DabFX-LICENSE.txt')],
    ['credits.json',readFileSync('data/credits.json')]
  );
  for (const file of ['docs/SOURCES.md','deps/GPL-2.txt','deps/LGPL-2.txt','deps/LGPL-2.1.txt']) {
    if (existsSync(file)) files.push([file.split('/').at(-1),readFileSync(file)]);
  }
  const output = join(dirname(dirname(path)),name+'.arduboy');
  writeFileSync(output,zip(files));
  return output;
}
