/**
 * 行者斗笠 / Xingzhe straw hat — pure spec ported from the old Three.js site
 * (src/game/avatar/xingzheStyle.ts makeStrawHat, 2026-12-20 follow-up).
 *
 * Pure data + types only (no Babylon runtime import), so unit tests can guard the
 * old-site dimensions without a browser. The Babylon mesh builder lives in
 * avatarVisual.ts (createBabylonHat / BabylonHat).
 *
 * Old-site look: 24-gon conical straw hat (radius .55 m, height .28 m), a dark
 * torus brim + small knob on top, a cord band, mounted 0.155 m above the
 * Bip01 Head origin and rotated slightly (x .035 / y .35 / z .02), scaled 0.58.
 */

export const AVATAR_HAT_ANCHOR_BONE = 'Bip01 Head'
export const AVATAR_HAT_NODE_PREFIX = 'XingzheStrawHat'

/** Old-site makeStrawHat() geometry + mount parameters (metres / radians). */
export const AVATAR_HAT_SPEC = Object.freeze({
  coneRadius: 0.55,
  coneHeight: 0.28,
  coneSegments: 24,
  coneBaseY: 0.0,
  brimRadius: 0.548,
  brimTube: 0.022,
  brimSegments: 30,
  brimY: 0.012,
  bandRadius: 0.2,
  bandTube: 0.022,
  bandSegments: 22,
  bandY: 0.2,
  knobRadius: 0.045,
  knobSegments: 10,
  knobY: 0.29,
  scale: 0.58,
  offsetY: 0.155,
  offsetZ: 0.01,
  rotX: 0.035,
  rotY: 0.35,
  rotZ: 0.02,
  colors: Object.freeze({
    straw: '#c9a45f',
    strawDark: '#8f6f3c',
    cord: '#6f2f22',
  }),
  roughness: 0.96,
  metalness: 0,
})

export type AvatarHatSnapshot = {
  enabled: boolean
  visible: boolean
  anchorBone: string
  meshCount: number
  vertices: number
  triangles: number
  /** Hat node world position (diagnostic; set by the Babylon rig). */
  worldPosition?: { x: number; y: number; z: number } | null
}

/** Minimal rig contract for the optional hat layer (AvatarVisualRig.hat). */
export interface AvatarHatRig {
  setVisible(visible: boolean): void
  snapshot(): AvatarHatSnapshot | null
  dispose(): void
}
