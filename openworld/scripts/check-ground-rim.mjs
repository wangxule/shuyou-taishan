#!/usr/bin/env node
/**
 * TASK-109 — ground-terrace rim check: the terrace trimesh must never sit above the route ramp.
 *
 * For every full-profile row with s >= 284 (the walk route after the daimiao courtyard) and 7 lateral
 * offsets on the route ramp (-2.3 .. 2.3 m), interpolate the terrace trimesh surface and compare it
 * with the route ramp surface y + 0.035*(1-|lat|/2.3). Any positive excess is a step the capsule
 * could hit (the 0.10-0.21 m rim steps at s≈8040/8326/8472 blocked the autopilot walk).
 *
 * Usage: node scripts/check-ground-rim.mjs [--json out.json]
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const readJson = (p) => JSON.parse(readFileSync(resolve(ROOT, p), 'utf8'))
const world = readJson('public/data/world.v3.json')
const prof = readJson('public/data/generated/full-profile.json').arrays
const N = prof.s.length
const LATS = [-2.3, -1.5, -0.75, 0, 0.75, 1.5, 2.3]
function bary(px, pz, A, B, C) { const v0x = C[0] - A[0], v0z = C[2] - A[2], v1x = B[0] - A[0], v1z = B[2] - A[2], v2x = px - A[0], v2z = pz - A[2]; const den = v1x * v0z - v0x * v1z; if (Math.abs(den) < 1e-12) return null; const u = (v2x * v0z - v0x * v2z) / den; const v = (v1x * v2z - v2x * v1z) / den; return { u, v, w: 1 - u - v } }
function surfaceY(tris, px, pz) { let best = null; for (const [A, B, C] of tris) { const b = bary(px, pz, A, B, C); if (b && b.u >= -1e-6 && b.v >= -1e-6 && b.w >= -1e-6) { const y = A[1] * b.w + B[1] * b.u + C[1] * b.v; if (best === null || y > best) best = y } } return best }
const clusters = new Map()
for (const a of world.attractions) { if (!a.collision?.ground) continue; const c = a.collision.ground.cluster; if (!clusters.has(c)) clusters.set(c, []); clusters.get(c).push(a.stationId) }
let totalSamples = 0, positive = 0, maxExcess = -Infinity, argmax = null
const byCluster = {}
for (const [ck, ids] of clusters) {
  const doc = readJson('public/data/landmarks/' + ids[0] + '/collision.json')
  const tris = []
  for (const t of doc.proxies) if (t.kind === 'landmark-ground-terrace') { const V = t.shape.vertices; for (const [i0, i1, i2] of t.shape.indices) tris.push([V[i0], V[i1], V[i2]]) }
  const rect = world.attractions.find((a) => a.stationId === ids[0]).collision.ground.rect
  let cmax = -Infinity, cpos = 0, csamp = 0, carg = null
  for (let i = 0; i < N; i++) { const s = prof.s[i]; if (s < 284) continue; for (const lat of LATS) { const x = prof.x[i] - prof.tz[i] * lat, z = prof.z[i] + prof.tx[i] * lat; if (x < rect[0] || x > rect[1] || z < rect[2] || z > rect[3]) continue; const t = surfaceY(tris, x, z); if (t === null) continue; csamp++; totalSamples++; const route = prof.y[i] + 0.035 * (1 - Math.abs(lat) / 2.3); const d = t - route; if (d > 0.02) { cpos++; positive++ } if (d > cmax) { cmax = d; carg = { s: +s.toFixed(2), lat } } } }
  byCluster[ck] = { samples: csamp, overCount: cpos, maxExcessM: +cmax.toFixed(4), arg: carg }
  if (cmax > maxExcess) { maxExcess = cmax; argmax = { cluster: ck, ...carg } }
  console.log(ck.padEnd(26), 'samples', csamp, 'over>0.02', cpos, 'maxExcess', cmax.toFixed(3), JSON.stringify(carg))
}
const out = { schemaVersion: 'panorama-p2-ground-rim-check-1', task: 'task-109', generatedAt: new Date().toISOString(), testedSamples: totalSamples, lats: LATS, positiveCount: positive, maxExcessM: +maxExcess.toFixed(4), argmax, verdict: positive === 0 && maxExcess <= 0 ? 'PASS' : 'FAIL', byCluster }
const ji = process.argv.indexOf('--json'); if (ji > 0) { const p = resolve(ROOT, process.argv[ji + 1]); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, JSON.stringify(out, null, 2) + '\n'); console.log('wrote', p) }
console.log('GROUND-RIM: ' + out.verdict + ' — samples ' + totalSamples + ', positive(>0.02) ' + positive + ', maxExcess ' + out.maxExcessM + ' m @ ' + JSON.stringify(argmax))
process.exit(out.verdict === 'PASS' ? 0 : 1)