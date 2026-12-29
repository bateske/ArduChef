import {readFileSync as read,writeFileSync as write,readdirSync,existsSync} from 'node:fs';
import {zip} from './bundle.mjs';
import {createHash} from 'node:crypto';
import './verify.mjs';
// Keep the standalone cookbook in step with the site, including new media.
await import('./offline.mjs');
const paths=['LICENSE','README.md','BUILDING.md','package.json','.gitattributes','.gitignore','.github/workflows/pages.yml','data/recipes.jsonl','data/credits.json',
  'build/ArduChef.html','build/manifest.json','build/SHA256SUMS.txt'];
for(const file of ['build/ArduChef.mp4','build/ArduChef-intro.mp4','build/Meet-Biscuit.mp4','build/Playtime.mp4','build/Yarn.mp4'])if(existsSync(file))paths.push(file);
for(const root of ['art','docs','src','web','tools','tests','deps'])walk(root);
function walk(dir){
  for(const item of readdirSync(dir,{withFileTypes:true})) {
    if(item.name==='__pycache__'||/\.blend(?:\d+|@|~)$|\.pyc$/i.test(item.name))continue;
    const full=dir+'/'+item.name;
    if(item.isDirectory())walk(full);
    if(item.isFile())paths.push(full);
  }
}
for(const row of read('build/SHA256SUMS.txt','utf8').trim().split('\n'))paths.push('build/'+row.split('  ')[1]);
const site=zip(paths.filter(file=>file.startsWith('web/')).sort().map(file=>[file.slice(4),read(file)]));
write('build/ArduChef-website.zip',site);
console.log('Static website',site.length+' bytes');
const meals=paths.filter(file=>/^web\/thumbs\/\d{3}\.webp$/.test(file)).sort();
if(meals.length===100){
  const plates=zip([...meals.map(path=>[path.slice(11),read(path)]),['thumbnail-prompts.json',read('docs/thumbnail-prompts.json')]]);
  write('build/ArduChef-meals.zip',plates);
  console.log('Meal thumbnails',plates.length+' bytes');
}
const bytes=zip(paths.sort().map(path=>['ArduChef/'+path,read(path)]));
const out='ArduChef-1.7.zip';
write('build/'+out,bytes);
write('build/'+out+'.sha256',createHash('sha256').update(bytes).digest('hex')+'  '+out+'\n');
console.log(out,paths.length+' files',bytes.length+' bytes');
