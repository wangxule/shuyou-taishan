/**
 * C NPC schedule wiring unit tests (task-70) — design-level TimeWeather → tickNpcSchedules
 * → GameplayController view / SaveStateV1.npcSchedule / NpcRuntime activity snapshot.
 *
 * Same GameplayController the app uses; no DOM / no browser.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  GameplayController,
  NPC_SCHEDULE_DEFAULT_BOOK,
  NPC_SCHEDULE_VENDOR_ID,
} from '../../src/ui/gameplayController.ts'
import {
  TAISHAN_STREET_VENDOR_SCHEDULE,
  NPC_ACTIVITIES,
  NPC_ACTIVITY_LABELS,
} from '../../src/gameplay/npcSchedule.ts'
import { NpcRuntime, NPC_ACTIVITY_MARKER_COLORS, npcActivityMarkerColor } from '../../src/game/npcRuntime.ts'
import { mergeGameplayContent } from '../../src/ui/gameplayExtend.ts'
import { SaveService, newSaveState, migrateSave } from '../../src/core/saveService.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')
const BASE = JSON.parse(readFileSync(join(ROOT, 'world-src', 'gameplay', 'c-street-slice.content.json'), 'utf8'))
const EXT_FILE = JSON.parse(readFileSync(join(ROOT, 'world-src', 'gameplay', 'c-slice-extend.json'), 'utf8'))
const CONTENT = mergeGameplayContent(BASE, EXT_FILE.gameplay)
const STREET_S = 1654.2
const SEED = 20261220

const clone = (v) => JSON.parse(JSON.stringify(v))
const newController = (over = {}) => new GameplayController({
  content: clone(CONTENT),
  initialS: STREET_S,
  shopContent: clone(EXT_FILE.shops),
  walletInitial: { ...EXT_FILE.walletInitial },
  timeWeatherOptions: { seed: SEED },
  ...over,
})
const vendor = (c) => c.npcScheduleView().npcs[0]
const at = (c, day, hour, minute) => { c.setTimeWeatherTime({ day, hour, minute }); return vendor(c) }

// ===========================================================================
// boot / timeWeather tick
// ===========================================================================

test('npcSchedule wire: boots with the default Taishan vendor book initialised from TimeWeather (08:00 → stall)', () => {
  assert.deepEqual(NPC_SCHEDULE_DEFAULT_BOOK, [TAISHAN_STREET_VENDOR_SCHEDULE])
  assert.equal(NPC_SCHEDULE_VENDOR_ID, 'npc_street_vendor')
  const c = newController()
  const view = c.npcScheduleView()
  assert.equal(view.version, 1)
  assert.equal(view.tickCount, 1)
  assert.equal(view.lastClockText, '08:00')
  assert.deepEqual(view.lastContext, { day: 0, minuteOfDay: 480, season: 'spring', weather: 'clear' })
  assert.equal(view.npcs.length, 1)
  assert.deepEqual(view.npcs[0], {
    npcId: 'npc_street_vendor',
    name: '红门街市摊主',
    activity: 'stall',
    activityLabel: '摆摊',
    ruleId: 'stall-morning',
    priority: 10,
    fallback: false,
    sinceAbsMinute: 480,
    sinceDay: 0,
    sinceMinuteOfDay: 480,
    sinceClockText: '08:00',
    transitions: 0,
  })
  assert.deepEqual(view.byActivity, { stall: ['npc_street_vendor'], mountain: [], meal: [], closeStall: [], rest: [] })
  assert.deepEqual(c.snapshot().npcSchedule, view, 'GameplayView carries the schedule read model')
  assert.deepEqual(c.npcScheduleVendor(), view.npcs[0])
  const init = c.npcScheduleLastChanges()
  assert.equal(init.length, 1)
  assert.equal(init[0].initial, true)
  assert.equal(init[0].fromActivity, null)
  assert.equal(init[0].toActivity, 'stall')
  assert.equal(init[0].toRuleId, 'stall-morning')
})

test('npcSchedule wire: tickTimeWeather advances the schedule on a new minute context only', () => {
  const c = newController()
  const t0 = c.npcScheduleView().tickCount
  c.tickTimeWeather(0.5)
  assert.equal(c.npcScheduleView().tickCount, t0, 'sub-minute tick keeps the same context → no re-tick')
  assert.equal(c.npcScheduleView().lastClockText, '08:00')
  c.tickTimeWeather(0.6)
  assert.equal(c.npcScheduleView().lastClockText, '08:01')
  assert.equal(c.npcScheduleView().tickCount, t0 + 1)
  assert.deepEqual(c.npcScheduleView().lastContext, { day: 0, minuteOfDay: 481, season: 'spring', weather: 'clear' })
  assert.equal(vendor(c).activity, 'stall')
  assert.equal(vendor(c).transitions, 0, 'same activity+rule keeps the transition count')
  assert.deepEqual(c.npcScheduleLastChanges(), [])
  c.tickTimeWeather(1)
  assert.equal(c.npcScheduleView().lastClockText, '08:02')
  assert.equal(c.npcScheduleView().tickCount, t0 + 2)
  c.tickTimeWeather(0)
  c.tickTimeWeather(-5)
  assert.equal(c.npcScheduleView().lastClockText, '08:02', 'non-positive tickTimeWeather is ignored')
})

// ===========================================================================
// time-window boundaries + transitions
// ===========================================================================

test('npcSchedule wire: time-window boundaries drive stall→meal→stall→closeStall→meal→rest', () => {
  const c = newController()
  assert.equal(vendor(c).activity, 'stall')
  let r = at(c, 0, 11, 30)
  assert.equal(r.activity, 'meal')
  assert.equal(r.ruleId, 'meal-lunch')
  assert.equal(r.transitions, 1)
  assert.equal(r.sinceAbsMinute, 690)
  assert.equal(r.sinceClockText, '11:30')
  const ch = c.npcScheduleLastChanges()
  assert.equal(ch.length, 1)
  assert.deepEqual({ ...ch[0] }, { npcId: 'npc_street_vendor', fromActivity: 'stall', toActivity: 'meal', fromRuleId: 'stall-morning', toRuleId: 'meal-lunch', atAbsMinute: 690, atDay: 0, atMinuteOfDay: 690, initial: false })
  r = at(c, 0, 12, 30)
  assert.equal(r.activity, 'stall'); assert.equal(r.ruleId, 'stall-afternoon'); assert.equal(r.transitions, 2)
  r = at(c, 0, 17, 30)
  assert.equal(r.activity, 'closeStall'); assert.equal(r.ruleId, 'close-stall'); assert.equal(r.transitions, 3)
  r = at(c, 0, 18, 30)
  assert.equal(r.activity, 'meal'); assert.equal(r.ruleId, 'meal-dinner'); assert.equal(r.transitions, 4)
  r = at(c, 0, 19, 30)
  assert.equal(r.activity, 'rest'); assert.equal(r.ruleId, 'rest-evening'); assert.equal(r.transitions, 5)
  r = at(c, 0, 21, 0)
  assert.equal(r.activity, 'rest'); assert.equal(r.ruleId, 'rest-night'); assert.equal(r.transitions, 6, 'same activity + new rule still counts a change')
  const same = c.npcScheduleLastChanges()[0]
  assert.equal(same.fromActivity, 'rest'); assert.equal(same.toActivity, 'rest'); assert.equal(same.fromRuleId, 'rest-evening'); assert.equal(same.toRuleId, 'rest-night')
  const tickBefore = c.npcScheduleView().tickCount
  r = at(c, 0, 21, 0)
  assert.equal(r.transitions, 6, 'repeated same context is a no-op (no change)')
  assert.equal(c.npcScheduleView().tickCount, tickBefore)
  r = at(c, 1, 10, 0)
  assert.equal(r.activity, 'stall'); assert.equal(r.ruleId, 'stall-morning'); assert.equal(r.transitions, 7)
  assert.equal(r.sinceAbsMinute, 1440 + 600)
  assert.equal(r.sinceDay, 1)
})

// ===========================================================================
// weather / weekdays / days / seasons from TimeWeather
// ===========================================================================

test('npcSchedule wire: weather override wins over the routine and clearing restores it', () => {
  const c = newController()
  assert.equal(at(c, 0, 10, 0).activity, 'stall')
  c.setWeather('rain')
  let r = vendor(c)
  assert.equal(r.activity, 'rest'); assert.equal(r.ruleId, 'weather-rest'); assert.equal(r.priority, 110)
  assert.equal(c.npcScheduleView().lastContext.weather, 'rain')
  assert.equal(r.transitions, 1)
  c.setWeather('snow')
  assert.equal(vendor(c).ruleId, 'weather-rest', 'rain → snow same rule = no transition')
  assert.equal(vendor(c).transitions, 1)
  c.setWeather('clear')
  r = vendor(c)
  assert.equal(r.activity, 'stall'); assert.equal(r.ruleId, 'stall-morning'); assert.equal(r.transitions, 2)
  assert.equal(at(c, 0, 5, 45).ruleId, 'stall-morning')
  c.setWeather('fog')
  r = vendor(c)
  assert.equal(r.activity, 'closeStall'); assert.equal(r.ruleId, 'weather-close'); assert.equal(r.priority, 100)
  assert.equal(r.transitions, 3)
  c.setWeather('clear')
  assert.equal(vendor(c).activity, 'stall')
  c.setWeather('rain')
  assert.equal(vendor(c).ruleId, 'weather-close', '05:45 rain → weather-close before the 08:00 weather-rest')
  r = at(c, 0, 8, 0)
  assert.equal(r.activity, 'rest'); assert.equal(r.ruleId, 'weather-rest')
  c.clearForcedWeather()
  r = vendor(c)
  assert.equal(c.timeWeatherView().forced, false)
  assert.equal(c.timeWeatherView().weather, 'rain', 'clearForcedWeather keeps the current weather')
  assert.equal(r.ruleId, 'weather-rest', 'no forced weather → same rain context → no change')
})

test('npcSchedule wire: weekend mountain, fair-day stall, winter late open + winter weekend mountain', () => {
  const c = newController()
  let r = at(c, 5, 11, 45)
  assert.equal(r.activity, 'stall'); assert.equal(r.ruleId, 'fair-day-stall'); assert.equal(r.priority, 40)
  r = at(c, 5, 12, 15)
  assert.equal(r.ruleId, 'fair-day-stall')
  r = at(c, 5, 13, 0)
  assert.equal(r.ruleId, 'stall-afternoon')
  r = at(c, 6, 8, 0)
  assert.equal(r.activity, 'mountain'); assert.equal(r.ruleId, 'mountain-weekend'); assert.equal(r.activityLabel, '上山')
  c.setWeather('rain')
  assert.equal(vendor(c).activity, 'rest'); assert.equal(vendor(c).ruleId, 'weather-rest')
  c.setWeather('clear')
  assert.equal(vendor(c).ruleId, 'mountain-weekend')
  r = at(c, 90, 6, 0)
  assert.equal(c.npcScheduleView().lastContext.season, 'winter')
  assert.equal(r.activity, 'rest'); assert.equal(r.ruleId, 'winter-late-open'); assert.equal(r.priority, 25)
  r = at(c, 90, 8, 0)
  assert.equal(r.activity, 'mountain'); assert.equal(r.ruleId, 'mountain-winter-weekend')
  r = at(c, 90, 16, 0)
  assert.equal(r.activity, 'stall'); assert.equal(r.ruleId, 'stall-afternoon')
  c.setWeather('cloud'); assert.equal(vendor(c).ruleId, 'stall-afternoon')
})

// ===========================================================================
// save / restore
// ===========================================================================

test('npcSchedule wire: npcScheduleSave round-trips through a new controller exactly', () => {
  const c = newController()
  at(c, 0, 11, 30); at(c, 0, 17, 45); at(c, 0, 21, 30); at(c, 0, 10, 0); c.setWeather('rain')
  const saved = c.npcScheduleSave()
  assert.equal(saved.version, 1)
  assert.equal(saved.npcs.npc_street_vendor.activity, 'rest')
  assert.equal(saved.npcs.npc_street_vendor.ruleId, 'weather-rest')
  assert.deepEqual(JSON.parse(JSON.stringify(saved)), saved, 'state is JSON-safe')
  const reloaded = newController({ timeWeather: c.timeWeatherSave(), npcSchedule: JSON.parse(JSON.stringify(saved)) })
  assert.deepEqual(reloaded.npcScheduleView(), c.npcScheduleView(), 'view restored exactly (tickCount included)')
  assert.deepEqual(reloaded.npcScheduleSave(), saved)
  assert.equal(reloaded.timeWeatherView().clockText, '10:00')
  assert.equal(reloaded.timeWeatherView().weather, 'rain')
  assert.equal(vendor(reloaded).transitions, saved.npcs.npc_street_vendor.transitions)
  // both continue identically after another time change
  c.setWeather('clear'); reloaded.setWeather('clear')
  assert.deepEqual(reloaded.npcScheduleView(), c.npcScheduleView())
  assert.equal(vendor(reloaded).ruleId, 'stall-morning')
})

test('npcSchedule wire: corrupt / legacy npcSchedule payloads fall back without throwing', () => {
  for (const raw of [undefined, null, 'nope', 42, [], { version: 99 }, { version: 1, lastContext: 'bad', npcs: 'bad' }]) {
    const c = newController({ npcSchedule: raw })
    assert.equal(vendor(c).activity, 'stall', 'falls back to the restored TimeWeather context: ' + JSON.stringify(raw))
    assert.equal(vendor(c).ruleId, 'stall-morning')
    assert.equal(c.npcScheduleView().tickCount, 1)
  }
  // valid lastContext + damaged npc record → the book row is rebuilt from the context
  const seed = newController()
  seed.setTimeWeatherTime({ hour: 10, minute: 0 })
  const rebuilt = newController({
    timeWeather: seed.timeWeatherSave(),
    npcSchedule: { version: 1, tickCount: 3, lastContext: { day: 0, minuteOfDay: 600, season: 'spring', weather: 'clear' }, npcs: { npc_street_vendor: { activity: 'bogus' } } },
  })
  assert.equal(vendor(rebuilt).activity, 'stall')
  assert.equal(vendor(rebuilt).ruleId, 'stall-morning')
  assert.equal(rebuilt.npcScheduleView().tickCount, 3, 'context key matched → context tick preserved the restored tickCount')
})

test('npcSchedule wire: SaveStateV1 optional npcSchedule field round-trips; legacy saves still load', () => {
  const map = new Map()
  const storage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) }
  const svc = new SaveService(storage)
  const c = newController()
  at(c, 0, 17, 45)
  c.setWeather('rain')
  const state = newSaveState('world.v2')
  state.routeId = 'street'
  state.s = STREET_S
  state.timeWeather = c.timeWeatherSave()
  state.npcSchedule = c.npcScheduleSave()
  const env = svc.save(state, 'unit-npc-wire')
  assert.equal(env.saveVersion, 2)
  const loaded = svc.load()
  assert.deepEqual(loaded.state.npcSchedule, state.npcSchedule)
  assert.equal(loaded.state.npcSchedule.npcs.npc_street_vendor.activity, 'rest')
  assert.equal(loaded.state.npcSchedule.npcs.npc_street_vendor.ruleId, 'weather-rest')
  const resumed = newController({ timeWeather: loaded.state.timeWeather, npcSchedule: loaded.state.npcSchedule })
  assert.deepEqual(resumed.npcScheduleView(), c.npcScheduleView())
  // legacy envelope without npcSchedule still migrates (field stays optional)
  const legacy = migrateSave({ saveVersion: 1, savedAt: '2026-01-01T00:00:00.000Z', reason: 'old', state: { ...newSaveState('world.v2'), flags: { old: true } } })
  assert.equal(legacy.state.npcSchedule, undefined)
  assert.equal(legacy.state.flags.old, true)
  const fresh = newController({ timeWeather: legacy.state.timeWeather, npcSchedule: legacy.state.npcSchedule })
  assert.equal(vendor(fresh).activity, 'stall')
})

// ===========================================================================
// advance / snapshot / NpcRuntime activity + marker colours / custom book
// ===========================================================================

test('npcSchedule wire: advance() ticks timeWeather + schedule; snapshot stays JSON-safe and detached', () => {
  const c = newController()
  c.advance(30, STREET_S)
  assert.equal(c.timeWeatherView().clockText, '08:30')
  assert.equal(c.npcScheduleView().lastClockText, '08:30')
  assert.equal(c.npcScheduleView().tickCount, 2)
  const snap = c.snapshot()
  assert.equal(JSON.stringify(JSON.parse(JSON.stringify(snap))), JSON.stringify(snap))
  assert.equal(snap.npcSchedule.npcs[0].activity, 'stall')
  snap.npcSchedule.npcs[0].activity = 'rest'
  assert.equal(vendor(c).activity, 'stall', 'view is a detached copy')
  assert.notEqual(c.npcScheduleVendor(), c.npcScheduleVendor(), 'each call returns a fresh row')
})

test('npcRuntime: setActivity mirrors the schedule row into the snapshot; marker colours cover all 5 activities', () => {
  const fakeWorld = { findPathBetweenS() { return null } }
  const rt = new NpcRuntime(fakeWorld)
  assert.equal(rt.snapshot().activity, null)
  const c = newController()
  rt.setActivity(vendor(c))
  assert.deepEqual(rt.snapshot().activity, {
    npcId: 'npc_street_vendor', name: '红门街市摊主', activity: 'stall', activityLabel: '摆摊', ruleId: 'stall-morning',
    priority: 10, fallback: false, sinceAbsMinute: 480, sinceClockText: '08:00', transitions: 0,
  })
  assert.equal(JSON.stringify(JSON.parse(JSON.stringify(rt.snapshot()))), JSON.stringify(rt.snapshot()))
  const evening = newController()
  evening.setTimeWeatherTime({ hour: 21, minute: 30 })
  rt.setActivity(vendor(evening))
  assert.equal(rt.snapshot().activity.activity, 'rest')
  assert.equal(rt.snapshot().activity.activityLabel, '休息')
  rt.setActivity(null)
  assert.equal(rt.snapshot().activity, null)
  const seen = new Set()
  for (const a of NPC_ACTIVITIES) {
    const color = npcActivityMarkerColor(a)
    assert.equal(color.length, 3)
    assert.ok(color.every((x) => typeof x === 'number' && x >= 0 && x <= 1))
    assert.notEqual(NPC_ACTIVITY_LABELS[a], undefined)
    seen.add(color.join(','))
  }
  assert.equal(seen.size, NPC_ACTIVITIES.length, 'each activity has a distinct marker tint')
  assert.deepEqual(npcActivityMarkerColor(null), NPC_ACTIVITY_MARKER_COLORS.stall)
  assert.deepEqual(npcActivityMarkerColor('bogus'), NPC_ACTIVITY_MARKER_COLORS.stall)
})

test('npcSchedule wire: a custom npcScheduleBook is honoured and independent from the default vendor', () => {
  const book = [{ npcId: 'npc_test', name: '测摊', fallback: 'rest', rules: [{ id: 'always-meal', activity: 'meal' }] }]
  const c = newController({ npcScheduleBook: book })
  const view = c.npcScheduleView()
  assert.equal(view.npcs.length, 1)
  assert.equal(view.npcs[0].npcId, 'npc_test')
  assert.equal(view.npcs[0].activity, 'meal')
  assert.deepEqual(view.byActivity.meal, ['npc_test'])
  assert.equal(c.npcScheduleVendor().npcId, 'npc_test')
  assert.equal(vendor(newController()).npcId, 'npc_street_vendor')
})
