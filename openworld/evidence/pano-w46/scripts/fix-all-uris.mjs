import fs from 'node:fs'; import path from 'node:path';
const dir='.tmp/pano-w46/proto-all/chunks'; let n=0, fixed=0;
for(const f of fs.readdirSync(dir).filter(x=>x.endsWith('.gltf'))){ const p=path.join(dir,f); const j=JSON.parse(fs.readFileSync(p,'utf8')); for(const im of j.images||[]) if(im.uri && im.uri.startsWith('textures/')){ im.uri='../'+im.uri; fixed++; } for(const b of j.buffers||[]) if(b.uri && !b.uri.includes('/')) { /* bin is sibling -> ok */ } fs.writeFileSync(p, JSON.stringify(j)); n++; }
console.log('patched', n, 'gltf; texture uris fixed', fixed);