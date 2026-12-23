#!/usr/bin/env node
/**
 * W28 (task-145) — audit: after the W23 stair-route y re-grade, are the 25 landmark ground terraces
 * back on the new centreline y (and is the structure shell re-cut around that ground)?
 *
 * For every non-daimiao station, samples the W23 full-profile rows inside the collision ground rect,
 * interpolates the ground trimesh height at (x,z), and reports (ground - route y):
 *   - BEFORE (evidence/pano-w28/ground-staleness-before.json): stale terraces, worst -47.07 m / 9655 rows >1 m
 *   - AFTER  (this script): worst -2.9 m / max +0.0 m  (the residual is the TASK-109 5 m corridor clamp)
 * PASS: no ground above route (> +0.05 m), no delta below the corridor-clamp bound (-3.5 m),
 *       every ground proxy non-empty; shell counts reported (0-shell sites flagged: W23 anchor gap).
 *
 * Usage: node scripts/audit-w28-ground-align.mjs [--out evidence/pano-w28/w28-ground-align-audit.json]
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = (() => { const i = process.argv.indexOf('--out'); return i >= 0 ? process.argv[i + 1] : 'evidence/pano-w28/w28-ground-align-audit.json' })()
const prof = JSON.parse(readFileSync(resolve(ROOT, 'public/data/generated/full-profile.json'), 'utf8')).arrays
const att = JSON.parse(readFileSync(resolve(ROOT, 'world-src/panorama/attractions.json'), 'utf8')).attractions.filter((a) => a.stationId !== 'daimiao')

function groundSampler(coll) {
  const tris = []
  for (const p of coll.proxies ?? []) if (p.semantic === 'ground' && p.shape?.type === 'trimesh') { const vs = p.shape.vertices, ix = p.shape.indices; for (const t of ix) tris.push(t.map((k) => vs[k])) }
  const cell = 4; const grid = new Map()
  for (let i = 0; i < tris.length; i++) { const t = tris[i]; const x0 = Math.floor(Math.min(t[0][0], t[1][0], t[2][0]) / cell), x1 = Math.floor(Math.max(t[0][0], t[1][0], t[2][0]) / cell), z0 = Math.floor(Math.min(t[0][2], t[1][2], t[2][2]) / cell), z1 = Math.floor(Math.max(t[0][2], t[1][2], t[2][2]) / cell); for (let a = x0; a <= x1; a++) for (let b = z0; b <= z1; b++) { const k = a + ',' + b; let l = grid.get(k); if (!l) { l = []; grid.set(k, l) } l.push(i) } }
  return (x, z) => { const l = grid.get(Math.floor(x / cell) + ',' + Math.floor(z / cell)); if (!l) return null; let best = null; for (const i of l) { const [a, b, c] = tris[i]; const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-12) continue; const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d, w = 1 - u - v; if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue; const y = u * a[1] + v * b[1] + w * c[1]; if (best === null || y > best) best = y } return best }
}

let before = null
try { before = JSON.parse(readFileSync(resolve(ROOT, 'evidence/pano-w28/ground-staleness-before.json'), 'utf8')) } catch {}
const report = { schemaVersion: 'w28-ground-align-audit-1', generatedAt: new Date().toISOString(), profileSha16: null, before: before ? { totalBad1m: before.totalBad, worst: before.worst } : null, stations: {} }
let totalBad = 0, worstNeg = 0, worstPos = 0, emptyGround = [], zeroShell = []
for (const a of att) {
  const id = a.stationId
  const coll = JSON.parse(readFileSync(resolve(ROOT, 'public/data/landmarks', id, 'collision.json'), 'utf8'))
  const gs = groundSampler(coll); const rect = a.collision?.ground?.rect
  let n = 0, bad = 0, minD = 0, maxD = 0, meanAbs = 0
  for (let i = 0; i < prof.s.length; i++) { if (rect && (prof.x[i] < rect[0] || prof.x[i] > rect[1] || prof.z[i] < rect[2] || prof.z[i] > rect[3])) continue; const gy = gs(prof.x[i], prof.z[i]); if (gy === null) continue; n++; const d = gy - prof.y[i]; meanAbs += Math.abs(d); if (d < -1) bad++; if (d < minD) minD = d; if (d > maxD) maxD = d }
  const shellTris = coll.proxies.filter((p) => p.kind === 'landmark-structure-trimesh').reduce((s, p) => s + p.shape.indices.length, 0)
  const trees = coll.proxies.filter((p) => p.kind === 'landmark-tree-trunk').length
  const groundTris = coll.proxies.filter((p) => p.semantic === 'ground' && p.shape?.type === 'trimesh').reduce((s, p) => s + p.shape.indices.length, 0)
  if (groundTris === 0) emptyGround.push(id)
  if (shellTris === 0) zeroShell.push(id)
  report.stations[id] = { rows: n, below1m: bad, minD: +minD.toFixed(2), maxD: +maxD.toFixed(2), meanAbs: +(meanAbs / Math.max(1, n)).toFixed(2), groundTris, shellTris, trees }
  totalBad += bad; worstNeg = Math.min(worstNeg, minD); worstPos = Math.max(worstPos, maxD)
  console.log(id.padEnd(13), 'rows', String(n).padStart(5), 'below1m', String(bad).padStart(4), 'min', minD.toFixed(2).padStart(6), 'max', maxD.toFixed(2).padStart(5), 'groundTris', String(groundTris).padStart(5), 'shell', String(shellTris).padStart(5), 'trees', String(trees).padStart(3))
}
report.totals = { rows: Object.values(report.stations).reduce((s, x) => s + x.rows, 0), below1m: totalBad, worstNeg: +worstNeg.toFixed(2), worstPos: +worstPos.toFixed(2), emptyGround, zeroShell }
report.verdict = { groundAboveRoute: worstPos > 0.05, belowClampBound: worstNeg < -3.5, emptyGround: emptyGround.length > 0, pass: worstPos <= 0.05 && worstNeg >= -3.5 && emptyGround.length === 0 }
console.log('TOTALS', JSON.stringify(report.totals), 'VERDICT', JSON.stringify(report.verdict))
writeFileSync(resolve(ROOT, OUT), JSON.stringify(report, null, 2) + '\n')
console.log('wrote', OUT)
