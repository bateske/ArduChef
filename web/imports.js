// Offline importers. Read File/Blob slices, never URLs in recipe data. Returned
// fields are plain text: consumers must render them with textContent/value.
import { sqliteRows } from './vendor/sqlite-rows.js';

const ROW_LIMIT = 4 * 1024 * 1024;
const DOC_LIMIT = 64 * 1024 * 1024;

async function* chunks(file, signal) {
  const decoder = new TextDecoder('utf-8', {fatal:true});
  const n = 256 * 1024;
  for (let start = 0; start < file.size; start += n) {
    signal?.throwIfAborted();
    const buf = await file.slice(start, start + n).arrayBuffer();
    yield decoder.decode(buf, { stream: start + n < file.size });
  }
}

async function* lines(file, signal) {
  let tail = '';
  for await (const chunk of chunks(file, signal)) {
    const batch = (tail + chunk).split('\n');
    tail = batch.pop();
    for (const line of batch) yield line.replace(/\r$/, '');
    if (tail.length > ROW_LIMIT) throw new Error('Input line too large.');
  }
  if (tail) yield tail.replace(/\r$/, '');
}

// Track quoted strings, escapes and nesting. Each top-level object in a
// multi-GB Recipe1M array can be released immediately after normalization.
async function* jsonArray(file, signal) {
  let state = 'start', depth = 0, quoted = false, escaped = false;
  let pending = '';
  for await (const chunk of chunks(file, signal)) {
    let start = 0;
    for (let i = 0; i < chunk.length; ++i) {
      const c = chunk[i];
      if (!depth) {
        if (/\s/.test(c)) continue;
        if (state === 'start' && c === '[') state = 'first';
        else if ((state === 'first' || state === 'comma') && c === ']') state = 'end';
        else if ((state === 'first' || state === 'object') && c === '{') {
          start = i;
          depth = 1;
        } else if (state === 'comma' && c === ',') state = 'object';
        else throw new Error('Expected a JSON array of recipe objects.');
      } else if (escaped) escaped = false;
      else if (quoted && c === '\\') escaped = true;
      else if (c === '"') quoted = !quoted;
      else if (!quoted) {
        if (c === '{' || c === '[') ++depth;
        else if ((c === '}' || c === ']') && --depth === 0) {
          yield JSON.parse(pending + chunk.slice(start, i + 1));
          state = 'comma';
          pending = '';
        }
      }
    }
    if (depth) pending += chunk.slice(start);
    if (pending.length > ROW_LIMIT) throw new Error('JSON record too large.');
  }
  if (state !== 'end') throw new Error('Incomplete JSON array.');
}

const key = name => name.toLowerCase().replace(/[^a-z0-9]/g, '');
async function* csvRows(file, signal, delimiter) {
  let header, values = [], cell = '', quoted = false, length = 0;
  for await (const line of lines(file, signal)) {
    if (!quoted && !line.trim()) continue;
    delimiter ??= line.includes('\t') ? '\t' : line.includes(',') ? ',' : ';';
    if ((length += line.length + 1) > ROW_LIMIT) throw new Error('CSV row too large.');
    for (let i = 0; i < line.length; ++i) {
      const c = line[i];
      if (quoted) {
        if (c !== '"') cell += c;
        else if (line[i+1] === '"') { cell += '"'; ++i; }
        else quoted = false;
      } else if (c === delimiter) { values.push(cell); cell = ''; }
      else if (c === '"' && !cell) quoted = true;
      else cell += c;
    }
    if (quoted) { cell += '\n'; continue; }
    values.push(cell);
    if (!header) {
      header = values.map(key);
      if (header.includes('ingredientscount') && !header.includes('ingredients')) {
        throw new Error('This CSV contains counts only. Import the full UniTools recipes JSON.');
      }
      if (header.includes('recipeingredientparts') && !header.includes('ingredients')) {
        throw new Error('This CSV separates amounts and ingredient names without units. Supply a complete ingredients column.');
      }
    } else {
      if (values.length !== header.length) throw new Error('CSV row has wrong column count. Check the quoting.');
      yield Object.fromEntries(header.map((name,i) => [name, values[i]]));
    }
    values = [];
    cell = '';
    length = 0;
  }
  if (quoted) throw new Error('Incomplete quoted CSV field.');
}

// RecipeNLG and the Simple Recipe Dataset use JSON and Python string lists.
// Decode only literal strings. Never evaluate input expressions.
function literalList(text) {
  try { return JSON.parse(text); } catch { /* try Python quoting */ }
  const result = [];
  const token = /\s*(?:'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)")\s*([,\]])/gy;
  token.lastIndex = 1;
  while (token.lastIndex < text.length) {
    const m = token.exec(text);
    if (!m) break;
    result.push((m[1] ?? m[2]).replace(/\\(u[0-9a-f]{4}|x[0-9a-f]{2}|.)/gi, (_, c) =>
      c.length > 1 ? String.fromCharCode(parseInt(c.slice(1), 16)) :
        ({n:'\n', r:'\r', t:'\t'})[c] ?? c));
    if (m[3] === ']' && token.lastIndex === text.length) return result;
  }
  throw new Error('Invalid list in a recipe field. Use a JSON array of strings.');
}

const entities = {amp:'&',quot:'"',apos:"'",nbsp:' ',lt:'<',gt:'>',deg:'°',
  frac14:'¼',frac12:'½',frac34:'¾',ndash:'–',mdash:'—',rsquo:'’'};

function text(value) {
  // UniTools names, notes and steps prefer the English translation.
  value = value?.en ?? value?.['@value'] ?? value?.ru ?? value;
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value)
    .replace(/<(?:br|\/li|\/p)\b[^<>]*>/gi, '\n').replace(/<\/?[a-z][^<>]*>/gi, '')
    .replace(/&(#x[\da-f]+|#\d+|[a-z0-9]+);/gi, (all, name) => {
      if (name[0] !== '#') return Object.hasOwn(entities, name) ? entities[name] : all;
      const cp = Number(name.slice(1).replace(/^x/i, '0x'));
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : all;
    }).trim();
}

function ingredient(v) {
  const raw = text(v.raw_text ?? v.original ?? v.display ?? v.text ?? v.raw);
  if (raw) return raw;
  const name = text(v.name ?? v.ingredient ?? v.food?.name ?? v.food ?? v.item);
  if (!name) return '';
  const qty = text(v.quantity ?? v.qty ?? v.amount);
  const unit = text(v.unit?.name ?? v.unit ?? v.measure);
  const toTaste = /^to_?taste$/i.test(unit);
  const note = text(v.note ?? v.preparation ?? v.comment);
  return [qty, !toTaste && unit, name, toTaste && 'to taste', note && '(' + note + ')'].filter(Boolean).join(' ');
}

function fields(value, food = false, depth = 0) {
  if (value == null) return [];
  if (depth > 12) throw new Error('Recipe fields nested too deeply.');
  const nested = v => fields(v, food, depth + 1);
  if (Array.isArray(value)) return value.flatMap(nested);
  if (typeof value === 'object') {
    const list = value.itemListElement ?? value['@list'] ?? value.steps ?? value.ingredients ?? value.item;
    if (list && (!food || typeof list === 'object')) return nested(list);
    value = food ? ingredient(value) : value.text ?? value.instruction ?? value.description ?? value.name ?? value;
  } else if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\[\s*["'{]/.test(trimmed) || trimmed === '[]') return nested(literalList(trimmed));
  }
  return text(value).split(/[\r\n|]+/).map(s =>
    s.trim().replace(/^(?:[-*+•]|\d+[.)])\s+/, '').trim()).filter(Boolean);
}

// Open Recipe Archive's JSONL embeds the Markdown body. Standalone pages
// may also carry a small flat YAML front matter block.
function markdown(body, fallback) {
  const row = {ingredients:[], steps:[]};
  const front = body.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (front) {
    for (const line of front[1].split(/\r?\n/)) {
      const m = line.match(/^(title|author|source_url|source_title|source_year|license):\s*(.*?)\s*$/i);
      if (m) row[key(m[1])] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
    body = body.slice(front[0].length);
  }
  let section;
  for (const line of body.split(/\r?\n/)) {
    const label = line.trim().replace(/^#{1,6}\s*/, '').replace(/\*\*/g, '').replace(/:\s*$/, '');
    if (!label) continue;
    if (/^ingredients?$/i.test(label)) section = row.ingredients;
    else if (/^(?:directions?|steps?|instructions?|method|preparation|procedure)$/i.test(label)) section = row.steps;
    else if (/^#\s/.test(line) || (!row.title && !section && !line.startsWith('#'))) row.title = label;
    else if (/^#{2,}\s/.test(line) || /^(?:provenance|notes|sources)$/i.test(label)) section = undefined;
    else if (section) section.push(label.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'));
  }
  row.title ||= fallback;
  return row;
}

function* recipeML(xml) {
  // Extract a small subset of RecipeML without loading XML resources.
  for (const [,body] of xml.matchAll(/<recipe\b[^>]*>([\s\S]*?)<\/recipe>/gi)) {
    const title = body.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1];
    const ingredients = Array.from(body.matchAll(/<ing\b[^>]*>([\s\S]*?)<\/ing>/gi),
      m => m[1].replace(/<[^>]+>/g,' ').replace(/\s+/g, ' '));
    const steps = Array.from(body.matchAll(/<step\b[^>]*>([\s\S]*?)<\/step>/gi), m => m[1]);
    yield {title, ingredients, steps};
  }
}

function* objects(input, credit = {}, depth = 0) {
  if (depth > 12) throw new Error('Recipe collections nested too deeply.');
  if (!input || typeof input !== 'object') return;
  if (Array.isArray(input)) {
    for (const item of input) yield* objects(item, credit, depth + 1);
    return;
  }
  const child = input['@graph'] ?? input.recipes ?? input.meals ?? input.mainEntity ??
    input.itemListElement ?? input.results ?? input.data ?? input.recipe ?? input.item;
  if (child && typeof child === 'object' && !input.recipeIngredient && !input.ingredients) {
    if (input.recipes) {
      credit = {
        source:input.landingPage ?? input.homepage ?? input.source,
        attribution:input.attribution, license:input.license
      };
    }
    yield* objects(child, credit, depth + 1);
  } else if (!depth && !input.name && !input.title &&
             Object.values(input).some(r => r?.ingredients && (r.title || r.name))) {
    yield* objects(Object.values(input), credit, depth + 1);
  } else if (!input['@type'] || /(?:^|[,/#:])Recipe(?:$|,)/i.test(input['@type'])) {
    yield {...credit, ...input};
  }
}

// ArduChef exports plain lines. Reapplying the Markdown/HTML/list adapters
// would change literal pipes, numbers, angle brackets and credit text.
const backupKeys = new Set(['title', 'ingredients', 'steps', 'source', 'slot',
  'license', 'author', 'sourceTitle', 'sourceYear', 'provenance', 'machine_translated',
  'rating', 'ratingCount', 'likes', 'downloads', 'dishReviews']);
const plainLine = s => typeof s === 'string' && s.trim() && !/[\r\n]/.test(s);
const plainList = items => Array.isArray(items) && items.length && items.every(plainLine);
function backupRecipe(row) {
  if (!plainLine(row.title) || !plainList(row.ingredients) || !plainList(row.steps)) return;
  // A third-party record may still need its source line assembled from these.
  if (row.source === undefined && (row.author || row.license || row.provenance ||
      row.sourceTitle || row.sourceYear || row.machine_translated)) return;
  const result = {};
  for (const [k,v] of Object.entries(row)) {
    if (v === undefined) continue;
    if (!backupKeys.has(k)) return; // Other formats can have e.g. source_url.
    if (k === 'slot') {
      if (!Number.isInteger(v) || v < 1 || v > 65535) return;
    } else if (k === 'machine_translated') {
      if (typeof v !== 'boolean') return;
    } else if (k === 'provenance') {
      if (typeof v !== 'string' && !(v && typeof v === 'object' && !Array.isArray(v))) return;
    } else if (['rating','ratingCount','likes','downloads','dishReviews'].includes(k)) {
      if (!Number.isFinite(v)) return;
    } else if (k !== 'ingredients' && k !== 'steps' && typeof v !== 'string') return;
    result[k] = v;
  }
  return result;
}

function normalize(item) {
  let r = Object.fromEntries(Object.entries(item).map(([k,v]) => [key(k), v]));
  if (typeof r.body === 'string') r = {...markdown(r.body), ...r};
  const title = text(r.title || r.name || r.nameen || r.recipename || r.recipetitle || r.strmeal);
  if (!title) return;
  let raw = r.recipeingredient || r.recipeingredients || r.ingredientsraw ||
    r.ingredients || r.ingredientlines || r.ingredient || r.cleanedingredients;
  if (!raw && r.strmeal) {
    raw = [];
    for (let i = 1; i <= 20; ++i) {
      if (r['stringredient'+i]) raw.push({name:r['stringredient'+i], qty:r['strmeasure'+i]});
    }
  }
  const ingredients = fields(raw, true);
  const steps = fields(r.recipeinstructions || r.instructions || r.directions || r.steps ||
    r.method || r.preparation || r.procedure || r.strinstructions);
  if (!ingredients.length || !steps.length) return;
  const result = {title, ingredients, steps};
  const provenance = r.provenance ?? r.attribution;
  const source = text(r.sourceurl || r.url || r.link || r.orgurl || r.strsource ||
    provenance?.url || r.source?.url || r.source || r.sourcetitle);
  if (provenance) result.provenance = provenance;
  if (r.machinetranslated) result.machine_translated = true;
  const license = text(r.license || provenance?.license);
  if (license) result.license = license;
  for (const k of ['author', 'sourceTitle', 'sourceYear']) {
    if (r[key(k)]) result[k] = text(r[key(k)]?.name ?? r[key(k)]);
  }
  // Only the source field travels in an FX book. Carry credits and licence
  // there too, while keeping the original metadata in the editor's JSON.
  const credits = [source, result.sourceTitle, result.author, result.sourceYear,
    text(provenance?.credit || provenance?.attribution || provenance), license,
    text(provenance?.license_url), text(provenance?.revision_url ?? provenance?.revision),
    text(provenance?.history_url), text(provenance?.changes),
    r.machinetranslated && 'Machine translated'];
  let credit = '';
  for (const value of credits) {
    if (value && !credit.includes(value)) credit += (credit ? ' | ' : '') + value;
  }
  if (credit) result.source = credit;
  for (const [k,v] of Object.entries({
    rating: r.rating ?? r.aggregaterating?.ratingValue,
    ratingCount: r.ratingcount ?? r.aggregaterating?.ratingCount ?? r.aggregaterating?.reviewCount,
    likes: r.likes, downloads: r.downloads
  })) {
    if (v != null && v !== '' && Number.isFinite(+v)) result[k] = +v;
  }
  return result;
}

async function* records(file, signal) {
  const name = file.name || 'recipes.json';
  const ext = name.split('.').at(-1).toLowerCase();
  if (['sqlite','sqlite3','db','db3'].includes(ext)) {
    yield* sqliteRows(file, signal);
    return;
  }
  if (ext === 'csv' || ext === 'tsv') {
    yield* csvRows(file, signal, ext === 'tsv' ? '\t' : undefined);
    return;
  }
  if (ext === 'jsonl' || ext === 'ndjson') {
    let lineNo = 0;
    for await (const line of lines(file, signal)) {
      ++lineNo;
      if (!line.trim()) continue;
      let row;
      try { row = JSON.parse(line); }
      catch { throw new Error('Invalid JSON on line ' + lineNo + '.'); }
      yield* objects(row);
    }
    return;
  }
  const head = (await file.slice(0,4096).text()).trimStart();
  if (head.startsWith('[') && !['txt','md','markdown'].includes(ext)) {
    for await (const row of jsonArray(file, signal)) yield* objects(row);
    return;
  }
  if (file.size > DOC_LIMIT) throw new Error('Export as a top-level JSON array, JSONL or CSV to stream large collections.');
  const body = await file.text();
  if (ext === 'xml' || ext === 'recipeml') {
    yield* recipeML(body);
  } else if (ext === 'htm' || ext === 'html' || head.startsWith('<')) {
    let found = false;
    for (const [,attrs,json] of body.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
      if (!/\btype\s*=\s*["']?application\/ld\+json\b/i.test(attrs)) continue;
      let data;
      try { data = JSON.parse(json); } catch { continue; }
      for (const item of objects(data)) { found = true; yield item; }
    }
    if (!found) throw new Error('This page has no usable Recipe JSON-LD.');
  } else if (['txt','md','markdown'].includes(ext) && !head.startsWith('{')) {
    yield markdown(body, name.replace(/\.\w+$/, ''));
  } else {
    yield* objects(JSON.parse(body));
  }
}

const pairHint = 'For Open Recipe Corpus, select recipes.jsonl and one matching language file (such as en.jsonl) together.';

// The corpus has two tables. Keep amounts by ID, then join language-specific
// ingredient names by position. Do not silently import quantity-free text.
function joinCorpus(row, amounts) {
  if (!row.id || !Array.isArray(row.ingredients)) return row;
  if (row.source_lang && row.provenance && !row.name && !row.title) {
    amounts.set(row.id, row);
    return;
  }
  const base = amounts.get(row.id);
  if (!base) {
    if (row.machine_translated !== undefined && !row.attribution && !row.provenance &&
        !row.ingredients.some(i => i?.unit || i?.qty)) throw new Error(pairHint);
    return row;
  }
  if (row.ingredients.length !== base.ingredients.length || row.steps?.length !== base.step_count) {
    throw new Error('Open Recipe Corpus editions do not match for ' + row.id + '.');
  }
  return {...base, ...row, ingredients:row.ingredients.map((v,i) => ({...base.ingredients[i], ...v}))};
}

/**
 * Read one File or a selection in file order. The limit is shared by all files.
 * onProgress receives the accepted count, onWarning receives a human-readable
 * message. A limit stops the underlying reader. An AbortSignal cancels it.
 */
export async function importRecipes(input, {limit = 65535, signal, onProgress, onWarning} = {}) {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('Choose a positive recipe limit.');
  const files = input instanceof Blob ? [input] : Array.from(input);
  // Recognize the paired corpus by structure, including renamed files.
  const amounts = new Map(), results = [], ordered = [];
  for (const file of files) {
    signal?.throwIfAborted();
    const paired = /\.(?:jsonl|ndjson)$/i.test(file.name) &&
      /"source_lang"\s*:/.test((await file.slice(0,8192).text()).split('\n')[0]);
    if (paired) ordered.unshift(file);
    else ordered.push(file);
  }
  let skipped = 0, lastUpdate = Date.now();
  outer: for (const file of ordered) {
    try {
      const json = !file.name || /\.(?:json|jsonl|ndjson)$/i.test(file.name);
      for await (const raw of records(file, signal)) {
        signal?.throwIfAborted();
        const row = joinCorpus(raw, amounts);
        if (!row) continue;
        const recipe = (json && backupRecipe(row)) || normalize(row);
        if (!recipe) ++skipped;
        else results.push(recipe);
        if (results.length === limit) {
          onWarning?.('Reached the import limit of ' + limit + ' recipes. Reading stopped.');
          break outer;
        }
        if (Date.now() - lastUpdate >= 75) {
          onProgress?.(results.length);
          await new Promise(resolve => setTimeout(resolve, 0));
          lastUpdate = Date.now();
        }
      }
    } catch (error) {
      signal?.throwIfAborted();
      throw new Error((file.name || 'File') + ' — ' + error.message, {cause:error});
    }
  }
  signal?.throwIfAborted();
  if (!results.length) throw new Error(amounts.size ? pairHint :
    'No complete recipes found. Each needs a title, ingredients and directions.');
  if (skipped) onWarning?.('Skipped ' + skipped + ' incomplete records.');
  onProgress?.(results.length);
  return results;
}
