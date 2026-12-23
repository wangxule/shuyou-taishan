/**
 * Condition + effect DSL for the C-stage gameplay core.
 *
 * Design constraint from docs/development-plan.md section 2.4:
 *   "条件 DSL 限定为 flags/持有物/任务阶段/时间/天气/已访谈，禁止任意脚本"
 * Every predicate is a plain JSON tag checked by a closed switch below; there
 * is no eval / Function / expression string / callback in the data path.
 * Allowed predicate families:
 *   flag / item / counter / stamp / codex / talked / quest / objective /
 *   time / weather, plus all / any / not combinators.
 *
 * Effects are also plain JSON tags and are applied by GameplayRuntime
 * (runtime.ts) transactionally; this file only owns the types and validators.
 */

import type { GameplayState, QuestStatus } from './state.ts'
import type { QuestChange } from './quests.ts'

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const
export type Season = (typeof SEASONS)[number]

export interface TimeContext {
  /** Minutes since local midnight, 0..1439. */
  minuteOfDay: number
  season?: Season
}

/** The only non-state input a condition may read. */
export interface ConditionContext {
  state: GameplayState
  time?: TimeContext
  weather?: string
}

export type QuestConditionStatus = QuestStatus | 'notStarted'

// ---------------------------------------------------------------------------
// Condition DSL
// ---------------------------------------------------------------------------

export type Condition =
  | { type: 'all'; of: readonly Condition[]; note?: string }
  | { type: 'any'; of: readonly Condition[]; note?: string }
  | { type: 'not'; of: Condition; note?: string }
  | { type: 'flag'; id: string; value?: boolean; note?: string }
  | { type: 'item'; id: string; min?: number; note?: string }
  | { type: 'counter'; id: string; min?: number; max?: number; note?: string }
  | { type: 'stamp'; id: string; note?: string }
  | { type: 'codex'; id: string; note?: string }
  | { type: 'talked'; id: string; note?: string }
  | {
      type: 'quest'
      questId: string
      status?: QuestConditionStatus
      stage?: number
      minStage?: number
      maxStage?: number
      note?: string
    }
  | { type: 'objective'; questId: string; objectiveId: string; min?: number; note?: string }
  | { type: 'time'; from?: string; to?: string; seasons?: readonly Season[]; note?: string }
  | { type: 'weather'; anyOf: readonly string[]; note?: string }

export const CONDITION_TYPES = [
  'all',
  'any',
  'not',
  'flag',
  'item',
  'counter',
  'stamp',
  'codex',
  'talked',
  'quest',
  'objective',
  'time',
  'weather',
] as const

const CONDITION_FIELDS: { [K in Condition['type']]: readonly string[] } = {
  all: ['of'],
  any: ['of'],
  not: ['of'],
  flag: ['id', 'value'],
  item: ['id', 'min'],
  counter: ['id', 'min', 'max'],
  stamp: ['id'],
  codex: ['id'],
  talked: ['id'],
  quest: ['questId', 'status', 'stage', 'minStage', 'maxStage'],
  objective: ['questId', 'objectiveId', 'min'],
  time: ['from', 'to', 'seasons'],
  weather: ['anyOf'],
}

const QUEST_CONDITION_STATUSES: readonly string[] = ['notStarted', 'active', 'completed', 'failed']

/** Parse "HH:MM" (24h clock) into minutes since midnight, or null when invalid. */
export function parseClockMinutes(value: unknown): number | null {
  if (typeof value !== 'string') return null
  const match = /^(\d{1,2}):(\d{2})$/.exec(value)
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null
  return hours * 60 + minutes
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function isInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value)
}

// ---------------------------------------------------------------------------
// Condition evaluation (closed switch - no scripting, no dynamic access)
// ---------------------------------------------------------------------------

export function evaluateCondition(condition: Condition, ctx: ConditionContext): boolean {
  const state = ctx.state
  switch (condition.type) {
    case 'all':
      return condition.of.every((entry) => evaluateCondition(entry, ctx))
    case 'any':
      return condition.of.some((entry) => evaluateCondition(entry, ctx))
    case 'not':
      return !evaluateCondition(condition.of, ctx)
    case 'flag': {
      const expected = condition.value ?? true
      return (state.flags[condition.id] === true) === expected
    }
    case 'item':
      return (state.inventory[condition.id] ?? 0) >= (condition.min ?? 1)
    case 'counter': {
      const value = state.counters[condition.id] ?? 0
      if (condition.min !== undefined && value < condition.min) return false
      if (condition.max !== undefined && value > condition.max) return false
      return true
    }
    case 'stamp':
      return state.stamps.includes(condition.id)
    case 'codex':
      return state.codex.includes(condition.id)
    case 'talked':
      return state.talked.includes(condition.id)
    case 'quest': {
      const quest = state.quests[condition.questId]
      const constrained =
        condition.status !== undefined ||
        condition.stage !== undefined ||
        condition.minStage !== undefined ||
        condition.maxStage !== undefined
      // Bare { type: 'quest', questId } means "the quest has been started".
      if (!constrained) return quest !== undefined
      const status: QuestConditionStatus = quest?.status ?? 'notStarted'
      if (condition.status !== undefined && condition.status !== status) return false
      if (condition.stage !== undefined) {
        if (!quest || quest.stage !== condition.stage) return false
      }
      if (condition.minStage !== undefined) {
        if (!quest || quest.stage < condition.minStage) return false
      }
      if (condition.maxStage !== undefined) {
        if (!quest || quest.stage > condition.maxStage) return false
      }
      return true
    }
    case 'objective': {
      const quest = state.quests[condition.questId]
      return (quest?.objectives[condition.objectiveId] ?? 0) >= (condition.min ?? 1)
    }
    case 'time': {
      const time = ctx.time
      if (!time || !Number.isFinite(time.minuteOfDay)) return false
      if (condition.seasons !== undefined && condition.seasons.length > 0) {
        if (time.season === undefined || !condition.seasons.includes(time.season)) return false
      }
      if (condition.from === undefined && condition.to === undefined) return true
      const from = condition.from === undefined ? 0 : parseClockMinutes(condition.from)
      const to = condition.to === undefined ? 1440 : parseClockMinutes(condition.to)
      if (from === null || to === null) return false
      const minute = Math.floor(time.minuteOfDay)
      if (from === to) return true // equal bounds mean "all day"
      if (from < to) return minute >= from && minute < to
      // Overnight window, e.g. 22:00 -> 04:00.
      return minute >= from || minute < to
    }
    case 'weather':
      return ctx.weather !== undefined && condition.anyOf.includes(ctx.weather)
    default:
      return false
  }
}

/** Evaluate an optional condition list. Empty/absent means "always allowed". */
export function evaluateConditions(
  conditions: readonly Condition[] | undefined | null,
  ctx: ConditionContext,
): boolean {
  if (!conditions || conditions.length === 0) return true
  for (const condition of conditions) if (!evaluateCondition(condition, ctx)) return false
  return true
}

// ---------------------------------------------------------------------------
// Condition validation
// ---------------------------------------------------------------------------

export function validateCondition(value: unknown, path = 'condition'): string[] {
  if (!isRecord(value)) return [path + ': condition must be an object']
  const type = value.type
  if (typeof type !== 'string' || !(CONDITION_TYPES as readonly string[]).includes(type)) {
    return [path + ': unknown condition type ' + JSON.stringify(type)]
  }
  const errors: string[] = []
  const fields = CONDITION_FIELDS[type as Condition['type']]
  const allowed = new Set<string>(['type', 'note', ...fields])
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(path + ': unknown field "' + key + '" for condition "' + type + '"')
  }

  switch (type) {
    case 'all':
    case 'any': {
      if (!Array.isArray(value.of)) errors.push(path + '.of: must be an array of conditions')
      else value.of.forEach((entry, index) => errors.push(...validateCondition(entry, path + '.of[' + index + ']')))
      break
    }
    case 'not': {
      if (!isRecord(value.of)) errors.push(path + '.of: must be a condition object')
      else errors.push(...validateCondition(value.of, path + '.of'))
      break
    }
    case 'flag': {
      if (!isNonEmptyString(value.id)) errors.push(path + '.id: must be a non-empty string')
      if (value.value !== undefined && typeof value.value !== 'boolean') errors.push(path + '.value: must be a boolean')
      break
    }
    case 'item': {
      if (!isNonEmptyString(value.id)) errors.push(path + '.id: must be a non-empty string')
      if (value.min !== undefined && !isNonNegativeInt(value.min)) errors.push(path + '.min: must be an integer >= 0')
      break
    }
    case 'counter': {
      if (!isNonEmptyString(value.id)) errors.push(path + '.id: must be a non-empty string')
      if (value.min !== undefined && !isInt(value.min)) errors.push(path + '.min: must be an integer')
      if (value.max !== undefined && !isInt(value.max)) errors.push(path + '.max: must be an integer')
      if (isInt(value.min) && isInt(value.max) && value.min > value.max) errors.push(path + ': min must be <= max')
      break
    }
    case 'stamp':
    case 'codex':
    case 'talked': {
      if (!isNonEmptyString(value.id)) errors.push(path + '.id: must be a non-empty string')
      break
    }
    case 'quest': {
      if (!isNonEmptyString(value.questId)) errors.push(path + '.questId: must be a non-empty string')
      if (value.status !== undefined && !QUEST_CONDITION_STATUSES.includes(value.status as string)) {
        errors.push(path + '.status: must be one of ' + QUEST_CONDITION_STATUSES.join('|'))
      }
      if (value.stage !== undefined && !isNonNegativeInt(value.stage)) errors.push(path + '.stage: must be an integer >= 0')
      if (value.minStage !== undefined && !isNonNegativeInt(value.minStage)) errors.push(path + '.minStage: must be an integer >= 0')
      if (value.maxStage !== undefined && !isNonNegativeInt(value.maxStage)) errors.push(path + '.maxStage: must be an integer >= 0')
      if (isNonNegativeInt(value.minStage) && isNonNegativeInt(value.maxStage) && value.minStage > value.maxStage) {
        errors.push(path + ': minStage must be <= maxStage')
      }
      break
    }
    case 'objective': {
      if (!isNonEmptyString(value.questId)) errors.push(path + '.questId: must be a non-empty string')
      if (!isNonEmptyString(value.objectiveId)) errors.push(path + '.objectiveId: must be a non-empty string')
      if (value.min !== undefined && !isNonNegativeInt(value.min)) errors.push(path + '.min: must be an integer >= 0')
      break
    }
    case 'time': {
      const hasWindow = value.from !== undefined || value.to !== undefined
      const hasSeasons = Array.isArray(value.seasons) && value.seasons.length > 0
      if (!hasWindow && !hasSeasons) errors.push(path + ': time condition needs from, to or seasons')
      if (value.from !== undefined && parseClockMinutes(value.from) === null) errors.push(path + '.from: expected HH:MM (00:00-23:59)')
      if (value.to !== undefined && parseClockMinutes(value.to) === null) errors.push(path + '.to: expected HH:MM (00:00-23:59)')
      if (value.seasons !== undefined) {
        if (!Array.isArray(value.seasons) || value.seasons.length === 0) errors.push(path + '.seasons: must be a non-empty array')
        else
          value.seasons.forEach((season, index) => {
            if (!(SEASONS as readonly unknown[]).includes(season)) {
              errors.push(path + '.seasons[' + index + ']: must be one of ' + SEASONS.join('|'))
            }
          })
      }
      break
    }
    case 'weather': {
      if (!Array.isArray(value.anyOf) || value.anyOf.length === 0) errors.push(path + '.anyOf: must be a non-empty array of weather ids')
      else
        value.anyOf.forEach((item, index) => {
          if (!isNonEmptyString(item)) errors.push(path + '.anyOf[' + index + ']: must be a non-empty string')
        })
      break
    }
    default:
      errors.push(path + ': unhandled condition type ' + String(type))
  }
  return errors
}

/** Validate an optional condition list (undefined/null = no conditions = valid). */
export function validateConditions(conditions: unknown, path = 'conditions'): string[] {
  if (conditions === undefined || conditions === null) return []
  if (!Array.isArray(conditions)) return [path + ': conditions must be an array']
  const errors: string[] = []
  conditions.forEach((entry, index) => errors.push(...validateCondition(entry, path + '[' + index + ']')))
  return errors
}

// ---------------------------------------------------------------------------
// Effect DSL
// ---------------------------------------------------------------------------

export type Effect =
  | { type: 'setFlag'; id: string; value?: boolean; note?: string }
  | { type: 'giveItem'; id: string; count?: number; note?: string }
  | { type: 'takeItem'; id: string; count?: number; note?: string }
  | { type: 'addCounter'; id: string; count?: number; note?: string }
  | { type: 'setCounter'; id: string; value: number; note?: string }
  | { type: 'unlockCodex'; id: string; note?: string }
  | { type: 'addStamp'; id: string; note?: string }
  | { type: 'markTalked'; id: string; note?: string }
  | { type: 'startQuest'; questId: string; note?: string }
  | { type: 'advanceStage'; questId: string; to?: number; note?: string }
  | { type: 'setObjective'; questId: string; objectiveId: string; value?: number; note?: string }
  | { type: 'completeQuest'; questId: string; note?: string }
  | { type: 'openShop'; id: string; note?: string }

export const EFFECT_TYPES = [
  'setFlag',
  'giveItem',
  'takeItem',
  'addCounter',
  'setCounter',
  'unlockCodex',
  'addStamp',
  'markTalked',
  'startQuest',
  'advanceStage',
  'setObjective',
  'completeQuest',
  'openShop',
] as const

const EFFECT_FIELDS: { [K in Effect['type']]: readonly string[] } = {
  setFlag: ['id', 'value'],
  giveItem: ['id', 'count'],
  takeItem: ['id', 'count'],
  addCounter: ['id', 'count'],
  setCounter: ['id', 'value'],
  unlockCodex: ['id'],
  addStamp: ['id'],
  markTalked: ['id'],
  startQuest: ['questId'],
  advanceStage: ['questId', 'to'],
  setObjective: ['questId', 'objectiveId', 'value'],
  completeQuest: ['questId'],
  openShop: ['id'],
}

export function validateEffect(value: unknown, path = 'effect'): string[] {
  if (!isRecord(value)) return [path + ': effect must be an object']
  const type = value.type
  if (typeof type !== 'string' || !(EFFECT_TYPES as readonly string[]).includes(type)) {
    return [path + ': unknown effect type ' + JSON.stringify(type)]
  }
  const errors: string[] = []
  const allowed = new Set<string>(['type', 'note', ...EFFECT_FIELDS[type as Effect['type']]])
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(path + ': unknown field "' + key + '" for effect "' + type + '"')
  }

  switch (type) {
    case 'setFlag': {
      if (!isNonEmptyString(value.id)) errors.push(path + '.id: must be a non-empty string')
      if (value.value !== undefined && typeof value.value !== 'boolean') errors.push(path + '.value: must be a boolean')
      break
    }
    case 'giveItem':
    case 'takeItem': {
      if (!isNonEmptyString(value.id)) errors.push(path + '.id: must be a non-empty string')
      if (value.count !== undefined && !(isInt(value.count) && value.count >= 1)) errors.push(path + '.count: must be an integer >= 1')
      break
    }
    case 'addCounter': {
      if (!isNonEmptyString(value.id)) errors.push(path + '.id: must be a non-empty string')
      if (value.count !== undefined && !isInt(value.count)) errors.push(path + '.count: must be an integer')
      break
    }
    case 'setCounter': {
      if (!isNonEmptyString(value.id)) errors.push(path + '.id: must be a non-empty string')
      if (!isInt(value.value)) errors.push(path + '.value: must be an integer')
      break
    }
    case 'unlockCodex':
    case 'addStamp':
    case 'markTalked':
    case 'openShop': {
      if (!isNonEmptyString(value.id)) errors.push(path + '.id: must be a non-empty string')
      break
    }
    case 'startQuest':
    case 'completeQuest': {
      if (!isNonEmptyString(value.questId)) errors.push(path + '.questId: must be a non-empty string')
      break
    }
    case 'advanceStage': {
      if (!isNonEmptyString(value.questId)) errors.push(path + '.questId: must be a non-empty string')
      if (value.to !== undefined && !isNonNegativeInt(value.to)) errors.push(path + '.to: must be an integer >= 0')
      break
    }
    case 'setObjective': {
      if (!isNonEmptyString(value.questId)) errors.push(path + '.questId: must be a non-empty string')
      if (!isNonEmptyString(value.objectiveId)) errors.push(path + '.objectiveId: must be a non-empty string')
      if (value.value !== undefined && !isNonNegativeInt(value.value)) errors.push(path + '.value: must be an integer >= 0')
      break
    }
    default:
      errors.push(path + ': unhandled effect type ' + String(type))
  }
  return errors
}

export function validateEffects(effects: unknown, path = 'effects'): string[] {
  if (effects === undefined || effects === null) return []
  if (!Array.isArray(effects)) return [path + ': effects must be an array']
  const errors: string[] = []
  effects.forEach((entry, index) => errors.push(...validateEffect(entry, path + '[' + index + ']')))
  return errors
}
// ---------------------------------------------------------------------------
// Effect application report (shared by GameplayRuntime and DialogueHost)
// ---------------------------------------------------------------------------

export interface AppliedEffect {
  effect: Effect
  /** false = the effect was a no-op (e.g. duplicate stamp, same flag value). */
  changed: boolean
}

export interface EffectReport {
  ok: boolean
  error?: string
  /** Every effect that was executed, in order, including queued quest follow-ups. */
  applied: AppliedEffect[]
  /** Quest changes caused by this call, in order. */
  questChanges: QuestChange[]
}
