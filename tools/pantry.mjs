// List the media the loading screen fetches, in the order it is needed.
// Each entry is a path, its size in bytes and a short hash of its contents.
import {readFileSync as read,readdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';

const folders=['biscuit','biscuit/say','sounds','vendor/emulator','thumbs','dishes'];
// timing.json only checks the recordings. The model comes first because it
// takes the longest to prepare.
const media=name=>/\.(?:glb|webp|mp3|wasm|bin)$/.test(name)||name==='mouths.json';
export function pantry(root='web/') {
  const files=folders.filter(dir=>existsSync(root+dir)).flatMap(dir=>readdirSync(root+dir)
    .filter(media).sort().map(name=>dir+'/'+name));
  const rows=files.map(path=>{
    let data=read(root+path);
    // Git publishes text with LF endings, whatever this computer uses.
    if(path.endsWith('.json'))data=Buffer.from(data.toString('utf8').replaceAll('\r\n','\n'));
    return [path,data.length,createHash('sha256').update(data).digest('hex').slice(0,16)];
  });
  return '[\n'+rows.map(row=>JSON.stringify(row)).join(',\n')+'\n]\n';
}
