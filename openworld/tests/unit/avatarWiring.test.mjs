/**
 * Panorama P1 avatar → app wiring unit tests (task-96).
 *
 * Pure visibility rule (shouldShowAvatar) + static source guards that app.ts actually wires
 * the avatar into init / per-fixed-tick update / visibility / debug API / dispose.
 * The real-browser proof is tests/avatar-app-e2e.mjs (52 checks + screenshots).
 *
 * Run with: node --experimental-strip-types --test tests/unit/avatarWiring.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { shouldShowAvatar } from '../../src/game/avatarVisual.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const app = readFileSync(resolve(ROOT, 'src/game/app.ts'), 'utf8')
const avatarSrc = readFileSync(resolve(ROOT, 'src/game/avatarVisual.ts'), 'utf8')

test('avatar visibility rule: third person only; photo free-camera and tour cameras hide it', () => {
  assert.equal(shouldShowAvatar({ cameraMode: 'third' }), true)
  assert.equal(shouldShowAvatar({ cameraMode: 'first' }), false)
  assert.equal(shouldShowAvatar({ cameraMode: 'third', photoActive: true }), false)
  assert.equal(shouldShowAvatar({ cameraMode: 'third', tourCameraOwned: true }), false)
  assert.equal(shouldShowAvatar({ cameraMode: 'third', photoActive: false, tourCameraOwned: false }), true)
  assert.equal(shouldShowAvatar({ cameraMode: 'first', photoActive: false, tourCameraOwned: false }), false)
  assert.equal(shouldShowAvatar({ cameraMode: 'first', photoActive: true, tourCameraOwned: true }), false)
})

test('avatar wiring: app.ts imports the module and loads it before ready', () => {
  for (const needle of [
    "import { loadAvatarVisual, shouldShowAvatar, type AvatarVisual, type AvatarVisualSnapshot, type FootIKSnapshot } from './avatarVisual'",
    'await this.initAvatar()',
    'private avatarVisual: AvatarVisual | null = null',
    'loadAvatarVisual(this.scene, { visible: false, footIK: this.footIKEnabled })',
    "this.avatarLoadState = 'ready'",
  ]) assert.ok(app.includes(needle), 'app.ts should contain ' + needle)
  assert.ok(app.indexOf('await this.initAvatar()') > 0, 'initAvatar call is present')
  assert.ok(app.indexOf('await this.initAvatar()') < app.indexOf('this.ready = true'), 'avatar loads before ready')
})

test('avatar wiring: updateFromPlayer runs once per fixed tick (fixedTick + simulateTicks) and dt=0 snaps', () => {
  assert.equal((app.match(/this\.updateAvatarFromSnapshot\(FIXED_DT\)/g) || []).length, 2, 'fixedTick + simulateTicks')
  assert.ok((app.match(/this\.updateAvatarFromSnapshot\(0\)/g) || []).length >= 4, 'reset/teleport/setView snaps')
  // W38: updateFromPlayer additionally carries the current route s (stair-tread hint) via spread.
  assert.ok(app.includes('this.avatarVisual.updateFromPlayer({ ...this.snapshot, s: this.lastS }, dt)'))
  assert.ok(app.includes('footIK: () => this.avatarVisual?.footIKSnapshot() ?? null,'))
  assert.ok(app.includes('setFootIKStairSurface(this.zone?.stairSurface ?? null)'))
  // frame() must NOT call updateFromPlayer with the render dt: it would double-advance the state machine.
  const frameBody = app.slice(app.indexOf('private frame(): void'), app.indexOf('private fixedTick('))
  assert.ok(frameBody.length > 500, 'frame() body located')
  assert.ok(!frameBody.includes('updateFromPlayer'), 'frame() does not advance the avatar')
  assert.ok(frameBody.includes('this.syncAvatarVisibility()'), 'frame() keeps visibility in step')
})

test('avatar wiring: visibility uses shouldShowAvatar and is synced on init/frame/camera/photo', () => {
  assert.ok(app.includes('shouldShowAvatar({'))
  assert.ok(app.includes("photoActive: this.gameRoot.state === 'photo'"))
  assert.ok(app.includes('tourCameraOwned: this.tourCameraOwned()'))
  assert.ok((app.match(/this\.syncAvatarVisibility\(\)/g) || []).length >= 5, 'initAvatar + frame + setCameraMode + photoEnter + photoExit')
})

test('avatar wiring: avatar() debug API exposes scene visibility proof + dispose is wired', () => {
  for (const needle of [
    'avatar: () => this.avatarDebugInfo(),',
    'avatar(): AvatarDebugInfo | null',
    'private avatarSceneInfo(): AvatarSceneInfo | null',
    'private avatarDebugInfo(): AvatarDebugInfo | null',
    'dispose(): void {',
    'private avatarLoadSeq = 0',
    'this.avatarLoadState = \'disposed\'',
    'if (seq !== this.avatarLoadSeq) {',
  ]) assert.ok(app.includes(needle), 'app.ts should contain ' + needle)
  assert.ok(avatarSrc.includes('export function shouldShowAvatar('), 'avatarVisual.ts exports shouldShowAvatar')
  // The avatar visibility rule is NOT inlined again in app.ts (the other cameraMode === 'third'
  // use is the pre-existing HUD label).
  const ruleBody = app.slice(app.indexOf('private avatarShouldBeVisible(): boolean {'), app.indexOf('private syncAvatarVisibility(): void {'))
  assert.ok(ruleBody.length > 100, 'avatarShouldBeVisible() body located')
  assert.ok(ruleBody.includes('shouldShowAvatar({'), 'avatarShouldBeVisible delegates to shouldShowAvatar')
  assert.ok(!ruleBody.includes("cameraMode === 'third'"), 'no second inline copy of the rule')
})
