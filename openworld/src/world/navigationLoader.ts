/**
 * B4 navigation layer loader: fetch + verify `nav-cell-v1` waypoint blocks for
 * WorldStreamer (one block per full-route cell).
 *
 * The loader owns ONLY fetch/decode/verify/dispose. Scheduling, retry, abort,
 * budgets and gate order stay in WorldStreamer (src/world/worldStreamer.ts).
 *
 * Cross-cell portal edges are NOT in the blocks: they live in the route-level
 * `route.navigation.manifest` (nav-graph-v1). `loadNavigationManifest()` reads
 * that manifest (url/bytes/sha256 provenance from world.v2) for a NavWorld.
 *
 * No Babylon / DOM imports: the module is unit-testable in Node (global fetch +
 * crypto.subtle) and runs unchanged in the browser.
 */
import type { LayerLoader } from './worldStreamer.ts'
import type { WorldLayer, WorldRoute } from './worldContract.ts'
import { NAV_CELL_SCHEMA, NAV_GRAPH_SCHEMA } from '../nav/navGraph.ts'
import type { NavBlockEdge, NavCellBlock, NavCellNode, NavGraphManifest } from '../nav/navGraph.ts'

export interface NavigationLayerLoaderOptions {
  /** Verify fetched bytes + sha256 against the world record (default true). */
  verifyRecord?: boolean
  /** Injectable fetch for tests (defaults to globalThis.fetch). */
  fetchImpl?: typeof fetch
}

export interface NavigationLayerResource {
  cellId: string
  routeId: string
  block: NavCellBlock
  bytes: number
  records: number
  nodes: number
  edges: number
}

export interface NavigationManifestResource {
  url: string
  manifest: NavGraphManifest
  bytes: number
  sha256: string
}

function abortError(): Error {
  const err = new Error('layer load aborted')
  err.name = 'AbortError'
  return err
}

async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('navigation loader needs crypto.subtle for sha256 verification')
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

type NavLayerSummary = WorldLayer & { nodes?: number; edges?: number; firstNodeId?: number; lastNodeId?: number; lanes?: readonly number[] }

/** Structural checks for one decoded nav-cell-v1 block against its world cell. */
function assertNavCellBlock(block: NavCellBlock, cell: { id: string; routeId: string; s?: readonly [number, number]; layers: Record<string, unknown> }): void {
  if (!block || typeof block !== 'object') throw new Error('navigation block is not an object')
  if (block.schemaVersion !== NAV_CELL_SCHEMA) throw new Error('navigation block schemaVersion ' + String(block.schemaVersion) + ' != ' + NAV_CELL_SCHEMA)
  if (block.routeId !== cell.routeId) throw new Error('navigation block routeId ' + String(block.routeId) + ' != ' + cell.routeId)
  if (block.cellId !== cell.id) throw new Error('navigation block cellId ' + String(block.cellId) + ' != ' + cell.id)
  if (Array.isArray(cell.s) && Array.isArray(block.s) && (block.s[0] !== cell.s[0] || block.s[1] !== cell.s[1])) throw new Error('navigation block s != cell.s')
  const nodes = block.nodes as NavCellNode[] | undefined
  const edges = block.edges as NavBlockEdge[] | undefined
  if (!Array.isArray(nodes) || !nodes.length) throw new Error('navigation block has no nodes')
  if (!Array.isArray(edges)) throw new Error('navigation block has no edges array')
  if (!Number.isInteger(block.firstNodeId)) throw new Error('navigation block firstNodeId missing')
  let bad = 0
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]
    if (!n || n.id !== block.firstNodeId + i || !isFiniteNumber(n.x) || !isFiniteNumber(n.y) || !isFiniteNumber(n.z) || !isFiniteNumber(n.s) || !Number.isInteger(n.lane)) bad += 1
  }
  if (bad) throw new Error('navigation block has ' + bad + ' invalid / non-contiguous node(s)')
  const lo = block.firstNodeId
  const hi = block.firstNodeId + nodes.length - 1
  for (const edge of edges) {
    if (!Array.isArray(edge) || edge.length !== 4) throw new Error('navigation edge is not [from,to,cost,kind]')
    const [from, to, cost, kind] = edge
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < lo || to > hi || from >= to) throw new Error('navigation edge endpoints out of range: ' + String(from) + '->' + String(to))
    if (!isFiniteNumber(cost) || !(cost > 0)) throw new Error('navigation edge cost invalid: ' + String(cost))
    if (kind !== 'along' && kind !== 'lateral' && kind !== 'diagonal') throw new Error('navigation edge kind invalid: ' + String(kind))
  }
  const summary = cell.layers.navigation as NavLayerSummary | null | undefined
  if (summary) {
    if (summary.format !== undefined && summary.format !== NAV_CELL_SCHEMA) throw new Error('navigation layer format ' + String(summary.format) + ' != ' + NAV_CELL_SCHEMA)
    if (summary.nodes !== undefined && summary.nodes !== nodes.length) throw new Error('navigation layer nodes ' + summary.nodes + ' != block ' + nodes.length)
    if (summary.edges !== undefined && summary.edges !== edges.length) throw new Error('navigation layer edges ' + summary.edges + ' != block ' + edges.length)
    if (summary.firstNodeId !== undefined && summary.firstNodeId !== block.firstNodeId) throw new Error('navigation layer firstNodeId mismatch')
    if (summary.lastNodeId !== undefined && summary.lastNodeId !== hi) throw new Error('navigation layer lastNodeId mismatch')
  }
}

/**
 * WorldStreamer LayerLoader for the B4 navigation layer. Loads every record of the
 * cell (nav-cell-v1 has exactly one), verifies bytes/sha256 and block structure,
 * and returns the decoded block for a future NavWorld / pathfinder.
 */
export function createNavigationLayerLoader(options: NavigationLayerLoaderOptions = {}): LayerLoader<NavigationLayerResource> {
  const verifyRecord = options.verifyRecord !== false
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis)
  return {
    async load(input) {
      if (input.signal.aborted) throw abortError()
      const blocks: NavCellBlock[] = []
      let totalBytes = 0
      for (const record of input.records) {
        if (input.signal.aborted) throw abortError()
        const url = record.resolvedUrl || record.url
        let response: Response
        try { response = await fetchImpl(url, { signal: input.signal }) } catch (error) {
          if (input.signal.aborted) throw abortError()
          throw error
        }
        if (!response.ok) throw new Error('navigation layer HTTP ' + response.status + ' for ' + url)
        const buf = await response.arrayBuffer()
        if (input.signal.aborted) throw abortError()
        if (Number.isFinite(record.bytes) && buf.byteLength !== record.bytes) throw new Error('navigation record bytes ' + buf.byteLength + ' != ' + record.bytes + ' (' + url + ')')
        if (verifyRecord && typeof record.sha256 === 'string' && record.sha256.length > 0) {
          const digest = await sha256Hex(buf)
          if (digest.slice(0, record.sha256.length) !== record.sha256) throw new Error('navigation record sha256 mismatch (' + url + ')')
          const full = (record as { sha256Full?: unknown }).sha256Full
          if (typeof full === 'string' && digest !== full) throw new Error('navigation record sha256Full mismatch (' + url + ')')
        }
        let block: NavCellBlock
        try { block = JSON.parse(new TextDecoder().decode(buf)) as NavCellBlock } catch (error) { throw new Error('navigation block is not JSON (' + url + '): ' + String(error)) }
        assertNavCellBlock(block, input.cell as unknown as { id: string; routeId: string; s?: readonly [number, number]; layers: Record<string, unknown> })
        blocks.push(block)
        totalBytes += buf.byteLength
        input.onProgress(totalBytes, input.records.reduce((sum, r) => sum + (Number(r.bytes) || 0), 0) || totalBytes)
      }
      if (!blocks.length) throw new Error('navigation layer has no records for ' + input.cell.id)
      if (blocks.length !== 1) throw new Error('navigation layer expected exactly 1 nav-cell-v1 block, got ' + blocks.length)
      const block = blocks[0]
      return { cellId: input.cell.id, routeId: input.cell.routeId, block, bytes: totalBytes, records: input.records.length, nodes: block.nodes.length, edges: block.edges.length }
    },
    validate(resource, input) {
      if (resource.cellId !== input.cell.id) throw new Error('navigation resource cellId mismatch')
      if (resource.block.cellId !== input.cell.id) throw new Error('navigation block cellId mismatch')
      if (resource.block.schemaVersion !== NAV_CELL_SCHEMA) throw new Error('navigation block schemaVersion mismatch')
    },
    dispose() {
      // Navigation blocks are plain decoded JSON; dropping the resource is enough.
    },
  }
}

/**
 * Fetch + verify the route-level nav-graph-v1 manifest (portal table) referenced by
 * `route.navigation.manifest`. The manifest's cell summaries must match the world
 * route cells and its stats must be self-consistent; blocks are NOT loaded here.
 */
export async function loadNavigationManifest(route: WorldRoute, options: { baseUrl?: string; fetchImpl?: typeof fetch; verifyRecord?: boolean; signal?: AbortSignal } = {}): Promise<NavigationManifestResource> {
  const nav = route.navigation
  if (!nav?.manifest) throw new Error('route ' + route.id + ' has no route.navigation.manifest')
  const rec = nav.manifest
  const base = options.baseUrl ?? './data/'
  const url = /^(?:[a-z]+:)?\/\//i.test(rec.url) || rec.url.startsWith('data:') ? rec.url : base + rec.url.replace(/^\.\//, '')
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis)
  const response = await fetchImpl(url, options.signal ? { signal: options.signal } : undefined)
  if (!response.ok) throw new Error('nav manifest HTTP ' + response.status + ' for ' + url)
  const buf = await response.arrayBuffer()
  if (Number.isFinite(rec.bytes) && buf.byteLength !== rec.bytes) throw new Error('nav manifest bytes ' + buf.byteLength + ' != ' + rec.bytes)
  const digest = await sha256Hex(buf)
  if (options.verifyRecord !== false && typeof rec.sha256 === 'string' && digest.slice(0, rec.sha256.length) !== rec.sha256) throw new Error('nav manifest sha256 mismatch')
  const manifest = JSON.parse(new TextDecoder().decode(buf)) as NavGraphManifest
  if (manifest.schemaVersion !== NAV_GRAPH_SCHEMA) throw new Error('nav manifest schemaVersion != ' + NAV_GRAPH_SCHEMA)
  if (manifest.routeId !== route.id) throw new Error('nav manifest routeId ' + String(manifest.routeId) + ' != ' + route.id)
  const cells = manifest.cells
  if (!Array.isArray(cells) || cells.length !== route.cells.length) throw new Error('nav manifest cells != route cells')
  if (!Array.isArray(manifest.portals) || manifest.portals.length !== Math.max(0, route.cells.length - 1)) throw new Error('nav manifest portals != cells - 1')

  // W-07: enforce what the doc comment promises — every cell summary must match the world
  // route cell + its navigation layer record (id / s / block / bytes / sha / counts), and the
  // stats/checks block must be self-consistent. Previously only the array lengths were checked,
  // so a same-shape manifest from an older snapshot could silently pass.
  if (Array.isArray(nav.lanes) && JSON.stringify(manifest.lanes) !== JSON.stringify(nav.lanes)) {
    throw new Error('nav manifest lanes != route.navigation.lanes')
  }
  let sumNodes = 0
  let sumEdges = 0
  let sumStations = 0
  let sumPortalEdges = 0
  for (let i = 0; i < route.cells.length; i++) {
    const rc = route.cells[i]
    const sc = cells[i]
    if (!sc || sc.id !== rc.id) throw new Error('nav manifest cell[' + i + '] id ' + String(sc?.id) + ' != route cell ' + rc.id)
    if (!Array.isArray(sc.s) || sc.s[0] !== rc.s[0] || sc.s[1] !== rc.s[1]) throw new Error('nav manifest cell ' + rc.id + ' s != route cell s')
    const navLayer = rc.layers.navigation
    const rec = navLayer?.records?.[0]
    if (rec) {
      const recordUrl = String(rec.url ?? '')
      const block = String(sc.block ?? '')
      if (!block || !(recordUrl === block || recordUrl.endsWith('/' + block))) throw new Error('nav manifest cell ' + rc.id + ' block ' + block + ' != world navigation record ' + recordUrl)
      if (Number.isFinite(rec.bytes) && rec.bytes !== sc.bytes) throw new Error('nav manifest cell ' + rc.id + ' bytes ' + sc.bytes + ' != world record ' + rec.bytes)
      const recSha = typeof rec.sha256 === 'string' ? rec.sha256 : ''
      const recFull = typeof rec.sha256Full === 'string' ? rec.sha256Full : ''
      if (!sc.sha256 || (recSha && !sc.sha256.startsWith(recSha)) || (recFull && sc.sha256 !== recFull)) throw new Error('nav manifest cell ' + rc.id + ' sha256 != world navigation record')
      if (navLayer.nodes !== undefined && navLayer.nodes !== sc.nodeCount) throw new Error('nav manifest cell ' + rc.id + ' nodeCount ' + sc.nodeCount + ' != navigation layer nodes ' + navLayer.nodes)
      if (navLayer.edges !== undefined && navLayer.edges !== sc.edgeCount) throw new Error('nav manifest cell ' + rc.id + ' edgeCount ' + sc.edgeCount + ' != navigation layer edges ' + navLayer.edges)
      if (navLayer.firstNodeId !== undefined && navLayer.firstNodeId !== sc.firstNodeId) throw new Error('nav manifest cell ' + rc.id + ' firstNodeId mismatch')
      if (navLayer.lastNodeId !== undefined && navLayer.lastNodeId !== sc.lastNodeId) throw new Error('nav manifest cell ' + rc.id + ' lastNodeId mismatch')
      if (Array.isArray(navLayer.lanes) && Array.isArray(manifest.lanes) && JSON.stringify(navLayer.lanes) !== JSON.stringify(manifest.lanes)) throw new Error('nav manifest lanes != navigation layer lanes for ' + rc.id)
    }
    if (!isFiniteNumber(sc.nodeCount) || !isFiniteNumber(sc.edgeCount) || !isFiniteNumber(sc.stationCount)) throw new Error('nav manifest cell ' + rc.id + ' has non-numeric counts')
    if (isFiniteNumber(sc.firstNodeId) && isFiniteNumber(sc.lastNodeId) && sc.lastNodeId - sc.firstNodeId + 1 !== sc.nodeCount) throw new Error('nav manifest cell ' + rc.id + ' node id range != nodeCount')
    if (Array.isArray(manifest.lanes) && manifest.lanes.length > 0 && sc.nodeCount !== sc.stationCount * manifest.lanes.length) throw new Error('nav manifest cell ' + rc.id + ' nodeCount != stationCount * lanes')
    sumNodes += sc.nodeCount
    sumEdges += sc.edgeCount
    sumStations += sc.stationCount
  }
  for (let i = 0; i < manifest.portals.length; i++) {
    const portal = manifest.portals[i]
    const from = cells[i]
    const to = cells[i + 1]
    if (!portal || portal.fromCell !== from.id || portal.toCell !== to.id) throw new Error('nav manifest portal[' + i + '] does not connect ' + from.id + ' -> ' + to.id)
    if (isFiniteNumber(portal.s) && portal.s !== from.s[1]) throw new Error('nav manifest portal[' + i + '] s != boundary s')
    if (!Array.isArray(portal.edges)) throw new Error('nav manifest portal[' + i + '] has no edges')
    sumPortalEdges += portal.edges.length
  }
  const stats = manifest.stats as unknown as Record<string, unknown> | undefined
  if (!stats || typeof stats !== 'object') throw new Error('nav manifest stats missing')
  const statNum = (key: string): number => (typeof stats[key] === 'number' ? stats[key] as number : Number.NaN)
  if (statNum('cells') !== cells.length) throw new Error('nav manifest stats.cells != cells.length')
  if (statNum('stations') !== sumStations) throw new Error('nav manifest stats.stations != sum of cell stations')
  if (statNum('nodes') !== sumNodes) throw new Error('nav manifest stats.nodes != sum of cell nodes')
  if (statNum('portals') !== manifest.portals.length) throw new Error('nav manifest stats.portals != portals.length')
  if (statNum('portalEdges') !== sumPortalEdges) throw new Error('nav manifest stats.portalEdges != sum of portal edges')
  if (statNum('edges') !== sumEdges + sumPortalEdges) throw new Error('nav manifest stats.edges != sum of cell edges + portal edges')
  const kinds = stats.edgesByKind as Record<string, unknown> | undefined
  if (kinds && typeof kinds === 'object') {
    const kindSum = Number(kinds.along ?? 0) + Number(kinds.lateral ?? 0) + Number(kinds.diagonal ?? 0) + Number(kinds.portal ?? 0)
    if (kindSum !== statNum('edges')) throw new Error('nav manifest stats.edgesByKind sum != stats.edges')
    if (Number(kinds.portal) !== sumPortalEdges) throw new Error('nav manifest stats.edgesByKind.portal != portal edges')
  }
  const checks = manifest.checks as Record<string, unknown> | undefined
  if (checks && typeof checks === 'object') {
    const expect: Record<string, number> = { cellCount: cells.length, stationCount: sumStations, nodeCount: sumNodes, edgeCount: statNum('edges'), portalCount: manifest.portals.length, portalEdgeCount: sumPortalEdges }
    for (const [key, want] of Object.entries(expect)) {
      if (checks[key] !== undefined && checks[key] !== want) throw new Error('nav manifest checks.' + key + ' ' + String(checks[key]) + ' != ' + want)
    }
    if (checks.allPassed === false) throw new Error('nav manifest checks.allPassed is false')
    if (checks.edgesByKind && kinds && JSON.stringify(checks.edgesByKind) !== JSON.stringify(kinds)) throw new Error('nav manifest checks.edgesByKind != stats.edgesByKind')
  }
  const routeStats = nav.stats as Record<string, unknown> | undefined
  if (routeStats && typeof routeStats === 'object') {
    for (const key of ['cells', 'stations', 'nodes', 'edges', 'portals', 'portalEdges']) {
      if (routeStats[key] !== undefined && routeStats[key] !== stats[key]) throw new Error('route.navigation.stats.' + key + ' != nav manifest stats.' + key)
    }
    if (routeStats.edgesByKind && kinds && JSON.stringify(routeStats.edgesByKind) !== JSON.stringify(kinds)) throw new Error('route.navigation.stats.edgesByKind != nav manifest edgesByKind')
  }
  if (isFiniteNumber(nav.portals) && nav.portals !== manifest.portals.length) throw new Error('route.navigation.portals != nav manifest portals.length')
  if (isFiniteNumber(nav.portalEdges) && nav.portalEdges !== sumPortalEdges) throw new Error('route.navigation.portalEdges != nav manifest portal edges')
  return { url, manifest, bytes: buf.byteLength, sha256: digest }
}
