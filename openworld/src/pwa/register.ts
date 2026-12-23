/**
 * F PWA page controller (task-85).
 *
 * Enabled only for real production builds: dev and vite --mode e2e builds return
 * immediately so the existing smoke / e2e matrix is byte-for-byte unaffected.
 *
 * Responsibilities:
 *   - register public/sw.js (scope ./, updateViaCache: none)
 *   - offline banner driven by navigator.onLine + current chapter cache status
 *   - update notification: a waiting SW never auto-skips; 立即更新 → SKIP_WAITING → reload
 *   - 可离线章节: per-chapter download progress over SW messages, delete, storage estimate
 *   - install prompt (beforeinstallprompt) when the browser offers it
 */
import './pwa.css'
import {
  PWA_CATALOG_URL,
  PWA_MESSAGE,
  chapterCacheName,
  chapterForZone,
  chapterProgressPercent,
  chapterStatusLabel,
  classifyZone,
  downloadSummary,
  formatBytes,
  offlineBannerText,
  shouldEnablePwaUi,
  validateChapterCatalog,
  type ChapterDownloadState,
  type PwaChapter,
  type PwaChapterCatalog,
  type SwChapterDoneMessage,
  type SwResponseMessage,
  type SwVersionMessage,
} from './pwaCore'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

interface ChapterRow {
  chapter: PwaChapter
  li: HTMLLIElement
  statusEl: HTMLSpanElement
  downloadBtn: HTMLButtonElement
  deleteBtn: HTMLButtonElement
  state: ChapterDownloadState
  done: number
  cachedCount: number
  error: string
}

const PWA_TEMPLATE = [
  '<div id="pwa-panel-layer" class="pwa-layer is-hidden">',
  '  <section id="pwa-panel" class="pwa-panel" role="dialog" aria-modal="true" aria-labelledby="pwa-panel-title" tabindex="-1">',
  '    <header class="pwa-panel-head">',
  '      <div>',
  '        <div class="pwa-eyebrow">SHUYOU TAISHAN · OFFLINE</div>',
  '        <h2 id="pwa-panel-title">离线章节</h2>',
  '      </div>',
  '      <button id="pwa-panel-close" type="button" class="pwa-btn pwa-btn-ghost" aria-label="关闭离线章节面板">关闭 Esc</button>',
  '    </header>',
  '    <p id="pwa-panel-meta" class="pwa-meta">正在检测离线能力…</p>',
  '    <div class="pwa-section-head">',
  '      <h3>可离线章节</h3>',
  '      <span id="pwa-chapters-summary" class="pwa-badge">—</span>',
  '    </div>',
  '    <p class="pwa-note">下载后断网也能从该章起点进入。只缓存本章所需数据；下载完成后，断网重载本页即可离线游玩。</p>',
  '    <ul id="pwa-chapters" class="pwa-chapters" aria-live="polite"></ul>',
  '    <p id="pwa-storage" class="pwa-meta"></p>',
  '    <div class="pwa-panel-foot">',
  '      <button id="pwa-install" type="button" class="pwa-btn is-hidden">安装到桌面</button>',
  '      <button id="pwa-clear" type="button" class="pwa-btn pwa-btn-ghost">清空离线章节</button>',
  '      <span class="pwa-note">缓存版本随构建更新；数据版本变化后旧章节缓存会自动清理。</span>',
  '    </div>',
  '  </section>',
  '</div>',
  '<div id="pwa-offline-banner" class="pwa-offline-banner is-hidden" role="status" aria-live="polite">',
  '  <span class="pwa-banner-dot" aria-hidden="true"></span><span id="pwa-offline-text"></span>',
  '</div>',
  '<div id="pwa-update-toast" class="pwa-update-toast is-hidden" role="alert">',
  '  <span class="pwa-update-text">发现新版本 · 当前页面仍使用旧缓存</span>',
  '  <button id="pwa-update-apply" type="button" class="pwa-btn pwa-btn-primary">立即更新</button>',
  '  <button id="pwa-update-dismiss" type="button" class="pwa-btn pwa-btn-ghost">稍后</button>',
  '</div>',
].join('\n')

let initialized = false

/**
 * Entry point called once from main.ts after the app markup exists.
 * Returns immediately in dev / e2e builds (the existing test matrix is untouched).
 */
export async function initPwa(options: { prod?: boolean; e2e?: boolean } = {}): Promise<void> {
  if (initialized) return
  if (document.getElementById('pwa-root')) return
  const prod = options.prod ?? Boolean(import.meta.env.PROD)
  const e2e = options.e2e ?? import.meta.env.VITE_E2E === '1'
  if (!shouldEnablePwaUi({ prod, e2e })) return
  initialized = true
  await new PwaController().start()
}

class PwaController {
  private catalog: PwaChapterCatalog | null = null
  private catalogError = ''
  private rows: ChapterRow[] = []
  private byChapter = new Map<string, ChapterRow>()
  private online = navigator.onLine
  private swAvailable = false
  private swReady = false
  private swError = ''
  private registration: ServiceWorkerRegistration | null = null
  private swInfo: SwVersionMessage | null = null
  private pendingVersion: { requestId: string; resolve: (msg: SwVersionMessage | null) => void } | null = null
  private downloadWaiters = new Map<string, (msg: SwChapterDoneMessage) => void>()
  private installPrompt: BeforeInstallPromptEvent | null = null
  private updateWorker: ServiceWorker | null = null
  private acceptedUpdate = false
  private updateReloadTimer: number | null = null
  private lastUpdateCheck = 0
  private versionSeq = 0

  async start(): Promise<void> {
    this.injectUi()
    this.injectPauseEntry()
    this.bindNetwork()
    this.bindPanel()
    this.bindInstallPrompt()
    this.refreshNetworkState()
    await this.loadCatalog()
    this.swAvailable = 'serviceWorker' in navigator && window.isSecureContext === true
    if (this.swAvailable) void this.setupServiceWorker()
    this.renderAll()
    void this.refreshStorage()
    this.watchForUpdates()
  }

  /* --------------------------------------------------------------------- DOM */

  private el<T extends HTMLElement = HTMLElement>(id: string): T {
    const node = document.getElementById(id)
    if (!node) throw new Error('PWA UI element missing: #' + id)
    return node as T
  }

  private injectUi(): void {
    if (document.getElementById('pwa-root')) return
    const root = document.createElement('div')
    root.id = 'pwa-root'
    root.innerHTML = PWA_TEMPLATE
    document.body.appendChild(root)

    const startBtn = document.createElement('button')
    startBtn.id = 'pwa-start-btn'
    startBtn.type = 'button'
    startBtn.className = 'quiet-link pwa-start-btn'
    startBtn.textContent = '离线章节 · 下载'
    startBtn.addEventListener('click', () => this.openPanel())
    const qualitySwitch = document.getElementById('quality-switch')
    if (qualitySwitch && qualitySwitch.parentElement) qualitySwitch.insertAdjacentElement('afterend', startBtn)
    else document.querySelector('.start-card')?.appendChild(startBtn)

    const hudBtn = document.createElement('button')
    hudBtn.id = 'pwa-open-btn'
    hudBtn.type = 'button'
    hudBtn.className = 'hud-btn pwa-hud-btn'
    hudBtn.textContent = '离线章节'
    hudBtn.dataset.cached = 'false'
    hudBtn.setAttribute('aria-label', '打开离线章节面板')
    hudBtn.addEventListener('click', () => this.openPanel())
    const actions = document.querySelector('.top-actions')
    if (actions) actions.appendChild(hudBtn)
  }

  /**
   * Pause menu is mounted by settingsPanel during app.init; add a 离线章节 button there
   * so the panel stays reachable after Esc (when #hud-root is hidden by body.is-paused).
   */
  private injectPauseEntry(): void {
    const inject = (): boolean => {
      if (document.getElementById('pwa-pause-btn')) return true
      const actions = document.querySelector('#pause-layer .ps-actions')
      if (!actions) return false
      const btn = document.createElement('button')
      btn.id = 'pwa-pause-btn'
      btn.type = 'button'
      btn.className = 'ps-btn'
      btn.textContent = '离线章节'
      btn.addEventListener('click', () => this.openPanel())
      actions.appendChild(btn)
      return true
    }
    if (inject()) return
    const observer = new MutationObserver(() => { if (inject()) observer.disconnect() })
    observer.observe(document.body, { childList: true, subtree: true })
  }

  private bindNetwork(): void {
    window.addEventListener('online', () => {
      this.online = true
      this.refreshNetworkState()
      void this.checkForUpdate(true)
    })
    window.addEventListener('offline', () => {
      this.online = false
      this.refreshNetworkState()
    })
  }

  private bindPanel(): void {
    this.el('pwa-panel-close').addEventListener('click', () => this.closePanel())
    this.el('pwa-panel-layer').addEventListener('click', (event) => {
      if (event.target === this.el('pwa-panel-layer')) this.closePanel()
    })
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !this.el('pwa-panel-layer').classList.contains('is-hidden')) {
        event.preventDefault()
        event.stopPropagation()
        this.closePanel()
      }
    }, true)
    this.el('pwa-update-apply').addEventListener('click', () => this.applyUpdate())
    this.el('pwa-update-dismiss').addEventListener('click', () => this.dismissUpdate())
    this.el('pwa-clear').addEventListener('click', () => void this.clearChapters())
  }

  private bindInstallPrompt(): void {
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault()
      this.installPrompt = event as BeforeInstallPromptEvent
      this.el('pwa-install').classList.remove('is-hidden')
    })
    window.addEventListener('appinstalled', () => {
      this.installPrompt = null
      this.el('pwa-install').classList.add('is-hidden')
    })
    this.el('pwa-install').addEventListener('click', () => void this.promptInstall())
  }

  private openPanel(): void {
    this.el('pwa-panel-layer').classList.remove('is-hidden')
    this.el('pwa-panel').focus({ preventScroll: true })
    this.refreshNetworkState()
    void this.refreshCacheStatus()
    void this.refreshStorage()
  }

  private closePanel(): void {
    this.el('pwa-panel-layer').classList.add('is-hidden')
  }

  /* ----------------------------------------------------------------- catalog */

  private async loadCatalog(): Promise<void> {
    try {
      const res = await fetch(PWA_CATALOG_URL, { cache: 'no-store' })
      if (!res.ok) throw new Error('HTTP ' + res.status)
      this.catalog = validateChapterCatalog(await res.json())
    } catch (error) {
      this.catalogError = error instanceof Error ? error.message : String(error)
      this.catalog = null
    }
    this.buildRows()
  }

  private currentChapter(): PwaChapter | undefined {
    return chapterForZone(this.catalog, classifyZone(location.search))
  }

  private buildRows(): void {
    const list = this.el('pwa-chapters')
    list.textContent = ''
    this.rows = []
    this.byChapter.clear()
    if (!this.catalog) {
      const li = document.createElement('li')
      li.className = 'pwa-note'
      li.textContent = this.catalogError ? '离线章节目录载入失败：' + this.catalogError : '正在载入离线章节目录…'
      list.appendChild(li)
      return
    }
    for (const chapter of this.catalog.chapters) {
      const li = document.createElement('li')
      li.className = 'pwa-chapter'
      li.dataset.pwaChapter = chapter.id
      li.dataset.pwaState = 'idle'

      const info = document.createElement('div')
      info.className = 'pwa-chapter-info'
      const title = document.createElement('strong')
      title.className = 'pwa-chapter-title'
      title.textContent = chapter.title
      const sub = document.createElement('span')
      sub.className = 'pwa-chapter-sub'
      sub.textContent = chapter.subtitle + ' · ' + chapter.cells + ' 段 · ' + formatBytes(chapter.bytes)
      info.append(title, sub)

      const side = document.createElement('div')
      side.className = 'pwa-chapter-side'
      const status = document.createElement('span')
      status.className = 'pwa-chapter-status'
      const downloadBtn = document.createElement('button')
      downloadBtn.type = 'button'
      downloadBtn.className = 'pwa-btn pwa-btn-primary'
      downloadBtn.dataset.pwaAction = 'download'
      downloadBtn.setAttribute('aria-label', '下载 ' + chapter.title + ' 离线章节')
      const deleteBtn = document.createElement('button')
      deleteBtn.type = 'button'
      deleteBtn.className = 'pwa-btn pwa-btn-ghost'
      deleteBtn.dataset.pwaAction = 'delete'
      deleteBtn.textContent = '删除'
      deleteBtn.setAttribute('aria-label', '删除 ' + chapter.title + ' 离线缓存')
      side.append(status, downloadBtn, deleteBtn)
      li.append(info, side)
      list.appendChild(li)

      const row: ChapterRow = {
        chapter, li, statusEl: status, downloadBtn, deleteBtn,
        state: 'idle', done: 0, cachedCount: 0, error: '',
      }
      this.rows.push(row)
      this.byChapter.set(chapter.id, row)
      li.addEventListener('click', (event) => {
        const target = event.target as HTMLElement | null
        const action = target?.closest<HTMLElement>('[data-pwa-action]')?.dataset.pwaAction
        if (action === 'download') void this.downloadChapter(row)
        else if (action === 'delete') void this.deleteChapter(row)
      })
    }
  }

  /* ----------------------------------------------------------------- service worker */

  private async setupServiceWorker(): Promise<void> {
    try {
      navigator.serviceWorker.addEventListener('message', (event) => this.onSwMessage(event))
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (this.acceptedUpdate) {
          if (this.updateReloadTimer !== null) window.clearTimeout(this.updateReloadTimer)
          this.updateReloadTimer = null
          location.reload()
        }
      })
      const swUrl = new URL('sw.js', document.baseURI).href
      const scope = new URL('./', document.baseURI).href
      const reg = await navigator.serviceWorker.register(swUrl, { scope, updateViaCache: 'none' })
      this.registration = reg
      this.bindRegistration(reg)
      await navigator.serviceWorker.ready
      this.swReady = true
      this.renderMeta()
      const worker = navigator.serviceWorker.controller ?? reg.active
      if (worker) this.swInfo = await this.requestVersion(worker)
      if (reg.waiting) this.showUpdate(reg.waiting)
      this.renderMeta()
      await this.refreshCacheStatus()
      void this.refreshStorage()
    } catch (error) {
      this.swError = error instanceof Error ? error.message : String(error)
      this.renderMeta()
    }
  }

  private bindRegistration(reg: ServiceWorkerRegistration): void {
    reg.addEventListener('updatefound', () => {
      const installing = reg.installing
      if (!installing) return
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) this.showUpdate(installing)
      })
      if (installing.state === 'installed' && navigator.serviceWorker.controller) this.showUpdate(installing)
    })
  }

  private watchForUpdates(): void {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void this.checkForUpdate(false)
    })
    window.setInterval(() => void this.checkForUpdate(false), 15 * 60 * 1000)
  }

  private async checkForUpdate(force: boolean): Promise<void> {
    const reg = this.registration
    if (!reg || !navigator.onLine) return
    const now = Date.now()
    if (!force && now - this.lastUpdateCheck < 60_000) return
    this.lastUpdateCheck = now
    try { await reg.update() } catch { /* offline / transient — the next check retries */ }
  }

  private showUpdate(worker: ServiceWorker): void {
    if (this.acceptedUpdate) return
    this.updateWorker = worker
    this.el('pwa-update-toast').classList.remove('is-hidden')
  }

  private dismissUpdate(): void {
    this.updateWorker = null
    this.el('pwa-update-toast').classList.add('is-hidden')
  }

  private applyUpdate(): void {
    const worker = this.updateWorker
    if (!worker) return
    this.acceptedUpdate = true
    this.updateWorker = null
    this.el('pwa-update-toast').classList.add('is-hidden')
    try { worker.postMessage({ type: PWA_MESSAGE.SKIP_WAITING }) } catch { /* fall through to reload timer */ }
    // controllerchange normally reloads immediately; timer is a safety net.
    this.updateReloadTimer = window.setTimeout(() => location.reload(), 4000)
  }

  private async requestVersion(worker: ServiceWorker): Promise<SwVersionMessage | null> {
    const requestId = 'ver-' + ++this.versionSeq
    return await new Promise<SwVersionMessage | null>((resolve) => {
      const timer = window.setTimeout(() => {
        if (this.pendingVersion?.requestId === requestId) {
          this.pendingVersion = null
          resolve(null)
        }
      }, 3000)
      this.pendingVersion = {
        requestId,
        resolve: (msg) => { window.clearTimeout(timer); resolve(msg) },
      }
      worker.postMessage({ type: PWA_MESSAGE.GET_VERSION, requestId })
    })
  }

  private onSwMessage(event: MessageEvent): void {
    const data = event.data as SwResponseMessage | null
    if (!data || typeof data !== 'object') return
    if (data.type === PWA_MESSAGE.VERSION) {
      if (this.pendingVersion && data.requestId === this.pendingVersion.requestId) {
        this.swInfo = data
        const pending = this.pendingVersion
        this.pendingVersion = null
        pending.resolve(data)
        this.renderMeta()
      }
      return
    }
    if (data.type === PWA_MESSAGE.CHAPTER_PROGRESS) {
      const row = this.byChapter.get(data.chapterId)
      if (row && row.state === 'downloading') {
        row.done = data.done
        this.renderRow(row)
      }
      return
    }
    if (data.type === PWA_MESSAGE.CHAPTER_DONE) {
      const waiter = this.downloadWaiters.get(data.requestId)
      if (waiter) {
        this.downloadWaiters.delete(data.requestId)
        waiter(data)
        return
      }
      // Late completion after a UI timeout: still reflect a finished pack.
      const row = this.byChapter.get(data.chapterId)
      if (row && data.ok && row.state !== 'cached') {
        row.state = 'cached'
        row.done = row.chapter.files
        row.cachedCount = data.cached
        row.error = ''
        this.renderRow(row)
        this.renderSummary()
        void this.refreshStorage()
      }
    }
  }

  /* ----------------------------------------------------------------- chapter actions */

  private async refreshCacheStatus(): Promise<void> {
    if (!this.catalog || !('caches' in window)) return
    let keys: string[] = []
    try { keys = await caches.keys() } catch { return }
    let changed = false
    for (const row of this.rows) {
      if (row.state === 'downloading') continue
      const name = chapterCacheName(this.catalog.worldContentHash, row.chapter.id)
      if (!keys.includes(name)) {
        if (row.state !== 'idle') { row.state = 'idle'; row.done = 0; row.cachedCount = 0; changed = true }
        this.renderRow(row)
        continue
      }
      try {
        const cache = await caches.open(name)
        const entries = await cache.keys()
        if (entries.length >= row.chapter.files) {
          row.state = 'cached'
          row.cachedCount = entries.length
          row.done = row.chapter.files
          row.error = ''
        } else {
          // A partial pack can never be served offline — drop it and offer a retry.
          await caches.delete(name)
          row.state = 'idle'
          row.done = 0
          row.cachedCount = 0
          changed = true
        }
      } catch {
        row.state = 'idle'
      }
      this.renderRow(row)
    }
    this.renderSummary()
    this.refreshNetworkState()
    if (changed) void this.refreshStorage()
  }

  private async downloadChapter(row: ChapterRow): Promise<void> {
    if (row.state === 'downloading') return
    if (!this.swAvailable || !this.swReady) {
      row.state = 'error'
      row.error = '离线缓存尚未就绪'
      this.renderRow(row)
      return
    }
    if (!navigator.onLine) {
      row.state = 'error'
      row.error = '当前离线，请联网后下载'
      this.renderRow(row)
      return
    }
    const worker = navigator.serviceWorker.controller ?? this.registration?.active ?? null
    if (!worker) {
      row.state = 'error'
      row.error = 'Service Worker 尚未就绪'
      this.renderRow(row)
      return
    }
    row.state = 'downloading'
    row.done = 0
    row.error = ''
    this.renderRow(row)
    const requestId = 'dl-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)
    const outcome = await new Promise<SwChapterDoneMessage>((resolve) => {
      const timer = window.setTimeout(() => {
        this.downloadWaiters.delete(requestId)
        resolve({
          type: PWA_MESSAGE.CHAPTER_DONE, requestId, chapterId: row.chapter.id, ok: false,
          cached: 0, total: row.chapter.files, bytes: 0, failed: [],
          error: '下载超时，请检查网络后重试',
        })
      }, 5 * 60 * 1000)
      this.downloadWaiters.set(requestId, (msg) => { window.clearTimeout(timer); resolve(msg) })
      worker.postMessage({
        type: PWA_MESSAGE.CACHE_CHAPTER,
        requestId,
        chapterId: row.chapter.id,
        urls: row.chapter.urls,
      })
    })
    if (outcome.ok && outcome.cached >= row.chapter.files) {
      row.state = 'cached'
      row.done = row.chapter.files
      row.cachedCount = outcome.cached
      row.error = ''
    } else if (row.state === 'downloading') {
      row.state = 'error'
      row.done = 0
      row.error = outcome.error || outcome.failed?.[0]?.error || '下载失败'
    }
    this.renderRow(row)
    this.renderSummary()
    this.refreshNetworkState()
    void this.refreshStorage()
  }

  private async deleteChapter(row: ChapterRow): Promise<void> {
    if (row.state === 'downloading' || !this.catalog) return
    const name = chapterCacheName(this.catalog.worldContentHash, row.chapter.id)
    try { await caches.delete(name) } catch { /* opening the panel will resync */ }
    row.state = 'idle'
    row.done = 0
    row.cachedCount = 0
    row.error = ''
    this.renderRow(row)
    this.renderSummary()
    this.refreshNetworkState()
    void this.refreshStorage()
  }

  private async clearChapters(): Promise<void> {
    for (const row of this.rows) {
      if (row.state === 'downloading') continue
      if (this.catalog) {
        try { await caches.delete(chapterCacheName(this.catalog.worldContentHash, row.chapter.id)) } catch { /* ignore */ }
      }
      row.state = 'idle'
      row.done = 0
      row.cachedCount = 0
      row.error = ''
      this.renderRow(row)
    }
    try {
      for (const key of await caches.keys()) if (key.startsWith('shuyou-taishan:chapter:')) await caches.delete(key)
    } catch { /* ignore */ }
    this.renderSummary()
    this.refreshNetworkState()
    void this.refreshStorage()
  }

  private async refreshStorage(): Promise<void> {
    let usage: number | null = null
    let quota: number | null = null
    try {
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate()
        usage = typeof est.usage === 'number' ? est.usage : null
        quota = typeof est.quota === 'number' ? est.quota : null
      }
    } catch { /* estimate is optional */ }
    const cachedBytes = this.rows.filter((r) => r.state === 'cached').reduce((sum, r) => sum + r.chapter.bytes, 0)
    const el = this.el('pwa-storage')
    let text = '离线章节占用约 ' + formatBytes(cachedBytes)
    if (usage !== null) text += ' · 浏览器已用存储 ' + formatBytes(usage) + (quota !== null ? ' / 配额 ' + formatBytes(quota) : '')
    el.textContent = text
    el.dataset.cachedBytes = String(cachedBytes)
  }

  /* ----------------------------------------------------------------- rendering */

  private renderRow(row: ChapterRow): void {
    row.li.dataset.pwaState = row.state
    row.statusEl.dataset.state = row.state
    row.statusEl.textContent = chapterStatusLabel(row.state, row.done, row.chapter.files)
    row.statusEl.title = row.error
    if (row.state === 'downloading') {
      row.downloadBtn.disabled = true
      row.downloadBtn.textContent = '下载中 ' + chapterProgressPercent(row.done, row.chapter.files) + '%'
      row.deleteBtn.hidden = true
    } else {
      row.downloadBtn.disabled = !this.online || !this.swAvailable || !this.swReady
      row.downloadBtn.textContent = row.state === 'cached' ? '重新下载' : row.state === 'error' ? '重试' : '下载离线章节'
      row.deleteBtn.hidden = row.state !== 'cached'
      row.downloadBtn.title = !this.online ? '当前离线，联网后可下载' : ''
    }
  }

  private renderSummary(): void {
    const summary = this.el('pwa-chapters-summary')
    if (!this.catalog) { summary.textContent = '—'; return }
    const cachedIds = this.rows.filter((r) => r.state === 'cached').map((r) => r.chapter.id)
    summary.textContent = downloadSummary(this.catalog, cachedIds)
    const start = document.getElementById('pwa-start-btn')
    if (start) {
      start.textContent = cachedIds.length
        ? '离线章节 · 已缓存 ' + cachedIds.length + '/' + this.catalog.chapters.length
        : '离线章节 · 下载'
      start.dataset.cached = String(cachedIds.length > 0)
    }
    const hud = document.getElementById('pwa-open-btn')
    if (hud) {
      hud.textContent = cachedIds.length ? '离线 ' + cachedIds.length + '/' + this.catalog.chapters.length : '离线章节'
      hud.dataset.cached = String(cachedIds.length > 0)
    }
  }

  private renderMeta(): void {
    const bits: string[] = []
    bits.push(this.online ? '网络：在线' : '网络：离线')
    if (this.swInfo) bits.push('缓存版本 ' + this.swInfo.buildId)
    if (this.catalog) bits.push('数据版本 ' + this.catalog.worldContentHash)
    if (!this.swAvailable) bits.push('此环境不支持 Service Worker，离线章节不可用')
    else if (this.swError) bits.push('离线缓存不可用：' + this.swError)
    else if (this.swReady) bits.push('离线缓存已就绪')
    else bits.push('离线缓存初始化中…')
    if (this.swInfo && this.catalog && this.swInfo.worldHash !== this.catalog.worldContentHash) {
      bits.push('⚠ 数据版本不一致，请刷新页面')
    }
    this.el('pwa-panel-meta').textContent = bits.join(' · ')
  }

  private refreshNetworkState(): void {
    this.online = navigator.onLine
    const chapter = this.currentChapter()
    const row = chapter ? this.byChapter.get(chapter.id) : undefined
    const cached = row?.state === 'cached'
    const banner = this.el('pwa-offline-banner')
    banner.classList.toggle('is-hidden', this.online)
    banner.dataset.cached = String(cached)
    this.el('pwa-offline-text').textContent = offlineBannerText({ online: this.online, cached, chapterTitle: chapter?.title })
    for (const r of this.rows) this.renderRow(r)
    this.renderMeta()
  }

  private renderAll(): void {
    for (const row of this.rows) this.renderRow(row)
    this.renderSummary()
    this.refreshNetworkState()
  }

  private async promptInstall(): Promise<void> {
    const prompt = this.installPrompt
    if (!prompt) return
    this.installPrompt = null
    try {
      await prompt.prompt()
      const choice = await prompt.userChoice
      if (choice.outcome === 'accepted') this.el('pwa-install').classList.add('is-hidden')
    } catch { /* browser declined to show the prompt */ }
  }
}