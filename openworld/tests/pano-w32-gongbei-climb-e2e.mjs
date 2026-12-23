/**
 * W32 (task-149) — RGF_Gongbei_Rock climb e2e.
 *
 * Validates the W32 collider patch (world-src/spatial/patches/w32-gongbei-climb.json):
 *   - rock present: down raycast at the rock top hits >=1538.2 (not the old ground 1533.78)
 *   - ramp present: down raycast on the tread returns the ramp surface (not ground)
 *   - anchor clear: stationAnchor xz still hits the untouched ground terrace (1533.78)
 *   - climb: from riguanfeng platform (-1696.5,-6824.5) walk forward (fixedTick, yaw PI) up the
 *     tread: 280 ticks -> top shoulder y>=1537.8, z<=-6831.8, 0 fallRespawns
 *   - stand 120 ticks grounded on top (120/120), y stable, 0 fall
 *   - solid: walking into the rock from the front (x-1699.0,z-6828.0) and side (x-1695.0,z-6827.5)
 *     does not climb it / pass through (maxY<1535)
 *
 * W32_INJECT_PATCH=1  — pre-W31-integration mode: dynamically import the app physicsWorld
 *                       module and instantiate the patch doc in the page (self-injected, marked
 *                       in evidence injected:true). Default 0 = expect world v4 to include the
 *                       patch (post-W31 integration).
 * Usage: node tests/pano-w32-gongbei-climb-e2e.mjs
 * Writes evidence/pano-w32/gongbei-climb-e2e.json
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = resolve(ROOT, process.env.W32_UNION_SEAM === '1' ? 'evidence/pano-w32/gongbei-climb-e2e-seam.json' : process.env.W32_INJECT_UNION === '1' ? 'evidence/pano-w32/gongbei-climb-e2e-union.json' : 'evidence/pano-w32/gongbei-climb-e2e.json')
const PATCH = resolve(ROOT, 'world-src/spatial/patches/w32-gongbei-climb.json')
const INJECT = process.env.W32_INJECT_PATCH === '1'
const INJECT_UNION = process.env.W32_INJECT_UNION === '1'
const UNION_SEAM = process.env.W32_UNION_SEAM === '1'
const UNION_DOC = resolve(ROOT, 'public/data/spatial/union/full-065.collider-proxy.json')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const patchBuf = readFileSync(PATCH)
const patch = JSON.parse(patchBuf.toString('utf8'))
const injectDoc = INJECT_UNION ? JSON.parse(readFileSync(UNION_DOC, 'utf8')) : patch
const injectFlag = INJECT || INJECT_UNION
const sha16 = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16)

const checks = []
const samples = {}
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 500) })
  console.log((ok ? 'PASS ' : 'FAIL ') + id + (detail != null ? ' — ' + String(detail).slice(0, 220) : ''))
}

const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 1000, height: 640 } })
try { await page.routeWebSocket('**', ws => ws.close()) } catch {}
const consoleErrors = [], pageErrors = []
page.on('console', m => { if (m.type() === 'error' && !m.text().includes('failed to connect to websocket')) consoleErrors.push(m.text().slice(0, 400)) })
page.on('pageerror', e => pageErrors.push(String(e).slice(0, 400)))

try {
  await page.goto(BASE + '/?quality=standard' + (UNION_SEAM ? '&union=1' : '') + '&w32gongbei=' + Date.now(), { waitUntil: 'domcontentloaded' })
  for (let i = 0; i < 900; i++) { if (await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready))) break; await page.waitForTimeout(100) }
  await page.evaluate(() => window.__openworld.startForTest()); await page.waitForTimeout(300)
  await page.evaluate(async () => { await window.__openworld.enterStation('riguanfeng'); await new Promise(r => setTimeout(r, 800)) })

  const pre = await page.evaluate(async ({ doc, inject }) => {
    const app = window.__openworldApp
    // W31 union seam: enterStation leaves the streamer at full-000; ensure the riguanfeng chunk is covered.
    try { await app.zone.ensureCoverage?.(app.state().s) } catch {}
    await new Promise(r => setTimeout(r, 600))
    if (inject) {
      const m = await import('/src/world/physicsWorld.ts')
      window.__w32inst = m.instantiateCollisionDocument(app.scene, doc, 0)
    }
    const pe = app.scene.getPhysicsEngine()
    const V = (x, y, z) => app.player.feet.clone().set(x, y, z)
    const q = { membership: 0x800, collideWith: 0x000f, shouldHitTriggers: false }
    const cast = (x, z, y0 = 1545, y1 = 1525) => { const h = pe.raycast(V(x, y0, z), V(x, y1, z), q); return h.hasHit ? { y: +h.hitPointWorld.y.toFixed(2), name: h.body?.transformNode?.name ?? null } : null }
    let snap = null
    for (let k = 0; k < 60; k++) {
      snap = {
        anchor: cast(-1697.66, -6826.87),
        rockTop: cast(-1697.5, -6833.2),
        rockTop2: cast(-1696.8, -6831.0),
        ramp: cast(-1696.5, -6827.5),
        groundNear: cast(-1696.5, -6824.0),
      }
      if (snap.rockTop) break
      await new Promise(r => setTimeout(r, 100))
    }
    return { injected: inject, ...snap }
  }, { doc: injectDoc, inject: injectFlag })
  samples.pre = pre

  check('w32.injectedMode', injectFlag ? pre.injected === true : pre.injected === false, JSON.stringify({ injected: pre.injected, note: INJECT_UNION ? 'W31 union full-065 doc injection (union seam not yet wired to app)' : INJECT ? 'pre-W31 self-injection mode' : 'expects world v4 integrated patch' }))
  check('w32.rockColliderPresent', !!pre.rockTop && pre.rockTop.y >= 1538.2, JSON.stringify(pre.rockTop))
  check('w32.rampColliderPresent', !!pre.ramp && pre.ramp.y > pre.groundNear.y + 0.3, JSON.stringify({ ramp: pre.ramp, ground: pre.groundNear }))
  check('w32.anchorClear', !!pre.anchor && Math.abs(pre.anchor.y - 1533.78) < 0.35, JSON.stringify(pre.anchor))

  const climb = await page.evaluate(async () => {
    const app = window.__openworldApp
    window.__openworld.setSpeedTier('brisk')
    app.teleportAtPoint(-1696.5, -6824.5, 1533.83)
    await app.zone.ensureCoverage?.(app.state().s); await new Promise(r => setTimeout(r, 250))
    let st = app.state(); const fall0 = st.fallRespawns
    let maxY = st.y, ticks = 0, reached = -1; const tr = [[0, +st.y.toFixed(2), st.grounded ? 1 : 0]]
    for (let i = 0; i < 600; i++) {
      app.fixedTick({ forward: 1, strafe: 0, run: false, jump: false }, Math.PI, 0); ticks++
      st = app.state(); if (st.y > maxY) maxY = st.y
      if (i % 30 === 0) tr.push([i, +st.y.toFixed(2), st.grounded ? 1 : 0, +st.z.toFixed(1)])
      if (st.y >= 1537.8 && st.z <= -6831.8) { reached = i; break }
    }
    return { reached, ticks, maxY: +maxY.toFixed(2), end: { x: +st.x.toFixed(2), y: +st.y.toFixed(2), z: +st.z.toFixed(1) }, grounded: st.grounded, fallDelta: st.fallRespawns - fall0, trace: tr }
  })
  samples.climb = climb
  check('w32.climbFromPlatform', climb.reached >= 0 && climb.fallDelta === 0 && climb.end.y >= 1537.8, JSON.stringify({ reached: climb.reached, ticks: climb.ticks, end: climb.end, fall: climb.fallDelta }))

  const stand = await page.evaluate(async () => {
    const app = window.__openworldApp
    const fall0 = app.state().fallRespawns
    let grounded = 0, minY = Infinity, maxY = 0; const tr = []
    for (let i = 0; i < 120; i++) {
      app.fixedTick({ forward: 0, strafe: 0, run: false, jump: false }, Math.PI, 0)
      const st = app.state(); if (st.grounded) grounded++; minY = Math.min(minY, st.y); maxY = Math.max(maxY, st.y)
      if (i % 20 === 0) tr.push([i, +st.y.toFixed(2), st.grounded ? 1 : 0, +st.z.toFixed(1)])
    }
    const st = app.state()
    return { grounded, ticks: 120, minY: +minY.toFixed(2), maxY: +maxY.toFixed(2), end: { x: +st.x.toFixed(2), y: +st.y.toFixed(2), z: +st.z.toFixed(1) }, fallDelta: st.fallRespawns - fall0, trace: tr }
  })
  samples.stand = stand
  check('w32.stand120Grounded', stand.grounded === 120 && stand.fallDelta === 0 && stand.minY >= 1537.7, JSON.stringify({ grounded: stand.grounded, ticks: stand.ticks, y: [stand.minY, stand.maxY], fall: stand.fallDelta }))

  const solid = []
  for (const [x, z] of [[-1699.0, -6828.0], [-1695.0, -6827.5]]) {
    const r = await page.evaluate(async ({ x, z }) => {
      const app = window.__openworldApp
      window.__openworld.setSpeedTier('brisk')
      app.teleportAtPoint(x, z, 1533.83); await app.zone.ensureCoverage?.(app.state().s); await new Promise(r => setTimeout(r, 250))
      const st0 = app.state(); const fall0 = st0.fallRespawns; let maxY = st0.y
      for (let i = 0; i < 240; i++) { app.fixedTick({ forward: 1, strafe: 0, run: false, jump: false }, Math.PI, 0); const st = app.state(); maxY = Math.max(maxY, st.y) }
      const st = app.state()
      return { start: [x, z], maxY: +maxY.toFixed(2), end: [+st.x.toFixed(1), +st.y.toFixed(1), +st.z.toFixed(1)], fallDelta: st.fallRespawns - fall0 }
    }, { x, z })
    solid.push(r)
    check('w32.solid.' + x + '.' + z, r.maxY < 1535 && r.fallDelta === 0, JSON.stringify(r))
  }
  samples.solid = solid
  check('w32.noConsolePageErrors', consoleErrors.length === 0 && pageErrors.length === 0, JSON.stringify({ console: consoleErrors.slice(0, 3), page: pageErrors.slice(0, 3) }))
} catch (e) {
  check('fatal', false, e && e.stack ? e.stack.slice(0, 500) : String(e))
}

const passed = checks.filter(c => c.ok).length
const report = {
  schemaVersion: 'pano-w32-gongbei-climb-e2e-1',
  generatedAt: new Date().toISOString(),
  base: BASE,
  patch: { path: 'world-src/spatial/patches/w32-gongbei-climb.json', sha16: sha16(patchBuf), proxies: patch.proxies.map(p => p.id) },
  injected: injectFlag,
  unionSeam: UNION_SEAM,
  injectedSource: INJECT_UNION ? 'union-full-065' : INJECT ? 'w32-patch' : null,
  union: INJECT_UNION ? { path: 'public/data/spatial/union/full-065.collider-proxy.json', sha16: sha16(readFileSync(UNION_DOC)) } : null,
  passed, failed: checks.length - passed, checks, samples, consoleErrors, pageErrors,
  world: (() => { try { return JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v2.json'), 'utf8')).contentHash } catch { return null } })(),
}
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('\nW32-GONGBEI-CLIMB: ' + (passed === checks.length ? 'PASS' : 'FAIL') + ' ' + passed + '/' + checks.length + ' → ' + OUT)
await browser.close()
process.exit(passed === checks.length ? 0 : 1)