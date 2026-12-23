/**
 * Panorama config UI unit tests (task-99).
 * Pure logic: new GameSettings fields/presets/sanitize, the settings control mapper,
 * render-scale math in quality.ts, HUD visibility class, and source-level wiring guards.
 * Run: node --experimental-strip-types --test tests/unit/panoramaConfigUi.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_SETTINGS, SETTINGS_SCHEMA_VERSION, SETTINGS_STORAGE_KEY, SETTINGS_LIMITS, QUALITY_PRESETS,
  qualityPresetDef, qualityPresetPatch, matchesQualityPreset, deriveQualityPreset,
  sanitizeSettings, applySettingsPatch, freshSettings, SettingsService,
  hudClassNames, HUD_CLASS_NAMES, TIME_WEATHER_HUD_HIDDEN_CLASS, ACCESSIBILITY_CLASS_NAMES,
} from '../../src/core/settings.ts'
import {
  settingsControlPatch, SETTINGS_SECTIONS, formatMeters, SETTINGS_UI_CSS, VOLUME_BUSES,
} from '../../src/ui/settingsPanel.ts'
import {
  RENDER_SCALE_MIN, RENDER_SCALE_MAX, clampRenderScale, tierMaxDpr, computeBaseDpr,
  renderScaleState, applyRenderScale,
} from '../../src/game/quality.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const APP_SRC = readFileSync(resolve(ROOT, 'src/game/app.ts'), 'utf8')
const PANEL_SRC = readFileSync(resolve(ROOT, 'src/ui/settingsPanel.ts'), 'utf8')
const SETTINGS_SRC = readFileSync(resolve(ROOT, 'src/core/settings.ts'), 'utf8')
const LANDMARK_SRC = readFileSync(resolve(ROOT, 'src/attractions/landmarkRuntime.ts'), 'utf8')
const QUALITY_SRC = readFileSync(resolve(ROOT, 'src/game/quality.ts'), 'utf8')

function mockStorage(initial = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)) },
  }
}

const PRESET_FIELDS = ['quality', 'renderScale', 'viewDistanceM', 'landmarkLodDistanceM', 'npcViewDistanceM']
const pickPresetFields = (settings) => Object.fromEntries(PRESET_FIELDS.map((k) => [k, settings[k]]))

// ---------------------------------------------------------------------------
// defaults, additive schema v2, presets
// ---------------------------------------------------------------------------

test('panorama defaults: additive schema v2 fields + balanced preset equals defaults', () => {
  assert.equal(SETTINGS_SCHEMA_VERSION, 2, 'additive fields keep schemaVersion 2 (keybinds precedent)')
  assert.equal(DEFAULT_SETTINGS.schemaVersion, 2)
  assert.equal(DEFAULT_SETTINGS.renderScale, 1)
  assert.equal(DEFAULT_SETTINGS.viewDistanceM, 1400)
  assert.equal(DEFAULT_SETTINGS.landmarkLodDistanceM, 60)
  assert.equal(DEFAULT_SETTINGS.npcViewDistanceM, 120)
  assert.equal(DEFAULT_SETTINGS.showTimeWeatherHud, true)
  assert.deepEqual(QUALITY_PRESETS.map((p) => p.id), ['cinematic', 'balanced', 'performance'])
  assert.deepEqual(QUALITY_PRESETS.map((p) => p.label), ['电影级全景', '均衡（默认）', '流畅优先'])
  assert.deepEqual(pickPresetFields(DEFAULT_SETTINGS), qualityPresetDef('balanced').fields)
  assert.equal(deriveQualityPreset(DEFAULT_SETTINGS), 'balanced')
  assert.equal(Object.keys(DEFAULT_SETTINGS).indexOf('renderScale') > Object.keys(DEFAULT_SETTINGS).indexOf('quality'), true)
  for (const id of ['cine', 'auto', 'custom', '']) assert.equal(qualityPresetDef(id), null)
})

test('panorama presets: each bundle maps 5 fields, applies without touching unrelated settings', () => {
  for (const def of QUALITY_PRESETS) {
    const patch = qualityPresetPatch(def.id)
    assert.ok(patch, 'patch for ' + def.id)
    assert.deepEqual(Object.keys(patch).sort(), [...PRESET_FIELDS].sort())
    assert.deepEqual(patch, def.fields)
    assert.notEqual(patch, def.fields, 'returns a copy, not the frozen source object')
    const next = applySettingsPatch(DEFAULT_SETTINGS, patch)
    assert.equal(deriveQualityPreset(next), def.id)
    assert.equal(next.sensitivity, DEFAULT_SETTINGS.sensitivity, 'sensitivity untouched')
    assert.equal(next.fov, DEFAULT_SETTINGS.fov, 'fov untouched')
    assert.deepEqual(next.volume, DEFAULT_SETTINGS.volume, 'volume untouched')
    assert.deepEqual(next.keybinds, DEFAULT_SETTINGS.keybinds, 'keybinds untouched')
    assert.equal(matchesQualityPreset(next, def.id), true)
  }
  assert.equal(qualityPresetPatch('custom'), null)
  assert.equal(qualityPresetPatch('ultra'), null)
  assert.equal(matchesQualityPreset(DEFAULT_SETTINGS, 'performance'), false)
})

test('deriveQualityPreset: any single deviation becomes custom, restoring it returns to the preset', () => {
  const perf = applySettingsPatch(DEFAULT_SETTINGS, qualityPresetPatch('performance'))
  assert.equal(deriveQualityPreset(perf), 'performance')
  for (const [key, off] of [['renderScale', 0.75], ['viewDistanceM', 650], ['landmarkLodDistanceM', 35], ['npcViewDistanceM', 80], ['quality', 'high']]) {
    const tweaked = applySettingsPatch(perf, { [key]: off })
    assert.equal(deriveQualityPreset(tweaked), 'custom', key + ' deviation should be custom')
    assert.equal(deriveQualityPreset(applySettingsPatch(tweaked, { [key]: perf[key] })), 'performance', key + ' restore returns')
  }
})

// ---------------------------------------------------------------------------
// sanitize / migration / service
// ---------------------------------------------------------------------------

test('sanitizeSettings: new fields default, clamp and coerce corrupt input', () => {
  assert.deepEqual(sanitizeSettings(undefined), DEFAULT_SETTINGS)
  assert.deepEqual(sanitizeSettings({}), DEFAULT_SETTINGS)
  assert.deepEqual(sanitizeSettings('garbage'), DEFAULT_SETTINGS)
  assert.deepEqual(sanitizeSettings(DEFAULT_SETTINGS), DEFAULT_SETTINGS)
  assert.deepEqual(sanitizeSettings({ schemaVersion: 1, sensitivity: 2 }), { ...DEFAULT_SETTINGS, sensitivity: 2 })
  const low = sanitizeSettings({ renderScale: 0.01, viewDistanceM: 1, landmarkLodDistanceM: 1, npcViewDistanceM: 1 })
  assert.equal(low.renderScale, SETTINGS_LIMITS.renderScale[0])
  assert.equal(low.viewDistanceM, SETTINGS_LIMITS.viewDistanceM[0])
  assert.equal(low.landmarkLodDistanceM, SETTINGS_LIMITS.landmarkLodDistanceM[0])
  assert.equal(low.npcViewDistanceM, SETTINGS_LIMITS.npcViewDistanceM[0])
  const high = sanitizeSettings({ renderScale: 99, viewDistanceM: 99999, landmarkLodDistanceM: 999, npcViewDistanceM: 999 })
  assert.equal(high.renderScale, SETTINGS_LIMITS.renderScale[1])
  assert.equal(high.viewDistanceM, SETTINGS_LIMITS.viewDistanceM[1])
  assert.equal(high.landmarkLodDistanceM, SETTINGS_LIMITS.landmarkLodDistanceM[1])
  assert.equal(high.npcViewDistanceM, SETTINGS_LIMITS.npcViewDistanceM[1])
  const zero = sanitizeSettings({ renderScale: 0, viewDistanceM: 0, landmarkLodDistanceM: 0, npcViewDistanceM: 0 })
  assert.deepEqual(pickPresetFields(zero), pickPresetFields(DEFAULT_SETTINGS), '0/NaN fall back to defaults')
  const junk = sanitizeSettings({ renderScale: 'abc', viewDistanceM: 'x', landmarkLodDistanceM: null, npcViewDistanceM: {} })
  assert.deepEqual(pickPresetFields(junk), pickPresetFields(DEFAULT_SETTINGS))
  assert.equal(sanitizeSettings({ showTimeWeatherHud: false }).showTimeWeatherHud, false)
  assert.equal(sanitizeSettings({ showTimeWeatherHud: 'false' }).showTimeWeatherHud, true)
  assert.equal(sanitizeSettings({}).showTimeWeatherHud, true)
  assert.equal(sanitizeSettings({ schemaVersion: 1 }).schemaVersion, 2)
})

test('applySettingsPatch: partial panorama patch merges without mutating, nested volume/keybinds still merge', () => {
  const base = freshSettings()
  const before = JSON.stringify(base)
  const a = applySettingsPatch(base, { renderScale: 0.8 })
  assert.equal(a.renderScale, 0.8)
  assert.equal(a.viewDistanceM, 1400)
  assert.equal(a.volume.master, base.volume.master)
  assert.equal(a.keybinds.map, base.keybinds.map)
  assert.equal(JSON.stringify(base), before, 'input is not mutated')
  const b = applySettingsPatch(a, { quality: 'high', volume: { master: 0.4 }, keybinds: { map: 'KeyN' } })
  assert.equal(b.renderScale, 0.8, 'prior field kept')
  assert.equal(b.quality, 'high')
  assert.equal(b.volume.master, 0.4)
  assert.equal(b.volume.music, base.volume.music, 'partial volume merge kept')
  assert.equal(b.keybinds.map, 'KeyN')
  assert.equal(applySettingsPatch(a, null).renderScale, 0.8)
  assert.deepEqual(applySettingsPatch(b, DEFAULT_SETTINGS), DEFAULT_SETTINGS)
})

test('SettingsService: panorama fields persist round-trip and corrupt records fall back', () => {
  const storage = mockStorage()
  const svc = new SettingsService(storage)
  assert.equal(svc.hasSaved(), false)
  const tuned = applySettingsPatch(DEFAULT_SETTINGS, {
    renderScale: 1.25, viewDistanceM: 900, landmarkLodDistanceM: 45, npcViewDistanceM: 60, showTimeWeatherHud: false,
  })
  svc.save(tuned)
  assert.equal(svc.hasSaved(), true)
  const raw = JSON.parse(storage.getItem(SETTINGS_STORAGE_KEY))
  assert.equal(raw.schemaVersion, 2)
  assert.equal(raw.renderScale, 1.25)
  assert.equal(raw.showTimeWeatherHud, false)
  assert.deepEqual(svc.load(), tuned)
  storage.setItem(SETTINGS_STORAGE_KEY, '{broken')
  assert.deepEqual(svc.load(), DEFAULT_SETTINGS)
  storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ schemaVersion: 1, fov: 1.3, viewMode: 'third' }))
  const migrated = svc.load()
  assert.equal(migrated.schemaVersion, 2)
  assert.equal(migrated.fov, 1.3)
  assert.deepEqual(pickPresetFields(migrated), pickPresetFields(DEFAULT_SETTINGS))
})

// ---------------------------------------------------------------------------
// settings control mapper + HUD class + formatters
// ---------------------------------------------------------------------------

test('settingsControlPatch: panorama controls map to typed settings patches', () => {
  assert.deepEqual(settingsControlPatch('settings-preset', 'cinematic'), qualityPresetPatch('cinematic'))
  assert.deepEqual(settingsControlPatch('settings-preset', 'performance'), qualityPresetPatch('performance'))
  assert.equal(settingsControlPatch('settings-preset', 'custom'), null)
  assert.equal(settingsControlPatch('settings-preset', 'nope'), null)
  assert.deepEqual(settingsControlPatch('settings-render-scale', '1.25'), { renderScale: 1.25 })
  assert.deepEqual(settingsControlPatch('settings-view-distance', '900'), { viewDistanceM: 900 })
  assert.deepEqual(settingsControlPatch('settings-lod-distance', '45'), { landmarkLodDistanceM: 45 })
  assert.deepEqual(settingsControlPatch('settings-npc-distance', '60'), { npcViewDistanceM: 60 })
  assert.deepEqual(settingsControlPatch('settings-twhud', false), { showTimeWeatherHud: false })
  assert.deepEqual(settingsControlPatch('settings-twhud', true), { showTimeWeatherHud: true })
  assert.equal(settingsControlPatch('settings-render-scale', ''), null)
  assert.equal(settingsControlPatch('settings-view-distance', 'abc'), null)
  assert.equal(settingsControlPatch('settings-lod-distance', ''), null)
  assert.equal(settingsControlPatch('settings-npc-distance', 'NaN'), null)
  for (const id of ['settings-preset', 'settings-render-scale', 'settings-view-distance', 'settings-lod-distance', 'settings-npc-distance', 'settings-twhud']) {
    assert.ok(PANEL_SRC.includes('id="' + id + '"'), 'settingsPanel.ts markup should contain #' + id)
  }
  // All old ids must still exist (existing e2e selectors).
  for (const id of ['settings-quality', 'settings-viewmode', 'settings-fov', 'settings-sensitivity', 'settings-inverty', 'settings-muted', 'settings-reduced-motion', 'settings-subtitle', 'settings-textsize', 'settings-highcontrast', 'settings-reset', 'settings-close', 'settings-effective', 'settings-quality-note']) {
    assert.ok(PANEL_SRC.includes('id="' + id + '"'), 'legacy #' + id + ' still present')
  }
  for (const bus of VOLUME_BUSES) assert.notEqual(settingsControlPatch('settings-vol-' + bus, '0.8'), null)
})

test('HUD visibility helper: hide class only when showTimeWeatherHud=false and not an a11y class', () => {
  assert.deepEqual(hudClassNames(DEFAULT_SETTINGS), [])
  assert.deepEqual(hudClassNames({ showTimeWeatherHud: true }), [])
  assert.deepEqual(hudClassNames({ showTimeWeatherHud: false }), [TIME_WEATHER_HUD_HIDDEN_CLASS])
  assert.equal(TIME_WEATHER_HUD_HIDDEN_CLASS, 'hud-no-timeweather')
  assert.deepEqual([...HUD_CLASS_NAMES], ['hud-no-timeweather'])
  assert.equal(ACCESSIBILITY_CLASS_NAMES.includes(TIME_WEATHER_HUD_HIDDEN_CLASS), false)
  assert.ok(SETTINGS_UI_CSS.includes('body.hud-no-timeweather #gp-twhud'))
  assert.ok(SETTINGS_UI_CSS.includes('.pano-tuning'))
  assert.ok(SETTINGS_UI_CSS.includes('.settings-index'))
})

test('time/weather/moonlight toggles: defaults true, strict-false sanitize, control patches, panel + app wiring', () => {
  for (const key of ['timeCycleEnabled', 'weatherEnabled', 'moonlightEnabled']) {
    assert.equal(DEFAULT_SETTINGS[key], true, key + ' default should be true')
    assert.equal(sanitizeSettings({ [key]: false })[key], false)
    assert.equal(sanitizeSettings({ [key]: 'false' })[key], true, key + ' only strict false disables')
    assert.equal(sanitizeSettings({ [key]: 0 })[key], true)
    assert.equal(sanitizeSettings({ [key]: null })[key], true)
  }
  assert.deepEqual(settingsControlPatch('settings-time-cycle', false), { timeCycleEnabled: false })
  assert.deepEqual(settingsControlPatch('settings-time-cycle', true), { timeCycleEnabled: true })
  assert.deepEqual(settingsControlPatch('settings-weather-enabled', false), { weatherEnabled: false })
  assert.deepEqual(settingsControlPatch('settings-moonlight', false), { moonlightEnabled: false })
  for (const id of ['settings-time-cycle', 'settings-weather-enabled', 'settings-moonlight']) {
    assert.ok(PANEL_SRC.includes('id="' + id + '"'), 'settingsPanel.ts markup should contain #' + id)
  }
  assert.ok(PANEL_SRC.includes('settings-timeweather-toggles'))
  assert.ok(SETTINGS_UI_CSS.includes('.ps-toggle-grid'))
  assert.ok(SETTINGS_SRC.includes('timeCycleEnabled: raw.timeCycleEnabled !== false'))
  assert.ok(SETTINGS_SRC.includes('weatherEnabled: raw.weatherEnabled !== false'))
  assert.ok(SETTINGS_SRC.includes('moonlightEnabled: raw.moonlightEnabled !== false'))
  // source-level wiring guards for the live toggles (real browser e2e covers the runtime path)
  for (const needle of ['applyTimeWeatherSettings', 'timeCyclePinned', 'weatherSettingForcedClear', 'setMoonlightEnabled', 'isMoonlightEnabled', 'TIME_CYCLE_PIN_HOUR']) {
    assert.ok(APP_SRC.includes(needle), 'app.ts should contain: ' + needle)
  }
  assert.ok(APP_SRC.includes('if (this.settings.timeCycleEnabled !== false) this.gameplay.tickTimeWeather(FIXED_DT)'))
  const off = applySettingsPatch(DEFAULT_SETTINGS, { timeCycleEnabled: false, weatherEnabled: false, moonlightEnabled: false })
  assert.equal(off.timeCycleEnabled, false)
  assert.equal(off.weatherEnabled, false)
  assert.equal(off.moonlightEnabled, false)
  assert.equal(deriveQualityPreset(off), 'balanced', 'experience toggles do not affect the quality preset')
  assert.deepEqual(applySettingsPatch(off, DEFAULT_SETTINGS), DEFAULT_SETTINGS)
  // persistence round-trip
  const storage = mockStorage()
  const svc = new SettingsService(storage)
  svc.save(off)
  const raw = JSON.parse(storage.getItem(SETTINGS_STORAGE_KEY))
  assert.equal(raw.timeCycleEnabled, false)
  assert.equal(raw.weatherEnabled, false)
  assert.equal(raw.moonlightEnabled, false)
  assert.equal(svc.load().timeCycleEnabled, false)
})

test('formatMeters + section index anchors are deterministic and unique', () => {
  assert.equal(formatMeters(1400), '1400 m')
  assert.equal(formatMeters(59.6), '60 m')
  assert.equal(formatMeters(0.4), '0 m')
  assert.equal(formatMeters(Number.NaN), '0 m')
  assert.equal(SETTINGS_SECTIONS.length, 7)
  assert.equal(new Set(SETTINGS_SECTIONS.map((s) => s.id)).size, 7)
  for (const s of SETTINGS_SECTIONS) assert.ok(PANEL_SRC.includes('id="' + s.id + '"'), 'section anchor #' + s.id + ' exists')
  assert.ok(PANEL_SRC.includes('data-settings-jump='))
  assert.ok(PANEL_SRC.includes('settings-preset-hint'))
  assert.ok(PANEL_SRC.includes('aria-valuetext'))
})

// ---------------------------------------------------------------------------
// render-scale math (quality.ts)
// ---------------------------------------------------------------------------

test('render-scale math: tier cap × renderScale = effective pixel ratio', () => {
  assert.equal(RENDER_SCALE_MIN, 0.5)
  assert.equal(RENDER_SCALE_MAX, 1.5)
  assert.equal(tierMaxDpr('high'), 1.5)
  assert.equal(tierMaxDpr('standard'), 1)
  assert.equal(computeBaseDpr('high', 2), 1.5)
  assert.equal(computeBaseDpr('high', 1), 1)
  assert.equal(computeBaseDpr('standard', 3), 1)
  assert.equal(computeBaseDpr('standard', 0.75), 0.75)
  assert.equal(computeBaseDpr('standard', NaN), 1)
  assert.deepEqual(renderScaleState('standard', 1, 1.25), { renderScale: 1.25, basePixelRatio: 1, effectivePixelRatio: 1.25, hardwareScaling: 0.8 })
  assert.deepEqual(renderScaleState('standard', 1, 0.7), { renderScale: 0.7, basePixelRatio: 1, effectivePixelRatio: 0.7, hardwareScaling: 1 / 0.7 })
  assert.deepEqual(renderScaleState('high', 2, 1), { renderScale: 1, basePixelRatio: 1.5, effectivePixelRatio: 1.5, hardwareScaling: 2 / 3 })
  assert.deepEqual(renderScaleState('high', 2, 1.5), { renderScale: 1.5, basePixelRatio: 1.5, effectivePixelRatio: 2.25, hardwareScaling: 4 / 9 })
  assert.equal(renderScaleState('standard', 1, 99).renderScale, 1.5)
  assert.equal(renderScaleState('standard', 1, 0.01).renderScale, 0.5)
  assert.equal(renderScaleState('standard', 1, 0).renderScale, 1)
  assert.equal(renderScaleState('standard', 1, NaN).renderScale, 1)
  assert.equal(clampRenderScale('1.25'), 1.25)
})

test('applyRenderScale: sets hardware scaling then resize, returns the applied state', () => {
  const calls = []
  const target = { setHardwareScalingLevel: (v) => calls.push(['scale', v]), resize: () => calls.push(['resize']) }
  const state = applyRenderScale(target, 'standard', 1, 1.25)
  assert.deepEqual(state, { renderScale: 1.25, basePixelRatio: 1, effectivePixelRatio: 1.25, hardwareScaling: 0.8 })
  assert.deepEqual(calls, [['scale', 0.8], ['resize']])
  const highCalls = []
  const highTarget = { setHardwareScalingLevel: (v) => highCalls.push(v), resize: () => {} }
  applyRenderScale(highTarget, 'high', 2, 1.5)
  assert.deepEqual(highCalls, [4 / 9])
})

// ---------------------------------------------------------------------------
// source-level wiring guards (real browser e2e covers the runtime path)
// ---------------------------------------------------------------------------

test('wiring: every panorama control is applied immediately (render scale / far clip / LOD / NPC / HUD)', () => {
  const appNeedles = [
    'createRenderer(this.canvas, qualityRequest, this.settings.renderScale)',
    'this.camera.maxZ = this.settings.viewDistanceM',
    'this.camera.maxZ = s.viewDistanceM',
    'applyRenderScale(this.engine, this.quality.tier, this.quality.devicePixelRatio, this.settings.renderScale)',
    'this.landmarkRuntime.setLod0DistanceM(this.settings.landmarkLodDistanceM)',
    'this.npcPopulation.setViewDistance(this.settings.npcViewDistanceM)',
    'this.npcPopulation.resetLod()',
    'this.syncNpcPopulation(true)',
    'applyHudVisibilitySettings',
    'hudClassNames(this.settings)',
    'this.settings.landmarkLodDistanceM, hysteresisM: 4',
    'viewDistanceM: this.settings.npcViewDistanceM',
    'qualityPreset: deriveQualityPreset(s)',
    'effectivePixelRatio: this.quality?.effectivePixelRatio ?? 0',
    'landmarkLodDistanceM: this.landmarkRuntime ? this.landmarkRuntime.lod0DistanceM : null',
    'npcViewDistanceM: this.npcPopulation ? this.npcPopulation.viewDistanceM : null',
    'timeWeatherHudVisible: this.timeWeatherHudVisible()',
    'panoLiveLine: this.panoLiveLine()',
    'applyHudVisibilitySettings()',
  ]
  for (const n of appNeedles) assert.ok(APP_SRC.includes(n), 'app.ts should contain: ' + n)
  assert.ok(LANDMARK_SRC.includes('setLod0DistanceM(distanceM: number): number'), 'landmark runtime exposes setLod0DistanceM')
  assert.ok(LANDMARK_SRC.includes('get lod0DistanceM(): number'), 'landmark runtime keeps a readable lod0DistanceM getter')
  assert.ok(LANDMARK_SRC.includes('this.lastCamera) this.updateCamera(this.lastCamera)'), 'threshold change re-classifies immediately')
  assert.ok(QUALITY_SRC.includes('export function applyRenderScale('), 'quality.ts exports applyRenderScale')
  assert.ok(QUALITY_SRC.includes('export function renderScaleState('), 'quality.ts exports renderScaleState')
  assert.ok(PANEL_SRC.includes('deriveQualityPreset(settings)'), 'panel derives the active preset')
  assert.ok(PANEL_SRC.includes('qualityPresetPatch(String(raw))'), 'panel preset select maps through qualityPresetPatch')
  assert.ok(PANEL_SRC.includes('onDialogKeyDown'), 'dialog keeps an aria-modal Tab focus trap')
  assert.ok(PANEL_SRC.includes('previouslyFocused'), 'focus restoration is wired')
  assert.ok(SETTINGS_SRC.includes('export const QUALITY_PRESETS'), 'settings.ts owns the preset list')
})

test('compat: legacy setting control ids and schemaVersion stay intact', () => {
  assert.equal(SETTINGS_SCHEMA_VERSION, 2)
  assert.ok(PANEL_SRC.includes('settings-keybind-'))
  assert.ok(PANEL_SRC.includes('settings-keybinds-reset'))
  assert.ok(PANEL_SRC.includes('settings-save-btn'))
  assert.ok(APP_SRC.includes('this.settingsService.save(this.settings)'))
  assert.ok(APP_SRC.includes('applySettingsPatch(this.settings, patch)'))
  assert.ok(APP_SRC.includes("this.input.sensitivity = 0.0022 * s.sensitivity"))
  assert.ok(APP_SRC.includes('this.camera.fov = s.fov'))
})
