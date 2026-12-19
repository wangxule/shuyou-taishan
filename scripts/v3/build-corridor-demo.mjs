/**
 * M11-B0 spike: high-resolution 御道 corridor demo patch (NOT connected to runtime).
 * Builds a 60 m corridor mesh at 1–2 m sampling from the centerline elevation profile
 * (data/v2/geo/hongmen-centerline.json, 慢十八盘 start, dist 8251.5 → 8311.5).
 * Output: public/v3/corridor-demo/corridor-man18-start-60m.glb (+ stats json).
 * Read-only on M10 assets; writes only under public/v3 and scripts/v3.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadTerrain } from '../v2/world-assets/terrain.mjs'
import { writeGlb } from '../v2/world-assets/glb.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT_DIR = join(ROOT, 'public/v3/corridor-demo')
const cl = JSON.parse(readFileSync(join(ROOT, 'data/v2/geo/hongmen-centerline.json'), 'utf8'))
const terrain = loadTerrain(ROOT)

const S0 = 8251.5 // 十八盘起点 (shibapan-start anchor dist)
const S1 = 8311.5 // 60 m into 慢十八盘
const STEP = 0.25 // m along the path -> 1–2 m corridor sampling capability (0.25 m for stairs)
const STEP_H = 0.16 // stair rise (m); 1633 official steps over 241.7 m -> avg rise 0.148
const HALF_ROAD = 2.3 // 4.6 m stone road (target 4–6 m)
const HALF_EDGE = 3.2
const HALF_SHOULDER = 5.5
const LATS = [-5.5, -4.5, -3.2, -2.3, -1.6, 0, 1.6, 2.3, 3.2, 4.5, 5.5]

function centerAt(s) {
  const c = cl.cumulativeM
  let lo = 0, hi = c.length - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m }
  const t = (s - c[lo]) / (c[hi] - c[lo] || 1)
  const a = cl.points[lo], b = cl.points[hi]
  const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t
  const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1
  return { x, y, z, tx: dx / l, tz: dz / l }
}

const sList = []
for (let s = S0; s <= S1 + 1e-9; s += STEP) sList.push(s)
const rows = sList.length
const cols = LATS.length
const positions = new Float32Array(rows * cols * 3)
const colors = new Float32Array(rows * cols * 3)
const y0 = centerAt(S0).y

const STONE = [0.56, 0.55, 0.52]
const STONE_EDGE = [0.63, 0.62, 0.58]
const SHOULDER = [0.34, 0.36, 0.27]

let demMinusCl = 0
let demAbs = 0
let demN = 0
for (let i = 0; i < rows; i++) {
  const s = sList[i]
  const c = centerAt(s)
  const nx = -c.tz, nz = c.tx
  const dy = c.y - y0
  const stairY = y0 + Math.floor(dy / STEP_H + 1e-6) * STEP_H // quantized stair tread (sawtooth); riser at wrap
  for (let j = 0; j < cols; j++) {
    const lat = LATS[j]
    const x = c.x + nx * lat, z = c.z + nz * lat
    let y
    let col
    if (Math.abs(lat) <= HALF_ROAD) {
      y = stairY + 0.03 * (1 - Math.abs(lat) / HALF_ROAD) // slight crown
      col = Math.abs(lat) >= 2.3 ? STONE_EDGE : STONE
    } else if (Math.abs(lat) <= HALF_EDGE) {
      y = stairY - 0.02
      col = STONE_EDGE
    } else {
      // shoulder: tie to DEM, clamped to ±2.5 m of the road (cut/fill wedge)
      const dem = terrain.sample(x, z)
      y = Math.max(stairY - 2.5, Math.min(stairY + 2.5, dem))
      col = SHOULDER
    }
    const k = (i * cols + j) * 3
    positions[k] = x; positions[k + 1] = y; positions[k + 2] = z
    colors[k] = col[0]; colors[k + 1] = col[1]; colors[k + 2] = col[2]
    if (j === 5) { demAbs += Math.abs(terrain.sample(x, z) - c.y); demMinusCl = Math.max(demMinusCl, Math.abs(terrain.sample(x, z) - c.y)); demN++ }
  }
}

// triangulate grid (two tris per quad)
const idx = []
for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) {
  const a = i * cols + j, b = a + 1, c2 = a + cols, d = c2 + 1
  idx.push(a, c2, b, b, c2, d)
}
const indices = new Uint32Array(idx)

// glTF assembly: single buffer [positions | colors | indices]
const posBytes = Buffer.from(positions.buffer, positions.byteOffset, positions.byteLength)
const colBytes = Buffer.from(colors.buffer, colors.byteOffset, colors.byteLength)
const idxBytes = Buffer.from(indices.buffer, indices.byteOffset, indices.byteLength)
const bin = Buffer.concat([posBytes, colBytes, idxBytes])
let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
for (let i = 0; i < positions.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], positions[i + k]); mx[k] = Math.max(mx[k], positions[i + k]) }
let dyMin = Infinity, dyMax = -Infinity
for (let i = 0; i < rows; i++) { const d = centerAt(sList[i]).y - y0; dyMin = Math.min(dyMin, d); dyMax = Math.max(dyMax, d) }
const stepCount = Math.floor((centerAt(S1).y - y0) / STEP_H)

const gltf = {
  asset: { version: '2.0', generator: 'shuyou-taishan M11-B0 corridor spike' },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ name: 'Yudao_Corridor_Demo_60m', mesh: 0 }],
  meshes: [{ name: 'corridor_grid', primitives: [{ attributes: { POSITION: 0, COLOR_0: 1 }, indices: 2, material: 0 }] }],
  materials: [{ name: 'corridor_vertex_color', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.94 }, doubleSided: true }],
  accessors: [
    { bufferView: 0, componentType: 5126, count: positions.length / 3, type: 'VEC3', min: mn, max: mx },
    { bufferView: 1, componentType: 5126, count: colors.length / 3, type: 'VEC3' },
    { bufferView: 2, componentType: 5125, count: indices.length, type: 'SCALAR' },
  ],
  bufferViews: [
    { buffer: 0, byteOffset: 0, byteLength: posBytes.length, target: 34962 },
    { buffer: 0, byteOffset: posBytes.length, byteLength: colBytes.length, target: 34962 },
    { buffer: 0, byteOffset: posBytes.length + colBytes.length, byteLength: idxBytes.length, target: 34963 },
  ],
  buffers: [{ byteLength: bin.length }],
}

mkdirSync(OUT_DIR, { recursive: true })
const glbPath = join(OUT_DIR, 'corridor-man18-start-60m.glb')
writeGlb(glbPath, gltf, bin)
const stats = {
  schemaVersion: 'm11-b0-corridor-demo-1.0',
  kind: 'spike (NOT connected to runtime)',
  segment: { name: '慢十八盘 start (十八盘起点铁石碑)', fromM: S0, toM: S1, lengthM: S1 - S0, centerlineSectionId: cl.sections[0].id },
  sampling: { alongM: STEP, crossSectionCols: cols, halfRoadM: HALF_ROAD, roadWidthM: HALF_ROAD * 2, halfEdgeM: HALF_EDGE, halfShoulderM: HALF_SHOULDER },
  stairModel: { riseM: STEP_H, count: stepCount, note: 'quantized tread from centerline elevation profile (sawtooth); official 十八盘 1633 steps / 241.7 m rise = 0.148 m avg' },
  counts: { rows, verts: positions.length / 3, tris: indices.length / 3 },
  elevation: { y0: +y0.toFixed(2), dyMin: +dyMin.toFixed(2), dyMax: +dyMax.toFixed(2), avgGradePct: +(dyMax / (S1 - S0) * 100).toFixed(1) },
  demVsCenterline: { meanAbsM: +(demAbs / demN).toFixed(2), maxAbsM: +demMinusCl.toFixed(2), note: '46 m DEM vs centerline elevation along corridor -> cannot drive 1–2 m cross-section' },
  bounds: { min: mn.map((v) => +v.toFixed(1)), max: mx.map((v) => +v.toFixed(1)) },
  files: { glb: 'v3/corridor-demo/corridor-man18-start-60m.glb', viewer: 'v3/corridor-demo/index.html' },
}
writeFileSync(join(OUT_DIR, 'corridor-man18-start-60m.json'), JSON.stringify(stats, null, 1))
console.log('WROTE', glbPath, JSON.stringify(stats.counts), 'grade', stats.elevation.avgGradePct, '%', 'steps', stepCount, 'DEM meanAbs', stats.demVsCenterline.meanAbsM, 'max', stats.demVsCenterline.maxAbsM)
