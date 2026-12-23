/** W46 build-pilot4-embedded.mjs — embedded single-file GLB for pilot4 chunks (fast app load; no 166 texture requests).
 * Uses the same merge pipeline as build-all-merged but writes an embedded GLB (io.writeBinary after dedup).
 */
import fs from 'node:fs'; import path from 'node:path';
import { NodeIO, Document } from '@gltf-transform/core';
import { mergeDocuments, unpartition, dedup } from '@gltf-transform/functions';
const ROOT=process.cwd(); const D=path.join(ROOT,'public/data'); const OUT=path.join(ROOT,'.tmp/pano-w46/pilot4/embedded');
fs.mkdirSync(OUT,{recursive:true});
const world=JSON.parse(fs.readFileSync(path.join(D,'world.v4.json'),'utf8')); const full=world.routes.find(r=>r.id==='full'); const cells=full.cells.slice().sort((a,b)=>a.s[0]-b.s[0]);
function cellOfS(s){ if(s<=cells[0].s[0]) return cells[0]; let lo=0,hi=cells.length-1; while(lo<hi){const m=(lo+hi+1)>>1; if(cells[m].s[0]<=s) lo=m; else hi=m-1;} return cells[lo]; }
const lmByCell=new Map(); for(const a of world.attractions){ const c=cellOfS(a.s); if(!lmByCell.has(c.id)) lmByCell.set(c.id,[]); lmByCell.get(c.id).push(a); }
const io=new NodeIO(); const PILOT=['full-009','full-015','full-018','full-061'];
for(const id of PILOT){ const c=cells.find(x=>x.id===id); const files=(c.layers.visual?.records||[]).map(r=>path.join(D,r.url)); for(const a of lmByCell.get(id)||[]) files.push(path.join(D,a.lods.lod0.url));
  const doc=new Document(); for(const fp of files){ const d=await io.read(fp); mergeDocuments(doc,d); }
  { const scenes=doc.getRoot().listScenes(); if(scenes.length>1){ const main=scenes[0]; for(const sc of scenes.slice(1)){ for(const n of sc.listChildren()) main.addChild(n); sc.dispose(); } } }
  await doc.transform(unpartition()); await doc.transform(dedup());
  const bin=await io.writeBinary(doc); const out=path.join(OUT,id+'.merged.glb'); fs.writeFileSync(out, bin);
  let tris=0; for(const m of doc.getRoot().listMeshes()) for(const p of m.listPrimitives()){ const ix=p.getIndices(); if(ix) tris+=ix.getCount()/3; }
  console.log(id, 'glb', bin.length, 'tris', tris, 'mats', doc.getRoot().listMaterials().length, 'tex', doc.getRoot().listTextures().length);
}