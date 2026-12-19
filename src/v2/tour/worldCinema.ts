/**
 * M8 tour shot lists on the unified world cameras. Most stops keep the curated
 * M5/M7 order (ids now resolved to manifest camerasWorld poses). The three
 * owner-zone alias stops borrow their zone's world cameras, so the full 26-stop
 * tour keeps its 139-shot shape without any local layout camera.
 */
import { CINEMA_SHOTS, type CinemaShot } from './cinema'
import { ESSENCE_CINEMA_SHOTS } from './essence'
import type { WorldCamera, WorldCameraIndex } from './worldCameras'

export interface WorldCinemaShot extends CinemaShot {
  /** Stop whose camerasWorld provides the pose (owner-zone cameras for alias stops). */
  source?: string
}

/** Full-tour overrides for the three owner-zone alias stops (same count as M7: 4 / 5 / 5). */
const FULL_OVERRIDES: Record<string, WorldCinemaShot[]> = {
  yitianmen: [
    { camera: 'aerial', role: '俯瞰', source: 'hongmengong' },
    { camera: 'overview', role: '俯瞰', source: 'hongmengong' },
    { camera: 'archways', role: '推近', source: 'hongmengong' },
    { camera: 'hero', role: '全景', source: 'hongmengong' },
  ],
  shengxianfang: [
    { camera: 'overview', role: '俯瞰', source: 'shibapan' },
    { camera: 'shengxianfang', role: '推近', source: 'shibapan' },
    { camera: 'shengxianfang_close', role: '细看', source: 'shibapan' },
    { camera: 'tianmen_yunti', role: '细看', source: 'shibapan' },
    { camera: 'lookback', role: '回望', source: 'shibapan' },
  ],
  // M10 terrain rebuild (2026-12-19): flagged occluded/empty cameras replaced with safe
  // cameras from the same stop (counts unchanged; the unsafe id is simply reused-safe).
  chaoyangdong: [
    { camera: 'overview', role: '俯瞰' },
    { camera: 'stele', role: '细看' },
    { camera: 'hero', role: '推近' },
    { camera: 'stele', role: '细看' },
    { camera: 'hero', role: '回望' },
  ],
  wuyueduzun: [
    { camera: 'aerial', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'detail', role: '细看' },
    { camera: 'clouds', role: '远眺' },
    { camera: 'aerial', role: '回望' },
  ],
  duisongshan: [
    { camera: 'overlook', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'hero_valley', role: '远眺' },
    { camera: 'inscriptions', role: '细看' },
    { camera: 'hero', role: '回望' },
  ],
  nantianmen: [
    // M9 warp: the two nantianmen alias close cameras are distorted by the shibapan warp
    // (marble slabs / hairpin). Use safe shibapan-owner cameras only; same count (5):
    // wide → slow18 → 升仙坊 → tight18 仰望 → lookback.
    { camera: 'overview', role: '俯瞰', source: 'shibapan' },
    { camera: 'slow18', role: '推近', source: 'shibapan' },
    { camera: 'shengxianfang', role: '推近', source: 'shibapan' },
    { camera: 'tight18', role: '仰望', source: 'shibapan' },
    { camera: 'lookback', role: '回望', source: 'shibapan' },
  ],
}

/** Essence keeps its 25-shot shape: only 南天门 needs world-camera owner-zone views. */
const ESSENCE_OVERRIDES: Record<string, WorldCinemaShot[]> = {
  nantianmen: FULL_OVERRIDES.nantianmen,
}

/** Resolve a shot to its world-space camera pose from the manifest index. */
export function resolveWorldCamera(index: WorldCameraIndex | null, stopId: string, shot: WorldCinemaShot): WorldCamera | null {
  if (!index) return null
  if (shot.source) {
    const sourced = index.stops.get(shot.source)?.byId.get(shot.camera)
    if (sourced) return sourced
  }
  return index.stops.get(stopId)?.byId.get(shot.camera) ?? index.byCameraId.get(shot.camera) ?? null
}

/**
 * Shot list for a stop in the current mode. With the manifest index, only shots
 * whose world camera exists are kept (falling back to that stop's camerasWorld
 * order when a legacy list has no match). Without the index the legacy list is
 * returned for labels; poses simply stay null until the manifest arrives.
 */
export function worldShotsFor(stopId: string, index: WorldCameraIndex | null, mode: 'essence' | 'full'): WorldCinemaShot[] {
  const base: WorldCinemaShot[] =
    mode === 'essence'
      ? ESSENCE_OVERRIDES[stopId] ?? ESSENCE_CINEMA_SHOTS[stopId] ?? []
      : FULL_OVERRIDES[stopId] ?? CINEMA_SHOTS[stopId] ?? []
  if (!index) return base
  const valid = base.filter((shot) => resolveWorldCamera(index, stopId, shot) !== null)
  if (valid.length > 0) return valid
  const cams = index.stops.get(stopId)?.list ?? []
  return cams.map((camera, i) => ({
    camera: camera.id,
    role: i === 0 ? '俯瞰' : i === cams.length - 1 ? '回望' : '细看',
  }))
}

/** Total shot count across the 26-stop tour for the current camera index. */
export function worldFullShotCount(index: WorldCameraIndex | null, stops: ReadonlyArray<{ id: string }>): number {
  let total = 0
  for (const stop of stops) total += worldShotsFor(stop.id, index, 'full').length
  return total
}
