/**
 * panoramaAudio.test.mjs — task-111 audio experience unit tests.
 *
 * Covers: the six-movement music score + manifest consistency, the pure
 * soundscape mix planner, AI guide config / offline retrieval / prompt / AI
 * request+fallback, and the AudioExperience playback core (music crossfade,
 * ambience gains, narration/duck/subtitles, AI ask) over a stub AudioContext.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

import { AudioBus } from '../../src/audio/audioBus.ts'
import {
  MUSIC_SECTION_IDS,
  MUSIC_SECTIONS,
  FULL_ROUTE_S_MAX,
  MUSIC_CROSSFADE_MS,
  musicSectionFor,
  musicSectionById,
  musicSectionProgress,
  musicSectionBoundaries,
} from '../../src/audio/musicScore.ts'
import {
  SOUNDSCAPE_LAYER_IDS,
  SOUNDSCAPE_LAYERS,
  SOUNDSCAPE_ACTIVE_MIN,
  computeSoundscape,
  soundscapeFromView,
  daylightFromHour,
  soundscapeClockFromHour,
} from '../../src/audio/soundscape.ts'
import {
  AI_GUIDE_STORAGE_KEY,
  DEFAULT_AI_GUIDE_CONFIG,
  sanitizeAiGuideConfig,
  loadAiGuideConfig,
  saveAiGuideConfig,
  isAiGuideConfigured,
  chatCompletionsUrl,
  normalizeForSearch,
  stationMentionedIn,
  answerGuideOffline,
  buildGuidePrompt,
  askAiGuide,
  suggestedQuestions,
} from '../../src/audio/aiGuide.ts'
import { AudioExperience } from '../../src/audio/audioExperience.ts'
import { formatGuideTime, guideProgressPercent, guideStationOption } from '../../src/ui/audioGuidePanel.ts'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..', '..')
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'))
const GUIDE = readJson('public/audio/guide.json')
const MUSIC_MANIFEST = readJson('public/audio/music/manifest.json')
const AMBIENCE_MANIFEST = readJson('public/audio/ambience/manifest.json')
const AUDIO_MANIFEST = readJson('public/audio/manifest.json')
const ROUTE_STATIONS = readJson('world-src/route-stations.json')
const sha256File = (rel) => createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex')

const approx = (actual, expected, eps = 1e-6, msg = '') => {
  assert.ok(Math.abs(actual - expected) <= eps, `${msg} got ${actual} expected ${expected}`)
}

// ---------------------------------------------------------------------------
// Stub Web Audio context with buffer sources + AudioParam timeline
// ---------------------------------------------------------------------------

class FakeParam {
  constructor(ctx, initial = 1) { this.ctx = ctx; this.initial = initial; this.events = [] }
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
      return cur
    }
    return cur
  }
  setValueAtTime(value, time) { this.events.push({ type: 'set', value, time }); this.events.sort((a, b) => a.time - b.time); return this }
  linearRampToValueAtTime(value, time) { this.events.push({ type: 'linear', value, time }); this.events.sort((a, b) => a.time - b.time); return this }
  cancelScheduledValues(time) { this.events = this.events.filter((e) => e.time < time); return this }
}

class FakeGain {
  constructor(ctx) { this.ctx = ctx; this.gain = new FakeParam(ctx, 1); this.connections = []; this.disconnected = false }
  connect(d) { this.connections.push(d); return d }
  disconnect() { this.disconnected = true; this.connections = [] }
}

class FakeSource {
  constructor(ctx) { this.ctx = ctx; this.buffer = null; this.loop = false; this.onended = null; this.connections = []; this.started = false; this.stopped = false; this.startAt = null; this.stopAt = null }
  connect(d) { this.connections.push(d); return d }
  start(t = 0) { this.started = true; this.startAt = t }
  stop(t = 0) { this.stopped = true; this.stopAt = t }
  emitEnded() { if (typeof this.onended === 'function') this.onended() }
}

class FakeCtx {
  constructor() {
    this.currentTime = 0
    this.state = 'suspended'
    this.destination = { kind: 'destination' }
    this.gains = []
    this.sources = []
    this.decoded = 0
    this.resumeCalls = 0
    this.suspendCalls = 0
    this.closed = false
  }
  createGain() { const g = new FakeGain(this); this.gains.push(g); return g }
  createBufferSource() { const s = new FakeSource(this); this.sources.push(s); return s }
  async decodeAudioData(data) { this.decoded += 1; return { duration: 30, bytes: data?.byteLength ?? 0 } }
  async resume() { this.resumeCalls += 1; this.state = 'running' }
  async suspend() { this.suspendCalls += 1; this.state = 'suspended' }
  async close() { this.closed = true; this.state = 'closed' }
  advance(sec) { this.currentTime = Math.round((this.currentTime + sec) * 1e9) / 1e9 }
}

function makeFetch() {
  const calls = []
  const impl = async (url) => {
    calls.push(String(url))
    if (String(url).endsWith('audio/guide.json')) return { ok: true, status: 200, json: async () => GUIDE, arrayBuffer: async () => new ArrayBuffer(8) }
    return { ok: true, status: 200, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(16) }
  }
  impl.calls = calls
  return impl
}

async function setupExperience() {
  const ctx = new FakeCtx()
  const bus = new AudioBus({ context: ctx, storage: null })
  const fetchImpl = makeFetch()
  const exp = new AudioExperience({ bus, fetchImpl })
  assert.equal(await exp.start(), true)
  await exp.whenReady()
  return { ctx, bus, exp, fetchImpl }
}

function ambienceGainMap(ctx, bus) {
  const input = bus.getInput('ambience')
  const gains = ctx.gains.filter((g) => g.connections.includes(input))
  const out = {}
  SOUNDSCAPE_LAYER_IDS.forEach((id, i) => { out[id] = gains[i] })
  return out
}

// ---------------------------------------------------------------------------
// assets + manifests
// ---------------------------------------------------------------------------

test('panorama audio: 6 music tracks + 8 ambience loops + 26 stations + 28 POIs exist and hashes match manifests', () => {
  assert.equal(MUSIC_SECTIONS.length, 6)
  assert.equal(SOUNDSCAPE_LAYERS.length, 8)
  assert.equal(GUIDE.stations.length, 26)
  assert.equal(GUIDE.pois.length, 28)
  assert.deepEqual(MUSIC_MANIFEST.tracks.map((t) => t.id), [...MUSIC_SECTION_IDS])
  assert.deepEqual(AMBIENCE_MANIFEST.layers.map((l) => l.id), [...SOUNDSCAPE_LAYER_IDS])
  assert.deepEqual(GUIDE.stations.map((s) => s.id), ROUTE_STATIONS.stations.map((s) => s.id))
  assert.equal(AUDIO_MANIFEST.schemaVersion, 'taishan-audio-2')
  assert.equal(AUDIO_MANIFEST.music.tracks.length, 6)
  assert.equal(AUDIO_MANIFEST.ambience.layers.length, 8)
  assert.equal(AUDIO_MANIFEST.guide.stationCount, 26)
  assert.equal(AUDIO_MANIFEST.guide.poiCount, 28)
  assert.ok(AUDIO_MANIFEST.guide.totalDurationSec > 2000, 'total narration duration ' + AUDIO_MANIFEST.guide.totalDurationSec)

  for (let i = 0; i < 6; i++) {
    const sec = MUSIC_SECTIONS[i]
    const tr = MUSIC_MANIFEST.tracks[i]
    assert.equal(sec.id, tr.id)
    assert.equal(sec.title, tr.title)
    assert.equal(sec.bpm, tr.bpm)
    assert.equal(sec.bars, tr.bars)
    assert.equal(sec.asset, tr.file)
    assert.equal(sec.loopSec, tr.loopSec)
    assert.ok(fs.existsSync(path.join(ROOT, 'public', sec.asset)), 'missing ' + sec.asset)
    assert.equal(fs.statSync(path.join(ROOT, 'public', sec.asset)).size, tr.bytes)
    assert.equal(sha256File(path.join('public', sec.asset)), tr.sha256)
  }
  for (let i = 0; i < 8; i++) {
    const spec = SOUNDSCAPE_LAYERS[i]
    const ly = AMBIENCE_MANIFEST.layers[i]
    assert.equal(spec.id, ly.id)
    assert.equal(spec.asset, ly.file)
    assert.equal(spec.loopSec, ly.loopSec)
    assert.ok(fs.existsSync(path.join(ROOT, 'public', spec.asset)), 'missing ' + spec.asset)
    assert.equal(fs.statSync(path.join(ROOT, 'public', spec.asset)).size, ly.bytes)
    assert.equal(sha256File(path.join('public', spec.asset)), ly.sha256)
  }
  for (const st of GUIDE.stations) {
    assert.ok(st.audio && st.audio.startsWith('audio/guide/'), 'audio path for ' + st.id)
    assert.ok(fs.existsSync(path.join(ROOT, 'public', st.audio)), 'missing narration ' + st.audio)
    assert.ok(st.durationSec > 20 && st.durationSec < 120, st.id + ' duration ' + st.durationSec)
    assert.ok(Array.isArray(st.cues) && st.cues.length >= 2, st.id + ' cues')
    for (let i = 1; i < st.cues.length; i++) assert.ok(st.cues[i].startMs >= st.cues[i - 1].endMs - 60, st.id + ' cue order')
    assert.ok(Math.abs(st.cues[st.cues.length - 1].endMs - st.durationSec * 1000) < 800, st.id + ' cue end vs duration')
    assert.ok(st.narration.length > 150, st.id + ' narration too short: ' + st.narration.length)
    assert.ok(st.anecdotes.length >= 2, st.id + ' anecdotes')
    assert.ok(st.qa.length >= 2, st.id + ' qa')
    assert.ok(Number.isFinite(st.x) && Number.isFinite(st.z), st.id + ' missing auto-guide x/z')
    assert.ok(st.triggerRadiusM > 0, st.id + ' trigger radius')
  }
  // Audio-v2: 28 POI narrations (steles / buildings / trees / views) with x/z triggers.
  for (const poi of GUIDE.pois) {
    assert.ok(poi.id.startsWith('poi.'), 'poi id ' + poi.id)
    assert.ok(poi.audio && poi.audio.startsWith('audio/guide/'), 'audio path for ' + poi.id)
    assert.ok(fs.existsSync(path.join(ROOT, 'public', poi.audio)), 'missing poi narration ' + poi.audio)
    assert.ok(poi.durationSec > 20 && poi.durationSec < 90, poi.id + ' duration ' + poi.durationSec)
    assert.ok(Array.isArray(poi.cues) && poi.cues.length >= 2, poi.id + ' cues')
    assert.ok(Math.abs(poi.cues[poi.cues.length - 1].endMs - poi.durationSec * 1000) < 800, poi.id + ' cue end vs duration')
    assert.ok(poi.narration.length > 120, poi.id + ' narration too short: ' + poi.narration.length)
    assert.ok(Number.isFinite(poi.x) && Number.isFinite(poi.z), poi.id + ' x/z')
    assert.ok(poi.radiusM > 0, poi.id + ' radius')
    assert.ok(GUIDE.stations.some((s) => s.id === poi.stationId), poi.id + ' stationId ' + poi.stationId)
    assert.ok(typeof poi.kind === 'string' && poi.kind.length > 0, poi.id + ' kind')
  }
  assert.equal(new Set([...GUIDE.stations.map((s) => s.id), ...GUIDE.pois.map((p) => p.id)]).size, 54)
  assert.equal(GUIDE.designLevel, true)
  assert.equal(GUIDE.stations.length, GUIDE._meta.stationCount)
  assert.equal(GUIDE.pois.length, GUIDE._meta.poiCount)
  assert.equal(GUIDE._meta.narrationChars, GUIDE.stations.reduce((n, s) => n + s.narration.length, 0))
  assert.equal(GUIDE._meta.poiNarrationChars, GUIDE.pois.reduce((n, p) => n + p.narration.length, 0))
  assert.equal(GUIDE._meta.narrationChars + GUIDE._meta.poiNarrationChars, 12296)
  assert.equal(GUIDE._meta.poemCount, 33)
  assert.equal(GUIDE._meta.historyCount, 7)
  assert.equal(GUIDE._meta.poemChars, GUIDE.poems.reduce((n, p) => n + p.text.length, 0))
  assert.equal(GUIDE._meta.historyChars, GUIDE.history.reduce((n, h) => n + h.text.length, 0))
  assert.ok(GUIDE.autoGuide && GUIDE.autoGuide.hysteresisM > 0 && GUIDE.autoGuide.queueMax >= 1 && GUIDE.autoGuide.cooldownMs >= 0)
  assert.ok(Object.keys(GUIDE.sources).length >= 15)
  // Audio-v4: 33 site-linked poems/classics, 7 Fengshan history chapters, narration recites the poems.
  assert.equal(GUIDE.poems.length, 33)
  assert.equal(new Set(GUIDE.poems.map((p) => p.id)).size, 33)
  const poemById = new Map(GUIDE.poems.map((p) => [p.id, p]))
  for (const p of GUIDE.poems) {
    assert.ok(p.id.startsWith('poem.'), p.id)
    assert.ok(p.stationId && GUIDE.stations.some((s) => s.id === p.stationId), p.id + ' stationId')
    for (const k of ['title', 'author', 'dynasty', 'text']) assert.ok(p[k] && p[k].length > 0, p.id + ' ' + k)
    assert.ok(p.text.length >= 12, p.id + ' text too short')
    assert.ok(p.note && p.note.length > 8, p.id + ' note')
    assert.ok(Array.isArray(p.sourceRefs) && p.sourceRefs.length > 0, p.id + ' sourceRefs')
    for (const r of p.sourceRefs) assert.ok(GUIDE.sources[r], p.id + ' unknown source ' + r)
  }
  assert.equal(GUIDE.history.length, 7)
  assert.deepEqual(GUIDE.history.map((h) => h.order), [1, 2, 3, 4, 5, 6, 7])
  for (const h of GUIDE.history) {
    assert.ok(h.id.startsWith('history.fengshan.'), h.id)
    assert.ok(h.name && h.title && h.era && h.text.length > 100, h.id + ' fields')
    assert.ok(h.audio && fs.existsSync(path.join(ROOT, 'public', h.audio)), h.id + ' audio')
    assert.ok(h.durationSec > 20 && h.durationSec < 45, h.id + ' duration ' + h.durationSec)
    assert.ok(Array.isArray(h.cues) && h.cues.length >= 2, h.id + ' cues')
    for (const r of h.sourceRefs ?? []) assert.ok(GUIDE.sources[r], h.id + ' unknown source ' + r)
  }
  for (const st of GUIDE.stations) {
    assert.ok(Array.isArray(st.poemIds) && st.poemIds.length >= 1, st.id + ' poemIds')
    for (const pid of st.poemIds) {
      const poem = poemById.get(pid)
      assert.ok(poem, st.id + ' unknown poem ' + pid)
      assert.equal(poem.stationId, st.id)
      assert.ok(st.narration.includes(poem.text.replace(/\n/g, '')), st.id + ' narration recites ' + pid)
    }
  }
})

// ---------------------------------------------------------------------------
// musicScore
// ---------------------------------------------------------------------------

test('musicScore: six contiguous movements cover 0 → FULL_ROUTE_S_MAX with the expected route mapping', () => {
  assert.equal(MUSIC_SECTIONS.length, 6)
  assert.deepEqual(MUSIC_SECTIONS.map((s) => s.chapter), [1, 2, 3, 4, 5, 6])
  assert.equal(MUSIC_SECTIONS[0].fromS, 0)
  assert.equal(MUSIC_SECTIONS[5].toS, FULL_ROUTE_S_MAX)
  for (let i = 0; i < 5; i++) assert.equal(MUSIC_SECTIONS[i].toS, MUSIC_SECTIONS[i + 1].fromS)
  assert.deepEqual(musicSectionBoundaries().map((b) => b.id), [...MUSIC_SECTION_IDS])

  assert.equal(musicSectionFor('full', 0).id, 'daimiao')
  assert.equal(musicSectionFor('full', 694.1263).id, 'daimiao')
  assert.equal(musicSectionFor('full', 694.1264).id, 'hongmen')
  assert.equal(musicSectionFor('full', 1902.4559).id, 'hongmen')
  assert.equal(musicSectionFor('full', 1902.4561).id, 'shandao')
  assert.equal(musicSectionFor('full', 6018.6953).id, 'yunti')
  assert.equal(musicSectionFor('full', 8523.3881).id, 'tiandao')
  assert.equal(musicSectionFor('full', 9601.5181).id, 'tiandao')
  assert.equal(musicSectionFor('full', 9601.5182).id, 'riguan')
  assert.equal(musicSectionFor('full', 9887.0186).id, 'riguan')
  assert.equal(musicSectionFor('full', 99999).id, 'riguan')
  assert.equal(musicSectionFor('full', -5).id, 'daimiao')
  assert.equal(musicSectionFor('full', Number.NaN).id, 'daimiao')

  // non-full routes have their own s axis → movement override
  assert.equal(musicSectionFor('street', 1700).id, 'hongmen')
  assert.equal(musicSectionFor('stairs', 8300).id, 'yunti')
  assert.equal(musicSectionFor('unknown-route', 8100).id, 'yunti')
  assert.equal(musicSectionFor(undefined, 0).id, 'daimiao')

  assert.equal(musicSectionById('shandao').title, '林泉问道')
  assert.equal(musicSectionProgress('full', 0), 0)
  approx(musicSectionProgress('full', 694.126365 / 2), 0.5, 1e-9)
  assert.equal(musicSectionProgress('full', 9887.018595794769), 1)
  assert.equal(MUSIC_CROSSFADE_MS, 1400)
})

// ---------------------------------------------------------------------------
// soundscape
// ---------------------------------------------------------------------------

test('soundscape: wind/birds/insects follow section + daylight + season + weather', () => {
  const noon = { routeId: 'full', s: 3000, hour: 12, season: 'summer', weather: 'clear', wind: 0.35 }
  const day = computeSoundscape(noon)
  assert.ok(day.layers.wind > 0.2, 'wind base')
  assert.ok(day.active.includes('wind'))
  assert.ok(day.layers.birds > 0.2, 'shandao noon birds: ' + day.layers.birds)

  const night = computeSoundscape({ ...noon, hour: 23 })
  assert.equal(night.layers.birds, 0, 'no birds at night')
  assert.ok(night.layers.insects > 0.3, 'summer night insects: ' + night.layers.insects)
  assert.ok(night.layers.insects > day.layers.insects, 'night insects > noon insects')
  assert.equal(night.clock, 'night')
  assert.equal(night.section, 'shandao')

  const winterNight = computeSoundscape({ ...noon, season: 'winter', hour: 23 })
  assert.equal(winterNight.layers.insects, 0, 'no insects in winter')

  const rain = computeSoundscape({ ...noon, weather: 'rain' })
  assert.ok(rain.layers.rain > 0.5, 'rain layer')
  assert.ok(rain.layers.birds < day.layers.birds / 3, 'birds quiet in rain')

  const snow = computeSoundscape({ ...noon, weather: 'snow' })
  assert.equal(snow.layers.rain, 0, 'snow is not rain')
  assert.ok(snow.layers.wind > day.layers.wind, 'snow wind stronger')

  const dawn = computeSoundscape({ ...noon, hour: 6.5 })
  assert.equal(dawn.clock, 'dawn')
  assert.ok(dawn.layers.birds > day.layers.birds, 'dawn chorus > noon birds: ' + dawn.layers.birds + ' vs ' + day.layers.birds)

  // stronger wind input → stronger wind layer; summit wind > daimiao wind
  const strongWind = computeSoundscape({ ...noon, wind: 1 })
  const calmWind = computeSoundscape({ ...noon, wind: 0 })
  assert.ok(strongWind.layers.wind > calmWind.layers.wind)
  const summit = computeSoundscape({ ...noon, s: 9300 })
  const temple = computeSoundscape({ ...noon, s: 0 })
  assert.ok(summit.layers.wind > temple.layers.wind)

  assert.equal(daylightFromHour(2), 0)
  assert.equal(daylightFromHour(12), 1)
  assert.equal(daylightFromHour(6), 0.5)
  assert.equal(soundscapeClockFromHour(22), 'night')
  assert.equal(soundscapeClockFromHour(20.5), 'dusk')

  for (const value of Object.values(day.layers)) assert.ok(value >= 0 && value <= 1)
  for (const id of day.active) assert.ok(day.layers[id] >= SOUNDSCAPE_ACTIVE_MIN)
  assert.equal(day.summary.split(' · ').length, day.active.length)
})

test('soundscape: location masks put stream/waterfall/market/temple in the right places', () => {
  const base = { routeId: 'full', hour: 12, season: 'summer', weather: 'clear', wind: 0.35 }
  const atBridge = computeSoundscape({ ...base, s: 7038.4 })
  assert.ok(atBridge.layers.stream > 0.5, 'stream @云步桥: ' + atBridge.layers.stream)
  assert.ok(atBridge.layers.waterfall > 0.5, 'waterfall @云步桥: ' + atBridge.layers.waterfall)
  const far = computeSoundscape({ ...base, s: 2000 })
  assert.equal(far.layers.stream, 0)
  assert.equal(far.layers.waterfall, 0)
  const atJingshiyu = computeSoundscape({ ...base, s: 3738.7 })
  assert.ok(atJingshiyu.layers.stream > 0.4, 'stream @经石峪')
  assert.equal(atJingshiyu.layers.waterfall, 0)
  const afterRain = computeSoundscape({ ...base, s: 7038.4, weather: 'afterrain' })
  assert.ok(afterRain.layers.stream > atBridge.layers.stream, 'afterrain stream louder')
  assert.ok(afterRain.layers.waterfall > atBridge.layers.waterfall, 'afterrain fall louder')

  const marketNoon = computeSoundscape({ ...base, s: 1785 })
  assert.ok(marketNoon.layers.market > 0.5, 'market @红门街市 noon: ' + marketNoon.layers.market)
  const marketNight = computeSoundscape({ ...base, s: 1785, hour: 23 })
  assert.ok(marketNight.layers.market < marketNoon.layers.market, 'market quieter at night')
  assert.equal(computeSoundscape({ ...base, s: 5000 }).layers.market, 0, 'no market mid-mountain')

  assert.ok(computeSoundscape({ ...base, s: 0 }).layers.temple > 0.4, 'temple @岱庙')
  assert.ok(computeSoundscape({ ...base, s: 9168.2 }).layers.temple > 0.4, 'temple @碧霞祠')
  assert.equal(computeSoundscape({ ...base, s: 5000 }).layers.temple, 0, 'no temple mid-mountain')

  // street route s is its own axis; market should still be present around 1785
  assert.ok(computeSoundscape({ ...base, routeId: 'street', s: 1785 }).layers.market > 0.5)
})

test('soundscape: soundscapeFromView maps the TimeWeatherView subset correctly', () => {
  const view = {
    clock: { minuteOfDay: 23 * 60 + 15 },
    weather: 'rain',
    season: 'summer',
    temperatureC: 22,
    ambient: { daylight: 0, wind: 0.8 },
  }
  const ctx = soundscapeFromView('full', 3000, view)
  assert.equal(ctx.hour, 23.25)
  assert.equal(ctx.weather, 'rain')
  assert.equal(ctx.daylight, 0)
  assert.equal(ctx.wind, 0.8)
  assert.equal(ctx.season, 'summer')
  assert.equal(ctx.temperatureC, 22)
  const mix = computeSoundscape(ctx)
  assert.ok(mix.layers.rain > 0.5)
  assert.equal(mix.layers.birds, 0)
  assert.ok(mix.layers.insects > 0.15, 'summer night insects (rain-suppressed): ' + mix.layers.insects)
  assert.equal(soundscapeFromView('full', 10, null).hour, undefined)
})

// ---------------------------------------------------------------------------
// aiGuide: config + offline retrieval + prompt + AI
// ---------------------------------------------------------------------------

function memoryStorage() {
  const data = new Map()
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) }
}

test('aiGuide: config sanitization, storage and endpoint URL', () => {
  assert.equal(DEFAULT_AI_GUIDE_CONFIG.endpoint, '')
  assert.equal(isAiGuideConfigured(DEFAULT_AI_GUIDE_CONFIG), false)
  const clean = sanitizeAiGuideConfig({
    enabled: true,
    endpoint: '  https://api.example.test/v1  ',
    model: '  my-model ',
    apiKey: ' sk-test ',
    timeoutMs: 999999,
    temperature: 9,
  })
  assert.equal(clean.endpoint, 'https://api.example.test/v1')
  assert.equal(clean.model, 'my-model')
  assert.equal(clean.apiKey, 'sk-test')
  assert.equal(clean.timeoutMs, 60000)
  assert.equal(clean.temperature, 1.5)
  assert.equal(isAiGuideConfigured(clean), true)
  assert.equal(isAiGuideConfigured({ ...clean, enabled: false }), false)
  assert.equal(sanitizeAiGuideConfig({ endpoint: 'javascript:alert(1)' }).endpoint, '')
  assert.equal(sanitizeAiGuideConfig({ endpoint: 'ftp://x' }).endpoint, '')
  assert.equal(sanitizeAiGuideConfig(null).model, DEFAULT_AI_GUIDE_CONFIG.model)

  const storage = memoryStorage()
  assert.equal(loadAiGuideConfig(storage).endpoint, '')
  saveAiGuideConfig(storage, clean)
  assert.ok(storage.data.has(AI_GUIDE_STORAGE_KEY))
  assert.equal(loadAiGuideConfig(storage).endpoint, clean.endpoint)
  storage.data.set(AI_GUIDE_STORAGE_KEY, '{broken')
  assert.equal(loadAiGuideConfig(storage).endpoint, '')

  assert.equal(chatCompletionsUrl('https://api.example.test/v1'), 'https://api.example.test/v1/chat/completions')
  assert.equal(chatCompletionsUrl('https://api.example.test/v1/'), 'https://api.example.test/v1/chat/completions')
  assert.equal(chatCompletionsUrl('https://api.example.test/v1/chat/completions'), 'https://api.example.test/v1/chat/completions')
  assert.equal(normalizeForSearch('十八盘，有多少级台阶？'), '十八盘有多少级台阶')
})

test('aiGuide: offline retrieval answers seeded questions and rejects unrelated ones', () => {
  const ask = (q, opts) => answerGuideOffline(GUIDE, q, opts)
  assert.match(ask('十八盘有多少级台阶？').text, /1633/)
  assert.match(ask('五大夫松是五棵松吗？').text, /不是/)
  assert.match(ask('泰山有多高？').text, /1545/)
  assert.match(ask('岱庙有什么好看的？').text, /天贶殿/)
  assert.match(ask('五岳独尊是谁题的？').text, /玉构/)
  assert.match(ask('碧霞祠供奉的是谁？').text, /碧霞元君/)
  assert.match(ask('经石峪刻的什么字？').text, /金刚/)
  assert.equal(ask('十八盘有多少级台阶？').kind, 'faq')

  const unrelated = ask('泰山有什么特色小吃？')
  assert.equal(unrelated.ok, false, 'unrelated question should not false-match: ' + unrelated.text)
  assert.equal(unrelated.kind, 'fallback')
  assert.equal(ask('你好').ok, false)
  assert.equal(ask('').ok, false)
  assert.ok(ask('').suggestions.length >= 1)

  // station context: generic question resolves to that station's content
  const atShi = ask('这里有什么典故？', { stationId: 'shibapan' })
  assert.equal(atShi.ok, true)
  assert.equal(atShi.stationId, 'shibapan')
  assert.match(atShi.text, /十八盘|1633|紧十八/)
  const atWu = ask('它有什么故事？', { stationId: 'wudafusong' })
  assert.equal(atWu.stationId, 'wudafusong')
  assert.match(atWu.text, /五大夫/)

  assert.equal(stationMentionedIn(GUIDE, '我想去碧霞祠看看')?.id, 'bixiaci')
  assert.equal(stationMentionedIn(GUIDE, '随便问问'), null)
  const qs = suggestedQuestions(GUIDE, 'shibapan', 5)
  assert.ok(qs.length <= 5 && qs.length > 0)
  assert.ok(qs.some((q) => q.includes('十八盘')))
})

test('aiGuide: prompt building + AI request with offline fallback', async () => {
  const prompt = buildGuidePrompt(GUIDE, '十八盘有多少级台阶？', { stationId: 'shibapan' })
  assert.match(prompt.system, /泰山御道/)
  assert.match(prompt.user, /十八盘/)
  assert.match(prompt.user, /1633/)
  assert.match(prompt.user, /游客问题/)
  assert.equal(prompt.messages[0].role, 'system')
  assert.equal(prompt.messages[prompt.messages.length - 1].role, 'user')
  const withHistory = buildGuidePrompt(GUIDE, '为什么叫十八盘？', {
    stationId: 'shibapan',
    history: [{ role: 'user', content: '你好' }, { role: 'assistant', content: '你好！' }],
  })
  assert.equal(withHistory.messages.length, 4)

  const offline = await askAiGuide({ guide: GUIDE, question: '十八盘有多少级台阶？', config: DEFAULT_AI_GUIDE_CONFIG })
  assert.equal(offline.mode, 'offline')
  assert.match(offline.text, /1633/)

  const calls = []
  const mockFetch = async (url, init) => {
    calls.push({ url, init })
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'AI 解说：十八盘是泰山最险峻的一段。' } }] }) }
  }
  const configured = { ...DEFAULT_AI_GUIDE_CONFIG, endpoint: 'https://api.example.test/v1', model: 'test-model', apiKey: 'sk-test' }
  const ai = await askAiGuide({ guide: GUIDE, question: '十八盘有多少级台阶？', stationId: 'shibapan', config: configured, fetchImpl: mockFetch })
  assert.equal(ai.mode, 'ai')
  assert.match(ai.text, /AI 解说/)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://api.example.test/v1/chat/completions')
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.headers.Authorization, 'Bearer sk-test')
  const body = JSON.parse(calls[0].init.body)
  assert.equal(body.model, 'test-model')
  assert.equal(body.stream, false)
  assert.ok(body.messages.some((m) => String(m.content).includes('十八盘')))

  // HTTP error → offline answer + error, never throws
  const failing = await askAiGuide({
    guide: GUIDE, question: '十八盘有多少级台阶？', config: configured,
    fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) }),
  })
  assert.equal(failing.mode, 'offline')
  assert.match(failing.text, /1633/)
  assert.match(failing.error, /503/)

  // network exception → offline answer + error
  const throwing = await askAiGuide({
    guide: GUIDE, question: '十八盘有多少级台阶？', config: configured,
    fetchImpl: async () => { throw new Error('network down') },
  })
  assert.equal(throwing.mode, 'offline')
  assert.match(throwing.text, /1633/)
  assert.match(throwing.error, /network down/)

  // content parts array is accepted
  const parts = await askAiGuide({
    guide: GUIDE, question: '你好', config: configured,
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: [{ type: 'text', text: '分段回答' }] } }] }) }),
  })
  assert.equal(parts.mode, 'ai')
  assert.equal(parts.text, '分段回答')
})

// ---------------------------------------------------------------------------
// AudioExperience
// ---------------------------------------------------------------------------

test('audioExperience: starts, loads all clips, selects movements by scene and crossfades', async () => {
  const { ctx, bus, exp } = await setupExperience()
  assert.equal(exp.started, true)
  assert.equal(exp.ready, true)
  assert.equal(exp.guideLoaded, true)
  assert.equal(exp.status().loadedMusic.length, 6)
  assert.equal(exp.status().loadedAmbience.length, 8)
  assert.equal(ctx.state, 'running')
  assert.equal(exp.status().musicPlaying, 'daimiao')
  assert.equal(exp.status().section.id, 'daimiao')
  assert.equal(ctx.sources.length, 9, '1 music loop + 8 ambience loops')
  assert.ok(ctx.sources.every((s) => s.started && s.loop))

  // ambience gains exist for all 8 layers and are wired through the ambience bus input
  const gains = ambienceGainMap(ctx, bus)
  assert.equal(Object.values(gains).filter(Boolean).length, 8)
  ctx.advance(1.5)
  const atStart = exp.status().soundscape
  approx(gains.wind.gain.value, atStart.wind, 1e-6, 'wind gain')
  approx(gains.temple.gain.value, atStart.temple, 1e-6, 'temple gain at daimiao')
  assert.ok(gains.temple.gain.value > 0.4)
  approx(gains.stream.gain.value, 0, 1e-9)

  // s=3000 → shandao: crossfade old music out, start the new loop
  exp.update({ routeId: 'full', s: 3000 })
  assert.equal(exp.status().section.id, 'shandao')
  assert.equal(exp.status().musicPlaying, 'shandao')
  assert.equal(ctx.sources.length, 10)
  const oldSource = ctx.sources[0]
  assert.equal(oldSource.stopped, true)
  assert.ok(oldSource.stopAt >= 1.5 + MUSIC_CROSSFADE_MS / 1000, 'old loop stops after the crossfade')
  const newMusic = ctx.sources[9]
  assert.equal(newMusic.started, true)
  assert.equal(newMusic.startAt, 1.5)
  assert.equal(newMusic.stopped, false)

  // ambience targets for shandao update after the crossfade window
  ctx.advance(1.5)
  const atShandao = exp.status().soundscape
  approx(gains.wind.gain.value, atShandao.wind, 1e-6, 'shandao wind gain')
  assert.ok(atShandao.wind > atStart.wind, '山道 wind > 岱庙 wind')
  assert.ok(atShandao.birds > atStart.birds, '山道 birds > 岱庙 birds')

  // s=7038.4 → yunti + stream/waterfall on
  exp.update({ routeId: 'full', s: 7038.4 })
  assert.equal(exp.status().section.id, 'yunti')
  assert.ok(exp.status().soundscape.stream > 0.5)
  assert.ok(exp.status().soundscape.waterfall > 0.5)
  ctx.advance(1.5)
  assert.ok(gains.stream.gain.value > 0.5)
  assert.ok(gains.waterfall.gain.value > 0.5)

  // route override: street always 红门朝圣 (its own s axis)
  exp.update({ routeId: 'street', s: 1700 })
  assert.equal(exp.status().section.id, 'hongmen')
  // ... and the market layer is audible at 红门街市
  assert.ok(exp.status().soundscape.market > 0.5)
  exp.update({ routeId: 'full', s: 30 })
  assert.equal(exp.status().section.id, 'daimiao')
  assert.equal(exp.status().errors.length, 0)
})

test('audioExperience: guide narration plays, ducks music+ambience, advances subtitles, finishes and releases', async () => {
  const { ctx, bus, exp } = await setupExperience()
  exp.update({ routeId: 'full', s: 0 })
  const baseMusic = bus.getEffectiveGain('music')
  const station = GUIDE.stations.find((s) => s.id === 'daimiao')
  assert.equal(await exp.playGuide('daimiao'), true)
  let st = exp.getGuideState()
  assert.equal(st.playing, true)
  assert.equal(st.finished, false)
  assert.equal(st.stationId, 'daimiao')
  assert.equal(st.stationName, '岱庙')
  assert.equal(st.durationMs, Math.round(station.durationSec * 1000))
  assert.equal(st.cueText, '', 'before the first cue starts')
  assert.ok(st.cueIndex === -1)

  const duck = bus.getDucks()
  assert.equal(duck.length, 1)
  assert.equal(duck[0].owner, 'guide:daimiao')
  assert.ok(Math.abs(duck[0].depthDb - -9) < 1e-6)
  assert.ok(bus.getEffectiveGain('music') < baseMusic)

  ctx.advance(1.0)
  st = exp.getGuideState()
  assert.equal(st.playing, true)
  assert.ok(st.elapsedMs >= 1000 && st.elapsedMs < 1200, 'elapsed ' + st.elapsedMs)
  assert.equal(st.cueIndex, 0)
  assert.match(st.cueText, /岱庙/)

  // jump to the last cue
  ctx.currentTime = station.durationSec - 1.0
  st = exp.getGuideState()
  assert.ok(st.cueIndex >= 1)
  assert.ok(st.cueText.length > 0)

  // past the end: next update finalises → finished, duck released
  ctx.advance(2.0)
  exp.update({ routeId: 'full', s: 0 })
  st = exp.getGuideState()
  assert.equal(st.playing, false)
  assert.equal(st.finished, true)
  assert.equal(st.stationId, 'daimiao')
  assert.equal(st.elapsedMs, st.durationMs)
  assert.equal(bus.getDucks().length, 1)
  assert.equal(bus.getDucks()[0].phase, 'releasing')
  bus.releaseAllDucks(true)
  assert.equal(bus.getDucks().length, 0)
  approx(bus.getEffectiveGain('music'), baseMusic, 1e-9, 'music restored after narration')

  // second narration: start then manually stop
  assert.equal(await exp.playGuide('shibapan'), true)
  assert.equal(exp.getGuideState().stationId, 'shibapan')
  exp.stopGuide()
  st = exp.getGuideState()
  assert.equal(st.playing, false)
  assert.equal(st.stationId, null)
  assert.equal(bus.getDucks().length, 1)
  assert.equal(bus.getDucks()[0].phase, 'releasing')
  bus.releaseAllDucks(true)

  assert.equal(await exp.playGuide('not-a-station'), false)
  assert.ok(exp.status().errors.some((e) => /not-a-station/.test(e)))
})

test('audioExperience: guide state resolves via onended too, and playGuide before start is graceful', async () => {
  const ctx = new FakeCtx()
  const bus = new AudioBus({ context: ctx, storage: null })
  const exp = new AudioExperience({ bus, fetchImpl: makeFetch() })
  assert.equal(exp.started, false)
  exp.update({ routeId: 'full', s: 0 }) // must not throw before start
  assert.equal(exp.status().started, false)
  assert.equal(await exp.playGuide('daimiao'), false)
  assert.ok(exp.status().errors.some((e) => /not started/.test(e)))

  await exp.start()
  await exp.whenReady()
  assert.equal(await exp.playGuide('daimiao'), true)
  const source = ctx.sources[ctx.sources.length - 1]
  source.emitEnded()
  const st = exp.getGuideState()
  assert.equal(st.playing, false)
  assert.equal(st.finished, true)
  assert.equal(st.stationId, 'daimiao')
  bus.releaseAllDucks(true)

  await exp.dispose()
  assert.equal(exp.disposed, true)
  assert.equal(exp.status().started, false)
  assert.ok(ctx.sources.every((s) => s.stopped || !s.started), 'all sources stopped on dispose')
})

test('audioExperience: askGuide answers offline, uses nearest station as context, and can call an AI endpoint', async () => {
  const { exp } = await setupExperience()
  exp.update({ routeId: 'full', s: 8090 })
  assert.equal(exp.getNearestStation()?.id, 'shibapan')
  const offline = await exp.askGuide('十八盘有多少级台阶？', DEFAULT_AI_GUIDE_CONFIG)
  assert.equal(offline.mode, 'offline')
  assert.match(offline.text, /1633/)

  const atStation = await exp.askGuide('这里有什么典故？', DEFAULT_AI_GUIDE_CONFIG)
  assert.equal(atStation.ok, true)
  assert.equal(atStation.stationId, 'shibapan')

  const calls = []
  const mockAiFetch = async (url, init) => {
    calls.push({ url, init })
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'AI 导游：十八盘共有 1633 级台阶。' } }] }) }
  }
  const config = { ...DEFAULT_AI_GUIDE_CONFIG, endpoint: 'https://api.example.test/v1', model: 'm', apiKey: 'k' }
  const ai = await exp.askGuide('介绍一下十八盘', config, { fetchImpl: mockAiFetch })
  assert.equal(ai.mode, 'ai')
  assert.match(ai.text, /1633/)
  assert.equal(calls.length, 1)
  assert.ok(String(calls[0].init.body).includes('十八盘'))
})

test('audioGuidePanel helpers: time formatting, progress clamp and station option labels', () => {
  assert.equal(formatGuideTime(0), '0:00')
  assert.equal(formatGuideTime(5000), '0:05')
  assert.equal(formatGuideTime(65000), '1:05')
  assert.equal(formatGuideTime(Number.NaN), '0:00')
  const idle = { stationId: null, stationName: null, title: null, playing: false, finished: false, elapsedMs: 0, durationMs: 0, cueIndex: -1, cueText: '' }
  assert.equal(guideProgressPercent(idle), 0)
  assert.equal(guideProgressPercent({ ...idle, elapsedMs: 5000, durationMs: 20000 }), 25)
  assert.equal(guideProgressPercent({ ...idle, elapsedMs: 99999, durationMs: 20000 }), 100)
  assert.equal(guideStationOption(GUIDE.stations.find((s) => s.id === 'shibapan')), '十八盘 · 云梯天险')
})

test('audioExperience: start failure and per-clip load failure are reported, not thrown', async () => {
  const ctx = new FakeCtx()
  const bus = new AudioBus({ context: ctx, storage: null })
  const fetchImpl = async (url) => {
    if (String(url).includes('music/daimiao')) return { ok: false, status: 404, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) }
    if (String(url).endsWith('audio/guide.json')) return { ok: true, status: 200, json: async () => GUIDE, arrayBuffer: async () => new ArrayBuffer(0) }
    return { ok: true, status: 200, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(16) }
  }
  const exp = new AudioExperience({ bus, fetchImpl })
  assert.equal(await exp.start(), true)
  await exp.whenReady()
  assert.equal(exp.ready, true)
  assert.equal(exp.status().loadedMusic.length, 5)
  assert.ok(exp.status().errors.some((e) => /daimiao/.test(e)))
  // daimiao cannot play; the next update at 3000 plays shandao fine
  exp.update({ routeId: 'full', s: 0 })
  assert.equal(exp.status().musicPlaying, null)
  exp.update({ routeId: 'full', s: 3000 })
  assert.equal(exp.status().musicPlaying, 'shandao')
  await exp.dispose()

  const failing = new AudioExperience({
    bus: new AudioBus({ context: new FakeCtx(), storage: null }),
    fetchImpl: async () => { throw new Error('offline') },
  })
  // bus.start() succeeds on the fake context; loading fails softly
  assert.equal(await failing.start(), true)
  await failing.whenReady()
  assert.ok(failing.status().errors.length > 0)
  assert.equal(failing.ready, true)
})

// ---------------------------------------------------------------------------
// Audio-v2: proximity auto-guide integration (station + POI + queue + toggles)
// ---------------------------------------------------------------------------

const flushAuto = async () => { await new Promise((r) => setTimeout(r, 0)); await new Promise((r) => setTimeout(r, 0)) }

test('audioExperience: auto-guide starts a station by x/z, queues its POI, plays it next, then finishes', async () => {
  const { ctx, bus, exp } = await setupExperience()
  exp.update({ routeId: 'full', s: 0, x: 50000, z: 50000, playing: true })
  assert.equal(exp.getGuideState().playing, false)
  assert.equal(exp.getAutoGuideState().enabled, true)
  assert.equal(exp.getAutoGuideState().triggerCount, 54)

  // Wudafusong anchor: the station (priority 0) and its pine POI (priority 1) both enter.
  const ws = GUIDE.stations.find((s) => s.id === 'wudafusong')
  exp.update({ routeId: 'full', s: 7077, x: ws.x, z: ws.z, playing: true })
  await flushAuto()
  let st = exp.getGuideState()
  assert.equal(st.playing, true)
  assert.equal(st.auto, true)
  assert.equal(st.entryId, 'wudafusong')
  assert.equal(st.entryKind, 'station')
  assert.equal(st.stationId, 'wudafusong')
  assert.equal(exp.getAutoGuideState().playingId, 'wudafusong')
  assert.ok(exp.getAutoGuideState().queue.includes('poi.wudafusong.gusong'))
  assert.equal(bus.getDucks()[0].owner, 'guide:wudafusong')
  assert.ok(Math.abs(bus.getDucks()[0].depthDb + 9) < 1e-6)

  // narration keeps playing while the player keeps moving (non-modal)
  exp.update({ routeId: 'full', s: 7078, x: ws.x + 1, z: ws.z + 1, playing: true })
  assert.equal(exp.getGuideState().playing, true)
  assert.equal(exp.getGuideState().entryId, 'wudafusong')

  // finish station → queued pine POI starts automatically (still inside its zone)
  ctx.advance(ws.durationSec + 1)
  exp.update({ routeId: 'full', s: 7077, x: ws.x, z: ws.z, playing: true })
  await flushAuto()
  st = exp.getGuideState()
  assert.equal(st.playing, true)
  assert.equal(st.auto, true)
  assert.equal(st.entryId, 'poi.wudafusong.gusong')
  assert.equal(st.entryKind, 'poi')
  assert.equal(st.stationId, 'wudafusong')
  assert.match(st.title, /五大夫松/)
  assert.equal(bus.getDucks().length, 1, 'auto chain must not stack a releasing duck')
  assert.equal(bus.getDucks()[0].owner, 'guide:poi.wudafusong.gusong')

  // finish POI → finished state carries entry ids, queue empty, music restored
  ctx.advance(st.durationMs / 1000 + 1)
  exp.update({ routeId: 'full', s: 7077, x: ws.x, z: ws.z, playing: true })
  st = exp.getGuideState()
  assert.equal(st.playing, false)
  assert.equal(st.finished, true)
  assert.equal(st.entryId, 'poi.wudafusong.gusong')
  assert.equal(st.entryKind, 'poi')
  assert.equal(st.auto, true)
  assert.equal(exp.getAutoGuideState().queue.length, 0)
  bus.releaseAllDucks(true)
  assert.equal(bus.getDucks().length, 0)
})

test('audioExperience: auto-guide POI-only zone, playing flag, settings toggle, re-enable and manual override', async () => {
  const { ctx, bus, exp } = await setupExperience()
  exp.update({ routeId: 'full', s: 0, x: 50000, z: 50000, playing: true })

  const tk = GUIDE.pois.find((p) => p.id === 'poi.daimiao.tiankuangdian')
  // while not 'playing' (dialogue/pause) the zone is not observed
  exp.update({ routeId: 'full', s: 81, x: tk.x, z: tk.z, playing: false })
  await flushAuto()
  assert.equal(exp.getGuideState().playing, false)

  // playing → POI narration starts by itself
  exp.update({ routeId: 'full', s: 81, x: tk.x, z: tk.z, playing: true })
  await flushAuto()
  let st = exp.getGuideState()
  assert.equal(st.playing, true)
  assert.equal(st.auto, true)
  assert.equal(st.entryId, 'poi.daimiao.tiankuangdian')
  assert.equal(st.entryKind, 'poi')
  assert.equal(st.stationId, 'daimiao')
  assert.match(st.title, /天贶殿/)
  assert.equal(bus.getDucks()[0].owner, 'guide:poi.daimiao.tiankuangdian')

  // settings toggle off: stops the current auto narration, snaps its duck, clears state
  exp.setAutoGuide(false)
  assert.equal(exp.getGuideState().playing, false)
  assert.equal(exp.status().autoGuide.enabled, false)
  assert.equal(bus.getDucks().length, 0)
  const dm = GUIDE.stations.find((s) => s.id === 'daimiao')
  exp.update({ routeId: 'full', s: 0, x: dm.x, z: dm.z, playing: true })
  await flushAuto()
  assert.equal(exp.getGuideState().playing, false, 'disabled auto-guide must not trigger')
  assert.equal(exp.getAutoGuideState().inside.length, 0)

  // re-enable → the zone the player is standing in is rediscovered and plays
  exp.setAutoGuide(true)
  exp.update({ routeId: 'full', s: 0, x: dm.x, z: dm.z, playing: true })
  await flushAuto()
  st = exp.getGuideState()
  assert.equal(st.playing, true)
  assert.equal(st.auto, true)
  assert.equal(st.entryId, 'daimiao')

  // manual play clears the auto queue and is NOT stopped by the autoGuide toggle
  assert.equal(await exp.playGuide('shibapan'), true)
  st = exp.getGuideState()
  assert.equal(st.entryId, 'shibapan')
  assert.equal(st.auto, false)
  assert.equal(exp.getAutoGuideState().playingId, null)
  exp.setAutoGuide(false)
  assert.equal(exp.getGuideState().playing, true, 'manual narration survives an autoGuide toggle')
  exp.stopGuide(true)
  assert.equal(exp.getGuideState().playing, false)
  assert.equal(bus.getDucks().length, 0)
  await exp.dispose()
})


test('audioExperience: Fengshan history chapters are playable guide entries (entryKind history)', async () => {
  const { ctx, bus, exp } = await setupExperience()
  const h = GUIDE.history.find((x) => x.id === 'history.fengshan.01')
  assert.equal(await exp.playGuide(h.id), true)
  let st = exp.getGuideState()
  assert.equal(st.playing, true)
  assert.equal(st.entryKind, 'history')
  assert.equal(st.entryId, h.id)
  assert.equal(st.stationId, null)
  assert.equal(st.title, h.title)
  assert.equal(st.stationName, h.name)
  assert.equal(st.durationMs, Math.round(h.durationSec * 1000))
  assert.equal(bus.getDucks()[0].owner, 'guide:' + h.id)
  ctx.advance(1.0)
  exp.update({ routeId: 'full', s: 0 })
  st = exp.getGuideState()
  assert.equal(st.cueIndex, 0)
  assert.ok(st.cueText.length > 0)
  exp.stopGuide(true)
  assert.equal(exp.getGuideState().playing, false)
  assert.equal(bus.getDucks().length, 0)
  await exp.dispose()
})

// ---------------------------------------------------------------------------
// GA-01 regression (REVIEW-GAMEPLAY-AUDIO): async playGuide re-entrancy / cancel
// ---------------------------------------------------------------------------

function makeDeferred() {
  let resolve
  const promise = new Promise((r) => { resolve = r })
  return { promise, resolve }
}

/** Guide JSON loads at once; the blocked narration asset waits on a test-controlled gate. */
function makeGatedExperience(blockedAsset) {
  const ctx = new FakeCtx()
  const bus = new AudioBus({ context: ctx, storage: null })
  const gate = makeDeferred()
  const started = makeDeferred()
  let startedOnce = false
  const fetchImpl = async (url) => {
    const u = String(url)
    if (u.endsWith('audio/guide.json')) return { ok: true, status: 200, json: async () => GUIDE, arrayBuffer: async () => new ArrayBuffer(8) }
    if (u.includes(blockedAsset)) {
      if (!startedOnce) { startedOnce = true; started.resolve() }
      await gate.promise
    }
    return { ok: true, status: 200, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(16) }
  }
  const exp = new AudioExperience({ bus, fetchImpl })
  return { ctx, bus, exp, started: started.promise, release: () => gate.resolve() }
}

test('GA-01: concurrent playGuide() requests — latest wins, one duck, no leaked duck after finish', async () => {
  const { ctx, bus, exp, release } = makeGatedExperience('guide/daimiao.mp3')
  await exp.start()
  await exp.whenReady()
  const baseMusic = bus.getEffectiveGain('music')
  const sourcesBefore = ctx.sources.length
  const pa = exp.playGuide('daimiao') // its clip is gated/slow
  const pb = exp.playGuide('daizongfang') // supersedes it while both await the guide load
  assert.equal(await pa, false, 'superseded request must not start')
  assert.equal(await pb, true)
  assert.equal(exp.getGuideState().entryId, 'daizongfang')
  assert.equal(bus.getDucks().length, 1, 'only the winning narration owns a duck')
  assert.equal(bus.getDucks()[0].owner, 'guide:daizongfang')
  assert.equal(ctx.sources.length, sourcesBefore + 1, 'only one new guide source')
  // Finish: the duck must release; the abandoned request never created one to leak.
  const dur = exp.getGuideState().durationMs / 1000
  ctx.advance(dur + 1)
  exp.update({ routeId: 'full', s: 0 })
  assert.equal(exp.getGuideState().playing, false)
  assert.equal(bus.getDucks().length, 1)
  assert.equal(bus.getDucks()[0].phase, 'releasing')
  bus.releaseAllDucks(true)
  assert.equal(bus.getDucks().length, 0)
  assert.ok(Math.abs(bus.getEffectiveGain('music') - baseMusic) < 1e-9, 'music gain restored (no permanent duck)')
  release()
  await exp.dispose()
})

test('GA-01: stopGuide() while the narration clip is loading cancels the pending playGuide', async () => {
  const { ctx, bus, exp, started, release } = makeGatedExperience('guide/daimiao.mp3')
  await exp.start()
  await exp.whenReady()
  const sourcesBefore = ctx.sources.length
  const p = exp.playGuide('daimiao')
  await started
  exp.stopGuide(true)
  release()
  assert.equal(await p, false)
  assert.equal(exp.getGuideState().playing, false)
  assert.equal(bus.getDucks().length, 0)
  assert.equal(ctx.sources.length, sourcesBefore, 'no source may start after stopGuide')
  await exp.dispose()
})

test('GA-01: setAutoGuide(false) while an auto narration is loading cancels it', async () => {
  const { bus, exp, started, release } = makeGatedExperience('guide/daimiao.mp3')
  await exp.start()
  await exp.whenReady()
  const dm = GUIDE.stations.find((s) => s.id === 'daimiao')
  exp.update({ routeId: 'full', s: 0, x: dm.x, z: dm.z, playing: true })
  await started
  exp.setAutoGuide(false)
  release()
  for (let i = 0; i < 5; i++) await flushAuto()
  assert.equal(exp.getGuideState().playing, false, 'pending auto narration must not start after toggle off')
  assert.equal(bus.getDucks().length, 0)
  assert.equal(exp.getAutoGuideState().autoStartingId, null)
  assert.equal(exp.isAutoGuideEnabled(), false)
  await exp.dispose()
})

test('GA-01: setAutoGuide(false) does not cancel a manual playGuide that is still loading', async () => {
  const { bus, exp, started, release } = makeGatedExperience('guide/daimiao.mp3')
  await exp.start()
  await exp.whenReady()
  const p = exp.playGuide('daimiao')
  await started
  exp.setAutoGuide(false)
  release()
  assert.equal(await p, true)
  assert.equal(exp.getGuideState().playing, true)
  assert.equal(exp.getGuideState().entryId, 'daimiao')
  assert.equal(bus.getDucks().length, 1)
  exp.stopGuide(true)
  assert.equal(bus.getDucks().length, 0)
  await exp.dispose()
})

test('GA-01: dispose() while a narration is loading never starts a source or a duck', async () => {
  const { ctx, bus, exp, started, release } = makeGatedExperience('guide/daimiao.mp3')
  await exp.start()
  await exp.whenReady()
  const sourcesBefore = ctx.sources.length
  const p = exp.playGuide('daimiao')
  await started
  await exp.dispose()
  release()
  assert.equal(await p, false)
  assert.equal(bus.getDucks().length, 0)
  assert.equal(ctx.sources.length, sourcesBefore)
})

