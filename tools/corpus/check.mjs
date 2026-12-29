// Offline checks for the shipped catalog and its credit index.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { ascii, dishKey } from './normalize.mjs';
import { recipeText, parseRecipe } from '../../web/codec.js';

const read = name => readFileSync(new URL('../../data/' + name, import.meta.url), 'utf8');
const credits = JSON.parse(read('credits.json'));
const cards = read('recipes.jsonl').trim().split('\n').map(JSON.parse);
assert.equal(ascii('1½ cups and ¼ tsp at 175°C'), '1 1/2 cups and 1/4 tsp at 175 deg C');
assert.equal(dishKey('Easy HOMEMADE Crêpes'), 'crepes');

const titles = new Set(), sources = new Set(), texts = new Set();
let reviewed = 0, compact = 0;
for (const [index, row] of cards.entries()) {
  const { dishReviews, ...card } = row;
  const { title, ingredients, steps, source } = card;
  const key = title.toLowerCase();
  assert(!titles.has(key) && !sources.has(source), title);
  titles.add(key);
  sources.add(source);
  const body = [...ingredients,...steps].join('\n').toLowerCase().replace(/[^a-z0-9]/g,'');
  assert(!texts.has(body), title);
  texts.add(body);
  assert(title.length <= 60 && ingredients.length >= 2 && steps.length >= 1, title);
  assert([...ingredients,...steps].every(s => s.length > 0 && s.length <= 2000), title);
  const raw = recipeText(card);
  assert(raw.length <= 4000 && /^[\x20-\x7e\n]+$/.test(raw), title);
  assert.deepEqual(parseRecipe(raw), card);
  assert(Number.isSafeInteger(dishReviews) && dishReviews >= 0, title);
  if (dishReviews) reviewed++;

  const [family, id, ref] = source.split(' ');
  if (family === 'Archive') {
    const [book,line] = ref.split(':');
    assert.equal(credits.Archive.books[book].year, id);
    assert(credits.Archive.books[book].url && Number(line) > 0);
  } else if (family === 'ORC') {
    const item = credits.ORC.recipes[id];
    assert(item.url && item.history_url && item.attribution && item.changes);
    assert.equal(item.license, 'CC-BY-SA-4.0');
  } else if (family === 'UniTools') {
    assert(credits.UniTools.recipes[id]);
  } else assert.equal(family, 'ArduChef');

  const isPocket = family === 'ArduChef' || source.endsWith(' AC');
  assert.equal(isPocket, index < Object.keys(credits.pocket.recipes).length);
  if (isPocket) {
    assert.equal(credits.pocket.recipes[source.replace(/ AC$/, '')], title);
    assert(dishReviews > 0, title);
    compact++;
  }
}
assert.equal(cards.length, 35957);
assert.equal(compact, 36);
assert.equal(reviewed, 6768);
console.log(cards.length, 'distinct cards with credits,', compact, 'compact,', reviewed, 'rated dish matches');
