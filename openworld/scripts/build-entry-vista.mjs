#!/usr/bin/env node
/**
 * PANORAMA entry-vista data builder (task-110).
 *
 * Builds world-src/panorama/entry-vista.json from canonical sources:
 *   - public/data/generated/full-profile.json  (route line sampling + altitude)
 *   - world-src/route-stations.json            (26 stations; cross-checked in unit test)
 *   - world-src/landmarks/daimiao/manifest.json (anchor yaw 7.2 deg, legacy hero camera)
 *   - legacy daimiao layout portal Portal_正阳门 (local 0,0,193.9)
 *   - WGS84 via UTM 50N inverse (scripts/v2/geo-lib.mjs in the parent project).
 *
 * Usage: node scripts/build-entry-vista.mjs [--check]
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PROJ = resolve(ROOT, '..')
const OUT = resolve(ROOT, 'world-src/panorama/entry-vista.json')
const GEO_LIB = resolve(PROJ, 'scripts/v2/geo-lib.mjs')
const CHECK = process.argv.includes('--check')

const { utmInverse } = await import('file:///' + GEO_LIB.replace(/\\/g, '/'))

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const profile = readJson(resolve(ROOT, 'public/data/generated/full-profile.json'))
const stationsDoc = readJson(resolve(ROOT, 'world-src/route-stations.json'))
const daimiao = readJson(resolve(ROOT, 'world-src/landmarks/daimiao/manifest.json'))

// UTM 50N origin == the vendored terrain-corners origin == the world xz origin (data/v2/geo/terrain-corners.json).
const ORIGIN = { easting: 511195.767, northing: 4005547.405, lat: 36.194667, lon: 117.124528 }
const toWgs = (x, z) => {
  const [lat, lon] = utmInverse(ORIGIN.easting + x, ORIGIN.northing - z)
  return [+lat.toFixed(6), +lon.toFixed(6)]
}

// daimiao anchor transform: world = rot_y(yawDeg=7.2) * local (x east, z south); anchor (0,154,0).
// kept in sync with world-src/landmarks/daimiao/manifest.json anchor.yawDeg.
const YAW_DEG = daimiao.anchor?.yawDeg ?? 7.2
const YA = YAW_DEG * Math.PI / 180
const localToWorld = (lx, lz) => [lx * Math.cos(YA) + lz * Math.sin(YA), -lx * Math.sin(YA) + lz * Math.cos(YA)]

// Portal_正阳门 (岱庙正阳门中券门) local position from the legacy daimiao layout (B1-portals-coverage.md):
//   [0, 0, 193.9] local -> [24.30, 192.37] world. This is the point we measure the entry vista against.
const GATE_LOCAL = [0, 0, 193.9]
const [gateXraw, gateZraw] = localToWorld(GATE_LOCAL[0], GATE_LOCAL[2])
const gateX = +gateXraw.toFixed(2)
const gateZ = +gateZraw.toFixed(2)

// Entry spawn: on the 岱庙 axis just south of 岱庙坊 (the stone archway in front of 正阳门),
// roughly 13.4 m south of the 坊 and ~35 m south of the 城台 south face.
// world z = 240.0 -> local z = 240 / cos(7.2deg) -> world x = local z * sin(7.2deg) = 30.31.
const SPAWN_Z = 240.0
const SPAWN_X = +( (SPAWN_Z / Math.cos(YA)) * Math.sin(YA) ).toFixed(2)
const SPAWN_Y = 153.99 // courtyard ground slab top 153.97 + capsule settle (measured: feet settle at 153.987)
const dx = gateX - SPAWN_X
const dz = gateZ - SPAWN_Z
const yawRad = Math.atan2(dx, dz) // forward = (sin yaw, 0, cos yaw); PI = north
const yawDeg = +(((yawRad * 180 / Math.PI) % 360 + 360) % 360).toFixed(2)
const bearingDeg = +((180 - yawDeg + 360) % 360).toFixed(2) // 0 = north (app HUD convention)
const gateDistanceM = +Math.hypot(dx, dz).toFixed(1)

// 城台 south face: from the world-baked Structure_正阳门_五凤楼 bbox (max z 205.3) -> distance straight north.
const gateSouthFaceZ = 205.3
const gateFaceDistanceM = +(SPAWN_Z - gateSouthFaceZ).toFixed(1)

// Route line sampling for the 3D "泰山御道" golden line + the 2D elevation overview.
const sArr = profile.arrays.s, xArr = profile.arrays.x, yArr = profile.arrays.y, zArr = profile.arrays.z
const sMax = +profile.lengthM || sArr[sArr.length - 1]
const STEP_M = 20
const points = []
for (let s = 0; s < sMax - 1e-6; s += STEP_M) {
  // binary search: first row with s >= target
  let lo = 0, hi = sArr.length - 1
  while (lo < hi) { const mid = (lo + hi) >> 1; if (sArr[mid] < s) lo = mid + 1; else hi = mid }
  const i = lo
  const j = Math.max(0, i - 1)
  const span = sArr[i] - sArr[j] || 1
  const t = Math.min(1, Math.max(0, (s - sArr[j]) / span))
  const lerp = (a) => +(a[j] + (a[i] - a[j]) * t).toFixed(2)
  points.push([lerp(xArr), lerp(yArr), lerp(zArr)])
}
// always append the summit end point (日观峰 / riguanfeng = sMax)
points.push([+xArr[sArr.length - 1].toFixed(2), +yArr[sArr.length - 1].toFixed(2), +zArr[sArr.length - 1].toFixed(2)])

// legacy hero camera from the daimiao manifest (widened fov for the establishing shot).
const hero = (daimiao.legacyViews || []).find((v) => v.id === 'hero')
if (!hero) throw new Error('daimiao legacyViews hero camera missing')

const stationList = (stationsDoc.stations || []).map((st) => ({
  // task-112: mapData.ts consumes the nominal station arc s (== world.v3 attraction.s).
  id: st.id, order: st.order, name: st.name, s: +(st.s ?? 0), altitudeM: st.altitudeM ?? st.altitude_m ?? null,
}))

const out = {
  schemaVersion: 'pano-entry-vista-1',
  generatedAt: new Date().toISOString(),
  generatedBy: 'scripts/build-entry-vista.mjs',
  id: 'daimiao-zhengyangmen-south-vista',
  stationId: 'daimiao',
  name: '岱庙正阳门外 · 望岳入场',
  subtitle: '岱庙坊前 · 距正阳门中券门 ' + gateDistanceM + ' m · 北望岱庙与泰山御道',
  gate: {
    id: 'Portal_正阳门',
    name: '正阳门中券门',
    local: GATE_LOCAL,
    world: [gateX, gateZ],
    wgs84: { lat: toWgs(gateX, gateZ)[0], lon: toWgs(gateX, gateZ)[1] },
    southFaceWorldZ: gateSouthFaceZ,
    source: 'B1-portals-coverage.md §6: Portal_正阳门 local [0,0,193.9]; daimiao anchor yaw 7.2deg -> world [24.30,192.37]; WGS84 via UTM50N inverse (origin 511195.767E / 4005547.405N).',
  },
  spawn: {
    x: SPAWN_X, y: SPAWN_Y, z: SPAWN_Z,
    yawRad: +yawRad.toFixed(6), yawDeg, pitchRad: 0.05,
    bearingDeg,
    wgs84: (() => { const [lat, lon] = toWgs(SPAWN_X, SPAWN_Z); return { lat, lon } })(),
    description: '岱庙坊南侧中轴 · 正阳门外（城台前）— 朝北偏西 7.2° 正对正阳门',
  },
  distances: {
    spawnToGateCentreM: gateDistanceM,
    spawnToGateSouthFaceM: gateFaceDistanceM,
    spawnToDaimiaoFangM: +(SPAWN_Z - 229.72).toFixed(1),
    spawnToStationS0M: +Math.hypot(SPAWN_X - 26.56, SPAWN_Z - -4.3).toFixed(1),
    note: 'Distance is horizontal XZ distance. 正阳门中券门 centre is at world (' + gateX + ',' + gateZ + '); 城台 south face at world z=205.3 (Structure_正阳门_五凤楼 bbox).',
  },
  shots: {
    establishing: {
      id: 'daimiao-south-aerial-vista',
      name: '岱庙全景 + 泰山御道（南望北）',
      position: hero.position,
      lookAt: hero.lookAt,
      fovDeg: 45,
      source: 'derived from world-src/landmarks/daimiao/manifest.json legacyViews[hero] (position/lookAt unchanged); fov 21.7 -> 45 deg to include the 泰山 skyline + the full route.',
      note: '第一帧 establishing shot：整座岱庙城垣中轴 + 泰山 + 金色御道线（全程 0 -> ' + Math.round(sMax) + ' m）',
    },
    ground: {
      id: 'daimiao-gate-vista',
      name: '岱庙坊前 · 正阳门入场',
      position: [+(SPAWN_X).toFixed(2), +(SPAWN_Y + 1.62).toFixed(2), SPAWN_Z],
      lookAt: [+(SPAWN_X + Math.sin(yawRad) * 60).toFixed(2), +(SPAWN_Y + 1.62 + Math.tan(0.05) * 60).toFixed(2), +(SPAWN_Z + Math.cos(yawRad) * 60).toFixed(2)],
      fovDeg: null,
      source: 'spawn (feet) + eye height 1.62 m; yaw/pitch from spawn',
    },
  },
  routeLine: {
    stepM: STEP_M,
    points, // [[x,y,z], ...] sampled from full-profile, s=0..sMax (about ' + points.length + ' points)
    liftM: 3.0,
    unit: 'world metres (x east, y altitude, z south)',
    note: 'Sample every ' + STEP_M + ' m from public/data/generated/full-profile.json (canonical full guide); includes s=0 (岱庙) and sMax (日观峰).',
  },
  stations: stationList,
  sources: [
    { id: 'B1-portals-coverage', claim: 'Portal_正阳门 local [0,0,193.9]; nearby portals 岱庙坊 228 / 遥参亭 312; all in local metres', path: 'docs/plans/B1-portals-coverage.md' },
    { id: 'gazetteer', claim: '岱庙 117°07′30.4″E, 36°11′40.5″N; 正阳门居岱庙南墙正中', url: 'https://shandong-chorography.org/database/b9/section/13/article/351/' },
    { id: 'osm', claim: 'OSM 岱庙 place_of_worship centre 36.1941825,117.1251051; 岱庙景区南门 36.1923642,117.1254753; 厚载门 36.1958673,117.1249348', url: 'https://www.openstreetmap.org/way/300632066' },
    { id: 'anchor', claim: 'daimiao anchor yaw 7.2deg at world origin; UTM50N origin 511195.767/4005547.405 = 36.194667,117.124528', path: 'world-src/landmarks/daimiao/manifest.json' },
  ],
  notes: [
    '不改任何历史站点 s 轴：spawn 在 guide 之外（guide s=0 在岱庙院内 26.56,-4.30）；lastS 由 guide.nearest(spawn) 得 0。',
    'The gate opening (正阳门) is the P2-B carved opening (local x -14..6, z 184..205). Walk from spawn: straight north through 岱庙坊 -> 正阳门 -> courtyard -> s=0.',
    '遥参亭 (south of 岱庙坊) 南山门在 collision 里是关闭的，因此 vista 放在 岱庙坊南侧（不是遥参亭更南），保证能一步一步走进正阳门。',
  ],
}

const text = JSON.stringify(out, null, 2) + '\n'
if (CHECK) {
  const cur = existsSync(OUT) ? readFileSync(OUT, 'utf8') : ''
  if (cur !== text) { console.error('entry-vista.json is stale (run node scripts/build-entry-vista.mjs)'); process.exit(1) }
  console.log('entry-vista.json is up to date (' + points.length + ' route points)')
} else {
  writeFileSync(OUT, text)
  console.log('wrote', OUT, '| gate', gateX, gateZ, '| spawn', SPAWN_X, SPAWN_Y, SPAWN_Z, '| yawDeg', yawDeg, '| bearing', bearingDeg, '| gateDist', gateDistanceM, '| route points', points.length)
}
