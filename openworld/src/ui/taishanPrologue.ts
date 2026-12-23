/**
 * 数游泰山 · 泰山序章 — W15 (task-124) loading prologue.
 *
 * Replaces the plain #load-layer card with a full-screen Taishan overture:
 *   layered ink-teal mountain ridges + dawn sun + mist, 「泰山岩岩 / 鲁邦所詹」,
 *   a 26-station "天阶" progress track (chapter caption + station dots + gold bar).
 *
 * Self-contained: own <style>, mounts over #load-layer from app.init() (no main.ts / styles.css edits).
 * The app's existing setLoad() keeps writing #load-phase / #load-detail / #load-percent /
 * #load-bar-inner; app.setLoad() additionally calls updateTaishanPrologue(fraction).
 */
import { MAP_STATIONS, MAP_FULL_ROUTE_S_MAX } from './mapData.ts'

interface PrologueChapter { key: string; roman: string; label: string; line: string; color: string }

/** Chapter captions aligned with the 4 mainline chapters (mapData.chapter). */
export const PROLOGUE_CHAPTERS: PrologueChapter[] = [
  { key: '山麓', roman: '第一幕', label: '山麓晨钟', line: '晨钟初动，岱庙的琉璃瓦映着第一缕天光。', color: '#d9b36c' },
  { key: '红门幽境', roman: '第二幕', label: '红门松石', line: '松涛渐起，红门在望；古柏与碑刻，皆是山门旧事。', color: '#7fae88' },
  { key: '中天云梯', roman: '第三幕', label: '云梯天险', line: '云梯千级，十八盘隐入流云；南天门已在云上。', color: '#eba949' },
  { key: '岱顶天街', roman: '第四幕', label: '岱顶日出', line: '天街在足下，日出在前方；玉皇顶与日观峰，已在望中。', color: '#f5e2b8' },
]

function chapterOf(key: string): PrologueChapter {
  return PROLOGUE_CHAPTERS.find((c) => c.key === key) ?? PROLOGUE_CHAPTERS[0]
}

const TP_STYLE_ID = 'taishan-prologue-style'

const TP_CSS = [
  '#load-layer.tp-layer { display: block; padding: 0; overflow: hidden; z-index: 60; backdrop-filter: none; background: radial-gradient(120% 85% at 66% 68%, rgba(232,192,120,.22), transparent 52%), linear-gradient(180deg, #030b10 0%, #06161d 32%, #0b252c 58%, #163634 78%, #2f4236 100%); font-family: var(--font-sans, "PingFang SC", "Microsoft YaHei", sans-serif); color: #f6eedc; }',
  '#load-layer .tp-sky { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }',
  '#load-layer .tp-sun { position: absolute; left: 64%; top: 61%; width: 620px; height: 620px; transform: translate(-50%, -50%); border-radius: 50%; background: radial-gradient(circle, rgba(255,236,190,.8) 0%, rgba(248,214,150,.32) 18%, rgba(232,192,120,.1) 44%, transparent 70%); filter: blur(3px); animation: tp-breathe 9s ease-in-out infinite alternate; }',
  '@keyframes tp-breathe { from { opacity: .8; transform: translate(-50%, -50%) scale(.96); } to { opacity: 1; transform: translate(-50%, -50%) scale(1.04); } }',
  '#load-layer .tp-ridge { position: absolute; left: 0; bottom: 0; width: 100%; display: block; }',
  '#load-layer .tp-ridge-far { height: 60%; opacity: .9; }',
  '#load-layer .tp-ridge-mid { height: 48%; }',
  '#load-layer .tp-ridge-near { height: 31%; }',
  '#load-layer .tp-mist { position: absolute; left: -15%; width: 130%; height: 150px; pointer-events: none; filter: blur(20px); background: linear-gradient(90deg, transparent, rgba(206,231,216,.16) 35%, rgba(206,231,216,.2) 55%, transparent); animation: tp-mist 22s linear infinite; }',
  '#load-layer .tp-mist-a { bottom: 27%; }',
  '#load-layer .tp-mist-b { bottom: 42%; animation-duration: 31s; animation-direction: reverse; opacity: .7; }',
  '@keyframes tp-mist { from { transform: translateX(-4%); } to { transform: translateX(4%); } }',
  '#load-layer .tp-watermark { position: absolute; right: 3%; top: 4%; z-index: 1; font-family: var(--font-serif, "Noto Serif SC", serif); font-size: clamp(180px, 30vw, 420px); line-height: 1; color: rgba(248,227,173,.045); pointer-events: none; user-select: none; }',
  '#load-layer .tp-frame { position: relative; z-index: 2; width: 100%; height: 100%; max-width: 1440px; margin: 0 auto; padding: clamp(18px, 3.4vh, 34px) clamp(22px, 4.4vw, 64px) clamp(14px, 2.6vh, 26px); display: flex; flex-direction: column; }',
  '#load-layer .tp-head { display: flex; align-items: center; gap: 12px; flex: none; }',
  '#load-layer .tp-seal { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: 3px; background: #a8422e; color: #f7e8cb; font-family: var(--font-serif, serif); font-size: 12px; box-shadow: inset 0 0 0 1px rgba(255,240,220,.22); flex: none; }',
  '#load-layer .tp-brand { font-family: var(--font-serif, serif); font-size: 20px; font-weight: 600; letter-spacing: .16em; color: #fbf3e1; }',
  '#load-layer .tp-rule { display: inline-block; width: 1px; height: 13px; background: var(--line-strong, rgba(233,219,190,.36)); }',
  '#load-layer .tp-brand-sub { color: var(--gold, #e8c078); font-size: 10.5px; letter-spacing: .22em; }',
  '#load-layer .tp-main { flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: center; max-width: 900px; }',
  '#load-layer .tp-eyebrow { color: var(--gold, #e8c078); font-size: 11px; letter-spacing: .3em; font-weight: 600; }',
  '#load-layer .tp-title { margin: 12px 0 4px; font-family: var(--font-serif, "Noto Serif SC", serif); font-weight: 500; font-size: clamp(52px, 7.6vw, 104px); line-height: 1.08; letter-spacing: .14em; color: #fbf3e1; text-shadow: 0 6px 44px rgba(0,0,0,.55); }',
  '#load-layer .tp-title > span { display: block; color: var(--gold, #e8c078); }',
  '#load-layer .tp-source { margin: 0 0 14px; font-family: var(--font-serif, serif); font-size: 12px; letter-spacing: .22em; color: rgba(246,238,220,.5); }',
  '#load-layer .tp-narrative { margin: 0; max-width: 36em; font-family: var(--font-serif, serif); font-size: clamp(14px, 1.35vw, 18px); line-height: 1.9; letter-spacing: .05em; color: rgba(246,238,220,.82); }',
  '#load-layer .tp-track { flex: none; margin-top: 18px; }',
  '#load-layer .tp-track-head { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; }',
  '#load-layer #load-chapter { font-family: var(--font-serif, serif); font-size: 21px; letter-spacing: .16em; color: #fbf3e1; }',
  '#load-layer #load-percent { font-family: var(--font-serif, serif); font-size: 32px; letter-spacing: .04em; color: var(--gold, #e8c078); }',
  '#load-layer .tp-steps { position: relative; display: flex; align-items: center; justify-content: space-between; height: 26px; margin-top: 8px; }',
  '#load-layer .tp-steps::before { content: ""; position: absolute; left: 0; right: 0; top: 50%; height: 1px; background: rgba(232,192,120,.22); }',
  '#load-layer .tp-step { position: relative; width: 13px; height: 13px; display: flex; align-items: center; justify-content: center; flex: none; }',
  '#load-layer .tp-step b { display: block; width: 5px; height: 5px; border-radius: 50%; background: rgba(232,192,120,.28); transition: width .25s, height .25s, background .25s, box-shadow .25s; }',
  '#load-layer .tp-step.is-on b { width: 8px; height: 8px; background: var(--gold, #e8c078); box-shadow: 0 0 10px rgba(232,192,120,.85); }',
  '#load-layer .tp-step.is-current b { width: 12px; height: 12px; background: #f8e3ad; box-shadow: 0 0 0 4px rgba(232,192,120,.16), 0 0 18px rgba(248,227,173,.95); }',
  '#load-layer .tp-steps-labels { position: relative; height: 17px; margin-top: 2px; }',
  '#load-layer .tp-steps-labels span { position: absolute; top: 0; font-size: 10px; letter-spacing: .14em; color: rgba(246,238,220,.55); white-space: nowrap; }',
  '#load-layer .tp-steps-labels span:first-child { left: 0; }',
  '#load-layer .tp-steps-labels span:last-child { right: 0; }',
  '#load-layer .tp-steps-labels span:not(:first-child):not(:last-child) { transform: translateX(-50%); }',
  '#load-layer .tp-phase-row { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; margin: 8px 0 7px; min-height: 18px; }',
  '#load-layer #load-phase { font-family: var(--font-serif, serif); font-size: 14px; letter-spacing: .1em; color: rgba(246,238,220,.86); }',
  '#load-layer #load-detail { font-family: var(--font-mono, monospace); font-size: 10px; letter-spacing: .06em; color: rgba(246,238,220,.38); }',
  '#load-layer .load-bar { height: 2px; width: 100%; background: rgba(255,255,255,.1); overflow: hidden; }',
  '#load-layer #load-bar-inner { height: 100%; width: 0; background: linear-gradient(90deg, #7fae88, #e8c078 60%, #f8e3ad); box-shadow: 0 0 12px rgba(232,192,120,.6); transition: width .18s ease; }',
  '#load-layer .tp-foot { display: flex; justify-content: space-between; gap: 16px; margin-top: 12px; font-size: 10.5px; letter-spacing: .16em; color: rgba(246,238,220,.42); }',
  '@media (max-width: 900px) { #load-layer .tp-foot { display: none; } #load-layer .tp-steps-labels { display: none; } #load-layer .tp-title { font-size: 44px; } }',
].join('\n')
let mounted = false
let stepEls: HTMLElement[] = []
let narrativeEl: HTMLElement | null = null
let chapterEl: HTMLElement | null = null
let lastChapter = ''
let lastCurrent = -1

/** Build the 泰山序章 DOM inside the existing #load-layer (call once at app.init start). */
export function mountTaishanPrologue(): void {
  if (mounted) return
  const layer = document.getElementById('load-layer')
  if (!layer) return
  mounted = true
  if (!document.getElementById(TP_STYLE_ID)) {
    const style = document.createElement('style')
    style.id = TP_STYLE_ID
    style.textContent = TP_CSS
    document.head.appendChild(style)
  }
  layer.classList.add('tp-layer')
  const steps = MAP_STATIONS.map((s, i) => '<i class="tp-step" data-station-id="' + s.id + '" title="' + (i + 1) + '. ' + s.name + ' · ' + s.altitudeM + ' m"><b></b></i>').join('')
  layer.innerHTML = [
    '<div class="tp-sky" aria-hidden="true">',
    '  <div class="tp-sun"></div>',
    '  <svg class="tp-ridge tp-ridge-far" viewBox="0 0 1440 420" preserveAspectRatio="none"><defs><linearGradient id="tp-far" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6f9aa0"/><stop offset="1" stop-color="#2c5055"/></linearGradient></defs><path d="M0 300 C 84 286 122 230 204 238 C 268 244 304 188 366 180 C 428 172 470 216 532 198 C 592 180 634 118 708 112 C 768 108 808 164 872 150 C 936 136 992 84 1062 96 C 1130 108 1180 166 1248 146 C 1318 126 1376 156 1440 136 L1440 420 L0 420 Z" fill="url(#tp-far)"/></svg>',
    '  <div class="tp-mist tp-mist-b"></div>',
    '  <svg class="tp-ridge tp-ridge-mid" viewBox="0 0 1440 420" preserveAspectRatio="none"><defs><linearGradient id="tp-mid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f5f5c"/><stop offset="1" stop-color="#0e2c30"/></linearGradient></defs><path d="M0 286 C 96 270 146 232 236 246 C 318 258 366 200 444 220 C 526 240 574 176 662 190 C 738 202 796 152 876 172 C 956 192 1016 236 1094 214 C 1172 192 1230 238 1308 226 C 1364 216 1408 236 1440 220 L1440 420 L0 420 Z" fill="url(#tp-mid)"/></svg>',
    '  <div class="tp-mist tp-mist-a"></div>',
    '  <svg class="tp-ridge tp-ridge-near" viewBox="0 0 1440 420" preserveAspectRatio="none"><defs><linearGradient id="tp-near" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#123237"/><stop offset="1" stop-color="#030c0f"/></linearGradient></defs><path d="M0 300 C 120 286 190 260 288 278 C 386 296 448 244 548 262 C 648 280 706 258 804 276 C 902 294 978 252 1076 264 C 1176 276 1256 292 1336 270 C 1392 256 1420 272 1440 262 L1440 420 L0 420 Z" fill="url(#tp-near)"/></svg>',
    '  <div class="tp-watermark" aria-hidden="true">泰</div>',
    '</div>',
    '<div class="tp-frame">',
    '  <header class="tp-head">',
    '    <span class="tp-seal">数游</span><strong class="tp-brand">数游泰山</strong><span class="tp-rule"></span><span class="tp-brand-sub">泰山御道 · 一日登顶</span>',
    '  </header>',
    '  <div class="tp-main">',
    '    <div class="tp-eyebrow">泰山序章 · 渐入佳境</div>',
    '    <h1 class="tp-title">泰山岩岩<span>鲁邦所詹</span></h1>',
    '    <p class="tp-source">《诗经 · 鲁颂 · 閟宫》</p>',
    '    <p class="tp-narrative" id="load-narrative">晨钟初动，岱庙的琉璃瓦映着第一缕天光。</p>',
    '  </div>',
    '  <div class="tp-track">',
    '    <div class="tp-track-head"><span id="load-chapter">第一幕 · 山麓晨钟</span><span id="load-percent">0%</span></div>',
    '    <div class="tp-steps" id="load-steps" aria-hidden="true">' + steps + '</div>',
    '    <div class="tp-steps-labels" aria-hidden="true"><span>岱庙</span><span style="left:40%">中天门</span><span style="left:76%">南天门</span><span>日观峰</span></div>',
    '    <div class="tp-phase-row"><span id="load-phase">正在入山…</span><span id="load-detail"></span></div>',
    '    <div class="load-bar"><div id="load-bar-inner"></div></div>',
    '  </div>',
    '  <footer class="tp-foot"><span>岱庙 → 红门 → 中天门 → 十八盘 → 南天门 → 玉皇顶 → 日观峰</span><span>26 站 · 全程 ' + (MAP_FULL_ROUTE_S_MAX / 1000).toFixed(3) + ' km · 海拔 154 → 1534 m</span></footer>',
    '</div>',
  ].join('')
  stepEls = Array.from(layer.querySelectorAll<HTMLElement>('.tp-step'))
  narrativeEl = layer.querySelector('#load-narrative')
  chapterEl = layer.querySelector('#load-chapter')
  lastChapter = ''
  lastCurrent = -1
  updateTaishanPrologue(0)
}

/**
 * Update the 天阶 track from the loading fraction (0..1). Called from app.setLoad().
 * Idempotent & cheap (only toggles classes when the current station changes).
 */
export function updateTaishanPrologue(fraction: number): void {
  if (!mounted) return
  const layer = document.getElementById('load-layer')
  if (!layer) return
  const f = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0))
  layer.style.setProperty('--lp', f.toFixed(3))
  const n = stepEls.length
  if (!n) return
  const current = Math.min(n - 1, Math.max(0, Math.floor(f * n)))
  if (current !== lastCurrent) {
    for (let i = 0; i < n; i++) {
      stepEls[i].classList.toggle('is-on', i <= current)
      stepEls[i].classList.toggle('is-current', i === current)
    }
    lastCurrent = current
  }
  const ch = chapterOf(MAP_STATIONS[current]?.chapter ?? '')
  if (ch.key !== lastChapter) {
    lastChapter = ch.key
    if (chapterEl) chapterEl.textContent = ch.roman + ' · ' + ch.label
    if (narrativeEl) narrativeEl.textContent = ch.line
  }
}

/** Current prologue state for e2e/debug (number of lit dots / chapter caption). */
export function taishanPrologueSnapshot(): { mounted: boolean; steps: number; onSteps: number; chapter: string; narrative: string; progress: number } {
  const layer = document.getElementById('load-layer')
  const on = stepEls.filter((el) => el.classList.contains('is-on')).length
  return {
    mounted,
    steps: stepEls.length,
    onSteps: on,
    chapter: chapterEl ? chapterEl.textContent || '' : '',
    narrative: narrativeEl ? narrativeEl.textContent || '' : '',
    progress: layer ? Number(layer.style.getPropertyValue('--lp') || 0) : 0,
  }
}
