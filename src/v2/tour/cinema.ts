/**
 * Per-stop cinematic shot lists for the #/tour dwell sequences.
 *
 * Each list runs 俯瞰 (overhead) -> 推近 (push in) -> 穿门 / 入殿 (through the gate / inside)
 * and uses every camera of the stop's layout exactly once. The IDs below are validated
 * against public/v2/layout/<stopId>.json at runtime; if a mapped camera is missing the
 * list falls back to the stop's default cameras.
 */
export interface CinemaShot {
  camera: string
  /** Short on-screen shot role: 俯瞰 / 推近 / 穿门 / 入殿 / 登阶 / 细看 / 回望 / 远眺 */
  role: string
}

export const CLIMB_STOP_ID = 'shibapan'

export const CINEMA_SHOTS: Record<string, CinemaShot[]> = {
  daimiao: [
    { camera: 'iso', role: '俯瞰' },
    { camera: 'zhengyangmen', role: '推近' },
    { camera: 'yaocan', role: '穿门' },
    { camera: 'daimiaofang', role: '推近' },
    { camera: 'peitianmen', role: '穿门' },
    { camera: 'tiankuang', role: '推近' },
    { camera: 'tiankuang_3q', role: '推近' },
    { camera: 'tiankuang_close', role: '细看' },
    { camera: 'tiankuang_deity', role: '入殿' },
    { camera: 'tiankuang_deity_3q', role: '入殿' },
    { camera: 'interior', role: '入殿' },
    { camera: 'corridor', role: '细看' },
    { camera: 'hanbaiyuan', role: '细看' },
    { camera: 'bronze_pavilion', role: '细看' },
    { camera: 'houzai', role: '推近' },
    { camera: 'east_overview', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
  ],
  daizongfang: [
    { camera: 'aerial', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'detail', role: '细看' },
    { camera: 'north', role: '回望' },
  ],
  guandimiao: [
    { camera: 'aerial', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'gate', role: '穿门' },
    { camera: 'courtyard', role: '推近' },
    { camera: 'detail', role: '细看' },
  ],
  yitianmen: [
    { camera: 'aerial', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'detail', role: '细看' },
    { camera: 'tianjie', role: '穿门' },
  ],
  hongmengong: [
    { camera: 'overview', role: '俯瞰' },
    { camera: 'aerial', role: '俯瞰' },
    { camera: 'archways', role: '推近' },
    { camera: 'hero', role: '推近' },
    { camera: 'detail', role: '细看' },
    { camera: 'interior', role: '入殿' },
  ],
  wanxianlou: [
    { camera: 'aerial', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'detail', role: '穿门' },
    { camera: 'north', role: '回望' },
  ],
  doumugong: [
    { camera: 'overview', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'detail', role: '细看' },
    { camera: 'mainhall', role: '入殿' },
    { camera: 'northcourt', role: '回望' },
  ],
  jingshiyu: [
    { camera: 'valley', role: '俯瞰' },
    { camera: 'approach', role: '推近' },
    { camera: 'hero', role: '推近' },
    { camera: 'sutra', role: '细看' },
    { camera: 'pavilion', role: '细看' },
  ],
  hutian: [
    { camera: 'aerial', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'detail', role: '细看' },
    { camera: 'oblique', role: '推近' },
    { camera: 'yuanjun', role: '入殿' },
  ],
  huimaling: [
    { camera: 'lookback', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'arch_front', role: '穿门' },
    { camera: 'plaque', role: '细看' },
    { camera: 'poem', role: '细看' },
  ],
  zhongtianmen: [
    { camera: 'hero', role: '推近' },
    { camera: 'arch_front', role: '穿门' },
    { camera: 'plaque', role: '细看' },
    { camera: 'cableway', role: '远眺' },
    { camera: 'cien', role: '俯瞰' },
  ],
  kuaihuosanli: [
    { camera: 'overview', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'zhanyunjian', role: '细看' },
    { camera: 'yuyequan', role: '细看' },
    { camera: 'cliff', role: '细看' },
  ],
  yunbuqiao: [
    { camera: 'overview', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'bridge_detail', role: '细看' },
    { camera: 'zhuoquan', role: '细看' },
    { camera: 'waterfall', role: '远眺' },
  ],
  wudafusong: [
    { camera: 'overview', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'gate_detail', role: '穿门' },
    { camera: 'pines', role: '细看' },
    { camera: 'hall', role: '入殿' },
  ],
  wangrensong: [
    { camera: 'overview', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'arm_detail', role: '细看' },
    { camera: 'wide', role: '远眺' },
    { camera: 'path', role: '回望' },
  ],
  chaoyangdong: [
    { camera: 'overview', role: '俯瞰' },
    { camera: 'stele', role: '细看' },
    { camera: 'hero', role: '推近' },
    { camera: 'cave_front', role: '穿门' },
    { camera: 'interior', role: '入殿' },
  ],
  duisongshan: [
    { camera: 'overlook', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'hero_valley', role: '远眺' },
    { camera: 'pines', role: '细看' },
    { camera: 'inscriptions', role: '细看' },
  ],
  shibapan: [
    { camera: 'overview', role: '俯瞰' },
    { camera: 'kaishan', role: '登阶' },
    { camera: 'slow18', role: '登阶' },
    { camera: 'longmen', role: '登阶' },
    { camera: 'mid18', role: '登阶' },
    { camera: 'tianmen_yunti', role: '细看' },
    { camera: 'shengxianfang', role: '登阶' },
    { camera: 'shengxianfang_close', role: '登阶' },
    { camera: 'ruden_tianji', role: '细看' },
    { camera: 'tight18', role: '登阶' },
    { camera: 'nantianmen', role: '登阶' },
    { camera: 'nantianmen_close', role: '登阶' },
    { camera: 'lookback', role: '回望' },
    { camera: 'downlook', role: '回望' },
  ],
  shengxianfang: [
    { camera: 'lookback', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'detail_plaque', role: '细看' },
    { camera: 'detail_roof', role: '细看' },
    { camera: 'tianmen_yunti', role: '回望' },
  ],
  nantianmen: [
    { camera: 'overview', role: '俯瞰' },
    { camera: 'three_quarter', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'detail_plaque', role: '细看' },
    { camera: 'detail_mokongge', role: '细看' },
  ],
  tianjie: [
    { camera: 'aerial', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'fang', role: '细看' },
    { camera: 'street', role: '穿门' },
    { camera: 'sea', role: '远眺' },
  ],
  bixiaci: [
    { camera: 'aerial', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'shanmen', role: '穿门' },
    { camera: 'courtyard', role: '推近' },
    { camera: 'hall', role: '入殿' },
  ],
  tangmoya: [
    { camera: 'context', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'side', role: '远眺' },
    { camera: 'detail', role: '细看' },
    { camera: 'title', role: '细看' },
  ],
  wuyueduzun: [
    { camera: 'aerial', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'detail', role: '细看' },
    { camera: 'group', role: '推近' },
    { camera: 'clouds', role: '远眺' },
  ],
  yuhuangding: [
    { camera: 'panorama', role: '俯瞰' },
    { camera: 'approach', role: '推近' },
    { camera: 'gate', role: '穿门' },
    { camera: 'courtyard', role: '入殿' },
    { camera: 'hero', role: '推近' },
  ],
  riguanfeng: [
    { camera: 'overview', role: '俯瞰' },
    { camera: 'hero', role: '推近' },
    { camera: 'corridor', role: '细看' },
    { camera: 'detail', role: '细看' },
    { camera: 'sunrise', role: '远眺' },
  ],
}

/** Pick the shots for a stop, keeping only cameras the loaded layout actually provides. */
export function shotsForStop(stopId: string, stopCameras: string[], availableCameras: string[] | null): CinemaShot[] {
  const mapped = CINEMA_SHOTS[stopId]
  if (mapped && mapped.length > 0) {
    if (!availableCameras) return mapped
    const allowed = new Set(availableCameras)
    const filtered = mapped.filter((shot) => allowed.has(shot.camera))
    if (filtered.length >= Math.min(2, mapped.length)) return filtered
  }
  const fallback = stopCameras.length > 0 ? stopCameras : availableCameras ?? []
  return fallback.map((camera, index) => ({
    camera,
    role: index === 0 ? '俯瞰' : index === 1 ? '推近' : '细看',
  }))
}

/** A compact camera caption: the first clause of the layout camera name. */
export function shortCameraName(name: string | undefined): string {
  if (!name) return ''
  const head = name.split(' · ')[0]?.trim()
  return head || name
}
