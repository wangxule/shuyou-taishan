/**
 * audioGuidePanel — "听山" overlay for the task-111 audio experience.
 *
 * A self-contained DOM overlay (own style tag, inserted into <body>/<stage>):
 *   - HUD fab "♪ 听山" + overlay opened with KeyU (app) or the fab;
 *   - current movement + ambience summary strip (from AudioExperience.status);
 *   - 26-station select, narration play/stop, live subtitle cue + progress,
 *     full script, historical anecdotes;
 *   - AI 导游: suggested questions, question input, answer card, and a
 *     collapsible OpenAI-compatible endpoint config (persisted in localStorage).
 *
 * It only calls public AudioExperience methods; all state lives in
 * AudioExperience / aiGuide. refresh() is idempotent and polled every 150 ms
 * while open (plus after every user action). Mount is idempotent.
 */

import type { AudioStorage } from '../audio/audioBus.ts'
import type { AudioExperience, GuidePlaybackState } from '../audio/audioExperience.ts'
import {
  DEFAULT_AI_GUIDE_CONFIG,
  isAiGuideConfigured,
  loadAiGuideConfig,
  saveAiGuideConfig,
  sanitizeAiGuideConfig,
  suggestedQuestions,
  type AiGuideConfig,
  type GuideAnswer,
  type GuideStation,
  type TaishanGuide,
} from '../audio/aiGuide.ts'

const STYLE_ID = 'audio-guide-style'

export interface AudioGuidePanelOptions {
  onOpen?: () => void
  onClose?: () => void
  /** CUI-08: owner-side guard; returning false vetoes open() (photo mode / station arrival). */
  canOpen?: () => boolean
  /** Storage for the AI endpoint config (undefined = localStorage; null = memory only). */
  storage?: AudioStorage | null
}

export interface AudioGuidePanelDebug {
  open: boolean
  stationId: string | null
  playing: boolean
  finished: boolean
  cueIndex: number
  asking: boolean
  aiMode: string
  aiConfigured: boolean
  historyLen: number
  entryId: string | null
  entryKind: 'station' | 'poi' | 'history' | null
  auto: boolean
  subtitlesEnabled: boolean
  subtitleVisible: boolean
  autoGuideEnabled: boolean
  autoQueue: string[]
  poemCount: number
  historyCount: number
  poemCards: number
  historyItems: number
}

const $ = <T extends HTMLElement>(id: string): T | null => document.getElementById(id) as T | null

/** '0:05' — subtitle / progress clock. */
export function formatGuideTime(ms: number): string {
  const total = Math.max(0, Math.round((Number.isFinite(ms) ? ms : 0) / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return m + ':' + String(s).padStart(2, '0')
}

/** 0..100 progress of the narration. */
export function guideProgressPercent(state: GuidePlaybackState): number {
  if (!state.durationMs || state.durationMs <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((state.elapsedMs / state.durationMs) * 100)))
}

export function guideStationOption(station: GuideStation): string {
  const short = station.title.includes('·') ? station.title.split('·').slice(1).join('·').trim() : station.title
  return station.name + (short ? ' · ' + short : '')
}

function makeStorage(storage: AudioStorage | null | undefined): AudioStorage | null {
  if (storage !== undefined) return storage
  try { return globalThis.localStorage ?? null } catch { return null }
}

export class AudioGuidePanel {
  private readonly exp: AudioExperience
  private readonly cb: AudioGuidePanelOptions
  private readonly storage: AudioStorage | null

  private root: HTMLElement | null = null
  private fab: HTMLButtonElement | null = null
  private isOpenFlag = false
  private stationId: string | null = null
  private timer: number | null = null
  private config: AiGuideConfig
  private answer: GuideAnswer | null = null
  private asking = false
  private history: Array<{ role: 'user' | 'assistant'; content: string }> = []
  private lastRenderedCue = ''
  private lastRenderedScene = ''
  private subtitleEl: HTMLElement | null = null
  private hudTimer: number | null = null
  private subtitlesEnabled = true
  private lastHistoryKey: string | null = null

  constructor(experience: AudioExperience, options: AudioGuidePanelOptions = {}) {
    this.exp = experience
    this.cb = options
    this.storage = makeStorage(options.storage)
    this.config = loadAiGuideConfig(this.storage)
  }

  // ---- lifecycle ---------------------------------------------------------

  mount(): void {
    if (this.root) return
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = CSS
      document.head.appendChild(style)
    }
    const host = document.getElementById('stage') ?? document.body
    const fab = document.createElement('button')
    fab.id = 'audio-guide-fab'
    fab.type = 'button'
    fab.className = 'ag-fab'
    fab.title = '听山 · 解说、山志与问山（U）'
    fab.textContent = '♪ 听山'
    fab.addEventListener('click', () => this.open())
    host.appendChild(fab)
    this.fab = fab

    const layer = document.createElement('section')
    layer.id = 'audio-guide-layer'
    layer.className = 'is-hidden'
    layer.setAttribute('role', 'dialog')
    layer.setAttribute('aria-modal', 'true')
    layer.setAttribute('aria-label', '听山 · 泰山解说与山志')
    layer.innerHTML = [
      '<div class="ag-card">',
      '  <header class="ag-head">',
      '    <div><div class="ag-eyebrow">数游泰山 · 听山</div>',
      '      <h2 class="ag-title">一程山水，一程故事</h2></div>',
      '    <button id="ag-close" type="button" class="ag-btn">关闭 <kbd>Esc</kbd></button>',
      '  </header>',
      '  <div class="ag-scene" id="ag-scene" aria-live="polite">—</div>',
      '  <div id="ag-auto-status" class="ag-note ag-auto-status"></div>',
      '  <div class="ag-grid">',
      '    <section class="ag-col" aria-label="景点解说">',
      '      <div class="ag-station-row">',
      '        <select id="ag-station" class="ag-select" aria-label="选择景点"></select>',
      '        <span id="ag-station-meta" class="ag-meta"></span>',
      '      </div>',
      '      <div class="ag-player">',
      '        <button id="ag-play" type="button" class="ag-btn is-primary">▶ 播放解说</button>',
      '        <button id="ag-stop" type="button" class="ag-btn">■ 停止</button>',
      '        <span id="ag-time" class="ag-time">0:00 / 0:00</span>',
      '      </div>',
      '      <div class="ag-progress"><div id="ag-progress-bar" class="ag-progress-bar"></div></div>',
      '      <div id="ag-cue" class="ag-cue" aria-live="polite">点「播放解说」，听这座山的故事。</div>',
      '      <details class="ag-details"><summary>解说全文</summary><p id="ag-narration" class="ag-narration"></p></details>',
      '      <h3 class="ag-h3">历史典故</h3>',
      '      <ul id="ag-anecdotes" class="ag-anecdotes"></ul>',
      '      <p id="ag-credit" class="ag-note"></p>',
      '      <div id="ag-pois-wrap" class="ag-pois-wrap"><h3 class="ag-h3">沿途石刻与古建 · 走近即闻</h3><div id="ag-pois" class="ag-pois"></div></div>',
      '      <div id="ag-poems-wrap" class="ag-poems-wrap"><h3 class="ag-h3">诗咏 · 古人题泰山</h3><div id="ag-poems" class="ag-poems"></div></div>',
      '      <div id="ag-history-wrap" class="ag-history-wrap"><h3 class="ag-h3">帝王封禅 · 听史</h3><div id="ag-history" class="ag-history"></div></div>',
      '    </section>',
      '    <section class="ag-col" aria-label="问山 · 导游">',
      '      <h3 class="ag-h3">问山 · 导游与山志</h3>',
      '      <p id="ag-ai-status" class="ag-note">离线知识库</p>',
      '      <div id="ag-suggest" class="ag-suggest"></div>',
      '      <form id="ag-ai-form" class="ag-ai-form">',
      '        <input id="ag-ai-input" type="text" class="ag-input" autocomplete="off" placeholder="问点什么：十八盘有多少级台阶？" aria-label="向导游提问" />',
      '        <button id="ag-ai-ask" type="submit" class="ag-btn is-primary">问山</button>',
      '      </form>',
      '      <div id="ag-ai-answer" class="ag-answer is-hidden" aria-live="polite"></div>',
      '      <details class="ag-details ag-ai-config"><summary>接入问山 · AI 导游（OpenAI 兼容接口）</summary>',
      '        <p class="ag-note">留空即可用离线知识库。填入你自己的 API 地址与密钥后，问题会直接发往该地址（同源之外请确认该服务允许浏览器跨域）；密钥仅存在本机 localStorage。</p>',
      '        <label class="ag-field">接口地址<input id="ag-ai-endpoint" class="ag-input" type="url" placeholder="https://api.example.com/v1" /></label>',
      '        <label class="ag-field">模型<input id="ag-ai-model" class="ag-input" type="text" placeholder="gpt-4o-mini" /></label>',
      '        <label class="ag-field">API Key<input id="ag-ai-key" class="ag-input" type="password" placeholder="sk-..." /></label>',
      '        <div class="ag-ai-config-buttons"><button id="ag-ai-save" type="button" class="ag-btn">保存配置</button>',
      '        <button id="ag-ai-clear" type="button" class="ag-btn">清除（离线）</button>',
      '        <span id="ag-ai-saved" class="ag-note"></span></div>',
      '      </details>',
      '    </section>',
      '  </div>',
      '  <footer class="ag-foot">解说词据公开史料改写，配音为合成；配乐与声景为本项目原创。</footer>',
      '</div>',
    ].join('\n')
    host.appendChild(layer)
    this.root = layer
    const sub = document.createElement('div')
    sub.id = 'audio-guide-subtitle'
    sub.className = 'ag-subtitle is-hidden'
    sub.setAttribute('aria-live', 'polite')
    sub.innerHTML = '<span class="ag-sub-head"></span><span class="ag-sub-cue"></span><span class="ag-sub-meta"></span>'
    host.appendChild(sub)
    this.subtitleEl = sub
    if (this.hudTimer === null) this.hudTimer = globalThis.setInterval(() => this._refreshSubtitle(), 200)

    $('ag-close')?.addEventListener('click', () => this.close())
    $('ag-station')?.addEventListener('change', () => {
      const value = ($('ag-station') as HTMLSelectElement | null)?.value ?? ''
      this.stationId = value || null
      this.answer = null
      this.history = []
      this._renderStation()
      this.refresh()
    })
    $('ag-play')?.addEventListener('click', () => { void this._play() })
    $('ag-stop')?.addEventListener('click', () => { this.exp.stopGuide(); this.refresh() })
    $('ag-ai-form')?.addEventListener('submit', (event) => { event.preventDefault(); void this._ask() })
    $('ag-ai-save')?.addEventListener('click', () => this._saveConfig())
    $('ag-ai-clear')?.addEventListener('click', () => this._clearConfig())
    this.root.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { event.stopPropagation(); this.close() }
    })
    this._populateConfigInputs()
    this._renderAiStatus()
  }

  destroy(): void {
    if (this.timer !== null) { globalThis.clearInterval(this.timer); this.timer = null }
    if (this.hudTimer !== null) { globalThis.clearInterval(this.hudTimer); this.hudTimer = null }
    this.exp.stopGuide()
    this.subtitleEl?.remove()
    this.subtitleEl = null
    this.root?.remove()
    this.fab?.remove()
    this.root = null
    this.fab = null
    this.isOpenFlag = false
  }

  isOpen(): boolean { return this.isOpenFlag }

  open(): void {
    if (!this.root) this.mount()
    if (this.isOpenFlag) return
    if (this.cb.canOpen && !this.cb.canOpen()) return
    this.isOpenFlag = true
    this.root?.classList.remove('is-hidden')
    this.root?.setAttribute('data-open', 'true')
    this.fab?.classList.add('is-hidden')
    if (this.stationId === null) this.stationId = this.exp.getNearestStation()?.id ?? null
    this._populateConfigInputs()
    this._renderAiStatus()
    this._ensureGuideReady()
    if (this.timer === null) this.timer = globalThis.setInterval(() => this.refresh(), 150)
    this.cb.onOpen?.()
    this.refresh()
  }

  close(): void {
    if (!this.isOpenFlag) return
    this.isOpenFlag = false
    if (this.timer !== null) { globalThis.clearInterval(this.timer); this.timer = null }
    // Audio-v2: closing the panel no longer stops narration — walking + subtitles continue.
    this.root?.classList.add('is-hidden')
    this.root?.setAttribute('data-open', 'false')
    this.fab?.classList.remove('is-hidden')
    // CUI-01: a hidden field keeps document.activeElement until blurred; hand the keyboard
    // back to the page so the next hotkey (U / Esc) is not misrouted to a hidden input.
    const active = document.activeElement
    if (active instanceof HTMLElement && this.root?.contains(active)) active.blur()
    this.cb.onClose?.()
    this.refresh()
  }

  toggle(): boolean {
    if (this.isOpenFlag) this.close()
    else this.open()
    return this.isOpenFlag
  }

  debugState(): AudioGuidePanelDebug {
    const state = this.exp.getGuideState()
    return {
      open: this.isOpenFlag,
      stationId: this.stationId,
      playing: state.playing,
      finished: state.finished,
      cueIndex: state.cueIndex,
      asking: this.asking,
      aiMode: this.answer?.mode ?? 'none',
      aiConfigured: isAiGuideConfigured(this.config),
      historyLen: this.history.length,
      entryId: state.entryId,
      entryKind: state.entryKind,
      auto: state.auto,
      subtitlesEnabled: this.subtitlesEnabled,
      subtitleVisible: !!this.subtitleEl && !this.subtitleEl.classList.contains('is-hidden'),
      autoGuideEnabled: this.exp.isAutoGuideEnabled(),
      autoQueue: this.exp.getAutoGuideState().queue,
      poemCount: (this._guide()?.poems ?? []).length,
      historyCount: (this._guide()?.history ?? []).length,
      poemCards: document.querySelectorAll('#ag-poems .ag-poem').length,
      historyItems: document.querySelectorAll('#ag-history .ag-history-btn').length,
    }
  }

  /** Audio-v2: settings.autoGuideSubtitles toggle (hides the walking subtitle strip only). */
  setSubtitlesEnabled(enabled: boolean): void {
    this.subtitlesEnabled = enabled !== false
    this._refreshSubtitle()
  }

  // ---- guide data --------------------------------------------------------

  private async _ensureGuideReady(): Promise<void> {
    try { await this.exp.whenGuideReady() } catch { /* status().errors has it */ }
    if (this.stationId === null) this.stationId = this.exp.getNearestStation()?.id ?? null
    this._fillStations()
    this._renderStation()
    this._renderHistory()
    this.refresh()
  }

  private _guide(): TaishanGuide | null { return this.exp.getGuide() }

  private _station(): GuideStation | null {
    if (this.stationId === null) return null
    return this.exp.getGuideStation(this.stationId)
  }

  private _fillStations(): void {
    const select = $('ag-station') as HTMLSelectElement | null
    const guide = this._guide()
    if (!select || !guide) return
    const previous = this.stationId ?? select.value
    select.innerHTML = ''
    guide.stations.slice().sort((a, b) => a.s - b.s).forEach((st, i) => {
      const option = document.createElement('option')
      option.value = st.id
      option.textContent = (i + 1) + '. ' + guideStationOption(st)
      select.appendChild(option)
    })
    if (previous && guide.stations.some((s) => s.id === previous)) select.value = previous
  }

  private _renderStation(): void {
    const guide = this._guide()
    const st = this._station()
    const select = $('ag-station') as HTMLSelectElement | null
    if (select && this.stationId) select.value = this.stationId
    const narration = $('ag-narration')
    if (narration) narration.textContent = st ? st.narration : (guide ? '资料加载中…' : '解说资料尚未加载。')
    const meta = $('ag-station-meta')
    if (meta) meta.textContent = st ? ('第 ' + (st.s <= 0 ? 1 : guide ? guide.stations.slice().sort((a, b) => a.s - b.s).findIndex((x) => x.id === st.id) + 1 : 0) + ' 站 · s ' + Math.round(st.s) + ' m') : ''
    const anecdotes = $('ag-anecdotes')
    if (anecdotes) {
      anecdotes.innerHTML = ''
      if (st) {
        for (const text of st.anecdotes) {
          const li = document.createElement('li')
          li.textContent = text
          anecdotes.appendChild(li)
        }
      }
    }
    const credit = $('ag-credit')
    if (credit) credit.textContent = st ? '资料：' + (st.sourceRefs ?? []).map((id) => guide?.sources?.[id]?.title ?? id).join('；') : ''
    const suggestions = $('ag-suggest')
    if (suggestions) {
      suggestions.innerHTML = ''
      const qs = guide ? suggestedQuestions(guide, this.stationId, 5) : []
      for (const q of qs) {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'ag-chip'
        b.textContent = q
        b.addEventListener('click', () => {
          const input = $('ag-ai-input') as HTMLInputElement | null
          if (input) input.value = q
          void this._ask()
        })
        suggestions.appendChild(b)
      }
    }
    const poisEl = $('ag-pois')
    if (poisEl) {
      poisEl.innerHTML = ''
      const pois = st ? this.exp.getPoisForStation(st.id) : []
      if (!pois.length) {
        const none = document.createElement('span')
        none.className = 'ag-note'
        none.textContent = '本站暂无独立的石刻/建筑解说点。'
        poisEl.appendChild(none)
      } else {
        const state = this.exp.getGuideState()
        for (const poi of pois) {
          const b = document.createElement('button')
          b.type = 'button'
          b.className = 'ag-poi-btn' + (state.entryKind === 'poi' && state.entryId === poi.id ? ' is-active' : '')
          b.dataset.poiId = poi.id
          b.textContent = '▶ ' + poi.name + ' · ' + poi.kind
          b.title = poi.title
          b.addEventListener('click', () => { void this._playPoi(poi.id) })
          poisEl.appendChild(b)
        }
      }
    }
    this._renderPoems(st)
    this._renderAnswer()
  }

  private _renderPoems(st: GuideStation | null): void {
    const el = $('ag-poems')
    if (!el) return
    el.innerHTML = ''
    const guide = this._guide()
    const ids = new Set(st?.poemIds ?? [])
    const poems = (guide?.poems ?? []).filter((p) => ids.has(p.id))
    if (!poems.length) {
      const none = document.createElement('span')
      none.className = 'ag-note'
      none.textContent = '本站暂无诗词资料。'
      el.appendChild(none)
      return
    }
    for (const poem of poems) {
      const card = document.createElement('article')
      card.className = 'ag-poem'
      card.dataset.poemId = poem.id
      const head = document.createElement('div')
      head.className = 'ag-poem-head'
      const title = document.createElement('span')
      title.className = 'ag-poem-title'
      title.textContent = /^《/.test(poem.title) ? poem.title : '《' + poem.title + '》'
      const by = document.createElement('span')
      by.className = 'ag-poem-by'
      by.textContent = poem.dynasty + ' · ' + poem.author
      head.append(title, by)
      card.appendChild(head)
      const tx = document.createElement('p')
      tx.className = 'ag-poem-text'
      tx.textContent = poem.text
      card.appendChild(tx)
      if (poem.note) {
        const nt = document.createElement('p')
        nt.className = 'ag-poem-note'
        nt.textContent = poem.note
        card.appendChild(nt)
      }
      const src = (poem.sourceRefs ?? []).map((id) => guide?.sources?.[id]?.title ?? id).filter(Boolean)
      if (src.length) {
        const sc = document.createElement('p')
        sc.className = 'ag-poem-note ag-poem-src'
        sc.textContent = '来源：' + src.join('；')
        card.appendChild(sc)
      }
      el.appendChild(card)
    }
  }

  private _renderHistory(): void {
    const el = $('ag-history')
    if (!el) return
    el.innerHTML = ''
    const items = (this._guide()?.history ?? []).slice().sort((a, b) => a.order - b.order)
    if (!items.length) {
      const none = document.createElement('span')
      none.className = 'ag-note'
      none.textContent = '封禅史资料尚未加载。'
      el.appendChild(none)
      return
    }
    const state = this.exp.getGuideState()
    for (const h of items) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'ag-history-btn' + (state.entryKind === 'history' && state.entryId === h.id ? ' is-active' : '')
      b.dataset.historyId = h.id
      b.title = h.title
      const num = document.createElement('span')
      num.className = 'ag-hist-order'
      num.textContent = String(h.order).padStart(2, '0')
      const main = document.createElement('span')
      main.className = 'ag-hist-main'
      const t = document.createElement('span')
      t.className = 'ag-hist-title'
      t.textContent = h.name + ' · ' + h.title
      const era = document.createElement('span')
      era.className = 'ag-hist-era'
      era.textContent = h.era
      main.append(t, era)
      const ico = document.createElement('span')
      ico.className = 'ag-hist-ico'
      ico.textContent = '▶ 听'
      b.append(num, main, ico)
      b.addEventListener('click', () => { void this._playHistory(h.id) })
      el.appendChild(b)
    }
  }

  private async _playHistory(historyId: string): Promise<void> {
    const state = this.exp.getGuideState()
    if (state.playing && state.entryId === historyId) this.exp.stopGuide()
    else await this.exp.playGuide(historyId)
    this.refresh()
  }

  private async _playPoi(poiId: string): Promise<void> {
    const state = this.exp.getGuideState()
    if (state.playing && state.entryId === poiId) this.exp.stopGuide()
    else await this.exp.playGuide(poiId)
    this.refresh()
  }

  private async _play(): Promise<void> {
    const id = this.stationId
    if (!id) return
    if (this.exp.getGuideState().playing && this.exp.getGuideState().entryId === id) {
      this.exp.stopGuide()
    } else {
      const ok = await this.exp.playGuide(id)
      if (!ok) {
        const cue = $('ag-cue')
        if (cue) cue.textContent = '暂时无法播放解说（请确认已点击「开始行走」解锁音频，或稍后重试）。'
      }
    }
    this.refresh()
  }

  // ---- AI guide ----------------------------------------------------------

  private _populateConfigInputs(): void {
    const endpoint = $('ag-ai-endpoint') as HTMLInputElement | null
    const model = $('ag-ai-model') as HTMLInputElement | null
    const key = $('ag-ai-key') as HTMLInputElement | null
    if (endpoint) endpoint.value = this.config.endpoint
    if (model) model.value = this.config.model
    if (key) key.value = this.config.apiKey
  }

  private _renderAiStatus(): void {
    const el = $('ag-ai-status')
    if (!el) return
    el.textContent = isAiGuideConfigured(this.config)
      ? 'AI 导游已配置：' + this.config.endpoint + ' · ' + this.config.model
      : '离线知识库 · 26 站解说 + 历史典故 + 55 条问答（配置 AI 接口后可用自由问答）'
  }

  private _saveConfig(): void {
    const endpoint = ($('ag-ai-endpoint') as HTMLInputElement | null)?.value ?? ''
    const model = ($('ag-ai-model') as HTMLInputElement | null)?.value ?? ''
    const apiKey = ($('ag-ai-key') as HTMLInputElement | null)?.value ?? ''
    this.config = saveAiGuideConfig(this.storage, sanitizeAiGuideConfig({ ...this.config, endpoint, model, apiKey, enabled: true }))
    this._populateConfigInputs()
    this._renderAiStatus()
    const saved = $('ag-ai-saved')
    if (saved) saved.textContent = isAiGuideConfigured(this.config) ? '已保存。' : '未填有效 http(s) 地址，仍为离线模式。'
  }

  private _clearConfig(): void {
    this.config = saveAiGuideConfig(this.storage, { ...DEFAULT_AI_GUIDE_CONFIG })
    this._populateConfigInputs()
    this._renderAiStatus()
    const saved = $('ag-ai-saved')
    if (saved) saved.textContent = '已清除，使用离线知识库。'
  }

  private async _ask(): Promise<void> {
    if (this.asking) return
    const input = $('ag-ai-input') as HTMLInputElement | null
    const question = (input?.value ?? '').trim()
    if (!question) return
    this.asking = true
    this._renderAnswer()
    try {
      const answer = await this.exp.askGuide(question, this.config, {
        stationId: this.stationId,
        history: this.history.slice(-6),
      })
      this.answer = answer
      this.history.push({ role: 'user', content: question })
      this.history.push({ role: 'assistant', content: answer.text })
      if (this.history.length > 12) this.history = this.history.slice(-12)
      if (input) input.value = ''
    } catch (error) {
      this.answer = {
        ok: false, mode: 'offline', kind: 'fallback',
        text: '提问失败：' + (error instanceof Error ? error.message : String(error)),
        stationId: this.stationId, stationName: null, matchedQuestion: null, confidence: 0,
        suggestions: [], citations: [],
      }
    } finally {
      this.asking = false
    }
    this._renderAnswer()
  }

  private _renderAnswer(): void {
    const box = $('ag-ai-answer')
    const ask = $('ag-ai-ask') as HTMLButtonElement | null
    if (ask) ask.disabled = this.asking
    if (!box) return
    if (this.asking) {
      box.classList.remove('is-hidden')
      box.textContent = '正在请教导游…'
      return
    }
    if (!this.answer) { box.classList.add('is-hidden'); box.textContent = ''; return }
    box.classList.remove('is-hidden')
    box.innerHTML = ''
    const text = document.createElement('p')
    text.className = 'ag-answer-text'
    text.textContent = this.answer.text
    const meta = document.createElement('div')
    meta.className = 'ag-answer-meta'
    const mode = this.answer.mode === 'ai' ? 'AI 导游' : '离线知识库'
    const extra = this.answer.matchedQuestion ? ' · 匹配：' + this.answer.matchedQuestion : ''
    const warn = this.answer.error ? ' · AI 不可用（' + this.answer.error + '），已用离线知识库回答' : ''
    meta.textContent = mode + extra + warn
    box.appendChild(text)
    box.appendChild(meta)
  }

  // ---- refresh (polled while open) --------------------------------------

  refresh(): void {
    if (!this.root) return
    try {
      const status = this.exp.status()
      const scene = '♪ ' + status.section.title + ' · 第' + status.section.chapter + '乐章 · ' + status.section.mood +
        '　｜　声景：' + (status.ambienceSummary || '静谧') + (status.guideLoaded ? '' : ' · 资料载入中…')
      if (scene !== this.lastRenderedScene) {
        this.lastRenderedScene = scene
        const el = $('ag-scene')
        if (el) el.textContent = scene
      }
      if (this.fab) {
        this.fab.textContent = '♪ 听山 · ' + status.section.title
        this.fab.classList.toggle('is-playing', !!status.musicPlaying)
      }

      const state = this.exp.getGuideState()
      const histKey = state.playing && state.entryKind === 'history' ? state.entryId : null
      if (histKey !== this.lastHistoryKey) { this.lastHistoryKey = histKey; this._renderHistory() }
      const wantedStationId = state.entryKind === 'station' ? state.entryId : state.stationId
      if (state.playing && wantedStationId && wantedStationId !== this.stationId) {
        this.stationId = wantedStationId
        this._fillStations()
        this._renderStation()
      }
      if (state.finished && wantedStationId && wantedStationId !== this.stationId) this.stationId = wantedStationId
      const isThisStation = state.entryKind === 'poi' ? (state.stationId ?? null) === this.stationId : (state.entryId ?? state.stationId) === this.stationId
      const playingThis = state.playing && isThisStation
      const play = $('ag-play') as HTMLButtonElement | null
      if (play) play.textContent = playingThis ? '❚❚ 停止播放' : '▶ 播放解说'
      const stop = $('ag-stop') as HTMLButtonElement | null
      if (stop) stop.disabled = !state.playing
      const time = $('ag-time')
      if (time) time.textContent = formatGuideTime(state.elapsedMs) + ' / ' + formatGuideTime(state.durationMs)
      const bar = $('ag-progress-bar')
      if (bar) bar.style.width = guideProgressPercent(state) + '%'

      let cue = ''
      if (state.playing) cue = state.cueText || (state.entryKind === 'station' ? (this._station()?.narration ?? '') : (state.title ?? ''))
      else if (state.finished && isThisStation) cue = state.cueText || '解说播放完毕。'
      else cue = '点击「播放解说」，听这座山的故事。'
      if (cue !== this.lastRenderedCue) {
        this.lastRenderedCue = cue
        const el = $('ag-cue')
        if (el) el.textContent = cue
      }
      // Reflect the guide state live even if nothing else changed.
      this._renderAiStatus()
      const autoEl = $('ag-auto-status')
      if (autoEl) {
        const ag = this.exp.getAutoGuideState()
        autoEl.textContent = '到点自动解说：' + (ag.enabled ? '开' : '关（可在 设置 → 声音 中开关）') +
          ' · 已布设 ' + ag.triggerCount + ' 个触发点（26 站 + 28 处石刻/建筑）' + (state.auto ? ' · 此刻正为你解说' : '')
      }
    } catch {
      /* a UI refresh must never break the frame loop */
    }
  }

  /** Audio-v2: non-modal walking subtitle strip (visible while panel is closed and narration plays). */
  private _refreshSubtitle(): void {
    const el = this.subtitleEl
    if (!el) return
    try {
      const state = this.exp.getGuideState()
      // W14: the subtitle belongs to the walking HUD only — never over a modal, pause, or photo frame.
      const modalOpen = ['gp-journal', 'gp-shop', 'gp-dialogue', 'settings-layer', 'map-layer', 'save-layer', 'photo-layer'].some((id) => {
        const node = document.getElementById(id)
        return !!node && !node.classList.contains('is-hidden')
      })
      const show = this.subtitlesEnabled && !this.isOpenFlag && state.playing && !modalOpen && !document.body.classList.contains('is-paused') && !document.body.classList.contains('photo-mode')
      if (!show) { el.classList.add('is-hidden'); return }
      el.classList.remove('is-hidden')
      const head = el.querySelector<HTMLElement>('.ag-sub-head')
      const cue = el.querySelector<HTMLElement>('.ag-sub-cue')
      const meta = el.querySelector<HTMLElement>('.ag-sub-meta')
      const headText = (state.auto ? '自动解说 · ' : '解说 · ') + (state.title || state.stationName || '')
      if (head && head.textContent !== headText) head.textContent = headText
      const cueText = state.cueText || ''
      if (cue && cue.textContent !== cueText) cue.textContent = cueText
      const metaText = formatGuideTime(state.elapsedMs) + ' / ' + formatGuideTime(state.durationMs) + ' · U 听山'
      if (meta && meta.textContent !== metaText) meta.textContent = metaText
    } catch { /* never break the frame loop */ }
  }
}

const CSS = `
#audio-guide-fab { position: fixed; right: 20px; top: 16px; z-index: 36; cursor: pointer;
  pointer-events: auto; border: 1px solid rgba(231,189,112,.5); border-radius: 999px;
  background: linear-gradient(180deg, rgba(17,30,38,.88), rgba(8,16,22,.82)); color: #ffe6ae;
  padding: 6px 13px; font: 600 11.5px/1.4 var(--font-sans, "PingFang SC", "Microsoft YaHei", sans-serif);
  letter-spacing: .08em; box-shadow: 0 6px 22px rgba(0,0,0,.4); backdrop-filter: blur(6px); }
#audio-guide-fab:hover { border-color: #ffe6ae; color: #fff4d6; }
#audio-guide-fab.is-hidden { display: none !important; }
body.photo-mode #audio-guide-fab { display: none !important; }
#audio-guide-fab.is-playing::after { content: ''; display: inline-block; width: 6px; height: 6px; margin-left: 6px;
  border-radius: 50%; background: #f5c76a; box-shadow: 0 0 8px #f5c76a; vertical-align: middle; }
#audio-guide-layer { position: fixed; inset: 0; z-index: 46; display: grid; place-items: center; padding: 18px;
  background: radial-gradient(circle at 50% 28%, rgba(12,22,28,.78), rgba(3,7,10,.92)); backdrop-filter: blur(7px);
  overflow: auto; color: #f3ead6; font-family: ui-sans-serif, system-ui, "PingFang SC", "Microsoft YaHei", sans-serif; font-size: 13px; }
#audio-guide-layer.is-hidden { display: none !important; }
.ag-card { width: min(980px, 100%); max-height: 92vh; overflow: auto; background: linear-gradient(180deg, #0d1a22, #0a151c);
  border: 1px solid var(--line, rgba(233,219,190,.2)); border-top: 2px solid var(--gold, #e8c078);
  box-shadow: 0 30px 90px rgba(0,0,0,.65); padding: 20px 26px 14px; }
.ag-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.ag-eyebrow { font-size: 10px; letter-spacing: .24em; color: var(--gold, #e8c078); }
.ag-title { margin: 4px 0 0; font: 500 26px/1.25 var(--font-serif, "Noto Serif SC", "Songti SC", serif); letter-spacing: .1em; color: #fbf3e1; }
.ag-btn { border: 1px solid rgba(238,222,190,.3); background: rgba(8,16,22,.6); padding: 6px 13px; font: inherit;
  font-size: 12px; color: #f2e5ce; cursor: pointer; border-radius: 2px; }
.ag-btn:hover:not(:disabled) { border-color: var(--gold, #e7bd70); color: #fff1cf; }
.ag-btn:disabled { opacity: .4; cursor: not-allowed; }
.ag-btn.is-primary { background: linear-gradient(180deg, #f1d594, #d4ac61); color: #20180e; border-color: transparent; font-weight: 700; }
.ag-btn kbd { font-size: 9px; opacity: .7; border: 0; }
.ag-scene { margin: 11px 0 12px; padding: 8px 12px; border: 1px solid rgba(238,222,190,.18); border-left: 2px solid var(--gold, #e7bd70);
  background: rgba(255,255,255,.03); color: #f5e6c8; font-size: 12px; line-height: 1.6; }
.ag-grid { display: grid; grid-template-columns: 1.15fr 1fr; gap: 20px 26px; }
.ag-col { min-width: 0; }
.ag-h3 { margin: 14px 0 6px; font: 600 13px/1.5 inherit; letter-spacing: .12em; color: var(--gold, #e7bd70);
  padding-bottom: 4px; border-bottom: 1px solid rgba(238,222,190,.16); }
.ag-station-row { display: flex; align-items: center; gap: 10px; }
.ag-select { flex: 1; min-width: 0; background: #12232d; color: #ffeecc; border: 1px solid rgba(231,189,112,.4);
  padding: 6px 8px; font: inherit; font-size: 13px; }
.ag-meta { font-size: 10px; color: rgba(240,231,212,.55); white-space: nowrap; }
.ag-player { display: flex; align-items: center; gap: 8px; margin-top: 10px; }
.ag-time { margin-left: auto; font: 11px/1 ui-monospace, Menlo, monospace; color: rgba(240,231,212,.6); }
.ag-progress { height: 4px; margin-top: 8px; background: rgba(255,255,255,.08); overflow: hidden; }
.ag-progress-bar { height: 100%; width: 0%; background: linear-gradient(90deg, #a77a37, #ffe1a0); transition: width .12s linear; }
.ag-cue { margin-top: 10px; padding: 11px 14px; min-height: 2.8em; border: 1px solid rgba(231,189,112,.34);
  background: linear-gradient(180deg, rgba(28,45,54,.75), rgba(14,26,34,.8)); font: 400 17px/1.75 "Noto Serif SC", "Songti SC", serif; color: #fff3dd; }
.ag-details { margin-top: 10px; font-size: 12px; color: rgba(240,231,212,.7); }
.ag-details summary { cursor: pointer; color: var(--gold, #e7bd70); }
.ag-narration { margin: 6px 0 0; line-height: 1.85; color: rgba(243,234,214,.86); }
.ag-anecdotes { margin: 4px 0 0; padding-left: 18px; display: grid; gap: 6px; line-height: 1.7; color: rgba(243,234,214,.85); }
.ag-note { font-size: 11px; line-height: 1.6; color: rgba(240,231,212,.55); }
.ag-suggest { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 9px; }
.ag-chip { border: 1px solid rgba(238,222,190,.25); background: rgba(255,255,255,.035); color: #f3e6cc;
  font: inherit; font-size: 11px; padding: 4px 9px; cursor: pointer; border-radius: 2px; text-align: left; }
.ag-chip:hover { border-color: var(--gold, #e7bd70); background: rgba(231,189,112,.12); }
.ag-ai-form { display: flex; gap: 7px; }
.ag-input { flex: 1; min-width: 0; background: #12232d; color: #ffeecc; border: 1px solid rgba(238,222,190,.25);
  padding: 7px 9px; font: inherit; font-size: 13px; }
.ag-input:focus { outline: 1px solid var(--gold, #e7bd70); }
.ag-answer { margin-top: 10px; padding: 11px 13px; border-left: 2px solid var(--gold, #e7bd70);
  background: rgba(255,255,255,.04); line-height: 1.8; }
.ag-answer.is-hidden { display: none !important; }
.ag-answer-text { margin: 0; font-size: 13.5px; color: #f8efdd; white-space: pre-wrap; }
.ag-answer-meta { margin-top: 6px; font-size: 10px; color: rgba(240,231,212,.5); }
.ag-field { display: block; margin: 6px 0; font-size: 11px; color: rgba(240,231,212,.7); }
.ag-field .ag-input { display: block; width: 100%; box-sizing: border-box; margin-top: 3px; }
.ag-ai-config-buttons { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 6px; }
.ag-foot { margin-top: 14px; padding-top: 8px; border-top: 1px dashed rgba(238,222,190,.18); font-size: 10px; color: rgba(240,231,212,.4); }
/* W14: 单行字幕 —— 与右下角山行仪表同缘（right = --hud-edge），悬于仪表正上方。 */
#audio-guide-subtitle { position: fixed; right: var(--hud-edge, 24px); bottom: calc(var(--hud-bottom, 18px) + 62px); z-index: 35; display: flex; align-items: center; gap: 14px; max-width: calc(100vw - var(--hud-edge, 24px) * 2); pointer-events: none; padding: 8px 16px 8px 14px; background: linear-gradient(90deg, rgba(6,14,20,.7), rgba(6,14,20,.9)); border-top: 1px solid rgba(231,189,112,.3); border-bottom: 1px solid rgba(231,189,112,.16); border-right: 2px solid var(--gold, #e8c078); text-shadow: 0 2px 6px rgba(0,0,0,.9); }
#audio-guide-subtitle.is-hidden { display: none !important; }
.ag-sub-head { flex: none; font-size: 11px; letter-spacing: .1em; color: var(--gold, #e8c078); white-space: nowrap; }
.ag-sub-cue { flex: 1 1 auto; min-width: 0; margin: 0; font: 400 17px/1.35 var(--font-serif, "Noto Serif SC", "Songti SC", serif); color: #fff6e4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ag-sub-meta { flex: none; font-size: 10px; color: rgba(240,231,212,.55); white-space: nowrap; font-variant-numeric: tabular-nums; }
.ag-pois-wrap { margin-top: 6px; }
.ag-pois { display: flex; flex-wrap: wrap; gap: 6px; }
.ag-poi-btn { border: 1px solid rgba(231,189,112,.3); background: rgba(255,255,255,.03); color: #f5e7ca; font: inherit; font-size: 11px; padding: 4px 8px; cursor: pointer; border-radius: 2px; }
.ag-poi-btn:hover, .ag-poi-btn.is-active { border-color: var(--gold, #e7bd70); background: rgba(231,189,112,.15); }
.ag-auto-status { margin: -6px 0 10px; }
.ag-poems-wrap, .ag-history-wrap { margin-top: 6px; }
.ag-poem { margin: 8px 0; padding: 8px 11px; border-left: 2px solid rgba(231,189,112,.55); background: rgba(255,255,255,.03); }
.ag-poem-head { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.ag-poem-title { color: #ffe6ae; font: 600 13px/1.5 var(--font-serif, "Noto Serif SC", "Songti SC", serif); }
.ag-poem-by { font-size: 10px; color: rgba(240,231,212,.55); }
.ag-poem-text { margin: 4px 0 0; white-space: pre-line; line-height: 1.85; color: #f7eddc; font: 400 13px/1.85 var(--font-serif, "Noto Serif SC", "Songti SC", serif); }
.ag-poem-note { margin: 4px 0 0; font-size: 10px; line-height: 1.6; color: rgba(240,231,212,.55); }
.ag-poem-src { opacity: .8; }
.ag-history { display: grid; gap: 5px; }
.ag-history-btn { display: flex; align-items: center; gap: 8px; text-align: left; width: 100%; border: 1px solid rgba(231,189,112,.25); background: rgba(255,255,255,.03); color: #f5e7ca; font: inherit; padding: 5px 8px; cursor: pointer; border-radius: 2px; }
.ag-history-btn:hover, .ag-history-btn.is-active { border-color: var(--gold, #e7bd70); background: rgba(231,189,112,.14); }
.ag-hist-order { font: 10px/1 ui-monospace, Menlo, monospace; color: var(--gold, #e7bd70); }
.ag-hist-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.ag-hist-title { font-size: 12px; }
.ag-hist-era { font-size: 10px; color: rgba(240,231,212,.5); }
.ag-hist-ico { font-size: 10px; color: var(--gold, #e7bd70); }
@media (max-width: 760px) { .ag-grid { grid-template-columns: 1fr; } .ag-card { padding: 14px; } #audio-guide-fab { top: auto; bottom: 84px; right: 12px; } }
`
