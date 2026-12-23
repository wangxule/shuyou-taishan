import test from 'node:test'
import assert from 'node:assert/strict'

import {
  AudioBus,
  BUS_IDS,
  LEAF_BUS_IDS,
  DEFAULT_DUCK_TARGETS,
  DEFAULT_DUCK_FACTOR,
  DEFAULT_DUCK_ATTACK_MS,
  DEFAULT_DUCK_RELEASE_MS,
  DEFAULT_AUDIO_VOLUME_SETTINGS,
  AUDIO_VOLUME_STORAGE_KEY,
  AUDIO_VOLUME_SCHEMA_VERSION,
  sanitizeAudioVolumeSettings,
  loadAudioVolumeSettings,
  saveAudioVolumeSettings,
  dbToGain,
  gainToDb,
  createBrowserAudioContext,
} from '../../src/audio/audioBus.ts'

// ---------------------------------------------------------------------------
// Stub Web Audio seam.
//
// FakeAudioParam models AudioParam.value at AudioContext.currentTime, including
// setValueAtTime / linearRampToValueAtTime / cancelScheduledValues. It is NOT a
// render engine: it only answers "what value would this parameter have now?".
// ---------------------------------------------------------------------------

class FakeAudioParam {
  constructor(ctx, initial = 1) {
    this.ctx = ctx
    this.initial = initial
    this.events = []
    this.calls = []
  }

  get value() { return this.valueAt(this.ctx.currentTime) }

  valueAt(t) {
    let cur = this.initial
    let prevTime = 0
    for (const ev of this.events) {
      if (ev.time <= t) { cur = ev.value; prevTime = ev.time; continue }
      if (ev.type === 'linear') {
        const span = ev.time - prevTime
        if (span <= 0) return ev.value
        return cur + (ev.value - cur) * ((t - prevTime) / span)
      }
      return cur // a future setValueAtTime holds the old value until its time
    }
    return cur
  }

  setValueAtTime(value, time) {
    this.calls.push({ method: 'setValueAtTime', value, time })
    this.events.push({ type: 'set', value, time })
    this.events.sort((a, b) => a.time - b.time)
    return this
  }

  linearRampToValueAtTime(value, time) {
    this.calls.push({ method: 'linearRampToValueAtTime', value, time })
    this.events.push({ type: 'linear', value, time })
    this.events.sort((a, b) => a.time - b.time)
    return this
  }

  cancelScheduledValues(time) {
    this.calls.push({ method: 'cancelScheduledValues', time })
    this.events = this.events.filter((ev) => ev.time < time)
    return this
  }
}

class FakeGainNode {
  constructor(ctx, index) {
    this.ctx = ctx
    this.index = index
    this.gain = new FakeAudioParam(ctx, 1)
    this.connections = []
    this.disconnectCount = 0
  }

  connect(destination) {
    this.connections.push(destination)
    return destination
  }

  disconnect() {
    this.disconnectCount += 1
    this.connections = []
  }
}

class FakeAudioContext {
  constructor({ initialState = 'suspended' } = {}) {
    this.currentTime = 0
    this.state = initialState
    this.destination = { kind: 'destination' }
    this.gains = []
    this.calls = []
    this.failNext = null
  }

  createGain() {
    const node = new FakeGainNode(this, this.gains.length)
    this.gains.push(node)
    return node
  }

  async resume() {
    this.calls.push('resume')
    if (this.failNext === 'resume') { this.failNext = null; throw new Error('resume failed') }
    if (this.state === 'closed') throw new Error('context is closed')
    this.state = 'running'
  }

  async suspend() {
    this.calls.push('suspend')
    if (this.failNext === 'suspend') { this.failNext = null; throw new Error('suspend failed') }
    if (this.state === 'closed') throw new Error('context is closed')
    this.state = 'suspended'
  }

  async close() {
    this.calls.push('close')
    this.state = 'closed'
  }

  advance(seconds) {
    this.currentTime = Math.round((this.currentTime + seconds) * 1e9) / 1e9
  }
}

/**
 * Deterministic fake timer that moves the fake AudioContext clock to each due
 * deadline before invoking its callback, then to the requested end time.
 */
class FakeTimer {
  constructor(ctx) {
    this.ctx = ctx
    this.nowMs = Math.round(ctx.currentTime * 1000)
    this.nextId = 1
    this.tasks = new Map()
  }

  setTimeout(handler, ms) {
    const id = this.nextId++
    this.tasks.set(id, { at: this.nowMs + Math.max(0, ms), fn: handler })
    return id
  }

  clearTimeout(id) { this.tasks.delete(id) }

  get pending() { return this.tasks.size }

  advance(ms) {
    const end = this.nowMs + ms
    let guard = 0
    for (;;) {
      let dueId = null
      let due = null
      for (const [id, task] of this.tasks) {
        if (task.at <= end && (due === null || task.at < due.at)) { due = task; dueId = id }
      }
      if (due === null) break
      if (++guard > 10000) throw new Error('fake timer loop')
      this.ctx.advance((due.at - this.nowMs) / 1000)
      this.nowMs = due.at
      this.tasks.delete(dueId)
      due.fn()
    }
    if (end > this.nowMs) {
      this.ctx.advance((end - this.nowMs) / 1000)
      this.nowMs = end
    }
  }
}

function setup(busOptions = {}, ctxOptions = {}) {
  const ctx = new FakeAudioContext(ctxOptions)
  const timer = new FakeTimer(ctx)
  const bus = new AudioBus({ context: ctx, timer, storage: null, ...busOptions })
  return { ctx, timer, bus, advance: (ms) => timer.advance(ms) }
}

function approx(actual, expected, message = '') {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${message} got ${actual}, expected ${expected}`)
}

function memoryStorage() {
  const data = new Map()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  }
}

// ---------------------------------------------------------------------------
// Volume settings + storage
// ---------------------------------------------------------------------------

test('volume settings: defaults, sanitization and storage round-trip', () => {
  assert.deepEqual({ ...DEFAULT_AUDIO_VOLUME_SETTINGS }, {
    schemaVersion: 1,
    master: 0.8,
    music: 0.6,
    ambience: 0.8,
    sfx: 0.9,
    voice: 1,
    ui: 0.8,
    muted: false,
  })
  assert.equal(AUDIO_VOLUME_STORAGE_KEY, 'shuyou-ts.audio.v1')
  assert.equal(AUDIO_VOLUME_SCHEMA_VERSION, 1)

  const clean = sanitizeAudioVolumeSettings({
    master: 99,
    music: -3,
    ambience: 0.42,
    sfx: Number.NaN,
    voice: 'loud',
    ui: 0.2,
    muted: 'yes',
  })
  assert.equal(clean.master, 1)
  assert.equal(clean.music, 0)
  assert.equal(clean.ambience, 0.42)
  assert.equal(clean.sfx, DEFAULT_AUDIO_VOLUME_SETTINGS.sfx)
  assert.equal(clean.voice, DEFAULT_AUDIO_VOLUME_SETTINGS.voice)
  assert.equal(clean.ui, 0.2)
  assert.equal(clean.muted, false)

  assert.deepEqual(sanitizeAudioVolumeSettings(null), { ...DEFAULT_AUDIO_VOLUME_SETTINGS })
  assert.deepEqual(sanitizeAudioVolumeSettings('nope'), { ...DEFAULT_AUDIO_VOLUME_SETTINGS })
  assert.equal(sanitizeAudioVolumeSettings({ muted: true }).muted, true)

  const storage = memoryStorage()
  assert.deepEqual(loadAudioVolumeSettings(null), { ...DEFAULT_AUDIO_VOLUME_SETTINGS })
  assert.deepEqual(loadAudioVolumeSettings(storage), { ...DEFAULT_AUDIO_VOLUME_SETTINGS })

  const saved = saveAudioVolumeSettings(storage, { ...DEFAULT_AUDIO_VOLUME_SETTINGS, music: 0.25, muted: true })
  assert.equal(saved.music, 0.25)
  assert.equal(storage.data.has(AUDIO_VOLUME_STORAGE_KEY), true)
  assert.deepEqual(loadAudioVolumeSettings(storage), saved)

  storage.data.set(AUDIO_VOLUME_STORAGE_KEY, '{not json')
  assert.deepEqual(loadAudioVolumeSettings(storage), { ...DEFAULT_AUDIO_VOLUME_SETTINGS })

  storage.data.set(AUDIO_VOLUME_STORAGE_KEY, JSON.stringify({ music: 0.4, master: 99 }))
  const partial = loadAudioVolumeSettings(storage)
  assert.equal(partial.music, 0.4)
  assert.equal(partial.master, 1)
  assert.equal(partial.sfx, DEFAULT_AUDIO_VOLUME_SETTINGS.sfx)

  const hostile = {
    getItem() { throw new Error('storage denied') },
    setItem() { throw new Error('quota exceeded') },
  }
  assert.deepEqual(loadAudioVolumeSettings(hostile), { ...DEFAULT_AUDIO_VOLUME_SETTINGS })
  assert.doesNotThrow(() => saveAudioVolumeSettings(hostile, DEFAULT_AUDIO_VOLUME_SETTINGS))
})

test('dB helpers', () => {
  assert.equal(dbToGain(0), 1)
  approx(dbToGain(-6), 0.5011872336272722, 'dbToGain(-6)')
  approx(dbToGain(-12), 0.251188643150958, 'dbToGain(-12)')
  approx(gainToDb(dbToGain(-12)), -12, 'gainToDb(dbToGain(-12))')
  assert.equal(gainToDb(0), -Infinity)
  assert.equal(dbToGain(-Infinity), 0)
  assert.equal(DEFAULT_DUCK_FACTOR, 0.35)
  assert.deepEqual([...DEFAULT_DUCK_TARGETS], ['music', 'ambience'])
  assert.equal(DEFAULT_DUCK_ATTACK_MS, 80)
  assert.equal(DEFAULT_DUCK_RELEASE_MS, 400)
  assert.deepEqual([...BUS_IDS], ['master', 'music', 'ambience', 'sfx', 'voice', 'ui'])
  assert.deepEqual([...LEAF_BUS_IDS], ['music', 'ambience', 'sfx', 'voice', 'ui'])
})

// ---------------------------------------------------------------------------
// Graph wiring
// ---------------------------------------------------------------------------

test('graph: six buses, 11 gain nodes, leaf volume -> duck -> master -> destination', () => {
  const ctx = new FakeAudioContext()
  const bus = new AudioBus({ context: ctx, storage: null })

  assert.equal(bus.initialized, true)
  assert.equal(ctx.gains.length, 11)
  const nodes = bus.getNodes()
  assert.ok(nodes)
  assert.deepEqual(Object.keys(nodes.buses), [...LEAF_BUS_IDS])

  for (const id of LEAF_BUS_IDS) {
    const pair = nodes.buses[id]
    assert.equal(pair.volume.connections.length, 1)
    assert.equal(pair.volume.connections[0], pair.duck)
    assert.equal(pair.duck.connections.length, 1)
    assert.equal(pair.duck.connections[0], nodes.master)
    assert.equal(bus.getInput(id), pair.volume)
    approx(pair.volume.gain.value, DEFAULT_AUDIO_VOLUME_SETTINGS[id], `${id} volume seed`)
    assert.equal(pair.duck.gain.value, 1)
  }
  assert.equal(nodes.master.connections.length, 1)
  assert.equal(nodes.master.connections[0], ctx.destination)
  approx(nodes.master.gain.value, 0.8, 'master seed')

  // A supplied context is wired but never auto-resumed.
  assert.equal(ctx.state, 'suspended')
  assert.equal(bus.contextState, 'suspended')

  const snap = bus.snapshot()
  assert.equal(snap.initialized, true)
  assert.equal(snap.paused, false)
  assert.equal(snap.closed, false)
  assert.equal(snap.contextState, 'suspended')
  assert.equal(snap.ducks.length, 0)
  approx(snap.effectiveGains.music, 0.8 * 0.6, 'effective music')
  approx(snap.effectiveGains.sfx, 0.8 * 0.9, 'effective sfx')

  assert.throws(() => bus.getInput('master'), /master/)
  assert.throws(() => bus.getInput('bogus'), /unknown bus/)
})

test('lazy init: volume changes work before a context exists and apply on init()', async () => {
  let created = 0
  const contexts = []
  const factory = () => {
    created += 1
    const ctx = new FakeAudioContext()
    contexts.push(ctx)
    return ctx
  }
  const bus = new AudioBus({ createContext: factory, storage: null })

  assert.equal(bus.initialized, false)
  assert.equal(bus.contextState, null)
  assert.throws(() => bus.getInput('music'), /not initialized/i)
  assert.equal(created, 0)

  bus.setVolume('music', 0.3)
  bus.setMuted(true)
  assert.equal(bus.getVolume('music'), 0.3)
  assert.equal(bus.getEffectiveGain('music'), 0)
  assert.equal(created, 0)

  const ctx = bus.init()
  assert.equal(created, 1)
  assert.equal(bus.init(), ctx)
  assert.equal(created, 1)
  approx(bus.getNodes().buses.music.volume.gain.value, 0.3, 'music after lazy init')
  assert.equal(bus.getNodes().master.gain.value, 0)
  assert.equal(ctx.state, 'suspended')

  await bus.start()
  assert.equal(ctx.state, 'running')
  assert.deepEqual(ctx.calls, ['resume'])
})

test('init() surfaces a clear error when no Web Audio implementation or factory exists', () => {
  if (typeof globalThis.AudioContext === 'undefined' && typeof globalThis.webkitAudioContext === 'undefined') {
    assert.throws(() => createBrowserAudioContext(), /AudioContext|Web Audio/i)
    const bus = new AudioBus({ storage: null })
    assert.throws(() => bus.init(), /AudioContext|Web Audio/i)
    assert.equal(bus.initialized, false)
  }

  const bus = new AudioBus({ createContext: () => { throw new Error('factory exploded') }, storage: null })
  assert.throws(() => bus.init(), /factory exploded/)
  assert.equal(bus.initialized, false)
  assert.equal(bus.contextState, null)
})

// ---------------------------------------------------------------------------
// Volumes
// ---------------------------------------------------------------------------

test('volumes: setVolume/setVolumes/mute update nodes, effective gain and persistence', () => {
  const storage = memoryStorage()
  const ctx = new FakeAudioContext()
  const bus = new AudioBus({ context: ctx, storage })

  assert.equal(bus.getVolume('master'), 0.8)
  bus.setVolume('music', 0.25)
  assert.equal(bus.getVolume('music'), 0.25)
  approx(bus.getNodes().buses.music.volume.gain.value, 0.25, 'music node')
  approx(bus.getEffectiveGain('music'), 0.8 * 0.25, 'effective music')
  assert.equal(JSON.parse(storage.data.get(AUDIO_VOLUME_STORAGE_KEY)).music, 0.25)

  bus.setVolume('music', 5)
  assert.equal(bus.getVolume('music'), 1)
  bus.setVolume('music', -1)
  assert.equal(bus.getVolume('music'), 0)
  assert.throws(() => bus.setVolume('music', Number.NaN), /finite/)
  assert.throws(() => bus.setVolume('bogus', 0.5), /unknown bus/)
  assert.throws(() => bus.setVolume('music', 0.5, Number.NaN), /milliseconds/)

  bus.setVolumes({ music: 0.4, sfx: 0.5, muted: true })
  assert.equal(bus.getVolume('music'), 0.4)
  assert.equal(bus.getVolume('sfx'), 0.5)
  assert.equal(bus.getVolume('ambience'), 0.8)
  assert.equal(bus.isMuted(), true)
  assert.equal(bus.getNodes().master.gain.value, 0)
  for (const id of LEAF_BUS_IDS) assert.equal(bus.getEffectiveGain(id), 0)
  assert.equal(bus.getEffectiveGain('master'), 0)
  approx(bus.getNodes().buses.music.volume.gain.value, 0.4, 'volume preserved under mute')

  assert.equal(bus.toggleMuted(), false)
  approx(bus.getNodes().master.gain.value, 0.8, 'master restored')
  approx(bus.getEffectiveGain('music'), 0.8 * 0.4, 'music after unmute')
  assert.equal(JSON.parse(storage.data.get(AUDIO_VOLUME_STORAGE_KEY)).muted, false)

  const reloaded = new AudioBus({ createContext: () => new FakeAudioContext(), storage })
  assert.equal(reloaded.getVolume('music'), 0.4)
  assert.equal(reloaded.getVolume('sfx'), 0.5)
  assert.equal(reloaded.isMuted(), false)

  bus.resetVolumes()
  assert.deepEqual(bus.getVolumes(), { ...DEFAULT_AUDIO_VOLUME_SETTINGS })
  approx(bus.getNodes().buses.music.volume.gain.value, 0.6, 'music after reset')
  approx(bus.getNodes().master.gain.value, 0.8, 'master after reset')

  storage.data.set(AUDIO_VOLUME_STORAGE_KEY, JSON.stringify({ ...DEFAULT_AUDIO_VOLUME_SETTINGS, master: 0.5 }))
  const fromDisk = bus.reloadVolumes()
  assert.equal(fromDisk.master, 0.5)
  approx(bus.getNodes().master.gain.value, 0.5, 'master after reloadVolumes')
})

test('volumes: rampMs ramps the volume gain from its current value', () => {
  const { ctx, bus } = setup()
  bus.setVolume('music', 0.2, 100)
  const gain = bus.getNodes().buses.music.volume.gain
  approx(gain.value, 0.6, 'anchor at t0')
  ctx.advance(0.05)
  approx(gain.value, 0.4, 'mid ramp')
  ctx.advance(0.05)
  approx(gain.value, 0.2, 'ramp end')
  approx(bus.getEffectiveGain('music'), 0.8 * 0.2, 'steady state after ramp')

  // start a second ramp mid-flight: it anchors at the current (interpolated) value
  bus.setVolume('music', 0.6, 100)
  ctx.advance(0.02)
  bus.setVolume('music', 0.0, 100)
  ctx.advance(0.05)
  approx(gain.value, 0.14, 're-anchored mid-ramp')
  ctx.advance(0.05)
  approx(gain.value, 0, 'second ramp end')
})

test('volumes: constructor settings override persisted values; autoPersist:false never writes', () => {
  const storage = memoryStorage()
  storage.data.set(AUDIO_VOLUME_STORAGE_KEY, JSON.stringify({ ...DEFAULT_AUDIO_VOLUME_SETTINGS, music: 0.15 }))

  const bus = new AudioBus({ context: new FakeAudioContext(), storage, settings: { music: 0.5, muted: true } })
  assert.equal(bus.getVolume('music'), 0.5)
  assert.equal(bus.isMuted(), true)
  assert.equal(bus.getVolume('sfx'), 0.9)
  // Constructor overrides are not persisted until a change.
  assert.equal(JSON.parse(storage.data.get(AUDIO_VOLUME_STORAGE_KEY)).music, 0.15)

  const before = storage.data.get(AUDIO_VOLUME_STORAGE_KEY)
  const quiet = new AudioBus({ context: new FakeAudioContext(), storage, autoPersist: false })
  assert.equal(quiet.getVolume('music'), 0.15)
  quiet.setVolume('music', 0.7)
  quiet.setMuted(true)
  assert.equal(storage.data.get(AUDIO_VOLUME_STORAGE_KEY), before)
  assert.equal(quiet.persistVolumes().music, 0.7) // returned, but autoPersist false -> no write
  assert.equal(storage.data.get(AUDIO_VOLUME_STORAGE_KEY), before)

  // A normal change on bus persists the whole merged settings record.
  bus.setVolume('ui', 0.3)
  assert.equal(JSON.parse(storage.data.get(AUDIO_VOLUME_STORAGE_KEY)).music, 0.5)
  assert.equal(JSON.parse(storage.data.get(AUDIO_VOLUME_STORAGE_KEY)).muted, true)
})

// ---------------------------------------------------------------------------
// Ducking
// ---------------------------------------------------------------------------

test('duck: default targets music+ambience, linear attack ramp, manual release ramp', () => {
  const { bus, advance } = setup()
  const handle = bus.duck({ attackMs: 100 })

  assert.equal(handle.id, 'duck-1')
  assert.deepEqual([...handle.targets], ['music', 'ambience'])
  assert.equal(handle.factor, 0.35)
  assert.equal(handle.owner, null)
  approx(handle.depthDb, gainToDb(0.35), 'handle depthDb')
  approx(bus.getEffectiveGain('music'), 0.8 * 0.6 * 0.35, 'ducked music')
  approx(bus.getEffectiveGain('ambience'), 0.8 * 0.8 * 0.35, 'ducked ambience')
  approx(bus.getEffectiveGain('sfx'), 0.8 * 0.9, 'sfx untouched')

  const ducks = bus.getDucks()
  assert.equal(ducks.length, 1)
  assert.equal(ducks[0].id, 'duck-1')
  assert.equal(ducks[0].phase, 'active')
  assert.equal(ducks[0].startedAt, 0)
  assert.equal(ducks[0].holdMs, null)

  const musicDuck = bus.getNodes().buses.music.duck.gain
  assert.equal(musicDuck.value, 1)
  advance(50)
  approx(musicDuck.value, 0.675, 'mid attack')
  advance(50)
  approx(musicDuck.value, 0.35, 'attack end')
  approx(bus.getNodes().buses.ambience.duck.gain.value, 0.35, 'ambience ducked')
  assert.equal(bus.getNodes().buses.sfx.duck.gain.value, 1)
  assert.equal(bus.getNodes().buses.voice.duck.gain.value, 1)

  handle.release()
  assert.equal(bus.getDucks()[0].phase, 'releasing')
  approx(bus.getEffectiveGain('music'), 0.8 * 0.6, 'state restored the moment release starts')
  advance(200)
  approx(musicDuck.value, 0.675, 'mid release')
  advance(200)
  approx(musicDuck.value, 1, 'release end')
  assert.equal(bus.getDucks().length, 0)
  handle.release()
  handle.release(true)
  assert.equal(bus.getDucks().length, 0)
})

test('duck: depthDb is converted to a linear factor and clamped to attenuation', () => {
  const { bus } = setup()
  const h = bus.duck({ targets: ['sfx'], depthDb: -12, attackMs: 0, releaseMs: 0 })
  approx(h.factor, dbToGain(-12), 'depthDb factor')
  assert.equal(h.depthDb, -12)
  approx(bus.getNodes().buses.sfx.duck.gain.value, dbToGain(-12), 'sfx duck node')
  assert.equal(bus.getNodes().buses.music.duck.gain.value, 1)
  approx(bus.getEffectiveGain('sfx'), 0.8 * 0.9 * dbToGain(-12), 'effective sfx')
  h.release()

  const h2 = bus.duck({ targets: ['ui'], depthDb: 6, attackMs: 0, releaseMs: 0 })
  assert.equal(h2.factor, 1) // ducking only attenuates; no boost
  h2.release()

  // depthDb takes precedence over factor
  const h3 = bus.duck({ targets: ['music'], factor: 0.5, depthDb: -6, attackMs: 0, releaseMs: 0 })
  approx(h3.factor, dbToGain(-6), 'depthDb precedence')
  h3.release()
  assert.equal(bus.getDucks().length, 0)
})

test('duck: overlapping ducks use the deepest factor and release restores the next deepest', () => {
  const { bus } = setup()
  const a = bus.duck({ targets: ['music'], factor: 0.5, attackMs: 0, releaseMs: 0 })
  assert.equal(bus.getNodes().buses.music.duck.gain.value, 0.5)

  const b = bus.duck({ targets: ['music'], factor: 0.25, attackMs: 0, releaseMs: 0 })
  assert.equal(bus.getNodes().buses.music.duck.gain.value, 0.25)
  assert.equal(bus.getDucks().length, 2)

  b.release()
  assert.equal(bus.getNodes().buses.music.duck.gain.value, 0.5)
  approx(bus.getEffectiveGain('music'), 0.8 * 0.6 * 0.5, 'next deepest restored')

  // Adding a shallower duck must not change the deepest factor.
  const c = bus.duck({ targets: ['music'], factor: 0.8, attackMs: 0, releaseMs: 0 })
  assert.equal(bus.getNodes().buses.music.duck.gain.value, 0.5)
  c.release()
  assert.equal(bus.getNodes().buses.music.duck.gain.value, 0.5)

  a.release()
  assert.equal(bus.getNodes().buses.music.duck.gain.value, 1)
  assert.equal(bus.getDucks().length, 0)
  approx(bus.getEffectiveGain('music'), 0.8 * 0.6, 'fully restored')

  // Disjoint target sets are independent.
  const d = bus.duck({ targets: ['sfx'], factor: 0.2, attackMs: 0, releaseMs: 0 })
  const e = bus.duck({ targets: ['voice'], factor: 0.4, attackMs: 0, releaseMs: 0 })
  assert.equal(bus.getNodes().buses.sfx.duck.gain.value, 0.2)
  assert.equal(bus.getNodes().buses.voice.duck.gain.value, 0.4)
  assert.equal(bus.getNodes().buses.music.duck.gain.value, 1)
  d.release(); e.release()
})

test('duck: holdMs auto-releases via the injected timer; manual release cancels the hold timer', () => {
  const { timer, bus, advance } = setup()
  const h = bus.duck({ holdMs: 500, attackMs: 100, releaseMs: 100 })

  advance(100)
  approx(bus.getNodes().buses.music.duck.gain.value, 0.35, 'attack end')
  advance(399)
  assert.equal(bus.getDucks()[0].phase, 'active')
  assert.equal(timer.pending, 1)

  advance(1) // t=500: auto release starts
  assert.equal(bus.getDucks()[0].phase, 'releasing')
  assert.equal(timer.pending, 1) // release completion timer

  advance(50)
  approx(bus.getNodes().buses.music.duck.gain.value, 0.675, 'mid auto release')
  advance(50) // t=600: release ends
  approx(bus.getNodes().buses.music.duck.gain.value, 1, 'auto release end')
  assert.equal(bus.getDucks().length, 0)
  assert.equal(timer.pending, 0)
  h.release() // no-op afterwards

  const h2 = bus.duck({ holdMs: 10000, attackMs: 0, releaseMs: 0 })
  assert.equal(timer.pending, 1)
  h2.release()
  assert.equal(timer.pending, 0)
  advance(20000)
  assert.equal(bus.getDucks().length, 0)
  assert.equal(bus.getNodes().buses.music.duck.gain.value, 1)
})

test('duck: input validation and duplicate ids are explicit', () => {
  const ctx = new FakeAudioContext()
  const uninit = new AudioBus({ createContext: () => ctx, storage: null })
  assert.throws(() => uninit.duck(), /not initialized/i)

  const bus = new AudioBus({ context: ctx, storage: null })
  assert.throws(() => bus.duck({ targets: ['master'] }), /master/)
  assert.throws(() => bus.duck({ targets: ['bogus'] }), /unknown duck target/)
  assert.throws(() => bus.duck({ targets: [] }), /non-empty/)
  assert.throws(() => bus.duck({ factor: Number.NaN }), /factor/)
  assert.throws(() => bus.duck({ depthDb: Infinity }), /depthDb/)
  assert.throws(() => bus.duck({ attackMs: Number.NaN }), /attackMs/)
  assert.throws(() => bus.duck({ holdMs: Infinity }), /holdMs/)

  const h = bus.duck({ id: 'voice:1', owner: 'voice', targets: ['music', 'music'], attackMs: 0, releaseMs: 0 })
  assert.deepEqual([...h.targets], ['music']) // deduped
  assert.equal(h.owner, 'voice')
  assert.equal(h.id, 'voice:1')
  assert.throws(() => bus.duck({ id: 'voice:1' }), /already in use/)

  // negative ms are clamped to 0 rather than throwing
  const h2 = bus.duck({ attackMs: -5, releaseMs: -5 })
  assert.match(h2.id, /^duck-\d+$/)
  h.release(); h2.release()
  assert.equal(bus.getDucks().length, 0)
})

test('duck: duckDefaults merge under per-call options and owner is reported', () => {
  const ctx = new FakeAudioContext()
  const bus = new AudioBus({
    context: ctx,
    storage: null,
    duckDefaults: { targets: ['sfx'], factor: 0.5, attackMs: 0, releaseMs: 0 },
  })

  const h = bus.duck()
  assert.deepEqual([...h.targets], ['sfx'])
  assert.equal(h.factor, 0.5)
  assert.equal(bus.getNodes().buses.sfx.duck.gain.value, 0.5)
  assert.equal(bus.getNodes().buses.music.duck.gain.value, 1)

  const h2 = bus.duck({ owner: 'voice:guide-01', targets: ['music'], depthDb: -6, attackMs: 0 })
  assert.equal(h2.owner, 'voice:guide-01')
  assert.equal(bus.getDucks().find((d) => d.id === h2.id).owner, 'voice:guide-01')
  approx(h2.factor, dbToGain(-6), 'per-call override')

  h.release(); h2.release()
  assert.equal(bus.getDucks().length, 0)
})

test('duck: releaseAllDucks releases every duck and clears hold timers', () => {
  const { timer, bus } = setup()
  const a = bus.duck({ holdMs: 10000, attackMs: 0 })
  const b = bus.duck({ targets: ['sfx'], factor: 0.2, holdMs: 10000, attackMs: 0 })
  const c = bus.duck({ targets: ['voice'], factor: 0.4, attackMs: 0, releaseMs: 100 })
  assert.equal(timer.pending, 2)

  bus.releaseAllDucks(true)
  assert.equal(timer.pending, 0)
  assert.deepEqual(bus.getDucks(), [])
  assert.equal(bus.getNodes().buses.music.duck.gain.value, 1)
  assert.equal(bus.getNodes().buses.sfx.duck.gain.value, 1)
  assert.equal(bus.getNodes().buses.voice.duck.gain.value, 1)
  a.release(); b.release(); c.release()
  assert.deepEqual(bus.getDucks(), [])
})

// ---------------------------------------------------------------------------
// Pause / resume
// ---------------------------------------------------------------------------

test('pause/resume: suspend and resume the context, idempotent, and safe before init', async () => {
  const ctx = new FakeAudioContext({ initialState: 'suspended' })
  const bus = new AudioBus({ context: ctx, storage: null })

  assert.equal(bus.paused, false)
  await bus.start()
  assert.equal(ctx.state, 'running')
  assert.deepEqual(ctx.calls, ['resume'])

  await bus.pause()
  assert.equal(bus.paused, true)
  assert.equal(ctx.state, 'suspended')
  assert.equal(bus.snapshot().paused, true)
  await bus.pause()
  assert.deepEqual(ctx.calls, ['resume', 'suspend'])

  await bus.resume()
  assert.equal(bus.paused, false)
  assert.equal(ctx.state, 'running')
  await bus.resume() // already running: no extra context call
  assert.deepEqual(ctx.calls, ['resume', 'suspend', 'resume'])

  // pause before init: start() must not resume the context until resume() is called
  const ctx2 = new FakeAudioContext()
  let created = 0
  const bus2 = new AudioBus({ createContext: () => { created += 1; return ctx2 }, storage: null })
  await bus2.pause()
  assert.equal(bus2.paused, true)
  assert.equal(created, 0)
  await bus2.start()
  assert.equal(created, 1)
  assert.equal(ctx2.state, 'suspended')
  assert.deepEqual(ctx2.calls, [])
  await bus2.resume()
  assert.equal(ctx2.state, 'running')
  assert.equal(bus2.paused, false)
  assert.deepEqual(ctx2.calls, ['resume'])
})

test('pause/resume: a rejecting context call rolls the paused flag back', async () => {
  const ctx = new FakeAudioContext({ initialState: 'running' })
  const bus = new AudioBus({ context: ctx, storage: null })

  ctx.failNext = 'suspend'
  await assert.rejects(bus.pause(), /suspend failed/)
  assert.equal(bus.paused, false)
  assert.equal(ctx.state, 'running')

  await bus.pause()
  assert.equal(bus.paused, true)
  assert.equal(ctx.state, 'suspended')

  ctx.failNext = 'resume'
  await assert.rejects(bus.resume(), /resume failed/)
  assert.equal(bus.paused, true)
  assert.equal(ctx.state, 'suspended')

  await bus.resume()
  assert.equal(bus.paused, false)
  assert.equal(ctx.state, 'running')
})

// ---------------------------------------------------------------------------
// Change notifications
// ---------------------------------------------------------------------------

test('onChange notifies on mixer changes, isolates listener errors and unsubscribes', () => {
  const ctx = new FakeAudioContext()
  const bus = new AudioBus({ context: ctx, storage: null })
  const seen = []
  const off = bus.onChange((snap) => seen.push({ music: snap.volumes.music, paused: snap.paused, ducks: snap.ducks.length }))
  bus.onChange(() => { throw new Error('listener boom') })

  bus.setVolume('music', 0.3)
  assert.deepEqual(seen.at(-1), { music: 0.3, paused: false, ducks: 0 })

  const handle = bus.duck({ attackMs: 0, releaseMs: 0 })
  assert.equal(seen.at(-1).ducks, 1)
  handle.release()
  assert.equal(seen.at(-1).ducks, 0)

  const count = seen.length
  off()
  bus.setVolume('music', 0.4)
  assert.equal(seen.length, count)
})

// ---------------------------------------------------------------------------
// Dispose
// ---------------------------------------------------------------------------

test('dispose: clears duck timers, disconnects the graph, closes the context, is idempotent', async () => {
  const ctx = new FakeAudioContext({ initialState: 'running' })
  const timer = new FakeTimer(ctx)
  const bus = new AudioBus({ context: ctx, storage: null, timer })
  const handle = bus.duck({ holdMs: 5000, attackMs: 0 })
  assert.equal(timer.pending, 1)
  const nodes = bus.getNodes()

  await bus.dispose()
  assert.equal(bus.closed, true)
  assert.equal(bus.initialized, false)
  assert.equal(bus.contextState, null)
  assert.equal(bus.getNodes(), null)
  assert.equal(timer.pending, 0)
  assert.equal(ctx.state, 'closed')
  assert.deepEqual(ctx.calls, ['close'])
  assert.deepEqual(bus.getDucks(), [])

  for (const id of LEAF_BUS_IDS) {
    assert.equal(nodes.buses[id].volume.disconnectCount, 1)
    assert.equal(nodes.buses[id].duck.disconnectCount, 1)
  }
  assert.equal(nodes.master.disconnectCount, 1)

  await bus.dispose() // idempotent
  assert.equal(ctx.calls.filter((c) => c === 'close').length, 1)

  assert.throws(() => bus.setVolume('music', 0.5), /disposed/)
  assert.throws(() => bus.duck(), /disposed/)
  await assert.rejects(bus.pause(), /disposed/)
  await assert.rejects(bus.resume(), /disposed/)
  assert.throws(() => bus.init(), /disposed/)
  handle.release() // no throw after dispose
  assert.equal(bus.getVolume('music'), 0.6) // reads still work
})

// ---------------------------------------------------------------------------
// GA-02 regression (REVIEW-GAMEPLAY-AUDIO): pause()/resume() async races
// ---------------------------------------------------------------------------

test('GA-02: resume() racing an in-flight suspend() ends with a running context and paused=false', async () => {
  const ctx = new FakeAudioContext({ initialState: 'running' })
  const originalSuspend = ctx.suspend.bind(ctx)
  let releaseSuspend = null
  ctx.suspend = async () => {
    ctx.calls.push('suspend')
    await new Promise((resolve) => { releaseSuspend = resolve })
    ctx.state = 'suspended'
  }
  const bus = new AudioBus({ context: ctx, storage: null })
  const p1 = bus.pause()
  await new Promise((r) => setTimeout(r, 0))
  assert.equal(typeof releaseSuspend, 'function', 'suspend is in flight')
  assert.equal(bus.paused, true)
  const p2 = bus.resume()
  assert.equal(bus.paused, false)
  releaseSuspend()
  await Promise.all([p1, p2])
  assert.equal(bus.paused, false, 'paused flag matches the latest request')
  assert.equal(ctx.state, 'running', 'context must not stay suspended after the race')
  assert.deepEqual(ctx.calls, ['suspend', 'resume'])
  // subsequent pause/resume still work normally (restore the real suspend first)
  ctx.suspend = originalSuspend
  await bus.pause()
  assert.equal(ctx.state, 'suspended')
  await bus.resume()
  assert.equal(ctx.state, 'running')
})

test('GA-02: pause() racing an in-flight resume() ends with a suspended context and paused=true', async () => {
  const ctx = new FakeAudioContext({ initialState: 'running' })
  const bus = new AudioBus({ context: ctx, storage: null })
  await bus.pause()
  assert.equal(ctx.state, 'suspended')
  let releaseResume = null
  ctx.resume = async () => {
    ctx.calls.push('resume')
    await new Promise((resolve) => { releaseResume = resolve })
    ctx.state = 'running'
  }
  const p1 = bus.resume()
  await new Promise((r) => setTimeout(r, 0))
  assert.equal(typeof releaseResume, 'function', 'resume is in flight')
  assert.equal(bus.paused, false)
  const p2 = bus.pause()
  assert.equal(bus.paused, true)
  releaseResume()
  await Promise.all([p1, p2])
  assert.equal(bus.paused, true, 'paused flag matches the latest request')
  assert.equal(ctx.state, 'suspended', 'context must not stay running after the race')
  assert.deepEqual(ctx.calls, ['suspend', 'resume', 'suspend'])
})

test('GA-02: rapid pause/resume toggles converge to the last request', async () => {
  const ctx = new FakeAudioContext({ initialState: 'running' })
  const bus = new AudioBus({ context: ctx, storage: null })
  await Promise.all([bus.pause(), bus.resume(), bus.pause(), bus.resume(), bus.pause()])
  assert.equal(bus.paused, true)
  assert.equal(ctx.state, 'suspended')
  await bus.resume()
  assert.equal(bus.paused, false)
  assert.equal(ctx.state, 'running')
})

