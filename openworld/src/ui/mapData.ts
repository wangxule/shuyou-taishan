/**
 * 泰山御道 26 站（全路线弧长 s，m）—— 地图与「点击景点直达」的唯一轻量投影。
 *   s   = 站点名义弧长: world-src/route-stations.json stations[].s === world.v3 attractions[].s
 *   x/z = world.v3 attractions[].stationAnchor 的当前路线锚点
 * (2026-12-20 task-112: 旧 sNearestCurrent 在 P2 detour 后已和站锚点错位，不再用于地图/落点；
 *  经石峪 3678.9→3738.66、玉皇顶 9521.7→9601.52 等 7 站已对齐，s 仍严格递增到 sMax。)
 * tests/unit/cMapKeybinds.test.mjs 逐站校验 id/order/name/s/chapter/type/altitudeM 与 source 一致。
 * UI 只用这份 26 条的轻量投影，不把 90 KB 的 route-stations.json 打进首包。
 */

export interface MapStationRecord {
  order: number
  id: string
  name: string
  s: number
  chapter: string
  type: string
  altitudeM: number
  x: number
  z: number
}

export const MAP_FULL_ROUTE_NAME = '泰山御道'

/**
 * W1 (task-118, user feedback): map travel lands this many metres BEFORE the station anchor and
 * faces the attraction, so the landmark is visible ahead instead of the capsule spawning inside a
 * gateway/model. daimiao uses the 正阳门外 entry-vista spawn (48 m before the gate) instead.
 */
export const MAP_STATION_APPROACH_M = 15

/**
 * W1 safe-landing pre-check (task-112, real Havok collision): at these two station anchors the
 * capsule is pushed 0.83–0.88 m off the anchor when teleported exactly onto s; landing 0.5 m
 * earlier (same centreline, grounded) puts the capsule exactly on the anchor again.
 * Only the landing s offset changes — the station arc axis (MAP_STATIONS[].s) is untouched.
 */
export const MAP_STATION_LANDING_DS: Readonly<Record<string, number>> = Object.freeze({
  chaoyangdong: -0.5,
  duisongshan: -0.5,
})
/** world.v2 routes[id=full].sMax (also route-stations.json snapshot.fullProfile.sMax). */
export const MAP_FULL_ROUTE_S_MAX = 9887.018595794769
export const MAP_STATION_COUNT = 26
export const MAP_STATIONS: readonly MapStationRecord[] = Object.freeze([
  { order: 1, id: "daimiao", name: "岱庙", s: 0, chapter: "山麓", type: "博物馆", altitudeM: 154, x: 26.56, z: -4.3 },
  { order: 2, id: "daizongfang", name: "岱宗坊", s: 694.126365, chapter: "山麓", type: "坊门", altitudeM: 164, x: -12.5, z: -619.87 },
  { order: 3, id: "guandimiao", name: "关帝庙", s: 1677.312876, chapter: "山麓", type: "宫观", altitudeM: 229, x: -200.71, z: -1569.14 },
  { order: 4, id: "yitianmen", name: "一天门·孔子登临处", s: 1896.81873, chapter: "山麓", type: "坊门", altitudeM: 240, x: -248.54, z: -1778.32 },
  { order: 5, id: "hongmengong", name: "红门宫", s: 1902.455977, chapter: "红门幽境", type: "宫观", altitudeM: 243, x: -252.75, z: -1782.05 },
  { order: 6, id: "wanxianlou", name: "万仙楼", s: 2299.134985, chapter: "红门幽境", type: "楼阁", altitudeM: 295, x: -396.55, z: -2144.92 },
  { order: 7, id: "doumugong", name: "斗母宫", s: 3174.9731, chapter: "红门幽境", type: "宫观", altitudeM: 380, x: -745.79, z: -2918.69 },
  { order: 8, id: "jingshiyu", name: "经石峪", s: 3738.663518, chapter: "红门幽境", type: "石刻", altitudeM: 452, x: -641.52, z: -3393.65 },
  { order: 9, id: "hutian", name: "壶天阁", s: 5447.938181, chapter: "红门幽境", type: "楼阁", altitudeM: 665, x: -1389.26, z: -4401.45 },
  { order: 10, id: "huimaling", name: "回马岭", s: 5594.458951, chapter: "红门幽境", type: "关隘", altitudeM: 669, x: -1481.61, z: -4509.62 },
  { order: 11, id: "zhongtianmen", name: "中天门", s: 6018.695241, chapter: "中天云梯", type: "坊门", altitudeM: 843, x: -1443.81, z: -4888.39 },
  { order: 12, id: "kuaihuosanli", name: "快活三里", s: 6572.488604, chapter: "中天云梯", type: "山道", altitudeM: 840, x: -1469.72, z: -5272.38 },
  { order: 13, id: "yunbuqiao", name: "云步桥", s: 7038.378522, chapter: "中天云梯", type: "桥亭", altitudeM: 892, x: -1599.49, z: -5680.02 },
  { order: 14, id: "wudafusong", name: "五大夫松", s: 7077.475871, chapter: "中天云梯", type: "古树", altitudeM: 914, x: -1619.6, z: -5713.56 },
  { order: 15, id: "wangrensong", name: "望人松", s: 7197.691641, chapter: "中天云梯", type: "古树", altitudeM: 920, x: -1692.1, z: -5745.69 },
  { order: 16, id: "chaoyangdong", name: "朝阳洞", s: 7276.044775, chapter: "中天云梯", type: "洞穴", altitudeM: 1000, x: -1730.9, z: -5775.31 },
  { order: 17, id: "duisongshan", name: "对松山", s: 7721.935997, chapter: "中天云梯", type: "山岭", altitudeM: 1120, x: -1926.39, z: -6117.38 },
  { order: 18, id: "shibapan", name: "十八盘", s: 8090.27433, chapter: "中天云梯", type: "山道", altitudeM: 1228, x: -2146.23, z: -6391.49 },
  { order: 19, id: "shengxianfang", name: "升仙坊", s: 8375.040719, chapter: "中天云梯", type: "坊门", altitudeM: 1341, x: -2268.5, z: -6646.15 },
  { order: 20, id: "nantianmen", name: "南天门", s: 8523.388048, chapter: "中天云梯", type: "关隘", altitudeM: 1416, x: -2354.69, z: -6766.71 },
  { order: 21, id: "tianjie", name: "天街", s: 8812.926119, chapter: "岱顶天街", type: "街市", altitudeM: 1450, x: -2162.36, z: -6739.07 },
  { order: 22, id: "bixiaci", name: "碧霞祠", s: 9168.177224, chapter: "岱顶天街", type: "宫观", altitudeM: 1477, x: -1933.9, z: -6762.36 },
  { order: 23, id: "tangmoya", name: "唐摩崖", s: 9367.557725, chapter: "岱顶天街", type: "石刻", altitudeM: 1490, x: -1901.81, z: -6808.26 },
  { order: 24, id: "wuyueduzun", name: "五岳独尊", s: 9529.595913, chapter: "岱顶天街", type: "石刻", altitudeM: 1511, x: -1940.74, z: -6921.13 },
  { order: 25, id: "yuhuangding", name: "玉皇顶", s: 9601.518162, chapter: "岱顶天街", type: "山巅", altitudeM: 1532.7, x: -1898.45, z: -6941.68 },
  { order: 26, id: "riguanfeng", name: "日观峰·拱北石", s: 9887.018596, chapter: "岱顶天街", type: "山岭", altitudeM: 1534, x: -1697.66, z: -6826.87 },
])
