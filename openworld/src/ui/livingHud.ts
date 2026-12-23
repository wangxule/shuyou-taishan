/**
 * W40 living-taishan HUD (task-157) — a single compact 山事 strip under the time/weather chip.
 *
 *   [山事]  晨钟 · 岱庙 · 05:40–06:25   街市 · 市声鼎沸   香火 · 香烟袅袅
 *   [山事]  下一事 · 暮鼓 16:54          街市 · 市声鼎沸   灯火 · 灯火满街
 *
 * Pure DOM, no dependencies on gameplayUi internals (own <style> + own root appended to
 * #gameplay-root). data attributes mirror the LivingWorldView so the audit can read the
 * same state the player sees: data-active-event / data-market-phase / data-incense / ...
 */
import type { LivingWorldView } from '../game/livingTaishan.ts'

export const LIVING_HUD_STYLE_ID = 'gp-living-style'
export const LIVING_HUD_ROOT_ID = 'gp-living'

const LIVING_HUD_CSS = [
  '#gp-living { position: absolute; top: 94px; left: 50%; transform: translateX(-50%); display: inline-flex; align-items: center; gap: 7px; padding: 4px 13px; border-radius: 999px; background: linear-gradient(180deg, rgba(11,20,27,.8), rgba(11,20,27,.62)); border: 1px solid var(--line, rgba(231,189,112,.28)); font-size: 11px; line-height: 1.45; color: rgba(240,231,212,.78); text-shadow: 0 1px 6px rgba(0,0,0,.6); pointer-events: none; white-space: nowrap; z-index: 7; letter-spacing: .01em; transition: border-color .5s ease, box-shadow .5s ease; }',
  '#gp-living.is-hidden { display: none !important; }',
  '#gp-living.is-active { border-color: rgba(231,189,112,.62); box-shadow: 0 0 0 1px rgba(231,189,112,.12), 0 3px 16px rgba(0,0,0,.28); }',
  '#gp-living .gpl-eyebrow { font-size: 10px; letter-spacing: .16em; color: var(--gold, #e7bd70); font-weight: 650; }',
  '#gp-living .gpl-sep { color: rgba(240,231,212,.28); }',
  '#gp-living .gpl-event { color: #ffe1ac; font-weight: 600; }',
  '#gp-living.is-active .gpl-event::before { content: ""; display: inline-block; width: 6px; height: 6px; margin-right: 5px; border-radius: 50%; background: #ffd37e; box-shadow: 0 0 7px #ffbe55; animation: gpl-breathe 2.2s ease-in-out infinite; vertical-align: 1px; }',
  '#gp-living .gpl-market { color: rgba(240,231,212,.78); }',
  '#gp-living .gpl-state { color: rgba(240,231,212,.62); }',
  '@keyframes gpl-breathe { 0%,100% { opacity: .45; transform: scale(.85); } 50% { opacity: 1; transform: scale(1.1); } }',
  'body.hud-no-timeweather #gp-living { display: none !important; }',
  'body.photo-mode #gp-living { display: none !important; }',
  'body.overview-cine-immersive #gp-living { display: none !important; }',
  'body.entry-vista-active #gp-living { display: none !important; }',
  'body.station-arrival-active #gp-living { display: none !important; }',
  '@media (max-width: 900px) { #gp-living { top: 92px; font-size: 10px; padding: 3px 10px; gap: 5px; } #gp-living .gpl-state { display: none; } }',
].join('\n')

export interface LivingHudStateSnapshot {
  mounted: boolean
  visible: boolean
  text: string
  activeEvent: string | null
  marketPhase: string
  lastUpdateAt: number | null
}

export class LivingHud {
  private root: HTMLElement | null = null
  private eventEl: HTMLElement | null = null
  private marketEl: HTMLElement | null = null
  private stateEl: HTMLElement | null = null
  private lastKey = ''
  private lastUpdateAt: number | null = null
  private visible = false

  mount(): void {
    if (this.root) return
    if (typeof document === 'undefined') return
    if (!document.getElementById(LIVING_HUD_STYLE_ID)) {
      const style = document.createElement('style')
      style.id = LIVING_HUD_STYLE_ID
      style.textContent = LIVING_HUD_CSS
      document.head.appendChild(style)
    }
    const host = document.getElementById('gameplay-root') ?? document.body
    const root = document.createElement('div')
    root.id = LIVING_HUD_ROOT_ID
    root.className = 'is-hidden'
    root.setAttribute('aria-label', '今日山事')
    root.dataset.activeEvent = ''
    root.dataset.marketPhase = ''
    root.innerHTML = [
      '<span class="gpl-eyebrow">山事</span>',
      '<span id="gp-living-event" class="gpl-event">—</span>',
      '<span class="gpl-sep">·</span>',
      '<span id="gp-living-market" class="gpl-market">—</span>',
      '<span class="gpl-sep">·</span>',
      '<span id="gp-living-state" class="gpl-state">—</span>',
    ].join('')
    host.appendChild(root)
    this.root = root
    this.eventEl = root.querySelector('#gp-living-event')
    this.marketEl = root.querySelector('#gp-living-market')
    this.stateEl = root.querySelector('#gp-living-state')
  }

  unmount(): void {
    try { this.root?.remove() } catch { /* best effort */ }
    this.root = null
    this.eventEl = null
    this.marketEl = null
    this.stateEl = null
    this.lastKey = ''
    this.visible = false
  }

  setVisible(visible: boolean): void {
    if (!this.root) return
    this.visible = !!visible
    this.root.classList.toggle('is-hidden', !visible)
  }

  /** Push the living read model into the strip; cheap no-op when the signature is unchanged. */
  update(view: LivingWorldView | null, opts: { visible?: boolean } = {}): void {
    if (!this.root) return
    const visible = opts.visible !== false
    if (this.visible !== visible) this.setVisible(visible)
    if (!view) return
    const active = view.activeEvent
    const key = [view.signature, active?.id ?? '', view.nextEvent?.id ?? '', view.nextEvent?.inMinutes ?? -1].join('|')
    this.root.dataset.activeEvent = active?.id ?? ''
    this.root.dataset.marketPhase = view.market.phase
    this.root.dataset.incense = view.incense.label
    this.root.dataset.lantern = view.lantern.label
    this.root.dataset.dayPhase = view.dayPhase
    this.root.classList.toggle('is-active', !!active)
    if (key === this.lastKey) return
    this.lastKey = key
    this.lastUpdateAt = Date.now()
    if (this.eventEl) {
      if (active) this.eventEl.textContent = active.title + ' · ' + active.place + ' · ' + active.startClock + '–' + active.endClock
      else if (view.nextEvent) this.eventEl.textContent = '下一事 · ' + view.nextEvent.title + ' ' + view.nextEvent.startClock
      else this.eventEl.textContent = '今日山事已毕'
    }
    if (this.marketEl) this.marketEl.textContent = '街市 · ' + view.market.label
    if (this.stateEl) {
      const state = view.lantern.intensity >= 0.25 ? '灯火 · ' + view.lantern.label : '香火 · ' + view.incense.label
      this.stateEl.textContent = state
    }
  }

  debug(): LivingHudStateSnapshot {
    const text = this.root ? (this.root.textContent ?? '').replace(/\s+/g, ' ').trim() : ''
    return {
      mounted: !!this.root,
      visible: !!this.root && this.visible,
      text,
      activeEvent: this.root?.dataset.activeEvent || null,
      marketPhase: this.root?.dataset.marketPhase ?? '',
      lastUpdateAt: this.lastUpdateAt,
    }
  }
}

export function createLivingHud(): LivingHud { return new LivingHud() }
