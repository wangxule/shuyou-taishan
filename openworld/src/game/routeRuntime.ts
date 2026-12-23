/**
 * B3 M4 route runtime: the default ZoneRuntime for ALL routes. Wraps WorldStreamer
 * behind the existing ZoneRuntime hooks (the legacy streetWorld / stairsWorld
 * loaders are retired and no longer imported by app.ts).
 *
 * Guide/spawn/lowestAllowedY are still route bootstrap data (same as the legacy
 * streetWorld / stairsWorld loaders); ALL loaded/pending/attempt state lives in
 * the WorldStreamer instance. app.ts only calls:
 *   tickFrame(dtMs)  - once per rendered frame (streamer clock, dispatch, retries)
 *   tickStreaming(s) - anchor update after each physics step
 *   ensureCoverage(s)- await required-layer gate before simulate steps
 *   isCovered(s)     - strict gate (required layers committed; out of range = false)
 *   streamingInfo()  - compatible HUD/state projection + v2 diagnostics
 */
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js'
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js'
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import type { Scene } from '@babylonjs/core/scene.js'
import { fetchJson, streetAtS, type CorridorProfile, type StreetColliderData } from './data'
import { createCorridorGuide, createStreetGuide, type RouteGuide } from './routeGuide'
import { buildStairSurface, type StairSurface } from './footIK'
import type { LoadStats, ZoneRuntime } from './zone'
import type { WorldRoute } from '../world/worldContract'
import type { WorldDatabase } from '../world/worldDatabase'
import {
  WorldStreamer,
  routeCellAtS,
  type StreamerDatabase,
  type StreamerEvent,
  type StreamerSnapshot,
} from '../world/worldStreamer'
import { createAudioLayerLoader, createCollisionLayerLoader, createGameplayLayerLoader, createHlodLayerLoader, createNavigationLayerLoader, createVisualLayerLoader, type VisualLayerResource } from '../world/streamerLoaders'
import type { CollisionCellInstance } from '../world/physicsWorld'
import { InteriorRuntime, interiorCellListFromManifest, type InteriorChangeEvent } from './interiorRuntime'

export interface StreamerProgress { phase: string; loaded?: number; total?: number }

export interface StreamerEventLite { t: number; kind: string; cell: string; s: number }

export interface StreamerZoneSnapshot extends StreamerSnapshot {
  mode: 'v2'
  legacyEvents: StreamerEventLite[]
}

export interface StreamerZoneRuntime extends ZoneRuntime {
  mode: 'v2'
  /** W37: portal-lease interior cell runtime (same WorldStreamer instance). */
  interiors: InteriorRuntime
  tickFrame(dtMs: number): void
  streamerSnapshot(): StreamerZoneSnapshot
  retryStreaming(cellId?: string): boolean
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

/** Map new streamer events onto the legacy {t,kind,cell,s} shape the HUD/tests already read. */
export function projectLegacyEvents(events: readonly StreamerEvent[], s: number): StreamerEventLite[] {
  const out: StreamerEventLite[] = []
  for (const ev of events) {
    let kind: string | null = null
    let cell = ''
    switch (ev.type) {
      case 'layer.start': kind = 'load-start'; cell = ev.cellId; break
      case 'cell.loaded': kind = 'load-end'; cell = ev.cellId; break
      case 'cell.evicted': kind = 'unload'; cell = ev.cellId; break
      case 'layer.failed': kind = ev.terminal ? 'load-failed' : 'load-retry'; cell = ev.cellId; break
      case 'cell.failed': kind = 'cell-failed'; cell = ev.cellId; break
      case 'cell.cancelled': kind = 'cancel'; cell = ev.cellId; break
      case 'stream.stalled': kind = 'stall'; cell = ev.waitingFor[0]?.cellId ?? ''; break
      case 'cell.visualReady': kind = 'visual-ready'; cell = ev.cellId; break
      default: break
    }
    if (kind) out.push({ t: Math.round(ev.at), kind, cell, s: +s.toFixed(1) })
  }
  return out
}

export async function loadStreamerZone(
  scene: Scene,
  onProgress: ((p: StreamerProgress) => void) | undefined,
  route: WorldRoute,
  db: WorldDatabase,
  options?: { onInteriorChange?: (event: InteriorChangeEvent) => void },
): Promise<StreamerZoneRuntime> {
  const t0 = performance.now()
  const isStreet = route.kind === 'street'
  onProgress?.({ phase: isStreet ? '读取标准化路线与 cell…' : '读取十八盘剖面与 cell…' })
  const tf = performance.now()
  let guide: RouteGuide
  let stairSurface: StairSurface | null = null
  let spawn: Vector3
  let spawnYaw: number
  let lowestAllowedY: number
  let hemi: HemisphericLight
  let sun: DirectionalLight
  if (isStreet) {
    const data = await fetchJson<StreetColliderData>('./data/' + route.guide.url)
    guide = createStreetGuide(data)
    const start = streetAtS(data, route.spawn.s)
    spawn = new Vector3(start.x, start.y + 0.08, start.z)
    spawnYaw = guide.yawTo(start)
    lowestAllowedY = Math.min(...data.lane.points.map((p) => p[2])) - 7
    scene.clearColor = new Color4(0.43, 0.58, 0.71, 1)
    scene.ambientColor = new Color3(0.25, 0.28, 0.3)
    hemi = new HemisphericLight('street-sky-fill', new Vector3(0.2, 1, -0.15), scene)
    hemi.intensity = 0.85
    hemi.diffuse = new Color3(0.76, 0.85, 1)
    hemi.groundColor = new Color3(0.23, 0.2, 0.16)
    sun = new DirectionalLight('street-sun', new Vector3(-0.45, -0.8, 0.38), scene)
    sun.position = new Vector3(-30, 80, -40)
    sun.intensity = 2.6
    sun.diffuse = new Color3(1, 0.87, 0.68)
  } else {
    const profile = await fetchJson<CorridorProfile>('./data/' + route.guide.url)
    guide = createCorridorGuide(profile, route.sMin, route.sMax)
    // W38: rebuild the W23 stair tread index (same 6249-step grouping as the stair builder).
    stairSurface = buildStairSurface(profile)
    const spawnRow = guide.atS(route.spawn.s)
    spawn = new Vector3(spawnRow.x, spawnRow.y + 0.1, spawnRow.z)
    spawnYaw = Math.atan2(spawnRow.tx, spawnRow.tz)
    let lowest = Infinity
    for (let i = 0; i < profile.arrays.s.length; i++) {
      const s = profile.arrays.s[i]
      if (s >= route.sMin && s <= route.sMax) lowest = Math.min(lowest, profile.arrays.y[i])
    }
    lowestAllowedY = lowest - 4
    scene.clearColor = new Color4(0.46, 0.6, 0.72, 1)
    scene.ambientColor = new Color3(0.22, 0.26, 0.29)
    hemi = new HemisphericLight('stairs-sky-fill', new Vector3(0.2, 1, -0.1), scene)
    hemi.intensity = 0.85
    hemi.diffuse = new Color3(0.76, 0.85, 1)
    hemi.groundColor = new Color3(0.24, 0.21, 0.16)
    sun = new DirectionalLight('stairs-sun', new Vector3(-0.45, -0.8, 0.38), scene)
    sun.intensity = 2.5
    sun.diffuse = new Color3(1, 0.88, 0.7)
  }
  const fetchMs = performance.now() - tf

  const firstCell = routeCellAtS(route, clampNumber(route.spawn.s, route.sMin, route.sMax)) ?? route.cells[0]
  onProgress?.({
    phase: isStreet ? '加载当前街段 cell…' : '加载十八盘当前 cell…',
    loaded: 0,
    total: firstCell.layers.visual?.bytes ?? 0,
  })

  const timings = new Map<string, { collisionMs?: number; visualMs?: number }>()
  const startedAt = new Map<string, number>()
  const visualLoader = createVisualLayerLoader(scene, {
    resolvePageRelativeUrls: !isStreet,
    onProgress: (cellId, loaded, total) => {
      if (cellId === firstCell.id) onProgress?.({ phase: isStreet ? '加载当前街段视觉…' : '加载十八盘视觉…', loaded, total })
    },
  })
  const collisionLoader = createCollisionLayerLoader(scene, db, { verifyRecord: true })
  // B4: navigation gate layer (nav-cell-v1 blocks). Registered for all routes; it is
  // only demanded when route.streaming.requiredLayers includes 'navigation' (staged
  // B4 world.v2.b4.json for full) or a cell carries a navigation layer.
  const navigationLoader = createNavigationLayerLoader({ verifyRecord: true })
  // W39 (task-156): optional six-layer loaders. gameplay/audio/hlod are NOT in requiredLayers
  // (gate remains collision+navigation); hlod/audio are display/prefetch layers, gameplay can be
  // requested explicitly. The WorldStreamer owns scheduling/retry/dispose for all of them.
  const gameplayLoader = createGameplayLayerLoader()
  const audioLoader = createAudioLayerLoader()
  const hlodLoader = createHlodLayerLoader(scene)
  // W46: merged static cells are 40–90 MB embedded GLBs (498 MB if .gltf+textures) — a 15 s layer timeout
  // is too tight (22 s measured for external-texture full-009). For a merged route: layerTimeoutMs 180 s
  // (configurable via ?layerTimeoutMs= >= 60000) + raised byte budgets so big merged cells are not skipped.
  const mergedRoute = route.cells.some((c) => (c.layers?.visual as { merged?: unknown } | null)?.merged === true)
  let mergedStreamerConfig: { layerTimeoutMs?: number; maxVisualBytes?: number; maxTotalBytes?: number } | undefined
  if (mergedRoute) {
    let timeoutMs = 180000
    try {
      const q = Number(new URLSearchParams(location.search).get('layerTimeoutMs'))
      if (Number.isFinite(q) && q >= 60000) timeoutMs = q
    } catch { /* non-browser */ }
    mergedStreamerConfig = { layerTimeoutMs: timeoutMs, maxVisualBytes: 512 * 1024 * 1024, maxTotalBytes: 768 * 1024 * 1024 }
  }
  const streamer = new WorldStreamer({
    db: db as unknown as StreamerDatabase,
    loaders: { visual: visualLoader, collision: collisionLoader, navigation: navigationLoader, gameplay: gameplayLoader, audio: audioLoader, hlod: hlodLoader },
    ...(mergedStreamerConfig ? { config: mergedStreamerConfig } : {}),
  })
  // W37: portal-lease interior runtime — the SAME WorldStreamer instance acquires/releases
  // world.interiors.cells (collision/navigation forced by the host route's requiredLayers closure;
  // gameplay/visual/audio/hlod requested by the lease). No parallel loader system.
  const interiors = new InteriorRuntime({ streamer, cells: interiorCellListFromManifest(db.manifest), onInsideChange: options?.onInteriorChange })
  streamer.on('layer.start', (ev) => { startedAt.set(ev.cellId + '|' + ev.layer, performance.now()) })
  streamer.on('layer.ready', (ev) => {
    const t = startedAt.get(ev.cellId + '|' + ev.layer)
    if (t === undefined) return
    const ms = performance.now() - t
    const cellTiming = timings.get(ev.cellId) ?? {}
    if (ev.layer === 'collision') cellTiming.collisionMs = ms
    if (ev.layer === 'visual') cellTiming.visualMs = ms
    timings.set(ev.cellId, cellTiming)
  })

  let disposed = false
  let currentS = route.spawn.s
  let lastAnchorS = clampNumber(route.spawn.s, route.sMin, route.sMax)
  let dirSign: 1 | -1 = 1
  let lastPos: { x: number; y: number; z: number } | null = null
  const rememberPos = (pos?: { x: number; y?: number; z: number } | null): void => {
    if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.z)) lastPos = { x: pos.x, y: Number.isFinite(pos.y) ? (pos.y as number) : 0, z: pos.z }
  }

  const sleep0 = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0) })

  /** Anchor update: direction from s movement, >20 m jump = teleport hold. */
  function updateAnchor(s: number): void {
    if (disposed) return
    currentS = s
    const cs = clampNumber(s, route.sMin, route.sMax)
    const delta = cs - lastAnchorS
    const teleport = Math.abs(delta) > 20
    if (teleport) dirSign = 1
    else if (Math.abs(delta) > 0.25) dirSign = delta > 0 ? 1 : -1
    lastAnchorS = cs
    streamer.setAnchor({ kind: 'route', routeId: route.id, s: cs, dirSign }, teleport ? { teleport: true } : undefined)
    interiors.update(lastPos)
  }

  /**
   * Drive the streamer while waiting for a ticket. simulate() is a synchronous
   * tick loop with no rAF, so this lets the streamer's logical clock advance
   * (dispatch / timeouts / retry backoff) without changing the physics steps.
   */
  async function awaitTicket<T>(promise: Promise<T>): Promise<T> {
    const settled = promise.then((value) => ({ ok: true as const, value }), (error) => ({ ok: false as const, error }))
    // W-03: advance the streamer's logical clock by real elapsed wall time, NOT a fixed 16 ms
    // per setTimeout(0) turn. Chromium clamps nested timers to ~4 ms, so the old pump ran the
    // streamer clock ~3.6x faster than wall time (a 5 s collision fetch was declared "15000ms
    // timeout" after ~3.7 s and retried/halted). Cap per tick so a long pause cannot jump it.
    let lastAt = performance.now()
    for (;;) {
      const now = performance.now()
      const dt = Math.max(0, Math.min(250, now - lastAt))
      lastAt = now
      streamer.tick(dt)
      interiors.update(lastPos)
      const result = await Promise.race([settled, sleep0().then(() => null)])
      if (result) {
        if (result.ok) return result.value
        throw result.error
      }
    }
  }

  // W39 layer-completion debug hook (e2e): explicit layer requests routed through the same streamer
  // pump as the bootstrap tickets, plus raw snapshot/getLayer access. No app.ts change.
  ;(globalThis as unknown as { __w39Streamer?: unknown }).__w39Streamer = {
    ensureLayers: (cellId: string, layers: string[]) => awaitTicket(streamer.ensure(cellId, layers as never, { priority: 'critical' })),
    request: (cellId: string, layers: string[]) => streamer.request(cellId, { layers: layers as never, priority: 'critical' }),
    snapshot: () => streamer.snapshot(),
    getLayer: (cellId: string, layer: string) => streamer.getLayer(cellId, layer as never),
    tick: (dtMs = 0) => streamer.tick(dtMs),
  }

  // ---- bootstrap: anchor at spawn, await the required gate (collision), not visual ----
  streamer.setAnchor({ kind: 'route', routeId: route.id, s: lastAnchorS, dirSign: 1 })
  const initTicket = streamer.ensure(firstCell.id)
  try {
    await awaitTicket(initTicket)
  } catch (error) {
    await streamer.dispose()
    hemi.dispose(); sun.dispose()
    throw error
  }
  streamer.tick(0)

  const firstCollision = streamer.getLayer<CollisionCellInstance>(firstCell.id, 'collision')
  const firstVisual = streamer.getLayer<VisualLayerResource>(firstCell.id, 'visual')
  const firstTiming = timings.get(firstCell.id) ?? {}
  const firstStats = firstCell.stats ?? {}

  const requiredLayers = Array.isArray(route.streaming?.requiredLayers) ? route.streaming.requiredLayers : []
  const navRequired = requiredLayers.includes('navigation')
  const notes: string[] = [
    'B3: WorldStreamer v2 route runtime (default for all routes) — anchor-window prefetch, gate-first layer order, maxConcurrent=2, abort/retry/backoff, byte budgets.',
    navRequired
      ? 'B3/B4: route.streaming.requiredLayers = ' + JSON.stringify(requiredLayers) + (route.streaming?.legacyRequired === true ? ' (legacyRequired=true)' : '') + '; navigation is a required gate layer (nav-cell-v1 blocks, loader registered).'
      : 'B3: route.streaming.requiredLayers is explicitly ["collision"] (legacyRequired=true) because gameplay/navigation layers are not delivered yet; this is a transition gate, not the final B3 triad.',
  ]
  if (navRequired) notes.push('B4: navigation gate = verified nav-cell-v1 per-cell blocks (bytes/sha256 checked); cross-cell portal edges live in route.navigation.manifest (loadNavigationManifest).')
  if (firstCollision) notes.push('B2: collision is instantiated from collider-proxy-v1 documents (one static Havok shape per proxy, filter masks applied); guide is navigation only.')

  const stats: LoadStats = {
    zone: route.id,
    startedAt: new Date().toISOString(),
    fetchMs: +fetchMs.toFixed(1),
    glbLoadMs: +(firstTiming.visualMs ?? 0).toFixed(1),
    physicsMs: +(firstTiming.collisionMs ?? 0).toFixed(1),
    totalMs: +(performance.now() - t0).toFixed(1),
    glbBytes: firstCell.layers.visual?.bytes ?? 0,
    colliderBytes: firstCollision?.bytes ?? firstCell.layers.collision?.bytes ?? 0,
    glbTriangles: firstVisual?.triangles ?? Number(firstStats.triangles ?? 0),
    glbMeshes: firstVisual?.meshes.length ?? 0,
    colliderBodies: firstCollision?.bodies.length ?? Number(firstStats.colliderBodies ?? 0),
    groundTriangles: firstCollision?.groundTriangles ?? 0,
    ...(firstCollision ? { colliderProxies: firstCollision.proxies, collisionDocBytes: firstCollision.bytes } : {}),
    notes,
  }

  // The gate (collision) opens before visual finishes; backfill the first-cell runtime
  // counters from the visual resource as soon as it commits (parity with legacy stats).
  streamer.on('layer.ready', (ev) => {
    if (ev.cellId !== firstCell.id || ev.layer !== 'visual') return
    const v = streamer.getLayer<VisualLayerResource>(firstCell.id, 'visual')
    if (!v) return
    stats.glbMeshes = v.meshes.length
    stats.glbTriangles = v.triangles
    const tm = timings.get(firstCell.id)
    if (tm?.visualMs !== undefined) stats.glbLoadMs = +tm.visualMs.toFixed(1)
  })

  function streamingInfo() {
    const snap = streamer.snapshot()
    const cell = routeCellAtS(route, currentS)
    return {
      current: cell?.id ?? null,
      loaded: snap.loaded,
      pending: [...new Set(snap.pending.map((p) => p.cellId))],
      loadedBytes: snap.loadedBytes,
      cells: route.cells.length,
      events: projectLegacyEvents(snap.events, currentS).slice(-80),
      mode: 'v2' as const,
      visualLoaded: snap.visualLoaded,
      desired: snap.desired,
      active: snap.active,
      peakBytes: snap.peakBytes,
      budgetBytes: snap.budgetBytes,
      failed: snap.failed,
      counters: { ...snap.counters } as unknown as Record<string, number>,
    }
  }

  function tickStreaming(s: number, pos?: { x: number; y?: number; z: number }): void {
    if (disposed) return
    rememberPos(pos)
    updateAnchor(s)
    interiors.update(lastPos)
    streamer.tick(0)
  }

  function tickFrame(dtMs: number, pos?: { x: number; y?: number; z: number }): void {
    if (disposed) return
    rememberPos(pos)
    streamer.tick(dtMs)
    interiors.update(lastPos)
  }

  async function ensureCoverage(s: number, pos?: { x: number; y?: number; z: number }): Promise<void> {
    if (disposed) return
    rememberPos(pos)
    updateAnchor(s)
    const cs = clampNumber(s, route.sMin, route.sMax)
    const cell = routeCellAtS(route, cs)
    if (!cell) throw new Error(`streamer: s ${s} is outside route ${route.id} (${route.sMin}..${route.sMax})`)
    streamer.tick(0)
    interiors.update(lastPos)
    if (streamer.isCovered(cs)) { streamer.tick(0); return }
    await awaitTicket(streamer.ensure(cell.id))
    streamer.tick(0)
    interiors.update(lastPos)
  }

  function isCovered(s: number): boolean {
    if (disposed) return false
    // Strict: isCovered returns false outside the route range (WorldStreamer invariant I2).
    return streamer.isCovered(s)
  }

  function retryStreaming(cellId?: string): boolean {
    if (disposed) return false
    const snap = streamer.snapshot()
    const ids = cellId ? [cellId] : [...new Set(snap.failed.map((f) => f.cellId))]
    if (!ids.length) return false
    for (const id of ids) streamer.retry(id)
    streamer.tick(0)
    return true
  }

  function streamerSnapshot(): StreamerZoneSnapshot {
    const snap = streamer.snapshot()
    return { ...snap, mode: 'v2', legacyEvents: projectLegacyEvents(snap.events, currentS) }
  }

  return {
    id: route.id,
    title: route.title,
    guide,
    stairSurface,
    spawn,
    spawnYaw,
    lowestAllowedY,
    stats,
    ensureCoverage,
    tickStreaming,
    isCovered,
    streamingInfo,
    tickFrame,
    retryStreaming,
    streamerSnapshot,
    mode: 'v2',
    interiors,
    dispose() {
      if (disposed) return
      disposed = true
      interiors.dispose()
      hemi.dispose()
      sun.dispose()
      void streamer.dispose()
    },
  }
}
