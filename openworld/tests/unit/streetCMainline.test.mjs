/**
 * W26 — street-c-mainline rebake on the W23 6249-step profile + landmark exclusion (关帝庙 / 一天门·孔子登临处 / 红门宫).
 * Run: node --experimental-strip-types --test tests/unit/streetCMainline.test.mjs
 * (originally W18/task-127; W26 keeps the same file/target and adds the landmark + W23 stairs audits)
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readGlb, readAccessorFloat } from '../../scripts/city-street-glb.mjs'
import { validateColliderProxyDocument, validateColliderProxyQa } from '../../src/world/colliderProxy.ts'
import { roadsideShopOpen, roadsideGust, roadsideWindEffective, roadsideHash01, roadsideActiveBays, SHOP_HOURS } from '../../src/game/roadsideLife.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const OUT = resolve(ROOT, 'public/data/street-c-mainline')
const EV = resolve(ROOT, 'evidence/pano-w26')
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const manifest = readJson(resolve(OUT, 'manifest.json'))
const layout = readJson(resolve(OUT, 'layout.json'))
const profile = readJson(resolve(ROOT, 'public/data/generated/full-profile.json'))
const PA = profile.arrays, N = PA.s.length
const anchors = readJson(resolve(ROOT, 'public/data/roadside-life/anchors.json'))
const world = readJson(resolve(ROOT, 'public/data/world.v2.json'))
const oldLayout = readJson(resolve(EV, 'before/street-c-layout-w18-before.json'))
const audit = readJson(resolve(EV, 'w26-audit.json'))

function centerAt(s) {
  let lo = 0, hi = N - 1
  while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (PA.s[m] <= s) lo = m; else hi = m }
  const t = (s - PA.s[lo]) / Math.max(1e-9, PA.s[hi] - PA.s[lo])
  const lerp = (a, b) => a + (b - a) * t
  const tx = lerp(PA.tx[lo], PA.tx[hi]), tz = lerp(PA.tz[lo], PA.tz[hi]); const l = Math.hypot(tx, tz) || 1
  return { x: lerp(PA.x[lo], PA.x[hi]), y: lerp(PA.y[lo], PA.y[hi]), z: lerp(PA.z[lo], PA.z[hi]), tx: tx / l, tz: tz / l }
}
function latPoint(s, lat) { const c = centerAt(s); return [c.x - c.tz * lat, c.z + c.tx * lat] }
function pointInBox(p, x, y, z) {
  const sh = p.shape || p
  const dx = x - sh.center[0], dy = y - sh.center[1], dz = z - sh.center[2]
  const cy = Math.cos(sh.yawRad), sy = Math.sin(sh.yawRad)
  const lx = dx * cy - dz * sy, lz = dx * sy + dz * cy
  return Math.abs(lx) <= sh.halfExtents[0] + 1e-4 && Math.abs(dy) <= sh.halfExtents[1] + 1e-4 && Math.abs(lz) <= sh.halfExtents[2] + 1e-4
}
const chunkDocs = manifest.chunks.map((c) => readJson(resolve(OUT, c.collider)))
const groundDoc = readJson(resolve(OUT, manifest.groundCollider.url))
const allColliders = chunkDocs.flatMap((d) => d.proxies)

test('W26 manifest: 117.9 m street 1723.745–1841.621, 3 contiguous chunks, 0 portals (landmark-clear span)', () => {
  assert.equal(manifest.schemaVersion, 'street-c-mainline-1')
  assert.equal(manifest.id, 'street-c-mainline')
  assert.equal(manifest.routeId, 'full')
  assert.equal(manifest.range.fromS, 1723.745)
  assert.equal(manifest.range.toS, 1841.621)
  assert.ok(Math.abs(manifest.range.lengthM - 117.876) < 0.01)
  assert.equal(manifest.chunks.length, 3)
  assert.equal(manifest.streaming.lookBehindM, 30)
  assert.equal(manifest.streaming.lookAheadM, 70)
  assert.deepEqual(manifest.chunks.map((c) => [c.fromS, c.toS]), [[1723.745, 1761.683], [1761.683, 1800.143], [1800.143, 1841.621]])
  assert.deepEqual(manifest.chunks.map((c) => c.triangles), [21276, 20736, 25778])
  assert.equal(manifest.chunks.reduce((n, c) => n + c.triangles, 0), 67790)
  assert.deepEqual(manifest.chunks.map((c) => c.colliderProxies), [49, 51, 50])
  assert.equal(manifest.chunks.reduce((n, c) => n + c.colliderProxies, 0), 150)
  assert.deepEqual(manifest.portals, [])
  assert.equal(manifest.verification.laneClear, true)
  assert.equal(manifest.verification.laneHits, 0)
  assert.ok(manifest.verification.facadeCoverage >= 0.99)
  assert.ok(manifest.verification.minLatHit >= manifest.streetRange.laneHalfM)
  // W26 landmark exclusion metadata
  assert.equal(manifest.landmarkExclusion.keptBays, 58)
  assert.equal(manifest.landmarkExclusion.removedBays.length, 40)
  assert.equal(manifest.landmarkExclusion.removedGuandimiao.length, 22)
  assert.equal(manifest.landmarkExclusion.removedHongmengong.length, 18)
  assert.ok(manifest.landmarkExclusion.removedGuandimiao.includes('L-00') && manifest.landmarkExclusion.removedGuandimiao.includes('R-10'))
  assert.ok(manifest.landmarkExclusion.removedHongmengong.includes('L-40') && manifest.landmarkExclusion.removedHongmengong.includes('R-48'))
  assert.equal(manifest.verification.removedByLandmark, 40)
  assert.equal(manifest.verification.treeColliders, 14)
})

test('layout: 58 original bays kept (29/side), landmark conflict bays removed; old street bay ids preserved', () => {
  assert.equal(layout.bays.length, 58)
  assert.equal(manifest.counts.bays, 58)
  assert.equal(manifest.counts.baysPerSide, 29)
  assert.deepEqual(Object.keys(layout.counts.typeCounts).sort(), ['inn', 'jianbing', 'luwei', 'mian', 'shanhuo', 'suanmei', 'tea', 'xiangke'])
  assert.deepEqual(layout.counts.storeys, { one: 38, two: 20 })
  assert.equal(layout.counts.awnings, 25); assert.equal(layout.counts.stalls, 28); assert.equal(layout.counts.lanternStrings, 3); assert.equal(layout.counts.trees, 14)
  const oldIds = new Set(oldLayout.bays.map((b) => b.id))
  assert.equal(oldIds.size, 98, 'W18 before layout (98 bays) archived in evidence')
  for (const b of layout.bays) { assert.ok(oldIds.has(b.id), 'bay must be an original M11-C1 bay: ' + b.id); assert.ok(b.s0 >= 1723.74 && b.s1 <= 1841.63, b.id + ' outside landmark-clear span') }
  assert.ok(!layout.bays.some((b) => ['L-00', 'R-00', 'L-10', 'R-10', 'L-40', 'R-40', 'L-48', 'R-48'].includes(b.id)), 'conflict bays must be gone')
  for (const side of [-1, 1]) { const bs = layout.bays.filter((b) => b.sideSign === side).sort((a, b) => a.s0 - b.s0); for (let i = 1; i < bs.length; i++) assert.ok(bs[i].s0 >= bs[i - 1].s1 - 0.01, 'same-side bays must not overlap') }
  assert.equal(layout.bays[0].s0, 1723.745); assert.ok(Math.abs(layout.bays[layout.bays.length - 1].s1 - 1841.621) < 0.01)
  // landmark above-ground envelopes (evidence/pano-w26/w26-audit.json) must not overlap any kept bay (with 1 m pad)
  for (const [id, la] of Object.entries(audit.landmarks)) {
    for (const [a, z] of la.aboveGroundEnvelope.runs) for (const b of layout.bays) assert.ok(!(z >= b.s0 - 1 && a <= b.s1 + 1), 'bay ' + b.id + ' overlaps ' + id + ' envelope ' + a + '–' + z)
    for (const w of la.collisionWallsNearCorridor) for (const b of layout.bays) assert.ok(!(w.s1 >= b.s0 - 1 && w.s0 <= b.s1 + 1), 'bay ' + b.id + ' overlaps ' + w.id)
  }
})

test('GLB chunks: readback triangles, old-kit materials/textures, identity node transform, hashes', () => {
  let totalTris = 0, totalVerts = 0
  for (const ch of manifest.chunks) {
    const path = resolve(OUT, ch.glb); const buf = readFileSync(path)
    assert.equal(buf.length, ch.glbBytes); assert.equal(sha256(buf), ch.glbSha256)
    assert.equal(sha256(readFileSync(resolve(OUT, ch.collider))), ch.colliderSha256)
    const { json, bin } = readGlb(path)
    assert.equal(json.asset.version, '2.0')
    assert.equal(json.meshes.length, 1); assert.equal(json.nodes.length, 1)
    assert.ok(!json.nodes[0].matrix && !json.nodes[0].translation && !json.nodes[0].rotation, 'node transform must be identity (runtime resets glTF root mirror)')
    assert.equal(json.materials.length, 9)
    assert.deepEqual(json.materials.map((m) => m.name).sort(), ['m11_cloth', 'm11_flat_vertex', 'm11_lantern_emissive', 'm11_lattice_window', 'm11_paving', 'm11_plaster', 'm11_roof_tile', 'm11_sign_atlas', 'm11_wood'])
    assert.equal(json.images.length, 6)
    const prims = json.meshes[0].primitives
    const tris = prims.reduce((n, p) => n + json.accessors[p.indices].count / 3, 0)
    const verts = prims.reduce((n, p) => n + json.accessors[p.attributes.POSITION].count, 0)
    assert.equal(tris, ch.triangles); assert.equal(verts, ch.vertices)
    totalTris += tris; totalVerts += verts
    for (const p of prims) { const pos = readAccessorFloat(json, bin, p.attributes.POSITION); assert.ok(pos.length > 0 && pos.every(Number.isFinite)) }
  }
  assert.equal(totalTris, 67790); assert.equal(totalVerts, 135990)
  for (const f of ['paving.png', 'plaster.png', 'rooftile.png', 'window.png', 'wood.png', 'signs-atlas.png']) {
    assert.equal(sha256(readFileSync(resolve(OUT, 'textures', f))), sha256(readFileSync(resolve(ROOT, '../public/v3/street/textures', f))), f + ' must be original asset')
  }
})

test('colliders: 150 solids (58 bays + 50 posts + 28 stalls + 14 trees), clear lane ±3.4 m = 0 hits, facade ≥99%', () => {
  assert.equal(allColliders.length, 150)
  const kinds = {}; for (const c of allColliders) kinds[c.kind] = (kinds[c.kind] || 0) + 1
  assert.deepEqual(kinds, { bay: 58, post: 50, stall: 28, tree: 14 })
  assert.ok(!(kinds.step > 0), 'tiny step boxes must be dropped (walkable sidewalk)')
  // W26 solids coverage: every street tree has a trunk collider (kit addTree itself is visual only)
  assert.equal(kinds.tree, layout.counts.trees)
  for (const c of allColliders.filter((c) => c.kind === 'tree')) assert.ok(c.shape.halfExtents[0] > 0.1 && c.shape.halfExtents[1] > 0.3, 'tree trunk box ' + c.id)
  let hits = 0, samples = 0
  for (let s = manifest.range.fromS; s <= manifest.range.toS; s += 0.5) {
    for (const lat of [-3.4, -2.4, -1.2, 0, 1.2, 2.4, 3.4]) { const [x, z] = latPoint(s, lat); for (const h of [-0.65, -0.25, 0.15, 0.9, 1.6]) { samples++; for (const c of allColliders) if (pointInBox(c, x, centerAt(s).y + h, z)) hits++ } }
  }
  assert.equal(hits, 0, 'clear lane must be free of solid colliders at ±3.4 m')
  assert.ok(samples > 5000)
  let covered = 0, total = 0
  for (const b of layout.bays) for (const fr of [0.25, 0.5, 0.75]) { const s = b.s0 + (b.s1 - b.s0) * fr; const [x, z] = latPoint(s, b.sideSign * 5.68); total++; if (allColliders.some((c) => pointInBox(c, x, centerAt(s).y + 1.0, z))) covered++ }
  assert.ok(covered / total >= 0.99, 'bay facades covered ' + covered + '/' + total)
  for (const d of chunkDocs) assert.equal(validateColliderProxyDocument(d, { sources: [{ id: 'street-c-mainline-2026', confidence: 'designed', license: 'project-original' }] }).ok, true, d.cellId)
  const gv = validateColliderProxyDocument(groundDoc); assert.equal(gv.ok, true)
  const gq = validateColliderProxyQa(groundDoc); assert.equal(gq.ok, true)
})

test('ground ramp: 11 lats ±5.5 m over s1722–1843, rows follow the W23 full-profile, dys match old addPaving', () => {
  const gc = manifest.groundCollider
  assert.equal(gc.rows, 122); assert.equal(gc.lats, 11)
  assert.equal(gc.fromS, 1722); assert.equal(gc.toS, 1843)
  assert.deepEqual(gc.latsM, [-5.5, -4.5, -3.8, -2.7, -1.35, 0, 1.35, 2.7, 3.8, 4.5, 5.5])
  const ramp = groundDoc.proxies[0].shape.rows
  assert.equal(ramp.s.length, 122); assert.equal(ramp.y.length, 122)
  for (let i = 0; i < ramp.s.length; i += 17) { const c = centerAt(ramp.s[i]); assert.ok(Math.abs(ramp.y[i] - c.y) < 0.01); assert.ok(Math.abs(ramp.x[i] - c.x) < 0.01); assert.ok(Math.abs(ramp.z[i] - c.z) < 0.01) }
  assert.ok(Math.abs(gc.dys[0] - 0.05) < 1e-6 && Math.abs(gc.dys[5] - 0.045) < 1e-6 && gc.dys[3] === 0)
  assert.ok(gc.fromS <= manifest.range.fromS - 1 && gc.toS >= manifest.range.toS + 1)
  // W26: ramp must not reach the 关帝庙 boundary wall (s 1720.74–1721.75) or the hongmengong/yitianmen envelope (1846.5+)
  assert.ok(gc.fromS > 1721.75 && gc.toS < 1846.5)
})

test('life anchors: 58 streetC bays + W23 15-section stair glints; anchors sit in their corridors', () => {
  assert.equal(anchors.schemaVersion, 'roadside-life-anchors-1')
  const city = anchors.clusters.find((c) => c.id === 'city-street'); const sc = anchors.clusters.find((c) => c.id === 'street-c-mainline')
  assert.equal(city.bays.length, 162); assert.equal(sc.bays.length, 58)
  assert.equal(city.bays.reduce((n, b) => n + b.lanterns.length, 0), 324)
  assert.equal(sc.bays.reduce((n, b) => n + b.lanterns.length, 0), 116)
  assert.equal(sc.bays.filter((b) => b.steam).length, 28)
  assert.equal(anchors.stairs.sections.length, 15)
  assert.equal(anchors.stairs.glints.length, 972)
  assert.equal(anchors.stairs.sections[0].id, 'man-shibapan')
  assert.equal(anchors.stairs.sections[14].id, 'w23-u19')
  assert.ok(anchors.stairs.sections.some((s) => s.id === 'w23-u04' && Math.abs(s.fromS - 1904.254) < 0.01))
  assert.equal(anchors.stairs.sections.reduce((n, s) => n + (s.steps || 0), 0), 6249)
  for (const b of sc.bays) { const c = centerAt(b.s); assert.ok(Math.hypot(b.x - c.x, b.z - c.z) < 0.5, b.id) }
  // glints exist in every W23 section, including the 12 new windows (not only old man18)
  for (const sec of anchors.stairs.sections) assert.ok(anchors.stairs.glints.some((g) => g.section === sec.id), 'no glints for ' + sec.id)
})

test('W16/W23 double-stairs audit: world references only w23stair visuals; w16 superseded', () => {
  const full = world.routes.find((r) => r.id === 'full')
  let urls = []; for (const c of full.cells) for (const r of ((c.layers.visual && c.layers.visual.records) || [])) urls.push(r.url)
  assert.equal(urls.filter((u) => u.includes('w23stair')).length, 40)
  assert.equal(urls.filter((u) => u.includes('man18arc')).length, 0)
  assert.equal(urls.filter((u) => /generated\/full-visual\/paving/.test(u)).length, 0)
  assert.equal(world.w16StairsVisual.supersededBy, 'w23StairsVisual')
  assert.equal(world.w23StairsVisual.steps, 6249)
  assert.equal(world.w23StairsVisual.stairSections, 15)
  assert.equal(profile.stairSections.length, 15)
  assert.equal(profile.stairSections.reduce((n, s) => n + s.steps, 0), 6249)
  assert.equal(audit.stairs.doubleLoadRisk.worldReferencesOldW16, false)
})

test('roadside-life pure helpers: shop opening hours, gust, wind, active window', () => {
  assert.equal(roadsideShopOpen('tea', 23 * 60), false)
  assert.equal(roadsideShopOpen('tea', 10 * 60), true)
  assert.equal(roadsideShopOpen('inn', 23 * 60), true)
  assert.equal(roadsideShopOpen('inn', 3 * 60), true)
  assert.equal(roadsideShopOpen('jianbing', 10 * 60), true)
  assert.equal(roadsideShopOpen('jianbing', 14 * 60), false)
  assert.equal(roadsideShopOpen('tea', 10 * 60, 0.01), false, 'closed-for-the-day roll')
  assert.ok(SHOP_HOURS.tea.length >= 1)
  for (let t = 0; t < 60; t += 0.37) { const g = roadsideGust(t); assert.ok(g >= 0 && g <= 1); assert.ok(roadsideWindEffective(0.45, t) >= roadsideWindEffective(0.2, t) - 1e-9) }
  assert.equal(roadsideHash01('L-00'), roadsideHash01('L-00')); assert.notEqual(roadsideHash01('L-00'), roadsideHash01('R-00'))
  const a = roadsideActiveBays(anchors, 1740, 64)
  assert.ok(a.length > 10 && a.length <= 64)
  assert.ok(a.every((b) => b.s >= 1740 - 18 && b.s <= 1740 + 70))
  assert.ok(a.every((b) => b.cluster === 'street-c-mainline'))
  assert.ok(roadsideActiveBays(anchors, 400, 64).every((b) => b.cluster === 'city-street'))
  assert.equal(roadsideActiveBays(anchors, 0, 64).length, 0)
  assert.equal(roadsideActiveBays(anchors, 8100, 64).length, 0)
  assert.equal(roadsideActiveBays(anchors, 1700, 64).filter((b) => b.cluster === 'street-c-mainline').length > 0, true, 'look-ahead window sees the street from 1700')
})

test('W26 audit: W18 street had 36 conflict bays → W26 removed 40 bays (36 + 4 pad), 0 conflicts after; solids + stairs audited', () => {
  assert.ok(existsSync(resolve(EV, 'w26-audit.json')))
  assert.equal(audit.schemaVersion, 'w26-audit-1')
  assert.equal(audit.after.conflictCount, 0)
  // W43 moved guandimiao to the side: before-scan 36→40; W47 LOD0 carve 40→38; W49 P1b 38→30; still removed 40 bays.
  // W49 P1b: yitianmen/hongmengong shifted again -> before-scan conflicts 38->30 (still removed 40 bays).
  assert.equal(audit.before.conflictCount, 30)
  assert.equal(audit.after.street.bays, 58)
  assert.equal(audit.after.street.triangles, 67790)
  assert.equal(audit.after.removedBays.length, 40)
  assert.ok(audit.after.clearance.gapToHongmenEnvelopeM > 4)
  assert.ok(audit.after.clearance.gapFromGuandimiaoWallM > 1.9)
  assert.equal(audit.stairs.fullCellVisualUrls.man18arcRefs, 0)
  assert.equal(audit.stairs.fullCellVisualUrls.w23stairRefs, 40)
  assert.equal(audit.solids.streetC.total, 150)
  assert.deepEqual(audit.solids.streetC.kinds, { bay: 58, post: 50, stall: 28, tree: 14 })
  assert.equal(audit.solids.cityStreet.total, 447)
  assert.equal(audit.solids.cityStreet.kinds['planter'] + audit.solids.cityStreet.kinds['lamp'] + audit.solids.cityStreet.kinds['stele'], 21)
  assert.equal(audit.solids.roadsideLife.solid, false)
  assert.equal(audit.inputs.worldContentHash, world.contentHash)
})
