/**
 * Interaction definitions + prompt/cooldown gate.
 *
 * InteractionDef is the data for one interactable in the world (店门、摊位、石碑、
 * 香炉、印章台、NPC 对话). It carries: id, kind, display label, optional s/range,
 * conditions, effects, optional dialogue id, cooldown and one-shot flag.
 *
 * InteractionService owns the read-only prompt view and the two gate state
 * pieces that are not part of GameplayState:
 *   - cooldown: lastUsedAt map, clock = env.nowSec() (advanced by runtime.tick)
 *   - one-shot: persisted as reserved flag "interaction.used.<id>"
 * The actual use flow (conditions -> effects -> markUsed -> interact objective
 * -> dialogue) is orchestrated by GameplayRuntime.useInteraction so it stays
 * inside one transaction.
 */

import type { Condition, Effect } from './conditions.ts'
import type { GameplayState } from './state.ts'
import type { DialogueStartResult } from './dialogue.ts'

export const INTERACTION_KINDS = ['talk', 'inspect', 'use', 'enter', 'stamp', 'pickup', 'shop', 'photo'] as const
export type InteractionKind = (typeof INTERACTION_KINDS)[number]

export interface InteractionDef {
  id: string
  kind: InteractionKind
  /** Display name shown in the prompt (content-authored, e.g. a stamp stand name). */
  label: string
  /** Verb shown in the prompt, e.g. "询问". Defaults from kind. */
  prompt?: string
  /** Optional route arc-length (m) for proximity filtering by the caller. */
  s?: number
  /** Optional interaction radius (m); the core never applies it, the caller filters. */
  radiusM?: number
  conditions?: readonly Condition[]
  effects?: readonly Effect[]
  /** Dialogue started after a successful use (one dialogue per interaction). */
  dialogue?: string
  /** Seconds before the interaction can be used again (clock via runtime.tick). */
  cooldownSec?: number
  /** One-shot: after the first successful use it is permanently blocked. */
  once?: boolean
  /** Hint shown when blocked by conditions (data-authored). */
  disabledHint?: string
}

export type InteractionBlockReason = 'conditions' | 'cooldown' | 'used'

export interface InteractionGate {
  ok: boolean
  reason?: InteractionBlockReason | 'unknown'
  cooldownRemainingSec?: number
}

export interface InteractionPrompt {
  id: string
  kind: InteractionKind
  label: string
  prompt: string
  available: boolean
  reason?: InteractionBlockReason | 'unknown'
  cooldownRemainingSec?: number
  hint?: string
  s?: number
  radiusM?: number
}

export interface InteractionUseResult {
  ok: boolean
  interactionId: string
  reason?: InteractionBlockReason | 'unknown' | 'effects'
  error?: string
  cooldownRemainingSec?: number
  dialogue?: DialogueStartResult
}

export interface InteractionEnv {
  readonly state: GameplayState
  conditionsMet(conditions?: readonly Condition[]): boolean
  nowSec(): number
}

const DEFAULT_PROMPTS: Record<InteractionKind, string> = {
  talk: '交谈',
  inspect: '查看',
  use: '使用',
  enter: '进入',
  stamp: '盖章',
  pickup: '拾取',
  shop: '交易',
  photo: '拍照',
}

export class InteractionService {
  private readonly defs = new Map<string, InteractionDef>()
  private readonly lastUsedAt = new Map<string, number>()
  private readonly env: InteractionEnv

  constructor(defs: readonly InteractionDef[], env: InteractionEnv) {
    this.env = env
    for (const def of defs) {
      if (this.defs.has(def.id)) throw new Error('InteractionService: duplicate interaction id ' + def.id)
      this.defs.set(def.id, def)
    }
  }

  /** Reserved flag namespace for one-shot interactions (persisted in GameplayState.flags). */
  static usedFlag(id: string): string {
    return 'interaction.used.' + id
  }

  list(): InteractionDef[] {
    return [...this.defs.values()]
  }

  get(id: string): InteractionDef | undefined {
    return this.defs.get(id)
  }

  isUsed(id: string): boolean {
    return this.env.state.flags[InteractionService.usedFlag(id)] === true
  }

  cooldownRemaining(id: string): number {
    const def = this.defs.get(id)
    if (!def || def.cooldownSec === undefined || def.cooldownSec <= 0) return 0
    const last = this.lastUsedAt.get(id)
    if (last === undefined) return 0
    return Math.max(0, last + def.cooldownSec - this.env.nowSec())
  }

  /** Pure availability check: once/used -> conditions -> cooldown. */
  gate(id: string): InteractionGate {
    const def = this.defs.get(id)
    if (!def) return { ok: false, reason: 'unknown' }
    if (def.once === true && this.isUsed(id)) return { ok: false, reason: 'used' }
    if (!this.env.conditionsMet(def.conditions)) return { ok: false, reason: 'conditions' }
    const remaining = this.cooldownRemaining(id)
    if (remaining > 0) return { ok: false, reason: 'cooldown', cooldownRemainingSec: remaining }
    return { ok: true }
  }

  /** UI-facing prompt for one interaction (null when the id is unknown). */
  prompt(id: string): InteractionPrompt | null {
    const def = this.defs.get(id)
    if (!def) return null
    const gate = this.gate(id)
    return {
      id: def.id,
      kind: def.kind,
      label: def.label,
      prompt: def.prompt ?? DEFAULT_PROMPTS[def.kind],
      available: gate.ok,
      reason: gate.reason,
      cooldownRemainingSec: gate.cooldownRemainingSec,
      hint: gate.reason === 'conditions' ? def.disabledHint : undefined,
      s: def.s,
      radiusM: def.radiusM,
    }
  }

  /** All prompts in definition order. The caller filters by s/radius/visibility. */
  prompts(): InteractionPrompt[] {
    return this.list().map((def) => this.prompt(def.id)).filter((p): p is InteractionPrompt => p !== null)
  }

  /**
   * Record a successful use: set the persisted once flag and the cooldown
   * timestamp. Called by GameplayRuntime only after the interaction's effects
   * applied successfully; the runtime snapshots timers for rollback.
   */
  markUsed(id: string): void {
    const def = this.defs.get(id)
    if (!def) return
    if (def.once === true) this.env.state.flags[InteractionService.usedFlag(id)] = true
    this.lastUsedAt.set(id, this.env.nowSec())
  }

  // --- rollback support -------------------------------------------------------

  snapshotTimers(): Record<string, number> {
    return Object.fromEntries(this.lastUsedAt)
  }

  restoreTimers(timers: Record<string, number>): void {
    this.lastUsedAt.clear()
    for (const [id, at] of Object.entries(timers)) this.lastUsedAt.set(id, at)
  }
}