/**
 * avatarFootsteps — pure unit tests (2026-12-20, user feedback: 跑动/走路 声效).
 * No Web Audio needed: pure recipe functions + a recording spy sink.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  AvatarFootsteps,
  FOOTSTEP_GAIT_GAIN,
  FOOTSTEP_SURFACES,
  FOOTSTEP_SURFACE_LABELS,
  WebAudioFootstepSink,
  footstepSurfaceForContext,
  footstepSurfaceForTerrain,
  footstepVoiceSpec,
} from '../../src/game/avatarFootsteps.ts'
import { AudioBus } from '../../src/audio/audioBus.ts'

function footstep(over = {}) {
  return { type: 'footstep', time: 0.4, foot: 'left', state: 'walk', terrain: 'flat', speed: 1.35, intensity: 0.45, stepIndex: 1, phase: 0, ...over }
}

test('footstep material: terrain → stone / stairs / earth, and context fallback', () => {
  assert.deepEqual([...FOOTSTEP_SURFACES], ['stone', 'stairs', 'earth'])
  assert.equal(FOOTSTEP_SURFACE_LABELS.stone, '青石板')
  assert.equal(footstepSurfaceForTerrain('flat'), 'stone')
  assert.equal(footstepSurfaceForTerrain('uphill'), 'earth')
  assert.equal(footstepSurfaceForTerrain('downhill'), 'earth')
  assert.equal(footstepSurfaceForTerrain('stairsUp'), 'stairs')
  assert.equal(footstepSurfaceForTerrain('stairsDown'), 'stairs')
  // flat ground falls back to the zone paving; terrain wins when non-flat
  assert.equal(footstepSurfaceForContext('flat', 'stairs'), 'stairs')
  assert.equal(footstepSurfaceForContext('flat', 'street'), 'stone')
  assert.equal(footstepSurfaceForContext('uphill', 'stairs'), 'earth')
  assert.equal(footstepSurfaceForContext('flat', null), 'stone')
})

test('footstep recipe: walk < jog < run < sprint loudness + intensity within a gait', () => {
  const walk = footstepVoiceSpec(footstep({ state: 'walk', intensity: 0.45 }))
  const jog = footstepVoiceSpec(footstep({ state: 'jog', intensity: 0.6 }))
  const run = footstepVoiceSpec(footstep({ state: 'run', intensity: 0.8 }))
  const sprint = footstepVoiceSpec(footstep({ state: 'sprint', intensity: 1 }))
  assert.ok(walk.gain < jog.gain && jog.gain < run.gain && run.gain < sprint.gain, [walk.gain, jog.gain, run.gain, sprint.gain].join(' '))
  assert.equal(FOOTSTEP_GAIT_GAIN.walk < FOOTSTEP_GAIT_GAIN.jog, true)
  assert.equal(FOOTSTEP_GAIT_GAIN.jog < FOOTSTEP_GAIT_GAIN.run, true)
  assert.equal(FOOTSTEP_GAIT_GAIN.run < FOOTSTEP_GAIT_GAIN.sprint, true)
  const quiet = footstepVoiceSpec(footstep({ state: 'run', intensity: 0.3 }))
  assert.ok(quiet.gain < run.gain, 'lower intensity → lower gain')
  assert.ok(walk.gain > 0.2 && sprint.gain <= 1, 'gain stays audible and <= 1')
  for (const s of [walk, jog, run, sprint]) assert.ok(s.durationSec >= 0.05 && s.durationSec <= 0.25)
})

test('footstep recipe: material timbre differs — stone click, stairs ring, earth thump', () => {
  const stone = footstepVoiceSpec(footstep({ terrain: 'flat' }))
  const stairs = footstepVoiceSpec(footstep({ terrain: 'stairsUp' }))
  const earth = footstepVoiceSpec(footstep({ terrain: 'uphill' }))
  assert.equal(stone.surface, 'stone')
  assert.equal(stairs.surface, 'stairs')
  assert.equal(earth.surface, 'earth')
  assert.ok(stairs.clickHz > stone.clickHz, 'stairs brighter click than stone')
  assert.ok(stone.clickHz > earth.clickHz * 2, 'stone click far brighter than earth')
  assert.ok(earth.bodyHz < stone.bodyHz, 'earth has the lowest thud')
  assert.ok(earth.durationSec > stone.durationSec && stone.durationSec > stairs.durationSec, 'durations: earth > stone > stairs')
  assert.ok(earth.noiseGain > stairs.noiseGain, 'earth is a noise scuff, stairs a click')
})

test('footstep recipe: deterministic foot/step variation without changing loudness', () => {
  const a = footstepVoiceSpec(footstep({ stepIndex: 3, foot: 'left' }))
  const b = footstepVoiceSpec(footstep({ stepIndex: 3, foot: 'left' }))
  assert.deepEqual(a, b)
  const right = footstepVoiceSpec(footstep({ stepIndex: 3, foot: 'right' }))
  assert.notEqual(a.pitch, right.pitch)
  assert.ok(a.pitch > 0.84 && a.pitch < 1.18)
  assert.ok(Math.abs(a.gain - right.gain) < 1e-12)
  const next = footstepVoiceSpec(footstep({ stepIndex: 4, foot: 'left' }))
  assert.notEqual(a.pitch, next.pitch)
})

class SpySink {
  constructor() { this.specs = []; this.disposed = false }
  play(spec) { this.specs.push(spec) }
  audioState() { return 'running' }
  dispose() { this.disposed = true }
}

test('AvatarFootsteps: consumes only footstep events, counts, volume and material override', () => {
  const sink = new SpySink()
  const fx = new AvatarFootsteps({ sink, volume: 1 })
  const events = [
    { type: 'stateChange', time: 0.1, from: 'idle', to: 'walk', reason: 'speed', speed: 1 },
    footstep({ stepIndex: 1, state: 'walk', intensity: 0.45 }),
    { type: 'landing', time: 0.2, speed: 3, hardness: 0.3, duration: 0.2, airTime: 0.2, terrain: 'flat' },
    footstep({ stepIndex: 2, state: 'run', intensity: 0.8, foot: 'right' }),
    footstep({ stepIndex: 3, state: 'sprint', intensity: 1, terrain: 'stairsUp', foot: 'left' }),
  ]
  assert.equal(fx.handleEvents(events), 3)
  assert.equal(sink.specs.length, 3)
  assert.deepEqual(sink.specs.map((s) => s.state), ['walk', 'run', 'sprint'])
  assert.deepEqual(sink.specs.map((s) => s.surface), ['stone', 'stone', 'stairs'])
  assert.ok(sink.specs[0].gain < sink.specs[1].gain && sink.specs[1].gain < sink.specs[2].gain)
  let snap = fx.snapshot()
  assert.equal(snap.played, 3)
  assert.equal(snap.dropped, 0)
  assert.equal(snap.audioState, 'running')
  assert.deepEqual(snap.last, { state: 'sprint', terrain: 'stairsUp', surface: 'stairs', foot: 'left', intensity: 1, gain: sink.specs[2].gain, stepIndex: 3 })

  // volume scales gain (and 0 mutes → dropped)
  fx.setVolume(0.5)
  fx.handle(footstep({ stepIndex: 4, state: 'walk', intensity: 0.45 }))
  assert.ok(Math.abs(sink.specs[3].gain - sink.specs[0].gain * 0.5) < 1e-9)
  fx.setVolume(0)
  assert.equal(fx.handle(footstep()), false)
  assert.equal(fx.snapshot().dropped, 1)
  fx.setVolume(1)

  // surface override (app uses flat→zone paving)
  const fx2 = new AvatarFootsteps({ sink: new SpySink(), surfaceFor: (ev) => (ev.terrain === 'uphill' ? 'stairs' : 'earth') })
  fx2.handle(footstep({ terrain: 'flat' }))
  assert.equal(fx2.snapshot().last.surface, 'earth')
  assert.equal(fx2.snapshot().played, 1)

  // disabled → dropped, no sink call
  fx.setEnabled(false)
  assert.equal(fx.handle(footstep()), false)
  assert.equal(fx.snapshot().enabled, false)
  assert.equal(sink.specs.length, 4)

  fx.dispose()
  assert.equal(sink.disposed, true)
})

test('AvatarFootsteps: missing sink / no AudioContext is safe (silent no-crash path)', () => {
  const fx = new AvatarFootsteps({ sink: null })
  assert.equal(fx.handle(footstep()), false)
  assert.equal(fx.snapshot().dropped, 1)
  assert.equal(fx.snapshot().hasSink, false)
  const disabled = new AvatarFootsteps({ sink: new SpySink(), enabled: false })
  assert.equal(disabled.handle(footstep()), false)
  assert.equal(disabled.snapshot().played, 0)
  // WebAudioFootstepSink with no browser AudioContext never throws
  const sink = new WebAudioFootstepSink(() => null)
  assert.doesNotThrow(() => sink.play(footstepVoiceSpec(footstep())))
  assert.equal(sink.audioState(), null)
})

// ---------------------------------------------------------------------------
// GA-05 regression (REVIEW-GAMEPLAY-AUDIO): footsteps reuse the shared AudioBus
// ---------------------------------------------------------------------------

function makeFootstepCtx(initialState = 'running') {
  const param = () => ({
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    cancelScheduledValues() {},
  })
  const ctx = {
    state: initialState,
    sampleRate: 48000,
    currentTime: 2,
    resumeCalls: 0,
    suspendCalls: 0,
    closeCalls: 0,
    destination: { id: 'destination' },
    gains: [],
    createGain() {
      const n = { gain: param(), connected: null, connect(d) { this.connected = d; return d }, disconnect() {} }
      ctx.gains.push(n)
      return n
    },
    createBufferSource() { return { buffer: null, loop: false, connected: null, connect(d) { this.connected = d; return d }, start() {}, stop() {} } },
    createBiquadFilter() { return { type: '', frequency: param(), Q: { value: 0 }, connect(d) { return d } } },
    createOscillator() { return { type: '', frequency: param(), connect(d) { return d }, start() {}, stop() {} } },
    createBuffer(_c, len) { return { getChannelData() { return new Float32Array(len) } } },
    async resume() { ctx.resumeCalls += 1; ctx.state = 'running' },
    async suspend() { ctx.suspendCalls += 1; ctx.state = 'suspended' },
    async close() { ctx.closeCalls += 1; ctx.state = 'closed' },
  }
  return ctx
}

test('GA-05: shared AudioBus sink reuses its context, routes into the sfx input, and never resumes/closes it', () => {
  const ctx = makeFootstepCtx('suspended')
  const sfxInput = { id: 'sfx-input' }
  let requested = null
  const bus = { getContext: () => ctx, getInput: (id) => { requested = id; return sfxInput } }
  const sink = new WebAudioFootstepSink({ bus })
  sink.play(footstepVoiceSpec(footstep()))
  assert.equal(requested, 'sfx')
  assert.ok(ctx.gains.length >= 1, 'step envelope gains created')
  assert.equal(ctx.gains[0].connected, sfxInput, 'master gain routes into the AudioBus sfx input')
  assert.equal(ctx.resumeCalls, 0, 'must not resume a paused shared context from the fixed tick')
  assert.equal(sink.audioState(), 'suspended', 'audioState reflects the shared context state')
  sink.dispose()
  assert.equal(ctx.closeCalls, 0, 'disposing footsteps must not close the shared AudioBus context')
})

test('GA-05: AvatarFootsteps({ bus }) — pause on the shared bus also silences footstep sink state; no extra context', () => {
  const ctx = makeFootstepCtx('running')
  const sfxInput = { id: 'sfx-input' }
  const bus = { getContext: () => ctx, getInput: () => sfxInput }
  const fx = new AvatarFootsteps({ bus, volume: 1 })
  assert.equal(fx.handle(footstep()), true)
  assert.equal(fx.snapshot().audioState, 'running')
  ctx.state = 'suspended' // AudioBus.pause() suspended the shared context
  assert.equal(fx.handle(footstep({ stepIndex: 2 })), true)
  assert.equal(fx.snapshot().audioState, 'suspended')
  assert.equal(ctx.resumeCalls, 0)
  fx.dispose()
  assert.equal(ctx.closeCalls, 0)
})

test('GA-05: shared-bus sink waits for the bus context (no second AudioContext) then starts routing', () => {
  const ctx = makeFootstepCtx('running')
  let current = null
  const sfxInput = { id: 'sfx-input' }
  const bus = { getContext: () => current, getInput: () => sfxInput }
  const sink = new WebAudioFootstepSink({ bus })
  sink.play(footstepVoiceSpec(footstep()))
  assert.equal(sink.audioState(), null, 'bus not started yet: silent, no private context')
  current = ctx
  sink.play(footstepVoiceSpec(footstep()))
  assert.equal(sink.audioState(), 'running')
  assert.equal(ctx.gains[0].connected, sfxInput)
})

test('GA-05: a standalone (own-context) sink still resumes and closes exactly its own context', () => {
  const ctx = makeFootstepCtx('suspended')
  const sink = new WebAudioFootstepSink({ factory: () => ctx })
  sink.play(footstepVoiceSpec(footstep()))
  assert.equal(ctx.resumeCalls, 1, 'standalone sink keeps its legacy resume behaviour')
  assert.equal(ctx.gains[0].connected, ctx.destination)
  sink.dispose()
  assert.equal(ctx.closeCalls, 1)
})

test('GA-05: AudioBus.pause() suspends the very context footsteps use; dispose closes it once', async () => {
  const ctx = makeFootstepCtx('running')
  const bus = new AudioBus({ context: ctx, storage: null })
  const fx = new AvatarFootsteps({ bus, volume: 1 })
  assert.equal(fx.handle(footstep()), true)
  assert.equal(fx.snapshot().audioState, 'running')
  await bus.pause()
  assert.equal(ctx.state, 'suspended')
  assert.equal(fx.snapshot().audioState, 'suspended', 'footstep sink observes the suspended shared context')
  assert.equal(fx.handle(footstep({ stepIndex: 2 })), true)
  assert.equal(ctx.resumeCalls, 0, 'footsteps must not wake the paused shared context')
  await bus.resume()
  assert.equal(ctx.state, 'running')
  fx.dispose()
  assert.equal(ctx.closeCalls, 0)
  await bus.dispose()
  assert.equal(ctx.closeCalls, 1)
})

