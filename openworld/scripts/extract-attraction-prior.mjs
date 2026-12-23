/**
 * Snapshot the read-only legacy panorama placement prior into world-src/panorama/.
 *
 * Sources (old site, read-only, NOT read at runtime):
 *   ../public/v2/world/manifest.json        M8-0 world manifest: current manifest anchor,
 *                                           bounds, footprint, lod0/lod1 stats, hero camera
 *   ../public/v2/data/world-placement.json  M8-0 placement manifest: pre-warp anchor prior
 *
 * Output: world-src/panorama/attraction-anchor-prior.json (26 stations, station order).
 * The anchor in legacy manifest.json is the CURRENT world anchor (LOD0 is baked with it).
 * The anchor in world-placement.json is the PRE-WARP prior; it differs for the 3 M9
 * shibapan-warp stations (shibapan, shengxianfang, nantianmen).
 *
 * Usage: node scripts/extract-attraction-prior.mjs
 */
import { createHash } from 'node:crypto'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const legacyRoot = resolve(root, '..')
const manifestPath = join(legacyRoot, 'public', 'v2', 'world', 'manifest.json')
const placementPath = join(legacyRoot, 'public', 'v2', 'data', 'world-placement.json')
const stationsPath = join(root, 'world-src', 'route-stations.json')
const outPath = join(root, 'world-src', 'panorama', 'attraction-anchor-prior.json')

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const round9 = (n) => (typeof n === 'number' ? Math.round(n * 1e9) / 1e9 : n)

const manifestBuf = await readFile(manifestPath)
const placementBuf = await readFile(placementPath)
const manifest = JSON.parse(manifestBuf.toString('utf8'))
const placement = JSON.parse(placementBuf.toString('utf8'))
const stations = JSON.parse(await readFile(stationsPath, 'utf8')).stations

const manifestStops = new Map((manifest.stops ?? []).map((s) => [s.id, s]))
const placementStops = placement.stops && typeof placement.stops === 'object' ? placement.stops : {}
const placementById = new Map(Object.entries(placementStops))

const sameAnchor = (a, b) =>
  a && b && Math.abs(a.x - b.x) <= 1e-9 && Math.abs(a.z - b.z) <= 1e-9 &&
  Math.abs(a.baseElevationM - b.baseElevationM) <= 1e-9 && Math.abs(a.yawDeg - b.yawDeg) <= 1e-9

const rows = []
const warped = []
for (const st of stations) {
  const ms = manifestStops.get(st.id)
  if (!ms) throw new Error('legacy manifest has no stop for station ' + st.id)
  const ps = placementById.get(st.id)
  const a = ms.anchor
  const pa = ms.placementAnchor ?? (ps ? ps.anchor : null)
  if (!a || typeof a.x !== 'number' || typeof a.z !== 'number') throw new Error('legacy manifest anchor missing for ' + st.id)
  const matches = sameAnchor(a, pa)
  if (!matches) warped.push(st.id)
  const bounds = ms.bounds
  const row = {
    stationId: st.id,
    order: st.order,
    anchor: {
      x: round9(a.x), y: round9(a.baseElevationM), z: round9(a.z),
      yawDeg: round9(a.yawDeg), elevationM: round9(a.baseElevationM),
    },
    placementAnchor: pa ? { x: round9(pa.x), z: round9(pa.z), baseElevationM: round9(pa.baseElevationM), yawDeg: round9(pa.yawDeg) } : null,
    anchorMatchesPlacement: matches,
    boundsPrior: bounds && Array.isArray(bounds.min) && Array.isArray(bounds.max)
      ? { min: bounds.min.map(round9), max: bounds.max.map(round9), center: (bounds.center ?? []).map(round9), radiusM: round9(bounds.radiusM) }
      : null,
    footprintM: Array.isArray(ms.footprintM) ? ms.footprintM.map(round9) : null,
    terrainPolicy: ms.terrainPolicy ?? null,
    ownerZone: ms.ownerZone ?? null,
    aliasOf: ms.aliasOf ?? null,
    zoneAnchor: ms.zoneAnchor ?? null,
    legacyLod0: ms.lod0 ? { path: ms.lod0.path, triangles: ms.lod0.triangles, bytes: ms.lod0.bytes } : null,
    legacyLod1: ms.lod1 ? { path: ms.lod1.path, triangles: ms.lod1.triangles, bytes: ms.lod1.bytes } : null,
    legacyViewCount: Array.isArray(ms.camerasWorld) ? ms.camerasWorld.length : 0,
    legacyHero: ms.focus ? { id: ms.focus.id, name: ms.focus.name, position: ms.focus.position, target: ms.focus.target, fov: ms.focus.fov } : null,
  }
  rows.push(row)
}

const out = {
  schemaVersion: 'panorama-anchor-prior-1',
  generatedAt: new Date().toISOString(),
  generatedBy: 'scripts/extract-attraction-prior.mjs',
  title: 'Panorama attraction anchor prior (legacy-site read-only snapshot, 26 stations)',
  note: 'anchor = CURRENT legacy manifest anchor (LOD0 baked with it); placementAnchor = pre-warp M8-0 placement prior. NOT a runtime input: world.v3 attractions copy the anchor fields only. boundsPrior / legacyHero are priors only, not measured bounds/views.',
  sources: {
    legacyManifest: { path: 'public/v2/world/manifest.json', sha256: sha256(manifestBuf), bytes: manifestBuf.length },
    legacyPlacement: { path: 'public/v2/data/world-placement.json', sha256: sha256(placementBuf), bytes: placementBuf.length },
  },
  stationSource: { path: 'world-src/route-stations.json', sha256: sha256(await readFile(stationsPath)), bytes: (await readFile(stationsPath)).length },
  warpedStations: warped,
  stations: rows,
}
await mkdir(dirname(outPath), { recursive: true })
await writeFile(outPath, JSON.stringify(out, null, 2) + '\n')
console.log('wrote world-src/panorama/attraction-anchor-prior.json:', rows.length, 'stations; warped (anchor != placement):', warped.join(', ') || '(none)')
