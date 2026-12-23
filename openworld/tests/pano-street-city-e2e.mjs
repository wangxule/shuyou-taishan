/**
 * task-113 / W4 — 岱庙—岱宗坊 泰安老街 city street e2e (the REAL app in headless Chrome).
 *
 * Proves against the shared Vite dev server (default http://127.0.0.1:4180):
 *   A. full mainline + high: cityStreet installed (3 chunk manifest, wide ground ramp s292–650 loaded,
 *      no chunks loaded at spawn); route scoping & ?cityStreet=0 are checked in section F.
 *   B. teleport sweep s300→630: active chunk window follows [fromS−30, toS+90], visible triangles/meshes
 *      and collider count equal the manifest, all 3 chunks load, 0 errors; screenshots + side look.
 *   C. cityStreetSet(false/true) pixel diff proves the street is really rendered (and restores);
 *      scene census: 30 cityStreet meshes, no physicsBody on visual meshes.
 *   D. simulate() walks s300→640 and back 640→300 across the whole street: reached stop, 0 falls,
 *      0 ungrounded ticks, not stuck (the wide ground ramp + solid colliders keep the walk clean).
 *   E. wide walkable ground at ±4/±5 m grounded; pointer-locked keyboard strafe stops at the
 *      shopfront / stall colliders (~6.8 m at a bay wall, ~4.8 m at a stall) and never falls through.
 *   F. ?zone=street and ?cityStreet=0 do not install the street (no meshes, no API, no errors).
 *
 * Usage: node tests/pano-street-city-e2e.mjs
 * Writes evidence/pano-polish-street/pano-street-city-e2e.json + shots/*.png (+ contact-sheet.png).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const EV = resolve(ROOT, 'evidence/pano-polish-street')
const OUT = process.env.PANO_STREET_E2E_OUT || resolve(EV, 'pano-street-city-e2e.json')
const SHOT_DIR = process.env.PANO_STREET_E2E_SHOTS || resolve(EV, 'shots')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })

const manifest = JSON.parse(readFileSync(resolve(ROOT, 'public/data/city-street/manifest.json'), 'utf8'))
const HIDE_HUD_CSS = '#hud-root, #gp-quest, #gp-prompt, #gp-twhud, #gp-journal, #toast, #gp-npc-activity, #gp-shop, #gp-dialogue, #audio-guide-fab, #audio-guide-subtitle, #audio-guide-layer, #entry-vista-overlay, #entry-vista, .entry-vista-overlay, .tour-overlay, #tour-overlay, #resume-tip { display: none !important }'
const expectedWindow = (s) => manifest.chunks.filter((c) => s >= c.fromS - manifest.streaming.lookBehindM && s <= c.toS + manifest.streaming.lookAheadM).map((c) => c.id)
const sumTris = (ids) => manifest.chunks.filter((c) => ids.includes(c.id)).reduce((n, c) => n + c.triangles, 0)
const sumColliders = (ids) => 1 + manifest.chunks.filter((c) => ids.includes(c.id)).reduce((n, c) => n + c.colliderProxies, 0)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const round = (v, n = 2) => (typeof v === 'number' ? Math.round(v * 10 ** n) / 10 ** n : v)

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const checks = []
const samples = { manifest: { range: manifest.range, streetRange: manifest.streetRange, counts: manifest.counts, chunks: manifest.chunks.map((c) => ({ id: c.id, fromS: c.fromS, toS: c.toS, triangles: c.triangles, colliderProxies: c.colliderProxies })) }, runs: {}, stops: [], shots: [], diffs: {} }
const allConsoleErrors = []
const allPageErrors = []
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 900) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 260) : ''))
}

async function openApp(urlPath, label) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await ctx.newPage()
  const consoleErrors = [], pageErrors = []
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500)) })
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))
  const t0 = Date.now()
  await page.goto(BASE + '/' + urlPath + (urlPath.includes('?') ? '&' : '?') + 'run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  let ready = false
  const deadline = Date.now() + 150000
  while (Date.now() < deadline) {
    try { if (await page.evaluate(() => !!window.__openworld?.state?.().ready)) { ready = true; break } } catch { /* navigating */ }
    await page.waitForTimeout(150)
  }
  samples.runs[label] = { url: urlPath, ready, bootMs: Date.now() - t0 }
  allConsoleErrors.push(...consoleErrors.map((e) => label + ': ' + e))
  allPageErrors.push(...pageErrors.map((e) => label + ': ' + e))
  if (ready) await page.addStyleTag({ content: HIDE_HUD_CSS })
  return { ctx, page, consoleErrors, pageErrors, ready }
}
async function closeApp(app, label) {
  samples.runs[label] = { ...samples.runs[label], consoleErrors: app.consoleErrors.slice(0, 5), pageErrors: app.pageErrors.slice(0, 5) }
  await app.ctx.close().catch(() => {})
}
const stateOf = (page) => page.evaluate(() => window.__openworld.state())
const snapOf = (page) => page.evaluate(() => window.__openworld.cityStreet())
const errorsOf = (page) => page.evaluate(() => window.__openworld.errors())
const sceneStreet = (page) => page.evaluate(() => {
  const sc = window.__openworldApp.scene
  const ms = sc.meshes.filter((m) => m.metadata && m.metadata.cityStreet)
  return { total: ms.length, enabled: ms.filter((m) => m.isEnabled()).length, physicsBodyOnVisual: ms.filter((m) => m.physicsBody).length, namePrefixOk: ms.every((m) => String(m.name).startsWith('cityStreet:')), names: ms.slice(0, 2).map((m) => m.name) }
})
async function shot(page, name) {
  const file = resolve(SHOT_DIR, name)
  const buf = await page.screenshot({ path: file })
  samples.shots.push(relative(ROOT, file).replaceAll('\\', '/'))
  return buf
}
async function waitFor(fn, timeout = 20000, step = 120) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) { try { if (await fn()) return true } catch { /* retry */ } await pageWait(step) }
  return false
}
const pageWait = (ms) => new Promise((r) => setTimeout(r, ms))
async function waitStreetLoaded(page, s, timeout = 30000) {
  const exp = expectedWindow(s)
  const t0 = Date.now()
  let last = null
  while (Date.now() - t0 < timeout) {
    try {
      last = await snapOf(page)
      if (last && typeof last.lastS === 'number' && Math.abs(last.lastS - s) < 3 && exp.every((id) => last.loadedChunks.includes(id)) && last.activeChunks.join(',') === exp.join(',')) return last
    } catch { /* navigation/HMR */ }
    await page.waitForTimeout(150)
  }
  return last
}
async function toRaw(buf) {
  const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height, channels: info.channels }
}
function diffRaw(a, b) {
  let sum = 0, changed = 0
  const n = Math.min(a.data.length, b.data.length)
  for (let i = 0; i < n; i += a.channels) {
    const d = (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2])) / 3
    sum += d; if (d > 8) changed++
  }
  const px = Math.floor(n / a.channels)
  return { meanAbs: +(sum / px).toFixed(3), changedRatio: +(changed / px).toFixed(4), pixels: px }
}

let failed = false
try {
  // =============================================================================================
  // A. boot (full mainline high) — cityStreet installed, wide ground ramp ready, idle at spawn
  // =============================================================================================
  const app = await openApp('?zone=full&mainline=1&quality=high', 'A-full-mainline-high')
  const page = app.page
  check('A.ready', app.ready, 'boot ' + samples.runs['A-full-mainline-high'].bootMs + ' ms')
  if (app.ready) {
    await page.waitForTimeout(600)
    const snap0 = await snapOf(page)
    const err0 = await page.evaluate(() => window.__openworld.cityStreetError?.() ?? null)
    samples.A = { snapshot: snap0 && { enabled: snap0.enabled, lastS: snap0.lastS, loadedChunks: snap0.loadedChunks, activeChunks: snap0.activeChunks, ground: snap0.ground, chunkCount: snap0.chunkCount, streetRange: snap0.streetRange, colliderBodies: snap0.colliderBodies, errors: snap0.errors }, cityStreetError: err0 }
    check('A.installed', !!snap0 && snap0.enabled === true && snap0.chunkCount === 3 && snap0.ground.loaded === true, JSON.stringify(snap0 && { enabled: snap0.enabled, chunks: snap0.chunkCount, ground: snap0.ground && snap0.ground.state }))
    check('A.groundRampWide', !!snap0 && snap0.ground.rows === 359 && snap0.ground.lats === 15 && snap0.ground.fromS === 292 && snap0.ground.toS === 650 && snap0.ground.bodies === 1, JSON.stringify(snap0 && snap0.ground))
    check('A.streetRangeContract', !!snap0 && snap0.streetRange.fromS === 298 && snap0.streetRange.toS === 646 && snap0.streetRange.laneHalfM === 4.4 && snap0.streetRange.groundHalfM === 7.25 && snap0.streetRange.facadeLateralM === 7.2, JSON.stringify(snap0 && snap0.streetRange))
    check('A.idleAtSpawn', !!snap0 && snap0.loadedChunks.length === 0 && snap0.activeChunks.length === 0 && snap0.visibleTriangles === 0 && snap0.visibleMeshCount === 0 && snap0.colliderBodies === 1, JSON.stringify(snap0 && { loaded: snap0.loadedChunks, active: snap0.activeChunks, vis: snap0.visibleTriangles, bodies: snap0.colliderBodies }))
    check('A.errorNull', err0 === null && snap0 && snap0.errors.length === 0, JSON.stringify(err0))
    check('A.noConsoleErrors', app.consoleErrors.length === 0 && app.pageErrors.length === 0 && (await errorsOf(page)).length === 0, JSON.stringify([...app.consoleErrors.slice(0, 2), ...app.pageErrors.slice(0, 2)]))
  }

  // =============================================================================================
  // B. teleport sweep — chunk window, visible triangles, colliders, screenshots
  // =============================================================================================
  if (app.ready) {
    await page.evaluate(() => window.__openworld.startForTest())
    await page.waitForTimeout(700)
    await page.addStyleTag({ content: HIDE_HUD_CSS })
    const stops = [
      [300, '01-street-entry-s300'], [335, '02-incense-market-s335'], [370, '03-tea-street-s370'],
      [400, '04-tree-pit-s400'], [440, '05-old-brands-s440'], [480, '06-street-s480'],
      [520, '07-street-s520'], [560, '08-street-s560'], [600, '09-street-s600'], [630, '10-street-tail-s630'],
    ]
    let sweepOk = true
    for (const [s, name] of stops) {
      await page.evaluate((sv) => window.__openworld.teleportAtS(sv, 0), s)
      const snap = await waitStreetLoaded(page, s)
      await page.waitForTimeout(600)
      const st = await stateOf(page)
      const exp = expectedWindow(s)
      const tri = sumTris(exp)
      const col = sumColliders(snap ? snap.loadedChunks : exp) // collider bodies stay loaded (all loaded chunks) even when inactive
      samples.stops.push({ s, name, stateS: round(st.s, 1), lateral: round(st.lateral, 2), grounded: st.grounded, falls: st.fallRespawns, active: snap?.activeChunks || [], loaded: snap?.loadedChunks || [], visibleTriangles: snap?.visibleTriangles, visibleMeshCount: snap?.visibleMeshCount, colliderBodies: snap?.colliderBodies })
      await shot(page, name + '.png')
      const okActive = !!snap && snap.activeChunks.join(',') === exp.join(',') && snap.activeChunks.every((id) => snap.loadedChunks.includes(id))
      const okVisible = !!snap && snap.visibleTriangles === tri && snap.visibleMeshCount === exp.length * 10 && snap.triangleCount >= tri
      const okCol = !!snap && snap.colliderBodies === col && snap.errorChunks.length === 0 && snap.errors.length === 0
      const okState = Math.abs(st.s - s) < 2.5 && st.grounded === true && st.fallRespawns === 0
      if (!(okActive && okVisible && okCol && okState)) sweepOk = false
      check('B.' + s + '.window', okActive, 'active=' + (snap && snap.activeChunks.join('|')) + ' expected=' + exp.join('|'))
      check('B.' + s + '.visual', okVisible, 'tris=' + (snap && snap.visibleTriangles) + '/' + tri + ' meshes=' + (snap && snap.visibleMeshCount))
      check('B.' + s + '.colliders', okCol, 'bodies=' + (snap && snap.colliderBodies) + '/' + col + ' errors=' + JSON.stringify(snap && snap.errors))
      check('B.' + s + '.grounded', okState, JSON.stringify({ s: round(st.s, 1), grounded: st.grounded, falls: st.fallRespawns }))
    }
    const afterSweep = await snapOf(page)
    samples.B = { afterSweep: afterSweep && { loaded: afterSweep.loadedChunks, active: afterSweep.activeChunks, visibleTriangles: afterSweep.visibleTriangles, meshCount: afterSweep.meshCount } }
    check('B.allLoaded', !!afterSweep && afterSweep.loadedChunks.length === 3 && afterSweep.errorChunks.length === 0 && afterSweep.loadingChunks.length === 0, JSON.stringify(afterSweep && { loaded: afterSweep.loadedChunks, err: afterSweep.errorChunks }))
    check('B.sweepAllOk', sweepOk, 'one or more B stops failed')
    check('B.noErrors', (await errorsOf(page)).length === 0 && app.consoleErrors.length === 0, JSON.stringify((await errorsOf(page)).slice(0, 3)))

    // side look at a shopfront: rotate camera 90° from heading (yaw + π/2 → west row at s370)
    await page.evaluate(() => window.__openworld.teleportAtS(370, 0))
    await waitStreetLoaded(page, 370)
    await page.waitForTimeout(500)
    const yaw0 = (await stateOf(page)).yaw
    await page.evaluate((y) => window.__openworld.setView(y + Math.PI / 2, 0.02), yaw0)
    await page.waitForTimeout(500)
    await shot(page, '11-shopfront-west-s370.png')
    await page.evaluate((y) => window.__openworld.setView(y - Math.PI / 2, 0.02), yaw0)
    await page.waitForTimeout(500)
    await shot(page, '11-shopfront-east-s370.png')
    await page.evaluate((y) => window.__openworld.setView(y, -0.02), yaw0)
    await page.waitForTimeout(300)

    // =============================================================================================
    // C. cityStreetSet(false/true) pixel diff + scene census
    // =============================================================================================
    await page.evaluate(() => window.__openworld.teleportAtS(400, 0))
    await waitStreetLoaded(page, 400)
    await page.waitForTimeout(600)
    const bufOn = await shot(page, '12-pixel-on-s400.png')
    const censusOn = await sceneStreet(page)
    await page.evaluate(() => window.__openworld.cityStreetSet(false))
    await page.waitForTimeout(500)
    const snapOff = await snapOf(page)
    const censusOff = await sceneStreet(page)
    const bufOff = await shot(page, '12-pixel-off-s400.png')
    await page.evaluate(() => window.__openworld.cityStreetSet(true))
    await page.waitForTimeout(500)
    const bufOn2 = await shot(page, '12-pixel-on2-s400.png')
    const censusOn2 = await sceneStreet(page)
    const dOnOff = diffRaw(await toRaw(bufOn), await toRaw(bufOff))
    const dOnOn2 = diffRaw(await toRaw(bufOn), await toRaw(bufOn2))
    samples.diffs = { onOff: dOnOff, onOn2: dOnOn2 }
    samples.C = { censusOn, censusOff, censusOn2, snapOff: snapOff && { enabled: snapOff.enabled, visibleTriangles: snapOff.visibleTriangles, visibleMeshCount: snapOff.visibleMeshCount } }
    check('C.censusOn', censusOn.total === 30 && censusOn.enabled === 20 && censusOn.physicsBodyOnVisual === 0 && censusOn.namePrefixOk, JSON.stringify({ total: censusOn.total, enabled: censusOn.enabled, bodies: censusOn.physicsBodyOnVisual }))
    check('C.offHides', !!snapOff && snapOff.enabled === false && snapOff.visibleTriangles === 0 && snapOff.visibleMeshCount === 0 && censusOff.enabled === 0, JSON.stringify({ en: snapOff && snapOff.enabled, vt: snapOff && snapOff.visibleTriangles, meshes: censusOff.enabled }))
    check('C.visibleWhenOff', dOnOff.meanAbs > 8 && dOnOff.changedRatio > 0.25, JSON.stringify(dOnOff))
    check('C.restores', censusOn2.enabled === 20 && dOnOn2.meanAbs < 1.5 && dOnOn2.changedRatio < 0.03, JSON.stringify(dOnOn2))
    check('C.noErrors', (await errorsOf(page)).length === 0, JSON.stringify((await errorsOf(page)).slice(0, 3)))

    // =============================================================================================
    // D. walk both directions through the street with simulate()
    // =============================================================================================
    await page.evaluate(() => window.__openworld.teleportAtS(300, 0))
    await waitStreetLoaded(page, 300)
    await page.waitForTimeout(500)
    const fwd = await page.evaluate(() => window.__openworld.simulate(600, { stopAt: 640, lookAhead: 1.5 }).then((r) => ({ ok: r.ok, reached: r.reachedStopAt, startS: r.startS, endS: r.endS, ticks: r.simulatedTicks, groundedTicks: r.groundedTicks, ungroundedTicks: r.ungroundedTicks, fallRespawns: r.fallRespawns, stuck: r.stuck, stuckAtS: r.stuckAtS })))
    await page.waitForTimeout(400)
    const afterFwd = await page.evaluate(() => ({ st: (() => { const s = window.__openworld.state(); return { s: s.s, grounded: s.grounded, falls: s.fallRespawns }; })(), cs: (() => { const c = window.__openworld.cityStreet(); return c ? { active: c.activeChunks, loaded: c.loadedChunks } : null })() }))
    samples.D = { forward: fwd, afterFwd }
    check('D.forwardReached', fwd.reached === true && fwd.ok === true && fwd.endS >= 639.5 && fwd.startS <= 300.7, JSON.stringify(fwd))
    check('D.forwardClean', fwd.fallRespawns === 0 && fwd.ungroundedTicks === 0 && fwd.groundedTicks === fwd.ticks && fwd.stuck === false, JSON.stringify({ ticks: fwd.ticks, gt: fwd.groundedTicks, ug: fwd.ungroundedTicks, falls: fwd.fallRespawns, stuck: fwd.stuck }))
    check('D.afterForwardWindow', afterFwd.cs && afterFwd.cs.active.join(',') === 'city-street-2' && afterFwd.cs.loaded.length === 3 && afterFwd.st.grounded === true, JSON.stringify(afterFwd))
    const rev = await page.evaluate(() => window.__openworld.simulate(600, { stopAt: 300, lookAhead: 1.5, direction: -1 }).then((r) => ({ ok: r.ok, reached: r.reachedStopAt, startS: r.startS, endS: r.endS, ticks: r.simulatedTicks, groundedTicks: r.groundedTicks, ungroundedTicks: r.ungroundedTicks, fallRespawns: r.fallRespawns, stuck: r.stuck, stuckAtS: r.stuckAtS })))
    samples.D.reverse = rev
    check('D.reverseReached', rev.reached === true && rev.endS <= 300.7 && rev.startS >= 639.5, JSON.stringify(rev))
    check('D.reverseClean', rev.fallRespawns === 0 && rev.ungroundedTicks === 0 && rev.groundedTicks === rev.ticks && rev.stuck === false, JSON.stringify({ ticks: rev.ticks, gt: rev.groundedTicks, ug: rev.ungroundedTicks, falls: rev.fallRespawns, stuck: rev.stuck }))
    check('D.noErrors', (await errorsOf(page)).length === 0, JSON.stringify((await errorsOf(page)).slice(0, 3)))

    // =============================================================================================
    // E. wide walkable ground (|lat| 4–5) + pointer-locked lateral collision at shopfronts/stalls
    // =============================================================================================
    const latProbes = []
    for (const lat of [4, -4, 5, -5]) {
      await page.evaluate((lv) => window.__openworld.teleportAtS(340, lv), lat)
      await page.waitForTimeout(650)
      const st = await stateOf(page)
      latProbes.push({ lat, actual: round(st.lateral, 2), y: round(st.y, 2), grounded: st.grounded, falls: st.fallRespawns })
    }
    samples.E = { latProbes }
    check('E.wideGroundGrounded', latProbes.every((p) => p.grounded === true && p.falls === 0 && Math.abs(p.actual - p.lat) < 0.3), JSON.stringify(latProbes))
    if (!(await stateOf(page)).locked) {
      await page.locator('canvas').first().click({ position: { x: 640, y: 400 } })
      await waitFor(async () => (await stateOf(page)).locked === true, 5000)
    }
    check('E.pointerLock', (await stateOf(page)).locked === true, 'locked=' + (await stateOf(page)).locked)
    const lateralTests = [
      { s: 340, key: 'KeyD', lo: 6.4, hi: 7.05, what: 'bay wall (no stall side)' },
      { s: 340, key: 'KeyA', lo: -7.05, hi: -6.4, what: 'bay wall (opposite side)' },
      { s: 600, key: 'KeyD', lo: 4.3, hi: 5.25, what: 'stall front' },
      { s: 600, key: 'KeyA', lo: -7.05, hi: -4.3, what: 'other side block' },
    ]
    const lateralResults = []
    for (const t of lateralTests) {
      await page.evaluate((sv) => window.__openworld.teleportAtS(sv, 0), t.s)
      await page.waitForTimeout(500)
      await page.keyboard.down(t.key); await page.waitForTimeout(5000); await page.keyboard.up(t.key); await page.waitForTimeout(500)
      const st1 = await stateOf(page)
      await page.keyboard.down(t.key); await page.waitForTimeout(1800); await page.keyboard.up(t.key); await page.waitForTimeout(400)
      const st2 = await stateOf(page)
      const row = { s: t.s, key: t.key, what: t.what, lat1: round(st1.lateral, 2), lat2: round(st2.lateral, 2), grounded: st2.grounded, falls: st2.fallRespawns, y: round(st2.y, 2) }
      lateralResults.push(row)
      check('E.' + t.s + '.' + t.key + '.blocked', st1.lateral >= t.lo && st1.lateral <= t.hi && st1.grounded === true && st1.fallRespawns === 0, JSON.stringify(row))
      check('E.' + t.s + '.' + t.key + '.settled', Math.abs(st2.lateral - st1.lateral) < 0.35 && st2.fallRespawns === 0, JSON.stringify(row))
    }
    samples.E.lateral = lateralResults
    check('E.noErrors', (await errorsOf(page)).length === 0, JSON.stringify((await errorsOf(page)).slice(0, 3)))
  }
  await closeApp(app, 'A-full-mainline-high')

  // =============================================================================================
  // F. route scoping: ?zone=street has no cityStreet; ?cityStreet=0 disables it on full
  // =============================================================================================
  {
    const a = await openApp('?zone=street&quality=standard', 'F1-zone-street')
    check('F1.ready', a.ready)
    if (a.ready) {
      await a.page.waitForTimeout(600)
      const snap = await snapOf(a.page)
      const census = await sceneStreet(a.page)
      samples.F1 = { snap, census }
      check('F1.notInstalled', snap === null && census.total === 0, JSON.stringify({ snap: snap === null, total: census.total }))
      check('F1.noErrors', a.consoleErrors.length === 0 && a.pageErrors.length === 0 && (await errorsOf(a.page)).length === 0, JSON.stringify(a.consoleErrors.slice(0, 2)))
    }
    await closeApp(a, 'F1-zone-street')
  }
  {
    const a = await openApp('?zone=full&mainline=1&quality=high&cityStreet=0', 'F2-cityStreet0')
    check('F2.ready', a.ready)
    if (a.ready) {
      await a.page.waitForTimeout(600)
      const snap = await snapOf(a.page)
      const err = await a.page.evaluate(() => window.__openworld.cityStreetError?.() ?? null)
      const census = await sceneStreet(a.page)
      samples.F2 = { snap, err, census }
      check('F2.disabled', snap === null && err === null && census.total === 0, JSON.stringify({ snap: snap === null, err, total: census.total }))
      check('F2.noErrors', a.consoleErrors.length === 0 && a.pageErrors.length === 0 && (await errorsOf(a.page)).length === 0, JSON.stringify(a.consoleErrors.slice(0, 2)))
    }
    await closeApp(a, 'F2-cityStreet0')
  }
} catch (error) {
  failed = true
  check('e2e.exception', false, error instanceof Error ? (error.stack || error.message) : String(error))
  console.error('PANO-STREET-CITY-E2E ERROR:', error)
} finally {
  await browser.close().catch(() => {})
}

// ---- contact sheet: 6 key street views + before/after at s400 ----
try {
  const tileNames = ['01-street-entry-s300.png', '03-tea-street-s370.png', '04-tree-pit-s400.png', '06-street-s480.png', '08-street-s560.png', '09-street-s600.png']
  const tiles = tileNames.map((n) => resolve(SHOT_DIR, n)).filter((p) => existsSync(p))
  if (tiles.length) {
    const cols = 3, w = 640, h = 400
    const layers = []
    for (let i = 0; i < tiles.length; i++) {
      const buf = await sharp(tiles[i]).resize(w, h, { fit: 'cover' }).png().toBuffer()
      layers.push({ input: buf, left: (i % cols) * w, top: Math.floor(i / cols) * h })
    }
    const sheet = resolve(EV, 'contact-sheet.png')
    await sharp({ create: { width: cols * w, height: Math.ceil(tiles.length / cols) * h, channels: 3, background: { r: 16, g: 18, b: 22 } } }).composite(layers).png().toFile(sheet)
    samples.contactSheet = relative(ROOT, sheet).replaceAll('\\', '/')
    console.log('contact sheet -> ' + sheet)
  }
  const before = resolve(EV, 'before/street-before-clean-400.png')
  const after = resolve(SHOT_DIR, '04-tree-pit-s400.png')
  if (existsSync(before) && existsSync(after)) {
    const w = 960, h = 600
    const ba = await sharp({ create: { width: w * 2, height: h, channels: 3, background: { r: 16, g: 18, b: 22 } } })
      .composite([
        { input: await sharp(before).resize(w, h, { fit: 'cover' }).png().toBuffer(), left: 0, top: 0 },
        { input: await sharp(after).resize(w, h, { fit: 'cover' }).png().toBuffer(), left: w, top: 0 },
      ]).png().toFile(resolve(EV, 'before-after-s400.png'))
    samples.beforeAfter = 'evidence/pano-polish-street/before-after-s400.png'
  }
} catch (err) { console.warn('contact-sheet skipped:', err && err.message) }

const summary = { total: checks.length, pass: checks.filter((c) => c.ok).length, fail: checks.filter((c) => !c.ok).length }
const report = { generatedAt: new Date().toISOString(), task: 'task-113 W4', base: BASE, ok: !failed && summary.fail === 0, summary, checks, samples, consoleErrors: allConsoleErrors.slice(0, 20), pageErrors: allPageErrors.slice(0, 20) }
writeFileSync(OUT, JSON.stringify(report, null, 1))
console.log('\n' + (report.ok ? 'PASS' : 'FAIL') + ' ' + summary.pass + '/' + summary.total + ' -> ' + OUT)
if (!report.ok) process.exitCode = 1