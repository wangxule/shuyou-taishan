/**
 * Panorama P2 dynamic scenery FX unit tests (task-104) — node:test, no browser.
 *
 * Run:
 *   node --experimental-strip-types --test tests/unit/sceneryFx.test.mjs
 *
 * Covers: config resolution (?fx / ?fxBudget / ?fxDensity + high-only default),
 * per-tier budgets, the pure timeWeather + altitude → FX target mapping
 * (cloud sea altitude gate, fog/dawn mist, low-sun shafts, birds, season leaves,
 * snow, wind), deterministic texture data, and the Babylon binding on a real
 * NullEngine Scene (pooled meshes, enable/visibility, tick animation, altitude
 * follow, snapshot probes, dispose) + static app.ts wiring guards.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js'
import { Scene } from '@babylonjs/core/scene.js'

import { createTimeWeather, getTimeWeatherView } from '../../src/world/timeWeather.ts'
import {
  SCENERY_FX_BUDGETS,
  SCENERY_FX_CLOUD_SEA_ALT_FULL_M,
  SCENERY_FX_CLOUD_SEA_ALT_MIN_M,
  SCENERY_FX_GROUP_NAMES,
  buildSceneryFxTextureData,
  createSceneryFx,
  disabledSceneryFxSnapshot,
  mapSceneryFxState,
  resolveSceneryFxConfig,
  scaledSceneryFxBudget,
  sceneryFxBudgetTotal,
  sceneryFxConfigFor,
  sceneryFxTextureSize,
} from '../../src/game/sceneryFx.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const APP_SRC = readFileSync(resolve(ROOT, 'src/game/app.ts'), 'utf8')

const HIGH_ALT = 1533
const LOW_ALT = 154

function view(weather = 'clear', hour = 12, extra = {}) {
  return getTimeWeatherView(createTimeWeather({ day: 0, hour, weather, ...extra }))
}

function makeScene() {
  const engine = new NullEngine()
  const scene = new Scene(engine)
  return { engine, scene }
}

function makeFx(quality = 'high', density = 1, enabled = true) {
  const { engine, scene } = makeScene()
  const fx = createSceneryFx(scene, sceneryFxConfigFor(quality, { enabled, density }))
  return { engine, scene, fx }
}

const cameraAt = (x, y, z, fx = 0, fy = 0, fz = 1) => ({ x, y, z, fx, fy, fz })

// ---------------------------------------------------------------------------
// 1. Config resolution
// ---------------------------------------------------------------------------

test('config: default policy is high tier only; standard tier stays off', () => {
  const high = resolveSceneryFxConfig('', 'high')
  assert.equal(high.enabled, true)
  assert.equal(high.quality, 'high')
  assert.equal(high.rendererTier, 'high')
  assert.equal(high.density, 1)
  assert.equal(high.source, 'default')

  const std = resolveSceneryFxConfig('', 'standard')
  assert.equal(std.enabled, false)
  assert.equal(std.quality, 'standard')
  assert.equal(std.source, 'default')
})

test('config: ?fx opt-out / force-on / tier-only overrides', () => {
  assert.equal(resolveSceneryFxConfig('?fx=0', 'high').enabled, false)
  assert.equal(resolveSceneryFxConfig('?fx=off', 'high').enabled, false)
  assert.equal(resolveSceneryFxConfig('?fx=none', 'high').source, 'query')
  assert.equal(resolveSceneryFxConfig('?fx=1', 'standard').enabled, true)
  assert.equal(resolveSceneryFxConfig('?fx=on', 'standard').quality, 'standard')
  assert.equal(resolveSceneryFxConfig('?fx=all', 'standard').enabled, true)
  assert.equal(resolveSceneryFxConfig('?fx=high', 'standard').enabled, false)
  assert.equal(resolveSceneryFxConfig('?fx=high', 'high').enabled, true)
  assert.equal(resolveSceneryFxConfig('?fx=standard', 'standard').enabled, true)
  assert.equal(resolveSceneryFxConfig('?fx=standard', 'high').enabled, false)
  // unknown value → default policy
  assert.equal(resolveSceneryFxConfig('?fx=banana', 'high').enabled, true)
  assert.equal(resolveSceneryFxConfig('?fx=banana', 'standard').enabled, false)
})

test('config: ?fxBudget can force the high budget on the standard tier; ?fxDensity clamps', () => {
  const forced = resolveSceneryFxConfig('?fx=1&fxBudget=high', 'standard')
  assert.equal(forced.enabled, true)
  assert.equal(forced.quality, 'high')
  assert.equal(forced.rendererTier, 'standard')
  assert.equal(forced.source, 'query')
  assert.equal(resolveSceneryFxConfig('?fxDensity=0.5', 'high').density, 0.5)
  assert.equal(resolveSceneryFxConfig('?fxDensity=99', 'high').density, 2)
  assert.equal(resolveSceneryFxConfig('?fxDensity=0.0001', 'high').density, 0.25)
  assert.equal(resolveSceneryFxConfig('?fxDensity=nope', 'high').density, 1)
  assert.equal(resolveSceneryFxConfig('?fxDensity=0.5', 'high').source, 'query')
  // URLSearchParams input works too
  assert.equal(resolveSceneryFxConfig(new URLSearchParams('fx=0'), 'high').enabled, false)
})

test('budget: high=91 meshes, standard=45; density scales counts with >=1 per group; deck capped', () => {
  assert.equal(sceneryFxBudgetTotal(SCENERY_FX_BUDGETS.high), 91)
  assert.equal(sceneryFxBudgetTotal(SCENERY_FX_BUDGETS.standard), 45)
  const half = scaledSceneryFxBudget('high', 0.5)
  assert.ok(sceneryFxBudgetTotal(half) < 91 && sceneryFxBudgetTotal(half) > 20)
  for (const name of SCENERY_FX_GROUP_NAMES) {
    const key = { cloudDeck: 'cloudDeckLayers', cloudPuffs: 'cloudPuffs', mist: 'mistPuffs', sunGlow: 'sunGlow', lightShafts: 'lightShafts', birds: 'birds', leaves: 'leaves', snowflakes: 'snowflakes' }[name]
    assert.ok(half[key] >= 1, name + ' keeps at least 1 mesh')
  }
  const dense = scaledSceneryFxBudget('high', 2)
  assert.equal(dense.cloudDeckLayers, 2, 'deck layers capped at the tier budget')
  assert.equal(dense.cloudPuffs, 28)
  assert.ok(sceneryFxBudgetTotal(dense) > 91)
})

// ---------------------------------------------------------------------------
// 2. Pure mapping: timeWeather view + altitude → target
// ---------------------------------------------------------------------------

test('map: cloud sea is altitude gated (0 at daimiao, 1 at the summit, afterrain strongest)', () => {
  const low = mapSceneryFxState(view('afterrain', 12), LOW_ALT)
  assert.equal(low.altitudeBand, 0)
  assert.equal(low.cloudSea, 0)
  const mid = mapSceneryFxState(view('afterrain', 12), SCENERY_FX_CLOUD_SEA_ALT_MIN_M)
  assert.equal(mid.altitudeBand, 0)
  const hi = mapSceneryFxState(view('afterrain', 12), SCENERY_FX_CLOUD_SEA_ALT_FULL_M)
  assert.equal(hi.altitudeBand, 1)
  assert.ok(Math.abs(hi.cloudSea - 1) < 1e-9, 'afterrain noon at >=1300m is a full cloud sea, got ' + hi.cloudSea)
  const summit = mapSceneryFxState(view('afterrain', 12), HIGH_ALT)
  assert.ok(summit.cloudSea > 0.99)
  // monotonic in altitude between the gates
  const a = mapSceneryFxState(view('clear', 12), 1100).cloudSea
  const b = mapSceneryFxState(view('clear', 12), 1200).cloudSea
  const c = mapSceneryFxState(view('clear', 12), 1300).cloudSea
  assert.ok(a < b && b < c, 'cloudSea grows with altitude')
  // weather ranking at the summit
  const cs = (w) => mapSceneryFxState(view(w, 12), HIGH_ALT).cloudSea
  assert.ok(cs('afterrain') > cs('cloud') && cs('cloud') > cs('clear') && cs('clear') > cs('fog'))
})

test('map: mist follows fog density, dawn band and altitude; clear noon is ~dry', () => {
  const clearNoon = mapSceneryFxState(view('clear', 12), HIGH_ALT)
  const fogNoon = mapSceneryFxState(view('fog', 12), HIGH_ALT)
  assert.ok(clearNoon.mist < 0.01, 'clear noon mist ' + clearNoon.mist)
  assert.ok(fogNoon.mist > 0.45, 'fog mist ' + fogNoon.mist)
  assert.ok(fogNoon.mist > clearNoon.mist * 20)
  const dawn = mapSceneryFxState(view('clear', 7), LOW_ALT)
  assert.ok(dawn.mist > clearNoon.mist + 0.1, 'dawn adds mist: ' + dawn.mist)
  // high altitude thins the near-camera mist relative to the same weather low down
  const lowFog = mapSceneryFxState(view('fog', 12), LOW_ALT)
  assert.ok(fogNoon.mist < lowFog.mist, 'less mist above the cloud layer')
})

test('map: sun glow + light shafts follow sun elevation, daylight and cloud cover', () => {
  const noon = mapSceneryFxState(view('clear', 12), HIGH_ALT)
  const dawn = mapSceneryFxState(view('clear', 7), HIGH_ALT)
  const night = mapSceneryFxState(view('clear', 23), HIGH_ALT)
  assert.equal(noon.lightShafts, 0, 'no shafts with the sun high')
  assert.ok(dawn.lightShafts > 0.5, 'dawn shafts ' + dawn.lightShafts)
  assert.ok(night.sunGlow === 0 && night.lightShafts === 0, 'night has no sun')
  assert.ok(noon.sunGlow > 0.9 && dawn.sunGlow > 0.4)
  const fog = mapSceneryFxState(view('fog', 12), HIGH_ALT)
  assert.ok(fog.sunGlow < noon.sunGlow * 0.5, 'cloud cover dims the sun glow')
  const cloudDawn = mapSceneryFxState(view('cloud', 7), HIGH_ALT)
  assert.ok(cloudDawn.lightShafts < dawn.lightShafts, 'overcast dampens the shafts')
  // dusk shafts exist too (same low-sun band)
  const dusk = mapSceneryFxState(view('clear', 17), HIGH_ALT)
  assert.ok(dusk.lightShafts > 0.5, 'dusk shafts ' + dusk.lightShafts)
  assert.ok(dawn.sunAzimuthDeg > 90 && dawn.sunAzimuthDeg < 180, 'morning sun in the east-south quadrant')
})

test('map: birds only in fair daytime weather; leaves follow season + wind; snow only in snow', () => {
  const noon = mapSceneryFxState(view('clear', 12), LOW_ALT)
  assert.ok(noon.birds > 0.5, 'clear noon birds ' + noon.birds)
  assert.equal(mapSceneryFxState(view('fog', 12), LOW_ALT).birds, 0)
  assert.ok(mapSceneryFxState(view('rain', 12), LOW_ALT).birds < 0.1)
  assert.equal(mapSceneryFxState(view('clear', 23), LOW_ALT).birds, 0)

  const autumn = mapSceneryFxState(view('clear', 12, { day: 60 }), LOW_ALT)
  assert.equal(autumn.season, 'autumn')
  assert.ok(autumn.leaves > 0.5, 'autumn leaves ' + autumn.leaves)
  const winter = mapSceneryFxState(view('clear', 12, { day: 90 }), LOW_ALT)
  assert.equal(winter.season, 'winter')
  assert.ok(winter.leaves < 0.1, 'winter leaves ' + winter.leaves)
  const spring = mapSceneryFxState(view('clear', 12), LOW_ALT)
  assert.ok(spring.leaves > 0.2 && spring.leaves < autumn.leaves)
  const rain = mapSceneryFxState(view('rain', 12, { day: 60 }), LOW_ALT)
  assert.ok(rain.wind > autumn.wind, 'rain is windier')
  assert.ok(rain.windSpeedMps > autumn.windSpeedMps)

  const snow = mapSceneryFxState(view('snow', 12), LOW_ALT)
  assert.ok(snow.snow > 0.5, 'snow flurries ' + snow.snow)
  assert.equal(noon.snow, 0)
  assert.ok(snow.snow > 0 && mapSceneryFxState(view('snow', 23), LOW_ALT).snow > 0, 'snow also at night (dimmed)')
})

test('map: deterministic and JSON-safe colours; target is reproducible for the same view', () => {
  const a = mapSceneryFxState(view('afterrain', 7), HIGH_ALT)
  const b = mapSceneryFxState(view('afterrain', 7), HIGH_ALT)
  assert.deepEqual(a, b)
  assert.equal(JSON.parse(JSON.stringify(a)).altitudeM, HIGH_ALT)
  for (const key of ['cloudColor', 'mistColor', 'sunColor', 'leafColor', 'birdColor', 'snowColor']) {
    assert.equal(a[key].length, 3)
    assert.ok(a[key].every((c) => typeof c === 'number' && c >= 0 && c <= 1), key + ' in 0..1')
  }
  assert.ok(a.cloudColor[0] > 0.5, 'dawn cloud is lit, not black')
})

// ---------------------------------------------------------------------------
// 3. Procedural textures
// ---------------------------------------------------------------------------

test('textures: every kind builds RGBA data with transparent corners and non-trivial alpha', () => {
  const kinds = ['cloudDeck', 'cloudPuffA', 'cloudPuffB', 'mist', 'sunGlow', 'shaft', 'bird', 'leaf', 'snow']
  for (const kind of kinds) {
    const t = buildSceneryFxTextureData(kind)
    const size = sceneryFxTextureSize(kind)
    assert.equal(t.width, size.width)
    assert.equal(t.height, size.height)
    assert.equal(t.data.length, t.width * t.height * 4)
    let maxA = 0
    let minA = 255
    for (let i = 3; i < t.data.length; i += 4) {
      assert.ok(t.data[i] >= 0 && t.data[i] <= 255)
      if (t.data[i] > maxA) maxA = t.data[i]
      if (t.data[i] < minA) minA = t.data[i]
    }
    assert.ok(maxA > 100, kind + ' has visible alpha (max ' + maxA + ')')
    assert.equal(t.data[3], 0, kind + ' top-left corner is transparent')
    assert.equal(t.data[t.data.length - 1], 0, kind + ' bottom-right corner is transparent')
  }
  assert.notDeepEqual(buildSceneryFxTextureData('cloudPuffA').data, buildSceneryFxTextureData('cloudPuffB').data, 'puff variants differ')
  // deterministic
  assert.deepEqual(buildSceneryFxTextureData('cloudDeck').data, buildSceneryFxTextureData('cloudDeck').data)
})

test('textures: cloud deck is mottled (not a flat disc) and cloud puffs are soft', () => {
  const deck = buildSceneryFxTextureData('cloudDeck')
  const center = deck.width >> 1
  const at = (x, y) => deck.data[(y * deck.width + x) * 4 + 3]
  const centerAlpha = at(center, center)
  assert.ok(centerAlpha > 50, 'deck centre alpha ' + centerAlpha)
  assert.equal(at(0, 0), 0, 'radial edge fades to 0')
  let ones = 0
  let zeros = 0
  for (let i = 3; i < deck.data.length; i += 4) {
    if (deck.data[i] > 230) ones++
    if (deck.data[i] < 12) zeros++
  }
  assert.ok(zeros > deck.width, 'deck has holes (transparent coverage)')
  assert.ok(ones > 0, 'deck has opaque cloud cores')

  const puff = buildSceneryFxTextureData('cloudPuffA')
  const pcenter = (puff.width >> 1) + (puff.height >> 1) * puff.width
  assert.ok(puff.data[pcenter * 4 + 3] > 200)
  // luminance shading is authored (RGB is not constant white) for clouds
  const rgbSet = new Set()
  for (let i = 0; i < deck.data.length; i += 4) rgbSet.add(deck.data[i])
  assert.ok(rgbSet.size > 12, 'cloud luminance varies (' + rgbSet.size + ' levels)')
})

// ---------------------------------------------------------------------------
// 4. SceneryFx binding on a NullEngine scene
// ---------------------------------------------------------------------------

test('binding: high pool = 91 masked meshes / 9 materials / 9 textures, all initially disabled', () => {
  const { engine, scene, fx } = makeFx('high')
  const snap = fx.snapshot()
  assert.equal(snap.meshCount, 91)
  assert.equal(snap.vertexCount, 808)
  assert.equal(snap.materialCount, 9)
  assert.equal(snap.textureCount, 9)
  assert.equal(snap.visibleMeshCount, 0)
  assert.equal(snap.active, true)
  assert.equal(snap.enabled, true)
  assert.equal(scene.meshes.length, 91)
  for (const m of scene.meshes) {
    assert.ok(m.name.startsWith('scenery-fx:'), m.name)
    assert.equal(m.isPickable, false)
    assert.equal(m.isEnabled(), false)
    assert.equal(m.metadata.sceneryFx, true)
    assert.equal(m.alwaysSelectAsActiveMesh, true)
  }
  for (const name of SCENERY_FX_GROUP_NAMES) assert.equal(snap.groups[name].meshes, snap.groups[name].budget)
  fx.dispose()
  engine.dispose()
})

test('binding: standard pool = 45 meshes; density 0.5 shrinks the pool; disabled snapshot is empty', () => {
  const std = makeFx('standard')
  assert.equal(std.fx.snapshot().meshCount, 45)
  std.fx.dispose()
  std.engine.dispose()

  const half = makeFx('high', 0.5)
  const hs = half.fx.snapshot()
  assert.equal(hs.meshCount, sceneryFxBudgetTotal(scaledSceneryFxBudget('high', 0.5)))
  assert.ok(hs.meshCount < 91 && hs.meshCount > 20)
  assert.equal(hs.density, 0.5)
  half.fx.dispose()
  half.engine.dispose()

  const disabled = disabledSceneryFxSnapshot(resolveSceneryFxConfig('?fx=0', 'high'), 900)
  assert.equal(disabled.enabled, false)
  assert.equal(disabled.active, false)
  assert.equal(disabled.meshCount, 0)
  assert.equal(disabled.visibleMeshCount, 0)
  assert.equal(disabled.target, null)
  assert.equal(disabled.altitudeM, 900)
  assert.deepEqual(disabled.motion, { cloudAngle: 0, mistAngle: 0, leafSwirl: 0, snowAngle: 0 })
  for (const name of SCENERY_FX_GROUP_NAMES) assert.equal(disabled.groups[name].meshes, 0)
})

test('binding: apply(clear 08:00, 154m) turns on sun/shafts/birds/leaves only; no cloud sea at daimiao', () => {
  const { engine, scene, fx } = makeFx('high')
  const t = fx.apply(view('clear', 8), LOW_ALT)
  assert.equal(t.cloudSea, 0)
  const snap = fx.snapshot()
  assert.equal(snap.altitudeM, LOW_ALT)
  assert.equal(snap.groups.cloudDeck.visible, 0)
  assert.equal(snap.groups.cloudPuffs.visible, 0)
  assert.equal(snap.groups.snowflakes.visible, 0)
  assert.equal(snap.groups.sunGlow.visible, 1)
  assert.equal(snap.groups.lightShafts.visible, snap.groups.lightShafts.meshes)
  assert.equal(snap.groups.birds.visible, snap.groups.birds.meshes)
  assert.equal(snap.groups.leaves.visible, snap.groups.leaves.meshes)
  assert.ok(snap.visibleMeshCount > 20)
  assert.equal(snap.applyCount, 1)
  fx.dispose()
  engine.dispose()
})

test('binding: afterrain at the summit enables the whole cloud sea; fog dims clouds, raises mist', () => {
  const { engine, scene, fx } = makeFx('high')
  fx.apply(view('afterrain', 12), HIGH_ALT)
  fx.tick(0.016, cameraAt(0, HIGH_ALT + 1.62, 0), HIGH_ALT)
  let snap = fx.snapshot()
  assert.ok(snap.target.cloudSea > 0.99)
  assert.equal(snap.groups.cloudDeck.visible, 2)
  assert.equal(snap.groups.cloudPuffs.visible, 14)
  assert.ok(snap.groups.mist.visible > 0)
  assert.ok(snap.probes.cloudDeck && snap.probes.cloudDeck[1] === 1130, 'deck sits at the cloud altitude: ' + JSON.stringify(snap.probes.cloudDeck))
  assert.ok(snap.probes.cloudPuffs, 'cloud billows have a probe')

  fx.apply(view('fog', 12), HIGH_ALT)
  snap = fx.snapshot()
  assert.ok(snap.target.mist > 0.45)
  assert.equal(snap.groups.mist.visible, snap.groups.mist.meshes)
  assert.equal(snap.groups.birds.visible, 0)
  assert.ok(snap.target.cloudSea < 0.5)
  fx.dispose()
  engine.dispose()
})

test('binding: snow weather enables the flurry group and hides birds', () => {
  const { engine, scene, fx } = makeFx('high')
  fx.apply(view('snow', 12), HIGH_ALT)
  const snap = fx.snapshot()
  assert.ok(snap.target.snow > 0.5)
  assert.equal(snap.groups.snowflakes.visible, snap.groups.snowflakes.meshes)
  assert.equal(snap.groups.birds.visible, 0)
  fx.dispose()
  engine.dispose()
})

test('binding: tick animates probes, counts ticks, and re-applies when the altitude changes', () => {
  const { engine, scene, fx } = makeFx('high')
  fx.apply(view('afterrain', 7), HIGH_ALT)
  const cam = cameraAt(0, HIGH_ALT + 1.62, 0, 0, 0, 1)
  fx.tick(0.016, cam, HIGH_ALT)
  const s1 = fx.snapshot()
  for (let i = 0; i < 8; i++) fx.tick(0.016, cam, HIGH_ALT)
  const s2 = fx.snapshot()
  assert.equal(s2.tickCount, 9)
  assert.ok(s2.timeSec > s1.timeSec)
  assert.ok(s2.motion.leafSwirl > s1.motion.leafSwirl, 'wind accumulator advances: ' + s1.motion.leafSwirl + ' -> ' + s2.motion.leafSwirl)
  assert.ok(s2.motion.cloudAngle > s1.motion.cloudAngle, 'cloud drift accumulator advances')
  assert.ok(s2.motion.mistAngle > s1.motion.mistAngle)
  assert.ok(s2.avgTickMs >= 0 && s2.avgTickMs < 10, 'tick is sub-ms-ish: ' + s2.avgTickMs)
  assert.ok(s2.maxTickMs < 50)
  assert.ok(s2.probes.birds && s1.probes.birds, 'bird probe present')
  assert.ok(s2.probes.leaves && s1.probes.leaves, 'leaf probe present')
  const moved = Math.hypot(s2.probes.leaves[0] - s1.probes.leaves[0], s2.probes.leaves[2] - s1.probes.leaves[2])
  assert.ok(moved > 0.001, 'leaves move with wind/time: ' + moved)

  // Altitude follow without another timeWeather apply: summit → daimiao hides the cloud sea.
  fx.tick(0.016, cam, LOW_ALT)
  const low = fx.snapshot()
  assert.equal(low.target.altitudeM, LOW_ALT)
  assert.equal(low.target.cloudSea, 0)
  assert.equal(low.groups.cloudDeck.visible, 0)
  assert.equal(low.groups.cloudPuffs.visible, 0)

  // …and back up re-enables it.
  fx.tick(0.016, cam, HIGH_ALT)
  const back = fx.snapshot()
  assert.ok(back.target.cloudSea > 0.5)
  assert.equal(back.groups.cloudDeck.visible, 2)
  fx.dispose()
  engine.dispose()
})

test('binding: stronger wind produces a longer leaf swirl path (same elapsed time)', () => {
  const run = (weather) => {
    const { engine, scene, fx } = makeFx('high')
    fx.apply(view(weather, 12, { day: 60 }), HIGH_ALT)
    const cam = cameraAt(0, HIGH_ALT, 0)
    fx.tick(0.016, cam, HIGH_ALT)
    const a = fx.snapshot().probes.leaves
    for (let i = 0; i < 30; i++) fx.tick(0.016, cam, HIGH_ALT)
    const b = fx.snapshot().probes.leaves
    fx.dispose()
    engine.dispose()
    return { moved: Math.hypot(b[0] - a[0], b[2] - a[2]), wind: weather }
  }
  const clear = run('clear')
  const rain = run('rain')
  assert.ok(rain.moved > clear.moved, 'rain wind ' + rain.moved + ' vs clear ' + clear.moved)
})

test('binding: disposed pool removes all scene meshes/materials/textures; apply throws; idempotent', () => {
  const { engine, scene, fx } = makeFx('high')
  fx.apply(view('clear', 12), HIGH_ALT)
  fx.tick(0.016, cameraAt(0, HIGH_ALT, 0), HIGH_ALT)
  assert.ok(scene.meshes.length > 0 && scene.materials.length > 0 && scene.textures.length > 0)
  fx.dispose()
  assert.equal(scene.meshes.length, 0)
  assert.equal(scene.materials.length, 0)
  assert.equal(scene.textures.length, 0)
  assert.equal(fx.snapshot().active, false)
  assert.throws(() => fx.apply(view('clear', 12), HIGH_ALT), /already disposed/)
  fx.dispose()
  engine.dispose()
})

// ---------------------------------------------------------------------------
// 5. app.ts wiring static guards + no-allocations hint
// ---------------------------------------------------------------------------

test('wiring: app imports the FX module, resolves query config against quality tier, and hooks timeWeather tick + frame tick', () => {
  for (const needle of [
    "from './sceneryFx'",
    'resolveSceneryFxConfig(location.search, this.quality.tier)',
    'this.initSceneryFx()',
    'this.applySceneryFx(view)',
    'this.tickSceneryFx(dt)',
    'this.stopSceneryFx()',
    'private sceneryFx: SceneryFx | null = null',
    'sceneryFx: () => this.sceneryFxSnapshot(),',
    'sceneryFxSet: (patch) => this.sceneryFxSet(patch),',
    'sceneryFx(): SceneryFxSnapshot | null',
    'sceneryFxSet(patch: SceneryFxRuntimePatch): SceneryFxSnapshot | null',
  ]) assert.ok(APP_SRC.includes(needle), 'app.ts should contain ' + needle)

  const frameBody = APP_SRC.slice(APP_SRC.indexOf('private frame(): void'), APP_SRC.indexOf('private fixedTick('))
  assert.ok(frameBody.includes('this.tickSceneryFx(dt)'), 'frame() ticks the FX')
  assert.ok(frameBody.indexOf('this.tickSceneryFx(dt)') < frameBody.indexOf('this.scene.render()'), 'FX tick happens before scene.render()')
  const syncBody = APP_SRC.slice(APP_SRC.indexOf('private syncWeatherVisual(): void'), APP_SRC.indexOf('private weatherVisualSnapshot('))
  assert.ok(syncBody.includes('this.weatherVisual.apply(view)') && syncBody.includes('this.applySceneryFx(view)'), 'same view drives weather visual + scenery FX')
  assert.ok(syncBody.indexOf('this.applySceneryFx(view)') > syncBody.indexOf('this.weatherVisual.apply(view)'))
  // FX failure paths never leave weatherVisual dangling and never throw out of the fixed tick.
  assert.ok(APP_SRC.includes("this.errors.push('scenery-fx-apply: '"))
  assert.ok(APP_SRC.includes('this.stopSceneryFx()'))
})
