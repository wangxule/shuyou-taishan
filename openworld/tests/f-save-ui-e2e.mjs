/**
 * F save manager UI e2e (task-87): the REAL app + REAL DOM + REAL localStorage + real download.
 *
 * Covers the whole save UI flow built on the E-stage SaveService/SaveSlotStore API:
 *   pause → 存档管理 → slot list → export JSON (browser download) → import invalid files
 *   (invalid JSON / future exportVersion / tampered checksum / missing save payload → errors,
 *   no slot touched) → import valid JSON into slot-1 → switch active slot + page reload →
 *   state restored, saves go to the active slot only → backup ring UI → restore backup
 *   (two-click confirm + reload) → settings → 存档 entry, Esc returns to settings →
 *   import to slot-2 + delete (two-click confirm, backup cleanup) → delete active slot
 *   (falls back to auto + reload) → switch to an empty slot (fresh game, next save writes it).
 *
 * Usage: node tests/f-save-ui-e2e.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/f-save-ui-e2e.json (F_SAVE_UI_E2E_OUT overrides).
 */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.F_SAVE_UI_E2E_OUT || resolve(ROOT, 'evidence', 'f-save-ui-e2e.json')
const SHOT_DIR = resolve(ROOT, 'evidence')
const EXPORT_SAMPLE = resolve(ROOT, 'evidence', 'f-save-ui-export-sample.json')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)

const ACTIVE_KEY = 'shuyou-ts.save.activeSlot.v1'
const slotKey = (id) => (id === 'auto' ? 'shuyou-ts.save.v1' : 'shuyou-ts.save.slot.' + id)
const backupKey = (id) => 'shuyou-ts.save.backup.' + id

const checks = []
const samples = {}
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 600) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 260) : ''))
}
const waitFor = async (pred, timeout = 7000) => {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    try { if (await pred()) return true } catch { /* navigation in flight */ }
    await page.waitForTimeout(70)
  }
  return false
}
const waitReady = () => waitFor(() => page.evaluate(() => !!window.__openworld?.state().ready), 60000)
const state = () => page.evaluate(() => window.__openworld.state())
const sm = () => page.evaluate(() => window.__openworld.saveManager())
const visible = async (sel) => (await page.locator(sel).count()) > 0 && !(await page.locator(sel).getAttribute('class') || '').includes('is-hidden')
const readRaw = (key) => page.evaluate((k) => localStorage.getItem(k), key)
const readJson = (key) => page.evaluate((k) => { const raw = localStorage.getItem(k); return raw ? JSON.parse(raw) : null }, key)
const statusText = () => page.locator('#save-status').textContent()
const statusKind = () => page.locator('#save-status').getAttribute('data-kind')

async function waitReloadAfter(action, timeout = 12000) {
  await page.evaluate(() => { window.__fsaveMarker = 1 })
  await action()
  const reloaded = await waitFor(async () => {
    try { return await page.evaluate(() => window.__fsaveMarker === undefined) } catch { return false }
  }, timeout)
  if (reloaded) await waitReady()
  return reloaded
}

async function pauseGame() {
  if ((await state()).screen === 'playing') await page.keyboard.press('Escape')
  return waitFor(async () => (await state()).screen === 'paused' && (await visible('#pause-layer')), 5000)
}

async function openSaveFromPause() {
  if (!(await visible('#pause-layer'))) await pauseGame()
  await page.click('#pause-saves-btn')
  return waitFor(async () => (await sm()).open === true && (await visible('#save-layer')), 5000)
}

async function openSaveFromTitleSettings() {
  await page.click('#settings-title-btn')
  const panel = await waitFor(async () => (await visible('#settings-layer')) && (await page.evaluate(() => window.__openworld.settings().panelOpen)), 5000)
  if (!panel) return false
  await page.locator('#settings-save-btn').scrollIntoViewIfNeeded()
  await page.click('#settings-save-btn')
  return waitFor(async () => (await sm()).open === true && (await visible('#save-layer')), 5000)
}

async function pickImportFile(name, text) {
  await page.locator('#save-import-file').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text, 'utf8') })
  return waitFor(async () => (await statusText()).includes('已选择'), 3000)
}

async function waitImportStatus(kind, needle, timeout = 5000) {
  return waitFor(async () => (await statusKind()) === kind && (await statusText()).includes(needle), timeout)
}

let browser = null
let page = null
let failed = false
try {
  browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true })
  page = await context.newPage()
  const consoleErrors = []
  const pageErrors = []
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500)) })
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))
  samples.consoleErrors = consoleErrors
  samples.pageErrors = pageErrors

  // ---- 0. fresh boot: save manager API + hidden layer + no active-slot key --------------------
  await page.goto(BASE + '/?zone=street&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready0 = await waitReady()
  check('boot.ready', ready0)
  if (!ready0) throw new Error('app did not become ready')
  await page.waitForTimeout(350)
  const bootState = await state()
  const bootS = bootState.s
  const bootSm = await sm()
  const mapInfo = await page.evaluate(() => { const m = window.__openworld.map(); return { sMin: m.sMin, sMax: m.sMax } })
  const routeSpan = Math.max(40, mapInfo.sMax - mapInfo.sMin)
  const sA = mapInfo.sMin + routeSpan * 0.25
  const sB = mapInfo.sMin + routeSpan * 0.70
  const sC = mapInfo.sMin + routeSpan * 0.45
  samples.route = { sMin: mapInfo.sMin, sMax: mapInfo.sMax, sA, sB, sC }
  samples.boot = { screen: bootState.screen, s: bootS, activeSlotId: bootSm.activeSlotId, slots: bootSm.slots.map((x) => [x.slotId, x.isEmpty]), routeMaxS: bootState.routeMaxS }
  check('boot.title', bootState.screen === 'title', bootState.screen)
  check('boot.saveManagerApi', bootSm.open === false && bootSm.activeSlotId === 'auto' && bootSm.storageAvailable === true && bootSm.slots.length === 4 && bootSm.slots.every((x) => x.isEmpty), JSON.stringify({ active: bootSm.activeSlotId, slots: bootSm.slots.map((x) => x.slotId) }))
  check('boot.settingsDebug', (await page.evaluate(() => { const s = window.__openworld.settings(); return s.saveManagerOpen === false && s.activeSlotId === 'auto' })))
  check('boot.layerHidden', (await page.locator('#save-layer').count()) === 1 && (await visible('#save-layer')) === false && (await page.locator('#save-layer').getAttribute('data-open')) === 'false')
  check('boot.noActiveSlotKey', (await readRaw(ACTIVE_KEY)) === null)

  // ---- 1. start → teleport sA → pause: enterPause persists the auto slot (rev 1) --------------
  await page.click('#start-btn')
  const playing0 = await waitFor(async () => (await state()).screen === 'playing', 5000)
  check('boot.started', playing0)
  await page.waitForTimeout(350)
  const tpA = await page.evaluate((s) => window.__openworld.teleportAtS(s), sA)
  await page.waitForTimeout(250)
  const afterTpA = await state()
  check('teleport.withinRouteDistinct', Math.abs(afterTpA.s - sA) < 2 && Math.abs(sA - sB) > 10 && Math.abs(sB - sC) > 10 && Math.abs(sC - sA) > 5, JSON.stringify({ sA: afterTpA.s, sB, sC }))
  const paused1 = await pauseGame()
  check('pause.openedByEsc', paused1)
  await page.waitForTimeout(250)
  const auto1 = await readJson(slotKey('auto'))
  const sSavedA = afterTpA.s
  samples.auto1 = { revision: auto1?.state?.revision, s: auto1?.state?.s, reason: auto1?.reason }
  check('pause.autoSavedOnEnter', !!auto1 && auto1.saveVersion === 2 && auto1.state.revision === 1 && Math.abs(auto1.state.s - sSavedA) < 1, JSON.stringify({ rev: auto1?.state?.revision, s: auto1?.state?.s, predicted: sSavedA }))
  check('pause.savesButtonVisible', await page.locator('#pause-saves-btn').isVisible())
  check('pause.saveButtonStillThere', await page.locator('#pause-save-btn').isVisible())

  // ---- 2. pause → 存档管理: slot list, active marker, import target default ----------------------
  const openedFromPause = await openSaveFromPause()
  check('save.openFromPause', openedFromPause && (await visible('#pause-layer')) === false && (await state()).screen === 'paused')
  const openInfo = await page.evaluate(() => ({
    rows: [...document.querySelectorAll('#save-slots .sv-slot')].map((el) => ({ id: el.dataset.saveSlot, state: el.dataset.saveState, active: el.dataset.active, text: el.textContent })),
    activeLine: document.getElementById('save-active-line').textContent,
    status: document.getElementById('save-status').textContent.trim(),
    importTarget: document.getElementById('save-import-target').value,
    importOptions: [...document.querySelectorAll('#save-import-target option')].map((o) => o.value),
    settings: window.__openworld.settings(),
  }))
  samples.openInfo = { activeLine: openInfo.activeLine, importTarget: openInfo.importTarget, rows: openInfo.rows.map((r) => [r.id, r.state, r.active]) }
  check('save.layerOpen', (await sm()).open === true && openInfo.settings.saveManagerOpen === true && (await visible('#save-layer')))
  check('save.slotRows4', openInfo.rows.length === 4 && openInfo.rows.map((r) => r.id).join(',') === 'auto,slot-1,slot-2,slot-3' && openInfo.rows[0].state === 'active' && openInfo.rows[0].active === 'true' && openInfo.rows[1].state === 'empty', JSON.stringify(openInfo.rows.map((r) => r.id + ':' + r.state)))
  check('save.autoRowDetail', /自动存档/.test(openInfo.rows[0].text) && /当前使用/.test(openInfo.rows[0].text) && /revision 1/.test(openInfo.rows[0].text) && /原因 pause/.test(openInfo.rows[0].text), openInfo.rows[0].text.slice(0, 200))
  check('save.activeLine', openInfo.activeLine.includes('当前槽：自动存档') && openInfo.activeLine.includes('已用 1 / 4 槽'), openInfo.activeLine)
  check('save.statusDefault', openInfo.status.includes('就绪'), openInfo.status.slice(0, 80))
  check('save.importTargetDefault', openInfo.importTarget === 'slot-1' && openInfo.importOptions.join(',') === 'auto,slot-1,slot-2,slot-3', openInfo.importTarget)
  check('save.emptySlotButtons', await page.evaluate(() => { const row = document.querySelector('#save-slots [data-save-slot="slot-1"]'); return row.querySelector('[data-save-switch]') !== null && row.querySelector('[data-save-export]').disabled === true && row.querySelector('[data-save-delete]').disabled === true && row.querySelector('[data-save-backups]') !== null }))
  await page.screenshot({ path: resolve(SHOT_DIR, 'f-save-ui-panel.png') })

  // ---- 3. export JSON: real browser download + bundle shape -------------------------------------
  const downloadPromise = page.waitForEvent('download', { timeout: 8000 })
  await page.click('[data-save-export="auto"]')
  let download = null
  try { download = await downloadPromise } catch { /* handled below */ }
  let exportedText = ''
  let exportedName = ''
  if (download) {
    exportedName = download.suggestedFilename()
    const p = await download.path()
    if (p) exportedText = readFileSync(p, 'utf8')
  }
  let exported = null
  try { exported = JSON.parse(exportedText) } catch { /* handled below */ }
  if (exportedText) writeFileSync(EXPORT_SAMPLE, exportedText)
  samples.exported = { filename: exportedName, bytes: exportedText.length, format: exported?.format, exportVersion: exported?.exportVersion, slotId: exported?.slotId, s: exported?.save?.state?.s, revision: exported?.save?.state?.revision }
  check('export.downloadTriggered', !!download && /^shuyou-taishan-save-auto-\d{8}T\d{6}Z\.json$/.test(exportedName), exportedName)
  check('export.bundleShape', !!exported && exported.format === 'shuyou-ts.save.export' && exported.exportVersion === 1 && exported.slotId === 'auto' && exported.save?.saveVersion === 2 && exported.save?.state?.revision === 1 && Math.abs(exported.save.state.s - sSavedA) < 1, JSON.stringify(samples.exported))
  check('export.statusText', (await waitFor(async () => (await statusKind()) === 'ok' && (await statusText()).includes('已导出'), 3000)) && (await statusText()).includes(exportedName), (await statusText()).slice(0, 140))

  // ---- 4. invalid imports: visible validation errors, target slot untouched --------------------
  const beforeBad = await readRaw(slotKey('slot-1'))
  await pickImportFile('broken.json', '{"saveVersion":2,BROKEN')
  await page.click('#save-import-btn')
  const badJsonOk = await waitImportStatus('error', 'invalid JSON')
  const badJsonDetail = await page.locator('#save-import-detail').textContent()
  check('import.invalidJsonError', badJsonOk && (await statusText()).includes('导入失败') && /invalid JSON/.test(badJsonDetail) && (await page.locator('#save-import-detail li').count()) >= 1, badJsonDetail.slice(0, 200))
  check('import.invalidJsonNoWrite', (await readRaw(slotKey('slot-1'))) === beforeBad && (await sm()).slots[1].isEmpty === true)

  const futureBundle = JSON.parse(exportedText)
  futureBundle.exportVersion = 99
  await pickImportFile('future.json', JSON.stringify(futureBundle))
  await page.click('#save-import-btn')
  const futureOk = await waitImportStatus('error', 'exportVersion')
  const futureDetail = await page.locator('#save-import-detail').textContent()
  check('import.futureExportRejected', futureOk && /unsupported future export version 99/.test(futureDetail), futureDetail.slice(0, 200))

  const tamperedBundle = JSON.parse(exportedText)
  tamperedBundle.save.state.s = tamperedBundle.save.state.s + 1
  await pickImportFile('tampered.json', JSON.stringify(tamperedBundle))
  await page.click('#save-import-btn')
  const tamperedOk = await waitImportStatus('error', 'checksum')
  const tamperedDetail = await page.locator('#save-import-detail').textContent()
  check('import.checksumMismatchRejected', tamperedOk && /checksum: mismatch/.test(tamperedDetail), tamperedDetail.slice(0, 200))

  await pickImportFile('no-save.json', JSON.stringify({ format: 'shuyou-ts.save.export', exportVersion: 1, exportedAt: new Date().toISOString() }))
  await page.click('#save-import-btn')
  const missingOk = await waitImportStatus('error', 'missing save payload')
  check('import.missingPayloadRejected', missingOk, (await statusText()).slice(0, 200))
  check('import.rejectedSlotsUntouched', (await sm()).slots.map((x) => x.slotId + ':' + x.isEmpty).join(',') === 'auto:false,slot-1:true,slot-2:true,slot-3:true' && (await readRaw(slotKey('slot-1'))) === null)
  await page.screenshot({ path: resolve(SHOT_DIR, 'f-save-ui-import-errors.png') })

  // ---- 5. valid import into slot-1 (default target) --------------------------------------------
  await pickImportFile('auto-export.json', exportedText)
  await page.click('#save-import-btn')
  const goodImport = await waitImportStatus('ok', '导入成功')
  const importStatus = await statusText()
  const slot1AfterImport = await readJson(slotKey('slot-1'))
  const importView = await sm()
  samples.importSuccess = { status: importStatus.slice(0, 300), rev: slot1AfterImport?.state?.revision, s: slot1AfterImport?.state?.s }
  check('import.validIntoSlot1', goodImport && importStatus.includes('存档 1') && importStatus.includes('revision 1') && importStatus.includes('s ') && slot1AfterImport?.state?.revision === 1 && Math.abs(slot1AfterImport.state.s - sSavedA) < 1, importStatus.slice(0, 260))
  check('import.slot1RowUpdated', importView.slots[1].isEmpty === false && importView.slots[1].valid === true && Math.abs(importView.slots[1].s - sSavedA) < 1 && importView.slots[1].revision === 1, JSON.stringify(importView.slots[1]).slice(0, 260))
  check('import.rowDomSaved', (await page.locator('#save-slots [data-save-slot="slot-1"]').getAttribute('data-save-state')) === 'saved' && (await page.locator('#save-slots [data-save-slot="slot-1"] [data-save-export]').isEnabled()) === true)
  check('import.usedCount2', (await page.locator('#save-active-line').textContent()).includes('已用 2 / 4 槽'))

  // ---- 6. close button returns to pause; resume; second auto save + pause-save button ----------
  await page.click('#save-close-btn')
  const backToPause = await waitFor(async () => (await sm()).open === false && (await visible('#pause-layer')) && (await state()).screen === 'paused', 3000)
  check('save.closeButtonReturnsToPause', backToPause && (await page.evaluate(() => window.__openworld.settings().saveManagerOpen)) === false)
  await page.keyboard.press('Escape')
  const resumed = await waitFor(async () => (await state()).screen === 'playing', 3000)
  check('pause.escResumesAfterSaveUi', resumed)

  await page.evaluate((s) => window.__openworld.teleportAtS(s), sB)
  await page.waitForTimeout(250)
  const sSavedB = (await state()).s
  await pauseGame()
  await page.waitForTimeout(250)
  const auto2 = await readJson(slotKey('auto'))
  check('save.secondPauseBumpsRevision', auto2?.state?.revision === 2 && Math.abs(auto2.state.s - sSavedB) < 1, JSON.stringify({ rev: auto2?.state?.revision, s: auto2?.state?.s }))
  await page.click('#pause-save-btn')
  await page.waitForTimeout(250)
  const auto3 = await readJson(slotKey('auto'))
  const auto3Backup = await readJson(backupKey('auto'))
  check('save.pauseSaveButtonWritesActiveSlot', auto3?.state?.revision === 3 && Math.abs(auto3.state.s - sSavedB) < 1 && (await page.locator('#pause-save-note').textContent()).includes('已保存'), JSON.stringify({ rev: auto3?.state?.revision, s: auto3?.state?.s }))
  check('save.autoBackupRingGrows', Array.isArray(auto3Backup?.entries) && auto3Backup.entries.length === 2 && auto3Backup.entries[0].envelope.state.revision === 2 && auto3Backup.entries[1].envelope.state.revision === 1, JSON.stringify(auto3Backup?.entries?.map((e) => e.envelope?.state?.revision)))
  const slot1BeforeSwitch = await readJson(slotKey('slot-1'))
  check('save.otherSlotUnchangedByAutoSaves', slot1BeforeSwitch?.state?.revision === 1 && Math.abs(slot1BeforeSwitch.state.s - sSavedA) < 1)

  // ---- 7. switch active slot → save current auto (rev 4) → reload → slot-1 state restored ------
  const openedAgain = await openSaveFromPause()
  check('save.reopenFromPause', openedAgain)
  const beforeSwitchView = await sm()
  check('save.preSwitchView', beforeSwitchView.activeSlotId === 'auto' && beforeSwitchView.slots[0].revision === 3 && beforeSwitchView.slots[1].revision === 1 && beforeSwitchView.backups.auto.length === 2, JSON.stringify({ a: beforeSwitchView.slots[0].revision, b: beforeSwitchView.slots[1].revision }))
  const switched = await waitReloadAfter(async () => { await page.click('#save-slots [data-save-switch="slot-1"]') }, 15000)
  check('switch.reloadsPage', switched)
  if (switched) await page.waitForTimeout(300)
  const afterSwitch = await state()
  const afterSwitchSm = await sm()
  const auto4 = await readJson(slotKey('auto'))
  const slot1AfterSwitch = await readJson(slotKey('slot-1'))
  samples.switch = { activeSlotId: afterSwitchSm.activeSlotId, screen: afterSwitch.screen, s: afterSwitch.s, autoRev: auto4?.state?.revision, autoS: auto4?.state?.s, slot1Rev: slot1AfterSwitch?.state?.revision, slot1S: slot1AfterSwitch?.state?.s }
  check('switch.activeSlotPersisted', afterSwitchSm.activeSlotId === 'slot-1' && (await readRaw(ACTIVE_KEY)) === 'slot-1', String(await readRaw(ACTIVE_KEY)))
  check('switch.currentProgressSavedToOldSlotFirst', auto4?.state?.revision === 4 && Math.abs(auto4.state.s - sSavedB) < 1 && Math.abs(slot1AfterSwitch.state.s - sSavedA) < 1, JSON.stringify({ autoRev: auto4?.state?.revision, autoS: auto4?.state?.s, slot1S: slot1AfterSwitch?.state?.s }))
  check('switch.reloadsToTitleWithSlot1State', afterSwitch.screen === 'title' && Math.abs(afterSwitch.s - sSavedA) < 1, JSON.stringify({ screen: afterSwitch.screen, s: afterSwitch.s, expected: sSavedA }))
  const restoredGameplayMatches = await page.evaluate(() => {
    const env = JSON.parse(localStorage.getItem('shuyou-ts.save.slot.slot-1') || 'null')
    const g = window.__openworld.gameplay()
    if (!env || !g) return { ok: false }
    return { ok: JSON.stringify(g.state) === JSON.stringify(env.state.gameplay), savedKeys: Object.keys(env.state.gameplay || {}).length, liveKeys: Object.keys(g.state || {}).length }
  })
  check('switch.gameplayStateRestored', restoredGameplayMatches.ok === true, JSON.stringify(restoredGameplayMatches))

  await page.click('#start-btn')
  const playingAfterSwitch = await waitFor(async () => (await state()).screen === 'playing', 5000)
  await page.waitForTimeout(350)
  check('switch.startPlaysFromRestoredS', playingAfterSwitch && Math.abs((await state()).s - sSavedA) < 1, JSON.stringify({ s: (await state()).s, expected: sSavedA }))

  // ---- 8. saves now go to the ACTIVE slot only; pause bumps slot-1 to rev 2 ---------------------
  await pauseGame()
  await page.waitForTimeout(250)
  const slot1Rev2 = await readJson(slotKey('slot-1'))
  const autoAfterActiveSave = await readJson(slotKey('auto'))
  check('active.saveGoesToSlot1', slot1Rev2?.state?.revision === 2 && Math.abs(slot1Rev2.state.s - sSavedA) < 1, JSON.stringify({ rev: slot1Rev2?.state?.revision, s: slot1Rev2?.state?.s }))
  check('active.autoSlotUntouched', autoAfterActiveSave?.state?.revision === 4 && Math.abs(autoAfterActiveSave.state.s - sSavedB) < 1, JSON.stringify({ rev: autoAfterActiveSave?.state?.revision, s: autoAfterActiveSave?.state?.s }))
  await openSaveFromPause()
  const viewAfterActiveSave = await sm()
  check('active.backupAfterActiveSave', viewAfterActiveSave.backups['slot-1'].length === 1 && viewAfterActiveSave.backups['slot-1'][0].revision === 1, JSON.stringify(viewAfterActiveSave.backups['slot-1'].map((b) => b.revision)))
  await page.click('#save-close-btn')
  await waitFor(async () => (await sm()).open === false, 2000)
  await page.keyboard.press('Escape')
  await waitFor(async () => (await state()).screen === 'playing', 3000)

  // ---- 9. teleport sC + pause → slot-1 rev 3, backup ring [rev2, rev1] ------------------------
  await page.evaluate((s) => window.__openworld.teleportAtS(s), sC)
  await page.waitForTimeout(250)
  const sSavedC = (await state()).s
  await pauseGame()
  await page.waitForTimeout(250)
  const slot1Rev3 = await readJson(slotKey('slot-1'))
  check('backup.rev3AfterSecondActiveSave', slot1Rev3?.state?.revision === 3 && Math.abs(slot1Rev3.state.s - sSavedC) < 1, JSON.stringify({ rev: slot1Rev3?.state?.revision, s: slot1Rev3?.state?.s }))
  await openSaveFromPause()
  await page.click('#save-slots [data-save-backups="slot-1"]')
  await page.waitForTimeout(200)
  const backupPanel = await page.evaluate(() => {
    const list = document.querySelector('#save-slots [data-save-backups-list="slot-1"]')
    return {
      exists: !!list,
      count: list ? list.querySelectorAll('.sv-backup-row').length : -1,
      rows: list ? [...list.querySelectorAll('.sv-backup-row')].map((el) => el.textContent.trim().replace(/\s+/g, ' ')) : [],
      expanded: document.querySelector('#save-slots [data-save-backups="slot-1"]')?.getAttribute('aria-expanded'),
    }
  })
  samples.backupPanel = backupPanel
  check('backup.panelExpandsWith2Rows', backupPanel.exists === true && backupPanel.count === 2 && backupPanel.expanded === 'true', JSON.stringify(backupPanel.rows))
  check('backup.rowsNewestFirst', backupPanel.rows.length === 2 && /#1/.test(backupPanel.rows[0]) && /rev 2/.test(backupPanel.rows[0]) && /#2/.test(backupPanel.rows[1]) && /rev 1/.test(backupPanel.rows[1]), JSON.stringify(backupPanel.rows).slice(0, 300))
  await page.screenshot({ path: resolve(SHOT_DIR, 'f-save-ui-backups.png') })

  // ---- 10. restore backup #2 (rev 1 · sA): two-click confirm → reload → main restored ----------
  const restoreBtn = '#save-slots [data-save-restore="slot-1"][data-backup-index="1"]'
  await page.click(restoreBtn)
  await page.waitForTimeout(200)
  const armed = await page.evaluate(() => {
    const b = document.querySelector('#save-slots [data-save-restore="slot-1"][data-backup-index="1"]')
    return { armed: b?.getAttribute('data-armed'), text: b?.textContent, status: document.getElementById('save-status').textContent.trim(), rev: JSON.parse(localStorage.getItem('shuyou-ts.save.slot.slot-1') || 'null')?.state?.revision }
  })
  check('backup.restoreFirstClickArmsOnly', armed.armed === 'true' && armed.text.includes('确认恢复') && armed.rev === 3 && armed.status.includes('再次点击'), JSON.stringify(armed).slice(0, 300))
  const restoredReload = await waitReloadAfter(async () => { await page.click(restoreBtn) }, 15000)
  check('backup.restoreReloadsPage', restoredReload)
  if (restoredReload) await page.waitForTimeout(300)
  const restoredState = await state()
  const restoredSm = await sm()
  const slot1Restored = await readJson(slotKey('slot-1'))
  const backupsAfterRestore = await readJson(backupKey('slot-1'))
  samples.restore = { activeSlotId: restoredSm.activeSlotId, screen: restoredState.screen, s: restoredState.s, rev: slot1Restored?.state?.revision, backupRevs: backupsAfterRestore?.entries?.map((e) => e.envelope?.state?.revision) }
  check('backup.restoreWritesMain', slot1Restored?.state?.revision === 1 && Math.abs(slot1Restored.state.s - sSavedA) < 1, JSON.stringify({ rev: slot1Restored?.state?.revision, s: slot1Restored?.state?.s }))
  check('backup.restoreReloadsActiveState', restoredSm.activeSlotId === 'slot-1' && Math.abs(restoredState.s - sSavedA) < 1 && restoredState.screen === 'title', JSON.stringify({ s: restoredState.s, screen: restoredState.screen }))
  check('backup.ringUnchangedByRestore', Array.isArray(backupsAfterRestore?.entries) && backupsAfterRestore.entries.length === 2 && backupsAfterRestore.entries[0].envelope.state.revision === 2 && backupsAfterRestore.entries[1].envelope.state.revision === 1, JSON.stringify(samples.restore.backupRevs))
  check('backup.autoUnchangedByRestore', (await readJson(slotKey('auto')))?.state?.revision === 4)

  // ---- 11. settings → 存档 entry: summary, open, Esc → settings (not pause) ---------------------
  await page.click('#settings-title-btn')
  const titleSettings = await waitFor(async () => (await visible('#settings-layer')), 4000)
  await page.waitForTimeout(200)
  const summary = await page.locator('#settings-save-summary').textContent()
  samples.settingsSummary = summary
  check('settings.saveSection', titleSettings && summary.includes('当前槽：存档 1') && summary.includes('已用 2 / 4 槽'), summary)
  await page.locator('#settings-save-btn').scrollIntoViewIfNeeded()
  await page.click('#settings-save-btn')
  const fromSettings = await waitFor(async () => (await sm()).open === true && (await visible('#save-layer')), 4000)
  check('settings.saveButtonOpensSaveManager', fromSettings && (await visible('#settings-layer')) === false)
  check('settings.settingsFlagsWhileSaveOpen', await page.evaluate(() => { const s = window.__openworld.settings(); return s.panelOpen === false && s.saveManagerOpen === true && s.pauseOpen === false }))
  await page.keyboard.press('Escape')
  const backToSettings = await waitFor(async () => (await sm()).open === false && (await visible('#settings-layer')) && (await page.evaluate(() => window.__openworld.settings().panelOpen === true)), 3000)
  check('settings.escFromSaveReturnsToSettings', backToSettings && (await state()).screen === 'title')
  await page.keyboard.press('Escape')
  const settingsClosed = await waitFor(async () => (await visible('#settings-layer')) === false && (await page.evaluate(() => window.__openworld.settings().panelOpen === false)), 3000)
  check('settings.escClosesBackToTitle', settingsClosed && (await state()).screen === 'title')

  // ---- 12. import → slot-2 (twice → backup ring) → two-click delete removes slot + backups -----
  const openFromTitle2 = await openSaveFromTitleSettings()
  check('settings.saveOpensAgainFromTitle', openFromTitle2)
  await page.selectOption('#save-import-target', 'slot-2')
  check('import.targetSelectable', (await page.locator('#save-import-target').inputValue()) === 'slot-2')
  await pickImportFile('auto-export.json', exportedText)
  await page.click('#save-import-btn')
  const impSlot2a = await waitImportStatus('ok', '导入成功')
  check('import.intoSlot2', impSlot2a && (await statusText()).includes('存档 2') && (await sm()).slots[2].isEmpty === false)
  await pickImportFile('auto-export.json', exportedText)
  await page.click('#save-import-btn')
  const impSlot2b = await waitImportStatus('ok', '导入成功')
  await page.waitForTimeout(200)
  const afterSlot2Twice = await sm()
  samples.slot2Twice = { backups: afterSlot2Twice.backups['slot-2'].length, rev: afterSlot2Twice.slots[2].revision }
  check('import.secondImportKeepsOldInBackup', impSlot2b && afterSlot2Twice.backups['slot-2'].length === 1 && afterSlot2Twice.slots[2].revision === 1, JSON.stringify(samples.slot2Twice))
  check('import.slot2BackupKeyPresent', (await readRaw(backupKey('slot-2'))) !== null && (await readRaw(slotKey('slot-2'))) !== null)

  await page.click('#save-slots [data-save-delete="slot-2"]')
  await page.waitForTimeout(200)
  const armedDelete = await page.evaluate(() => {
    const b = document.querySelector('#save-slots [data-save-delete="slot-2"]')
    return { armed: b?.getAttribute('data-armed'), text: b?.textContent, status: document.getElementById('save-status').textContent.trim(), stillThere: localStorage.getItem('shuyou-ts.save.slot.slot-2') !== null }
  })
  check('delete.firstClickArmsOnly', armedDelete.armed === 'true' && armedDelete.text.includes('确认删除') && armedDelete.stillThere === true && armedDelete.status.includes('再次点击'), JSON.stringify(armedDelete).slice(0, 300))
  await page.click('#save-slots [data-save-delete="slot-2"]')
  const deletedSlot2 = await waitFor(async () => (await statusKind()) === 'ok' && (await statusText()).includes('已删除'), 3000)
  check('delete.slot2Removed', deletedSlot2 && (await readRaw(slotKey('slot-2'))) === null && (await readRaw(backupKey('slot-2'))) === null, (await statusText()).slice(0, 200))
  check('delete.slot2RowEmptyAndStillOpen', (await page.locator('#save-slots [data-save-slot="slot-2"]').getAttribute('data-save-state')) === 'empty' && (await sm()).open === true && (await state()).screen === 'title')
  check('delete.activeUnchangedAfterInactiveDelete', (await sm()).activeSlotId === 'slot-1' && (await readRaw(ACTIVE_KEY)) === 'slot-1')

  // ---- 13. delete the ACTIVE slot → falls back to auto + reloads (auto state restored) ---------
  await page.click('#save-slots [data-save-delete="slot-1"]')
  await page.waitForTimeout(150)
  check('delete.activeFirstClickArms', (await page.locator('#save-slots [data-save-delete="slot-1"]').getAttribute('data-armed')) === 'true')
  const delActiveReload = await waitReloadAfter(async () => { await page.click('#save-slots [data-save-delete="slot-1"]') }, 15000)
  check('delete.activeSlotReloads', delActiveReload)
  if (delActiveReload) await page.waitForTimeout(300)
  const afterDelActive = await state()
  const smAfterDelActive = await sm()
  samples.delActive = { activeSlotId: smAfterDelActive.activeSlotId, activeKey: await readRaw(ACTIVE_KEY), screen: afterDelActive.screen, s: afterDelActive.s, slot1Raw: (await readRaw(slotKey('slot-1'))) !== null, autoRev: (await readJson(slotKey('auto')))?.state?.revision }
  check('delete.activeFallsBackToAuto', smAfterDelActive.activeSlotId === 'auto' && (await readRaw(ACTIVE_KEY)) === 'auto' && smAfterDelActive.slots[1].isEmpty === true && (await readRaw(slotKey('slot-1'))) === null)
  check('delete.activeReloadLoadsAutoState', afterDelActive.screen === 'title' && Math.abs(afterDelActive.s - sSavedB) < 1, JSON.stringify({ s: afterDelActive.s, expected: sSavedB }))
  check('delete.activeAutoRowActive', smAfterDelActive.activeSlotId === 'auto' && smAfterDelActive.slots[0].isEmpty === false && smAfterDelActive.slots[0].valid === true && smAfterDelActive.slots[1].isEmpty === true, JSON.stringify(smAfterDelActive.slots.map((x) => x.slotId + ':' + x.isEmpty)))

  // ---- 14. switch to empty slot-3 from title: fresh game, next save writes slot-3 only ---------
  const openFromTitle3 = await openSaveFromTitleSettings()
  check('switch.emptySlotFlowOpens', openFromTitle3)
  const switchEmptyReload = await waitReloadAfter(async () => { await page.click('#save-slots [data-save-switch="slot-3"]') }, 15000)
  check('switch.emptySlotReloads', switchEmptyReload)
  if (switchEmptyReload) await page.waitForTimeout(300)
  const afterEmptySwitch = await state()
  const smAfterEmpty = await sm()
  samples.emptySwitch = { activeSlotId: smAfterEmpty.activeSlotId, activeKey: await readRaw(ACTIVE_KEY), screen: afterEmptySwitch.screen, s: afterEmptySwitch.s, bootS, slot3Empty: smAfterEmpty.slots[3].isEmpty }
  check('switch.emptySlotBecomesActive', smAfterEmpty.activeSlotId === 'slot-3' && (await readRaw(ACTIVE_KEY)) === 'slot-3')
  check('switch.emptySlotStartsFresh', afterEmptySwitch.screen === 'title' && Math.abs(afterEmptySwitch.s - bootS) < 1 && smAfterEmpty.slots[3].isEmpty === true, JSON.stringify(samples.emptySwitch))
  check('switch.emptySlotAutoUntouched', (await readJson(slotKey('auto')))?.state?.revision === 4)

  await page.click('#start-btn')
  await waitFor(async () => (await state()).screen === 'playing', 5000)
  await page.waitForTimeout(300)
  await pauseGame()
  await page.waitForTimeout(300)
  const slot3Saved = await readJson(slotKey('slot-3'))
  check('switch.emptySlotNextSaveWritesSlot3', slot3Saved?.state?.revision === 1 && Math.abs(slot3Saved.state.s - bootS) < 2, JSON.stringify({ rev: slot3Saved?.state?.revision, s: slot3Saved?.state?.s }))
  check('switch.emptySlotSaveLeavesAutoAlone', (await readJson(slotKey('auto')))?.state?.revision === 4)
  await openSaveFromPause()
  check('switch.finalViewShowsSlot3Active', (await sm()).activeSlotId === 'slot-3' && (await page.locator('#save-slots [data-save-slot="slot-3"]').getAttribute('data-active')) === 'true')
  await page.screenshot({ path: resolve(SHOT_DIR, 'f-save-ui-slot3-active.png') })

  // ---- 15. error budget -----------------------------------------------------------------------
  const apiErrors = await page.evaluate(() => window.__openworld.errors())
  check('errors.console', consoleErrors.length === 0, JSON.stringify(consoleErrors.slice(0, 4)))
  check('errors.page', pageErrors.length === 0, JSON.stringify(pageErrors.slice(0, 4)))
  check('errors.api', apiErrors.length === 0, JSON.stringify(apiErrors.slice(0, 4)))
  failed = checks.some((c) => !c.ok)
} catch (error) {
  failed = true
  console.error('F-SAVE-UI-E2E ERROR:', error && error.stack ? error.stack : error)
  try { check('e2e.exception', false, String(error).slice(0, 500)) } catch { /* ignore */ }
} finally {
  try { if (browser) await browser.close() } catch { /* ignore */ }
}

const summary = { total: checks.length, pass: checks.filter((c) => c.ok).length, fail: checks.filter((c) => !c.ok).length }
const report = { generatedAt: new Date().toISOString(), base: BASE, ok: !failed && summary.fail === 0, summary, checks, samples }
try {
  mkdirSync(dirname(OUT), { recursive: true })
  writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
} catch (error) {
  console.error('could not write report:', error)
}
console.log('F-SAVE-UI-E2E: ' + (report.ok ? 'PASS' : 'FAIL') + ' — ' + summary.pass + '/' + summary.total + ' checks — ' + OUT)
process.exitCode = report.ok ? 0 : 1
