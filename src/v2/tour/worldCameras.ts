/**
 * M8 world camera lookup for the tour. public/v2/world/manifest.json carries,
 * per stop, camerasWorld: layout cameras already transformed into the unified
 * world (placement anchor + baseElevation + yaw). #/tour dwell drives the same
 * WalkWorld camera with these poses; there is no local viewer any more.
 */
import { useEffect, useState } from 'react'
import { asset } from '../../lib/asset'

export type WorldVec3 = [number, number, number]

export interface WorldCamera {
  id: string
  name: string
  position: WorldVec3
  target: WorldVec3
  fov: number
}

export interface StopWorldCameras {
  id: string
  list: WorldCamera[]
  byId: Map<string, WorldCamera>
}

export interface WorldCameraIndex {
  order: string[]
  stops: Map<string, StopWorldCameras>
  /** First camera seen per id; ambiguous ids (hero/overview…) must be resolved via a stop/source. */
  byCameraId: Map<string, WorldCamera>
}

let cache: WorldCameraIndex | null = null
let pending: Promise<WorldCameraIndex | null> | null = null

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function vec3(value: unknown): WorldVec3 | null {
  if (!Array.isArray(value) || value.length < 3) return null
  const x = num(value[0])
  const y = num(value[1])
  const z = num(value[2])
  if (x === null || y === null || z === null) return null
  return [x, y, z]
}

function parseCamera(raw: unknown): WorldCamera | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const rec = raw as Record<string, unknown>
  const id = typeof rec.id === 'string' && rec.id.length > 0 ? rec.id : null
  const position = vec3(rec.position)
  const target = vec3(rec.target)
  if (!id || !position || !target) return null
  return {
    id,
    name: typeof rec.name === 'string' && rec.name.length > 0 ? rec.name : id,
    position,
    target,
    fov: num(rec.fov) ?? 45,
  }
}

/** Parse stops[].camerasWorld out of the unified world manifest (tolerant of missing fields). */
export function parseWorldCameras(raw: unknown): WorldCameraIndex | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const stopsRaw = (raw as Record<string, unknown>).stops
  if (!Array.isArray(stopsRaw)) return null
  const order: string[] = []
  const stops = new Map<string, StopWorldCameras>()
  const byCameraId = new Map<string, WorldCamera>()
  for (const item of stopsRaw) {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) continue
    const rec = item as Record<string, unknown>
    const id = typeof rec.id === 'string' ? rec.id : null
    if (!id) continue
    const list: WorldCamera[] = []
    const byId = new Map<string, WorldCamera>()
    if (Array.isArray(rec.camerasWorld)) {
      for (const rawCam of rec.camerasWorld) {
        const cam = parseCamera(rawCam)
        if (!cam) continue
        list.push(cam)
        byId.set(cam.id, cam)
        if (!byCameraId.has(cam.id)) byCameraId.set(cam.id, cam)
      }
    }
    order.push(id)
    stops.set(id, { id, list, byId })
  }
  return { order, stops, byCameraId }
}

/** Fetch the world manifest's cameras once (shared promise; null when unavailable). */
export function loadWorldCameras(): Promise<WorldCameraIndex | null> {
  if (cache) return Promise.resolve(cache)
  if (pending) return pending
  pending = fetch(asset('v2/world/manifest.json'), { cache: 'no-store' })
    .then(async (response) => {
      if (!response.ok) return null
      const index = parseWorldCameras(await response.json())
      if (index) cache = index
      return index
    })
    .catch(() => null)
  return pending
}

/** React hook: the parsed world cameras, or null while the manifest loads / is unavailable. */
export function useWorldCameras(): WorldCameraIndex | null {
  const [index, setIndex] = useState<WorldCameraIndex | null>(cache)
  useEffect(() => {
    if (index) return
    let alive = true
    void loadWorldCameras().then((next) => {
      if (alive) setIndex(next)
    })
    return () => {
      alive = false
    }
  }, [index])
  return index
}
