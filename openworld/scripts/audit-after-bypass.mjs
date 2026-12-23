/** After-bypass clearance + curvature audit for the candidate full-profile and its
 * 3-column collision ribbon. Read-only; writes only world-src/route-audit/after-bypass-audit.json. */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const data = join(root, 'public', 'data')
const prof = JSON.parse(readFileSync(join(data, 'generated', 'full-profile.json'), 'utf8'))
const world = JSON.parse(readFileSync(join(data, 'world.v2.json'), 'utf8'))
const full = world.routes.find((r) => r.id === 'full')
const A = prof.arrays, N = A.s.length
// --- curvature / step metrics from actual geometry (not stored tangents) ---
const badAngles = [], badSlopes = [], tinySteps = []
let maxAngle = 0, maxSlopeDeg = 0
for (let i = 0; i < N - 1; i++) {
  const dx = A.x[i + 1] - A.x[i], dz = A.z[i + 1] - A.z[i], dy = A.y[i + 1] - A.y[i]
  const h = Math.hypot(dx, dz), slope = h > 1e-6 ? Math.abs(dy) / h : Infinity, deg = Math.atan(slope) * 180 / Math.PI
  if (deg > maxSlopeDeg) maxSlopeDeg = deg
  if (deg > 50) badSlopes.push({ s: A.s[i], h: +h.toFixed(3), dy: +dy.toFixed(3), deg: +deg.toFixed(1) })
  if (h < 0.05) tinySteps.push({ s: A.s[i], h: +h.toFixed(4), dy: +dy.toFixed(3) })
  if (i > 0) {
    const px = A.x[i] - A.x[i - 1], pz = A.z[i] - A.z[i - 1], pl = Math.hypot(px, pz) || 1
    const nx = dx / (h || 1), nz = dz / (h || 1)
    const dot = Math.max(-1, Math.min(1, (px / pl) * nx + (pz / pl) * nz))
    const ang = Math.acos(dot) * 180 / Math.PI
    if (ang > maxAngle) maxAngle = ang
    if (ang > 30) badAngles.push({ s: A.s[i], deg: +ang.toFixed(1), h: +h.toFixed(3) })
  }
}
// --- after-bypass topmost at centreline + lateral probes using current collision ribbon ---
const TP = []
const grid = new Map(); const CELL = 6
function addTri(ps) { const t = TP.length / 9; TP.push(...ps); const cx = (ps[0] + ps[3] + ps[6]) / 3, cz = (ps[2] + ps[5] + ps[8]) / 3; const k = Math.floor(cx / CELL) * 100000 + Math.floor(cz / CELL); let a = grid.get(k); if (!a) { a = []; grid.set(k, a) } a.push(t) }
function dyAt(lat, lats, dys) { if (lat <= lats[0]) return dys[0]; for (let i = 1; i < lats.length; i++) if (lat <= lats[i]) return dys[i - 1] + (dys[i] - dys[i - 1]) * (lat - lats[i - 1]) / (lats[i] - lats[i - 1]); return dys[dys.length - 1] }
const courtyardCutS = typeof full.courtyardSMax === 'number' ? full.courtyardSMax : null
let courtyardSkippedCells = 0
for (const cell of full.cells) {
  // P2 B 岱庙去主路化: full-000 (s < courtyardSMax) has no route collision layer (landmark courtyard collision owns it).
  if (!cell.layers || !cell.layers.collision || !Array.isArray(cell.layers.collision.records) || cell.layers.collision.records.length === 0) { courtyardSkippedCells++; continue }
  const collision = JSON.parse(readFileSync(join(data, cell.layers.collision.records[0].url), 'utf8'))
  // B2 S4 (task-50): collider-proxy-v1 stores the same 3-column ribbon as `shape.rows`
  // (s,x,y,z,tx,tz) + `lats`/`dys` on ground ramp proxies (boundary stations add rows).
  if (collision.schemaVersion === 'collider-proxy-v1' || cell.layers.collision.format === 'collider-proxy-v1') {
    const grounds = (collision.proxies || []).filter((p) => p && p.semantic === 'ground' && p.shape && p.shape.type === 'ramp')
    for (const gp of grounds) {
      const rows = gp.shape.rows, glats = gp.shape.lats, gdys = gp.shape.dys
      for (let r = 0; r < rows.s.length - 1; r++) for (let k = 0; k < glats.length - 1; k++) {
        const at = (rr, cc) => [rows.x[rr] - rows.tz[rr] * glats[cc], rows.y[rr] + gdys[cc], rows.z[rr] + rows.tx[rr] * glats[cc]]
        const a = at(r, k), b = at(r, k + 1), d = at(r + 1, k), e = at(r + 1, k + 1)
        addTri([...a, ...b, ...d]); addTri([...b, ...e, ...d])
      }
    }
    continue
  }
  const c = collision.data, lats = collision.lats, dys = collision.dys, nl = lats.length
  for (let r = 0; r < c.s.length - 1; r++) for (let k = 0; k < 2; k++) {
    const at = (rr, cc) => [c.x[rr] - c.tz[rr] * lats[cc], c.y[rr] + dys[cc], c.z[rr] + c.tx[rr] * lats[cc]]
    const a = at(r, k), b = at(r, k + 1), d = at(r + 1, k), e = at(r + 1, k + 1)
    addTri([...a, ...b, ...d]); addTri([...b, ...e, ...d])
  }
}
function topAt(x, z) { let top = -1e9; const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL); for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) { const arr = grid.get((cx + dx) * 100000 + (cz + dz)); if (!arr) continue; for (const t of arr) { const o = t * 9, ax = TP[o], az = TP[o + 2], bx = TP[o + 3], bz = TP[o + 5], ccx = TP[o + 6], ccz = TP[o + 8]; if (x < Math.min(ax, bx, ccx) || x > Math.max(ax, bx, ccx) || z < Math.min(az, bz, ccz) || z > Math.max(az, bz, ccz)) continue; const den = (bz - ccz) * (ax - ccx) + (ccx - bx) * (az - ccz); if (Math.abs(den) < 1e-12) continue; const w0 = ((bz - ccz) * (x - ccx) + (ccx - bx) * (z - ccz)) / den, w1 = ((ccz - az) * (x - ccx) + (ax - ccx) * (z - ccz)) / den, w2 = 1 - w0 - w1; if (w0 < -1e-5 || w1 < -1e-5 || w2 < -1e-5) continue; const y = w0 * TP[o + 1] + w1 * TP[o + 4] + w2 * TP[o + 7]; if (y > top) top = y } } return top }
const probes = [-0.75, -0.32, 0, 0.32, 0.75]
const flagged = []
let courtyardSkippedRows = 0
for (let i = 0; i < N; i++) {
  if (courtyardCutS !== null && A.s[i] < courtyardCutS) { courtyardSkippedRows++; continue }
  for (const lat of probes) {
  const x = A.x[i] - A.tz[i] * lat, z = A.z[i] + A.tx[i] * lat
  const top = topAt(x, z); if (top < -1e8) { flagged.push({ s: A.s[i], lat, noSurface: true }); continue }
  const expected = A.y[i] + dyAt(lat, [-2.3, 0, 2.3], [0, 0.035, 0])
  const ex = top - expected
  if (ex > 0.35) flagged.push({ s: +A.s[i].toFixed(1), lat, expectedY: +expected.toFixed(2), topY: +top.toFixed(2), excessM: +ex.toFixed(2) })
  }
}
const zones = []
for (const f of flagged) { let z = zones[zones.length - 1]; if (!z || f.s - z.s1 > 3) { z = { s0: f.s, s1: f.s, rows: 0, maxExcessM: 0, minLat: 9, maxLat: -9 }; zones.push(z) } z.s1 = f.s; z.rows++; z.maxExcessM = Math.max(z.maxExcessM, f.excessM || 0); z.minLat = Math.min(z.minLat, f.lat); z.maxLat = Math.max(z.maxLat, f.lat) }
const report = { schemaVersion: 'after-bypass-audit-1', generatedAt: new Date().toISOString(), source: 'generated/full-profile.json + full collision ribbons (after-bypass)', probes, flaggedPoints: flagged.length, flagged, zones, courtyardCut: { sMax: courtyardCutS, skippedRows: courtyardSkippedRows, skippedCollisionCells: courtyardSkippedCells, note: 'P2 B 岱庙去主路化: rows with s < courtyardSMax have no route collision ribbon; landmark courtyard collision owns that area. Scan covers s >= courtyardSMax only.' }, geometry: { rows: N, sMax: A.s[N - 1], maxSlopeDeg: +maxSlopeDeg.toFixed(1), badSlopeCount: badSlopes.length, badSlopes, badAngles, tinySteps: tinySteps.slice(0, 50) } }
writeFileSync(join(root, 'world-src', 'route-audit', 'after-bypass-audit.json'), JSON.stringify(report, null, 2) + '\n')
console.log('after-bypass scan: flagged', flagged.length, 'zones', zones.length, 'maxEx', Math.max(0, ...flagged.map(f => f.excessM || 0)), 'badSlope', badSlopes.length, 'badAngles', badAngles.length, 'tiny', tinySteps.length, 'courtyardCut', courtyardCutS, 'skippedRows', courtyardSkippedRows)
for (const z of zones) console.log(' zone', z.s0 + '-' + z.s1, 'maxEx', z.maxExcessM, 'points', z.rows)
console.log('maxAngle', maxAngle.toFixed(1), 'maxSlopeDeg', maxSlopeDeg.toFixed(1))