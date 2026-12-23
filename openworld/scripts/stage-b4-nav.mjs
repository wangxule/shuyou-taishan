/**
 * B4 nav-all-routes stage: build world.v2.b4.json from the CURRENT canonical
 * world.v2.json WITHOUT touching the canonical snapshot / B1 evidence chain.
 *
 *  - canonical world.v2.json is projected to its nav-free form with
 *    navSourceProjection() (S10 pre-B4 world: contentHash 14fc8245e0574982), then
 *    all three routes get navigation layers:
 *      full 66 cells / 39,126 nodes / 117,371 edges / 65 portals
 *      street 3 cells / 738 nodes / 2,207 edges / 2 portals
 *      stairs 11 cells / 9,801 nodes / 29,396 edges / 10 portals
 *    = 80 cells / 49,665 nodes / 148,974 edges / 77 portals (539 portal edges)
 *  - full's 66 blocks + manifest are byte-identical to the B4 S11 artifacts; only
 *    the new street/stairs nav graphs change nav bytes.
 *  - every route's streaming.requiredLayers becomes ['collision','navigation'] and
 *    legacyRequired is removed (navigation gate on all 80 cells).
 *  - writes world-src/route-stations.b4.json (same 26 stations, snapshot bound to
 *    the staged contentHash) so validate-world can bind the staged snapshot.
 *  - runs validate-world on the staged world and writes
 *    evidence/b4-world-validation.json + evidence/b4-nav-stage.json.
 *
 * Canonical world.v2.json / world-src/route-stations.json / test-results/* are
 * NOT modified by this script. Cutover (promote world.v2.b4.json -> canonical)
 * additionally requires the B1 evidence re-freeze (ledger hashes + probes); see
 * docs/gates/B4.md.
 *
 * Usage: node scripts/stage-b4-nav.mjs
 */
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { attachNavigationToWorld } from './b4-nav-layer.mjs'
import { navSourceProjection } from './build-nav-graph.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dataDir = join(root, 'public', 'data')
const canonicalPath = join(dataDir, 'world.v2.json')
const stagedPath = join(dataDir, 'world.v2.b4.json')
const stationsPath = join(root, 'world-src', 'route-stations.json')
const stagedStationsPath = join(root, 'world-src', 'route-stations.b4.json')
const evidencePath = join(root, 'evidence', 'b4-nav-stage.json')
const validationPath = join(root, 'evidence', 'b4-world-validation.json')

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const sha16 = (buf) => sha256(buf).slice(0, 16)

const canonicalBuf = await readFile(canonicalPath)
const canonical = JSON.parse(canonicalBuf.toString('utf8'))
const canonicalSha = sha256(canonicalBuf)
if (canonical.contentHash !== sha16(Buffer.from(JSON.stringify(canonical.routes)))) throw new Error('canonical contentHash does not match its routes')

// Nav-free projection of the current canonical -> the input to attachNavigationToWorld.
const projection = navSourceProjection(canonical)
const preNav = JSON.parse(projection.text)
if (preNav.contentHash !== sha16(Buffer.from(JSON.stringify(preNav.routes)))) throw new Error('pre-nav projection contentHash mismatch')

const staged = structuredClone(preNav)
const attach = await attachNavigationToWorld(staged, {
  dataDir,
  navOutDir: join(dataDir, 'generated', 'nav'),
  worldPath: canonicalPath,
  requireNavigation: true,
  writeFiles: true,
})
const stagedText = JSON.stringify(staged, null, 2) + '\n'
const stagedBuf = Buffer.from(stagedText, 'utf8')
await writeFile(stagedPath, stagedBuf)
const stagedSha = sha256(stagedBuf)

// route-stations copy bound to the staged world (26 station records unchanged)
const stations = JSON.parse(await readFile(stationsPath, 'utf8'))
const stagedStations = structuredClone(stations)
stagedStations.snapshot = {
  ...stagedStations.snapshot,
  worldV2: {
    path: 'openworld/public/data/world.v2.b4.json',
    sha256: stagedSha,
    contentHash: staged.contentHash,
    generatedAt: staged.generatedAt,
  },
}
stagedStations.note = 'B4 nav-all-routes stage: snapshot.worldV2 points at the staged world.v2.b4.json (full 66 + street 3 + stairs 11 navigation layers; navigation gate on all 3 routes). The 26 station records are unchanged from route-stations.json; canonical world.v2.json is untouched.'
await writeFile(stagedStationsPath, JSON.stringify(stagedStations, null, 2) + '\n')

// validate the staged snapshot with the real validator (fresh report in evidence/)
let validation = null
try {
  execFileSync(process.execPath, ['scripts/validate-world.mjs', '--world', stagedPath, '--stations', stagedStationsPath, '--report', validationPath], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' })
  validation = JSON.parse(await readFile(validationPath, 'utf8'))
} catch (error) {
  const stderr = error?.stderr ? String(error.stderr) : ''
  console.error('staged world validation FAILED')
  console.error(stderr.slice(0, 4000))
  throw error
}
if (validation.contentHash !== staged.contentHash) throw new Error('validation report contentHash != staged contentHash')
if (validation.errors.length) throw new Error('staged world validation has errors: ' + validation.errors.length)

// verify every route's nav manifest sha matches the world record
for (const route of staged.routes) {
  const navRecord = route.navigation
  const navManifestBuf = await readFile(join(dataDir, navRecord.manifest.url))
  const navManifestSha = sha256(navManifestBuf)
  if (navManifestSha.slice(0, 16) !== navRecord.manifest.sha256) throw new Error(route.id + ': nav manifest sha mismatch')
  if (navManifestBuf.length !== navRecord.manifest.bytes) throw new Error(route.id + ': nav manifest byte mismatch')
}

const canonicalIsAllRoutes = canonical.contentHash === staged.contentHash
const canonicalNavRoutes = canonical.routes.filter((r) => r.navigation || r.cells.some((c) => c.layers?.navigation)).map((r) => r.id)

const evidence = {
  schemaVersion: 'b4-nav-stage-2',
  generatedAt: new Date().toISOString(),
  stage: 'B4 navigation layers staged for ALL routes (full 66 + street 3 + stairs 11 = 80 cells)',
  canonical: {
    path: 'public/data/world.v2.json',
    contentHash: canonical.contentHash,
    sha256: canonicalSha,
    bytes: canonicalBuf.length,
    generatedAt: canonical.generatedAt,
    navigationRoutes: canonicalNavRoutes,
    navigationLayers: canonical.routes.reduce((sum, r) => sum + r.cells.filter((c) => c.layers?.navigation).length, 0),
    requiredLayersByRoute: Object.fromEntries(canonical.routes.map((r) => [r.id, r.streaming.requiredLayers])),
    equalsStaged: canonicalIsAllRoutes,
  },
  preNavProjection: {
    sourceProjection: 'nav-source-v1',
    contentHash: projection.contentHash,
    sha256: projection.sha256,
    bytes: projection.bytes,
    strippedNavLayers: projection.strippedNavLayers,
    strippedRouteMetadata: projection.strippedRouteMetadata,
    note: 'nav-free projection of canonical (all routes). Stable across attach/detach of all navigation layers.',
  },
  staged: {
    path: 'public/data/world.v2.b4.json',
    contentHash: staged.contentHash,
    sha256: stagedSha,
    bytes: stagedBuf.length,
    generatedAt: staged.generatedAt,
    navigationLayers: staged.routes.reduce((sum, r) => sum + r.cells.filter((c) => c.layers?.navigation).length, 0),
    requiredLayersByRoute: Object.fromEntries(staged.routes.map((r) => [r.id, r.streaming.requiredLayers])),
    legacyRequiredByRoute: Object.fromEntries(staged.routes.map((r) => [r.id, r.streaming.legacyRequired ?? null])),
  },
  navigation: {
    format: attach.format,
    graphFormat: attach.graphFormat,
    routeIds: attach.routeIds,
    cells: attach.cells,
    nodes: attach.nodes,
    edges: attach.edges,
    portals: attach.portals,
    portalEdges: attach.portalEdges,
    navBytes: attach.navBytes,
    routes: attach.routes,
    manifests: attach.manifests,
    sourceProjection: attach.navSourceProjection,
    sourceProjectionSha256: projection.sha256,
  },
  stationSnapshot: { path: 'world-src/route-stations.b4.json', contentHash: staged.contentHash, stations: stagedStations.stations.length },
  validation: {
    report: 'evidence/b4-world-validation.json',
    contentHash: validation.contentHash,
    errors: validation.errors.length,
    warnings: validation.warnings.length,
    warningsSample: validation.warnings.slice(0, 3),
    navigation: validation.navigation ?? null,
  },
  cutover: {
    canonicalUntouched: !canonicalIsAllRoutes,
    canonicalAlreadyAllRoutes: canonicalIsAllRoutes,
    requires: [
      'promote world.v2.b4.json -> world.v2.json (+ world.v2.b3.json mirror / route-stations binding)',
      'B1 evidence re-freeze: ledger hashes, validation report, probes, stations, visual audit, gate report',
      're-run B1 probes / walk extras / B3 e2e / check:e2e; update worldDatabase canonical contentHash test',
    ],
  },
}
await mkdir(dirname(evidencePath), { recursive: true })
await writeFile(evidencePath, JSON.stringify(evidence, null, 2) + '\n')

console.log('B4 nav-all-routes stage written')
console.log('  canonical', canonical.contentHash, canonicalSha.slice(0, 16), canonicalBuf.length, 'B', canonicalIsAllRoutes ? '(already all-route staged)' : '(untouched)')
console.log('  staged   ', staged.contentHash, stagedSha.slice(0, 16), stagedBuf.length, 'B -> public/data/world.v2.b4.json')
console.log('  nav      ', attach.cells, 'blocks', attach.nodes, 'nodes', attach.edges, 'edges', attach.portals, 'portals;', attach.navBytes, 'bytes')
for (const r of attach.routes) console.log('    ', r.routeId, r.cells, 'cells', r.nodes, 'nodes', r.edges, 'edges', r.portals, 'portals; manifest', r.manifest.sha256, r.manifest.bytes, 'B')
console.log('  requiredLayers', JSON.stringify(attach.requiredLayers), 'legacyRequired', JSON.stringify(staged.routes.map((r) => r.streaming.legacyRequired ?? null)))
console.log('  validation', validation.errors.length, 'errors /', validation.warnings.length, 'warnings')
