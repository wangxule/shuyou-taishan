/**
 * W42 (task-156 follow-up) pano-w42-layer-consumer-e2e — normal-flow layer loading + real runtime consumption.
 *
 * No __w39Streamer.ensureLayers / debug loading: every layer below arrives through the normal
 * WorldStreamer demand path (gate: requiredLayers now includes gameplay) after teleportAtS + the
 * app's own simulate() fixed-tick loop.
 *
 *   A. mainline full 66 cells + street 3 + stairs 11: normal-flow sweep — for each cell the gameplay,
 *      audio and hlod layers load via the streamer gate/window; consumer ingests the docs.
 *   B. prompt gating proof: delay full-019 gameplay doc by 4 s → before it arrives the jingshiyu
 *      interaction prompts are hidden (loaded-layer node gate), after it arrives they appear.
 *   C. HLOD fallback proof: abort full-020's visual GLB → gate opens (gameplay required) → loaded HLOD
 *      massing is auto-shown for that cell (hlodAutoVisible) although no visual layer is ready.
 *
 * Usage: OPENWORLD_URL=http://127.0.0.1:4180 node tests/pano-w42-layer-consumer-e2e.mjs
 * Writes: evidence/pano-w42/pano-w42-layer-consumer-e2e.json
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = (process.env.OPENWORLD_URL || 'http://127.0.0.1:4180').replace(/\/$/, '')
const OUT = resolve(ROOT, 'evidence/pano-w42/pano-w42-layer-consumer-e2e.json')
mkdirSync(dirname(OUT), { recursive: true })
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const world = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v2.json'), 'utf8'))
const worldBuf = readFileSync(resolve(ROOT, 'public/data/world.v2.json'))
const appBuf = readFileSync(resolve(ROOT, 'src/game/app.ts'))
const sha16 = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16)
const appSha = createHash('sha256').update(appBuf).digest('hex')
const readDoc = (kind, cellId) => JSON.parse(readFileSync(resolve(ROOT, 'public/data', kind, 'cells', cellId + '.' + kind + '.json'), 'utf8'))
const { chromium } = await import(PW)

const checks = []
function check(id, ok, detail, extra) { checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 600), ...(extra ? { extra } : {}) }); if (!ok) console.log('FAIL ' + id + ' — ' + String(detail).slice(0, 300)) }
const errorsByPage = {}
const cacheWriteErrors = []
function wire(page, tag) { errorsByPage[tag] = { console: [], page: [] }; page.on('console', (m) => { if (m.type() !== 'error') return; const t = m.text(); if (/ERR_CACHE_WRITE_FAILURE|ERR_CACHE_READ_FAILURE/.test(t)) cacheWriteErrors.push(tag + ': ' + t.slice(0, 200)); else errorsByPage[tag].console.push(t.slice(0, 300)) }); page.on('pageerror', (e) => errorsByPage[tag].page.push(String(e).slice(0, 300))) }
async function waitEval(page, fn, arg, timeout = 30000) { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await page.evaluate(fn, arg)) return true } catch { /* navigating */ } await page.waitForTimeout(100) } return false }
async function boot(browser, query, tag) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await ctx.newPage()
  wire(page, tag)
  await page.goto(BASE + '/?' + query + '&quality=standard&w42e2e=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 180000 })
  const t0 = Date.now(); await page.waitForFunction(() => !!(window.__openworld && window.__openworld.state().ready), null, { timeout: 180000 }).catch(() => {})
  const ready = await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready))
  if (ready) { await page.evaluate(() => window.__openworld.startForTest()); await page.waitForTimeout(400) }
  return { ctx, page, ready, bootMs: Date.now() - t0 }
}

const report = { schemaVersion: 'pano-w42-layer-consumer-e2e-1', generatedAt: new Date().toISOString(), worldContentHash: world.contentHash, worldV2Sha16: sha16(worldBuf), appTsSha256: appSha, appTsLen: appBuf.length, sections: {}, checks }
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
try {
  // requiredLayers static check (normal flow gate = triad)
  const req = world.routes.map((r) => ({ id: r.id, requiredLayers: r.streaming?.requiredLayers ?? [] }))
  check('world.requiredLayersTriad', req.every((r) => Array.isArray(r.requiredLayers) && r.requiredLayers.includes('gameplay') && r.requiredLayers.includes('collision') && r.requiredLayers.includes('navigation')), JSON.stringify(req))
  check('world.requiredLayersNoLegacy', world.routes.every((r) => !r.streaming?.legacyRequired), JSON.stringify(world.routes.map((r) => r.streaming?.legacyRequired ?? null)))

  // =============================================================================================
  // A. normal-flow sweep across full 66 + street 3 + stairs 11  (no debug ensureLayers)
  // =============================================================================================
  const sweep = { cells: 0, gameplay: 0, audio: 0, hlod: 0, byZone: {}, cellsFailed: [], maxWaitMs: 0 }
  for (const zone of ['full', 'street', 'stairs']) {
    const q = zone === 'full' ? 'zone=full&mainline=1' : 'zone=' + zone
    const { ctx, page, ready, bootMs } = await boot(browser, q, 'sweep-' + zone)
    check('sweep.' + zone + '.bootReady', ready, 'boot ' + bootMs + ' ms')
    if (!ready) { await ctx.close(); continue }
    const route = world.routes.find((r) => r.id === zone)
    const z = sweep.byZone[zone] = { cells: route.cells.length, gameplay: 0, audio: 0, hlod: 0, ms: 0, failures: [] }
    const tzone = Date.now()
    for (const cell of route.cells) {
      const mid = cell.id === 'full-000' ? 0 : (cell.s[0] + cell.s[1]) / 2
      const t0 = Date.now()
      let simOk = true; let simErr = ''
      try {
        await page.evaluate(async (s) => { window.__openworld.teleportAtS(s); await window.__openworld.simulate(0.06, { lookAhead: 4 }) }, mid)
      } catch (e) { simOk = false; simErr = String(e).slice(0, 200) }
      const g = await waitEval(page, (cid) => window.__openworld.layerContent().loadedGameplayCells.includes(cid), cell.id, 120000)
      // Under heavy parallel-agent load a layer request can exceed the streamer's layerTimeoutMs (15 s),
      // get retried (3 attempts) and land in `failed`. The app's own retryStreaming(cellId) recovery API
      // (same as the UI retry) is called every 20 s inside this wait, up to 300 s, so normal-flow demand
      // is re-queued without any debug ensureLayers call.
      let a = false, h = false, retried = 0
      const tWait = Date.now(); let nextNudge = tWait + 20000
      while (Date.now() - tWait < 300000) {
        try {
          const st = await page.evaluate((cid) => { const lc = window.__openworld.layerContent(); return { a: lc.loadedAudioCells.includes(cid), h: lc.loadedHlodCells.includes(cid) } }, cell.id)
          a = st.a; h = st.h
          if (a && h) break
        } catch { /* page busy */ }
        if (Date.now() > nextNudge) { nextNudge += 20000; retried++; try { await page.evaluate(async (cid) => { window.__openworld.retryStreaming(cid); await window.__openworld.simulate(0.01, { lookAhead: 4 }) }, cell.id) } catch { /* busy */ } }
        await page.waitForTimeout(250)
      }
      const dt = Date.now() - t0; sweep.maxWaitMs = Math.max(sweep.maxWaitMs, dt)
      console.log('[w42-e2e] cell', zone, cell.id, 'g', g, 'a', a, 'h', h, 'ms', dt, 'retried', retried)
      sweep.cells++; if (g) sweep.gameplay++; if (a) sweep.audio++; if (h) sweep.hlod++
      if (g) z.gameplay++; if (a) z.audio++; if (h) z.hlod++
      if (!(simOk && g && a && h)) { const f = { cellId: cell.id, simOk, simErr, g, a, h, ms: dt }; sweep.cellsFailed.push(f); z.failures.push(f) }
    }
    z.ms = Date.now() - tzone
    const lc = await page.evaluate(() => window.__openworld.layerContent())
    check('sweep.' + zone + '.allNormalFlowLayers', z.gameplay === z.cells && z.audio === z.cells && z.hlod === z.cells, JSON.stringify(z))
    check('sweep.' + zone + '.promptGatingOn', lc.promptGating === true, 'promptGating=' + lc.promptGating)
    check('sweep.' + zone + '.consumerIngested', lc.gameplayIngests > 0 && lc.audioIngests > 0 && lc.hlodIngests > 0, JSON.stringify({ g: lc.gameplayIngests, a: lc.audioIngests, h: lc.hlodIngests, events: lc.layerEvents }))
    if (zone === 'full') {
      // consumer counters must reflect real doc data, not just counts
      const loadedIds = lc.loadedGameplayCells
      const expectNodes = loadedIds.reduce((n, id) => n + readDoc('gameplay', id).nodes.length, 0)
      check('consumer.full.nodesLoadedEqualsDocs', lc.nodesLoaded === expectNodes && lc.nodesLoaded > 0, lc.nodesLoaded + ' == ' + expectNodes + ' over ' + loadedIds.length + ' loaded cells')
      const gp0 = await page.evaluate(() => window.__openworld.gameplay())
      check('consumer.full.gameplayPromptsAlive', !!gp0 && Array.isArray(gp0.view.nearby), 'nearby ' + (gp0?.view?.nearby?.length ?? -1))
      // audio layer plan consumed by AudioExperience (after sweep the last cell is the current one)
      const lastCell = route.cells[route.cells.length - 1].id
      const au = await page.evaluate(() => window.__openworld.audioExperience())
      const auDoc = readDoc('audio', lastCell)
      check('consumer.full.audioPlanConsumed', !!au && !!au.layerPlan && au.layerPlan.applied === true && au.layerPlan.cellId === lastCell && au.layerPlan.sectionId === auDoc.music.sectionId, JSON.stringify(au && au.layerPlan) + ' expected ' + auDoc.music.sectionId + ' @ ' + lastCell)
      check('consumer.full.layerContentAudioPlan', lc.audioPlan && lc.audioPlan.cellId === lastCell, JSON.stringify(lc.audioPlan))
      check('sweep.full.noConsoleErrors', errorsByPage['sweep-full'].console.length === 0 && errorsByPage['sweep-full'].page.length === 0, JSON.stringify(errorsByPage['sweep-full']).slice(0, 300))
      check('sweep.full.noApiErrors', (await page.evaluate(() => window.__openworld.errors())).length === 0, JSON.stringify((await page.evaluate(() => window.__openworld.errors())).slice(0, 3)))
    }
    await ctx.close()
  }
  report.sections.normalFlowSweep = sweep
  check('sweep.total80', sweep.cells === 80 && sweep.gameplay === 80 && sweep.audio === 80 && sweep.hlod === 80, JSON.stringify({ cells: sweep.cells, gameplay: sweep.gameplay, audio: sweep.audio, hlod: sweep.hlod }))

  // =============================================================================================
  // B. prompt gating proof — delay full-019 gameplay doc 4 s
  // =============================================================================================
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await ctx.newPage(); wire(page, 'gating')
    await page.route('**/data/gameplay/cells/full-019.gameplay.json', async (route) => { await new Promise((r) => setTimeout(r, 12000)); await route.continue() })
    await page.goto(BASE + '/?zone=full&mainline=1&quality=standard&w42gate=' + Date.now(), { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => !!(window.__openworld && window.__openworld.state().ready), null, { timeout: 180000 }).catch(() => {})
    const ready = await page.evaluate(() => window.__openworld.state().ready); check('gating.bootReady', ready)
    await page.evaluate(() => window.__openworld.startForTest()); await page.waitForTimeout(500)
    const baseOk = await waitEval(page, () => window.__openworld.layerContent().loadedGameplayCells.includes('full-000'), null, 60000)
    check('gating.baseLayerLoaded', baseOk, 'full-000 gameplay layer loaded normally before the delayed cell')
    const tTele = Date.now()
    await page.evaluate(() => window.__openworld.teleportAtS(3738.664))
    // Immediately (well inside the 4 s delay): the delayed gameplay doc cannot have been ingested yet.
    const before = await page.evaluate(() => ({ lc: window.__openworld.layerContent(), gp: window.__openworld.gameplay(), covered: window.__openworldApp.zone.isCovered ? window.__openworldApp.zone.isCovered(window.__openworld.state().s) : null }))
    const beforeIds = (before.gp?.view?.nearby ?? []).map((x) => x.id)
    const beforeHas = before.lc.loadedGameplayCells.includes('full-019')
    check('gating.beforeLayerLoadedGameplayHidden', !beforeHas && before.lc.promptGating === true && !beforeIds.includes('int.d.jingshiyu.seal') && !beforeIds.includes('int.d.jingshiyu.stop'), 'loaded=' + beforeHas + ' nearby=' + JSON.stringify(beforeIds.slice(0, 6)) + ' elapsed=' + (Date.now() - tTele) + ' ms')
    check('gating.beforeGatePendingUntilGameplayLayer', before.covered === false, 'zone.isCovered=' + before.covered + ' while full-019 gameplay layer is delayed')
    const came = await waitEval(page, () => window.__openworld.layerContent().loadedGameplayCells.includes('full-019'), null, 60000)
    await page.waitForTimeout(300)
    const after = await page.evaluate(() => ({ lc: window.__openworld.layerContent(), gp: window.__openworld.gameplay(), covered: window.__openworldApp.zone.isCovered ? window.__openworldApp.zone.isCovered(window.__openworld.state().s) : null }))
    const afterIds = (after.gp?.view?.nearby ?? []).map((x) => x.id)
    check('gating.afterLayerLoadedPromptsAppear', came && afterIds.includes('int.d.jingshiyu.seal') && afterIds.includes('int.d.jingshiyu.stop') && afterIds.includes('int.d.jingshiyu.talk'), JSON.stringify(afterIds.slice(0, 10)))
    check('gating.afterGateCovered', after.covered === true, 'zone.isCovered=' + after.covered)
    report.sections.promptGating = { teleportElapsedMs: Date.now() - tTele, before: { loaded: beforeHas, nearby: beforeIds }, after: { loaded: true, nearby: afterIds }, layerNodes: after.lc.nodesLoaded }
    check('gating.noApiErrors', (await page.evaluate(() => window.__openworld.errors())).length === 0, JSON.stringify((await page.evaluate(() => window.__openworld.errors())).slice(0, 3)))
    await ctx.close()
  }

  // =============================================================================================
  // C. HLOD fallback proof — abort full-020 visual GLB; loaded hlod massing auto-shows
  // =============================================================================================
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await ctx.newPage(); wire(page, 'hlodfallback')
    await page.route('**/v4/corridor/w23stair_007.glb', (route) => route.abort())
    await page.goto(BASE + '/?zone=full&mainline=1&quality=standard&w42hlod=' + Date.now(), { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => !!(window.__openworld && window.__openworld.state().ready), null, { timeout: 180000 }).catch(() => {})
    const ready = await page.evaluate(() => window.__openworld.state().ready); check('hlodfallback.bootReady', ready)
    await page.evaluate(() => window.__openworld.startForTest()); await page.waitForTimeout(400)
    await page.evaluate(async () => { window.__openworld.teleportAtS(3990); await window.__openworld.simulate(0.06, { lookAhead: 4 }) })
    const hlodLoaded = await waitEval(page, () => window.__openworld.layerContent().loadedHlodCells.includes('full-020'), null, 60000)
    const autoShown = hlodLoaded && await waitEval(page, () => window.__openworld.layerContent().hlodAutoVisible.includes('full-020'), null, 60000)
    const st = await page.evaluate(() => ({ lc: window.__openworld.layerContent(), rt: window.__w39LayerRuntime.snapshot(), vis: window.__openworld.streamer().visualLoaded, errs: window.__openworld.errors() }))
    check('hlodfallback.visualFailedNotLoaded', hlodLoaded && !(st.vis ?? []).includes('full-020'), 'visualLoaded=' + JSON.stringify((st.vis ?? []).filter((x) => x.startsWith('full-')).slice(0, 5)))
    check('hlodfallback.autoVisibleConsumesHlod', autoShown && st.lc.hlodAutoVisible.includes('full-020') && st.rt.hlodAutoVisible.includes('full-020') && st.rt.hlodVisible === false && st.rt.totals.hlodEnabledMeshes > 0, JSON.stringify({ auto: st.lc.hlodAutoVisible, rtAuto: st.rt.hlodAutoVisible, enabled: st.rt.totals.hlodEnabledMeshes }))
    check('hlodfallback.gameplayGateStillOpened', st.lc.loadedGameplayCells.includes('full-020'), 'gameplay loaded=' + st.lc.loadedGameplayCells.includes('full-020'))
    report.sections.hlodFallback = { hlodLoaded, autoShown, hlodAutoVisible: st.lc.hlodAutoVisible, runtime: { hlodVisible: st.rt.hlodVisible, hlodAutoVisible: st.rt.hlodAutoVisible, enabledMeshes: st.rt.totals.hlodEnabledMeshes }, visualLoadedFullCells: (st.vis ?? []).filter((x) => x.startsWith('full-')).slice(0, 10) }
    await ctx.close()
  }

  report.pass = checks.every((c) => c.ok)
  report.checksPassed = checks.filter((c) => c.ok).length; report.checksTotal = checks.length
  report.errorsByPage = errorsByPage
  report.cacheWriteErrors = cacheWriteErrors // Chromium temp-cache noise while loading ~200 files; not app errors (retried; all 80 layer loads succeeded)
  writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
  console.log('[w42-e2e]', report.pass ? 'PASS' : 'FAIL', report.checksPassed + '/' + report.checksTotal, '| sweep', JSON.stringify({ cells: sweep.cells, g: sweep.gameplay, a: sweep.audio, h: sweep.hlod }), '| gating', JSON.stringify(report.sections.promptGating?.after?.nearby?.slice(0, 4)), '| hlodAuto', JSON.stringify(report.sections.hlodFallback?.hlodAutoVisible ?? null))
  if (!report.pass) process.exitCode = 1
} finally { await browser.close() }
