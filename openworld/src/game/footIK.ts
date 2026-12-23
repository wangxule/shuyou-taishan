/**
 * W38 (task-155) — Foot IK pure helpers (no Babylon imports).
 *
 * 1. StairSurface: rebuilds the W23 6,249-step tread surface from the frozen
 *    full-profile (same grouping + cross-section lift the W23 stair builder uses)
 *    so the IK can plant feet on the visible tread top instead of the smooth
 *    collision ramp (the capsule rides the ramp, which is up to one riser below
 *    the tread top).
 * 2. planFootContact(): stance latch + world-space anchor lock + toe height
 *    target (stance lock, swing penetration clamp).
 * 3. solveTwoBoneIK(): analytic two-bone leg solve used per foot / per frame.
 * 4. stateWeight / option defaults shared by the Babylon adapter and unit tests.
 *
 * Everything here is engine-free: tests/unit/footIK.test.mjs drives it directly.
 */
import { nearestCorridorRow, type CorridorProfile } from './data.ts'

export const FOOT_IK_VERSION = 1
/** W23 stair treads span lateral -2.3..2.3 m (see scripts/build-w23-man18-arc.mjs LATS). */
export const STAIR_HALF_WIDTH_M = 2.3
/** W23 builder lifts the centre of each tread by 0.035 * (1 - (|lat|/2.3)^2). */
export const STAIR_CENTER_LIFT_M = 0.035

export interface Vec3Like {
  x: number
  y: number
  z: number
}

/** Tread cross-section lift (m) at a lateral offset — mirrors W23 dyV3() for |lat| <= 2.3. */
export function stairCrossSectionDy(lateral: number): number {
  const a = Math.abs(lateral)
  if (!(a < STAIR_HALF_WIDTH_M)) return 0
  const k = a / STAIR_HALF_WIDTH_M
  return STAIR_CENTER_LIFT_M * (1 - k * k)
}

export interface StairStep {
  /** Riser arc-length s (m). */
  s: number
  /** End of the tread (next riser / last row of this step), arc-length m. */
  sEnd: number
  /** Tread top height at lateral 0 (full-profile row y at the riser). */
  y: number
  zone: number
  step: number
}

export interface StairSectionSpan {
  id: string
  from: number
  to: number
  steps: number
}

export interface StairSample {
  /** Visual tread-top height at this (x,z) incl. W23 cross-section lift. */
  y: number
  s: number
  lateral: number
  zone: string
  step: number
  stepY: number
  lift: number
}

export interface StairSurface {
  readonly steps: readonly StairStep[]
  readonly spans: readonly StairSectionSpan[]
  sectionAt(s: number): StairSectionSpan | null
  stepAt(s: number): StairStep | null
  /** Tread-top sample at world (x,z), or null when not over a stair tread. */
  sample(x: number, z: number, hintS?: number | null): StairSample | null
  /** Nearest corridor row (s / lateral) for a hint window — per-foot s tracking. */
  nearest(x: number, z: number, hintS?: number | null): { s: number; lateral: number }
  dispose(): void
}

/**
 * Build the stair tread index from the frozen full-profile arrays.
 * Grouping mirrors scripts/build-w23-man18-arc.mjs: consecutive rows sharing
 * (zoneIdx, stepIdx) form one step; the first row (riser) carries the tread y.
 */
export function buildStairSurface(profile: CorridorProfile): StairSurface {
  const a = profile.arrays
  const steps: StairStep[] = []
  let i = 0
  while (i < a.s.length) {
    if (a.stepIdx[i] < 0) { i += 1; continue }
    const zone = a.zoneIdx[i]
    const step = a.stepIdx[i]
    let j = i + 1
    while (j < a.s.length && a.stepIdx[j] === step && a.zoneIdx[j] === zone) j += 1
    steps.push({ s: a.s[i], sEnd: a.s[j - 1], y: a.y[i], zone, step })
    i = j
  }
  steps.sort((p, q) => p.s - q.s)
  const spans: StairSectionSpan[] = profile.stairSections
    .map((sec) => ({ id: sec.id, from: sec.fromM, to: sec.toM, steps: sec.steps }))
    .sort((p, q) => p.from - q.from)
  // quick rejection: index lookup only valid inside a declared stair section
  function sectionAt(s: number): StairSectionSpan | null {
    let lo = 0
    let hi = spans.length - 1
    if (hi < 0) return null
    if (s < spans[0].from - 1e-6 || s > spans[hi].to + 1e-6) return null
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (spans[mid].from <= s) lo = mid
      else hi = mid - 1
    }
    const sec = spans[lo]
    return s >= sec.from - 1e-6 && s <= sec.to + 1e-6 ? sec : null
  }
  function stepIndexAt(s: number): number {
    let lo = 0
    let hi = steps.length - 1
    let ans = -1
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (steps[mid].s <= s + 1e-9) { ans = mid; lo = mid + 1 }
      else hi = mid - 1
    }
    return ans
  }
  return {
    steps,
    spans,
    sectionAt,
    stepAt(s: number) {
      const k = stepIndexAt(s)
      return k >= 0 ? steps[k] : null
    },
    nearest(x: number, z: number, hintS?: number | null) {
      const near = nearestCorridorRow(profile, x, z, hintS ?? undefined)
      return { s: near.s, lateral: near.lateral }
    },
    sample(x: number, z: number, hintS?: number | null): StairSample | null {
      const near = nearestCorridorRow(profile, x, z, hintS ?? undefined)
      if (Math.abs(near.lateral) > STAIR_HALF_WIDTH_M) return null
      const sec = sectionAt(near.s)
      if (!sec) return null
      const k = stepIndexAt(near.s)
      if (k < 0) return null
      const step = steps[k]
      // guard against a step from a previous stair window bleeding past a gap
      if (step.s < sec.from - 1e-6 || step.s > sec.to + 1e-6) return null
      const lift = stairCrossSectionDy(near.lateral)
      return { y: step.y + lift, s: near.s, lateral: near.lateral, zone: sec.id, step: step.step, stepY: step.y, lift }
    },
    dispose() { /* nothing owned */ },
  }
}

// ---------------------------------------------------------------------------
// Foot IK tuning
// ---------------------------------------------------------------------------

export interface FootIKOptions {
  enabled?: boolean
  /** Toe height (m) below which a swing foot latches into stance. */
  stanceEnter?: number
  /** Toe height (m) above which a planted foot releases into swing. */
  stanceExit?: number
  /** Exponential weight rate (1/s) used to blend IK targets in/out. */
  weightRate?: number
  /** Extra toe clearance above the sampled surface (m). */
  soleClearance?: number
  /** Max foot pitch alignment to the ground normal (degrees). 0 = keep animation pitch. */
  alignMaxDeg?: number
  /** Max pelvis drop allowed to keep a planted foot reachable (m). */
  maxPelvisDrop?: number
  /** Target is clamped to (L1+L2) * reachMargin. */
  reachMargin?: number
  /** Maximum lift one foot may apply (guard against bad ray hits) (m). */
  maxLift?: number
}

export const DEFAULT_FOOT_IK_OPTIONS: Required<Omit<FootIKOptions, 'enabled'>> & { enabled: boolean } = Object.freeze({
  enabled: true,
  stanceEnter: 0.02,
  stanceExit: 0.045,
  weightRate: 22,
  soleClearance: 0.004,
  alignMaxDeg: 38,
  maxPelvisDrop: 0.09,
  reachMargin: 0.995,
  maxLift: 0.45,
})

export function resolveFootIKOptions(options: FootIKOptions = {}): typeof DEFAULT_FOOT_IK_OPTIONS {
  const d = DEFAULT_FOOT_IK_OPTIONS
  const num = (v: unknown, f: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : f)
  return {
    enabled: options.enabled !== false,
    stanceEnter: Math.max(0, num(options.stanceEnter, d.stanceEnter)),
    stanceExit: Math.max(0, num(options.stanceExit, d.stanceExit)),
    weightRate: Math.max(0, num(options.weightRate, d.weightRate)),
    soleClearance: num(options.soleClearance, d.soleClearance),
    alignMaxDeg: Math.max(0, num(options.alignMaxDeg, d.alignMaxDeg)),
    maxPelvisDrop: Math.max(0, num(options.maxPelvisDrop, d.maxPelvisDrop)),
    reachMargin: Math.min(1, Math.max(0.5, num(options.reachMargin, d.reachMargin))),
    maxLift: Math.max(0, num(options.maxLift, d.maxLift)),
  }
}

/**
 * How much of the stance lock a locomotion state gets. Walk/idle/stairs full;
 * jog/run slightly relaxed (fast stride, anchor is corrected every frame);
 * airborne = 0 (no ground contact); land keeps a soft lock so the landing
 * crouch does not clip into a step.
 */
export function footIKStateWeight(state: string | null | undefined): number {
  switch (state) {
    case 'jump':
    case 'fall':
    case 'airborne':
      return 0
    case 'land':
      return 0.55
    case 'turn':
      return 0.7
    case 'run':
    case 'sprint':
      return 0.8
    case 'jog':
      return 0.9
    case 'interact':
      return 1
    default:
      return 1
  }
}

// ---------------------------------------------------------------------------
// Contact planner: stance latch + anchor lock
// ---------------------------------------------------------------------------

export interface FootContactState {
  stance: boolean
  /** World-space locked toe target (includes sole clearance); null when swinging. */
  anchor: Vec3Like | null
  /** Smoothed applied weight in [0,1]. */
  weight: number
  /** Telemetry. */
  stanceEntries: number
  penFrames: number
}

export function createFootContactState(): FootContactState {
  return { stance: false, anchor: null, weight: 0, stanceEntries: 0, penFrames: 0 }
}

export function resetFootContactState(state: FootContactState): void {
  state.stance = false
  state.anchor = null
  state.weight = 0
}

export interface FootContactInput {
  toe: Vec3Like
  /** Sampled walkable surface height at toe.xz (tread top on stairs, ray otherwise), or null. */
  groundY: number | null
  /**
   * Player feet/root height (snapshot.y). Stance is latched on the ANIMATED foot
   * height above the root (toe.y - rootY), because the capsule hovers above the
   * surface by a variable gap (flat ~0.035 m) and on stairs the collision ramp sits
   * up to one riser below the visible tread top — an absolute toeHeight threshold
   * mis-latches stance on stairs (W38 finding: 91 mm swing height latched as stance).
   */
  rootY: number
  dt: number
  stateWeight: number
  grounded: boolean
  /** False right after idle->walk: keep the old standing anchor from swallowing the first step. */
  allowStance?: boolean
  /** False on steep terrain (Gongbei 37.7 deg): no world xz anchor, only surface placement + alignment. */
  allowAnchor?: boolean
  options?: typeof DEFAULT_FOOT_IK_OPTIONS
}

export interface FootContactDecision {
  stance: boolean
  /** Smoothed weight actually applied this frame. */
  weight: number
  /** Toe target after blend (world). */
  targetToe: Vec3Like
  /** toe.y - groundY (negative = penetrating), null when no ground sample. */
  toeHeight: number | null
  /** Animated foot height above the player root (stance latch signal), toe.y - rootY. */
  relHeight: number | null
  /** True when the swing-penetration clamp raised the toe target. */
  clamping: boolean
  /** Anchor used for the stance lock (null when not planted). */
  anchor: Vec3Like | null
}

function lerp3(a: Vec3Like, b: Vec3Like, t: number): Vec3Like {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t }
}

/**
 * Advance one foot's contact state by one rendered frame.
 * Mutates `state` (stance latch / anchor / smoothed weight) and returns the
 * target the leg IK should place the toe at, already blended by `weight`.
 */
export function planFootContact(
  state: FootContactState,
  input: FootContactInput,
): FootContactDecision {
  const opt = input.options ?? DEFAULT_FOOT_IK_OPTIONS
  const dt = Math.max(0, Math.min(0.05, input.dt))
  const toeHeight = input.groundY === null ? null : input.toe.y - input.groundY
  const rel = input.toe.y - input.rootY
  const active = input.grounded && input.stateWeight > 0 && toeHeight !== null
  if (!active) {
    resetFootContactState(state)
    return { stance: false, weight: 0, targetToe: { x: input.toe.x, y: input.toe.y, z: input.toe.z }, toeHeight, relHeight: rel, clamping: false, anchor: null }
  }
  const h = toeHeight as number
  if (input.allowAnchor === false) {
    // Steep terrain: a world xz anchor over-stretches the leg within one stride (Gongbei 37.7 deg:
    // 60-75% of planted frames clamped). Place the toe on the surface vertically + align the sole
    // instead; the stride phase supplies the travel.
    state.stance = false
    state.anchor = null
    const tW = input.stateWeight
    if (dt > 0) state.weight += (tW - state.weight) * (opt.weightRate > 0 ? 1 - Math.exp(-opt.weightRate * dt) : 1)
    else state.weight = tW
    const targetToe = { x: input.toe.x, y: (input.groundY as number) + opt.soleClearance, z: input.toe.z }
    if (h < -0.005) state.penFrames += 1
    return { stance: false, weight: state.weight, targetToe, toeHeight: h, relHeight: rel, clamping: false, anchor: null }
  }
  // Stance latch follows the animated gait (height above root), NOT the surface gap.
  if (state.stance) {
    if (rel > opt.stanceExit) { state.stance = false; state.anchor = null }
  } else if (input.allowStance !== false && rel <= opt.stanceEnter) {
    state.stance = true
    state.stanceEntries += 1
    state.anchor = { x: input.toe.x, y: (input.groundY as number) + opt.soleClearance, z: input.toe.z }
  }
  // Snap weight down to zero while airborne (no target), otherwise ease toward stance lock.
  const targetW = state.stance ? input.stateWeight : 0
  if (dt > 0) {
    const k = opt.weightRate > 0 ? 1 - Math.exp(-opt.weightRate * dt) : 1
    state.weight += (targetW - state.weight) * k
  } else {
    state.weight = targetW
  }
  if (state.weight < 0.002) state.weight = 0
  if (state.stance) {
    if (state.anchor === null) {
      state.anchor = { x: input.toe.x, y: (input.groundY as number) + opt.soleClearance, z: input.toe.z }
    }
    // W38 stair edge: the anchored toe can sit right on a riser boundary; the nearest-row s then
    // flips to the next (higher) tread. Raise the anchor to that tread top so the toe does not stay
    // 12 cm inside the riser (only raise; a lower sample never drags the anchor down).
    if ((input.groundY as number) + opt.soleClearance > state.anchor.y + 0.03) {
      state.anchor.y = (input.groundY as number) + opt.soleClearance
    }
    // Blend: at weight 1 the toe is pinned to the anchor (stance lock); while the weight
    // eases out the target returns to the animated toe position.
    const targetToe = lerp3(input.toe, state.anchor, Math.min(1, state.weight))
    if (h < -0.005) state.penFrames += 1
    return { stance: true, weight: state.weight, targetToe, toeHeight: h, relHeight: rel, clamping: false, anchor: state.anchor }
  }
  // swing: no lock, only a penetration clamp (raise the toe onto the sampled surface)
  state.anchor = null
  const lift = Math.max(0, -h) * input.stateWeight
  const targetToe = { x: input.toe.x, y: input.toe.y + lift, z: input.toe.z }
  if (h < -0.005) state.penFrames += 1
  return { stance: false, weight: state.weight, targetToe, toeHeight: h, relHeight: rel, clamping: lift > 1e-5, anchor: null }
}
// ---------------------------------------------------------------------------
// Analytic two-bone leg IK
// ---------------------------------------------------------------------------

export interface TwoBoneSolution {
  knee: Vec3Like
  ankle: Vec3Like
  reachClamped: boolean
  reachRatio: number
}

function dist(a: Vec3Like, b: Vec3Like): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

/**
 * Analytic two-bone solve: keep the current knee bend plane (pole = current knee),
 * put the ankle at `target` when reachable, otherwise on the reachable ray.
 * `ankle` input only used for its current lengths; pass the post-thigh-rotation ankle.
 */
export function solveTwoBoneIK(
  hip: Vec3Like,
  knee: Vec3Like,
  ankle: Vec3Like,
  target: Vec3Like,
  reachMargin = 0.995,
): TwoBoneSolution | null {
  const l1 = dist(hip, knee)
  const l2 = dist(knee, ankle)
  if (!(l1 > 1e-5) || !(l2 > 1e-5)) return null
  const dx = target.x - hip.x
  const dy = target.y - hip.y
  const dz = target.z - hip.z
  const raw = Math.hypot(dx, dy, dz)
  if (!(raw > 1e-8)) return null
  const ux = dx / raw, uy = dy / raw, uz = dz / raw
  const dMax = (l1 + l2) * reachMargin
  const dMin = Math.max(Math.abs(l1 - l2) + 1e-4, 1e-4)
  let d = raw
  let reachClamped = false
  if (d > dMax) { d = dMax; reachClamped = true }
  else if (d < dMin) { d = dMin; reachClamped = true }
  // knee pole: component of current knee offset perpendicular to hip->target
  const kx = knee.x - hip.x, ky = knee.y - hip.y, kz = knee.z - hip.z
  const kd = kx * ux + ky * uy + kz * uz
  let px = kx - ux * kd, py = ky - uy * kd, pz = kz - uz * kd
  let pl = Math.hypot(px, py, pz)
  if (pl < 1e-5) {
    // degenerate (hip-knee-target collinear): pick any perpendicular
    const ax = Math.abs(uy) < 0.9 ? 0 : 1
    const ay = Math.abs(uy) < 0.9 ? 1 : 0
    px = ay * uz - 0 * uy
    py = 0 - ax * uz
    pz = ax * uy - ay * ux
    pl = Math.hypot(px, py, pz) || 1
  }
  px /= pl; py /= pl; pz /= pl
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
  const hgt = Math.sqrt(Math.max(0, l1 * l1 - along * along))
  const kneeOut = {
    x: hip.x + ux * along + px * hgt,
    y: hip.y + uy * along + py * hgt,
    z: hip.z + uz * along + pz * hgt,
  }
  const ankleOut = { x: hip.x + ux * d, y: hip.y + uy * d, z: hip.z + uz * d }
  return { knee: kneeOut, ankle: ankleOut, reachClamped, reachRatio: raw / (l1 + l2) }
}

/**
 * Distance the pelvis must drop so the target stays inside the leg's reach.
 * Returns 0 when reachable. Unit-tested.
 */
export function pelvisDropForReach(hip: Vec3Like, target: Vec3Like, l1: number, l2: number, reachMargin = 0.995): number {
  const d = dist(hip, target)
  // dropping the hip by x reduces the vertical gap: solve |dx,z|^2 + (dy - x)^2 = (l1+l2)^2
  const maxReach = (l1 + l2) * reachMargin
  if (d <= maxReach) return 0
  const horiz = Math.hypot(target.x - hip.x, target.z - hip.z)
  if (horiz >= maxReach) return Math.max(0, d - maxReach) // pathological: fall back to linear deficit
  const vertical = Math.sqrt(Math.max(0, maxReach * maxReach - horiz * horiz))
  return Math.max(0, hip.y - target.y - vertical)
}

// ---------------------------------------------------------------------------
// Snapshot types shared with AvatarVisual / the e2e harness
// ---------------------------------------------------------------------------

export type FootSide = 'left' | 'right'
export type FootGroundKind = 'stair' | 'ray' | 'none'

export interface FootIKFootSnapshot {
  side: FootSide
  stance: boolean
  weight: number
  /** Toe bone world position after the IK solve. */
  toe: [number, number, number]
  /** Toe bone world position before the IK solve (same frame, animated). */
  toeBefore: [number, number, number]
  ankle: [number, number, number]
  groundY: number | null
  groundKind: FootGroundKind
  groundS: number | null
  groundLateral: number | null
  groundNormalY: number | null
  toeHeight: number | null
  toeHeightBefore: number | null
  anchor: [number, number, number] | null
  targetToe: [number, number, number] | null
  reachRatio: number
  reachClamped: boolean
  pelvisDrop: number
  alignDeg: number
  appliedLift: number
  stanceEntries: number
  targetAnkle?: [number, number, number] | null
  dbgNWorldY?: number | null
  dbgAlignLen?: number
  dbg?: Record<string, unknown>
}

export interface FootIKSnapshot {
  version: number
  enabled: boolean
  frames: number
  state: string | null
  stateWeight: number
  stairSurface: boolean
  gestureActive: boolean
  pelvisDrop: number
  lastDt: number
  left: FootIKFootSnapshot
  right: FootIKFootSnapshot
  stanceFrames: number
  totalFrames: number
  /** W38: last adapter error (diagnostic; normal runs leave this null). */
  lastError: string | null
}

export interface FootIKSyncState {
  state: string | null
  terrain: string | null
  speed: number
  grounded: boolean
  airborne: boolean
  s: number | null
  x: number
  y: number
  z: number
  yaw: number
  gestureActive: boolean
  visible: boolean
  scale: number
  dt: number
}

/** Minimal rig contract consumed by AvatarVisual (implemented by avatarFootIK.ts). */
export interface AvatarFootIKRig {
  sync(state: FootIKSyncState): void
  setEnabled(enabled: boolean): void
  isEnabled(): boolean
  setStairSurface(surface: StairSurface | null): void
  snapshot(): FootIKSnapshot | null
  dispose(): void
}
