/**
 * Quest state machine - pure data (QuestDef) + state (GameplayState.quests).
 *
 * Objective kinds are restricted to the six from the architecture proposal:
 *   reach | talk | interact | collect | photo | time
 *
 * Stages own their objectives (a stage is complete when every non-optional
 * objective in it reaches its target count). Objective ids are unique within a
 * quest, which keeps GameplayState.quests[id].objectives flat.
 *
 * This service NEVER applies effects itself: start/notify/setObjective/... return
 * the effects that follow (onStart / onEnter / onComplete / quest.onComplete)
 * plus structured changes. GameplayRuntime feeds those back into a transaction.
 * That keeps the state machine synchronously testable without a runtime.
 */

import type { GameplayState, QuestStatus } from './state.ts'
import type { Effect } from './conditions.ts'

export const OBJECTIVE_KINDS = ['reach', 'talk', 'interact', 'collect', 'photo', 'time'] as const
export type ObjectiveKind = (typeof OBJECTIVE_KINDS)[number]

export interface ObjectiveDef {
  /** Unique within the quest. */
  id: string
  kind: ObjectiveKind
  /** Meaning depends on kind: station/place id, npc id, interaction id, item id, photo subject, time tag. */
  target: string
  /** Number of notifications required; default 1. */
  count?: number
  /** Optional objectives never block stage completion. */
  optional?: boolean
  description?: string
}

export interface QuestStageDef {
  id: string
  title?: string
  objectives: readonly ObjectiveDef[]
  /** Effects queued when this stage is entered (after quest.onStart for stage 0). */
  onEnter?: readonly Effect[]
  /** Effects queued when this stage is completed normally (or force-left via advanceStage). */
  onComplete?: readonly Effect[]
}

export interface QuestDef {
  id: string
  title: string
  chapter?: string
  description?: string
  stages: readonly QuestStageDef[]
  /** Effects queued when the quest becomes active (before stage 0 onEnter). */
  onStart?: readonly Effect[]
  /** Effects queued when the quest reaches completed. */
  onComplete?: readonly Effect[]
  /** GameplayRuntime.startAutoQuests() starts quests flagged true, in content order. */
  autoStart?: boolean
}

export interface ObjectiveEvent {
  kind: ObjectiveKind
  target: string
  /** Amount to add to matching objectives (default 1). */
  count?: number
}

export type QuestChangeKind = 'started' | 'objective' | 'stage' | 'completed'

export interface QuestChange {
  kind: QuestChangeKind
  questId: string
  objectiveId?: string
  from?: number
  to?: number
  value?: number
  target?: number
}

export interface QuestOpResult {
  ok: boolean
  error?: string
  changes: QuestChange[]
  /** Follow-up effects for the runtime to apply (never applied by this service). */
  effects: Effect[]
}

export interface ObjectiveProgress {
  id: string
  kind: ObjectiveKind
  target: string
  description?: string
  optional: boolean
  value: number
  targetCount: number
  done: boolean
}

function ok(): QuestOpResult {
  return { ok: true, changes: [], effects: [] }
}

function fail(error: string): QuestOpResult {
  return { ok: false, error, changes: [], effects: [] }
}

function targetOf(objective: ObjectiveDef): number {
  return objective.count ?? 1
}

export class QuestService {
  private readonly defs = new Map<string, QuestDef>()
  private readonly state: GameplayState

  constructor(questDefs: readonly QuestDef[], state: GameplayState) {
    this.state = state
    for (const def of questDefs) {
      if (this.defs.has(def.id)) throw new Error('QuestService: duplicate quest id ' + def.id)
      this.defs.set(def.id, def)
    }
  }

  getDef(questId: string): QuestDef | undefined {
    return this.defs.get(questId)
  }

  listDefs(): QuestDef[] {
    return [...this.defs.values()]
  }

  status(questId: string): QuestStatus | 'notStarted' {
    return this.state.quests[questId]?.status ?? 'notStarted'
  }

  getState(questId: string): Readonly<QuestStateView> | undefined {
    const quest = this.state.quests[questId]
    if (!quest) return undefined
    return { status: quest.status, stage: quest.stage, objectives: { ...quest.objectives } }
  }

  isActive(questId: string): boolean {
    return this.state.quests[questId]?.status === 'active'
  }

  isCompleted(questId: string): boolean {
    return this.state.quests[questId]?.status === 'completed'
  }

  progress(questId: string, objectiveId: string): number {
    return this.state.quests[questId]?.objectives[objectiveId] ?? 0
  }

  /** Read-only view of the ACTIVE stage's objectives, for a quest log UI. */
  currentObjectives(questId: string): ObjectiveProgress[] {
    const def = this.defs.get(questId)
    const quest = this.state.quests[questId]
    if (!def || !quest) return []
    const stage = def.stages[quest.stage]
    if (!stage) return []
    return stage.objectives.map((objective) => ({
      id: objective.id,
      kind: objective.kind,
      target: objective.target,
      description: objective.description,
      optional: objective.optional === true,
      value: quest.objectives[objective.id] ?? 0,
      targetCount: targetOf(objective),
      done: (quest.objectives[objective.id] ?? 0) >= targetOf(objective),
    }))
  }

  /** Start a quest. Idempotent: an existing quest state (active/completed/failed) is left untouched. */
  start(questId: string): QuestOpResult {
    const def = this.defs.get(questId)
    if (!def) return fail('unknown quest: ' + questId)
    if (this.state.quests[questId]) return ok()

    const objectives: Record<string, number> = {}
    for (const stage of def.stages) for (const objective of stage.objectives) objectives[objective.id] = 0
    this.state.quests[questId] = { status: 'active', stage: 0, objectives }

    const result = ok()
    result.changes.push({ kind: 'started', questId })
    for (const effect of def.onStart ?? []) result.effects.push(effect)
    for (const effect of def.stages[0]?.onEnter ?? []) result.effects.push(effect)
    this.settleInto(questId, result)
    return result
  }

  /**
   * Advance matching objectives of every active quest's current stage.
   * Progress is capped at the objective target and is idempotent after
   * completion. Stage transitions enqueue their onComplete/onEnter effects.
   */
  notify(event: ObjectiveEvent): QuestOpResult {
    const invalid = validateObjectiveEvent(event)
    if (invalid) return fail(invalid)
    const count = event.count ?? 1
    const result = ok()
    const touched: string[] = []

    for (const def of this.defs.values()) {
      const quest = this.state.quests[def.id]
      if (!quest || quest.status !== 'active') continue
      const stage = def.stages[quest.stage]
      if (!stage) continue
      let any = false
      for (const objective of stage.objectives) {
        if (objective.kind !== event.kind || objective.target !== event.target) continue
        const target = targetOf(objective)
        const before = quest.objectives[objective.id] ?? 0
        const after = Math.min(target, before + count)
        if (after === before) continue
        quest.objectives[objective.id] = after
        any = true
        result.changes.push({
          kind: 'objective',
          questId: def.id,
          objectiveId: objective.id,
          from: before,
          value: after,
          target,
        })
      }
      if (any) touched.push(def.id)
    }

    for (const questId of touched) this.settleInto(questId, result)
    return result
  }

  /**
   * Force the stage pointer forward. Fires the left stage's onComplete, then the
   * destination stage's onEnter; destination === stages.length completes the
   * quest (and fires quest.onComplete). Objectives of skipped stages are not
   * auto-completed. Use to for an explicit jump; default is the next stage.
   */
  advanceStage(questId: string, to?: number): QuestOpResult {
    const def = this.defs.get(questId)
    if (!def) return fail('unknown quest: ' + questId)
    const quest = this.state.quests[questId]
    if (!quest) return fail('quest not started: ' + questId)
    if (quest.status !== 'active') return fail('quest not active: ' + questId + ' (' + quest.status + ')')
    const target = to ?? quest.stage + 1
    if (!Number.isInteger(target) || target < 0) return fail('advanceStage: invalid target stage ' + String(to))
    if (target < quest.stage) return fail('advanceStage: cannot move stage backwards (' + quest.stage + ' -> ' + target + ')')
    if (target > def.stages.length) return fail('advanceStage: target ' + target + ' is beyond ' + def.stages.length + ' stages')
    if (target === quest.stage) return ok()

    const result = ok()
    for (const effect of def.stages[quest.stage]?.onComplete ?? []) result.effects.push(effect)
    if (target === def.stages.length) {
      quest.status = 'completed'
      result.changes.push({ kind: 'completed', questId })
      for (const effect of def.onComplete ?? []) result.effects.push(effect)
      return result
    }
    const from = quest.stage
    quest.stage = target
    result.changes.push({ kind: 'stage', questId, from, to: target })
    for (const effect of def.stages[target].onEnter ?? []) result.effects.push(effect)
    this.settleInto(questId, result)
    return result
  }

  /** Set an objective's progress absolutely (clamped to its target count). */
  setObjective(questId: string, objectiveId: string, value: number): QuestOpResult {
    const def = this.defs.get(questId)
    if (!def) return fail('unknown quest: ' + questId)
    const quest = this.state.quests[questId]
    if (!quest) return fail('quest not started: ' + questId)
    if (quest.status !== 'active') return fail('quest not active: ' + questId + ' (' + quest.status + ')')
    if (!Number.isInteger(value) || value < 0) return fail('setObjective: value must be an integer >= 0')
    const objective = findObjective(def, objectiveId)
    if (!objective) return fail('unknown objective: ' + questId + '/' + objectiveId)

    const target = targetOf(objective)
    const clamped = Math.min(value, target)
    const before = quest.objectives[objectiveId] ?? 0
    if (clamped === before) return ok()

    quest.objectives[objectiveId] = clamped
    const result = ok()
    result.changes.push({
      kind: 'objective',
      questId,
      objectiveId,
      from: before,
      value: clamped,
      target,
    })
    this.settleInto(questId, result)
    return result
  }

  /**
   * Hard override: mark the quest completed and queue only quest.onComplete.
   * Per-stage hooks are NOT fired (use advanceStage for an authored skip).
   * A missing quest state is initialised so scripted one-shot completion works;
   * an already-completed quest is a no-op.
   */
  completeQuest(questId: string): QuestOpResult {
    const def = this.defs.get(questId)
    if (!def) return fail('unknown quest: ' + questId)
    const quest = this.state.quests[questId]
    if (quest?.status === 'completed') return ok()
    if (quest?.status === 'failed') return fail('quest has failed: ' + questId)

    const result = ok()
    if (!quest) {
      const objectives: Record<string, number> = {}
      for (const stage of def.stages) for (const objective of stage.objectives) objectives[objective.id] = 0
      this.state.quests[questId] = {
        status: 'completed',
        stage: Math.max(0, def.stages.length - 1),
        objectives,
      }
    } else {
      quest.status = 'completed'
    }
    result.changes.push({ kind: 'completed', questId })
    for (const effect of def.onComplete ?? []) result.effects.push(effect)
    return result
  }

  /** Complete stages whose required objectives are all done, following chains. */
  private settleInto(questId: string, result: QuestOpResult): void {
    const def = this.defs.get(questId)
    const quest = this.state.quests[questId]
    if (!def || !quest) return
    let guard = def.stages.length + 2
    while (quest.status === 'active' && guard-- > 0) {
      const stage = def.stages[quest.stage]
      if (!stage) return
      const complete = stage.objectives.every((objective) => {
        if (objective.optional === true) return true
        return (quest.objectives[objective.id] ?? 0) >= targetOf(objective)
      })
      if (!complete) return

      for (const effect of stage.onComplete ?? []) result.effects.push(effect)
      const nextStage = quest.stage + 1
      if (nextStage >= def.stages.length) {
        quest.status = 'completed'
        result.changes.push({ kind: 'completed', questId })
        for (const effect of def.onComplete ?? []) result.effects.push(effect)
        return
      }
      const from = quest.stage
      quest.stage = nextStage
      result.changes.push({ kind: 'stage', questId, from, to: nextStage })
      for (const effect of def.stages[nextStage].onEnter ?? []) result.effects.push(effect)
      // Loop again: a stage with no required objectives completes immediately.
    }
  }
}

/** Structural view returned by QuestService.getState (plain copy, safe to read). */
export interface QuestStateView {
  status: QuestStatus
  stage: number
  objectives: Record<string, number>
}

export function findObjective(def: QuestDef, objectiveId: string): ObjectiveDef | undefined {
  for (const stage of def.stages) {
    for (const objective of stage.objectives) if (objective.id === objectiveId) return objective
  }
  return undefined
}

/** Objective events are DATA, not calls: kind + target + optional count. */
export function validateObjectiveEvent(event: unknown): string | null {
  if (typeof event !== 'object' || event === null || Array.isArray(event)) return 'objective event must be an object'
  const e = event as Partial<ObjectiveEvent>
  if (typeof e.kind !== 'string' || !(OBJECTIVE_KINDS as readonly string[]).includes(e.kind)) {
    return 'unknown objective kind: ' + JSON.stringify(e.kind)
  }
  if (typeof e.target !== 'string' || e.target.length === 0) return 'objective event target must be a non-empty string'
  if (e.count !== undefined && (!Number.isInteger(e.count) || (e.count as number) < 1)) {
    return 'objective event count must be an integer >= 1'
  }
  return null
}