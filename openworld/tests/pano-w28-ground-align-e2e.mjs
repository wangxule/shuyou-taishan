/**
 * W28 (task-145) — live e2e: after the W23 y re-grade + W28 ground/shell rebake + model-y shift,
 * all 26 station anchors are grounded and walkable, collision loaded for 26, no fall.
 * For each station: teleportAtS(station.s) -> 30 fixedTick forward -> assert grounded, s near target, moved > 0.25 m, fall 0.
 * Usage: OPENWORLD_URL=http://127.0.0.1:4215 node tests/pano-w28-ground-align-e2e.mjs
 */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4215'
const OUT = resolve(ROOT, 'evidence/pano-w28/pano-w28-ground-align-e2e.json')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
mkdirSync(dirname(OUT), { recursive: true })
const world = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v3.json'), 'utf8'))
const atts = world.attractions.map((a) => ({ id: a.stationId, s: a.s, saY: a.stationAnchor.y }))
const checks = []
function check(id, ok, detail) { checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 500) }); console.log((ok ? 'PASS ' : 'FAIL ') + id + (detail != null ? ' — ' + String(detail).slice(0, 220) : '')) }

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
const consoleErrors = [], pageErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 400)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 500)))
const waitFor = async (pred, timeout = 240000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(120) } return false }

await page.goto(BASE + '/?quality=standard&w28e2e=' + Date.now(), { waitUntil: 'domcontentloaded' })
const ready = await waitFor(() => page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)))
check('boot.ready', ready)
if (!ready) { writeFileSync(OUT, JSON.stringify({ schemaVersion: 'pano-w28-ground-align-e2e-1', fatal: 'not ready', checks }, null, 2)); await browser.close(); process.exit(1) }
await page.evaluate(() => window.__openworld.startForTest())
await page.waitForTimeout(400)

// W24: site streaming is lazy — collision is declared for 26 but only the resident station(s) are loaded.
const col = await page.evaluate(() => { try { const cv = window.__openworldApp.landmarkCollisionView(); return { expected: cv.expectedStations, loaded: cv.loadedStations, error: cv.error } } catch (e) { return { error: String(e) } } })
check('collision.declared26', col.expected === 26 && col.error === null, JSON.stringify(col))

const results = []
for (const a of atts) {
  // W41 union: 日观峰 is the route end (s=9887.02). Forward now runs into the W32 拱北石 climb tread
  // (union patch; steep ramp at x≈-1697.2) → 0.15 m stall. Walk BACK along the route instead (same
  // convention as W17/W22's reverse-at-route-end): the anchor must still be walkable, 0 fall.
  const reverse = a.id === 'riguanfeng'
  const r = await page.evaluate(async ({ s, id, reverse }) => {
    const app = window.__openworldApp
    window.__openworld.teleportAtS(s)
    await app.zone.ensureCoverage?.(s)
    await new Promise((r) => setTimeout(r, 250))
    for (let k = 0; k < 80; k++) { const cv0 = app.landmarkCollisionView?.(); const st0c = cv0?.stations?.find((x) => x.stationId === id); if (st0c?.loaded) break; await new Promise((r) => setTimeout(r, 100)) }
    const st0 = window.__openworld.state()
    const yaw = app.input.yaw + (reverse ? Math.PI : 0)
    const fall0 = st0.fallRespawns
    for (let i = 0; i < 30; i++) app.fixedTick({ forward: 1, strafe: 0, run: false, jump: false }, yaw, -0.02)
    const st = window.__openworld.state()
    let cv = null; try { cv = app.landmarkCollisionView(); } catch {}
    const cs = cv?.stations?.find((x) => x.stationId === (window.__w28id || undefined))
    return { s0: st0.s, y0: st0.y, grounded0: st0.grounded, s: st.s, x: st.x, y: st.y, z: st.z, grounded: st.grounded, fallDelta: st.fallRespawns - fall0, moved: Math.hypot(st.x - st0.x, st.z - st0.z), screen: st.screen, colLoaded: cv ? cv.loadedStations : null, colProxies: cv ? cv.proxies : null }
  }, { s: a.s, id: a.id, reverse })
  results.push({ id: a.id, ...r })
  check('s.' + a.id + '.anchorGrounded', r.grounded === true && r.grounded0 === true && r.screen === 'playing', JSON.stringify({ grounded0: r.grounded0, grounded: r.grounded, s0: +r.s0.toFixed(1), s: +r.s.toFixed(1), y: +r.y.toFixed(1) }))
  check('s.' + a.id + '.nearStationS', Math.abs(r.s0 - a.s) <= 1.5 && Math.abs(r.s - a.s) <= 3.0, 's0=' + r.s0.toFixed(1) + ' target=' + a.s.toFixed(1) + ' after=' + r.s.toFixed(1))
  check('s.' + a.id + '.collisionLoaded', r.colLoaded >= 1 && r.colProxies > 0, 'loaded=' + r.colLoaded + ' proxies=' + r.colProxies)
  check('s.' + a.id + '.walkForward', r.moved > 0.25 && r.fallDelta === 0, 'moved=' + r.moved.toFixed(2) + ' fallDelta=' + r.fallDelta + (reverse ? ' (reverse at route end)' : ''))
}
const apiErrors = await page.evaluate(() => (window.__openworld.errors ? window.__openworld.errors() : []))
check('global.noApiErrors', apiErrors.length === 0, JSON.stringify(apiErrors.slice(0, 3)))
check('global.noConsolePageErrors', consoleErrors.length === 0 && pageErrors.length === 0, JSON.stringify({ c: consoleErrors.slice(0, 2), p: pageErrors.slice(0, 2) }))

const passed = checks.filter((c) => c.ok).length
writeFileSync(OUT, JSON.stringify({ schemaVersion: 'pano-w28-ground-align-e2e-1', generatedAt: new Date().toISOString(), base: BASE, passed, failed: checks.length - passed, checks, results, consoleErrors, pageErrors }, null, 2) + '\n')
console.log('\nW28-GROUND-ALIGN-E2E: ' + (passed === checks.length ? 'PASS' : 'FAIL') + ' ' + passed + '/' + checks.length + ' → ' + OUT)
await browser.close()
process.exit(passed === checks.length ? 0 : 1)
