/**
 * The default 精华 · 云上朝圣 tour and the optional 全山 26 站 tour.
 *
 * The essence montage is derived from the same 26-stop tour data: the satellite
 * walk along the full centerline is kept (retimed to a brisker aerial flyover),
 * only five dwells survive — four traversable building sequences (岱庙, 红门宫,
 * 南天门, 碧霞祠) plus a short 日观峰 summit beat — followed by the cableway and
 * the 山高水长 outro. The original 864 s full tour stays untouched.
 */
import type { CinemaShot } from './cinema'
import { shotsForStop } from './cinema'
import type { TourBeat, TourData, TourSection } from './types'

export type TourMode = 'essence' | 'full'

/** Building sequences that make the default tour (in route order). */
export const ESSENCE_BUILDING_IDS = ['daimiao', 'hongmengong', 'nantianmen', 'bixiaci'] as const
/** Non-building summit beat that closes the essence route. */
export const ESSENCE_SUMMIT_ID = 'riguanfeng'
/** All stops the essence timeline dwells at (4 buildings + summit). */
export const ESSENCE_STOP_IDS: readonly string[] = [...ESSENCE_BUILDING_IDS, ESSENCE_SUMMIT_ID]

export const ESSENCE_INTRO_SEC = 14
export const ESSENCE_WALK_SCALE = 0.45
/** Dwell durations for the essence sequences (seconds). */
export const ESSENCE_DWELL_SEC: Record<string, number> = {
  daimiao: 24,
  hongmengong: 15,
  nantianmen: 17,
  bixiaci: 17,
  riguanfeng: 10,
}

/**
 * Curated essence shots per key stop: fewer, slower cuts than the 149-shot
 * full tour, so the four buildings read as 俯瞰 → 推近 → 穿门 → 入殿.
 */
export const ESSENCE_CINEMA_SHOTS: Record<string, CinemaShot[]> = {
  daimiao: [
    { camera: 'iso', role: '俯瞰' },
    { camera: 'zhengyangmen', role: '推近' },
    { camera: 'yaocan', role: '穿门' },
    { camera: 'daimiaofang', role: '推近' },
    { camera: 'peitianmen', role: '穿门' },
    { camera: 'tiankuang', role: '推近' },
    { camera: 'tiankuang_close', role: '细看' },
    { camera: 'tiankuang_deity', role: '入殿' },
    { camera: 'interior', role: '入殿' },
  ],
  hongmengong: [
    { camera: 'overview', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'detail', role: '细看' },
    { camera: 'interior', role: '入殿' },
  ],
  nantianmen: [
    { camera: 'overview', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'detail_plaque', role: '细看' },
    { camera: 'detail_mokongge', role: '细看' },
    { camera: 'three_quarter', role: '回望' },
  ],
  bixiaci: [
    { camera: 'aerial', role: '俯瞰' },
    { camera: 'shanmen', role: '穿门' },
    { camera: 'courtyard', role: '推近' },
    { camera: 'hall', role: '入殿' },
  ],
  riguanfeng: [
    { camera: 'overview', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'sunrise', role: '远眺' },
  ],
}

/** True when the stop has a dwell in the essence timeline. */
export function isEssenceStop(stopId: string): boolean {
  return ESSENCE_STOP_IDS.includes(stopId)
}

/** Curated shots for an essence dwell; falls back to the full layout sequence. */
export function essenceShotsFor(stopId: string, stopCameras: string[], availableCameras: string[] | null): CinemaShot[] {
  const mapped = ESSENCE_CINEMA_SHOTS[stopId]
  if (mapped && mapped.length > 0) {
    if (!availableCameras) return mapped
    const allowed = new Set(availableCameras)
    const filtered = mapped.filter((shot) => allowed.has(shot.camera))
    if (filtered.length >= Math.min(2, mapped.length)) return filtered
  }
  return shotsForStop(stopId, stopCameras, availableCameras)
}

/** Time at which the aerial flyover passes a given centerline distance. */
export function timeAtDistance(timeline: TourBeat[], distance: number): number | null {
  for (const beat of timeline) {
    if (beat.type !== 'walk') continue
    const start = beat.distStart ?? 0
    const end = beat.distEnd ?? start
    if (distance >= start - 1e-6 && distance <= end + 1e-6) {
      if (end - start < 1e-6) return beat.t0
      return beat.t0 + ((distance - start) / (end - start)) * (beat.t1 - beat.t0)
    }
  }
  return null
}

/** Which mode a fresh #/tour URL should open in. */
export function resolveInitialMode(initialStopId: string | null, initialT: number | null, explicit: string | null): TourMode {
  if (explicit === 'essence' || explicit === 'full') return explicit
  if (initialStopId) return isEssenceStop(initialStopId) ? 'essence' : 'full'
  if (initialT !== null && Number.isFinite(initialT)) return 'full'
  return 'essence'
}

/**
 * Derive the default essence tour from the full tour. Times are rebuilt from
 * scratch: intro 14 s, every walk beat scaled by ESSENCE_WALK_SCALE, only the
 * five essence dwells (with their own durations), cableway and outro kept as-is.
 * Non-essence stops get arriveT/departT pointing at the aerial moment they are
 * passed, so roster/prev-next links can still map a distance back to a time.
 */
export function buildEssenceTour(full: TourData): TourData {
  const timeline: TourBeat[] = []
  let cursor = 0
  for (const beat of full.timeline) {
    if (beat.type === 'intro') {
      const dur = ESSENCE_INTRO_SEC
      timeline.push({ ...beat, id: beat.id, t0: cursor, t1: cursor + dur, durationSec: dur, label: '序 · 云上泰山' })
      cursor += dur
    } else if (beat.type === 'dwell') {
      const dur = beat.stopId ? ESSENCE_DWELL_SEC[beat.stopId] : undefined
      if (!dur) continue
      timeline.push({ ...beat, t0: cursor, t1: cursor + dur, durationSec: dur })
      cursor += dur
    } else if (beat.type === 'walk') {
      const factor = ESSENCE_WALK_SCALE
      const dur = Math.max(1, Math.round((beat.t1 - beat.t0) * factor))
      const length = (beat.distEnd ?? 0) - (beat.distStart ?? 0)
      timeline.push({
        ...beat,
        t0: cursor,
        t1: cursor + dur,
        durationSec: dur,
        speedMps: length > 0 ? Math.round((length / dur) * 100) / 100 : beat.speedMps,
      })
      cursor += dur
    } else if (beat.type === 'cableway' || beat.type === 'outro') {
      const dur = beat.t1 - beat.t0
      timeline.push({ ...beat, t0: cursor, t1: cursor + dur, durationSec: dur })
      cursor += dur
    }
  }
  const total = cursor

  const sections: TourSection[] = full.sections.map((section) => {
    const beats = timeline.filter((beat) => beat.sectionId === section.id)
    if (beats.length === 0) return section
    return {
      ...section,
      t0: beats[0].t0,
      t1: beats[beats.length - 1].t1,
      durationSec: beats.reduce((sum, beat) => sum + (beat.t1 - beat.t0), 0),
      beatIds: beats.map((beat) => beat.id),
    }
  })

  const dwellTimes = new Map<string, { arriveT: number; departT: number; dwellSec: number }>()
  for (const beat of timeline) {
    if (beat.type === 'dwell' && beat.stopId) {
      dwellTimes.set(beat.stopId, { arriveT: beat.t0, departT: beat.t1, dwellSec: beat.t1 - beat.t0 })
    }
  }
  const stops = full.stops.map((stop) => {
    const dwell = dwellTimes.get(stop.id)
    if (dwell) return { ...stop, arriveT: dwell.arriveT, departT: dwell.departT, dwellSec: dwell.dwellSec }
    const passAt = timeAtDistance(timeline, stop.distM) ?? 0
    return { ...stop, arriveT: passAt, departT: passAt }
  })

  const totalSec = Math.round(total)
  return {
    ...full,
    id: full.id + '-essence',
    name: '云上朝圣',
    subtitle: '泰山精华 · 云上俯瞰 + 四处可穿越建筑',
    description:
      '先在云上俯瞰泰山与泰安城：御道、松林、十八盘与岱顶在脚下铺开；再依次走进岱庙、红门宫、南天门与碧霞祠四处可穿越的建筑——穿门、入殿、抬头看匾，最后乘中天门索道下山。',
    totalDurationSec: totalSec,
    timeline,
    stops,
    sections,
    stats: { ...(full.stats ?? {}), essence: true, fullDurationSec: full.totalDurationSec },
  }
}
