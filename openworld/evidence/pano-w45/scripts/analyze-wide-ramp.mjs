/** W45 analyze-wide-ramp.mjs — before/after top-ground lateral profile for the 13-col wide-ramp candidate.
 * Samples each full chunk's union route-ground ramp rows at lats 0..±8 m (the ramp rows give x/y/z/tx/tz).
 * before = W31 union doc GroundSampler; after = candidate doc (wide-lat ramp) GroundSampler.
 * Outputs .tmp/pano-w45/proto/wide-ramp/lateral-analysis.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { GroundSampler } from '../../scripts/lib/spatial-geom.mjs';
const ROOT = process.cwd();
const DATA = path.join(ROOT, 'public/data');
const OUT = path.join(ROOT, '.tmp/pano-w45/proto/wide-ramp');
const union = JSON.parse(fs.readFileSync(path.join(DATA, 'spatial/walkable-union.json'), 'utf8'));
const chunks = union.chunks.filter((c) => c.zone === 'full');
const LATS = [-8, -7.5, -7, -6.5, -5.5, -4.5, -3.2, -2.5, -2.3, 0, 2.3, 2.5, 3.2, 4.5, 5.5, 6.5, 7, 7.5, 8];
const stats = {}; for (const l of LATS) stats[l] = { n: 0, voidB: 0, voidA: 0, sumB: 0, sumA: 0, dropB: 0, dropA: 0, minB: 0, minA: 0, lt05B: 0, lt05A: 0, lt10B: 0, lt10A: 0 };
const perChunk = [];
let totalSamples = 0; let badRows = []; // rows where before has a big drop but after fixes it
function probe(sampler, x, z, yRef) { const h = sampler.ray(x, z, yRef + 10, yRef - 30); return h ? h.y - yRef : null; }
for (const c of chunks) {
  if (c.id === 'full-000') continue;
  const docB = JSON.parse(fs.readFileSync(path.join(DATA, 'spatial/union', c.id + '.collider-proxy.json'), 'utf8'));
  const docA = JSON.parse(fs.readFileSync(path.join(OUT, c.id + '.collider-proxy.json'), 'utf8'));
  const gsB = new GroundSampler(docB.proxies);
  const gsA = new GroundSampler(docA.proxies);
  const ramp = docB.proxies.find((p) => p.kind === 'route-ground');
  const rows = ramp.shape.rows;
  const cs = { id: c.id, rows: rows.s.length, n: 0, voidB: 0, voidA: 0, dropB: 0, dropA: 0, worstB: null, worstA: null, lt05B: 0, lt05A: 0 };
  let step = Math.max(1, Math.floor(rows.s.length / 120));
  for (let i = 0; i < rows.s.length; i += step) {
    const hh = Math.hypot(rows.tx[i], rows.tz[i]) || 1; const nx = -rows.tz[i] / hh, nz = rows.tx[i] / hh;
    for (const lat of LATS) {
      const x = rows.x[i] + nx * lat, z = rows.z[i] + nz * lat, yRef = rows.y[i];
      const b = probe(gsB, x, z, yRef), a = probe(gsA, x, z, yRef);
      const st = stats[lat]; st.n++; totalSamples++;
      if (b == null) st.voidB++; else { st.sumB += b; if (b < st.minB) st.minB = b; if (b < -0.5) st.lt05B++; if (b < -1.0) st.lt10B++; }
      if (a == null) st.voidA++; else { st.sumA += a; if (a < st.minA) st.minA = a; if (a < -0.5) st.lt05A++; if (a < -1.0) st.lt10A++; }
      cs.n++; if (b == null) cs.voidB++; else if (b < -0.5) cs.lt05B++; if (a == null) cs.voidA++; else if (a < -0.5) cs.lt05A++;
      if (Math.abs(lat) > 2.31) {
        if (b != null && (cs.worstB == null || b < cs.worstB.dy)) cs.worstB = { s: +rows.s[i].toFixed(2), lat, dy: +b.toFixed(3) };
        if (a != null && (cs.worstA == null || a < cs.worstA.dy)) cs.worstA = { s: +rows.s[i].toFixed(2), lat, dy: +a.toFixed(3) };
      }
      if (Math.abs(lat) > 2.31 && b != null && b < -0.5 && (a == null || a > -0.5)) { if (badRows.length < 60) badRows.push({ cell: c.id, s: +rows.s[i].toFixed(2), lat, before: +b.toFixed(2), after: a == null ? null : +a.toFixed(2) }); }
    }
  }
  perChunk.push(cs);
}
const summary = {}; for (const l of LATS) { const s = stats[l]; summary[l] = { n: s.n, voidB: s.voidB, voidA: s.voidA, meanB: +(s.sumB / Math.max(1, s.n - s.voidB)).toFixed(3), meanA: +(s.sumA / Math.max(1, s.n - s.voidA)).toFixed(3), minB: +s.minB.toFixed(2), minA: +s.minA.toFixed(2), lt05B: s.lt05B, lt05A: s.lt05A, lt10B: s.lt10B, lt10A: s.lt10A }; }
const out = { schemaVersion: 'w45-wide-ramp-lateral-1', generatedAt: new Date().toISOString(), note: 'top ground (GroundSampler: ground trimesh+ramp+box) minus route row y; before = W31 union; after = 13-col wide-ramp candidate. Rows sampled at ~1/step, lats 0..±8 m.', lats: LATS, summary, perChunk, fixExamples: badRows, totalSamples };
fs.writeFileSync(path.join(OUT, 'lateral-analysis.json'), JSON.stringify(out, null, 1));
console.log('totalSamples', totalSamples);
console.log(JSON.stringify(summary, null, 1));
console.log('fixExamples', JSON.stringify(badRows.slice(0, 20)));
console.log('worst chunks before', perChunk.slice().sort((a, b) => (a.worstB?.dy ?? 0) - (b.worstB?.dy ?? 0)).slice(0, 10).map((c) => [c.id, c.worstB, c.worstA]));