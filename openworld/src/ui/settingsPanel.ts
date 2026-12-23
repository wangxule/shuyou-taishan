import { QUALITY_PRESETS, deriveQualityPreset, qualityPresetDef, qualityPresetPatch, type AudioMixSettings, type GameSettings, type SettingsPatch } from '../core/settings.ts'
import { KEYBIND_ACTIONS, KEYBIND_META, KEYBIND_ACTION_LABELS, DEFAULT_KEYBINDS, assignKeybind, keybindCodeLabel, type KeybindAction } from './keybindings.ts'

/**
 * C settings + pause UI (task-66).
 *
 * SettingsPanel: modal settings layer (quality / camera / sensitivity / volume /
 * accessibility). It is a dumb view + event adapter: every control maps to a
 * SettingsPatch via settingsControlPatch() and the app owns persistence + effects.
 * PauseMenu: the paused-screen card (continue / settings / save).
 * Both mount from code (DOM + one <style>) so index.html/styles.css stay untouched.
 */

export interface SettingsPanelContext {
  qualityNote?: string
  effectiveLine?: string
  /** F save UI (task-87): one-line active-slot summary shown in the 存档 section. */
  saveSummary?: string
  /** task-99: live effective readout for the panorama section (render size / DPR / LOD / HUD). */
  panoLiveLine?: string
}

export interface SettingsPanelCallbacks {
  onChange(patch: SettingsPatch): void
  onReset(): void
  onClose(): void
  /** F save UI: open the save manager overlay (settings → 存档). */
  onSaveManager?: () => void
}

export interface PauseMenuCallbacks {
  onResume(): void
  onSettings(): void
  onSave(): void
  /** F save UI: open the save manager overlay (pause → 存档). */
  onSaveManager?: () => void
}

export interface PauseMenuContext {
  routeTitle?: string
  s?: number
  routeMaxS?: number
}

export const VOLUME_BUSES = ['master', 'music', 'ambience', 'sfx', 'voice', 'ui'] as const
export type VolumeBus = typeof VOLUME_BUSES[number]
export const VOLUME_LABELS: Record<VolumeBus, string> = { master: '总音量', music: '音乐', ambience: '环境', sfx: '音效', voice: '语音', ui: '界面' }

export function formatFovDegrees(fov: number): string {
  const deg = Number.isFinite(fov) ? fov * 180 / Math.PI : 0
  return Math.round(deg) + '°'
}
export function formatPercent(value: number): string {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) + '%'
}
export function formatMeters(value: number): string {
  return Math.round(Number.isFinite(value) ? value : 0) + ' m'
}

/** task-99: section anchors used by the sticky in-dialog index + the section ids. */
export const SETTINGS_SECTIONS = [
  { id: 'set-sec-pano', label: '山行画境' },
  { id: 'set-sec-quality', label: '画境档位' },
  { id: 'set-sec-camera', label: '观景' },
  { id: 'set-sec-audio', label: '声音' },
  { id: 'set-sec-access', label: '体贴' },
  { id: 'set-sec-save', label: '行记' },
  { id: 'set-sec-keys', label: '按键' },
] as const

/** W14: narrative preset hints (the core preset hints still carry engineer-facing LOD/GPU terms). */
export const PRESET_UI_HINTS: Record<string, string> = {
  cinematic: '电影级全景 · 优先画境 · 100% 精细 · 视距 1400 m · 近景 90 m · 山客 120 m',
  balanced: '默认均衡 · 自动画境 · 100% 精细 · 视距 1400 m · 近景 60 m · 山客 120 m',
  performance: '流畅优先 · 省画境 · 70% 精细 · 视距 600 m · 近景 30 m · 山客 70 m',
}

/**
 * Map one settings control id + raw value to the SettingsPatch the app applies.
 * Pure + unit-testable: the DOM event adapter below calls exactly this function.
 * Returns null for unknown controls or non-numeric range input.
 */
export function settingsControlPatch(controlId: string, raw: string | boolean): SettingsPatch | null {
  switch (controlId) {
    case 'settings-preset':
      return qualityPresetPatch(String(raw))
    case 'settings-quality':
      return { quality: raw === 'high' || raw === 'standard' ? raw : 'auto' }
    case 'settings-viewmode':
      return { viewMode: raw === 'third' ? 'third' : 'first' }
    case 'settings-fov': {
      const n = raw === '' ? NaN : Number(raw); return Number.isFinite(n) ? { fov: n } : null
    }
    case 'settings-sensitivity': {
      const n = raw === '' ? NaN : Number(raw); return Number.isFinite(n) ? { sensitivity: n } : null
    }
    case 'settings-render-scale': {
      const n = raw === '' ? NaN : Number(raw); return Number.isFinite(n) ? { renderScale: n } : null
    }
    case 'settings-view-distance': {
      const n = raw === '' ? NaN : Number(raw); return Number.isFinite(n) ? { viewDistanceM: n } : null
    }
    case 'settings-lod-distance': {
      const n = raw === '' ? NaN : Number(raw); return Number.isFinite(n) ? { landmarkLodDistanceM: n } : null
    }
    case 'settings-npc-distance': {
      const n = raw === '' ? NaN : Number(raw); return Number.isFinite(n) ? { npcViewDistanceM: n } : null
    }
    case 'settings-twhud': return { showTimeWeatherHud: raw === true }
    case 'settings-time-cycle': return { timeCycleEnabled: raw === true }
    case 'settings-weather-enabled': return { weatherEnabled: raw === true }
    case 'settings-moonlight': return { moonlightEnabled: raw === true }
    case 'settings-inverty': return { invertY: raw === true }
    case 'settings-muted': return { volume: { muted: raw === true } }
    case 'settings-reduced-motion': return { reducedMotion: raw === true }
    case 'settings-subtitle': return { showSubtitle: raw === true }
    case 'settings-autoguide': return { autoGuide: raw === true }
    case 'settings-guidesubtitles': return { guideSubtitles: raw === true }
    case 'settings-textsize': return { textSize: raw === 'large' ? 'large' : 'normal' }
    case 'settings-highcontrast': return { highContrast: raw === true }
    default: break
  }
  const m = /^settings-vol-([a-z]+)$/.exec(controlId)
  if (m && (VOLUME_BUSES as readonly string[]).includes(m[1])) {
    const n = raw === '' ? NaN : Number(raw)
    if (!Number.isFinite(n)) return null
    const volume: Partial<AudioMixSettings> = {}
    volume[m[1] as VolumeBus] = n
    return { volume }
  }
  return null
}

export const SETTINGS_UI_CSS = `
/* ---- shared pause/settings card look ---- */
#pause-layer, #settings-layer { position: absolute; inset: 0; display: grid; place-items: center; padding: 24px; color: var(--ink, #f3ead6); font-family: ui-sans-serif, system-ui, "PingFang SC", "Microsoft YaHei", sans-serif; }
#pause-layer { z-index: 40; background: radial-gradient(circle at 50% 32%, rgba(12, 22, 28, .62), rgba(3, 7, 10, .86)); backdrop-filter: blur(7px); font-size: 15px; }
#settings-layer { z-index: 50; background: rgba(3, 7, 10, .82); backdrop-filter: blur(6px); overflow: auto; align-items: start; font-size: 14px; }
#pause-layer.is-hidden, #settings-layer.is-hidden { display: none !important; }
.ps-card { width: min(640px, 100%); border: 1px solid var(--line, rgba(238, 222, 190, .2)); border-top: 2px solid var(--gold, #e8c078); background: linear-gradient(180deg, rgba(13, 26, 34, .97), rgba(9, 18, 24, .97)); padding: 30px 32px 24px; box-shadow: 0 24px 80px rgba(0, 0, 0, .55); position: relative; }
.pause-card { width: min(560px, 100%); padding-top: 34px; }
.pause-card::after { content: '岱'; position: absolute; right: 26px; bottom: 20px; width: 40px; height: 40px; display: grid; place-items: center; border: 1px solid rgba(184, 72, 47, .7); color: rgba(220, 120, 94, .8); font-family: var(--font-serif, serif); font-size: 20px; border-radius: 3px; opacity: .8; }
.settings-card { width: min(900px, 100%); margin: 0 auto; }
.ps-eyebrow { font-size: .72em; letter-spacing: .26em; color: var(--gold, #e8c078); font-weight: 600; }
.ps-title { margin: .32em 0 .28em; font: 500 2.5em/1.12 var(--font-serif, "Noto Serif SC", "Songti SC", serif); letter-spacing: .14em; color: #fbf3e1; }
.ps-sub { margin: 0 0 1em; color: var(--muted, rgba(240, 231, 212, .68)); font-size: .88em; line-height: 1.85; font-family: var(--font-serif, serif); letter-spacing: .04em; }
.pause-progress { margin: 0 0 1.4em; padding: .7em .9em; border-left: 2px solid var(--gold, #e7bd70); background: rgba(255, 255, 255, .035); font-size: .82em; color: rgba(246, 236, 214, .82); line-height: 1.7; }
.ps-actions { display: flex; flex-wrap: wrap; gap: .6em; margin: .4em 0 .9em; }
.ps-btn { border: 1px solid var(--line, rgba(238, 222, 190, .2)); background: rgba(8, 16, 22, .66); color: #f3ead6; padding: .64em 1.05em; font-size: .92em; letter-spacing: .05em; cursor: pointer; border-radius: 2px; }
.ps-btn:hover { border-color: var(--gold, #e7bd70); color: #fff3d3; }
.ps-btn.is-primary { background: linear-gradient(180deg, #f3d998, #d2a757); color: #20180e; border-color: transparent; font-weight: 700; }
.ps-btn kbd { border-color: rgba(240, 220, 180, .32); color: inherit; background: rgba(0, 0, 0, .2); margin-left: .4em; }
.ps-note, .ps-hint { color: var(--muted, rgba(240, 231, 212, .68)); font-size: .78em; line-height: 1.8; margin: .3em 0; }
.ps-check { display: flex; align-items: center; gap: .55em; font-size: .88em; color: #f0e6d2; padding: .3em 0; cursor: pointer; }
.ps-check input { accent-color: #e7bd70; width: 1.05em; height: 1.05em; }
.ps-toggle-grid { display: grid; grid-template-columns: 1fr 1fr; gap: .1em 1.6em; margin: .25em 0 .1em; }
.ps-toggle-grid .ps-check { font-size: .84em; }
.settings-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1em; }
.settings-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1.1em 2em; margin-top: .7em; }
.ps-section { border: 1px solid var(--line, rgba(238, 222, 190, .2)); background: rgba(255, 255, 255, .022); padding: .9em 1em .7em; }
.ps-section-wide { grid-column: 1 / -1; }
.ps-section h3 { margin: 0 0 .6em; font: 600 .78em/1.4 ui-sans-serif, system-ui, sans-serif; letter-spacing: .18em; color: var(--gold, #e7bd70); text-transform: uppercase; }
.ps-row { display: grid; grid-template-columns: 8.4em 1fr; align-items: center; gap: .7em; font-size: .86em; color: #f0e6d2; padding: .28em 0; }
.ps-row > span { line-height: 1.5; }
.ps-row output { color: var(--gold, #e7bd70); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .92em; margin-left: .25em; }
.ps-row input[type=range] { width: 100%; accent-color: #e7bd70; }
.ps-select { background: rgba(4, 10, 14, .9); color: #f3ead6; border: 1px solid var(--line, rgba(238, 222, 190, .2)); padding: .32em .4em; font-size: .96em; width: 100%; }
.settings-access { display: grid; grid-template-columns: 1fr 1fr; gap: .2em 1.6em; }
.settings-access .ps-row { grid-template-columns: 6.4em 1fr; }
.settings-foot { display: flex; align-items: center; flex-wrap: wrap; gap: .8em; margin-top: 1.1em; padding-top: .9em; border-top: 1px solid var(--line, rgba(238, 222, 190, .2)); }
.settings-foot .ps-hint { margin: 0; }
.settings-title-btn { background: none; border: 0; border-bottom: 1px solid rgba(231, 189, 112, .45); cursor: pointer; padding: 0 0 3px; display: inline-block; font-size: 11.5px; letter-spacing: .08em; color: var(--gold, #e8c078); }
body:not(.is-playing) #photo-open-btn { display: none; }

/* ---- task-99 panorama config section + sticky section index ---- */
.settings-index { display: flex; flex-wrap: wrap; gap: .32em; margin: .1em 0 .9em; padding: .45em 0 .5em; border-top: 1px solid var(--line, rgba(238, 222, 190, .2)); border-bottom: 1px solid var(--line, rgba(238, 222, 190, .2)); position: sticky; top: 0; z-index: 2; background: rgba(9, 16, 21, .97); }
.ps-chip { border: 1px solid var(--line, rgba(238, 222, 190, .2)); background: rgba(255, 255, 255, .03); color: #efe4cd; font-size: .76em; letter-spacing: .04em; padding: .32em .7em; cursor: pointer; }
.ps-chip:hover, .ps-chip:focus-visible { border-color: var(--gold, #e7bd70); color: #fff3d3; }
.ps-badge { display: inline-block; margin-left: .55em; padding: .12em .5em; border: 1px solid rgba(231, 189, 112, .42); border-radius: 999px; font-size: .66em; font-weight: 500; letter-spacing: .06em; color: var(--gold, #e7bd70); vertical-align: middle; text-transform: none; }
.ps-badge.is-reload { color: rgba(240, 231, 212, .68); border-color: rgba(238, 222, 190, .25); }
.pano-config { border-color: rgba(231, 189, 112, .42); background: linear-gradient(135deg, rgba(231, 189, 112, .07), rgba(255, 255, 255, .018) 55%); }
.pano-head { display: grid; grid-template-columns: minmax(0, 1fr) minmax(210px, 320px); gap: .5em 1.2em; align-items: start; }
.pano-head h3 { margin-bottom: .25em; }
.pano-preset { grid-template-columns: 5em 1fr; margin-top: .05em; }
.pano-tuning { display: grid; grid-template-columns: 1fr 1fr; gap: .1em 1.6em; margin-top: .55em; }
.pano-tuning .ps-row { grid-template-columns: 9.6em 1fr; }
.pano-live { margin: .55em 0 .15em; color: var(--gold, #e7bd70); font-size: .75em; }
.pano-note { margin: .1em 0 .35em; }
.ps-section { scroll-margin-top: 48px; }
#settings-layer :focus-visible { outline: 2px solid var(--gold, #e7bd70); outline-offset: 2px; }

/* ---- C keybind remap (task-73) ---- */
.kb-grid { display: grid; grid-template-columns: 1fr 1fr; gap: .1em 1.6em; }
.kb-row { display: grid; grid-template-columns: 6.6em 3.4em 1fr; align-items: center; gap: .5em; padding: .18em 0; font-size: .86em; color: #f0e6d2; }
.kb-row .kb-code { text-align: center; padding: .12em .45em; border: 1px solid rgba(240, 220, 180, .4); background: rgba(0, 0, 0, .35); color: var(--gold, #e7bd70); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .95em; }
.kb-row .kb-edit { justify-self: start; padding: .22em .7em; font-size: .88em; }
.kb-row.is-capturing .kb-code { border-color: var(--gold, #e7bd70); background: rgba(231, 189, 112, .18); }
.kb-row.is-capturing .kb-edit { border-color: var(--gold, #e7bd70); color: #fff3d3; }
.kb-foot { display: flex; flex-wrap: wrap; align-items: center; gap: .7em; margin-top: .55em; }
.kb-foot .ps-hint { margin: 0; }

/* ---- accessibility + screen-level body classes ---- */
body.is-paused #hud-root, body.is-paused #gameplay-root { display: none !important; }
body.a11y-high-contrast { --ink: #ffffff; --muted: #f2f2f2; --gold: #ffd968; --line: rgba(255, 255, 255, .62); --panel: rgba(0, 0, 0, .93); }
body.a11y-high-contrast .ps-card { background: #04070a; border-color: #ffffff; }
body.a11y-high-contrast .ps-section { background: #04070a; border-color: rgba(255, 255, 255, .5); }
body.a11y-high-contrast .ps-sub, body.a11y-high-contrast .ps-note, body.a11y-high-contrast .ps-hint { color: #f2f2f2; }
body.a11y-reduced-motion *, body.a11y-reduced-motion *::before, body.a11y-reduced-motion *::after { animation-duration: .001ms !important; animation-iteration-count: 1 !important; transition-duration: .001ms !important; scroll-behavior: auto !important; }
body.a11y-text-large #settings-layer { font-size: 17px; }
body.a11y-text-large #pause-layer { font-size: 18px; }
body.a11y-no-subtitle #hud-hint, body.a11y-no-subtitle #toast { display: none !important; }
/* task-99: showTimeWeatherHud=false hides only the HUD strip; the world clock keeps ticking. */
body.hud-no-timeweather #gp-twhud { display: none !important; }

@media (max-width: 720px) {
  .settings-grid, .settings-access, .kb-grid, .ps-toggle-grid { grid-template-columns: 1fr; }
  .pano-head, .pano-tuning { grid-template-columns: 1fr; }
  .ps-card { padding: 22px 18px 18px; }
  #pause-layer, #settings-layer { padding: 12px; }
}
`

const SETTINGS_STYLE_ID = 'c-settings-ui-style'
const KEYBIND_STATUS_HINT = '点击「更改」后按下新键；Esc 取消。Esc / WASD / Shift / 空格 / 方向键 / 1–9 为固定操控键。'

function digit(v: number, digits = 2): string { return Number.isFinite(v) ? v.toFixed(digits) : '—' }

export class SettingsPanel {
  private readonly cb: SettingsPanelCallbacks
  private root: HTMLElement | null = null
  private els: Record<string, HTMLElement> = {}
  private ctx: SettingsPanelContext = {}
  private lastSettings: GameSettings | null = null
  private capturing: KeybindAction | null = null
  private captureHandler: ((event: KeyboardEvent) => void) | null = null
  private previouslyFocused: HTMLElement | null = null

  constructor(callbacks: SettingsPanelCallbacks) { this.cb = callbacks }

  /** Idempotent: builds #settings-layer, injects the shared style, inserts HUD/title entry buttons. */
  mount(): void {
    if (this.root) return
    const host = document.getElementById('stage') ?? document.body
    if (!document.getElementById(SETTINGS_STYLE_ID)) {
      const style = document.createElement('style')
      style.id = SETTINGS_STYLE_ID
      style.textContent = SETTINGS_UI_CSS
      document.head.appendChild(style)
    }
    const root = document.createElement('section')
    root.id = 'settings-layer'
    root.className = 'is-hidden'
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-label', '设置')
    root.setAttribute('data-open', 'false')
    root.innerHTML = [
      '<div class="ps-card settings-card">',
      '  <div class="settings-head"><div><div class="ps-eyebrow">数游泰山 · 山行设置</div><h2 class="ps-title">山行设置</h2></div>',
      '    <button id="settings-close" type="button" class="ps-btn">关闭 <kbd>Esc</kbd></button></div>',
      '  <p class="ps-sub" id="settings-effective">—</p>',
      '  <nav class="settings-index" aria-label="设置分区">' + SETTINGS_SECTIONS.map((s) => '<button type="button" class="ps-chip" data-settings-jump="' + s.id + '">' + s.label + '</button>').join('') + '</nav>',
      '  <div class="settings-grid">',
      '    <section class="ps-section ps-section-wide pano-config" id="set-sec-pano" aria-labelledby="settings-pano-title">',
      '      <div class="pano-head"><div>',
      '        <h3 id="settings-pano-title">山行画境 <span class="ps-badge">即时</span><span class="ps-badge is-reload">下次载入生效</span></h3>',
      '        <p class="ps-note pano-note" id="settings-preset-hint">—</p>',
      '        <p class="ps-note">预设一键配好画境后端、画面精细、远山视距、近景细刻与山客可见；再单项微调，即为「自定义」。</p>',
      '      </div>',
      '        <label class="ps-row pano-preset"><span>画境预设</span>',
      '          <select id="settings-preset" class="ps-select" aria-describedby="settings-preset-hint">' + QUALITY_PRESETS.map((p) => '<option value="' + p.id + '">' + p.label + '</option>').join('') + '<option value="custom" disabled>自定义</option></select></label>',
      '      </div>',
      '      <div class="pano-tuning">',
      '        <label class="ps-row"><span>画面精细度 <output id="settings-render-scale-out" for="settings-render-scale">—</output></span>',
      '          <input id="settings-render-scale" type="range" min="0.50" max="1.50" step="0.05" /></label>',
      '        <label class="ps-row"><span>远山视距 <output id="settings-view-distance-out" for="settings-view-distance">—</output></span>',
      '          <input id="settings-view-distance" type="range" min="300" max="1400" step="50" /></label>',
      '        <label class="ps-row"><span>近景细刻距离 <output id="settings-lod-distance-out" for="settings-lod-distance">—</output></span>',
      '          <input id="settings-lod-distance" type="range" min="20" max="120" step="5" /></label>',
      '        <label class="ps-row"><span>山客可见距离 <output id="settings-npc-distance-out" for="settings-npc-distance">—</output></span>',
      '          <input id="settings-npc-distance" type="range" min="40" max="120" step="10" /></label>',
      '      </div>',
      '      <div class="ps-toggle-grid" id="settings-timeweather-toggles">',
      '        <label class="ps-check"><input id="settings-time-cycle" type="checkbox" /> <span>昼夜流转（关：定格白昼 10:00，天色长明）</span></label>',
      '        <label class="ps-check"><input id="settings-weather-enabled" type="checkbox" /> <span>天气变化（关：常晴，不再雨雾雪）</span></label>',
      '        <label class="ps-check"><input id="settings-moonlight" type="checkbox" /> <span>夜间月光（关：回归旧暗夜）</span></label>',
      '        <label class="ps-check"><input id="settings-twhud" type="checkbox" /> <span>界面显示节气 · 天气状态条</span></label>',
      '      </div>',
      '      <p class="ps-note pano-live" id="settings-pano-live">—</p>',      '    </section>',
      '    <section class="ps-section" id="set-sec-quality" aria-label="画境档位">',
      '      <h3>画境档位 <span class="ps-badge is-reload">下次载入</span></h3>',
      '      <label class="ps-row"><span>画质档位</span>',
      '        <select id="settings-quality" class="ps-select">',
      '          <option value="auto">自动 · 量力而行</option>',
      '          <option value="high">极致画境</option>',
      '          <option value="standard">标准画境</option>',
      '        </select></label>',
      '      <p class="ps-note" id="settings-quality-note">—</p>',
      '    </section>',
      '    <section class="ps-section" id="set-sec-camera" aria-label="观景">',
      '      <h3>观景 <span class="ps-badge">即时</span></h3>',
      '      <label class="ps-row"><span>观景视角</span>',
      '        <select id="settings-viewmode" class="ps-select"><option value="first">第一人称 · 身临其境</option><option value="third">第三人称 · 回望身影</option></select></label>',
      '      <label class="ps-row"><span>视野宽窄 <output id="settings-fov-out" for="settings-fov">—</output></span>',
      '        <input id="settings-fov" type="range" min="0.70" max="1.50" step="0.01" /></label>',
      '      <label class="ps-row"><span>鼠标灵敏度 <output id="settings-sensitivity-out" for="settings-sensitivity">—</output></span>',
      '        <input id="settings-sensitivity" type="range" min="0.2" max="3" step="0.05" /></label>',
      '      <label class="ps-check"><input id="settings-inverty" type="checkbox" /> <span>反转 Y 轴（上下看）</span></label>',
      '    </section>',
      '    <section class="ps-section ps-section-wide" id="set-sec-audio" aria-label="声音">',
      '      <h3>声音 <span class="ps-badge">即时</span></h3>',
      ...VOLUME_BUSES.map((bus) => '      <label class="ps-row"><span>' + VOLUME_LABELS[bus] + ' <output id="settings-vol-' + bus + '-out">—</output></span><input id="settings-vol-' + bus + '" type="range" min="0" max="1" step="0.01" /></label>'),
      '      <label class="ps-check"><input id="settings-muted" type="checkbox" /> <span>静音（各声道音量照旧，取消即复）</span></label>',
      '      <label class="ps-check"><input id="settings-autoguide" type="checkbox" /> <span>到点自动解说（走近 26 站与碑刻古建，自起解语）</span></label>',
      '      <label class="ps-check"><input id="settings-guidesubtitles" type="checkbox" /> <span>自动解说字幕（行走时于右下仪表上方单行显示）</span></label>',
      '    </section>',
      '    <section class="ps-section ps-section-wide" id="set-sec-access" aria-label="体贴">',
      '      <h3>体贴 <span class="ps-badge">即时</span></h3>',
      '      <div class="settings-access">',
      '        <label class="ps-check"><input id="settings-reduced-motion" type="checkbox" /> <span>减少动效（关闭过渡动画）</span></label>',
      '        <label class="ps-check"><input id="settings-highcontrast" type="checkbox" /> <span>高对比度界面</span></label>',
      '        <label class="ps-check"><input id="settings-subtitle" type="checkbox" /> <span>显示提示字幕（引导与提示条）</span></label>',
      '        <label class="ps-row"><span>文字大小</span><select id="settings-textsize" class="ps-select"><option value="normal">标准</option><option value="large">大号</option></select></label>',
      '      </div>',
      '    </section>',
      '    <section class="ps-section ps-section-wide" id="set-sec-save" aria-label="行记">',
      '      <h3>行记 · 存档</h3>',
      '      <p class="ps-note" id="settings-save-summary">—</p>',
      '      <div class="ps-actions"><button id="settings-save-btn" type="button" class="ps-btn">打开行记与存档</button></div>',
      '    </section>',
      '    <section class="ps-section ps-section-wide" id="set-sec-keys" aria-label="按键">',
      '      <h3>按键（可重绑） <span class="ps-badge">即时</span></h3>',
      '      <div class="kb-grid">',
      ...KEYBIND_META.map((m) => '        <div class="kb-row" data-keybind-row="' + m.action + '"><span class="kb-label" title="' + m.hint + '">' + m.label + '</span><kbd class="kb-code" data-keybind-code="' + m.action + '">' + keybindCodeLabel(m.defaultCode) + '</kbd><button id="settings-keybind-' + m.action + '" type="button" class="ps-btn kb-edit" data-keybind-edit="' + m.action + '">更改</button></div>'),
      '      </div>',
      '      <div class="kb-foot"><button id="settings-keybinds-reset" type="button" class="ps-btn">恢复默认键位</button>',
      '        <span class="ps-hint" id="settings-keybind-status" aria-live="polite">' + KEYBIND_STATUS_HINT + '</span></div>',
      '    </section>',
      '  </div>',
      '  <div class="settings-foot"><button id="settings-reset" type="button" class="ps-btn">恢复默认</button>',
      '    <span class="ps-hint">除「画境档位」需下次载入外，其余即时生效并存于此机；「恢复默认」还原全部。</span></div>',
      '</div>',
    ].join('')
    host.appendChild(root)
    this.root = root
    for (const el of root.querySelectorAll<HTMLElement>('[id]')) this.els[el.id] = el
    root.addEventListener('input', (event) => this.onControlEvent(event))
    root.addEventListener('change', (event) => this.onControlEvent(event))
    root.addEventListener('click', (event) => this.onClick(event))
    root.addEventListener('keydown', (event) => this.onDialogKeyDown(event))
    this.mountEntryButtons()
  }

  /** Adds HUD 设置/拍照 buttons + a title-screen settings entry (idempotent). */
  private mountEntryButtons(): void {
    const actions = document.querySelector('.top-actions')
    if (actions && !document.getElementById('settings-open-btn')) {
      const settingsBtn = document.createElement('button')
      settingsBtn.id = 'settings-open-btn'
      settingsBtn.type = 'button'
      settingsBtn.className = 'hud-btn'
      settingsBtn.textContent = '设置'
      const photoBtn = document.createElement('button')
      photoBtn.id = 'photo-open-btn'
      photoBtn.type = 'button'
      photoBtn.className = 'hud-btn'
      photoBtn.textContent = '留影 P'
      const fs = document.getElementById('fullscreen-btn')
      if (fs && fs.parentElement === actions) actions.insertBefore(photoBtn, fs)
      else actions.appendChild(photoBtn)
      if (fs && fs.parentElement === actions) actions.insertBefore(settingsBtn, fs)
      else actions.appendChild(settingsBtn)
    }
    if (!document.getElementById('settings-title-btn')) {
      const btn = document.createElement('button')
      btn.id = 'settings-title-btn'
      btn.type = 'button'
      btn.className = 'quiet-link settings-title-btn'
      btn.textContent = '山行设置 · 画境 / 观景 / 声音 / 按键'
      const qs = document.getElementById('quality-switch')
      const card = document.querySelector('.start-card')
      if (qs && qs.parentElement) qs.parentElement.insertBefore(btn, qs)
      else card?.appendChild(btn)
    }
    if (!document.getElementById('start-photo-hint')) {
      const hint = document.createElement('p')
      hint.id = 'start-photo-hint'
      hint.className = 'start-note'
      hint.textContent = '途中按 Esc 可暂歇 · 按 P 留影 · 按 U 听山 · 设置可于标题或暂歇时打开'
      const keys = document.querySelector('.start-card .keys')
      if (keys && keys.parentElement) keys.parentElement.insertBefore(hint, keys)
      else document.querySelector('.start-card')?.appendChild(hint)
    }
  }

  isOpen(): boolean { return !!this.root && !this.root.classList.contains('is-hidden') }

  open(settings: GameSettings, ctx: SettingsPanelContext = {}): void {
    if (!this.root) this.mount()
    if (!this.isOpen()) {
      const active = typeof document !== 'undefined' ? document.activeElement : null
      this.previouslyFocused = active instanceof HTMLElement && active !== document.body ? active : null
    }
    this.ctx = ctx
    this.capturing = null
    this.stopCaptureListener()
    this.root?.classList.remove('is-hidden')
    this.root?.setAttribute('data-open', 'true')
    this.setKeybindStatus(KEYBIND_STATUS_HINT)
    this.render(settings, ctx)
    if (this.root) this.root.scrollTop = 0
    // Move keyboard focus into the dialog (aria-modal) without stealing page scroll.
    try { this.els['settings-close']?.focus({ preventScroll: true }) } catch { /* focus is best effort */ }
  }

  close(): void {
    const wasOpen = this.isOpen()
    this.capturing = null
    this.stopCaptureListener()
    this.root?.classList.add('is-hidden')
    this.root?.setAttribute('data-open', 'false')
    if (wasOpen) {
      const prev = this.previouslyFocused
      this.previouslyFocused = null
      if (prev && prev.isConnected) window.setTimeout(() => { if (prev.isConnected) { try { prev.focus({ preventScroll: true }) } catch { /* best effort */ } } }, 0)
    }
  }

  private onClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null
    if (!target) return
    const jump = target.closest('[data-settings-jump]') as HTMLElement | null
    if (jump && jump.dataset.settingsJump) {
      const section = document.getElementById(jump.dataset.settingsJump)
      const reduce = document.body.classList.contains('a11y-reduced-motion')
      if (section) section.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
      return
    }
    if (target.closest('#settings-close')) { this.cb.onClose(); return }
    if (target.closest('#settings-reset')) { this.cancelCapture(); this.cb.onReset(); this.setKeybindStatus(KEYBIND_STATUS_HINT); return }
    if (target.closest('#settings-keybinds-reset')) { this.resetKeybinds(); return }
    if (target.closest('#settings-save-btn')) { this.cancelCapture(); this.cb.onSaveManager?.(); return }
    const edit = target.closest('[data-keybind-edit]') as HTMLElement | null
    if (edit && edit.dataset.keybindEdit) { this.startCapture(edit.dataset.keybindEdit as KeybindAction); return }
  }

  private onControlEvent(event: Event): void {
    const target = event.target as HTMLInputElement | HTMLSelectElement | null
    if (!target || !target.id) return
    const isRange = target instanceof HTMLInputElement && target.type === 'range'
    if (event.type === 'input' && !isRange) return
    if (event.type === 'change' && isRange) return
    const value = target instanceof HTMLInputElement && target.type === 'checkbox' ? target.checked : target.value
    const patch = settingsControlPatch(target.id, value)
    if (patch) this.cb.onChange(patch)
    else if (target.id === 'settings-preset' && this.lastSettings) this.render(this.lastSettings, this.ctx)
  }

  /** Idempotent render from the app's settings snapshot + runtime context. */
  render(settings: GameSettings, ctx: SettingsPanelContext = this.ctx): void {
    if (!this.root) return
    this.ctx = ctx
    this.lastSettings = settings
    const active = typeof document !== 'undefined' ? document.activeElement : null
    const setVal = (id: string, value: string): void => {
      const el = this.els[id] as HTMLInputElement | HTMLSelectElement | undefined
      if (!el) return
      if (el === active && el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'range') return
      el.value = value
    }
    const setChecked = (id: string, value: boolean): void => {
      const el = this.els[id] as HTMLInputElement | undefined
      if (el) el.checked = value
    }
    const setText = (id: string, value: string): void => { const el = this.els[id]; if (el) el.textContent = value }
    setVal('settings-quality', settings.quality)
    const preset = deriveQualityPreset(settings)
    const presetDef = qualityPresetDef(preset)
    setVal('settings-preset', preset)
    setText('settings-preset-hint', presetDef ? (PRESET_UI_HINTS[presetDef.id] ?? presetDef.hint) : '自定义：已偏离预设；可继续单项微调，或重新选择预设。')
    setVal('settings-render-scale', String(settings.renderScale))
    setText('settings-render-scale-out', formatPercent(settings.renderScale))
    setVal('settings-view-distance', String(settings.viewDistanceM))
    setText('settings-view-distance-out', formatMeters(settings.viewDistanceM))
    setVal('settings-lod-distance', String(settings.landmarkLodDistanceM))
    setText('settings-lod-distance-out', formatMeters(settings.landmarkLodDistanceM))
    setVal('settings-npc-distance', String(settings.npcViewDistanceM))
    setText('settings-npc-distance-out', formatMeters(settings.npcViewDistanceM))
    setChecked('settings-twhud', settings.showTimeWeatherHud)
    setChecked('settings-time-cycle', settings.timeCycleEnabled !== false)
    setChecked('settings-weather-enabled', settings.weatherEnabled !== false)
    setChecked('settings-moonlight', settings.moonlightEnabled !== false)
    setText('settings-pano-live', ctx.panoLiveLine ?? '—')
    setVal('settings-viewmode', settings.viewMode)
    setVal('settings-fov', String(settings.fov))
    setText('settings-fov-out', formatFovDegrees(settings.fov))
    setVal('settings-sensitivity', String(settings.sensitivity))
    setText('settings-sensitivity-out', digit(settings.sensitivity) + '×')
    setChecked('settings-inverty', settings.invertY)
    for (const bus of VOLUME_BUSES) {
      setVal('settings-vol-' + bus, String(settings.volume[bus]))
      setText('settings-vol-' + bus + '-out', formatPercent(settings.volume[bus]))
    }
    setChecked('settings-muted', settings.volume.muted)
    setChecked('settings-autoguide', settings.autoGuide)
    setChecked('settings-guidesubtitles', settings.guideSubtitles)
    setChecked('settings-reduced-motion', settings.reducedMotion)
    setChecked('settings-highcontrast', settings.highContrast)
    setChecked('settings-subtitle', settings.showSubtitle)
    setVal('settings-textsize', settings.textSize)
    setText('settings-quality-note', ctx.qualityNote ?? '画质档在下次载入时生效。')
    setText('settings-effective', ctx.effectiveLine ?? '—')
    setText('settings-save-summary', ctx.saveSummary ?? '—')
    this.root.setAttribute('data-quality', settings.quality)
    this.root.setAttribute('data-viewmode', settings.viewMode)
    this.root.setAttribute('data-textsize', settings.textSize)
    this.root.setAttribute('data-highcontrast', String(settings.highContrast))
    this.root.setAttribute('data-reduced-motion', String(settings.reducedMotion))
    this.root.setAttribute('data-preset', preset)
    this.root.setAttribute('data-show-twhud', String(settings.showTimeWeatherHud))
    this.root.setAttribute('data-time-cycle', String(settings.timeCycleEnabled !== false))
    this.root.setAttribute('data-weather-enabled', String(settings.weatherEnabled !== false))
    this.root.setAttribute('data-moonlight', String(settings.moonlightEnabled !== false))
    this.root.setAttribute('data-autoguide', String(settings.autoGuide))
    this.root.setAttribute('data-guidesubtitles', String(settings.guideSubtitles))
    // Accessible value text for the panorama + camera ranges (the visible <output> is for sighted users).
    const setValueText = (id: string, value: string): void => { this.els[id]?.setAttribute('aria-valuetext', value) }
    setValueText('settings-render-scale', formatPercent(settings.renderScale))
    setValueText('settings-view-distance', formatMeters(settings.viewDistanceM))
    setValueText('settings-lod-distance', formatMeters(settings.landmarkLodDistanceM))
    setValueText('settings-npc-distance', formatMeters(settings.npcViewDistanceM))
    setValueText('settings-fov', formatFovDegrees(settings.fov))
    setValueText('settings-sensitivity', digit(settings.sensitivity) + '×')
    for (const action of KEYBIND_ACTIONS) {
      const codeEl = this.root.querySelector<HTMLElement>('[data-keybind-code="' + action + '"]')
      if (codeEl) {
        codeEl.textContent = keybindCodeLabel(settings.keybinds[action])
        codeEl.setAttribute('data-code', settings.keybinds[action])
      }
      const btn = this.els['settings-keybind-' + action]
      if (btn) btn.textContent = this.capturing === action ? '按下新键…' : '更改'
      const row = btn?.closest('.kb-row') as HTMLElement | null
      if (row) row.classList.toggle('is-capturing', this.capturing === action)
    }
  }

  private setKeybindStatus(text: string): void {
    const el = this.els['settings-keybind-status']
    if (el) el.textContent = text
  }

  /** aria-modal focus trap: Tab / Shift+Tab cycle inside the open settings dialog. */
  private onDialogKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Tab' || !this.root || this.capturing != null) return
    const focusables = Array.from(this.root.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'))
      .filter((el) => el.getClientRects().length > 0)
    if (!focusables.length) return
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    const active = document.activeElement
    if (event.shiftKey && (active === first || !this.root.contains(active))) { event.preventDefault(); last.focus() }
    else if (!event.shiftKey && (active === last || !this.root.contains(active))) { event.preventDefault(); first.focus() }
  }

  private stopCaptureListener(): void {
    if (this.captureHandler) {
      window.removeEventListener('keydown', this.captureHandler, true)
      this.captureHandler = null
    }
  }

  /** Enter key-capture mode for one action: the next keydown (window capture) becomes the binding. */
  private startCapture(action: KeybindAction): void {
    if (!this.lastSettings) return
    this.stopCaptureListener()
    this.capturing = action
    const handler = (event: KeyboardEvent) => this.onCaptureKey(event)
    this.captureHandler = handler
    window.addEventListener('keydown', handler, true)
    this.setKeybindStatus('请按下新的「' + KEYBIND_ACTION_LABELS[action] + '」键 · Esc 取消（当前 ' + keybindCodeLabel(this.lastSettings.keybinds[action]) + '）')
    this.render(this.lastSettings, this.ctx)
  }

  private cancelCapture(message?: string): void {
    if (this.capturing == null) return
    this.capturing = null
    this.stopCaptureListener()
    if (this.lastSettings) this.render(this.lastSettings, this.ctx)
    this.setKeybindStatus(message ?? KEYBIND_STATUS_HINT)
  }

  private onCaptureKey(event: KeyboardEvent): void {
    if (this.capturing == null) return
    event.preventDefault()
    event.stopPropagation()
    event.stopImmediatePropagation()
    if (event.repeat) return
    const action = this.capturing
    const settings = this.lastSettings
    if (!settings) return
    const code = event.code
    if (code === 'Escape') { this.cancelCapture('已取消改键'); return }
    const result = assignKeybind(settings.keybinds, action, code)
    if (!result.ok) { this.setKeybindStatus(result.message); return }
    this.capturing = null
    this.stopCaptureListener()
    if (!result.changed) {
      this.render(settings, this.ctx)
      this.setKeybindStatus('未更改：「' + KEYBIND_ACTION_LABELS[action] + '」仍为 ' + keybindCodeLabel(code))
      return
    }
    const label = KEYBIND_ACTION_LABELS[action]
    this.cb.onChange({ keybinds: result.keybinds })
    if (this.lastSettings) this.render(this.lastSettings, this.ctx)
    this.setKeybindStatus('已绑定「' + label + '」→ ' + keybindCodeLabel(code) + '（已保存并立即生效）')
  }

  private resetKeybinds(): void {
    this.capturing = null
    this.stopCaptureListener()
    this.cb.onChange({ keybinds: { ...DEFAULT_KEYBINDS } })
    if (this.lastSettings) this.render(this.lastSettings, this.ctx)
    this.setKeybindStatus('已恢复默认键位（M / J / G / P / V / T / Q / E / R / Tab / F）')
  }
}

export class PauseMenu {
  private readonly cb: PauseMenuCallbacks
  private root: HTMLElement | null = null
  private els: Record<string, HTMLElement> = {}

  constructor(callbacks: PauseMenuCallbacks) { this.cb = callbacks }

  mount(): void {
    if (this.root) return
    if (!document.getElementById(SETTINGS_STYLE_ID)) {
      const style = document.createElement('style')
      style.id = SETTINGS_STYLE_ID
      style.textContent = SETTINGS_UI_CSS
      document.head.appendChild(style)
    }
    const host = document.getElementById('stage') ?? document.body
    const root = document.createElement('section')
    root.id = 'pause-layer'
    root.className = 'is-hidden'
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-label', '山行暂歇')
    root.setAttribute('data-open', 'false')
    root.innerHTML = [
      '<div class="ps-card pause-card">',
      '  <div class="ps-eyebrow">数游泰山 · 山行暂歇</div>',
      '  <h2 class="ps-title">暂歇</h2>',
      '  <p class="ps-sub">云停风驻，山就在那里。<br/>歇一歇，再向前。</p>',
      '  <div class="pause-progress" id="pause-progress">—</div>',
      '  <div class="ps-actions">',
      '    <button id="pause-resume-btn" type="button" class="ps-btn is-primary">继续行走 <kbd>Esc</kbd></button>',
      '    <button id="pause-settings-btn" type="button" class="ps-btn">山行设置</button>',
      '    <button id="pause-save-btn" type="button" class="ps-btn">记下此程</button>',
      '    <button id="pause-saves-btn" type="button" class="ps-btn">行记 · 存档</button>',
      '  </div>',
      '  <p class="ps-note" id="pause-save-note">暂歇时，已为你记下山行进度。</p>',
      '  <p class="ps-hint">按 Esc 或「继续行走」回到山中。暂歇不会离开这一程。</p>',
      '</div>',
    ].join('')
    host.appendChild(root)
    this.root = root
    for (const id of ['pause-progress', 'pause-save-note', 'pause-resume-btn', 'pause-settings-btn', 'pause-save-btn', 'pause-saves-btn']) {
      const el = document.getElementById(id)
      if (el) this.els[id] = el
    }
    root.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null
      if (!target) return
      if (target.closest('#pause-resume-btn')) { this.cb.onResume(); return }
      if (target.closest('#pause-settings-btn')) { this.cb.onSettings(); return }
      if (target.closest('#pause-save-btn')) { this.cb.onSave(); return }
      if (target.closest('#pause-saves-btn')) { this.cb.onSaveManager?.(); return }
    })
  }

  isOpen(): boolean { return !!this.root && !this.root.classList.contains('is-hidden') }

  show(ctx: PauseMenuContext = {}): void {
    if (!this.root) this.mount()
    this.root?.classList.remove('is-hidden')
    this.root?.setAttribute('data-open', 'true')
    const progress = this.els['pause-progress']
    if (progress) {
      const s = typeof ctx.s === 'number' ? ctx.s.toFixed(1) + ' m' : '—'
      const max = typeof ctx.routeMaxS === 'number' ? ' / ' + ctx.routeMaxS.toFixed(1) + ' m' : ''
      progress.textContent = (ctx.routeTitle ? ctx.routeTitle + ' · ' : '') + '山行至此 ' + s + max
    }
  }

  hide(): void {
    this.root?.classList.add('is-hidden')
    this.root?.setAttribute('data-open', 'false')
  }

  setSaveNote(text: string): void {
    const el = this.els['pause-save-note']
    if (el) el.textContent = text
  }
}