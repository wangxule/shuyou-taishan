import fs from 'node:fs'; import path from 'node:path';
const root='.tmp/pano-w46/proto-all'; const dir=path.join(root,'chunks');
let n=0; for(const f of fs.readdirSync(dir)){ if(f.endsWith('.gltf')||f.endsWith('.bin')){ fs.renameSync(path.join(dir,f), path.join(root,f)); n++; } }
for(const f of fs.readdirSync(root).filter(x=>x.endsWith('.gltf'))){ const p=path.join(root,f); const j=JSON.parse(fs.readFileSync(p,'utf8')); for(const im of j.images||[]) if(im.uri && im.uri.startsWith('../textures/')) im.uri=im.uri.slice(3); fs.writeFileSync(p, JSON.stringify(j)); }
console.log('moved', n, 'files to proto-all root; uris reset');
// manifest: also update chunk glb paths note
const m=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8')); for(const c of m.chunks){ c.gltfPath=c.id+'.merged.gltf'; c.binPath=c.id+'.merged.bin'; } fs.writeFileSync(path.join(root,'manifest.json'), JSON.stringify(m));
// remove chunks dir if only textures left? leave it.
console.log('done');