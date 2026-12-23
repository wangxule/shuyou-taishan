/**
 * NPC schedule core unit tests (task-68) — node:test, no browser, no engine.
 *
 * Run:
 *   node --experimental-strip-types --test tests/unit/npcSchedule.test.mjs
 *
 * Covers: weekday/absolute-day/season/weather/time-window gating, priority and
 * fallback resolution, the five planned activities, the reference Taishan
 * street-vendor schedule, deterministic tick + change records, tick-granularity
 * agreement, the TimeWeather bridge (real getTimeWeatherView), tolerant save
 * round-trip, validation, and input immutability.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  NPC_SCHEDULE_VERSION,
  NPC_ACTIVITIES,
  NPC_ACTIVITY_LABELS,
  NPC_SCHEDULE_FALLBACK_ACTIVITY,
  NPC_SCHEDULE_PRIORITY_TIERS,
  WEEKDAYS,
  WEEKDAY_LABELS,
  weekdayOfDay,
  weekdayNameOfDay,
  parseWeekday,
  npcActivityLabel,
  normalizeNpcScheduleContext,
  npcScheduleContextAbsMinute,
  scheduleContextFromTimeWeather,
  isNpcScheduleRuleActive,
  evaluateNpcSchedule,
  createNpcScheduleState,
  tickNpcSchedules,
  getNpcScheduleView,
  getNpcActivity,
  serializeNpcScheduleState,
  deserializeNpcScheduleState,
  validateNpcSchedule,
  validateNpcSchedules,
  assertNpcSchedulesValid,
  TAISHAN_STREET_VENDOR_SCHEDULE,
} from '../../src/gameplay/npcSchedule.ts'

import {
  WEATHER_STATES,
  createTimeWeather,
  advanceTimeWeather,
  forceWeather,
  getTimeWeatherView,
  seasonForDay,
} from '../../src/world/timeWeather.ts'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const VENDOR = TAISHAN_STREET_VENDOR_SCHEDULE
const BOOK = [VENDOR]

const TEA_AUNT = {
  npcId: 'npc_tea_aunt',
  name: '茶摊阿婆',
  fallback: 'rest',
  rules: [
    { id: 'tea-morning', activity: 'stall', from: '06:00', to: '12:00' },
    { id: 'tea-lunch', activity: 'meal', from: '12:00', to: '13:00' },
  ],
}

/** Context at day/hour/minute, deriving the season from the day by default. */
function c(day, hour, minute = 0, overrides = {}) {
  return {
    day,
    minuteOfDay: hour * 60 + minute,
    season: overrides.season === undefined ? seasonForDay(day) : overrides.season,
    weather: overrides.weather === undefined ? 'clear' : overrides.weather,
  }
}

function snapshot(value) {
  return JSON.parse(JSON.stringify(value))
}

function winDef(rules, fallback = 'rest', npcId = 'npc_w') {
  return { npcId, fallback, rules }
}

const VENDOR_WEATHER = ['clear', 'cloud', 'fog', 'rain', 'afterrain', 'snow']

// ---------------------------------------------------------------------------
// 1. Constants, weekdays, context
// ---------------------------------------------------------------------------

test('constants: five activity states, labels and priority tiers', () => {
  assert.deepEqual([...NPC_ACTIVITIES], ['stall', 'mountain', 'meal', 'closeStall', 'rest'])
  for (const activity of NPC_ACTIVITIES) {
    assert.equal(typeof NPC_ACTIVITY_LABELS[activity], 'string')
    assert.ok(NPC_ACTIVITY_LABELS[activity].length > 0)
  }
  assert.equal(NPC_ACTIVITY_LABELS.stall, '摆摊')
  assert.equal(NPC_ACTIVITY_LABELS.mountain, '上山')
  assert.equal(NPC_ACTIVITY_LABELS.meal, '用膳')
  assert.equal(NPC_ACTIVITY_LABELS.closeStall, '收摊')
  assert.equal(NPC_ACTIVITY_LABELS.rest, '休息')
  assert.equal(npcActivityLabel('stall'), '摆摊')
  assert.equal(npcActivityLabel('nap'), 'nap')
  assert.equal(NPC_SCHEDULE_VERSION, 1)
  assert.equal(NPC_SCHEDULE_FALLBACK_ACTIVITY, 'rest')
  assert.ok(NPC_SCHEDULE_PRIORITY_TIERS.weather > NPC_SCHEDULE_PRIORITY_TIERS.routine)
  assert.ok(NPC_SCHEDULE_PRIORITY_TIERS.special > NPC_SCHEDULE_PRIORITY_TIERS.weather)
})

test('weekdays: day 0 is Monday, labels/parser accept names and numbers, negatives wrap', () => {
  assert.deepEqual([...WEEKDAYS], ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])
  assert.equal(WEEKDAY_LABELS.mon, '周一')
  assert.equal(WEEKDAY_LABELS.sat, '周六')
  assert.equal(WEEKDAY_LABELS.sun, '周日')
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].map(weekdayOfDay), [0, 1, 2, 3, 4, 5, 6, 0, 1])
  assert.equal(weekdayOfDay(-1), 6)
  assert.equal(weekdayOfDay(-7), 0)
  assert.equal(weekdayOfDay(13), 6)
  assert.equal(weekdayOfDay(10.9), 3)
  assert.equal(weekdayNameOfDay(0), 'mon')
  assert.equal(weekdayNameOfDay(5), 'sat')
  assert.equal(weekdayNameOfDay(6), 'sun')
  assert.equal(parseWeekday('mon'), 0)
  assert.equal(parseWeekday('sun'), 6)
  assert.equal(parseWeekday(0), 0)
  assert.equal(parseWeekday(6), 6)
  for (const bad of [7, -1, 1.5, 'MON', 'Monday', '周1', null, true, undefined]) {
    assert.equal(parseWeekday(bad), null)
  }
})

test('context: normalization fills defaults, wraps overflow and floors minutes', () => {
  assert.deepEqual(normalizeNpcScheduleContext({ day: 1, minuteOfDay: 90 }), {
    day: 1,
    minuteOfDay: 90,
    season: 'spring',
    weather: 'clear',
  })
  assert.equal(normalizeNpcScheduleContext({ day: 30, minuteOfDay: 90 }).season, 'summer')
  assert.deepEqual(normalizeNpcScheduleContext({ day: 0, minuteOfDay: 1440 }), {
    day: 1,
    minuteOfDay: 0,
    season: 'spring',
    weather: 'clear',
  })
  // timeWeather's normalizeClock clamps negative totals to day 0 00:00.
  assert.deepEqual(
    { day: normalizeNpcScheduleContext({ day: 1, minuteOfDay: -1 }).day, minute: normalizeNpcScheduleContext({ day: 1, minuteOfDay: -1 }).minuteOfDay },
    { day: 0, minute: 1439 },
  )
  assert.equal(normalizeNpcScheduleContext({ day: 0, minuteOfDay: -1 }).minuteOfDay, 0)
  assert.equal(normalizeNpcScheduleContext({ day: 3, minuteOfDay: 599.99 }).minuteOfDay, 599)
  assert.equal(normalizeNpcScheduleContext({ day: 1, minuteOfDay: 0, season: 'winter' }).season, 'winter')
  assert.equal(normalizeNpcScheduleContext({ day: 30, minuteOfDay: 0, season: 'bogus' }).season, 'summer')
  assert.equal(normalizeNpcScheduleContext({ day: 1, minuteOfDay: 0, weather: 'rain' }).weather, 'rain')
  assert.equal(normalizeNpcScheduleContext({ day: 1, minuteOfDay: 0, weather: 'hail' }).weather, 'clear')
  assert.equal(normalizeNpcScheduleContext({ day: 7, minuteOfDay: 0, daysPerSeason: 7 }).season, 'summer')
  assert.equal(normalizeNpcScheduleContext({ day: 7, minuteOfDay: 0, daysPerSeason: 0 }).season, 'spring')
})

test('context: invalid input throws RangeError / TypeError', () => {
  assert.throws(() => normalizeNpcScheduleContext({ day: NaN, minuteOfDay: 0 }), RangeError)
  assert.throws(() => normalizeNpcScheduleContext({ day: 0, minuteOfDay: Infinity }), RangeError)
  assert.throws(() => normalizeNpcScheduleContext({ day: '0', minuteOfDay: 0 }), RangeError)
  assert.throws(() => normalizeNpcScheduleContext({ day: 0 }), RangeError)
  assert.throws(() => normalizeNpcScheduleContext(null), TypeError)
  assert.throws(() => normalizeNpcScheduleContext([]), TypeError)
})

test('context: TimeWeather bridge uses view.clock.day, view.timeContext and view.weather', () => {
  const tw = createTimeWeather({ day: 30, hour: 13, minute: 45, weather: 'rain' })
  const view = getTimeWeatherView(tw)
  assert.equal(view.timeContext.season, 'summer')
  assert.deepEqual(scheduleContextFromTimeWeather(view), {
    day: 30,
    minuteOfDay: 13 * 60 + 45,
    season: 'summer',
    weather: 'rain',
  })
  assert.equal(npcScheduleContextAbsMinute(scheduleContextFromTimeWeather(view)), 30 * 1440 + 825)
  assert.throws(() => scheduleContextFromTimeWeather(null), TypeError)
  assert.throws(() => scheduleContextFromTimeWeather({}), TypeError)
})

// ---------------------------------------------------------------------------
// 2. Time windows
// ---------------------------------------------------------------------------

test('time window: from is inclusive, to is exclusive, outside falls back', () => {
  const def = winDef([{ id: 'day', activity: 'stall', from: '05:30', to: '11:30' }])
  const act = (hour, minute = 0) => evaluateNpcSchedule(def, c(2, hour, minute)).activity
  assert.equal(act(5, 29), 'rest')
  assert.equal(act(5, 30), 'stall')
  assert.equal(act(6, 0), 'stall')
  assert.equal(act(11, 29), 'stall')
  assert.equal(act(11, 30), 'rest')
  assert.equal(act(0, 0), 'rest')
  assert.equal(act(23, 59), 'rest')

  const hour = winDef([{ id: 'h', activity: 'meal', from: '09:00', to: '10:00' }])
  assert.equal(evaluateNpcSchedule(hour, c(0, 8, 59)).activity, 'rest')
  assert.equal(evaluateNpcSchedule(hour, c(0, 9, 0)).activity, 'meal')
  assert.equal(evaluateNpcSchedule(hour, c(0, 9, 59)).activity, 'meal')
  assert.equal(evaluateNpcSchedule(hour, c(0, 10, 0)).activity, 'rest')

  // A single-digit hour is parsed the same way timeWeather parses it.
  const loose = winDef([{ id: 'loose', activity: 'stall', from: '5:30', to: '11:30' }])
  assert.equal(isNpcScheduleRuleActive(loose.rules[0], c(2, 5, 30)), true)
})

test('time window: overnight wraps midnight and anchors to its start day', () => {
  const def = winDef([{ id: 'mon-night', activity: 'rest', from: '21:00', to: '05:30', weekdays: ['mon'] }], 'meal')
  // day 0 = Monday
  const monLate = evaluateNpcSchedule(def, c(0, 22))
  assert.equal(monLate.ruleId, 'mon-night')
  assert.equal(monLate.anchorDay, 0)
  const tueEarly = evaluateNpcSchedule(def, c(1, 2))
  assert.equal(tueEarly.ruleId, 'mon-night')
  assert.equal(tueEarly.anchorDay, 0) // Monday night -> Tuesday 02:00
  assert.equal(tueEarly.windowStartAbsMinute, 0 * 1440 + 21 * 60)
  assert.equal(evaluateNpcSchedule(def, c(1, 5, 29)).ruleId, 'mon-night')
  assert.equal(evaluateNpcSchedule(def, c(1, 5, 30)).ruleId, null)
  assert.equal(evaluateNpcSchedule(def, c(1, 22)).ruleId, null) // Tuesday 22:00 is not Monday night
  assert.equal(evaluateNpcSchedule(def, c(0, 2)).ruleId, null) // Monday 02:00 anchors Sunday
  assert.equal(isNpcScheduleRuleActive(def.rules[0], c(0, 2)), false)
  assert.equal(isNpcScheduleRuleActive(def.rules[0], c(1, 2)), true)

  const evening = evaluateNpcSchedule(def, c(0, 21))
  assert.equal(evening.ruleId, 'mon-night')
  assert.equal(evening.windowStartAbsMinute, 0 * 1440 + 21 * 60)
  assert.equal(evening.anchorDay, 0)
})

test('time window: all-day rules when from/to are omitted or equal', () => {
  const omitted = winDef([{ id: 'all', activity: 'stall' }])
  for (const hour of [0, 7, 12, 23]) {
    assert.equal(evaluateNpcSchedule(omitted, c(2, hour, 59)).ruleId, 'all')
  }
  const equal = winDef([{ id: 'all', activity: 'stall', from: '08:00', to: '08:00' }])
  for (const [hour, minute] of [[0, 0], [7, 59], [8, 0], [12, 0], [23, 59]]) {
    assert.equal(evaluateNpcSchedule(equal, c(2, hour, minute)).ruleId, 'all')
  }
  const r = evaluateNpcSchedule(equal, c(2, 12))
  assert.equal(r.windowStartAbsMinute, 2 * 1440)
  assert.equal(r.anchorDay, 2)
})

// ---------------------------------------------------------------------------
// 3. Calendar / season / weather gates
// ---------------------------------------------------------------------------

test('conditions: weekdays accept names or numbers and an empty list is no restriction', () => {
  const weekend = winDef([{ id: 'wk', activity: 'stall', from: '08:00', to: '10:00', weekdays: ['sat', 'sun'] }])
  assert.equal(evaluateNpcSchedule(weekend, c(4, 9)).ruleId, null) // Friday
  assert.equal(evaluateNpcSchedule(weekend, c(5, 9)).ruleId, 'wk') // Saturday
  assert.equal(evaluateNpcSchedule(weekend, c(6, 9)).ruleId, 'wk') // Sunday
  assert.equal(evaluateNpcSchedule(weekend, c(7, 9)).ruleId, null) // Monday

  const numeric = winDef([{ id: 'wk', activity: 'stall', from: '08:00', to: '10:00', weekdays: [0, 2] }])
  assert.equal(evaluateNpcSchedule(numeric, c(0, 9)).ruleId, 'wk') // Monday
  assert.equal(evaluateNpcSchedule(numeric, c(2, 9)).ruleId, 'wk') // Wednesday
  assert.equal(evaluateNpcSchedule(numeric, c(1, 9)).ruleId, null) // Tuesday
  assert.equal(evaluateNpcSchedule(numeric, c(7, 9)).ruleId, 'wk') // next Monday
  assert.equal(evaluateNpcSchedule(numeric, c(9, 9)).ruleId, 'wk') // next Wednesday

  const empty = winDef([{ id: 'wk', activity: 'stall', from: '08:00', to: '10:00', weekdays: [] }])
  for (let day = 0; day < 7; day += 1) assert.equal(evaluateNpcSchedule(empty, c(day, 9)).ruleId, 'wk')
})

test('conditions: absolute days gate the anchor day (overnight windows included)', () => {
  const fair = winDef([{ id: 'fair', activity: 'stall', from: '08:00', to: '10:00', days: [5, 15, 25] }])
  assert.equal(evaluateNpcSchedule(fair, c(5, 8)).ruleId, 'fair')
  assert.equal(evaluateNpcSchedule(fair, c(6, 8)).ruleId, null)
  assert.equal(evaluateNpcSchedule(fair, c(15, 8)).ruleId, 'fair')
  assert.equal(evaluateNpcSchedule(fair, c(25, 8)).ruleId, 'fair')
  assert.equal(evaluateNpcSchedule(fair, c(24, 8)).ruleId, null)

  const overnight = winDef([{ id: 'night', activity: 'rest', from: '22:00', to: '02:00', days: [1] }], 'meal')
  assert.equal(evaluateNpcSchedule(overnight, c(1, 23)).ruleId, 'night')
  const afterMidnight = evaluateNpcSchedule(overnight, c(2, 1))
  assert.equal(afterMidnight.ruleId, 'night')
  assert.equal(afterMidnight.anchorDay, 1)
  assert.equal(evaluateNpcSchedule(overnight, c(1, 1)).ruleId, null) // anchors day 0
  assert.equal(evaluateNpcSchedule(overnight, c(2, 23)).ruleId, null)
})

test('conditions: seasons gate; missing season is derived from the day', () => {
  const winterOnly = winDef([{ id: 'winter', activity: 'rest', from: '08:00', to: '10:00', seasons: ['winter'] }], 'stall')
  assert.equal(evaluateNpcSchedule(winterOnly, c(90, 8)).ruleId, 'winter') // day 90 -> winter by default
  assert.equal(evaluateNpcSchedule(winterOnly, c(90, 8, 0, { season: 'summer' })).ruleId, null)
  assert.equal(evaluateNpcSchedule(winterOnly, c(0, 8)).ruleId, null)
  assert.equal(evaluateNpcSchedule(winterOnly, c(30, 8, 0, { season: 'winter' })).ruleId, 'winter')
  // No season provided -> timeWeather's seasonForDay(day) is used.
  assert.equal(evaluateNpcSchedule(winterOnly, { day: 90, minuteOfDay: 480 }).ruleId, 'winter')
  assert.equal(evaluateNpcSchedule(winterOnly, { day: 0, minuteOfDay: 480 }).ruleId, null)
  const anySeason = winDef([{ id: 'any', activity: 'stall', from: '08:00', to: '10:00', seasons: [] }])
  assert.equal(evaluateNpcSchedule(anySeason, c(0, 8)).ruleId, 'any')
})

test('conditions: weather allowlist and blockedWeather', () => {
  const wet = winDef([{ id: 'wet', activity: 'rest', from: '08:00', to: '10:00', weather: ['rain', 'snow'] }], 'stall')
  assert.equal(evaluateNpcSchedule(wet, c(2, 9, 0, { weather: 'rain' })).ruleId, 'wet')
  assert.equal(evaluateNpcSchedule(wet, c(2, 9, 0, { weather: 'snow' })).ruleId, 'wet')
  for (const weather of ['clear', 'cloud', 'fog', 'afterrain']) {
    assert.equal(evaluateNpcSchedule(wet, c(2, 9, 0, { weather })).ruleId, null)
  }

  const dry = winDef([{ id: 'dry', activity: 'stall', from: '08:00', to: '10:00', blockedWeather: ['rain', 'snow'] }], 'rest')
  for (const weather of ['clear', 'cloud', 'fog', 'afterrain']) {
    assert.equal(evaluateNpcSchedule(dry, c(2, 9, 0, { weather })).ruleId, 'dry')
  }
  assert.equal(evaluateNpcSchedule(dry, c(2, 9, 0, { weather: 'rain' })).ruleId, null)
  assert.equal(evaluateNpcSchedule(dry, c(2, 9, 0, { weather: 'snow' })).ruleId, null)

  const both = winDef(
    [{ id: 'rain-only', activity: 'rest', from: '08:00', to: '10:00', weather: ['rain', 'snow', 'fog'], blockedWeather: ['fog'] }],
    'stall',
  )
  assert.equal(evaluateNpcSchedule(both, c(2, 9, 0, { weather: 'rain' })).ruleId, 'rain-only')
  assert.equal(evaluateNpcSchedule(both, c(2, 9, 0, { weather: 'snow' })).ruleId, 'rain-only')
  assert.equal(evaluateNpcSchedule(both, c(2, 9, 0, { weather: 'fog' })).ruleId, null)
  assert.equal(evaluateNpcSchedule(both, c(2, 9, 0, { weather: 'clear' })).ruleId, null)

  // A missing weather field means clear, so a rain-only rule is inactive by default.
  assert.equal(evaluateNpcSchedule(wet, { day: 2, minuteOfDay: 540, season: 'spring' }).ruleId, null)
  assert.equal(evaluateNpcSchedule(dry, { day: 2, minuteOfDay: 540, season: 'spring' }).ruleId, 'dry')
})

test('conditions: all present gates are ANDed together', () => {
  const andDef = winDef(
    [
      {
        id: 'and',
        activity: 'mountain',
        from: '06:00',
        to: '18:00',
        weekdays: ['sat', 'sun'],
        seasons: ['summer'],
        weather: ['clear'],
      },
    ],
    'rest',
  )
  const day = 40 // summer, Saturday (day 0 = Monday)
  assert.equal(seasonForDay(day), 'summer')
  assert.equal(weekdayOfDay(day), 5)
  assert.equal(evaluateNpcSchedule(andDef, c(day, 8)).ruleId, 'and')
  assert.equal(evaluateNpcSchedule(andDef, c(day, 8, 0, { weather: 'rain' })).ruleId, null)
  assert.equal(evaluateNpcSchedule(andDef, c(day, 5, 59)).ruleId, null)
  assert.equal(evaluateNpcSchedule(andDef, c(day, 18)).ruleId, null)
  assert.equal(evaluateNpcSchedule(andDef, c(39, 8)).ruleId, null) // summer Friday
  assert.equal(evaluateNpcSchedule(andDef, c(day + 2, 8)).ruleId, null) // summer Monday -> weekday fails
  assert.equal(evaluateNpcSchedule(andDef, c(day, 8, 0, { season: 'spring' })).ruleId, null)
})

test('conditions: empty allowlists impose no restriction', () => {
  const open = winDef([
    {
      id: 'open',
      activity: 'stall',
      from: '08:00',
      to: '10:00',
      weekdays: [],
      days: [],
      seasons: [],
      weather: [],
      blockedWeather: [],
    },
  ])
  for (const day of [0, 5, 90]) {
    for (const weather of VENDOR_WEATHER) {
      assert.equal(evaluateNpcSchedule(open, c(day, 9, 0, { weather })).ruleId, 'open')
    }
  }
})

// ---------------------------------------------------------------------------
// 4. Priority, fallback, resolution
// ---------------------------------------------------------------------------

test('priority: higher wins, equal takes the earlier rule, default is 0', () => {
  const pr = winDef([
    { id: 'base', activity: 'stall', from: '08:00', to: '12:00', priority: 10 },
    { id: 'mountain', activity: 'mountain', from: '09:00', to: '10:00', priority: 20 },
  ])
  assert.equal(evaluateNpcSchedule(pr, c(2, 8, 30)).ruleId, 'base')
  assert.equal(evaluateNpcSchedule(pr, c(2, 9, 30)).ruleId, 'mountain')
  assert.equal(evaluateNpcSchedule(pr, c(2, 9, 30)).priority, 20)
  assert.equal(evaluateNpcSchedule(pr, c(2, 10, 0)).ruleId, 'base')
  assert.equal(evaluateNpcSchedule(pr, c(2, 12)).ruleId, null)

  const tie = winDef([
    { id: 'first', activity: 'stall', from: '08:00', to: '10:00', priority: 5 },
    { id: 'second', activity: 'meal', from: '08:00', to: '10:00', priority: 5 },
  ])
  const t = evaluateNpcSchedule(tie, c(2, 9))
  assert.equal(t.ruleId, 'first')
  assert.equal(t.matchCount, 2)
  const reversed = winDef([tie.rules[1], tie.rules[0]])
  assert.equal(evaluateNpcSchedule(reversed, c(2, 9)).ruleId, 'second')

  const defaultZero = winDef([
    { id: 'early', activity: 'stall', from: '08:00', to: '10:00' },
    { id: 'zero', activity: 'meal', from: '08:00', to: '10:00', priority: 0 },
  ])
  assert.equal(evaluateNpcSchedule(defaultZero, c(2, 9)).ruleId, 'early')

  const negativeLoses = winDef([
    { id: 'negative', activity: 'stall', from: '08:00', to: '10:00', priority: -5 },
    { id: 'default', activity: 'meal', from: '08:00', to: '10:00' },
  ])
  assert.equal(evaluateNpcSchedule(negativeLoses, c(2, 9)).ruleId, 'default')
})

test('resolution: fallback (custom or default rest) reports fallback: true and matchCount 0', () => {
  const custom = { npcId: 'npc_fb', fallback: 'meal', rules: [{ id: 'work', activity: 'stall', from: '09:00', to: '10:00' }] }
  const r = evaluateNpcSchedule(custom, c(2, 8))
  assert.equal(r.npcId, 'npc_fb')
  assert.equal(r.activity, 'meal')
  assert.equal(r.activityLabel, '用膳')
  assert.equal(r.ruleId, null)
  assert.equal(r.priority, 0)
  assert.equal(r.fallback, true)
  assert.equal(r.matchCount, 0)
  assert.equal(r.anchorDay, 2)
  assert.equal(r.windowStartAbsMinute, 2 * 1440)
  assert.deepEqual(r.context, { day: 2, minuteOfDay: 480, season: 'spring', weather: 'clear' })

  const noFallback = { npcId: 'npc_fb2', rules: [] }
  const r2 = evaluateNpcSchedule(noFallback, c(2, 8))
  assert.equal(r2.activity, 'rest')
  assert.equal(r2.fallback, true)
  assert.equal(r2.ruleId, null)

  // A matching rule wins over the fallback.
  assert.equal(evaluateNpcSchedule(custom, c(2, 9, 30)).ruleId, 'work')
  assert.equal(evaluateNpcSchedule(custom, c(2, 9, 30)).fallback, false)
})

test('resolution: windowStartAbsMinute / anchorDay for day, overnight and all-day rules', () => {
  const dayRule = winDef([{ id: 'day', activity: 'stall', from: '05:30', to: '11:30' }])
  const d = evaluateNpcSchedule(dayRule, c(2, 8))
  assert.equal(d.windowStartAbsMinute, 2 * 1440 + 5 * 60 + 30)
  assert.equal(d.anchorDay, 2)
  assert.equal(d.matchCount, 1)
  assert.equal(d.activityLabel, '摆摊')

  const nightRule = winDef([{ id: 'night', activity: 'rest', from: '21:00', to: '05:30' }], 'meal')
  const beforeDawn = evaluateNpcSchedule(nightRule, c(2, 2))
  assert.equal(beforeDawn.windowStartAbsMinute, 1 * 1440 + 21 * 60)
  assert.equal(beforeDawn.anchorDay, 1)
  assert.equal(beforeDawn.ruleId, 'night')
  const lateEvening = evaluateNpcSchedule(nightRule, c(2, 22))
  assert.equal(lateEvening.windowStartAbsMinute, 2 * 1440 + 21 * 60)
  assert.equal(lateEvening.anchorDay, 2)

  const allDay = winDef([{ id: 'all', activity: 'stall' }])
  const a = evaluateNpcSchedule(allDay, c(2, 10))
  assert.equal(a.windowStartAbsMinute, 2 * 1440)
  assert.equal(a.anchorDay, 2)
})

test('resolution: pure, deterministic and returns a detached normalized context', () => {
  const input = c(2, 8, 0, { weather: 'clear' })
  const before = snapshot(input)
  const r1 = evaluateNpcSchedule(VENDOR, input)
  const r2 = evaluateNpcSchedule(VENDOR, input)
  assert.deepEqual(r1, r2)
  assert.deepEqual(input, before)
  assert.notEqual(r1.context, input)
  r1.context.day = 999
  assert.equal(input.day, 2)
  assert.equal(evaluateNpcSchedule(VENDOR, input).context.day, 2)
  // Unnormalized input: fractional minute / overflow is handled like the tick path.
  const odd = evaluateNpcSchedule(VENDOR, { day: 2, minuteOfDay: 8 * 60 + 0.9, season: 'spring', weather: 'clear' })
  assert.equal(odd.activity, 'stall')
  assert.equal(odd.context.minuteOfDay, 480)
})

// ---------------------------------------------------------------------------
// 5. Reference Taishan street-vendor schedule
// ---------------------------------------------------------------------------

test('vendor: weekday routine timeline with rule ids and exact boundaries', () => {
  const at = (hour, minute = 0) => evaluateNpcSchedule(VENDOR, c(2, hour, minute))
  assert.deepEqual(
    [[3, 0, 'rest', 'rest-night'], [5, 29, 'rest', 'rest-night'], [5, 30, 'stall', 'stall-morning'],
     [11, 29, 'stall', 'stall-morning'], [11, 30, 'meal', 'meal-lunch'], [12, 29, 'meal', 'meal-lunch'],
     [12, 30, 'stall', 'stall-afternoon'], [17, 29, 'stall', 'stall-afternoon'], [17, 30, 'closeStall', 'close-stall'],
     [18, 29, 'closeStall', 'close-stall'], [18, 30, 'meal', 'meal-dinner'], [19, 29, 'meal', 'meal-dinner'],
     [19, 30, 'rest', 'rest-evening'], [20, 59, 'rest', 'rest-evening'], [21, 0, 'rest', 'rest-night'],
     [23, 0, 'rest', 'rest-night']].map(([hour, minute, activity, ruleId]) => {
       const r = at(hour, minute)
       return [hour, minute, r.activity, r.ruleId, r.fallback]
     }),
    [[3, 0, 'rest', 'rest-night', false], [5, 29, 'rest', 'rest-night', false], [5, 30, 'stall', 'stall-morning', false],
     [11, 29, 'stall', 'stall-morning', false], [11, 30, 'meal', 'meal-lunch', false], [12, 29, 'meal', 'meal-lunch', false],
     [12, 30, 'stall', 'stall-afternoon', false], [17, 29, 'stall', 'stall-afternoon', false], [17, 30, 'closeStall', 'close-stall', false],
     [18, 29, 'closeStall', 'close-stall', false], [18, 30, 'meal', 'meal-dinner', false], [19, 29, 'meal', 'meal-dinner', false],
     [19, 30, 'rest', 'rest-evening', false], [20, 59, 'rest', 'rest-evening', false], [21, 0, 'rest', 'rest-night', false],
     [23, 0, 'rest', 'rest-night', false]],
  )
  assert.equal(at(12, 0).activityLabel, '用膳')
})

test('vendor: weekend morning goes up the mountain (spring/summer/autumn)', () => {
  // day 6 = Sunday; day 5 = Saturday (but day 5 is also an example fair day after 11:30).
  assert.equal(evaluateNpcSchedule(VENDOR, c(6, 8)).ruleId, 'mountain-weekend')
  assert.equal(evaluateNpcSchedule(VENDOR, c(6, 8)).activity, 'mountain')
  assert.equal(evaluateNpcSchedule(VENDOR, c(6, 6, 59)).ruleId, 'stall-morning')
  assert.equal(evaluateNpcSchedule(VENDOR, c(6, 11, 29)).ruleId, 'mountain-weekend')
  assert.equal(evaluateNpcSchedule(VENDOR, c(6, 11, 30)).ruleId, 'meal-lunch')
  assert.equal(evaluateNpcSchedule(VENDOR, c(6, 12, 30)).ruleId, 'stall-afternoon')
  assert.equal(evaluateNpcSchedule(VENDOR, c(5, 8)).ruleId, 'mountain-weekend')
  assert.equal(evaluateNpcSchedule(VENDOR, c(1, 8)).ruleId, 'stall-morning') // Monday

  // Summer day 40 = Saturday, autumn day 61 = Saturday.
  assert.equal(seasonForDay(40), 'summer')
  assert.equal(weekdayOfDay(40), 5)
  assert.equal(evaluateNpcSchedule(VENDOR, c(40, 8)).ruleId, 'mountain-weekend')
  assert.equal(seasonForDay(61), 'autumn')
  assert.equal(weekdayOfDay(61), 5)
  assert.equal(evaluateNpcSchedule(VENDOR, c(61, 8)).ruleId, 'mountain-weekend')

  // A weekday morning is never mountain.
  assert.equal(evaluateNpcSchedule(VENDOR, c(3, 8)).ruleId, 'stall-morning')
})

test('vendor: winter opens late and winter weekend mountain needs clear/cloud', () => {
  // day 90 = winter day 0 = Sunday
  assert.equal(seasonForDay(90), 'winter')
  assert.equal(weekdayOfDay(90), 6)
  assert.equal(evaluateNpcSchedule(VENDOR, c(90, 5, 30)).ruleId, 'winter-late-open')
  assert.equal(evaluateNpcSchedule(VENDOR, c(90, 6, 30)).ruleId, 'winter-late-open')
  assert.equal(evaluateNpcSchedule(VENDOR, c(90, 6, 30)).activity, 'rest')
  assert.equal(evaluateNpcSchedule(VENDOR, c(90, 7, 0)).ruleId, 'stall-morning')
  assert.equal(evaluateNpcSchedule(VENDOR, c(90, 8)).ruleId, 'mountain-winter-weekend')
  assert.equal(evaluateNpcSchedule(VENDOR, c(90, 8, 0, { weather: 'cloud' })).ruleId, 'mountain-winter-weekend')
  assert.equal(evaluateNpcSchedule(VENDOR, c(90, 8, 0, { weather: 'rain' })).ruleId, 'weather-rest')
  assert.equal(evaluateNpcSchedule(VENDOR, c(90, 8, 0, { weather: 'fog' })).ruleId, 'weather-rest')
  assert.equal(evaluateNpcSchedule(VENDOR, c(90, 8, 0, { weather: 'afterrain' })).ruleId, 'stall-morning')

  // Winter weekday: late opening, no mountain; summer weekday has no late opening.
  assert.equal(weekdayOfDay(93), 2) // Wednesday
  assert.equal(evaluateNpcSchedule(VENDOR, c(93, 6, 30)).ruleId, 'winter-late-open')
  assert.equal(evaluateNpcSchedule(VENDOR, c(93, 7, 0)).ruleId, 'stall-morning')
  assert.equal(evaluateNpcSchedule(VENDOR, c(30, 6, 30)).ruleId, 'stall-morning') // summer Wednesday (day 30, weekday 2)
})

test('vendor: rain/snow/fog close the stall then rest; other weather keeps the routine', () => {
  for (const weather of ['rain', 'snow', 'fog']) {
    assert.equal(evaluateNpcSchedule(VENDOR, c(2, 7, 0, { weather })).ruleId, 'weather-close')
    assert.equal(evaluateNpcSchedule(VENDOR, c(2, 7, 0, { weather })).activity, 'closeStall')
    assert.equal(evaluateNpcSchedule(VENDOR, c(2, 8, 0, { weather })).ruleId, 'weather-rest')
    assert.equal(evaluateNpcSchedule(VENDOR, c(2, 10, 0, { weather })).ruleId, 'weather-rest')
    assert.equal(evaluateNpcSchedule(VENDOR, c(2, 20, 59, { weather })).ruleId, 'weather-rest')
    assert.equal(evaluateNpcSchedule(VENDOR, c(2, 21, 0, { weather })).ruleId, 'rest-night')
    assert.equal(evaluateNpcSchedule(VENDOR, c(6, 8, 0, { weather })).ruleId, 'weather-rest') // beats weekend mountain
  }
  for (const weather of ['clear', 'cloud', 'afterrain']) {
    assert.equal(evaluateNpcSchedule(VENDOR, c(2, 7, 0, { weather })).ruleId, 'stall-morning')
    assert.equal(evaluateNpcSchedule(VENDOR, c(2, 8, 0, { weather })).ruleId, 'stall-morning')
  }
  // Before 05:30 and after 21:00 the overnight rest still wins even in rain.
  assert.equal(evaluateNpcSchedule(VENDOR, c(2, 5, 0, { weather: 'rain' })).ruleId, 'rest-night')
  assert.equal(evaluateNpcSchedule(VENDOR, c(2, 22, 0, { weather: 'rain' })).ruleId, 'rest-night')
})

test('vendor: example fair days (days 5, 15, 25) keep the stall open through lunch', () => {
  // day 5 = Saturday, spring
  assert.equal(evaluateNpcSchedule(VENDOR, c(5, 11, 30)).ruleId, 'fair-day-stall')
  assert.equal(evaluateNpcSchedule(VENDOR, c(5, 12, 0)).ruleId, 'fair-day-stall')
  assert.equal(evaluateNpcSchedule(VENDOR, c(5, 12, 59)).ruleId, 'fair-day-stall')
  assert.equal(evaluateNpcSchedule(VENDOR, c(5, 13, 0)).ruleId, 'stall-afternoon')
  assert.equal(evaluateNpcSchedule(VENDOR, c(5, 12, 0)).activity, 'stall')
  // day 6 is not a fair day
  assert.equal(evaluateNpcSchedule(VENDOR, c(6, 11, 30)).ruleId, 'meal-lunch')
  assert.equal(evaluateNpcSchedule(VENDOR, c(6, 12, 0)).ruleId, 'meal-lunch')
  // day 15 = Tuesday, spring; day 25 = Thursday, spring
  assert.equal(evaluateNpcSchedule(VENDOR, c(15, 12, 0)).ruleId, 'fair-day-stall')
  assert.equal(evaluateNpcSchedule(VENDOR, c(25, 12, 0)).ruleId, 'fair-day-stall')
  // day 5 in summer (35) is not in the fair list
  assert.equal(evaluateNpcSchedule(VENDOR, c(35, 12, 0)).ruleId, 'meal-lunch')
})

test('vendor: every sampled minute across all seasons/weekdays/weather is covered (no gaps)', () => {
  const seasonStartDays = [1, 31, 61, 91]
  let checks = 0
  for (const base of seasonStartDays) {
    for (let offset = 0; offset < 7; offset += 1) {
      const day = base + offset
      const season = seasonForDay(day)
      for (let minute = 0; minute < 1440; minute += 15) {
        for (const weather of WEATHER_STATES) {
          const r = evaluateNpcSchedule(VENDOR, { day, minuteOfDay: minute, season, weather })
          assert.notEqual(r.ruleId, null, 'gap at day ' + day + ' minute ' + minute + ' weather ' + weather)
          assert.equal(r.fallback, false)
          assert.ok(r.matchCount >= 1)
          assert.ok(NPC_ACTIVITIES.includes(r.activity))
          checks += 1
        }
      }
    }
  }
  assert.equal(checks, 4 * 7 * 96 * 6)
})

// ---------------------------------------------------------------------------
// 6. Tick, change records, determinism
// ---------------------------------------------------------------------------

test('tick: the first tick initialises every NPC with initial changes', () => {
  const book = [VENDOR, TEA_AUNT]
  const state0 = createNpcScheduleState(book)
  assert.equal(state0.tickCount, 0)
  assert.equal(state0.lastContext, null)
  assert.equal(state0.lastAbsMinute, null)
  assert.deepEqual(state0.npcs, {})
  const before = snapshot(state0)

  const result = tickNpcSchedules(state0, book, c(1, 8))
  assert.deepEqual(snapshot(state0), before) // before state not mutated
  assert.equal(result.changes.length, 2)
  assert.ok(result.changes.every((ch) => ch.initial === true && ch.fromActivity === null && ch.fromRuleId === null))
  assert.equal(result.changes[0].npcId, VENDOR.npcId)
  assert.equal(result.changes[0].toActivity, 'stall')
  assert.equal(result.changes[0].toRuleId, 'stall-morning')
  assert.equal(result.changes[0].atAbsMinute, 1 * 1440 + 480)
  assert.equal(result.changes[0].atDay, 1)
  assert.equal(result.changes[0].atMinuteOfDay, 480)
  assert.equal(result.changes[1].npcId, TEA_AUNT.npcId)
  assert.equal(result.changes[1].toActivity, 'stall')

  assert.equal(result.state.tickCount, 1)
  assert.equal(result.state.lastAbsMinute, 1920)
  assert.deepEqual(result.state.lastContext, { day: 1, minuteOfDay: 480, season: 'spring', weather: 'clear' })
  assert.equal(result.state.npcs[VENDOR.npcId].transitions, 0)
  assert.equal(result.state.npcs[VENDOR.npcId].sinceAbsMinute, 1920)
  assert.equal(result.state.npcs[TEA_AUNT.npcId].activity, 'stall')
  assert.equal(result.view.npcs.length, 2)
  assert.equal(result.view.npcs[0].activityLabel, '摆摊')
  assert.deepEqual(result.view.byActivity.stall, [VENDOR.npcId, TEA_AUNT.npcId])
  assert.deepEqual(result.view.byActivity.meal, [])
})

test('tick: the same context again is quiet and only bumps tickCount', () => {
  const r1 = tickNpcSchedules(createNpcScheduleState(BOOK), BOOK, c(1, 8))
  const r2 = tickNpcSchedules(r1.state, BOOK, c(1, 8))
  assert.deepEqual(r2.changes, [])
  assert.equal(r2.state.tickCount, 2)
  assert.deepEqual({ ...r2.state, tickCount: 1 }, r1.state)
  assert.equal(r2.view.tickCount, 2)
  assert.deepEqual(r2.view.npcs.map((n) => n.activity), r1.view.npcs.map((n) => n.activity))
})

test('tick: transitions update sinceAbsMinute and transitions; quiet ticks preserve them', () => {
  let state = createNpcScheduleState(BOOK)
  let r = tickNpcSchedules(state, BOOK, c(1, 8))
  state = r.state
  assert.equal(state.npcs[VENDOR.npcId].activity, 'stall')

  const at1130 = tickNpcSchedules(state, BOOK, c(1, 11, 30))
  assert.equal(at1130.changes.length, 1)
  const ch = at1130.changes[0]
  assert.equal(ch.npcId, VENDOR.npcId)
  assert.equal(ch.fromActivity, 'stall')
  assert.equal(ch.toActivity, 'meal')
  assert.equal(ch.fromRuleId, 'stall-morning')
  assert.equal(ch.toRuleId, 'meal-lunch')
  assert.equal(ch.initial, false)
  assert.equal(ch.atAbsMinute, 1 * 1440 + 690)
  assert.equal(at1130.state.npcs[VENDOR.npcId].sinceAbsMinute, 1 * 1440 + 690)
  assert.equal(at1130.state.npcs[VENDOR.npcId].transitions, 1)

  const at1200 = tickNpcSchedules(at1130.state, BOOK, c(1, 12))
  assert.deepEqual(at1200.changes, [])
  assert.equal(at1200.state.npcs[VENDOR.npcId].sinceAbsMinute, 1 * 1440 + 690)
  assert.equal(at1200.state.npcs[VENDOR.npcId].transitions, 1)

  const at1230 = tickNpcSchedules(at1200.state, BOOK, c(1, 12, 30))
  assert.equal(at1230.changes[0].toActivity, 'stall')
  assert.equal(at1230.changes[0].toRuleId, 'stall-afternoon')
  assert.equal(at1230.state.npcs[VENDOR.npcId].transitions, 2)
  assert.equal(at1230.state.npcs[VENDOR.npcId].sinceAbsMinute, 1 * 1440 + 750)

  // Earlier state snapshots are not mutated by later ticks.
  assert.equal(at1130.state.npcs[VENDOR.npcId].transitions, 1)
  assert.equal(at1130.state.npcs[VENDOR.npcId].activity, 'meal')
})

test('tick: midnight rollover keeps an ongoing overnight rule without a spurious change', () => {
  let res = tickNpcSchedules(createNpcScheduleState(BOOK), BOOK, c(1, 23, 59))
  let state = res.state
  assert.equal(state.npcs[VENDOR.npcId].ruleId, 'rest-night')
  assert.equal(state.npcs[VENDOR.npcId].sinceAbsMinute, 1 * 1440 + 1439)

  const next = tickNpcSchedules(state, BOOK, c(2, 0))
  assert.deepEqual(next.changes, [])
  assert.equal(next.state.npcs[VENDOR.npcId].ruleId, 'rest-night')
  assert.equal(next.state.npcs[VENDOR.npcId].sinceAbsMinute, 1 * 1440 + 1439)
  assert.equal(next.state.npcs[VENDOR.npcId].transitions, 0)

  const morning = tickNpcSchedules(next.state, BOOK, c(2, 5, 30))
  assert.equal(morning.changes.length, 1)
  assert.equal(morning.changes[0].fromActivity, 'rest')
  assert.equal(morning.changes[0].toActivity, 'stall')
  assert.equal(morning.state.npcs[VENDOR.npcId].ruleId, 'stall-morning')
  assert.equal(morning.state.npcs[VENDOR.npcId].transitions, 1)
  assert.equal(morning.state.npcs[VENDOR.npcId].sinceAbsMinute, 2 * 1440 + 330)
})

test('tick: weather change mid-window switches activity and back', () => {
  let r = tickNpcSchedules(createNpcScheduleState(BOOK), BOOK, c(2, 10))
  assert.equal(r.state.npcs[VENDOR.npcId].activity, 'stall')
  assert.equal(r.state.npcs[VENDOR.npcId].ruleId, 'stall-morning')

  const rain = tickNpcSchedules(r.state, BOOK, c(2, 10, 5, { weather: 'rain' }))
  assert.equal(rain.changes.length, 1)
  assert.equal(rain.changes[0].fromActivity, 'stall')
  assert.equal(rain.changes[0].toActivity, 'rest')
  assert.equal(rain.changes[0].toRuleId, 'weather-rest')
  assert.equal(rain.changes[0].initial, false)
  assert.equal(rain.state.npcs[VENDOR.npcId].sinceAbsMinute, 2 * 1440 + 605)
  assert.equal(rain.state.npcs[VENDOR.npcId].transitions, 1)

  const stillRain = tickNpcSchedules(rain.state, BOOK, c(2, 10, 10, { weather: 'rain' }))
  assert.deepEqual(stillRain.changes, [])
  assert.equal(stillRain.state.npcs[VENDOR.npcId].sinceAbsMinute, 2 * 1440 + 605)

  const clear = tickNpcSchedules(stillRain.state, BOOK, c(2, 14, 0, { weather: 'cloud' }))
  assert.equal(clear.changes.length, 1)
  assert.equal(clear.changes[0].toActivity, 'stall')
  assert.equal(clear.state.npcs[VENDOR.npcId].ruleId, 'stall-afternoon')
  assert.equal(clear.state.npcs[VENDOR.npcId].transitions, 2)
  assert.equal(clear.state.npcs[VENDOR.npcId].sinceAbsMinute, 2 * 1440 + 840)
})

test('tick: a rule switch with the same activity is a change and increments transitions', () => {
  const def = {
    npcId: 'npc_a',
    rules: [
      { id: 'base-stall', activity: 'stall', from: '08:00', to: '12:00', priority: 10 },
      { id: 'special-stall', activity: 'stall', from: '09:00', to: '10:00', priority: 20 },
    ],
  }
  const book = [def]
  const r1 = tickNpcSchedules(createNpcScheduleState(book), book, c(1, 8))
  assert.equal(r1.state.npcs.npc_a.ruleId, 'base-stall')
  assert.equal(r1.state.npcs.npc_a.transitions, 0)

  const r2 = tickNpcSchedules(r1.state, book, c(1, 9))
  assert.equal(r2.changes.length, 1)
  assert.equal(r2.changes[0].fromActivity, 'stall')
  assert.equal(r2.changes[0].toActivity, 'stall')
  assert.equal(r2.changes[0].fromRuleId, 'base-stall')
  assert.equal(r2.changes[0].toRuleId, 'special-stall')
  assert.equal(r2.state.npcs.npc_a.transitions, 1)
  assert.equal(r2.state.npcs.npc_a.sinceAbsMinute, 1 * 1440 + 540)

  const r3 = tickNpcSchedules(r2.state, book, c(1, 10))
  assert.equal(r3.changes[0].fromRuleId, 'special-stall')
  assert.equal(r3.changes[0].toRuleId, 'base-stall')
  assert.equal(r3.state.npcs.npc_a.transitions, 2)
})

test('tick: definitions are authoritative — removed NPCs drop, added NPCs initialise, order follows book', () => {
  const a = { npcId: 'a', rules: [{ id: 'a1', activity: 'stall', from: '08:00', to: '12:00' }] }
  const b = { npcId: 'b', rules: [{ id: 'b1', activity: 'meal', from: '08:00', to: '12:00' }] }
  const d = { npcId: 'd', rules: [{ id: 'd1', activity: 'rest' }] }
  const r1 = tickNpcSchedules(createNpcScheduleState([a, b]), [a, b], c(1, 8))
  assert.deepEqual(Object.keys(r1.state.npcs), ['a', 'b'])

  const r2 = tickNpcSchedules(r1.state, [b, d], c(1, 8))
  assert.deepEqual(Object.keys(r2.state.npcs), ['b', 'd'])
  assert.equal(r2.changes.length, 1)
  assert.equal(r2.changes[0].npcId, 'd')
  assert.equal(r2.changes[0].initial, true)
  assert.equal(r2.state.npcs.b.transitions, 0)
  assert.equal(r2.view.npcs.length, 2)
})

test('tick: create with initial context is silent; next same-context tick is quiet', () => {
  const state = createNpcScheduleState(BOOK, c(1, 8))
  assert.equal(state.tickCount, 0)
  assert.equal(state.lastAbsMinute, 1920)
  assert.equal(state.npcs[VENDOR.npcId].activity, 'stall')
  assert.equal(state.npcs[VENDOR.npcId].ruleId, 'stall-morning')
  assert.equal(state.npcs[VENDOR.npcId].sinceAbsMinute, 1920)
  assert.equal(state.npcs[VENDOR.npcId].transitions, 0)

  const r = tickNpcSchedules(state, BOOK, c(1, 8))
  assert.deepEqual(r.changes, [])
  assert.equal(r.state.tickCount, 1)
  assert.deepEqual({ ...r.state, tickCount: 0 }, state)
})

test('tick: invalid context throws RangeError; empty book is a quiet no-op', () => {
  const state = createNpcScheduleState(BOOK)
  assert.throws(() => tickNpcSchedules(state, BOOK, { day: NaN, minuteOfDay: 0 }), RangeError)
  assert.throws(() => tickNpcSchedules(state, BOOK, { day: 0, minuteOfDay: Infinity }), RangeError)
  assert.deepEqual(state.npcs, {})

  const empty = createNpcScheduleState([])
  const r = tickNpcSchedules(empty, [], c(1, 8))
  assert.equal(r.state.tickCount, 1)
  assert.equal(r.state.lastAbsMinute, 1920)
  assert.deepEqual(r.changes, [])
  assert.equal(r.view.npcs.length, 0)
  assert.deepEqual(r.view.byActivity, { stall: [], mountain: [], meal: [], closeStall: [], rest: [] })
})

test('tick: activity is a pure function of context — a full-minute scan equals evaluate at every minute', () => {
  let state = createNpcScheduleState(BOOK)
  let changesSeen = 0
  for (let minute = 0; minute < 1440; minute += 1) {
    const context = { day: 6, minuteOfDay: minute, season: 'spring', weather: 'clear' }
    const expected = evaluateNpcSchedule(VENDOR, context)
    const r = tickNpcSchedules(state, BOOK, context)
    state = r.state
    const npc = state.npcs[VENDOR.npcId]
    assert.equal(npc.activity, expected.activity, 'activity mismatch at minute ' + minute)
    assert.equal(npc.ruleId, expected.ruleId, 'rule mismatch at minute ' + minute)
    changesSeen += r.changes.filter((ch) => !ch.initial).length
    for (const ch of r.changes) assert.equal(ch.initial, minute === 0)
  }
  assert.equal(state.npcs[VENDOR.npcId].transitions, 8) // incl. the 21:00 rest-evening -> rest-night rule switch
  assert.equal(changesSeen, 8)
  assert.equal(state.npcs[VENDOR.npcId].ruleId, 'rest-night')
  assert.equal(state.npcs[VENDOR.npcId].sinceAbsMinute, 6 * 1440 + 21 * 60)
})

test('tick: 1-minute and 30-minute stepping agree over two spring weekend days', () => {
  // Starting at day 5 00:00 (Saturday) and covering 48h. Every transition
  // boundary in the vendor schedule is on the 30-minute grid.
  let fine = createNpcScheduleState(BOOK)
  let coarse = createNpcScheduleState(BOOK)
  const fineByMinute = new Map()
  let fineTransitions = 0
  let coarseTransitions = 0
  const start = 5 * 1440
  for (let minute = 0; minute < 2 * 1440; minute += 1) {
    const context = { day: Math.floor((start + minute) / 1440), minuteOfDay: (start + minute) % 1440, season: 'spring', weather: 'clear' }
    const r = tickNpcSchedules(fine, BOOK, context)
    fine = r.state
    fineTransitions += r.changes.filter((ch) => !ch.initial).length
    if (minute % 30 === 0) fineByMinute.set(minute, fine.npcs[VENDOR.npcId].activity)
  }
  for (let minute = 0; minute < 2 * 1440; minute += 30) {
    const context = { day: Math.floor((start + minute) / 1440), minuteOfDay: (start + minute) % 1440, season: 'spring', weather: 'clear' }
    const r = tickNpcSchedules(coarse, BOOK, context)
    coarse = r.state
    coarseTransitions += r.changes.filter((ch) => !ch.initial).length
    assert.equal(r.state.npcs[VENDOR.npcId].activity, fineByMinute.get(minute), 'coarse/fine mismatch at ' + minute)
  }
  assert.equal(fineTransitions, 16)
  assert.equal(coarseTransitions, 16)
  assert.equal(coarse.npcs[VENDOR.npcId].transitions, fine.npcs[VENDOR.npcId].transitions)
  assert.equal(coarse.npcs[VENDOR.npcId].activity, fine.npcs[VENDOR.npcId].activity)
  assert.equal(coarse.npcs[VENDOR.npcId].ruleId, fine.npcs[VENDOR.npcId].ruleId)
})

test('tick: a direct jump resolves the same activity/rule/transitions as a walk', () => {
  const start = c(1, 8)
  let walked = tickNpcSchedules(createNpcScheduleState(BOOK), BOOK, start)
  for (let minute = 1; minute <= 240; minute += 1) {
    const abs = 1 * 1440 + 480 + minute
    walked = tickNpcSchedules(walked.state, BOOK, { day: 1, minuteOfDay: abs % 1440, season: 'spring', weather: 'clear' })
  }
  const jumped = tickNpcSchedules(tickNpcSchedules(createNpcScheduleState(BOOK), BOOK, start).state, BOOK, c(1, 12))
  assert.equal(walked.state.npcs[VENDOR.npcId].activity, 'meal')
  assert.equal(jumped.state.npcs[VENDOR.npcId].activity, 'meal')
  assert.equal(walked.state.npcs[VENDOR.npcId].ruleId, jumped.state.npcs[VENDOR.npcId].ruleId)
  assert.equal(walked.state.npcs[VENDOR.npcId].transitions, 1)
  assert.equal(jumped.state.npcs[VENDOR.npcId].transitions, 1)
})

test('tick: input state, definition book and context are not mutated', () => {
  const book = [VENDOR, TEA_AUNT]
  const state = tickNpcSchedules(createNpcScheduleState(book), book, c(1, 8)).state
  const context = c(1, 11, 30, { weather: 'rain' })
  const beforeState = snapshot(state)
  const beforeBook = snapshot(book)
  const beforeContext = snapshot(context)
  tickNpcSchedules(state, book, context)
  assert.deepEqual(snapshot(state), beforeState)
  assert.deepEqual(snapshot(book), beforeBook)
  assert.deepEqual(snapshot(context), beforeContext)
})

// ---------------------------------------------------------------------------
// 7. View helpers
// ---------------------------------------------------------------------------

test('view: empty view, names, labels, byActivity, since fields and getNpcActivity', () => {
  const book = [VENDOR, TEA_AUNT]
  const empty = getNpcScheduleView(createNpcScheduleState(book), book)
  assert.equal(empty.npcs.length, 0)
  assert.equal(empty.tickCount, 0)
  assert.equal(empty.lastContext, null)
  assert.equal(empty.lastClockText, null)
  assert.deepEqual(Object.keys(empty.byActivity), ['stall', 'mountain', 'meal', 'closeStall', 'rest'])
  assert.equal(getNpcActivity(createNpcScheduleState(book), VENDOR.npcId), null)

  const r = tickNpcSchedules(createNpcScheduleState(book), book, c(1, 11, 30))
  const view = r.view
  assert.equal(view.tickCount, 1)
  assert.equal(view.lastAbsMinute, 1 * 1440 + 690)
  assert.equal(view.lastClockText, '11:30')
  assert.equal(view.npcs.length, 2)
  assert.equal(view.npcs[0].npcId, VENDOR.npcId)
  assert.equal(view.npcs[0].name, '红门街市摊主')
  assert.equal(view.npcs[0].activity, 'meal')
  assert.equal(view.npcs[0].activityLabel, '用膳')
  assert.equal(view.npcs[0].ruleId, 'meal-lunch')
  assert.equal(view.npcs[0].sinceAbsMinute, 1 * 1440 + 690)
  assert.equal(view.npcs[0].sinceDay, 1)
  assert.equal(view.npcs[0].sinceMinuteOfDay, 690)
  assert.equal(view.npcs[0].sinceClockText, '11:30')
  assert.equal(view.npcs[0].transitions, 0)
  assert.equal(view.npcs[1].npcId, TEA_AUNT.npcId)
  assert.equal(view.npcs[1].name, '茶摊阿婆')
  assert.equal(view.npcs[1].activity, 'stall')
  assert.deepEqual(view.byActivity.meal, [VENDOR.npcId])
  assert.deepEqual(view.byActivity.stall, [TEA_AUNT.npcId])
  assert.deepEqual(view.byActivity.mountain, [])
  assert.equal(getNpcActivity(r.state, VENDOR.npcId), 'meal')
  assert.equal(getNpcActivity(r.state, TEA_AUNT.npcId), 'stall')
  assert.equal(getNpcActivity(r.state, 'nobody'), null)

  // View context is a detached copy.
  view.lastContext.day = 999
  assert.equal(r.state.lastContext.day, 1)
  assert.equal(getNpcScheduleView(r.state).lastContext.day, 1)
})

test('view: without a book rows follow state order with null names; view is pure', () => {
  const state = tickNpcSchedules(createNpcScheduleState([VENDOR, TEA_AUNT]), [VENDOR, TEA_AUNT], c(1, 12)).state
  const before = snapshot(state)
  const view = getNpcScheduleView(state)
  assert.deepEqual(view.npcs.map((n) => n.npcId), [VENDOR.npcId, TEA_AUNT.npcId])
  assert.ok(view.npcs.every((n) => n.name === null))
  assert.equal(view.npcs[0].activity, 'meal')
  assert.equal(view.npcs[1].activity, 'meal')
  assert.deepEqual(snapshot(state), before)
  assert.deepEqual(view, getNpcScheduleView(state))
})

// ---------------------------------------------------------------------------
// 8. Serialization / tolerant restore
// ---------------------------------------------------------------------------

test('save: serialize deep-clones a JSON-safe state', () => {
  const state = tickNpcSchedules(createNpcScheduleState(BOOK), BOOK, c(1, 11, 30)).state
  const saved = serializeNpcScheduleState(state)
  assert.notEqual(saved, state)
  assert.notEqual(saved.npcs, state.npcs)
  assert.notEqual(saved.npcs[VENDOR.npcId], state.npcs[VENDOR.npcId])
  assert.notEqual(saved.lastContext, state.lastContext)
  assert.deepEqual(saved, state)
  assert.deepEqual(JSON.parse(JSON.stringify(saved)), saved)
  saved.npcs[VENDOR.npcId].activity = 'rest'
  saved.lastContext.day = 99
  assert.equal(state.npcs[VENDOR.npcId].activity, 'meal')
  assert.equal(state.lastContext.day, 1)
})

test('save: JSON round-trip restores exactly and continues the same way', () => {
  let state = tickNpcSchedules(createNpcScheduleState(BOOK), BOOK, c(1, 8)).state
  state = tickNpcSchedules(state, BOOK, c(1, 11, 30)).state
  const json = JSON.parse(JSON.stringify(serializeNpcScheduleState(state)))

  assert.deepEqual(deserializeNpcScheduleState(json), state)
  const restored = deserializeNpcScheduleState(json, BOOK)
  assert.deepEqual(restored, state)

  const a = tickNpcSchedules(state, BOOK, c(1, 12, 30))
  const b = tickNpcSchedules(restored, BOOK, c(1, 12, 30))
  assert.deepEqual(b.state, a.state)
  assert.deepEqual(b.changes, a.changes)
  assert.deepEqual(b.view, a.view)
})

test('save: invalid payloads return a fresh state and never throw', () => {
  const fresh = createNpcScheduleState(BOOK)
  for (const bad of [null, undefined, 42, 'npc', [], {}, { version: 2 }, { version: '1' }, { version: 1, npcs: 'nope' }]) {
    assert.deepEqual(deserializeNpcScheduleState(bad, BOOK), fresh)
    assert.doesNotThrow(() => deserializeNpcScheduleState(bad))
  }
})

test('save: tolerant restore sanitises bad NPC records and context', () => {
  const raw = {
    version: 1,
    tickCount: -4,
    lastAbsMinute: 99999,
    lastContext: { day: 1, minuteOfDay: 480, season: 'spring', weather: 'clear' },
    npcs: {
      good: { npcId: 'ignored', activity: 'stall', ruleId: 'r', priority: 12, sinceAbsMinute: 1500.9, transitions: 2, fallback: false, extra: 1 },
      badActivity: { activity: 'sleep' },
      badShape: 42,
      noRule: { activity: 'rest', ruleId: 7, priority: 'x', sinceAbsMinute: -3, transitions: -1 },
    },
  }
  const s = deserializeNpcScheduleState(raw)
  assert.equal(s.tickCount, 0)
  assert.equal(s.lastAbsMinute, 1920) // recomputed from the valid context
  assert.deepEqual(s.lastContext, { day: 1, minuteOfDay: 480, season: 'spring', weather: 'clear' })
  assert.deepEqual(Object.keys(s.npcs), ['good', 'noRule'])
  assert.deepEqual(s.npcs.good, { npcId: 'good', activity: 'stall', ruleId: 'r', priority: 12, fallback: false, sinceAbsMinute: 1500, transitions: 2 })
  assert.deepEqual(s.npcs.noRule, { npcId: 'noRule', activity: 'rest', ruleId: null, priority: 0, fallback: true, sinceAbsMinute: 1920, transitions: 0 })

  const noContext = deserializeNpcScheduleState({
    version: 1,
    tickCount: 3,
    lastAbsMinute: 123,
    lastContext: { day: 1, minuteOfDay: NaN },
    npcs: { x: { activity: 'rest' } },
  })
  assert.equal(noContext.lastContext, null)
  assert.equal(noContext.lastAbsMinute, null)
  assert.equal(noContext.tickCount, 3)
  assert.equal(noContext.npcs.x.sinceAbsMinute, 0)

  const sanitised = deserializeNpcScheduleState({
    version: 1,
    lastContext: { day: 30, minuteOfDay: 0, season: 'bogus', weather: 'hail' },
  })
  assert.deepEqual(sanitised.lastContext, { day: 30, minuteOfDay: 0, season: 'summer', weather: 'clear' })
})

test('save: with book, missing/corrupt NPCs rebuild from lastContext; unknown ids drop', () => {
  const state = tickNpcSchedules(createNpcScheduleState(BOOK), BOOK, c(1, 12)).state
  const raw = JSON.parse(JSON.stringify(serializeNpcScheduleState(state)))
  raw.npcs[VENDOR.npcId].activity = 'dancing'
  raw.npcs.ghost = { activity: 'rest', ruleId: null, priority: 0, fallback: true, sinceAbsMinute: 0, transitions: 0 }
  const s = deserializeNpcScheduleState(raw, BOOK)
  assert.deepEqual(Object.keys(s.npcs), [VENDOR.npcId])
  assert.equal(s.npcs[VENDOR.npcId].activity, 'meal')
  assert.equal(s.npcs[VENDOR.npcId].ruleId, 'meal-lunch')
  assert.equal(s.npcs[VENDOR.npcId].sinceAbsMinute, 1 * 1440 + 720)
  assert.equal(s.npcs[VENDOR.npcId].transitions, 0)

  const raw2 = JSON.parse(JSON.stringify(serializeNpcScheduleState(state)))
  delete raw2.npcs[VENDOR.npcId]
  const s2 = deserializeNpcScheduleState(raw2, BOOK)
  assert.equal(s2.npcs[VENDOR.npcId].activity, 'meal')
  assert.equal(s2.npcs[VENDOR.npcId].sinceAbsMinute, 1 * 1440 + 720)

  const s3 = deserializeNpcScheduleState({ version: 1, tickCount: 0, lastContext: null, npcs: {} }, BOOK)
  assert.deepEqual(s3.npcs, {})
  const next = tickNpcSchedules(s3, BOOK, c(1, 8))
  assert.equal(next.changes[0].initial, true)
  assert.equal(next.state.npcs[VENDOR.npcId].activity, 'stall')
})

test('save: deserialize does not mutate its input', () => {
  const state = tickNpcSchedules(createNpcScheduleState(BOOK), BOOK, c(1, 11, 30)).state
  const raw = JSON.parse(JSON.stringify(serializeNpcScheduleState(state)))
  const before = snapshot(raw)
  deserializeNpcScheduleState(raw, BOOK)
  assert.deepEqual(raw, before)
})

// ---------------------------------------------------------------------------
// 9. Validation
// ---------------------------------------------------------------------------

function validDef() {
  return {
    npcId: 'npc_valid',
    name: '验证用',
    fallback: 'rest',
    rules: [
      {
        id: 'r1',
        activity: 'stall',
        from: '08:00',
        to: '12:00',
        priority: 10,
        weekdays: ['mon', 'tue'],
        days: [0, 1],
        seasons: ['spring'],
        weather: ['clear'],
        blockedWeather: ['rain'],
        note: 'ok',
      },
    ],
  }
}

test('validation: vendor preset and valid definitions pass', () => {
  assert.deepEqual(validateNpcSchedules([VENDOR, TEA_AUNT]), [])
  assert.deepEqual(validateNpcSchedules([validDef()]), [])
  assert.deepEqual(validateNpcSchedules([]), [])
  assert.deepEqual(validateNpcSchedule(VENDOR), [])
  assert.deepEqual(validateNpcSchedule(validDef()), [])
  assert.doesNotThrow(() => assertNpcSchedulesValid([VENDOR]))
  assert.doesNotThrow(() => createNpcScheduleState([validDef()]))
})

test('validation: book-level errors are reported with paths', () => {
  assert.deepEqual(validateNpcSchedules('nope'), ['npcSchedules: expected an array of schedule definitions'])
  assert.ok(validateNpcSchedules([null]).some((m) => m.includes('npcSchedules[0]')))
  const missing = validateNpcSchedules([{}])
  assert.ok(missing.some((m) => m.includes('npcSchedules[0].npcId')))
  assert.ok(missing.some((m) => m.includes('npcSchedules[0].rules')))
  const dup = validateNpcSchedules([validDef(), validDef()])
  assert.ok(dup.some((m) => m.includes('duplicate npcId')))
  const bad = validDef()
  bad.name = 5
  bad.fallback = 'sleep'
  bad.rules = 'nope'
  const badIssues = validateNpcSchedules([bad])
  assert.ok(badIssues.some((m) => m.includes('.name')))
  assert.ok(badIssues.some((m) => m.includes('.fallback')))
  assert.ok(badIssues.some((m) => m.includes('.rules')))
  assert.ok(validateNpcSchedule(42).length > 0)
})

test('validation: rule field errors are reported with paths', () => {
  const issueOf = (rule) => {
    const def = { npcId: 'npc_x', rules: [rule] }
    return validateNpcSchedules([def])
  }
  assert.ok(issueOf(null).some((m) => m.includes('rules[0]')))
  assert.ok(issueOf({ activity: 'stall' }).some((m) => m.includes('.id')))
  assert.ok(issueOf({ id: 'x', activity: 'sleep' }).some((m) => m.includes('.activity')))
  assert.ok(issueOf({ id: 'x', activity: 'stall', from: '08:00' }).some((m) => m.includes('from" and "to"')))
  assert.ok(issueOf({ id: 'x', activity: 'stall', from: '24:00', to: '10:00' }).some((m) => m.includes('.from')))
  assert.ok(issueOf({ id: 'x', activity: 'stall', from: '08:00', to: '10:61' }).some((m) => m.includes('.to')))
  assert.ok(issueOf({ id: 'x', activity: 'stall', from: '08:00', to: '10:00', priority: NaN }).some((m) => m.includes('.priority')))
  assert.ok(issueOf({ id: 'x', activity: 'stall', from: '08:00', to: '10:00', priority: 'high' }).some((m) => m.includes('.priority')))
  assert.ok(issueOf({ id: 'x', activity: 'stall', from: '08:00', to: '10:00', weekdays: 'mon' }).some((m) => m.includes('.weekdays')))
  assert.ok(issueOf({ id: 'x', activity: 'stall', from: '08:00', to: '10:00', weekdays: ['mon', 'funday'] }).some((m) => m.includes('.weekdays[1]')))
  assert.ok(issueOf({ id: 'x', activity: 'stall', from: '08:00', to: '10:00', weekdays: [7] }).some((m) => m.includes('.weekdays[0]')))
  assert.ok(issueOf({ id: 'x', activity: 'stall', from: '08:00', to: '10:00', days: [-1] }).some((m) => m.includes('.days[0]')))
  assert.ok(issueOf({ id: 'x', activity: 'stall', from: '08:00', to: '10:00', days: [1.5] }).some((m) => m.includes('.days[0]')))
  assert.ok(issueOf({ id: 'x', activity: 'stall', from: '08:00', to: '10:00', seasons: ['monsoon'] }).some((m) => m.includes('.seasons[0]')))
  assert.ok(issueOf({ id: 'x', activity: 'stall', from: '08:00', to: '10:00', weather: ['sunny'] }).some((m) => m.includes('.weather[0]')))
  assert.ok(issueOf({ id: 'x', activity: 'stall', from: '08:00', to: '10:00', blockedWeather: ['sunny'] }).some((m) => m.includes('.blockedWeather[0]')))
  assert.ok(issueOf({ id: 'x', activity: 'stall', from: '08:00', to: '10:00', note: 5 }).some((m) => m.includes('.note')))
  const dupRules = { npcId: 'npc_x', rules: [{ id: 'a', activity: 'rest' }, { id: 'a', activity: 'meal' }] }
  assert.ok(validateNpcSchedules([dupRules]).some((m) => m.includes('duplicate rule id')))
})

test('validation: empty lists, omitted optionals, from===to and extra keys are valid', () => {
  const slim = {
    npcId: 'npc_slim',
    rules: [
      { id: 'a', activity: 'rest' },
      { id: 'b', activity: 'stall', from: '08:00', to: '08:00' },
      { id: 'c', activity: 'meal', from: '8:00', to: '9:00', weekdays: [], days: [], seasons: [], weather: [], blockedWeather: [] },
    ],
  }
  assert.deepEqual(validateNpcSchedules([slim]), [])
  assert.deepEqual(validateNpcSchedules([{ ...validDef(), extra: true, rules: [{ ...validDef().rules[0], extra: true }] }]), [])
})

test('validation: assertNpcSchedulesValid / create / tick reject invalid books with readable errors', () => {
  const bad = { npcId: 'npc_bad', rules: [{ id: 'r', activity: 'sleep' }] }
  assert.throws(() => assertNpcSchedulesValid([bad]), (err) => /npcSchedules\[0\]\.rules\[0\]\.activity/.test(err.message))
  assert.throws(() => createNpcScheduleState([bad]), /Invalid NPC schedule definitions/)
  const state = createNpcScheduleState(BOOK)
  assert.throws(() => tickNpcSchedules(state, [bad], c(1, 8)), /Invalid NPC schedule definitions/)
  assert.throws(() => assertNpcSchedulesValid('nope'), /npcSchedules: expected an array/)
})

// ---------------------------------------------------------------------------
// 10. TimeWeather integration
// ---------------------------------------------------------------------------

test('timeWeather: a forced-clear spring Wednesday drives the whole vendor day', () => {
  let tw = createTimeWeather({ day: 2, minuteOfDay: 0, weather: 'clear', seed: 7 })
  tw = forceWeather(tw, 'clear', 1440)
  let state = createNpcScheduleState(BOOK)
  const seen = []
  let prevActivity = null
  for (let step = 0; step < 288; step += 1) {
    const view = getTimeWeatherView(tw)
    const context = scheduleContextFromTimeWeather(view)
    const result = tickNpcSchedules(state, BOOK, context)
    state = result.state
    const activity = state.npcs[VENDOR.npcId].activity
    if (activity !== prevActivity) seen.push([view.clockText, activity])
    prevActivity = activity
    if (step < 287) tw = advanceTimeWeather(tw, 5)
  }
  assert.deepEqual(seen, [
    ['00:00', 'rest'],
    ['05:30', 'stall'],
    ['11:30', 'meal'],
    ['12:30', 'stall'],
    ['17:30', 'closeStall'],
    ['18:30', 'meal'],
    ['19:30', 'rest'],
  ])
  assert.equal(state.npcs[VENDOR.npcId].transitions, 7) // includes the 21:00 rest-evening -> rest-night rule switch
  assert.equal(state.npcs[VENDOR.npcId].ruleId, 'rest-night')
  assert.equal(state.tickCount, 288)
  assert.equal(state.lastAbsMinute, 2 * 1440 + 1435)
  assert.deepEqual(state.lastContext, { day: 2, minuteOfDay: 1435, season: 'spring', weather: 'clear' })
})

test('timeWeather: forced rain mid-morning puts the vendor to rest, clearing resumes the routine', () => {
  let tw = createTimeWeather({ day: 2, hour: 10, weather: 'clear', seed: 7 })
  let state = createNpcScheduleState(BOOK)
  let r = tickNpcSchedules(state, BOOK, scheduleContextFromTimeWeather(getTimeWeatherView(tw)))
  assert.equal(r.state.npcs[VENDOR.npcId].activity, 'stall')

  tw = forceWeather(tw, 'rain')
  r = tickNpcSchedules(r.state, BOOK, scheduleContextFromTimeWeather(getTimeWeatherView(tw)))
  assert.equal(r.changes.length, 1)
  assert.equal(r.changes[0].toActivity, 'rest')
  assert.equal(r.changes[0].toRuleId, 'weather-rest')
  assert.equal(r.state.npcs[VENDOR.npcId].activity, 'rest')

  tw = forceWeather(tw, 'cloud')
  r = tickNpcSchedules(r.state, BOOK, scheduleContextFromTimeWeather(getTimeWeatherView(tw)))
  assert.equal(r.changes.length, 1)
  assert.equal(r.changes[0].toActivity, 'stall')
  assert.equal(r.state.npcs[VENDOR.npcId].ruleId, 'stall-morning')
  assert.equal(r.state.npcs[VENDOR.npcId].transitions, 2)
})

test('timeWeather: season rollover flows through timeContext (winter weekend rules)', () => {
  let tw = createTimeWeather({ day: 89, minuteOfDay: 23 * 60 + 50, weather: 'clear', seed: 3 })
  tw = forceWeather(tw, 'clear', 60)
  tw = advanceTimeWeather(tw, 10)
  const view = getTimeWeatherView(tw)
  assert.equal(view.clock.day, 90)
  assert.equal(view.timeContext.season, 'winter')
  const context = scheduleContextFromTimeWeather(view)
  assert.deepEqual(context, { day: 90, minuteOfDay: 0, season: 'winter', weather: 'clear' })
  assert.equal(weekdayNameOfDay(90), 'sun')
  assert.equal(evaluateNpcSchedule(VENDOR, context).activity, 'rest')

  const winterMorning = getTimeWeatherView(createTimeWeather({ day: 90, hour: 8, weather: 'clear' }))
  assert.equal(scheduleContextFromTimeWeather(winterMorning).season, 'winter')
  assert.equal(evaluateNpcSchedule(VENDOR, scheduleContextFromTimeWeather(winterMorning)).ruleId, 'mountain-winter-weekend')
  const summerMorning = getTimeWeatherView(createTimeWeather({ day: 30, hour: 8, weather: 'clear' }))
  assert.equal(scheduleContextFromTimeWeather(summerMorning).season, 'summer')
  assert.equal(evaluateNpcSchedule(VENDOR, scheduleContextFromTimeWeather(summerMorning)).ruleId, 'stall-morning')
  const winterEarly = getTimeWeatherView(createTimeWeather({ day: 91, hour: 6, weather: 'clear' }))
  assert.equal(evaluateNpcSchedule(VENDOR, scheduleContextFromTimeWeather(winterEarly)).ruleId, 'winter-late-open')
})

test('timeWeather: same seed and same elapsed time produce the same schedule context', () => {
  const a0 = createTimeWeather({ seed: 20261220, day: 2, minuteOfDay: 0 })
  let a = a0
  for (let i = 0; i < 288; i += 1) a = advanceTimeWeather(a, 5)
  const b = advanceTimeWeather(createTimeWeather({ seed: 20261220, day: 2, minuteOfDay: 0 }), 1440)
  const va = getTimeWeatherView(a)
  const vb = getTimeWeatherView(b)
  assert.equal(va.clock.day, vb.clock.day)
  assert.deepEqual(va.timeContext, vb.timeContext)
  assert.equal(va.weather, vb.weather)
  assert.deepEqual(scheduleContextFromTimeWeather(va), scheduleContextFromTimeWeather(vb))

  const sa = tickNpcSchedules(createNpcScheduleState(BOOK), BOOK, scheduleContextFromTimeWeather(va))
  const sb = tickNpcSchedules(createNpcScheduleState(BOOK), BOOK, scheduleContextFromTimeWeather(vb))
  assert.deepEqual(sa.state, sb.state)
  assert.deepEqual(sa.changes, sb.changes)
})

// ---------------------------------------------------------------------------
// 11. Source-level purity checks
// ---------------------------------------------------------------------------

test('source: no wall-clock/random usage and only the timeWeather import', () => {
  const source = readFileSync(new URL('../../src/gameplay/npcSchedule.ts', import.meta.url), 'utf8')
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
  assert.equal(/Date\.now|new\s+Date\b|Math\.random/.test(code), false)
  const imports = [...code.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1])
  assert.deepEqual(imports, ['../world/timeWeather.ts'])
  assert.ok(source.length > 10000)
})
