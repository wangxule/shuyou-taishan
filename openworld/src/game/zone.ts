import type { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import type { RouteGuide } from './routeGuide'
import type { StairSurface } from './footIK'
import type { InteriorRuntime } from './interiorRuntime'

export interface LoadStats {
  zone: string
  startedAt: string
  fetchMs: number
  glbLoadMs: number
  physicsMs: number
  totalMs: number
  glbBytes: number
  colliderBytes: number
  glbTriangles: number
  glbMeshes: number
  /** For collider-proxy-v1 cells = number of proxies in the first cell's document. */
  colliderBodies: number
  /** collider-proxy-v1: proxies.length of the first loaded cell (same as colliderBodies). */
  colliderProxies?: number
  /** collider-proxy-v1: collision document bytes (same as colliderBytes). */
  collisionDocBytes?: number
  groundTriangles: number
  notes: string[]
}

export interface ZoneRuntime {
  id: string
  title: string
  guide: RouteGuide
  /** W38: W23 stair tread index rebuilt from the full-profile (full route only). */
  stairSurface?: StairSurface | null
  spawn: Vector3
  spawnYaw: number
  lowestAllowedY: number
  stats: LoadStats
  dispose(): void
  /** P1 streamer hooks: load the cell containing s and keep its neighbours warm. */
  ensureCoverage?(s: number, pos?: { x: number; y?: number; z: number }): Promise<void>
  tickStreaming?(s: number, pos?: { x: number; y?: number; z: number }): void
  isCovered?(s: number): boolean
  /** B3 v2: advance the streamer clock/dispatch once per rendered frame (ms). */
  tickFrame?(dtMs: number, pos?: { x: number; y?: number; z: number }): void
  /** W37: portal-lease interior cell runtime (same WorldStreamer; acquire/release interior cells). */
  interiors?: InteriorRuntime | null
  /** B3 v2: raw streamer snapshot for dev/e2e evidence (absent on the legacy path). */
  streamerSnapshot?(): unknown
  /** B3 v2: manually retry a failed cell (or every failed cell) after terminal failure. */
  retryStreaming?(cellId?: string): boolean
  streamingInfo?(): {
    current: string | null
    loaded: string[]
    pending: string[]
    loadedBytes: number
    cells: number
    events?: { t: number; kind: string; cell: string; s: number }[]
    /** B3 v2-only additive diagnostics (absent on the legacy path). */
    mode?: 'legacy' | 'v2'
    visualLoaded?: string[]
    desired?: string[]
    active?: number
    peakBytes?: number
    budgetBytes?: number
    failed?: Array<{ cellId: string; layer: string; code: string; attempts: number }>
    counters?: Record<string, number>
  }
}
