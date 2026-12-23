/**
 * Panorama P1 tour overlay (task-94): a small DOM adapter for the TourDirector.
 *
 * Mounts only when ?panorama=1 (the app creates it after the registry loads), so all
 * existing zone/gameplay/photo/save e2e runs are untouched. It owns no state: every
 * render() is a projection of the TourSnapshot + the 26-station list.
 *
 * DOM contract used by tests/panorama-e2e.mjs:
 *   #tour-open-btn                    HUD 景点总览 button
 *   #tour-overview                    hotspot chooser (26 buttons, [data-station-id])
 *   #tour-overview-close              close overview
 *   #tour-bar                         guided/orbit toolbar
 *   #tour-view-btns button[data-view-id]   authored view buttons (arrival / hero)
 *   #tour-prev-btn #tour-next-btn #tour-orbit-btn #tour-photo-btn #tour-exit-btn
 *   #tour-overview-btn
 */
import type { AttractionSummary } from '../attractions/attractionRegistry.ts'
import type { TourSnapshot, TourViewInfo } from '../attractions/tourDirector.ts'

export interface TourOverlayCallbacks {
  onOpenOverview(): void
  onCloseOverview(): void
  onEnterStation(stationId: string): void
  onSetView(viewId: string): void
  onPrevView(): void
  onNextView(): void
  onOrbit(): void
  onPhoto(): void
  onExit(): void
}

const TOUR_CSS = [
  '#tour-bar { position: absolute; z-index: 44; left: 50%; bottom: 22px; transform: translateX(-50%); display: flex; flex-wrap: wrap; align-items: center; gap: 8px; max-width: min(980px, 94vw); padding: 10px 14px; background: rgba(8, 15, 20, .9); border: 1px solid rgba(231, 189, 112, .38); border-radius: 2px; box-shadow: 0 10px 30px rgba(0,0,0,.42); font-family: ui-sans-serif, system-ui, "PingFang SC", "Microsoft YaHei", sans-serif; pointer-events: auto; }',
  '#tour-bar.is-hidden { display: none !important; }',
  'body.photo-mode #tour-bar { display: none !important; }',
  'body.tour-active .hud-bottom { display: none !important; }',
  'body.tour-active #resume-tip { display: none !important; }',
  '.tour-bar-title { display: flex; flex-direction: column; gap: 1px; padding-right: 8px; margin-right: 2px; border-right: 1px solid var(--line, rgba(238,222,190,.2)); min-width: 110px; }',
  '#tour-bar-station { color: #fff1cc; font-size: 14px; font-weight: 700; letter-spacing: .02em; }',
  '#tour-bar-view { color: var(--gold, #e7bd70); font-size: 11px; letter-spacing: .03em; }',
  '#tour-bar-mode { color: rgba(240,231,212,.62); font-size: 10.5px; letter-spacing: .08em; text-transform: uppercase; }',
  '#tour-view-btns { display: flex; gap: 6px; flex-wrap: wrap; }',
  '.tour-btn { border: 1px solid rgba(238,222,190,.28); border-radius: 2px; background: rgba(255,255,255,.04); color: #f3ead6; padding: 6px 10px; font-size: 12px; line-height: 1.2; cursor: pointer; }',
  '.tour-btn:hover { border-color: rgba(231,189,112,.7); color: #fff1cc; }',
  '.tour-btn.is-active { border-color: #e7bd70; background: rgba(231,189,112,.16); color: #fff1cc; }',
  '.tour-btn.is-primary { border-color: rgba(231,189,112,.65); background: rgba(231,189,112,.12); color: #fff1cc; }',
  '.tour-hint { color: rgba(240,231,212,.48); font-size: 10.5px; white-space: nowrap; }',
  '#tour-overview { position: absolute; inset: 0; z-index: 46; display: grid; place-items: center; padding: 22px; background: rgba(4,9,13,.82); backdrop-filter: blur(6px); font-family: ui-sans-serif, system-ui, "PingFang SC", "Microsoft YaHei", sans-serif; }',
  '#tour-overview.is-hidden { display: none !important; }',
  '.tour-card { width: min(1060px, 95vw); max-height: 88vh; overflow: auto; padding: 18px 22px 20px; background: linear-gradient(180deg, rgba(17,29,36,.98), rgba(9,17,22,.98)); border: 1px solid rgba(231,189,112,.32); border-radius: 2px; border-top: 2px solid var(--gold, #e8c078); box-shadow: 0 24px 70px rgba(0,0,0,.55); }',
  '.tour-overview-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }',
  '.tour-eyebrow { color: var(--gold, #e8c078); font-size: 10px; letter-spacing: .26em; }',
  '.tour-title { margin: 4px 0 2px; font-family: var(--font-serif, "Noto Serif SC", serif); font-size: 26px; font-weight: 500; color: #fbf3e1; letter-spacing: .1em; }',
  '.tour-sub { color: rgba(240,231,212,.62); font-size: 12px; line-height: 1.7; margin: 6px 0 12px; }',
  '.tour-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }',
  '.tour-station { display: grid; grid-template-columns: 24px minmax(0, 1fr); grid-template-rows: auto auto; column-gap: 7px; align-items: center; border: 1px solid rgba(238,222,190,.16); border-radius: 2px; background: rgba(255,255,255,.02); padding: 7px 9px; text-align: left; cursor: pointer; color: rgba(243,234,214,.72); }',
  '.tour-station .tour-st-order { grid-row: 1 / span 2; color: rgba(231,189,112,.55); font: 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace; }',
  '.tour-station .tour-st-name { font-size: 13px; font-weight: 600; color: inherit; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
  '.tour-station .tour-st-meta { font-size: 10px; color: rgba(240,231,212,.45); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
  '.tour-station[data-visitable="true"] { border-color: rgba(231,189,112,.62); background: rgba(231,189,112,.1); color: #fff1cc; }',
  '.tour-station[data-visitable="true"]:hover { border-color: #e7bd70; background: rgba(231,189,112,.2); }',
  '.tour-station:disabled { opacity: .48; cursor: not-allowed; }',
  '.tour-overview-foot { margin-top: 12px; color: rgba(240,231,212,.45); font-size: 11px; line-height: 1.7; }',
  '@media (max-width: 900px) { .tour-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }',
].join('\n')

const TOUR_STYLE_ID = 'p1-tour-ui-style'

const VIEW_LABELS: Record<string, string> = { arrival: '山门初望', hero: '全景远眺' }

function viewLabel(v: TourViewInfo): string {
  if (VIEW_LABELS[v.id]) return VIEW_LABELS[v.id]
  return v.name || v.id
}

function fmtCount(stations: AttractionSummary[]): { total: number; visitable: number; ready: number; partial: number; contractOnly: number } {
  let visitable = 0; let ready = 0; let partial = 0; let contractOnly = 0
  for (const s of stations) {
    if (s.visitable) visitable++
    if (s.status === 'ready') ready++
    else if (s.status === 'partial') partial++
    else contractOnly++
  }
  return { total: stations.length, visitable, ready, partial, contractOnly }
}

export class TourOverlay {
  private readonly cb: TourOverlayCallbacks
  private root: HTMLElement | null = null
  private overview: HTMLElement | null = null
  private bar: HTMLElement | null = null
  private stationsEl: HTMLElement | null = null
  private viewBtnsEl: HTMLElement | null = null
  private summaryEl: HTMLElement | null = null
  private stationNameEl: HTMLElement | null = null
  private viewNameEl: HTMLElement | null = null
  private modeEl: HTMLElement | null = null
  private orbitBtn: HTMLButtonElement | null = null
  private openBtn: HTMLButtonElement | null = null
  private builtStationKey = ''
  private builtViewKey = ''

  constructor(callbacks: TourOverlayCallbacks) { this.cb = callbacks }

  mount(): void {
    if (this.root) return
    if (!document.getElementById(TOUR_STYLE_ID)) {
      const style = document.createElement('style')
      style.id = TOUR_STYLE_ID
      style.textContent = TOUR_CSS
      document.head.appendChild(style)
    }
    const host = document.getElementById('stage') ?? document.body
    const overview = document.createElement('section')
    overview.id = 'tour-overview'
    overview.className = 'is-hidden'
    overview.setAttribute('role', 'dialog')
    overview.setAttribute('aria-modal', 'true')
    overview.setAttribute('aria-label', '岱宗胜景 · 二十六景总览')
    overview.innerHTML = [
      '<div class="tour-card">',
      '  <div class="tour-overview-head"><div><div class="tour-eyebrow">数游泰山 · 岱宗胜景</div><h2 class="tour-title">岱宗胜景 · 26 站</h2></div>',
      '  <button id="tour-overview-close" type="button" class="tour-btn">关闭 Esc</button></div>',
      '  <p class="tour-sub" id="tour-overview-summary">—</p>',
      '  <div class="tour-grid" id="tour-stations" role="list"></div>',
      '  <div class="tour-overview-foot">金框所标，皆为可入之境；点选即至，入内以相机为引，移步由心。退出导览，仍归你原本驻足之处。</div>',
      '</div>',
    ].join('')
    host.appendChild(overview)

    const bar = document.createElement('section')
    bar.id = 'tour-bar'
    bar.className = 'is-hidden'
    bar.setAttribute('aria-label', '岱宗胜景导览')
    bar.innerHTML = [
      '<div class="tour-bar-title"><span id="tour-bar-station">—</span><span id="tour-bar-view">—</span><span id="tour-bar-mode">—</span></div>',
      '<div id="tour-view-btns"></div>',
      '<button id="tour-prev-btn" type="button" class="tour-btn">◀ 上一景</button>',
      '<button id="tour-next-btn" type="button" class="tour-btn">下一景 ▶</button>',
      '<button id="tour-orbit-btn" type="button" class="tour-btn">环视</button>',
      '<button id="tour-photo-btn" type="button" class="tour-btn">留影</button>',
      '<button id="tour-overview-btn" type="button" class="tour-btn">胜景一览</button>',
      '<button id="tour-exit-btn" type="button" class="tour-btn is-primary">退出导览</button>',
      '<span class="tour-hint">WASD 移步 · Esc 退出 · P 留影</span>',
    ].join('')
    host.appendChild(bar)

    this.root = host
    this.overview = overview
    this.bar = bar
    this.stationsEl = overview.querySelector('#tour-stations')
    this.summaryEl = overview.querySelector('#tour-overview-summary')
    this.viewBtnsEl = bar.querySelector('#tour-view-btns')
    this.stationNameEl = bar.querySelector('#tour-bar-station')
    this.viewNameEl = bar.querySelector('#tour-bar-view')
    this.modeEl = bar.querySelector('#tour-bar-mode')
    this.orbitBtn = bar.querySelector('#tour-orbit-btn') as HTMLButtonElement | null

    overview.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null
      if (!target) return
      if (target.closest('#tour-overview-close')) { this.cb.onCloseOverview(); return }
      const btn = target.closest('button[data-station-id]') as HTMLButtonElement | null
      if (btn && !btn.disabled) this.cb.onEnterStation(btn.getAttribute('data-station-id') || '')
    })
    bar.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null
      if (!target) return
      if (target.closest('#tour-exit-btn')) { this.cb.onExit(); return }
      if (target.closest('#tour-photo-btn')) { this.cb.onPhoto(); return }
      if (target.closest('#tour-prev-btn')) { this.cb.onPrevView(); return }
      if (target.closest('#tour-next-btn')) { this.cb.onNextView(); return }
      if (target.closest('#tour-orbit-btn')) { this.cb.onOrbit(); return }
      if (target.closest('#tour-overview-btn')) { this.cb.onOpenOverview(); return }
      const vb = target.closest('button[data-view-id]') as HTMLButtonElement | null
      if (vb) this.cb.onSetView(vb.getAttribute('data-view-id') || '')
    })

    this.mountOpenButton()
  }

  /** GA-08: remove the tour DOM (overview + bar + HUD button) and drop body state. */
  dispose(): void {
    try { this.overview?.remove() } catch { /* best effort */ }
    try { this.bar?.remove() } catch { /* best effort */ }
    try { this.openBtn?.remove() } catch { /* best effort */ }
    document.body.classList.remove('tour-active')
    this.root = null
    this.overview = null
    this.bar = null
    this.stationsEl = null
    this.viewBtnsEl = null
    this.summaryEl = null
    this.stationNameEl = null
    this.viewNameEl = null
    this.modeEl = null
    this.orbitBtn = null
    this.openBtn = null
    this.builtStationKey = ''
    this.builtViewKey = ''
  }

  private mountOpenButton(): void {
    const actions = document.querySelector('.top-actions')
    if (!actions || document.getElementById('tour-open-btn')) return
    const btn = document.createElement('button')
    btn.id = 'tour-open-btn'
    btn.type = 'button'
    btn.className = 'hud-btn'
    btn.textContent = '岱宗胜景'
    btn.addEventListener('click', () => this.cb.onOpenOverview())
    const before = document.getElementById('map-open-btn') ?? document.getElementById('photo-open-btn') ?? document.getElementById('fullscreen-btn')
    if (before && before.parentElement === actions) actions.insertBefore(btn, before)
    else actions.appendChild(btn)
    this.openBtn = btn
  }

  isOverviewOpen(): boolean { return !!this.overview && !this.overview.classList.contains('is-hidden') }
  isBarVisible(): boolean { return !!this.bar && !this.bar.classList.contains('is-hidden') }

  private rebuildStations(stations: AttractionSummary[]): void {
    if (!this.stationsEl) return
    const key = stations.map((s) => [s.id, s.status, s.visitable ? 1 : 0, s.viewIds.join(',')].join('|')).join(';')
    if (key === this.builtStationKey) return
    this.builtStationKey = key
    const frag = document.createDocumentFragment()
    for (const st of stations) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'tour-station'
      btn.setAttribute('data-station-id', st.id)
      btn.setAttribute('data-visitable', st.visitable ? 'true' : 'false')
      btn.setAttribute('data-status', st.status)
      btn.disabled = !st.visitable
      if (st.visitable) btn.title = '进入 ' + st.name + ' · 机位 ' + st.viewIds.join(' / ')
      const order = document.createElement('span')
      order.className = 'tour-st-order'
      order.textContent = String(st.order).padStart(2, '0')
      const name = document.createElement('span')
      name.className = 'tour-st-name'
      name.textContent = st.name
      const meta = document.createElement('span')
      meta.className = 'tour-st-meta'
      meta.textContent = st.area + ' · ' + (st.visitable ? '可入内 · ' + (st.viewIds.includes('arrival') ? '山门' : '') + (st.viewIds.includes('hero') ? (st.viewIds.includes('arrival') ? ' / 全景' : '全景') : '') : '待续')
      btn.append(order, name, meta)
      frag.appendChild(btn)
    }
    this.stationsEl.replaceChildren(frag)
    const c = fmtCount(stations)
    if (this.summaryEl) this.summaryEl.textContent = c.total + ' 站皆可入内 · 可进入 ' + c.visitable + ' · 待续 ' + c.contractOnly + ' · 点选金色胜景，入内细看'
  }

  private rebuildViewButtons(views: TourViewInfo[], viewId: string | null): void {
    if (!this.viewBtnsEl) return
    const key = views.map((v) => v.id + ':' + viewLabel(v)).join('|') + '#' + (viewId ?? '')
    if (key === this.builtViewKey) return
    this.builtViewKey = key
    const frag = document.createDocumentFragment()
    for (const v of views) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'tour-btn' + (v.id === viewId ? ' is-active' : '')
      btn.id = 'tour-view-' + v.id
      btn.setAttribute('data-view-id', v.id)
      btn.textContent = viewLabel(v)
      frag.appendChild(btn)
    }
    this.viewBtnsEl.replaceChildren(frag)
  }

  /** Project a TourSnapshot onto the overlay (idempotent; cheap text updates). */
  render(snapshot: TourSnapshot | null): void {
    if (!this.root || !this.overview || !this.bar) return
    if (!snapshot) { this.overview.classList.add('is-hidden'); this.bar.classList.add('is-hidden'); document.body.classList.remove('tour-active'); return }
    this.overview.classList.toggle('is-hidden', !snapshot.overviewOpen)
    const showBar = snapshot.mode === 'guided' || snapshot.mode === 'orbit'
    document.body.classList.toggle('tour-active', showBar || snapshot.overviewOpen)
    this.bar.classList.toggle('is-hidden', !showBar)
    if (this.openBtn) {
      this.openBtn.classList.toggle('is-active', snapshot.overviewOpen)
      this.openBtn.setAttribute('aria-expanded', snapshot.overviewOpen ? 'true' : 'false')
    }
    if (snapshot.overviewOpen) this.rebuildStations(snapshot.stations)
    if (!showBar) return
    if (this.stationNameEl) this.stationNameEl.textContent = snapshot.station ? snapshot.station.name : (snapshot.stationId || '—')
    if (this.viewNameEl) this.viewNameEl.textContent = snapshot.viewId ? '观景 · ' + (VIEW_LABELS[snapshot.viewId] || snapshot.viewId) : '—'
    if (this.modeEl) this.modeEl.textContent = snapshot.mode === 'orbit' ? '环视 · 四顾山色' : '引路 · 移步换景'
    this.rebuildViewButtons(snapshot.views, snapshot.viewId)
    if (this.orbitBtn) {
      const inOrbit = snapshot.mode === 'orbit'
      this.orbitBtn.textContent = inOrbit ? '回到导览' : '环视'
      this.orbitBtn.classList.toggle('is-active', inOrbit)
    }
  }
}