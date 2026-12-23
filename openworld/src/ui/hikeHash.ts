/**
 * W35 hike-merge — #/hike hash entry + deep-link stop parser/router (pure, DOM-free core).
 *
 * Supported hash forms (the old site's public #/hike URLs must keep working):
 *   #/hike
 *   #/hike?stop=<stationId>         deep link to one of the 26 stations (e.g. shibapan)
 *   #/hike?area=<legacyArea>        legacy HikePhysicsShell area alias → nearest station
 *   #/hike?s=<metres>               legacy corridor deep link (arc-length)
 *   #/hike?route=1                  legacy path-walk mode; the merged world has one walk (accepted, ignored)
 *
 * Only hash paths "/hike" (also "hike", with optional trailing slash) belong to hike mode.
 * Everything else (e.g. "#/", "#/hike-notes", "#/tour") is outside hike mode.
 */
import { MAP_STATIONS, type MapStationRecord } from './mapData.ts'

export type HikeStopSource = 'stop' | 'area' | 's' | null

export interface HikeHashRoute {
  /** True when this hash is the #/hike entry (with or without params). */
  hike: boolean
  /** Normalized hash (always starts with '#'). */
  hash: string
  /** Resolved station id (valid stop → area alias → numeric s nearest station), else null. */
  stopId: string | null
  /** Which parameter resolved stopId. */
  source: HikeStopSource
  /** Raw ?stop= value (trimmed), if any. */
  rawStop: string | null
  /** Non-null when ?stop= named a station that does not exist — never silently jumps elsewhere. */
  invalidStop: string | null
  /** Legacy ?area= value (lower-cased), if any. */
  area: string | null
  /** True when ?area= was given but not known — old area links stay harmless. */
  invalidArea: string | null
  /** Legacy corridor arc-length from ?s= (metres, finite ≥ 0), else null. */
  sMeters: number | null
  /** Legacy ?route=1 path-walk link (the merged world accepts it as a normal hike walk). */
  legacyRoute: boolean
  /** Query string after the path ('' when none). */
  query: string
}

/**
 * Legacy HikePhysicsPage area ids → a representative station of the same part of the mountain.
 * (The merged openworld has one continuous route; area links jump to that area's station.)
 */
export const HIKE_AREA_STOP: Readonly<Record<string, string>> = Object.freeze({
  daimiao: 'daimiao',
  hongmen: 'hongmengong',
  shibapan: 'shibapan',
  street: 'guandimiao',
  corridor: 'daimiao',
  'shibapan-corridor': 'shibapan',
})

export function stationById(id: string | null | undefined, stations: readonly MapStationRecord[] = MAP_STATIONS): MapStationRecord | null {
  if (!id) return null
  return stations.find((st) => st.id === id) ?? null
}

/** Resolve a numeric legacy ?s= to the nearest station (for the HUD label only). */
export function nearestStationAtS(s: number, stations: readonly MapStationRecord[] = MAP_STATIONS): MapStationRecord | null {
  if (!Number.isFinite(s) || stations.length === 0) return null
  let best: MapStationRecord | null = null
  let bestD = Infinity
  for (const st of stations) {
    const d = Math.abs(st.s - s)
    if (d < bestD) { best = st; bestD = d }
  }
  return best
}

export function normalizeHikeHash(hash: string | null | undefined): string {
  const raw = String(hash ?? '')
  return raw.startsWith('#') ? raw : '#' + raw
}

/** Parse one location.hash value. Pure: pass any string; never reads window. */
export function parseHikeHash(hash: string | null | undefined, stations: readonly MapStationRecord[] = MAP_STATIONS): HikeHashRoute {
  const raw = String(hash ?? '')
  const withoutHash = raw.startsWith('#') ? raw.slice(1) : raw
  const queryAt = withoutHash.indexOf('?')
  const pathPart = queryAt >= 0 ? withoutHash.slice(0, queryAt) : withoutHash
  const query = queryAt >= 0 ? withoutHash.slice(queryAt + 1) : ''
  const path = pathPart.replace(/^\/+|\/+$/g, '').toLowerCase()
  const hike = path === 'hike'
  const empty: HikeHashRoute = {
    hike: false, hash: normalizeHikeHash(raw), stopId: null, source: null, rawStop: null, invalidStop: null,
    area: null, invalidArea: null, sMeters: null, legacyRoute: false, query,
  }
  if (!hike) return empty

  let params: URLSearchParams
  try { params = new URLSearchParams(query) } catch { return { ...empty, hike: true } }
  const rawStop = (params.get('stop') ?? '').trim().toLowerCase()
  const areaRaw = (params.get('area') ?? '').trim().toLowerCase()
  const sRaw = params.get('s')
  const sNum = sRaw == null || sRaw.trim() === '' ? NaN : Number(sRaw)
  const sMeters = Number.isFinite(sNum) && sNum >= 0 ? sNum : null
  const legacyRoute = params.get('route') === '1'

  let stopId: string | null = null
  let source: HikeStopSource = null
  let invalidStop: string | null = null
  let invalidArea: string | null = null
  let area: string | null = areaRaw || null
  if (rawStop) {
    const st = stationById(rawStop, stations)
    if (st) { stopId = st.id; source = 'stop' } else invalidStop = rawStop
  }
  if (source === null && !invalidStop && areaRaw) {
    const byArea = HIKE_AREA_STOP[areaRaw] ?? null
    const st = stationById(byArea, stations)
    if (st) { stopId = st.id; source = 'area' } else invalidArea = areaRaw
  }
  if (source === null && !invalidStop && sMeters != null) {
    const near = nearestStationAtS(sMeters, stations)
    if (near) { stopId = near.id; source = 's' }
  }
  return { hike: true, hash: normalizeHikeHash(raw), stopId, source, rawStop: rawStop || null, invalidStop, area, invalidArea, sMeters, legacyRoute, query }
}

/** Canonical #/hike URL for an optional stop id (used by the pause-menu station picker). */
export function hikeHashForStop(stopId: string | null | undefined): string {
  return stopId ? '#/hike?stop=' + encodeURIComponent(stopId) : '#/hike'
}

/** True for #/hike (with or without query params). */
export function isHikeHash(hash: string | null | undefined, stations: readonly MapStationRecord[] = MAP_STATIONS): boolean {
  return parseHikeHash(hash, stations).hike
}

/** Minimal environment around location.hash — injectable so the router is unit-testable in Node. */
export interface HikeHashEnvironment {
  getHash(): string
  addEventListener(type: 'hashchange', listener: () => void): void
  removeEventListener(type: 'hashchange', listener: () => void): void
}

export function windowHashEnvironment(win: Pick<Window, 'location' | 'addEventListener' | 'removeEventListener'> = window): HikeHashEnvironment {
  return {
    getHash: () => win.location.hash,
    addEventListener: (type, listener) => win.addEventListener(type, listener),
    removeEventListener: (type, listener) => win.removeEventListener(type, listener),
  }
}

/** Fires onChange once on start() and again on every hashchange (with the parsed route). */
export class HikeHashRouter {
  private started = false
  private readonly handler = (): void => { this.emit() }
  private readonly env: HikeHashEnvironment
  private readonly onChange: (route: HikeHashRoute) => void
  private readonly stations: readonly MapStationRecord[]
  constructor(env: HikeHashEnvironment, onChange: (route: HikeHashRoute) => void, stations: readonly MapStationRecord[] = MAP_STATIONS) {
    this.env = env
    this.onChange = onChange
    this.stations = stations
  }

  get current(): HikeHashRoute {
    return parseHikeHash(this.env.getHash(), this.stations)
  }

  start(): void {
    if (this.started) return
    this.started = true
    this.env.addEventListener('hashchange', this.handler)
    this.emit()
  }

  stop(): void {
    if (!this.started) return
    this.started = false
    this.env.removeEventListener('hashchange', this.handler)
  }

  emit(): HikeHashRoute {
    const route = this.current
    this.onChange(route)
    return route
  }
}
