/**
 * M11-D standalone test stage for 泰山行者 · 云阶.
 *
 * Proves the reusable src/game/avatar modules in a visible scene: idle / walk /
 * run state machine, speed + slope scaling, stair ground sync and the
 * third-person spring-arm camera with sphere-cast collision. Served by the Vite
 * dev server at /src/game/avatar/viewer.html (not part of the main app routes).
 */
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { AvatarController } from './AvatarController'
import { SpringArmCamera } from './SpringArmCamera'
import { dressXingzhe } from './xingzheStyle'

const AVATAR_GLB = '/v3/avatar/taishan-xingzhe.glb'

type ScenarioId = 'flat' | 'steps' | 'slope'
type DemoMode = 'idle' | 'walk' | 'run' | 'steps' | 'slope' | 'turnLeft' | 'turnRight' | 'jump' | 'strafe'

interface Scenario {
  id: ScenarioId
  group: THREE.Group
  colliders: THREE.Object3D[]
  groundAt: (x: number, z: number) => number
  pathAt: (s: number) => { x: number; z: number; heading: number }
  slopeAt: (s: number) => number
  /** s at which the autopilot loops back to startS. */
  length: number
  startS: number
}

interface ModeConfig {
  scenario: ScenarioId
  speed: number
  startS: number
}

const MODES: Record<DemoMode, ModeConfig> = {
  idle: { scenario: 'flat', speed: 0, startS: 3.4 },
  walk: { scenario: 'flat', speed: 1.5, startS: 0.6 },
  run: { scenario: 'flat', speed: 5.6, startS: 0.6 },
  steps: { scenario: 'steps', speed: 1.0, startS: 0.6 },
  slope: { scenario: 'slope', speed: 1.5, startS: 0.8 },
  turnLeft: { scenario: 'flat', speed: 0, startS: 2.2 },
  turnRight: { scenario: 'flat', speed: 0, startS: 2.2 },
  jump: { scenario: 'flat', speed: 5.2, startS: 0.4 },
  // A/D strafe test: travels along the path but sends a 90°-off input heading, like
  // HikePhysicsPage does when D is held. Facing must follow the travel direction.
  strafe: { scenario: 'flat', speed: 2.7, startS: 0.6 },
}
const STATE_LABEL: Record<string, string> = {
  idle: '站立 · IDLE',
  walk: '行走 · WALK',
  run: '奔跑 · RUN',
  turnLeft: '左转 · TURN L',
  turnRight: '右转 · TURN R',
  jump: '腾空 · JUMP',
}
const MODE_ORDER: DemoMode[] = ['idle', 'walk', 'run', 'steps', 'slope', 'turnLeft', 'turnRight', 'jump']
const MODE_LABEL: Record<DemoMode, string> = { idle: '站立', walk: '行走', run: '奔跑', steps: '登阶', slope: '上坡', turnLeft: '左转', turnRight: '右转', jump: '跳跃', strafe: '横移转向' }

const STAIR = { startZ: 1.9, run: 0.34, rise: 0.16, count: 40, width: 5.0 }
const STAIR_END = STAIR.startZ + STAIR.count * STAIR.run
const STAIR_TOP = STAIR.count * STAIR.rise
const STAIR_SLOPE = Math.atan2(STAIR.rise, STAIR.run)
const SLOPE_DEG = 12
const SLOPE_RAD = THREE.MathUtils.degToRad(SLOPE_DEG)
const SLOPE_LEN = 22
const TAN_SLOPE = Math.tan(SLOPE_RAD)

const clamp = THREE.MathUtils.clamp
const TAU = Math.PI * 2

function angleDelta(from: number, to: number): number {
  let d = (to - from) % TAU
  if (d > Math.PI) d -= TAU
  if (d < -Math.PI) d += TAU
  return d
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------------------------------------------------------------------------
// Scene / renderer
// ---------------------------------------------------------------------------
const stage = document.getElementById('stage')!
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.05
renderer.outputColorSpace = THREE.SRGBColorSpace
stage.appendChild(renderer.domElement)

const scene = new THREE.Scene()
scene.fog = new THREE.Fog(0xd9c9ae, 30, 160)

// --- sky dome (vertex-colour gradient) + sun glow
{
  const geo = new THREE.SphereGeometry(420, 32, 16)
  const pos = geo.attributes.position
  const colors = new Float32Array(pos.count * 3)
  const top = new THREE.Color('#3f6b9e')
  const horizon = new THREE.Color('#f4d7ad')
  const lower = new THREE.Color('#b39672')
  const c = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 420
    if (y >= 0) c.copy(horizon).lerp(top, Math.pow(Math.min(1, y * 1.35), 0.6))
    else c.copy(horizon).lerp(lower, Math.min(1, -y * 3.5))
    colors[i * 3] = c.r
    colors[i * 3 + 1] = c.g
    colors[i * 3 + 2] = c.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const sky = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }),
  )
  sky.renderOrder = -10
  scene.add(sky)

  const glow = (stops: Array<[number, string]>) => {
    const cv = document.createElement('canvas')
    cv.width = cv.height = 256
    const g = cv.getContext('2d')!
    const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128)
    for (const [o, col] of stops) grad.addColorStop(o, col)
    g.fillStyle = grad
    g.fillRect(0, 0, 256, 256)
    const tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glow([[0, 'rgba(255,246,220,1)'], [0.22, 'rgba(255,224,168,.66)'], [1, 'rgba(255,214,150,0)']]),
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  )
  halo.scale.set(120, 120, 1)
  halo.position.set(-58, 42, 170)
  scene.add(halo)

  const cloudTex = glow([[0, 'rgba(255,250,240,.85)'], [0.5, 'rgba(255,244,228,.3)'], [1, 'rgba(255,244,228,0)']])
  for (const [x, y, z, sx, sy] of [
    [-50, 44, 150, 95, 22],
    [42, 52, 170, 120, 26],
    [12, 34, 130, 70, 16],
    [-96, 60, 180, 110, 24],
  ] as const) {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.36, depthWrite: false, fog: false }),
    )
    s.scale.set(sx, sy, 1)
    s.position.set(x, y, z)
    scene.add(s)
  }
}

const hemi = new THREE.HemisphereLight(0xc9dcff, 0x5f5742, 1.4)
scene.add(hemi)
const sun = new THREE.DirectionalLight(0xffe2b8, 3.0)
sun.position.set(-14, 26, -8)
sun.target.position.set(0, 0, 8)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.camera.left = -24
sun.shadow.camera.right = 24
sun.shadow.camera.top = 24
sun.shadow.camera.bottom = -24
sun.shadow.camera.near = 1
sun.shadow.camera.far = 90
sun.shadow.bias = -0.0004
sun.shadow.normalBias = 0.03
scene.add(sun)
scene.add(sun.target)
const rim = new THREE.DirectionalLight(0xffc48a, 0.8)
rim.position.set(18, 12, 30)
scene.add(rim)

// ---------------------------------------------------------------------------
// Shared materials / textures
// ---------------------------------------------------------------------------
function makeGrassTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = '#6b7454'
  g.fillRect(0, 0, 256, 256)
  const rnd = mulberry32(11)
  for (let i = 0; i < 3200; i++) {
    const tone = 80 + Math.floor(rnd() * 55)
    g.fillStyle = 'rgba(' + (tone + 12) + ',' + (tone + 24) + ',' + (tone - 18) + ',' + (0.18 + rnd() * 0.3) + ')'
    g.beginPath()
    g.arc(rnd() * 256, rnd() * 256, 0.8 + rnd() * 3, 0, TAU)
    g.fill()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(14, 14)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}
const grassTex = makeGrassTexture()
const grassMat = new THREE.MeshStandardMaterial({ map: grassTex, color: 0xdfe0cf, roughness: 1, metalness: 0 })
const stoneMats = ['#9a9385', '#b0a795', '#8d887b', '#a59d8c'].map(
  (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.94, metalness: 0 }),
)
const darkStoneMat = new THREE.MeshStandardMaterial({ color: 0x6b665d, roughness: 0.96 })
const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3a2b, roughness: 1 })

function makePine(scale: number, rnd: () => number): THREE.Group {
  const g = new THREE.Group()
  const leaf = new THREE.MeshStandardMaterial({
    color: new THREE.Color().setHSL(0.31 + rnd() * 0.04, 0.3 + rnd() * 0.1, 0.15 + rnd() * 0.07),
    roughness: 0.95,
    flatShading: true,
  })
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.2, 1.6, 6), trunkMat)
  trunk.position.y = 0.8
  trunk.castShadow = true
  g.add(trunk)
  const layers: Array<[number, number, number]> = [
    [1.15, 2.0, 1.5],
    [0.92, 1.85, 2.35],
    [0.66, 1.55, 3.15],
    [0.36, 1.15, 3.9],
  ]
  for (const [r, h, y] of layers) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), leaf)
    m.position.y = y
    m.rotation.y = rnd() * TAU
    m.castShadow = true
    m.receiveShadow = true
    g.add(m)
  }
  g.scale.setScalar(scale)
  return g
}

function makeBoulder(scale: number, rnd: () => number): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.DodecahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: 0x86817a, roughness: 1, flatShading: true }),
  )
  m.scale.set(scale * (0.8 + rnd() * 0.5), scale * (0.55 + rnd() * 0.35), scale * (0.8 + rnd() * 0.4))
  m.position.y = m.scale.y * 0.55
  m.rotation.set(rnd() * 0.5, rnd() * TAU, rnd() * 0.4)
  m.castShadow = true
  m.receiveShadow = true
  return m
}

function makeLantern(): THREE.Group {
  const g = new THREE.Group()
  const warm = new THREE.MeshStandardMaterial({ color: 0xffdf9e, emissive: 0xffb45c, emissiveIntensity: 1.6, roughness: 0.5 })
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.18, 6), darkStoneMat)
  base.position.y = 0.09
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 1.05, 6), darkStoneMat)
  pillar.position.y = 0.7
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.4, 0.34), warm)
  box.position.y = 1.42
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.28, 4), darkStoneMat)
  cap.position.y = 1.76
  cap.rotation.y = Math.PI / 4
  for (const m of [base, pillar, box, cap]) {
    m.castShadow = true
    m.receiveShadow = true
    g.add(m)
  }
  return g
}

function makeStele(text: string): THREE.Group {
  const g = new THREE.Group()
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 512
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#8b8474'
  ctx.fillRect(0, 0, 256, 512)
  const rnd = mulberry32(text.length * 97 + 3)
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = 'rgba(' + (90 + Math.floor(rnd() * 60)) + ',' + (86 + Math.floor(rnd() * 55)) + ',' + (72 + Math.floor(rnd() * 45)) + ',.35)'
    ctx.fillRect(rnd() * 256, rnd() * 512, 2 + rnd() * 8, 2 + rnd() * 5)
  }
  ctx.fillStyle = '#2d2820'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const chars = [...text]
  const size = chars.length >= 3 ? 104 : 124
  ctx.font = '700 ' + size + 'px "KaiTi", "STKaiti", "Noto Serif SC", "SimSun", serif'
  chars.forEach((ch, i) => ctx.fillText(ch, 128, 96 + i * (chars.length >= 3 ? 122 : 168)))
  ctx.fillStyle = '#a03d2e'
  ctx.fillRect(196, 458, 30, 30)
  ctx.fillStyle = '#eadfca'
  ctx.font = '700 18px "KaiTi", serif'
  ctx.fillText('云', 211, 474)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.9, 0.3), darkStoneMat)
  box.position.y = 0.95
  box.castShadow = true
  box.receiveShadow = true
  g.add(box)
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(0.8, 1.66),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }),
  )
  face.position.set(0, 0.98, -0.152)
  face.rotation.y = Math.PI
  g.add(face)
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, 0.62), darkStoneMat)
  base.position.y = 0.11
  base.castShadow = true
  base.receiveShadow = true
  g.add(base)
  return g
}

function makeMountains(group: THREE.Group): void {
  const rnd = mulberry32(2026)
  const layers: Array<[number, number, number, number, number]> = [
    [-72, 112, 40, 22, 0],
    [-30, 128, 48, 32, 0],
    [10, 122, 42, 26, 0],
    [56, 132, 46, 30, 0],
    [98, 112, 36, 20, 0],
    [-110, 124, 40, 24, 0],
    [4, 152, 60, 36, 0],
  ]
  for (const [x, z, r, h] of layers) {
    const m = new THREE.Mesh(
      new THREE.ConeGeometry(r, h, 7, 1),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color().setHSL(0.31 + rnd() * 0.05, 0.17, 0.27 + rnd() * 0.08),
        roughness: 1,
        flatShading: true,
      }),
    )
    m.position.set(x, h / 2 - 1.5, z)
    m.rotation.y = rnd() * TAU
    group.add(m)
  }
}

// ---------------------------------------------------------------------------
// Scenario builders
// ---------------------------------------------------------------------------
function flatPath(s: number): { x: number; z: number; heading: number } {
  const x = Math.sin(s * 0.21) * 1.9
  const dx = Math.cos(s * 0.21) * 1.9 * 0.21
  return { x, z: s, heading: Math.atan2(dx, 1) }
}

function buildFlat(): Scenario {
  const group = new THREE.Group()
  scene.add(group)
  const colliders: THREE.Object3D[] = []
  const rnd = mulberry32(101)

  const ground = new THREE.Mesh(new THREE.CircleGeometry(85, 48), grassMat)
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.01
  ground.receiveShadow = true
  group.add(ground)
  colliders.push(ground)

  for (let s = 0.2, i = 0; s < 17.2; s += 1.02, i++) {
    const p = flatPath(s)
    const slab = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.05, 0.82), stoneMats[i % stoneMats.length])
    slab.position.set(p.x, 0.02, p.z)
    slab.rotation.y = p.heading + (rnd() - 0.5) * 0.05
    slab.receiveShadow = true
    group.add(slab)
  }

  for (let s = 0.3, i = 0; s < 17; s += 2.7, i++) {
    for (const side of [-1, 1]) {
      const p = flatPath(s)
      const off = 5.2 + rnd() * 4.2
      const tree = makePine(0.82 + rnd() * 0.62, rnd)
      tree.position.set(p.x + side * off, 0, p.z + (rnd() - 0.5) * 2.0)
      tree.rotation.y = rnd() * TAU
      group.add(tree)
    }
  }
  for (let i = 0; i < 6; i++) {
    const s = 1.5 + i * 2.8
    const p = flatPath(s)
    const side = i % 2 === 0 ? 1 : -1
    const rock = makeBoulder(0.45 + rnd() * 0.6, rnd)
    rock.position.x = p.x + side * (3.3 + rnd() * 0.9)
    rock.position.z = p.z + (rnd() - 0.5) * 1.5
    group.add(rock)
    colliders.push(rock)
  }
  for (const [s, side] of [
    [1.1, -1],
    [8.3, 1],
    [14.8, -1],
  ] as const) {
    const p = flatPath(s)
    const lantern = makeLantern()
    lantern.position.set(p.x + side * 2.95, 0, p.z)
    lantern.scale.setScalar(1.05)
    group.add(lantern)
  }
  {
    const p = flatPath(5.2)
    const stele = makeStele('泰山')
    stele.position.set(p.x + 3.2, 0, p.z)
    stele.rotation.y = -0.12
    group.add(stele)
    colliders.push(stele)
  }
  makeMountains(group)

  return {
    id: 'flat',
    group,
    colliders,
    groundAt: () => 0,
    pathAt: (s) => flatPath(s),
    slopeAt: () => 0,
    length: 17.6,
    startS: 0.6,
  }
}

function stairGround(z: number): number {
  if (z < STAIR.startZ) return 0
  if (z >= STAIR_END) return STAIR_TOP
  return (Math.floor((z - STAIR.startZ) / STAIR.run) + 1) * STAIR.rise
}

function buildSteps(): Scenario {
  const group = new THREE.Group()
  scene.add(group)
  const colliders: THREE.Object3D[] = []
  const rnd = mulberry32(202)

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(150, 150), grassMat)
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.02
  ground.receiveShadow = true
  group.add(ground)
  colliders.push(ground)

  const stepGeo = new THREE.BoxGeometry(STAIR.width, 1, STAIR.run + 0.012)
  for (let i = 0; i < STAIR.count; i++) {
    const h = (i + 1) * STAIR.rise
    const step = new THREE.Mesh(stepGeo, stoneMats[i % stoneMats.length])
    step.scale.y = h
    step.position.set(0, h / 2, STAIR.startZ + i * STAIR.run + STAIR.run / 2)
    step.castShadow = true
    step.receiveShadow = true
    group.add(step)
    colliders.push(step)
  }
  const top = new THREE.Mesh(new THREE.BoxGeometry(STAIR.width, STAIR_TOP, 2.8), stoneMats[1])
  top.position.set(0, STAIR_TOP / 2, STAIR_END + 1.4)
  top.castShadow = true
  top.receiveShadow = true
  group.add(top)
  colliders.push(top)

  const slopeAngle = Math.atan2(STAIR_TOP, STAIR_END - STAIR.startZ)
  const slopeLen = Math.hypot(STAIR_TOP, STAIR_END - STAIR.startZ)
  const midZ = (STAIR.startZ + STAIR_END) / 2
  for (const side of [-1, 1]) {
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.82, slopeLen + 0.6), darkStoneMat)
    parapet.position.set(side * (STAIR.width / 2 + 0.26), STAIR_TOP / 2 + 0.4, midZ)
    parapet.rotation.x = -slopeAngle
    parapet.castShadow = true
    parapet.receiveShadow = true
    group.add(parapet)
    colliders.push(parapet)
    for (let i = 0; i <= 4; i++) {
      const z = STAIR.startZ + i * ((STAIR_END - STAIR.startZ) / 4)
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.15, 0.46), darkStoneMat)
      post.position.set(side * (STAIR.width / 2 + 0.26), stairGround(z) + 0.68, z)
      post.castShadow = true
      post.receiveShadow = true
      group.add(post)
    }
  }

  for (let i = 0; i < 8; i++) {
    const side = i % 2 === 0 ? 1 : -1
    const z = 1 + i * 2.0
    const tree = makePine(0.8 + rnd() * 0.65, rnd)
    tree.position.set(side * (6.2 + rnd() * 3.3), stairGround(z), z + rnd() * 1.4)
    tree.rotation.y = rnd() * TAU
    group.add(tree)
  }
  for (let i = 0; i < 4; i++) {
    const rock = makeBoulder(0.5 + rnd() * 0.7, rnd)
    rock.position.x = (i % 2 === 0 ? 1 : -1) * (4.2 + rnd() * 1.8)
    rock.position.z = 2.5 + i * 3.4
    rock.position.y += stairGround(rock.position.z)
    group.add(rock)
    colliders.push(rock)
  }
  {
    const stele = makeStele('十八盘')
    stele.position.set(3.35, 0, 0.7)
    stele.scale.setScalar(0.92)
    group.add(stele)
    colliders.push(stele)
  }
  makeMountains(group)

  return {
    id: 'steps',
    group,
    colliders,
    groundAt: (_x, z) => stairGround(z),
    pathAt: (s) => ({ x: 0, z: s, heading: 0 }),
    slopeAt: (s) => (s >= STAIR.startZ && s < STAIR_END ? STAIR_SLOPE : 0),
    length: 16.8,
    startS: 0.6,
  }
}

function slopeGround(z: number): number {
  if (z <= 0) return 0
  if (z >= SLOPE_LEN) return SLOPE_LEN * TAN_SLOPE
  return z * TAN_SLOPE
}

function buildSlope(): Scenario {
  const group = new THREE.Group()
  scene.add(group)
  const colliders: THREE.Object3D[] = []
  const rnd = mulberry32(303)

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(150, 150), grassMat)
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.02
  ground.receiveShadow = true
  group.add(ground)
  colliders.push(ground)

  const midZ = SLOPE_LEN / 2
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(5, 0.26, SLOPE_LEN + 0.3), stoneMats[2])
  ramp.position.set(0, midZ * TAN_SLOPE - 0.127, midZ)
  ramp.rotation.x = -SLOPE_RAD
  ramp.castShadow = true
  ramp.receiveShadow = true
  group.add(ramp)
  colliders.push(ramp)

  const top = new THREE.Mesh(new THREE.BoxGeometry(5, 0.35, 2.4), stoneMats[1])
  top.position.set(0, SLOPE_LEN * TAN_SLOPE - 0.175, SLOPE_LEN + 1.2)
  top.castShadow = true
  top.receiveShadow = true
  group.add(top)
  colliders.push(top)

  const rampLen = Math.hypot(SLOPE_LEN, SLOPE_LEN * TAN_SLOPE)
  for (const side of [-1, 1]) {
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, rampLen), darkStoneMat)
    parapet.position.set(side * 2.76, midZ * TAN_SLOPE + 0.36, midZ)
    parapet.rotation.x = -SLOPE_RAD
    parapet.castShadow = true
    parapet.receiveShadow = true
    group.add(parapet)
    colliders.push(parapet)
    for (let i = 0; i <= 4; i++) {
      const z = i * (SLOPE_LEN / 4)
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.05, 0.46), darkStoneMat)
      post.position.set(side * 2.76, slopeGround(z) + 0.6, z)
      post.castShadow = true
      post.receiveShadow = true
      group.add(post)
    }
  }
  for (let i = 0; i < 8; i++) {
    const side = i % 2 === 0 ? 1 : -1
    const z = 1 + i * 2.7
    const tree = makePine(0.82 + rnd() * 0.6, rnd)
    tree.position.set(side * (6.5 + rnd() * 3.4), slopeGround(z), z)
    tree.rotation.y = rnd() * TAU
    group.add(tree)
  }
  for (let i = 0; i < 4; i++) {
    const rock = makeBoulder(0.5 + rnd() * 0.6, rnd)
    rock.position.x = (i % 2 === 0 ? 1 : -1) * (4.2 + rnd() * 1.6)
    rock.position.z = 2 + i * 5
    rock.position.y += slopeGround(rock.position.z)
    group.add(rock)
    colliders.push(rock)
  }
  makeMountains(group)

  return {
    id: 'slope',
    group,
    colliders,
    groundAt: (_x, z) => slopeGround(z),
    pathAt: (s) => ({ x: 0, z: s, heading: 0 }),
    slopeAt: (s) => (s > 0.4 && s < SLOPE_LEN ? SLOPE_RAD : 0),
    length: 23.4,
    startS: 0.8,
  }
}

const scenarios: Record<ScenarioId, Scenario> = {
  flat: buildFlat(),
  steps: buildSteps(),
  slope: buildSlope(),
}

// ---------------------------------------------------------------------------
// Avatar + camera
// ---------------------------------------------------------------------------
const springArm = new SpringArmCamera({
  fov: 46,
  distance: 4.9,
  targetHeight: 1.32,
  pitch: 0.2,
  yaw: Math.PI,
  sphereRadius: 0.28,
  groundClearance: 0.35,
  collisionObjects: scenarios.flat.colliders,
  groundSampler: scenarios.flat.groundAt,
})
const camera = springArm.camera

let avatar: AvatarController | null = null
let mode: DemoMode = 'idle'
let activeScenario: ScenarioId = 'flat'
let s = MODES.idle.startS
let turnAngle = 0
let turnBaseHeading = 0
let turnBaseS = 0
let turnCamYaw: number | null = null
let jumpActive = false
let jumpY = 0
let jumpVy = 0
let jumpCooldown = 0
let jumpInferred = false
let orbitOffset = -0.32
let camPitch = 0.2
let camDistance = 4.9
let camYaw = Math.PI
let probeFreeze = false
let paused = false
let ready = false

const dom = {
  loading: document.getElementById('loading')!,
  msg: document.getElementById('msg')!,
  stateName: document.getElementById('stateName')!,
  speedVal: document.getElementById('speedVal')!,
  slopeVal: document.getElementById('slopeVal')!,
  armVal: document.getElementById('armVal')!,
  buttons: [...document.querySelectorAll<HTMLButtonElement>('#modes button')],
}

function updateButtons(): void {
  for (const b of dom.buttons) b.classList.toggle('active', b.dataset.mode === mode)
}

function setMode(next: DemoMode, opts: { s?: number } = {}): void {
  if (!ready) return
  mode = next
  const cfg = MODES[next]
  activeScenario = cfg.scenario
  const sc = scenarios[activeScenario]
  s = opts.s ?? cfg.startS
  turnAngle = 0
  turnCamYaw = null
  jumpActive = false
  jumpY = 0
  jumpVy = 0
  jumpCooldown = 0
  for (const id of Object.keys(scenarios) as ScenarioId[]) scenarios[id].group.visible = id === activeScenario
  springArm.setColliders(sc.colliders)
  springArm.setGroundSampler(sc.groundAt)

  const p = sc.pathAt(s)
  const gy = sc.groundAt(p.x, p.z)
  if (next === 'turnLeft' || next === 'turnRight') {
    turnBaseS = s
    turnBaseHeading = p.heading
    turnCamYaw = p.heading + Math.PI + orbitOffset
  }
  if (next === 'jump') {
    jumpActive = true
    jumpVy = 5.2
  }
  if (avatar) {
    avatar.root.position.set(p.x, gy, p.z)
    avatar.root.rotation.y = p.heading
    avatar.heading = p.heading
    avatar.groundY = gy
    avatar.speed = 0
  }
  camYaw = p.heading + Math.PI + orbitOffset
  springArm.reset(new THREE.Vector3(p.x, gy, p.z))
  springArm.setPose({ yaw: camYaw, pitch: camPitch, distance: camDistance })
  updateButtons()
}

function updateHud(armLength: number, blocked: boolean): void {
  if (!avatar) return
  const snap = avatar.snapshot()
  dom.stateName.textContent = STATE_LABEL[snap.state]
  dom.speedVal.textContent = snap.speed.toFixed(2)
  dom.slopeVal.textContent = snap.slopeDegrees.toFixed(snap.slopeDegrees === 0 ? 0 : 1)
  dom.armVal.textContent = armLength.toFixed(2)
  dom.armVal.style.color = blocked ? '#ffb070' : ''
  dom.stateName.style.color =
    snap.state === 'run' || snap.state === 'jump' ? '#ffb070' : snap.state === 'walk' || snap.state === 'turnLeft' || snap.state === 'turnRight' ? '#bfe0a8' : '#ffd791'
}

const feet = new THREE.Vector3()
let lastFrame = performance.now()
let frames = 0
let fpsTime = 0
let fps = 0

function frame(now: number): void {
  requestAnimationFrame(frame)
  if (!avatar) return
  const dt = Math.min(Math.max((now - lastFrame) / 1000, 0), 0.05)
  lastFrame = now
  if (paused) {
    renderer.render(scene, camera)
    return
  }
  const cfg = MODES[mode]
  const sc = scenarios[activeScenario]
  const isTurn = mode === 'turnLeft' || mode === 'turnRight'
  const isJump = mode === 'jump'
  if (!probeFreeze && mode !== 'idle' && !isTurn) {
    s += cfg.speed * dt
    if (s >= sc.length) s = 0.15
  }
  const p = sc.pathAt(isTurn ? turnBaseS : s)
  let slope = sc.slopeAt(isTurn ? turnBaseS : s)
  let heading = p.heading
  if (mode === 'strafe') heading = p.heading + Math.PI / 2
  let speed = cfg.speed
  let gy = sc.groundAt(p.x, p.z)
  if (isTurn) {
    if (turnAngle < Math.PI / 2) turnAngle = Math.min(Math.PI / 2, turnAngle + 1.6 * dt)
    heading = turnBaseHeading + (mode === 'turnLeft' ? 1 : -1) * turnAngle
    speed = 0
    slope = 0
  }
  if (isJump) {
    if (!jumpActive && avatar.state !== 'jump' && jumpCooldown <= 0) {
      jumpActive = true
      jumpVy = 5.2
      jumpY = 0
    }
    if (jumpActive) {
      jumpY += jumpVy * dt
      jumpVy -= 9.81 * dt
      if (jumpY <= 0) {
        jumpY = 0
        jumpActive = false
        jumpVy = 0
        jumpCooldown = 0.45
      }
    } else if (jumpCooldown > 0) jumpCooldown -= dt
    gy = jumpY
  }
  const jumpSignals = isJump && !jumpInferred ? { airborne: jumpActive, verticalVelocity: jumpActive ? jumpVy : 0 } : {}
  avatar.update(dt, { speed, slopeRadians: slope, groundY: gy, heading, x: p.x, z: p.z, ...jumpSignals })

  const viewHeading = mode === 'strafe' ? p.heading : heading
  const desiredYaw = isTurn && turnCamYaw !== null ? turnCamYaw : viewHeading + Math.PI + orbitOffset
  camYaw += angleDelta(camYaw, desiredYaw) * (1 - Math.exp(-6 * dt))
  feet.set(p.x, gy, p.z)
  const res = springArm.update(dt, feet, { yaw: camYaw, pitch: camPitch, distance: camDistance })
  updateHud(res.armLength, res.blocked)
  renderer.render(scene, camera)

  frames++
  fpsTime += dt
  if (fpsTime > 0.5) {
    fps = frames / fpsTime
    frames = 0
    fpsTime = 0
  }
}

// ---------------------------------------------------------------------------
// Input: drag orbit, wheel zoom, 1-5 modes
// ---------------------------------------------------------------------------
{
  let dragging = false
  let lx = 0
  let ly = 0
  const el = renderer.domElement
  el.addEventListener('pointerdown', (e) => {
    dragging = true
    lx = e.clientX
    ly = e.clientY
    el.setPointerCapture(e.pointerId)
  })
  el.addEventListener('pointermove', (e) => {
    if (!dragging) return
    orbitOffset -= (e.clientX - lx) * 0.0055
    camPitch = clamp(camPitch + (e.clientY - ly) * 0.0035, -0.2, 1.12)
    lx = e.clientX
    ly = e.clientY
  })
  const stop = (e: PointerEvent) => {
    dragging = false
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
  }
  el.addEventListener('pointerup', stop)
  el.addEventListener('pointercancel', stop)
  el.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      camDistance = clamp(camDistance + e.deltaY * 0.0026, 2.2, 8.5)
    },
    { passive: false },
  )
  window.addEventListener('keydown', (e) => {
    const i = ['1', '2', '3', '4', '5', '6', '7', '8'].indexOf(e.key)
    if (i >= 0) api.setMode(MODE_ORDER[i])
    if (e.key === 'r') orbitOffset = -0.32
  })
  for (const b of dom.buttons) {
    b.addEventListener('click', () => api.setMode(b.dataset.mode as DemoMode))
  }
}

window.addEventListener('resize', () => {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setSize(window.innerWidth, window.innerHeight)
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
})

// ---------------------------------------------------------------------------
// Debug / QA API (used by scripts/v3/avatar-verify.mjs)
// ---------------------------------------------------------------------------
interface AvatarDemoSnapshot {
  ready: boolean
  mode: DemoMode
  scenario: ScenarioId
  state: string
  speed: number
  timeScale: number
  slopeDegrees: number
  groundTargetY: number
  armLength: number
  blocked: boolean
  cameraPosition: number[]
  avatarPosition: number[]
  heading: number
  inputHeading: number
  orbitOffset: number
  pitch: number
  distance: number
  weights: Record<string, number>
  clip: string
  clipTime: number
  turnRate: number
  jumpElapsed: number
  rootYaw: number
  cloak: boolean
  cloakStats?: { minY: number; maxY: number; bottomCenterY: number; topY: number; anchorY: number; rootY: number }
  fps: number
}

interface AvatarDemoApi {
  ready: boolean
  setMode: (mode: DemoMode, opts?: { s?: number }) => void
  setOrbit: (o: { yawOffset?: number; pitch?: number; distance?: number }) => void
  resetOrbit: () => void
  setPaused: (value: boolean) => void
  setJumpSignal: (inferred: boolean) => void
  getSnapshot: () => AvatarDemoSnapshot | null
  probeCollision: () => { restArm: number; blockedArm: number; shrink: number; wallDistance: number; probeYaw: number; cameraHeight: number; hits: boolean } | null
}

const api: AvatarDemoApi = {
  ready: false,
  setMode(next, opts) {
    orbitOffset = -0.32
    camPitch = 0.2
    camDistance = 4.9
    setMode(next, opts)
  },
  setOrbit(o) {
    if (o.yawOffset !== undefined) orbitOffset = o.yawOffset
    if (o.pitch !== undefined) camPitch = clamp(o.pitch, -0.2, 1.12)
    if (o.distance !== undefined) camDistance = clamp(o.distance, 2.2, 8.5)
  },
  resetOrbit() {
    orbitOffset = -0.32
    camPitch = 0.2
    camDistance = 4.9
  },
  setPaused(value) {
    paused = value
  },
  setJumpSignal(inferred) {
    jumpInferred = inferred
  },
  getSnapshot() {
    if (!avatar) return null
    const sc = scenarios[activeScenario]
    const p = sc.pathAt(s)
    const snap = avatar.snapshot()
    return {
      ready,
      mode,
      scenario: activeScenario,
      state: snap.state,
      speed: snap.speed,
      timeScale: snap.timeScale,
      slopeDegrees: snap.slopeDegrees,
      groundTargetY: snap.groundTargetY,
      armLength: springArm.armLength,
      blocked: springArm.blocked,
      cameraPosition: camera.position.toArray(),
      avatarPosition: avatar.root.position.toArray(),
      heading: snap.heading,
      inputHeading: snap.inputHeading,
      orbitOffset,
      pitch: camPitch,
      distance: camDistance,
      weights: snap.weights,
      clip: snap.clip,
      clipTime: snap.clipTime,
      turnRate: snap.turnRate,
      jumpElapsed: snap.jumpElapsed,
      rootYaw: avatar.root.rotation.y,
      cloak: avatar.cloak != null,
      cloakStats: (avatar.cloak as { stats?: () => { minY: number; maxY: number; bottomCenterY: number; topY: number; anchorY: number; rootY: number } } | null)?.stats?.(),
      fps,
      _p: [p.x, p.z],
    } as AvatarDemoSnapshot & { _p: number[] }
  },
  probeCollision() {
    if (!avatar) return null
    probeFreeze = true
    const sc = scenarios[activeScenario]
    const snap = avatar.snapshot()
    const apos = avatar.root.position.clone()
    const heading = snap.heading
    const probeYaw = heading + Math.PI
    const target = apos.clone()
    const wallDistance = 1.9

    const settle = (n: number): number => {
      for (let i = 0; i < n; i++) springArm.update(1 / 60, target, { yaw: probeYaw, pitch: 0.12, distance: camDistance })
      return springArm.armLength
    }

    springArm.setColliders(sc.colliders)
    springArm.reset(target)
    const restArm = settle(45)

    const wall = new THREE.Mesh(new THREE.BoxGeometry(6, 4, 0.32), new THREE.MeshStandardMaterial({ color: 0x8a8a8a }))
    wall.position.set(apos.x - Math.sin(heading) * wallDistance, apos.y + 2, apos.z - Math.cos(heading) * wallDistance)
    wall.rotation.y = heading
    wall.updateMatrixWorld(true)
    scene.add(wall)
    springArm.setColliders([...sc.colliders, wall])
    springArm.reset(target)
    const blockedArm = settle(45)
    const cameraHeight = camera.position.y - apos.y

    wall.removeFromParent()
    springArm.setColliders(sc.colliders)
    springArm.reset(target)
    settle(45)
    probeFreeze = false
    return { restArm, blockedArm, shrink: restArm - blockedArm, wallDistance, probeYaw, cameraHeight, hits: blockedArm < restArm - 0.2 }
  },
}
window.__avatarDemo = api

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
async function boot(): Promise<void> {
  try {
    const gltf = await new GLTFLoader().loadAsync(AVATAR_GLB)
    avatar = new AvatarController(gltf, {
      modelHeight: 1.75,
      walkThreshold: 0.25,
      runThreshold: 3.6,
      crossFadeSeconds: 0.18,
      slopeGain: 0.5,
      leanGain: 0.16,
      maxLeanRadians: 0.22,
      bankGain: 0.07,
      maxBankRadians: 0.16,
    })
    scene.add(avatar.root)
    avatar.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true
        o.receiveShadow = true
      }
    })

    dressXingzhe(avatar)
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    ready = true
    setMode('idle')
    api.ready = true
    window.__avatarDemo = api
    dom.loading.classList.add('done')
    setTimeout(() => (dom.loading.style.display = 'none'), 600)
    lastFrame = performance.now()
    requestAnimationFrame(frame)
  } catch (err) {
    dom.msg.textContent = '加载失败: ' + (err instanceof Error ? err.message : String(err))
    dom.loading.classList.add('done')
    console.error(err)
  }
}

// window declaration lives here so the QA script can find the API.
declare global {
  interface Window {
    __avatarDemo?: AvatarDemoApi
  }
}

boot()