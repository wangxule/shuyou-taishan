/**
 * build-street-c-mainline.mjs — W18: bring the ORIGINAL 关帝庙→红门 shop street (M11-C1 street kit +
 * street-layout bays + sign atlas) back onto the full mainline, re-lofted onto the current full-profile.
 *
 * Audit facts (evidence/pano-w18/w18-audit.json): the original 'street' route (s 1652.6–1897.5 source-s)
 * lives only in world.v2.routes.street; the full mainline (66 cells) shows paving-008/009 there. Old
 * street bay centres align to full arc s 1679.7–1900.6 (mean 0.49 m xz); vertical offset −2.99..0.05 m
 * (full y was reprofiled after the street was baked); the old r5 hairpin (old s ≥1871.3) diverges up to
 * 6.4 m near 红门宫. Therefore: rebuild the same original kit/bays on current full s, cutting the hairpin.
 *
 * Result: 98 original bays (2, 5.4 m lane, FACADE_Z=5.5, original 8 shop types / sign atlas), full arc s
 * ≈1677.5–1891.7, 3 streaming chunks (~70 m), own flat paving + wide ±5.5 m ground ramp, 447→ solid
 * colliders (steps dropped like W4 so the sidewalk is walkable), 3 portals remain open (一天门/孔子/天阶).
 *
 * Run: node scripts/build-street-c-mainline.mjs
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeGlb, readGlb } from './city-street-glb.mjs'
import { StreetBuilder, MATERIALS, SHOP_TYPES, addBay, addPaving, addGroundSkirt, addLanternString, addTree, addBollard, FACADE_Z, LANE_HALF } from './street-c-kit.mjs'
import { validateColliderProxyDocument, validateColliderProxyQa } from '../src/world/colliderProxy.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = resolve(ROOT, 'public/data/street-c-mainline')
const EV = resolve(ROOT, 'evidence/pano-w26')
mkdirSync(join(OUT, 'chunks'), { recursive: true })
mkdirSync(join(OUT, 'colliders'), { recursive: true })
mkdirSync(EV, { recursive: true })
const sha256 = (b) => createHash('sha256').update(b).digest('hex')
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const r3 = (v) => Math.round(v * 1000) / 1000
const r2 = (v) => Math.round(v * 100) / 100
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const lerp = (a, b, t) => a + (b - a) * t

const PROFILE = readJson(join(ROOT, 'public/data/generated/full-profile.json'))
const PA = PROFILE.arrays
const NPROW = PA.s.length
const OLD = readJson(join(ROOT, '../public/v3/street/street-layout.json'))

function centerAt(s) {
  const ss = clamp(s, PA.s[0], PA.s[NPROW - 1])
  let lo = 0, hi = NPROW - 1
  while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (PA.s[m] <= ss) lo = m; else hi = m }
  const span = PA.s[hi] - PA.s[lo] || 1
  const t = clamp((ss - PA.s[lo]) / span, 0, 1)
  let tx = lerp(PA.tx[lo], PA.tx[hi], t), tz = lerp(PA.tz[lo], PA.tz[hi], t)
  const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl
  return { s: ss, x: lerp(PA.x[lo], PA.x[hi], t), y: lerp(PA.y[lo], PA.y[hi], t), z: lerp(PA.z[lo], PA.z[hi], t), tx, tz }
}
function hash1(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }

// ---- old street centerline (bay centres, both sides share the same centre) → full arc s mapping --------
const oldSeen = new Map()
for (const b of OLD.bays) { const k = b.sCenter.toFixed(2); if (!oldSeen.has(k)) oldSeen.set(k, { s: b.sCenter, x: b.center[0], z: b.center[1] }) }
const oldCL = [...oldSeen.values()].sort((a, b) => a.s - b.s)
function rowIndexAt(s) { let i = 0; while (i < NPROW - 2 && PA.s[i + 1] < s) i++; return i }
let lastI = rowIndexAt(1678)
const anchors = []
let mapMaxD = 0
for (const o of oldCL) {
  let bi = lastI, bd = Infinity
  const i1 = Math.min(NPROW - 1, lastI + 70)
  for (let i = lastI; i <= i1; i++) { const dx = PA.x[i] - o.x, dz = PA.z[i] - o.z; const d = dx * dx + dz * dz; if (d < bd) { bd = d; bi = i } }
  lastI = bi
  mapMaxD = Math.max(mapMaxD, Math.sqrt(bd))
  anchors.push([o.s, PA.s[bi]])
}
function mapOldS(s) {
  if (s <= anchors[0][0]) { const k = (anchors[1][1] - anchors[0][1]) / (anchors[1][0] - anchors[0][0]); return anchors[0][1] + (s - anchors[0][0]) * k }
  const n = anchors.length
  if (s >= anchors[n - 1][0]) { const k = (anchors[n - 1][1] - anchors[n - 2][1]) / (anchors[n - 1][0] - anchors[n - 2][0]); return anchors[n - 1][1] + (s - anchors[n - 1][0]) * k }
  for (let i = 0; i < n - 1; i++) { const [a0, f0] = anchors[i], [a1, f1] = anchors[i + 1]; if (s >= a0 && s <= a1) return lerp(f0, f1, (s - a0) / Math.max(1e-9, a1 - a0)) }
  return anchors[n - 1][1]
}

// ---- cut the old r5 hairpin tail: keep old bays with s0 < 1871.3 (old L-48 / R-48 end at 1871.3) --------
const CUT_OLD_S = 1871.3
const keptOld = OLD.bays.filter((b) => b.s0 < CUT_OLD_S - 1e-6)
if (keptOld.length !== 98) throw new Error('expected 98 kept old bays, got ' + keptOld.length)

const mappedAll = keptOld.map((b, i) => {
  const s0 = mapOldS(b.s0), s1 = mapOldS(b.s1), sMid = (s0 + s1) / 2
  const p0 = centerAt(s0), p1 = centerAt(s1)
  const dx = p1.x - p0.x, dz = p1.z - p0.z, chord = Math.hypot(dx, dz)
  const yaw = Math.atan2(-dz, dx)
  const center = [(p0.x + p1.x) / 2, (p0.z + p1.z) / 2]
  const groundY = centerAt(sMid).y
  let dev = 0
  for (let ss = s0; ss <= s1 + 1e-6; ss += 0.2) { const pp = centerAt(Math.min(ss, s1)); const dd = Math.abs((pp.x - p0.x) * dz - (pp.z - p0.z) * dx) / chord; if (dd > dev) dev = dd }
  const T = SHOP_TYPES[b.typeIndex % SHOP_TYPES.length]
  const noStall = !b.stall || dev > 0.5
  const noAwning = !b.awning || dev > 0.5
  return {
    id: b.id, oldS0: b.s0, oldS1: b.s1, oldSCenter: b.sCenter, side: b.sideSign, sideKey: b.side, index: i,
    runId: b.runId, runIndex: b.runIndex, runBay: b.runBay, s0: r3(s0), s1: r3(s1), sCenter: r3(sMid), moduleS: r3(s1 - s0), widthM: r3(chord), width: r3(chord),
    center, groundY, yaw, typeIndex: b.typeIndex, typeId: T.id, typeName: T.name, storeys: T.storeys, depthM: b.depthM, depth: b.depthM,
    seed: (Math.imul(i + 1, 2654435761) ^ Math.imul(b.sideSign + 2, 40503) ^ Math.imul(b.runIndex + 5, 69069)) >>> 0,
    chordDeviationM: r3(dev), noStall, noAwning,
  }
})
// ---- W26: landmark exclusion (after W24 auto-streams all 26 LOD0 landmarks on the walk) -----------
// Measured from the LOD0 visual envelopes on the W23 profile (scripts/audit-w26-street-landmark.mjs):
//   · guandimiao 关帝庙: above-ground |lat|<15 m until s≈1710; its front boundary wall (collision
//     guandimiao:boundary:wall:00..05) crosses the whole corridor at s=1720.7 (lat 4.6–20.7) → keep no bay
//     before 1723.74 (first boundary after that wall).
//   · hongmengong 红门宫 / yitianmen 一天门·孔子登临处: above-ground envelope starts s=1846.5 (with the
//     audit's 1 m bay pad → the last safe bay ends at 1841.62); at 1838–1846 only sub-street terrace verts
//     at dy −0.3..−1.0. The street now ends 4.9 m before the 一天门坊 (mapped 1847.55) opening.
// So: keep only the clear 关帝庙前—一天门坊前 span 1723.74–1841.621 (58 original bays, 29/side).
const LANDMARK_CLEAR = {
  fromS: 1723.74, toS: 1841.621,
  guandimiao: { landmarkIds: ['guandimiao'], conflictUntilS: 1720.7, reason: 'LOD0 above-ground until ~1710 + front boundary wall at 1720.7 (lat 4.6–20.7)' },
  hongmengong: { landmarkIds: ['yitianmen', 'hongmengong'], conflictFromS: 1847.5, reason: 'hongmengong/yitianmen LOD0 above-ground from ~1847 (一天门坊 1847.55); sub-street terrace verts 1838–1846 are below the paving' },
}
const bays = mappedAll.filter((b) => b.s0 >= LANDMARK_CLEAR.fromS - 0.001 && b.s1 <= LANDMARK_CLEAR.toS + 0.001)
const landmarkRemoved = mappedAll.filter((b) => !(b.s0 >= LANDMARK_CLEAR.fromS - 0.001 && b.s1 <= LANDMARK_CLEAR.toS + 0.001))
if (bays.length !== 58) throw new Error('expected 58 landmark-clear bays, got ' + bays.length)
const removedGuandimiao = landmarkRemoved.filter((b) => b.s1 <= LANDMARK_CLEAR.fromS + 0.01).map((b) => b.id)
const removedHongmengong = landmarkRemoved.filter((b) => b.s0 >= LANDMARK_CLEAR.toS - 0.01).map((b) => b.id)
if (removedGuandimiao.length + removedHongmengong.length !== landmarkRemoved.length) throw new Error('landmark removal classification incomplete')
console.log('landmark exclusion: kept', bays.length, 'bays; removed guandimiao', removedGuandimiao.length, 'hongmengong', removedHongmengong.length)
const allStart = Math.min(...bays.map((b) => b.s0)), allEnd = Math.max(...bays.map((b) => b.s1))
console.log('mapped', bays.length, 'bays; full s', allStart.toFixed(2), '→', allEnd.toFixed(2), 'len', (allEnd - allStart).toFixed(1), 'm; max xz map dist', mapMaxD.toFixed(2))

// ---- 3 streaming chunks by full arc s (bay boundaries nearest to the thirds) ----------------------------
function nearestBoundary(target, sidePick) {
  const cand = new Set(bays.flatMap((b) => [b.s0, b.s1]))
  return [...cand].sort((a, b) => Math.abs(a - target) - Math.abs(b - target))[0]
}
const cuts = [allStart, nearestBoundary(allStart + (allEnd - allStart) / 3), nearestBoundary(allStart + 2 * (allEnd - allStart) / 3), allEnd]
const CHUNKS = cuts.slice(0, 3).map((from, i) => ({ id: 'street-c-' + i, fromS: from, toS: cuts[i + 1] }))
for (let i = 0; i < bays.length; i++) { const b = bays[i]; b.chunkIndex = CHUNKS.findIndex((c) => b.sCenter >= c.fromS && b.sCenter < c.toS); if (b.chunkIndex < 0) b.chunkIndex = CHUNKS.length - 1; b.chunkId = CHUNKS[b.chunkIndex].id }
for (const c of CHUNKS) console.log('chunk', c.id, c.fromS.toFixed(1), '→', c.toS.toFixed(1), 'bays', bays.filter((b) => b.chunkIndex === CHUNKS.indexOf(c)).length)

// ---- original details: lantern strings, background trees, portal bollards ------------------------------
const OLD_STRING_S = [1664, 1688, 1714, 1736, 1758, 1779, 1809, 1836, 1854, 1873, 1886]
const OLD_TREE_S = [1660, 1676, 1691, 1707, 1722, 1738, 1753, 1768, 1784, 1799, 1813, 1822, 1837, 1853, 1869, 1884]
const portals = OLD.portals.filter((p) => p.id !== 'hongmen-arch' && mapOldS(p.s) <= allEnd + 0.5)
const mappedPortals = portals.map((p) => ({ id: p.id, name: p.name, oldS: p.s, s: r3(mapOldS(p.s)), clearanceS: [r3(mapOldS(p.clearanceS[0])), r3(mapOldS(p.clearanceS[1]))], widthM: p.portals ? undefined : undefined, clearWidthM: p.clearWidthM, clearHeightM: p.clearHeightM }))

function centerlineDist(x, z, sC, half = 40) {
  let m = 1e9
  for (let i = 0; i < NPROW; i += 2) { if (PA.s[i] < sC - half || PA.s[i] > sC + half) continue; const d = (PA.x[i] - x) ** 2 + (PA.z[i] - z) ** 2; if (d < m) m = d }
  return Math.sqrt(m)
}

// ---- textures --------------------------------------------------------------------------------------
const TEX_ORDER = ['paving.png', 'wood.png', 'plaster.png', 'rooftile.png', 'signs-atlas.png', 'window.png']
const textures = {}
for (const name of TEX_ORDER) { const p = join(OUT, 'textures', name); if (!existsSync(p)) throw new Error('missing texture ' + p); textures[name] = readFileSync(p) }

// ---- GLB assembly (same writer as build-city-street / v3 build-street) -------------------------------
function buildGlb(builder, nodeName, meta) {
  const bufferViews = [], accessors = [], images = [], texs = [], materials = [], primitives = []
  const parts = []; let byteLen = 0
  const align4 = () => { const p = (4 - (byteLen % 4)) % 4; if (p) { parts.push(Buffer.alloc(p)); byteLen += p } }
  const pushBuf = (buf, target) => { align4(); const off = byteLen; parts.push(buf); byteLen += buf.length; const bv = { buffer: 0, byteOffset: off, byteLength: buf.length }; if (target) bv.target = target; bufferViews.push(bv); return bufferViews.length - 1 }
  const texIndex = new Map()
  function addTexture(name) {
    if (texIndex.has(name)) return texIndex.get(name)
    const buf = textures[name]; if (!buf) throw new Error('missing texture: ' + name)
    const bv = pushBuf(buf); images.push({ mimeType: 'image/png', bufferView: bv, name }); texs.push({ sampler: 0, source: images.length - 1, name })
    texIndex.set(name, texs.length - 1); return texs.length - 1
  }
  for (const m of MATERIALS) {
    const mat = { name: m.name, doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: m.metalness || 0, roughnessFactor: m.roughness } }
    if (m.texture) mat.pbrMetallicRoughness.baseColorTexture = { index: addTexture(m.texture) }
    if (m.emissiveFactor) { mat.emissiveFactor = m.emissiveFactor; if (m.emissiveTexture) mat.emissiveTexture = { index: addTexture(m.emissiveTexture) } }
    materials.push(mat)
  }
  const matIdx = new Map(MATERIALS.map((m, i) => [m.key, i]))
  let totalVerts = 0, totalTris = 0
  const bboxMin = [Infinity, Infinity, Infinity], bboxMax = [-Infinity, -Infinity, -Infinity]
  for (const [key, b] of builder.buckets) {
    const nv = b.pos.length / 3; if (!nv) continue
    totalVerts += nv; totalTris += b.idx.length / 3
    for (let i = 0; i < b.pos.length; i += 3) for (let k = 0; k < 3; k++) { if (b.pos[i + k] < bboxMin[k]) bboxMin[k] = b.pos[i + k]; if (b.pos[i + k] > bboxMax[k]) bboxMax[k] = b.pos[i + k] }
    for (let i = 0; i < b.pos.length; i++) if (!Number.isFinite(b.pos[i])) throw new Error('non-finite position in bucket ' + key)
    const pos = Float32Array.from(b.pos), nrm = Float32Array.from(b.nrm), uv = Float32Array.from(b.uv), colr = Float32Array.from(b.colr)
    const posView = pushBuf(Buffer.from(pos.buffer, pos.byteOffset, pos.byteLength), 34962)
    const nrmView = pushBuf(Buffer.from(nrm.buffer, nrm.byteOffset, nrm.byteLength), 34962)
    const uvView = pushBuf(Buffer.from(uv.buffer, uv.byteOffset, uv.byteLength), 34962)
    const colView = pushBuf(Buffer.from(colr.buffer, colr.byteOffset, colr.byteLength), 34962)
    const idxArr = Uint32Array.from(b.idx)
    const idxView = pushBuf(Buffer.from(idxArr.buffer, idxArr.byteOffset, idxArr.byteLength), 34963)
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { if (pos[i + k] < mn[k]) mn[k] = pos[i + k]; if (pos[i + k] > mx[k]) mx[k] = pos[i + k] }
    const aPos = accessors.push({ bufferView: posView, componentType: 5126, count: nv, type: 'VEC3', min: mn.map((v) => +v.toFixed(3)), max: mx.map((v) => +v.toFixed(3)) }) - 1
    const aNrm = accessors.push({ bufferView: nrmView, componentType: 5126, count: nv, type: 'VEC3' }) - 1
    const aUv = accessors.push({ bufferView: uvView, componentType: 5126, count: nv, type: 'VEC2' }) - 1
    const aCol = accessors.push({ bufferView: colView, componentType: 5126, count: nv, type: 'VEC3' }) - 1
    const aIdx = accessors.push({ bufferView: idxView, componentType: 5125, count: idxArr.length, type: 'SCALAR' }) - 1
    primitives.push({ attributes: { POSITION: aPos, NORMAL: aNrm, TEXCOORD_0: aUv, COLOR_0: aCol }, indices: aIdx, material: matIdx.get(key), extras: { bucket: key, tris: idxArr.length / 3 } })
  }
  const json = {
    asset: { version: '2.0', generator: 'shuyou-taishan W18 street-c mainline rebuild (original M11-C1 kit)', extras: meta },
    scene: 0, scenes: [{ name: nodeName, nodes: [0] }], nodes: [{ name: nodeName, mesh: 0 }], meshes: [{ name: nodeName + '_mesh', primitives }],
    materials, textures: texs, images, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }], accessors, bufferViews, buffers: [{ byteLength: byteLen }],
  }
  const bin = Buffer.concat(parts, byteLen)
  return { json, bin, stats: { verts: totalVerts, tris: totalTris, bounds: { min: bboxMin.map(r3), max: bboxMax.map(r3) } } }
}

// ---- per-chunk build ---------------------------------------------------------------------------------
const chunkBuilds = []
const allColliders = []
let lanternStringCount = 0
const lanternStrings = []
let treeCount = 0
const treeSpecs = []

for (let ci = 0; ci < CHUNKS.length; ci++) {
  const ch = CHUNKS[ci]
  const cbays = bays.filter((b) => b.chunkIndex === ci)
  const b = new StreetBuilder()
  const eaveAbs = new Map()
  for (const bay of cbays) { const st = addBay(b, bay); eaveAbs.set(bay.id, bay.groundY + st.eaveY) }
  addPaving(b, centerAt, ch.fromS, ch.toS)
  const skirt = addGroundSkirt(b, centerAt, ch.fromS, ch.toS)
  // lantern strings at mapped original positions
  for (const os of OLD_STRING_S) {
    const s = mapOldS(os)
    if (s < ch.fromS + 2 || s > ch.toS - 2) continue
    const l = cbays.find((x) => x.side < 0 && x.s0 <= s && s <= x.s1)
    const rr = cbays.find((x) => x.side > 0 && x.s0 <= s && s <= x.s1)
    if (!l || !rr) continue
    const cy = centerAt(s).y
    const relL = eaveAbs.get(l.id) - cy, relR = eaveAbs.get(rr.id) - cy
    if (Math.max(relL, relR) < 4.5) continue
    addLanternString(b, centerAt, s, relL, relR)
    lanternStrings.push({ chunk: ci, s: r3(s), oldS: os }); lanternStringCount++
  }
  // background trees (behind the shops, old lat 20.5+)
  for (const os of OLD_TREE_S) {
    const s = mapOldS(os)
    if (s < ch.fromS + 1 || s > ch.toS - 1) continue
    for (const side of [-1, 1]) {
      const c = centerAt(s)
      const lat = side * (20.5 + hash1(s) * 3.2)
      const wx = c.x + c.tz * lat, wz = c.z - c.tx * lat
      if (centerlineDist(wx, wz, s) < 6.5) continue
      const wy = c.y - 0.16 + (Math.abs(lat) - FACADE_Z) * 0.035
      const th = 5.0 + hash1(s * 3.1 + side) * 2.8
      addTree(b, wx, wy, wz, th, Math.floor(hash1(s * 7.3) * 100000) + 1)
      treeCount++
      treeSpecs.push({ id: 'tree-' + (treeCount - 1) + '-chunk' + ci, chunk: ci, x: wx, y: wy, z: wz, height: th, trunkH: th * 0.38 })
    }
  }
  // portal corner bollards (mapped original portal clearance corners; bollards stay off the lane)
  for (const p of mappedPortals) {
    const [c0, c1] = p.clearanceS
    for (const e of [{ s: c0 + 0.28, id: p.id + '-near' }, { s: c1 - 0.28, id: p.id + '-far' }]) {
      if (e.s < ch.fromS + 0.2 || e.s > ch.toS - 0.2) continue
      const c = centerAt(e.s), yaw = Math.atan2(-c.tz, c.tx)
      for (const lat of [-5.0, 5.0]) {
        const wx = c.x + c.tz * lat, wz = c.z - c.tx * lat
        addBollard(b, wx, c.y, wz, yaw)
        b.setFrame({ x: wx, y: c.y, z: wz, yaw }); b.setFrame({ x: wx, y: c.y, z: wz, yaw })
      }
    }
  }
  // collider list: drop tiny visual step boxes (walkable sidewalk), keep bay/post/stall/bollard
  const cols = b.colliders.filter((c) => c.kind !== 'step')
  // W26 solids coverage: every street tree gets a trunk box collider (kit addTree is visual only).
  for (const t of treeSpecs.filter((t) => t.chunk === ci)) cols.push({ id: t.id, kind: 'tree', center: [t.x, t.y + t.trunkH / 2, t.z], halfExtents: [0.18, t.trunkH / 2, 0.18], yawRad: 0 })
  // add bollard colliders? old build added bollard colliders separately — ours: add boxes at lat ±5.0 via explicit collider registration below
  for (const p of mappedPortals) {
    const [c0, c1] = p.clearanceS
    for (const e of [{ s: c0 + 0.28, id: p.id + '-near' }, { s: c1 - 0.28, id: p.id + '-far' }]) {
      if (e.s < ch.fromS + 0.2 || e.s > ch.toS - 0.2) continue
      const c = centerAt(e.s), yaw = Math.atan2(-c.tz, c.tx)
      for (const lat of [-5.0, 5.0]) {
        const wx = c.x + c.tz * lat, wz = c.z - c.tx * lat
        cols.push({ id: 'bollard-' + e.id + '-' + (lat < 0 ? 'L' : 'R'), kind: 'bollard', center: [r3(wx), r3(c.y + 0.6), r3(wz)], halfExtents: [0.22, 0.6, 0.22], yawRad: yaw })
      }
    }
  }
  const ids = new Set(); for (const c of cols) { if (ids.has(c.id)) throw new Error('dup collider id ' + c.id); ids.add(c.id) }
  const proxies = cols.map((c) => ({
    id: c.id, kind: c.kind, semantic: 'solid', layer: 0x0002, mask: 0x0f00,
    shape: { type: 'box', center: [r3(c.center[0]), r3(c.center[1]), r3(c.center[2])], halfExtents: [r3(c.halfExtents[0]), r3(c.halfExtents[1]), r3(c.halfExtents[2])], yawRad: +c.yawRad.toFixed(6) },
    sourceRef: { sourceId: 'street-c-mainline-2026', confidence: 'designed', license: 'project-original' },
  }))
  const colliderDoc = { schemaVersion: 'collider-proxy-v1', cellId: ch.id, routeId: 'full', s: [ch.fromS, ch.toS], units: 'm', overlapM: 1.2, generator: 'scripts/build-street-c-mainline.mjs', notes: ['W26: original M11-C1 street kit re-lofted onto W23 full-profile; landmark-clear span 1723.74–1841.62 (关帝庙 boundary wall 1721.75 ... 一天门坊 1847.55); steps dropped for walkability; tree trunks get box colliders; ground ramp separate.'], portals: [], proxies }
  const cv = validateColliderProxyDocument(colliderDoc, { sources: [{ id: 'street-c-mainline-2026', confidence: 'designed', license: 'project-original' }] })
  if (!cv.ok) { console.error(JSON.stringify(cv.errors.slice(0, 20), null, 1)); throw new Error('street-c collider invalid: ' + ch.id) }
  const nodeName = 'StreetCMainline_' + ch.id
  const g = buildGlb(b, nodeName, { kind: 'street-c-mainline', chunkId: ch.id, s0: ch.fromS, s1: ch.toS, originalKit: 'M11-C1 street-kit (v3)' })
  const glbRel = 'chunks/' + ch.id + '.glb'; const glbPath = join(OUT, glbRel)
  const glbBytes = writeGlb(glbPath, g.json, g.bin)
  const rb = readGlb(glbPath)
  const rbTris = rb.json.meshes[0].primitives.reduce((n, p) => n + rb.json.accessors[p.indices].count / 3, 0)
  if (rbTris !== g.stats.tris) throw new Error('GLB readback tri mismatch ' + ch.id)
  const colRel = 'colliders/' + ch.id + '.collider-proxy.json'; const colBuf = Buffer.from(JSON.stringify(colliderDoc, null, 1)); writeFileSync(join(OUT, colRel), colBuf)
  allColliders.push(...cols)
  chunkBuilds.push({ id: ch.id, fromS: r3(ch.fromS), toS: r3(ch.toS), glb: glbRel, glbBytes, glbSha256: sha256(readFileSync(glbPath)), triangles: g.stats.tris, vertices: g.stats.verts, bounds: g.stats.bounds, collider: colRel, colliderBytes: colBuf.length, colliderSha256: sha256(colBuf), colliderProxies: proxies.length, colliderKinds: cols.reduce((m, c) => { m[c.kind] = (m[c.kind] || 0) + 1; return m }, {}), bayCount: cbays.length, lanternStrings: lanternStrings.filter((x) => x.chunk === ci).length, skirt })
  console.log('built ' + ch.id + ': ' + g.stats.tris + ' tris, ' + g.stats.verts + ' verts, ' + glbBytes + ' B, ' + proxies.length + ' colliders')
}

// ---- wide ground ramp for the rebuilt street (matches the kit's flat addPaving profile, ±5.5 m) --------
const GROUND_LATS = [-5.5, -4.5, -3.8, -2.7, -1.35, 0, 1.35, 2.7, 3.8, 4.5, 5.5]
function pavingDy(lat) { const a = Math.abs(lat); return a <= LANE_HALF ? 0.045 * (1 - (a / LANE_HALF) ** 2) : 0.02 + Math.min(0.05, (a - LANE_HALF) * 0.012) }
// sample lats -> build ramp rows from profile, dys per lat; W26: only ~1.5 m past each end so the ramp
// does not reach into the 关帝庙 boundary wall (1720.7) or the 红门宫/一天门 terrace (1847+).
const gFrom = Math.floor(allStart - 1.5), gTo = Math.ceil(allEnd + 0.5)
const gdys = GROUND_LATS.map(pavingDy); gdys[0] = gdys[gdys.length - 1] = 0.05
const rowS = [], rowX = [], rowY = [], rowZ = [], rowTX = [], rowTZ = []
for (let s = gFrom; s <= gTo; s += 1) { const c = centerAt(s); rowS.push(r3(s)); rowX.push(r3(c.x)); rowY.push(r3(c.y)); rowZ.push(r3(c.z)); rowTX.push(+c.tx.toFixed(6)); rowTZ.push(+c.tz.toFixed(6)) }
const groundDoc = { schemaVersion: 'collider-proxy-v1', cellId: 'street-c-ground', routeId: 'full', s: [gFrom, gTo], units: 'm', overlapM: 1.2, generator: 'scripts/build-street-c-mainline.mjs', notes: ['W26: wide walkable street ground s≈1722–1846, 11 lats ±5.5 m, dys = original street addPaving cross-section; cut to landmark-clear span 1723.74–1841.62.'], portals: [], proxies: [{ id: 'street-c:ground-ramp', kind: 'street-c-ground', semantic: 'ground', layer: 0x0001, mask: 0x0f00, shape: { type: 'ramp', rows: { s: rowS, x: rowX, y: rowY, z: rowZ, tx: rowTX, tz: rowTZ }, lats: GROUND_LATS, dys: gdys.map((v) => +v.toFixed(4)) }, sourceRef: { sourceId: 'street-c-mainline-2026', confidence: 'designed', license: 'project-original' } }] }
const gv = validateColliderProxyDocument(groundDoc); if (!gv.ok) { console.error(JSON.stringify(gv.errors.slice(0, 10), null, 1)); throw new Error('street-c ground doc invalid') }
const gq = validateColliderProxyQa(groundDoc); if (!gq.ok) { console.error(JSON.stringify(gq.errors.slice(0, 10), null, 1)); throw new Error('street-c ground QA failed') }
const groundBuf = Buffer.from(JSON.stringify(groundDoc, null, 1)); writeFileSync(join(OUT, 'colliders/street-c-ground.collider-proxy.json'), groundBuf)

// ---- verification: clear lane (|lat|<=3.4) 0 collider hits, facade covered -----------------------------
function pointInBox(c, x, y, z) { const sh = c.shape || c; const dx = x - sh.center[0], dy = y - sh.center[1], dz = z - sh.center[2]; const cy = Math.cos(sh.yawRad || 0), sy = Math.sin(sh.yawRad || 0); const lx = dx * cy - dz * sy, lz = dx * sy + dz * cy; return Math.abs(lx) <= sh.halfExtents[0] + 1e-4 && Math.abs(dy) <= sh.halfExtents[1] + 1e-4 && Math.abs(lz) <= sh.halfExtents[2] + 1e-4 }
let laneSamples = 0, laneHits = 0; const hitIds = new Set()
for (let s = allStart; s <= allEnd; s += 0.5) { const c = centerAt(s); for (const lat of [-3.4, -2.4, -1.2, 0, 1.2, 2.4, 3.4]) { const x = c.x - c.tz * lat, z = c.z + c.tx * lat; for (const h of [-0.65, -0.25, 0.15, 0.9, 1.6]) { laneSamples++; for (const col of allColliders) if (pointInBox(col, x, c.y + h, z)) { laneHits++; hitIds.add(col.id) } } } }
let facadeSamples = 0, facadeMiss = 0; const facadeMissList = []; for (const bay of bays) for (const frac of [0.25, 0.5, 0.75]) { const s = bay.s0 + (bay.s1 - bay.s0) * frac; const c = centerAt(s); const x = c.x - c.tz * bay.side * 5.68, z = c.z + c.tx * bay.side * 5.68; facadeSamples++; if (!allColliders.some((p) => pointInBox(p, x, c.y + 1.0, z))) { facadeMiss++; facadeMissList.push([bay.id, r3(s), bay.side, bay.widthM]) } }
let minLatHit = null; outer: for (let d = 3.4; d <= 6; d += 0.05) for (let s = allStart; s <= allEnd; s += 0.5) { const c = centerAt(s); for (const side of [-1, 1]) { const x = c.x - c.tz * side * d, z = c.z + c.tx * side * d; for (const h of [-0.65, -0.25, 0.15, 0.9, 1.6]) if (allColliders.some((p) => pointInBox(p, x, c.y + h, z))) { minLatHit = +d.toFixed(2); break outer } } }
console.log('laneClear', laneHits === 0, 'samples', laneSamples, 'hits', laneHits, 'facadeCoverage', (1 - facadeMiss / facadeSamples).toFixed(4), 'minLatHit', minLatHit, 'missList', JSON.stringify(facadeMissList), 'hits', [...hitIds].slice(0, 10))
if (laneHits > 0) throw new Error('street-c clear lane blocked: ' + [...hitIds].slice(0, 10).join(','))
if (facadeMiss > facadeSamples * 0.01) throw new Error('street-c facade gap: ' + facadeMiss + '/' + facadeSamples)

// ---- manifest + layout + report ------------------------------------------------------------------------
const typeCounts = {}; for (const b of bays) typeCounts[b.typeId] = (typeCounts[b.typeId] || 0) + 1
const storeys = { one: bays.filter((b) => b.storeys === 1).length, two: bays.filter((b) => b.storeys === 2).length }
const bayOut = bays.map((b) => ({ id: b.id, chunkId: b.chunkId, chunkIndex: b.chunkIndex, side: b.sideKey, sideSign: b.side, index: b.index, runId: b.runId, runBay: b.runBay, s0: b.s0, s1: b.s1, sCenter: b.sCenter, widthM: b.widthM, depthM: b.depthM, storeys: b.storeys, typeId: b.typeId, typeName: b.typeName, awning: !b.noAwning, stall: !b.noStall, chordDeviationM: b.chordDeviationM, oldS0: b.oldS0, oldS1: b.oldS1, oldSCenter: b.oldSCenter }))
const layout = { schemaVersion: 'street-c-mainline-layout-1', id: 'street-c-mainline', title: '关帝庙—红门 · 原古风商铺街（回主线，W18）', generatedAt: new Date().toISOString(), generator: 'scripts/build-street-c-mainline.mjs', range: { fromS: r3(allStart), toS: r3(allEnd), lengthM: r3(allEnd - allStart) }, coordinateNote: 'Re-loft of original M11-C1 street kit/bays onto current full-profile arc-s. Bay local +X along chord, +Z guide +lateral.', counts: { bays: bays.length, baysPerSide: bays.length / 2, storeys, typeCounts, awnings: bayOut.filter((b) => b.awning).length, stalls: bayOut.filter((b) => b.stall).length, lanternStrings: lanternStringCount, perBayLanterns: bays.length * 2, trees: treeCount }, shopTypes: SHOP_TYPES.map((t, i) => ({ index: i, ...t })), runs: [...new Set(bays.map((b) => b.runId))].map((id) => ({ id, bayCount: bays.filter((b) => b.runId === id).length })), chunks: CHUNKS.map((c) => ({ id: c.id, fromS: r3(c.fromS), toS: r3(c.toS) })), portals: mappedPortals, features: { lanternStrings, trees: treeCount }, bays: bayOut }
writeFileSync(join(OUT, 'layout.json'), JSON.stringify(layout, null, 1))
const manifest = {
  schemaVersion: 'street-c-mainline-1', id: 'street-c-mainline', title: '关帝庙—红门 · 原古风商铺街（回主线）', routeId: 'full', generatedAt: new Date().toISOString(), generator: 'scripts/build-street-c-mainline.mjs',
  range: { fromS: r3(allStart), toS: r3(allEnd), lengthM: r3(allEnd - allStart) },
  streetRange: { fromS: r3(allStart), toS: r3(allEnd), groundFromS: gFrom, groundToS: gTo, laneHalfM: 3.4, groundHalfM: 5.5, facadeLateralM: 5.5, clearLaneM: 6.8, groundWidthM: 11 },
  streaming: { lookBehindM: 30, lookAheadM: 70, chunkCount: CHUNKS.length },
  source: { originalKit: '../scripts/v3/street-kit.mjs', originalLayout: '../public/v3/street/street-layout.json', originalAtlases: '../public/v3/street/textures/', note: 'Original M11-C1 street rebuilt on current full-profile; hairpin tail cut at old s 1871.3.' },
  chunks: chunkBuilds.map((c) => ({ id: c.id, fromS: c.fromS, toS: c.toS, glb: c.glb, glbBytes: c.glbBytes, glbSha256: c.glbSha256, triangles: c.triangles, vertices: c.vertices, bounds: c.bounds, collider: c.collider, colliderBytes: c.colliderBytes, colliderSha256: c.colliderSha256, colliderProxies: c.colliderProxies, colliderKinds: c.colliderKinds })),
  groundCollider: { url: 'colliders/street-c-ground.collider-proxy.json', bytes: groundBuf.length, sha256: sha256(groundBuf), rows: rowS.length, lats: GROUND_LATS.length, latsM: GROUND_LATS, dys: gdys.map((v) => +v.toFixed(4)), fromS: gFrom, toS: gTo },
  counts: layout.counts,
  portals: mappedPortals,
  landmarkExclusion: { ...LANDMARK_CLEAR, removedBays: landmarkRemoved.map((b) => b.id), removedGuandimiao, removedHongmengong, keptBays: bays.length, keptFromS: r3(allStart), keptToS: r3(allEnd), method: 'LOD0 landmark visual envelope (|lat|<=15 m, above route y+0.2) + landmark collision boundary walls; keep only bays wholly inside the clear span' },
  verification: { laneClear: laneHits === 0, laneSamples, laneHits, facadeCoverage: +(1 - facadeMiss / facadeSamples).toFixed(4), facadeSamples, facadeMiss, minLatHit, collidersTotal: allColliders.length, colliderKinds: allColliders.reduce((m, c) => { m[c.kind] = (m[c.kind] || 0) + 1; return m }, {}), treeColliders: treeCount, groundQaOk: gq.ok, oldBaysTotal: OLD.bays.length, keptBays: bays.length, removedByLandmark: landmarkRemoved.length, cutOldS: CUT_OLD_S, mapMaxD: r2(mapMaxD) },
  vegetationExclusion: { fromS: Math.floor(allStart), toS: Math.ceil(allEnd), clearLateralM: 20, note: 'W26 streetC corridor: drop roadside vegetation inside the rebuilt shop street (W23 profile; re-bake landscape with this window)' },
  sources: ['evidence/pano-w26/w26-audit.json', 'public/data/generated/full-profile.json', 'public/v3/street/street-layout.json', 'scripts/street-c-kit.mjs (copy of v3 street-kit)'],
}
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1))
const report = { schemaVersion: 'w26-street-c-build-1', generatedAt: new Date().toISOString(), range: manifest.range, streetRange: manifest.streetRange, counts: manifest.counts, chunks: manifest.chunks, verification: manifest.verification, manifestSha256: sha256(readFileSync(join(OUT, 'manifest.json'))), layoutSha256: sha256(readFileSync(join(OUT, 'layout.json'))), mapping: { anchors, mapMaxD: r2(mapMaxD) } }
writeFileSync(join(EV, 'street-c-build.json'), JSON.stringify(report, null, 1))
console.log('WROTE street-c-mainline manifest/layout/3 chunks/colliders; range', manifest.range, 'counts', JSON.stringify(manifest.counts), 'verification', JSON.stringify(manifest.verification))