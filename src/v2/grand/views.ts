/** Camera poses for the four grand-world view presets. */
import type { TerrainFrame } from '../geo'
import { stationFocusPose, type GrandAnchor } from './anchors'
import type { GrandViewId } from './types'

export interface GrandCameraPose {
  position: [number, number, number]
  target: [number, number, number]
  fov: number
}

/** World-space camera poses for 全山 / 山顶 / 红门 / 岱庙. */
export function grandViewPoses(frame: TerrainFrame, anchors: GrandAnchor[]): Record<GrandViewId, GrandCameraPose> {
  const { centerX: cx, centerZ: cz, spanX: sx, spanZ: sz } = frame
  const daimiao = anchors.find((anchor) => anchor.id === 'daimiao')
  const daimiaoPose: GrandCameraPose = daimiao
    ? stationFocusPose(daimiao)
    : {
        position: [cx + sx * 0.17, 185, cz + sz * 0.35],
        target: [cx, 150, cz],
        fov: 26,
      }
  return {
    // High over Tai'an city looking north: the full mountain wall fills the horizon above the urban plain.
    full: {
      position: [cx + sx * 0.18, 9300, cz + sz * 0.72],
      target: [cx - sx * 0.008, 520, cz - sz * 0.06],
      fov: 34,
    },
    // Summit cluster: 南天门 → 天街 → 碧霞祠 → 玉皇顶 → 日观峰.
    summit: {
      position: [cx + 1200, 2750, cz + 2420],
      target: [cx - 1050, 1420, cz - 1240],
      fov: 36,
    },
    // Lower mountain: 红门宫 / 万仙楼 / 斗母宫 with the forested slope behind.
    hongmen: {
      position: [640, 1250, -250],
      target: [-760, 760, -2480],
      fov: 40,
    },
    // 岱庙 close-up, using the layout's hero camera so the temple axis is framed as designed.
    daimiao: daimiaoPose,
  }
}
