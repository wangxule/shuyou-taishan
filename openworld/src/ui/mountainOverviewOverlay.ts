/**
 * W34 (task-151) — 泰山全景飞览 DOM overlay + permanent 「泰山全景飞览」 button.
 *
 * Two presentation modes (same DOM):
 *   title      — auto-play on the home screen: compact top-center film bar floating over
 *                the 首页 (the title screen stays visible and fully clickable → 启程 works);
 *   immersive  — opened from the permanent button / KeyN: hides title + HUD, shows the
 *                big station caption (第 N 站 · 名称 · 海拔) + 26-dot rail.
 *
 * Controls: 暂停/继续 (Space), 跳过 (Enter), 退出 (Escape), 上一站/下一站 (← →), 26 dots seek.
 * The root layer is pointer-events:none; only the top bar controls + dots are clickable,
 * so the title screen's 启程 button underneath stays reachable during the home-screen auto-play.
 *
 * DOM contract (tests/pano-overview-e2e.mjs):
 *   #overview-cine-layer[data-mode][data-phase]  root overlay (is-hidden when off)
 *   #overview-cine-fab        permanent fixed 泰山全景飞览 button (outside #hud-root)
 *   #overview-cine-title-link title-screen entry link
 *   #overview-cine-pause / #overview-cine-skip / #overview-cine-exit / #overview-cine-next
 *   #overview-cine-station-name / -station-order / -chapter / -altitude / -tagline
 *   .oc-dot[data-station-index]   26 station dots (data-state=done|current|todo)
 *   #overview-cine-progress-text   "01 / 26"
 *   #overview-cine-paused           paused badge
 */
import type { OverviewCinePlan, OverviewCineBeat, OverviewCinePlaybackSnapshot } from '../attractions/mountainOverviewCine.ts'

export type MountainOverviewOverlayMode = 'title' | 'immersive'

export interface MountainOverviewOverlayCallbacks {
  onOpen(): void
  onPauseToggle(): void
  onSkip(): void
  onExit(): void
  onNextStation(): void
  onSeekStation(index: number): void
}

export const OVERVIEW_CINE_LAYER_ID = 'overview-cine-layer'
export const OVERVIEW_CINE_FAB_ID = 'overview-cine-fab'
export const OVERVIEW_CINE_TITLE_LINK_ID = 'overview-cine-title-link'

const STYLE_ID = 'overview-cine-ui-style'

const CSS = [
  '#overview-cine-layer { position: fixed; inset: 0; z-index: 60; pointer-events: none; color: #f6ecd6; font-family: var(--font-sans, "PingFang SC", "Microsoft YaHei", sans-serif); }',
  '#overview-cine-layer.is-hidden { display: none !important; }',
  '#overview-cine-layer .oc-vignette { position: absolute; inset: 0; pointer-events: none; background: linear-gradient(180deg, rgba(3,10,14,.8) 0%, rgba(3,10,14,.18) 18%, transparent 38%, transparent 62%, rgba(3,10,14,.72) 100%), radial-gradient(120% 90% at 50% 45%, transparent 48%, rgba(2,8,11,.5) 100%); }',
  '#overview-cine-layer[data-mode="title"] .oc-vignette { background: linear-gradient(180deg, rgba(3,10,14,.5) 0%, transparent 16%, transparent 84%, rgba(3,10,14,.32) 100%); }',
  // ---------------- top bar ----------------
  '#overview-cine-layer .oc-topbar { position: absolute; left: clamp(20px, 3.4vw, 52px); right: clamp(20px, 3.4vw, 52px); top: clamp(14px, 2.2vh, 24px); display: flex; align-items: center; gap: 16px; z-index: 3; }',
  '#overview-cine-layer .oc-brandline { display: flex; align-items: center; gap: 10px; flex: none; text-shadow: 0 2px 18px rgba(0,0,0,.85); }',
  '#overview-cine-layer .oc-seal { width: 28px; height: 28px; display: inline-grid; place-items: center; border-radius: 4px; background: #9c2d22; color: #f8e8c8; font-family: var(--font-serif, serif); font-size: 13px; box-shadow: inset 0 0 0 1px rgba(255,240,220,.22), 0 2px 10px rgba(0,0,0,.5); }',
  '#overview-cine-layer .oc-brand { font-family: var(--font-serif, serif); font-size: 21px; font-weight: 600; letter-spacing: .14em; color: #fbf3e1; white-space: nowrap; }',
  '#overview-cine-layer .oc-sub { font-size: 10.5px; letter-spacing: .22em; color: var(--gold, #e8c078); white-space: nowrap; }',
  '#overview-cine-layer .oc-now { display: flex; align-items: baseline; gap: 9px; margin-left: 8px; min-width: 0; text-shadow: 0 2px 16px rgba(0,0,0,.85); white-space: nowrap; }',
  '#overview-cine-layer .oc-now-order { font-family: var(--font-mono, monospace); font-size: 11px; letter-spacing: .06em; color: var(--gold, #e8c078); }',
  '#overview-cine-layer .oc-now-name { font-family: var(--font-serif, serif); font-size: 18px; letter-spacing: .08em; color: #fbf3e1; }',
  '#overview-cine-layer .oc-now-chapter { font-size: 10.5px; letter-spacing: .16em; color: rgba(246,236,214,.5); }',
  '#overview-cine-layer .oc-controls { margin-left: auto; display: flex; align-items: center; gap: 6px; flex: none; pointer-events: auto; }',
  '#overview-cine-layer .oc-btn { pointer-events: auto; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; border: 1px solid rgba(238,222,190,.28); border-radius: 999px; background: rgba(8,16,22,.66); color: #f2e7d2; padding: 5px 11px; font: 600 11.5px/1.5 var(--font-sans, sans-serif); letter-spacing: .06em; backdrop-filter: blur(8px); white-space: nowrap; transition: border-color .16s, background .16s, color .16s; }',
  '#overview-cine-layer .oc-btn:hover { border-color: var(--gold, #e8c078); color: #fff1cf; background: rgba(24,38,45,.82); }',
  '#overview-cine-layer .oc-btn:focus-visible { outline: 2px solid var(--gold, #e8c078); outline-offset: 2px; }',
  '#overview-cine-layer .oc-btn kbd { font: 9px/1 var(--font-mono, monospace); border: 1px solid rgba(238,222,190,.26); border-radius: 3px; padding: 2px 4px; color: rgba(246,236,214,.62); background: rgba(255,255,255,.04); }',
  '#overview-cine-layer .oc-btn.is-primary { border-color: rgba(232,192,120,.6); color: #ffe6ae; }',
  '#overview-cine-layer .oc-btn-exit { border-color: transparent; color: rgba(246,236,214,.68); }',
  '#overview-cine-layer .oc-btn-exit:hover { border-color: rgba(232,192,120,.5); color: #fff1cf; }',
  // ---------------- immersive hero caption ----------------
  '#overview-cine-layer .oc-hero { position: absolute; left: clamp(22px, 4vw, 64px); bottom: clamp(92px, 13vh, 132px); max-width: min(62vw, 640px); z-index: 2; text-shadow: 0 2px 26px rgba(0,0,0,.9); pointer-events: none; }',
  '#overview-cine-layer .oc-hero-line { display: flex; align-items: center; gap: 10px; color: var(--gold, #e8c078); font-size: 12px; letter-spacing: .24em; font-weight: 600; }',
  '#overview-cine-layer .oc-hero-line .oc-sep { opacity: .5; }',
  '#overview-cine-layer .oc-hero-name { margin: 8px 0 8px; font-family: var(--font-serif, serif); font-weight: 500; font-size: clamp(44px, 5.2vw, 76px); letter-spacing: .12em; line-height: 1.06; color: #fbf3e1; text-shadow: 0 4px 40px rgba(0,0,0,.78), 0 0 60px rgba(232,192,120,.12); }',
  '#overview-cine-layer .oc-hero-meta { display: flex; align-items: center; gap: 14px; font-size: 12.5px; letter-spacing: .12em; color: rgba(246,236,214,.74); }',
  '#overview-cine-layer .oc-hero-meta span + span::before { content: "·"; margin-right: 14px; color: rgba(232,192,120,.6); }',
  '#overview-cine-layer .oc-hero-meta b { color: #f8e3ad; font-weight: 500; font-family: var(--font-mono, monospace); }',
  '#overview-cine-layer .oc-hero-tagline { margin: 10px 0 0; font-family: var(--font-serif, serif); font-size: clamp(15px, 1.4vw, 20px); letter-spacing: .1em; color: rgba(246,236,214,.88); }',
  // ---------------- 26-dot rail (immersive) ----------------
  '#overview-cine-layer .oc-rail { position: absolute; left: clamp(22px, 4vw, 64px); right: clamp(22px, 4vw, 64px); bottom: clamp(16px, 2.8vh, 28px); z-index: 3; }',
  '#overview-cine-layer .oc-rail-head { display: flex; justify-content: space-between; align-items: baseline; font-size: 10.5px; letter-spacing: .2em; color: rgba(246,236,214,.6); margin-bottom: 5px; }',
  '#overview-cine-layer .oc-rail-head b { color: var(--gold, #e8c078); font-family: var(--font-mono, monospace); font-weight: 500; letter-spacing: .04em; }',
  '#overview-cine-layer .oc-rail-track { position: relative; height: 20px; display: flex; align-items: center; justify-content: space-between; }',
  '#overview-cine-layer .oc-rail-line { position: absolute; left: 5px; right: 5px; top: 50%; height: 2px; margin-top: -1px; background: rgba(246,236,214,.16); pointer-events: none; }',
  '#overview-cine-layer .oc-rail-fill { position: absolute; left: 0; top: 0; bottom: 0; width: 0%; background: linear-gradient(90deg, #7fae88, #e8c078 62%, #f8e3ad); box-shadow: 0 0 8px rgba(232,192,120,.55); }',
  '#overview-cine-layer .oc-dot { position: relative; z-index: 1; pointer-events: auto; cursor: pointer; width: 10px; height: 10px; padding: 0; border-radius: 50%; border: 1px solid rgba(246,236,214,.38); background: rgba(6,15,20,.8); transition: transform .18s ease, background .18s ease, border-color .18s ease; }',
  '#overview-cine-layer .oc-dot:hover { border-color: #ffe6ae; transform: scale(1.35); }',
  '#overview-cine-layer .oc-dot[data-state="done"] { background: #c9a35d; border-color: #e8c078; }',
  '#overview-cine-layer .oc-dot[data-state="current"] { background: #f8e3ad; border-color: #fff2c9; transform: scale(1.6); box-shadow: 0 0 0 4px rgba(232,192,120,.2), 0 0 14px rgba(248,227,173,.85); }',
  '#overview-cine-layer .oc-rail-ends { position: relative; height: 15px; margin-top: 3px; font-size: 9.5px; letter-spacing: .12em; color: rgba(246,236,214,.48); }',
  '#overview-cine-layer .oc-rail-ends span { position: absolute; top: 0; transform: translateX(-50%); white-space: nowrap; }',
  '#overview-cine-layer .oc-rail-ends span:first-child { transform: none; }',
  '#overview-cine-layer .oc-rail-ends span:last-child { transform: translateX(-100%); }',
  '#overview-cine-layer .oc-rail-ends b { color: rgba(248,227,173,.8); font-weight: 500; }',
  '#overview-cine-layer .oc-progress-bar { position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: rgba(246,236,214,.1); }',
  '#overview-cine-layer .oc-progress-bar i { display: block; height: 100%; width: 0%; background: linear-gradient(90deg, rgba(127,174,136,.9), rgba(232,192,120,.95)); }',
  // ---------------- paused badge / hint ----------------
  '#overview-cine-layer .oc-paused { position: absolute; left: 50%; top: clamp(58px, 8.6vh, 78px); transform: translateX(-50%); display: none; align-items: center; gap: 8px; padding: 6px 18px; border: 1px solid rgba(232,192,120,.5); border-radius: 999px; background: rgba(5,14,18,.82); color: #f8e3ad; font-family: var(--font-serif, serif); font-size: 14px; letter-spacing: .24em; box-shadow: 0 12px 34px rgba(0,0,0,.5); backdrop-filter: blur(8px); z-index: 4; pointer-events: none; }',
  '#overview-cine-layer.is-paused .oc-paused { display: flex; }',
  '#overview-cine-layer.is-paused .oc-hero, #overview-cine-layer.is-paused .oc-rail { opacity: .55; }',
  '#overview-cine-layer .oc-hint { position: absolute; right: clamp(24px, 4vw, 64px); top: clamp(58px, 8vh, 72px); font-size: 10.5px; letter-spacing: .14em; color: rgba(246,236,214,.5); text-shadow: 0 1px 10px rgba(0,0,0,.8); z-index: 2; }',
  // ---------------- title mode: compact film bar, 首页 stays interactive ----------------
  '#overview-cine-layer[data-mode="title"] .oc-topbar { left: 50%; right: auto; transform: translateX(-50%); top: 12px; width: max-content; max-width: calc(100vw - 24px); padding: 6px 9px 6px 11px; gap: 11px; border: 1px solid rgba(232,192,120,.34); border-radius: 999px; background: linear-gradient(180deg, rgba(9,22,28,.9), rgba(5,14,19,.84)); box-shadow: 0 10px 34px rgba(0,0,0,.46), inset 0 1px 0 rgba(255,241,205,.1); backdrop-filter: blur(12px); }',
  '#overview-cine-layer[data-mode="title"] .oc-brand { font-size: 15px; letter-spacing: .12em; }',
  '#overview-cine-layer[data-mode="title"] .oc-seal { width: 22px; height: 22px; font-size: 10px; }',
  '#overview-cine-layer[data-mode="title"] .oc-sub { display: none; }',
  '#overview-cine-layer[data-mode="title"] .oc-now { margin-left: 2px; gap: 7px; }',
  '#overview-cine-layer[data-mode="title"] .oc-now-name { font-size: 14px; }',
  '#overview-cine-layer[data-mode="title"] .oc-now-chapter { display: none; }',
  '#overview-cine-layer[data-mode="title"] .oc-controls { gap: 4px; }',
  '#overview-cine-layer[data-mode="title"] .oc-btn { padding: 3px 9px; font-size: 10.5px; }',
  '#overview-cine-layer[data-mode="title"] .oc-btn kbd { display: none; }',
  '#overview-cine-layer[data-mode="title"] .oc-btn-next { display: none; }',
  '#overview-cine-layer[data-mode="title"] .oc-hero, #overview-cine-layer[data-mode="title"] .oc-rail, #overview-cine-layer[data-mode="title"] .oc-hint, #overview-cine-layer[data-mode="title"] .oc-vignette { display: none !important; }',
  '#overview-cine-layer[data-mode="title"] .oc-paused { top: 60px; font-size: 12px; padding: 4px 14px; }',
  '@media (max-width: 1100px) { #overview-cine-layer[data-mode="title"] .oc-brand { display: none; } #overview-cine-layer[data-mode="title"] .oc-seal { display: none; } #overview-cine-layer .oc-sub, #overview-cine-layer .oc-now-chapter { display: none; } }',
  '@media (max-width: 760px) { #overview-cine-layer .oc-hero { bottom: 110px; } #overview-cine-layer .oc-hint { display: none; } #overview-cine-layer[data-mode="title"] .oc-topbar { gap: 6px; padding: 5px 7px; } #overview-cine-layer[data-mode="title"] .oc-now-order { display: none; } }',
  // ---------------- body state classes ----------------
  'body.overview-cine-immersive #start-layer, body.overview-cine-immersive #hud-root, body.overview-cine-immersive #gameplay-root, body.overview-cine-immersive #avatar-worship-prompt, body.overview-cine-immersive #audio-guide-fab, body.overview-cine-immersive #audio-guide-subtitle, body.overview-cine-immersive #audio-guide-layer, body.overview-cine-immersive #toast, body.overview-cine-immersive #tour-bar { display: none !important; }',
  'body.overview-cine-title #start-layer { background: linear-gradient(90deg, rgba(4,10,14,.93) 0%, rgba(4,10,14,.8) 30%, rgba(4,10,14,.2) 56%, rgba(4,10,14,.26) 100%), linear-gradient(180deg, rgba(4,10,14,.52) 0%, transparent 24%, transparent 68%, rgba(4,10,14,.7) 100%); }',
  'body.overview-cine-title #audio-guide-fab { opacity: .55; }',
  'body.overview-cine-active #overview-cine-fab, body.overview-cine-active #overview-cine-title-link { display: none !important; }',
  'body.overview-cine-active #hike-root { visibility: hidden !important; pointer-events: none !important; }',
  'body.photo-mode #overview-cine-fab, body.is-paused #overview-cine-fab, body.entry-vista-active #overview-cine-fab, body.station-arrival-active #overview-cine-fab { display: none !important; }',
  'body.photo-mode #overview-cine-title-link, body.entry-vista-active #overview-cine-title-link, body.station-arrival-active #overview-cine-title-link { display: none !important; }',
  // ---------------- permanent fab + title link ----------------
  '#overview-cine-fab { position: fixed; right: 20px; top: 56px; z-index: 36; cursor: pointer; pointer-events: auto; border: 1px solid rgba(231,189,112,.42); border-radius: 999px; background: linear-gradient(180deg, rgba(15,28,36,.86), rgba(7,15,21,.82)); color: #ffe6ae; padding: 5px 12px; font: 600 11.5px/1.4 var(--font-sans, "PingFang SC", "Microsoft YaHei", sans-serif); letter-spacing: .08em; box-shadow: 0 6px 22px rgba(0,0,0,.36); backdrop-filter: blur(6px); white-space: nowrap; transition: border-color .16s, color .16s, background .16s; }',
  '#overview-cine-fab:hover { border-color: #ffe6ae; color: #fff4d6; background: rgba(20,35,43,.9); }',
  '#overview-cine-fab::before { content: "◇ "; color: #e8c078; }',
  '#overview-cine-fab.is-hidden { display: none !important; }',
  '#overview-cine-fab.is-active { border-color: #e8c078; background: rgba(232,192,120,.16); color: #fff1cc; }',
  '.oc-title-link { background: none; border: 0; border-bottom: 1px solid rgba(231,189,112,.42); color: var(--gold, #e8c078); padding: 0 0 3px; font: inherit; font-size: 11.5px; letter-spacing: .08em; cursor: pointer; display: inline-block; }',
  '.oc-title-link:hover { color: #fff0c5; border-bottom-color: #fff0c5; }',
  '.oc-title-link.is-hidden { display: none !important; }',
  '@media (max-width: 760px) { #overview-cine-fab { top: auto; bottom: 124px; right: 12px; } }',
  '@media (prefers-reduced-motion: reduce) { #overview-cine-layer .oc-dot, #overview-cine-layer .oc-btn { transition: none !important; } }',
].join('\n')

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

const RAIL_MARKS = [
  { index: 0, label: '岱庙', alt: 154 },
  { index: 10, label: '中天门', alt: 843 },
  { index: 19, label: '南天门', alt: 1416 },
  { index: 25, label: '日观峰', alt: 1534 },
]

export class MountainOverviewOverlay {
  private readonly cb: MountainOverviewOverlayCallbacks
  private layer: HTMLElement | null = null
  private fabBtn: HTMLButtonElement | null = null
  private titleLink: HTMLButtonElement | null = null
  private dots: HTMLButtonElement[] = []
  private mode: MountainOverviewOverlayMode = 'title'
  private lastStation = -1
  private lastPaused: boolean | null = null
  private lastPhase = ''
  private lastPct = -1
  private lastDotState: string[] = []

  constructor(cb: MountainOverviewOverlayCallbacks) { this.cb = cb }

  get visible(): boolean { return !!this.layer && !this.layer.classList.contains('is-hidden') }
  get modeNow(): MountainOverviewOverlayMode { return this.mode }

  mount(plan: OverviewCinePlan): void {
    if (this.layer) return
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = CSS
      document.head.appendChild(style)
    }
    const host = document.getElementById('stage') ?? document.body
    const layer = document.createElement('section')
    layer.id = OVERVIEW_CINE_LAYER_ID
    layer.className = 'oc-layer is-hidden'
    layer.dataset.mode = 'title'
    layer.dataset.phase = 'intro'
    layer.setAttribute('aria-label', '泰山全景飞览')
    layer.setAttribute('aria-hidden', 'true')
    const dots = plan.beats.map((b) => '<button type="button" class="oc-dot" data-station-index="' + b.index + '" data-state="todo" aria-label="第 ' + b.order + ' 站 · ' + esc(b.name) + '" title="' + String(b.order).padStart(2, '0') + ' · ' + esc(b.name) + ' · ' + b.altitudeM + ' m"></button>').join('')
    const ends = RAIL_MARKS.map((m) => '<span style="left:' + ((m.index / (plan.beats.length - 1)) * 100).toFixed(2) + '%">' + esc(m.label) + ' <b>' + m.alt + ' m</b></span>').join('')
    layer.innerHTML = [
      '<div class="oc-vignette"></div>',
      '<header class="oc-topbar">',
      '  <div class="oc-brandline"><i class="oc-seal" aria-hidden="true">岳</i><strong class="oc-brand">泰山全景飞览</strong><span class="oc-sub">南 → 北 · 低 → 高 · 二十六站</span></div>',
      '  <div class="oc-now"><span class="oc-now-order" id="overview-cine-top-order">01 / 26</span><span class="oc-now-name" id="overview-cine-top-name">岱庙</span><span class="oc-now-chapter" id="overview-cine-top-chapter">山麓晨钟</span></div>',
      '  <div class="oc-controls">',
      '    <button id="overview-cine-pause" class="oc-btn" type="button" title="暂停 / 继续（Space）"><span class="oc-btn-label">暂停</span><kbd>Space</kbd></button>',
      '    <button id="overview-cine-next" class="oc-btn oc-btn-next" type="button" title="下一站（→）">下一站<kbd>→</kbd></button>',
      '    <button id="overview-cine-skip" class="oc-btn" type="button" title="跳过本次飞览（Enter）">跳过<kbd>Enter</kbd></button>',
      '    <button id="overview-cine-exit" class="oc-btn oc-btn-exit" type="button" title="退出飞览，返回原处（Esc）">退出<kbd>Esc</kbd></button>',
      '  </div>',
      '</header>',
      '<div class="oc-hint" id="overview-cine-hint">Space 暂停 · ← → 换站 · Enter 跳过 · Esc 退出</div>',
      '<div class="oc-hero">',
      '  <div class="oc-hero-line"><span id="overview-cine-station-order">第 1 站</span><span class="oc-sep">·</span><span id="overview-cine-chapter">山麓晨钟</span><span class="oc-sep">·</span><span id="overview-cine-chapter-sub">山麓</span></div>',
      '  <h2 class="oc-hero-name" id="overview-cine-station-name">岱庙</h2>',
      '  <div class="oc-hero-meta"><span id="overview-cine-type">博物馆</span><span>海拔 <b id="overview-cine-altitude">154</b> m</span><span>御道 <b id="overview-cine-km">0.00</b> km</span><span>第 <b id="overview-cine-count">1</b> / 26 站</span></div>',
      '  <p class="oc-hero-tagline" id="overview-cine-tagline"></p>',
      '</div>',
      '<div class="oc-rail">',
      '  <div class="oc-rail-head"><span>泰山御道 · 二十六站 · 自南而北</span><span>第 <b id="overview-cine-progress-text">01</b> / 26 站</span></div>',
      '  <div class="oc-rail-track"><div class="oc-rail-line"><i class="oc-rail-fill" id="overview-cine-rail-fill"></i></div>' + dots + '</div>',
      '  <div class="oc-rail-ends">' + ends + '</div>',
      '</div>',
      '<div class="oc-paused" id="overview-cine-paused">已暂停 · <span style="font-size:12px;letter-spacing:.12em">空格 继续</span></div>',
      '<div class="oc-progress-bar"><i id="overview-cine-progress-fill"></i></div>',
    ].join('')
    host.appendChild(layer)
    this.layer = layer
    this.dots = Array.from(layer.querySelectorAll('.oc-dot')) as HTMLButtonElement[]

    layer.querySelector('#overview-cine-pause')?.addEventListener('click', () => this.cb.onPauseToggle())
    layer.querySelector('#overview-cine-next')?.addEventListener('click', () => this.cb.onNextStation())
    layer.querySelector('#overview-cine-skip')?.addEventListener('click', () => this.cb.onSkip())
    layer.querySelector('#overview-cine-exit')?.addEventListener('click', () => this.cb.onExit())
    layer.querySelector('.oc-rail-track')?.addEventListener('click', (ev) => {
      const t = ev.target as HTMLElement | null
      const dot = t?.closest('.oc-dot') as HTMLElement | null
      const idx = dot ? Number(dot.dataset.stationIndex) : NaN
      if (Number.isFinite(idx)) this.cb.onSeekStation(idx)
    })

    // Permanent button — outside #hud-root / #start-layer so it survives title, walk, pause UI, hike.
    const fab = document.createElement('button')
    fab.id = OVERVIEW_CINE_FAB_ID
    fab.type = 'button'
    fab.className = 'oc-fab'
    fab.textContent = '泰山全景飞览'
    fab.title = '泰山全景飞览 · 自岱庙至日观峰 · 二十六站（N）'
    fab.setAttribute('aria-label', '泰山全景飞览')
    fab.addEventListener('click', () => this.cb.onOpen())
    host.appendChild(fab)
    this.fabBtn = fab

    const links = document.querySelector('.start-links')
    if (links && !document.getElementById(OVERVIEW_CINE_TITLE_LINK_ID)) {
      const link = document.createElement('button')
      link.id = OVERVIEW_CINE_TITLE_LINK_ID
      link.type = 'button'
      link.className = 'oc-title-link'
      link.textContent = '泰山全景飞览'
      link.title = '自岱庙至日观峰 · 南→北 · 低→高 · 26 站'
      link.addEventListener('click', () => this.cb.onOpen())
      const mapBtn = document.getElementById('map-title-btn')
      if (mapBtn && mapBtn.parentElement === links) links.insertBefore(link, mapBtn)
      else links.insertBefore(link, links.firstChild)
      this.titleLink = link
    }
  }

  /** Show the overlay in the given mode; body classes drive the CSS (hide HUD/title for immersive). */
  show(mode: MountainOverviewOverlayMode): void {
    if (!this.layer) return
    this.mode = mode
    this.layer.dataset.mode = mode
    this.layer.classList.remove('is-hidden', 'is-paused')
    this.layer.setAttribute('aria-hidden', 'false')
    document.body.classList.add('overview-cine-active')
    document.body.classList.toggle('overview-cine-title', mode === 'title')
    document.body.classList.toggle('overview-cine-immersive', mode === 'immersive')
    this.fabBtn?.classList.add('is-active')
    this.lastStation = -1
    this.lastPaused = null
    this.lastPhase = ''
    this.lastPct = -1
    this.lastDotState = []
  }

  hide(): void {
    if (!this.layer) return
    this.layer.classList.add('is-hidden')
    this.layer.classList.remove('is-paused')
    this.layer.setAttribute('aria-hidden', 'true')
    document.body.classList.remove('overview-cine-active', 'overview-cine-title', 'overview-cine-immersive')
    this.fabBtn?.classList.remove('is-active')
  }

  setFabVisible(visible: boolean): void {
    this.fabBtn?.classList.toggle('is-hidden', !visible)
    this.titleLink?.classList.toggle('is-hidden', !visible)
  }

  /** Push one playback snapshot into the DOM (cheap: per-station text only changes on beat change). */
  update(snapshot: OverviewCinePlaybackSnapshot, plan: OverviewCinePlan): void {
    const layer = this.layer
    if (!layer) return
    const beat: OverviewCineBeat | undefined = plan.beats[snapshot.stationIndex]
    if (!beat) return
    if (layer.dataset.phase !== snapshot.phase) layer.dataset.phase = snapshot.phase
    if (snapshot.phase !== this.lastPhase) {
      this.lastPhase = snapshot.phase
    }
    if (this.lastPaused !== snapshot.paused) {
      this.lastPaused = snapshot.paused
      layer.classList.toggle('is-paused', snapshot.paused)
      const label = layer.querySelector('#overview-cine-pause .oc-btn-label')
      if (label) label.textContent = snapshot.paused ? '继续' : '暂停'
      const p = layer.querySelector('#overview-cine-pause')
      p?.setAttribute('aria-pressed', snapshot.paused ? 'true' : 'false')
    }
    if (this.lastStation !== snapshot.stationIndex) {
      this.lastStation = snapshot.stationIndex
      const set = (id: string, text: string): void => { const el = document.getElementById(id); if (el && el.textContent !== text) el.textContent = text }
      const order2 = String(beat.order).padStart(2, '0')
      set('overview-cine-top-order', order2 + ' / ' + plan.stationCount)
      set('overview-cine-top-name', beat.name)
      set('overview-cine-top-chapter', beat.chapter)
      set('overview-cine-station-order', '第 ' + beat.order + ' 站')
      set('overview-cine-chapter', beat.chapter)
      set('overview-cine-chapter-sub', this.chapterLabel(beat.chapter))
      set('overview-cine-station-name', beat.name)
      set('overview-cine-type', beat.type)
      set('overview-cine-altitude', String(beat.altitudeM))
      set('overview-cine-km', (beat.s / 1000).toFixed(2))
      set('overview-cine-count', String(beat.order))
      set('overview-cine-tagline', beat.tagline)
      set('overview-cine-progress-text', order2)
      const nextState = plan.beats.map((b, i) => i < snapshot.stationIndex ? 'done' : i === snapshot.stationIndex ? 'current' : 'todo')
      for (let i = 0; i < this.dots.length; i++) {
        if (this.lastDotState[i] !== nextState[i]) {
          this.lastDotState[i] = nextState[i]
          this.dots[i].dataset.state = nextState[i]
        }
      }
    }
    const pct = Math.round(snapshot.progress * 1000) / 10
    if (pct !== this.lastPct) {
      this.lastPct = pct
      const fill = document.getElementById('overview-cine-rail-fill')
      if (fill) fill.style.width = Math.min(100, (snapshot.stationIndex / Math.max(1, plan.stationCount - 1)) * 100).toFixed(2) + '%'
      const bar = document.getElementById('overview-cine-progress-fill')
      if (bar) bar.style.width = Math.min(100, pct) + '%'
    }
  }

  private chapterLabel(chapter: string): string {
    switch (chapter) {
      case '山麓': return '山麓晨钟'
      case '红门幽境': return '红门松石'
      case '中天云梯': return '云梯天险'
      case '岱顶天街': return '岱顶日出'
      default: return chapter
    }
  }

  dispose(): void {
    this.layer?.remove()
    this.fabBtn?.remove()
    this.titleLink?.remove()
    this.layer = null
    this.fabBtn = null
    this.titleLink = null
    this.dots = []
    document.body.classList.remove('overview-cine-active', 'overview-cine-title', 'overview-cine-immersive')
  }
}
