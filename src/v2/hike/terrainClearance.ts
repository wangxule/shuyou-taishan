/** M9 hike helper: blended-terrain clearance for the eye-level camera.
 * Uses the RAW terrain-anchors.json hints (worldAssets clamps radiusHintM to >=20 for legacy
 * callers, but the M9 warp chain uses r=3/10 and the rendered mesh is built from those values).
 */
export interface HikeClearanceHint {
  x: number
  z: number
  baseElevationM: number
  radiusHintM: number
}
import { sampleGrandTerrainHeight } from '../grand/terrain'
import type { TerrainCorners } from '../useV2Data'
import type { TerrainData, WorldData } from '../types'

/** Same blend hint formula as buildSatelliteTerrainGeometry (full weight <= r, smooth to 2r). */
export function sampleHikeTerrainHeight(
  terrain: TerrainData,
  world: WorldData,
  corners: TerrainCorners | null,
  anchors: HikeClearanceHint[],
  x: number,
  z: number,
): number {
  let h = sampleGrandTerrainHeight(terrain, world, corners, x, z)
  if (anchors.length === 0) return h
  let weightSum = 0
  let targetSum = 0
  for (const hint of anchors) {
    const r = Math.max(1, hint.radiusHintM)
    const dx = x - hint.x
    const dz = z - hint.z
    if (Math.abs(dx) >= 2 * r || Math.abs(dz) >= 2 * r) continue
    const dist = Math.hypot(dx, dz)
    if (dist >= 2 * r) continue
    let w: number
    if (dist <= r) w = 1
    else {
      const t = (dist - r) / r
      w = 1 - t * t * (3 - 2 * t)
    }
    if (w <= 0) continue
    weightSum += w
    targetSum += w * hint.baseElevationM
  }
  if (weightSum > 0) {
    const w = Math.min(1, weightSum)
    h += (targetSum / weightSum - h) * w
  }
  return h
}

/** Eye height (1.72 m) above the blended terrain / trail, with a small local safety ring. */
export function hikeEyeHeight(
  terrain: TerrainData,
  world: WorldData,
  corners: TerrainCorners | null,
  anchors: HikeClearanceHint[],
  curX: number,
  curY: number,
  curZ: number,
): number {
  const cur = { x: curX, y: curY, z: curZ }
  let ground = sampleHikeTerrainHeight(terrain, world, corners, anchors, cur.x, cur.z)
  for (const [dx, dz] of [
    [2.2, 0],
    [-2.2, 0],
    [0, 2.2],
    [0, -2.2],
  ] as const) {
    ground = Math.max(ground, sampleHikeTerrainHeight(terrain, world, corners, anchors, cur.x + dx, cur.z + dz))
  }
  return Math.max(ground + 1.72, cur.y + 1.72)
}
