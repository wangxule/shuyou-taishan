/**
 * Save storage layer (E-EXIT-2, task-82): multi-slot store, rolling backups, export/import JSON,
 * corruption recovery and an IndexedDB adapter.
 *
 * Storage layout (localStorage / any sync key-value adapter):
 *   auto slot      -> 'shuyou-ts.save.v1'          (KEPT from v1 so existing e2e / old code works)
 *   manual slots   -> 'shuyou-ts.save.slot.<id>'   (slot-1, slot-2, slot-3, ...)
 *   backups        -> 'shuyou-ts.save.backup.<id>' (newest-first ring, default size 3)
 *   corrupt raw    -> 'shuyou-ts.save.corrupt.<id>' (last unreadable payload kept for diagnosis)
 *   slot index     -> 'shuyou-ts.save.slots.v2'    (extra manual slot ids)
 *
 * The auto slot intentionally lives at the legacy key: tests and tooling that read
 * localStorage['shuyou-ts.save.v1'].state.* keep working with v2 envelopes (state shape unchanged).
 *
 * The synchronous SaveSlotStore is what SaveService uses (localStorage fallback). The async
 * IndexedDbSaveAdapter + IndexedDbSaveStore implement the same slot semantics over IndexedDB.
 */
import {
  SAVE_FORMAT,
  SAVE_VERSION,
  type SaveEnvelopeV2,
  type SaveMigrationRecord,
  type SaveStateV2,
  buildSaveEnvelope,
  isRecord,
  isValidDateString,
  migrateSaveDetailed,
  validateSaveEnvelope,
} from './saveMigration.ts'

export const LEGACY_SAVE_KEY = 'shuyou-ts.save.v1'
export const SLOT_KEY_PREFIX = 'shuyou-ts.save.slot.'
export const BACKUP_KEY_PREFIX = 'shuyou-ts.save.backup.'
export const CORRUPT_KEY_PREFIX = 'shuyou-ts.save.corrupt.'
export const SLOT_INDEX_KEY = 'shuyou-ts.save.slots.v2'
export const AUTO_SLOT_ID = 'auto'
export const DEFAULT_SLOT_IDS = ['auto', 'slot-1', 'slot-2', 'slot-3'] as const
export const DEFAULT_BACKUP_RING_SIZE = 3
export const DEFAULT_MAX_SLOT_BYTES = 4_000_000
export const SAVE_EXPORT_FORMAT = 'shuyou-ts.save.export'
export const SAVE_EXPORT_VERSION = 1
export const SAVE_EXPORT_APP = 'shuyou-taishan-openworld'

// ---------------------------------------------------------------------------
// Adapters / storage interfaces
// ---------------------------------------------------------------------------

export interface SyncKeyValueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface AsyncKeyValueStorage {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
  keys?(): Promise<string[]>
}

export interface MemoryStorageAdapter extends SyncKeyValueStorage {
  map: Map<string, string>
  keys(): string[]
  snapshot(): Record<string, string>
}

/** In-memory sync key-value adapter (tests, and the IndexedDB snapshot engine). */
export function createMemoryStorage(seed?: Map<string, string> | Record<string, string>): MemoryStorageAdapter {
  const map = new Map<string, string>()
  if (seed instanceof Map) for (const [key, value] of seed) map.set(key, value)
  else if (seed) for (const [key, value] of Object.entries(seed)) map.set(key, value)
  return {
    map,
    getItem: (key) => (map.has(key) ? (map.get(key) as string) : null),
    setItem: (key, value) => { map.set(key, String(value)) },
    removeItem: (key) => { map.delete(key) },
    keys: () => [...map.keys()],
    snapshot: () => Object.fromEntries(map),
  }
}

/** Best-effort default browser storage. Returns null in Node / blocked private mode. */
export function getDefaultSyncStorage(): SyncKeyValueStorage | null {
  try {
    const candidate = (globalThis as { localStorage?: SyncKeyValueStorage }).localStorage
    if (!candidate || typeof candidate.getItem !== 'function' || typeof candidate.setItem !== 'function' || typeof candidate.removeItem !== 'function') return null
    return candidate
  } catch {
    return null
  }
}

function errorText(error: unknown): string {
  if (error instanceof Error) {
    const name = (error as { name?: string }).name
    const prefix = name && name !== 'Error' ? name + ': ' : ''
    return prefix + error.message
  }
  return String(error)
}

// ---------------------------------------------------------------------------
// Slot id / key helpers
// ---------------------------------------------------------------------------

export function isValidSlotId(slotId: string): boolean {
  if (typeof slotId !== 'string') return false
  return slotId === AUTO_SLOT_ID || /^slot-[a-z0-9][a-z0-9_-]{0,30}$/.test(slotId)
}

export function slotStorageKey(slotId: string): string {
  return slotId === AUTO_SLOT_ID ? LEGACY_SAVE_KEY : SLOT_KEY_PREFIX + slotId
}

export function backupStorageKey(slotId: string): string {
  return BACKUP_KEY_PREFIX + slotId
}

export function corruptStorageKey(slotId: string): string {
  return CORRUPT_KEY_PREFIX + slotId
}

// ---------------------------------------------------------------------------
// Backup ring
// ---------------------------------------------------------------------------

export interface BackupRingEntry {
  at: string
  envelope: SaveEnvelopeV2
}

/** Parse the stored backup ring defensively; malformed entries are dropped. */
export function parseBackupRing(raw: string | null | undefined): BackupRingEntry[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    const entries = isRecord(parsed) && Array.isArray(parsed.entries) ? parsed.entries : (Array.isArray(parsed) ? parsed : [])
    const out: BackupRingEntry[] = []
    for (const entry of entries) {
      if (!isRecord(entry)) continue
      if (typeof entry.at !== 'string' || !isRecord(entry.envelope)) continue
      out.push({ at: entry.at, envelope: entry.envelope as unknown as SaveEnvelopeV2 })
    }
    return out
  } catch {
    return []
  }
}

export function serializeBackupRing(entries: BackupRingEntry[]): string {
  return JSON.stringify({ version: 1, entries })
}

// ---------------------------------------------------------------------------
// Result / summary shapes
// ---------------------------------------------------------------------------

export interface SaveSlotWriteOptions {
  reason?: string
  savedAt?: string
  now?: string
  /** Disable the pre-write backup (restore paths). Default true. */
  backup?: boolean
}

export interface SaveSlotSaveResult {
  ok: boolean
  slotId: string
  envelope: SaveEnvelopeV2 | null
  backedUp: boolean
  bytes: number
  error?: string
  warnings: string[]
}

export interface SaveSlotLoadResult {
  ok: boolean
  slotId: string
  envelope: SaveEnvelopeV2 | null
  source: 'slot' | 'backup' | null
  fromVersion: number | null
  migrated: boolean
  recoveredFromBackup: boolean
  backupIndex: number | null
  rawBytes: number
  warnings: string[]
  errors: string[]
  isEmpty: boolean
}

export interface SaveSlotSummary {
  slotId: string
  isEmpty: boolean
  valid: boolean
  savedAt: string | null
  reason: string | null
  saveVersion: number | null
  playtimeSec: number
  routeId: string
  s: number
  revision: number
  bytes: number
  hasGameplay: boolean
  migrated: boolean
  recoveredFromBackup: boolean
  error?: string
}

export interface SaveBackupSummary {
  index: number
  at: string
  savedAt: string
  reason: string
  revision: number
  playtimeSec: number
  routeId: string
  s: number
  bytes: number
  valid: boolean
}

export interface SaveImportResult extends SaveSlotSaveResult {
  fromVersion: number | null
  migrated: boolean
  exportedAt: string | null
  sourceSlotId: string | null
}

export interface SaveSlotStoreOptions {
  now?: () => string
  backupRingSize?: number
  maxSlotBytes?: number
  app?: string
}

// ---------------------------------------------------------------------------
// Pure load/summary helpers (shared with the IndexedDB store)
// ---------------------------------------------------------------------------

/** Evaluate a raw slot payload plus its backup ring without touching storage. */
export function evaluateSlotLoad(slotId: string, raw: string | null | undefined, ring: BackupRingEntry[] = []): SaveSlotLoadResult {
  const base: SaveSlotLoadResult = {
    ok: false,
    slotId,
    envelope: null,
    source: null,
    fromVersion: null,
    migrated: false,
    recoveredFromBackup: false,
    backupIndex: null,
    rawBytes: 0,
    warnings: [],
    errors: [],
    isEmpty: true,
  }
  if (!isValidSlotId(slotId)) return { ...base, errors: ['invalid slot id: ' + String(slotId)] }
  if (raw === null || raw === undefined) return base

  const rawBytes = raw.length
  const main = migrateSaveDetailed(raw)
  if (main.ok) {
    return {
      ok: true,
      slotId,
      envelope: main.envelope,
      source: 'slot',
      fromVersion: main.fromVersion,
      migrated: main.migrated,
      recoveredFromBackup: false,
      backupIndex: null,
      rawBytes,
      warnings: main.warnings,
      errors: [],
      isEmpty: false,
    }
  }

  const mainErrors = main.errors
  for (let index = 0; index < ring.length; index++) {
    const candidate = migrateSaveDetailed(ring[index].envelope)
    if (candidate.ok) {
      return {
        ok: true,
        slotId,
        envelope: candidate.envelope,
        source: 'backup',
        fromVersion: candidate.fromVersion,
        migrated: candidate.migrated,
        recoveredFromBackup: true,
        backupIndex: index,
        rawBytes,
        warnings: ['main save invalid (' + mainErrors.join('; ') + '); recovered from backup #' + index, ...candidate.warnings],
        errors: [],
        isEmpty: false,
      }
    }
  }

  return { ...base, isEmpty: false, rawBytes, errors: mainErrors }
}

export function summarizeSlotLoad(slotId: string, load: SaveSlotLoadResult): SaveSlotSummary {
  const envelope = load.envelope
  if (!load.ok || !envelope) {
    return {
      slotId,
      isEmpty: load.isEmpty,
      valid: false,
      savedAt: null,
      reason: null,
      saveVersion: null,
      playtimeSec: 0,
      routeId: '',
      s: 0,
      revision: 0,
      bytes: load.rawBytes,
      hasGameplay: false,
      migrated: false,
      recoveredFromBackup: false,
      error: load.errors.join('; ') || undefined,
    }
  }
  return {
    slotId,
    isEmpty: false,
    valid: true,
    savedAt: envelope.savedAt,
    reason: envelope.reason,
    saveVersion: envelope.saveVersion,
    playtimeSec: envelope.state.playtimeSec,
    routeId: envelope.state.routeId,
    s: envelope.state.s,
    revision: envelope.state.revision,
    bytes: load.rawBytes,
    hasGameplay: isRecord(envelope.state.gameplay),
    migrated: load.migrated,
    recoveredFromBackup: load.recoveredFromBackup,
  }
}

// ---------------------------------------------------------------------------
// Export bundle (JSON file) helpers
// ---------------------------------------------------------------------------

export interface SaveExportBundle {
  format: typeof SAVE_EXPORT_FORMAT
  exportVersion: 1
  exportedAt: string
  app: string
  slotId: string
  save: SaveEnvelopeV2
}

export interface SaveExportOptions {
  slotId?: string
  exportedAt?: string
  app?: string
}

export function createExportBundle(envelope: SaveEnvelopeV2, options: SaveExportOptions = {}): SaveExportBundle {
  return {
    format: SAVE_EXPORT_FORMAT,
    exportVersion: SAVE_EXPORT_VERSION,
    exportedAt: isValidDateString(options.exportedAt) ? options.exportedAt : new Date().toISOString(),
    app: options.app ?? SAVE_EXPORT_APP,
    slotId: options.slotId ?? AUTO_SLOT_ID,
    save: envelope,
  }
}

export function serializeExportBundle(bundle: SaveExportBundle): string {
  return JSON.stringify(bundle, null, 2)
}

export interface SaveExportParseResult {
  ok: boolean
  envelope: SaveEnvelopeV2 | null
  fromVersion: number | null
  migrated: boolean
  slotId: string | null
  exportedAt: string | null
  warnings: string[]
  errors: string[]
}

/**
 * Parse an export bundle (or a bare save envelope) into a validated v2 envelope.
 * v1 payloads are migrated; future export/save versions and checksum mismatches are rejected.
 */
export function parseSaveExport(input: unknown, options: { now?: string } = {}): SaveExportParseResult {
  const fail = (errors: string[], warnings: string[] = []): SaveExportParseResult => ({
    ok: false, envelope: null, fromVersion: null, migrated: false, slotId: null, exportedAt: null, warnings, errors,
  })

  let raw: unknown = input
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw)
    } catch (error) {
      return fail(['export: invalid JSON (' + (error instanceof Error ? error.message : String(error)) + ')'])
    }
  }
  if (!isRecord(raw)) return fail(['export: expected an object'])

  let slotId: string | null = null
  let exportedAt: string | null = null
  if (raw.format === SAVE_EXPORT_FORMAT) {
    const exportVersion = raw.exportVersion
    if (typeof exportVersion !== 'number' || !Number.isInteger(exportVersion) || exportVersion < 1) {
      return fail(['exportVersion: expected a positive integer'])
    }
    if (exportVersion > SAVE_EXPORT_VERSION) {
      return fail(['exportVersion: unsupported future export version ' + exportVersion + ' (this build supports up to ' + SAVE_EXPORT_VERSION + ')'])
    }
    if (typeof raw.slotId === 'string') slotId = raw.slotId
    if (typeof raw.exportedAt === 'string') exportedAt = raw.exportedAt
    if (!('save' in raw)) return fail(['export: missing save payload'])
    raw = raw.save
  }

  const migrated = migrateSaveDetailed(raw, { now: options.now })
  if (!migrated.ok) return fail(migrated.errors, migrated.warnings)
  return {
    ok: true,
    envelope: migrated.envelope,
    fromVersion: migrated.fromVersion,
    migrated: migrated.migrated,
    slotId,
    exportedAt,
    warnings: migrated.warnings,
    errors: [],
  }
}

// ---------------------------------------------------------------------------
// Synchronous multi-slot store (localStorage / in-memory)
// ---------------------------------------------------------------------------

export class SaveSlotStore {
  readonly storage: SyncKeyValueStorage
  private readonly nowOption: (() => string) | undefined
  private readonly backupRingSize: number
  private readonly maxSlotBytes: number
  private readonly exportApp: string

  constructor(storage: SyncKeyValueStorage, options: SaveSlotStoreOptions = {}) {
    this.storage = storage
    this.nowOption = options.now
    this.backupRingSize = Math.max(0, Math.trunc(options.backupRingSize ?? DEFAULT_BACKUP_RING_SIZE))
    this.maxSlotBytes = options.maxSlotBytes ?? DEFAULT_MAX_SLOT_BYTES
    this.exportApp = options.app ?? SAVE_EXPORT_APP
  }

  private nowString(preferred?: string): string {
    if (isValidDateString(preferred)) return preferred
    if (this.nowOption) {
      try {
        const value = this.nowOption()
        if (isValidDateString(value)) return value
      } catch { /* fall through to Date */ }
    }
    return new Date().toISOString()
  }

  private readRaw(key: string): string | null {
    try {
      return this.storage.getItem(key)
    } catch {
      return null
    }
  }

  private failure(slotId: string, error: string, warnings: string[] = []): SaveSlotSaveResult {
    return { ok: false, slotId, envelope: null, backedUp: false, bytes: 0, error, warnings }
  }

  private readIndex(): string[] {
    const raw = this.readRaw(SLOT_INDEX_KEY)
    if (!raw) return []
    try {
      const parsed: unknown = JSON.parse(raw)
      if (!Array.isArray(parsed)) return []
      const out: string[] = []
      for (const id of parsed) if (typeof id === 'string' && isValidSlotId(id) && id !== AUTO_SLOT_ID && !out.includes(id)) out.push(id)
      return out
    } catch {
      return []
    }
  }

  private writeIndex(ids: string[]): void {
    try {
      this.storage.setItem(SLOT_INDEX_KEY, JSON.stringify(Array.from(new Set(ids))))
    } catch { /* index is best-effort */ }
  }

  private registerSlot(slotId: string): void {
    if (slotId === AUTO_SLOT_ID) return
    const ids = this.readIndex()
    if (!ids.includes(slotId)) this.writeIndex([...ids, slotId])
  }

  private unregisterSlot(slotId: string): void {
    if (slotId === AUTO_SLOT_ID) return
    const ids = this.readIndex().filter((id) => id !== slotId)
    this.writeIndex(ids)
  }

  /** ids known to the store: the four defaults plus any indexed manual slots. */
  slotIds(): string[] {
    const ids: string[] = [...DEFAULT_SLOT_IDS]
    for (const id of this.readIndex()) if (!ids.includes(id)) ids.push(id)
    return ids
  }

  private readBackupRing(slotId: string): BackupRingEntry[] {
    return parseBackupRing(this.readRaw(backupStorageKey(slotId)))
  }

  private appendBackup(slotId: string, envelope: SaveEnvelopeV2, at: string): boolean {
    if (this.backupRingSize <= 0) return false
    const ring = this.readBackupRing(slotId)
    ring.unshift({ at, envelope })
    const clipped = ring.slice(0, this.backupRingSize)
    try {
      this.storage.setItem(backupStorageKey(slotId), serializeBackupRing(clipped))
      return true
    } catch {
      return false
    }
  }

  /** Read a slot (no writes): falls back to the newest valid backup when the main payload is corrupt. */
  loadSlot(slotId: string): SaveSlotLoadResult {
    if (!isValidSlotId(slotId)) return evaluateSlotLoad(slotId, null, [])
    let raw: string | null = null
    try {
      raw = this.storage.getItem(slotStorageKey(slotId))
    } catch (error) {
      return {
        ok: false, slotId, envelope: null, source: null, fromVersion: null, migrated: false,
        recoveredFromBackup: false, backupIndex: null, rawBytes: 0, warnings: [],
        errors: ['storage read failed: ' + errorText(error)], isEmpty: true,
      }
    }
    return evaluateSlotLoad(slotId, raw, this.readBackupRing(slotId))
  }

  summarizeSlot(slotId: string): SaveSlotSummary {
    return summarizeSlotLoad(slotId, this.loadSlot(slotId))
  }

  /** One row per known slot (empty slots are included with isEmpty: true). */
  listSlots(): SaveSlotSummary[] {
    return this.slotIds().map((slotId) => this.summarizeSlot(slotId))
  }

  private persistEnvelope(
    slotId: string,
    envelope: SaveEnvelopeV2,
    options: { backup?: boolean; now?: string; warnings?: string[] } = {},
  ): SaveSlotSaveResult {
    const warnings = options.warnings ? [...options.warnings] : []
    const nowStr = this.nowString(options.now)
    let serialized: string
    try {
      serialized = JSON.stringify(envelope)
    } catch (error) {
      return this.failure(slotId, 'save is not JSON-serialisable: ' + errorText(error), warnings)
    }
    if (serialized.length > this.maxSlotBytes) {
      return this.failure(slotId, 'save too large: ' + serialized.length + ' chars (limit ' + this.maxSlotBytes + ')', warnings)
    }

    let existingRaw: string | null = null
    try {
      existingRaw = this.storage.getItem(slotStorageKey(slotId))
    } catch (error) {
      return this.failure(slotId, 'storage read failed: ' + errorText(error), warnings)
    }

    let backedUp = false
    if (existingRaw !== null) {
      const parsed = migrateSaveDetailed(existingRaw, { now: nowStr })
      if (parsed.ok) {
        if (options.backup !== false) {
          backedUp = this.appendBackup(slotId, parsed.envelope, nowStr)
          if (!backedUp && this.backupRingSize > 0) warnings.push('backup write failed; previous save was not backed up')
        }
      } else {
        // Preserve the unreadable payload before overwriting so the loss is diagnosable, not silent.
        try {
          this.storage.setItem(corruptStorageKey(slotId), JSON.stringify({ at: nowStr, raw: existingRaw }))
        } catch { /* best effort */ }
      }
    }

    try {
      this.storage.setItem(slotStorageKey(slotId), serialized)
    } catch (error) {
      return this.failure(slotId, 'storage write failed: ' + errorText(error), warnings)
    }

    this.registerSlot(slotId)
    return { ok: true, slotId, envelope, backedUp, bytes: serialized.length, warnings }
  }

  /**
   * Build the next envelope for a slot (continuing its lineage when saveId matches) and write it.
   * The previous valid payload is pushed onto the backup ring before being overwritten.
   */
  saveSlot(slotId: string, state: unknown, options: SaveSlotWriteOptions = {}): SaveSlotSaveResult {
    if (!isValidSlotId(slotId)) return this.failure(slotId, 'invalid slot id: ' + String(slotId))
    const nowStr = this.nowString(options.now)
    let existingRaw: string | null = null
    try {
      existingRaw = this.storage.getItem(slotStorageKey(slotId))
    } catch (error) {
      return this.failure(slotId, 'storage read failed: ' + errorText(error))
    }
    let previous: SaveEnvelopeV2 | null = null
    if (existingRaw !== null) {
      const parsed = migrateSaveDetailed(existingRaw, { now: nowStr })
      if (parsed.ok) previous = parsed.envelope
    }
    let envelope: SaveEnvelopeV2
    try {
      envelope = buildSaveEnvelope(state, {
        reason: options.reason ?? 'manual',
        savedAt: options.savedAt,
        now: nowStr,
        previous,
      })
    } catch (error) {
      return this.failure(slotId, errorText(error))
    }
    return this.persistEnvelope(slotId, envelope, { backup: options.backup, now: nowStr })
  }

  /** Write an existing v2 envelope (or a v1 envelope, migrated) without bumping its revision. */
  writeEnvelope(slotId: string, input: unknown, options: SaveSlotWriteOptions = {}): SaveSlotSaveResult {
    if (!isValidSlotId(slotId)) return this.failure(slotId, 'invalid slot id: ' + String(slotId))
    const nowStr = this.nowString(options.now)
    const migrated = migrateSaveDetailed(input, { now: nowStr })
    if (!migrated.ok) return this.failure(slotId, migrated.errors.join('; ') || 'invalid save envelope')
    return this.persistEnvelope(slotId, migrated.envelope, { backup: options.backup, now: nowStr, warnings: migrated.warnings })
  }

  /** Auto-upgrade / recovery write-back used by SaveService.load(): same envelope, keeps revision. */
  healSlot(slotId: string, envelope: SaveEnvelopeV2): SaveSlotSaveResult {
    return this.writeEnvelope(slotId, envelope, { backup: true })
  }

  deleteSlot(slotId: string): boolean {
    if (!isValidSlotId(slotId)) return false
    let removed = false
    for (const key of [slotStorageKey(slotId), backupStorageKey(slotId), corruptStorageKey(slotId)]) {
      try {
        if (this.storage.getItem(key) !== null) removed = true
        this.storage.removeItem(key)
      } catch { /* ignore */ }
    }
    this.unregisterSlot(slotId)
    return removed
  }

  /** Remove all known slots + their backup/corrupt payloads. */
  clearAll(): void {
    for (const slotId of this.slotIds()) this.deleteSlot(slotId)
    try { this.storage.removeItem(SLOT_INDEX_KEY) } catch { /* ignore */ }
  }

  listBackups(slotId: string): SaveBackupSummary[] {
    if (!isValidSlotId(slotId)) return []
    const ring = this.readBackupRing(slotId)
    return ring.map((entry, index) => {
      const valid = validateSaveEnvelope(entry.envelope).ok
      const envelope = entry.envelope as Partial<SaveEnvelopeV2> | null
      const state = envelope && isRecord(envelope.state) ? (envelope.state as Partial<SaveStateV2>) : null
      let bytes = 0
      try { bytes = JSON.stringify(entry.envelope).length } catch { bytes = 0 }
      return {
        index,
        at: entry.at,
        savedAt: typeof envelope?.savedAt === 'string' ? envelope.savedAt : '',
        reason: typeof envelope?.reason === 'string' ? envelope.reason : '',
        revision: state && typeof state.revision === 'number' ? state.revision : 0,
        playtimeSec: state && typeof state.playtimeSec === 'number' ? state.playtimeSec : 0,
        routeId: state && typeof state.routeId === 'string' ? state.routeId : '',
        s: state && typeof state.s === 'number' ? state.s : 0,
        bytes,
        valid,
      }
    })
  }

  /** Restore a backup entry into the slot's main payload (the ring itself is left unchanged). */
  restoreBackup(slotId: string, index = 0): SaveSlotSaveResult {
    if (!isValidSlotId(slotId)) return this.failure(slotId, 'invalid slot id: ' + String(slotId))
    const ring = this.readBackupRing(slotId)
    if (!Number.isInteger(index) || index < 0 || index >= ring.length) {
      return this.failure(slotId, 'backup index out of range: ' + String(index) + ' (available: ' + ring.length + ')')
    }
    const candidate = ring[index].envelope
    const check = migrateSaveDetailed(candidate)
    if (!check.ok) return this.failure(slotId, 'backup #' + index + ' is invalid: ' + check.errors.join('; '))
    return this.persistEnvelope(slotId, check.envelope, { backup: false, now: this.nowString() })
  }

  /** Serialize a slot as a portable export bundle (JSON text). Returns null for an empty slot. */
  exportSlot(slotId: string, options: { exportedAt?: string } = {}): string | null {
    const load = this.loadSlot(slotId)
    if (!load.ok || !load.envelope) return null
    const bundle = createExportBundle(load.envelope, {
      slotId,
      exportedAt: this.nowString(options.exportedAt),
      app: this.exportApp,
    })
    return serializeExportBundle(bundle)
  }

  /** Validate + migrate an exported JSON (bundle or bare envelope) and write it into a slot. */
  importSlot(slotId: string, input: unknown, options: SaveSlotWriteOptions = {}): SaveImportResult {
    const nowStr = this.nowString(options.now)
    const empty: SaveImportResult = {
      ok: false, slotId, envelope: null, backedUp: false, bytes: 0, error: undefined, warnings: [],
      fromVersion: null, migrated: false, exportedAt: null, sourceSlotId: null,
    }
    if (!isValidSlotId(slotId)) return { ...empty, error: 'invalid slot id: ' + String(slotId) }
    const parsed = parseSaveExport(input, { now: nowStr })
    if (!parsed.ok || !parsed.envelope) {
      return { ...empty, error: parsed.errors.join('; ') || 'invalid save import', warnings: parsed.warnings }
    }
    const result = this.persistEnvelope(slotId, parsed.envelope, {
      backup: options.backup,
      now: nowStr,
      warnings: parsed.warnings,
    })
    return {
      ...result,
      fromVersion: parsed.fromVersion,
      migrated: parsed.migrated,
      exportedAt: parsed.exportedAt,
      sourceSlotId: parsed.slotId,
    }
  }
}

// ---------------------------------------------------------------------------
// IndexedDB adapter (async key-value) + async store
// ---------------------------------------------------------------------------

function defaultIndexedDbFactory(): IDBFactory | null {
  try {
    const candidate = (globalThis as { indexedDB?: IDBFactory }).indexedDB
    return candidate ?? null
  } catch {
    return null
  }
}

export interface IndexedDbAdapterOptions {
  dbName?: string
  storeName?: string
  version?: number
  /** Injectable factory (tests) — defaults to globalThis.indexedDB. */
  factory?: IDBFactory | null
}

/**
 * Promise-based key-value adapter on top of IndexedDB (database 'shuyou-ts-save', object store 'kv').
 * When indexedDB is unavailable (Node, restricted private mode) isAvailable() is false and every
 * operation rejects with a clear error; no globals are touched at construction time.
 */
export class IndexedDbSaveAdapter implements AsyncKeyValueStorage {
  readonly dbName: string
  readonly storeName: string
  readonly version: number
  private readonly factory: IDBFactory | null
  private dbPromise: Promise<IDBDatabase> | null = null

  constructor(options: IndexedDbAdapterOptions = {}) {
    this.dbName = options.dbName ?? 'shuyou-ts-save'
    this.storeName = options.storeName ?? 'kv'
    this.version = options.version ?? 1
    this.factory = options.factory !== undefined ? options.factory : defaultIndexedDbFactory()
  }

  isAvailable(): boolean {
    return this.factory !== null
  }

  private openDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise
    if (!this.factory) return Promise.reject(new Error('indexedDB is not available in this environment'))
    const factory = this.factory
    const request = factory.open(this.dbName, this.version)
    const promise = new Promise<IDBDatabase>((resolve, reject) => {
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(this.storeName)) db.createObjectStore(this.storeName)
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('indexedDB open failed'))
      request.onblocked = () => reject(new Error('indexedDB open blocked'))
    })
    this.dbPromise = promise
    promise.catch(() => { if (this.dbPromise === promise) this.dbPromise = null })
    return promise
  }

  private runRequest<T>(mode: IDBTransactionMode, build: (store: IDBObjectStore) => IDBRequest): Promise<T> {
    return this.openDb().then((db) => new Promise<T>((resolve, reject) => {
      const tx = db.transaction(this.storeName, mode)
      let request: IDBRequest
      try {
        request = build(tx.objectStore(this.storeName))
      } catch (error) {
        reject(error)
        return
      }
      request.onsuccess = () => resolve(request.result as T)
      request.onerror = () => reject(request.error ?? new Error('indexedDB request failed'))
      tx.onabort = () => reject(tx.error ?? new Error('indexedDB transaction aborted'))
    }))
  }

  async getItem(key: string): Promise<string | null> {
    const result = await this.runRequest<unknown>('readonly', (store) => store.get(key))
    return result === undefined || result === null ? null : String(result)
  }

  async setItem(key: string, value: string): Promise<void> {
    await this.runRequest<void>('readwrite', (store) => store.put(value, key))
  }

  async removeItem(key: string): Promise<void> {
    await this.runRequest<void>('readwrite', (store) => store.delete(key))
  }

  async keys(): Promise<string[]> {
    const result = await this.runRequest<IDBValidKey[]>('readonly', (store) => store.getAllKeys())
    return Array.isArray(result) ? result.map((key) => String(key)) : []
  }

  async close(): Promise<void> {
    if (!this.dbPromise) return
    const promise = this.dbPromise
    this.dbPromise = null
    try {
      const db = await promise
      db.close()
    } catch { /* nothing to close */ }
  }
}

/**
 * Async multi-slot store backed by an AsyncKeyValueStorage (normally IndexedDbSaveAdapter).
 *
 * Each operation snapshots the whole save keyspace (adapter.keys() required), reuses the exact
 * same SaveSlotStore semantics on an in-memory map, then flushes only the keys that changed.
 * Operations are serialized per store instance. This is the opt-in async backend for E-EXIT-2;
 * the game's default synchronous path stays on localStorage (see SaveService).
 */
export class IndexedDbSaveStore {
  readonly adapter: AsyncKeyValueStorage
  private readonly options: SaveSlotStoreOptions
  private chain: Promise<void> = Promise.resolve()

  constructor(adapter: AsyncKeyValueStorage, options: SaveSlotStoreOptions = {}) {
    this.adapter = adapter
    this.options = options
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.chain.then(task, task)
    this.chain = run.then(() => undefined, () => undefined)
    return run
  }

  private async snapshot(): Promise<MemoryStorageAdapter> {
    const map = new Map<string, string>()
    const keys = typeof this.adapter.keys === 'function' ? await this.adapter.keys() : []
    for (const key of keys) {
      const value = await this.adapter.getItem(key)
      if (value !== null) map.set(key, value)
    }
    return createMemoryStorage(map)
  }

  private withStore<T>(fn: (store: SaveSlotStore) => T): Promise<T> {
    return this.enqueue(async () => {
      const memory = await this.snapshot()
      const before = new Map(memory.map)
      const store = new SaveSlotStore(memory, this.options)
      const result = fn(store)
      for (const [key, value] of memory.map) {
        if (before.get(key) !== value) await this.adapter.setItem(key, value)
      }
      for (const key of before.keys()) {
        if (!memory.map.has(key)) await this.adapter.removeItem(key)
      }
      return result
    })
  }

  async slotIds(): Promise<string[]> {
    return this.withStore((store) => store.slotIds())
  }

  async listSlots(): Promise<SaveSlotSummary[]> {
    return this.withStore((store) => store.listSlots())
  }

  async loadSlot(slotId: string): Promise<SaveSlotLoadResult> {
    return this.withStore((store) => store.loadSlot(slotId))
  }

  async saveSlot(slotId: string, state: unknown, options: SaveSlotWriteOptions = {}): Promise<SaveSlotSaveResult> {
    try {
      return await this.withStore((store) => store.saveSlot(slotId, state, options))
    } catch (error) {
      return { ok: false, slotId, envelope: null, backedUp: false, bytes: 0, error: 'indexedDB write failed: ' + errorText(error), warnings: [] }
    }
  }

  async writeEnvelope(slotId: string, input: unknown, options: SaveSlotWriteOptions = {}): Promise<SaveSlotSaveResult> {
    try {
      return await this.withStore((store) => store.writeEnvelope(slotId, input, options))
    } catch (error) {
      return { ok: false, slotId, envelope: null, backedUp: false, bytes: 0, error: 'indexedDB write failed: ' + errorText(error), warnings: [] }
    }
  }

  async deleteSlot(slotId: string): Promise<boolean> {
    return this.withStore((store) => store.deleteSlot(slotId))
  }

  async listBackups(slotId: string): Promise<SaveBackupSummary[]> {
    return this.withStore((store) => store.listBackups(slotId))
  }

  async restoreBackup(slotId: string, index = 0): Promise<SaveSlotSaveResult> {
    try {
      return await this.withStore((store) => store.restoreBackup(slotId, index))
    } catch (error) {
      return { ok: false, slotId, envelope: null, backedUp: false, bytes: 0, error: 'indexedDB write failed: ' + errorText(error), warnings: [] }
    }
  }

  async exportSlot(slotId: string, options: { exportedAt?: string } = {}): Promise<string | null> {
    return this.withStore((store) => store.exportSlot(slotId, options))
  }

  async importSlot(slotId: string, input: unknown, options: SaveSlotWriteOptions = {}): Promise<SaveImportResult> {
    try {
      return await this.withStore((store) => store.importSlot(slotId, input, options))
    } catch (error) {
      return {
        ok: false, slotId, envelope: null, backedUp: false, bytes: 0, error: 'indexedDB write failed: ' + errorText(error),
        warnings: [], fromVersion: null, migrated: false, exportedAt: null, sourceSlotId: null,
      }
    }
  }

  async clearAll(): Promise<void> {
    await this.withStore((store) => store.clearAll())
  }
}
