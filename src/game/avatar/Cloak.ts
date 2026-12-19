/**
 * Procedural travel cloak (披风) for 泰山行者 · 云阶 — v2.
 *
 * A 9 x 12 verlet cloth grid hangs from the upper-back bone and is simulated in
 * world space. Changes vs v1:
 *  - UVs are mirrored so the back-side 泰 emblem reads left-to-right from behind
 *    (the viewer sees the cloth's back face, where +X is screen-right);
 *  - fixed-timestep sub-stepping (<=1/60 s per step, up to 6) keeps the motion
 *    smooth and stable on low frame rates instead of clamping dt;
 *  - the lower hem is tethered to the shoulders (max stretch) so it can't drift;
 *  - richer wind (two frequencies + gusts), stronger local body capsule, a
 *    "stay behind the torso" plane and a ground clamp prevent clipping.
 */
import * as THREE from 'three'
import type { AvatarController } from './AvatarController'

export interface CloakOptions {
  columns?: number
  rows?: number
  topWidth?: number
  bottomWidth?: number
  topY?: number
  topZ?: number
  length?: number
  /** Skeleton bone the top row follows (default 'Bip01 Spine2'; underscore variant is tried too). */
  anchorBone?: string
  texture?: THREE.Texture
  gravity?: number
  /** velocity damping per second (higher = less swinging) */
  drag?: number
  wind?: number
  iterations?: number
  /** chest-body capsule radius used by the collision guard. */
  bodyRadius?: number
}

const clamp = THREE.MathUtils.clamp

interface Constraint {
  a: number
  b: number
  rest: number
  stiff: number
}

export class Cloak {
  readonly mesh: THREE.Mesh
  readonly geometry: THREE.BufferGeometry
  readonly material: THREE.MeshStandardMaterial

  private readonly avatar: AvatarController
  private readonly cols: number
  private readonly rows: number
  private readonly n: number
  private readonly anchorBone: THREE.Object3D | null
  private readonly anchorBoneName: string
  private readonly anchorLocal: Float32Array
  private readonly anchorWorld: Float32Array
  private readonly rest: Float32Array
  /** max distance from the column anchor (rest length * 1.07) — stops drift */
  private readonly maxLen: Float32Array
  private readonly wx: Float32Array
  private readonly wy: Float32Array
  private readonly wz: Float32Array
  private readonly px: Float32Array
  private readonly py: Float32Array
  private readonly pz: Float32Array
  private readonly constraints: Constraint[] = []
  private readonly tmpV = new THREE.Vector3()
  private readonly tmpInv = new THREE.Matrix4()

  private initialized = false
  private time = 0
  private readonly lastRoot = new THREE.Vector3(Infinity, Infinity, Infinity)

  private readonly options: Required<Omit<CloakOptions, 'texture'>>

  constructor(avatar: AvatarController, options: CloakOptions = {}) {
    this.avatar = avatar
    this.options = {
      columns: options.columns ?? 9,
      rows: options.rows ?? 12,
      topWidth: options.topWidth ?? 0.52,
      bottomWidth: options.bottomWidth ?? 0.84,
      topY: options.topY ?? 1.43,
      topZ: options.topZ ?? -0.13,
      length: options.length ?? 1.02,
      anchorBone: options.anchorBone ?? 'Bip01 Spine2',
      gravity: options.gravity ?? 9.8,
      drag: options.drag ?? 1.15,
      wind: options.wind ?? 2.1,
      iterations: options.iterations ?? 3,
      bodyRadius: options.bodyRadius ?? 0.235,
    }
    this.cols = this.options.columns
    this.rows = this.options.rows
    this.n = this.cols * this.rows
    this.anchorBoneName = this.options.anchorBone
    this.anchorBone =
      avatar.model.getObjectByName(this.anchorBoneName) ?? avatar.model.getObjectByName(this.anchorBoneName.replace(/ /g, '_')) ?? null
    this.anchorLocal = new Float32Array(this.cols * 3)
    this.anchorWorld = new Float32Array(this.cols * 3)
    this.rest = new Float32Array(this.n * 3)
    this.maxLen = new Float32Array(this.n)
    this.wx = new Float32Array(this.n)
    this.wy = new Float32Array(this.n)
    this.wz = new Float32Array(this.n)
    this.px = new Float32Array(this.n)
    this.py = new Float32Array(this.n)
    this.pz = new Float32Array(this.n)

    // rest layout in avatar-root local space (Y up, +Z forward => cloak is at -Z)
    for (let r = 0; r < this.rows; r++) {
      const v = r / (this.rows - 1)
      const w = this.options.topWidth + (this.options.bottomWidth - this.options.topWidth) * v
      for (let c = 0; c < this.cols; c++) {
        const u = c / (this.cols - 1)
        const i = r * this.cols + c
        this.rest[i * 3] = (u - 0.5) * w
        this.rest[i * 3 + 1] = this.options.topY - this.options.length * v
        this.rest[i * 3 + 2] =
          this.options.topZ + 0.075 * (2 * u - 1) * (2 * u - 1) - 0.11 * v - 0.045 * Math.sin(v * Math.PI)
      }
    }
    // Anchor offsets come from the bind (rest) pose, not from the animation that happens
    // to be playing at the first update: a re-hang during a crouch would otherwise
    // calibrate the spine offset ~0.3 m too high and lift the cloth over the shoulders
    // once the spine straightens.
    this.avatar.root.updateMatrixWorld(true)
    for (let c = 0; c < this.cols; c++) {
      if (this.anchorBone) {
        this.tmpV.set(this.rest[c * 3], this.rest[c * 3 + 1], this.rest[c * 3 + 2])
        this.avatar.root.localToWorld(this.tmpV)
        this.anchorBone.worldToLocal(this.tmpV)
        this.anchorLocal[c * 3] = this.tmpV.x
        this.anchorLocal[c * 3 + 1] = this.tmpV.y
        this.anchorLocal[c * 3 + 2] = this.tmpV.z
      } else {
        this.anchorLocal[c * 3] = this.rest[c * 3]
        this.anchorLocal[c * 3 + 1] = this.rest[c * 3 + 1]
        this.anchorLocal[c * 3 + 2] = this.rest[c * 3 + 2]
      }
    }
    for (let i = 0; i < this.n; i++) {
      const c = i % this.cols
      const dx = this.rest[i * 3] - this.rest[c * 3]
      const dy = this.rest[i * 3 + 1] - this.rest[c * 3 + 1]
      const dz = this.rest[i * 3 + 2] - this.rest[c * 3 + 2]
      this.maxLen[i] = Math.hypot(dx, dy, dz) * 1.07
    }

    // distance constraints from the rest layout
    const add = (a: number, b: number, stiff: number) => {
      const dx = this.rest[a * 3] - this.rest[b * 3]
      const dy = this.rest[a * 3 + 1] - this.rest[b * 3 + 1]
      const dz = this.rest[a * 3 + 2] - this.rest[b * 3 + 2]
      this.constraints.push({ a, b, rest: Math.hypot(dx, dy, dz), stiff })
    }
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const i = r * this.cols + c
        if (r + 1 < this.rows) add(i, i + this.cols, 1)
        if (c + 1 < this.cols) add(i, i + 1, 0.38)
        if (r + 1 < this.rows && c + 1 < this.cols) add(i, i + this.cols + 1, 0.2)
        if (r + 1 < this.rows && c > 0) add(i, i + this.cols - 1, 0.2)
        if (r + 2 < this.rows) add(i, i + 2 * this.cols, 0.22)
      }
    }

    // geometry: u MUST increase toward screen-right when seen from behind, i.e.
    // toward local -X.  (Camera behind the avatar looks along +Z: screen right = -X.)
    const geo = new THREE.BufferGeometry()
    const pos = new Float32Array(this.n * 3)
    const uv = new Float32Array(this.n * 2)
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const i = r * this.cols + c
        pos[i * 3] = this.rest[i * 3]
        pos[i * 3 + 1] = this.rest[i * 3 + 1]
        pos[i * 3 + 2] = this.rest[i * 3 + 2]
        uv[i * 2] = 1 - c / (this.cols - 1)
        uv[i * 2 + 1] = 1 - r / (this.rows - 1)
      }
    }
    const index: number[] = []
    for (let r = 0; r < this.rows - 1; r++) {
      for (let c = 0; c < this.cols - 1; c++) {
        const a = r * this.cols + c
        const b = a + 1
        const d = a + this.cols
        const e = d + 1
        index.push(a, d, b, b, d, e)
      }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    geo.setIndex(index)
    geo.computeVertexNormals()
    this.geometry = geo

    this.material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: options.texture ?? null,
      roughness: 0.94,
      metalness: 0,
      side: THREE.DoubleSide,
    })
    this.mesh = new THREE.Mesh(geo, this.material)
    this.mesh.name = 'XingzheCloak'
    this.mesh.castShadow = true
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
    this.avatar.root.add(this.mesh)
  }

  private init(avatar: AvatarController): void {
    const root = avatar.root
    root.updateMatrixWorld(true)
    for (let i = 0; i < this.n; i++) {
      this.tmpV.set(this.rest[i * 3], this.rest[i * 3 + 1], this.rest[i * 3 + 2])
      root.localToWorld(this.tmpV)
      this.wx[i] = this.px[i] = this.tmpV.x
      this.wy[i] = this.py[i] = this.tmpV.y
      this.wz[i] = this.pz[i] = this.tmpV.z
    }
    this.initialized = true
  }

  update(dt: number, avatar: AvatarController): void {
    const total = clamp(dt, 0, 0.1)
    if (total <= 0) return
    const root = avatar.root
    root.updateMatrixWorld(true)
    // teleport (setMode / respawn): re-hang the cloth at the new pose instead of
    // dragging it metres across the world (which would tether-collapse it)
    const teleported = !this.initialized || this.lastRoot.distanceTo(root.position) > 0.8
    if (teleported) this.init(avatar)
    this.lastRoot.copy(root.position)
    this.time += total
    const bone = this.anchorBone
    const boneMatrix = bone ? bone.matrixWorld : root.matrixWorld
    for (let c = 0; c < this.cols; c++) {
      this.tmpV.set(this.anchorLocal[c * 3], this.anchorLocal[c * 3 + 1], this.anchorLocal[c * 3 + 2]).applyMatrix4(boneMatrix)
      this.anchorWorld[c * 3] = this.tmpV.x
      this.anchorWorld[c * 3 + 1] = this.tmpV.y
      this.anchorWorld[c * 3 + 2] = this.tmpV.z
    }

    // fixed-timestep sub-stepping: no matter the frame rate the cloth advances in
    // <= 1/60 s steps (up to 6 per frame), so it stays smooth and stable.
    const sub = Math.min(6, Math.max(1, Math.ceil(total / (1 / 60))))
    const h = total / sub
    for (let s = 0; s < sub; s++) this.substep(h, avatar, root)
    this.writeGeometry(root)
  }

  private substep(h: number, avatar: AvatarController, root: THREE.Object3D): void {
    const drag = Math.exp(-this.options.drag * h)
    const gdt2 = this.options.gravity * h * h
    const t = this.time
    const windA = this.options.wind * (0.62 + 0.38 * Math.sin(t * 0.83 + 1.1))

    // integrate (world space, verlet)
    for (let i = this.cols; i < this.n; i++) {
      const row = Math.floor(i / this.cols)
      const col = i % this.cols
      const vf = row / (this.rows - 1)
      const vx = (this.wx[i] - this.px[i]) * drag
      const vy = (this.wy[i] - this.py[i]) * drag
      const vz = (this.wz[i] - this.pz[i]) * drag
      this.px[i] = this.wx[i]
      this.py[i] = this.wy[i]
      this.pz[i] = this.wz[i]
      const flutter = 0.6 * Math.sin(t * 2.6 + row * 0.62 + col * 0.52) + 0.4 * Math.sin(t * 6.3 + row * 1.25 - col * 0.8)
      const windX = windA * flutter * (0.25 + 0.75 * vf)
      const windZ = windA * 0.45 * Math.sin(t * 1.9 + row * 0.45 + col * 0.35) * vf
      this.wx[i] += vx + windX * h * h
      this.wy[i] += vy - gdt2
      this.wz[i] += vz + windZ * h * h
    }
    for (let c = 0; c < this.cols; c++) {
      this.wx[c] = this.anchorWorld[c * 3]
      this.wy[c] = this.anchorWorld[c * 3 + 1]
      this.wz[c] = this.anchorWorld[c * 3 + 2]
      this.px[c] = this.wx[c]
      this.py[c] = this.wy[c]
      this.pz[c] = this.wz[c]
    }

    // distance constraints
    const cons = this.constraints
    for (let it = 0; it < this.options.iterations; it++) {
      for (let k = 0; k < cons.length; k++) {
        const cn = cons[k]
        const a = cn.a
        const b = cn.b
        let dx = this.wx[b] - this.wx[a]
        let dy = this.wy[b] - this.wy[a]
        let dz = this.wz[b] - this.wz[a]
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz)
        if (dist < 1e-6) continue
        const diff = ((dist - cn.rest) / dist) * cn.stiff
        // Proper half-weights: pinned anchor => the free end takes the whole correction;
        // two free particles each take half (a 2x factor here would overshoot / inject energy).
        const wA = a < this.cols ? 0 : 0.5
        const wB = b < this.cols ? 0 : 0.5
        const wSum = wA + wB || 1
        dx *= diff
        dy *= diff
        dz *= diff
        this.wx[a] += (dx * wA) / wSum
        this.wy[a] += (dy * wA) / wSum
        this.wz[a] += (dz * wA) / wSum
        this.wx[b] -= (dx * wB) / wSum
        this.wy[b] -= (dy * wB) / wSum
        this.wz[b] -= (dz * wB) / wSum
      }
      for (let c = 0; c < this.cols; c++) {
        this.wx[c] = this.anchorWorld[c * 3]
        this.wy[c] = this.anchorWorld[c * 3 + 1]
        this.wz[c] = this.anchorWorld[c * 3 + 2]
      }
    }

    // collision: capsule + "stay behind the torso" plane + ground; all in root-local
    // x/z (root only yaws), so it survives turns and slope lean.
    const rx = root.position.x
    const ry = root.position.y
    const rz = root.position.z
    // body facing (heading), not root.rotation.y: during turn clips the root yaw is
    // compensated by the pelvis yaw, so only `heading` matches the visible torso.
    const ca = Math.cos(avatar.heading)
    const sa = Math.sin(avatar.heading)
    const br = this.options.bodyRadius
    // during a jump `root.y` follows the ballistic height, not the floor: clamping to
    // root.y+0.03 would pin the cloth to the airborne feet and bunch it over the head.
    const skipGround = avatar.state === 'jump'
    for (let i = this.cols; i < this.n; i++) {
      const relY = this.wy[i] - ry
      let dx = this.wx[i] - rx
      let dz = this.wz[i] - rz
      let lx = ca * dx - sa * dz
      let lz = sa * dx + ca * dz
      if (relY > 0.18 && relY < 1.58) {
        const r = br * (relY > 1.15 ? 1.06 : relY > 0.72 ? 0.96 : 0.81)
        const d = Math.hypot(lx, lz)
        if (d < r) {
          if (d > 1e-4) {
            lx *= r / d
            lz *= r / d
          } else {
            lz = -r
          }
        }
        // never let the cloth cross to the front of the torso
        if (Math.abs(lx) < 0.33 && lz > -0.045) lz = -0.045
      }
      this.wx[i] = rx + ca * lx + sa * lz
      this.wz[i] = rz - sa * lx + ca * lz
      // don't let the hem flip up over the head on a jump: cap at shoulder height + 8 cm
      const yCap = ry + this.options.topY + 0.08
      if (this.wy[i] > yCap) this.wy[i] = yCap
      if (!skipGround && this.wy[i] < ry + 0.03) {
        this.wy[i] = ry + 0.03
        this.px[i] = this.wx[i]
        this.pz[i] = this.wz[i]
      }
    }

    // tether every particle to its column anchor so the hem cannot drift away
    for (let i = this.cols; i < this.n; i++) {
      const c = i % this.cols
      const ax = this.anchorWorld[c * 3]
      const ay = this.anchorWorld[c * 3 + 1]
      const az = this.anchorWorld[c * 3 + 2]
      const dx = this.wx[i] - ax
      const dy = this.wy[i] - ay
      const dz = this.wz[i] - az
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz)
      const maxD = this.maxLen[i]
      if (d > maxD && d > 1e-6) {
        const f = maxD / d
        this.wx[i] = ax + dx * f
        this.wy[i] = ay + dy * f
        this.wz[i] = az + dz * f
      }
    }
  }

  private writeGeometry(root: THREE.Object3D): void {
    this.tmpInv.copy(root.matrixWorld).invert()
    const pos = this.geometry.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < this.n; i++) {
      this.tmpV.set(this.wx[i], this.wy[i], this.wz[i]).applyMatrix4(this.tmpInv)
      pos.setXYZ(i, this.tmpV.x, this.tmpV.y, this.tmpV.z)
    }
    pos.needsUpdate = true
    this.geometry.computeVertexNormals()
    const nrm = this.geometry.getAttribute('normal') as THREE.BufferAttribute
    if (nrm) nrm.needsUpdate = true
  }

  /** QA diagnostics: root-local bounds of the cloth and its bottom hem height. */
  stats(): { minY: number; maxY: number; bottomCenterY: number; topY: number; anchorY: number; rootY: number } {
    const inv = new THREE.Matrix4().copy(this.avatar.root.matrixWorld).invert()
    const v = new THREE.Vector3()
    let minY = 1e9
    let maxY = -1e9
    for (let i = 0; i < this.n; i++) {
      v.set(this.wx[i], this.wy[i], this.wz[i]).applyMatrix4(inv)
      minY = Math.min(minY, v.y)
      maxY = Math.max(maxY, v.y)
    }
    const bc = (this.rows - 1) * this.cols + Math.floor(this.cols / 2)
    v.set(this.wx[bc], this.wy[bc], this.wz[bc]).applyMatrix4(inv)
    return { minY: +minY.toFixed(3), maxY: +maxY.toFixed(3), bottomCenterY: +v.y.toFixed(3), topY: this.options.topY, anchorY: +this.anchorWorld[Math.floor(this.cols / 2) * 3 + 1].toFixed(3), rootY: +this.avatar.root.position.y.toFixed(3) }
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.geometry.dispose()
    this.material.dispose()
  }
}