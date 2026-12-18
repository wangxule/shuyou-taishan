// Validate data/v2/geo/*.json and the world.json geo add-on against the seed contracts.
// Run: node scripts/v2/validate-geo.mjs   (exit code 1 on any failed check)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { utmForward } from './geo-lib.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'))
let pass = 0, fail = 0
function ok(cond, label) { if (cond) pass++; else { fail++; console.log('FAIL:', label) } }
const near = (a, b, tol) => Math.abs(a - b) <= tol
const finite = (v) => typeof v === 'number' && Number.isFinite(v)

const world = read('data/v2/world.json')
const stops = read('data/v2/landmarks.seed.json')
const c = read('data/v2/geo/hongmen-centerline.json')
const cw = read('data/v2/geo/cableways.json')
const tc = read('data/v2/geo/terrain-corners.json')

// ---- centerline ----
ok(c.schemaVersion === '2.0-geo.1', 'centerline schemaVersion')
ok(c.units === 'm' && c.pointCount === c.points.length, 'centerline pointCount')
ok(c.points.length === c.pointsXZ.length && c.points.length === c.cumulativeM.length, 'parallel arrays')
ok(c.points.every((p) => p.length === 3 && p.every(finite)), 'all points finite [x,y,z]')
ok(c.cumulativeM[0] === 0 && c.cumulativeM.every((v, i, a) => i === 0 || v > a[i - 1]), 'cumulativeM strictly increasing')
ok(near(c.cumulativeM[c.cumulativeM.length - 1], c.lengthM, 0.11), 'lengthM equals final cumulativeM')
for (let i = 1; i < c.points.length; i++) {
  const d = Math.hypot(c.points[i][0] - c.points[i - 1][0], c.points[i][2] - c.points[i - 1][2])
  if (!near(d, c.cumulativeM[i] - c.cumulativeM[i - 1], 0.1)) { ok(false, 'gap/cum mismatch at ' + i); break }
  if (d > 18 + 0.6) { ok(false, 'gap > 18m at ' + i + ': ' + d); break }
}
ok(c.spacingM.max <= 18.5, 'max sample gap <= 18.5m')
ok(c.stops.length === 26 && c.stops.length === stops.length, '26 stops')
ok(c.stops.every((s, i) => s.id === stops[i].id && s.order === stops[i].order), 'stop ids/order match seed')
ok(c.stops.every((s, i) => i === 0 || s.index > c.stops[i - 1].index), 'stop indices increasing')
ok(c.stops.every((s) => near(c.points[s.index][2], s.z, 0.01) && near(c.points[s.index][0], s.x, 0.01) && near(c.points[s.index][1], s.elevationM, 0.01)), 'stop index coords/elevation match')
ok(c.stops.every((s) => near(c.cumulativeM[s.index], s.distM, 0.11)), 'stop distM matches cumulativeM[index]')
ok(c.stops[0].distM === 0 && near(c.stops[25].distM, c.lengthM, 0.11), 'first stop at 0, last at lengthM')
ok(c.sections.length === 3 && c.sections.every((s, i) => i === 0 || s.fromIndex >= c.sections[i - 1].toIndex), 'sections chain in order')
ok(c.sections.every((s) => s.fromIndex < s.toIndex && near(s.fromDistM, c.cumulativeM[s.fromIndex], 0.11) && near(s.toDistM, c.cumulativeM[s.toIndex], 0.11)), 'section index/dist consistency')
ok(c.sections[0].fromIndex === c.anchors.find((a) => a.key === 'shibapan-start').index && c.sections[2].toIndex === c.stops.find((s) => s.id === 'nantianmen').index, 'shibapan anchors align to section boundaries')
ok(near(c.shibapan.lengthM, c.sections.reduce((a, s) => a + s.lengthM, 0), 0.2), 'shibapan total equals section sum')
ok(Math.abs(c.lengthM - 9500) / 9500 < 0.12, 'length vs official within 12% (honest bound)')
ok(c.lengthDeltaPct > 0 && c.lengthVariants.daimiaoToYuhuangdingWithoutBranchM < c.lengthM, 'length reconciliation fields')
ok(c.elevation && Math.abs(c.elevation.totalAscentM - c.elevation.totalDescentM - 1380) < 0.2, 'ascent - descent = 1380m (154→1534)')
ok(c.elevation.totalDescentM < 4, 'no fabricated downhills: total descent < 4m')
ok(c.legs.length === 25 && c.legs.every((l, i) => l.from === stops[i].id && l.to === stops[i + 1].id && l.fromIndex === c.stops[i].index && l.toIndex === c.stops[i + 1].index), 'legs chain stops')
ok(c.legs.every((l) => near(l.lengthM, l.toDistM - l.fromDistM, 0.11)), 'leg lengths equal dist spans')
for (const [x, z] of c.pointsXZ) {
  if (x < tc.localBbox.xMin || x > tc.localBbox.xMax || z < tc.localBbox.zMin || z > tc.localBbox.zMax) { ok(false, 'centerline point outside terrain bbox'); break }
}
ok(true, 'centerline stays within terrain bbox')

// ---- terrain corners ----
ok(tc.cornersXZ && ['nw', 'ne', 'sw', 'se'].every((k) => Array.isArray(tc.cornersXZ[k]) && tc.cornersXZ[k].length === 2), 'four corner pairs')
{
  const [E, N] = utmForward(world.origin.lat, world.origin.lon)
  ok(near(E, world.origin.easting, 0.01) && near(N, world.origin.northing, 0.01), 'world origin UTM reproducible')
}
for (const k of ['nw', 'ne', 'sw', 'se']) {
  const cc = tc.corners[k]
  const [E, N] = utmForward(cc.lat, cc.lon)
  ok(near(E - world.origin.easting, cc.x, 0.01) && near(-(N - world.origin.northing), cc.z, 0.01), 'corner local projection ' + k)
}
ok(tc.localBbox.xMin < tc.localBbox.xMax && tc.localBbox.zMin < tc.localBbox.zMax, 'localBbox valid')
ok(tc.bilinear.exact.step3 && tc.bilinear.approxLocal.measuredError.worstErrorM > 0, 'bilinear notes + measured approx error')
ok(tc.bilinear.approxLocal.measuredError.worstErrorM < 100, 'linear approximation error bounded')
ok(tc.terrain.width === 512 && tc.terrain.height === 512 && tc.terrain.bbox.latMin === world.terrain.bbox.latMin, 'terrain metadata matches world')

// ---- cableways ----
ok(cw.cableways.length === 3 && cw.cableways.map((x) => x.id).join(',') === 'cable-zhongtianmen,cable-taohuayuan,cable-houshiwu', 'three cableways')
for (const w of cw.cableways) {
  ok(w.lines.length >= 1 && w.lines.every((l) => l.points.length === l.pointsXZ.length && l.points.every((p) => p.length === 3 && p.every(finite))), w.id + ' line geometry')
  const len = w.lines.reduce((a, l) => a + l.lengthM, 0) / w.lines.length
  ok(near(len, w.lengthM, 0.11), w.id + ' lengthM = mean line length')
  ok(w.stations.length === 2 && w.stations[0].role === 'lower' && w.stations[1].role === 'upper', w.id + ' stations')
  ok(w.stations.some((s) => s.osmStationFeaturesNearby.length >= 1), w.id + ' at least one station matched to OSM feature')
  ok(Math.hypot(w.stations[0].endpoint[0] - w.stations[1].endpoint[0], w.stations[0].endpoint[1] - w.stations[1].endpoint[1]) > 100, w.id + ' lower/upper endpoints distinct')
  ok(w.officialLengthM > 0 && Math.abs(w.lengthDeltaPct) < 15, w.id + ' official comparison sanity')
}

// ---- world seed fields remain ----
for (const k of ['schemaVersion', 'units', 'crs', 'origin', 'axes', 'bbox', 'terrain', 'elevationControlPoints', 'sources', 'notes']) ok(k in world, 'world field ' + k)
ok(world.origin.lat === 36.194667 && world.origin.lon === 117.124528 && world.origin.easting === 511195.767 && world.origin.northing === 4005547.405, 'world origin unchanged')
ok(world.terrain.width === 512 && world.terrain.height === 512 && world.terrain.minElevation === 118 && world.terrain.maxElevation === 1521, 'world terrain seed values unchanged')
ok(world.elevationControlPoints.length === 8 && world.elevationControlPoints[0].elevM === 154 && world.elevationControlPoints[6].elevM === 1532.7, 'world control points unchanged')
ok(!!world.terrain.localMapping && !!world.terrain.localMapping.cornersXZ && !!world.geo, 'world localMapping/geo appended')
ok(world.geo.centerline === 'data/v2/geo/hongmen-centerline.json' && world.geo.terrainCorners === 'data/v2/geo/terrain-corners.json', 'world geo links')

console.log('PASS', pass, 'FAIL', fail)
process.exit(fail ? 1 : 0)

