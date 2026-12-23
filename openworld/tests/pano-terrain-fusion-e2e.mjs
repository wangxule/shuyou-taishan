/**
 * pano-terrain-fusion-e2e.mjs — W9 / task-119 e2e: terrain-fusion benches + rock rims.
 *
 * A. static (pure data, shared sampler from scripts/terrain-fusion-lib.mjs):
 *    - 20 site benches (25 stations) are present in both tiers and match the collision ground
 *      grid exactly (bench = ground - dropM, same cols/rows/rect);
 *    - before/after audit: terrain above walkable ground 2424 -> 0 samples; hidden DEM is below
 *      the bench after erosion; route clearance still holds (no wall across the route).
 * B. runtime (real app in Chromium on ?panorama=1):
 *    - landscape snapshot reports the benches; scene has 20 bench + 20 rim meshes; they toggle
 *      with landscapeSet; legacy terrain counters (meshCount 6 / zoneMeshCount 5) unchanged;
 *    - 25 station arrival screenshots after fusion -> evidence/pano-w9/shots/after/.
 *
 * Usage: OPENWORLD_URL=http://127.0.0.1:4180 node tests/pano-terrain-fusion-e2e.mjs
 * Writes evidence/pano-w9/terrain-fusion-e2e.json
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as TF from '../scripts/terrain-fusion-lib.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.PANO_W9_E2E_OUT || resolve(ROOT, 'evidence/pano-w9/terrain-fusion-e2e.json')
const SHOT_DIR = process.env.PANO_W9_SHOTS || resolve(ROOT, 'evidence/pano-w9/shots/after')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const checks = []
function check(id, ok, detail) { checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 700) }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 240) : '')) }
const samples = { shots: [], static: {}, runtime: {} }

// =========================================================================================
// A. static audit (before = evidence/pano-w9/baseline/terrain-high.json if present)
// =========================================================================================
const manifest = readJson(resolve(ROOT, 'public/data/landscape/landscape.json'))
const corners = manifest.terrain.cornersXZ
const tier = readJson(resolve(ROOT, 'public/data/landscape/terrain-high.json'))
const tierStd = readJson(resolve(ROOT, 'public/data/landscape/terrain-standard.json'))
const world = readJson(resolve(ROOT, 'public/data/world.v3.json'))
const clusters = TF.loadFusionClusters(ROOT)
const beforePath = resolve(ROOT, 'evidence/pano-w9/baseline/terrain-high.json')
const before = existsSync(beforePath) ? readJson(beforePath) : null
const audit = TF.auditTerrainFusion(before, tier, corners, clusters, { stepM: 3 })
const agg = audit.aggregate
samples.static = { benchCount: tier.benches?.length ?? 0, benchVertexCount: tier.benchVertexCount ?? 0, benchTriangleCount: tier.benchTriangleCount ?? 0, agg, worldContentHash: world.contentHash }

check('static.manifest.terrainFusion', !!manifest.terrain.terrainFusion && manifest.terrain.terrainFusion.benchCount === 20, JSON.stringify(manifest.terrain.terrainFusion || null).slice(0, 300))
check('static.tier.benches20', (tier.benches?.length ?? 0) === 20 && (tierStd.benches?.length ?? 0) === 20, 'high=' + (tier.benches?.length ?? 0) + ' standard=' + (tierStd.benches?.length ?? 0))
check('static.tier.benchCountsMatchManifest', tier.benchVertexCount === manifest.terrain.tiers.high.benchVertexCount && tier.benchTriangleCount === manifest.terrain.tiers.high.benchTriangleCount && tier.benchVertexCount === clusters.reduce((n, c) => n + c.cols * c.rows, 0), JSON.stringify({ v: tier.benchVertexCount, t: tier.benchTriangleCount }))

// bench == collision ground grid - dropM
let worstAbove = -Infinity, lowered = 0, loweredWorst = 0, gridMismatch = 0
for (const c of clusters) {
  const b = tier.benches.find((x) => x.members.includes(c.members[0]))
  if (!b) { gridMismatch++; continue }
  if (b.cols !== c.cols || b.rows !== c.rows) gridMismatch++
  for (let k = 0; k < c.heights.length; k++) {
    const d = b.heights[k] - (c.heights[k] - 1.15)
    if (d > worstAbove) worstAbove = d
    if (d < -0.002) { lowered++; if (d < loweredWorst) loweredWorst = d }
  }
}
// W23: the stair profile clearance erosion may lower a handful of bench vertices below ground-1.15
// (bixiaci). All other bench verts are exactly ground-1.15; never above it.
check('static.benchAlignedGroundMinusDrop', gridMismatch === 0 && worstAbove < 0.002 && lowered <= 200, 'worstAbove=' + worstAbove.toFixed(4) + ' loweredVerts=' + lowered + ' loweredWorst=' + loweredWorst.toFixed(3) + ' gridMismatch=' + gridMismatch)
const rimOk = tier.benches.every((b) => Array.isArray(b.rimDepths) && b.rimDepths.length === 2 * (b.cols + b.rows - 2) && b.rimDepths.every((d) => Number.isFinite(d) && d >= 2.5 && d <= 50));
const rimAll = tier.benches.flatMap((b) => b.rimDepths ?? []);
check('static.rimDepths', rimOk && rimAll.length > 2000, 'n=' + rimAll.length + ' max=' + Math.max(...rimAll) + ' deep>5=' + rimAll.filter((d) => d > 5).length)
check('static.beforeHadTerrainIntrusions', !before || agg.beforeOver05 > 0, before ? 'beforeOver05=' + agg.beforeOver05 + ' worst=' + agg.beforeWorstOver : 'no baseline')
check('static.afterNoTerrainAboveGround', agg.afterOver05 === 0 && agg.afterWorstOver <= -1.0, 'afterOver05=' + agg.afterOver05 + ' worst=' + agg.afterWorstOver)
check('static.hiddenDemBelowBench', agg.underOver05 === 0 && agg.underWorstOver <= -1.0, 'underOver05=' + agg.underOver05 + ' worst=' + agg.underWorstOver)

// route clearance: the bench must never wall across the route (<= route y + 0.75 as unit test)
const profile = readJson(resolve(ROOT, 'public/data/generated/full-profile.json')).arrays
let worstClear = -Infinity, badClear = 0
for (let k = 0; k < profile.s.length; k += 4) {
  for (const lat of [0, -2, 2, -3, 3]) {
    const x = profile.x[k] - profile.tz[k] * lat, z = profile.z[k] + profile.tx[k] * lat
    const h = TF.sampleTerrainTier(tier, corners, x, z)
    if (h === null) continue
    const d = h - profile.y[k]
    if (d > worstClear) worstClear = d
    if (d > 0.75) badClear++
  }
}
check('static.routeClearance', badClear === 0 && worstClear <= 0.5, 'worst=' + worstClear.toFixed(3) + ' bad=' + badClear)

// W28 check: collision ground (new profile y) must be aligned to the route (never above; not far below)
let groundUp = -Infinity, groundDown = Infinity, groundN = 0
for (let k = 0; k < profile.s.length; k += 4) {
  const x = profile.x[k], z = profile.z[k]
  for (const c of clusters) {
    if (x < c.rect[0] || x > c.rect[1] || z < c.rect[2] || z > c.rect[3]) continue
    const g = c.groundAt(x, z)
    if (g === null) break
    const d = g - profile.y[k]
    if (d > groundUp) groundUp = d
    if (d < groundDown) groundDown = d
    groundN++
    break
  }
}
check('static.groundAlignedToRoute', groundN > 500 && groundUp <= 0.05 && groundDown >= -5, 'n=' + groundN + ' worstUp=' + groundUp.toFixed(2) + ' worstDown=' + groundDown.toFixed(2))

// =========================================================================================
// B. runtime app e2e
// =========================================================================================
const stationIds = world.attractions.filter((a) => a.stationId !== 'daimiao').map((a) => a.stationId)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await context.newPage()
const pageErrors = [], consoleErrors = []
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 400)))
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 400)) })
let failed = false
try {
  await page.goto(BASE + '/?panorama=1&quality=high&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  let ready = false
  for (let i = 0; i < 900; i++) { try { if (await page.evaluate(() => window.__openworld?.state?.().ready)) { ready = true; break } } catch {} await page.waitForTimeout(100) }
  check('runtime.ready', ready)
  if (ready) {
    await page.waitForTimeout(500)
    await page.evaluate(() => window.__openworld.startForTest())
    await page.waitForTimeout(400)
    const rt = await page.evaluate(() => {
      const l = window.__openworld.landscape(); const t = l.terrain; const sc = window.__openworldApp.scene
      const bm = sc.meshes.filter((m) => m.name.startsWith('terrain-fusion:bench:'))
      const rm = sc.meshes.filter((m) => m.name.startsWith('terrain-fusion:rim:'))
      const ls = sc.meshes.filter((m) => m.name.startsWith('landscape:'))
      return { benchMeshCount: t.benchMeshCount, benchVertexCount: t.benchVertexCount, benchTriangleCount: t.benchTriangleCount, rimMeshCount: t.rimMeshCount, meshCount: t.meshCount, zoneMeshCount: t.zoneMeshCount, vertexCount: t.vertexCount, triangleCount: t.triangleCount, sceneBench: bm.length, sceneRim: rm.length, benchEnabled: bm.filter((m) => m.isEnabled()).length, rimEnabled: rm.filter((m) => m.isEnabled()).length, landscapePrefix: ls.length, terrainPrefix: ls.filter((m) => !m.name.startsWith('landscape:veg:')).length, mats: [...new Set(ls.concat(bm, rm).map((m) => m.material && m.material.name))].sort() }
    })
    samples.runtime = rt
    check('runtime.benchSnapshot', rt.benchMeshCount === 20 && rt.benchVertexCount === tier.benchVertexCount && rt.benchTriangleCount === tier.benchTriangleCount && rt.rimMeshCount === 20, JSON.stringify(rt).slice(0, 300))
    check('runtime.benchScene', rt.sceneBench === 20 && rt.sceneRim === 20 && rt.benchEnabled === 20 && rt.rimEnabled === 20, JSON.stringify({ b: rt.sceneBench, r: rt.sceneRim, be: rt.benchEnabled, re: rt.rimEnabled }))
    check('runtime.legacyCountersUnchanged', rt.meshCount === 6 && rt.zoneMeshCount === 5 && rt.vertexCount === manifest.terrain.tiers.high.vertexCount && rt.triangleCount === manifest.terrain.tiers.high.triangleCount && rt.terrainPrefix === 6, JSON.stringify({ mc: rt.meshCount, zc: rt.zoneMeshCount, vc: rt.vertexCount }))
    // toggle: landscapeSet(enabled:false) must hide the benches too
    await page.evaluate(() => window.__openworld.landscapeSet({ enabled: false }))
    await page.waitForTimeout(300)
    const off = await page.evaluate(() => window.__openworldApp.scene.meshes.filter((m) => m.name.startsWith('terrain-fusion:')).filter((m) => m.isEnabled()).length)
    check('runtime.setEnabledFalseHidesBenches', off === 0, 'enabled fusion meshes=' + off)
    await page.evaluate(() => window.__openworld.landscapeSet({ enabled: true }))
    await page.waitForTimeout(300)
    const on = await page.evaluate(() => window.__openworldApp.scene.meshes.filter((m) => m.name.startsWith('terrain-fusion:')).filter((m) => m.isEnabled()).length)
    check('runtime.setEnabledTrueShowsBenches', on === 40, 'enabled fusion meshes=' + on)

    // arrival screenshot per station (25) — after-fusion evidence
    let shotOk = 0
    for (const id of stationIds) {
      try {
        await page.evaluate(async (sid) => { await window.__openworld.enterStation(sid) }, id)
        let arrived = false
        for (let i = 0; i < 600; i++) { try { const s = await page.evaluate(() => window.__openworld.tour.snapshot()); if (s && s.mode === 'guided' && s.stationId === id && s.viewId === 'arrival' && s.transition && s.transition.active === false) { arrived = true; break } } catch {} await page.waitForTimeout(100) }
        await page.waitForTimeout(500)
        const f = resolve(SHOT_DIR, id + '-arrival.png')
        await page.screenshot({ path: f })
        if (arrived) shotOk++
        samples.shots.push('evidence/pano-w9/shots/after/' + id + '-arrival.png')
      } catch (e) { console.log('  shot err', id, String(e).slice(0, 200)) }
    }
    check('runtime.arrivalShots25', shotOk === 25, shotOk + '/25')
    check('runtime.noPageErrors', pageErrors.length === 0 && consoleErrors.length === 0, JSON.stringify([...pageErrors.slice(0, 2), ...consoleErrors.slice(0, 2)]))
  }
} catch (e) { failed = true; console.log('E2E ERROR', String(e).slice(0, 500)) }
await browser.close()

const passed = checks.filter((c) => c.ok).length
const report = { schemaVersion: 'taishan-terrain-fusion-e2e-1', generatedAt: new Date().toISOString(), base: BASE, worldContentHash: world.contentHash, passed, total: checks.length, ok: passed === checks.length && !failed, checks, samples }
writeFileSync(OUT, JSON.stringify(report, null, 1))
console.log('[w9-e2e] ' + passed + '/' + checks.length + ' ' + (report.ok ? 'PASS' : 'FAIL') + ' → ' + OUT)
if (!report.ok) process.exitCode = 1