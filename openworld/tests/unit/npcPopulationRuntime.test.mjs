/**
 * E NPC population runtime — pure frame planner unit tests (task-83).
 *
 * Run:
 *   node --experimental-strip-types --test tests/unit/npcPopulationRuntime.test.mjs
 *
 * Covers the engine-free half of the app runtime: activity pose offsets, activity tint,
 * active / visible / hidden counts, LOD classification + budgets + hysteresis, maxVisible
 * override, standing-NPC avoidance, and the 09:00-17:00 >= 12 visible guarantee after the
 * activity pose + avoidance transforms (1440 camera/time samples).
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  NPC_LOD_TIERS,
  buildNpcVisiblePool,
  classifyNpcLod,
  generateNpcPopulation,
  getNpcActivityAt,
  isNpcStreetVisible,
} from '../../src/game/npcPopulation.ts'
import {
  NPC_POPULATION_FRAME_VERSION,
  NPC_POPULATION_LOD_RESET_M,
  NPC_POPULATION_PLAYER_ID,
  computeNpcPopulationFrame,
  npcPopulationActivityPose,
} from '../../src/game/npcPopulationFrame.ts'
import { NPC_ACTIVITY_LABELS, NPC_ACTIVITIES } from '../../src/gameplay/npcSchedule.ts'

const roster = JSON.parse(readFileSync(new URL('../../world-src/npc/e-npc-roster.json', import.meta.url), 'utf8'))
const pop = generateNpcPopulation(roster)
const byId = new Map(pop.instances.map((i) => [i.instanceId, i]))
const median = (f) => computeNpcPopulationFrame(pop, roster, { minuteOfDay: 600, centerS: 1759.6, centerLateralM: 0, previousTiers: null, ...f })
const entryOf = (f, id) => f.entries.find((e) => e.instanceId === id)
const sums = (rec) => Object.values(rec).reduce((a, b) => a + b, 0)

test('activity pose: stall/meal/closeStall offsets are deterministic and clamped', () => {
  const p = byId.get('npc.e.street.pancake')
  assert.deepEqual(npcPopulationActivityPose(p, 'stall', roster), { s: 1705, lateralM: -1.2, sOffsetM: 0, lateralOffsetM: 0 })
  assert.deepEqual(npcPopulationActivityPose(p, 'meal', roster), { s: 1706.6, lateralM: -0.78, sOffsetM: 1.6, lateralOffsetM: 0.42 })
  const close = npcPopulationActivityPose(p, 'closeStall', roster)
  assert.equal(close.s, 1705.9)
  assert.equal(close.lateralM, -1.45)
  assert.equal(close.sOffsetM, 0.9)
  assert.equal(close.lateralOffsetM, -0.25)
  // off-shift activities keep the authored slot (they are hidden from the visible pool)
  assert.deepEqual(npcPopulationActivityPose(p, 'rest', roster), npcPopulationActivityPose(p, 'stall', roster))
  assert.deepEqual(npcPopulationActivityPose(p, 'mountain', roster), npcPopulationActivityPose(p, 'stall', roster))
  // clamp: near the end of the street area the meal step is cut at area.sMax; lateral stays within maxLateralM
  const edge = { ...byId.get('npc.e.amb.guide.03'), s: 1896, lateralM: 1.5 }
  const mealEdge = npcPopulationActivityPose(edge, 'meal', roster)
  assert.equal(mealEdge.s, roster.area.sMax)
  assert.equal(mealEdge.sOffsetM, 1.5)
  const closeEdge = npcPopulationActivityPose(edge, 'closeStall', roster)
  assert.ok(Math.abs(closeEdge.lateralM) <= roster.avoidance.maxLateralM)
  assert.equal(closeEdge.lateralM, 1.75)
})

test('10:00 frame: 27 active / 23 visible at market centre, activity busy-set', () => {
  const f = median({})
  assert.equal(f.version, NPC_POPULATION_FRAME_VERSION)
  assert.equal(f.minuteOfDay, 600)
  assert.equal(f.clockText, '10:00')
  assert.equal(f.activeIds.length, 27)
  assert.equal(f.counts.streetVisible, 27)
  assert.equal(f.counts.visible, 23)
  assert.equal(f.entries.length, 23)
  assert.equal(f.meetsStreetMinimum, true)
  assert.deepEqual(f.byActivity, { stall: 23, mountain: 0, meal: 0, closeStall: 0, rest: 0 })
  assert.deepEqual(f.allByActivity, { stall: 27, mountain: 3, meal: 0, closeStall: 0, rest: 0 })
  assert.equal(sums(f.byActivity), f.counts.visible)
  assert.equal(sums(f.allByActivity), pop.size)
  assert.equal(sums(f.avoidance.actionCounts), f.counts.streetVisible)
  assert.equal(f.entries.every((e) => isNpcStreetVisible(e.activity)), true)
  assert.equal(new Set(f.visibleIds).size, 23)
  assert.equal(f.entries.every((e) => e.activityLabel === NPC_ACTIVITY_LABELS[e.activity]), true)
  assert.equal(f.entries.every((e) => Array.isArray(e.color) && e.color.length === 3), true)
  // every entry is in exactly one tier list and nextTiers mirrors byTier
  assert.equal([...f.byTier.full, ...f.byTier.reduced, ...f.byTier.billboard].length, 23)
  assert.deepEqual(Object.keys(f.nextTiers).sort(), [...f.visibleIds].sort())
  for (const id of f.byTier.full) assert.equal(f.nextTiers[id], 'full')
})

test('03:00 frame: all 30 rest → 0 active, 0 visible, all hidden off-shift', () => {
  const f = median({ minuteOfDay: 180 })
  assert.equal(f.counts.visible, 0)
  assert.equal(f.counts.streetVisible, 0)
  assert.equal(f.counts.full + f.counts.reduced + f.counts.billboard, 0)
  assert.equal(f.entries.length, 0)
  assert.equal(f.hidden.length, 30)
  assert.equal(f.hidden.every((h) => h.reason === 'off-shift'), true)
  assert.equal(f.allByActivity.rest, 30)
  assert.equal(f.meetsStreetMinimum, false)
  assert.equal(f.activeIds.length, 0)
})

test('activity transitions change colour + pose: pancake stall → meal (11:00) and vendor closeStall (18:30)', () => {
  const ten = median({})
  const eleven = median({ minuteOfDay: 660 })
  const stall = entryOf(ten, 'npc.e.street.pancake')
  const meal = entryOf(eleven, 'npc.e.street.pancake')
  assert.equal(stall.activity, 'stall')
  assert.equal(meal.activity, 'meal')
  assert.deepEqual(stall.color, [0.95, 0.55, 0.14])
  assert.deepEqual(meal.color, [0.97, 0.78, 0.22])
  assert.notDeepEqual(stall.color, meal.color)
  assert.equal(meal.sOffsetM, 1.6)
  assert.equal(meal.lateralOffsetM, 0.42)
  assert.equal(meal.s, 1706.6)
  assert.equal(meal.lateralM, -0.78)
  assert.ok(Math.abs(meal.s - stall.s) + Math.abs(meal.lateralM - stall.lateralM) > 1)
  assert.equal(eleven.byActivity.meal, 1)
  assert.equal(eleven.allByActivity.meal, 2)
  assert.equal(eleven.counts.visible, 22)
  const late = median({ minuteOfDay: 1110 })
  const close = entryOf(late, 'npc.e.amb.vendor.01')
  assert.equal(close.activity, 'closeStall')
  assert.deepEqual(close.color, [0.68, 0.48, 0.9])
  assert.equal(close.s, 1768.9)
  assert.equal(close.lateralM, -1.55)
  assert.equal(late.byActivity.closeStall, 9)
  assert.equal(late.byActivity.stall, 6)
  assert.equal(late.allByActivity.closeStall, 11)
  assert.equal(late.allByActivity.rest, 13)
  assert.equal(late.activeIds.length, 17)
})

test('LOD: fresh tiers equal distance classification; budgets and maxVisible honoured', () => {
  const fresh = median({})
  assert.equal(fresh.hysteresisApplied, false)
  for (const e of fresh.entries) assert.equal(classifyNpcLod(e.distanceM, roster.lod), e.tier, e.instanceId + '@' + e.distanceM)
  assert.deepEqual([fresh.counts.full, fresh.counts.reduced, fresh.counts.billboard], [3, 4, 16])
  const budget = Object.fromEntries(roster.lod.tiers.map((t) => [t.tier, t.budget]))
  assert.ok(fresh.counts.full <= budget.full)
  assert.ok(fresh.counts.reduced <= budget.reduced)
  assert.ok(fresh.counts.billboard <= budget.billboard)
  assert.equal(fresh.counts.visible, 23)

  // 1660 m: farther from the market centre → fewer billboards, 13 out-of-range hidden
  const far = median({ centerS: 1659.6 })
  assert.equal(far.counts.visible, 14)
  assert.deepEqual([far.counts.full, far.counts.reduced, far.counts.billboard], [3, 2, 9])
  assert.equal(far.counts.inView, 14)
  assert.equal(far.hidden.filter((h) => h.reason === 'out-of-range').length, 13)
  assert.equal(far.hidden.filter((h) => h.reason === 'off-shift').length, 3)
  for (const e of far.entries) assert.equal(classifyNpcLod(e.distanceM, roster.lod), e.tier)

  // maxVisible override = 12 → 12 visible, 11 budget-hidden, still meets street minimum
  const capped = median({ maxVisible: 12 })
  assert.equal(capped.counts.visible, 12)
  assert.equal(capped.counts.inView, 23)
  assert.equal(capped.counts.visible, capped.maxVisible)
  assert.equal(capped.hidden.filter((h) => h.reason === 'budget').length, 11)
  assert.equal(capped.meetsStreetMinimum, true)
  assert.equal(sums(capped.byActivity), 12)
  const zero = median({ maxVisible: 0 })
  assert.equal(zero.counts.visible, 0)
  assert.equal(zero.meetsStreetMinimum, false)
})

test('LOD hysteresis: previous tier sticks near a boundary; previousTiers=null is fresh', () => {
  const fresh = median({ centerS: 1660 })
  const tea = entryOf(fresh, 'npc.e.amb.tea.03')
  assert.equal(tea.tier, 'reduced')
  assert.ok(tea.distanceM > 14 && tea.distanceM <= 14 + roster.lod.hysteresisM)
  const sticky = median({ centerS: 1660, previousTiers: { 'npc.e.amb.tea.03': 'full' } })
  assert.equal(sticky.hysteresisApplied, true)
  assert.equal(entryOf(sticky, 'npc.e.amb.tea.03').tier, 'full')
  assert.equal(sticky.counts.full, fresh.counts.full + 1)
  assert.equal(sticky.counts.reduced, fresh.counts.reduced - 1)
  assert.ok(sticky.counts.full <= roster.lod.tiers[0].budget)
  // nextTiers can be fed straight back in; re-running keeps the hysteresis state
  const again = median({ centerS: 1660, previousTiers: sticky.nextTiers })
  assert.equal(again.hysteresisApplied, true)
  assert.equal(again.nextTiers['npc.e.amb.tea.03'], 'full')
  assert.equal(NPC_POPULATION_LOD_RESET_M, 20)
})

test('standing-NPC avoidance: player bubble yields laterally, s and activity pose are untouched', () => {
  const near = median({ centerS: 1767.5 })
  assert.ok(near.avoidance.engagedIds.includes('npc.e.amb.vendor.01'))
  const v = entryOf(near, 'npc.e.amb.vendor.01')
  assert.equal(v.activity, 'stall')
  assert.equal(v.avoidance.action, 'yield-player')
  assert.equal(v.avoidance.blockingId, NPC_POPULATION_PLAYER_ID)
  assert.equal(v.avoidance.lateralOffsetM, -0.3)
  assert.equal(v.lateralM, -1.6)
  assert.equal(v.baseLateralM, -1.3)
  assert.equal(v.s, 1768)
  assert.equal(v.baseS, 1768)
  assert.equal(v.sOffsetM, 0)
  assert.equal(near.avoidance.player.s, 1767.5)
  assert.equal(sums(near.avoidance.actionCounts), near.counts.streetVisible)

  // player far away: no engagement, lateral returns to the authored base
  const away = median({ centerS: 1700 })
  assert.deepEqual(away.avoidance.engagedIds, [])
  const vAway = away.instances.find((i) => i.instanceId === 'npc.e.amb.vendor.01')
  assert.equal(vAway.visible, true)
  assert.equal(vAway.avoidance.action, 'continue')
  assert.equal(vAway.avoidance.action, 'continue')
  assert.equal(vAway.lateralM, vAway.baseLateralM)
  // applyAvoidance:false reproduces the raw roster position
  const noAvoid = median({ centerS: 1767.5, applyAvoidance: false })
  assert.deepEqual(noAvoid.avoidance.engagedIds, [])
  assert.equal(entryOf(noAvoid, 'npc.e.amb.vendor.01').lateralM, -1.3)
})

test('09:00-17:00 sweep: 1440 camera/time samples all meet the >= 12 visible guarantee', () => {
  let samples = 0
  let minVisible = Infinity
  for (let m = 540; m < 1020; m += 15) {
    for (let s = 1665; s <= 1885; s += 5) {
      const f = median({ minuteOfDay: m, centerS: s })
      samples += 1
      if (f.counts.visible < minVisible) minVisible = f.counts.visible
      assert.ok(f.counts.visible >= 12, 'visible ' + f.counts.visible + ' at minute ' + m + ' s=' + s)
      assert.equal(f.meetsStreetMinimum, true)
      assert.equal(f.counts.full + f.counts.reduced + f.counts.billboard, f.counts.visible)
      assert.equal(sums(f.allByActivity), pop.size)
    }
  }
  assert.equal(samples, 1440)
  assert.ok(minVisible >= 12)
  // 09:00 @ s=1665 is the documented worst case (13 visible) from the roster coverage proof
  assert.equal(median({ minuteOfDay: 540, centerS: 1665 }).counts.visible, 13)
})

test('pure determinism: same request → identical frame, inputs not mutated', () => {
  const before = JSON.stringify(pop)
  const rosterBefore = JSON.stringify(roster)
  const a = computeNpcPopulationFrame(pop, roster, { minuteOfDay: 600, centerS: 1759.6, centerLateralM: 0, previousTiers: null })
  const b = computeNpcPopulationFrame(pop, roster, { minuteOfDay: 600, centerS: 1759.6, centerLateralM: 0, previousTiers: null })
  assert.deepEqual(a, b)
  assert.equal(JSON.stringify(pop), before)
  assert.equal(JSON.stringify(roster), rosterBefore)
  assert.equal(JSON.stringify(pop.instances.map((i) => i.instanceId)), JSON.stringify(generateNpcPopulation(roster).instances.map((i) => i.instanceId)))
})

test('visible pool agreement: frame counts match buildNpcVisiblePool on the posed cast', () => {
  const f = median({})
  // independent check: 27 on-shift at 10:00 per getNpcActivityAt over the roster templates
  let onShift = 0
  for (const inst of pop.instances) if (isNpcStreetVisible(getNpcActivityAt(inst, roster, 600))) onShift += 1
  assert.equal(onShift, 27)
  assert.equal(f.counts.streetVisible, onShift)
  assert.equal(f.instances.filter((i) => i.streetVisible).length, 27)
  assert.equal(f.instances.filter((i) => i.visible).length, f.counts.visible)
  assert.equal(f.instances.filter((i) => !i.visible && i.hiddenReason === 'off-shift').length, 3)
  // raw (unposed, no-avoidance) pool at the exact same centre is also 23: pose shifts do not move the count
  const rawPool = buildNpcVisiblePool(pop, roster, { s: 1759.6, lateralM: 0, minuteOfDay: 600 })
  assert.equal(rawPool.counts.visible, 23)
})
