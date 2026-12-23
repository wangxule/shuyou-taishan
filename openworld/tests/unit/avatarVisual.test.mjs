/**
 * Panorama P1 avatar visual unit tests (task-95).
 *
 * Pure logic: node:test, no browser, no Babylon runtime import.
 *   node --experimental-strip-types --test tests/unit/avatarVisual.test.mjs
 *
 * Covers:
 *   A. Imported asset integrity: copied GLB sha256/bytes/manifest + raw GLB
 *      structure (8 clips, 80 joints, 7836 tris, 4982 verts, 175 morph targets)
 *      and manifest <-> animationState clip-metadata drift.
 *   B. Speed-state planning (idle/walk/walkSlow/jog/run/sprint + timeScale).
 *   C. AvatarVisual pose/yaw/scale/visibility/attach + snapshot isolation.
 *   D. Manual clip API: playClip, cross-fade weights, one-shot auto-Idle.
 *   E. setSpeedState clip selection + playback-rate matching.
 *   F. updateFromPlayer: speed hysteresis/dwell, slope, jump/fall/land,
 *      pose sync, optional turn-in-place.
 *   G. dispose / error handling.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { AVATAR_CLIP_METADATA, DEFAULT_ANIMATION_TUNING } from '../../src/game/animationState.ts'
import {
  AVATAR_ASSET,
  AVATAR_CLIP_NAMES,
  AVATAR_SPEED_STATES,
  AVATAR_SPEED_STATE_CLIPS,
  AVATAR_VISUAL_VERSION,
  AvatarVisual,
  DEFAULT_AVATAR_URL,
  angleDelta,
  normalizeYaw,
  planSpeedStateClip,
  resolveAvatarUrl,
} from '../../src/game/avatarVisual.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const AVATAR_DIR = resolve(ROOT, 'public', 'data', 'avatar')
const GLB_PATH = resolve(AVATAR_DIR, 'taishan-xingzhe.glb')
const MANIFEST_PATH = resolve(AVATAR_DIR, 'avatar-manifest.json')
const DT = 1 / 60

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function readGlbJson(path) {
  const buf = readFileSync(path)
  assert.equal(buf.toString('ascii', 0, 4), 'glTF', 'GLB magic')
  assert.equal(buf.readUInt32LE(4), 2, 'GLB version 2')
  assert.equal(buf.readUInt32LE(8), buf.length, 'GLB header length == file length')
  const jsonLen = buf.readUInt32LE(12)
  assert.equal(buf.toString('ascii', 16, 20), 'JSON', 'first chunk is JSON')
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'))
  return { buf, json }
}

/** In-memory rig that records every call (no Babylon, no DOM). */
class FakeRig {
  constructor(clipNames = [...AVATAR_CLIP_NAMES]) {
    this.clipNames = clipNames
    this.model = null
    this.root = null
    this.groups = new Map()
    this.transform = null
    this.visible = null
    this.parent = undefined
    this.parentCalls = []
    this.calls = []
    this.disposed = false
  }
  setTransform(t) { this.transform = { ...t }; this.calls.push('setTransform') }
  setVisible(v) { this.visible = v; this.calls.push('setVisible:' + String(v)) }
  setParent(p) { this.parent = p; this.parentCalls.push(p); this.calls.push('setParent') }
  startClip(clip, loop, speedRatio, weight) {
    let g = this.groups.get(clip)
    if (!g) { g = { clip, plays: 0, weightLog: [], stopCount: 0 }; this.groups.set(clip, g) }
    g.playing = true; g.loop = loop; g.speedRatio = speedRatio; g.weight = weight; g.time = 0; g.plays += 1
    g.weightLog.push(weight)
    this.calls.push('start:' + clip + ':' + weight)
  }
  setClipSpeed(clip, speedRatio) { const g = this.groups.get(clip); if (g) g.speedRatio = speedRatio; this.calls.push('speed:' + clip) }
  setClipWeight(clip, weight) {
    const g = this.groups.get(clip)
    assert.ok(g, 'setClipWeight for unknown clip ' + clip)
    g.weight = weight; g.weightLog.push(weight); this.calls.push('weight:' + clip + ':' + weight)
  }
  stopClip(clip) { const g = this.groups.get(clip); if (g) { g.playing = false; g.stopCount += 1 } this.calls.push('stop:' + clip) }
  isClipPlaying(clip) { const g = this.groups.get(clip); return !!(g && g.playing) }
  getClipTime(clip) { const g = this.groups.get(clip); return g && g.playing ? g.time : null }
  dispose() { this.disposed = true; this.calls.push('dispose') }
  /** Simulate one-shot clip reaching its end (Babylon isStarted -> false). */
  endClip(clip) { const g = this.groups.get(clip); if (g) g.playing = false }
  /** Advance fake clip clocks (for snapshot.clipTime checks). */
  advance(seconds) {
    for (const g of this.groups.values()) if (g.playing) g.time += seconds * g.speedRatio
  }
  playing() { return [...this.groups.values()].filter((g) => g.playing).map((g) => g.clip) }
}

function makeVisual(rig = new FakeRig(), options = {}) {
  return new AvatarVisual(rig, options)
}

function runTicks(visual, sample, n, dt = DT) {
  const out = []
  const s = typeof sample === 'function' ? sample : null
  for (let i = 0; i < n; i++) {
    const input = s ? s(i) : sample
    out.push(visual.updateFromPlayer(input, dt))
  }
  return out
}

function firstStateChanges(snaps) {
  const out = []
  let lastState = null
  let lastClip = null
  for (let i = 0; i < snaps.length; i++) {
    const s = snaps[i]
    if (s.state !== lastState) out.push({ i, state: s.state, clip: s.clip })
    else if (s.clip !== lastClip) out.push({ i, state: s.state, clip: s.clip })
    lastState = s.state
    lastClip = s.clip
  }
  return out
}

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps

// ---------------------------------------------------------------------------
// A. Imported asset integrity
// ---------------------------------------------------------------------------

test('import: copied GLB is byte-identical to the v2.2 manifest identity', () => {
  assert.ok(existsSync(GLB_PATH), 'public/data/avatar/taishan-xingzhe.glb exists')
  const buf = readFileSync(GLB_PATH)
  const sha = createHash('sha256').update(buf).digest('hex')
  assert.equal(buf.length, 10662080)
  assert.equal(buf.length, AVATAR_ASSET.bytes)
  assert.equal(sha, AVATAR_ASSET.sha256)
  assert.equal(sha, 'b96406d21a7ded719da4b431bd80ab9721121e49a3426dc2353724284657f337')
  assert.equal(AVATAR_ASSET.gestureClipCount, 1)
  assert.deepEqual([...AVATAR_ASSET.gestureClipNames], ['KneelMocap'])
})

test('import: copied manifest agrees with AVATAR_ASSET constants', () => {
  const m = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
  assert.equal(m.id, AVATAR_ASSET.id)
  assert.equal(m.name, AVATAR_ASSET.name)
  assert.equal(m.version, AVATAR_ASSET.manifestVersion)
  assert.equal(m.file, AVATAR_ASSET.file)
  assert.equal(m.bytes, AVATAR_ASSET.bytes)
  assert.equal(m.sha256, AVATAR_ASSET.sha256)
  assert.equal(m.skeleton.joints, AVATAR_ASSET.joints)
  assert.equal(m.mesh.triangles, AVATAR_ASSET.triangles)
  assert.equal(m.mesh.vertices, AVATAR_ASSET.vertices)
  assert.equal(m.clips.length, AVATAR_ASSET.clipCount)
  assert.equal(m.skeleton.morphTargets, 175)
  assert.ok(m.format.extensionsUsed.includes('EXT_texture_webp'))
  assert.ok(m.format.extensionsUsed.includes('KHR_mesh_quantization'))
  assert.equal(m.format.meshopt, false)
})

test('import: raw GLB has 8 state-machine clips + KneelMocap mocap clip, 80 joints, 7836 tris, 4982 verts, 1 skin, 175 morphs', () => {
  const { json } = readGlbJson(GLB_PATH)
  assert.equal(json.animations.length, 9)
  assert.deepEqual(json.animations.map((a) => a.name), [...AVATAR_CLIP_NAMES, 'KneelMocap'])
  const k = json.animations.find((a) => a.name === 'KneelMocap')
  assert.equal(k.channels.length, 19, '18 rotation + 1 pelvis translation')
  assert.ok(json.accessors[k.samplers[0].input].max[0] > 5.19 && json.accessors[k.samplers[0].input].max[0] < 5.21, '5.2 s clip')
  assert.equal(json.skins.length, 1)
  assert.equal(json.skins[0].joints.length, 80)
  assert.equal(json.meshes.length, 1)
  assert.equal(json.meshes[0].primitives.length, 3)
  assert.equal(json.scenes.length, 1)
  assert.equal(json.scenes[0].nodes.length, 1, 'one scene root (Bip01)')

  let tris = 0
  let verts = 0
  let morphsMax = 0
  for (const p of json.meshes[0].primitives) {
    tris += json.accessors[p.indices].count / 3
    verts += json.accessors[p.attributes.POSITION].count
    morphsMax = Math.max(morphsMax, p.targets ? p.targets.length : 0)
  }
  assert.equal(tris, 7836)
  assert.equal(verts, 4982)
  assert.equal(morphsMax, 175)
  assert.equal(json.nodes.length, 82)
  assert.ok(json.extensionsUsed.includes('EXT_texture_webp'))
  assert.ok(json.extensionsUsed.includes('KHR_mesh_quantization'))
  assert.equal(json.materials.length, 3)
})

test('import: raw GLB clip durations agree with manifest + AVATAR_CLIP_METADATA (drift guard)', () => {
  const { json } = readGlbJson(GLB_PATH)
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
  const manifestByName = new Map(manifest.clips.map((c) => [c.name, c]))
  assert.equal(manifestByName.size, 8)
  for (const clipName of AVATAR_CLIP_NAMES) {
    const anim = json.animations.find((a) => a.name === clipName)
    assert.ok(anim, 'GLB clip ' + clipName)
    let dur = 0
    for (const s of anim.samplers) {
      const acc = json.accessors[s.input]
      if (Array.isArray(acc.max) && acc.max.length > 0) dur = Math.max(dur, acc.max[0])
    }
    const mc = manifestByName.get(clipName)
    assert.ok(mc, 'manifest clip ' + clipName)
    // manifest rounds clip lengths to 2 dp (Jump 1.6000 -> 1.61), so allow 0.011 s here
    assert.ok(Math.abs(dur - mc.durationSec) <= 0.011, clipName + ' GLB duration ' + dur + ' vs manifest ' + mc.durationSec)
    const meta = AVATAR_CLIP_METADATA[clipName]
    assert.ok(meta, 'AVATAR_CLIP_METADATA has ' + clipName)
    assert.ok(Math.abs(meta.durationSec - mc.durationSec) <= 0.0001, clipName + ' animationState duration matches manifest')
    assert.equal(meta.loop, mc.loop, clipName + ' loop flag matches manifest')
    assert.equal(meta.naturalSpeed, mc.naturalSpeed ?? 0, clipName + ' naturalSpeed matches manifest')
  }
})

test('import: provenance/licenses were copied with the asset', () => {
  for (const f of ['PROVENANCE.md', 'LICENSES-rocketbox.md']) {
    assert.ok(existsSync(resolve(AVATAR_DIR, f)), f + ' exists')
  }
  const prov = readFileSync(resolve(AVATAR_DIR, 'PROVENANCE.md'), 'utf8')
  assert.ok(prov.includes('Microsoft Rocketbox'))
  assert.ok(prov.includes('MIT'))
  assert.ok(prov.includes('Quaternius'))
  const lic = readFileSync(resolve(AVATAR_DIR, 'LICENSES-rocketbox.md'), 'utf8')
  assert.ok(lic.includes('Copyright (c) 2020 Microsoft'))
})

// ---------------------------------------------------------------------------
// B. Speed-state planning
// ---------------------------------------------------------------------------

test('planSpeedStateClip: idle/walk/walkSlow/jog/run/sprint map to the right clip + timeScale', () => {
  const idle = planSpeedStateClip('idle', 0)
  assert.equal(idle.clip, 'Idle')
  assert.equal(idle.timeScale, 1)
  assert.equal(idle.loop, true)

  const slow = planSpeedStateClip('walk', 0.8)
  assert.equal(slow.clip, 'WalkSlow')
  assert.ok(near(slow.timeScale, 0.8 / 1.012, 1e-6))

  const walk = planSpeedStateClip('walk', 1.35)
  assert.equal(walk.clip, 'Walk')
  assert.ok(near(walk.timeScale, 1.35 / 1.495, 1e-6))

  // walkSlowBelowSpeed boundary is 1.25 (matches animationState tuning)
  assert.equal(planSpeedStateClip('walk', 1.25).clip, 'Walk')
  assert.equal(planSpeedStateClip('walk', 1.249).clip, 'WalkSlow')

  const jog = planSpeedStateClip('jog', 3.4)
  assert.equal(jog.clip, 'RunJog')
  assert.ok(near(jog.timeScale, 3.4 / 2.88, 1e-6))

  const run = planSpeedStateClip('run', 5.0)
  assert.equal(run.clip, 'Run')
  assert.ok(near(run.timeScale, 5.0 / 5.839, 1e-6))

  const sprint = planSpeedStateClip('sprint', 6.0)
  assert.equal(sprint.clip, 'Run')
  assert.ok(near(sprint.timeScale, 6.0 / 5.839, 1e-6))

  // clamped timeScale (min 0.55 / max 1.8)
  assert.equal(planSpeedStateClip('walk', 0.05).timeScale, 0.55)
  assert.equal(planSpeedStateClip('walk', 20).timeScale, 1.8)
  // each state's default speed (B5 tiers) resolves to the matching clip
  assert.equal(AVATAR_SPEED_STATE_CLIPS.walk, 'Walk')
  assert.equal(planSpeedStateClip('walk', 1.35).clip, 'Walk')
  assert.equal(planSpeedStateClip('jog', 3.4).clip, 'RunJog')
  assert.equal(planSpeedStateClip('run', 5).clip, 'Run')
  for (const st of AVATAR_SPEED_STATES) assert.ok(planSpeedStateClip(st, 1).clip.length > 0)

  assert.throws(() => planSpeedStateClip('fly', 1), RangeError)
  assert.throws(() => planSpeedStateClip('walk', NaN), RangeError)
})

test('planSpeedStateClip honors custom clipBindings tuning', () => {
  const tuning = {
    ...DEFAULT_ANIMATION_TUNING,
    clipBindings: { ...DEFAULT_ANIMATION_TUNING.clipBindings, jog: 'Run' },
  }
  const p = planSpeedStateClip('jog', 3.4, tuning)
  assert.equal(p.clip, 'Run')
  assert.ok(near(p.timeScale, 3.4 / 5.839, 1e-6))
})

test('yaw helpers + URL resolution', () => {
  assert.ok(near(normalizeYaw(0), 0))
  assert.ok(near(normalizeYaw(Math.PI * 2), 0))
  assert.ok(near(normalizeYaw(Math.PI), -Math.PI))
  assert.ok(near(normalizeYaw(Math.PI * 2.5), Math.PI / 2))
  assert.ok(near(normalizeYaw(-Math.PI * 1.5), Math.PI / 2))
  assert.ok(near(angleDelta(3.1, -3.1), 0.08318530717958632, 1e-9))
  assert.ok(near(angleDelta(-3.1, 3.1), -0.08318530717958632, 1e-9))
  assert.ok(near(angleDelta(0, Math.PI / 2), Math.PI / 2))

  assert.equal(DEFAULT_AVATAR_URL, './data/avatar/taishan-xingzhe.glb')
  assert.equal(resolveAvatarUrl(), DEFAULT_AVATAR_URL)
  assert.equal(resolveAvatarUrl({ url: 'taishan-xingzhe.glb' }), './data/avatar/taishan-xingzhe.glb')
  assert.equal(resolveAvatarUrl({ url: 'taishan-xingzhe.glb', baseUrl: '/x/' }), '/x/taishan-xingzhe.glb')
  assert.equal(resolveAvatarUrl({ url: '/data/avatar/taishan-xingzhe.glb' }), '/data/avatar/taishan-xingzhe.glb')
  assert.equal(resolveAvatarUrl({ url: 'https://cdn.example/a.glb' }), 'https://cdn.example/a.glb')
  assert.equal(resolveAvatarUrl({ url: './other.glb' }), './other.glb')
})

// ---------------------------------------------------------------------------
// C. Pose / attach / visibility
// ---------------------------------------------------------------------------

test('constructor applies initial pose + visibility to the rig', () => {
  const rig = new FakeRig()
  const v = new AvatarVisual(rig, { position: { x: 1, y: 2, z: 3 }, yaw: Math.PI / 2, scale: 1.2, visible: false })
  const s = v.snapshot()
  assert.equal(s.version, AVATAR_VISUAL_VERSION)
  assert.equal(s.ready, true)
  assert.equal(s.disposed, false)
  assert.equal(s.pose.x, 1); assert.equal(s.pose.y, 2); assert.equal(s.pose.z, 3)
  assert.ok(near(s.pose.yaw, Math.PI / 2)); assert.equal(s.pose.scale, 1.2)
  assert.equal(s.visible, false)
  assert.deepEqual(rig.transform, { x: 1, y: 2, z: 3, yaw: Math.PI / 2, scale: 1.2 })
  assert.equal(rig.visible, false)
  assert.equal(s.clip, null)
  assert.equal(s.mode, null)
})

test('setPosition / setYaw / setScale / setPose / setVisible update rig + snapshot', () => {
  const rig = new FakeRig()
  const v = makeVisual(rig)
  v.setPosition(4, 0.5, -2)
  assert.deepEqual(v.snapshot().pose, { x: 4, y: 0.5, z: -2, yaw: 0, scale: 1 })
  v.setYaw(-Math.PI / 2)
  assert.ok(near(v.snapshot().pose.yaw, -Math.PI / 2))
  assert.ok(near(rig.transform.yaw, -Math.PI / 2))
  v.setYaw(5 * Math.PI)
  assert.ok(near(v.snapshot().pose.yaw, -Math.PI), 'yaw normalised to [-PI,PI)')
  v.setScale(1.5)
  assert.equal(rig.transform.scale, 1.5)
  v.setPose({ x: 7, scale: 0.8 })
  assert.equal(v.snapshot().pose.x, 7)
  assert.equal(v.snapshot().pose.z, -2)
  assert.equal(v.snapshot().pose.scale, 0.8)
  v.setVisible(false)
  assert.equal(rig.visible, false)
  assert.equal(v.snapshot().visible, false)
  v.setVisible(true)
  assert.equal(rig.visible, true)

  assert.throws(() => v.setPosition(NaN, 0, 0), RangeError)
  assert.throws(() => v.setYaw(Infinity), RangeError)
  assert.throws(() => v.setScale(0), RangeError)
  assert.throws(() => v.setScale(-1), RangeError)
  assert.throws(() => v.setScale(NaN), RangeError)
})

test('attach(parent) sets the rig parent, tracks its label, detach clears it', () => {
  const rig = new FakeRig()
  const v = makeVisual(rig)
  const carrier = { name: 'carrier-node' }
  v.attach(carrier)
  assert.equal(rig.parent, carrier)
  assert.equal(v.snapshot().parent, 'carrier-node')
  assert.equal(rig.parentCalls.length, 1)
  v.detach()
  assert.equal(rig.parent, null)
  assert.equal(v.snapshot().parent, null)
  v.attach(null)
  assert.equal(v.snapshot().parent, null)
})

test('snapshot is a defensive copy (pose / weights / clips)', () => {
  const rig = new FakeRig()
  const v = makeVisual(rig)
  v.playClip('Idle', { fadeSeconds: 0 })
  const s1 = v.snapshot()
  s1.pose.x = 999; s1.weights.Idle = 0; s1.clips.push('Hacked')
  const s2 = v.snapshot()
  assert.equal(s2.pose.x, 0)
  assert.equal(s2.weights.Idle, 1)
  assert.equal(s2.clips.length, 8)
})

// ---------------------------------------------------------------------------
// D. Manual clips, cross-fade, one-shot
// ---------------------------------------------------------------------------

test('playClip starts the named clip, defaults loop from manifest, and rejects unknown clips', () => {
  const rig = new FakeRig()
  const v = makeVisual(rig)
  v.playClip('Walk')
  let s = v.snapshot()
  assert.equal(s.clip, 'Walk'); assert.equal(s.loop, true); assert.equal(s.timeScale, 1); assert.equal(s.mode, 'clip')
  assert.deepEqual(s.weights, { Walk: 1 })
  assert.equal(rig.groups.get('Walk').plays, 1)
  assert.equal(rig.groups.get('Walk').loop, true)
  assert.deepEqual(rig.playing(), ['Walk'])

  v.playClip('TurnLeft')
  s = v.snapshot()
  assert.equal(s.clip, 'TurnLeft')
  assert.equal(s.loop, false, 'TurnLeft is a one-shot per manifest')
  assert.equal(s.transitions, 2)
  assert.deepEqual(s.weights, { Walk: 1, TurnLeft: 0 })
  assert.equal(s.fade.from, 'Walk')
  assert.equal(s.fade.to, 'TurnLeft')

  v.playClip('Jump', { speedRatio: 1.4, fadeSeconds: 0 })
  s = v.snapshot()
  assert.equal(s.clip, 'Jump'); assert.equal(s.loop, false); assert.equal(s.timeScale, 1.4)
  assert.deepEqual(s.weights, { Jump: 1 })
  assert.equal(rig.groups.get('Walk').playing, false, 'hard cut stops the previous clip')
  assert.equal(rig.groups.get('TurnLeft').playing, false)
  assert.deepEqual(rig.playing(), ['Jump'])

  assert.throws(() => v.playClip('Moonwalk'), /unknown clip "Moonwalk".*Idle/)
  assert.throws(() => v.playClip(''), /unknown clip/)
})

test('playClip same clip updates speedRatio without restart; restart:true restarts', () => {
  const rig = new FakeRig()
  const v = makeVisual(rig)
  v.playClip('Walk', { fadeSeconds: 0 })
  assert.equal(v.snapshot().transitions, 1)
  v.playClip('Walk', { speedRatio: 1.5 })
  assert.equal(v.snapshot().transitions, 1)
  assert.equal(v.snapshot().timeScale, 1.5)
  assert.equal(rig.groups.get('Walk').speedRatio, 1.5)
  assert.equal(rig.groups.get('Walk').plays, 1)
  v.playClip('Walk', { restart: true, fadeSeconds: 0 })
  assert.equal(v.snapshot().transitions, 2)
  assert.equal(rig.groups.get('Walk').plays, 2)
  assert.equal(v.snapshot().timeScale, 1)
})

test('cross-fade weights ramp linearly over fadeSeconds and the old clip is stopped', () => {
  const rig = new FakeRig()
  const v = makeVisual(rig)
  v.playClip('Idle', { fadeSeconds: 0 })
  v.playClip('Walk', { fadeSeconds: 0.2 })
  let s = v.snapshot()
  assert.deepEqual(s.weights, { Idle: 1, Walk: 0 })
  assert.equal(s.fade.from, 'Idle'); assert.equal(s.fade.to, 'Walk'); assert.equal(s.fade.progress, 0)

  v.update(0.1)
  s = v.snapshot()
  assert.ok(near(s.weights.Idle, 0.5, 1e-9)); assert.ok(near(s.weights.Walk, 0.5, 1e-9))
  assert.ok(near(s.fade.progress, 0.5, 1e-9))
  assert.deepEqual(rig.playing().sort(), ['Idle', 'Walk'])
  assert.equal(rig.groups.get('Walk').plays, 1)

  v.update(0.1)
  s = v.snapshot()
  assert.deepEqual(s.weights, { Walk: 1 })
  assert.equal(s.fade, null)
  assert.equal(rig.groups.get('Idle').playing, false)
  assert.deepEqual(rig.playing(), ['Walk'])
})

test('fade in progress -> another clip change starts a fresh fade from the current clip', () => {
  const rig = new FakeRig()
  const v = makeVisual(rig)
  v.playClip('Idle', { fadeSeconds: 0 })
  v.playClip('Walk', { fadeSeconds: 0.2 })
  v.update(0.1) // Idle .5 / Walk .5
  v.playClip('Run', { fadeSeconds: 0.2 })
  let s = v.snapshot()
  assert.equal(s.clip, 'Run')
  assert.equal(s.fade.from, 'Walk')
  assert.deepEqual(s.weights, { Walk: 1, Run: 0 })
  assert.equal(rig.groups.get('Idle').playing, false, 'older fade source is stopped')
  v.update(0.2)
  s = v.snapshot()
  assert.deepEqual(s.weights, { Run: 1 })
  assert.deepEqual(rig.playing(), ['Run'])
})

test('manual one-shot auto-returns to Idle once the clip ends (e.g. Jump / TurnLeft)', () => {
  const rig = new FakeRig()
  const v = makeVisual(rig)
  v.playClip('Jump', { fadeSeconds: 0 })
  assert.equal(v.snapshot().clip, 'Jump')
  v.update(0.5)
  assert.equal(v.snapshot().clip, 'Jump', 'still playing -> stays Jump')
  rig.endClip('Jump')
  assert.equal(v.snapshot().clip, 'Jump', 'snapshot before update still shows Jump')
  v.update(DT)
  const s = v.snapshot()
  assert.equal(s.clip, 'Idle')
  assert.equal(s.loop, true)
  assert.equal(s.fade.from, 'Jump')
  v.update(1)
  assert.deepEqual(v.snapshot().weights, { Idle: 1 })
  assert.deepEqual(rig.playing(), ['Idle'])
})

// ---------------------------------------------------------------------------
// E. setSpeedState
// ---------------------------------------------------------------------------

test('setSpeedState picks clip by state and matches playback rate to speed', () => {
  const rig = new FakeRig()
  const v = makeVisual(rig)
  v.setSpeedState('walk', { speed: 1.35, fadeSeconds: 0 })
  let s = v.snapshot()
  assert.equal(s.clip, 'Walk'); assert.equal(s.mode, 'speedState'); assert.equal(s.speedState, 'walk')
  assert.ok(near(s.timeScale, 1.35 / 1.495, 1e-6)); assert.equal(s.speed, 1.35)

  v.setSpeedState('walk', { speed: 0.8 })
  s = v.snapshot()
  assert.equal(s.clip, 'WalkSlow'); assert.equal(s.speedState, 'walk')
  assert.ok(near(s.timeScale, 0.8 / 1.012, 1e-6))
  assert.equal(s.fade.from, 'Walk')

  v.setSpeedState('jog', { speed: 3.4, fadeSeconds: 0 })
  s = v.snapshot()
  assert.equal(s.clip, 'RunJog'); assert.equal(s.speedState, 'jog')
  assert.ok(near(s.timeScale, 3.4 / 2.88, 1e-6))

  v.setSpeedState('run', { speed: 5.0, fadeSeconds: 0 })
  s = v.snapshot()
  assert.equal(s.clip, 'Run'); assert.equal(s.speedState, 'run')
  assert.ok(near(s.timeScale, 5.0 / 5.839, 1e-6))

  v.setSpeedState('sprint', { speed: 6.0, fadeSeconds: 0 })
  s = v.snapshot()
  assert.equal(s.clip, 'Run'); assert.equal(s.speedState, 'sprint')
  assert.ok(near(s.timeScale, 6.0 / 5.839, 1e-6))

  v.setSpeedState('idle')
  s = v.snapshot()
  assert.equal(s.clip, 'Idle'); assert.equal(s.timeScale, 1); assert.equal(s.speedState, 'idle')

  v.setSpeedState('walk')
  assert.equal(v.snapshot().speed, 1.35, 'default speed for walk is the B5 tier')
  assert.equal(v.snapshot().clip, 'Walk')

  assert.throws(() => v.setSpeedState('fly'), RangeError)
  assert.throws(() => v.setSpeedState('walk', { speed: NaN }), RangeError)
})

test('manual update() advances snapshot clipTime via the rig clock', () => {
  const rig = new FakeRig()
  const v = makeVisual(rig)
  v.playClip('Walk', { fadeSeconds: 0, speedRatio: 2 })
  rig.advance(0.5)
  assert.equal(v.snapshot().clipTime, 1.0)
  v.update(DT)
  assert.equal(v.snapshot().clipTime, 1.0)
})

// ---------------------------------------------------------------------------
// F. updateFromPlayer: state machine
// ---------------------------------------------------------------------------

test('updateFromPlayer: idle -> speed 6 -> sprint clip Run via walk/jog/run state chain', () => {
  const rig = new FakeRig()
  const v = makeVisual(rig)
  const snaps = runTicks(v, { x: 0, y: 0, z: 0, yaw: 0, speed: 6, grounded: true }, 120)
  const changes = firstStateChanges(snaps)
  const states = changes.map((c) => c.state)
  assert.deepEqual(states, ['idle', 'walk', 'jog', 'run', 'sprint'], 'one band at a time with 0.06 s dwell')
  assert.deepEqual(changes.map((c) => c.clip), ['Idle', 'Walk', 'RunJog', 'Run', 'Run'])
  const last = snaps[snaps.length - 1]
  assert.equal(last.mode, 'player')
  assert.equal(last.state, 'sprint')
  assert.equal(last.speedState, 'sprint')
  assert.equal(last.clip, 'Run')
  assert.equal(last.loop, true)
  assert.ok(near(last.timeScale, 6.0 / 5.839, 1e-6), 'timeScale = speed/naturalSpeed for Run')
  assert.equal(last.terrain, 'flat')
  assert.equal(last.stateKey, 'sprint')
  assert.deepEqual(rig.playing(), ['Run'])
  assert.equal(last.fade, null, 'cross-fades completed within 2 s')
})

test('updateFromPlayer: speed 5 -> run, 3.4 -> jog/RunJog, 1.35 -> walk/Walk, 0.8 -> WalkSlow, 0 -> Idle', () => {
  const rig = new FakeRig()
  const v = makeVisual(rig)
  runTicks(v, { speed: 0, grounded: true }, 5)
  let s = v.snapshot()
  assert.equal(s.state, 'idle'); assert.equal(s.clip, 'Idle')

  runTicks(v, { speed: 5.0, grounded: true }, 90)
  s = v.snapshot()
  assert.equal(s.state, 'run'); assert.equal(s.clip, 'Run')
  assert.ok(near(s.timeScale, 5.0 / 5.839, 1e-6))

  runTicks(v, { speed: 3.4, grounded: true }, 90)
  s = v.snapshot()
  assert.equal(s.state, 'jog'); assert.equal(s.clip, 'RunJog')
  assert.ok(near(s.timeScale, 3.4 / 2.88, 1e-6))

  runTicks(v, { speed: 1.35, grounded: true }, 90)
  s = v.snapshot()
  assert.equal(s.state, 'walk'); assert.equal(s.clip, 'Walk')
  assert.ok(near(s.timeScale, 1.35 / 1.495, 1e-6))

  const slow = runTicks(v, { speed: 0.8, grounded: true }, 20)
  s = slow[slow.length - 1]
  assert.equal(s.state, 'walk'); assert.equal(s.clip, 'WalkSlow')
  assert.ok(near(s.timeScale, 0.8 / 1.012, 1e-6))

  runTicks(v, { speed: 0, grounded: true }, 20)
  s = v.snapshot()
  assert.equal(s.state, 'idle'); assert.equal(s.clip, 'Idle')
  assert.equal(s.timeScale, 1)
})

test('updateFromPlayer: hysteresis holds the band and dwell prevents single-tick flicker', () => {
  const rig = new FakeRig()
  const v = makeVisual(rig)
  runTicks(v, { speed: 1.35, grounded: true }, 30)
  assert.equal(v.snapshot().state, 'walk')
  // one spike tick to 6 m/s: dwell 0.06 s is not reached -> stays walk
  v.updateFromPlayer({ speed: 6, grounded: true }, DT)
  assert.equal(v.snapshot().state, 'walk')
  runTicks(v, { speed: 1.35, grounded: true }, 10)
  assert.equal(v.snapshot().state, 'walk')
  // speed in the band [2.2,2.6) stays walk because walkToJog is 2.6
  runTicks(v, { speed: 2.4, grounded: true }, 60)
  assert.equal(v.snapshot().state, 'walk')
  // and after entering jog via 2.7, dropping to 2.4 stays jog until <= 2.2
  runTicks(v, { speed: 2.7, grounded: true }, 30)
  assert.equal(v.snapshot().state, 'jog')
  runTicks(v, { speed: 2.4, grounded: true }, 30)
  assert.equal(v.snapshot().state, 'jog')
  runTicks(v, { speed: 2.1, grounded: true }, 30)
  assert.equal(v.snapshot().state, 'walk')
})

test('updateFromPlayer applies x/y/z/yaw pose and leaves scale alone', () => {
  const rig = new FakeRig()
  const v = makeVisual(rig, { scale: 1.25 })
  const s = v.updateFromPlayer({ x: 3.5, y: 0.4, z: -2.5, yaw: 0.75, speed: 0, grounded: true }, DT)
  assert.deepEqual(s.pose, { x: 3.5, y: 0.4, z: -2.5, yaw: 0.75, scale: 1.25 })
  assert.deepEqual(rig.transform, s.pose)
  // sample without x/y/z/yaw keeps the last pose
  v.updateFromPlayer({ speed: 0 }, DT)
  assert.deepEqual(v.snapshot().pose, { x: 3.5, y: 0.4, z: -2.5, yaw: 0.75, scale: 1.25 })
  // yaw is normalised
  const s2 = v.updateFromPlayer({ yaw: Math.PI * 2 + 0.5, speed: 0 }, DT)
  assert.ok(near(s2.pose.yaw, 0.5))
})

test('updateFromPlayer: slope changes timeScale + terrain/stateKey (hysteresis)', () => {
  const v = makeVisual(new FakeRig())
  runTicks(v, { speed: 1.35, grounded: true, slopeRadians: 0 }, 30)
  assert.equal(v.snapshot().terrain, 'flat')
  assert.equal(v.snapshot().stateKey, 'walk')

  runTicks(v, { speed: 1.35, grounded: true, slopeRadians: 0.3 }, 20)
  let s = v.snapshot()
  assert.equal(s.state, 'walk')
  assert.equal(s.terrain, 'uphill')
  assert.equal(s.stateKey, 'walk_uphill')
  assert.ok(near(s.timeScale, (1.35 / 1.495) * (1 + 0.3 * 0.5), 1e-6), 'slope factor 1 + clamp(slope)*0.5')

  // slope below exit threshold (2 deg) leaves uphill for flat (terrain hysteresis)
  runTicks(v, { speed: 1.35, grounded: true, slopeRadians: 0.01 }, 30)
  assert.equal(v.snapshot().terrain, 'flat')
  assert.equal(v.snapshot().stateKey, 'walk')
  runTicks(v, { speed: 1.35, grounded: true, slopeRadians: 0 }, 30)
  assert.equal(v.snapshot().terrain, 'flat')
})

test('updateFromPlayer: stairs signal selects stairs terrain keys', () => {
  const v = makeVisual(new FakeRig())
  runTicks(v, { speed: 1.35, grounded: true, stairs: 'up' }, 30)
  assert.equal(v.snapshot().terrain, 'stairsUp')
  assert.equal(v.snapshot().stateKey, 'walk_stairsUp')
  runTicks(v, { speed: 1.35, grounded: true, stairs: 'down' }, 10)
  assert.equal(v.snapshot().stateKey, 'walk_stairsDown')
})

test('updateFromPlayer: jump -> fall -> land -> idle with the Jump clip (loop=false) then Idle', () => {
  const v = makeVisual(new FakeRig())
  runTicks(v, { speed: 0, grounded: true }, 5)
  assert.equal(v.snapshot().state, 'idle')

  const seen = []
  let vy = 5.2
  const jumpSnaps = runTicks(v, () => {
    const smp = { speed: 0, grounded: false, vy }
    vy -= 9.81 * DT
    return smp
  }, 64)
  for (const s of jumpSnaps) seen.push(s.state)
  // W5: upward speed must persist for jumpRiseConfirmSeconds (2 ticks @60 Hz) before a
  // jump is confirmed; the first rising tick stays grounded (one-tick spikes cannot jump).
  assert.equal(seen[0], 'idle', 'first rising tick is not a confirmed jump (W5 sustained-rise gate)')
  assert.equal(seen[1], 'jump', 'sustained rising vertical speed confirms the jump')
  assert.ok(seen.includes('fall'), 'vy <= 0 transitions jump -> fall')
  const jumpSnap = jumpSnaps.find((s) => s.state === 'jump')
  assert.ok(jumpSnap, 'a jump state was entered')
  assert.equal(jumpSnap.clip, 'Jump')
  assert.equal(jumpSnap.loop, false)
  assert.equal(jumpSnap.airborne, true)
  assert.equal(jumpSnap.mode, 'player')

  const landTick = v.updateFromPlayer({ speed: 0, grounded: true, landed: true, landingSpeed: 5.2, airTime: 1.06 }, DT)
  assert.equal(landTick.state, 'land')
  assert.equal(landTick.clip, 'Jump', 'land reuses the Jump clip (binds land -> Jump)')
  assert.equal(landTick.airborne, false)
  assert.equal(landTick.loop, false)

  const after = runTicks(v, { speed: 0, grounded: true }, 40)
  assert.ok(after.some((s) => s.state === 'idle'), 'land hold ends -> idle')
  const last = after[after.length - 1]
  assert.equal(last.state, 'idle')
  assert.equal(last.clip, 'Idle')
  assert.equal(last.loop, true)
  assert.deepEqual(v.snapshot().weights, { Idle: 1 })
})

// ---------------------------------------------------------------------------
// W5 loco-smooth: grounding tolerance (support hysteresis) + sustained-rise jump gate
// ---------------------------------------------------------------------------

test('W5 grounding tolerance: a 1–2 tick grounded blip while running stays Run (no jump/fall/land)', () => {
  const v = makeVisual(new FakeRig())
  runTicks(v, { speed: 5.0, grounded: true }, 90)
  assert.equal(v.snapshot().state, 'run')
  assert.equal(v.snapshot().clip, 'Run')
  v.drainAnimationEvents()

  const blip = runTicks(v, { speed: 5.0, grounded: false, vy: -0.1635 }, 2)
  for (const s of blip) {
    assert.equal(s.state, 'run', 'tolerated support blip keeps the locomotion state')
    assert.equal(s.clip, 'Run')
    assert.equal(s.airborne, false)
  }
  // Ground returns with a landed cue (the PlayerController emits one after a phantom fall).
  const back = v.updateFromPlayer({ speed: 5.0, grounded: true, landed: true, landingSpeed: 0.327, airTime: 0.033 }, DT)
  assert.equal(back.state, 'run', 'returning ground after a tolerated loss must not enter land')
  assert.equal(back.clip, 'Run')
  const events = v.drainAnimationEvents()
  assert.equal(events.filter((e) => e.type === 'landing').length, 0, 'no landing event for a tolerated blip')
  assert.equal(events.filter((e) => e.type === 'stateChange' && ['jump', 'fall', 'land'].includes(e.to)).length, 0, 'no jump/fall/land transition')
  const after = runTicks(v, { speed: 5.0, grounded: true }, 30)
  assert.ok(after.every((s) => s.state === 'run'), 'gait continues without a residual land hold')
})

test('W5 grounding tolerance: a loss longer than the grace still enters fall -> land', () => {
  const v = makeVisual(new FakeRig())
  runTicks(v, { speed: 5.0, grounded: true }, 90)
  const loss = runTicks(v, { speed: 5.0, grounded: false, vy: -0.1635 }, 12) // 0.2 s > 0.1 s grace
  const states = loss.map((s) => s.state)
  assert.ok(states.includes('fall'), 'persistent ungrounded still falls')
  assert.equal(states[states.length - 1], 'fall')
  const land = v.updateFromPlayer({ speed: 5.0, grounded: true, landed: true, landingSpeed: 1.5 }, DT)
  assert.equal(land.state, 'land')
})

test('W5 grounding tolerance: groundingGraceSeconds=0 restores immediate fall on the first lost tick', () => {
  const v = makeVisual(new FakeRig(), { groundingGraceSeconds: 0 })
  runTicks(v, { speed: 5.0, grounded: true }, 90)
  const s = v.updateFromPlayer({ speed: 5.0, grounded: false, vy: -0.1635 }, DT)
  assert.equal(s.state, 'fall')
})

test('W5 jump gate: a one-tick rising blip does not jump; sustained rise does; 0 disables the gate', () => {
  const v = makeVisual(new FakeRig())
  runTicks(v, { speed: 0, grounded: true }, 10)
  const one = v.updateFromPlayer({ speed: 0, grounded: false, vy: 0.9 }, DT)
  assert.equal(one.state, 'idle', 'a single rising tick is tolerated, not a jump')
  v.updateFromPlayer({ speed: 0, grounded: true }, DT)
  const a = v.updateFromPlayer({ speed: 0, grounded: false, vy: 0.9 }, DT)
  const b = v.updateFromPlayer({ speed: 0, grounded: false, vy: 0.8 }, DT)
  assert.equal(a.state, 'idle')
  assert.equal(b.state, 'jump')

  const legacy = makeVisual(new FakeRig(), { jumpRiseConfirmSeconds: 0 })
  runTicks(legacy, { speed: 0, grounded: true }, 10)
  const imm = legacy.updateFromPlayer({ speed: 0, grounded: false, vy: 5.2 }, DT)
  assert.equal(imm.state, 'jump', 'jumpRiseConfirmSeconds=0 restores the immediate rule')
})

test('updateFromPlayer: turn states are OFF by default even with rapid yaw changes', () => {
  const v = makeVisual(new FakeRig())
  for (let i = 0; i < 60; i++) {
    v.updateFromPlayer({ speed: 0, grounded: true, yaw: i * 0.05 }, DT)
  }
  assert.equal(v.snapshot().state, 'idle')
  assert.equal(v.snapshot().clip, 'Idle')
  assert.equal(v.snapshot().turnRate, 0)
})

test('enableTurnInPlace: yaw delta drives turn state, TurnLeft clip, and releases to idle', () => {
  const v = makeVisual(new FakeRig(), { enableTurnInPlace: true })
  for (let i = 0; i < 10; i++) v.updateFromPlayer({ speed: 0, grounded: true, yaw: 0 }, DT)
  let sawTurn = null
  for (let i = 0; i < 40; i++) {
    const yaw = (i + 1) * 0.02 // 1.2 rad/s at 60 Hz
    const s = v.updateFromPlayer({ speed: 0, grounded: true, yaw }, DT)
    if (s.state === 'turn' && !sawTurn) sawTurn = s
  }
  assert.ok(sawTurn, 'turn state entered')
  assert.equal(sawTurn.clip, 'TurnLeft')
  assert.equal(sawTurn.loop, false)
  assert.equal(sawTurn.turnRate > 0.5, true)
  assert.equal(sawTurn.stateKey, 'turn')
  // stop rotating -> turnRate decays below turnExitRate -> idle
  let s = null
  const yawNow = 40 * 0.02
  for (let i = 0; i < 90; i++) s = v.updateFromPlayer({ speed: 0, grounded: true, yaw: yawNow }, DT)
  assert.equal(s.state, 'idle')
  assert.equal(s.clip, 'Idle')
  assert.ok(Math.abs(s.turnRate) < 0.35)
})

test('updateFromPlayer(double-check): zero dt is accepted and does not advance state', () => {
  const v = makeVisual(new FakeRig())
  v.updateFromPlayer({ speed: 0 }, DT)
  const before = v.snapshot()
  const s = v.updateFromPlayer({ speed: 6, grounded: true }, 0)
  assert.equal(s.state, before.state)
  assert.equal(s.clip, before.clip)
  assert.throws(() => v.updateFromPlayer({ speed: 0 }, -1), RangeError)
  assert.throws(() => v.updateFromPlayer({ speed: 0 }, NaN), RangeError)
})

// ---------------------------------------------------------------------------
// G. dispose / lifecycle
// ---------------------------------------------------------------------------

test('dispose stops the rig, clears state, and refuses further mutations', () => {
  const rig = new FakeRig()
  const v = makeVisual(rig)
  v.playClip('Idle', { fadeSeconds: 0 })
  v.dispose()
  assert.equal(rig.disposed, true)
  const s = v.snapshot()
  assert.equal(s.disposed, true)
  assert.equal(s.ready, false)
  assert.equal(s.clip, null)
  assert.deepEqual(s.weights, {})
  assert.equal(s.fade, null)
  v.dispose() // idempotent
  assert.throws(() => v.setPosition(0, 0, 0), /disposed/)
  assert.throws(() => v.playClip('Idle'), /disposed/)
  assert.throws(() => v.update(0.1), /disposed/)
  assert.throws(() => v.updateFromPlayer({ speed: 0 }, 0.1), /disposed/)
  assert.throws(() => v.setSpeedState('idle'), /disposed/)
  assert.throws(() => v.attach(null), /disposed/)
})

test('snapshot fields are JSON-safe (no cycles) and include model info when the rig provides it', () => {
  const rig = new FakeRig()
  rig.model = {
    url: 'x.glb', loadMs: 1, meshes: 3, skinnedMeshes: 3, triangles: 7836, vertices: 4982,
    skeletons: 1, joints: 80, materials: 3, textures: 5, clips: [...AVATAR_CLIP_NAMES],
    clipDurations: { Idle: 11.6667 }, bounds: null,
  }
  const v = makeVisual(rig)
  const s = v.snapshot()
  assert.equal(s.model.joints, 80)
  assert.equal(s.model.clips.length, 8)
  const round = JSON.parse(JSON.stringify(s))
  assert.equal(round.model.triangles, 7836)
  assert.equal(round.ready, true)
})
