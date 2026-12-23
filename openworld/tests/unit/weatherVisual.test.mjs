/**
 * C weather visual unit tests (task-67) — node:test, no browser.
 *
 * Run:
 *   node --experimental-strip-types --test tests/unit/weatherVisual.test.mjs
 *
 * Covers the pure timeWeather -> scene mapping (baseline-preserving at the
 * default spring 08:00 clear view, sun elevation curve/azimuth, weather dimming,
 * fog density from visibility, wetness/snow passthrough) and the stateful
 * WeatherVisual binding on a real Babylon NullEngine Scene (lights, clearColor,
 * fog, material wetness + restore, fallback lights, dispose).
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js'
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js'
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js'

import { createTimeWeather, getTimeWeatherView } from '../../src/world/timeWeather.ts'
import {
  WEATHER_VISUAL_REFERENCE,
  VISUAL_SUN_ELEVATION_MIN_DEG,
  VISUAL_SUN_ELEVATION_MAX_DEG,
  SCENE_FOG_MIN_DENSITY,
  SCENE_FOG_MAX_DENSITY,
  WETNESS_ALBEDO_DARKEN,
  WETNESS_ROUGHNESS_REDUCTION,
  MOON_INTENSITY_RATIO,
  MOON_COLOR,
  NIGHT_HEMI_FLOOR_RATIO,
  moonAmountForView,
  moonVisibilityFromElevation,
  createWeatherVisual,
  mapFogAmount,
  mapSceneFogDensity,
  mapTimeWeatherToVisual,
  sunLightDirection,
  visualSunElevationDeg,
} from '../../src/game/weatherVisual.ts'

// ---------------------------------------------------------------------------
// Fixtures / helpers
// ---------------------------------------------------------------------------

/** The lighting the route loader currently installs for the street zone. */
function streetBaseline(over = {}) {
  return {
    sunLight: 'street-sun',
    hemiLight: 'street-sky-fill',
    sunIntensity: 2.6,
    sunColor: [1, 0.87, 0.68],
    sunDirection: [-0.453, -0.8053, 0.3825],
    hemiIntensity: 0.85,
    hemiDiffuse: [0.76, 0.85, 1],
    hemiGroundColor: [0.23, 0.2, 0.16],
    clearColor: [0.43, 0.58, 0.71, 1],
    sceneAmbientColor: [0.25, 0.28, 0.3],
    fogMode: 0,
    fogDensity: 0.1,
    fogColor: [0.2, 0.2, 0.3],
    fogStart: 0,
    fogEnd: 1000,
    fogEnabled: true,
    ...over,
  }
}

/** View at the app's default start: day 0, 08:00, clear, spring. */
function viewAt(over = {}) {
  return getTimeWeatherView(createTimeWeather({ day: 0, hour: 8, weather: 'clear', ...over }))
}

function mapAt(over = {}, baseline = streetBaseline()) {
  return mapTimeWeatherToVisual(viewAt(over), baseline)
}

function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

function close(actual, expected, epsilon, message) {
  assert.ok(Math.abs(actual - expected) <= epsilon, (message || '') + ' expected ' + expected + ' ± ' + epsilon + ', got ' + actual)
}

function closeArr(actual, expected, epsilon, message) {
  assert.equal(actual.length, expected.length, message)
  for (let i = 0; i < expected.length; i++) close(actual[i], expected[i], epsilon, (message || '') + '[' + i + ']')
}

function makeStreetScene() {
  const engine = new NullEngine()
  const scene = new Scene(engine)
  scene.clearColor = new Color4(0.43, 0.58, 0.71, 1)
  scene.ambientColor = new Color3(0.25, 0.28, 0.3)
  const hemi = new HemisphericLight('street-sky-fill', new Vector3(0.2, 1, -0.15), scene)
  hemi.intensity = 0.85
  hemi.diffuse = new Color3(0.76, 0.85, 1)
  hemi.groundColor = new Color3(0.23, 0.2, 0.16)
  const sun = new DirectionalLight('street-sun', new Vector3(-0.45, -0.8, 0.38), scene)
  sun.position = new Vector3(-30, 80, -40)
  sun.intensity = 2.6
  sun.diffuse = new Color3(1, 0.87, 0.68)
  return { engine, scene, hemi, sun }
}

function addWetMaterials(scene) {
  const pbr = new PBRMaterial('m11_paving', scene)
  pbr.albedoColor = new Color3(1, 1, 1)
  pbr.roughness = 0.96
  const std = new StandardMaterial('default-material', scene)
  std.diffuseColor = new Color3(0.5, 0.5, 0.5)
  return { pbr, std }
}

// ---------------------------------------------------------------------------
// 1. Pure mapping — baseline preservation
// ---------------------------------------------------------------------------

test('reference view (spring 08:00 clear) reproduces the captured baseline lighting exactly', () => {
  const base = streetBaseline()
  const t = mapAt({}, base)
  close(t.sunIntensity, base.sunIntensity, 1e-12, 'sun intensity')
  close(t.hemiIntensity, base.hemiIntensity, 1e-12, 'hemi intensity')
  assert.deepEqual(t.sunColor, base.sunColor)
  assert.deepEqual(t.hemiDiffuse, base.hemiDiffuse)
  assert.deepEqual(t.hemiGroundColor, base.hemiGroundColor)
  assert.deepEqual(t.sceneAmbientColor, base.sceneAmbientColor)
  assert.deepEqual(t.clearColor, base.clearColor)
  assert.equal(t.weather, 'clear')
  assert.equal(t.phase, 'day')
  assert.equal(t.clockText, '08:00')
  assert.ok(t.sunIntensity > 2, 'reference sun is on')
  assert.ok(t.hemiIntensity > 0.8, 'reference sky fill is on')
})

test('reference light direction is within 8 degrees of the legacy fixed sun direction', () => {
  const t = mapAt()
  const base = streetBaseline()
  assert.ok(Math.abs(Math.hypot(...t.sunDirection) - 1) < 1e-9, 'unit direction')
  const cos = dot3(t.sunDirection, base.sunDirection)
  assert.ok(cos > 0.99, 'cos ' + cos.toFixed(5) + ' (angle ' + (Math.acos(cos) * 180 / Math.PI).toFixed(1) + ' deg)')
  assert.ok(t.sunDirection[1] < -0.7, 'light still points down onto the ground')
})

test('reference view keeps a negligible EXP2 fog density (baseline scene had fogMode NONE)', () => {
  const t = mapAt()
  assert.equal(t.fogMode, Scene.FOGMODE_EXP2)
  assert.ok(t.fogDensity > 0 && t.fogDensity < 0.001, 'fog ' + t.fogDensity)
  assert.ok(t.fogAmount < 0.05, 'fog amount ' + t.fogAmount)
  assert.equal(t.visibilityM, viewAt().ambient.visibilityM)
})

// ---------------------------------------------------------------------------
// 2. Pure mapping — sun arc
// ---------------------------------------------------------------------------

test('visualSunElevationDeg: monotonic art curve, 0->16, reference->~49.8, zenith-><=78', () => {
  assert.equal(visualSunElevationDeg(0), VISUAL_SUN_ELEVATION_MIN_DEG)
  close(visualSunElevationDeg(12.6), 49.8, 0.2)
  assert.ok(visualSunElevationDeg(90) <= VISUAL_SUN_ELEVATION_MAX_DEG && visualSunElevationDeg(90) > 77)
  let prev = -1
  for (const e of [-30, 0, 1.8, 5, 12.6, 20, 37.2, 60, 90, 120]) {
    const v = visualSunElevationDeg(e)
    assert.ok(v >= prev, 'monotonic at ' + e)
    assert.ok(v >= VISUAL_SUN_ELEVATION_MIN_DEG && v <= VISUAL_SUN_ELEVATION_MAX_DEG)
    prev = v
  }
  assert.equal(visualSunElevationDeg(-20), visualSunElevationDeg(0), 'night clamps to the horizon floor')
  assert.equal(visualSunElevationDeg(Number.NaN), VISUAL_SUN_ELEVATION_MIN_DEG)
})

test('sunLightDirection follows the ENU convention: zenith -> [0,-1,0], east sun -> light travels -x, south sun -> +z', () => {
  closeArr(sunLightDirection(90, 0), [0, -1, 0], 1e-12)
  closeArr(sunLightDirection(0, 90), [-1, 0, 0], 1e-12)
  closeArr(sunLightDirection(0, 180), [0, 0, 1], 1e-12)
  closeArr(sunLightDirection(0, 270), [1, 0, 0], 1e-12)
  for (const [el, az] of [[10, 30], [37.2, 180], [71.9, 121.7], [-5, 250]]) {
    close(Math.hypot(...sunLightDirection(el, az)), 1, 1e-12)
  }
})

test('noon: azimuth ~180/S, high art elevation, sun white, sky blue -> bright clear day', () => {
  const t = mapAt({ hour: 12 })
  assert.ok(t.solarElevationDeg > 35 && t.solarElevationDeg < 40, 'raw elevation ' + t.solarElevationDeg)
  assert.ok(t.lightElevationDeg > 70, 'art elevation ' + t.lightElevationDeg)
  close(t.solarAzimuthDeg, 180, 1)
  assert.ok(t.sunDirection[1] < -0.9)
  close(t.sunIntensity, 2.6, 1e-9)
  assert.deepEqual(t.sunColor, [1, 1, 1])
  assert.ok(t.clearColor[2] > t.clearColor[0], 'sky is blue (B > R)')
  assert.equal(t.phase, 'day')
})

test('night (23:00): moonlight lifts the scene — moon directional light, hemi floor, readable sky', () => {
  const base = streetBaseline()
  const view = viewAt({ hour: 23 })
  const t = mapTimeWeatherToVisual(view, base)

  assert.equal(t.phase, 'night')
  assert.equal(t.daylight, 0)
  assert.equal(t.lightSource, 'moon')
  assert.equal(t.solarIntensity, 0)
  assert.ok(t.sunIntensity > 1 && t.sunIntensity < base.sunIntensity, 'moon intensity ' + t.sunIntensity)
  close(t.moonIntensity, t.sunIntensity, 1e-12)
  close(t.moonIntensity, base.sunIntensity * MOON_INTENSITY_RATIO, 1e-12)
  assert.equal(t.moonAmount, 1)
  assert.equal(t.moonlightEnabled, true)
  assert.deepEqual(t.sunColor, [...MOON_COLOR])
  assert.ok(t.sunDirection[1] < -0.7, 'moon light points down onto the ground')
  close(t.lightElevationDeg, t.moonElevationDeg, 1e-12)
  close(t.moonElevationDeg, view.moon.elevationDeg, 1e-12)
  assert.ok(t.moonElevationDeg > 20)

  // Night ambient floor: hemi >= 50% baseline, cool blue fill, sky readable instead of near-black.
  close(t.hemiIntensity, base.hemiIntensity * NIGHT_HEMI_FLOOR_RATIO, 1e-12)
  assert.ok(t.hemiIntensity > base.hemiIntensity * 0.4)
  assert.ok(t.clearColor[2] > 0.2 && t.clearColor[0] < 0.12, 'readable night sky ' + t.clearColor.join(','))
  assert.ok(t.hemiDiffuse[2] > t.hemiDiffuse[0], 'cool moonlit fill')
  // Still clearly darker than noon.
  const noon = mapAt({ hour: 12 })
  assert.ok(t.sunIntensity < noon.sunIntensity && t.hemiIntensity < noon.hemiIntensity && t.clearColor[2] < noon.clearColor[2])
})

test('night: moonlightEnabled:false restores the pre-fix dark night mapping', () => {
  const base = streetBaseline()
  const view = viewAt({ hour: 23 })
  const off = mapTimeWeatherToVisual(view, base, { moonlightEnabled: false })
  assert.equal(off.lightSource, 'none')
  assert.equal(off.sunIntensity, 0)
  assert.equal(off.moonAmount, 0)
  assert.equal(off.moonIntensity, 0)
  assert.equal(off.moonlightEnabled, false)
  assert.ok(off.hemiIntensity < 0.25, 'old dark hemi ' + off.hemiIntensity)
  assert.ok(off.clearColor[0] < 0.05 && off.clearColor[2] < 0.15, 'old dark sky ' + off.clearColor.join(','))

  const on = mapTimeWeatherToVisual(view, base)
  assert.ok(on.sunIntensity > off.sunIntensity && on.hemiIntensity > off.hemiIntensity * 1.5 && on.clearColor[2] > off.clearColor[2] * 1.5)
})

test('night: moonlight is weather-filtered but never leaves the scene pitch black', () => {
  const base = streetBaseline()
  const amounts = {}
  for (const weather of ['clear', 'cloud', 'fog', 'rain', 'afterrain', 'snow']) {
    const t = mapAt({ hour: 23, weather }, base)
    amounts[weather] = t.moonAmount
    assert.equal(t.lightSource, 'moon', weather)
    assert.ok(t.sunIntensity > 0.3, weather + ' moon intensity ' + t.sunIntensity)
    assert.ok(t.hemiIntensity > 0.25, weather + ' hemi ' + t.hemiIntensity)
    close(t.moonIntensity, base.sunIntensity * MOON_INTENSITY_RATIO * t.moonAmount, 1e-12)
  }
  assert.equal(amounts.clear, 1)
  assert.ok(amounts.afterrain > amounts.cloud && amounts.cloud > amounts.snow && amounts.snow > amounts.rain && amounts.rain > amounts.fog)
  assert.ok(mapAt({ hour: 23, weather: 'fog' }, base).sunIntensity < mapAt({ hour: 23 }, base).sunIntensity)
})

test('moon helpers: elevation visibility curve; moonAmount is 0 at noon and 1 in deep clear night', () => {
  assert.equal(moonVisibilityFromElevation(-5), 0)
  assert.equal(moonVisibilityFromElevation(0), 0)
  assert.equal(moonVisibilityFromElevation(12), 1)
  assert.equal(moonVisibilityFromElevation(45), 1)
  assert.ok(moonVisibilityFromElevation(6) > 0.3 && moonVisibilityFromElevation(6) < 0.7)
  assert.equal(moonAmountForView(viewAt({ hour: 12 })), 0)
  close(moonAmountForView(viewAt({ hour: 23 })), 1, 1e-12)
  assert.ok(moonAmountForView(viewAt({ hour: 23, weather: 'fog' })) < 0.5)
})

test('day -> night handover: sun drives the day, the moon takes over once the sun is down', () => {
  const dusk = mapAt({ hour: 17 })
  const evening = mapAt({ hour: 19 })
  assert.equal(dusk.lightSource, 'sun')
  assert.equal(evening.lightSource, 'moon')
  assert.ok(dusk.sunIntensity > evening.sunIntensity)
  assert.ok(dusk.sunColor[0] > dusk.sunColor[2], 'dusk sun is warm')
  assert.ok(evening.sunColor[2] > evening.sunColor[0], 'moonlight is cool')
  assert.ok(evening.moonAmount > 0 && evening.moonAmount <= 1)
  assert.ok(evening.solarElevationDeg < 0, 'solar geometry still reports below-horizon at night')
  close(evening.solarAzimuthDeg, viewAt({ hour: 19 }).sun.azimuthDeg, 1e-9)
})

test('dusk: warm sun colour, western sun, lower intensity than noon, horizon glow sky', () => {
  const t = mapAt({ hour: 17 })
  assert.ok(t.sunColor[0] > t.sunColor[1] && t.sunColor[1] > t.sunColor[2], 'warm ' + t.sunColor.join(','))
  assert.ok(t.sunDirection[0] > 0, 'sun in the west -> light travels east (+x)')
  assert.ok(t.sunIntensity > 1 && t.sunIntensity < 2.6, 'dusk sun ' + t.sunIntensity)
  assert.ok(t.lightElevationDeg > 20 && t.lightElevationDeg < 30, 'dusk elevation ' + t.lightElevationDeg)
  assert.ok(t.clearColor[0] > t.clearColor[2], 'dusk sky is warm (R > B)')
})

test('timeWeather azimuth is used verbatim and morning/evening directions are opposite sides of the sky', () => {
  const morning = mapAt({ hour: 8 })
  const evening = mapAt({ hour: 16 })
  close(morning.solarAzimuthDeg, viewAt({ hour: 8 }).sun.azimuthDeg, 1e-9)
  assert.ok(morning.sunDirection[0] < 0, 'morning sun east -> light travels west (-x)')
  assert.ok(evening.sunDirection[0] > 0, 'afternoon sun west -> light travels east (+x)')
  assert.ok(dot3(morning.sunDirection, evening.sunDirection) < 0.9)
})

// ---------------------------------------------------------------------------
// 3. Pure mapping — weather states
// ---------------------------------------------------------------------------

test('weather dims the sun/hemi by the timeWeather ambient ratios (fog/rain/snow/cloud/afterrain)', () => {
  const base = streetBaseline()
  for (const weather of ['clear', 'cloud', 'fog', 'rain', 'afterrain', 'snow']) {
    const view = viewAt({ hour: 12, weather })
    const t = mapTimeWeatherToVisual(view, base)
    close(t.sunIntensity, base.sunIntensity * view.ambient.sunIntensity / WEATHER_VISUAL_REFERENCE.sunIntensity, 1e-9, weather + ' sun')
    close(t.hemiIntensity, base.hemiIntensity * view.ambient.ambientIntensity / WEATHER_VISUAL_REFERENCE.ambientIntensity, 1e-9, weather + ' hemi')
    assert.equal(t.weather, weather)
    assert.ok(t.sunIntensity >= 0 && t.sunIntensity <= base.sunIntensity)
    assert.ok(t.hemiIntensity > 0 && t.hemiIntensity <= base.hemiIntensity)
  }
  assert.ok(mapAt({ hour: 12, weather: 'fog' }).sunIntensity < mapAt({ hour: 12, weather: 'afterrain' }).sunIntensity)
  assert.ok(mapAt({ hour: 12, weather: 'rain' }).sunIntensity < mapAt({ hour: 12, weather: 'cloud' }).sunIntensity)
})

test('fog: full fog amount, EXP2 density from visibilityM (195 m), fog colour from ambient, dim sun', () => {
  const view = viewAt({ hour: 12, weather: 'fog' })
  const t = mapTimeWeatherToVisual(view, streetBaseline())
  assert.equal(t.fogAmount, 1)
  assert.equal(t.visibilityM, 195)
  close(t.fogDensity, 1.732 / 195, 1e-9)
  assert.ok(t.fogDensity > 0.008 && t.fogDensity < 0.01)
  closeArr(t.fogColor, view.ambient.fogColor, 1e-12, 'fog colour')
  assert.ok(t.sunIntensity < 1, 'fog sun ' + t.sunIntensity)
  assert.ok(t.hemiIntensity < 0.6, 'fog hemi ' + t.hemiIntensity)
  assert.ok(t.clearColor[2] < mapAt({ hour: 12 }).clearColor[2], 'fog sky less blue than clear noon')
})

test('rain/snow/afterrain: fog density + sky dimming grow with the ambient sample; afterrain guarantees wetness 0.6', () => {
  const clear = mapAt({ hour: 12, weather: 'clear' })
  const rain = mapAt({ hour: 12, weather: 'rain' })
  const snow = mapAt({ hour: 12, weather: 'snow' })
  const after = mapAt({ hour: 12, weather: 'afterrain' })
  assert.ok(rain.fogDensity > clear.fogDensity)
  assert.ok(snow.fogDensity > rain.fogDensity)
  assert.ok(after.wetness >= 0.6 && after.wetnessStrength >= 0.6, 'afterrain wetness ' + after.wetness)
  assert.ok(rain.wetness === 0 && clear.wetness === 0)
  assert.ok(snow.snow === 0)
  for (const t of [clear, rain, snow, after]) {
    assert.ok(t.fogMode === Scene.FOGMODE_EXP2)
    assert.ok(t.fogDensity >= SCENE_FOG_MIN_DENSITY && t.fogDensity <= SCENE_FOG_MAX_DENSITY)
    assert.ok(t.fogAmount >= 0 && t.fogAmount <= 1)
  }
  assert.ok(rain.sunIntensity < clear.sunIntensity && snow.sunIntensity < clear.sunIntensity)
  assert.ok(after.sunIntensity > rain.sunIntensity)
})

test('fog math helpers: amount boundaries, density bounded and monotonic with visibility', () => {
  assert.equal(mapFogAmount(0.02), 0)
  assert.equal(mapFogAmount(0.85), 1)
  assert.equal(mapFogAmount(-5), 0)
  assert.equal(mapFogAmount(5), 1)
  assert.ok(mapFogAmount(0.28) > 0.3 && mapFogAmount(0.28) < 0.33)
  close(mapSceneFogDensity(195), 1.732 / 195, 1e-12)
  close(mapSceneFogDensity(5634), 1.732 / 5634, 1e-12)
  assert.equal(mapSceneFogDensity(30), SCENE_FOG_MAX_DENSITY)
  assert.equal(mapSceneFogDensity(1e9), SCENE_FOG_MIN_DENSITY)
  let prev = Number.POSITIVE_INFINITY
  for (const visibility of [100, 195, 500, 1500, 3000, 6000]) {
    const d = mapSceneFogDensity(visibility)
    assert.ok(d <= prev, 'fog density decreases as visibility grows')
    prev = d
  }
})

test('snow accumulation passthrough and wetness/snow clamps', () => {
  const winterView = getTimeWeatherView(createTimeWeather({ day: 75, hour: 12, weather: 'snow', snow: 0.8 }))
  const t = mapTimeWeatherToVisual(winterView, streetBaseline())
  assert.equal(t.snow, 0.8)
  assert.equal(t.weather, 'snow')
  assert.equal(t.solarAzimuthDeg, winterView.sun.azimuthDeg)
  const wet = mapTimeWeatherToVisual({ ...viewAt(), wetness: 5, snow: -2 }, streetBaseline())
  assert.equal(wet.wetness, 1)
  assert.equal(wet.wetnessStrength, 1)
  assert.equal(wet.snow, 0)
})

test('baseline is a pure multiplier: stairs baseline (2.5 sun) scales, custom colours pass through', () => {
  const stairs = streetBaseline({ sunIntensity: 2.5, sunColor: [1, 0.88, 0.7], clearColor: [0.46, 0.6, 0.72, 1] })
  const ref = mapAt({}, stairs)
  close(ref.sunIntensity, 2.5, 1e-12)
  assert.deepEqual(ref.sunColor, [1, 0.88, 0.7])
  assert.deepEqual(ref.clearColor, [0.46, 0.6, 0.72, 1])
  const noonRain = mapAt({ hour: 12, weather: 'rain' }, stairs)
  close(noonRain.sunIntensity, 2.5 * viewAt({ hour: 12, weather: 'rain' }).ambient.sunIntensity, 1e-9)
  assert.ok(noonRain.clearColor[0] < 0.46)
})

test('mapping is pure: does not mutate the view or the baseline', () => {
  const view = viewAt({ hour: 12, weather: 'afterrain' })
  const base = streetBaseline()
  const beforeView = JSON.stringify(view)
  const beforeBase = JSON.stringify(base)
  const t = mapTimeWeatherToVisual(view, base)
  assert.equal(JSON.stringify(view), beforeView)
  assert.equal(JSON.stringify(base), beforeBase)
  assert.ok(t.sunDirection !== view.sun.direction)
})

// ---------------------------------------------------------------------------
// 4. WeatherVisual on a real Babylon NullEngine scene
// ---------------------------------------------------------------------------

test('NullEngine: createWeatherVisual captures the named street lights + baseline', () => {
  const { engine, scene } = makeStreetScene()
  try {
    const wv = createWeatherVisual(scene)
    assert.equal(wv.sun.name, 'street-sun')
    assert.equal(wv.hemi.name, 'street-sky-fill')
    assert.equal(wv.snapshot(), null, 'snapshot is null before the first apply')
    assert.equal(wv.baseline.sunIntensity, 2.6)
    assert.equal(wv.baseline.hemiIntensity, 0.85)
    closeArr(wv.baseline.clearColor, [0.43, 0.58, 0.71, 1], 1e-12)
    closeArr(wv.baseline.sunDirection, [-0.453, -0.8053, 0.3825], 1e-4)
  } finally {
    engine.dispose()
  }
})

test('NullEngine: apply writes lights, clearColor, ambientColor, and EXP2 fog from the view', () => {
  const { engine, scene, sun, hemi } = makeStreetScene()
  try {
    const wv = createWeatherVisual(scene)
    const target = wv.apply(viewAt())
    assert.equal(sun.intensity, 2.6)
    assert.equal(hemi.intensity, 0.85)
    close(sun.direction.y, target.sunDirection[1], 1e-12)
    closeArr(sun.diffuse.asArray(), [1, 0.87, 0.68], 1e-12)
    closeArr(hemi.diffuse.asArray(), [0.76, 0.85, 1], 1e-12)
    closeArr(scene.clearColor.asArray(), [0.43, 0.58, 0.71, 1], 1e-12)
    closeArr(scene.ambientColor.asArray(), [0.25, 0.28, 0.3], 1e-12)
    assert.equal(scene.fogMode, Scene.FOGMODE_EXP2)
    assert.ok(scene.fogDensity < 0.001)
    assert.equal(scene.fogEnabled, true)
    const snap = wv.snapshot()
    assert.equal(snap.weather, 'clear')
    assert.equal(snap.applyCount, 1)
    assert.ok(typeof snap.lastAppliedAt === 'number' && snap.lastAppliedAt > 0)
    assert.equal(snap.sunLight, 'street-sun')
    assert.equal(snap.hemiLight, 'street-sky-fill')
    assert.deepEqual(JSON.parse(JSON.stringify(snap)), snap, 'snapshot is JSON-safe')
  } finally {
    engine.dispose()
  }
})

test('NullEngine: time-of-day apply switches sun -> moon -> sun; 夜间月光 off restores the dark night', () => {
  const { engine, scene, sun, hemi } = makeStreetScene()
  try {
    const wv = createWeatherVisual(scene)
    wv.apply(viewAt({ hour: 12 }))
    const noonSun = sun.intensity, noonHemi = hemi.intensity, noonY = sun.direction.y, noonSky = scene.clearColor.asArray()
    wv.apply(viewAt({ hour: 23 }))
    const night = wv.snapshot()
    assert.equal(night.lightSource, 'moon')
    assert.ok(sun.intensity > 1 && sun.intensity < noonSun, 'moon sun.intensity ' + sun.intensity)
    assert.ok(hemi.intensity > 0.4 && hemi.intensity < noonHemi, 'moonlit hemi ' + hemi.intensity)
    assert.ok(scene.clearColor.r > 0.05 && scene.clearColor.b > 0.2, 'readable night sky ' + scene.clearColor.asArray())
    assert.ok(sun.direction.y > noonY, 'night light is lower than noon')
    assert.ok(night.applyCount === 2)
    assert.ok(night.moonAmount === 1 && night.moonIntensity > 1)
    // 夜间月光 off -> next apply is the old dark night.
    wv.setMoonlightEnabled(false)
    wv.apply(viewAt({ hour: 23 }))
    const dark = wv.snapshot()
    assert.equal(dark.moonlightEnabled, false)
    assert.equal(dark.lightSource, 'none')
    assert.equal(sun.intensity, 0)
    assert.ok(hemi.intensity < 0.25)
    assert.ok(scene.clearColor.r < 0.05 && scene.clearColor.b < 0.15)
    // back on -> moon returns; then noon reproduces the baseline exactly.
    wv.setMoonlightEnabled(true)
    wv.apply(viewAt({ hour: 23 }))
    assert.ok(sun.intensity > 1)
    wv.apply(viewAt({ hour: 12 }))
    assert.equal(sun.intensity, noonSun)
    assert.equal(hemi.intensity, noonHemi)
    closeArr(scene.clearColor.asArray(), noonSky, 1e-12)
    assert.ok(wv.snapshot().applyCount === 5)
    assert.equal(wv.snapshot().lightSource, 'sun')
  } finally {
    engine.dispose()
  }
})

test('NullEngine: createWeatherVisual({ moonlightEnabled:false }) starts in dark-night mode; isMoonlightEnabled/setter work', () => {
  const { engine, scene, sun, hemi } = makeStreetScene()
  try {
    const wv = createWeatherVisual(scene, { moonlightEnabled: false })
    assert.equal(wv.isMoonlightEnabled(), false)
    wv.apply(viewAt({ hour: 23 }))
    assert.equal(sun.intensity, 0)
    assert.ok(hemi.intensity < 0.25)
    assert.equal(wv.snapshot().moonlightEnabled, false)
    wv.setMoonlightEnabled(true)
    assert.equal(wv.isMoonlightEnabled(), true)
    wv.apply(viewAt({ hour: 23 }))
    assert.ok(sun.intensity > 1)
    assert.equal(wv.snapshot().lightSource, 'moon')
    assert.equal(wv.snapshot().moonlightEnabled, true)
  } finally {
    engine.dispose()
  }
})

test('NullEngine: fog weather writes the EXP2 density + fog colour and dims sun/hemi', () => {
  const { engine, scene, sun, hemi } = makeStreetScene()
  try {
    const wv = createWeatherVisual(scene)
    const view = viewAt({ hour: 12, weather: 'fog' })
    wv.apply(view)
    assert.equal(scene.fogMode, Scene.FOGMODE_EXP2)
    assert.ok(scene.fogDensity > 0.008 && scene.fogDensity < 0.01, 'density ' + scene.fogDensity)
    closeArr(scene.fogColor.asArray(), view.ambient.fogColor, 1e-12)
    close(sun.intensity, 2.6 * view.ambient.sunIntensity, 1e-12)
    close(hemi.intensity, 0.85 * view.ambient.ambientIntensity / WEATHER_VISUAL_REFERENCE.ambientIntensity, 1e-12)
    assert.ok(sun.intensity < 1)
    assert.equal(wv.snapshot().weather, 'fog')
    assert.equal(wv.snapshot().fogAmount, 1)
    // Back to clear noon: fog drops back to the near-zero baseline.
    wv.apply(viewAt({ hour: 12, weather: 'clear' }))
    assert.ok(scene.fogDensity < 0.001)
    assert.ok(sun.intensity > 2.5)
  } finally {
    engine.dispose()
  }
})

test('NullEngine: wetness darkens PBR/Standard albedo and lowers PBR roughness; dry clears it; snapshot lists details', () => {
  const { engine, scene } = makeStreetScene()
  try {
    const { pbr, std } = addWetMaterials(scene)
    const wv = createWeatherVisual(scene)
    wv.apply(viewAt({ hour: 12, weather: 'afterrain' }))
    const snap = wv.snapshot()
    assert.ok(snap.wetness >= 0.6, 'wetness ' + snap.wetness)
    assert.equal(snap.wetMaterialCount, 2)
    assert.equal(snap.materialCount, 2)
    close(pbr.albedoColor.r, 1 - WETNESS_ALBEDO_DARKEN * snap.wetness, 1e-9)
    close(pbr.roughness, 0.96 * (1 - WETNESS_ROUGHNESS_REDUCTION * snap.wetness), 1e-9)
    close(std.diffuseColor.r, 0.5 * (1 - WETNESS_ALBEDO_DARKEN * snap.wetness), 1e-9)
    const paving = snap.wetMaterials.find((m) => m.name === 'm11_paving')
    assert.ok(paving && paving.kind === 'pbr')
    assert.equal(paving.roughnessBefore, 0.96)
    assert.ok(paving.roughnessAfter < 0.96)
    assert.ok(paving.albedoAfter[0] < paving.albedoBefore[0])
    assert.deepEqual(Object.keys(snap.materialKinds).sort(), ['pbr', 'standard'])
    // Dry view (wetness 0) restores the exact captured baseline material values.
    wv.apply(viewAt({ hour: 12, weather: 'clear' }))
    close(pbr.albedoColor.r, 1, 1e-12)
    close(pbr.roughness, 0.96, 1e-12)
    close(std.diffuseColor.r, 0.5, 1e-12)
    assert.equal(wv.snapshot().wetMaterialCount, 0)
    assert.deepEqual(wv.snapshot().wetMaterials, [])
    // Regression: a second wet -> dry cycle must restore too (baseline is cached, so
    // the material list has to be re-registered on every wet phase).
    wv.apply(viewAt({ hour: 12, weather: 'afterrain' }))
    assert.ok(pbr.albedoColor.r < 1)
    assert.ok(pbr.roughness < 0.96)
    wv.apply(viewAt({ hour: 12, weather: 'clear' }))
    close(pbr.albedoColor.r, 1, 1e-12, 'second dry cycle albedo')
    close(pbr.roughness, 0.96, 1e-12, 'second dry cycle roughness')
    close(std.diffuseColor.r, 0.5, 1e-12, 'second dry cycle standard')
  } finally {
    engine.dispose()
  }
})

test('NullEngine: applyMaterialWetness:false leaves materials untouched; non-wet weather does too', () => {
  const { engine, scene } = makeStreetScene()
  try {
    const { pbr } = addWetMaterials(scene)
    const off = createWeatherVisual(scene, { applyMaterialWetness: false })
    off.apply(viewAt({ hour: 12, weather: 'afterrain' }))
    close(pbr.albedoColor.r, 1, 1e-12)
    close(pbr.roughness, 0.96, 1e-12)
    assert.equal(off.snapshot().wetMaterialCount, 0)
    off.dispose()

    const wv = createWeatherVisual(scene)
    wv.apply(viewAt({ hour: 12, weather: 'rain' }))
    close(pbr.albedoColor.r, 1, 1e-12, 'rain with wetness 0 (no time elapsed) leaves the material dry')
    wv.apply(viewAt({ hour: 12, weather: 'afterrain' }))
    assert.ok(pbr.albedoColor.r < 1)
    wv.apply(viewAt({ hour: 12, weather: 'rain' }))
    close(pbr.albedoColor.r, 1, 1e-12, 'leaving afterrain (wetness 0) restores dry materials')
  } finally {
    engine.dispose()
  }
})

test('NullEngine: dispose() restores the captured baseline lights/fog/sky and wet materials', () => {
  const { engine, scene, sun, hemi } = makeStreetScene()
  try {
    const { pbr } = addWetMaterials(scene)
    const wv = createWeatherVisual(scene)
    const baseClear = wv.baseline.clearColor.slice()
    const baseFogDensity = wv.baseline.fogDensity
    wv.apply(viewAt({ hour: 22, weather: 'fog' }))
    wv.apply(viewAt({ hour: 12, weather: 'afterrain' }))
    assert.ok(pbr.albedoColor.r < 1)
    // while wet, dispose() must actually be reachable via public API
    // (we dispose and check restore, then verify the binding refuses further applies)
    wv.dispose()
    assert.equal(sun.intensity, 2.6)
    closeArr(sun.diffuse.asArray(), [1, 0.87, 0.68], 1e-12)
    assert.equal(hemi.intensity, 0.85)
    closeArr(hemi.diffuse.asArray(), [0.76, 0.85, 1], 1e-12)
    closeArr(scene.clearColor.asArray(), baseClear, 1e-12)
    assert.equal(scene.fogMode, 0)
    assert.equal(scene.fogDensity, baseFogDensity)
    assert.equal(scene.fogEnabled, true)
    close(pbr.albedoColor.r, 1, 1e-12)
    close(pbr.roughness, 0.96, 1e-12)
    assert.throws(() => wv.apply(viewAt()), /disposed/)
  } finally {
    engine.dispose()
  }
})

test('NullEngine: scene without lights gets self-contained fallback sun/hemi (and uses stairs lights when present)', () => {
  const engine = new NullEngine()
  try {
    const scene = new Scene(engine)
    const wv = createWeatherVisual(scene)
    assert.equal(wv.sun.name, 'weather-visual-sun')
    assert.equal(wv.hemi.name, 'weather-visual-sky')
    assert.equal(scene.lights.length, 2)
    wv.apply(viewAt())
    assert.equal(wv.sun.intensity, 2.6)
    assert.equal(wv.hemi.intensity, 0.85)
    assert.equal(wv.snapshot().sunLight, 'weather-visual-sun')
    wv.dispose()
  } finally {
    engine.dispose()
  }

  const engine2 = new NullEngine()
  try {
    const scene2 = new Scene(engine2)
    const hs = new HemisphericLight('stairs-sky-fill', new Vector3(0.2, 1, -0.1), scene2)
    hs.intensity = 0.85
    const ss = new DirectionalLight('stairs-sun', new Vector3(-0.45, -0.8, 0.38), scene2)
    ss.intensity = 2.5
    const wv2 = createWeatherVisual(scene2)
    assert.equal(wv2.sun.name, 'stairs-sun')
    assert.equal(wv2.hemi.name, 'stairs-sky-fill')
    assert.equal(wv2.baseline.sunIntensity, 2.5)
    wv2.apply(viewAt({ hour: 12, weather: 'clear' }))
    assert.equal(ss.intensity, 2.5)
    wv2.dispose()
  } finally {
    engine2.dispose()
  }
})

test('NullEngine: new materials loaded after the first apply are picked up by the next wet apply', () => {
  const { engine, scene } = makeStreetScene()
  try {
    const wv = createWeatherVisual(scene)
    wv.apply(viewAt({ hour: 12, weather: 'afterrain' }))
    assert.equal(wv.snapshot().wetMaterialCount, 0, 'no materials yet')
    const pbr = new PBRMaterial('late_paving', scene)
    pbr.albedoColor = new Color3(1, 1, 1)
    pbr.roughness = 1
    wv.apply(viewAt({ hour: 12, weather: 'afterrain' }))
    assert.equal(wv.snapshot().wetMaterialCount, 1)
    assert.ok(pbr.albedoColor.r < 1)
    assert.ok(pbr.roughness < 1)
    wv.apply(viewAt({ hour: 12, weather: 'clear' }))
    close(pbr.albedoColor.r, 1, 1e-12)
    close(pbr.roughness, 1, 1e-12)
  } finally {
    engine.dispose()
  }
})

// ---------------------------------------------------------------------------
// GA-07 regression (REVIEW-GAMEPLAY-AUDIO): fixed-tick wetness scan cache
// ---------------------------------------------------------------------------

test('GA-07: applyWetness caches (wetness, material count) so repeated fixed-tick applies skip the scan', () => {
  const { engine, scene } = makeStreetScene()
  try {
    const { pbr } = addWetMaterials(scene)
    const wv = createWeatherVisual(scene)
    const view = viewAt({ hour: 12, weather: 'afterrain' })
    const raw = scene.materials
    let indexReads = 0
    scene.materials = new Proxy(raw, {
      get(target, prop, receiver) {
        if (typeof prop === 'string' && /^(0|[1-9]\d*)$/.test(prop)) indexReads += 1
        return Reflect.get(target, prop, receiver)
      },
    })
    wv.apply(view)
    const afterFirst = indexReads
    assert.ok(afterFirst > 0, 'the first wet apply scans the material list')
    assert.equal(wv.snapshot().wetMaterialCount, 2)
    for (let i = 0; i < 20; i++) wv.apply(view)
    assert.equal(indexReads, afterFirst, 'unchanged wetness + material count → no per-material scan')
    assert.equal(wv.snapshot().wetMaterialCount, 2)
    // A material added later changes the count → cache invalidated → new material gets wet.
    const late = new PBRMaterial('late_ga07', scene)
    late.albedoColor = new Color3(1, 1, 1)
    late.roughness = 1
    wv.apply(view)
    assert.equal(wv.snapshot().wetMaterialCount, 3)
    // Wetness change (wet → dry) still restores every touched material.
    wv.apply(viewAt({ hour: 12, weather: 'clear' }))
    assert.equal(wv.snapshot().wetMaterialCount, 0)
    close(pbr.albedoColor.r, 1, 1e-12)
    // Dry → wet again is not served from a stale dry cache.
    wv.apply(view)
    assert.equal(wv.snapshot().wetMaterialCount, 3)
  } finally {
    engine.dispose()
  }
})

