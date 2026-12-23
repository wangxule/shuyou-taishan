/** W48 build preview-only merged worlds from current default world + W46 merged-records (66 full cells).
 * Writes public/data/world.v2.merged.json / world.v3.merged.json / world.v4.merged.json + meta.
 * Dynamic: reads current default world contentHash (no hardcoded hashes). Default world.* are NOT touched. */
import fs from 'node:fs'; import crypto from 'node:crypto'; import path from 'node:path';
const D='public/data'; const sha16=(s)=>crypto.createHash('sha256').update(typeof s==='string'?s:Buffer.from(s)).digest('hex').slice(0,16);
const recs=JSON.parse(fs.readFileSync('evidence/pano-w46/integration/merged-records.json','utf8'));
const w0=JSON.parse(fs.readFileSync(path.join(D,'world.v2.json'),'utf8'));
if(recs.sourceWorld!==w0.contentHash) throw new Error('records sourceWorld != current default world: '+recs.sourceWorld+' vs '+w0.contentHash);
const byId=new Map(recs.cells.map(c=>[c.cellId,c])); if(byId.size!==66) throw new Error('expect 66 merged cells');
const out={};
for(const v of ['v2','v3','v4']){
  const src=path.join(D,`world.${v}.json`); const w=JSON.parse(fs.readFileSync(src,'utf8'));
  if(w.contentHash!==w0.contentHash) throw new Error('default world contentHash differs: '+v+' '+w.contentHash);
  const full=w.routes.find(r=>r.id==='full'); if(!full||full.cells.length!==66) throw new Error('full cells != 66');
  let n=0, sumTris=0, sumBytes=0;
  for(const c of full.cells){ const m=byId.get(c.id); if(!m) throw new Error('no merged record '+c.id);
    if(c.contentHash && m.oldCellContentHash && c.contentHash!==m.oldCellContentHash) throw new Error('cell hash drift '+c.id+' '+c.contentHash+' vs '+m.oldCellContentHash);
    c.layers.visual=JSON.parse(JSON.stringify(m.mergedLayer)); c.stats.visualBytes=m.statsPatch.visualBytes; c.stats.triangles=m.statsPatch.triangles;
    c.contentHash=sha16(JSON.stringify(c.layers)); n++; sumTris+=c.stats.triangles; sumBytes+=c.stats.visualBytes; }
  w.contentHash=sha16(JSON.stringify(w.routes));
  const outp=path.join(D,`world.${v}.merged.json`); fs.writeFileSync(outp, JSON.stringify(w));
  out[v]={file:`world.${v}.merged.json`, contentHash:w.contentHash, bytes:fs.statSync(outp).size, cells:n, tris:sumTris, visualBytes:sumBytes};
  console.log(v, out[v].contentHash, out[v].bytes, 'cells', n, 'tris', sumTris, 'visualBytes', sumBytes);
}
if(out.v2.contentHash!==out.v3.contentHash || out.v2.contentHash!==out.v4.contentHash) throw new Error('contentHash differs across v2/v3/v4 merged');
const man=JSON.parse(fs.readFileSync(path.join(D,'merged/manifest.json'),'utf8'));
let g=0,b=0,t=0; for(const f of fs.readdirSync(path.join(D,'merged')).filter(x=>x.endsWith('.gltf'))) g+=fs.statSync(path.join(D,'merged',f)).size; for(const f of fs.readdirSync(path.join(D,'merged')).filter(x=>x.endsWith('.bin'))) b+=fs.statSync(path.join(D,'merged',f)).size; for(const f of fs.readdirSync(path.join(D,'merged/textures'))) t+=fs.statSync(path.join(D,'merged/textures',f)).size;
const meta={ schemaVersion:'w48-merged-preview-1', previewOnly:true, sourceWorld:w0.contentHash, sourceAttractionsHash:w0.attractionsHash, attractionsHash:w0.attractionsHash, mergedContentHash:out.v2.contentHash, contentHash:out.v2.contentHash, files:out, assets:'merged/', cells:66, triangles:man.totals.tris, visualBytes:out.v2.visualBytes, collision:'union collision unchanged (same as default world)', note:'preview-only merged visual layers; collision/nav/gameplay/audio/hlod identical to default world; default world.* untouched', actualAssetBytes:{gltf:g,bin:b,textures:t,total:g+b+t,manifest:fs.statSync(path.join(D,'merged/manifest.json')).size,files:66} };
fs.writeFileSync('public/data/world.v2.merged.meta.json', JSON.stringify(meta,null,1));
console.log('MERGED contentHash', out.v2.contentHash, 'META written');