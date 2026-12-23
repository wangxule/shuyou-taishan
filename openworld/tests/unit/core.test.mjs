import test from 'node:test'
import assert from 'node:assert/strict'
import { EventBus } from '../../src/core/eventBus.ts'
import { GameRoot } from '../../src/core/gameRoot.ts'
import { InputContextStack } from '../../src/core/inputContext.ts'
import { sanitizeSettings, SettingsService, DEFAULT_SETTINGS } from '../../src/core/settings.ts'
import { SaveService, newSaveState, migrateSave, SAVE_VERSION } from '../../src/core/saveService.ts'

test('EventBus delivers, unsubscribes and once', () => {
  const bus = new EventBus()
  const seen = []
  const off = bus.on('tick', (v) => seen.push(v))
  bus.emit('tick', 1); off(); bus.emit('tick', 2)
  bus.once('tick', (v) => seen.push('once ' + v)); bus.emit('tick', 3); bus.emit('tick', 4)
  assert.deepEqual(seen, [1, 'once 3'])
})

test('GameRoot allows only declared state transitions', () => {
  const g = new GameRoot()
  assert.equal(g.state, 'boot')
  assert.throws(() => g.transition('playing'), /illegal transition/)
  g.transition('title'); g.transition('playing'); g.transition('paused'); g.transition('playing')
  assert.equal(g.state, 'playing')
  const changes = []; g.onScreenChange((c) => changes.push(c.to)); g.transition('photo'); g.transition('playing')
  assert.deepEqual(changes, ['photo', 'playing'])
})

test('InputContextStack gates and only pops matching top', () => {
  const s = new InputContextStack()
  assert.equal(s.current, 'title'); s.reset('gameplay'); s.push('dialogue')
  assert.equal(s.isGameplay(), false); assert.equal(s.pop('pause'), false); assert.equal(s.pop('dialogue'), true); assert.equal(s.isGameplay(), true)
  s.pop('gameplay'); assert.equal(s.current, 'system')
})

test('SettingsService sanitizes values and survives absent storage', () => {
  const data = new Map(); const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) }
  const first = new SettingsService(storage); assert.deepEqual(first.load(), DEFAULT_SETTINGS)
  first.save({ ...DEFAULT_SETTINGS, sensitivity: 99, fov: 0.1, viewMode: 'check' })
  const got = new SettingsService(storage).load(); assert.equal(got.sensitivity, 3); assert.equal(got.fov, 0.7); assert.equal(got.viewMode, 'first')
  assert.deepEqual(new SettingsService(null).load(), DEFAULT_SETTINGS)
})

test('SaveService round-trips v2 and rejects unknown versions', () => {
  const data = new Map(); const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) }
  const svc = new SaveService(storage); assert.equal(svc.load(), null)
  const state = newSaveState('world.v2'); state.stamps.push('stamp.01'); state.flags['sampleFlag'] = true
  const saved = svc.save(state, 'unit-test'); assert.equal(saved.saveVersion, SAVE_VERSION); assert.equal(SAVE_VERSION, 2)
  assert.deepEqual(svc.load().state.stamps, ['stamp.01']); assert.equal(svc.load().reason, 'unit-test')
  assert.equal(migrateSave({ saveVersion: 99, state: {} }), null)
})
