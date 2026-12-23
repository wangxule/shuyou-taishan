import fs from 'node:fs'; import path from 'node:path';
const OUT='.tmp/pano-w46/proto-all'; const CH=path.join(OUT,'chunks');
let n=0; for(const f of fs.readdirSync(CH)){ if(!(f.endsWith('.gltf')||f.endsWith('.bin'))) continue; fs.renameSync(path.join(CH,f), path.join(OUT,f)); n++; }
for(const f of fs.readdirSync(OUT).filter(x=>x.endsWith('.gltf'))){ const p=path.join(OUT,f); const j=JSON.parse(fs.readFileSync(p,'utf8')); for(const im of j.images||[]) if(im.uri && im.uri.startsWith('../textures/')) im.uri=im.uri.slice(3); fs.writeFileSync(p, JSON.stringify(j)); }
const mp=path.join(OUT,'manifest.json'); if(fs.existsSync(mp)){ const m=JSON.parse(fs.readFileSync(mp,'utf8')); for(const c of m.chunks){ c.gltfPath=c.id+'.merged.gltf'; c.binPath=c.id+'.merged.bin'; } fs.writeFileSync(mp, JSON.stringify(m)); }
console.log('finalize layout: moved', n, 'files; gltf/texture URIs textures/...');