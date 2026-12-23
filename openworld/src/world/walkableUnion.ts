/**
 * W31 walkable-union runtime seam (src/world only; zero app.ts changes).
 *
 * When the world manifest carries `walkableUnion.active === true` (world.v4 today; world.v2/v3 after
 * the --project cutover), every route cell's `layers.collision` points at its combined walkable union
 * document (public/data/spatial/union/<cell>.collider-proxy.json). Those documents already contain
 * terrain + route ramp + landmark ground/shell/tree + street/tree/rail + portal masks.
 *
 * The legacy per-system collision documents (terrain-corridor 15 docs, 26 landmark collisions,
 * city-street colliders, street-C mainline colliders) are then redundant: physicsWorld skips
 * instantiating them (they would double every body). The fetch/parse call sites stay untouched until
 * the app.ts integration window; this seam only removes duplicate Havok bodies and exposes a
 * read-only debug view for the W31 e2e: globalThis.__walkableUnionDebug().
 *
 * Pure state module: no Babylon imports, safe in Node unit tests.
 */

export interface WalkableUnionActivation {
  contentHash: string
  manifest?: string
  chunkIds?: string[]
}

export interface WalkableUnionSuppressedDoc {
  cellId: string
  generator: string | null
  proxies: number
}

export interface WalkableUnionDebug {
  active: boolean
  contentHash: string | null
  manifest: string | null
  chunkCount: number
  unionDocsInstantiated: number
  unionDocIds: string[]
  unionProxiesInstantiated: number
  unionTrianglesInstantiated: number
  suppressedDocs: number
  suppressedProxies: number
  suppressed: WalkableUnionSuppressedDoc[]
  legacyDocsInstanced: number
}

interface State {
  active: boolean
  contentHash: string | null
  manifest: string | null
  chunkIds: Set<string>
  unionDocs: Set<string>
  unionProxies: number
  unionTriangles: number
  suppressed: WalkableUnionSuppressedDoc[]
  suppressedProxies: number
  legacyDocsInstanced: number
}

const state: State = {
  active: false,
  contentHash: null,
  manifest: null,
  chunkIds: new Set(),
  unionDocs: new Set(),
  unionProxies: 0,
  unionTriangles: 0,
  suppressed: [],
  suppressedProxies: 0,
  legacyDocsInstanced: 0,
}

export function activateWalkableUnion(activation: WalkableUnionActivation): void {
  state.active = true
  state.contentHash = activation.contentHash
  state.manifest = activation.manifest ?? null
  state.chunkIds = new Set(activation.chunkIds ?? [])
  state.unionDocs = new Set()
  state.unionProxies = 0
  state.unionTriangles = 0
  state.suppressed = []
  state.suppressedProxies = 0
  state.legacyDocsInstanced = 0
  ;(globalThis as { __walkableUnionDebug?: () => WalkableUnionDebug }).__walkableUnionDebug = walkableUnionDebug
}

export function deactivateWalkableUnion(): void {
  state.active = false
  state.contentHash = null
  state.manifest = null
  state.chunkIds = new Set()
  state.unionDocs = new Set()
  state.suppressed = []
  state.suppressedProxies = 0
  state.legacyDocsInstanced = 0
}

export function isWalkableUnionActive(): boolean { return state.active }

function generatorOf(doc: unknown): string | null {
  const g = (doc as { generator?: unknown } | null)?.generator
  return typeof g === 'string' ? g : null
}

/** A union document is the W31 combined walkable collider (generator stamped by build-walkable-union). */
export function isWalkableUnionDoc(doc: unknown): boolean {
  const g = generatorOf(doc)
  return !!g && g.includes('build-walkable-union')
}

/**
 * W37 interior cells (world.interiors.cells[].layers.collision) carry their own collider-proxy-v1
 * documents (generator contains 'build-w37-interiors'). They are NOT W31 union chunks (not counted
 * in union stats), but under union mode they must still be instantiated — they are the interior
 * floor/walls/furniture for the six W37 rooms. Only legacy duplicate systems stay suppressed.
 */
export function isW37InteriorColliderDoc(doc: unknown): boolean {
  const g = generatorOf(doc)
  return !!g && g.includes('build-w37-interiors')
}

/** True when an instantiated collision document is a superseded legacy duplicate under union mode. */
export function shouldSuppressLegacyCollision(doc: unknown): boolean {
  return state.active && !isWalkableUnionDoc(doc)
}

export function noteLegacyCollisionSuppressed(doc: unknown): void {
  const d = doc as { cellId?: unknown; proxies?: unknown } | null
  const cellId = typeof d?.cellId === 'string' ? d.cellId : '(unknown)'
  const proxies = Array.isArray(d?.proxies) ? d.proxies.length : 0
  state.suppressed.push({ cellId, generator: generatorOf(doc), proxies })
  state.suppressedProxies += proxies
}

export function noteUnionDocInstantiated(doc: unknown): void {
  const d = doc as { cellId?: unknown; proxies?: unknown } | null
  const cellId = typeof d?.cellId === 'string' ? d.cellId : '(unknown)'
  if (state.unionDocs.has(cellId)) return
  state.unionDocs.add(cellId)
  state.unionProxies += Array.isArray(d?.proxies) ? d.proxies.length : 0
  let tris = 0
  for (const p of (Array.isArray(d?.proxies) ? d.proxies : []) as Array<{ shape?: { type?: string; indices?: unknown[]; rows?: { s?: unknown[] }; lats?: unknown[] } }>) {
    const sh = p.shape
    if (!sh) continue
    if (sh.type === 'trimesh' && Array.isArray(sh.indices)) tris += sh.indices.length
    else if (sh.type === 'ramp' && sh.rows?.s && sh.lats) tris += (sh.rows.s.length - 1) * (sh.lats.length - 1) * 2
  }
  state.unionTriangles += tris
}

export function noteLegacyDocInstanced(): void { state.legacyDocsInstanced++ }

export function walkableUnionDebug(): WalkableUnionDebug {
  return {
    active: state.active,
    contentHash: state.contentHash,
    manifest: state.manifest,
    chunkCount: state.chunkIds.size,
    unionDocsInstantiated: state.unionDocs.size,
    unionDocIds: [...state.unionDocs].sort(),
    unionProxiesInstantiated: state.unionProxies,
    unionTrianglesInstantiated: state.unionTriangles,
    suppressedDocs: state.suppressed.length,
    suppressedProxies: state.suppressedProxies,
    suppressed: state.suppressed.slice(0, 80),
    legacyDocsInstanced: state.legacyDocsInstanced,
  }
}