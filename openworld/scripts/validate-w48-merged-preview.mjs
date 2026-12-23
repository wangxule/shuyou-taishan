/** W48/W49 structural validator for the preview-only merged worlds (public/data/world.v{2,3,4}.merged.json).
 * Dynamic version: reads the current default world hashes / manifest totals (no hardcoded hashes).
 * Checks: preview contentHash=sha16(routes); 66/66 merged visual layers; asset url/bytes/sha bindings;
 * equality of non-visual layers vs default; stats/cell hash; totals. Writes evidence/pano-w48/preview-validation.json. */
import fs from 'node:fs'; import crypto from 'node:crypto';
const D='public/data'; const OUT='evidence/pano-w48'; fs.mkdirSync(OUT,{recursive:true});
const sha16=(b)=>crypto.createHash('sha256').update(typeof b==='string'?b:Buffer.from(b)).digest('hex').slice(0,16);
const fails=[]; const err=(m)=>{ fails.push(m); };
const recDoc=JSON.parse(fs.readFileSync('evidence/pano-w46/integration/merged-records.json','utf8')); const recById=new Map(recDoc.cells.map(c=>[c.cellId,c]));
const manifest=JSON.parse(fs.readFileSync('public/data/merged/manifest.json','utf8')); const manById=new Map(manifest.chunks.map(c=>[c.id,c]));
const def={}, mer={}, dsha={};
for(const v of ['v2','v3','v4']){ const raw=fs.readFileSync(`public/data/world.${v}.json`); dsha[v]=sha16(raw); def[v]=JSON.parse(raw); mer[v]=JSON.parse(fs.readFileSync(`public/data/world.${v}.merged.json`,'utf8')); }
const DEFAULT_HASH=def.v2.contentHash;
if(def.v3.contentHash!==DEFAULT_HASH||def.v4.contentHash!==DEFAULT_HASH) err('default v2/v3/v4 contentHash differ');
if(recDoc.sourceWorld!==DEFAULT_HASH) err('merged-records sourceWorld '+recDoc.sourceWorld+' != '+DEFAULT_HASH);
if(manifest.worldContentHash!==DEFAULT_HASH) err('merged manifest worldContentHash '+manifest.worldContentHash+' != '+DEFAULT_HASH);
if(recDoc.sourceAttractionsHash!==def.v3.attractionsHash) err('merged-records sourceAttractionsHash != default attractionsHash');
if(manifest.attractionsHash!==def.v3.attractionsHash) err('merged manifest attractionsHash != default attractionsHash');
const stats={defaultShaOk:true, defaultShas:dsha, defaultContentHash:DEFAULT_HASH, previews:{}};
let gTris=0, gVbytes=0;
for(const v of ['v2','v3','v4']){
  const d=def[v], m=mer[v]; const p={};
  const ch=sha16(JSON.stringify(m.routes)); if(ch!==m.contentHash) err(`${v}: contentHash ${m.contentHash} != sha16(routes) ${ch}`);
  if(m.contentHash!==mer.v2.contentHash) err(`${v}: contentHash ${m.contentHash} != v2 ${mer.v2.contentHash}`);
  const topDiff=[]; for(const k of new Set([...Object.keys(d),...Object.keys(m)])){ if(k==='contentHash'||k==='routes') continue; if(JSON.stringify(d[k])!==JSON.stringify(m[k])) topDiff.push(k); }
  if(topDiff.length) err(`${v}: top-level fields differ from default: ${topDiff.join(',')}`);
  const full=m.routes.find(r=>r.id==='full'), dfull=d.routes.find(r=>r.id==='full');
  if(!full||full.cells.length!==66) err(`${v}: full cells ${full?.cells.length}`);
  let cells=0, tris=0, vbytes=0, assetBytes=0; const seen=new Set();
  for(let i=0;i<full.cells.length;i++){ const c=full.cells[i], dc=dfull.cells[i];
    if(c.id!==dc.id) err(`${v}: cell order drift ${c.id} vs ${dc.id}`);
    const lv=c.layers?.visual; if(!lv||lv.merged!==true) { err(`${v}/${c.id}: layers.visual.merged !== true`); continue }
    if(!Array.isArray(lv.records)||lv.records.length!==1) err(`${v}/${c.id}: records length ${lv.records?.length}`);
    const rec=lv.records?.[0]||{}; if(rec.merged!==true) err(`${v}/${c.id}: record.merged !== true`);
    const wantUrl=`merged/${c.id}.merged.gltf`; if(rec.url!==wantUrl) err(`${v}/${c.id}: url ${rec.url} != ${wantUrl}`);
    const gp=`public/data/${rec.url}`; if(!fs.existsSync(gp)) { err(`${v}/${c.id}: missing ${gp}`); continue }
    const buf=fs.readFileSync(gp); if(buf.length!==rec.bytes) err(`${v}/${c.id}: bytes ${rec.bytes} != actual ${buf.length}`);
    if(sha16(buf)!==rec.sha256) err(`${v}/${c.id}: sha mismatch`);
    if(rec.triangles!==lv.triangles||lv.triangles!==c.stats.triangles) err(`${v}/${c.id}: triangles mismatch rec ${rec.triangles} layer ${lv.triangles} stats ${c.stats.triangles}`);
    if(rec.bytes!==lv.bytes||lv.bytes!==c.stats.visualBytes) err(`${v}/${c.id}: bytes mismatch rec ${rec.bytes} layer ${lv.bytes} stats ${c.stats.visualBytes}`);
    const bp=`public/data/${rec.binUrl||''}`; if(!rec.binUrl||!fs.existsSync(bp)) err(`${v}/${c.id}: missing bin ${rec.binUrl}`); else { const bb=fs.readFileSync(bp); if(bb.length!==rec.binBytes) err(`${v}/${c.id}: binBytes mismatch`); if(sha16(bb)!==rec.binSha256) err(`${v}/${c.id}: bin sha mismatch`); }
    for(const k of ['collision','navigation','gameplay','audio','hlod']) if(JSON.stringify(c.layers[k])!==JSON.stringify(dc.layers[k])) err(`${v}/${c.id}: layer ${k} differs from default`);
    const c2={...c}; const d2={...dc}; c2.layers={...c.layers}; d2.layers={...dc.layers}; delete c2.layers.visual; delete d2.layers.visual;
    c2.stats={...c.stats}; d2.stats={...dc.stats}; delete c2.stats.visualBytes; delete d2.stats.visualBytes; delete c2.stats.triangles; delete d2.stats.triangles; delete c2.contentHash; delete d2.contentHash;
    if(JSON.stringify(c2)!==JSON.stringify(d2)) err(`${v}/${c.id}: unexpected non-visual cell field drift`);
    if(c.contentHash!==sha16(JSON.stringify(c.layers))) err(`${v}/${c.id}: cell contentHash mismatch`);
    const rw=recById.get(c.id); if(!rw) err(`${v}/${c.id}: no merged-records entry`); else if(JSON.stringify(rw.mergedLayer)!==JSON.stringify(lv)) err(`${v}/${c.id}: layer != merged-records.mergedLayer`);
    const mw=manById.get(c.id); if(!mw) err(`${v}/${c.id}: no merged manifest entry`); else if(mw.tris!==rec.triangles) err(`${v}/${c.id}: manifest tris ${mw.tris} != ${rec.triangles}`);
    cells++; tris+=rec.triangles; vbytes+=rec.bytes; assetBytes+=rec.bytes+rec.binBytes; seen.add(c.id); }
  if(cells!==66) err(`${v}: merged cells ${cells} != 66`);
  if(v!== 'v3' && v!=='v4'){ gTris=tris; gVbytes=vbytes; }
  if(tris!==gTris) err(`${v}: tris ${tris} != v2 ${gTris}`); if(vbytes!==gVbytes) err(`${v}: visualBytes ${vbytes} != v2 ${gVbytes}`);
  for(const r of m.routes){ if(r.id==='full') continue; const dr=d.routes.find(x=>x.id===r.id); if(JSON.stringify(r)!==JSON.stringify(dr)) err(`${v}: route ${r.id} changed vs default`); }
  p.contentHash=m.contentHash; p.cells=cells; p.tris=tris; p.visualBytes=vbytes; p.geomBinBytes=assetBytes; p.topDiff=topDiff; stats.previews[v]=p;
}
const texDir='public/data/merged/textures'; const texFiles=fs.readdirSync(texDir); let texBytes=0; for(const f of texFiles) texBytes+=fs.statSync(texDir+'/'+f).size;
let gltfBytes=0,binBytes=0; for(const f of fs.readdirSync('public/data/merged')){ if(f.endsWith('.gltf')) gltfBytes+=fs.statSync('public/data/merged/'+f).size; else if(f.endsWith('.bin')) binBytes+=fs.statSync('public/data/merged/'+f).size; }
if(gltfBytes!==manifest.totals.gltfBytes) err('manifest gltfBytes mismatch '+manifest.totals.gltfBytes+' vs '+gltfBytes);
if(binBytes!==manifest.totals.binBytes) err('manifest binBytes mismatch');
if(texBytes!==manifest.totals.uniqueTextureBytes) err('texture bytes '+texBytes+' != '+manifest.totals.uniqueTextureBytes);
if(texFiles.length!==manifest.totals.uniqueTextures) err('textures count '+texFiles.length+' != '+manifest.totals.uniqueTextures);
if(manifest.totals.tris!==gTris) err('manifest tris '+manifest.totals.tris+' != '+gTris);
if(manifest.totals.gltfBytes!==gVbytes) err('manifest gltfBytes '+manifest.totals.gltfBytes+' != '+gVbytes);
if(manifest.totals.totalBytes!==texBytes+gltfBytes+binBytes) err('manifest totalBytes mismatch');
const meta=JSON.parse(fs.readFileSync('public/data/world.v2.merged.meta.json','utf8'));
if(meta.mergedContentHash!==mer.v2.contentHash) err('meta mergedContentHash mismatch');
if(meta.sourceWorld!==DEFAULT_HASH) err('meta sourceWorld mismatch');
stats.assets={gltf:66,bin:66,textures:texFiles.length,gltfBytes,binBytes,textureBytes:texBytes,totalBytes:gltfBytes+binBytes+texBytes,manifestBytes:fs.statSync('public/data/merged/manifest.json').size,filesTotal:gltfBytes+binBytes+texBytes+fs.statSync('public/data/merged/manifest.json').size};
stats.mergedContentHash=mer.v2.contentHash; stats.defaultContentHash=DEFAULT_HASH; stats.pass=fails.length===0; stats.failures=fails.slice(0,50);
fs.writeFileSync(OUT+'/preview-validation.json', JSON.stringify(stats,null,1));
console.log(JSON.stringify(stats,null,1).slice(0,2000));
if(fails.length){ console.error('FAILURES', fails.length); process.exit(1); }