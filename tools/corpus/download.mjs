// Run explicitly to refresh the cached upstream source data. Does not run in the editor.
import { mkdirSync, existsSync, readFileSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';

const archive = 'AdamBouhmad/open-recipe-archive/ae3bd2c009a8899dfe63b9166fa98ae3fa8041a8';
const unitools = 'farcrak/unitools-recipes/2f554073f7e730b18d707fe1164d18308f6ec16c';
const corpus = 'Rippy1911/open-recipe-corpus/86102603bac07d79b94bc35cba5b50346798cc09';
const cache = fileURLToPath(new URL('../../data/cache/', import.meta.url));
mkdirSync(cache, {recursive: true});

async function download([path, name]) {
  const out = join(cache, name);
  if (existsSync(out)) return;
  await promisify(execFile)('curl', [
    '--silent', '--show-error', '--fail', '--location', '--retry', '3',
    '-o', out + '.part', 'https://raw.githubusercontent.com/' + path,
  ]);
  renameSync(out + '.part', out);
  console.log(name);
}
await download([archive + '/index/collections.json', 'shelves.json']);
const shelves = JSON.parse(readFileSync(join(cache, 'shelves.json'), 'utf8'));
const queue = [
  [unitools + '/unitools-recipes-v1.json', 'unitools.json'],
  [corpus + '/data/recipes.jsonl', 'corpus.jsonl'],
  [corpus + '/data/text/en.jsonl', 'corpus-en.jsonl'],
  ...shelves.map(({slug}) => {
    if (!/^[a-z0-9-]+$/.test(slug)) throw new Error('Unknown shelf ID');
    return [archive + '/collections/' + slug + '/recipes.jsonl', 'archive-' + slug + '.jsonl'];
  }),
];
await Promise.all(Array.from({length: 4}, async () => {
  while (queue.length) await download(queue.shift());
}));
