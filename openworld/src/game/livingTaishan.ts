/**
 * W40 living-taishan (task-157) — 泰山「山事」日历 + 天气联动生活世界纯读模型.
 *
 * Everything here is deterministic and engine-free: it only reads a TimeWeatherView
 * (plus an optional player s / altitude for proximity). No DOM, no Babylon, no
 * Math.random, no Date.now.
 *
 * One day of 山事, anchored to the real sunrise / sunset of the current season:
 *   晨钟  sunrise-70 .. sunrise-25   岱庙 · 钟楼
 *   日出  sunrise-20 .. sunrise+35   日观峰 · 观日台
 *   开市  sunrise+25 .. sunrise+65   红门街市 · 关帝庙前
 *   暮鼓  sunset-15  .. sunset+25    关帝庙 · 鼓楼
 *   收市  sunset+20  .. sunset+60    红门街市 · 关帝庙前
 * The windows slide with the solar arc: on the same spring day (day 0) 晨钟 is
 * 05:40-06:25 and 暮鼓 16:54-17:35; a winter day moves them an hour later/earlier.
 *
 * The same read model also yields the weather-linked living intensities
 * (market / crowd / voice / incense / lantern / steam). Rain and snow thin the
 * crowd and incense; fog and rain turn the lanterns on by day; afterrain resets
 * the air and the market picks up again. Cloud sea / mist / sun shafts themselves
 * stay owned by sceneryFx (weather + altitude driven) — the audit ties the two
 * snapshots together instead of duplicating that maths here.
 */
import {
  MINUTES_PER_DAY,
  formatClock,
  type Season,
  type TimeWeatherView,
  type WeatherId,
} from '../world/timeWeather.ts'

export const LIVING_TAISHAN_VERSION = 'w40-living-1' as const
export const LIVING_TAISHAN_SCHEMA = 'living-taishan-1' as const

export const LIVING_EVENT_IDS = ['dawnBell', 'sunrise', 'marketOpen', 'eveningDrum', 'marketClose'] as const
export type LivingEventId = (typeof LIVING_EVENT_IDS)[number]

export type LivingCueId = 'templeBell' | 'sunriseChime' | 'marketOpen' | 'eveningDrum' | 'marketClose'

export interface LivingEventTemplate {
  id: LivingEventId
  title: string
  place: string
  /** One-line announcement shown in the living HUD toast. */
  line: string
  cue: LivingCueId
  anchor: 'sunrise' | 'sunset'
  startOffsetMin: number
  endOffsetMin: number
  /** Route s of the site (full-route domain); used for the `near` check only. */
  siteS: number
  siteRadiusM: number
}

export const LIVING_EVENT_TEMPLATES: readonly LivingEventTemplate[] = [
  { id: 'dawnBell', title: '晨钟', place: '岱庙 · 钟楼', line: '岱庙晨钟叩响，山麓自薄雾中醒来。', cue: 'templeBell', anchor: 'sunrise', startOffsetMin: -70, endOffsetMin: -25, siteS: 30, siteRadiusM: 1150 },
  { id: 'sunrise', title: '日出', place: '日观峰 · 观日台', line: '东方既白，云海镶上金边。', cue: 'sunriseChime', anchor: 'sunrise', startOffsetMin: -20, endOffsetMin: 35, siteS: 9840, siteRadiusM: 460 },
  { id: 'marketOpen', title: '开市', place: '红门街市 · 关帝庙前', line: '红门街市开市了——香铺、茶肆、煎饼摊次第支起。', cue: 'marketOpen', anchor: 'sunrise', startOffsetMin: 25, endOffsetMin: 65, siteS: 1785, siteRadiusM: 280 },
  { id: 'eveningDrum', title: '暮鼓', place: '关帝庙 · 鼓楼', line: '关帝庙暮鼓三通，山道上的脚步慢下来。', cue: 'eveningDrum', anchor: 'sunset', startOffsetMin: -15, endOffsetMin: 25, siteS: 1677, siteRadiusM: 700 },
  { id: 'marketClose', title: '收市', place: '红门街市 · 关帝庙前', line: '红门街市收摊了，最后一盏灯笼还亮着。', cue: 'marketClose', anchor: 'sunset', startOffsetMin: 20, endOffsetMin: 60, siteS: 1785, siteRadiusM: 280 },
] as const

/** Weather factors — the one place where rain/snow/fog change the living world. */
export interface LivingWeatherFactors {
  crowd: number
  voice: number
  incense: number
  lantern: number
  steam: number
  note: string
}

export const LIVING_WEATHER_FACTORS: Readonly<Record<WeatherId, LivingWeatherFactors>> = {
  clear: { crowd: 1, voice: 1, incense: 1, lantern: 0, steam: 0.65, note: '晴 · 山色澄明，街市人声与香火俱盛' },
  cloud: { crowd: 0.9, voice: 0.88, incense: 0.95, lantern: 0.18, steam: 0.78, note: '阴 · 山色含黛，灯笼早亮一分' },
  fog: { crowd: 0.62, voice: 0.65, incense: 0.82, lantern: 0.35, steam: 0.85, note: '雾 · 山道朦胧，人声与香火低回' },
  rain: { crowd: 0.34, voice: 0.36, incense: 0.62, lantern: 0.42, steam: 0.55, note: '雨 · 街市人声与香火减弱，灯笼与蒸汽更显' },
  afterrain: { crowd: 0.96, voice: 0.94, incense: 0.92, lantern: 0.14, steam: 0.75, note: '雨后 · 云海最盛，飞瀑更响，街市人气回升' },
  snow: { crowd: 0.3, voice: 0.3, incense: 0.68, lantern: 0.5, steam: 0.95, note: '雪 · 游人稀少，灯笼暖意更浓' },
}

/** Market rhythm constants (minute-of-day, absolute on the day). */
export const LIVING_NIGHT_END_MINUTE = 21 * 60 // 21:00 收净

export type LivingMarketPhase = 'closed' | 'opening' | 'open' | 'closing' | 'evening'
export const LIVING_MARKET_PHASE_LABELS: Readonly<Record<LivingMarketPhase, string>> = {
  closed: '未开市',
  opening: '开市中',
  open: '市声鼎沸',
  closing: '收市中',
  evening: '夜灯初上',
}

export type LivingDayPhase = 'night' | 'dawn' | 'morning' | 'noon' | 'afternoon' | 'dusk'
export const LIVING_DAY_PHASE_LABELS: Readonly<Record<LivingDayPhase, string>> = {
  night: '夜深',
  dawn: '破晓',
  morning: '晨间',
  noon: '正午',
  afternoon: '午后',
  dusk: '日暮',
}

export interface LivingEventView {
  id: LivingEventId
  title: string
  place: string
  line: string
  cue: LivingCueId
  siteS: number
  siteRadiusM: number
  startMinute: number
  endMinute: number
  startClock: string
  endClock: string
  status: 'done' | 'active' | 'upcoming'
  active: boolean
  /** 0 before, 0..1 inside the window, 1 after it. */
  progress: number
  /** True while the player (opts.s) is within siteRadiusM of the site. */
  near: boolean
  minutesToStart: number | null
  minutesLeft: number | null
}

export interface LivingMarketView {
  phase: LivingMarketPhase
  label: string
  open: boolean
  /** Weather-weighted 0..1 liveliness. */
  intensity: number
  /** Weather-independent 0..1 schedule intensity. */
  baseIntensity: number
  openMinute: number
  closeMinute: number
  openClock: string
  closeClock: string
}

export interface LivingLevelView {
  intensity: number
  label: string
}

export interface LivingSunView {
  sunriseMinute: number
  sunsetMinute: number
  sunriseClock: string
  sunsetClock: string
  elevationDeg: number
  phase: 'night' | 'dawn' | 'day' | 'dusk'
  /** 0..1 — strongest around the horizon crossings (golden edge). */
  goldenHour: number
}

export interface LivingWeatherLink {
  weather: WeatherId
  weatherLabel: string
  factors: LivingWeatherFactors
  rain: boolean
  snow: boolean
  foggy: boolean
  afterrain: boolean
  notes: string[]
}

export interface LivingWorldView {
  version: typeof LIVING_TAISHAN_VERSION
  clockText: string
  minuteOfDay: number
  day: number
  season: Season
  dayPhase: LivingDayPhase
  dayPhaseLabel: string
  sun: LivingSunView
  events: LivingEventView[]
  activeEvents: LivingEventId[]
  activeEvent: LivingEventView | null
  nextEvent: { id: LivingEventId; title: string; place: string; startClock: string; inMinutes: number } | null
  market: LivingMarketView
  crowd: LivingLevelView
  voice: LivingLevelView
  incense: LivingLevelView
  lantern: LivingLevelView
  steam: LivingLevelView
  weatherLink: LivingWeatherLink
  /** '晨钟 05:40 · 日出 06:30 · 开市 07:15 · 暮鼓 16:55 · 收市 17:30' */
  scheduleLine: string
  /** Short state signature — cheap HUD / change detection. */
  signature: string
}

export interface LivingEvaluateOptions {
  /** Player route s (full-route s domain). Enables the per-event `near` flag. */
  s?: number | null
  /** Player altitude in metres (unused for now; kept for symmetry with sceneryFx). */
  altitudeM?: number | null
}

export interface LivingTransition {
  began: LivingEventView[]
  ended: LivingEventView[]
}

function clamp01(v: number): number { return v < 0 ? 0 : v > 1 ? 1 : v }
function finite(v: unknown, fallback: number): number { return typeof v === 'number' && Number.isFinite(v) ? v : fallback }
function round4(v: number): number { return Math.round(v * 10000) / 10000 }

function wrapMinute(v: number): number {
  const m = v % MINUTES_PER_DAY
  return m < 0 ? m + MINUTES_PER_DAY : m
}

/** Minute-of-day clock for an absolute minute within [0, 1440) — wraps safely. */
function clockOf(minute: number): string { return formatClock(wrapMinute(minute)) }

export function livingWeatherFactors(weather: string | null | undefined): LivingWeatherFactors {
  const id = (weather && (weather in LIVING_WEATHER_FACTORS) ? weather : 'clear') as WeatherId
  return LIVING_WEATHER_FACTORS[id]
}

/** Sunrise / sunset minutes for a TimeWeatherView (falls back to a spring day). */
export function livingSunTimes(view: Pick<TimeWeatherView, 'sun'> | null | undefined): { sunriseMinute: number; sunsetMinute: number } {
  const s = view && view.sun ? view.sun : ({} as Partial<TimeWeatherView['sun']>)
  const sunrise = Math.max(0, Math.min(MINUTES_PER_DAY - 60, finite(s.sunriseMinute, 410.42)))
  const sunset = Math.max(sunrise + 60, Math.min(MINUTES_PER_DAY, finite(s.sunsetMinute, 1029.58)))
  return { sunriseMinute: sunrise, sunsetMinute: sunset }
}

function eventWindow(tpl: LivingEventTemplate, sun: { sunriseMinute: number; sunsetMinute: number }): { start: number; end: number } {
  const anchor = tpl.anchor === 'sunrise' ? sun.sunriseMinute : sun.sunsetMinute
  const start = Math.max(0, Math.min(MINUTES_PER_DAY - 1, anchor + tpl.startOffsetMin))
  const end = Math.max(start + 1, Math.min(MINUTES_PER_DAY, anchor + tpl.endOffsetMin))
  return { start, end }
}

/** Build the five 山事 windows for this view (chronological template order). */
export function livingEventWindows(view: Pick<TimeWeatherView, 'sun'>): Array<{ id: LivingEventId; startMinute: number; endMinute: number }> {
  const sun = livingSunTimes(view)
  return LIVING_EVENT_TEMPLATES.map((tpl) => { const w = eventWindow(tpl, sun); return { id: tpl.id, startMinute: w.start, endMinute: w.end } })
}

function buildEvents(view: TimeWeatherView, minute: number, s: number | null): LivingEventView[] {
  const sun = livingSunTimes(view)
  return LIVING_EVENT_TEMPLATES.map((tpl) => {
    const w = eventWindow(tpl, sun)
    const active = minute >= w.start && minute < w.end
    const status: LivingEventView['status'] = minute >= w.end ? 'done' : active ? 'active' : 'upcoming'
    const progress = minute >= w.end ? 1 : active ? clamp01((minute - w.start) / (w.end - w.start)) : 0
    const near = s !== null && Math.abs(s - tpl.siteS) <= tpl.siteRadiusM
    return {
      id: tpl.id, title: tpl.title, place: tpl.place, line: tpl.line, cue: tpl.cue,
      siteS: tpl.siteS, siteRadiusM: tpl.siteRadiusM,
      startMinute: w.start, endMinute: w.end, startClock: clockOf(w.start), endClock: clockOf(w.end),
      status, active, progress, near,
      minutesToStart: status === 'upcoming' ? w.start - minute : null,
      minutesLeft: active ? w.end - minute : null,
    }
  })
}

function marketPhaseAt(minute: number, sun: { sunriseMinute: number; sunsetMinute: number }): { phase: LivingMarketPhase; baseIntensity: number; openMinute: number; closeMinute: number } {
  const openingStart = Math.max(0, sun.sunriseMinute - 65)
  const fullStart = sun.sunriseMinute + 65
  const closingStart = Math.max(fullStart + 30, sun.sunsetMinute - 15)
  const closingEnd = Math.max(closingStart + 30, Math.min(LIVING_NIGHT_END_MINUTE - 60, sun.sunsetMinute + 75))
  const nightEnd = LIVING_NIGHT_END_MINUTE
  let phase: LivingMarketPhase
  let baseIntensity: number
  if (minute < openingStart) { phase = 'closed'; baseIntensity = 0 }
  else if (minute < fullStart) { phase = 'opening'; baseIntensity = clamp01((minute - openingStart) / Math.max(1, fullStart - openingStart)) }
  else if (minute < closingStart) { phase = 'open'; baseIntensity = 1 }
  else if (minute < closingEnd) { phase = 'closing'; baseIntensity = 1 - 0.78 * clamp01((minute - closingStart) / Math.max(1, closingEnd - closingStart)) }
  else if (minute < nightEnd) { phase = 'evening'; baseIntensity = 0.22 }
  else { phase = 'closed'; baseIntensity = 0 }
  return { phase, baseIntensity, openMinute: openingStart, closeMinute: closingEnd }
}

function levelView(intensity: number, labels: Array<[number, string]>, fallback: string): LivingLevelView {
  const i = clamp01(intensity)
  let label = fallback
  for (const [threshold, text] of labels) if (i >= threshold) { label = text; break }
  return { intensity: round4(i), label }
}

function dayPhaseAt(minute: number, sun: { sunriseMinute: number; sunsetMinute: number }): LivingDayPhase {
  if (minute < sun.sunriseMinute - 60) return 'night'
  if (minute < sun.sunriseMinute - 5) return 'dawn'
  if (minute < 11 * 60) return 'morning'
  if (minute < 14 * 60) return 'noon'
  if (minute < sun.sunsetMinute - 60) return 'afternoon'
  if (minute < sun.sunsetMinute + 30) return 'dusk'
  return 'night'
}

function scheduleLineFrom(events: LivingEventView[]): string {
  return events.map((e) => e.title + ' ' + e.startClock).join(' · ')
}

/**
 * Evaluate the whole living-world read model for the current TimeWeatherView.
 * Pure: same view + same options -> deep-equal result.
 */
export function evaluateLivingTaishan(view: TimeWeatherView, options: LivingEvaluateOptions = {}): LivingWorldView {
  const minute = wrapMinute(finite(view.clock?.minuteOfDay, 0))
  const day = Math.max(0, Math.floor(finite(view.clock?.day, 0)))
  const s = typeof options.s === 'number' && Number.isFinite(options.s) ? options.s : null
  const sun = livingSunTimes(view)
  const events = buildEvents(view, minute, s)
  const activeIds = events.filter((e) => e.active).map((e) => e.id)
  const activeEvent = events.find((e) => e.active) ?? null
  const next = events.find((e) => e.status === 'upcoming') ?? null
  const nextEvent = next
    ? { id: next.id, title: next.title, place: next.place, startClock: next.startClock, inMinutes: Math.max(0, Math.round(next.startMinute - minute)) }
    : events.length > 0
      ? { id: events[0].id, title: events[0].title, place: events[0].place, startClock: events[0].startClock, inMinutes: Math.round(MINUTES_PER_DAY - minute + events[0].startMinute) }
      : null
  const weather = (view.weather && view.weather in LIVING_WEATHER_FACTORS ? view.weather : 'clear') as WeatherId
  const factors = LIVING_WEATHER_FACTORS[weather]
  const mp = marketPhaseAt(minute, sun)
  const market: LivingMarketView = {
    phase: mp.phase,
    label: LIVING_MARKET_PHASE_LABELS[mp.phase],
    open: mp.phase !== 'closed',
    intensity: round4(clamp01(mp.baseIntensity * factors.crowd)),
    baseIntensity: round4(clamp01(mp.baseIntensity)),
    openMinute: mp.openMinute,
    closeMinute: mp.closeMinute,
    openClock: clockOf(mp.openMinute),
    closeClock: clockOf(mp.closeMinute),
  }

  const daylight = clamp01(finite(view.ambient?.daylight, 0))
  const dawnBell = events.find((e) => e.id === 'dawnBell')
  // 香火: low at night; rises with daylight; a clear peak around 晨钟 (头炷香).
  let bellAffinity = 0
  if (dawnBell) {
    const from = dawnBell.startMinute - 30
    const to = dawnBell.endMinute + 30
    if (minute >= from && minute <= to) bellAffinity = 1
    else if (minute > to && minute < to + 60) bellAffinity = 1 - (minute - to) / 60
    else if (minute < from && minute > from - 60) bellAffinity = 1 - (from - minute) / 60
  }
  const incenseBase = clamp01(0.16 + 0.34 * daylight + 0.48 * bellAffinity)
  const incenseIntensity = clamp01(incenseBase * factors.incense)
  // Night/dusk brightness + a weather allowance so fog/rain/snow light the lanterns by day.
  const lanternBase = clamp01(clamp01(1 - daylight * 1.65) + factors.lantern * (1 - 0.5 * daylight))
  const steamBase = clamp01(mp.baseIntensity * factors.steam * (finite(view.temperatureC, 12) <= 8 ? 1.15 : finite(view.temperatureC, 12) <= 18 ? 1 : 0.72))
  const voiceIntensity = clamp01(mp.baseIntensity * factors.voice)

  const crowd = levelView(market.intensity, [[0.75, '人声鼎沸'], [0.45, '街市正闹'], [0.2, '三三两两'], [0.05, '冷清']], '无人')
  const voice = levelView(voiceIntensity, [[0.7, '叫卖声相闻'], [0.4, '人语低低'], [0.12, '偶有吆喝'], [0.03, '万籁俱寂']], '无人声')
  const incense = levelView(incenseIntensity, [[0.65, '香火鼎盛'], [0.42, '香烟袅袅'], [0.2, '余香未散']], '香炉静置')
  const lantern = levelView(lanternBase, [[0.6, '灯火满街'], [0.3, '灯笼初上'], [0.08, '一灯如豆']], '灯未点')
  const steam = levelView(steamBase, [[0.55, '热气腾腾'], [0.3, '白气袅袅'], [0.08, '微有热气']], '灶冷')

  const elevationDeg = finite(view.sun?.elevationDeg, 0)
  const goldenHour = round4(clamp01(1 - Math.abs(elevationDeg) / 12))
  const sunView: LivingSunView = {
    sunriseMinute: round4(sun.sunriseMinute),
    sunsetMinute: round4(sun.sunsetMinute),
    sunriseClock: clockOf(sun.sunriseMinute),
    sunsetClock: clockOf(sun.sunsetMinute),
    elevationDeg: round4(elevationDeg),
    phase: view.sun?.phase ?? (daylight > 0.5 ? 'day' : 'night'),
    goldenHour,
  }

  const dayPhase = dayPhaseAt(minute, sun)
  const weatherLink: LivingWeatherLink = {
    weather, weatherLabel: view.weatherLabel ?? weather, factors,
    rain: weather === 'rain', snow: weather === 'snow', foggy: weather === 'fog', afterrain: weather === 'afterrain',
    notes: [factors.note],
  }

  return {
    version: LIVING_TAISHAN_VERSION,
    clockText: clockOf(minute), minuteOfDay: round4(minute), day, season: view.season ?? 'spring',
    dayPhase, dayPhaseLabel: LIVING_DAY_PHASE_LABELS[dayPhase],
    sun: sunView, events, activeEvents: activeIds, activeEvent, nextEvent,
    market, crowd, voice, incense, lantern, steam, weatherLink,
    scheduleLine: scheduleLineFrom(events),
    signature: [weather, dayPhase, market.phase, activeIds.join('+'), Math.round(lantern.intensity * 100)].join('|'),
  }
}

/** Events that just began / ended between two evaluations (for toast + audio cue). */
export function livingTransition(prev: LivingWorldView | null, next: LivingWorldView): LivingTransition {
  const was = new Set(prev ? prev.activeEvents : [])
  const is = new Set(next.activeEvents)
  return {
    began: next.events.filter((e) => is.has(e.id) && !was.has(e.id)),
    ended: (prev ? prev.events : []).filter((e) => was.has(e.id) && !is.has(e.id)),
  }
}

/** Events whose window is active at this minute (no view needed) — audit helper. */
export function livingMinutesForEvent(view: Pick<TimeWeatherView, 'sun'>, id: LivingEventId): { startMinute: number; endMinute: number } | null {
  const sun = livingSunTimes(view)
  const tpl = LIVING_EVENT_TEMPLATES.find((t) => t.id === id)
  if (!tpl) return null
  const w = eventWindow(tpl, sun)
  return { startMinute: w.start, endMinute: w.end }
}

/** The five event windows as [title, startClock, endClock] rows for docs / audit. */
export function livingScheduleRows(view: Pick<TimeWeatherView, 'sun'>): Array<{ id: LivingEventId; title: string; place: string; startClock: string; endClock: string; startMinute: number; endMinute: number }> {
  const sun = livingSunTimes(view)
  return LIVING_EVENT_TEMPLATES.map((tpl) => { const w = eventWindow(tpl, sun); return { id: tpl.id, title: tpl.title, place: tpl.place, startClock: clockOf(w.start), endClock: clockOf(w.end), startMinute: round4(w.start), endMinute: round4(w.end) } })
}
