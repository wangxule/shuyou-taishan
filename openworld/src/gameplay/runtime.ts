/**
 * GameplayRuntime - wires interaction + dialogue + quests + inventory to one
 * state / one event bus / one transaction boundary.
 *
 * Public API used by the app layer:
 *   runtime.context() / conditionsMet()
 *   runtime.prompt(id) / prompts() / useInteraction(id)
 *   runtime.startDialogue(id) / dialogueView() / chooseDialogue(choiceId) /
 *     advanceDialogue() / cancelDialogue()
 *   runtime.applyEffects(effects, source) / notify(objectiveEvent) /
 *     startQuest(id) / completeQuest(id) / startAutoQuests()
 *   runtime.tick(dtSec) / setTime(time) / setWeather(weather)
 *   runtime.events (EventBus<GameplayEvents>), runtime.state (GameplayState)
 *   runtime.snapshotState() / replaceState(snapshot) / toSaveFields()
 *
 * Transaction model (docs/plans/C-gameplay-core.md section 5):
 * - One public call = one transaction. Effects, quest stage transitions,
 *   auto-generated follow-up effects (onEnter/onComplete) and objective events
 *   all run in a deterministic FIFO task queue inside that transaction.
 * - State, dialogue cursor and interaction timers are snapshotted before work.
 *   Any failure (e.g. takeItem without enough items, unknown quest) restores
 *   all three in place and drops every buffered event -> all-or-nothing.
 * - Events are buffered during the transaction and emitted only after commit.
 * - A runaway effect cycle is stopped at MAX_TX_TASKS and rolled back.
 */

import { EventBus } from '../core/eventBus.ts'
import { evaluateConditions, validateEffect } from './conditions.ts'
import type { AppliedEffect, Condition, ConditionContext, Effect, EffectReport, TimeContext } from './conditions.ts'
import {
  cloneGameplayState,
  createGameplayState,
  normalizeGameplayState,
  restoreGameplayState,
  toSaveFields,
} from './state.ts'
import type { GameplaySaveFields, GameplayState } from './state.ts'
import { InventoryService } from './inventory.ts'
import { QuestService } from './quests.ts'
import type { ObjectiveEvent, QuestChange, QuestOpResult } from './quests.ts'
import { InteractionService } from './interaction.ts'
import type { InteractionPrompt, InteractionUseResult } from './interaction.ts'
import { DialogueRunner } from './dialogue.ts'
import type { DialogueHost, DialogueOpResult, DialogueStartResult, DialogueView } from './dialogue.ts'
import { GameplayContentError, validateGameplayContent } from './validate.ts'
import type { GameplayContent } from './validate.ts'
import type { GameplayEmit, GameplayEvents } from './events.ts'

export interface GameplayRuntimeOptions {
  content: GameplayContent
  /** Existing state to mutate (e.g. from normalizeGameplayState(saved)); a fresh one by default. */
  state?: GameplayState
  /** Share an EventBus with other systems; a private bus is created by default. */
  events?: EventBus<GameplayEvents>
  time?: TimeContext
  weather?: string
  /** Call startAutoQuests() at the end of the constructor. */
  autoStart?: boolean
}

type Task =
  | { kind: 'effect'; effect: Effect; source: string }
  | { kind: 'objective'; event: ObjectiveEvent; source: string }

interface TxState {
  tasks: Task[]
  events: Array<() => void>
  applied: AppliedEffect[]
  questChanges: QuestChange[]
}

type TxResult<T> = { ok: true; value: T; report: EffectReport } | { ok: false; error: string }

const MAX_TX_TASKS = 10000

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function emptyReport(error: string): EffectReport {
  return { ok: false, error, applied: [], questChanges: [] }
}

export class GameplayRuntime {
  readonly state: GameplayState
  readonly events: EventBus<GameplayEvents>
  readonly content: GameplayContent
  readonly inventory: InventoryService
  readonly quests: QuestService
  readonly interactions: InteractionService
  readonly dialogue: DialogueRunner

  time: TimeContext | undefined
  weather: string | undefined

  private elapsed = 0
  private tx: TxState | null = null

  /** Buffered while a transaction is active, published directly otherwise. */
  private readonly emit: GameplayEmit = (type, payload) => {
    if (this.tx) this.tx.events.push(() => this.events.emit(type, payload))
    else this.events.emit(type, payload)
  }

  constructor(options: GameplayRuntimeOptions) {
    this.content = options.content ?? {}
    const errors = validateGameplayContent(this.content)
    if (errors.length > 0) throw new GameplayContentError(errors)

    this.state = options.state ?? createGameplayState()
    this.events = options.events ?? new EventBus<GameplayEvents>()
    this.time = options.time
    this.weather = options.weather

    this.inventory = new InventoryService(this.state, this.emit)
    this.quests = new QuestService(this.content.quests ?? [], this.state)
    this.interactions = new InteractionService(this.content.interactions ?? [], {
      state: this.state,
      conditionsMet: (conditions) => this.conditionsMet(conditions),
      nowSec: () => this.elapsed,
    })
    this.dialogue = new DialogueRunner(this.content.dialogues ?? [], this.createDialogueHost())

    if (options.autoStart === true) this.startAutoQuests()
  }

  // -------------------------------------------------------------------------
  // Read-only context
  // -------------------------------------------------------------------------

  context(): ConditionContext {
    const ctx: ConditionContext = { state: this.state }
    if (this.time !== undefined) ctx.time = this.time
    if (this.weather !== undefined) ctx.weather = this.weather
    return ctx
  }

  conditionsMet(conditions?: readonly Condition[]): boolean {
    return evaluateConditions(conditions, this.context())
  }

  get elapsedSec(): number {
    return this.elapsed
  }

  prompt(interactionId: string): InteractionPrompt | null {
    return this.interactions.prompt(interactionId)
  }

  prompts(): InteractionPrompt[] {
    return this.interactions.prompts()
  }

  dialogueView(): DialogueView | null {
    return this.dialogue.view()
  }

  // -------------------------------------------------------------------------
  // World context / clock
  // -------------------------------------------------------------------------

  /** Advance the monotonic gameplay clock used only for interaction cooldowns. */
  tick(dtSec: number): void {
    if (typeof dtSec !== 'number' || !Number.isFinite(dtSec) || dtSec < 0) {
      throw new RangeError('GameplayRuntime.tick(dtSec): expected a finite number >= 0')
    }
    this.elapsed += dtSec
  }

  setTime(time: TimeContext | undefined): void {
    if (time === undefined) {
      this.time = undefined
      return
    }
    if (typeof time.minuteOfDay !== 'number' || !Number.isFinite(time.minuteOfDay)) {
      throw new RangeError('GameplayRuntime.setTime(): minuteOfDay must be a finite number')
    }
    const minuteOfDay = ((Math.round(time.minuteOfDay) % 1440) + 1440) % 1440
    this.time = { ...time, minuteOfDay }
  }

  setWeather(weather: string | undefined): void {
    this.weather = weather
  }

  // -------------------------------------------------------------------------
  // Generic mutation entry points
  // -------------------------------------------------------------------------

  /** Apply an effect list atomically. Returns a report; never throws on effect failure. */
  applyEffects(effects: readonly Effect[], source = 'effect'): EffectReport {
    const result = this.withTx(() => {
      this.enqueueEffects(effects, source)
      this.drainTx()
    })
    return result.ok ? result.report : emptyReport(result.error)
  }

  /** Report an objective event (reach/talk/interact/collect/photo/time). Atomic. */
  notify(event: ObjectiveEvent): EffectReport {
    const result = this.withTx(() => {
      this.enqueueObjective(event, 'notify')
      this.drainTx()
    })
    return result.ok ? result.report : emptyReport(result.error)
  }

  startQuest(questId: string): EffectReport {
    return this.applyEffects([{ type: 'startQuest', questId }], 'startQuest:' + questId)
  }

  completeQuest(questId: string): EffectReport {
    return this.applyEffects([{ type: 'completeQuest', questId }], 'completeQuest:' + questId)
  }

  /** Start all quests flagged autoStart, in content order, in one transaction. */
  startAutoQuests(): EffectReport {
    const effects: Effect[] = []
    for (const def of this.quests.listDefs()) {
      if (def.autoStart === true) effects.push({ type: 'startQuest', questId: def.id })
    }
    return this.applyEffects(effects, 'autoStart')
  }

  // -------------------------------------------------------------------------
  // Interaction use flow
  // -------------------------------------------------------------------------

  /**
   * Gate order: once/used -> conditions -> cooldown.
   * A blocked use is a normal outcome (ok:false + reason, no state change).
   * On success: effects -> markUsed -> interaction.used -> interact objective
   *             -> dialogue (optional), all in one transaction.
   */
  useInteraction(interactionId: string): InteractionUseResult {
    const def = this.interactions.get(interactionId)
    if (!def) {
      return { ok: false, interactionId, reason: 'unknown', error: 'unknown interaction: ' + interactionId }
    }
    const gate = this.interactions.gate(interactionId)
    if (!gate.ok) {
      const blocked: InteractionUseResult = {
        ok: false,
        interactionId,
        reason: gate.reason ?? 'unknown',
      }
      if (gate.cooldownRemainingSec !== undefined) blocked.cooldownRemainingSec = gate.cooldownRemainingSec
      return blocked
    }

    const result = this.withTx(() => {
      if (def.effects && def.effects.length > 0) {
        this.applyEffectsInTx(def.effects, 'interaction:' + interactionId)
      }
      this.interactions.markUsed(interactionId)
      this.emit('interaction.used', { interactionId, kind: def.kind })
      this.enqueueObjective({ kind: 'interact', target: interactionId }, 'interaction:' + interactionId)
      this.drainTx()

      let dialogue: DialogueStartResult | undefined
      if (def.dialogue !== undefined) {
        const started = this.dialogue.start(def.dialogue)
        if (!started.ok) throw new Error(started.error ?? 'dialogue failed to start: ' + def.dialogue)
        dialogue = started
      }
      return dialogue
    })

    if (!result.ok) {
      return { ok: false, interactionId, reason: 'effects', error: result.error }
    }
    const success: InteractionUseResult = { ok: true, interactionId }
    if (result.value !== undefined) success.dialogue = result.value
    return success
  }

  // -------------------------------------------------------------------------
  // Dialogue flow (thin transaction wrappers around DialogueRunner)
  // -------------------------------------------------------------------------

  startDialogue(dialogueId: string): DialogueStartResult {
    const result = this.withTx(() => {
      const started = this.dialogue.start(dialogueId)
      if (!started.ok) throw new Error(started.error ?? 'dialogue failed to start: ' + dialogueId)
      return started
    })
    if (!result.ok) return { ok: false, dialogueId, error: result.error }
    return result.value
  }

  chooseDialogue(choiceId: string): DialogueOpResult {
    const result = this.withTx(() => {
      const chosen = this.dialogue.choose(choiceId)
      if (!chosen.ok) throw new Error(chosen.error ?? 'dialogue choice failed: ' + choiceId)
      return chosen
    })
    return result.ok ? result.value : { ok: false, error: result.error }
  }

  advanceDialogue(): DialogueOpResult {
    const result = this.withTx(() => {
      const advanced = this.dialogue.advance()
      if (!advanced.ok) throw new Error(advanced.error ?? 'dialogue advance failed')
      return advanced
    })
    return result.ok ? result.value : { ok: false, error: result.error }
  }

  cancelDialogue(): DialogueOpResult {
    const result = this.withTx(() => {
      const cancelled = this.dialogue.cancel()
      if (!cancelled.ok) throw new Error(cancelled.error ?? 'dialogue cancel failed')
      return cancelled
    })
    return result.ok ? result.value : { ok: false, error: result.error }
  }

  // -------------------------------------------------------------------------
  // Snapshot / save helpers
  // -------------------------------------------------------------------------

  snapshotState(): GameplayState {
    return cloneGameplayState(this.state)
  }

  /** Replace gameplay state in place (load / reset). Ends any active dialogue and cooldowns. */
  replaceState(snapshot: GameplayState): void {
    if (this.tx) throw new Error('GameplayRuntime.replaceState(): cannot replace state inside a transaction')
    restoreGameplayState(this.state, snapshot)
    this.dialogue.restoreCursor(null)
    this.dialogue.restoreVisited([])
    this.interactions.restoreTimers({})
    this.elapsed = 0
  }

  /** Gameplay-owned SaveStateV1 subset (see state.ts GameplaySaveFields). */
  toSaveFields(): GameplaySaveFields {
    return toSaveFields(this.state)
  }

  /** Hydrate a runtime state from untrusted save JSON (see normalizeGameplayState). */
  static stateFromSave(raw: unknown): GameplayState {
    return normalizeGameplayState(raw)
  }

  // -------------------------------------------------------------------------
  // Transaction core
  // -------------------------------------------------------------------------

  private withTx<T>(work: () => T): TxResult<T> {
    if (this.tx) throw new Error('GameplayRuntime: nested transaction is not supported')
    const backup = cloneGameplayState(this.state)
    const cursor = this.dialogue.cursor()
    // GA-10: the diagnostic visited list is part of the transaction snapshot too.
    const visited = this.dialogue.visitedSnapshot()
    const timers = this.interactions.snapshotTimers()
    const tx: TxState = { tasks: [], events: [], applied: [], questChanges: [] }
    this.tx = tx
    let value: T
    try {
      value = work()
      this.drainTx()
    } catch (error) {
      this.tx = null
      restoreGameplayState(this.state, backup)
      this.dialogue.restoreCursor(cursor)
      this.dialogue.restoreVisited(visited)
      this.interactions.restoreTimers(timers)
      return { ok: false, error: messageOf(error) }
    }
    this.tx = null
    const published = tx.events
    for (const publish of published) publish()
    return { ok: true, value, report: { ok: true, applied: tx.applied, questChanges: tx.questChanges } }
  }

  private drainTx(): void {
    const tx = this.tx
    if (!tx) throw new Error('GameplayRuntime: drainTx requires an active transaction')
    let guard = 0
    while (tx.tasks.length > 0) {
      guard += 1
      if (guard > MAX_TX_TASKS) {
        throw new Error('GameplayRuntime: effect queue exceeded ' + MAX_TX_TASKS + ' tasks (possible effect cycle)')
      }
      const task = tx.tasks.shift() as Task
      if (task.kind === 'effect') this.applyEffectTx(task.effect, task.source)
      else this.applyObjectiveTx(task.event)
    }
  }

  private enqueueEffects(effects: readonly Effect[], source: string): void {
    const tx = this.tx
    if (!tx) throw new Error('GameplayRuntime: enqueueEffects requires an active transaction')
    effects.forEach((effect, index) => {
      const errors = validateEffect(effect)
      if (errors.length > 0) {
        throw new Error(source + ': invalid effect[' + index + ']: ' + errors.join('; '))
      }
      tx.tasks.push({ kind: 'effect', effect, source })
    })
  }

  private enqueueObjective(event: ObjectiveEvent, source: string): void {
    this.tx?.tasks.push({ kind: 'objective', event, source })
  }

  private applyObjectiveTx(event: ObjectiveEvent): void {
    const result = this.quests.notify(event)
    this.applyQuestResult(result)
  }

  private applyQuestResult(result: QuestOpResult): void {
    if (!result.ok) throw new Error(result.error ?? 'quest operation failed')
    const tx = this.tx
    if (!tx) throw new Error('GameplayRuntime: applyQuestResult requires an active transaction')
    for (const change of result.changes) {
      tx.questChanges.push(change)
      this.emitQuestChange(change)
    }
    for (const effect of result.effects) tx.tasks.push({ kind: 'effect', effect, source: 'quest' })
  }

  private emitQuestChange(change: QuestChange): void {
    switch (change.kind) {
      case 'started':
        this.emit('quest.started', { questId: change.questId })
        break
      case 'objective': {
        const value = change.value ?? 0
        const target = change.target ?? 0
        this.emit('quest.objective', {
          questId: change.questId,
          objectiveId: change.objectiveId ?? '',
          value,
          target,
          completed: value >= target,
        })
        break
      }
      case 'stage':
        this.emit('quest.stage', { questId: change.questId, from: change.from ?? 0, to: change.to ?? 0 })
        break
      case 'completed':
        this.emit('quest.completed', { questId: change.questId })
        break
    }
  }

  /** Nested effect application used by DialogueRunner inside our transaction. */
  private applyEffectsInTx(effects: readonly Effect[], source: string): EffectReport {
    const tx = this.tx
    if (!tx) throw new Error('GameplayRuntime: internal applyEffects requires an active transaction')
    const appliedFrom = tx.applied.length
    const changesFrom = tx.questChanges.length
    this.enqueueEffects(effects, source)
    this.drainTx()
    return {
      ok: true,
      applied: tx.applied.slice(appliedFrom),
      questChanges: tx.questChanges.slice(changesFrom),
    }
  }

  private notifyInTx(event: ObjectiveEvent): EffectReport {
    const tx = this.tx
    if (!tx) throw new Error('GameplayRuntime: internal notify requires an active transaction')
    const appliedFrom = tx.applied.length
    const changesFrom = tx.questChanges.length
    tx.tasks.push({ kind: 'objective', event, source: 'notify' })
    this.drainTx()
    return {
      ok: true,
      applied: tx.applied.slice(appliedFrom),
      questChanges: tx.questChanges.slice(changesFrom),
    }
  }

  private createDialogueHost(): DialogueHost {
    return {
      state: this.state,
      context: () => this.context(),
      applyEffects: (effects, source) => this.applyEffectsInTx(effects, source ?? 'dialogue'),
      notify: (event) => this.notifyInTx(event),
      emit: this.emit,
    }
  }

  // -------------------------------------------------------------------------
  // Single-effect execution (runs inside a transaction)
  // -------------------------------------------------------------------------

  private pushApplied(effect: Effect, changed: boolean): void {
    const tx = this.tx
    if (!tx) throw new Error('GameplayRuntime: applied effect outside a transaction')
    tx.applied.push({ effect, changed })
  }

  private applyEffectTx(effect: Effect, source: string): void {
    switch (effect.type) {
      case 'setFlag': {
        const value = effect.value ?? true
        const changed = (this.state.flags[effect.id] === true) !== value
        if (changed) {
          this.state.flags[effect.id] = value
          this.emit('flag.changed', { id: effect.id, value })
        }
        this.pushApplied(effect, changed)
        break
      }
      case 'giveItem': {
        const count = effect.count ?? 1
        const before = this.state.inventory[effect.id] ?? 0
        const after = before + count
        this.state.inventory[effect.id] = after
        this.emit('item.changed', { id: effect.id, count: after, delta: count })
        this.pushApplied(effect, true)
        // "快照式收集" is event-driven: every grant is one collect notification.
        this.enqueueObjective({ kind: 'collect', target: effect.id, count }, source)
        break
      }
      case 'takeItem': {
        const count = effect.count ?? 1
        const before = this.state.inventory[effect.id] ?? 0
        if (before < count) {
          throw new Error(
            source + ': takeItem "' + effect.id + '" needs ' + count + ' but only ' + before + ' held (transaction rolled back)',
          )
        }
        const after = before - count
        if (after === 0) delete this.state.inventory[effect.id]
        else this.state.inventory[effect.id] = after
        this.emit('item.changed', { id: effect.id, count: after, delta: -count })
        this.pushApplied(effect, true)
        break
      }
      case 'addCounter': {
        const delta = effect.count ?? 1
        const before = this.state.counters[effect.id] ?? 0
        const after = before + delta
        this.state.counters[effect.id] = after
        if (after !== before) this.emit('counter.changed', { id: effect.id, value: after })
        this.pushApplied(effect, after !== before)
        break
      }
      case 'setCounter': {
        const before = this.state.counters[effect.id] ?? 0
        const changed = before !== effect.value
        this.state.counters[effect.id] = effect.value
        if (changed) this.emit('counter.changed', { id: effect.id, value: effect.value })
        this.pushApplied(effect, changed)
        break
      }
      case 'unlockCodex': {
        this.pushApplied(effect, this.inventory.unlockCodex(effect.id))
        break
      }
      case 'addStamp': {
        this.pushApplied(effect, this.inventory.addStamp(effect.id))
        break
      }
      case 'markTalked': {
        this.pushApplied(effect, this.inventory.markTalked(effect.id))
        break
      }
      case 'openShop': {
        this.pushApplied(effect, this.inventory.openShop(effect.id))
        break
      }
      case 'startQuest': {
        const result = this.quests.start(effect.questId)
        this.applyQuestResult(result)
        this.pushApplied(effect, result.changes.length > 0)
        break
      }
      case 'advanceStage': {
        const result = this.quests.advanceStage(effect.questId, effect.to)
        this.applyQuestResult(result)
        this.pushApplied(effect, result.changes.length > 0)
        break
      }
      case 'setObjective': {
        const result = this.quests.setObjective(effect.questId, effect.objectiveId, effect.value ?? 1)
        this.applyQuestResult(result)
        this.pushApplied(effect, result.changes.length > 0)
        break
      }
      case 'completeQuest': {
        const result = this.quests.completeQuest(effect.questId)
        this.applyQuestResult(result)
        this.pushApplied(effect, result.changes.length > 0)
        break
      }
    }
  }
}