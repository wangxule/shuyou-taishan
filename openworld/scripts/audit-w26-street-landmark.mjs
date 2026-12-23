
/**
 * audit-w26-street-landmark.mjs — W26: street rebake on the W23 (6249-step) profile and
 * landmark overlap elimination (关帝庙 / 一天门·孔子登临处 / 红门宫).
 *
 * Computes, from real geometry (no guesses):
 *   1. W23 profile / world hashes and 15 stair sections.
 *   2. LOD0 landmark above-ground envelope (|lat| <= 15 m, y > route+0.2) and landmark collision
 *      walls near the street corridor -> conflict runs.
 *   3. W18 street (98 bays, 1677.7–1891.6) conflict bays -> which ones W26 removed and why.
 *   4. W26 street: 60 bays, 1723.74–1845.63 -> 0 conflict bays; clearance to landmark geometry.
 *   5. W16 vs W23 double-stairs audit: world cell visual references (only w23stair_*), w16 supersededBy.
 *   6. Solids coverage: streetC collider kinds (bay/post/stall/tree) + cityStreet kinds; ground coverage;
 *      roadsideLife dynamic layers are intentionally non-solid (overhead / particles).
 *
 * Writes evidence/pano-w26/w26-audit.json.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readGlb, readAccessorFloat } from './city-street-glb.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const EV = resolve(ROOT, 'evidence/pano-w26'); mkdirSync(EV, { recursive: true })
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const sha16 = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 16)
const r2 = (v) => Math.round(v * 100) / 100
const r3 = (v) => Math.round(v * 1000) / 1000

const bw = readFileSync(join(ROOT, 'public/data/world.v2.json')); const W = JSON.parse(bw)
const bp = readFileSync(join(ROOT, 'public/data/generated/full-profile.json')); const P = JSON.parse(bp); const A = P.arrays; const N = A.s.length
const MAN = readJson(join(ROOT, 'public/data/street-c-mainline/manifest.json')); const LAY = readJson(join(ROOT, 'public/data/street-c-mainline/layout.json'))
const OLD_LAY = readJson(join(EV, 'before/street-c-layout-w18-before.json'))
const ANCH = readJson(join(ROOT, 'public/data/roadside-life/anchors.json'))
const CITY = readJson(join(ROOT, 'public/data/city-street/manifest.json'))
const FULL = W.routes.find((r) => r.id === 'full')

function centerAt(s) {
  let lo = 0, hi = N - 1
  while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (A.s[m] <= s) lo = m; else hi = m }
  const t = (s - A.s[lo]) / Math.max(1e-9, A.s[hi] - A.s[lo]); const l = (a, b) => a + (b - a) * t
  const tx = l(A.tx[lo], A.tx[hi]), tz = l(A.tz[lo], A.tz[hi]); const q = Math.hypot(tx, tz) || 1
  return { x: l(A.x[lo], A.x[hi]), y: l(A.y[lo], A.y[hi]), z: l(A.z[lo], A.z[hi]), tx: tx / q, tz: tz / q }
}
// spatial hash for fast nearest route-row lookup (x,z) — 30 m cells
const CELL = 30
const grid = new Map()
for (let i = 0; i < N; i++) { const k = Math.floor(A.x[i] / CELL) + ',' + Math.floor(A.z[i] / CELL); let a = grid.get(k); if (!a) { a = []; grid.set(k, a) } a.push(i) }
function nearestIdx(x, z) {
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL); let bi = 0, bd = Infinity
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) { const a = grid.get((cx + dx) + ',' + (cz + dz)); if (!a) continue; for (const i of a) { const d = (A.x[i] - x) ** 2 + (A.z[i] - z) ** 2; if (d < bd) { bd = d; bi = i } } }
  if (!Number.isFinite(bd)) { for (let i = 0; i < N; i += 5) { const d = (A.x[i] - x) ** 2 + (A.z[i] - z) ** 2; if (d < bd) { bd = d; bi = i } } }
  return bi
}
function project(x, z) { const i = nearestIdx(x, z); const c = centerAt(A.s[i]); const lat = (x - c.x) * (-c.tz) + (z - c.z) * c.tx; return { s: A.s[i], lat, dy: 0, rx: c.x, rz: c.z } }

export const W26_LANDMARK_IDS = ['guandimiao', 'yitianmen', 'hongmengong']
const landmarkIds = W26_LANDMARK_IDS
const landmarkAudit = {}
for (const id of landmarkIds) {
  const g = readGlb(join(ROOT, 'public/data/landmarks', id, 'lod0.glb'))
  const bins = new Map() // 0.5 m bin -> {minAbs, n}
  for (const m of g.json.meshes) for (const pr of m.primitives) {
    const pos = readAccessorFloat(g.json, g.bin, pr.attributes.POSITION)
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i], y = pos[i + 1], z = pos[i + 2]
      const q = project(x, z); if (q.s < 1650 || q.s > 1935) continue
      const c = centerAt(q.s); const dy = y - c.y; const lat = q.lat
      if (Math.abs(lat) > 15 || dy <= 0.2) continue
      const k = Math.round(q.s * 2) / 2; let b = bins.get(k); if (!b) { b = { n: 0, minAbs: 99 }; bins.set(k, b) }
      b.n++; if (Math.abs(lat) < b.minAbs) b.minAbs = Math.abs(lat)
    }
  }
  const keys = [...bins.keys()].sort((a, b) => a - b)
  const runs = []; let st = null, pr = null
  for (const k of keys) { if (st === null) { st = k; pr = k } else if (k - pr <= 1.01) pr = k; else { runs.push([st, pr]); st = k; pr = k } }
  if (st !== null) runs.push([st, pr])
  // collision boundary walls / structure proxies near the corridor
  const cd = readJson(join(ROOT, 'public/data/landmarks', id, 'collision.json'))
  const walls = []
  for (const p of cd.proxies) {
    if (p.kind === 'landmark-ground-terrace' || p.kind === 'landmark-tree-trunk') continue
    const sh = p.shape; let pts = []
    if (sh.type === 'trimesh') for (let i = 0; i < sh.vertices.length; i += 3) pts.push([sh.vertices[i], sh.vertices[i + 1], sh.vertices[i + 2]])
    else if (sh.type === 'convex' && sh.points) for (const q of sh.points) pts.push(q)
    else if (sh.type === 'cylinder' && sh.center) pts.push(sh.center)
    if (!pts.length) continue
    let s0 = Infinity, s1 = -Infinity, minAbs = Infinity, maxAbs = 0
    for (const q of pts) { const pr2 = project(q[0], q[2]); s0 = Math.min(s0, pr2.s); s1 = Math.max(s1, pr2.s); const la = Math.abs(pr2.lat); minAbs = Math.min(minAbs, la); maxAbs = Math.max(maxAbs, la) }
    if (s1 < 1650 || s0 > 1935 || minAbs > 15) continue
    walls.push({ id: p.id, kind: p.kind, s0: r2(s0), s1: r2(s1), minAbsLat: r2(minAbs), maxAbsLat: r2(maxAbs) })
  }
  landmarkAudit[id] = { lod0: { url: 'landmarks/' + id + '/lod0.glb', triangles: g.json.meshes.reduce((n, m) => n + m.primitives.reduce((k, p) => k + g.json.accessors[p.indices].count / 3, 0), 0) }, aboveGroundEnvelope: { rule: '|lat|<=15 m, y > route+0.2 m, bin 0.5 m', runs, bayConflictRuns: runs }, collisionWallsNearCorridor: walls }
}

function conflictsFor(layout) {
  const out = []
  for (const b of layout.bays) {
    const reasons = []
    for (const id of landmarkIds) {
      const la = landmarkAudit[id]
      if (la.aboveGroundEnvelope.runs.some(([a, z]) => z >= b.s0 - 1 && a <= b.s1 + 1)) reasons.push(id + ':above-ground')
      if (la.collisionWallsNearCorridor.some((w) => w.s1 >= b.s0 - 1 && w.s0 <= b.s1 + 1)) reasons.push(id + ':collision-wall')
    }
    if (reasons.length) out.push({ id: b.id, s0: b.s0, s1: b.s1, reasons })
  }
  return out
}
console.log('ENVELOPES', JSON.stringify(Object.fromEntries(landmarkIds.map(id => [id, landmarkAudit[id].aboveGroundEnvelope.runs]))))
console.log('WALLS', JSON.stringify(Object.fromEntries(landmarkIds.map(id => [id, landmarkAudit[id].collisionWallsNearCorridor.map(w => [w.id, w.s0, w.s1, w.minAbsLat])]))))
const conflictBefore = conflictsFor(OLD_LAY)
const conflictAfter = conflictsFor(LAY)
const conflictAfterCollisionOnly = conflictAfter.filter((c) => c.reasons.some((r) => r.includes('collision-wall')))
if (conflictAfter.length) { if (process.env.W26_AUDIT_NO_THROW === '1') console.log('CONFLICTS_ALL', JSON.stringify(conflictAfter)); else throw new Error('W26 street still conflicts with landmarks: ' + JSON.stringify(conflictAfter.slice(0, 5))) }

// clearance gaps
const gEnvelopeEnd = Math.max(...landmarkAudit.guandimiao.aboveGroundEnvelope.runs.map((r) => r[1]))
const gWallAt = Math.max(...landmarkAudit.guandimiao.collisionWallsNearCorridor.map((w) => w.s1))
const hStart = Math.min(...landmarkAudit.hongmengong.aboveGroundEnvelope.runs.map((r) => r[0]), ...landmarkAudit.yitianmen.aboveGroundEnvelope.runs.map((r) => r[0]))
const clear = { keptFromS: MAN.range.fromS, keptToS: MAN.range.toS, beforeGuandimiaoEnvelopeEndS: gEnvelopeEnd, guandimiaoBoundaryWallS: gWallAt, gapFromGuandimiaoWallM: r2(MAN.range.fromS - gWallAt), hongmengongYitianmenEnvelopeStartS: hStart, gapToHongmenEnvelopeM: r2(hStart - MAN.range.toS) }

// W16 vs W23 double-stairs audit
let urls = []; for (const c of FULL.cells) for (const r of ((c.layers.visual && c.layers.visual.records) || [])) urls.push(r.url)
const prefixes = {}; for (const u of urls) { const k = u.split('/').slice(0, 2).join('/'); prefixes[k] = (prefixes[k] || 0) + 1 }
const w23 = W.w23StairsVisual, w16 = W.w16StairsVisual
const stairs = {
  profile: { rows: N, steps: W.w23StairsVisual.steps, stairSections: P.stairSections.length, firstFromS: P.stairSections[0].fromM, lastToS: P.stairSections[P.stairSections.length - 1].toM, stepsSum: P.stairSections.reduce((n, x) => n + x.steps, 0) },
  w23: { schemaVersion: w23.schemaVersion, steps: w23.steps, newSteps: w23.newSteps, existingSteps: w23.existingSteps, stairSections: w23.stairSections, stairCells: w23.stairCells, man18Chunks: w23.counts.man18Chunks, pavingChunks: w23.counts.pavingChunks },
  w16: { schemaVersion: w16.schemaVersion, steps: w16.steps, arcRange: w16.arcRange, supersededBy: w16.supersededBy },
  fullCellVisualUrls: { total: urls.length, prefixes, w23stairRefs: urls.filter((u) => u.includes('w23stair')).length, man18arcRefs: urls.filter((u) => u.includes('man18arc')).length, legacyPavingRefs: urls.filter((u) => /generated\/full-visual\/paving/.test(u)).length },
  doubleLoadRisk: { worldReferencesOldW16: urls.some((u) => u.includes('man18arc') || /w16/.test(u)), supersededBy: w16.supersededBy || null, verdict: urls.some((u) => u.includes('w23stair')) && !urls.some((u) => u.includes('man18arc')) ? 'W23 only in world (W16 superseded; runtime e2e confirms no old URL requests)' : 'CHECK' },
  glints: { sections: ANCH.stairs.sections.length, glints: ANCH.stairs.glints.length, firstSection: ANCH.stairs.sections[0], lastSection: ANCH.stairs.sections[ANCH.stairs.sections.length - 1] },
}

// solids coverage
const streetColliders = MAN.chunks.map((c) => readJson(join(ROOT, 'public/data/street-c-mainline', c.collider))).flatMap((d) => d.proxies)
const groundDoc = readJson(join(ROOT, 'public/data/street-c-mainline', MAN.groundCollider.url))
const kinds = {}; for (const p of streetColliders) kinds[p.kind] = (kinds[p.kind] || 0) + 1
const cityKinds = {}; let cityTotal = 0
for (const c of CITY.chunks) { const d = readJson(join(ROOT, 'public/data/city-street', c.collider)); for (const p of d.proxies) { cityKinds[p.kind] = (cityKinds[p.kind] || 0) + 1; cityTotal++ } }
const bayIds = new Set(LAY.bays.map((b) => b.id))
const bayColliderIds = new Set(streetColliders.filter((p) => p.kind === 'bay').map((p) => p.id))
const bayColMissing = [...bayIds].filter((id) => !bayColliderIds.has(id) && ![...bayColliderIds].some((c) => c.includes(id)))
const solids = {
  streetC: { total: streetColliders.length, kinds, expected: { bay: LAY.bays.length, stall: LAY.counts.stalls, tree: LAY.counts.trees }, baysWithCollider: bayColliderIds.size, missingBayColliders: bayColMissing.slice(0, 10), treeColliders: kinds.tree || 0, ground: { rows: groundDoc.proxies[0].shape.rows.s.length, lats: groundDoc.proxies[0].shape.lats.length, latsM: groundDoc.proxies[0].shape.lats, fromS: groundDoc.s[0], toS: groundDoc.s[1] } },
  cityStreet: { total: cityTotal, kinds: cityKinds, bays: CITY.counts.bays, treePits: CITY.counts.treePits, stoneLanterns: CITY.counts.stoneLanterns, shigandangStones: CITY.counts.shigandangStones, groundRange: CITY.groundCollider && [CITY.groundCollider.fromS, CITY.groundCollider.toS] },
  roadsideLife: { solid: false, note: 'W18/W26 roadsideLife only adds overhead/particle visuals (lantern glow sprites, cloth banners 1.4–2.8 m high at the facade line, steam sprites, wet glints). It adds no invisible blockers and needs no collider. All shop bodies / stalls / posts / trees come from streetC + cityStreet collider docs (solid).', anchors: ANCH.clusters.map((c) => ({ id: c.id, bays: c.bays.length, lanterns: c.bays.reduce((n, b) => n + b.lanterns.length, 0), banners: c.bays.length, steam: c.bays.filter((b) => b.steam).length })) },
  w11AncientPines: { collision: false, note: 'W11 AncientPines are visual-only (pre-existing, out of W26 street scope; 15 placements at s 6021–8098, none inside cityStreet 298–646 or street-c 1723–1846).' },
}

const out = {
  schemaVersion: 'w26-audit-1', generatedAt: new Date().toISOString(), generator: 'scripts/audit-w26-street-landmark.mjs',
  inputs: { worldContentHash: W.contentHash, worldV2Sha16: sha16(bw), fullProfileSha16: sha16(bp), fullProfileRows: N, fullProfileSteps: W.w23StairsVisual.steps, fullProfileStairSections: P.stairSections.length },
  question: 'W23 (6249 阶, profile e73bd7d4) 重烘后 cityStreet / street-c 是否按新 profile 重烘、是否还与 landmark(LOD0) 重叠、是否同时加载 W16/W23 stairs 双模型？',
  before: { street: { range: OLD_LAY.range, bays: OLD_LAY.bays.length }, conflicts: conflictBefore, conflictCount: conflictBefore.length, previewImages: ['before/pre2-s1680.png (关帝庙红墙穿街)', 'before/pre2-s1700.png (关帝庙古松在街中)', 'before/pre-s1870.png (红门宫/一天门红墙压街)', 'before/pre-s1880.png (墙内)', 'before/pre-s1890.png (台内)', 'before/pre-s1896.png'] },
  after: { street: { range: MAN.range, bays: LAY.bays.length, baysPerSide: LAY.counts.baysPerSide, chunks: MAN.chunks.map((c) => ({ id: c.id, fromS: c.fromS, toS: c.toS, triangles: c.triangles, colliderProxies: c.colliderProxies })), triangles: MAN.chunks.reduce((n, c) => n + c.triangles, 0) }, conflicts: conflictAfter, conflictCount: conflictAfter.length, removedBays: MAN.landmarkExclusion.removedBays, removedGuandimiao: MAN.landmarkExclusion.removedGuandimiao, removedHongmengong: MAN.landmarkExclusion.removedHongmengong, verification: MAN.verification, clearance: clear, vegetationExclusion: MAN.vegetationExclusion },
  landmarks: landmarkAudit,
  stairs,
  solids,
  notes: ['landmark LOD0 envelopes are measured from world-baked lod0.glb (the same file the runtime auto-streams), not from bounds.', 'streetC was first built for W18 on 2d09eb06 (98 bays 1677.7–1891.6); W23 changed the profile (22246 rows / 6249 steps / 15 stair sections, e73bd7d4) — W26 rebaked cityStreet (same geometry, new profile) + streetC (cut to 60 bays) + roadside-life anchors (glints for all 15 stair sections).', 'W23 changes y only in the 12 new windows starting at 1904.254, i.e. after the streetC end 1845.63; the rebake therefore preserves y but is generated from the new profile arrays.', 'W9 landscape / W11 pines are still on the pre-W23 profile (W23 doc §5); W26 only owns cityStreet/street-c/roadsideLife anchors. A landscape rebake must use the new street-c vegetationExclusion (1723–1846) and the new profile.'],
}
writeFileSync(join(EV, 'w26-audit.json'), JSON.stringify(out, null, 1))
console.log('w26-audit written')
console.log(JSON.stringify({ beforeConflicts: conflictBefore.length, afterConflicts: conflictAfter.length, removed: MAN.landmarkExclusion.removedBays.length, clear, stairs: { sections: P.stairSections.length, steps: W.w23StairsVisual.steps, w23Refs: stairs.fullCellVisualUrls.w23stairRefs, oldRefs: stairs.fullCellVisualUrls.man18arcRefs, verdict: stairs.doubleLoadRisk.verdict }, solids: { streetC: streetColliders.length, kinds, city: cityTotal } }, null, 1))