/**
 * timeWeather core unit tests (task-63) — node:test, no browser, no engine.
 *
 * Run:
 *   node --experimental-strip-types --test tests/unit/timeWeather.test.mjs
 *
 * Covers: 24h game clock + 24h string parsing, 4 seasons + year wrap,
 * sun azimuth/elevation + daylight phases, the six weather states and their
 * weighted deterministic transitions, scripted override priority, wetness +
 * snow ODEs, ambient light/sky/fog/temperature, tick-granularity consistency,
 * save round-trip + corrupt-save degradation, and input immutability.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  SEASONS,
  SEASON_LABELS,
  WEATHER_STATES,
  WEATHER_IDS,
  WEATHER_LABELS,
  MINUTES_PER_DAY,
  DEFAULT_DAYS_PER_SEASON,
  DEFAULT_LATITUDE_DEG,
  DEFAULT_GAME_MINUTES_PER_SECOND,
  DEFAULT_SEED,
  AFTERRAIN_WETNESS_FLOOR,
  SURFACE_INTEGRATION_STEP_MINUTES,
  WEATHER_PROFILES,
  SEASON_CLIMATE,
  TRANSITION_WEIGHTS,
  createClock,
  normalizeClock,
  addClockMinutes,
  tickClock,
  clockToAbsMinutes,
  absMinutesToClock,
  parseClockMinutes,
  formatClock,
  seasonForDay,
  dayOfSeason,
  dayOfYear,
  daysPerYear,
  seasonProgress,
  timeContext,
  computeSunAngles,
  sunAzimuthElevation,
  computeMoonAngles,
  getMoonSample,
  nextRandom,
  fogHourWeight,
  weatherTransitionWeights,
  pickNextWeather,
  normalizeWeatherId,
  computeTemperatureC,
  createTimeWeather,
  createTimeWeatherState,
  advanceTimeWeather,
  tickTimeWeather,
  forceWeather,
  clearForcedWeather,
  getAmbientSample,
  getSunSample,
  getTimeWeatherView,
  serializeTimeWeatherState,
  deserializeTimeWeatherState,
} from '../../src/world/timeWeather.ts'

import {
  SEASONS as GAMEPLAY_SEASONS,
  evaluateCondition,
  parseClockMinutes as gameplayParseClockMinutes,
} from '../../src/gameplay/conditions.ts'

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

function close(actual, expected, eps = 1e-6) {
  assert.ok(Number.isFinite(actual), 'expected a finite number, got ' + actual)
  assert.ok(Math.abs(actual - expected) <= eps, actual + ' is not within ' + eps + ' of ' + expected)
}

function assertRgb(color) {
  assert.ok(Array.isArray(color) && color.length === 3, 'expected an sRGB triple')
  for (const channel of color) {
    assert.ok(Number.isFinite(channel) && channel >= 0 && channel <= 1, 'channel out of 0..1: ' + channel)
  }
}

function assertUnit(vector) {
  assert.ok(Array.isArray(vector) && vector.length === 3)
  const length = Math.hypot(vector[0], vector[1], vector[2])
  close(length, 1, 1e-9)
}

function weatherTimeline(seed, totalMinutes = 1440 * 10, step = 5) {
  let state = createTimeWeather({ seed, minuteOfDay: 480 })
  const events = []
  let last = state.weather
  for (let elapsed = 0; elapsed < totalMinutes; elapsed += step) {
    state = advanceTimeWeather(state, step)
    if (state.weather !== last) {
      events.push(state.weather + '@' + state.weatherStartAbsMin)
      last = state.weather
    }
  }
  return events.join('|')
}

// ---------------------------------------------------------------------------
// Game clock — 24 h
// ---------------------------------------------------------------------------

test('clock: 24h normalization, midnight rollover, day arithmetic', () => {
  assert.deepEqual(createClock(), { day: 0, minuteOfDay: 480 }) // default 08:00
  assert.deepEqual(createClock({ hour: 23, minute: 50 }), { day: 0, minuteOfDay: 1430 })
  assert.deepEqual(createClock({ minuteOfDay: 0 }), { day: 0, minuteOfDay: 0 })
  assert.deepEqual(createClock({ day: 2, minuteOfDay: 1440 }), { day: 3, minuteOfDay: 0 })

  assert.deepEqual(normalizeClock(0, 1440), { day: 1, minuteOfDay: 0 })
  assert.deepEqual(normalizeClock(2, -30), { day: 1, minuteOfDay: 1410 })
  assert.deepEqual(normalizeClock(-5, 100), { day: 0, minuteOfDay: 0 }) // clamps at world start
  assert.deepEqual(normalizeClock(1.9, 0), { day: 1, minuteOfDay: 0 }) // day is floored

  assert.deepEqual(addClockMinutes({ day: 0, minuteOfDay: 1430 }, 20), { day: 1, minuteOfDay: 10 })
  assert.deepEqual(addClockMinutes({ day: 0, minuteOfDay: 0 }, 3000), { day: 2, minuteOfDay: 120 })
  assert.deepEqual(addClockMinutes({ day: 1, minuteOfDay: 0 }, -1), { day: 0, minuteOfDay: 1439 })

  assert.equal(clockToAbsMinutes({ day: 2, minuteOfDay: 123.5 }), 3003.5)
  assert.deepEqual(absMinutesToClock(3003.5), { day: 2, minuteOfDay: 123.5 })

  assert.throws(() => normalizeClock(NaN, 0), RangeError)
  assert.throws(() => addClockMinutes({ day: 0, minuteOfDay: 0 }, Infinity), RangeError)
  assert.throws(() => absMinutesToClock(NaN), RangeError)
})

test('clock: tickClock honours the time scale and no-op boundaries', () => {
  const midnight = createClock({ minuteOfDay: 0 })
  assert.deepEqual(tickClock(midnight, 3600), { day: 2, minuteOfDay: 720 }) // 3600 game min = 2.5 days
  assert.deepEqual(tickClock(midnight, 3600, 1 / 60), { day: 0, minuteOfDay: 60 }) // 1 game min per real min
  assert.deepEqual(tickClock(createClock({ minuteOfDay: 1430 }), 60), { day: 1, minuteOfDay: 50 })
  assert.equal(DEFAULT_GAME_MINUTES_PER_SECOND, 1)

  assert.equal(tickClock(midnight, 0), midnight)
  assert.equal(tickClock(midnight, -5), midnight)
  assert.throws(() => tickClock(midnight, NaN), RangeError)
  assert.throws(() => tickClock(midnight, 1, NaN), RangeError)
  assert.throws(() => tickClock(midnight, 1, 0), RangeError)
})

test('clock: parseClockMinutes / formatClock mirror the gameplay 24h contract', () => {
  assert.equal(parseClockMinutes('05:30'), 330)
  assert.equal(parseClockMinutes('0:00'), 0)
  assert.equal(parseClockMinutes('23:59'), 1439)

  for (const bad of ['24:00', '12:60', '-1:00', 'abc', '5:3', '', null, 330, ' 05:30']) {
    assert.equal(parseClockMinutes(bad), null, 'should reject: ' + String(bad))
  }
  // same parser contract as gameplay conditions (used by time conditions)
  for (const text of ['00:00', '05:30', '23:59', '24:00', 'x']) {
    assert.equal(parseClockMinutes(text), gameplayParseClockMinutes(text))
  }

  assert.equal(formatClock(330), '05:30')
  assert.equal(formatClock(0), '00:00')
  assert.equal(formatClock(1439), '23:59')
  assert.equal(formatClock(1439.9), '23:59') // floor
  assert.equal(formatClock(1440), '00:00') // wraps
  assert.equal(formatClock(-1), '23:59')
})

// ---------------------------------------------------------------------------
// Seasons
// ---------------------------------------------------------------------------

test('seasons: four equal seasons, 120-day year, boundary and wrap', () => {
  assert.deepEqual([...SEASONS], ['spring', 'summer', 'autumn', 'winter'])
  assert.equal(DEFAULT_DAYS_PER_SEASON, 30)
  assert.equal(daysPerYear(), 120)
  assert.equal(daysPerYear(7), 28)

  assert.equal(seasonForDay(0), 'spring')
  assert.equal(seasonForDay(29), 'spring')
  assert.equal(seasonForDay(30), 'summer')
  assert.equal(seasonForDay(59), 'summer')
  assert.equal(seasonForDay(60), 'autumn')
  assert.equal(seasonForDay(89), 'autumn')
  assert.equal(seasonForDay(90), 'winter')
  assert.equal(seasonForDay(119), 'winter')
  assert.equal(seasonForDay(120), 'spring') // year wrap
  assert.equal(seasonForDay(150), 'summer')
  assert.equal(seasonForDay(-1), 'winter') // negative wraps like modulo

  assert.equal(dayOfSeason(31), 1)
  assert.equal(dayOfYear(121), 1)
  assert.equal(dayOfYear(120), 0)
  assert.equal(dayOfYear(-1), 119)

  // custom season length
  assert.equal(seasonForDay(7, 7), 'summer')
  assert.equal(seasonForDay(14, 7), 'autumn')
  assert.equal(seasonForDay(21, 7), 'winter')
  assert.equal(seasonForDay(28, 7), 'spring')
  assert.equal(dayOfSeason(31, 7), 3)
})

test('seasons: progress fraction and GameplayRuntime-ready timeContext', () => {
  close(seasonProgress(createClock({ day: 15, minuteOfDay: 720 }), 30), 15.5 / 30, 1e-12)
  assert.equal(seasonProgress(createClock({ day: 0, minuteOfDay: 0 }), 30), 0)
  close(seasonProgress(createClock({ day: 29, minuteOfDay: 1439 }), 30), 1440 / 1440, 1e-3)

  const ctx = timeContext(createClock({ day: 30, minuteOfDay: 1234.7 }), 30)
  assert.deepEqual(ctx, { minuteOfDay: 1234, season: 'summer' })
  assert.ok(Number.isInteger(ctx.minuteOfDay))
  assert.deepEqual(timeContext(createClock({ day: 119, hour: 23, minute: 59 })), { minuteOfDay: 1439, season: 'winter' })
  assert.deepEqual(timeContext(createClock({ day: 45, hour: 0 })), { minuteOfDay: 0, season: 'summer' })

  for (const season of SEASONS) assert.ok(typeof SEASON_LABELS[season] === 'string' && SEASON_LABELS[season].length > 0)
})

// ---------------------------------------------------------------------------
// Sun — azimuth / elevation
// ---------------------------------------------------------------------------

test('sun: equinox noon is 53.75 deg high at Mount Tai and due south', () => {
  const sun = computeSunAngles(createClock({ day: 15, hour: 12 }))
  close(sun.elevationDeg, 90 - DEFAULT_LATITUDE_DEG, 1e-6)
  close(sun.azimuthDeg, 180, 1e-6)
  assert.equal(sun.declinationDeg, 0)
  assert.equal(sun.phase, 'day')
  assert.equal(sun.daylight, 1)
  assert.equal(sun.isDaylight, true)
  assert.equal(sun.daylightMinutes, 720)
  close(sun.sunriseMinute, 360, 1e-9)
  close(sun.sunsetMinute, 1080, 1e-9)
  close(sun.elevation01, 53.75 / 90, 1e-12)
  assert.equal(DEFAULT_LATITUDE_DEG, 36.25)
})

test('sun: summer noon is high, winter noon is low, summer days are longer', () => {
  const summer = computeSunAngles(createClock({ day: 45, hour: 12 }))
  const winter = computeSunAngles(createClock({ day: 105, hour: 12 }))
  assert.ok(summer.elevationDeg > 75, 'summer noon elevation ' + summer.elevationDeg)
  assert.ok(winter.elevationDeg > 28 && winter.elevationDeg < 33, 'winter noon elevation ' + winter.elevationDeg)
  assert.ok(summer.elevationDeg - winter.elevationDeg > 40)
  assert.ok(summer.daylightMinutes > 13 * 60)
  assert.ok(winter.daylightMinutes < 10 * 60)
  assert.ok(summer.daylightMinutes > winter.daylightMinutes + 200)
  assert.equal(summer.declinationDeg, 23.44)
  assert.equal(winter.declinationDeg, -23.44)
  assert.ok(summer.elevation01 > winter.elevation01)
  close(summer.azimuthDeg, 180, 1e-6)
  close(winter.azimuthDeg, 180, 1e-6)
})

test('sun: azimuth tracks east -> south -> west through the day', () => {
  const at = (hour, minute = 0) => computeSunAngles(createClock({ day: 15, hour, minute }))
  close(at(6).azimuthDeg, 90, 1e-6)
  close(at(18).azimuthDeg, 270, 1e-6)
  const morning = at(7)
  const evening = at(17)
  const noon = at(12)
  assert.ok(morning.azimuthDeg > 90 && morning.azimuthDeg < 180)
  assert.ok(evening.azimuthDeg > 180 && evening.azimuthDeg < 270)
  close(noon.azimuthDeg, 180, 1e-6)

  assert.ok(morning.direction[0] > 0) // sun in the east
  assert.ok(noon.direction[2] < 0) // sun in the south (-z north)
  assert.ok(evening.direction[0] < 0) // sun in the west
  for (const sample of [morning, noon, evening]) {
    assertUnit(sample.direction)
    close(sample.direction[1], Math.sin((sample.elevationDeg * Math.PI) / 180), 1e-12)
    assert.ok(sample.direction[1] > 0)
  }
  assert.equal(sunAzimuthElevation(createClock({ day: 15, hour: 9 })).azimuthDeg, at(9).azimuthDeg)
  assert.equal(sunAzimuthElevation(createClock({ day: 15, hour: 9 })).elevationDeg, at(9).elevationDeg)
})

test('sun: phase, daylight factor and isDaylight transitions', () => {
  const noon = computeSunAngles(createClock({ day: 15, hour: 12 }))
  assert.equal(noon.phase, 'day')
  assert.equal(noon.daylight, 1)

  const night = computeSunAngles(createClock({ day: 15, hour: 2 }))
  assert.equal(night.phase, 'night')
  assert.equal(night.daylight, 0)
  assert.equal(night.isDaylight, false)
  assert.equal(night.elevation01, 0)
  assert.ok(night.elevationDeg < -30)

  const dawn = computeSunAngles(createClock({ day: 15, hour: 6, minute: 15 }))
  assert.equal(dawn.phase, 'dawn')
  assert.ok(dawn.daylight > 0 && dawn.daylight < 1)
  assert.equal(dawn.isDaylight, true)

  const dusk = computeSunAngles(createClock({ day: 15, hour: 18, minute: 15 }))
  assert.equal(dusk.phase, 'dusk')
  assert.ok(dusk.daylight > 0 && dusk.daylight < 1)
  assert.equal(dusk.isDaylight, false)

  assert.equal(computeSunAngles(createClock({ day: 15, hour: 7 })).isDaylight, true)
  assert.equal(computeSunAngles(createClock({ day: 15, hour: 5 })).isDaylight, false)
  assert.equal(computeSunAngles(createClock({ day: 15, hour: 7 })).elevation01 > 0, true)
})

test('sun: polar day / polar night clamp day length without NaN', () => {
  const polarDay = computeSunAngles(createClock({ day: 45, hour: 0 }), { latitudeDeg: 80 })
  assert.equal(polarDay.daylightMinutes, 1440)
  assert.equal(polarDay.sunriseMinute, 0)
  assert.equal(polarDay.sunsetMinute, 1440)
  assert.equal(polarDay.daylight, 1)
  assert.equal(polarDay.phase, 'day')
  assert.equal(polarDay.isDaylight, true)
  assert.ok(Number.isFinite(polarDay.azimuthDeg))

  const polarNight = computeSunAngles(createClock({ day: 105, hour: 12 }), { latitudeDeg: 80 })
  assert.equal(polarNight.daylightMinutes, 0)
  assert.equal(polarNight.sunriseMinute, 720)
  assert.equal(polarNight.sunsetMinute, 720)
  assert.equal(polarNight.daylight, 0)
  assert.equal(polarNight.phase, 'night')
  assert.equal(polarNight.isDaylight, false)
  assert.ok(polarNight.elevationDeg < 0)
})

test('sun: invalid latitude/options are sanitised, not fatal', () => {
  const normal = computeSunAngles(createClock({ day: 15, hour: 12 }))
  const bad = computeSunAngles(createClock({ day: 15, hour: 12 }), { latitudeDeg: NaN, daysPerSeason: -1 })
  assert.deepEqual(bad, normal)

  const sun = getSunSample(createTimeWeather({ seed: 1, day: 45, hour: 9 }))
  assert.deepEqual(sun, computeSunAngles(createClock({ day: 45, hour: 9 }), { daysPerSeason: 30, latitudeDeg: DEFAULT_LATITUDE_DEG }))
})

test('moon: opposite-sun full-moon arc mirrors the sun and is up through the night', () => {
  const midnight = computeMoonAngles(createClock({ day: 15, hour: 0 }))
  close(midnight.elevationDeg, 53.75, 1e-6) // = -sun elevation at midnight equinox
  close(midnight.azimuthDeg, 180, 1e-9)
  assert.equal(midnight.isMoonUp, true)
  assert.equal(midnight.moonlight, 1)
  close(midnight.elevation01, 53.75 / 90, 1e-12)
  assertUnit(midnight.direction)
  assert.equal(midnight.direction[1] > 0.7, true)

  for (const hour of [0, 2, 5, 20, 23]) {
    const sun = computeSunAngles(createClock({ day: 15, hour }))
    const moon = computeMoonAngles(createClock({ day: 15, hour }))
    close(moon.elevationDeg, -sun.elevationDeg, 1e-9)
    assert.equal(moon.isMoonUp, true, 'moon should be up at ' + hour + ':00')
    close(moon.moonlight, 1, 1e-12)
    assertUnit(moon.direction)
    close(moon.direction[1], Math.sin((moon.elevationDeg * Math.PI) / 180), 1e-12)
  }

  const noon = computeMoonAngles(createClock({ day: 15, hour: 12 }))
  assert.equal(noon.isMoonUp, false)
  assert.equal(noon.moonlight, 0)
  close(noon.elevationDeg, -53.75, 1e-6)
  assert.equal(noon.elevation01, 0)
  close(computeMoonAngles(createClock({ day: 15, hour: 6 })).moonlight, 0.5, 1e-12)
  close(computeMoonAngles(createClock({ day: 15, hour: 18 })).moonlight, 0.5, 1e-12)

  const state = createTimeWeather({ day: 45, hour: 23, seed: 1 })
  assert.deepEqual(getMoonSample(state), computeMoonAngles(state.clock, { daysPerSeason: state.daysPerSeason, latitudeDeg: state.latitudeDeg }))
  const view = getTimeWeatherView(state)
  assert.deepEqual(view.moon, getMoonSample(state))
  assert.equal(view.moonlight, view.moon.moonlight)
  assert.equal(view.moonAzimuthDeg, view.moon.azimuthDeg)
  assert.equal(view.moonElevationDeg, view.moon.elevationDeg)
})

test('moon: seasonal arc — summer midnight moon is low, winter midnight moon is high', () => {
  const summer = computeMoonAngles(createClock({ day: 45, hour: 0 }))
  const winter = computeMoonAngles(createClock({ day: 105, hour: 0 }))
  close(summer.elevationDeg, 30.31, 1e-6)
  close(winter.elevationDeg, 77.19, 1e-6)
  assert.ok(winter.elevationDeg > summer.elevationDeg)
  assert.ok(summer.isMoonUp && winter.isMoonUp)
  close(summer.azimuthDeg, 180, 1e-9)
  close(winter.azimuthDeg, 180, 1e-9)

  // Before midnight the equinox moon is already up in the south-east.
  const lateEvening = computeMoonAngles(createClock({ day: 15, hour: 23 }))
  close(lateEvening.elevationDeg, 51.17, 0.01)
  assert.ok(lateEvening.azimuthDeg > 90 && lateEvening.azimuthDeg < 180, 'late evening moon az ' + lateEvening.azimuthDeg)
  assert.equal(lateEvening.isMoonUp, true)
})

// ---------------------------------------------------------------------------
// Weather ids, profiles, weights
// ---------------------------------------------------------------------------

test('weather: six states in canonical order with complete profiles and labels', () => {
  assert.deepEqual([...WEATHER_STATES], ['clear', 'cloud', 'fog', 'rain', 'afterrain', 'snow'])
  assert.equal(WEATHER_IDS, WEATHER_STATES)

  for (const id of WEATHER_STATES) {
    const profile = WEATHER_PROFILES[id]
    assert.equal(profile.id, id)
    assert.equal(profile.label, WEATHER_LABELS[id])
    assert.ok(typeof WEATHER_LABELS[id] === 'string' && WEATHER_LABELS[id].length > 0)
    for (const key of ['cloudCover', 'fogDensity', 'wind', 'sunFactor', 'wettingPerMinute', 'dryingPerMinute']) {
      assert.ok(Number.isFinite(profile[key]) && profile[key] >= 0 && profile[key] <= 1, id + '.' + key + ' out of range')
    }
    assert.ok(Number.isFinite(profile.meltFactor) && profile.meltFactor > 0 && profile.meltFactor <= 2)
    assert.ok(Number.isFinite(profile.temperatureOffsetC))
    assert.ok(Array.isArray(profile.holdMinutes) && profile.holdMinutes.length === 2)
    assert.ok(profile.holdMinutes[0] >= 1 && profile.holdMinutes[0] <= profile.holdMinutes[1])
    assert.ok(Number.isInteger(profile.holdMinutes[0]) && Number.isInteger(profile.holdMinutes[1]))
    assertRgb(profile.tint)
  }
  assert.ok(WEATHER_PROFILES.rain.wettingPerMinute > 0)
  for (const id of ['clear', 'cloud', 'fog', 'afterrain', 'snow']) assert.equal(WEATHER_PROFILES[id].wettingPerMinute, 0)
  assert.equal(WEATHER_LABELS.afterrain, '雨后')
})

test('weather: normalizeWeatherId degrades unknown / missing input to clear', () => {
  for (const id of WEATHER_STATES) assert.equal(normalizeWeatherId(id), id)
  for (const bad of ['storm', 'hail', '', null, undefined, 0, 42, {}, []]) {
    assert.equal(normalizeWeatherId(bad), 'clear')
  }
})

test('weather: transition table has no self loops, positive rows, snow only in winter', () => {
  for (const season of SEASONS) {
    assert.ok(TRANSITION_WEIGHTS[season], 'missing season ' + season)
    for (const from of WEATHER_STATES) {
      assert.ok(TRANSITION_WEIGHTS[season][from], 'missing row ' + season + '/' + from)
      const weights = weatherTransitionWeights(from, season, 720)
      assert.equal(weights[from], 0, 'self loop ' + season + '/' + from)
      let total = 0
      for (const target of WEATHER_STATES) {
        assert.ok(Number.isFinite(weights[target]) && weights[target] >= 0)
        total += weights[target]
      }
      assert.ok(total > 0, 'empty transition row ' + season + '/' + from)
      if (season !== 'winter') assert.equal(weights.snow, 0, 'snow target outside winter: ' + season + '/' + from)
      assert.equal(weights.afterrain > 0, from === 'rain', 'afterrain only follows rain: ' + season + '/' + from)
    }
  }
  assert.ok(weatherTransitionWeights('clear', 'winter', 720).snow > 0)
  assert.ok(weatherTransitionWeights('clear', 'summer', 720).snow === 0)
})

test('weather: dawn fog multiplier shapes fog weights; unknown inputs are sanitised', () => {
  close(fogHourWeight(300), 1.65, 1e-9)
  close(fogHourWeight(1020), 0.35, 1e-9)
  assert.ok(fogHourWeight(300) > fogHourWeight(720))
  assert.ok(fogHourWeight(720) > fogHourWeight(1020))

  const dawn = weatherTransitionWeights('clear', 'spring', 300)
  const afternoon = weatherTransitionWeights('clear', 'spring', 1020)
  close(dawn.fog, 12 * 1.65, 1e-9)
  close(afternoon.fog, 12 * 0.35, 1e-9)
  assert.ok(dawn.fog > afternoon.fog)
  assert.equal(dawn.cloud, afternoon.cloud) // non-fog weights unchanged

  // unknown from -> clear row; unknown season -> spring (no throw)
  assert.deepEqual(weatherTransitionWeights('nope', 'spring', 720), weatherTransitionWeights('clear', 'spring', 720))
  assert.deepEqual(weatherTransitionWeights('clear', 'nope', 720), weatherTransitionWeights('clear', 'spring', 720))
})

test('weather: pickNextWeather is deterministic, weighted and time-of-day aware', () => {
  assert.equal(pickNextWeather('rain', 'spring', 600, 0.5), 'afterrain')
  assert.equal(pickNextWeather('clear', 'spring', 600, 0), 'cloud')
  assert.equal(pickNextWeather('clear', 'spring', 600, 0.999999), 'rain')
  assert.equal(pickNextWeather('clear', 'winter', 600, 0.999999), 'snow')
  assert.equal(pickNextWeather('clear', 'summer', 600, 0.999999), 'rain')
  assert.equal(pickNextWeather('clear', 'spring', 600, 0.5), pickNextWeather('clear', 'spring', 600, 0.5))

  // same roll, same season: at 05:00 it can pick fog, at 17:00 it picks cloud instead
  assert.equal(pickNextWeather('clear', 'spring', 300, 0.5), 'fog')
  assert.equal(pickNextWeather('clear', 'spring', 1020, 0.5), 'cloud')

  for (let i = 0; i < 100; i++) {
    const picked = pickNextWeather('cloud', 'autumn', 720, i / 100)
    assert.ok(WEATHER_STATES.includes(picked))
    assert.notEqual(picked, 'cloud')
  }
  // out-of-range roll is clamped, not NaN
  assert.equal(pickNextWeather('clear', 'spring', 600, -1), 'cloud')
  assert.equal(pickNextWeather('clear', 'spring', 600, 9), 'rain')
})

test('weather: mulberry32 nextRandom is a deterministic uint32 stream', () => {
  const first = nextRandom(1)
  assert.ok(first.value >= 0 && first.value < 1)
  assert.ok(Number.isInteger(first.state) && first.state >= 0 && first.state <= 0xffffffff)
  assert.deepEqual(nextRandom(1), first)
  assert.notEqual(nextRandom(1).value, nextRandom(2).value)
  assert.notEqual(nextRandom(0).value, nextRandom(1).value)

  let state = 12345
  const values = new Set()
  for (let i = 0; i < 200; i++) {
    const step = nextRandom(state)
    assert.ok(step.value >= 0 && step.value < 1)
    assert.ok(step.state >= 0 && step.state <= 0xffffffff)
    values.add(step.value)
    state = step.state
  }
  assert.ok(values.size > 100, 'PRNG must not collapse')
})

// ---------------------------------------------------------------------------
// Weather state machine — determinism
// ---------------------------------------------------------------------------

test('weather state: creation defaults and hold sampling are valid', () => {
  const state = createTimeWeather({ seed: 42 })
  assert.equal(state.version, 1)
  assert.equal(state.seed, 42)
  assert.equal(state.weather, 'clear')
  assert.equal(state.forced, false)
  assert.deepEqual(state.clock, { day: 0, minuteOfDay: 480 })
  assert.equal(state.weatherStartAbsMin, 480)
  const hold = state.weatherEndAbsMin - 480
  const [lo, hi] = WEATHER_PROFILES.clear.holdMinutes
  assert.ok(Number.isInteger(hold) && hold >= lo && hold <= hi, 'hold ' + hold)
  assert.equal(state.wetness, 0)
  assert.equal(state.snow, 0)
  assert.equal(state.daysPerSeason, 30)
  assert.equal(state.latitudeDeg, 36.25)
  assert.equal(state.gameMinutesPerSecond, 1)
  assert.ok(state.rngState >= 0 && state.rngState <= 0xffffffff)

  assert.deepEqual(createTimeWeather({ seed: 42 }), state) // same options -> same state
  assert.equal(DEFAULT_SEED, 1)
  assert.deepEqual(createTimeWeather(), createTimeWeather({ seed: 1 }))
  assert.equal(createTimeWeatherState, createTimeWeather)

  // unknown initial weather degrades to clear
  assert.equal(createTimeWeather({ weather: 'meteor' }).weather, 'clear')
  // afterrain starts with the wetness floor
  assert.equal(createTimeWeather({ weather: 'afterrain' }).wetness, AFTERRAIN_WETNESS_FLOOR)
  // explicit wetness/snow overrides are clamped
  assert.equal(createTimeWeather({ wetness: 9, snow: -2 }).wetness, 1)
  assert.equal(createTimeWeather({ wetness: 9, snow: -2 }).snow, 0)
})

test('weather state: advance is pure, deterministic and boundary-exact', () => {
  const s0 = createTimeWeather({ seed: 42, minuteOfDay: 480 })
  const before = JSON.stringify(s0)
  const s1 = advanceTimeWeather(s0, 30)
  assert.equal(JSON.stringify(s0), before, 'input must not be mutated')
  assert.equal(s1.weather, s0.weather)
  assert.equal(s1.weatherStartAbsMin, s0.weatherStartAbsMin)
  assert.equal(s1.weatherEndAbsMin, s0.weatherEndAbsMin)
  assert.deepEqual(advanceTimeWeather(s0, 30), s1) // same input -> same output
  assert.deepEqual(s1.clock, { day: 0, minuteOfDay: 510 })
  assert.equal(getTimeWeatherView(s1).weatherAgeMinutes, 30)

  // landing exactly on weatherEndAbsMin triggers the transition (inclusive boundary)
  const hold = s0.weatherEndAbsMin - 480
  const boundary = advanceTimeWeather(s0, hold)
  assert.equal(boundary.weatherStartAbsMin, s0.weatherEndAbsMin)
  assert.notEqual(boundary.weather, s0.weather)
  assert.equal(boundary.forced, false)
  assert.ok(boundary.weatherEndAbsMin > boundary.weatherStartAbsMin)

  // time advances 24h: clock wraps to the same minute on day 1, age keeps growing
  const dayLater = advanceTimeWeather(s1, MINUTES_PER_DAY)
  assert.deepEqual(dayLater.clock, { day: 1, minuteOfDay: 510 })
  assert.ok(getTimeWeatherView(dayLater).weatherAgeMinutes >= 0)
})

test('weather state: same seed reproduces the same timeline; different seeds diverge', () => {
  const a = weatherTimeline(123)
  const b = weatherTimeline(123)
  const c = weatherTimeline(124)
  assert.equal(a, b)
  assert.ok(a.length > 0, 'expected at least one transition in 10 days')
  assert.notEqual(a, c)

  let s1 = createTimeWeather({ seed: 7, minuteOfDay: 480 })
  let s2 = createTimeWeather({ seed: 7, minuteOfDay: 480 })
  for (let i = 0; i < 300; i++) {
    s1 = advanceTimeWeather(s1, 7)
    s2 = advanceTimeWeather(s2, 7)
  }
  assert.deepEqual(s1, s2)
})

test('weather state: arrival time is independent of tick granularity (tick-rate consistency)', () => {
  const start = createTimeWeather({ seed: 42, minuteOfDay: 480 })
  const run = (stepSec, totalSec) => {
    let state = start
    for (let t = 0; t < totalSec; t += stepSec) state = tickTimeWeather(state, stepSec)
    return state
  }
  const totalSec = 6 * 3600 // 6 real hours = 15 game days at 1 min / sec
  const one = run(1, totalSec)
  const five = run(5, totalSec)
  const thirty = run(30, totalSec)

  for (const other of [five, thirty]) {
    assert.deepEqual(other.clock, one.clock)
    assert.equal(other.weather, one.weather)
    close(other.weatherStartAbsMin, one.weatherStartAbsMin, 1e-6)
    close(other.weatherEndAbsMin, one.weatherEndAbsMin, 1e-6)
    assert.equal(other.rngState, one.rngState)
    close(other.wetness, one.wetness, 1e-4)
    close(other.snow, one.snow, 1e-4)
  }
  assert.equal(one.clock.day, 15)
  assert.equal(one.clock.minuteOfDay, 480)

  // fixed-step vs one big jump over the same span (constant weather, mid-day)
  const jump = advanceTimeWeather(start, 120)
  let stepped = start
  for (let i = 0; i < 120; i++) stepped = advanceTimeWeather(stepped, 1)
  assert.equal(jump.weather, stepped.weather)
  assert.deepEqual(jump.clock, stepped.clock)
})

test('weather state: 120-day simulation reaches all six states; snow only starts in winter', () => {
  let state = createTimeWeather({ seed: 1, minuteOfDay: 480 })
  const seen = new Set()
  let last = state.weather
  let transitions = 0
  let snowStartsOutsideWinter = 0
  const snowBySeason = { spring: 0, summer: 0, autumn: 0, winter: 0 }

  for (let i = 0; i < 120 * 24 * 6; i++) {
    state = advanceTimeWeather(state, 10) // 120 days in 10-minute steps
    if (state.weather !== last) {
      transitions += 1
      if (state.weather === 'snow') {
        const at = absMinutesToClock(state.weatherStartAbsMin)
        const season = seasonForDay(at.day)
        snowBySeason[season] += 1
        if (season !== 'winter') snowStartsOutsideWinter += 1
      }
      last = state.weather
    }
    seen.add(state.weather)
  }

  assert.deepEqual([...seen].sort(), [...WEATHER_STATES].sort())
  assert.ok(transitions > 100, 'expected many transitions, got ' + transitions)
  assert.equal(snowStartsOutsideWinter, 0)
  assert.ok(snowBySeason.winter > 0)
  assert.equal(state.clock.day, 120)
  assert.equal(state.clock.minuteOfDay, 480)
  assert.ok(state.wetness >= 0 && state.wetness <= 1)
  assert.ok(state.snow >= 0 && state.snow <= 1)
})

test('weather state: rain always ends in afterrain, which returns to clear/cloud', () => {
  const rainy = createTimeWeather({ seed: 7, weather: 'rain', minuteOfDay: 480 })
  const boundary = rainy.weatherEndAbsMin
  const after = advanceTimeWeather(rainy, boundary - 480 + 1)
  assert.equal(after.weather, 'afterrain')
  assert.equal(after.weatherStartAbsMin, boundary)
  assert.equal(after.forced, false)
  assert.ok(after.wetness >= 0.59, 'afterrain should be wet, got ' + after.wetness)

  const next = advanceTimeWeather(after, after.weatherEndAbsMin - boundary + 0.5)
  assert.ok(next.weather === 'clear' || next.weather === 'cloud', 'afterrain next = ' + next.weather)
  assert.notEqual(next.weather, 'afterrain')
})

// ---------------------------------------------------------------------------
// Scripted override priority
// ---------------------------------------------------------------------------

test('weather override: timed forceWeather wins over the schedule, then resumes', () => {
  const base = createTimeWeather({ seed: 11, minuteOfDay: 480 })
  const forced = forceWeather(base, 'rain', 60)
  assert.equal(forced.weather, 'rain')
  assert.equal(forced.forced, true)
  assert.equal(forced.weatherStartAbsMin, 480)
  assert.equal(forced.weatherEndAbsMin, 540)
  assert.equal(forced.rngState, base.rngState, 'forcing must not consume the PRNG')

  const view = getTimeWeatherView(forced)
  assert.equal(view.forced, true)
  assert.equal(view.weatherRemainingMinutes, 60)

  const at59 = advanceTimeWeather(forced, 59)
  assert.equal(at59.weather, 'rain')
  assert.equal(at59.forced, true)
  close(getTimeWeatherView(at59).weatherRemainingMinutes, 1, 1e-9)
  assert.equal(getTimeWeatherView(at59).weatherAgeMinutes, 59)

  const at61 = advanceTimeWeather(forced, 61)
  assert.equal(at61.forced, false)
  assert.equal(at61.weather, 'afterrain') // rain's only successor
  assert.equal(at61.weatherStartAbsMin, 540)
  assert.ok(at61.wetness > 0.6)
})

test('weather override: an indefinite force holds across days; clearForcedWeather resumes', () => {
  const base = createTimeWeather({ seed: 5, minuteOfDay: 480 })
  let state = forceWeather(base, 'fog')
  assert.equal(state.weatherEndAbsMin, null)
  assert.equal(getTimeWeatherView(state).weatherRemainingMinutes, null)
  assert.equal(getTimeWeatherView(state).forced, true)

  state = advanceTimeWeather(state, 3 * MINUTES_PER_DAY)
  assert.equal(state.weather, 'fog')
  assert.equal(state.forced, true)
  assert.equal(getTimeWeatherView(state).weatherAgeMinutes, 3 * MINUTES_PER_DAY)

  const cleared = clearForcedWeather(state)
  assert.equal(cleared.forced, false)
  const nowAbs = clockToAbsMinutes(cleared.clock)
  const hold = cleared.weatherEndAbsMin - nowAbs
  const [lo, hi] = WEATHER_PROFILES.fog.holdMinutes
  assert.ok(hold >= lo && hold <= hi, 'fresh fog hold ' + hold)
  assert.notEqual(cleared.rngState, state.rngState)

  assert.equal(advanceTimeWeather(cleared, hold - 0.001).weather, 'fog')
  const after = advanceTimeWeather(cleared, hold + 0.001)
  assert.notEqual(after.weather, 'fog')
  assert.equal(after.forced, false)
})

test('weather override: timed clearForcedWeather keeps the window; no-op when not forced', () => {
  const base = createTimeWeather({ seed: 12, minuteOfDay: 480 })
  assert.equal(clearForcedWeather(base), base)

  const timed = advanceTimeWeather(forceWeather(base, 'rain', 60), 10)
  const cleared = clearForcedWeather(timed)
  assert.equal(cleared.forced, false)
  assert.equal(cleared.weather, 'rain')
  assert.equal(cleared.weatherEndAbsMin, timed.weatherEndAbsMin) // remaining window preserved
  assert.equal(cleared.rngState, timed.rngState)

  assert.equal(advanceTimeWeather(cleared, 49).weather, 'rain') // 10 + 49 = 59 < 60
  const after = advanceTimeWeather(cleared, 50) // 10 + 50 = 60 -> boundary
  assert.equal(after.weather, 'afterrain')
  assert.equal(after.forced, false)
})

test('weather override: unknown forced ids degrade to clear; forceWeather resets the age and floors afterrain', () => {
  const base = createTimeWeather({ seed: 13, minuteOfDay: 480 })
  const invalid = forceWeather(base, 'meteor', 30)
  assert.equal(invalid.weather, 'clear')
  assert.equal(invalid.forced, true)
  assert.equal(invalid.weatherEndAbsMin, 510)

  const moved = advanceTimeWeather(base, 20)
  const forced = forceWeather(moved, 'afterrain')
  assert.equal(getTimeWeatherView(forced).weatherAgeMinutes, 0)
  assert.equal(forced.wetness, AFTERRAIN_WETNESS_FLOOR)
  assert.equal(forced.weatherStartAbsMin, 500)

  // forcing an explicit snow in summer is allowed but cannot accumulate (see snow tests)
  assert.equal(forceWeather(base, 'snow').weather, 'snow')
})

// ---------------------------------------------------------------------------
// Wetness
// ---------------------------------------------------------------------------

test('wetness: rain wets along the exponential curve and saturates below 1', () => {
  const rain = forceWeather(createTimeWeather({ seed: 3, minuteOfDay: 480 }), 'rain')
  const at20 = advanceTimeWeather(rain, 20)
  close(at20.wetness, 1 - Math.exp(-0.03 * 20), 1e-12)
  assert.ok(at20.wetness > 0.4 && at20.wetness < 0.5)
  assert.equal(at20.snow, 0)

  const at140 = advanceTimeWeather(rain, 140)
  assert.ok(at140.wetness > 0.95 && at140.wetness <= 1)
  assert.ok(at140.wetness > at20.wetness)
  assert.equal(at140.weather, 'rain')
})

test('wetness: dry weather dries wet ground back toward zero, never negative', () => {
  const wet = advanceTimeWeather(forceWeather(createTimeWeather({ seed: 3, minuteOfDay: 480 }), 'rain'), 120)
  assert.ok(wet.wetness > 0.9)
  const dry = forceWeather(wet, 'clear')
  const at60 = advanceTimeWeather(dry, 60)
  assert.ok(at60.wetness < dry.wetness)
  assert.ok(at60.wetness > 0.2)
  const at600 = advanceTimeWeather(dry, 600)
  assert.ok(at600.wetness < 0.01 && at600.wetness >= 0)
})

test('wetness: afterrain has a wet floor, dries; fixed-weather ticks agree across sizes', () => {
  const base = createTimeWeather({ seed: 3, minuteOfDay: 480 })

  const afterrain = forceWeather(base, 'afterrain')
  assert.equal(afterrain.wetness, AFTERRAIN_WETNESS_FLOOR)
  const at30 = advanceTimeWeather(afterrain, 30)
  assert.ok(at30.wetness < afterrain.wetness && at30.wetness > 0.4)

  // constant weather: the exponential ODE is exact under any tick chunking
  const rain = forceWeather(base, 'rain')
  const oneChunk = advanceTimeWeather(rain, 30)
  let chunked = rain
  for (let i = 0; i < 30; i++) chunked = advanceTimeWeather(chunked, 1)
  close(oneChunk.wetness, chunked.wetness, 1e-12)
  close(oneChunk.snow, chunked.snow, 1e-12)
  assert.equal(SURFACE_INTEGRATION_STEP_MINUTES, 5)

  // with a weather boundary in the middle the coarse/fine difference stays tiny
  const longer = advanceTimeWeather(rain, 90)
  let fine = rain
  for (let i = 0; i < 90; i++) fine = advanceTimeWeather(fine, 1)
  assert.equal(longer.weather, fine.weather)
  close(longer.wetness, fine.wetness, 1e-4)
})

// ---------------------------------------------------------------------------
// Snow accumulation / melt
// ---------------------------------------------------------------------------

test('snow: accumulates in freezing winter snow, then melts on warm spring ground', () => {
  const winter = createTimeWeather({ seed: 3, day: 105, hour: 14 })
  assert.equal(seasonForDay(winter.clock.day), 'winter')
  assert.ok(computeTemperatureC('winter', 14 * 60, 'snow') < 0)

  const snowy = forceWeather(winter, 'snow')
  const at30 = advanceTimeWeather(snowy, 30)
  assert.ok(at30.snow > 0.5 && at30.snow <= 1, 'snow after 30 min = ' + at30.snow)
  assert.equal(at30.wetness, 0)
  close(at30.snow, 1 - Math.exp(-0.03 * 30), 0.02)

  const at150 = advanceTimeWeather(snowy, 150)
  assert.ok(at150.snow > 0.9)
  assert.ok(at150.snow > at30.snow)

  // Spring afternoon + snow preset: melt instead of accumulate.
  const spring = forceWeather(createTimeWeather({ seed: 5, day: 15, hour: 14, snow: 1 }), 'clear')
  assert.equal(seasonForDay(spring.clock.day), 'spring')
  assert.ok(computeTemperatureC('spring', 14 * 60, 'clear') > 10)
  const melt30 = advanceTimeWeather(spring, 30)
  assert.ok(melt30.snow < 0.3 && melt30.snow < spring.snow, 'spring snow after 30 min = ' + melt30.snow)
  const melt60 = advanceTimeWeather(spring, 60)
  assert.ok(melt60.snow < 0.05, 'spring snow after 60 min = ' + melt60.snow)
})

test('snow: only accumulates in freezing air (summer / spring snow stays 0), bounds hold', () => {
  const summer = forceWeather(createTimeWeather({ seed: 5, day: 45, hour: 12 }), 'snow')
  assert.equal(seasonForDay(summer.clock.day), 'summer')
  assert.ok(computeTemperatureC('summer', 12 * 60, 'snow') > 10)
  assert.equal(advanceTimeWeather(summer, 30).snow, 0)

  const spring = forceWeather(createTimeWeather({ seed: 5, day: 15, hour: 12 }), 'snow')
  assert.equal(advanceTimeWeather(spring, 30).snow, 0)

  // A long warm clear spell melts a full snow cover away.
  const warm = forceWeather(createTimeWeather({ seed: 1, day: 15, hour: 8, snow: 1 }), 'clear')
  const melted = advanceTimeWeather(warm, 300)
  assert.ok(melted.snow < 0.01, 'snow after 5 warm hours = ' + melted.snow)
  assert.ok(melted.snow >= 0 && melted.snow <= 1)

  // and a long winter snow spell never exceeds 1
  const winterSnow = advanceTimeWeather(forceWeather(createTimeWeather({ seed: 1, day: 105, hour: 2 }), 'snow'), 2000)
  assert.ok(winterSnow.snow <= 1 && winterSnow.snow > 0)
})

// ---------------------------------------------------------------------------
// Ambient — light / sky / fog / wind / temperature
// ---------------------------------------------------------------------------

test('ambient: clear noon is bright, midnight is dark; sun intensity follows daylight', () => {
  const noon = getTimeWeatherView(createTimeWeather({ seed: 1, day: 15, hour: 12 })).ambient
  assert.equal(noon.phase, 'day')
  assert.equal(noon.daylight, 1)
  assert.ok(noon.light >= 0.99)
  assert.equal(noon.sunIntensity, 1)
  assert.ok(noon.ambientIntensity > 0.6)

  const night = getTimeWeatherView(createTimeWeather({ seed: 1, day: 15, hour: 2 })).ambient
  assert.equal(night.phase, 'night')
  assert.equal(night.daylight, 0)
  assert.ok(night.light <= 0.06)
  assert.equal(night.sunIntensity, 0)
  assert.ok(night.ambientIntensity < 0.2)
  assert.ok(night.ambientIntensity < noon.ambientIntensity)
  assert.ok(noon.light > night.light * 10)

  assertRgb(noon.ambientColor)
  assertRgb(noon.skyColor)
  assertRgb(noon.fogColor)
  assertRgb(noon.sunColor)
})

test('ambient: weather dims sun/light and thickens fog (clear > cloud > rain; fog thickest)', () => {
  const base = createTimeWeather({ seed: 1, day: 15, hour: 12 })
  const of = (weather) => getAmbientSample(forceWeather(base, weather))
  const clear = of('clear')
  const cloud = of('cloud')
  const rain = of('rain')
  const fog = of('fog')
  const snow = of('snow')

  assert.ok(clear.sunIntensity > cloud.sunIntensity)
  assert.ok(cloud.sunIntensity > rain.sunIntensity)
  assert.ok(clear.light > cloud.light && cloud.light > rain.light)
  assert.ok(fog.fogDensity > rain.fogDensity && rain.fogDensity > clear.fogDensity)
  assert.ok(fog.visibilityM < 300)
  assert.ok(clear.visibilityM > 5000)
  assert.ok(fog.visibilityM < clear.visibilityM)
  assert.ok(rain.wind > clear.wind)
  assert.ok(rain.cloudCover > clear.cloudCover)
  assert.ok(snow.cloudCover > 0.8)
  assert.ok(snow.sunIntensity < cloud.sunIntensity)
})

test('ambient: temperature has diurnal swing, seasonal means and weather offsets', () => {
  assert.ok(computeTemperatureC('summer', 14 * 60, 'clear') > computeTemperatureC('winter', 14 * 60, 'clear'))
  assert.ok(computeTemperatureC('spring', 14 * 60, 'clear') > computeTemperatureC('spring', 2 * 60, 'clear'))
  assert.ok(computeTemperatureC('spring', 14 * 60, 'clear') > computeTemperatureC('spring', 14 * 60, 'snow'))

  const clearRange = computeTemperatureC('spring', 14 * 60, 'clear') - computeTemperatureC('spring', 2 * 60, 'clear')
  const cloudRange = computeTemperatureC('spring', 14 * 60, 'cloud') - computeTemperatureC('spring', 2 * 60, 'cloud')
  assert.ok(clearRange > cloudRange && cloudRange > 0)

  const view = getTimeWeatherView(createTimeWeather({ seed: 1, day: 45, hour: 14 }))
  assert.equal(view.temperatureC, view.ambient.temperatureC)
  assert.equal(view.temperatureC, computeTemperatureC('summer', 14 * 60, view.weather))
})

test('ambient: dawn mist raises fog near the horizon; twilight is warmer than noon', () => {
  const dawnView = getTimeWeatherView(createTimeWeather({ seed: 1, day: 15, hour: 6 }))
  const noonView = getTimeWeatherView(createTimeWeather({ seed: 1, day: 15, hour: 14 }))
  assert.equal(dawnView.ambient.phase, 'dawn')
  assert.ok(dawnView.ambient.daylight > 0 && dawnView.ambient.daylight < 1)
  assert.ok(dawnView.ambient.fogDensity > noonView.ambient.fogDensity)
  assert.ok(dawnView.ambient.visibilityM < noonView.ambient.visibilityM)
  // dusk ambient is warmer (more red than blue) than clear noon
  const duskColor = dawnView.ambient.ambientColor
  assert.ok(duskColor[0] > duskColor[2], 'dawn ambient should be warm: ' + duskColor)
  const noonColor = noonView.ambient.ambientColor
  assert.ok(noonColor[2] > noonColor[0], 'noon ambient should be cool: ' + noonColor)
})

test('ambient: every season x weather x time sample is finite and within range', () => {
  const seasonDays = [0, 45, 60, 105]
  const times = [0, 300, 720, 840, 1080]
  for (let i = 0; i < SEASONS.length; i++) {
    for (const weather of WEATHER_STATES) {
      for (const minuteOfDay of times) {
        const state = forceWeather(createTimeWeather({ seed: 9, day: seasonDays[i], minuteOfDay }), weather)
        const view = getTimeWeatherView(state)
        const a = view.ambient

        assert.equal(view.season, SEASONS[i])
        assert.equal(view.weather, weather)
        assert.ok(Number.isFinite(view.temperatureC) && view.temperatureC > -40 && view.temperatureC < 50)
        assert.equal(view.temperatureC, a.temperatureC)
        assert.ok(Number.isFinite(view.wetness) && view.wetness >= 0 && view.wetness <= 1)
        assert.ok(Number.isFinite(view.snow) && view.snow >= 0 && view.snow <= 1)

        assert.ok(view.sun.elevationDeg >= -90 && view.sun.elevationDeg <= 90)
        assert.ok(view.sun.azimuthDeg >= 0 && view.sun.azimuthDeg < 360)
        assert.ok(view.sun.elevation01 >= 0 && view.sun.elevation01 <= 1)
        assert.ok(view.sun.daylight >= 0 && view.sun.daylight <= 1)
        assertUnit(view.sun.direction)
        assert.ok(Number.isFinite(view.sun.sunriseMinute) && Number.isFinite(view.sun.sunsetMinute))
        assert.ok(Number.isFinite(view.sun.daylightMinutes) && view.sun.daylightMinutes >= 0 && view.sun.daylightMinutes <= 1440)

        assert.ok(a.daylight >= 0 && a.daylight <= 1)
        assert.ok(a.light >= 0 && a.light <= 1)
        assert.ok(a.ambientIntensity >= 0 && a.ambientIntensity <= 1)
        assert.ok(a.sunIntensity >= 0 && a.sunIntensity <= 1)
        assert.ok(a.fogDensity >= 0 && a.fogDensity <= 1)
        assert.ok(a.wind >= 0 && a.wind <= 1)
        assert.ok(a.cloudCover >= 0 && a.cloudCover <= 1)
        assert.ok(Number.isFinite(a.visibilityM) && a.visibilityM > 0)
        assertRgb(a.ambientColor)
        assertRgb(a.skyColor)
        assertRgb(a.fogColor)
        assertRgb(a.sunColor)

        assert.ok(view.seasonProgress >= 0 && view.seasonProgress < 1)
        assert.ok(Number.isInteger(view.timeContext.minuteOfDay))
        assert.equal(view.timeContext.minuteOfDay, Math.floor(minuteOfDay))
        assert.equal(view.timeContext.season, view.season)
        assert.ok(view.weatherRemainingMinutes === null || view.weatherRemainingMinutes >= 0)
      }
    }
  }
})

// ---------------------------------------------------------------------------
// View / read model
// ---------------------------------------------------------------------------

test('view: coherent read model at a season boundary with integer timeContext', () => {
  const state = createTimeWeather({ seed: 8, day: 30, minuteOfDay: 825.75, weather: 'cloud' })
  const view = getTimeWeatherView(state)

  assert.equal(view.clockText, '13:45')
  assert.deepEqual(view.clock, { day: 30, minuteOfDay: 825.75 })
  assert.equal(view.season, 'summer')
  assert.equal(view.seasonLabel, '夏')
  assert.equal(view.dayOfSeason, 0)
  assert.equal(view.dayOfYear, 30)
  assert.equal(view.weather, 'cloud')
  assert.equal(view.weatherLabel, '阴')
  assert.deepEqual(view.timeContext, { minuteOfDay: 825, season: 'summer' })
  assert.ok(Number.isInteger(view.timeContext.minuteOfDay))
  assert.equal(view.absoluteMinute, 30 * 1440 + 825.75)
  assert.equal(view.temperatureC, view.ambient.temperatureC)
  assert.equal(view.wetness, state.wetness)
  assert.equal(view.snow, state.snow)
  assert.equal(view.sunAzimuthDeg, view.sun.azimuthDeg)
  assert.equal(view.sunElevationDeg, view.sun.elevationDeg)
  assert.ok(view.weatherRemainingMinutes > 0 && view.weatherRemainingMinutes <= 100)
  assert.equal(view.weatherAgeMinutes, 0)
  assert.ok(view.seasonProgress > 0 && view.seasonProgress < 0.04)
})

test('view: weather age/remaining track ticks; indefinite force reports null remaining', () => {
  const s0 = createTimeWeather({ seed: 8, minuteOfDay: 480 })
  const s1 = advanceTimeWeather(s0, 12)
  const v1 = getTimeWeatherView(s1)
  assert.equal(v1.weatherAgeMinutes, 12)
  assert.equal(v1.weatherRemainingMinutes, s0.weatherEndAbsMin - 492)
  assert.equal(v1.weather, s0.weather)

  const forced = forceWeather(s1, 'fog')
  const vf = getTimeWeatherView(forced)
  assert.equal(vf.weatherRemainingMinutes, null)
  assert.equal(vf.forced, true)
  assert.equal(vf.weatherAgeMinutes, 0)
  assert.equal(vf.weather, 'fog')

  const timed = forceWeather(s1, 'rain', 25)
  const vt = getTimeWeatherView(timed)
  assert.equal(vt.forced, true)
  assert.equal(vt.weatherRemainingMinutes, 25)
})

test('view: midnight / season rollover updates season, day index, clock text and timeContext', () => {
  const before = createTimeWeather({ seed: 1, day: 29, minuteOfDay: 23 * 60 + 58 })
  const after = advanceTimeWeather(before, 4)
  const view = getTimeWeatherView(after)
  assert.equal(view.clock.day, 30)
  assert.equal(view.clock.minuteOfDay, 2)
  assert.equal(view.clockText, '00:02')
  assert.equal(view.season, 'summer')
  assert.equal(view.dayOfSeason, 0)
  assert.equal(view.dayOfYear, 30)
  assert.deepEqual(view.timeContext, { minuteOfDay: 2, season: 'summer' })
  assert.equal(view.absoluteMinute, 30 * 1440 + 2)
})

// ---------------------------------------------------------------------------
// Save / restore
// ---------------------------------------------------------------------------

test('save: valid state round-trips exactly through JSON and continues identically', () => {
  let state = createTimeWeather({ seed: 123, weather: 'cloud', hour: 22 })
  for (let i = 0; i < 20; i++) state = advanceTimeWeather(state, 37)
  state = forceWeather(state, 'rain', 45)
  state = advanceTimeWeather(state, 10)

  const json = JSON.stringify(serializeTimeWeatherState(state))
  const restored = deserializeTimeWeatherState(JSON.parse(json))
  assert.deepEqual(restored, state)

  let a = state
  let b = restored
  for (let i = 0; i < 80; i++) {
    a = advanceTimeWeather(a, 11)
    b = advanceTimeWeather(b, 11)
  }
  assert.deepEqual(a, b)
  assert.ok(a.clock.day > state.clock.day)
})

test('save: non-forced auto state round-trips and continues identically', () => {
  let state = createTimeWeather({ seed: 5, minuteOfDay: 480 })
  for (let i = 0; i < 40; i++) state = advanceTimeWeather(state, 13)
  const restored = deserializeTimeWeatherState(JSON.parse(JSON.stringify(serializeTimeWeatherState(state))))
  assert.deepEqual(restored, state)
  let a = state
  let b = restored
  for (let i = 0; i < 100; i++) {
    a = advanceTimeWeather(a, 9)
    b = advanceTimeWeather(b, 9)
  }
  assert.deepEqual(a, b)
})

test('save: invalid payloads never throw and degrade to a sane clear state', () => {
  for (const raw of [null, undefined, 42, 'x', [], { version: 2, weather: 'snow' }]) {
    const state = deserializeTimeWeatherState(raw)
    assert.equal(state.weather, 'clear')
    assert.equal(state.version, 1)
    assert.equal(state.clock.day, 0)
    assert.ok(state.wetness >= 0 && state.wetness <= 1)
    assert.ok(state.weatherEndAbsMin === null || state.weatherEndAbsMin > clockToAbsMinutes(state.clock))
  }

  const corrupt = deserializeTimeWeatherState({
    version: 1,
    weather: 'storm',
    clock: { day: 'x', minuteOfDay: null },
    wetness: 9,
    snow: -3,
    forced: true,
    weatherEndAbsMin: 2,
    weatherStartAbsMin: 1e9,
    rngState: 'x',
  })
  assert.equal(corrupt.weather, 'clear')
  assert.equal(corrupt.wetness, 1)
  assert.equal(corrupt.snow, 0)
  assert.equal(corrupt.clock.day, 0)
  assert.equal(corrupt.clock.minuteOfDay, 480)
  assert.equal(corrupt.forced, false)
  assert.equal(corrupt.weatherStartAbsMin, 480)
  assert.ok(corrupt.weatherEndAbsMin !== null && corrupt.weatherEndAbsMin > 480)
  assert.ok(Number.isFinite(corrupt.rngState))

  // a repaired state still advances normally
  const after = advanceTimeWeather(corrupt, 1000)
  assert.equal(after.clock.day, 1)
  assert.equal(after.clock.minuteOfDay, 40)
})

test('save: legacy saves, unknown weather and expired timers salvage deterministically', () => {
  const original = serializeTimeWeatherState(createTimeWeather({ seed: 7, day: 3, minuteOfDay: 600 }))
  const legacy = { ...original }
  delete legacy.version
  assert.deepEqual(deserializeTimeWeatherState(legacy), original) // missing version accepted as v1

  const unknown = deserializeTimeWeatherState({
    version: 1,
    weather: 'hail',
    clock: { day: 0, minuteOfDay: 480 },
    weatherStartAbsMin: 480,
    weatherEndAbsMin: 600,
    forced: false,
    rngState: 5,
    seed: 1,
  })
  assert.equal(unknown.weather, 'clear')
  assert.equal(unknown.weatherEndAbsMin, 600) // valid pending window kept
  assert.equal(unknown.forced, false)

  const expired = deserializeTimeWeatherState({
    version: 1,
    weather: 'clear',
    clock: { day: 0, minuteOfDay: 480 },
    weatherStartAbsMin: 480,
    weatherEndAbsMin: 500,
    forced: false,
    rngState: 5,
    seed: 1,
  })
  assert.ok(expired.weatherEndAbsMin !== null && expired.weatherEndAbsMin > 480)
  assert.ok(expired.weatherEndAbsMin <= 480 + WEATHER_PROFILES.clear.holdMinutes[1])
  assert.equal(expired.forced, false)
  assert.ok(expired.weatherStartAbsMin <= 480)

  // invalid timer on an indefinite non-forced state is also rescheduled
  const noTimer = deserializeTimeWeatherState({
    version: 1,
    weather: 'clear',
    clock: { day: 0, minuteOfDay: 480 },
    forced: false,
  })
  assert.ok(noTimer.weatherEndAbsMin !== null && noTimer.weatherEndAbsMin > 480)

  // deterministic: same raw input -> same repaired state
  assert.deepEqual(deserializeTimeWeatherState({ version: 1, weather: 'storm' }), deserializeTimeWeatherState({ version: 1, weather: 'storm' }))
})

test('save: forced states (timed and indefinite) round-trip and keep priority', () => {
  const base = createTimeWeather({ seed: 9, minuteOfDay: 480 })
  const timed = forceWeather(base, 'rain', 45)
  const timedBack = deserializeTimeWeatherState(JSON.parse(JSON.stringify(serializeTimeWeatherState(timed))))
  assert.deepEqual(timedBack, timed)
  assert.equal(timedBack.forced, true)
  assert.equal(timedBack.weatherEndAbsMin, 525)

  const indefinite = forceWeather(base, 'fog')
  const indefiniteBack = deserializeTimeWeatherState(JSON.parse(JSON.stringify(serializeTimeWeatherState(indefinite))))
  assert.deepEqual(indefiniteBack, indefinite)
  assert.equal(indefiniteBack.forced, true)
  assert.equal(indefiniteBack.weatherEndAbsMin, null)

  let a = timedBack
  let b = timed
  for (let i = 0; i < 8; i++) {
    a = advanceTimeWeather(a, 10)
    b = advanceTimeWeather(b, 10)
  }
  assert.deepEqual(a, b)
})

// ---------------------------------------------------------------------------
// Purity, time scale, gameplay contract
// ---------------------------------------------------------------------------

test('purity: read helpers and advance/force never mutate their input state', () => {
  const state = createTimeWeather({ seed: 21 })
  const before = JSON.stringify(state)

  advanceTimeWeather(state, 500)
  forceWeather(state, 'rain', 30)
  clearForcedWeather(state)
  getTimeWeatherView(state)
  getAmbientSample(state)
  getSunSample(state)
  computeSunAngles(state.clock)
  serializeTimeWeatherState(state)

  assert.equal(JSON.stringify(state), before)

  // serialize returns a detached copy; mutating it does not touch the source
  const copy = serializeTimeWeatherState(state)
  copy.clock.minuteOfDay = 0
  assert.equal(state.clock.minuteOfDay, 480)

  assert.equal(advanceTimeWeather(state, 0), state)
  assert.equal(advanceTimeWeather(state, -5), state)
  assert.equal(tickTimeWeather(state, 0), state)
  assert.equal(tickTimeWeather(state, -1), state)
  assert.equal(clearForcedWeather(state), state)
  assert.throws(() => advanceTimeWeather(state, NaN), RangeError)
  assert.throws(() => tickTimeWeather(state, Infinity), RangeError)
})

test('time scale: tickTimeWeather uses gameMinutesPerSecond', () => {
  const normal = createTimeWeather({ seed: 1, minuteOfDay: 480 })
  assert.equal(tickTimeWeather(normal, 60).clock.minuteOfDay, 540) // default: 1 game min / real sec

  const slow = createTimeWeather({ seed: 1, minuteOfDay: 480, gameMinutesPerSecond: 1 / 60 })
  assert.equal(slow.gameMinutesPerSecond, 1 / 60)
  assert.equal(tickTimeWeather(slow, 60).clock.minuteOfDay, 481)
  assert.equal(tickTimeWeather(slow, 60 * 24).clock.minuteOfDay, 504)

  const fast = createTimeWeather({ seed: 1, minuteOfDay: 0, gameMinutesPerSecond: 60 })
  const after = tickTimeWeather(fast, 60)
  assert.deepEqual(after.clock, { day: 2, minuteOfDay: 720 }) // 60 min/sec * 60 sec = 3600 min

  // invalid scale is sanitised to the default
  assert.equal(createTimeWeather({ gameMinutesPerSecond: -1 }).gameMinutesPerSecond, DEFAULT_GAME_MINUTES_PER_SECOND)
})

test('gameplay contract: view.timeContext + view.weather drive gameplay conditions', () => {
  assert.deepEqual([...GAMEPLAY_SEASONS], [...SEASONS])

  const state = createTimeWeather({ seed: 4, day: 15, minuteOfDay: 13 * 60 + 45 })
  const view = getTimeWeatherView(state)
  const ctx = { state: {}, time: view.timeContext, weather: view.weather }

  assert.equal(evaluateCondition({ type: 'time', from: '12:00', to: '18:00' }, ctx), true)
  assert.equal(evaluateCondition({ type: 'time', from: '22:00', to: '04:00' }, ctx), false)
  assert.equal(evaluateCondition({ type: 'time', seasons: ['spring'] }, ctx), true)
  assert.equal(evaluateCondition({ type: 'time', seasons: ['summer'] }, ctx), false)
  assert.equal(evaluateCondition({ type: 'weather', anyOf: [view.weather] }, ctx), true)
  assert.equal(evaluateCondition({ type: 'weather', anyOf: ['snow'] }, ctx), false)

  // across midnight the same view data flips the overnight window correctly
  const late = getTimeWeatherView(createTimeWeather({ seed: 4, day: 15, minuteOfDay: 23 * 60 + 30 }))
  const lateCtx = { state: {}, time: late.timeContext, weather: late.weather }
  assert.equal(evaluateCondition({ type: 'time', from: '22:00', to: '04:00' }, lateCtx), true)
  assert.equal(evaluateCondition({ type: 'time', from: '12:00', to: '18:00' }, lateCtx), false)
})
