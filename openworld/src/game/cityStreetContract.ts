/**
 * 泰安老街 · 岱庙—岱宗坊 city street — pure contract + manifest helpers (task-113 / W4).
 *
 * No Babylon imports here so unit tests can import it directly under Node's type stripping
 * (the Babylon runtime lives in cityStreet.ts and re-exports everything from this module).
 */

import type { TimeWeatherView } from '../world/timeWeather.ts'
import type { RoadsideLifeSnapshot } from './roadsideLife.ts'

export const CITY_STREET_SCHEMA_VERSION = 'taian-city-street-1'
export const CITY_STREET_RUNTIME_VERSION = 'taian-city-street-runtime-1'
export const CITY_STREET_BASE_URL = './data/city-street/'
export const CITY_STREET_MANIFEST_FILE = 'manifest.json'

export interface CityStreetRange {
  fromS: number
  toS: number
  lengthM: number
}

/** Cross-team contract for W2 (fall guard) / map etc. Mirrors manifest.streetRange. */
export interface CityStreetRangeContract {
  fromS: number
  toS: number
  groundFromS: number
  groundToS: number
  /** collider-free lane half-width (m) — ±4.4 m is sampled clear at 3 heights. */
  laneHalfM: number
  /** walkable ground half-width (m) — our ground ramp spans ±7.25 m. */
  groundHalfM: number
  /** shop facade lateral (m). */
  facadeLateralM: number
  clearLaneM?: number
  groundWidthM?: number
}

export interface CityStreetChunkManifest {
  id: string
  fromS: number
  toS: number
  glb: string
  glbBytes: number
  glbSha256: string
  triangles: number
  vertices: number
  bounds?: { min: number[]; max: number[] }
  collider: string
  colliderBytes: number
  colliderSha256: string
  colliderProxies: number
}

export interface CityStreetManifest {
  schemaVersion: string
  id: string
  title: string
  generatedAt?: string
  generator?: string
  routeId?: string
  range: CityStreetRange
  streetRange: CityStreetRangeContract
  streaming: { lookBehindM: number; lookAheadM: number; chunkCount: number }
  chunks: CityStreetChunkManifest[]
  groundCollider: {
    url: string; bytes: number; sha256: string; rows: number; lats: number
    latsM: number[]; dys: number[]; fromS: number; toS: number
  }
  counts?: Record<string, unknown>
  shopTypes?: Array<Record<string, unknown>>
  signAtlas?: Record<string, unknown>
  textures?: Array<Record<string, unknown>>
  verification?: Record<string, unknown>
  research?: Record<string, unknown>
  sources?: unknown[]
}

export type CityStreetChunkState = 'idle' | 'loading' | 'loaded' | 'error'

export interface CityStreetChunkView {
  id: string
  fromS: number
  toS: number
  state: CityStreetChunkState
  active: boolean
  error: string | null
  loadMs: number | null
  meshes: number
  triangles: number
  vertices: number
  colliderBodies: number
  colliderProxies: number
}

export interface CityStreetGroundView {
  state: 'idle' | 'loading' | 'loaded' | 'error'
  loaded: boolean
  error: string | null
  fromS: number | null
  toS: number | null
  rows: number
  lats: number
  bodies: number
}

export interface CityStreetSnapshot {
  schemaVersion: string
  id: string
  title: string
  enabled: boolean
  disposed: boolean
  lastS: number | null
  range: CityStreetRange
  streetRange: CityStreetRangeContract
  streaming: { lookBehindM: number; lookAheadM: number }
  chunkCount: number
  chunks: CityStreetChunkView[]
  activeChunks: string[]
  loadedChunks: string[]
  loadingChunks: string[]
  errorChunks: string[]
  meshCount: number
  visibleMeshCount: number
  triangleCount: number
  visibleTriangles: number
  colliderBodies: number
  loadMs: number
  ground: CityStreetGroundView
  errors: string[]
  source: string
  /** W18: natural-life layer snapshot (lanterns/banners/steam/shop state/wet glints) or null. */
  life?: RoadsideLifeSnapshot | null
  lifeError?: string | null
}

export interface CityStreetOptions {
  /** Base URL of the city-street data directory (default './data/city-street/'). */
  baseUrl?: string
  /** Injectable fetch for unit tests. */
  fetchImpl?: typeof fetch
  /** W18: roadside-life budget tier (default high). */
  tier?: 'high' | 'standard'
}

export interface CityStreetRuntime {
  readonly manifest: CityStreetManifest
  /** Advance the streamer to the player's current route s (call every frame; cheap when unchanged). */
  tick(s: number): void
  /** Master visual visibility (e2e pixel-diff / settings). Colliders are not toggled. */
  setEnabled(enabled: boolean): boolean
  /** JSON-serialisable debug/e2e snapshot (never throws). */
  snapshot(): CityStreetSnapshot
  /** W18: per-frame natural-life tick (wind/lanterns/banners/steam/shop state/wet glints). */
  tickLife(dt: number, s: number, view: TimeWeatherView | null): void
  dispose(): void
}

// ---------------------------------------------------------------------------------------------
// pure manifest helpers (unit-testable; no Babylon dependency at call time)
// ---------------------------------------------------------------------------------------------

function isRecord(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v) }
function num(v: unknown): v is number { return typeof v === 'number' && Number.isFinite(v) }

/** Parse + validate the city-street manifest; throws an Error with a readable message on contract breaks. */
export function parseCityStreetManifest(raw: unknown): CityStreetManifest {
  if (!isRecord(raw)) throw new Error('cityStreet: manifest is not an object')
  if (raw.schemaVersion !== CITY_STREET_SCHEMA_VERSION) throw new Error('cityStreet: schemaVersion ' + JSON.stringify(raw.schemaVersion) + ' !== ' + CITY_STREET_SCHEMA_VERSION)
  const range = raw.range as Record<string, unknown> | undefined
  if (!isRecord(range) || !num(range.fromS) || !num(range.toS)) throw new Error('cityStreet: manifest.range invalid')
  const fromS = range.fromS, toS = range.toS
  if (!(toS > fromS)) throw new Error('cityStreet: range must satisfy fromS < toS')
  const lengthM = toS - fromS
  if (num(range.lengthM) && Math.abs(range.lengthM - lengthM) > 0.01) throw new Error('cityStreet: range.lengthM mismatch')
  if (lengthM < 250 || lengthM > 450) throw new Error('cityStreet: range length ' + lengthM.toFixed(1) + ' m is outside the 250–450 m W4 contract')
  const sr = raw.streetRange
  if (!isRecord(sr)) throw new Error('cityStreet: manifest.streetRange missing')
  for (const k of ['fromS', 'toS', 'groundFromS', 'groundToS', 'laneHalfM', 'groundHalfM', 'facadeLateralM']) {
    if (!num((sr as Record<string, unknown>)[k])) throw new Error('cityStreet: manifest.streetRange.' + k + ' missing')
  }
  const streaming = raw.streaming
  if (!isRecord(streaming) || !num(streaming.lookBehindM) || !num(streaming.lookAheadM)) throw new Error('cityStreet: manifest.streaming invalid')
  const chunks = raw.chunks
  if (!Array.isArray(chunks) || chunks.length < 1) throw new Error('cityStreet: manifest.chunks missing')
  let cursor = fromS
  const seen = new Set<string>()
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i] as Record<string, unknown>
    if (!isRecord(c) || typeof c.id !== 'string' || !c.id) throw new Error('cityStreet: chunk ' + i + ' id missing')
    if (seen.has(c.id)) throw new Error('cityStreet: duplicate chunk id ' + c.id)
    seen.add(c.id)
    if (!num(c.fromS) || !num(c.toS) || c.toS <= c.fromS) throw new Error('cityStreet: chunk ' + c.id + ' s-range invalid')
    if (Math.abs(c.fromS - cursor) > 0.01) throw new Error('cityStreet: chunk ' + c.id + ' does not cover contiguously from ' + cursor + ' (got ' + c.fromS + ')')
    cursor = c.toS
    for (const k of ['glb', 'collider', 'glbSha256', 'colliderSha256']) if (typeof c[k] !== 'string' || !(c[k] as string)) throw new Error('cityStreet: chunk ' + c.id + ' missing ' + k)
    for (const k of ['glbBytes', 'triangles', 'vertices', 'colliderProxies']) if (!num(c[k])) throw new Error('cityStreet: chunk ' + c.id + ' missing ' + k)
  }
  if (Math.abs(cursor - toS) > 0.01) throw new Error('cityStreet: chunks end at ' + cursor + ', range.toS=' + toS)
  const gc = raw.groundCollider
  if (!isRecord(gc) || typeof gc.url !== 'string' || !num(gc.fromS) || !num(gc.toS)) throw new Error('cityStreet: manifest.groundCollider invalid')
  if (gc.fromS > fromS || gc.toS < toS) throw new Error('cityStreet: groundCollider must span at least the street range')
  return raw as unknown as CityStreetManifest
}

/** Which chunks should be active/loading for route s (window: [fromS-lookBehind, toS+lookAhead]). */
export function cityStreetChunkWindow(m: Pick<CityStreetManifest, 'chunks' | 'streaming'>, s: number): string[] {
  if (!Number.isFinite(s)) return []
  const behind = m.streaming?.lookBehindM ?? 30
  const ahead = m.streaming?.lookAheadM ?? 90
  return m.chunks.filter((c) => s >= c.fromS - behind && s <= c.toS + ahead).map((c) => c.id)
}

/** Predict whether a route s will load a given chunk (helper for e2e checks). */
export function cityStreetIsSInWindow(m: Pick<CityStreetManifest, 'chunks' | 'streaming'>, s: number, chunkId: string): boolean {
  return cityStreetChunkWindow(m, s).includes(chunkId)
}