// Build the 1:1 world origin + 26 landmark placements from the existing verified stops.
// UTM zone 50N (EPSG:32650) forward formula; WGS84. World: x=east(m), y=elevation(m), z=south(m).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const stops = JSON.parse(readFileSync(join(root, 'data/stops.json'), 'utf8'))
const terrain = JSON.parse(readFileSync(join(root, 'data/terrain.json'), 'utf8'))
const D = Math.PI / 180
const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F), K0 = 0.9996, LON0 = 117 * D
function utm(lat, lon) {
  const phi = lat * D, lam = lon * D
  const N = A / Math.sqrt(1 - E2 * Math.sin(phi) ** 2)
  const T = Math.tan(phi) ** 2, C = E2 / (1 - E2) * Math.cos(phi) ** 2
  const Aa = (lam - LON0) * Math.cos(phi)
  const e4 = E2 * E2, e6 = e4 * E2
  const M = A * ((1 - E2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * phi - (3 * E2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * Math.sin(2 * phi) + (15 * e4 / 256 + 45 * e6 / 1024) * Math.sin(4 * phi) - (35 * e6 / 3072) * Math.sin(6 * phi))
  const x = K0 * N * (Aa + (1 - T + C) * Aa ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * E2) * Aa ** 5 / 120)
  const y = K0 * (M + N * Math.tan(phi) * (Aa * Aa / 2 + (5 - T + 9 * C + 4 * C * C) * Aa ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * E2) * Aa ** 6 / 720))
  return [x + 500000, y]
}
const origin = stops.find((s) => s.id === 'daimiao')
const [E0, N0] = utm(origin.lat, origin.lon)
const world = {
  schemaVersion: '2.0-seed',
  units: 'm',
  crs: { geographic: 'EPSG:4326', projected: 'EPSG:32650', zone: '50N', datum: 'WGS84', vertical: 'metres above sea level (official/gazetteer control points; DEM shape)', horizontalConvention: 'x=east, z=south, y=elevation; y up' },
  origin: { lat: origin.lat, lon: origin.lon, easting: Number(E0.toFixed(3)), northing: Number(N0.toFixed(3)), elevationM: origin.altitude_m, landmarkId: 'daimiao' },
  axes: { x: 'east (m)', y: 'elevation above sea level (m)', z: 'south (m, north = -z)' },
  bbox: terrain.bbox,
  terrain: { source: 'data/terrain/heightmap.bin', width: 512, height: 512, bbox: terrain.bbox, minElevation: terrain.minElevation, maxElevation: terrain.maxElevation, note: '1:1 scale; no vertical exaggeration; control-point correction in progress' },
  elevationControlPoints: [
    { id: 'daimiao', elevM: 154 }, { id: 'hongmengong', elevM: 243 }, { id: 'zhongtianmen', elevM: 843 },
    { id: 'shibapan', elevM: 1228 }, { id: 'shengxianfang', elevM: 1341 }, { id: 'nantianmen', elevM: 1416 },
    { id: 'yuhuangding', elevM: 1532.7 }, { id: 'riguanfeng', elevM: 1534 },
  ],
  sources: ['data/stops.json', 'data/terrain.json', 'data/SOURCES.md'],
  notes: ['Origin at 岱庙; world x=0,z=0. y is elevation in metres. This seed is for v2 M0/M1; route centerline and control correction are separate work packages.'],
}
const landmarks = stops.map((s) => {
  const [E, N] = utm(s.lat, s.lon)
  return { id: s.id, order: s.order, name: s.name, chapter: s.chapter, type: s.type, routeIds: ['hongmen'], lat: s.lat, lon: s.lon, elevationM: s.altitude_m, local: { x: Number((E - E0).toFixed(2)), y: s.altitude_m, z: Number((-(N - N0)).toFixed(2)) }, pilot: ['daimiao', 'hongmengong', 'shibapan'].includes(s.id), modelStatus: ['daimiao', 'hongmengong', 'shibapan'].includes(s.id) ? 'm1-pilot' : 'pending' }
})
mkdirSync(join(root, 'data/v2'), { recursive: true })
writeFileSync(join(root, 'data/v2/world.json'), JSON.stringify(world, null, 2) + '\n')
writeFileSync(join(root, 'data/v2/landmarks.seed.json'), JSON.stringify(landmarks, null, 2) + '\n')
console.log('world seed written; origin', E0.toFixed(1), N0.toFixed(1)); console.log(landmarks.slice(0, 5).map(l => l.id + ' ' + l.local.x + ',' + l.local.z + ' ' + l.local.y).join(' | '))
