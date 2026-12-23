/**
 * W35 hike-merge unit tests (pure hash router/model/prefs + source wiring after merge).
 * Run: node --experimental-strip-types --test tests/unit/hikeMerge.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseHikeHash, isHikeHash, hikeHashForStop, HikeHashRouter, windowHashEnvironment,
  stationById, nearestStationAtS, HIKE_AREA_STOP, normalizeHikeHash,
} from '../../src/ui/hikeHash.ts'
import {
  headingFromYaw, cardinalFromHeading, headBobOffset, hikeStopContext, altitudePercent,
  hikeFovDegFromSettings, hikeFovDegToRad, clampHikeFovDeg, clampHikeSensitivity,
  formatKm, HIKE_AT_STOP_M, HIKE_FOV_MIN_DEG, HIKE_FOV_MAX_DEG, HIKE_SENSITIVITY_MIN, HIKE_SENSITIVITY_MAX,
  HIKE_BOB_WALK_AMP, HIKE_BOB_RUN_AMP, HIKE_BOB_RUN_SPEED, HIKE_ELEV_MIN, HIKE_ELEV_MAX,
} from '../../src/ui/hikeModel.ts'
import {
  sanitizeHikePrefs, loadHikePrefs, saveHikePrefs, HIKE_PREFS_STORAGE_KEY,
} from '../../src/ui/hikeMode.ts'
import { MAP_STATIONS, MAP_STATION_COUNT, MAP_FULL_ROUTE_S_MAX } from '../../src/ui/mapData.ts'

function mockStorage(initial = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)) },
  }
}

// ---------------------------------------------------------------------------
// #/hike hash parser + router
// ---------------------------------------------------------------------------

test('hash: #/hike variants enter hike mode; other hashes never do', () => {
  for (const h of ['#/hike', '#hike', '#/hike/', '#/hike?stop=shibapan', '#/HIKE?stop=daimiao', '#/hike?area=street', '#/hike?route=1', '#/hike?physics=1&area=hongmen']) {
    const route = parseHikeHash(h)
    assert.equal(route.hike, true, h + ' should be a hike route')
    assert.equal(isHikeHash(h), true, h)
    assert.ok(route.hash.startsWith('#'), 'normalized hash starts with #')
  }
  for (const h of ['', '#', '#/', '#/tour', '#/hike-notes', '#/hiker', '#/hikex', '#/hike/extra', '#/tour?stop=shibapan']) {
    assert.equal(parseHikeHash(h).hike, false, h + ' must not enter hike mode')
    assert.equal(isHikeHash(h), false, h)
  }
})

test('hash: deep link stop= resolves all 26 stations and rejects unknown ids', () => {
  assert.equal(MAP_STATIONS.length, MAP_STATION_COUNT)
  for (const st of MAP_STATIONS) {
    const route = parseHikeHash('#/hike?stop=' + st.id)
    assert.equal(route.hike, true)
    assert.equal(route.stopId, st.id)
    assert.equal(route.source, 'stop')
    assert.equal(route.invalidStop, null)
    assert.equal(route.rawStop, st.id)
  }
  const bad = parseHikeHash('#/hike?stop=not-a-station')
  assert.equal(bad.hike, true)
  assert.equal(bad.stopId, null)
  assert.equal(bad.invalidStop, 'not-a-station')
  assert.equal(bad.source, null)
  // invalid stop must never silently fall back to an area alias
  const badWithArea = parseHikeHash('#/hike?stop=not-a-station&area=street')
  assert.equal(badWithArea.stopId, null)
  assert.equal(badWithArea.invalidStop, 'not-a-station')
  // whitespace / case trimmed
  assert.equal(parseHikeHash('#/hike?stop=%20ShibaPan%20').stopId, 'shibapan')
})

test('hash: legacy ?area= aliases map to a representative station', () => {
  for (const [area, stopId] of Object.entries(HIKE_AREA_STOP)) {
    const route = parseHikeHash('#/hike?area=' + area)
    assert.equal(route.stopId, stopId, area + ' -> ' + stopId)
    assert.equal(route.source, 'area')
    assert.ok(stationById(stopId), 'alias target exists: ' + stopId)
  }
  assert.equal(parseHikeHash('#/hike?area=street').stopId, 'guandimiao')
  assert.equal(parseHikeHash('#/hike?area=hongmen').stopId, 'hongmengong')
  const unknown = parseHikeHash('#/hike?area=moon-base')
  assert.equal(unknown.stopId, null)
  assert.equal(unknown.invalidArea, 'moon-base')
})

test('hash: legacy ?s= corridor distance + ?route=1 flag', () => {
  const byS = parseHikeHash('#/hike?s=8090')
  assert.equal(byS.source, 's')
  assert.equal(byS.sMeters, 8090)
  assert.equal(byS.stopId, 'shibapan', 'nearest station to s=8090 is shibapan')
  assert.equal(nearestStationAtS(0)?.id, 'daimiao')
  assert.equal(nearestStationAtS(9887)?.id, 'riguanfeng')
  assert.equal(parseHikeHash('#/hike?s=').sMeters, null)
  assert.equal(parseHikeHash('#/hike?s=-5').sMeters, null)
  assert.equal(parseHikeHash('#/hike?route=1').legacyRoute, true)
  assert.equal(parseHikeHash('#/hike?route=1').stopId, null)
  // stop= wins over s=
  assert.equal(parseHikeHash('#/hike?stop=nantianmen&s=8090').stopId, 'nantianmen')
})

test('hash: canonical stop URL round-trips', () => {
  assert.equal(hikeHashForStop('shibapan'), '#/hike?stop=shibapan')
  assert.equal(hikeHashForStop(null), '#/hike')
  assert.equal(parseHikeHash(hikeHashForStop('riguanfeng')).stopId, 'riguanfeng')
  assert.equal(normalizeHikeHash('/hike'), '#/hike')
  // a stop id is encodeURIComponent-ed (no ids need it today, but keep it safe)
  assert.equal(parseHikeHash(hikeHashForStop('a b')).invalidStop, 'a b')
})

test('hash router: emits initial route, reacts to hashchange, stops cleanly', () => {
  let hash = ''
  const listeners = new Set()
  const env = {
    getHash: () => hash,
    addEventListener: (type, fn) => { if (type === 'hashchange') listeners.add(fn) },
    removeEventListener: (type, fn) => { if (type === 'hashchange') listeners.delete(fn) },
  }
  const seen = []
  const router = new HikeHashRouter(env, (route) => seen.push(route.hike ? 'hike:' + (route.stopId ?? '-') : 'other'))
  router.start()
  assert.deepEqual(seen, ['other'])
  hash = '#/hike'
  for (const fn of listeners) fn()
  hash = '#/hike?stop=shibapan'
  for (const fn of listeners) fn()
  hash = '#/'
  for (const fn of listeners) fn()
  assert.deepEqual(seen, ['other', 'hike:-', 'hike:shibapan', 'other'])
  router.stop()
  assert.equal(listeners.size, 0)
  router.stop() // idempotent
  assert.equal(typeof windowHashEnvironment, 'function')
})

// ---------------------------------------------------------------------------
// heading / compass / altimeter / stop context
// ---------------------------------------------------------------------------

test('compass maths: yaw=PI faces north (0°), yaw=PI/2 faces east (90°) — same as openworld HUD', () => {
  assert.ok(Math.abs(headingFromYaw(Math.PI) - 0) < 1e-9)
  assert.ok(Math.abs(headingFromYaw(Math.PI / 2) - 90) < 1e-9)
  assert.ok(Math.abs(headingFromYaw(0) - 180) < 1e-9)
  assert.ok(Math.abs(headingFromYaw(-Math.PI / 2) - 270) < 1e-9)
  assert.equal(cardinalFromHeading(0), '北')
  assert.equal(cardinalFromHeading(45), '东北')
  assert.equal(cardinalFromHeading(180), '南')
  assert.equal(cardinalFromHeading(359), '北')
  assert.equal(cardinalFromHeading(-90), '西')
})

test('stop context: at-stop within 20 m, next ahead otherwise, last station at the summit', () => {
  const shibapan = MAP_STATIONS.find((s) => s.id === 'shibapan')
  const at = hikeStopContext(shibapan.s, MAP_STATIONS)
  assert.equal(at.atStop, true)
  assert.equal(at.next.id, 'shibapan')
  assert.ok(at.nearestDistM <= 1e-6)
  const between = hikeStopContext(shibapan.s + 30, MAP_STATIONS)
  assert.equal(between.atStop, false)
  assert.equal(between.next.id, 'shengxianfang')
  assert.ok(Math.abs(between.nextRemainingM - (MAP_STATIONS.find((s) => s.id === 'shengxianfang').s - (shibapan.s + 30))) < 1e-6)
  const justBefore = hikeStopContext(shibapan.s - HIKE_AT_STOP_M - 1, MAP_STATIONS)
  assert.equal(justBefore.next.id, 'shibapan')
  const end = hikeStopContext(MAP_FULL_ROUTE_S_MAX + 50, MAP_STATIONS)
  assert.equal(end.next.id, 'riguanfeng')
  assert.equal(end.nextRemainingM, 0)
  assert.equal(hikeStopContext(0, []).next, null)
})

test('altimeter bounds mirror the legacy shell (154..1534 m)', () => {
  assert.equal(HIKE_ELEV_MIN, 154)
  assert.equal(HIKE_ELEV_MAX, 1534)
  assert.equal(altitudePercent(154), 0)
  assert.equal(altitudePercent(1534), 100)
  assert.equal(altitudePercent(0), 0)
  assert.equal(altitudePercent(99999), 100)
  assert.ok(Math.abs(altitudePercent((154 + 1534) / 2) - 50) < 1e-9)
})

// ---------------------------------------------------------------------------
// FOV / sensitivity bridge to shared openworld settings
// ---------------------------------------------------------------------------

test('fov bridge: settings radians ↔ legacy degrees (55..85), default settings 1.18 rad → 68°', () => {
  assert.equal(hikeFovDegFromSettings(1.18), 68)
  assert.equal(hikeFovDegFromSettings(NaN), 68)
  assert.equal(clampHikeFovDeg(10), HIKE_FOV_MIN_DEG)
  assert.equal(clampHikeFovDeg(999), HIKE_FOV_MAX_DEG)
  assert.equal(clampHikeFovDeg(NaN), 68)
  for (const deg of [55, 68, 72, 85]) {
    const rad = hikeFovDegToRad(deg)
    assert.ok(Math.abs((rad * 180) / Math.PI - deg) < 1e-9)
    assert.equal(hikeFovDegFromSettings(rad), deg)
  }
  assert.equal(hikeFovDegToRad(99), (85 * Math.PI) / 180)
  assert.equal(clampHikeSensitivity(0.01), HIKE_SENSITIVITY_MIN)
  assert.equal(clampHikeSensitivity(99), HIKE_SENSITIVITY_MAX)
  assert.equal(clampHikeSensitivity(NaN), 1)
  assert.equal(formatKm(8090.27, MAP_FULL_ROUTE_S_MAX), '8.09 / 9.89 km')
})

// ---------------------------------------------------------------------------
// head-bob (legacy HikeWorld formula)
// ---------------------------------------------------------------------------

test('head-bob: legacy formula, off when disabled / airborne / idle', () => {
  assert.equal(headBobOffset(100, 2.2, true, false), 0)
  assert.equal(headBobOffset(100, 2.2, false, true), 0)
  assert.equal(headBobOffset(100, 0, true, true), 0)
  assert.equal(headBobOffset(100, 0.1, true, true), 0)
  assert.equal(headBobOffset(NaN, 2.2, true, true), 0)
  const walking = headBobOffset(100, 2.2, true, true)
  assert.ok(Math.abs(walking - Math.sin(100 * 2.1) * HIKE_BOB_WALK_AMP) < 1e-12)
  const running = headBobOffset(100, 5.0, true, true)
  assert.ok(Math.abs(running - Math.sin(100 * 2.9) * HIKE_BOB_RUN_AMP) < 1e-12)
  // clamp of the amplitude: never beyond legacy amplitudes
  for (let s = 0; s < 50; s += 0.37) {
    assert.ok(Math.abs(headBobOffset(s, 2.2, true, true)) <= HIKE_BOB_WALK_AMP + 1e-12)
    assert.ok(Math.abs(headBobOffset(s, 6.0, true, true)) <= HIKE_BOB_RUN_AMP + 1e-12)
  }
  // deterministic (arc-length phase) and both signs occur
  assert.equal(headBobOffset(12.34, 2.2, true, true), headBobOffset(12.34, 2.2, true, true))
  assert.ok(headBobOffset(12.34, 2.2, true, true) !== headBobOffset(12.34, 5.0, true, true))
  assert.equal(HIKE_BOB_RUN_SPEED, 3.6)
})

// ---------------------------------------------------------------------------
// hike prefs (head-bob toggle, own small localStorage record; fov/sens live in shared settings)
// ---------------------------------------------------------------------------

test('hike prefs: defaults on, tolerant parse, storage roundtrip', () => {
  assert.deepEqual(sanitizeHikePrefs(null), { headBob: true })
  assert.deepEqual(sanitizeHikePrefs({ headBob: false }), { headBob: false })
  assert.deepEqual(sanitizeHikePrefs({ headBob: 'nope' }), { headBob: true })
  const storage = mockStorage()
  assert.deepEqual(loadHikePrefs(storage), { headBob: true })
  saveHikePrefs({ headBob: false }, storage)
  assert.ok(storage.data.has(HIKE_PREFS_STORAGE_KEY))
  assert.deepEqual(JSON.parse(storage.data.get(HIKE_PREFS_STORAGE_KEY)), { headBob: false })
  assert.deepEqual(loadHikePrefs(storage), { headBob: false })
  assert.deepEqual(loadHikePrefs(mockStorage({ [HIKE_PREFS_STORAGE_KEY]: '{broken' })), { headBob: true })
  assert.deepEqual(loadHikePrefs(null), { headBob: true })
  // missing storage must never throw
  const throwing = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
  assert.deepEqual(loadHikePrefs(throwing), { headBob: true })
  saveHikePrefs({ headBob: false }, throwing)
})
