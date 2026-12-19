/**
 * Procedural travel cloak (披风) for 泰山行者 · 云阶.
 *
 * A verlet cloth grid (9 x 12 by default) hangs from the avatar's upper-back
 * bone and is simulated in world space, then written back as a non-skinned
 * mesh parented to the avatar root. Inertia makes it trail when running, lift
 * on a jump, swing on turns and flutter in the wind; simple body-capsule and
 * ground collision keep it out of the torso.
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
  /** Skeleton bone the top row follows (default 'Bip01 Spine2'). */
  anchorBone?: string
  texture?: THREE.Texture
  gravity?: number
  /** velocity damping per second (higher = less swinging) */
  drag?: number
  wind?: number
  iterations?: number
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
      drag: options.drag ?? 1.5,
      wind: options.wind ?? 1.6,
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

    // geometry
    const geo = new THREE.BufferGeometry()
    const pos = new Float32Array(this.n * 3)
    const uv = new Float32Array(this.n * 2)
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const i = r * this.cols + c
        pos[i * 3] = this.rest[i * 3]
        pos[i * 3 + 1] = this.rest[i * 3 + 1]
        pos[i * 3 + 2] = this.rest[i * 3 + 2]
        uv[i * 2] = c / (this.cols - 1)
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
    const bone = this.anchorBone
    for (let c = 0; c < this.cols; c++) {
      if (bone) {
        this.tmpV.set(this.rest[c * 3], this.rest[c * 3 + 1], this.rest[c * 3 + 2])
        root.localToWorld(this.tmpV)
        bone.worldToLocal(this.tmpV)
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
      this.tmpV.set(this.rest[i * 3], this.rest[i * 3 + 1], this.rest[i * 3 + 2])
      root.localToWorld(this.tmpV)
      this.wx[i] = this.px[i] = this.tmpV.x
      this.wy[i] = this.py[i] = this.tmpV.y
      this.wz[i] = this.pz[i] = this.tmpV.z
    }
    this.initialized = true
  }

  update(dt: number, avatar: AvatarController): void {
    const step = clamp(dt, 0, 0.033)
    if (step <= 0) return
    if (!this.initialized) this.init(avatar)
    this.time += step
    const root = avatar.root
    root.updateMatrixWorld(true)
    const bone = this.anchorBone
    const boneMatrix = bone ? bone.matrixWorld : root.matrixWorld

    // anchors follow the upper-back bone
    for (let c = 0; c < this.cols; c++) {
      this.tmpV.set(this.anchorLocal[c * 3], this.anchorLocal[c * 3 + 1], this.anchorLocal[c * 3 + 2]).applyMatrix4(boneMatrix)
      this.anchorWorld[c * 3] = this.tmpV.x
      this.anchorWorld[c * 3 + 1] = this.tmpV.y
      this.anchorWorld[c * 3 + 2] = this.tmpV.z
    }

    // integrate (world space, verlet)
    const damp = Math.exp(-this.options.drag * step)
    const gdt2 = this.options.gravity * step * step
    const windA = this.options.wind
    for (let i = this.cols; i < this.n; i++) {
      const row = Math.floor(i / this.cols)
      const vf = row / (this.rows - 1)
      const vx = (this.wx[i] - this.px[i]) * damp
      const vy = (this.wy[i] - this.py[i]) * damp
      const vz = (this.wz[i] - this.pz[i]) * damp
      this.px[i] = this.wx[i]
      this.py[i] = this.wy[i]
      this.pz[i] = this.wz[i]
      const windX = Math.sin(this.time * 1.9 + row * 0.55 + i * 0.33) * windA * (0.25 + 0.75 * vf)
      const windZ = Math.cos(this.time * 1.4 + row * 0.4) * windA * 0.5 * vf
      this.wx[i] += vx + windX * step * step
      this.wy[i] += vy - gdt2
      this.wz[i] += vz + windZ * step * step
    }
    for (let c = 0; c < this.cols; c++) {
      this.wx[c] = this.anchorWorld[c * 3]
      this.wy[c] = this.anchorWorld[c * 3 + 1]
      this.wz[c] = this.anchorWorld[c * 3 + 2]
      this.px[c] = this.wx[c]
      this.py[c] = this.wy[c]
      this.pz[c] = this.wz[c]
    }

    // constraints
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
        const wA = a < this.cols ? 0 : 0.5
        const wB = b < this.cols ? 0 : 0.5
        dx *= diff
        dy *= diff
        dz *= diff
        this.wx[a] += dx * wA * 2
        this.wy[a] += dy * wA * 2
        this.wz[a] += dz * wA * 2
        this.wx[b] -= dx * wB * 2
        this.wy[b] -= dy * wB * 2
        this.wz[b] -= dz * wB * 2
      }
      for (let c = 0; c < this.cols; c++) {
        this.wx[c] = this.anchorWorld[c * 3]
        this.wy[c] = this.anchorWorld[c * 3 + 1]
        this.wz[c] = this.anchorWorld[c * 3 + 2]
      }
    }

    // soft body capsule + ground
    const rx = root.position.x
    const ry = root.position.y
    const rz = root.position.z
    const br = this.options.bodyRadius
    for (let i = this.cols; i < this.n; i++) {
      const relY = this.wy[i] - ry
      if (relY > 0.2 && relY < 1.55) {
        const dx = this.wx[i] - rx
        const dz = this.wz[i] - rz
        const d = Math.hypot(dx, dz)
        const r = relY > 1.2 ? br : br * 0.86
        if (d > 1e-4 && d < r) {
          const f = r / d
          this.wx[i] = rx + dx * f
          this.wz[i] = rz + dz * f
        }
      }
      if (this.wy[i] < ry + 0.03) {
        this.wy[i] = ry + 0.03
        this.px[i] = this.wx[i]
        this.pz[i] = this.wz[i]
      }
    }

    // write to geometry in root-local space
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

  dispose(): void {
    this.mesh.removeFromParent()
    this.geometry.dispose()
    this.material.dispose()
  }
}