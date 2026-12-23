/**
 * Panorama P2 — 泰山大背景 + 沿途植被 e2e (task-106): the REAL app in headless Chrome.
 *
 * Proves against the shared Vite dev server (default http://127.0.0.1:4180):
 *   A. street default (standard)  -> landscape OFF (no landscape:* meshes, camera clip 1400);
 *   B. full + mainline + high     -> graded DEM terrain (1 main + 5 switchback-zone meshes,
 *      85 564 verts / 165 666 tris) + satellite texture ready, camera clip 10 000,
 *      haze owned by weatherVisual; s-zoned vegetation loads vz-0/vz-1 at spawn and
 *      streams new vz-* blocks as teleportAtS crosses the route (all 8 zones end up loaded);
 *   C. screenshots along the full route (daimiao -> riguanfeng) show the terrain + trees,
 *      rocks, grass, stone lanterns; landscapeSet(true/false) pixel diff proves the layers
 *      are really rendered (terrain vs vegetation-only diff too);
 *   D. standard tier (65 % vegetation density, 1024 texture, same 30 m terrain) and
 *      ?landscape=0 / ?landscape=1 (street) / ?panorama=1 (haze fallback) overrides;
 *   E. pure visual: no physics body / collisions flag on any landscape mesh; a walk
 *      simulate() ends at the same s with the landscape visible vs hidden; 0 errors.
 *
 * Usage: node tests/pano-landscape-e2e.mjs
 * Writes evidence/pano-backdrop/pano-landscape-e2e.json + shots/*.png (+ contact-sheet.png).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.PANO_LANDSCAPE_E2E_OUT || resolve(ROOT, 'evidence', 'pano-backdrop', 'pano-landscape-e2e.json')
const SHOT_DIR = process.env.PANO_LANDSCAPE_E2E_SHOTS || resolve(ROOT, 'evidence', 'pano-backdrop', 'shots')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)

mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })

const LAND = JSON.parse(readFileSync(resolve(ROOT, 'public/data/landscape/landscape.json'), 'utf8'))
const VEG = JSON.parse(readFileSync(resolve(ROOT, 'public/data/landscape/vegetation/manifest.json'), 'utf8'))
const EXP = {
  high: LAND.terrain.tiers.high,
  standard: LAND.terrain.tiers.standard,
  zoneLen: VEG.zoneLengthM,
  zoneCount: VEG.zoneCount,
  totals: VEG.totals,
}
const HIDE_HUD_CSS = '#hud-root, #gp-quest, #gp-prompt, #gp-twhud, #gp-journal, #toast, #gp-npc-activity, #gp-shop, #gp-dialogue, #tour-overlay, .tour-overlay, #settings-layer, #pause-layer, #map-layer, #save-layer { display: none !important }'

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const checks = []
const samples = { expected: { high: { vertexCount: EXP.high.vertexCount, triangleCount: EXP.high.triangleCount, zones: EXP.high.zones.length }, standard: { vertexCount: EXP.standard.vertexCount, triangleCount: EXP.standard.triangleCount }, vegTotals: EXP.totals }, runs: {}, shots: [], stops: [], diffs: {} }
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 800) })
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
const landOf = (page) => page.evaluate(() => window.__openworld.landscape())
const stateOf = (page) => page.evaluate(() => window.__openworld.state())
const errorsOf = (page) => page.evaluate(() => window.__openworld.errors())
const gameErrors = async (page) => { const e = await errorsOf(page).catch(() => []); return e || [] }
const sceneLandCount = (page) => page.evaluate(() => window.__openworldApp.scene.meshes.filter((m) => m.name.startsWith('landscape:')).length)
const sceneEnabledLandCount = (page) => page.evaluate(() => window.__openworldApp.scene.meshes.filter((m) => m.name.startsWith('landscape:') && m.isEnabled()).length)

async function waitFor(page, fn, timeout = 12000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    try { if (await fn()) return true } catch { /* retry */ }
    await page.waitForTimeout(100)
  }
  return false
}
async function shot(page, name) {
  const file = resolve(SHOT_DIR, name)
  const buf = await page.screenshot({ path: file })
  samples.shots.push(relative(ROOT, file).replaceAll('\\', '/'))
  return buf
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

const zoneOfS = (s) => Math.max(0, Math.min(EXP.zoneCount - 1, Math.floor(s / EXP.zoneLen)))
async function teleportAndSettle(page, s, extraWait = 900) {
  await page.evaluate((sv) => window.__openworld.teleportAtS(sv), s)
  const zi = zoneOfS(s)
  await waitFor(page, async () => {
    const l = await landOf(page)
    const v = l && l.vegetation
    return !!v && v.activeZones.includes('vz-' + zi) && v.loadedZones.includes('vz-' + zi)
  }, 20000)
  await page.waitForTimeout(extraWait)
  const st = await stateOf(page)
  const l = await landOf(page)
  return {
    s: round(st.s, 1), y: round(st.y, 1), x: round(st.x, 1), z: round(st.z, 1),
    activeZones: l?.vegetation?.activeZones ?? [], loadedZones: l?.vegetation?.loadedZones ?? [],
    visibleInstances: l?.vegetation?.visibleInstanceCount ?? 0,
    terrainVisible: !!l?.visible?.terrain, vegetationVisible: !!l?.visible?.vegetation,
  }
}

let failed = false
try {
  // =====================================================================================
  // A. street default = landscape OFF (existing street pixel baselines untouched)
  // =====================================================================================
  {
    const app = await openApp('?zone=street&quality=standard', 'A-street-default')
    const page = app.page
    check('A.ready', app.ready, 'street standard boot in ' + samples.runs['A-street-default'].bootMs + ' ms')
    if (app.ready) {
      await page.waitForTimeout(500)
      const l = await landOf(page)
      const cnt = await sceneLandCount(page)
      samples.A = { enabled: l && l.enabled, active: l && l.active, cameraClipMaxZ: l && l.cameraClipMaxZ, meshes: cnt }
      check('A.defaultOff', !!l && l.enabled === false && l.active === false && l.terrain === null && l.vegetation === null, JSON.stringify(l && { enabled: l.enabled, active: l.active, terrain: l.terrain }))
      check('A.noLandscapeMeshes', cnt === 0, 'landscape:* meshes=' + cnt)
      check('A.cameraClipUnchanged', !!l && l.cameraClipMaxZ === 1400, 'cameraClipMaxZ=' + (l && l.cameraClipMaxZ))
      check('A.noErrors', app.consoleErrors.length === 0 && app.pageErrors.length === 0 && (await gameErrors(page)).length === 0, JSON.stringify([...app.consoleErrors.slice(0, 2), ...app.pageErrors.slice(0, 2), ...(await gameErrors(page)).slice(0, 2)]))
    }
    await closeApp(app, 'A-street-default')
  }

  // =====================================================================================
  // B. full mainline + high = backdrop + s-zoned vegetation live
  // =====================================================================================
  let highApp = null
  {
    const app = await openApp('?zone=full&mainline=1&quality=high', 'B-full-mainline-high')
    highApp = app
    const page = app.page
    check('B.ready', app.ready, 'full+mainline high boot in ' + samples.runs['B-full-mainline-high'].bootMs + ' ms')
    if (app.ready) {
      await page.waitForTimeout(600)
      await page.evaluate(() => window.__openworld.startForTest())
      await page.waitForTimeout(350)
      const l = await landOf(page)
      const scene = await page.evaluate(() => {
        const sc = window.__openworldApp.scene
        const ls = sc.meshes.filter((m) => m.name.startsWith('landscape:'))
        return {
          total: ls.length,
          terrain: ls.filter((m) => m.name === 'landscape:terrain').length,
          terrainZones: ls.filter((m) => m.name.startsWith('landscape:terrain-zone:')).length,
          veg: ls.filter((m) => m.name.startsWith('landscape:veg:')).length,
          enabled: ls.filter((m) => m.isEnabled()).length,
          pickable: ls.filter((m) => m.isPickable).length,
          collides: ls.filter((m) => m.checkCollisions).length,
          physicsBodies: ls.filter((m) => !!m.physicsBody).length,
          materials: [...new Set(ls.map((m) => m.material && m.material.name))].sort(),
          thinTotal: ls.filter((m) => m.name.startsWith('landscape:veg:')).reduce((n, m) => n + m.thinInstanceCount, 0),
          names: ls.map((m) => m.name).slice(0, 12),
        }
      })
      samples.B = { landscape: l, scene }
      const t = l?.terrain
      check('B.enabled', !!l && l.enabled === true && l.active === true && l.tier === 'high' && l.config.tier === 'high' && l.config.source === 'default', JSON.stringify(l && { enabled: l.enabled, active: l.active, tier: l.tier }))
      check('B.cameraClip10k', l && l.cameraClipMaxZ === 10000, 'cameraClipMaxZ=' + l?.cameraClipMaxZ)
      check('B.terrainCounts', !!t && t.loaded === true && t.meshCount === 6 && t.zoneMeshCount === 5 && t.vertexCount === EXP.high.vertexCount && t.triangleCount === EXP.high.triangleCount, JSON.stringify(t && { meshCount: t.meshCount, zoneMeshCount: t.zoneMeshCount, vertexCount: t.vertexCount, triangleCount: t.triangleCount, expectV: EXP.high.vertexCount, expectT: EXP.high.triangleCount }))
      check('B.textureReady', !!t && t.textureReady === true && t.textureWidth === 2048 && t.textureHeight === 2048 && t.textureUrl === 'satellite-2048.jpg' && t.materialCount === 1, JSON.stringify(t && { ready: t.textureReady, w: t.textureWidth, url: t.textureUrl }))
      check('B.hazeOwnedByWeather', l && l.haze && l.haze.owner === 'weather-visual' && l.haze.applied === false && l.haze.fogMode === 2, JSON.stringify(l && l.haze))
      check('B.sceneCensus', scene.total === 6 + l.vegetation.meshCount && scene.terrain === 1 && scene.terrainZones === 5 && scene.veg === l.vegetation.meshCount && scene.enabled === scene.total, JSON.stringify({ total: scene.total, terrain: scene.terrain, zones: scene.terrainZones, veg: scene.veg, enabled: scene.enabled, vegMesh: l.vegetation.meshCount }))
      check('B.visualOnlyMeshes', scene.pickable === 0 && scene.collides === 0 && scene.physicsBodies === 0, JSON.stringify({ pickable: scene.pickable, collides: scene.collides, bodies: scene.physicsBodies }))
      check('B.vegSpawnZones', l.vegetation.loadedZones.join(',') === 'vz-0,vz-1' && l.vegetation.activeZones.join(',') === 'vz-0,vz-1', JSON.stringify({ loaded: l.vegetation.loadedZones, active: l.vegetation.activeZones }))
      check('B.vegInstancesAtSpawn', l.vegetation.visibleInstanceCount > 1000 && scene.thinTotal === l.vegetation.visibleInstanceCount && l.vegetation.visibleTriangles > 20000 && l.vegetation.errors.length === 0, JSON.stringify({ instances: l.vegetation.visibleInstanceCount, thinTotal: scene.thinTotal, tris: l.vegetation.visibleTriangles, kinds: Object.fromEntries(Object.entries(l.vegetation.byKind).map(([k, v]) => [k, v.instances])) }))
      check('B.materials', scene.materials.includes('landscape:terrain-material') && scene.materials.includes('landscape:vegetation-material'), JSON.stringify(scene.materials))

      // ---- route stops: teleport across all 8 vegetation zones, screenshot + streaming ----
      const stops = [
        ['01-daimiao-s0100', 100], ['02-daizongfang-s0699', 699], ['03-guandimiao-s1683', 1683],
        ['04-dougong-s3181', 3181], ['05-mid-route-s4800', 4800], ['06-zhongtianmen-s6026', 6026],
        ['07-shibapan-s8103', 8103], ['08-nantianmen-s8536', 8536], ['09-tianjie-s9200', 9200], ['10-yuhuangding-s9617', 9617],
      ]
      for (const [name, s] of stops) {
        const st = await teleportAndSettle(page, s)
        await shot(page, name + '.png')
        samples.stops.push({ name, ...st })
        console.log('  stop ' + name + ' ' + JSON.stringify(st))
      }
      const last = samples.stops[samples.stops.length - 1]
      const afterVisits = await landOf(page)
      check('B.teleportStreamsZones', samples.stops.some((x) => x.activeZones.includes('vz-3')) && samples.stops.some((x) => x.activeZones.includes('vz-5')) && last.activeZones.join(',') === 'vz-6,vz-7' && afterVisits.vegetation.loadedZones.length === 8, JSON.stringify({ lastActive: last.activeZones, loaded: afterVisits.vegetation.loadedZones.length }))
      check('B.zoneWindowShifts', samples.stops.find((x) => x.s >= 3181 && x.s < 3300)?.activeZones.join(',') === 'vz-1,vz-2,vz-3' && samples.stops.find((x) => x.s >= 8103 && x.s < 8300)?.activeZones.join(',') === 'vz-5,vz-6,vz-7', JSON.stringify(samples.stops.map((x) => x.s + ':' + x.activeZones.join('|')).slice(3, 9)))
      check('B.instancesChangeByS', new Set(samples.stops.map((x) => x.visibleInstances)).size >= 4, JSON.stringify(samples.stops.map((x) => x.visibleInstances)))
      check('B.noApiErrorsAfterTour', (await gameErrors(page)).length === 0, JSON.stringify((await gameErrors(page)).slice(0, 3)))

      // ---- pixel evidence: same camera at s=4800, landscape on / off (+ vegetation-only) ----
      await teleportAndSettle(page, 4800)
      await page.evaluate(() => window.__openworld.setView(window.__openworld.state().yaw, -0.05))
      await page.waitForTimeout(500)
      const bufOn = await shot(page, '11-diff-s4800-on.png')
      const offSnap = await page.evaluate(() => window.__openworld.landscapeSet({ enabled: false }))
      await page.waitForTimeout(450)
      const meshesOff = await sceneEnabledLandCount(page)
      const bufOff = await shot(page, '11-diff-s4800-off.png')
      const offInstances = (await landOf(page)).vegetation.visibleInstanceCount
      await page.evaluate(() => window.__openworld.landscapeSet({ enabled: true }))
      await page.waitForTimeout(450)
      const bufOn2 = await shot(page, '11-diff-s4800-on-2.png')
      const vegOffSnap = await page.evaluate(() => window.__openworld.landscapeSet({ enabled: true, vegetation: false }))
      await page.waitForTimeout(450)
      const bufVegOff = await shot(page, '11-diff-s4800-terrain-only.png')
      const vegOnlyVisible = await page.evaluate(() => { const l = window.__openworld.landscape(); return { terrain: l.visible.terrain, vegetation: l.visible.vegetation, vis: l.vegetation.visibleInstanceCount } })
      await page.evaluate(() => window.__openworld.landscapeSet({ enabled: true }))
      await page.waitForTimeout(400)

      const rawOn = await toRaw(bufOn), rawOff = await toRaw(bufOff), rawOn2 = await toRaw(bufOn2), rawVegOff = await toRaw(bufVegOff)
      const dOnOff = diffRaw(rawOn, rawOff)
      const dDrift = diffRaw(rawOn, rawOn2)
      const dVeg = diffRaw(rawOn, rawVegOff)
      samples.diffs = { onVsOff: dOnOff, onVsOn2Drift: dDrift, onVsTerrainOnly: dVeg }
      check('B.landscapeOffHidesAll', offSnap.visible.terrain === false && offSnap.visible.vegetation === false && meshesOff === 0 && offInstances === 0, JSON.stringify({ meshesOff, offInstances, visible: offSnap.visible }))
      check('B.pixelDiffOnVsOff', dOnOff.meanAbs > 8 && dOnOff.changedRatio > 0.3 && dOnOff.meanAbs > dDrift.meanAbs * 5, JSON.stringify({ onOff: dOnOff, drift: dDrift }))
      check('B.pixelDiffVegOnly', dVeg.meanAbs > 0.25 && dVeg.changedRatio > 0.004 && dVeg.meanAbs > dDrift.meanAbs * 2 && vegOnlyVisible.terrain === true && vegOnlyVisible.vegetation === false && vegOnlyVisible.vis === 0, JSON.stringify({ dVeg, vegOnlyVisible }))
      const reSnap = await landOf(page)
      const reEnabled = await sceneEnabledLandCount(page)
      const reTotal = await sceneLandCount(page)
      check('B.reenableRestores', reSnap.visible.terrain === true && reSnap.visible.vegetation === true && reSnap.vegetation.enabled === true && reEnabled === 6 + reSnap.vegetation.visibleMeshCount && reTotal === 6 + reSnap.vegetation.meshCount, JSON.stringify({ reEnabled, reTotal, visibleMesh: reSnap.vegetation.visibleMeshCount, mesh: reSnap.vegetation.meshCount, active: reSnap.vegetation.activeZones }))

      // ---- pure visual: a walk is identical with the landscape visible vs hidden ----
      await teleportAndSettle(page, 8103)
      const simA = await page.evaluate(() => window.__openworld.simulate(1.2, { speedTier: 'walk' }).then((r) => ({ ok: r.ok, endS: r.endS, ticks: r.simulatedTicks })))
      await teleportAndSettle(page, 8103)
      await page.evaluate(() => window.__openworld.landscapeSet({ enabled: false }))
      const simB = await page.evaluate(() => window.__openworld.simulate(1.2, { speedTier: 'walk' }).then((r) => ({ ok: r.ok, endS: r.endS, ticks: r.simulatedTicks })))
      await page.evaluate(() => window.__openworld.landscapeSet({ enabled: true }))
      samples.walkWithVsWithoutLandscape = { with: simA, without: simB }
      check('B.walkUnaffected', simA.ok === true && simB.ok === true && Math.abs(simA.endS - simB.endS) < 0.05 && simA.ticks === simB.ticks, JSON.stringify({ with: simA, without: simB }))

      const apiErr = await gameErrors(page)
      check('B.noErrors', app.consoleErrors.length === 0 && app.pageErrors.length === 0 && apiErr.length === 0, JSON.stringify([...app.consoleErrors.slice(0, 2), ...app.pageErrors.slice(0, 2), ...apiErr.slice(0, 2)]))
    }
    await closeApp(app, 'B-full-mainline-high')
    highApp = null
  }

  // =====================================================================================
  // C. standard tier full route: same 30 m terrain, 1024 texture, 65 % vegetation
  // =====================================================================================
  {
    const app = await openApp('?zone=full&mainline=1&quality=standard', 'C-full-standard')
    const page = app.page
    check('C.ready', app.ready, 'full+mainline standard boot in ' + samples.runs['C-full-standard'].bootMs + ' ms')
    if (app.ready) {
      await page.waitForTimeout(600)
      await page.evaluate(() => window.__openworld.startForTest())
      await page.waitForTimeout(300)
      const l = await landOf(page)
      const st = await teleportAndSettle(page, 1683)
      await shot(page, '12-standard-s1683.png')
      samples.C = { tier: l.tier, terrain: l.terrain && { v: l.terrain.vertexCount, t: l.terrain.triangleCount, tw: l.terrain.textureWidth, url: l.terrain.textureUrl }, veg: l.vegetation && { eff: l.vegetation.effectiveDensity, visible: l.vegetation.visibleInstanceCount, loaded: l.vegetation.loadedZones }, st }
      check('C.tierStandard', l.enabled === true && l.tier === 'standard' && l.config.tier === 'standard' && l.cameraClipMaxZ === 10000, JSON.stringify({ tier: l.tier, clip: l.cameraClipMaxZ }))
      check('C.terrainStandardCounts', l.terrain && l.terrain.vertexCount === EXP.standard.vertexCount && l.terrain.triangleCount === EXP.standard.triangleCount && l.terrain.zoneMeshCount === 5 && l.terrain.textureWidth === 1024 && l.terrain.textureUrl === 'satellite-1024.jpg', JSON.stringify(l.terrain && { v: l.terrain.vertexCount, t: l.terrain.triangleCount, tw: l.terrain.textureWidth }))
      check('C.vegDensity65', !!l.vegetation && l.vegetation.effectiveDensity === 0.65 && l.vegetation.visibleInstanceCount > 200 && l.vegetation.visibleInstanceCount < 1500 && l.vegetation.visibleInstanceCount < samples.stops[0].visibleInstances, JSON.stringify({ eff: l.vegetation.effectiveDensity, at1683: l.vegetation.visibleInstanceCount, highAt100: samples.stops[0].visibleInstances }))
      check('C.noErrors', app.consoleErrors.length === 0 && app.pageErrors.length === 0 && (await gameErrors(page)).length === 0, JSON.stringify([...app.consoleErrors.slice(0, 2), ...app.pageErrors.slice(0, 2), ...(await gameErrors(page)).slice(0, 2)]))
    }
    await closeApp(app, 'C-full-standard')
  }

  // =====================================================================================
  // D. overrides: ?landscape=0 (off), ?landscape=1 on street, ?panorama=1 haze fallback,
  //    ?landscapeDensity=0.5
  // =====================================================================================
  {
    const app = await openApp('?zone=full&mainline=1&quality=high&landscape=0', 'D1-landscape0')
    check('D1.ready', app.ready)
    if (app.ready) {
      const l = await landOf(app.page)
      check('D1.off', l.enabled === false && l.active === false && l.terrain === null && l.cameraClipMaxZ === 1400 && (await sceneLandCount(app.page)) === 0, JSON.stringify({ enabled: l.enabled, clip: l.cameraClipMaxZ, meshes: await sceneLandCount(app.page) }))
      check('D1.noErrors', app.consoleErrors.length === 0 && app.pageErrors.length === 0 && (await gameErrors(app.page)).length === 0, JSON.stringify(app.consoleErrors.slice(0, 2)))
    }
    await closeApp(app, 'D1-landscape0')
  }
  {
    const app = await openApp('?zone=street&quality=standard&landscape=1', 'D2-street-forced')
    check('D2.ready', app.ready)
    if (app.ready) {
      await app.page.waitForTimeout(800)
      const l = await landOf(app.page)
      const count = await sceneLandCount(app.page)
      samples.D2 = { tier: l.tier, source: l.config.source, count, vegLoaded: l.vegetation && l.vegetation.loadedZones }
      check('D2.forcedOnStreet', l.enabled === true && l.active === true && l.config.source === 'query' && l.terrain && l.terrain.loaded === true && count === 6 + l.vegetation.meshCount && l.vegetation.loadedZones.length >= 2, JSON.stringify({ tier: l.tier, count, veg: l.vegetation && l.vegetation.loadedZones }))
      check('D2.noErrors', app.consoleErrors.length === 0 && app.pageErrors.length === 0 && (await gameErrors(app.page)).length === 0, JSON.stringify(app.consoleErrors.slice(0, 2)))
    }
    await closeApp(app, 'D2-street-forced')
  }
  {
    const app = await openApp('?zone=full&mainline=1&quality=high&landscapeDensity=0.5', 'D3-density')
    check('D3.ready', app.ready)
    if (app.ready) {
      await app.page.waitForTimeout(600)
      const l = await landOf(app.page)
      samples.D3 = { density: l.config.density, eff: l.vegetation.effectiveDensity, visible: l.vegetation.visibleInstanceCount }
      check('D3.densityHalf', l.config.density === 0.5 && l.vegetation.effectiveDensity === 0.5 && l.vegetation.visibleInstanceCount < samples.stops[0].visibleInstances * 0.7, JSON.stringify(samples.D3))
      check('D3.noErrors', app.consoleErrors.length === 0 && app.pageErrors.length === 0 && (await gameErrors(app.page)).length === 0, JSON.stringify(app.consoleErrors.slice(0, 2)))
    }
    await closeApp(app, 'D3-density')
  }
  {
    const app = await openApp('?panorama=1&quality=standard', 'D4-panorama-haze')
    check('D4.ready', app.ready)
    if (app.ready) {
      await app.page.waitForTimeout(600)
      const l = await landOf(app.page)
      samples.D4 = { tier: l.tier, haze: l.haze, terrain: l.terrain && { v: l.terrain.vertexCount, ready: l.terrain.textureReady }, veg: l.vegetation && l.vegetation.loadedZones }
      check('D4.hazeFallback', !!l.haze && l.haze.applied === true && l.haze.owner === 'landscape-fallback' && l.haze.fogMode === 2 && l.haze.fogDensity > 0.0001, JSON.stringify(l.haze))
      check('D4.landscapeOn', l.enabled === true && l.terrain && l.terrain.loaded === true && l.vegetation && l.vegetation.loadedZones.length >= 2, JSON.stringify(samples.D4))
      await app.page.evaluate(() => window.__openworld.startForTest())
      await app.page.waitForTimeout(500)
      await shot(app.page, '13-panorama-haze-fallback.png')
      check('D4.noErrors', app.consoleErrors.length === 0 && app.pageErrors.length === 0 && (await gameErrors(app.page)).length === 0, JSON.stringify(app.consoleErrors.slice(0, 2)))
    }
    await closeApp(app, 'D4-panorama-haze')
  }
} catch (error) {
  failed = true
  check('e2e.exception', false, error instanceof Error ? (error.stack || error.message) : String(error))
  console.error('PANO-LANDSCAPE-E2E ERROR:', error)
} finally {
  await browser.close().catch(() => {})
}

// ---- contact sheet: 8 key stops (4 x 2, 640x400 tiles) ----
try {
  const tiles = ['02-daizongfang-s0699.png', '04-dougong-s3181.png', '05-mid-route-s4800.png', '06-zhongtianmen-s6026.png', '07-shibapan-s8103.png', '09-tianjie-s9200.png', '10-yuhuangding-s9617.png', '12-standard-s1683.png']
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
} catch (err) { console.warn('contact-sheet skipped:', err && err.message) }

const summary = { total: checks.length, pass: checks.filter((c) => c.ok).length, fail: checks.filter((c) => !c.ok).length }
const report = { generatedAt: new Date().toISOString(), base: BASE, ok: !failed && summary.fail === 0, summary, checks, samples, consoleErrors: [], pageErrors: [] }
writeFileSync(OUT, JSON.stringify(report, null, 1))
console.log('\n' + (report.ok ? 'PASS' : 'FAIL') + ' ' + summary.pass + '/' + summary.total + ' -> ' + OUT)
if (!report.ok) process.exitCode = 1
