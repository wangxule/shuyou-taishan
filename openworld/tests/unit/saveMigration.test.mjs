import test from 'node:test'
import assert from 'node:assert/strict'

import {
  SAVE_VERSION,
  SAVE_FORMAT,
  LEGACY_SAVE_VERSION,
  SAVE_MIGRATIONS,
  SAVE_CHECKSUM_PREFIX,
  newSaveState,
  migrateSave,
  migrateSaveDetailed,
  migrateV1ToV2,
  validateSaveEnvelope,
  validateSaveState,
  buildSaveEnvelope,
  stableStringify,
  hashString64,
  saveStateChecksum,
  createSaveId,
  normalizeSaveState,
  isValidDateString,
} from '../../src/core/saveMigration.ts'
import {
  LEGACY_SAVE_KEY,
  CORRUPT_KEY_PREFIX,
  DEFAULT_SLOT_IDS,
  SaveSlotStore,
  IndexedDbSaveAdapter,
  IndexedDbSaveStore,
  createMemoryStorage,
  createExportBundle,
  serializeExportBundle,
  parseSaveExport,
  parseBackupRing,
  evaluateSlotLoad,
  isValidSlotId,
  slotStorageKey,
} from '../../src/core/saveStore.ts'
import { SaveService } from '../../src/core/saveService.ts'

const NOW = '2026-12-20T02:30:00.000Z'
const clone = (value) => JSON.parse(JSON.stringify(value))
const makeStorage = () => {
  const map = new Map()
  return {
    map,
    storage: {
      getItem: (key) => (map.has(key) ? map.get(key) : null),
      setItem: (key, value) => { map.set(key, value) },
      removeItem: (key) => { map.delete(key) },
    },
  }
}

/** A realistic pre-task-82 (saveVersion 1) payload: all four compat fields + every optional payload. */
function legacyState(overrides = {}) {
  return {
    worldVersion: 'world.v2',
    playtimeSec: 321.5,
    routeId: 'street',
    s: 1876.6,
    flags: { 'flag.intro': true, 'flag.side': false },
    stamps: ['stamp.cslice.guanmiao', 'stamp.cslice.hongmen'],
    inventory: { 'item.cslice.stampbook': 1, 'item.cslice.postcard': 2 },
    quests: {
      'cslice.main.first_seal': { stage: 1, objectives: { talk: 2, stamp: 1 } },
      'cslice.side.tea': { stage: 2, status: 'completed', objectives: { tea: 1 } },
    },
    gameplay: {
      flags: { 'flag.intro': true },
      counters: { 'wallet.coin': 17 },
      inventory: { 'item.cslice.stampbook': 1 },
      stamps: ['stamp.cslice.guanmiao'],
      codex: ['codex.cslice.tea'],
      talked: ['npc.cslice.tea'],
      shops: ['shop.cslice.morning'],
      quests: { 'cslice.main.first_seal': { status: 'active', stage: 1, objectives: { talk: 2 } } },
    },
    timeWeather: { version: 1, clock: { day: 0, minuteOfDay: 480, season: 'spring' }, weather: 'clear', forced: null },
    npcSchedule: {
      version: 1,
      tickCount: 3,
      lastContext: { day: 0, minuteOfDay: 480, season: 'spring', weather: 'clear' },
      npcs: { npc_street_vendor: { activity: 'stall', ruleId: 'stall-morning', transitions: 1, sinceAbsMinute: 480 } },
    },
    ...overrides,
  }
}

function legacyEnvelope(overrides = {}) {
  return {
    saveVersion: 1,
    savedAt: '2026-01-01T00:00:00.000Z',
    reason: 'legacy-e2e',
    state: legacyState(),
    ...overrides,
  }
}

// ===========================================================================
// A. constants + state / checksum helpers
// ===========================================================================

test('constants: SAVE_VERSION 2, legacy 1 and the migration chain covers 1 -> 2', () => {
  assert.equal(SAVE_VERSION, 2)
  assert.equal(LEGACY_SAVE_VERSION, 1)
  assert.equal(SAVE_FORMAT, 'shuyou-ts.save')
  assert.equal(SAVE_CHECKSUM_PREFIX, 'fnv1a64:')
  assert.equal(SAVE_MIGRATIONS[0].from, 1)
  assert.equal(SAVE_MIGRATIONS[0].to, 2)
  assert.equal(SAVE_MIGRATIONS[SAVE_MIGRATIONS.length - 1].to, SAVE_VERSION)
})

test('newSaveState: v2 identity + default legacy-compat fields', () => {
  const s = newSaveState('world.v2')
  assert.equal(s.stateVersion, 2)
  assert.equal(s.revision, 1)
  assert.match(s.saveId, /^save-/)
  assert.ok(!Number.isNaN(Date.parse(s.createdAt)))
  assert.equal(s.worldVersion, 'world.v2')
  assert.equal(s.playtimeSec, 0)
  assert.equal(s.routeId, 'street')
  assert.equal(s.s, 0)
  assert.deepEqual(s.flags, {})
  assert.deepEqual(s.stamps, [])
  assert.deepEqual(s.inventory, {})
  assert.deepEqual(s.quests, {})
  assert.equal(s.gameplay, undefined)
  assert.equal(s.timeWeather, undefined)
  assert.equal(s.npcSchedule, undefined)
  assert.notEqual(newSaveState('world.v2').saveId, newSaveState('world.v2').saveId)
  const fixed = newSaveState('world.v2', { now: NOW, saveId: 'save-fixed' })
  assert.equal(fixed.saveId, 'save-fixed')
  assert.equal(fixed.createdAt, NOW)
})

test('stableStringify + hashString64: deterministic across key order; checksum shape', () => {
  assert.equal(stableStringify({ b: 1, a: [{ y: 2, x: 1 }], c: null }), '{"a":[{"x":1,"y":2}],"b":1,"c":null}')
  assert.equal(stableStringify({ a: 1, b: undefined }), '{"a":1}')
  assert.equal(stableStringify([undefined, 2]), '[null,2]')
  const h = hashString64('abc')
  assert.equal(h.length, 16)
  assert.match(h, /^[0-9a-f]{16}$/)
  assert.equal(hashString64('abc'), h)
  assert.notEqual(hashString64('abd'), h)
  assert.equal(saveStateChecksum({ a: 1 }), SAVE_CHECKSUM_PREFIX + hashString64('{"a":1}'))
  assert.notEqual(saveStateChecksum({ a: 1 }), saveStateChecksum({ a: 2 }))
  assert.match(createSaveId(), /^save-/)
  assert.equal(isValidDateString(NOW), true)
  assert.equal(isValidDateString('not-a-date'), false)
})

// ===========================================================================
// B. buildSaveEnvelope: lineage / revision rules
// ===========================================================================

test('buildSaveEnvelope: fresh state -> valid v2 envelope with checksum and empty migration log', () => {
  const state = newSaveState('world.v2', { now: '2026-12-20T02:00:00.000Z', saveId: 'save-test-1' })
  const env = buildSaveEnvelope(state, { reason: 'unit', savedAt: '2026-12-20T02:01:00.000Z', now: '2026-12-20T02:01:00.000Z' })
  assert.equal(env.saveVersion, 2)
  assert.equal(env.schema, SAVE_FORMAT)
  assert.equal(env.reason, 'unit')
  assert.equal(env.savedAt, '2026-12-20T02:01:00.000Z')
  assert.equal(env.state.saveId, 'save-test-1')
  assert.equal(env.state.revision, 1)
  assert.equal(env.checksum, saveStateChecksum(env.state))
  assert.deepEqual(env.migrations, [])
  assert.equal(validateSaveEnvelope(env).ok, true)
  assert.equal(validateSaveEnvelope(JSON.parse(JSON.stringify(env))).ok, true)
})

test('buildSaveEnvelope: same saveId continues the lineage (revision + 1, createdAt kept)', () => {
  const s0 = newSaveState('world.v2', { now: '2026-12-20T01:00:00.000Z', saveId: 'save-lineage' })
  const e1 = buildSaveEnvelope(s0, { reason: 'a', now: '2026-12-20T01:00:00.000Z' })
  const s1 = clone(e1.state)
  s1.s = 500
  const e2 = buildSaveEnvelope(s1, { reason: 'b', now: '2026-12-20T01:01:00.000Z', previous: e1 })
  assert.equal(e2.state.saveId, 'save-lineage')
  assert.equal(e2.state.revision, 2)
  assert.equal(e2.state.createdAt, '2026-12-20T01:00:00.000Z')
  assert.equal(e2.state.s, 500)
  assert.equal(e2.savedAt, '2026-12-20T01:01:00.000Z')
  const e3 = buildSaveEnvelope(e2.state, { previous: e2, now: '2026-12-20T01:02:00.000Z' })
  assert.equal(e3.state.revision, 3)
})

test('buildSaveEnvelope: a different saveId starts a new lineage; revision is max(prev, incoming) + 1', () => {
  const e1 = buildSaveEnvelope(newSaveState('world.v2', { saveId: 'save-a', now: NOW }), { now: NOW })
  const other = newSaveState('world.v2', { saveId: 'save-b', now: NOW })
  other.s = 10
  const e2 = buildSaveEnvelope(other, { previous: e1, now: NOW })
  assert.equal(e2.state.saveId, 'save-b')
  assert.equal(e2.state.revision, 1)
  const e3 = buildSaveEnvelope({ ...other, saveId: 'save-a', revision: 7 }, { previous: e1, now: NOW })
  assert.equal(e3.state.revision, 8, 'max(prev.revision, incoming.revision) + 1')
})

test('buildSaveEnvelope: missing saveId adopts the previous lineage of the slot', () => {
  const e1 = buildSaveEnvelope(newSaveState('world.v2', { saveId: 'save-adopt', now: NOW }), { now: NOW })
  const plain = { worldVersion: 'world.v2', playtimeSec: 5, routeId: 'street', s: 3, flags: {}, stamps: [], inventory: {}, quests: {} }
  const e2 = buildSaveEnvelope(plain, { previous: e1, now: NOW })
  assert.equal(e2.state.saveId, 'save-adopt')
  assert.equal(e2.state.revision, 2)
  assert.equal(e2.state.createdAt, e1.state.createdAt)
})

test('buildSaveEnvelope: previous migration log is carried over on the same lineage', () => {
  const migrated = migrateSaveDetailed(legacyEnvelope(), { now: '2026-12-20T03:00:00.000Z' })
  assert.equal(migrated.ok, true)
  const e1 = migrated.envelope
  assert.equal(e1.migrations.length, 1)
  assert.equal(e1.migrations[0].from, 1)
  const e2 = buildSaveEnvelope(e1.state, { previous: e1, now: '2026-12-20T03:01:00.000Z', reason: 'resave' })
  assert.deepEqual(e2.migrations, e1.migrations)
  assert.equal(e2.state.revision, 2)
  assert.equal(e2.state.saveId, e1.state.saveId)
  // a different lineage does not inherit the old migration log
  const e3 = buildSaveEnvelope(newSaveState('world.v2', { saveId: 'save-other', now: NOW }), { previous: e1, now: NOW })
  assert.deepEqual(e3.migrations, [])
})

test('buildSaveEnvelope: accepts a legacy-shaped state (adds identity) and keeps unknown fields', () => {
  const plain = { worldVersion: 'world.v2', playtimeSec: 8, routeId: 'street', s: 12, flags: { a: true }, stamps: ['st'], inventory: { i: 1 }, quests: {}, npcPopulation: { cast: 3 } }
  const env = buildSaveEnvelope(plain, { reason: 'plain', now: NOW })
  assert.equal(env.saveVersion, 2)
  assert.equal(env.state.stateVersion, 2)
  assert.equal(env.state.revision, 1)
  assert.match(env.state.saveId, /^save-/)
  assert.equal(env.state.s, 12)
  assert.deepEqual(env.state.npcPopulation, { cast: 3 })
  assert.equal(validateSaveEnvelope(env).ok, true)
})

test('buildSaveEnvelope: rejects a non-object state', () => {
  assert.throws(() => buildSaveEnvelope(null), /expected an object/)
  assert.throws(() => buildSaveEnvelope('nope'), /expected an object/)
  assert.throws(() => buildSaveEnvelope([]), /expected an object/)
})

// ===========================================================================
// C. v1 -> v2 migration
// ===========================================================================

test('migrateSaveDetailed: v1 -> v2 preserves every legacy field + optional payloads', () => {
  const input = legacyEnvelope()
  const before = clone(input)
  const result = migrateSaveDetailed(input, { now: NOW })
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.fromVersion, 1)
  assert.equal(result.migrated, true)
  const env = result.envelope
  assert.equal(env.saveVersion, 2)
  assert.equal(env.schema, SAVE_FORMAT)
  assert.equal(env.savedAt, input.savedAt)
  assert.equal(env.reason, 'legacy-e2e')
  assert.equal(env.state.stateVersion, 2)
  assert.match(env.state.saveId, /^legacy-[0-9a-f]{16}$/)
  assert.equal(env.state.createdAt, '2026-01-01T00:00:00.000Z')
  assert.equal(env.state.revision, 1)
  assert.equal(env.state.worldVersion, 'world.v2')
  assert.equal(env.state.playtimeSec, 321.5)
  assert.equal(env.state.routeId, 'street')
  assert.equal(env.state.s, 1876.6)
  assert.deepEqual(env.state.flags, input.state.flags)
  assert.deepEqual(env.state.stamps, input.state.stamps)
  assert.deepEqual(env.state.inventory, input.state.inventory)
  assert.deepEqual(env.state.quests, input.state.quests)
  assert.equal(env.state.quests['cslice.side.tea'].status, 'completed')
  assert.deepEqual(env.state.gameplay, input.state.gameplay)
  assert.deepEqual(env.state.timeWeather, input.state.timeWeather)
  assert.deepEqual(env.state.npcSchedule, input.state.npcSchedule)
  assert.deepEqual(env.migrations, [{ from: 1, to: 2, at: NOW }])
  assert.equal(env.checksum, saveStateChecksum(env.state))
  assert.equal(validateSaveEnvelope(env).ok, true)
  assert.deepEqual(input, before, 'migration never mutates its input')
  assert.equal(migrateSave(input, { now: NOW }).state.saveId, env.state.saveId)
})

test('v1 migration: optional payloads are deep-cloned, not aliased to the input', () => {
  const input = legacyEnvelope()
  const env = migrateSave(input, { now: NOW })
  assert.notEqual(env.state.gameplay, input.state.gameplay)
  assert.notEqual(env.state.timeWeather, input.state.timeWeather)
  assert.notEqual(env.state.npcSchedule, input.state.npcSchedule)
  env.state.gameplay.counters['wallet.coin'] = 99
  assert.equal(input.state.gameplay.counters['wallet.coin'], 17)
})

test('v1 migration: deterministic legacy saveId for identical payloads', () => {
  const a = migrateSave(legacyEnvelope(), { now: NOW })
  const b = migrateSave(legacyEnvelope(), { now: '2027-01-01T00:00:00.000Z' })
  assert.equal(a.state.saveId, b.state.saveId)
  const changedState = legacyEnvelope()
  changedState.state.s = 1
  assert.notEqual(a.state.saveId, migrateSave(changedState, { now: NOW }).state.saveId)
  assert.notEqual(a.state.saveId, migrateSave(legacyEnvelope({ savedAt: '2025-01-01T00:00:00.000Z' }), { now: NOW }).state.saveId)
  const explicit = migrateSaveDetailed(legacyEnvelope(), { now: NOW, saveId: 'save-forced' })
  assert.equal(explicit.envelope.state.saveId, 'save-forced')
})

test('v1 migration: missing fields get old newSaveState defaults; optional payloads stay absent', () => {
  const res = migrateSaveDetailed({ saveVersion: 1, state: {} }, { now: NOW })
  assert.equal(res.ok, true)
  const s = res.envelope.state
  assert.equal(s.worldVersion, 'world.v2')
  assert.equal(s.routeId, 'street')
  assert.equal(s.playtimeSec, 0)
  assert.equal(s.s, 0)
  assert.deepEqual(s.flags, {})
  assert.deepEqual(s.stamps, [])
  assert.deepEqual(s.inventory, {})
  assert.deepEqual(s.quests, {})
  assert.equal(s.gameplay, undefined)
  assert.equal(s.timeWeather, undefined)
  assert.equal(s.npcSchedule, undefined)
  assert.equal(res.envelope.savedAt, '1970-01-01T00:00:00.000Z')
  assert.equal(res.envelope.reason, 'unknown')
  assert.ok(res.warnings.some((w) => w.includes('savedAt')))
})

test('v1 migration: canonicalises stamps/numbers and drops invalid entries with warnings', () => {
  const state = {
    worldVersion: 'world.v2',
    playtimeSec: -5,
    routeId: 'street',
    s: Number.NaN,
    flags: { ok: true, bad: 'yes', n: 0 },
    stamps: ['b', 'a', 'b', 7, '', null, 'a'],
    inventory: { good: 2, bad: 'x', neg: -1 },
    quests: {
      q1: { stage: 1.9, objectives: { a: 2, b: 'x' }, status: 'active' },
      q2: { stage: -3, objectives: null },
      q3: 'junk',
    },
    extraThing: { keep: [1, 2, 3] },
  }
  const res = migrateSaveDetailed({ saveVersion: 1, savedAt: '2026-01-01T00:00:00.000Z', reason: 'loose', state }, { now: NOW })
  assert.equal(res.ok, true, res.ok ? '' : res.errors.join(' | '))
  const s = res.envelope.state
  assert.deepEqual(s.stamps, ['b', 'a'])
  assert.equal(s.playtimeSec, 0)
  assert.equal(s.s, 0)
  assert.deepEqual(s.flags, { ok: true })
  assert.deepEqual(s.inventory, { good: 2, neg: -1 })
  assert.deepEqual(s.quests.q1, { stage: 1, objectives: { a: 2 }, status: 'active' })
  assert.deepEqual(s.quests.q2, { stage: 0, objectives: {} })
  assert.equal(s.quests.q3, undefined)
  assert.deepEqual(s.extraThing, { keep: [1, 2, 3] })
  assert.ok(res.warnings.some((w) => w.includes('duplicate')))
  assert.ok(res.warnings.some((w) => w.includes('playtimeSec')))
  assert.ok(res.warnings.some((w) => w.includes('state.flags.bad')))
  assert.equal(validateSaveEnvelope(res.envelope).ok, true)
})

test('v1 migration: a state already carrying v2 identity keeps saveId/createdAt/revision', () => {
  const s = newSaveState('world.v2', { now: '2026-11-11T11:11:11.000Z', saveId: 'save-already-v2' })
  const res = migrateSaveDetailed({ saveVersion: 1, savedAt: '2026-01-01T00:00:00.000Z', reason: 'weird', state: s }, { now: NOW })
  assert.equal(res.ok, true)
  assert.equal(res.envelope.state.saveId, 'save-already-v2')
  assert.equal(res.envelope.state.createdAt, '2026-11-11T11:11:11.000Z')
  assert.equal(res.envelope.state.revision, 1)
})

test('v1 migration: invalid/missing savedAt or reason falls back with warnings', () => {
  const a = migrateSaveDetailed({ saveVersion: 1, savedAt: 'not-a-date', reason: 7, state: {} }, { now: NOW })
  assert.equal(a.ok, true)
  assert.equal(a.envelope.savedAt, '1970-01-01T00:00:00.000Z')
  assert.equal(a.envelope.reason, 'unknown')
  assert.ok(a.warnings.some((w) => w.includes('savedAt')))
  const b = migrateSaveDetailed({ saveVersion: 1, state: {} }, { now: NOW })
  assert.equal(b.envelope.savedAt, '1970-01-01T00:00:00.000Z')
})

test('v1 migration: corrupt/malformed v1 is rejected with errors (no throw)', () => {
  for (const bad of [{ saveVersion: 1 }, { saveVersion: 1, state: null }, { saveVersion: 1, state: 'oops' }, { saveVersion: 1, state: [] }]) {
    const res = migrateSaveDetailed(bad, { now: NOW })
    assert.equal(res.ok, false)
    assert.ok(res.errors.length > 0)
    assert.equal(migrateSave(bad), null)
  }
  const r = migrateSaveDetailed({ saveVersion: 1, state: 'oops' })
  assert.ok(r.errors.some((e) => e.includes('state: expected an object')))
})

test('v1 migration: malformed optional payload is dropped with a warning, not fatal', () => {
  const input = legacyEnvelope()
  input.state.timeWeather = 'junk'
  input.state.npcSchedule = 5
  const res = migrateSaveDetailed(input, { now: NOW })
  assert.equal(res.ok, true)
  assert.equal(res.envelope.state.timeWeather, undefined)
  assert.equal(res.envelope.state.npcSchedule, undefined)
  assert.deepEqual(res.envelope.state.gameplay, input.state.gameplay)
  assert.ok(res.warnings.filter((w) => w.includes('timeWeather')).length >= 1)
  assert.ok(res.warnings.filter((w) => w.includes('npcSchedule')).length >= 1)
})

test('migrateV1ToV2: returns an envelope only for v1 input; v2 passes through validated', () => {
  assert.equal(migrateV1ToV2(legacyEnvelope(), { now: NOW }).saveVersion, 2)
  const v2 = buildSaveEnvelope(newSaveState('world.v2', { now: NOW }), { now: NOW })
  assert.equal(migrateV1ToV2(v2), null)
  const before = JSON.stringify(v2)
  const res = migrateSaveDetailed(v2, { now: '2030-01-01T00:00:00.000Z' })
  assert.equal(res.ok, true)
  assert.equal(res.fromVersion, 2)
  assert.equal(res.migrated, false)
  assert.deepEqual(res.envelope, v2)
  assert.equal(JSON.stringify(v2), before, 'input not mutated')
  res.envelope.state.s = 42
  assert.equal(v2.state.s, 0, 'returned envelope is a clone')
})

test('unsupported versions: future / missing / non-integer saveVersion are reported; JSON strings accepted', () => {
  const future = migrateSaveDetailed({ saveVersion: 99, state: {} })
  assert.equal(future.ok, false)
  assert.ok(future.errors.some((e) => e.includes('future version 99')))
  assert.equal(migrateSave({ saveVersion: 99, state: {} }), null)
  for (const version of [undefined, null, '2', 1.5, 0, -1]) {
    const r = migrateSaveDetailed({ saveVersion: version, state: {} })
    assert.equal(r.ok, false, 'version ' + String(version))
  }
  assert.equal(migrateSaveDetailed('{not json').ok, false)
  const parsed = migrateSaveDetailed(JSON.stringify(legacyEnvelope()), { now: NOW })
  assert.equal(parsed.ok, true)
  assert.equal(parsed.fromVersion, 1)
})

// ===========================================================================
// D. validation
// ===========================================================================

test('validateSaveEnvelope: checksum catches state tampering', () => {
  const env = buildSaveEnvelope(newSaveState('world.v2', { now: NOW }), { now: NOW })
  env.state.s = 12345
  const res = validateSaveEnvelope(env)
  assert.equal(res.ok, false)
  assert.ok(res.errors.some((e) => e.includes('checksum: mismatch')))
  assert.equal(migrateSaveDetailed(env).ok, false)
})

test('validateSaveEnvelope: missing / malformed checksum errors', () => {
  const env = buildSaveEnvelope(newSaveState('world.v2', { now: NOW }), { now: NOW })
  const missing = { ...env }
  delete missing.checksum
  assert.ok(validateSaveEnvelope(missing).errors.some((e) => e.includes('checksum')))
  assert.ok(validateSaveEnvelope({ ...env, checksum: 'abc' }).errors.some((e) => e.includes('checksum')))
})

test('validateSaveEnvelope: envelope shape errors are itemised', () => {
  const env = buildSaveEnvelope(newSaveState('world.v2', { now: NOW }), { now: NOW })
  const res = validateSaveEnvelope({ ...env, saveVersion: 1, schema: 'x', savedAt: 'nope', reason: 3 })
  assert.equal(res.ok, false)
  const text = res.errors.join('\n')
  assert.match(text, /saveVersion: expected 2/)
  assert.match(text, /schema: expected "shuyou-ts\.save"/)
  assert.match(text, /savedAt:/)
  assert.match(text, /reason:/)
  assert.equal(validateSaveEnvelope(null).ok, false)
  assert.equal(validateSaveEnvelope('nope').ok, false)
})

test('validateSaveState: field-level errors for invalid v2 states', () => {
  const base = newSaveState('world.v2', { now: NOW })
  const cases = [
    [{ ...base, stateVersion: 1 }, 'state.stateVersion'],
    [{ ...base, saveId: '' }, 'state.saveId'],
    [{ ...base, createdAt: 'nope' }, 'state.createdAt'],
    [{ ...base, revision: 0 }, 'state.revision'],
    [{ ...base, playtimeSec: -1 }, 'state.playtimeSec'],
    [{ ...base, s: 'far' }, 'state.s'],
    [{ ...base, flags: [] }, 'state.flags'],
    [{ ...base, flags: { a: 'yes' } }, 'state.flags.a'],
    [{ ...base, stamps: [1, 'ok'] }, 'state.stamps'],
    [{ ...base, stamps: 'nope' }, 'state.stamps'],
    [{ ...base, inventory: { x: 'many' } }, 'state.inventory.x'],
    [{ ...base, quests: { q: { stage: 'x', objectives: {} } } }, 'state.quests.q.stage'],
    [{ ...base, quests: { q: { stage: 1, objectives: null } } }, 'state.quests.q.objectives'],
    [{ ...base, quests: { q: 'bad' } }, 'state.quests.q'],
    [{ ...base, timeWeather: 'bad' }, 'state.timeWeather'],
  ]
  for (const [state, needle] of cases) {
    const res = validateSaveState(state)
    assert.equal(res.ok, false, 'expected invalid: ' + needle)
    assert.ok(res.errors.join(' | ').includes(needle), 'missing ' + needle + ' in ' + res.errors.join(' | '))
  }
  assert.equal(validateSaveState(base).ok, true)
  assert.equal(validateSaveState({ ...base, futureField: { anything: [1] } }).ok, true)
})

test('validateSaveState: duplicate stamps is a warning, not an error', () => {
  const base = { ...newSaveState('world.v2', { now: NOW }), stamps: ['a', 'a'] }
  const res = validateSaveState(base)
  assert.equal(res.ok, true)
  assert.ok(res.warnings.some((w) => w.includes('duplicate')))
})

test('validateSaveEnvelope: migration chain must be contiguous and end at v2', () => {
  const env = buildSaveEnvelope(newSaveState('world.v2', { now: NOW }), { now: NOW })
  assert.equal(validateSaveEnvelope({ ...env, migrations: [{ from: 1, to: 2, at: NOW }] }).ok, true)
  assert.equal(validateSaveEnvelope({ ...env, migrations: [{ from: 1, to: 3, at: NOW }] }).ok, false)
  assert.equal(validateSaveEnvelope({ ...env, migrations: [{ from: 1, to: 2, at: NOW }, { from: 3, to: 2, at: NOW }] }).ok, false)
  assert.equal(validateSaveEnvelope({ ...env, migrations: 'nope' }).ok, false)
})

test('normalizeSaveState: direct helper fills v2 identity and reports null for non-objects', () => {
  assert.equal(normalizeSaveState('x', { now: NOW }), null)
  const out = normalizeSaveState({ s: 5 }, { now: NOW, fallbackSaveId: 'save-norm' })
  assert.equal(out.state.stateVersion, 2)
  assert.equal(out.state.saveId, 'save-norm')
  assert.equal(out.state.s, 5)
  assert.equal(out.state.worldVersion, 'world.v2')
  assert.ok(Array.isArray(out.warnings))
})

// ===========================================================================
// E. SaveService: legacy localStorage key, migration on load, backup, quota
// ===========================================================================

test('SaveService: fresh load null; save writes a v2 envelope at the legacy key; load round-trips', () => {
  const { map, storage } = makeStorage()
  const svc = new SaveService(storage)
  assert.equal(svc.load(), null)
  const state = newSaveState('world.v2', { now: NOW, saveId: 'save-svc-1' })
  state.stamps.push('stamp.01')
  state.flags.sampleFlag = true
  state.s = 42
  const saved = svc.save(state, 'unit-test')
  assert.equal(saved.saveVersion, 2)
  assert.equal(saved.reason, 'unit-test')
  const raw = JSON.parse(map.get(LEGACY_SAVE_KEY))
  assert.equal(raw.saveVersion, 2)
  assert.equal(raw.state.stateVersion, 2)
  assert.deepEqual(raw.state.stamps, ['stamp.01'])
  assert.equal(raw.state.flags.sampleFlag, true)
  assert.equal(raw.state.s, 42)
  const loaded = svc.load()
  assert.equal(loaded.saveVersion, 2)
  assert.equal(loaded.reason, 'unit-test')
  assert.equal(loaded.state.saveId, 'save-svc-1')
  assert.deepEqual(loaded.state.stamps, ['stamp.01'])
  assert.equal(svc.lastError, null)
})

test('SaveService: legacy v1 at localStorage key auto-migrates on load and is written back as v2', () => {
  const { map, storage } = makeStorage()
  map.set(LEGACY_SAVE_KEY, JSON.stringify(legacyEnvelope()))
  const svc = new SaveService(storage)
  const loaded = svc.load()
  assert.equal(loaded.saveVersion, 2)
  assert.equal(loaded.state.stateVersion, 2)
  assert.deepEqual(loaded.state.stamps, legacyState().stamps)
  assert.deepEqual(loaded.state.gameplay, legacyState().gameplay)
  assert.equal(loaded.migrations[0].from, 1)
  const healed = JSON.parse(map.get(LEGACY_SAVE_KEY))
  assert.equal(healed.saveVersion, 2)
  assert.equal(healed.state.saveId, loaded.state.saveId)
  const again = svc.load()
  assert.equal(again.state.saveId, loaded.state.saveId)
  assert.deepEqual(again.migrations, loaded.migrations)
  const next = svc.save(loaded.state, 'after-migration')
  assert.equal(next.state.revision, 2)
  assert.equal(next.state.saveId, loaded.state.saveId)
  assert.equal(next.migrations[0].from, 1)
  const raw = JSON.parse(map.get(LEGACY_SAVE_KEY))
  assert.equal(raw.state.revision, 2)
})

test('SaveService: load({heal:false}) returns the migrated envelope without touching storage', () => {
  const { map, storage } = makeStorage()
  const v1raw = JSON.stringify(legacyEnvelope())
  map.set(LEGACY_SAVE_KEY, v1raw)
  const svc = new SaveService(storage)
  const env = svc.load({ heal: false })
  assert.equal(env.saveVersion, 2)
  assert.equal(map.get(LEGACY_SAVE_KEY), v1raw)
  assert.equal(svc.load().saveVersion, 2)
  assert.equal(JSON.parse(map.get(LEGACY_SAVE_KEY)).saveVersion, 2)
})

test('SaveService: repeated saves keep lineage, bump revision and update savedAt/reason', () => {
  const { storage } = makeStorage()
  const svc = new SaveService(storage)
  const s = newSaveState('world.v2', { now: NOW, saveId: 'save-rev' })
  const e1 = svc.save(s, 'first')
  s.s = 10
  const e2 = svc.save(s, 'second')
  assert.equal(e1.state.revision, 1)
  assert.equal(e2.state.revision, 2)
  assert.equal(e2.state.saveId, 'save-rev')
  assert.equal(e2.state.s, 10)
  assert.equal(e2.reason, 'second')
  assert.equal(e1.state.revision, 1, 'first envelope was not mutated')
  const e3 = svc.save(svc.load().state, 'third')
  assert.equal(e3.state.revision, 3)
})

test('SaveService.save: does not mutate the caller state object', () => {
  const { storage } = makeStorage()
  const svc = new SaveService(storage)
  const s = newSaveState('world.v2', { now: NOW, saveId: 'save-immut' })
  svc.save(s, 'one')
  const snapshot = JSON.stringify(s)
  svc.save(s, 'two')
  assert.equal(JSON.stringify(s), snapshot)
  assert.equal(s.revision, 1)
})

test('SaveService.load: corrupt main falls back to the newest valid backup and heals the slot', () => {
  const { map, storage } = makeStorage()
  const svc = new SaveService(storage)
  const s = newSaveState('world.v2', { now: NOW, saveId: 'save-recover' })
  s.s = 100
  svc.save(s, 'rev-one')
  s.s = 200
  svc.save(s, 'rev-two')
  map.set(LEGACY_SAVE_KEY, '{"saveVersion":2,"state":')
  const loaded = svc.load()
  assert.ok(loaded)
  assert.equal(loaded.reason, 'rev-one')
  assert.equal(loaded.state.s, 100)
  assert.ok(svc.lastLoadWarnings.some((w) => w.includes('backup')))
  assert.equal(JSON.parse(map.get(LEGACY_SAVE_KEY)).state.s, 100)
  assert.ok(map.get(CORRUPT_KEY_PREFIX + 'auto').includes('saveVersion'))
  assert.equal(svc.load().state.s, 100)
})

test('SaveService.load: corrupt main without backup returns null, sets lastError, does NOT clear storage', () => {
  const { map, storage } = makeStorage()
  const raw = '{"saveVersion":2,"bad":true}'
  map.set(LEGACY_SAVE_KEY, raw)
  const svc = new SaveService(storage)
  assert.equal(svc.load(), null)
  assert.ok(svc.lastError && svc.lastError.length > 0)
  assert.equal(map.get(LEGACY_SAVE_KEY), raw)
})

test('SaveService.save: quota failure returns null, reports the error and keeps the previous save', () => {
  const { map, storage } = makeStorage()
  const svc = new SaveService(storage)
  const s = newSaveState('world.v2', { now: NOW, saveId: 'save-quota' })
  s.s = 1
  assert.ok(svc.save(s, 'ok-save'))
  const rawBefore = map.get(LEGACY_SAVE_KEY)
  const quotaStorage = {
    getItem: storage.getItem,
    removeItem: storage.removeItem,
    setItem: (key, value) => {
      if (!key.includes('.backup.')) {
        const error = new Error('quota exceeded')
        error.name = 'QuotaExceededError'
        throw error
      }
      storage.setItem(key, value)
    },
  }
  const svc2 = new SaveService(quotaStorage)
  s.s = 2
  const failed = svc2.save(s, 'quota-fail')
  assert.equal(failed, null)
  assert.match(svc2.lastError, /storage write failed|QuotaExceededError/i)
  assert.equal(map.get(LEGACY_SAVE_KEY), rawBefore)
  assert.equal(svc2.load().state.s, 1)
})

test('SaveService: null storage is a safe no-op (no throw)', () => {
  const svc = new SaveService(null)
  assert.equal(svc.save(newSaveState('world.v2'), 'x'), null)
  assert.equal(svc.load(), null)
  assert.deepEqual(svc.listSlots(), [])
  assert.equal(svc.exportSave(), null)
  svc.clear()
  assert.equal(svc.lastError, 'storage unavailable')
})

test('SaveService: manual slots are independent from the auto save/load', () => {
  const { storage } = makeStorage()
  const svc = new SaveService(storage)
  const a = newSaveState('world.v2', { now: NOW, saveId: 'save-auto' })
  a.s = 1
  const b = newSaveState('world.v2', { now: NOW, saveId: 'save-slot1' })
  b.s = 2
  assert.ok(svc.save(a, 'auto-save'))
  const slotEnv = svc.saveSlot('slot-1', b, 'slot-save')
  assert.equal(slotEnv.state.saveId, 'save-slot1')
  const slots = svc.listSlots()
  assert.equal(slots.length, 4)
  assert.equal(slots.find((x) => x.slotId === 'auto').s, 1)
  assert.equal(slots.find((x) => x.slotId === 'slot-1').s, 2)
  assert.equal(slots.find((x) => x.slotId === 'slot-2').isEmpty, true)
  assert.equal(svc.loadSlot('slot-1').state.s, 2)
  assert.equal(svc.load().state.s, 1)
  assert.equal(svc.deleteSlot('slot-1'), true)
  assert.equal(svc.loadSlot('slot-1'), null)
  assert.equal(svc.load().state.s, 1, 'deleting slot-1 leaves auto intact')
})

test('SaveService: exportSave/importSave JSON round-trips state and metadata', () => {
  const { storage } = makeStorage()
  const svc = new SaveService(storage)
  const s = newSaveState('world.v2', { now: NOW, saveId: 'save-export' })
  s.s = 77
  s.stamps.push('stamp.x')
  svc.save(s, 'export-me')
  const json = svc.exportSave({ exportedAt: NOW })
  assert.ok(json)
  const bundle = JSON.parse(json)
  assert.equal(bundle.format, 'shuyou-ts.save.export')
  assert.equal(bundle.exportVersion, 1)
  assert.equal(bundle.slotId, 'auto')
  assert.equal(bundle.save.saveVersion, 2)
  const other = makeStorage()
  const svc2 = new SaveService(other.storage)
  const res = svc2.importSave(json)
  assert.equal(res.ok, true)
  assert.equal(res.fromVersion, 2)
  assert.equal(res.migrated, false)
  assert.equal(svc2.load().state.s, 77)
  assert.deepEqual(svc2.load().state.stamps, ['stamp.x'])
  assert.equal(svc2.load().state.saveId, 'save-export')
})

test('SaveService: listBackups + restoreBackup roll back the auto slot by one revision', () => {
  const { storage } = makeStorage()
  const svc = new SaveService(storage)
  const s = newSaveState('world.v2', { now: NOW, saveId: 'save-backup' })
  s.s = 1
  svc.save(s, 'one')
  s.s = 2
  svc.save(s, 'two')
  s.s = 3
  svc.save(s, 'three')
  const backups = svc.listBackups()
  assert.equal(backups.length, 2)
  assert.equal(backups[0].revision, 2)
  assert.equal(backups[0].reason, 'two')
  assert.equal(backups[1].revision, 1)
  assert.equal(backups.every((b) => b.valid), true)
  const restored = svc.restoreBackup('auto', 1)
  assert.equal(restored.reason, 'one')
  assert.equal(restored.state.s, 1)
  assert.equal(svc.load().state.s, 1)
})

test('SaveService.clear removes only the auto slot and its backups', () => {
  const { storage } = makeStorage()
  const svc = new SaveService(storage)
  const s = newSaveState('world.v2', { now: NOW, saveId: 'save-clear' })
  s.s = 1
  svc.save(s, 'one')
  s.s = 2
  svc.save(s, 'two')
  const other = newSaveState('world.v2', { now: NOW, saveId: 'save-clear-manual' })
  other.s = 2
  svc.saveSlot('slot-1', other, 'manual')
  assert.ok(svc.listBackups().length > 0)
  svc.clear()
  assert.equal(svc.load(), null)
  assert.equal(svc.loadSlot('slot-1').state.s, 2)
  assert.equal(svc.listBackups().length, 0)
})

test('SaveService.save: accepts a legacy-shaped state and adds v2 identity (then continues its lineage)', () => {
  const { storage } = makeStorage()
  const svc = new SaveService(storage)
  const plain = { worldVersion: 'world.v2', playtimeSec: 8, routeId: 'street', s: 12, flags: { a: true }, stamps: ['st'], inventory: { i: 1 }, quests: {} }
  const env = svc.save(plain, 'plain')
  assert.equal(env.saveVersion, 2)
  assert.equal(env.state.stateVersion, 2)
  assert.equal(env.state.revision, 1)
  assert.ok(env.state.saveId)
  assert.equal(svc.load().state.s, 12)
  const env2 = svc.save(plain, 'plain2')
  assert.equal(env2.state.saveId, env.state.saveId, 'no-saveId state adopts the slot lineage')
  assert.equal(env2.state.revision, 2)
})

// ===========================================================================
// F. SaveSlotStore: multi-slot, backups, export/import
// ===========================================================================

test('SaveSlotStore: defaults expose auto + slot-1..3 as empty summaries', () => {
  const store = new SaveSlotStore(createMemoryStorage(), { now: () => NOW })
  const slots = store.listSlots()
  assert.deepEqual(slots.map((s) => s.slotId), [...DEFAULT_SLOT_IDS])
  assert.equal(slots.every((s) => s.isEmpty && !s.valid), true)
  assert.equal(store.loadSlot('slot-2').isEmpty, true)
  assert.equal(store.loadSlot('slot-2').ok, false)
  assert.equal(store.loadSlot('slot-2').envelope, null)
})

test('SaveSlotStore: summary carries savedAt/reason/s/playtime/revision/bytes', () => {
  const store = new SaveSlotStore(createMemoryStorage(), { now: () => NOW })
  const s = newSaveState('world.v2', { now: '2026-12-01T00:00:00.000Z', saveId: 'save-sum' })
  s.s = 123.5
  s.playtimeSec = 77
  s.gameplay = { any: true }
  const res = store.saveSlot('slot-1', s, { reason: 'summary' })
  assert.equal(res.ok, true)
  assert.equal(res.backedUp, false)
  assert.ok(res.bytes > 0)
  const sum = store.listSlots().find((x) => x.slotId === 'slot-1')
  assert.equal(sum.isEmpty, false)
  assert.equal(sum.valid, true)
  assert.equal(sum.reason, 'summary')
  assert.equal(sum.s, 123.5)
  assert.equal(sum.playtimeSec, 77)
  assert.equal(sum.revision, 1)
  assert.equal(sum.saveVersion, 2)
  assert.equal(sum.hasGameplay, true)
  assert.equal(sum.savedAt, NOW)
  assert.equal(sum.bytes, res.bytes)
})

test('SaveSlotStore: slots are isolated (auto, slot-1, slot-2)', () => {
  const store = new SaveSlotStore(createMemoryStorage(), { now: () => NOW })
  for (const [id, sVal] of [['auto', 1], ['slot-1', 2], ['slot-2', 3]]) {
    const st = newSaveState('world.v2', { now: NOW, saveId: 'save-' + id })
    st.s = sVal
    assert.equal(store.saveSlot(id, st, { reason: id }).ok, true)
  }
  assert.equal(store.loadSlot('auto').envelope.state.s, 1)
  assert.equal(store.loadSlot('slot-1').envelope.state.s, 2)
  assert.equal(store.loadSlot('slot-2').envelope.state.s, 3)
  assert.equal(store.loadSlot('slot-3').isEmpty, true)
  assert.equal(store.slotIds().includes('slot-2'), true)
})

test('SaveSlotStore: saving the same lineage bumps revision; savedAt follows the store clock', () => {
  let clock = '2026-12-20T00:00:00.000Z'
  const store = new SaveSlotStore(createMemoryStorage(), { now: () => clock })
  const s = newSaveState('world.v2', { now: clock, saveId: 'save-rev' })
  const e1 = store.saveSlot('slot-1', s, { reason: 'one' }).envelope
  clock = '2026-12-20T00:05:00.000Z'
  s.s = 9
  const e2 = store.saveSlot('slot-1', s, { reason: 'two' }).envelope
  assert.equal(e1.state.revision, 1)
  assert.equal(e2.state.revision, 2)
  assert.equal(e2.state.saveId, 'save-rev')
  assert.equal(e2.state.createdAt, '2026-12-20T00:00:00.000Z')
  assert.equal(e2.savedAt, clock)
  assert.equal(e2.state.s, 9)
})

test('SaveSlotStore: rolling backup ring keeps previous valid payloads and is capped at 3', () => {
  const store = new SaveSlotStore(createMemoryStorage(), { now: () => NOW })
  const s = newSaveState('world.v2', { now: NOW, saveId: 'save-ring' })
  for (let i = 1; i <= 5; i++) {
    s.s = i
    assert.equal(store.saveSlot('slot-1', s, { reason: 'r' + i }).ok, true)
  }
  const backups = store.listBackups('slot-1')
  assert.equal(backups.length, 3)
  assert.deepEqual(backups.map((b) => b.revision), [4, 3, 2])
  assert.equal(backups.every((b) => b.valid), true)
  const restored = store.restoreBackup('slot-1', 0)
  assert.equal(restored.ok, true)
  assert.equal(restored.envelope.state.revision, 4)
  assert.equal(store.loadSlot('slot-1').envelope.state.s, 4)
  assert.equal(store.listBackups('slot-1').length, 3, 'restore does not change the ring')
  assert.equal(store.restoreBackup('slot-1', 99).ok, false)
})

test('SaveSlotStore: corrupt main payload is recoverable from backup; corrupt raw is preserved on heal', () => {
  const mem = createMemoryStorage()
  const store = new SaveSlotStore(mem, { now: () => NOW })
  const s = newSaveState('world.v2', { now: NOW, saveId: 'save-corrupt' })
  s.s = 1
  store.saveSlot('slot-1', s, { reason: 'one' })
  s.s = 2
  store.saveSlot('slot-1', s, { reason: 'two' })
  mem.setItem(slotStorageKey('slot-1'), 'not json at all')
  const load = store.loadSlot('slot-1')
  assert.equal(load.ok, true)
  assert.equal(load.recoveredFromBackup, true)
  assert.equal(load.source, 'backup')
  assert.equal(load.backupIndex, 0)
  assert.equal(load.envelope.state.s, 1)
  assert.ok(load.warnings.some((w) => w.includes('backup')))
  assert.equal(mem.getItem(slotStorageKey('slot-1')), 'not json at all')
  const healed = store.healSlot('slot-1', load.envelope)
  assert.equal(healed.ok, true)
  assert.equal(store.loadSlot('slot-1').source, 'slot')
  assert.equal(mem.getItem(CORRUPT_KEY_PREFIX + 'slot-1').includes('not json at all'), true)
})

test('SaveSlotStore: saving over a corrupt payload preserves it in the corrupt key and skips backup', () => {
  const mem = createMemoryStorage()
  const store = new SaveSlotStore(mem, { now: () => NOW })
  mem.setItem(slotStorageKey('slot-1'), '{"broken":true}')
  const s = newSaveState('world.v2', { now: NOW, saveId: 'save-over' })
  s.s = 5
  const res = store.saveSlot('slot-1', s, { reason: 'overwrite' })
  assert.equal(res.ok, true)
  assert.equal(res.backedUp, false)
  assert.equal(store.listBackups('slot-1').length, 0)
  assert.ok(mem.getItem(CORRUPT_KEY_PREFIX + 'slot-1').includes('broken'))
  assert.equal(store.loadSlot('slot-1').envelope.state.s, 5)
})

test('slot ids: auto + slot-* only; invalid ids are rejected', () => {
  assert.equal(isValidSlotId('auto'), true)
  assert.equal(isValidSlotId('slot-1'), true)
  assert.equal(isValidSlotId('slot-abc_1'), true)
  for (const bad of ['', 'slot-', 'slot-../x', 'other', 'slot A', null, 5]) assert.equal(isValidSlotId(bad), false)
  const store = new SaveSlotStore(createMemoryStorage(), { now: () => NOW })
  const res = store.saveSlot('other', newSaveState('world.v2', { now: NOW }), { reason: 'x' })
  assert.equal(res.ok, false)
  assert.match(res.error, /invalid slot id/)
  assert.equal(store.loadSlot('other').ok, false)
})

test('SaveSlotStore.deleteSlot removes main, backups and corrupt payload and unregisters manual ids', () => {
  const mem = createMemoryStorage()
  const store = new SaveSlotStore(mem, { now: () => NOW })
  const s = newSaveState('world.v2', { now: NOW, saveId: 'save-del' })
  s.s = 1
  store.saveSlot('slot-9', s, { reason: 'one' })
  s.s = 2
  store.saveSlot('slot-9', s, { reason: 'two' })
  assert.equal(store.listBackups('slot-9').length, 1)
  assert.equal(store.slotIds().includes('slot-9'), true)
  assert.equal(store.deleteSlot('slot-9'), true)
  assert.equal(store.loadSlot('slot-9').isEmpty, true)
  assert.equal(store.listBackups('slot-9').length, 0)
  assert.equal(store.slotIds().includes('slot-9'), false)
  assert.equal(mem.getItem(slotStorageKey('slot-9')), null)
  assert.equal(store.deleteSlot('slot-9'), false)
})

test('SaveSlotStore: exportSlot -> importSlot round-trips through bundle JSON; target gets a backup', () => {
  const store = new SaveSlotStore(createMemoryStorage(), { now: () => NOW })
  const s = newSaveState('world.v2', { now: NOW, saveId: 'save-exp' })
  s.s = 55
  s.stamps = ['stamp.a']
  store.saveSlot('slot-1', s, { reason: 'source' })
  const json = store.exportSlot('slot-1', { exportedAt: NOW })
  assert.ok(json)
  const bundle = JSON.parse(json)
  assert.equal(bundle.format, 'shuyou-ts.save.export')
  assert.equal(bundle.exportVersion, 1)
  assert.equal(bundle.app, 'shuyou-taishan-openworld')
  assert.equal(bundle.slotId, 'slot-1')
  assert.equal(bundle.save.state.saveId, 'save-exp')
  assert.equal(bundle.exportedAt, NOW)
  const r1 = store.importSlot('slot-2', json)
  assert.equal(r1.ok, true)
  assert.equal(r1.fromVersion, 2)
  assert.equal(r1.migrated, false)
  assert.equal(r1.sourceSlotId, 'slot-1')
  assert.equal(r1.exportedAt, NOW)
  assert.equal(store.loadSlot('slot-2').envelope.state.s, 55)
  const r2 = store.importSlot('slot-2', json)
  assert.equal(r2.ok, true)
  assert.equal(r2.backedUp, true)
  assert.equal(store.listBackups('slot-2').length, 1)
  assert.equal(store.loadSlot('slot-2').envelope.state.saveId, 'save-exp')
  assert.equal(store.exportSlot('slot-3'), null)
})

test('SaveSlotStore.importSlot: rejects malformed JSON, future export/save versions and tampered checksums', () => {
  const store = new SaveSlotStore(createMemoryStorage(), { now: () => NOW })
  const s = newSaveState('world.v2', { now: NOW, saveId: 'save-imp' })
  store.saveSlot('slot-1', s, { reason: 'orig' })
  const json = store.exportSlot('slot-1', { exportedAt: NOW })
  const bundle = JSON.parse(json)

  const badJson = store.importSlot('slot-2', '{not json')
  assert.equal(badJson.ok, false)
  assert.ok(badJson.error.includes('invalid JSON'))

  const futureExport = store.importSlot('slot-2', JSON.stringify({ ...bundle, exportVersion: 99 }))
  assert.equal(futureExport.ok, false)
  assert.ok(futureExport.error.includes('exportVersion'))

  const futureSave = store.importSlot('slot-2', JSON.stringify({ ...bundle, save: { ...bundle.save, saveVersion: 99 } }))
  assert.equal(futureSave.ok, false)
  assert.ok(futureSave.error.includes('future version'))

  const tampered = JSON.parse(json)
  tampered.save.state.s = 9999
  const tamperedRes = store.importSlot('slot-2', JSON.stringify(tampered))
  assert.equal(tamperedRes.ok, false)
  assert.ok(tamperedRes.error.includes('checksum'))

  assert.equal(store.importSlot('slot-2', 'null').ok, false)
  assert.equal(store.importSlot('slot-2', '[]').ok, false)
  assert.equal(store.loadSlot('slot-2').isEmpty, true, 'failed imports write nothing')
})

test('SaveSlotStore.importSlot: a bare v1 envelope is migrated and imported', () => {
  const store = new SaveSlotStore(createMemoryStorage(), { now: () => NOW })
  const res = store.importSlot('slot-2', legacyEnvelope())
  assert.equal(res.ok, true)
  assert.equal(res.fromVersion, 1)
  assert.equal(res.migrated, true)
  assert.equal(store.loadSlot('slot-2').envelope.state.s, 1876.6)
  assert.equal(store.loadSlot('slot-2').envelope.migrations[0].from, 1)
})

test('SaveSlotStore: oversize saves are rejected without touching the slot', () => {
  const mem = createMemoryStorage()
  const store = new SaveSlotStore(mem, { now: () => NOW, maxSlotBytes: 200 })
  const res = store.saveSlot('slot-1', newSaveState('world.v2', { now: NOW }), { reason: 'big' })
  assert.equal(res.ok, false)
  assert.match(res.error, /too large/)
  assert.equal(store.loadSlot('slot-1').isEmpty, true)
})

test('parseSaveExport: accepts bundle, bare v2 envelope and bare v1 envelope; reports source metadata', () => {
  const env = buildSaveEnvelope(newSaveState('world.v2', { now: NOW }), { now: NOW })
  const bundle = createExportBundle(env, { slotId: 'slot-2', exportedAt: NOW })
  const a = parseSaveExport(serializeExportBundle(bundle), { now: NOW })
  assert.equal(a.ok, true)
  assert.equal(a.slotId, 'slot-2')
  assert.equal(a.exportedAt, NOW)
  assert.equal(a.fromVersion, 2)
  const b = parseSaveExport(JSON.stringify(env), { now: NOW })
  assert.equal(b.ok, true)
  assert.equal(b.slotId, null)
  assert.equal(b.exportedAt, null)
  const c = parseSaveExport(JSON.stringify(legacyEnvelope()), { now: NOW })
  assert.equal(c.ok, true)
  assert.equal(c.fromVersion, 1)
  assert.equal(c.migrated, true)
  assert.equal(c.slotId, null)
  assert.equal(parseSaveExport('{bad').ok, false)
  assert.equal(parseSaveExport(42).ok, false)
  assert.equal(parseSaveExport({ format: 'shuyou-ts.save.export', exportVersion: 1 }).ok, false)
})

test('parseBackupRing + evaluateSlotLoad: malformed rings are tolerated', () => {
  assert.deepEqual(parseBackupRing(null), [])
  assert.deepEqual(parseBackupRing('not json'), [])
  assert.equal(parseBackupRing('{"entries":[{"at":"x","envelope":{}}]}').length, 1)
  assert.deepEqual(parseBackupRing('[{"no":"envelope"}]'), [])
  assert.deepEqual(parseBackupRing('{"entries":"nope"}'), [])
  const empty = evaluateSlotLoad('slot-1', null, [])
  assert.equal(empty.isEmpty, true)
  assert.equal(empty.ok, false)
  const bad = evaluateSlotLoad('slot-1', '{oops', [])
  assert.equal(bad.ok, false)
  assert.equal(bad.isEmpty, false)
  assert.ok(bad.errors.length > 0)
})

// ===========================================================================
// G. IndexedDB adapter + async store (fake IDBFactory; no browser needed)
// ===========================================================================

function makeFakeIndexedDb() {
  const databases = new Map()
  const makeRequest = () => ({ result: undefined, error: null, onsuccess: null, onerror: null })
  const factory = {
    open(name, version) {
      const request = makeRequest()
      queueMicrotask(() => {
        let db = databases.get(name)
        if (!db) {
          const stores = new Map()
          db = {
            name,
            version,
            objectStoreNames: { contains: (storeName) => stores.has(storeName) },
            createObjectStore(storeName) {
              if (!stores.has(storeName)) stores.set(storeName, new Map())
              return {}
            },
            transaction(storeName) {
              const data = stores.get(storeName)
              if (!data) throw new Error('no such store: ' + storeName)
              return {
                error: null,
                onabort: null,
                objectStore() {
                  return {
                    get(key) { const r = makeRequest(); queueMicrotask(() => { r.result = data.get(key); if (r.onsuccess) r.onsuccess() }); return r },
                    put(value, key) { const r = makeRequest(); queueMicrotask(() => { data.set(key, value); r.result = key; if (r.onsuccess) r.onsuccess() }); return r },
                    delete(key) { const r = makeRequest(); queueMicrotask(() => { data.delete(key); r.result = undefined; if (r.onsuccess) r.onsuccess() }); return r },
                    getAllKeys() { const r = makeRequest(); queueMicrotask(() => { r.result = [...data.keys()]; if (r.onsuccess) r.onsuccess() }); return r },
                  }
                },
              }
            },
            close() {},
          }
          databases.set(name, db)
          request.result = db
          if (request.onupgradeneeded) request.onupgradeneeded()
          if (request.onsuccess) request.onsuccess()
        } else {
          request.result = db
          if (request.onsuccess) request.onsuccess()
        }
      })
      return request
    },
  }
  return { factory, databases }
}

test('IndexedDbSaveAdapter: without indexedDB it reports unavailable and rejects cleanly', async () => {
  const adapter = new IndexedDbSaveAdapter({ factory: null })
  assert.equal(adapter.isAvailable(), false)
  await assert.rejects(() => adapter.getItem('x'), /indexedDB is not available/)
  await assert.rejects(() => adapter.setItem('x', 'y'), /indexedDB is not available/)
  const store = new IndexedDbSaveStore(adapter)
  const res = await store.saveSlot('slot-1', newSaveState('world.v2'), { reason: 'no-idb' })
  assert.equal(res.ok, false)
  assert.match(res.error, /indexedDB write failed/)
  assert.equal(res.envelope, null)
})

test('IndexedDbSaveAdapter: set/get/remove/keys round-trip over a fake IDB factory and persist across instances', async () => {
  const { factory } = makeFakeIndexedDb()
  const adapter = new IndexedDbSaveAdapter({ factory, dbName: 'db-test' })
  assert.equal(adapter.isAvailable(), true)
  assert.equal(await adapter.getItem('missing'), null)
  await adapter.setItem('k1', 'v1')
  await adapter.setItem('k2', 'v2')
  assert.equal(await adapter.getItem('k1'), 'v1')
  assert.deepEqual((await adapter.keys()).sort(), ['k1', 'k2'])
  await adapter.removeItem('k1')
  assert.equal(await adapter.getItem('k1'), null)
  await adapter.close()
  const adapter2 = new IndexedDbSaveAdapter({ factory, dbName: 'db-test' })
  assert.equal(await adapter2.getItem('k2'), 'v2')
  await adapter2.close()
})

test('IndexedDbSaveStore: slot save/load/list, revisions and backups work over IDB', async () => {
  const { factory } = makeFakeIndexedDb()
  const adapter = new IndexedDbSaveAdapter({ factory, dbName: 'store-test' })
  const store = new IndexedDbSaveStore(adapter, { now: () => NOW })
  const s = newSaveState('world.v2', { now: NOW, saveId: 'save-idb' })
  s.s = 1
  const r1 = await store.saveSlot('slot-1', s, { reason: 'idb-one' })
  assert.equal(r1.ok, true)
  s.s = 2
  const r2 = await store.saveSlot('slot-1', s, { reason: 'idb-two' })
  assert.equal(r2.envelope.state.revision, 2)
  const load = await store.loadSlot('slot-1')
  assert.equal(load.ok, true)
  assert.equal(load.envelope.state.s, 2)
  const slots = await store.listSlots()
  assert.equal(slots.find((x) => x.slotId === 'slot-1').reason, 'idb-two')
  assert.equal(slots.find((x) => x.slotId === 'auto').isEmpty, true)
  const backups = await store.listBackups('slot-1')
  assert.equal(backups.length, 1)
  assert.equal(backups[0].revision, 1)
  const store2 = new IndexedDbSaveStore(new IndexedDbSaveAdapter({ factory, dbName: 'store-test' }), { now: () => NOW })
  assert.equal((await store2.loadSlot('slot-1')).envelope.state.s, 2)
  await adapter.close()
})

test('IndexedDbSaveStore: export/import, restoreBackup and deleteSlot work over IDB', async () => {
  const { factory } = makeFakeIndexedDb()
  const adapter = new IndexedDbSaveAdapter({ factory, dbName: 'store-test-2' })
  const store = new IndexedDbSaveStore(adapter, { now: () => NOW })
  const s = newSaveState('world.v2', { now: NOW, saveId: 'save-idb-exp' })
  s.s = 7
  await store.saveSlot('auto', s, { reason: 'one' })
  const json = await store.exportSlot('auto', { exportedAt: NOW })
  assert.ok(json)
  const imp = await store.importSlot('slot-1', json)
  assert.equal(imp.ok, true)
  assert.equal((await store.loadSlot('slot-1')).envelope.state.s, 7)
  s.s = 8
  await store.saveSlot('auto', s, { reason: 'two' })
  const restored = await store.restoreBackup('auto', 0)
  assert.equal(restored.ok, true)
  assert.equal((await store.loadSlot('auto')).envelope.state.s, 7)
  assert.equal(await store.exportSlot('slot-3'), null)
  assert.equal(await store.deleteSlot('slot-1'), true)
  assert.equal((await store.loadSlot('slot-1')).isEmpty, true)
  await adapter.close()
})
