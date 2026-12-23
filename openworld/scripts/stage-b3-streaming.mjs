/**
 * B3 M4 canonical cutover: world.v2.json now carries the route.streaming contract.
 *
 * The former staged manifest (world.v2.b3.json, contentHash 14fc8245e0574982) was promoted to
 * canonical: public/data/world.v2.json is byte-identical to it. This script no longer injects
 * fields into a copy; it validates that canonical owns the B3 streaming contract, then mirrors
 * canonical to world.v2.b3.json (byte-identical alias, kept for old references) and rebuilds
 * world-src/route-stations.b3.json with its snapshot.worldV2 pointing at the alias.
 *
 * B4 cutover (S11): canonical additionally carries the B4 navigation layer / gate for the full
 * route. B4 all-routes (S12): full + street + stairs all carry navigation layers and
 * requiredLayers = ['collision','navigation'] with legacyRequired removed; there are no
 * legacy gate warnings left.
 *
 * Usage: node scripts/stage-b3-streaming.mjs
 */
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const canonicalPath = join(root, 'public', 'data', 'world.v2.json')
const aliasPath = join(root, 'public', 'data', 'world.v2.b3.json')
const stationsPath = join(root, 'world-src', 'route-stations.json')
const aliasStationsPath = join(root, 'world-src', 'route-stations.b3.json')
const evidencePath = join(root, 'evidence', 'b3-streaming-stage.json')
const sha16 = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 16)
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')

const canonicalBuf = await readFile(canonicalPath)
const canonical = JSON.parse(canonicalBuf.toString('utf8'))
if (canonical.contentHash !== sha16(JSON.stringify(canonical.routes))) throw new Error('canonical world.v2 contentHash does not match its routes')
for (const route of canonical.routes) {
  const s = route.streaming ?? {}
  if (!Array.isArray(s.requiredLayers) || s.requiredLayers.length === 0) throw new Error('canonical route ' + route.id + ' lacks route.streaming.requiredLayers; M4 cutover not applied')
  // B4 all-routes: every route (full/street/stairs) is on the navigation gate
  // (requiredLayers includes navigation, legacyRequired removed) when it carries route.navigation.
  const b4NavGate = !!route.navigation && s.requiredLayers.includes('navigation') && !('legacyRequired' in s)
  if (s.legacyRequired !== true && !b4NavGate) throw new Error('canonical route ' + route.id + ' is missing legacyRequired=true (and is not the B4 navigation gate)')
  if (s.maxConcurrent !== 2) throw new Error('canonical route ' + route.id + ' maxConcurrent != 2')
  if (s.keepBehindM !== s.unloadBehindM) throw new Error('canonical route ' + route.id + ' keepBehindM != unloadBehindM')
}

// Byte-identical alias: world.v2.b3.json is no longer a separate staged data variant.
await copyFile(canonicalPath, aliasPath)
const aliasBuf = await readFile(aliasPath)
if (!aliasBuf.equals(canonicalBuf)) throw new Error('b3 alias is not byte-identical to canonical')

const stations = JSON.parse(await readFile(stationsPath, 'utf8'))
const aliasStations = structuredClone(stations)
aliasStations.snapshot = {
  ...aliasStations.snapshot,
  worldV2: {
    path: 'openworld/public/data/world.v2.b3.json',
    sha256: sha256(aliasBuf),
    contentHash: canonical.contentHash,
    generatedAt: canonical.generatedAt,
  },
}
aliasStations.note = 'B3 M4 alias: world.v2.b3.json is a byte-identical mirror of canonical world.v2.json; only snapshot.worldV2.path points at the alias. The 26 station records are unchanged from route-stations.json.'
await writeFile(aliasStationsPath, JSON.stringify(aliasStations, null, 2) + '\n')

const summary = {
  generatedAt: new Date().toISOString(),
  stage: 'B3 M4 canonical streaming cutover',
  canonical: { path: 'public/data/world.v2.json', contentHash: canonical.contentHash, sha256: sha256(canonicalBuf), bytes: canonicalBuf.length, generatedAt: canonical.generatedAt },
  alias: { path: 'public/data/world.v2.b3.json', contentHash: canonical.contentHash, sha256: sha256(aliasBuf), bytes: aliasBuf.length, byteIdenticalToCanonical: true },
  aliases: ['public/data/world.v2.b3.json', 'world-src/route-stations.b3.json'],
  history: {
    note: 'Before M4, world.v2.b3.json was the staged B3 manifest (contentHash 14fc8245e0574982) applied on top of the frozen canonical 9ee23d194051617a; M4 promoted that exact manifest to canonical world.v2.json. The top-level b3Streaming block in canonical retains its staging provenance fields (stagedFromContentHash 9ee23d194051617a) as a historical record; routes/contentHash are the canonical B3 contract.',
    preCutoverCanonical: { contentHash: '9ee23d194051617a', sha256: '0d5973f9e5402e1447d25f209e8d5be520744d6c7c5a5769001dbc750ff29344', bytes: 396418 },
  },
  routes: canonical.routes.map((r) => ({ id: r.id, cells: r.cells.length, streaming: r.streaming })),
  warnings: canonical.routes.filter((r) => r.streaming?.legacyRequired === true).map((r) => 'legacy-steps-missing: route ' + r.id + ' requiredLayers=' + JSON.stringify(r.streaming.requiredLayers) + ' legacyRequired=' + r.streaming.legacyRequired),
}
await mkdir(dirname(evidencePath), { recursive: true })
await writeFile(evidencePath, JSON.stringify(summary, null, 2) + '\n')
console.log('B3 M4 canonical manifest verified:', canonical.contentHash, 'bytes', canonicalBuf.length)
console.log('mirrored world.v2.b3.json (byte-identical) and route-stations.b3.json')
for (const r of canonical.routes) console.log(' ', r.id, 'lookahead', r.streaming.lookaheadM, 'keepBehind', r.streaming.keepBehindM, 'maxConcurrent', r.streaming.maxConcurrent, 'requiredLayers', JSON.stringify(r.streaming.requiredLayers))
