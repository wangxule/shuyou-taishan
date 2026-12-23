/**
 * F PWA e2e (task-85) — real production build, real service worker, real Chrome.
 *
 * Self-contained: serves dist/ from an ephemeral localhost port (no dev server needed)
 * and exercises:
 *   manifest link + SW registration → precached build-versioned shell cache
 *   → offline chapter download (street, then stairs) → offline reload → offline play
 *   → update notification (waiting SW) → 立即更新 → new shell cache + old one removed
 *     while world-hash-keyed chapter caches survive → delete / clear.
 *
 * Usage: npm run build && node tests/pwa-e2e.mjs
 * Env: PLAYWRIGHT_MODULE / PLAYWRIGHT_CHROMIUM override (same defaults as other e2e).
 * Writes evidence/f-pwa-e2e.json (+ screenshots under evidence/). No Git.
 */
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DIST = resolve(ROOT, 'dist')
const EVIDENCE = resolve(ROOT, 'evidence')
const OUT = process.env.F_PWA_E2E_OUT || join(EVIDENCE, 'f-pwa-e2e.json')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.ico': 'image/x-icon',
}

const checks = []
const samples = {}
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 600) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 240) : ''))
  return !!ok
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/* --------------------------------------------------------------- static server */

let swOverride = null
const requestLog = []
function startServer() {
  return new Promise((resolvePromise, reject) => {
    const server = createServer((req, res) => {
      try {
        const u = new URL(req.url, 'http://127.0.0.1')
        let pathname = decodeURIComponent(u.pathname)
        requestLog.push({ path: pathname, range: req.headers.range || null })
        if (pathname === '/' || pathname === '') pathname = '/index.html'
        let body, contentType, status = 200
        if (pathname === '/sw.js') {
          body = Buffer.from(swOverride ?? readFileSync(join(DIST, 'sw.js')))
          contentType = MIME['.js']
        } else {
          const file = resolve(DIST, '.' + pathname)
          if (!file.startsWith(DIST + sep)) { res.writeHead(403); res.end('forbidden'); return }
          if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end('not found: ' + pathname); return }
          body = readFileSync(file)
          contentType = MIME[extname(file).toLowerCase()] || 'application/octet-stream'
        }
        const headers = {
          'Content-Type': contentType,
          'Cache-Control': 'no-store',
          'Accept-Ranges': 'bytes',
        }
        if (req.method === 'HEAD') { res.writeHead(status, { ...headers, 'Content-Length': body.length }); res.end(); return }
        const range = req.headers.range
        if (range && body) {
          const m = /^bytes=(\d+)-(\d*)$/.exec(range)
          if (m) {
            const start = Number(m[1])
            const end = m[2] ? Math.min(Number(m[2]), body.length - 1) : body.length - 1
            if (start <= end && start < body.length) {
              res.writeHead(206, { ...headers, 'Content-Range': 'bytes ' + start + '-' + end + '/' + body.length, 'Content-Length': end - start + 1 })
              res.end(body.subarray(start, end + 1)); return
            }
          }
        }
        res.writeHead(status, { ...headers, 'Content-Length': body.length })
        res.end(body)
      } catch (error) {
        res.writeHead(500); res.end(String(error)); 
      }
    })
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => resolvePromise(server))
  })
}

/* ------------------------------------------------------------------- helpers */

async function waitStart(page, timeout = 120000) {
  await page.waitForFunction(() => {
    const s = document.getElementById('start-layer')
    return !!s && !s.classList.contains('is-hidden')
  }, null, { timeout, polling: 150 })
}
async function fatalText(page) {
  try { return await page.evaluate(() => document.getElementById('fatal-message')?.textContent || '') } catch { return '' }
}
async function openPwaPanel(page) {
  const startVisible = await page.evaluate(() => !document.getElementById('start-layer').classList.contains('is-hidden'))
  const pauseVisible = await page.evaluate(() => { const p = document.getElementById('pause-layer'); return !!p && !p.classList.contains('is-hidden') && !!document.getElementById('pwa-pause-btn') })
  if (startVisible) {
    await page.click('#pwa-start-btn')
  } else if (pauseVisible) {
    await page.click('#pwa-pause-btn')
  } else {
    // In-game the pointer is locked to the canvas. Releasing it (like Esc) pauses and hides
    // #hud-root; the pause menu carries the 离线章节 entry for that state.
    await page.evaluate(() => { if (document.pointerLockElement) document.exitPointerLock() }).catch(() => {})
    await page.waitForFunction(() => {
      const p = document.getElementById('pause-layer')
      return !!p && !p.classList.contains('is-hidden') && !!document.getElementById('pwa-pause-btn')
    }, null, { timeout: 5000 }).catch(() => {})
    if (await page.locator('#pwa-pause-btn').isVisible().catch(() => false)) await page.click('#pwa-pause-btn')
    else await page.click('#pwa-open-btn')
  }
  await page.waitForFunction(() => !document.getElementById('pwa-panel-layer').classList.contains('is-hidden'), null, { timeout: 5000 })
}

async function cacheKeys(page) { return await page.evaluate(() => caches.keys()) }
async function chapterCacheInfo(page, worldHash, chapter) {
  const name = 'shuyou-taishan:chapter:' + worldHash + ':' + chapter.id
  return await page.evaluate(async ({ name, urls }) => {
    const keys = await caches.keys()
    if (!keys.includes(name)) return { exists: false, count: 0, hits: 0 }
    const cache = await caches.open(name)
    const reqs = await cache.keys()
    let hits = 0
    for (const u of urls) {
      const target = new URL(u, document.baseURI).href
      if (await cache.match(target)) hits += 1
    }
    return { exists: true, count: reqs.length, hits }
  }, { name, urls: chapter.urls })
}

/* ----------------------------------------------------------------------- main */

let browser = null
let context = null
let page = null
let server = null
const consoleErrors = []
const pageErrors = []
const failedRequests = []
let exitCode = 1

try {
  mkdirSync(EVIDENCE, { recursive: true })
  if (!existsSync(join(DIST, 'pwa-build.json'))) throw new Error('dist/pwa-build.json missing — run: npm run build')
  const buildInfo = JSON.parse(readFileSync(join(DIST, 'pwa-build.json'), 'utf8'))
  const catalog = JSON.parse(readFileSync(join(DIST, 'pwa-chapters.json'), 'utf8'))
  const swText = readFileSync(join(DIST, 'sw.js'), 'utf8')
  const worldHash = buildInfo.worldHash
  const street = catalog.chapters.find((c) => c.id === 'street')
  const stairs = catalog.chapters.find((c) => c.id === 'stairs')
  const full = catalog.chapters.find((c) => c.id === 'full')
  samples.build = buildInfo
  samples.worldHash = worldHash

  check('build.swInjected', swText.includes("const BUILD_ID = '" + buildInfo.buildId + "'") && swText.includes("const WORLD_HASH = '" + worldHash + "'") && !swText.includes('__PWA_'), buildInfo.buildId + ' / ' + worldHash)
  check('build.catalogComplete', !!street && !!stairs && !!full && street.urls.length === street.files && stairs.urls.length === stairs.files, 'street ' + street?.files + 'f, stairs ' + stairs?.files + 'f, full ' + full?.files + 'f')

  server = await startServer()
  const port = server.address().port
  const base = 'http://127.0.0.1:' + port
  samples.base = base
  console.log('PWA e2e server: ' + base)

  const { chromium } = await import(PW)
  browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
  context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  page = await context.newPage()
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500)) })
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 800)))
  page.on('requestfailed', (req) => failedRequests.push({ url: req.url().slice(0, 300), err: req.failure()?.errorText || '' }))

  /* ---------------------------------------------------------- 1. boot + SW reg */

  const tGoto = Date.now()
  await page.goto(base + '/?zone=street&pwa_e2e=1', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await waitStart(page, 120000)
  samples.bootMs = Date.now() - tGoto
  check('boot.startScreen', true, samples.bootMs + ' ms')
  check('boot.fatalHidden', (await fatalText(page)) === '', 'fatal hidden')

  const manifest = await page.evaluate(() => {
    const link = document.querySelector('link[rel="manifest"]')
    return { href: link ? link.href : null, startBtn: !!document.getElementById('pwa-start-btn'), hudBtn: !!document.getElementById('pwa-open-btn'), themeColor: document.querySelector('meta[name="theme-color"]')?.getAttribute('content') || null }
  })
  check('ui.manifestLink', !!manifest.href && manifest.href.endsWith('/manifest.webmanifest'), manifest.href)
  check('ui.entries', manifest.startBtn && manifest.hudBtn, JSON.stringify(manifest))

  let controllerReady = false
  try {
    await page.waitForFunction(() => !!(navigator.serviceWorker && navigator.serviceWorker.controller), null, { timeout: 30000, polling: 150 })
    controllerReady = true
  } catch { /* reported below */ }
  const swState = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration()
    return { supported: 'serviceWorker' in navigator, controller: !!navigator.serviceWorker.controller, active: !!reg?.active, waiting: !!reg?.waiting, installing: !!reg?.installing }
  })
  samples.swState = swState
  check('sw.controller', controllerReady && swState.controller && swState.active, JSON.stringify(swState))
  check('sw.initialWaitingFalse', !swState.waiting && !swState.installing, JSON.stringify(swState))

  await sleep(300)
  const initialCaches = await page.evaluate(async (buildId) => {
    const keys = await caches.keys()
    const shell = 'shuyou-taishan:shell:' + buildId
    const exists = keys.includes(shell)
    let count = 0; let hasIndex = false; let hasWorld = false; let hasWasm = false; let hasCatalog = false
    if (exists) {
      const cache = await caches.open(shell)
      const reqs = await cache.keys()
      count = reqs.length
      hasIndex = reqs.some((r) => r.url.endsWith('/index.html'))
      hasWorld = reqs.some((r) => r.url.endsWith('/data/world.v2.json'))
      hasWasm = reqs.some((r) => /HavokPhysics.*\.wasm$/.test(r.url))
      hasCatalog = reqs.some((r) => r.url.endsWith('/pwa-chapters.json'))
    }
    return { keys, shell, exists, count, hasIndex, hasWorld, hasWasm, hasCatalog }
  }, buildInfo.buildId)
  samples.initialCaches = initialCaches
  check('sw.shellCache', initialCaches.exists && initialCaches.hasIndex && initialCaches.hasWorld && initialCaches.hasWasm && initialCaches.hasCatalog, JSON.stringify({ count: initialCaches.count, hasIndex: initialCaches.hasIndex, hasWorld: initialCaches.hasWorld, hasWasm: initialCaches.hasWasm, hasCatalog: initialCaches.hasCatalog }))
  check('sw.precacheCount', initialCaches.count === buildInfo.precacheCount, initialCaches.count + ' / ' + buildInfo.precacheCount)

  /* ------------------------------------------------------- 2. panel + chapter UI */

  await openPwaPanel(page)
  try {
    await page.waitForFunction(() => /缓存版本/.test(document.getElementById('pwa-panel-meta').textContent || ''), null, { timeout: 8000 })
  } catch { /* reported below */ }
  const panelMeta = await page.locator('#pwa-panel-meta').innerText()
  samples.panelMeta = panelMeta
  check('panel.metaVersion', panelMeta.includes('缓存版本 ' + buildInfo.buildId) && panelMeta.includes('数据版本 ' + worldHash), panelMeta)
  const rowIds = await page.evaluate(() => [...document.querySelectorAll('#pwa-chapters [data-pwa-chapter]')].map((e) => e.getAttribute('data-pwa-chapter')))
  check('panel.chapterRows', rowIds.join(',') === 'street,stairs,full' && (await page.locator('#pwa-chapters [data-pwa-chapter]').count()) === 3, rowIds.join(','))
  const states0 = await page.evaluate(() => [...document.querySelectorAll('#pwa-chapters [data-pwa-chapter]')].map((e) => e.getAttribute('data-pwa-state')))
  check('panel.initialIdle', states0.every((s) => s === 'idle'), states0.join(','))
  const summary0 = await page.locator('#pwa-chapters-summary').innerText()
  check('panel.initialSummary', summary0.includes('0/3'), summary0)
  await page.screenshot({ path: join(EVIDENCE, 'f-pwa-panel.png') })

  /* --------------------------------------------------------------- 3. street pack */

  const tDl = Date.now()
  await page.click('[data-pwa-chapter="street"] [data-pwa-action="download"]')
  let streetCached = false
  try {
    await page.waitForFunction(() => document.querySelector('[data-pwa-chapter="street"]')?.getAttribute('data-pwa-state') === 'cached', null, { timeout: 180000, polling: 200 })
    streetCached = true
  } catch { /* reported below */ }
  samples.streetDownloadMs = Date.now() - tDl
  check('chapter.streetCached', streetCached, samples.streetDownloadMs + ' ms')
  const streetInfo = await chapterCacheInfo(page, worldHash, street)
  samples.streetCache = streetInfo
  check('chapter.streetCacheHits', streetInfo.exists && streetInfo.count === street.files && streetInfo.hits === street.files, JSON.stringify(streetInfo) + ' files=' + street.files)
  const summary1 = await page.locator('#pwa-chapters-summary').innerText()
  check('chapter.summaryAfterStreet', summary1.includes('已缓存 1/3'), summary1)
  await page.screenshot({ path: join(EVIDENCE, 'f-pwa-panel-cached.png') })
  await page.click('#pwa-panel-close')
  await page.waitForFunction(() => document.getElementById('pwa-panel-layer').classList.contains('is-hidden'), null, { timeout: 3000 })

  /* --------------------------------------------------- 4. offline banner + reload */

  await context.setOffline(true)
  let offlineBanner = false
  try {
    await page.waitForFunction(() => !document.getElementById('pwa-offline-banner').classList.contains('is-hidden'), null, { timeout: 5000, polling: 100 })
    offlineBanner = true
  } catch { /* reported below */ }
  const banner1 = (await page.locator('#pwa-offline-text').innerText().catch(() => '')) || ''
  check('offline.bannerShown', offlineBanner && banner1.includes('离线模式') && banner1.includes('已缓存'), banner1)
  check('offline.navigatorOffline', (await page.evaluate(() => navigator.onLine)) === false, 'navigator.onLine=false')
  await page.screenshot({ path: join(EVIDENCE, 'f-pwa-offline-banner.png') })

  const errBeforeReload = consoleErrors.length
  const failBeforeReload = failedRequests.length
  const tOfflineReload = Date.now()
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 })
  let offlineBoot = true
  try { await waitStart(page, 120000) } catch (e) { offlineBoot = false }
  samples.offlineReloadMs = Date.now() - tOfflineReload
  check('offline.reloadBoots', offlineBoot && (await fatalText(page)) === '', samples.offlineReloadMs + ' ms; fatal=' + (await fatalText(page)))
  const banner2 = (await page.locator('#pwa-offline-text').innerText().catch(() => '')) || ''
  check('offline.bannerAfterReload', (await page.locator('#pwa-offline-banner').getAttribute('class') || '').includes('is-hidden') === false && banner2.includes('已缓存'), banner2)
  const ctrlAfterReload = await page.evaluate(() => !!(navigator.serviceWorker && navigator.serviceWorker.controller))
  check('offline.reloadControlled', ctrlAfterReload, 'controller present')

  if (offlineBoot) {
    await page.click('#start-btn')
    await page.waitForFunction(() => document.body.classList.contains('is-playing') && document.getElementById('start-layer').classList.contains('is-hidden'), null, { timeout: 15000 })
    await sleep(800)
    const playState = await page.evaluate(() => ({ playing: document.body.classList.contains('is-playing'), hue: document.getElementById('hud-zone')?.textContent || '', s: document.getElementById('hud-s')?.textContent || '', fatal: document.getElementById('fatal-message')?.textContent || '' }))
    samples.offlinePlay = playState
    check('offline.playReached', playState.playing && playState.fatal === '' && playState.s !== '—' && playState.s !== '', JSON.stringify(playState))
    await page.screenshot({ path: join(EVIDENCE, 'f-pwa-offline-play.png') })
  }
  const offlineConsoleErrors = consoleErrors.slice(errBeforeReload)
  const offlineFailed = failedRequests.slice(failBeforeReload)
  samples.offlineConsoleErrors = offlineConsoleErrors
  samples.offlineFailedRequests = offlineFailed
  check('offline.noConsoleErrors', offlineConsoleErrors.length === 0, offlineConsoleErrors.slice(0, 2).join(' | '))
  check('offline.noFailedRequests', offlineFailed.length === 0, JSON.stringify(offlineFailed.slice(0, 3)))

  /* ------------------------------------------------------------- 5. stairs pack */

  await page.evaluate(() => { if (document.pointerLockElement) document.exitPointerLock() }).catch(() => {})
  await context.setOffline(false)
  await page.waitForFunction(() => document.getElementById('pwa-offline-banner').classList.contains('is-hidden'), null, { timeout: 8000 }).catch(() => {})
  await openPwaPanel(page)
  const tDl2 = Date.now()
  await page.click('[data-pwa-chapter="stairs"] [data-pwa-action="download"]')
  let stairsCached = false
  try {
    await page.waitForFunction(() => document.querySelector('[data-pwa-chapter="stairs"]')?.getAttribute('data-pwa-state') === 'cached', null, { timeout: 240000, polling: 200 })
    stairsCached = true
  } catch { /* reported below */ }
  samples.stairsDownloadMs = Date.now() - tDl2
  check('chapter.stairsCached', stairsCached, samples.stairsDownloadMs + ' ms')
  const stairsInfo = await chapterCacheInfo(page, worldHash, stairs)
  samples.stairsCache = stairsInfo
  check('chapter.stairsCacheHits', stairsInfo.exists && stairsInfo.count === stairs.files && stairsInfo.hits === stairs.files, JSON.stringify(stairsInfo) + ' files=' + stairs.files)
  await page.click('#pwa-panel-close')

  await context.setOffline(true)
  await sleep(300)
  const tStairsOffline = Date.now()
  await page.goto(base + '/?zone=stairs', { waitUntil: 'domcontentloaded', timeout: 60000 })
  let stairsOfflineBoot = true
  try { await waitStart(page, 180000) } catch { stairsOfflineBoot = false }
  samples.stairsOfflineBootMs = Date.now() - tStairsOffline
  check('offline.stairsBoots', stairsOfflineBoot && (await fatalText(page)) === '', samples.stairsOfflineBootMs + ' ms; fatal=' + (await fatalText(page)))
  const banner3 = (await page.locator('#pwa-offline-text').innerText().catch(() => '')) || ''
  check('offline.stairsBanner', banner3.includes('十八盘') && banner3.includes('已缓存'), banner3)
  await page.screenshot({ path: join(EVIDENCE, 'f-pwa-offline-stairs.png') })
  await context.setOffline(false)
  await page.waitForFunction(() => document.getElementById('pwa-offline-banner').classList.contains('is-hidden'), null, { timeout: 8000 }).catch(() => {})

  /* -------------------------------------------------------- 6. update notification */

  const originBefore = await page.evaluate(() => performance.timeOrigin)
  const newBuildId = 'b-e2e-' + Date.now().toString(36)
  swOverride = swText.replace("const BUILD_ID = '" + buildInfo.buildId + "'", "const BUILD_ID = '" + newBuildId + "'")
  if (swOverride === swText) throw new Error('could not prepare update sw.js override')
  await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update() })
  let updateToast = false
  try {
    await page.waitForFunction(() => !document.getElementById('pwa-update-toast').classList.contains('is-hidden'), null, { timeout: 30000, polling: 150 })
    updateToast = true
  } catch { /* reported below */ }
  check('update.toastShown', updateToast, await page.locator('#pwa-update-toast').innerText().catch(() => ''))
  const waitingState = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return { waiting: !!r?.waiting, active: !!r?.active, waitingState: r?.waiting?.state || null } })
  samples.waitingState = waitingState
  check('update.waitingWorker', waitingState.waiting && waitingState.waitingState === 'installed', JSON.stringify(waitingState))
  await page.screenshot({ path: join(EVIDENCE, 'f-pwa-update-toast.png') })

  const navWait = page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => null)
  await page.locator('#pwa-update-apply').click({ noWaitAfter: true }).catch(() => {})
  await navWait
  let afterUpdateBoot = true
  try { await waitStart(page, 180000) } catch { afterUpdateBoot = false }
  const originAfter = await page.evaluate(() => performance.timeOrigin).catch(() => originBefore)
  check('update.pageReloaded', originAfter !== originBefore && afterUpdateBoot, 'timeOrigin delta ' + Math.round(originAfter - originBefore) + ' ms')
  const postUpdate = await page.evaluate(async (newBuildId) => {
    const keys = await caches.keys()
    const reg = await navigator.serviceWorker.getRegistration()
    return {
      keys,
      hasNewShell: keys.includes('shuyou-taishan:shell:' + newBuildId),
      hasOldShell: keys.includes('shuyou-taishan:shell:' + newBuildId.replace('b-e2e-', '')) ,
      waiting: !!reg?.waiting,
      toastHidden: document.getElementById('pwa-update-toast').classList.contains('is-hidden'),
      chapterCaches: keys.filter((k) => k.startsWith('shuyou-taishan:chapter:')),
    }
  }, newBuildId).catch(() => ({}))
  samples.postUpdate = postUpdate
  check('update.newShellActive', !!postUpdate.hasNewShell, (postUpdate.keys || []).join(', '))
  check('update.oldShellGone', !(postUpdate.keys || []).some((k) => k.startsWith('shuyou-taishan:shell:') && k !== 'shuyou-taishan:shell:' + newBuildId), 'only new shell left')
  check('update.chapterCachesKept', (postUpdate.chapterCaches || []).length === 2, (postUpdate.chapterCaches || []).join(', '))
  check('update.toastGoneAfterReload', postUpdate.toastHidden === true && postUpdate.waiting === false, JSON.stringify({ toastHidden: postUpdate.toastHidden, waiting: postUpdate.waiting }))

  /* ------------------------------------------------------------ 7. delete / clear */

  await openPwaPanel(page)
  try {
    await page.waitForFunction(() => document.querySelector('[data-pwa-chapter="street"]')?.getAttribute('data-pwa-state') === 'cached' && document.querySelector('[data-pwa-chapter="stairs"]')?.getAttribute('data-pwa-state') === 'cached', null, { timeout: 10000 })
  } catch { /* reported below */ }
  const metaAfter = await page.locator('#pwa-panel-meta').innerText()
  check('update.metaShowsNewBuild', metaAfter.includes(newBuildId), metaAfter)
  await page.click('[data-pwa-chapter="street"] [data-pwa-action="delete"]')
  await page.waitForFunction(() => document.querySelector('[data-pwa-chapter="street"]')?.getAttribute('data-pwa-state') === 'idle', null, { timeout: 5000 })
  const afterDelete = await cacheKeys(page)
  check('delete.streetCacheRemoved', !afterDelete.includes('shuyou-taishan:chapter:' + worldHash + ':street') && afterDelete.includes('shuyou-taishan:chapter:' + worldHash + ':stairs'), afterDelete.join(', '))
  await page.click('#pwa-clear')
  await page.waitForFunction(() => [...document.querySelectorAll('#pwa-chapters [data-pwa-chapter]')].every((e) => e.getAttribute('data-pwa-state') === 'idle'), null, { timeout: 10000 })
  const afterClear = await cacheKeys(page)
  check('clear.allChapterCachesRemoved', !afterClear.some((k) => k.startsWith('shuyou-taishan:chapter:')), afterClear.join(', '))
  const summaryEnd = await page.locator('#pwa-chapters-summary').innerText()
  check('clear.summaryResets', summaryEnd.includes('0/3'), summaryEnd)

  /* ------------------------------------------------------------------ summary */

  check('final.noPageErrors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '))
  check('final.noConsoleErrors', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))
  samples.consoleErrors = consoleErrors
  samples.pageErrors = pageErrors
  samples.failedRequests = failedRequests.slice(0, 20)
  samples.requestCount = requestLog.length
  samples.checks = checks
  samples.ok = checks.every((c) => c.ok)
  samples.generatedAt = new Date().toISOString()
  samples.notes = 'F PWA e2e uses the real production build served from a local static server; no dev server or external resource is used.'

  exitCode = samples.ok ? 0 : 1
  console.log(samples.ok ? '\nPWA-E2E: PASS (' + checks.length + ' checks)' : '\nPWA-E2E: FAIL (' + checks.filter((c) => !c.ok).length + '/' + checks.length + ')')
} catch (error) {
  samples.error = error instanceof Error ? (error.stack || error.message) : String(error)
  samples.checks = checks
  samples.ok = false
  samples.consoleErrors = consoleErrors
  samples.pageErrors = pageErrors
  console.error('PWA-E2E ERROR:', error)
  exitCode = 1
} finally {
  if (page && !page.isClosed()) {
    try { samples.finalFatal = await fatalText(page) } catch { /* page may be navigating */ }
  }
  writeFileSync(OUT, JSON.stringify(samples, null, 2) + '\n', 'utf8')
  if (browser) await browser.close().catch(() => {})
  if (server) await new Promise((r) => server.close(r))
  console.log('evidence -> ' + OUT)
  process.exit(exitCode)
}