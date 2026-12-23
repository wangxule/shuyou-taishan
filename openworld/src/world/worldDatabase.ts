/** world.v2 runtime database: manifest lookup, strict spatial queries and B3 streaming validation. */
import type { WorldBounds, WorldCell, WorldManifestV2, WorldRoute, WorldStreamLayer } from './worldContract'
import { activateWalkableUnion } from './walkableUnion.ts'

const WORLD_URL = './data/world.v2.json'

export const STREAM_LAYERS: readonly WorldStreamLayer[] = ['gameplay', 'collision', 'navigation', 'visual', 'audio', 'hlod']
/** The complete B3 gate triad. Legacy routes declare a subset explicitly (currently ["collision"]). */
export const GATE_LAYERS: readonly WorldStreamLayer[] = ['gameplay', 'collision', 'navigation']

export interface WorldDatabaseOptions {
  /** Prefix for layer record URLs. Defaults to the directory of the manifest URL. */
  baseUrl?: string
}

function baseUrlOf(url: string): string {
  const clean = url.split(/[?#]/)[0]
  const i = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'))
  return i >= 0 ? url.slice(0, i + 1) : ''
}

async function shortSha(text: string): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('world.v2 contentHash verification needs crypto.subtle (use localhost/https)')
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16)
}

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

/**
 * Validate the B3 additive streaming contract (docs/plans/B3-streamer-v2.md section 4.4).
 * Only routes that explicitly declare `requiredLayers` are checked here so the frozen
 * pre-B3 canonical snapshot stays loadable by the legacy path. Returns warnings (legacy
 * transition disclosures) and throws on contract errors.
 */
export function validateStreamingContract(manifest: WorldManifestV2): string[] {
  const warnings: string[] = []
  for (const route of manifest.routes) {
    const s = route.streaming
    if (!s) continue
    if (!finiteNumber(s.lookaheadM) || s.lookaheadM < 0) throw new Error(`streaming-invalid: route ${route.id} lookaheadM must be >= 0`)
    if (s.keepBehindM !== undefined) {
      if (!finiteNumber(s.keepBehindM) || s.keepBehindM < 0) throw new Error(`streaming-invalid: route ${route.id} keepBehindM must be >= 0`)
      if (finiteNumber(s.unloadBehindM) && s.unloadBehindM !== s.keepBehindM) {
        throw new Error(`streaming-invalid: route ${route.id} keepBehindM ${s.keepBehindM} != legacy unloadBehindM ${s.unloadBehindM}`)
      }
    }
    if (s.maxConcurrent !== undefined) {
      if (!Number.isInteger(s.maxConcurrent) || s.maxConcurrent < 1 || s.maxConcurrent > 3) {
        throw new Error(`streaming-invalid: route ${route.id} maxConcurrent must be an integer in 1..3, got ${String(s.maxConcurrent)}`)
      }
    }
    for (const key of ['visualLookaheadM', 'layerTimeoutMs', 'stallAfterMs', 'evictGraceMs', 'teleportHoldMs'] as const) {
      const v = s[key]
      if (v !== undefined && (!finiteNumber(v) || v < 0)) throw new Error(`streaming-invalid: route ${route.id} ${key} must be >= 0`)
    }
    if (s.retry?.maxAttempts !== undefined && (!Number.isInteger(s.retry.maxAttempts) || s.retry.maxAttempts < 1 || s.retry.maxAttempts > 5)) {
      throw new Error(`streaming-invalid: route ${route.id} retry.maxAttempts must be an integer in 1..5`)
    }
    if (s.requiredLayers === undefined) continue
    if (!Array.isArray(s.requiredLayers) || s.requiredLayers.length === 0) throw new Error(`streaming-invalid: route ${route.id} requiredLayers must be a non-empty array`)
    for (const layer of s.requiredLayers) {
      if (!STREAM_LAYERS.includes(layer)) throw new Error(`streaming-invalid: route ${route.id} requiredLayers has unknown layer ${JSON.stringify(layer)}`)
    }
    if (!s.requiredLayers.includes('collision')) throw new Error(`streaming-invalid: route ${route.id} requiredLayers must include collision`)
    if (new Set(s.requiredLayers).size !== s.requiredLayers.length) throw new Error(`streaming-invalid: route ${route.id} requiredLayers has duplicates`)
    // P2 B 岱庙去主路化: full-route courtyard cells (s[1] <= courtyardSMax) have no route collision layer —
    // the Daimiao landmark floor+wall collision owns that space; do not require collision there.
    const courtyardSMax = (route as unknown as { courtyardSMax?: number }).courtyardSMax
    for (const cell of route.cells) {
      for (const layer of s.requiredLayers) {
        if (layer === 'collision' && typeof courtyardSMax === 'number' && (cell.s?.[1] ?? Infinity) <= courtyardSMax + 1e-9) continue
        if (!cell.layers?.[layer]) throw new Error(`missing-required-layer: route ${route.id} cell ${cell.id} declares required layer ${layer} but the layer is null`)
      }
    }
    if (s.legacyRequired === true || (s.requiredLayers.length === 1 && s.requiredLayers[0] === 'collision')) {
      warnings.push(`legacy-steps-missing: route ${route.id} declares requiredLayers ['collision'] only; gameplay/navigation gate layers are not delivered yet`)
    }
  }
  return warnings
}

export class WorldDatabase {
  readonly manifest: WorldManifestV2
  readonly baseUrl: string
  private readonly cellMap = new Map<string, WorldCell>()
  private readonly routeMap = new Map<string, WorldRoute>()
  constructor(manifest: WorldManifestV2, options: WorldDatabaseOptions = {}) {
    this.manifest = manifest
    this.baseUrl = options.baseUrl ?? './data/'
    for (const route of manifest.routes) {
      this.routeMap.set(route.id, route)
      for (const cell of route.cells) this.cellMap.set(cell.id, cell)
    }
    // W37: world.interiors.cells (kind:'interior') are registered beside the 80 route cells so
    // WorldStreamer.acquire(interiorId, ...) can address them through the same cell registry.
    const interiors = (manifest as unknown as { interiors?: { cells?: WorldCell[] } }).interiors
    for (const cell of interiors?.cells ?? []) this.cellMap.set(cell.id, cell)
  }

  /** W37 interior cells (world.interiors.cells) — empty for worlds without the interiors block. */
  interiorCells(): WorldCell[] {
    return ((this.manifest as unknown as { interiors?: { cells?: WorldCell[] } }).interiors?.cells ?? []) as WorldCell[]
  }

  hasInterior(id: string): boolean {
    return this.interiorCells().some((c) => c.id === id)
  }
  route(id: string): WorldRoute {
    const route = this.routeMap.get(id)
    if (!route) throw new Error(`world.v2 has no route "${id}" (known: ${this.manifest.routes.map((r) => r.id).join(', ')})`)
    return route
  }
  cell(id: string): WorldCell {
    const cell = this.cellMap.get(id)
    if (!cell) throw new Error(`world.v2 has no cell "${id}"`)
    return cell
  }
  /** True when the manifest contains this cell id (never throws). */
  hasCell(id: string): boolean {
    return this.cellMap.has(id)
  }
  /**
   * Strict s lookup (no clamping): out-of-range or NaN -> null; s === sMax -> last
   * route cell; otherwise the unique kind==='route' cell with s[0] <= s < s[1].
   */
  cellAtS(routeId: string, s: number): WorldCell | null {
    if (!finiteNumber(s)) return null
    const route = this.routeMap.get(routeId)
    if (!route || s < route.sMin || s > route.sMax) return null
    const routeCells = route.cells.filter((c) => (c.kind ?? 'route') === 'route' && Array.isArray(c.s))
    if (!routeCells.length) return null
    if (s === route.sMax) return routeCells[routeCells.length - 1]
    for (const cell of routeCells) if (cell.s[0] <= s && s < cell.s[1]) return cell
    return null
  }
  /** Route cells whose s interval intersects the open window (s0, s1); sorted by s0. */
  cellsInS(routeId: string, s0: number, s1: number): WorldCell[] {
    const route = this.routeMap.get(routeId)
    if (!route) return []
    return route.cells
      .filter((c) => (c.kind ?? 'route') === 'route' && Array.isArray(c.s) && c.s[1] > s0 && c.s[0] < s1)
      .sort((a, b) => a.s[0] - b.s[0])
  }
  /** Cells (any kind with bounds) whose XZ bounds intersect the given bounds (half-open XZ). */
  cellsInBounds(bounds: WorldBounds, routeId?: string): WorldCell[] {
    const routes = routeId ? [this.route(routeId)] : this.manifest.routes
    const out: WorldCell[] = []
    for (const route of routes) for (const cell of route.cells) {
      if (!cell.bounds) continue
      const b = cell.bounds
      if (b.max[0] > bounds.min[0] && b.min[0] < bounds.max[0] && b.max[2] > bounds.min[2] && b.min[2] < bounds.max[2]) out.push(cell)
    }
    return out
  }
  /** Effective gate layers for a cell: explicit route.streaming.requiredLayers, else the full triad. */
  requiredLayers(route: WorldRoute, cell: WorldCell): WorldStreamLayer[] {
    const raw = route.streaming?.requiredLayers
    if (Array.isArray(raw) && raw.length) return [...raw]
    return [...GATE_LAYERS]
  }
  /** Resolve a manifest-relative record URL against the manifest directory. */
  resolveLayerUrl(record: { url: string }): string {
    if (/^(?:[a-z]+:)?\/\//i.test(record.url) || record.url.startsWith('data:')) return record.url
    return this.baseUrl + record.url.replace(/^\.\//, '')
  }
}

/** Fetches the single runtime world manifest and verifies its structural content hash. */
export async function loadWorldDatabase(url = WORLD_URL, fetchImpl: typeof fetch = fetch, options: WorldDatabaseOptions = {}): Promise<WorldDatabase> {
  // W31 seam: `?union=1` opts into world.v4 (the union-collision projection) without changing the
  // default world.v2 before the app.ts integration window. world.v4 has the same routes/cells shape.
  const loc = (globalThis as { location?: { search?: string } }).location
  // W48: `?merged=1` previews the W46 merged static world (66 full cells' visual layer = one merged
  // .gltf with shared textures; collision stays the union collider). Preview-only manifest files
  // world.v2.merged.json / world.v3.merged.json / world.v4.merged.json; the default world.* files
  // are untouched. merged takes precedence over union=1 (the preview world already carries union).
  const mergedPreview = !!loc && typeof loc.search === 'string' && /[?&]merged=(?:1|true|on|yes)(?:&|$)/i.test(loc.search)
  if (mergedPreview && /world\.v2\.json(?:[?#]|$)/.test(url)) {
    url = url.replace('world.v2.json', 'world.v2.merged.json')
  } else if (loc && typeof loc.search === 'string' && /[?&]union=1(?:&|$)/.test(loc.search) && /world\.v2\.json(?:[?#]|$)/.test(url)) {
    url = url.replace('world.v2.json', 'world.v4.json')
  }
  const res = await fetchImpl(url)
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
  const manifest = (await res.json()) as WorldManifestV2
  if (manifest.schemaVersion !== 'world.v2' && manifest.schemaVersion !== 'world.v4') throw new Error(`unsupported world manifest schema: ${String(manifest.schemaVersion)}`)
  if (!Array.isArray(manifest.routes) || !manifest.routes.length) throw new Error('world.v2 has no routes')
  const actual = await shortSha(JSON.stringify(manifest.routes))
  if (actual !== manifest.contentHash) throw new Error(`world.v2 contentHash mismatch: manifest ${manifest.contentHash}, computed ${actual}`)
  for (const route of manifest.routes) {
    const cells = route.cells
    if (!cells?.length) throw new Error(`route ${route.id} has no cells`)
    if (cells[0].s[0] !== route.sMin || cells[cells.length - 1].s[1] !== route.sMax) throw new Error(`route ${route.id} cell range mismatch`)
    const cut = (route as unknown as { courtyardSMax?: number }).courtyardSMax
    for (let i = 0; i < cells.length; i++) {
      // P2 B 岱庙去主路化: a full-route courtyard cell (s[1] <= courtyardSMax) has no route visual/collision
      // layers — the Daimiao landmark model + floor+wall collision own that space.
      const isCourtyard = typeof cut === 'number' && cells[i].s[1] <= cut + 1e-9
      if (!isCourtyard && !cells[i].layers?.visual?.records?.length) throw new Error(`cell ${cells[i].id} has no visual layer`)
      if (!isCourtyard && !cells[i].layers?.collision?.records?.length) throw new Error(`cell ${cells[i].id} has no collision layer`)
      if (i > 0 && Math.abs(cells[i].s[0] - cells[i - 1].s[1]) > 1e-6) throw new Error(`cell gap before ${cells[i].id}`)
    }
  }
  // W37 interior cells: top-level world.interiors block. Structural checks only — the full
  // content/hash/layer validation lives in scripts/validate-world.mjs; runtime only needs cells
  // registered and non-empty visual/collision records to be acquirable via the streamer lease.
  const ints = (manifest as unknown as { interiors?: { schemaVersion?: string; cells?: WorldCell[] } }).interiors
  if (ints !== undefined) {
    if (!ints || ints.schemaVersion !== 'w37-interiors-1') throw new Error('world.interiors: schemaVersion must be w37-interiors-1')
    if (!Array.isArray(ints.cells) || !ints.cells.length) throw new Error('world.interiors: cells[] empty')
    const routeCellIds = new Set<string>()
    for (const route of manifest.routes) for (const cell of route.cells) routeCellIds.add(cell.id)
    for (const cell of ints.cells) {
      if (!cell || typeof cell.id !== 'string' || !cell.id) throw new Error('world.interiors: cell id missing')
      if (routeCellIds.has(cell.id)) throw new Error('world.interiors: duplicate cell id with route cells: ' + cell.id)
      if (cell.kind !== 'interior') throw new Error('world.interiors: cell ' + cell.id + ' kind must be interior')
      if (!routeCellIds.has(cell.routeId) && !manifest.routes.some((r) => r.id === cell.routeId)) throw new Error('world.interiors: cell ' + cell.id + ' unknown host route ' + cell.routeId)
      if (!cell.layers?.collision?.records?.length || !cell.layers?.visual?.records?.length) throw new Error('world.interiors: cell ' + cell.id + ' needs collision + visual records')
      if (!cell.bounds || !Array.isArray(cell.bounds.min) || !Array.isArray(cell.bounds.max)) throw new Error('world.interiors: cell ' + cell.id + ' needs bounds')
    }
  }
  validateStreamingContract(manifest)
  // W31 walkable union seam: the manifest was projected from the spatial root + union manifest and
  // carries walkableUnion.chunkIds; physicsWorld suppresses legacy duplicate collision docs while active.
  const wu = (manifest as unknown as { walkableUnion?: { active?: boolean; contentHash?: string; manifest?: string; chunkIds?: string[] } }).walkableUnion
  if (wu?.active === true && typeof wu.contentHash === 'string') {
    activateWalkableUnion({ contentHash: wu.contentHash, manifest: wu.manifest, chunkIds: Array.isArray(wu.chunkIds) ? wu.chunkIds : undefined })
  }
  return new WorldDatabase(manifest, { baseUrl: options.baseUrl ?? baseUrlOf(url) })
}