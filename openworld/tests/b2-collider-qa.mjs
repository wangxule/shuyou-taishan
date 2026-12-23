/**
 * B2 W4 — Playwright driver for the Havok collider QA (Q-05 / Q-06 measured / Q-08 / Q-09).
 *
 * Requires: Vite dev server at OPENWORLD_URL (default http://127.0.0.1:4180) serving
 *   /tests/b2-collider-fixture.html (NullEngine + Havok, no visual GLB).
 * The static half (Q-01/Q-04/Q-06 static/Q-07/Q-10) is produced by scripts/b2-collider-qa.mjs;
 * this script rebuilds it in-process (fresh for the staged world), runs the browser fixture,
 * writes test-results/b2-collider-physics.json, then merges into test-results/b2-collider-qa.json.
 *
 * Usage:
 *   node tests/b2-collider-qa.mjs --world public/data/world.v2.b2.json --report test-results/b2-collider-qa.json
 *   (optional: --base http://127.0.0.1:4180, --physics-report <path>, --skip-static-rebuild)
 *
 * Exit code 0 iff the merged QA report pass === true.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, resolve, relative, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'

import { buildStaticReport, mergePhysicsReport, printSummary } from '../scripts/b2-collider-qa.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const BASE = (process.env.OPENWORLD_URL || 'http://127.0.0.1:4180').replace(/\/$/, '')

function parseArgs(argv) {
  const args = { world: 'public/data/world.v2.b2.json', report: 'test-results/b2-collider-qa.json', physicsReport: 'test-results/b2-collider-physics.json', base: BASE, help: false }
  for (let i = 0; i < argv.length; i++) {
    switch (argv[i]) {
      case '--world': args.world = argv[++i]; break
      case '--report': args.report = argv[++i]; break
      case '--physics-report': args.physicsReport = argv[++i]; break
      case '--base': args.base = argv[++i]; break
      case '--help': case '-h': args.help = true; break
      default: throw new Error('unknown argument: ' + argv[i])
    }
  }
  return args
}

function toWorldUrl(absWorld) {
  const pub = resolve(ROOT, 'public')
  const rel = relative(pub, absWorld)
  if (!rel.startsWith('..') && !isAbsolute(rel)) return '/' + rel.replaceAll('\\', '/')
  throw new Error('world is not under public/ and cannot be fetched by the dev server: ' + absWorld)
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)) }

function combineQ05(routes) {
  const bySemantic = { ground: 0, solid: 0, rail: 0, door: 0, water: 0, trigger: 0 }
  const buckets = { lt005: 0, lt01: 0, lt02: 0, lt03: 0, lt05: 0, lt10: 0, ge10: 0 }
  let samples = 0, missingGround = 0, hits = 0, groundHits = 0, groundFoldHits = 0, farGroundHits = 0
  const groundHitClasses = { sameStation: 0, localFold: 0, farGround: 0, unknown: 0 }
  const groundQuadClasses = { selfLocal: 0, fold: 0, farRamp: 0, unknown: 0 }
  const groundQuadDistHistogram = {}
  let groundSelfLocalWorst = [], groundFoldWorst = [], groundFarRampWorst = []
  let groundQuadClassComplete = routes.length > 0
  let groundCrossCellOverlapHits = 0
  const nonGroundHits = []
  let worst = []
  let minHeadroomM = 2.0
  let minAt = null
  let minBlockingHeadroomM = 2.0
  let minBlockingAt = null
  for (const r of routes) {
    samples += r.samples; missingGround += r.missingGround; hits += r.hits
    groundHits += r.groundHits; groundFoldHits += (r.groundFoldHits || 0); farGroundHits += (r.farGroundHits || 0)
    for (const k of Object.keys(groundHitClasses)) groundHitClasses[k] += (r.groundHitClasses && r.groundHitClasses[k]) || 0
    for (const k of Object.keys(groundQuadClasses)) groundQuadClasses[k] += (r.groundQuadClasses && r.groundQuadClasses[k]) || 0
    for (const [k, v] of Object.entries(r.groundQuadDistHistogram || {})) groundQuadDistHistogram[k] = (groundQuadDistHistogram[k] || 0) + v
    if (Array.isArray(r.groundSelfLocalWorst)) for (const h of r.groundSelfLocalWorst) groundSelfLocalWorst.push({ routeId: r.routeId, ...h })
    if (Array.isArray(r.groundFoldWorst)) for (const h of r.groundFoldWorst) groundFoldWorst.push({ routeId: r.routeId, ...h })
    if (Array.isArray(r.groundFarRampWorst)) for (const h of r.groundFarRampWorst) groundFarRampWorst.push({ routeId: r.routeId, ...h })
    if (r.groundQuadClassComplete !== true) groundQuadClassComplete = false
    groundCrossCellOverlapHits += r.groundCrossCellOverlapHits || 0
    for (const k of Object.keys(bySemantic)) bySemantic[k] += r.bySemantic[k] || 0
    for (const k of Object.keys(buckets)) buckets[k] += r.clearanceBuckets[k] || 0
    nonGroundHits.push(...r.nonGroundHits)
    worst.push(...r.worst)
    if (r.minAt && (minAt === null || r.minAt.clearance < minAt.clearance)) { minAt = { routeId: r.routeId, ...r.minAt }; minHeadroomM = r.minAt.clearance }
    if (r.minBlockingAt && (minBlockingAt === null || r.minBlockingAt.clearance < minBlockingAt.clearance)) { minBlockingAt = { routeId: r.routeId, ...r.minBlockingAt }; minBlockingHeadroomM = r.minBlockingAt.clearance }
  }
  worst = worst.sort((a, b) => a.clearance - b.clearance).slice(0, 20)
  groundSelfLocalWorst = groundSelfLocalWorst.sort((a, b) => a.clearance - b.clearance).slice(0, 10)
  groundFoldWorst = groundFoldWorst.sort((a, b) => a.clearance - b.clearance).slice(0, 10)
  groundFarRampWorst = groundFarRampWorst.sort((a, b) => a.clearance - b.clearance).slice(0, 10)
  return {
    pass: hits === 0,
    literalPass: hits === 0,
    blockingOnlyPass: nonGroundHits.length === 0,
    method: 'Havok PhysicsEngine.raycast via physicsWorld.instantiateCollisionDocument; membership=CONTACT.probe, collideWith=RAY_MASK, shouldHitTriggers=false; from y0+0.02 to y0+2.0; clearance=hitDistance+0.02; no hit = 2.0 cap',
    thresholdM: 2.0, toleranceM: 0.02, stepM: 0.25, lambdas: [-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75],
    samples, missingGround, hits, minHeadroomM, minAt,
    headroomCapM: 2.0,
    minBlockingHeadroomM, minBlockingAt,
    groundHits, groundHitClasses, groundFoldHits, farGroundHits,
    groundQuadClasses, groundQuadDistHistogram, groundQuadClassComplete, groundCrossCellOverlapHits,
    groundSelfLocalHits: groundQuadClasses.selfLocal,
    groundFarRampHits: groundQuadClasses.farRamp,
    groundUnknownHits: groundQuadClasses.unknown,
    groundSelfLocalWorst, groundFoldWorst, groundFarRampWorst,
    bySemantic, clearanceBuckets: buckets,
    nonGroundHits,
    worst,
    routes,
  }
}

function buildQ09(seamRoutes, portals, stairs, push) {
  const failedFixtures = []
  const warnings = []
  let passCount = 0
  let total = 0
  for (const sr of seamRoutes) {
    total += sr.count
    for (const f of sr.fixtures) {
      if (f.pass) passCount += 1
      else failedFixtures.push({ kind: 'seam', id: sr.routeId + ':' + f.seamCell + ':s=' + f.s, reasons: f.reasons })
      if (f.seamWindowDeltaYWarn) warnings.push({ id: 'Q-09', code: 'seam_window_delta_y_warn', message: 'seam ' + sr.routeId + ':' + f.s + ' window max tick |dY|=' + Math.max(f.forward.seamWindowMaxDeltaY, f.reverse.seamWindowMaxDeltaY) + ' > 0.05 (crossing tick deltaY=' + Math.max(f.forward.crossSeamDeltaY, f.reverse.crossSeamDeltaY) + ' <= 0.05)' })
    }
  }
  for (const f of portals.fixtures) {
    total += 1
    if (f.pass) passCount += 1
    else failedFixtures.push({ kind: 'portal', id: f.portalId + ':' + (f.direction === 1 ? 'forward' : 'reverse'), reasons: f.reasons })
  }
  for (const s of stairs.sections) {
    total += 1
    if (s.pass) passCount += 1
    else failedFixtures.push({ kind: 'stairs', id: s.id, reasons: s.reasons })
  }
  for (const k of ['stairsRail', 'streetSolid']) {
    total += 1
    const f = push[k]
    if (f && f.pass) passCount += 1
    else failedFixtures.push({ kind: 'push', id: k, reasons: (f && f.reasons) || ['missing'] })
  }
  const reasonsHistogram = {}
  for (const f of failedFixtures) for (const r of f.reasons) reasonsHistogram[r] = (reasonsHistogram[r] || 0) + 1
  return {
    pass: failedFixtures.length === 0,
    fixtures: total,
    passCount,
    failedCount: failedFixtures.length,
    failedFixtures,
    reasonsHistogram,
    seams: { routes: seamRoutes, pass: seamRoutes.every((r) => r.pass) },
    portals,
    stairs,
    push,
    warnings,
    note: 'Q-09 is the B2 minimal fixed-tick set only (77 seams + 8 portal directions + 3 stair sections up/down + 2 pushes = 90 fixtures); it does not replace the B6 full 0->sMax->0 round trip. Walk fixtures use the real PlayerController at 60 Hz on collision docs only (no visual GLB, no guide-built collision); guide/centerline from collision ramp rows is used only for steering (allowed by contract 9.7).',
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    console.log('Usage: node tests/b2-collider-qa.mjs [--world public/data/world.v2.b2.json] [--report test-results/b2-collider-qa.json] [--physics-report test-results/b2-collider-physics.json] [--base http://127.0.0.1:4180]')
    return
  }
  const t0 = Date.now()
  const absWorld = resolve(ROOT, args.world)
  const absReport = resolve(ROOT, args.report)
  const absPhysics = resolve(ROOT, args.physicsReport)
  const world = JSON.parse(await readFile(absWorld, 'utf8'))
  const worldUrl = toWorldUrl(absWorld)
  const fixtureUrl = args.base + '/tests/b2-collider-fixture.html'

  console.log('[b2-qa] world ' + relative(ROOT, absWorld).replaceAll('\\', '/') + ' contentHash=' + world.contentHash + ' (url ' + worldUrl + ')')
  console.log('[b2-qa] static QA rebuild...')
  const staticReport = await buildStaticReport({ worldPath: absWorld })
  staticReport.reportPath = relative(ROOT, absReport).replaceAll('\\', '/')
  await mkdir(dirname(absReport), { recursive: true })
  await writeFile(absReport, JSON.stringify(staticReport, null, 2) + '\n')
  console.log('[b2-qa] static: staticPass=' + staticReport.staticPass + ' failures=' + staticReport.failures.length + ' warnings=' + staticReport.warnings.length)

  const { chromium } = await import(PW)
  console.log('[b2-qa] launching chromium: ' + EXE)
  const browser = await chromium.launch({ executablePath: EXE, headless: true })
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } })
  page.setDefaultTimeout(0)
  const consoleErrors = []
  const pageErrors = []
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 600)) })
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 1000)))

  const errors = []
  const call = async (op, ...opArgs) => {
    return await page.evaluate(({ op, opArgs }) => window.__b2qa[op](...opArgs), { op, opArgs })
  }
  let boot = null
  let q05Routes = []
  let q06 = null
  let q08 = null
  let f07 = null
  let seams = []
  let portals = null
  let stairs = null
  let push = null
  try {
    await page.goto(fixtureUrl, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => !!(window && window.__b2qa && window.__b2qa.fixtureVersion), null, { timeout: 60000 })
    console.log('[b2-qa] fixture module loaded; bootstrapping world + 80 docs...')
    boot = await call('bootstrap', worldUrl)
    console.log('[b2-qa] bootstrap: cells=' + boot.cells + ' proxies=' + boot.proxies + ' portals=' + boot.portals + ' hash=' + boot.worldContentHash)

    if (boot.worldContentHash && world.contentHash && boot.worldContentHash !== world.contentHash) {
      errors.push('worldContentHash mismatch: browser ' + boot.worldContentHash + ' != file ' + world.contentHash)
    }

    for (const routeId of ['street', 'stairs', 'full']) {
      const t = Date.now()
      try {
        const r = await call('runQ05', routeId)
        q05Routes.push(r)
        console.log('[b2-qa] Q-05 ' + routeId + ': samples=' + r.samples + ' hits=' + r.hits + ' min=' + r.minHeadroomM + ' (' + (Date.now() - t) + ' ms)')
      } catch (e) {
        errors.push('runQ05(' + routeId + '): ' + String(e && e.message || e).slice(0, 500))
        console.log('[b2-qa] Q-05 ' + routeId + ' ERROR ' + String(e && e.message || e).slice(0, 300))
      }
    }

    try { q06 = await call('runQ06'); console.log('[b2-qa] Q-06 measured: pass=' + q06.pass + ' portals=' + q06.portals.length + ' failing=' + JSON.stringify(q06.failingPortals)) } catch (e) { errors.push('runQ06: ' + String(e && e.message || e).slice(0, 500)) }
    try { q08 = await call('runQ08'); console.log('[b2-qa] Q-08: pass=' + q08.pass + ' failedAssertions=' + JSON.stringify(q08.failedAssertions)) } catch (e) { errors.push('runQ08: ' + String(e && e.message || e).slice(0, 500)) }
    try { f07 = await call('runF07'); console.log('[b2-qa] F-07 dispose: pass=' + f07.pass) } catch (e) { errors.push('runF07: ' + String(e && e.message || e).slice(0, 500)) }

    for (const routeId of ['street', 'stairs', 'full']) {
      const t = Date.now()
      try {
        const r = await call('runQ09Seams', routeId)
        seams.push(r)
        console.log('[b2-qa] Q-09 seams ' + routeId + ': ' + r.aggregate.passCount + '/' + r.count + ' pass; fwd grounded=' + r.aggregate.forwardGroundedRatio + ' rev grounded=' + r.aggregate.reverseGroundedRatio + ' crossDy max=' + r.aggregate.maxCrossSeamDeltaY + ' (' + (Date.now() - t) + ' ms)')
      } catch (e) {
        errors.push('runQ09Seams(' + routeId + '): ' + String(e && e.message || e).slice(0, 500))
        console.log('[b2-qa] Q-09 seams ' + routeId + ' ERROR ' + String(e && e.message || e).slice(0, 300))
      }
    }
    try { portals = await call('runQ09Portals'); console.log('[b2-qa] Q-09 portals: ' + portals.aggregate.passCount + '/' + portals.count + ' pass') } catch (e) { errors.push('runQ09Portals: ' + String(e && e.message || e).slice(0, 500)) }
    try { stairs = await call('runQ09Stairs'); console.log('[b2-qa] Q-09 stairs: ' + JSON.stringify(stairs.aggregate)) } catch (e) { errors.push('runQ09Stairs: ' + String(e && e.message || e).slice(0, 500)) }
    try { push = await call('runQ09Push'); console.log('[b2-qa] Q-09 push: stairsRail=' + (push.stairsRail && push.stairsRail.pass) + ' streetSolid=' + (push.streetSolid && push.streetSolid.pass)) } catch (e) { errors.push('runQ09Push: ' + String(e && e.message || e).slice(0, 500)) }
  } catch (e) {
    errors.push('driver: ' + String(e && e.stack || e).slice(0, 1200))
    console.log('[b2-qa] ERROR ' + String(e && e.stack || e).slice(0, 1200))
  }

  if (consoleErrors.length) errors.push('consoleErrors: ' + consoleErrors.slice(0, 5).join(' | '))
  if (pageErrors.length) errors.push('pageErrors: ' + pageErrors.slice(0, 5).join(' | '))

  const q05 = q05Routes.length === 3 ? combineQ05(q05Routes) : { pass: false, error: 'q05 incomplete: ' + q05Routes.length + '/3 routes', routes: q05Routes }
  const q09 = (seams.length === 3 && portals && stairs && push)
    ? buildQ09(seams, portals, stairs, push)
    : { pass: false, fixtures: 0, failedFixtures: [{ kind: 'harness', id: 'incomplete', reasons: ['q09_incomplete'] }], errors: errors.slice() }
  if (q09 && q09.warnings) { /* warnings passed to merge */ }

  const physics = {
    schemaVersion: 'b2-collider-physics-1',
    generatedAt: new Date().toISOString(),
    durationMs: Date.now() - t0,
    baseUrl: args.base,
    fixtureUrl,
    worldUrl,
    worldContentHash: boot ? boot.worldContentHash : null,
    fixtureVersion: boot ? boot.fixtureVersion : null,
    browser: { name: 'chromium', version: browser.version() },
    counts: boot ? { cells: boot.cells, proxies: boot.proxies, portals: boot.portals, collisionBytes: boot.collisionBytes } : null,
    q05,
    q06,
    q08,
    q09,
    f07Dispose: f07,
    errors,
    warnings: (q09 && q09.warnings) ? q09.warnings : [],
  }

  await mkdir(dirname(absPhysics), { recursive: true })
  await writeFile(absPhysics, JSON.stringify(physics, null, 2) + '\n')
  await browser.close().catch(() => {})

  const merged = mergePhysicsReport(staticReport, physics)
  merged.generatedAt = new Date().toISOString()
  merged.mergedAt = merged.generatedAt
  merged.driverMs = Date.now() - t0
  await writeFile(absReport, JSON.stringify(merged, null, 2) + '\n')

  console.log('')
  console.log(printSummary(merged))
  console.log('')
  console.log('[b2-qa] wrote ' + relative(ROOT, absPhysics).replaceAll('\\', '/') + ' and ' + relative(ROOT, absReport).replaceAll('\\', '/') + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s')
  process.exitCode = merged.pass ? 0 : 1
}

main().catch((err) => { console.error(err && err.stack || err); process.exitCode = 2 })
