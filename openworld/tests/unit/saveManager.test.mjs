/**
 * F save manager UI unit tests (task-87).
 * Pure logic: slot labels/formatting, export filenames, import error feedback,
 * active-slot storage helpers, the slot/backup view model (over a real SaveSlotStore
 * on in-memory storage), default import target and source-level wiring guards.
 * Run: node --experimental-strip-types --test tests/unit/saveManager.test.mjs
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  SaveSlotStore, createMemoryStorage, AUTO_SLOT_ID, DEFAULT_SLOT_IDS,
} from '../../src/core/saveStore.ts'
import { SaveService, newSaveState } from '../../src/core/saveService.ts'
import {
  ACTIVE_SLOT_STORAGE_KEY, SAVE_STATUS_DEFAULT,
  saveSlotLabel, formatSaveTime, formatPlaytime, formatSaveBytes, saveExportFilename,
  splitValidationErrors, describeImportResult, readActiveSlotId, writeActiveSlotId,
  nextActiveSlotAfterDelete, buildBackupRows, buildSaveManagerModel,
  pickDefaultImportTarget,
} from '../../src/ui/saveManager.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const APP_SRC = readFileSync(resolve(ROOT, 'src/game/app.ts'), 'utf8')
const PANEL_SRC = readFileSync(resolve(ROOT, 'src/ui/settingsPanel.ts'), 'utf8')
const SAVE_SRC = readFileSync(resolve(ROOT, 'src/ui/saveManager.ts'), 'utf8')

const NOW = '2026-12-20T03:00:00.000Z'
const memoryStore = (opts = {}) => createMemoryStorage(opts.seed)
const stateOf = (over = {}) => ({ ...newSaveState('world.v2', { now: NOW, saveId: 'save-test-lineage' }), ...over })
const viewFrom = (store, activeSlotId = 'auto') => {
  const slots = store.listSlots()
  const backups = {}
  for (const s of slots) backups[s.slotId] = store.listBackups(s.slotId)
  return { activeSlotId, slots, backups, storageAvailable: true }
}

// ---------------------------------------------------------------------------
// Formatting / labels
// ---------------------------------------------------------------------------

test('save ui: saveSlotLabel covers auto, numbered and custom slot ids', () => {
  assert.equal(saveSlotLabel('auto'), '自动存档')
  assert.equal(saveSlotLabel('slot-1'), '存档 1')
  assert.equal(saveSlotLabel('slot-12'), '存档 12')
  assert.equal(saveSlotLabel('slot-custom_1'), 'slot-custom_1')
  assert.equal(saveSlotLabel(''), '存档')
  assert.equal(saveSlotLabel(AUTO_SLOT_ID), '自动存档')
  assert.deepEqual([...DEFAULT_SLOT_IDS], ['auto', 'slot-1', 'slot-2', 'slot-3'])
})

test('save ui: formatSaveTime handles invalid + formats local date deterministically', () => {
  assert.equal(formatSaveTime(null), '—')
  assert.equal(formatSaveTime(undefined), '—')
  assert.equal(formatSaveTime('not-a-date'), '—')
  assert.equal(formatSaveTime('', 'fallback'), 'fallback')
  const iso = '2026-12-20T03:04:05.000Z'
  const d = new Date(iso)
  const p = (n) => String(n).padStart(2, '0')
  const expected = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds())
  assert.equal(formatSaveTime(iso), expected)
  assert.match(formatSaveTime(iso), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
})

test('save ui: formatPlaytime and formatSaveBytes edge cases', () => {
  assert.equal(formatPlaytime(0), '0 秒')
  assert.equal(formatPlaytime(45), '45 秒')
  assert.equal(formatPlaytime(65), '1 分 05 秒')
  assert.equal(formatPlaytime(3600), '1 小时 00 分')
  assert.equal(formatPlaytime(3725), '1 小时 02 分')
  assert.equal(formatPlaytime(-5), '0 秒')
  assert.equal(formatPlaytime(NaN), '0 秒')
  assert.equal(formatSaveBytes(0), '0 B')
  assert.equal(formatSaveBytes(512), '512 B')
  assert.equal(formatSaveBytes(1536), '1.5 KB')
  assert.equal(formatSaveBytes(2.5 * 1024 * 1024), '2.50 MB')
  assert.equal(formatSaveBytes(NaN), '0 B')
})

test('save ui: saveExportFilename is deterministic, safe and timestamped', () => {
  assert.equal(saveExportFilename('auto', new Date('2026-12-20T03:04:05.000Z')), 'shuyou-taishan-save-auto-20261220T030405Z.json')
  assert.equal(saveExportFilename('slot-2', '2026-01-02T03:04:05.000Z'), 'shuyou-taishan-save-slot-2-20260102T030405Z.json')
  assert.equal(saveExportFilename('slot a/b', new Date('2026-01-02T03:04:05.000Z')), 'shuyou-taishan-save-slot_a_b-20260102T030405Z.json')
  assert.match(saveExportFilename('auto', new Date()), /^shuyou-taishan-save-auto-\d{8}T\d{6}Z\.json$/)
})

test('save ui: splitValidationErrors splits normalized store errors and de-dupes', () => {
  assert.deepEqual(splitValidationErrors('a: 1; b: 2'), ['a: 1', 'b: 2'])
  assert.deepEqual(splitValidationErrors('a: 1; a: 1'), ['a: 1'])
  assert.deepEqual(splitValidationErrors(''), [])
  assert.deepEqual(splitValidationErrors(undefined), [])
  assert.deepEqual(splitValidationErrors(['x', ' y ', 'x']), ['x', 'y'])
})

// ---------------------------------------------------------------------------
// Active-slot storage helpers
// ---------------------------------------------------------------------------

test('save ui: active slot defaults to auto, round-trips, rejects garbage, tolerates throwing storage', () => {
  const storage = memoryStore()
  assert.equal(readActiveSlotId(storage), 'auto')
  assert.equal(writeActiveSlotId('slot-2', storage), true)
  assert.equal(storage.getItem(ACTIVE_SLOT_STORAGE_KEY), 'slot-2')
  assert.equal(readActiveSlotId(storage), 'slot-2')
  assert.equal(readActiveSlotId(storage, ['auto', 'slot-1', 'slot-2', 'slot-3']), 'slot-2')
  assert.equal(readActiveSlotId(storage, ['auto', 'slot-1']), 'auto', 'unknown to the known list → auto')
  storage.setItem(ACTIVE_SLOT_STORAGE_KEY, 'not a slot id!')
  assert.equal(readActiveSlotId(storage), 'auto')
  storage.setItem(ACTIVE_SLOT_STORAGE_KEY, 'slot-9')
  assert.equal(readActiveSlotId(storage), 'slot-9')
  assert.equal(writeActiveSlotId('bad id', storage), false)
  assert.equal(readActiveSlotId(storage), 'slot-9')
  const throwing = { getItem() { throw new Error('denied') }, setItem() { throw new Error('denied') } }
  assert.equal(readActiveSlotId(throwing), 'auto')
  assert.equal(writeActiveSlotId('slot-1', throwing), false)
  assert.equal(readActiveSlotId(null), 'auto')
  assert.equal(writeActiveSlotId('slot-1', null), false)
})

test('save ui: nextActiveSlotAfterDelete only changes when the active slot is deleted', () => {
  assert.equal(nextActiveSlotAfterDelete('slot-1', 'slot-1'), 'auto')
  assert.equal(nextActiveSlotAfterDelete('auto', 'auto'), 'auto')
  assert.equal(nextActiveSlotAfterDelete('slot-1', 'slot-2'), 'slot-1')
  assert.equal(nextActiveSlotAfterDelete('auto', 'slot-1'), 'auto')
})

// ---------------------------------------------------------------------------
// Import feedback
// ---------------------------------------------------------------------------

test('save ui: describeImportResult reports success, migration and validation error lines', () => {
  const store = new SaveSlotStore(memoryStore(), { now: () => NOW })
  store.saveSlot('auto', stateOf({ s: 100 }), { reason: 'seed', now: NOW })
  const json = store.exportSlot('auto', { exportedAt: NOW })
  const good = store.importSlot('slot-1', json)
  const ok = describeImportResult(good, 'slot-1')
  assert.equal(ok.ok, true)
  assert.match(ok.message, /导入成功/)
  assert.match(ok.message, /存档 1/)
  assert.match(ok.message, /revision 1/)
  assert.match(ok.message, /s 100\.0 m/)
  assert.deepEqual(ok.details, [])

  const bad = store.importSlot('slot-2', '{"saveVersion":2,BROKEN')
  const badFb = describeImportResult(bad, 'slot-2')
  assert.equal(badFb.ok, false)
  assert.match(badFb.message, /导入失败/)
  assert.match(badFb.message, /存档 2/)
  assert.ok(badFb.details.some((d) => /invalid JSON/.test(d)), JSON.stringify(badFb.details))

  const future = JSON.parse(json)
  future.exportVersion = 99
  const fut = describeImportResult(store.importSlot('slot-2', JSON.stringify(future)), 'slot-2')
  assert.equal(fut.ok, false)
  assert.ok(fut.details.some((d) => /exportVersion/.test(d)), JSON.stringify(fut.details))

  const tampered = JSON.parse(json)
  tampered.save.state.s = 999
  const tam = describeImportResult(store.importSlot('slot-2', JSON.stringify(tampered)), 'slot-2')
  assert.equal(tam.ok, false)
  assert.ok(tam.details.some((d) => /checksum/.test(d)), JSON.stringify(tam.details))

  // Failed imports never touch the target slot.
  assert.equal(store.loadSlot('slot-2').isEmpty, true)
})

test('save ui: describeImportResult reports v1 → v2 migration and warnings', () => {
  const store = new SaveSlotStore(memoryStore(), { now: () => NOW })
  const v1 = { saveVersion: 1, savedAt: '2026-01-01T00:00:00.000Z', reason: 'old', state: { worldVersion: 'world.v2', playtimeSec: 5, routeId: 'street', s: 12, flags: {}, stamps: [], inventory: {}, quests: {} } }
  const result = store.importSlot('slot-3', JSON.stringify(v1))
  assert.equal(result.ok, true)
  const fb = describeImportResult(result, 'slot-3')
  assert.equal(fb.ok, true)
  assert.match(fb.message, /v1 → v2 已迁移/)
  assert.match(fb.message, /存档 3/)
})

// ---------------------------------------------------------------------------
// View model over a real SaveSlotStore
// ---------------------------------------------------------------------------

test('save ui: empty view → 4 empty rows, auto active, import target is first empty manual slot', () => {
  const store = new SaveSlotStore(memoryStore(), { now: () => NOW })
  const view = viewFrom(store)
  const model = buildSaveManagerModel(view)
  assert.equal(model.rows.length, 4)
  assert.equal(model.activeSlotId, 'auto')
  assert.equal(model.activeLabel, '自动存档')
  assert.equal(model.usedSlots, 0)
  assert.equal(model.totalSlots, 4)
  assert.deepEqual(model.rows.map((r) => r.slotId), ['auto', 'slot-1', 'slot-2', 'slot-3'])
  assert.deepEqual(model.rows.map((r) => r.status), ['empty', 'empty', 'empty', 'empty'])
  assert.equal(model.rows[0].isActive, true)
  assert.equal(model.rows[0].canSwitch, false)
  assert.equal(model.rows[0].canExport, false)
  assert.equal(model.rows[0].canDelete, false)
  assert.equal(model.rows[1].canSwitch, true)
  assert.equal(model.rows[1].label, '存档 1')
  assert.match(model.summary, /当前槽：自动存档/)
  assert.match(model.summary, /已用 0 \/ 4 槽/)
  assert.equal(pickDefaultImportTarget(view), 'slot-1')
})

test('save ui: model reflects saved slots, active marker, backups and formatting', () => {
  const store = new SaveSlotStore(memoryStore(), { now: () => NOW })
  store.saveSlot('auto', stateOf({ s: 10, playtimeSec: 65 }), { reason: 'auto-save', now: NOW })
  store.saveSlot('slot-1', stateOf({ s: 20, playtimeSec: 3725 }), { reason: 'manual-1', now: NOW })
  store.saveSlot('slot-2', stateOf({ s: 30 }), { reason: 'manual-2', now: NOW })
  store.saveSlot('slot-2', stateOf({ s: 31 }), { reason: 'manual-2b', now: NOW })
  const view = viewFrom(store, 'slot-1')
  const model = buildSaveManagerModel(view)
  assert.equal(model.activeSlotId, 'slot-1')
  assert.equal(model.usedSlots, 3)
  const auto = model.rows[0]
  const one = model.rows[1]
  const two = model.rows[2]
  assert.equal(auto.status, 'saved')
  assert.equal(auto.isActive, false)
  assert.equal(auto.canSwitch, true)
  assert.equal(auto.canExport, true)
  assert.equal(auto.canDelete, true)
  assert.equal(auto.s, 10)
  assert.equal(auto.sText, '10.0 m')
  assert.equal(auto.playtimeText, '1 分 05 秒')
  assert.equal(auto.revision, 1)
  assert.match(auto.metaText, /存档时间 /)
  assert.match(auto.noteText, /原因 auto-save/)
  assert.match(auto.metaText, /路线 street/)
  assert.ok(auto.bytes > 0 && /B|KB/.test(auto.bytesText))
  assert.equal(one.status, 'active')
  assert.equal(one.isActive, true)
  assert.equal(one.canSwitch, false)
  assert.equal(one.playtimeText, '1 小时 02 分')
  assert.equal(two.status, 'saved')
  assert.equal(two.revision, 2)
  assert.equal(two.backupCount, 1)
  assert.equal(view.backups['slot-2'].length, 1)
  assert.equal(model.rows[3].isEmpty, true)
  assert.match(model.summary, /当前槽：存档 1/)
  assert.match(model.summary, /已用 3 \/ 4 槽/)
  // Default import target skips the active slot-1: slot-3 is the first empty manual slot.
  assert.equal(pickDefaultImportTarget(view), 'slot-3')
})

test('save ui: backup rows expose ring metadata and default target falls back when all manual slots are used', () => {
  const store = new SaveSlotStore(memoryStore(), { now: () => NOW })
  for (const id of ['slot-1', 'slot-2', 'slot-3']) store.saveSlot(id, stateOf({ s: 1 }), { now: NOW })
  store.saveSlot('slot-1', stateOf({ s: 2 }), { now: NOW })
  const view = viewFrom(store, 'slot-1')
  const model = buildSaveManagerModel(view)
  const rows = model.rows[1].backups
  assert.equal(rows.length, 1)
  assert.equal(rows[0].index, 0)
  assert.equal(rows[0].label, '#1')
  assert.equal(rows[0].revision, 1)
  assert.equal(rows[0].s, 1)
  assert.equal(rows[0].valid, true)
  assert.equal(rows[0].sText, '1.0 m')
  assert.ok(rows[0].bytes > 0)
  assert.equal(view.backups['slot-1'].length, 1)
  // All manual slots are used and slot-1 is active → another manual slot is the default target.
  assert.equal(pickDefaultImportTarget(view), 'slot-2')
  assert.equal(buildBackupRows(undefined).length, 0)
  assert.equal(buildBackupRows([]).length, 0)
})

test('save ui: corrupt slot → corrupt row with error, recovered-from-backup note, and export still works via backup', () => {
  const storage = memoryStore()
  const store = new SaveSlotStore(storage, { now: () => NOW })
  store.saveSlot('auto', stateOf({ s: 100 }), { now: NOW })
  store.saveSlot('auto', stateOf({ s: 200 }), { now: NOW })
  storage.setItem('shuyou-ts.save.v1', '{"saveVersion":2,BROKEN')
  const view = viewFrom(store)
  const model = buildSaveManagerModel(view)
  const auto = model.rows[0]
  assert.equal(auto.status, 'active')
  assert.equal(auto.valid, true)
  assert.equal(auto.recoveredFromBackup, true)
  assert.match(auto.noteText, /回退到备份/)
  assert.equal(auto.s, 100)
  // Corrupt without any backup → corrupt row with the validation error attached.
  storage.setItem('shuyou-ts.save.slot.slot-1', 'not json at all')
  const view2 = viewFrom(store)
  const model2 = buildSaveManagerModel(view2)
  const bad = model2.rows[1]
  assert.equal(bad.status, 'corrupt')
  assert.equal(bad.valid, false)
  assert.equal(bad.canExport, false)
  assert.equal(bad.canDelete, true)
  assert.ok(bad.error.length > 0)
  assert.match(bad.metaText, /主档无法读取/)
})

test('save ui: model tolerates malformed views and missing backup lists', () => {
  const model = buildSaveManagerModel({ activeSlotId: '', slots: [], backups: {}, storageAvailable: false })
  assert.equal(model.rows.length, 0)
  assert.equal(model.usedSlots, 0)
  assert.match(model.summary, /localStorage 不可用/)
  assert.equal(model.activeLabel, '自动存档')
  const model2 = buildSaveManagerModel({ activeSlotId: 'slot-2', slots: undefined, backups: undefined, storageAvailable: true })
  assert.equal(model2.rows.length, 0)
})

test('save ui: export/import/backup/delete round-trip through the store used by the panel callbacks', () => {
  const storage = memoryStore()
  const store = new SaveSlotStore(storage, { now: () => NOW })
  store.saveSlot('auto', stateOf({ s: 111 }), { now: NOW })
  const json = store.exportSlot('auto', { exportedAt: NOW })
  const parsed = JSON.parse(json)
  assert.equal(parsed.format, 'shuyou-ts.save.export')
  assert.equal(parsed.exportVersion, 1)
  assert.equal(parsed.slotId, 'auto')
  // Import the downloaded JSON into slot-1.
  const imp = store.importSlot('slot-1', json)
  assert.equal(imp.ok, true)
  assert.equal(store.loadSlot('slot-1').envelope.state.s, 111)
  // Overwrite slot-1 → its old payload enters the backup ring.
  store.saveSlot('slot-1', stateOf({ s: 222 }), { now: NOW })
  assert.equal(store.listBackups('slot-1').length, 1)
  assert.equal(store.listBackups('slot-1')[0].s, 111)
  const restored = store.restoreBackup('slot-1', 0)
  assert.equal(restored.ok, true)
  assert.equal(store.loadSlot('slot-1').envelope.state.s, 111)
  assert.equal(store.deleteSlot('slot-1'), true)
  assert.equal(store.loadSlot('slot-1').isEmpty, true)
  assert.equal(store.listBackups('slot-1').length, 0)
  // The same sequence through SaveService (what app.ts calls).
  const svc = new SaveService(storage)
  const svcJson = svc.exportSlot('auto')
  assert.equal(JSON.parse(svcJson).slotId, 'auto')
  assert.equal(svc.importSlot('slot-2', svcJson).ok, true)
  assert.equal(svc.loadSlot('slot-2').state.s, 111)
  assert.equal(svc.restoreBackup('slot-2', 0), null) // no backup yet → null, lastError set
  assert.ok(svc.lastError)
})

test('save ui: default status text is present and result helpers stay pure', () => {
  assert.match(SAVE_STATUS_DEFAULT, /就绪/)
  describeImportResult({
    ok: false, slotId: 'slot-1', envelope: null, backedUp: false, bytes: 0,
    error: 'x: 1; y: 2', warnings: [], fromVersion: null, migrated: false,
    exportedAt: null, sourceSlotId: null,
  }, 'slot-1')
  assert.equal(typeof SAVE_STATUS_DEFAULT, 'string')
})

// ---------------------------------------------------------------------------
// Source-level wiring guard (browser e2e covers the real path)
// ---------------------------------------------------------------------------

test('wiring: app routes active slot through loadSlot/saveSlot and exposes the save manager API', () => {
  for (const needle of [
    'this.loadActiveSave()',
    'this.saveService.saveSlot(this.activeSlotId, state, reason)',
    'this.activeSlotId = readActiveSlotId(getDefaultSyncStorage(), this.saveService.listSlots()',
    'this.setActiveSlotId(nextActiveSlotAfterDelete(this.activeSlotId, slotId))',
    "this.persistProgress('slot-switch')",
    'this.scheduleSaveReload(',
    'private initSaveUi(): void',
    'new SaveManager({',
    "onSaveManager: () => { this.openSaveManager('settings') }",
    "onSaveManager: () => { this.openSaveManager('pause') }",
    "openSaveManager(returnTo?: 'settings' | 'pause'): boolean",
    'closeSaveManager(): boolean',
    'if (this.saveManager?.isOpen()) {',
    "if (code === 'Escape') this.closeSaveManager()",
    'saveManager: () => this.saveManagerDebugInfo()',
    'saveManagerToggle: (force) => this.saveManagerToggle(force)',
    'saveManagerOpen: !!this.saveManager?.isOpen()',
    'activeSlotId: this.activeSlotId',
    'saveSummary: this.saveSummaryLine()',
  ]) assert.ok(APP_SRC.includes(needle), 'app.ts should contain: ' + needle)
  // No save path may bypass the active slot any more.
  assert.ok(!APP_SRC.includes('this.saveService.load()'), 'app.ts must not call SaveService.load() directly')
  assert.ok(!APP_SRC.includes('this.saveService.save(state, reason)'), 'app.ts must not call SaveService.save() directly')
  // Save manager blocks other overlays.
  assert.ok(APP_SRC.includes('if (this.photoController.active || this.settingsPanel?.isOpen() || this.saveManager?.isOpen()) return false'))
  assert.ok(APP_SRC.includes('if (this.saveManager?.isOpen()) return false'))
})

test('wiring: settings/pause expose 存档 entry points and saveManager.ts owns the expected ids', () => {
  for (const needle of [
    'onSaveManager?: () => void',
    'id="settings-save-btn"',
    'id="settings-save-summary"',
    "target.closest('#settings-save-btn')",
    'id="pause-saves-btn"',
    "target.closest('#pause-saves-btn')",
    "setText('settings-save-summary', ctx.saveSummary ?? '—')",
    'saveSummary?: string',
  ]) assert.ok(PANEL_SRC.includes(needle), 'settingsPanel.ts should contain: ' + needle)
  for (const needle of [
    "SAVE_LAYER_ID = 'save-layer'",
    'root.id = SAVE_LAYER_ID',
    'id="save-close-btn"',
    'id="save-slots"',
    'id="save-import-target"',
    'id="save-import-file"',
    'id="save-import-btn"',
    'id="save-status"',
    'id="save-status-message"',
    'id="save-import-detail"',
    'id="save-refresh-btn"',
    'data-save-switch=',
    'data-save-export=',
    'data-save-backups=',
    'data-save-delete=',
    'data-save-restore=',
    'data-backup-index=',
    'data-armed="true"',
    'class SaveManager',
    'triggerJsonDownload(',
    'Blob([json]',
    'a.download = filename',
    'await file.text()',
    'ACTIVE_SLOT_STORAGE_KEY',
  ]) assert.ok(SAVE_SRC.includes(needle), 'saveManager.ts should contain: ' + needle)
  // The module must not touch the DOM at import time (Node unit tests import it).
  const head = SAVE_SRC.split('export class SaveManager')[0]
  assert.ok(!/^document\./m.test(head), 'no top-level document access before SaveManager class')
})
