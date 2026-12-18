import stopsRaw from '../../data/stops.json'
import type { Stop } from '../types'

/** A stop from the 26-stop Hongmen route (daimiao + 25 route stops). */
export interface PilotDef {
  id: string
  index: string
  name: string
  en: string
  glyph: string
  chapter: string
  scope: string
  blurb: string
  type: string
}

export interface ChapterGroup {
  index: string
  name: string
  stops: PilotDef[]
}

const RAW_STOPS: Stop[] = (Array.isArray(stopsRaw) ? stopsRaw : []) as Stop[]

const SCOPE_OVERRIDES: Record<string, string> = {
  daimiao: '天贶殿 · 正阳门 · 中轴院落',
  hongmengong: '飞云阁 · 东西两院 · 跨路门洞',
  shibapan: '慢十八 · 不紧不慢又十八 · 紧十八',
}

const GLYPH_OVERRIDES: Record<string, string> = { daimiao: '岱', hongmengong: '红', shibapan: '盘' }

/** All 26 stops in landmarks.seed.json order, using each stop's own chapter. */
export const PILOTS: PilotDef[] = [...RAW_STOPS]
  .sort((a, b) => a.order - b.order)
  .map((stop) => ({
    id: stop.id,
    index: String(stop.order).padStart(2, '0'),
    name: stop.name,
    en: stop.englishName ?? stop.id.toUpperCase(),
    glyph: GLYPH_OVERRIDES[stop.id] ?? stop.name.slice(0, 1),
    chapter: stop.chapter ?? '',
    scope: SCOPE_OVERRIDES[stop.id] ?? stop.type ?? '胜迹',
    blurb: stop.short ?? stop.description?.slice(0, 60) ?? '',
    type: stop.type ?? '',
  }))

/** The three R2 detailed models whose GLBs live under public/v2/models/pilots/. */
export const PILOT_MODEL_IDS = ['daimiao', 'hongmengong', 'shibapan']

export const PILOT_IDS: string[] = PILOTS.map((stop) => stop.id)

const BY_ID = new Map(PILOTS.map((stop) => [stop.id, stop]))
const ID_SET = new Set(PILOT_IDS)

export function isPilotId(value: string | null | undefined): value is string {
  return Boolean(value) && ID_SET.has(value as string)
}

export function pilotDef(id: string): PilotDef {
  return BY_ID.get(id) ?? PILOTS[0]
}

/** Four chapter groups in route order (山麓 / 红门幽境 / 中天云梯 / 岱顶天街). */
export const CHAPTERS: ChapterGroup[] = (() => {
  const groups: ChapterGroup[] = []
  for (const stop of PILOTS) {
    let group = groups.find((item) => item.name === stop.chapter)
    if (!group) {
      group = { index: String(groups.length + 1).padStart(2, '0'), name: stop.chapter, stops: [] }
      groups.push(group)
    }
    group.stops.push(stop)
  }
  return groups
})()
