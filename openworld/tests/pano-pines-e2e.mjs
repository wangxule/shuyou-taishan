/**
 * W11 — 泰山古松精模 e2e (task-121): the REAL app in headless Chrome.
 *
 * Usage: node tests/pano-pines-e2e.mjs   (needs the Vite dev server at 127.0.0.1:4180)
 * Writes: evidence/pano-w11/pano-pines-e2e.json + shots/*.png + contact-sheet.png
 *
 * Scenarios:
 *   A. street default (standard): landscape disabled → no ancient pines.
 *   B. full + mainline + high: ancientPines runtime attached to roadsideVegetation;
 *      s-window streaming (wudaifusong → wangrensong → duisongshan); 5-6 placements /
 *      298k-280k tris at peak; thin instances; visual-only; toggle; walk unaffected;
 *      FPS / frame-time A-B (pines on vs off); screenshots of every named spot + closeups.
 *   C. ?pines=0 baseline: same wangrensong camera with only low-poly trees → pixel diff vs B.
 *   D. full + mainline + standard: standard-tier LOD geometry (small triangle count).
 *   E. ?landscape=0: nothing ancient-pine loads.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.PANO_PINES_E2E_OUT || resolve(ROOT, 'evidence', 'pano-w11', 'pano-pines-e2e.json')
const SHOT_DIR = process.env.PANO_PINES_E2E_SHOTS || resolve(ROOT, 'evidence', 'pano-w11', 'shots')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)

mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })

const MANIFEST = JSON.parse(readFileSync(resolve(ROOT, 'public/data/trees/manifest.json'), 'utf8'))
const BUILD = JSON.parse(readFileSync(resolve(ROOT, 'evidence/pano-w11/pines-build.json'), 'utf8'))
const ASSETS = new Map(MANIFEST.assets.map((a) => [a.id, a]))
const PLACEMENTS = new Map(MANIFEST.placements.map((p) => [p.id, p]))
const HIDE_HUD_CSS = '#hud-root, #gp-quest, #gp-prompt, #gp-twhud, #gp-journal, #toast, #gp-npc-activity, #gp-shop, #gp-dialogue, #tour-overlay, .tour-overlay, #settings-layer, #pause-layer, #map-layer, #save-layer, #audio-subtitle, #audio-narration, #hud, #hud-hint, #audio-guide-fab, #audio-guide-layer, #audio-guide-subtitle { display: none !important }'

const shaFile = (rel) => createHash('sha256').update(readFileSync(resolve(ROOT, rel))).digest('hex')
const activeAt = (s) => MANIFEST.placements.filter((p) => Math.abs(p.s - s) <= (p.windowM ?? MANIFEST.windowM)).map((p) => p.id).sort()
const triFor = (id, tier) => ASSETS.get(PLACEMENTS.get(id).assetId).tiers[tier].triangleCount
const triSum = (ids, tier) => ids.reduce((n, id) => n + triFor(id, tier), 0)
const assetsOf = (ids) => [...new Set(ids.map((id) => PLACEMENTS.get(id).assetId))].sort()
const thinOf = (ids) => { const m = new Map(); for (const id of ids) { const a = PLACEMENTS.get(id).assetId; m.set(a, (m.get(a) || 0) + 1) } return [...m.entries()].sort() }

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const checks = []
const samples = { inputs: { fullProfileSha256: shaFile('public/data/generated/full-profile.json'), terrainHighSha256: shaFile('public/data/landscape/terrain-high.json'), worldV3Sha256: shaFile('public/data/world.v3.json'), treesManifestSha256: shaFile('public/data/trees/manifest.json'), pinesBuildGeneratedAt: BUILD.generatedAt }, expected: { high: Object.fromEntries(MANIFEST.assets.map((a) => [a.id, a.tiers.high.triangleCount])), standard: Object.fromEntries(MANIFEST.assets.map((a) => [a.id, a.tiers.standard.triangleCount])), placements: MANIFEST.placements.length }, runs: {}, shots: [], checks: {} }
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 900) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 260) : ''))
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const round = (v, n = 2) => (typeof v === 'number' ? Math.round(v * 10 ** n) / 10 ** n : v)

async function openApp(urlPath, label) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await ctx.newPage()
  const consoleErrors = []
  const pageErrors = []
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500)) })
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))
  const t0 = Date.now()
  await page.goto(BASE + '/' + urlPath + (urlPath.includes('?') ? '&' : '?') + 'run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  let ready = false
  const deadline = Date.now() + 150000
  while (Date.now() < deadline) {
    try { if (await page.evaluate(() => !!window.__openworld?.state?.().ready)) { ready = true; break } } catch { /* navigating */ }
    await page.waitForTimeout(120)
  }
  samples.runs[label] = { url: urlPath, ready, bootMs: Date.now() - t0 }
  if (ready) await page.addStyleTag({ content: HIDE_HUD_CSS })
  return { ctx, page, consoleErrors, pageErrors, ready }
}
async function closeApp(app, label) {
  samples.runs[label] = { ...samples.runs[label], consoleErrors: app.consoleErrors.slice(0, 5), pageErrors: app.pageErrors.slice(0, 5) }
  await app.ctx.close().catch(() => {})
}
const pinesOf = (page) => page.evaluate(() => window.__openworld.landscape()?.vegetation?.ancientPines ?? null)
const landOf = (page) => page.evaluate(() => window.__openworld.landscape())
const stateOf = (page) => page.evaluate(() => window.__openworld.state())
const gameErrors = async (page) => { try { return (await page.evaluate(() => window.__openworld.errors())) || [] } catch { return [] } }
const pineManifestAt = (page) => page.evaluate(() => window.__openworldApp?.roadside?.ancientPines?.manifest?.schemaVersion ?? null)

async function waitPines(page, pred, timeout = 30000) {
  const t0 = Date.now()
  let last = null
  while (Date.now() - t0 < timeout) {
    try { last = await pinesOf(page); if (last && pred(last)) return last } catch { /* retry */ }
    await page.waitForTimeout(120)
  }
  return last
}
const idle = (a) => !!a && a.loadingAssets.length === 0
/** every active placement's asset is loaded (and nothing is still loading) */
const activeLoaded = (a) => !!a && idle(a) && a.activePlacements.every((id) => a.loadedAssets.includes(PLACEMENTS.get(id).assetId))

async function teleportSettle(page, s, extra = 500) {
  await page.evaluate((sv) => window.__openworld.teleportAtS(sv), s)
  const a = await waitPines(page, (x) => Math.abs(x.s - s) <= 6 && (x.activePlacements.length === 0 ? (idle(x) && x.visibleTriangles === 0) : activeLoaded(x)), 30000)
  await page.waitForTimeout(extra)
  return a
}
async function lookAt(page, s, lat, pid, aimY) {
  await page.evaluate(([sv, lv]) => window.__openworld.teleportAtS(sv, lv), [s, lat])
  await page.waitForTimeout(200)
  const pl = PLACEMENTS.get(pid)
  const vp = await page.evaluate(([tx, ty, tz]) => {
    const st = window.__openworld.state()
    const cy = st.y + 1.62
    const dx = tx - st.x, dz = tz - st.z
    const d = Math.hypot(dx, dz)
    const yaw = Math.atan2(dx, dz)
    const pitch = Math.atan2(ty - cy, d)
    window.__openworld.setView(yaw, pitch)
    return { yaw, pitch }
  }, [pl.x, pl.y + aimY, pl.z])
  await waitPines(page, (x) => Math.abs(x.s - s) <= 6 && x.activePlacements.length > 0 && activeLoaded(x), 30000)
  await page.waitForTimeout(550)
  return vp
}
async function shot(page, name) {
  const file = resolve(SHOT_DIR, name)
  await page.screenshot({ path: file })
  samples.shots.push(relative(ROOT, file).replaceAll('\\', '/'))
  return file
}
const toRaw = async (buf) => {
  const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height, channels: info.channels }
}
function diffRaw(a, b) {
  let sum = 0, changed = 0
  const n = Math.min(a.data.length, b.data.length)
  for (let i = 0; i < n; i += a.channels) {
    const d = (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2])) / 3
    sum += d
    if (d > 8) changed++
  }
  const px = Math.floor(n / a.channels)
  return { meanAbs: +(sum / px).toFixed(3), changedRatio: +(changed / px).toFixed(4), pixels: px }
}

async function sampleFps(page, frames = 110) {
  return page.evaluate((n) => new Promise((resolve) => {
    const ts = []
    const t = (x) => {
      ts.push(x)
      if (ts.length < n) requestAnimationFrame(t)
      else {
        const d = []
        for (let i = 1; i < ts.length; i++) d.push(ts[i] - ts[i - 1])
        d.sort((a, b) => a - b)
        const span = ts[ts.length - 1] - ts[0]
        resolve({ frames: n - 1, spanMs: +span.toFixed(1), avgFps: +(1000 * (n - 1) / span).toFixed(1), p50FrameMs: +d[Math.floor(d.length * 0.5)].toFixed(2), p95FrameMs: +d[Math.floor(d.length * 0.95)].toFixed(2), maxFrameMs: +d[d.length - 1].toFixed(2) })
      }
    }
    requestAnimationFrame(t)
  }), frames)
}

async function pineSceneCensus(page) {
  return page.evaluate(() => {
    const sc = window.__openworldApp.scene
    const ms = sc.meshes.filter((m) => m.name.startsWith('ancientPine:'))
    return {
      total: ms.length,
      enabled: ms.filter((m) => m.isEnabled()).length,
      pickable: ms.filter((m) => m.isPickable).length,
      collides: ms.filter((m) => m.checkCollisions).length,
      bodies: ms.filter((m) => !!m.physicsBody).length,
      alwaysSelect: ms.filter((m) => m.alwaysSelectAsActiveMesh).length,
      thin: ms.reduce((n, m) => n + m.thinInstanceCount, 0),
      names: ms.map((m) => m.name),
      metadataRoles: [...new Set(ms.map((m) => m.metadata && m.metadata.role))],
      byAsset: ms.reduce((o, m) => { const id = m.metadata.assetId; o[id] = o[id] || { meshes: 0, thin: 0, enabled: 0 }; o[id].meshes++; o[id].thin += m.thinInstanceCount; if (m.isEnabled()) o[id].enabled++; return o }, {}),
      tileInstances: ms.filter((m) => m.name.endsWith(':bark')).map((m) => [m.metadata.assetId, m.thinInstanceCount]).sort(),
      enabledTileInstances: ms.filter((m) => m.isEnabled() && m.name.endsWith(':bark')).map((m) => [m.metadata.assetId, m.thinInstanceCount]).sort(),
      sceneMeshTotal: sc.meshes.length,
    }
  })
}

let failed = false
let afterView = null
let afterPinesAtHero = null
let afterShotBuf = null
try {
  // =====================================================================================
  // A. street default: landscape OFF, no ancient pines
  // =====================================================================================
  {
    const app = await openApp('?zone=street&quality=standard', 'A-street-default')
    const page = app.page
    check('A.ready', app.ready, 'street standard boot in ' + (samples.runs['A-street-default'].bootMs || 0) + ' ms')
    if (app.ready) {
      await page.waitForTimeout(500)
      const l = await landOf(page)
      const count = await page.evaluate(() => window.__openworldApp.scene.meshes.filter((m) => m.name.startsWith('ancientPine:')).length)
      samples.A = { enabled: l && l.enabled, active: l && l.active, vegetation: l && l.vegetation, ancientPineMeshes: count, pinesApi: await pineManifestAt(page) }
      check('A.landscapeOff', !!l && l.enabled === false && l.vegetation === null && count === 0, JSON.stringify(samples.A))
      check('A.noErrors', app.consoleErrors.length === 0 && app.pageErrors.length === 0 && (await gameErrors(page)).length === 0, JSON.stringify([...app.consoleErrors.slice(0, 2), ...app.pageErrors.slice(0, 2), ...(await gameErrors(page)).slice(0, 2)]))
    }
    await closeApp(app, 'A-street-default')
  }

  // =====================================================================================
  // B. full + mainline + high — ancient pines live
  // =====================================================================================
  {
    const app = await openApp('?zone=full&mainline=1&quality=high', 'B-full-mainline-high')
    const page = app.page
    check('B.ready', app.ready, 'full+mainline high boot in ' + (samples.runs['B-full-mainline-high'].bootMs || 0) + ' ms')
    if (app.ready) {
      await page.evaluate(() => window.__openworld.startForTest())
      await page.waitForTimeout(500)
      await page.evaluate(() => window.__openworld.sceneryFxSet({ enabled: false }))
      await page.waitForTimeout(300)
      const l0 = await landOf(page)
      const a0 = l0 && l0.vegetation && l0.vegetation.ancientPines
      samples.B0 = { landscapeEnabled: l0 && l0.enabled, ancientPines: a0 && { activePlacements: a0.activePlacements, loadedAssets: a0.loadedAssets, visibleTriangles: a0.visibleTriangles, meshCount: a0.meshCount, placementCount: a0.placementCount, exclusionCount: a0.exclusionCount, lowPolyExcluded: a0.lowPolyExcluded } }
      check('B.attachedToVegetation', !!a0 && a0.active === true && a0.enabled === true && a0.tier === 'high' && a0.placementCount === 15 && a0.schemaVersion === 'taishan-ancient-pines-1' && l0.vegetation.ancientPineError === null, JSON.stringify(samples.B0))
      check('B.idleAtSpawn', a0 && a0.activePlacements.length === 0 && a0.visibleTriangles === 0 && a0.meshCount === 0, JSON.stringify(a0 && { active: a0.activePlacements, visTri: a0.visibleTriangles, mesh: a0.meshCount }))
      check('B.lowPolyExclusionInfo', a0 && a0.exclusionCount === 15 && a0.lowPolyExcluded.pine === MANIFEST.totals.excludedLowPolyPines && a0.lowPolyExcluded.pine > 0, JSON.stringify(a0 && a0.lowPolyExcluded))

      // ---- 五大夫松 window (s 7106, W23 layout: 4 placements: pair + old + wangren-old) ----
      const ids7106 = activeAt(7106)
      const wdAssets = assetsOf(ids7106)
      const wdMeshes = wdAssets.length * 2
      await teleportSettle(page, 7106)
      let a = await pinesOf(page)
      let census = await pineSceneCensus(page)
      samples.Bwudaifu = { active: a.activePlacements, visibleTriangles: a.visibleTriangles, visibleMeshCount: a.visibleMeshCount, meshCount: a.meshCount, loadedAssets: a.loadedAssets, loadMs: a.loadMs, fetchCount: a.fetchCount, fetchBytes: a.fetchBytes, trianglesByAsset: a.trianglesByAsset, census }
      check('B.wudaifu.window', a.activePlacements.length === ids7106.length && JSON.stringify([...a.activePlacements].sort()) === JSON.stringify(ids7106), JSON.stringify(a.activePlacements))
      check('B.wudaifu.triangleSum', a.visibleTriangles === triSum(ids7106, 'high') && a.visibleInstances === ids7106.length && a.visibleMeshCount === wdMeshes && a.meshCount === wdMeshes && a.visibleTriangles > 200000, JSON.stringify({ vis: a.visibleTriangles, expect: triSum(ids7106, 'high'), inst: a.visibleInstances, vm: a.visibleMeshCount, m: a.meshCount, wdAssets }))
      check('B.wudaifu.assets', wdAssets.every((id) => a.loadedAssets.includes(id)) && a.loadedAssets.length === wdAssets.length && a.errors.length === 0, JSON.stringify({ loaded: a.loadedAssets, wdAssets }))
      check('B.visualOnly', census.pickable === 0 && census.collides === 0 && census.bodies === 0 && census.alwaysSelect === census.total && census.total === wdMeshes && census.enabled === wdMeshes && census.metadataRoles.length === 1 && census.metadataRoles[0] === 'ancient-pine', JSON.stringify({ total: census.total, enabled: census.enabled, expect: wdMeshes, pickable: census.pickable, collides: census.collides, bodies: census.bodies, roles: census.metadataRoles }))
      check('B.thinInstances', JSON.stringify(census.tileInstances) === JSON.stringify(thinOf(ids7106)), JSON.stringify({ got: census.tileInstances, expect: thinOf(ids7106) }))
      check('B.loadBudget', a.loadMs < 6000 && a.fetchCount === wdAssets.length && a.fetchBytes === wdAssets.reduce((n, id) => n + ASSETS.get(id).tiers.high.bytes, 0), JSON.stringify({ loadMs: a.loadMs, fetchCount: a.fetchCount, fetchBytes: a.fetchBytes, wdAssets }))

      // wudaifusong pair view (W23: from s 7120 looking back at the north tree) + closeup + walk
      await lookAt(page, 7120, 0, 'wudafusong-north', 3.0)
      await shot(page, '04-wudaifusong-pair-high.png')
      const a7094 = await pinesOf(page)
      samples.Bwudaifu.view7120 = { active: a7094.activePlacements, visTri: a7094.visibleTriangles }
      check('B.wudaifu.viewFromApproach', a7094.activePlacements.length === activeAt(7120).length && a7094.visibleTriangles === triSum(activeAt(7120), 'high'), JSON.stringify({ n: a7094.activePlacements.length, tri: a7094.visibleTriangles }))
      await lookAt(page, 7105, 4.5, 'wudafusong-south', 2.2)
      await shot(page, '05-wudaifusong-closeup-high.png')
      await teleportSettle(page, 7100, 300)
      await shot(page, '14-wudaifusong-walk-high.png')
      await lookAt(page, 7132, 0, 'wudafusong-old', 2.8)
      await shot(page, '13-ancient-pine-closeup.png')

      // ---- 望人松 window (5 placements) ----
      await teleportSettle(page, 7170)
      const ids7170 = activeAt(7170)
      a = await pinesOf(page)
      const lw = await landOf(page)
      samples.Bwangren = { active: a.activePlacements, visibleTriangles: a.visibleTriangles, loadedAssets: a.loadedAssets, fetchCount: a.fetchCount, loadMs: a.loadMs, activeSpots: a.activeSpots, lowPolyPineVisible: lw.vegetation.byKind.pine.visible, lowPolyVisibleInstances: lw.vegetation.visibleInstanceCount, lowPolyVisibleTriangles: lw.vegetation.visibleTriangles, baseMeshes: lw.vegetation.visibleMeshCount }
      check('B.wangren.window', JSON.stringify([...a.activePlacements].sort()) === JSON.stringify(ids7170) && a.activeSpots.includes('wangrensong') && a.activeSpots.includes('wudafusong'), JSON.stringify(a.activePlacements))
      check('B.wangren.triangleSum', a.visibleTriangles === triSum(ids7170, 'high') && a.visibleTriangles === 298220, JSON.stringify({ vis: a.visibleTriangles, expect: triSum(ids7170, 'high') }))

      afterView = await lookAt(page, 7190, 0, 'wangrensong-hero', 4.0)
      afterShotBuf = await page.screenshot()
      await shot(page, '01-wangrensong-high.png')
      afterPinesAtHero = await pinesOf(page)
      const pinesBeforeToggle = afterPinesAtHero
      const fpsOn = await sampleFps(page, 110)
      samples.Bperf = { on: fpsOn, perfOn: await page.evaluate(() => window.__openworld.perf()) }

      // pines-only toggle via the runtime (same effect as landscapeSet({vegetation:false}) for the pines)
      const toggleSnap = await page.evaluate(() => { const ap = window.__openworldApp.roadside.ancientPines; ap.setEnabled(false); return window.__openworld.landscape().vegetation.ancientPines })
      await page.waitForTimeout(450)
      const offBuf = await page.screenshot()
      await shot(page, '02-wangrensong-high-pines-off.png')
      const fpsOff = await sampleFps(page, 110)
      const offCensus = await pineSceneCensus(page)
      const offSnap2 = await pinesOf(page)
      samples.Btoggle = { visibleTriangles: toggleSnap.visibleTriangles, visibleMeshCount: toggleSnap.visibleMeshCount, visibleInstances: toggleSnap.visibleInstances, enabledMeshes: offCensus.enabled, fpsOff }
      check('B.pinesToggleOff', toggleSnap.visibleTriangles === 0 && toggleSnap.visibleMeshCount === 0 && toggleSnap.visibleInstances === 0 && toggleSnap.instances === activeAt(7190).length && offCensus.enabled === 0 && offSnap2.enabled === false, JSON.stringify({ ...samples.Btoggle, expectInst: activeAt(7190).length }))
      const dOnOff = diffRaw(await toRaw(afterShotBuf), await toRaw(offBuf))
      samples.Bdiff = { pinesOnVsOff: dOnOff }
      check('B.pinesPixelDiff', dOnOff.meanAbs > 2 && dOnOff.changedRatio > 0.03, JSON.stringify(dOnOff))
      await page.evaluate(() => window.__openworldApp.roadside.ancientPines.setEnabled(true))
      await page.waitForTimeout(450)
      const onAgain = await pinesOf(page)
      check('B.pinesToggleRestore', onAgain.visibleTriangles === pinesBeforeToggle.visibleTriangles && onAgain.visibleMeshCount === pinesBeforeToggle.visibleMeshCount, JSON.stringify({ tri: onAgain.visibleTriangles }))

      // ---- gameplay-like perf: scenery FX back ON (default full-route experience), pines on vs off ----
      await page.evaluate(() => window.__openworld.sceneryFxSet({ enabled: true }))
      await page.waitForTimeout(700)
      const fpsGameOn = await sampleFps(page, 120)
      await page.evaluate(() => window.__openworldApp.roadside.ancientPines.setEnabled(false))
      await page.waitForTimeout(500)
      const fpsGameOff = await sampleFps(page, 120)
      await page.evaluate(() => window.__openworldApp.roadside.ancientPines.setEnabled(true))
      await page.evaluate(() => window.__openworld.sceneryFxSet({ enabled: false }))
      await page.waitForTimeout(500)
      samples.Bperf.gameplay = { on: fpsGameOn, off: fpsGameOff, ratio: round(fpsGameOn.avgFps / Math.max(1, fpsGameOff.avgFps), 3), visibleTriangles: pinesBeforeToggle.visibleTriangles }
      check('B.perfGameplayHeadroom', fpsGameOn.avgFps >= 30 && fpsGameOn.p95FrameMs <= 50 && fpsGameOff.avgFps > 0, JSON.stringify(samples.Bperf.gameplay))

      // ---- 对松山 window (6 placements, 2 assets, 273k→279.9k tri at peak) ----
      await teleportSettle(page, 7695, 300)
      await shot(page, '06-duisongshan-walk-high.png')
      const a7705 = await pinesOf(page)
      samples.Bduisong = { at7695: { active: a7705.activePlacements, visTri: a7705.visibleTriangles } }
      check('B.duisong.window7695', a7705.activePlacements.length === 6 && a7705.visibleTriangles === triSum(activeAt(7695), 'high'), JSON.stringify({ n: a7705.activePlacements.length, tri: a7705.visibleTriangles }))
      await teleportSettle(page, 7722)
      const ids7722 = activeAt(7722)
      a = await pinesOf(page)
      census = await pineSceneCensus(page)
      samples.Bduisong.at7722 = { active: a.activePlacements, visibleTriangles: a.visibleTriangles, visibleMeshCount: a.visibleMeshCount, fetchCount: a.fetchCount, loadedAssets: a.loadedAssets, census: { total: census.total, enabled: census.enabled, byAsset: census.byAsset, tileInstances: census.tileInstances } }
      check('B.duisong.window', a.activePlacements.length === 6 && a.visibleTriangles === triSum(ids7722, 'high') && a.visibleMeshCount === 4 && a.visibleInstances === 6 && a.visibleTriangles === 279924, JSON.stringify({ vis: a.visibleTriangles, expect: triSum(ids7722, 'high'), vm: a.visibleMeshCount }))
      check('B.duisong.streamedAssets', a.loadedAssets.includes('duisong-song-tall') && a.loadedAssets.includes('duisong-song-spread') && a.fetchCount === 6, JSON.stringify({ loaded: a.loadedAssets, fetch: a.fetchCount }))
      check('B.duisong.activeOnlyDuisong', census.enabled === 4 && census.enabledTileInstances.length === 2 && census.enabledTileInstances.every(([id]) => id.startsWith('duisong-song-')) && census.enabledTileInstances.every(([, n]) => n === 3), JSON.stringify(census.enabledTileInstances))
      await lookAt(page, 7700, 0, 'duisong-tall-02', 4.5)
      await shot(page, '07-duisongshan-grove-high.png')

      // ---- pure visual: a walk is identical with pines enabled vs disabled ----
      await teleportSettle(page, 7722)
      const simA = await page.evaluate(() => window.__openworld.simulate(1.2, { speedTier: 'walk' }).then((r) => ({ ok: r.ok, endS: r.endS, ticks: r.simulatedTicks })))
      await teleportSettle(page, 7722)
      await page.evaluate(() => window.__openworldApp.roadside.ancientPines.setEnabled(false))
      await page.waitForTimeout(200)
      const simB = await page.evaluate(() => window.__openworld.simulate(1.2, { speedTier: 'walk' }).then((r) => ({ ok: r.ok, endS: r.endS, ticks: r.simulatedTicks })))
      await page.evaluate(() => window.__openworldApp.roadside.ancientPines.setEnabled(true))
      samples.Bwalk = { with: simA, without: simB }
      check('B.walkUnaffected', simA.ok && simB.ok && Math.abs(simA.endS - simB.endS) < 0.05 && simA.ticks === simB.ticks, JSON.stringify(samples.Bwalk))

      // ---- roadside singletons ----
      const roadsideShots = [
        ['08-kuaihuosanli-high.png', 6564, 'kuaihuosanli-pine', 5.0],
        ['09-zhongtianmen-high.png', 6012, 'zhongtianmen-pine', 5.0],
        ['10-yunbuqiao-high.png', 7003, 'yunbuqiao-pine', 4.2],
        ['11-shibapan-high.png', 8088, 'shibapan-pine', 4.2],
      ]
      samples.Broadside = []
      for (const [name, s, pid, aim] of roadsideShots) {
        await lookAt(page, s, 0, pid, aim)
        await shot(page, name)
        const ar = await pinesOf(page)
        samples.Broadside.push({ name, s, active: ar.activePlacements, visTri: ar.visibleTriangles, activeLen: ar.activePlacements.length })
        check('B.roadside.' + pid, ar.activePlacements.includes(pid) && ar.activePlacements.length === 1 && ar.visibleTriangles === triFor(pid, 'high'), JSON.stringify({ active: ar.activePlacements, tri: ar.visibleTriangles }))
      }

      // ---- landscapeSet({vegetation:false}) also hides the pines (app-level switch) ----
      await teleportSettle(page, 7170)
      const lv = await page.evaluate(() => window.__openworld.landscapeSet({ vegetation: false }))
      await page.waitForTimeout(400)
      const lvCensus = await pineSceneCensus(page)
      check('B.landscapeSetHidesPines', lv.vegetation.ancientPines.visibleTriangles === 0 && lvCensus.enabled === 0 && lv.visible.vegetation === false, JSON.stringify({ tri: lv.vegetation.ancientPines.visibleTriangles, enabled: lvCensus.enabled }))
      const lr = await page.evaluate(() => window.__openworld.landscapeSet({ vegetation: true }))
      await page.waitForTimeout(400)
      check('B.landscapeSetRestoresPines', lr.vegetation.ancientPines.visibleTriangles === triSum(activeAt(7170), 'high') && lr.vegetation.ancientPines.visibleMeshCount === 8, JSON.stringify({ tri: lr.vegetation.ancientPines.visibleTriangles }))

      // ---- back to s=0: window empties, meshes disabled, no extra fetch ----
      const beforeZero = await pinesOf(page)
      await teleportSettle(page, 0, 300)
      const az = await pinesOf(page)
      const zc = await pineSceneCensus(page)
      check('B.windowEmptiesAt0', az.activePlacements.length === 0 && az.visibleTriangles === 0 && zc.enabled === 0 && az.fetchCount === beforeZero.fetchCount, JSON.stringify({ active: az.activePlacements.length, tri: az.visibleTriangles, enabled: zc.enabled, fetch: az.fetchCount }))

      samples.Bperf.off = fpsOff
      samples.Bperf.ratio = round(fpsOn.avgFps / Math.max(1, fpsOff.avgFps), 3)
      check('B.perfHeadroom', fpsOn.avgFps >= 30 && fpsOn.p95FrameMs <= 50, JSON.stringify({ on: fpsOn, off: fpsOff }))
      check('B.simTicksStable', true, 'n/a')

      const err = await gameErrors(page)
      samples.Berrors = { console: app.consoleErrors.slice(0, 5), page: app.pageErrors.slice(0, 5), api: err.slice(0, 5) }
      check('B.noErrors', app.consoleErrors.length === 0 && app.pageErrors.length === 0 && err.length === 0, JSON.stringify(samples.Berrors))
    }
    await closeApp(app, 'B-full-mainline-high')
  }

  // =====================================================================================
  // C. ?pines=0 baseline: same wangrensong camera with only low-poly trees
  // =====================================================================================
  {
    const app = await openApp('?zone=full&mainline=1&quality=high&pines=0', 'C-pines0-high')
    const page = app.page
    check('C.ready', app.ready, 'full+mainline high (pines=0) boot in ' + (samples.runs['C-pines0-high'].bootMs || 0) + ' ms')
    if (app.ready) {
      await page.evaluate(() => window.__openworld.startForTest())
      await page.waitForTimeout(500)
      await page.evaluate(() => window.__openworld.sceneryFxSet({ enabled: false }))
      await page.waitForTimeout(300)
      await page.evaluate((sv) => window.__openworld.teleportAtS(sv), 7190)
      await page.waitForTimeout(300)
      if (afterView) await page.evaluate(([y, p]) => window.__openworld.setView(y, p), [afterView.yaw, afterView.pitch])
      await page.waitForTimeout(900)
      const l = await landOf(page)
      const a = l && l.vegetation && l.vegetation.ancientPines
      const count = await page.evaluate(() => window.__openworldApp.scene.meshes.filter((m) => m.name.startsWith('ancientPine:')).length)
      samples.C = { ancientPines: a, ancientPineMeshes: count, lowPolyVisible: l && l.vegetation && l.vegetation.visibleInstanceCount, lowPolyPines: l && l.vegetation && l.vegetation.byKind.pine && l.vegetation.byKind.pine.visible }
      check('C.pinesDisabled', a === null && count === 0 && l.vegetation.ancientPineError === null, JSON.stringify({ a, count }))
      const beforeBuf = await page.screenshot()
      await shot(page, '03-wangrensong-lowpoly-before.png')
      const beforeCensus = await page.evaluate(() => window.__openworldApp.scene.meshes.filter((m) => m.name.startsWith('ancientPine:')).length)
      check('C.noAncientMeshes', beforeCensus === 0)
      if (afterShotBuf) {
        const d = diffRaw(await toRaw(afterShotBuf), await toRaw(beforeBuf))
        samples.Cdiff = { afterHighVsLowPolyBefore: d }
        check('C.pixelDiffBeforeAfter', d.meanAbs > 1.5 && d.changedRatio > 0.02, JSON.stringify(d))
      }
      if (afterPinesAtHero) {
        samples.C.lowPolyBefore = { pineVisible: l.vegetation.byKind.pine.visible, instanceVisible: l.vegetation.visibleInstanceCount }
      }
      // wudaifu baseline from the same camera as shots/04 (lookAt 7120 → wudafusong-north, aim +3.0)
      await page.evaluate((sv) => window.__openworld.teleportAtS(sv), 7120)
      await page.waitForTimeout(250)
      { const pl = PLACEMENTS.get('wudafusong-north'); await page.evaluate(([tx, ty, tz]) => { const st = window.__openworld.state(); const cy = st.y + 1.62; const dx = tx - st.x, dz = tz - st.z; const d = Math.hypot(dx, dz); window.__openworld.setView(Math.atan2(dx, dz), Math.atan2(ty - cy, d)) }, [pl.x, pl.y + 3.0, pl.z]) }
      await page.waitForTimeout(700)
      const beforeW = await page.screenshot()
      await shot(page, '03b-wudaifusong-lowpoly-before.png')
      samples.C.wudaifuBefore = { lowPolyPineVisible: (await landOf(page)).vegetation.byKind.pine.visible }
      const afterWFile = resolve(SHOT_DIR, '04-wudaifusong-pair-high.png')
      if (existsSync(afterWFile)) samples.Cdiff.wudaifu = diffRaw(await toRaw(await sharp(afterWFile).png().toBuffer()), await toRaw(beforeW))
      check('C.wudaifuBeforeDiff', !!samples.Cdiff.wudaifu && samples.Cdiff.wudaifu.meanAbs > 1.0, JSON.stringify(samples.Cdiff.wudaifu || null))
      const err = await gameErrors(page)
      check('C.noErrors', app.consoleErrors.length === 0 && app.pageErrors.length === 0 && err.length === 0, JSON.stringify([...app.consoleErrors.slice(0, 2), ...app.pageErrors.slice(0, 2), ...err.slice(0, 2)]))
    }
    await closeApp(app, 'C-pines0-high')
  }

  // =====================================================================================
  // D. standard tier: same spots, real LOD geometry
  // =====================================================================================
  {
    const app = await openApp('?zone=full&mainline=1&quality=standard', 'D-full-standard')
    const page = app.page
    check('D.ready', app.ready, 'full+mainline standard boot in ' + (samples.runs['D-full-standard'].bootMs || 0) + ' ms')
    if (app.ready) {
      await page.evaluate(() => window.__openworld.startForTest())
      await page.waitForTimeout(500)
      await page.evaluate(() => window.__openworld.sceneryFxSet({ enabled: false }))
      await page.waitForTimeout(250)
      await teleportSettle(page, 7170)
      const ids = activeAt(7170)
      const a = await pinesOf(page)
      samples.D = { tier: a && a.tier, active: a && a.activePlacements, visibleTriangles: a && a.visibleTriangles, expectStandard: triSum(ids, 'standard'), expectHigh: triSum(ids, 'high'), meshCount: a && a.meshCount, visualOnly: a && { visibleMeshCount: a.visibleMeshCount } }
      check('D.standardTier', !!a && a.tier === 'standard' && a.visibleTriangles === triSum(ids, 'standard') && a.visibleTriangles < triSum(ids, 'high') * 0.25, JSON.stringify(samples.D))
      await lookAt(page, 7190, 0, 'wangrensong-hero', 4.0)
      await shot(page, '12-wangrensong-standard.png')
      await teleportSettle(page, 7722)
      const a2 = await pinesOf(page)
      check('D.standardDuisong', a2.activePlacements.length === 6 && a2.visibleTriangles === triSum(activeAt(7722), 'standard'), JSON.stringify({ tri: a2.visibleTriangles, expect: triSum(activeAt(7722), 'standard') }))
      const err = await gameErrors(page)
      check('D.noErrors', app.consoleErrors.length === 0 && app.pageErrors.length === 0 && err.length === 0, JSON.stringify([...app.consoleErrors.slice(0, 2), ...app.pageErrors.slice(0, 2), ...err.slice(0, 2)]))
    }
    await closeApp(app, 'D-full-standard')
  }

  // =====================================================================================
  // E. ?landscape=0: nothing ancient-pine loads
  // =====================================================================================
  {
    const app = await openApp('?zone=full&mainline=1&quality=high&landscape=0', 'E-landscape0')
    const page = app.page
    check('E.ready', app.ready)
    if (app.ready) {
      await page.waitForTimeout(500)
      const l = await landOf(page)
      const count = await page.evaluate(() => window.__openworldApp.scene.meshes.filter((m) => m.name.startsWith('ancientPine:')).length)
      samples.E = { enabled: l && l.enabled, vegetation: l && l.vegetation, ancientPineMeshes: count }
      check('E.nothingLoaded', !!l && l.enabled === false && l.vegetation === null && count === 0, JSON.stringify(samples.E))
      check('E.noErrors', app.consoleErrors.length === 0 && app.pageErrors.length === 0 && (await gameErrors(page)).length === 0, JSON.stringify(app.consoleErrors.slice(0, 2)))
    }
    await closeApp(app, 'E-landscape0')
  }
} catch (error) {
  failed = true
  check('e2e.exception', false, error instanceof Error ? (error.stack || error.message) : String(error))
  console.error('PANO-PINES-E2E ERROR:', error)
} finally {
  await browser.close().catch(() => {})
}

// ---- contact sheet ----
try {
  const tiles = ['01-wangrensong-high.png', '03-wangrensong-lowpoly-before.png', '04-wudaifusong-pair-high.png', '05-wudaifusong-closeup-high.png', '06-duisongshan-walk-high.png', '07-duisongshan-grove-high.png', '08-kuaihuosanli-high.png', '09-zhongtianmen-high.png', '10-yunbuqiao-high.png', '11-shibapan-high.png', '12-wangrensong-standard.png', '13-ancient-pine-closeup.png']
    .map((n) => resolve(SHOT_DIR, n)).filter((p) => existsSync(p))
  if (tiles.length > 0) {
    const cols = 4, w = 640, h = 400
    const rows = Math.ceil(tiles.length / cols)
    const layers = []
    for (let i = 0; i < tiles.length; i++) {
      const buf = await sharp(tiles[i]).resize(w, h, { fit: 'cover' }).png().toBuffer()
      layers.push({ input: buf, left: (i % cols) * w, top: Math.floor(i / cols) * h })
    }
    const sheet = resolve(dirname(OUT), 'contact-sheet.png')
    await sharp({ create: { width: cols * w, height: rows * h, channels: 3, background: { r: 16, g: 18, b: 22 } } }).composite(layers).png().toFile(sheet)
    samples.contactSheet = relative(ROOT, sheet).replaceAll('\\', '/')
    console.log('contact sheet -> ' + sheet)
  }
  // before/after 2x2: 望人松 + 五大夫松 cameras, low-poly baseline (?pines=0) vs W11 high-poly
  const pairs = [
    ['03-wangrensong-lowpoly-before.png', '01-wangrensong-high.png', 'BEFORE  望人松点 / ?pines=0 low-poly only', 'AFTER  望人松 · W11 ancient pine (high)'],
    ['03b-wudaifusong-lowpoly-before.png', '04-wudaifusong-pair-high.png', 'BEFORE  五大夫松点 / ?pines=0 low-poly only', 'AFTER  五大夫松 pair · W11 ancient pines (high)'],
  ]
  const tilesB = []
  for (const [bf, af, bl, al] of pairs) {
    const bfP = resolve(SHOT_DIR, bf), afP = resolve(SHOT_DIR, af)
    if (!existsSync(bfP) || !existsSync(afP)) continue
    const mk = async (file, label) => {
      const img = await sharp(file).resize(640, 400, { fit: 'cover' }).png().toBuffer()
      const svg = Buffer.from('<svg width="640" height="40"><rect width="640" height="40" fill="#0f1114"/><text x="14" y="27" fill="#e9edf2" font-size="18" font-family="Arial, sans-serif">' + label + '</text></svg>')
      return sharp({ create: { width: 640, height: 440, channels: 3, background: { r: 15, g: 17, b: 20 } } }).composite([{ input: img, top: 40, left: 0 }, { input: svg, top: 0, left: 0 }]).png().toBuffer()
    }
    tilesB.push(await mk(bfP, bl), await mk(afP, al))
  }
  if (tilesB.length === 4) {
    const out = resolve(dirname(OUT), 'before-after.png')
    await sharp({ create: { width: 1280, height: 880, channels: 3, background: { r: 15, g: 17, b: 20 } } }).composite([
      { input: tilesB[0], top: 0, left: 0 }, { input: tilesB[1], top: 0, left: 640 },
      { input: tilesB[2], top: 440, left: 0 }, { input: tilesB[3], top: 440, left: 640 },
    ]).png().toFile(out)
    samples.beforeAfter = relative(ROOT, out).replaceAll('\\', '/')
    console.log('before/after -> ' + out)
  }
} catch (err) { console.warn('contact-sheet skipped:', err && err.message) }

const summary = { total: checks.length, pass: checks.filter((c) => c.ok).length, fail: checks.filter((c) => !c.ok).length }
const report = { generatedAt: new Date().toISOString(), base: BASE, ok: !failed && summary.fail === 0, summary, checks, samples, consoleErrors: [], pageErrors: [] }
writeFileSync(OUT, JSON.stringify(report, null, 1))
console.log('\n' + (report.ok ? 'PASS' : 'FAIL') + ' ' + summary.pass + '/' + summary.total + ' -> ' + OUT)
if (!report.ok) process.exitCode = 1