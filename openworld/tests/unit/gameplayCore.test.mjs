import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  GAMEPLAY_EVENT_TYPES,
  createGameplayState,
  cloneGameplayState,
  restoreGameplayState,
  normalizeGameplayState,
  serializeGameplayState,
  toSaveFields,
  applySaveFields,
  evaluateCondition,
  evaluateConditions,
  validateCondition,
  validateConditions,
  validateEffect,
  validateEffects,
  parseClockMinutes,
  InventoryService,
  QuestService,
  GameplayRuntime,
  GameplayContentError,
  validateGameplayContent,
} from '../../src/gameplay/index.ts'
import { newSaveState } from '../../src/core/saveService.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')
const CONTENT = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'gameplayCore.content.json'), 'utf8'))

const clone = (value) => JSON.parse(JSON.stringify(value))
const fixture = () => clone(CONTENT)

function recordEvents(runtime) {
  const log = []
  for (const type of GAMEPLAY_EVENT_TYPES) {
    runtime.events.on(type, (payload) => log.push({ type, payload }))
  }
  return log
}

function newRuntime() {
  return new GameplayRuntime({ content: fixture() })
}

function startedRuntime() {
  const rt = new GameplayRuntime({
    content: fixture(),
    autoStart: true,
    time: { minuteOfDay: 8 * 60, season: 'autumn' },
    weather: 'clear',
  })
  return rt
}

// ===========================================================================
// 1. State + save contract
// ===========================================================================

test('state: create / clone / restore are independent deep copies', () => {
  const seed = { inventory: { 'item.tea': 2 }, flags: { a: true }, stamps: ['s1'] }
  const s = createGameplayState(seed)
  s.inventory['item.tea'] += 1
  assert.equal(seed.inventory['item.tea'], 2)
  assert.deepEqual(s.stamps, ['s1'])
  assert.deepEqual(s.codex, [])
  assert.deepEqual(s.talked, [])
  assert.deepEqual(s.shops, [])
  assert.deepEqual(s.counters, {})
  assert.deepEqual(s.quests, {})

  const c = cloneGameplayState(s)
  c.stamps.push('s2')
  c.quests.q = { status: 'active', stage: 0, objectives: {} }
  assert.deepEqual(s.stamps, ['s1'])
  assert.equal(s.quests.q, undefined)

  const target = createGameplayState({ flags: { old: true } })
  restoreGameplayState(target, c)
  assert.deepEqual(target.stamps, ['s1', 's2'])
  assert.equal(target.flags.old, undefined)
  assert.equal(target.quests.q.status, 'active')
  c.quests.q.stage = 5
  assert.equal(target.quests.q.stage, 0)
})

test('state: normalizeGameplayState tolerates malformed saved JSON', () => {
  const raw = {
    flags: { a: true, b: 'yes', c: false },
    counters: { n: 2.9, bad: 'x' },
    inventory: { ok: 2, zero: 0, neg: -1, frac: 1.5, str: '3' },
    stamps: ['s', 's', 3, ''],
    codex: ['c', null],
    talked: ['n'],
    shops: ['sh'],
    quests: {
      q: { stage: 2.7, objectives: { o: 1, bad: -2, z: 'x' }, status: 'weird' },
      broken: 5,
    },
  }
  const n = normalizeGameplayState(raw)
  assert.deepEqual(n.flags, { a: true, c: false })
  assert.deepEqual(n.counters, { n: 2 })
  assert.deepEqual(n.inventory, { ok: 2 })
  assert.deepEqual(n.stamps, ['s'])
  assert.deepEqual(n.codex, ['c'])
  assert.deepEqual(n.talked, ['n'])
  assert.deepEqual(n.shops, ['sh'])
  assert.deepEqual(n.quests, { q: { status: 'active', stage: 2, objectives: { o: 1 } } })
  assert.deepEqual(normalizeGameplayState(null), createGameplayState())
  assert.deepEqual(normalizeGameplayState('junk'), createGameplayState())
})

test('state: SaveStateV1-compatible fields round-trip (with legacy quest status default)', () => {
  const s = createGameplayState({ flags: { a: true }, stamps: ['stamp.x'], inventory: { 'item.tea': 2 } })
  s.quests.q = { status: 'completed', stage: 1, objectives: { o: 2 } }
  const fields = toSaveFields(s)
  assert.deepEqual(Object.keys(fields).sort(), ['flags', 'inventory', 'quests', 'stamps'])

  const target = createGameplayState()
  applySaveFields(target, fields)
  assert.deepEqual(target.quests, s.quests)

  const legacy = createGameplayState()
  applySaveFields(legacy, { flags: {}, stamps: [], inventory: {}, quests: { old: { stage: 1, objectives: { o: 1 } } } })
  assert.equal(legacy.quests.old.status, 'active')

  // A real SaveStateV1 envelope can carry the gameplay subset; normalize restores it.
  const save = newSaveState('world.v2')
  Object.assign(save, toSaveFields(s))
  const restored = normalizeGameplayState(save)
  assert.equal(restored.quests.q.status, 'completed')
  assert.deepEqual(restored.stamps, ['stamp.x'])

  const round = normalizeGameplayState(JSON.parse(serializeGameplayState(s)))
  assert.deepEqual(round, s)
  assert.notEqual(round.quests.q, s.quests.q)
})

// ===========================================================================
// 2. Condition DSL
// ===========================================================================

test('conditions: flag/item/talked/stamp/codex/counter atoms', () => {
  const state = createGameplayState({
    flags: { yes: true, no: false },
    inventory: { 'item.tea': 2 },
    stamps: ['stamp.x'],
    codex: ['codex.x'],
    talked: ['npc.x'],
    counters: { c: 3 },
  })
  const ctx = { state }
  const ev = (condition) => evaluateCondition(condition, ctx)
  assert.equal(ev({ type: 'flag', id: 'yes' }), true)
  assert.equal(ev({ type: 'flag', id: 'no' }), false)
  assert.equal(ev({ type: 'flag', id: 'missing', value: false }), true)
  assert.equal(ev({ type: 'flag', id: 'yes', value: false }), false)
  assert.equal(ev({ type: 'item', id: 'item.tea' }), true)
  assert.equal(ev({ type: 'item', id: 'item.tea', min: 2 }), true)
  assert.equal(ev({ type: 'item', id: 'item.tea', min: 3 }), false)
  assert.equal(ev({ type: 'item', id: 'item.other' }), false)
  assert.equal(ev({ type: 'stamp', id: 'stamp.x' }), true)
  assert.equal(ev({ type: 'stamp', id: 'stamp.y' }), false)
  assert.equal(ev({ type: 'codex', id: 'codex.x' }), true)
  assert.equal(ev({ type: 'codex', id: 'codex.y' }), false)
  assert.equal(ev({ type: 'talked', id: 'npc.x' }), true)
  assert.equal(ev({ type: 'talked', id: 'npc.y' }), false)
  assert.equal(ev({ type: 'counter', id: 'c', min: 3 }), true)
  assert.equal(ev({ type: 'counter', id: 'c', min: 4 }), false)
  assert.equal(ev({ type: 'counter', id: 'c', max: 3 }), true)
  assert.equal(ev({ type: 'counter', id: 'c', max: 2 }), false)
  assert.equal(ev({ type: 'counter', id: 'missing', min: 0 }), true)
})

test('conditions: quest status/stage and objective progress atoms', () => {
  const state = createGameplayState({
    quests: { q: { status: 'active', stage: 1, objectives: { o: 2 } } },
  })
  const ev = (condition) => evaluateCondition(condition, { state })
  assert.equal(ev({ type: 'quest', questId: 'q' }), true)
  assert.equal(ev({ type: 'quest', questId: 'missing' }), false)
  assert.equal(ev({ type: 'quest', questId: 'q', status: 'active' }), true)
  assert.equal(ev({ type: 'quest', questId: 'q', status: 'completed' }), false)
  assert.equal(ev({ type: 'quest', questId: 'missing', status: 'notStarted' }), true)
  assert.equal(ev({ type: 'quest', questId: 'q', stage: 1 }), true)
  assert.equal(ev({ type: 'quest', questId: 'q', stage: 0 }), false)
  assert.equal(ev({ type: 'quest', questId: 'q', minStage: 1, maxStage: 2 }), true)
  assert.equal(ev({ type: 'quest', questId: 'q', minStage: 2 }), false)
  assert.equal(ev({ type: 'quest', questId: 'q', maxStage: 0 }), false)
  assert.equal(ev({ type: 'objective', questId: 'q', objectiveId: 'o', min: 2 }), true)
  assert.equal(ev({ type: 'objective', questId: 'q', objectiveId: 'o', min: 3 }), false)
  assert.equal(ev({ type: 'objective', questId: 'q', objectiveId: 'other' }), false)
  assert.equal(ev({ type: 'objective', questId: 'missing', objectiveId: 'o' }), false)
})

test('conditions: all/any/not combinators and empty lists', () => {
  const state = createGameplayState({ flags: { a: true }, inventory: { 'item.tea': 2 } })
  const ctx = { state }
  const ev = (condition) => evaluateCondition(condition, ctx)
  assert.equal(ev({ type: 'all', of: [] }), true)
  assert.equal(ev({ type: 'any', of: [] }), false)
  assert.equal(ev({ type: 'all', of: [{ type: 'flag', id: 'a' }, { type: 'item', id: 'item.tea' }] }), true)
  assert.equal(ev({ type: 'all', of: [{ type: 'flag', id: 'a' }, { type: 'flag', id: 'missing' }] }), false)
  assert.equal(ev({ type: 'any', of: [{ type: 'flag', id: 'missing' }, { type: 'item', id: 'item.tea' }] }), true)
  assert.equal(ev({ type: 'not', of: { type: 'flag', id: 'missing' } }), true)
  assert.equal(ev({ type: 'not', of: { type: 'flag', id: 'a' } }), false)
  assert.equal(
    ev({
      type: 'all',
      of: [
        { type: 'any', of: [{ type: 'flag', id: 'missing' }, { type: 'flag', id: 'a' }] },
        { type: 'not', of: { type: 'item', id: 'item.tea', min: 5 } },
      ],
    }),
    true,
  )
  assert.equal(evaluateConditions(undefined, ctx), true)
  assert.equal(evaluateConditions([], ctx), true)
  assert.equal(evaluateConditions([{ type: 'flag', id: 'missing' }], ctx), false)
})

test('conditions: time windows (boundaries, overnight wrap, seasons, missing context)', () => {
  const state = createGameplayState()
  const at = (minuteOfDay, season) => ({ state, time: { minuteOfDay, ...(season ? { season } : {}) } })
  const ev = (condition, minuteOfDay, season) => evaluateCondition(condition, at(minuteOfDay, season))

  assert.equal(parseClockMinutes('05:30'), 330)
  assert.equal(parseClockMinutes('23:59'), 1439)
  assert.equal(parseClockMinutes('24:00'), null)
  assert.equal(parseClockMinutes('5:61'), null)
  assert.equal(parseClockMinutes('noon'), null)

  const morning = { type: 'time', from: '05:00', to: '06:00' }
  assert.equal(ev(morning, 4 * 60 + 59), false)
  assert.equal(ev(morning, 5 * 60), true) // inclusive from
  assert.equal(ev(morning, 5 * 60 + 59), true)
  assert.equal(ev(morning, 6 * 60), false) // exclusive to

  const night = { type: 'time', from: '22:00', to: '04:00' }
  assert.equal(ev(night, 21 * 60 + 59), false)
  assert.equal(ev(night, 22 * 60), true)
  assert.equal(ev(night, 0), true)
  assert.equal(ev(night, 3 * 60 + 59), true)
  assert.equal(ev(night, 4 * 60), false)
  assert.equal(ev(night, 12 * 60), false)

  assert.equal(ev({ type: 'time', from: '05:00' }, 4 * 60 + 59), false)
  assert.equal(ev({ type: 'time', from: '05:00' }, 5 * 60), true)
  assert.equal(ev({ type: 'time', to: '06:00' }, 5 * 60 + 59), true)
  assert.equal(ev({ type: 'time', to: '06:00' }, 6 * 60), false)
  assert.equal(ev({ type: 'time', from: '08:00', to: '08:00' }, 3 * 60), true) // equal bounds = all day

  const autumn = { type: 'time', from: '05:00', to: '07:00', seasons: ['autumn'] }
  assert.equal(ev(autumn, 5 * 60 + 30, 'autumn'), true)
  assert.equal(ev(autumn, 5 * 60 + 30, 'summer'), false)
  assert.equal(ev(autumn, 5 * 60 + 30), false) // season missing -> false
  assert.equal(ev({ type: 'time', seasons: ['winter'] }, 0, 'winter'), true)
  assert.equal(evaluateCondition({ type: 'time', from: '05:00', to: '06:00' }, { state }), false) // no time context
})

test('conditions: weather anyOf and missing weather context', () => {
  const state = createGameplayState()
  const condition = { type: 'weather', anyOf: ['clear', 'mist'] }
  assert.equal(evaluateCondition(condition, { state, weather: 'clear' }), true)
  assert.equal(evaluateCondition(condition, { state, weather: 'mist' }), true)
  assert.equal(evaluateCondition(condition, { state, weather: 'snow' }), false)
  assert.equal(evaluateCondition(condition, { state }), false)
})

test('conditions: validation rejects scripts, unknown fields and malformed bounds', () => {
  assert.deepEqual(validateCondition({ type: 'flag', id: 'a' }), [])
  assert.deepEqual(validateCondition({ type: 'time', from: '05:00', to: '06:00' }), [])
  assert.deepEqual(validateCondition({ type: 'all', of: [] }), [])
  assert.deepEqual(validateConditions(undefined), [])
  assert.ok(validateConditions('not-an-array').length === 1)

  const cases = [
    [{ type: 'script', source: 'alert(1)' }, 'unknown condition type'],
    [{ type: 'flag', id: 'a', fn: '() => true' }, 'unknown field'],
    [{ type: 'time', from: '25:00' }, '.from'],
    [{ type: 'time', to: '5pm' }, '.to'],
    [{ type: 'time' }, 'needs from'],
    [{ type: 'weather', anyOf: [] }, '.anyOf'],
    [{ type: 'all', of: 'nope' }, '.of'],
    [{ type: 'quest', questId: 'q', status: 'done' }, '.status'],
    [{ type: 'quest', questId: 'q', minStage: 3, maxStage: 1 }, 'minStage'],
    [{ type: 'item', id: 'x', min: -1 }, '.min'],
    [{ type: 'counter', id: 'c', min: 5, max: 1 }, 'min must be'],
    [{ type: 'time', seasons: ['monsoon'] }, '.seasons[0]'],
    [{ type: 'not', of: [] }, '.of'],
    ['flag', 'must be an object'],
  ]
  for (const [condition, needle] of cases) {
    const errors = validateCondition(condition)
    assert.ok(errors.length > 0, 'expected errors for ' + JSON.stringify(condition))
    assert.ok(errors.join(' ').includes(needle), 'expected ' + needle + ' in ' + errors.join(' '))
  }
})

// ===========================================================================
// 3. Inventory service
// ===========================================================================

test('inventory: add/remove counts, zero cleanup, guards and item.changed events', () => {
  const state = createGameplayState()
  const events = []
  const inventory = new InventoryService(state, (type, payload) => events.push({ type, payload }))
  assert.equal(inventory.count('item.tea'), 0)
  assert.equal(inventory.has('item.tea'), false)
  assert.equal(inventory.add('item.tea', 2), 2)
  assert.equal(inventory.count('item.tea'), 2)
  assert.equal(inventory.has('item.tea'), true)
  assert.equal(inventory.remove('item.tea', 5), false)
  assert.equal(inventory.count('item.tea'), 2)
  assert.equal(inventory.remove('item.tea', 2), true)
  assert.equal(inventory.count('item.tea'), 0)
  assert.equal(Object.hasOwn(state.inventory, 'item.tea'), false)
  assert.throws(() => inventory.add('item.tea', 0), RangeError)
  assert.throws(() => inventory.add('item.tea', -1), RangeError)
  assert.throws(() => inventory.remove('item.tea', 0), RangeError)
  assert.deepEqual(events.map((e) => e.type), ['item.changed', 'item.changed'])
  assert.deepEqual(events[0].payload, { id: 'item.tea', count: 2, delta: 2 })
  assert.deepEqual(events[1].payload, { id: 'item.tea', count: 0, delta: -2 })
  assert.deepEqual(inventory.entries(), [])
})

test('inventory: stamps / codex / talked / shops are idempotent sets with events', () => {
  const state = createGameplayState()
  const events = []
  const inventory = new InventoryService(state, (type, payload) => events.push({ type, payload }))
  assert.equal(inventory.addStamp('stamp.a'), true)
  assert.equal(inventory.addStamp('stamp.a'), false)
  assert.deepEqual(state.stamps, ['stamp.a'])
  assert.equal(inventory.hasStamp('stamp.a'), true)
  assert.equal(inventory.unlockCodex('codex.a'), true)
  assert.equal(inventory.unlockCodex('codex.a'), false)
  assert.equal(inventory.markTalked('npc.a'), true)
  assert.equal(inventory.markTalked('npc.a'), false)
  assert.equal(inventory.openShop('shop.a'), true)
  assert.equal(inventory.openShop('shop.a'), false)
  assert.equal(inventory.hasCodex('codex.a'), true)
  assert.equal(inventory.hasTalked('npc.a'), true)
  assert.equal(inventory.hasShop('shop.a'), true)
  assert.deepEqual(events.map((e) => e.type), ['stamp.collected', 'codex.unlocked', 'talked', 'shop.opened'])
  assert.deepEqual(events[0].payload, { id: 'stamp.a' })
  assert.deepEqual(inventory.snapshot(), {
    inventory: {},
    stamps: ['stamp.a'],
    codex: ['codex.a'],
    talked: ['npc.a'],
    shops: ['shop.a'],
  })
  const snap = inventory.snapshot()
  snap.stamps.push('mutated')
  assert.deepEqual(state.stamps, ['stamp.a'])
})

// ===========================================================================
// 4. Effect application (GameplayRuntime.applyEffects)
// ===========================================================================

test('effects: basic state mutations emit one buffered event per change', () => {
  const rt = newRuntime()
  const log = recordEvents(rt)
  const report = rt.applyEffects(
    [
      { type: 'setFlag', id: 'flag.demo' },
      { type: 'giveItem', id: 'item.tea', count: 2 },
      { type: 'addCounter', id: 'c', count: 2 },
      { type: 'setCounter', id: 'c', value: 5 },
      { type: 'unlockCodex', id: 'codex.tea' },
      { type: 'addStamp', id: 'stamp.yitianmen' },
      { type: 'markTalked', id: 'npc.demo' },
      { type: 'openShop', id: 'shop.tea' },
    ],
    'unit',
  )
  assert.equal(report.ok, true)
  assert.equal(report.applied.length, 8)
  assert.ok(report.applied.every((a) => a.changed === true))
  assert.deepEqual(report.questChanges, [])

  assert.equal(rt.state.flags['flag.demo'], true)
  assert.deepEqual(rt.state.inventory, { 'item.tea': 2 })
  assert.equal(rt.state.counters.c, 5)
  assert.deepEqual(rt.state.codex, ['codex.tea'])
  assert.deepEqual(rt.state.stamps, ['stamp.yitianmen'])
  assert.deepEqual(rt.state.talked, ['npc.demo'])
  assert.deepEqual(rt.state.shops, ['shop.tea'])

  assert.deepEqual(
    log.map((e) => e.type),
    [
      'flag.changed',
      'item.changed',
      'counter.changed',
      'counter.changed',
      'codex.unlocked',
      'stamp.collected',
      'talked',
      'shop.opened',
    ],
  )
  assert.deepEqual(log.find((e) => e.type === 'item.changed').payload, { id: 'item.tea', count: 2, delta: 2 })
  assert.deepEqual(log.find((e) => e.type === 'counter.changed').payload, { id: 'c', value: 2 })
  assert.deepEqual(log.at(-1).payload, { id: 'shop.tea' })
})

test('effects: idempotent repeats report changed=false and emit nothing', () => {
  const rt = newRuntime()
  const log = recordEvents(rt)
  rt.applyEffects([{ type: 'addStamp', id: 'stamp.yitianmen' }, { type: 'setFlag', id: 'f' }, { type: 'setFlag', id: 'f' }])
  assert.deepEqual(log.map((e) => e.type), ['stamp.collected', 'flag.changed'])
  log.length = 0

  const again = rt.applyEffects([
    { type: 'addStamp', id: 'stamp.yitianmen' },
    { type: 'setFlag', id: 'f' },
    { type: 'setFlag', id: 'f', value: false },
    { type: 'unlockCodex', id: 'codex.tea' },
    { type: 'unlockCodex', id: 'codex.tea' },
  ])
  assert.equal(again.ok, true)
  assert.deepEqual(again.applied.map((a) => a.changed), [false, false, true, true, false])
  assert.deepEqual(log.map((e) => e.type), ['flag.changed', 'codex.unlocked'])
  assert.equal(rt.state.flags.f, false)
})

test('effects: a failing takeItem rolls back the whole list and drops all events', () => {
  const rt = newRuntime()
  const log = recordEvents(rt)
  assert.equal(rt.applyEffects([{ type: 'giveItem', id: 'item.tea', count: 1 }]).ok, true)
  log.length = 0
  const before = rt.snapshotState()

  const report = rt.applyEffects([
    { type: 'giveItem', id: 'item.tea', count: 5 },
    { type: 'takeItem', id: 'item.tea', count: 99 },
    { type: 'setFlag', id: 'should.not.exist' },
  ])
  assert.equal(report.ok, false)
  assert.ok(report.error.includes('takeItem'))
  assert.ok(report.error.includes('rolled back'))
  assert.deepEqual(report.applied, [])
  assert.deepEqual(rt.state, before)
  assert.equal(rt.state.flags['should.not.exist'], undefined)
  assert.equal(log.length, 0)

  // The transaction boundary did not stick: the next call works normally.
  assert.equal(rt.applyEffects([{ type: 'setFlag', id: 'after' }]).ok, true)
  assert.equal(rt.state.flags.after, true)
})

test('effects: takeItem removes exactly and deletes empty stacks', () => {
  const rt = newRuntime()
  rt.applyEffects([{ type: 'giveItem', id: 'item.tea', count: 3 }])
  assert.equal(rt.applyEffects([{ type: 'takeItem', id: 'item.tea', count: 1 }]).ok, true)
  assert.equal(rt.state.inventory['item.tea'], 2)
  assert.equal(rt.applyEffects([{ type: 'takeItem', id: 'item.tea', count: 2 }]).ok, true)
  assert.equal(Object.hasOwn(rt.state.inventory, 'item.tea'), false)
  const missing = rt.applyEffects([{ type: 'takeItem', id: 'item.tea' }])
  assert.equal(missing.ok, false)
  assert.ok(missing.error.includes('takeItem'))
})

test('effects: invalid or unknown effects reject atomically before any mutation', () => {
  const rt = newRuntime()
  const before = rt.snapshotState()
  const badShape = rt.applyEffects([{ type: 'setFlag', id: 'ok' }, { type: 'teleport', x: 1 }])
  assert.equal(badShape.ok, false)
  assert.ok(badShape.error.includes('invalid effect'))
  assert.deepEqual(rt.state, before)

  const badCount = rt.applyEffects([{ type: 'giveItem', id: 'item.tea', count: 0 }])
  assert.equal(badCount.ok, false)
  assert.ok(badCount.error.includes('.count'))
  assert.deepEqual(rt.state, before)

  const unknownQuest = rt.applyEffects([{ type: 'startQuest', questId: 'quest.ghost' }])
  assert.equal(unknownQuest.ok, false)
  assert.ok(unknownQuest.error.includes('unknown quest'))
  assert.deepEqual(rt.state, before)

  assert.ok(validateEffect({ type: 'setFlag', id: 'ok' }).length === 0)
  assert.ok(validateEffect({ type: 'setFlag', id: 'ok', unexpected: 1 }).join(' ').includes('unknown field'))
  assert.ok(validateEffects(null).length === 0)
  assert.ok(validateEffects('nope').length === 1)
})

test('effects: giveItem feeds collect objectives through the automatic collect event', () => {
  const content = fixture()
  content.quests.push({
    id: 'q.collect',
    title: '收集测试',
    stages: [
      {
        id: 's0',
        objectives: [{ id: 'o.collect', kind: 'collect', target: 'item.tea', count: 2 }],
        onEnter: [],
      },
    ],
    onComplete: [{ type: 'setFlag', id: 'q.collect.done' }],
  })
  const rt = new GameplayRuntime({ content })
  const log = recordEvents(rt)
  assert.equal(rt.startQuest('q.collect').ok, true)
  assert.equal(rt.state.quests['q.collect'].objectives['o.collect'], 0)

  assert.equal(rt.applyEffects([{ type: 'giveItem', id: 'item.tea', count: 1 }]).ok, true)
  assert.equal(rt.state.quests['q.collect'].objectives['o.collect'], 1)
  assert.equal(rt.state.quests['q.collect'].status, 'active')
  assert.equal(rt.applyEffects([{ type: 'giveItem', id: 'item.tea', count: 1 }]).ok, true)
  assert.equal(rt.state.quests['q.collect'].status, 'completed')
  assert.equal(rt.state.flags['q.collect.done'], true)
  assert.ok(log.some((e) => e.type === 'quest.objective' && e.payload.objectiveId === 'o.collect' && e.payload.value === 2 && e.payload.completed === true))
  assert.ok(log.some((e) => e.type === 'quest.completed' && e.payload.questId === 'q.collect'))

  // Extra acquisitions after completion are harmless.
  const before = rt.snapshotState()
  assert.equal(rt.applyEffects([{ type: 'giveItem', id: 'item.tea', count: 5 }]).ok, true)
  assert.equal(rt.state.quests['q.collect'].status, 'completed')
  assert.equal(rt.state.quests['q.collect'].objectives['o.collect'], 2)
  assert.equal(rt.state.inventory['item.tea'], before.inventory['item.tea'] + 5)
})

test('runtime: notify validates objective events and rejects bad ones without mutation', () => {
  const rt = startedRuntime()
  const before = rt.snapshotState()
  const bad = rt.notify({ kind: 'bogus', target: 'x' })
  assert.equal(bad.ok, false)
  assert.ok(bad.error.includes('unknown objective kind'))
  assert.deepEqual(rt.state, before)

  const emptyTarget = rt.notify({ kind: 'talk', target: '' })
  assert.equal(emptyTarget.ok, false)
  assert.deepEqual(rt.state, before)

  const zeroCount = rt.notify({ kind: 'reach', target: 'station.hongmen', count: 0 })
  assert.equal(zeroCount.ok, false)
  assert.deepEqual(rt.state, before)

  const idle = rt.notify({ kind: 'reach', target: 'station.nowhere' })
  assert.equal(idle.ok, true)
  assert.equal(idle.questChanges.length, 0)
})

// ===========================================================================
// 5. QuestService state machine (pure, effects are returned not applied)
// ===========================================================================

function baseQuest() {
  return {
    id: 'q.test',
    title: '测试任务',
    onStart: [{ type: 'setFlag', id: 'qs' }],
    stages: [
      {
        id: 's0',
        title: '第一段',
        objectives: [
          { id: 'o.talk', kind: 'talk', target: 'npc.a' },
          { id: 'o.opt', kind: 'photo', target: 'photo.a', optional: true },
        ],
        onEnter: [{ type: 'setFlag', id: 's0.in' }],
        onComplete: [{ type: 'setFlag', id: 's0.out' }],
      },
      {
        id: 's1',
        title: '第二段',
        objectives: [{ id: 'o.reach', kind: 'reach', target: 'loc.a', count: 2 }],
        onEnter: [{ type: 'setFlag', id: 's1.in' }],
        onComplete: [{ type: 'setFlag', id: 's1.out' }],
      },
    ],
    onComplete: [{ type: 'setFlag', id: 'qd' }],
  }
}

test('quests: start is idempotent and returns onStart + stage onEnter effects', () => {
  const state = createGameplayState()
  const quests = new QuestService([baseQuest()], state)
  const result = quests.start('q.test')
  assert.equal(result.ok, true)
  assert.deepEqual(result.changes.map((c) => c.kind), ['started'])
  assert.deepEqual(result.effects.map((e) => e.id), ['qs', 's0.in'])
  assert.equal(state.quests['q.test'].status, 'active')
  assert.equal(state.quests['q.test'].stage, 0)
  assert.deepEqual(state.quests['q.test'].objectives, { 'o.talk': 0, 'o.opt': 0, 'o.reach': 0 })
  assert.equal(quests.status('q.test'), 'active')
  assert.equal(quests.isActive('q.test'), true)

  assert.equal(quests.start('q.test').changes.length, 0)
  assert.equal(quests.start('q.test').effects.length, 0)
  assert.equal(quests.start('missing').ok, false)
  assert.equal(quests.status('missing'), 'notStarted')
})

test('quests: notify advances objectives, auto-completes stages and fires hooks in order', () => {
  const state = createGameplayState()
  const quests = new QuestService([baseQuest()], state)
  quests.start('q.test')

  const first = quests.notify({ kind: 'talk', target: 'npc.a' })
  assert.equal(first.ok, true)
  assert.deepEqual(first.changes.map((c) => c.kind), ['objective', 'stage'])
  assert.equal(first.changes[0].objectiveId, 'o.talk')
  assert.equal(first.changes[0].value, 1)
  assert.equal(first.changes[0].target, 1)
  assert.equal(first.changes[1].from, 0)
  assert.equal(first.changes[1].to, 1)
  assert.deepEqual(first.effects.map((e) => e.id), ['s0.out', 's1.in'])
  assert.equal(state.quests['q.test'].stage, 1)
  assert.equal(quests.progress('q.test', 'o.opt'), 0) // optional objective never blocked the stage

  const partial = quests.notify({ kind: 'reach', target: 'loc.a' })
  assert.deepEqual(partial.changes.map((c) => c.kind), ['objective'])
  assert.equal(partial.changes[0].value, 1)
  assert.equal(partial.changes[0].target, 2)
  assert.equal(state.quests['q.test'].status, 'active')

  const last = quests.notify({ kind: 'reach', target: 'loc.a' })
  assert.deepEqual(last.changes.map((c) => c.kind), ['objective', 'completed'])
  assert.deepEqual(last.effects.map((e) => e.id), ['s1.out', 'qd'])
  assert.equal(state.quests['q.test'].status, 'completed')
  assert.equal(quests.isCompleted('q.test'), true)

  assert.equal(quests.notify({ kind: 'reach', target: 'loc.a' }).changes.length, 0)
  assert.equal(quests.notify({ kind: 'talk', target: 'npc.a' }).changes.length, 0)
})

test('quests: notify caps progress at target and rejects invalid events', () => {
  const state = createGameplayState()
  const quests = new QuestService([baseQuest()], state)
  quests.start('q.test')
  const capped = quests.notify({ kind: 'talk', target: 'npc.a', count: 99 })
  assert.equal(capped.changes[0].value, 1)
  assert.equal(capped.changes[0].target, 1)
  assert.equal(state.quests['q.test'].stage, 1)

  assert.equal(quests.notify({ kind: 'nope', target: 'x' }).ok, false)
  assert.equal(quests.notify({ kind: 'reach', target: '' }).ok, false)
  assert.equal(quests.notify({ kind: 'reach', target: 'loc.a', count: 0 }).ok, false)
  assert.equal(quests.notify({ kind: 'reach', target: 'loc.a', count: 1.5 }).ok, false)
  assert.equal(quests.notify(null).ok, false)
  assert.equal(state.quests['q.test'].stage, 1)
})

test('quests: optional objectives are tracked but never block completion', () => {
  const def = {
    id: 'q.opt',
    title: '可选目标',
    stages: [
      {
        id: 's0',
        objectives: [
          { id: 'req', kind: 'talk', target: 'npc.r' },
          { id: 'opt', kind: 'photo', target: 'photo.p', optional: true },
        ],
      },
    ],
  }
  const state = createGameplayState()
  const quests = new QuestService([def], state)
  quests.start('q.opt')
  const photo = quests.notify({ kind: 'photo', target: 'photo.p' })
  assert.equal(photo.changes.length, 1)
  assert.equal(photo.changes[0].kind, 'objective')
  assert.equal(state.quests['q.opt'].status, 'active')
  const done = quests.notify({ kind: 'talk', target: 'npc.r' })
  assert.deepEqual(done.changes.map((c) => c.kind), ['objective', 'completed'])
  assert.equal(state.quests['q.opt'].status, 'completed')
  assert.equal(state.quests['q.opt'].objectives.opt, 1)
})

test('quests: advanceStage fires leave/enter hooks and can finish the quest', () => {
  const state = createGameplayState()
  const quests = new QuestService([baseQuest()], state)
  quests.start('q.test')
  const jumped = quests.advanceStage('q.test')
  assert.deepEqual(jumped.changes, [{ kind: 'stage', questId: 'q.test', from: 0, to: 1 }])
  assert.deepEqual(jumped.effects.map((e) => e.id), ['s0.out', 's1.in'])
  assert.equal(state.quests['q.test'].stage, 1)
  assert.equal(state.quests['q.test'].objectives['o.talk'], 0) // skipped objective is not auto-completed

  const backwards = quests.advanceStage('q.test', 0)
  assert.equal(backwards.ok, false)
  assert.ok(backwards.error.includes('backwards'))
  assert.equal(quests.advanceStage('q.test', 99).ok, false)
  assert.equal(quests.advanceStage('q.test', 1).changes.length, 0) // same stage = no-op

  const finished = quests.advanceStage('q.test', 2)
  assert.equal(finished.ok, true)
  assert.deepEqual(finished.changes.map((c) => c.kind), ['completed'])
  assert.deepEqual(finished.effects.map((e) => e.id), ['s1.out', 'qd'])
  assert.equal(state.quests['q.test'].status, 'completed')
  assert.equal(quests.advanceStage('q.test').ok, false) // no longer active

  const fresh = createGameplayState()
  const qs2 = new QuestService([baseQuest()], fresh)
  assert.equal(qs2.advanceStage('q.test').ok, false) // not started
  assert.equal(qs2.advanceStage('missing').ok, false)
})

test('quests: setObjective clamps, validates, and pre-filled future objectives settle on stage entry', () => {
  const state = createGameplayState()
  const quests = new QuestService([baseQuest()], state)
  quests.start('q.test')

  const set = quests.setObjective('q.test', 'o.talk', 5)
  assert.equal(set.ok, true)
  assert.equal(state.quests['q.test'].objectives['o.talk'], 1)
  assert.deepEqual(set.changes.map((c) => c.kind), ['objective', 'stage'])
  assert.deepEqual(set.effects.map((e) => e.id), ['s0.out', 's1.in'])
  assert.equal(state.quests['q.test'].stage, 1)

  const future = quests.setObjective('q.test', 'o.reach', 99)
  assert.equal(state.quests['q.test'].objectives['o.reach'], 2)
  assert.equal(state.quests['q.test'].status, 'completed') // stage 1 was already satisfied
  assert.ok(future.changes.some((c) => c.kind === 'completed'))

  assert.equal(quests.setObjective('q.test', 'o.reach', 1).ok, false) // completed quest is not active
  const state2 = createGameplayState()
  const qs2 = new QuestService([baseQuest()], state2)
  assert.equal(qs2.setObjective('q.test', 'o.talk', 1).ok, false) // not started
  qs2.start('q.test')
  assert.equal(qs2.setObjective('q.test', 'o.nope', 1).ok, false)
  assert.equal(qs2.setObjective('q.test', 'o.talk', -1).ok, false)
  assert.equal(qs2.setObjective('missing', 'o.talk', 1).ok, false)
})

test('quests: completeQuest is a hard override that fires only quest.onComplete', () => {
  const state = createGameplayState()
  const quests = new QuestService([baseQuest()], state)
  const fresh = quests.completeQuest('q.test')
  assert.equal(fresh.ok, true)
  assert.deepEqual(fresh.changes, [{ kind: 'completed', questId: 'q.test' }])
  assert.deepEqual(fresh.effects.map((e) => e.id), ['qd'])
  assert.equal(state.quests['q.test'].status, 'completed')
  assert.equal(state.quests['q.test'].objectives['o.talk'], 0)
  assert.equal(quests.completeQuest('q.test').changes.length, 0) // idempotent
  assert.equal(quests.completeQuest('missing').ok, false)

  const state2 = createGameplayState()
  const qs2 = new QuestService([baseQuest()], state2)
  qs2.start('q.test')
  const forced = qs2.completeQuest('q.test')
  assert.deepEqual(forced.effects.map((e) => e.id), ['qd'])
  assert.equal(state2.quests['q.test'].status, 'completed')
  assert.equal(qs2.notify({ kind: 'talk', target: 'npc.a' }).changes.length, 0)
})

test('quests: a stage with no required objectives auto-advances (bounded, chained)', () => {
  const def = {
    id: 'q.chain',
    title: '链式阶段',
    stages: [
      { id: 's0', objectives: [], onEnter: [{ type: 'setFlag', id: 'c0' }] },
      { id: 's1', objectives: [{ id: 'o1', kind: 'talk', target: 'n' }], onEnter: [{ type: 'setFlag', id: 'c1' }] },
    ],
  }
  const state = createGameplayState()
  const quests = new QuestService([def], state)
  const result = quests.start('q.chain')
  assert.deepEqual(result.changes.map((c) => c.kind), ['started', 'stage'])
  assert.deepEqual(result.effects.map((e) => e.id), ['c0', 'c1'])
  assert.equal(state.quests['q.chain'].stage, 1)
  assert.equal(state.quests['q.chain'].status, 'active')

  const empty = { id: 'q.empty', title: '空任务', stages: [{ id: 's0', objectives: [] }] }
  const state2 = createGameplayState()
  const qs2 = new QuestService([empty], state2)
  const r2 = qs2.start('q.empty')
  assert.deepEqual(r2.changes.map((c) => c.kind), ['started', 'completed'])
  assert.equal(state2.quests['q.empty'].status, 'completed')
})

test('quests: two active quests can progress from the same objective event', () => {
  const make = (id) => ({ id, title: id, stages: [{ id: 's0', objectives: [{ id: 'o', kind: 'talk', target: 'npc.same' }] }] })
  const state = createGameplayState()
  const quests = new QuestService([make('qa'), make('qb')], state)
  quests.start('qa')
  quests.start('qb')
  const result = quests.notify({ kind: 'talk', target: 'npc.same' })
  assert.equal(result.changes.length, 4) // objective + completed for each quest
  assert.equal(state.quests.qa.status, 'completed')
  assert.equal(state.quests.qb.status, 'completed')
})

// ===========================================================================
// 6. Interaction prompts, gates, cooldown and one-shot flags
// ===========================================================================

test('interactions: prompts show availability, disabledHint and default verbs', () => {
  const rt = newRuntime()
  const p = rt.prompt('int.guanmiao.stamp')
  assert.equal(p.id, 'int.guanmiao.stamp')
  assert.equal(p.kind, 'stamp')
  assert.equal(p.label, '关帝庙印章')
  assert.equal(p.prompt, '盖章')
  assert.equal(p.available, false)
  assert.equal(p.reason, 'conditions')
  assert.equal(p.hint, '还没有通关文牒')
  assert.equal(p.s, 14)
  assert.equal(p.radiusM, 2)
  assert.equal(rt.prompt('nope'), null)

  const prompts = rt.prompts()
  assert.equal(prompts.length, CONTENT.interactions.length)
  assert.equal(prompts.find((x) => x.id === 'int.locked').available, false)
  assert.equal(prompts.find((x) => x.id === 'int.locked').hint, '殿门锁着')
  assert.equal(rt.prompt('int.guanmiao.talk').prompt, '询问')
  assert.equal(rt.prompt('int.tea.talk').prompt, '交谈') // default verb from kind
  assert.equal(prompts.find((x) => x.id === 'int.tea.talk').available, false)
  assert.equal(prompts.find((x) => x.id === 'int.tea.talk').hint, '先去和关帝庙守门人说句话')
})

test('interactions: blocked use has no mutation; success applies effects, events and interact objectives', () => {
  const rt = newRuntime()
  const blocked = rt.useInteraction('int.guanmiao.stamp')
  assert.equal(blocked.ok, false)
  assert.equal(blocked.reason, 'conditions')
  assert.deepEqual(rt.state, createGameplayState())

  assert.equal(rt.startAutoQuests().ok, true)
  const log = recordEvents(rt)
  assert.equal(rt.prompt('int.guanmiao.stamp').available, true)

  const used = rt.useInteraction('int.guanmiao.stamp')
  assert.equal(used.ok, true)
  assert.deepEqual(rt.state.stamps, ['stamp.guanmiao'])
  assert.ok(rt.state.codex.includes('codex.guanmiao'))
  assert.equal(rt.state.flags['interaction.used.int.guanmiao.stamp'], true)
  assert.equal(rt.state.quests['main.dayclimb'].objectives['o.stamp.guanmiao'], 1)
  assert.ok(
    log.some(
      (e) =>
        e.type === 'interaction.used' &&
        e.payload.interactionId === 'int.guanmiao.stamp' &&
        e.payload.kind === 'stamp',
    ),
  )
  assert.ok(
    log.some(
      (e) =>
        e.type === 'quest.objective' &&
        e.payload.objectiveId === 'o.stamp.guanmiao' &&
        e.payload.value === 1 &&
        e.payload.completed === true,
    ),
  )
  assert.ok(log.some((e) => e.type === 'stamp.collected' && e.payload.id === 'stamp.guanmiao'))

  const again = rt.useInteraction('int.guanmiao.stamp')
  assert.equal(again.ok, false)
  assert.equal(again.reason, 'used')
  assert.equal(rt.prompt('int.guanmiao.stamp').reason, 'used')
  assert.deepEqual(rt.state.stamps, ['stamp.guanmiao'])
})

test('interactions: cooldown blocks until runtime.tick advances the gameplay clock', () => {
  const rt = startedRuntime()
  assert.equal(rt.useInteraction('int.guanmiao.incense').ok, true)
  assert.equal(rt.state.counters['incense.burned'], 1)

  const blocked = rt.useInteraction('int.guanmiao.incense')
  assert.equal(blocked.ok, false)
  assert.equal(blocked.reason, 'cooldown')
  assert.ok(blocked.cooldownRemainingSec > 29 && blocked.cooldownRemainingSec <= 30)
  assert.equal(rt.prompt('int.guanmiao.incense').available, false)
  assert.equal(rt.prompt('int.guanmiao.incense').reason, 'cooldown')

  rt.tick(29)
  assert.equal(rt.useInteraction('int.guanmiao.incense').reason, 'cooldown')
  rt.tick(1)
  assert.equal(rt.prompt('int.guanmiao.incense').available, true)
  assert.equal(rt.useInteraction('int.guanmiao.incense').ok, true)
  assert.equal(rt.state.counters['incense.burned'], 2)
  assert.throws(() => rt.tick(-1), RangeError)
  assert.throws(() => rt.tick(Number.NaN), RangeError)
})

test('interactions: once interactions persist through the reserved used flag and stay blocked', () => {
  const rt = startedRuntime()
  const log = recordEvents(rt)
  assert.equal(rt.useInteraction('int.guanmiao.donate').ok, true)
  assert.equal(rt.state.flags['interaction.used.int.guanmiao.donate'], true)
  assert.equal(rt.state.counters.donations, 1)
  assert.equal(rt.state.flags.donated, true)
  assert.equal(log.filter((e) => e.type === 'interaction.used').length, 1)

  const second = rt.useInteraction('int.guanmiao.donate')
  assert.equal(second.ok, false)
  assert.equal(second.reason, 'used')
  assert.equal(rt.state.counters.donations, 1)

  const resumed = new GameplayRuntime({ content: fixture(), state: cloneGameplayState(rt.state) })
  assert.equal(resumed.prompt('int.guanmiao.donate').reason, 'used')
})

test('interactions: a failing effect list rolls back use (no used flag, no cooldown, no event)', () => {
  const content = fixture()
  content.interactions.push({
    id: 'int.fail',
    kind: 'use',
    label: '会失败的交互',
    effects: [
      { type: 'giveItem', id: 'item.tea', count: 1 },
      { type: 'takeItem', id: 'item.tea', count: 5 },
    ],
  })
  const rt = new GameplayRuntime({ content, autoStart: true })
  const log = recordEvents(rt)
  const before = rt.snapshotState()

  const r = rt.useInteraction('int.fail')
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'effects')
  assert.ok(r.error.includes('takeItem'))
  assert.deepEqual(rt.state, before)
  assert.equal(rt.prompt('int.fail').available, true)
  assert.equal(log.some((e) => e.type === 'interaction.used' && e.payload.interactionId === 'int.fail'), false)

  // No poisoned transaction: normal interactions still work afterwards.
  assert.equal(rt.useInteraction('int.guanmiao.stamp').ok, true)
})

test('interactions: unknown ids fail cleanly', () => {
  const rt = newRuntime()
  const r = rt.useInteraction('int.nope')
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'unknown')
  assert.ok(r.error.includes('unknown interaction'))
  assert.equal(rt.prompt('int.nope'), null)
  assert.equal(rt.interactions.get('int.nope'), undefined)
  assert.equal(rt.state.quests['main.dayclimb'], undefined) // still no autoStart
})

test('runtime: setTime / setWeather drive time- and weather-gated conditions and interactions', () => {
  const rt = startedRuntime() // 08:00, autumn, clear
  assert.equal(rt.prompt('int.dawn.wait').available, false)
  assert.equal(rt.conditionsMet([{ type: 'weather', anyOf: ['clear'] }]), true)
  rt.setWeather('rain')
  assert.equal(rt.conditionsMet([{ type: 'weather', anyOf: ['clear'] }]), false)
  assert.equal(rt.conditionsMet([{ type: 'weather', anyOf: ['rain'] }]), true)

  rt.setTime({ minuteOfDay: 5 * 60, season: 'autumn' })
  assert.equal(rt.conditionsMet([{ type: 'time', from: '04:30', to: '06:00' }]), true)
  assert.equal(rt.prompt('int.dawn.wait').available, true)
  assert.equal(rt.useInteraction('int.dawn.wait').ok, true)
  assert.equal(rt.state.flags['dawn.watched'], true)

  rt.setTime({ minuteOfDay: 6 * 60 })
  assert.equal(rt.prompt('int.dawn.wait').available, false)
  rt.setTime(undefined)
  assert.equal(rt.conditionsMet([{ type: 'time', from: '04:30', to: '06:00' }]), false)
  rt.setTime({ minuteOfDay: -60 })
  assert.equal(rt.time.minuteOfDay, 23 * 60) // normalized modulo 1440
  assert.throws(() => rt.setTime({ minuteOfDay: Number.NaN }), RangeError)
})

// ===========================================================================
// 7. Dialogue runner (through the runtime)
// ===========================================================================

test('dialogue: conditional choices, loop nodes, effects and onEnd completion', () => {
  const rt = newRuntime()
  const log = recordEvents(rt)

  const start = rt.startDialogue('dlg.guanmiao')
  assert.equal(start.ok, true)
  assert.equal(start.view.nodeId, 'greet')
  assert.equal(start.view.dialogueId, 'dlg.guanmiao')
  assert.equal(start.view.speaker, '关帝庙守门人')
  assert.equal(start.view.textKey, 'dlg.guanmiao.greet')
  assert.equal(start.view.canAdvance, false)

  const initial = rt.dialogueView()
  const askStamp = initial.choices.find((c) => c.id === 'ask_stamp')
  assert.equal(askStamp.available, false)
  assert.equal(askStamp.hint, '需要先拿到通关文牒')
  assert.equal(initial.choices.find((c) => c.id === 'ask_way').available, true)

  // locked choice -> rejected, nothing changes
  const rejected = rt.chooseDialogue('ask_stamp')
  assert.equal(rejected.ok, false)
  assert.ok(rejected.error.includes('unavailable'))
  assert.equal(rt.dialogueView().nodeId, 'greet')
  assert.equal(rt.dialogueView().choices.find((c) => c.id === 'ask_stamp').available, false)

  // advance is rejected while choices exist
  const adv = rt.advanceDialogue()
  assert.equal(adv.ok, false)
  assert.ok(adv.error.includes('choices_required'))

  // giving the item makes the same choice available live
  assert.equal(rt.applyEffects([{ type: 'giveItem', id: 'item.stampbook', count: 1 }]).ok, true)
  assert.equal(rt.dialogueView().choices.find((c) => c.id === 'ask_stamp').available, true)

  assert.equal(rt.chooseDialogue('ask_stamp').view.nodeId, 'stamp_info')
  assert.equal(rt.advanceDialogue().view.nodeId, 'greet')
  assert.equal(rt.chooseDialogue('ask_way').view.nodeId, 'way')
  assert.equal(rt.advanceDialogue().view.nodeId, 'way_more')
  assert.equal(rt.advanceDialogue().view.nodeId, 'greet')

  const end = rt.chooseDialogue('leave')
  assert.equal(end.ok, true)
  assert.equal(end.ended, true)
  assert.equal(rt.dialogueView(), null)

  assert.equal(rt.state.flags['dlg.guanmiao.done'], true)
  assert.equal(rt.state.counters['talks.guanmiao'], 1)
  assert.deepEqual(rt.state.talked, ['npc.guanmiao'])
  assert.ok(log.some((e) => e.type === 'dialogue.started' && e.payload.nodeId === 'greet'))
  assert.ok(log.some((e) => e.type === 'dialogue.choice' && e.payload.choiceId === 'leave'))
  assert.ok(log.some((e) => e.type === 'dialogue.ended' && e.payload.reason === 'completed'))
  assert.ok(log.some((e) => e.type === 'talked' && e.payload.id === 'npc.guanmiao'))
})

test('dialogue: cancel does not run onEnd or mark talked; committed choice effects stay', () => {
  const rt = newRuntime()
  const log = recordEvents(rt)

  assert.equal(rt.startDialogue('dlg.tea').ok, true)
  assert.equal(rt.chooseDialogue('buy_tea').view.nodeId, 'served')
  assert.equal(rt.state.inventory['item.tea'], 1)
  const cancelled = rt.cancelDialogue()
  assert.equal(cancelled.ok, true)
  assert.equal(cancelled.ended, true)
  assert.equal(rt.dialogueView(), null)
  assert.equal(rt.state.talked.includes('npc.tea'), false)
  assert.equal(rt.state.inventory['item.tea'], 1)
  assert.ok(log.some((e) => e.type === 'dialogue.ended' && e.payload.reason === 'cancelled'))
  assert.equal(log.some((e) => e.type === 'dialogue.ended' && e.payload.reason === 'completed'), false)

  rt.startDialogue('dlg.guanmiao')
  rt.chooseDialogue('ask_way')
  rt.cancelDialogue()
  assert.equal(rt.state.flags['dlg.guanmiao.done'], undefined)
  assert.equal(rt.state.counters['talks.guanmiao'], undefined)
  assert.equal(rt.state.talked.includes('npc.guanmiao'), false)
})

test('dialogue: busy / unknown / bad-choice errors leave the runner state untouched', () => {
  const rt = startedRuntime()
  assert.equal(rt.startDialogue('dlg.guanmiao').ok, true)
  const busy = rt.startDialogue('dlg.tea')
  assert.equal(busy.ok, false)
  assert.ok(busy.error.includes('already active'))
  assert.equal(rt.dialogueView().nodeId, 'greet')

  const noChoice = rt.chooseDialogue('nope')
  assert.equal(noChoice.ok, false)
  assert.ok(noChoice.error.includes('unknown choice'))
  assert.equal(rt.dialogueView().nodeId, 'greet')

  const adv = rt.advanceDialogue()
  assert.equal(adv.ok, false)
  assert.ok(adv.error.includes('choices_required'))

  rt.cancelDialogue()
  assert.equal(rt.chooseDialogue('leave').ok, false)
  assert.equal(rt.advanceDialogue().ok, false)
  assert.equal(rt.cancelDialogue().ok, false)

  const unknown = rt.startDialogue('dlg.ghost')
  assert.equal(unknown.ok, false)
  assert.ok(unknown.error.includes('unknown dialogue'))
})

test('dialogue: node conditions route to fallback (or end) and node effects apply on entry', () => {
  const rt = newRuntime()
  assert.equal(rt.startDialogue('dlg.tea.thanks').ok, true)
  assert.equal(rt.dialogueView().nodeId, 'default') // side.tea not completed -> fallback
  assert.equal(rt.dialogueView().dialogueId, 'dlg.tea.thanks')
  assert.equal(rt.state.inventory['item.postcard'], undefined) // thanks effects did not run
  rt.cancelDialogue()

  const completed = createGameplayState({
    quests: { 'side.tea': { status: 'completed', stage: 1, objectives: {} } },
  })
  const rt2 = new GameplayRuntime({ content: fixture(), state: completed })
  assert.equal(rt2.startDialogue('dlg.tea.thanks').ok, true)
  assert.equal(rt2.dialogueView().nodeId, 'thanks')
  assert.equal(rt2.state.inventory['item.postcard'], 1) // node effects applied on entry
  assert.equal(rt2.chooseDialogue('close').ended, true)
  assert.equal(rt2.state.talked.includes('npc.tea'), true)
})

test('dialogue: a choice whose effects fail is rejected atomically and the node stays active', () => {
  const content = fixture()
  content.dialogues.push({
    id: 'dlg.fail',
    start: 'start',
    nodes: [
      {
        id: 'start',
        speaker: '测试',
        text: '选吧。',
        choices: [
          {
            id: 'boom',
            text: '会失败',
            effects: [
              { type: 'giveItem', id: 'item.tea', count: 1 },
              { type: 'takeItem', id: 'item.tea', count: 5 },
            ],
          },
          { id: 'ok', text: '成功' },
        ],
      },
    ],
  })
  const rt = new GameplayRuntime({ content })
  const log = recordEvents(rt)
  assert.equal(rt.startDialogue('dlg.fail').ok, true)
  const before = rt.snapshotState()

  const failed = rt.chooseDialogue('boom')
  assert.equal(failed.ok, false)
  assert.ok(failed.error.includes('takeItem'))
  assert.deepEqual(rt.state, before)
  assert.equal(rt.dialogueView().nodeId, 'start')
  assert.equal(log.some((e) => e.type === 'dialogue.choice'), false)

  assert.equal(rt.chooseDialogue('ok').ended, true)
  assert.equal(rt.dialogueView(), null)
})

test('dialogue: natural completion marks the NPC talked and notifies talk objectives', () => {
  const rt = startedRuntime()
  const used = rt.useInteraction('int.guanmiao.talk')
  assert.equal(used.ok, true)
  assert.equal(used.dialogue.ok, true)
  assert.equal(used.dialogue.view.nodeId, 'greet')
  assert.equal(rt.dialogueView().dialogueId, 'dlg.guanmiao')

  assert.equal(rt.chooseDialogue('leave').ended, true)
  assert.deepEqual(rt.state.talked, ['npc.guanmiao'])
  assert.equal(rt.state.quests['main.dayclimb'].objectives['o.talk.guanmiao'], 1)
  assert.equal(rt.state.flags['dlg.guanmiao.done'], true)
  assert.equal(rt.prompt('int.tea.talk').available, true)
  assert.equal(rt.state.quests['main.dayclimb'].stage, 0) // still needs the stamp
})

// ===========================================================================
// 8. Integrated golden path through the C vertical-slice fixture
// ===========================================================================

test('integrated: 山门 → 红门街市 → 送茶 → 日出 completes both quests exactly once', () => {
  const rt = newRuntime()
  const log = recordEvents(rt)
  rt.setTime({ minuteOfDay: 8 * 60, season: 'autumn' })
  rt.setWeather('clear')
  assert.equal(rt.startAutoQuests().ok, true)

  // --- boot: autoStart main quest gives the stamp book ----------------------
  assert.deepEqual(Object.keys(rt.state.quests), ['main.dayclimb'])
  assert.equal(rt.state.quests['main.dayclimb'].status, 'active')
  assert.equal(rt.state.quests['main.dayclimb'].stage, 0)
  assert.equal(rt.state.flags['main.started'], true)
  assert.deepEqual(rt.state.inventory, { 'item.stampbook': 1 })
  assert.equal(rt.state.counters['main.stage.entered'], 1)
  assert.ok(log.some((e) => e.type === 'quest.started' && e.payload.questId === 'main.dayclimb'))
  assert.ok(log.some((e) => e.type === 'item.changed' && e.payload.id === 'item.stampbook'))

  // --- stage 0: talk to the keeper, loop dialogue, leave via choice ---------
  const talk = rt.useInteraction('int.guanmiao.talk')
  assert.equal(talk.ok, true)
  assert.equal(rt.dialogueView().nodeId, 'greet')
  assert.equal(rt.chooseDialogue('ask_way').view.nodeId, 'way')
  assert.equal(rt.advanceDialogue().view.nodeId, 'way_more')
  assert.equal(rt.advanceDialogue().view.nodeId, 'greet')
  assert.equal(rt.chooseDialogue('leave').ended, true)
  assert.equal(rt.dialogueView(), null)
  assert.deepEqual(rt.state.talked, ['npc.guanmiao'])
  assert.equal(rt.state.flags['dlg.guanmiao.done'], true)
  assert.equal(rt.state.counters['talks.guanmiao'], 1)
  assert.equal(rt.state.quests['main.dayclimb'].objectives['o.talk.guanmiao'], 1)
  assert.equal(rt.state.quests['main.dayclimb'].stage, 0)

  // --- optional photo objective, reported by the photo system ----------------
  assert.equal(rt.useInteraction('int.guanmiao.photo').ok, true)
  assert.equal(rt.state.flags['photo.guanmiao.taken'], true)
  assert.equal(rt.notify({ kind: 'photo', target: 'photo.guanmiao' }).ok, true)
  assert.equal(rt.state.quests['main.dayclimb'].objectives['o.photo.guanmiao'], 1)

  // --- first stamp completes stage 0 and enters stage 1 ----------------------
  assert.equal(rt.useInteraction('int.guanmiao.stamp').ok, true)
  assert.deepEqual(rt.state.stamps, ['stamp.guanmiao'])
  assert.ok(rt.state.codex.includes('codex.guanmiao'))
  assert.equal(rt.state.quests['main.dayclimb'].stage, 1)
  assert.equal(rt.state.flags['main.gate.done'], true)
  assert.equal(rt.state.flags['main.market.entered'], true)
  assert.equal(rt.state.flags['side.tea.available'], true)
  assert.equal(rt.useInteraction('int.guanmiao.stamp').reason, 'used')

  // --- hongmen stamp is now available; reach hongmen --------------------------
  assert.equal(rt.prompt('int.hongmen.stamp').available, true)
  assert.equal(rt.useInteraction('int.hongmen.stamp').ok, true)
  assert.ok(rt.state.stamps.includes('stamp.hongmen'))
  assert.equal(rt.notify({ kind: 'reach', target: 'station.hongmen' }).ok, true)
  assert.equal(rt.state.quests['main.dayclimb'].objectives['o.reach.hongmen'], 1)

  // --- tea shop: accept side quest, buy two teas -----------------------------
  assert.equal(rt.prompt('int.tea.talk').available, true)
  assert.equal(rt.useInteraction('int.tea.talk').ok, true)
  assert.equal(rt.dialogueView().nodeId, 'root')
  assert.equal(rt.dialogueView().choices.find((c) => c.id === 'accept_side').available, true)
  assert.equal(rt.chooseDialogue('accept_side').view.nodeId, 'side_offer')
  assert.equal(rt.state.quests['side.tea'].status, 'active')
  assert.equal(rt.state.flags['side.tea.started'], true)
  assert.equal(rt.advanceDialogue().view.nodeId, 'root')

  assert.equal(rt.chooseDialogue('buy_tea').view.nodeId, 'served')
  assert.equal(rt.advanceDialogue().view.nodeId, 'root')
  assert.equal(rt.state.inventory['item.tea'], 1)
  assert.equal(rt.state.quests['main.dayclimb'].objectives['o.collect.tea'], 1)
  assert.equal(rt.state.quests['side.tea'].objectives['o.side.collect.tea'], 1)

  assert.equal(rt.chooseDialogue('buy_tea').view.nodeId, 'served')
  assert.equal(rt.advanceDialogue().view.nodeId, 'root')
  assert.equal(rt.state.inventory['item.tea'], 2)
  assert.equal(rt.state.quests['main.dayclimb'].stage, 2) // reach + 2 tea done
  assert.equal(rt.state.flags['main.market.done'], true)
  assert.equal(rt.state.flags['main.dawn.waiting'], true)
  assert.equal(rt.state.inventory['item.postcard'], 1) // stage.market onComplete reward

  assert.equal(rt.chooseDialogue('leave').ended, true)
  assert.ok(rt.state.talked.includes('npc.tea'))

  // --- side quest: reach yitianmen, deliver tea to the porter ----------------
  assert.equal(rt.notify({ kind: 'reach', target: 'station.yitianmen' }).ok, true)
  assert.equal(rt.prompt('int.porter.talk').available, true)
  assert.equal(rt.useInteraction('int.porter.talk').ok, true)
  assert.equal(rt.dialogueView().nodeId, 'greet')
  assert.equal(rt.dialogueView().choices.find((c) => c.id === 'deliver').available, true)
  assert.equal(rt.chooseDialogue('deliver').view.nodeId, 'received')
  assert.equal(rt.state.inventory['item.tea'], 1)
  assert.equal(rt.state.flags['porter.received'], true)
  assert.equal(rt.advanceDialogue().view.nodeId, 'thanks')
  assert.equal(rt.advanceDialogue().view.nodeId, 'farewell')
  assert.equal(rt.advanceDialogue().ended, true)

  assert.equal(rt.state.quests['side.tea'].stage, 1)
  assert.equal(rt.state.quests['side.tea'].objectives['o.side.talk.porter'], 1)
  assert.equal(rt.state.flags['side.tea.delivered'], true)
  assert.equal(rt.state.inventory['item.postcard'], 2) // main stage1 + side stage0 rewards

  // --- report back to the tea boss: side quest completes ----------------------
  assert.equal(rt.useInteraction('int.tea.talk').ok, true)
  assert.equal(rt.chooseDialogue('leave').ended, true)
  assert.equal(rt.state.quests['side.tea'].status, 'completed')
  assert.equal(rt.state.flags['side.tea.completed'], true)
  assert.equal(rt.state.flags['side.tea.done'], true)
  assert.equal(rt.state.counters['side.tea.completions'], 1)
  assert.ok(rt.state.codex.includes('codex.tea'))
  assert.equal(rt.prompt('int.tea.thanks').available, true)

  // --- conditional thanks dialogue (node conditions true) ---------------------
  assert.equal(rt.useInteraction('int.tea.thanks').ok, true)
  assert.equal(rt.dialogueView().nodeId, 'thanks')
  assert.equal(rt.state.inventory['item.postcard'], 3)
  assert.equal(rt.chooseDialogue('close').ended, true)

  // --- third stamp then the dawn time objective -------------------------------
  assert.equal(rt.useInteraction('int.yitianmen.stamp').ok, true)
  assert.deepEqual(rt.state.stamps, ['stamp.guanmiao', 'stamp.hongmen', 'stamp.yitianmen'])
  assert.ok(rt.state.codex.includes('codex.yitianmen'))
  assert.equal(rt.notify({ kind: 'time', target: '05:30' }).ok, true)

  assert.equal(rt.state.quests['main.dayclimb'].status, 'completed')
  assert.equal(rt.state.flags['main.completed'], true)
  assert.equal(rt.state.counters['main.completions'], 1)
  assert.ok(rt.state.codex.includes('codex.dawn'))
  assert.equal(Object.values(rt.state.quests).filter((q) => q.status === 'active').length, 0)

  // --- end-to-end invariants --------------------------------------------------
  assert.equal(log.filter((e) => e.type === 'quest.completed').length, 2)
  assert.equal(log.filter((e) => e.type === 'quest.stage').length, 3)
  assert.equal(log.filter((e) => e.type === 'stamp.collected').length, 3)
  assert.ok(log.some((e) => e.type === 'quest.completed' && e.payload.questId === 'main.dayclimb'))
  assert.ok(log.some((e) => e.type === 'quest.completed' && e.payload.questId === 'side.tea'))
  assert.deepEqual([...rt.state.talked].sort(), ['npc.guanmiao', 'npc.porter', 'npc.tea'])
  assert.deepEqual(rt.state.inventory, { 'item.stampbook': 1, 'item.tea': 1, 'item.postcard': 3 })
  assert.equal(rt.prompt('int.guanmiao.stamp').available, false) // one-shot stays consumed
  assert.equal(rt.prompt('int.tea.talk').available, true) // repeatable talk remains
})

test('integrated: a mid-quest save snapshot resumes without redoing completed stages', () => {
  const rt = newRuntime()
  rt.setTime({ minuteOfDay: 8 * 60, season: 'autumn' })
  rt.setWeather('clear')
  rt.startAutoQuests()

  rt.useInteraction('int.guanmiao.talk')
  rt.chooseDialogue('leave')
  rt.useInteraction('int.guanmiao.photo')
  rt.notify({ kind: 'photo', target: 'photo.guanmiao' })
  assert.equal(rt.useInteraction('int.guanmiao.stamp').ok, true)
  assert.equal(rt.state.quests['main.dayclimb'].stage, 1)

  const snapshot = rt.snapshotState()
  assert.equal(snapshot.quests['main.dayclimb'].stage, 1)
  const restored = normalizeGameplayState(JSON.parse(JSON.stringify(snapshot)))
  assert.deepEqual(restored, snapshot)

  const resumed = new GameplayRuntime({
    content: fixture(),
    state: restored,
    time: rt.time,
    weather: rt.weather,
  })
  assert.deepEqual(resumed.state, snapshot)
  assert.equal(resumed.dialogueView(), null)
  assert.equal(resumed.prompt('int.guanmiao.stamp').reason, 'used') // once flag persisted
  assert.equal(resumed.prompt('int.tea.talk').available, true) // dlg.guanmiao.done persisted
  assert.equal(resumed.state.quests['main.dayclimb'].objectives['o.photo.guanmiao'], 1)

  resumed.notify({ kind: 'reach', target: 'station.hongmen' })
  assert.equal(resumed.useInteraction('int.tea.talk').ok, true)
  assert.equal(resumed.chooseDialogue('buy_tea').view.nodeId, 'served')
  resumed.advanceDialogue()
  assert.equal(resumed.chooseDialogue('buy_tea').view.nodeId, 'served')
  resumed.advanceDialogue()
  assert.equal(resumed.chooseDialogue('leave').ended, true)
  assert.equal(resumed.state.inventory['item.tea'], 2)
  assert.equal(resumed.state.quests['main.dayclimb'].stage, 2)

  resumed.notify({ kind: 'time', target: '05:30' })
  assert.equal(resumed.state.quests['main.dayclimb'].status, 'completed')
  assert.equal(resumed.state.flags['main.completed'], true)

  // Snapshot isolation: the earlier snapshot was not mutated by the resumed run.
  assert.equal(snapshot.quests['main.dayclimb'].status, 'active')
  assert.equal(snapshot.quests['main.dayclimb'].stage, 1)
  assert.equal(Object.hasOwn(snapshot.inventory, 'item.tea'), false)
  // The original runtime is still at its own (pre-resume) state.
  assert.equal(rt.state.quests['main.dayclimb'].stage, 1)

  // replaceState() = load/reset path in place.
  resumed.replaceState(createGameplayState())
  assert.deepEqual(resumed.state, createGameplayState())
  assert.equal(resumed.dialogueView(), null)
  assert.equal(resumed.elapsedSec, 0)
})

test('dialogue: a next-node effect failure rolls back the choice effects and the cursor', () => {
  const content = fixture()
  content.dialogues.push({
    id: 'dlg.nodefail',
    start: 'start',
    nodes: [
      {
        id: 'start',
        text: '起点',
        choices: [
          { id: 'go', text: '走', effects: [{ type: 'giveItem', id: 'item.tea', count: 1 }], next: 'bad' },
        ],
      },
      { id: 'bad', text: '坏节点', effects: [{ type: 'takeItem', id: 'item.tea', count: 5 }] },
    ],
  })
  const rt = new GameplayRuntime({ content })
  const log = recordEvents(rt)
  assert.equal(rt.startDialogue('dlg.nodefail').ok, true)
  const before = rt.snapshotState()

  const r = rt.chooseDialogue('go')
  assert.equal(r.ok, false)
  assert.ok(r.error.includes('takeItem'))
  assert.deepEqual(rt.state, before) // the good giveItem from the choice was rolled back too
  assert.equal(rt.dialogueView().nodeId, 'start')
  assert.equal(log.some((e) => e.type === 'dialogue.choice'), false)
})

test('GA-10: a rolled-back transaction also restores the dialogue visited diagnostic list', () => {
  const rt = newRuntime()
  assert.equal(rt.startDialogue('dlg.guanmiao').ok, true)
  assert.equal(rt.cancelDialogue().ok, true)
  const before = rt.dialogue.visitedNodes
  assert.deepEqual(before, ['greet'])

  // A transaction that starts a dialogue (mutating visited) and then fails must roll the
  // diagnostic visited list back with the cursor (it used to stay dirty).
  const result = rt.withTx(() => {
    assert.equal(rt.dialogue.start('dlg.tea').ok, true)
    assert.ok(rt.dialogue.visitedNodes.includes('root'))
    throw new Error('boom after visit')
  })
  assert.equal(result.ok, false)
  assert.ok(result.error.includes('boom'))
  assert.deepEqual(rt.dialogue.visitedNodes, before, 'visited list restored by rollback')
  assert.equal(rt.dialogueView(), null)
})

// ===========================================================================
// 9. Static content validation
// ===========================================================================

function errorsOf(mutate) {
  const content = fixture()
  mutate(content)
  return validateGameplayContent(content)
}

function expectError(mutate, needle) {
  const errors = errorsOf(mutate)
  assert.ok(errors.length > 0, 'expected a validation error for: ' + needle)
  assert.ok(
    errors.some((e) => e.includes(needle)),
    'expected "' + needle + '" but got:\n' + errors.join('\n'),
  )
}

test('content validation: fixture is valid; non-object / wrong-shaped top level fails', () => {
  assert.deepEqual(validateGameplayContent(CONTENT), [])
  assert.equal(validateGameplayContent(null).length, 1)
  assert.ok(validateGameplayContent([]).length > 0)
  assert.ok(validateGameplayContent({ quests: 'nope' }).some((e) => e.includes('quests: must be an array')))
  assert.ok(validateGameplayContent({ ...CONTENT, interactoins: [] }).some((e) => e.includes('unknown top-level field')))
})

test('content validation: duplicate ids are rejected across every table', () => {
  expectError((c) => c.items.push(clone(c.items[0])), 'duplicate item id')
  expectError((c) => c.codex.push(clone(c.codex[0])), 'duplicate codex id')
  expectError((c) => c.stamps.push(clone(c.stamps[0])), 'duplicate stamp id')
  expectError((c) => c.quests.push(clone(c.quests[0])), 'duplicate quest id')
  expectError((c) => c.dialogues.push(clone(c.dialogues[0])), 'duplicate dialogue id')
  expectError((c) => c.interactions.push(clone(c.interactions[0])), 'duplicate interaction id')
  expectError((c) => c.dialogues[0].nodes.push(clone(c.dialogues[0].nodes[0])), 'duplicate node id')
  expectError((c) => c.quests[0].stages[0].objectives.push(clone(c.quests[0].stages[0].objectives[0])), 'duplicate objective id')
  expectError((c) => c.quests[0].stages.push(clone(c.quests[0].stages[0])), 'duplicate stage id')
})

test('content validation: dangling dialogue links, conflicts and unreachable nodes', () => {
  expectError((c) => { c.dialogues[0].nodes.find((n) => n.id === 'way').next = 'missing' }, 'unknown node "missing"')
  expectError((c) => { c.dialogues[0].start = 'nope' }, 'unknown start node "nope"')
  expectError((c) => { c.dialogues[0].nodes[0].choices.push({ id: 'dead', text: 'x', next: 'missing' }) }, 'unknown node "missing"')
  expectError((c) => { c.dialogues[0].nodes.find((n) => n.id === 'way').next = 'greet' }, 'unreachable')
  expectError((c) => { c.dialogues[0].nodes[0].next = 'way' }, 'both next and choices')
  expectError((c) => { c.dialogues[0].nodes.find((n) => n.id === 'way').fallback = 'ghost' }, 'unknown node "ghost"')
})

test('content validation: condition/effect tags and references are checked across tables', () => {
  expectError((c) => { c.dialogues[0].nodes[0].choices[0].conditions = [{ type: 'script', source: 'alert(1)' }] }, 'unknown condition type')
  expectError((c) => { c.quests[0].stages[0].objectives[0].kind = 'escape' }, 'must be one of')
  expectError((c) => { c.quests[0].stages[0].onComplete = [{ type: 'giveItem', id: 'item.ghost' }] }, 'unknown item "item.ghost"')
  expectError((c) => { c.quests[0].stages[0].onComplete = [{ type: 'startQuest', questId: 'quest.ghost' }] }, 'unknown quest "quest.ghost"')
  expectError((c) => { c.quests[0].stages[0].onComplete = [{ type: 'setObjective', questId: 'main.dayclimb', objectiveId: 'o.ghost' }] }, 'unknown objective')
  expectError((c) => { c.dialogues[0].nodes[0].choices[0].conditions = [{ type: 'item', id: 'item.ghost' }] }, 'condition references unknown item')
  expectError((c) => { c.dialogues[0].nodes[0].choices[0].conditions = [{ type: 'objective', questId: 'main.dayclimb', objectiveId: 'o.ghost' }] }, 'condition references unknown objective')
  expectError((c) => { c.dialogues[0].nodes[0].choices[0].conditions = [{ type: 'quest', questId: 'main.dayclimb', minStage: 9 }] }, 'out of range')
  expectError((c) => { c.interactions.push({ id: 'int.bad', kind: 'dance', label: 'x' }) }, 'kind: must be one of')
  expectError((c) => { c.interactions[0].dialogue = 'dlg.ghost' }, 'unknown dialogue "dlg.ghost"')
  expectError((c) => { c.stamps[0].codexId = 'codex.ghost' }, 'unknown codex "codex.ghost"')
  expectError((c) => { c.interactions[0].effects = [{ type: 'addStamp', id: 'stamp.ghost' }] }, 'unknown stamp "stamp.ghost"')
  expectError((c) => { c.quests[0].stages[0].onEnter = [{ type: 'openShop' }] }, '.id')
})

test('content validation: malformed shapes and numeric bounds are rejected', () => {
  expectError((c) => { c.quests = 'nope' }, 'quests: must be an array')
  expectError((c) => { c.quests[0].stages = [] }, '.stages: must be a non-empty array')
  expectError((c) => { c.quests[0].autoStart = 'yes' }, '.autoStart')
  expectError((c) => { c.quests[0].stages[0].objectives[0].count = 0 }, '.count')
  expectError((c) => { c.interactions[0].cooldownSec = -5 }, '.cooldownSec')
  expectError((c) => { c.interactions[0].radiusM = 0 }, '.radiusM')
  expectError((c) => { c.dialogues[0].nodes[0].choices[0].conditions = [{ type: 'flag', id: 'x', extra: 1 }] }, 'unknown field')
  expectError((c) => { c.dialogues[0].nodes[0].text = 42 }, '.text: must be a string')
  expectError((c) => { c.items[0].price = -1 }, '.price')
  expectError((c) => { c.quests[0].onStart = [{ type: 'setFlag' }] }, '.id')
})

test('content validation: GameplayRuntime constructor throws GameplayContentError with all errors', () => {
  const content = fixture()
  content.interactions[0].dialogue = 'dlg.ghost'
  content.quests[0].stages[0].objectives[0].kind = 'escape'
  let caught
  try {
    new GameplayRuntime({ content })
  } catch (error) {
    caught = error
  }
  assert.ok(caught instanceof GameplayContentError)
  assert.ok(caught.errors.length >= 2)
  assert.ok(caught.errors.some((e) => e.includes('unknown dialogue')))
  assert.ok(caught.errors.some((e) => e.includes('must be one of')))
  assert.ok(caught.message.includes('Invalid gameplay content'))
})

// ===========================================================================
// 10. Data-driven proof + module surface
// ===========================================================================

test('data-driven: no fixture content ids are hardcoded in src/gameplay', () => {
  const dir = join(ROOT, 'src', 'gameplay')
  const files = readdirSync(dir).filter((f) => f.endsWith('.ts'))
  assert.ok(files.length >= 8)
  assert.ok(files.includes('interaction.ts') && files.includes('dialogue.ts') && files.includes('quests.ts') && files.includes('inventory.ts'))
  const source = files.map((f) => readFileSync(join(dir, f), 'utf8')).join('\n')
  for (const needle of ['main.dayclimb', 'dlg.guanmiao', 'npc.guanmiao', 'stamp.guanmiao', 'int.guanmiao.stamp', 'side.tea', 'item.stampbook']) {
    assert.equal(source.includes(needle), false, 'core must not hardcode content id: ' + needle)
  }
  assert.deepEqual(validateGameplayContent(CONTENT), [])
})

test('runtime: startAutoQuests is idempotent and content owns autoStart', () => {
  const rt = newRuntime()
  assert.equal(Object.keys(rt.state.quests).length, 0) // autoStart is opt-in (option or explicit call)
  assert.equal(rt.startAutoQuests().ok, true)
  assert.equal(rt.state.quests['main.dayclimb'].status, 'active')
  assert.equal(rt.state.counters['main.stage.entered'], 1)

  const again = rt.startAutoQuests()
  assert.equal(again.ok, true)
  assert.equal(again.questChanges.length, 0)
  assert.equal(rt.state.counters['main.stage.entered'], 1)
  assert.equal(rt.state.inventory['item.stampbook'], 1)
})
