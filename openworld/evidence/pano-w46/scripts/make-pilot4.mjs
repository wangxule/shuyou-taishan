/** W46 make-pilot4.mjs — build temp pilot-4 world (route-intercept friendly; no public write).
 * Applies merged-records to full-009/015/018/061 in world.v2 (+world.v4 copy), rewrites asset urls to
 * '../.tmp/pano-w46/proto-all/<file>' so the vite dev server can serve them from .tmp; recompute hashes.
 * Output: .tmp/pano-w46/pilot4/world.v2.json, world.v4.json, meta.json
 */
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const R=process.cwd(); const T=path.join(R,'.tmp/pano-w46'); const sha16=(s)=>crypto.createHash('sha256').update(typeof s==='string'?s:Buffer.from(s)).digest('hex').slice(0,16);
const recs=JSON.parse(fs.readFileSync(path.join(T,'integration/merged-records.json'),'utf8')); const byId=new Map(recs.cells.map(c=>[c.cellId,c]));
const PILOT=['full-009','full-015','full-018','full-061'];
const PREFIX='../.tmp/pano-w46/proto-all/';
function patchWorld(file, out){ const w=JSON.parse(fs.readFileSync(file,'utf8')); let n=0; let sameLayers=true;
  for(const r of w.routes) for(const c of r.cells){ if(!PILOT.includes(c.id)) continue; const m=byId.get(c.id); if(!m) throw new Error('no rec '+c.id);
    const layer=JSON.parse(JSON.stringify(m.mergedLayer)); for(const rc of layer.records){ rc.url=PREFIX+rc.url.replace('merged/',''); } layer.records[0].binUrl=PREFIX+layer.records[0].binUrl.replace('merged/','');
    // verify old cell hash matches precomputed one (only if cell layers unmodified by later W47 edits)
    if(c.contentHash!==m.oldCellContentHash) console.log('NOTE cell hash changed since records gen:', c.id, c.contentHash, m.oldCellContentHash);
    c.layers.visual=layer; c.stats.visualBytes=layer.bytes; c.stats.triangles=layer.triangles; c.contentHash=sha16(JSON.stringify(c.layers)); n++; }
  w.contentHash=sha16(JSON.stringify(w.routes)); fs.writeFileSync(out, JSON.stringify(w)); console.log('wrote', path.basename(out), 'cells', n, 'contentHash', w.contentHash); return w.contentHash; }
fs.mkdirSync(path.join(T,'pilot4'),{recursive:true});
const h2=patchWorld(path.join(R,'public/data/world.v2.json'), path.join(T,'pilot4/world.v2.json'));
const h4=patchWorld(path.join(R,'public/data/world.v4.json'), path.join(T,'pilot4/world.v4.json'));
fs.writeFileSync(path.join(T,'pilot4/meta.json'), JSON.stringify({ pilot: PILOT, contentHashV2:h2, contentHashV4:h4, sourceWorldContentHash: recs.sourceWorld, urlPrefix:PREFIX, note:'temp pilot-4 world for route interception; assets served from .tmp/pano-w46/proto-all via ../.tmp/... url; no public write' }, null, 1));