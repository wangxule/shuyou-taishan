// W40 (task-157) unit tests: 山事 living-taishan calendar, weather linkage, anchors and world freeze.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { createTimeWeather, getTimeWeatherView, forceWeather } from '../../src/world/timeWeather.ts'
import {
  evaluateLivingTaishan, livingTransition, livingScheduleRows, livingWeatherFactors, livingSunTimes,
  livingMinutesForEvent, LIVING_EVENT_IDS, LIVING_EVENT_TEMPLATES, LIVING_WEATHER_FACTORS,
  LIVING_TAISHAN_VERSION, LIVING_TAISHAN_SCHEMA,
} from '../../src/game/livingTaishan.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const base = createTimeWeather({ day: 0, hour: 12, weather: 'clear' })
const baseView = getTimeWeatherView(base)
const viewAt = (minute, opts = {}) => getTimeWeatherView({ ...(opts.base ?? base), clock: { day: opts.day ?? 0, minuteOfDay: minute } })
const weatherView = (minute, weather) => getTimeWeatherView(forceWeather({ ...base, clock: { day: 0, minuteOfDay: minute } }, weather))
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))

test('W40 schedule: five 山事 windows slide with the spring-day-0 solar arc', () => {
  const rows = livingScheduleRows(baseView)
  assert.deepEqual(rows.map((r) => r.id), [...LIVING_EVENT_IDS])
  assert.deepEqual(rows.map((r) => r.title), ['晨钟', '日出', '开市', '暮鼓', '收市'])
  assert.deepEqual(rows.map((r) => r.startClock), ['05:40', '06:30', '07:15', '16:54', '17:29'])
  assert.deepEqual(rows.map((r) => r.endClock), ['06:25', '07:25', '07:55', '17:34', '18:09'])
  const sun = livingSunTimes(baseView)
  assert.ok(Math.abs(sun.sunriseMinute - 410.4207) < 0.01 && Math.abs(sun.sunsetMinute - 1029.5793) < 0.01)
  assert.ok(Math.abs(rows[0].startMinute - (sun.sunriseMinute - 70)) < 0.01)
  assert.ok(Math.abs(rows[3].startMinute - (sun.sunsetMinute - 15)) < 0.01)
  // chronological and all inside the day
  for (let i = 0; i < rows.length; i++) {
    assert.ok(rows[i].startMinute >= 0 && rows[i].endMinute <= 1440 && rows[i].endMinute > rows[i].startMinute)
    if (i > 0) assert.ok(rows[i].startMinute >= rows[i - 1].startMinute)
  }
})

test('W40 schedule: active event at each window, quiet between windows, statuses correct', () => {
  const expect = (m, id) => {
    const v = evaluateLivingTaishan(viewAt(m))
    assert.deepEqual(v.activeEvents, id ? [id] : [], 'minute ' + m + ' active')
    if (id) { assert.equal(v.activeEvent?.id, id); assert.equal(v.activeEvent?.status, 'active') }
    else assert.equal(v.activeEvent, null)
  }
  expect(355, 'dawnBell')
  expect(400, 'sunrise')
  expect(455, 'marketOpen')
  expect(600, null)
  expect(1025, 'eveningDrum')
  expect(1070, 'marketClose')
  expect(1200, null)
  const v = evaluateLivingTaishan(viewAt(600))
  assert.ok(v.events.find((e) => e.id === 'dawnBell').status === 'done')
  assert.ok(v.events.find((e) => e.id === 'eveningDrum').status === 'upcoming')
  assert.equal(v.nextEvent.id, 'eveningDrum')
  assert.equal(v.nextEvent.startClock, '16:54')
  assert.ok(v.nextEvent.inMinutes > 0)
})

test('W40 transitions: crossing a boundary begins the new event and ends the old one', () => {
  const a = evaluateLivingTaishan(viewAt(380))
  const b = evaluateLivingTaishan(viewAt(400))
  const t1 = livingTransition(a, b)
  assert.deepEqual(t1.began.map((e) => e.id), ['sunrise'])
  assert.deepEqual(t1.ended.map((e) => e.id), ['dawnBell'])
  const t2 = livingTransition(evaluateLivingTaishan(viewAt(420)), evaluateLivingTaishan(viewAt(440)))
  assert.deepEqual(t2.began.map((e) => e.id), ['marketOpen'])
  const t3 = livingTransition(evaluateLivingTaishan(viewAt(1040)), evaluateLivingTaishan(viewAt(1060)))
  assert.deepEqual(t3.began.map((e) => e.id), ['marketClose'])
  assert.deepEqual(t3.ended.map((e) => e.id), ['eveningDrum'])
  assert.deepEqual(livingTransition(null, b).began.map((e) => e.id), ['sunrise'])
  assert.deepEqual(livingTransition(evaluateLivingTaishan(viewAt(600)), evaluateLivingTaishan(viewAt(601))).began, [])
})

test('W40 schedule: windows follow the season (summer early, winter late)', () => {
  const summer = getTimeWeatherView(createTimeWeather({ day: 40, hour: 12, weather: 'clear' }))
  const winter = getTimeWeatherView(createTimeWeather({ day: 100, hour: 12, weather: 'clear' }))
  assert.ok(summer.sun.sunriseMinute < baseView.sun.sunriseMinute && winter.sun.sunriseMinute > baseView.sun.sunriseMinute)
  const rs = livingScheduleRows(summer), rw = livingScheduleRows(winter)
  assert.ok(rs[0].startMinute < 300, 'summer dawnBell before 05:00')
  assert.ok(rw[0].startMinute > 330, 'winter dawnBell after 05:30')
  assert.ok(Math.abs(rs[0].startMinute - Math.max(0, Math.min(1439, summer.sun.sunriseMinute - 70))) < 0.01)
  assert.ok(Math.abs(rw[3].startMinute - (winter.sun.sunsetMinute - 15)) < 0.01)
  // 20+ day windows still cover all five events without wrapping
  for (const day of [0, 20, 40, 60, 80, 100, 119]) {
    const w = getTimeWeatherView(createTimeWeather({ day, hour: 12, weather: 'clear' }))
    const rows = livingScheduleRows(w)
    for (const r of rows) assert.ok(r.startMinute >= 0 && r.endMinute <= 1440 && r.endMinute > r.startMinute, 'day ' + day + ' ' + r.id)
  }
})

test('W40 market: opening → open → closing → evening → closed phases follow the schedule and weather', () => {
  assert.equal(evaluateLivingTaishan(viewAt(240)).market.phase, 'closed')
  assert.equal(evaluateLivingTaishan(viewAt(360)).market.phase, 'opening')
  assert.equal(evaluateLivingTaishan(viewAt(600)).market.phase, 'open')
  assert.equal(evaluateLivingTaishan(viewAt(1025)).market.phase, 'closing')
  assert.equal(evaluateLivingTaishan(viewAt(1200)).market.phase, 'evening')
  assert.equal(evaluateLivingTaishan(viewAt(1380)).market.phase, 'closed')
  assert.ok(evaluateLivingTaishan(viewAt(600)).market.intensity > 0.95)
  assert.ok(evaluateLivingTaishan(viewAt(360)).market.intensity < 0.3)
  assert.equal(evaluateLivingTaishan(viewAt(600)).market.open, true)
  assert.equal(evaluateLivingTaishan(viewAt(1380)).market.open, false)
  const rain = evaluateLivingTaishan(weatherView(600, 'rain')).market.intensity
  const clear = evaluateLivingTaishan(viewAt(600)).market.intensity
  assert.ok(rain < clear * 0.5, 'rain thins the market: ' + rain + ' vs ' + clear)
})

test('W40 weather linkage: rain/snow dampen crowd & incense, fog/rain light the lanterns by day, afterrain recovers', () => {
  const clear = evaluateLivingTaishan(viewAt(600))
  const rain = evaluateLivingTaishan(weatherView(600, 'rain'))
  const snow = evaluateLivingTaishan(weatherView(600, 'snow'))
  const fog = evaluateLivingTaishan(weatherView(600, 'fog'))
  const afterrain = evaluateLivingTaishan(weatherView(600, 'afterrain'))
  assert.ok(rain.crowd.intensity < clear.crowd.intensity && rain.crowd.intensity < 0.4)
  assert.ok(snow.crowd.intensity < clear.crowd.intensity)
  assert.ok(rain.voice.intensity < clear.voice.intensity)
  assert.ok(rain.incense.intensity < clear.incense.intensity)
  assert.ok(rain.lantern.intensity > clear.lantern.intensity, 'rainy noon lights the lanterns')
  assert.ok(fog.lantern.intensity > clear.lantern.intensity)
  assert.ok(afterrain.crowd.intensity > rain.crowd.intensity && afterrain.crowd.intensity > 0.9)
  assert.ok(afterrain.incense.intensity > rain.incense.intensity)
  assert.equal(clear.weatherLink.rain, false); assert.equal(rain.weatherLink.rain, true); assert.equal(afterrain.weatherLink.afterrain, true)
  assert.ok(rain.weatherLink.notes[0].includes('雨'))
  assert.deepEqual(Object.keys(LIVING_WEATHER_FACTORS).sort(), ['afterrain', 'clear', 'cloud', 'fog', 'rain', 'snow'])
  assert.deepEqual(livingWeatherFactors('bogus'), LIVING_WEATHER_FACTORS.clear)
})

test('W40 time-of-day: lanterns at night, incense peaks around 晨钟, steam rises in the cold', () => {
  const night = evaluateLivingTaishan(viewAt(120))
  const noon = evaluateLivingTaishan(viewAt(720))
  const bell = evaluateLivingTaishan(viewAt(360))
  assert.ok(night.lantern.intensity > 0.95 && noon.lantern.intensity === 0)
  assert.ok(bell.incense.intensity > noon.incense.intensity && noon.incense.intensity > night.incense.intensity)
  assert.equal(noon.lantern.label, '灯未点')
  assert.ok(night.lantern.label === '灯火满街')
  assert.ok(bell.incense.intensity >= 0.6, 'incense at dawn bell: ' + bell.incense.intensity)
  assert.equal(night.dayPhase, 'night'); assert.equal(noon.dayPhase, 'noon')
  assert.ok(noon.steam.intensity > 0 && noon.steam.intensity > night.steam.intensity)
  assert.ok(noon.sun.goldenHour === 0 && evaluateLivingTaishan(viewAt(415)).sun.goldenHour > 0.8)
})

test('W40 proximity: near flag uses route s and the event site radius', () => {
  const atDaimiao = evaluateLivingTaishan(viewAt(360), { s: 40 })
  assert.equal(atDaimiao.activeEvent.id, 'dawnBell')
  assert.equal(atDaimiao.activeEvent.near, true)
  const atStreet = evaluateLivingTaishan(viewAt(360), { s: 1780 })
  assert.equal(atStreet.activeEvent.id, 'dawnBell')
  assert.equal(atStreet.activeEvent.near, false, 'street is outside the 岱庙 bell radius')
  assert.equal(evaluateLivingTaishan(viewAt(400), { s: 9840 }).activeEvent.near, true, '日出 at 日观峰')
  assert.equal(evaluateLivingTaishan(viewAt(400), { s: 2000 }).activeEvent.near, false)
  assert.equal(evaluateLivingTaishan(viewAt(455), { s: 1780 }).activeEvent.near, true, '开市 near 红门街市')
  assert.equal(evaluateLivingTaishan(viewAt(455), { s: 1000 }).activeEvent.near, false)
  assert.equal(evaluateLivingTaishan(viewAt(1025), { s: 1677 }).activeEvent.near, true, '暮鼓 at 关帝庙')
  assert.equal(evaluateLivingTaishan(viewAt(1025), { s: 5000 }).activeEvent.near, false)
})

test('W40 pure: deterministic, input view untouched, frozen fields, schedule text', () => {
  const view = viewAt(600)
  const snapshot = JSON.stringify(view)
  const a = evaluateLivingTaishan(view)
  const b = evaluateLivingTaishan(view)
  assert.deepEqual(a, b)
  assert.equal(JSON.stringify(view), snapshot, 'input view not mutated')
  assert.equal(a.version, LIVING_TAISHAN_VERSION)
  assert.equal(a.scheduleLine, '晨钟 05:40 · 日出 06:30 · 开市 07:15 · 暮鼓 16:54 · 收市 17:29')
  assert.equal(LIVING_TAISHAN_SCHEMA, 'living-taishan-1')
  assert.equal(LIVING_EVENT_TEMPLATES.length, 5)
  const late = evaluateLivingTaishan(viewAt(1200))
  assert.equal(late.nextEvent.id, 'dawnBell')
  assert.equal(late.nextEvent.startClock, '05:40')
  assert.ok(late.nextEvent.inMinutes > 500 && late.nextEvent.inMinutes < 700)
  const w = livingMinutesForEvent(view, 'dawnBell')
  assert.ok(w && Math.abs(w.startMinute - 340.42) < 0.01)
})

test('W40 anchors: six incense sites + six hero shots + frozen world hash, no geometry edit', () => {
  const src = resolve(ROOT, 'world-src/living/living-taishan.anchors.json')
  const pub = resolve(ROOT, 'public/data/living/living-taishan.anchors.json')
  assert.ok(existsSync(src) && existsSync(pub))
  assert.equal(readFileSync(src, 'utf8'), readFileSync(pub, 'utf8'), 'world-src and public anchors are the same doc')
  const a = readJson(pub)
  assert.equal(a.schemaVersion, 'living-taishan-anchors-1')
  assert.equal(a.incenseSites.length, 6)
  assert.equal(a.heroShots.length, 6)
  assert.deepEqual(a.heroShots.map((h) => h.id), ['hero1-dawn-bell', 'hero2-hongmen-market', 'hero3-stream-bridge', 'hero4-cloud-ladder', 'hero5-heaven-street', 'hero6-summit-sunrise'])
  assert.deepEqual(a.heroShots.map((h) => h.title), ['山麓晨钟', '红门街市', '松石溪桥', '云梯天险', '天门天街', '岱顶日出'])
  for (const s of a.incenseSites) assert.ok(s.s >= 0 && s.s < 9887.02 && Number.isFinite(s.lateralM))
  for (const h of a.heroShots) {
    assert.ok(h.s >= 0 && h.s <= 9887.02)
    assert.ok(h.time.hour >= 0 && h.time.hour < 24 && h.time.minute >= 0 && h.time.minute < 60)
    assert.ok(['clear', 'cloud', 'fog', 'rain', 'afterrain', 'snow'].includes(h.weather))
  }
  assert.ok(a.heroShots.some((h) => h.expectLiving === 'dawnBell'))
  assert.ok(a.heroShots.some((h) => h.expectLiving === 'sunrise'))
  const world = readJson(resolve(ROOT, 'public/data/world.v4.json'))
  assert.equal(a.worldContentHash, '4997064cd74b8e0d', 'anchors bind the W43/W44-final world')
  assert.equal(world.contentHash, '4997064cd74b8e0d', 'world contentHash frozen by W43/W44 (W40 rebind)')
  assert.equal(a.npcStreet.routeId, 'full')
  assert.ok(Array.isArray(a.heroShots) && a.heroShots.filter((h) => h.mode === 'tour').length === 5)
})

test('W40 anchors: sha256 fingerprint matches the canonical doc', () => {
  const a = readJson(resolve(ROOT, 'public/data/living/living-taishan.anchors.json'))
  const sha = a.anchorsSha256
  assert.match(sha, /^[0-9a-f]{16}$/)
  const clone = { ...a, anchorsSha256: null }
  // build script hashes JSON.stringify({...doc, anchorsSha256: undefined}) — canonical string omits the field.
  const { anchorsSha256, ...rest } = a
  const canonical = JSON.stringify(rest)
  assert.equal(createHash('sha256').update(canonical).digest('hex').slice(0, 16), sha)
})
