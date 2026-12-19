/**
 * M11 r4: full 十八盘 638.6 m environment kit (stone balustrades + pines/cypress + rocks) for the corridor spike.
 * Props are generated in world coordinates from public/v3/corridor/profile.json and kept OFF the 4.6 m road
 * (|lateral| >= ~2.48), grounded on the corridor surface (profile y + crossSectionDy).
 * Output: public/v3/corridor/props-shibapan.glb (+ props-shibapan.json manifest with transforms).
 * NOT wired to runtime.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeGlb } from '../v2/world-assets/glb.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT = join(ROOT, 'public/v3/corridor')
const prof = JSON.parse(readFileSync(join(OUT, 'profile.json'), 'utf8'))
const A = prof.arrays, LATS = prof.lats, DY = prof.crossSectionDy
const S0 = 8251.5, S1 = 8890.1

// ---------- corridor surface sampling ----------
function rowIdx(s) {
  let lo = 0, hi = A.s.length - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A.s[m] <= s) lo = m; else hi = m }
  return [lo, hi]
}
function profileAt(s) {
  const [i0, i1] = rowIdx(s)
  const t = Math.max(0, Math.min(1, (s - A.s[i0]) / (A.s[i1] - A.s[i0] || 1)))
  return { x: A.x[i0] + (A.x[i1] - A.x[i0]) * t, z: A.z[i0] + (A.z[i1] - A.z[i0]) * t, y: A.y[i0] + (A.y[i1] - A.y[i0]) * t, tx: A.tx[i0], tz: A.tz[i0] }
}
function dyAt(lat) {
  const a = Math.abs(lat)
  for (let j = 1; j < LATS.length; j++) {
    if (a <= Math.abs(LATS[j])) {
      const t = (a - Math.abs(LATS[j - 1])) / (Math.abs(LATS[j]) - Math.abs(LATS[j - 1]) || 1)
      return DY[j - 1] + (DY[j] - DY[j - 1]) * t
    }
  }
  return DY[DY.length - 1]
}
/** world point on corridor surface at (s, lateral) */
function surf(s, lat) {
  const p = profileAt(s)
  const nx = -p.tz, nz = p.tx
  return [p.x + nx * lat, p.y + dyAt(lat), p.z + nz * lat]
}
function smoothY(s) { return (surf(s - 0.35, 0)[1] + surf(s, 0)[1] + surf(s + 0.35, 0)[1]) / 3 }
function nearestLat(x, z) {
  let bi = 0, bd = Infinity
  for (let i = 0; i < A.s.length; i += 4) { const d = (A.x[i] - x) ** 2 + (A.z[i] - z) ** 2; if (d < bd) { bd = d; bi = i } }
  for (let i = Math.max(0, bi - 4); i < Math.min(A.s.length, bi + 5); i++) { const d = (A.x[i] - x) ** 2 + (A.z[i] - z) ** 2; if (d < bd) { bd = d; bi = i } }
  return { lat: (x - A.x[bi]) * -A.tz[bi] + (z - A.z[bi]) * A.tx[bi], dist: Math.sqrt(bd), s: A.s[bi], idx: bi }
}
const skipped = { post: 0, railSample: 0, pine: 0, cypress: 0, rock: 0 }

// ---------- geometry builders (indexed triangles, vertex colour) ----------
const P = [], C = [], I = []
const palette = { stone: [0.72, 0.70, 0.65], stoneDark: [0.60, 0.58, 0.54], trunk: [0.30, 0.23, 0.16], pine: [0.16, 0.32, 0.18], pine2: [0.20, 0.38, 0.21], cypress: [0.12, 0.24, 0.15], rock: [0.47, 0.46, 0.42], rock2: [0.40, 0.39, 0.35] }
function hash(a, b) { const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return x - Math.floor(x) }
function addVert(p, c) { P.push(p[0], p[1], p[2]); C.push(c[0], c[1], c[2]); return P.length / 3 - 1 }
function quad(a, b, c, d, col) {
  const i0 = addVert(a, col), i1 = addVert(b, col), i2 = addVert(c, col), i3 = addVert(d, col)
  I.push(i0, i1, i2, i0, i2, i3)
}
function tri(a, b, c, col) { const i0 = addVert(a, col), i1 = addVert(b, col), i2 = addVert(c, col); I.push(i0, i1, i2) }

/** oriented box in corridor frame at (s, lateral): centre y = surface y + yOffset; sizes (along, across, h) */
function box(s, lat, y0, along, across, h, col) {
  const p = profileAt(s); const nx = -p.tz, nz = p.tx
  const cx = p.x + nx * lat, cz = p.z + nz * lat
  const cy = surf(s, lat)[1]
  const corners = []
  for (const da of [-1, 1]) for (const dc of [-1, 1]) for (const dy of [0, 1]) {
    corners.push([cx + p.tx * da * along / 2 + nx * dc * across / 2, cy + y0 + dy * h, cz + p.tz * da * along / 2 + nz * dc * across / 2])
  }
  // index corner(c): (da,dc,dy) -> ((da+1)/2*2 + (dc+1)/2)*2 + dy
  const cf = (da, dc, dy) => corners[((da + 1) >> 1) * 4 + ((dc + 1) >> 1) * 2 + dy]
  quad(cf(-1, -1, 1), cf(1, -1, 1), cf(1, 1, 1), cf(-1, 1, 1), col) // top
  quad(cf(-1, -1, 0), cf(-1, 1, 0), cf(1, 1, 0), cf(1, -1, 0), col) // bottom
  quad(cf(-1, -1, 0), cf(-1, -1, 1), cf(1, -1, 1), cf(1, -1, 0), col) // side -
  quad(cf(-1, 1, 0), cf(1, 1, 0), cf(1, 1, 1), cf(-1, 1, 1), col) // side +
  quad(cf(-1, -1, 0), cf(-1, 1, 0), cf(-1, 1, 1), cf(-1, -1, 1), col) // end -
  quad(cf(1, -1, 0), cf(1, -1, 1), cf(1, 1, 1), cf(1, 1, 0), col) // end +
  return [cx, cy, cz]
}

/** ring-based cone/cylinder: base centre at (x,y,z), radius r0 at y0 to r1 at y1 (apex if r1=0) */
function coneAt(x, y0, z, r0, y1, r1, sides, col, cap = true) {
  const ring0 = [], ring1 = []
  for (let k = 0; k < sides; k++) { const a = (k / sides) * Math.PI * 2; ring0.push([x + Math.cos(a) * r0, y0, z + Math.sin(a) * r0]); if (r1 > 0) ring1.push([x + Math.cos(a) * r1, y1, z + Math.sin(a) * r1]) }
  for (let k = 0; k < sides; k++) {
    const a = ring0[k], b = ring0[(k + 1) % sides]
    if (r1 > 0) { const c = ring1[(k + 1) % sides], d = ring1[k]; quad(a, b, c, d, col) }
    else tri(a, b, [x, y1, z], col)
  }
  if (cap) for (let k = 1; k < sides - 1; k++) tri(ring0[0], ring0[k], ring0[k + 1], col)
}

const props = []
function noteProp(kit, s, lat, extra = {}) {
  const p = surf(s, lat)
  props.push({ id: kit + '-' + props.length, kit, s: +s.toFixed(3), lateral: +lat.toFixed(2), x: +p[0].toFixed(2), y: +p[1].toFixed(2), z: +p[2].toFixed(2), ...extra })
}

// ---------- 1. stone balustrades (both sides of the steps) ----------
// switchback self-overlap zones: another branch of the trail is within <6 m of the centreline
// (scan: s 8585-8601 and 8855-8883 -> see r4 report); skip balustrades there (both sides) so rails never
// sit on the neighbouring branch.
const SKIP_BAL_ZONES = [[8584, 8602], [8854, 8884]]
function inSkipZone(s) { return SKIP_BAL_ZONES.some((z) => s >= z[0] && s <= z[1]) }
const BAL_LAT = 2.80
for (const side of [-1, 1]) {
  const lat = side * BAL_LAT
  // posts every ~1.82 m (33 per side) + rail top/bottom
  const postS = []
  for (let s = S0 + 0.45; s <= S1 - 0.2; s += 1.82) postS.push(s)
  postS.push(S1 - 0.25)
  for (const s of postS) {
    if (inSkipZone(s)) { skipped.post++; continue }
    { const q0 = surf(s, lat); const nl0 = nearestLat(q0[0], q0[2]); if (Math.abs(nl0.lat) < 2.45) { skipped.post++; continue } }
    box(s, lat, -0.12, 0.24, 0.24, 1.02, palette.stone) // shaft
    box(s, lat, 0.90, 0.30, 0.30, 0.10, palette.stoneDark) // cap
    box(s, lat, 1.00, 0.20, 0.20, 0.12, palette.stone) // finial block
    noteProp('balustrade', s, lat, { kind: 'post', heightM: 1.12 })
  }
  // rail: two continuous beams (top 0.82-0.98, mid 0.42-0.54) following smoothed steps
  for (const [yb, yt] of [[0.80, 0.98], [0.42, 0.54]]) {
    const step = 0.45
    let prev = null
    for (let s = S0 + 0.2; s <= S1 - 0.2 + 1e-6; s += step) {
      if (inSkipZone(s)) { skipped.railSample++; prev = null; continue }
      { const q1 = surf(s, lat); const nl1 = nearestLat(q1[0], q1[2]); if (Math.abs(nl1.lat) < 2.45) { skipped.railSample++; prev = null; continue } }
      const p = profileAt(s); const nx = -p.tz, nz = p.tx
      const gy = smoothY(s)
      const cx = p.x + nx * lat, cz = p.z + nz * lat
      const hw = 0.09
      const cur = [
        [cx + nx * hw, gy + yt, cz + nz * hw], // outer top
        [cx - nx * hw, gy + yt, cz - nz * hw], // inner top
        [cx - nx * hw, gy + yb, cz - nz * hw], // inner bottom
        [cx + nx * hw, gy + yb, cz + nz * hw], // outer bottom
      ]
      if (prev) for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; quad(prev[k], cur[k], cur[k2], prev[k2], k === 0 ? palette.stone : palette.stoneDark) }
      prev = cur
    }
  }
  noteProp('balustrade', (S0 + S1) / 2, lat, { kind: 'rail-run', rails: 2 })
}

// ---------- 2. pines / cypress ----------
function pine(s, lat, h = 4.6, scale = 1) {
  const p = surf(s, lat); const x = p[0], z = p[2], y = p[1] - 0.08
  coneAt(x, y, z, 0.16 * scale, y + h * 0.42, 0.11 * scale, 6, palette.trunk) // trunk
  const tiers = [[0.24, 0.50, 1.15], [0.40, 0.55, 0.95], [0.56, 0.52, 0.72]] // yFrac, radius, heightFrac
  for (const [fy, rr, hh] of tiers) coneAt(x, y + h * fy, z, rr * scale, y + h * (fy + hh * 0.62), 0, 7, fy < 0.3 ? palette.pine2 : palette.pine)
  noteProp('pine', s, lat, { heightM: +(h * scale).toFixed(2), radiusM: +(1.15 * scale).toFixed(2) })
}
function cypress(s, lat, h = 5.0, scale = 1) {
  const p = surf(s, lat); const x = p[0], z = p[2], y = p[1] - 0.08
  coneAt(x, y, z, 0.14 * scale, y + h * 0.18, 0.12 * scale, 6, palette.trunk)
  coneAt(x, y + h * 0.12, z, 0.55 * scale, y + h, 0, 8, palette.cypress)
  noteProp('cypress', s, lat, { heightM: +(h * scale).toFixed(2), radiusM: +(0.55 * scale).toFixed(2) })
}
// ---------- scatter: pines / cypress / rocks over the full 十八盘 (collision-aware: skip if another trail branch is close) ----------
const centerPts = []
for (let i = 0; i < A.s.length; i += 2) centerPts.push([A.s[i], A.x[i], A.z[i]])
function nearOtherBranch(s, x, z, minD) {
  for (const c of centerPts) {
    if (Math.abs(c[0] - s) < 6) continue
    if (Math.hypot(c[1] - x, c[2] - z) < minD) return true
  }
  return false
}
const PINES = [], CYPRESSES = [], ROCKS = []
{
  let side = 1
  for (let ss = 8258.0; ss < S1 - 2; ss += 9.4) {
    const lat = side * (4.5 + 0.9 * hash(ss, 3))
    const p = surf(ss, lat)
    const nlp = nearestLat(p[0], p[2]); if (Math.abs(nlp.lat) > 4.2) PINES.push([+ss.toFixed(1), +lat.toFixed(2), +(4.0 + 1.3 * hash(ss, 7)).toFixed(1)])
    side = -side
  }
  let side2 = -1
  for (let ss = 8262.0; ss < S1 - 2; ss += 12.7) {
    const lat = side2 * (4.6 + 0.8 * hash(ss, 13))
    const p = surf(ss, lat)
    const nlc = nearestLat(p[0], p[2]); if (Math.abs(nlc.lat) > 4.2) CYPRESSES.push([+ss.toFixed(1), +lat.toFixed(2), +(4.2 + 1.0 * hash(ss, 17)).toFixed(1)])
    side2 = -side2
  }
  let kk = 0
  for (let ss = 8254.5; ss < S1 - 1; ss += 6.9) {
    const lat = (kk % 2 ? 1 : -1) * (4.3 + 1.4 * hash(ss, 23))
    const p = surf(ss, lat)
    const nlr = nearestLat(p[0], p[2]); if (Math.abs(nlr.lat) > 4.0) ROCKS.push([+ss.toFixed(1), +lat.toFixed(2), +(0.35 + 0.3 * hash(ss, 29)).toFixed(2)])
    kk++
  }
}
for (const [s, lat, h] of PINES) pine(s, lat, h)
for (const [s, lat, h] of CYPRESSES) cypress(s, lat, h)

// ---------- 3. rocks (jittered icosahedra) ----------
function ico(cx, cy, cz, r, sd, col) {
  const t = (1 + Math.sqrt(5)) / 2
  const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p, i) => { const l = Math.hypot(...p); const j = 0.78 + 0.5 * hash(sd, i); return [cx + p[0] / l * r * j, cy + p[1] / l * r * j * 0.8, cz + p[2] / l * r * j] })
  const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
  for (const [a, b, c] of f) tri(v[a], v[b], v[c], col)
}
ROCKS.forEach(([s, lat, r], k) => {
  const p = surf(s, lat)
  ico(p[0], p[1] + r * 0.35, p[2], r, k + 1, k % 2 ? palette.rock : palette.rock2)
  noteProp('rock', s, lat, { radiusM: r, heightM: +(r * 1.3).toFixed(2) })
})

// ---------- 4. stone steles at the 3 section starts (section label markers) ----------
const STELES = [[8252.6, -3.55, '慢十八盘'], [8472.4, 3.55, '不紧不慢又十八盘'], [8736.7, -3.55, '紧十八盘']]
for (const [ss, lat, label] of STELES) {
  box(ss, lat, -0.25, 0.42, 0.22, 1.35, palette.stone) // slab
  box(ss, lat, 1.02, 0.50, 0.30, 0.10, palette.stoneDark) // cap
  box(ss, lat, -0.25, 0.70, 0.42, 0.22, palette.stoneDark) // plinth
  noteProp('stele', ss, lat, { label, heightM: 1.12 })
}
// ---------- write GLB (single vertex-colour primitive) ----------
const pos = new Float32Array(P), col = new Float32Array(C), ind = new Uint32Array(I)
let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
for (let k = 0; k < pos.length; k += 3) for (let d = 0; d < 3; d++) { if (pos[k + d] < mn[d]) mn[d] = pos[k + d]; if (pos[k + d] > mx[d]) mx[d] = pos[k + d] }
const pb = Buffer.from(pos.buffer), cb = Buffer.from(col.buffer), ib = Buffer.from(ind.buffer)
const bin = Buffer.concat([pb, cb, ib])
const gltf = {
  asset: { version: '2.0', generator: 'shuyou-taishan M11 r3 corridor kit' },
  scene: 0, scenes: [{ nodes: [0] }],
  nodes: [{ name: 'Kit_Shibapan_638m', mesh: 0 }],
  meshes: [{ name: 'kit_shibapan_638m', primitives: [{ attributes: { POSITION: 0, COLOR_0: 1 }, indices: 2, material: 0 }] }],
  materials: [{ name: 'kit_vertex_colour', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.9 }, doubleSided: true }],
  accessors: [
    { bufferView: 0, componentType: 5126, count: pos.length / 3, type: 'VEC3', min: mn.map((v) => +v.toFixed(3)), max: mx.map((v) => +v.toFixed(3)) },
    { bufferView: 1, componentType: 5126, count: col.length / 3, type: 'VEC3' },
    { bufferView: 2, componentType: 5125, count: ind.length, type: 'SCALAR' },
  ],
  bufferViews: [
    { buffer: 0, byteOffset: 0, byteLength: pb.length, target: 34962 },
    { buffer: 0, byteOffset: pb.length, byteLength: cb.length, target: 34962 },
    { buffer: 0, byteOffset: pb.length + cb.length, byteLength: ib.length, target: 34963 },
  ],
  buffers: [{ byteLength: bin.length }],
}
const glbBytes = writeGlb(join(OUT, 'props-shibapan.glb'), gltf, bin)

// ---------- QA: road clear / grounded ----------
let minAbsLat = Infinity
for (const p of props) if (Math.abs(p.lateral) < minAbsLat) minAbsLat = Math.abs(p.lateral)
// check every vertex lateral from centerline: compute min |lateral| via nearest profile row (approx with local tangent)
let vMinAbsLat = Infinity
for (let k = 0; k < pos.length; k += 3) {
  // nearest s by brute force sampling every 4 rows
  let bi = 0, bd = Infinity
  for (let i = 0; i < A.s.length; i += 4) { const d = (A.x[i] - pos[k]) ** 2 + (A.z[i] - pos[k + 2]) ** 2; if (d < bd) { bd = d; bi = i } }
  for (let i = Math.max(0, bi - 4); i < Math.min(A.s.length, bi + 5); i++) { const d = (A.x[i] - pos[k]) ** 2 + (A.z[i] - pos[k + 2]) ** 2; if (d < bd) { bd = d; bi = i } }
  const lat = Math.abs((pos[k] - A.x[bi]) * -A.tz[bi] + (pos[k + 2] - A.z[bi]) * A.tx[bi])
  if (lat < vMinAbsLat) vMinAbsLat = lat
}
let groundedMax = 0
for (const p of props) {
  if (p.kit === 'rock') continue
  const sy = surf(p.s, p.lateral)[1]
  groundedMax = Math.max(groundedMax, Math.abs(p.y - sy))
}
const qa = { ok: vMinAbsLat > 2.3 && groundedMax < 0.35, roadClearMinAbsLateralM: +vMinAbsLat.toFixed(2), groundedMaxOffsetM: +groundedMax.toFixed(2) }
const manifest = {
  supersedes: 'v3/corridor/props-shibapan.glb',
  schemaVersion: 'm11-corridor-props-1.1', generatedAt: new Date().toISOString(),
  glb: 'v3/corridor/props-shibapan.glb', range: { sFrom: S0, sTo: S1, lengthM: +(S1 - S0).toFixed(1) },
  counts: { props: props.length, verts: pos.length / 3, tris: ind.length / 3, glbBytes },
  kit: { balustrade: props.filter((p) => p.kit === 'balustrade').length, pine: props.filter((p) => p.kit === 'pine').length, cypress: props.filter((p) => p.kit === 'cypress').length, rock: props.filter((p) => p.kit === 'rock').length },
  qa,
  skipped,
  skipBalustradeZones: SKIP_BAL_ZONES,
  notes: ['full 十八盘 kit: s 8251.5 -> 8890.1 (638.6 m), 3 sections', 'all props grounded to corridor surface = profile y(s) + crossSectionDy(lateral); post base sunk 0.12 m', 'road stays clear: min |lateral| over all prop verts = ' + qa.roadClearMinAbsLateralM + ' m (road half-width 2.3)', 'balustrade lat = ±2.80 (posts every 1.82 m x 33 + 2 rail beams); pines/cypress at |lat| 4.5-5.7; rocks 4.4-5.9', 'viewer: /v3/corridor/viewer.html?s0=8251.5&s1=8890.1&kit=1&props=shibapan (add &zoom=0.25 for close-up); supersedes props-shibapan.glb'],
  props,
}
writeFileSync(join(OUT, 'props-shibapan.json'), JSON.stringify(manifest, null, 1))
console.log('props written', JSON.stringify(manifest.counts), JSON.stringify(manifest.kit), JSON.stringify(qa))
