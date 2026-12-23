import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import { NodeIO, Document } from '@gltf-transform/core';
import { mergeDocuments, unpartition, dedup } from '@gltf-transform/functions';
const t0=Date.now(); const io=new NodeIO();
const w=JSON.parse(fs.readFileSync('public/data/world.v4.json','utf8')); const c=w.routes.find(r=>r.id==='full').cells.find(x=>x.id==='full-009');
const files=(c.layers.visual.records||[]).map(r=>'public/data/'+r.url);
for(const a of w.attractions.filter(a=>['yitianmen','hongmengong'].includes(a.id))) files.push('public/data/'+a.lods.lod0.url);
const target=new Document(); for(const fp of files){ const d=await io.read(fp); mergeDocuments(target,d); }
// coalesce all source scenes into one default scene (mergeDocuments keeps one scene per source)
{ const scenes = target.getRoot().listScenes(); const main = scenes[0]; for (const sc of scenes.slice(1)) { for (const n of sc.listChildren()) main.addChild(n); sc.dispose(); } console.log('scenes coalesced ->', target.getRoot().listScenes().length, 'children', main.listChildren().length); }
await target.transform(unpartition()); console.log('after merge', Date.now()-t0, 'tex', target.getRoot().listTextures().length, 'mat', target.getRoot().listMaterials().length, 'meshes', target.getRoot().listMeshes().length, 'nodes', target.getRoot().listNodes().length);
await target.transform(dedup()); console.log('after dedup', Date.now()-t0, 'tex', target.getRoot().listTextures().length, 'mat', target.getRoot().listMaterials().length);
const OUT='.tmp/pano-w46/proto-pilot'; fs.rmSync(OUT,{recursive:true,force:true}); fs.mkdirSync(path.join(OUT,'textures'),{recursive:true});
const seen=new Map(); let i=0; for(const t of target.getRoot().listTextures()){ const img=t.getImage(); const mime=t.getMimeType()||'image/png'; const ext=(mime==='image/jpeg'||mime==='image/jpg')?'jpg':mime.split('/')[1]; const h=crypto.createHash('sha256').update(img).digest('hex').slice(0,20); let u=seen.get(h); if(!u){ u='textures/'+h+'.'+ext; seen.set(h,u); fs.writeFileSync(path.join(OUT,u), Buffer.from(img)); } t.setURI(u); i++; }
console.log('textures', i, 'unique files', seen.size, 'bytes', [...seen.values()].reduce((a,u)=>a+fs.statSync(path.join(OUT,u)).size,0));
await io.write(path.join(OUT,'full-009.merged.gltf'), target);
const st=fs.statSync(path.join(OUT,'full-009.merged.gltf')); const bin=fs.statSync(path.join(OUT,'full-009.merged.bin')); console.log('gltf', st.size, 'bin', bin.size, 'total', st.size+bin.size+[...seen.values()].reduce((a,u)=>a+fs.statSync(path.join(OUT,u)).size,0), 'ms', Date.now()-t0);
console.log('files', fs.readdirSync(OUT).filter(f=>!f.startsWith('textures')).join(','));
const glb = await io.writeBinary(target); fs.writeFileSync(path.join(OUT,'full-009.merged.glb'), glb); console.log('embedded glb', glb.length);
