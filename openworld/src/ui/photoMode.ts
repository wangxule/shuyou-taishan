/**
 * C photo mode (task-66) — pure PhotoController + DOM overlay PhotoModeUi.
 *
 * Photo mode is a GameRoot screen ('photo'): the app transitions playing -> photo,
 * hides the HUD (body.photo-mode), releases pointer lock and drives the FreeCamera
 * from this controller (drag / arrow-key look, wheel zoom, small WASD dolly,
 * R reset, Enter capture). The screenshot is a real canvas.toDataURL('image/png')
 * taken right after scene.render(); shots are kept in memory with metadata.
 *
 * PhotoController has no DOM dependency (unit-testable in Node); PhotoModeUi only
 * builds DOM lazily inside mount()/show(). No state lives in the DOM.
 */

export interface PhotoVector3 { x: number; y: number; z: number }

export interface PhotoShot {
  id: number
  dataUrl: string
  width: number
  height: number
  /** Approximate decoded PNG byte size (from the base64 payload). */
  bytes: number
  takenAt: number
  yaw: number
  pitch: number
  fov: number
  fileName: string
}

export type PhotoShotMeta = Omit<PhotoShot, 'dataUrl'>

export interface PhotoView {
  active: boolean
  yaw: number
  pitch: number
  fov: number
  /** Relative zoom versus the view the photo session was entered with (1 = not zoomed). */
  zoom: number
  anchor: PhotoVector3
  position: PhotoVector3
  shots: number
  lastShot: PhotoShotMeta | null
}

export interface PhotoEnterSeed {
  yaw: number
  pitch: number
  fov: number
  position: PhotoVector3
}

export const PHOTO_FOV_MIN = 0.35
export const PHOTO_FOV_MAX = 1.45
export const PHOTO_PITCH_LIMIT = 1.35
/** Horizontal dolly range around the entry anchor (metres). */
export const PHOTO_MOVE_RADIUS = 4
/** Vertical dolly range around the entry anchor (metres). */
export const PHOTO_MOVE_VERTICAL = 1.5
export const PHOTO_MAX_SHOTS = 12
export const PHOTO_LOOK_SENSITIVITY = 0.0028
/** Wheel deltaY -> fov factor: negative deltaY (wheel up) narrows the fov (zoom in). */
export const PHOTO_ZOOM_RATE = 0.0012
export const PHOTO_ARROW_YAW = 0.06
export const PHOTO_ARROW_PITCH = 0.045
export const PHOTO_DOLLY_STEP = 0.5
export const PHOTO_STRAFE_STEP = 0.4

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))
const finite = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)

export function clampPhotoFov(fov: number): number { return clamp(finite(fov, 1.18), PHOTO_FOV_MIN, PHOTO_FOV_MAX) }
export function clampPhotoPitch(pitch: number): number { return clamp(finite(pitch, 0), -PHOTO_PITCH_LIMIT, PHOTO_PITCH_LIMIT) }

export function roundPhotoNumber(v: number, digits = 3): number {
  const n = Math.pow(10, digits)
  return Math.round(v * n) / n
}

/** Real canvas data URLs only (png/jpeg/webp, non-trivial payload). */
export function isPhotoDataUrl(value: unknown): value is string {
  return typeof value === 'string'
    && /^data:image\/(png|jpeg|webp);base64,/.test(value)
    && value.length > 64
}

export function photoShotFilename(id: number, takenAt = Date.now()): string {
  return 'shuyou-taishan-photo-' + String(Math.max(1, Math.floor(finite(id, 1)))).padStart(3, '0') + '-' + Math.floor(finite(takenAt, 0)) + '.png'
}

export function photoShotMeta(shot: PhotoShot): PhotoShotMeta {
  const { dataUrl: _dataUrl, ...meta } = shot
  return meta
}

export function photoShotBytes(dataUrl: string): number {
  const i = dataUrl.indexOf(',')
  return i < 0 ? 0 : Math.max(0, Math.round((dataUrl.length - i - 1) * 3 / 4))
}

function toVec(v: Partial<PhotoVector3> | null | undefined): PhotoVector3 {
  return { x: finite(v?.x, 0), y: finite(v?.y, 0), z: finite(v?.z, 0) }
}

/**
 * Pure photo view model: look / zoom / dolly / shots. Does not touch the camera
 * or the DOM; the app applies view() to the FreeCamera and captures the canvas.
 */
export class PhotoController {
  private _active = false
  private _yaw = 0
  private _pitch = 0
  private _fov = 1.18
  private _baseFov = 1.18
  private _anchor: PhotoVector3 = { x: 0, y: 0, z: 0 }
  private _position: PhotoVector3 = { x: 0, y: 0, z: 0 }
  private _seed: PhotoEnterSeed | null = null
  private _shots: PhotoShot[] = []
  private _nextId = 1

  get active(): boolean { return this._active }
  get shots(): readonly PhotoShot[] { return this._shots }
  get lastShot(): PhotoShot | null { return this._shots[this._shots.length - 1] ?? null }

  /** Enter photo framing seeded from the current camera (yaw/pitch/fov/position). */
  enter(seed: PhotoEnterSeed): PhotoView {
    const pos = toVec(seed.position)
    this._active = true
    this._yaw = finite(seed.yaw, 0)
    this._pitch = clampPhotoPitch(seed.pitch)
    this._fov = clampPhotoFov(seed.fov)
    this._baseFov = this._fov
    this._anchor = { ...pos }
    this._position = { ...pos }
    this._seed = { yaw: this._yaw, pitch: this._pitch, fov: this._fov, position: { ...pos } }
    return this.view()
  }

  exit(): boolean {
    if (!this._active) return false
    this._active = false
    return true
  }

  /** Drag-look: same sign convention as DesktopInput (mouse right → look right). */
  look(dx: number, dy: number): void {
    if (!this._active) return
    this._yaw -= finite(dx, 0) * PHOTO_LOOK_SENSITIVITY
    this._pitch = clampPhotoPitch(this._pitch - finite(dy, 0) * PHOTO_LOOK_SENSITIVITY)
  }

  setView(yaw: number, pitch: number): void {
    if (typeof yaw !== 'number' || !Number.isFinite(yaw)) return
    this._yaw = yaw
    this._pitch = clampPhotoPitch(pitch)
  }

  nudgeYaw(delta: number): void { this.setView(this._yaw + finite(delta, 0), this._pitch) }
  nudgePitch(delta: number): void { this.setView(this._yaw, this._pitch + finite(delta, 0)) }

  setFov(fov: number): number {
    this._fov = clampPhotoFov(fov)
    return this._fov
  }

  /** Wheel zoom: negative deltaY zooms in (narrower fov). Returns the new fov. */
  zoomBy(deltaY: number): number {
    const d = finite(deltaY, 0)
    this._fov = clampPhotoFov(this._fov * Math.exp(d * PHOTO_ZOOM_RATE))
    return this._fov
  }

  /**
   * Small free-camera dolly around the entry anchor: forward = along the horizontal
   * look direction, strafe = along camera right. Horizontal offset is clamped to
   * PHOTO_MOVE_RADIUS and y stays within ±PHOTO_MOVE_VERTICAL of the anchor.
   */
  dolly(forward: number, strafe: number): void {
    if (!this._active) return
    const f = finite(forward, 0)
    const s = finite(strafe, 0)
    const sin = Math.sin(this._yaw)
    const cos = Math.cos(this._yaw)
    // forward = (sin yaw, 0, cos yaw); right = (-cos yaw, 0, sin yaw)
    let dx = this._position.x - this._anchor.x + sin * f + -cos * s
    let dz = this._position.z - this._anchor.z + cos * f + sin * s
    const dist = Math.hypot(dx, dz)
    if (dist > PHOTO_MOVE_RADIUS) {
      const k = PHOTO_MOVE_RADIUS / dist
      dx *= k
      dz *= k
    }
    this._position.x = this._anchor.x + dx
    this._position.z = this._anchor.z + dz
    this._position.y = clamp(this._position.y, this._anchor.y - PHOTO_MOVE_VERTICAL, this._anchor.y + PHOTO_MOVE_VERTICAL)
  }

  /** Back to the entry framing (anchor position, entry yaw/pitch/fov). */
  resetView(): void {
    if (!this._seed) return
    this._yaw = this._seed.yaw
    this._pitch = this._seed.pitch
    this._fov = this._seed.fov
    this._position = { ...this._anchor }
  }

  /** Record a real canvas screenshot. Rejects non-image payloads and shots outside photo mode. */
  addShot(dataUrl: string, width: number, height: number): PhotoShot | null {
    if (!this._active) return null
    if (!isPhotoDataUrl(dataUrl)) return null
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null
    const takenAt = Date.now()
    const shot: PhotoShot = {
      id: this._nextId++,
      dataUrl,
      width: Math.round(width),
      height: Math.round(height),
      bytes: photoShotBytes(dataUrl),
      takenAt,
      yaw: roundPhotoNumber(this._yaw),
      pitch: roundPhotoNumber(this._pitch),
      fov: roundPhotoNumber(this._fov),
      fileName: photoShotFilename(this._nextId - 1, takenAt),
    }
    this._shots.push(shot)
    if (this._shots.length > PHOTO_MAX_SHOTS) this._shots.splice(0, this._shots.length - PHOTO_MAX_SHOTS)
    return shot
  }

  findShot(id: number): PhotoShot | null {
    return this._shots.find((s) => s.id === id) ?? null
  }

  view(): PhotoView {
    return {
      active: this._active,
      yaw: roundPhotoNumber(this._yaw),
      pitch: roundPhotoNumber(this._pitch),
      fov: roundPhotoNumber(this._fov),
      zoom: roundPhotoNumber(this._baseFov / this._fov, 2),
      anchor: { ...this._anchor },
      position: { ...this._position },
      shots: this._shots.length,
      lastShot: this.lastShot ? photoShotMeta(this.lastShot) : null,
    }
  }
}

// ---------------------------------------------------------------------------
// DOM overlay
// ---------------------------------------------------------------------------

export interface PhotoModeCallbacks {
  onCapture(): void
  onExit(): void
  onDownload(): void
  onResetView(): void
}

export const PHOTO_UI_CSS = `
#photo-layer { position: absolute; inset: 0; z-index: 15; pointer-events: none; color: #f6ecd6; font-family: ui-sans-serif, system-ui, "PingFang SC", "Microsoft YaHei", sans-serif; }
#photo-layer.is-hidden { display: none !important; }
#photo-layer .photo-top { position: absolute; top: 0; left: 0; right: 0; display: flex; justify-content: space-between; align-items: flex-start; padding: 20px 26px; background: linear-gradient(180deg, rgba(4, 9, 12, .66), rgba(4, 9, 12, 0)); }
#photo-layer .photo-eyebrow { font-size: 11px; letter-spacing: .22em; color: var(--gold, #e7bd70); font-weight: 650; }
#photo-layer .photo-title { margin-top: 5px; font: 500 26px/1.2 "Noto Serif SC", "Songti SC", serif; letter-spacing: .08em; }
#photo-layer .photo-sub { margin-top: 5px; font-size: 11px; color: rgba(246, 236, 214, .66); line-height: 1.7; }
#photo-layer .photo-meta { text-align: right; display: flex; flex-direction: column; gap: 3px; font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: rgba(246, 236, 214, .82); }
#photo-layer .photo-meta b { color: var(--gold, #e7bd70); font-weight: 600; }
#photo-layer .photo-grid { position: absolute; inset: 8% 6%; border: 1px solid rgba(246, 236, 214, .26); pointer-events: none; background-image: linear-gradient(to right, transparent calc(33.333% - .5px), rgba(246, 236, 214, .16) calc(33.333% - .5px), rgba(246, 236, 214, .16) calc(33.333% + .5px), transparent calc(33.333% + .5px), transparent calc(66.666% - .5px), rgba(246, 236, 214, .16) calc(66.666% - .5px), rgba(246, 236, 214, .16) calc(66.666% + .5px), transparent calc(66.666% + .5px)), linear-gradient(to bottom, transparent calc(33.333% - .5px), rgba(246, 236, 214, .16) calc(33.333% - .5px), rgba(246, 236, 214, .16) calc(33.333% + .5px), transparent calc(33.333% + .5px), transparent calc(66.666% - .505px), rgba(246, 236, 214, .16) calc(66.666% - .505px), rgba(246, 236, 214, .16) calc(66.666% + .5px), transparent calc(66.666% + .5px)); }
#photo-layer .photo-reticle { position: absolute; left: 50%; top: 50%; width: 22px; height: 22px; margin: -11px 0 0 -11px; border: 1px solid rgba(246, 236, 214, .42); border-radius: 50%; }
#photo-layer .photo-reticle::after { content: ""; position: absolute; left: 50%; top: 50%; width: 3px; height: 3px; margin: -1.5px 0 0 -1.5px; border-radius: 50%; background: rgba(246, 236, 214, .75); }
#photo-layer .photo-bottom { position: absolute; left: 0; right: 0; bottom: 0; display: flex; justify-content: space-between; align-items: flex-end; gap: 18px; padding: 26px 26px 22px; background: linear-gradient(0deg, rgba(4, 9, 12, .8), rgba(4, 9, 12, 0)); }
#photo-layer .photo-readout { display: flex; flex-wrap: wrap; gap: 6px 18px; font-size: 11px; color: rgba(246, 236, 214, .72); line-height: 1.8; background: rgba(8, 14, 18, .5); border: 1px solid rgba(246, 236, 214, .16); padding: 8px 12px; }
#photo-layer .photo-readout b { color: #fdf3dd; font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 500; }
#photo-layer .photo-actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; pointer-events: auto; }
#photo-layer .photo-btn { pointer-events: auto; border: 1px solid rgba(246, 236, 214, .34); background: rgba(8, 15, 20, .78); color: #f6ecd6; padding: 9px 14px; font-size: 12px; letter-spacing: .04em; cursor: pointer; }
#photo-layer .photo-btn:hover:not(:disabled) { border-color: var(--gold, #e7bd70); color: #fff3d3; }
#photo-layer .photo-btn:disabled { opacity: .4; cursor: default; }
#photo-layer .photo-btn.is-primary { background: linear-gradient(180deg, #f1d594, #d4ac61); color: #20180e; border-color: transparent; font-weight: 650; }
#photo-layer .photo-btn kbd { border-color: rgba(246, 236, 214, .3); color: inherit; background: rgba(0, 0, 0, .18); margin-left: 4px; }
#photo-layer .photo-preview { position: absolute; right: 26px; bottom: 86px; width: 184px; padding: 6px; background: rgba(8, 14, 18, .82); border: 1px solid rgba(246, 236, 214, .28); box-shadow: 0 8px 28px rgba(0, 0, 0, .45); }
#photo-layer .photo-preview img { display: block; width: 100%; height: auto; }
#photo-layer .photo-preview span { display: block; margin-top: 5px; font: 10px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; color: rgba(246, 236, 214, .72); }
#photo-layer .photo-status { position: absolute; left: 50%; bottom: 86px; transform: translateX(-50%); padding: 7px 14px; background: rgba(8, 14, 18, .8); border: 1px solid rgba(246, 236, 214, .22); font-size: 12px; color: #fdf2d8; opacity: 0; transition: opacity .18s ease; white-space: nowrap; }
#photo-layer .photo-status.is-visible { opacity: 1; }
body.photo-mode #hud-root, body.photo-mode #gameplay-root { display: none !important; }
`

const STYLE_ID = 'c-photo-ui-style'

function esc(value: unknown): string {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export class PhotoModeUi {
  private readonly cb: PhotoModeCallbacks
  private root: HTMLElement | null = null
  private els: Record<string, HTMLElement> = {}
  private statusTimer: number | null = null
  private previewShotId: number | null = null

  constructor(callbacks: PhotoModeCallbacks) { this.cb = callbacks }

  /** Idempotent: appends #photo-layer and injects one <style>. No DOM work at import time. */
  mount(): void {
    if (this.root) return
    const host = document.getElementById('stage') ?? document.body
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = PHOTO_UI_CSS
      document.head.appendChild(style)
    }
    const root = document.createElement('section')
    root.id = 'photo-layer'
    root.className = 'is-hidden'
    root.setAttribute('aria-label', '留影 · 山水入镜')
    root.setAttribute('data-active', 'false')
    root.innerHTML = [
      '<div class="photo-grid" aria-hidden="true"></div>',
      '<div class="photo-reticle" aria-hidden="true"></div>',
      '<header class="photo-top">',
      '  <div><div class="photo-eyebrow">数游泰山 · 留影</div><div class="photo-title">取景</div>',
      '    <div class="photo-sub">拖动画面环顾 · 方向键微调 · 滚轮变焦 · WASD 移步（±4 m）· R 重置 · Enter 留影 · Esc / P 退出</div></div>',
      '  <div class="photo-meta"><span>底片 <b id="photo-count">0</b> 张</span><span id="photo-res">—</span></div>',
      '</header>',
      '<aside id="photo-preview-wrap" class="photo-preview is-hidden" aria-label="最近一张照片">',
      '  <img id="photo-preview" alt="最近拍摄的照片" />',
      '  <span id="photo-preview-meta"></span>',
      '</aside>',
      '<div id="photo-status" class="photo-status" role="status" aria-live="polite"></div>',
      '<footer class="photo-bottom">',
      '  <div class="photo-readout">',
      '    <span>方向 <b id="photo-yaw">—</b> / <b id="photo-pitch">—</b></span>',
      '    <span>视野 <b id="photo-fov">—</b></span>',
      '    <span>远近 <b id="photo-zoom">—</b></span>',
      '    <span>足下 <b id="photo-pos">—</b></span>',
      '  </div>',
      '  <div class="photo-actions">',
      '    <button id="photo-reset" type="button" class="photo-btn">复位取景 <kbd>R</kbd></button>',
      '    <button id="photo-capture" type="button" class="photo-btn is-primary">留影 <kbd>Enter</kbd></button>',
      '    <button id="photo-download" type="button" class="photo-btn" disabled>保存照片</button>',
      '    <button id="photo-exit" type="button" class="photo-btn">退出 <kbd>Esc</kbd></button>',
      '  </div>',
      '</footer>',
    ].join('')
    host.appendChild(root)
    this.root = root
    for (const id of ['photo-count', 'photo-res', 'photo-preview-wrap', 'photo-preview', 'photo-preview-meta', 'photo-status', 'photo-yaw', 'photo-pitch', 'photo-fov', 'photo-zoom', 'photo-pos', 'photo-reset', 'photo-capture', 'photo-download', 'photo-exit']) {
      const el = document.getElementById(id)
      if (el) this.els[id] = el
    }
    root.addEventListener('click', (event) => this.onClick(event))
  }

  isOpen(): boolean { return !!this.root && !this.root.classList.contains('is-hidden') }

  show(view: PhotoView): void {
    if (!this.root) this.mount()
    this.root?.classList.remove('is-hidden')
    this.root?.setAttribute('data-active', 'true')
    this.render(view)
  }

  hide(): void {
    this.root?.classList.add('is-hidden')
    this.root?.setAttribute('data-active', 'false')
    this.setStatus('')
  }

  private onClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null
    if (!target) return
    if (target.closest('#photo-capture')) { this.cb.onCapture(); return }
    if (target.closest('#photo-exit')) { this.cb.onExit(); return }
    if (target.closest('#photo-download')) { this.cb.onDownload(); return }
    if (target.closest('#photo-reset')) { this.cb.onResetView(); return }
  }

  /** Idempotent view render; previewDataUrl is only passed right after a capture. */
  render(view: PhotoView, previewDataUrl?: string | null): void {
    if (!this.root) return
    this.root.setAttribute('data-shots', String(view.shots))
    this.root.setAttribute('data-photo-fov', view.fov.toFixed(3))
    const deg = (r: number): string => (r * 180 / Math.PI).toFixed(1) + '°'
    const set = (id: string, text: string): void => { const el = this.els[id]; if (el) el.textContent = text }
    set('photo-count', String(view.shots))
    set('photo-yaw', deg(view.yaw))
    set('photo-pitch', deg(view.pitch))
    set('photo-fov', deg(view.fov))
    set('photo-zoom', view.zoom.toFixed(2) + '×')
    set('photo-pos', view.position.x.toFixed(1) + ', ' + view.position.y.toFixed(1) + ', ' + view.position.z.toFixed(1))
    const download = this.els['photo-download'] as HTMLButtonElement | null
    if (download) download.disabled = view.shots === 0 || !view.lastShot
    if (previewDataUrl) {
      const img = this.els['photo-preview'] as HTMLImageElement | null
      if (img) img.src = previewDataUrl
      this.els['photo-preview-wrap']?.classList.remove('is-hidden')
      this.previewShotId = view.lastShot?.id ?? null
      const meta = view.lastShot
      if (meta) {
        set('photo-res', meta.width + ' × ' + meta.height)
        set('photo-preview-meta', '#' + meta.id + ' · ' + meta.width + '×' + meta.height + ' · ' + Math.round(meta.bytes / 1024) + ' KB · ' + meta.fileName)
      }
    } else if (this.previewShotId === null) {
      this.els['photo-preview-wrap']?.classList.add('is-hidden')
    }
  }

  /** Transient status line ("已拍摄第 1 张 · 1280×800 · 834 KB"). */
  setStatus(text: string, autoHideMs = 3200): void {
    const el = this.els['photo-status']
    if (!el) return
    if (this.statusTimer !== null) { window.clearTimeout(this.statusTimer); this.statusTimer = null }
    el.textContent = text
    el.classList.toggle('is-visible', text.length > 0)
    if (text && autoHideMs > 0) {
      this.statusTimer = window.setTimeout(() => {
        el.classList.remove('is-visible')
        this.statusTimer = null
      }, autoHideMs)
    }
  }
}
