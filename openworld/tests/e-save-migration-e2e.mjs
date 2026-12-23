/**
 * E-EXIT-2 save migration e2e (task-82): the real app + real localStorage.
 *
 * Seeds a pre-task-82 v1 envelope at localStorage['shuyou-ts.save.v1'] before the app boots,
 * then proves in a real browser:
 *   v1 boots -> v2 migrated + healed in place -> state restored (s/stamps/flags)
 *   -> gameplaySave continues the lineage (revision 2, migration log kept)
 *   -> slots (slot-1 / slot-2 via import) are independent
 *   -> export/import JSON bundle round-trips through the real SaveService module
 *   -> corrupt main payload is recovered from the backup ring, healed, corrupt raw preserved
 *
 * Usage: node tests/e-save-migration-e2e.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/e-save-migration-e2e.json (E_SAVE_E2E_OUT overrides).
 */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
// CUI-06: a save is only position-restorable while its worldVersion matches the loaded world.
// The legacy fixture must therefore carry THIS world's contentHash (not the old 'world.v2' label).
const WORLD_VERSION = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v2.json'), 'utf8')).contentHash
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.E_SAVE_E2E_OUT || resolve(ROOT, 'evidence', 'e-save-migration-e2e.json')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)

const LEGACY_KEY = 'shuyou-ts.save.v1'
const BACKUP_KEY = 'shuyou-ts.save.backup.auto'
const CORRUPT_KEY = 'shuyou-ts.save.corrupt.auto'

const LEGACY = {
  saveVersion: 1,
  savedAt: '2026-01-01T00:00:00.000Z',
  reason: 'legacy-fixture',
  state: {
    worldVersion: WORLD_VERSION,
    playtimeSec: 42,
    routeId: 'street',
    s: 1667,
    flags: { 'migrat.legacy': true },
    stamps: ['stamp.cslice.guanmiao'],
    inventory: { 'item.cslice.stampbook': 1 },
    quests: {},
  },
}

const checks = []
const samples = {}
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 500) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 260) : ''))
}
const waitFor = async (pred, timeout = 7000) => {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    try { if (await pred()) return true } catch { /* keep waiting */ }
    await page.waitForTimeout(80)
  }
  return false
}
const waitReady = () => waitFor(() => page.evaluate(() => !!window.__openworld?.state().ready), 60000)
const state = () => page.evaluate(() => window.__openworld.state())
const gp = () => page.evaluate(() => window.__openworld.gameplay())
const waitScreen = (screen, timeout = 6000) => waitFor(async () => (await state()).screen === screen, timeout)

let browser = null
let page = null
let failed = false
try {
  browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  page = await context.newPage()
  const consoleErrors = []
  const pageErrors = []
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500)) })
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))

  // Seed the v1 payload exactly once, before any app module runs on the first navigation.
  await page.addInitScript((raw) => {
    try {
      if (!sessionStorage.getItem('e-save-migration-seeded')) {
        sessionStorage.setItem('e-save-migration-seeded', '1')
        localStorage.setItem('shuyou-ts.save.v1', raw)
      }
    } catch { /* ignore */ }
  }, JSON.stringify(LEGACY))

  await page.goto(BASE + '/?zone=street&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitReady()
  check('migrat.boot.ready', ready)
  if (!ready) throw new Error('app did not become ready')
  await page.waitForTimeout(400)

  // ---- 1. v1 booted, was migrated + healed in place, legacy fields restored ---------------
  const boot = await page.evaluate(async () => {
    const sm = await import('/src/core/saveMigration.ts')
    const raw = JSON.parse(localStorage.getItem('shuyou-ts.save.v1') || 'null')
    const backupRaw = localStorage.getItem('shuyou-ts.save.backup.auto')
    const st = window.__openworld.state()
    const g = window.__openworld.gameplay()
    return {
      raw, backup: backupRaw ? JSON.parse(backupRaw) : null,
      valid: raw ? sm.validateSaveEnvelope(raw).ok : false,
      s: st.s, screen: st.screen,
      journalStamps: g ? g.view.journal.stampCount : -1,
      stampIds: g ? g.view.journal.stamps.filter((x) => x.collected).map((x) => x.id) : [],
      flagLegacy: g ? g.state.flags['migrat.legacy'] : null,
      quests: g ? g.view.journal.quests.map((q) => [q.id, q.status, q.stage]) : [],
    }
  })
  samples.boot = { saveVersion: boot.raw?.saveVersion, stateVersion: boot.raw?.state?.stateVersion, saveId: boot.raw?.state?.saveId, createdAt: boot.raw?.state?.createdAt, revision: boot.raw?.state?.revision, migrations: boot.raw?.migrations, s: boot.s, screen: boot.screen, journalStamps: boot.journalStamps }
  check('migrat.boot.v1UpgradedToV2', boot.raw?.saveVersion === 2 && boot.raw?.schema === 'shuyou-ts.save' && boot.raw?.state?.stateVersion === 2)
  check('migrat.boot.legacySaveId', typeof boot.raw?.state?.saveId === 'string' && boot.raw.state.saveId.startsWith('legacy-'), boot.raw?.state?.saveId)
  check('migrat.boot.legacyCreatedAtFromSavedAt', boot.raw?.state?.createdAt === LEGACY.savedAt, boot.raw?.state?.createdAt)
  check('migrat.boot.migrationRecord', Array.isArray(boot.raw?.migrations) && boot.raw.migrations.length === 1 && boot.raw.migrations[0].from === 1 && boot.raw.migrations[0].to === 2, JSON.stringify(boot.raw?.migrations))
  check('migrat.boot.checksumValid', boot.valid === true)
  check('migrat.boot.legacyFieldsPreserved', boot.raw?.state?.s === 1667 && boot.raw?.state?.playtimeSec === 42 && boot.raw?.state?.worldVersion === WORLD_VERSION && boot.raw?.state?.flags?.['migrat.legacy'] === true && boot.raw?.state?.stamps?.includes('stamp.cslice.guanmiao') && boot.raw?.state?.inventory?.['item.cslice.stampbook'] === 1)
  check('migrat.boot.stateRestored', Math.abs(boot.s - 1667) < 5, 's=' + boot.s)
  check('migrat.boot.gameplayFlagRestored', boot.flagLegacy === true, String(boot.flagLegacy))
  check('migrat.boot.stampRestored', boot.journalStamps === 1 && boot.stampIds.includes('stamp.cslice.guanmiao'), JSON.stringify({ stampCount: boot.journalStamps, stampIds: boot.stampIds }))
  check('migrat.boot.backupRingFromHeal', Array.isArray(boot.backup?.entries) && boot.backup.entries.length === 1 && boot.backup.entries[0]?.envelope?.saveVersion === 2, boot.backup ? JSON.stringify(boot.backup.entries.map((e) => e.envelope?.state?.revision)) : 'no backup')
  check('migrat.boot.screenTitle', boot.screen === 'title', boot.screen)

  // ---- 2. start the game: title -> playing with the migrated save still intact -----------
  await page.click('#start-btn')
  const playing = await waitScreen('playing')
  check('migrat.play.started', playing)
  await page.waitForTimeout(500)

  // ---- 3. gameplaySave continues the lineage (revision 2, migration log kept) ------------
  const savedOk = await page.evaluate(() => window.__openworld.gameplaySave('migrat-e2e'))
  const afterSave = await page.evaluate(() => JSON.parse(localStorage.getItem('shuyou-ts.save.v1')))
  samples.afterSave = { revision: afterSave?.state?.revision, saveId: afterSave?.state?.saveId, reason: afterSave?.reason, migrations: afterSave?.migrations }
  check('migrat.save.apiOk', savedOk === true)
  check('migrat.save.revisionBumps', afterSave?.state?.revision === 2, afterSave?.state?.revision)
  check('migrat.save.lineageKept', afterSave?.state?.saveId === boot.raw.state.saveId && afterSave?.state?.createdAt === boot.raw.state.createdAt)
  check('migrat.save.migrationLogKept', Array.isArray(afterSave?.migrations) && afterSave.migrations.length === 1 && afterSave.migrations[0].from === 1)
  check('migrat.save.optionalPayloadsWritten', !!afterSave?.state?.gameplay && !!afterSave?.state?.timeWeather && !!afterSave?.state?.npcSchedule, JSON.stringify({ gameplay: !!afterSave?.state?.gameplay, timeWeather: !!afterSave?.state?.timeWeather, npcSchedule: !!afterSave?.state?.npcSchedule }))
  check('migrat.save.reasonRecorded', afterSave?.reason === 'migrat-e2e', afterSave?.reason)
  check('migrat.save.compatFieldsShaped', Array.isArray(afterSave?.state?.stamps) && typeof afterSave?.state?.flags === 'object' && typeof afterSave?.state?.s === 'number', 'state shape stays v1-compatible for direct localStorage readers')

  // ---- 4. multi-slot + export/import through the real SaveService in the browser --------
  const slotsRes = await page.evaluate(async () => {
    const svcMod = await import('/src/core/saveService.ts')
    const svc = new svcMod.SaveService()
    const raw = JSON.parse(localStorage.getItem('shuyou-ts.save.v1'))
    const slotSave = svc.saveSlot('slot-1', raw.state, 'manual-slot')
    const json = svc.exportSave({ exportedAt: '2026-12-20T03:00:00.000Z' })
    const imp = svc.importSlot('slot-2', json)
    const loadedSlot1 = svc.loadSlot('slot-1')
    const loadedSlot2 = svc.loadSlot('slot-2')
    const auto = svc.load()
    const bad = svc.importSlot('slot-3', JSON.stringify({ ...JSON.parse(json), exportVersion: 99 }))
    const slots = svc.listSlots().map((x) => ({ slotId: x.slotId, isEmpty: x.isEmpty, valid: x.valid, s: x.s, reason: x.reason, revision: x.revision }))
    return {
      slotSaveOk: slotSave?.saveVersion === 2, slotSaveId: slotSave?.state?.saveId,
      exportFormat: JSON.parse(json).format, exportVersion: JSON.parse(json).exportVersion,
      exportedSlotId: JSON.parse(json).slotId,
      importOk: imp.ok, importFrom: imp.fromVersion, importMigrated: imp.migrated, importSlotId: imp.sourceSlotId,
      slot1: loadedSlot1 ? { s: loadedSlot1.state.s, revision: loadedSlot1.state.revision, reason: loadedSlot1.reason } : null,
      slot2: loadedSlot2 ? { s: loadedSlot2.state.s, revision: loadedSlot2.state.revision, reason: loadedSlot2.reason } : null,
      auto: auto ? { s: auto.state.s, reason: auto.reason, revision: auto.state.revision } : null,
      badOk: bad.ok, badError: bad.error || '', slots,
    }
  })
  samples.slots = slotsRes
  check('migrat.slot.saveSlot1', slotsRes.slotSaveOk === true && Math.abs(slotsRes.slot1?.s - boot.s) < 0.01 && slotsRes.slot1?.reason === 'manual-slot', JSON.stringify(slotsRes.slot1))
  check('migrat.slot.independentFromAuto', Math.abs(slotsRes.auto?.s - boot.s) < 0.01 && slotsRes.auto?.reason === 'migrat-e2e' && slotsRes.slots.filter((x) => !x.isEmpty).length === 3, JSON.stringify(slotsRes.slots))
  check('migrat.export.bundleShape', slotsRes.exportFormat === 'shuyou-ts.save.export' && slotsRes.exportVersion === 1 && slotsRes.exportedSlotId === 'auto')
  check('migrat.import.roundtripSlot2', slotsRes.importOk === true && slotsRes.importFrom === 2 && slotsRes.importMigrated === false && Math.abs(slotsRes.slot2?.s - boot.s) < 0.01, JSON.stringify(slotsRes.slot2))
  check('migrat.import.rejectsFutureExport', slotsRes.badOk === false && /exportVersion/.test(slotsRes.badError), slotsRes.badError)

  // ---- 5. corrupt main -> recovered from backup ring + healed; corrupt raw preserved ----
  const recovery = await page.evaluate(async () => {
    const sm = await import('/src/core/saveMigration.ts')
    const svcMod = await import('/src/core/saveService.ts')
    localStorage.setItem('shuyou-ts.save.v1', '{"saveVersion":2,BROKEN')
    const svc = new svcMod.SaveService()
    const env = svc.load()
    const healedRaw = JSON.parse(localStorage.getItem('shuyou-ts.save.v1'))
    return {
      loaded: !!env,
      revision: env?.state?.revision ?? null,
      s: env?.state?.s ?? null,
      warnings: svc.lastLoadWarnings,
      healedValid: sm.validateSaveEnvelope(healedRaw).ok,
      healedVersion: healedRaw?.saveVersion,
      corruptPreserved: !!localStorage.getItem('shuyou-ts.save.corrupt.auto'),
      corruptRaw: (localStorage.getItem('shuyou-ts.save.corrupt.auto') || '').includes('BROKEN'),
      backups: JSON.parse(localStorage.getItem('shuyou-ts.save.backup.auto') || 'null')?.entries?.length ?? 0,
    }
  })
  samples.recovery = recovery
  check('migrat.recover.loadedFromBackup', recovery.loaded === true && recovery.s !== null && Math.abs(recovery.s - 1667) < 1, JSON.stringify({ revision: recovery.revision, s: recovery.s }))
  check('migrat.recover.warned', Array.isArray(recovery.warnings) && recovery.warnings.some((w) => w.includes('backup')), JSON.stringify(recovery.warnings))
  check('migrat.recover.healedMain', recovery.healedValid === true && recovery.healedVersion === 2)
  check('migrat.recover.corruptRawPreserved', recovery.corruptPreserved === true && recovery.corruptRaw === true)

  // ---- 6. after recovery the app still loads a valid save ------------------------------
  const finalRaw = await page.evaluate(() => JSON.parse(localStorage.getItem('shuyou-ts.save.v1')))
  check('migrat.recover.lineageIntact', finalRaw?.saveVersion === 2 && typeof finalRaw?.state?.saveId === 'string' && Array.isArray(finalRaw?.migrations) && finalRaw.migrations[0]?.from === 1)

  check('errors.console', consoleErrors.length === 0, JSON.stringify(consoleErrors.slice(0, 3)))
  check('errors.page', pageErrors.length === 0, JSON.stringify(pageErrors.slice(0, 3)))
} catch (error) {
  failed = true
  console.error('E-SAVE-MIGRATION-E2E exception:', error && error.stack ? error.stack : error)
  try { check('e2e.exception', false, String(error).slice(0, 400)) } catch { /* ignore */ }
} finally {
  try { if (browser) await browser.close() } catch { /* ignore */ }
}

const summary = { total: checks.length, pass: checks.filter((c) => c.ok).length, fail: checks.filter((c) => !c.ok).length }
const report = { generatedAt: new Date().toISOString(), base: BASE, summary, checks, samples }
try {
  mkdirSync(dirname(OUT), { recursive: true })
  writeFileSync(OUT, JSON.stringify(report, null, 2))
} catch (error) {
  console.error('could not write report:', error)
}
console.log('E-SAVE-MIGRATION-E2E: ' + (summary.fail === 0 ? 'PASS' : 'FAIL') + ' — ' + summary.pass + '/' + summary.total + ' checks — ' + OUT)
process.exit(summary.fail === 0 && !failed ? 0 : 1)
