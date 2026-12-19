/**
 * Seam check for clip-corridor terrain nodes against the unified DEM.
 *
 * For every stop's geometry.clip node we bake it to world coords, weld coincident
 * vertices, extract the open boundary loop(s), and compare boundary vertex
 * heights with the unified DEM sampler. Threshold: mean |Δ| <= 2 m and max |Δ| <= 5 m.
 * Stops that fail go to the M8 fallback: drop the clip node, keep core geometry
 * on global terrain.
 */
import { nodeWorldTriangles } from './glb.mjs'

export const SEAM_THRESHOLD = { meanAbsM: 2.0, maxAbsM: 5.0, p50AbsM: 2.0, within3Pct: 80 }

function quantile(sorted, p) {
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]
}

export function seamStatsForNode(json, bin, node, anchor, terrain) {
  const tri = nodeWorldTriangles(json, bin, node, anchor)
  const N = tri.positions.length / 3
  const xyz = tri.positions
  const diffs = new Float64Array(N)
  for (let v = 0; v < N; v++) diffs[v] = Math.abs(xyz[v * 3 + 1] - terrain.sample(xyz[v * 3], xyz[v * 3 + 2]))
  const sorted = Array.from(diffs).sort((a, b) => a - b)
  const within3 = sorted.filter((d) => d <= 3).length / N
  const within8 = sorted.filter((d) => d <= 8).length / N

  // weld coincident vertices (grid meshes duplicate seams) then find boundary edges
  const keyToGroup = new Map()
  const gid = new Int32Array(N)
  let gn = 0
  for (let v = 0; v < N; v++) {
    const k = Math.round(xyz[v * 3] * 50) + ',' + Math.round(xyz[v * 3 + 2] * 50)
    let g = keyToGroup.get(k)
    if (g === undefined) { g = gn++; keyToGroup.set(k, g) }
    gid[v] = g
  }
  const edges = new Map()
  for (let i = 0; i < tri.indices.length; i += 3) {
    const a = gid[tri.indices[i]], b = gid[tri.indices[i + 1]], c = gid[tri.indices[i + 2]]
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      if (u === v) continue
      const k = u < v ? u * gn + v : v * gn + u
      edges.set(k, (edges.get(k) || 0) + 1)
    }
  }
  const boundaryGroups = new Set()
  let boundaryEdgeCount = 0
  for (const [k, c] of edges) {
    if (c === 1) { boundaryGroups.add(Math.floor(k / gn)); boundaryGroups.add(k % gn); boundaryEdgeCount++ }
  }
  const boundaryDiffs = []
  for (let v = 0; v < N; v++) if (boundaryGroups.has(gid[v])) boundaryDiffs.push(diffs[v])
  boundaryDiffs.sort((a, b) => a - b)

  const mean = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0)
  const bMean = mean(boundaryDiffs)
  const bMax = boundaryDiffs.length ? boundaryDiffs[boundaryDiffs.length - 1] : Infinity
  const bP50 = boundaryDiffs.length ? quantile(boundaryDiffs, 0.5) : Infinity

  const pass = boundaryDiffs.length > 0 && bMean <= SEAM_THRESHOLD.meanAbsM && bMax <= SEAM_THRESHOLD.maxAbsM && bP50 <= SEAM_THRESHOLD.p50AbsM

  return {
    vertices: N,
    triangles: tri.tris,
    boundaryVertices: boundaryDiffs.length,
    boundaryEdges: boundaryEdgeCount,
    boundaryMeanAbsM: +bMean.toFixed(2),
    boundaryP50AbsM: +bP50.toFixed(2),
    boundaryMaxAbsM: +bMax.toFixed(2),
    allP50AbsM: +quantile(sorted, 0.5).toFixed(2),
    allP90AbsM: +quantile(sorted, 0.9).toFixed(2),
    allP99AbsM: +quantile(sorted, 0.99).toFixed(2),
    within3mPct: +(within3 * 100).toFixed(1),
    within8mPct: +(within8 * 100).toFixed(1),
    threshold: SEAM_THRESHOLD,
    pass,
  }
}
