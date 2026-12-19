/**
 * M11-D v2 avatar build: retarget Rocketbox motion clips onto the HF Rocketbox
 * avatar (`codepawl/rocketbox-avatars-glb`, MIT) and merge them into one plain
 * GLB (no meshopt required) ready for the existing GLTFLoader integration.
 *
 * Sources:
 *   - avatar: HF codepawl/rocketbox-avatars-glb objects/male-adult-05/male-adult-05.glb
 *   - clips: Microsoft Rocketbox FBX -> Blender pipeline/convert-anim.py (ch-bas/rocketbox-threejs)
 *
 * The two conversions use different local rest bases for the same world rest
 * pose (world joint positions match, world rest rotations differ ~150 deg).
 * Clips are therefore retargeted in world space: D(t) = W_old(t) * W_old_rest^-1,
 * W_new(t) = D(t) * W_new_rest, local_new(t) = W_new_parent(t)^-1 * W_new(t).
 * Pelvis translation is mapped through the new Bip01 rest matrix; walk/run
 * travel is removed (in-place) and recorded as the clip's natural speed.
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import * as THREE from 'three'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const gtDir = path.join(root, '.tmp/gt')
const gtRequire = createRequire(path.join(gtDir, 'package.json'))
const { NodeIO } = await import(pathToFileURL(gtRequire.resolve('@gltf-transform/core')).href)
const { ALL_EXTENSIONS } = await import(pathToFileURL(gtRequire.resolve('@gltf-transform/extensions')).href)
const { MeshoptDecoder, MeshoptEncoder } = await import(pathToFileURL(gtRequire.resolve('meshoptimizer')).href)

const SRC = path.join(root, '.tmp/rb-src')
const AVATAR_SRC = path.join(root, '.tmp/rb-avatar-05.glb')
const OUT = path.join(root, 'public/v3/avatar/taishan-xingzhe.glb')
const MANIFEST_OUT = path.join(root, 'public/v3/avatar/avatar-manifest.json')

// clip file -> final clip name + options
const CLIPS = [
  { file: 'idle.glb', name: 'Idle', loop: true, inPlace: false },
  { file: 'walk_fast.glb', name: 'Walk', loop: true, inPlace: true },
  { file: 'run_fast.glb', name: 'Run', loop: true, inPlace: true },
  { file: 'walk.glb', name: 'WalkSlow', loop: true, inPlace: true },
  { file: 'run.glb', name: 'RunJog', loop: true, inPlace: true },
  { file: 'turn_left_90.glb', name: 'TurnLeft', loop: false, inPlace: false },
  { file: 'turn_right_90.glb', name: 'TurnRight', loop: false, inPlace: false },
]
if (fs.existsSync(path.join(SRC, 'jump.glb'))) CLIPS.push({ file: 'jump.glb', name: 'Jump', loop: false, inPlace: true })

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
const avatarDoc = await io.read(AVATAR_SRC)
const avatarRoot = avatarDoc.getRoot()
const meshoptExt = avatarRoot.listExtensionsUsed().find((e) => e.extensionName === 'EXT_meshopt_compression')
if (meshoptExt) meshoptExt.dispose()

// --- generic skeleton description (world rest quats, hierarchy, rest matrices)
function describeSkeleton(doc) {
  const root = doc.getRoot()
  const nodes = root.listNodes()
  const byName = new Map(nodes.map((n) => [n.getName(), n]))
  const parentOf = new Map()
  for (const n of nodes) for (const c of n.listChildren()) parentOf.set(c.getName(), n.getName())
  const order = []
  const visit = (n) => { order.push(n.getName()); for (const c of n.listChildren()) visit(c) }
  for (const scene of root.listScenes()) for (const n of scene.listChildren()) visit(n)
  const restQ = new Map()
  const restT = new Map()
  const restS = new Map()
  for (const n of nodes) {
    const q = n.getRotation() || [0, 0, 0, 1]
    restQ.set(n.getName(), new THREE.Quaternion(q[0], q[1], q[2], q[3]).normalize())
    restT.set(n.getName(), new THREE.Vector3().fromArray(n.getTranslation() || [0, 0, 0]))
    restS.set(n.getName(), new THREE.Vector3().fromArray(n.getScale() || [1, 1, 1]))
  }
  const worldRestQ = new Map()
  const worldRestM = new Map()
  for (const name of order) {
    const p = parentOf.get(name)
    const lq = restQ.get(name)
    const wq = (p ? worldRestQ.get(p).clone() : new THREE.Quaternion()).multiply(lq).normalize()
    worldRestQ.set(name, wq)
    const m = new THREE.Matrix4().compose(restT.get(name), lq, restS.get(name))
    if (p) m.premultiply(worldRestM.get(p))
    worldRestM.set(name, m)
  }
  return { byName, parentOf, order, restQ, restT, restS, worldRestQ, worldRestM }
}

function worldMatrixFromTRS(t, q, s) {
  return new THREE.Matrix4().compose(t, q, s || new THREE.Vector3(1, 1, 1))
}

// New (avatar) skeleton: world rest + rest matrices; old (ch-bas / convert-anim.py) skeleton for clip rest.
const avatarSk = describeSkeleton(avatarDoc)
const oldDoc = await io.read(path.join(SRC, 'walk_fast.glb'))
const oldSk = describeSkeleton(oldDoc)

// sanity: same hierarchy / bones
const missing = [...oldSk.byName.keys()].filter((n) => !avatarSk.byName.has(n))
if (missing.length) throw new Error('avatar lacks nodes: ' + missing.join(', '))

function readClip(file, name) {
  return io.read(path.join(SRC, file)).then((doc) => {
    const anim = doc.getRoot().listAnimations()[0]
    if (!anim) throw new Error('no animation in ' + file)
    const byNode = new Map()
    for (const ch of anim.listChannels()) {
      const n = ch.getTargetNode()?.getName()
      if (!n) continue
      if (!byNode.has(n)) byNode.set(n, {})
      byNode.get(n)[ch.getTargetPath()] = ch.getSampler()
    }
    return { byNode, name }
  })
}

const clipMeta = []
const animsToAdd = []

for (const spec of CLIPS) {
  const clip = await readClip(spec.file, spec.name)
  const { byNode } = clip
  const pel = byNode.get('Bip01 Pelvis')
  if (!pel || !pel.rotation || !pel.translation) throw new Error('clip lacks pelvis tracks: ' + spec.file)
  const times = Float32Array.from(pel.rotation.getInput().getArray())
  const n = times.length
  const dur = times[n - 1]
  const pelRotOld = pel.rotation.getOutput().getArray()
  const pelTrOld = Float32Array.from(pel.translation.getOutput().getArray())

  // in-place: subtract linear horizontal travel from pelvis translation
  let naturalSpeed = null
  if (spec.inPlace) {
    const dx = pelTrOld[(n - 1) * 3] - pelTrOld[0]
    const dz = pelTrOld[(n - 1) * 3 + 2] - pelTrOld[2]
    const travel = Math.hypot(dx, dz)
    naturalSpeed = travel / dur
    for (let i = 0; i < n; i++) {
      const u = times[i] / dur
      pelTrOld[i * 3] -= dx * u
      pelTrOld[i * 3 + 2] -= dz * u
    }
  }

  // per-frame quats from tracks (slerp-free: keys are shared times; assume aligned)
  const trackFor = (name, path) => { const node = byNode.get(name); const s = node && node[path]; if (!s) return null; const t = s.getInput().getArray(); if (t.length !== n) throw new Error('async key count ' + name + ' ' + file); return s.getOutput().getArray() }
  // per-frame: world old & new
  const wOld = new Map()
  const wNew = new Map()
  const outQ = new Map() // name -> Float32Array(n*4)
  const moving = new Set()
  const qTmp = new THREE.Quaternion()
  const qTmp2 = new THREE.Quaternion()
  for (let i = 0; i < n; i++) {
    for (const name of oldSk.order) {
      if (name === 'Bip01') { wOld.set(name, oldSk.worldRestQ.get(name).clone()); wNew.set(name, avatarSk.worldRestQ.get(name).clone()); continue }
      const p = oldSk.parentOf.get(name)
      const rotArr = trackFor(name, 'rotation')
      let lqOld
      if (rotArr) lqOld = qTmp.set(rotArr[i * 4], rotArr[i * 4 + 1], rotArr[i * 4 + 2], rotArr[i * 4 + 3]).normalize().clone()
      else lqOld = oldSk.restQ.get(name).clone()
      // absolute world orientation in old rig
      const wOldP = wOld.get(p) || new THREE.Quaternion()
      const wO = wOldP.clone().multiply(lqOld)
      wOld.set(name, wO)
      // delta from old rest (world)
      const d = wO.clone().multiply(oldSk.worldRestQ.get(name).clone().invert())
      const wNr = avatarSk.worldRestQ.get(name)
      const wN = d.multiply(wNr.clone())
      wNew.set(name, wN)
      const wNewP = wNew.get(p) || new THREE.Quaternion()
      const lqNew = wNewP.clone().invert().multiply(wN).normalize()
      if (!outQ.has(name)) outQ.set(name, new Float32Array(n * 4))
      outQ.get(name).set([lqNew.x, lqNew.y, lqNew.z, lqNew.w], i * 4)
      // is this bone moving relative to its rest?
      const restLocal = avatarSk.restQ.get(name)
      const dot = Math.abs(restLocal.dot(lqNew))
      if (2 * Math.acos(Math.min(1, dot)) * 180 / Math.PI > 0.4) moving.add(name)
      // first frame force move (so the channel exists for baseline if it moves later)
      void qTmp2
    }
  }
  // always keep pelvis rotation (root motion reference), plus moving bones
  moving.add('Bip01 Pelvis')
  // drop channels that are static at first frame but tiny movement later? keep if any frame moved (done above).
  // pelvis translation in new rig space
  const bipWorldNew = avatarSk.worldRestM.get('Bip01')
  const bipWorldNewInv = bipWorldNew.clone().invert()
  const trNew = new Float32Array(n * 3)
  const v = new THREE.Vector3()
  const oldBipWorld = oldSk.worldRestM.get('Bip01')
  for (let i = 0; i < n; i++) {
    v.set(pelTrOld[i * 3], pelTrOld[i * 3 + 1], pelTrOld[i * 3 + 2]).applyMatrix4(oldBipWorld)
    v.applyMatrix4(bipWorldNewInv)
    trNew[i * 3] = v.x; trNew[i * 3 + 1] = v.y; trNew[i * 3 + 2] = v.z
  }
  animsToAdd.push({ name: spec.name, times, dur, outQ, moving, trNew, loop: spec.loop, naturalSpeed, file: spec.file })
  clipMeta.push({ name: spec.name, durationSec: +dur.toFixed(4), loop: spec.loop, naturalSpeed: naturalSpeed === null ? null : +naturalSpeed.toFixed(3), source: spec.file, channels: moving.size + 1 })
  console.log('prepared', spec.name, 'dur', dur.toFixed(2), 'bones moving', moving.size, 'speed', naturalSpeed === null ? '-' : naturalSpeed.toFixed(3))
}

// --- append clips to avatar doc
const buffer = avatarRoot.listBuffers()[0]
const nodeByName = new Map(avatarRoot.listNodes().map((n) => [n.getName(), n]))
for (const a of animsToAdd) {
  const timesAcc = avatarDoc.createAccessor(a.name + '_time').setType('SCALAR').setArray(a.times).setBuffer(buffer)
  const created = new Set()
  const anim = avatarDoc.createAnimation(a.name)
  // pelvis translation
  {
    const node = nodeByName.get('Bip01 Pelvis')
    const outAcc = avatarDoc.createAccessor(a.name + '_pelvis_translation').setType('VEC3').setArray(a.trNew).setBuffer(buffer)
    const sampler = avatarDoc.createAnimationSampler().setInput(timesAcc).setOutput(outAcc).setInterpolation('LINEAR')
    const channel = avatarDoc.createAnimationChannel().setTargetNode(node).setTargetPath('translation').setSampler(sampler)
    anim.addSampler(sampler).addChannel(channel)
  }
  for (const name of a.moving) {
    const node = nodeByName.get(name)
    if (!node) throw new Error('missing target node ' + name)
    const outAcc = avatarDoc.createAccessor(a.name + '_' + name + '_rot').setType('VEC4').setArray(a.outQ.get(name)).setBuffer(buffer)
    const sampler = avatarDoc.createAnimationSampler().setInput(timesAcc).setOutput(outAcc).setInterpolation('LINEAR')
    const channel = avatarDoc.createAnimationChannel().setTargetNode(node).setTargetPath('rotation').setSampler(sampler)
    anim.addSampler(sampler).addChannel(channel)
  }
  anim.setExtras({ source: a.file, loop: a.loop, naturalSpeed: a.naturalSpeed })
  void created
}

// metadata + write
avatarRoot.getDefaultScene()?.setExtras({ ...(avatarRoot.getDefaultScene()?.getExtras() || {}), avatar: '泰山行者 · 云阶', source: 'Microsoft Rocketbox avatar male-adult-05 (MIT) + Rocketbox motions (MIT); retargeted by scripts/v3/avatar-build-v2.mjs' })
await io.write(OUT, avatarDoc)
const outBytes = fs.statSync(OUT).size
const sha = crypto.createHash('sha256').update(fs.readFileSync(OUT)).digest('hex')
console.log('WROTE', OUT, outBytes, sha.slice(0, 16))
console.log(JSON.stringify(clipMeta, null, 1))

// manifest payload (the main manifest is assembled later from this + lineage info)
fs.writeFileSync(path.join(SRC, 'v2-clips.json'), JSON.stringify(clipMeta, null, 2))
fs.writeFileSync(path.join(SRC, 'v2-build-info.json'), JSON.stringify({ outBytes, sha, clips: clipMeta }, null, 2))