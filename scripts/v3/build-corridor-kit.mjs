/**
 * M11 r3: 60 m 慢十八盘 environment kit (stone balustrades + pines/cypress + rocks) for the corridor spike.
 * Props are generated in world coordinates from public/v3/corridor/profile.json and kept OFF the 4.6 m road
 * (|lateral| >= ~2.48), grounded on the corridor surface (profile y + crossSectionDy).
 * Output: public/v3/corridor/props-man18-60m.glb (+ props-man18-60m.json manifest with transforms).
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
const S0 = 8251.5, S1 = 8311.5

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
  props.push({ id: kit + '-' + props.length, kit, s: +s.toFixed(2), lateral: +lat.toFixed(2), x: +p[0].toFixed(2), y: +p[1].toFixed(2), z: +p[2].toFixed(2), ...extra })
}

// ---------- 1. stone balustrades (both sides of the steps) ----------
const BAL_LAT = 2.80
for (const side of [-1, 1]) {
  const lat = side * BAL_LAT
  // posts every ~1.82 m (33 per side) + rail top/bottom
  const postS = []
  for (let s = S0 + 0.45; s <= S1 - 0.2; s += 1.82) postS.push(s)
  postS.push(S1 - 0.25)
  for (const s of postS) {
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
const PINES = [[8257.0, -4.9, 4.8], [8266.5, 5.2, 4.2], [8276.5, -5.3, 5.1], [8287.5, 4.7, 4.0], [8297.5, -5.1, 4.9], [8306.0, 5.5, 4.4]]
const CYPRESSES = [[8261.5, 5.7, 4.6], [8271.0, -4.5, 5.2], [8282.0, 5.4, 4.8], [8292.5, -5.5, 5.0], [8302.5, 4.9, 4.4]]
for (const [s, lat, h] of PINES) pine(s, lat, h)
for (const [s, lat, h] of CYPRESSES) cypress(s, lat, h)

// ---------- 3. rocks (jittered icosahedra) ----------
function ico(cx, cy, cz, r, sd, col) {
  const t = (1 + Math.sqrt(5)) / 2
  const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p, i) => { const l = Math.hypot(...p); const j = 0.78 + 0.5 * hash(sd, i); return [cx + p[0] / l * r * j, cy + p[1] / l * r * j * 0.8, cz + p[2] / l * r * j] })
  const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
  for (const [a, b, c] of f) tri(v[a], v[b], v[c], col)
}
const ROCKS = [[8254.5, -5.4, 0.55], [8259.0, 4.4, 0.42], [8264.0, -4.6, 0.5], [8269.5, 5.9, 0.6], [8274.0, 4.5, 0.35], [8279.0, -4.4, 0.5], [8284.5, 5.8, 0.45], [8290.0, -4.8, 0.6], [8295.5, 5.0, 0.4], [8301.0, -5.7, 0.5], [8305.0, 4.6, 0.45], [8309.5, -4.5, 0.4]]
ROCKS.forEach(([s, lat, r], k) => {
  const p = surf(s, lat)
  ico(p[0], p[1] + r * 0.35, p[2], r, k + 1, k % 2 ? palette.rock : palette.rock2)
  noteProp('rock', s, lat, { radiusM: r, heightM: +(r * 1.3).toFixed(2) })
})

// ---------- write GLB (single vertex-colour primitive) ----------
const pos = new Float32Array(P), col = new Float32Array(C), ind = new Uint32Array(I)
let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
for (let k = 0; k < pos.length; k += 3) for (let d = 0; d < 3; d++) { if (pos[k + d] < mn[d]) mn[d] = pos[k + d]; if (pos[k + d] > mx[d]) mx[d] = pos[k + d] }
const pb = Buffer.from(pos.buffer), cb = Buffer.from(col.buffer), ib = Buffer.from(ind.buffer)
const bin = Buffer.concat([pb, cb, ib])
const gltf = {
  asset: { version: '2.0', generator: 'shuyou-taishan M11 r3 corridor kit' },
  scene: 0, scenes: [{ nodes: [0] }],
  nodes: [{ name: 'Kit_Man18_60m', mesh: 0 }],
  meshes: [{ name: 'kit_man18_60m', primitives: [{ attributes: { POSITION: 0, COLOR_0: 1 }, indices: 2, material: 0 }] }],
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
const glbBytes = writeGlb(join(OUT, 'props-man18-60m.glb'), gltf, bin)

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
  schemaVersion: 'm11-corridor-props-1.0', generatedAt: new Date().toISOString(),
  glb: 'v3/corridor/props-man18-60m.glb', range: { sFrom: S0, sTo: S1, lengthM: 60 },
  counts: { props: props.length, verts: pos.length / 3, tris: ind.length / 3, glbBytes },
  kit: { balustrade: props.filter((p) => p.kit === 'balustrade').length, pine: props.filter((p) => p.kit === 'pine').length, cypress: props.filter((p) => p.kit === 'cypress').length, rock: props.filter((p) => p.kit === 'rock').length },
  qa,
  notes: ['all props grounded to corridor surface = profile y(s) + crossSectionDy(lateral); post base sunk 0.12 m', 'road stays clear: min |lateral| over all prop verts = ' + qa.roadClearMinAbsLateralM + ' m (road half-width 2.3)', 'balustrade lat = ±2.80 (posts every 1.82 m x 33 + 2 rail beams); pines/cypress at |lat| 4.5-5.7; rocks 4.4-5.9', 'viewer: /v3/corridor/viewer.html?s0=8251.5&s1=8311.5&kit=1 (add &zoom=0.5 for close-up)'],
  props,
}
writeFileSync(join(OUT, 'props-man18-60m.json'), JSON.stringify(manifest, null, 1))
console.log('props written', JSON.stringify(manifest.counts), JSON.stringify(manifest.kit), JSON.stringify(qa))
