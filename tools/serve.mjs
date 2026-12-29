import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const types={
  css:'text/css', js:'text/javascript', html:'text/html', txt:'text/plain; charset=utf-8',
  ttf:'font/ttf', webp:'image/webp', jpg:'image/jpeg', svg:'image/svg+xml', mp3:'audio/mpeg', wasm:'application/wasm',
  bin:'application/octet-stream', pack:'application/octet-stream', glb:'model/gltf-binary', json:'application/json'
};
const port=Number(process.env.PORT||8055);
createServer(async(req,res)=>{
  try {
    const path=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
    const match=/^(?:(?:assets|dishes|thumbs|releases|sounds|biscuit(?:\/say)?|vendor(?:\/emulator)?)\/)?[\w-]+\.([a-z0-9]+)$/.exec(path);
    if(!match||!Object.hasOwn(types,match[1]))throw Error();
    const data=await readFile('web/'+path);
    // .pack is a gzip archive for the application to unpack, not a
    // transfer encoding for the HTTP client to strip.
    res.writeHead(200,{'Content-Type':types[match[1]],'Content-Length':data.length,
      'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
    res.end(data);
  } catch {res.writeHead(404);res.end();}
}).listen(port,'127.0.0.1',()=>console.log('ArduChef at http://127.0.0.1:'+port));
