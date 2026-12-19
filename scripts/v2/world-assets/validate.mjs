#!/usr/bin/env node
/**
 * Validate public/v2/world assets against data/v2/world-placement.json.
 *   node scripts/v2/world-assets/validate.mjs
 * Exits 1 on any failed check. No writes.
 */
import { readFileSync, existsSync, statSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readGlb, sceneNodeIndices } from './glb.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const W = join(ROOT, 'public/v2/world')
const manifest = JSON.parse(readFileSync(join(W, 'manifest.json'), 'utf8'))
const placement = JSON.parse(readFileSync(join(ROOT, 'data/v2/world-placement.json'), 'utf8'))
const qa = JSON.parse(readFileSync(join(W, 'qa-report.json'), 'utf8'))
const trailReport = JSON.parse(readFileSync(join(W, 'trail.json'), 'utf8'))

const fails = []
let checks = 0
function ok(cond, msg) { checks++; if (!cond) fails.push(msg) }

function accessorOk(j, a) {
  if (a.bufferView === undefined) return true
  const bv = j.bufferViews[a.bufferView]
  if (!bv) return false
  if ((bv.byteOffset ?? 0) + bv.byteLength > j.buffers[0].byteLength) return false
  const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type] ?? 1
  const bytes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[a.componentType] ?? 4
  const need = a.count * size * bytes
  return (a.byteOffset ?? 0) + need <= bv.byteLength
}

function validateGlb(path, label) {
  ok(existsSync(path), label + ': missing ' + path)
  if (!existsSync(path)) return null
  const g = readGlb(path)
  const j = g.json
  ok(j.asset?.version === '2.0', label + ': glTF version')
  ok(Array.isArray(j.buffers) && j.buffers[0].byteLength <= g.bin.length, label + ': buffer length')
  for (let i = 0; i < j.accessors.length; i++) ok(accessorOk(j, j.accessors[i]), label + ': accessor ' + i + ' out of bufferView')
  for (const bv of j.bufferViews) ok((bv.byteOffset ?? 0) + bv.byteLength <= g.bin.length, label + ': bufferView out of bin')
  for (const m of j.meshes ?? []) for (const p of m.primitives) {
    for (const [sem, ai] of Object.entries(p.attributes)) ok(ai < j.accessors.length, label + ' attr ' + sem)
    if (p.indices !== undefined) ok(p.indices < j.accessors.length, label + ' indices')
    if (p.material !== undefined) ok(p.material < (j.materials?.length ?? 0), label + ' material')
  }
  for (const t of j.textures ?? []) {
    ok(t.source === undefined || t.source < (j.images?.length ?? 0), label + ' texture source')
    ok(t.sampler === undefined || t.sampler < (j.samplers?.length ?? 0), label + ' sampler')
  }
  for (const im of j.images ?? []) ok(im.bufferView === undefined || im.bufferView < j.bufferViews.length, label + ' image bufferView')
  for (const n of j.nodes) {
    if (n.mesh !== undefined) {
      ok(!n.translation && !n.rotation && !n.scale && !n.matrix, label + ': mesh node ' + n.name + ' has non-identity transform (must be world baked)')
    } else {
      ok(!n.rotation && !n.scale && !n.matrix && Array.isArray(n.translation) && n.translation.every(Number.isFinite), label + ': marker node ' + n.name + ' must be a world point')
    }
  }
  return g
}

function triangleCount(j) {
  let t = 0
  for (const n of sceneNodeIndices(j).map((i) => j.nodes[i])) {
    if (n.mesh === undefined) continue
    for (const p of j.meshes[n.mesh].primitives) {
      t += p.indices !== undefined ? j.accessors[p.indices].count / 3 : j.accessors[p.attributes.POSITION].count / 3
    }
  }
  return Math.round(t)
}

// ---------------- manifest / stops
ok(manifest.schemaVersion === 'm8-world-assets-1.0', 'manifest schemaVersion')
ok(manifest.complete === true, 'manifest complete')
ok(Array.isArray(manifest.stops) && manifest.stops.length === 26, 'manifest has 26 stops array')
ok(new Set(manifest.stops.map((s) => s.id)).size === 26, 'manifest unique stop ids')
const order = manifest.stops.map((s) => s.order)
ok(order.every((v, i) => i === 0 || v > order[i - 1]), 'stops sorted by order')

let lod0Tris = 0, lod1Tris = 0, lod0Bytes = 0, lod1Bytes = 0
const aliasIds = []
for (const rec of manifest.stops) {
  const p = placement.stops[rec.id]
  ok(Boolean(p), rec.id + ': in placement')
  const pa = rec.placementAnchor ?? rec.anchor
  ok(pa.x === p.anchor.x && pa.z === p.anchor.z && pa.baseElevationM === p.anchor.baseElevationM && pa.yawDeg === p.anchor.yawDeg, rec.id + ': placementAnchor equals placement (warped anchors carry placementAnchor)')
  ok(rec.focus && rec.focus.position?.length === 3 && rec.focus.target?.length === 3 && Number.isFinite(rec.focus.fov), rec.id + ': focus world camera')
  ok(rec.bounds && rec.bounds.center?.length === 3 && rec.bounds.radiusM > 0, rec.id + ': bounds')
  ok(Array.isArray(rec.camerasWorld) && rec.camerasWorld.length > 0, rec.id + ': camerasWorld')
  ok(rec.labelAnchor?.length === 3, rec.id + ': labelAnchor')
  if (rec.aliasOf) {
    aliasIds.push(rec.id)
    ok(rec.lod0 === null && rec.lod1 === null, rec.id + ': alias must not carry standalone lod')
    ok(rec.aliasOf === p.ownerZones[0], rec.id + ': aliasOf equals placement owner')
    ok(Boolean(rec.zoneAnchor), rec.id + ': alias zoneAnchor')
    continue
  }
  ok(rec.aliasOf === null, rec.id + ': self geometry')
  ok(Array.isArray(rec.stats.lod1ExcludedNodes) && rec.stats.lod1ExcludedNodes.length > 0, rec.id + ': lod1 ground/vegetation exclusions recorded')
  ok(rec.stats.lod1Nodes > 0, rec.id + ': lod1 node count recorded')
  const lod0Path = join(ROOT, 'public', rec.lod0.path)
  const lod1Path = join(ROOT, 'public', rec.lod1.path)
  ok(rec.lod0.path === 'v2/world/' + rec.id + '.lod0.glb', rec.id + ': lod0 path naming')
  ok(rec.lod1.path === 'v2/world/' + rec.id + '.lod1.glb', rec.id + ': lod1 path naming')
  ok(existsSync(lod0Path) && existsSync(lod1Path), rec.id + ': lod files exist')
  const g0 = validateGlb(lod0Path, rec.id + '.lod0')
  const g1 = validateGlb(lod1Path, rec.id + '.lod1')
  if (g0) {
    const names = sceneNodeIndices(g0.json).map((i) => g0.json.nodes[i].name)
    const lod0Excluded = rec.stats.lod0ExcludedNodes ?? []
    ok(Array.isArray(lod0Excluded) && lod0Excluded.every((n) => p.geometry.keep.includes(n)), rec.id + ': lod0ExcludedNodes are placement keep names')
    ok(names.every((n) => !lod0Excluded.includes(n)), rec.id + ': lod0 must not contain lod0ExcludedNodes')
    const keep = p.geometry.keep.filter((n) => !lod0Excluded.includes(n))
    ok(names.length === keep.length && names.every((n) => keep.includes(n)), rec.id + ': lod0 nodes == placement keep minus lod0ExcludedNodes')
    for (const n of [...p.geometry.drop, ...p.geometry.clip]) ok(!names.includes(n), rec.id + ': lod0 must not contain ' + n)
    const tc = triangleCount(g0.json)
    ok(tc === rec.lod0.triangles, rec.id + ': lod0 tri count ' + tc + ' == ' + rec.lod0.triangles)
    ok(g0.json.scenes[0].extras?.worldBaked === true, rec.id + ': lod0 worldBaked flag')
    void tc; lod0Tris += rec.lod0.triangles
    lod0Bytes += statSync(lod0Path).size
    ok(statSync(lod0Path).size === rec.lod0.bytes, rec.id + ': lod0 bytes match')
  }
  if (g1) {
    ok(g1.json.nodes.length === 1 && g1.json.nodes[0].mesh === 0, rec.id + ': lod1 single mesh node')
    const prim = g1.json.meshes[0].primitives[0]
    ok(prim.attributes.COLOR_0 !== undefined && prim.attributes.NORMAL !== undefined, rec.id + ': lod1 COLOR_0+NORMAL')
    const tc = triangleCount(g1.json)
    ok(tc === rec.lod1.triangles, rec.id + ': lod1 tri count ' + tc + ' == ' + rec.lod1.triangles)
    lod1Tris += rec.lod1.triangles
    lod1Bytes += statSync(lod1Path).size
    ok(statSync(lod1Path).size === rec.lod1.bytes, rec.id + ': lod1 bytes match')
  }
}

ok(aliasIds.length === 3 && aliasIds.includes('yitianmen') && aliasIds.includes('shengxianfang') && aliasIds.includes('nantianmen'), '3 alias stops expected: ' + aliasIds.join(','))
ok(lod0Tris === manifest.counts.lod0Triangles, 'manifest lod0 tri total')
ok(lod1Tris === manifest.counts.lod1Triangles, 'manifest lod1 tri total')
ok(lod0Bytes === manifest.counts.lod0Bytes, 'manifest lod0 bytes total')
ok(lod1Bytes === manifest.counts.lod1Bytes, 'manifest lod1 bytes total')
ok(lod1Tris <= 200000, 'lod1 total tri budget <=200k: ' + lod1Tris)
ok(lod1Bytes <= 16 * 1024 * 1024, 'lod1 total bytes <=16MB: ' + (lod1Bytes / 1048576).toFixed(2))

// ---------------- trail
const trailPath = join(ROOT, 'public', manifest.trail.path)
const gt = validateGlb(trailPath, 'trail')
if (gt) {
  const tc = triangleCount(gt.json)
  ok(tc === manifest.trail.triangles, 'trail triangle count ' + tc)
  const prim = gt.json.meshes[0].primitives[0]
  ok(prim.attributes.COLOR_0 !== undefined, 'trail COLOR_0')
  ok(gt.json.nodes.every((n) => !n.translation && !n.rotation && !n.scale), 'trail world baked')
  ok(manifest.trail.path === 'v2/world/trail.glb', 'trail path in manifest')
}
ok(trailReport.centerlineSamples?.count === 873, 'trail covers 873 centerline points')
ok(trailReport.centerlineSamples?.maxAbsDeviationM <= 0.3, 'trail centerline dev <=0.3m: ' + trailReport.centerlineSamples?.maxAbsDeviationM)
ok(trailReport.allVertices?.maxAbsDeviationM <= 0.3, 'trail vertex dev <=0.3m: ' + trailReport.allVertices?.maxAbsDeviationM)
ok(trailReport.rows === 2707 && trailReport.triangles === 21648, 'trail rows/tris')
ok(trailReport.centerlineWorld?.length === 873, 'trail.json centerlineWorld 873')
ok(trailReport.stopSamples?.length === 26, 'trail stop samples 26')

// ---------------- qa
ok(qa.overall?.pass === true, 'qa-report overall pass')
const selfClipStops = manifest.stops.filter((s) => !s.aliasOf && placement.stops[s.id].terrainPolicy === 'clip-corridor').map((s) => s.id)
ok(qa.clipSeamAnalysis.length === 15 && qa.clipSeamAnalysis.every((c) => c.decision === 'drop-fallback-global') && selfClipStops.every((id) => qa.clipSeamAnalysis.some((c) => c.id === id)), '15 self-geometry clip seam fallbacks recorded (17 declared incl. 2 alias stops)')
ok(qa.baseElevationVsDem.length === 26, 'baseElevationVsDem 26')

console.log(JSON.stringify({
  ok: fails.length === 0,
  checks,
  fails: fails.slice(0, 50),
  failCount: fails.length,
  stops: manifest.stops.length,
  selfGeometryStops: 23,
  aliasIds,
  lod0Files: manifest.counts.lod0Files,
  lod1Files: manifest.counts.lod1Files,
  lod0Triangles: lod0Tris,
  lod1Triangles: lod1Tris,
  lod0MB: +(lod0Bytes / 1048576).toFixed(1),
  lod1MB: +(lod1Bytes / 1048576).toFixed(2),
  trailTriangles: trailReport.triangles,
  trailMaxDevM: trailReport.centerlineSamples.maxAbsDeviationM,
}, null, 1))
if (fails.length) process.exit(1)