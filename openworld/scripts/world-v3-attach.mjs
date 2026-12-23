/**
 * Attach the panorama attraction table to a world.v2 manifest, producing world.v3 in place.
 *
 * Pure additive: world.routes / world.contentHash are NOT touched (contentHash stays
 * sha16(JSON.stringify(routes))). Adds: schemaVersion='world.v3', attractions[],
 * attractionsHash, panorama{} provenance + source bindings.
 *
 * Used by scripts/stage-world-v3.mjs (from the canonical world.v2.json copy) and by
 * scripts/build-world.mjs when WORLD_V3_STAGE=1.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ATTRACTION_CONTRACT, attractionsHash, sha16, sha256 } from './attraction-contract.mjs'

const rel = (p) => p.replaceAll('\\', '/')
async function meta(p) {
  try {
    const buf = await readFile(p)
    return { buf, sha256: sha256(buf), bytes: buf.length }
  } catch { return null }
}

export async function attachAttractionsV3(world, options = {}) {
  const root = options.root ?? process.cwd()
  const stagedBy = options.stagedBy ?? 'scripts/world-v3-attach.mjs'
  if (world.schemaVersion !== 'world.v2') throw new Error('attachAttractionsV3 expects a world.v2 manifest, got ' + world.schemaVersion)
  if ('attractions' in world || 'attractionsHash' in world || 'panorama' in world) throw new Error('world.v2 manifest already carries world.v3 fields')
  if (world.contentHash !== sha16(JSON.stringify(world.routes ?? []))) throw new Error('world.v2 contentHash does not match its routes; stage from a valid world.v2')

  const paths = {
    source: join(root, 'world-src', 'panorama', 'attractions.json'),
    stations: join(root, 'world-src', 'route-stations.json'),
    anchorPrior: join(root, 'world-src', 'panorama', 'attraction-anchor-prior.json'),
    inventory: join(root, 'world-src', 'panorama', 'landmark-inventory.json'),
  }
  const src = await meta(paths.source)
  if (!src) throw new Error('world-src/panorama/attractions.json missing — run node scripts/build-attractions.mjs first')
  const doc = JSON.parse(src.buf.toString('utf8'))
  if (doc.schemaVersion !== ATTRACTION_CONTRACT) throw new Error('attractions.json schemaVersion must be ' + ATTRACTION_CONTRACT + ', got ' + doc.schemaVersion)
  if (!Array.isArray(doc.attractions) || !doc.attractions.length) throw new Error('attractions.json has no attractions[]')
  const stationsMeta = await meta(paths.stations)
  if (!stationsMeta) throw new Error('world-src/route-stations.json missing')
  const stations = JSON.parse(stationsMeta.buf.toString('utf8')).stations ?? []
  if (stations.length !== doc.attractions.length) throw new Error('attractions.json count ' + doc.attractions.length + ' != stations ' + stations.length)
  const docHash = attractionsHash(doc.attractions)
  if (doc.attractionsHash !== undefined && doc.attractionsHash !== docHash) throw new Error('attractions.json attractionsHash is stale (' + doc.attractionsHash + ' != ' + docHash + ')')

  const priorMeta = await meta(paths.anchorPrior)
  const invMeta = options.skipInventory ? null : await meta(paths.inventory)

  world.schemaVersion = 'world.v3'
  world.attractions = doc.attractions
  world.attractionsHash = docHash
  world.panorama = {
    contract: ATTRACTION_CONTRACT,
    schema: 'world-src/schema/world.v3.schema.json',
    source: 'world-src/panorama/attractions.json',
    sourceSha256: src.sha256,
    sourceBytes: src.bytes,
    generatedAt: doc.generatedAt ?? null,
    generatedBy: doc.generatedBy ?? 'scripts/build-attractions.mjs',
    stagedBy,
    stationSource: 'world-src/route-stations.json',
    stationSourceSha256: stationsMeta.sha256,
    stationSourceBytes: stationsMeta.bytes,
    anchorPrior: priorMeta ? 'world-src/panorama/attraction-anchor-prior.json' : null,
    anchorPriorSha256: priorMeta ? priorMeta.sha256 : null,
    inventory: invMeta ? 'world-src/panorama/landmark-inventory.json' : null,
    inventorySha256: invMeta ? invMeta.sha256 : null,
  }
  if (world.contentHash !== sha16(JSON.stringify(world.routes ?? []))) throw new Error('contentHash changed while attaching attractions (must stay world.v2 routes hash)')
  return {
    attractions: doc.attractions.length,
    attractionsHash: docHash,
    contentHash: world.contentHash,
    sourceSha256: src.sha256,
    inventorySha256: invMeta ? invMeta.sha256 : null,
    anchorPriorSha256: priorMeta ? priorMeta.sha256 : null,
    stationSourceSha256: stationsMeta.sha256,
  }
}

export { rel }
