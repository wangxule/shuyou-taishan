/**
 * W17 (task-126) — cinematic station arrival (map → 景点).
 *
 * A self-contained DOM/CSS/SVG overlay that covers the 3D scene while the app teleports to the
 * station approach:
 *   veil    ink-wash curtain (covers landmark load + teleport)
 *   reveal  station name + 御道 elevation rail draw in; the app flies the camera from the station's
 *           authored arrival view to the third-person approach pose
 *   out     scrim fades → walking is handed back
 * Skippable: click anywhere / Space / Enter / Esc (capture-phase; stops game input for that key).
 */
import { MAP_FULL_ROUTE_S_MAX, MAP_STATIONS } from './mapData.ts'
import { ENTRY_VISTA_CHAPTERS } from './entryVistaOverlay.ts'

export type StationArrivalPhase = 'idle' | 'veil' | 'reveal' | 'out'

export interface StationArrivalInfo {
  stationId: string
  order: number
  name: string
  chapter: string
  chapterLine: string
  altitudeM: number
  s: number
  type: string
  fromS: number
  quote: string
  count: number
}

export interface StationArrivalCineSnapshot {
  active: boolean
  phase: StationArrivalPhase
  stationId: string | null
  skipped: boolean
  skipCount: number
  shownAt: number | null
  revealedAt: number | null
  finishedAt: number | null
}

const TAGLINES: Record<string, string> = {
  山麓: '岱庙晨钟，松影初遮御道。',
  红门幽境: '红门松石，一径入幽境。',
  中天云梯: '云梯万级，直上中天。',
  岱顶天街: '天街在望，日出不远。',
}

export function buildStationArrivalInfo(stationId: string, fromS = 0): StationArrivalInfo | null {
  const i = MAP_STATIONS.findIndex((s) => s.id === stationId)
  if (i < 0) return null
  const st = MAP_STATIONS[i]
  const ch = ENTRY_VISTA_CHAPTERS.findIndex((c) => c.key === st.chapter)
  const label = ch >= 0 ? ENTRY_VISTA_CHAPTERS[ch].label : st.chapter
  const num = ['一', '二', '三', '四'][Math.max(0, ch)] || String(Math.max(0, ch) + 1)
  return {
    stationId: st.id,
    order: st.order,
    name: st.name,
    chapter: st.chapter,
    chapterLine: '第' + num + '章 · ' + label,
    altitudeM: st.altitudeM,
    s: st.s,
    type: st.type,
    fromS,
    quote: TAGLINES[st.chapter] || '御道漫漫，且行且看。',
    count: MAP_STATIONS.length,
  }
}

const SAC_STYLE_ID = 'station-arrival-cine-style'
const SAC_ROOT_ID = 'station-arrival-cine'

const SAC_CSS = [
  '#station-arrival-cine { position: fixed; inset: 0; z-index: 70; color: #f6ecd6; font-family: var(--font-sans, "PingFang SC", "Microsoft YaHei", sans-serif); pointer-events: auto; user-select: none; }',
  '#station-arrival-cine.is-hidden { display: none !important; }',
  '#station-arrival-cine .sac-ink { position: absolute; inset: 0; background: radial-gradient(120% 100% at 50% 42%, #102a2c 0%, #071417 55%, #02090b 100%); opacity: 0; transition: opacity .3s ease; }',
  '#station-arrival-cine.is-veil .sac-ink { opacity: 1; }',
  '#station-arrival-cine.is-reveal .sac-ink, #station-arrival-cine.is-out .sac-ink { opacity: 0; }',
  '#station-arrival-cine .sac-scrim { position: absolute; inset: 0; pointer-events: none; background: linear-gradient(90deg, rgba(4,12,15,.92) 0%, rgba(4,12,15,.72) 30%, rgba(4,12,15,.18) 58%, transparent 72%), linear-gradient(180deg, rgba(4,12,15,.62) 0%, transparent 26%, transparent 54%, rgba(4,12,15,.86) 100%); opacity: 0; transition: opacity .45s ease; }',
  '#station-arrival-cine.is-reveal .sac-scrim, #station-arrival-cine.is-out .sac-scrim { opacity: 1; }',
  '#station-arrival-cine .sac-top { position: absolute; left: clamp(24px, 5vw, 72px); right: clamp(24px, 5vw, 72px); top: clamp(20px, 4.4vh, 42px); display: flex; align-items: center; justify-content: space-between; font-size: 11px; letter-spacing: .22em; color: rgba(246,236,214,.72); }',
  '#station-arrival-cine .sac-brand { display: inline-flex; align-items: center; gap: 10px; font-weight: 600; }',
  '#station-arrival-cine .sac-seal { display: inline-grid; place-items: center; width: 22px; height: 22px; border-radius: 4px; background: #9c2d22; color: #f8e8c8; font-family: var(--font-serif, serif); font-size: 10px; letter-spacing: 0; box-shadow: 0 2px 10px rgba(0,0,0,.5); }',
  '#station-arrival-cine .sac-order b { color: var(--gold, #e8c078); font-size: 15px; font-weight: 500; margin: 0 2px; }',
  '#station-arrival-cine .sac-center { position: absolute; left: clamp(24px, 5vw, 72px); top: 46%; transform: translateY(-50%); max-width: min(64vw, 660px); text-shadow: 0 2px 26px rgba(0,0,0,.85); }',
  '#station-arrival-cine .sac-chapter { color: var(--gold, #e8c078); font-size: 12px; letter-spacing: .28em; font-weight: 600; }',
  '#station-arrival-cine .sac-name { margin: 12px 0 10px; font-family: var(--font-serif, "Noto Serif SC", serif); font-size: clamp(52px, 6.6vw, 92px); font-weight: 500; letter-spacing: .12em; line-height: 1.08; color: #fbf3e1; text-shadow: 0 4px 40px rgba(0,0,0,.7), 0 0 60px rgba(232,192,120,.14); }',
  '#station-arrival-cine .sac-meta { display: flex; align-items: center; gap: 14px; font-size: 12.5px; letter-spacing: .14em; color: rgba(246,236,214,.74); }',
  '#station-arrival-cine .sac-meta span + span::before { content: "·"; margin-right: 14px; color: rgba(232,192,120,.65); }',
  '#station-arrival-cine .sac-quote { margin: 14px 0 0; font-family: var(--font-serif, "Noto Serif SC", serif); font-size: clamp(15px, 1.35vw, 19px); letter-spacing: .08em; color: rgba(246,236,214,.88); }',
  '#station-arrival-cine .sac-veil-line { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); font-family: var(--font-serif, "Noto Serif SC", serif); font-size: 15px; letter-spacing: .5em; color: rgba(232,192,120,.8); white-space: nowrap; }',
  '#station-arrival-cine .sac-center > * { opacity: 0; }',
  '#station-arrival-cine.is-veil .sac-veil-line { opacity: 1; transition: opacity .3s ease; }',
  '#station-arrival-cine .sac-veil-line { opacity: 0; transition: opacity .2s ease; }',
  '#station-arrival-cine.is-reveal .sac-chapter { animation: sac-rise .55s cubic-bezier(.2,.7,.2,1) .04s both; }',
  '#station-arrival-cine.is-reveal .sac-name { animation: sac-rise-name .8s cubic-bezier(.2,.7,.2,1) .08s both; }',
  '#station-arrival-cine.is-reveal .sac-meta { animation: sac-rise .55s cubic-bezier(.2,.7,.2,1) .2s both; }',
  '#station-arrival-cine.is-reveal .sac-quote { animation: sac-rise .6s cubic-bezier(.2,.7,.2,1) .28s both; }',
  '@keyframes sac-rise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }',
  '@keyframes sac-rise-name { from { opacity: 0; transform: translateY(26px); letter-spacing: .3em; } to { opacity: 1; transform: none; letter-spacing: .12em; } }',
  '#station-arrival-cine .sac-rail { position: absolute; left: clamp(24px, 5vw, 72px); right: clamp(24px, 5vw, 72px); bottom: clamp(30px, 5.2vh, 54px); opacity: 0; transition: opacity .35s ease; }',
  '#station-arrival-cine.is-reveal .sac-rail { opacity: 1; transition: opacity .45s ease .15s; }',
  '#station-arrival-cine .sac-rail-head { display: flex; justify-content: space-between; align-items: baseline; font-size: 10.5px; letter-spacing: .22em; color: rgba(246,236,214,.58); margin-bottom: 4px; }',
  '#station-arrival-cine .sac-rail-head b { color: var(--gold, #e8c078); font-size: 13px; font-weight: 500; letter-spacing: .06em; }',
  '#station-arrival-cine .sac-rail-svg { display: block; width: 100%; }',
  '#station-arrival-cine .sac-rail-svg svg { display: block; width: 100%; height: auto; max-height: 132px; overflow: visible; }',
  '#station-arrival-cine .sac-rail-base { fill: none; stroke: rgba(246,236,214,.16); stroke-width: 1.4; }',
  '#station-arrival-cine .sac-rail-prog { fill: none; stroke: url(#sac-grad); stroke-width: 2.6; stroke-linecap: round; stroke-dasharray: 1 1; stroke-dashoffset: 1; filter: drop-shadow(0 0 6px rgba(232,192,120,.45)); }',
  '#station-arrival-cine.is-reveal .sac-rail-prog { stroke-dashoffset: 0; transition: stroke-dashoffset 1.05s cubic-bezier(.3,.7,.2,1) .12s; }',
  '#station-arrival-cine .sac-rail-dot { opacity: 0; }',
  '#station-arrival-cine.is-reveal .sac-rail-dot { opacity: .55; transition: opacity .3s ease .1s; }',
  '#station-arrival-cine .sac-rail-dot.is-now { opacity: 1 !important; }',
  '#station-arrival-cine .sac-rail-ends { display: flex; justify-content: space-between; margin-top: 2px; font-size: 10px; letter-spacing: .16em; color: rgba(246,236,214,.42); }',
  '#station-arrival-cine .sac-skip { position: absolute; top: clamp(48px, 8.4vh, 78px); right: clamp(24px, 5vw, 72px); font-size: 10.5px; letter-spacing: .16em; color: rgba(246,236,214,.5); padding: 5px 10px; border: 1px solid rgba(246,236,214,.22); border-radius: 999px; background: rgba(4,12,15,.35); }',
  '#station-arrival-cine.is-out .sac-top, #station-arrival-cine.is-out .sac-center, #station-arrival-cine.is-out .sac-rail, #station-arrival-cine.is-out .sac-skip { opacity: 0 !important; transition: opacity .22s ease !important; }',
  '#station-arrival-cine.is-out .sac-scrim { opacity: 0; transition: opacity .3s ease; }',
  '#station-arrival-cine.is-skipped * { animation-duration: .01s !important; transition-duration: .01s !important; }',
  'body.station-arrival-active .hud-top, body.station-arrival-active .hud-bottom, body.station-arrival-active .perf-panel, body.station-arrival-active #gp-quest, body.station-arrival-active #gp-prompt, body.station-arrival-active #gp-twhud, body.station-arrival-active #crosshair, body.station-arrival-active #resume-tip, body.station-arrival-active #tour-open-btn, body.station-arrival-active #audio-guide-fab, body.station-arrival-active #audio-guide-subtitle, body.station-arrival-active #gp-npc-activity, body.station-arrival-active #gp-wallet, body.station-arrival-active #tour-bar { display: none !important; }',
  '@media (prefers-reduced-motion: reduce) { #station-arrival-cine.is-reveal .sac-chapter, #station-arrival-cine.is-reveal .sac-name, #station-arrival-cine.is-reveal .sac-meta, #station-arrival-cine.is-reveal .sac-quote { animation: none; opacity: 1; } }',
].join('\n')

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Elevation rail: the 26-station profile, highlighted up to the arrival station. */
function railSvg(info: StationArrivalInfo): string {
  const n = MAP_STATIONS.length
  const W = 1000
  const H = 120
  const pad = 46
  const maxAlt = 1540
  const minAlt = 140
  const xs = (s: number): number => pad + (s / MAP_FULL_ROUTE_S_MAX) * (W - pad * 2)
  const ys = (a: number): number => H - 16 - ((a - minAlt) / (maxAlt - minAlt)) * (H - 34)
  const idx = MAP_STATIONS.findIndex((s) => s.id === info.stationId)
  let dAll = ''
  let dProg = ''
  for (let i = 0; i < n; i++) {
    const st = MAP_STATIONS[i]
    dAll += (i === 0 ? 'M' : ' L') + xs(st.s).toFixed(1) + ' ' + ys(st.altitudeM).toFixed(1)
    if (i <= idx) dProg += (i === 0 ? 'M' : ' L') + xs(st.s).toFixed(1) + ' ' + ys(st.altitudeM).toFixed(1)
  }
  let dots = ''
  for (let i = 0; i < n; i++) {
    const st = MAP_STATIONS[i]
    const isNow = i === idx
    const col = ENTRY_VISTA_CHAPTERS.find((c) => c.key === st.chapter)?.color || '#d9b36c'
    dots += '<circle class="sac-rail-dot' + (isNow ? ' is-now' : '') + '" cx="' + xs(st.s).toFixed(1) + '" cy="' + ys(st.altitudeM).toFixed(1) + '" r="' + (isNow ? 5 : 2.4) + '" fill="' + col + '"/>'
    if (isNow) dots += '<circle cx="' + xs(st.s).toFixed(1) + '" cy="' + ys(st.altitudeM).toFixed(1) + '" r="11" fill="none" stroke="' + col + '" stroke-opacity=".55"><animate attributeName="r" values="8;16;8" dur="1.6s" repeatCount="indefinite"/><animate attributeName="stroke-opacity" values=".6;0;.6" dur="1.6s" repeatCount="indefinite"/></circle>'
  }
  const nx = xs(info.s)
  const ny = ys(info.altitudeM)
  const anchor = nx > 780 ? 'end' : 'start'
  const dx = nx > 780 ? -12 : 12
  return '<defs><linearGradient id="sac-grad" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7fae88"/><stop offset=".55" stop-color="#e8c078"/><stop offset="1" stop-color="#f8e3ad"/></linearGradient></defs>'
    + '<path class="sac-rail-base" d="' + dAll + '"/>'
    + '<path class="sac-rail-prog" pathLength="1" d="' + dProg + '"/>'
    + dots
    + '<text x="' + (nx + dx).toFixed(1) + '" y="' + Math.max(16, ny - 12).toFixed(1) + '" text-anchor="' + anchor + '" font-size="13" fill="#f6ecd6" letter-spacing="2">' + esc(info.name) + ' · ' + info.altitudeM + ' m</text>'
}

export interface StationArrivalCineOptions { onSkip?: () => void }

export class StationArrivalCine {
  private root: HTMLElement | null = null
  private contentEl: HTMLElement | null = null
  private railEl: HTMLElement | null = null
  private active = false
  private phase: StationArrivalPhase = 'idle'
  private stationId: string | null = null
  private skipped = false
  private skipCount = 0
  private shownAt: number | null = null
  private revealedAt: number | null = null
  private finishedAt: number | null = null
  private readonly opts: StationArrivalCineOptions
  private onKey = (e: KeyboardEvent): void => {
    if (!this.active) return
    if (e.key === ' ' || e.key === 'Spacebar' || e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault()
      e.stopImmediatePropagation()
      this.skip()
      this.opts.onSkip?.()
    }
  }
  private onPointer = (e: Event): void => {
    if (!this.active) return
    e.preventDefault()
    e.stopPropagation()
    this.skip()
    this.opts.onSkip?.()
  }

  constructor(opts: StationArrivalCineOptions = {}) { this.opts = opts }

  mount(): void {
    if (this.root) return
    if (!document.getElementById(SAC_STYLE_ID)) {
      const style = document.createElement('style')
      style.id = SAC_STYLE_ID
      style.textContent = SAC_CSS
      document.head.appendChild(style)
    }
    const root = document.createElement('div')
    root.id = SAC_ROOT_ID
    root.className = 'sac-layer is-hidden'
    root.setAttribute('aria-hidden', 'true')
    root.setAttribute('role', 'presentation')
    root.innerHTML = '<div class="sac-ink"></div><div class="sac-scrim"></div>'
      + '<div class="sac-top"><span class="sac-brand"><i class="sac-seal">数游</i>数游泰山 · 泰山御道</span><span class="sac-order"></span></div>'
      + '<div class="sac-center"><div class="sac-veil-line">御道将启 · 云程发轫</div><div class="sac-chapter"></div><div class="sac-name"></div><div class="sac-meta"></div><p class="sac-quote"></p></div>'
      + '<div class="sac-rail"><div class="sac-rail-head"><span>御道飞览</span><span class="sac-rail-pos"></span></div><div class="sac-rail-svg"></div><div class="sac-rail-ends"><span>岱庙 · 154 m</span><span>日观峰 · 1534 m</span></div></div>'
      + '<div class="sac-skip">轻触任意处 · Space 跳过</div>'
    document.body.appendChild(root)
    this.root = root
    this.contentEl = root.querySelector('.sac-center') as HTMLElement | null
    this.railEl = root.querySelector('.sac-rail-svg') as HTMLElement | null
    root.addEventListener('pointerdown', this.onPointer, true)
    window.addEventListener('keydown', this.onKey, true)
    void this.contentEl
  }

  isActive(): boolean { return this.active }
  isSkipped(): boolean { return this.skipped }

  show(info: StationArrivalInfo): void {
    this.mount()
    const root = this.root
    if (!root) return
    root.classList.remove('is-hidden', 'is-out', 'is-reveal', 'is-skipped')
    root.classList.add('is-veil')
    root.setAttribute('aria-hidden', 'false')
    const q = (sel: string): HTMLElement | null => root.querySelector(sel) as HTMLElement | null
    const set = (sel: string, txt: string): void => { const el = q(sel); if (el) el.textContent = txt }
    set('.sac-order', '第 ' + info.order + ' 站 / ' + info.count)
    set('.sac-chapter', info.chapterLine)
    set('.sac-name', info.name)
    set('.sac-quote', info.quote)
    const meta = q('.sac-meta')
    if (meta) meta.innerHTML = '<span>海拔 ' + info.altitudeM + ' m</span><span>' + esc(info.type) + '</span><span>御道 ' + (info.s / 1000).toFixed(2) + ' km</span>'
    const pos = q('.sac-rail-pos')
    if (pos) pos.innerHTML = '<b>' + (info.s / 1000).toFixed(2) + '</b> / ' + (MAP_FULL_ROUTE_S_MAX / 1000).toFixed(2) + ' km'
    if (this.railEl) this.railEl.innerHTML = '<svg viewBox="0 0 1000 120" preserveAspectRatio="xMidYMid meet" aria-hidden="true">' + railSvg(info) + '</svg>'
    this.active = true
    this.phase = 'veil'
    this.stationId = info.stationId
    this.skipped = false
    this.shownAt = performance.now()
    this.revealedAt = null
    this.finishedAt = null
  }

  reveal(): void {
    const root = this.root
    if (!root || !this.active) return
    root.classList.remove('is-veil')
    root.classList.add('is-reveal')
    this.phase = 'reveal'
    this.revealedAt = performance.now()
  }

  /** Mark skipped: shortens transitions; the app fast-forwards its own timers. */
  skip(): boolean {
    if (!this.active || this.skipped) return false
    this.skipped = true
    this.skipCount++
    this.root?.classList.add('is-skipped')
    if (this.phase === 'veil') this.reveal()
    return true
  }

  async finish(fast = false): Promise<void> {
    const root = this.root
    if (!root || !this.active) return
    if (this.phase !== 'reveal' && this.phase !== 'out') this.reveal()
    this.phase = 'out'
    root.classList.remove('is-veil', 'is-reveal')
    root.classList.add('is-out')
    await new Promise<void>((resolve) => setTimeout(resolve, fast || this.skipped ? 110 : 330))
    root.classList.add('is-hidden')
    root.classList.remove('is-out', 'is-skipped')
    root.setAttribute('aria-hidden', 'true')
    this.active = false
    this.phase = 'idle'
    this.finishedAt = performance.now()
  }

  snapshot(): StationArrivalCineSnapshot {
    return {
      active: this.active,
      phase: this.phase,
      stationId: this.stationId,
      skipped: this.skipped,
      skipCount: this.skipCount,
      shownAt: this.shownAt,
      revealedAt: this.revealedAt,
      finishedAt: this.finishedAt,
    }
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKey, true)
    this.root?.removeEventListener('pointerdown', this.onPointer, true)
    this.root?.remove()
    this.root = null
    this.active = false
    this.phase = 'idle'
  }
}