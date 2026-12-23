/**
 * audit-terrain-fusion.mjs — W9 / task-119 read-only audit of the 25 station terrain fusion.
 *
 * Before: terrain-high.json from the pre-fusion baseline (evidence/pano-w9/baseline or --before).
 * After:  current public/data/landscape/terrain-high.json (benches + eroded DEM).
 *
 * Output: evidence/pano-w9/terrain-fusion-audit.json when --write is passed (stdout summary always).
 *   node scripts/audit-terrain-fusion.mjs [--before <terrain-high.json>] [--write]
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as TF from './terrain-fusion-lib.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const arg = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def }
const WRITE = args.includes('--write')
const OUT = resolve(ROOT, 'evidence/pano-w9/terrain-fusion-audit.json')
const AFTER_PATH = resolve(ROOT, 'public/data/landscape/terrain-high.json')
const BEFORE_PATH = arg('--before', resolve(ROOT, 'evidence/pano-w9/baseline/terrain-high.json'))
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex')
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))

const manifest = readJson(resolve(ROOT, 'public/data/landscape/landscape.json'))
const corners = manifest.terrain.cornersXZ
const after = readJson(AFTER_PATH)
const before = existsSync(BEFORE_PATH) ? readJson(BEFORE_PATH) : null
const world = readJson(resolve(ROOT, 'public/data/world.v3.json'))
const clusters = TF.loadFusionClusters(ROOT)

console.log('[w9-audit] clusters', clusters.length, '| before', before ? BEFORE_PATH : 'MISSING', '| after', AFTER_PATH)
const audit = TF.auditTerrainFusion(before, after, corners, clusters, { stepM: 3 })

// ---- boundary seam audit: how far does the visible terrain around the bench boundary sit from
// the bench edge (positive = terrain wall rises above the bench edge, negative = gap below it)?
function seamAudit(tier) {
  const per = []
  for (const c of clusters) {
    const [x0, x1, z0, z1] = c.rect
    const diffs = []
    let worstNeg = null
    const perim = [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]]
    for (const [ax, az, bx, bz] of perim) {
      const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 5))
      for (let k = 0; k < n; k++) {
        const t = k / n, px = ax + (bx - ax) * t, pz = az + (bz - az) * t
        const g = c.groundAt(px, pz); if (g === null) continue
        const bh = g - 1.15
        const ex = (bx - ax) / L, ez = (bz - az) / L
        for (const dist of [0.5, 1.5, 3]) {
          const qx = px + ez * dist, qz = pz - ex * dist
          const th = TF.sampleTerrainTier(tier, corners, qx, qz)
          if (th === null) continue
          const d = th - bh
          diffs.push(d)
          if (worstNeg === null || d < worstNeg) worstNeg = d
        }
      }
    }
    if (!diffs.length) continue
    const s = Float64Array.from(diffs).sort()
    const q = (p) => s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))]
    per.push({ cluster: c.key, n: s.length, min: +s[0].toFixed(2), p50: +q(0.5).toFixed(2), p95: +q(0.95).toFixed(2), max: +s[s.length - 1].toFixed(2), worstNeg: worstNeg === null ? null : +worstNeg.toFixed(2) })
  }
  return per
}
const seamBefore = before ? seamAudit(before) : null
const seamAfter = seamAudit(after)
const afterBench = after.benches ?? []

// ---- adaptive rock rim depths (W9) ----
const rimDepths = []
for (const b of afterBench) for (const d of (b.rimDepths ?? [])) rimDepths.push(d)
rimDepths.sort((a, b) => a - b)
const rimSummary = rimDepths.length ? {
  n: rimDepths.length,
  boundaryVerts: afterBench.reduce((n, b) => n + 2 * (b.cols + b.rows - 2), 0),
  min: rimDepths[0],
  p50: rimDepths[Math.floor(rimDepths.length * 0.5)],
  p90: rimDepths[Math.floor(rimDepths.length * 0.9)],
  max: rimDepths[rimDepths.length - 1],
  deepCount: rimDepths.filter((d) => d > 5).length,
  perCluster: afterBench.map((b) => ({ id: b.id, maxDepth: Math.max(...(b.rimDepths ?? [0])), deepNodes: (b.rimDepths ?? []).filter((d) => d > 5).length })),
} : null

// ---- per-station rollup (cluster stats are shared by cluster members) ----
const stationIds = world.attractions.filter((a) => a.stationId !== 'daimiao').map((a) => a.stationId)
const byMember = new Map()
for (const pc of audit.clusters) for (const m of pc.members) byMember.set(m, pc)
const stations = stationIds.map((id) => {
  const pc = byMember.get(id)
  return pc ? { stationId: id, cluster: pc.cluster, before: pc.before, after: pc.after } : { stationId: id, cluster: null, before: null, after: null }
})

const report = {
  schemaVersion: 'taishan-terrain-fusion-audit-1',
  generatedAt: new Date().toISOString(),
  task: 'W9 task-119',
  generator: 'scripts/audit-terrain-fusion.mjs',
  worldContentHash: world.contentHash,
  worldAttractionsHash: world.attractionsHash,
  inputs: {
    after: { path: 'public/data/landscape/terrain-high.json', bytes: statSync(AFTER_PATH).size, sha256: sha(AFTER_PATH) },
    before: before ? { path: BEFORE_PATH.replace(ROOT + '\\', '').replaceAll('\\', '/'), bytes: statSync(BEFORE_PATH).size, sha256: sha(BEFORE_PATH) } : null,
    manifestSha256: sha(resolve(ROOT, 'public/data/landscape/landscape.json')),
  },
  bench: { count: afterBench.length, vertexCount: after.benchVertexCount ?? null, triangleCount: after.benchTriangleCount ?? null, params: manifest.terrain.terrainFusion?.params ?? TF.FUSION_DEFAULTS },
  aggregate: audit.aggregate,
  clusters: audit.clusters,
  stations,
  seam: { before: seamBefore, after: seamAfter },
  rim: rimSummary,
  ok: {
    noTerrainAboveGroundInsideBenches: audit.aggregate.afterOver05 === 0,
    noTerrainAboveGroundInsideBenchesBeforeFix: audit.aggregate.beforeOver05 > 0,
    allGroundClustersHaveBench: afterBench.length === clusters.length,
  },
}

console.log('\n[w9-audit] aggregate', JSON.stringify(audit.aggregate))
console.log('[w9-audit] cluster (before max/over05 → after max/over05 | under max)')
for (const pc of audit.clusters) {
  console.log('  ' + pc.cluster.padEnd(27), 'before', String(pc.before.max).padStart(7), String(pc.before.over05).padStart(4), '→ after', String(pc.after.max).padStart(7), String(pc.after.over05).padStart(3), '| under', String(pc.under.max).padStart(7))
}
console.log('[w9-audit] seams after: min', Math.min(...seamAfter.map((s) => s.min)), 'max', Math.max(...seamAfter.map((s) => s.max)))
if (rimSummary) console.log('[w9-audit] adaptive rim depths: n=' + rimSummary.n + ' min=' + rimSummary.min + ' p50=' + rimSummary.p50 + ' p90=' + rimSummary.p90 + ' max=' + rimSummary.max + ' deep>5m=' + rimSummary.deepCount)
if (WRITE) { mkdirSync(dirname(OUT), { recursive: true }); writeFileSync(OUT, JSON.stringify(report, null, 1)); console.log('[w9-audit] wrote', OUT) }
const bad = !report.ok.noTerrainAboveGroundInsideBenches || !report.ok.allGroundClustersHaveBench
if (bad) { console.error('[w9-audit] FAIL', JSON.stringify(report.ok)); process.exitCode = 1 } else console.log('[w9-audit] PASS')