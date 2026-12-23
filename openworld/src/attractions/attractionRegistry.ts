/**
 * Panorama P1 attraction registry (task-94) — the runtime view of public/data/world.v3.json.
 *
 * world.v3 = canonical world.v2 + attractions[26] + attractionsHash + panorama{}.
 * This module is pure (no Babylon, no DOM) so TourDirector, unit tests and the app all
 * read the same records. The registry verifies the two content hashes before it is
 * handed to the app: attractionsHash is sha16(JSON.stringify(attractions)) and the
 * canonical routes contentHash must still be intact (world.v2 semantics unchanged).
 *
 * P1 rule of thumb: only attractions with views and a ready landmark LOD are visitable;
 * the other contract-only stations stay in the 26-entry overview as "待接入".
 */
import type { WorldAttraction, WorldAttractionView, WorldManifestV3, WorldVec3 } from '../world/worldContract.ts'

export const ATTRACTION_REGISTRY_URL = './data/world.v3.json'
export const ATTRACTION_REGISTRY_CONTRACT = 'panorama-attractions-1'

/** Old-site (already anchor-transformed, validated) cameras appended to the guided tour only. */
export const TOUR_EXTRA_VIEW_IDS = ['tiankuang', 'tiankuang_3q', 'zhengyangmen'] as const

export interface AttractionViewSummary {
  id: string
  name: string | null
  role: string | null
  fovDeg: number | null
  position: WorldVec3
  lookAt: WorldVec3
}

export interface AttractionSummary {
  id: string
  order: number
  name: string
  area: string
  s: number
  status: string
  viewIds: string[]
  viewCount: number
  visitable: boolean
  lod0: string
  lod1: string
  hlod: string
  collision: string
  lod0Triangles: number | null
  lod1Triangles: number | null
  anchor: { x: number; y: number; z: number; yawDeg: number }
  stationAnchor: { s: number; x: number; y: number; z: number }
}

export interface AttractionRegistryOverview {
  total: number
  visitable: number
  byStatus: Record<string, number>
  byArea: Record<string, number>
  lod0Ready: number
  lod1Ready: number
  hlodReady: number
  collisionReady: number
  views: number
}

export interface AttractionRegistryOptions {
  /** Verify contentHash + attractionsHash (default true). */
  verifyHashes?: boolean
  /** Optional exact attraction count guard (the canonical world.v3 has 26). */
  expectedCount?: number
}

function finite(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

export async function sha16(text: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) throw new Error('attraction-registry: crypto.subtle is required to verify world.v3 hashes (use localhost/https)')
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16)
}

/** Arrival first, hero second, then every other authored view in original order. */
export function orderedAttractionViews(attraction: WorldAttraction): WorldAttractionView[] {
  const views = Array.isArray(attraction.views) ? attraction.views.slice() : []
  const out: WorldAttractionView[] = []
  const used = new Set<string>()
  for (const wanted of ['arrival', 'hero']) {
    const hit = views.find((v) => v.id === wanted)
    if (hit && !used.has(hit.id)) { out.push(hit); used.add(hit.id) }
  }
  for (const v of views) if (!used.has(v.id)) { out.push(v); used.add(v.id) }
  return out
}

export function viewSummary(view: WorldAttractionView): AttractionViewSummary {
  return {
    id: view.id,
    name: view.name ?? null,
    role: view.role ?? null,
    fovDeg: finite(view.fovDeg) ? view.fovDeg : null,
    position: [view.position[0], view.position[1], view.position[2]],
    lookAt: [view.lookAt[0], view.lookAt[1], view.lookAt[2]],
  }
}

export class AttractionRegistry {
  readonly manifest: WorldManifestV3
  readonly attractions: readonly WorldAttraction[]
  private readonly byId = new Map<string, WorldAttraction>()

  constructor(manifest: WorldManifestV3) {
    if (!manifest || typeof manifest !== 'object') throw new Error('attraction-registry: manifest must be an object')
    if (manifest.schemaVersion !== 'world.v3') throw new Error('attraction-registry: expected schemaVersion world.v3, got ' + String(manifest.schemaVersion))
    if (!Array.isArray(manifest.attractions) || manifest.attractions.length === 0) throw new Error('attraction-registry: world.v3 has no attractions[]')
    if (!manifest.panorama || manifest.panorama.contract !== ATTRACTION_REGISTRY_CONTRACT) {
      throw new Error('attraction-registry: panorama.contract != ' + ATTRACTION_REGISTRY_CONTRACT)
    }
    for (const a of manifest.attractions) {
      const id = a?.stationId ?? a?.id
      if (typeof id !== 'string' || !id) throw new Error('attraction-registry: attraction without stationId')
      if (a.id !== a.stationId) throw new Error('attraction-registry: id != stationId for ' + id)
      if (this.byId.has(id)) throw new Error('attraction-registry: duplicate stationId ' + id)
      if (!finite(a.s)) throw new Error('attraction-registry: attraction ' + id + ' has non-finite s')
      if (!Array.isArray(a.views)) throw new Error('attraction-registry: attraction ' + id + ' has no views[]')
      this.byId.set(id, a)
    }
    this.manifest = manifest
    this.attractions = manifest.attractions
  }

  get size(): number { return this.attractions.length }
  ids(): string[] { return this.attractions.map((a) => a.stationId) }
  list(): WorldAttraction[] { return this.attractions.slice() }
  has(id: string): boolean { return this.byId.has(id) }
  get(id: string): WorldAttraction | null { return this.byId.get(id) ?? null }

  require(id: string): WorldAttraction {
    const a = this.byId.get(id)
    if (!a) throw new Error('attraction-registry: unknown station "' + String(id) + '" (known: ' + this.ids().slice(0, 5).join(', ') + ', ...)')
    return a
  }

  views(id: string): WorldAttractionView[] {
    const a = this.require(id)
    return orderedAttractionViews(a)
  }

  view(id: string, viewId: string): WorldAttractionView | null {
    const a = this.get(id)
    if (!a) return null
    return orderedAttractionViews(a).find((v) => v.id === viewId) ?? null
  }

  viewIds(id: string): string[] { return this.views(id).map((v) => v.id) }

  /**
   * Guided-tour camera list: contract views (arrival, hero, ...) + curated old-site legacy
   * cameras from the merged attraction's legacyViews (world coords, anchor-validated by P1).
   * These extras never change the world.v3 `views` contract (still arrival+hero).
   */
  tourViews(id: string): WorldAttractionView[] {
    const a = this.require(id)
    const out = orderedAttractionViews(a)
    const seen = new Set(out.map((v) => v.id))
    const legacy = (a as unknown as { legacyViews?: WorldAttractionView[] }).legacyViews
    // Per-attraction curated legacy cameras (P1 batch1): tourExtraViewIds = ordered legacy view ids.
    // daimiao keeps the original P1 follow-up list when the manifest has no explicit field.
    const extraField = (a as unknown as { tourExtraViewIds?: unknown }).tourExtraViewIds
    const wantedIds: readonly string[] = Array.isArray(extraField)
      ? extraField.filter((x): x is string => typeof x === 'string')
      : (a.stationId === 'daimiao' ? TOUR_EXTRA_VIEW_IDS : [])
    if (Array.isArray(legacy)) {
      for (const wanted of wantedIds) {
        if (seen.has(wanted)) continue
        const v = legacy.find((x) => x && x.id === wanted)
        if (v && Array.isArray(v.position) && Array.isArray(v.lookAt)) { out.push(v); seen.add(wanted) }
      }
    }
    return out
  }

  tourViewIds(id: string): string[] { return this.tourViews(id).map((v) => v.id) }

  /** An attraction can be entered only when it has at least one authored camera view. */
  visitable(id: string): boolean { return (this.get(id)?.views?.length ?? 0) > 0 }

  summary(id: string): AttractionSummary {
    const a = this.require(id)
    const views = orderedAttractionViews(a)
    return {
      id: a.stationId,
      order: a.order,
      name: a.name,
      area: a.area,
      s: a.s,
      status: a.status,
      viewIds: views.map((v) => v.id),
      viewCount: views.length,
      visitable: views.length > 0,
      lod0: a.lods.lod0.state,
      lod1: a.lods.lod1.state,
      hlod: a.lods.hlod.state,
      collision: a.collision.state,
      lod0Triangles: finite(a.lods.lod0.triangles) ? a.lods.lod0.triangles : null,
      lod1Triangles: finite(a.lods.lod1.triangles) ? a.lods.lod1.triangles : null,
      anchor: { x: a.anchor.x, y: a.anchor.y, z: a.anchor.z, yawDeg: a.anchor.yawDeg },
      stationAnchor: { s: a.stationAnchor.s, x: a.stationAnchor.x, y: a.stationAnchor.y, z: a.stationAnchor.z },
    }
  }

  summaries(): AttractionSummary[] {
    return this.attractions.slice().sort((a, b) => a.order - b.order).map((a) => this.summary(a.stationId))
  }

  overview(): AttractionRegistryOverview {
    const byStatus: Record<string, number> = {}
    const byArea: Record<string, number> = {}
    let lod0Ready = 0; let lod1Ready = 0; let hlodReady = 0; let collisionReady = 0; let views = 0; let visitable = 0
    for (const a of this.attractions) {
      byStatus[a.status] = (byStatus[a.status] ?? 0) + 1
      byArea[a.area] = (byArea[a.area] ?? 0) + 1
      if (a.lods.lod0.state === 'ready') lod0Ready++
      if (a.lods.lod1.state === 'ready') lod1Ready++
      if (a.lods.hlod.state === 'ready') hlodReady++
      if (a.collision.state === 'ready') collisionReady++
      views += a.views?.length ?? 0
      if (this.visitable(a.stationId)) visitable++
    }
    return { total: this.attractions.length, visitable, byStatus, byArea, lod0Ready, lod1Ready, hlodReady, collisionReady, views }
  }
}

/** Structural + content-hash gate in front of the runtime registry. */
export async function buildAttractionRegistry(manifest: WorldManifestV3, options: AttractionRegistryOptions = {}): Promise<AttractionRegistry> {
  if (options.verifyHashes !== false) {
    if (!Array.isArray(manifest?.routes)) throw new Error('attraction-registry: world.v3 has no routes[]')
    const content = await sha16(JSON.stringify(manifest.routes))
    if (content !== manifest.contentHash) throw new Error('attraction-registry: contentHash mismatch (' + manifest.contentHash + ' != ' + content + ')')
    const actualAttractions = await sha16(JSON.stringify(manifest.attractions))
    if (actualAttractions !== manifest.attractionsHash) throw new Error('attraction-registry: attractionsHash mismatch (' + manifest.attractionsHash + ' != ' + actualAttractions + ')')
  }
  const registry = new AttractionRegistry(manifest)
  if (options.expectedCount != null && registry.size !== options.expectedCount) {
    throw new Error('attraction-registry: expected ' + options.expectedCount + ' attractions, got ' + registry.size)
  }
  return registry
}

export async function loadAttractionRegistry(url = ATTRACTION_REGISTRY_URL, options: AttractionRegistryOptions & { fetchImpl?: typeof fetch } = {}): Promise<AttractionRegistry> {
  const f = options.fetchImpl ?? fetch
  const res = await f(url)
  if (!res.ok) throw new Error('attraction-registry: HTTP ' + res.status + ' for ' + url)
  const manifest = (await res.json()) as WorldManifestV3
  return buildAttractionRegistry(manifest, options)
}