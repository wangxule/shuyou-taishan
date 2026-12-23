/**
 * Gameplay state - the single mutable truth for the C-stage gameplay core
 * (interaction / dialogue / quests / inventory, docs/plans/C-gameplay-core.md).
 *
 * The shape is deliberately plain JSON (no class instances, no functions, no
 * Maps) so it can be written directly into a save envelope. The four gameplay
 * fields of SaveStateV1 (flags / stamps / inventory / quests) are a subset of
 * this object; the extra fields (counters / codex / talked / shops) are the
 * C-stage extension used by the gameplay systems.
 */

export const GAMEPLAY_STATE_VERSION = 1 as const

export type QuestStatus = 'active' | 'completed' | 'failed'

export interface QuestState {
  status: QuestStatus
  /** Zero-based index into QuestDef.stages. */
  stage: number
  /** objectiveId -> current progress value (0..target). */
  objectives: Record<string, number>
}

export interface GameplayState {
  flags: Record<string, boolean>
  counters: Record<string, number>
  inventory: Record<string, number>
  stamps: string[]
  codex: string[]
  talked: string[]
  shops: string[]
  quests: Record<string, QuestState>
}

/**
 * The gameplay-owned subset of src/core/saveService.ts SaveStateV1.
 * A QuestState is assignable to SaveStateV1's { stage, objectives } shape,
 * so the existing save envelope can store quests without a schema change.
 */
export interface GameplaySaveFields {
  flags: Record<string, boolean>
  stamps: string[]
  inventory: Record<string, number>
  quests: Record<string, { stage: number; objectives: Record<string, number>; status?: QuestStatus }>
}

export function createGameplayState(seed: Partial<GameplayState> = {}): GameplayState {
  const state: GameplayState = {
    flags: { ...(seed.flags ?? {}) },
    counters: { ...(seed.counters ?? {}) },
    inventory: { ...(seed.inventory ?? {}) },
    stamps: [...(seed.stamps ?? [])],
    codex: [...(seed.codex ?? [])],
    talked: [...(seed.talked ?? [])],
    shops: [...(seed.shops ?? [])],
    quests: {},
  }
  for (const [id, q] of Object.entries(seed.quests ?? {})) {
    state.quests[id] = {
      status: q.status ?? 'active',
      stage: q.stage ?? 0,
      objectives: { ...(q.objectives ?? {}) },
    }
  }
  return state
}

/** Deep copy (state contains only JSON data, so this is cheap and exact). */
export function cloneGameplayState(state: GameplayState): GameplayState {
  return {
    flags: { ...state.flags },
    counters: { ...state.counters },
    inventory: { ...state.inventory },
    stamps: [...state.stamps],
    codex: [...state.codex],
    talked: [...state.talked],
    shops: [...state.shops],
    quests: Object.fromEntries(
      Object.entries(state.quests).map(([id, q]) => [
        id,
        { status: q.status, stage: q.stage, objectives: { ...q.objectives } },
      ]),
    ),
  }
}

/** Restore a snapshot IN PLACE so every service that holds the state reference stays valid. */
export function restoreGameplayState(target: GameplayState, source: GameplayState): void {
  target.flags = { ...source.flags }
  target.counters = { ...source.counters }
  target.inventory = { ...source.inventory }
  target.stamps = [...source.stamps]
  target.codex = [...source.codex]
  target.talked = [...source.talked]
  target.shops = [...source.shops]
  target.quests = Object.fromEntries(
    Object.entries(source.quests).map(([id, q]) => [
      id,
      { status: q.status, stage: q.stage, objectives: { ...q.objectives } },
    ]),
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asInt(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : fallback
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const item of value) if (typeof item === 'string' && item.length > 0 && !out.includes(item)) out.push(item)
  return out
}

/**
 * Tolerant hydration for save data. Never throws: unknown fields are dropped,
 * malformed entries are skipped, duplicate ids are collapsed. This is what a
 * load path should use before handing state to GameplayRuntime.
 */
export function normalizeGameplayState(raw: unknown): GameplayState {
  if (!isRecord(raw)) return createGameplayState()
  const state = createGameplayState()

  if (isRecord(raw.flags)) {
    for (const [id, value] of Object.entries(raw.flags)) if (typeof value === 'boolean') state.flags[id] = value
  }
  if (isRecord(raw.counters)) {
    for (const [id, value] of Object.entries(raw.counters)) {
      if (typeof value === 'number' && Number.isFinite(value)) state.counters[id] = Math.trunc(value)
    }
  }
  if (isRecord(raw.inventory)) {
    for (const [id, value] of Object.entries(raw.inventory)) {
      if (typeof value === 'number' && Number.isInteger(value) && value > 0) {
        state.inventory[id] = value
      }
    }
  }
  state.stamps = asStringArray(raw.stamps)
  state.codex = asStringArray(raw.codex)
  state.talked = asStringArray(raw.talked)
  state.shops = asStringArray(raw.shops)

  if (isRecord(raw.quests)) {
    for (const [id, value] of Object.entries(raw.quests)) {
      if (!isRecord(value)) continue
      const objectives: Record<string, number> = {}
      if (isRecord(value.objectives)) {
        for (const [objId, progress] of Object.entries(value.objectives)) {
          if (typeof progress === 'number' && Number.isFinite(progress) && Math.trunc(progress) >= 0) {
            objectives[objId] = Math.trunc(progress)
          }
        }
      }
      const rawStatus = value.status
      const status: QuestStatus =
        rawStatus === 'completed' || rawStatus === 'failed' || rawStatus === 'active' ? rawStatus : 'active'
      state.quests[id] = {
        status,
        stage: Math.max(0, asInt(value.stage, 0)),
        objectives,
      }
    }
  }
  return state
}

/** Extract the gameplay-owned subset of SaveStateV1 as fresh copies. */
export function toSaveFields(state: GameplayState): GameplaySaveFields {
  return {
    flags: { ...state.flags },
    stamps: [...state.stamps],
    inventory: { ...state.inventory },
    quests: Object.fromEntries(
      Object.entries(state.quests).map(([id, q]) => [
        id,
        { stage: q.stage, objectives: { ...q.objectives }, status: q.status },
      ]),
    ),
  }
}

/**
 * Merge the gameplay-owned subset of a legacy SaveStateV1 into an existing
 * state. Fields the v1 envelope does not carry (counters/codex/talked/shops)
 * are preserved from the target. For a full round-trip use
 * JSON.stringify(state) + normalizeGameplayState instead.
 */
export function applySaveFields(target: GameplayState, fields: GameplaySaveFields): void {
  target.flags = {}
  for (const [id, value] of Object.entries(fields.flags ?? {})) if (typeof value === 'boolean') target.flags[id] = value
  target.stamps = asStringArray(fields.stamps)
  target.inventory = {}
  for (const [id, value] of Object.entries(fields.inventory ?? {})) {
    if (typeof value === 'number' && Number.isInteger(value) && value > 0) target.inventory[id] = value
  }
  target.quests = {}
  for (const [id, q] of Object.entries(fields.quests ?? {})) {
    target.quests[id] = {
      status: q.status ?? 'active',
      stage: Math.max(0, asInt(q.stage, 0)),
      objectives: { ...(q.objectives ?? {}) },
    }
  }
}

/** JSON clipboard of the full gameplay state (safe to hand to a save layer). */
export function serializeGameplayState(state: GameplayState): string {
  return JSON.stringify(cloneGameplayState(state))
}