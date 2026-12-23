/**
 * Babylon AvatarVisual preview / e2e harness (task-95 evidence).
 * Served by the Vite dev server: /evidence/p1-avatar/preview.html
 *
 * Not part of the shipped app bundle (evidence only). It builds a small
 * right-handed Babylon scene with the copied taishan-xingzhe.glb via
 * loadAvatarVisual() and exposes window.__avatarPreview for the Playwright e2e.
 */
import { Engine } from '@babylonjs/core/Engines/engine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js'
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js'
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js'
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js'
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder.js'
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js'
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js'
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js'
import { loadAvatarVisual, AVATAR_CLIP_NAMES } from '../../src/game/avatarVisual.ts'

// e2e robustness: other agents edit app.ts etc. while this standalone evidence page runs;
// Vite broadcasts HMR / full-reload events to every dev-server client. This page does not
// import app.ts, so ignore unrelated updates instead of reloading mid-measurement.
const hotAny = (import.meta as any).hot
if (hotAny) {
  hotAny.on('vite:beforeFullReload', (payload: any) => {
    if (!(payload && typeof payload.path === 'string' && payload.path.indexOf('p1-avatar') >= 0)) {
      if (payload) payload.path = '/__avatar_preview_hold__.html'
    }
  })
  hotAny.on('vite:beforeUpdate', (payload: any) => {
    if (payload && Array.isArray(payload.updates)) {
      payload.updates = payload.updates.filter((u: any) => !u || typeof u.path !== 'string' || u.path.indexOf('p1-avatar') >= 0 || u.path.indexOf('avatarVisual') >= 0 || u.path.indexOf('avatarCloak') >= 0)
    }
  })
}

const canvas = document.getElementById('stage') as HTMLCanvasElement
const engine = new Engine(canvas, true, {
  preserveDrawingBuffer: true,
  stencil: true,
  antialias: true,
  powerPreference: 'high-performance',
}, true)
engine.setHardwareScalingLevel(1)
engine.resize()
window.addEventListener('resize', () => engine.resize())

const scene = new Scene(engine)
scene.useRightHandedSystem = true
scene.clearColor = new Color4(0.60, 0.70, 0.75, 1)
scene.fogMode = 3
scene.fogStart = 16
scene.fogEnd = 44
scene.fogColor = new Color3(0.6, 0.7, 0.75)

const camera = new FreeCamera('avatar-preview-camera', new Vector3(1.65, 1.32, 3.55), scene)
camera.setTarget(new Vector3(0, 0.95, 0))
camera.fov = 0.6
camera.minZ = 0.05
camera.maxZ = 200

const hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0), scene)
hemi.intensity = 0.6
hemi.diffuse = new Color3(0.96, 0.97, 1.0)
hemi.groundColor = new Color3(0.34, 0.37, 0.33)

const key = new DirectionalLight('key', new Vector3(-0.45, -1.0, -0.55), scene)
key.position = new Vector3(2.8, 5.2, 3.0)
key.intensity = 1.15
key.diffuse = new Color3(1.0, 0.95, 0.84)

const rim = new DirectionalLight('rim', new Vector3(0.45, -0.35, 0.85), scene)
rim.position = new Vector3(-2.4, 2.4, -3.0)
rim.intensity = 0.55
rim.diffuse = new Color3(0.72, 0.84, 1.0)

// --- ground / plinth ---------------------------------------------------------

function lcg(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

function makePavingTexture(): DynamicTexture {
  const size = 512
  const tex = new DynamicTexture('paving-tex', { width: size, height: size }, scene, true)
  const ctx = tex.getContext() as CanvasRenderingContext2D
  const rnd = lcg(20261220)
  ctx.fillStyle = '#3d463f'
  ctx.fillRect(0, 0, size, size)
  const cell = 128
  for (let gy = 0; gy < 4; gy++) {
    for (let gx = 0; gx < 4; gx++) {
      const shade = 104 + Math.floor(rnd() * 56)
      ctx.fillStyle = 'rgb(' + shade + ',' + (shade + 7) + ',' + (shade + 2) + ')'
      ctx.fillRect(gx * cell + 4, gy * cell + 4, cell - 8, cell - 8)
      ctx.fillStyle = 'rgba(255,255,255,0.1)'
      ctx.fillRect(gx * cell + 6, gy * cell + 6, cell - 12, 12)
      for (let k = 0; k < 14; k++) {
        const px = gx * cell + 8 + rnd() * (cell - 16)
        const py = gy * cell + 8 + rnd() * (cell - 16)
        ctx.fillStyle = 'rgba(30,35,30,' + (0.05 + rnd() * 0.07).toFixed(3) + ')'
        ctx.fillRect(px, py, 2 + rnd() * 5, 2 + rnd() * 5)
      }
    }
  }
  tex.update(true)
  tex.wrapU = Texture.WRAP_ADDRESSMODE
  tex.wrapV = Texture.WRAP_ADDRESSMODE
  tex.uScale = 6
  tex.vScale = 6
  return tex
}

const ground = CreateGround('ground', { width: 44, height: 44, subdivisions: 1 }, scene)
ground.position.y = -0.12
ground.receiveShadows = true
const groundMat = new StandardMaterial('ground-mat', scene)
groundMat.diffuseTexture = makePavingTexture()
groundMat.specularColor = new Color3(0.03, 0.03, 0.03)
groundMat.diffuseColor = new Color3(0.8, 0.8, 0.8)
ground.material = groundMat

const plinth = CreateCylinder('plinth', { diameter: 2.7, height: 0.12, tessellation: 64 }, scene)
plinth.position.y = -0.06
plinth.receiveShadows = true
const plinthMat = new StandardMaterial('plinth-mat', scene)
plinthMat.diffuseColor = new Color3(0.46, 0.42, 0.36)
plinthMat.specularColor = new Color3(0.08, 0.08, 0.08)
plinth.material = plinthMat

// faint plinth rim
const rimRing = CreateCylinder('plinth-rim', { diameter: 2.82, height: 0.04, tessellation: 64 }, scene)
rimRing.position.y = -0.1
const rimMat = new StandardMaterial('plinth-rim-mat', scene)
rimMat.diffuseColor = new Color3(0.3, 0.27, 0.22)
rimMat.specularColor = new Color3(0.05, 0.05, 0.05)
rimRing.material = rimMat

// --- avatar state ------------------------------------------------------------

let avatar: any = null
let shadow: ShadowGenerator | null = null
let loading: Promise<void> | null = null
let error: string | null = null
let beforeCounts: any = null
let carrier: TransformNode | null = null
let turnDrive: { t0: number; from: number; to: number; duration: number } | null = null
let jumpDrive: { t0: number; landed: boolean } | null = null

function counts(): any {
  return {
    animationGroups: scene.animationGroups.length,
    meshes: scene.meshes.length,
    skinnedMeshes: scene.meshes.filter((m) => !!m.skeleton).length,
    skeletons: scene.skeletons.length,
    bones: scene.skeletons.reduce((n, s) => n + s.bones.length, 0),
    transformNodes: scene.transformNodes.length,
    animations: scene.animations.length,
    materials: scene.materials.length,
    textures: scene.textures.length,
  }
}

function normName(s: string): string {
  return s.toLowerCase().replace(/[\s_]/g, '')
}

function findBone(fragment: string): any {
  const sk = scene.skeletons[0]
  if (!sk) return null
  const want = normName(fragment)
  return sk.bones.find((b) => normName(b.name) === want) || sk.bones.find((b) => normName(b.name).includes(want)) || null
}

function bonePose(): any {
  const sk = scene.skeletons[0]
  if (!sk) return null
  const names = ['Bip01 Pelvis', 'Bip01 Spine2', 'Bip01 Head', 'Bip01 L Forearm', 'Bip01 R Forearm', 'Bip01 L Calf', 'Bip01 R Calf', 'Bip01 L Foot', 'Bip01 R Foot']
  const out: any = {}
  for (const n of names) {
    const b = findBone(n)
    if (!b) continue
    const p = b.getAbsolutePosition()
    const q = b.getRotationQuaternion()
    out[n] = { bone: b.name, abs: [p.x, p.y, p.z], quat: q ? [q.x, q.y, q.z, q.w] : null }
  }
  return out
}

function rootInfo(): any {
  if (!avatar || !avatar.root) return null
  const root = avatar.root
  root.computeWorldMatrix(true)
  const m = root.getWorldMatrix()
  return {
    name: root.name,
    parentName: root.parent ? root.parent.name : null,
    position: [root.position.x, root.position.y, root.position.z],
    rotationY: root.rotation.y,
    scaling: [root.scaling.x, root.scaling.y, root.scaling.z],
    enabled: root.isEnabled(false),
    abs: root.getAbsolutePosition().asArray(),
    matrixTranslation: [m.m[12], m.m[13], m.m[14]],
  }
}

function worldProbe(): any {
  if (!avatar || !avatar.root) return null
  if (carrier) carrier.computeWorldMatrix(true)
  const root = avatar.root
  root.computeWorldMatrix(true)
  const m = root.getWorldMatrix()
  const origin = Vector3.TransformCoordinates(new Vector3(0, 0, 0), m)
  const fwd = Vector3.TransformCoordinates(new Vector3(0, 0, 1), m)
  const up = Vector3.TransformCoordinates(new Vector3(0, 1, 0), m)
  return {
    origin: [origin.x, origin.y, origin.z],
    forward: [fwd.x - origin.x, fwd.y - origin.y, fwd.z - origin.z],
    up: [up.x - origin.x, up.y - origin.y, up.z - origin.z],
    scaleFromMatrix: Math.hypot(up.x - origin.x, up.y - origin.y, up.z - origin.z),
  }
}

function sceneInfo(): any {
  const sk = scene.skeletons[0]
  return {
    counts: counts(),
    animationGroups: scene.animationGroups.map((g) => ({
      name: g.name,
      isStarted: g.isStarted,
      isPlaying: g.isPlaying,
      weight: Math.round(g.weight * 1000) / 1000,
      speedRatio: Math.round(g.speedRatio * 1000) / 1000,
      loop: g.loopAnimation,
      from: g.from,
      to: g.to,
      lengthSec: Math.round(g.getLength() * 10000) / 10000,
      currentFrame: g.getCurrentFrame(),
      retainedFrame: g.getRetainedCurrentFrame(),
    })),
    boneCount: sk ? sk.bones.length : 0,
    boneNamesFirst24: sk ? sk.bones.slice(0, 24).map((b) => b.name) : [],
    skeletonNames: scene.skeletons.map((s) => s.name),
    meshSummary: scene.meshes.map((m) => ({
      name: m.name, skeleton: !!m.skeleton, vertices: m.getTotalVertices ? m.getTotalVertices() : null,
      indices: m.getTotalIndices ? m.getTotalIndices() : null, enabled: m.isEnabled(false),
    })),
    topNodes: scene.transformNodes.filter((n) => !n.parent).map((n) => ({ name: n.name, childCount: n.getChildMeshes ? n.getChildMeshes().length : null })),
    avatarRootChildren: avatar && avatar.root ? avatar.root.getChildren(undefined, false).map((n) => ({ name: n.name, cls: n.getClassName() })) : [],
  }
}

function snapshot(): any {
  return avatar ? avatar.snapshot() : null
}

function updateHud(snap: any): void {
  if (!snap) return
  const set = (id: string, text: string) => { const el = document.getElementById(id); if (el) el.textContent = text }
  set('hud-clip', snap.clip || '—')
  set('hud-state', snap.mode === 'player' ? (snap.state || '—') : snap.mode || '—')
  set('hud-speed', snap.speedState || '—')
  set('hud-ts', Number(snap.timeScale).toFixed(2))
  set('hud-pose', 'x' + snap.pose.x.toFixed(1) + ' y' + snap.pose.y.toFixed(2) + ' z' + snap.pose.z.toFixed(1) + ' yaw' + snap.pose.yaw.toFixed(2) + ' s' + snap.pose.scale.toFixed(2))
}

async function load(): Promise<void> {
  if (avatar) return
  if (loading) return loading
  beforeCounts = counts()
  loading = (async () => {
    try {
      const v = await loadAvatarVisual(scene, { url: '/data/avatar/taishan-xingzhe.glb', cloak: true })
      avatar = v
      try {
        shadow = new ShadowGenerator(2048, key)
        shadow.usePercentageCloserFiltering = true
        shadow.bias = 0.0015
        shadow.normalBias = 0.02
        shadow.darkness = 0.35
        // Cover the whole visible plinth/ground: the auto caster bounds only cover the avatar
        // and would leave a shadow-frustum edge across the ground.
        key.autoUpdateExtends = false
        key.orthoLeft = -14; key.orthoRight = 14; key.orthoTop = 14; key.orthoBottom = -14
        key.shadowMinZ = 0.1; key.shadowMaxZ = 30
        for (const m of scene.meshes) {
          if (m.skeleton) {
            m.receiveShadows = true
            shadow.addShadowCaster(m, false)
          }
        }
      } catch (e) {
        console.warn('avatar preview shadow setup failed:', e)
      }
      api.ready = true
    } catch (e: any) {
      error = e && e.stack ? e.stack : String(e)
      api.error = error
      const el = document.getElementById('err')
      if (el) { el.style.display = 'block'; el.textContent = error }
      throw e
    }
  })()
  return loading
}

function cameraPreset(preset: string): any {
  const poses: any = {
    front: { pos: [1.65, 1.32, 3.55], target: [0, 0.95, 0] },
    frontwide: { pos: [2.15, 1.45, 4.2], target: [0, 0.9, 0] },
    side: { pos: [3.95, 1.15, 0.35], target: [0, 0.95, 0] },
    back: { pos: [-1.35, 1.38, -3.55], target: [0, 0.95, 0] },
    close: { pos: [0.75, 1.45, 2.05], target: [0, 1.08, 0] },
    face: { pos: [0.18, 1.57, 0.93], target: [0, 1.56, 0] },
    bust: { pos: [0.55, 1.5, 1.9], target: [0, 1.35, 0] },
    pose: { pos: [3.2, 1.5, 4.5], target: [0.95, 0.85, 0.45] },
    jump: { pos: [2.4, 2.1, 6.0], target: [0, 1.75, 0] },
  }
  const p = poses[preset] || poses.front
  camera.position.set(p.pos[0], p.pos[1], p.pos[2])
  camera.setTarget(new Vector3(p.target[0], p.target[1], p.target[2]))
  camera.fov = preset === 'face' ? 0.42 : preset === 'bust' ? 0.5 : 0.6
  return p
}

const api: any = {
  ready: false,
  error: null as string | null,
  info: null as any,
  load,
  counts,
  snapshot,
  sceneInfo,
  bonePose,
  rootInfo,
  worldProbe,
  cameraPreset,
  setSpeedState(state: string, options?: any) { avatar.setSpeedState(state, options); return snapshot() },
  playClip(clip: string, options?: any) { avatar.playClip(clip, options); return snapshot() },
  playGesture(name: string) { avatar.playGesture(name); return snapshot() },
  cancelGesture() { avatar.cancelGesture(); return snapshot() },
  updateFromPlayer(sample: any, dt: number) { return avatar.updateFromPlayer(sample, dt) },
  setPosition(x: number, y: number, z: number) { avatar.setPosition(x, y, z); return snapshot() },
  setYaw(yaw: number) { avatar.setYaw(yaw); return snapshot() },
  setScale(scale: number) { avatar.setScale(scale); return snapshot() },
  setPose(partial: any) { avatar.setPose(partial); return snapshot() },
  setVisible(visible: boolean) { avatar.setVisible(visible); return snapshot() },
  driveTurn(toYaw = Math.PI, duration = 0.9) {
    turnDrive = { t0: performance.now(), from: avatar.snapshot().pose.yaw, to: toYaw, duration }
    return snapshot()
  },
  driveJump() {
    jumpDrive = { t0: performance.now(), landed: false }
    return snapshot()
  },
  attachCarrier(x = 10, y = 0, z = 0, yaw = Math.PI / 2) {
    if (!carrier) carrier = new TransformNode('avatar-carrier', scene)
    carrier.position.set(x, y, z)
    carrier.rotation.y = yaw
    avatar.attach(carrier)
    return snapshot()
  },
  detachCarrier() { avatar.detach(); return snapshot() },
  setCarrier(x: number, y: number, z: number, yaw: number) {
    if (carrier) { carrier.position.set(x, y, z); carrier.rotation.y = yaw }
    return snapshot()
  },
  disposeAvatar() {
    const before = counts()
    const snap = snapshot()
    if (avatar) avatar.dispose()
    if (shadow) { try { shadow.dispose() } catch {} shadow = null }
    avatar = null
    return { before, after: counts(), snapshot: snap }
  },
  diagnose() {
    const gm = scene.getMaterialByName('ground-mat') as any
    const t = gm ? gm.diffuseTexture : null
    let px: any = null
    try { px = t && t.getContext ? Array.from(t.getContext().getImageData(10, 10, 1, 1).data) : null } catch (e) { px = 'err:' + String(e) }
    const gmesh = scene.getMeshByName('ground')
    return {
      groundMat: !!gm,
      texName: t ? t.name : null,
      texSize: t && t.getSize ? t.getSize() : null,
      uScale: t ? t.uScale : null,
      vScale: t ? t.vScale : null,
      texReady: t && t.isReady ? t.isReady() : null,
      px,
      groundMatReady: gm ? gm.isReady(gmesh) : null,
      groundHasUV: gmesh ? !!(gmesh as any).getVerticesData('uv') : null,
      materialName: gmesh ? gmesh.material && gmesh.material.name : null,
    }
  },
  debug() {
    return {
      ready: api.ready,
      error,
      rightHanded: scene.useRightHandedSystem,
      beforeCounts,
      snapshot: snapshot(),
      sceneInfo: sceneInfo(),
      root: rootInfo(),
      world: worldProbe(),
      bones: bonePose(),
      carrier: carrier ? { name: carrier.name, position: carrier.position.asArray(), rotationY: carrier.rotation.y } : null,
      ua: navigator.userAgent,
      canvas: { w: canvas.width, h: canvas.height, cssW: canvas.clientWidth, cssH: canvas.clientHeight },
    }
  },
}
api.scene = scene
;(window as any).__avatarPreview = api

let lastTime = performance.now()
engine.runRenderLoop(() => {
  const now = performance.now()
  const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000))
  lastTime = now
  // e2e drivers (turn-in-place cloak swing / real ballistic jump + landing).
  if (avatar && turnDrive) {
    const t = (now - turnDrive.t0) / 1000
    const u = Math.min(1, t / turnDrive.duration)
    avatar.setYaw(turnDrive.from + (turnDrive.to - turnDrive.from) * u)
    if (u >= 1) turnDrive = null
  }
  if (avatar && jumpDrive) {
    const t = (now - jumpDrive.t0) / 1000
    let sample: any
    if (t < 0.05) sample = { x: 0, y: 0, z: 0, yaw: 0, speed: 0, grounded: true }
    else if (t < 1.11) {
      const tj = t - 0.05
      sample = { x: 0, y: 5.2 * tj - 0.5 * 9.81 * tj * tj, z: 0, yaw: 0, speed: 0, grounded: false, vy: 5.2 - 9.81 * tj }
    } else if (!jumpDrive.landed) {
      jumpDrive.landed = true
      sample = { x: 0, y: 0, z: 0, yaw: 0, speed: 0, grounded: true, landed: true, landingSpeed: 5.2, airTime: 1.06 }
    } else {
      sample = { x: 0, y: 0, z: 0, yaw: 0, speed: 0, grounded: true }
    }
    avatar.updateFromPlayer(sample, dt)
    if (t >= 2.4) jumpDrive = null
  }
  if (avatar) {
    const snap = avatar.snapshot()
    if (snap.mode !== 'player') {
      try { avatar.update(dt) } catch (e) { console.error('avatar.update failed', e) }
    }
    updateHud(avatar.snapshot())
  }
  scene.render()
})

console.log('[avatar-preview] booted; scene right-handed=' + scene.useRightHandedSystem + '; expected clips=' + AVATAR_CLIP_NAMES.join(','))
