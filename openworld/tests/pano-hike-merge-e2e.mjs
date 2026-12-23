/**
 * W35 (task-152) — #/hike hash entry + legacy Hike shell parity e2e.
 *
 * Real Chrome (Playwright) against the openworld dev server (default http://127.0.0.1:4180) and the
 * restored legacy site at http://127.0.0.1:4174.
 *
 * Latest user feedback (retract standalone HikePage): the legacy site keeps its OWN HikePage at
 * 4174/#/hike; the 4180 homepage only LINKS OUT in a new window (键盘徒步 → 4174/#/hike, 回官网 → 4174/)
 * and never links its own 4180/#/hike from the UI (direct-URL parity is still covered below).
 *
 *   home links → new-window legacy hike → direct 4180 #/hike boot → intro → Enter starts →
 *   pointer-lock mouse look → WASD/arrows → Shift run → Space jump → C/V view → R reset → Tab HUD →
 *   Esc pause → FOV / sensitivity / head-bob → F fullscreen → deep link stop + picker → invalid stop →
 *   hash exit/re-enter → same world/save/settings → touch joystick / drag-look / buttons → legacy own hike.
 *
 * Usage: OPENWORLD_URL=http://127.0.0.1:4180 node tests/pano-hike-merge-e2e.mjs
 * Evidence: evidence/pano-w35/pano-hike-merge-e2e.json + shots/.
 */
import { writeFileSync, mkdirSync, readFileSync, statSync, existsSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = (process.env.OPENWORLD_URL || 'http://127.0.0.1:4180').replace(/\/$/, '')
const LEGACY_BASE = (process.env.LEGACY_SITE_URL || 'http://127.0.0.1:4174').replace(/\/$/, '')
const OUT_DIR = resolve(ROOT, 'evidence/pano-w35')
const OUT = process.env.HIKE_E2E_OUT || resolve(OUT_DIR, 'pano-hike-merge-e2e.json')
const SHOT_DIR = resolve(OUT_DIR, 'shots')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const OLD_SITE = resolve(ROOT, '..')
// Optional extra query for seam testing (e.g. W31 world.v4 union window: W35_EXTRA_QS='&union=1').
const EXTRA_QS = process.env.W35_EXTRA_QS || ''

const MAP_STATIONS = JSON.parse(readFileSync(resolve(ROOT, 'world-src/route-stations.json'), 'utf8')).stations
const WORLD = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v2.json'), 'utf8'))
const FULL_ROUTE = WORLD.routes.find((r) => r.id === 'full')
const S_MAX = FULL_ROUTE.sMax
const WORLD_SHA = createHash('sha256').update(readFileSync(resolve(ROOT, 'public/data/world.v2.json'))).digest('hex')
const WORLD_META = { contentHash: WORLD.contentHash, sha256: WORLD_SHA, sMax: S_MAX, schemaVersion: WORLD.schemaVersion, walkableUnionActive: !!(WORLD.walkableUnion && WORLD.walkableUnion.active === true), unionHash: WORLD.walkableUnion ? WORLD.walkableUnion.contentHash : null, unionChunks: WORLD.walkableUnion ? WORLD.walkableUnion.chunkCount : null, routeIds: WORLD.routes.map((r) => r.id) }
const station = (id) => MAP_STATIONS.find((s) => s.id === id)

try { rmSync(SHOT_DIR, { recursive: true, force: true }) } catch { /* best effort: regenerate shots for this run */ }
mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })

const checks = []
const shots = []
const samples = { desktop: {}, mobile: {}, legacy: {}, server: {} }
let browser = null

function check(id, ok, detail) {
  const row = { id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 700) }
  checks.push(row)
  console.log((ok ? 'PASS ' : 'FAIL ') + id + (detail != null ? ' — ' + String(detail).slice(0, 260) : ''))
  return !!ok
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function sha256(path) { return createHash('sha256').update(readFileSync(path)).digest('hex') }

// ---------------------------------------------------------------- legacy site state (read-only check)
try {
  for (const rel of ['src/pages/HikePage.tsx', 'src/pages/HikePhysicsShell.tsx', 'src/pages/HikePhysicsPage.tsx']) {
    const p = resolve(OLD_SITE, rel)
    const st = statSync(p)
    samples.legacy[rel] = { sha256: sha256(p), bytes: st.size, mtime: st.mtime.toISOString() }
  }
  check('legacy.untouched', Object.values(samples.legacy).every((r) => r.mtime.startsWith('2026-12-19')), JSON.stringify(samples.legacy))
  // Latest feedback: the legacy site keeps its OWN HikePage — its 「键盘徒步」 entry must again target 4174/#/hike.
  samples.legacyEntryState = {}
  for (const rel of ['src/components/SiteHeader.tsx', 'src/components/SiteFooter.tsx', 'src/lib/entry.ts']) {
    const p = resolve(OLD_SITE, rel)
    if (existsSync(p)) { const st = statSync(p); samples.legacyEntryState[rel] = { exists: true, sha256: sha256(p), bytes: st.size, mtime: st.mtime.toISOString() } }
    else samples.legacyEntryState[rel] = { exists: false }
  }
  const headerSrc = readFileSync(resolve(OLD_SITE, 'src/components/SiteHeader.tsx'), 'utf8')
  const footerSrc = readFileSync(resolve(OLD_SITE, 'src/components/SiteFooter.tsx'), 'utf8')
  check('legacy.ownHikeEntryRestoredSource', !headerSrc.includes('HIKE_ENTRY_URL') && !footerSrc.includes('HIKE_ENTRY_URL') && headerSrc.includes("href: '/hike'") && !headerSrc.includes('4180/#/hike') && !footerSrc.includes('4180/#/hike'), JSON.stringify(samples.legacyEntryState))
} catch (error) { check('legacy.untouched', false, String(error)) }

const { chromium } = await import(PW)
browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11', '--disable-http-cache'] })

const allConsoleErrors = []
const allPageErrors = []

function makePage(context, label) {
  return context.newPage().then((page) => {
    page.on('console', (m) => { if (m.type() === 'error') allConsoleErrors.push(label + ': ' + m.text().slice(0, 400)) })
    page.on('pageerror', (e) => allPageErrors.push(label + ': ' + String(e).slice(0, 600)))
    return page
  })
}

async function waitFor(page, pred, timeout = 60000, interval = 120) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    try { if (await pred()) return true } catch { /* retry */ }
    await page.waitForTimeout(interval)
  }
  return false
}
const st = (page) => page.evaluate(() => window.__openworld.state())
const hk = (page) => page.evaluate(() => window.__openworld.hike())
const settingsOf = (page) => page.evaluate(() => window.__openworld.settings())

async function shot(page, name) {
  const p = resolve(SHOT_DIR, name)
  await page.screenshot({ path: p })
  shots.push('evidence/pano-w35/shots/' + name)
  return p
}

// After touching a slider/checkbox the form control keeps focus; old Hike ignores Enter from a form
// control (typing target). Blur first, then press Enter — the same gesture a player makes after clicking away.
async function pressEnterFromBody(page) {
  await page.evaluate(() => { const el = document.activeElement; if (el && el !== document.body && typeof el.blur === 'function') el.blur() })
  await page.keyboard.press('Enter')
}

async function bootHike(page, hash, label) {
  await page.goto(BASE + '/?quality=standard&hikee2e=' + Date.now() + EXTRA_QS + hash, { waitUntil: 'domcontentloaded' })
  const ready = await waitFor(page, async () => page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)), 240000)
  check(label + '.bootReady', ready, 'ready=' + ready)
  if (!ready) throw new Error('app did not become ready: ' + label)
  await waitFor(page, async () => page.evaluate(() => window.__openworld.hike().active === true), 5000)
  await page.waitForTimeout(250)
}

async function bootStop(page, stopId, label) {
  await page.goto(BASE + '/?quality=standard&hikee2e=' + Date.now() + EXTRA_QS + '#/hike?stop=' + encodeURIComponent(stopId), { waitUntil: 'domcontentloaded' })
  const ready = await waitFor(page, async () => page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)), 240000)
  check(label + '.bootReady', ready, 'ready=' + ready)
  if (!ready) throw new Error('app did not become ready: ' + label)
  const s = station(stopId)
  const arrived = await waitFor(page, async () => {
    const ss = await st(page)
    return Math.abs(ss.s - s.s) < 3 && ss.grounded === true
  }, 120000)
  check(label + '.deepLinkArrived', arrived, JSON.stringify({ want: s.s, got: await page.evaluate(() => window.__openworld.state().s) }))
  await page.waitForTimeout(200)
}

let failed = false
let apiErrors = []
try {
  // ---------------------------------------------------------------------------------------
  // Final routing: 4174 = legacy site with its OWN HikePage; 4180 = openworld dev.
  // 4180 homepage only links OUT (new window) to 4174/#/hike + 4174/; 4180/#/hike is direct-URL only.
  // ---------------------------------------------------------------------------------------
  const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'))
  check('server.openworldDev4180Script', pkg.scripts && pkg.scripts.dev === 'vite --host 127.0.0.1 --port 4180 --strictPort', pkg.scripts && pkg.scripts.dev)
  check('server.noDev4174TakeoverScript', !(pkg.scripts && pkg.scripts['dev:4174']), 'dev:4174 removed — 4174 belongs to the restored legacy site')
  const res = await fetch(BASE + '/', { redirect: 'follow' })
  const html = await res.text()
  let legacyStatus = 0
  let legacyHtml = ''
  try { const lr = await fetch(LEGACY_BASE + '/', { redirect: 'follow' }); legacyStatus = lr.status; legacyHtml = await lr.text() } catch { /* reported below */ }
  samples.server = {
    openworld: { base: BASE, status: res.status, hasOpenworldEntry: /src="\/src\/main\.ts(?:\?[^"]*)?"|src="\/assets\//.test(html), title: (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '', bytes: html.length },
    legacy: { base: LEGACY_BASE, status: legacyStatus, looksLikeLegacy: legacyHtml.includes('三维漫游登泰山') && legacyHtml.includes('id="root"') && legacyHtml.includes('/src/main.tsx'), title: (legacyHtml.match(/<title>([^<]*)<\/title>/) || [])[1] || '', bytes: legacyHtml.length },
  }
  check('server.openworld4180IsOpenworld', res.ok && html.includes('数游泰山') && samples.server.openworld.hasOpenworldEntry, JSON.stringify(samples.server.openworld))
  check('server.legacy4174Restored', legacyStatus === 200 && samples.server.legacy.looksLikeLegacy, JSON.stringify(samples.server.legacy))

  // ---------------------------------------------------------------------------------------
  // DESKTOP 0: 4180 homepage — 「键盘徒步」/「回官网」 are NEW-WINDOW links to legacy 4174;
  // the homepage must not auto-jump to 4180/#/hike and must not link its own #/hike from the UI.
  // ---------------------------------------------------------------------------------------
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await makePage(ctx, 'desktop')
  await page.goto(BASE + '/?quality=standard&overview=0&hikee2e=home-' + Date.now(), { waitUntil: 'domcontentloaded' })
  const homeReady = await waitFor(page, async () => page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)), 240000)
  check('home.ready', homeReady, 'ready=' + homeReady)
  if (!homeReady) throw new Error('openworld home did not become ready')
  await page.waitForTimeout(500)
  const home = await page.evaluate(() => {
    const info = (id) => { const x = document.getElementById(id); return x ? { id: x.id, hrefAttr: x.getAttribute('href'), href: x.href, target: x.getAttribute('target'), rel: x.getAttribute('rel') || '', text: (x.textContent || '').replace(/\s+/g, ' ').trim(), visible: x.getClientRects().length > 0 } : null }
    const sameOriginHike = [...document.querySelectorAll('a[href]')].filter((x) => !x.closest('#hike-root')).filter((x) => { try { const u = new URL(x.href, location.href); return u.origin === location.origin && u.hash.startsWith('#/hike') } catch { return false } }).map((x) => x.id || x.getAttribute('href'))
    return {
      screen: window.__openworld.state().screen, hikeActive: window.__openworld.hike().active, hash: location.hash, title: document.title,
      startVisible: document.getElementById('start-layer').getClientRects().length > 0,
      hikeLink: info('hike-link'), officialLink: info('official-site-link'), sameOriginHike,
      startLinks: [...document.querySelectorAll('#start-layer a[href]')].map((x) => (x.id || '?') + '=' + x.getAttribute('href')),
    }
  })
  samples.desktop.homeLinks = home
  check('home.4180HomeNoHikeAutoJump', home.screen === 'title' && home.hikeActive === false && !home.hash.includes('hike') && home.startVisible === true, JSON.stringify({ screen: home.screen, hikeActive: home.hikeActive, hash: home.hash }))
  check('home.hikeLinkOpensLegacyHikeNewWindow', !!home.hikeLink && home.hikeLink.hrefAttr === LEGACY_BASE + '/#/hike' && home.hikeLink.href === LEGACY_BASE + '/#/hike' && home.hikeLink.target === '_blank' && /noopener/.test(home.hikeLink.rel) && home.hikeLink.text.includes('键盘徒步') && home.hikeLink.visible === true, JSON.stringify(home.hikeLink))
  check('home.officialSiteLinkNewWindow', !!home.officialLink && home.officialLink.hrefAttr === LEGACY_BASE + '/' && home.officialLink.href === LEGACY_BASE + '/' && home.officialLink.target === '_blank' && /noopener/.test(home.officialLink.rel) && home.officialLink.text.includes('回官网') && home.officialLink.visible === true, JSON.stringify(home.officialLink))
  check('home.noUiLinkToOpenworldHike', home.sameOriginHike.length === 0, JSON.stringify({ sameOriginHike: home.sameOriginHike, startLinks: home.startLinks }))
  await shot(page, '00-openworld-home-links.png')

  // click 「键盘徒步」 → NEW WINDOW opens legacy 4174/#/hike (its own HikePage); the 4180 tab stays put.
  const popupAP = ctx.waitForEvent('page', { timeout: 15000 }).catch(() => null)
  await page.click('#hike-link')
  const popupA = await popupAP
  let popupAInfo = null
  if (popupA) {
    await popupA.waitForLoadState('domcontentloaded').catch(() => {})
    await waitFor(popupA, async () => popupA.url().startsWith(LEGACY_BASE + '/#/hike'), 30000)
    await waitFor(popupA, async () => popupA.evaluate(() => !!document.querySelector('.hike-page, [data-hike-mode]')), 90000).catch(() => false)
    popupAInfo = await popupA.evaluate(() => ({ href: location.href, title: document.title, hasOldHike: !!document.querySelector('.hike-page, [data-hike-mode]'), mode: document.querySelector('[data-hike-mode]')?.getAttribute('data-hike-mode') || null, hasOpenworld: typeof window.__openworld !== 'undefined' })).catch(() => null)
    if (popupAInfo && popupAInfo.hasOldHike) await shot(popupA, '15-legacy-own-hike-new-window.png').catch(() => {})
    await popupA.close().catch(() => {})
  }
  samples.desktop.hikeLinkPopup = popupAInfo
  const afterPopup = await page.evaluate(() => ({ href: location.href, hash: location.hash, hikeActive: window.__openworld.hike().active }))
  samples.desktop.afterHikeLinkPopup = afterPopup
  check('home.hikeLinkOpensLegacyOwnHikeInNewWindow', !!popupA && !!popupAInfo && popupAInfo.href === LEGACY_BASE + '/#/hike' && popupAInfo.hasOldHike === true && popupAInfo.hasOpenworld === false, JSON.stringify(popupAInfo))
  check('home.hikeLinkDoesNotNavigate4180', afterPopup.href.startsWith(BASE + '/') && !afterPopup.hash.includes('hike') && afterPopup.hikeActive === false, JSON.stringify(afterPopup))

  // click 「回官网」 → NEW WINDOW opens legacy 4174 homepage.
  const popupBP = ctx.waitForEvent('page', { timeout: 15000 }).catch(() => null)
  await page.click('#official-site-link')
  const popupB = await popupBP
  let popupBInfo = null
  if (popupB) {
    await popupB.waitForLoadState('domcontentloaded').catch(() => {})
    await waitFor(popupB, async () => popupB.url() === LEGACY_BASE + '/' || popupB.url() === LEGACY_BASE, 15000)
    popupBInfo = await popupB.evaluate(() => ({ href: location.href, title: document.title, hasRoot: !!document.getElementById('root'), hasOpenworld: !!document.getElementById('app') })).catch(() => null)
    await popupB.close().catch(() => {})
  }
  samples.desktop.officialLinkPopup = popupBInfo
  check('home.officialSiteLinkOpensLegacyHomeNewWindow', !!popupB && !!popupBInfo && popupBInfo.title.includes('三维漫游登泰山') && popupBInfo.hasRoot === true && popupBInfo.hasOpenworld === false, JSON.stringify(popupBInfo))

  // ---------------------------------------------------------------------------------------
  // DESKTOP: direct URL 4180/#/hike (kept, NOT linked from UI) — legacy Hike parity
  // ---------------------------------------------------------------------------------------
  await bootHike(page, '#/hike', 'desktop')
  await page.waitForTimeout(900) // W34 auto-overview window: it must stay off for #/hike

  const boot = await page.evaluate(() => ({
    hike: window.__openworld.hike(),
    state: window.__openworld.state(),
    root: document.getElementById('hike-root') ? { ...document.getElementById('hike-root').dataset } : null,
    introVisible: !!document.getElementById('hike-intro') && document.getElementById('hike-intro').getClientRects().length > 0,
    startLayerHidden: getComputedStyle(document.getElementById('start-layer')).display === 'none',
    hudRootHidden: getComputedStyle(document.getElementById('hud-root')).display === 'none',
    introText: document.getElementById('hike-intro')?.innerText || '',
    startDisabled: document.getElementById('hike-start-btn')?.disabled,
    bodyHike: document.body.classList.contains('hike-mode'),
    entryVista: window.__openworld.entryVista ? { enabled: window.__openworld.entryVista().enabled, phase: window.__openworld.entryVista().phase } : null,
    overviewActive: document.body.classList.contains('overview-cine-active'),
  }))
  samples.desktop.boot = boot
  samples.desktop.loadedWorld = await page.evaluate(() => { try { const m = window.__openworldApp.worldDb.manifest; return { contentHash: m.contentHash, schemaVersion: m.schemaVersion, walkableUnionActive: !!(m.walkableUnion && m.walkableUnion.active === true) } } catch (e) { return { error: String(e) } } })
  check('boot.worldContentHashMatches', samples.desktop.loadedWorld.contentHash === WORLD_META.contentHash, JSON.stringify({ loaded: samples.desktop.loadedWorld, file: WORLD_META }))
  if (WORLD_META.walkableUnionActive) check('boot.walkableUnionIsDefault', samples.desktop.loadedWorld.walkableUnionActive === true, JSON.stringify(samples.desktop.loadedWorld))
  check('boot.hikeRouteActive', boot.hike.active === true && boot.hike.route && boot.hike.route.stopId === null, JSON.stringify(boot.hike.route))
  check('boot.worldIsSameFullRoute', boot.state.zone === 'full' && Math.abs(boot.state.routeMaxS - S_MAX) < 1e-6, JSON.stringify({ zone: boot.state.zone, routeMaxS: boot.state.routeMaxS, S_MAX }))
  check('boot.titleIntroShown', boot.state.screen === 'title' && boot.hike.started === false && boot.introVisible === true && boot.startLayerHidden && boot.hudRootHidden && boot.bodyHike, JSON.stringify({ screen: boot.state.screen, intro: boot.introVisible, startHidden: boot.startLayerHidden, hudHidden: boot.hudRootHidden }))
  check('boot.introCopy', boot.introText.includes('泰山') && boot.introText.includes('按 Enter 开始自由行走') && boot.startDisabled === false, boot.introText.slice(0, 100))
  check('boot.dataAttrs', boot.root && boot.root.hikeMode === 'hike' && boot.root.hikeStarted === '0' && boot.root.hikeHud === '1' && boot.root.hikeMenu === '0' && boot.root.hikeView === 'first' && boot.root.hikeFov === '68' && boot.root.hikeSensitivity === '1.00' && boot.root.hikeBob === '1', JSON.stringify(boot.root))
  check('boot.entryVistaSuppressed', boot.entryVista && boot.entryVista.enabled === false && boot.entryVista.phase === 'off', JSON.stringify(boot.entryVista))
  check('boot.autoOverviewSuppressed', boot.overviewActive === false, 'overview-cine-active=' + boot.overviewActive)
  check('boot.stationCount26', boot.hike.stationCount === 26 && Math.abs(boot.hike.s) < 3 && boot.hike.hudVisible === true, JSON.stringify({ count: boot.hike.stationCount, s: boot.hike.s }))
  await shot(page, '01-hike-intro.png')

  // Enter starts; pointer lock should be requested from the keyboard gesture.
  await page.keyboard.press('Enter')
  await waitFor(page, async () => (await st(page)).screen === 'playing', 5000)
  await page.waitForTimeout(400)
  const started = await page.evaluate(() => ({ state: window.__openworld.state(), hike: window.__openworld.hike(), dataset: { ...document.getElementById('hike-root').dataset }, introVisible: document.getElementById('hike-intro').getClientRects().length > 0, topVisible: document.getElementById('hike-top').getClientRects().length > 0 }))
  samples.desktop.started = { screen: started.state.screen, locked: started.state.locked, hike: started.hike }
  check('start.enterStartsHike', started.state.screen === 'playing' && started.hike.started === true && started.dataset.hikeStarted === '1' && started.introVisible === false && started.topVisible === true, JSON.stringify({ screen: started.state.screen, started: started.hike.started, locked: started.state.locked }))
  check('start.pointerLocked', started.state.locked === true && started.hike.locked === true && started.dataset.hikeLocked === '1', 'locked=' + started.state.locked)
  await shot(page, '02-hike-playing.png')

  // Pointer-lock mouse look: real mouse move changes yaw.
  const yaw0 = (await st(page)).yaw
  await page.mouse.move(820, 450, { steps: 4 })
  await page.waitForTimeout(250)
  const yaw1 = (await st(page)).yaw
  samples.desktop.pointerLook = { yaw0, yaw1, delta: yaw1 - yaw0 }
  check('pointerlock.mouseLookChangesYaw', Math.abs(yaw1 - yaw0) > 0.05, JSON.stringify(samples.desktop.pointerLook))

  // ---- Tab HUD toggle
  await page.keyboard.press('Tab')
  await page.waitForTimeout(400)
  const hud0 = await page.evaluate(() => ({ d: document.getElementById('hike-root').dataset.hikeHud, topOpacity: getComputedStyle(document.getElementById('hike-top')).opacity, peek: document.getElementById('hike-hudpeek').getClientRects().length > 0 }))
  check('hud.tabHides', hud0.d === '0' && Number(hud0.topOpacity) < 0.1 && hud0.peek === true, JSON.stringify(hud0))
  await shot(page, '03-hike-hud-hidden.png')
  await page.keyboard.press('Tab')
  await page.waitForTimeout(400)
  const hud1 = await page.evaluate(() => document.getElementById('hike-root').dataset.hikeHud)
  check('hud.tabShowsAgain', hud1 === '1', hud1)

  // W49 P1c: the daimiao site-first courtyard now blocks lateral walking (the 77° pointer-lock mouse-look
  // turn above means W would walk sideways into the courtyard boundary; older worlds tolerated it).
  // R restores the start heading — then W walks forward along the route.
  await page.keyboard.press('r')
  await waitFor(page, async () => Math.abs((await st(page)).s) < 2, 30000)
  await page.waitForTimeout(300)

  // ---- keyboard walk: W, ground, stamina-free
  const s0 = (await st(page)).s
  await page.keyboard.down('w')
  await page.waitForTimeout(1100)
  const walkSample = await st(page)
  await page.keyboard.up('w')
  await page.waitForTimeout(350)
  const s1 = (await st(page)).s
  samples.desktop.walk = { s0, s1, speed: walkSample.speed, grounded: walkSample.grounded, fall: (await st(page)).fallRespawns }
  check('keys.wWalksForward', s1 - s0 > 0.8 && walkSample.grounded === true && samples.desktop.walk.fall === 0, JSON.stringify(samples.desktop.walk))
  await shot(page, '04-hike-walking.png')

  // ---- Shift run > walk speed
  await page.keyboard.press('r')
  await waitFor(page, async () => Math.abs((await st(page)).s) < 2, 30000)
  await page.keyboard.down('w')
  let walkMax = 0
  for (let i = 0; i < 16; i++) { await page.waitForTimeout(90); walkMax = Math.max(walkMax, (await st(page)).speed) }
  await page.keyboard.up('w')
  await page.waitForTimeout(500)
  await page.keyboard.press('r')
  await waitFor(page, async () => Math.abs((await st(page)).s) < 2, 30000)
  await page.keyboard.down('Shift')
  await page.keyboard.down('w')
  let runMax = 0
  let runTier = null
  for (let i = 0; i < 16; i++) { await page.waitForTimeout(90); const q = await st(page); runMax = Math.max(runMax, q.speed); runTier = q.speedTier ?? runTier }
  await page.keyboard.up('w')
  await page.keyboard.up('Shift')
  await page.waitForTimeout(250)
  samples.desktop.run = { walkMax, runMax, runTier }
  check('keys.shiftRunsFaster', runMax > walkMax * 1.4 && runMax > 3.5 && walkMax < 3.6, JSON.stringify(samples.desktop.run))

  // ---- Space jump
  await page.keyboard.press('r')
  await waitFor(page, async () => Math.abs((await st(page)).s) < 2, 30000)
  await page.waitForTimeout(300)
  const j0 = await st(page)
  await page.keyboard.press('Space')
  let jumped = false
  let airSeen = false
  for (let i = 0; i < 20; i++) { await page.waitForTimeout(50); const q = await st(page); if (q.jumpCount > j0.jumpCount) jumped = true; if (!q.grounded) airSeen = true; if (jumped && airSeen) break }
  const landedAfterJump = await waitFor(page, async () => (await st(page)).grounded === true, 5000)
  const j1 = await st(page)
  samples.desktop.jump = { jump0: j0.jumpCount, jump1: j1.jumpCount, airSeen, landedAfterJump, groundedAfter: j1.grounded, landingCount: j1.landingCount }
  check('keys.spaceJumps', jumped && airSeen && landedAfterJump && j1.grounded === true, JSON.stringify(samples.desktop.jump))

  // ---- arrows: left/right turn, up walks
  const yA = (await st(page)).yaw
  await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(500); await page.keyboard.up('ArrowLeft')
  const yB = (await st(page)).yaw
  samples.desktop.arrows = { yawA: yA, yawB: yB, delta: yB - yA }
  check('keys.arrowLeftTurns', Math.abs(yB - yA) > 0.2, JSON.stringify(samples.desktop.arrows))
  const sArrow0 = (await st(page)).s
  await page.keyboard.down('ArrowUp'); await page.waitForTimeout(600); await page.keyboard.up('ArrowUp')
  const sArrow1 = (await st(page)).s
  check('keys.arrowUpWalks', Math.abs(sArrow1 - sArrow0) > 0.3, JSON.stringify({ before: sArrow0, after: sArrow1 }))

  // ---- C / V view switch
  await page.keyboard.press('c')
  await page.waitForTimeout(350)
  let v = await page.evaluate(() => ({ mode: window.__openworld.state().cameraMode, d: document.getElementById('hike-root').dataset.hikeView, h: window.__openworld.hike().view }))
  check('keys.cTogglesThirdPerson', v.mode === 'third' && v.d === 'third' && v.h === 'third', JSON.stringify(v))
  await shot(page, '05-hike-third-person.png')
  await page.keyboard.press('c'); await page.waitForTimeout(300)
  v = await page.evaluate(() => ({ mode: window.__openworld.state().cameraMode, d: document.getElementById('hike-root').dataset.hikeView }))
  check('keys.cTogglesBackFirstPerson', v.mode === 'first' && v.d === 'first', JSON.stringify(v))
  await page.keyboard.press('v'); await page.waitForTimeout(300)
  const vv = await page.evaluate(() => window.__openworld.state().cameraMode)
  check('keys.vAlsoTogglesView', vv === 'third', vv)
  await page.keyboard.press('v'); await page.waitForTimeout(250)

  // ---- R reset to start
  await page.keyboard.down('w'); await page.waitForTimeout(800); await page.keyboard.up('w')
  await page.waitForTimeout(200)
  const beforeR = (await st(page)).s
  await page.keyboard.press('r')
  const resetOk = await waitFor(page, async () => { const q = await st(page); return Math.abs(q.s) < 2 && q.grounded === true }, 30000)
  const afterR = await st(page)
  samples.desktop.reset = { beforeR, afterR: afterR.s, resetOk }
  check('keys.rResetsToStart', resetOk && Math.abs(afterR.s) < 2 && Math.abs(beforeR) > 0.3, JSON.stringify(samples.desktop.reset))

  // ---- Escape → pause menu (native pointer lock: Esc releases lock → app pauses)
  await page.keyboard.press('Escape')
  const pausedOk = await waitFor(page, async () => (await st(page)).screen === 'paused', 5000)
  await page.waitForTimeout(350)
  const pause = await page.evaluate(() => ({
    screen: window.__openworld.state().screen,
    menu: document.getElementById('hike-root').dataset.hikeMenu,
    locked: !!document.pointerLockElement,
    menuVisible: document.getElementById('hike-pause').getClientRects().length > 0,
    fov: document.getElementById('hike-fov').value,
    sens: document.getElementById('hike-sensitivity').value,
    bob: document.getElementById('hike-headbob').checked,
    options: document.getElementById('hike-stop-select').options.length,
    hud: document.getElementById('hike-root').dataset.hikeHud,
    pauseTitle: document.getElementById('hike-pause').innerText.slice(0, 80),
  }))
  samples.desktop.pause = pause
  check('pause.escOpensHikeMenu', pausedOk && pause.screen === 'paused' && pause.menu === '1' && pause.menuVisible === true && pause.locked === false, JSON.stringify(pause))
  check('pause.controlsMatchSettings', pause.fov === '68' && pause.sens === '1' && pause.bob === true && pause.options === 27, JSON.stringify({ fov: pause.fov, sens: pause.sens, bob: pause.bob, options: pause.options }))
  await shot(page, '06-hike-pause-menu.png')

  // ---- FOV slider → camera + shared settings store
  await page.evaluate(() => { const el = document.getElementById('hike-fov'); el.value = '80'; el.dispatchEvent(new Event('input', { bubbles: true })) })
  await page.waitForTimeout(350)
  const fovAfter = await page.evaluate(() => ({
    hike: window.__openworld.hike().fovDeg,
    camera: window.__openworldApp.camera.fov,
    settings: window.__openworld.settings().settings.fov,
    stored: JSON.parse(localStorage.getItem('shuyou-ts.settings.v1') || '{}').fov,
    data: document.getElementById('hike-root').dataset.hikeFov,
    out: document.getElementById('hike-fov-out').textContent,
  }))
  samples.desktop.fov = fovAfter
  check('settings.fovSliderLive', fovAfter.hike === 80 && Math.abs(fovAfter.camera - (80 * Math.PI / 180)) < 0.01 && Math.abs(fovAfter.settings - (80 * Math.PI / 180)) < 0.01 && Math.abs(fovAfter.stored - (80 * Math.PI / 180)) < 0.01 && fovAfter.data === '80' && fovAfter.out === '80°', JSON.stringify(fovAfter))

  // ---- sensitivity slider → input sensitivity + shared settings store
  await page.evaluate(() => { const el = document.getElementById('hike-sensitivity'); el.value = '1.5'; el.dispatchEvent(new Event('input', { bubbles: true })) })
  await page.waitForTimeout(350)
  const sensAfter = await page.evaluate(() => ({
    hike: window.__openworld.hike().sensitivity,
    input: window.__openworldApp.input.sensitivity,
    settings: window.__openworld.settings().settings.sensitivity,
    stored: JSON.parse(localStorage.getItem('shuyou-ts.settings.v1') || '{}').sensitivity,
    data: document.getElementById('hike-root').dataset.hikeSensitivity,
    out: document.getElementById('hike-sensitivity-out').textContent,
  }))
  samples.desktop.sensitivity = sensAfter
  check('settings.sensitivitySliderLive', Math.abs(sensAfter.settings - 1.5) < 1e-6 && Math.abs(sensAfter.input - 0.0022 * 1.5) < 1e-6 && Math.abs(sensAfter.stored - 1.5) < 1e-6 && sensAfter.data === '1.50' && sensAfter.out === '1.50×', JSON.stringify(sensAfter))

  // ---- head-bob toggle → persisted pref (localStorage hike prefs), applied in app frame
  await page.locator('#hike-headbob').uncheck()
  await page.waitForTimeout(250)
  const bobOffPrefs = await page.evaluate(() => ({ hike: window.__openworld.hike().headBob, data: document.getElementById('hike-root').dataset.hikeBob, prefs: JSON.parse(localStorage.getItem('shuyou-ts.hike.v1') || '{}'), out: document.getElementById('hike-headbob-out').textContent }))
  samples.desktop.headBobPrefs = bobOffPrefs
  check('settings.headbobTogglePersists', bobOffPrefs.hike === false && bobOffPrefs.data === '0' && bobOffPrefs.prefs.headBob === false && bobOffPrefs.out === '关', JSON.stringify(bobOffPrefs))

  // ---- resume via Esc (pointer lock again)
  await page.keyboard.press('Escape')
  await waitFor(page, async () => (await st(page)).screen === 'playing', 5000)
  await page.waitForTimeout(400)
  const resumed = await page.evaluate(() => ({ screen: window.__openworld.state().screen, locked: window.__openworld.state().locked, look: window.__openworld.hike().locked }))
  check('pause.escapeResumesAndRelocks', resumed.screen === 'playing' && resumed.locked === true && resumed.look === true, JSON.stringify(resumed))

  // head-bob OFF while walking → zero camera bob
  await page.keyboard.down('w')
  let offMaxBob = 0
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(70)
    const q = await page.evaluate(() => ({ off: window.__openworld.hike().bobOffset, dy: window.__openworldApp.camera.position.y - (window.__openworld.state().y + 1.62) }))
    offMaxBob = Math.max(offMaxBob, Math.abs(q.off), Math.abs(q.dy))
  }
  await page.keyboard.up('w')
  await page.waitForTimeout(200)
  samples.desktop.bobOff = { offMaxBob }
  check('headbob.offMeansNoCameraOffset', offMaxBob < 0.001, 'maxAbs=' + offMaxBob.toFixed(5))

  // head-bob ON while walking → legacy amplitude applied
  await page.keyboard.press('Escape'); await waitFor(page, async () => (await st(page)).screen === 'paused', 5000)
  await page.waitForTimeout(250)
  await page.locator('#hike-headbob').check()
  await page.waitForTimeout(200)
  await pressEnterFromBody(page); await waitFor(page, async () => (await st(page)).screen === 'playing', 5000)
  await page.waitForTimeout(200)
  await page.keyboard.down('w')
  let onMaxBob = 0
  const bobPairs = []
  for (let i = 0; i < 14; i++) {
    await page.waitForTimeout(70)
    const q = await page.evaluate(() => ({ off: window.__openworld.hike().bobOffset, dy: window.__openworldApp.camera.position.y - (window.__openworld.state().y + 1.62), speed: window.__openworld.state().speed }))
    onMaxBob = Math.max(onMaxBob, Math.abs(q.off))
    bobPairs.push(q)
  }
  await page.keyboard.up('w'); await page.waitForTimeout(250)
  samples.desktop.bobOn = { onMaxBob, maxDy: Math.max(...bobPairs.map((p) => Math.abs(p.dy))), samples: bobPairs.slice(0, 5) }
  check('headbob.onMovesEyeWithLegacyAmplitude', onMaxBob > 0.0005 && onMaxBob <= 0.0551, 'maxAbs=' + onMaxBob.toFixed(5))

  // ---- Fullscreen (F): native if allowed, otherwise the same request/exit path via a stubbed Fullscreen API
  await page.keyboard.press('f')
  await page.waitForTimeout(700)
  let fsNative = await page.evaluate(() => !!document.fullscreenElement)
  let fsMode = 'native'
  if (!fsNative) {
    fsMode = 'stub'
    await page.evaluate(() => {
      window.__w35fs = { req: 0, exit: 0, elem: null }
      document.documentElement.requestFullscreen = function () { window.__w35fs.req++; window.__w35fs.elem = document.documentElement; document.dispatchEvent(new Event('fullscreenchange')); return Promise.resolve() }
      document.exitFullscreen = function () { window.__w35fs.exit++; window.__w35fs.elem = null; document.dispatchEvent(new Event('fullscreenchange')); return Promise.resolve() }
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, get() { return window.__w35fs.elem } })
    })
    await page.keyboard.press('f')
    await page.waitForTimeout(500)
    fsNative = await page.evaluate(() => !!window.__w35fs.elem)
  }
  const fsOn = await page.evaluate(() => ({ d: document.getElementById('hike-root').dataset.hikeFullscreen, label: Array.from(document.querySelectorAll('[data-hike-fullscreen-label]')).map((e) => e.textContent), elem: !!document.fullscreenElement }))
  samples.desktop.fullscreen = { mode: fsMode, on: fsOn }
  check('fullscreen.fEnters', fsOn.elem === true && fsOn.d === '1' && fsOn.label.some((t) => t.includes('退出全屏')), JSON.stringify(samples.desktop.fullscreen))
  await shot(page, '07-hike-fullscreen.png')
  await page.keyboard.press('f')
  await page.waitForTimeout(600)
  const fsOff = await page.evaluate(() => ({ d: document.getElementById('hike-root').dataset.hikeFullscreen, elem: !!document.fullscreenElement, exit: window.__w35fs ? window.__w35fs.exit : null }))
  check('fullscreen.fExits', fsOff.elem === false && fsOff.d === '0', JSON.stringify(fsOff))
  if (fsMode === 'stub') await page.reload({ waitUntil: 'domcontentloaded' }) // clear stub via reload; hash stays #/hike
  if (fsMode === 'stub') {
    await waitFor(page, async () => page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)), 240000)
    await waitFor(page, async () => page.evaluate(() => window.__openworld.hike().active === true), 5000)
    await page.waitForTimeout(300)
  }

  // after reload/normal: make sure we're in hike playing state for the rest
  let now = await page.evaluate(() => ({ screen: window.__openworld.state().screen, active: window.__openworld.hike().active }))
  if (!now.active) { await page.evaluate(() => { location.hash = '#/hike' }); await waitFor(page, async () => (await hk(page)).active === true, 5000) }
  if ((await st(page)).screen === 'title') { await pressEnterFromBody(page); await waitFor(page, async () => (await st(page)).screen === 'playing', 5000) }
  await page.waitForTimeout(300)

  // ---- station deep link via the pause-menu picker (hash → #/hike?stop=shibapan)
  if ((await st(page)).screen === 'playing') { await page.keyboard.press('Escape'); await waitFor(page, async () => (await st(page)).screen === 'paused', 5000) }
  await page.waitForTimeout(300)
  await page.selectOption('#hike-stop-select', 'shibapan')
  const arrivedShibapan = await waitFor(page, async () => {
    const q = await st(page); const h = await hk(page)
    return h.stopId === 'shibapan' && Math.abs(q.s - station('shibapan').s) < 3 && q.grounded === true
  }, 120000)
  await page.waitForTimeout(350)
  const sp = await page.evaluate(() => ({ state: window.__openworld.state(), hike: window.__openworld.hike(), hash: location.hash, name: document.getElementById('hike-now-name').textContent, kicker: document.getElementById('hike-now-kicker').textContent }))
  samples.desktop.stopPicker = { s: sp.state.s, stopId: sp.hike.stopId, hash: sp.hash, name: sp.name, screen: sp.state.screen }
  check('deepLink.pickerJumpsToShibapan', arrivedShibapan && sp.hike.stopId === 'shibapan' && Math.abs(sp.state.s - station('shibapan').s) < 3 && sp.hash.includes('stop=shibapan') && sp.name === '十八盘', JSON.stringify(samples.desktop.stopPicker))
  check('deepLink.arrivedGroundedNoFall', sp.state.grounded === true && sp.state.fallRespawns === 0 && sp.state.screen === 'playing', JSON.stringify({ grounded: sp.state.grounded, fall: sp.state.fallRespawns, screen: sp.state.screen }))
  await shot(page, '08-hike-shibapan.png')

  // ---- hashchange to another stop while in hike mode (no reload)
  const beforeNavS = sp.state.s
  await page.evaluate(() => { location.hash = '#/hike?stop=nantianmen' })
  const arrivedNantianmen = await waitFor(page, async () => { const q = await st(page); const h = await hk(page); return h.stopId === 'nantianmen' && Math.abs(q.s - station('nantianmen').s) < 3 && q.grounded === true }, 120000)
  await page.waitForTimeout(300)
  const nt = await page.evaluate(() => ({ s: window.__openworld.state().s, stopId: window.__openworld.hike().stopId, name: document.getElementById('hike-now-name').textContent, screen: window.__openworld.state().screen }))
  samples.desktop.hashStop = { beforeNavS, ...nt }
  check('deepLink.hashchangeJumpsToNantianmen', arrivedNantianmen && nt.stopId === 'nantianmen' && Math.abs(nt.s - station('nantianmen').s) < 3 && nt.name === '南天门', JSON.stringify(samples.desktop.hashStop))

  // invalid stop → notice, no teleport
  const sBeforeBad = (await st(page)).s
  await page.evaluate(() => { location.hash = '#/hike?stop=no-such-station' })
  await page.waitForTimeout(600)
  const bad = await page.evaluate(() => ({ s: window.__openworld.state().s, route: window.__openworld.hike().route, toast: document.getElementById('hike-toast').textContent, screen: window.__openworld.state().screen }))
  samples.desktop.invalidStop = { sBeforeBad, ...bad }
  check('deepLink.invalidStopShowsNoticeNoTeleport', bad.route.invalidStop === 'no-such-station' && bad.toast.includes('未找到站点') && Math.abs(bad.s - sBeforeBad) < 1 && bad.screen === 'playing', JSON.stringify(samples.desktop.invalidStop))

  // legacy area alias + ?s= corridor link
  await page.evaluate(() => { location.hash = '#/hike?area=street' })
  const areaOk = await waitFor(page, async () => { const q = await st(page); const h = await hk(page); return h.stopId === 'guandimiao' && Math.abs(q.s - station('guandimiao').s) < 3 && q.grounded === true }, 120000)
  check('deepLink.legacyAreaAlias', areaOk, JSON.stringify(await page.evaluate(() => ({ s: window.__openworld.state().s, stopId: window.__openworld.hike().stopId, source: window.__openworld.hike().route && window.__openworld.hike().route.source }))))
  await page.evaluate(() => { location.hash = '#/hike?s=8090' })
  const sOk = await waitFor(page, async () => { const q = await st(page); const h = await hk(page); return Math.abs(q.s - 8090) < 3 && q.grounded === true }, 120000)
  const sLink = await page.evaluate(() => ({ s: window.__openworld.state().s, source: window.__openworld.hike().route && window.__openworld.hike().route.source, sMeters: window.__openworld.hike().route && window.__openworld.hike().route.sMeters }))
  check('deepLink.legacySLink', sOk && sLink.source === 's' && Math.abs(sLink.sMeters - 8090) < 0.01, JSON.stringify(sLink))

  // ---- leave hike via hash → normal openworld HUD comes back, same world/player
  const leaveBefore = await st(page)
  await page.evaluate(() => { location.hash = '#/' })
  await waitFor(page, async () => page.evaluate(() => window.__openworld.hike().active === false), 5000)
  await page.waitForTimeout(400)
  const left = await page.evaluate(() => ({ state: window.__openworld.state(), bodyHike: document.body.classList.contains('hike-mode'), hikeRootVisible: document.getElementById('hike-root').getClientRects().length > 0, hudRootVisible: getComputedStyle(document.getElementById('hud-root')).display !== 'none' && document.getElementById('hud-root').getClientRects().length > 0 }))
  samples.desktop.leave = { sBefore: leaveBefore.s, sAfter: left.state.s, screen: left.state.screen }
  check('hash.leaveRestoresNormalHud', left.bodyHike === false && left.hikeRootVisible === false && left.hudRootVisible === true && left.state.screen === 'playing' && Math.abs(left.state.s - leaveBefore.s) < 1, JSON.stringify(samples.desktop.leave))
  await shot(page, '09-back-to-normal.png')

  // re-enter hike from normal playing (no intro: already started)
  await page.evaluate(() => { location.hash = '#/hike' })
  await waitFor(page, async () => (await hk(page)).active === true, 5000)
  await page.waitForTimeout(400)
  const reenter = await page.evaluate(() => ({ screen: window.__openworld.state().screen, started: window.__openworld.hike().started, introVisible: document.getElementById('hike-intro').getClientRects().length > 0, topVisible: document.getElementById('hike-top').getClientRects().length > 0, s: window.__openworld.state().s, hudRootVisible: getComputedStyle(document.getElementById('hud-root')).display !== 'none' }))
  check('hash.reenterWhilePlayingResumesHikeHud', reenter.screen === 'playing' && reenter.started === true && reenter.introVisible === false && reenter.topVisible === true && reenter.hudRootVisible === false, JSON.stringify(reenter))

  // ---- same save: pause in hike persists to the same localStorage save; reload normal sees it
  await page.keyboard.press('Escape')
  await waitFor(page, async () => (await st(page)).screen === 'paused', 5000)
  await page.waitForTimeout(500)
  const saveRead = await page.evaluate(() => {
    const raw = localStorage.getItem('shuyou-ts.save.v1')
    const env = raw ? JSON.parse(raw) : null
    return { has: !!raw, saveVersion: env && env.saveVersion, s: env && env.state && env.state.s, routeId: env && env.state && env.state.routeId, savedReason: env && env.reason, stateS: window.__openworld.state().s }
  })
  samples.desktop.save = saveRead
  check('save.hikePauseWritesSameAutoSlot', saveRead.has && saveRead.saveVersion === 2 && saveRead.routeId === 'full' && Math.abs(saveRead.s - saveRead.stateS) < 5, JSON.stringify(saveRead))

  await pressEnterFromBody(page)
  await waitFor(page, async () => (await st(page)).screen === 'playing', 5000)
  await page.waitForTimeout(300)

  // reload into the normal (non-hike) app: shared settings survive, save slot is the same, world is the same
  await page.goto(BASE + '/?quality=standard&hikee2e=same-' + Date.now() + EXTRA_QS, { waitUntil: 'domcontentloaded' })
  await waitFor(page, async () => page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)), 240000)
  await page.waitForTimeout(400)
  const same = await page.evaluate(() => {
    const s = window.__openworld.settings()
    const env = JSON.parse(localStorage.getItem('shuyou-ts.save.v1') || 'null')
    return { hikeActive: window.__openworld.hike().active, zone: window.__openworld.state().zone, fov: s.settings.fov, sensitivity: s.settings.sensitivity, saveS: env && env.state && env.state.s, screen: window.__openworld.state().screen, hash: location.hash }
  })
  samples.desktop.sameWorldSaveSettings = same
  check('same.reloadNormalSeesHikeSettings', same.hikeActive === false && same.zone === 'full' && Math.abs(same.fov - (80 * Math.PI / 180)) < 0.01 && Math.abs(same.sensitivity - 1.5) < 1e-6, JSON.stringify(same))
  check('same.saveSlotShared', same.saveS != null && Math.abs(same.saveS - saveRead.s) < 5, 'saved=' + same.saveS + ' hikeSaved=' + saveRead.s)

  // Overview-cine compatibility (W34): the permanent button exists in hike mode and auto-overview stays off at boot.
  await page.evaluate(() => { location.hash = '#/hike' })
  await waitFor(page, async () => (await hk(page)).active === true, 5000)
  await page.waitForTimeout(500)
  const fab = await page.evaluate(() => { const f = document.getElementById('overview-cine-fab'); if (!f) return null; const r = f.getBoundingClientRect(); return { visible: r.width > 0 && r.height > 0, z: getComputedStyle(f).zIndex, overview: window.__openworld.overviewCine ? window.__openworld.overviewCine().active : null } })
  samples.desktop.overviewFab = fab
  if (fab) check('overview.fabAvailableInHike', fab.visible === true, JSON.stringify(fab))
  apiErrors = await page.evaluate(() => window.__openworld.errors())
  await ctx.close()

  // ---------------------------------------------------------------------------------------
  // Legacy 4174 (latest user feedback): site restored, its OWN 「键盘徒步」 entry (header + footer)
  // navigates internally to 4174/#/hike → the legacy HikePage. The legacy header also carries the
  // single 「进入数游泰山游览 ↗」 new-window entry to the 4180 openworld.
  // ---------------------------------------------------------------------------------------
  const lctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const lp = await makePage(lctx, 'legacy')
  await lp.goto(LEGACY_BASE + '/', { waitUntil: 'domcontentloaded' })
  const legacyHomeOk = await waitFor(lp, async () => (await lp.locator('.main-nav__link').count()) >= 6, 30000)
  await lp.waitForTimeout(500)
  const legacyHome = await lp.evaluate(() => ({
    title: document.title,
    url: location.href,
    nav: Array.from(document.querySelectorAll('.main-nav__link')).map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim()),
    h1: (document.querySelector('h1')?.textContent || '').trim(),
    hasRoot: !!document.getElementById('root'),
    hasOpenworldBoot: !!document.getElementById('app') || !!document.getElementById('hike-root'),
    owEntry: (() => { const a = document.querySelector('[data-entry="openworld"]'); return a ? { href: a.getAttribute('href'), hrefResolved: a.href, target: a.getAttribute('target'), text: (a.textContent || '').replace(/\s+/g, ' ').trim() } : null })(),
  }))
  samples.legacyHome = legacyHome
  check('legacy.homeRestored4174', legacyHomeOk && legacyHome.url === LEGACY_BASE + '/' && legacyHome.title.includes('三维漫游登泰山') && legacyHome.hasRoot === true && legacyHome.hasOpenworldBoot === false && legacyHome.h1.includes('数游泰山'), JSON.stringify({ title: legacyHome.title, url: legacyHome.url, hasRoot: legacyHome.hasRoot, hasOpenworldBoot: legacyHome.hasOpenworldBoot }))
  check('legacy.allSixNavEntries', legacyHome.nav.length === 6 && ['全景', '红门朝圣', '键盘徒步', '全山路线', '景点志', '影像志'].every((n) => legacyHome.nav.some((t) => t.includes(n))), JSON.stringify(legacyHome.nav))
  check('legacy.openworldEntryLinkOnLegacyHeader', !!legacyHome.owEntry && legacyHome.owEntry.href === BASE + '/' && legacyHome.owEntry.target === '_blank' && legacyHome.owEntry.text.includes('数游泰山'), JSON.stringify(legacyHome.owEntry))
  await shot(lp, '13-legacy-home-restored.png')

  // header 「键盘徒步」 → legacy site's OWN hike page (4174/#/hike), same tab.
  const headerHike = lp.locator('.main-nav__link', { hasText: '键盘徒步' })
  check('legacy.headerHikeButtonCount', (await headerHike.count()) === 1, 'count=' + (await headerHike.count()))
  await headerHike.first().click()
  const ownHikeNav = await waitFor(lp, async () => lp.url() === LEGACY_BASE + '/#/hike', 15000)
  const ownHikeRendered = ownHikeNav && await waitFor(lp, async () => lp.evaluate(() => !!document.querySelector('.hike-page, [data-hike-mode], .hike-intro')), 90000)
  // Wait for the legacy hike's own boot to finish (data-hike-ready=1) before leaving — navigating away
  // mid-boot would abort its GLTF fetches and log a legacy-only console error.
  const ownHikeReady = ownHikeRendered && await waitFor(lp, async () => lp.evaluate(() => document.querySelector('[data-hike-mode]')?.getAttribute('data-hike-ready') === '1'), 120000)
  await lp.waitForTimeout(500)
  const ownHike = await lp.evaluate(() => ({ href: location.href, title: document.title, mode: document.querySelector('[data-hike-mode]')?.getAttribute('data-hike-mode') || null, ready: document.querySelector('[data-hike-mode]')?.getAttribute('data-hike-ready') || null, hasHikePage: !!document.querySelector('.hike-page'), intro: !!document.querySelector('.hike-intro'), hasOpenworld: typeof window.__openworld !== 'undefined', bodyHikeImmersive: document.body.classList.contains('hike-immersive') }))
  samples.legacyOwnHike = ownHike
  check('legacy.headerHikeOpensLegacyOwnHike', ownHikeNav && ownHikeRendered && ownHikeReady === true && ownHike.ready === '1' && ownHike.href === LEGACY_BASE + '/#/hike' && ownHike.hasHikePage === true && ownHike.hasOpenworld === false, JSON.stringify(ownHike))
  await shot(lp, '14-legacy-own-hike-restored.png')

  // footer 「键盘徒步」 → same legacy-owned hike route (same-tab navigate('/hike'))
  await lp.goto(LEGACY_BASE + '/', { waitUntil: 'domcontentloaded' })
  await waitFor(lp, async () => (await lp.locator('.main-nav__link').count()) >= 6, 30000)
  await lp.waitForTimeout(300)
  const footerHike = lp.locator('footer button', { hasText: '键盘徒步' })
  const footerCount = await footerHike.count()
  samples.legacyFooterHikeCount = footerCount
  check('legacy.footerHikeButtonPresent', footerCount >= 1, 'count=' + footerCount)
  if (footerCount >= 1) {
    await footerHike.first().click()
    const footerNav = await waitFor(lp, async () => lp.url() === LEGACY_BASE + '/#/hike', 15000)
    const footerRendered = footerNav && await waitFor(lp, async () => lp.evaluate(() => !!document.querySelector('.hike-page, [data-hike-mode]')), 90000)
    const footerReady = footerRendered && await waitFor(lp, async () => lp.evaluate(() => document.querySelector('[data-hike-mode]')?.getAttribute('data-hike-ready') === '1'), 120000)
    await lp.waitForTimeout(300)
    const afterFooter = await lp.evaluate(() => ({ href: location.href, hasHikePage: !!document.querySelector('.hike-page'), ready: document.querySelector('[data-hike-mode]')?.getAttribute('data-hike-ready') || null, hasOpenworld: typeof window.__openworld !== 'undefined' }))
    samples.legacyFooterToHike = afterFooter
    check('legacy.footerHikeOpensLegacyOwnHike', footerNav && footerRendered && footerReady === true && afterFooter.ready === '1' && afterFooter.href === LEGACY_BASE + '/#/hike' && afterFooter.hasHikePage === true && afterFooter.hasOpenworld === false, JSON.stringify(afterFooter))
  }
  await lctx.close()

  // ---------------------------------------------------------------------------------------
  // MOBILE / TOUCH context
  // ---------------------------------------------------------------------------------------
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  const mp = await makePage(mctx, 'mobile')
  await bootHike(mp, '#/hike?stop=daimiao', 'mobile')
  await waitFor(mp, async () => Math.abs((await st(mp)).s) < 3 && (await st(mp)).grounded === true, 60000)
  const mBoot = await mp.evaluate(() => ({ active: window.__openworld.hike().active, stopId: window.__openworld.hike().stopId, touchDisplayAtIntro: getComputedStyle(document.getElementById('hike-touch')).display, introVisible: document.getElementById('hike-intro').getClientRects().length > 0, coarse: matchMedia('(pointer: coarse)').matches }))
  samples.mobile.boot = mBoot
  check('mobile.introShownBeforeStart', mBoot.active && mBoot.stopId === 'daimiao' && mBoot.introVisible === true && mBoot.touchDisplayAtIntro === 'none' && mBoot.coarse === true, JSON.stringify(mBoot))
  await shot(mp, '10-mobile-intro.png')

  await mp.tap('#hike-start-btn')
  await waitFor(mp, async () => (await st(mp)).screen === 'playing', 5000)
  await mp.waitForTimeout(500)
  const mState = await mp.evaluate(() => ({ locked: window.__openworld.state().locked, screen: window.__openworld.state().screen, touchDisplay: getComputedStyle(document.getElementById('hike-touch')).display, hints: getComputedStyle(document.querySelector('.hike-hints')).display }))
  check('mobile.tapStartEntersPlaying', mState.screen === 'playing' && mState.touchDisplay !== 'none' && mState.hints === 'none', JSON.stringify(mState))
  await shot(mp, '11-mobile-playing.png')

  // joystick: synthetic pointer → W/S/A/D keys → real fixed-tick movement (no pointer lock on touch)
  const stickBox = await mp.locator('#hike-stick').boundingBox()
  const cx = Math.round(stickBox.x + stickBox.width / 2)
  const cy = Math.round(stickBox.y + stickBox.height / 2)
  const sBeforeStick = (await st(mp)).s
  await mp.locator('#hike-stick').dispatchEvent('pointerdown', { pointerId: 31, pointerType: 'touch', isPrimary: true, clientX: cx, clientY: cy, button: 0, buttons: 1, bubbles: true })
  await mp.locator('#hike-stick').dispatchEvent('pointermove', { pointerId: 31, pointerType: 'touch', isPrimary: true, clientX: cx, clientY: cy - 34, button: 0, buttons: 1, bubbles: true })
  await mp.waitForTimeout(900)
  const stickHeld = await mp.evaluate(() => ({ s: window.__openworld.state().s, speed: window.__openworld.state().speed, touch: window.__openworld.hike().touch, active: document.getElementById('hike-stick').classList.contains('is-active') }))
  await mp.locator('#hike-stick').dispatchEvent('pointerup', { pointerId: 31, pointerType: 'touch', isPrimary: true, clientX: cx, clientY: cy - 34, button: 0, buttons: 0, bubbles: true })
  await mp.waitForTimeout(500)
  const stickAfter = await mp.evaluate(() => ({ speed: window.__openworld.state().speed, touch: window.__openworld.hike().touch }))
  samples.mobile.stick = { sBeforeStick, held: stickHeld, after: stickAfter }
  check('mobile.joystickWalks', stickHeld.s - sBeforeStick > 0.3 && stickHeld.touch.stickActive === true && stickAfter.touch.stickActive === false, JSON.stringify(samples.mobile.stick))

  // touch drag look
  const mYaw0 = (await st(mp)).yaw
  await mp.locator('#hike-look-layer').dispatchEvent('pointerdown', { pointerId: 32, pointerType: 'touch', isPrimary: true, clientX: 220, clientY: 380, button: 0, buttons: 1, bubbles: true })
  await mp.locator('#hike-look-layer').dispatchEvent('pointermove', { pointerId: 32, pointerType: 'touch', isPrimary: true, clientX: 160, clientY: 380, button: 0, buttons: 1, bubbles: true })
  await mp.locator('#hike-look-layer').dispatchEvent('pointerup', { pointerId: 32, pointerType: 'touch', isPrimary: true, clientX: 160, clientY: 380, button: 0, buttons: 0, bubbles: true })
  await mp.waitForTimeout(300)
  const mYaw1 = (await st(mp)).yaw
  samples.mobile.dragLook = { yaw0: mYaw0, yaw1: mYaw1, delta: mYaw1 - mYaw0 }
  check('mobile.touchDragLookChangesYaw', Math.abs(mYaw1 - mYaw0) > 0.05, JSON.stringify(samples.mobile.dragLook))

  // touch buttons: jump / view / run / pause
  const jBefore = (await st(mp)).jumpCount
  await mp.locator('#hike-touch [data-hike-action="jump"]').tap()
  await mp.waitForTimeout(250)
  const jAfter = await st(mp)
  check('mobile.jumpButtonJumps', jAfter.jumpCount > jBefore || jAfter.grounded === false, JSON.stringify({ before: jBefore, after: jAfter.jumpCount, grounded: jAfter.grounded }))
  await mp.waitForTimeout(700)
  await mp.locator('#hike-touch [data-hike-action="view"]').tap()
  await mp.waitForTimeout(250)
  check('mobile.viewButtonTogglesThirdPerson', (await st(mp)).cameraMode === 'third', (await st(mp)).cameraMode)
  await mp.locator('#hike-touch [data-hike-action="view"]').tap(); await mp.waitForTimeout(200)
  await mp.locator('#hike-run-btn').tap(); await mp.waitForTimeout(200)
  const runLock = await mp.evaluate(() => ({ pressed: document.getElementById('hike-run-btn').getAttribute('aria-pressed'), touch: window.__openworld.hike().touch }))
  check('mobile.runButtonTogglesRun', runLock.pressed === 'true' && runLock.touch.runLock === true, JSON.stringify(runLock))
  await mp.locator('#hike-run-btn').tap(); await mp.waitForTimeout(200)
  await mp.locator('#hike-touch [data-hike-action="pause"]').tap()
  await mp.waitForTimeout(400)
  const mPause = await mp.evaluate(() => ({ screen: window.__openworld.state().screen, menu: document.getElementById('hike-root').dataset.hikeMenu, visible: document.getElementById('hike-pause').getClientRects().length > 0 }))
  check('mobile.pauseButtonOpensMenu', mPause.screen === 'paused' && mPause.menu === '1' && mPause.visible === true, JSON.stringify(mPause))
  await shot(mp, '12-mobile-pause.png')
  await mp.locator('#hike-pause .hike-pause__resume').tap()
  await waitFor(mp, async () => (await st(mp)).screen === 'playing', 5000)
  check('mobile.resumeButtonResumes', (await st(mp)).screen === 'playing', (await st(mp)).screen)
  apiErrors = apiErrors.concat((await mp.evaluate(() => window.__openworld.errors())).map((e) => 'mobile: ' + e))
  await mctx.close()

  // ---------------------------------------------------------------------------------------
  // aggregate
  // ---------------------------------------------------------------------------------------
  check('global.noConsoleErrors', allConsoleErrors.length === 0, JSON.stringify(allConsoleErrors.slice(0, 4)))
  check('global.noPageErrors', allPageErrors.length === 0, JSON.stringify(allPageErrors.slice(0, 4)))
  check('global.noApiErrors', apiErrors.length === 0, JSON.stringify(apiErrors.slice(0, 3)))
} catch (error) {
  failed = true
  check('fatal', false, error && error.stack ? error.stack : String(error))
  console.error(error)
} finally {
  const passed = checks.filter((c) => c.ok).length
  const report = {
    schemaVersion: 'pano-hike-merge-e2e-1',
    task: 'W35 task-152',
    generatedAt: new Date().toISOString(),
    base: BASE,
    legacyBase: LEGACY_BASE,
    world: WORLD_META,
    passed,
    failed: checks.filter((c) => !c.ok).length,
    verdict: !failed && passed === checks.length ? 'PASS' : 'FAIL',
    checks,
    samples,
    shots,
    consoleErrors: allConsoleErrors,
    pageErrors: allPageErrors,
  }
  writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
  console.log('\nW35-HIKE-MERGE-E2E: ' + report.verdict + ' ' + passed + '/' + checks.length + ' → ' + OUT)
  if (browser) await browser.close().catch(() => {})
  process.exit(report.verdict === 'PASS' ? 0 : 1)
}
