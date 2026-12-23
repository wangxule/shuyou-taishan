/**
 * NPC schedule core (C/E stage) — pure TypeScript, engine-free, deterministic.
 *
 * Scope (task-68): data-driven daily schedules for NPCs. An activity is one of
 * stall / mountain / meal / closeStall / rest. A "schedule definition" is an
 * ordered list of rules; each rule may restrict the clock window (including
 * overnight windows), weekdays, absolute days, seasons and weather.
 *
 * Design rules:
 *   - No DOM, no Babylon, no Date.now(), no Math.random().
 *   - State is a plain JSON-safe object; every transition is a pure function
 *     (input state is never mutated). Serialization is versioned (save v1).
 *   - Fixed precedence: highest priority wins, ties go to the earlier rule.
 *     When no rule matches, the definition's fallback (default: rest) is used.
 *   - A tick takes the canonical context { day, minuteOfDay, season, weather }
 *     (see scheduleContextFromTimeWeather) and recomputes every NPC's active
 *     rule. The activity is therefore a pure function of the context: stepping
 *     one minute at a time and jumping straight to the same minute resolve to
 *     the same activity and rule.
 *   - Weekday / absolute-day gates use the "window anchor day": the day on
 *     which the current window occurrence started. For an overnight window
 *     (from > to) before its end, that is the previous calendar day.
 *   - Unknown weather ids degrade to 'clear'; an unknown/missing season is
 *     derived from the day. Non-finite day/minute values throw RangeError
 *     (same contract as timeWeather).
 *
 * Typical wiring (future app integration; this module is not wired in yet):
 *   const view = getTimeWeatherView(timeWeather)
 *   const ctx = scheduleContextFromTimeWeather(view)
 *   const result = tickNpcSchedules(state, book, ctx)
 *   result.changes        // activities that just changed
 *   result.view           // labels + grouped ids for HUD / animation
 *   save.npcSchedule = serializeNpcScheduleState(result.state)
 */

import {
  DEFAULT_DAYS_PER_SEASON,
  MINUTES_PER_DAY,
  SEASONS,
  WEATHER_STATES,
  absMinutesToClock,
  formatClock,
  normalizeClock,
  normalizeWeatherId,
  parseClockMinutes,
  seasonForDay,
  type Season,
  type TimeWeatherView,
  type WeatherId,
} from '../world/timeWeather.ts'

// ---------------------------------------------------------------------------
// 1. Constants and ids
// ---------------------------------------------------------------------------

/** Save/state schema version for the NPC schedule core. */
export const NPC_SCHEDULE_VERSION = 1 as const

/**
 * The five NPC activity states of the C/E plan (摊位 / 上山 / 用膳 / 收摊 / 休息).
 * Canonical order is also the key order of NpcScheduleView.byActivity.
 */
export const NPC_ACTIVITIES = ['stall', 'mountain', 'meal', 'closeStall', 'rest'] as const
export type NpcActivity = (typeof NPC_ACTIVITIES)[number]

export const NPC_ACTIVITY_LABELS: Readonly<Record<NpcActivity, string>> = {
  stall: '摆摊',
  mountain: '上山',
  meal: '用膳',
  closeStall: '收摊',
  rest: '休息',
}

/** Activity used when a definition has no fallback field. */
export const NPC_SCHEDULE_FALLBACK_ACTIVITY: NpcActivity = 'rest'

/** Canonical weekday ids: day 0 (the first spring day) is a Monday. */
export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type WeekdayName = (typeof WEEKDAYS)[number]
export type WeekdayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6
/** A weekday may be written as a 0..6 index (0 = Monday) or as 'mon'..'sun'. */
export type WeekdaySelector = WeekdayIndex | WeekdayName

export const WEEKDAY_LABELS: Readonly<Record<WeekdayName, string>> = {
  mon: '周一',
  tue: '周二',
  wed: '周三',
  thu: '周四',
  fri: '周五',
  sat: '周六',
  sun: '周日',
}

/**
 * Suggested priority tiers (all priorities are plain numbers; these are only
 * conventions that keep schedule data readable):
 *   routine 10 < seasonal 20 < weather 100 < special 200.
 * A rule with no priority defaults to 0 and loses to every tiered rule.
 */
export const NPC_SCHEDULE_PRIORITY_TIERS = {
  routine: 10,
  seasonal: 20,
  weather: 100,
  special: 200,
} as const

/** Activity label helper, tolerant of unknown ids. */
export function npcActivityLabel(activity: NpcActivity | string): string {
  return NPC_ACTIVITY_LABELS[activity as NpcActivity] ?? String(activity)
}

// ---------------------------------------------------------------------------
// 2. Weekday helper (day 0 = Monday)
// ---------------------------------------------------------------------------

/** 0 = Monday ... 6 = Sunday. Negative days wrap like modulo. */
export function weekdayOfDay(day: number): WeekdayIndex {
  const whole = typeof day === 'number' && Number.isFinite(day) ? Math.floor(day) : 0
  return (((whole % 7) + 7) % 7) as WeekdayIndex
}

/** 'mon'..'sun' for an absolute day index (day 0 = Monday). */
export function weekdayNameOfDay(day: number): WeekdayName {
  return WEEKDAYS[weekdayOfDay(day)]
}

/** Parse a weekday selector (0..6 or 'mon'..'sun'); null when invalid. */
export function parseWeekday(value: unknown): WeekdayIndex | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 6) {
    return value as WeekdayIndex
  }
  if (typeof value === 'string') {
    const index = (WEEKDAYS as readonly string[]).indexOf(value)
    if (index >= 0) return index as WeekdayIndex
  }
  return null
}

// ---------------------------------------------------------------------------
// 3. Schedule data model
// ---------------------------------------------------------------------------

/**
 * One schedule rule: a clock window plus optional calendar/weather gates.
 *
 * Time window semantics:
 *   - 'HH:MM' minutes since local midnight. from is inclusive, to is exclusive:
 *     05:30–11:30 covers 05:30 ... 11:29.
 *   - from < to  : same-day window.
 *   - from > to  : overnight window (e.g. 21:00–05:30). The window is anchored
 *                  to the day it starts; at 02:00 the anchor day is yesterday.
 *   - from === to, or both omitted: an all-day window (00:00–24:00).
 *
 * Calendar gates are evaluated at the anchor day (the day the window starts).
 * Season and weather gates are evaluated against the current context.
 * An omitted or empty list means "no restriction". All present gates must pass.
 */
export interface NpcScheduleRule {
  /** Unique within its definition; recorded as the active rule id in state. */
  id: string
  activity: NpcActivity
  /** Inclusive start 'HH:MM'. Omit with to for an all-day rule. */
  from?: string
  /** Exclusive end 'HH:MM'. Omit with from for an all-day rule. */
  to?: string
  /** Higher wins. Ties go to the earlier rule. Default 0. */
  priority?: number
  /** Allowed weekdays (0=Mon..6=Sun or 'mon'..'sun') at the anchor day. */
  weekdays?: readonly WeekdaySelector[]
  /** Allowed absolute day indices (day 0 = first spring day) at the anchor day. */
  days?: readonly number[]
  /** Allowed seasons (TimeWeather timeContext.season). */
  seasons?: readonly Season[]
  /** Allowed weather ids (TimeWeatherView.weather). */
  weather?: readonly WeatherId[]
  /** Blocked weather ids, applied after weather. */
  blockedWeather?: readonly WeatherId[]
  /** Free-form documentation, ignored by evaluation. */
  note?: string
}

/** One NPC's full schedule. */
export interface NpcScheduleDefinition {
  npcId: string
  /** Optional display name (only used by the view). */
  name?: string
  /** Activity when no rule matches. Default 'rest'. */
  fallback?: NpcActivity
  rules: readonly NpcScheduleRule[]
}

/** The schedule table passed to state creation / tick (one entry per NPC). */
export type NpcScheduleBook = readonly NpcScheduleDefinition[]

// ---------------------------------------------------------------------------
// 4. Context (TimeWeather bridge)
// ---------------------------------------------------------------------------

/** Lenient input accepted by normalizeNpcScheduleContext / evaluate / tick. */
export interface NpcScheduleContextInput {
  /** Absolute game day since world start (TimeWeatherView.clock.day). */
  day: number
  /** Minutes since local midnight (TimeWeatherView.timeContext.minuteOfDay). */
  minuteOfDay: number
  /** Season (TimeWeatherView.timeContext.season). Defaults to seasonForDay(day). */
  season?: Season
  /** Weather id (TimeWeatherView.weather). Defaults to 'clear'. */
  weather?: string
  /** Only used when season is omitted. Default 30 (timeWeather default). */
  daysPerSeason?: number
}

/** Canonical, validated context (integer minute, known season + weather id). */
export interface NpcScheduleContext {
  day: number
  minuteOfDay: number
  season: Season
  weather: WeatherId
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNpcActivity(value: unknown): value is NpcActivity {
  return typeof value === 'string' && (NPC_ACTIVITIES as readonly string[]).includes(value)
}

function isSeason(value: unknown): value is Season {
  return typeof value === 'string' && (SEASONS as readonly string[]).includes(value)
}

/**
 * Canonicalise a schedule context: integer minute + day via timeWeather's
 * normalizeClock (day/minute overflow wraps), season/weather filled with safe
 * defaults. Throws RangeError when day or minuteOfDay is not finite.
 */
export function normalizeNpcScheduleContext(input: NpcScheduleContextInput): NpcScheduleContext {
  if (!isRecord(input)) {
    throw new TypeError('normalizeNpcScheduleContext(): expected a context object')
  }
  const rawDay = input.day
  const rawMinute = input.minuteOfDay
  if (typeof rawDay !== 'number' || !Number.isFinite(rawDay)) {
    throw new RangeError('normalizeNpcScheduleContext(): day must be a finite number')
  }
  if (typeof rawMinute !== 'number' || !Number.isFinite(rawMinute)) {
    throw new RangeError('normalizeNpcScheduleContext(): minuteOfDay must be a finite number')
  }
  const clock = normalizeClock(Math.floor(rawDay), rawMinute)
  const day = clock.day
  const minuteOfDay = Math.min(MINUTES_PER_DAY - 1, Math.max(0, Math.floor(clock.minuteOfDay)))
  const daysPerSeason =
    typeof input.daysPerSeason === 'number' && Number.isFinite(input.daysPerSeason) && input.daysPerSeason >= 1
      ? Math.floor(input.daysPerSeason)
      : DEFAULT_DAYS_PER_SEASON
  const season = isSeason(input.season) ? input.season : seasonForDay(day, daysPerSeason)
  const weather = normalizeWeatherId(input.weather === undefined ? 'clear' : input.weather)
  return { day, minuteOfDay, season, weather }
}

/** Absolute game minute of a normalised context (day * 1440 + minuteOfDay). */
export function npcScheduleContextAbsMinute(context: NpcScheduleContext): number {
  return context.day * MINUTES_PER_DAY + context.minuteOfDay
}

/**
 * Build the schedule context from a TimeWeatherView (getTimeWeatherView(tw)):
 * day comes from view.clock.day, minute + season from view.timeContext, and
 * weather from view.weather. This is the intended TimeWeather hand-off.
 */
export function scheduleContextFromTimeWeather(
  view: Pick<TimeWeatherView, 'clock' | 'timeContext' | 'weather'>,
): NpcScheduleContext {
  if (!isRecord(view) || !isRecord(view.clock) || !isRecord(view.timeContext)) {
    throw new TypeError('scheduleContextFromTimeWeather(): expected a TimeWeatherView')
  }
  return normalizeNpcScheduleContext({
    day: view.clock.day,
    minuteOfDay: view.timeContext.minuteOfDay,
    season: view.timeContext.season,
    weather: view.weather,
  })
}

// ---------------------------------------------------------------------------
// 5. Rule matching + evaluation
// ---------------------------------------------------------------------------

interface WindowMatch {
  anchorDay: number
  windowStartAbsMinute: number
}

/**
 * Resolve a rule's clock window against a normalised context. Returns the
 * anchor day and the absolute minute at which this occurrence started, or
 * null when the clock window does not contain the context minute.
 */
function matchRuleWindow(rule: NpcScheduleRule, context: NpcScheduleContext): WindowMatch | null {
  const hasFrom = rule.from !== undefined
  const hasTo = rule.to !== undefined
  const dayStart = context.day * MINUTES_PER_DAY
  if (!hasFrom && !hasTo) {
    return { anchorDay: context.day, windowStartAbsMinute: dayStart }
  }
  const from = parseClockMinutes(rule.from)
  const to = parseClockMinutes(rule.to)
  if (from === null || to === null) return null
  const minute = context.minuteOfDay
  if (from === to) {
    return { anchorDay: context.day, windowStartAbsMinute: dayStart }
  }
  if (from < to) {
    if (minute >= from && minute < to) {
      return { anchorDay: context.day, windowStartAbsMinute: dayStart + from }
    }
    return null
  }
  // Overnight window (from > to): the occurrence is anchored to the day it started.
  if (minute >= from) {
    return { anchorDay: context.day, windowStartAbsMinute: dayStart + from }
  }
  if (minute < to) {
    return {
      anchorDay: context.day - 1,
      windowStartAbsMinute: dayStart - MINUTES_PER_DAY + from,
    }
  }
  return null
}

/** Full gate evaluation (clock window + weekday/day/season/weather conditions). */
function ruleMatchesAt(rule: NpcScheduleRule, context: NpcScheduleContext): WindowMatch | null {
  const window = matchRuleWindow(rule, context)
  if (window === null) return null

  if (rule.weekdays !== undefined && rule.weekdays.length > 0) {
    const weekday = weekdayOfDay(window.anchorDay)
    let allowed = false
    for (let i = 0; i < rule.weekdays.length; i += 1) {
      if (parseWeekday(rule.weekdays[i]) === weekday) {
        allowed = true
        break
      }
    }
    if (!allowed) return null
  }

  if (rule.days !== undefined && rule.days.length > 0) {
    if (!rule.days.includes(window.anchorDay)) return null
  }

  if (rule.seasons !== undefined && rule.seasons.length > 0) {
    if (!rule.seasons.includes(context.season)) return null
  }

  if (rule.weather !== undefined && rule.weather.length > 0) {
    if (!rule.weather.includes(context.weather)) return null
  }

  if (rule.blockedWeather !== undefined && rule.blockedWeather.length > 0) {
    if (rule.blockedWeather.includes(context.weather)) return null
  }

  return window
}

/**
 * True when a single rule is active at the given context (clock window + all
 * gates). Exposed for validation previews / debugging; the tick path uses the
 * same logic.
 */
export function isNpcScheduleRuleActive(rule: NpcScheduleRule, context: NpcScheduleContextInput): boolean {
  const ctx = normalizeNpcScheduleContext(context)
  return ruleMatchesAt(rule, ctx) !== null
}

/** Result of resolving one NPC's schedule at one context. */
export interface NpcScheduleResolution {
  npcId: string
  activity: NpcActivity
  activityLabel: string
  /** Winning rule id, or null when the fallback was used. */
  ruleId: string | null
  priority: number
  fallback: boolean
  /** Absolute minute at which the winning window occurrence started. */
  windowStartAbsMinute: number
  /** Day the winning occurrence is anchored to (overnight aware). */
  anchorDay: number
  /** Number of rules that matched at this context (0 for fallback). */
  matchCount: number
  context: NpcScheduleContext
}

function evaluateNormalized(def: NpcScheduleDefinition, context: NpcScheduleContext): NpcScheduleResolution {
  let winnerRule: NpcScheduleRule | null = null
  let winnerPriority = 0
  let winnerWindow: WindowMatch | null = null
  let matchCount = 0

  for (let i = 0; i < def.rules.length; i += 1) {
    const rule = def.rules[i]
    const window = ruleMatchesAt(rule, context)
    if (window === null) continue
    matchCount += 1
    const priority = typeof rule.priority === 'number' && Number.isFinite(rule.priority) ? rule.priority : 0
    // Strictly greater: an equal priority keeps the earlier rule.
    if (winnerWindow === null || priority > winnerPriority) {
      winnerRule = rule
      winnerPriority = priority
      winnerWindow = window
    }
  }

  if (winnerRule !== null && winnerWindow !== null) {
    return {
      npcId: def.npcId,
      activity: winnerRule.activity,
      activityLabel: npcActivityLabel(winnerRule.activity),
      ruleId: winnerRule.id,
      priority: winnerPriority,
      fallback: false,
      windowStartAbsMinute: winnerWindow.windowStartAbsMinute,
      anchorDay: winnerWindow.anchorDay,
      matchCount,
      context,
    }
  }

  const fallback = def.fallback ?? NPC_SCHEDULE_FALLBACK_ACTIVITY
  return {
    npcId: def.npcId,
    activity: fallback,
    activityLabel: npcActivityLabel(fallback),
    ruleId: null,
    priority: 0,
    fallback: true,
    windowStartAbsMinute: context.day * MINUTES_PER_DAY,
    anchorDay: context.day,
    matchCount: 0,
    context,
  }
}

/**
 * Resolve the active rule for one NPC at one context. Pure; the context is
 * normalised first. Definitions are expected to pass validateNpcSchedules.
 */
export function evaluateNpcSchedule(
  definition: NpcScheduleDefinition,
  context: NpcScheduleContextInput,
): NpcScheduleResolution {
  return evaluateNormalized(definition, normalizeNpcScheduleContext(context))
}

// ---------------------------------------------------------------------------
// 6. State, tick and view
// ---------------------------------------------------------------------------

/** Per-NPC persistent schedule memory. Plain JSON-safe object. */
export interface NpcScheduleNpcState {
  npcId: string
  activity: NpcActivity
  /** Rule that produced the activity, or null when the fallback was used. */
  ruleId: string | null
  priority: number
  fallback: boolean
  /** Absolute game minute at which this entry was first observed active. */
  sinceAbsMinute: number
  /** Number of non-initial entry changes observed since the state was created. */
  transitions: number
}

/** Whole-book state: per-NPC activities + the last applied context. */
export interface NpcScheduleState {
  version: typeof NPC_SCHEDULE_VERSION
  /** Number of tickNpcSchedules calls applied (create-with-context counts 0). */
  tickCount: number
  /** Absolute game minute of the most recent context, or null before any. */
  lastAbsMinute: number | null
  /** Last applied (normalised) context, or null before any. */
  lastContext: NpcScheduleContext | null
  /** npcId -> activity memory, in definition order after a tick. */
  npcs: Record<string, NpcScheduleNpcState>
}

/** One entry change emitted by a tick. */
export interface NpcScheduleChange {
  npcId: string
  /** null when this NPC was seen for the first time (initialization). */
  fromActivity: NpcActivity | null
  toActivity: NpcActivity
  fromRuleId: string | null
  toRuleId: string | null
  atAbsMinute: number
  atDay: number
  atMinuteOfDay: number
  /** True for the first observation of this NPC (not counted as a transition). */
  initial: boolean
}

/** Result of one tickNpcSchedules call. */
export interface NpcScheduleTickResult {
  state: NpcScheduleState
  context: NpcScheduleContext
  changes: NpcScheduleChange[]
  view: NpcScheduleView
}

/** Flattened per-NPC view row (labels + derived clock text). */
export interface NpcScheduleNpcView {
  npcId: string
  name: string | null
  activity: NpcActivity
  activityLabel: string
  ruleId: string | null
  priority: number
  fallback: boolean
  sinceAbsMinute: number
  sinceDay: number
  sinceMinuteOfDay: number
  sinceClockText: string
  transitions: number
}

/** Coherent read model for HUD / animation / debugging. Pure. */
export interface NpcScheduleView {
  version: typeof NPC_SCHEDULE_VERSION
  tickCount: number
  lastAbsMinute: number | null
  lastClockText: string | null
  lastContext: NpcScheduleContext | null
  /** Rows in definition order (or state order when book is omitted). */
  npcs: NpcScheduleNpcView[]
  /** npcIds grouped per activity (always all five keys). */
  byActivity: Record<NpcActivity, string[]>
}

function emptyNpcScheduleState(): NpcScheduleState {
  return { version: NPC_SCHEDULE_VERSION, tickCount: 0, lastAbsMinute: null, lastContext: null, npcs: {} }
}

function cloneContext(context: NpcScheduleContext): NpcScheduleContext {
  return { day: context.day, minuteOfDay: context.minuteOfDay, season: context.season, weather: context.weather }
}

function makeNpcState(
  definition: NpcScheduleDefinition,
  resolution: NpcScheduleResolution,
  sinceAbsMinute: number,
  transitions: number,
): NpcScheduleNpcState {
  return {
    npcId: definition.npcId,
    activity: resolution.activity,
    ruleId: resolution.ruleId,
    priority: resolution.priority,
    fallback: resolution.fallback,
    sinceAbsMinute,
    transitions,
  }
}

function buildNpcScheduleView(state: NpcScheduleState, book?: NpcScheduleBook): NpcScheduleView {
  const names = new Map<string, string | null>()
  const order: string[] = []
  if (book !== undefined) {
    for (const def of book) {
      names.set(def.npcId, def.name ?? null)
      order.push(def.npcId)
    }
  } else if (isRecord(state.npcs)) {
    for (const id of Object.keys(state.npcs)) order.push(id)
  }

  const seen = new Set<string>()
  const rows: NpcScheduleNpcView[] = []
  const byActivity: Record<NpcActivity, string[]> = {
    stall: [],
    mountain: [],
    meal: [],
    closeStall: [],
    rest: [],
  }

  for (const npcId of order) {
    if (seen.has(npcId)) continue
    seen.add(npcId)
    const n = isRecord(state.npcs) ? state.npcs[npcId] : undefined
    if (n === undefined) continue
    const since = absMinutesToClock(n.sinceAbsMinute)
    rows.push({
      npcId,
      name: names.get(npcId) ?? null,
      activity: n.activity,
      activityLabel: npcActivityLabel(n.activity),
      ruleId: n.ruleId,
      priority: n.priority,
      fallback: n.fallback,
      sinceAbsMinute: n.sinceAbsMinute,
      sinceDay: since.day,
      sinceMinuteOfDay: since.minuteOfDay,
      sinceClockText: formatClock(since.minuteOfDay),
      transitions: n.transitions,
    })
    if (isNpcActivity(n.activity)) byActivity[n.activity].push(npcId)
  }

  return {
    version: NPC_SCHEDULE_VERSION,
    tickCount: state.tickCount,
    lastAbsMinute: state.lastAbsMinute,
    lastClockText: state.lastContext === null ? null : formatClock(state.lastContext.minuteOfDay),
    lastContext: state.lastContext === null ? null : cloneContext(state.lastContext),
    npcs: rows,
    byActivity,
  }
}

/** Coherent read model for the current state. Pure; does not mutate state. */
export function getNpcScheduleView(state: NpcScheduleState, book?: NpcScheduleBook): NpcScheduleView {
  return buildNpcScheduleView(state, book)
}

/** Current activity for one NPC, or null when the NPC has no state yet. */
export function getNpcActivity(state: NpcScheduleState, npcId: string): NpcActivity | null {
  const n = isRecord(state.npcs) ? state.npcs[npcId] : undefined
  return n !== undefined && isNpcActivity(n.activity) ? n.activity : null
}

/**
 * Create an empty schedule state. When an initial context is supplied, every
 * NPC is initialised at that context (no change events, transitions = 0).
 * Throws when the definition book is invalid.
 */
export function createNpcScheduleState(
  book: NpcScheduleBook = [],
  initialContext?: NpcScheduleContextInput,
): NpcScheduleState {
  assertNpcSchedulesValid(book)
  if (initialContext === undefined) return emptyNpcScheduleState()
  const context = normalizeNpcScheduleContext(initialContext)
  const absMinute = npcScheduleContextAbsMinute(context)
  const npcs: Record<string, NpcScheduleNpcState> = {}
  for (const def of book) {
    npcs[def.npcId] = makeNpcState(def, evaluateNormalized(def, context), absMinute, 0)
  }
  return {
    version: NPC_SCHEDULE_VERSION,
    tickCount: 0,
    lastAbsMinute: absMinute,
    lastContext: context,
    npcs,
  }
}

/**
 * Apply one schedule context (normally from getTimeWeatherView).
 *
 * Every NPC is re-resolved from the schedule book:
 *   - first observation             -> state row + change with initial: true
 *   - activity or rule id changed   -> transitions += 1, sinceAbsMinute = now,
 *                                      change with initial: false
 *   - otherwise                     -> state row kept (previous since kept)
 * Definitions are authoritative: NPCs removed from the book are dropped and
 * new definitions are initialised. Pure: the input state is never mutated.
 */
export function tickNpcSchedules(
  state: NpcScheduleState,
  book: NpcScheduleBook,
  context: NpcScheduleContextInput,
): NpcScheduleTickResult {
  assertNpcSchedulesValid(book)
  const ctx = normalizeNpcScheduleContext(context)
  const absMinute = npcScheduleContextAbsMinute(ctx)
  const prevNpcs = state !== null && typeof state === 'object' && isRecord(state.npcs) ? state.npcs : {}

  let prevTickCount = 0
  if (state !== null && typeof state === 'object') {
    const rawTicks = (state as NpcScheduleState).tickCount
    if (typeof rawTicks === 'number' && Number.isInteger(rawTicks) && rawTicks >= 0) prevTickCount = rawTicks
  }

  const npcs: Record<string, NpcScheduleNpcState> = {}
  const changes: NpcScheduleChange[] = []

  for (const def of book) {
    const resolution = evaluateNormalized(def, ctx)
    const prev = prevNpcs[def.npcId]
    const prevValid =
      prev !== undefined &&
      typeof prev === 'object' &&
      prev !== null &&
      isNpcActivity(prev.activity) &&
      (prev.ruleId === null || typeof prev.ruleId === 'string')

    if (!prevValid) {
      npcs[def.npcId] = makeNpcState(def, resolution, absMinute, 0)
      changes.push({
        npcId: def.npcId,
        fromActivity: null,
        toActivity: resolution.activity,
        fromRuleId: null,
        toRuleId: resolution.ruleId,
        atAbsMinute: absMinute,
        atDay: ctx.day,
        atMinuteOfDay: ctx.minuteOfDay,
        initial: true,
      })
      continue
    }

    const prevTransitions =
      typeof prev.transitions === 'number' && Number.isInteger(prev.transitions) && prev.transitions >= 0
        ? prev.transitions
        : 0
    const prevSince =
      typeof prev.sinceAbsMinute === 'number' && Number.isFinite(prev.sinceAbsMinute) && prev.sinceAbsMinute >= 0
        ? Math.floor(prev.sinceAbsMinute)
        : absMinute

    if (prev.activity === resolution.activity && prev.ruleId === resolution.ruleId) {
      npcs[def.npcId] = {
        npcId: def.npcId,
        activity: resolution.activity,
        ruleId: resolution.ruleId,
        priority: resolution.priority,
        fallback: resolution.fallback,
        sinceAbsMinute: prevSince,
        transitions: prevTransitions,
      }
      continue
    }

    npcs[def.npcId] = makeNpcState(def, resolution, absMinute, prevTransitions + 1)
    changes.push({
      npcId: def.npcId,
      fromActivity: prev.activity,
      toActivity: resolution.activity,
      fromRuleId: prev.ruleId,
      toRuleId: resolution.ruleId,
      atAbsMinute: absMinute,
      atDay: ctx.day,
      atMinuteOfDay: ctx.minuteOfDay,
      initial: false,
    })
  }

  const nextState: NpcScheduleState = {
    version: NPC_SCHEDULE_VERSION,
    tickCount: prevTickCount + 1,
    lastAbsMinute: absMinute,
    lastContext: ctx,
    npcs,
  }
  return {
    state: nextState,
    context: ctx,
    changes,
    view: buildNpcScheduleView(nextState, book),
  }
}

// ---------------------------------------------------------------------------
// 7. Validation
// ---------------------------------------------------------------------------

function validateWeekdayList(value: unknown, path: string, issues: string[]): void {
  if (value === undefined) return
  if (!Array.isArray(value)) {
    issues.push(path + ': expected an array of weekdays (0..6 or mon..sun)')
    return
  }
  for (let i = 0; i < value.length; i += 1) {
    if (parseWeekday(value[i]) === null) {
      issues.push(
        path + '[' + i + ']: expected weekday 0..6 or one of ' + WEEKDAYS.join('/') + ', got ' + JSON.stringify(value[i]),
      )
    }
  }
}

function validateDayList(value: unknown, path: string, issues: string[]): void {
  if (value === undefined) return
  if (!Array.isArray(value)) {
    issues.push(path + ': expected an array of absolute day indices')
    return
  }
  for (let i = 0; i < value.length; i += 1) {
    const day = value[i]
    if (typeof day !== 'number' || !Number.isInteger(day) || day < 0) {
      issues.push(path + '[' + i + ']: expected a non-negative integer day, got ' + JSON.stringify(day))
    }
  }
}

function validateEnumList(
  value: unknown,
  allowed: readonly string[],
  label: string,
  path: string,
  issues: string[],
): void {
  if (value === undefined) return
  if (!Array.isArray(value)) {
    issues.push(path + ': expected an array of ' + label + ' ids')
    return
  }
  for (let i = 0; i < value.length; i += 1) {
    const entry = value[i]
    if (typeof entry !== 'string' || !allowed.includes(entry)) {
      issues.push(path + '[' + i + ']: expected one of ' + allowed.join('/') + ', got ' + JSON.stringify(entry))
    }
  }
}

function validateRule(rule: unknown, path: string, seenRuleIds: Set<string>, issues: string[]): void {
  if (!isRecord(rule)) {
    issues.push(path + ': expected an object')
    return
  }

  if (typeof rule.id !== 'string' || rule.id.length === 0) {
    issues.push(path + '.id: expected a non-empty string')
  } else if (seenRuleIds.has(rule.id)) {
    issues.push(path + '.id: duplicate rule id "' + rule.id + '"')
  } else {
    seenRuleIds.add(rule.id)
  }

  if (!isNpcActivity(rule.activity)) {
    issues.push(
      path + '.activity: unknown activity ' + JSON.stringify(rule.activity) + ' (expected one of ' + NPC_ACTIVITIES.join(', ') + ')',
    )
  }

  const hasFrom = rule.from !== undefined
  const hasTo = rule.to !== undefined
  if (hasFrom !== hasTo) {
    issues.push(path + ': "from" and "to" must be provided together (omit both for an all-day rule)')
  }
  if (hasFrom && parseClockMinutes(rule.from) === null) {
    issues.push(path + '.from: expected 24h "HH:MM", got ' + JSON.stringify(rule.from))
  }
  if (hasTo && parseClockMinutes(rule.to) === null) {
    issues.push(path + '.to: expected 24h "HH:MM", got ' + JSON.stringify(rule.to))
  }

  if (rule.priority !== undefined) {
    if (typeof rule.priority !== 'number' || !Number.isFinite(rule.priority)) {
      issues.push(path + '.priority: expected a finite number, got ' + JSON.stringify(rule.priority))
    }
  }

  validateWeekdayList(rule.weekdays, path + '.weekdays', issues)
  validateDayList(rule.days, path + '.days', issues)
  validateEnumList(rule.seasons, SEASONS, 'season', path + '.seasons', issues)
  validateEnumList(rule.weather, WEATHER_STATES, 'weather', path + '.weather', issues)
  validateEnumList(rule.blockedWeather, WEATHER_STATES, 'weather', path + '.blockedWeather', issues)

  if (rule.note !== undefined && typeof rule.note !== 'string') {
    issues.push(path + '.note: expected a string')
  }
}

function validateDefinition(entry: unknown, path: string, seenNpcIds: Set<string> | null, issues: string[]): void {
  if (!isRecord(entry)) {
    issues.push(path + ': expected a schedule object')
    return
  }
  if (typeof entry.npcId !== 'string' || entry.npcId.length === 0) {
    issues.push(path + '.npcId: expected a non-empty string')
  } else if (seenNpcIds !== null) {
    if (seenNpcIds.has(entry.npcId)) issues.push(path + '.npcId: duplicate npcId "' + entry.npcId + '"')
    else seenNpcIds.add(entry.npcId)
  }
  if (entry.name !== undefined && typeof entry.name !== 'string') {
    issues.push(path + '.name: expected a string')
  }
  if (entry.fallback !== undefined && !isNpcActivity(entry.fallback)) {
    issues.push(
      path + '.fallback: unknown activity ' + JSON.stringify(entry.fallback) + ' (expected one of ' + NPC_ACTIVITIES.join(', ') + ')',
    )
  }
  if (!Array.isArray(entry.rules)) {
    issues.push(path + '.rules: expected an array')
    return
  }
  const seenRuleIds = new Set<string>()
  for (let i = 0; i < entry.rules.length; i += 1) {
    validateRule(entry.rules[i], path + '.rules[' + i + ']', seenRuleIds, issues)
  }
}

/** Validate one schedule definition; returns a list of issues (empty = valid). */
export function validateNpcSchedule(value: unknown, path = 'npcSchedule'): string[] {
  const issues: string[] = []
  validateDefinition(value, path, null, issues)
  return issues
}

/** Validate a schedule book; returns a list of issues (empty = valid). */
export function validateNpcSchedules(value: unknown): string[] {
  if (!Array.isArray(value)) return ['npcSchedules: expected an array of schedule definitions']
  const issues: string[] = []
  const seenNpcIds = new Set<string>()
  for (let i = 0; i < value.length; i += 1) {
    validateDefinition(value[i], 'npcSchedules[' + i + ']', seenNpcIds, issues)
  }
  return issues
}

/** Throw a readable Error when a schedule book is invalid. */
export function assertNpcSchedulesValid(value: unknown): asserts value is NpcScheduleBook {
  const issues = validateNpcSchedules(value)
  if (issues.length > 0) {
    throw new Error('Invalid NPC schedule definitions:\n - ' + issues.join('\n - '))
  }
}

// ---------------------------------------------------------------------------
// 8. Serialization / tolerant restore
// ---------------------------------------------------------------------------

/** Deep-clone the plain, JSON-safe state (safe to JSON.stringify). */
export function serializeNpcScheduleState(state: NpcScheduleState): NpcScheduleState {
  const npcs: Record<string, NpcScheduleNpcState> = {}
  for (const [id, n] of Object.entries(state.npcs)) {
    npcs[id] = {
      npcId: n.npcId,
      activity: n.activity,
      ruleId: n.ruleId,
      priority: n.priority,
      fallback: n.fallback,
      sinceAbsMinute: n.sinceAbsMinute,
      transitions: n.transitions,
    }
  }
  return {
    version: NPC_SCHEDULE_VERSION,
    tickCount: state.tickCount,
    lastAbsMinute: state.lastAbsMinute,
    lastContext: state.lastContext === null ? null : cloneContext(state.lastContext),
    npcs,
  }
}

function parseStoredContext(raw: unknown): NpcScheduleContext | null {
  if (!isRecord(raw)) return null
  if (typeof raw.day !== 'number' || !Number.isFinite(raw.day)) return null
  if (typeof raw.minuteOfDay !== 'number' || !Number.isFinite(raw.minuteOfDay)) return null
  try {
    return normalizeNpcScheduleContext({
      day: raw.day,
      minuteOfDay: raw.minuteOfDay,
      season: isSeason(raw.season) ? raw.season : undefined,
      weather: typeof raw.weather === 'string' ? raw.weather : undefined,
    })
  } catch {
    return null
  }
}

function restoreNpcState(npcId: string, raw: unknown, fallbackSince: number): NpcScheduleNpcState | null {
  if (!isRecord(raw)) return null
  if (!isNpcActivity(raw.activity)) return null
  const ruleId = typeof raw.ruleId === 'string' ? raw.ruleId : null
  const priority = typeof raw.priority === 'number' && Number.isFinite(raw.priority) ? raw.priority : 0
  const sinceAbsMinute =
    typeof raw.sinceAbsMinute === 'number' && Number.isFinite(raw.sinceAbsMinute) && raw.sinceAbsMinute >= 0
      ? Math.floor(raw.sinceAbsMinute)
      : fallbackSince
  const transitions =
    typeof raw.transitions === 'number' && Number.isInteger(raw.transitions) && raw.transitions >= 0
      ? raw.transitions
      : 0
  return {
    npcId,
    activity: raw.activity,
    ruleId,
    priority,
    fallback: ruleId === null,
    sinceAbsMinute,
    transitions,
  }
}

/**
 * Tolerant restore of a saved schedule state.
 *
 *   - non-object / wrong version -> fresh empty state (never throws)
 *   - invalid or missing lastContext -> lastContext = null, lastAbsMinute = null
 *   - per-NPC activity / fields are sanitised; an invalid NPC record is dropped
 *   - with book given (recommended), records are kept only for defined NPCs;
 *     missing/invalid records are rebuilt from the last context when possible
 *     (else they stay absent and the next tick initialises them as initial)
 *   - never mutates the input; valid serialized states round-trip exactly
 */
export function deserializeNpcScheduleState(raw: unknown, book?: NpcScheduleBook): NpcScheduleState {
  if (book !== undefined) assertNpcSchedulesValid(book)
  if (!isRecord(raw)) return emptyNpcScheduleState()
  if (raw.version !== undefined && raw.version !== NPC_SCHEDULE_VERSION) return emptyNpcScheduleState()

  const context = parseStoredContext(raw.lastContext)
  const lastAbsMinute = context === null ? null : npcScheduleContextAbsMinute(context)
  const tickCount =
    typeof raw.tickCount === 'number' && Number.isInteger(raw.tickCount) && raw.tickCount >= 0 ? raw.tickCount : 0
  const rawNpcs = isRecord(raw.npcs) ? raw.npcs : {}

  const npcs: Record<string, NpcScheduleNpcState> = {}

  if (book !== undefined) {
    for (const def of book) {
      const restored = restoreNpcState(def.npcId, rawNpcs[def.npcId], lastAbsMinute ?? 0)
      if (restored !== null) {
        npcs[def.npcId] = restored
        continue
      }
      if (context !== null) {
        const resolution = evaluateNormalized(def, context)
        npcs[def.npcId] = makeNpcState(def, resolution, lastAbsMinute as number, 0)
      }
      // No context: leave absent; the next tick will initialise it (initial: true).
    }
  } else {
    for (const npcId of Object.keys(rawNpcs)) {
      const restored = restoreNpcState(npcId, rawNpcs[npcId], lastAbsMinute ?? 0)
      if (restored !== null) npcs[npcId] = restored
    }
  }

  return {
    version: NPC_SCHEDULE_VERSION,
    tickCount,
    lastAbsMinute,
    lastContext: context,
    npcs,
  }
}

// ---------------------------------------------------------------------------
// 9. Example content preset (data only; not wired into the app)
// ---------------------------------------------------------------------------

/**
 * Reference "Red Gate street vendor" schedule used by the unit tests and the
 * design doc. It is plain data, not app wiring: the lead can lift it into the
 * content tables later. Demonstrates all five activities plus every gate:
 *
 *   weekday routine  -> stall / meal / closeStall / rest
 *   weekend          -> mountain (spring/summer/autumn, 07:00–11:30)
 *   winter           -> later opening (rest until 07:00); weekend mountain
 *                       only when clear/cloud and from 08:00
 *   rain/snow/fog    -> closeStall 05:30–08:00, then rest until 21:00
 *   fair days        -> stall straight through lunch (days 5, 15, 25)
 *   overnight rest   -> 21:00–05:30 (anchored to the day it starts)
 *
 * Day 0 is Monday, so days 5/15/25 are not tied to a weekday.
 */
export const TAISHAN_STREET_VENDOR_SCHEDULE: NpcScheduleDefinition = {
  npcId: 'npc_street_vendor',
  name: '红门街市摊主',
  fallback: 'rest',
  rules: [
    { id: 'rest-night', activity: 'rest', from: '21:00', to: '05:30', priority: 10 },
    { id: 'stall-morning', activity: 'stall', from: '05:30', to: '11:30', priority: 10 },
    { id: 'meal-lunch', activity: 'meal', from: '11:30', to: '12:30', priority: 10 },
    { id: 'stall-afternoon', activity: 'stall', from: '12:30', to: '17:30', priority: 10 },
    { id: 'close-stall', activity: 'closeStall', from: '17:30', to: '18:30', priority: 10 },
    { id: 'meal-dinner', activity: 'meal', from: '18:30', to: '19:30', priority: 10 },
    { id: 'rest-evening', activity: 'rest', from: '19:30', to: '21:00', priority: 10 },
    {
      id: 'mountain-weekend',
      activity: 'mountain',
      from: '07:00',
      to: '11:30',
      priority: 20,
      weekdays: ['sat', 'sun'],
      seasons: ['spring', 'summer', 'autumn'],
    },
    {
      id: 'winter-late-open',
      activity: 'rest',
      from: '05:30',
      to: '07:00',
      priority: 25,
      seasons: ['winter'],
    },
    {
      id: 'mountain-winter-weekend',
      activity: 'mountain',
      from: '08:00',
      to: '11:30',
      priority: 30,
      weekdays: ['sat', 'sun'],
      seasons: ['winter'],
      weather: ['clear', 'cloud'],
    },
    {
      id: 'fair-day-stall',
      activity: 'stall',
      from: '11:30',
      to: '13:00',
      priority: 40,
      days: [5, 15, 25],
    },
    {
      id: 'weather-close',
      activity: 'closeStall',
      from: '05:30',
      to: '21:00',
      priority: 100,
      weather: ['rain', 'snow', 'fog'],
    },
    {
      id: 'weather-rest',
      activity: 'rest',
      from: '08:00',
      to: '21:00',
      priority: 110,
      weather: ['rain', 'snow', 'fog'],
    },
  ],
}
