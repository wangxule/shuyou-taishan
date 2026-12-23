/** W45 analyze-transition.mjs — quantify the 6.5 m edge -> terrain band (6.5..8 m), after the 13-col wide ramp. */
import fs from 'node:fs';
import path from 'node:path';
import { GroundSampler } from '../../scripts/lib/spatial-geom.mjs';
const DATA = path.join(process.cwd(), 'public/data');
const OUT = path.join(process.cwd(), '.tmp/pano-w45/proto/wide-ramp');
const union = JSON.parse(fs.readFileSync(path.join(DATA, 'spatial/walkable-union.json'), 'utf8'));
const chunks = union.chunks.filter((c) => c.zone === 'full');
const LATS = [6.5, 6.75, 7, 7.25, 7.5, 7.75, 8, 8.5, 9, 10];
const buckets = {}; for (const l of LATS) buckets[l] = { n: 0, vals: [] };
let noTerrain = 0; const worst = [];
for (const c of chunks) {
  if (c.id === 'full-000') continue;
  const docB = JSON.parse(fs.readFileSync(path.join(DATA, 'spatial/union', c.id + '.collider-proxy.json'), 'utf8'));
  const docA = JSON.parse(fs.readFileSync(path.join(OUT, c.id + '.collider-proxy.json'), 'utf8'));
  const gsA = new GroundSampler(docA.proxies);
  // terrain-only sampler: keep only ground trimeshes whose kind is terrain-ish (landscape-terrain-corridor); exclude route-ground & landmark ground.
  const terrainProxies = docB.proxies.filter((p) => p.semantic === 'ground' && (p.kind || '').includes('terrain'));
  const gsT = new GroundSampler(terrainProxies);
  const ramp = docB.proxies.find((p) => p.kind === 'route-ground'); const rows = ramp.shape.rows;
  const step = Math.max(1, Math.floor(rows.s.length / 60));
  for (let i = 0; i < rows.s.length; i += step) {
    const hh = Math.hypot(rows.tx[i], rows.tz[i]) || 1; const nx = -rows.tz[i] / hh, nz = rows.tx[i] / hh;
    for (const lat of LATS) {
      for (const sign of [1, -1]) {
        const l = lat * sign; const x = rows.x[i] + nx * l, z = rows.z[i] + nz * l, yRef = rows.y[i];
        const a = gsA.ray(x, z, yRef + 10, yRef - 30); const t = gsT.ray(x, z, yRef + 10, yRef - 30);
        if (!t) { noTerrain++; continue; }
        const va = a ? a.y - yRef : null; const vt = t.y - yRef;
        if (va == null) continue;
        buckets[lat].n++; buckets[lat].vals.push(va);
        if (lat === 8 && va < -3) { if (worst.length < 30) worst.push({ cell: c.id, s: +rows.s[i].toFixed(1), lat: l, dy: +va.toFixed(2) }); }
      }
    }
  }
}
function pct(v, p) { const a = v.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(a.length * p))]; }
const summary = {}; for (const l of LATS) { const v = buckets[l].vals; summary[l] = { n: v.length, p05: +pct(v, 0.05).toFixed(2), p50: +pct(v, 0.5).toFixed(2), p95: +pct(v, 0.95).toFixed(2), mean: +(v.reduce((a, b) => a + b, 0) / Math.max(1, v.length)).toFixed(3), below2m: v.filter((x) => x < -2).length, below1m: v.filter((x) => x < -1).length, below05: v.filter((x) => x < -0.5).length }; }
fs.writeFileSync(path.join(OUT, 'transition-analysis.json'), JSON.stringify({ schemaVersion: 'w45-transition-1', note: 'after 13-col wide ramp: top ground (gsA, includes ramp) minus row.y at 6.5..10 m; terrain-only covered by union terrain proxies; sample every ~60 rows per chunk (step). Worst at lat 8 listed.', lats: LATS, summary, worstAt8: worst, noTerrain }, null, 1));
console.log(JSON.stringify(summary, null, 1)); console.log('noTerrain', noTerrain, 'worst', JSON.stringify(worst.slice(0, 15)));