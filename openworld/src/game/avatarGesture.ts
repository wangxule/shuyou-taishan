/**
 * 行者礼仪动作 / avatar gestures — 'bow' (作揖鞠躬) and 'kneel' (跪拜祈福).
 *
 * The imported GLB only contains 8 locomotion clips (Idle / Walk / Run / WalkSlow /
 * RunJog / TurnLeft / TurnRight / Jump) — there is no kneel or bow clip. Rather than
 * pulling an unrelated mocap asset, these gestures are built as a small procedural
 * additive pose layer over the animated skeleton (see BabylonGesture in
 * avatarVisual.ts): pelvis drop + knee fold, spine/neck bow, plus analytic two-bone
 * arm IK that brings the palms together at the chest / forehead.
 *
 * This file is pure (no Babylon import): timeline weights + snapshot types only.
 */

export const AVATAR_GESTURES = ['bow', 'kneel'] as const
export type AvatarGestureName = (typeof AVATAR_GESTURES)[number]

/** Total gesture length in seconds (enter -> worship/hold -> rise -> idle). */
export const AVATAR_GESTURE_DURATION: Readonly<Record<AvatarGestureName, number>> = Object.freeze({
  bow: 1.9,
  kneel: 3.8,
})

export type AvatarGesturePhase = 'enter' | 'worship' | 'hold' | 'rise' | 'done'

/** Skeleton nodes driven by the procedural bow / kneel pose layer (Rocketbox Biped). */
export const AVATAR_GESTURE_BONES = [
  'Bip01 Pelvis', 'Bip01 Spine', 'Bip01 Spine1', 'Bip01 Spine2', 'Bip01 Neck', 'Bip01 Head',
  'Bip01 L Calf', 'Bip01 R Calf', 'Bip01 L Foot', 'Bip01 R Foot',
  'Bip01 L UpperArm', 'Bip01 R UpperArm', 'Bip01 L Forearm', 'Bip01 R Forearm', 'Bip01 L Hand', 'Bip01 R Hand',
] as const

export interface AvatarGestureWeights {
  /** 0..1 pelvis drop + knee fold. */
  kneel: number
  /** 0..1 spine/neck/head forward bow. */
  bow: number
  /** 0..1 prayer-hands IK blend. */
  arms: number
}

export interface AvatarGestureSnapshot extends AvatarGestureWeights {
  name: AvatarGestureName
  active: boolean
  elapsed: number
  duration: number
  progress: number
  phase: AvatarGesturePhase
  /** True when the kneel is driven by the retargeted KneelMocap clip (Babylon path only). */
  mocap?: boolean
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x
}

/** Smoothstep ramp: 0 before a, 1 after b. */
function ramp(t: number, a: number, b: number): number {
  if (!(b > a)) return t >= b ? 1 : 0
  const x = clamp01((t - a) / (b - a))
  return x * x * (3 - 2 * x)
}

/**
 * Timeline -> blend weights for a gesture at elapsed seconds.
 * kneel: kneel down 0-0.65s, bow + palms together 0.45-1.15s, hold, rise 2.35-3.8s.
 * bow:   bow 0.2-0.75s, palms together 0.1-0.55s, hold, straighten 1.05-1.9s.
 */
export function avatarGestureWeights(name: AvatarGestureName, elapsed: number): AvatarGestureWeights {
  const t = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0
  if (name === 'bow') {
    const bow = ramp(t, 0.2, 0.75) * (1 - ramp(t, 1.05, 1.75))
    const arms = ramp(t, 0.1, 0.55) * (1 - ramp(t, 1.15, 1.8))
    return { kneel: 0, bow, arms }
  }
  const kneel = ramp(t, 0, 0.65) * (1 - ramp(t, 2.95, 3.8))
  const bow = ramp(t, 0.45, 1.15) * (1 - ramp(t, 2.35, 2.95))
  const arms = ramp(t, 0.35, 0.95) * (1 - ramp(t, 2.55, 3.2))
  return { kneel, bow, arms }
}

export function avatarGesturePhase(name: AvatarGestureName, elapsed: number): AvatarGesturePhase {
  const d = AVATAR_GESTURE_DURATION[name]
  const t = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0
  if (t >= d) return 'done'
  if (name === 'bow') {
    if (t < 0.2) return 'enter'
    if (t < 1.05) return 'worship'
    if (t < 1.6) return 'hold'
    return 'rise'
  }
  if (t < 0.45) return 'enter'
  if (t < 2.35) return 'worship'
  if (t < 2.95) return 'hold'
  return 'rise'
}

/** Build the snapshot exposed at AvatarVisualSnapshot.gesture. */
export function buildAvatarGestureSnapshot(name: AvatarGestureName, elapsed: number, active: boolean): AvatarGestureSnapshot {
  const duration = AVATAR_GESTURE_DURATION[name]
  const t = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0
  const w = avatarGestureWeights(name, t)
  return {
    name,
    active,
    elapsed: Math.round(t * 1000) / 1000,
    duration,
    progress: Math.round(clamp01(t / duration) * 1000) / 1000,
    phase: avatarGesturePhase(name, t),
    kneel: Math.round(w.kneel * 1000) / 1000,
    bow: Math.round(w.bow * 1000) / 1000,
    arms: Math.round(w.arms * 1000) / 1000,
  }
}

/** Minimal rig contract for the optional gesture layer (AvatarVisualRig.gesture). */
export interface AvatarGestureRig {
  play(name: AvatarGestureName): void
  cancel(): void
  isActive(): boolean
  snapshot(): AvatarGestureSnapshot | null
  dispose(): void
}

// ---------------------------------------------------------------------------
// 礼拜点 (proposed app-wiring data; not wired into app.ts by pano-avatar)
// ---------------------------------------------------------------------------

/**
 * Temple / shrine station anchors on the 泰山御道 where a traveller may 跪拜.
 * s is the route arc length (m) of the existing station anchor (same unit as
 * GameplayController.promptsAt(s)). The app can use nearestWorshipSite(lastS, 8)
 * to show a "跪拜祈福" prompt and call avatar.playGesture('kneel').
 */
export interface AvatarWorshipSite {
  id: string
  name: string
  /** station arc length s (m) from src/ui/mapData.ts MAP_STATIONS */
  s: number
  /** What the traveller faces (shrine/label shown in the prompt). */
  shrine: string
}

export const AVATAR_WORSHIP_SITES: readonly AvatarWorshipSite[] = Object.freeze([
  { id: 'daimiao', name: '岱庙', s: 0, shrine: '天贶殿 · 泰山神像' },
  { id: 'guandimiao', name: '关帝庙', s: 1677.3, shrine: '关帝庙 · 关圣帝君' },
  { id: 'hongmengong', name: '红门宫', s: 1904, shrine: '红门宫 · 碧霞元君' },
  { id: 'doumugong', name: '斗母宫', s: 3175, shrine: '斗母宫 · 斗母元君' },
  { id: 'bixiaci', name: '碧霞祠', s: 9161.8, shrine: '碧霞祠 · 碧霞元君神像' },
  { id: 'yuhuangding', name: '玉皇顶', s: 9521.7, shrine: '玉皇庙 · 玉皇大帝' },
])

/** Nearest worship site within radiusM of route arc length s (null if none). */
export function nearestWorshipSite(s: number, radiusM = 8): AvatarWorshipSite | null {
  if (!Number.isFinite(s)) return null
  const r = Number.isFinite(radiusM) && radiusM > 0 ? radiusM : 8
  let best: AvatarWorshipSite | null = null
  let bestD = Infinity
  for (const site of AVATAR_WORSHIP_SITES) {
    const d = Math.abs(site.s - s)
    if (d <= r && d < bestD) { best = site; bestD = d }
  }
  return best
}
