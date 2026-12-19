/** M11 physics spike: Rapier3D collision world for free walking on the unified terrain. */
import * as THREE from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export interface CharacterInput {
  forward: number
  strafe: number
  run: boolean
  jump: boolean
  yaw: number
}

export interface CharacterState {
  x: number
  y: number
  z: number
  vy: number
  grounded: boolean
  speed: number
}

export interface GamePhysics {
  world: RAPIER.World
  controller: RAPIER.KinematicCharacterController
  body: RAPIER.RigidBody
  collider: RAPIER.Collider
  colliderCount: number
  triangleCount: number
  step(dt: number, input: CharacterInput): CharacterState
  teleport(x: number, feetY: number, z: number): void
  state(): CharacterState
  /** Raycast straight down (solid=true) against all colliders; returns top surface Y or null. */
  groundAt(x: number, z: number): number | null
  dispose(): void
}

/** Capsule: total height 1.72 m = 2*0.54 + 2*0.32; its centre sits 0.86 m above the feet. */
export const PLAYER_RADIUS = 0.32
export const PLAYER_HALF_HEIGHT = 0.54
export const PLAYER_CENTER_OFFSET = PLAYER_HALF_HEIGHT + PLAYER_RADIUS
export const EYE_HEIGHT = 1.62

let rapierReady: Promise<void> | null = null
export function initRapier(): Promise<void> {
  if (!rapierReady) rapierReady = RAPIER.init().then(() => undefined)
  return rapierReady
}

/** Build the collider world from the exact rendered 512x512 terrain geometry (trimesh). */
export function createGamePhysics(
  terrainGeometry: THREE.BufferGeometry,
  spawnFeet: [number, number, number],
  terrainFilter?: (centroidX: number, centroidZ: number, minX: number, maxX: number, minZ: number, maxZ: number) => boolean,
  noTerrain = false,
): GamePhysics {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  world.timestep = 1 / 60
  const terrainVerts = new Float32Array(terrainGeometry.getAttribute('position').array as ArrayLike<number>)
  const terrainIndexRaw = terrainGeometry.index?.array as ArrayLike<number> | undefined
  let terrainIdx = terrainIndexRaw ? new Uint32Array(terrainIndexRaw) : new Uint32Array(terrainVerts.length / 3)
  if (!terrainIndexRaw) for (let i = 0; i < terrainIdx.length; i++) terrainIdx[i] = i
  if (terrainFilter) {
    // M11 r2: carve a hole in the 512² terrain collider so the corridor chunks replace the old
    // coarse surface there (the 46 m grid had a 1.7 m lip blocking the stairs).
    const kept: number[] = []
    for (let i = 0; i < terrainIdx.length; i += 3) {
      const a = terrainIdx[i], b = terrainIdx[i + 1], c = terrainIdx[i + 2]
      const cx = (terrainVerts[a * 3] + terrainVerts[b * 3] + terrainVerts[c * 3]) / 3
      const cz = (terrainVerts[a * 3 + 2] + terrainVerts[b * 3 + 2] + terrainVerts[c * 3 + 2]) / 3
      const minX = Math.min(terrainVerts[a * 3], terrainVerts[b * 3], terrainVerts[c * 3])
      const maxX = Math.max(terrainVerts[a * 3], terrainVerts[b * 3], terrainVerts[c * 3])
      const minZ = Math.min(terrainVerts[a * 3 + 2], terrainVerts[b * 3 + 2], terrainVerts[c * 3 + 2])
      const maxZ = Math.max(terrainVerts[a * 3 + 2], terrainVerts[b * 3 + 2], terrainVerts[c * 3 + 2])
      if (terrainFilter(cx, cz, minX, maxX, minZ, maxZ)) kept.push(a, b, c)
    }
    terrainIdx = new Uint32Array(kept)
  }
  let colliderCount = 0
  let triangleCount = 0
  if (!noTerrain) {
    const terrainBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
    world.createCollider(RAPIER.ColliderDesc.trimesh(terrainVerts, terrainIdx).setFriction(0.9), terrainBody)
    colliderCount = 1
    triangleCount = terrainIdx.length / 3
  }

  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(spawnFeet[0], spawnFeet[1] + PLAYER_CENTER_OFFSET, spawnFeet[2]),
  )
  const collider = world.createCollider(RAPIER.ColliderDesc.capsule(PLAYER_HALF_HEIGHT, PLAYER_RADIUS).setFriction(0.4), body)

  const controller = world.createCharacterController(0.06)
  controller.setUp({ x: 0, y: 1, z: 0 })
  controller.enableAutostep(0.35, 0.18, true)
  controller.enableSnapToGround(0.35)
  controller.setMaxSlopeClimbAngle((50 * Math.PI) / 180)
  controller.setMinSlopeSlideAngle((36 * Math.PI) / 180)
  controller.setApplyImpulsesToDynamicBodies(true)
  controller.setCharacterMass(70)

  let vy = 0
  let grounded = false
  let speed = 0
  let st: CharacterState = { ...toFeet(), vy, grounded: false, speed: 0 }

  function toFeet(): { x: number; y: number; z: number } {
    const t = body.translation()
    return { x: t.x, y: t.y - PLAYER_CENTER_OFFSET, z: t.z }
  }

  const handle: GamePhysics = {
    world, controller, body, collider,
    get colliderCount() { return colliderCount },
    get triangleCount() { return triangleCount },
    teleport(x: number, feetY: number, z: number) {
      body.setTranslation({ x, y: feetY + PLAYER_CENTER_OFFSET, z }, true)
      vy = 0
      grounded = false
      st = { ...toFeet(), vy, grounded, speed: 0 }
    },
    state() { return st },
    groundAt(x: number, z: number) {
      const ray = new RAPIER.Ray({ x, y: 6000, z }, { x: 0, y: -1, z: 0 })
      const hit = world.castRay(ray, 12000, true)
      return hit ? 6000 - hit.toi : null
    },
    step(dt: number, input: CharacterInput): CharacterState {
      const d = Math.min(0.05, Math.max(0.001, dt))
      const walk = input.run ? 6.0 : 2.7
      const sin = Math.sin(input.yaw)
      const cos = Math.cos(input.yaw)
      // yaw 0 looks toward -Z; strafe right is +X at yaw 0.
      const dx = (-sin * input.forward + cos * input.strafe) * walk * d
      const dz = (-cos * input.forward - sin * input.strafe) * walk * d
      if (input.jump && grounded) { vy = 5.2; grounded = false }
      vy -= 9.81 * d
      controller.computeColliderMovement(collider, { x: dx, y: vy * d, z: dz })
      const mv = controller.computedMovement()
      grounded = controller.computedGrounded()
      if (grounded && vy < 0) vy = 0
      const t = body.translation()
      body.setTranslation({ x: t.x + mv.x, y: t.y + mv.y, z: t.z + mv.z }, true)
      // Step so the query pipeline sees the moved kinematic body on the next call.
      world.step()
      speed = Math.hypot(mv.x, mv.z) / d
      st = { ...toFeet(), vy, grounded, speed }
      return st
    },
    dispose() {
      world.free()
    },
  }
  void collider
  return handle
}

export interface TrimeshData { vertices: Float32Array; indices: Uint32Array; triangles: number }
export interface GltfTrimesh extends TrimeshData { scene: THREE.Object3D }

/** Load a world-baked GLB: keep the scene for rendering and merge its meshes into one trimesh. */
export async function loadGltfWithTrimesh(url: string): Promise<GltfTrimesh> {
  const res = await fetch(url)
  if (!res.ok) throw new Error('HTTP ' + res.status)
  const gltf = await new GLTFLoader().parseAsync(await res.arrayBuffer(), '')
  gltf.scene.updateMatrixWorld(true)
  const vs: number[] = []
  const is: number[] = []
  let vcount = 0
  const v = new THREE.Vector3()
  gltf.scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    const g = mesh.geometry
    const pos = g.getAttribute('position')
    if (!pos) return
    const m = mesh.matrixWorld
    const base = vcount
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m)
      vs.push(v.x, v.y, v.z)
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) is.push(base + g.index.getX(i))
    else for (let i = 0; i < pos.count; i++) is.push(base + i)
    vcount += pos.count
  })
  return { scene: gltf.scene, vertices: new Float32Array(vs), indices: new Uint32Array(is), triangles: is.length / 3 }
}

/** Load a world-baked station LOD0 GLB and merge its meshes into one Rapier trimesh. */
export async function loadGlbTrimesh(url: string): Promise<TrimeshData> {
  const full = await loadGltfWithTrimesh(url)
  return { vertices: full.vertices, indices: full.indices, triangles: full.triangles }
}
 
 
 
 
