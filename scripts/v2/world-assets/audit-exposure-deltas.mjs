/**
 * M10 audit: per-stop LOD0-vs-terrain exposure and float deltas using the MESH-consistent sampler
 * (makeMeshBlendSampler = the surface buildSatelliteTerrainGeometry actually renders).
 *
 * Usage: node scripts/v2/world-assets/audit-exposure-deltas.mjs [tour|hike] [--json <out>]
 *   tour → terrain-anchors.json; hike → terrain-anchors-hike.json (+ its blendRule).
 * Metrics (delta = lod0 vertex Y − blended terrain Y at that XZ; every 60th vertex, as build-world-assets):
 *   exposure% = share of sampled vertices with delta >= −0.20 (a buried proxy);
 *   p5/p50/p95 = delta percentiles (float proxy: p50/p95 high → geometry floats above terrain).
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { loadTerrain, makeMeshBlendSampler } from './terrain.mjs'
import { readGlb, readAccessor } from './glb.mjs'

const variant = process.argv[2] === 'hike' ? 'hike' : 'tour'
const jsonAt = process.argv.indexOf('--json')
const jsonOut = jsonAt >= 0 ? process.argv[jsonAt + 1] : null
const hintsPath = variant === 'hike' ? 'public/v2/world/terrain-anchors-hike.json' : 'public/v2/world/terrain-anchors.json'
const hintsDoc = JSON.parse(readFileSync(hintsPath, 'utf8'))
const rule = hintsDoc.blendRule === 'nearest' ? 'nearest' : 'mean'
const T = loadTerrain(process.cwd())
const S = makeMeshBlendSampler(T, hintsDoc.anchors || [], rule)
const manifest = JSON.parse(readFileSync('public/v2/world/manifest.json', 'utf8'))

const rows = []
for (const stop of manifest.stops) {
  if (stop.aliasOf) continue
  let g
  try { g = readGlb('public/v2/world/' + stop.id + '.lod0.glb') } catch { continue }
  const ds = []
  for (const node of g.json.nodes) {
    if (node.mesh === undefined) continue
    for (const pr of g.json.meshes[node.mesh].primitives) {
      const v = readAccessor(g.json, g.bin, pr.attributes.POSITION)
      for (let i = 0; i < v.length; i += 60) ds.push(v[i + 1] - S(v[i], v[i + 2]))
    }
  }
  if (!ds.length) continue
  ds.sort((a, b) => a - b)
  const q = (p) => ds[Math.floor(p * (ds.length - 1))]
  const exp = (ds.filter((d) => d >= -0.2).length / ds.length) * 100
  rows.push({ id: stop.id, n: ds.length, exposurePct: +exp.toFixed(1), p5: +q(0.05).toFixed(1), p50: +q(0.5).toFixed(1), p95: +q(0.95).toFixed(1), min: +q(0).toFixed(1), max: +q(1).toFixed(1) })
}
rows.sort((a, b) => a.exposurePct - b.exposurePct || b.p50 - a.p50)
console.log('M10 mesh-terrain delta audit — variant ' + variant + ', rule ' + rule + ', hints ' + (hintsDoc.anchors || []).length)
console.log('id'.padEnd(14) + 'n'.padStart(6) + 'exposure'.padStart(9) + 'p5'.padStart(8) + 'p50'.padStart(8) + 'p95'.padStart(8) + '  flags')
for (const r of rows) {
  const flags = []
  if (r.exposurePct < 90) flags.push('BURIED')
  if (r.p50 > 18) flags.push('FLOAT')
  if (r.p95 > 30) flags.push('FLOAT-TAIL')
  console.log(r.id.padEnd(14) + String(r.n).padStart(6) + String(r.exposurePct).padStart(9) + String(r.p5).padStart(8) + String(r.p50).padStart(8) + String(r.p95).padStart(8) + '  ' + flags.join(' '))
}
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ variant, rule, generatedFor: 'M10', rows }, null, 2) + '\n')
