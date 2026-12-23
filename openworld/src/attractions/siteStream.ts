/**
 * W24 (task-142): pure s-window site streaming decision for the 26 panorama landmarks.
 *
 * The user-facing problem: only 岱庙 was resident while running the route; every other
 * attraction stayed absent until a map click called enterStation(). This module is the
 * deterministic policy the app applies every frame: station landmarks (visual LOD0/LOD1/
 * HLOD + collision proxy) live inside a window around the player's route arc-length s and
 * are unloaded once they fall outside the hysteresis band.
 *
 * Pure (no DOM/Babylon): unit-testable with synthetic stations. App-side effects live in
 * app.ts (loadSiteRuntime / unloadSiteRuntime / tickSiteStream).
 */

export interface SiteStreamStation { stationId: string; s: number }

export interface SiteStreamOptions {
  /** Pre-load window radius around the current s (metres of route arc length). */
  loadWindowS: number
  /** Keep already-loaded sites within this radius (hysteresis; must be > loadWindowS). */
  unloadWindowS: number
  /** Maximum number of non-pinned resident sites. 0 = unlimited. */
  maxResident: number
}

export const SITE_STREAM_DEFAULTS: Readonly<SiteStreamOptions> = Object.freeze({
  loadWindowS: 260,
  unloadWindowS: 420,
  maxResident: 4,
})

export interface SiteStreamDecision {
  currentS: number
  /** Stations that should be resident after this decision, nearest-first (pinned first). */
  desired: string[]
  /** Desired but not currently loaded -> start loading (nearest-first). */
  missing: string[]
  /** Loaded but no longer desired -> dispose visual + collision. */
  unload: string[]
  /** Loaded stations that stay resident (including pinned). */
  keep: string[]
  /** Loaded input, normalised. */
  loaded: string[]
  /** Pinned input (e.g. the active tour station). */
  pinned: string[]
  /** |station.s - currentS| for every station in the input list (rounded to 0.1 m). */
  distances: Record<string, number>
}

/**
 * Decide which sites should be resident for `currentS`.
 *
 *  - desired = pinned + stations within loadWindowS + already-loaded stations still inside the
 *    unloadWindowS hysteresis band.
 *  - non-pinned desired are capped to maxResident, closest first.
 *  - loaded stations not desired are unloaded. Pinned stations are never unloaded.
 */
export function decideSiteStream(
  stations: readonly SiteStreamStation[],
  loadedIds: Iterable<string>,
  currentS: number,
  pinnedIds: Iterable<string> = [],
  options: Partial<SiteStreamOptions> = {},
): SiteStreamDecision {
  const opts: SiteStreamOptions = { ...SITE_STREAM_DEFAULTS, ...options }
  const loadW = Math.max(0, Number(opts.loadWindowS) || 0)
  const unloadW = Math.max(loadW, Number(opts.unloadWindowS) || loadW)
  const maxResident = Math.max(0, Math.floor(Number(opts.maxResident) || 0))
  const sNow = Number.isFinite(currentS) ? currentS : 0

  const pinned = new Set<string>(pinnedIds)
  const loaded = new Set<string>(loadedIds)
  const byId = new Map<string, SiteStreamStation>()
  for (const st of stations) byId.set(st.stationId, st)

  const distances: Record<string, number> = {}
  for (const st of stations) distances[st.stationId] = Math.round(Math.abs(st.s - sNow) * 10) / 10

  const distOf = (id: string): number => distances[id] ?? Number.POSITIVE_INFINITY
  const byDistance = (a: string, b: string): number => distOf(a) - distOf(b) || (a < b ? -1 : a > b ? 1 : 0)

  // Always desired: pinned (even if loaded state is stale / unknown).
  const pinnedList = [...pinned].filter((id) => byId.has(id) || loaded.has(id)).sort(byDistance)

  // Candidate non-pinned: in the load window OR (already loaded and still inside the unload band).
  const inLoad: string[] = []
  const hysteresis: string[] = []
  for (const st of stations) {
    if (pinned.has(st.stationId)) continue
    const d = distOf(st.stationId)
    if (d <= loadW) inLoad.push(st.stationId)
    else if (loaded.has(st.stationId) && d <= unloadW) hysteresis.push(st.stationId)
  }
  inLoad.sort(byDistance)
  hysteresis.sort(byDistance)

  // Capacity applies to non-pinned candidates: nearest first. The hysteresis band only keeps
  // already-loaded sites that still fit; fresh load candidates take priority over stale ones only
  // when they are closer (the combined sort below does exactly that).
  const combined = [...inLoad, ...hysteresis].sort(byDistance)
  const capped = maxResident > 0 ? combined.slice(0, maxResident) : combined

  const keepSet = new Set<string>([...pinnedList, ...capped])
  const desired = [...pinnedList, ...capped]

  const missing = desired.filter((id) => !loaded.has(id))
  const keep = desired.filter((id) => loaded.has(id) || pinned.has(id))
  const unload = [...loaded].filter((id) => !keepSet.has(id)).sort()

  return {
    currentS: Math.round(sNow * 1000) / 1000,
    desired,
    missing,
    unload,
    keep,
    loaded: [...loaded].sort(),
    pinned: pinnedList,
    distances,
  }
}

/**
 * Tier selection for a loaded attraction by camera distance (m).
 *   d <= lod0DistanceM                  -> 'lod0' (full world-baked detail)
 *   d <= lod0DistanceM * LOD1_FACTOR    -> 'lod1' (light proxy)
 *   beyond                              -> 'hlod' (vertex-cluster massing, far view)
 * Returns null when the required slot is not available.
 */
export const SITE_LOD1_FACTOR = 2

export function pickSiteLod(
  distanceM: number,
  lod0DistanceM: number,
  available: readonly string[] = ['lod0', 'lod1', 'hlod'],
  previous: string | null = null,
  hysteresisM = 4,
): 'lod0' | 'lod1' | 'hlod' | null {
  const t0 = Math.max(1, Number(lod0DistanceM) || 60)
  const t1 = t0 * SITE_LOD1_FACTOR
  const has = (k: string): boolean => available.includes(k)
  const d = Number.isFinite(distanceM) ? Math.max(0, distanceM) : Number.POSITIVE_INFINITY
  let want: 'lod0' | 'lod1' | 'hlod' = d <= t0 ? 'lod0' : d <= t1 ? 'lod1' : 'hlod'
  // Hysteresis at both tier boundaries: stay in the previous tier inside the band.
  if (previous === 'lod0' && want === 'lod1' && d < t0 + hysteresisM) want = 'lod0'
  if (previous === 'lod1' && want === 'lod0' && d > t0 - hysteresisM) want = 'lod1'
  if (previous === 'lod1' && want === 'hlod' && d < t1 + hysteresisM) want = 'lod1'
  if (previous === 'hlod' && want === 'lod1' && d > t1 - hysteresisM) want = 'hlod'
  if (has(want)) return want
  // Fallback to the next available coarser tier, then finer.
  for (const k of ['hlod', 'lod1', 'lod0'] as const) if (has(k)) return k
  return null
}
/** Compact debug summary for the app's siteStream() API / e2e evidence. */
export interface SiteStreamSummary {
  currentS: number
  desiredCount: number
  missingCount: number
  unloadCount: number
  keepCount: number
  desired: string[]
  missing: string[]
  unload: string[]
  pinned: string[]
}

export function siteStreamDecisionSummary(d: SiteStreamDecision): SiteStreamSummary {
  return {
    currentS: d.currentS,
    desiredCount: d.desired.length,
    missingCount: d.missing.length,
    unloadCount: d.unload.length,
    keepCount: d.keep.length,
    desired: d.desired,
    missing: d.missing,
    unload: d.unload,
    pinned: d.pinned,
  }
}
