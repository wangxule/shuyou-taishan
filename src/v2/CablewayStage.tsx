/**
 * 中天门索道 · 下山动画舞台。
 *
 * 真实 OSM aerialway 线位（数据来自 data/v2/geo/cableways.json，两条 ways 39046180 / 169049695）
 * 取自 2026-12-18 的 OpenStreetMap 快照；站址与官方 2078 m 全长来自同一数据文件。
 * 塔架位置、塔高、缆索净空/垂度与站房体量为渲染示意（OSM aerialway 不含塔位、垂度与站房高度）。
 * 距离场（DEM）来自 data/terrain/heightmap.bin（512×512，SRTM / AWS Terrain Tiles）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import cablewaysJson from '../../data/v2/geo/cableways.json'
import terrainCornersJson from '../../data/v2/geo/terrain-corners.json'
import { asset } from '../lib/asset'
import '../styles/cableway.css'

/* ───────────────────────────── data model ───────────────────────────── */

interface RawStation {
  role: string
  name: string
  endpoint: number[]
  endpointElevationM: number
}
interface RawLine {
  osmWayId: number
  name: string
  lengthM: number
  pointCount: number
  points: number[][]
}
interface RawCableway {
  id: string
  name: string
  lengthM: number
  officialLengthM: number
  lengthDeltaPct: number
  lines: RawLine[]
  stations: RawStation[]
  officialSource: string
  notes: string
}
interface CablewaysDoc {
  caveats: string[]
  cableways: RawCableway[]
  source: { attribution: string; osmSnapshot: string }
}

const CABLE_DOC = cablewaysJson as CablewaysDoc
const CABLEWAY = CABLE_DOC.cableways.find((item) => item.id === 'cable-zhongtianmen') ?? CABLE_DOC.cableways[0]
const UPPER_STATION = CABLEWAY.stations.find((item) => item.role === 'upper') ?? CABLEWAY.stations[0]
const LOWER_STATION = CABLEWAY.stations.find((item) => item.role === 'lower') ?? CABLEWAY.stations[1]
const UPPER_ELEV = UPPER_STATION.endpointElevationM
const LOWER_ELEV = LOWER_STATION.endpointElevationM
const ELEV_DROP = Math.round(UPPER_ELEV - LOWER_ELEV)
const DURATION_MS = 36000

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)
const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const smooth = (t: number): number => {
  const x = clamp01(t)
  return x * x * (3 - 2 * x)
}

type XZ = [number, number]
const planXZ = (p: number[]): XZ => (p.length >= 3 ? [p[0], p[2]] : [p[0], p[1]])
const planDist = (a: number[], b: number[]): number => {
  const az = a.length >= 3 ? a[2] : a[1]
  const bz = b.length >= 3 ? b[2] : b[1]
  return Math.hypot(a[0] - b[0], az - bz)
}

/** OSM ways carry a small station loop at their ends; drop it before sampling (trim radius 60 m). */
function trimStationLoop(raw: number[][], upperEndpoint: number[]): number[][] {
  const pts = raw.map((p) => p.slice())
  if (planDist(pts[0], upperEndpoint) > planDist(pts[pts.length - 1], upperEndpoint)) pts.reverse()
  const start = pts[0]
  const end = pts[pts.length - 1]
  let k = 1
  while (k < pts.length - 1 && planDist(pts[k], start) < 60) k++
  let j = pts.length - 2
  while (j > 0 && planDist(pts[j], end) < 60) j--
  return [start, ...pts.slice(k, j + 1), end]
}

/** Fractional positions of the illustrative towers along the upper → lower track. */
const TOWER_FRACTIONS = [0.026, 0.209, 0.343, 0.619, 0.686, 0.85]
const TOWER_HEIGHT_M = 32
const TOWER_SAG_RATIO = 0.02
const TOWER_SAG_MAX_M = 14
const STATION_CLEARANCE_M = 18

interface TrackNode { s: number; ground: number; top: number }
interface Track {
  id: 'down' | 'up'
  wayId: number
  points: number[][]
  cum: number[]
  length: number
  nodes: TrackNode[]
}

function samplePlan(track: Track, s: number): { x: number; y: number; z: number } {
  const cum = track.cum
  const pts = track.points
  const sq = clamp(s, 0, track.length)
  let i = 1
  while (i < cum.length && cum[i] < sq) i++
  if (i >= cum.length) i = cum.length - 1
  const u = cum[i] > cum[i - 1] ? (sq - cum[i - 1]) / (cum[i] - cum[i - 1]) : 0
  const a = pts[i - 1]
  const b = pts[i]
  return { x: mix(a[0], b[0], u), y: mix(a[1], b[1], u), z: mix(a[2], b[2], u) }
}

function buildTrack(id: 'down' | 'up', line: RawLine): Track {
  const points = trimStationLoop(line.points, UPPER_STATION.endpoint)
  const cum: number[] = [0]
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + planDist(points[i - 1], points[i]))
  const length = cum[cum.length - 1]
  const stops = [0, ...TOWER_FRACTIONS.map((f) => f * length), length]
  const nodes: TrackNode[] = stops.map((s, idx) => {
    const isStation = idx === 0 || idx === stops.length - 1
    const endpointElev = idx === 0 ? UPPER_ELEV : LOWER_ELEV
    const ground = isStation ? endpointElev : samplePlan({ id, wayId: line.osmWayId, points, cum, length, nodes: [] }, Math.min(s, length - 0.001)).y
    return { s, ground, top: ground + (isStation ? STATION_CLEARANCE_M : TOWER_HEIGHT_M) }
  })
  return { id, wayId: line.osmWayId, points, cum, length, nodes }
}

/** OSM oneway=yes: way 169049695 runs upper→lower (down); way 39046180 runs lower→upper (up). */
const DOWN_RAW_LINE = CABLEWAY.lines.find((line) => line.osmWayId === 169049695) ?? CABLEWAY.lines[1]
const UP_RAW_LINE = CABLEWAY.lines.find((line) => line.osmWayId === 39046180) ?? CABLEWAY.lines[0]
const TRACK_DOWN = buildTrack('down', DOWN_RAW_LINE)
const TRACK_UP = buildTrack('up', UP_RAW_LINE)

interface TrackSample { x: number; y: number; z: number; ground: number; tx: number; ty: number; tz: number }

function rawSample(track: Track, p: number): { x: number; y: number; z: number; ground: number } {
  const s = clamp01(p) * track.length
  const plan = samplePlan(track, s)
  const nodes = track.nodes
  let k = 1
  while (k < nodes.length && nodes[k].s < s) k++
  if (k >= nodes.length) k = nodes.length - 1
  const a = nodes[k - 1]
  const b = nodes[k]
  const span = b.s - a.s
  const u = span > 0 ? (s - a.s) / span : 0
  const sag = Math.min(TOWER_SAG_MAX_M, span * TOWER_SAG_RATIO)
  const y = mix(a.top, b.top, u) - sag * 4 * u * (1 - u)
  return { x: plan.x, y, z: plan.z, ground: plan.y }
}

function sampleTrack(track: Track, p: number): TrackSample {
  const a = rawSample(track, p - 0.0015)
  const b = rawSample(track, p + 0.0015)
  const dx = b.x - a.x
  const dy = b.y - a.y
  const dz = b.z - a.z
  const len = Math.hypot(dx, dy, dz) || 1
  return { ...b, tx: dx / len, ty: dy / len, tz: dz / len }
}

/* ───────────────────────────── elevation profile ───────────────────────────── */

const PROFILE = (() => {
  const W = 260
  const H = 116
  const left = 30
  const right = 12
  const top = 12
  const bottom = 14
  const minE = 760
  const maxE = 1480
  const mapX = (p: number): number => left + p * (W - left - right)
  const mapY = (elev: number): number => top + (1 - (elev - minE) / (maxE - minE)) * (H - top - bottom)
  const N = 84
  const cable: string[] = []
  const ground: string[] = []
  for (let i = 0; i <= N; i++) {
    const p = i / N
    const smp = rawSample(TRACK_DOWN, p)
    const x = mapX(p)
    cable.push((i === 0 ? 'M' : 'L') + x.toFixed(1) + ' ' + mapY(smp.y).toFixed(1))
    ground.push((i === 0 ? 'M' : 'L') + x.toFixed(1) + ' ' + mapY(smp.ground).toFixed(1))
  }
  const groundPath = ground.join(' ') + ' L' + mapX(1).toFixed(1) + ' ' + (H - bottom) + ' L' + mapX(0).toFixed(1) + ' ' + (H - bottom) + ' Z'
  const cablePath = cable.join(' ')
  const towers = TRACK_DOWN.nodes.slice(1, -1).map((node) => ({
    x: mapX(node.s / TRACK_DOWN.length),
    y: mapY(node.top),
    yGround: mapY(node.ground),
  }))
  return { W, H, left, right, top, bottom, mapX, mapY, cablePath, groundPath, towers }
})()

/* ───────────────────────────── narrative phases ───────────────────────────── */

interface Phase { at: number; title: string; body: string }
const PHASES: Phase[] = [
  {
    at: 0,
    title: '月观峰 · 启程',
    body: '从海拔 1428 米的月观峰上站出发——上站紧邻南天门，缆线由此一路向东南降向中天门。',
  },
  {
    at: 0.14,
    title: '掠过山脊',
    body: '吊厢沿 OSM 实测线位缓缓下行，缆线下方是泰山南麓层叠的松林与山脊。',
  },
  {
    at: 0.4,
    title: '飞越深谷',
    body: '塔架一座接一座退到身后；谷底在脚下展开，中天门的方向渐渐清晰。',
  },
  {
    at: 0.68,
    title: '回望南天门',
    body: '回头望去，月观峰与南天门的方向已高高在上；前方，中天门的站房在松林尽头露出屋脊。',
  },
  {
    at: 0.88,
    title: '抵达中天门',
    body: '吊厢驶入中天门索道站，海拔降到 821 米。乘索道可省去十八盘，红门御道也在此接驳。',
  },
]

function phaseAt(p: number): { index: number; phase: Phase } {
  let index = 0
  for (let i = 0; i < PHASES.length; i++) if (p >= PHASES[i].at) index = i
  return { index, phase: PHASES[index] }
}

/* ───────────────────────────── camera keys ───────────────────────────── */

interface CameraKey {
  p: number
  back: number
  side: number
  up: number
  lookBack: number
  lookSide: number
  lookUp: number
}

const CAMERA_KEYS: CameraKey[] = [
  { p: 0.0, back: 112, side: -82, up: 48, lookBack: 46, lookSide: 0, lookUp: -26 },
  { p: 0.08, back: 78, side: -44, up: 31, lookBack: 34, lookSide: 0, lookUp: -10 },
  { p: 0.2, back: 48, side: -6, up: 24, lookBack: 26, lookSide: 0, lookUp: -8 },
  { p: 0.36, back: 34, side: 26, up: 20, lookBack: 18, lookSide: 0, lookUp: -6 },
  { p: 0.52, back: 22, side: 58, up: 18, lookBack: 12, lookSide: 0, lookUp: -4 },
  { p: 0.68, back: 6, side: 74, up: 22, lookBack: 14, lookSide: 0, lookUp: -4 },
  { p: 0.82, back: -34, side: 38, up: 15, lookBack: 0, lookSide: 0, lookUp: -4 },
  { p: 0.86, back: -15, side: 60, up: 22, lookBack: 12, lookSide: 0, lookUp: -6 },
  { p: 0.92, back: 34, side: 32, up: 24, lookBack: 90, lookSide: 0, lookUp: -10 },
  { p: 0.97, back: 24, side: 82, up: 36, lookBack: 55, lookSide: 0, lookUp: -13 },
  { p: 1.0, back: 20, side: 112, up: 38, lookBack: 42, lookSide: 0, lookUp: -14 },
]

function cameraKeyAt(p: number): CameraKey {
  const q = clamp01(p)
  let i = 1
  while (i < CAMERA_KEYS.length - 1 && CAMERA_KEYS[i].p < q) i++
  const a = CAMERA_KEYS[i - 1]
  const b = CAMERA_KEYS[i]
  const t = smooth((q - a.p) / Math.max(1e-6, b.p - a.p))
  return {
    p: q,
    back: mix(a.back, b.back, t),
    side: mix(a.side, b.side, t),
    up: mix(a.up, b.up, t),
    lookBack: mix(a.lookBack, b.lookBack, t),
    lookSide: mix(a.lookSide, b.lookSide, t),
    lookUp: mix(a.lookUp, b.lookUp, t),
  }
}

/** Camera position/target before terrain clamping (pure; also used to keep trees off the lens). */
function cameraPathAt(p: number, fit = 1): { x: number; y: number; z: number; tx: number; ty: number; tz: number } {
  const q = clamp01(p)
  const hero = sampleTrack(TRACK_DOWN, q)
  const hl = Math.hypot(hero.tx, hero.tz) || 1
  const tx = hero.tx / hl
  const tz = hero.tz / hl
  const rx = -tz
  const rz = tx
  const key = cameraKeyAt(q)
  return {
    x: hero.x - tx * key.back * fit + rx * key.side * fit,
    y: hero.y + key.up * fit,
    z: hero.z - tz * key.back * fit + rz * key.side * fit,
    tx: hero.x + tx * key.lookBack * fit + rx * key.lookSide * fit,
    ty: hero.y + key.lookUp * fit,
    tz: hero.z + tz * key.lookBack * fit + rz * key.lookSide * fit,
  }
}

/* ───────────────────────────── deterministic random ───────────────────────────── */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/* ───────────────────────────── DEM (SRTM 512×512, bilinear on the UTM corner quad) ───────────────────────────── */

const DEM_W = terrainCornersJson.terrain.width
const DEM_H = terrainCornersJson.terrain.height
const DEM_NW = terrainCornersJson.cornersXZ.nw
const DEM_NE = terrainCornersJson.cornersXZ.ne
const DEM_SW = terrainCornersJson.cornersXZ.sw
const DEM_SE = terrainCornersJson.cornersXZ.se

type DemSampler = (x: number, z: number) => number

function createDemSampler(data: Uint16Array): DemSampler {
  const [ax, az] = DEM_NW
  const [bx, bz] = DEM_NE
  const [cx, cz] = DEM_SW
  const [dx, dz] = DEM_SE
  const W = DEM_W
  const H = DEM_H
  return (x: number, z: number): number => {
    let u = (x - ax) / (bx - ax)
    let v = (z - az) / (cz - az)
    for (let i = 0; i < 5; i++) {
      const f1 = (1 - u) * (1 - v) * ax + u * (1 - v) * bx + (1 - u) * v * cx + u * v * dx - x
      const f2 = (1 - u) * (1 - v) * az + u * (1 - v) * bz + (1 - u) * v * cz + u * v * dz - z
      const j11 = (1 - v) * (bx - ax) + v * (dx - cx)
      const j12 = (1 - u) * (cx - ax) + u * (dx - bx)
      const j21 = (1 - v) * (bz - az) + v * (dz - cz)
      const j22 = (1 - u) * (cz - az) + u * (dz - bz)
      const det = j11 * j22 - j12 * j21
      if (Math.abs(det) < 1e-9) break
      u -= (j22 * f1 - j12 * f2) / det
      v -= (-j21 * f1 + j11 * f2) / det
    }
    const px = clamp(u * W - 0.5, 0, W - 1)
    const py = clamp(v * H - 0.5, 0, H - 1)
    const x0 = Math.floor(px)
    const y0 = Math.floor(py)
    const x1 = Math.min(W - 1, x0 + 1)
    const y1 = Math.min(H - 1, y0 + 1)
    const fx = px - x0
    const fy = py - y0
    return (1 - fx) * (1 - fy) * data[y0 * W + x0] + fx * (1 - fy) * data[y0 * W + x1] + (1 - fx) * fy * data[y1 * W + x0] + fx * fy * data[y1 * W + x1]
  }
}

/* ───────────────────────────── canvas textures ───────────────────────────── */

function createSkyTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 512
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('2D canvas unavailable')
  const g = ctx.createLinearGradient(0, 0, 0, 512)
  g.addColorStop(0, '#030a12')
  g.addColorStop(0.22, '#081a2a')
  g.addColorStop(0.36, '#173445')
  g.addColorStop(0.46, '#3e5c68')
  g.addColorStop(0.515, '#7d8a84')
  g.addColorStop(0.55, '#d1a273')
  g.addColorStop(0.59, '#92765d')
  g.addColorStop(0.66, '#3a4441')
  g.addColorStop(1, '#0d1416')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 1024, 512)
  const glow = ctx.createRadialGradient(360, 258, 0, 360, 258, 340)
  glow.addColorStop(0, 'rgba(255, 206, 138, 0.62)')
  glow.addColorStop(0.35, 'rgba(238, 172, 112, 0.22)')
  glow.addColorStop(1, 'rgba(238, 172, 112, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, 1024, 512)
  const glow2 = ctx.createRadialGradient(760, 262, 0, 760, 262, 300)
  glow2.addColorStop(0, 'rgba(236, 190, 143, 0.16)')
  glow2.addColorStop(1, 'rgba(236, 190, 143, 0)')
  ctx.fillStyle = glow2
  ctx.fillRect(0, 0, 1024, 512)
  const rnd = mulberry32(1717)
  for (let i = 0; i < 130; i++) {
    const x = rnd() * 1024
    const y = rnd() * 150
    const r = 0.5 + rnd() * 1.1
    ctx.fillStyle = 'rgba(235, 228, 210, ' + (0.12 + rnd() * 0.3).toFixed(2) + ')'
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  for (let i = 0; i < 5; i++) {
    const y = 238 + i * 10 + rnd() * 8
    const cg = ctx.createLinearGradient(0, y, 0, y + 16)
    cg.addColorStop(0, 'rgba(255, 221, 176, 0)')
    cg.addColorStop(0.5, 'rgba(255, 221, 176, ' + (0.06 + rnd() * 0.06).toFixed(2) + ')')
    cg.addColorStop(1, 'rgba(255, 221, 176, 0)')
    ctx.fillStyle = cg
    ctx.fillRect(0, y, 1024, 18)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  return tex
}

function createWindowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('2D canvas unavailable')
  const g = ctx.createLinearGradient(0, 0, 0, 128)
  g.addColorStop(0, '#18303a')
  g.addColorStop(0.52, '#5b4a39')
  g.addColorStop(1, '#ffcf8d')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 256, 128)
  const sheen = ctx.createLinearGradient(0, 0, 256, 128)
  sheen.addColorStop(0, 'rgba(210, 235, 240, 0.24)')
  sheen.addColorStop(0.35, 'rgba(210, 235, 240, 0)')
  ctx.fillStyle = sheen
  ctx.fillRect(0, 0, 256, 128)
  ctx.fillStyle = 'rgba(8, 16, 19, 0.85)'
  ctx.fillRect(0, 0, 256, 9)
  ctx.fillRect(0, 119, 256, 9)
  ctx.fillRect(0, 0, 9, 128)
  ctx.fillRect(247, 0, 9, 128)
  ctx.fillRect(121, 0, 12, 128)
  ctx.fillStyle = 'rgba(9, 18, 21, 0.62)'
  ctx.fillRect(0, 96, 256, 10)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.minFilter = THREE.LinearFilter
  return tex
}

/* ───────────────────────────── terrain + pine field ───────────────────────────── */

const TERRAIN_STOPS: Array<[number, string]> = [
  [520, '#183029'],
  [700, '#213d33'],
  [860, '#2d4a3a'],
  [1000, '#3c563f'],
  [1120, '#506043'],
  [1240, '#666647'],
  [1340, '#7c7152'],
  [1430, '#93815e'],
  [1520, '#a8936d'],
]

function buildTerrainMesh(dem: DemSampler): THREE.Group {
  const group = new THREE.Group()
  const xsCore: number[] = []
  for (let x = -3100; x <= -1000.01; x += 22.5) xsCore.push(x)
  const zsCore: number[] = []
  for (let z = -7100; z <= -4300.01; z += 20) zsCore.push(z)
  const xs = [-6000, -5200, -4600, -4120, -3720, -3380, ...xsCore, -760, -500, -180, 200, 700, 1300]
  const zs = [-9600, -8800, -8200, -7750, -7400, ...zsCore, -4040, -3740, -3400, -3000, -2500, -1900, -1200]
  const nx = xs.length
  const nz = zs.length
  const count = nx * nz
  const positions = new Float32Array(count * 3)
  const colors = new Float32Array(count * 3)
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const idx = iz * nx + ix
      const x = xs[ix]
      const z = zs[iz]
      const h = dem(x, z)
      positions[idx * 3] = x
      positions[idx * 3 + 1] = h
      positions[idx * 3 + 2] = z
    }
  }
  const indices: number[] = []
  for (let iz = 0; iz < nz - 1; iz++) {
    for (let ix = 0; ix < nx - 1; ix++) {
      const a = iz * nx + ix
      const b = a + 1
      const c = a + nx
      const d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const normals = geo.getAttribute('normal')
  const stops = TERRAIN_STOPS.map(([e, hex]) => ({ e, c: new THREE.Color(hex) }))
  const rock = new THREE.Color('#6b6253')
  const gold = new THREE.Color('#8c6f3c')
  const tmp = new THREE.Color()
  for (let i = 0; i < count; i++) {
    const h = positions[i * 3 + 1]
    const x = positions[i * 3]
    const z = positions[i * 3 + 2]
    const ny = normals.getY(i)
    const slope = 1 - ny
    let k = 0
    while (k < stops.length - 2 && h > stops[k + 1].e) k++
    const a = stops[k]
    const b = stops[k + 1]
    tmp.copy(a.c).lerp(b.c, clamp01((h - a.e) / (b.e - a.e)))
    const rockT = smooth((slope - 0.2) / 0.36)
    tmp.lerp(rock, rockT * 0.62)
    const n1 = (Math.sin(x * 0.011 + z * 0.017) + Math.sin(x * 0.027 - z * 0.013 + 1.3) * 0.55) / 1.55
    const n2 = Math.sin(x * 0.031 - z * 0.021 + 0.7) * 0.5 + 0.5
    tmp.multiplyScalar(1 + n1 * 0.11)
    const autumnT = smooth((n2 - 0.62) / 0.25) * smooth((h - 760) / 240) * (1 - smooth((h - 1260) / 200)) * (1 - rockT)
    tmp.lerp(gold, autumnT * 0.3)
    colors[i * 3] = tmp.r
    colors[i * 3 + 1] = tmp.g
    colors[i * 3 + 2] = tmp.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.0 })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.name = 'terrain'
  group.add(mesh)
  return group
}

function buildTreeField(dem: DemSampler): THREE.InstancedMesh | null {
  const rnd = mulberry32(20261218)
  const MAX = 1500
  const cone = new THREE.ConeGeometry(1, 1, 5, 1)
  cone.translate(0, 0.5, 0)
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 })
  const mesh = new THREE.InstancedMesh(cone, mat, MAX)
  const dummy = new THREE.Object3D()
  const colors = [new THREE.Color('#1f3a28'), new THREE.Color('#27442c'), new THREE.Color('#315137'), new THREE.Color('#3c5a35'), new THREE.Color('#6f5a2c'), new THREE.Color('#8a6730')]
  const avoid: number[][] = []
  for (const fit of [1, 3]) {
    for (let i = 0; i <= 120; i++) {
      const cp = cameraPathAt(i / 120, fit)
      avoid.push([cp.x, cp.z, 26])
    }
  }
  for (let i = 0; i <= 100; i++) {
    const hp = rawSample(TRACK_DOWN, i / 100)
    avoid.push([hp.x, hp.z, 28])
    const hu = rawSample(TRACK_UP, i / 100)
    avoid.push([hu.x, hu.z, 28])
  }
  avoid.push([UPPER_STATION.endpoint[0], UPPER_STATION.endpoint[1], 100])
  avoid.push([LOWER_STATION.endpoint[0], LOWER_STATION.endpoint[1], 100])
  let accepted = 0
  let attempts = 0
  while (accepted < MAX && attempts < 26000) {
    attempts++
    const x = -3050 + rnd() * 2000
    const z = -7000 + rnd() * 2700
    const h = dem(x, z)
    if (h < 720 || h > 1385) continue
    const gx = (dem(x + 14, z) - dem(x - 14, z)) / 28
    const gz = (dem(x, z + 14) - dem(x, z - 14)) / 28
    if (Math.hypot(gx, gz) > 0.82) continue
    let tooClose = false
    for (let a = 0; a < avoid.length; a++) {
      const dx = x - avoid[a][0]
      const dz = z - avoid[a][1]
      if (dx * dx + dz * dz < avoid[a][2] * avoid[a][2]) { tooClose = true; break }
    }
    if (tooClose) continue
    const cluster = 0.5 + 0.5 * Math.sin(x * 0.013 + Math.sin(z * 0.011) * 2.2)
    if (rnd() > 0.28 + 0.72 * cluster) continue
    const hgt = 8 + rnd() * 9
    const rad = hgt * (0.26 + rnd() * 0.1)
    dummy.position.set(x, h - 0.4, z)
    dummy.rotation.set(0, rnd() * Math.PI * 2, 0)
    dummy.scale.set(rad, hgt, rad)
    dummy.updateMatrix()
    mesh.setMatrixAt(accepted, dummy.matrix)
    const autumn = rnd() < 0.16
    mesh.setColorAt(accepted, autumn ? colors[4 + Math.floor(rnd() * 2)] : colors[Math.floor(rnd() * 4)])
    accepted++
  }
  mesh.count = accepted
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.frustumCulled = false
  mesh.name = 'trees'
  return accepted > 0 ? mesh : null
}

function buildFallbackGround(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(14000, 14000, 30, 30)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.getAttribute('position')
  // gentle rolling shape so the fallback is not a flat slab
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    pos.setY(i, 760 + Math.sin(x * 0.0021) * 46 + Math.sin(z * 0.0027 + 1.2) * 38)
  }
  geo.computeVertexNormals()
  const mat = new THREE.MeshStandardMaterial({ color: '#2a4139', roughness: 1, metalness: 0 })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.set(-2050, 0, -5700)
  mesh.name = 'fallback-ground'
  return mesh
}

/* ───────────────────────────── beam helper ───────────────────────────── */

function beamGeometry(a: THREE.Vector3, b: THREE.Vector3, w: number, depth = w): THREE.BufferGeometry {
  const dir = new THREE.Vector3().subVectors(b, a)
  const len = Math.max(0.01, dir.length())
  const g = new THREE.BoxGeometry(w, len, depth)
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize())
  const m = new THREE.Matrix4().compose(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1))
  g.applyMatrix4(m)
  return g
}

function mergeAndDispose(geoms: THREE.BufferGeometry[], material: THREE.Material): THREE.Mesh | null {
  const merged = mergeGeometries(geoms, false)
  geoms.forEach((g) => g.dispose())
  if (!merged) return null
  return new THREE.Mesh(merged, material)
}

/* ───────────────────────────── towers ───────────────────────────── */

function buildTowers(): { group: THREE.Group; beaconMat: THREE.MeshBasicMaterial } {
  const group = new THREE.Group()
  const geoms: THREE.BufferGeometry[] = []
  const goldGeoms: THREE.BufferGeometry[] = []
  const steel = new THREE.MeshStandardMaterial({ color: '#333c41', metalness: 0.55, roughness: 0.46 })
  const gold = new THREE.MeshStandardMaterial({ color: '#caa36b', metalness: 0.6, roughness: 0.38 })
  const beaconMat = new THREE.MeshBasicMaterial({ color: '#ffc37a', toneMapped: false, transparent: true, depthWrite: false })
  const beaconGeo = new THREE.SphereGeometry(0.55, 10, 8)
  const nodes = TRACK_DOWN.nodes
  const corners: Array<[number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
  for (let ti = 1; ti < nodes.length - 1; ti++) {
    const dn = nodes[ti]
    const un = TRACK_UP.nodes[ti]
    const dp = rawSample(TRACK_DOWN, dn.s / TRACK_DOWN.length)
    const up = rawSample(TRACK_UP, un.s / TRACK_UP.length)
    const mid = new THREE.Vector3((dp.x + up.x) / 2, 0, (dp.z + up.z) / 2)
    const across = new THREE.Vector3(up.x - dp.x, 0, up.z - dp.z)
    if (across.length() < 0.5) across.set(1, 0, 0)
    across.normalize()
    const along = new THREE.Vector3(-across.z, 0, across.x)
    const baseY = Math.min(dn.ground, un.ground) - 2.6
    const topY = Math.min(dp.y, up.y) - 2.65
    const half = (t: number): number => mix(2.6, 1.0, t)
    const corner = (t: number, sx: number, sz: number): THREE.Vector3 =>
      new THREE.Vector3(
        mid.x + along.x * sx * half(t) + across.x * sz * half(t),
        mix(baseY, topY, t),
        mid.z + along.z * sx * half(t) + across.z * sz * half(t),
      )
    const levels = [0, 0.26, 0.52, 0.77, 1]
    for (const [sx, sz] of corners) geoms.push(beamGeometry(corner(0, sx, sz), corner(1, sx, sz), 0.28))
    for (let li = 1; li < levels.length; li++) {
      const t = levels[li]
      for (let ci = 0; ci < 4; ci++) {
        const c0 = corners[ci]
        const c1 = corners[(ci + 1) % 4]
        geoms.push(beamGeometry(corner(t, c0[0], c0[1]), corner(t, c1[0], c1[1]), 0.11))
        const pt = levels[li - 1]
        geoms.push(beamGeometry(corner(pt, c0[0], c0[1]), corner(t, c1[0], c1[1]), 0.075))
        geoms.push(beamGeometry(corner(pt, c1[0], c1[1]), corner(t, c0[0], c0[1]), 0.075))
      }
    }
    const armA = new THREE.Vector3(dp.x, dp.y - 0.95, dp.z)
    const armB = new THREE.Vector3(up.x, up.y - 0.95, up.z)
    const armDir = new THREE.Vector3().subVectors(armB, armA).normalize()
    const endA = armA.clone().addScaledVector(armDir, -3.2)
    const endB = armB.clone().addScaledVector(armDir, 3.2)
    goldGeoms.push(beamGeometry(endA, endB, 0.7))
    const crown = new THREE.Vector3(mid.x, topY, mid.z)
    goldGeoms.push(beamGeometry(crown, endA, 0.17))
    goldGeoms.push(beamGeometry(crown, endB, 0.17))
    const axis = new THREE.Vector3().subVectors(armB, armA).normalize()
    const wheelQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis)
    for (const cp of [dp, up]) {
      const wheel = new THREE.CylinderGeometry(1.05, 1.05, 0.55, 16)
      wheel.applyQuaternion(wheelQ)
      wheel.translate(cp.x, cp.y - 1.05, cp.z)
      goldGeoms.push(wheel)
      const hub = new THREE.BoxGeometry(0.7, 0.9, 0.7)
      hub.translate(cp.x, cp.y - 0.42, cp.z)
      geoms.push(hub)
    }
    const mastTop = Math.max(dp.y, up.y) + 2.8
    geoms.push(beamGeometry(new THREE.Vector3(mid.x, topY, mid.z), new THREE.Vector3(mid.x, mastTop, mid.z), 0.13))
    const beacon = new THREE.Mesh(beaconGeo, beaconMat)
    beacon.position.set(mid.x, mastTop + 0.25, mid.z)
    group.add(beacon)
  }
  const steelMesh = mergeAndDispose(geoms, steel)
  if (steelMesh) group.add(steelMesh)
  const goldMesh = mergeAndDispose(goldGeoms, gold)
  if (goldMesh) group.add(goldMesh)
  return { group, beaconMat }
}

/* ───────────────────────────── cables ───────────────────────────── */

function buildCableTubes(): THREE.Group {
  const group = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({
    color: '#f0d9a5',
    emissive: new THREE.Color('#3b2e17'),
    emissiveIntensity: 1,
    metalness: 0.32,
    roughness: 0.4,
  })
  for (const track of [TRACK_DOWN, TRACK_UP]) {
    const pts: THREE.Vector3[] = []
    const N = 280
    for (let i = 0; i <= N; i++) {
      const smp = sampleTrack(track, i / N)
      pts.push(new THREE.Vector3(smp.x, smp.y, smp.z))
    }
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal')
    const geo = new THREE.TubeGeometry(curve, 620, 0.32, 5, false)
    group.add(new THREE.Mesh(geo, mat))
  }
  return group
}

/* ───────────────────────────── station footprints (OSM) ───────────────────────────── */

/** OSM relation 19918895 月觀峰索道站 (3 outer ways, local x/z metres, snapshot 2026-12-18). */
const UPPER_FOOTPRINT: XZ[] = [
  [-2501.5, -6579.7], [-2497.1, -6582], [-2492, -6584.2], [-2493.8, -6593.8], [-2487.4, -6597.2],
  [-2490.8, -6602.1], [-2496.7, -6606.5], [-2502.3, -6606.2], [-2504.8, -6611.6], [-2517.9, -6605.4],
  [-2516.4, -6602.4], [-2521, -6600], [-2523.5, -6604.5], [-2531, -6601], [-2538.7, -6597.4],
  [-2537.3, -6594], [-2538.8, -6593.2], [-2543.1, -6591], [-2535.2, -6575.5], [-2540.9, -6571.1],
  [-2536.8, -6565.9], [-2533.4, -6568.7], [-2529.7, -6562], [-2523.7, -6555], [-2517.5, -6560.2],
  [-2519.2, -6562.3], [-2522.6, -6565.2], [-2517.6, -6571.2], [-2507.9, -6576.2], [-2507.1, -6577.3],
  [-2501.5, -6579.7],
]

function chamferRect(xMin: number, xMax: number, zMin: number, zMax: number, c: number): XZ[] {
  return [
    [xMin + c, zMin], [xMax - c, zMin], [xMax, zMin + c], [xMax, zMax - c],
    [xMax - c, zMax], [xMin + c, zMax], [xMin, zMax - c], [xMin, zMin + c],
  ]
}

/** OSM way 169049674 中天门索道站 bounding box, chamfered rectangle (local x/z metres). */
const LOWER_FOOTPRINT: XZ[] = chamferRect(-1620.5, -1573.0, -4850.5, -4774.1, 6)

function centroidOf(pts: XZ[]): XZ {
  let sx = 0
  let sz = 0
  for (const [x, z] of pts) {
    sx += x
    sz += z
  }
  return [sx / pts.length, sz / pts.length]
}

function extrudeFootprint(pts: XZ[], cx: number, cz: number, scale: number, y0: number, height: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  pts.forEach(([x, z], i) => {
    const lx = (x - cx) * scale
    const ly = -(z - cz) * scale
    if (i === 0) shape.moveTo(lx, ly)
    else shape.lineTo(lx, ly)
  })
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 1, steps: 1 })
  geo.rotateX(-Math.PI / 2)
  geo.translate(cx, y0, cz)
  return geo
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function makeSignSprite(title: string, meta: string): THREE.Sprite {
  const c = document.createElement('canvas')
  c.width = 768
  c.height = 224
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('2D canvas unavailable')
  roundRectPath(ctx, 14, 14, 740, 196, 26)
  ctx.fillStyle = 'rgba(5, 12, 14, 0.76)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(236, 204, 148, 0.78)'
  ctx.lineWidth = 3
  ctx.stroke()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#f2ddb6'
  ctx.font = '600 70px "Noto Serif SC", "Songti SC", "STSong", "SimSun", serif'
  ctx.fillText(title, 384, 86)
  ctx.fillStyle = 'rgba(228, 208, 172, 0.78)'
  ctx.font = '500 32px "PingFang SC", "Microsoft YaHei", sans-serif'
  ctx.fillText(meta, 384, 160)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.minFilter = THREE.LinearFilter
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })
  const sprite = new THREE.Sprite(mat)
  sprite.scale.set(30, 8.75, 1)
  return sprite
}

function buildStations(): THREE.Group {
  const group = new THREE.Group()
  const concrete = new THREE.MeshStandardMaterial({ color: '#343f42', roughness: 0.9, metalness: 0.06 })
  const wall = new THREE.MeshStandardMaterial({ color: '#2c3a3f', roughness: 0.72, metalness: 0.16 })
  const glow = new THREE.MeshStandardMaterial({ color: '#5a3f22', emissive: new THREE.Color('#e99a4a'), emissiveIntensity: 1.1, roughness: 0.55, metalness: 0.05 })
  const roof = new THREE.MeshStandardMaterial({ color: '#28373c', roughness: 0.46, metalness: 0.42 })
  const steel = new THREE.MeshStandardMaterial({ color: '#2d363a', roughness: 0.48, metalness: 0.55 })
  const gold = new THREE.MeshStandardMaterial({ color: '#cfa86a', roughness: 0.35, metalness: 0.6 })
  const goldLine = new THREE.LineBasicMaterial({ color: '#e2bd85', transparent: true, opacity: 0.72 })
  const warmPanel = new THREE.MeshBasicMaterial({ color: '#e5a65d', transparent: true, opacity: 0.62, toneMapped: false, side: THREE.DoubleSide, depthWrite: false })
  const skylight = new THREE.MeshStandardMaterial({ color: '#533c20', emissive: new THREE.Color('#f4b568'), emissiveIntensity: 1.15, roughness: 0.5, metalness: 0.05 })
  const upperTan = sampleTrack(TRACK_DOWN, 0)
  const lowerTan = sampleTrack(TRACK_DOWN, 1)
  const upperEnd = UPPER_STATION.endpoint
  const lowerEnd = LOWER_STATION.endpoint
  const specs = [
    {
      key: 'upper',
      name: '月观峰索道站',
      meta: '海拔 1428 m · 上站',
      footprint: UPPER_FOOTPRINT,
      ground: UPPER_ELEV,
      cableTop: TRACK_DOWN.nodes[0].top,
      endpoint: [upperEnd[0], upperEnd[1]] as XZ,
      tan: [upperTan.tx, upperTan.tz] as [number, number],
      hallScale: 0.76,
      signY: 1459.2,
      skylightLen: 24,
      skylightOffsets: [-11, 0, 11],
    },
    {
      key: 'lower',
      name: '中天门索道站',
      meta: '海拔 821 m · 下站',
      footprint: LOWER_FOOTPRINT,
      ground: LOWER_ELEV,
      cableTop: TRACK_DOWN.nodes[TRACK_DOWN.nodes.length - 1].top,
      endpoint: [lowerEnd[0], lowerEnd[1]] as XZ,
      tan: [lowerTan.tx, lowerTan.tz] as [number, number],
      hallScale: 0.72,
      signY: 852.5,
      skylightLen: 30,
      skylightOffsets: [-12, 0, 12],
    },
  ]
  for (const spec of specs) {
    const [cx, cz] = centroidOf(spec.footprint)
    const g = spec.ground
    const h = spec.hallScale
    const roofY = g + 9.4
    const parts: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }> = [
      { geo: extrudeFootprint(spec.footprint, cx, cz, 1, g - 1, 3.6), mat: concrete },
      { geo: extrudeFootprint(spec.footprint, cx, cz, h, g + 2.6, 3.2), mat: glow },
      { geo: extrudeFootprint(spec.footprint, cx, cz, h, g + 5.8, 3.6), mat: wall },
      { geo: extrudeFootprint(spec.footprint, cx, cz, h * 1.05, roofY, 0.72), mat: roof },
    ]
    for (const part of parts) {
      const mesh = new THREE.Mesh(part.geo, part.mat)
      group.add(mesh)
      if (part.mat === roof) {
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(part.geo, 24), goldLine)
        group.add(edges)
      }
    }
    // roof skylights (aligned to the cable direction; schematic)
    const [tx, tz] = spec.tan
    const tl = Math.hypot(tx, tz) || 1
    const nx = tx / tl
    const nz = tz / tl
    const ax = nz
    const az = -nx
    const yaw = Math.atan2(-nz, nx)
    for (const off of spec.skylightOffsets) {
      const strip = new THREE.BoxGeometry(spec.skylightLen, 0.1, 2.6)
      strip.rotateY(yaw)
      strip.translate(cx + ax * off, roofY + 0.78, cz + az * off)
      group.add(new THREE.Mesh(strip, skylight))
    }
    // Portal frame at the cable entry: 2 posts + cross beam (schematic).
    const [ex, ez] = spec.endpoint
    const portalTop = spec.cableTop + 4.4
    const beams: THREE.BufferGeometry[] = []
    for (const s of [-1, 1]) {
      const px = ex + ax * 12 * s
      const pz = ez + az * 12 * s
      beams.push(beamGeometry(new THREE.Vector3(px, g - 1.2, pz), new THREE.Vector3(px, portalTop, pz), 1.7))
    }
    beams.push(beamGeometry(new THREE.Vector3(ex + ax * 13.2, portalTop, ez + az * 13.2), new THREE.Vector3(ex - ax * 13.2, portalTop, ez - az * 13.2), 1.7))
    beams.push(beamGeometry(new THREE.Vector3(ex + ax * 13.2, portalTop - 0.9, ez + az * 13.2), new THREE.Vector3(ex - ax * 13.2, portalTop - 0.9, ez - az * 13.2), 0.8))
    const portalMesh = mergeAndDispose(beams, steel)
    if (portalMesh) group.add(portalMesh)
    const trim: THREE.BufferGeometry[] = []
    trim.push(beamGeometry(new THREE.Vector3(ex + ax * 13.8, portalTop, ez + az * 13.8), new THREE.Vector3(ex - ax * 13.8, portalTop, ez - az * 13.8), 0.22))
    const trimMesh = mergeAndDispose(trim, gold)
    if (trimMesh) group.add(trimMesh)
    // warm glow panel just inside the portal (reads as the lit concourse behind the arriving cabin)
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(14.5, 9.2), warmPanel)
    panel.position.set(ex - nx * 2.2, g + 7.4, ez - nz * 2.2)
    panel.rotation.y = Math.atan2(-nx, -nz)
    group.add(panel)
    const sign = makeSignSprite(spec.name, spec.meta)
    sign.position.set(ex, spec.signY, ez)
    group.add(sign)
  }
  return group
}

/* ───────────────────────────── cabins ───────────────────────────── */

function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const x = -w / 2
  const y = -h / 2
  const s = new THREE.Shape()
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y)
  s.quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + h - r)
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h)
  s.quadraticCurveTo(x, y + h, x, y + h - r)
  s.lineTo(x, y + r)
  s.quadraticCurveTo(x, y, x + r, y)
  return s
}

interface CabinKit {
  make: () => { pivot: THREE.Group; sway: THREE.Group }
}

function buildCabinKit(): CabinKit {
  const winTex = createWindowTexture()
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#bb4d2d', roughness: 0.5, metalness: 0.16 })
  const roofMat = new THREE.MeshStandardMaterial({ color: '#e7d3a9', roughness: 0.52, metalness: 0.14 })
  const trimMat = new THREE.MeshStandardMaterial({ color: '#d3a35f', roughness: 0.34, metalness: 0.55 })
  const steelMat = new THREE.MeshStandardMaterial({ color: '#252e31', roughness: 0.45, metalness: 0.55 })
  const winMat = new THREE.MeshBasicMaterial({ map: winTex, toneMapped: false, side: THREE.DoubleSide })
  const lampMat = new THREE.MeshBasicMaterial({ color: '#ffe6b6', toneMapped: false })
  const tailMat = new THREE.MeshBasicMaterial({ color: '#ff5f3d', toneMapped: false })
  const bodyGeo = new THREE.ExtrudeGeometry(roundedRectShape(4.2, 2.65, 0.52), {
    depth: 2.9, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 2, curveSegments: 4,
  })
  bodyGeo.translate(0, 0, -1.45)
  const roofGeo = new THREE.BoxGeometry(4.44, 0.22, 3.14)
  const roofCapGeo = new THREE.BoxGeometry(3.5, 0.16, 2.3)
  const trimGeo = new THREE.BoxGeometry(4.26, 0.09, 3.04)
  const underGeo = new THREE.BoxGeometry(3.3, 0.28, 2.2)
  const winSideGeo = new THREE.PlaneGeometry(2.5, 1.35)
  const winEndGeo = new THREE.PlaneGeometry(2.5, 1.35)
  const lampGeo = new THREE.SphereGeometry(0.11, 8, 6)
  const hangerGeoms: THREE.BufferGeometry[] = [
    beamGeometry(new THREE.Vector3(0, -2.22, 0), new THREE.Vector3(0, -0.18, 0), 0.16),
    beamGeometry(new THREE.Vector3(-0.95, -2.25, 0), new THREE.Vector3(0, -0.28, 0), 0.075),
    beamGeometry(new THREE.Vector3(0.95, -2.25, 0), new THREE.Vector3(0, -0.28, 0), 0.075),
    beamGeometry(new THREE.Vector3(0, -0.02, -0.72), new THREE.Vector3(0, -0.02, 0.72), 0.34),
    beamGeometry(new THREE.Vector3(-0.34, -0.02, 0), new THREE.Vector3(0.34, -0.02, 0), 0.46),
  ]
  const hangerGeo = mergeGeometries(hangerGeoms, false)
  hangerGeoms.forEach((g) => g.dispose())
  if (!hangerGeo) throw new Error('hanger geometry merge failed')
  const BODY_Y = -3.72
  return {
    make: () => {
      const pivot = new THREE.Group()
      const sway = new THREE.Group()
      pivot.add(sway)
      const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0): THREE.Mesh => {
        const m = new THREE.Mesh(geo, mat)
        m.position.set(x, y, z)
        m.rotation.y = ry
        sway.add(m)
        return m
      }
      add(bodyGeo, bodyMat, 0, BODY_Y, 0)
      add(roofGeo, roofMat, 0, -2.33, 0)
      add(roofCapGeo, roofMat, 0, -2.16, 0)
      add(trimGeo, trimMat, 0, -4.43, 0)
      add(trimGeo, trimMat, 0, -2.56, 0)
      add(underGeo, steelMat, 0, -5.16, 0)
      add(winSideGeo, winMat, 2.15, -3.55, 0, Math.PI / 2)
      add(winSideGeo, winMat, -2.15, -3.55, 0, -Math.PI / 2)
      add(winEndGeo, winMat, 0, -3.55, 1.53)
      add(winEndGeo, winMat, 0, -3.55, -1.53, Math.PI)
      for (const s of [-1, 1]) {
        add(lampGeo, lampMat, s * 1.32, -4.6, 1.5)
        add(lampGeo, tailMat, s * 1.32, -4.6, -1.5)
      }
      add(hangerGeo, steelMat, 0, 0, 0)
      return { pivot, sway }
    },
  }
}

/* ───────────────────────────── scene ───────────────────────────── */

interface SceneApi {
  draw: (p: number) => void
  resize: () => void
  dispose: () => void
}

function disposeScene(scene: THREE.Scene): void {
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (mesh.geometry) mesh.geometry.dispose()
    const mat = (mesh as unknown as { material?: THREE.Material | THREE.Material[] }).material
    if (!mat) return
    const list = Array.isArray(mat) ? mat : [mat]
    for (const item of list) {
      const rec = item as unknown as Record<string, unknown>
      for (const key of Object.keys(rec)) {
        const value = rec[key]
        if (value && typeof value === 'object' && (value as { isTexture?: boolean }).isTexture) (value as THREE.Texture).dispose()
      }
      item.dispose()
    }
  })
}

function createCablewayScene(host: HTMLDivElement, onReady: () => void): SceneApi {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.04
  renderer.domElement.className = 'cableway-stage__gl'
  host.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#0a1720')
  scene.fog = new THREE.FogExp2('#727d78', 0.00023)

  const camera = new THREE.PerspectiveCamera(42, 1, 2, 26000)
  const skyTex = createSkyTexture()
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(12000, 48, 24),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false }),
  )
  sky.renderOrder = -1000
  sky.frustumCulled = false
  scene.add(sky)

  scene.add(new THREE.HemisphereLight('#c7d9dd', '#3a3a2d', 0.85))
  const sun = new THREE.DirectionalLight('#ffd2a0', 2.7)
  sun.position.set(-4300, 2700, -7100)
  sun.target.position.set(-2050, 960, -5700)
  scene.add(sun)
  scene.add(sun.target)
  const fill = new THREE.DirectionalLight('#93b6c8', 0.55)
  fill.position.set(600, 1400, -2500)
  fill.target.position.set(-2050, 960, -5700)
  scene.add(fill)
  scene.add(fill.target)

  const towerField = buildTowers()
  scene.add(towerField.group)
  scene.add(buildCableTubes())
  scene.add(buildStations())

  const cabinKit = buildCabinKit()
  const cabinRuns = [
    { kind: 'down' as const, run: (p: number) => Math.min(p, 0.996), phase: 0.2 },
    { kind: 'down' as const, run: (p: number) => 0.12 + 0.82 * p, phase: 1.7 },
    { kind: 'up' as const, run: (p: number) => 0.94 - 0.84 * p, phase: 3.1 },
    { kind: 'up' as const, run: (p: number) => 0.58 - 0.36 * p, phase: 4.4 },
  ].map((def) => ({ ...def, ...cabinKit.make() }))
  for (const cabin of cabinRuns) scene.add(cabin.pivot)

  let dem: DemSampler | null = null
  let terrainAdded = false
  let disposed = false
  const abort = new AbortController()
  let fallbackAdded = false

  const resize = (): void => {
    const w = Math.max(1, host.clientWidth)
    const h = Math.max(1, host.clientHeight)
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }

  const draw = (p: number): void => {
    const q = clamp01(p)
    const fit = camera.aspect < 0.9 ? Math.min(3, 1.35 / Math.max(0.35, camera.aspect)) : 1
    const cp = cameraPathAt(q, fit)
    let camY = cp.y
    if (dem) camY = Math.max(camY, dem(cp.x, cp.z) + 12)
    camera.position.set(cp.x, camY, cp.z)
    camera.lookAt(cp.tx, cp.ty, cp.tz)
    sky.position.copy(camera.position)
    for (const cabin of cabinRuns) {
      const qq = clamp01(cabin.run(q))
      const track = cabin.kind === 'down' ? TRACK_DOWN : TRACK_UP
      const smp = sampleTrack(track, qq)
      cabin.pivot.position.set(smp.x, smp.y, smp.z)
      const dir = cabin.kind === 'up' ? -1 : 1
      cabin.pivot.rotation.y = Math.atan2(smp.tx * dir, smp.tz * dir)
      const tt = (q * DURATION_MS) / 1000 + cabin.phase
      cabin.sway.rotation.z = Math.sin(tt * 1.15) * 0.03
      cabin.sway.rotation.x = Math.sin(tt * 0.9 + 1.3) * 0.016
    }
    towerField.beaconMat.opacity = 0.5 + 0.45 * Math.sin(q * 46 + 0.6)
    renderer.render(scene, camera)
  }

  resize()
  draw(0)
  onReady()

  void (async () => {
    try {
      const res = await fetch(asset('v2/terrain/heightmap.bin'), { signal: abort.signal, cache: 'force-cache' })
      if (!res.ok) throw new Error('heightmap HTTP ' + res.status)
      const buffer = await res.arrayBuffer()
      if (disposed) return
      const data = new Uint16Array(buffer)
      if (data.length < DEM_W * DEM_H) throw new Error('heightmap too short')
      dem = createDemSampler(data)
      scene.add(buildTerrainMesh(dem))
      const trees = buildTreeField(dem)
      if (trees) scene.add(trees)
      terrainAdded = true
    } catch {
      if (disposed || terrainAdded || fallbackAdded) return
      fallbackAdded = true
      scene.add(buildFallbackGround())
    }
  })()

  return {
    draw,
    resize,
    dispose: () => {
      disposed = true
      abort.abort()
      disposeScene(scene)
      renderer.dispose()
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement)
    },
  }
}

/* ───────────────────────────── React component ───────────────────────────── */

export interface CablewayStageProps {
  /** True = play, false = freeze at the current progress (resumes when true again). */
  active: boolean
  /** Called ~10×/s with the current 0..1 descent progress (plus 0 on mount and 1 at the end). */
  onProgress?: (p: number) => void
  /** Called once when the animation reaches p=1 (natural finish, scrub-to-end, or replay finish). */
  onComplete?: () => void
  /** Optional 0..1 starting position, read once when the stage mounts (e.g. after a tour seek). */
  initialProgress?: number
}

function ReplayIcon(): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.2 12a8.8 8.8 0 1 0 2.7-6.4" />
      <path d="M3 4.2v4.6h4.6" />
    </svg>
  )
}

/**
 * 中天门索道 · 下山 3D 舞台。
 *
 * 自带动画时钟：mount 后若 active=true 即从 initialProgress 播到 1（36 s，与 #/tour 的 cableway beat 等长）。
 * active=false 时冻结在当前进度；内部「重播」会归零并重新计时。
 * 组件自管 WebGL 生命周期、尺寸与样式（src/styles/cableway.css 由本文件导入）。
 */
export function CablewayStage({ active, onProgress, onComplete, initialProgress = 0 }: CablewayStageProps): React.ReactElement {
  const start = clamp01(initialProgress)
  const [progress, setProgress] = useState(start)
  const [completed, setCompleted] = useState(start >= 1)
  const [ready, setReady] = useState(false)
  const [webglDown, setWebglDown] = useState(false)
  const hostRef = useRef<HTMLDivElement | null>(null)
  const apiRef = useRef<SceneApi | null>(null)
  const progressRef = useRef(start)
  const completedRef = useRef(start >= 1)
  const activeRef = useRef(active)
  const draggingRef = useRef(false)
  const forceEmitRef = useRef(true)
  const lastEmitRef = useRef(0)
  const onProgressRef = useRef(onProgress)
  const onCompleteRef = useRef(onComplete)
  activeRef.current = active
  onProgressRef.current = onProgress
  onCompleteRef.current = onComplete

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let api: SceneApi | null = null
    try {
      api = createCablewayScene(host, () => setReady(true))
    } catch {
      setWebglDown(true)
      setReady(true)
    }
    apiRef.current = api
    let ro: ResizeObserver | null = null
    if (api) {
      api.draw(progressRef.current)
      ro = new ResizeObserver(() => apiRef.current?.resize())
      ro.observe(host)
    }
    let raf = 0
    let last = performance.now()
    const tick = (now: number): void => {
      raf = requestAnimationFrame(tick)
      const dt = Math.min(64, Math.max(0, now - last))
      last = now
      let p = progressRef.current
      if (forceEmitRef.current) {
        forceEmitRef.current = false
        lastEmitRef.current = now
        setProgress(p)
        onProgressRef.current?.(p)
      }
      if (activeRef.current && !completedRef.current && !draggingRef.current && p < 1) {
        p = Math.min(1, p + dt / DURATION_MS)
        progressRef.current = p
        if (p < 1 && now - lastEmitRef.current >= 90) {
          lastEmitRef.current = now
          setProgress(p)
          onProgressRef.current?.(p)
        }
      }
      if (p >= 1 && !completedRef.current) {
        progressRef.current = 1
        completedRef.current = true
        lastEmitRef.current = now
        setCompleted(true)
        setProgress(1)
        onProgressRef.current?.(1)
        onCompleteRef.current?.()
      }
      apiRef.current?.draw(progressRef.current)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      ro?.disconnect()
      apiRef.current = null
      api?.dispose()
    }
  }, [])

  const seekTo = useCallback((value: number) => {
    const v = clamp01(value)
    progressRef.current = v
    if (v < 1) {
      completedRef.current = false
      setCompleted(false)
    }
    setProgress(v)
    forceEmitRef.current = true
    apiRef.current?.draw(v)
  }, [])

  const handleRange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    seekTo(Number(event.target.value) / 1000)
  }, [seekTo])

  const handleReplay = useCallback(() => {
    completedRef.current = false
    setCompleted(false)
    progressRef.current = 0
    setProgress(0)
    forceEmitRef.current = true
    lastEmitRef.current = 0
    apiRef.current?.draw(0)
  }, [])

  const phaseInfo = phaseAt(progress)
  const altitude = Math.round(mix(UPPER_ELEV, LOWER_ELEV, progress))
  const percent = Math.round(progress * 100)
  const travelledKm = ((progress * CABLEWAY.lengthM) / 1000).toFixed(2)
  const totalKm = (CABLEWAY.lengthM / 1000).toFixed(2)
  const seconds = Math.floor((progress * DURATION_MS) / 1000)
  const timeLabel = '0:' + String(seconds).padStart(2, '0')
  const totalTimeLabel = '0:' + String(Math.round(DURATION_MS / 1000)).padStart(2, '0')
  const status = webglDown ? 'error' : !ready ? 'loading' : completed ? 'complete' : active ? 'running' : 'paused'
  const profilePoint = useMemo(() => {
    const smp = rawSample(TRACK_DOWN, progress)
    return { x: PROFILE.mapX(progress), y: PROFILE.mapY(smp.y) }
  }, [progress])
  const rangeStyle = { '--cw-progress': (progress * 100).toFixed(1) + '%' } as React.CSSProperties

  return (
    <section
      className={'cableway-stage cableway-stage--' + status}
      data-cableway-status={status}
      data-cableway-progress={progress.toFixed(3)}
      aria-label="中天门索道下山动画"
    >
      <div className="cableway-stage__mount" ref={hostRef} aria-hidden="true" />
      <div className="cableway-stage__shade cableway-stage__shade--top" aria-hidden="true" />
      <div className="cableway-stage__shade cableway-stage__shade--bottom" aria-hidden="true" />

      <div className="cableway-stage__content">
        <div className="cableway-stage__top">
          <header className="cableway-head">
            <p className="cableway-eyebrow">
              <span className="cableway-eyebrow__line" aria-hidden="true" />
              尾声 · 索道下山
            </p>
            <h2 className="cableway-title">
              <span>月观峰</span>
              <span className="cableway-title__arrow" aria-hidden="true">→</span>
              <span>中天门</span>
            </h2>
            <p className="cableway-fact">{CABLEWAY.name + ' · ' + CABLEWAY.officialLengthM + 'm · 单程约8–15分钟'}</p>
            <p className="cableway-viewnote">视角跟随下山吊厢 · 双向运行</p>
          </header>

          <aside className="cableway-profile" aria-label="索道高程剖面">
            <div className="cableway-profile__head">
              <span className="cableway-profile__eyebrow">索道纵剖</span>
              <span className="cableway-profile__now">海拔约 <b>{altitude}</b> m</span>
            </div>
            <svg className="cableway-profile__svg" viewBox="0 0 260 116" role="img" aria-label={'索道高程剖面：月观峰 1428 米到中天门 821 米，当前约 ' + altitude + ' 米'}>
              <defs>
                <linearGradient id="cw-prof-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#9bb59e" stopOpacity="0.34" />
                  <stop offset="1" stopColor="#9bb59e" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              {[800, 1100, 1400].map((e) => (
                <g key={e}>
                  <line x1="30" x2="248" y1={PROFILE.mapY(e)} y2={PROFILE.mapY(e)} className="cableway-profile__grid" />
                  <text x="27" y={PROFILE.mapY(e) + 3} textAnchor="end" className="cableway-profile__axis">{e}</text>
                </g>
              ))}
              <path d={PROFILE.groundPath} fill="url(#cw-prof-fill)" />
              <path d={PROFILE.groundPath} className="cableway-profile__ground" />
              <path d={PROFILE.cablePath} className="cableway-profile__cable" />
              <g aria-hidden="true">
                {PROFILE.towers.map((tw, i) => (
                  <path key={i} d={'M' + tw.x.toFixed(1) + ' ' + (tw.y - 4.2).toFixed(1) + ' l3.1 5.4 h-6.2 z'} className="cableway-profile__tower" />
                ))}
              </g>
              <line x1={profilePoint.x} x2={profilePoint.x} y1={profilePoint.y} y2={102} className="cableway-profile__drop" />
              <circle cx={profilePoint.x} cy={profilePoint.y} r="7.5" className="cableway-profile__halo" />
              <circle cx={profilePoint.x} cy={profilePoint.y} r="3.4" className="cableway-profile__dot" />
            </svg>
            <div className="cableway-profile__legend">
              <span><i className="cableway-key cableway-key--cable" aria-hidden="true" />缆线（净空示意）</span>
              <span><i className="cableway-key cableway-key--ground" aria-hidden="true" />地面 DEM</span>
              <span><i className="cableway-key cableway-key--tower" aria-hidden="true" />塔架示意</span>
            </div>
          </aside>
        </div>

        <div className="cableway-stage__bottom">
          <div className="cableway-phase">
            <span className="cableway-phase__index" aria-hidden="true">
              {String(phaseInfo.index + 1).padStart(2, '0')} <i>/</i> 05
            </span>
            <div className="cableway-phase__copy" key={phaseInfo.index}>
              <h3>{phaseInfo.phase.title}</h3>
              <p>{phaseInfo.phase.body}</p>
            </div>
          </div>

          <div className="cableway-scrub">
            <div className="cableway-scrub__labels">
              <span className="cableway-scrub__end">月观峰 <b>{Math.round(UPPER_ELEV)} m</b></span>
              <span className="cableway-scrub__mid">已行 {travelledKm} / {totalKm} km · 海拔约 {altitude} m · {percent}%</span>
              <span className="cableway-scrub__end">中天门 <b>{Math.round(LOWER_ELEV)} m</b></span>
            </div>
            <input
              className="cableway-range"
              type="range"
              min={0}
              max={1000}
              step={1}
              value={Math.round(progress * 1000)}
              style={rangeStyle}
              onChange={handleRange}
              onPointerDown={() => { draggingRef.current = true }}
              onPointerUp={() => { draggingRef.current = false }}
              onPointerCancel={() => { draggingRef.current = false }}
              onBlur={() => { draggingRef.current = false }}
              aria-label="索道下山动画进度"
              aria-valuetext={percent + '%，已行 ' + travelledKm + ' 公里，海拔约 ' + altitude + ' 米'}
            />
          </div>

          <div className="cableway-foot">
            <ul className="cableway-stats" aria-label="中天门索道数据">
              <li><span>官方全长</span><b>{CABLEWAY.officialLengthM} m</b></li>
              <li><span>OSM 平面量测</span><b>{CABLEWAY.lengthM} m</b></li>
              <li><span>上下站高差</span><b>{ELEV_DROP} m</b></li>
              <li><span>演绎时长</span><b>{Math.round(DURATION_MS / 1000)} 秒</b></li>
            </ul>
            <div className="cableway-actions">
              <span className="cableway-clock" aria-hidden="true">{timeLabel} / {totalTimeLabel}</span>
              <button type="button" className="cableway-replay" data-cableway-replay onClick={handleReplay}>
                <ReplayIcon />
                <span>重播</span>
              </button>
            </div>
          </div>

          <p className="cableway-caveat">
            线位与站址取自 OpenStreetMap aerialway 快照（© OpenStreetMap contributors, ODbL 1.0）；塔架位置、站房体量与缆索垂度为示意。OSM 平面量测 {CABLEWAY.lengthM} m，官方 {CABLEWAY.officialLengthM} m（{CABLEWAY.lengthDeltaPct.toFixed(1)}%）。运营时段 6:00–18:30 为 2026-04-29 快照，非实时，请以景区当日公告为准。
          </p>
        </div>
      </div>

      {!ready ? (
        <div className="cableway-loading" role="status">
          <span className="cableway-loading__dot" aria-hidden="true" />正在装配索道线位…
        </div>
      ) : null}
      {webglDown ? (
        <div className="cableway-nogl" role="status">当前设备未能启用 WebGL；字幕、进度与数据仍可阅读。</div>
      ) : null}
    </section>
  )
}
