/**
 * W38 (task-155) — Babylon adapter for the pure foot IK planner (footIK.ts).
 *
 * Runs right after Babylon has evaluated the AnimationGroups
 * (scene.onAfterAnimationsObservable, before the camera/gesture observers):
 *   - probes the walkable surface under each toe (W23 stair tread surface when on stairs,
 *     Havok raycast otherwise: slopes, terraces, W32 Gongbei rock/ramp);
 *   - latches stance when the animated toe is within stance-enter distance of the surface
 *     and locks the toe to a world anchor (kills stance drift);
 *   - lifts/lowers the foot with an analytic two-bone leg solve; drops the pelvis only as far
 *     as needed to keep a planted foot reachable;
 *   - pitches the foot onto the ground normal (slope / Gongbei ramp) while planted;
 *   - clamps swing-foot penetration;
 *   - blends weight by locomotion state (idle/walk full, jog/run relaxed, airborne off).
 *
 * Toggle: ?footik=0 (app bootstrap) or window.__openworld.footIKSetEnabled(false).
 */
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import type { Scene } from '@babylonjs/core/scene.js'
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js'
import type { Observer } from '@babylonjs/core/Misc/observable.js'
import {
  createFootContactState,
  footIKStateWeight,
  pelvisDropForReach,
  planFootContact,
  resolveFootIKOptions,
  solveTwoBoneIK,
  type AvatarFootIKRig,
  type FootContactState,
  type FootIKFootSnapshot,
  type FootIKOptions,
  type FootIKSnapshot,
  type FootIKSyncState,
  type StairSurface,
} from './footIK.ts'

export interface BabylonFootIKParams {
  scene: Scene
  root: TransformNode
  options?: FootIKOptions | boolean
  stairSurface?: StairSurface | null
}

const BONE_NAMES = [
  'Bip01 Pelvis',
  'Bip01 L Thigh', 'Bip01 L Calf', 'Bip01 L Foot', 'Bip01 L Toe0',
  'Bip01 R Thigh', 'Bip01 R Calf', 'Bip01 R Foot', 'Bip01 R Toe0',
] as const

type FootKey = 'left' | 'right'

interface FootRig {
  thigh: TransformNode
  calf: TransformNode
  foot: TransformNode
  toe: TransformNode
  contact: FootContactState
  /** Sole normal in the foot bone's local frame, calibrated from the initial Idle pose. */
  soleLocal: Vector3 | null
  /** Per-foot corridor s hint: the anchored foot trails the player's lastS by up to ~0.5 m. */
  hintS: number | null
}

interface SideRead {
  hip: Vector3
  knee: Vector3
  ankle: Vector3
  toe: Vector3
  qThigh: Quaternion
  qCalf: Quaternion
  qFoot: Quaternion
  l1: number
  l2: number
}

interface GroundSample {
  y: number
  kind: 'stair' | 'ray'
  normal: Vector3
  s: number | null
  lateral: number | null
}

interface FootPlan {
  side: FootKey
  read: SideRead
  ground: GroundSample | null
  toeBefore: Vector3
  toeHeightBefore: number | null
  targetToe: Vector3
  qAlign: Quaternion
  alignDeg: number
  weight: number
  stance: boolean
  anchor: Vector3 | null
  targetAnkle: Vector3
  dbgNWorldY: number | null
  dbgAlignLen: number
  dbg?: Record<string, unknown>
}

const UP = new Vector3(0, 1, 0)
const IDENTITY_Q = Quaternion.Identity()
const MAX_PLAUSIBLE_SLOPE_COS = 0.45 // <= ~63 degrees
const DEG = 180 / Math.PI

function emptyFootSnapshot(side: FootKey): FootIKFootSnapshot {
  return {
    side,
    stance: false,
    weight: 0,
    toe: [0, 0, 0],
    toeBefore: [0, 0, 0],
    ankle: [0, 0, 0],
    groundY: null,
    groundKind: 'none',
    groundS: null,
    groundLateral: null,
    groundNormalY: null,
    toeHeight: null,
    toeHeightBefore: null,
    anchor: null,
    targetToe: null,
    reachRatio: 0,
    reachClamped: false,
    pelvisDrop: 0,
    alignDeg: 0,
    appliedLift: 0,
    stanceEntries: 0,
  }
}

function q3(v: Vector3): [number, number, number] {
  return [Math.round(v.x * 1e5) / 1e5, Math.round(v.y * 1e5) / 1e5, Math.round(v.z * 1e5) / 1e5]
}

function worldQuat(node: TransformNode): Quaternion {
  node.computeWorldMatrix(true)
  return Quaternion.FromRotationMatrix(node.getWorldMatrix().getRotationMatrix())
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

export function createBabylonFootIK(params: BabylonFootIKParams): AvatarFootIKRig | null {
  const { scene, root } = params
  const found: Record<string, TransformNode> = {}
  for (const name of BONE_NAMES) {
    const hit = (root.getDescendants(false, (n) => n.name === name) as TransformNode[]).find((n) => n && typeof n.getWorldMatrix === 'function')
    if (!hit) return null
    found[name] = hit
  }
  const optInput: FootIKOptions = typeof params.options === 'object' && params.options !== null ? params.options : {}
  const options = resolveFootIKOptions({ ...optInput, enabled: params.options !== false && optInput.enabled !== false })
  const alignMaxRad = options.alignMaxDeg / DEG

  const rigFor = (letter: 'L' | 'R'): FootRig => ({
    thigh: found['Bip01 ' + letter + ' Thigh'],
    calf: found['Bip01 ' + letter + ' Calf'],
    foot: found['Bip01 ' + letter + ' Foot'],
    toe: found['Bip01 ' + letter + ' Toe0'],
    contact: createFootContactState(),
    soleLocal: null,
    hintS: null,
  })
  const rigs: Record<FootKey, FootRig> = { left: rigFor('L'), right: rigFor('R') }
  const pelvis = found['Bip01 Pelvis']

  let enabled = options.enabled
  let disposed = false
  let stairSurface: StairSurface | null = params.stairSurface ?? null
  let syncState: FootIKSyncState | null = null
  let lastSyncX: number | null = null
  let lastSyncZ: number | null = null
  let lastSyncState: string | null = null
  /** After idle->moving: wait for the first real swing before latching a new stance anchor. */
  let suppressStance = false
  let frames = 0
  let lastDt = 0
  let lastFrameAt = 0
  let stateWeight = 1
  let pelvisDrop = 0
  let stanceFrames = 0
  let totalFrames = 0
  let lastError: string | null = null
  const snapped: Record<FootKey, FootIKFootSnapshot> = { left: emptyFootSnapshot('left'), right: emptyFootSnapshot('right') }

  function resetContacts(): void {
    for (const side of ['left', 'right'] as const) {
      rigs[side].contact.stance = false
      rigs[side].contact.anchor = null
      rigs[side].contact.weight = 0
      rigs[side].hintS = null
    }
    pelvisDrop = 0
  }

  function readSide(side: FootKey): SideRead {
    const r = rigs[side]
    r.thigh.computeWorldMatrix(true)
    r.calf.computeWorldMatrix(true)
    r.foot.computeWorldMatrix(true)
    r.toe.computeWorldMatrix(true)
    const hip = r.thigh.getAbsolutePosition().clone()
    const knee = r.calf.getAbsolutePosition().clone()
    const ankle = r.foot.getAbsolutePosition().clone()
    const toe = r.toe.getAbsolutePosition().clone()
    return {
      hip, knee, ankle, toe,
      qThigh: Quaternion.FromRotationMatrix(r.thigh.getWorldMatrix().getRotationMatrix()),
      qCalf: Quaternion.FromRotationMatrix(r.calf.getWorldMatrix().getRotationMatrix()),
      qFoot: Quaternion.FromRotationMatrix(r.foot.getWorldMatrix().getRotationMatrix()),
      l1: Vector3.Distance(hip, knee),
      l2: Vector3.Distance(knee, ankle),
    }
  }

  function probeGround(x: number, z: number, toeY: number, hintS: number | null): GroundSample | null {
    if (stairSurface) {
      const st = stairSurface.sample(x, z, hintS)
      if (st) return { y: st.y, kind: 'stair', normal: UP.clone(), s: st.s, lateral: st.lateral }
    }
    const physics = scene.getPhysicsEngine() as unknown as {
      raycast?: (a: Vector3, b: Vector3, q: unknown) => { hasHit: boolean; hitPointWorld?: Vector3; hitNormalWorld?: Vector3 }
    } | null
    if (!physics || typeof physics.raycast !== 'function') return null
    // ground (1) + solid (2): slopes/terraces are ground; the W32 Gongbei rock top is solid.
    // rails (4) / doors (8) / sensors are excluded so a rail cap can never capture a foot probe.
    const query = { membership: 0x0800, collideWith: 0x0001 | 0x0002, shouldHitTriggers: false }
    let hit: { hasHit: boolean; hitPointWorld?: Vector3; hitNormalWorld?: Vector3 } | null = null
    try {
      hit = physics.raycast(new Vector3(x, toeY + 0.8, z), new Vector3(x, toeY - 0.5, z), query)
    } catch {
      return null
    }
    if (!hit || !hit.hasHit || !hit.hitPointWorld) return null
    const y = hit.hitPointWorld.y
    const n = hit.hitNormalWorld ? hit.hitNormalWorld.clone() : UP.clone()
    if (n.lengthSquared() < 1e-8) n.copyFrom(UP)
    n.normalize()
    if (!(n.y >= MAX_PLAUSIBLE_SLOPE_COS)) return null
    // plausibility vs the current player feet (rejects ceilings / undersides / distant geometry)
    const stateY = syncState ? syncState.y : null
    if (stateY !== null && Math.abs(y - stateY) > 0.85) return null
    return { y, kind: 'ray', normal: n, s: null, lateral: null }
  }

  function applyWorldQuat(node: TransformNode, qWorld: Quaternion): void {
    const parent = node.parent as TransformNode | null
    let local = qWorld
    if (parent) {
      const pq = worldQuat(parent)
      // NB: Babylon 9 Quaternion.invert() RETURNS a new quaternion (does not mutate).
      const inv = pq.invert()
      local = inv.multiply(qWorld)
    }
    if (node.rotationQuaternion) node.rotationQuaternion.copyFrom(local)
    else node.rotationQuaternion = local.clone()
    node.computeWorldMatrix(true)
  }

  function quatBetween(from: Vector3, to: Vector3): Quaternion {
    const a = from.clone()
    const b = to.clone()
    if (a.lengthSquared() < 1e-12 || b.lengthSquared() < 1e-12) return Quaternion.Identity()
    a.normalize()
    b.normalize()
    const out = new Quaternion()
    Quaternion.FromUnitVectorsToRef(a, b, out)
    if (!Number.isFinite(out.w)) return Quaternion.Identity()
    return out
  }

  function dropPelvis(drop: number): void {
    const parent = pelvis.parent as TransformNode | null
    if (!parent) return
    parent.computeWorldMatrix(true)
    const inv = parent.getWorldMatrix().clone()
    inv.invert()
    const delta = Vector3.TransformNormal(new Vector3(0, -drop, 0), inv)
    pelvis.position.addInPlace(delta)
    pelvis.computeWorldMatrix(true)
  }

  function frameStep(): void {
    if (disposed || !enabled) return
    const st = syncState
    if (!st) return
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    let dt = lastFrameAt > 0 ? (now - lastFrameAt) / 1000 : 1 / 60
    lastFrameAt = now
    if (!(dt > 0)) dt = 1 / 60
    if (dt > 0.05) dt = 0.05
    lastDt = dt
    frames += 1
    stateWeight = footIKStateWeight(st.state)
    const active = st.visible && st.grounded && !st.airborne && !st.gestureActive && stateWeight > 0
    if (!active) {
      resetContacts()
      return
    }
    totalFrames += 1
    let anyStance = false
    try {
      // ---------- pass 1: read animated pose, probe ground, plan contact + alignment ----------
      const plans: FootPlan[] = []
      for (const side of ['left', 'right'] as const) {
        const read = readSide(side)
        const r = rigs[side]
        // W38 fix: a planted foot trails the player's lastS by up to ~0.5 m; use the foot's own
        // s (previous frame's corridor row) so the hint window still contains its tread.
        let hint = r.hintS ?? st.s
        if (stairSurface) {
          const near = stairSurface.nearest(read.toe.x, read.toe.z, hint)
          hint = near.s
          r.hintS = near.s
        }
        const g = probeGround(read.toe.x, read.toe.z, read.toe.y, hint)
        const decision = planFootContact(r.contact, {
          toe: read.toe,
          groundY: g ? g.y : null,
          rootY: st.y,
          dt,
          stateWeight,
          grounded: true,
          allowStance: !suppressStance,
          allowAnchor: !(g && Math.acos(Math.max(-1, Math.min(1, g.normal.y))) > (20 / DEG)),
          options,
        })
        if (decision.stance) anyStance = true
        if (suppressStance && decision.relHeight !== null && decision.relHeight > options.stanceExit) suppressStance = false
        let qAlign = Quaternion.Identity()
        let alignDeg = 0
        let dbgNWorldY: number | null = null
        let dbgAlignLen = 1
        // Terrain-normal alignment is only for real slopes (Gongbei 37.7 deg ramp). On gentle
        // ground the animated foot pitch (heel rise at toe-off) must be kept: forcing the sole
        // flat there fights the clip and over-extends the leg (W38 finding: 33 deg at ct .27
        // late-stance -> pelvis drop 0.18 m). Tilt < 8 deg -> no alignment; 8..20 deg ramps in.
        const terrainTilt = g ? Math.acos(Math.max(-1, Math.min(1, g.normal.y))) : 0
        const terrainAlignW = terrainTilt <= (8 / DEG) ? 0 : terrainTilt >= (20 / DEG) ? 1 : (terrainTilt - 8 / DEG) / (12 / DEG)
        if (g && decision.weight > 0.001 && terrainAlignW > 0) {
          if (!r.soleLocal) {
            // First planted frame (Idle after load): the sole is level -> world up is the sole normal.
            const inv = read.qFoot.invert() // Babylon 9: invert() returns a new quaternion
            r.soleLocal = UP.applyRotationQuaternion(inv)
            r.soleLocal.normalize()
          }
          const nWorld = r.soleLocal.clone().applyRotationQuaternion(read.qFoot)
          if (nWorld.lengthSquared() > 1e-8) {
            nWorld.normalize()
            dbgNWorldY = nWorld.y
            const dot = Math.max(-1, Math.min(1, Vector3.Dot(nWorld, g.normal)))
            const angle = Math.acos(dot)
            if (angle > 1e-4 && angle < 1.4) {
              const qFull = quatBetween(nWorld, g.normal)
              const capped = angle > alignMaxRad ? Quaternion.Slerp(IDENTITY_Q, qFull, alignMaxRad / angle) : qFull
              const w = clamp01(decision.weight) * terrainAlignW
              qAlign = Quaternion.Slerp(IDENTITY_Q, capped, w)
              alignDeg = Math.min(angle, alignMaxRad) * DEG * w
            }
            dbgAlignLen = qAlign.length()
          }
        }
        let targetToe = new Vector3(decision.targetToe.x, decision.targetToe.y, decision.targetToe.z)
        const dy = targetToe.y - read.toe.y
        if (Math.abs(dy) > options.maxLift) targetToe.y = read.toe.y + Math.sign(dy) * options.maxLift
        if (g && g.kind === 'stair' && dy < -options.maxLift) targetToe.y = read.toe.y - options.maxLift
        const vNew = read.toe.subtract(read.ankle).applyRotationQuaternion(qAlign)
        const targetAnkle = targetToe.subtract(vNew)
        plans.push({
          side, read, ground: g,
          toeBefore: read.toe.clone(),
          toeHeightBefore: g ? read.toe.y - g.y : null,
          targetToe, qAlign, alignDeg,
          weight: decision.weight, stance: decision.stance,
          anchor: decision.anchor ? new Vector3(decision.anchor.x, decision.anchor.y, decision.anchor.z) : null,
          targetAnkle,
          dbgNWorldY, dbgAlignLen,
        })
      }

      // ---------- pass 2: pelvis drop only when a planted foot is out of reach ----------
      let drop = 0
      for (const p of plans) {
        drop = Math.max(drop, pelvisDropForReach(p.read.hip, p.targetAnkle, p.read.l1, p.read.l2, options.reachMargin))
      }
      drop = Math.min(drop, options.maxPelvisDrop)
      if (drop > 0.0005) {
        dropPelvis(drop)
        for (const p of plans) p.read = readSide(p.side)
      } else {
        drop = 0
      }
      pelvisDrop = drop

      // ---------- pass 3: two-bone solve + bone writes + snapshot ----------
      for (let i = 0; i < plans.length; i++) {
        const p = plans[i]
        const r = rigs[p.side]
        const read = p.read
        const sol = solveTwoBoneIK(read.hip, read.knee, read.ankle, p.targetAnkle, options.reachMargin)
        if (!sol) continue
        // Safety: the anchor is unreachable even after the capped pelvis drop (low-fps frame gap / long
        // stance). Let go of the lock instead of dragging the planted foot 10-25 cm: release stance,
        // zero the weight (so the next settled run starts fresh) and let the next frame re-latch.
        let stanceOut = p.stance
        let weightOut = p.weight
        // NB: after a successful pelvis drop the solved distance sits at the reach margin (ratio ~0.995)
        // and float rounding makes reachClamped flicker true — only release on a REAL over-reach.
        if (p.stance && sol.reachClamped && sol.reachRatio > options.reachMargin + 0.02) {
          r.contact.stance = false
          r.contact.anchor = null
          r.contact.weight = 0
          stanceOut = false
          weightOut = 0
        }
        const solKnee = new Vector3(sol.knee.x, sol.knee.y, sol.knee.z)
        const solAnkle = new Vector3(sol.ankle.x, sol.ankle.y, sol.ankle.z)
        // thigh: aim current knee direction at the solved knee
        const qd1 = quatBetween(read.knee.subtract(read.hip), solKnee.subtract(read.hip))
        const pqDiag = worldQuat(r.thigh.parent as TransformNode)
        const qWorldDiag = qd1.multiply(read.qThigh)
        applyWorldQuat(r.thigh, qWorldDiag)
        const qAfterDiag = Quaternion.FromRotationMatrix(r.thigh.getWorldMatrix().getRotationMatrix())
        r.calf.computeWorldMatrix(true)
        r.foot.computeWorldMatrix(true)
        const kneeNow = r.calf.getAbsolutePosition().clone()
        const ankleNow = r.foot.getAbsolutePosition().clone()
        const qCalfNow = Quaternion.FromRotationMatrix(r.calf.getWorldMatrix().getRotationMatrix())
        // calf: aim the ankle at the solved target
        const qd2 = quatBetween(ankleNow.subtract(kneeNow), solAnkle.subtract(kneeNow))
        const dbg = {
          hip: q3(read.hip), kneeBefore: q3(read.knee), ankleBefore: q3(read.ankle),
          solKnee: q3(solKnee), solAnkle: q3(solAnkle),
          kneeNow: q3(kneeNow), ankleNow: q3(ankleNow),
          kneeErr: Math.round(kneeNow.subtract(solKnee).length() * 1e4) / 1e4,
          qd1Deg: Math.round((2 * Math.acos(Math.min(1, Math.abs(qd1.w)))) * DEG * 100) / 100,
          qd2Deg: Math.round((2 * Math.acos(Math.min(1, Math.abs(qd2.w)))) * DEG * 100) / 100,
          qThighLen: Math.round(read.qThigh.length() * 1e4) / 1e4,
          qd1: [qd1.x, qd1.y, qd1.z, qd1.w].map((v) => Math.round(v * 1e4) / 1e4),
          qThigh: [read.qThigh.x, read.qThigh.y, read.qThigh.z, read.qThigh.w].map((v) => Math.round(v * 1e4) / 1e4),
          qd1Norm: Math.round(qd1.length() * 1e4) / 1e4,
          targetDir: q3(solKnee.subtract(read.hip)),
          curDir: q3(read.knee.subtract(read.hip)),
          pqDiag: [pqDiag.x, pqDiag.y, pqDiag.z, pqDiag.w].map((v) => Math.round(v * 1e4) / 1e4),
          qWorldDiag: [qWorldDiag.x, qWorldDiag.y, qWorldDiag.z, qWorldDiag.w].map((v) => Math.round(v * 1e4) / 1e4),
          qAfterDiag: [qAfterDiag.x, qAfterDiag.y, qAfterDiag.z, qAfterDiag.w].map((v) => Math.round(v * 1e4) / 1e4),
          localAfter: r.thigh.rotationQuaternion ? [r.thigh.rotationQuaternion.x, r.thigh.rotationQuaternion.y, r.thigh.rotationQuaternion.z, r.thigh.rotationQuaternion.w].map((v) => Math.round(v * 1e4) / 1e4) : null,
        }
        applyWorldQuat(r.calf, qd2.multiply(qCalfNow))
        // foot: restore the animated world orientation, pre-rotated by the ground-normal alignment
        applyWorldQuat(r.foot, p.qAlign.multiply(read.qFoot))
        r.toe.computeWorldMatrix(true)
        const toeAfter = r.toe.getAbsolutePosition().clone()
        const ankleAfter = r.foot.getAbsolutePosition().clone()
        const g = p.ground
        snapped[p.side] = {
          side: p.side,
          stance: stanceOut,
          weight: Math.round(weightOut * 1e4) / 1e4,
          toe: q3(toeAfter),
          toeBefore: q3(p.toeBefore),
          ankle: q3(ankleAfter),
          groundY: g ? Math.round(g.y * 1e4) / 1e4 : null,
          groundKind: g ? g.kind : 'none',
          groundS: g && g.s !== null ? Math.round(g.s * 1e3) / 1e3 : null,
          groundLateral: g && g.lateral !== null ? Math.round(g.lateral * 1e3) / 1e3 : null,
          groundNormalY: g ? Math.round(g.normal.y * 1e4) / 1e4 : null,
          toeHeight: g ? Math.round((toeAfter.y - g.y) * 1e5) / 1e5 : null,
          toeHeightBefore: p.toeHeightBefore === null ? null : Math.round(p.toeHeightBefore * 1e5) / 1e5,
          anchor: p.anchor ? q3(p.anchor) : null,
          targetToe: q3(p.targetToe),
          reachRatio: Math.round(sol.reachRatio * 1e4) / 1e4,
          reachClamped: sol.reachClamped,
          pelvisDrop: Math.round(drop * 1e5) / 1e5,
          alignDeg: Math.round(p.alignDeg * 100) / 100,
          appliedLift: Math.round((toeAfter.y - p.toeBefore.y) * 1e5) / 1e5,
          stanceEntries: r.contact.stanceEntries,
          targetAnkle: q3(p.targetAnkle),
          dbgNWorldY: p.dbgNWorldY,
          dbgAlignLen: Math.round(p.dbgAlignLen * 1e4) / 1e4,
          dbg: dbg as unknown as FootIKFootSnapshot['dbg'],
        }
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }
    if (anyStance) stanceFrames += 1
  }

  const observer: Observer<Scene> | null = scene.onAfterAnimationsObservable.add(() => { frameStep() })

  function snapshot(): FootIKSnapshot {
    return {
      version: 1,
      enabled,
      frames,
      state: syncState ? syncState.state : null,
      stateWeight,
      stairSurface: stairSurface !== null,
      gestureActive: syncState ? syncState.gestureActive : false,
      pelvisDrop: Math.round(pelvisDrop * 1e5) / 1e5,
      lastDt: Math.round(lastDt * 1e5) / 1e5,
      left: snapped.left,
      right: snapped.right,
      stanceFrames,
      totalFrames,
      lastError,
    }
  }

  return {
    sync(state: FootIKSyncState): void {
      // idle -> walk: the standing stance anchors must not swallow the first step (W38).
      if (lastSyncState === 'idle' && state.state !== null && state.state !== 'idle') {
        suppressStance = true
        resetContacts()
      }
      syncState = state
      if (state.dt <= 0) resetContacts()
      if (lastSyncX !== null && lastSyncZ !== null) {
        const jump = Math.hypot(state.x - lastSyncX, state.z - lastSyncZ)
        if (jump > 0.6) resetContacts()
      }
      lastSyncState = state.state
      lastSyncX = state.x
      lastSyncZ = state.z
    },
    setEnabled(on: boolean): void {
      enabled = on === true
      suppressStance = false
      resetContacts()
    },
    isEnabled(): boolean { return enabled },
    setStairSurface(surface: StairSurface | null): void {
      stairSurface = surface
      resetContacts()
    },
    snapshot,
    dispose(): void {
      if (disposed) return
      disposed = true
      try { scene.onAfterAnimationsObservable.remove(observer) } catch { /* best effort */ }
    },
  }
}
