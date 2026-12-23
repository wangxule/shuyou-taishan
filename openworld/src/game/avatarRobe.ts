/**
 * avatarRobe — 行者 中国古典长袍（道袍）procedural garment (2026-12-20 feedback).
 *
 * A long cross-collar robe (交领右衽) tube: neck opening → shoulders → torso → waist →
 * ankle-length skirt. It is NOT skinned: like the straw hat / cloak it is a scene-level
 * mesh whose world transform is copied from the avatar root once per rendered frame, so
 * the app's body-mesh counts (root children = 3 skinned meshes) stay unchanged.
 *
 * Geometry is authored in the same 1.75 m layout units as avatarCloak (feet y≈0, head
 * top ≈1.75) and scaled by heightNorm / normalizeScale at runtime via the root matrix.
 * The skirt covers the legs while the cloak swings (fixes the 'cloak / bare leg' flicker),
 * and the cross collar + sash + hem read as Chinese classical dress.
 */

export const AVATAR_ROBE_MESH_NAME = 'XingzheRobe'
export const AVATAR_ROBE_LAYOUT_HEIGHT_M = 1.75
export const AVATAR_ROBE_SEGMENTS = 24

export interface AvatarRobeRing {
  /** world y in the 1.75 m layout (0=feet, 1.75=head top) */
  y: number
  /** ellipse radii on local X (side) and Z (front/back) */
  rx: number
  rz: number
  /** optional forward (+Z) centre shift of the ellipse (skirt is shifted forward; the cloak covers the back half) */
  cz?: number
}

/** 14 rings: neck hole (1.52) → shoulder → chest → waist (0.92) → ankle hem (0.11). */
export const AVATAR_ROBE_RINGS: readonly AvatarRobeRing[] = Object.freeze([
  { y: 1.52, rx: 0.075, rz: 0.068 },
  { y: 1.48, rx: 0.19, rz: 0.12 },
  { y: 1.44, rx: 0.31, rz: 0.19 },
  { y: 1.34, rx: 0.35, rz: 0.22 },
  { y: 1.22, rx: 0.34, rz: 0.225 },
  { y: 1.12, rx: 0.315, rz: 0.21 },
  { y: 1.02, rx: 0.29, rz: 0.195 },
  { y: 0.92, rx: 0.28, rz: 0.185 },
  { y: 0.86, rx: 0.45, rz: 0.32, cz: 0.08 },
  { y: 0.72, rx: 0.44, rz: 0.45, cz: 0.12 },
  { y: 0.56, rx: 0.47, rz: 0.5, cz: 0.16 },
  { y: 0.38, rx: 0.51, rz: 0.54, cz: 0.16 },
  { y: 0.22, rx: 0.53, rz: 0.56, cz: 0.16 },
  { y: 0.11, rx: 0.55, rz: 0.57, cz: 0.16 },
])

export interface AvatarRobeGeometry {
  positions: Float32Array
  normals: Float32Array
  uvs: Float32Array
  indices: number[]
  vertexCount: number
  triangleCount: number
  topY: number
  bottomY: number
}

export function buildAvatarRobeGeometry(
  rings: readonly AvatarRobeRing[] = AVATAR_ROBE_RINGS,
  segments: number = AVATAR_ROBE_SEGMENTS,
  arc: { from: number; to: number } = { from: -Math.PI, to: Math.PI },
): AvatarRobeGeometry {
  const fullCircle = Math.abs((arc.to - arc.from) - Math.PI * 2) < 1e-6
  const spanArc = arc.to - arc.from
  if (rings.length < 2) throw new RangeError('avatarRobe: need at least 2 rings')
  if (!(segments >= 3)) throw new RangeError('avatarRobe: segments must be >= 3')
  const R = rings.length
  const S = Math.floor(segments)
  const n = R * S
  const positions = new Float32Array(n * 3)
  const normals = new Float32Array(n * 3)
  const uvs = new Float32Array(n * 2)
  const topY = rings[0].y
  const bottomY = rings[R - 1].y
  const span = Math.max(1e-6, topY - bottomY)
  for (let r = 0; r < R; r++) {
    const ring = rings[r]
    for (let j = 0; j < S; j++) {
      // full circle: -π (back centre) → 0 (front centre) → π ; arc: from→to (partial back cover)
      const theta = fullCircle ? (j / S) * Math.PI * 2 - Math.PI : arc.from + (j / (S - 1)) * spanArc
      const i = r * S + j
      positions[i * 3] = Math.sin(theta) * ring.rx
      positions[i * 3 + 1] = ring.y
      positions[i * 3 + 2] = (ring.cz ?? 0) + Math.cos(theta) * ring.rz
      // outward radial normal (ellipse gradient), slight upward bias at shoulders
      let nx = Math.sin(theta) / Math.max(ring.rx, 1e-4)
      let nz = Math.cos(theta) / Math.max(ring.rz, 1e-4)
      const nl = Math.hypot(nx, nz) || 1
      nx /= nl; nz /= nl
      normals[i * 3] = nx
      normals[i * 3 + 1] = 0
      normals[i * 3 + 2] = nz
      uvs[i * 2] = j / S
      // Babylon DynamicTexture is sampled with v=1 at the canvas top → flip so the collar
      // paints on the shoulders (top) and the hem band on the skirt bottom.
      uvs[i * 2 + 1] = (ring.y - bottomY) / span
    }
  }
  const indices: number[] = []
  const cols = fullCircle ? S : S - 1
  for (let r = 0; r < R - 1; r++) {
    for (let j = 0; j < cols; j++) {
      const j1 = (j + 1) % S
      const a = r * S + j, b = r * S + j1
      const c = (r + 1) * S + j, d = (r + 1) * S + j1
      indices.push(a, c, b, b, c, d)
    }
  }
  return { positions, normals, uvs, indices, vertexCount: n, triangleCount: indices.length / 3, topY, bottomY }
}

export interface AvatarRobeSnapshot {
  enabled: boolean
  visible: boolean
  vertices: number
  triangles: number
  topY: number
  bottomY: number
  /** lowest skirt point above the avatar's feet in world metres */
  hemAboveFeetM: number
  world: { x: number; y: number; z: number } | null
  layout: string
}

/**
 * Paint the 月白 (pale moon-white) cross-collar robe texture:
 *  - 交领右衽: two indigo collar bands crossing on the chest (u≈0.5 is the front centre)
 *  - 腰带 sash band at the waist
 *  - 下摆 hem band with cloud/wave lines
 *  - soft vertical pleat shading
 * Works with any CanvasRenderingContext2D-compatible object (unit tests pass a stub).
 */
export function paintAvatarRobeTexture(ctx: any, width: number, height: number): void {
  const w = width, h = height
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, '#e9eee8')
  g.addColorStop(0.45, '#dce5df')
  g.addColorStop(0.7, '#cfdbd4')
  g.addColorStop(1, '#bfd0c9')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  // soft vertical fold shading (pleats)
  for (let i = 0; i < 34; i++) {
    const x = ((i + 0.5) / 34) * w
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(38,66,70,0.08)'
    ctx.fillRect(Math.round(x), 0, Math.max(2, Math.round(w / 68)), h)
  }
  // inner collar (white band) under the indigo 交领
  ctx.strokeStyle = 'rgba(250,252,248,0.96)'
  ctx.lineWidth = w * 0.085
  ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(w * 0.395, h * 0.004); ctx.lineTo(w * 0.565, h * 0.405); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(w * 0.605, h * 0.004); ctx.lineTo(w * 0.445, h * 0.43); ctx.stroke()
  // indigo cross-collar bands (右衽: wearer's left panel over right)
  ctx.strokeStyle = '#223d55'
  ctx.lineWidth = w * 0.052
  ctx.beginPath(); ctx.moveTo(w * 0.405, h * 0.002); ctx.lineTo(w * 0.575, h * 0.412); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(w * 0.593, h * 0.002); ctx.lineTo(w * 0.455, h * 0.425); ctx.stroke()
  // gold piping on the collar edge
  ctx.strokeStyle = '#c8a45a'
  ctx.lineWidth = Math.max(1.5, w * 0.007)
  ctx.beginPath(); ctx.moveTo(w * 0.426, h * 0.004); ctx.lineTo(w * 0.596, h * 0.39); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(w * 0.576, h * 0.004); ctx.lineTo(w * 0.468, h * 0.40); ctx.stroke()
  // waist sash
  ctx.fillStyle = '#1e3a4c'
  ctx.fillRect(0, h * 0.405, w, h * 0.062)
  ctx.fillStyle = '#c8a45a'
  ctx.fillRect(0, h * 0.405, w, Math.max(2, h * 0.006))
  ctx.fillRect(0, h * 0.461, w, Math.max(2, h * 0.006))
  // sash knot (front centre) + hanging ribbons
  ctx.fillStyle = '#16303f'
  ctx.beginPath(); ctx.ellipse(w * 0.5, h * 0.436, w * 0.034, h * 0.030, 0, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = '#c8a45a'
  ctx.beginPath(); ctx.ellipse(w * 0.5, h * 0.436, w * 0.016, h * 0.016, 0, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = '#1e3a4c'
  ctx.fillRect(w * 0.487, h * 0.462, w * 0.026, h * 0.10)
  ctx.fillRect(w * 0.512, h * 0.462, w * 0.026, h * 0.085)
  // chest cloud motif (very subtle, light gold)
  ctx.strokeStyle = 'rgba(200,164,90,0.55)'
  ctx.lineWidth = Math.max(1.5, w * 0.006)
  for (const [cx, cy, rr] of [[0.30, 0.27, 0.035], [0.70, 0.27, 0.035], [0.50, 0.31, 0.045]] as const) {
    ctx.beginPath(); ctx.arc(w * cx, h * cy, w * rr, Math.PI * 0.15, Math.PI * 1.35); ctx.stroke()
    ctx.beginPath(); ctx.arc(w * (cx + rr * 0.85), h * (cy - rr * 0.35), w * rr * 0.45, 0, Math.PI * 1.35); ctx.stroke()
  }
  // hem band: indigo with gold line + wave scallops
  ctx.fillStyle = '#1e3a4c'
  ctx.fillRect(0, h * 0.935, w, h * 0.065)
  ctx.fillStyle = '#c8a45a'
  ctx.fillRect(0, h * 0.93, w, Math.max(2, h * 0.008))
  ctx.strokeStyle = 'rgba(216,190,131,0.95)'
  ctx.lineWidth = Math.max(1.5, w * 0.007)
  for (let i = 0; i < 8; i++) {
    const cx = w * ((i + 0.5) / 8)
    ctx.beginPath(); ctx.arc(cx, h * 0.965, w * 0.028, Math.PI, Math.PI * 2); ctx.stroke()
  }
}

// ---------------------------------------------------------------------------
// CPU-skinned robe weights (2026-12-20 follow-up): the robe follows the torso and
// thighs like a simple skirt so running/kneeling does not push legs through it.
// ---------------------------------------------------------------------------

export const AVATAR_ROBE_SKIN_BONES = [
  'Bip01 Spine', 'Bip01 Spine1', 'Bip01 Spine2', 'Bip01 Pelvis', 'Bip01 L Thigh', 'Bip01 R Thigh',
] as const

export interface AvatarRobeBoneWeight { name: string; w: number }

function clamp01v(v: number): number { return v < 0 ? 0 : v > 1 ? 1 : v }

export function avatarRobeVertexWeights(y: number, x: number): AvatarRobeBoneWeight[] {
  if (y >= 1.25) return [{ name: 'Bip01 Spine2', w: 1 }]
  if (y >= 1.10) {
    const t = clamp01v((y - 1.10) / 0.15)
    return [{ name: 'Bip01 Spine2', w: t }, { name: 'Bip01 Spine1', w: 1 - t }]
  }
  if (y >= 0.98) {
    const t = clamp01v((y - 0.98) / 0.12)
    return [{ name: 'Bip01 Spine1', w: t }, { name: 'Bip01 Spine', w: 1 - t }]
  }
  if (y >= 0.86) {
    const t = clamp01v((y - 0.86) / 0.12)
    return [{ name: 'Bip01 Spine', w: t }, { name: 'Bip01 Pelvis', w: 1 - t }]
  }
  // Skirt follows the pelvis only: thigh-split weights tore the skirt open on the stride.
  // A wide flared hem contains the legs instead (verified by run screenshots).
  return [{ name: 'Bip01 Pelvis', w: 1 }]
}


// ---------------------------------------------------------------------------
// 披风内衬 / cloak back cover (W12 follow-up): a fixed wide back panel under the
// swinging cloak so a turn/run never exposes the bare back or legs. Reverted the
// classical robe, kept this "披风里子" coverage layer.
// ---------------------------------------------------------------------------

export const AVATAR_BACKCOVER_MESH_NAME = 'XingzheCloakLiner'
export const AVATAR_BACKCOVER_SEGMENTS = 10

/** 9 rings × 10 columns over the back arc (±69° around the back centre). */
export const AVATAR_BACKCOVER_RINGS: readonly AvatarRobeRing[] = Object.freeze([
  { y: 1.46, rx: 0.25, rz: 0.19 },
  { y: 1.3, rx: 0.27, rz: 0.2 },
  { y: 1.12, rx: 0.26, rz: 0.2 },
  { y: 0.92, rx: 0.28, rz: 0.21 },
  { y: 0.72, rx: 0.33, rz: 0.23 },
  { y: 0.5, rx: 0.38, rz: 0.25 },
  { y: 0.3, rx: 0.43, rz: 0.27 },
  { y: 0.15, rx: 0.46, rz: 0.28 },
  { y: 0.08, rx: 0.47, rz: 0.28 },
])

export function buildAvatarBackCoverGeometry(): AvatarRobeGeometry {
  // back arc: θ = π → -Z (behind), ±1.2 rad covers the back and both flanks.
  return buildAvatarRobeGeometry(AVATAR_BACKCOVER_RINGS, AVATAR_BACKCOVER_SEGMENTS, { from: Math.PI - 1.2, to: Math.PI + 1.2 })
}


// ---------------------------------------------------------------------------
// 披肩 / shoulder mantle (W12): a short capelet over the shoulders so the cloak
// reads as draped over the shoulders instead of a flat board hanging behind.
// ---------------------------------------------------------------------------

export const AVATAR_MANTLE_MESH_NAME = 'XingzheShoulderDrape'
export const AVATAR_MANTLE_RINGS: readonly AvatarRobeRing[] = Object.freeze([
  { y: 1.56, rx: 0.08, rz: 0.07 },
  { y: 1.53, rx: 0.16, rz: 0.115 },
  { y: 1.49, rx: 0.27, rz: 0.17 },
  { y: 1.45, rx: 0.33, rz: 0.205 },
  { y: 1.39, rx: 0.335, rz: 0.215 },
  { y: 1.3, rx: 0.325, rz: 0.21 },
  { y: 1.2, rx: 0.315, rz: 0.2 },
  { y: 1.11, rx: 0.305, rz: 0.19 },
  { y: 1.05, rx: 0.3, rz: 0.185 },
])

export function buildAvatarMantleGeometry(): AvatarRobeGeometry {
  return buildAvatarRobeGeometry(AVATAR_MANTLE_RINGS, 24)
}
