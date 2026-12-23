/**
 * 泰山行者 · 云阶 — procedural travel cloak (披风) for the Babylon AvatarVisual.
 *
 * Pure, engine-free port of the old-site Three.js Cloak.ts (9 x 12 verlet cloth,
 * world-space anchors on Bip01 Spine2, torso capsule + "stay behind" plane + ground
 * clamp, tether, fixed sub-stepping, two-frequency wind) and of the painted
 * 泰 / 行者 · 云阶 cloth texture from xingzheStyle.ts.
 *
 * This module has NO Babylon runtime import: the simulation is unit-testable in
 * plain Node. The Babylon mesh/texture binding lives in avatarVisual.ts.
 *
 * World-space design (same as old Cloak.ts, now adapted to AvatarVisual):
 *   - The cloth particles are simulated in world metres at 1.75 m layout scale.
 *   - The top row is pinned to per-column anchor points on the animated
 *     Bip01 Spine2 TransformNode (computed by the caller each tick).
 *   - Because the simulation is world-space (not root-local), turning or
 *     jumping the avatar makes the cloth lag/swing behind with inertia; the
 *     torso capsule is built from the body heading so it swings around the
 *     back when the body rotates, and the ground clamp is skipped while airborne.
 *   - Teleport / initial pose / scale change -> re-hang from the rest layout.
 */
export const CLOAK_COLS = 9
export const CLOAK_ROWS = 12
export const CLOAK_POINT_COUNT = CLOAK_COLS * CLOAK_ROWS
export const CLOAK_TRIANGLE_COUNT = (CLOAK_COLS - 1) * (CLOAK_ROWS - 1) * 2
export const CLOAK_TEXTURE_WIDTH = 512
export const CLOAK_TEXTURE_HEIGHT = 768
export const CLOAK_ANCHOR_BONE = 'Bip01 Spine2'
export const CLOAK_MESH_NAME = 'XingzheCloak'
/** The cloak rest layout below is authored for the old-site 1.75 m normalised avatar. */
export const CLOAK_LAYOUT_HEIGHT_M = 1.75

export interface CloakOptions {
  columns?: number
  rows?: number
  /** Top row width (m, 1.75 m layout). Default 0.52. */
  topWidth?: number
  /** Bottom hem width (m). Default 0.84. */
  bottomWidth?: number
  /** World-local Y of the top row (m). Default 1.43. */
  topY?: number
  /** World-local Z of the top row (m; cloth is at -Z). Default -0.13. */
  topZ?: number
  /** Cloth column length (m). Default 1.02. */
  length?: number
  gravity?: number
  /** Velocity damping per second (higher = less swing). Default 1.15. */
  drag?: number
  wind?: number
  iterations?: number
  /** Chest-body capsule radius (m). Default 0.235. */
  bodyRadius?: number
  /** Cap a single update dt (s). Default 0.1. */
  maxStepSeconds?: number
  /** Max verlet sub-steps per update. Default 6 (sub-step <= 1/60 s). */
  maxSubsteps?: number
  /** Horizontal root distance above which a move is a teleport -> re-hang. Default 0.8 m. */
  teleportDistanceM?: number
  /** Vertical root distance above which a move is a teleport -> re-hang (default 2.5 m; a jump apex ~1.4 m is not a teleport). */
  teleportVerticalDistanceM?: number
  /**
   * Anchor-crouch rehang (2026-12-20 feedback): after a teleport the state machine plays one
   * land/Jump beat that drops the spine anchor ~0.3 m and lifts it back; wihtout this the
   * world-space cloth is scrunched then lifted to hem~0.8 for ~1 s. If the anchor centre
   * departs from its hung rest height by more than this (m) and then stabilises back,
   * the cloth re-hangs cleanly at the standing pose. Default 0.18 m.
   */
  crouchRehangM?: number
  /** Recovery tolerance: anchor must be back within this of the hung rest height before rehang. Default 0.08 m. */
  crouchRecoverM?: number
  /** Anchor bone name (diagnostics only; the Babylon binder resolves it on the skeleton). */
  anchorBone?: string
}

export interface CloakResolvedOptions {
  columns: number
  rows: number
  topWidth: number
  bottomWidth: number
  topY: number
  topZ: number
  length: number
  gravity: number
  drag: number
  wind: number
  iterations: number
  bodyRadius: number
  maxStepSeconds: number
  maxSubsteps: number
  teleportDistanceM: number
  teleportVerticalDistanceM: number
  crouchRehangM: number
  crouchRecoverM: number
  anchorBone: string
}

export const CLOAK_DEFAULT_OPTIONS: Readonly<CloakResolvedOptions> = Object.freeze({
  columns: CLOAK_COLS,
  rows: CLOAK_ROWS,
  topWidth: 0.52,
  bottomWidth: 0.84,
  topY: 1.43,
  topZ: -0.13,
  length: 1.02,
  gravity: 9.8,
  drag: 1.15,
  wind: 2.1,
  iterations: 3,
  bodyRadius: 0.235,
  maxStepSeconds: 0.1,
  maxSubsteps: 6,
  teleportDistanceM: 0.8,
  teleportVerticalDistanceM: 2.5,
  crouchRehangM: 0.18,
  crouchRecoverM: 0.08,
  anchorBone: CLOAK_ANCHOR_BONE,
})

export function resolveCloakOptions(options: CloakOptions = {}): CloakResolvedOptions {
  const d = CLOAK_DEFAULT_OPTIONS
  const pick = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
  const columns = Math.max(2, Math.floor(pick(options.columns, d.columns)))
  const rows = Math.max(2, Math.floor(pick(options.rows, d.rows)))
  return {
    columns,
    rows,
    topWidth: pick(options.topWidth, d.topWidth),
    bottomWidth: pick(options.bottomWidth, d.bottomWidth),
    topY: pick(options.topY, d.topY),
    topZ: pick(options.topZ, d.topZ),
    length: pick(options.length, d.length),
    gravity: pick(options.gravity, d.gravity),
    drag: pick(options.drag, d.drag),
    wind: pick(options.wind, d.wind),
    iterations: Math.max(1, Math.floor(pick(options.iterations, d.iterations))),
    bodyRadius: pick(options.bodyRadius, d.bodyRadius),
    maxStepSeconds: pick(options.maxStepSeconds, d.maxStepSeconds),
    maxSubsteps: Math.max(1, Math.floor(pick(options.maxSubsteps, d.maxSubsteps))),
    teleportDistanceM: pick(options.teleportDistanceM, d.teleportDistanceM),
    teleportVerticalDistanceM: pick(options.teleportVerticalDistanceM, d.teleportVerticalDistanceM),
    crouchRehangM: pick(options.crouchRehangM, d.crouchRehangM),
    crouchRecoverM: pick(options.crouchRecoverM, d.crouchRecoverM),
    anchorBone: typeof options.anchorBone === 'string' && options.anchorBone.length > 0 ? options.anchorBone : d.anchorBone,
  }
}

export interface CloakConstraint {
  a: number
  b: number
  rest: number
  stiff: number
}

export interface CloakLayout {
  cols: number
  rows: number
  n: number
  /** Rest positions (n*3) in 1.75 m layout metres: root-local Y-up, +Z forward (cloth at -Z). */
  rest: Float32Array
  /** UVs (n*2): u increases toward local -X (screen-right seen from behind); v=1 at the top row. */
  uv: Float32Array
  indices: number[]
  /** Top-row rest points (cols*3) — used to derive spine-local anchor offsets. */
  anchorRest: Float32Array
  /** Max tether distance per particle (rest length to its column anchor * 1.07). */
  maxLen: Float32Array
  constraints: CloakConstraint[]
}

export function buildCloakLayout(options: CloakOptions = {}): CloakLayout {
  const o = resolveCloakOptions(options)
  const cols = o.columns
  const rows = o.rows
  const n = cols * rows
  const rest = new Float32Array(n * 3)
  const uv = new Float32Array(n * 2)
  for (let r = 0; r < rows; r++) {
    const v = r / (rows - 1)
    const w = o.topWidth + (o.bottomWidth - o.topWidth) * v
    for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1)
      const i = r * cols + c
      const su = 2 * u - 1
      // W12b 披肩: the top row follows the shoulder line — centre sits just behind the neck,
      // the outer columns drop and wrap forward over the shoulder tops (not a straight board).
      const shoulder = r === 0 ? su * su : 0
      rest[i * 3] = (u - 0.5) * w
      rest[i * 3 + 1] = o.topY - o.length * v - 0.055 * shoulder
      rest[i * 3 + 2] = o.topZ + 0.075 * su * su - 0.11 * v - 0.045 * Math.sin(v * Math.PI) + 0.06 * shoulder
      // Old Cloak.ts UV convention: u increases toward screen-right when seen from behind
      // (= local -X), v=1 at the top row. (Babylon DynamicTexture is drawn/updated to match.)
      uv[i * 2] = 1 - c / (cols - 1)
      uv[i * 2 + 1] = 1 - r / (rows - 1)
    }
  }
  const anchorRest = new Float32Array(cols * 3)
  for (let c = 0; c < cols; c++) {
    anchorRest[c * 3] = rest[c * 3]
    anchorRest[c * 3 + 1] = rest[c * 3 + 1]
    anchorRest[c * 3 + 2] = rest[c * 3 + 2]
  }
  const maxLen = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const c = i % cols
    const dx = rest[i * 3] - rest[c * 3]
    const dy = rest[i * 3 + 1] - rest[c * 3 + 1]
    const dz = rest[i * 3 + 2] - rest[c * 3 + 2]
    maxLen[i] = Math.hypot(dx, dy, dz) * 1.07
  }
  const constraints: CloakConstraint[] = []
  const add = (a: number, b: number, stiff: number): void => {
    const dx = rest[a * 3] - rest[b * 3]
    const dy = rest[a * 3 + 1] - rest[b * 3 + 1]
    const dz = rest[a * 3 + 2] - rest[b * 3 + 2]
    constraints.push({ a, b, rest: Math.hypot(dx, dy, dz), stiff })
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c
      if (r + 1 < rows) add(i, i + cols, 1)
      if (c + 1 < cols) add(i, i + 1, 0.38)
      if (r + 1 < rows && c + 1 < cols) add(i, i + cols + 1, 0.2)
      if (r + 1 < rows && c > 0) add(i, i + cols - 1, 0.2)
      if (r + 2 < rows) add(i, i + 2 * cols, 0.22)
    }
  }
  const indices: number[] = []
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c
      const b = a + 1
      const d = a + cols
      const e = d + 1
      // Winding chosen so that computeCloakNormals() yields -Z at rest (outward from the back).
      indices.push(a, b, d, b, e, d)
    }
  }
  return { cols, rows, n, rest, uv, indices, anchorRest, maxLen, constraints }
}

/** Rest world positions for the top-row anchors (root at (x,y,z), heading = yaw). */
export function restAnchorWorld(layout: CloakLayout, x: number, y: number, z: number, heading: number, scale = 1): Float32Array {
  const ca = Math.cos(heading)
  const sa = Math.sin(heading)
  const out = new Float32Array(layout.cols * 3)
  for (let c = 0; c < layout.cols; c++) {
    const lx = layout.anchorRest[c * 3] * scale
    const ly = layout.anchorRest[c * 3 + 1] * scale
    const lz = layout.anchorRest[c * 3 + 2] * scale
    out[c * 3] = x + lx * ca + lz * sa
    out[c * 3 + 1] = y + ly
    out[c * 3 + 2] = z - lx * sa + lz * ca
  }
  return out
}

export interface CloakFrameInput {
  /** Frame delta in seconds (the sim caps it at maxStepSeconds). */
  dt: number
  /** World root origin (feet). */
  rootX: number
  rootY: number
  rootZ: number
  /** World body yaw in radians (0 => +Z, positive => left), same convention as AvatarVisual. */
  heading: number
  /** Per-column anchor world positions (cols*3), normally Bip01 Spine2 * anchorLocal. */
  anchorWorld: Float32Array
  /** Skip the ground clamp while airborne (jump / fall). */
  airborne: boolean
  /** Avatar ground speed (m/s) — drives the run trail force. */
  speed?: number
  /** Scale applied to the 1.75 m cloak layout (pose.scale * height normalisation). */
  scale: number
}

export interface Vec3Plain {
  x: number
  y: number
  z: number
}

export interface AvatarCloakSnapshot {
  enabled: boolean
  visible: boolean
  points: number
  triangles: number
  anchorBone: string | null
  /** True once the cloth has been hung from its anchors (first update). */
  initialized: boolean
  timeSec: number
  /** Number of teleport / scale-change re-hangs after the initial one. */
  teleportResets: number
  /** Number of crouch-recovery re-hangs (after teleport land-beat / kneel anchor dips). */
  crouchResets: number
  /** Number of update() calls that advanced the solver. */
  updates: number
  lastDt: number
  lastAirborne: boolean
  scale: number
  /** World-space AABB of the cloth particles. */
  bounds: { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number }
  bottomCenter: Vec3Plain
  topCenter: Vec3Plain
  anchorCenter: Vec3Plain
  /** Lowest cloth point above the feet (m). */
  hemAboveFeetM: number
  /** Mid-bottom Y relative to feet (m) — old QA's bottomCenterY. */
  bottomCenterAboveFeetM: number
  /** Horizontal distance from the bottom-centre particle to the spine anchor centre (m). */
  bottomLagM: number
  /** Projection of (bottom - anchor) on "behind" (-forward) (m; >0 = behind the back). */
  bottomBehindM: number
  /** Projection of (bottom - anchor) on the body's local +X (m; signed sideways swing). */
  bottomLateralM: number
  /** Maximum particle distance / tether limit (should be <= 1). */
  maxTetherRatio: number
  /** Post-solve particles still inside the torso capsule / in front plane by more than 4 cm. */
  torsoViolations: number
  /** Max post-solve torso/plane penetration over all particles (m; diagnostics only). */
  maxTorsoPenetrationM: number
  /** Largest particle distance to its column anchor (m). */
  maxAnchorDistanceM: number
}

interface StatsCache extends AvatarCloakSnapshot {}

const finite = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)

/**
 * Deterministic 9x12 verlet cloak.
 *
 * Usage per tick:
 *   sim.update({ dt, rootX, rootY, rootZ, heading, anchorWorld, airborne, scale })
 *   sim.positions  -> world positions (n*3) to upload to the mesh
 *   sim.normals    -> world normals   (n*3)
 *   sim.stats()    -> AvatarCloakSnapshot (bounds, lag, tether, torso diagnostics, ...)
 */
export class CloakSimulation {
  readonly options: CloakResolvedOptions
  readonly layout: CloakLayout
  readonly cols: number
  readonly rows: number
  readonly n: number
  readonly positions: Float32Array
  readonly normals: Float32Array

  private wx: Float32Array
  private wy: Float32Array
  private wz: Float32Array
  private px: Float32Array
  private py: Float32Array
  private pz: Float32Array
  private anchor: Float32Array
  /** W13: at run speed the spine anchor sway is low-passed so the cloak is not driven into a flutter. */
  private anchorSmooth: Float32Array

  initialized = false
  time = 0
  teleportResets = 0
  updates = 0
  lastDt = 0
  lastAirborne = false

  private lastRootX = Infinity
  private lastRootY = Infinity
  private lastRootZ = Infinity
  private lastScale = 1
  /** Anchor-centre height relative to the root at the hung rest pose (m). */
  private hangRelY = NaN
  private crouched = false
  private stableRel = 0
  private prevRelY = NaN
  crouchResets = 0
  private lastHeading = 0
  private lastScaleForStats = 1
  private lastRootForStats = { x: 0, y: 0, z: 0 }

  constructor(options: CloakOptions = {}) {
    this.options = resolveCloakOptions(options)
    this.layout = buildCloakLayout(this.options)
    this.cols = this.layout.cols
    this.rows = this.layout.rows
    this.n = this.layout.n
    this.wx = new Float32Array(this.n)
    this.wy = new Float32Array(this.n)
    this.wz = new Float32Array(this.n)
    this.px = new Float32Array(this.n)
    this.py = new Float32Array(this.n)
    this.pz = new Float32Array(this.n)
    this.anchor = new Float32Array(this.cols * 3)
    this.anchorSmooth = new Float32Array(this.cols * 3)
    this.positions = new Float32Array(this.n * 3)
    this.normals = new Float32Array(this.n * 3)
    // Start with an out-of-plane normal so an uninitialised mesh never reads NaNs.
    for (let i = 0; i < this.n; i++) this.normals[i * 3 + 2] = -1
  }

  /** Drop the simulation state; the next update() re-hangs the cloth. */
  reset(): void {
    this.initialized = false
    this.teleportResets = 0
    this.crouchResets = 0
    this.hangRelY = NaN
    this.crouched = false
    this.stableRel = 0
    this.prevRelY = NaN
    this.updates = 0
    this.time = 0
    this.lastDt = 0
    this.lastAirborne = false
    this.lastRootX = Infinity
    this.lastRootY = Infinity
    this.lastRootZ = Infinity
  }

  private initialize(frame: CloakFrameInput, scale: number): void {
    const ca = Math.cos(frame.heading)
    const sa = Math.sin(frame.heading)
    for (let i = 0; i < this.n; i++) {
      const lx = this.layout.rest[i * 3] * scale
      const ly = this.layout.rest[i * 3 + 1] * scale
      const lz = this.layout.rest[i * 3 + 2] * scale
      this.wx[i] = frame.rootX + lx * ca + lz * sa
      this.wy[i] = frame.rootY + ly
      this.wz[i] = frame.rootZ - lx * sa + lz * ca
      this.px[i] = this.wx[i]
      this.py[i] = this.wy[i]
      this.pz[i] = this.wz[i]
    }
    for (let c = 0; c < this.cols; c++) {
      this.wx[c] = frame.anchorWorld[c * 3]
      this.wy[c] = frame.anchorWorld[c * 3 + 1]
      this.wz[c] = frame.anchorWorld[c * 3 + 2]
      this.px[c] = this.wx[c]
      this.py[c] = this.wy[c]
      this.pz[c] = this.wz[c]
    }
    for (let k = 0; k < this.anchor.length; k++) this.anchorSmooth[k] = this.anchor[k]
    this.lastRootX = frame.rootX
    this.lastRootY = frame.rootY
    this.lastRootZ = frame.rootZ
    this.lastScale = scale
    this.initialized = true
    this.hangRelY = this.layout.anchorRest[4 * 3 + 1] * scale
    this.crouched = false
    this.stableRel = 0
    this.prevRelY = frame.anchorWorld[4 * 3 + 1] - frame.rootY
  }

  /**
   * Advance one frame. Returns true when the geometry was refreshed (always
   * after the first call / any call with dt>0). Safe for dt=0: it only checks
   * for teleport/scale changes and re-hangs the cloth immediately.
   */
  update(frame: CloakFrameInput): boolean {
    const scale = finite(frame.scale, 1) > 0 ? frame.scale : 1
    const total = clamp(finite(frame.dt, 0), 0, this.options.maxStepSeconds)
    const rootX = finite(frame.rootX, 0)
    const rootY = finite(frame.rootY, 0)
    const rootZ = finite(frame.rootZ, 0)
    const heading = finite(frame.heading, 0)
    const anchorWorld = frame.anchorWorld
    for (let k = 0; k < this.anchor.length; k++) this.anchor[k] = finite(anchorWorld[k], 0)
    // W13 跑动稳披风: smooth the animated spine-anchor sway (the source of the left-right whip);
    // at walk/run the anchors follow the low-passed spine, while idle/turn keep exact anchors.
    const anchorSpeed = Math.max(0, Math.min(9, finite(frame.speed, 0)))
    if (anchorSpeed > 0.5 && total > 0) {
      const a = 1 - Math.exp(-total / 0.16)
      for (let k = 0; k < this.anchor.length; k++) {
        this.anchorSmooth[k] += (this.anchor[k] - this.anchorSmooth[k]) * a
        this.anchor[k] = this.anchorSmooth[k]
      }
    } else {
      for (let k = 0; k < this.anchor.length; k++) this.anchorSmooth[k] = this.anchor[k]
    }

    // Teleport = big HORIZONTAL jump (or a huge vertical drop). A jump changes root y by up to
    // ~1.4 m and must NOT be treated as a teleport (that would re-hang the cloth mid-air).
    const movedXZ = Math.hypot(rootX - this.lastRootX, rootZ - this.lastRootZ)
    const movedY = Math.abs(rootY - this.lastRootY)
    const scaleChanged = Math.abs(scale - this.lastScale) > 1e-3
    const teleported = !this.initialized || movedXZ > this.options.teleportDistanceM || movedY > this.options.teleportVerticalDistanceM || scaleChanged
    if (teleported) {
      if (this.initialized) this.teleportResets += 1
      this.initialize(frame, scale)
    } else if (Number.isFinite(this.hangRelY)) {
      // Crouch-recovery rehang: a teleport's land beat / a kneel's anchor dip carves the spine
      // anchor down ~0.3-0.4 m and lifts it back. The world-space cloth gets scrunched then
      // lifted to hem~0.8 for ~1 s ("披风没有跟紧后背"). If the anchor dips > crouchRehangM
      // and later stabilises back near the hung rest height, re-hang cleanly at the new pose.
      const relY = this.anchor[4 * 3 + 1] - rootY
      const dev = relY - this.hangRelY
      if (!this.crouched) {
        if (Math.abs(dev) > this.options.crouchRehangM) {
          this.crouched = true
          this.stableRel = 0
        }
      } else {
        if (Number.isFinite(this.prevRelY) && Math.abs(relY - this.prevRelY) < 0.004) this.stableRel += 1
        else this.stableRel = 0
        if (this.stableRel >= 3 && Math.abs(dev) < this.options.crouchRecoverM) {
          this.initialize(frame, scale)
          this.crouchResets += 1
        }
      }
      this.prevRelY = relY
    }
    this.lastHeading = heading
    this.lastScaleForStats = scale
    this.lastRootForStats = { x: rootX, y: rootY, z: rootZ }
    this.lastAirborne = frame.airborne === true

    if (total > 0) {
      this.time += total
      const sub = Math.min(this.options.maxSubsteps, Math.max(1, Math.ceil(total / (1 / 60))))
      const h = total / sub
      for (let s = 0; s < sub; s++) this.substep(h, frame, scale)
      this.lastDt = total
      this.updates += 1
    } else {
      this.lastDt = 0
    }

    this.writePositions()
    this.writeNormals()
    return true
  }

  private substep(h: number, frame: CloakFrameInput, scale: number): void {
    const o = this.options
    const drag = Math.exp(-o.drag * h)
    const gdt2 = o.gravity * h * h
    const t = this.time
    const speed = Math.max(0, Math.min(9, finite(frame.speed, 0)))
    // W13 跑动稳批风: at speed, calm the high-frequency wind flutter & damp sideways velocity so the
    // cloak stops whipping left/right (the "跑动闪动"). Idle/walk keep the existing gentle sway.
    const windA = (o.wind * (0.62 + 0.38 * Math.sin(t * 0.83 + 1.1))) / (1 + speed * 0.45)
    const lateralDamp = Math.exp(-speed * 2.4 * h)
    const trailA = Math.min(6, 0.65 * speed)
    const fwdX = Math.sin(frame.heading)
    const fwdZ = Math.cos(frame.heading)
    const ca = Math.cos(frame.heading)
    const sa = Math.sin(frame.heading)

    // integrate (world space verlet)
    for (let i = this.cols; i < this.n; i++) {
      const row = Math.floor(i / this.cols)
      const col = i % this.cols
      const vf = row / (this.rows - 1)
      let vx = (this.wx[i] - this.px[i]) * drag
      const vy = (this.wy[i] - this.py[i]) * drag
      let vz = (this.wz[i] - this.pz[i]) * drag
      if (speed > 0.25) {
        // damp only the body-lateral component of velocity (keeps forward trail motion)
        const vlx = vx * ca - vz * sa
        const vlz = vx * sa + vz * ca
        const dl = vlx * lateralDamp
        vx = dl * ca + vlz * sa
        vz = -dl * sa + vlz * ca
      }
      this.px[i] = this.wx[i]
      this.py[i] = this.wy[i]
      this.pz[i] = this.wz[i]
      const flutterBase = 0.6 * Math.sin(t * 2.6 + row * 0.62 + col * 0.52) + 0.4 * Math.sin(t * 6.3 + row * 1.25 - col * 0.8)
      const flutter = flutterBase * (0.55 + 0.45 / (1 + speed * 0.5))
      const windX = windA * flutter * (0.25 + 0.75 * vf)
      const windZ = windA * 0.45 * Math.sin(t * 1.9 + row * 0.45 + col * 0.35) * vf
      const trailK = 0.3 + 0.7 * vf
      this.wx[i] += vx + windX * h * h - fwdX * trailA * trailK * h * h
      this.wy[i] += vy - gdt2
      this.wz[i] += vz + windZ * h * h - fwdZ * trailA * trailK * h * h
    }
    for (let c = 0; c < this.cols; c++) {
      this.wx[c] = this.anchor[c * 3]
      this.wy[c] = this.anchor[c * 3 + 1]
      this.wz[c] = this.anchor[c * 3 + 2]
      this.px[c] = this.wx[c]
      this.py[c] = this.wy[c]
      this.pz[c] = this.wz[c]
    }

    // distance constraints
    const cons = this.layout.constraints
    for (let it = 0; it < o.iterations; it++) {
      for (let k = 0; k < cons.length; k++) {
        const cn = cons[k]
        const a = cn.a
        const b = cn.b
        let dx = this.wx[b] - this.wx[a]
        let dy = this.wy[b] - this.wy[a]
        let dz = this.wz[b] - this.wz[a]
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz)
        if (dist < 1e-6) continue
        const diff = ((dist - cn.rest * scale) / dist) * cn.stiff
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
        this.wx[c] = this.anchor[c * 3]
        this.wy[c] = this.anchor[c * 3 + 1]
        this.wz[c] = this.anchor[c * 3 + 2]
      }
    }

    this.applyBodyCollision(frame, scale)

    // tether every particle to its column anchor so the hem cannot drift away
    for (let i = this.cols; i < this.n; i++) {
      const c = i % this.cols
      const ax = this.anchor[c * 3]
      const ay = this.anchor[c * 3 + 1]
      const az = this.anchor[c * 3 + 2]
      const dx = this.wx[i] - ax
      const dy = this.wy[i] - ay
      const dz = this.wz[i] - az
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz)
      const maxD = this.layout.maxLen[i] * scale
      if (d > maxD && d > 1e-6) {
        const f = maxD / d
        this.wx[i] = ax + dx * f
        this.wy[i] = ay + dy * f
        this.wz[i] = az + dz * f
      }
    }

    // Collision pass after the tether: tether pulls (esp. under the run trail force) must not
    // drag particles back through the torso capsule / in front of the body plane.
    this.applyBodyCollision(frame, scale)

    if (speed > 0.5) {
      // W13: spring the lateral offset of every column back toward its anchor column. The run
      // clip's spine sway would otherwise pump a slow left-right pendulum (±0.16 m, 闪动).
      const ca2 = Math.cos(frame.heading), sa2 = Math.sin(frame.heading)
      const keep = 1 - Math.min(0.5, speed * 0.09)
      for (let i = this.cols; i < this.n; i++) {
        const c = i % this.cols
        const pdx = this.wx[i] - frame.rootX, pdz = this.wz[i] - frame.rootZ
        const adx = this.anchor[c * 3] - frame.rootX, adz = this.anchor[c * 3 + 2] - frame.rootZ
        const lp = ca2 * pdx - sa2 * pdz
        const la = ca2 * adx - sa2 * adz
        const dl = (la + (lp - la) * keep) - lp
        this.wx[i] += dl * ca2
        this.wz[i] += -dl * sa2
      }
      // the centering spring may pull a hip particle inside the torso capsule — push it back out.
      this.applyBodyCollision(frame, scale)
    }
  }

  /** Capsule + "stay behind the torso" plane + ground clamp, in the body heading frame. */
  private applyBodyCollision(frame: CloakFrameInput, scale: number): void {
    const o = this.options
    const rx = frame.rootX
    const ry = frame.rootY
    const rz = frame.rootZ
    const ca = Math.cos(frame.heading)
    const sa = Math.sin(frame.heading)
    const br = o.bodyRadius * scale
    const skipGround = frame.airborne === true
    for (let i = this.cols; i < this.n; i++) {
      const relY = this.wy[i] - ry
      const dx = this.wx[i] - rx
      const dz = this.wz[i] - rz
      let lx = ca * dx - sa * dz
      let lz = sa * dx + ca * dz
      if (relY > 0.18 * scale && relY < 1.58 * scale) {
        const r = br * (relY > 1.15 * scale ? 1.06 : relY > 0.72 * scale ? 0.96 : 0.81)
        // Stay behind the torso plane first, then push out of the capsule. Doing the plane
        // constraint last would leave a plane-clamped particle inside the capsule radius.
        if (Math.abs(lx) < 0.33 * scale && lz > -0.045 * scale) lz = -0.045 * scale
        const d = Math.hypot(lx, lz)
        if (d < r) {
          if (d > 1e-4) {
            lx *= r / d
            lz *= r / d
          } else {
            lz = -r
          }
        }      }
      this.wx[i] = rx + ca * lx + sa * lz
      this.wz[i] = rz - sa * lx + ca * lz
      const yCap = ry + (o.topY + 0.08) * scale
      if (this.wy[i] > yCap) this.wy[i] = yCap
      if (!skipGround && this.wy[i] < ry + 0.03 * scale) {
        this.wy[i] = ry + 0.03 * scale
        this.px[i] = this.wx[i]
        this.pz[i] = this.wz[i]
      }
    }

  }

  private writePositions(): void {
    for (let i = 0; i < this.n; i++) {
      this.positions[i * 3] = this.wx[i]
      this.positions[i * 3 + 1] = this.wy[i]
      this.positions[i * 3 + 2] = this.wz[i]
    }
  }

  /** Smooth vertex normals from world positions (cross(du,dv) => -Z at rest = outward back). */
  private writeNormals(): void {
    const { positions, normals, cols, rows } = this
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c
        const l = c > 0 ? i - 1 : i
        const rr = c < cols - 1 ? i + 1 : i
        const up = r > 0 ? i - cols : i
        const dn = r < rows - 1 ? i + cols : i
        const dux = positions[rr * 3] - positions[l * 3]
        const duy = positions[rr * 3 + 1] - positions[l * 3 + 1]
        const duz = positions[rr * 3 + 2] - positions[l * 3 + 2]
        const dvx = positions[dn * 3] - positions[up * 3]
        const dvy = positions[dn * 3 + 1] - positions[up * 3 + 1]
        const dvz = positions[dn * 3 + 2] - positions[up * 3 + 2]
        let nx = duy * dvz - duz * dvy
        let ny = duz * dvx - dux * dvz
        let nz = dux * dvy - duy * dvx
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz)
        if (len > 1e-9) {
          nx /= len
          ny /= len
          nz /= len
        } else {
          nx = 0
          ny = 0
          nz = -1
        }
        normals[i * 3] = nx
        normals[i * 3 + 1] = ny
        normals[i * 3 + 2] = nz
      }
    }
  }

  /** Rich snapshot for HUD / app debug / e2e (also exposed as AvatarVisualSnapshot.cloak). */
  stats(visible = true): AvatarCloakSnapshot {
    const { cols, rows, n } = this
    let minX = Infinity
    let minY = Infinity
    let minZ = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    let maxZ = -Infinity
    for (let i = 0; i < n; i++) {
      const x = this.wx[i]
      const y = this.wy[i]
      const z = this.wz[i]
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (z < minZ) minZ = z
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
      if (z > maxZ) maxZ = z
    }
    if (!Number.isFinite(minX)) { minX = maxX = minY = maxY = minZ = maxZ = 0 }
    const bc = (rows - 1) * cols + Math.floor(cols / 2)
    const tc = Math.floor(cols / 2)
    const root = this.lastRootForStats
    const scale = this.lastScaleForStats > 0 ? this.lastScaleForStats : 1
    const ca = Math.cos(this.lastHeading)
    const sa = Math.sin(this.lastHeading)
    let acx = 0
    let acy = 0
    let acz = 0
    for (let c = 0; c < cols; c++) {
      acx += this.anchor[c * 3]
      acy += this.anchor[c * 3 + 1]
      acz += this.anchor[c * 3 + 2]
    }
    acx /= cols
    acy /= cols
    acz /= cols
    const bdx = this.wx[bc] - acx
    const bdy = this.wy[bc] - acy
    const bdz = this.wz[bc] - acz
    const bottomLagM = Math.hypot(bdx, bdz)
    const bottomBehindM = -(bdx * sa + bdz * ca)
    const bottomLateralM = bdx * ca - bdz * sa

    let maxTetherRatio = 0
    let maxAnchorDistanceM = 0
    let torsoViolations = 0
    let maxTorsoPenetrationM = 0
    const br = this.options.bodyRadius * scale
    for (let i = cols; i < n; i++) {
      const c = i % cols
      const ax = this.anchor[c * 3]
      const ay = this.anchor[c * 3 + 1]
      const az = this.anchor[c * 3 + 2]
      const d = Math.hypot(this.wx[i] - ax, this.wy[i] - ay, this.wz[i] - az)
      if (d > maxAnchorDistanceM) maxAnchorDistanceM = d
      const lim = this.layout.maxLen[i] * scale
      if (lim > 0) maxTetherRatio = Math.max(maxTetherRatio, d / lim)
      // Post-solve torso diagnostic (not used for the solve itself).
      const relY = this.wy[i] - root.y
      if (relY > 0.18 * scale && relY < 1.58 * scale) {
        const dx = this.wx[i] - root.x
        const dz = this.wz[i] - root.z
        const lx = ca * dx - sa * dz
        const lz = sa * dx + ca * dz
        const r = br * (relY > 1.15 * scale ? 1.06 : relY > 0.72 * scale ? 0.96 : 0.81)
        let pen = 0
        const dd = Math.hypot(lx, lz)
        if (dd < r) pen = r - dd
        if (Math.abs(lx) < 0.33 * scale && lz > -0.045 * scale) pen = Math.max(pen, lz + 0.045 * scale)
        if (pen > maxTorsoPenetrationM) maxTorsoPenetrationM = pen
        if (pen > 0.04 * scale) torsoViolations += 1
      }
    }

    return {
      enabled: true,
      visible,
      points: n,
      triangles: this.layout.indices.length / 3,
      anchorBone: this.options.anchorBone,
      initialized: this.initialized,
      timeSec: Math.round(this.time * 1000) / 1000,
      teleportResets: this.teleportResets,
      crouchResets: this.crouchResets,
      updates: this.updates,
      lastDt: this.lastDt,
      lastAirborne: this.lastAirborne,
      scale,
      bounds: { minX, minY, minZ, maxX, maxY, maxZ },
      bottomCenter: { x: this.wx[bc], y: this.wy[bc], z: this.wz[bc] },
      topCenter: { x: this.wx[tc], y: this.wy[tc], z: this.wz[tc] },
      anchorCenter: { x: acx, y: acy, z: acz },
      hemAboveFeetM: minY - root.y,
      bottomCenterAboveFeetM: this.wy[bc] - root.y,
      bottomLagM,
      bottomBehindM,
      bottomLateralM,
      maxTetherRatio,
      torsoViolations,
      maxTorsoPenetrationM,
      maxAnchorDistanceM,
    }
  }
}

// ---------------------------------------------------------------------------
// Cloth texture (same painting as old xingzheStyle.makeCloakTexture, deterministic)
// ---------------------------------------------------------------------------

/** Paint the pine-green 泰 / 行者 · 云阶 cloak texture onto a 2D canvas context. */
export function paintCloakTexture(ctx: CanvasRenderingContext2D, W = CLOAK_TEXTURE_WIDTH, H = CLOAK_TEXTURE_HEIGHT): void {
  let seed = 0x9e3779b9
  const rnd = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const grad = ctx.createLinearGradient(0, 0, 0, H)
  grad.addColorStop(0, '#2f6754')
  grad.addColorStop(0.55, '#275442')
  grad.addColorStop(1, '#193f32')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, H)

  // woven twill
  ctx.lineWidth = 1
  for (let i = -H; i < W + H; i += 5) {
    ctx.strokeStyle = 'rgba(230, 245, 220, 0.05)'
    ctx.beginPath()
    ctx.moveTo(i, 0)
    ctx.lineTo(i + H * 0.55, H)
    ctx.stroke()
  }
  for (let i = 0; i < 1600; i++) {
    const x = rnd() * W
    const y = rnd() * H
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)'
    ctx.fillRect(x, y, 1 + rnd() * 3, 1 + rnd() * 2)
  }

  // gold border + hem
  ctx.strokeStyle = '#e2bd72'
  ctx.lineWidth = 5
  ctx.strokeRect(14, 14, W - 28, H - 28)
  ctx.lineWidth = 1.5
  ctx.strokeStyle = 'rgba(226, 189, 114, 0.75)'
  ctx.strokeRect(24, 24, W - 48, H - 48)
  ctx.fillStyle = '#e2bd72'
  ctx.fillRect(36, H - 58, W - 72, 5)
  ctx.fillStyle = 'rgba(201, 164, 95, 0.5)'
  ctx.fillRect(36, H - 46, W - 72, 1.5)

  // corner cloud curls
  ctx.strokeStyle = 'rgba(226, 189, 114, 0.85)'
  ctx.lineWidth = 3
  const corners: Array<[number, number, number, number]> = [
    [46, 52, 1, 1],
    [W - 46, 52, -1, 1],
    [46, H - 92, 1, -1],
    [W - 46, H - 92, -1, -1],
  ]
  for (const [cx, cy, sx, sy] of corners) {
    ctx.beginPath()
    ctx.arc(cx + 14 * sx, cy + 8 * sy, 13, Math.PI * 0.2, Math.PI * 1.45)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(cx + 30 * sx, cy + 18 * sy, 9, Math.PI * 0.2, Math.PI * 1.45)
    ctx.stroke()
  }

  // emblem: double gold ring around 泰
  const cx = W / 2
  const cy = 286
  ctx.beginPath()
  ctx.arc(cx, cy, 104, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(6, 16, 13, 0.55)'
  ctx.fill()
  ctx.strokeStyle = '#edc87c'
  ctx.lineWidth = 6
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(cx, cy, 88, 0, Math.PI * 2)
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(237, 200, 124, 0.8)'
  ctx.stroke()
  ctx.fillStyle = '#f3d28a'
  ctx.font = '700 122px "KaiTi", "STKaiti", "Noto Serif SC", "SimSun", serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('泰', cx, cy + 3)
  ctx.font = '500 28px "KaiTi", "STKaiti", "SimSun", serif'
  ctx.fillStyle = 'rgba(243, 210, 138, 0.9)'
  ctx.fillText('行  者', cx, 436)
  ctx.fillStyle = 'rgba(243, 210, 138, 0.68)'
  ctx.font = '500 20px "KaiTi", "STKaiti", "SimSun", serif'
  ctx.fillText('· 云 阶 ·', cx, 480)
}
