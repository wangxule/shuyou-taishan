// B4 all-routes navigation e2e probe (S12): canonical world.v2.json (contentHash
// deb17775e7544583) carries navigation layers + navigation gates for street (3),
// stairs (11) and full (66) cells. Loads ?zone=street and ?zone=stairs on the dev
// server, checks the navigation gate events, the lazy NavWorld (all-route
// connectivity + seam bridges) and cross-route paths; then a short simulate that
// crosses the first cell boundary under the navigation gate; finally ?zone=full.
//
// Usage: node tests/probe-nav-allroutes.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
// Writes evidence/b4-allroutes-e2e.json (+ test-results twin).
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const worldBuf = await readFile(resolve(ROOT, 'public/data/world.v2.json'))
const world = JSON.parse(worldBuf.toString('utf8'))
const worldSha256 = createHash('sha256').update(worldBuf).digest('hex')
const routeOf = (id) => world.routes.find((r) => r.id === id)
const { chromium } = await import(PW)

const checks = []
const check = (name, pass, detail) => { checks.push({ name, pass: !!pass, detail }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (detail === undefined ? '' : ' :: ' + JSON.stringify(detail).slice(0, 400))) }

const browser = await chromium.launch({
  executablePath: EXE, headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=d3d11'],
})
const report = { generatedAt: new Date().toISOString(), base: BASE, worldContentHash: world.contentHash, worldSha256, checks, zones: {}, crossRoute: null }

async function newPage(zone) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  const errors = { console: [], page: [] }
  page.on('console', (m) => { if (m.type() === 'error') errors.console.push(m.text().slice(0, 400)) })
  page.on('pageerror', (e) => errors.page.push(String(e).slice(0, 800)))
  await page.goto(BASE + '/?zone=' + zone + '&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  let ready = false
  const t0 = Date.now()
  while (Date.now() - t0 < 90000) { ready = await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)).catch(() => false); if (ready) break; await page.waitForTimeout(200) }
  return { ctx, page, errors, ready, wallReadyMs: Date.now() - t0 }
}

async function bootSnapshot(page) {
  return page.evaluate(async () => {
    const st = window.__openworld.state()
    const sn = window.__openworld.streamer()
    const w = await (await fetch('./data/world.v2.json?probe=' + Date.now(), { cache: 'no-store' })).json()
    return {
      worldContentHash: w.contentHash,
      mode: st.streaming?.mode, loaded: st.streaming?.loaded, pending: st.streaming?.pending, failed: st.streaming?.failed,
      notes: st.stats?.notes,
      events: sn.events.map((e) => ({ type: e.type, cellId: e.cellId, layer: e.layer, requiredLayers: e.requiredLayers })),
      counters: sn.counters,
    }
  })
}

// ---------------------------------------------------------------------------
// A. street (?zone=street): nav gate + NavWorld 3-cell path + boundary walk
// ---------------------------------------------------------------------------
{
  const { ctx, page, errors, ready, wallReadyMs } = await newPage('street')
  check('street/boot ready', ready, { wallReadyMs })
  if (ready) {
    await page.waitForTimeout(700)
    const boot = await bootSnapshot(page)
    check('street/served world is the S12 all-routes snapshot', boot.worldContentHash === world.contentHash, boot.worldContentHash)
    check('street/v2 mode, street-a loaded, no failures', boot.mode === 'v2' && boot.loaded.includes('street-a') && boot.failed.length === 0, { loaded: boot.loaded, failed: boot.failed })
    const loadedEv = boot.events.filter((e) => e.type === 'cell.loaded' && e.cellId === 'street-a')
    check('street/cell.loaded requiredLayers includes navigation', loadedEv.some((e) => Array.isArray(e.requiredLayers) && e.requiredLayers.includes('navigation')), loadedEv.map((e) => e.requiredLayers))
    const navReady = boot.events.filter((e) => e.type === 'layer.ready' && e.layer === 'navigation')
    check('street/navigation layer.ready events observed', navReady.length > 0, navReady.map((e) => e.cellId))
    check('street/stats notes disclose B4 navigation gate', Array.isArray(boot.notes) && boot.notes.some((n) => /B4: navigation gate/.test(n)), boot.notes)

    // lazy NavWorld over all 3 routes
    const nav = await page.evaluate(() => window.__openworld.navSummary())
    const conn = Object.fromEntries(nav.routes.map((r) => [r.routeId, r.connectivity]))
    check('street/navSummary: 3 routes, active=street', JSON.stringify(nav.routeIds) === JSON.stringify(['full', 'street', 'stairs']) && nav.activeRouteId === 'street', { routeIds: nav.routeIds, activeRouteId: nav.activeRouteId })
    check('street/navSummary: every route is one connected component', nav.routes.every((r) => r.connectivity.allConnected === true), conn)
    check('street/navSummary: union all routes is one connected component (seam bridges)', nav.unionConnectivity.allConnected === true && nav.unionConnectivity.nodes === 77277 && nav.seams.length === 2, { union: nav.unionConnectivity, seams: nav.seams })
    const sRoute = routeOf('street')
    const q = await page.evaluate(({ a, b }) => window.__openworld.navQuery({ routeId: 'street', fromS: a, toS: b }), { a: sRoute.sMin + 1.3, b: sRoute.sMax - 1.2 })
    check('street/navQuery: street end-to-end A* crosses 3 cells', !!q && q.routeId === 'street' && JSON.stringify(q.cellIds) === JSON.stringify(['street-a', 'street-b', 'street-c']) && q.cellTransitions === 2, q)

    // short walk across street-a -> street-b (boundary 1733) under the navigation gate
    await page.evaluate(() => window.__openworld.startForTest())
    const sim = await page.evaluate(() => window.__openworld.simulate(120, { stopAt: 1742, traceEvery: 600 }))
    check('street/simulate crosses into street-b with 0 falls and no stuck', sim.ok && sim.reachedStopAt && sim.fallRespawns === 0 && sim.stuck === false, { endS: sim.endS, ticks: sim.simulatedTicks, fall: sim.fallRespawns })
    await page.waitForTimeout(800)
    const after = await page.evaluate(() => { const st = window.__openworld.state(); const sn = window.__openworld.streamer(); return { loaded: st.streaming?.loaded, failed: st.streaming?.failed, navReadyCells: sn.events.filter((e) => e.type === 'layer.ready' && e.layer === 'navigation').map((e) => e.cellId), counters: sn.counters } })
    check('street/after walk: street-b gate loaded via navigation; no failures', after.loaded.includes('street-b') && after.failed.length === 0 && after.navReadyCells.includes('street-b'), after)

    const cross = await page.evaluate(() => window.__openworld.navAcross({ from: { routeId: 'street', s: 1660 }, to: { routeId: 'stairs', s: 8880 } }))
    report.crossRoute = cross
    check('street/navAcross: street -> full -> stairs via 2 seam bridges', !!cross && JSON.stringify(cross.routeIds) === JSON.stringify(['street', 'full', 'stairs']) && cross.routeTransitions === 2 && cross.seamEdges.length === 2, cross && { routeIds: cross.routeIds, routeTransitions: cross.routeTransitions, cost: cross.cost, seamEdges: cross.seamEdges })
    const crossOff = await page.evaluate(() => window.__openworld.navAcross({ from: { routeId: 'street', s: 1660 }, to: { routeId: 'stairs', s: 8880 }, seams: false }))
    check('street/navAcross seams:false -> null (routes independent without seams)', crossOff === null, crossOff)

    check('street/0 console+page errors on nav-gated boot+walk+NavWorld', errors.console.length === 0 && errors.page.length === 0, errors)
    report.zones.street = { wallReadyMs, boot: { loaded: boot.loaded, counters: boot.counters }, navQuery: q, sim: { ok: sim.ok, reachedStopAt: sim.reachedStopAt, endS: sim.endS, simulatedTicks: sim.simulatedTicks, fallRespawns: sim.fallRespawns, stuck: sim.stuck }, after, errors }
  } else {
    report.zones.street = { wallReadyMs, errors }
  }
  await ctx.close()
}

// ---------------------------------------------------------------------------
// B. stairs (?zone=stairs): nav gate + 11-cell path + first-boundary walk
// ---------------------------------------------------------------------------
{
  const { ctx, page, errors, ready, wallReadyMs } = await newPage('stairs')
  check('stairs/boot ready', ready, { wallReadyMs })
  if (ready) {
    await page.waitForTimeout(700)
    const boot = await bootSnapshot(page)
    check('stairs/served world is the S12 all-routes snapshot', boot.worldContentHash === world.contentHash, boot.worldContentHash)
    check('stairs/v2 mode, stairs-00 loaded, no failures', boot.mode === 'v2' && boot.loaded.includes('stairs-00') && boot.failed.length === 0, { loaded: boot.loaded, failed: boot.failed })
    const loadedEv = boot.events.filter((e) => e.type === 'cell.loaded' && e.cellId === 'stairs-00')
    check('stairs/cell.loaded requiredLayers includes navigation', loadedEv.some((e) => Array.isArray(e.requiredLayers) && e.requiredLayers.includes('navigation')), loadedEv.map((e) => e.requiredLayers))
    const navReady = boot.events.filter((e) => e.type === 'layer.ready' && e.layer === 'navigation')
    check('stairs/navigation layer.ready events observed', navReady.length > 0, navReady.map((e) => e.cellId))

    const nav = await page.evaluate(() => window.__openworld.navSummary())
    check('stairs/navSummary: active=stairs, 3 routes, all connected', nav.activeRouteId === 'stairs' && nav.routeIds.length === 3 && nav.routes.every((r) => r.connectivity.allConnected), { activeRouteId: nav.activeRouteId, conn: nav.routes.map((r) => [r.routeId, r.connectivity.allConnected]) })

    const tRoute = routeOf('stairs')
    const q = await page.evaluate(({ a, b }) => window.__openworld.navQuery({ routeId: 'stairs', fromS: a, toS: b }), { a: tRoute.sMin + 0.3, b: tRoute.sMax - 0.3 })
    check('stairs/navQuery: stairs end-to-end A* crosses 11 cells', !!q && q.routeId === 'stairs' && Array.isArray(q.cellIds) && q.cellIds.length === 11 && q.cellTransitions === 10 && q.cellIds[0] === 'stairs-00' && q.cellIds[10] === 'stairs-10', q && { cellIds: q.cellIds, transitions: q.cellTransitions, cost: q.cost, nodeCount: q.nodeCount })

    // short walk across stairs-00 -> stairs-01 (boundary 8311.9); spawn s=8252.2
    await page.evaluate(() => window.__openworld.startForTest())
    const sim = await page.evaluate(() => window.__openworld.simulate(90, { stopAt: 8338, traceEvery: 600 }))
    check('stairs/simulate crosses into stairs-01 with 0 falls and no stuck', sim.ok && sim.reachedStopAt && sim.fallRespawns === 0 && sim.stuck === false, { endS: sim.endS, ticks: sim.simulatedTicks, fall: sim.fallRespawns })
    await page.waitForTimeout(800)
    const after = await page.evaluate(() => { const st = window.__openworld.state(); const sn = window.__openworld.streamer(); return { loaded: st.streaming?.loaded, failed: st.streaming?.failed, navReadyCells: sn.events.filter((e) => e.type === 'layer.ready' && e.layer === 'navigation').map((e) => e.cellId), counters: sn.counters } })
    check('stairs/after walk: stairs-01 gate loaded via navigation; no failures', after.loaded.includes('stairs-01') && after.failed.length === 0 && after.navReadyCells.includes('stairs-01'), after)

    check('stairs/0 console+page errors on nav-gated boot+walk+NavWorld', errors.console.length === 0 && errors.page.length === 0, errors)
    report.zones.stairs = { wallReadyMs, boot: { loaded: boot.loaded, counters: boot.counters }, navQuery: q, sim: { ok: sim.ok, reachedStopAt: sim.reachedStopAt, endS: sim.endS, simulatedTicks: sim.simulatedTicks, fallRespawns: sim.fallRespawns, stuck: sim.stuck }, after, errors }
  } else {
    report.zones.stairs = { wallReadyMs, errors }
  }
  await ctx.close()
}

// ---------------------------------------------------------------------------
// C. full (?zone=full): canonical snapshot still boots on the all-routes world
// ---------------------------------------------------------------------------
{
  const { ctx, page, errors, ready, wallReadyMs } = await newPage('full')
  check('full/boot ready on S12 canonical', ready, { wallReadyMs })
  if (ready) {
    await page.waitForTimeout(500)
    const boot = await bootSnapshot(page)
    check('full/served world is S12 canonical', boot.worldContentHash === world.contentHash && boot.loaded.includes('full-000') && boot.failed.length === 0, { loaded: boot.loaded, failed: boot.failed })
    const nav = await page.evaluate(() => window.__openworld.navSummary())
    check('full/navSummary: active=full, 66-cell graph in the 3-route NavWorld', nav.activeRouteId === 'full' && nav.routes.find((r) => r.routeId === 'full').cells === 66 && nav.routes.every((r) => r.connectivity.allConnected), { active: nav.activeRouteId, union: nav.unionConnectivity })
    const q = await page.evaluate(() => window.__openworld.navQuery({ routeId: 'full', fromS: 1, toS: 9869.4 }))
    check('full/navQuery: full end-to-end A* crosses 66 cells', !!q && q.cellIds.length === 66 && q.cellTransitions === 65, q && { cells: q.cellIds.length, transitions: q.cellTransitions, cost: q.cost })
    check('full/0 console+page errors', errors.console.length === 0 && errors.page.length === 0, errors)
    report.zones.full = { wallReadyMs, boot: { loaded: boot.loaded, counters: boot.counters }, navQuery: q && { cells: q.cellIds.length, transitions: q.cellTransitions, cost: q.cost, nodeCount: q.nodeCount }, errors }
  } else {
    report.zones.full = { wallReadyMs, errors }
  }
  await ctx.close()
}

report.pass = checks.filter((c) => c.pass).length
report.total = checks.length
report.ok = checks.every((c) => c.pass)
await mkdir(resolve(ROOT, 'evidence'), { recursive: true })
await mkdir(resolve(ROOT, 'test-results'), { recursive: true })
const text = JSON.stringify(report, null, 2) + '\n'
await writeFile(resolve(ROOT, 'evidence/b4-allroutes-e2e.json'), text)
await writeFile(resolve(ROOT, 'test-results/b4-allroutes-e2e.json'), text)
console.log(report.pass + '/' + report.total + ' checks passed')
await browser.close()
process.exit(report.ok ? 0 : 1)
