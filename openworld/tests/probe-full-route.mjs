/**
 * B1 full-route probe (forward + teleport-back reverse; fixed-tick autopilot).
 *
 * Each run is hash-bound to the world snapshot it was measured against. The JSON written to
 *   test-results/b-full-route-probe.json  (and, by default, a byte-identical copy at
 *   evidence/b-full-route-probe.json)
 * contains: probeVersion / schemaVersion, startedAt / generatedAt / finishedAt, the full
 * route metadata (id, sMin, sMax, cellCount, guide url+schema), worldContentHash,
 * guideSha256 (+ full-file sha256s), and binding.{before,after,served}.
 * Validate it against the current files with:  node scripts/b1-evidence-check.mjs
 *
 * The forward endpoint is NOT hard-coded: stopS = initialState.routeMaxS - 0.7, so the probe
 * follows guide re-parameterisation (sMax changes) automatically. Reverse keeps stopAt 1.0.
 *
 * Env:
 *   OPENWORLD_URL                default http://127.0.0.1:4180
 *   PLAYWRIGHT_MODULE / PLAYWRIGHT_CHROMIUM
 *   B1_PROBE_OUT=<path>          override test-results/b-full-route-probe.json
 *   B1_PROBE_EVIDENCE_OUT=<path> override evidence/b-full-route-probe.json
 *   B1_PROBE_NO_EVIDENCE=1       do not write the evidence mirror
 * When B1_PROBE_OUT is set, the default evidence mirror is skipped (avoids clobbering
 * canonical evidence with ad-hoc runs); set B1_PROBE_EVIDENCE_OUT explicitly if wanted.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  BINDING_SCHEMA,
  DEFAULT_EVIDENCE,
  EVIDENCE_SCHEMA,
  bindingFingerprint,
  bindingSignature,
  captureWorldBinding,
  sha256Hex,
  verifyEvidence,
} from '../scripts/b1-evidence-check.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PROBE_VERSION = '2.0.0'
const PROBE_SCRIPT_SHA256 = sha256Hex(await readFile(fileURLToPath(import.meta.url)))
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const WORLD_PATH = resolve(ROOT, 'public', 'data', 'world.v2.json')
const OUT = process.env.B1_PROBE_OUT
  ? resolve(ROOT, process.env.B1_PROBE_OUT)
  : resolve(ROOT, 'test-results', 'b-full-route-probe.json')
const OUT_EVIDENCE = process.env.B1_PROBE_EVIDENCE_OUT
  ? resolve(ROOT, process.env.B1_PROBE_EVIDENCE_OUT)
  : process.env.B1_PROBE_OUT || process.env.B1_PROBE_NO_EVIDENCE
    ? null
    : DEFAULT_EVIDENCE
const FORWARD_BACKOFF_S = 0.7
const REVERSE_STOP_S = 1.0

const startedAtMs = Date.now()
const startedAt = new Date(startedAtMs).toISOString()
const bindingBefore = await captureWorldBinding({ worldPath: WORLD_PATH })

const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 960, height: 600 } })
const consoleErrors = []; const pageErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)) }); page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 500)))

let ready = false
let initialState = null
let sim = null
let endState = null
let reverse = null
let reverseEndState = null
let served = null
let body = null
let stopS = null
let courtyardStartS = null
let reverseStopS = REVERSE_STOP_S
let readyAt = null
let t0 = null

try {
  await page.goto(BASE + '/?zone=full&mainline=1&quality=standard', { waitUntil: 'domcontentloaded' })
  for (let i = 0; i < 400; i++) { try { ready = !!(await page.evaluate(() => window.__openworld?.state().ready)); if (ready) break } catch {} await page.waitForTimeout(250) }
  // After build-world rewrites public/data, the first page can still see a just-written/stale bundle. Always reload once before measuring.
  if (ready) { await page.reload({ waitUntil: 'domcontentloaded' }); ready = false; for (let i = 0; i < 400; i++) { try { ready = !!(await page.evaluate(() => window.__openworld?.state().ready)); if (ready) break } catch {} await page.waitForTimeout(250) } }

  readyAt = new Date().toISOString()
  t0 = Date.now()
  if (ready) {
    initialState = await page.evaluate(() => { const w = window.__openworld.state(); return { zone: w.zone, s: w.s, screen: w.screen, stats: w.stats, routeMaxS: w.routeMaxS } })
    const routeMaxS = Number(initialState.routeMaxS)
    if (!Number.isFinite(routeMaxS) || routeMaxS <= 0) throw new Error('invalid initialState.routeMaxS: ' + JSON.stringify(initialState.routeMaxS))
    stopS = routeMaxS - FORWARD_BACKOFF_S

    // Verify the manifest digest served to the page matches the files read by this script.
    served = await page.evaluate(async (routeId) => {
      try {
        const res = await fetch('./data/world.v2.json?b1probe=' + Date.now(), { cache: 'no-store' })
        const text = await res.text()
        const m = JSON.parse(text)
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(m.routes)))
        const recomputed = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16)
        const r = (m.routes || []).find((x) => x.id === routeId)
        return { checked: true, httpStatus: res.status, contentHash: m.contentHash, recomputed, selfConsistent: recomputed === m.contentHash, routeId, routeMaxS: r?.sMax ?? null, courtyardSMax: typeof r?.courtyardSMax === 'number' ? r.courtyardSMax : null, routeGuideSha256: r?.guide?.sha256 ?? null, guideUrl: r?.guide?.url ?? null }
      } catch (e) { return { checked: false, error: String(e) } }
    }, initialState.zone)

    // P2 B courtyard cut: the walk starts at the Daimiao courtyard exit (courtyardSMax, s~284) — no route collision exists for s < courtyardSMax.
    courtyardStartS = served && typeof served.courtyardSMax === 'number' ? served.courtyardSMax : null
    if (courtyardStartS != null) { await page.evaluate((s) => window.__openworld.teleportAtS(s), courtyardStartS); await page.waitForTimeout(400) }
    reverseStopS = courtyardStartS != null ? courtyardStartS : REVERSE_STOP_S
    sim = await page.evaluate((stopAt) => window.__openworld.simulate(6000, { stopAt, lookAhead: 1.5 }).then((r) => ({ ok: r.ok, reachedStopAt: r.reachedStopAt, startS: r.startS, endS: r.endS, simulatedTicks: r.simulatedTicks, groundedTicks: r.groundedTicks, ungroundedTicks: r.ungroundedTicks, fallRespawns: r.fallRespawns, stuck: r.stuck, stuckAtS: r.stuckAtS, traceTail: r.trace.slice(-30) })), stopS)
    endState = await page.evaluate(() => { const w = window.__openworld.state(); return { s: w.s, y: w.y, screen: w.screen, streaming: w.streaming, errors: window.__openworld.errors(), perf: window.__openworld.perf() } })
    // Reverse walk: teleport to the far end, then simulate with direction -1 toward s=1.
    await page.evaluate((s) => window.__openworld.teleportAtS(s), stopS)
    await page.waitForTimeout(400)
    reverse = await page.evaluate((stopAt) => window.__openworld.simulate(6000, { stopAt, lookAhead: 1.5, direction: -1 }).then((r) => ({ ok: r.ok, reachedStopAt: r.reachedStopAt, startS: r.startS, endS: r.endS, simulatedTicks: r.simulatedTicks, groundedTicks: r.groundedTicks, ungroundedTicks: r.ungroundedTicks, fallRespawns: r.fallRespawns, stuck: r.stuck, stuckAtS: r.stuckAtS, traceTail: r.trace.slice(-30) })), reverseStopS)
    reverseEndState = await page.evaluate(() => { const w = window.__openworld.state(); return { s: w.s, y: w.y, screen: w.screen, streaming: w.streaming, errors: window.__openworld.errors() } })
  } else {
    body = (await page.locator('body').innerText()).slice(0, 900)
  }
} finally {
  await browser.close()
}

const bindingAfter = await captureWorldBinding({ worldPath: WORLD_PATH })
const finishedAtMs = Date.now()
const finishedAt = new Date(finishedAtMs).toISOString()
const elapsedMs = t0 == null ? null : finishedAtMs - t0
const totalElapsedMs = finishedAtMs - startedAtMs

const bindingStable = bindingFingerprint(bindingBefore) === bindingFingerprint(bindingAfter)
const servedMatchesDisk = !!(served && served.checked && served.contentHash === bindingAfter.world.contentHash && served.recomputed === bindingAfter.world.contentHash && served.selfConsistent === true)
const servedMatchesInitialState = !!(served && served.checked && initialState && served.routeMaxS === initialState.routeMaxS && served.routeGuideSha256 === bindingAfter.guide.sha256 && served.guideUrl === bindingAfter.guide.url)
const guideHashConsistent = bindingAfter.guide.sha256 === bindingAfter.guide.fileSha256.slice(0, 16) && bindingAfter.guide.bytes === bindingAfter.guide.recordBytes && bindingAfter.world.contentHashSelfConsistent === true
const zoneMatchesRoute = !ready || initialState?.zone === bindingAfter.route.id
const bindingOk = ready && bindingStable && servedMatchesDisk && servedMatchesInitialState && guideHashConsistent && zoneMatchesRoute

const servedOut = served
  ? { ...served, matchesDisk: servedMatchesDisk, matchesInitialState: servedMatchesInitialState }
  : { checked: false, error: ready ? 'served manifest not captured' : 'page not ready', matchesDisk: false, matchesInitialState: false }

const summary = {
  schemaVersion: EVIDENCE_SCHEMA,
  probeVersion: PROBE_VERSION,
  probeScriptSha256: PROBE_SCRIPT_SHA256,
  generatedAt: finishedAt,
  startedAt,
  readyAt,
  finishedAt,
  elapsedMs,
  totalElapsedMs,
  baseUrl: BASE,
  routeId: bindingAfter.route.id,
  route: {
    ...bindingAfter.route,
    guideUrl: bindingAfter.guide.url,
    guideSchemaVersion: bindingAfter.guide.schemaVersion,
  },
  worldContentHash: bindingAfter.world.contentHash,
  worldV2Sha256: bindingAfter.world.sha256,
  guideSha256: bindingAfter.guide.sha256,
  guideFileSha256: bindingAfter.guide.fileSha256,
  stopAt: { forward: stopS, reverse: reverseStopS, forwardBackoffS: FORWARD_BACKOFF_S, courtyardStartS },
  courtyardStartS,
  binding: {
    schemaVersion: BINDING_SCHEMA,
    capturedAt: bindingAfter.capturedAt,
    stableDuringProbe: bindingStable,
    ok: bindingOk,
    before: bindingSignature(bindingBefore),
    after: bindingSignature(bindingAfter),
    served: servedOut,
    world: bindingAfter.world,
    guide: bindingAfter.guide,
    route: bindingAfter.route,
  },
  ready,
}
if (ready) Object.assign(summary, { initialState, sim, endState, reverse, reverseEndState, consoleErrors, pageErrors })
else Object.assign(summary, { consoleErrors, pageErrors, body })

console.log(JSON.stringify(summary).slice(0, 4000))

const json = JSON.stringify(summary, null, 2) + '\n'
await mkdir(dirname(OUT), { recursive: true })
await writeFile(OUT, json)
if (OUT_EVIDENCE && resolve(OUT_EVIDENCE) !== resolve(OUT)) {
  await mkdir(dirname(OUT_EVIDENCE), { recursive: true })
  await writeFile(OUT_EVIDENCE, json)
}

// Self-check what was just written against the files on disk (also covers the twin copy).
const verifyPath = OUT_EVIDENCE ?? OUT
const twinPath = OUT_EVIDENCE && resolve(OUT_EVIDENCE) === resolve(DEFAULT_EVIDENCE) ? OUT : null
const verification = await verifyEvidence({ evidencePath: verifyPath, worldPath: WORLD_PATH, twinPath })
console.log('B1-EVIDENCE-CHECK: ' + (verification.ok ? 'PASS' : 'FAIL') + ' (' + verification.checks.filter((c) => c.ok).length + '/' + verification.checks.length + ' checks)')
for (const f of verification.checks.filter((c) => !c.ok)) console.log('  FAIL ' + f.id + ' - ' + f.detail)
for (const w of verification.warnings) console.log('  WARN ' + w)

if (!bindingOk || !verification.ok) process.exitCode = 1
