/**
 * F save manager UI (task-87): save-slot list / switch / delete / backup restore plus
 * JSON export download and import-file validation feedback, built on the E-stage
 * SaveService / SaveSlotStore API (src/core/saveStore.ts, src/core/saveService.ts).
 *
 * Pure view-model helpers are DOM-free (tests/unit/saveManager.test.mjs); SaveManager is
 * the DOM adapter and mounts its own <style> so index.html / styles.css stay untouched.
 * app.ts owns persistence, the active slot id and the reload-after-switch policy.
 */
import {
  AUTO_SLOT_ID,
  isValidSlotId,
  getDefaultSyncStorage,
  type SaveBackupSummary,
  type SaveImportResult,
  type SaveSlotSummary,
  type SyncKeyValueStorage,
} from '../core/saveStore.ts'

/** localStorage key holding the currently selected slot id (absent => 'auto'). */
export const ACTIVE_SLOT_STORAGE_KEY = 'shuyou-ts.save.activeSlot.v1'
export const SAVE_UI_STYLE_ID = 'f-save-ui-style'
export const SAVE_LAYER_ID = 'save-layer'

export const SAVE_STATUS_DEFAULT = '就绪：切换槽会重新载入页面；删除与恢复备份需再次点击确认。'

// ---------------------------------------------------------------------------
// Formatting helpers (DOM-free, pure)
// ---------------------------------------------------------------------------

export function saveSlotLabel(slotId: string): string {
  if (slotId === AUTO_SLOT_ID) return '自动存档'
  const m = /^slot-(\d+)$/.exec(slotId)
  if (m) return '存档 ' + m[1]
  return slotId || '存档'
}

export function formatSaveTime(iso: string | null | undefined, fallback = '—'): string {
  if (typeof iso !== 'string' || iso.length === 0) return fallback
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return fallback
  const p = (n: number): string => String(n).padStart(2, '0')
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds())
}

export function formatPlaytime(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return h + ' 小时 ' + String(m).padStart(2, '0') + ' 分'
  if (m > 0) return m + ' 分 ' + String(s).padStart(2, '0') + ' 秒'
  return s + ' 秒'
}

export function formatSaveBytes(bytes: number): string {
  const n = Number.isFinite(bytes) && bytes > 0 ? bytes : 0
  if (n < 1024) return Math.round(n) + ' B'
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'
  return (n / (1024 * 1024)).toFixed(2) + ' MB'
}

/** Deterministic download filename: shuyou-taishan-save-<slotId>-<UTC yyyymmddThhmmssZ>.json */
export function saveExportFilename(slotId: string, at: Date | string = new Date()): string {
  const d = at instanceof Date ? at : new Date(at)
  const iso = Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString()
  const stamp = iso.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  const safeSlot = String(slotId || 'auto').replace(/[^a-zA-Z0-9_-]/g, '_')
  return 'shuyou-taishan-save-' + safeSlot + '-' + stamp + '.json'
}

/** Split an import error string (validateSaveEnvelope errors are '; '-joined) into display lines. */
export function splitValidationErrors(error: unknown): string[] {
  const parts = Array.isArray(error) ? error.map((x) => String(x)) : typeof error === 'string' ? error.split(/;\s+/) : []
  const out: string[] = []
  for (const part of parts) {
    const trimmed = part.trim()
    if (trimmed.length > 0 && !out.includes(trimmed)) out.push(trimmed)
  }
  return out
}

export interface SaveImportFeedback {
  ok: boolean
  message: string
  details: string[]
}

/**
 * Turn a SaveImportResult into panel status text: a concise headline plus the full list of
 * validation errors (never swallowed: the panel lists every error line returned by the store).
 */
export function describeImportResult(result: SaveImportResult, targetSlotId: string = result.slotId): SaveImportFeedback {
  const label = saveSlotLabel(targetSlotId)
  if (!result.ok) {
    const details = splitValidationErrors(result.error)
    return {
      ok: false,
      message: '导入失败：校验未通过，未写入「' + label + '」。',
      details: details.length > 0 ? details : ['导入失败：未知错误（未写入任何槽）'],
    }
  }
  const envelope = result.envelope
  const from = result.fromVersion ?? envelope?.saveVersion ?? 2
  const parts: string[] = ['已写入「' + label + '」']
  parts.push(result.migrated ? 'v' + from + ' → v2 已迁移' : 'v' + from + ' 校验通过')
  if (result.exportedAt) parts.push('导出于 ' + formatSaveTime(result.exportedAt))
  if (result.sourceSlotId) parts.push('来源槽 ' + saveSlotLabel(result.sourceSlotId))
  parts.push('revision ' + (envelope?.state.revision ?? '—'))
  if (envelope) parts.push('s ' + envelope.state.s.toFixed(1) + ' m')
  if (result.backedUp) parts.push('旧档已进入备份环')
  const details: string[] = result.warnings.map((w) => '提示：' + w)
  return { ok: true, message: '导入成功：' + parts.join(' · '), details }
}

// ---------------------------------------------------------------------------
// Active-slot storage helpers (injectable storage => unit-testable in Node)
// ---------------------------------------------------------------------------

/** Read the persisted active slot; invalid / unknown ids fall back to the auto slot. */
export function readActiveSlotId(
  storage: Pick<SyncKeyValueStorage, 'getItem'> | null = getDefaultSyncStorage(),
  knownSlotIds?: readonly string[],
): string {
  try {
    const raw = storage?.getItem(ACTIVE_SLOT_STORAGE_KEY) ?? null
    if (typeof raw === 'string' && isValidSlotId(raw) && (!knownSlotIds || knownSlotIds.includes(raw))) return raw
  } catch { /* fall through to auto */ }
  return AUTO_SLOT_ID
}

/** Persist the active slot id. Returns false when the id is invalid or storage throws. */
export function writeActiveSlotId(
  slotId: string,
  storage: Pick<SyncKeyValueStorage, 'setItem'> | null = getDefaultSyncStorage(),
): boolean {
  if (!isValidSlotId(slotId) || !storage) return false
  try {
    storage.setItem(ACTIVE_SLOT_STORAGE_KEY, slotId)
    return true
  } catch {
    return false
  }
}

/** Active slot after a delete: deleting the active slot falls back to 'auto'. */
export function nextActiveSlotAfterDelete(activeSlotId: string, deletedSlotId: string): string {
  return activeSlotId === deletedSlotId ? AUTO_SLOT_ID : activeSlotId
}

// ---------------------------------------------------------------------------
// View model (pure)
// ---------------------------------------------------------------------------

export interface SaveManagerView {
  activeSlotId: string
  slots: SaveSlotSummary[]
  /** slotId -> backup ring summaries (newest first), as returned by SaveService.listBackups. */
  backups: Record<string, SaveBackupSummary[]>
  storageAvailable: boolean
}

export interface SaveBackupRow {
  index: number
  label: string
  at: string
  atText: string
  savedAt: string
  savedAtText: string
  reason: string
  revision: number
  s: number
  sText: string
  playtimeSec: number
  playtimeText: string
  bytes: number
  bytesText: string
  valid: boolean
}

export type SaveSlotStatus = 'active' | 'saved' | 'empty' | 'corrupt'

export interface SaveSlotRow {
  slotId: string
  label: string
  isAuto: boolean
  isActive: boolean
  isEmpty: boolean
  valid: boolean
  status: SaveSlotStatus
  statusText: string
  savedAt: string | null
  savedAtText: string
  reason: string
  routeId: string
  playtimeSec: number
  playtimeText: string
  s: number
  sText: string
  revision: number
  bytes: number
  bytesText: string
  migrated: boolean
  recoveredFromBackup: boolean
  hasGameplay: boolean
  error: string
  canSwitch: boolean
  canExport: boolean
  canDelete: boolean
  backupCount: number
  backups: SaveBackupRow[]
  metaText: string
  noteText: string
}

export interface SaveManagerModel {
  activeSlotId: string
  activeLabel: string
  rows: SaveSlotRow[]
  usedSlots: number
  totalSlots: number
  totalBytes: number
  totalBytesText: string
  storageAvailable: boolean
  summary: string
}

const SLOT_STATUS_TEXT: Record<SaveSlotStatus, string> = {
  active: '当前使用',
  saved: '已保存',
  empty: '空槽',
  corrupt: '损坏',
}

export function buildBackupRows(backups: SaveBackupSummary[] | undefined): SaveBackupRow[] {
  const list = Array.isArray(backups) ? backups : []
  return list.map((b, i) => {
    const index = Number.isInteger(b.index) ? b.index : i
    const s = Number.isFinite(b.s) ? b.s : 0
    const revision = Number.isFinite(b.revision) ? b.revision : 0
    const playtimeSec = Number.isFinite(b.playtimeSec) ? b.playtimeSec : 0
    const bytes = Number.isFinite(b.bytes) ? b.bytes : 0
    return {
      index,
      label: '#' + (index + 1),
      at: typeof b.at === 'string' ? b.at : '',
      atText: formatSaveTime(b.at),
      savedAt: typeof b.savedAt === 'string' ? b.savedAt : '',
      savedAtText: formatSaveTime(b.savedAt),
      reason: typeof b.reason === 'string' ? b.reason : '',
      revision,
      s,
      sText: s.toFixed(1) + ' m',
      playtimeSec,
      playtimeText: formatPlaytime(playtimeSec),
      bytes,
      bytesText: formatSaveBytes(bytes),
      valid: b.valid !== false,
    }
  })
}

function buildSaveSlotRow(slot: SaveSlotSummary, activeSlotId: string, backups: SaveBackupRow[]): SaveSlotRow {
  const isEmpty = slot.isEmpty === true
  const valid = !isEmpty && slot.valid === true
  const isActive = slot.slotId === activeSlotId
  const status: SaveSlotStatus = isEmpty ? 'empty' : valid ? (isActive ? 'active' : 'saved') : 'corrupt'
  const s = Number.isFinite(slot.s) ? slot.s : 0
  const playtimeSec = Number.isFinite(slot.playtimeSec) ? slot.playtimeSec : 0
  const bytes = Number.isFinite(slot.bytes) ? slot.bytes : 0
  const revision = Number.isFinite(slot.revision) ? slot.revision : 0
  const error = typeof slot.error === 'string' ? slot.error : ''
  const savedAtText = formatSaveTime(slot.savedAt ?? null)
  const sText = valid ? s.toFixed(1) + ' m' : '—'
  const playtimeText = formatPlaytime(playtimeSec)
  const bytesText = formatSaveBytes(bytes)
  const routeId = typeof slot.routeId === 'string' ? slot.routeId : ''
  const reason = typeof slot.reason === 'string' ? slot.reason : ''
  const migrated = slot.migrated === true
  const recoveredFromBackup = slot.recoveredFromBackup === true
  const hasGameplay = slot.hasGameplay === true

  let metaText: string
  if (isEmpty) {
    metaText = '尚未保存 · 切换到此槽后，下次保存将写入这里。'
  } else if (valid) {
    metaText = '存档时间 ' + savedAtText + ' · s ' + sText + ' · 时长 ' + playtimeText + ' · ' + bytesText
      + ' · revision ' + revision + (routeId ? ' · 路线 ' + routeId : '')
  } else {
    metaText = '主档无法读取：' + (error || 'unknown error') + ' · ' + bytesText
  }

  const notes: string[] = []
  if (valid) {
    if (reason) notes.push('原因 ' + reason)
    if (hasGameplay) notes.push('含玩法进度')
    if (migrated) notes.push('已从旧版本迁移')
    if (recoveredFromBackup) notes.push('主档损坏，已回退到备份')
    if (typeof slot.saveVersion === 'number') notes.push('v' + slot.saveVersion)
  }

  const backupCount = backups.length
  return {
    slotId: slot.slotId,
    label: saveSlotLabel(slot.slotId),
    isAuto: slot.slotId === AUTO_SLOT_ID,
    isActive,
    isEmpty,
    valid,
    status,
    statusText: SLOT_STATUS_TEXT[status],
    savedAt: valid ? (slot.savedAt ?? null) : null,
    savedAtText,
    reason,
    routeId,
    playtimeSec,
    playtimeText,
    s,
    sText,
    revision,
    bytes,
    bytesText,
    migrated,
    recoveredFromBackup,
    hasGameplay,
    error,
    canSwitch: !isActive,
    canExport: valid,
    canDelete: !isEmpty || backupCount > 0,
    backupCount,
    backups,
    metaText,
    noteText: notes.join(' · '),
  }
}

export function buildSaveManagerModel(view: SaveManagerView): SaveManagerModel {
  const activeSlotId = typeof view.activeSlotId === 'string' && view.activeSlotId.length > 0 ? view.activeSlotId : AUTO_SLOT_ID
  const slots = Array.isArray(view.slots) ? view.slots : []
  const backupMap = view.backups && typeof view.backups === 'object' ? view.backups : {}
  const rows = slots.map((slot) => buildSaveSlotRow(slot, activeSlotId, buildBackupRows(backupMap[slot.slotId])))
  const usedSlots = rows.filter((r) => !r.isEmpty).length
  const totalBytes = rows.reduce((n, r) => n + (Number.isFinite(r.bytes) ? r.bytes : 0), 0)
  const storageAvailable = view.storageAvailable !== false
  const activeLabel = saveSlotLabel(activeSlotId)
  const summary = (storageAvailable ? '' : 'localStorage 不可用 · ')
    + '当前槽：' + activeLabel + ' · 已用 ' + usedSlots + ' / ' + rows.length + ' 槽 · 合计 ' + formatSaveBytes(totalBytes)
  return {
    activeSlotId,
    activeLabel,
    rows,
    usedSlots,
    totalSlots: rows.length,
    totalBytes,
    totalBytesText: formatSaveBytes(totalBytes),
    storageAvailable,
    summary,
  }
}

/** Default import target: first empty manual slot, else another manual slot, else the active slot. */
export function pickDefaultImportTarget(view: SaveManagerView): string {
  const rows = Array.isArray(view.slots) ? view.slots : []
  const manual = rows.filter((s) => s.slotId !== AUTO_SLOT_ID)
  const empty = manual.find((s) => s.isEmpty === true)
  if (empty) return empty.slotId
  const other = manual.find((s) => s.slotId !== view.activeSlotId)
  if (other) return other.slotId
  if (rows.some((s) => s.slotId === view.activeSlotId)) return view.activeSlotId
  return rows[0]?.slotId ?? AUTO_SLOT_ID
}

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------

function escHtml(value: unknown): string {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

/** Trigger a real <a download> for a JSON payload (Blob + object URL). */
export function triggerJsonDownload(filename: string, json: string): boolean {
  try {
    if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return false
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.rel = 'noopener'
    a.style.display = 'none'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => { try { URL.revokeObjectURL(url) } catch { /* ignore */ } }, 2000)
    return true
  } catch {
    return false
  }
}

export const SAVE_MANAGER_CSS = [
  '#save-layer { position: absolute; inset: 0; z-index: 55; display: grid; place-items: start center; padding: 24px; overflow: auto; color: var(--ink, #f3ead6); font-family: ui-sans-serif, system-ui, "PingFang SC", "Microsoft YaHei", sans-serif; font-size: 14px; background: rgba(3, 7, 10, .86); backdrop-filter: blur(7px); }',
  '#save-layer.is-hidden { display: none !important; }',
  '.sv-card { width: min(960px, 100%); margin: 0 auto; border: 1px solid var(--line, rgba(238, 222, 190, .2)); background: rgba(9, 16, 21, .97); padding: 24px 28px 18px; box-shadow: 0 24px 80px rgba(0, 0, 0, .55); }',
  '.sv-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1em; }',
  '.sv-eyebrow { font-size: .72em; letter-spacing: .22em; color: var(--gold, #e7bd70); font-weight: 650; text-transform: uppercase; }',
  '.sv-title { margin: .28em 0 .2em; font: 500 2.05em/1.12 "Noto Serif SC", "Songti SC", serif; letter-spacing: .08em; }',
  '.sv-sub { margin: 0 0 .7em; color: var(--muted, rgba(240, 231, 212, .68)); font-size: .86em; line-height: 1.7; }',
  '.sv-btn { border: 1px solid var(--line, rgba(238, 222, 190, .24)); background: rgba(8, 16, 22, .66); color: #f3ead6; padding: .48em .82em; font-size: .88em; letter-spacing: .03em; cursor: pointer; }',
  '.sv-btn:hover:not(:disabled) { border-color: var(--gold, #e7bd70); color: #fff3d3; }',
  '.sv-btn:disabled { opacity: .38; cursor: not-allowed; }',
  '.sv-btn kbd { border: 1px solid rgba(240, 220, 180, .32); background: rgba(0, 0, 0, .2); padding: 0 .3em; margin-left: .25em; font-size: .9em; }',
  '.sv-btn-small { padding: .26em .62em; font-size: .8em; }',
  '.sv-btn-primary { background: linear-gradient(180deg, #f1d594, #d4ac61); color: #20180e; border-color: transparent; font-weight: 650; }',
  '.sv-btn[data-armed="true"] { border-color: #e07a5f; color: #ffb39a; background: rgba(120, 40, 25, .35); }',
  '.sv-status { border-left: 2px solid var(--gold, #e7bd70); background: rgba(255, 255, 255, .035); padding: .55em .85em; margin: 0 0 .7em; font-size: .86em; line-height: 1.65; }',
  '.sv-status p { margin: 0; }',
  '.sv-status[data-kind="ok"] { border-left-color: #8ecf9a; }',
  '.sv-status[data-kind="error"] { border-left-color: #e07a5f; }',
  '.sv-status[data-kind="error"] p { color: #ffc3b0; }',
  '.sv-detail { margin: .35em 0 0; padding-left: 1.15em; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .92em; color: #ffd7c9; }',
  '.sv-detail li { margin: .15em 0; }',
  '.sv-section { border: 1px solid var(--line, rgba(238, 222, 190, .2)); background: rgba(255, 255, 255, .022); padding: .75em .9em .7em; margin-top: .7em; }',
  '.sv-section > h3, .sv-section-head h3 { margin: 0 0 .5em; font: 600 .78em/1.4 ui-sans-serif, system-ui, sans-serif; letter-spacing: .15em; color: var(--gold, #e7bd70); text-transform: uppercase; }',
  '.sv-section-head { display: flex; align-items: center; justify-content: space-between; gap: .8em; }',
  '.sv-section-head h3 { margin: 0; }',
  '.sv-slots { display: grid; gap: .5em; margin-top: .55em; }',
  '.sv-slot { border: 1px solid rgba(238, 222, 190, .16); background: rgba(5, 11, 15, .65); padding: .55em .75em .6em; }',
  '.sv-slot[data-active="true"] { border-color: rgba(231, 189, 112, .58); box-shadow: inset 3px 0 0 var(--gold, #e7bd70); }',
  '.sv-slot[data-save-state="corrupt"] { border-color: rgba(224, 122, 95, .65); }',
  '.sv-slot-title { display: flex; flex-wrap: wrap; align-items: baseline; gap: .4em .5em; font-size: .96em; }',
  '.sv-slot-title strong { font-weight: 650; letter-spacing: .05em; }',
  '.sv-slot-id { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .78em; color: var(--muted, rgba(240, 231, 212, .68)); }',
  '.sv-badge { font-size: .7em; border: 1px solid rgba(240, 220, 180, .3); padding: 0 .42em; color: var(--muted, rgba(240, 231, 212, .68)); }',
  '.sv-badge-active { border-color: var(--gold, #e7bd70); color: var(--gold, #e7bd70); }',
  '.sv-badge-bad { border-color: #e07a5f; color: #ffb39a; }',
  '.sv-slot-meta { margin: .3em 0 .15em; font-size: .82em; color: rgba(243, 234, 214, .85); line-height: 1.65; }',
  '.sv-slot-note { font-size: .76em; color: var(--muted, rgba(240, 231, 212, .68)); }',
  '.sv-slot-actions { display: flex; flex-wrap: wrap; gap: .4em; margin-top: .45em; }',
  '.sv-backups { margin-top: .55em; border-top: 1px dashed rgba(238, 222, 190, .2); padding-top: .45em; }',
  '.sv-backups-head { font-size: .75em; color: var(--gold, #e7bd70); letter-spacing: .04em; margin-bottom: .25em; }',
  '.sv-backup-list { list-style: none; margin: 0; padding: 0; display: grid; gap: .25em; }',
  '.sv-backup-row { display: flex; flex-wrap: wrap; align-items: center; gap: .35em .55em; font-size: .8em; padding: .2em .35em; background: rgba(255, 255, 255, .02); }',
  '.sv-backup-idx { color: var(--gold, #e7bd70); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }',
  '.sv-backup-meta { flex: 1 1 20em; color: rgba(240, 231, 212, .8); }',
  '.sv-note, .sv-hint { color: var(--muted, rgba(240, 231, 212, .68)); font-size: .78em; line-height: 1.8; margin: .3em 0; }',
  '.sv-import-row { display: flex; flex-wrap: wrap; align-items: center; gap: .55em; }',
  '.sv-import-target { display: inline-flex; align-items: center; gap: .4em; font-size: .84em; color: #f0e6d2; }',
  '.sv-select { background: rgba(4, 10, 14, .9); color: #f3ead6; border: 1px solid var(--line, rgba(238, 222, 190, .2)); padding: .32em .4em; font-size: .96em; }',
  '.sv-file { font-size: .8em; color: var(--muted, rgba(240, 231, 212, .68)); max-width: 100%; }',
  '.sv-foot { display: flex; justify-content: space-between; gap: 1em; margin-top: .8em; padding-top: .6em; border-top: 1px solid var(--line, rgba(238, 222, 190, .18)); }',
  '.sv-warning { border: 1px solid #e07a5f; color: #ffd7c9; background: rgba(120, 40, 25, .25); padding: .5em .7em; font-size: .84em; margin-bottom: .5em; }',
  'body.a11y-high-contrast .sv-card, body.a11y-high-contrast .sv-slot { background: #04070a; border-color: #ffffff; }',
  'body.a11y-text-large #save-layer { font-size: 17px; }',
  '@media (max-width: 720px) { .sv-card { padding: 18px 14px 14px; } .sv-import-row { align-items: stretch; } }',
].join('\n')

export type SaveStatusKind = 'info' | 'ok' | 'error'

export interface SaveActionOutcome {
  ok: boolean
  message: string
  details?: string[]
}

export interface SaveExportOutcome {
  ok: boolean
  json?: string
  filename?: string
  error?: string
}

export interface SaveManagerCallbacks {
  /** Fresh slot/backup/active view built by the app from SaveService. */
  getView(): SaveManagerView
  /** JSON text for one slot (null => empty/unreadable). The panel triggers the <a download>. */
  onExport(slotId: string): SaveExportOutcome
  /** Validate + import into a slot. Validation failures must leave all slots untouched. */
  onImport(slotId: string, text: string, filename?: string): SaveActionOutcome
  /** Make the slot the active one (app persists the choice + reloads). */
  onSwitch(slotId: string): SaveActionOutcome
  onDelete(slotId: string): SaveActionOutcome
  onRestoreBackup(slotId: string, index: number): SaveActionOutcome
  onClose(): void
}

interface PendingConfirm { kind: 'delete' | 'restore'; slotId: string; index?: number }
interface StatusState { kind: SaveStatusKind; message: string; details: string[] }

/**
 * DOM overlay for save management (z=55, above settings). Click delegation covers
 * switch / export / backup toggle / delete / restore; file input + import button cover
 * import; Esc is handled by app.ts's global key handler (calls onClose).
 */
export class SaveManager {
  private readonly cb: SaveManagerCallbacks
  private root: HTMLElement | null = null
  private els: Record<string, HTMLElement> = {}
  private view: SaveManagerView | null = null
  private model: SaveManagerModel | null = null
  private status: StatusState | null = null
  private expanded = new Set<string>()
  private pendingConfirm: PendingConfirm | null = null
  private importTarget = AUTO_SLOT_ID
  private importFile: File | null = null
  private importFileName = ''

  constructor(callbacks: SaveManagerCallbacks) { this.cb = callbacks }

  mount(): void {
    if (this.root) return
    if (!document.getElementById(SAVE_UI_STYLE_ID)) {
      const style = document.createElement('style')
      style.id = SAVE_UI_STYLE_ID
      style.textContent = SAVE_MANAGER_CSS
      document.head.appendChild(style)
    }
    const host = document.getElementById('stage') ?? document.body
    const root = document.createElement('section')
    root.id = SAVE_LAYER_ID
    root.className = 'is-hidden'
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-label', '存档管理')
    root.setAttribute('data-open', 'false')
    root.innerHTML = [
      '<div class="sv-card">',
      '  <div class="sv-head"><div><div class="sv-eyebrow">数游泰山 · 行记存档</div><h2 class="sv-title">行记 · 存档</h2></div>',
      '    <button id="save-close-btn" type="button" class="sv-btn">关闭 <kbd>Esc</kbd></button></div>',
      '  <p class="sv-sub" id="save-active-line">—</p>',
      '  <div id="save-status" class="sv-status" role="status" aria-live="polite" data-kind="info">',
      '    <p id="save-status-message">—</p>',
      '    <ul id="save-import-detail" class="sv-detail" hidden></ul>',
      '  </div>',
      '  <div id="save-storage-warning" class="sv-warning" hidden>本浏览器 localStorage 不可用（隐私模式？）：无法保存、导出或导入存档。</div>',
      '  <section class="sv-section" aria-label="存档槽">',
      '    <div class="sv-section-head"><h3>存档槽 · 切换 / 导出 / 删除 / 备份恢复</h3>',
      '      <button id="save-refresh-btn" type="button" class="sv-btn sv-btn-small">刷新列表</button></div>',
      '    <div id="save-slots" class="sv-slots"></div>',
      '  </section>',
      '  <section class="sv-section" aria-label="导入存档">',
      '    <h3>导入存档 JSON</h3>',
      '    <p class="sv-note">选择「导出 JSON」下载的 shuyou-ts.save.export 文件（也接受裸 v1/v2 存档信封）。校验失败不会写入任何槽，错误逐条列在上方状态区。</p>',
      '    <div class="sv-import-row">',
      '      <label class="sv-import-target" for="save-import-target">导入到 <select id="save-import-target" class="sv-select"></select></label>',
      '      <input id="save-import-file" class="sv-file" type="file" accept=".json,application/json" aria-label="选择存档 JSON 文件" />',
      '      <button id="save-import-btn" type="button" class="sv-btn sv-btn-primary">导入所选文件</button>',
      '    </div>',
      '  </section>',
      '  <div class="sv-foot"><span class="sv-hint">存档存于本机 localStorage（多槽）· 切换槽 / 删除当前槽 / 恢复当前槽备份会重新载入页面 · 删除与恢复需点击两次确认 · 每次覆盖保存前自动保留最近 3 份备份</span></div>',
      '</div>',
    ].join('')
    host.appendChild(root)
    this.root = root
    for (const el of root.querySelectorAll<HTMLElement>('[id]')) this.els[el.id] = el
    root.addEventListener('click', (event) => this.onClick(event))
    root.addEventListener('change', (event) => this.onChange(event))
  }

  isOpen(): boolean { return !!this.root && !this.root.classList.contains('is-hidden') }

  show(view: SaveManagerView): void {
    if (!this.root) this.mount()
    this.view = view
    this.status = null
    this.expanded.clear()
    this.pendingConfirm = null
    this.importFile = null
    this.importFileName = ''
    this.importTarget = pickDefaultImportTarget(view)
    try {
      const fileInput = this.els['save-import-file'] as HTMLInputElement | undefined
      if (fileInput) fileInput.value = ''
    } catch { /* ignore */ }
    this.root?.classList.remove('is-hidden')
    this.root?.setAttribute('data-open', 'true')
    this.render(view)
    try { this.els['save-close-btn']?.focus?.() } catch { /* ignore */ }
  }

  hide(): void {
    this.pendingConfirm = null
    this.status = null
    this.root?.classList.add('is-hidden')
    this.root?.setAttribute('data-open', 'false')
  }

  private setStatus(kind: SaveStatusKind, message: string, details: string[] = []): void {
    this.status = { kind, message, details }
  }

  private refreshFromHost(): void {
    try {
      this.view = this.cb.getView()
    } catch (error) {
      this.setStatus('error', '刷新存档列表失败：' + errorMessage(error), [])
      this.renderStatus()
      return
    }
    this.render()
  }

  private onClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null
    if (!target) return
    if (target.closest('#save-close-btn')) { this.cb.onClose(); return }
    if (target.closest('#save-refresh-btn')) {
      this.pendingConfirm = null
      this.refreshFromHost()
      if (!this.status || this.status.kind === 'info') this.setStatus('info', '已刷新存档列表。', [])
      this.renderStatus()
      return
    }
    if (target.closest('#save-import-btn')) { void this.doImport(); return }
    const btn = target.closest('button[data-save-switch], button[data-save-export], button[data-save-backups], button[data-save-delete], button[data-save-restore]') as HTMLButtonElement | null
    if (btn) this.onSlotAction(btn)
  }

  private onChange(event: Event): void {
    const target = event.target as HTMLInputElement | HTMLSelectElement | null
    if (!target) return
    if (target.id === 'save-import-target') { this.importTarget = target.value; return }
    if (target.id === 'save-import-file') this.onImportFilePicked(target as HTMLInputElement)
  }

  private onSlotAction(btn: HTMLButtonElement): void {
    if (btn.disabled) return
    const d = btn.dataset
    const slotId = d.saveSwitch ?? d.saveExport ?? d.saveBackups ?? d.saveDelete ?? d.saveRestore
    if (!slotId) return

    if (d.saveSwitch !== undefined) {
      this.pendingConfirm = null
      const out = this.cb.onSwitch(slotId)
      this.afterAction(out)
      return
    }
    if (d.saveExport !== undefined) {
      this.pendingConfirm = null
      this.doExport(slotId)
      return
    }
    if (d.saveBackups !== undefined) {
      this.pendingConfirm = null
      if (this.expanded.has(slotId)) this.expanded.delete(slotId)
      else this.expanded.add(slotId)
      this.render()
      return
    }
    if (d.saveDelete !== undefined) {
      const pending = this.pendingConfirm
      if (pending && pending.kind === 'delete' && pending.slotId === slotId) {
        this.pendingConfirm = null
        this.expanded.delete(slotId)
        this.afterAction(this.cb.onDelete(slotId))
        return
      }
      this.pendingConfirm = { kind: 'delete', slotId }
      this.setStatus('info', '再次点击「确认删除」将删除「' + saveSlotLabel(slotId) + '」主档及其全部备份（不可撤销）。', [])
      this.render()
      return
    }
    if (d.saveRestore !== undefined) {
      const index = Number(d.backupIndex ?? '0')
      const pending = this.pendingConfirm
      if (pending && pending.kind === 'restore' && pending.slotId === slotId && pending.index === index) {
        this.pendingConfirm = null
        this.afterAction(this.cb.onRestoreBackup(slotId, index))
        return
      }
      this.pendingConfirm = { kind: 'restore', slotId, index }
      this.setStatus('info', '再次点击「确认恢复」将用「' + saveSlotLabel(slotId) + '」的备份 #' + (index + 1) + ' 覆盖当前主档（备份环保持不变）。', [])
      this.render()
      return
    }
  }

  private afterAction(out: SaveActionOutcome): void {
    try { this.view = this.cb.getView() } catch { /* keep the previous view */ }
    this.status = { kind: out.ok ? 'ok' : 'error', message: out.message, details: out.details ?? [] }
    this.render()
  }

  private doExport(slotId: string): void {
    let out: SaveExportOutcome
    try { out = this.cb.onExport(slotId) } catch (error) {
      this.setStatus('error', '导出失败：' + errorMessage(error), [])
      this.renderStatus()
      return
    }
    if (!out.ok || typeof out.json !== 'string') {
      this.setStatus('error', out.error ?? '导出失败：该槽为空或无法读取。', [])
      this.renderStatus()
      return
    }
    const filename = out.filename ?? saveExportFilename(slotId)
    const ok = triggerJsonDownload(filename, out.json)
    if (ok) {
      this.setStatus('ok', '已导出「' + saveSlotLabel(slotId) + '」→ ' + filename + '（' + formatSaveBytes(out.json.length) + '）。', [])
    } else {
      this.setStatus('error', '导出失败：浏览器未允许创建下载链接。', [])
    }
    this.renderStatus()
  }

  private onImportFilePicked(input: HTMLInputElement): void {
    const file = input.files && input.files.length > 0 ? input.files[0] : null
    this.importFile = file
    this.importFileName = file ? file.name : ''
    this.pendingConfirm = null
    if (!file) this.setStatus('info', '未选择文件。', [])
    else this.setStatus('info', '已选择：' + file.name + '（' + formatSaveBytes(file.size) + '）。确认导入目标槽后点击「导入所选文件」。', [])
    this.renderStatus()
  }

  private async doImport(): Promise<void> {
    const file = this.importFile
    if (!file) {
      this.setStatus('error', '请先选择要导入的 JSON 存档文件。', [])
      this.renderStatus()
      return
    }
    const target = this.importTarget || this.view?.activeSlotId || AUTO_SLOT_ID
    let text: string
    try {
      text = await file.text()
    } catch (error) {
      this.setStatus('error', '读取文件失败：' + errorMessage(error), [])
      this.renderStatus()
      return
    }
    let out: SaveActionOutcome
    try { out = this.cb.onImport(target, text, this.importFileName) } catch (error) {
      this.setStatus('error', '导入失败：' + errorMessage(error), [])
      this.renderStatus()
      return
    }
    this.pendingConfirm = null
    if (out.ok) {
      this.importFile = null
      this.importFileName = ''
      try {
        const input = this.els['save-import-file'] as HTMLInputElement | undefined
        if (input) input.value = ''
      } catch { /* ignore */ }
    }
    try { this.view = this.cb.getView() } catch { /* keep the previous view */ }
    this.status = { kind: out.ok ? 'ok' : 'error', message: out.message, details: out.details ?? [] }
    this.render()
  }

  render(view?: SaveManagerView): void {
    if (!this.root) return
    if (view) {
      this.view = view
      this.model = buildSaveManagerModel(view)
    } else if (this.view) {
      this.model = buildSaveManagerModel(this.view)
    }
    const model = this.model
    if (!model) return
    this.root.setAttribute('data-active-slot', model.activeSlotId)
    this.root.setAttribute('data-used-slots', String(model.usedSlots))

    const activeLine = this.els['save-active-line']
    if (activeLine) activeLine.textContent = model.summary
    const warn = this.els['save-storage-warning']
    if (warn) warn.hidden = model.storageAvailable

    const slotsEl = this.els['save-slots']
    if (slotsEl) slotsEl.innerHTML = model.rows.map((row) => this.slotRowHtml(row)).join('')

    const select = this.els['save-import-target'] as HTMLSelectElement | undefined
    if (select) {
      select.innerHTML = model.rows.map((row) => {
        const suffix = row.isEmpty ? ' · 空槽' : ' · ' + row.statusText + ' · rev ' + row.revision + ' · s ' + row.s.toFixed(1) + ' m'
        return '<option value="' + escHtml(row.slotId) + '">' + escHtml(row.label + suffix) + '</option>'
      }).join('')
      if (model.rows.some((row) => row.slotId === this.importTarget)) select.value = this.importTarget
      else if (this.view) {
        this.importTarget = pickDefaultImportTarget(this.view)
        select.value = this.importTarget
      }
    }
    this.renderStatus()
  }

  private renderStatus(): void {
    const box = this.els['save-status']
    const msg = this.els['save-status-message']
    const detail = this.els['save-import-detail']
    const state: StatusState = this.status ?? { kind: 'info', message: SAVE_STATUS_DEFAULT, details: [] }
    if (box) box.setAttribute('data-kind', state.kind)
    if (msg) msg.textContent = state.message
    if (detail) {
      detail.hidden = state.details.length === 0
      detail.innerHTML = state.details.map((d) => '<li>' + escHtml(d) + '</li>').join('')
    }
  }

  private slotRowHtml(row: SaveSlotRow): string {
    const pending = this.pendingConfirm
    const deleteArmed = !!pending && pending.kind === 'delete' && pending.slotId === row.slotId
    const expanded = this.expanded.has(row.slotId)
    const badges: string[] = []
    if (row.isActive) badges.push('<span class="sv-badge sv-badge-active">当前使用</span>')
    if (row.isEmpty) badges.push('<span class="sv-badge">空槽</span>')
    if (!row.isEmpty && !row.valid) badges.push('<span class="sv-badge sv-badge-bad">损坏</span>')
    if (row.recoveredFromBackup) badges.push('<span class="sv-badge">备份恢复</span>')
    if (row.migrated) badges.push('<span class="sv-badge">已迁移</span>')

    const actions: string[] = []
    if (row.canSwitch) actions.push('<button type="button" class="sv-btn sv-btn-small" data-save-switch="' + escHtml(row.slotId) + '">切换到此槽</button>')
    else actions.push('<button type="button" class="sv-btn sv-btn-small" disabled>当前槽</button>')
    actions.push('<button type="button" class="sv-btn sv-btn-small" data-save-export="' + escHtml(row.slotId) + '"' + (row.canExport ? '' : ' disabled') + '>导出 JSON</button>')
    actions.push('<button type="button" class="sv-btn sv-btn-small" data-save-backups="' + escHtml(row.slotId) + '" aria-expanded="' + (expanded ? 'true' : 'false') + '">备份 (' + row.backupCount + ')' + (expanded ? ' ▾' : '') + '</button>')
    actions.push('<button type="button" class="sv-btn sv-btn-small" data-save-delete="' + escHtml(row.slotId) + '"' + (row.canDelete ? '' : ' disabled') + (deleteArmed ? ' data-armed="true"' : '') + '>' + (deleteArmed ? '确认删除？' : '删除') + '</button>')

    return [
      '<article class="sv-slot" data-save-slot="' + escHtml(row.slotId) + '" data-save-state="' + row.status + '" data-active="' + (row.isActive ? 'true' : 'false') + '">',
      '  <div class="sv-slot-title"><strong>' + escHtml(row.label) + '</strong><span class="sv-slot-id">' + escHtml(row.slotId) + '</span>' + badges.join('') + '</div>',
      '  <div class="sv-slot-meta">' + escHtml(row.metaText) + '</div>',
      row.noteText ? '  <div class="sv-slot-note">' + escHtml(row.noteText) + '</div>' : '',
      '  <div class="sv-slot-actions">' + actions.join('') + '</div>',
      expanded ? this.backupsHtml(row) : '',
      '</article>',
    ].filter((line) => line.length > 0).join('\n')
  }

  private backupsHtml(row: SaveSlotRow): string {
    const list = row.backups
    const head = '<div class="sv-backups-head">备份环 · 最近 ' + list.length + ' 份（新→旧）</div>'
    if (list.length === 0) {
      return '<div class="sv-backups" data-save-backups-list="' + escHtml(row.slotId) + '">' + head
        + '<p class="sv-note">该槽暂无备份。每次覆盖保存前会自动保留上一份（最多 3 份）。</p></div>'
    }
    const pending = this.pendingConfirm
    const items = list.map((b) => {
      const armed = !!pending && pending.kind === 'restore' && pending.slotId === row.slotId && pending.index === b.index
      const meta = [b.atText, 'rev ' + b.revision, 's ' + b.sText, b.playtimeText, b.bytesText, b.reason ? '原因 ' + b.reason : '', b.valid ? '' : '（无效）'].filter((x) => x.length > 0).join(' · ')
      return '<li class="sv-backup-row" data-backup-index="' + b.index + '" data-valid="' + (b.valid ? 'true' : 'false') + '">'
        + '<span class="sv-backup-idx">' + escHtml(b.label) + '</span>'
        + '<span class="sv-backup-meta">' + escHtml(meta) + '</span>'
        + '<button type="button" class="sv-btn sv-btn-small" data-save-restore="' + escHtml(row.slotId) + '" data-backup-index="' + b.index + '"'
        + (b.valid ? '' : ' disabled') + (armed ? ' data-armed="true"' : '') + '>' + (armed ? '确认恢复？' : '恢复') + '</button>'
        + '</li>'
    }).join('')
    return '<div class="sv-backups" data-save-backups-list="' + escHtml(row.slotId) + '">' + head
      + '<ol class="sv-backup-list">' + items + '</ol></div>'
  }
}
