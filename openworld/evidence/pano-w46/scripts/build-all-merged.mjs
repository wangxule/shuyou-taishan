/** W46 build-all-merged.mjs — material-preserved 66-chunk merged static world (full route, post-W47 carve).
 * Per chunk: merge cell visual records (incl. shoulder GLBs) + landmark LOD0 whose station s falls in the cell (whole LOD0).
 * Keeps materials/textures: gltf-transform mergeDocuments -> coalesce scenes -> unpartition -> dedup; textures deduped globally by sha and shared as external files.
 * Writes .tmp/pano-w46/proto-all/chunks/<id>.merged.gltf|.bin and shared textures/ ; manifest .tmp/pano-w46/proto-all/manifest.json
 * NOTE: terrain / citystreet / streetC / pines / interiors NOT included (see W46 plan: terrain stays world-base).
 */
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import { NodeIO, Document } from '@gltf-transform/core';
import { mergeDocuments, unpartition, dedup } from '@gltf-transform/functions';
const ROOT=process.cwd(); const D=path.join(ROOT,'public/data'); const OUT=path.join(ROOT,'.tmp/pano-w46/proto-all');
fs.rmSync(OUT,{recursive:true,force:true}); fs.mkdirSync(path.join(OUT,'chunks'),{recursive:true}); fs.mkdirSync(path.join(OUT,'textures'),{recursive:true});
const world=JSON.parse(fs.readFileSync(path.join(D,'world.v4.json'),'utf8')); const full=world.routes.find(r=>r.id==='full');
const cells=full.cells.slice().sort((a,b)=>a.s[0]-b.s[0]);
function cellOfS(s){ if(s<=cells[0].s[0]) return cells[0]; let lo=0,hi=cells.length-1; while(lo<hi){const m=(lo+hi+1)>>1; if(cells[m].s[0]<=s) lo=m; else hi=m-1;} return cells[lo]; }
const lmByCell=new Map(); for(const a of world.attractions){ const c=cellOfS(a.s); if(!lmByCell.has(c.id)) lmByCell.set(c.id,[]); lmByCell.get(c.id).push(a); }
const io=new NodeIO(); const sha=crypto.createHash('sha256'); const texSeen=new Map(); let texBytes=0;
const t0=Date.now(); const manifest={schemaVersion:'w46-merged-material-all-1', generatedAt:new Date().toISOString(), worldContentHash:world.contentHash, attractionsHash:world.attractionsHash, scope:'full 66 chunks; route visual records (incl W44 shoulder) + landmark LOD0 assigned by station s; materials/textures preserved; terrain/cityStreet/streetC/pines/interiors NOT merged', chunks:[], totals:{} };
for(const c of cells){ const t1=Date.now(); const files=(c.layers.visual?.records||[]).map(r=>path.join(D,r.url)); const lms=lmByCell.get(c.id)||[]; for(const a of lms) files.push(path.join(D,a.lods.lod0.url));
  const doc=new Document(); for(const fp of files){ const d=await io.read(fp); mergeDocuments(doc,d); }
  { const scenes=doc.getRoot().listScenes(); if(scenes.length>1){ const main=scenes[0]; for(const sc of scenes.slice(1)){ for(const n of sc.listChildren()) main.addChild(n); sc.dispose(); } } }
  await doc.transform(unpartition()); await doc.transform(dedup());
  let texCount=0; for(const t of doc.getRoot().listTextures()){ const img=t.getImage(); const mime=t.getMimeType()||'image/png'; const ext=(mime==='image/jpeg'||mime==='image/jpg')?'jpg':mime.split('/')[1]; const h=crypto.createHash('sha256').update(img).digest('hex').slice(0,20); let u=texSeen.get(h); if(!u){ u='textures/'+h+'.'+ext; texSeen.set(h,u); fs.writeFileSync(path.join(OUT,u), Buffer.from(img)); texBytes+=img.byteLength; } t.setURI(u); texCount++; }
  let tris=0, prims=0; for(const m of doc.getRoot().listMeshes()) for(const p of m.listPrimitives()){ prims++; const idx=p.getIndices(); if(idx) tris+=idx.getCount()/3; }
  const name=c.id+'.merged.gltf'; await io.write(path.join(OUT,'chunks',name), doc); const gltfBytes=fs.statSync(path.join(OUT,'chunks',name)).size; const binBytes=fs.statSync(path.join(OUT,'chunks',c.id+'.merged.bin')).size;
  manifest.chunks.push({ id:c.id, tris, verts: doc.getRoot().listAccessors().filter(a=>a.getType()==='VEC3').length? undefined: undefined, materials: doc.getRoot().listMaterials().length, textures: texCount, prims, gltfBytes, binBytes, totalBytes: gltfBytes+binBytes, landmarkIds: lms.map(a=>a.id), files: files.length, mergedMs: Date.now()-t1 });
  console.log(c.id, 'tris', tris, 'gltf', gltfBytes, 'bin', binBytes, 'mats', doc.getRoot().listMaterials().length, 'tex', texCount, 'ms', Date.now()-t1);
}
manifest.totals={chunks:manifest.chunks.length, tris:manifest.chunks.reduce((a,c)=>a+c.tris,0), gltfBytes:manifest.chunks.reduce((a,c)=>a+c.gltfBytes,0), binBytes:manifest.chunks.reduce((a,c)=>a+c.binBytes,0), geometryBytes:manifest.chunks.reduce((a,c)=>a+c.gltfBytes+c.binBytes,0), uniqueTextures:texSeen.size, uniqueTextureBytes:texBytes, totalBytes:manifest.chunks.reduce((a,c)=>a+c.gltfBytes+c.binBytes,0)+texBytes, ms:Date.now()-t0 };
fs.writeFileSync(path.join(OUT,'manifest.json'), JSON.stringify(manifest,null,1)); console.log('TOTALS', JSON.stringify(manifest.totals));

