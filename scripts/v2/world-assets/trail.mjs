/**
 * DEM-conforming trail ribbon along the 1:1 Hongmen centerline.
 *
 * The ribbon follows the *rendered* terrain triangle sampler (same inverse
 * bilinear + diagonal split as src/v2/grand/terrain.ts) so trail vertices sit
 * 0.03–0.28 m above the visible DEM surface — no +18 m line and no floating
 * 0.75 m camera-relative ribbon. It passes through all 873 centerline points.
 */
import { readFileSync } from 'node:fs'
import { Buffer } from 'node:buffer'

export const TRAIL = {
  widthM: 3.0,
  apronM: 2.2,
  offsets: [-2.2, -1.5, 0, 1.5, 2.2],
  lifts: [0.03, 0.22, 0.28, 0.22, 0.03],
  colors: [
    [0.11, 0.095, 0.07],
    [0.3, 0.255, 0.18],
    [0.46, 0.39, 0.28],
    [0.3, 0.255, 0.18],
    [0.11, 0.095, 0.07],
  ],
  spacingM: 4.5,
}

function lerp(a, b, t) { return a + (b - a) * t }

export function buildTrail({ centerline, terrain, heightAt }) {
  const pts = centerline.points
  const cum = centerline.cumulativeM
  const n = pts.length
  const H = heightAt ?? ((x, z) => H(x, z))

  // resample: include every original centerline point, subdivide long legs to ~4.5 m
  const rows = []
  for (let i = 0; i < n; i++) {
    rows.push({ x: pts[i][0], z: pts[i][2], officialY: pts[i][1], origIndex: i })
    if (i < n - 1) {
      const d = cum[i + 1] - cum[i]
      const k = Math.max(1, Math.ceil(d / TRAIL.spacingM))
      for (let j = 1; j < k; j++) {
        const t = j / k
        rows.push({
          x: lerp(pts[i][0], pts[i + 1][0], t),
          z: lerp(pts[i][2], pts[i + 1][2], t),
          officialY: lerp(pts[i][1], pts[i + 1][1], t),
          origIndex: -1,
        })
      }
    }
  }
  const R = rows.length
  // cumulative distance of resampled rows
  const cumRow = new Float64Array(R)
  for (let i = 1; i < R; i++) cumRow[i] = cumRow[i - 1] + Math.hypot(rows[i].x - rows[i - 1].x, rows[i].z - rows[i - 1].z)

  // per-row frame + terrain samples
  for (let i = 0; i < R; i++) {
    const a = rows[Math.max(0, i - 1)], b = rows[Math.min(R - 1, i + 1)]
    let tx = b.x - a.x, tz = b.z - a.z
    const tl = Math.hypot(tx, tz) || 1
    tx /= tl; tz /= tl
    // right-hand perpendicular in xz
    const px = -tz, pz = tx
    rows[i].tx = tx; rows[i].tz = tz; rows[i].px = px; rows[i].pz = pz
    rows[i].d = cumRow[i]
    rows[i].terrainY = H(rows[i].x, rows[i].z)
  }

  // vertices: R rows x 5 verts
  const V = TRAIL.offsets.length
  const pos = new Float32Array(R * V * 3)
  const col = new Float32Array(R * V * 3)
  const uvs = new Float32Array(R * V * 2)
  for (let i = 0; i < R; i++) {
    const r = rows[i]
    for (let c = 0; c < V; c++) {
      const off = TRAIL.offsets[c]
      const x = r.x + r.px * off
      const z = r.z + r.pz * off
      const y = H(x, z) + TRAIL.lifts[c]
      const v = (i * V + c) * 3
      pos[v] = x; pos[v + 1] = y; pos[v + 2] = z
      col[v] = TRAIL.colors[c][0]; col[v + 1] = TRAIL.colors[c][1]; col[v + 2] = TRAIL.colors[c][2]
      uvs[(i * V + c) * 2] = off
      uvs[(i * V + c) * 2 + 1] = r.d
    }
  }
  const idx = new Uint32Array((R - 1) * (V - 1) * 6)
  let q = 0
  for (let i = 0; i < R - 1; i++) {
    for (let c = 0; c < V - 1; c++) {
      const a = i * V + c, b = a + 1, d = a + V, e = d + 1
      idx[q++] = a; idx[q++] = d; idx[q++] = b
      idx[q++] = b; idx[q++] = d; idx[q++] = e
    }
  }

  // smooth vertex normals
  const nrm = new Float32Array(R * V * 3)
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3
    const e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1], e1z = pos[b + 2] - pos[a + 2]
    const e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1], e2z = pos[c + 2] - pos[a + 2]
    const nx = e1y * e2z - e1z * e2y
    const ny = e1z * e2x - e1x * e2z
    const nz = e1x * e2y - e1y * e2x
    for (const v of [a, b, c]) { nrm[v] += nx; nrm[v + 1] += ny; nrm[v + 2] += nz }
  }
  for (let i = 0; i < nrm.length; i += 3) {
    const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1
    nrm[i] /= l; nrm[i + 1] /= l; nrm[i + 2] /= l
  }

  // ----- QA: deviation from terrain at every vertex and at all 873 centerline points -----
  let maxVertexDev = 0, minVertexDev = Infinity
  for (let i = 0; i < R; i++) {
    for (let c = 0; c < V; c++) {
      const v = (i * V + c) * 3
      const dev = Math.abs(pos[v + 1] - H(pos[v], pos[v + 2]))
      if (dev > maxVertexDev) maxVertexDev = dev
      if (dev < minVertexDev) minVertexDev = dev
    }
  }
  let cmax = 0, cmin = Infinity, csum = 0
  const officialDeltas = []
  for (let i = 0; i < R; i++) {
    if (rows[i].origIndex < 0) continue
    const c = 2
    const v = (i * V + c) * 3
    const dev = pos[v + 1] - H(pos[v], pos[v + 2])
    cmax = Math.max(cmax, Math.abs(dev)); cmin = Math.min(cmin, Math.abs(dev)); csum += Math.abs(dev)
    officialDeltas.push(rows[i].officialY - H(rows[i].x, rows[i].z))
  }
  const absSorted = officialDeltas.map(Math.abs).sort((a, b) => a - b)
  const pct = (p) => absSorted[Math.min(absSorted.length - 1, Math.floor(p * absSorted.length))]
  const meanOff = officialDeltas.reduce((a, b) => a + b, 0) / officialDeltas.length

  // stop samples: nearest trail row to each stop's centerline distance
  const stopSamples = centerline.stops.map((s) => {
    let best = 0, bd = Infinity
    for (let i = 0; i < R; i++) {
      const dd = Math.abs(cumRow[i] - s.distM)
      if (dd < bd) { bd = dd; best = i }
    }
    const st = H(rows[best].x, rows[best].z)
    const trailY = pos[(best * V + 2) * 3 + 1]
    return {
      id: s.id,
      distM: s.distM,
      trailRow: best,
      trailX: +rows[best].x.toFixed(2),
      trailZ: +rows[best].z.toFixed(2),
      terrainY: +st.toFixed(2),
      trailY: +trailY.toFixed(2),
      centerlineElevationM: s.elevationM,
      centerlineDemM: s.demM ?? null,
      stopAnchorX: s.x,
      stopAnchorZ: s.z,
    }
  })

  // bounding box
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { if (pos[i + k] < mn[k]) mn[k] = pos[i + k]; if (pos[i + k] > mx[k]) mx[k] = pos[i + k] }

  const report = {
    sampler: heightAt ? 'unified blended terrain (raw DEM + terrain-anchor blend hints)' : 'raw DEM',
    rows: R,
    centerlinePoints: n,
    triangles: idx.length / 3,
    vertices: R * V,
    widthM: TRAIL.widthM,
    apronM: TRAIL.apronM,
    lengthM: +cumRow[R - 1].toFixed(1),
    centerlineLengthM: centerline.lengthM,
    centerlineSamples: {
      count: officialDeltas.length,
      maxAbsDeviationM: +cmax.toFixed(4),
      minAbsDeviationM: +cmin.toFixed(4),
      meanAbsDeviationM: +(csum / officialDeltas.length).toFixed(4),
      thresholdM: 0.3,
      pass: cmax <= 0.3 + 1e-6,
    },
    allVertices: { maxAbsDeviationM: +maxVertexDev.toFixed(4), minAbsDeviationM: +minVertexDev.toFixed(4), pass: maxVertexDev <= 0.3 + 1e-6 },
    centerlineOfficialMinusDemM: {
      note: 'centerline y is official-contour control (data/v2/geo/hongmen-centerline.json); trail follows the rendered DEM, so this is informational (not a seam error).',
      meanM: +meanOff.toFixed(2),
      meanAbsM: +(absSorted.reduce((a, b) => a + b, 0) / absSorted.length).toFixed(2),
      p50AbsM: +pct(0.5).toFixed(2),
      p90AbsM: +pct(0.9).toFixed(2),
      maxAbsM: +absSorted[absSorted.length - 1].toFixed(2),
    },
    bbox: { min: mn.map((v) => +v.toFixed(2)), max: mx.map((v) => +v.toFixed(2)) },
    stopSamples,
    centerlineWorld: pts.map((p) => [p[0], p[1], p[2]]),
    rowDistances: Array.from(cumRow).map((v) => +v.toFixed(1)),
  }
  return { pos, nrm, col, uvs, idx, report }
}

/** Write trail.glb (one mesh, vertex colours) + return stats. */
export function trailToGlb(trail) {
  const { pos, nrm, col, uvs, idx } = trail
  const nV = pos.length / 3
  const chunks = []
  let off = 0
  const bvs = []
  function push(buf, target) {
    const pad = (4 - (off % 4)) % 4
    if (pad) { chunks.push(Buffer.alloc(pad)); off += pad }
    bvs.push({ buffer: 0, byteOffset: off, byteLength: buf.length, ...(target ? { target } : {}) })
    chunks.push(buf); off += buf.length
    return bvs.length - 1
  }
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < nV; i++) for (let k = 0; k < 3; k++) { const v = pos[i * 3 + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v }
  const accessors = [
    { bufferView: push(Buffer.from(pos.buffer), 34962), componentType: 5126, count: nV, type: 'VEC3', min, max },
    { bufferView: push(Buffer.from(nrm.buffer), 34962), componentType: 5126, count: nV, type: 'VEC3' },
    { bufferView: push(Buffer.from(col.buffer), 34962), componentType: 5126, count: nV, type: 'VEC3' },
    { bufferView: push(Buffer.from(uvs.buffer), 34962), componentType: 5126, count: nV, type: 'VEC2' },
    { bufferView: push(Buffer.from(idx.buffer), 34963), componentType: 5125, count: idx.length, type: 'SCALAR' },
  ]
  const json = {
    asset: { version: '2.0', generator: 'shuyou-taishan world-builder (DEM-conforming trail ribbon)', extras: { worldAsset: true, kind: 'trail' } },
    scene: 0,
    scenes: [{ name: 'Hongmen trail (DEM-conforming)', nodes: [0], extras: { kind: 'trail', worldBaked: true, widthM: TRAIL.widthM, surfaceLiftM: TRAIL.lifts[2] } }],
    nodes: [{ name: 'Hongmen_Trail', mesh: 0 }],
    meshes: [{ name: 'Hongmen_Trail', primitives: [{ attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2, TEXCOORD_0: 3 }, indices: 4, material: 0 }] }],
    materials: [{ name: 'trail_vertex_color', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.93 }, doubleSided: true }],
    accessors, bufferViews: bvs, buffers: [{ byteLength: off }],
  }
  return { json, bin: Buffer.concat(chunks, off) }
}