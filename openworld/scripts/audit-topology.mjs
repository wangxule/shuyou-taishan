/** B1 triage: re-run the documented topmost scan and attribute every flagged row
 * to the highest triangle (chunk, centroid s/lateral, whether it is a different leg).
 * Read-only audit; writes only world-src/route-audit/topmost-culprits.json. */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readGlb, readAccessor } from '../../scripts/v2/world-assets/glb.mjs'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const oldRoot = resolve(root, '..')
const oldCorridor = join(oldRoot, 'public', 'v3', 'corridor')
const prof = JSON.parse(readFileSync(join(oldCorridor, 'profile.json'), 'utf8'))
const man = JSON.parse(readFileSync(join(oldCorridor, 'manifest.json'), 'utf8'))
const A = prof.arrays, N = A.s.length
const t0 = performance.now()
// flat triangle verts + source metadata
const TP = []
const triMeta = []
let tc = 0
for (const c of man.chunks) {
  const baseRow = A.s.findIndex((v) => v >= c.fromM - 1e-6)
  const g = readGlb(join(oldCorridor, c.glb.split('/').pop()))
  const pr = g.json.meshes[0].primitives[0]
  const v = readAccessor(g.json, g.bin, pr.attributes.POSITION)
  const ix = readAccessor(g.json, g.bin, pr.indices)
  for (let k = 0; k < ix.length; k += 3) {
    const a = ix[k] * 3, b = ix[k + 1] * 3, d = ix[k + 2] * 3
    TP.push(v[a], v[a + 1], v[a + 2], v[b], v[b + 1], v[b + 2], v[d], v[d + 1], v[d + 2])
    triMeta.push({ chunk: c.id, localTri: k / 3, baseRow, srcRows: [Math.floor(ix[k] / 13), Math.floor(ix[k + 1] / 13), Math.floor(ix[k + 2] / 13)], srcCols: [ix[k] % 13, ix[k + 1] % 13, ix[k + 2] % 13] })
    tc++
  }
}
const CELL = 6, grid = new Map()
for (let t = 0; t < tc; t++) { const o = t * 9; const cx = (TP[o] + TP[o + 3] + TP[o + 6]) / 3, cz = (TP[o + 2] + TP[o + 5] + TP[o + 8]) / 3; const k = Math.floor(cx / CELL) * 100000 + Math.floor(cz / CELL); let a = grid.get(k); if (!a) { a = []; grid.set(k, a) } a.push(t) }

// nearest profile row (brute ~13042 x 739 is fine)
function nearestRow(x, z) { let bi = 0, bd = Infinity; for (let i = 0; i < N; i++) { const dx = A.x[i] - x, dz = A.z[i] - z; const d = dx * dx + dz * dz; if (d < bd) { bd = d; bi = i } } return bi }
const flagged = []
for (let i = 0; i < N; i++) {
  const x = A.x[i], z = A.z[i]
  const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL)
  let top = -1e9, topT = -1
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    const arr = grid.get((gx + dx) * 100000 + (gz + dz)); if (!arr) continue
    for (const t of arr) {
      const o = t * 9, ax = TP[o], az = TP[o + 2], bx = TP[o + 3], bz = TP[o + 5], cx = TP[o + 6], cz = TP[o + 8]
      if (x < Math.min(ax, bx, cx) || x > Math.max(ax, bx, cx) || z < Math.min(az, bz, cz) || z > Math.max(az, bz, cz)) continue
      const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(den) < 1e-12) continue
      const w0 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den; const w1 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den; const w2 = 1 - w0 - w1
      if (w0 < -1e-5 || w1 < -1e-5 || w2 < -1e-5) continue
      const y = w0 * TP[o + 1] + w1 * TP[o + 4] + w2 * TP[o + 7]; if (y > top) { top = y; topT = t }
    }
  }
  if (topT < 0 || top - A.y[i] <= 0.35) continue
  const o = topT * 9
  const mx = (TP[o] + TP[o + 3] + TP[o + 6]) / 3, mz = (TP[o + 2] + TP[o + 5] + TP[o + 8]) / 3
  const meta = triMeta[topT]
  // Attribute by the triangle's real source row(s), not by its xz centroid: a
  // different leg passes directly above a flagged row, so nearest xz would
  // always resolve to the flagged row itself.
  const srcRows = meta.srcRows.map((r) => meta.baseRow + r)
  const culpritS = (A.s[srcRows[0]] + A.s[srcRows[1]] + A.s[srcRows[2]]) / 3
  const lat = (mx - A.x[i]) * -A.tz[i] + (mz - A.z[i]) * A.tx[i]
  const deltaS = culpritS - A.s[i]
  const culpritCore = meta.srcCols.every((c) => c >= 4 && c <= 8)
  flagged.push({ row: i, s: +A.s[i].toFixed(1), profileY: +A.y[i].toFixed(2), topY: +top.toFixed(2), excessM: +(top - A.y[i]).toFixed(2), chunk: meta.chunk, localTri: meta.localTri, culpritS: +culpritS.toFixed(1), deltaS: +deltaS.toFixed(1), culpritLateralM: +lat.toFixed(2), culpritCoreCols: culpritCore, sameLeg: Math.abs(deltaS) <= 5 })
}
const zones = []
for (const r of flagged) { let z = zones[zones.length - 1]; if (!z || r.s - z.s1 > 3) { z = { id: 'topo-' + String(zones.length + 1).padStart(2, '0'), s0: r.s, s1: r.s, maxExcessM: r.excessM, rows: 0, farLegRows: 0, shoulderRows: 0, maxAbsDeltaS: 0, culpritChunks: [] }; zones.push(z) } z.s1 = r.s; z.maxExcessM = Math.max(z.maxExcessM, r.excessM); z.rows++; if (!r.sameLeg) z.farLegRows++; if (!r.culpritCoreCols) z.shoulderRows++; z.maxAbsDeltaS = Math.max(z.maxAbsDeltaS, Math.abs(r.deltaS)); if (!z.culpritChunks.includes(r.chunk)) z.culpritChunks.push(r.chunk) }
const out = { schemaVersion: 'route-topmost-culprits-2', generatedAt: new Date().toISOString(), method: 're-run of docs/v2/M11_CORRIDOR_BUILD.md §11 topmost scan; culprit = highest triangle at the row centreline; attributed via chunk triangle vertex indices -> profile row (verts are row-major cols=13) and cols -> core/shoulder. sameLeg is a triage heuristic (|delta s|<=5 m), not a decision.', triangles: tc, rows: N, flaggedRows: flagged.length, zones, flagged }
writeFileSync(join(root, 'world-src', 'route-audit', 'topmost-culprits.json'), JSON.stringify(out, null, 2) + '\n')
console.log('triangles', tc, 'flagged', flagged.length, 'zones', zones.length, 'ms', Math.round(performance.now() - t0))
for (const z of zones) console.log(z.id, z.s0 + '-' + z.s1, 'ex', z.maxExcessM, 'rows', z.rows, 'farLegRows', z.farLegRows, 'shoulder', z.shoulderRows, 'maxDeltaS', z.maxAbsDeltaS, 'chunks', z.culpritChunks.join(','))
