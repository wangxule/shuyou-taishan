/**
 * C photo mode + settings/pause unit tests (task-66).
 * Pure logic: extended GameSettings/sanitize/migration, settings control patch mapping,
 * PhotoController look/zoom/dolly/reset/capture, and a source-level wiring guard.
 * Run: node --experimental-strip-types --test tests/unit/cPhotoSettings.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_SETTINGS, DEFAULT_VOLUME_SETTINGS, SETTINGS_SCHEMA_VERSION, SETTINGS_STORAGE_KEY,
  freshSettings, sanitizeSettings, sanitizeVolumeSettings, applySettingsPatch,
  accessibilityClassNames, ACCESSIBILITY_CLASS_NAMES, SettingsService,
} from '../../src/core/settings.ts'
import {
  PhotoController, PHOTO_FOV_MIN, PHOTO_FOV_MAX, PHOTO_PITCH_LIMIT, PHOTO_MOVE_RADIUS,
  PHOTO_MAX_SHOTS, PHOTO_ARROW_YAW, clampPhotoFov, clampPhotoPitch, photoShotFilename,
  photoShotBytes, photoShotMeta, isPhotoDataUrl,
} from '../../src/ui/photoMode.ts'
import {
  settingsControlPatch, formatFovDegrees, formatPercent, VOLUME_BUSES, VOLUME_LABELS,
} from '../../src/ui/settingsPanel.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const APP_SRC = readFileSync(resolve(ROOT, 'src/game/app.ts'), 'utf8')
const INPUT_SRC = readFileSync(resolve(ROOT, 'src/game/input.ts'), 'utf8')
const PANEL_SRC = readFileSync(resolve(ROOT, 'src/ui/settingsPanel.ts'), 'utf8')
const PHOTO_SRC = readFileSync(resolve(ROOT, 'src/ui/photoMode.ts'), 'utf8')

const PNG = 'data:image/png;base64,' + 'A'.repeat(120)

function mockStorage(initial = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)) },
    removeItem: (k) => data.delete(k),
  }
}

// ---------------------------------------------------------------------------
// GameSettings schema / sanitize / migration
// ---------------------------------------------------------------------------

test('settings: defaults are schema v2 with volume + accessibility + invertY', () => {
  assert.equal(SETTINGS_SCHEMA_VERSION, 2)
  assert.equal(DEFAULT_SETTINGS.schemaVersion, 2)
  assert.equal(DEFAULT_SETTINGS.sensitivity, 1)
  assert.equal(DEFAULT_SETTINGS.fov, 1.18)
  assert.equal(DEFAULT_SETTINGS.viewMode, 'first')
  assert.equal(DEFAULT_SETTINGS.invertY, false)
  assert.equal(DEFAULT_SETTINGS.reducedMotion, false)
  assert.equal(DEFAULT_SETTINGS.showSubtitle, true)
  assert.equal(DEFAULT_SETTINGS.textSize, 'normal')
  assert.equal(DEFAULT_SETTINGS.highContrast, false)
  assert.equal(DEFAULT_SETTINGS.quality, 'auto')
  assert.deepEqual(DEFAULT_SETTINGS.volume, { ...DEFAULT_VOLUME_SETTINGS })
  assert.deepEqual(sanitizeSettings(undefined), DEFAULT_SETTINGS)
  assert.deepEqual(sanitizeSettings({}), DEFAULT_SETTINGS)
  assert.deepEqual(sanitizeSettings('garbage'), DEFAULT_SETTINGS)
})

test('settings: freshSettings returns an independent nested volume object', () => {
  const a = freshSettings()
  const b = freshSettings()
  assert.notEqual(a.volume, b.volume)
  assert.notEqual(a.volume, DEFAULT_SETTINGS.volume)
  a.volume.master = 0.01
  assert.equal(b.volume.master, DEFAULT_VOLUME_SETTINGS.master)
  assert.equal(DEFAULT_SETTINGS.volume.master, DEFAULT_VOLUME_SETTINGS.master)
})

test('settings: v1 records migrate field-by-field, filling the new defaults', () => {
  const v1 = { schemaVersion: 1, sensitivity: 1.75, fov: 1.3, viewMode: 'third', reducedMotion: true, showSubtitle: false, quality: 'high' }
  const got = sanitizeSettings(v1)
  assert.equal(got.schemaVersion, 2)
  assert.equal(got.sensitivity, 1.75)
  assert.equal(got.fov, 1.3)
  assert.equal(got.viewMode, 'third')
  assert.equal(got.reducedMotion, true)
  assert.equal(got.showSubtitle, false)
  assert.equal(got.quality, 'high')
  // New in v2: defaults are filled in, not inherited from garbage.
  assert.equal(got.invertY, false)
  assert.equal(got.textSize, 'normal')
  assert.equal(got.highContrast, false)
  assert.deepEqual(got.volume, { ...DEFAULT_VOLUME_SETTINGS })
})

test('settings: sanitize clamps numbers and rejects invalid enums/flags', () => {
  const low = sanitizeSettings({ sensitivity: -5, fov: 0.01, viewMode: 'orbital', quality: 'ultra', textSize: 'huge', volume: {} })
  assert.equal(low.sensitivity, 0.2)
  assert.equal(low.fov, 0.7)
  assert.equal(low.viewMode, 'first')
  assert.equal(low.quality, 'auto')
  assert.equal(low.textSize, 'normal')
  const high = sanitizeSettings({ sensitivity: 99, fov: 9, viewMode: 'third', quality: 'standard', textSize: 'large' })
  assert.equal(high.sensitivity, 3)
  assert.equal(high.fov, 1.5)
  assert.equal(high.viewMode, 'third')
  assert.equal(high.quality, 'standard')
  assert.equal(high.textSize, 'large')
  // Flag fields accept only literal true / false.
  const flags = sanitizeSettings({ invertY: 'yes', reducedMotion: 1, highContrast: 'true', showSubtitle: 0 })
  assert.equal(flags.invertY, false)
  assert.equal(flags.reducedMotion, false)
  assert.equal(flags.highContrast, false)
  assert.equal(flags.showSubtitle, true)
  assert.equal(sanitizeSettings({ showSubtitle: false }).showSubtitle, false)
  // Zero sensitivity/fov fall back to defaults (same as the v1 sanitize contract).
  assert.equal(sanitizeSettings({ sensitivity: 0, fov: 0 }).sensitivity, 1)
  assert.equal(sanitizeSettings({ sensitivity: 0, fov: 0 }).fov, 1.18)
})

test('settings: volume sanitize keeps 0 valid, clamps 0..1, fills defaults, muted literal', () => {
  assert.deepEqual(sanitizeVolumeSettings(null), { ...DEFAULT_VOLUME_SETTINGS })
  const zero = sanitizeVolumeSettings({ master: 0, music: 0, ambience: 0, sfx: 0, voice: 0, ui: 0, muted: true })
  assert.equal(zero.master, 0)
  assert.equal(zero.music, 0)
  assert.equal(zero.ui, 0)
  assert.equal(zero.muted, true)
  const clamped = sanitizeVolumeSettings({ master: -1, music: 5, ambience: 0.33, sfx: NaN, voice: 'loud', ui: undefined, muted: 'true' })
  assert.equal(clamped.master, 0)
  assert.equal(clamped.music, 1)
  assert.equal(clamped.ambience, 0.33)
  assert.equal(clamped.sfx, DEFAULT_VOLUME_SETTINGS.sfx)
  assert.equal(clamped.voice, DEFAULT_VOLUME_SETTINGS.voice)
  assert.equal(clamped.ui, DEFAULT_VOLUME_SETTINGS.ui)
  assert.equal(clamped.muted, false)
})

test('settings: applySettingsPatch merges partial volume and never mutates the input', () => {
  const base = freshSettings()
  const patched = applySettingsPatch(base, { sensitivity: 2.5, volume: { master: 0.42 } })
  assert.equal(patched.sensitivity, 2.5)
  assert.equal(patched.volume.master, 0.42)
  assert.equal(patched.volume.music, DEFAULT_SETTINGS.volume.music)
  assert.equal(base.sensitivity, 1)
  assert.equal(base.volume.master, DEFAULT_SETTINGS.volume.master)
  const muted = applySettingsPatch(patched, { volume: { muted: true } })
  assert.equal(muted.volume.muted, true)
  assert.equal(muted.volume.master, 0.42)
  original: {
    const reset = applySettingsPatch(patched, DEFAULT_SETTINGS)
    assert.deepEqual(reset, DEFAULT_SETTINGS)
  }
  assert.deepEqual(applySettingsPatch(patched, null), sanitizeSettings(patched))
  assert.deepEqual(applySettingsPatch(patched, undefined), sanitizeSettings(patched))
  // Out-of-range patch values are clamped by the sanitizer.
  assert.equal(applySettingsPatch(base, { fov: 99 }).fov, 1.5)
  assert.equal(applySettingsPatch(base, { sensitivity: 0.01 }).sensitivity, 0.2)
  assert.equal(applySettingsPatch(base, { volume: { sfx: 3 } }).volume.sfx, 1)
})

test('settings: accessibilityClassNames maps the four a11y flags', () => {
  assert.deepEqual(accessibilityClassNames(DEFAULT_SETTINGS), [])
  assert.deepEqual(accessibilityClassNames({ ...DEFAULT_SETTINGS, reducedMotion: true }), ['a11y-reduced-motion'])
  assert.deepEqual(accessibilityClassNames({ ...DEFAULT_SETTINGS, highContrast: true }), ['a11y-high-contrast'])
  assert.deepEqual(accessibilityClassNames({ ...DEFAULT_SETTINGS, textSize: 'large' }), ['a11y-text-large'])
  assert.deepEqual(accessibilityClassNames({ ...DEFAULT_SETTINGS, showSubtitle: false }), ['a11y-no-subtitle'])
  assert.deepEqual(
    accessibilityClassNames({ reducedMotion: true, highContrast: true, textSize: 'large', showSubtitle: false }),
    ['a11y-reduced-motion', 'a11y-high-contrast', 'a11y-text-large', 'a11y-no-subtitle'],
  )
  assert.deepEqual(ACCESSIBILITY_CLASS_NAMES, ['a11y-reduced-motion', 'a11y-high-contrast', 'a11y-text-large', 'a11y-no-subtitle'])
})

test('settings: SettingsService round-trips v2, tolerates corrupt/legacy storage', () => {
  const storage = mockStorage()
  const svc = new SettingsService(storage)
  assert.equal(svc.hasSaved(), false)
  assert.deepEqual(svc.load(), DEFAULT_SETTINGS)
  svc.save({ ...DEFAULT_SETTINGS, sensitivity: 2.25, viewMode: 'third', textSize: 'large', volume: { ...DEFAULT_SETTINGS.volume, master: 0.25, muted: true } })
  assert.equal(svc.hasSaved(), true)
  const raw = JSON.parse(storage.getItem(SETTINGS_STORAGE_KEY))
  assert.equal(raw.schemaVersion, 2)
  assert.equal(raw.volume.master, 0.25)
  const got = new SettingsService(storage).load()
  assert.equal(got.sensitivity, 2.25)
  assert.equal(got.viewMode, 'third')
  assert.equal(got.textSize, 'large')
  assert.equal(got.volume.master, 0.25)
  assert.equal(got.volume.muted, true)
  assert.equal(got.volume.music, DEFAULT_SETTINGS.volume.music)
  // Corrupt JSON → defaults; legacy v1 raw → migrated.
  const corrupt = mockStorage({ [SETTINGS_STORAGE_KEY]: '{not json' })
  assert.deepEqual(new SettingsService(corrupt).load(), DEFAULT_SETTINGS)
  const legacy = mockStorage({ [SETTINGS_STORAGE_KEY]: JSON.stringify({ schemaVersion: 1, sensitivity: 2, viewMode: 'third' }) })
  const migrated = new SettingsService(legacy).load()
  assert.equal(migrated.schemaVersion, 2)
  assert.equal(migrated.sensitivity, 2)
  assert.equal(migrated.viewMode, 'third')
  assert.deepEqual(migrated.volume, { ...DEFAULT_VOLUME_SETTINGS })
  // No storage / throwing storage never throws.
  assert.deepEqual(new SettingsService(null).load(), DEFAULT_SETTINGS)
  const throwing = { getItem() { throw new Error('denied') }, setItem() { throw new Error('denied') } }
  assert.deepEqual(new SettingsService(throwing).load(), DEFAULT_SETTINGS)
  assert.doesNotThrow(() => new SettingsService(throwing).save(DEFAULT_SETTINGS))
  assert.equal(new SettingsService(throwing).hasSaved(), false)
})

// ---------------------------------------------------------------------------
// Settings panel control mapping (pure part used by the DOM adapter)
// ---------------------------------------------------------------------------

test('settings: every panel control id maps to a typed SettingsPatch', () => {
  assert.deepEqual(settingsControlPatch('settings-quality', 'standard'), { quality: 'standard' })
  assert.deepEqual(settingsControlPatch('settings-quality', 'high'), { quality: 'high' })
  assert.deepEqual(settingsControlPatch('settings-quality', 'weird'), { quality: 'auto' })
  assert.deepEqual(settingsControlPatch('settings-viewmode', 'third'), { viewMode: 'third' })
  assert.deepEqual(settingsControlPatch('settings-viewmode', 'first'), { viewMode: 'first' })
  assert.deepEqual(settingsControlPatch('settings-fov', '1.35'), { fov: 1.35 })
  assert.deepEqual(settingsControlPatch('settings-sensitivity', '2.5'), { sensitivity: 2.5 })
  assert.deepEqual(settingsControlPatch('settings-inverty', true), { invertY: true })
  assert.deepEqual(settingsControlPatch('settings-inverty', false), { invertY: false })
  assert.deepEqual(settingsControlPatch('settings-muted', true), { volume: { muted: true } })
  assert.deepEqual(settingsControlPatch('settings-reduced-motion', true), { reducedMotion: true })
  assert.deepEqual(settingsControlPatch('settings-subtitle', false), { showSubtitle: false })
  assert.deepEqual(settingsControlPatch('settings-textsize', 'large'), { textSize: 'large' })
  assert.deepEqual(settingsControlPatch('settings-textsize', 'nope'), { textSize: 'normal' })
  assert.deepEqual(settingsControlPatch('settings-highcontrast', true), { highContrast: true })
  for (const bus of VOLUME_BUSES) {
    assert.deepEqual(settingsControlPatch('settings-vol-' + bus, '0.42'), { volume: { [bus]: 0.42 } })
    assert.equal(typeof VOLUME_LABELS[bus], 'string')
  }
  assert.equal(settingsControlPatch('settings-vol-nope', '0.4'), null)
  assert.equal(settingsControlPatch('settings-fov', 'abc'), null)
  assert.equal(settingsControlPatch('settings-sensitivity', ''), null)
  assert.equal(settingsControlPatch('settings-unknown', '1'), null)
  // The markup the panel builds uses exactly the ids the mapper knows.
  for (const id of ['settings-quality', 'settings-viewmode', 'settings-fov', 'settings-sensitivity', 'settings-inverty', 'settings-muted', 'settings-reduced-motion', 'settings-subtitle', 'settings-textsize', 'settings-highcontrast']) {
    assert.ok(PANEL_SRC.includes('id="' + id + '"'), 'settingsPanel.ts markup should contain #' + id)
    assert.notEqual(settingsControlPatch(id, id === 'settings-fov' || id === 'settings-sensitivity' ? '0.8' : id === 'settings-quality' ? 'auto' : id === 'settings-viewmode' ? 'first' : id === 'settings-textsize' ? 'normal' : true), null, 'mapper should know #' + id)
  }
  // Volume rows are generated from VOLUME_BUSES at mount time.
  assert.ok(PANEL_SRC.includes('settings-vol-') && PANEL_SRC.includes('settings-vol-' + "' + bus + '") , 'volume range controls are generated per bus')
  for (const bus of VOLUME_BUSES) {
    assert.notEqual(settingsControlPatch('settings-vol-' + bus, '0.8'), null, 'mapper should know volume bus ' + bus)
  }
  assert.ok(PANEL_SRC.includes('VOLUME_BUSES.map('), 'volume rows should be built from VOLUME_BUSES')
})

test('settings: formatters are deterministic', () => {
  assert.equal(formatFovDegrees(1.18), '68°')
  assert.equal(formatFovDegrees(0.7), '40°')
  assert.equal(formatFovDegrees(1.5), '86°')
  assert.equal(formatFovDegrees(NaN), '0°')
  assert.equal(formatPercent(0.8), '80%')
  assert.equal(formatPercent(0), '0%')
  assert.equal(formatPercent(1), '100%')
  assert.equal(formatPercent(NaN), '0%')
})

// ---------------------------------------------------------------------------
// PhotoController
// ---------------------------------------------------------------------------

function enter(overrides = {}) {
  const c = new PhotoController()
  c.enter({ yaw: 1.2, pitch: -0.05, fov: 1.18, position: { x: 10, y: 3, z: -4 }, ...overrides })
  return c
}

test('photo: enter seeds the view from the current camera and keeps copies', () => {
  const c = new PhotoController()
  assert.equal(c.active, false)
  assert.equal(c.view().active, false)
  assert.equal(c.view().shots, 0)
  const pos = { x: 10, y: 3, z: -4 }
  const v = c.enter({ yaw: 1.2, pitch: -0.05, fov: 1.18, position: pos })
  pos.x = 999
  assert.equal(c.active, true)
  assert.equal(v.active, true)
  assert.equal(v.yaw, 1.2)
  assert.equal(v.pitch, -0.05)
  assert.equal(v.fov, 1.18)
  assert.equal(v.zoom, 1)
  assert.deepEqual(v.anchor, { x: 10, y: 3, z: -4 })
  assert.deepEqual(v.position, { x: 10, y: 3, z: -4 })
  assert.equal(v.lastShot, null)
  // Out-of-range seeds are clamped on entry.
  const c2 = new PhotoController()
  const v2 = c2.enter({ yaw: 0, pitch: 9, fov: 99, position: { x: 0, y: 0, z: 0 } })
  assert.equal(v2.pitch, PHOTO_PITCH_LIMIT)
  assert.equal(v2.fov, PHOTO_FOV_MAX)
  assert.equal(c.exit(), true)
  assert.equal(c.exit(), false)
  assert.equal(c.view().active, false)
})

test('photo: look / nudge / setView follow the app yaw-pitch convention and clamp pitch', () => {
  const c = enter({ yaw: 0, pitch: 0 })
  c.look(10, 0)
  assert.ok(Math.abs(c.view().yaw - (-10 * 0.0028)) < 1e-6, 'mouse right → yaw decreases')
  c.look(0, 100)
  assert.ok(c.view().pitch < 0, 'mouse down → look down')
  c.look(0, -100000)
  assert.equal(c.view().pitch, PHOTO_PITCH_LIMIT)
  c.look(0, 100000)
  assert.equal(c.view().pitch, -PHOTO_PITCH_LIMIT)
  const yawBefore = c.view().yaw
  c.nudgeYaw(PHOTO_ARROW_YAW)
  assert.ok(c.view().yaw > yawBefore)
  c.nudgePitch(0.2)
  assert.ok(Math.abs(c.view().pitch - (-PHOTO_PITCH_LIMIT + 0.2)) < 1e-3)
  c.setView(NaN, 0.2)
  assert.ok(Number.isFinite(c.view().yaw))
  c.setView(2.5, 0.1)
  assert.equal(c.view().yaw, 2.5)
  assert.equal(c.view().pitch, 0.1)
  // Inactive controller ignores look.
  c.exit()
  const before = c.view()
  c.look(100, 100)
  assert.equal(c.view().yaw, before.yaw)
})

test('photo: zoom narrows/widens fov, clamps and reports relative zoom; reset restores the seed', () => {
  const c = enter({ yaw: 1.2, pitch: 0.1, fov: 1.18 })
  c.zoomBy(-300)
  assert.ok(c.view().fov < 1.18)
  assert.ok(c.view().zoom > 1)
  assert.equal(c.view().yaw, 1.2, 'zoom does not change aim')
  c.zoomBy(-100000)
  assert.equal(c.view().fov, PHOTO_FOV_MIN)
  c.zoomBy(100000)
  assert.equal(c.view().fov, PHOTO_FOV_MAX)
  assert.equal(clampPhotoFov(0), PHOTO_FOV_MIN)
  assert.equal(clampPhotoFov(NaN), 1.18)
  assert.equal(clampPhotoPitch(99), PHOTO_PITCH_LIMIT)
  c.setView(2.0, 0.3)
  c.zoomBy(-200)
  c.dolly(1, 0)
  assert.notDeepEqual(c.view().position, c.view().anchor)
  c.resetView()
  assert.equal(c.view().yaw, 1.2)
  assert.equal(c.view().pitch, 0.1)
  assert.equal(c.view().fov, 1.18)
  assert.equal(c.view().zoom, 1)
  assert.deepEqual(c.view().position, c.view().anchor)
})

test('photo: dolly moves along yaw, strafes on camera-right, clamps to the anchor range', () => {
  const c = enter({ yaw: 0, pitch: 0, position: { x: 0, y: 5, z: 0 } })
  c.dolly(1, 0) // forward = +Z at yaw 0
  assert.ok(Math.abs(c.view().position.z - 1) < 1e-9)
  assert.ok(Math.abs(c.view().position.x) < 1e-9)
  c.dolly(0, 1) // right = -X at yaw 0
  assert.ok(Math.abs(c.view().position.x + 1) < 1e-9)
  c.dolly(100, 0)
  const p = c.view().position
  assert.ok(Math.abs(Math.hypot(p.x - 0, p.z - 0) - PHOTO_MOVE_RADIUS) < 1e-9, 'dolly clamps to radius')
  assert.equal(c.view().position.y, 5, 'dolly keeps eye height')
  c.resetView()
  assert.deepEqual(c.view().position, { x: 0, y: 5, z: 0 })
  // At yaw = PI/2 forward is +X.
  const c2 = enter({ yaw: Math.PI / 2, pitch: 0, position: { x: 0, y: 0, z: 0 } })
  c2.dolly(1, 0)
  assert.ok(Math.abs(c2.view().position.x - 1) < 1e-9)
  assert.ok(Math.abs(c2.view().position.z) < 1e-9)
  // Inactive dolly is a no-op.
  c2.exit()
  c2.dolly(1, 0)
  assert.ok(Math.abs(c2.view().position.x - 1) < 1e-9)
})

test('photo: addShot validates data URLs, stores metadata, caps at PHOTO_MAX_SHOTS', () => {
  const c = new PhotoController()
  assert.equal(c.addShot(PNG, 640, 400), null, 'cannot capture outside photo mode')
  c.enter({ yaw: 0.5, pitch: -0.2, fov: 1.0, position: { x: 0, y: 1, z: 0 } })
  assert.equal(isPhotoDataUrl(PNG), true)
  assert.equal(isPhotoDataUrl('data:image/png;base64,short'), false)
  assert.equal(isPhotoDataUrl('https://example.com/x.png'), false)
  assert.equal(isPhotoDataUrl(null), false)
  assert.equal(isPhotoDataUrl('data:text/plain;base64,' + 'A'.repeat(100)), false)
  assert.equal(c.addShot('not-a-data-url', 640, 400), null)
  assert.equal(c.addShot(PNG, 0, 400), null)
  assert.equal(c.addShot(PNG, 640, NaN), null)
  const first = c.addShot(PNG, 640, 400)
  assert.ok(first)
  assert.equal(first.id, 1)
  assert.equal(first.width, 640)
  assert.equal(first.height, 400)
  assert.equal(first.bytes, photoShotBytes(PNG))
  assert.ok(first.bytes > 0)
  assert.equal(first.yaw, 0.5)
  assert.equal(first.pitch, -0.2)
  assert.equal(first.fov, 1)
  assert.equal(first.fileName, photoShotFilename(1, first.takenAt))
  assert.ok(/^shuyou-taishan-photo-001-\d+\.png$/.test(first.fileName))
  const meta = photoShotMeta(first)
  assert.equal('dataUrl' in meta, false)
  assert.equal(meta.id, 1)
  const second = c.addShot(PNG, 800, 600)
  assert.equal(second.id, 2)
  assert.equal(c.view().shots, 2)
  assert.equal(c.view().lastShot.id, 2)
  assert.equal('dataUrl' in c.view().lastShot, false)
  assert.equal(c.findShot(1).id, 1)
  assert.equal(c.findShot(999), null)
  // Fill to the cap: the oldest shot is dropped, newest retained.
  for (let i = 0; i < PHOTO_MAX_SHOTS + 3; i++) c.addShot(PNG, 100, 100)
  assert.equal(c.view().shots, PHOTO_MAX_SHOTS)
  assert.equal(c.shots.length, PHOTO_MAX_SHOTS)
  assert.equal(c.shots[0].id, c.view().lastShot.id - PHOTO_MAX_SHOTS + 1)
  assert.equal(c.findShot(1), null)
  // Exit keeps the album; re-enter still shows the same count.
  c.exit()
  assert.equal(c.view().shots, PHOTO_MAX_SHOTS)
  c.enter({ yaw: 0, pitch: 0, fov: 1.18, position: { x: 0, y: 0, z: 0 } })
  assert.equal(c.view().shots, PHOTO_MAX_SHOTS)
})

test('photo: helpers handle numeric edges', () => {
  assert.equal(clampPhotoFov(0.5), 0.5)
  assert.equal(photoShotBytes('data:image/png;base64,' + 'A'.repeat(8)), 6)
  assert.equal(photoShotBytes('no-comma'), 0)
  assert.equal(photoShotFilename(7, 1000), 'shuyou-taishan-photo-007-1000.png')
  assert.equal(photoShotFilename(0, 0), 'shuyou-taishan-photo-001-0.png')
})

// ---------------------------------------------------------------------------
// Source-level wiring guard (the browser e2e covers the real path)
// ---------------------------------------------------------------------------

test('wiring: app routes photo/pause/settings through GameRoot + real canvas capture', () => {
  const needles = [
    "this.gameRoot.transition('photo')",
    "this.gameRoot.transition('paused')",
    "this.gameRoot.transition('playing')",
    "document.body.classList.toggle('photo-mode'",
    "document.body.classList.toggle('is-paused'",
    "this.canvas.toDataURL('image/png')",
    "this.scene.render()",
    "if (this.gameRoot.state === 'photo') this.applyPhotoCamera()",
    "private handlePhotoKey(code: string): boolean",
    "if (code === 'KeyP') { this.photoEnter(); return }",
    "if (code === 'Escape') { this.enterPause(); return }",
    "if (code === 'Escape') this.resumeFromPause()",
    "this.photoUi?.show(this.photoController.view())",
    "this.photoUi?.hide()",
    "private applyAccessibilityClasses(): void",
    "this.input.sensitivity = 0.0022 * s.sensitivity",
    "this.input.invertY = s.invertY",
    "this.camera.fov = s.fov",
    "this.audioBus.setVolumes({ ...this.settings.volume })",
    "this.settingsService.save(this.settings)",
    "applySettingsPatch(this.settings, patch)",
    "photo: () => this.photoView()",
    "photoCapture: () => this.photoCapture()",
    "settings: () => this.settingsDebug()",
    "settingsUpdate: (patch) => this.settingsUpdate(patch)",
  ]
  for (const n of needles) assert.ok(APP_SRC.includes(n), 'app.ts should contain: ' + n)
  // PhotoController itself never reads the DOM/canvas: capture is app-owned.
  assert.ok(!PHOTO_SRC.split('export class PhotoController')[1].split('// DOM overlay')[0].includes('document.'), 'PhotoController must stay DOM-free')
  // Input invertY is a real branch in the mouse handler.
  assert.ok(INPUT_SRC.includes('public invertY = false'))
  assert.ok(INPUT_SRC.includes('this.invertY ? 1 : -1'))
  // Panel + pause markup ids the e2e selects on.
  for (const id of ['settings-layer', 'settings-close', 'settings-reset', 'settings-effective', 'settings-quality-note', 'settings-open-btn', 'settings-title-btn', 'photo-open-btn', 'pause-layer', 'pause-resume-btn', 'pause-settings-btn', 'pause-save-btn', 'pause-progress', 'pause-save-note']) {
    assert.ok(PANEL_SRC.includes('id="' + id + '"') || PANEL_SRC.includes("'" + id + "'") || PANEL_SRC.includes('"' + id + '"'), 'settingsPanel.ts should reference #' + id)
  }
  for (const id of ['photo-layer', 'photo-capture', 'photo-exit', 'photo-download', 'photo-reset', 'photo-count', 'photo-preview', 'photo-yaw', 'photo-pitch', 'photo-fov', 'photo-zoom', 'photo-pos', 'photo-status']) {
    assert.ok(PHOTO_SRC.includes("'" + id + "'"), 'photoMode.ts should reference #' + id)
  }
  assert.ok(PANEL_SRC.includes('body.a11y-high-contrast'))
  assert.ok(PANEL_SRC.includes('body.a11y-reduced-motion'))
  assert.ok(PANEL_SRC.includes('body.a11y-text-large'))
  assert.ok(PANEL_SRC.includes('body.is-paused #hud-root'))
  assert.ok(PHOTO_SRC.includes('body.photo-mode #hud-root, body.photo-mode #gameplay-root'))
})
