/**
 * M11 r6: corridor-rest environment scatter + 云步桥 bridge example.
 * Range: all of the 10.41 km corridor EXCEPT street 1600–1910 and 十八盘 8251–8890.
 * Trees (pine/cypress/broadleaf) >4.2 m from centerline, rocks >3.5 m, low stone parapets in steep zones,
 * plus a stone arch bridge sample at 云步桥 (s 7356.4–7368.6; official 12.2 m × 4.35 m, span 11.8 m).
 * All grounded on the corridor surface; lane |lat|<=2.3 stays clear. NOT wired to runtime.
 * Output: public/v3/corridor/props-corridor-rest.glb + props-corridor-rest.json
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeGlb } from '../v2/world-assets/glb.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT = join(ROOT, 'public/v3/corridor')
const prof = JSON.parse(readFileSync(join(OUT, 'profile.json'), 'utf8'))
const A = prof.arrays, LATS = prof.lats, DY = prof.crossSectionDy, L = prof.lengthM
const RANGES = [[0, 1600], [1910, 8251.5], [8890.1, 10412.2]]
const inRest = (s) => RANGES.some(([a, b]) => s >= a && s <= b)

function rowIdx(s) { let lo = 0, hi = A.s.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A.s[m] <= s) lo = m; else hi = m } return [lo, hi] }
function profileAt(s) { const [i0, i1] = rowIdx(s); const t = Math.max(0, Math.min(1, (s - A.s[i0]) / (A.s[i1] - A.s[i0] || 1))); return { x: A.x[i0] + (A.x[i1] - A.x[i0]) * t, z: A.z[i0] + (A.z[i1] - A.z[i0]) * t, y: A.y[i0] + (A.y[i1] - A.y[i0]) * t, tx: A.tx[i0], tz: A.tz[i0] } }
function dyAt(lat) { const a = Math.abs(lat); for (let j = 1; j < LATS.length; j++) { if (a <= Math.abs(LATS[j])) { const t = (a - Math.abs(LATS[j - 1])) / (Math.abs(LATS[j]) - Math.abs(LATS[j - 1]) || 1); return DY[j - 1] + (DY[j] - DY[j - 1]) * t } } return DY[DY.length - 1] }
function surf(s, lat) { const p = profileAt(s); const nx = -p.tz, nz = p.tx; return [p.x + nx * lat, p.y + dyAt(lat), p.z + nz * lat] }
function smoothY(s) { return (surf(s - 0.35, 0)[1] + surf(s, 0)[1] + surf(s + 0.35, 0)[1]) / 3 }
function otherBranchDist(s, x, z) { let md = Infinity; for (let i = 0; i < A.s.length; i += 2) { if (Math.abs(A.s[i] - s) < 8) continue; const d = Math.hypot(A.x[i] - x, A.z[i] - z); if (d < md) md = d } return md }
function nearestLat(x, z) { let bi = 0, bd = Infinity; for (let i = 0; i < A.s.length; i += 4) { const d = (A.x[i] - x) ** 2 + (A.z[i] - z) ** 2; if (d < bd) { bd = d; bi = i } } for (let i = Math.max(0, bi - 4); i < Math.min(A.s.length, bi + 5); i++) { const d = (A.x[i] - x) ** 2 + (A.z[i] - z) ** 2; if (d < bd) { bd = d; bi = i } } return { lat: (x - A.x[bi]) * -A.tz[bi] + (z - A.z[bi]) * A.tx[bi], dist: Math.sqrt(bd), s: A.s[bi] } }

// --- geometry builders (vertex colour)
const P = [], C = [], I = []
const palette = { stone: [0.72, 0.70, 0.65], stoneDark: [0.60, 0.58, 0.54], trunk: [0.30, 0.23, 0.16], pine: [0.16, 0.32, 0.18], pine2: [0.20, 0.38, 0.21], cypress: [0.12, 0.24, 0.15], broad: [0.24, 0.36, 0.17], broad2: [0.30, 0.42, 0.20], rock: [0.47, 0.46, 0.42], rock2: [0.40, 0.39, 0.35] }
function hash(a, b) { const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return x - Math.floor(x) }
function addVert(p, c) { P.push(p[0], p[1], p[2]); C.push(c[0], c[1], c[2]); return P.length / 3 - 1 }
function quad(a, b, c, d, col) { const i0 = addVert(a, col), i1 = addVert(b, col), i2 = addVert(c, col), i3 = addVert(d, col); I.push(i0, i1, i2, i0, i2, i3) }
function tri(a, b, c, col) { const i0 = addVert(a, col), i1 = addVert(b, col), i2 = addVert(c, col); I.push(i0, i1, i2) }
function box(s, lat, y0, along, across, h, col) {
  const p = profileAt(s), nx = -p.tz, nz = p.tx, cx = p.x + nx * lat, cz = p.z + nz * lat, cy = surf(s, lat)[1]
  const corners = []
  for (const da of [-1, 1]) for (const dc of [-1, 1]) for (const dy of [0, 1]) corners.push([cx + p.tx * da * along / 2 + nx * dc * across / 2, cy + y0 + dy * h, cz + p.tz * da * along / 2 + nz * dc * across / 2])
  const cf = (da, dc, dy) => corners[((da + 1) >> 1) * 4 + ((dc + 1) >> 1) * 2 + dy]
  quad(cf(-1, -1, 1), cf(1, -1, 1), cf(1, 1, 1), cf(-1, 1, 1), col); quad(cf(-1, -1, 0), cf(-1, 1, 0), cf(1, 1, 0), cf(1, -1, 0), col)
  quad(cf(-1, -1, 0), cf(-1, -1, 1), cf(1, -1, 1), cf(1, -1, 0), col); quad(cf(-1, 1, 0), cf(1, 1, 0), cf(1, 1, 1), cf(-1, 1, 1), col)
  quad(cf(-1, -1, 0), cf(-1, 1, 0), cf(-1, 1, 1), cf(-1, -1, 1), col); quad(cf(1, -1, 0), cf(1, -1, 1), cf(1, 1, 1), cf(1, 1, 0), col)
}
function coneAt(x, y0, z, r0, y1, r1, sides, col, cap = true) {
  const ring0 = [], ring1 = []
  for (let k = 0; k < sides; k++) { const a = (k / sides) * Math.PI * 2; ring0.push([x + Math.cos(a) * r0, y0, z + Math.sin(a) * r0]); if (r1 > 0) ring1.push([x + Math.cos(a) * r1, y1, z + Math.sin(a) * r1]) }
  for (let k = 0; k < sides; k++) { const a = ring0[k], b = ring0[(k + 1) % sides]; if (r1 > 0) quad(a, b, ring1[(k + 1) % sides], ring1[k], col); else tri(a, b, [x, y1, z], col) }
  if (cap) for (let k = 1; k < sides - 1; k++) tri(ring0[0], ring0[k], ring0[k + 1], col)
}
function ico(cx, cy, cz, r, sd, col) {
  const t = (1 + Math.sqrt(5)) / 2
  const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p, i) => { const l = Math.hypot(...p); const j = 0.78 + 0.5 * hash(sd, i); return [cx + p[0] / l * r * j, cy + p[1] / l * r * j * 0.8, cz + p[2] / l * r * j] })
  const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
  for (const [a, b, c] of f) tri(v[a], v[b], v[c], col)
}

const props = []
function noteProp(kit, s, lat, extra = {}) { const p = surf(s, lat); props.push({ id: kit + '-' + props.length, kit, s: +s.toFixed(2), lateral: +lat.toFixed(2), x: +p[0].toFixed(2), y: +p[1].toFixed(2), z: +p[2].toFixed(2), ...extra }) }
const skipped = { tree: 0, rock: 0 }

// --- 1. trees
function pine(s, lat, h, scale = 1) { const p = surf(s, lat), x = p[0], z = p[2], y = p[1] - 0.08; coneAt(x, y, z, 0.16 * scale, y + h * 0.42, 0.11 * scale, 6, palette.trunk); for (const [fy, rr, hh] of [[0.24, 0.50, 1.15], [0.40, 0.55, 0.95], [0.56, 0.52, 0.72]]) coneAt(x, y + h * fy, z, rr * scale, y + h * (fy + hh * 0.62), 0, 7, fy < 0.3 ? palette.pine2 : palette.pine); noteProp('pine', s, lat, { heightM: +(h * scale).toFixed(1) }) }
function cypress(s, lat, h, scale = 1) { const p = surf(s, lat), x = p[0], z = p[2], y = p[1] - 0.08; coneAt(x, y, z, 0.14 * scale, y + h * 0.18, 0.12 * scale, 6, palette.trunk); coneAt(x, y + h * 0.12, z, 0.55 * scale, y + h, 0, 8, palette.cypress); noteProp('cypress', s, lat, { heightM: +(h * scale).toFixed(1) }) }
function broadleaf(s, lat, h, scale = 1) {
  const p = surf(s, lat), x = p[0], z = p[2], y = p[1] - 0.08
  coneAt(x, y, z, 0.17 * scale, y + h * 0.45, 0.10 * scale, 6, palette.trunk)
  ico(x, y + h * 0.62, z, 1.25 * scale, s * 0.37, palette.broad)
  ico(x + 0.8 * scale, y + h * 0.72, z + 0.3 * scale, 0.95 * scale, s * 0.53, palette.broad2)
  ico(x - 0.7 * scale, y + h * 0.68, z - 0.4 * scale, 0.9 * scale, s * 0.71, palette.broad)
  noteProp('broadleaf', s, lat, { heightM: +(h * scale).toFixed(1) })
}
function tryTree(s, lat, kind) {
  if (s > 7600 && s < 7660) { skipped.tree++; return } // 朝阳洞 hairpin: another branch close by
  const p = surf(s, lat); const nl = nearestLat(p[0], p[2])
  const minLat = kind === 'broadleaf' ? 5.6 : 4.2
  if (Math.abs(nl.lat) <= minLat || Math.abs(lat) <= minLat) { skipped.tree++; return }
  if (otherBranchDist(s, p[0], p[2]) <= 5.0) { skipped.tree++; return }
  const h = 4.0 + 1.5 * hash(s, kind === 'pine' ? 7 : kind === 'cypress' ? 11 : 13)
  if (kind === 'pine') pine(s, lat, h); else if (kind === 'cypress') cypress(s, lat, h); else broadleaf(s, lat, h)
}
{
  let k = 0
  for (const [r0, r1] of RANGES) {
    for (let s = r0 + 3; s < r1 - 3; s += 12.8, k++) { const lat = (k % 2 ? 1 : -1) * (4.5 + 1.6 * hash(s, 3)); tryTree(s, lat, 'pine') }
    for (let s = r0 + 9; s < r1 - 3; s += 19.1, k++) { const lat = (k % 2 ? 1 : -1) * (4.6 + 1.3 * hash(s, 5)); tryTree(s, lat, 'cypress') }
    for (let s = r0 + 6; s < r1 - 3; s += 16.3, k++) { const lat = (k % 2 ? 1 : -1) * (4.4 + 1.7 * hash(s, 9)); tryTree(s, lat, 'broadleaf') }
  }
}

// --- 2. rocks
{
  let k = 0
  for (const [r0, r1] of RANGES) for (let s = r0 + 7; s < r1 - 3; s += 14.7, k++) {
    if (s > 7600 && s < 7660) { skipped.rock++; continue }
    const lat = (k % 2 ? 1 : -1) * (3.9 + 1.8 * hash(s, 23)); const p = surf(s, lat); const nl = nearestLat(p[0], p[2])
    if (Math.abs(nl.lat) <= 3.6 || Math.abs(lat) <= 3.6) { skipped.rock++; continue }
    if (otherBranchDist(s, p[0], p[2]) <= 5.0) { skipped.rock++; continue }
    const r = 0.35 + 0.3 * hash(s, 29); ico(p[0], p[1] + r * 0.35, p[2], r, k + 1, k % 2 ? palette.rock : palette.rock2)
    noteProp('rock', s, lat, { radiusM: +r.toFixed(2) })
  }
}

// --- 3. low parapet rails in steep zones (|grade| >= 20% over 20 m), both sides, skip bridge span
const zones = []
{
  let cur = null
  for (let s = 0; s < L; s += 10) {
    if (!inRest(s)) { if (cur) { zones.push(cur); cur = null } continue }
    const g = (profileAt(Math.min(L, s + 20)).y - profileAt(s).y) / 20
    if (Math.abs(g) >= 0.2) { if (!cur) cur = { s0: s, s1: s + 20 }; else cur.s1 = s + 20 } else if (cur) { zones.push(cur); cur = null }
  }
  if (cur) zones.push(cur)
}
const BRIDGE = { s0: 7356.4, s1: 7368.6 }
const railZones = zones.filter((z) => z.s1 - z.s0 >= 16 && !(z.s0 < BRIDGE.s1 + 2 && z.s1 > BRIDGE.s0 - 2))
function railsRun(s0, s1, lat) {
  for (let s = s0; s <= s1; s += 3.2) { box(s, lat, -0.12, 0.26, 0.26, 0.86, palette.stone); box(s, lat, 0.74, 0.32, 0.32, 0.10, palette.stoneDark); noteProp('rail', s, lat, { kind: 'post' }) }
  const step = 0.8
  let prev = null
  for (let s = s0; s <= s1 + 1e-6; s += step) {
    const p = profileAt(s), nx = -p.tz, nz = p.tx, gy = smoothY(s), cx = p.x + nx * lat, cz = p.z + nz * lat, hw = 0.10
    const cur = [[cx + nx * hw, gy + 0.90, cz + nz * hw], [cx - nx * hw, gy + 0.90, cz - nz * hw], [cx - nx * hw, gy + 0.40, cz - nz * hw], [cx + nx * hw, gy + 0.40, cz + nz * hw]]
    if (prev) for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; quad(prev[k], cur[k], cur[k2], prev[k2], k === 0 ? palette.stone : palette.stoneDark) }
    prev = cur
  }
  noteProp('rail', (s0 + s1) / 2, lat, { kind: 'run', fromM: +s0.toFixed(1), toM: +s1.toFixed(1) })
}
let railM = 0
const railRuns = []
for (const z of railZones) for (const side of [-1, 1]) {
  const lat = side * 2.8
  let runStart = null, lastSafe = null
  for (let s = z.s0; s <= z.s1 + 1e-6; s += 0.8) {
    const p = surf(s, lat); const nl = nearestLat(p[0], p[2])
    const safe = Math.abs(nl.lat) >= 2.62 && otherBranchDist(s, p[0], p[2]) > 4.0
    if (safe) { if (runStart === null) runStart = s; lastSafe = s }
    else if (runStart !== null) {
      if (lastSafe - runStart >= 8) { railRuns.push([+runStart.toFixed(1), +lastSafe.toFixed(1)]); railsRun(runStart, lastSafe, lat); railM += lastSafe - runStart }
      runStart = null
    }
  }
  if (runStart !== null && lastSafe - runStart >= 8) { railRuns.push([+runStart.toFixed(1), +lastSafe.toFixed(1)]); railsRun(runStart, lastSafe, lat); railM += lastSafe - runStart }
}

// --- 4. 云步桥 bridge example (s 7356.4–7368.6; official 12.2 m × 4.35 m, single span 11.8 m)
{
  const b = BRIDGE, mid = (b.s0 + b.s1) / 2
  const deck = (s) => profileAt(s).y
  const springY = deck(b.s0) - 3.0, crownY = deck(mid) - 0.45
  const archY = (t) => springY + (crownY - springY) * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2))
  const N = 48
  for (const side of [-1, 1]) {
    const lat = side * 2.45
    // spandrel wall: arch curve -> deck underside
    let prev = null
    for (let k = 0; k <= N; k++) {
      const t = k / N, s = b.s0 + (b.s1 - b.s0) * t
      const p = profileAt(s), nx = -p.tz, nz = p.tx
      const x = p.x + nx * lat, z = p.z + nz * lat
      const curTop = [x, deck(s) - 0.03, z], curBot = [x, archY(t), z]
      if (prev) quad(prev[0], curTop, prev[1], curBot, palette.stoneDark) // note: order only affects winding (doubleSided material)
      prev = [curTop, curBot]
    }
    // vault intrados: strip across the opening (lat -2.32..2.32) at archY
    prev = null
    for (let k = 0; k <= N; k++) {
      const t = k / N, s = b.s0 + (b.s1 - b.s0) * t
      const p = profileAt(s), nx = -p.tz, nz = p.tx
      const cur = [[p.x - nx * 2.45, archY(t), p.z - nz * 2.45], [p.x + nx * 2.45, archY(t), p.z + nz * 2.45]]
      if (prev) quad(prev[0], prev[1], cur[1], cur[0], palette.stoneDark)
      prev = cur
    }
    // bridge parapets (higher, denser) at lat ±2.42
    for (let s = b.s0 + 0.5; s <= b.s1 - 0.3; s += 1.82) { box(s, side * 2.52, -0.1, 0.24, 0.24, 1.05, palette.stone); box(s, side * 2.52, 0.95, 0.30, 0.30, 0.10, palette.stoneDark); noteProp('bridge-parapet', s, side * 2.52, { kind: 'post' }) }
    let pr = null
    for (let s = b.s0 + 0.2; s <= b.s1 - 0.2 + 1e-6; s += 0.45) {
      const p = profileAt(s), nx = -p.tz, nz = p.tx, gy = smoothY(s), cx = p.x + nx * side * 2.52, cz = p.z + nz * side * 2.52, hw = 0.09
      const cur = [[cx + nx * hw, gy + 1.0, cz + nz * hw], [cx - nx * hw, gy + 1.0, cz - nz * hw], [cx - nx * hw, gy + 0.82, cz - nz * hw], [cx + nx * hw, gy + 0.82, cz + nz * hw]]
      if (pr) for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; quad(pr[k], cur[k], cur[k2], pr[k2], k === 0 ? palette.stone : palette.stoneDark) }
      pr = cur
    }
  }
  // abutments / wing walls at both ends (visual blocks under parapets)
  for (const [sa, sb] of [[b.s0 - 1.8, b.s0], [b.s1, b.s1 + 1.8]]) for (const side of [-1, 1]) {
    box((sa + sb) / 2, side * 2.62, -3.2, Math.abs(sb - sa), 0.55, 3.2, palette.stoneDark)
  }
  noteProp('bridge', mid, 0, { id: 'yunbuqiao-bridge', sFrom: b.s0, sTo: b.s1, lengthM: +(b.s1 - b.s0).toFixed(1), widthM: 4.35, spanM: 11.8, springY: +springY.toFixed(2), crownY: +crownY.toFixed(2), archRiseM: +(crownY - springY).toFixed(2) })
}

// --- write GLB
const pos = new Float32Array(P), col = new Float32Array(C), ind = new Uint32Array(I)
let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
for (let k = 0; k < pos.length; k += 3) for (let d = 0; d < 3; d++) { if (pos[k + d] < mn[d]) mn[d] = pos[k + d]; if (pos[k + d] > mx[d]) mx[d] = pos[k + d] }
const pb = Buffer.from(pos.buffer), cb = Buffer.from(col.buffer), ib = Buffer.from(ind.buffer)
const bin = Buffer.concat([pb, cb, ib])
const gltf = {
  asset: { version: '2.0', generator: 'shuyou-taishan M11 r6 corridor-rest kit' },
  scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'Kit_Corridor_Rest', mesh: 0 }],
  meshes: [{ name: 'kit_corridor_rest', primitives: [{ attributes: { POSITION: 0, COLOR_0: 1 }, indices: 2, material: 0 }] }],
  materials: [{ name: 'kit_vertex_colour', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.9 }, doubleSided: true }],
  accessors: [
    { bufferView: 0, componentType: 5126, count: pos.length / 3, type: 'VEC3', min: mn.map((v) => +v.toFixed(3)), max: mx.map((v) => +v.toFixed(3)) },
    { bufferView: 1, componentType: 5126, count: col.length / 3, type: 'VEC3' },
    { bufferView: 2, componentType: 5125, count: ind.length, type: 'SCALAR' },
  ],
  bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pb.length, target: 34962 }, { buffer: 0, byteOffset: pb.length, byteLength: cb.length, target: 34962 }, { buffer: 0, byteOffset: pb.length + cb.length, byteLength: ib.length, target: 34963 }],
  buffers: [{ byteLength: bin.length }],
}
const glbBytes = writeGlb(join(OUT, 'props-corridor-rest.glb'), gltf, bin)

// --- QA
let vMinAbsLat = Infinity
for (let k = 0; k < pos.length; k += 3) {
  let bi = 0, bd = Infinity
  for (let i = 0; i < A.s.length; i += 4) { const d = (A.x[i] - pos[k]) ** 2 + (A.z[i] - pos[k + 2]) ** 2; if (d < bd) { bd = d; bi = i } }
  for (let i = Math.max(0, bi - 4); i < Math.min(A.s.length, bi + 5); i++) { const d = (A.x[i] - pos[k]) ** 2 + (A.z[i] - pos[k + 2]) ** 2; if (d < bd) { bd = d; bi = i } }
  const lat = Math.abs((pos[k] - A.x[bi]) * -A.tz[bi] + (pos[k + 2] - A.z[bi]) * A.tx[bi])
  if (lat < vMinAbsLat) vMinAbsLat = lat
}
const kitCounts = {}
for (const p of props) kitCounts[p.kit] = (kitCounts[p.kit] || 0) + 1
const qa = { ok: vMinAbsLat > 2.3, roadClearMinAbsLateralM: +vMinAbsLat.toFixed(2), props: props.length, verts: pos.length / 3, tris: ind.length / 3, glbBytes }
const manifest = {
  schemaVersion: 'm11-corridor-props-rest-1.0', generatedAt: new Date().toISOString(),
  glb: 'v3/corridor/props-corridor-rest.glb', range: { ranges: RANGES, lengthM: RANGES.reduce((a, [x, y]) => a + y - x, 0), excluded: [[1600, 1910], [8251.5, 8890.1]] },
  counts: { props: props.length, verts: pos.length / 3, tris: ind.length / 3, glbBytes }, kit: kitCounts, skipped,
  railZones: railZones.map((z) => ({ fromM: +z.s0.toFixed(0), toM: +z.s1.toFixed(0), lengthM: z.s1 - z.s0 })), railRuns, railTotalM: +railM.toFixed(0),
  bridge: { id: 'yunbuqiao-bridge', name: '云步桥示例', sFrom: BRIDGE.s0, sTo: BRIDGE.s1, lengthM: 12.2, widthM: 4.35, spanM: 11.8, note: 'deck = corridor mesh; added parapets, spandrel walls, barrel-vault intrados, abutments; official 桥长12.2m 宽4.35m 单孔跨度11.8m' },
  qa,
  notes: ['trees: pine every ~12.8 m, cypress ~19.1 m, broadleaf ~16.3 m, alternating sides, |lat| 4.4-6.2; rocks ~14.7 m |lat| 3.9-5.7', 'rail: low stone parapet (top 0.90, thickness 0.20) with posts every 3.2 m in |grade|>=20% zones (both sides), |lat|=2.8', 'all anchored to corridor surf = profile y(s)+crossSectionDy(lateral)', 'viewer: props-rest-viewer.html?s0=7340&s1=7395 (bridge) or ?s0=5000&s1=5100'],
  props,
}
writeFileSync(join(OUT, 'props-corridor-rest.json'), JSON.stringify(manifest, null, 1))
console.log('corridor-rest:', JSON.stringify(manifest.counts), JSON.stringify(kitCounts), 'skipped', JSON.stringify(skipped), 'railZones', railZones.length, 'railM', railM.toFixed(0), 'qa', JSON.stringify(qa))
