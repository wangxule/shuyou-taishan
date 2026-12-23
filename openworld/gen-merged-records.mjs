/** W46 gen-merged-records.mjs — integration artifact: per-cell merged visual layer + record payloads (for world writer).
 * Reads proto-all manifest (post-W47 build) + current world.v4; emits merged-records.json / merged-layers-patch.json
 * and a dry-run preview of new cell.contentHash / world.contentHash for the pilot-4. Does NOT write public/data. */
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const R=process.cwd(); const D=path.join(R,'public/data'); const T=path.join(R,'.tmp/pano-w46');
const sha16=(b)=>crypto.createHash('sha256').update(b).digest('hex').slice(0,16);
const man=JSON.parse(fs.readFileSync(path.join(T,'proto-all/manifest.json'),'utf8'));
const world=JSON.parse(fs.readFileSync(path.join(D,'world.v4.json'),'utf8')); const full=world.routes.find(r=>r.id==='full');
const pilot=['full-009','full-015','full-018','full-061'];
const chunks=new Map(man.chunks.map(c=>[c.id,c]));
const records=[];
for(const c of full.cells){ const mc=chunks.get(c.id); if(!mc){ console.log('MISSING merged chunk for', c.id); continue; }
  const gltf=path.join(T,'proto-all',mc.id+'.merged.gltf'); const bin=path.join(T,'proto-all',mc.id+'.merged.bin');
  const glbBuf=fs.readFileSync(gltf); const binBuf=fs.readFileSync(bin); const gltfSha=sha16(glbBuf); const binSha=sha16(binBuf);
  const rec={ schemaVersion:'gltf2', triangles:mc.tris, url:'merged/'+mc.id+'.merged.gltf', bytes:glbBuf.length, sha256:gltfSha, merged:true, materials:mc.materials, textures:mc.textures, prims:mc.prims, binUrl:'merged/'+mc.id+'.merged.bin', binBytes:binBuf.length, binSha256:binSha };
  const layer={ format:'glb', merged:true, bytes:glbBuf.length, triangles:mc.tris, records:[rec], artSet:'w46-merged', materials:mc.materials, textures:mc.textures, steps:c.layers.visual?.steps ?? 0, provenance:{ schemaVersion:'w46-merged-1', generator:'W46 build-all-merged.mjs (gltf-transform merge, materials preserved, shared textures)', sourceWorld:world.contentHash, sourceAttractionsHash:world.attractionsHash, note:'merged static chunk: route visual records + landmark LOD0 (station-s cell) -> one chunk; terrain world-base not included; collision remains union' } };
  // dry-run hashes on a layered copy of this cell
  const newLayers={ ...c.layers, visual: layer }; const cellContentHash=sha16(JSON.stringify(newLayers));
  records.push({ cellId:c.id, s:c.s, inPilot4: pilot.includes(c.id), mergedRecord:rec, mergedLayer:layer, statsPatch:{ visualBytes:glbBuf.length, triangles:mc.tris }, oldCellContentHash:c.contentHash, newCellContentHash:cellContentHash, oldVisualBytes:c.layers.visual?.bytes ?? 0, oldVisualTriangles:c.layers.visual?.triangles ?? 0, landmarkIds:mc.landmarkIds||[] });
}
const outDir=path.join(T,'integration'); fs.mkdirSync(outDir,{recursive:true});
fs.writeFileSync(path.join(outDir,'merged-records.json'), JSON.stringify({ schemaVersion:'w46-merged-records-1', generatedAt:new Date().toISOString(), sourceWorld:world.contentHash, sourceAttractionsHash:world.attractionsHash, mergedBuildWorld:man.worldContentHash, mergedBuildAttractions:man.attractionsHash, note:'per-cell merged visual layer + record for world writer; assets expected at public/data/merged/<cell>.merged.gltf|.bin + shared textures/ (430 files, 153,391,861 B); dry-run hashes computed from current world.v4 (cell.contentHash=sha16(JSON.stringify(newLayers))).', pilot4:pilot, cells:records }, null, 1));
// world patch preview (pilot4 only) — for hash arithmetic check
const w2=JSON.parse(JSON.stringify(world)); const ff=w2.routes.find(r=>r.id==='full'); let n=0; for(const c of ff.cells){ const rec=records.find(x=>x.cellId===c.id); if(!rec||!rec.inPilot4) continue; c.layers.visual=rec.mergedLayer; c.stats.visualBytes=rec.statsPatch.visualBytes; c.stats.triangles=rec.statsPatch.triangles; c.contentHash=rec.newCellContentHash; n++; } w2.contentHash=sha16(JSON.stringify(w2.routes));
fs.writeFileSync(path.join(outDir,'pilot4-dryrun-world-preview.json'), JSON.stringify({ appliedCells:n, newContentHash:w2.contentHash, oldContentHash:world.contentHash, note:'dry run only — not written to public/data' }, null, 1));
console.log('cells',records.length,'pilot4',records.filter(r=>r.inPilot4).map(r=>r.cellId).join(',')); console.log('pilot4 dryrun new contentHash', w2.contentHash, 'old', world.contentHash);
console.log('sample layer', JSON.stringify(records.find(r=>r.cellId==='full-009').mergedLayer).slice(0,500));