/**
 * GameplayController — app-facing glue for the C gameplay slice (task-62).
 *
 * Owns a GameplayRuntime (core: interactions / dialogue / quests / inventory),
 * adds the two things the core deliberately does not do:
 *   1. route-position proximity: which prompt is in range at the player's s,
 *      and entering/leaving data-defined `regions` -> runtime.notify({kind:'reach'})
 *   2. a DOM-free, JSON-serialisable view model (prompt + dialogue + journal)
 *      that the UI renders and e2e asserts on.
 *
 * No DOM, no audio, no timers: fully unit-testable under node --test.
 * The app owns screen transitions (GameRoot), persistence and AudioDirector.
 */

import {
  GameplayRuntime,
  createGameplayState,
  normalizeGameplayState,
  type DialogueOpResult,
  type DialogueView,
  type GameplayContent,
  type GameplayState,
  type InteractionPrompt,
  type QuestDef,
  type QuestStatus,
  type ReachRegion,
  type TimeContext,
  type Effect,
} from '../gameplay/index.ts'
import { ShopService, type ShopContent, type ShopSide, type ShopView, type TradeResult } from '../gameplay/shop.ts'
import { walletEffect } from '../gameplay/wallet.ts'
import {
  clearForcedWeather as clearTimeWeatherForce,
  clockToAbsMinutes,
  deserializeTimeWeatherState,
  forceWeather as forceTimeWeather,
  getTimeWeatherView,
  normalizeClock,
  serializeTimeWeatherState,
  tickTimeWeather as tickTimeWeatherCore,
  type CreateTimeWeatherOptions,
  type Season,
  type TimeWeatherSaveV1,
  type TimeWeatherState,
  type TimeWeatherView,
  type WeatherId,
} from '../world/timeWeather.ts'
import {
  TAISHAN_STREET_VENDOR_SCHEDULE,
  deserializeNpcScheduleState,
  getNpcScheduleView,
  scheduleContextFromTimeWeather,
  serializeNpcScheduleState,
  tickNpcSchedules,
  type NpcScheduleBook,
  type NpcScheduleChange,
  type NpcScheduleNpcView,
  type NpcScheduleState,
  type NpcScheduleView,
} from '../gameplay/npcSchedule.ts'

export interface GameplayPromptView extends InteractionPrompt {
  /** |player s - prompt s| in metres (the only proximity input, same axis as the guide). */
  distanceM: number
}

export interface GameplayObjectiveView {
  id: string
  description: string
  value: number
  target: number
  done: boolean
  optional: boolean
}

export interface GameplayQuestView {
  id: string
  title: string
  chapter?: string
  description?: string
  status: QuestStatus | 'notStarted'
  active: boolean
  stage: number
  stageTitle: string | null
  stageCount: number
  /** Objectives of the current stage (empty when the quest has not started). */
  objectives: GameplayObjectiveView[]
}

export interface GameplayJournalView {
  quests: GameplayQuestView[]
  stamps: Array<{ id: string; name: string; collected: boolean; s: number | null; description?: string }>
  codex: Array<{ id: string; name: string; unlocked: boolean; description?: string }>
  inventory: Array<{ id: string; name: string; count: number; description?: string }>
  stampCount: number
  stampTotal: number
}

export interface GameplayView {
  s: number
  elapsedSec: number
  /** The prompt the player would trigger with G (available preferred, else nearest blocked). */
  prompt: GameplayPromptView | null
  /** Every interaction in range, nearest first (diagnostics). Used prompts are filtered. */
  nearby: GameplayPromptView[]
  dialogue: DialogueView | null
  journal: GameplayJournalView
  /** Reach regions the player is currently inside. */
  insideRegions: string[]
  /** C extend (task-65): time/weather HUD view + the context pushed into runtime.setTime/setWeather. */
  timeWeather: GameplayTimeWeatherView
  /** C extend: wallet balances (currencies from the shop table; empty without shop content). */
  wallet: GameplayWalletView
  /** C extend: the shop opened by a kind:'shop' interaction (null = no shop overlay). */
  shop: ShopView | null
  /** C NPC schedule (task-70): activity read model from tickNpcSchedules (npc row + byActivity). */
  npcSchedule: NpcScheduleView
}

export interface GameplayTimeWeatherView {
  clockText: string
  day: number
  dayOfSeason: number
  dayOfYear: number
  season: Season
  seasonLabel: string
  weather: WeatherId
  weatherLabel: string
  temperatureC: number
  forced: boolean
  weatherRemainingMinutes: number | null
  wetness: number
  snow: number
  sunElevationDeg: number
  daylight: number
  /** timeContext the controller pushed into runtime.setTime() this tick. */
  timeContext: TimeContext
  /** What runtime.time actually holds after the sync (diagnostic; must equal timeContext). */
  runtimeTime: TimeContext | undefined
  /** What runtime.weather actually holds after the sync (diagnostic). */
  runtimeWeather: string | undefined
}

export interface GameplayWalletCurrencyView {
  id: string
  name: string
  symbol?: string
  amount: number
}

export interface GameplayWalletView {
  currencies: GameplayWalletCurrencyView[]
  /** Every wallet.<currency> counter currently in state (declared or discovered). */
  balances: Record<string, number>
}

export interface GameplayShopsView {
  views: ShopView[]
  wallet: GameplayWalletView
  activeShopId: string | null
}

export interface GameplayTimeWeatherClockInput {
  day?: number
  hour?: number
  minute?: number
  minuteOfDay?: number
}

/** State counter written once when the initial wallet is seeded (guards re-seeding old saves). */
export const WALLET_SEED_COUNTER = 'cslice.wallet.seeded'

export interface GameplayInteractOutcome {
  ok: boolean
  interactionId?: string
  reason?: string
  hint?: string
  error?: string
  dialogue?: DialogueView | null
}

export interface GameplayControllerOptions {
  content: GameplayContent
  state?: GameplayState
  /** Player s at construction (inside regions are pre-seeded, no reach notification on boot). */
  initialS?: number
  /** default true: run the content's autoStart quests (GameplayRuntime option). */
  autoStart?: boolean
  /** C extend: independent ShopContent table (currencies + shops). */
  shopContent?: ShopContent
  /** C extend: initial wallet balances, seeded once per save (marker counter). */
  walletInitial?: Readonly<Record<string, number>>
  /** C extend: saved TimeWeatherState (tolerant: unknown/corrupt → fresh default). */
  timeWeather?: unknown
  /** C extend: fallback options for a fresh time/weather state (seed etc.). */
  timeWeatherOptions?: CreateTimeWeatherOptions
  /** C NPC schedule (task-70): saved NpcScheduleState (tolerant: unknown/corrupt → re-init). */
  npcSchedule?: unknown
  /** C NPC schedule: schedule definitions (default: [TAISHAN_STREET_VENDOR_SCHEDULE]). */
  npcScheduleBook?: NpcScheduleBook
  /** W37 content-interiors: optional visibility filter for prompts (e.g. interior-only interactions). */
  promptFilter?: (prompt: GameplayPromptView) => boolean
}

const DEFAULT_RADIUS_M = 2.5

/** C NPC schedule (task-70): default book = the Taishan street-vendor reference schedule. */
export const NPC_SCHEDULE_DEFAULT_BOOK: NpcScheduleBook = [TAISHAN_STREET_VENDOR_SCHEDULE]
/** C NPC schedule: npcId of the wired street vendor (the reference schedule's npcId). */
export const NPC_SCHEDULE_VENDOR_ID = TAISHAN_STREET_VENDOR_SCHEDULE.npcId

function npcScheduleContextKey(context: { day: number; minuteOfDay: number; season: string; weather: string }): string {
  return context.day + '|' + context.minuteOfDay + '|' + context.season + '|' + context.weather
}

export class GameplayController {
  readonly runtime: GameplayRuntime
  /** C extend: ShopService built on the same runtime (null when no shop content is configured). */
  readonly shop: ShopService | null
  private s: number
  private inside: Set<string>
  private readonly regions: readonly ReachRegion[]
  private readonly walletInitial: Readonly<Record<string, number>> | null
  private timeWeather: TimeWeatherState
  private activeShopId: string | null = null
  private readonly npcScheduleBook: NpcScheduleBook
  private npcSchedule: NpcScheduleState
  private npcScheduleContextKey: string | null
  private lastNpcScheduleChanges: NpcScheduleChange[] = []
  private readonly promptFilter: ((prompt: GameplayPromptView) => boolean) | null

  constructor(options: GameplayControllerOptions) {
    this.runtime = new GameplayRuntime({
      content: options.content,
      state: options.state,
      autoStart: options.autoStart !== false,
    })
    this.s = Number.isFinite(options.initialS) ? (options.initialS as number) : 0
    this.regions = options.content.regions ?? []
    this.inside = new Set(this.regions.filter((r) => this.inRegion(r, this.s)).map((r) => r.id))
    this.shop = options.shopContent ? new ShopService(this.runtime, options.shopContent) : null
    this.promptFilter = options.promptFilter ?? null
    this.walletInitial = options.walletInitial ?? null
    this.timeWeather = deserializeTimeWeatherState(options.timeWeather, options.timeWeatherOptions ?? {})
    // C NPC schedule (task-70): saved state is restored tolerantly; a fresh/absent state
    // starts empty and the first tick below initialises every NPC from the TimeWeather context.
    this.npcScheduleBook = options.npcScheduleBook ?? NPC_SCHEDULE_DEFAULT_BOOK
    this.npcSchedule = deserializeNpcScheduleState(options.npcSchedule, this.npcScheduleBook)
    this.npcScheduleContextKey = this.npcSchedule.lastContext === null ? null : npcScheduleContextKey(this.npcSchedule.lastContext)
    // Any successful openShop effect (interaction or effect) surfaces its shop UI.
    this.runtime.events.on('shop.opened', ({ id }) => {
      if (this.shop?.getShop(id)) this.activeShopId = id
    })
    this.ensureInitialWallet()
    this.syncRuntimeTimeWeather()
    this.syncNpcSchedule()
  }

  // ---- read-only views ------------------------------------------------------

  get playerS(): number { return this.s }

  snapshot(): GameplayView {
    const nearby = this.promptsAt(this.s)
    return {
      s: this.s,
      elapsedSec: this.runtime.elapsedSec,
      prompt: this.pickActive(nearby),
      nearby,
      dialogue: this.runtime.dialogueView(),
      journal: this.journal(),
      insideRegions: [...this.inside],
      timeWeather: this.timeWeatherView(),
      wallet: this.walletView(),
      shop: this.activeShopId !== null && this.shop ? this.shop.shopView(this.activeShopId) : null,
      npcSchedule: this.npcScheduleView(),
    }
  }

  /** Every in-range prompt at s, nearest first (used prompts hidden). Pure read. */
  promptsAt(s: number): GameplayPromptView[] {
    const out: GameplayPromptView[] = []
    for (const prompt of this.runtime.prompts()) {
      if (typeof prompt.s !== 'number') continue
      const radius = prompt.radiusM ?? DEFAULT_RADIUS_M
      const d = Math.abs(prompt.s - s)
      if (d <= radius && prompt.reason !== 'used') {
        const view: GameplayPromptView = { ...prompt, distanceM: Math.round(d * 100) / 100 }
        if (this.promptFilter && !this.promptFilter(view)) continue
        out.push(view)
      }
    }
    out.sort((a, b) => (a.distanceM - b.distanceM) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    return out
  }

  currentPrompt(): GameplayPromptView | null {
    return this.pickActive(this.promptsAt(this.s))
  }

  /** Nearest available prompt wins; otherwise show the nearest blocked one (with its hint). */
  private pickActive(nearby: GameplayPromptView[]): GameplayPromptView | null {
    if (nearby.length === 0) return null
    return nearby.find((p) => p.available) ?? nearby[0]
  }

  journal(): GameplayJournalView {
    const state = this.runtime.state
    const quests = this.runtime.quests.listDefs().map((def) => this.questView(def))
    const stampDefs = this.runtime.content.stamps ?? []
    const knownStamps = new Set(stampDefs.map((s) => s.id))
    const stamps = stampDefs.map((def) => ({
      id: def.id,
      name: def.name,
      collected: state.stamps.includes(def.id),
      s: typeof def.s === 'number' ? def.s : null,
      ...(def.description !== undefined ? { description: def.description } : {}),
    }))
    for (const id of state.stamps) if (!knownStamps.has(id)) stamps.push({ id, name: id, collected: true, s: null })
    const codexDefs = this.runtime.content.codex ?? []
    const knownCodex = new Set(codexDefs.map((c) => c.id))
    const codex = codexDefs.map((def) => ({
      id: def.id,
      name: def.name,
      unlocked: state.codex.includes(def.id),
      ...(def.description !== undefined ? { description: def.description } : {}),
    }))
    for (const id of state.codex) if (!knownCodex.has(id)) codex.push({ id, name: id, unlocked: true })
    const itemDefs = this.runtime.content.items ?? []
    const itemName = new Map(itemDefs.map((i) => [i.id, i.name] as const))
    const itemDesc = new Map(itemDefs.map((i) => [i.id, i.description] as const))
    const inventory = Object.entries(state.inventory)
      .filter(([, count]) => count > 0)
      .map(([id, count]) => ({
        id,
        // W14: unknown/legacy item ids (e.g. a c-slice stampbook restored into a mainline save) must not leak raw ids.
        name: itemName.get(id) ?? (id === 'item.cslice.stampbook' ? '红门文牒' : id.startsWith('item.') ? '山行旧物' : id),
        count,
        ...(itemDesc.get(id) !== undefined ? { description: itemDesc.get(id) } : {}),
      }))
    return {
      quests,
      stamps,
      codex,
      inventory,
      stampCount: state.stamps.length,
      stampTotal: stampDefs.length,
    }
  }

  private questView(def: QuestDef): GameplayQuestView {
    const st = this.runtime.state.quests[def.id]
    const status: QuestStatus | 'notStarted' = st?.status ?? 'notStarted'
    const stage = st ? Math.max(0, Math.min(def.stages.length - 1, st.stage)) : 0
    const stageDef = def.stages[stage]
    const objectives: GameplayObjectiveView[] = st && stageDef
      ? stageDef.objectives.map((o) => {
          const value = st.objectives[o.id] ?? 0
          const target = o.count ?? 1
          return {
            id: o.id,
            description: o.description ?? o.id,
            value,
            target,
            done: value >= target,
            optional: o.optional === true,
          }
        })
      : []
    return {
      id: def.id,
      title: def.title,
      ...(def.chapter !== undefined ? { chapter: def.chapter } : {}),
      ...(def.description !== undefined ? { description: def.description } : {}),
      status,
      active: status === 'active',
      stage,
      stageTitle: stageDef?.title ?? null,
      stageCount: def.stages.length,
      objectives,
    }
  }

  // ---- position / time ------------------------------------------------------

  /** Monotonic runtime clock (cooldowns only). The app calls this only in Playing/Dialogue. */
  tick(dtSec: number): void {
    this.runtime.tick(dtSec)
  }

  /** Move the player: enter/leave reach regions, notifying reach objectives on entry. */
  setS(s: number): { entered: string[]; left: string[] } {
    this.s = s
    const entered: string[] = []
    const left: string[] = []
    for (const region of this.regions) {
      const inside = this.inRegion(region, s)
      if (inside && !this.inside.has(region.id)) {
        this.inside.add(region.id)
        entered.push(region.id)
      } else if (!inside && this.inside.has(region.id)) {
        this.inside.delete(region.id)
        left.push(region.id)
      }
    }
    for (const id of entered) this.runtime.notify({ kind: 'reach', target: id })
    return { entered, left }
  }

  /**
   * simulate()'s combined step. GA-04: callers pass `tickTimeWeather: false` when the
   * player pinned the clock (timeCycleEnabled=false) so simulate() no longer bypasses the
   * interactive guard (`if (this.settings.timeCycleEnabled !== false) tickTimeWeather`).
   */
  advance(dtSec: number, s: number, opts: { tickTimeWeather?: boolean } = {}): void {
    this.tick(dtSec)
    if (opts.tickTimeWeather !== false) this.tickTimeWeather(dtSec)
    this.setS(s)
  }

  private inRegion(region: ReachRegion, s: number): boolean {
    return Math.abs(s - region.s) <= region.radiusM
  }

  // ---- commands -------------------------------------------------------------

  /** The G-key path: use the current prompt (nearest available, else blocked → hint). */
  interact(): GameplayInteractOutcome {
    if (this.runtime.dialogueView()) return { ok: false, reason: 'dialogue' }
    const prompt = this.currentPrompt()
    if (!prompt) return { ok: false, reason: 'no-prompt' }
    if (!prompt.available) {
      return { ok: false, interactionId: prompt.id, reason: prompt.reason ?? 'blocked', hint: this.blockedHint(prompt) }
    }
    const result = this.runtime.useInteraction(prompt.id)
    if (!result.ok) {
      return {
        ok: false,
        interactionId: prompt.id,
        reason: result.reason ?? 'failed',
        error: result.error,
        ...(result.reason === 'conditions' && prompt.hint !== undefined ? { hint: prompt.hint } : {}),
      }
    }
    if (prompt.kind === 'shop') {
      const shopId = this.shopIdOfInteraction(prompt.id)
      if (shopId !== null) this.activeShopId = shopId
    }
    return { ok: true, interactionId: prompt.id, dialogue: this.runtime.dialogueView() }
  }

  private shopIdOfInteraction(interactionId: string): string | null {
    const def = this.runtime.interactions.get(interactionId)
    for (const effect of def?.effects ?? []) {
      if (effect.type === 'openShop' && this.shop?.getShop(effect.id)) return effect.id
    }
    return null
  }

  blockedHint(prompt: InteractionPrompt): string | undefined {
    if (prompt.reason === 'cooldown') {
      const left = prompt.cooldownRemainingSec ?? 0
      return '还在冷却 · 约 ' + Math.max(1, Math.ceil(left)) + ' 秒'
    }
    if (prompt.reason === 'used') return '已经用过'
    if (prompt.reason === 'conditions') return prompt.hint ?? '条件未满足'
    return prompt.hint
  }

  choose(choiceId: string): DialogueOpResult { return this.runtime.chooseDialogue(choiceId) }
  advanceDialogue(): DialogueOpResult { return this.runtime.advanceDialogue() }
  cancelDialogue(): DialogueOpResult { return this.runtime.cancelDialogue() }

  // ---- C extend: time / weather (task-65) ------------------------------------

  /** Push the current time context + weather into the runtime condition context. */
  private syncRuntimeTimeWeather(): void {
    const view = getTimeWeatherView(this.timeWeather)
    this.runtime.setTime({ minuteOfDay: view.timeContext.minuteOfDay, season: view.timeContext.season })
    this.runtime.setWeather(view.weather)
  }

  /** HUD / e2e view of the world clock, weather and the runtime sync result. Pure read. */
  timeWeatherView(): GameplayTimeWeatherView {
    const view = getTimeWeatherView(this.timeWeather)
    const runtimeTime = this.runtime.time
    return {
      clockText: view.clockText,
      day: view.clock.day,
      dayOfSeason: view.dayOfSeason,
      dayOfYear: view.dayOfYear,
      season: view.season,
      seasonLabel: view.seasonLabel,
      weather: view.weather,
      weatherLabel: view.weatherLabel,
      temperatureC: view.temperatureC,
      forced: view.forced,
      weatherRemainingMinutes: view.weatherRemainingMinutes,
      wetness: view.wetness,
      snow: view.snow,
      sunElevationDeg: view.sunElevationDeg,
      daylight: view.ambient.daylight,
      timeContext: { minuteOfDay: view.timeContext.minuteOfDay, season: view.timeContext.season },
      runtimeTime: runtimeTime ? { ...runtimeTime } : undefined,
      runtimeWeather: this.runtime.weather,
    }
  }

  /**
   * Full renderer-facing time/weather view: sun direction/azimuth/colour, ambient
   * light + sky + fog samples and wetness/snow (task-67 weather visual). Pure read.
   */
  timeWeatherRenderView(): TimeWeatherView {
    return getTimeWeatherView(this.timeWeather)
  }

  /** Advance the world clock + weather by a real-time delta and sync the runtime context. */
  tickTimeWeather(dtSec: number): void {
    if (!Number.isFinite(dtSec) || dtSec <= 0) return
    this.timeWeather = tickTimeWeatherCore(this.timeWeather, dtSec)
    this.syncRuntimeTimeWeather()
    // C NPC schedule (task-70): the schedule follows the exact TimeWeather context.
    this.syncNpcSchedule()
  }

  /** Serialisable time/weather state for SaveStateV1.timeWeather (stable-point saves). */
  timeWeatherSave(): TimeWeatherSaveV1 {
    return serializeTimeWeatherState(this.timeWeather)
  }

  /**
   * Debug / scripted clock jump (also used by e2e to make time gates deterministic).
   * Shifts the weather start/end timestamps with the clock so an in-flight weather hold
   * keeps its remaining duration instead of triggering a burst of transitions.
   */
  setTimeWeatherTime(input: number | GameplayTimeWeatherClockInput): GameplayTimeWeatherView {
    const patch: GameplayTimeWeatherClockInput = typeof input === 'number' ? { minuteOfDay: input } : input
    const oldAbs = clockToAbsMinutes(this.timeWeather.clock)
    let minuteOfDay: number
    if (typeof patch.minuteOfDay === 'number' && Number.isFinite(patch.minuteOfDay)) minuteOfDay = patch.minuteOfDay
    else {
      const hour = typeof patch.hour === 'number' && Number.isFinite(patch.hour) ? patch.hour : Math.floor(this.timeWeather.clock.minuteOfDay / 60)
      const minute = typeof patch.minute === 'number' && Number.isFinite(patch.minute) ? patch.minute : (patch.hour === undefined ? this.timeWeather.clock.minuteOfDay % 60 : 0)
      minuteOfDay = hour * 60 + minute
    }
    const day = typeof patch.day === 'number' && Number.isFinite(patch.day) ? patch.day : this.timeWeather.clock.day
    const clock = normalizeClock(day, minuteOfDay)
    const delta = clockToAbsMinutes(clock) - oldAbs
    this.timeWeather = {
      ...this.timeWeather,
      clock,
      weatherStartAbsMin: this.timeWeather.weatherStartAbsMin + delta,
      weatherEndAbsMin: this.timeWeather.weatherEndAbsMin === null ? null : this.timeWeather.weatherEndAbsMin + delta,
    }
    this.syncRuntimeTimeWeather()
    this.syncNpcSchedule()
    return this.timeWeatherView()
  }

  /** Scripted weather override (highest priority; indefinite when durationMinutes is omitted). */
  setWeather(weather: string, durationMinutes?: number): GameplayTimeWeatherView {
    this.timeWeather = forceTimeWeather(this.timeWeather, weather, durationMinutes)
    this.syncRuntimeTimeWeather()
    this.syncNpcSchedule()
    return this.timeWeatherView()
  }

  /** Hand weather back to the autonomous schedule. */
  clearForcedWeather(): GameplayTimeWeatherView {
    this.timeWeather = clearTimeWeatherForce(this.timeWeather)
    this.syncRuntimeTimeWeather()
    this.syncNpcSchedule()
    return this.timeWeatherView()
  }

  // ---- C NPC schedule (task-70): timeWeather → tickNpcSchedules -------------

  /** Current NPC schedule read model (rows in book order + byActivity). Pure read. */
  npcScheduleView(): NpcScheduleView {
    return getNpcScheduleView(this.npcSchedule, this.npcScheduleBook)
  }

  /** Serialisable schedule state for SaveStateV1.npcSchedule (deep clone, JSON-safe). */
  npcScheduleSave(): NpcScheduleState {
    return serializeNpcScheduleState(this.npcSchedule)
  }

  /** Changes emitted by the most recent schedule tick (initial flags included). */
  npcScheduleLastChanges(): NpcScheduleChange[] {
    return this.lastNpcScheduleChanges.map((c) => ({ ...c }))
  }

  /** The wired vendor row (NPC_SCHEDULE_VENDOR_ID, else first row), or null before first tick. */
  npcScheduleVendor(): NpcScheduleNpcView | null {
    const view = this.npcScheduleView()
    return view.npcs.find((n) => n.npcId === NPC_SCHEDULE_VENDOR_ID) ?? view.npcs[0] ?? null
  }

  /**
   * Advance the pure NPC schedule with the current TimeWeather context. Called after
   * every timeWeather tick / clock jump / weather override; a repeated context is a
   * no-op (tickCount is not bumped) because the schedule is a pure function of context.
   */
  private syncNpcSchedule(): void {
    const context = scheduleContextFromTimeWeather(getTimeWeatherView(this.timeWeather))
    const key = npcScheduleContextKey(context)
    if (key === this.npcScheduleContextKey) return
    const out = tickNpcSchedules(this.npcSchedule, this.npcScheduleBook, context)
    this.npcSchedule = out.state
    this.npcScheduleContextKey = key
    this.lastNpcScheduleChanges = out.changes
  }

  // ---- C extend: shop / wallet (task-65) ------------------------------------

  walletView(): GameplayWalletView {
    if (!this.shop) return { currencies: [], balances: {} }
    const wallet = this.shop.wallet
    return {
      currencies: wallet.currencies.map((def) => ({
        id: def.id,
        name: def.name ?? def.id,
        ...(def.symbol !== undefined ? { symbol: def.symbol } : {}),
        amount: wallet.balance(def.id),
      })),
      balances: wallet.snapshot(),
    }
  }

  /** All shop views + wallet + active shop id (diagnostics / e2e; pure read). */
  shopsView(): GameplayShopsView {
    return {
      views: this.shop ? this.shop.shopViews() : [],
      wallet: this.walletView(),
      activeShopId: this.activeShopId,
    }
  }

  /** Make a known shop the active overlay (debug/e2e; normally set by a kind:'shop' interaction). */
  openShop(shopId: string): boolean {
    if (!this.shop?.getShop(shopId)) return false
    this.activeShopId = shopId
    return true
  }

  closeShop(): void { this.activeShopId = null }

  /** Command path for UI buttons / API: buy or sell; failures are structured TradeResults. */
  trade(action: ShopSide, shopId: string, offerId: string, qty = 1): TradeResult | null {
    if (!this.shop) return null
    return action === 'buy' ? this.shop.buy(shopId, offerId, qty) : this.shop.sell(shopId, offerId, qty)
  }

  /** Once-per-save wallet seed: applies the content's initial balances + a marker counter. */
  private ensureInitialWallet(): void {
    if (!this.shop || !this.walletInitial) return
    if (this.runtime.state.counters[WALLET_SEED_COUNTER] === 1) return
    const effects: Effect[] = []
    for (const [currency, amount] of Object.entries(this.walletInitial)) {
      if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0) continue
      effects.push(walletEffect(amount, currency))
    }
    if (effects.length === 0) return
    effects.push({ type: 'addCounter', id: WALLET_SEED_COUNTER, count: 1 })
    this.runtime.applyEffects(effects, 'wallet-initial')
  }

  // ---- persistence ----------------------------------------------------------


  saveState(): GameplayState { return this.runtime.snapshotState() }

  /** Replace state from untrusted save JSON; starts any missing autoStart quests. */
  loadState(raw: unknown): void {
    this.runtime.replaceState(normalizeGameplayState(raw))
    this.runtime.startAutoQuests()
    this.activeShopId = null
    this.ensureInitialWallet()
    this.inside = new Set(this.regions.filter((r) => this.inRegion(r, this.s)).map((r) => r.id))
  }

  /** Fresh state + autoStart quests (new game / debug reset). */
  reset(): void {
    this.runtime.replaceState(createGameplayState())
    this.runtime.startAutoQuests()
    this.activeShopId = null
    this.ensureInitialWallet()
    this.inside = new Set(this.regions.filter((r) => this.inRegion(r, this.s)).map((r) => r.id))
  }

  // ---- name lookups for toasts (data-driven, no hardcoded ids) -------------

  stampName(id: string): string { return (this.runtime.content.stamps ?? []).find((s) => s.id === id)?.name ?? id }
  codexName(id: string): string { return (this.runtime.content.codex ?? []).find((c) => c.id === id)?.name ?? id }
  itemName(id: string): string { return (this.runtime.content.items ?? []).find((i) => i.id === id)?.name ?? id }
  questTitle(id: string): string { return this.runtime.quests.getDef(id)?.title ?? id }
  questStageTitle(questId: string, stage: number): string {
    return this.runtime.quests.getDef(questId)?.stages[stage]?.title ?? ''
  }
  regionLabel(id: string): string { return this.regions.find((r) => r.id === id)?.label ?? id }
}
