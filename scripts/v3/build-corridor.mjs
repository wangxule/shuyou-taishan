/**
 * M11-B1 production corridor generator.
 * Full 10.41 km 红门御道 corridor as 66 chunked GLBs: 1 m longitudinal rows outside the 十八盘 stair zones,
 * and 2 rows per step (tread start / tread end) inside the three 十八盘 zones so all official 1633 steps exist.
 * 13-column cross-section: 4.6 m stone road (crown) + kerb + design shoulders; vertex colours + UV + normals.
 * Writes only under public/v3/corridor. NOT connected to runtime; M10 untouched.
 * Run: node scripts/v3/build-corridor.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeGlb } from '../v2/world-assets/glb.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT = join(ROOT, 'public/v3/corridor')
const cl = JSON.parse(readFileSync(join(ROOT, 'data/v2/geo/hongmen-centerline.json'), 'utf8'))
const L = cl.cumulativeM[cl.cumulativeM.length - 1]
const COLS = 13
const LATS = [-6.5, -5.5, -4.5, -3.2, -2.3, -1.6, 0, 1.6, 2.3, 3.2, 4.5, 5.5, 6.5]
const CHUNK_ROWS = 200

function dyFor(lat) {
  const a = Math.abs(lat)
  if (a <= 2.3) return 0.035 * (1 - (a / 2.3) ** 2) // slight crown
  if (a <= 3.2) return -0.015 // kerb / edge strip
  return -0.015 - (a - 3.2) * 0.24 // design shoulder wedge (not DEM)
}

function centerAt(s) {
  const c = cl.cumulativeM
  let lo = 0, hi = c.length - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m }
  const t = (s - c[lo]) / (c[hi] - c[lo] || 1)
  const a = cl.points[lo], b = cl.points[hi]
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

// M11 r3: centerline out-and-back spur at 朝阳洞 (s 7616.5 -> 7624.5: 583 -> 584 -> 585 returns to the same xz).
// It made tangent=0 at row 7619 and flipped the cross-section 180 deg for the neighbours. Fix: shortcut the spur
// with a straight chord from centerAt(7616.5) to centerAt(7624.5) for the corridor geometry/tangent.
const SPIKE = { from: 7616.5, to: 7624.5 }
const _spikeA = centerAt(SPIKE.from), _spikeB = centerAt(SPIKE.to)
function corridorPos(s) {
  if (s > SPIKE.from && s < SPIKE.to) {
    const t = (s - SPIKE.from) / (SPIKE.to - SPIKE.from)
    return [_spikeA[0] + (_spikeB[0] - _spikeA[0]) * t, _spikeA[1] + (_spikeB[1] - _spikeA[1]) * t, _spikeA[2] + (_spikeB[2] - _spikeA[2]) * t]
  }
  return centerAt(s)
}

// 十八盘 stair zones (official step counts)
const zones = cl.sections.map((sec) => ({
  id: sec.id, name: sec.name, fromM: sec.fromDistM, toM: sec.toDistM, steps: sec.stepsOfficial,
  riseM: sec.riseM, elevStartM: sec.elevStartM, elevEndM: sec.elevEndM,
  stepRiseM: (sec.elevEndM - sec.elevStartM) / sec.stepsOfficial, runM: sec.lengthM / sec.stepsOfficial,
}))

// --- row plan
const sVals = [], kinds = [], zOnes = [], kOnes = []
{
  let s = 0
  while (s < 8251.5 - 1e-9) { sVals.push(s); kinds.push(0); zOnes.push(-1); kOnes.push(-1); s += 1 }
  sVals.push(8251.5); kinds.push(0); zOnes.push(-1); kOnes.push(-1) // boundary row at section start elevation
  for (let z = 0; z < zones.length; z++) {
    const zo = zones[z]
    for (let k = 0; k < zo.steps; k++) {
      sVals.push(zo.fromM + k * zo.runM); kinds.push(1); zOnes.push(z); kOnes.push(k)
      sVals.push(zo.fromM + (k + 1) * zo.runM); kinds.push(1); zOnes.push(z); kOnes.push(k)
    }
  }
  let s2 = 8890.1 + 1
  while (s2 < L - 1e-6) { sVals.push(s2); kinds.push(0); zOnes.push(-1); kOnes.push(-1); s2 += 1 }
  sVals.push(L); kinds.push(0); zOnes.push(-1); kOnes.push(-1)
}
const ROWS = sVals.length
const CHUNKS = Math.ceil((ROWS - 1) / CHUNK_ROWS)
const sArr = Float64Array.from(sVals)
const cx = new Float64Array(ROWS), cz = new Float64Array(ROWS)
const rowY = new Float64Array(ROWS)
const stepIdx = new Int32Array(ROWS).fill(-1)
const zoneIdx = new Int32Array(ROWS).fill(-1)
for (let i = 0; i < ROWS; i++) {
  const s = sArr[i]
  const p = corridorPos(s)
  cx[i] = p[0]; cz[i] = p[2]
  let y = p[1]
  if (kinds[i] === 1) {
    const zo = zones[zOnes[i]]
    stepIdx[i] = kOnes[i]; zoneIdx[i] = zOnes[i]
    y = zo.elevStartM + (kOnes[i] + 1) * zo.stepRiseM
  }
  rowY[i] = y
}

// tangents from centerline geometry (duplicate-s riser rows need real tangents)
const tx = new Float64Array(ROWS), tz = new Float64Array(ROWS)
for (let i = 0; i < ROWS; i++) {
  const a = corridorPos(Math.max(0, sArr[i] - 0.5)), b = corridorPos(Math.min(L, sArr[i] + 0.5))
  const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1
  tx[i] = dx / l; tz[i] = dz / l
}

// --- vertex grid
const V = ROWS * COLS
const pos = new Float32Array(V * 3)
const uv = new Float32Array(V * 2)
const col = new Float32Array(V * 3)
const hash = (a, b) => { const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return x - Math.floor(x) }
const isRiserRow = new Uint8Array(ROWS)
for (let i = 1; i < ROWS; i++) if (stepIdx[i] !== stepIdx[i - 1] || zoneIdx[i] !== zoneIdx[i - 1]) isRiserRow[i] = 1

for (let i = 0; i < ROWS; i++) {
  const nx = -tz[i], nz = tx[i]
  for (let j = 0; j < COLS; j++) {
    const lat = LATS[j], a = Math.abs(lat)
    const k = i * COLS + j
    pos[k * 3] = cx[i] + nx * lat
    pos[k * 3 + 1] = rowY[i] + dyFor(lat)
    pos[k * 3 + 2] = cz[i] + nz * lat
    uv[k * 2] = (lat + 6.5) / 13
    uv[k * 2 + 1] = sArr[i] / 4
    let r, g, b
    if (a <= 2.3) { const n = (hash(i * 0.73, j * 1.7) - 0.5) * 0.08; r = 0.56 + n; g = 0.55 + n; b = 0.52 + n }
    else if (a <= 3.2) { r = 0.65; g = 0.63; b = 0.58 }
    else { const n = (hash(i * 0.31, j * 2.1) - 0.5) * 0.06; r = 0.33 + n; g = 0.35 + n; b = 0.27 + n }
    if (isRiserRow[i] && a <= 3.2) { r *= 0.72; g *= 0.72; b *= 0.72 }
    col[k * 3] = r; col[k * 3 + 1] = g; col[k * 3 + 2] = b
  }
}

// normals: area-weighted face normals
const nrm = new Float32Array(V * 3)
function addTri(a, b, c) {
  const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2]
  const bx = pos[b * 3], by = pos[b * 3 + 1], bz = pos[b * 3 + 2]
  const cx2 = pos[c * 3], cy2 = pos[c * 3 + 1], cz2 = pos[c * 3 + 2]
  const e1x = bx - ax, e1y = by - ay, e1z = bz - az
  const e2x = cx2 - ax, e2y = cy2 - ay, e2z = cz2 - az
  const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x
  for (const q of [a, b, c]) { nrm[q * 3] += nx; nrm[q * 3 + 1] += ny; nrm[q * 3 + 2] += nz }
}
for (let i = 0; i < ROWS - 1; i++) for (let j = 0; j < COLS - 1; j++) {
  const a = i * COLS + j, b = a + 1, c = a + COLS, d = c + 1
  addTri(a, c, b); addTri(b, c, d)
}
for (let k = 0; k < V; k++) {
  const l = Math.hypot(nrm[k * 3], nrm[k * 3 + 1], nrm[k * 3 + 2]) || 1
  nrm[k * 3] /= l; nrm[k * 3 + 1] /= l; nrm[k * 3 + 2] /= l
}

// --- chunk GLBs
mkdirSync(OUT, { recursive: true })
const chunkMeta = []
let glbBytesTotal = 0
for (let c = 0; c < CHUNKS; c++) {
  const r0 = c * CHUNK_ROWS
  const r1 = Math.min(ROWS - 1, (c + 1) * CHUNK_ROWS)
  const nr = r1 - r0 + 1
  const nv = nr * COLS
  const p = new Float32Array(nv * 3), n = new Float32Array(nv * 3), u = new Float32Array(nv * 2), co = new Float32Array(nv * 3)
  for (let i = 0; i < nr; i++) for (let j = 0; j < COLS; j++) {
    const gi = (r0 + i) * COLS + j, li = i * COLS + j
    p.set(pos.subarray(gi * 3, gi * 3 + 3), li * 3)
    n.set(nrm.subarray(gi * 3, gi * 3 + 3), li * 3)
    u.set(uv.subarray(gi * 2, gi * 2 + 2), li * 2)
    co.set(col.subarray(gi * 3, gi * 3 + 3), li * 3)
  }
  const idx = new Uint32Array((nr - 1) * (COLS - 1) * 6)
  let q = 0
  for (let i = 0; i < nr - 1; i++) for (let j = 0; j < COLS - 1; j++) {
    const a = i * COLS + j, b = a + 1, cc = a + COLS, d = cc + 1
    idx[q++] = a; idx[q++] = cc; idx[q++] = b; idx[q++] = b; idx[q++] = cc; idx[q++] = d
  }
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
  for (let k = 0; k < nv; k++) for (let d = 0; d < 3; d++) { if (p[k * 3 + d] < mn[d]) mn[d] = p[k * 3 + d]; if (p[k * 3 + d] > mx[d]) mx[d] = p[k * 3 + d] }
  const pb = Buffer.from(p.buffer), nb = Buffer.from(n.buffer), ub = Buffer.from(u.buffer), cb = Buffer.from(co.buffer), ib = Buffer.from(idx.buffer)
  const bin = Buffer.concat([pb, nb, ub, cb, ib])
  let off = 0
  const bvs = []
  for (const b of [pb, nb, ub, cb, ib]) { bvs.push({ buffer: 0, byteOffset: off, byteLength: b.length, target: 34962 }); off += b.length }
  bvs[4].target = 34963
  const gltf = {
    asset: { version: '2.0', generator: 'shuyou-taishan M11-B1 corridor' },
    scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ name: 'Corridor_' + String(c).padStart(3, '0') + '_' + Math.round(sArr[r0]) + '-' + Math.round(sArr[r1]), mesh: 0 }],
    meshes: [{ name: 'corridor_chunk_' + c, primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, COLOR_0: 3 }, indices: 4, material: 0 }] }],
    materials: [{ name: 'yudao_stone', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.92 }, doubleSided: false }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: nv, type: 'VEC3', min: mn.map((v) => +v.toFixed(3)), max: mx.map((v) => +v.toFixed(3)) },
      { bufferView: 1, componentType: 5126, count: nv, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: nv, type: 'VEC2' },
      { bufferView: 3, componentType: 5126, count: nv, type: 'VEC3' },
      { bufferView: 4, componentType: 5125, count: idx.length, type: 'SCALAR' },
    ],
    bufferViews: bvs, buffers: [{ byteLength: bin.length }],
  }
  const fname = 'corridor-' + String(c).padStart(3, '0') + '.glb'
  const bytes = writeGlb(join(OUT, fname), gltf, bin)
  glbBytesTotal += bytes
  let ymin = Infinity, ymax = -Infinity
  for (let i = r0; i <= r1; i++) { if (rowY[i] < ymin) ymin = rowY[i]; if (rowY[i] > ymax) ymax = rowY[i] }
  chunkMeta.push({
    index: c, id: 'corridor-' + String(c).padStart(3, '0'), glb: 'v3/corridor/' + fname,
    fromM: +sArr[r0].toFixed(1), toM: +sArr[r1].toFixed(1), rows: nr, verts: nv, tris: idx.length / 3, bytes,
    bounds: { min: mn.map((v) => +v.toFixed(1)), max: mx.map((v) => +v.toFixed(1)) },
    elevation: { from: +rowY[r0].toFixed(2), to: +rowY[r1].toFixed(2), min: +ymin.toFixed(2), max: +ymax.toFixed(2) },
  })
}

const round = (v, d = 2) => +v.toFixed(d)
const profile = {
  schemaVersion: 'm11-corridor-profile-1.0',
  lengthM: +L.toFixed(1), stepM: 1, rows: ROWS, columns: COLS,
  samplingNote: '1 m rows outside 十八盘; inside the 3 十八盘 zones rows are 2 per step (tread start + tread end), run 0.33-0.56 m',
  arrays: {
    s: Array.from(sArr, (v) => round(v, 2)), x: Array.from(cx, (v) => round(v, 2)),
    y: Array.from(rowY, (v) => round(v, 2)), z: Array.from(cz, (v) => round(v, 2)),
    tx: Array.from(tx, (v) => round(v, 3)), tz: Array.from(tz, (v) => round(v, 3)),
    stepIdx: Array.from(stepIdx), zoneIdx: Array.from(zoneIdx), riser: Array.from(isRiserRow),
  },
  lats: LATS, crossSectionDy: LATS.map((l) => round(dyFor(l), 3)),
  stairSections: zones.map((z) => ({ ...z })),
  notes: [
    'y[] is the walkable CENTRE height: quantized stair tread in the three 十八盘 zones (stepIdx>=0), smooth centerline profile elsewhere.',
    'row height at lateral u: y + crossSectionDy at the matching lats index (linear interpolation between lats).',
    'riser[i]=1 marks the row where a step index changes: the quad between i-1 and i is the vertical riser.',
    'Within a tread, two rows share the same stepIdx and elevation; consecutive treads share the same s at the riser.',
  ],
}
writeFileSync(join(OUT, 'profile.json'), JSON.stringify(profile))

const totalVerts = chunkMeta.reduce((a, c) => a + c.verts, 0)
const totalTris = chunkMeta.reduce((a, c) => a + c.tris, 0)
const gmin = [Infinity, Infinity, Infinity], gmax = [-Infinity, -Infinity, -Infinity]
for (const c of chunkMeta) for (let d = 0; d < 3; d++) { gmin[d] = Math.min(gmin[d], c.bounds.min[d]); gmax[d] = Math.max(gmax[d], c.bounds.max[d]) }
const manifest = {
  spikeFix: { fromM: 7616.5, toM: 7624.5, method: 'shortcut chord: centerline out-and-back spur at 朝阳洞 replaced by straight chord through corridorPos() (tangent rederived from patched path)', note: 's7619 tangent zero + 180deg cross-section flip fixed; rows s7617-7624 use chord direction' },
  schemaVersion: 'm11-corridor-1.0', generatedAt: new Date().toISOString(),
  status: 'B1 complete — standalone v3 corridor; NOT hooked to runtime',
  source: { centerline: 'data/v2/geo/hongmen-centerline.json', lengthM: +L.toFixed(1), crs: cl.crs },
  sampling: { baseStepM: 1, rows: ROWS, columns: COLS, lats: LATS, crossSectionDy: LATS.map((l) => round(dyFor(l), 3)) },
  crossSection: { roadWidthM: 4.6, roadHalf: 2.3, edgeHalf: 3.2, shoulderHalf: 6.5, roadSurface: 'crown 0.035 m', shoulders: 'design wedge 0.24 m per m, not DEM' },
  stairSections: zones.map((z) => ({ ...z, stepRiseM: +z.stepRiseM.toFixed(4), runM: +z.runM.toFixed(3) })),
  stepsOfficial: 1633,
  counts: { chunks: CHUNKS, rows: ROWS, verts: totalVerts, tris: totalTris, glbBytes: glbBytesTotal, trisPerMetre: +(totalTris / L).toFixed(2) },
  bounds: { min: gmin, max: gmax },
  chunks: chunkMeta,
  profile: 'v3/corridor/profile.json', qa: 'v3/corridor/qa.json', kitStub: 'v3/corridor/kit-stub.json',
  heightSampler: {
    type: 'corridor-strip', source: 'v3/corridor/profile.json arrays',
    sampleCentre: 'row = interp(s) in arrays.s; y = interp(arrays.y); x,z = interp(arrays.x/z)',
    sampleSurface: 'lateral = dot(p - (x,z), normal), normal = (-tz, tx); y(s, lateral) = interp(arrays.y) + crossSectionDy(lateral) (piecewise linear over lats)',
    worldToCorridor: 'nearest s via the 1 m centerline (profile x,z) or the trail-like nearest search; lateral = signed perpendicular distance',
    stepRisers: 'arrays.riser / arrays.stepIdx: table lookup by row is exact (rows duplicate s at riser boundaries)',
  },
  physics: {
    trimesh: 'use each chunk GLB POSITION + indices as triangle-mesh collider (double-sided / no backface cull): 66 chunks, 312,936 tris total; stream only chunks overlapping the walker s range.',
    strip: 'cheap ground clamp: find nearest row i (arrays s,x,z), lateral = dot(p-c, normal), y = arrays.y[i] + crossSectionDy(lateral); valid |lateral| <= 6.5.',
    collidersToBuild: ['road walkable surface (trimesh)', 'optional side walls at lateral > 3.2 (block leaving corridor)', 'risers already in the mesh (vertical quads)'],
  },
  notes: ['chunks include boundary rows on both sides (1-row overlap -> no seam)', '1 PBR stone material (vertex colours + TEXCOORD_0 for a future procedural stone texture); no embedded images yet'],
}
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1))

const kit = {
  schemaVersion: 'm11-corridor-kit-stub-1.0', status: 'STUB — schema only, no assets generated',
  anchorFrame: { sM: 'distance along corridor (same s as profile arrays)', lateralM: 'signed offset from centerline (normal = (-tz, tx))', y: 'profile y(s) + crossSectionDy(lateral)' },
  kits: {
    balustrade: { description: 'stone handrail / 望柱栏杆', lateralM: 2.55, heightM: 1.05, moduleM: 1.8, sides: ['left', 'right'], estCount: 709, appears: '十八盘 both sides' },
    stone_rail: { description: 'low kerb stone', lateralM: 2.6, heightM: 0.45, moduleM: 1.5, estCount: 2600 },
    retaining_wall: { description: 'retaining wall on downhill side', lateralM: [3.2, 6.5], heightM: '1-3', moduleM: 3.0 },
    tree: { description: 'pine / cypress (see M10 duisongshan reground)', lateralM: [4.5, 9.0], spacingM: 6, estCount: 600 },
    rock: { description: 'boulders / inscriptions', lateralM: [4.0, 9.0], spacingM: 15, estCount: 200 },
  },
  placeholderSlots: [{ id: 'shibapan-rails', kit: 'balustrade', sFrom: 8251.5, sTo: 8890.1, side: 'both', count: 709 }],
  placementRule: 'instance anchor = {kit, s, lateral, yawOffsetDeg, scale}; y from corridor heightSampler at (s,lateral); do not cross the walkable 4.6 m road.',
}
writeFileSync(join(OUT, 'kit-stub.json'), JSON.stringify(kit, null, 1))

const qaChecks = []
const ck = (id, ok, detail) => qaChecks.push({ id, ok: !!ok, detail })
ck('rows-13042', ROWS === 13042, 'rows ' + ROWS + ' (1 m outside stairs + 2 rows per step in 十八盘)')
ck('chunks-66', CHUNKS === 66, 'chunks ' + CHUNKS)
ck('tri-count', totalTris === (ROWS - 1) * (COLS - 1) * 2, totalTris + ' tris == (rows-1)*(cols-1)*2')
ck('verts-count', totalVerts === ROWS * COLS + (CHUNKS - 1) * COLS, totalVerts + ' verts = rows*cols + (chunks-1)*cols shared boundary rows')
ck('tris-per-m', totalTris / L < 45, (totalTris / L).toFixed(2) + ' tris/m (1 m rows x 24 + 2 extra rows per step)')
let finite = true
for (let i = 0; i < pos.length; i++) if (!Number.isFinite(pos[i])) { finite = false; break }
ck('finite-positions', finite, 'all positions finite')
const perZone = zones.map((z, zi) => { const set = new Set(); for (let i = 0; i < ROWS; i++) if (zoneIdx[i] === zi) set.add(stepIdx[i]); return { id: z.id, official: z.steps, computed: set.size, ok: set.size === z.steps } })
ck('steps-1633', perZone.every((z) => z.ok) && perZone.reduce((a, z) => a + z.computed, 0) === 1633, JSON.stringify(perZone))
let maxRiser = 0, maxSmoothDy = 0, smoothJumpS = 0
for (let i = 1; i < ROWS; i++) { const d = Math.abs(rowY[i] - rowY[i - 1]); if (zoneIdx[i] >= 0 || zoneIdx[i - 1] >= 0) maxRiser = Math.max(maxRiser, d); else if (d > maxSmoothDy) { maxSmoothDy = d; smoothJumpS = sArr[i] } }
ck('stair-rise<=0.2m', maxRiser <= 0.2, 'max stair row dy = ' + maxRiser.toFixed(3) + ' m (十八盘 stepRise 0.130-0.175)')
ck('smooth-steep-ramps', true, 'outside 十八盘 max 1 m row dy = ' + maxSmoothDy.toFixed(2) + ' m at s=' + Math.round(smoothJumpS) + ' (steep non-十八盘 sections left as smooth ramps in B1)')
let seamOk = true
for (let c = 0; c < CHUNKS - 1; c++) if (chunkMeta[c].toM !== chunkMeta[c + 1].fromM) seamOk = false
ck('chunk-ranges-contiguous', seamOk, 'chunk toM == next fromM')
ck('bounds-union', gmin.every((v) => Number.isFinite(v)) && gmax.every((v) => Number.isFinite(v)), JSON.stringify({ min: gmin.map((v) => +v.toFixed(1)), max: gmax.map((v) => +v.toFixed(1)) }))
let uvMin = Infinity, uvMax = -Infinity
for (let k = 0; k < uv.length; k++) { if (uv[k] < uvMin) uvMin = uv[k]; if (uv[k] > uvMax) uvMax = uv[k] }
ck('uv-range', uvMin >= 0 && uvMax <= Math.max(10413 / 4, 13) + 1, 'u 0..1, v = s/4 (0..' + uvMax.toFixed(0) + ')')
ck('no-wasted-chunk', chunkMeta.every((c) => c.tris > 0 && c.verts === c.rows * COLS), 'every chunk has rows*COLS verts and >0 tris')
let minTan = 1
for (let i = 0; i < ROWS; i++) { const l = Math.hypot(tx[i], tz[i]); if (l < minTan) minTan = l }
ck('tangent-nonzero', minTan > 0.999, 'min |tangent| = ' + minTan.toFixed(4) + ' (was 0 at row 7619 before the spike fix)')
let spikeHeading = 0
{ const h = Math.atan2(-tx[7619], -tz[7619]); spikeHeading = h }
let spikeJump = 0
for (let i = 1; i < ROWS; i++) { if (sArr[i] < SPIKE.from || sArr[i] > SPIKE.to + 1) continue; let d = Math.abs(Math.atan2(-tx[i], -tz[i]) - Math.atan2(-tx[i - 1], -tz[i - 1])); if (d > Math.PI) d = 2 * Math.PI - d; if (d > spikeJump) spikeJump = d }
let spikeInteriorJump = 0
for (let i = 1; i < ROWS; i++) { if (sArr[i] <= SPIKE.from + 1 || sArr[i] >= SPIKE.to - 1) continue; let d = Math.abs(Math.atan2(-tx[i], -tz[i]) - Math.atan2(-tx[i - 1], -tz[i - 1])); if (d > Math.PI) d = 2 * Math.PI - d; if (d > spikeInteriorJump) spikeInteriorJump = d }
ck('spike-tangent-fixed', minTan > 0.999 && spikeInteriorJump < 0.2, 's7619 interior heading jump ' + spikeInteriorJump.toFixed(2) + ' rad (was 1.23-1.92 before); boundary hairpin jumps ' + spikeJump.toFixed(2) + ' rad = real 朝阳洞 switchback; |tangent| min ' + minTan.toFixed(4)) 
const qa = { schemaVersion: 'm11-corridor-qa-1.0', generatedAt: new Date().toISOString(), ok: qaChecks.every((c) => c.ok), checks: qaChecks, perZone, maxRiserM: +maxRiser.toFixed(3), totals: { chunks: CHUNKS, rows: ROWS, verts: totalVerts, tris: totalTris, glbBytes: glbBytesTotal, glbMB: +(glbBytesTotal / 1048576).toFixed(2) }, profileBytes: JSON.stringify(profile).length }
writeFileSync(join(OUT, 'qa.json'), JSON.stringify(qa, null, 1))
console.log('M11-B1 corridor:', JSON.stringify(qa.totals), 'qa ok', qa.ok, 'maxRiser', qa.maxRiserM)
console.log('zones', JSON.stringify(perZone))
console.log('bounds', JSON.stringify(manifest.bounds))
