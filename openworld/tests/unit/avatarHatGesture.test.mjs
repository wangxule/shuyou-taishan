/**
 * 斗笠 / 行礼动作 / 礼拜点 pure tests (2026-12-20 follow-up).
 * No Babylon runtime import — node:test only.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  AVATAR_HAT_ANCHOR_BONE,
  AVATAR_HAT_NODE_PREFIX,
  AVATAR_HAT_SPEC,
} from '../../src/game/avatarHat.ts'
import {
  AVATAR_GESTURES,
  AVATAR_GESTURE_BONES,
  AVATAR_GESTURE_DURATION,
  AVATAR_WORSHIP_SITES,
  avatarGesturePhase,
  avatarGestureWeights,
  buildAvatarGestureSnapshot,
  nearestWorshipSite,
} from '../../src/game/avatarGesture.ts'
import { AvatarVisual, AVATAR_CLIP_NAMES } from '../../src/game/avatarVisual.ts'

// ---------------------------------------------------------------------------
// 斗笠 spec (ported from old-site xingzheStyle.makeStrawHat)
// ---------------------------------------------------------------------------
test('hat spec: old-site cone/brim/band/knob dimensions, mount and colours preserved', () => {
  assert.equal(AVATAR_HAT_ANCHOR_BONE, 'Bip01 Head')
  assert.equal(AVATAR_HAT_NODE_PREFIX, 'XingzheStrawHat')
  const s = AVATAR_HAT_SPEC
  assert.equal(s.coneRadius, 0.55)
  assert.equal(s.coneHeight, 0.28)
  assert.equal(s.coneSegments, 24)
  assert.equal(s.brimRadius, 0.548)
  assert.equal(s.brimTube, 0.022)
  assert.equal(s.brimSegments, 30)
  assert.equal(s.bandRadius, 0.2)
  assert.equal(s.bandTube, 0.022)
  assert.equal(s.bandSegments, 22)
  assert.equal(s.knobRadius, 0.045)
  assert.equal(s.knobSegments, 10)
  assert.equal(s.scale, 0.58)
  assert.equal(s.offsetY, 0.155)
  assert.equal(s.offsetZ, 0.01)
  assert.equal(s.rotX, 0.035)
  assert.equal(s.rotY, 0.35)
  assert.equal(s.rotZ, 0.02)
  assert.deepEqual(s.colors, { straw: '#c9a45f', strawDark: '#8f6f3c', cord: '#6f2f22' })
  assert.equal(s.roughness, 0.96)
  assert.ok(s.coneRadius > s.brimRadius * 0.99, 'cone meets the brim radius')
})

// ---------------------------------------------------------------------------
// gesture timeline
// ---------------------------------------------------------------------------
test('gesture timeline: kneel reaches full kneel + bow + prayer arms, holds, then rises', () => {
  assert.deepEqual([...AVATAR_GESTURES], ['bow', 'kneel'])
  assert.equal(AVATAR_GESTURE_DURATION.kneel, 3.8)
  assert.equal(AVATAR_GESTURE_DURATION.bow, 1.9)
  assert.equal(AVATAR_GESTURE_BONES.length, 16)
  for (const b of ['Bip01 Pelvis', 'Bip01 Spine2', 'Bip01 L Calf', 'Bip01 R Calf', 'Bip01 L UpperArm', 'Bip01 R Forearm']) {
    assert.ok(AVATAR_GESTURE_BONES.includes(b), 'missing bone ' + b)
  }
  const w0 = avatarGestureWeights('kneel', 0)
  assert.deepEqual(w0, { kneel: 0, bow: 0, arms: 0 })
  const wMid = avatarGestureWeights('kneel', 1.5)
  assert.equal(wMid.kneel, 1); assert.equal(wMid.bow, 1); assert.equal(wMid.arms, 1)
  const wHold = avatarGestureWeights('kneel', 2.2)
  assert.equal(wHold.kneel, 1); assert.equal(wHold.bow, 1); assert.equal(wHold.arms, 1)
  const wRise = avatarGestureWeights('kneel', 3.45)
  assert.ok(wRise.kneel > 0 && wRise.kneel < 0.6)
  assert.ok(wRise.bow === 0 && wRise.arms === 0)
  const wEnd = avatarGestureWeights('kneel', 3.8)
  assert.deepEqual(wEnd, { kneel: 0, bow: 0, arms: 0 })
  // kneel is monotonic up then down
  let prev = 0
  for (let t = 0; t <= 0.65; t += 0.05) { const v = avatarGestureWeights('kneel', t).kneel; assert.ok(v >= prev - 1e-9); prev = v }
  // phases
  assert.equal(avatarGesturePhase('kneel', 0.1), 'enter')
  assert.equal(avatarGesturePhase('kneel', 1.5), 'worship')
  assert.equal(avatarGesturePhase('kneel', 2.6), 'hold')
  assert.equal(avatarGesturePhase('kneel', 3.5), 'rise')
  assert.equal(avatarGesturePhase('kneel', 3.8), 'done')
  const snap = buildAvatarGestureSnapshot('kneel', 1.5, true)
  assert.equal(snap.name, 'kneel'); assert.equal(snap.active, true)
  assert.equal(snap.phase, 'worship'); assert.equal(snap.kneel, 1); assert.equal(snap.bow, 1); assert.equal(snap.arms, 1)
  assert.ok(snap.progress > 0.35 && snap.progress < 0.45)
})

test('gesture timeline: bow bends + prayer arms without kneeling, and clears again', () => {
  const wMid = avatarGestureWeights('bow', 0.85)
  assert.equal(wMid.kneel, 0)
  assert.equal(wMid.bow, 1)
  assert.equal(wMid.arms, 1)
  assert.equal(avatarGesturePhase('bow', 0.85), 'worship')
  assert.equal(avatarGesturePhase('bow', 1.3), 'hold')
  assert.ok(avatarGestureWeights('bow', 1.6).bow < 0.5)
  assert.deepEqual(avatarGestureWeights('bow', 1.9), { kneel: 0, bow: 0, arms: 0 })
})

// ---------------------------------------------------------------------------
// worship sites (for the later app wiring; not wired by pano-avatar)
// ---------------------------------------------------------------------------
test('worship sites: six temple stations, nearest lookup with radius', () => {
  assert.equal(AVATAR_WORSHIP_SITES.length, 6)
  assert.deepEqual(AVATAR_WORSHIP_SITES.map((x) => x.id), ['daimiao', 'guandimiao', 'hongmengong', 'doumugong', 'bixiaci', 'yuhuangding'])
  for (const s of AVATAR_WORSHIP_SITES) {
    assert.ok(Number.isFinite(s.s)); assert.ok(s.name.length > 0); assert.ok(s.shrine.length > 0)
  }
  assert.equal(nearestWorshipSite(9163, 8)?.id, 'bixiaci')
  assert.equal(nearestWorshipSite(9520, 8)?.id, 'yuhuangding')
  assert.equal(nearestWorshipSite(1000, 8), null)
  assert.equal(nearestWorshipSite(5000), null) // default radius 8 m
  assert.equal(nearestWorshipSite(9163, 1), null) // 1.2 m > radius 1
  assert.equal(nearestWorshipSite(9163)?.id, 'bixiaci')
  assert.equal(nearestWorshipSite(9161.8, 0.1)?.id, 'bixiaci')
  assert.equal(nearestWorshipSite(NaN), null)
})

// ---------------------------------------------------------------------------
// AvatarVisual gesture API with a minimal fake rig (garage-grade, no Babylon)
// ---------------------------------------------------------------------------
function makeFakeRig() {
  let active = false
  let gname = null
  const gesture = {
    play(n) { active = true; gname = n },
    cancel() { active = false },
    isActive() { return active },
    snapshot() { return active ? buildAvatarGestureSnapshot(gname, 0.5, true) : null },
    dispose() { active = false },
  }
  const rig = {
    clipNames: [...AVATAR_CLIP_NAMES],
    model: null,
    gesture,
    setTransform() {}, setVisible() {}, setParent() {},
    startClip() {}, setClipSpeed() {}, setClipWeight() {}, stopClip() {},
    isClipPlaying() { return true }, getClipTime() { return 0 }, dispose() {},
  }
  return rig
}

test('AvatarVisual.playGesture: kneel/bow active in snapshot; movement or playClip cancels it', () => {
  const rig = makeFakeRig()
  const av = new AvatarVisual(rig)
  assert.equal(av.snapshot().gesture, null)
  assert.equal(av.isGestureActive(), false)
  av.playGesture('kneel')
  assert.equal(av.isGestureActive(), true)
  assert.equal(av.snapshot().gesture.name, 'kneel')
  assert.equal(av.snapshot().gesture.active, true)
  // standing idle doesn't cancel
  av.updateFromPlayer({ x: 0, y: 0, z: 0, yaw: 0, speed: 0, grounded: true }, 1 / 60)
  assert.equal(av.isGestureActive(), true)
  // walking away cancels
  av.updateFromPlayer({ x: 0, y: 0, z: 0, yaw: 0, speed: 3, grounded: true }, 1 / 60)
  assert.equal(av.isGestureActive(), false)
  assert.equal(av.snapshot().gesture, null)
  av.playGesture('bow')
  av.playClip('Idle', { fadeSeconds: 0 })
  assert.equal(av.isGestureActive(), false)
  av.playGesture('bow')
  av.cancelGesture()
  assert.equal(av.isGestureActive(), false)
  assert.throws(() => av.playGesture('moonwalk'), /unknown gesture/)
  av.dispose()
})
