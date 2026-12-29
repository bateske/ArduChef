// Rebuild the distributable ArduChef source catalog from pinned local snapshots.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { ascii, dishKey } from './normalize.mjs';

const data = fileURLToPath(new URL('../../data/', import.meta.url));
const read = name => readFileSync(join(data, 'cache', name), 'utf8');
const json = name => JSON.parse(read(name + '.json'));
const lines = name => read(name + '.jsonl').trim().split('\n').map(JSON.parse);
const refresh = process.argv.includes('--refresh-ratings');
const ratingFile = new URL('matched-ratings.json', import.meta.url);
const ratings = refresh ? json('ratings') : JSON.parse(readFileSync(ratingFile, 'utf8'));
const matched = {};
const pocket = JSON.parse(readFileSync(new URL('pocket.json', import.meta.url), 'utf8'));
const adapted = new Map(pocket.map(row => [row.source, row]));
if (pocket.length !== adapted.size) throw new Error('Duplicate pocket source');
const catalog = [];
const counts = new Map();
const bodies = new Set();
const credits = {
  license: 'https://creativecommons.org/licenses/by-sa/4.0/',
  changes: 'Selection, ASCII conversion, compact ingredient formatting, title edits, some reminders to use pasteurized eggs, ranking and compression by ArduChef. See SOURCES.md for details.',
  UniTools: {credit: 'UniTools - theunitools.com', site: 'https://theunitools.com/en/data', version: '2.0.0', recipes: {}},
  ORC: {
    credit: 'Open recipe corpus, based on Wikibooks contributors and public-domain books on Wikisource',
    site: 'https://github.com/Rippy1911/open-recipe-corpus',
    translation: 'The English text used here was machine translated from Polish by the corpus project.',
    recipes: {},
  },
  Archive: {credit: 'AdamBouhmad, Open Recipe Archive', site: 'https://github.com/AdamBouhmad/open-recipe-archive', license: 'public-domain', books: {}},
  pocket: {
    changes: 'AC marks an ArduChef adaptation. Steps were condensed, ingredients and quantities sometimes changed, and times and temperatures modernized. ArduChef IDs are new recipes.',
    recipes: Object.fromEntries(pocket.map(r => [r.source, r.title])),
  },
};
const pad = (n, k) => String(n).padStart(k, '0');
const amount = (n, unit, name, note) => {
  const taste = unit === 'toTaste' || unit === 'to_taste';
  if (taste || unit === 'piece' || unit === 'pcs') unit = '';
  if (n > 1 && ['clove', 'sprig', 'slice', 'pinch', 'bunch'].includes(unit))
    unit += unit.endsWith('ch') ? 'es' : 's';
  return [n, unit, name, taste && !/to taste/i.test(note ?? '') ? 'to taste' : '', note && '(' + note + ')']
    .filter(v => v != null && v !== '').join(' ');
};

// Conservative exclusions for unsupported cross-references, preservation, medicinal
// and hazardous material in old books. These filters are not food safety checks.
const incomplete = /\b(above|preceding|previous|below|recipe[s]?|refer to|as before|as directed|as described|as usual|no\. *\d+|see also|see [a-z]+|following (?:method|number)|according to the directions)\b/i;
const exclude = /\b(saltpet(?:er|re)|sal[ -]?ammoniac|lye|borax|arsenic|quicksilver|cyanide|mercury|turpentine|opium|laudanum|bitter almonds?|pennyroyal|peach[ -]leaves|cherry[ -]leaves|prussic|potash|alum|sulphur|sulfur|verdigris|belladonna|creosote|cocaine|chloroform|ether|sulphuric|ammonia|sugar of lead|lead acetate|camphor|quinine|copper sulphate|salt of sorrel|nitre|salicylic|carbolic|tobacco|poison|invalids?|infants?|medicinal|remedy|canning|preserving jars?|sterili[sz]ed jars?|distill(?:ation)?|cork tightly|seal (?:at once|hermetically|the jars)|keep for (?:a |the )?(?:winter|months|year)|ferment|raw (?:chicken|meat|fish|pork|beef|oysters?|eggs?|milk)|parrot|macaw|tortoise|turtle|dolphin|whale)\b/i;
const badTitle = /^(?:another (?:way|method|recipe|version)|ditto|the same|variations?|no\. *\d+)$|\b(preserves?|preserved|pickled|pickles?|canning|canned|cure|cleaning|to keep|to bottle|to salt|to dry|wash|soap|polish for|tincture|remedies|disinfect|beauty|cosmetic|tooth|hair|varnish|ink|furniture|stains?|decoration|gargle|salve|poultice|sick|illness|asthma|fever|bab(?:y|ies)|cough|colds|cologne|perfume|ointment|wine making|liquor|liqueur|potted|jam|marmalade|ceviche|tartare|sashimi|sushi|carpaccio|raw|nayyeh)\b/i;
const outdated = /\b(?:bottl(?:es?|ed|ing)|jars?|sealed?|cork(?:ed)?|blood|bladder|intestines?|entrails|brains?|boar|dog meat|seal meat|pigeon milk|nitrat(?:e|es)|sal[ -]?soda|saltp[eè]tre|brimstone|leaden|spirits of|nap[h]?tha|kerosene|quicklime|chloride|alcohol|copper(?:as)?|chlorate|sealing wax|paraffin|apricot kernels?|peach[ -](?:stones?|kernels?)|rhubarb leaves|wild mushrooms?|forcemeat|isinglass|muriatic|sulphate|alembic|distillation|fermented|dry cure|days|weeks|months|overnight|over night)\b/i;
const nonfood = /\b(?:children|ill|disease[s]?|treatment|dose|patient|symptom|remedies|health|medicine|healing|ailment|relief|wounds?|illness|gargle|teething|druggist|apothecary|dysentery|linen|bleach(?:ing)?|toilet|scent(?:ed)? bags|pomatum|the face|wax|tincture|pills?|headache|tooth|sick|heridas|krank[ae]n?|hair|ink|chloroform|beeswax|essential oil|cosmetic|teeth|face powder|perfume|cologne|improving the skin|skin supple|stomach powders|for the skin|scent|baths?|balsam|bears' grease|powders|skin cream|cold cream|antidote|liniment|spirits of|ritual|mildew|diarrh(?:ea|oea))\b/i;
const unsafe = /\b(?:jars?|cur(?:ing|ed)|cures?|curing salts?|gravlaks|gravlax|kitfo|egg[ -]?nog|blood(?! orange)|intestines?|nitrites?|nitrat(?:es?|ing)|ferment(?:s|ation|ing)?|bleaching|saltpetre|preserving|distill(?:ery|ed|ing)|weeks|months|marinate at room temperature|drink raw|serve raw|rare meat|under[- ]?cooked|uncooked meat|seal tightly|edible clay|soil|dry salt|cherry[ -]stones?|apricot pits?|bitter almond|peach[ -]pits?|bay laurel|laurel leaves|laurel water|sulphate|sulphuric|sprinkle with borax|ether|musk|hartshorn|washing soda|saltpeter|potassium|turpentine|white lead|potash|petroleum|rancid|cochineal|charcoal dust|rubbing alcohol)\b/i;
const measure = /\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|twelve|dozen|half|quarter|ounces?|gallon|pints?|quarts?|cups?|pounds?|spoonful|pinch|handful|kilograms?|grams?|liters?|litres?)\b/i;
const cooking = /\b(?:and|the|with|into|at|for|from|them|well|to|or|then|until|as|is|on|of|it|when|add|chop|heat|boil|cool|stir|mix|bake|beat|cook|serve|season|simmer|sprinkle|pour|cover|cut|slice|bowl|water|sugar|salt|pepper|oil|fine|butter|oven|milk)\b/gi;

function passesChecks(title, ingredients, steps, modern) {
  const items = ingredients.join(' '), directions = steps.join(' ');
  const content = title + ' ' + items + ' ' + directions;
  if (title.includes('?') || badTitle.test(title) || nonfood.test(content) || unsafe.test(content) ||
      exclude.test(content) || incomplete.test(directions)) return false;
  if (/\b(?:brain[s]?|wild mushrooms?|pastilles?|pastillas?|acetic acid|relieve|dyspepsia|tonic|restorative|boots?|shoes?|lamp[ -]black|blacking|resin|glycerin|lysol|furniture|shampoo|linseed|benzine|pesticide|carmine|boric acid|nitric acid|gunpowder|sodium carbonate|wintergreen|pomade|gallstones?|gun cotton|essence of almonds)\b/i.test(content)) return false;
  if (/^(?:another|a[n]? ?(?:excellent|alternative)?) (?:version|way|receipt|variation|method)\b/i.test(title)) return false;
  if (!modern && (outdated.test(content) ||
      (!measure.test(items + ' ' + directions) && (steps.length < 3 || directions.length < 125)) ||
      (directions.match(cooking)?.length ?? 0) < 3)) return false;
  if (/\b(?:eggs?|yolks?)\b/i.test(items) &&
      !/\b(?:bake|baked|stove|skillet|fry|steam|heat|cook|simmer|boil|boiled|oven|pan|pasteuri[sz]ed|grill|wok|saute|microwave|poach|browned|brown|boiling|cooked)\b/i.test(content)) return false;
  if (/\b(?:wash|rinse) (?:the |a )?(?:meat|poultry|chicken|duck|roast|pork|beef|turkey|veal|fowl)\b/i.test(directions)) return false;
  // Catch obvious cases where an archive title mentions a key item missing from
  // the entire ingredient list, such as an apple cake with unspecified filling.
  for (const word of ['apple','chicken','potato','lemon','almond','tomato','banana','carrot','chocolate','onion','pineapple','mushroom']) {
    if (title.toLowerCase().includes(word) && !items.toLowerCase().includes(word)) return false;
  }
  return true;
}

function add(row, modern = false) {
  // This lemonade entry calls for 20 deciliters of sugar in 3/4 liter of water.
  if (row.source === 'Archive 1883 B14:638') return;
  const short = adapted.get(row.source);
  if (short) adapted.delete(row.source);
  let {title, ingredients, steps, source} = short ?? row;
  if (short && !source.startsWith('ArduChef')) source += ' AC';
  title = ascii(title);
  ingredients = ingredients.map(ascii);
  steps = steps.map(ascii);
  const body = [...ingredients, ...steps].join('\n');
  if (!title || ingredients.length < 2 || !steps.length || steps.join(' ').length < 60 ||
      !passesChecks(title, ingredients, steps, modern || short) ||
      (!modern && !short && steps.length < 2 && body.length < 250) ||
      /[^\x20-\x7e\n]/.test(body) || /[^\x20-\x7e]/.test(title) ||
      [...ingredients,...steps].some(t => !t || t.includes('?') || t.length > 2000)) return;
  const variants = title.match(/^(.+?) \(([^()]+)\)$/);
  const names = variants && !/^(version|another|no\b|method|\d)/i.test(variants[2]) ? [variants[1], variants[2]] : [title];
  const keys = names.map(dishKey);
  const votes = keys.map(key => Object.hasOwn(ratings, key) ? ratings[key] : [0,0]);
  for (const key of keys) if (Object.hasOwn(ratings, key)) matched[key] = ratings[key];
  // Match on the actual dish name or its translated title, never on an ingredient.
  const preferred = votes[1]?.[0] > votes[0][0] ? 1 : 0;
  if (preferred || keys[0] === keys[1]) title = names[preferred];
  if (title.length > 60) title = names[preferred].length <= 60 ? names[preferred] : names[1 - preferred] ?? title;
  title = title[0].toUpperCase() + title.slice(1);
  if (title.length > 60 || title.length < 2 || body.length + source.length + title.length > 3980) return;
  const key = keys[preferred] || title;
  const digest = body.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (bodies.has(digest)) return;
  bodies.add(digest);
  if (!short && /(?:ice cream|ice-cream|tiramisu|hollandaise|aioli|mayonnaise|mousse|custard|icing|meringue|poached eggs|soft boiled|carbonara|punch|souffle|glaze|dressing|caesar|aspic)/i.test(title) &&
      ingredients.some(i => /\b(?:eggs?|yolks?)\b/i.test(i))) {
    ingredients.push('Use pasteurized eggs');
  }
  counts.set(key, (counts.get(key) ?? 0) + 1);
  const [reviews, sum] = votes[preferred];
  const quality = ingredients.filter(i => measure.test(i)).length / ingredients.length;
  catalog.push({
    recipe: {title,ingredients,steps,source}, key, reviews, sum,
    usability: (short ? 60 : modern ? 28 : 0) + 2 * quality + Math.min(4, steps.length) * 0.2 +
      (quality > 0 || short ? 0 : measure.test(body) ? -4 : -30) +
      (title.length < 25 ? 0.25 : 0) - 0.0007 * body.length,
  });
}

for (const row of pocket) if (row.source.startsWith('ArduChef')) add(row, true);

for (const [index, row] of json('unitools').recipes.entries()) {
  const id = pad(index + 1, 3);
  credits.UniTools.recipes[id] = row.slug;
  add({
    title: row.name.en,
    ingredients: row.ingredients.map(i => amount(i.quantity, i.unit, i.name.en, i.note?.en)),
    steps: row.steps.map(s => s.text.en),
    source: 'UniTools ' + id + ' CC BY-SA',
  }, true);
}

const meta = new Map(lines('corpus').map(m => [m.id, m]));
for (const [index, row] of lines('corpus-en').entries()) {
  const id = pad(index + 1, 4);
  const m = meta.get(row.id);
  if (m.provenance.license !== 'CC-BY-SA-4.0' || m.ingredients.length !== row.ingredients.length ||
      m.step_count !== row.steps.length || !row.machine_translated) throw new Error('Check ' + row.id);
  credits.ORC.recipes[id] = {id: row.id, name: row.name, ...m.provenance};
  add({
    title: row.name,
    ingredients: row.ingredients.map((i, n) => amount(m.ingredients[n].qty, m.ingredients[n].unit, i.name, i.note)),
    steps: row.steps,
    source: 'ORC ' + id + ' CC BY-SA',
  }, true);
}

const books = new Map();
for (const {slug, recipe_count} of json('shelves')) {
  const rows = lines('archive-' + slug);
  if (rows.length !== recipe_count) throw new Error('Incomplete shelf ' + slug);
  for (const [index,r] of rows.entries()) {
    if (r.license !== 'public-domain' || r.collection !== slug) continue;
    const book = {shelf: slug, author: r.author, title: r.source_title, year: r.source_year, url: r.source_url};
    const bookKey = JSON.stringify(book);
    if (!books.has(bookKey)) {
      const id = 'B' + pad(books.size + 1, 2);
      books.set(bookKey, id);
      credits.Archive.books[id] = book;
    }
    const [ingredients, directions] = r.body.split('\n\n## Directions\n\n');
    if (!/^## Ingredients\n\n(- .+\n?)+$/.test(ingredients) || !/^(\d+\. .+\n?)+$/.test(directions)) continue;
    add({
      title: r.title,
      ingredients: ingredients.split('\n').slice(2).map(line => line.slice(2)),
      steps: directions.split('\n').map(line => line.replace(/^\d+\. /, '')),
      source: 'Archive ' + r.source_year + ' ' + books.get(bookKey) + ':' + (index + 1),
    });
  }
}

if (adapted.size) throw new Error('Unknown pocket sources ' + [...adapted.keys()].join(', '));
for (const item of catalog) {
  // Add 10 neutral four-star reviews so one five-star rating cannot dominate.
  const smoothed = (item.sum + 40) / (item.reviews + 10);
  item.score = Math.log1p(item.reviews) * smoothed + Math.log(counts.get(item.key)) * 1.5 + item.usability;
}
catalog.sort((a,b) => b.score - a.score);
const result = [];
const seen = new Set(), titles = new Set();
for (const item of catalog) {
  const r = item.recipe;
  const base = r.title;
  let n = 1;
  while (titles.has(r.title.toLowerCase())) {
    const suffix = ' (' + (r.source.split(' ')[1] || '') + (n > 1 ? '-' + n : '') + ')';
    r.title = base.slice(0, 60 - suffix.length).trim() + suffix;
    n++;
  }
  titles.add(r.title.toLowerCase());
  if (seen.has(item.key)) item.score -= 35;
  seen.add(item.key);
}
catalog.sort((a,b) => b.score - a.score);
for (const {recipe, reviews} of catalog) result.push({...recipe, dishReviews: reviews});
if (pocket.some((r, i) => !pocket.some(p => p.title === result[i].title))) throw new Error('Missing pocket recipe');
if (refresh) writeFileSync(ratingFile, JSON.stringify(matched, null, 1) + '\n');
writeFileSync(join(data, 'credits.json'), JSON.stringify(credits, null, 2) + '\n');
writeFileSync(join(data, 'recipes.jsonl'), result.map(r => JSON.stringify(r)).join('\n') + '\n');
console.log(result.length, 'recipes,', result.filter(r => r.dishReviews).length, 'matched to rated titles');
console.log(result.slice(0,25).map(r => [r.title, r.dishReviews, r.source].join(' / ')).join('\n'));
