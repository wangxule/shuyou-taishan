/**
 * W31 (task-148) pano-w31-spatial-assembly-e2e — real browser walk of the combined walkable union.
 *
 * Verifies the default world (or ?union=1 before the --project cutover) is the world.v4 union seam:
 *   A. boot: walkableUnion active (contentHash = union manifest), legacy collision docs suppressed
 *   B. 66 full chunks: teleport -> ensureCoverage -> simulate(0.6 s) -> grounded, 0 fall, not stuck, union doc loaded
 *   C. 24 seeded random lateral offsets 0.2-1.6 m: teleport(s, lateral) -> simulate -> 0 fall / not stuck
 *   D. bidirectional roundtrip for every full chunk: walk 6 m forward to stopAt, then 6 m back
 *   E. corner stress: 26 W25 corners x lateral {0, +1.5, -1.5}: walk through the corner, 0 fall, not stuck
 *   F. 10 W27 gate stations: walk station.s-8 -> s+8 -> back (portal mask union passage)
 *   F2. 4 W43 relocated street portals (yitianmen-fang / kongzi-denglinchu-fang / tianjie-fang / hongmen-arch): s-8 -> s+8 -> s-8
 *   G. 3 street + 11 stairs zone chunks: union loads and walks (80/80 cells covered overall)
 *
 * Usage: OPENWORLD_URL=http://127.0.0.1:4180 node tests/pano-w31-spatial-assembly-e2e.mjs
 * Writes: evidence/pano-w31/pano-w31-spatial-assembly-e2e.json
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = (process.env.OPENWORLD_URL || 'http://127.0.0.1:4180').replace(/\/$/, '')
const OUT = resolve(ROOT, 'evidence/pano-w31/pano-w31-spatial-assembly-e2e.json')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const union = JSON.parse(readFileSync(resolve(ROOT, 'public/data/spatial/walkable-union.json'), 'utf8'))
const worldV2 = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v2.json'), 'utf8'))
const worldV3 = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v3.json'), 'utf8'))
const unionDefault = worldV2.walkableUnion?.active === true
const OPT = unionDefault ? '' : '&union=1'
const fullChunks = union.chunks.filter((c) => c.zone === 'full').sort((a, b) => a.s[0] - b.s[0])
const streetChunks = union.chunks.filter((c) => c.zone === 'street').sort((a, b) => a.s[0] - b.s[0])
const stairChunks = union.chunks.filter((c) => c.zone === 'stairs').sort((a, b) => a.s[0] - b.s[0])
const GATE_IDS = ['daizongfang', 'hongmengong', 'wanxianlou', 'hutian', 'zhongtianmen', 'chaoyangdong', 'shengxianfang', 'nantianmen', 'bixiaci', 'yuhuangding']
// W25's 26 corner s values, minus the 3 inside the Daimiao courtyard cut (s < 284, courtyardSMax): after
// P2 B 岱庙去主路化 the old guide line there is NOT the walkable path any more (the courtyard is a free
// slab walked via its anchor in phase B; old-route corners 27 / 138.7 / 224.9 are retired from this list).
const CORNERS = [9226.7, 224.9, 138.7, 6568.3, 6039.2, 1461.2, 9760.3, 6347.2, 9101.6, 9026.5, 6459.9, 4329.1, 6751.3, 7302.3, 287.7, 8911.9, 8810.7, 8050, 6956, 6707, 4420.4, 5592.5, 8701, 5150.6, 9872.3, 6267.3].filter((s) => s > 284)
const { chromium } = await import(PW)

const checks = []
function check(id, ok, detail, extra) { checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 500), ...(extra ? { extra } : {}) }); if (!ok) console.log('FAIL ' + id + ' — ' + String(detail).slice(0, 300)) }
const samples = { fullChunks: [], lateral: [], roundTrip: [], corners: [], gates: [], relocatedPortals: [], zones: {} }
const consoleErrors = [], pageErrors = []
function wire(page, tag) {
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(tag + ': ' + m.text().slice(0, 300)) })
  page.on('pageerror', (e) => pageErrors.push(tag + ': ' + String(e).slice(0, 300)))
}
async function waitReady(page, timeout = 180000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) { try { if (await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready))) return true } catch { /* navigating */ } await page.waitForTimeout(200) }
  return false
}
async function bootPage(browser, query, tag) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
  wire(page, tag)
  await page.goto(BASE + '/?' + query + '&quality=standard&w31e2e=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitReady(page)
  check(tag + '.bootReady', ready, ready ? 'ready within wait window' : 'timeout')
  if (!ready) return page
  await page.evaluate(() => window.__openworld.startForTest())
  await page.waitForTimeout(350)
  return page
}

// Robust evaluate: a dev-server HMR reload (or another writer's page reload) destroys the execution
// context; wait for ready, re-enter playing and retry the same evaluate once. (Observed transiently;
// the walk itself is deterministic and unaffected.)
function makeSafeEvaluate(page) {
  const orig = page.evaluate.bind(page)
  let recoveries = 0
  page.evaluate = async (fn, arg) => {
    try { return await orig(fn, arg) }
    catch (e) {
      if (!/Execution context was destroyed|Target page, context or browser has been closed|navigat/i.test(String(e))) throw e
      recoveries++
      await waitReady(page, 60000)
      try { await orig(() => window.__openworld.startForTest()) } catch { /* reloading */ }
      await new Promise((r) => setTimeout(r, 400))
      return await orig(fn, arg)
    }
  }
  page.__w31Recoveries = () => recoveries
  return page
}

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await bootPage(browser, OPT.slice(1), 'full')
makeSafeEvaluate(page)
const u0 = await page.evaluate(() => (typeof window.__walkableUnionDebug === 'function' ? window.__walkableUnionDebug() : null))
check('union.seamActive', !!u0 && u0.active === true && u0.contentHash === union.contentHash && u0.chunkCount === 80, JSON.stringify(u0 && { active: u0.active, contentHash: u0.contentHash, chunkCount: u0.chunkCount }) + ' (unionDefault=' + unionDefault + ')')
check('union.seamSuppressedLegacy', !!u0 && u0.suppressedDocs > 0, JSON.stringify(u0 && { suppressedDocs: u0.suppressedDocs, suppressedProxies: u0.suppressedProxies }))
const tc0 = await page.evaluate(() => window.__openworld.terrainCollision())
check('union.legacyTerrainNotInstanced', !!tc0 && tc0.ready === true && tc0.proxies === 0 && tc0.triangles === 0, JSON.stringify(tc0).slice(0, 240))

// ---- B. 66 full chunks: teleport midpoint -> ensureCoverage -> simulate 0.6 s -----------------
for (const c of fullChunks) {
  const sMid = c.id === 'full-000' ? 0 : (c.s[0] + c.s[1]) / 2
  const r = await page.evaluate(async (s) => {
    const app = window.__openworldApp
    try {
      window.__openworld.teleportAtS(s)
      await app.zone.ensureCoverage(s)
      await new Promise((r) => setTimeout(r, 200))
      const st0 = window.__openworld.state()
      const sim = await window.__openworld.simulate(0.6, { lookAhead: 4 })
      const st = window.__openworld.state()
      const streamer = window.__openworld.streamer()
      const dbg = window.__walkableUnionDebug()
      return { s0: +st0.s.toFixed(1), grounded0: st0.grounded, s: +st.s.toFixed(1), grounded: st.grounded, fall: st.fallRespawns, stuck: sim.stuck, adv: +(sim.endS - sim.startS).toFixed(2), loaded: !!(streamer && streamer.loaded && streamer.loaded.includes(s === 0 ? 'full-000' : undefined)), unionDocs: dbg.unionDocIds }
    } catch (e) { return { err: String(e).slice(0, 200) } }
  }, sMid)
  samples.fullChunks.push({ id: c.id, sMid: +sMid.toFixed(1), ...r })
  const ok = !r.err && r.grounded === true && r.fall === 0 && r.stuck === false && r.adv >= 0.3
  check('cell.' + c.id + '.walk', ok, JSON.stringify(r))
}
const fullIds = fullChunks.map((c) => c.id)
check('full66.allWalk', checks.filter((x) => x.id.startsWith('cell.') && x.id.endsWith('.walk')).every((x) => x.ok), '66 chunks: grounded, 0 fall, not stuck, advanced >= 0.3 m')
const unionIdsSeen = new Set()
for (const r of samples.fullChunks) for (const id of (r.unionDocs || [])) unionIdsSeen.add(id)
check('full66.unionDocsCovered', fullIds.every((id) => unionIdsSeen.has(id)), 'union chunks loaded: ' + fullIds.filter((id) => unionIdsSeen.has(id)).length + '/66')
check('full66.noContextErrors', consoleErrors.length === 0 && pageErrors.length === 0, JSON.stringify({ c: consoleErrors.slice(0, 2), p: pageErrors.slice(0, 2) }))
const apiErrors0 = await page.evaluate(() => window.__openworld.errors())
check('full66.noApiErrors', apiErrors0.length === 0, JSON.stringify(apiErrors0.slice(0, 3)))

// ---- C. random lateral 0-2 m (seeded) -------------------------------------------------------
{
  let seed = 0x51a7e31
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
  let pass = 0, total = 24
  for (let i = 0; i < total; i++) {
    const c = fullChunks[6 + Math.floor(rnd() * (fullChunks.length - 8))]
    const s = Math.max(300, c.s[0] + 1) + rnd() * Math.max(0.5, c.s[1] - c.s[0] - 2)
    const lateral = (rnd() * 2 - 1) * 1.6
    const r = await page.evaluate(async ({ s, lateral }) => {
      try {
        window.__openworld.teleportAtS(s, lateral)
        await window.__openworldApp.zone.ensureCoverage(s)
        await new Promise((r) => setTimeout(r, 200))
        const st0 = window.__openworld.state()
        const sim = await window.__openworld.simulate(0.6, { lookAhead: 4 })
        const st = window.__openworld.state()
        return { s0: +st0.s.toFixed(1), lat0: +st0.lateral.toFixed(2), s: +st.s.toFixed(1), grounded: st.grounded, fall: st.fallRespawns, stuck: sim.stuck, adv: +(sim.endS - sim.startS).toFixed(2) }
      } catch (e) { return { err: String(e).slice(0, 160) } }
    }, { s: +s.toFixed(2), lateral: +lateral.toFixed(2) })
    samples.lateral.push({ i, s: +s.toFixed(1), lateral: +lateral.toFixed(2), ...r })
    if (!r.err && r.grounded === true && r.fall === 0 && r.stuck === false && r.adv >= 0.2) pass++
  }
  check('lateral.random24', pass === total, pass + '/' + total + ' random lateral teleports walked: 0 fall, not stuck')
}

// ---- D. bidirectional roundtrip per full chunk -------------------------------------------------
{
  let passed = 0
  for (const c of fullChunks) {
    const sMid = (c.s[0] + c.s[1]) / 2
    const sA = Math.max(c.s[0] + 0.5, sMid - 3), sB = Math.min(c.s[1] - 0.5, sA + 6)
    const r = await page.evaluate(async ({ sA, sB }) => {
      try {
        window.__openworld.teleportAtS(sA)
        await window.__openworldApp.zone.ensureCoverage(sA)
        await new Promise((r) => setTimeout(r, 200))
        const f = await window.__openworld.simulate(7, { stopAt: sB })
        const b = await window.__openworld.simulate(7, { direction: -1, stopAt: sA })
        const st = window.__openworld.state()
        return { fwd: { reached: f.reachedStopAt, stuck: f.stuck, fall: f.fallRespawns, end: +f.endS.toFixed(1) }, bwd: { reached: b.reachedStopAt, stuck: b.stuck, fall: b.fallRespawns, end: +b.endS.toFixed(1) }, grounded: st.grounded }
      } catch (e) { return { err: String(e).slice(0, 160) } }
    }, { sA, sB })
    samples.roundTrip.push({ id: c.id, sA: +sA.toFixed(1), sB: +sB.toFixed(1), ...r })
    const ok = !r.err && r.fwd.reached && r.bwd.reached && !r.fwd.stuck && !r.bwd.stuck && r.fwd.fall === 0 && r.bwd.fall === 0
    if (ok) passed++
    if (!ok) check('roundtrip.' + c.id, false, JSON.stringify(r))
  }
  check('roundtrip.full66', passed === fullChunks.length, passed + '/' + fullChunks.length + ' chunks: 6 m forward + 6 m backward reached, 0 fall, not stuck')
}

// ---- E. corner stress: 26 corners x 3 lateral offsets ------------------------------------------
{
  let total = 0, passed = 0; const bad = []
  for (const cs of CORNERS) {
    for (const lat of [0, 1.5, -1.5]) {
      total++
      const r = await page.evaluate(async ({ cs, lat }) => {
        try {
          window.__openworld.teleportAtS(cs - 4, lat)
          await window.__openworldApp.zone.ensureCoverage(cs - 4)
          await new Promise((r) => setTimeout(r, 200))
          const sim = await window.__openworld.simulate(8, { stopAt: Math.min(9886.5, cs + 7) })
          const st = window.__openworld.state()
          return { reached: sim.reachedStopAt, stuck: sim.stuck, fall: sim.fallRespawns, end: +sim.endS.toFixed(1), grounded: st.grounded }
        } catch (e) { return { err: String(e).slice(0, 160) } }
      }, { cs, lat })
      samples.corners.push({ corner: cs, lat, ...r })
      if (!r.err && r.reached && !r.stuck && r.fall === 0) passed++; else bad.push({ corner: cs, lat, ...r })
    }
  }
  check('corner.stress' + total, passed === total, passed + '/' + total + ' corners x lateral walked through: 0 fall, not stuck; ' + JSON.stringify(bad.slice(0, 6)))
}

// ---- F. W27 gate stations: s-8 -> s+8 -> s-8 ---------------------------------------------------
{
  let total = 0, passed = 0; const bad = []
  for (const id of GATE_IDS) {
    const a = worldV3.attractions.find((x) => x.stationId === id)
    const r = await page.evaluate(async ({ s }) => {
      try {
        window.__openworld.teleportAtS(s - 8)
        await window.__openworldApp.zone.ensureCoverage(s - 8)
        await new Promise((r) => setTimeout(r, 200))
        const f = await window.__openworld.simulate(11, { stopAt: s + 8 })
        const b = await window.__openworld.simulate(11, { direction: -1, stopAt: s - 8 })
        return { fwd: { reached: f.reachedStopAt, stuck: f.stuck, fall: f.fallRespawns }, bwd: { reached: b.reachedStopAt, stuck: b.stuck, fall: b.fallRespawns }, grounded: window.__openworld.state().grounded }
      } catch (e) { return { err: String(e).slice(0, 160) } }
    }, { s: a.s })
    total++; samples.gates.push({ id, ...r })
    if (!r.err && r.fwd.reached && r.bwd.reached && !r.fwd.stuck && !r.bwd.stuck && r.fwd.fall === 0 && r.bwd.fall === 0) passed++; else bad.push({ id, ...r })
  }
  check('portal.gates20', passed === total, passed + '/' + total + ' gate stations crossed s-8 -> s+8 -> s-8: 0 fall, not stuck; ' + JSON.stringify(bad.slice(0, 4)))
}


// ---- F2. W43 relocated street portals (4): walk s-8 -> s+8 -> s-8 ---------------------------
{
  const reloc = (union.portalMasks || []).filter((p) => String(p.id || '').startsWith('street:'))
  let total = 0, passed = 0; const bad = []
  for (const p of reloc) {
    const r = await page.evaluate(async ({ s }) => {
      try {
        window.__openworld.teleportAtS(s - 8)
        await window.__openworldApp.zone.ensureCoverage(s - 8)
        await new Promise((r) => setTimeout(r, 200))
        const f = await window.__openworld.simulate(11, { stopAt: s + 8 })
        const b = await window.__openworld.simulate(11, { direction: -1, stopAt: s - 8 })
        return { fwd: { reached: f.reachedStopAt, stuck: f.stuck, fall: f.fallRespawns }, bwd: { reached: b.reachedStopAt, stuck: b.stuck, fall: b.fallRespawns }, grounded: window.__openworld.state().grounded }
      } catch (e) { return { err: String(e).slice(0, 160) } }
    }, { s: p.s })
    total++; samples.relocatedPortals.push({ id: p.id, name: p.name, s: p.s, ...r })
    if (!r.err && r.fwd.reached && r.bwd.reached && !r.fwd.stuck && !r.bwd.stuck && r.fwd.fall === 0 && r.bwd.fall === 0) passed++; else bad.push({ id: p.id, s: p.s, ...r })
  }
  check('portal.relocatedStreet4', reloc.length === 4 && passed === total, passed + '/' + total + ' W43 relocated street portals crossed s-8 -> s+8 -> s-8: 0 fall, not stuck; ' + JSON.stringify(bad.slice(0, 4)))
}

await page.close()

// ---- G. street + stairs legacy zone unions (80/80 coverage) ------------------------------------
for (const [zone, chunks] of [['street', streetChunks], ['stairs', stairChunks]]) {
  const zp = await bootPage(browser, 'zone=' + zone + OPT, zone)
  makeSafeEvaluate(zp)
  const zdbg = await zp.evaluate(() => (typeof window.__walkableUnionDebug === 'function' ? window.__walkableUnionDebug() : null))
  check(zone + '.unionActive', !!zdbg && zdbg.active === true && zdbg.contentHash === union.contentHash, JSON.stringify(zdbg && { active: zdbg.active, contentHash: zdbg.contentHash }))
  let passed = 0; const res = []
  for (const c of chunks) {
    const sMid = (c.s[0] + c.s[1]) / 2
    const r = await zp.evaluate(async (s) => {
      try {
        window.__openworld.teleportAtS(s)
        await window.__openworldApp.zone.ensureCoverage(s)
        await new Promise((r) => setTimeout(r, 200))
        const st0 = window.__openworld.state()
        const sim = await window.__openworld.simulate(0.6, { lookAhead: 4 })
        const st = window.__openworld.state()
        return { s0: +st0.s.toFixed(1), grounded0: st0.grounded, grounded: st.grounded, fall: st.fallRespawns, stuck: sim.stuck, adv: +(sim.endS - sim.startS).toFixed(2) }
      } catch (e) { return { err: String(e).slice(0, 160) } }
    }, sMid)
    res.push({ id: c.id, ...r })
    if (!r.err && r.grounded === true && r.fall === 0 && r.stuck === false && r.adv >= 0.3) passed++
  }
  samples.zones[zone] = res
  check(zone + '.chunksWalk', passed === chunks.length, passed + '/' + chunks.length + ' chunks walked under union')
  const zd = await zp.evaluate(() => window.__walkableUnionDebug())
  check(zone + '.docsCovered', chunks.every((c) => zd.unionDocIds.includes(c.id)), 'union docs loaded: ' + chunks.filter((c) => zd.unionDocIds.includes(c.id)).length + '/' + chunks.length)
  await zp.close()
}

// ---- summary ----------------------------------------------------------------------------------
const covered = new Set()
for (const x of samples.fullChunks) if (!x.err) covered.add(x.id)
for (const [zone, arr] of Object.entries(samples.zones)) for (const x of arr) if (!x.err) covered.add(x.id)
check('coverage.80cells', covered.size === 80, covered.size + '/80 union chunks covered by a real walk')
const passed = checks.filter((c) => c.ok).length
const failed = checks.length - passed
const report = {
  schemaVersion: 'pano-w31-spatial-assembly-e2e-1',
  generatedAt: new Date().toISOString(),
  base: BASE,
  mode: unionDefault ? 'default-world-v4-union' : 'union-optin(?union=1)',
  worldContentHash: worldV2.contentHash,
  union: { contentHash: union.contentHash, chunkCount: union.chunks.length },
  verdict: failed === 0 ? 'PASS' : 'FAIL',
  summary: { checks: checks.length, passed, failed },
  recoveries: page.__w31Recoveries ? page.__w31Recoveries() : 0,
  checks, samples, consoleErrors, pageErrors,
}
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('\nW31-SPATIAL-ASSEMBLY-E2E: ' + report.verdict + ' ' + passed + '/' + checks.length + ' → ' + OUT)
await browser.close()
process.exit(failed === 0 ? 0 : 1)
