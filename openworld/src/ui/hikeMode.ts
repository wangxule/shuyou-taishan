/**
 * W35 hike-merge — #/hike immersive shell controller (DOM + input), the old HikePhysicsShell
 * experience rebuilt on the openworld app: start intro, pointer-lock mouse look, WASD/arrows,
 * Shift run, Space jump, C/V view, R reset, Tab HUD, F fullscreen, Esc pause/settings with
 * FOV/sensitivity/head-bob and station deep-link picker, plus touch joystick + drag look.
 *
 * The controller never owns the world, save or settings: every value comes from the host
 * (openworld app) and every change goes back through the app's own settings/save paths.
 * Pure helpers live in hikeModel.ts / hikeHash.ts; the app wires this in app.ts.
 */
import { HIKE_UI_CSS } from './hikeUiCss.ts'
import { MAP_STATIONS, MAP_FULL_ROUTE_S_MAX, type MapStationRecord } from './mapData.ts'
import { safeLocalStorage } from '../core/settings.ts'
import {
  clampHikeFovDeg, clampHikeSensitivity, hikeFovDegFromSettings, hikeFovDegToRad,
  headingFromYaw, cardinalFromHeading, hikeStopContext, headBobOffset, altitudePercent, formatKm,
  HIKE_FOV_MIN_DEG, HIKE_FOV_MAX_DEG, HIKE_FOV_STEP_DEG, HIKE_SENSITIVITY_MIN, HIKE_SENSITIVITY_MAX,
  HIKE_SENSITIVITY_STEP, HIKE_ELEV_MIN, HIKE_ELEV_MAX, HIKE_CARDINALS,
} from './hikeModel.ts'
import { hikeHashForStop, type HikeHashRoute } from './hikeHash.ts'

export const HIKE_PREFS_STORAGE_KEY = 'shuyou-ts.hike.v1'

export interface HikePrefs { headBob: boolean }
export interface HikePrefsStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }

export function sanitizeHikePrefs(raw: unknown): HikePrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as { headBob?: unknown }
  return { headBob: r.headBob !== false }
}

export function loadHikePrefs(storage: HikePrefsStorage | null = safeLocalStorage()): HikePrefs {
  try {
    const raw = storage?.getItem(HIKE_PREFS_STORAGE_KEY)
    return raw ? sanitizeHikePrefs(JSON.parse(raw)) : { headBob: true }
  } catch { return { headBob: true } }
}

export function saveHikePrefs(prefs: HikePrefs, storage: HikePrefsStorage | null = safeLocalStorage()): void {
  try { storage?.setItem(HIKE_PREFS_STORAGE_KEY, JSON.stringify(sanitizeHikePrefs(prefs))) } catch { /* storage unavailable */ }
}

export type HikeCameraMode = 'first' | 'third'

/** Per-poll runtime snapshot the controller reads from the app (never owned by the controller). */
export interface HikeRuntimeSnapshot {
  screen: string
  ready: boolean
  s: number
  x: number
  y: number
  z: number
  speed: number
  grounded: boolean
  yaw: number
  cameraMode: HikeCameraMode
  fovRad: number
  sensitivity: number
  locked: boolean
  fullscreen: boolean
  /** W34: the full-route overview cine is active — the hike shell must yield all keys to it. */
  overviewActive?: boolean
}

/** Everything the controller is allowed to ask the openworld app to do. */
export interface HikeHost {
  snapshot(): HikeRuntimeSnapshot
  start(): void
  pause(): void
  resume(): void
  requestPointerLock(): void
  toggleFullscreen(): void
  setHudHidden(hidden: boolean): void
  setFovDeg(deg: number): void
  setSensitivity(value: number): void
  toggleView(): HikeCameraMode
  lookBy(deltaYaw: number, deltaPitch: number): void
  resetToStart(): void
  setStopHash(stopId: string): void
}

export interface HikeDebugInfo {
  active: boolean
  hash: string
  route: { stopId: string | null; source: string | null; invalidStop: string | null; invalidArea: string | null; sMeters: number | null; legacyRoute: boolean } | null
  screen: string
  started: boolean
  hudVisible: boolean
  locked: boolean
  fullscreen: boolean
  view: HikeCameraMode
  fovDeg: number
  sensitivity: number
  headBob: boolean
  bobOffset: number
  heading: number
  cardinal: string
  speedKmh: number
  grounded: boolean
  s: number
  sMax: number
  stopId: string | null
  nextStop: { id: string; name: string; order: number; s: number; remainingM: number; atStop: boolean } | null
  nearestStation: { id: string; name: string; distanceM: number } | null
  touch: { stickActive: boolean; runLock: boolean }
  overviewActive: boolean
  notice: string | null
  stationCount: number
}

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el || typeof el.tagName !== 'string') return false
  if (el.isContentEditable) return true
  const tag = el.tagName.toUpperCase()
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

/** Non-hike openworld hotkeys that are suppressed while the exclusive hike shell is playing. */
const HIKE_BLOCKED_PLAYING_CODES = new Set([
  'KeyG', 'KeyJ', 'KeyU', 'KeyP', 'KeyM', 'KeyL', 'KeyO', 'KeyH', 'KeyB', 'KeyT', 'KeyQ', 'KeyE', 'F3',
  'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5',
])

const HIKE_MARKUP = [
  '<div class="hike-look-layer" id="hike-look-layer" aria-hidden="true"></div>',
  '<div class="hike-vignette" aria-hidden="true"></div>',
  '<div class="hike-reticle" id="hike-reticle" aria-hidden="true"></div>',
  '<header class="hike-top" id="hike-top">',
  '  <div class="hike-brand"><span class="hike-brand__seal" aria-hidden="true">岱</span>',
  '    <div class="hike-brand__text"><strong>数游泰山</strong><span>十里御道 · 第一人称徒步</span></div></div>',
  '  <div class="hike-compass" id="hike-compass" aria-label="罗盘"><span class="hike-compass__arrow" id="hike-compass-arrow" aria-hidden="true">▲</span>',
  '    <span class="hike-compass__card" id="hike-compass-card">北</span><span class="hike-compass__deg" id="hike-compass-deg">000°</span></div>',
  '  <div class="hike-actions">',
  '    <button type="button" data-hike-action="hide-hud" title="隐藏界面（Tab）">隐藏<kbd>Tab</kbd></button>',
  '    <button type="button" data-hike-action="fullscreen" title="全屏（F）"><span data-hike-fullscreen-label>全屏</span><kbd>F</kbd></button>',
  '    <button type="button" data-hike-action="pause" title="暂停与设置（Esc）">暂停<kbd>Esc</kbd></button>',
  '  </div>',
  '</header>',
  '<aside class="hike-altimeter" id="hike-altimeter" aria-label="海拔">',
  '  <span class="hike-altimeter__label">海拔</span>',
  '  <div class="hike-altimeter__track"><span class="hike-altimeter__fill" id="hike-altimeter-fill"></span><i class="hike-altimeter__dot" id="hike-altimeter-dot"></i></div>',
  '  <span class="hike-altimeter__now" id="hike-altimeter-now">— m</span>',
  '  <span class="hike-altimeter__max">' + HIKE_ELEV_MAX + '</span><span class="hike-altimeter__min">' + HIKE_ELEV_MIN + '</span>',
  '</aside>',
  '<div class="hike-now" id="hike-now">',
  '  <p class="hike-hud__kicker" id="hike-now-kicker">第 01 站 · 岱庙</p>',
  '  <h2 id="hike-now-name">岱庙</h2>',
  '  <p class="hike-hud__meta" id="hike-now-meta">—</p>',
  '  <p class="hike-hud__meta2" id="hike-now-meta2">—</p>',
  '</div>',
  '<div class="hike-hints" aria-hidden="true">',
  '  <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 行走</span><span><kbd>Shift</kbd> 跑</span>',
  '  <span><kbd>Space</kbd> 跳</span><span><kbd>鼠标</kbd> 环视</span><span><kbd>C</kbd> 视角</span>',
  '  <span><kbd>R</kbd> 回起点</span><span><kbd>Tab</kbd> 隐藏</span><span><kbd>Esc</kbd> 暂停</span>',
  '</div>',
  '<div class="hike-rail" aria-hidden="true"><span class="hike-rail__fill" id="hike-rail-fill"></span>',
  '  <span id="hike-rail-ticks"></span><span class="hike-rail__here" id="hike-rail-here"></span></div>',
  '<div class="hike-touch" id="hike-touch" aria-label="触屏徒步控制">',
  '  <div class="hike-stick" id="hike-stick" role="group" aria-label="虚拟摇杆：前后左右行走">',
  '    <span class="hike-stick__ring" aria-hidden="true"></span><span class="hike-stick__knob" id="hike-stick-knob" aria-hidden="true"></span></div>',
  '  <div class="hike-touch__btns">',
  '    <button type="button" class="hike-tbtn" id="hike-run-btn" data-hike-action="run" aria-pressed="false">跑</button>',
  '    <button type="button" class="hike-tbtn" data-hike-action="jump">跳</button>',
  '    <button type="button" class="hike-tbtn" data-hike-action="view">视角</button>',
  '    <button type="button" class="hike-tbtn" data-hike-action="pause">暂停</button>',
  '  </div>',
  '</div>',
  '<div class="hike-hudpeek" id="hike-hudpeek" role="button" tabindex="0">界面已隐藏 · 按 <kbd>Tab</kbd> 显示</div>',
  '<div class="hike-toast" id="hike-toast" role="status" aria-live="polite"></div>',
  '<div class="hike-intro" id="hike-intro" role="dialog" aria-modal="true" aria-label="开始泰山自由行走">',
  '  <div class="hike-intro__inner">',
  '    <p class="hike-intro__eyebrow">数游泰山 · 泰山物理自由行走 · 第一人称</p>',
  '    <h1>泰山，<em>走进去。</em></h1>',
  '    <p class="hike-intro__lede">同一个泰山，同一条御道，同一份行囊。岱庙、红门、十八盘、南天门、日观峰——26 站，9.9 公里。WASD 自由行走，Shift 奔跑，Space 跃起，C 切换第三人称。</p>',
  '    <button type="button" class="hike-intro__start" id="hike-start-btn" data-hike-action="start"><span aria-hidden="true">▶</span><span id="hike-start-label">按 Enter 开始自由行走</span></button>',
  '    <ul class="hike-intro__keys">',
  '      <li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 行走</li><li><kbd>Shift</kbd> 奔跑</li><li><kbd>Space</kbd> 跳跃</li>',
  '      <li><kbd>鼠标</kbd> 点击画面锁定环视</li><li><kbd>C</kbd> 第一 / 第三人称</li><li><kbd>R</kbd> 回到起点</li><li><kbd>Esc</kbd> 暂停与设置</li>',
  '    </ul>',
  '    <p class="hike-intro__hint">开始后点击画面锁定鼠标 · <kbd>Tab</kbd> 隐藏界面 · <kbd>F</kbd> 全屏 · Esc 打开暂停 / 设置<br />触屏：左下摇杆行走，拖动画面环视，右下按钮奔跑 / 跳跃 / 视角 / 暂停。</p>',
  '    <div class="hike-intro__links"><a href="#/">回全山</a><a href="#/hike?stop=shibapan">直达十八盘</a><a href="#/hike?stop=riguanfeng">直达日观峰</a></div>',
  '  </div>',
  '</div>',
  '<div class="hike-pause" id="hike-pause" role="dialog" aria-modal="true" aria-label="暂停与设置">',
  '  <div class="hike-pause__panel">',
  '    <div class="hike-pause__head"><div><p class="hike-intro__eyebrow">PAUSED · 暂停</p><h2>山间小憩</h2></div>',
  '      <button type="button" class="hike-iconbtn" data-hike-action="resume" aria-label="继续徒步">✕</button></div>',
  '    <p class="hike-pause__where" id="hike-pause-where">—</p>',
  '    <div class="hike-pause__grid">',
  '      <label class="hike-set"><span>视野 FOV <output id="hike-fov-out" for="hike-fov">—</output></span>',
  '        <input id="hike-fov" type="range" min="' + HIKE_FOV_MIN_DEG + '" max="' + HIKE_FOV_MAX_DEG + '" step="' + HIKE_FOV_STEP_DEG + '" value="68" aria-label="视野 FOV" /></label>',
  '      <label class="hike-set"><span>鼠标灵敏度 <output id="hike-sensitivity-out" for="hike-sensitivity">—</output></span>',
  '        <input id="hike-sensitivity" type="range" min="' + HIKE_SENSITIVITY_MIN + '" max="' + HIKE_SENSITIVITY_MAX + '" step="' + HIKE_SENSITIVITY_STEP + '" value="1" aria-label="鼠标灵敏度" /></label>',
  '      <label class="hike-set hike-set--toggle"><span>行走头部轻晃 <output id="hike-headbob-out">开</output></span>',
  '        <input id="hike-headbob" type="checkbox" checked aria-label="行走头部轻晃" /></label>',
  '      <p class="hike-set"><span>与主世界共享设置 <output>FOV · 灵敏度 · 存档</output></span></p>',
  '    </div>',
  '    <div class="hike-pause__jump">',
  '      <label class="hike-set"><span>站点直达 <output>26 站</output></span>',
  '        <select id="hike-stop-select" aria-label="站点直达"><option value="">选一站，立即前往…</option></select></label>',
  '    </div>',
  '    <div class="hike-pause__row">',
  '      <button type="button" class="hike-pausepill" data-hike-action="fullscreen"><span data-hike-fullscreen-label>进入全屏</span> <kbd>F</kbd></button>',
  '      <button type="button" class="hike-pausepill" data-hike-action="reset">视线与起点回正 <kbd>R</kbd></button>',
  '      <button type="button" class="hike-pausepill" data-hike-action="view"><span id="hike-view-btn-label">切换第三人称</span> <kbd>C</kbd></button>',
  '    </div>',
  '    <div class="hike-pause__links"><a href="#/">回全山</a><a href="#/hike?stop=shibapan">直达十八盘</a><a href="#/hike?stop=riguanfeng">直达日观峰</a></div>',
  '    <div class="hike-pause__foot"><button type="button" class="hike-pause__resume" data-hike-action="resume">▶ 继续自由行走</button>',
  '      <span>Esc / Enter 继续 · 鼠标环视：点击画面重新锁定</span></div>',
  '  </div>',
  '</div>',
].join('')

export class HikeModeController {
  readonly host: HikeHost
  private readonly doc: Document
  private readonly win: Window
  private readonly storage: HikePrefsStorage | null
  private rootEl: HTMLElement | null = null
  private styleEl: HTMLElement | null = null
  private railTicks: HTMLElement[] = []
  private interval: number | null = null
  private readonly cleanups: Array<() => void> = []
  private active = false
  private started = false
  private route: HikeHashRoute | null = null
  private hudVisible = true
  private headBob = true
  private runLock = false
  private stickActive = false
  private stickMouseActive = false
  private stick = { x: 0, y: 0 }
  private syntheticHeld = new Set<string>()
  private notice: string | null = null
  private noticeTimer: number | null = null
  private lastSnapshot: HikeRuntimeSnapshot | null = null
  private lastBobOffset = 0
  private drag: { pointerId: number; x: number; y: number; moved: number; pointerType: string } | null = null
  private lastPointerType = 'mouse'

  constructor(options: { host: HikeHost; doc?: Document; win?: Window; storage?: HikePrefsStorage | null }) {
    this.host = options.host
    this.doc = options.doc ?? document
    this.win = options.win ?? window
    this.storage = options.storage === undefined ? safeLocalStorage() : options.storage
  }

  get isActive(): boolean { return this.active }
  get currentRoute(): HikeHashRoute | null { return this.route }
  get headBobEnabled(): boolean { return this.headBob }

  private el<T extends HTMLElement = HTMLElement>(id: string): T {
    return this.doc.getElementById(id) as T
  }

  mount(): void {
    if (this.rootEl) return
    const doc = this.doc
    if (!doc.getElementById('hike-ui-style')) {
      const style = doc.createElement('style')
      style.id = 'hike-ui-style'
      style.textContent = HIKE_UI_CSS
      doc.head.appendChild(style)
      this.styleEl = style
    }
    const root = doc.createElement('div')
    root.id = 'hike-root'
    root.className = 'hike-root is-hidden'
    root.setAttribute('data-hike-mode', 'hike')
    root.setAttribute('data-hike-started', '0')
    root.setAttribute('data-hike-hud', '1')
    root.setAttribute('data-hike-menu', '0')
    root.setAttribute('data-hike-locked', '0')
    root.setAttribute('data-hike-fullscreen', '0')
    root.setAttribute('data-hike-view', 'first')
    root.setAttribute('data-hike-fov', '68')
    root.setAttribute('data-hike-sensitivity', '1.00')
    root.setAttribute('data-hike-bob', '1')
    root.setAttribute('data-hike-heading', '0')
    root.innerHTML = HIKE_MARKUP
    ;(doc.getElementById('stage') ?? doc.body).appendChild(root)
    this.rootEl = root

    // 26 station ticks on the bottom rail (positions = station.s / sMax).
    const ticksHost = this.el('hike-rail-ticks')
    this.railTicks = MAP_STATIONS.map((st) => {
      const tick = doc.createElement('span')
      tick.className = 'hike-rail__tick'
      tick.dataset.stopId = st.id
      tick.style.left = (MAP_FULL_ROUTE_S_MAX > 0 ? (st.s / MAP_FULL_ROUTE_S_MAX) * 100 : 0).toFixed(3) + '%'
      ticksHost.appendChild(tick)
      return tick
    })

    // Station deep-link picker (same 26 stations as the openworld map).
    const select = this.el<HTMLSelectElement>('hike-stop-select')
    for (const st of MAP_STATIONS) {
      const opt = doc.createElement('option')
      opt.value = st.id
      opt.textContent = String(st.order).padStart(2, '0') + ' · ' + st.name + ' — ' + (st.s / 1000).toFixed(2) + ' km · ' + Math.round(st.altitudeM) + ' m'
      select.appendChild(opt)
    }

    this.bindEvents(root)
    this.interval = this.win.setInterval(() => this.refresh(), 100)
    this.refresh();
  }

  dispose(): void {
    this.leave()
    if (this.interval != null) { this.win.clearInterval(this.interval); this.interval = null }
    for (const off of this.cleanups) off()
    this.cleanups.length = 0
    this.rootEl?.remove()
    this.rootEl = null
    this.styleEl?.remove()
    this.styleEl = null
  }

  // ---------------------------------------------------------------- route lifecycle

  /** Called by the app hash router for every #/hike route (boot, hashchange, stop change). */
  enter(route: HikeHashRoute): void {
    if (!this.rootEl) this.mount()
    const first = !this.active
    this.active = true
    this.route = route
    this.rootEl?.classList.remove('is-hidden')
    this.doc.body.classList.add('hike-mode')
    if (first) {
      this.hudVisible = true
      this.headBob = loadHikePrefs(this.storage).headBob
      this.runLock = false
      this.releaseSyntheticKeys()
      this.resetStick()
      this.host.setHudHidden(false)
      this.el('hike-run-btn')?.setAttribute('aria-pressed', 'false')
    }
    if (route.invalidStop) this.say('未找到站点：' + route.invalidStop + ' · 已留在当前位置', 3200)
    else if (route.invalidArea) this.say('未找到区域：' + route.invalidArea, 2800)
    this.refresh()
  }

  /** Called by the app hash router when the hash leaves #/hike. */
  leave(): void {
    if (!this.active) return
    this.active = false
    this.route = null
    this.drag = null
    this.releaseSyntheticKeys()
    this.resetStick()
    this.runLock = false
    this.el('hike-run-btn')?.setAttribute('aria-pressed', 'false')
    this.hudVisible = true
    this.host.setHudHidden(false)
    this.doc.body.classList.remove('hike-mode')
    this.rootEl?.classList.add('is-hidden')
    this.lastBobOffset = 0
    this.refresh()
  }

  // ---------------------------------------------------------------- HUD paint

  refresh(): void {
    if (!this.active || !this.rootEl) return
    let snap: HikeRuntimeSnapshot
    try { snap = this.host.snapshot() } catch { return }
    this.lastSnapshot = snap
    const root = this.rootEl
    const started = snap.screen !== 'title' && snap.screen !== 'loading' && snap.screen !== 'boot'
    const menu = snap.screen === 'paused'
    this.started = started
    const heading = headingFromYaw(snap.yaw)
    const headingRound = Math.round(heading) % 360
    const cardinal = cardinalFromHeading(heading)
    const fovDeg = Math.round((snap.fovRad * 180) / Math.PI)
    const ctx = hikeStopContext(snap.s, MAP_STATIONS)

    root.dataset.hikeReady = snap.ready ? '1' : '0'
    root.dataset.hikeStarted = started ? '1' : '0'
    root.dataset.hikeHud = this.hudVisible ? '1' : '0'
    root.dataset.hikeMenu = menu ? '1' : '0'
    root.dataset.hikeLocked = snap.locked ? '1' : '0'
    root.dataset.hikeFullscreen = snap.fullscreen ? '1' : '0'
    root.dataset.hikeView = snap.cameraMode
    root.dataset.hikeFov = String(fovDeg)
    root.dataset.hikeSensitivity = snap.sensitivity.toFixed(2)
    root.dataset.hikeBob = this.headBob ? '1' : '0'
    root.dataset.hikeHeading = String(headingRound)
    root.dataset.hikeSpeed = snap.speed.toFixed(1)
    root.dataset.hikeS = snap.s.toFixed(2)
    root.dataset.hikeStop = this.route?.stopId ?? ''

    if (snap.screen !== 'playing') this.releaseSyntheticKeys()
    if (snap.screen === 'playing' && this.runLock && !this.syntheticHeld.has('ShiftLeft')) {
      this.setSyntheticKey('ShiftLeft', true)
    }

    // compass
    const arrow = this.el('hike-compass-arrow')
    if (arrow) arrow.style.transform = 'rotate(' + heading.toFixed(0) + 'deg)'
    const card = this.el('hike-compass-card')
    if (card) card.textContent = cardinal
    const deg = this.el('hike-compass-deg')
    if (deg) deg.textContent = String(headingRound).padStart(3, '0') + '°'
    this.el('hike-compass')?.setAttribute('aria-label', '罗盘：' + cardinal + ' ' + headingRound + ' 度')

    // altimeter (snapshot.y is the feet elevation = legacy hud.y)
    const elev = Math.round(snap.y)
    const altPct = altitudePercent(snap.y)
    this.el('hike-altimeter-fill').style.height = altPct.toFixed(1) + '%'
    this.el('hike-altimeter-dot').style.bottom = 'calc(' + altPct.toFixed(1) + '% - 4px)'
    this.el('hike-altimeter-now').textContent = elev + ' m'
    this.el('hike-altimeter')?.setAttribute('aria-label', '海拔 ' + elev + ' 米')

    // now / next station
    if (ctx.next) {
      const st = ctx.next
      this.el('hike-now-kicker').textContent = '第 ' + String(st.order).padStart(2, '0') + ' 站 · ' + (st.chapter ?? '泰山御道') + (ctx.atStop ? ' · 已到站' : '')
      this.el('hike-now-name').textContent = st.name
      this.el('hike-now-meta').textContent = (ctx.atStop ? '已到站' : '还有 ' + Math.round(ctx.nextRemainingM) + ' m') + ' · 海拔 ' + elev + ' m · ' + formatKm(snap.s, MAP_FULL_ROUTE_S_MAX)
    }
    this.el('hike-now-meta2').textContent = '步速 ' + (snap.speed * 3.6).toFixed(1) + ' km/h · ' + (snap.grounded ? '落地' : '腾空') + ' · ' + (snap.cameraMode === 'third' ? '第三人称' : '第一人称') + ' · s ' + Math.round(snap.s) + ' / ' + Math.round(MAP_FULL_ROUTE_S_MAX) + ' m'

    // rail
    const pct = MAP_FULL_ROUTE_S_MAX > 0 ? Math.max(0, Math.min(100, (snap.s / MAP_FULL_ROUTE_S_MAX) * 100)) : 0
    this.el('hike-rail-fill').style.width = pct.toFixed(2) + '%'
    this.el('hike-rail-here').style.left = pct.toFixed(2) + '%'
    for (const tick of this.railTicks) tick.classList.toggle('is-next', !!ctx.next && tick.dataset.stopId === ctx.next.id)

    // pause-menu readout
    const where = this.el('hike-pause-where')
    if (where) {
      const bits: string[] = []
      if (ctx.next) bits.push('第 ' + String(ctx.next.order).padStart(2, '0') + ' 站 · ' + ctx.next.name)
      bits.push('海拔 ' + elev + ' m', (snap.speed * 3.6).toFixed(1) + ' km/h', snap.grounded ? '落地' : '腾空', snap.cameraMode === 'third' ? '第三人称' : '第一人称')
      if (ctx.nearest) bits.push('最近 ' + ctx.nearest.name + ' ' + Math.round(ctx.nearestDistM) + ' m')
      where.textContent = bits.join(' · ')
    }

    // form controls: sync only while the menu is visible so active drags are never fought
    if (menu) {
      const fovInput = this.el<HTMLInputElement>('hike-fov')
      if (fovInput && this.doc.activeElement !== fovInput) fovInput.value = String(clampHikeFovDeg(fovDeg))
      this.el('hike-fov-out').textContent = clampHikeFovDeg(fovDeg) + '°'
      const sensInput = this.el<HTMLInputElement>('hike-sensitivity')
      if (sensInput && this.doc.activeElement !== sensInput) sensInput.value = String(clampHikeSensitivity(snap.sensitivity))
      this.el('hike-sensitivity-out').textContent = snap.sensitivity.toFixed(2) + '×'
      const bob = this.el<HTMLInputElement>('hike-headbob')
      if (bob) bob.checked = this.headBob
      this.el('hike-headbob-out').textContent = this.headBob ? '开' : '关'
    }

    const isFull = snap.fullscreen
    for (const label of Array.from(this.rootEl.querySelectorAll<HTMLElement>('[data-hike-fullscreen-label]'))) {
      label.textContent = label.closest('.hike-pausepill') ? (isFull ? '退出全屏' : '进入全屏') : (isFull ? '退出全屏' : '全屏')
    }
    this.el('hike-view-btn-label').textContent = snap.cameraMode === 'third' ? '切回第一人称' : '切换第三人称'
    this.el('hike-start-label').textContent = snap.ready ? '按 Enter 开始自由行走' : '正在铺开泰山与御道…'
    this.el<HTMLButtonElement>('hike-start-btn').disabled = !snap.ready

    // reset the stick when not playing (pause/leave clears the input set) — except while its pointer is held
    if (snap.screen !== 'playing' && this.stickActive) this.resetStick();
  }

  /** App frame() calls this after updateCameraFromState: adds the legacy eye bob (first person only). */
  applyHeadBob(camera: { position: { y: number } }, playing: boolean, cameraMode: HikeCameraMode, s: number, speed: number, grounded: boolean): number {
    this.lastBobOffset = 0
    if (!this.active || !this.headBob || !playing || cameraMode !== 'first') return 0
    const offset = headBobOffset(s, speed, grounded, true)
    if (offset !== 0) camera.position.y += offset
    this.lastBobOffset = offset
    return offset
  }

  debug(): HikeDebugInfo {
    const snap = this.lastSnapshot ?? this.host.snapshot()
    const heading = headingFromYaw(snap.yaw)
    const ctx = hikeStopContext(snap.s, MAP_STATIONS)
    const fovDeg = Math.round((snap.fovRad * 180) / Math.PI)
    return {
      active: this.active,
      hash: this.doc.location?.hash ?? '',
      route: this.route ? { stopId: this.route.stopId, source: this.route.source, invalidStop: this.route.invalidStop, invalidArea: this.route.invalidArea, sMeters: this.route.sMeters, legacyRoute: this.route.legacyRoute } : null,
      screen: snap.screen,
      started: this.started,
      hudVisible: this.hudVisible,
      locked: snap.locked,
      fullscreen: snap.fullscreen,
      view: snap.cameraMode,
      fovDeg,
      sensitivity: snap.sensitivity,
      headBob: this.headBob,
      bobOffset: this.lastBobOffset,
      heading,
      cardinal: cardinalFromHeading(heading),
      speedKmh: snap.speed * 3.6,
      grounded: snap.grounded,
      s: snap.s,
      sMax: MAP_FULL_ROUTE_S_MAX,
      stopId: this.route?.stopId ?? null,
      nextStop: ctx.next ? { id: ctx.next.id, name: ctx.next.name, order: ctx.next.order, s: ctx.next.s, remainingM: ctx.nextRemainingM, atStop: ctx.atStop } : null,
      nearestStation: ctx.nearest ? { id: ctx.nearest.id, name: ctx.nearest.name, distanceM: ctx.nearestDistM } : null,
      touch: { stickActive: this.stickActive, runLock: this.runLock },
      overviewActive: !!snap.overviewActive,
      notice: this.notice,
      stationCount: MAP_STATIONS.length,
    }
  }

  // ---------------------------------------------------------------- actions

  private startHike(): void {
    const snap = this.host.snapshot()
    if (!snap.ready) return
    if (snap.screen === 'title') this.host.start()
    else if (snap.screen === 'paused') this.host.resume()
    this.refresh()
  }
  private pauseHike(): void { if (this.host.snapshot().screen === 'playing') this.host.pause(); this.refresh() }
  private resumeHike(): void { if (this.host.snapshot().screen === 'paused') this.host.resume(); this.refresh() }
  private toggleHud(): void {
    this.hudVisible = !this.hudVisible
    this.host.setHudHidden(!this.hudVisible)
    this.refresh()
  }
  private toggleFullscreen(): void { this.host.toggleFullscreen() }
  private toggleView(): void {
    const mode = this.host.toggleView()
    this.say(mode === 'third' ? '第三人称 · 回望身影' : '第一人称 · 身临其境')
    this.refresh()
  }
  private resetHike(): void { this.host.resetToStart(); this.say('已回到起点') ; this.refresh() }
  private selectStop(stopId: string): void {
    if (!stopId) return
    this.hudVisible = true
    this.host.setHudHidden(false)
    this.host.setStopHash(stopId)
    if (this.host.snapshot().screen === 'paused') this.host.resume()
    this.refresh()
  }
  private toggleRunLock(): void {
    this.runLock = !this.runLock
    this.el('hike-run-btn')?.setAttribute('aria-pressed', this.runLock ? 'true' : 'false')
    if (this.runLock) this.setSyntheticKey('ShiftLeft', true)
    else this.setSyntheticKey('ShiftLeft', false)
    this.refresh()
  }

  say(message: string, ms = 2200): void {
    this.notice = message
    const el = this.rootEl ? this.el('hike-toast') : null
    if (el) { el.textContent = message; el.classList.add('is-visible') }
    if (this.noticeTimer != null) this.win.clearTimeout(this.noticeTimer)
    this.noticeTimer = this.win.setTimeout(() => { this.notice = null; el?.classList.remove('is-visible'); this.noticeTimer = null }, ms)
  }

  // ---------------------------------------------------------------- synthetic keys (touch)

  private dispatchKey(code: string, down: boolean): void {
    try {
      this.win.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true, cancelable: true }))
    } catch { /* non-DOM environment */ }
  }
  private setSyntheticKey(code: string, down: boolean): void {
    const held = this.syntheticHeld.has(code)
    if (down && !held) { this.syntheticHeld.add(code); this.dispatchKey(code, true) }
    else if (!down && held) { this.syntheticHeld.delete(code); this.dispatchKey(code, false) }
  }
  private releaseSyntheticKeys(): void {
    for (const code of Array.from(this.syntheticHeld)) this.dispatchKey(code, false)
    this.syntheticHeld.clear()
  }

  private resetStick(): void {
    this.stickActive = false
    this.stick = { x: 0, y: 0 }
    const stickEl = this.rootEl ? this.el('hike-stick') : null
    stickEl?.classList.remove('is-active')
    const knob = this.rootEl ? this.el('hike-stick-knob') : null
    if (knob) knob.style.transform = 'translate(0px, 0px)'
    for (const code of ['KeyW', 'KeyS', 'KeyA', 'KeyD']) this.setSyntheticKey(code, false)
  }

  private updateStick(clientX: number, clientY: number): void {
    if (!this.rootEl) return
    const el = this.el('hike-stick')
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0) return
    let dx = clientX - (rect.left + rect.width / 2)
    let dy = clientY - (rect.top + rect.height / 2)
    const max = rect.width * 0.32
    const len = Math.hypot(dx, dy)
    if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max }
    this.stick = { x: dx, y: dy }
    const knob = this.el('hike-stick-knob')
    if (knob) knob.style.transform = 'translate(' + dx.toFixed(1) + 'px, ' + dy.toFixed(1) + 'px)'
    const threshold = max * 0.22
    this.setSyntheticKey('KeyW', dy < -threshold)
    this.setSyntheticKey('KeyS', dy > threshold)
    this.setSyntheticKey('KeyA', dx < -threshold)
    this.setSyntheticKey('KeyD', dx > threshold)
  }

  // ---------------------------------------------------------------- DOM events

  private bindEvents(root: HTMLElement): void {
    const on = <K extends keyof HTMLElementEventMap>(target: EventTarget, type: K | string, fn: EventListener, opts?: AddEventListenerOptions): void => {
      target.addEventListener(type, fn, opts)
      this.cleanups.push(() => target.removeEventListener(type, fn, opts))
    }

    // delegated button actions
    on(root, 'click', ((event: Event) => {
      const target = event.target as HTMLElement | null
      const btn = target?.closest?.('[data-hike-action]') as HTMLElement | null
      if (!btn) return
      event.stopPropagation()
      const action = btn.dataset.hikeAction
      if (action === 'start') this.startHike()
      else if (action === 'pause') this.pauseHike()
      else if (action === 'resume') this.resumeHike()
      else if (action === 'hide-hud') this.toggleHud()
      else if (action === 'fullscreen') this.toggleFullscreen()
      else if (action === 'view') this.toggleView()
      else if (action === 'jump') { this.dispatchKey('Space', true); this.dispatchKey('Space', false) }
      else if (action === 'run') this.toggleRunLock()
      else if (action === 'reset') this.resetHike()
    }) as EventListener)

    // hudpeek: tap/click reveals the HUD again (touch-friendly Tab)
    on(this.el('hike-hudpeek'), 'click', () => { if (!this.hudVisible) this.toggleHud() })

    // sliders & toggle (shared settings + local head-bob pref)
    on(this.el('hike-fov'), 'input', ((event: Event) => {
      const v = clampHikeFovDeg(Number((event.target as HTMLInputElement).value))
      this.el('hike-fov-out').textContent = v + '°'
      this.host.setFovDeg(v)
    }) as EventListener)
    on(this.el('hike-sensitivity'), 'input', ((event: Event) => {
      const v = clampHikeSensitivity(Number((event.target as HTMLInputElement).value))
      this.el('hike-sensitivity-out').textContent = v.toFixed(2) + '×'
      this.host.setSensitivity(v)
    }) as EventListener)
    on(this.el('hike-headbob'), 'change', ((event: Event) => {
      this.headBob = (event.target as HTMLInputElement).checked
      saveHikePrefs({ headBob: this.headBob }, this.storage)
      this.el('hike-headbob-out').textContent = this.headBob ? '开' : '关'
      this.refresh()
    }) as EventListener)
    on(this.el('hike-stop-select'), 'change', ((event: Event) => {
      const select = event.target as HTMLSelectElement
      const id = select.value
      select.value = ''
      if (id) this.selectStop(id)
    }) as EventListener)

    // look layer: pointer-lock on click; drag-look when unlocked (touch + mouse fallback)
    const look = this.el('hike-look-layer')
    on(look, 'pointerdown', ((event: PointerEvent) => {
      this.lastPointerType = event.pointerType || 'mouse'
      const snap = this.lastSnapshot ?? this.host.snapshot()
      // Touch drag-look must stay available even if a browser granted a pointer lock to a touch tap.
      const pointerType = event.pointerType || 'mouse'
      if (snap.screen !== 'playing') return
      if (snap.locked && pointerType !== 'touch') return
      if (pointerType === 'mouse' && event.button !== 0) return
      this.drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, moved: 0, pointerType }
      try { look.setPointerCapture(event.pointerId) } catch { /* best effort */ }
    }) as EventListener)
    on(look, 'pointermove', ((event: PointerEvent) => {
      const d = this.drag
      if (!d || d.pointerId !== event.pointerId) return
      const dx = event.clientX - d.x
      const dy = event.clientY - d.y
      d.x = event.clientX; d.y = event.clientY; d.moved += Math.abs(dx) + Math.abs(dy)
      if (!dx && !dy) return
      const snap = this.lastSnapshot ?? this.host.snapshot()
      const k = snap.sensitivity
      const touch = d.pointerType === 'touch'
      this.host.lookBy(-dx * (touch ? 0.0026 : 0.0034) * k, -dy * (touch ? 0.0022 : 0.0026) * k)
    }) as EventListener)
    const endDrag = (event: PointerEvent): void => {
      const d = this.drag
      if (!d || d.pointerId !== event.pointerId) return
      this.drag = null
      try { look.releasePointerCapture(event.pointerId) } catch { /* best effort */ }
    }
    on(look, 'pointerup', endDrag as EventListener)
    on(look, 'pointercancel', endDrag as EventListener)
    on(look, 'click', ((event: MouseEvent) => {
      const snap = this.lastSnapshot ?? this.host.snapshot()
      if (snap.screen !== 'playing' || snap.locked) return
      if (this.lastPointerType === 'touch') return
      this.host.requestPointerLock()
    }) as EventListener)

    // touch joystick
    const stick = this.el('hike-stick')
    on(stick, 'pointerdown', ((event: PointerEvent) => {
      const snap = this.lastSnapshot ?? this.host.snapshot()
      if (snap.screen !== 'playing') return
      event.stopPropagation(); event.preventDefault()
      try { stick.setPointerCapture(event.pointerId) } catch { /* best effort */ }
      this.stickActive = true
      stick.classList.add('is-active')
      this.updateStick(event.clientX, event.clientY)
    }) as EventListener)
    on(stick, 'pointermove', ((event: PointerEvent) => {
      if (!this.stickActive) return
      event.stopPropagation()
      this.updateStick(event.clientX, event.clientY)
    }) as EventListener)
    const endStick = (): void => { this.stickActive = false; this.resetStick() }
    on(stick, 'pointerup', endStick as EventListener)
    on(stick, 'pointercancel', endStick as EventListener)
    on(stick, 'lostpointercapture', endStick as EventListener)

    // keyboard: capture phase so the openworld DesktopInput never double-handles hike keys
    on(this.win, 'keydown', this.handleKeyDown as EventListener, { capture: true })
  }

  private consume(event: KeyboardEvent): void {
    event.preventDefault()
    event.stopImmediatePropagation()
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.active) return
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const code = event.code
    let snap: HikeRuntimeSnapshot
    try { snap = this.lastSnapshot ?? this.host.snapshot() } catch { return }
    // W34 泰山全景飞览 owns the keyboard while active: Escape/Enter/Space belong to the cine.
    if (snap.overviewActive || this.doc.body.classList.contains('overview-cine-active')) return
    const typing = isTypingTarget(event.target)
    const playing = snap.screen === 'playing'
    const paused = snap.screen === 'paused'
    const title = snap.screen === 'title'

    if (code === 'Tab') {
      if (typing) return
      if (!this.started) return
      this.consume(event)
      this.toggleHud()
      return
    }
    if (code === 'Escape') {
      if (paused) { this.consume(event); this.resumeHike(); return }
      if (playing) { this.consume(event); this.pauseHike(); return }
      return // dialogue / photo / map etc. keep their own Escape handling
    }
    if (code === 'KeyF') { this.consume(event); this.toggleFullscreen(); return }
    if (typing) return
    if (code === 'Enter' || code === 'NumpadEnter') {
      if (event.repeat) return
      if (title) { this.consume(event); this.startHike(); return }
      if (paused) { this.consume(event); this.resumeHike(); return }
      if (playing) { this.consume(event); if (this.menuOpenHint()) this.resumeHike(); return }
      return
    }
    if (!playing) return
    if (event.repeat) { if (HIKE_BLOCKED_PLAYING_CODES.has(code) || code === 'KeyV' || code === 'KeyC' || code === 'KeyR') this.consume(event); return }
    if (code === 'KeyC' || code === 'KeyV') { this.consume(event); this.toggleView(); return }
    if (code === 'KeyR') { this.consume(event); this.resetHike(); return }
    if (HIKE_BLOCKED_PLAYING_CODES.has(code)) { this.consume(event); return }
  }

  private menuOpenHint(): boolean { return this.lastSnapshot?.screen === 'paused' }
}
