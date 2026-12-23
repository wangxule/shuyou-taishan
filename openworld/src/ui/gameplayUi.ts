/**
 * GameplayUi — DOM overlay for the C vertical slice (task-62).
 *
 * Created entirely from code so the frozen index.html / main.ts / styles.css stay
 * untouched: mount() appends #gameplay-root to #stage and injects one <style>.
 * Renders four things from the controller's JSON view (GameplayView):
 *   #gp-quest     quest tracker + 通关文牒 stamp folio + bag line (top-left)
 *   #gp-prompt    [G] 交谈 · 关帝庙守门人 prompt (bottom-centre, blocked hints)
 *   #gp-dialogue  speaker / text / choices / 继续 / 离开 (dialog bottom sheet)
 *   #gp-journal   quests + stamps + codex + inventory overlay (J / button)
 *
 * All copy that is not content data is generic chrome; content text is rendered
 * with escapeHtml. No state lives here: render(view, screen) is idempotent.
 */

import type { DialogueView } from '../gameplay/index.ts'
import type { GameplayPromptView, GameplayView } from './gameplayController.ts'

export interface GameplayUiCallbacks {
  onInteract(): void
  onChoose(choiceId: string): void
  onAdvance(): void
  onCancel(): void
  /** C extend (task-65): buy/sell one unit in the active shop overlay. */
  onTrade(action: 'buy' | 'sell', offerId: string, qty: number): void
  /** C extend: close the shop overlay (Esc / 关闭 button). */
  onShopClose(): void
}

/** Task-78: optional non-data chrome theme (content ids stay data-driven; this only picks default copy). */
export interface GameplayUiOptions {
  /** 'cslice' (default) = C street slice; 'dmain' = D four-chapter mainline on the full route. */
  contentId?: 'cslice' | 'dmain'
}

export type GameplayUiScreen = 'boot' | 'title' | 'loading' | 'playing' | 'paused' | 'dialogue' | 'photo' | 'result' | string

const STYLE_ID = 'gameplay-ui-style'

/**
 * W14: display-only cleanup for data-driven content. The content JSON intentionally carries
 * 「（设计级）」/「设计级测试道具」 markers (unit-tested design data); the player must not read them.
 * This never changes the data or ids — only the rendered strings.
 */
export function plainUiCopy(text: string): string {
  if (!text) return text
  return String(text)
    .replace(/设计级图鉴条目：/g, '')
    .replace(/设计级导览条目/g, '导览小记')
    .replace(/设计级测试道具/g, '山行小物')
    .replace(/设计级道具/g, '山行小物')
    .replace(/设计级印章：/g, '')
    .replace(/设计级货币：/g, '')
    .replace(/设计级条目/g, '条目')
    .replace(/设计级设定/g, '设定')
    .replace(/设计级测试内容/g, '')
    .replace(/设计级主线内容/g, '')
    .replace(/设计级对话/g, '对话')
    .replace(/设计级草稿/g, '草稿')
    .replace(/（设计级）/g, '')
    .replace(/设计级/g, '')
}

function esc(value: unknown): string {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function promptHint(p: GameplayPromptView): string {
  if (p.available) return ''
  if (p.reason === 'cooldown') return '冷却中 · ' + Math.max(1, Math.ceil(p.cooldownRemainingSec ?? 0)) + ' 秒'
  if (p.reason === 'conditions') return p.hint ?? '条件未满足'
  if (p.reason === 'used') return '已经用过'
  return p.hint ?? ''
}

export class GameplayUi {
  private readonly cb: GameplayUiCallbacks
  private root: HTMLElement | null = null
  private els: Record<string, HTMLElement> = {}
  private lastView: GameplayView | null = null
  private lastScreen: GameplayUiScreen = 'boot'
  private lastKey = ''
  private journalOpen = false
  private readonly contentId: 'cslice' | 'dmain'

  constructor(callbacks: GameplayUiCallbacks, options: GameplayUiOptions = {}) {
    this.cb = callbacks
    this.contentId = options.contentId ?? 'cslice'
  }

  /** Idempotent: create #gameplay-root + style inside #stage and bind one delegated click listener. */
  mount(): void {
    if (this.root) return
    const host = document.getElementById('stage') ?? document.body
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = GAMEPLAY_CSS + GAMEPLAY_EXTEND_CSS
      style.textContent = GAMEPLAY_CSS + GAMEPLAY_EXTEND_CSS + GAMEPLAY_NPC_CSS
      document.head.appendChild(style)
    }
    const root = document.createElement('div')
    root.id = 'gameplay-root'
    root.innerHTML = [
      '<aside id="gp-quest" class="is-hidden" aria-label="任务与印章">',
      '  <div class="gp-eyebrow">山行手记 · 红门</div>',
      '  <div id="gp-quest-list"></div>',
      '  <div id="gp-stamps"></div>',
      '  <div id="gp-bag" class="gp-bag"></div>',
      '  <div class="gp-quest-foot"><span>G 互动 · J 图鉴</span><button id="gp-journal-btn" type="button">图鉴 / 印章</button></div>',
      '</aside>',
      '<div id="gp-twhud" class="is-hidden" aria-label="时间 · 天气 · 钱包">',
      '  <span id="gp-timeweather" class="gp-tw" aria-live="off">',
      '    <span id="gp-tw-season">春</span><span class="gp-tw-sep">·</span><span id="gp-tw-day">第 1 日</span>',
      '    <b id="gp-tw-clock">08:00</b><span id="gp-tw-weather" class="gp-tw-weather">晴</span><span id="gp-tw-temp">12°C</span><span id="gp-tw-forced" class="gp-tw-forced is-hidden">强制</span>',
      '  </span>',
      '  <span id="gp-wallet" class="gp-wallet is-hidden"></span>',
      '  <span id="gp-npc-activity" class="gp-npc-activity" aria-label="街市摊主活动">',
      '    <span id="gp-npc-name" class="gp-npc-name">摊主</span><span class="gp-npc-sep">·</span><b id="gp-npc-activity-label">—</b>',
      '  </span>',
      '</div>',
      '<div id="gp-prompt" class="is-hidden" role="button" aria-label="互动提示">',
      '  <kbd>G</kbd><span class="gp-prompt-verb"></span><span class="gp-prompt-dot">·</span><b id="gp-prompt-label"></b><span id="gp-prompt-hint"></span>',
      '</div>',
      '<section id="gp-dialogue" class="is-hidden" role="dialog" aria-modal="true" aria-label="对话">',
      '  <div class="gp-dialogue-card">',
      '    <div class="gp-dialogue-head"><span id="gp-dialogue-speaker"></span><span class="gp-dialogue-tag">山中问答</span></div>',
      '    <p id="gp-dialogue-text"></p>',
      '    <div id="gp-dialogue-choices"></div>',
      '    <div class="gp-dialogue-foot"><span id="gp-dialogue-hint"></span>',
      '      <button id="gp-dialogue-advance" class="gp-btn is-primary" type="button">继续 <kbd>Enter</kbd></button>',
      '      <button id="gp-dialogue-cancel" class="gp-btn" type="button">离开 <kbd>Esc</kbd></button>',
      '    </div>',
      '  </div>',
      '</section>',
      '<section id="gp-shop" class="is-hidden" role="dialog" aria-modal="true" aria-label="商店">',
      '  <div class="gp-shop-card">',
      '    <div class="gp-shop-head">',
      '      <div><div class="gp-eyebrow">山间小铺 · 红门</div><h2 id="gp-shop-name"></h2><p id="gp-shop-desc"></p></div>',
      '      <div class="gp-shop-headside"><div id="gp-shop-wallet" class="gp-shop-wallet"></div><button id="gp-shop-close" class="gp-btn" type="button">关闭 <kbd>Esc</kbd></button></div>',
      '    </div>',
      '    <p id="gp-shop-locked" class="gp-shop-locked is-hidden"></p>',
      '    <div id="gp-shop-offers"></div>',
      '    <p class="gp-journal-note">山间小铺，铜钱与香火券皆可用于此程。</p>',
      '  </div>',
      '</section>',
      '<section id="gp-journal" class="is-hidden" role="dialog" aria-modal="true" aria-label="图鉴 · 印章 · 行囊">',
      '  <div class="gp-journal-card">',
      '    <div class="gp-journal-head"><div><div class="gp-eyebrow">行囊 · 图鉴 · 印章</div><h2>红门行记</h2><p class="gp-journal-sub" id="gp-journal-sub">数游泰山 · 泰山御道 · 山行手记</p></div><button id="gp-journal-close" class="gp-btn" type="button">关闭 <kbd>J</kbd></button></div>',
      '    <div class="gp-journal-stats" id="gp-journal-stats"></div>',
      '    <div id="gp-journal-body" class="gp-journal-grid"></div>',
      '    <p class="gp-journal-note">山行所记，皆是脚下所见。</p>',
      '  </div>',
      '</section>',
    ].join('')
    host.appendChild(root)
    this.root = root
    this.applyContentCopy()
    for (const id of ['gp-quest', 'gp-quest-list', 'gp-stamps', 'gp-bag', 'gp-journal-btn', 'gp-twhud', 'gp-timeweather', 'gp-tw-season', 'gp-tw-day', 'gp-tw-clock', 'gp-tw-weather', 'gp-tw-temp', 'gp-tw-forced', 'gp-wallet', 'gp-npc-activity', 'gp-npc-name', 'gp-npc-activity-label', 'gp-prompt', 'gp-prompt-label', 'gp-prompt-hint', 'gp-dialogue', 'gp-dialogue-speaker', 'gp-dialogue-text', 'gp-dialogue-choices', 'gp-dialogue-hint', 'gp-dialogue-advance', 'gp-dialogue-cancel', 'gp-shop', 'gp-shop-name', 'gp-shop-desc', 'gp-shop-wallet', 'gp-shop-close', 'gp-shop-locked', 'gp-shop-offers', 'gp-journal', 'gp-journal-body', 'gp-journal-close', 'gp-journal-stats']) {
      const el = document.getElementById(id)
      if (el) this.els[id] = el
    }
    root.addEventListener('click', (event) => this.onClick(event))
  }

  /**
   * GA-08: tear down the #gameplay-root DOM (and its delegated click listener) so a
   * disposed app leaves no stale HUD/listeners behind. mount() can rebuild it afterwards.
   */
  unmount(): void {
    try { this.root?.remove() } catch { /* best effort */ }
    this.root = null
    this.els = {}
    this.lastView = null
    this.lastScreen = 'boot'
    this.lastKey = ''
    this.journalOpen = false
  }

  /** Task-78: non-data chrome copy for the optional D mainline mode (default C slice copy is untouched). */
  private applyContentCopy(): void {
    if (this.contentId !== 'dmain' || !this.root) return
    const questEyebrow = this.root.querySelector('#gp-quest .gp-eyebrow')
    if (questEyebrow) questEyebrow.textContent = '一日登顶 · 山行手记'
    const journalTitle = this.root.querySelector('#gp-journal .gp-journal-head h2')
    if (journalTitle) journalTitle.textContent = '一日登顶 · 主线行记'
    const journalNote = this.root.querySelector('#gp-journal .gp-journal-note')
    if (journalNote) journalNote.textContent = '四章山行，二十六站；一路所见所感，皆记于此。'
    const dialogueTag = this.root.querySelector('#gp-dialogue .gp-dialogue-tag')
    if (dialogueTag) dialogueTag.textContent = '山中问答'
    const journalSub = this.root.querySelector('#gp-journal .gp-journal-sub')
    if (journalSub) journalSub.textContent = '数游泰山 · 泰山御道 · 四章主线'
  }

  isJournalOpen(): boolean { return this.journalOpen }
  /** True while a kind:'shop' interaction has surfaced a shop overlay. */
  isShopOpen(): boolean { return this.lastView?.shop != null }
  toggleJournal(force?: boolean): boolean {
    this.journalOpen = force === undefined ? !this.journalOpen : force
    this.applyJournalVisibility()
    if (this.lastView) this.render(this.lastView, this.lastScreen, true)
    return this.journalOpen
  }
  closeJournal(): void { if (this.journalOpen) this.toggleJournal(false) }

  private applyJournalVisibility(): void {
    this.els['gp-journal']?.classList.toggle('is-hidden', !this.journalOpen)
    this.root?.classList.toggle('is-journal-open', this.journalOpen)
  }

  private onClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null
    if (!target) return
    const choice = target.closest('[data-choice-id]') as HTMLElement | null
    if (choice) {
      if (choice.getAttribute('data-available') === 'true') this.cb.onChoose(String(choice.getAttribute('data-choice-id')))
      return
    }
    const trade = target.closest('[data-shop-action]') as HTMLElement | null
    if (trade) {
      const action = trade.getAttribute('data-shop-action')
      const offerId = String(trade.getAttribute('data-offer-id') ?? '')
      if (offerId && (action === 'buy' || action === 'sell')) this.cb.onTrade(action, offerId, 1)
      return
    }
    if (target.closest('#gp-shop-close')) { this.cb.onShopClose(); return }
    if (target.closest('#gp-dialogue-advance')) { this.cb.onAdvance(); return }
    if (target.closest('#gp-dialogue-cancel')) { this.cb.onCancel(); return }
    if (target.closest('#gp-prompt')) { this.cb.onInteract(); return }
    if (target.closest('#gp-journal-close')) { this.closeJournal(); return }
    if (target.closest('#gp-journal-btn')) { if (!this.isShopOpen()) this.toggleJournal(); return }
  }

  /** Idempotent frame render: only touches the DOM when the view/screen/journal changed. */
  render(view: GameplayView, screen: GameplayUiScreen = 'playing', force = false): void {
    if (!this.root) this.mount()
    this.lastView = view
    this.lastScreen = screen
    const key = JSON.stringify([screen, view, this.journalOpen])
    if (!force && key === this.lastKey) return
    this.lastKey = key
    this.applyJournalVisibility()
    this.renderTimeWeather(view, screen)
    this.renderNpcSchedule(view)
    this.renderQuest(view, screen)
    this.renderShop(view, screen)
    this.renderPrompt(view, screen)
    this.renderDialogue(view.dialogue)
    if (this.journalOpen) this.renderJournal(view)
  }

  private renderTimeWeather(view: GameplayView, screen: GameplayUiScreen): void {
    const hud = this.els['gp-twhud']
    if (!hud) return
    const beforePlay = screen === 'boot' || screen === 'loading' || screen === 'title' || screen === 'result'
    hud.classList.toggle('is-hidden', beforePlay)
    if (beforePlay) return
    const tw = view.timeWeather
    const el = this.els['gp-timeweather']
    el.setAttribute('data-clock', tw.clockText)
    el.setAttribute('data-weather', tw.weather)
    el.setAttribute('data-season', tw.season)
    el.setAttribute('data-forced', tw.forced ? 'true' : 'false')
    el.setAttribute('data-day', String(tw.day + 1))
    this.els['gp-tw-season'].textContent = tw.seasonLabel
    this.els['gp-tw-day'].textContent = '第 ' + (tw.day + 1) + ' 日'
    this.els['gp-tw-clock'].textContent = tw.clockText
    this.els['gp-tw-weather'].textContent = tw.weatherLabel
    this.els['gp-tw-temp'].textContent = Math.round(tw.temperatureC) + '°C'
    this.els['gp-tw-forced'].classList.toggle('is-hidden', !tw.forced)
    const walletEl = this.els['gp-wallet']
    if (view.wallet.currencies.length > 0) {
      walletEl.innerHTML = view.wallet.currencies.map((c) => '<span class="gp-wallet-item" data-currency="' + esc(c.id) + '" data-amount="' + c.amount + '">' + esc(plainUiCopy(c.name)) + ' <b>' + c.amount + '</b> ' + esc(c.symbol ?? '') + '</span>').join('')
      walletEl.classList.remove('is-hidden')
    } else {
      walletEl.innerHTML = ''
      walletEl.classList.add('is-hidden')
    }
  }

  /** C NPC schedule (task-70): HUD chip showing the wired vendor's current activity + rule. */
  private renderNpcSchedule(view: GameplayView): void {
    const el = this.els['gp-npc-activity']
    if (!el) return
    const schedule = view.npcSchedule
    const row = schedule?.npcs?.[0] ?? null
    el.classList.toggle('is-hidden', !row)
    if (!row) return
    el.setAttribute('data-npc-id', row.npcId)
    el.setAttribute('data-activity', row.activity)
    el.setAttribute('data-activity-label', row.activityLabel)
    el.setAttribute('data-rule-id', row.ruleId ?? '')
    el.setAttribute('data-priority', String(row.priority))
    el.setAttribute('data-fallback', row.fallback ? 'true' : 'false')
    el.setAttribute('data-transitions', String(row.transitions))
    el.setAttribute('data-since-clock', row.sinceClockText)
    el.setAttribute('data-tick-count', String(schedule.tickCount))
    this.els['gp-npc-name'].textContent = plainUiCopy(row.name ?? row.npcId)
    this.els['gp-npc-activity-label'].textContent = row.activityLabel
    el.setAttribute('aria-label', '街市摊主活动：' + row.activityLabel)
    el.title = (row.name ?? '红门街市摊主') + ' · ' + row.activityLabel
  }

  private renderShop(view: GameplayView, screen: GameplayUiScreen): void {
    const el = this.els['gp-shop']
    if (!el) return
    const shop = view.shop
    const show = screen === 'playing' && shop !== null && !this.journalOpen
    el.classList.toggle('is-hidden', !show)
    if (!show || !shop) return
    el.setAttribute('data-shop-id', shop.id)
    el.setAttribute('data-open', shop.open ? 'true' : 'false')
    this.els['gp-shop-name'].textContent = plainUiCopy(shop.name)
    this.els['gp-shop-desc'].textContent = plainUiCopy(shop.description ?? '')
    const cur = view.wallet.currencies.find((c) => c.id === shop.currency)
    const symbol = cur?.symbol ?? ''
    const money = (n: number | null): string => n === null ? '—' : String(n) + symbol
    this.els['gp-shop-wallet'].innerHTML = view.wallet.currencies.map((c) => '<span class="gp-wallet-item" data-currency="' + esc(c.id) + '">' + esc(c.name) + ' <b>' + c.amount + '</b> ' + esc(c.symbol ?? '') + '</span>').join('')
    this.els['gp-shop-wallet'].setAttribute('data-currency', shop.currency)
    const locked = this.els['gp-shop-locked']
    locked.classList.toggle('is-hidden', shop.open)
    locked.textContent = shop.open ? '' : '暂未开张：' + plainUiCopy(shop.hint ?? '条件未满足')
    this.els['gp-shop-offers'].innerHTML = shop.offers.map((o) => {
      const buyHint = !o.canBuy ? (o.buyHint ?? '') : ''
      const sellHint = !o.canSell ? (o.sellHint ?? '') : ''
      const stockText = o.stock === null ? '库存不限' : '库存 ' + o.stock + (o.initialStock !== null ? ' / ' + o.initialStock : '')
      const limitText = o.buyLimit !== null ? '限购 ' + o.buyLimit + ' 件（已购 ' + o.purchased + '）' : ''
      const hintText = [buyHint, sellHint].filter(Boolean).join(' · ')
      return '<div class="gp-offer' + (o.canBuy ? '' : ' is-locked') + '" data-offer-id="' + esc(o.id) + '" data-can-buy="' + o.canBuy + '" data-can-sell="' + o.canSell + '" data-owned="' + o.owned + '" data-stock="' + (o.stock === null ? '' : o.stock) + '" data-purchased="' + o.purchased + '" data-buy-limit="' + (o.buyLimit === null ? '' : o.buyLimit) + '">'
        + '<div class="gp-offer-main"><div class="gp-offer-name">' + esc(plainUiCopy(o.name)) + ' <span class="gp-offer-owned">持有 ' + o.owned + '</span></div>'
        + (o.description ? '<div class="gp-offer-desc">' + esc(plainUiCopy(o.description)) + '</div>' : '')
        + '<div class="gp-offer-meta">买 ' + money(o.buyPrice) + ' · 卖 ' + money(o.sellPrice) + ' · ' + stockText + (limitText ? ' · ' + limitText : '') + '</div>'
        + (hintText ? '<div class="gp-offer-hint">' + esc(plainUiCopy(hintText)) + '</div>' : '')
        + '</div><div class="gp-offer-actions">'
        + '<button type="button" class="gp-btn gp-buy-btn" data-shop-action="buy" data-offer-id="' + esc(o.id) + '"' + (o.canBuy ? '' : ' disabled') + '>买 1 <span class="gp-price">' + money(o.buyPrice) + '</span></button>'
        + '<button type="button" class="gp-btn gp-sell-btn" data-shop-action="sell" data-offer-id="' + esc(o.id) + '"' + (o.canSell ? '' : ' disabled') + '>卖 1 <span class="gp-price">' + money(o.sellPrice) + '</span></button>'
        + '</div></div>'
    }).join('')
  }

  private renderQuest(view: GameplayView, screen: GameplayUiScreen): void {
    const el = this.els['gp-quest']
    if (!el) return
    const beforePlay = screen === 'boot' || screen === 'loading' || screen === 'title' || screen === 'result'
    el.classList.toggle('is-hidden', beforePlay)
    if (beforePlay) return
    const active = view.journal.quests.filter((q) => q.active)
    const completed = view.journal.quests.filter((q) => q.status === 'completed')
    let html = ''
    for (const q of active) {
      const pips = q.stageCount > 1
        ? '<div class="gp-quest-pips" aria-hidden="true">' + Array.from({ length: q.stageCount }, (_, i) => '<i class="' + (i < q.stage ? 'is-done' : i === q.stage ? 'is-now' : '') + '"></i>').join('') + '</div>'
        : ''
      const chapterLine = q.chapter && !q.chapter.includes(q.title) ? '<div class="gp-quest-chapter">' + esc(plainUiCopy(q.chapter)) + '</div>' : ''
      html += '<div class="gp-quest-item" data-quest-id="' + esc(q.id) + '" data-status="active" data-stage="' + q.stage + '">'
        + '<div class="gp-quest-head"><span class="gp-quest-title">' + esc(plainUiCopy(q.title)) + '</span><span class="gp-quest-step">' + (q.stage + 1) + '/' + q.stageCount + '</span></div>'
        + chapterLine
        + (q.stageTitle ? '<div class="gp-quest-stage">' + esc(plainUiCopy(q.stageTitle)) + '</div>' : '')
        + pips
        + '<ul class="gp-objectives">'
        + q.objectives.map((o) => '<li class="gp-obj' + (o.done ? ' is-done' : '') + '" data-objective-id="' + esc(o.id) + '" data-done="' + (o.done ? 'true' : 'false') + '" data-value="' + o.value + '" data-target="' + o.target + '"><span class="gp-obj-mark">' + (o.done ? '☑' : '☐') + '</span><span class="gp-obj-text">' + esc(plainUiCopy(o.description)) + (o.optional ? ' <em>可选</em>' : '') + '</span><span class="gp-obj-count">' + o.value + '/' + o.target + '</span></li>').join('')
        + '</ul></div>'
    }
    for (const q of completed) {
      html += '<div class="gp-quest-item is-completed" data-quest-id="' + esc(q.id) + '" data-status="completed"><span class="gp-quest-check">✓</span><span class="gp-quest-title">' + esc(plainUiCopy(q.title)) + '</span><span class="gp-quest-done">已完成</span></div>'
    }
    if (!html) html = '<div class="gp-empty">暂无手记</div>'
    this.els['gp-quest-list'].innerHTML = html

    const stamps = view.journal.stamps
    if (stamps.length > 0) {
      const pct = view.journal.stampTotal > 0 ? Math.round(view.journal.stampCount / view.journal.stampTotal * 100) : 0
      this.els['gp-stamps'].innerHTML = '<details class="gp-stamps-fold"><summary class="gp-stamps-summary"><span>通关文牒 · 印章</span><span id="gp-stamp-count">' + view.journal.stampCount + ' / ' + view.journal.stampTotal + ' 印</span></summary>'
        + '<div class="gp-stamps-bar" aria-hidden="true"><i style="width:' + pct + '%"></i></div>'
        + '<div class="gp-stamp-row">' + stamps.map((s) => '<span class="gp-stamp' + (s.collected ? ' is-collected' : '') + '" data-stamp-id="' + esc(s.id) + '" data-collected="' + (s.collected ? 'true' : 'false') + '">' + (s.collected ? '印 · ' : '未盖 · ') + esc(plainUiCopy(s.name)) + '</span>').join('') + '</div></details>'
    } else {
      this.els['gp-stamps'].innerHTML = ''
    }
    this.els['gp-bag'].innerHTML = view.journal.inventory.length > 0
      ? '<span class="gp-bag-label">行囊</span>' + view.journal.inventory.map((i) => '<span class="gp-bag-item">' + esc(plainUiCopy(i.name)) + ' <b>×' + i.count + '</b></span>').join('')
      : ''
  }

  private renderPrompt(view: GameplayView, screen: GameplayUiScreen): void {
    const el = this.els['gp-prompt']
    if (!el) return
    const prompt = view.prompt
    const show = screen === 'playing' && !this.journalOpen && view.shop === null && prompt !== null
    el.classList.toggle('is-hidden', !show)
    if (!show || !prompt) return
    el.classList.toggle('is-blocked', !prompt.available)
    el.setAttribute('data-interaction-id', prompt.id)
    el.setAttribute('data-available', prompt.available ? 'true' : 'false')
    el.setAttribute('data-reason', prompt.reason ?? '')
    const verb = el.querySelector('.gp-prompt-verb') as HTMLElement | null
    if (verb) verb.textContent = plainUiCopy(prompt.prompt)
    this.els['gp-prompt-label'].textContent = plainUiCopy(prompt.label)
    this.els['gp-prompt-hint'].textContent = plainUiCopy(promptHint(prompt))
  }

  private renderDialogue(view: DialogueView | null): void {
    const el = this.els['gp-dialogue']
    if (!el) return
    el.classList.toggle('is-hidden', !view)
    if (!view) return
    el.setAttribute('data-dialogue-id', view.dialogueId)
    el.setAttribute('data-node-id', view.nodeId)
    this.els['gp-dialogue-speaker'].textContent = plainUiCopy(view.speaker ?? '旁白')
    this.els['gp-dialogue-text'].textContent = plainUiCopy(view.text)
    const choicesEl = this.els['gp-dialogue-choices']
    if (view.choices.length > 0) {
      choicesEl.innerHTML = view.choices.map((c, index) => {
        const hint = !c.available && c.hint ? ' <span class="gp-choice-hint">' + esc(plainUiCopy(c.hint)) + '</span>' : ''
        return '<button type="button" class="gp-choice" data-choice-id="' + esc(c.id) + '" data-available="' + (c.available ? 'true' : 'false') + '"' + (c.available ? '' : ' disabled') + '>'
          + '<span class="gp-choice-num">' + (index + 1) + '</span><span class="gp-choice-text">' + esc(plainUiCopy(c.text)) + '</span>' + hint + '</button>'
      }).join('')
    } else {
      choicesEl.innerHTML = ''
    }
    this.els['gp-dialogue-advance'].classList.toggle('is-hidden', !view.canAdvance)
    this.els['gp-dialogue-hint'].textContent = view.choices.length > 0 ? '选择一项（点击或按 1-' + Math.min(9, view.choices.length) + '）' : 'Enter 继续 · Esc 离开'
  }

  private renderJournal(view: GameplayView): void {
    const body = this.els['gp-journal-body']
    if (!body) return
    const j = view.journal
    const NUM = ['壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖', '拾']
    const quests = j.quests.map((q, qi) => {
      const statusLabel = q.status === 'active' ? '进行中' : q.status === 'completed' ? '已完成' : q.status === 'failed' ? '失败' : '未开始'
      const chapterText = q.chapter && !q.chapter.includes(q.title) ? esc(plainUiCopy(q.chapter)) : ''
      const meta = [chapterText, q.stageTitle ? esc(plainUiCopy(q.stageTitle)) : ''].filter(Boolean).join(' · ')
      const objs = q.objectives.length > 0
        ? '<ul class="gp-journal-objs">' + q.objectives.map((o) => '<li class="' + (o.done ? 'is-done' : '') + '"><span class="gp-journal-obj-mark">' + (o.done ? '✓' : '○') + '</span><span class="gp-journal-obj-text">' + esc(plainUiCopy(o.description)) + '</span><span class="gp-journal-obj-count">' + o.value + '/' + o.target + '</span>' + (o.optional ? '<em>可选</em>' : '') + '</li>').join('') + '</ul>'
        : ''
      const desc = q.description ? '<p class="gp-journal-quest-desc">' + esc(plainUiCopy(q.description)) + '</p>' : ''
      const descBlock = q.active ? desc : (q.description ? '<details class="gp-journal-more"><summary>此章行止</summary>' + desc + '</details>' : '')
      return '<article class="gp-journal-quest' + (q.active ? ' is-active' : '') + '">'
        + '<div class="gp-journal-quest-head"><span class="gp-journal-quest-idx' + (q.status === 'completed' ? ' is-done' : '') + '">' + (q.status === 'completed' ? '✓' : (NUM[qi] ?? String(qi + 1))) + '</span>'
        + '<div class="gp-journal-quest-titlewrap"><div class="gp-journal-quest-title">' + esc(plainUiCopy(q.title)) + '</div>'
        + (meta ? '<div class="gp-journal-quest-meta">' + meta + '</div>' : '') + '</div>'
        + '<span class="gp-journal-tag' + (q.active ? ' is-active' : q.status === 'completed' ? ' is-got' : '') + '">' + statusLabel + '</span></div>'
        + objs + descBlock + '</article>'
    }).join('')
    const stamps = j.stamps.map((s) => '<li class="' + (s.collected ? 'is-collected' : 'is-done') + '"><span class="gp-journal-tag' + (s.collected ? ' is-got' : '') + '">' + (s.collected ? '已盖' : '未盖') + '</span>' + esc(plainUiCopy(s.name)) + '</li>').join('')
    const unlocked = j.codex.filter((c) => c.unlocked).length
    const codex = j.codex.map((c) => '<li class="' + (c.unlocked ? '' : 'is-done') + '"><span class="gp-journal-tag' + (c.unlocked ? ' is-got' : '') + '">' + (c.unlocked ? '已解锁' : '未解锁') + '</span><span class="gp-journal-codex-name">' + esc(plainUiCopy(c.name)) + '</span>' + (c.description ? '<div class="gp-journal-codex-desc">' + esc(plainUiCopy(c.description)) + '</div>' : '') + '</li>').join('')
    const bag = j.inventory.length > 0 ? j.inventory.map((i) => '<li>' + esc(plainUiCopy(i.name)) + ' <b>×' + i.count + '</b></li>').join('') : '<li class="is-done">行囊空空</li>'
    const stampPct = j.stampTotal > 0 ? Math.round(j.stampCount / j.stampTotal * 100) : 0
    const codexPct = j.codex.length > 0 ? Math.round(unlocked / j.codex.length * 100) : 0
    body.innerHTML = '<div class="gp-journal-col"><h3 class="gp-journal-h">山行手记<span>四章 · 一程山水</span></h3><div class="gp-journal-quests">' + (quests || '<div class="gp-empty">暂无任务</div>') + '</div></div>'
      + '<div class="gp-journal-col gp-journal-col-side">'
      + '<details class="gp-journal-fold" open><summary class="gp-journal-sum"><span>印章 ' + j.stampCount + ' / ' + j.stampTotal + '</span><i class="gp-journal-bar" aria-hidden="true"><b style="width:' + stampPct + '%"></b></i></summary><ul class="gp-journal-list gp-journal-stamps">' + stamps + '</ul></details>'
      + '<details class="gp-journal-fold"><summary class="gp-journal-sum"><span>图鉴 ' + unlocked + ' / ' + j.codex.length + '</span><i class="gp-journal-bar" aria-hidden="true"><b style="width:' + codexPct + '%"></b></i></summary><ul class="gp-journal-list gp-journal-codex">' + codex + '</ul></details>'
      + '<details class="gp-journal-fold" open><summary class="gp-journal-sum"><span>行囊 ' + j.inventory.length + ' 件</span></summary><ul class="gp-journal-list gp-journal-bag">' + bag + '</ul></details>'
      + '</div>'
    const stats = this.els['gp-journal-stats']
    if (stats) stats.innerHTML = '<span>印章 <b>' + j.stampCount + '</b> / ' + j.stampTotal + '</span><span>图鉴 <b>' + unlocked + '</b> / ' + j.codex.length + '</span><span>行囊 <b>' + j.inventory.length + '</b> 件</span><em>数游泰山 · 泰山御道</em>'
  }
}

export const GAMEPLAY_CSS = "#gameplay-root { position: absolute; inset: 0; z-index: 6; pointer-events: none; font-family: ui-sans-serif, system-ui, \"PingFang SC\", \"Microsoft YaHei\", sans-serif; color: #f3ead6; }\n#gameplay-root button { font: inherit; color: inherit; }\n.gp-eyebrow { font-size: 10px; letter-spacing: .18em; color: var(--gold); font-weight: 650; text-transform: uppercase; }\n\n/* ---- quest tracker + stamp folio (top-left under the brand pill) ---- */\n#gp-quest { position: absolute; left: var(--hud-edge, 24px); top: 84px; width: 300px; padding: 12px 14px 10px; background: linear-gradient(180deg, rgba(11,20,27,.8), rgba(11,20,27,.58)); border: 1px solid var(--line); border-left: 2px solid var(--gold); backdrop-filter: blur(8px); font-size: 12px; line-height: 1.55; text-shadow: 0 1px 6px rgba(0,0,0,.6); max-height: calc(100vh - 330px); overflow: hidden; }\n#gp-quest.is-hidden { display: none !important; }\n#gp-quest .gp-quest-item + .gp-quest-item { margin-top: 10px; padding-top: 9px; border-top: 1px dashed rgba(238,222,190,.16); }\n.gp-quest-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }\n.gp-quest-title { font: 600 17px/1.3 var(--font-serif, \"Noto Serif SC\", serif); letter-spacing: .08em; color: #fbf3e1; }\n.gp-quest-step { padding: 2px 7px; border: 1px solid rgba(231,189,112,.3); border-radius: 999px; font: 10px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--gold); white-space: nowrap; }\n.gp-quest-chapter { font-size: 10px; color: rgba(240,231,212,.55); letter-spacing: .05em; margin-top: 2px; }\n.gp-quest-stage { font-size: 12px; color: var(--gold); margin: 5px 0 3px; }\n.gp-objectives { list-style: none; margin: 2px 0 0; padding: 0; display: grid; gap: 3px; }\n.gp-quest-pips { display: flex; gap: 4px; margin: 8px 0 3px; }\n.gp-quest-pips i { flex: 1; height: 3px; border-radius: 1px; background: rgba(255,255,255,.16); }\n.gp-quest-pips i.is-done { background: var(--gold-deep); }\n.gp-quest-pips i.is-now { background: var(--gold); box-shadow: 0 0 8px rgba(232,192,120,.7); }\n.gp-stamps-bar { height: 2px; margin: 6px 0 1px; background: rgba(255,255,255,.1); }\n.gp-stamps-bar i { display: block; height: 100%; background: linear-gradient(90deg, #a77a37, #f3d694); }\n.gp-obj { display: flex; align-items: baseline; gap: 7px; color: rgba(243,234,214,.9); }\n.gp-obj-mark { color: var(--gold); width: 13px; flex: none; }\n.gp-obj-text { flex: 1; }\n.gp-obj-text em { font-style: normal; font-size: 9px; color: rgba(240,231,212,.5); border: 1px solid rgba(240,231,212,.25); border-radius: 2px; padding: 0 3px; margin-left: 3px; }\n.gp-obj-count { font: 10px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace; color: rgba(240,231,212,.55); white-space: nowrap; }\n.gp-obj.is-done { color: rgba(243,234,214,.52); }\n.gp-obj.is-done .gp-obj-text { text-decoration: line-through; text-decoration-color: rgba(231,189,112,.35); }\n.gp-quest-item.is-completed { display: flex; align-items: center; gap: 7px; font-size: 12px; color: rgba(243,234,214,.62); }\n.gp-quest-item.is-completed .gp-quest-title { font-size: 14px; color: rgba(243,234,214,.72); }\n.gp-quest-check { color: #8fd0a2; }\n.gp-quest-done { margin-left: auto; font-size: 10px; color: #8fd0a2; }\n.gp-empty { color: rgba(243,234,214,.5); font-size: 12px; }\n.gp-stamps-fold { margin-top: 10px; padding-top: 8px; border-top: 1px solid rgba(238,222,190,.16); }\n.gp-stamps-summary { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; cursor: pointer; list-style: none; font-size: 10px; color: rgba(240,231,212,.62); letter-spacing: .05em; }\n.gp-stamps-summary::-webkit-details-marker { display: none; }\n.gp-stamps-summary::after { content: \"▾\"; color: var(--gold); font-size: 10px; }\n.gp-stamps-fold[open] .gp-stamps-summary::after { content: \"▴\"; }\n.gp-stamps-fold[open] .gp-stamp-row { max-height: 140px; overflow: auto; }\n#gp-stamp-count { color: var(--gold); font: 11px/1 var(--font-mono, ui-monospace, monospace); }\n.gp-stamps { margin-top: 11px; padding-top: 9px; border-top: 1px solid rgba(238,222,190,.16); }\n.gp-stamps-head { display: flex; justify-content: space-between; align-items: baseline; font-size: 10px; color: rgba(240,231,212,.6); letter-spacing: .05em; }\n#gp-stamp-count { color: var(--gold); font: 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace; }\n.gp-stamp-row { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; }\n.gp-stamp { border: 1px dashed rgba(238,222,190,.25); padding: 3px 7px; font-size: 10px; border-radius: 2px; color: rgba(243,234,214,.45); }\n.gp-stamp.is-collected { border: 1px solid #c99b52; background: rgba(231,189,112,.14); color: #ffe6ae; box-shadow: inset 0 0 0 1px rgba(231,189,112,.14); }\n.gp-bag { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; margin-top: 8px; font-size: 10px; color: rgba(240,231,212,.58); }\n.gp-bag-label { color: var(--faint); letter-spacing: .12em; }\n.gp-bag-item { border: 1px solid rgba(238,222,190,.16); padding: 1px 6px; border-radius: 2px; color: rgba(243,234,214,.8); }\n.gp-bag-item b { color: #f6e7c6; font-weight: 500; }\n.gp-quest-foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: 10px; padding-top: 8px; border-top: 1px solid rgba(238,222,190,.16); font-size: 10px; color: rgba(240,231,212,.5); }\n#gp-journal-btn { pointer-events: auto; cursor: pointer; border: 1px solid rgba(231,189,112,.35); background: rgba(8,16,22,.55); padding: 3px 10px; font-size: 10px; color: #f2e5ce; border-radius: 999px; letter-spacing: .04em; }\n#gp-journal-btn:hover { border-color: var(--gold); color: #fff1cf; }\n\n/* ---- interaction prompt (bottom centre, above the HUD bottom row) ---- */\n#gp-prompt { position: absolute; left: 50%; bottom: 146px; transform: translateX(-50%); display: flex; align-items: center; gap: 7px; padding: 8px 17px 8px 12px; background: rgba(9,17,23,.9); border: 1px solid rgba(231,189,112,.55); border-radius: 2px; box-shadow: 0 8px 30px rgba(0,0,0,.45); font-size: 14px; white-space: nowrap; pointer-events: auto; cursor: pointer; }\n#gp-prompt.is-hidden { display: none !important; }\n#gp-prompt:hover { border-color: #ffe6ae; background: rgba(20,31,38,.92); }\n#gp-prompt .gp-prompt-verb { color: var(--gold); }\n#gp-prompt .gp-prompt-dot { color: rgba(240,231,212,.4); }\n#gp-prompt b { font-weight: 600; letter-spacing: .03em; }\n#gp-prompt-hint { font-size: 11px; color: #e8b28b; margin-left: 4px; }\n#gp-prompt.is-blocked { border-style: dashed; border-color: rgba(232,178,139,.55); opacity: .82; }\n#gp-prompt.is-blocked .gp-prompt-verb { color: #e8b28b; }\n\n/* ---- dialogue bottom sheet ---- */\n#gp-dialogue { position: absolute; inset: 0; z-index: 15; display: flex; align-items: flex-end; justify-content: center; padding: 24px 24px 96px; background: linear-gradient(180deg, rgba(4,9,13,0) 32%, rgba(4,9,13,.72) 100%); pointer-events: auto; }\n#gp-dialogue.is-hidden { display: none !important; }\n.gp-dialogue-card { width: min(860px, 100%); max-height: 66vh; overflow: auto; background: rgba(10,18,24,.97); border: 1px solid rgba(231,189,112,.36); border-top: 2px solid var(--gold); padding: 18px 24px 15px; box-shadow: 0 26px 70px rgba(0,0,0,.62); }\n.gp-dialogue-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }\n#gp-dialogue-speaker { font: 600 20px/1.4 \"Noto Serif SC\", serif; color: #ffe6ae; letter-spacing: .08em; }\n.gp-dialogue-tag { font-size: 9px; letter-spacing: .16em; color: rgba(240,231,212,.4); }\n#gp-dialogue-text { font: 400 18px/1.85 \"Noto Serif SC\", \"Songti SC\", serif; margin: 8px 0 13px; color: #f6eedf; }\n#gp-dialogue-choices { display: grid; gap: 6px; }\n.gp-choice { display: flex; align-items: baseline; gap: 9px; width: 100%; text-align: left; cursor: pointer; border: 1px solid rgba(238,222,190,.2); background: rgba(255,255,255,.035); padding: 8px 12px; font-size: 14px; }\n.gp-choice:hover:not(:disabled) { border-color: var(--gold); background: rgba(231,189,112,.12); }\n.gp-choice-num { color: var(--gold); font: 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; min-width: 13px; }\n.gp-choice-text { flex: 1; }\n.gp-choice-hint { font-size: 11px; color: #e8b28b; }\n.gp-choice:disabled { opacity: .46; cursor: not-allowed; }\n.gp-dialogue-foot { display: flex; align-items: center; gap: 8px; margin-top: 12px; padding-top: 10px; border-top: 1px solid rgba(238,222,190,.16); font-size: 11px; color: rgba(240,231,212,.5); }\n#gp-dialogue-hint { flex: 1; }\n.gp-btn { border: 1px solid rgba(238,222,190,.3); background: rgba(8,16,22,.6); padding: 4px 11px; font-size: 11px; cursor: pointer; color: #f2e5ce; }\n.gp-btn:hover { border-color: var(--gold); color: #fff1cf; }\n.gp-btn.is-primary { background: linear-gradient(180deg, #f1d594, #d4ac61); color: #20180e; border-color: transparent; font-weight: 700; }\n.gp-btn kbd { font-size: 9px; }\n\n/* ---- journal overlay — W14 v2: 山行手记 / 通关文牒 / 图鉴 / 行囊 ---- */\n#gp-journal { position: absolute; inset: 0; z-index: 18; display: grid; place-items: center; padding: 26px; background: radial-gradient(circle at 50% 18%, rgba(12,26,34,.78), rgba(3,7,10,.92)); backdrop-filter: blur(8px); pointer-events: auto; }\n#gp-journal.is-hidden { display: none !important; }\n.gp-journal-card { width: min(1140px, 100%); max-height: 90vh; display: flex; flex-direction: column; background: linear-gradient(180deg, #0e1c25 0%, #0a161d 100%); border: 1px solid rgba(231,189,112,.28); border-top: 2px solid var(--gold); padding: 22px 30px 16px; box-shadow: 0 34px 100px rgba(0,0,0,.68); }\n.gp-journal-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; flex: none; }\n.gp-journal-head h2 { font: 500 28px/1.2 var(--font-serif, \"Noto Serif SC\", serif); margin: 5px 0 0; letter-spacing: .12em; color: #fbf3e1; }\n.gp-journal-sub { margin: 7px 0 0; font-size: 11px; color: var(--muted); letter-spacing: .08em; }\n.gp-journal-stats { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 24px; margin: 13px 0 14px; padding: 9px 0 10px; border-top: 1px solid rgba(238,222,190,.14); border-bottom: 1px solid rgba(238,222,190,.14); font-size: 11px; color: var(--muted); letter-spacing: .06em; flex: none; }\n.gp-journal-stats b { color: var(--gold-pale); font: 600 14px/1 var(--font-mono, ui-monospace, monospace); margin: 0 2px; }\n.gp-journal-stats em { font-style: normal; margin-left: auto; color: var(--gold); letter-spacing: .22em; font-size: 10px; }\n.gp-journal-grid { flex: 1 1 auto; min-height: 0; overflow: auto; padding-right: 8px; display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, .95fr); gap: 22px 32px; align-items: start; scrollbar-width: thin; scrollbar-color: rgba(231,189,112,.35) transparent; }\n.gp-journal-grid::-webkit-scrollbar { width: 6px; }\n.gp-journal-grid::-webkit-scrollbar-thumb { background: rgba(231,189,112,.3); border-radius: 3px; }\n.gp-journal-col { min-width: 0; }\n.gp-journal-h { display: flex; align-items: baseline; gap: 10px; font: 600 12px/1.5 var(--font-sans); letter-spacing: .18em; color: var(--gold); margin: 0 0 10px; padding-bottom: 7px; border-bottom: 1px solid rgba(238,222,190,.16); }\n.gp-journal-h span { font-size: 10px; color: var(--faint); letter-spacing: .1em; font-weight: 400; }\n.gp-journal-quests { display: grid; gap: 10px; }\n.gp-journal-quest { border: 1px solid rgba(238,222,190,.12); border-left: 2px solid rgba(231,189,112,.32); background: linear-gradient(180deg, rgba(255,255,255,.028), rgba(255,255,255,.012)); padding: 10px 12px 10px 13px; }\n.gp-journal-quest.is-active { border-color: rgba(231,189,112,.32); border-left-color: var(--gold); background: linear-gradient(180deg, rgba(231,189,112,.09), rgba(231,189,112,.025)); }\n.gp-journal-quest-head { display: flex; align-items: flex-start; gap: 10px; }\n.gp-journal-quest-idx { flex: none; width: 25px; height: 25px; display: grid; place-items: center; border: 1px solid rgba(231,189,112,.42); color: var(--gold); font-family: var(--font-serif, serif); font-size: 13px; margin-top: 1px; }\n.gp-journal-quest-idx.is-done { border-color: rgba(143,208,162,.5); color: #8fd0a2; }\n.gp-journal-quest-titlewrap { flex: 1 1 auto; min-width: 0; }\n.gp-journal-quest-title { font: 600 16px/1.4 var(--font-serif, \"Noto Serif SC\", serif); color: #fbf3e1; letter-spacing: .06em; }\n.gp-journal-quest-meta { font-size: 10.5px; color: rgba(240,231,212,.5); line-height: 1.65; margin-top: 2px; }\n.gp-journal-tag { flex: none; font-size: 10px; color: rgba(240,231,212,.5); border: 1px solid rgba(238,222,190,.2); padding: 1px 7px; border-radius: 999px; white-space: nowrap; line-height: 1.6; }\n.gp-journal-tag.is-active { color: var(--gold-pale); border-color: rgba(231,189,112,.55); background: rgba(231,189,112,.1); }\n.gp-journal-tag.is-got { color: #8fd0a2; border-color: rgba(143,208,162,.4); }\n.gp-journal-quest-desc { margin: 8px 0 0; font-size: 12px; line-height: 1.8; color: rgba(243,234,214,.76); }\n.gp-journal-more { margin-top: 8px; font-size: 11.5px; color: rgba(240,231,212,.6); }\n.gp-journal-more summary { cursor: pointer; color: var(--gold-deep); letter-spacing: .08em; }\n.gp-journal-more .gp-journal-quest-desc { margin-top: 6px; }\n.gp-journal-objs { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 4px; font-size: 12px; }\n.gp-journal-objs li { display: flex; align-items: baseline; gap: 7px; color: rgba(243,234,214,.86); }\n.gp-journal-objs li.is-done { color: rgba(243,234,214,.45); }\n.gp-journal-obj-mark { color: var(--gold); font-size: 10px; width: 11px; flex: none; }\n.gp-journal-obj-text { flex: 1; }\n.gp-journal-obj-count { color: var(--faint); font: 10px/1.4 var(--font-mono, ui-monospace, monospace); }\n.gp-journal-objs em { font-style: normal; font-size: 9px; color: rgba(240,231,212,.45); border: 1px solid rgba(240,231,212,.22); padding: 0 3px; border-radius: 2px; }\n.gp-journal-fold { margin-bottom: 12px; border: 1px solid rgba(238,222,190,.1); padding: 9px 10px; background: rgba(255,255,255,.014); }\n.gp-journal-fold > summary { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 10px; }\n.gp-journal-fold > summary::-webkit-details-marker { display: none; }\n.gp-journal-sum { font-size: 12px; letter-spacing: .08em; color: var(--gold); }\n.gp-journal-sum::before { content: '▸'; color: var(--gold-deep); font-size: 10px; }\n.gp-journal-fold[open] > .gp-journal-sum::before { content: '▾'; }\n.gp-journal-bar { flex: 1; height: 2px; background: rgba(255,255,255,.1); min-width: 30px; }\n.gp-journal-bar b { display: block; height: 100%; background: linear-gradient(90deg, #a77a37, #f3d694); }\n.gp-journal-list { list-style: none; margin: 9px 0 0; padding: 0; display: grid; gap: 5px; font-size: 12px; }\n.gp-journal-list .is-done { color: rgba(243,234,214,.48); }\n.gp-journal-stamps { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px 8px; }\n.gp-journal-stamps > li { display: flex; align-items: center; gap: 4px; padding: 3px 5px; border: 1px solid rgba(238,222,190,.1); font-size: 10.5px; color: rgba(243,234,214,.82); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }\n.gp-journal-stamps > li.is-collected { border-color: rgba(201,155,82,.55); background: rgba(231,189,112,.08); color: #ffe6ae; }\n.gp-journal-stamps .gp-journal-tag { flex: none; font-size: 9px; padding: 0 4px; margin: 0; }\n.gp-journal-codex { gap: 8px; }\n.gp-journal-codex > li { padding-left: 8px; border-left: 1px solid rgba(238,222,190,.14); line-height: 1.65; }\n.gp-journal-codex .gp-journal-tag { margin: 0 4px 0 0; padding: 0 4px; font-size: 9px; }\n.gp-journal-codex-name { color: rgba(243,234,214,.86); font-weight: 600; }\n.gp-journal-codex-desc { font-size: 10.5px; line-height: 1.7; color: rgba(240,231,212,.5); margin-top: 1px; }\n.gp-journal-bag { display: flex; flex-wrap: wrap; gap: 5px; }\n.gp-journal-bag li { border: 1px solid rgba(238,222,190,.16); padding: 2px 7px; font-size: 11px; }\n.gp-journal-bag b { color: var(--gold-pale); font-weight: 600; }\n.gp-journal-note { margin: 12px 0 0; padding-top: 8px; border-top: 1px dashed rgba(238,222,190,.18); font-size: 10px; color: rgba(240,231,212,.45); flex: none; }\n\n@media (max-width: 720px) {\n  #gp-quest { left: 12px; top: 68px; width: 258px; max-height: calc(100vh - 300px); }\n  #gp-prompt { bottom: 150px; font-size: 13px; }\n  #gp-dialogue { padding: 12px 12px 150px; }\n  .gp-journal-grid { grid-template-columns: 1fr; }\n  .gp-journal-card { padding: 16px 16px 12px; }\n  .gp-journal-stamps { grid-template-columns: repeat(2, minmax(0, 1fr)); }\n  .gp-journal-stats em { display: none; }\n}\n"

export const GAMEPLAY_EXTEND_CSS = "/* ---- C extend (task-65): time / weather / wallet HUD strip (top centre, below compass) ---- */\n#gp-twhud { position: absolute; top: 60px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 8px; font-size: 12px; line-height: 1.4; pointer-events: none; z-index: 7; white-space: nowrap; }\n#gp-twhud.is-hidden { display: none !important; }\n.gp-tw { display: inline-flex; align-items: center; gap: 7px; padding: 5px 12px; background: linear-gradient(180deg, rgba(11,20,27,.82), rgba(11,20,27,.66)); border: 1px solid var(--line); border-radius: 999px; text-shadow: 0 1px 6px rgba(0,0,0,.6); }\n.gp-tw-sep { color: rgba(240,231,212,.35); }\n#gp-tw-clock { font: 600 13px/1 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--gold); letter-spacing: .04em; }\n.gp-tw-weather { color: #ffe6ae; font-weight: 600; }\n.gp-tw-forced { font-size: 9px; color: #e8b28b; border: 1px solid rgba(232,178,139,.5); padding: 0 4px; border-radius: 2px; }\n.gp-tw-forced.is-hidden { display: none !important; }\n#gp-tw-temp { color: rgba(240,231,212,.75); font: 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace; }\n#gp-wallet { display: inline-flex; align-items: center; gap: 9px; padding: 5px 12px; background: linear-gradient(180deg, rgba(11,20,27,.82), rgba(11,20,27,.66)); border: 1px solid var(--line); border-radius: 999px; font-size: 11px; color: rgba(240,231,212,.72); text-shadow: 0 1px 6px rgba(0,0,0,.6); }\n#gp-wallet.is-hidden { display: none !important; }\n.gp-wallet-item b { color: #ffe6ae; font-weight: 600; }\n.gp-wallet-item + .gp-wallet-item::before { content: '·'; margin-right: 7px; color: rgba(240,231,212,.3); }\n\n/* ---- C extend: shop overlay ---- */\n#gp-shop { position: absolute; inset: 0; z-index: 19; display: grid; place-items: center; padding: 26px; background: rgba(4,9,13,.74); backdrop-filter: blur(5px); pointer-events: auto; }\n#gp-shop.is-hidden { display: none !important; }\n.gp-shop-card { width: min(820px, 100%); max-height: 86vh; overflow: auto; background: #0d1a22; border: 1px solid rgba(231,189,112,.45); border-top: 2px solid var(--gold); padding: 20px 26px 16px; box-shadow: 0 30px 90px rgba(0,0,0,.6); }\n.gp-shop-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }\n.gp-shop-head h2 { font: 500 24px/1.3 \"Noto Serif SC\", serif; margin: 3px 0 0; letter-spacing: .08em; }\n#gp-shop-desc { margin: 4px 0 0; font-size: 12px; color: rgba(240,231,212,.6); }\n.gp-shop-headside { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; flex: none; }\n.gp-shop-wallet { display: flex; gap: 10px; font-size: 11px; color: rgba(240,231,212,.78); white-space: nowrap; }\n.gp-shop-wallet .gp-wallet-item b { color: #ffe6ae; }\n.gp-shop-card .gp-btn { pointer-events: auto; cursor: pointer; border: 1px solid var(--line); background: rgba(8,16,22,.55); padding: 5px 10px; font-size: 11px; color: #f2e5ce; }\n.gp-shop-card .gp-btn:hover:not(:disabled) { border-color: var(--gold); color: #fff1cf; }\n.gp-shop-card .gp-btn:disabled { opacity: .35; cursor: not-allowed; }\n.gp-shop-card .gp-btn kbd { font-size: 9px; opacity: .6; border: 0; padding: 0; }\n.gp-shop-locked { margin: 12px 0 0; padding: 9px 12px; border: 1px dashed rgba(232,178,139,.55); background: rgba(232,178,139,.08); color: #e8b28b; font-size: 12px; }\n.gp-shop-locked.is-hidden { display: none !important; }\n#gp-shop-offers { display: grid; gap: 8px; margin-top: 12px; }\n.gp-offer { display: flex; align-items: center; justify-content: space-between; gap: 14px; border: 1px solid rgba(238,222,190,.16); border-left: 2px solid rgba(231,189,112,.35); padding: 9px 12px; background: rgba(11,22,29,.6); }\n.gp-offer.is-locked { border-left-color: rgba(232,178,139,.4); }\n.gp-offer-main { min-width: 0; }\n.gp-offer-name { font: 600 15px/1.4 \"Noto Serif SC\", serif; color: #ffe6ae; }\n.gp-offer-owned { font: 400 10px/1 ui-sans-serif, sans-serif; color: rgba(240,231,212,.5); margin-left: 6px; }\n.gp-offer-desc { font-size: 11px; color: rgba(240,231,212,.55); }\n.gp-offer-meta { font-size: 11px; color: rgba(240,231,212,.72); margin-top: 2px; }\n.gp-offer-hint { font-size: 11px; color: #e8b28b; margin-top: 2px; }\n.gp-offer-actions { display: flex; gap: 6px; flex: none; }\n.gp-offer-actions .gp-btn { white-space: nowrap; }\n.gp-offer-actions .gp-price { color: var(--gold); font-size: 10px; margin-left: 3px; }\n\n@media (max-width: 720px) {\n  #gp-twhud { top: 56px; font-size: 11px; }\n  .gp-shop-head { flex-direction: column; }\n  .gp-shop-headside { flex-direction: row; align-items: center; }\n  .gp-offer { flex-direction: column; align-items: stretch; }\n}\n"

export const GAMEPLAY_NPC_CSS = "/* ---- C NPC schedule (task-70): HUD activity chip ---- */\n#gp-npc-activity { display: inline-flex; align-items: center; gap: 5px; padding: 5px 12px; background: linear-gradient(180deg, rgba(11,20,27,.82), rgba(11,20,27,.66)); border: 1px solid var(--line); border-radius: 999px; font-size: 11px; color: rgba(240,231,212,.72); text-shadow: 0 1px 6px rgba(0,0,0,.6); }\n#gp-npc-activity.is-hidden { display: none !important; }\n.gp-npc-name { color: rgba(240,231,212,.72); }\n.gp-npc-sep { color: rgba(240,231,212,.35); }\n#gp-npc-activity b { color: #ffe6ae; font-weight: 600; }\n#gp-npc-activity[data-activity=\"stall\"] b { color: #ffd28a; }\n#gp-npc-activity[data-activity=\"mountain\"] b { color: #b7e6a8; }\n#gp-npc-activity[data-activity=\"meal\"] b { color: #ffe9a8; }\n#gp-npc-activity[data-activity=\"closeStall\"] b { color: #d9c2ff; }\n#gp-npc-activity[data-activity=\"rest\"] b { color: #b9d1f2; }\n"

