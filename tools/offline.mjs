// Bundle the site into a single local HTML file. No npm packages, downloads
// or external fonts are needed. Only the small application uses this module
// transform, the large media payload is written separately below.
import {readFileSync as read, writeFileSync as write, mkdirSync,existsSync,readdirSync} from 'node:fs';
import {Script} from 'node:vm';
import './web-art.mjs';
import {inlineEmulator} from './emulator-build.mjs';
import {kitchen} from './kitchen.mjs';

const source=file=>read('web/'+file,'utf8').replaceAll('\r\n','\n');
const mime={ttf:'font/ttf',webp:'image/webp',svg:'image/svg+xml',mp3:'audio/mpeg',pack:'application/octet-stream',txt:'text/plain;charset=utf-8',
  glb:'model/gltf-binary',json:'application/json'};
function dataURL(file) {
  const type=mime[file.split('.').pop()];
  if(!type)throw Error('Unsupported offline asset '+file);
  return 'data:'+type+';base64,'+read('web/'+file).toString('base64');
}

const {dishes,thumbs,editions}=await kitchen();
const mascotModules=['wool','yarn','gait','pose','kitten','glove','pointer','tour'].filter(name=>existsSync('web/'+name+'.js'));
const order=['codec','cart','serial','install','vendor/sqlite-rows','imports','art','catalog','sounds',
  'emulator','ui','setup','devices','vendor/three',...mascotModules,'loading','app'];
const provided=new Map();
let js='"use strict";\nconst modules = Object.create(null);\n';
for(const name of order) {
  const names=[];
  const src=source(name+'.js')
    .replace(/^import\s*\{([^}]+)\}\s*from\s*['"]\.\/([^'"]+)\.js['"];?$/gm,(_,list,dep)=>{
      const args=list.split(',').map(s=>s.trim()).filter(Boolean).map(item=>{
        const [key,alias]=item.split(/\s+as\s+/);
        if(!provided.get(dep)?.includes(key))throw Error(name+' needs '+key+' from '+dep+' earlier in offline order.');
        return alias?key+':'+alias:key;
      });
      return 'const {'+args.join(',')+'} = modules["'+dep+'"];';
    })
    .replace(/^export ((?:async )?(?:function\*?|const|class) ([\w$]+))/gm,(_,decl,key)=>{names.push(key);return decl;})
    .replaceAll("'sounds/kitchen.mp3'",()=>JSON.stringify(dataURL('sounds/kitchen.mp3')));
  provided.set(name,names);
  js+='modules["'+name+'"]=(()=>{\n'+src+'\nreturn {'+names.join(',')+'};\n})();\n';
}
new Script(js);

// asset() looks up these relative URLs for either a static site or one file.
// Only ship final media. Keep source recordings and Blender files separate.
const mascotFiles=['biscuit','biscuit/say'].flatMap(dir=>existsSync('web/'+dir)?
  readdirSync('web/'+dir,{withFileTypes:true})
    .filter(f=>f.isFile()&&/^[\w-]+\.(?:glb|webp|mp3|json)$/.test(f.name))
    .map(f=>dir+'/'+f.name).sort():[]);
const files=[...dishes,...thumbs,...editions.map(e=>e.path),'credits.txt',...mascotFiles];
const assets=Object.fromEntries(files.map(file=>[file,dataURL(file)]));
const prelude=inlineEmulator()+'globalThis.chefFiles='+JSON.stringify(assets)+';\n';
function inlineStyle(file) {
  if(file==='tour.css'&&!existsSync('web/'+file))return '';
  const css=source(file).replace(/url\(\s*['"]?(?:\.\/)?((?:vendor|assets|biscuit)\/[\w-]+\.(?:ttf|webp))['"]?\s*\)/g,
    (_,path)=>'url("'+dataURL(path)+'")');
  return '<style>'+css+'</style>';
}
const licenses=[
  'ArduChef original code only. Recipes, artwork, audio and third-party components keep their own terms.',
  read('LICENSE','utf8'),
  ...['Fredoka-OFL.txt','Nunito-OFL.txt','Arduboy2-LICENSE.txt','emulator/LICENSE.txt','three-LICENSE.txt']
    .map(file=>source('vendor/'+file)),
  read('docs/CART.md','utf8').split('## Arduboy Webtools attribution').pop()
].join('\n').replaceAll('\r\n','\n');
let template=source('index.html');
for(const file of ['style.css','tour.css']) {
  const tag='<link rel="stylesheet" href="'+file+'">';
  if(!template.includes(tag))throw Error('Check '+file+' tag in web/index.html.');
  template=template.replace(tag,()=>inlineStyle(file));
}
// The whole site is in this file. There is nothing left to preload.
template=template.replace(/<link rel="modulepreload"[^>]*>\n/g,'')
  .replace('<script type="module" async src="loading.js"></script>\n','');
const appTag='<script type="module" src="app.js"></script>';
if(!template.includes(appTag))throw Error('Check app.js tag in web/index.html.');
const html=template
  .replace(/(src|href)="(?:\.\/)?((?:assets|biscuit)\/[\w-]+\.(?:webp|svg)|credits\.txt)"/g,(_,attr,path)=>attr+'="'+dataURL(path)+'"')
  .replace('</html>',()=>'<!--\n'+licenses.replaceAll('-->','-- >')+'\n-->\n</html>')
  .replace(appTag,()=>'<script>\n'+prelude+'</script>\n<script>\n'+js.replace(/<\/script/gi,'<\\/script')+'\n</script>');
mkdirSync('build',{recursive:true});
write('build/ArduChef.html',html);
console.log('Built build/ArduChef.html ('+Buffer.byteLength(html)+' bytes, '+dishes.length+' dish illustrations, '+thumbs.length+' meal thumbnails, '+mascotFiles.length+' kitten assets)');
