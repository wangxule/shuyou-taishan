/**
 * AudioDirector unit tests (task-62) — engine-free: fake Web Audio context.
 *
 * Verifies the app-level layer on top of AudioBus: lazy context creation from start(),
 * 11-gain bus graph + 5 oscillator beds, cue notes on the leaf inputs, dialogue duck
 * (-9 dB on music+ambience) and release, pause/resume, and graceful fallback when
 * Web Audio is unavailable. No browser required.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { AudioBus } from '../../src/audio/audioBus.ts'
import { AudioDirector } from '../../src/audio/audioDirector.ts'

class FakeParam {
  constructor(value = 1) { this.value = value; this.calls = [] }
  setValueAtTime(v, t) { this.value = v; this.calls.push(['set', v, t]); return this }
  linearRampToValueAtTime(v, t) { this.value = v; this.calls.push(['lin', v, t]); return this }
  exponentialRampToValueAtTime(v, t) { this.value = v; this.calls.push(['exp', v, t]); return this }
  cancelScheduledValues(t) { this.calls.push(['cancel', t]); return this }
}
class FakeGain {
  constructor(ctx) { this.ctx = ctx; this.gain = new FakeParam(1); this.connections = [] }
  connect(d) { this.connections.push(d); return d }
  disconnect() { this.connections = [] }
}
class FakeOscillator {
  constructor(ctx) { this.ctx = ctx; this.frequency = new FakeParam(440); this.type = 'sine'; this.connections = []; this.started = false; this.stopped = false }
  connect(d) { this.connections.push(d); return d }
  start(t) { this.started = true; this.startAt = t }
  stop(t) { this.stopped = true; this.stopAt = t }
}
class FakeAudioContext {
  constructor() {
    this.currentTime = 0
    this.state = 'suspended'
    this.destination = { connect() {} }
    this.gains = []
    this.oscillators = []
    this.resumed = 0
    this.suspended = 0
    this.closed = false
  }
  createGain() { const g = new FakeGain(this); this.gains.push(g); return g }
  createOscillator() { const o = new FakeOscillator(this); this.oscillators.push(o); return o }
  async resume() { this.resumed += 1; this.state = 'running' }
  async suspend() { this.suspended += 1; this.state = 'suspended' }
  async close() { this.closed = true; this.state = 'closed' }
}

const tick = () => new Promise((r) => setTimeout(r, 0))
const startedDirector = async () => {
  const ctx = new FakeAudioContext()
  const director = new AudioDirector({ createContext: () => ctx, storage: null })
  const ok = await director.start()
  assert.equal(ok, true)
  return { director, ctx }
}

test('audioDirector: start() lazily creates the context, builds the 11-gain bus graph + 5 bed oscillators', async () => {
  const ctx = new FakeAudioContext()
  const d = new AudioDirector({ createContext: () => ctx, storage: null })
  assert.equal(d.status().started, false)
  assert.equal(d.status().initialized, false)
  assert.equal(ctx.gains.length, 0, 'no Web Audio graph before a user gesture')
  assert.equal(await d.start(), true)
  const s = d.status()
  assert.equal(s.started, true)
  assert.equal(s.initialized, true)
  assert.equal(s.contextState, 'running')
  assert.equal(s.beds, true)
  assert.equal(s.lastError, null)
  assert.equal(ctx.gains.length, 11 + 5, '11 bus gains (master + 5 volume + 5 duck) + 5 bed oscillator gains')
  assert.equal(ctx.oscillators.length, 5, '2 ambience drone + 3 music pad oscillators')
  for (const osc of ctx.oscillators) assert.equal(osc.connections.length, 1)
  for (const osc of ctx.oscillators) assert.equal(osc.connections[0].connections.length, 1, 'bed gain -> leaf bus input')
  assert.ok(ctx.oscillators.every((o) => o.started && !o.stopped))
  assert.equal(ctx.resumed, 1)
  await d.dispose()
  assert.equal(ctx.closed, true)
  assert.equal(d.status().started, false)
})

test('audioDirector: cue() counts are always tracked; notes reach the right leaf bus after start()', async () => {
  const ctx = new FakeAudioContext()
  const d = new AudioDirector({ createContext: () => ctx, storage: null })
  d.cue('ui')
  d.cue('stamp')
  assert.equal(ctx.oscillators.length, 0, 'cues before start() are counted only')
  assert.deepEqual(d.status().cueCounts, { ui: 1, stamp: 1 })
  await d.start()
  const beds = ctx.oscillators.length
  d.cue('ui')
  assert.equal(ctx.oscillators.length, beds + 1)
  assert.equal(d.status().cueCounts.ui, 2)
  d.cue('stamp')
  assert.equal(ctx.oscillators.length, beds + 1 + 3, 'stamp cue = 3-note chime')
  const notes = ctx.oscillators.slice(beds)
  for (const note of notes) {
    assert.equal(note.started, true)
    assert.equal(note.stopped, true)
    assert.equal(note.connections.length, 1)
    assert.equal(note.connections[0].connections.length, 1, 'gain -> bus input gain')
  }
  assert.equal(d.status().lastError, null)
  await d.dispose()
})

test('audioDirector: dialogueOpen ducks music+ambience by -9 dB, dialogueClose releases the same duck', async () => {
  const { director: d, ctx } = await startedDirector()
  assert.equal(d.status().duckActive, false)
  const baseMusic = d.bus.getEffectiveGain('music')
  const baseAmbience = d.bus.getEffectiveGain('ambience')
  const baseSfx = d.bus.getEffectiveGain('sfx')
  assert.ok(Math.abs(baseMusic - 0.48) < 1e-9)
  d.dialogueOpen()
  assert.equal(d.status().duckActive, true)
  assert.equal(d.status().ducks, 1)
  const ducks = d.bus.getDucks()
  assert.equal(ducks.length, 1)
  assert.equal(ducks[0].owner, 'gameplay:dialogue')
  assert.deepEqual([...ducks[0].targets].sort(), ['ambience', 'music'])
  assert.ok(Math.abs(ducks[0].depthDb - -9) < 1e-6)
  assert.equal(ducks[0].phase, 'active')
  const factor = Math.pow(10, -9 / 20)
  assert.ok(Math.abs(d.bus.getEffectiveGain('music') - baseMusic * factor) < 1e-9)
  assert.ok(Math.abs(d.bus.getEffectiveGain('ambience') - baseAmbience * factor) < 1e-9)
  assert.ok(Math.abs(d.bus.getEffectiveGain('sfx') - baseSfx) < 1e-9, 'sfx not ducked')
  assert.equal(d.status().cueCounts.dialogue, 1, 'dialogueOpen also plays a voice blip')
  d.dialogueClose()
  assert.equal(d.status().duckActive, false)
  const after = d.bus.getDucks()
  assert.equal(after.length, 1)
  assert.equal(after[0].phase, 'releasing')
  d.bus.releaseAllDucks(true)
  assert.equal(d.bus.getDucks().length, 0)
  assert.ok(Math.abs(d.bus.getEffectiveGain('music') - baseMusic) < 1e-9, 'music gain restored after release')
  await d.dispose()
})

test('audioDirector: pause()/resume() suspend and resume the shared AudioContext', async () => {
  const { director: d, ctx } = await startedDirector()
  d.pause()
  await tick()
  assert.equal(d.bus.paused, true)
  assert.equal(ctx.state, 'suspended')
  assert.equal(d.status().paused, true)
  d.resume()
  await tick()
  assert.equal(d.bus.paused, false)
  assert.equal(ctx.state, 'running')
  assert.equal(d.status().paused, false)
  await d.dispose()
})

test('audioDirector: no Web Audio / blocked autoplay degrades to a silent no-op (never throws)', async () => {
  const d = new AudioDirector({ createContext: () => { throw new Error('no audio device') }, storage: null })
  assert.equal(await d.start(), false)
  const s = d.status()
  assert.equal(s.started, false)
  assert.match(s.lastError, /no audio device/)
  d.cue('stamp')
  d.dialogueOpen()
  d.dialogueClose()
  assert.equal(d.status().cueCounts.stamp, 1)
  assert.equal(d.status().duckActive, false)
  assert.equal(d.status().ducks, 0)
  d.pause()
  d.resume()
  await d.dispose()
})

test('audioDirector: accepts an injected AudioBus (stub seam) and exposes its snapshot', async () => {
  const ctx = new FakeAudioContext()
  const bus = new AudioBus({ context: ctx, storage: null, autoPersist: false })
  const d = new AudioDirector({ bus })
  assert.equal(d.bus, bus)
  assert.equal(d.status().initialized, true)
  assert.equal(await d.start(), true)
  d.cue('quest')
  assert.equal(d.status().cueCounts.quest, 1)
  assert.ok(d.status().bus.effectiveGains.master > 0)
  await d.dispose()
  assert.equal(bus.closed, true)
})
