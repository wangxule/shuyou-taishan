/**
 * Typed gameplay event map used with src/core/eventBus.ts EventBus<T>.
 *
 * Runtime buffers these during a transaction and publishes them only after the
 * transaction commits (a failed effect list emits nothing). Names required by
 * the development plan are present: interaction.used / quest.objective /
 * stamp.collected; the rest follow the same dot-namespace convention.
 */
export interface GameplayEvents {
  'flag.changed': { id: string; value: boolean }
  'counter.changed': { id: string; value: number }
  'item.changed': { id: string; count: number; delta: number }
  'stamp.collected': { id: string }
  'codex.unlocked': { id: string }
  'talked': { id: string }
  'shop.opened': { id: string }
  'interaction.used': { interactionId: string; kind: string }
  'dialogue.started': { dialogueId: string; nodeId: string }
  'dialogue.node': { dialogueId: string; nodeId: string; speaker?: string }
  'dialogue.choice': { dialogueId: string; nodeId: string; choiceId: string }
  'dialogue.ended': { dialogueId: string; reason: 'completed' | 'cancelled' }
  'quest.started': { questId: string }
  'quest.objective': { questId: string; objectiveId: string; value: number; target: number; completed: boolean }
  'quest.stage': { questId: string; from: number; to: number }
  'quest.completed': { questId: string }
}

export type GameplayEventType = keyof GameplayEvents

/** Minimal structural emitter accepted by the gameplay services. */
export type GameplayEmit = <K extends GameplayEventType>(type: K, payload: GameplayEvents[K]) => void

export const GAMEPLAY_EVENT_TYPES: readonly GameplayEventType[] = [
  'flag.changed',
  'counter.changed',
  'item.changed',
  'stamp.collected',
  'codex.unlocked',
  'talked',
  'shop.opened',
  'interaction.used',
  'dialogue.started',
  'dialogue.node',
  'dialogue.choice',
  'dialogue.ended',
  'quest.started',
  'quest.objective',
  'quest.stage',
  'quest.completed',
]
