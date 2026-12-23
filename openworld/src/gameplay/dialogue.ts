/**
 * Node-based dialogue runner - data only, no DOM, no timers.
 *
 * DialogueDef { id, start, nodes[], npc?, onEnd? }
 * DialogueNode { id, speaker?, text, textKey?, voice?, conditions?, fallback?,
 *                effects?, next?, choices?[] }
 * DialogueChoice { id, text, textKey?, conditions?, effects?, next?, hint? }
 *
 * Semantics:
 * - Entering a node applies its effects first, then makes it the current node.
 * - A node whose conditions fail goes to node.fallback, or ends the dialogue
 *   (completed) when no fallback is declared.
 * - A choice is selectable only when its conditions pass. Choosing applies its
 *   effects, then goes to choice.next, or ends the dialogue when next is absent.
 * - advance() walks node.next only; it is rejected while the node offers choices.
 * - On natural completion: def.onEnd effects, then markTalked(def.npc), then a
 *   { kind: 'talk', target: npc } objective event (auto-progresses talk quests).
 * - cancel() (player pressed Esc) does NOT run onEnd and does NOT mark the NPC
 *   as talked; effects already committed by earlier choices stay committed.
 *
 * The host supplies state/context/effects/notify/emit. GameplayRuntime hosts
 * this runner inside its transaction, so a failing effect rolls the whole
 * choice/advance back (state + dialogue cursor).
 */

import { evaluateConditions } from './conditions.ts'
import type { Condition, ConditionContext, Effect, EffectReport } from './conditions.ts'
import type { GameplayState } from './state.ts'
import type { GameplayEmit } from './events.ts'
import type { ObjectiveEvent } from './quests.ts'

export interface DialogueChoice {
  id: string
  text: string
  textKey?: string
  conditions?: readonly Condition[]
  effects?: readonly Effect[]
  /** Next node id. Omit to end the dialogue after this choice. */
  next?: string
  /** Short line explaining why the choice is locked. */
  hint?: string
}

export interface DialogueNode {
  id: string
  speaker?: string
  text: string
  textKey?: string
  voice?: string
  /** Gate on entering this node; failure follows fallback or ends the dialogue. */
  conditions?: readonly Condition[]
  fallback?: string
  effects?: readonly Effect[]
  next?: string
  choices?: readonly DialogueChoice[]
}

export interface DialogueDef {
  id: string
  start: string
  nodes: readonly DialogueNode[]
  /** NPC this dialogue belongs to; marked talked + talk objective on natural end. */
  npc?: string
  /** Effects applied on natural completion only (not on cancel). */
  onEnd?: readonly Effect[]
}

export interface DialogueChoiceView {
  id: string
  text: string
  textKey?: string
  available: boolean
  hint?: string
}

export interface DialogueView {
  dialogueId: string
  nodeId: string
  speaker?: string
  text: string
  textKey?: string
  voice?: string
  choices: DialogueChoiceView[]
  /** True when advance() is accepted (no choices on this node). */
  canAdvance: boolean
}

export interface DialogueStartResult {
  ok: boolean
  dialogueId: string
  error?: string
  view?: DialogueView | null
  ended?: boolean
}

export interface DialogueOpResult {
  ok: boolean
  error?: string
  ended?: boolean
  view?: DialogueView | null
}

export interface DialogueCursor {
  dialogueId: string
  nodeId: string
}

/** Host contract implemented by GameplayRuntime; also easy to fake in unit tests. */
export interface DialogueHost {
  readonly state: GameplayState
  context(): ConditionContext
  applyEffects(effects: readonly Effect[], source?: string): EffectReport
  notify(event: ObjectiveEvent): unknown
  emit: GameplayEmit
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export class DialogueRunner {
  private readonly defs = new Map<string, DialogueDef>()
  private readonly host: DialogueHost
  private current: DialogueCursor | null = null
  private visited: string[] = []

  constructor(dialogueDefs: readonly DialogueDef[], host: DialogueHost) {
    this.host = host
    for (const def of dialogueDefs) {
      if (this.defs.has(def.id)) throw new Error('DialogueRunner: duplicate dialogue id ' + def.id)
      this.defs.set(def.id, def)
    }
  }

  get activeDialogueId(): string | null {
    return this.current?.dialogueId ?? null
  }

  get visitedNodes(): readonly string[] {
    return [...this.visited]
  }

  getDef(dialogueId: string): DialogueDef | undefined {
    return this.defs.get(dialogueId)
  }

  listDefs(): DialogueDef[] {
    return [...this.defs.values()]
  }

  /** Read-only snapshot for the dialogue UI; null when no dialogue is active. */
  view(): DialogueView | null {
    if (!this.current) return null
    const def = this.defs.get(this.current.dialogueId)
    if (!def) return null
    const node = this.findNode(def, this.current.nodeId)
    if (!node) return null
    const choices: DialogueChoiceView[] = (node.choices ?? []).map((choice) => ({
      id: choice.id,
      text: choice.text,
      ...(choice.textKey !== undefined ? { textKey: choice.textKey } : {}),
      available: evaluateConditions(choice.conditions, this.host.context()),
      ...(choice.hint !== undefined ? { hint: choice.hint } : {}),
    }))
    return {
      dialogueId: def.id,
      nodeId: node.id,
      ...(node.speaker !== undefined ? { speaker: node.speaker } : {}),
      text: node.text,
      ...(node.textKey !== undefined ? { textKey: node.textKey } : {}),
      ...(node.voice !== undefined ? { voice: node.voice } : {}),
      choices,
      canAdvance: choices.length === 0,
    }
  }

  start(dialogueId: string): DialogueStartResult {
    if (this.current) return { ok: false, dialogueId, error: 'dialogue already active: ' + this.current.dialogueId }
    const def = this.defs.get(dialogueId)
    if (!def) return { ok: false, dialogueId, error: 'unknown dialogue: ' + dialogueId }
    this.visited = []
    const result = this.goTo(def, def.start, true)
    if (!result.ok) return { ok: false, dialogueId, error: result.error }
    return { ok: true, dialogueId, view: result.view ?? null, ended: result.ended === true }
  }

  choose(choiceId: string): DialogueOpResult {
    if (!this.current) return { ok: false, error: 'no active dialogue' }
    const def = this.defs.get(this.current.dialogueId)
    if (!def) return { ok: false, error: 'missing dialogue definition: ' + this.current.dialogueId }
    const node = this.findNode(def, this.current.nodeId)
    if (!node) return { ok: false, error: 'missing dialogue node: ' + this.current.nodeId }
    const choice = node.choices?.find((entry) => entry.id === choiceId)
    if (!choice) return { ok: false, error: 'unknown choice: ' + choiceId }
    if (!evaluateConditions(choice.conditions, this.host.context())) {
      return { ok: false, error: 'choice unavailable: ' + choiceId }
    }
    if (choice.effects && choice.effects.length > 0) {
      const applied = this.applyEffects(choice.effects, 'dialogue:' + def.id + ':' + node.id + ':choice:' + choiceId)
      if (!applied.ok) return { ok: false, error: applied.error }
    }
    this.host.emit('dialogue.choice', { dialogueId: def.id, nodeId: node.id, choiceId })
    if (choice.next !== undefined) return this.goTo(def, choice.next)
    return this.finish(def.id, 'completed')
  }

  advance(): DialogueOpResult {
    if (!this.current) return { ok: false, error: 'no active dialogue' }
    const def = this.defs.get(this.current.dialogueId)
    if (!def) return { ok: false, error: 'missing dialogue definition: ' + this.current.dialogueId }
    const node = this.findNode(def, this.current.nodeId)
    if (!node) return { ok: false, error: 'missing dialogue node: ' + this.current.nodeId }
    if (node.choices && node.choices.length > 0) return { ok: false, error: 'choices_required' }
    if (node.next !== undefined) return this.goTo(def, node.next)
    return this.finish(def.id, 'completed')
  }

  /** Player pressed Esc: leave the dialogue without onEnd / talk objective. */
  cancel(): DialogueOpResult {
    if (!this.current) return { ok: false, error: 'no active dialogue' }
    return this.finish(this.current.dialogueId, 'cancelled')
  }

  // --- rollback support (used by GameplayRuntime.withTx) --------------------

  cursor(): DialogueCursor | null {
    return this.current ? { ...this.current } : null
  }

  restoreCursor(cursor: DialogueCursor | null): void {
    this.current = cursor ? { ...cursor } : null
  }

  /** GA-10: snapshot of the diagnostic visited list (taken with cursor() in withTx). */
  visitedSnapshot(): string[] {
    return [...this.visited]
  }

  restoreVisited(visited: readonly string[]): void {
    this.visited = [...visited]
  }

  // --- internals -------------------------------------------------------------

  private findNode(def: DialogueDef, nodeId: string): DialogueNode | undefined {
    return def.nodes.find((node) => node.id === nodeId)
  }

  private applyEffects(effects: readonly Effect[], source: string): { ok: boolean; error?: string } {
    try {
      const report = this.host.applyEffects(effects, source)
      if (!report.ok) return { ok: false, error: report.error ?? 'dialogue effect failed' }
      return { ok: true }
    } catch (error) {
      return { ok: false, error: messageOf(error) }
    }
  }

  /** Enter a node (handling conditions/fallback/effects) and emit node events. */
  private goTo(def: DialogueDef, startNodeId: string, isStart = false): DialogueOpResult {
    let nodeId = startNodeId
    const seen = new Set<string>()
    for (let hop = 0; hop <= def.nodes.length; hop++) {
      if (seen.has(nodeId)) return { ok: false, error: 'dialogue fallback loop at node: ' + nodeId }
      seen.add(nodeId)
      const node = this.findNode(def, nodeId)
      if (!node) return { ok: false, error: 'unknown dialogue node: ' + def.id + '/' + nodeId }

      if (node.conditions && !evaluateConditions(node.conditions, this.host.context())) {
        if (node.fallback !== undefined) {
          nodeId = node.fallback
          continue
        }
        return this.finish(def.id, 'completed')
      }

      if (node.effects && node.effects.length > 0) {
        const applied = this.applyEffects(node.effects, 'dialogue:' + def.id + ':' + node.id)
        if (!applied.ok) return { ok: false, error: applied.error }
      }

      this.current = { dialogueId: def.id, nodeId: node.id }
      this.visited.push(node.id)
      if (isStart) this.host.emit('dialogue.started', { dialogueId: def.id, nodeId: node.id })
      this.host.emit('dialogue.node', {
        dialogueId: def.id,
        nodeId: node.id,
        ...(node.speaker !== undefined ? { speaker: node.speaker } : {}),
      })
      return { ok: true, view: this.view(), ended: false }
    }
    return { ok: false, error: 'dialogue fallback depth exceeded: ' + def.id }
  }

  private finish(dialogueId: string, reason: 'completed' | 'cancelled'): DialogueOpResult {
    const def = this.defs.get(dialogueId)
    if (!def) {
      this.current = null
      return { ok: true, ended: true, view: null }
    }
    if (reason === 'completed') {
      const effects: Effect[] = [...(def.onEnd ?? [])]
      if (def.npc !== undefined) effects.push({ type: 'markTalked', id: def.npc })
      if (effects.length > 0) {
        const applied = this.applyEffects(effects, 'dialogue:' + dialogueId + ':end')
        if (!applied.ok) return { ok: false, error: applied.error }
      }
      this.current = null
      if (def.npc !== undefined) {
        try {
          const outcome: unknown = this.host.notify({ kind: 'talk', target: def.npc })
          if (outcome && typeof outcome === 'object' && 'ok' in outcome && (outcome as { ok: boolean }).ok === false) {
            const message = (outcome as { error?: string }).error ?? 'talk objective notification failed'
            return { ok: false, error: message }
          }
        } catch (error) {
          return { ok: false, error: messageOf(error) }
        }
      }
      this.host.emit('dialogue.ended', { dialogueId, reason: 'completed' })
      return { ok: true, ended: true, view: null }
    }

    this.current = null
    this.host.emit('dialogue.ended', { dialogueId, reason: 'cancelled' })
    return { ok: true, ended: true, view: null }
  }
}