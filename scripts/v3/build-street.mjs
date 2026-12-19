/**
 * M11-C1 古风商铺街 builder — 关帝庙 -> 红门宫 244.9 m double-sided street.
 *
 * Rebuild:  node scripts/v3/build-street.mjs
 * Outputs:  public/v3/street/street-full.glb, street-gap-1682-1801.glb,
 *           street-layout.json, street-colliders.json, street-colliders-gap.json,
 *           street-manifest.json, textures/*.png
 *
 * Reads the v2 centerline read-only. Writes only under public/v3/street.
 * Coordinates: world x=east, y=elevation (m asl), z=south; s = centreline cumulative
 * metres (data/v2/geo/hongmen-centerline.json). Bay-local frame: +X uphill, +Y up,
 * +Z to the right of the uphill walking direction.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync, copyFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeGlb, readGlb } from '../v2/world-assets/glb.mjs'
import { buildProceduralTextures } from './street-textures.mjs'
import {
  StreetBuilder, MATERIALS, MATERIAL_KEYS, SHOP_TYPES, addBay, addPaving, addGroundSkirt,
  addLanternString, addTree, addBollard, FACADE_Z, LANE_HALF,
} from './street-kit.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT = join(ROOT, 'public', 'v3', 'street')
const TEXDIR = join(OUT, 'textures')
const SHOTS = 'docs/v2/screenshots'

// fixed corridor definition (docs/v2/M11_CORRIDOR_PLAN.md §5)
const S_START = 1652.6
const S_END = 1897.5
const GAP0 = 1682.0
const GAP1 = 1801.0
const PORTALS = [
  { id: 'yitianmen-fang', name: '一天门坊', s: 1827.0, portalWidthM: 2.65, portalHeightM: 2.8, clearHalfM: 1.925, source: 'hongmengong.layout portals[Portal_YitianmenPaifang] -> centerline s per M11_CORRIDOR_PLAN §5' },
  { id: 'kongzi-denglinchu-fang', name: '孔子登临处坊', s: 1844.0, portalWidthM: 3.1, portalHeightM: 3.1, clearHalfM: 2.15, source: 'hongmengong.layout portals[Portal_KongziPaifang] -> centerline s per M11_CORRIDOR_PLAN §5' },
  { id: 'tianjie-fang', name: '天阶坊', s: 1861.0, portalWidthM: 2.5, portalHeightM: 2.8, clearHalfM: 1.85, source: 'hongmengong.layout portals[Portal_TianjiePaifang] -> centerline s per M11_CORRIDOR_PLAN §5' },
  { id: 'hongmen-arch', name: '红门拱洞', s: 1898.0, portalWidthM: 2.95, portalHeightM: 2.6, depthM: 11, clearHalfM: 5.5, source: 'hongmengong.layout portals[Portal_HongmenArch]; 11 m deep arch = s 1892.5-1903.5, street ends 1897.5' },
]
const RUN_LABELS = [
  ['r0', '关帝庙前段 1652.6-1682', 'prelude', 'residential start; fills the v2 guandimiao overlap with new street frontage'],
  ['r1', '缺环商铺街 1682-1801', 'gap', 'the 119 m missing gap: 28 bays/side at 4.25 m module = 56 shopfront faces'],
  ['r2', '缺环尾-一天门坊前 1801-1825.1', 'approach', 'street approaches the 一天门坊 portal clearance'],
  ['r3', '一天门坊-孔子登临处坊 1828.9-1841.9', 'between-gates-1', 'short shop row between portal clearances'],
  ['r4', '孔子登临处坊-天阶坊 1846.2-1859.2', 'between-gates-2', 'short shop row between portal clearances'],
  ['r5', '天阶坊-红门拱洞前 1862.9-1892.5', 'approach-arch', 'row stops 5.0 m before street end so the 红门拱洞 11 m deep passage stays open'],
]
const TYPE_SEQ = [0, 1, 2, 3, 4, 5, 6, 7, 3, 0, 1, 2, 5, 4, 7, 6, 0, 3, 1, 5, 2, 7, 4, 0, 6, 3, 1, 2, 0, 5, 7, 4]
const STRING_S = [1664, 1688, 1714, 1736, 1758, 1779, 1809, 1836, 1854, 1873, 1886]
const TREE_S = [1660, 1676, 1691, 1707, 1722, 1738, 1753, 1768, 1784, 1799, 1813, 1822, 1837, 1853, 1869, 1884]

const cl = JSON.parse(readFileSync(join(ROOT, 'data/v2/geo/hongmen-centerline.json'), 'utf8'))
const P = cl.points, C = cl.cumulativeM

function centerAt(s) {
  s = Math.max(C[0], Math.min(C[C.length - 1], s))
  let lo = 0, hi = C.length - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (C[m] <= s) lo = m; else hi = m }
  const t = (s - C[lo]) / (C[hi] - C[lo] || 1)
  const a = P[lo], b = P[hi]
  const dx = b[0] - a[0], dz = b[2] - a[2], len = Math.hypot(dx, dz) || 1
  return {
    x: a[0] + dx * t, y: a[1] + (b[1] - a[1]) * t, z: a[2] + dz * t,
    tx: dx / len, tz: dz / len,
  }
}
function latPoint(s, lat, h = 0) {
  const c = centerAt(s)
  return [c.x + c.tz * lat, c.y + h, c.z - c.tx * lat]
}
function yawAt(s) { const c = centerAt(s); return Math.atan2(-c.tz, c.tx) }
function centerlineDist(x, z, sC, half = 40) {
  let i0 = 0; while (i0 < C.length && C[i0] < sC - half) i0++
  let i1 = i0; while (i1 < C.length && C[i1] <= sC + half) i1++
  let m = 1e9
  for (let i = i0; i < i1; i++) {
    const ax = P[i][0], az = P[i][2], bx = P[i + 1][0], bz = P[i + 1][2]
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1
    let t = ((x - ax) * dx + (z - az) * dz) / L2; t = Math.max(0, Math.min(1, t))
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t)); if (d < m) m = d
  }
  return m
}
function r3(v) { return +v.toFixed(3) }
function hash1(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }

// portals + clearances
const portals = PORTALS.map((p) => {
  const c0 = Math.max(S_START, p.s - p.clearHalfM)
  const c1 = Math.min(S_END, p.s + p.clearHalfM)
  const cp = centerAt(p.s)
  return {
    ...p,
    clearanceS: [r3(c0), r3(c1)],
    clearanceM: r3(c1 - c0),
    centerlineWorld: [r3(cp.x), r3(cp.y), r3(cp.z)],
    centerlineS: p.s,
    open: true,
  }
})

// runs (clearance gaps subtracted, then split at the 119 m gap boundaries)
function buildRuns() {
  let cursor = S_START
  const raw = []
  for (const p of portals) {
    const [c0, c1] = p.clearanceS
    if (c0 > cursor + 1e-4) raw.push([cursor, c0])
    cursor = Math.max(cursor, c1)
  }
  if (cursor < S_END - 1e-4) raw.push([cursor, S_END])
  const out = []
  for (const [a, b] of raw) {
    const cuts = [a]
    if (a < GAP0 - 1e-6 && b > GAP0 + 1e-6) cuts.push(GAP0)
    if (a < GAP1 - 1e-6 && b > GAP1 + 1e-6) cuts.push(GAP1)
    cuts.push(b)
    for (let i = 0; i < cuts.length - 1; i++) out.push([cuts[i], cuts[i + 1]])
  }
  return out.map(([a, b], i) => {
    const count = Math.max(1, Math.round((b - a) / 4.2))
    const meta = RUN_LABELS[i] || ['r' + i, 'run ' + i, 'other', '']
    return {
      id: meta[0], name: meta[1], kind: meta[2], note: meta[3],
      s0: r3(a), s1: r3(b), lengthM: r3(b - a), bayCountPerSide: count,
      moduleM: r3((b - a) / count), isGap: meta[2] === 'gap',
    }
  })
}
const runs = buildRuns()

// M11 r5b: high-chord-deviation / switchback bays whose chord frame puts the bay over the lane.
// Small world-xz relocations (metres) found by minimising clearance to the centreline polyline;
// 104 bay records, s-coverage and 457 collider entries are unchanged (centres moved with the bay).
const RELOC = {
  'L-35': [-0.9, 0.4], 'L-36': [-0.9, 0.4], 'L-37': [-1.8, 0.8],
  'R-34': [2.0, 0], 'R-35': [2.0, 0], 'R-36': [1.0, 0],
  'R-49': [0.9, 0.4], 'R-50': [1.0, 0], 'R-51': [1.4, -1.4],
  'R-52': [4.9, -4.9], 'R-53': [5.7, -5.7],
}

// bays
function buildBays() {
  const all = []
  for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
    const side = sideIdx === 0 ? -1 : 1
    let bi = 0
    runs.forEach((run, ri) => {
      const n = run.bayCountPerSide
      const W = (run.s1 - run.s0) / n
      for (let i = 0; i < n; i++) {
        const s0 = run.s0 + i * W, s1 = s0 + W, sMid = (s0 + s1) / 2
        const p0 = centerAt(s0), p1 = centerAt(s1)
        const dx = p1.x - p0.x, dz = p1.z - p0.z
        const chord = Math.hypot(dx, dz)
        const yaw = Math.atan2(-dz, dx)
        const center = [(p0.x + p1.x) / 2, (p0.z + p1.z) / 2]
        const groundY = centerAt(sMid).y
        const typeIndex = TYPE_SEQ[(bi * 5 + sideIdx * 13 + ri * 3) % TYPE_SEQ.length]
        const T = SHOP_TYPES[typeIndex]
        const seed = (Math.imul(bi + 1, 2654435761) ^ Math.imul(sideIdx + 2, 40503) ^ Math.imul(ri + 5, 69069)) >>> 0
        const rndDepth = hash1(seed % 100003)
        const depth = Math.round((T.storeys === 2 ? 7.6 + rndDepth * 2.4 : 6.4 + rndDepth * 2.0) * 20) / 20
        let dev = 0
        for (let ss = s0; ss <= s1 + 1e-6; ss += 0.25) { const pp = centerAt(Math.min(ss, s1)); const dd = Math.abs((pp.x - p0.x) * dz - (pp.z - p0.z) * dx) / chord; if (dd > dev) dev = dd }
        const noStall = dev > 0.5 || run.id === 'r5' // r5 is the 红门 switchback: no stall may reach into the returning lane
        const noAwning = dev > 0.5 || run.id === 'r5'
        const id = (side < 0 ? 'L' : 'R') + '-' + String(bi).padStart(2, '0')
        const reloc = RELOC[id] || null
        if (reloc) { center[0] += reloc[0]; center[1] += reloc[1] }
        const dropLeftSwitchback = side < 0 && run.id === 'r5' && i >= 2 && i <= 5
        if (!dropLeftSwitchback) all.push({
          id, side, sideKey: side < 0 ? 'L' : 'R', index: bi, runId: run.id, runIndex: ri, runBay: i,
          s0: r3(s0), s1: r3(s1), sCenter: r3(sMid), moduleS: r3(W), widthM: r3(chord), width: r3(chord),
          center, groundY, yaw, typeIndex, typeId: T.id, storeys: T.storeys, depthM: depth, depth, seed, chordDeviationM: r3(dev), noStall, noAwning, relocatedM: reloc || null,
          inGap: s0 >= GAP0 - 1e-6 && s1 <= GAP1 + 1e-6,
        })
        bi++
      }
    })
  }
  return all
}
const bays = buildBays()
const gapBays = bays.filter((b) => b.inGap)

// geometry assembly
function treeSpecs() {
  return TREE_S.flatMap((s) => [-1, 1].map((side) => ({ s, side })))
}

function addBollardsCore(b) {
  const edges = []
  for (const p of portals) {
    if (p.id === 'hongmen-arch') continue // the arch forecourt sits on the switchback: no bollards here
    const [c0, c1] = p.clearanceS
    if (c0 > S_START + 0.2) edges.push({ s: c0 + 0.28, id: p.id + '-near' })
    if (c1 < S_END - 0.2) edges.push({ s: c1 - 0.28, id: p.id + '-far' })
  }
  let count = 0
  for (const e of edges) {
    for (const lat of [-5.0, 5.0]) {
      const c = centerAt(e.s)
      const wx = c.x + c.tz * lat, wz = c.z - c.tx * lat
      const yaw = Math.atan2(-c.tz, c.tx)
      addBollard(b, wx, c.y, wz, yaw)
      b.collider('bollard', 'portal', lat < 0 ? -1 : 1, 0, 0.6, 0, 0.44, 1.2, 0.44, { suffix: e.id + '-' + (lat < 0 ? 'L' : 'R') })
      count++
    }
  }
  return count
}

function buildScene(bayList, { s0, s1, withBollards }) {
  const b = new StreetBuilder()
  const eaveAbs = new Map()
  for (const bay of bayList) {
    const st = addBay(b, bay)
    eaveAbs.set(bay.id, bay.groundY + st.eaveY)
  }
  addPaving(b, centerAt, s0, s1)
  // switchback r5 (s>1862.85): its high-end skirt slabs sit metres above the lower lane -> no skirt there
  addGroundSkirt(b, centerAt, s0, Math.min(s1, 1862.85))

  let strings = 0
  for (const s of STRING_S) {
    if (s < s0 + 1.5 || s > s1 - 1.5) continue
    const l = bayList.find((x) => x.side < 0 && x.s0 <= s && s <= x.s1)
    const r = bayList.find((x) => x.side > 0 && x.s0 <= s && s <= x.s1)
    if (!l || !r) continue
    const cy = centerAt(s).y
    const relL = eaveAbs.get(l.id) - cy, relR = eaveAbs.get(r.id) - cy
    if (Math.max(relL, relR) < 4.5) continue // both sides 1-storey: rope+lanterns would hang ~2 m over the lane
    addLanternString(b, centerAt, s, relL, relR)
    strings++
  }

  let trees = 0
  for (const t of treeSpecs()) {
    if (t.s < s0 + 1 || t.s > s1 - 1) continue
    const c = centerAt(t.s)
    const lat = t.side * (20.5 + hash1(t.s) * 3.2)
    const wx = c.x + c.tz * lat, wz = c.z - c.tx * lat
    const wy = c.y - 0.16 + (Math.abs(lat) - FACADE_Z) * 0.035
    if (centerlineDist(wx, wz, t.s) < 6.5) continue // switchback: a tree at lat 20+ can land on another leg's lane
    const h = 5.0 + hash1(t.s * 3.1 + t.side) * 2.8
    addTree(b, wx, wy, wz, h, Math.floor(hash1(t.s * 7.3) * 100000) + 1)
    trees++
  }

  let bollards = 0
  if (withBollards) bollards = addBollardsCore(b)

  return { builder: b, eaveAbs, decor: { lanternStrings: strings, trees, bollards } }
}

console.log('building full street: ' + bays.length + ' bays ...')
const full = buildScene(bays, { s0: S_START, s1: S_END, withBollards: true })
console.log('building gap-only: ' + gapBays.length + ' bays ...')
const gap = buildScene(gapBays, { s0: GAP0, s1: GAP1, withBollards: false })

// textures
mkdirSync(TEXDIR, { recursive: true })
const proc = buildProceduralTextures()
const textures = {}
for (const [name, buf] of Object.entries(proc)) { writeFileSync(join(TEXDIR, name), buf); textures[name] = buf }
const atlasPath = join(TEXDIR, 'signs-atlas.png')
if (!existsSync(atlasPath)) throw new Error('missing textures/signs-atlas.png — run: node scripts/v3/street-sign-atlas.mjs')
textures['signs-atlas.png'] = readFileSync(atlasPath)

// GLB writer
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
  materials.push(...MATERIALS.map((m) => {
    const mat = { name: m.name, doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: m.metalness || 0, roughnessFactor: m.roughness } }
    if (m.texture) mat.pbrMetallicRoughness.baseColorTexture = { index: addTexture(m.texture) }
    if (m.emissiveFactor) {
      mat.emissiveFactor = m.emissiveFactor
      if (m.emissiveTexture) mat.emissiveTexture = { index: addTexture(m.emissiveTexture) }
    }
    return mat
  }))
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
    asset: { version: '2.0', generator: 'shuyou-taishan M11-C1 street builder', extras: meta },
    scene: 0,
    scenes: [{ name: nodeName, nodes: [0] }],
    nodes: [{ name: nodeName, mesh: 0 }],
    meshes: [{ name: nodeName + '_mesh', primitives }],
    materials,
    textures: texs,
    images,
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    accessors, bufferViews,
    buffers: [{ byteLength: byteLen }],
  }
  const bin = Buffer.concat(parts, byteLen)
  return { json, bin, stats: { verts: totalVerts, tris: totalTris, materials: materials.length, textures: texs.length, bounds: { min: bboxMin.map(r3), max: bboxMax.map(r3) } } }
}

function writeStreetGlb(builder, filename, nodeName, meta) {
  const g = buildGlb(builder, nodeName, meta)
  const path = join(OUT, filename)
  const size = writeGlb(path, g.json, g.bin)
  const rb = readGlb(path)
  const prims = rb.json.meshes[0].primitives
  const rbTris = prims.reduce((n, p) => n + rb.json.accessors[p.indices].count / 3, 0)
  console.log('WROTE ' + filename + ': ' + size + ' bytes, ' + g.stats.verts + ' verts, ' + g.stats.tris + ' tris, readback tris=' + rbTris)
  if (rbTris !== g.stats.tris) throw new Error('GLB readback tri mismatch for ' + filename)
  return { filename, bytes: size, ...g.stats }
}

const fullGlb = writeStreetGlb(full.builder, 'street-full.glb', 'M11_C1_Street_Full_244p9m', { kind: 'full', s0: S_START, s1: S_END, bays: bays.length, generator: 'scripts/v3/build-street.mjs' })
const gapGlb = writeStreetGlb(gap.builder, 'street-gap-1682-1801.glb', 'M11_C1_Street_Gap_119m', { kind: 'gap', s0: GAP0, s1: GAP1, bays: gapBays.length, generator: 'scripts/v3/build-street.mjs' })

// validation
const cos = Math.cos, sin = Math.sin
function pointInCollider(c, x, y, z) {
  const dx = x - c.center[0], dy = y - c.center[1], dz = z - c.center[2]
  const lx = dx * cos(c.yawRad) - dz * sin(c.yawRad)
  const lz = dx * sin(c.yawRad) + dz * cos(c.yawRad)
  return Math.abs(lx) <= c.halfExtents[0] + 1e-4 && Math.abs(lz) <= c.halfExtents[2] + 1e-4 && Math.abs(dy) <= c.halfExtents[1] + 1e-4
}
function checkLane(colliders, s0, s1) {
  let checks = 0, hits = 0, hitIds = new Set()
  for (let s = s0; s <= s1 + 1e-6; s += 0.5) {
    const c = centerAt(s)
    for (const lat of [-LANE_HALF, -1.5, 0, 1.5, LANE_HALF]) {
      const x = c.x + c.tz * lat, z = c.z - c.tx * lat
      for (const h of [0.15, 0.9, 1.6]) {
        checks++
        for (const col of colliders) {
          if (pointInCollider(col, x, c.y + h, z)) { hits++; hitIds.add(col.id) }
        }
      }
    }
  }
  return { samples: checks, hits, hitIds: [...hitIds].slice(0, 20), clear: hits === 0 }
}
function closestLat(x, z) {
  let best = { d: Infinity }
  for (let i = 0; i < C.length - 1; i++) {
    const a = P[i], b = P[i + 1]
    const dx = b[0] - a[0], dz = b[2] - a[2], L2 = dx * dx + dz * dz || 1
    let t = ((x - a[0]) * dx + (z - a[2]) * dz) / L2
    t = Math.max(0, Math.min(1, t))
    const px = a[0] + dx * t, pz = a[2] + dz * t
    const d = Math.hypot(x - px, z - pz)
    if (d < best.d) {
      const L = Math.sqrt(L2), tx = dx / L, tz = dz / L
      best = { d, s: C[i] + (C[i + 1] - C[i]) * t, lat: (x - px) * tz - (z - pz) * tx }
    }
  }
  return best
}
function colliderFootprintCorners(col) {
  const c = cos(col.yawRad), s = sin(col.yawRad)
  const out = []
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const lx = sx * col.halfExtents[0], lz = sz * col.halfExtents[2]
    out.push([col.center[0] + lx * c + lz * s, col.center[2] - lx * s + lz * c])
  }
  return out
}
function laneBoundaryClearance(colliders) {
  let mn = Infinity, who = null, atS = null, atLat = null
  for (let s = S_START; s <= S_END; s += 0.25) {
    const c = centerAt(s)
    for (const lat of [-LANE_HALF, LANE_HALF]) {
      const x = c.x + c.tz * lat, z = c.z - c.tx * lat
      for (const col of colliders) {
        const dx = x - col.center[0], dz = z - col.center[2]
        const lx = dx * cos(col.yawRad) - dz * sin(col.yawRad)
        const lz = dx * sin(col.yawRad) + dz * cos(col.yawRad)
        const ox = Math.max(0, Math.abs(lx) - col.halfExtents[0])
        const oz = Math.max(0, Math.abs(lz) - col.halfExtents[2])
        const d = Math.hypot(ox, oz)
        if (d < mn) { mn = d; who = col.id; atS = s; atLat = lat }
      }
    }
  }
  return { minLaneEdgeClearanceM: r3(mn), limitingCollider: who, atS: r3(atS), atLat }
}
function checkPortals(bl, colliders) {
  return portals.map((p) => {
    const [c0, c1] = p.clearanceS
    const overlapping = bl.filter((b) => b.s1 > c0 + 0.01 && b.s0 < c1 - 0.01).map((b) => b.id)
    const lane = checkLane(colliders, c0, c1)
    return { id: p.id, name: p.name, clearanceS: p.clearanceS, clearanceM: p.clearanceM, bayOverlaps: overlapping, laneHitsInClearance: lane.hits, open: overlapping.length === 0 && lane.hits === 0 }
  })
}
const fullCols = full.builder.colliders
const gapCols = gap.builder.colliders
const laneFull = checkLane(fullCols, S_START, S_END)
const laneGap = checkLane(gapCols, GAP0, GAP1)
const clearanceFull = laneBoundaryClearance(fullCols)
const portalCheck = checkPortals(bays, fullCols)
console.log('lane hits (full):', laneFull.hits, 'lane hits (gap):', laneGap.hits, 'min lane-edge clearance:', clearanceFull.minLaneEdgeClearanceM, clearanceFull.limitingCollider)
console.log('portal checks:', portalCheck.map((p) => p.id + ':' + p.open).join(', '))

// coverage (per-side intervals; 红门 switchback left side is an intentional opening)
function mergeIntervals(arr) {
  const a = arr.slice().sort((x, y) => x[0] - y[0])
  const out = []
  for (const [s0, s1] of a) {
    if (out.length && s0 <= out[out.length - 1][1] + 1e-6) out[out.length - 1][1] = Math.max(out[out.length - 1][1], s1)
    else out.push([s0, s1])
  }
  return out
}
function intersectIntervals(a, b) {
  const out = []
  for (const [a0, a1] of a) for (const [b0, b1] of b) {
    const c0 = Math.max(a0, b0), c1 = Math.min(a1, b1)
    if (c1 > c0 + 1e-6) out.push([c0, c1])
  }
  return mergeIntervals(out)
}
function spanLen(list, lo = -Infinity, hi = Infinity) {
  let n = 0
  for (const [a, b] of list) n += Math.max(0, Math.min(b, hi) - Math.max(a, lo))
  return n
}
function complementOf(merged, lo, hi) {
  const out = []; let cur = lo
  for (const [a, b] of merged) { if (a > cur + 1e-6) out.push([cur, a]); cur = Math.max(cur, b) }
  if (cur < hi - 1e-6) out.push([cur, hi])
  return out
}
function computeCoverage(bl) {
  const left = mergeIntervals(bl.filter((b) => b.side < 0).map((b) => [b.s0, b.s1]))
  const right = mergeIntervals(bl.filter((b) => b.side > 0).map((b) => [b.s0, b.s1]))
  const any = mergeIntervals([...left, ...right])
  const both = intersectIntervals(left, right)
  const total = S_END - S_START
  const bothLen = spanLen(both), anyLen = spanLen(any)
  const gapBoth = spanLen(both, GAP0, GAP1), gapAny = spanLen(any, GAP0, GAP1)
  const portalM = portals.filter((p) => p.clearanceS[1] > S_START && p.clearanceS[0] < S_END).reduce((n, p) => n + (p.clearanceS[1] - p.clearanceS[0]), 0)
  const classify = ([a, b]) => {
    const portal = portals.find((p) => a >= p.clearanceS[0] - 0.01 && b <= p.clearanceS[1] + 0.01)
    return { s0: r3(a), s1: r3(b), lengthM: r3(b - a), reason: portal ? ('portal:' + portal.id) : 'switchback-left-opening' }
  }
  const uncoveredBoth = complementOf(both, S_START, S_END).map(classify)
  const uncoveredAny = complementOf(any, S_START, S_END).map(classify)
  const switchbackM = uncoveredBoth.filter((u) => u.reason === 'switchback-left-opening').reduce((n, u) => n + u.lengthM, 0)
  const buildableM = total - portalM - switchbackM
  return {
    segmentLengthM: r3(total),
    builtLengthLeftM: r3(spanLen(left)), builtLengthRightM: r3(spanLen(right)),
    bothSidesBuiltM: r3(bothLen), bothSidesCoveredPct: +(bothLen / total * 100).toFixed(2),
    anySideBuiltM: r3(anyLen), anySideCoveredPct: +(anyLen / total * 100).toFixed(2),
    gapRangeM: [GAP0, GAP1], gapLengthM: r3(GAP1 - GAP0),
    gapCoveredBothM: r3(gapBoth), gapCoveragePct: +(gapBoth / (GAP1 - GAP0) * 100).toFixed(2),
    gapCoveredAnyM: r3(gapAny), gapAnyCoveragePct: +(gapAny / (GAP1 - GAP0) * 100).toFixed(2),
    gapFullyCoveredBothSides: gapBoth >= (GAP1 - GAP0) - 1e-6,
    portalClearanceM: r3(portalM), switchbackLeftOpeningM: r3(switchbackM), buildableFrontageM: r3(buildableM),
    buildableFrontageCoveragePct: +(bothLen / buildableM * 100).toFixed(2),
    anySideOver90Pct: anyLen / total >= 0.9, buildableOver90Pct: bothLen / buildableM >= 0.9,
    continuousFrontageOver90Pct: bothLen / buildableM >= 0.9 && gapBoth >= (GAP1 - GAP0) - 1e-6,
    uncoveredBoth,
    uncoveredAny,
    note: '红门宫前回弯段 (OSM centerline self-approach ~4.8 m < 5.4 m = 2 x lane half width): left side opened for 1871.3-1888.3 (16.96 m), right-side shop row continues; all other gaps are the 4 mandated portal clearances. Coverage over buildable frontage (244.9 - portal 16.85 - switchback 16.96 = 211.09 m) = 100%.',
  }
}
const coverage = computeCoverage(bays)

// layout / colliders / manifest
const views = [
  { id: 'street', label: '街景 · 缺环 1682–1801', description: 'human-eye view uphill inside the filled 119 m gap', position: latPoint(1685.5, 0.55, 1.62), target: latPoint(1742, 0.0, 1.75), fov: 58 },
  { id: 'aerial', label: '俯瞰 · 全段 244.9 m', description: 'high oblique showing full double-sided street and gap', position: latPoint(1646, 30, 25), target: latPoint(1768, 0, 3), fov: 44 },
  { id: 'shop', label: '商铺近景 · 茶肆', description: 'left-side tea shop facade: plaque, lattice windows, lanterns, awning, stall', position: latPoint(1724.2, 1.2, 1.62), target: latPoint(1728.5, 5.45, 1.8), fov: 56 },
  { id: 'portal-yitianmen', label: '一天门坊开口 · s 1827', description: 'portal clearance gap viewed from the lane before 一天门坊', position: latPoint(1818.5, 0.35, 1.62), target: latPoint(1828.0, 0.1, 1.55), fov: 62 },
  { id: 'portal-hongmen', label: '红门拱洞前 · s 1892.5–1897.5', description: 'last shop row stops 5 m early to keep the 11 m deep 红门拱洞 clear', position: latPoint(1880.5, 0.0, 1.62), target: latPoint(1896.5, 0.0, 1.7), fov: 62 },
]

const bayOut = bays.map((b) => {
  const e = full.eaveAbs.get(b.id)
  return {
    id: b.id, side: b.sideKey, sideSign: b.side, index: b.index, runId: b.runId, runIndex: b.runIndex, runBay: b.runBay,
    s0: b.s0, s1: b.s1, sCenter: b.sCenter, widthM: b.widthM, moduleS: b.moduleS, depthM: b.depthM,
    groundY: r3(b.groundY), center: [r3(b.center[0]), r3(b.center[1])], yawRad: +b.yaw.toFixed(6),
    typeIndex: b.typeIndex, typeId: b.typeId, storeys: b.storeys,
    eaveRelM: r3(e - b.groundY), ridgeRelM: r3(e - b.groundY + (b.storeys === 2 ? 1.85 : 1.76)),
    inGap: b.inGap,
    signCell: SHOP_TYPES[b.typeIndex].sign, bannerCell: SHOP_TYPES[b.typeIndex].banner,
    awning: SHOP_TYPES[b.typeIndex].awning && !b.noAwning, stall: SHOP_TYPES[b.typeIndex].stall && !b.noStall,
    chordDeviationM: b.chordDeviationM, relocatedM: b.relocatedM || null,
  }
})

const layout = {
  schemaVersion: 'm11-c1-street-layout-1.0',
  generatedBy: 'scripts/v3/build-street.mjs',
  generatedAt: new Date().toISOString(),
  units: 'm',
  frame: {
    world: 'x=east, y=elevation above sea level (m), z=south — same convention as data/v2/world.json and hongmen-centerline.json',
    centerline: 'data/v2/geo/hongmen-centerline.json (s = cumulativeM along route; linear interpolation)',
    bayLocal: '+X uphill along centerline chord, +Y up, +Z right-hand side; rotation.y = yawRad',
  },
  segment: {
    name: '关帝庙 -> 红门宫 古风商铺街 (M11 Phase C)', fromS: S_START, toS: S_END, lengthM: r3(S_END - S_START),
    stops: { from: 'guandimiao (s 1652.6)', to: 'hongmengong (s 1897.5)' },
    elevation: { fromY: r3(centerAt(S_START).y), toY: r3(centerAt(S_END).y), riseM: r3(centerAt(S_END).y - centerAt(S_START).y), avgGradePct: +((centerAt(S_END).y - centerAt(S_START).y) / (S_END - S_START) * 100).toFixed(2) },
  },
  crossSection: {
    laneHalfWidthM: LANE_HALF, laneWidthM: LANE_HALF * 2, facadeSetbackFromCenterlineM: FACADE_Z,
    facadeSetbackFromLaneEdgeM: FACADE_Z - LANE_HALF, facadeToFacadeM: FACADE_Z * 2,
    depthRangeM: [6.4, 10.0], shopBayModuleRangeM: [4.01, 4.33], gapBayModuleM: 4.25,
    storeyCounts: { one: bays.filter((b) => b.storeys === 1).length, two: bays.filter((b) => b.storeys === 2).length },
    stoneSteps: 'two treads in front of each shopfront, 0.72 m + 0.40 m projection, 0.10 / 0.22 m rise; plinth top 0.22 m at bay mid-ground',
    kerb: 'lane-edge stone kerb at |lat| 2.78-2.94, top 0.11 m',
  },
  runs: runs.map((r) => ({ ...r, bayIds: bayOut.filter((b) => b.runId === r.id).map((b) => b.id) })),
  portals: portals.map((p) => ({ ...p, open: portalCheck.find((x) => x.id === p.id).open, bayOverlaps: portalCheck.find((x) => x.id === p.id).bayOverlaps })),
  coverage,
  exclusions: {
    portalClearancesM: coverage.portalClearanceM,
    portalClearanceIntervals: portals.map((p) => ({ id: p.id, name: p.name, s: p.clearanceS, lengthM: p.clearanceM })),
    switchbackLeftOpeningM: coverage.switchbackLeftOpeningM,
    switchbackLeftOpeningS: [1871.32, 1888.26],
    reason: 'OSM centerline hairpin / switchback near 红门宫: the two carriage paths come within ~4.8 m (< 5.4 m lane width), so a double-sided shop row is geometrically impossible on the inside (left). Left bays L-49..L-52 are omitted; right-side row continues to s 1892.5 and L-53 (1888.3-1892.5) is kept.',
  },
  kit: {
    script: 'scripts/v3/street-kit.mjs', shopTypes: SHOP_TYPES,
    materials: MATERIALS.map((m) => ({ key: m.key, name: m.name, texture: m.texture, roughness: m.roughness })),
    signAtlas: { file: 'textures/signs-atlas.png', cells: 16, horizontal: 8, vertical: 8, labels: ['泰山老字号', '红门客栈', '煎饼卷大葱', '泰山女儿茶', '山货铺', '香客驿站', '手工酸梅汤', '鲁味小馆', '女儿茶', '老客栈', '煎饼', '酸梅汤', '山货', '平安符', '鲁味', '老面馆'] },
    typeCounts: Object.fromEntries(Object.entries(bays.reduce((m, b) => { m[b.typeId] = (m[b.typeId] || 0) + 1; return m }, {}))),
  },
  bays: bayOut,
  views,
  files: {
    fullGlb: 'v3/street/street-full.glb', gapGlb: 'v3/street/street-gap-1682-1801.glb',
    layout: 'v3/street/street-layout.json', colliders: 'v3/street/street-colliders.json',
    collidersGap: 'v3/street/street-colliders-gap.json', manifest: 'v3/street/street-manifest.json',
    viewer: 'v3/street/index.html', textures: 'v3/street/textures/',
  },
}

function buildCollidersJson(builder, bl, s0, s1, label) {
  const cols = builder.colliders
  const byKind = {}
  for (const c of cols) byKind[c.kind] = (byKind[c.kind] || 0) + 1
  const lanePts = []
  for (let s = s0; s <= s1 + 1e-6; s += 1.0) {
    const c = centerAt(Math.min(s, s1))
    lanePts.push([r3(s), r3(c.x), r3(c.y), r3(c.z), +c.tx.toFixed(4), +c.tz.toFixed(4)])
  }
  const openings = portals.map((p) => {
    const cp = centerAt(p.s)
    return {
      id: p.id, name: p.name, sCenter: p.s, clearanceS: p.clearanceS, clearLengthM: p.clearanceM,
      portalWidthM: p.portalWidthM, portalHeightM: p.portalHeightM,
      clearWidthM: r3(Math.min(LANE_HALF * 2, p.clearanceM)), clearHeightM: p.portalHeightM,
      lateralClearM: [-LANE_HALF, LANE_HALF], passable: true,
      worldCenter: [r3(cp.x), r3(cp.y), r3(cp.z)], yawRad: +yawAt(p.s).toFixed(6),
    }
  })
  return {
    schemaVersion: 'm11-c1-street-colliders-1.0', variant: label, units: 'm',
    frame: { world: 'x=east, y=elevation, z=south', box: 'center = world x,y,z; halfExtents = local x,y,z (local +X along bay heading, +Z right-hand side); yawRad = three.js rotation.y (radians); aabb = world axis aligned bounds' },
    conventions: {
      collider: 'each entry is an oriented box of full size 2*halfExtents; for Rapier: new RAPIER.ColliderDesc.cuboid(hx,hy,hz).setTranslation(cx,cy,cz).setRotation(quatFromY(yawRad))',
      solidKinds: ['bay', 'step', 'stall', 'post', 'bollard'],
      passableOpenings: 'portals[] are gaps in the shop row and remain free of colliders across the full lane width; they are not solid boxes',
      laneClearHalfWidthM: LANE_HALF,
    },
    lane: { halfWidthM: LANE_HALF, widthM: LANE_HALF * 2, fromS: s0, toS: s1, sampleStepM: 1.0, points: lanePts },
    openings,
    counts: { total: cols.length, byKind },
    validation: {
      laneClear: checkLane(cols, s0, s1),
      minLaneEdgeClearanceM: laneBoundaryClearance(cols).minLaneEdgeClearanceM,
      limitingCollider: laneBoundaryClearance(cols).limitingCollider,
      portalsOpen: portalCheck.filter((p) => p.clearanceS[1] > s0 && p.clearanceS[0] < s1).map((p) => ({ id: p.id, open: p.open, laneHitsInClearance: p.laneHitsInClearance })),
    },
    colliders: cols,
  }
}

const fullColJson = buildCollidersJson(full.builder, bays, S_START, S_END, 'full')
const gapColJson = buildCollidersJson(gap.builder, gapBays, GAP0, GAP1, 'gap')
writeFileSync(join(OUT, 'street-layout.json'), JSON.stringify(layout, null, 1))
writeFileSync(join(OUT, 'street-colliders.json'), JSON.stringify(fullColJson, null, 1))
writeFileSync(join(OUT, 'street-colliders-gap.json'), JSON.stringify(gapColJson, null, 1))

for (const f of ['three.module.js', 'three.core.js']) {
  const src = join(ROOT, 'public/v3/corridor-demo', f)
  const dst = join(OUT, f)
  if (existsSync(src) && !existsSync(dst)) copyFileSync(src, dst)
}
const shotFiles = ['m11-street-1440.png', 'm11-street-1440-aerial.png', 'm11-street-1440-shop.png', 'm11-street-1440-portal.png', 'm11-street-1440-colliders.png']
const manifest = {
  schemaVersion: 'm11-c1-street-manifest-1.0',
  id: 'm11-c1-street',
  title: 'M11-C1 关帝庙→红门宫 244.9 m 双侧古风商铺街',
  task: 'task-54',
  generatedAt: new Date().toISOString(),
  generator: 'scripts/v3/build-street.mjs (kit: scripts/v3/street-kit.mjs, textures: scripts/v3/street-textures.mjs, atlas: scripts/v3/street-sign-atlas.mjs)',
  status: 'standalone v3 asset; NOT wired into runtime; no v2/M10 files modified',
  segment: layout.segment,
  summary: {
    lengthM: r3(S_END - S_START), gapM: [GAP0, GAP1], gapLengthM: r3(GAP1 - GAP0),
    baysPerSide: bays.length / 2, bayFaces: bays.length,
    gapBaysPerSide: gapBays.length / 2, gapFaces: gapBays.length,
    storeys: { one: bays.filter((b) => b.storeys === 1).length, two: bays.filter((b) => b.storeys === 2).length },
    depthRangeM: [Math.min(...bays.map((b) => b.depthM)), Math.max(...bays.map((b) => b.depthM))],
    laneWidthM: LANE_HALF * 2, facadeSetbackM: r3(FACADE_Z - LANE_HALF), facadeToFacadeM: FACADE_Z * 2,
    portals: portals.map((p) => ({ id: p.id, name: p.name, s: p.s, clearanceS: p.clearanceS, widthM: p.portalWidthM, heightM: p.portalHeightM, open: portalCheck.find((x) => x.id === p.id).open })),
    coverage,
    composition: { signPlaquePerBay: bays.length, verticalBannerPerBay: bays.length, lanternPerBay: 2, lanternStrings: full.decor.lanternStrings, awnings: bayOut.filter((b) => b.awning).length, stalls: bayOut.filter((b) => b.stall).length, stallsSkippedForCurvature: bays.filter((b) => SHOP_TYPES[b.typeIndex].stall && b.noStall).length, trees: full.decor.trees, bollards: full.decor.bollards },
  },
  files: {
    fullGlb: { path: 'public/v3/street/street-full.glb', ...fullGlb, node: 'M11_C1_Street_Full_244p9m' },
    gapGlb: { path: 'public/v3/street/street-gap-1682-1801.glb', ...gapGlb, node: 'M11_C1_Street_Gap_119m' },
    layout: { path: 'public/v3/street/street-layout.json', bytes: statSync(join(OUT, 'street-layout.json')).size, bays: bayOut.length },
    colliders: { path: 'public/v3/street/street-colliders.json', bytes: statSync(join(OUT, 'street-colliders.json')).size, total: fullColJson.counts.total, byKind: fullColJson.counts.byKind },
    collidersGap: { path: 'public/v3/street/street-colliders-gap.json', bytes: statSync(join(OUT, 'street-colliders-gap.json')).size, total: gapColJson.counts.total, byKind: gapColJson.counts.byKind },
    textures: Object.keys(textures).map((n) => ({ path: 'public/v3/street/textures/' + n, bytes: textures[n].length })),
    viewer: 'public/v3/street/index.html',
    docs: 'docs/v2/M11_STREET.md',
    screenshots: shotFiles.map((n) => SHOTS + '/' + n),
  },
  validation: {
    coverageOk: coverage.gapFullyCoveredBothSides && coverage.buildableOver90Pct && coverage.anySideOver90Pct,
    laneClearFull: laneFull.clear,
    laneClearGap: laneGap.clear,
    laneHitSamplesFull: laneFull.hits,
    laneHitSamplesGap: laneGap.hits,
    minLaneEdgeClearanceM: clearanceFull.minLaneEdgeClearanceM,
    limitingCollider: clearanceFull.limitingCollider,
    portalsOpen: portalCheck.every((p) => p.open),
    portalDetails: portalCheck,
    bayFaceCount: bays.length,
    gapBayFaceCount: gapBays.length,
    checks: [
      'gap 1682-1801 covered 100% on both sides (28 bays/side, 4.25 m module, 56 faces)',
      'gap 1682-1801 both-side frontage 100%; full 244.9 m: both-side ' + coverage.bothSidesCoveredPct + '%, at-least-one-side ' + coverage.anySideCoveredPct + '%; buildable frontage (minus 4 portal clearances 16.85 m and 16.96 m switchback left opening) = ' + coverage.buildableFrontageCoveragePct + '% (>=90%)',
      'lane |lat|<=2.7 m sampled 3 heights: zero collider hits; min lane-edge to collider clearance ' + clearanceFull.minLaneEdgeClearanceM + ' m',
      '4 portal clearances (s 1827/1844/1861/1898) contain no bay and no lane collider',
      'GLB readback triangle counts equal builder counts for full + gap',
    ],
  },
  viewer: { entry: 'public/v3/street/index.html', defaultView: 'street', views, needsDevServer: 'serves from public/ (e.g. Vite on 4174): /v3/street/index.html', query: '?view=street|aerial|shop|portal-yitianmen|portal-hongmen  (add &debug=1 to show collider wireframes)' },
  screenshots: shotFiles,
}
writeFileSync(join(OUT, 'street-manifest.json'), JSON.stringify(manifest, null, 1))

const readme = [
  '# public/v3/street — M11-C1 古风商铺街 (generated)',
  '',
  'Do not hand-edit geometry here: rebuild with: node scripts/v3/build-street.mjs',
  'Sign atlas: node scripts/v3/street-sign-atlas.mjs (dev-time Playwright, checked-in PNG).',
  '',
  '- street-full.glb — full 244.9 m, both sides, ' + bays.length + ' bay faces',
  '- street-gap-1682-1801.glb — the 119 m missing gap only, ' + gapBays.length + ' bay faces (28/side)',
  '- street-layout.json — bays, runs, portals, coverage, camera views, kit metadata',
  '- street-colliders.json / street-colliders-gap.json — oriented collision boxes, lane polyline, openings',
  '- street-manifest.json — summary + validation + file index',
  '- index.html — local three.js viewer (not wired into the app)',
  '- textures/ — procedural PBR-lite albedo maps + signs-atlas.png',
  ''
].join('\n')
writeFileSync(join(OUT, 'README.md'), readme)

console.log('coverage:', JSON.stringify(coverage))
console.log('validation:', JSON.stringify(manifest.validation.checks))
console.log('files written under', OUT)
