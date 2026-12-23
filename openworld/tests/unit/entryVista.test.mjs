/**
 * Panorama entry vista (task-110) unit tests — data integrity of the 岱庙正阳门外 start.
 * Run: node --experimental-strip-types --test tests/unit/entryVista.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ENTRY_VISTA, ENTRY_VISTA_HANDOFF_MS, ENTRY_VISTA_DRIFT_MS,
  entryVistaSpawnPose, entryVistaEnabledFor, entryVistaOwnsCamera,
  bearingDegFromYaw, compassLabelForBearing, entryVistaEstablishingPose,
  buildEntryVistaOverview, entryVistaStationsMatchMapData, ENTRY_VISTA_MILESTONES,
} from '../../src/attractions/entryVista.ts'
import { MAP_STATIONS, MAP_FULL_ROUTE_S_MAX } from '../../src/ui/mapData.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const ROUTE = JSON.parse(readFileSync(resolve(ROOT, 'world-src/route-stations.json'), 'utf8'))
const raw = JSON.parse(readFileSync(resolve(ROOT, 'world-src/panorama/entry-vista.json'), 'utf8'))
const DEG = Math.PI / 180

test('gate = 正阳门中券门, local portal rotated by anchor yaw 7.2° -> world [24.30, 192.37]', () => {
  assert.deepEqual(ENTRY_VISTA.gate.local, [0, 0, 193.9])
  assert.deepEqual(ENTRY_VISTA.gate.world, [24.3, 192.37])
  // world = rot_y(7.2deg) * local
  const a = 7.2 * DEG
  assert.ok(Math.abs(Math.sin(a) * 193.9 - 24.3) < 0.02)
  assert.ok(Math.abs(Math.cos(a) * 193.9 - 192.37) < 0.02)
  // WGS84 via UTM50N inverse around the gazetteer 岱庙 coordinate (36.194583, 117.125111)
  assert.ok(Math.abs(ENTRY_VISTA.gate.wgs84.lat - 36.192932) < 1e-6)
  assert.ok(Math.abs(ENTRY_VISTA.gate.wgs84.lon - 117.124796) < 1e-6)
  const dLat = (ENTRY_VISTA.gate.wgs84.lat - 36.194583) * 111320
  const dLon = (ENTRY_VISTA.gate.wgs84.lon - 117.125111) * 111320 * Math.cos(36.19 * DEG)
  assert.ok(Math.hypot(dLat, dLon) < 300, 'gate should sit inside / adjacent to the 岱庙 gazetteer coordinate')
})

test('spawn is south of 正阳门, on the 岱庙 axis, facing north at the gate; 48 m from the gate centre', () => {
  const sp = ENTRY_VISTA.spawn
  const gate = ENTRY_VISTA.gate.world
  assert.ok(sp.z > gate[1] + 30, 'spawn must be south of the gate')
  // 岱庙 axis: world x = z * tan(7.2deg)
  assert.ok(Math.abs(sp.x - sp.z * Math.tan(7.2 * DEG)) < 0.05, 'spawn on the temple axis')
  assert.ok(sp.z < 335.68 && sp.z > 240 - 0.01, 'spawn inside the south forecourt slab, south of 遥参亭')
  const d = Math.hypot(gate[0] - sp.x, gate[1] - sp.z)
  assert.ok(Math.abs(d - ENTRY_VISTA.distances.spawnToGateCentreM) < 0.15)
  assert.ok(d >= 35 && d <= 60, 'a sensible distance from the gate opening: got ' + d.toFixed(1))
  assert.ok(Math.abs(ENTRY_VISTA.distances.spawnToGateSouthFaceM - (sp.z - 205.3)) < 0.05)
  // facing north: app convention bearing = 180 - yawDeg (0 = north)
  const bearing = bearingDegFromYaw(sp.yawRad)
  assert.ok(Math.abs(bearing - sp.bearingDeg) < 0.01)
  assert.ok(bearing > 345 || bearing < 15, 'bearing should point north (±15°): ' + bearing)
  assert.ok(Math.abs(Math.atan2(gate[0] - sp.x, gate[1] - sp.z) - sp.yawRad) < 1e-6, 'yaw points at the gate')
  assert.equal(compassLabelForBearing(bearing), '北')
  // the old in-courtyard s=0 point (26.56, -4.30) is far behind: this is a real relocation
  assert.ok(Math.hypot(sp.x - 26.56, sp.z - -4.3) > 200)
})

test('entry vista is the default only for the full route; ?vista=0 restores the old spawn', () => {
  assert.equal(entryVistaEnabledFor('full', ''), true)
  assert.equal(entryVistaEnabledFor('full', '?zone=full&mainline=1'), true)
  assert.equal(entryVistaEnabledFor('full', '?zone=full&vista=0'), false)
  assert.equal(entryVistaEnabledFor('full', '?vista=off'), false)
  assert.equal(entryVistaEnabledFor('street', ''), false)
  assert.equal(entryVistaEnabledFor('stairs', ''), false)
  assert.equal(entryVistaEnabledFor('full', '?vista=1'), true)
})

test('camera ownership phases: establishing/handoff/overview own the camera; off does not', () => {
  assert.equal(entryVistaOwnsCamera('off'), false)
  assert.equal(entryVistaOwnsCamera('establishing'), true)
  assert.equal(entryVistaOwnsCamera('handoff'), true)
  assert.equal(entryVistaOwnsCamera('overview'), true)
  assert.ok(ENTRY_VISTA_HANDOFF_MS > 0)
  assert.ok(ENTRY_VISTA_DRIFT_MS > ENTRY_VISTA_HANDOFF_MS)
  const pose = entryVistaEstablishingPose()
  assert.deepEqual(pose.position, ENTRY_VISTA.shots.establishing.position)
  assert.deepEqual(pose.lookAt, ENTRY_VISTA.shots.establishing.lookAt)
  assert.ok(Math.abs(pose.fovRad - 45 * DEG) < 1e-9)
})

test('establishing shot is an aerial south-side view: above the temple, looking north across it', () => {
  const e = ENTRY_VISTA.shots.establishing
  assert.ok(e.position[1] > 200, 'aerial height above the 154 m courtyard')
  assert.ok(e.position[2] > 335.68, 'camera south of the temple wall')
  assert.ok(e.lookAt[2] < e.position[2], 'looking north')
  assert.ok(e.lookAt[1] < e.position[1], 'looking slightly down at the temple')
  assert.ok(e.fovDeg >= 42 && e.fovDeg <= 55, 'wide enough to include the 泰山 skyline')
})

test('route line: 496 samples from s=0 (岱庙) to sMax (日观峰), altitude 154 -> 1534 m', () => {
  const pts = ENTRY_VISTA.routeLine.points
  assert.equal(pts.length, 496)
  assert.equal(ENTRY_VISTA.routeLine.stepM, 20)
  assert.deepEqual(pts[0], [26.56, 154, -4.3])
  const last = pts[pts.length - 1]
  assert.ok(Math.abs(last[0] - -1697.66) < 0.05 && Math.abs(last[1] - 1534) < 0.05 && Math.abs(last[2] - -6826.87) < 0.05)
  assert.ok(Math.abs(last[0] - ROUTE.stations[25].x) < 0.05)
  assert.ok(Math.abs(last[2] - ROUTE.stations[25].z) < 0.05)
  assert.ok(pts.every((p) => p.every((v) => Number.isFinite(v))))
  assert.equal(Math.round(pts[pts.length - 1][1] - pts[0][1]), 1380)
  // the line climbs north: z is monotone-ish decreasing overall (allow local switchbacks)
  assert.ok(pts[pts.length - 1][2] < pts[0][2] - 6000)
  assert.ok(pts[Math.floor(pts.length / 2)][2] < -2000)
  // every sample is within the world route envelope (x in [-2500, 200], z in [-7000, 300])
  for (const [x, y, z] of pts) { assert.ok(x > -2500 && x < 220 && z > -7000 && z < 300 && y >= 150 && y <= 1540) }
  // mapData stores s rounded to 0.1 m (9887.0); the full route sMax is 9887.0186
  assert.equal(ROUTE.stations[25].s, MAP_STATIONS[25].s)
  assert.ok(Math.abs(ROUTE.stations[25].s - MAP_FULL_ROUTE_S_MAX) < 0.05)
})

test('26 stations mirror the canonical mapData projection exactly (same s axis, no re-index)', () => {
  assert.equal(ENTRY_VISTA.stations.length, 26)
  assert.equal(entryVistaStationsMatchMapData(), true)
  assert.deepEqual(ENTRY_VISTA.stations.map((x) => x.id), MAP_STATIONS.map((x) => x.id))
  for (let i = 0; i < 26; i++) {
    assert.ok(Math.abs(ENTRY_VISTA.stations[i].s - MAP_STATIONS[i].s) < 1e-6)
    assert.ok(Math.abs(ENTRY_VISTA.stations[i].s - ROUTE.stations[i].s) < 1e-6)
  }
  // station s is strictly increasing and ends at route sMax
  for (let i = 1; i < 26; i++) assert.ok(ENTRY_VISTA.stations[i].s > ENTRY_VISTA.stations[i - 1].s)
  assert.ok(Math.abs(ENTRY_VISTA.stations[0].s - 0) < 1e-9)
  assert.equal(ENTRY_VISTA.stations[25].s, MAP_STATIONS[25].s)
  assert.ok(Math.abs(ENTRY_VISTA.stations[25].s - MAP_FULL_ROUTE_S_MAX) < 0.05)
})

test('full-route overview: plan + elevation paths + 26 station dots all inside the viewBox', () => {
  const o = buildEntryVistaOverview()
  assert.equal(o.stationCount, 26)
  assert.equal(o.stationDots.length, 26)
  assert.equal(o.routePointCount, 496)
  assert.equal(o.totalM, 9887)
  assert.equal(o.startAltitudeM, 154)
  assert.equal(o.endAltitudeM, 1534)
  assert.equal(o.gainM, 1380)
  assert.ok(o.planPath.startsWith('M') && o.planPath.includes(' L'))
  assert.ok(o.elevationPath.startsWith('M') && o.elevationPath.includes(' L'))
  assert.ok(o.elevationArea.endsWith('Z'))
  for (const d of o.stationDots) {
    for (const v of [d.planX, d.planY, d.elevX, d.elevY]) assert.ok(Number.isFinite(v) && v >= 0 && v <= 420, 'dot in viewbox: ' + v)
  }
  // elevation x is monotonic with s
  for (let i = 1; i < 26; i++) assert.ok(o.stationDots[i].elevX > o.stationDots[i - 1].elevX)
  // all five milestones exist in the station list
  for (const m of ENTRY_VISTA_MILESTONES) assert.ok(ENTRY_VISTA.stations.some((st) => st.id === m.id), m.id)
})

test('source evidence + schema metadata present', () => {
  assert.equal(raw.schemaVersion, 'pano-entry-vista-1')
  assert.ok(raw.sources.some((s) => s.id === 'gazetteer') && raw.sources.some((s) => s.id === 'osm') && raw.sources.some((s) => s.id === 'B1-portals-coverage'))
  assert.ok(raw.notes.join(' ').includes('s 轴'))
  assert.equal(entryVistaSpawnPose().x, ENTRY_VISTA.spawn.x)
  assert.equal(entryVistaSpawnPose().yaw, ENTRY_VISTA.spawn.yawRad)
})
