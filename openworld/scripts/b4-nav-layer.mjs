/**
 * B4 navigation-layer integration (nav-graph-v1 -> world.v2 layers.navigation).
 *
 * The nav graph builder now writes per-route nav-graph-v1 manifests + nav-cell-v1
 * blocks for ALL THREE routes (full 66, street 3, stairs 11 = 80 cells):
 *   public/data/generated/nav/manifest.json            + cells/full-*.nav.json
 *   public/data/generated/nav/street/manifest.json     + street/cells/street-*.nav.json
 *   public/data/generated/nav/stairs/manifest.json     + stairs/cells/stairs-*.nav.json
 *
 * This module attaches those graphs to a world.v2 manifest (pre-nav input):
 *   - every route cell gets layers.navigation (format nav-cell-v1, one record with
 *     url/bytes/sha256, plus nodes/edges/firstNodeId/lastNodeId/lanes),
 *   - every route gets navigation provenance pointing at its nav manifest (url,
 *     bytes, sha256, stats, portals) so consumers can load the portal table,
 *   - every route's streaming.requiredLayers becomes ['collision', 'navigation']
 *     (legacyRequired removed) when requireNavigation is true,
 *   - cell.contentHash + world.contentHash are recomputed the same way build-world
 *     does (sha256 hex prefix 16).
 *
 * The nav manifest binds the nav-source projection (navSourceProjection in
 * build-nav-graph.mjs), not the post-attach world bytes, which keeps the
 * world -> manifest -> block hash chain acyclic and stable across attach/detach.
 */
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import {
  buildAllNavArtifacts,
  NAV_ROUTE_ORDER,
  NAV_ROUTE_SUBDIR,
  NAV_SOURCE_PROJECTION,
} from './build-nav-graph.mjs'

export const B4_NAV_SCHEMA = 'b4-nav-layer-2'
export const B4_NAV_CELL_FORMAT = 'nav-cell-v1'
export const B4_NAV_GRAPH_FORMAT = 'nav-graph-v1'
export const B4_NAV_REQUIRED_LAYERS = ['gameplay', 'collision', 'navigation'] // W42: triad gate (B3 gate triad)

const sha16 = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 16)

/** Write the files returned by buildAllNavArtifacts under navOutDir (manifest.json + cells/*.nav.json). */
export async function writeNavArtifacts(navOutDir, files) {
  await mkdir(path.join(navOutDir, 'cells'), { recursive: true })
  for (const f of files) {
    const target = path.join(navOutDir, f.rel)
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, f.text)
  }
  return files.length
}

/** Assert the world is a pre-navigation snapshot for all routes (no nav metadata yet). */
export function assertPreNavigationWorld(world) {
  const routeIds = (world.routes ?? []).map((r) => r.id)
  for (const id of NAV_ROUTE_ORDER) if (!routeIds.includes(id)) throw new Error('attachNavigationToWorld: world has no ' + id + ' route')
  for (const id of routeIds) if (!NAV_ROUTE_ORDER.includes(id)) throw new Error('attachNavigationToWorld: unsupported route ' + id)
  for (const route of world.routes) {
    if (route.navigation) throw new Error('attachNavigationToWorld: route ' + route.id + ' already has navigation metadata')
    if ((route.cells ?? []).some((c) => c.layers?.navigation)) throw new Error('attachNavigationToWorld: some ' + route.id + ' cells already have a navigation layer')
    if ((route.cells ?? []).some((c) => !c.layers || !('navigation' in c.layers))) throw new Error('attachNavigationToWorld: ' + route.id + ' cells are missing the layers.navigation key')
  }
}

/**
 * Build + attach navigation layers to a decoded world.v2 manifest (mutates the
 * passed object). Deterministic: the same world produces the same layers/records.
 *
 * @param {object} world decoded world.v2 manifest (will be mutated)
 * @param {{ dataDir: string, navOutDir?: string, worldPath?: string, requireNavigation?: boolean, writeFiles?: boolean }} opts
 */
export async function attachNavigationToWorld(world, opts = {}) {
  const dataDir = opts.dataDir
  if (!dataDir) throw new Error('attachNavigationToWorld: dataDir is required')
  const navOutDir = opts.navOutDir ?? path.join(dataDir, 'generated', 'nav')
  const worldPath = opts.worldPath ?? path.join(dataDir, 'world.v2.json')
  const requireNavigation = opts.requireNavigation !== false
  const writeFiles = opts.writeFiles !== false

  assertPreNavigationWorld(world)
  const contentHashBefore = world.contentHash ?? null

  const all = buildAllNavArtifacts({ world: worldPath, worldJson: world })
  if (writeFiles) await writeNavArtifacts(navOutDir, all.files)

  const routesOut = []
  let totalCells = 0
  let totalNodes = 0
  let totalEdges = 0
  let totalPortals = 0
  let totalPortalEdges = 0
  let totalNavBytes = 0
  const manifests = {}

  for (const routeId of NAV_ROUTE_ORDER) {
    const route = world.routes.find((r) => r.id === routeId)
    const entry = all.routes[routeId]
    const manifest = entry.manifest
    if (manifest.routeId !== route.id) throw new Error('nav manifest routeId != ' + route.id)
    if (manifest.cells.length !== route.cells.length) throw new Error('nav manifest cell count != ' + route.id + ' cell count')
    for (let i = 0; i < manifest.cells.length; i += 1) {
      const m = manifest.cells[i]
      const c = route.cells[i]
      if (m.id !== c.id) throw new Error('nav manifest cell order mismatch at ' + routeId + ' ' + i + ': ' + m.id + ' vs ' + c.id)
      if (Math.abs(m.s[0] - c.s[0]) > 1e-9 || Math.abs(m.s[1] - c.s[1]) > 1e-9) throw new Error('nav manifest cell s mismatch: ' + c.id)
    }

    const sub = NAV_ROUTE_SUBDIR[routeId]
    const prefix = sub ? sub + '/' : ''
    const manifestFile = entry.files.find((f) => f.rel === prefix + 'manifest.json')
    if (!manifestFile) throw new Error('manifest file missing for ' + routeId)
    const manifestBuf = Buffer.from(manifestFile.text, 'utf8')
    const manifestSha256 = sha16(manifestBuf)
    const manifestBytes = manifestBuf.length
    const manifestUrl = path.relative(dataDir, path.join(navOutDir, prefix + 'manifest.json')).split(path.sep).join('/')

    let navBytes = 0
    let navNodes = 0
    let navEdges = 0
    for (let i = 0; i < route.cells.length; i += 1) {
      const cell = route.cells[i]
      const summary = manifest.cells[i]
      const recordUrl = path.relative(dataDir, path.join(navOutDir, prefix + summary.block)).split(path.sep).join('/')
      const record = {
        url: recordUrl,
        bytes: summary.bytes,
        sha256: summary.sha256.slice(0, 16),
        sha256Full: summary.sha256,
        schemaVersion: B4_NAV_CELL_FORMAT,
      }
      cell.layers.navigation = {
        format: B4_NAV_CELL_FORMAT,
        bytes: summary.bytes,
        records: [record],
        nodes: summary.nodeCount,
        edges: summary.edgeCount,
        firstNodeId: summary.firstNodeId,
        lastNodeId: summary.lastNodeId,
        lanes: [...manifest.lanes],
      }
      cell.contentHash = sha16(JSON.stringify(cell.layers))
      navBytes += summary.bytes
      navNodes += summary.nodeCount
      navEdges += summary.edgeCount
    }

    // Pre-nav streaming object (key order included): navSourceProjection restores it
    // exactly so the nav-source projection stays byte-identical to the pre-nav world.
    const preNavStreaming = route.streaming ? JSON.parse(JSON.stringify(route.streaming)) : null
    route.navigation = {
      format: B4_NAV_GRAPH_FORMAT,
      routeId: manifest.routeId,
      manifest: {
        url: manifestUrl,
        bytes: manifestBytes,
        sha256: manifestSha256,
        schemaVersion: B4_NAV_GRAPH_FORMAT,
      },
      lanes: [...manifest.lanes],
      stats: manifest.stats,
      portals: manifest.stats.portals,
      portalEdges: manifest.stats.portalEdges,
      preNavStreaming,
      provenance: {
        generator: 'scripts/build-nav-graph.mjs',
        sourceProjection: NAV_SOURCE_PROJECTION,
        note: 'nav manifest sources.world hashes the nav-source projection (world with navigation stripped for all routes); the manifest is deterministic from the route guide + route cell s ranges. Portals live in manifest.portals only.',
      },
    }

    // W31 union: canonical routes carry collisionUnion AFTER navigation (build-world-v4 appends it after nav exists).
    // Re-append it here so the nav-attached route reproduces the canonical key order (contentHash is order-sensitive).
    if (Object.prototype.hasOwnProperty.call(route, 'collisionUnion')) {
      const cu = route.collisionUnion
      delete route.collisionUnion
      route.collisionUnion = cu
    }

    if (requireNavigation) {
      route.streaming = { ...(route.streaming ?? {}), requiredLayers: [...B4_NAV_REQUIRED_LAYERS] }
      delete route.streaming.legacyRequired
    }

    const routeManifest = {
      url: manifestUrl,
      bytes: manifestBytes,
      sha256: manifestSha256,
      sha256Full: manifestBuf.length ? createHash('sha256').update(manifestBuf).digest('hex') : null,
      schemaVersion: B4_NAV_GRAPH_FORMAT,
      cells: manifest.stats.cells,
      nodes: manifest.stats.nodes,
      edges: manifest.stats.edges,
      portals: manifest.stats.portals,
      portalEdges: manifest.stats.portalEdges,
    }
    manifests[routeId] = routeManifest
    routesOut.push({
      routeId,
      cells: route.cells.length,
      nodes: navNodes,
      edges: navEdges,
      portals: manifest.stats.portals,
      portalEdges: manifest.stats.portalEdges,
      navBytes,
      manifest: routeManifest,
      requiredLayers: route.streaming?.requiredLayers ?? null,
    })
    totalCells += route.cells.length
    totalNodes += navNodes
    totalEdges += navEdges
    totalPortals += manifest.stats.portals
    totalPortalEdges += manifest.stats.portalEdges
    totalNavBytes += navBytes
  }

  world.contentHash = sha16(JSON.stringify(world.routes))

  return {
    schemaVersion: B4_NAV_SCHEMA,
    format: B4_NAV_CELL_FORMAT,
    graphFormat: B4_NAV_GRAPH_FORMAT,
    routeIds: [...NAV_ROUTE_ORDER],
    routes: routesOut,
    manifests,
    cells: totalCells,
    nodes: totalNodes,
    edges: totalEdges,
    portals: totalPortals,
    portalEdges: totalPortalEdges,
    navBytes: totalNavBytes,
    requiredLayers: requireNavigation ? [...B4_NAV_REQUIRED_LAYERS] : null,
    contentHashBefore,
    contentHashAfter: world.contentHash,
    navSourceProjection: NAV_SOURCE_PROJECTION,
    navManifestSources: Object.fromEntries(NAV_ROUTE_ORDER.map((id) => [id, all.routes[id].manifest.sources])),
  }
}
