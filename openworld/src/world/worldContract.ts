/** world.v2 contract types (+ world.v3 additive panorama attractions) — keep in sync with scripts/validate-world.mjs, scripts/attraction-contract.mjs and docs/adr/0001. */
export interface WorldLayerRecord {
  url: string
  bytes: number
  sha256: string
  schemaVersion: string
  triangles?: number
  [key: string]: unknown
}

export interface WorldLayer {
  format?: string
  bytes: number
  records: WorldLayerRecord[]
  triangles?: number
  bodies?: number
  rows?: number
  ground?: Record<string, unknown>
  // collider-proxy-v1 layer summaries (optional; must equal the document when present).
  proxies?: number
  semanticCounts?: Record<string, number>
  portals?: number
  overlapM?: number
  [key: string]: unknown
}

/** B4 per-cell navigation layer (format nav-cell-v1): extends the generic layer with block counts. */
export interface WorldNavigationLayer extends WorldLayer {
  format?: 'nav-cell-v1' | string
  nodes?: number
  edges?: number
  firstNodeId?: number
  lastNodeId?: number
  lanes?: number[]
}

/** B4 route-level navigation provenance (nav-graph-v1 manifest pointer + stats). */
export interface WorldRouteNavigation {
  format: 'nav-graph-v1' | string
  routeId?: string
  manifest: WorldLayerRecord & { url: string; bytes: number; sha256: string; schemaVersion: string }
  lanes?: number[]
  stats?: Record<string, unknown>
  portals?: number
  portalEdges?: number
  /** Streaming gate declaration before the navigation layer was attached (for projection/diff). */
  preNavStreaming?: WorldRouteStreaming | null
  [key: string]: unknown
}

/** B3 streaming layers (same order as WorldStreamer.STREAM_LAYERS). */
export type WorldStreamLayer = 'gameplay' | 'collision' | 'navigation' | 'visual' | 'audio' | 'hlod'

export interface WorldStreamingRetry {
  maxAttempts?: number
  baseMs?: number
  maxMs?: number
  jitter?: number
}

export interface WorldStreamingBudgets {
  maxVisualBytes?: number
  maxTotalBytes?: number
}

/**
 * B3 additive streaming config (docs/plans/B3-streamer-v2.md section 4). The three
 * legacy numbers stay required; every other field is optional for older snapshots.
 * `legacyRequired` is an explicit disclosure that `requiredLayers` is a transition
 * value (["collision"]) because gameplay/navigation layers are not delivered yet.
 */
export interface WorldRouteStreaming {
  lookaheadM: number
  unloadBehindM: number
  groundOverlapM: number
  keepBehindM?: number
  requiredLayers?: WorldStreamLayer[]
  legacyRequired?: boolean
  maxConcurrent?: number
  visualLookaheadM?: number
  layerTimeoutMs?: number
  stallAfterMs?: number
  evictGraceMs?: number
  teleportHoldMs?: number
  retry?: WorldStreamingRetry
  budgets?: WorldStreamingBudgets
}

export interface WorldBounds {
  min: [number, number, number]
  max: [number, number, number]
}

export interface WorldCellPrefetch {
  aheadM?: number
  keepBehindM?: number
}

export interface WorldCellBudgets {
  maxVisualBytes?: number
  maxTotalBytes?: number
}

export interface WorldCell {
  id: string
  title: string
  routeId: string
  s: [number, number]
  contentHash: string
  /** B3 additive: route | plaza | interior | hlod (default route). */
  kind?: 'route' | 'plaza' | 'interior' | 'hlod'
  bounds?: WorldBounds
  deps?: string[]
  prefetch?: WorldCellPrefetch
  budgets?: WorldCellBudgets
  layers: {
    visual: WorldLayer | null
    collision: WorldLayer | null
    navigation: WorldNavigationLayer | null
    gameplay: WorldLayer | null
    audio: WorldLayer | null
    hlod: WorldLayer | null
  }
  stats: { visualBytes: number; triangles: number; colliderBodies?: number; [key: string]: unknown }
}

export interface WorldRoute {
  id: string
  title: string
  kind: string
  sMin: number
  sMax: number
  guide: WorldLayerRecord
  spawn: { s: number }
  streaming: WorldRouteStreaming
  sourceIds: string[]
  cells: WorldCell[]
  notes: string[]
  /** B4: nav-graph-v1 manifest provenance for routes that deliver a navigation layer. */
  navigation?: WorldRouteNavigation
}

export interface WorldSourceRecord {
  id: string
  path: string
  role: string
  license: string
  confidence: string
  notes?: string
  bytes: number
  sha256: string
}

export interface WorldManifestV2 {
  schemaVersion: 'world.v2'
  worldId: string
  generatedAt: string
  generatedBy: string
  units: string
  crs: string
  contentHash: string
  routes: WorldRoute[]
  sources: WorldSourceRecord[]
  decisions: Array<{ id: string; status: string; confidence: string; [key: string]: unknown }>
  [key: string]: unknown
}

// ---------------------------------------------------------------------------
// world.v3 additive panorama attractions contract (PANORAMA-MASTERPLAN §2.2).
// world.v3 = world.v2 unchanged + attractions[] / attractionsHash / panorama{}.
// Types only: runtime still loads world.v2.json until a later cutover; the staged
// world.v3 contract is validated by scripts/validate-world.mjs and the independent
// P0 gate scripts/validate-panorama-gate.mjs. Keep in sync with
// world-src/schema/world.v3.schema.json + attraction.schema.json.
// ---------------------------------------------------------------------------

export const WORLD_ATTRACTION_CONTRACT = 'panorama-attractions-1'

/** Four chapters of route-stations.json stations[].chapter (NOT the §3.4 priority batches). */
export const WORLD_ATTRACTION_AREAS = ['山麓', '红门幽境', '中天云梯', '岱顶天街'] as const
export type WorldAttractionArea = (typeof WORLD_ATTRACTION_AREAS)[number]
export const WORLD_ATTRACTION_STATUSES = ['contract-only', 'partial', 'ready'] as const
export type WorldAttractionStatus = (typeof WORLD_ATTRACTION_STATUSES)[number]
export type WorldAttractionAssetState = 'missing' | 'staged' | 'ready'
export const WORLD_ATTRACTION_LOD_KEYS = ['lod0', 'lod1', 'hlod'] as const
export type WorldAttractionLodKey = (typeof WORLD_ATTRACTION_LOD_KEYS)[number]
export const WORLD_ATTRACTION_REF_KEYS = ['visual', 'collision', 'navigation', 'gameplay', 'audio'] as const
export type WorldAttractionRefKey = (typeof WORLD_ATTRACTION_REF_KEYS)[number]
export const WORLD_ATTRACTION_VIEW_REQUIRED = ['arrival', 'hero'] as const

export type WorldVec3 = [number, number, number]

/** Landmark placement anchor in current world coords (model origin). y === elevationM. NOT the station s point. */
export interface WorldAttractionAnchor {
  x: number
  y: number
  z: number
  yawDeg: number
  elevationM: number
  source?: string
  [key: string]: unknown
}

/** Route approach point: full-profile sample at station.s (arc length). navigation.entry = [x,y,z]. */
export interface WorldAttractionStationAnchor {
  s: number
  x: number
  y: number
  z: number
  yawDeg?: number
  elevationM: number
  source?: string
  [key: string]: unknown
}

export interface WorldAttractionBounds {
  min: WorldVec3
  max: WorldVec3
  center?: WorldVec3
  radiusM?: number
  basis?: string
  source?: string
  [key: string]: unknown
}

/** One visual LOD slot. state=missing => url/bytes/triangles/sha256 null; otherwise all hash-bound. */
export interface WorldAttractionLodState {
  state: WorldAttractionAssetState
  url: string | null
  bytes: number | null
  triangles: number | null
  /** 16-hex sha256 prefix (same convention as world.v2 layer records). */
  sha256: string | null
  sha256Full?: string | null
  schemaVersion?: string
  note?: string
  [key: string]: unknown
}

export interface WorldAttractionCollisionState {
  state: WorldAttractionAssetState
  url: string | null
  bytes: number | null
  sha256: string | null
  sha256Full?: string | null
  schemaVersion?: string
  note?: string
  [key: string]: unknown
}

export interface WorldAttractionLods {
  lod0: WorldAttractionLodState
  lod1: WorldAttractionLodState
  hlod: WorldAttractionLodState
}

export interface WorldAttractionView {
  id: string
  position: WorldVec3
  lookAt: WorldVec3
  fovDeg?: number
  role?: string
  name?: string
  source?: string
  note?: string
  [key: string]: unknown
}

/** Bindings into world-src/gameplay/d-mainline.content.json for the same stationId. */
export interface WorldAttractionGameplay {
  stampId: string
  stopId: string
  storyId: string
  sealInteractionId?: string
  stopDialogueId?: string
  questId?: string
  stageId?: string
  [key: string]: unknown
}

/** §2.2 binding rule: every ref must name the attraction's own stationId. */
export interface WorldAttractionRefs {
  visual: string
  collision: string
  navigation: string
  gameplay: string
  audio: string
}

export interface WorldAttractionNavigation {
  stationId: string
  routeId: string
  s: number
  /** MUST equal stationAnchor [x,y,z]. */
  entry: WorldVec3
  entryNodeId?: number | null
  entryNodeS?: number | null
  entryNodeDistanceM?: number | null
  [key: string]: unknown
}

export interface WorldAttractionSource {
  inventoryId: string
  legacyHotspotId: string
  origin: string
  inventoryPath?: string
  inventoryState?: 'ready' | 'fix' | 'rebuild' | null
  legacyManifest?: string
  legacyPlacement?: string
  legacyModelPath?: string | null
  legacyLod0Path?: string | null
  legacyLod1Path?: string | null
  ownerZone?: string | null
  aliasOf?: string | null
  [key: string]: unknown
}

export interface WorldAttractionLicense {
  status: string
  license?: string | null
  licenseEvidence?: string[] | null
  source?: string
  [key: string]: unknown
}

/** world.v3 attractions[] item: one per route station (stationId is the natural primary key). */
export interface WorldAttraction {
  id: string
  stationId: string
  order: number
  name: string
  englishName?: string | null
  type?: string | null
  s: number
  area: WorldAttractionArea
  status: WorldAttractionStatus
  anchor: WorldAttractionAnchor
  stationAnchor: WorldAttractionStationAnchor
  bounds: WorldAttractionBounds | null
  lods: WorldAttractionLods
  collision: WorldAttractionCollisionState
  views: WorldAttractionView[]
  audioZoneId: string
  gameplay: WorldAttractionGameplay
  refs: WorldAttractionRefs
  navigation?: WorldAttractionNavigation
  source: WorldAttractionSource
  license: WorldAttractionLicense | string
  /** Read-only legacy priors; not measured data. */
  prior?: Record<string, unknown>
  [key: string]: unknown
}

export interface WorldPanoramaMeta {
  contract: typeof WORLD_ATTRACTION_CONTRACT
  schema: string
  source: string
  sourceSha256: string
  sourceBytes: number
  generatedAt: string
  generatedBy: string
  stagedBy?: string
  stationSource: string
  stationSourceSha256: string
  stationSourceBytes: number
  anchorPrior?: string | null
  anchorPriorSha256?: string | null
  inventory?: string | null
  inventorySha256?: string | null
}

export interface WorldManifestV3 extends Omit<WorldManifestV2, 'schemaVersion'> {
  schemaVersion: 'world.v3'
  attractions: WorldAttraction[]
  /** sha256(JSON.stringify(attractions)) prefix-16. */
  attractionsHash: string
  panorama: WorldPanoramaMeta
}

/** Any manifest version the offline validators accept. Runtime worldDatabase still reads v2 only. */
export type WorldManifest = WorldManifestV2 | WorldManifestV3
