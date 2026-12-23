/**
 * Save schema versioning + migration pipeline (E-EXIT-2, task-82).
 *
 * Two envelope generations exist:
 *   v1 (legacy, <= task-81): { saveVersion: 1, savedAt, reason, state: SaveStateV1 }
 *   v2 (current):            { saveVersion: 2, schema, savedAt, reason, state: SaveStateV2,
 *                              checksum, migrations }
 *
 * v1 -> v2 is additive: every legacy field keeps its meaning and shape. v2 adds save lineage
 * identity on the state (stateVersion / saveId / createdAt / revision), an integrity checksum
 * over the state and a migration log on the envelope. The v2 state still carries the same four
 * legacy compatibility fields (flags / stamps / inventory / quests) plus the optional
 * gameplay / timeWeather / npcSchedule payloads. Unknown top-level state fields are preserved
 * for forward compatibility (e.g. E NPC population state can ride on the same envelope).
 *
 * Storage (slots, backups, import/export, IndexedDB) lives in saveStore.ts; saveService.ts keeps
 * the old SaveService API and re-exports the public pieces from here.
 *
 * This module is pure data + pure functions: no DOM, no storage access, no clock reads unless
 * options.now is omitted (then new Date().toISOString() is used).
 */
import type { GameplayState } from '../gameplay/state.ts'
import type { TimeWeatherSaveV1 } from '../world/timeWeather.ts'
import type { NpcScheduleState } from '../gameplay/npcSchedule.ts'

export const SAVE_FORMAT = 'shuyou-ts.save'
export const SAVE_VERSION = 2 as const
export const LEGACY_SAVE_VERSION = 1 as const
export const SUPPORTED_SAVE_VERSIONS = [1, 2] as const
export const SAVE_CHECKSUM_PREFIX = 'fnv1a64:'

/** One applied schema migration (diagnostics; envelope-level, append-only). */
export interface SaveMigrationRecord {
  from: number
  to: number
  at: string
}

/** Query/diagnostic metadata for the migration chain. The actual steps live in migrateSaveDetailed. */
export const SAVE_MIGRATIONS: ReadonlyArray<{ from: number; to: number; description: string }> = Object.freeze([
  {
    from: 1,
    to: 2,
    description: 'v2: stateVersion/saveId/createdAt/revision on state; canonical stamps/numbers; envelope checksum + migration log',
  },
])

/**
 * Pre-task-82 save state. The four compatibility fields (flags/stamps/inventory/quests) are
 * still written by the app next to the full GameplayState snapshot so old readers keep working.
 */
export interface SaveStateV1 {
  worldVersion: string
  playtimeSec: number
  routeId: string
  s: number
  flags: Record<string, boolean>
  stamps: string[]
  inventory: Record<string, number>
  quests: Record<string, { stage: number; objectives: Record<string, number> }>
  /** C slice: full GameplayRuntime snapshot (optional + additive). */
  gameplay?: GameplayState
  /** C extend: serialized TimeWeatherState (optional + additive). */
  timeWeather?: TimeWeatherSaveV1
  /** C NPC schedule: serialized NpcScheduleState (optional + additive). */
  npcSchedule?: NpcScheduleState
}

/** Current (v2) save state: v1 shape + lineage identity. Unknown extra fields ride along at runtime. */
export interface SaveStateV2 extends SaveStateV1 {
  stateVersion: 2
  /** Stable id of this save lineage; preserved across later writes of the same slot lineage. */
  saveId: string
  /** Timestamp the lineage first existed (legacy savedAt for migrated saves). */
  createdAt: string
  /** Write revision of the lineage (1 for a fresh or migrated save, +1 per saveSlot write). */
  revision: number
}

/** Legacy envelope exactly as written before task-82 (saveVersion: 1). */
export interface SaveEnvelopeV1 {
  saveVersion: 1
  savedAt?: string
  reason?: string
  state: SaveStateV1
}

/** Current envelope written by SaveService / SaveSlotStore. */
export interface SaveEnvelopeV2 {
  saveVersion: 2
  schema: typeof SAVE_FORMAT
  savedAt: string
  reason: string
  state: SaveStateV2
  /** 'fnv1a64:' + 16 hex chars over the canonical JSON of state (see saveStateChecksum). */
  checksum: string
  /** Migration records applied to reach v2; [] for a natively-created v2 save. */
  migrations: SaveMigrationRecord[]
}

export type SaveEnvelope = SaveEnvelopeV2
export type AnySaveEnvelope = SaveEnvelopeV1 | SaveEnvelopeV2

export interface SaveValidationResult {
  ok: boolean
  errors: string[]
  warnings: string[]
}

export type SaveMigrationResult =
  | { ok: true; envelope: SaveEnvelopeV2; fromVersion: number; migrated: boolean; warnings: string[] }
  | { ok: false; errors: string[]; warnings: string[] }

export interface MigrateOptions {
  /** ISO timestamp used for migration records / generated ids. Defaults to now. */
  now?: string
  /** Deterministic saveId override (tests / import). */
  saveId?: string
}

export interface BuildEnvelopeOptions {
  reason?: string
  savedAt?: string
  now?: string
  /** Stored envelope for the slot being written: drives lineage / revision / migration log. */
  previous?: SaveEnvelopeV2 | null
  saveId?: string
  migrations?: SaveMigrationRecord[]
}

// ---------------------------------------------------------------------------
// Small type guards + JSON helpers
// ---------------------------------------------------------------------------

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isValidDateString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && !Number.isNaN(Date.parse(value))
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1
}

function describeValue(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/**
 * Deterministic JSON: object keys sorted recursively, undefined object values omitted (like
 * JSON.stringify), array holes / undefined -> null. Used for the state checksum only.
 */
export function stableStringify(value: unknown): string {
  if (value === null) return 'null'
  const type = typeof value
  if (type === 'number') return Number.isFinite(value as number) ? JSON.stringify(value) : 'null'
  if (type === 'string' || type === 'boolean') return JSON.stringify(value)
  if (type !== 'object') return 'null'
  if (Array.isArray(value)) return '[' + value.map((item) => stableStringify(item)).join(',') + ']'
  const record = value as Record<string, unknown>
  const keys = Object.keys(record).filter((key) => record[key] !== undefined).sort()
  return '{' + keys.map((key) => JSON.stringify(key) + ':' + stableStringify(record[key])).join(',') + '}'
}

/** 64-bit FNV-1a over UTF-16 code units; returns 16 lowercase hex chars. */
export function hashString64(input: string): string {
  let hash = 0xcbf29ce484222325n
  const prime = 0x100000001b3n
  const mask = 0xffffffffffffffffn
  for (let i = 0; i < input.length; i++) {
    hash ^= BigInt(input.charCodeAt(i))
    hash = (hash * prime) & mask
  }
  return hash.toString(16).padStart(16, '0')
}

/** Integrity checksum of a save state: 'fnv1a64:' + 16 hex chars over stableStringify(state). */
export function saveStateChecksum(state: unknown): string {
  return SAVE_CHECKSUM_PREFIX + hashString64(stableStringify(state))
}

/** Generate a save lineage id (crypto.randomUUID when available, otherwise time + random). */
export function createSaveId(): string {
  const cryptoApi = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return 'save-' + cryptoApi.randomUUID()
  return 'save-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12)
}

/** Fresh, empty v2 save state. newSaveState(worldVersion) keeps the pre-task-82 call signature. */
export function newSaveState(
  worldVersion = 'world.v2',
  options: { now?: string; saveId?: string } = {},
): SaveStateV2 {
  const now = isValidDateString(options.now) ? options.now : new Date().toISOString()
  return {
    stateVersion: 2,
    saveId: options.saveId ?? createSaveId(),
    createdAt: now,
    revision: 1,
    worldVersion,
    playtimeSec: 0,
    routeId: 'street',
    s: 0,
    flags: {},
    stamps: [],
    inventory: {},
    quests: {},
  }
}

// ---------------------------------------------------------------------------
// Validation (current v2 schema; v1 envelopes are validated by migration)
// ---------------------------------------------------------------------------

function validateStateInto(state: unknown, errors: string[], warnings: string[]): void {
  if (!isRecord(state)) {
    errors.push('state: expected an object')
    return
  }
  if (state.stateVersion !== 2) errors.push('state.stateVersion: expected 2')
  if (typeof state.saveId !== 'string' || state.saveId.length === 0) errors.push('state.saveId: expected non-empty string')
  if (!isValidDateString(state.createdAt)) errors.push('state.createdAt: expected ISO date string')
  if (!isPositiveInteger(state.revision)) errors.push('state.revision: expected integer >= 1')
  if (typeof state.worldVersion !== 'string' || state.worldVersion.length === 0) errors.push('state.worldVersion: expected non-empty string')
  if (typeof state.routeId !== 'string' || state.routeId.length === 0) errors.push('state.routeId: expected non-empty string')
  if (!isNonNegativeFinite(state.playtimeSec)) errors.push('state.playtimeSec: expected finite number >= 0')
  if (!isNonNegativeFinite(state.s)) errors.push('state.s: expected finite number >= 0')

  if (!isRecord(state.flags)) {
    errors.push('state.flags: expected an object')
  } else {
    for (const [key, value] of Object.entries(state.flags)) {
      if (typeof value !== 'boolean') errors.push('state.flags.' + key + ': expected boolean')
    }
  }

  if (!Array.isArray(state.stamps)) {
    errors.push('state.stamps: expected string[]')
  } else {
    const seen = new Set<string>()
    for (const item of state.stamps) {
      if (typeof item !== 'string' || item.length === 0) {
        errors.push('state.stamps: expected non-empty strings')
      } else if (seen.has(item)) {
        warnings.push('state.stamps: duplicate "' + item + '"')
      } else {
        seen.add(item)
      }
    }
  }

  if (!isRecord(state.inventory)) {
    errors.push('state.inventory: expected an object')
  } else {
    for (const [key, value] of Object.entries(state.inventory)) {
      if (typeof value !== 'number' || !Number.isFinite(value)) errors.push('state.inventory.' + key + ': expected finite number')
      else if (value < 0) warnings.push('state.inventory.' + key + ': negative quantity')
    }
  }

  if (!isRecord(state.quests)) {
    errors.push('state.quests: expected an object')
  } else {
    for (const [id, quest] of Object.entries(state.quests)) {
      if (!isRecord(quest)) {
        errors.push('state.quests.' + id + ': expected an object')
        continue
      }
      if (!isNonNegativeFinite(quest.stage)) errors.push('state.quests.' + id + '.stage: expected finite number >= 0')
      if (!isRecord(quest.objectives)) {
        errors.push('state.quests.' + id + '.objectives: expected an object')
      } else {
        for (const [key, value] of Object.entries(quest.objectives)) {
          if (typeof value !== 'number' || !Number.isFinite(value)) errors.push('state.quests.' + id + '.objectives.' + key + ': expected finite number')
        }
      }
    }
  }

  for (const key of ['gameplay', 'timeWeather', 'npcSchedule'] as const) {
    if (state[key] !== undefined && !isRecord(state[key])) errors.push('state.' + key + ': expected an object when present')
  }
}

/** Validate a state against the current (v2) schema. Unknown top-level fields are allowed. */
export function validateSaveState(input: unknown): SaveValidationResult {
  const errors: string[] = []
  const warnings: string[] = []
  validateStateInto(input, errors, warnings)
  return { ok: errors.length === 0, errors, warnings }
}

/** Validate a current (v2) envelope: shape, migration log and the state checksum. */
export function validateSaveEnvelope(input: unknown): SaveValidationResult {
  const errors: string[] = []
  const warnings: string[] = []
  if (!isRecord(input)) return { ok: false, errors: ['envelope: expected an object'], warnings }
  if (input.saveVersion !== SAVE_VERSION) errors.push('saveVersion: expected ' + SAVE_VERSION + ', got ' + describeValue(input.saveVersion))
  if (input.schema !== SAVE_FORMAT) errors.push('schema: expected "' + SAVE_FORMAT + '"')
  if (!isValidDateString(input.savedAt)) errors.push('savedAt: expected ISO date string')
  if (typeof input.reason !== 'string') errors.push('reason: expected string')

  if (!Array.isArray(input.migrations)) {
    errors.push('migrations: expected an array')
  } else {
    let prevTo: number | null = null
    input.migrations.forEach((step, index) => {
      if (!isRecord(step)) {
        errors.push('migrations[' + index + ']: expected an object')
        return
      }
      if (typeof step.from !== 'number' || !Number.isInteger(step.from)) errors.push('migrations[' + index + '].from: expected integer')
      if (typeof step.to !== 'number' || !Number.isInteger(step.to)) errors.push('migrations[' + index + '].to: expected integer')
      if (!isValidDateString(step.at)) errors.push('migrations[' + index + '].at: expected ISO date string')
      if (prevTo !== null && step.from !== prevTo) errors.push('migrations[' + index + '].from: expected ' + prevTo + ' (chain break)')
      if (typeof step.from === 'number' && typeof step.to === 'number' && step.to <= step.from) errors.push('migrations[' + index + ']: expected to > from')
      prevTo = typeof step.to === 'number' ? step.to : prevTo
    })
    if (input.migrations.length > 0 && prevTo !== SAVE_VERSION) errors.push('migrations: chain must end at saveVersion ' + SAVE_VERSION)
  }

  validateStateInto(input.state, errors, warnings)

  if (typeof input.checksum !== 'string' || !/^fnv1a64:[0-9a-f]{16}$/.test(input.checksum)) {
    errors.push('checksum: expected fnv1a64:<16 hex>')
  } else if (isRecord(input.state)) {
    const actual = saveStateChecksum(input.state)
    if (actual !== input.checksum) errors.push('checksum: mismatch (expected ' + actual + ', got ' + input.checksum + ')')
  }

  return { ok: errors.length === 0, errors, warnings }
}

// ---------------------------------------------------------------------------
// Legacy (v1) -> current (v2) state normalization
// ---------------------------------------------------------------------------

export interface SaveStateNormalizeContext {
  now: string
  fallbackSaveId?: string
  legacySavedAt?: string
}

const LEGACY_CORE_KEYS = new Set([
  'worldVersion', 'playtimeSec', 'routeId', 's', 'flags', 'stamps', 'inventory', 'quests',
  'gameplay', 'timeWeather', 'npcSchedule', 'stateVersion', 'saveId', 'createdAt', 'revision',
])

function numberOrZero(value: unknown, path: string, warnings: string[]): number {
  if (isNonNegativeFinite(value)) return value
  if (value !== undefined) warnings.push(path + ': invalid number; using 0')
  return 0
}

/**
 * Tolerant normalization of a v1-shaped state into a valid v2 state.
 *
 * - missing fields get the old newSaveState defaults
 * - duplicate stamps are removed; non-string stamps / non-boolean flags / non-numeric inventory
 *   or quest objective values are dropped with a warning
 * - negative or non-finite playtimeSec / s become 0 (with a warning)
 * - optional gameplay / timeWeather / npcSchedule payloads are kept byte-for-byte (JSON clone)
 * - unknown top-level fields (e.g. future E state) are preserved
 */
export function normalizeSaveState(
  input: unknown,
  context: SaveStateNormalizeContext,
): { state: SaveStateV2; warnings: string[] } | null {
  if (!isRecord(input)) return null
  const raw = input as Record<string, unknown>
  const warnings: string[] = []

  const worldVersion = typeof raw.worldVersion === 'string' && raw.worldVersion.length > 0 ? raw.worldVersion : 'world.v2'
  const routeId = typeof raw.routeId === 'string' && raw.routeId.length > 0 ? raw.routeId : 'street'
  const playtimeSec = numberOrZero(raw.playtimeSec, 'state.playtimeSec', warnings)
  const s = numberOrZero(raw.s, 'state.s', warnings)

  const flags: Record<string, boolean> = {}
  if (raw.flags !== undefined) {
    if (isRecord(raw.flags)) {
      for (const [key, value] of Object.entries(raw.flags)) {
        if (typeof value === 'boolean') flags[key] = value
        else warnings.push('state.flags.' + key + ': dropped non-boolean value')
      }
    } else warnings.push('state.flags: expected an object; using {}')
  }

  const stamps: string[] = []
  if (raw.stamps !== undefined) {
    if (Array.isArray(raw.stamps)) {
      for (const item of raw.stamps) {
        if (typeof item !== 'string' || item.length === 0) {
          warnings.push('state.stamps: dropped invalid entry')
        } else if (stamps.includes(item)) {
          warnings.push('state.stamps: removed duplicate "' + item + '"')
        } else {
          stamps.push(item)
        }
      }
    } else warnings.push('state.stamps: expected string[]; using []')
  }

  const inventory: Record<string, number> = {}
  if (raw.inventory !== undefined) {
    if (isRecord(raw.inventory)) {
      for (const [key, value] of Object.entries(raw.inventory)) {
        if (typeof value === 'number' && Number.isFinite(value)) inventory[key] = value
        else warnings.push('state.inventory.' + key + ': dropped non-numeric value')
      }
    } else warnings.push('state.inventory: expected an object; using {}')
  }

  const quests: Record<string, { stage: number; objectives: Record<string, number> }> = {}
  if (raw.quests !== undefined) {
    if (isRecord(raw.quests)) {
      for (const [id, quest] of Object.entries(raw.quests)) {
        if (!isRecord(quest)) {
          warnings.push('state.quests.' + id + ': dropped non-object quest')
          continue
        }
        const stage = isNonNegativeFinite(quest.stage) ? Math.trunc(quest.stage) : 0
        if (!isNonNegativeFinite(quest.stage)) warnings.push('state.quests.' + id + '.stage: invalid; using 0')
        const objectives: Record<string, number> = {}
        if (isRecord(quest.objectives)) {
          for (const [key, value] of Object.entries(quest.objectives)) {
            if (typeof value === 'number' && Number.isFinite(value)) objectives[key] = value
            else warnings.push('state.quests.' + id + '.objectives.' + key + ': dropped non-numeric value')
          }
        } else if (quest.objectives !== undefined) warnings.push('state.quests.' + id + '.objectives: expected an object; using {}')
        const out: Record<string, unknown> = { ...quest, stage, objectives }
        for (const [key, value] of Object.entries(quest)) if (value === undefined) delete out[key]
        quests[id] = out as unknown as { stage: number; objectives: Record<string, number> }
      }
    } else warnings.push('state.quests: expected an object; using {}')
  }

  const incomingSaveId = typeof raw.saveId === 'string' && raw.saveId.length > 0 ? raw.saveId : null
  const saveId = incomingSaveId ?? context.fallbackSaveId ?? createSaveId()
  const createdAt = isValidDateString(raw.createdAt)
    ? raw.createdAt
    : isValidDateString(context.legacySavedAt) ? context.legacySavedAt : context.now
  const revision = isPositiveInteger(raw.revision) ? raw.revision : 1

  const state: Record<string, unknown> = {
    stateVersion: 2,
    saveId,
    createdAt,
    revision,
    worldVersion,
    playtimeSec,
    routeId,
    s,
    flags,
    stamps,
    inventory,
    quests,
  }

  for (const key of ['gameplay', 'timeWeather', 'npcSchedule'] as const) {
    const value = raw[key]
    if (value === undefined) continue
    if (isRecord(value)) {
      try {
        state[key] = cloneJson(value)
      } catch {
        warnings.push('state.' + key + ': not JSON-serialisable; dropped')
      }
    } else warnings.push('state.' + key + ': expected an object; dropped')
  }

  for (const key of Object.keys(raw)) {
    if (LEGACY_CORE_KEYS.has(key)) continue
    const value = raw[key]
    if (value === undefined) continue
    try {
      state[key] = cloneJson(value)
    } catch {
      warnings.push('state.' + key + ': not JSON-serialisable; dropped')
    }
  }

  return { state: state as unknown as SaveStateV2, warnings }
}

// ---------------------------------------------------------------------------
// v1 -> v2 envelope migration
// ---------------------------------------------------------------------------

interface V1MigrationContext {
  now: string
  saveId?: string
}

function migrateV1Envelope(
  raw: Record<string, unknown>,
  context: V1MigrationContext,
  warnings: string[],
): { ok: true; envelope: SaveEnvelopeV2 } | { ok: false; errors: string[] } {
  if (!isRecord(raw.state)) return { ok: false, errors: ['state: expected an object (v1 save)'] }

  const rawSavedAt = isValidDateString(raw.savedAt) ? raw.savedAt : null
  const savedAt = rawSavedAt ?? new Date(0).toISOString()
  if (rawSavedAt === null) warnings.push('savedAt: missing or invalid; using epoch')
  const reason = typeof raw.reason === 'string' ? raw.reason : 'unknown'

  let fallbackSaveId = context.saveId
  if (!fallbackSaveId) {
    try {
      const digest = hashString64(stableStringify(raw.state) + '|' + savedAt)
      fallbackSaveId = 'legacy-' + digest.slice(0, 16)
    } catch {
      fallbackSaveId = undefined
    }
  }

  const normalized = normalizeSaveState(raw.state, {
    now: context.now,
    fallbackSaveId,
    legacySavedAt: savedAt,
  })
  if (!normalized) return { ok: false, errors: ['state: expected an object (v1 save)'] }
  warnings.push(...normalized.warnings)

  const envelope: SaveEnvelopeV2 = {
    saveVersion: 2,
    schema: SAVE_FORMAT,
    savedAt,
    reason,
    state: normalized.state,
    checksum: saveStateChecksum(normalized.state),
    migrations: [{ from: 1, to: 2, at: context.now }],
  }
  const check = validateSaveEnvelope(envelope)
  if (!check.ok) return { ok: false, errors: check.errors }
  return { ok: true, envelope }
}

/**
 * Version-aware migration entry point.
 *
 * Accepts a v1 or v2 envelope (object or JSON string) and returns the current (v2) envelope plus
 * the version it started from. Unknown / future versions, malformed shapes and checksum mismatches
 * fail with explanatory errors instead of throwing.
 */
export function migrateSaveDetailed(input: unknown, options: MigrateOptions = {}): SaveMigrationResult {
  const warnings: string[] = []
  let raw: unknown = input

  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw)
    } catch (error) {
      return { ok: false, errors: ['save: invalid JSON (' + (error instanceof Error ? error.message : String(error)) + ')'], warnings }
    }
  }
  if (!isRecord(raw)) return { ok: false, errors: ['save: expected an object'], warnings }

  const version = raw.saveVersion
  if (typeof version !== 'number' || !Number.isInteger(version)) {
    return { ok: false, errors: ['saveVersion: expected a positive integer (got ' + describeValue(version) + ')'], warnings }
  }
  if (version > SAVE_VERSION) {
    return { ok: false, errors: ['saveVersion: unsupported future version ' + version + ' (this build supports up to ' + SAVE_VERSION + ')'], warnings }
  }
  if (version < LEGACY_SAVE_VERSION) {
    return { ok: false, errors: ['saveVersion: unsupported version ' + version], warnings }
  }

  const now = isValidDateString(options.now) ? options.now : new Date().toISOString()
  let envelope: SaveEnvelopeV2

  if (version === 1) {
    const migrated = migrateV1Envelope(raw, { now, saveId: options.saveId }, warnings)
    if (!migrated.ok) return { ok: false, errors: migrated.errors, warnings }
    envelope = migrated.envelope
  } else {
    const validation = validateSaveEnvelope(raw)
    warnings.push(...validation.warnings)
    if (!validation.ok) return { ok: false, errors: validation.errors, warnings }
    envelope = cloneJson(raw) as unknown as SaveEnvelopeV2
  }

  return { ok: true, envelope, fromVersion: version, migrated: version !== SAVE_VERSION, warnings }
}

/** Back-compat wrapper: returns the migrated v2 envelope, or null when the input is rejected. */
export function migrateSave(input: unknown, options: MigrateOptions = {}): SaveEnvelopeV2 | null {
  const result = migrateSaveDetailed(input, options)
  return result.ok ? result.envelope : null
}

/** Convenience for tests/tools that specifically want the legacy -> current upgrade. */
export function migrateV1ToV2(input: unknown, options: MigrateOptions = {}): SaveEnvelopeV2 | null {
  const result = migrateSaveDetailed(input, options)
  return result.ok && result.fromVersion === 1 ? result.envelope : null
}

// ---------------------------------------------------------------------------
// Building current envelopes from a state (SaveService / SaveSlotStore write path)
// ---------------------------------------------------------------------------

/**
 * Build a v2 envelope from a state (v2 state, or a legacy-shaped state which is normalized).
 *
 * Lineage rules:
 * - if previous exists and the incoming state has the same saveId (or no saveId at all), the
 *   lineage is continued: createdAt/saveId are kept, revision becomes max(previous.revision,
 *   incoming.revision) + 1 and the previous migration log is carried over
 * - otherwise the incoming state starts a new lineage (revision as provided, or 1)
 *
 * Throws when the resulting envelope would not validate (programming error, not user input).
 */
export function buildSaveEnvelope(stateInput: unknown, options: BuildEnvelopeOptions = {}): SaveEnvelopeV2 {
  if (!isRecord(stateInput)) throw new Error('save state: expected an object')
  const now = isValidDateString(options.now) ? options.now : new Date().toISOString()
  const savedAt = options.savedAt ?? now
  const previous = options.previous ?? null
  const prevState = previous && isRecord(previous.state) ? (previous.state as unknown as Record<string, unknown>) : null
  const prevSaveId = prevState && typeof prevState.saveId === 'string' && prevState.saveId.length > 0 ? prevState.saveId : null
  const prevRevision = prevState && isPositiveInteger(prevState.revision) ? prevState.revision : 0
  const raw = stateInput as Record<string, unknown>
  const rawSaveId = typeof raw.saveId === 'string' && raw.saveId.length > 0 ? raw.saveId : null

  // No saveId on the incoming state + a previous lineage for this slot -> continue that lineage.
  const adoptPrevious = rawSaveId === null && prevSaveId !== null
  const fallbackSaveId = options.saveId ?? (adoptPrevious ? prevSaveId : (rawSaveId ?? createSaveId()))

  const normalized = normalizeSaveState(stateInput, { now, fallbackSaveId })
  if (!normalized) throw new Error('save state: expected an object')
  const state = normalized.state
  if (adoptPrevious && prevSaveId !== null) state.saveId = prevSaveId

  const lineageMatches = prevSaveId !== null && state.saveId === prevSaveId
  if (lineageMatches && prevState) {
    const prevCreatedAt = prevState.createdAt
    if (!isValidDateString(raw.createdAt) && isValidDateString(prevCreatedAt)) state.createdAt = prevCreatedAt
    state.revision = Math.max(prevRevision, state.revision) + 1
  }

  let migrations: SaveMigrationRecord[] = []
  if (options.migrations) migrations = cloneJson(options.migrations)
  else if (lineageMatches && previous && Array.isArray(previous.migrations)) migrations = cloneJson(previous.migrations)

  const envelope: SaveEnvelopeV2 = {
    saveVersion: 2,
    schema: SAVE_FORMAT,
    savedAt,
    reason: options.reason ?? 'manual',
    state,
    checksum: saveStateChecksum(state),
    migrations,
  }

  const check = validateSaveEnvelope(envelope)
  if (!check.ok) throw new Error('save envelope invalid: ' + check.errors.join('; '))
  return envelope
}
