/**
 * B5 wiring unit tests (task-58) — keyboard tier resolution shared by DesktopInput,
 * plus a source-level guard that app.ts actually routes camera writes through CameraRig
 * and interactive steps through speedTier (the real browser path is tests/b5-wire-e2e.mjs).
 *
 * Run with: node --experimental-strip-types --test tests/unit/b5Wiring.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { TIER_DIGIT_KEYS, heldSpeedTier, cycleSpeedTier } from '../../src/game/input.ts'
import { SPEED_TIER_ORDER, SPEED_TIERS } from '../../src/game/playerController.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const held = (...codes) => new Set(codes)

test('B5 wiring: digit keys 1..5 select walk→brisk→jog→run→sprint in tier order', () => {
  assert.deepEqual(SPEED_TIER_ORDER, ['walk', 'brisk', 'jog', 'run', 'sprint'])
  for (let i = 0; i < 5; i++) assert.equal(TIER_DIGIT_KEYS['Digit' + (i + 1)], SPEED_TIER_ORDER[i])
  assert.equal(TIER_DIGIT_KEYS.Digit0, undefined)
  assert.equal(TIER_DIGIT_KEYS.Digit6, undefined)
  assert.deepEqual(SPEED_TIERS, { walk: 1.35, brisk: 2.2, jog: 3.4, run: 5, sprint: 6 })
})

test('B5 wiring: held modifiers override the base tier (C=walk, Shift=run, Shift+C=sprint)', () => {
  for (const base of SPEED_TIER_ORDER) {
    assert.equal(heldSpeedTier(held(), base), base, 'no modifier → base ' + base)
    assert.equal(heldSpeedTier(held('KeyC'), base), 'walk', 'C → walk')
    assert.equal(heldSpeedTier(held('ShiftLeft'), base), 'run', 'Shift → run')
    assert.equal(heldSpeedTier(held('ShiftRight'), base), 'run', 'right Shift → run')
    assert.equal(heldSpeedTier(held('ShiftLeft', 'KeyC'), base), 'sprint', 'Shift+C → sprint')
  }
  // Unrelated keys never change the tier.
  assert.equal(heldSpeedTier(held('KeyW', 'KeyA', 'Space'), 'brisk'), 'brisk')
  assert.equal(heldSpeedTier(held('ShiftLeft', 'KeyW'), 'walk'), 'run')
})

test('B5 wiring: cycleSpeedTier steps through SPEED_TIER_ORDER and wraps both ways', () => {
  assert.equal(cycleSpeedTier('brisk', SPEED_TIER_ORDER, 1), 'jog')
  assert.equal(cycleSpeedTier('brisk', SPEED_TIER_ORDER, -1), 'walk')
  assert.equal(cycleSpeedTier('sprint', SPEED_TIER_ORDER, 1), 'walk')
  assert.equal(cycleSpeedTier('walk', SPEED_TIER_ORDER, -1), 'sprint')
  assert.equal(cycleSpeedTier('jog', SPEED_TIER_ORDER, 0), 'jog')
  assert.equal(cycleSpeedTier('jog', [], 1), 'jog')
  // E (+1) then Q (-1) round-trips the base tier.
  let t = 'brisk'
  for (let i = 0; i < 6; i++) t = cycleSpeedTier(t, SPEED_TIER_ORDER, 1)
  assert.equal(t, 'jog')
  assert.equal(cycleSpeedTier(t, SPEED_TIER_ORDER, -6), 'brisk')
})

test('B5 wiring: app.ts routes camera writes through CameraRig, steps speedTier, and has toggles', () => {
  const app = readFileSync(resolve(ROOT, 'src/game/app.ts'), 'utf8')
  const input = readFileSync(resolve(ROOT, 'src/game/input.ts'), 'utf8')
  for (const needle of [
    "from './cameraRig'",
    'createHavokCameraRig(this.scene',
    'this.cameraRig.update(',
    'applyCameraPose(this.camera, pose)',
    'this.cameraRig.toggleMode()',
    'speedTier: tier',
    'opts.speedTier',
    "code === 'KeyV'",
    "code === 'KeyT'",
    'TIER_DIGIT_KEYS[code]',
    'this.input.cycleBaseTier(',
    'private simulating = false',
    'if (!this.simulating && this.stationArrivalPhase',
    'setCameraMode(mode: CameraMode): CameraMode',
  ]) assert.ok(app.includes(needle), 'app.ts should contain ' + needle)
  for (const needle of ['heldSpeedTier', 'cycleSpeedTier', 'public baseTier', 'speedTier(): SpeedTier']) {
    assert.ok(input.includes(needle), 'input.ts should contain ' + needle)
  }
  // Defaults stay on B5: interactive tier mode with base brisk + CameraRig first person.
  assert.match(app, /private tierMode = true/)
  assert.match(app, /private cameraMode: CameraMode = 'first'/)
  assert.match(app, /this\.cameraRig = createHavokCameraRig\(this\.scene, \{ mode: this\.cameraMode \}\)/)
})