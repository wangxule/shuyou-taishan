/**
 * build-city-street.mjs — 泰安老街（岱庙—岱宗坊）city street cluster, task-113 / W4.
 *
 * Reuses the v3 红门街 street kit (scripts/city-street-kit.mjs, adapted from ../scripts/v3/street-kit.mjs)
 * and its procedural textures, retuned for the full-route corridor s298–646 (348 m, 3 chunks × 116 m).
 * Outputs under public/data/city-street/:
 *   chunks/city-street-<0..2>.glb      3 self-contained GLBs (textures embedded; shop bays, paving apron,
 *                                       lantern strings, stone lanterns, 国槐 tree pits, 石敢当)
 *   colliders/chunk-<0..2>.collider-proxy.json   solid colliders: bay bodies, stalls, awning posts,
 *                                       tree pits, stone lanterns (collider-proxy-v1, semantic solid)
 *   colliders/street-ground.collider-proxy.json   one ground ramp widened to the full 14.5 m street
 *                                       (15 lateral columns from the full-profile cross-section; the
 *                                       canonical full cell ramps only cover ±2.3 m)
 *   manifest.json / layout.json         runtime manifest (+ streetRange for W2) and full bay layout
 *   textures/*                          copied v3 street kit textures + new Tai'an sign atlas
 *   evidence/pano-polish-street/city-street-build.json  build report + checks
 *
 * Run: node scripts/build-city-street.mjs
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeGlb, readGlb } from './city-street-glb.mjs'
import {
  StreetBuilder, MATERIALS, SHOP_TYPES, addBay, addLanternString,
  addTreePit, addStoneLantern, addShigandangStone, FACADE_Z, GROUND_DY, col,
} from './city-street-kit.mjs'
import { validateColliderProxyDocument, validateColliderProxyQa } from '../src/world/colliderProxy.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = resolve(ROOT, 'public/data/city-street')
const EV = resolve(ROOT, 'evidence/pano-polish-street')
mkdirSync(join(OUT, 'chunks'), { recursive: true })
mkdirSync(join(OUT, 'colliders'), { recursive: true })
mkdirSync(EV, { recursive: true })

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const short = (buf) => sha256(buf).slice(0, 16)
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const r3 = (v) => Math.round(v * 1000) / 1000
const r2 = (v) => Math.round(v * 100) / 100
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const lerp = (a, b, t) => a + (b - a) * t

const PROFILE = readJson(join(ROOT, 'public/data/generated/full-profile.json'))
const PA = PROFILE.arrays
const NPROW = PA.s.length

// ---- street geometry contract (mirrored into manifest.streetRange) -------------------------
const S_FROM = 298
const S_TO = 646
const CHUNKS = [
  { id: 'city-street-0', fromS: 298, toS: 414, runId: 'r0', runName: '厚载门 · 香火市', theme: '岱庙北门外的香烛、煎饼、女儿茶铺，香客启程的第一段市集' },
  { id: 'city-street-1', fromS: 414, toS: 530, runId: 'r1', runName: '通天街 · 老字号', theme: '通天街老字号、客栈、朱砂记与岱宗好物，二层铺面最密的一段' },
  { id: 'city-street-2', fromS: 530, toS: 646, runId: 'r2', runName: '红门路 · 岱宗坊前', theme: '红门路香客街尾段：山货、石敢当、桃木、客栈，出街即见岱宗坊' },
]
const BAYS_PER_SIDE = 27
const GROUND_FROM = 292
const GROUND_TO = 650
const LOOK_BEHIND_M = 30
const LOOK_AHEAD_M = 90
// Clear (collider-free) lane half width. Ground ramp reaches ±7.25; colliders start at |lat| >= 4.5.
const CLEAR_LANE_HALF = 4.4
const GROUND_HALF = 7.25
const STREET_LEN = S_TO - S_FROM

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
/** Guide convention: +lateral = right of the up-slope tangent (x = px - tz*lat, z = pz + tx*lat). */
function latPoint(s, lat, yOff = 0) {
  const c = centerAt(s)
  return [c.x - c.tz * lat, c.y + yOff, c.z + c.tx * lat]
}
function yawAt(s) { const c = centerAt(s); return Math.atan2(-c.tz, c.tx) }
function hash1(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }

// Road cross-section from full-profile: lateral -> dy. Outside ±6.5 holds the edge value −0.807.
const PLATS = PROFILE.lats
const PDY = PROFILE.crossSectionDy
function crownDy(lat) {
  const a = Math.abs(lat)
  if (a >= 6.5) return PDY[PDY.length - 1]
  for (let i = 0; i < PLATS.length - 1; i++) {
    const a0 = Math.abs(PLATS[i]), a1 = Math.abs(PLATS[i + 1])
    if (a >= a0 && a <= a1) return lerp(PDY[i], PDY[i + 1], (a - a0) / (a1 - a0 || 1))
  }
  return 0.035
}

// ---- shop type sequences per run (indices into SHOP_TYPES) -------------------------------
// 0 tea 茶肆 / 1 inn 客栈 / 2 jianbing 煎饼 / 3 shanhuo 山货 / 4 xianghuo 香烛 / 5 zhusha 朱砂 / 6 shigandang 石敢当 / 7 daizong 岱宗好物
const TYPE_SEQ = [
  [4, 2, 0, 6, 3, 2, 7, 5, 0, 3, 4, 6, 2, 7, 5, 0, 4, 3, 2, 1, 6, 7, 0, 5, 4, 2, 3],
  [2, 5, 0, 7, 4, 6, 2, 3, 1, 0, 5, 7, 2, 6, 4, 3, 0, 1, 7, 5, 2, 4, 6, 3, 0, 7, 1],
  [7, 0, 2, 4, 6, 2, 1, 3, 0, 7, 2, 4, 6, 0, 3, 1, 7, 5, 2, 0, 4, 6, 3, 7, 2, 1, 0],
]

// ---- special street furniture (bay indices derived below; bays become stall/awning-free) ----
const TREE_PITS = [
  { id: 'tree-0', s: 328, side: -1, height: 5.8 },
  { id: 'tree-1', s: 366, side: 1, height: 5.5 },
  { id: 'tree-2', s: 404, side: -1, height: 6.1 },
  { id: 'tree-3', s: 444, side: 1, height: 5.6 },
  { id: 'tree-4', s: 482, side: -1, height: 6.0 },
  { id: 'tree-5', s: 520, side: 1, height: 5.7 },
  { id: 'tree-6', s: 558, side: -1, height: 5.9 },
  { id: 'tree-7', s: 596, side: 1, height: 5.6 },
  { id: 'tree-8', s: 630, side: -1, height: 5.8 },
]
const STONE_LANTERNS = [
  { id: 'lamp-0', s: 312, side: 1 },
  { id: 'lamp-1', s: 344, side: -1 },
  { id: 'lamp-2', s: 382, side: 1 },
  { id: 'lamp-3', s: 420, side: -1 },
  { id: 'lamp-4', s: 458, side: 1 },
  { id: 'lamp-5', s: 496, side: -1 },
  { id: 'lamp-6', s: 534, side: 1 },
  { id: 'lamp-7', s: 572, side: -1 },
  { id: 'lamp-8', s: 610, side: 1 },
  { id: 'lamp-9', s: 640, side: -1 },
]
const SHIGANDANG = [
  { id: 'shigandang-0', s: 300.5, side: -1 },
  { id: 'shigandang-1', s: 301.0, side: 1 },
]

// ---- bays -------------------------------------------------------------------------------
const bays = []
for (let ci = 0; ci < CHUNKS.length; ci++) {
  const ch = CHUNKS[ci]
  const W = (ch.toS - ch.fromS) / BAYS_PER_SIDE
  for (const side of [-1, 1]) {
    for (let i = 0; i < BAYS_PER_SIDE; i++) {
      const s0 = ch.fromS + i * W, s1 = s0 + W, sMid = (s0 + s1) / 2
      const p0 = centerAt(s0), p1 = centerAt(s1)
      const dx = p1.x - p0.x, dz = p1.z - p0.z, chord = Math.hypot(dx, dz)
      const yaw = Math.atan2(-dz, dx)
      const center = [(p0.x + p1.x) / 2, (p0.z + p1.z) / 2]
      const groundY = centerAt(sMid).y + GROUND_DY
      const sideOff = side > 0 ? 5 : 0
      const typeIndex = TYPE_SEQ[ci][(i + sideOff) % BAYS_PER_SIDE]
      const T = SHOP_TYPES[typeIndex]
      const seed = (Math.imul(i + 1, 2654435761) ^ Math.imul(side + 2, 40503) ^ Math.imul(ci + 5, 69069)) >>> 0
      const rndDepth = hash1(seed % 100003)
      const depth = Math.round((T.storeys === 2 ? 7.6 + rndDepth * 2.4 : 6.4 + rndDepth * 2.0) * 20) / 20
      let dev = 0
      for (let ss = s0; ss <= s1 + 1e-6; ss += 0.25) {
        const pp = centerAt(Math.min(ss, s1))
        const dd = Math.abs((pp.x - p0.x) * dz - (pp.z - p0.z) * dx) / chord
        if (dd > dev) dev = dd
      }
      const id = (side < 0 ? 'L' : 'R') + '-' + ci + '-' + String(i).padStart(2, '0')
      bays.push({
        id, chunkIndex: ci, chunkId: ch.id, side, sideKey: side < 0 ? 'L' : 'R', index: bays.length, runIndex: ci, runBay: i,
        s0: r3(s0), s1: r3(s1), sCenter: r3(sMid), moduleS: r3(W), widthM: r3(chord), width: r3(chord), center,
        groundY, yaw, typeIndex, typeId: T.id, typeName: T.name, storeys: T.storeys, depthM: depth, depth, seed,
        chordDeviationM: r3(dev), noStall: false, noAwning: false, feature: null,
      })
    }
  }
}

function bayAt(ci, side, s) {
  const ch = CHUNKS[ci]
  const W = (ch.toS - ch.fromS) / BAYS_PER_SIDE
  const i = clamp(Math.floor((s - ch.fromS) / W), 0, BAYS_PER_SIDE - 1)
  const bay = bays.find((b) => b.chunkIndex === ci && b.side === side && b.runBay === i)
  if (!bay) throw new Error('bay not found for feature at s=' + s + ' side=' + side)
  return bay
}
function chunkIndexForS(s) {
  for (let i = 0; i < CHUNKS.length; i++) if (s >= CHUNKS[i].fromS && s <= CHUNKS[i].toS) return i
  throw new Error('s outside street: ' + s)
}
for (const t of TREE_PITS) {
  t.chunkIndex = chunkIndexForS(t.s); t.lat = r3(t.side * 5.25); t.lateral = t.lat
  const bay = bayAt(t.chunkIndex, t.side, t.s)
  bay.noStall = true; bay.noAwning = true; bay.feature = 'treePit'
  t.bayId = bay.id
}
for (const t of STONE_LANTERNS) {
  t.chunkIndex = chunkIndexForS(t.s); t.lat = r3(t.side * 6.15); t.lateral = t.lat
  const bay = bayAt(t.chunkIndex, t.side, t.s)
  bay.noStall = true; bay.noAwning = true; bay.feature = 'stoneLantern'
  t.bayId = bay.id
}
for (const t of SHIGANDANG) {
  t.chunkIndex = chunkIndexForS(t.s); t.lat = r3(t.side * 5.95); t.lateral = t.lat
  const bay = bayAt(t.chunkIndex, t.side, t.s)
  bay.noStall = true; bay.noAwning = true; bay.feature = 'shigandang'
  t.bayId = bay.id
}

// ---- textures ---------------------------------------------------------------------------
const TEXDIR = join(OUT, 'textures')
const TEX_ORDER = ['paving.png', 'wood.png', 'plaster.png', 'rooftile.png', 'signs-atlas.png', 'window.png']
const textures = {}
for (const name of TEX_ORDER) {
  const p = join(TEXDIR, name)
  if (!existsSync(p)) throw new Error('missing texture: ' + p + ' (run node scripts/city-street-sign-atlas.mjs)')
  textures[name] = readFileSync(p)
}

// ---- GLB assembly (adapted from scripts/v3/build-street.mjs) ------------------------------
function buildGlb(builder, nodeName, meta) {
  const bufferViews = [], accessors = [], images = [], texs = [], materials = [], primitives = []
  const parts = []; let byteLen = 0
  const align4 = () => { const p = (4 - (byteLen % 4)) % 4; if (p) { parts.push(Buffer.alloc(p)); byteLen += p } }
  const pushBuf = (buf, target) => {
    align4()
    const off = byteLen
    parts.push(buf); byteLen += buf.length
    const bv = { buffer: 0, byteOffset: off, byteLength: buf.length }
    if (target) bv.target = target
    bufferViews.push(bv)
    return bufferViews.length - 1
  }
  const texIndex = new Map()
  function addTexture(name) {
    if (texIndex.has(name)) return texIndex.get(name)
    const buf = textures[name]
    if (!buf) throw new Error('missing texture: ' + name)
    const bv = pushBuf(buf)
    images.push({ mimeType: 'image/png', bufferView: bv, name })
    texs.push({ sampler: 0, source: images.length - 1, name })
    texIndex.set(name, texs.length - 1)
    return texs.length - 1
  }
  for (const m of MATERIALS) {
    const mat = { name: m.name, doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: m.metalness || 0, roughnessFactor: m.roughness } }
    if (m.texture) mat.pbrMetallicRoughness.baseColorTexture = { index: addTexture(m.texture) }
    if (m.emissiveFactor) {
      mat.emissiveFactor = m.emissiveFactor
      if (m.emissiveTexture) mat.emissiveTexture = { index: addTexture(m.emissiveTexture) }
    }
    materials.push(mat)
  }
  const matIdx = new Map(MATERIALS.map((m, i) => [m.key, i]))
  let totalVerts = 0, totalTris = 0
  const bboxMin = [Infinity, Infinity, Infinity], bboxMax = [-Infinity, -Infinity, -Infinity]
  for (const [key, b] of builder.buckets) {
    const nv = b.pos.length / 3
    if (!nv) continue
    totalVerts += nv; totalTris += b.idx.length / 3
    for (let i = 0; i < b.pos.length; i += 3) for (let k = 0; k < 3; k++) {
      if (b.pos[i + k] < bboxMin[k]) bboxMin[k] = b.pos[i + k]
      if (b.pos[i + k] > bboxMax[k]) bboxMax[k] = b.pos[i + k]
    }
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
    asset: { version: '2.0', generator: 'shuyou-taishan taian city-street builder (task-113)', extras: meta },
    scene: 0,
    scenes: [{ name: nodeName, nodes: [0] }],
    nodes: [{ name: nodeName, mesh: 0 }],
    meshes: [{ name: nodeName + '_mesh', primitives }],
    materials, textures: texs, images,
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    accessors, bufferViews, buffers: [{ byteLength: byteLen }],
  }
  const bin = Buffer.concat(parts, byteLen)
  return { json, bin, stats: { verts: totalVerts, tris: totalTris, materials: materials.length, textures: texs.length, bounds: { min: bboxMin.map(r3), max: bboxMax.map(r3) }, buckets: Object.fromEntries(primitives.map((p) => [p.extras.bucket, p.extras.tris])) } }
}

// ---- paving apron (replaces the crown edge strip 5.4 → 7.25 m with a paving stone verge) --
function addApron(b, s0, s1) {
  b.setFrame({ x: 0, y: 0, z: 0, yaw: 0 })
  const lats = [5.4, 5.5, 6.5, 7.25]
  const rows = []
  for (let s = s0; s < s1 - 1e-6; s += 1) rows.push(s)
  rows.push(s1)
  const pt = (s, lat) => latPoint(s, lat, crownDy(lat) + 0.012)
  for (let i = 0; i < rows.length - 1; i++) {
    const sa = rows[i], sb = rows[i + 1]
    for (let j = 0; j < lats.length - 1; j++) {
      const la = lats[j], lb = lats[j + 1]
      const a = pt(sa, la), d = pt(sa, lb), c = pt(sb, lb), bb = pt(sb, la)
      b.quad([a, d, c, bb], [[sa / 1.7, la / 1.5], [sa / 1.7, lb / 1.5], [sb / 1.7, lb / 1.5], [sb / 1.7, la / 1.5]], [0.97, 0.96, 0.93], 'paving')
    }
  }
  return rows.length
}

// ---- build each chunk -------------------------------------------------------------------
const chunkBuilds = []
const allColliders = []
let lanternStringCount = 0
const lanternStringS = []
const topLevelChecks = {}

for (let ci = 0; ci < CHUNKS.length; ci++) {
  const ch = CHUNKS[ci]
  const cbays = bays.filter((b) => b.chunkIndex === ci)
  const b = new StreetBuilder()
  const eaveAbs = new Map()
  for (const bay of cbays) {
    const st = addBay(b, bay)
    eaveAbs.set(bay.id, bay.groundY + st.eaveY)
  }
  const apronRows = addApron(b, ch.fromS, ch.toS)

  // lantern strings across the lane: choose s where at least one side is a 2-storey eave (rel >= 4.5 m).
  for (let s = ch.fromS + 7; s <= ch.toS - 7; s += 9) {
    const l = cbays.find((x) => x.side < 0 && x.s0 <= s && s <= x.s1)
    const rr = cbays.find((x) => x.side > 0 && x.s0 <= s && s <= x.s1)
    if (!l || !rr) continue
    const cy = centerAt(s).y
    const relL = eaveAbs.get(l.id) - cy, relR = eaveAbs.get(rr.id) - cy
    if (Math.max(relL, relR) < 4.5) continue
    if (lanternStringS.length && ci === lanternStringS[lanternStringS.length - 1].chunk && s - lanternStringS[lanternStringS.length - 1].s < 15) continue
    addLanternString(b, centerAt, s, relL, relR)
    lanternStringS.push({ chunk: ci, s: r3(s), relL: r3(relL), relR: r3(relR) })
    lanternStringCount++
  }

  // 国槐 tree pits
  for (const t of TREE_PITS) {
    if (t.chunkIndex !== ci) continue
    const c = centerAt(t.s), yaw = yawAt(t.s)
    const x = c.x - c.tz * t.lat, z = c.z + c.tx * t.lat, y = c.y + GROUND_DY
    b.setFrame({ x, y, z, yaw })
    addTreePit(b, { x, y: y + 0.012, z, yaw, seed: 7000 + Number(t.id.split('-')[1]), height: t.height })
    b.setFrame({ x, y, z, yaw })
    b.collider('planter', t.id, t.side, 0, 0.3, 0, 1.55, 0.6, 1.55, { feature: 'treePit' })
  }
  // 石灯
  for (const t of STONE_LANTERNS) {
    if (t.chunkIndex !== ci) continue
    const c = centerAt(t.s), yaw = yawAt(t.s)
    const x = c.x - c.tz * t.lat, z = c.z + c.tx * t.lat, y = c.y + GROUND_DY
    addStoneLantern(b, x, y + 0.012, z, yaw, Number(t.id.split('-')[1]) + 1)
    b.setFrame({ x, y, z, yaw })
    b.collider('lamp', t.id, t.side, 0, 0.92, 0, 0.54, 1.84, 0.54, { feature: 'stoneLantern' })
  }
  // 泰山石敢当 at the street mouth
  for (const t of SHIGANDANG) {
    if (t.chunkIndex !== ci) continue
    const c = centerAt(t.s), yaw = yawAt(t.s)
    const x = c.x - c.tz * t.lat, z = c.z + c.tx * t.lat, y = c.y + GROUND_DY
    addShigandangStone(b, x, y + 0.012, z, yaw)
    b.setFrame({ x, y, z, yaw })
    b.collider('stele', t.id, t.side, 0, 0.5, 0, 0.64, 1.0, 0.46, { feature: 'shigandang' })
  }

  // ---- colliders: drop the tiny visual step boxes (not walk blockers; avoids step snagging) ----
  const cols = b.colliders.filter((c) => c.kind !== 'step')
  const ids = new Set()
  for (const c of cols) { if (ids.has(c.id)) throw new Error('duplicate collider id: ' + c.id); ids.add(c.id) }
  const proxies = cols.map((c) => ({
    id: c.id,
    kind: c.kind,
    semantic: 'solid',
    layer: 0x0002,
    mask: 0x0f00,
    shape: { type: 'box', center: [+c.center[0].toFixed(3), +c.center[1].toFixed(3), +c.center[2].toFixed(3)], halfExtents: [+c.halfExtents[0].toFixed(3), +c.halfExtents[1].toFixed(3), +c.halfExtents[2].toFixed(3)], yawRad: +c.yawRad.toFixed(6) },
    sourceRef: { sourceId: 'city-street-design-2026', confidence: 'designed', license: 'projective-original-design' },
  }))
  const colliderDoc = {
    schemaVersion: 'collider-proxy-v1',
    cellId: ch.id,
    routeId: 'full',
    s: [ch.fromS, ch.toS],
    units: 'm',
    overlapM: 1.2,
    generator: 'scripts/build-city-street.mjs',
    notes: ['Tai-an city street solid colliders (bay envelopes, stalls, awning posts, tree pits, stone lanterns, steles).', 'Visual steps are not colliders. Ground ramp is in colliders/street-ground.collider-proxy.json.'],
    portals: [],
    proxies,
  }
  const cv = validateColliderProxyDocument(colliderDoc, { sources: [{ id: 'city-street-design-2026', confidence: 'designed', license: 'projective-original-design' }] })
  if (!cv.ok) { console.error(JSON.stringify(cv.errors.slice(0, 30), null, 1)); throw new Error('chunk collider doc invalid: ' + ch.id) }

  // ---- GLB ----
  const nodeName = 'TaianCityStreet_' + ch.id
  const g = buildGlb(b, nodeName, { kind: 'taian-city-street', chunkId: ch.id, s0: ch.fromS, s1: ch.toS, runName: ch.runName, generator: 'scripts/build-city-street.mjs' })
  const glbRel = 'chunks/' + ch.id + '.glb'
  const glbPath = join(OUT, glbRel)
  const glbBytes = writeGlb(glbPath, g.json, g.bin)
  const rb = readGlb(glbPath)
  const rbTris = rb.json.meshes[0].primitives.reduce((n, p) => n + rb.json.accessors[p.indices].count / 3, 0)
  if (rbTris !== g.stats.tris) throw new Error('GLB readback tri mismatch ' + ch.id + ': ' + rbTris + ' vs ' + g.stats.tris)
  for (const p of rb.json.meshes[0].primitives) {
    const acc = rb.json.accessors[p.attributes.POSITION]
    if (!acc.min || !acc.max) throw new Error('GLB accessor missing bounds')
  }
  const colRel = 'colliders/chunk-' + ci + '.collider-proxy.json'
  const colBuf = Buffer.from(JSON.stringify(colliderDoc, null, 1))
  writeFileSync(join(OUT, colRel), colBuf)
  allColliders.push(...cols)
  chunkBuilds.push({
    id: ch.id, fromS: ch.fromS, toS: ch.toS, glb: glbRel, glbBytes, glbSha256: sha256(readFileSync(glbPath)), triangles: g.stats.tris, vertices: g.stats.verts,
    bounds: g.stats.bounds, buckets: g.stats.buckets,
    collider: colRel, colliderBytes: colBuf.length, colliderSha256: sha256(colBuf), colliderProxies: proxies.length,
    colliderKinds: cols.reduce((m, c) => { m[c.kind] = (m[c.kind] || 0) + 1; return m }, {}),
    apronRows, bayCount: cbays.length,
  })
  console.log('built ' + ch.id + ': ' + g.stats.tris + ' tris, ' + g.stats.verts + ' verts, ' + glbBytes + ' bytes, ' + proxies.length + ' box colliders')
}

// ---- ground ramp (widen the walkable street to ±7.25 m) -----------------------------------
const GROUND_LATS = [-7.25, -6.5, -5.5, -4.5, -3.2, -2.3, -1.6, 0, 1.6, 2.3, 3.2, 4.5, 5.5, 6.5, 7.25]
function profileCrownAtLat(lat) {
  const a = Math.abs(lat)
  if (a >= 6.5) return PDY[PDY.length - 1]
  for (let i = 0; i < PLATS.length - 1; i++) {
    const a0 = Math.abs(PLATS[i]), a1 = Math.abs(PLATS[i + 1])
    if (a >= a0 && a <= a1) return lerp(PDY[i], PDY[i + 1], (a - a0) / (a1 - a0 || 1))
  }
  return 0.035
}
const groundDys = GROUND_LATS.map(profileCrownAtLat)
const growRows = { s: [], x: [], y: [], z: [], tx: [], tz: [] }
for (let s = GROUND_FROM; s <= GROUND_TO; s += 1) {
  const c = centerAt(s)
  growRows.s.push(r3(s)); growRows.x.push(r3(c.x)); growRows.y.push(r3(c.y)); growRows.z.push(r3(c.z)); growRows.tx.push(+c.tx.toFixed(6)); growRows.tz.push(+c.tz.toFixed(6))
}
const groundDoc = {
  schemaVersion: 'collider-proxy-v1',
  cellId: 'city-street-ground',
  routeId: 'full',
  s: [GROUND_FROM, GROUND_TO],
  units: 'm',
  overlapM: 1.2,
  generator: 'scripts/build-city-street.mjs',
  notes: ['Wide street ground ramp (s292–650, 15 lateral columns ±7.25 m) matching the full-profile cross-section so the whole street is walkable; full route cell ramps only cover ±2.3 m.'],
  portals: [],
  proxies: [{
    id: 'city-street:ground-ramp',
    kind: 'city-street-ground',
    semantic: 'ground',
    layer: 0x0001,
    mask: 0x0f00,
    shape: { type: 'ramp', rows: growRows, lats: GROUND_LATS, dys: groundDys.map((v) => +v.toFixed(3)) },
    sourceRef: { sourceId: 'full-profile-arc-length-1', confidence: 'designed', license: 'project-original' },
  }],
}
const gv = validateColliderProxyDocument(groundDoc)
if (!gv.ok) { console.error(JSON.stringify(gv.errors.slice(0, 20), null, 1)); throw new Error('ground collider doc invalid') }
const gq = validateColliderProxyQa(groundDoc)
if (!gq.ok) { console.error(JSON.stringify(gq.errors.slice(0, 20), null, 1)); throw new Error('ground collider QA failed') }
const groundBuf = Buffer.from(JSON.stringify(groundDoc, null, 1))
writeFileSync(join(OUT, 'colliders/street-ground.collider-proxy.json'), groundBuf)
console.log('ground ramp: ' + growRows.s.length + ' rows x ' + GROUND_LATS.length + ' lats, ' + groundBuf.length + ' bytes')

// ---- verification: lane clearance + facade coverage + collider-envelope sanity ------------
function pointInBox(c, x, y, z) {
  const dx = x - c.center[0], dy = y - c.center[1], dz = z - c.center[2]
  const cosY = Math.cos(c.yawRad), sinY = Math.sin(c.yawRad)
  const lx = dx * cosY - dz * sinY, lz = dx * sinY + dz * cosY
  return Math.abs(lx) <= c.halfExtents[0] + 1e-4 && Math.abs(dy) <= c.halfExtents[1] + 1e-4 && Math.abs(lz) <= c.halfExtents[2] + 1e-4
}
let laneSamples = 0, laneHits = 0; const hitIds = new Set()
for (let s = S_FROM; s <= S_TO + 1e-6; s += 0.5) {
  const c = centerAt(s)
  for (const lat of [-CLEAR_LANE_HALF, -3.1, -1.6, 0, 1.6, 3.1, CLEAR_LANE_HALF]) {
    const x = c.x - c.tz * lat, z = c.z + c.tx * lat
    for (const h of [-0.65, -0.25, 0.15, 0.9, 1.6]) {
      laneSamples++
      for (const col of allColliders) if (pointInBox(col, x, c.y + h, z)) { laneHits++; hitIds.add(col.id) }
    }
  }
}
let facadeSamples = 0, facadeMiss = 0; const facadeMissList = []
for (const bay of bays) for (const frac of [0.25, 0.5, 0.75]) {
  const s = bay.s0 + (bay.s1 - bay.s0) * frac
  const c = centerAt(s)
  const x = c.x - c.tz * bay.side * 7.45, z = c.z + c.tx * bay.side * 7.45
  facadeSamples++
  if (!allColliders.some((col) => pointInBox(col, x, c.y + 1.0, z))) { facadeMiss++; facadeMissList.push([r3(s), bay.side]) }
}
// continuous seam coverage (corners of rotated bay boxes leave tiny <0.5 m slivers at bay joints;
// capsule radius 0.35 m cannot pass them — reported for transparency, not a hard gate)
let seamSamples = 0, seamMiss = 0
for (let s = S_FROM + 0.25; s < S_TO; s += 0.5) {
  const c = centerAt(s)
  for (const side of [-1, 1]) {
    seamSamples++
    const x = c.x - c.tz * side * 7.45, z = c.z + c.tx * side * 7.45
    if (!allColliders.some((col) => pointInBox(col, x, c.y + 1.0, z))) seamMiss++
  }
}
const facadeSeamCoverage = +(1 - seamMiss / seamSamples).toFixed(4)
// empirical nearest collider to the centreline (clearance measurement)
let minLatHit = null
outer: for (let d = 4.4; d <= 7.0; d += 0.05) {
  for (let s = S_FROM; s <= S_TO; s += 0.5) {
    const c = centerAt(s)
    for (const side of [-1, 1]) {
      const x = c.x - c.tz * side * d, z = c.z + c.tx * side * d
      for (const h of [-0.65, -0.25, 0.15, 0.9, 1.6]) {
        if (allColliders.some((col) => pointInBox(col, x, c.y + h, z))) { minLatHit = +d.toFixed(2); break outer }
      }
    }
  }
}
const laneClear = laneHits === 0
if (!laneClear) throw new Error('clear lane blocked: ' + laneHits + ' hits: ' + [...hitIds].slice(0, 20).join(','))
if (facadeMiss > 0) { console.log('facade misses', JSON.stringify(facadeMissList.slice(0, 60))); throw new Error('facade coverage gap: ' + facadeMiss + '/' + facadeSamples) }
const minLaneClearanceM = minLatHit == null ? null : +(minLatHit - CLEAR_LANE_HALF).toFixed(2)
const minColliderLatM = minLatHit
console.log('laneClear=' + laneClear + ' samples=' + laneSamples + ' laneHits=' + laneHits + ' facadeCoverage=' + (1 - facadeMiss / facadeSamples) + ' minLatHit=' + minLatHit)

// ---- layout + manifest ------------------------------------------------------------------
const typeCounts = {}
for (const b of bays) typeCounts[b.typeId] = (typeCounts[b.typeId] || 0) + 1
const storeys = { one: bays.filter((b) => b.storeys === 1).length, two: bays.filter((b) => b.storeys === 2).length }
const bayOut = bays.map((b) => ({
  id: b.id, chunkId: b.chunkId, chunkIndex: b.chunkIndex, side: b.sideKey, sideSign: b.side, index: b.index, runId: CHUNKS[b.chunkIndex].runId, runBay: b.runBay,
  s0: b.s0, s1: b.s1, sCenter: b.sCenter, widthM: b.widthM, depthM: b.depthM, storeys: b.storeys, typeId: b.typeId, typeName: b.typeName,
  sign: SHOP_TYPES[b.typeIndex].sign, banner: SHOP_TYPES[b.typeIndex].banner, awning: !b.noAwning && SHOP_TYPES[b.typeIndex].awning, stall: !b.noStall && SHOP_TYPES[b.typeIndex].stall,
  feature: b.feature, noStall: b.noStall, noAwning: b.noAwning, chordDeviationM: b.chordDeviationM,
}))
const layout = {
  schemaVersion: 'taian-city-street-layout-1',
  id: 'taian-city-street',
  title: '岱庙—岱宗坊 · 泰安老街（红门路香客街）',
  generatedAt: new Date().toISOString(),
  generator: 'scripts/build-city-street.mjs',
  range: { fromS: S_FROM, toS: S_TO, lengthM: STREET_LEN, chunkLengthM: STREET_LEN / CHUNKS.length },
  streetRange: { fromS: S_FROM, toS: S_TO, groundFromS: GROUND_FROM, groundToS: GROUND_TO, laneHalfM: CLEAR_LANE_HALF, groundHalfM: GROUND_HALF, facadeLateralM: FACADE_Z },
  coordinateNote: 'World x=east, y=elevation, z=south; guide lateral + = right of up-slope tangent (x = px - tz*lat, z = pz + tx*lat). Bay local +X along chord, +Z right-hand side (guide +lateral); yawRad = atan2(-tz, tx).',
  elevation: { fromY: r2(centerAt(S_FROM).y), toY: r2(centerAt(S_TO).y), riseM: r2(centerAt(S_TO).y - centerAt(S_FROM).y), avgGradePct: +((centerAt(S_TO).y - centerAt(S_FROM).y) / STREET_LEN * 100).toFixed(2), groundDy: GROUND_DY },
  runs: CHUNKS.map((ch, i) => ({ id: ch.runId, chunkId: ch.id, name: ch.runName, theme: ch.theme, s0: ch.fromS, s1: ch.toS, bayCountPerSide: BAYS_PER_SIDE, bayFaceCount: bays.filter((b) => b.chunkIndex === i).length })),
  chunks: chunkBuilds.map((c) => ({ id: c.id, fromS: c.fromS, toS: c.toS })),
  counts: { bays: bays.length, baysPerSide: bays.length / 2, storeys, typeCounts, awnings: bayOut.filter((b) => b.awning).length, stalls: bayOut.filter((b) => b.stall).length, treePits: TREE_PITS.length, stoneLanterns: STONE_LANTERNS.length, shigandangStones: SHIGANDANG.length, lanternStrings: lanternStringCount, perBayLanterns: bays.length * 2 },
  shopTypes: SHOP_TYPES.map((t, i) => ({ index: i, ...t, signLabel: ['通天街老字号','泰山煎饼','泰山女儿茶','东岳香烛','岱宗客栈','朱砂记','泰山石敢当','岱宗好物'][t.sign], bannerLabel: ['女儿茶','煎饼','香烛','客栈','山货','平安符','桃木','老味道'][t.banner - 8] })),
  features: { treePits: TREE_PITS, stoneLanterns: STONE_LANTERNS, shigandang: SHIGANDANG, lanternStrings: lanternStringS },
  bays: bayOut,
  cameras: [
    { id: 'entry-array', s: 302, lateral: 0, yaw: 'forward', note: '街口：石敢当 + 香火市 + 灯笼串' },
    { id: 'mid-street', s: 430, lateral: 0, yaw: 'forward', note: '通天街老字号段：二层铺面' },
    { id: 'shopfront-tea', s: 366, lateral: -1.5, yaw: 'right', note: '近看茶肆招牌/竖幌/窗格' },
    { id: 'tree-pit', s: 402, lateral: 0.5, yaw: 'forward', note: '国槐树池与石灯' },
    { id: 'tail-arch', s: 632, lateral: 0, yaw: 'forward', note: '街尾望向岱宗坊' },
  ],
}
writeFileSync(join(OUT, 'layout.json'), JSON.stringify(layout, null, 1))

const research = readJson(join(EV, 'research-sources.json'))
const manifest = {
  schemaVersion: 'taian-city-street-1',
  id: 'taian-city-street',
  title: '岱庙—岱宗坊 · 泰安老街（红门路香客街）',
  generatedAt: new Date().toISOString(),
  generator: 'scripts/build-city-street.mjs',
  routeId: 'full',
  range: { fromS: S_FROM, toS: S_TO, lengthM: STREET_LEN },
  streetRange: { fromS: S_FROM, toS: S_TO, groundFromS: GROUND_FROM, groundToS: GROUND_TO, laneHalfM: CLEAR_LANE_HALF, groundHalfM: GROUND_HALF, facadeLateralM: FACADE_Z, clearLaneM: +(CLEAR_LANE_HALF * 2).toFixed(1), groundWidthM: +(GROUND_HALF * 2).toFixed(1) },
  streaming: { lookBehindM: LOOK_BEHIND_M, lookAheadM: LOOK_AHEAD_M, chunkCount: CHUNKS.length },
  chunks: chunkBuilds.map((c) => ({ id: c.id, fromS: c.fromS, toS: c.toS, glb: c.glb, glbBytes: c.glbBytes, glbSha256: c.glbSha256, triangles: c.triangles, vertices: c.vertices, bounds: c.bounds, buckets: c.buckets, collider: c.collider, colliderBytes: c.colliderBytes, colliderSha256: c.colliderSha256, colliderProxies: c.colliderProxies, colliderKinds: c.colliderKinds })),
  groundCollider: { url: 'colliders/street-ground.collider-proxy.json', bytes: groundBuf.length, sha256: sha256(groundBuf), rows: growRows.s.length, lats: GROUND_LATS.length, latsM: GROUND_LATS, dys: groundDys.map((v) => +v.toFixed(3)), fromS: GROUND_FROM, toS: GROUND_TO },
  counts: layout.counts,
  shopTypes: layout.shopTypes.map((t) => ({ index: t.index, id: t.id, name: t.name, storeys: t.storeys, signLabel: t.signLabel, bannerLabel: t.bannerLabel })),
  signAtlas: { file: 'textures/signs-atlas.png', sha256: sha256(textures['signs-atlas.png']), horizontal: ['通天街老字号','泰山煎饼','泰山女儿茶','东岳香烛','岱宗客栈','朱砂记','泰山石敢当','岱宗好物'], vertical: ['女儿茶','煎饼','香烛','客栈','山货','平安符','桃木','老味道'] },
  textures: TEX_ORDER.map((name) => ({ name, bytes: textures[name].length, sha256: sha256(textures[name]) })),
  verification: { laneClear, laneSamples, laneHits, facadeCoverage: +(1 - facadeMiss / facadeSamples).toFixed(4), facadeSamples, facadeMiss, facadeSeamCoverage, seamSamples, seamMiss, minLaneClearanceM, minColliderLatM, collidersTotal: allColliders.length, groundQaOk: gq.ok },
  vegetationExclusion: { fromS: S_FROM, toS: S_TO, clearLateralM: 24, note: 'build-landscape.mjs drops roadside vegetation inside |lateral|<24 m for s298–646 so shops replace grass/trees' },
  research: { file: 'evidence/pano-polish-street/research-sources.json', sources: research.sources.map((s) => ({ id: s.id, title: s.title, url: s.url })) },
  sources: ['evidence/pano-polish-street/research-sources.json', 'public/data/generated/full-profile.json', 'shuyou-taishan/scripts/v3/street-kit.mjs (adapted)'],
}
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1))

const report = {
  schemaVersion: 'pano-polish-street-build-1',
  generatedAt: new Date().toISOString(),
  generator: 'scripts/build-city-street.mjs',
  range: manifest.range, streetRange: manifest.streetRange, counts: manifest.counts,
  chunks: manifest.chunks, groundCollider: { ...manifest.groundCollider, dys: undefined },
  verification: manifest.verification,
  manifestSha256: sha256(readFileSync(join(OUT, 'manifest.json'))),
  layoutSha256: sha256(readFileSync(join(OUT, 'layout.json'))),
  checks: [
    'GLB readback triangle counts equal builder counts for 3/3 chunks',
    'collider-proxy-v1 document validation ok (3 chunk docs + ground ramp); ground ramp QA ok',
    'clear lane |lat| <= 4.4 m sampled at 7 lats x 5 heights (0.15 m below centerline up to 1.6 m above) x 0.5 m: 0 collider hits',
    'facade coverage at |lat|=7.45 m y=+1.0 m: 100% at 3 sample fractions per bay; continuous seam coverage reported separately',
    'ground ramp s292–650 x 15 lats ±7.25 m matches full-profile cross-section (dys from crossSectionDy)',
  ],
}
writeFileSync(join(EV, 'city-street-build.json'), JSON.stringify(report, null, 1))
console.log('WROTE manifest.json, layout.json, 3 chunk GLBs, 3 chunk collider docs, ground ramp, build report')
console.log('counts', JSON.stringify(manifest.counts))
console.log('verification', JSON.stringify(manifest.verification))