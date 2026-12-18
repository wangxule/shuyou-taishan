// Build data/v2/geo/{hongmen-centerline,cableways,terrain-corners}.json and append
// local terrain mapping to data/v2/world.json. Deterministic from checked-in OSM source
// snapshots in data/v2/geo/source/ and the seed files.
//
// Run: node scripts/v2/build-geo.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  utmForward, utmInverse, makeWorld, loadHeightmap, sampleDem,
  dijkstra, distPointSegment,
} from './geo-lib.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const P = (p) => path.join(root, p)
const read = (p) => JSON.parse(fs.readFileSync(P(p), 'utf8'))
const writeJson = (p, v) => {
  fs.mkdirSync(path.dirname(P(p)), { recursive: true })
  fs.writeFileSync(P(p), JSON.stringify(v, null, 2) + '\n')
}
const round = (v, n = 1) => Number(v.toFixed(n))
const sum = (a) => a.reduce((s, v) => s + v, 0)

const EPISODE_DATE = '2026-12-18'
const world = read('data/v2/world.json')
const stopsSeed = read('data/v2/landmarks.seed.json')
const terrainMeta = JSON.parse(fs.readFileSync(P('data/terrain/meta.json'), 'utf8'))
const dem = loadHeightmap(terrainMeta)
const { E0, N0, toLocal, toGeo } = makeWorld({ world, stops: stopsSeed })
const demAt = (lat, lon) => sampleDem(dem, lat, lon)

// ---------- OSM sources ----------
const SRC = 'data/v2/geo/source/'
const corridor = read(SRC + 'osm-hongmen-walkways.json')
const south = read(SRC + 'osm-south-approach-roads.json')
const aerial = read(SRC + 'osm-aerialways.json')
const anchorsSrc = read(SRC + 'osm-anchors.json')

const WALK = new Set(['path', 'footway', 'steps', 'pedestrian'])
const ROAD = new Set(['residential', 'living_street', 'service', 'unclassified', 'tertiary', 'secondary'])
const URBAN_MAX_LAT = 36.2115

const byId = new Map()
for (const e of corridor.elements) byId.set(e.id, { ...e, __src: 'corridor' })
for (const e of south.elements) if (!byId.has(e.id)) byId.set(e.id, { ...e, __src: 'south' })

const graphWays = []
for (const w of byId.values()) {
  if (!w.geometry || !w.nodes || w.geometry.length < 2 || w.geometry.length !== w.nodes.length) continue
  const hw = w.tags?.highway
  const isWalk = WALK.has(hw)
  const isUrbanRoad = ROAD.has(hw) && w.__src === 'south' && w.geometry.every((g) => g.lat <= URBAN_MAX_LAT)
  if (!isWalk && !isUrbanRoad) continue
  graphWays.push({
    id: w.id,
    tags: w.tags || {},
    nodes: w.nodes,
    pts: w.geometry.map((g) => toLocal(g.lat, g.lon)),
    kind: isWalk ? 'walkway' : 'urban-road',
  })
}
const nDirected = graphWays.reduce((a, w) => a + (w.pts.length - 1) * 2, 0)
console.log('[graph] ways', graphWays.length, '(walkway', graphWays.filter(w => w.kind === 'walkway').length, ', urban-road', graphWays.filter(w => w.kind === 'urban-road').length, '), directed edges', nDirected)

// ---------- snap 26 stop coordinates to nearest walking-graph segment ----------
function nearestOnWays(px, pz, ways) {
  let best = null
  for (let wi = 0; wi < ways.length; wi++) {
    const w = ways[wi]
    for (let i = 0; i < w.pts.length - 1; i++) {
      const sd = distPointSegment(px, pz, w.pts[i], w.pts[i + 1])
      if (!best || sd.d < best.d) best = { ...sd, wi, i, way: w }
    }
  }
  return best
}

const snaps = stopsSeed.map((s, si) => {
  const b = nearestOnWays(s.local.x, s.local.z, graphWays)
  return {
    si, stop: s, d: b.d, t: b.t, qx: b.qx, qz: b.qz, wi: b.wi, seg: b.i,
    wayId: b.way.id, wayName: b.way.tags.name || b.way.tags.highway, wayKind: b.way.kind,
    highway: b.way.tags.highway,
  }
})

// ---------- build graph with virtual snap vertices ----------
const adj = new Map()
const coord = new Map()
const addEdge = (a, b, len, wi, snapIdx) => {
  if (a === b) return
  if (!adj.has(a)) adj.set(a, [])
  if (!adj.has(b)) adj.set(b, [])
  adj.get(a).push({ to: b, len, wi, snapIdx })
  adj.get(b).push({ to: a, len, wi, snapIdx })
}
const bySeg = new Map()
for (const sn of snaps) {
  const key = sn.wi + '|' + sn.seg
  if (!bySeg.has(key)) bySeg.set(key, [])
  bySeg.get(key).push(sn)
}
for (const arr of bySeg.values()) arr.sort((a, b) => a.t - b.t)

for (let wi = 0; wi < graphWays.length; wi++) {
  const w = graphWays[wi]
  for (let i = 0; i < w.nodes.length; i++) coord.set('n' + w.nodes[i], w.pts[i])
  for (let i = 0; i < w.nodes.length - 1; i++) {
    let prev = 'n' + w.nodes[i], prevPt = w.pts[i]
    for (const sn of bySeg.get(wi + '|' + i) || []) {
      const vid = 's' + sn.si
      coord.set(vid, [sn.qx, sn.qz])
      addEdge(prev, vid, Math.hypot(prevPt[0] - sn.qx, prevPt[1] - sn.qz), wi, sn.si)
      prev = vid; prevPt = [sn.qx, sn.qz]
    }
    const end = 'n' + w.nodes[i + 1]
    coord.set(end, w.pts[i + 1])
    addEdge(prev, end, Math.hypot(prevPt[0] - w.pts[i + 1][0], prevPt[1] - w.pts[i + 1][1]), wi, null)
  }
}
console.log('[graph] nodes', adj.size, 'undirected edges', [...adj.values()].reduce((a, v) => a + v.length, 0) / 2)

// ---------- ordered shortest-path legs (snap_i -> snap_{i+1}) ----------
const legs = []
let rawPts = [coord.get('s0').slice()]
let rawCum = [0]
let rawStopDist = [0]
for (let i = 1; i < snaps.length; i++) {
  const r = dijkstra(adj, 's' + (i - 1), 's' + i)
  if (!r) throw new Error('no path ' + snaps[i - 1].stop.id + ' -> ' + snaps[i].stop.id)
  for (const e of r.edges) {
    const last = rawPts[rawPts.length - 1]
    if (Math.hypot(coord.get(e.from)[0] - last[0], coord.get(e.from)[1] - last[1]) > 0.01) throw new Error('leg discontinuity')
    const p = coord.get(e.to)
    rawPts.push(p.slice())
    rawCum.push(rawCum[rawCum.length - 1] + e.len)
  }
  rawStopDist.push(rawCum[rawCum.length - 1])
  legs.push({ from: snaps[i - 1].stop.id, to: snaps[i].stop.id, edges: r.edges, rawDist: r.dist })
}
const rawTotal = rawCum[rawCum.length - 1]
console.log('[route] legs', legs.length, 'raw points', rawPts.length, 'raw length', rawTotal.toFixed(1))

// Report road-connector use by leg (only expected on the urban approach).
const roadUse = []
for (let i = 0; i < legs.length; i++) {
  const used = {}
  for (const e of legs[i].edges) {
    const w = graphWays[e.wi]
    if (w.kind !== 'urban-road') continue
    const nm = w.tags.name || w.tags.highway
    used[nm] = (used[nm] || 0) + e.len
  }
  const roadM = Object.values(used).reduce((a, b) => a + b, 0)
  if (roadM > 0) {
    const waysUsed = Object.fromEntries(Object.entries(used).map(([k, v]) => [k, Math.round(v)]))
    roadUse.push({ from: legs[i].from, to: legs[i].to, roadM: round(roadM, 1), ways: waysUsed })
    console.log('  [road]', legs[i].from, '->', legs[i].to, roadM.toFixed(0) + 'm', JSON.stringify(waysUsed))
  }
}
const roadTotalM = round(roadUse.reduce((a, r) => a + r.roadM, 0), 1)

// ---------- anchor projections on the raw route ----------
function projectOnRoute(px, pz) {
  let best = { d: Infinity }
  for (let i = 0; i < rawPts.length - 1; i++) {
    const a = rawPts[i], b = rawPts[i + 1]
    const sd = distPointSegment(px, pz, a, b)
    if (sd.d < best.d) {
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1])
      best = { d: sd.d, rawD: rawCum[i] + sd.t * segLen, x: sd.qx, z: sd.qz, i, t: sd.t }
    }
  }
  return best
}

function anchorFromNode(key, name, element) {
  const lat = element.lat, lon = element.lon
  const [x, z] = toLocal(lat, lon)
  return { key, name, osmType: element.type, osmId: element.id, lat, lon, x, z }
}
const anchorNodes = new Map(anchorsSrc.elements.map((e) => [e.id, e]))
const anchorDefs = [
  anchorFromNode('shibapan-start', '十八盤起點標誌鐵石碑（臺階5089）', anchorNodes.get(4267566392)),
  anchorFromNode('longmenfang', '龍門牌坊（臺階5643）', anchorNodes.get(13298430822)),
  anchorFromNode('shengxianfang', '昇仙坊（臺階6429）', anchorNodes.get(3444365415)),
]
const anchors = anchorDefs.map((a) => {
  const p = projectOnRoute(a.x, a.z)
  return { ...a, snapDistM: round(p.d, 1), rawD: p.rawD }
})
const nantianmenStop = snaps.find((s) => s.stop.id === 'nantianmen')
anchors.push({ key: 'nantianmen', name: '南天門（臺階6912 / stop nantianmen）', osmType: 'seed-stop', osmId: null, lat: nantianmenStop.stop.lat, lon: nantianmenStop.stop.lon, x: nantianmenStop.stop.local.x, z: nantianmenStop.stop.local.z, snapDistM: round(nantianmenStop.d, 1), rawD: rawStopDist[nantianmenStop.si] })
for (const a of anchors) console.log('[anchor]', a.key, 'rawD', a.rawD.toFixed(1), 'snapDist', a.snapDistM)
if (!(anchors[0].rawD < anchors[1].rawD && anchors[1].rawD < anchors[2].rawD && anchors[2].rawD < anchors[3].rawD)) throw new Error('anchor order is not monotone; check projections')

// ---------- resample at ~18 m, preserving stops and section anchors as exact samples ----------
const TARGET_SPACING = 18
const DP_EPS = 1.0
function dpKeep(pts, eps) {
  const keep = new Uint8Array(pts.length)
  keep[0] = 1; keep[pts.length - 1] = 1
  const stack = [[0, pts.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    let maxD = -1, idx = -1
    for (let i = a + 1; i < b; i++) {
      const d = distPointSegment(pts[i][0], pts[i][1], pts[a], pts[b]).d
      if (d > maxD) { maxD = d; idx = i }
    }
    if (maxD > eps) { keep[idx] = 1; stack.push([a, idx], [idx, b]) }
  }
  return keep
}
// Preserve every raw vertex needed to stay within DP_EPS of the OSM polyline (switchbacks are kept),
// then subdivide the remaining long intervals so no sample gap exceeds TARGET_SPACING.
const dpKeepFlags = dpKeep(rawPts, DP_EPS)
const dpCount = dpKeepFlags.reduce((a, v) => a + v, 0)
const cutMap = new Map()
function addCut(rawD, label) {
  const k = rawD.toFixed(3)
  if (!cutMap.has(k)) cutMap.set(k, { rawD, labels: [] })
  cutMap.get(k).labels.push(label)
}
for (let i = 0; i < rawPts.length; i++) if (dpKeepFlags[i]) addCut(rawCum[i], 'dp:' + i)
for (let i = 0; i < snaps.length; i++) addCut(rawStopDist[i], 'stop:' + i)
for (const a of anchors) addCut(a.rawD, 'anchor:' + a.key)
const cuts = [...cutMap.values()].sort((a, b) => a.rawD - b.rawD)
if (Math.abs(cuts[0].rawD) > 1e-6) throw new Error('first cut is not route start')
console.log('[dp] kept', dpCount, 'of', rawPts.length, 'raw vertices; cuts', cuts.length)

function pointAtRaw(d) {
  if (d <= 0) return rawPts[0].slice()
  if (d >= rawTotal) return rawPts[rawPts.length - 1].slice()
  let lo = 0, hi = rawPts.length - 1
  while (lo + 1 < hi) { const mid = (lo + hi) >> 1; if (rawCum[mid] <= d) lo = mid; else hi = mid }
  const seg = rawCum[hi] - rawCum[lo]
  const t = seg > 0 ? (d - rawCum[lo]) / seg : 0
  return [rawPts[lo][0] + t * (rawPts[hi][0] - rawPts[lo][0]), rawPts[lo][1] + t * (rawPts[hi][1] - rawPts[lo][1])]
}

const outPtsXZ = []
const cutSampleIdx = new Map()
for (let ci = 0; ci < cuts.length; ci++) {
  const c = cuts[ci]
  if (ci === 0) {
    outPtsXZ.push(pointAtRaw(c.rawD))
    for (const l of c.labels) cutSampleIdx.set(l, 0)
    continue
  }
  const prev = cuts[ci - 1].rawD
  const n = Math.max(1, Math.ceil((c.rawD - prev) / TARGET_SPACING))
  for (let k = 1; k <= n; k++) {
    const d = prev + ((c.rawD - prev) * k) / n
    outPtsXZ.push(pointAtRaw(d))
    if (k === n) for (const l of c.labels) cutSampleIdx.set(l, outPtsXZ.length - 1)
  }
}

// cumulative from the resampled polyline (this is the reported length)
const cumulativeM = [0]
for (let i = 1; i < outPtsXZ.length; i++) cumulativeM.push(cumulativeM[i - 1] + Math.hypot(outPtsXZ[i][0] - outPtsXZ[i - 1][0], outPtsXZ[i][1] - outPtsXZ[i - 1][1]))
const lengthM = cumulativeM[cumulativeM.length - 1]
const gaps = []
for (let i = 1; i < outPtsXZ.length; i++) gaps.push(cumulativeM[i] - cumulativeM[i - 1])
gaps.sort((a, b) => a - b)
console.log('[resample] points', outPtsXZ.length, 'lengthM', lengthM.toFixed(1), 'raw', rawTotal.toFixed(1), 'gap min/med/max', gaps[0].toFixed(1), gaps[Math.floor(gaps.length / 2)].toFixed(1), gaps[gaps.length - 1].toFixed(1))

const stopIdx = snaps.map((_, i) => cutSampleIdx.get('stop:' + i))
const anchorIdx = Object.fromEntries(anchors.map((a) => [a.key, cutSampleIdx.get('anchor:' + a.key)]))
for (let i = 1; i < stopIdx.length; i++) if (!(stopIdx[i] > stopIdx[i - 1])) throw new Error('stop order after resample violated at ' + snaps[i].stop.id)
for (const a of anchors) if (anchorIdx[a.key] === undefined) throw new Error('missing anchor index ' + a.key)

// ---------- elevation: bilinear DEM + linear-in-distance correction to the stop control elevations ----------
const demVals = outPtsXZ.map(([x, z]) => { const [lat, lon] = toGeo(x, z); return demAt(lat, lon) })
const stopDem = stopIdx.map((ix) => demVals[ix])
const deltas = snaps.map((sn, i) => sn.stop.elevationM - stopDem[i])
const DEM_ALPHA = 0.2
const y = new Array(outPtsXZ.length)
let demResidualAbsMax = 0
for (let li = 1; li < stopIdx.length; li++) {
  const a = stopIdx[li - 1], b = stopIdx[li]
  const e0 = snaps[li - 1].stop.elevationM, e1 = snaps[li].stop.elevationM
  const L = cumulativeM[b] - cumulativeM[a]
  const z = new Array(b - a + 1)
  for (let k = a; k <= b; k++) {
    const t = (cumulativeM[k] - cumulativeM[a]) / L
    const base = e0 + (e1 - e0) * t
    const demBase = demVals[a] + (demVals[b] - demVals[a]) * t
    const res = demVals[k] - demBase
    demResidualAbsMax = Math.max(demResidualAbsMax, Math.abs(res))
    z[k - a] = base + DEM_ALPHA * res * Math.sin(Math.PI * t)
  }
  z[0] = e0; z[z.length - 1] = e1
  const up = e1 >= e0
  let m = z[0]
  for (let i = 0; i < z.length; i++) { m = up ? Math.max(m, z[i]) : Math.min(m, z[i]); z[i] = m }
  const zEnd = z[z.length - 1]
  if ((up && zEnd > e1) || (!up && zEnd < e1)) { const den = zEnd - e0; for (let i = 0; i < z.length; i++) z[i] = e0 + (z[i] - e0) * (e1 - e0) / den }
  z[0] = e0; z[z.length - 1] = e1
  for (let i = 0; i < z.length; i++) y[a + i] = z[i]
}
for (let i = 0; i < stopIdx.length; i++) y[stopIdx[i]] = snaps[i].stop.elevationM
const points = outPtsXZ.map((p, i) => [round(p[0], 2), round(y[i], 2), round(p[1], 2)])
const pointsXZ = outPtsXZ.map((p) => [round(p[0], 2), round(p[1], 2)])
const cumulativeRounded = cumulativeM.map((v) => round(v, 1))

// diagnostics: downhill runs in the resulting profile
let drops = []
for (let i = 1; i < points.length; i++) { const dy = points[i][1] - points[i - 1][1]; if (dy < -0.5) drops.push({ i, m: round(dy, 1), distM: cumulativeRounded[i] }) }
console.log('[elev] y min/max', Math.min(...y).toFixed(1), Math.max(...y).toFixed(1), 'total gain', round(y.reduce((s, v, i) => s + (i ? Math.max(0, v - y[i - 1]) : 0), 0), 1), 'downhill steps >0.5m:', drops.length)
console.log('  largest drops:', drops.slice().sort((a, b) => a.m - b.m).slice(0, 15).map((d) => d.m + '@' + d.distM).join(' '))
const worstDrop = drops.length ? drops.slice().sort((a, b) => a.m - b.m)[0] : null
let totalAscentM = 0, totalDescentM = 0
for (let i = 1; i < points.length; i++) { const dy = points[i][1] - points[i - 1][1]; if (dy > 0) totalAscentM += dy; else totalDescentM -= dy }

// ---------- per-stop snapshot ----------
const stopOut = snaps.map((sn, i) => ({
  id: sn.stop.id, name: sn.stop.name, order: sn.stop.order, index: stopIdx[i],
  distM: cumulativeRounded[stopIdx[i]],
  snapDistM: round(sn.d, 1),
  elevationM: sn.stop.elevationM,
  x: round(outPtsXZ[stopIdx[i]][0], 2), z: round(outPtsXZ[stopIdx[i]][1], 2),
  snap: { x: round(sn.qx, 2), z: round(sn.qz, 2), highway: sn.highway || null, wayName: sn.wayName, wayId: sn.wayId, kind: sn.wayKind },
  demM: round(demVals[stopIdx[i]], 1),
  deltaM: round(deltas[i], 1),
}))
const stopByKey = Object.fromEntries(stopOut.map((s) => [s.id, s]))

// ---------- legs (between consecutive stops) ----------
const legOut = []
for (let i = 1; i < snaps.length; i++) {
  const a = stopIdx[i - 1], b = stopIdx[i]
  const len = cumulativeRounded[b] - cumulativeRounded[a]
  let asc = 0, desc = 0, maxGrade = 0
  for (let k = a + 1; k <= b; k++) {
    const dy = points[k][1] - points[k - 1][1]
    if (dy > 0) asc += dy; else desc -= dy
    const h = cumulativeM[k] - cumulativeM[k - 1]
    if (h > 0.5) maxGrade = Math.max(maxGrade, Math.abs(dy) / h * 100)
  }
  legOut.push({
    from: stopsSeed[i - 1].id, to: stopsSeed[i].id,
    fromIndex: a, toIndex: b, fromDistM: cumulativeRounded[a], toDistM: cumulativeRounded[b],
    lengthM: round(len, 1), ascM: round(asc, 1), descM: round(desc, 1), maxGradePct: round(maxGrade, 1),
    fromElevM: points[a][1], toElevM: points[b][1],
  })
}

// ---------- 十八盘 sections ----------
const secDefs = [
  { id: 'man-shibapan', name: '慢十八盘', altName: '慢十八', from: 'shibapan-start', to: 'longmenfang', stepsOfficial: 393, stairFrom: 5089, stairTo: 5643, confidence: 'medium', basis: 'OSM ways + OSM stair-index anchor nodes (十八盤起點鐵石碑 → 龍門牌坊). 官方“开山”未在 OSM 单独标注，以 OSM 十八盤起點標誌作為代理。' },
  { id: 'bujinbuman-shibapan', name: '不紧不慢又十八盘', altName: '不紧不慢又十八', from: 'longmenfang', to: 'shengxianfang', stepsOfficial: 767, stairFrom: 5643, stairTo: 6429, confidence: 'medium', basis: 'OSM 龍門牌坊 → 昇仙坊 anchor nodes.' },
  { id: 'jin-shibapan', name: '紧十八盘', altName: '紧十八', from: 'shengxianfang', to: 'nantianmen', stepsOfficial: 473, stairFrom: 6429, stairTo: 6912, confidence: 'medium', basis: 'OSM 昇仙坊 → 南天門 stop/anchor.' },
]
const sections = secDefs.map((d) => {
  const a = anchorIdx[d.from], b = anchorIdx[d.to]
  const len = cumulativeRounded[b] - cumulativeRounded[a]
  const rise = points[b][1] - points[a][1]
  let asc = 0, maxGrade = 0
  for (let k = a + 1; k <= b; k++) { const dy = points[k][1] - points[k - 1][1]; if (dy > 0) asc += dy; const h = cumulativeM[k] - cumulativeM[k - 1]; if (h > 0.5) maxGrade = Math.max(maxGrade, Math.abs(dy) / h * 100) }
  return {
    id: d.id, name: d.name, altName: d.altName,
    fromAnchor: d.from, toAnchor: d.to,
    fromIndex: a, toIndex: b,
    fromDistM: cumulativeRounded[a], toDistM: cumulativeRounded[b],
    lengthM: round(len, 1),
    elevStartM: points[a][1], elevEndM: points[b][1],
    riseM: round(rise, 1), ascM: round(asc, 1),
    avgGradePct: round(rise / len * 100, 1), maxGradePct: round(maxGrade, 1),
    pointsCount: b - a + 1,
    stepsOfficial: d.stepsOfficial,
    stairIndexStart: d.stairFrom, stairIndexEnd: d.stairTo,
    stairIndexDelta: d.stairTo - d.stairFrom,
    confidence: d.confidence,
    basis: d.basis,
  }
})
const shibapanStartIdx = anchorIdx['shibapan-start'], nantianmenIdx = anchorIdx['nantianmen']
const shibapanTotal = {
  fromAnchor: 'shibapan-start', toAnchor: 'nantianmen',
  fromIndex: shibapanStartIdx, toIndex: nantianmenIdx,
  fromDistM: cumulativeRounded[shibapanStartIdx], toDistM: cumulativeRounded[nantianmenIdx],
  lengthM: round(cumulativeRounded[nantianmenIdx] - cumulativeRounded[shibapanStartIdx], 1),
  riseM: round(points[nantianmenIdx][1] - points[shibapanStartIdx][1], 1),
  stepsOfficial: 1633,
  notice: '三段合计；官方 1633 级（393+767+473）。OSM 台阶编号 5089→6912 的差为 1823，与官方口径不同，阶梯编号仅用作锚点定位，不作台阶数依据。',
}

// ---------- length accounting ----------
const officialLengthM = 9500
const variants = {}
{
  const a = snaps.findIndex((s) => s.stop.id === 'doumugong'), b = snaps.findIndex((s) => s.stop.id === 'hutian')
  const r = dijkstra(adj, 's' + a, 's' + b)
  if (r) {
    const detour = legs[a].rawDist + legs[b - 1].rawDist
    variants.withoutJingshiyuBranchM = round(lengthM - detour + r.dist, 1)
    variants.jingshiyuBranchDetourM = round(detour - r.dist, 1)
    console.log('[length] jingshiyu branch overhead', (detour - r.dist).toFixed(1), '-> without branch', variants.withoutJingshiyuBranchM)
  }
}
const yuhuangIdx = stopByKey.yuhuangding.index, daizongIdx = stopByKey.daizongfang.index, hongmenIdx = stopByKey.hongmengong.index, zhongtianIdx = stopByKey.zhongtianmen.index, nantianIdx = stopByKey.nantianmen.index
variants.daimiaoToYuhuangdingWithBranchM = cumulativeRounded[yuhuangIdx]
variants.daimiaoToYuhuangdingWithoutBranchM = round(cumulativeRounded[yuhuangIdx] - (variants.jingshiyuBranchDetourM || 0), 1)
variants.daimiaoToYuhuangdingWithoutBranchDeltaPct = round((variants.daimiaoToYuhuangdingWithoutBranchM - officialLengthM) / officialLengthM * 100, 1)
const lengthComparisons = [
  { label: 'daimiao→riguanfeng (full 26-stop order; this centerline)', measuredM: round(lengthM, 1), officialM: officialLengthM, deltaPct: round((lengthM - officialLengthM) / officialLengthM * 100, 1) },
  { label: 'daimiao→yuhuangding (with 经石峪 branch)', measuredM: cumulativeRounded[yuhuangIdx] },
  { label: 'daimiao→yuhuangding (without 经石峪 branch)', measuredM: round(cumulativeRounded[yuhuangIdx] - (variants.jingshiyuBranchDetourM || 0), 1), officialM: officialLengthM, deltaPct: round(((cumulativeRounded[yuhuangIdx] - (variants.jingshiyuBranchDetourM || 0)) - officialLengthM) / officialLengthM * 100, 1) },
  { label: 'daimiao→nantianmen', measuredM: cumulativeRounded[nantianIdx] },
  { label: 'hongmengong→yuhuangding', measuredM: round(cumulativeRounded[yuhuangIdx] - cumulativeRounded[hongmenIdx], 1) },
  { label: 'daizongfang→yuhuangding', measuredM: round(cumulativeRounded[yuhuangIdx] - cumulativeRounded[daizongIdx], 1) },
  { label: 'zhongtianmen→nantianmen', measuredM: round(cumulativeRounded[nantianIdx] - cumulativeRounded[zhongtianIdx], 1) },
  { label: 'nantianmen→yuhuangding', measuredM: round(cumulativeRounded[yuhuangIdx] - cumulativeRounded[nantianIdx], 1) },
]

// ---------- centerline JSON ----------
const centerline = {
  schemaVersion: '2.0-geo.1',
  id: 'hongmen-centerline',
  routeId: 'walk-hongmen',
  name: '红门御道 1:1 步道中心线（岱庙→日观峰·拱北石）',
  generatedAt: EPISODE_DATE,
  units: 'm',
  crs: {
    geographic: 'EPSG:4326', projected: 'EPSG:32650', zone: '50N', datum: 'WGS84',
    local: 'x=east, y=elevation above sea level, z=south; origin = data/v2/world.json origin (岱庙, easting 511195.767 / northing 4005547.405)',
  },
  lengthM: round(lengthM, 1),
  rawGraphLengthM: round(rawTotal, 1),
  officialLengthM,
  officialSteps: 7863,
  lengthDeltaM: round(lengthM - officialLengthM, 1),
  lengthDeltaPct: round((lengthM - officialLengthM) / officialLengthM * 100, 1),
  lengthComparisons,
  lengthVariants: variants,
  lengthNote: 'measured = 2D plan length of the resampled stop-ordered centerline (OSM walkways; 岱庙→红门 urban approach uses road centerlines; includes the 经石峪 side branch). Official 9.5 km is a published round figure; it is not used to rescale geometry. Reconciliation: excluding the optional 经石峪 side branch, 岱庙→玉皇顶 measures ' + variants.daimiaoToYuhuangdingWithoutBranchM + ' m (' + variants.daimiaoToYuhuangdingWithoutBranchDeltaPct + '% vs 9.5 km); the full 26-stop itinerary includes that branch and ends at 日观峰. See research/v2/geo.md.',
  pointCount: points.length,
  spacingM: { target: TARGET_SPACING, min: round(gaps[0], 1), median: round(gaps[Math.floor(gaps.length / 2)], 1), max: round(gaps[gaps.length - 1], 1) },
  bounds: {
    minX: round(Math.min(...pointsXZ.map((p) => p[0])), 1), maxX: round(Math.max(...pointsXZ.map((p) => p[0])), 1),
    minY: round(Math.min(...y), 1), maxY: round(Math.max(...y), 1),
    minZ: round(Math.min(...pointsXZ.map((p) => p[1])), 1), maxZ: round(Math.max(...pointsXZ.map((p) => p[1])), 1),
  },
  points,
  pointsXZ,
  cumulativeM: cumulativeRounded,
  stops: stopOut,
  anchors: anchors.map((a) => ({
    key: a.key, name: a.name, osmType: a.osmType, osmId: a.osmId,
    lat: a.lat !== undefined ? Number(a.lat.toFixed(7)) : undefined,
    lon: a.lon !== undefined ? Number(a.lon.toFixed(7)) : undefined,
    x: round(a.x, 2), z: round(a.z, 2), snapDistM: a.snapDistM,
    index: anchorIdx[a.key], distM: cumulativeRounded[anchorIdx[a.key]],
  })),
  sections,
  shibapan: shibapanTotal,
  legs: legOut,
  urbanApproach: {
    roadConnectorLengthM: roadTotalM,
    roadConnectorSharePct: round(roadTotalM / lengthM * 100, 1),
    legs: roadUse,
    note: 'OSM walkways are disconnected around 岱庙/岱宗坊/关帝庙. OSM road centerlines (红门路 etc.) are used only for these legs to keep the route continuous; after 一天门 the route uses walkway classes only. Roads are walking-route centerlines, not trail geometry.',
  },
  elevation: {
    method: 'Per leg: y = linear control interpolation (exact seed elevationM at both stops) + 0.2 × tapered DEM residual; residual = DEM(p) − linear interpolation of DEM at the two stops, taper = sin(π·t). Then a monotone envelope is applied (nondecreasing; only the official 中天门 843→快活三里 840 dip is allowed to descend) and values are rescaled to the exact end controls. Stop samples = seed elevationM exactly. DEM therefore contributes local shape only; it never overrides the stop controls.',
    demWeightAlpha: DEM_ALPHA,
    demResidualAbsMaxM: round(demResidualAbsMax, 1),
    monotoneEnvelope: 'nondecreasing per leg; descending only where seed controls descend (zhongtianmen 843 → kuaihuosanli 840).',
    demSource: 'data/terrain/heightmap.bin (512×512 uint16 LE; bilinear, pixel-centre convention from data/terrain/meta.json)',
    demMinM: round(Math.min(...demVals), 1), demMaxM: round(Math.max(...demVals), 1),
    stopDeltasM: stopOut.map((s) => ({ id: s.id, demM: s.demM, elevationM: s.elevationM, deltaM: s.deltaM })),
    maxAbsDeltaM: round(Math.max(...deltas.map(Math.abs)), 1),
    totalAscentM: round(totalAscentM, 1), totalDescentM: round(totalDescentM, 1), netRiseM: round(points[points.length - 1][1] - points[0][1], 1),
    largestDownhillStepM: worstDrop ? round(worstDrop.m, 1) : 0,
    largestDownhillAtDistM: worstDrop ? worstDrop.distM : null,
    caveat: 'DEM is 30 m SRTM and disagrees with some seed stop elevations (|delta| up to ~55 m at wangrensong / shengxianfang / huimaling). Stop controls win; DEM residual is weighted 0.2 so it cannot create fake downhills. Derived grades are control-driven: e.g. wangrensong 920 → chaoyangdong 1000 over ~75 m of path is ~107% (steep). This is a control-anchored elevation model, not a survey; see research/v2/geo.md.',
  },
  source: {
    osmSnapshot: EPISODE_DATE,
    overpass: 'https://overpass-api.de/api/interpreter (POST text/plain)',
    files: ['data/v2/geo/source/osm-hongmen-walkways.json', 'data/v2/geo/source/osm-south-approach-roads.json', 'data/v2/geo/source/osm-anchors.json'],
    attribution: '© OpenStreetMap contributors, ODbL 1.0 — https://www.openstreetmap.org/copyright',
    seed: ['data/v2/world.json', 'data/v2/landmarks.seed.json'],
    dem: 'data/terrain/heightmap.bin / data/terrain/meta.json (AWS Terrain Tiles, Mapzen/Tilezen, SRTM)',
    officialLength: { valueM: 9500, steps: 7863, retrievedAt: EPISODE_DATE, source: '泰山景区 2026-04-29 口径，见 data/v2/routes.seed.json / docs/v2/PLAN.md' },
  },
  method: {
    graph: 'OSM highway=path|footway|steps|pedestrian in the Hongmen corridor (36.185..36.262, 117.085..117.14 + summit) from one Overpass snapshot; because OSM walkways around 岱庙/岱宗坊 are disconnected, urban road centerlines (residential/living_street/service/unclassified/tertiary/secondary, all vertices lat ≤ 36.2115) are added ONLY for the 岱庙→红门 approach. The mountain legs use walkway classes only.',
    route: '26 seed stops (order 1..26, 岱庙…日观峰) are projected onto the nearest graph edge; each consecutive pair is joined by Dijkstra shortest path; the 25 legs are concatenated in order (so the 经石峪 side branch is walked out-and-back as a real detour).',
    resample: 'polyline resampled at 18 m target along route distance, with every stop and 十八盘 anchor forced to be an exact sample; cumulativeM is measured on the reported resampled polyline.',
    elevation: 'DEM + stop-anchored correction (see elevation field).',
    anchors: '十八盘 boundaries from OSM named stair-index nodes: 5089 十八盤起點鐵石碑, 5643 龍門牌坊, 6429 昇仙坊, 6912 南天門; official “开山” is not separately mapped in OSM.',
    steps: 'Official 十八盘 counts: 慢十八 393, 不紧不慢又十八 767, 紧十八 473 (total 1633). OSM stair-index deltas (554/786/483) are reported for transparency but NOT used as official step counts.',
  },
  caveats: [
    'Length is the OSM-centerline measurement, not an official survey. It exceeds the official 9.5 km by ' + round((lengthM - officialLengthM) / officialLengthM * 100, 1) + '% (includes the 经石峪 detour; see lengthVariants and research/v2/geo.md).',
    'OSM walkways are disconnected in the 岱庙/岱宗坊 urban area, so the first ~1.9 km uses OSM road centerlines for the approach; those legs are marked by snap.kind="urban-road" on the affected stops and documented in research/v2/geo.md.',
    'Stops are projected to the nearest path point: snapDistM ranges to 56 m (快活三里); stop marker positions are the snapped points, not the seed coordinates. Where the seed coordinate is far from the trail, the trail point is used.',
    'Eighteen-pan boundaries are OSM-anchor-based (medium confidence); “开山” has no separate OSM node and is proxied by the 十八盤起點標誌鐵石碑.',
    'Y is a DEM+control-point shape; 30 m DEM is not stair-level survey. See elevation.caveat.',
    'The route is not a turn-by-turn navigation instruction; some stop areas have several parallel paths, and the shortest-path choice inside a stop area can differ from the signed walk.',
  ],
}
writeJson('data/v2/geo/hongmen-centerline.json', centerline)

// ---------- cableways ----------
const aerialWays = aerial.elements.filter((e) => e.type === 'way' && e.tags?.aerialway)
const cableLineWays = aerialWays.filter((e) => e.tags.aerialway === 'cable_car')
const stationWays = aerialWays.filter((e) => e.tags.aerialway === 'station')
function wayLocalPoints(w) { return w.geometry.map((g) => toLocal(g.lat, g.lon)) }
function plen(pts) { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return l }
function centroidOfWay(w) { const p = wayLocalPoints(w); return [sum(p.map((q) => q[0])) / p.length, sum(p.map((q) => q[1])) / p.length] }
const stationFeatures = anchorsSrc.elements
  .filter((e) => /索道(站|上站|下站)/.test(e.tags?.name || ''))
  .map((e) => {
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon
    if (lat === undefined) return null
    const [x, z] = toLocal(lat, lon)
    return { name: e.tags.name, osmType: e.type, osmId: e.id, x: round(x, 1), z: round(z, 1) }
  })
  .filter(Boolean)
console.log('[cable] station features:', stationFeatures.map((s) => s.name + ' ' + s.x + ',' + s.z).join(' | '))

const cableDefs = [
  { id: 'cable-zhongtianmen', name: '中天门索道', wayNameIncludes: '中天门索道', officialLengthM: 2078, officialSource: '泰山索道官网 (tssd.com.cn): 中天门索道全长 2078 米', lowerName: '中天门索道站', upperName: '月觀峰索道站' },
  { id: 'cable-taohuayuan', name: '桃花源索道', wayNameIncludes: '桃花源索道', officialLengthM: 2178, officialSource: '泰山索道官网 (tssd.com.cn): 桃花源索道线路全长 2178 米', lowerName: '桃花源索道站', upperName: '桃花源索道上站' },
  { id: 'cable-houshiwu', name: '后石坞索道', wayNameIncludes: '后石坞索道', officialLengthM: 518, officialSource: '泰山索道官网 (tssd.com.cn): 后石坞索道全长 518 米', lowerName: '后石坞索道站', upperName: '后石坞索道上站' },
]
const cableways = []
for (const def of cableDefs) {
  let ws = cableLineWays.filter((w) => (w.tags.name || '').includes(def.wayNameIncludes))
  if (ws.length === 0) ws = cableLineWays.filter((w) => (w.tags.name || '').includes(def.name.slice(0, 3)))
  const lines = ws.map((w) => {
    const pts = wayLocalPoints(w)
    const len = plen(pts)
    const pts3 = pts.map(([x, z]) => { const [lat, lon] = toGeo(x, z); return [round(x, 1), round(demAt(lat, lon), 1), round(z, 1)] })
    return { osmWayId: w.id, name: w.tags.name, lengthM: round(len, 1), pointCount: pts.length, points: pts3, pointsXZ: pts.map(([x, z]) => [round(x, 1), round(z, 1)]) }
  })
  const lens = lines.map((l) => l.lengthM)
  const measured = lens.length ? sum(lens) / lens.length : null
  const first = lines.slice().sort((a, b) => b.lengthM - a.lengthM)[0]
  const p0 = first.pointsXZ[0], p1 = first.pointsXZ[first.pointsXZ.length - 1]
  let lower, upper
  if (def.id === 'cable-zhongtianmen') {
    const zt = stopsSeed.find((s) => s.id === 'zhongtianmen').local
    const d0 = Math.hypot(p0[0] - zt.x, p0[1] - zt.z), d1 = Math.hypot(p1[0] - zt.x, p1[1] - zt.z)
    if (d0 <= d1) { lower = p0; upper = p1 } else { lower = p1; upper = p0 }
  } else {
    const up = stationFeatures.find((f) => f.name.includes(def.upperName))
    if (up) {
      const d0 = Math.hypot(p0[0] - up.x, p0[1] - up.z), d1 = Math.hypot(p1[0] - up.x, p1[1] - up.z)
      if (d0 <= d1) { upper = p0; lower = p1 } else { upper = p1; lower = p0 }
    } else { lower = p1; upper = p0 }
  }
  const st = [['lower', lower], ['upper', upper]].map(([role, pt]) => {
    const ep = [round(pt[0], 1), round(pt[1], 1)]
    const [lat, lon] = toGeo(ep[0], ep[1])
    const near = stationFeatures
      .map((f) => ({ ...f, distanceM: round(Math.hypot(f.x - ep[0], f.z - ep[1]), 1) }))
      .filter((f) => f.distanceM <= 350)
      .sort((a, b) => a.distanceM - b.distanceM)
    return { role, name: role === 'lower' ? def.lowerName : def.upperName, endpoint: ep, endpointElevationM: round(demAt(lat, lon), 1), osmStationFeaturesNearby: near }
  })
  cableways.push({
    id: def.id, name: def.name, routeId: def.id, mode: 'cableway',
    sourceType: 'osm-aerialway', confidence: 'high',
    lengthM: round(measured, 1),
    officialLengthM: def.officialLengthM,
    lengthDeltaM: round(measured - def.officialLengthM, 1),
    lengthDeltaPct: round((measured - def.officialLengthM) / def.officialLengthM * 100, 1),
    officialSource: def.officialSource,
    wayCount: ws.length,
    wayIds: ws.map((w) => w.id),
    lines,
    stations: st,
    elevationNote: 'points y = bilinear DEM at the plan point (not cable height and no sag/clearance); add renderer clearance/sag.',
    notes: def.id === 'cable-zhongtianmen' ? '2 OSM cable ways = parallel up/down cables; both lines kept, lengthM is their mean. Upper station is on 月觀峰 near 南天门.' : (def.id === 'cable-taohuayuan' ? 'OSM aerialway query returned 1 cable way (374510569); OSM also names a second 桃花源索道 way (374509717) but its geometry was not returned by the aerialway query. Length compares the returned line with the official 2178 m.' : 'OSM aerialway query returned 1 cable way (542897473); OSM also names a second 后石坞索道 way (542897474) without returned geometry. Official length 518 m.'),
  })
}
const cableOut = {
  schemaVersion: '2.0-geo.1', generatedAt: EPISODE_DATE, units: 'm',
  crs: centerline.crs,
  source: { osmSnapshot: EPISODE_DATE, file: 'data/v2/geo/source/osm-aerialways.json', attribution: '© OpenStreetMap contributors, ODbL 1.0', official: '山东泰山索道产业发展有限公司 tssd.com.cn (accessed ' + EPISODE_DATE + ')' },
  caveats: [
    'OSM aerialway plan geometry only; no station buildings, tower locations or sag/clearance are modelled here.',
    'Measured OSM line length is plan distance and differs from the official published length (official figures include alignment details); both are reported, no rescaling.',
    'The 桃花源 and 后石坞 responses contain one cable way each; a second parallel cable way is named in OSM but was not returned by the aerialway query — geometry is not invented.',
  ],
  cableways,
}
writeJson('data/v2/geo/cableways.json', cableOut)

// ---------- terrain corners + bilinear mapping ----------
const tb = terrainMeta.bbox
const cornerGeo = { nw: [tb.latMax, tb.lonMin], ne: [tb.latMax, tb.lonMax], sw: [tb.latMin, tb.lonMin], se: [tb.latMin, tb.lonMax] }
const corners = {}
const cornersXZ = {}
for (const [k, [lat, lon]] of Object.entries(cornerGeo)) {
  const [E, N] = utmForward(lat, lon)
  const x = E - E0, z = -(N - N0)
  corners[k] = { lat: round(lat, 8), lon: round(lon, 8), easting: round(E, 3), northing: round(N, 3), x: round(x, 2), z: round(z, 2) }
  cornersXZ[k] = [round(x, 2), round(z, 2)]
}
const xs = Object.values(corners).map((c) => c.x), zs = Object.values(corners).map((c) => c.z)
const localBbox = { xMin: round(Math.min(...xs), 2), xMax: round(Math.max(...xs), 2), zMin: round(Math.min(...zs), 2), zMax: round(Math.max(...zs), 2) }
let maxErrU = 0, maxErrV = 0, maxErrM = 0, worst = null
for (let i = 0; i <= 40; i++) for (let j = 0; j <= 40; j++) {
  const lat = tb.latMin + (tb.latMax - tb.latMin) * i / 40, lon = tb.lonMin + (tb.lonMax - tb.lonMin) * j / 40
  const [E, N] = utmForward(lat, lon); const x = E - E0, z = -(N - N0)
  const uExact = (lon - tb.lonMin) / (tb.lonMax - tb.lonMin), vExact = (tb.latMax - lat) / (tb.latMax - tb.latMin)
  const uApprox = (x - localBbox.xMin) / (localBbox.xMax - localBbox.xMin), vApprox = (z - localBbox.zMin) / (localBbox.zMax - localBbox.zMin)
  const eu = Math.abs(uApprox - uExact), ev = Math.abs(vApprox - vExact)
  const em = Math.hypot(eu * (localBbox.xMax - localBbox.xMin), ev * (localBbox.zMax - localBbox.zMin))
  if (eu > maxErrU) maxErrU = eu
  if (ev > maxErrV) maxErrV = ev
  if (em > maxErrM) { maxErrM = em; worst = { lat: round(lat, 5), lon: round(lon, 5), du: eu, dv: ev, metres: round(em, 1) } }
}
console.log('[terrain] corners', JSON.stringify(cornersXZ), 'max pixel-coord error of linear local-bbox u,v:', round(maxErrU * terrainMeta.width, 2), '/', round(maxErrV * terrainMeta.height, 2), 'px; worst metres', round(maxErrM, 1))
const terrainCorners = {
  schemaVersion: '2.0-geo.1', generatedAt: EPISODE_DATE, units: 'm',
  crs: centerline.crs,
  source: 'data/terrain/meta.json + data/terrain/heightmap.bin (512×512 uint16 LE, equirectangular lat/lon grid, ~46.3 m/px)',
  terrain: { width: terrainMeta.width, height: terrainMeta.height, bbox: tb, heightmapFile: terrainMeta.heightmapFile },
  origin: { easting: E0, northing: N0, lat: world.origin.lat, lon: world.origin.lon },
  cornerOrder: ['nw', 'ne', 'se', 'sw'],
  corners,
  cornersXZ,
  localBbox,
  extentM: { eastWest: round((localBbox.xMax - localBbox.xMin), 1), northSouth: round((localBbox.zMax - localBbox.zMin), 1) },
  bilinear: {
    note: 'The terrain grid is equirectangular in lon/lat (not equal-area, not a projected square). The four UTM corners form a slightly tapered quadrilateral: the northern edge is ~70 m narrower than the southern edge. For exact sampling (recommended), convert local x,z to lon/lat with UTM inverse, then apply the lat/lon u,v bilinear formula. A fast linear-in-local-x,z approximation is given below with its measured worst error.',
    exact: {
      step1: 'E = origin.easting + x; N = origin.northing - z; [lat, lon] = UTM50N inverse(E, N)  // WGS84',
      step2: 'u = (lon - bbox.lonMin) / (bbox.lonMax - bbox.lonMin); v = (bbox.latMax - lat) / (bbox.latMax - bbox.latMin)',
      step3: 'px = u * width - 0.5; py = v * height - 0.5; clamp px∈[0,width-1], py∈[0,height-1]; x0=floor(px), y0=floor(py); x1=min(x0+1,width-1), y1=min(y0+1,height-1); fx=px-x0, fy=py-y0; elev = (1-fx)(1-fy) h[y0*w+x0] + fx(1-fy) h[y0*w+x1] + (1-fx)fy h[y1*w+x0] + fx fy h[y1*w+x1]',
      code: 'function localXZToUv(x,z,cornersDoc,utmInverse){ const E=cornersDoc.origin.easting+x, N=cornersDoc.origin.northing-z; const [lat,lon]=utmInverse(E,N); const b=cornersDoc.terrain.bbox; return [(lon-b.lonMin)/(b.lonMax-b.lonMin),(b.latMax-lat)/(b.latMax-b.latMin)] }',
      note: 'Inverse UTM helper (UTM50N, WGS84) is in scripts/v2/geo-lib.mjs (utmInverse).',
    },
    approxLocal: {
      formula: 'u ≈ (x - localBbox.xMin) / (localBbox.xMax - localBbox.xMin); v ≈ (z - localBbox.zMin) / (localBbox.zMax - localBbox.zMin)',
      measuredError: { maxErrorU: round(maxErrU, 5), maxErrorV: round(maxErrV, 5), maxErrorPixelsU: round(maxErrU * terrainMeta.width, 2), maxErrorPixelsV: round(maxErrV * terrainMeta.height, 2), worstErrorM: round(maxErrM, 1), worstPoint: worst },
      note: 'Use only for a quick textured-terrain plane / coarse visual. Worst ~' + round(maxErrM, 1) + ' m (~' + round(maxErrM / 46.3, 1) + ' DEM px); prefer exact for queries.',
    },
    quadBilinear: {
      note: 'If you want a better local-only mapping, bilinearly interpolate the four UTM corners: x(u,v)=(1-v)((1-u)nw.x+u ne.x)+v((1-u)sw.x+u se.x), z(u,v)=(1-v)((1-u)nw.z+u ne.z)+v((1-u)sw.z+u se.z); solve for (u,v) (e.g. a few Newton steps or search). This reproduces the UTM corner geometry exactly and is sub-metre accurate inside.',
      corners: cornersXZ,
    },
  },
  sanity: {
    cornerDistanceKm: { northEdge: round(Math.hypot(corners.ne.x - corners.nw.x, corners.ne.z - corners.nw.z) / 1000, 3), southEdge: round(Math.hypot(corners.se.x - corners.sw.x, corners.se.z - corners.sw.z) / 1000, 3), westEdge: round(Math.hypot(corners.sw.x - corners.nw.x, corners.sw.z - corners.nw.z) / 1000, 3), eastEdge: round(Math.hypot(corners.se.x - corners.ne.x, corners.se.z - corners.ne.z) / 1000, 3) },
    localGridPixelM: { x: round((localBbox.xMax - localBbox.xMin) / terrainMeta.width, 2), z: round((localBbox.zMax - localBbox.zMin) / terrainMeta.height, 2) },
  },
}
writeJson('data/v2/geo/terrain-corners.json', terrainCorners)

// ---------- append local mapping to world.json (keep all seed fields) ----------
const worldOut = JSON.parse(JSON.stringify(world))
worldOut.geo = {
  generatedAt: EPISODE_DATE,
  centerline: 'data/v2/geo/hongmen-centerline.json',
  cableways: 'data/v2/geo/cableways.json',
  terrainCorners: 'data/v2/geo/terrain-corners.json',
  research: 'research/v2/geo.md',
  centerlineLengthM: round(lengthM, 1),
  officialLengthM,
  notes: 'v2 geo add-on. Local frame unchanged: x=east m, y=elevation m, z=south m; origin in this file. See data/v2/geo/terrain-corners.json for exact DEM sampling.',
}
worldOut.terrain = worldOut.terrain || {}
worldOut.terrain.localMapping = {
  file: 'data/v2/geo/terrain-corners.json',
  cornersXZ,
  localBbox,
  extentM: terrainCorners.extentM,
  convention: 'Terrain raster is equirectangular in lon/lat. Exact sampling: local x,z -> UTM50N inverse -> lon/lat -> u=(lon-lonMin)/(lonMax-lonMin), v=(latMax-lat)/(latMax-latMin) -> bilinear on data/terrain/heightmap.bin (row 0 north, col 0 west, pixel-centre convention; see data/terrain/meta.json sample.bilinear). Do NOT assume a rectangular local xz grid: the northern edge is narrower than the southern edge.',
  approxLocalUv: 'u≈(x-localBbox.xMin)/(localBbox.xMax-localBbox.xMin); v≈(z-localBbox.zMin)/(localBbox.zMax-localBbox.zMin); worst error ~' + round(maxErrM, 1) + ' m (~' + round(maxErrM / 46.3, 1) + ' DEM px). See terrain-corners.json bilinear.approxLocal.',
}
worldOut.sources = Array.from(new Set([...(worldOut.sources || []), 'data/v2/geo/hongmen-centerline.json', 'data/v2/geo/terrain-corners.json', 'data/v2/geo/cableways.json', 'research/v2/geo.md']))
writeJson('data/v2/world.json', worldOut)

console.log('\n=== SUMMARY ===')
console.log('lengthM', round(lengthM, 1), 'official 9500 delta', round((lengthM - 9500) / 9500 * 100, 1) + '%')
console.log('points', points.length, 'stops', stopOut.length)
console.log('sections', sections.map((s) => s.name + ': ' + s.lengthM + 'm, rise ' + s.riseM + 'm, idx ' + s.fromIndex + '-' + s.toIndex).join(' | '))
console.log('variants', JSON.stringify(variants))
console.log('saved data/v2/geo/hongmen-centerline.json, cableways.json, terrain-corners.json; world.json patched')

