// M2 batch validator: all 26 stops (25 route stops + daimiao) need a layout, a real GLB, 2+ cameras and PBR evidence.
import { readFileSync, existsSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const stops = JSON.parse(readFileSync(join(root, 'data/v2/landmarks.seed.json'), 'utf8').replace(/^\uFEFF/, ''))
const existing = new Set(['daimiao', 'hongmengong', 'shibapan'])
let checks = 0, failures = 0; const ok = (c, m) => { checks++; if (!c) { failures++; console.log('FAIL ' + m) } }
function glbJson(p) { const b = readFileSync(p); if (b.readUInt32LE(0) !== 0x46546c67) throw new Error('bad GLB'); const n = b.readUInt32LE(12); return JSON.parse(b.subarray(20, 20 + n).toString('utf8')) }
function triCount(g) { let t = 0; for (const m of g.meshes || []) for (const pr of m.primitives || []) { if ((pr.mode ?? 4) !== 4 || pr.attributes?.POSITION === undefined) continue; t += Math.floor((pr.indices !== undefined ? g.accessors[pr.indices].count : g.accessors[pr.attributes.POSITION].count) / 3) } return t }
const missing = []; const rows = []
for (const s of stops) {
  const id = s.id; const lp = join(root, 'public/v2/layout', id + '.json');
  if (!existsSync(lp)) { missing.push(id); continue }
  const l = JSON.parse(readFileSync(lp, 'utf8'));
  ok(l.id === id, id + ': layout id'); ok(l.units === 'm', id + ': units m');
  ok(Array.isArray(l.cameras) && l.cameras.length >= 2, id + ': >=2 cameras');
  for (const c of l.cameras || []) ok(Array.isArray(c.position) && c.position.length === 3 && Array.isArray(c.target) && c.target.length === 3, id + ': camera vectors ' + c.id);
  ok(l.defaultCamera && (l.cameras || []).some(c => c.id === l.defaultCamera), id + ': defaultCamera exists');
  ok(l.dimensionsM && ['x','y','z'].every(k => Number.isFinite(l.dimensionsM[k]) && l.dimensionsM[k] > 0), id + ': dimensionsM finite');
  const gp = join(root, 'public', l.glb || ''); ok(existsSync(gp), id + ': glb exists ' + l.glb);
  if (!existsSync(gp)) continue;
  let g; try { g = glbJson(gp) } catch (e) { ok(false, id + ': GLB parse ' + e.message); continue }
  const tris = triCount(g), ms = g.materials || []
  const bc = ms.filter(m => m.pbrMetallicRoughness?.baseColorTexture).length, nm = ms.filter(m => m.normalTexture).length
  const rm = ms.filter(m => m.pbrMetallicRoughness?.metallicRoughnessTexture).length, em = ms.filter(m => m.emissiveTexture || (m.emissiveFactor || []).some(x => x > 0)).length
  if (!existing.has(id)) {
    ok((l.glb || '') === 'v2/models/landmarks/' + id + '.glb', id + ': new glb path in landmarks/');
    ok(tris >= 25000, id + ': >=25k tris (got ' + tris + ')');
    ok(bc > 0, id + ': has baseColorTexture (' + bc + ')');
    ok(nm > 0, id + ': has normalTexture (' + nm + ')');
    ok(ms.length >= 4, id + ': >=4 materials');
  }
  ok((g.images || []).every(im => !im.uri || im.uri.startsWith('data:')), id + ': no external image URIs');
  ok((l.references || []).every(r => existsSync(join(root, r.file || ''))), id + ': reference files exist');
  rows.push({ id, tris, mb: +(statSync(gp).size / 1048576).toFixed(1), bc, nm, rm, em, cams: l.cameras.length, refs: (l.references || []).length })
}
for (const r of rows) console.log(r.id.padEnd(14), String(r.tris).padStart(7), r.mb + 'MB', 'bc=' + r.bc, 'n=' + r.nm, 'rm=' + r.rm, 'em=' + r.em, 'cams=' + r.cams, 'refs=' + r.refs)
console.log('M2 landmarks: ' + rows.length + '/26 layouts; missing: ' + (missing.join(', ') || 'none'))
console.log('M2 checks: ' + checks + ', failures: ' + failures)
if (missing.length) { console.log('M2 PENDING: ' + missing.length); process.exit(2) }
process.exit(failures ? 1 : 0)