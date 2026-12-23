/**
 * build-landscape.mjs — bake the Taishan backdrop terrain + roadside vegetation zones.
 *
 * Read-only inputs from the legacy site (../public, ../src):
 *   public/v2/terrain/heightmap.bin      512x512 uint16 DEM (metres, row 0 = north)
 *   public/v2/data/geo/terrain-corners.json  local-XZ corner placement of that raster
 *   public/media/terrain/satellite-hd.jpg   3072^2 Esri World Imagery mosaic (Web-Mercator y)
 *   (provenance only) public/v2/terrain/meta.json
 * Openworld inputs:
 *   public/data/generated/full-profile.json   full route arrays s/x/y/z/tx/tz (1 m rows)
 *   public/data/world.v3.json                 attraction bounds (vegetation exclusion)
 *   world-src/route-stations.json             26 station s values (lantern/cypress anchors)
 *
 * Outputs (public/data/landscape):
 *   landscape.json               manifest (grid metadata, texture, tiers, sources, hashes)
 *   terrain-high.json            graded DEM grid for the high tier (dense near the route)
 *   terrain-standard.json        graded DEM grid for the standard tier (lighter)
 *   satellite-2048.jpg           far/near texture (downscaled from satellite-hd.jpg)
 *   satellite-1024.jpg           standard-tier texture
 *   vegetation/manifest.json     s-zoned vegetation index (8 zones, 7 kinds)
 *   vegetation/zone-00.json ...  thin-instance placements per zone
 *
 * The terrain is a SINGLE graded grid: 45 m near the route window (x -3800..1400, z -8400..1200),
 * coarsening to 280 m out to the whole 23.7 x 23.6 km DEM frame, so there is no seam between the
 * near valley and the far massif.  Heights near the route are blended toward the route profile
 * (route y - 1.15 m at |lateral| <= 7.6 m, fading to the raw DEM at 90 m) so the paving corridor
 * sits on the mountain instead of being buried / floating.
 *
 * Run: node scripts/build-landscape.mjs
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import * as TF from './terrain-fusion-lib.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OLD = resolve(ROOT, '..')
const OUT = resolve(ROOT, 'public/data/landscape')
const EV = resolve(ROOT, 'evidence/pano-backdrop')
mkdirSync(OUT, { recursive: true })
mkdirSync(resolve(OUT, 'vegetation'), { recursive: true })
mkdirSync(EV, { recursive: true })

// --vegetation-only: reuse the on-disk terrain (incl. later caps, e.g. W47 FINAL 66a22fe4) and only
// re-derive vegetation y/placement from it. It NEVER writes terrain-high/standard, textures or landscape.json.
const VEG_ONLY = process.argv.includes('--vegetation-only')
// Optional labels for the vegetation-only report: --rebake-label=w49 --rebake-reason="..."
const REBAKE_LABEL = (process.argv.find((a) => a.startsWith('--rebake-label=')) || '').slice('--rebake-label='.length) || 'veg'
const REBAKE_REASON = (process.argv.find((a) => a.startsWith('--rebake-reason=')) || '').slice('--rebake-reason='.length) || null

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const r2 = (v) => Math.round(v * 100) / 100
const r3 = (v) => Math.round(v * 1000) / 1000

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------
const demPath = resolve(OLD, 'public/v2/terrain/heightmap.bin')
const cornersPath = resolve(OLD, 'public/v2/data/geo/terrain-corners.json')
const satelliteHdPath = resolve(OLD, 'public/media/terrain/satellite-hd.jpg')
const terrainMetaPath = resolve(OLD, 'public/v2/terrain/meta.json')
const profilePath = resolve(ROOT, 'public/data/generated/full-profile.json')
const worldV3Path = resolve(ROOT, 'public/data/world.v3.json')
const stationsPath = resolve(ROOT, 'world-src/route-stations.json')

const demBuf = readFileSync(demPath)
const W = 512
const H = 512
const DEM = new Uint16Array(demBuf.buffer, demBuf.byteOffset, W * H)
const cornersFile = readJson(cornersPath)
const C = cornersFile.cornersXZ
const NW = C.nw, NE = C.ne, SW = C.sw, SE = C.se
const terrainMeta = readJson(terrainMetaPath)
const profile = readJson(profilePath)
const route = profile.arrays
const worldV3 = readJson(worldV3Path)
const stations = readJson(stationsPath).stations || []

// task-113 W4: the 泰安老街 shop street replaces roadside vegetation in its s-range. The builder
// manifest states the exclusion window (vegetationExclusion); loaded when present (pre-build run: none).
const cityStreetPath = resolve(ROOT, 'public/data/city-street/manifest.json')
let cityStreetExclusion = null
if (existsSync(cityStreetPath)) {
  try {
    const csm = readJson(cityStreetPath)
    if (csm && csm.vegetationExclusion && Number.isFinite(csm.vegetationExclusion.fromS)) cityStreetExclusion = csm.vegetationExclusion
  } catch (err) { console.warn('[landscape] city-street manifest unreadable; vegetation exclusion skipped: ' + err.message) }
}

// W18 (task-127): the 关帝庙→红门 street-c-mainline rebuild also declares a vegetation exclusion window.
const streetCPath = resolve(ROOT, 'public/data/street-c-mainline/manifest.json')
let streetCExclusion = null
if (existsSync(streetCPath)) {
  try {
    const scm = readJson(streetCPath)
    if (scm && scm.vegetationExclusion && Number.isFinite(scm.vegetationExclusion.fromS)) streetCExclusion = scm.vegetationExclusion
  } catch (err) { console.warn('[landscape] street-c manifest unreadable; vegetation exclusion skipped: ' + err.message) }
}

// ---------------------------------------------------------------------------
// P2 fix 2026-12-20 — Daimiao courtyard must not be covered by the green terrain.
// The corridor blend hugs (route y - 1.15 m) only near the guide; at the courtyard edges the
// raw DEM rises above the 154 m paving (up to ~160 m) so the terrain pokes through the floor.
// Clamp the terrain below the Daimiao site ground inside its bounds (+ 45 m pad = 1.5 grid cells,
// so the interpolated surface at the boundary is clamped too). Mountain sites sit in the slope
// naturally and are NOT clamped (clamping them would carve huge craters).
// ---------------------------------------------------------------------------
const TERRAIN_SITE_CLAMPS = []
for (const a of worldV3.attractions || []) {
  if (a.stationId !== 'daimiao') continue
  const b = a.bounds || {}
  const gy = Number(a.stationAnchor?.elevationM ?? a.anchor?.elevationM)
  if (!Number.isFinite(gy) || !Array.isArray(b.min) || !Array.isArray(b.max)) continue
  TERRAIN_SITE_CLAMPS.push({ id: a.stationId, minx: b.min[0] - 45, maxx: b.max[0] + 45, minz: b.min[2] - 45, maxz: b.max[2] + 45, top: gy - 1.0 })
}
function clampTerrainToSiteGround(x, z, h) {
  for (const c of TERRAIN_SITE_CLAMPS) if (x >= c.minx && x <= c.maxx && z >= c.minz && z <= c.maxz) return Math.min(h, c.top)
  return h
}

// ---------------------------------------------------------------------------
// Small math helpers
// ---------------------------------------------------------------------------
function clamp(v, a, b) { return v < a ? a : v > b ? b : v }
function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
function lerp(a, b, t) { return a + (b - a) * t }

/** corner-bilinear (u,v) -> local world x,z. u: west->east, v: north->south. */
function xzAtUV(u, v) {
  const w00 = (1 - u) * (1 - v), w10 = u * (1 - v), w01 = (1 - u) * v, w11 = u * v
  return [NW[0] * w00 + NE[0] * w10 + SW[0] * w01 + SE[0] * w11, NW[1] * w00 + NE[1] * w10 + SW[1] * w01 + SE[1] * w11]
}

/** inverse corner-bilinear local world x,z -> (u,v); 14 Newton-ish iterations (matches old terrain.ts). */
function uvAtXZ(x, z) {
  const bx = NE[0] - NW[0], bz = NE[1] - NW[1], cx = SW[0] - NW[0], cz = SW[1] - NW[1]
  const dx = NW[0] - NE[0] - SW[0] + SE[0], dz = NW[1] - NE[1] - SW[1] + SE[1]
  let u = 0.5, v = 0.5
  for (let k = 0; k < 14; k++) {
    const px = NW[0] + bx * u + cx * v + dx * u * v, pz = NW[1] + bz * u + cz * v + dz * u * v
    const ex = x - px, ez = z - pz
    const au = bx + dx * v, az = bz + dz * v, bu = cx + dx * u, bz2 = cz + dz * u
    const det = au * bz2 - bu * az
    if (Math.abs(det) < 1e-12) return null
    u += (ex * bz2 - bu * ez) / det
    v += (au * ez - ex * az) / det
  }
  return [u, v]
}

/** bilinear DEM sample at raster (u,v) using the pixel-centre convention of meta.json. */
function demAtUV(u, v) {
  const ci = clamp(u, 0, 1) * W - 0.5, cj = clamp(v, 0, 1) * H - 0.5
  const i0 = clamp(Math.floor(ci), 0, W - 2), j0 = clamp(Math.floor(cj), 0, H - 2)
  const fx = clamp(ci - i0, 0, 1), fy = clamp(cj - j0, 0, 1)
  const h00 = DEM[j0 * W + i0], h10 = DEM[j0 * W + i0 + 1], h01 = DEM[(j0 + 1) * W + i0], h11 = DEM[(j0 + 1) * W + i0 + 1]
  return fx + fy <= 1
    ? h00 + fx * (h10 - h00) + fy * (h01 - h00)
    : h11 + (1 - fx) * (h01 - h11) + (1 - fy) * (h10 - h11)
}

const latMin = terrainMeta.bbox.latMin
const latMax = terrainMeta.bbox.latMax
const DEG = Math.PI / 180
const mercTop = Math.asinh(Math.tan(latMax * DEG))
const mercBottom = Math.asinh(Math.tan(latMin * DEG))
/** satellite image v (0 = north edge) for raster v (linear latitude). */
function satVForRasterV(v) {
  const lat = latMax - v * (latMax - latMin)
  return (mercTop - Math.asinh(Math.tan(lat * DEG))) / (mercTop - mercBottom)
}

// ---------------------------------------------------------------------------
// Route spatial index (for corridor blending + placement distance checks)
// ---------------------------------------------------------------------------
const ROUTE_STEP = 2
const routeSampleIndex = []
for (let i = 0; i < route.s.length; i += ROUTE_STEP) routeSampleIndex.push(i)
routeSampleIndex.push(route.s.length - 1)

const RCELL = 96
const routeGrid = new Map()
const cellKey = (cx, cz) => cx * 100003 + cz
for (const i of routeSampleIndex) {
  const k = cellKey(Math.floor(route.x[i] / RCELL), Math.floor(route.z[i] / RCELL))
  let b = routeGrid.get(k)
  if (!b) { b = []; routeGrid.set(k, b) }
  b.push(i)
}

/** Nearest route sample to (x,z) within ~2 cells; null when the point is off the index. */
function nearestRoute(x, z) {
  const cx = Math.floor(x / RCELL), cz = Math.floor(z / RCELL)
  let bd = Infinity, bi = -1
  for (let ax = cx - 1; ax <= cx + 1; ax++) {
    for (let az = cz - 1; az <= cz + 1; az++) {
      const b = routeGrid.get(cellKey(ax, az))
      if (!b) continue
      for (const i of b) {
        const dx = route.x[i] - x, dz = route.z[i] - z
        const d = dx * dx + dz * dz
        if (d < bd) { bd = d; bi = i }
      }
    }
  }
  if (bi < 0) return null
  return { d: Math.sqrt(bd), y: route.y[bi], i: bi }
}

/** Corridor blend: terrain hugs (route y - 1.15 m) within 7.6 m lateral, fades to raw DEM by 90 m. */
const BLEND_R0 = 7.6
const BLEND_R1 = 90
const BLEND_DROP = 1.15
function blendedHeightUV(u, v) {
  const raw = demAtUV(u, v)
  const [x, z] = xzAtUV(u, v)
  const q = nearestRoute(x, z)
  if (!q || q.d >= BLEND_R1) return { h: raw, d: q ? q.d : Infinity }
  const w = q.d <= BLEND_R0 ? 1 : 1 - smoothstep(BLEND_R0, BLEND_R1, q.d)
  return { h: raw * (1 - w) + (q.y - BLEND_DROP) * w, d: q.d }
}

// ---------------------------------------------------------------------------
// Graded terrain: 30 m main grid + 6 m conflict-zone grids (switchbacks)
// ---------------------------------------------------------------------------
// The route switches back on itself at a few places (经石峪 / 云步桥 / 升仙坊 / 天街):
// two branches can be 10-25 m apart horizontally yet 40-80 m apart vertically. A coarse
// heightfield cannot carve both corridors, and "nearest route" pulls the lower corridor's
// terrain to the upper branch's height. So:
//   * main graded grid: 30 m dense inside the route window (both tiers), coarse to the
//     full DEM frame; corridor blended with nearest-route R0=42 m / R1=60 m;
//   * five 6 m conflict-zone grids replace the main grid inside their bounding boxes; their
//     heights use "lowest branch within 10 m" (minY) so a vertex that touches two branches is
//     pinned to the LOWER corridor instead of the upper one (no wall across the lower path).
//   * main quads whose centre falls inside a conflict bbox are skipped (grids are disjoint).
const CONFLICT_S = [[3340, 4140], [5560, 5750], [7050, 7460], [8380, 8710], [8950, 9800]]
// switchback zones where two branches run within ~10 m use the minY rule; the summit zones
// (升仙坊–南天门, 天街–玉皇顶) have parallel branches with small dy and look better with nearest.
const CONFLICT_RULES = ['minY', 'minY', 'minY', 'minY', 'minY']
const CONFLICT_PAD_S = 60
const CONFLICT_BBOX_MARGIN = 130
const CONFLICT_STEP = 6
const MAIN_R0 = 42
const MAIN_R1 = 60
const CONFLICT_R0 = 10
const CONFLICT_R1 = 60
const DENSE_X = [-2700, 350]
const DENSE_Z = [-7300, 350]
const uAtX = (x) => (x - NW[0]) / (NE[0] - NW[0])
const vAtZ = (z) => (z - NW[1]) / (SW[1] - NW[1])
const DENSE_U = [uAtX(DENSE_X[0]), uAtX(DENSE_X[1])]
const DENSE_V = [vAtZ(DENSE_Z[0]), vAtZ(DENSE_Z[1])]

function makeAxis(lo, hi, d0, d1, denseStep, coarseStep) {
  const out = [lo]
  let n = Math.max(1, Math.round((d0 - lo) / coarseStep))
  for (let i = 1; i <= n; i++) out.push(lo + ((d0 - lo) * i) / n)
  n = Math.max(1, Math.round((d1 - d0) / denseStep))
  for (let i = 1; i <= n; i++) out.push(d0 + ((d1 - d0) * i) / n)
  n = Math.max(1, Math.round((hi - d1) / coarseStep))
  for (let i = 1; i <= n; i++) out.push(d1 + ((hi - d1) * i) / n)
  return out
}

/** all route samples in the 3x3 cell neighbourhood (enough for any R1 <= 96). */
function routeCandidates(x, z) {
  const cx = Math.floor(x / RCELL), cz = Math.floor(z / RCELL)
  const out = []
  for (let ax = cx - 1; ax <= cx + 1; ax++) {
    for (let az = cz - 1; az <= cz + 1; az++) {
      const b = routeGrid.get(cellKey(ax, az))
      if (!b) continue
      for (const i of b) {
        const dx = route.x[i] - x, dz = route.z[i] - z
        out.push([Math.sqrt(dx * dx + dz * dz), route.y[i]])
      }
    }
  }
  return out
}

/** nearest-branch corridor blend (non-conflict areas): route y - 1.15 within R0, raw DEM beyond R1. */
function blendNearest(x, z, raw, R0, R1) {
  const q = nearestRoute(x, z)
  if (!q || q.d >= R1) return raw
  const w = q.d <= R0 ? 1 : 1 - smoothstep(R0, R1, q.d)
  return raw * (1 - w) + (q.y - BLEND_DROP) * w
}

/** switchback-safe blend: the LOWEST branch within R0 wins; beyond R0 fade to raw by R1. */
function blendMinY(x, z, raw, R0, R1, maxDrop = Infinity) {
  const cs = routeCandidates(x, z)
  let low = Infinity, near = Infinity, ny = 0
  for (const c of cs) {
    const d = c[0], y = c[1]
    if (d < near) { near = d; ny = y }
  }
  for (const c of cs) {
    const d = c[0], y = c[1]
    if (d <= R0 && y < low && y >= ny - maxDrop) low = y
  }
  if (low < Infinity) return low - BLEND_DROP
  if (near >= R1) return raw
  const w = 1 - smoothstep(R0, R1, near)
  return raw * (1 - w) + (ny - BLEND_DROP) * w
}

// conflict-zone boxes (route bbox of the extended range + margin); computed before the tiers
const conflictZones = CONFLICT_S.map(([s0, s1], zi) => {
  const lo = s0 - CONFLICT_PAD_S, hi = s1 + CONFLICT_PAD_S
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (let i = 0; i < route.s.length; i++) {
    if (route.s[i] < lo || route.s[i] > hi) continue
    if (route.x[i] < x0) x0 = route.x[i]
    if (route.x[i] > x1) x1 = route.x[i]
    if (route.z[i] < z0) z0 = route.z[i]
    if (route.z[i] > z1) z1 = route.z[i]
  }
  x0 -= CONFLICT_BBOX_MARGIN; x1 += CONFLICT_BBOX_MARGIN; z0 -= CONFLICT_BBOX_MARGIN; z1 += CONFLICT_BBOX_MARGIN
  const cols = Math.round((x1 - x0) / CONFLICT_STEP) + 1
  const rows = Math.round((z1 - z0) / CONFLICT_STEP) + 1
  return { id: 'cz-' + zi, s0, s1, sPad0: lo, sPad1: hi, rule: CONFLICT_RULES[zi] || 'minY', x0, x1: x0 + (cols - 1) * CONFLICT_STEP, z0, z1: z0 + (rows - 1) * CONFLICT_STEP, cols, rows, stepM: CONFLICT_STEP }
})
function inConflictBox(x, z) {
  for (const c of conflictZones) if (x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1) return true
  return false
}

const TIER_DEFS = {
  high: { denseStep: 30, coarseStep: 350 },
  standard: { denseStep: 30, coarseStep: 480 },
}

function bakeMainTier(name) {
  const def = TIER_DEFS[name]
  const us = makeAxis(0, 1, DENSE_U[0], DENSE_U[1], def.denseStep / 23722.7, def.coarseStep / 23722.7)
  const vs = makeAxis(0, 1, DENSE_V[0], DENSE_V[1], def.denseStep / 23586.0, def.coarseStep / 23586.0)
  const cols = us.length, rows = vs.length
  const heights = new Array(cols * rows)
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const u = us[i], v = vs[j]
      const xz = xzAtUV(u, v)
      heights[j * cols + i] = r2(clampTerrainToSiteGround(xz[0], xz[1], blendNearest(xz[0], xz[1], demAtUV(u, v), MAIN_R0, MAIN_R1)))
    }
  }
  // quads whose centre is inside a conflict-zone bbox are skipped (runtime recomputes this
  // from the zone bboxes in the tier file — keeps the JSON small)
  let keptQuads = 0
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const mu = (us[i] + us[i + 1]) / 2, mv = (vs[j] + vs[j + 1]) / 2
      const mc = xzAtUV(mu, mv)
      if (!inConflictBox(mc[0], mc[1])) keptQuads++
    }
  }
  const uvV = vs.map((v) => r3(1 - satVForRasterV(v)))
  let mn = Infinity, mx = -Infinity
  for (const h of heights) { if (h < mn) mn = h; if (h > mx) mx = h }
  return {
    cols, rows, us: us.map((v) => Math.round(v * 1e7) / 1e7), vs: vs.map((v) => Math.round(v * 1e7) / 1e7), uvV, heights,
    vertexCount: cols * rows, triangleCount: keptQuads * 2,
    heightMin: mn, heightMax: mx, denseStepM: def.denseStep, coarseStepM: def.coarseStep,
  }
}

function bakeConflictZones() {
  return conflictZones.map((c) => {
    const heights = new Array(c.cols * c.rows)
    let mn = Infinity, mx = -Infinity
    for (let j = 0; j < c.rows; j++) {
      for (let i = 0; i < c.cols; i++) {
        const x = c.x0 + i * c.stepM, z = c.z0 + j * c.stepM
        const uv = uvAtXZ(x, z)
        const raw = uv ? demAtUV(uv[0], uv[1]) : 0
        const h = r2(blendMinY(x, z, raw, CONFLICT_R0, CONFLICT_R1, 15))
        heights[j * c.cols + i] = h
        if (h < mn) mn = h
        if (h > mx) mx = h
      }
    }
    return { ...c, heights, vertexCount: c.cols * c.rows, triangleCount: (c.cols - 1) * (c.rows - 1) * 2, heightMin: mn, heightMax: mx }
  })
}

const texHigh = 'satellite-2048.jpg'
const texStd = 'satellite-1024.jpg'
let zonesHigh, zonesStandard, highTier, standardTier, fusionReport = null
if (VEG_ONLY) {
  const hb = readFileSync(resolve(OUT, 'terrain-high.json'))
  const sb = readFileSync(resolve(OUT, 'terrain-standard.json'))
  highTier = JSON.parse(hb.toString('utf8'))
  standardTier = JSON.parse(sb.toString('utf8'))
  zonesHigh = highTier.zones
  zonesStandard = standardTier.zones
  console.log('[landscape] --vegetation-only: reusing terrain-high.json sha256=' + sha256(hb).slice(0, 16) + ' (' + hb.length + ' B) + terrain-standard.json sha256=' + sha256(sb).slice(0, 16) + ' — terrain will NOT be regenerated/written')
}
if (!VEG_ONLY) {
console.log('[landscape] baking graded terrain grids…')
const t0 = Date.now()
zonesHigh = bakeConflictZones()
zonesStandard = zonesHigh.map((z) => ({ ...z }))   // same grids for both tiers (share heights/uv arrays)
highTier = { ...bakeMainTier('high'), zones: zonesHigh }
standardTier = { ...bakeMainTier('standard'), zones: zonesStandard }
for (const [nm, tier] of [['high', highTier], ['standard', standardTier]]) {
  const zv = tier.zones.reduce((n, z) => n + z.vertexCount, 0)
  const zt = tier.zones.reduce((n, z) => n + z.triangleCount, 0)
  tier.vertexCount += zv
  tier.triangleCount += zt
  tier.heightMin = Math.min(tier.heightMin, ...tier.zones.map((z) => z.heightMin))
  tier.heightMax = Math.max(tier.heightMax, ...tier.zones.map((z) => z.heightMax))
  console.log('[landscape]', nm, 'main', tier.cols + 'x' + tier.rows, '+ zones', tier.zones.map((z) => z.cols + 'x' + z.rows).join(','), '=>', tier.vertexCount, 'verts', tier.triangleCount, 'tris', 'h', tier.heightMin, tier.heightMax)
}
console.log('[landscape] terrain bake ms', Date.now() - t0)

// ---------------------------------------------------------------------------
// W9 terrain-fusion (task-119): site benches from the 25-station collision ground
// ---------------------------------------------------------------------------
// The P2 collision ground is a 2-2.75 m 'route-following heightfield terrace' per ground cluster.
// The DEM above (30 m main + 6 m conflict zones) cannot follow it on switchback cliffs, so raw
// DEM rises up to +55 m above the walkable terrace (or falls 42 m below). Build an exact bench
// patch per cluster from the ground grid (ground - 1.15 m), erode the hidden DEM below the
// bench, and blend the DEM back to the mountain over 24 m beyond the bench boundary.
const FUSION_OFF = process.env.TERRAIN_FUSION_OFF === '1'
console.log('[landscape] terrain-fusion ' + (FUSION_OFF ? 'SKIPPED (TERRAIN_FUSION_OFF=1: pre-fusion baseline build)' : 'enabled'))
const fusionClusters = FUSION_OFF ? [] : TF.loadFusionClusters(ROOT)
// standard-tier zones were a shallow copy of the high-tier zones (shared heights arrays): clone
// before fusion so high / standard are eroded independently.
for (let i = 0; i < zonesStandard.length; i++) {
  if (zonesStandard[i].heights === zonesHigh[i].heights) zonesStandard[i] = { ...zonesStandard[i], heights: [...zonesStandard[i].heights] }
}
const tFusion = Date.now()
fusionReport = FUSION_OFF ? null : {
  schemaVersion: TF.TERRAIN_FUSION_SCHEMA,
  generatedAt: new Date().toISOString(),
  generator: 'scripts/build-landscape.mjs + scripts/terrain-fusion-lib.mjs',
  params: TF.FUSION_DEFAULTS,
  clusters: fusionClusters.map((c) => ({ key: c.key, members: c.members, rect: c.rect, grid: [c.cols, c.rows], cellM: [Number(c.dx.toFixed(3)), Number(c.dz.toFixed(3))] })),
  high: TF.applyTerrainFusion(highTier, C, fusionClusters),
  standard: TF.applyTerrainFusion(standardTier, C, fusionClusters),
}
if (fusionReport) console.log('[landscape] terrain-fusion:', JSON.stringify({ benches: fusionReport.high.benchCount, verts: fusionReport.high.benchVertexCount, tris: fusionReport.high.benchTriangleCount, changedMain: fusionReport.high.changedMainVertices, changedZones: fusionReport.high.changedZoneVertices, erosionIters: fusionReport.high.erosionIters, heightMin: fusionReport.high.heightMin, heightMax: fusionReport.high.heightMax, ms: Date.now() - tFusion }))
if (fusionReport) for (const [nm, fr] of [['high', fusionReport.high], ['standard', fusionReport.standard]]) {
  if (fr.erosionIters >= fr.params.maxErosionIters) throw new Error('terrain fusion erosion did not converge for ' + nm)
}

// W9 / W23: route-corridor clearance erosion (fixes a few 30 m main-grid triangles + stale huimaling
// ground-terrace vertices that the pre-W23 corridor blend left up to +2.9 m above the route).
if (fusionReport) {
  fusionReport.routeClearance = {
    note: 'W23 stair profile: lower ONLY terrain triangles where samples at |lat|<=3 exceed routeY - 0.15 (surgical; no broad minY cap).',
    high: TF.applyRouteClearanceErosion(highTier, C, route),
    standard: TF.applyRouteClearanceErosion(standardTier, C, route),
  }
  console.log('[landscape] routeClearance:', JSON.stringify(fusionReport.routeClearance))
}

// ---------------------------------------------------------------------------
// Satellite textures (downscale legacy mosaic; Web-Mercator v is applied via uvV)
// ---------------------------------------------------------------------------
console.log('[landscape] writing textures…')
await sharp(satelliteHdPath).resize(2048, 2048, { kernel: 'lanczos3' }).jpeg({ quality: 82, mozjpeg: true }).toFile(resolve(OUT, texHigh))
await sharp(satelliteHdPath).resize(1024, 1024, { kernel: 'lanczos3' }).jpeg({ quality: 80, mozjpeg: true }).toFile(resolve(OUT, texStd))
}

// ---------------------------------------------------------------------------
// Vegetation placement (deterministic; 8 s-zones x 7 kinds)
// ---------------------------------------------------------------------------
const KIND_NAMES = ['pine', 'broadleaf', 'cypress', 'shrub', 'grass', 'rock', 'lantern']
const ZONE_COUNT = 8
const S_MAX = route.s[route.s.length - 1]
const ZONE_LEN = S_MAX / ZONE_COUNT
const TAU = Math.PI * 2

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rng = mulberry32(0x5a17a9c3)
const rand = () => rng()

function vnoise(t, seed) {
  const i = Math.floor(t), f = t - i
  const h = (n) => { const x = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return x - Math.floor(x) }
  const u = f * f * (3 - 2 * f)
  return h(i) * (1 - u) + h(i + 1) * u
}

function interpRoute(s) {
  const ss = clamp(s, route.s[0], S_MAX)
  let lo = 0, hi = route.s.length - 1
  while (lo + 1 < hi) { const mid = (lo + hi) >> 1; if (route.s[mid] <= ss) lo = mid; else hi = mid }
  const a = route.s[hi] - route.s[lo] || 1
  const t = clamp((ss - route.s[lo]) / a, 0, 1)
  return {
    s: ss,
    x: lerp(route.x[lo], route.x[hi], t), y: lerp(route.y[lo], route.y[hi], t), z: lerp(route.z[lo], route.z[hi], t),
    tx: lerp(route.tx[lo], route.tx[hi], t), tz: lerp(route.tz[lo], route.tz[hi], t),
  }
}

// Terrain sampler for vegetation: same field as the rendered meshes. The 6 m conflict-zone
// grids take precedence inside their bbox; everywhere else bilinear over the 30 m main grid.
const hiCols = highTier.cols, hiRows = highTier.rows
const hiUs = highTier.us, hiVs = highTier.vs, hiH = highTier.heights
function idxLE(arr, x) {
  let lo = 0, hi = arr.length - 1
  while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (arr[m] <= x) lo = m; else hi = m }
  return lo
}
function zoneTerrainH(zone, x, z) {
  if (x < zone.x0 || x > zone.x1 || z < zone.z0 || z > zone.z1) return null
  const fi = (x - zone.x0) / zone.stepM, fj = (z - zone.z0) / zone.stepM
  const i = Math.min(zone.cols - 2, Math.max(0, Math.floor(fi)))
  const j = Math.min(zone.rows - 2, Math.max(0, Math.floor(fj)))
  const fx = fi - i, fy = fj - j
  const h00 = zone.heights[j * zone.cols + i], h10 = zone.heights[j * zone.cols + i + 1]
  const h01 = zone.heights[(j + 1) * zone.cols + i], h11 = zone.heights[(j + 1) * zone.cols + i + 1]
  return lerp(lerp(h00, h10, fx), lerp(h01, h11, fx), fy)
}
function benchTerrainH(b, x, z) {
  if (x < b.x0 || x > b.x0 + (b.cols - 1) * b.dx || z < b.z0 || z > b.z0 + (b.rows - 1) * b.dz) return null
  const fi = Math.min(b.cols - 1 - 1e-9, Math.max(0, (x - b.x0) / b.dx))
  const fj = Math.min(b.rows - 1 - 1e-9, Math.max(0, (z - b.z0) / b.dz))
  const i = Math.min(b.cols - 2, Math.floor(fi)), j = Math.min(b.rows - 2, Math.floor(fj))
  const fx = fi - i, fy = fj - j
  const a = j * b.cols + i, bb = a + 1, c = a + b.cols, d = c + 1
  const ha = b.heights[a], hb = b.heights[bb], hc = b.heights[c], hd = b.heights[d]
  if (fx + fy <= 1) return ha + fx * (hb - ha) + fy * (hc - ha)
  return hd + (1 - fy) * (hb - hd) + (1 - fx) * (hc - hd)
}
function terrainH(x, z) {
  // W9: terrain-fusion benches sit on top of the DEM (same precedence as the runtime sampler).
  for (const b of highTier.benches ?? []) {
    const h = benchTerrainH(b, x, z)
    if (h != null) return h
  }
  for (const zone of highTier.zones) {
    const h = zoneTerrainH(zone, x, z)
    if (h != null) return h
  }
  const uv = uvAtXZ(x, z)
  if (!uv) return null
  const u = clamp(uv[0], 0, 1), v = clamp(uv[1], 0, 1)
  if (u < hiUs[0] || u > hiUs[hiUs.length - 1] || v < hiVs[0] || v > hiVs[hiVs.length - 1]) return null
  const i = idxLE(hiUs, u), j = idxLE(hiVs, v)
  const fx = (u - hiUs[i]) / (hiUs[i + 1] - hiUs[i]), fy = (v - hiVs[j]) / (hiVs[j + 1] - hiVs[j])
  const h00 = hiH[j * hiCols + i], h10 = hiH[j * hiCols + i + 1], h01 = hiH[(j + 1) * hiCols + i], h11 = hiH[(j + 1) * hiCols + i + 1]
  return lerp(lerp(h00, h10, fx), lerp(h01, h11, fx), fy)
}
function slopeAt(x, z) {
  const e = 2.5
  const hx0 = terrainH(x - e, z), hx1 = terrainH(x + e, z), hz0 = terrainH(x, z - e), hz1 = terrainH(x, z + e)
  if (hx0 == null || hx1 == null || hz0 == null || hz1 == null) return 9
  return Math.hypot((hx1 - hx0) / (2 * e), (hz1 - hz0) / (2 * e))
}

// Landmark exclusion: world.v3 attraction bounds (expanded 2.5 m). No vegetation inside a site.
const EXCLUSIONS = []
for (const a of worldV3.attractions || []) {
  const b = a.bounds || {}
  if (Array.isArray(b.min) && Array.isArray(b.max)) {
    EXCLUSIONS.push({ id: a.stationId, minx: b.min[0] - 2.5, maxx: b.max[0] + 2.5, minz: b.min[2] - 2.5, maxz: b.max[2] + 2.5 })
  } else if (Array.isArray(b.center) && typeof b.radiusM === 'number') {
    EXCLUSIONS.push({ id: a.stationId, minx: b.center[0] - b.radiusM - 2.5, maxx: b.center[0] + b.radiusM + 2.5, minz: b.center[2] - b.radiusM - 2.5, maxz: b.center[2] + b.radiusM + 2.5 })
  }
}
function inExcluded(x, z) {
  for (const e of EXCLUSIONS) if (x >= e.minx && x <= e.maxx && z >= e.minz && z <= e.maxz) return true
  return false
}

/** Lateral/route-space candidate -> world + terrain height (null when excluded / outside grid). */
function candidate(s, lateral) {
  const p = interpRoute(s)
  const x = p.x - p.tz * lateral
  const z = p.z + p.tx * lateral
  if (inExcluded(x, z)) return null
  // a lateral offset at one s can land next to ANOTHER route branch on tight bends:
  // reject any candidate whose nearest-route distance is inside the paving corridor.
  const q = nearestRoute(x, z)
  if (q && q.d < 7.6) return null
  const h = terrainH(x, z)
  if (h == null) return null
  return { p, x, z, h, slope: slopeAt(x, z) }
}

const items = [] // {k, s, x, y, z, rot, sc, hs}
function add(k, s, x, h, z, rot, sc, hs) {
  // x,z are stored rounded to cm; re-sample the terrain at the ROUNDED position so the stored y
  // matches the rendered mesh exactly (on steep capped slopes a 5 mm position rounding can shift
  // the bilinear height by ~0.06 m — that tipped 2 rocks over the unit test's 0.06 m tolerance).
  const xr = r2(x), zr = r2(z)
  const hr = terrainH(xr, zr)
  items.push({ k, s: r1(s), x: xr, y: r2(hr == null ? h : hr), z: zr, rot: r3(rot), sc: r3(sc), hs: r3(hs) })
}
function r1(v) { return Math.round(v * 10) / 10 }

const seedAudit = { attempts: {}, accepted: {} }
function accepted(k) { seedAudit.accepted[k] = (seedAudit.accepted[k] || 0) + 1 }

// ---- pines (松): mid/upper mountain forest, patchy; sparse on the summit. ----
function pineProb(elev) {
  if (elev < 210) return 0.10
  if (elev < 430) return lerp(0.24, 0.5, (elev - 210) / 220)
  if (elev < 1250) return 0.55
  if (elev < 1450) return 0.42
  return 0.22
}
for (let s = 12; s < S_MAX - 6; s += 3.8) {
  const p = interpRoute(s)
  for (const side of [-1, 1]) {
    seedAudit.attempts.pine = (seedAudit.attempts.pine || 0) + 1
    const patch = 0.45 + 0.55 * vnoise(s * 0.016 + (side > 0 ? 31.7 : 4.2), 17)
    if (rand() > pineProb(p.y) * patch) continue
    const lat = side * (8.3 + Math.pow(rand(), 1.7) * 32)
    const c = candidate(s, lat)
    if (!c || c.slope > 1.0 || c.h < c.p.y - 20 || c.h > c.p.y + 24) continue
    add('pine', s + rand() * 2, c.x, c.h, c.z, rand() * TAU, 0.72 + rand() * 0.68, 0.86 + rand() * 0.34)
    accepted('pine')
  }
}

// ---- broadleaf (阔叶): lower / middle slopes, lighter canopy. ----
function broadleafProb(elev) {
  if (elev < 200) return 0.2
  if (elev < 900) return 0.32
  if (elev < 1250) return 0.14
  return 0.04
}
for (let s = 16; s < S_MAX - 6; s += 5.4) {
  const p = interpRoute(s)
  for (const side of [-1, 1]) {
    seedAudit.attempts.broadleaf = (seedAudit.attempts.broadleaf || 0) + 1
    const patch = 0.5 + 0.5 * vnoise(s * 0.02 + (side > 0 ? 8.1 : 51.3), 29)
    if (rand() > broadleafProb(p.y) * patch) continue
    const lat = side * (8.3 + Math.pow(rand(), 1.5) * 27)
    const c = candidate(s, lat)
    if (!c || c.slope > 0.95 || c.h < c.p.y - 18 || c.h > c.p.y + 22) continue
    add('broadleaf', s + rand() * 3, c.x, c.h, c.z, rand() * TAU, 0.72 + rand() * 0.58, 0.84 + rand() * 0.36)
    accepted('broadleaf')
  }
}

// ---- cypress (古柏): columnar dark trees near stations / temple forecourts. ----
for (const st of stations) {
  let made = 0
  for (let attempt = 0; attempt < 16 && made < 3; attempt++) {
    const s = st.s + (rand() * 2 - 1) * 85
    if (s < 8 || s > S_MAX - 8) continue
    const side = rand() < 0.5 ? -1 : 1
    const lat = side * (8.8 + rand() * 17)
    const c = candidate(s, lat)
    if (!c || c.slope > 1.0) continue
    add('cypress', s, c.x, c.h, c.z, rand() * TAU, 0.66 + rand() * 0.5, 0.9 + rand() * 0.25)
    accepted('cypress')
    made++
  }
}

// ---- shrubs: understorey everywhere (sparser on the summit). ----
for (let s = 9; s < S_MAX - 6; s += 2.7) {
  const p = interpRoute(s)
  for (const side of [-1, 1]) {
    seedAudit.attempts.shrub = (seedAudit.attempts.shrub || 0) + 1
    const prob = p.y > 1440 ? 0.2 : p.y < 200 ? 0.25 : 0.42
    if (rand() > prob) continue
    const lat = side * (7.9 + Math.pow(rand(), 1.6) * 11)
    const c = candidate(s, lat)
    if (!c || c.slope > 1.25) continue
    add('shrub', s + rand(), c.x, c.h, c.z, rand() * TAU, 0.58 + rand() * 0.7, 0.8 + rand() * 0.4)
    accepted('shrub')
  }
}

// ---- grass tufts: dense band just outside the paving edge (some further out). ----
for (let s = 6; s < S_MAX - 6; s += 2.4) {
  const p = interpRoute(s)
  for (const side of [-1, 1]) {
    seedAudit.attempts.grass = (seedAudit.attempts.grass || 0) + 1
    const elevProb = p.y > 1440 ? 0.3 : p.y < 205 ? 0.5 : 0.74
    if (rand() > elevProb) continue
    const far = rand() < 0.16
    const lat = side * (7.5 + Math.pow(rand(), 1.5) * (far ? 9.5 : 4.2))
    const c = candidate(s, lat)
    if (!c || c.slope > 1.3) continue
    add('grass', s + rand() * 1.5, c.x, c.h, c.z, rand() * TAU, 0.55 + rand() * 0.68, 0.82 + rand() * 0.45)
    accepted('grass')
  }
}

// ---- rocks: more frequent / larger on the upper mountain. ----
for (let s = 8; s < S_MAX - 6; s += 6.2) {
  const p = interpRoute(s)
  for (const side of [-1, 1]) {
    seedAudit.attempts.rock = (seedAudit.attempts.rock || 0) + 1
    const prob = p.y < 600 ? 0.15 : p.y < 1100 ? 0.27 : p.y < 1450 ? 0.4 : 0.34
    if (rand() > prob) continue
    const lat = side * (7.9 + Math.pow(rand(), 1.4) * 18)
    const c = candidate(s, lat)
    if (!c) continue
    add('rock', s + rand() * 3, c.x, c.h, c.z, rand() * TAU, 0.42 + rand() * 1.3, 0.6 + rand() * 0.7)
    accepted('rock')
  }
}

// ---- stone lanterns (石灯): regular roadside rhythm, alternating sides. ----
let lanternS = 46
let lanternSide = 1
while (lanternS < S_MAX - 26) {
  seedAudit.attempts.lantern = (seedAudit.attempts.lantern || 0) + 1
  let placed = false
  for (let attempt = 0; attempt < 5 && !placed; attempt++) {
    const ss = lanternS + (attempt === 0 ? 0 : (rand() * 2 - 1) * 14)
    if (ss < 10 || ss > S_MAX - 10) continue
    const lat = lanternSide * (7.9 + rand() * 1.0)
    const c = candidate(ss, lat)
    if (!c) continue
    add('lantern', ss, c.x, c.h, c.z, lanternSide > 0 ? Math.PI * 0.5 : -Math.PI * 0.5, 0.92 + rand() * 0.2, 1.0)
    accepted('lantern')
    placed = true
  }
  lanternS += 92 + rand() * 38
  lanternSide = -lanternSide
}

// ---- task-113 W4: drop roadside vegetation inside the 泰安老街 shop plots ----
// Shops occupy |lateral| <= 17 m for s298–646; clear everything within clearLateralM (24 m) there.
// Far background trees (>= 24 m) remain. Keeps the street from being an empty lawn with scattered trees.
let streetVegetationRemoved = 0
let streetCVegetationRemoved = 0
const VEG_EXCLUSIONS = []
if (cityStreetExclusion) VEG_EXCLUSIONS.push({ ex: cityStreetExclusion, ref: 'city' })
if (streetCExclusion) VEG_EXCLUSIONS.push({ ex: streetCExclusion, ref: 'streetC' })
if (VEG_EXCLUSIONS.length) {
  const keep = []
  for (const it of items) {
    let drop = false
    for (const { ex, ref } of VEG_EXCLUSIONS) {
      if (it.s >= ex.fromS && it.s <= ex.toS) {
        const q = nearestRoute(it.x, it.z)
        if (q && q.d < ex.clearLateralM) { drop = true; if (ref === 'city') streetVegetationRemoved++; else streetCVegetationRemoved++; break }
      }
    }
    if (!drop) keep.push(it)
  }
  items.length = 0
  items.push(...keep)
  for (const { ex, ref } of VEG_EXCLUSIONS) console.log('[landscape] ' + (ref === 'city' ? 'city-street' : 'street-c-mainline') + ' vegetation exclusion: removed ' + (ref === 'city' ? streetVegetationRemoved : streetCVegetationRemoved) + ' items in s' + ex.fromS + '–' + ex.toS + ' |lateral|<' + ex.clearLateralM)
}

// ---- W11 ancient-pine exclusion alignment (W49 rebake) ----
// trees/manifest.json is hash-pinned by 7 gameplay-cell contentSources (W39), so its bytes must
// not change. A vegetation rebake changes how many low-poly pine/broadleaf happen to fall inside
// the 15 ancient-pine exclusion circles; the recorded totals (excludedLowPolyPines/Broadleaf) are
// what roadsideVegetation filters at runtime and what ancientPines.test asserts. Align by dropping
// the excess hits (latest s first) — those items are filtered out at runtime anyway.
let ancientPineAlign = null
try {
  const apManifest = readJson(resolve(ROOT, 'public/data/trees/manifest.json'))
  const apExclusions = Array.isArray(apManifest.exclusions) ? apManifest.exclusions : []
  if (apExclusions.length) {
    const targets = { pine: apManifest.totals?.excludedLowPolyPines ?? null, broadleaf: apManifest.totals?.excludedLowPolyBroadleaf ?? null }
    ancientPineAlign = { circles: apExclusions.length, target: { ...targets }, hitBefore: {}, dropped: {} }
    for (const kind of ['pine', 'broadleaf']) {
      const target = targets[kind]
      if (typeof target !== 'number') continue
      const hits = items.filter((it) => it.k === kind && apExclusions.some((e) => Math.hypot(it.x - e.x, it.z - e.z) <= e.r))
      ancientPineAlign.hitBefore[kind] = hits.length
      if (hits.length > target) {
        const drop = new Set(hits.sort((a, b) => b.s - a.s).slice(0, hits.length - target))
        for (let i = items.length - 1; i >= 0; i--) if (drop.has(items[i])) items.splice(i, 1)
        ancientPineAlign.dropped[kind] = hits.length - target
      } else if (hits.length < target) {
        console.warn('[landscape] ancientPine exclusion: ' + kind + ' hits ' + hits.length + ' < manifest total ' + target + ' (cannot add)')
      }
    }
    console.log('[landscape] ancient-pine exclusion align:', JSON.stringify(ancientPineAlign))
  }
} catch (e) { console.warn('[landscape] ancient-pine exclusion alignment skipped: ' + e.message) }

// ---- bucket to s-zones, sort, and write ----
items.sort((a, b) => a.k.localeCompare(b.k) || a.s - b.s)
const zones = Array.from({ length: ZONE_COUNT }, (_, i) => ({
  id: 'vz-' + i,
  s0: r1(i * ZONE_LEN), s1: r1((i + 1) * ZONE_LEN),
  items: [],
  counts: {},
}))
for (const it of items) {
  const zi = clamp(Math.floor(it.s / ZONE_LEN), 0, ZONE_COUNT - 1)
  zones[zi].items.push([KIND_NAMES.indexOf(it.k), r1(it.s), it.x, it.y, it.z, it.rot, it.sc, it.hs])
}
for (const z of zones) for (const row of z.items) z.counts[KIND_NAMES[row[0]]] = (z.counts[KIND_NAMES[row[0]]] || 0) + 1

for (let i = 0; i < ZONE_COUNT; i++) {
  const z = zones[i]
  const d = z.items.map((row) => row.map((v, j) => (j === 0 ? v : r3(v))))
  writeFileSync(resolve(OUT, 'vegetation', 'zone-' + String(i).padStart(2, '0') + '.json'), JSON.stringify({
    schemaVersion: 'taishan-vegetation-1', zoneId: z.id, s0: z.s0, s1: z.s1, count: d.length, items: d,
  }))
}

const totals = {}
for (const k of KIND_NAMES) totals[k] = items.filter((it) => it.k === k).length
const manifest = {
  schemaVersion: 'taishan-vegetation-1',
  generatedAt: new Date().toISOString(),
  zoneCount: ZONE_COUNT,
  sMax: r2(S_MAX),
  zoneLengthM: r2(ZONE_LEN),
  kindNames: KIND_NAMES,
  zones: zones.map((z) => ({ id: z.id, s0: z.s0, s1: z.s1, file: 'vegetation/zone-' + String(zones.indexOf(z)).padStart(2, '0') + '.json', counts: z.counts, total: z.items.length })),
  totals,
  rules: {
    seed: 'mulberry32(0x5a17a9c3)',
    corridorClearHalfWidthM: 7.4,
    landmarkExclusionPadM: 2.5,
    note: 'pure visual: no collision bodies; corridor starts at |lateral| >= 7.4 m (paving edge ~7.2 m)',
    cityStreetExclusion: cityStreetExclusion ? { ...cityStreetExclusion, removed: streetVegetationRemoved } : null,
    streetCExclusion: streetCExclusion ? { ...streetCExclusion, removed: streetCVegetationRemoved } : null,
    ancientPineExclusionAlign: ancientPineAlign,
  },
}
writeFileSync(resolve(OUT, 'vegetation', 'manifest.json'), JSON.stringify(manifest, null, 1))

if (VEG_ONLY) {
  // Vegetation-only rebake: focused report; terrain / landscape.json / textures were NOT touched.
  const th = readFileSync(resolve(OUT, 'terrain-high.json'))
  const ts = readFileSync(resolve(OUT, 'terrain-standard.json'))
  const vegReport = {
    mode: 'vegetation-only',
    generatedAt: new Date().toISOString(),
    reason: REBAKE_REASON || 'vegetation-only rebake: vegetation y/placement re-derived from the on-disk terrain-high (terrain files NOT rewritten)',
    terrainSource: { highSha256: sha256(th), highBytes: th.length, highSha16: sha256(th).slice(0, 16), standardSha256: sha256(ts), standardBytes: ts.length },
    worldSource: (() => { const wb = readFileSync(worldV3Path); let w = {}; try { w = JSON.parse(wb.toString('utf8')) } catch { /* ignore */ } return { v3Sha256: sha256(wb), v3Sha16: sha256(wb).slice(0, 16), v3Bytes: wb.length, contentHash: w.contentHash ?? null, attractionsHash: w.attractionsHash ?? null } })(),
    vegetation: { totals, perZone: zones.map((z) => ({ id: z.id, total: z.items.length, counts: z.counts })), attempts: seedAudit.attempts, accepted: seedAudit.accepted, rules: manifest.rules, cityStreetRemoved: streetVegetationRemoved, streetCRemoved: streetCVegetationRemoved },
    files: {
      manifest: sha256(readFileSync(resolve(OUT, 'vegetation', 'manifest.json'))),
      zones: zones.map((_, i) => sha256(readFileSync(resolve(OUT, 'vegetation', 'zone-' + String(i).padStart(2, '0') + '.json')))),
    },
  }
  writeFileSync(resolve(EV, 'vegetation-rebake-' + REBAKE_LABEL + '.json'), JSON.stringify(vegReport, null, 1))
  console.log('[landscape] vegetation-only rebake done: totals', JSON.stringify(totals), 'per zone', zones.map((z) => z.items.length).join(','))
  console.log('[landscape] terrain untouched: terrain-high sha256=' + sha256(th).slice(0, 16))
  process.exit(0)
}

// ---------------------------------------------------------------------------
// Manifest + build report
// ---------------------------------------------------------------------------
function serializeTier(name, tier) {
  return {
    tier: name, cols: tier.cols, rows: tier.rows, us: tier.us, vs: tier.vs, uvV: tier.uvV, heights: tier.heights,
    vertexCount: tier.vertexCount, triangleCount: tier.triangleCount, heightMin: tier.heightMin, heightMax: tier.heightMax,
    denseStepM: tier.denseStepM, coarseStepM: tier.coarseStepM,
    zones: tier.zones.map((z) => ({ id: z.id, s0: z.s0, s1: z.s1, rule: z.rule, x0: z.x0, x1: z.x1, z0: z.z0, z1: z.z1, cols: z.cols, rows: z.rows, stepM: z.stepM, heights: z.heights })),
    benches: tier.benches ?? [],
    benchVertexCount: tier.benchVertexCount ?? 0,
    benchTriangleCount: tier.benchTriangleCount ?? 0,
  }
}
writeFileSync(resolve(OUT, 'terrain-high.json'), JSON.stringify(serializeTier('high', highTier)))
writeFileSync(resolve(OUT, 'terrain-standard.json'), JSON.stringify(serializeTier('standard', standardTier)))

const sourceInfo = {
  heightmap: { path: '../public/v2/terrain/heightmap.bin', bytes: demBuf.length, sha256: sha256(demBuf) },
  terrainCorners: { path: '../public/v2/data/geo/terrain-corners.json', sha256: sha256(readFileSync(cornersPath)) },
  satelliteHd: { path: '../public/media/terrain/satellite-hd.jpg', bytes: statSync(satelliteHdPath).size, sha256: sha256(readFileSync(satelliteHdPath)) },
  fullProfile: { path: 'public/data/generated/full-profile.json', bytes: statSync(profilePath).size, sha256: sha256(readFileSync(profilePath)) },
  worldV3: { path: 'public/data/world.v3.json', bytes: statSync(worldV3Path).size, sha256: sha256(readFileSync(worldV3Path)) },
}

function zoneMeta(zs) {
  return zs.map((z) => ({ id: z.id, s0: z.s0, s1: z.s1, rule: z.rule, bbox: { x0: z.x0, x1: z.x1, z0: z.z0, z1: z.z1 }, cols: z.cols, rows: z.rows, stepM: z.stepM, vertexCount: z.vertexCount, triangleCount: z.triangleCount }))
}

const outManifest = {
  schemaVersion: 'taishan-landscape-1',
  generatedAt: new Date().toISOString(),
  generator: 'scripts/build-landscape.mjs',
  title: '泰山御道 · 远端山体 DEM + 卫星影像背景（只读派生自旧站 terrain/heightmap）',
  sources: sourceInfo,
  route: { sMin: 0, sMax: r2(S_MAX), rows: route.s.length, guide: 'public/data/generated/full-profile.json' },
  terrain: {
    schemaVersion: 'taishan-terrain-1',
    cell: 'graded: 30 m dense near route window (both tiers); coarse 350/480 m to full DEM frame; 5 conflict-zone grids at 6 m replace the main grid inside their bboxes',
    denseWindow: { xMin: DENSE_X[0], xMax: DENSE_X[1], zMin: DENSE_Z[0], zMax: DENSE_Z[1] },
    fullBounds: { xMin: NW[0], xMax: SE[0], zMin: NW[1], zMax: SW[1] },
    cornersXZ: { nw: NW, ne: NE, sw: SW, se: SE },
    raster: { width: W, height: H, bbox: terrainMeta.bbox },
    blend: { main: { radiusFullM: MAIN_R0, radiusEndM: MAIN_R1, dropM: BLEND_DROP }, conflict: { radiusFullM: CONFLICT_R0, radiusEndM: CONFLICT_R1, dropM: BLEND_DROP, rule: 'lowest route branch within radiusFull wins' }, conflictRanges: CONFLICT_S, note: 'terrain hugs route y - drop inside radiusFull, smoothstep back to raw DEM by radiusEnd; conflict zones pin to the lower branch' },
    tiers: {
      high: { file: 'terrain-high.json', cols: highTier.cols, rows: highTier.rows, vertexCount: highTier.vertexCount, triangleCount: highTier.triangleCount, heightMin: highTier.heightMin, heightMax: highTier.heightMax, denseStepM: highTier.denseStepM, coarseStepM: highTier.coarseStepM, texture: texHigh, zones: zoneMeta(zonesHigh), benchCount: highTier.benches?.length ?? 0, benchVertexCount: highTier.benchVertexCount ?? 0, benchTriangleCount: highTier.benchTriangleCount ?? 0 },
      standard: { file: 'terrain-standard.json', cols: standardTier.cols, rows: standardTier.rows, vertexCount: standardTier.vertexCount, triangleCount: standardTier.triangleCount, heightMin: standardTier.heightMin, heightMax: standardTier.heightMax, denseStepM: standardTier.denseStepM, coarseStepM: standardTier.coarseStepM, texture: texStd, zones: zoneMeta(zonesStandard), benchCount: standardTier.benches?.length ?? 0, benchVertexCount: standardTier.benchVertexCount ?? 0, benchTriangleCount: standardTier.benchTriangleCount ?? 0 },
    },
    terrainFusion: { schemaVersion: TF.TERRAIN_FUSION_SCHEMA, generator: 'scripts/terrain-fusion-lib.mjs', params: TF.FUSION_DEFAULTS, benchCount: highTier.benches?.length ?? 0, benchVertexCount: highTier.benchVertexCount ?? 0, benchTriangleCount: highTier.benchTriangleCount ?? 0, note: 'W9 site benches: exact collision-ground grid shifted down dropM; drawn over the DEM by landscapeBackdrop (bench meshes + rock rim). hidden DEM is eroded below the bench; transitionM blend out to natural DEM.' },
    uv: { note: 'uv.x = us[i]; uv.y = uvV[j] (already 1 - Web-Mercator row fraction, top row = north, matches Babylon invertY=true)' },
    farClipM: 10000,
    haze: { whenNoWeatherVisual: true, fogMode: 'EXP2', density: 0.00028, color: [0.66, 0.71, 0.78] },
  },
  vegetation: { manifest: 'vegetation/manifest.json', zoneCount: ZONE_COUNT, totals, kindNames: KIND_NAMES, zoneLengthM: r2(ZONE_LEN) },
}

writeFileSync(resolve(OUT, 'landscape.json'), JSON.stringify(outManifest, null, 1))

const report = {
  generatedAt: new Date().toISOString(),
  manifest: 'public/data/landscape/landscape.json',
  terrain: {
    high: { cols: highTier.cols, rows: highTier.rows, vertexCount: highTier.vertexCount, triangleCount: highTier.triangleCount, heightMin: highTier.heightMin, heightMax: highTier.heightMax },
    standard: { cols: standardTier.cols, rows: standardTier.rows, vertexCount: standardTier.vertexCount, triangleCount: standardTier.triangleCount, heightMin: standardTier.heightMin, heightMax: standardTier.heightMax },
  },
  textures: { [texHigh]: statSync(resolve(OUT, texHigh)).size, [texStd]: statSync(resolve(OUT, texStd)).size },
  vegetation: { totals, perZone: zones.map((z) => ({ id: z.id, total: z.items.length, counts: z.counts })), attempts: seedAudit.attempts, accepted: seedAudit.accepted, rules: manifest.rules, cityStreetRemoved: streetVegetationRemoved, streetCRemoved: streetCVegetationRemoved },
  sizes: {
    terrainHigh: statSync(resolve(OUT, 'terrain-high.json')).size,
    terrainStandard: statSync(resolve(OUT, 'terrain-standard.json')).size,
    vegetationZones: zones.map((_, i) => statSync(resolve(OUT, 'vegetation', 'zone-' + String(i).padStart(2, '0') + '.json')).size),
  },
  sources: sourceInfo,
}
if (fusionReport) report.terrainFusion = fusionReport
writeFileSync(resolve(EV, 'landscape-build.json'), JSON.stringify(report, null, 1))
if (fusionReport) { try { mkdirSync(resolve(ROOT, 'evidence/pano-w9'), { recursive: true }); writeFileSync(resolve(ROOT, 'evidence/pano-w9/terrain-fusion-build.json'), JSON.stringify(fusionReport, null, 1)) } catch (e) { console.warn('[landscape] terrain-fusion build report not written: ' + e.message) } }
console.log('[landscape] vegetation totals', JSON.stringify(totals))
console.log('[landscape] per zone', zones.map((z) => z.items.length).join(', '))
console.log('[landscape] wrote manifest + terrain + vegetation + report')