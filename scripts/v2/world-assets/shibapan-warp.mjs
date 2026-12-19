/**
 * M9 十八盘 path-level non-rigid warp.
 *
 * Maps the 799.1 m shibapan model walkPath (layout.route.walkPath) onto the real
 * 638.6 m centerline 十八盘 section (data/v2/geo/hongmen-centerline.json,
 * distM 8251.5 -> 8890.1) piecewise-linearly by its three stair sections,
 * aligning the four anchors: 开山 / 龙门坊 / 升仙坊 / 南天门.
 *
 * For a world point p: nearest point on the model route -> (s, lateral, relY),
 * new centre = centerline point at mapped s', new xz = centre + lateral * normal,
 * new y = centerlineElev(s') + relY.  Beyond the route ends the centerline is
 * extended along a smoothed end tangent (so the gate terrace behind 南天门 keeps
 * its shape instead of collapsing onto the endpoint).
 */
import { localToWorld } from './terrain.mjs'
import { readAccessor } from './glb.mjs'

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

export function buildShibapanWarp({ anchor, layout, centerline }) {
  const wp = layout.route.walkPath.map((p) => localToWorld(anchor, anchor.yawDeg ?? 0, p[0], p[1], p[2]))
  const n = wp.length
  const cum = new Array(n).fill(0)
  for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(wp[i][0] - wp[i - 1][0], wp[i][2] - wp[i - 1][2])
  const sEnd = cum[n - 1]

  const clPts = centerline.points
  const clCum = centerline.cumulativeM
  const clN = clPts.length
  function centerAt(dist) {
    if (dist <= clCum[0]) {
      // extend backwards from the first centerline point along its first segment
      const dx = clPts[1][0] - clPts[0][0], dz = clPts[1][2] - clPts[0][2]
      const l = Math.hypot(dx, dz) || 1
      const k = (dist - clCum[0]) / l
      return { x: clPts[0][0] + dx * k, y: clPts[0][1], z: clPts[0][2] + dz * k, tx: dx / l, tz: dz / l }
    }
    if (dist >= clCum[clN - 1]) {
      const dx = clPts[clN - 1][0] - clPts[clN - 2][0], dz = clPts[clN - 1][2] - clPts[clN - 2][2]
      const l = Math.hypot(dx, dz) || 1
      const k = (dist - clCum[clN - 1]) / l
      return { x: clPts[clN - 1][0] + dx * k, y: clPts[clN - 1][1], z: clPts[clN - 1][2] + dz * k, tx: dx / l, tz: dz / l }
    }
    let lo = 0, hi = clN - 1
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (clCum[m] <= dist) lo = m; else hi = m }
    const a = clPts[lo], b = clPts[hi]
    const t = (dist - clCum[lo]) / (clCum[hi] - clCum[lo] || 1)
    const dx = b[0] - a[0], dz = b[2] - a[2]
    const l = Math.hypot(dx, dz) || 1
    return { x: a[0] + dx * t, y: a[1] + (b[1] - a[1]) * t, z: a[2] + dz * t, tx: dx / l, tz: dz / l }
  }

  // 4 anchors: model s (nearest point on model route) -> centerline distance
  const modelAnchorW = Object.values(layout.anchors).map((a) => {
    const p = a.archCenter || a.position
    return localToWorld(anchor, anchor.yawDeg ?? 0, p[0], p[1], p[2])
  })
  const clAnchors = centerline.anchors
  const anchorOrder = ['shibapan-start', 'longmenfang', 'shengxianfang', 'nantianmen']
  const clAnchorDist = anchorOrder.map((k) => clAnchors.find((a) => a.key === k).distM)
  // model anchor s: project anchor world xz on the model route (nearest)
  const modelAnchorS = modelAnchorW.map((p) => nearestS(p[0], p[2]).s)
  function mapS(s) {
    for (let k = 0; k < 3; k++) {
      if (s <= modelAnchorS[k + 1] || k === 2) {
        const t = (s - modelAnchorS[k]) / (modelAnchorS[k + 1] - modelAnchorS[k] || 1)
        return clAnchorDist[k] + t * (clAnchorDist[k + 1] - clAnchorDist[k])
      }
    }
    return clAnchorDist[3]
  }
  function nearestS(x, z) { return nearestOnPath(x, z) }


  // M10 (lead): top/gate zone rigid blend — the centreline hairpin near 南天门 sheared the gate tower & terrace.
  // For model s > fromS ease from the nonrigid warp into a rigid transform that pins 南天门 anchor->centreline anchor
  // and rotates by the old-vs-new end tangent delta. Cameras at the top use the same blended map.
  const topRigid = (() => {
    const la = layout.anchors?.nantianmen?.position
    if (!la) return { enabled: false, fromS: 760, fullS: 790, theta: 0, ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0 }
    const aOld = localToWorld(anchor, anchor.yawDeg ?? 0, la[0], la[1], la[2])
    const cNew = centerAt(clAnchorDist[3])
    let i0 = wp.length - 1
    while (i0 > 0 && cum[i0] > 770) i0--
    const otx = wp[wp.length - 1][0] - wp[i0][0], otz = wp[wp.length - 1][2] - wp[i0][2]
    const c1 = centerAt(clAnchorDist[3] - 30)
    const ntx = cNew.x - c1.x, ntz = cNew.z - c1.z
    const ol = Math.hypot(otx, otz) || 1, nl = Math.hypot(ntx, ntz) || 1
    const theta = Math.atan2((otx * ntz - otz * ntx) / (ol * nl), (otx * ntx + otz * ntz) / (ol * nl))
    return { enabled: true, fromS: 760, fullS: 790, theta, ax: aOld[0], ay: aOld[1], az: aOld[2], bx: cNew.x, by: cNew.y, bz: cNew.z }
  })()


  // nearest point on model route (allow extrapolation on the first/last segment for beyond-end geometry)
  function nearestOnPath(x, z) {
    let bestD = Infinity, best = null
    for (let i = 1; i < n; i++) {
      const ax = wp[i - 1][0], az = wp[i - 1][2], bx = wp[i][0], bz = wp[i][2]
      const dx = bx - ax, dz = bz - az
      const len2 = dx * dx + dz * dz || 1
      const segLen = Math.sqrt(len2)
      let t = ((x - ax) * dx + (z - az) * dz) / len2
      if (i === 1) t = Math.min(t, 1) // allow back-extension on first segment
      else if (i === n - 1) t = Math.max(t, 0) // allow forward-extension on last segment
      else t = clamp(t, 0, 1)
      const qx = ax + dx * t, qz = az + dz * t
      const d = Math.hypot(x - qx, z - qz)
      if (d < bestD) {
        bestD = d
        best = { i, t, qx, qz, s: cum[i - 1] + t * segLen, tx: dx / segLen, tz: dz / segLen, y: wp[i - 1][1] + t * (wp[i][1] - wp[i - 1][1]) }
      }
    }
    return best
  }

  function warpPoint(x, y, z) {
    const pr = nearestOnPath(x, z)
    const s = Math.max(0, Math.min(sEnd, pr.s))
    const s2 = pr.s < 0 ? clAnchorDist[0] + pr.s : pr.s > sEnd ? clAnchorDist[3] + (pr.s - sEnd) : mapS(s)
    const c = centerAt(s2)
    const nx = -c.tz, nz = c.tx
    const mx = -pr.tz, mz = pr.tx
    const lateral = (x - pr.qx) * mx + (z - pr.qz) * mz
    // vertical: centreline elevation at mapped s (clamped to anchor elevation beyond the ends) + relative height
    let cy = c.y
    if (s2 <= clAnchorDist[0]) cy = clAnchorDist[0] === clAnchorDist[0] ? clPts[clAnchors.find((a) => a.key === 'shibapan-start').index]?.[1] ?? c.y : c.y
    if (s2 >= clAnchorDist[3]) cy = 1416
    if (s2 <= clAnchorDist[0]) cy = 1174.3
    const ny = cy + (y - pr.y)
    const theta = Math.atan2(pr.tx * c.tz - pr.tz * c.tx, pr.tx * c.tx + pr.tz * c.tz)
    let ox = c.x + nx * lateral, oy = ny, oz = c.z + nz * lateral, otheta = theta
    if (topRigid.enabled && pr.s > topRigid.fromS) {
      const w = Math.min(1, Math.max(0, (pr.s - topRigid.fromS) / (topRigid.fullS - topRigid.fromS)))
      const sw = w * w * (3 - 2 * w)
      const ct = Math.cos(topRigid.theta), st = Math.sin(topRigid.theta)
      const dx = x - topRigid.ax, dz = z - topRigid.az
      const rx = topRigid.bx + dx * ct - dz * st
      const ry = topRigid.by + (y - topRigid.ay)
      const rz = topRigid.bz + dx * st + dz * ct
      ox = ox * (1 - sw) + rx * sw
      oy = oy * (1 - sw) + ry * sw
      oz = oz * (1 - sw) + rz * sw
      otheta = otheta * (1 - sw) + topRigid.theta * sw
    }
    return { x: ox, y: oy, z: oz, s: pr.s, s2, lateral, tangent: [c.tx, c.tz], theta: otheta }
  }

  return { warpPoint, nearestOnPath, mapS, modelAnchorS, clAnchorDist, sEnd, wp, cum, centerAt, topRigid }
}

/** Warp POSITION (and rotate NORMAL by the local tangent delta) of a world-baked GLB in place. Returns the new bbox. */
export function warpGlbPositions(json, bin, warp) {
  const bbox = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }
  for (const mesh of json.meshes ?? []) for (const pr of mesh.primitives) {
    const posAcc = json.accessors[pr.attributes.POSITION]
    const n = posAcc.count
    const pv = json.bufferViews[posAcc.bufferView]
    const pbase = (pv.byteOffset ?? 0) + (posAcc.byteOffset ?? 0)
    const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength)
    const cos = new Float64Array(n), sin = new Float64Array(n)
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < n; i++) {
      const x = dv.getFloat32(pbase + i * 12, true), y = dv.getFloat32(pbase + i * 12 + 4, true), z = dv.getFloat32(pbase + i * 12 + 8, true)
      const q = warp.warpPoint(x, y, z)
      dv.setFloat32(pbase + i * 12, q.x, true); dv.setFloat32(pbase + i * 12 + 4, q.y, true); dv.setFloat32(pbase + i * 12 + 8, q.z, true)
      cos[i] = Math.cos(q.theta); sin[i] = Math.sin(q.theta)
      const v = [q.x, q.y, q.z]
      for (let k = 0; k < 3; k++) { if (v[k] < mn[k]) mn[k] = v[k]; if (v[k] > mx[k]) mx[k] = v[k] }
    }
    posAcc.min = mn.map((v) => +v.toFixed(4)); posAcc.max = mx.map((v) => +v.toFixed(4))
    for (let k = 0; k < 3; k++) { if (mn[k] < bbox.min[k]) bbox.min[k] = mn[k]; if (mx[k] > bbox.max[k]) bbox.max[k] = mx[k] }
    const nrmIdx = pr.attributes.NORMAL
    if (nrmIdx !== undefined) {
      const na = json.accessors[nrmIdx]
      const nv = json.bufferViews[na.bufferView]
      const nb = (nv.byteOffset ?? 0) + (na.byteOffset ?? 0)
      for (let i = 0; i < na.count; i++) {
        const nx = dv.getFloat32(nb + i * 12, true), ny = dv.getFloat32(nb + i * 12 + 4, true), nz = dv.getFloat32(nb + i * 12 + 8, true)
        // rotate around Y by local tangent delta: rotate from model tangent to centerline tangent
        dv.setFloat32(nb + i * 12, nx * cos[i] - nz * sin[i], true)
        dv.setFloat32(nb + i * 12 + 4, ny, true)
        dv.setFloat32(nb + i * 12 + 8, nx * sin[i] + nz * cos[i], true)
      }
    }
  }
  return { min: bbox.min.map((v) => +v.toFixed(3)), max: bbox.max.map((v) => +v.toFixed(3)) }
}

/** Dense hints along the centerline 十八盘 section (centerline elev), used as narrow terrain corridor after warp. */
export function centerlineChainHints(centerline, opts) {
  const { stepM = 2, radiusHintM = 3, fromM, toM } = opts
  const pts = centerline.points, cum = centerline.cumulativeM
  const out = []
  for (let s = fromM; s <= toM + 1e-6; s += stepM) {
    let i = 1
    while (i < cum.length - 1 && cum[i] < s) i++
    const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)
    const x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t
    const y = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t
    const z = pts[i - 1][2] + (pts[i][2] - pts[i - 1][2]) * t
    out.push({ id: 'shibapan-cl-' + Math.round(s), x: +x.toFixed(2), z: +z.toFixed(2), baseElevationM: +y.toFixed(1), radiusHintM, chainS: Math.round(s) })
  }
  return out
}

/**
 * M9: slightly smoothed centerline for the warp target (Gaussian over ±2.5σ along the section, anchors pinned).
 * The raw OSM centerline has a hairpin right before 南天门 (heading swings -100°/+24°/-113°) that shears the
 * gate tower when used verbatim. σ=10 m cuts total heading turn 1732° -> 406° with max 9 m shift from the raw
 * line; the 4 anchor points stay exactly on the raw centerline anchor points. Trail + terrain chain use this
 * same smoothed line so the stairs, trail and terrain corridor stay coincident.
 */
export function smoothedCenterlineForWarp(centerline, { fromM, toM, sigmaM = 10, stepM = 2 }) {
  const raw = []
  for (let dist = fromM; dist <= toM + 1e-6; dist += stepM) {
    let i = 1
    while (i < centerline.cumulativeM.length - 1 && centerline.cumulativeM[i] < dist) i++
    const t = (dist - centerline.cumulativeM[i - 1]) / (centerline.cumulativeM[i] - centerline.cumulativeM[i - 1] || 1)
    raw.push([
      centerline.points[i - 1][0] + (centerline.points[i][0] - centerline.points[i - 1][0]) * t,
      centerline.points[i - 1][2] + (centerline.points[i][2] - centerline.points[i - 1][2]) * t,
    ])
  }
  if (sigmaM > 0) {
    const sm = raw.map((p, i) => {
      let sw = 0, sx = 0, sz = 0
      for (let j = 0; j < raw.length; j++) {
        const d = Math.abs(j - i) * stepM
        if (d > sigmaM * 2.5) continue
        const w = Math.exp(-(d * d) / (2 * sigmaM * sigmaM))
        sw += w; sx += w * raw[j][0]; sz += w * raw[j][1]
      }
      return [sx / sw, sz / sw]
    })
    // pin the 4 anchor points exactly: distribute anchor error linearly between anchors
    const dists = centerline.anchors.filter((a) => a.distM >= fromM - 1e-6 && a.distM <= toM + 1e-6).map((a) => a.distM).sort((a, b) => a - b)
    const idx = dists.map((dd) => Math.round((dd - fromM) / stepM))
    const err = idx.map((ii, k) => {
      const t = (dists[k] - fromM) / (toM - fromM)
      const ri = Math.round(t * (raw.length - 1))
      return [raw[ri][0] - sm[ii][0], raw[ri][1] - sm[ii][1]]
    })
    for (let i = 0; i < sm.length; i++) {
      let k = 0
      while (k < idx.length - 2 && i > idx[k + 1]) k++
      const t = Math.max(0, Math.min(1, (i - idx[k]) / (idx[k + 1] - idx[k] || 1)))
      sm[i][0] += err[k][0] * (1 - t) + err[k + 1][0] * t
      sm[i][1] += err[k][1] * (1 - t) + err[k + 1][1] * t
    }
    raw.splice(0, raw.length, ...sm)
  }
  function smAt(dist) {
    const fi = Math.max(0, Math.min(raw.length - 1, (dist - fromM) / stepM))
    const i0 = Math.floor(fi), i1 = Math.min(raw.length - 1, i0 + 1), t = fi - i0
    return [raw[i0][0] + (raw[i1][0] - raw[i0][0]) * t, raw[i0][1] + (raw[i1][1] - raw[i0][1]) * t]
  }
  const points = centerline.points.map((p) => p.slice())
  for (let i = 0; i < points.length; i++) {
    const d = centerline.cumulativeM[i]
    if (d < fromM - 0.01 || d > toM + 0.01) continue
    const q = smAt(Math.min(toM, Math.max(fromM, d)))
    points[i][0] = +q[0].toFixed(2)
    points[i][2] = +q[1].toFixed(2)
  }
  return { ...centerline, points }
}