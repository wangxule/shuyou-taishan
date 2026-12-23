/**
 * 数游泰山 · 岱庙正阳门外「望岳之门」卷首 — W15 (task-124) redesign of the task-110 entry vista.
 *
 *   - label block: 岱庙正阳门外 · 望岳之门 (W14 copy preserved)
 *   - W15 "泰山御道 · 全线一览" panel: deep ink-teal glass card, gold / mountain-green layers,
 *     stat strip, chapter legend, topo plan + gradient elevation profile, 26 station dots.
 *   - primary button: 启程 · 走进正阳门 (handoff to first-person walk at the gate)
 * Also injects the "御道鸟瞰" HUD button (wired by the app) to reopen the overview on foot.
 *
 * DOM contract (tests/entry-vista-e2e.mjs):
 *   #entry-vista-layer       the drawer (is-hidden when off)
 *   #entry-vista-start       primary button: establishing -> handoff / overview -> close
 *   #entry-vista-close       overview -> walk
 *   #entry-vista-btn         HUD 御道鸟瞰 button
 *   #ev-route-svg            full-route overview (plan + elevation) SVG
 *   #ev-route-plan-path      full route plan path
 *   #ev-route-elev-path      elevation profile path
 *   .ev-station-dot          one per station (data-station-id), 26 total
 *   .ev-elev-dot             one per station (27 total? no: 26)
 *   .ev-route-legend i       chapter swatches
 */
import {
  ENTRY_VISTA, buildEntryVistaOverview, ENTRY_VISTA_MILESTONES, compassLabelForBearing,
} from '../attractions/entryVista.ts'

export interface EntryVistaOverlayCallbacks {
  onStart(): void
  onClose(): void
  onOpen(): void
}

/** Four route chapters, shared by the plan dots, elevation dots and the legend. */
export const ENTRY_VISTA_CHAPTERS = [
  { key: '山麓', label: '山麓晨钟', color: '#d9b36c' },
  { key: '红门幽境', label: '红门松石', color: '#7fae88' },
  { key: '中天云梯', label: '云梯天险', color: '#eba949' },
  { key: '岱顶天街', label: '岱顶日出', color: '#f5e2b8' },
] as const

function chapterColor(chapter: string): string {
  const hit = ENTRY_VISTA_CHAPTERS.find((c) => c.key === chapter)
  return hit ? hit.color : ENTRY_VISTA_CHAPTERS[0].color
}

const ENTRY_VISTA_CSS = [
  '#entry-vista-layer { position: absolute; inset: 0; z-index: 43; pointer-events: none; color: #f6ecd6; font-family: var(--font-sans, "PingFang SC", "Microsoft YaHei", sans-serif); }',
  '#entry-vista-layer.is-hidden { display: none !important; }',
  // W15: top-left gradient scrim → the copy stays legible over the bright 泰山 skyline.
  '#entry-vista-layer::before { content: ""; position: absolute; inset: 0; pointer-events: none; background: linear-gradient(90deg, rgba(4,12,16,.88) 0%, rgba(4,12,16,.64) 24%, rgba(4,12,16,.14) 48%, transparent 60%), linear-gradient(180deg, rgba(4,12,16,.46) 0%, transparent 24%, transparent 72%, rgba(4,12,16,.62) 100%); }',
  'body.entry-vista-active .hud-top, body.entry-vista-active .hud-bottom, body.entry-vista-active .perf-panel, body.entry-vista-active #gp-quest, body.entry-vista-active #gp-prompt, body.entry-vista-active #gp-twhud, body.entry-vista-active #crosshair, body.entry-vista-active #resume-tip, body.entry-vista-active #tour-open-btn, body.entry-vista-active #audio-guide-fab, body.entry-vista-active #audio-guide-subtitle, body.entry-vista-active #gp-npc-activity, body.entry-vista-active #gp-wallet { display: none !important; }',
  '#entry-vista-layer .ev-top { position: absolute; left: clamp(24px, 4.4vw, 64px); top: clamp(24px, 6vh, 60px); max-width: 650px; text-shadow: 0 2px 22px rgba(0,0,0,.82); }',
  '#entry-vista-layer .ev-eyebrow { color: var(--gold, #e8c078); font-size: 11px; letter-spacing: .26em; font-weight: 600; }',
  '#entry-vista-layer .ev-title { margin: 10px 0 10px; font-family: var(--font-serif, "Noto Serif SC", serif); font-size: clamp(30px, 3.4vw, 46px); font-weight: 500; letter-spacing: .14em; color: #fbf3e1; }',
  '#entry-vista-layer .ev-sub { margin: 0 0 6px; font-family: var(--font-serif, "Noto Serif SC", serif); font-size: clamp(14px, 1.3vw, 17px); color: rgba(246,236,214,.9); line-height: 1.85; max-width: 34em; }',
  '#entry-vista-layer .ev-sub2 { margin: 6px 0 0; font-size: 10.5px; color: rgba(246,236,214,.62); line-height: 1.7; letter-spacing: .12em; }',
  // ---------------- W15 「泰山御道 · 全线一览」 panel ----------------
  '#entry-vista-layer .ev-route { position: absolute; right: clamp(18px, 2.2vw, 34px); top: clamp(56px, 7.4vh, 90px); width: 470px; max-width: 45vw; padding: 0 0 11px; overflow: hidden; border-radius: 16px; color: #f0e7d3; border: 1px solid rgba(232,192,120,.3); background: radial-gradient(120% 72% at 88% -12%, rgba(232,192,120,.17), transparent 58%), radial-gradient(95% 70% at 6% 108%, rgba(56,124,98,.26), transparent 70%), linear-gradient(164deg, rgba(14,40,43,.95) 0%, rgba(8,27,31,.96) 46%, rgba(5,18,22,.97) 100%); box-shadow: 0 34px 86px rgba(0,0,0,.62), 0 8px 22px rgba(0,0,0,.42), inset 0 1px 0 rgba(255,241,205,.14), inset 0 0 70px rgba(47,107,90,.1); backdrop-filter: blur(20px) saturate(1.25); }',
  '#entry-vista-layer .ev-route::before { content: ""; position: absolute; left: 12%; right: 12%; top: 0; height: 1px; background: linear-gradient(90deg, transparent, rgba(248,227,173,.95), transparent); }',
  '#entry-vista-layer .ev-route::after { content: ""; position: absolute; left: 0; top: 18px; bottom: 18px; width: 2px; background: linear-gradient(180deg, transparent, rgba(232,192,120,.7), transparent); }',
  '#entry-vista-layer .ev-route-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 15px 20px 8px; }',
  '#entry-vista-layer .ev-route-eyebrow { display: flex; align-items: center; gap: 8px; color: var(--gold, #e8c078); font-size: 10.5px; letter-spacing: .26em; font-weight: 600; }',
  '#entry-vista-layer .ev-route-eyebrow::before { content: ""; width: 16px; height: 1px; background: linear-gradient(90deg, transparent, #e8c078); }',
  '#entry-vista-layer .ev-route-head h3 { margin: 6px 0 0; font-family: var(--font-serif, "Noto Serif SC", serif); font-size: 23px; font-weight: 500; color: #fbf3e1; letter-spacing: .06em; line-height: 1.25; }',
  '#entry-vista-layer .ev-route-head h3 small { display: block; margin-top: 4px; font: 500 11px/1.5 var(--font-sans, sans-serif); letter-spacing: .16em; color: rgba(236,226,206,.62); }',
  '#entry-vista-layer .ev-route-badge { display: flex; flex-direction: column; align-items: center; gap: 1px; padding: 7px 11px 6px; border-radius: 10px; border: 1px solid rgba(232,192,120,.36); background: linear-gradient(180deg, rgba(232,192,120,.18), rgba(232,192,120,.04)); box-shadow: inset 0 1px 0 rgba(248,227,173,.22); white-space: nowrap; }',
  '#entry-vista-layer .ev-route-badge span { font-family: var(--font-serif, serif); font-size: 16px; color: #f8e3ad; letter-spacing: .02em; }',
  '#entry-vista-layer .ev-route-badge span i { font-style: normal; color: rgba(232,192,120,.72); font-size: 10px; padding: 0 2px; }',
  '#entry-vista-layer .ev-route-badge em { font-style: normal; font-size: 9px; letter-spacing: .12em; color: rgba(236,226,206,.6); }',
  '#entry-vista-layer .ev-route-stats { display: grid; grid-template-columns: repeat(4, 1fr); margin: 0 20px 8px; border-top: 1px solid rgba(232,192,120,.16); border-bottom: 1px solid rgba(232,192,120,.16); }',
  '#entry-vista-layer .ev-route-stats > div { padding: 7px 0 6px 12px; border-left: 1px solid rgba(232,192,120,.13); }',
  '#entry-vista-layer .ev-route-stats > div:first-child { border-left: 0; padding-left: 0; }',
  '#entry-vista-layer .ev-route-stats span { display: block; font-size: 9px; letter-spacing: .2em; color: rgba(236,226,206,.5); margin-bottom: 1px; }',
  '#entry-vista-layer .ev-route-stats b { font-family: var(--font-serif, serif); font-size: 19px; font-weight: 500; color: #f8efdb; letter-spacing: .02em; }',
  '#entry-vista-layer .ev-route-stats small { font-size: 9.5px; color: rgba(232,192,120,.85); margin-left: 3px; letter-spacing: .05em; }',
  '#entry-vista-layer .ev-route-figure { margin: 0 8px; }',
  '#entry-vista-layer #ev-route-svg { display: block; width: 100%; height: auto; }',
  '#entry-vista-layer #ev-route-svg .ev-axis { fill: rgba(232,223,201,.5); font-size: 8.4px; letter-spacing: .05em; }',
  '#entry-vista-layer #ev-route-svg .ev-sec-title { fill: rgba(248,227,173,.93); font-size: 10px; letter-spacing: .2em; font-weight: 600; }',
  '#entry-vista-layer #ev-route-svg .ev-sec-note { fill: rgba(232,223,201,.44); font-size: 8.2px; letter-spacing: .1em; }',
  '#entry-vista-layer #ev-route-svg .ev-milestone { fill: #f8e3ad; font-size: 8.6px; letter-spacing: .02em; paint-order: stroke; stroke: rgba(7,24,28,.9); stroke-width: 2.6px; stroke-linejoin: round; }',
  '#entry-vista-layer #ev-route-svg .ev-place { fill: #f8e3ad; font-size: 9.5px; font-weight: 600; letter-spacing: .1em; paint-order: stroke; stroke: rgba(7,24,28,.9); stroke-width: 2.6px; stroke-linejoin: round; }',
  '#entry-vista-layer #ev-route-svg .ev-place-sub { fill: rgba(232,223,201,.58); font-size: 7.8px; letter-spacing: .08em; paint-order: stroke; stroke: rgba(7,24,28,.86); stroke-width: 2.2px; }',
  '#entry-vista-layer #ev-route-svg .ev-station-dot { stroke: rgba(5,19,23,.85); stroke-width: 1; }',
  '#entry-vista-layer #ev-route-svg .ev-elev-dot { stroke: rgba(5,19,23,.85); stroke-width: .8; }',
  '#entry-vista-layer .ev-route-legend { display: flex; flex-wrap: wrap; gap: 3px 12px; padding: 3px 20px 0; font-size: 9.6px; letter-spacing: .08em; color: rgba(232,223,201,.68); }',
  '#entry-vista-layer .ev-route-legend span { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }',
  '#entry-vista-layer .ev-route-legend i { width: 6px; height: 6px; border-radius: 50%; display: inline-block; box-shadow: 0 0 6px rgba(232,192,120,.5); }',
  '#entry-vista-layer .ev-route-foot { display: flex; justify-content: space-between; gap: 8px; padding: 6px 20px 0; color: rgba(244,235,215,.42); font-size: 9.5px; line-height: 1.5; letter-spacing: .05em; }',
  '#entry-vista-layer .ev-bottom { position: absolute; left: 50%; bottom: 24px; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 8px; }',
  '#entry-vista-layer .ev-btn { pointer-events: auto; cursor: pointer; border: 1px solid rgba(231,189,112,.55); border-radius: 2px; background: rgba(8,15,20,.86); color: #fff1cc; padding: 10px 22px; font-family: var(--font-sans, sans-serif); font-size: 15px; font-weight: 600; letter-spacing: .08em; box-shadow: 0 10px 30px rgba(0,0,0,.42); }',
  '#entry-vista-layer .ev-btn:hover { border-color: #e7bd70; background: rgba(231,189,112,.2); }',
  '#entry-vista-layer .ev-btn-primary { border-color: #e8c078; background: linear-gradient(180deg, #f3d998, #d2a757); color: #1d160a; font-weight: 700; }',
  '#entry-vista-layer .ev-btn-primary:hover { background: linear-gradient(180deg, #f7dfa5, #deb35e); }',
  '#entry-vista-layer .ev-btn kbd { font: 10px/1 ui-monospace, SFMono-Regular, Menlo, monospace; border: 1px solid rgba(29,22,10,.4); border-radius: 3px; padding: 2px 5px; margin-left: 8px; background: rgba(255,255,255,.2); }',
  '#entry-vista-layer .ev-hint { color: rgba(246,236,214,.64); font-size: 11px; letter-spacing: .12em; text-shadow: 0 1px 8px rgba(0,0,0,.8); }',
  '#entry-vista-layer #entry-vista-close { display: none; }',
  '#entry-vista-layer[data-phase="overview"] #entry-vista-close { display: inline-block; }',
  '#entry-vista-layer[data-phase="overview"] #entry-vista-start { display: none; }',
  '#entry-vista-btn.is-hidden { display: none !important; }',
  '#entry-vista-btn.is-active { border-color: #e7bd70; background: rgba(231,189,112,.16); color: #fff1cc; }',
  '@media (max-width: 900px) { #entry-vista-layer .ev-route { width: 330px; top: 140px; } #entry-vista-layer .ev-route-head h3 { font-size: 18px; } #entry-vista-layer .ev-route-stats b { font-size: 15px; } #entry-vista-layer .ev-route-legend { display: none; } #entry-vista-layer .ev-title { font-size: 26px; } }',
].join('\n')
const STYLE_ID = 'entry-vista-ui-style'

function escHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function buildRouteSvg(): string {
  // width 406 leaves a 12 px gutter on the right for altitude tick labels (x=392..418)
  const o = buildEntryVistaOverview({ width: 406, height: 330, pad: 18, planHeight: 150 })
  const MILESTONE_LABELS: Record<string, string> = { daimiao: '岱庙 · 起点 154 m', zhongtianmen: '中天门 843 m', nantianmen: '南天门 1416 m' }
  const milestone = new Map(Object.entries(MILESTONE_LABELS))

  const planDots = o.stationDots.map((d) => {
    const isStart = d.order === 1
    const isEnd = d.order === o.stationCount
    return '<circle class="ev-station-dot' + (isStart ? ' is-start' : '') + (isEnd ? ' is-end' : '') + '" data-station-id="' + escHtml(d.id) + '" data-chapter="' + escHtml(d.chapter) + '" cx="' + d.planX + '" cy="' + d.planY + '" r="' + (isStart ? 4.4 : isEnd ? 4.4 : 2.4) + '" fill="' + chapterColor(d.chapter) + '"><title>' + d.order + '. ' + escHtml(d.name) + ' · ' + d.altitudeM + ' m · s=' + d.s.toFixed(0) + ' m</title></circle>'
  }).join('')
  const elevDots = o.stationDots.map((d) => '<circle class="ev-elev-dot' + (d.order === 1 ? ' is-start' : '') + '" data-station-id="' + escHtml(d.id) + '" data-chapter="' + escHtml(d.chapter) + '" cx="' + d.elevX + '" cy="' + d.elevY + '" r="' + (d.order === 1 ? 3.4 : 2.1) + '" fill="' + chapterColor(d.chapter) + '"/>').join('')
  const labels = o.stationDots.filter((d) => milestone.has(d.id)).map((d) => {
    const txt = milestone.get(d.id) ?? d.name
    const anchor = d.order === 1 ? 'start' : d.id === 'nantianmen' ? 'end' : 'middle'
    const tx = d.order === 1 ? d.elevX + 4 : d.id === 'nantianmen' ? d.elevX - 22 : d.elevX
    const ty = d.order === 1 ? d.elevY - 8 : d.elevY - 9
    return '<text class="ev-milestone" text-anchor="' + anchor + '" x="' + tx.toFixed(1) + '" y="' + ty.toFixed(1) + '">' + escHtml(txt) + '</text>'
  }).join('')
  const grid = [154, 843, 1416, 1534].map((alt) => {
    const y = (304 - ((alt - 140) / (1560 - 140)) * (304 - 202)).toFixed(1)
    return '<line x1="18" x2="388" y1="' + y + '" y2="' + y + '" stroke="rgba(232,192,120,.15)" stroke-width="1" stroke-dasharray="2 4"/><text class="ev-axis" x="393" y="' + (Number(y) + 2.5).toFixed(1) + '">' + alt + ' m</text>'
  }).join('')

  const start = o.stationDots[0]
  const end = o.stationDots[o.stationDots.length - 1]

  return [
    '<defs>',
    '  <linearGradient id="ev-plan-bg" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="#173c3d"/><stop offset="1" stop-color="#0a2227"/></linearGradient>',
    '  <linearGradient id="ev-elev-bg" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="#12333c"/><stop offset="1" stop-color="#081d22"/></linearGradient>',
    '  <linearGradient id="ev-elev-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8c078" stop-opacity=".48"/><stop offset=".52" stop-color="#5a8f70" stop-opacity=".3"/><stop offset="1" stop-color="#2c5a4b" stop-opacity=".05"/></linearGradient>',
    '  <linearGradient id="ev-elev-stroke" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9ec39a"/><stop offset=".55" stop-color="#e8c078"/><stop offset="1" stop-color="#f8e3ad"/></linearGradient>',
    '  <radialGradient id="ev-sun-halo" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#f8e3ad" stop-opacity=".4"/><stop offset="1" stop-color="#f8e3ad" stop-opacity="0"/></radialGradient>',
    '  <filter id="ev-glow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="2.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>',
    '</defs>',
    // ---------- plan view card ----------
    '<rect x="10" y="10" width="400" height="142" rx="10" fill="url(#ev-plan-bg)" stroke="rgba(232,192,120,.22)" stroke-width="1"/>',
    '<path d="M12 128 C 64 112, 118 132, 176 118 S 338 92, 408 108" fill="none" stroke="rgba(127,176,140,.16)" stroke-width="1"/>',
    '<path d="M12 96 C 68 84, 122 104, 182 88 S 334 60, 408 78" fill="none" stroke="rgba(127,176,140,.11)" stroke-width="1"/>',
    '<path d="M12 56 C 76 62, 128 42, 186 52 S 332 44, 408 34" fill="none" stroke="rgba(127,176,140,.09)" stroke-width="1"/>',
    '<text class="ev-sec-title" x="24" y="31">山行略图</text>',
    '<text class="ev-sec-note" x="396" y="31" text-anchor="end">自南向北 · 北 ↑</text>',
    '<path id="ev-route-plan-glow" d="' + o.planPath + '" fill="none" stroke="#7fb08c" stroke-opacity=".4" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" filter="url(#ev-glow)"/>',
    '<path id="ev-route-plan-path" d="' + o.planPath + '" fill="none" stroke="url(#ev-elev-stroke)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
    '<g id="ev-route-plan-dots">' + planDots + '</g>',
    '<circle cx="' + start.planX + '" cy="' + start.planY + '" r="8" fill="none" stroke="rgba(248,227,173,.45)" stroke-width="1"/>',
    '<text class="ev-place" x="' + (start.planX + 12).toFixed(1) + '" y="' + (start.planY + 3).toFixed(1) + '">岱庙</text>',
    '<text class="ev-place-sub" x="' + (start.planX + 12).toFixed(1) + '" y="' + (start.planY + 13).toFixed(1) + '">起点 · 154 m</text>',
    '<text class="ev-place" x="' + (end.planX + 12).toFixed(1) + '" y="' + (end.planY + 4).toFixed(1) + '">日观峰</text>',
    '<text class="ev-place-sub" x="' + (end.planX + 12).toFixed(1) + '" y="' + (end.planY + 14).toFixed(1) + '">1534 m</text>',
    // ---------- elevation card ----------
    '<rect x="10" y="156" width="400" height="168" rx="10" fill="url(#ev-elev-bg)" stroke="rgba(232,192,120,.22)" stroke-width="1"/>',
    '<text class="ev-sec-title" x="24" y="176">海拔剖面</text>',
    '<text class="ev-sec-note" x="396" y="176" text-anchor="end">爬升 1380 m · 26 站</text>',
    grid,
    '<path id="ev-route-elev-area" d="' + o.elevationArea + '" fill="url(#ev-elev-fill)"/>',
    '<path id="ev-route-elev-path" d="' + o.elevationPath + '" fill="none" stroke="url(#ev-elev-stroke)" stroke-width="2.3" stroke-linejoin="round"/>',
    '<circle cx="' + end.elevX + '" cy="' + end.elevY + '" r="14" fill="url(#ev-sun-halo)"/>',
    '<g id="ev-route-elev-dots">' + elevDots + '</g>',
    labels,
    '<text class="ev-axis" x="18" y="322">0 km · 岱庙 154 m</text><text class="ev-axis" x="388" y="322" text-anchor="end">日观峰 1534 m · 9.89 km</text>',
  ].join('')
}

export class EntryVistaOverlay {
  private readonly cb: EntryVistaOverlayCallbacks
  private layer: HTMLElement | null = null
  private startBtn: HTMLButtonElement | null = null
  private closeBtn: HTMLButtonElement | null = null
  private hudBtn: HTMLButtonElement | null = null
  private phase: 'establishing' | 'overview' | null = null

  constructor(cb: EntryVistaOverlayCallbacks) { this.cb = cb }

  mount(): void {
    if (this.layer) return
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = ENTRY_VISTA_CSS
      document.head.appendChild(style)
    }
    const host = document.getElementById('stage') ?? document.body
    const layer = document.createElement('section')
    layer.id = 'entry-vista-layer'
    layer.className = 'entry-vista is-hidden'
    layer.setAttribute('role', 'dialog')
    layer.setAttribute('aria-label', '岱庙正阳门外 · 御道鸟瞰')
    layer.dataset.phase = ''
    const g = ENTRY_VISTA.gate
    const sp = ENTRY_VISTA.spawn
    const overview = buildEntryVistaOverview()
    const legend = ENTRY_VISTA_CHAPTERS.map((c) => '<span><i style="background:' + c.color + '"></i>' + c.label + '</span>').join('')
    layer.innerHTML = [
      '<div class="ev-top">',
      '  <div class="ev-eyebrow">数游泰山 · 岱庙正阳门外</div>',
      '  <h2 class="ev-title">望岳之门</h2>',
      '  <p class="ev-sub" id="entry-vista-gate-line">自岱庙坊前，向北 ' + ENTRY_VISTA.distances.spawnToGateCentreM + ' m，即是正阳门。红墙黄瓦，千年香火；御道自此直上岱顶。· 海拔 154 m · 朝北 ' + sp.bearingDeg + '° · 北纬 ' + g.wgs84.lat.toFixed(6) + '° 东经 ' + g.wgs84.lon.toFixed(6) + '°</p>',
      '  <p class="ev-sub2">岱庙坊 → 正阳门 → 岱庙 → 红门 → 中天门 → 十八盘 → 南天门 → 玉皇顶 → 日观峰 · 二十六站，一程山水，一程故事</p>',
      '</div>',
      '<aside class="ev-route" aria-label="泰山御道全线一览">',
      '  <div class="ev-route-head">',
      '    <div>',
      '      <div class="ev-route-eyebrow">泰山御道 · 全线一览</div>',
      '      <h3>岱庙 → 日观峰<small>二十六站 · ' + (overview.totalM / 1000).toFixed(3) + ' km · 一程山水，一程故事</small></h3>',
      '    </div>',
      '    <div class="ev-route-badge"><span>154 <i>→</i> 1534</span><em>拔升 1380 m</em></div>',
      '  </div>',
      '  <div class="ev-route-stats">',
      '    <div><span>全程</span><b>' + (overview.totalM / 1000).toFixed(3) + '<small>km</small></b></div>',
      '    <div><span>爬升</span><b>+' + overview.gainM + '<small>m</small></b></div>',
      '    <div><span>站点</span><b>' + ENTRY_VISTA.stations.length + '<small>站</small></b></div>',
      '    <div><span>章回</span><b>4<small>章</small></b></div>',
      '  </div>',
      '  <div class="ev-route-figure"><svg id="ev-route-svg" viewBox="0 0 420 330" role="img" aria-label="泰山御道全线略图与海拔剖面">' + buildRouteSvg() + '</svg></div>',
      '  <div class="ev-route-legend">' + legend + '</div>',
      '  <div class="ev-route-foot"><span>金线 · 自岱庙至日观峰</span><span>一步一景 · 海拔 154 → 1534 m</span></div>',
      '</aside>',
      '<div class="ev-bottom">',
      '  <button id="entry-vista-start" class="ev-btn ev-btn-primary" type="button">启程 · 走进正阳门 <kbd>Enter</kbd></button>',
      '  <button id="entry-vista-close" class="ev-btn" type="button">返回行走 <kbd>Esc</kbd></button>',
      '  <div class="ev-hint" id="entry-vista-hint">山风在耳，御道在前 · Enter 入正阳门</div>',
      '</div>',
    ].join('')
    host.appendChild(layer)
    this.layer = layer

    this.startBtn = layer.querySelector('#entry-vista-start') as HTMLButtonElement | null
    this.closeBtn = layer.querySelector('#entry-vista-close') as HTMLButtonElement | null
    this.startBtn?.addEventListener('click', () => this.cb.onStart())
    this.closeBtn?.addEventListener('click', () => this.cb.onClose())

    // HUD button (visible only on full route where this overlay is mounted)
    const topActions = document.querySelector('.top-actions')
    if (topActions) {
      const btn = document.createElement('button')
      btn.id = 'entry-vista-btn'
      btn.type = 'button'
      btn.className = 'hud-btn'
      btn.textContent = '御道鸟瞰'
      btn.title = '从云上看整条泰山御道（L）'
      btn.addEventListener('click', () => this.cb.onOpen())
      topActions.insertBefore(btn, topActions.firstChild)
      this.hudBtn = btn
    }
  }

  /** Called by the app: show the drawer for the establishing shot or the on-foot overview. */
  show(phase: 'establishing' | 'overview'): void {
    if (!this.layer) return
    this.phase = phase
    this.layer.dataset.phase = phase
    this.layer.classList.remove('is-hidden')
    if (this.startBtn) this.startBtn.innerHTML = '启程 · 走进正阳门 <kbd>Enter</kbd>'
    const hint = this.layer.querySelector('#entry-vista-hint')
    if (hint) hint.textContent = phase === 'establishing' ? '山风在耳，御道在前 · Enter 入正阳门' : '御道一览 · 金色光带即登山之路 · Esc / 返回行走'
  }

  hide(): void {
    this.phase = null
    if (this.layer) {
      this.layer.classList.add('is-hidden')
      this.layer.dataset.phase = ''
    }
  }

  get visible(): boolean { return !!this.layer && !this.layer.classList.contains('is-hidden') }
  get shownPhase(): 'establishing' | 'overview' | null { return this.phase }

  setHudVisible(visible: boolean): void {
    if (!this.hudBtn) return
    this.hudBtn.classList.toggle('is-hidden', !visible)
  }

  setHudActive(active: boolean): void {
    this.hudBtn?.classList.toggle('is-active', active)
  }

  dispose(): void {
    this.layer?.remove()
    this.hudBtn?.remove()
    this.layer = null
    this.hudBtn = null
    this.startBtn = null
    this.closeBtn = null
  }
}
