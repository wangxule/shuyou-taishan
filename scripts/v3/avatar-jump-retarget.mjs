/**
 * M11-D v2 Jump clip: retarget the CC0 Quaternius UAL1 jump set (Jump_Start /
 * Jump_Loop / Jump_Land) onto the Rocketbox skeleton and append a single
 * 'Jump' animation to public/v3/avatar/taishan-xingzhe.glb.
 *
 * UAL1's rest pose is a T-pose while Rocketbox rests in an A-pose, so plain
 * world-space copying would rotate the arms by the rest difference. Retarget
 * uses a hybrid retarget: torso/head/clavicles copy the world-space rotation delta
 * (W_tgt = W_src(t) * S^-1 * T); limbs aim the target's rest world direction to
 * the source's current child direction (T-pose vs A-pose rest would otherwise
 * overshoot). local = parent_world(t)^-1 * W_tgt(t). Pelvis translation is
 * mapped by the pelvis-height ratio and the avatar's Bip01 frame.
 *
 * Timeline (1.61 s): Jump_Start[0..0.25] + Jump_Loop[0..0.61] + Jump_Land[0..0.75].
 * Jump_Land starts at 0.86 s so its landing crouch (0.2 s in) lines up with the
 * physics jump landing (~1.06 s for vy=5.2, g=9.81).
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import * as THREE from 'three'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const gtReq = createRequire(path.join(root, '.tmp/gt/package.json'))
const { NodeIO } = await import(pathToFileURL(gtReq.resolve('@gltf-transform/core')).href)
const { ALL_EXTENSIONS } = await import(pathToFileURL(gtReq.resolve('@gltf-transform/extensions')).href)
const { MeshoptDecoder, MeshoptEncoder } = await import(pathToFileURL(gtReq.resolve('meshoptimizer')).href)
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })

const AVATAR = path.join(root, 'public/v3/avatar/taishan-xingzhe.glb')
const UAL1 = path.join(root, '.tmp/ual/UAL1_Standard.glb')

// Hybrid retarget table.
//  - delta: world-space rotation from the source's rest -> current, applied to the
//    target's rest world orientation:  W_tgt(t) = W_src(t) * S^-1 * T
//    (torso, head, clavicles: where the rest bone frames describe the same world axes).
//  - aim: rotate the target's rest world orientation so the bone's rest world direction
//    to its child matches the source's current world direction to its child.
//    (limbs: T-pose UAL1 rest vs A-pose Rocketbox rest would otherwise overshoot).
// Hands and toes follow their forearms/feet with their rest local pose.
const RETARGET = [
  { src: 'pelvis', tgt: 'Bip01 Pelvis', mode: 'delta' },
  { src: 'spine_01', tgt: 'Bip01 Spine', mode: 'delta' },
  { src: 'spine_02', tgt: 'Bip01 Spine1', mode: 'delta' },
  { src: 'spine_03', tgt: 'Bip01 Spine2', mode: 'delta' },
  { src: 'neck_01', tgt: 'Bip01 Neck', mode: 'delta' },
  { src: 'Head', tgt: 'Bip01 Head', mode: 'delta' },
  { src: 'clavicle_l', tgt: 'Bip01 L Clavicle', mode: 'delta' },
  { src: 'clavicle_r', tgt: 'Bip01 R Clavicle', mode: 'delta' },
  { src: 'upperarm_l', tgt: 'Bip01 L UpperArm', mode: 'aim', sChild: 'lowerarm_l', tChild: 'Bip01 L Forearm' },
  { src: 'lowerarm_l', tgt: 'Bip01 L Forearm', mode: 'aim', sChild: 'hand_l', tChild: 'Bip01 L Hand' },
  { src: 'thigh_l', tgt: 'Bip01 L Thigh', mode: 'aim', sChild: 'calf_l', tChild: 'Bip01 L Calf' },
  { src: 'calf_l', tgt: 'Bip01 L Calf', mode: 'aim', sChild: 'foot_l', tChild: 'Bip01 L Foot' },
  { src: 'foot_l', tgt: 'Bip01 L Foot', mode: 'aim', sChild: 'ball_l', tChild: 'Bip01 L Toe0' },
  { src: 'upperarm_r', tgt: 'Bip01 R UpperArm', mode: 'aim', sChild: 'lowerarm_r', tChild: 'Bip01 R Forearm' },
  { src: 'lowerarm_r', tgt: 'Bip01 R Forearm', mode: 'aim', sChild: 'hand_r', tChild: 'Bip01 R Hand' },
  { src: 'thigh_r', tgt: 'Bip01 R Thigh', mode: 'aim', sChild: 'calf_r', tChild: 'Bip01 R Calf' },
  { src: 'calf_r', tgt: 'Bip01 R Calf', mode: 'aim', sChild: 'foot_r', tChild: 'Bip01 R Foot' },
  { src: 'foot_r', tgt: 'Bip01 R Foot', mode: 'aim', sChild: 'ball_r', tChild: 'Bip01 R Toe0' },
]
const TARGET_BONES = RETARGET.map((r) => r.tgt)
const BY_TGT = new Map(RETARGET.map((r) => [r.tgt, r]))
function describe(doc) {
  const root = doc.getRoot()
  const nodes = root.listNodes()
  const byName = new Map(nodes.map((n) => [n.getName(), n]))
  const parent = new Map()
  for (const n of nodes) for (const c of n.listChildren()) parent.set(c.getName(), n.getName())
  const order = []
  const visit = (n) => { order.push(n.getName()); for (const c of n.listChildren()) visit(c) }
  for (const s of root.listScenes()) for (const n of s.listChildren()) visit(n)
  const restQ = new Map(), restT = new Map(), restS = new Map()
  for (const n of nodes) {
    const q = n.getRotation() || [0, 0, 0, 1]
    restQ.set(n.getName(), new THREE.Quaternion(q[0], q[1], q[2], q[3]).normalize())
    restT.set(n.getName(), new THREE.Vector3().fromArray(n.getTranslation() || [0, 0, 0]))
    restS.set(n.getName(), new THREE.Vector3().fromArray(n.getScale() || [1, 1, 1]))
  }
  const worldRestQ = new Map()
  const worldRestM = new Map()
  for (const name of order) {
    const p = parent.get(name)
    const lq = restQ.get(name)
    worldRestQ.set(name, (p ? worldRestQ.get(p).clone() : new THREE.Quaternion()).multiply(lq).normalize())
    const m = new THREE.Matrix4().compose(restT.get(name), lq, restS.get(name))
    if (p) m.premultiply(worldRestM.get(p))
    worldRestM.set(name, m)
  }
  return { byName, parent, order, restQ, restT, restS, worldRestQ, worldRestM }
}

const avDoc = await io.read(AVATAR)
const avRoot = avDoc.getRoot()
const avSk = describe(avDoc)
const srcDoc = await io.read(UAL1)
const srcSk = describe(srcDoc)

// animation tracks per source clip
const clipTracks = new Map()
for (const a of srcDoc.getRoot().listAnimations()) {
  const m = new Map()
  for (const ch of a.listChannels()) {
    const n = ch.getTargetNode()?.getName()
    if (!n) continue
    if (!m.has(n)) m.set(n, {})
    const s = ch.getSampler()
    m.get(n)[ch.getTargetPath()] = { times: s.getInput().getArray(), values: s.getOutput().getArray(), interp: s.getInterpolation() }
  }
  clipTracks.set(a.getName(), m)
}

function sampleVec(track, t, out) {
  const ts = track.times, v = track.values
  const stride = out.length
  const n = ts.length
  if (t <= ts[0]) { for (let k = 0; k < stride; k++) out[k] = v[k]; return out }
  if (t >= ts[n - 1]) { for (let k = 0; k < stride; k++) out[k] = v[(n - 1) * stride + k]; return out }
  let lo = 0, hi = n - 1
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ts[mid] <= t) lo = mid; else hi = mid }
  const a = (t - ts[lo]) / Math.max(ts[hi] - ts[lo], 1e-6)
  for (let k = 0; k < stride; k++) out[k] = v[lo * stride + k] + (v[hi * stride + k] - v[lo * stride + k]) * a
  return out
}
const qA = new THREE.Quaternion(), qB = new THREE.Quaternion()
function sampleQuat(track, t, out) {
  const ts = track.times, v = track.values; const n = ts.length
  if (t <= ts[0]) return out.fromArray(v, 0)
  if (t >= ts[n - 1]) return out.fromArray(v, (n - 1) * 4)
  let lo = 0, hi = n - 1
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ts[mid] <= t) lo = mid; else hi = mid }
  const a = (t - ts[lo]) / Math.max(ts[hi] - ts[lo], 1e-6)
  out.fromArray(v, lo * 4)
  qB.fromArray(v, hi * 4)
  return out.slerp(qB, a).normalize()
}

// source skeleton world orientations/matrices at time t for a given clip
function srcPose(clipName, t) {
  const tracks = clipTracks.get(clipName)
  const wq = new Map(), wm = new Map()
  const tmpT = new THREE.Vector3()
  const tmpQ = new THREE.Quaternion()
  for (const name of srcSk.order) {
    const tr = tracks.get(name)
    let lq = srcSk.restQ.get(name)
    if (tr && tr.rotation) lq = sampleQuat(tr.rotation, t, qA).clone()
    let lt = srcSk.restT.get(name)
    if (tr && tr.translation) { sampleVec(tr.translation, t, [0, 0, 0]); lt = new THREE.Vector3(tr.translation.values[0], tr.translation.values[1], tr.translation.values[2]) }
    void tmpT; void tmpQ
    const p = srcSk.parent.get(name)
    wq.set(name, (p ? wq.get(p).clone() : new THREE.Quaternion()).multiply(lq).normalize())
    const local = new THREE.Matrix4().compose(lt, lq, srcSk.restS.get(name))
    wm.set(name, p ? wm.get(p).clone().multiply(local) : local)
  }
  return { wq, wm }
}

// --- output timeline
const START = 0.25, LOOP_END = 0.86, LAND = 0.75
const TOTAL = LOOP_END + LAND
const FPS = 30
const N = Math.round(TOTAL * FPS) + 1
const times = new Float32Array(N)
for (let i = 0; i < N; i++) times[i] = i / FPS

const outQ = new Map(TARGET_BONES.map((n) => [n, new Float32Array(N * 4)]))
const outT = new Float32Array(N * 3)

const tgtBipWorld = avSk.worldRestM.get('Bip01')
const tgtBipInv = tgtBipWorld.clone().invert()
const srcPelvisRest = new THREE.Vector3().setFromMatrixPosition(srcSk.worldRestM.get('pelvis'))
const tgtPelvisRest = new THREE.Vector3().setFromMatrixPosition(avSk.worldRestM.get('Bip01 Pelvis'))
const scale = tgtPelvisRest.y / Math.max(srcPelvisRest.y, 1e-4)
console.log('pelvis rest src', srcPelvisRest.toArray().map((v) => +v.toFixed(3)), 'tgt', tgtPelvisRest.toArray().map((v) => +v.toFixed(3)), 'scale', scale.toFixed(3))

const wTgt = new Map()
const pWorld = new THREE.Vector3()
for (let i = 0; i < N; i++) {
  const t = times[i]
  let clipName, ct
  if (t < START) { clipName = 'Jump_Start'; ct = t }
  else if (t < LOOP_END) { clipName = 'Jump_Loop'; ct = t - START }
  else { clipName = 'Jump_Land'; ct = t - LOOP_END }
  const pose = srcPose(clipName, ct)
  // target world quats: hybrid retarget, parent-first over the target skeleton order
  for (const name of avSk.order) {
    const p = avSk.parent.get(name)
    const parentW = p ? wTgt.get(p) ?? avSk.worldRestQ.get(p) : new THREE.Quaternion()
    const spec = BY_TGT.get(name)
    if (!spec) {
      wTgt.set(name, avSk.worldRestQ.get(name).clone())
      continue
    }
    const T = avSk.worldRestQ.get(name)
    let wt
    if (spec.mode === 'delta') {
      const S = srcSk.worldRestQ.get(spec.src)
      wt = pose.wq.get(spec.src).clone().multiply(S.clone().invert()).multiply(T)
    } else {
      const sBone = new THREE.Vector3().setFromMatrixPosition(pose.wm.get(spec.src))
      const sChild = new THREE.Vector3().setFromMatrixPosition(pose.wm.get(spec.sChild))
      const srcDir = sChild.sub(sBone).normalize()
      const restDir = new THREE.Vector3().setFromMatrixPosition(avSk.worldRestM.get(spec.tChild))
        .sub(new THREE.Vector3().setFromMatrixPosition(avSk.worldRestM.get(name)))
        .normalize()
      const qa = new THREE.Quaternion().setFromUnitVectors(restDir, srcDir)
      wt = qa.multiply(T)
    }
    wTgt.set(name, wt)
    const local = parentW.clone().invert().multiply(wt).normalize()
    outQ.get(name).set([local.x, local.y, local.z, local.w], i * 4)
  }
  // pelvis translation: world target = tgtRest + (srcWorld - srcRest) * scale
  const sp = new THREE.Vector3().setFromMatrixPosition(pose.wm.get('pelvis'))
  pWorld.copy(tgtPelvisRest).addScaledVector(sp.clone().sub(srcPelvisRest), scale)
  const localT = pWorld.clone().applyMatrix4(tgtBipInv)
  outT[i * 3] = localT.x; outT[i * 3 + 1] = localT.y; outT[i * 3 + 2] = localT.z
}

// --- append the Jump animation to the avatar doc
const buffer = avRoot.listBuffers()[0]
const nodeByName = new Map(avRoot.listNodes().map((n) => [n.getName(), n]))
for (const a of avRoot.listAnimations()) if (a.getName() === 'Jump') { for (const c of a.listChannels()) c.dispose(); for (const s of a.listSamplers()) s.dispose(); a.dispose() }
const timesAcc = avDoc.createAccessor('Jump_time').setType('SCALAR').setArray(times).setBuffer(buffer)
const anim = avDoc.createAnimation('Jump')
{
  const outAcc = avDoc.createAccessor('Jump_pelvis_translation').setType('VEC3').setArray(outT).setBuffer(buffer)
  const sampler = avDoc.createAnimationSampler().setInput(timesAcc).setOutput(outAcc).setInterpolation('LINEAR')
  anim.addSampler(sampler).addChannel(avDoc.createAnimationChannel().setTargetNode(nodeByName.get('Bip01 Pelvis')).setTargetPath('translation').setSampler(sampler))
}
for (const name of TARGET_BONES) {
  const outAcc = avDoc.createAccessor('Jump_' + name + '_rot').setType('VEC4').setArray(outQ.get(name)).setBuffer(buffer)
  const sampler = avDoc.createAnimationSampler().setInput(timesAcc).setOutput(outAcc).setInterpolation('LINEAR')
  anim.addSampler(sampler).addChannel(avDoc.createAnimationChannel().setTargetNode(nodeByName.get(name)).setTargetPath('rotation').setSampler(sampler))
}
anim.setExtras({ loop: false, naturalSpeed: null, source: 'UAL1 Jump_Start[0..0.25]+Jump_Loop[0..0.61]+Jump_Land[0..0.75] (Quaternius, CC0)' })
await io.write(AVATAR, avDoc)
const sha = crypto.createHash('sha256').update(fs.readFileSync(AVATAR)).digest('hex')
console.log('appended Jump: total', TOTAL, 's,', N, 'keys;', TARGET_BONES.length, 'bone tracks; bytes', fs.statSync(AVATAR).size, sha.slice(0, 16))
const info = path.join(root, '.tmp/rb-src/v2-build-info.json')
if (fs.existsSync(info)) { const j = JSON.parse(fs.readFileSync(info, 'utf8')); const clips = j.clips.filter((c) => c.name !== 'Jump'); clips.push({ name: 'Jump', durationSec: +TOTAL.toFixed(4), loop: false, naturalSpeed: null, source: 'UAL1 Jump_Start/Loop/Land', channels: TARGET_BONES.length + 1 }); j.clips = clips; j.sha = sha; j.outBytes = fs.statSync(AVATAR).size; fs.writeFileSync(info, JSON.stringify(j, null, 2)) }