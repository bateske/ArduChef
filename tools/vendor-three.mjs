// Optional. Refresh the checked-in browser and offline Three.js module.
// npm install --no-save --package-lock=false three@0.186.1 esbuild@0.28.2
// node tools/vendor-three.mjs
// THREE_MODULES can instead name an existing node_modules directory.
import {createRequire} from 'node:module';
import {resolve,dirname,join} from 'node:path';
import {readFileSync as read,writeFileSync as write,existsSync} from 'node:fs';
import {Script} from 'node:vm';

const modules=resolve(process.env.THREE_MODULES||'node_modules');
const project=dirname(modules);
const local=createRequire(join(project,'package.json'));
const esbuild=local('esbuild');
const three=join(modules,'three');
if(JSON.parse(read(join(three,'package.json'))).version!=='0.186.1'||esbuild.version!=='0.28.2')
  throw Error('Use three@0.186.1 and esbuild@0.28.2 for this bundle.');

// The checked-in bundle exposes all of THREE. For a smaller custom build,
// --trim collects direct member reads and lets esbuild discard unused classes.
// Computed access or passing the whole namespace requires the full build.
const renderers=['web/kitten.js','web/pose.js','web/glove.js','web/pointer.js','web/tour.js'].filter(existsSync);
const code=renderers.map(f=>read(f,'utf8')).join('\n');
const direct=/\bTHREE\.([\w$]+)/g;
const names=[...new Set(Array.from(code.matchAll(direct),m=>m[1]))].sort();
const rest=code.replace(direct,'').replace(/^import [^;\n]+/gm,'');
const full=!process.argv.includes('--trim')||!names.length||/\bTHREE\b/.test(rest);
const entry=(full?'export * as THREE from "three";':
  'import {'+names.join(',')+'} from "three";export const THREE={'+names.join(',')+'};')+
  'export {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";';

// Two plain "export const" lines let offline.mjs use its existing module
// wrapper unchanged. The two entry points share one copy of the engine.
const result=await esbuild.build({
  stdin:{contents:entry,resolveDir:project},platform:'browser',
  format:'iife',globalName:'ChefThree',bundle:true,minify:true,write:false,
  legalComments:'inline',target:'es2022',charset:'utf8'
});
const body=result.outputFiles[0].text;
new Script(body);
const exported='// Three.js 0.186.1, MIT. See three-LICENSE.txt and tools/vendor-three.mjs.\n'+
  body+'\nexport const THREE=ChefThree.THREE;\nexport const GLTFLoader=ChefThree.GLTFLoader;\n';
write('web/vendor/three-LICENSE.txt',read(join(three,'LICENSE')));
write('web/vendor/three.js',exported);
console.log('Bundled Three.js and GLTFLoader,',Buffer.byteLength(exported),'bytes,',
  full?'all exports':names.length+' renderer imports');
