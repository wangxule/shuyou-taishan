import type { PilotId } from './types'

export interface PilotDef {
  id: PilotId
  index: string
  name: string
  en: string
  glyph: string
  chapter: string
  scope: string
  blurb: string
}

/** The three M1 pilot deliverables, in gate order. Data comes from layout/content files at runtime. */
export const PILOTS: PilotDef[] = [
  {
    id: 'daimiao',
    index: '01',
    name: '岱庙',
    en: 'DAI TEMPLE',
    glyph: '岱',
    chapter: '山麓 · 起点',
    scope: '天贶殿 · 正阳门 · 中轴院落',
    blurb: '405.7 m 南北中轴上的千年东岳庙，红门御道的序章。',
  },
  {
    id: 'hongmengong',
    index: '02',
    name: '红门宫',
    en: 'HONGMEN PALACE',
    glyph: '红',
    chapter: '红门幽境',
    scope: '飞云阁 · 东西两院 · 跨路门洞',
    blurb: '飞云阁跨路而立，东西两院依山展开。',
  },
  {
    id: 'shibapan',
    index: '03',
    name: '十八盘',
    en: 'EIGHTEEN BENDS',
    glyph: '盘',
    chapter: '中天云梯',
    scope: '慢十八 · 不紧不慢又十八 · 紧十八',
    blurb: '不足 1 km，约 400 m 高差，1600 余级石阶。',
  },
]

const PILOT_IDS: PilotId[] = ['daimiao', 'hongmengong', 'shibapan']

export function isPilotId(value: string | null | undefined): value is PilotId {
  return value === 'daimiao' || value === 'hongmengong' || value === 'shibapan'
}

export function pilotDef(id: PilotId): PilotDef {
  return PILOTS.find((pilot) => pilot.id === id) ?? PILOTS[0]
}

export { PILOT_IDS }
