// ArduChef book v1. Shared by the offline editor, release tools and cart validator.
// Decoding on the AVR needs only two cursors (stream and current word).
export const tiers = [512, 1024, 8192, 16384].map(kib => ({
  label: kib === 512 ? '512 KiB' : (kib / 1024) + ' MiB',
  capacity: kib * 960 - 40960, saveBytes: kib * 64, bytes: kib * 1024
}));
export const MAX_SAVE = 495;
const encoder = new TextEncoder(), decoder = new TextDecoder();
const table = Uint32Array.from({length:256}, (_, v) => {
  for(let n = 0; n < 8; n++) v = (v >>> 1) ^ (v & 1 ? 0xedb88320 : 0);
  return v;
});
export function crc32(bytes) {
  let c = -1;
  for (let i = 0; i < bytes.length; i++) c = (c >>> 8) ^ table[(c ^ bytes[i]) & 255];
  return (c ^ -1) >>> 0;
}
export function ascii(str) {
  return String(str ?? '').replace(/[½¼¾⅐-⅞]/g, c => ' '+c)
    .replace(/°/g,' deg ').replace(/×/g,'x').replace(/[−–—]/g,'-').replace(/[“”]/g,'"')
    .replace(/[’‘]/g,"'").replace(/ß/g,'ss').replace(/œ/g,'oe').replace(/æ/g,'ae')
    .normalize('NFKD').replace(/⁄/g,'/').replace(/\p{M}/gu,'').replace(/\s+/g,' ').replace(/[^\x20-\x7e]/g,'?').trim();
}
export function recipeText(r, personal = false) {
  const title = ascii(r.title), items = (r.ingredients || []).map(ascii).filter(Boolean);
  const steps = (r.steps || []).map(ascii).filter(Boolean);
  if (!title || !items.length || !steps.length) throw Error('Add a title, ingredients and directions.');
  if (title.length > 60) throw Error('Shorten the title to 60 characters for Arduboy.');
  const credit = personal ? '' : ascii(r.source);
  const str = title + '\n' + items.join('\n') + '\n\n' + steps.join('\n') + (credit ? '\n\n' + credit : '');
  const max = personal ? MAX_SAVE : 8191;
  if (str.length > max) throw Error(title + ' needs ' + str.length + ' bytes. The limit is ' + max + '.');
  return str;
}
export function parseRecipe(s) {
  const [head, method, source, extra] = s.split('\n\n');
  const [title, ...ingredients] = head.split('\n');
  if (!title || !ingredients.length || !method || extra !== undefined) throw Error('Invalid recipe.');
  return {title, ingredients, steps: method.split('\n'), ...(source ? {source} : {})};
}
function view(a) { return new DataView(a.buffer, a.byteOffset, a.byteLength); }
function u24(a, i) { return a[i] | a[i+1] << 8 | a[i+2] << 16; }
// A movie occupies the end of the v1 padding, outside the recipe CRC. The
// 16-byte footer gives its length and CRC followed by a non-erased marker.
// Old books and freshly generated static books have no footer.
const movieMagic = 'ACMOVIE1', footerSize = 16;
export function inspectMovie(bytes) {
  const magic = decoder.decode(bytes.subarray(-movieMagic.length));
  const end = bytes.length - footerSize, v = view(bytes);
  if (magic !== movieMagic) {
    // Refuse an unknown version or damaged signature in the padding rather
    // than implicitly replacing the animation with a static book on export.
    if (end >= 32 && v.getUint32(12,true) <= end &&
        (magic.startsWith('ACMO') || magic.endsWith('VIE1')))
      throw Error('Damaged or unsupported FX intro marker.');
    return null;
  }
  if (end < 32 || v.getUint32(16,true) !== bytes.length) throw Error('Invalid FX intro partition.');
  const length = v.getUint32(end,true), used = v.getUint32(12,true);
  if (!length || used < 32 || used + length > end) throw Error('Invalid FX intro length.');
  const movie = bytes.subarray(end-length,end);
  if (crc32(movie) !== v.getUint32(end+4,true)) throw Error('Damaged FX intro checksum.');
  return movie;
}
export function inspectBook(a) {
  const v = view(a);
  if (a.length < 32 || decoder.decode(a.subarray(0,8)) !== 'ARDUCHEF' || a[8] !== 1 || a[9] !== 0)
    throw Error('Not an ArduChef v1 library.');
  const count = v.getUint16(10,true), used = v.getUint32(12,true), capacity = v.getUint32(16,true),
    saveBytes = v.getUint32(20,true), index = v.getUint32(28,true);
  if (a.length !== capacity || used > capacity || index < 32 || index > 65535 ||
      index + count*3 > used || capacity > 0xffffff || saveBytes % 8192 ||
      crc32(a.subarray(32, used)) !== v.getUint32(24,true)) throw Error('Damaged library or incorrect size.');
  let prev = index + count * 3 - 1;
  for (let i = 0; i < count; i++) {
    const pos = u24(a, index + i*3);
    if (pos <= prev || pos >= used) throw Error('Invalid recipe index.');
    prev = pos;
  }
  const movie = inspectMovie(a);
  return {count, used, capacity, saveBytes, index, movieBytes:movie ? movie.length+footerSize : 0};
}

// Each dictionary item is a plain NUL-terminated string. A high-bit
// byte selects one of 128 frequent words. 11..31 take an extra byte.
const chunks = /[a-zA-Z0-9]+(?:['/-][a-zA-Z0-9]+)*[.,:]? ?|[^a-zA-Z0-9]/g;
function train(strings, capacity) {
  const freq = new Map();
  let n = 0;
  for (const s of strings) {
    for (const w of s.match(chunks)) if (w.length >= 2 && w.length <= 31)
      freq.set(w, (freq.get(w) || 0) + 1);
    n += s.length;
    if (n > Math.min(capacity * 1.9, 6000000)) break;
  }
  const gain = ([w,f], cost) => (w.length - cost) * f - w.length - 3;
  const candidates = Array.from(freq).filter(e => gain(e,1) > 0).sort((a,b) => gain(b,1) - gain(a,1));
  const items = candidates.slice(0,128);
  const rest = candidates.slice(128).filter(e => gain(e,2) > 0).sort((a,b) => gain(b,2)-gain(a,2));
  let budget = 65535 - 32 - items.reduce((n,[w]) => n+w.length+3,0);
  for (const e of rest) {
    if (items.length === 5504 || budget < e[0].length+3) break;
    budget -= e[0].length+3;
    items.push(e);
  }
  return new Map(items.map(([w],i) => [w,i]));
}
export function packBook(recipes, {capacity, saveBytes=0, movie=null}, fit = false) {
  if (!Number.isInteger(capacity) || capacity < 32 || capacity > 0xffffff ||
      saveBytes % 8192 || saveBytes < 0 || capacity + saveBytes > 16777216) throw Error('Invalid book size.');
  if (movie !== null && (!(movie instanceof Uint8Array) || !movie.length)) throw Error('Invalid FX intro payload.');
  const movieBytes = movie ? movie.length + footerSize : 0;
  const limit = capacity - movieBytes;
  if (limit < 32) throw Error('The FX intro exceeds the available book space.');
  const a = new Uint8Array(capacity).fill(255), v = view(a);
  const strings = [];
  let total = 0;
  for (const recipe of recipes) {
    const s = recipeText(recipe);
    strings.push(s);
    total += s.length;
    if (total > 6000000 || total > limit * 2) break;
  }
  const dict = train(strings, limit);
  let index = 32 + dict.size*2;
  for (const [w,i] of dict) {
    if (index + w.length >= limit) throw Error('Dictionary too large for library.');
    v.setUint16(32+2*i, index, true);
    a.set(encoder.encode(w), index);
    index += w.length;
    a[index++] = 0;
  }
  let used = index, raw = 0;
  const records = [];
  for (let i=0; i<recipes.length; i++) {
    const s = strings[i] ?? recipeText(recipes[i]);
    const data = [];
    for (const w of s.match(chunks)) {
      const code = dict.get(w);
      if (code == null) {
        for (let j=0; j<w.length; j++) data.push(w.charCodeAt(j));
      } else if (code < 128) data.push(128+code);
      else data.push(11 + ((code-128) >> 8), (code-128) & 255);
    }
    data.push(0);
    if (used + data.length + 3 > limit || records.length === 65535) {
      if (fit) break;
      throw Error('Only ' + records.length + ' of ' + recipes.length + ' recipes fit. Remove some or choose a larger target.');
    }
    used += data.length+3;
    raw += s.length;
    records.push({title:s.slice(0,s.indexOf('\n')).toUpperCase(), data:Uint8Array.from(data)});
  }
  records.sort((a,b) => a.title < b.title ? -1 : a.title > b.title ? 1 : 0);
  let ptr = index + 3*records.length;
  for (let i=0; i<records.length; i++) {
    const ix = index + 3*i;
    a[ix] = ptr; a[ix+1] = ptr >> 8; a[ix+2] = ptr >> 16;
    a.set(records[i].data,ptr);
    ptr += records[i].data.length;
  }
  a.set(encoder.encode('ARDUCHEF')); a[8]=1; a[9]=0;
  v.setUint16(10,records.length,true);
  v.setUint32(12,used,true);
  v.setUint32(16,capacity,true);
  v.setUint32(20,saveBytes,true);
  v.setUint32(24,crc32(a.subarray(32,used)),true);
  v.setUint32(28,index,true);
  if (movie) {
    a.set(movie,limit);
    v.setUint32(capacity-footerSize,movie.length,true);
    v.setUint32(capacity-footerSize+4,crc32(movie),true);
    a.set(encoder.encode(movieMagic),capacity-movieMagic.length);
  } else if (used < capacity) a[capacity-1] = 0; // stop external cart compilers trimming blank pages
  return {bytes:a, count:records.length, used, raw, words:dict.size, movieBytes};
}
export function unpackBook(bytes) {
  const {count, index, used} = inspectBook(bytes);
  const v = view(bytes), dict = [];
  const malformed = () => {throw Error('Damaged dictionary or recipe.');};
  const first = index === 32 ? 32 : v.getUint16(32,true);
  if (first < 32 || first > index || first % 2 || first > 32+2*5504) malformed();
  for (let p=32; p<first; p+=2) {
    const from = v.getUint16(p,true);
    if (from < first || from >= index) malformed();
    const end = bytes.subarray(from,Math.min(index,from+32)).indexOf(0);
    if (end < 1) malformed();
    const s = decoder.decode(bytes.subarray(from,from+end));
    if (/[^\x20-\x7e]/.test(s)) malformed();
    dict.push(s);
  }
  const out = [];
  for (let i=0; i<count; i++) {
    const ix = index+3*i, end = i+1 === count ? used : u24(bytes,ix+3);
    let s='';
    if (bytes[end-1] !== 0) malformed();
    for (let p=u24(bytes,ix); p<end-1; p++) {
      const b=bytes[p];
      if (b===10 || b>=32 && b<127) s+=String.fromCharCode(b);
      else {
        if (b<11 || b===127 || b<32 && p+1>=end-1) malformed();
        const w = dict[b>=128 ? b-128 : 128+256*(b-11)+bytes[++p]];
        if (!w) malformed();
        s+=w;
      }
      if (s.length>8191) malformed();
    }
    out.push(parseRecipe(s));
  }
  return out;
}
