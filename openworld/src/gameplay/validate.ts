/**
 * Static validation for gameplay content tables (data only, no runtime).
 *
 * validateGameplayContent() checks shape + duplicate ids + dangling references
 * across items / stamps / codex / quests / dialogues / interactions. It returns
 * a list of human-readable errors (empty means valid). GameplayRuntime calls it
 * in the constructor and throws GameplayContentError on any error, so broken
 * content fails fast at content load instead of at first interaction.
 */

import { validateConditions, validateEffect } from './conditions.ts'
import type { ItemDef, StampDef, CodexEntryDef } from './inventory.ts'
import { OBJECTIVE_KINDS } from './quests.ts'
import type { QuestDef } from './quests.ts'
import type { DialogueDef } from './dialogue.ts'
import { INTERACTION_KINDS } from './interaction.ts'
import type { InteractionDef } from './interaction.ts'

export interface GameplayContent {
  items?: readonly ItemDef[]
  stamps?: readonly StampDef[]
  codex?: readonly CodexEntryDef[]
  quests?: readonly QuestDef[]
  dialogues?: readonly DialogueDef[]
  interactions?: readonly InteractionDef[]
  /**
   * C slice (task-62): optional reach regions on the route arc-length s axis.
   * The app layer reports { kind: 'reach', target: region.id } when the player
   * enters a region (the runtime itself never reads positions). Optional so
   * existing content tables (and their tests) stay valid unchanged.
   */
  regions?: readonly ReachRegion[]
}

/**
 * A reachable place on the route arc-length axis. Purely data: the app
 * compares the player's current s against [s - radiusM, s + radiusM] and
 * notifies the runtime with { kind: 'reach', target: id } on entry.
 */
export interface ReachRegion {
  id: string
  label?: string
  /** Route arc-length (m) of the region centre. */
  s: number
  /** Entry radius (m) around s; positive, finite. */
  radiusM: number
}

export class GameplayContentError extends Error {
  readonly errors: string[]
  constructor(errors: string[]) {
    super('Invalid gameplay content (' + errors.length + ' errors):\n' + errors.join('\n'))
    this.name = 'GameplayContentError'
    this.errors = errors
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function isNonNegativeInt(value: unknown): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

interface ContentIds {
  items: Set<string>
  stamps: Set<string>
  codex: Set<string>
  quests: Set<string>
  questStageCounts: Map<string, number>
  objectives: Map<string, Set<string>>
  dialogues: Set<string>
  interactions: Set<string>
}

/**
 * Validate a gameplay content document. Accepts untrusted JSON on purpose;
 * callers cast to GameplayContent after the result is empty.
 */
export function validateGameplayContent(content: unknown): string[] {
  const errors: string[] = []
  if (!isRecord(content)) return ['content: must be an object']

  const TOP_LEVEL = new Set(['items', 'stamps', 'codex', 'quests', 'dialogues', 'interactions', 'regions', '$comment', '$schema'])
  for (const key of Object.keys(content)) {
    if (!TOP_LEVEL.has(key)) errors.push('content: unknown top-level field ' + JSON.stringify(key))
  }

  const ids: ContentIds = {
    items: new Set(),
    stamps: new Set(),
    codex: new Set(),
    quests: new Set(),
    questStageCounts: new Map(),
    objectives: new Map(),
    dialogues: new Set(),
    interactions: new Set(),
  }

  const list = (value: unknown, path: string): unknown[] => {
    if (value === undefined) return []
    if (!Array.isArray(value)) {
      errors.push(path + ': must be an array')
      return []
    }
    return value
  }

  const claimId = (raw: Record<string, unknown>, path: string, pool: Set<string>, label: string): string | null => {
    const id = raw.id
    if (!isNonEmptyString(id)) {
      errors.push(path + '.id: must be a non-empty string')
      return null
    }
    if (pool.has(id)) {
      errors.push(path + ': duplicate ' + label + ' id "' + id + '"')
      return null
    }
    pool.add(id)
    return id
  }

  // --- codex / items / stamps (ids first; content checks after) --------------

  const codexList = list(content.codex, 'codex')
  codexList.forEach((raw, index) => {
    const path = 'codex[' + index + ']'
    if (!isRecord(raw)) return void errors.push(path + ': must be an object')
    claimId(raw, path, ids.codex, 'codex')
    if (!isNonEmptyString(raw.name)) errors.push(path + '.name: must be a non-empty string')
    if (raw.description !== undefined && typeof raw.description !== 'string') errors.push(path + '.description: must be a string')
    if (raw.category !== undefined && typeof raw.category !== 'string') errors.push(path + '.category: must be a string')
  })

  const itemList = list(content.items, 'items')
  itemList.forEach((raw, index) => {
    const path = 'items[' + index + ']'
    if (!isRecord(raw)) return void errors.push(path + ': must be an object')
    claimId(raw, path, ids.items, 'item')
    if (!isNonEmptyString(raw.name)) errors.push(path + '.name: must be a non-empty string')
    if (raw.description !== undefined && typeof raw.description !== 'string') errors.push(path + '.description: must be a string')
    if (raw.category !== undefined && typeof raw.category !== 'string') errors.push(path + '.category: must be a string')
    if (raw.price !== undefined && !(typeof raw.price === 'number' && Number.isFinite(raw.price) && raw.price >= 0)) {
      errors.push(path + '.price: must be a finite number >= 0')
    }
    if (raw.stackLimit !== undefined && !(typeof raw.stackLimit === 'number' && Number.isInteger(raw.stackLimit) && raw.stackLimit >= 1)) {
      errors.push(path + '.stackLimit: must be an integer >= 1')
    }
  })

  const stampList = list(content.stamps, 'stamps')
  stampList.forEach((raw, index) => {
    const path = 'stamps[' + index + ']'
    if (!isRecord(raw)) return void errors.push(path + ': must be an object')
    claimId(raw, path, ids.stamps, 'stamp')
    if (!isNonEmptyString(raw.name)) errors.push(path + '.name: must be a non-empty string')
    if (raw.description !== undefined && typeof raw.description !== 'string') errors.push(path + '.description: must be a string')
    if (raw.stationId !== undefined && typeof raw.stationId !== 'string') errors.push(path + '.stationId: must be a string')
    if (raw.s !== undefined && !(typeof raw.s === 'number' && Number.isFinite(raw.s))) errors.push(path + '.s: must be a finite number')
    if (raw.codexId !== undefined) {
      if (!isNonEmptyString(raw.codexId)) errors.push(path + '.codexId: must be a non-empty string')
      else if (!ids.codex.has(raw.codexId)) errors.push(path + '.codexId: unknown codex "' + raw.codexId + '"')
    }
  })

  // --- conditions / effects reference checks ---------------------------------

  const checkConditionRefs = (condition: unknown, path: string): void => {
    if (!isRecord(condition)) return
    const type = condition.type
    if (type === 'all' || type === 'any') {
      if (Array.isArray(condition.of)) condition.of.forEach((entry, i) => checkConditionRefs(entry, path + '.of[' + i + ']'))
      return
    }
    if (type === 'not') return void checkConditionRefs(condition.of, path + '.of')
    if (type === 'item' && isNonEmptyString(condition.id) && !ids.items.has(condition.id)) {
      errors.push(path + ': condition references unknown item "' + condition.id + '"')
    }
    if (type === 'stamp' && isNonEmptyString(condition.id) && !ids.stamps.has(condition.id)) {
      errors.push(path + ': condition references unknown stamp "' + condition.id + '"')
    }
    if (type === 'codex' && isNonEmptyString(condition.id) && !ids.codex.has(condition.id)) {
      errors.push(path + ': condition references unknown codex "' + condition.id + '"')
    }
    if (type === 'quest' && isNonEmptyString(condition.questId)) {
      if (!ids.quests.has(condition.questId)) {
        errors.push(path + ': condition references unknown quest "' + condition.questId + '"')
      } else {
        const count = ids.questStageCounts.get(condition.questId) ?? 0
        for (const field of ['stage', 'minStage', 'maxStage'] as const) {
          const value = condition[field]
          if (isNonNegativeInt(value) && (value as number) >= count) {
            errors.push(path + '.' + field + ': stage ' + String(value) + ' is out of range for quest "' + condition.questId + '" (' + count + ' stages)')
          }
        }
      }
    }
    if (type === 'objective' && isNonEmptyString(condition.questId)) {
      if (!ids.quests.has(condition.questId)) {
        errors.push(path + ': condition references unknown quest "' + condition.questId + '"')
      } else if (isNonEmptyString(condition.objectiveId) && !ids.objectives.get(condition.questId)?.has(condition.objectiveId)) {
        errors.push(path + ': condition references unknown objective "' + condition.questId + '/' + condition.objectiveId + '"')
      }
    }
  }

  const checkEffectRefs = (effect: unknown, path: string): void => {
    if (!isRecord(effect)) return
    const type = effect.type
    if ((type === 'giveItem' || type === 'takeItem') && isNonEmptyString(effect.id) && !ids.items.has(effect.id)) {
      errors.push(path + ': effect references unknown item "' + effect.id + '"')
    }
    if (type === 'unlockCodex' && isNonEmptyString(effect.id) && !ids.codex.has(effect.id)) {
      errors.push(path + ': effect references unknown codex "' + effect.id + '"')
    }
    if (type === 'addStamp' && isNonEmptyString(effect.id) && !ids.stamps.has(effect.id)) {
      errors.push(path + ': effect references unknown stamp "' + effect.id + '"')
    }
    if (type === 'startQuest' || type === 'advanceStage' || type === 'setObjective' || type === 'completeQuest') {
      if (isNonEmptyString(effect.questId) && !ids.quests.has(effect.questId)) {
        errors.push(path + ': effect references unknown quest "' + effect.questId + '"')
      } else if (type === 'setObjective' && isNonEmptyString(effect.questId) && isNonEmptyString(effect.objectiveId) && !ids.objectives.get(effect.questId)?.has(effect.objectiveId)) {
        errors.push(path + ': effect references unknown objective "' + effect.questId + '/' + effect.objectiveId + '"')
      }
    }
  }

  const checkConditionsForContent = (value: unknown, path: string): void => {
    if (value === undefined) return
    errors.push(...validateConditions(value, path))
    if (Array.isArray(value)) value.forEach((entry, i) => checkConditionRefs(entry, path + '[' + i + ']'))
  }

  const checkEffectsForContent = (value: unknown, path: string): void => {
    if (value === undefined) return
    if (!Array.isArray(value)) {
      errors.push(path + ': effects must be an array')
      return
    }
    value.forEach((entry, i) => {
      const entryPath = path + '[' + i + ']'
      errors.push(...validateEffect(entry, entryPath))
      checkEffectRefs(entry, entryPath)
    })
  }

  // --- quests ----------------------------------------------------------------

  const questList = list(content.quests, 'quests')
  // Pass 1: claim quest / stage / objective ids so forward references resolve.
  questList.forEach((raw, index) => {
    if (!isRecord(raw)) return
    const path = 'quests[' + index + ']'
    const id = raw.id
    if (!isNonEmptyString(id)) {
      errors.push(path + '.id: must be a non-empty string')
      return
    }
    if (ids.quests.has(id)) {
      errors.push(path + ': duplicate quest id "' + id + '"')
      return
    }
    ids.quests.add(id)
    if (Array.isArray(raw.stages)) ids.questStageCounts.set(id, raw.stages.length)
    const objectiveIds = new Set<string>()
    if (Array.isArray(raw.stages)) {
      for (const stage of raw.stages) {
        if (!isRecord(stage) || !Array.isArray(stage.objectives)) continue
        for (const objective of stage.objectives) {
          if (isRecord(objective) && isNonEmptyString(objective.id)) objectiveIds.add(objective.id)
        }
      }
    }
    ids.objectives.set(id, objectiveIds)
  })

  // Pass 2: full structural validation + effect reference checks.
  questList.forEach((raw, index) => {
    if (!isRecord(raw)) return void errors.push('quests[' + index + ']: must be an object')
    const path = 'quests[' + index + ']'
    if (!isNonEmptyString(raw.title)) errors.push(path + '.title: must be a non-empty string')
    for (const field of ['chapter', 'description'] as const) {
      if (raw[field] !== undefined && typeof raw[field] !== 'string') errors.push(path + '.' + field + ': must be a string')
    }
    if (raw.autoStart !== undefined && typeof raw.autoStart !== 'boolean') errors.push(path + '.autoStart: must be a boolean')
    checkEffectsForContent(raw.onStart, path + '.onStart')
    checkEffectsForContent(raw.onComplete, path + '.onComplete')

    if (!Array.isArray(raw.stages) || raw.stages.length === 0) {
      errors.push(path + '.stages: must be a non-empty array')
      return
    }
    const objectiveIds = new Set<string>()
    const stageIds = new Set<string>()
    raw.stages.forEach((stage, stageIndex) => {
      const stagePath = path + '.stages[' + stageIndex + ']'
      if (!isRecord(stage)) return void errors.push(stagePath + ': must be an object')
      if (!isNonEmptyString(stage.id)) errors.push(stagePath + '.id: must be a non-empty string')
      else if (stageIds.has(stage.id)) errors.push(stagePath + ': duplicate stage id "' + stage.id + '" in quest')
      else stageIds.add(stage.id)
      if (stage.title !== undefined && typeof stage.title !== 'string') errors.push(stagePath + '.title: must be a string')
      checkEffectsForContent(stage.onEnter, stagePath + '.onEnter')
      checkEffectsForContent(stage.onComplete, stagePath + '.onComplete')

      if (!Array.isArray(stage.objectives)) {
        errors.push(stagePath + '.objectives: must be an array')
        return
      }
      stage.objectives.forEach((objective, objectiveIndex) => {
        const objPath = stagePath + '.objectives[' + objectiveIndex + ']'
        if (!isRecord(objective)) return void errors.push(objPath + ': must be an object')
        if (!isNonEmptyString(objective.id)) errors.push(objPath + '.id: must be a non-empty string')
        else if (objectiveIds.has(objective.id)) errors.push(objPath + ': duplicate objective id "' + objective.id + '" in quest')
        else objectiveIds.add(objective.id)
        if (typeof objective.kind !== 'string' || !(OBJECTIVE_KINDS as readonly string[]).includes(objective.kind)) {
          errors.push(objPath + '.kind: must be one of ' + OBJECTIVE_KINDS.join('|'))
        }
        if (!isNonEmptyString(objective.target)) errors.push(objPath + '.target: must be a non-empty string')
        if (objective.count !== undefined && !(typeof objective.count === 'number' && Number.isInteger(objective.count) && objective.count >= 1)) {
          errors.push(objPath + '.count: must be an integer >= 1')
        }
        if (objective.optional !== undefined && typeof objective.optional !== 'boolean') errors.push(objPath + '.optional: must be a boolean')
        if (objective.description !== undefined && typeof objective.description !== 'string') errors.push(objPath + '.description: must be a string')
      })
    })
  })

  // --- dialogues -------------------------------------------------------------

  const dialogueList = list(content.dialogues, 'dialogues')
  const dialogueNodeIds = new Map<string, Set<string>>()
  dialogueList.forEach((raw, index) => {
    if (!isRecord(raw)) return void errors.push('dialogues[' + index + ']: must be an object')
    const path = 'dialogues[' + index + ']'
    const dialogueId = claimId(raw, path, ids.dialogues, 'dialogue')
    if (!isNonEmptyString(raw.start)) errors.push(path + '.start: must be a non-empty string')
    if (raw.npc !== undefined && typeof raw.npc !== 'string') errors.push(path + '.npc: must be a string')
    checkEffectsForContent(raw.onEnd, path + '.onEnd')

    if (!Array.isArray(raw.nodes) || raw.nodes.length === 0) {
      errors.push(path + '.nodes: must be a non-empty array')
      return
    }
    const nodeIds = new Set<string>()
    if (dialogueId) dialogueNodeIds.set(dialogueId, nodeIds)
    raw.nodes.forEach((node, nodeIndex) => {
      const nodePath = path + '.nodes[' + nodeIndex + ']'
      if (!isRecord(node)) return void errors.push(nodePath + ': must be an object')
      if (!isNonEmptyString(node.id)) errors.push(nodePath + '.id: must be a non-empty string')
      else if (nodeIds.has(node.id)) errors.push(nodePath + ': duplicate node id "' + node.id + '"')
      else nodeIds.add(node.id)
      if (typeof node.text !== 'string') errors.push(nodePath + '.text: must be a string')
      for (const field of ['speaker', 'textKey', 'voice', 'next', 'fallback'] as const) {
        if (node[field] !== undefined && typeof node[field] !== 'string') errors.push(nodePath + '.' + field + ': must be a string')
      }
      checkConditionsForContent(node.conditions, nodePath + '.conditions')
      checkEffectsForContent(node.effects, nodePath + '.effects')

      if (node.choices !== undefined) {
        if (!Array.isArray(node.choices)) {
          errors.push(nodePath + '.choices: must be an array')
        } else {
          if (node.choices.length > 0 && node.next !== undefined) {
            errors.push(nodePath + ': a node cannot have both next and choices')
          }
          const choiceIds = new Set<string>()
          node.choices.forEach((choice, choiceIndex) => {
            const choicePath = nodePath + '.choices[' + choiceIndex + ']'
            if (!isRecord(choice)) return void errors.push(choicePath + ': must be an object')
            if (!isNonEmptyString(choice.id)) errors.push(choicePath + '.id: must be a non-empty string')
            else if (choiceIds.has(choice.id)) errors.push(choicePath + ': duplicate choice id "' + choice.id + '" in node')
            else choiceIds.add(choice.id)
            if (typeof choice.text !== 'string') errors.push(choicePath + '.text: must be a string')
            for (const field of ['textKey', 'next', 'hint'] as const) {
              if (choice[field] !== undefined && typeof choice[field] !== 'string') errors.push(choicePath + '.' + field + ': must be a string')
            }
            checkConditionsForContent(choice.conditions, choicePath + '.conditions')
            checkEffectsForContent(choice.effects, choicePath + '.effects')
          })
        }
      }
    })
  })

  // dialogue graph references + reachability (second pass, ids are now known)
  dialogueList.forEach((raw, index) => {
    if (!isRecord(raw) || !Array.isArray(raw.nodes)) return
    const path = 'dialogues[' + index + ']'
    const nodeIds = new Set<string>()
    for (const node of raw.nodes) if (isRecord(node) && isNonEmptyString(node.id)) nodeIds.add(node.id)
    const edges = new Map<string, string[]>()
    for (const node of raw.nodes) {
      if (!isRecord(node) || !isNonEmptyString(node.id)) continue
      const nodePath = path + '.nodes["' + node.id + '"]'
      if (isNonEmptyString(raw.start) && !nodeIds.has(raw.start)) errors.push(path + '.start: unknown start node "' + raw.start + '"')
      const out: string[] = []
      for (const field of ['next', 'fallback'] as const) {
        const target = node[field]
        if (isNonEmptyString(target)) {
          if (!nodeIds.has(target)) errors.push(nodePath + '.' + field + ': unknown node "' + target + '"')
          else out.push(target)
        }
      }
      if (Array.isArray(node.choices)) {
        node.choices.forEach((choice, choiceIndex) => {
          if (isRecord(choice) && isNonEmptyString(choice.next)) {
            if (!nodeIds.has(choice.next)) errors.push(nodePath + '.choices[' + choiceIndex + '].next: unknown node "' + choice.next + '"')
            else out.push(choice.next)
          }
        })
      }
      edges.set(node.id, out)
    }
    if (isNonEmptyString(raw.start) && nodeIds.has(raw.start)) {
      const seen = new Set<string>([raw.start])
      const queue = [raw.start]
      while (queue.length > 0) {
        const id = queue.shift() as string
        for (const target of edges.get(id) ?? []) {
          if (!seen.has(target)) {
            seen.add(target)
            queue.push(target)
          }
        }
      }
      for (const nodeId of nodeIds) {
        if (!seen.has(nodeId)) errors.push(path + ': node "' + nodeId + '" is unreachable from start "' + raw.start + '"')
      }
    }
  })

  // --- interactions ----------------------------------------------------------

  const interactionList = list(content.interactions, 'interactions')
  interactionList.forEach((raw, index) => {
    if (!isRecord(raw)) return void errors.push('interactions[' + index + ']: must be an object')
    const path = 'interactions[' + index + ']'
    claimId(raw, path, ids.interactions, 'interaction')
    if (typeof raw.kind !== 'string' || !(INTERACTION_KINDS as readonly string[]).includes(raw.kind)) {
      errors.push(path + '.kind: must be one of ' + INTERACTION_KINDS.join('|'))
    }
    if (!isNonEmptyString(raw.label)) errors.push(path + '.label: must be a non-empty string')
    if (raw.prompt !== undefined && typeof raw.prompt !== 'string') errors.push(path + '.prompt: must be a string')
    if (raw.disabledHint !== undefined && typeof raw.disabledHint !== 'string') errors.push(path + '.disabledHint: must be a string')
    if (raw.s !== undefined && !(typeof raw.s === 'number' && Number.isFinite(raw.s))) errors.push(path + '.s: must be a finite number')
    if (raw.radiusM !== undefined && !(typeof raw.radiusM === 'number' && Number.isFinite(raw.radiusM) && raw.radiusM > 0)) {
      errors.push(path + '.radiusM: must be a finite number > 0')
    }
    if (raw.cooldownSec !== undefined && !(typeof raw.cooldownSec === 'number' && Number.isFinite(raw.cooldownSec) && raw.cooldownSec >= 0)) {
      errors.push(path + '.cooldownSec: must be a finite number >= 0')
    }
    if (raw.once !== undefined && typeof raw.once !== 'boolean') errors.push(path + '.once: must be a boolean')
    if (raw.dialogue !== undefined) {
      if (!isNonEmptyString(raw.dialogue)) errors.push(path + '.dialogue: must be a non-empty string')
      else if (!ids.dialogues.has(raw.dialogue)) errors.push(path + '.dialogue: unknown dialogue "' + raw.dialogue + '"')
    }
    checkConditionsForContent(raw.conditions, path + '.conditions')
    checkEffectsForContent(raw.effects, path + '.effects')
  })

  // --- reach regions (C slice, optional) -------------------------------------

  const regionList = list(content.regions, 'regions')
  const regionIds = new Set<string>()
  regionList.forEach((raw, index) => {
    if (!isRecord(raw)) return void errors.push('regions[' + index + ']: must be an object')
    const path = 'regions[' + index + ']'
    claimId(raw, path, regionIds, 'region')
    if (raw.label !== undefined && typeof raw.label !== 'string') errors.push(path + '.label: must be a string')
    if (typeof raw.s !== 'number' || !Number.isFinite(raw.s)) errors.push(path + '.s: must be a finite number')
    if (typeof raw.radiusM !== 'number' || !Number.isFinite(raw.radiusM) || raw.radiusM <= 0) {
      errors.push(path + '.radiusM: must be a finite number > 0')
    }
  })

  return errors
}
