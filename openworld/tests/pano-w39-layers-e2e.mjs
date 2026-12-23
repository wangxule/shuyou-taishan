/**
 * W39 (task-156) pano-w39-layers-e2e — real-browser runtime evidence for the 80-cell six-layer world.
 *
 * For each route zone (full 66 / street 3 / stairs 11) it boots the default app, then for every cell
 * calls window.__w39Streamer.ensureLayers(cellId, ['gameplay','audio','hlod']) and reads the streamer's
 * loaded layer resources: gameplay doc node count, audio plan music section, HLOD triangles/meshes.
 * Then it toggles the loaded HLOD massing visible (__w39LayerRuntime.setHlodVisible) and screenshots it.
 *
 * Asserts all 80 cells load gameplay + audio + hlod through the real WorldStreamer, and the runtime
 * HLOD triangle counts equal the manifest layer triangles.
 *
 * Usage: OPENWORLD_URL=http://127.0.0.1:4180 node tests/pano-w39-layers-e2e.mjs
 * Writes: evidence/pano-w39/pano-w39-layers-e2e.json + evidence/pano-w39/shots/*.png
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = (process.env.OPENWORLD_URL || 'http://127.0.0.1:4180').replace(/\/$/, '')
const OUT = resolve(ROOT, 'evidence/pano-w39/pano-w39-layers-e2e.json')
const SHOTS = resolve(ROOT, 'evidence/pano-w39/shots')
mkdirSync(SHOTS, { recursive: true })
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const world = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v2.json'), 'utf8'))
const worldV4 = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v4.json'), 'utf8'))
const { chromium } = await import(PW)

const checks = []
const consoleErrors = [], pageErrors = []
function check(id, ok, detail, extra) { checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 500), ...(extra ? { extra } : {}) }); if (!ok) console.log('FAIL ' + id + ' — ' + String(detail).slice(0, 300)) }
function wire(page, tag) {
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(tag + ': ' + m.text().slice(0, 300)) })
  page.on('pageerror', (e) => pageErrors.push(tag + ': ' + String(e).slice(0, 300)))
}
async function waitReady(page, timeout = 180000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) { try { if (await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready))) return true } catch { /* navigating */ } await page.waitForTimeout(200) }
  return false
}
async function bootZone(browser, zone) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
  wire(page, zone)
  const query = zone === 'full' ? 'zone=full' : 'zone=' + zone
  await page.goto(BASE + '/?' + query + '&quality=standard&w39e2e=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitReady(page)
  check(zone + '.bootReady', ready, ready ? 'ready within wait window' : 'timeout')
  if (!ready) return page
  await page.evaluate(() => window.__openworld.startForTest())
  // Wait until the boot anchor's optional audio + hlod layers have committed (T2/T3 load after visual; stairs can take a few s).
  await page.waitForFunction(() => { const s = window.__w39LayerRuntime?.snapshot?.(); return !!s && s.audio.length >= 1 && s.hlod.length >= 1 }, { timeout: 30000 }).catch(() => {})
  await page.waitForTimeout(200)
  return page
}

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const total = { cells: 0, gameplayCells: 0, audioCells: 0, hlodCells: 0, gameplayNodes: 0, hlodTriangles: 0, hlodBytes: 0, hlodMeshes: 0, hlodRecords: 0 }
const perCell = []
const zoneEvidence = {}
const pages = {}
try {
  for (const zone of ['full', 'street', 'stairs']) {
    const page = await bootZone(browser, zone); pages[zone] = page
    if (!(await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)))) continue
    const route = world.routes.find((r) => r.id === zone)
    const loaded = await page.evaluate(async () => { try { const r = await fetch('./data/world.v2.json', { cache: 'no-store' }); const j = await r.json(); return { contentHash: j.contentHash } } catch (e) { return { err: String(e) } } })
    check(zone + '.loadedWorldHash', loaded.contentHash === world.contentHash, loaded.contentHash + ' vs ' + world.contentHash)
    check(zone + '.w39Hooks', await page.evaluate(() => !!(window.__w39Streamer && window.__w39LayerRuntime && typeof window.__w39Streamer.ensureLayers === 'function')), 'window.__w39Streamer + __w39LayerRuntime present')
    const snap0 = await page.evaluate(() => window.__w39LayerRuntime.snapshot())
    check(zone + '.bootAudioLoaded', snap0.audio.length >= 1, 'boot audio cells ' + snap0.audio.length + ' ' + JSON.stringify(snap0.audio[0] ?? null))
    check(zone + '.bootHlodLoaded', snap0.hlod.length >= 1 && snap0.hlod[0].triangles > 0, 'boot hlod cells ' + snap0.hlod.length + ' ' + JSON.stringify(snap0.hlod[0] ?? null))
    // W42: HLOD massing is still hidden by default (hlodVisible=false), but the runtime consumer may
    // auto-show the loaded HLOD for a cell whose visual has not loaded yet (visual fallback).
    const autoSet = new Set(snap0.hlodAutoVisible ?? [])
    const autoMeshes = snap0.hlod.filter((x) => autoSet.has(x.cellId)).reduce((n, x) => n + (x.meshes || 0), 0)
    check(zone + '.hlodVisibleByDefaultOnlyFallback', snap0.hlodVisible === false && snap0.totals.hlodEnabledMeshes === autoMeshes, JSON.stringify(snap0.totals) + ' auto=' + JSON.stringify([...autoSet]))

    const expected = route.cells.map((c) => {
      const h = c.layers.hlod; const rib = h.records.find((r) => r.role === 'cell-massing')
      return { cellId: c.id, nodes: c.layers.gameplay.nodes, musicSection: c.layers.audio.musicSection, hlodTriangles: h.triangles, hlodBytes: h.bytes, hlodRecords: h.records.length, ribbonTriangles: rib?.triangles ?? 0, landmarkTriangles: h.triangles - (rib?.triangles ?? 0) }
    })
    let zoneOk = 0; const zoneT0 = Date.now()
    for (const e of expected) {
      const r = await page.evaluate(async (cellId) => {
        try {
          const ready = await window.__w39Streamer.ensureLayers(cellId, ['gameplay', 'audio', 'hlod'])
          const gp = window.__w39Streamer.getLayer(cellId, 'gameplay')
          const au = window.__w39Streamer.getLayer(cellId, 'audio')
          const hl = window.__w39Streamer.getLayer(cellId, 'hlod')
          const rt = window.__w39LayerRuntime.snapshot()
          return {
            cellId,
            gameplay: gp ? { nodes: gp.nodes, docNodes: Array.isArray(gp.doc?.nodes) ? gp.doc.nodes.length : -1, hasContentRef: Array.isArray(gp.doc?.nodes) && gp.doc.nodes.some((n) => n.contentRef) } : null,
            audio: au ? { musicSection: au.musicSection, guideStations: au.guideStations, hasMusicTrack: !!au.doc?.music?.track?.url } : null,
            hlod: hl ? { triangles: hl.triangles, ribbonTriangles: hl.ribbonTriangles, landmarkTriangles: hl.landmarkTriangles, meshes: hl.meshes.length, records: hl.records, bytes: hl.bytes } : null,
            runtime: { hlodCells: rt.totals.hlodCells, gameplayCells: rt.totals.gameplayCells, audioCells: rt.totals.audioCells },
          }
        } catch (error) { return { cellId, err: String(error).slice(0, 300) } }
      }, e.cellId)
      const ok = !r.err && r.gameplay && r.gameplay.nodes > 0 && r.gameplay.docNodes === r.gameplay.nodes && r.gameplay.hasContentRef && r.audio && r.audio.musicSection === e.musicSection && r.audio.hasMusicTrack && r.hlod && r.hlod.triangles === e.hlodTriangles && r.hlod.ribbonTriangles === e.ribbonTriangles && r.hlod.landmarkTriangles === e.landmarkTriangles && r.hlod.meshes > 0 && r.hlod.records === e.hlodRecords
      if (ok) zoneOk++; else check('cell.' + e.cellId + '.layersRuntime', false, JSON.stringify(r))
      perCell.push({ ...e, ...r, ok })
      total.cells++
      if (r.gameplay && r.gameplay.nodes > 0) { total.gameplayCells++; total.gameplayNodes += r.gameplay.nodes }
      if (r.audio && r.audio.musicSection) total.audioCells++
      if (r.hlod && r.hlod.triangles > 0) { total.hlodCells++; total.hlodTriangles += r.hlod.triangles; total.hlodMeshes += r.hlod.meshes; total.hlodRecords += r.hlod.records; total.hlodBytes += r.hlod.bytes }
    }
    zoneEvidence[zone] = { cells: expected.length, ok: zoneOk, ms: Date.now() - zoneT0 }
    check(zone + '.allCellsLayerRuntime', zoneOk === expected.length, zoneOk + '/' + expected.length + ' cells loaded gameplay+audio+hlod via WorldStreamer (' + (Date.now() - zoneT0) + ' ms)')
    const apiErrs = await page.evaluate(() => window.__openworld.errors())
    check(zone + '.noApiErrors', apiErrs.length === 0, JSON.stringify(apiErrs.slice(0, 3)))
  }

  check('total.cells80', total.cells === 80 && total.gameplayCells === 80 && total.audioCells === 80 && total.hlodCells === 80, JSON.stringify(total))
  const expectNodes = world.routes.flatMap((r) => r.cells).reduce((n, c) => n + c.layers.gameplay.nodes, 0)
  const expectHlodTris = world.routes.flatMap((r) => r.cells).reduce((n, c) => n + c.layers.hlod.triangles, 0)
  const expectHlodBytes = world.routes.flatMap((r) => r.cells).reduce((n, c) => n + c.layers.hlod.bytes, 0)
  check('total.gameplayNodesMatch', total.gameplayNodes === expectNodes, total.gameplayNodes + ' == ' + expectNodes)
  check('total.hlodTrianglesMatch', total.hlodTriangles === expectHlodTris, total.hlodTriangles + ' == ' + expectHlodTris)
  check('total.hlodBytesMatch', total.hlodBytes === expectHlodBytes, total.hlodBytes + ' == ' + expectHlodBytes)
  check('world.v2v4SameHash', world.contentHash === worldV4.contentHash, world.contentHash + ' ' + worldV4.contentHash)

  // ---- HLOD runtime visibility evidence on the full page (last zone loaded; some hlod cells remain resident)
  const full = pages.full
  const before = await full.evaluate(() => window.__w39LayerRuntime.snapshot())
  check('hlod.beforeToggleHidden', before.hlodVisible === false && before.totals.hlodEnabledMeshes === 0, JSON.stringify(before.totals))
  const toggled = await full.evaluate(() => { window.__w39LayerRuntime.setHlodVisible(true); return window.__w39LayerRuntime.snapshot() })
  check('hlod.setVisibleEnablesLoadedMeshes', toggled.hlodVisible === true && toggled.totals.hlodEnabledMeshes === toggled.totals.hlodTotalMeshes && toggled.totals.hlodEnabledMeshes > 0, JSON.stringify(toggled.totals))
  await full.waitForTimeout(400)
  await full.screenshot({ path: resolve(SHOTS, 'w39-hlod-visible.png') })
  const off = await full.evaluate(() => { window.__w39LayerRuntime.setHlodVisible(false); return window.__w39LayerRuntime.snapshot() })
  check('hlod.setVisibleFalseHides', off.hlodVisible === false && off.totals.hlodEnabledMeshes === 0, JSON.stringify(off.totals))
  await full.screenshot({ path: resolve(SHOTS, 'w39-hlod-hidden.png') })
  const hlodRuntime = { residentCells: toggled.hlod.length, residentTriangles: toggled.totals.hlodTriangles, residentBytes: toggled.totals.hlodBytes, enabledMeshesWhenVisible: toggled.totals.hlodEnabledMeshes, sample: toggled.hlod.slice(0, 4), mechanism: 'WorldStreamer hlod layer -> createHlodLayerLoader -> LoadAssetContainerAsync (hidden by default) -> __w39LayerRuntime.setHlodVisible(true) shows loaded meshes' }

  check('noConsoleErrors', consoleErrors.length === 0, JSON.stringify(consoleErrors.slice(0, 3)))
  check('noPageErrors', pageErrors.length === 0, JSON.stringify(pageErrors.slice(0, 3)))

  const passed = checks.filter((c) => c.ok).length
  const report = {
    schemaVersion: 'pano-w39-layers-e2e-1', generatedAt: new Date().toISOString(), url: BASE,
    worldContentHash: world.contentHash, worldV4ContentHash: worldV4.contentHash,
    mode: 'W39 gameplay/audio/hlod layer runtime load (all 80 cells, WorldStreamer + real GLBs)',
    pass: passed === checks.length, checksPassed: passed, checksTotal: checks.length,
    totals: total, zoneEvidence, hlodRuntime, perCell, checks, consoleErrors, pageErrors,
    screenshots: ['evidence/pano-w39/shots/w39-hlod-visible.png', 'evidence/pano-w39/shots/w39-hlod-hidden.png'],
  }
  writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
  console.log('[w39-e2e]', report.pass ? 'PASS' : 'FAIL', passed + '/' + checks.length, '|', JSON.stringify(total), '| zones', JSON.stringify(zoneEvidence))
  if (!report.pass) process.exitCode = 1
} finally { await browser.close() }
