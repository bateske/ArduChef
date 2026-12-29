// Extract only aggregate popularity signals. No reviews, handles or recipe prose.
import { createReadStream, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dishKey } from './normalize.mjs';

const table = new Map();
const sha = createHash('sha256');
let rows = 0, col = 0, field = '', quoted = false, title, stars;
const file = new URL('../../data/cache/recipes.csv', import.meta.url);
for await (const chunk of createReadStream(file)) {
  sha.update(chunk);
  // Quotes inside a quoted field come in pairs, so toggling twice is a no-op.
  // Embedded quotes can be removed because the join ignores punctuation.
  const bytes = chunk.toString('latin1');
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes[i];
    if (c === '"') quoted = !quoted;
    else if (!quoted && (c === ',' || c === '\n')) {
      if (col === 1) title = Buffer.from(field, 'latin1').toString('utf8');
      if (col === 14) stars = Number(field);
      if (col === 15 && stars > 0 && stars <= 5 && +field > 0) {
        const key = dishKey(title);
        const [count, sum] = table.get(key) ?? [0, 0];
        table.set(key, [count + Number(field), sum + stars * Number(field)]);
      }
      if (c === '\n') {
        if (col !== 27) throw new Error('Unexpected column count at row ' + rows);
        col = 0;
        rows++;
      } else col++;
      field = '';
    } else if (col === 1 || col === 14 || col === 15) field += c;
  }
}
if (sha.digest('hex') !== '7d564e2fabb9d50d101c4605bddec2612b5e10225778ab015ab68490452788c2' ||
    quoted || rows !== 522518) throw new Error('Expected the irkaal v2 recipes.csv snapshot');
writeFileSync(new URL('ratings.json', file), JSON.stringify(Object.fromEntries(table)));
console.log(rows - 1, 'rows surveyed,', table.size, 'rated dish titles');
