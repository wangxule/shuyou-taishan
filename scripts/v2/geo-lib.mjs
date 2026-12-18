// Shared utilities for the v2 geodata build: WGS84 -> UTM 50N, local ENU conversion,
// heightmap sampling, and a small OSM walking-graph router.
// Local world axes: x=east(m), y=elevation(m), z=south(m); origin is data/v2/world.json origin.

import fs from 'node:fs'

const D = Math.PI / 180
export const WGS84 = { a: 6378137, f: 1 / 298.257223563 }
const A = WGS84.a
const F = WGS84.f
const E2 = F * (2 - F)
const K0 = 0.9996
const LON0 = 117 * D // UTM zone 50N central meridian

export function utmForward(lat, lon) {
  const phi = lat * D, lam = lon * D
  const N = A / Math.sqrt(1 - E2 * Math.sin(phi) ** 2)
  const T = Math.tan(phi) ** 2, C = (E2 / (1 - E2)) * Math.cos(phi) ** 2
  const Aa = (lam - LON0) * Math.cos(phi)
  const e4 = E2 * E2, e6 = e4 * E2
  const M = A * ((1 - E2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * phi
    - (3 * E2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * Math.sin(2 * phi)
    + (15 * e4 / 256 + 45 * e6 / 1024) * Math.sin(4 * phi)
    - (35 * e6 / 3072) * Math.sin(6 * phi))
  const x = K0 * N * (Aa + ((1 - T + C) * Aa ** 3) / 6 + ((5 - 18 * T + T * T + 72 * C - 58 * E2) * Aa ** 5) / 120)
  const y = K0 * (M + N * Math.tan(phi) * (Aa * Aa / 2 + ((5 - T + 9 * C + 4 * C * C) * Aa ** 4) / 24 + ((61 - 58 * T + T * T + 600 * C - 330 * E2) * Aa ** 6) / 720))
  return [x + 500000, y]
}

export function utmInverse(easting, northing) {
  const x = easting - 500000, y = northing
  const M = y / K0
  const e4 = E2 * E2, e6 = e4 * E2
  const mu = M / (A * (1 - E2 / 4 - 3 * e4 / 64 - 5 * e6 / 256))
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2))
  const phi1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu)
    + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + (151 * e1 ** 3 / 96) * Math.sin(6 * mu)
    + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu)
  const sin1 = Math.sin(phi1), cos1 = Math.cos(phi1), tan1 = Math.tan(phi1)
  const C1 = (E2 / (1 - E2)) * cos1 * cos1
  const T1 = tan1 * tan1
  const N1 = A / Math.sqrt(1 - E2 * sin1 * sin1)
  const R1 = A * (1 - E2) / (1 - E2 * sin1 * sin1) ** 1.5
  const Dd = x / (N1 * K0)
  const lat = phi1 - (N1 * tan1 / R1) * (Dd * Dd / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * E2) * Dd ** 4 / 24 + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * E2 - 3 * C1 * C1) * Dd ** 6 / 720)
  const lon = LON0 + (Dd - (1 + 2 * T1 + C1) * Dd ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * E2 + 24 * T1 * T1) * Dd ** 5 / 120) / cos1
  return [lat / D, lon / D]
}

export function makeWorld({ world, stops }) {
  const E0 = world.origin.easting, N0 = world.origin.northing
  const toLocal = (lat, lon) => { const [E, N] = utmForward(lat, lon); return [E - E0, -(N - N0)] }
  const toGeo = (x, z) => utmInverse(E0 + x, N0 - z)
  return { E0, N0, toLocal, toGeo }
}

export function loadHeightmap(meta) {
  const buf = fs.readFileSync(meta.heightmapFile)
  const hm = new Uint16Array(buf.buffer, buf.byteOffset, buf.length / 2)
  const b = meta.bbox, w = meta.width, h = meta.height
  return { hm, w, h, b }
}

// Bilinear sample with pixel-centre convention from data/terrain/meta.json -> sample.bilinear.
export function sampleDem(t, lat, lon) {
  const { hm, w, h, b } = t
  const u = (lon - b.lonMin) / (b.lonMax - b.lonMin)
  const v = (b.latMax - lat) / (b.latMax - b.latMin)
  const x = Math.min(w - 1, Math.max(0, u * w - 0.5))
  const y = Math.min(h - 1, Math.max(0, v * h - 0.5))
  const x0 = Math.floor(x), y0 = Math.floor(y)
  const x1 = Math.min(x0 + 1, w - 1), y1 = Math.min(y0 + 1, h - 1)
  const fx = x - x0, fy = y - y0
  return (1 - fx) * (1 - fy) * hm[y0 * w + x0] + fx * (1 - fy) * hm[y0 * w + x1] + (1 - fx) * fy * hm[y1 * w + x0] + fx * fy * hm[y1 * w + x1]
}

// --- Min-heap priority queue for Dijkstra ---
export class MinHeap {
  constructor() { this.a = [] }
  push(item) { const a = this.a; a.push(item); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p } }
  pop() { const a = this.a; const top = a[0]; const last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { let l = i * 2 + 1, r = l + 1, m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m } } return top }
  get size() { return this.a.length }
}

export function dijkstra(adj, src, dst) {
  const dist = new Map([[src, 0]])
  const prev = new Map()
  const done = new Set()
  const heap = new MinHeap(); heap.push([0, src])
  while (heap.size) {
    const [d, u] = heap.pop()
    if (done.has(u)) continue
    done.add(u)
    if (u === dst) break
    for (const e of adj.get(u) || []) {
      if (done.has(e.to)) continue
      const nd = d + e.len
      if (nd < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, nd); prev.set(e.to, [u, e]); heap.push([nd, e.to]) }
    }
  }
  if (!dist.has(dst)) return null
  const edges = []; let cur = dst
  while (cur !== src) { const [u, e] = prev.get(cur); edges.push({ ...e, from: u, to: cur }); cur = u }
  return { dist: dist.get(dst), edges: edges.reverse() }
}

export function distPointSegment(px, pz, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1]
  const l2 = dx * dx + dz * dz
  let t = l2 ? ((px - a[0]) * dx + (pz - a[1]) * dz) / l2 : 0
  t = Math.max(0, Math.min(1, t))
  const qx = a[0] + t * dx, qz = a[1] + t * dz
  return { d: Math.hypot(px - qx, pz - qz), t, qx, qz }
}
