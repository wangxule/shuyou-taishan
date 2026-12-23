/**
 * Game-facing save facade (E-EXIT-2, task-82).
 *
 * The old synchronous API is unchanged:
 *   const svc = new SaveService(storage?)
 *   svc.save(state, reason) -> envelope | null
 *   svc.load()              -> envelope | null
 *   svc.clear()
 * and the auto slot still lives at localStorage key 'shuyou-ts.save.v1' with the same state shape
 * (worldVersion / playtimeSec / routeId / s / flags / stamps / inventory / quests + optional
 * gameplay / timeWeather / npcSchedule). Existing e2e reads that key directly and keeps working.
 *
 * What changed with task-82:
 * - SAVE_VERSION is 2. v1 envelopes are accepted by migrateSave()/load() and upgraded in place.
 * - Every write stores a v2 envelope: checksum + migration log + state lineage fields
 *   (stateVersion / saveId / createdAt / revision).
 * - Before overwriting a slot the previous valid payload is pushed onto a rolling backup ring;
 *   a corrupt main payload falls back to the newest valid backup (load) and is healed on read.
 * - Multi-slot helpers (slot-1..slot-3, extra slot-<id>), export/import JSON and backup restore
 *   are exposed here and on the underlying SaveSlotStore.
 *
 * The optional IndexedDB backend (IndexedDbSaveAdapter + IndexedDbSaveStore) lives in
 * saveStore.ts and is async; the game's default path stays synchronous localStorage so all
 * existing e2e flows remain unchanged.
 */
import {
  SAVE_FORMAT,
  SAVE_VERSION,
  LEGACY_SAVE_VERSION,
  SAVE_MIGRATIONS,
  newSaveState,
  migrateSave,
  migrateSaveDetailed,
  migrateV1ToV2,
  validateSaveEnvelope,
  validateSaveState,
  saveStateChecksum,
  buildSaveEnvelope,
  createSaveId,
  stableStringify,
  hashString64,
  isRecord,
  isValidDateString,
} from './saveMigration.ts'
import type {
  AnySaveEnvelope,
  BuildEnvelopeOptions,
  MigrateOptions,
  SaveEnvelope,
  SaveEnvelopeV1,
  SaveEnvelopeV2,
  SaveMigrationRecord,
  SaveMigrationResult,
  SaveStateNormalizeContext,
  SaveStateV1,
  SaveStateV2,
  SaveValidationResult,
} from './saveMigration.ts'
import {
  AUTO_SLOT_ID,
  DEFAULT_SLOT_IDS,
  LEGACY_SAVE_KEY,
  SAVE_EXPORT_FORMAT,
  SAVE_EXPORT_VERSION,
  SAVE_EXPORT_APP,
  SaveSlotStore,
  IndexedDbSaveAdapter,
  IndexedDbSaveStore,
  createMemoryStorage,
  createExportBundle,
  evaluateSlotLoad,
  getDefaultSyncStorage,
  isValidSlotId,
  parseSaveExport,
  parseBackupRing,
  serializeExportBundle,
  serializeBackupRing,
  summarizeSlotLoad,
  slotStorageKey,
  backupStorageKey,
  corruptStorageKey,
} from './saveStore.ts'
import type {
  AsyncKeyValueStorage,
  BackupRingEntry,
  IndexedDbAdapterOptions,
  MemoryStorageAdapter,
  SaveBackupSummary,
  SaveExportBundle,
  SaveExportParseResult,
  SaveImportResult,
  SaveSlotLoadResult,
  SaveSlotSaveResult,
  SaveSlotStoreOptions,
  SaveSlotSummary,
  SaveSlotWriteOptions,
  SyncKeyValueStorage,
} from './saveStore.ts'

export {
  SAVE_FORMAT,
  SAVE_VERSION,
  LEGACY_SAVE_VERSION,
  SAVE_MIGRATIONS,
  newSaveState,
  migrateSave,
  migrateSaveDetailed,
  migrateV1ToV2,
  validateSaveEnvelope,
  validateSaveState,
  saveStateChecksum,
  buildSaveEnvelope,
  createSaveId,
  stableStringify,
  hashString64,
  isRecord,
  isValidDateString,
}

export type {
  AnySaveEnvelope,
  BuildEnvelopeOptions,
  MigrateOptions,
  SaveEnvelope,
  SaveEnvelopeV1,
  SaveEnvelopeV2,
  SaveMigrationRecord,
  SaveMigrationResult,
  SaveStateNormalizeContext,
  SaveStateV1,
  SaveStateV2,
  SaveValidationResult,
}

export {
  AUTO_SLOT_ID,
  DEFAULT_SLOT_IDS,
  LEGACY_SAVE_KEY,
  SAVE_EXPORT_FORMAT,
  SAVE_EXPORT_VERSION,
  SAVE_EXPORT_APP,
  SaveSlotStore,
  IndexedDbSaveAdapter,
  IndexedDbSaveStore,
  createMemoryStorage,
  createExportBundle,
  evaluateSlotLoad,
  getDefaultSyncStorage,
  isValidSlotId,
  parseSaveExport,
  parseBackupRing,
  serializeExportBundle,
  serializeBackupRing,
  summarizeSlotLoad,
  slotStorageKey,
  backupStorageKey,
  corruptStorageKey,
}

export type {
  AsyncKeyValueStorage,
  BackupRingEntry,
  IndexedDbAdapterOptions,
  MemoryStorageAdapter,
  SaveBackupSummary,
  SaveExportBundle,
  SaveExportParseResult,
  SaveImportResult,
  SaveSlotLoadResult,
  SaveSlotSaveResult,
  SaveSlotStoreOptions,
  SaveSlotSummary,
  SaveSlotWriteOptions,
  SyncKeyValueStorage,
}

export interface SaveServiceLoadOptions {
  /** Auto-upgrade migrated / backup-recovered payloads back into the slot (default true). */
  heal?: boolean
}

/**
 * Synchronous save service over a Storage-like object (defaults to globalThis.localStorage).
 * Every slot method returns a plain value; failures never throw and leave existing data intact.
 */
export class SaveService {
  /** Legacy auto-slot key, kept for e2e and old readers. */
  readonly key = LEGACY_SAVE_KEY
  private readonly storage: SyncKeyValueStorage | null
  readonly store: SaveSlotStore | null
  /** Last save/load failure message (null after a success). */
  lastError: string | null = null
  /** Warnings from the most recent load (migration repairs, backup recovery, ...). */
  lastLoadWarnings: string[] = []

  constructor(storage: SyncKeyValueStorage | null = getDefaultSyncStorage()) {
    this.storage = storage
    this.store = storage ? new SaveSlotStore(storage) : null
  }

  /** Auto-slot save (same signature/semantics as before; writes a v2 envelope). */
  save(state: SaveStateV2 | SaveStateV1 | unknown, reason = 'manual'): SaveEnvelopeV2 | null {
    return this.saveSlot(AUTO_SLOT_ID, state, reason)
  }

  /**
   * Auto-slot load. Accepts v1 or v2 payloads; a corrupt main payload falls back to the newest
   * valid backup. Migrated / recovered payloads are written back (heal) on a best-effort basis.
   */
  load(options: SaveServiceLoadOptions = {}): SaveEnvelopeV2 | null {
    if (!this.store) {
      this.lastError = 'storage unavailable'
      this.lastLoadWarnings = []
      return null
    }
    const load = this.store.loadSlot(AUTO_SLOT_ID)
    this.lastLoadWarnings = [...load.warnings]
    if (!load.ok || !load.envelope) {
      this.lastError = load.isEmpty ? null : (load.errors.join('; ') || 'load failed')
      return null
    }
    if (options.heal !== false && (load.migrated || load.recoveredFromBackup)) {
      try {
        this.store.healSlot(AUTO_SLOT_ID, load.envelope)
      } catch { /* load still succeeds; the next write will try again */ }
    }
    this.lastError = null
    return load.envelope
  }

  /** Clear the auto slot (main + backups). Other manual slots are untouched. */
  clear(): void {
    if (!this.store) return
    this.store.deleteSlot(AUTO_SLOT_ID)
    this.lastError = null
    this.lastLoadWarnings = []
  }

  // ---- multi-slot helpers (same envelope semantics; slot 'auto' === save()/load()) ----

  saveSlot(slotId: string, state: SaveStateV2 | SaveStateV1 | unknown, reason = 'manual', options: { savedAt?: string } = {}): SaveEnvelopeV2 | null {
    if (!this.store) {
      this.lastError = 'storage unavailable'
      return null
    }
    const result = this.store.saveSlot(slotId, state, { reason, savedAt: options.savedAt })
    if (!result.ok || !result.envelope) {
      this.lastError = result.error ?? 'save failed'
      return null
    }
    this.lastError = null
    return result.envelope
  }

  loadSlot(slotId: string, options: SaveServiceLoadOptions = {}): SaveEnvelopeV2 | null {
    if (!this.store) {
      this.lastError = 'storage unavailable'
      return null
    }
    const load = this.store.loadSlot(slotId)
    this.lastLoadWarnings = [...load.warnings]
    if (!load.ok || !load.envelope) {
      this.lastError = load.isEmpty ? null : (load.errors.join('; ') || 'load failed')
      return null
    }
    if (options.heal !== false && (load.migrated || load.recoveredFromBackup)) {
      try {
        this.store.healSlot(slotId, load.envelope)
      } catch { /* non-fatal */ }
    }
    this.lastError = null
    return load.envelope
  }

  listSlots(): SaveSlotSummary[] {
    return this.store ? this.store.listSlots() : []
  }

  deleteSlot(slotId: string): boolean {
    return this.store ? this.store.deleteSlot(slotId) : false
  }

  listBackups(slotId: string = AUTO_SLOT_ID): SaveBackupSummary[] {
    return this.store ? this.store.listBackups(slotId) : []
  }

  restoreBackup(slotId: string = AUTO_SLOT_ID, index = 0): SaveEnvelopeV2 | null {
    if (!this.store) {
      this.lastError = 'storage unavailable'
      return null
    }
    const result = this.store.restoreBackup(slotId, index)
    if (!result.ok || !result.envelope) {
      this.lastError = result.error ?? 'restore failed'
      return null
    }
    this.lastError = null
    return result.envelope
  }

  /** Export the auto slot as a JSON bundle string (null when empty). */
  exportSave(options: { exportedAt?: string } = {}): string | null {
    return this.store ? this.store.exportSlot(AUTO_SLOT_ID, options) : null
  }

  /** Import a JSON bundle / bare envelope into the auto slot. */
  importSave(input: unknown): SaveImportResult {
    return this.importSlot(AUTO_SLOT_ID, input)
  }

  exportSlot(slotId: string, options: { exportedAt?: string } = {}): string | null {
    return this.store ? this.store.exportSlot(slotId, options) : null
  }

  importSlot(slotId: string, input: unknown): SaveImportResult {
    const empty: SaveImportResult = {
      ok: false, slotId, envelope: null, backedUp: false, bytes: 0, error: 'storage unavailable', warnings: [],
      fromVersion: null, migrated: false, exportedAt: null, sourceSlotId: null,
    }
    if (!this.store) {
      this.lastError = 'storage unavailable'
      return empty
    }
    const result = this.store.importSlot(slotId, input)
    this.lastError = result.ok ? null : (result.error ?? 'import failed')
    this.lastLoadWarnings = [...result.warnings]
    return result
  }
}
