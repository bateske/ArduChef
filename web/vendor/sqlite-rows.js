// ArduChef's read-only SQLite 3 table scanner. No SQL execution or WASM.
// Layout and overflow rules: https://sqlite.org/fileformat2.html sections 1.6, 2.1.
// Only ordinary rowid tables with recipe text in the same row are supported.
function check(valid) {
  if (!valid) throw new Error('Damaged or unsupported SQLite database. Try a CSV export.');
}

function varint(view, cursor) {
  let value = 0;
  for (let i = 0; i < 8; ++i) {
    const b = view.getUint8(cursor.pos++);
    value = value * 128 + (b & 127);
    if (b < 128) return value;
  }
  // Only unused rowids can exceed JS safe integer range here.
  return value * 256 + view.getUint8(cursor.pos++);
}

function record(view, decoder) {
  const fields = [];
  const cursor = {pos: 0};
  const header = varint(view, cursor);
  let body = header;
  check(header >= cursor.pos && header <= view.byteLength);
  while (cursor.pos < header) {
    const type = varint(view, cursor);
    const length = type < 12 ? [0,1,2,3,4,6,8,8,0,0][type] : Math.floor((type - 12) / 2);
    check(body + length <= view.byteLength && cursor.pos <= header && fields.length < 32768);
    let value = null;
    if (type >= 13 && type % 2) {
      value = decoder.decode(new Uint8Array(view.buffer, view.byteOffset + body, length));
    } else if (type >= 1 && type <= 6) {
      value = view.getInt8(body);
      for (let j = 1; j < length; ++j) value = value * 256 + view.getUint8(body + j);
    } else if (type === 7) value = view.getFloat64(body);
    else if (type === 8 || type === 9) value = type - 8;
    // Ignore binary columns such as embeddings and photos.
    fields.push(value);
    body += length;
  }
  check(body === view.byteLength);
  return fields;
}

// Read only the first identifier in each column declaration. Skip table
// constraints, comments, type parameters, checks and quoted SQL literals.
function columnNames(sql) {
  check(typeof sql === 'string' && !/\b(?:GENERATED|VIRTUAL|WITHOUT\s+ROWID)\b/i.test(sql));
  const tokens = /--[^\n]*|\/\*[\s\S]*?\*\/|"(?:[^"]|"")*"|'(?:[^']|'')*'|\[[^\]]*\]|`[^`]*`|[(),]|[^\s(),]+/g;
  const names = [];
  let depth = 0, first = false;
  for (const [token] of sql.matchAll(tokens)) {
    if (token.startsWith('--') || token.startsWith('/*')) continue;
    if (token === '(') { if (++depth === 1) first = true; }
    else if (token === ')') { if (--depth === 0) break; }
    else if (depth === 1 && token === ',') first = true;
    else if (depth === 1 && first) {
      if (!/^(?:CONSTRAINT|UNIQUE|CHECK|FOREIGN|PRIMARY)$/i.test(token)) {
        names.push(/^["'`\[]/.test(token) ? token.slice(1, -1) : token);
      }
      first = false;
    }
  }
  check(!depth && names.length);
  return names;
}

export async function* sqliteRows(file, signal) {
  const header = new DataView(await file.slice(0, 100).arrayBuffer());
  check(header.byteLength === 100 && new TextDecoder().decode(new Uint8Array(header.buffer, 0, 16)) === 'SQLite format 3\0');
  const raw = header.getUint16(16);
  const size = raw === 1 ? 65536 : raw;
  const usable = size - header.getUint8(20);
  const encoding = [null,'utf-8','utf-16le','utf-16be'][header.getUint32(56)];
  check(encoding && usable >= 480 && !(size & (size - 1)) && !(file.size % size));
  const decoder = new TextDecoder(encoding);
  const seen = new Set();
  // Window the file rather than copying the multi-gigabyte archive to RAM.
  let offset = -1, buffer;
  async function read(page) {
    signal?.throwIfAborted();
    check(Number.isInteger(page) && page > 0 && page <= file.size / size && !seen.has(page));
    seen.add(page);
    const start = (page - 1) * size;
    if (!buffer || start < offset || start + size > offset + buffer.byteLength) {
      offset = start;
      buffer = await file.slice(start, start + 262144).arrayBuffer();
    }
    return new DataView(buffer, start - offset, usable);
  }
  async function* table(page, depth = 0) {
    check(depth < 32);
    const view = await read(page);
    const h = page === 1 ? 100 : 0;
    const type = view.getUint8(h), count = view.getUint16(h + 3);
    check(type === 5 || type === 13);
    const pointers = h + (type === 5 ? 12 : 8);
    for (let i = 0; i < count; ++i) {
      const pos = view.getUint16(pointers + i * 2);
      check(pos >= pointers + count * 2);
      if (type === 5) {
        yield* table(view.getUint32(pos), depth + 1);
        continue;
      }
      const cursor = {pos};
      const bytes = varint(view, cursor);
      varint(view, cursor); // rowid
      check(bytes > 0 && bytes <= 16 * 1024 * 1024);
      const start = view.byteOffset + cursor.pos;
      if (bytes <= usable - 35) {
        check(cursor.pos + bytes <= usable);
        yield record(new DataView(view.buffer, start, bytes), decoder);
      } else {
        const min = Math.floor((usable - 12) * 32 / 255) - 23;
        let copied = min + (bytes - min) % (usable - 4);
        if (copied > usable - 35) copied = min;
        let next = view.getUint32(cursor.pos + copied);
        const data = new Uint8Array(bytes);
        data.set(new Uint8Array(view.buffer, start, copied));
        while (copied < bytes) {
          const extra = await read(next);
          const n = Math.min(usable - 4, bytes - copied);
          data.set(new Uint8Array(extra.buffer, extra.byteOffset + 4, n), copied);
          next = extra.getUint32(0);
          copied += n;
        }
        check(next === 0);
        yield record(new DataView(data.buffer), decoder);
      }
    }
    if (type === 5) yield* table(view.getUint32(h + 8), depth + 1);
  }
  for await (const [kind, name, , page, sql] of table(1)) {
    if (kind !== 'table' || !/^recipes?$/i.test(name)) continue;
    const columns = columnNames(sql);
    for await (const fields of table(page)) {
      check(fields.length <= columns.length);
      yield Object.fromEntries(fields.map((value, i) => [columns[i], value]));
    }
    return;
  }
  throw new Error('SQLite file needs a recipes table with title, ingredients and instructions.');
}
