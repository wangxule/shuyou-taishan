/** Shared types for the grand satellite world (home hero + #/tour walk world). */

export type GrandMood = 'dawn' | 'day' | 'dusk'

export type GrandViewId = 'full' | 'summit' | 'hongmen' | 'daimiao'

export interface GrandMoodOption {
  id: GrandMood
  label: string
  detail: string
}

export interface GrandViewOption {
  id: GrandViewId
  label: string
  detail: string
}

/** The three sky/light moods offered by the home hero and the walk world. */
export const GRAND_MOODS: readonly GrandMoodOption[] = [
  { id: 'dawn', label: '晨岚', detail: '晨雾漫城，金线初上' },
  { id: 'day', label: '晴昼', detail: '天朗气清，山河可见' },
  { id: 'dusk', label: '夕照', detail: '暮色归山，万家灯火' },
]

/** Camera presets shared by the hero view buttons and the world API. */
export const GRAND_VIEWS: readonly GrandViewOption[] = [
  { id: 'full', label: '全山', detail: '全山总览 · 泰山与泰安城' },
  { id: 'summit', label: '山顶', detail: '玉皇顶 · 岱顶天街' },
  { id: 'hongmen', label: '红门', detail: '红门御道 · 中天门' },
  { id: 'daimiao', label: '岱庙', detail: '岱庙 · 泰安城' },
]

export function isGrandMood(value: unknown): value is GrandMood {
  return value === 'dawn' || value === 'day' || value === 'dusk'
}

export function isGrandViewId(value: unknown): value is GrandViewId {
  return value === 'full' || value === 'summit' || value === 'hongmen' || value === 'daimiao'
}
