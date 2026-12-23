/**
 * W38 (task-155) — foot IK pure-unit tests (no browser / no Babylon).
 *   node --experimental-strip-types --test tests/unit/footIK.test.mjs
 *
 * Covers: W23 stair tread index (grouping + cross-section lift + section/lateral guards),
 * stance latch on root-relative toe height, anchor lock, swing penetration clamp,
 * analytic two-bone solve, pelvis-drop reach helper, state weights, option defaults.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  DEFAULT_FOOT_IK_OPTIONS,
  FOOT_IK_VERSION,
  STAIR_CENTER_LIFT_M,
  STAIR_HALF_WIDTH_M,
  buildStairSurface,
  createFootContactState,
  footIKStateWeight,
  pelvisDropForReach,
  planFootContact,
  resolveFootIKOptions,
  solveTwoBoneIK,
  stairCrossSectionDy,
} from '../../src/game/footIK.ts'

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps

/** Minimal synthetic full-profile: flat 0..2 -> 4 steps (1 m run, 0.2 m rise) -> flat 6..9. */
function makeProfile() {
  const s = [], x = [], y = [], z = [], tx = [], tz = [], stepIdx = [], zoneIdx = [], riser = []
  const push = (si, yi, zi, ri) => { s.push(si); x.push(0); y.push(yi); z.push(-si); tx.push(0); tz.push(-1); stepIdx.push(zi); zoneIdx.push(zi >= 0 ? 0 : -1); riser.push(ri) }
  for (let i = 0; i <= 2; i += 1) push(i, 0, -1, 0)
  for (let k = 0; k < 4; k += 1) {
    push(2 + k, 0.2 * (k + 1), k, 1) // riser row: y jumps to this step's tread top
    push(2 + k + 0.5, 0.2 * (k + 1), k, 0) // tread end row
  }
  for (let i = 6; i <= 9; i += 1) push(i, 0.8, -1, 0)
  return {
    lengthM: 9, stepM: 1, rows: s.length,
    arrays: { s, x, y, z, tx, tz, stepIdx, zoneIdx, riser },
    lats: [-2.3, 0, 2.3], crossSectionDy: [0, 0.035, 0],
    stairSections: [{ id: 'test-stair', name: 'test', fromM: 2, toM: 6, steps: 4 }],
  }
}

test('W38.01 constants: version + W23 tread cross-section lift', () => {
  assert.equal(FOOT_IK_VERSION, 1)
  assert.equal(STAIR_HALF_WIDTH_M, 2.3)
  assert.equal(STAIR_CENTER_LIFT_M, 0.035)
  assert.ok(near(stairCrossSectionDy(0), 0.035))
  assert.ok(near(stairCrossSectionDy(1.6), 0.035 * (1 - (1.6 / 2.3) ** 2), 1e-9))
  assert.ok(near(stairCrossSectionDy(1.6), 0.018, 1e-4), 'matches W23 crossSectionDy at lat 1.6 = 0.018')
  assert.equal(stairCrossSectionDy(2.3), 0)
  assert.equal(stairCrossSectionDy(5), 0)
})

test('W38.02 buildStairSurface: 4 steps, step y = riser-row y, sEnd = group end', () => {
  const surf = buildStairSurface(makeProfile())
  assert.equal(surf.steps.length, 4)
  const ys = surf.steps.map((s) => s.y)
  assert.ok(ys.every((v, i) => near(v, 0.2 * (i + 1), 1e-9)), 'step y ' + JSON.stringify(ys))
  assert.deepEqual(surf.steps.map((s) => s.s), [2, 3, 4, 5])
  assert.ok(surf.steps.map((s) => s.sEnd).every((v, i) => near(v, 2.5 + i, 1e-9)))
  assert.equal(surf.spans.length, 1)
  assert.equal(surf.sectionAt(2.5)?.id, 'test-stair')
  assert.equal(surf.sectionAt(1.99), null)
  assert.equal(surf.sectionAt(6.01), null)
})

test('W38.03 stair sample: tread top + lift inside the stair, null outside section / lateral', () => {
  const surf = buildStairSurface(makeProfile())
  const a = surf.sample(0, -2.2, 2.2) // s~2.2 -> step 0 (s=2, y=0.2), lateral 0 -> +0.035
  assert.ok(a, 'sample inside stair')
  assert.equal(a.zone, 'test-stair')
  assert.equal(a.step, 0)
  assert.ok(near(a.y, 0.235, 1e-6), 'tread top = 0.2 + 0.035 center lift, got ' + a.y)
  const b = surf.sample(1.6, -2.2, 2.2) // lateral 1.6 -> dy 0.01806
  assert.ok(b)
  assert.ok(near(b.lateral, 1.6, 0.02), 'lateral ' + b.lateral)
  assert.ok(near(b.y, 0.2 + stairCrossSectionDy(1.6), 0.005), 'y ' + b.y)
  assert.equal(surf.sample(3.0, -2.2, 2.2), null, 'lateral 3.0 is beyond the W23 stair treads')
  assert.equal(surf.sample(0, -1.0, 1.0), null, 's=1 is before the stair section')
  assert.equal(surf.sample(0, -8.0, 8.0), null, 's=8 is after the stair section')
})

test('W38.04 stair sample: next riser selects the next tread (stepAt = last riser s <= q)', () => {
  const surf = buildStairSurface(makeProfile())
  // point nearest row is at s=3.0 (riser row of step 1) -> tread 0.4 + lift
  const s3 = surf.sample(0, -3.0, 3.0)
  assert.ok(s3)
  assert.equal(s3.step, 1)
  assert.ok(near(s3.y, 0.4 + 0.035, 1e-6), 'got ' + s3.y)
  const s48 = surf.sample(0, -4.8, 4.8)
  assert.ok(s48)
  assert.equal(s48.step, 3, 'still step 3 (riser at 5.0)')
  assert.ok(near(s48.y, 0.8 + 0.035, 1e-6))
})

test('W38.05 stair sample: hint window keeps a trailing anchored foot on its own tread', () => {
  const surf = buildStairSurface(makeProfile())
  // stance foot left behind at s~2.2 while the player has walked on to s~4.5: hint = 4.5
  const trailing = surf.sample(0, -2.2, 4.5)
  // window starts at hint-0.5 = 4.0 -> nearest row in window is s=4.0 (riser, y 0.6), NOT step 0.
  // documents WHY the adapter must pass a per-foot hint (see W38 fix: per-foot hintS).
  assert.ok(trailing === null || trailing.step !== 0, 'stale player hint resolves to a later tread')
  // with the foot's own hint (2.2) the correct tread (step 0) is restored
  const own = surf.sample(0, -2.2, 2.2)
  assert.ok(own)
  assert.equal(own.step, 0)
})

test('W38.06 contact planner: rel-height latch -> anchor -> weight ramps to 1 and locks the toe', () => {
  const st = createFootContactState()
  const dt = 1 / 60
  const toe0 = { x: 1, y: 0.1, z: 2 }
  const d0 = planFootContact(st, { toe: toe0, groundY: 0, rootY: 0.09, dt, stateWeight: 1, grounded: true })
  assert.equal(d0.stance, true, 'rel = 0.01 <= stanceEnter 0.02 -> latch')
  assert.ok(d0.anchor, 'anchor set at latch')
  assert.ok(near(d0.anchor.x, 1) && near(d0.anchor.z, 2))
  assert.ok(near(d0.anchor.y, 0 + DEFAULT_FOOT_IK_OPTIONS.soleClearance))
  assert.ok(d0.weight > 0 && d0.weight < 1, 'weight eases in, got ' + d0.weight)
  for (let i = 0; i < 30; i += 1) planFootContact(st, { toe: toe0, groundY: 0, rootY: 0.09, dt, stateWeight: 1, grounded: true })
  assert.ok(st.weight > 0.999, 'weight -> 1')
  // the animated toe drifts 5 cm while planted: target must stay on the anchor
  const drift = { x: 1.05, y: 0.1, z: 2.05 }
  const d1 = planFootContact(st, { toe: drift, groundY: 0, rootY: 0.09, dt, stateWeight: 1, grounded: true })
  assert.equal(d1.stance, true)
  assert.ok(near(d1.targetToe.x, 1, 1e-6) && near(d1.targetToe.z, 2, 1e-6), 'anchor lock cancels the 5 cm drift')
  assert.ok(near(d1.targetToe.y, 0.004, 1e-6))
})

test('W38.07 contact planner: exit on rel > stanceExit, re-latch with a fresh anchor', () => {
  const st = createFootContactState()
  const dt = 1 / 60
  const opts = DEFAULT_FOOT_IK_OPTIONS
  planFootContact(st, { toe: { x: 0, y: 0.01, z: 0 }, groundY: 0, rootY: 0, dt, stateWeight: 1, grounded: true })
  assert.equal(st.stance, true)
  const swing = planFootContact(st, { toe: { x: 0, y: opts.stanceExit + 0.02, z: 0.2 }, groundY: 0, rootY: 0, dt, stateWeight: 1, grounded: true })
  assert.equal(swing.stance, false, 'rel above stanceExit -> release')
  assert.equal(swing.anchor, null)
  // swing penetration clamp: toe below the sampled surface -> raised to toeHeight 0
  const pen = planFootContact(st, { toe: { x: 0, y: 0.05, z: 0.3 }, groundY: 0.08, rootY: 0.0, dt, stateWeight: 1, grounded: true })
  assert.equal(pen.stance, false)
  assert.ok(pen.clamping, 'penetration clamp active')
  assert.ok(near(pen.targetToe.y, 0.08, 1e-9), 'toe target lifted to groundY, got ' + pen.targetToe.y)
  assert.ok(near(pen.targetToe.x, 0) && near(pen.targetToe.z, 0.3))
  // land again -> new anchor at the new xz
  const reland = planFootContact(st, { toe: { x: 0.4, y: 0.01, z: 0.6 }, groundY: 0.2, rootY: 0, dt, stateWeight: 1, grounded: true })
  assert.equal(reland.stance, true)
  assert.ok(near(reland.anchor.x, 0.4) && near(reland.anchor.z, 0.6))
  assert.ok(near(reland.anchor.y, 0.2 + opts.soleClearance))
})

test('W38.08 contact planner: airborne / stateWeight 0 resets the lock; rel (not toeHeight) drives stance', () => {
  const st = createFootContactState()
  const dt = 1 / 60
  planFootContact(st, { toe: { x: 0, y: 0.01, z: 0 }, groundY: 0, rootY: 0, dt, stateWeight: 1, grounded: true })
  assert.equal(st.stance, true)
  const air = planFootContact(st, { toe: { x: 0, y: 0.5, z: 0 }, groundY: 0, rootY: 0.5, dt, stateWeight: 0, grounded: false })
  assert.equal(air.stance, false)
  assert.equal(st.weight, 0)
  assert.equal(st.anchor, null)
  // The W38 stair bug: ground sample (tread top) high -> toeHeight small while the foot is 91 mm
  // above the root in mid-swing. Stance must NOT latch because rel is large.
  const st2 = createFootContactState()
  const swing = planFootContact(st2, { toe: { x: 0, y: 0.091, z: 0 }, groundY: 0.088, rootY: 0.0, dt, stateWeight: 1, grounded: true })
  assert.equal(swing.stance, false, 'rel 0.091 > 0.02 -> swing even though toeHeight 0.003')
  assert.equal(st2.anchor, null)
  // and a foot 3 mm above the root on a high tread DOES latch
  const plant = planFootContact(st2, { toe: { x: 0, y: 0.003, z: 0 }, groundY: 0.0, rootY: 0.0, dt, stateWeight: 1, grounded: true })
  assert.equal(plant.stance, true)
})

test('W38.09 solveTwoBoneIK: reachable target is hit exactly, bone lengths preserved, knee stays in plane', () => {
  const hip = { x: 0, y: 1, z: 0 }
  const knee = { x: 0, y: 0.5, z: 0.08 }
  const ankle = { x: 0, y: 0, z: 0 }
  const l1 = Math.hypot(knee.x - hip.x, knee.y - hip.y, knee.z - hip.z)
  const l2 = Math.hypot(ankle.x - knee.x, ankle.y - knee.y, ankle.z - knee.z)
  const target = { x: 0.2, y: 0.25, z: -0.05 }
  const sol = solveTwoBoneIK(hip, knee, ankle, target, 0.995)
  assert.ok(sol)
  assert.equal(sol.reachClamped, false)
  assert.ok(near(sol.ankle.x, target.x, 1e-9) && near(sol.ankle.y, target.y, 1e-9) && near(sol.ankle.z, target.z, 1e-9))
  assert.ok(near(Math.hypot(sol.knee.x - hip.x, sol.knee.y - hip.y, sol.knee.z - hip.z), l1, 1e-9))
  assert.ok(near(Math.hypot(sol.ankle.x - sol.knee.x, sol.ankle.y - sol.knee.y, sol.ankle.z - sol.knee.z), l2, 1e-9))
  assert.ok(sol.reachRatio < 0.995)
  // knee keeps the same bend plane: the perpendicular (pole) direction of the original knee
  const dir = [target.x - hip.x, target.y - hip.y, target.z - hip.z]
  const dl = Math.hypot(...dir); dir[0] /= dl; dir[1] /= dl; dir[2] /= dl
  const perp = (k) => { const v = [k.x - hip.x, k.y - hip.y, k.z - hip.z]; const d = v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2]; return [v[0] - dir[0] * d, v[1] - dir[1] * d, v[2] - dir[2] * d] }
  const p0 = perp(knee), p1 = perp(sol.knee)
  const l0 = Math.hypot(...p0), l1p = Math.hypot(...p1)
  const cos = (p0[0] * p1[0] + p0[1] * p1[1] + p0[2] * p1[2]) / (l0 * l1p)
  assert.ok(cos > 0.9999, 'knee pole direction preserved, cos ' + cos)
})

test('W38.10 solveTwoBoneIK: over-reach clamps onto the reachable ray (reachClamped)', () => {
  const hip = { x: 0, y: 1, z: 0 }
  const knee = { x: 0, y: 0.5, z: 0.05 }
  const ankle = { x: 0, y: 0, z: 0 }
  const target = { x: 0, y: -0.5, z: 0 } // far below: 1.5 m > leg length
  const sol = solveTwoBoneIK(hip, knee, ankle, target, 0.995)
  assert.ok(sol)
  assert.equal(sol.reachClamped, true)
  assert.ok(near(sol.ankle.y, 1 - 0.995 * (Math.hypot(knee.x - hip.x, knee.y - hip.y, knee.z - hip.z) + Math.hypot(ankle.x - knee.x, ankle.y - knee.y, ankle.z - knee.z)), 1e-9))
  assert.ok(Math.abs(sol.ankle.x) < 1e-9 && Math.abs(sol.ankle.z) < 1e-9, 'on the hip->target ray')
  assert.ok(sol.reachRatio > 1)
})

test('W38.11 pelvisDropForReach: zero when reachable, minimal drop when just over-extended', () => {
  const hip = { x: 0, y: 1, z: 0 }
  const l1 = 0.385, l2 = 0.383
  const maxReach = (l1 + l2) * 0.995
  assert.equal(pelvisDropForReach(hip, { x: 0, y: 0.3, z: 0 }, l1, l2, 0.995), 0)
  const target = { x: 0.2, y: 0.05, z: 0 }
  const drop = pelvisDropForReach(hip, target, l1, l2, 0.995)
  assert.ok(drop > 0)
  const after = Math.hypot(target.x - hip.x, target.y - (hip.y - drop), target.z - hip.z)
  assert.ok(after <= maxReach + 1e-9, 'after the drop the target is reachable: ' + after + ' vs ' + maxReach)
  assert.ok(near(after, maxReach, 1e-6))
  assert.equal(pelvisDropForReach(hip, { x: 0, y: 0.3, z: 0 }, l1, l2, 0.995), 0)
})

test('W38.12 state weights: idle/walk/stairs full, jog/run relaxed, airborne off, land soft', () => {
  assert.equal(footIKStateWeight('idle'), 1)
  assert.equal(footIKStateWeight('walk'), 1)
  assert.equal(footIKStateWeight('interact'), 1)
  assert.ok(footIKStateWeight('jog') > footIKStateWeight('run'))
  assert.ok(footIKStateWeight('run') > 0 && footIKStateWeight('run') < 1)
  assert.ok(footIKStateWeight('sprint') < 1)
  assert.equal(footIKStateWeight('jump'), 0)
  assert.equal(footIKStateWeight('fall'), 0)
  assert.ok(footIKStateWeight('land') > 0 && footIKStateWeight('land') < 1)
  assert.ok(footIKStateWeight('turn') > 0)
})

test('W38.13 resolveFootIKOptions: defaults + sanitising + enabled=false', () => {
  const o = resolveFootIKOptions({})
  for (const k of Object.keys(DEFAULT_FOOT_IK_OPTIONS)) assert.equal(o[k], DEFAULT_FOOT_IK_OPTIONS[k])
  assert.equal(resolveFootIKOptions({ enabled: false }).enabled, false)
  const bad = resolveFootIKOptions({ stanceEnter: -3, weightRate: NaN, reachMargin: 9, maxPelvisDrop: -1 })
  assert.equal(bad.stanceEnter, 0)
  assert.equal(bad.weightRate, DEFAULT_FOOT_IK_OPTIONS.weightRate)
  assert.equal(bad.reachMargin, 1)
  assert.equal(bad.maxPelvisDrop, 0)
})
