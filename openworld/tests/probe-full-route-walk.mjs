/**
 * B1 G6 walk extras probe: per-tick trace + continuous round trip + robustness.
 *
 * One browser session against ?zone=full&quality=standard:
 *   1. simulate(..., { roundTrip: true, traceEvery: 1 }) from the spawn (s~1):
 *      forward to routeMaxS-0.7, turn around in place, walk back to s<=1.0.
 *      No teleport between the legs. The full per-tick trace
 *      (tick,t,s,x,y,z,lateral,grounded,speed,cell) is gzipped (first line is a
 *      JSON header, following lines are JSON rows in header.fields order) and
 *      written to evidence/b-full-route-walk-trace.json.gz.
 *   2. Robustness variants, each a full-route forward walk after a documented
 *      teleport-setup at s=1 (or s=1 + lateral offset):
 *        baseline (lookAhead 1.5, 60 Hz), lookAhead 1.0 / 1.8 / 2.0,
 *        lateral +0.6 / -0.6 m, 33 fps display pacing (FixedStepClock, 60 Hz ticks).
 *
 * Output: evidence/b-full-route-walk-extras.json (+ byte-identical twin in
 * test-results/). Validate with: node scripts/validate-walk-extras.mjs --json
 *
 * Env: OPENWORLD_URL, PLAYWRIGHT_MODULE, PLAYWRIGHT_CHROMIUM,
 *      B1_WALK_OUT / B1_WALK_TRACE_OUT (override outputs; twin is then skipped).
 */
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import {
  bindingFingerprint,
  bindingSignature,
  captureWorldBinding,
  sha256Hex,
} from '../scripts/b1-evidence-check.mjs'
import { verifyWalkExtras } from '../scripts/validate-walk-extras.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const WORLD_PATH = resolve(ROOT, 'public', 'data', 'world.v2.json')
const OUT = process.env.B1_WALK_OUT ? resolve(ROOT, process.env.B1_WALK_OUT) : resolve(ROOT, 'evidence', 'b-full-route-walk-extras.json')
const OUT_TRACE = process.env.B1_WALK_TRACE_OUT ? resolve(ROOT, process.env.B1_WALK_TRACE_OUT) : resolve(ROOT, 'evidence', 'b-full-route-walk-trace.json.gz')
const OUT_TWIN = process.env.B1_WALK_OUT ? null : resolve(ROOT, 'test-results', 'b-full-route-walk-extras.json')
const rel = (abs) => relative(ROOT, abs).split(sep).join('/')
const FORWARD_BACKOFF_S = 0.7
const RETURN_STOP_S = 1.0
const BASELINE_LOOKAHEAD = 1.5
const TRACE_FIELDS = ['tick', 't', 's', 'x', 'y', 'z', 'lateral', 'grounded', 'speed', 'cell']
const ROBUSTNESS = [
  { id: 'baseline-la1.5', kind: 'baseline', lookAhead: 1.5, lateralOffset: 0, fps: null, description: 'baseline lookAhead 1.5, 60 Hz, centred start' },
  { id: 'lookAhead-1.0', kind: 'lookAhead', lookAhead: 1.0, lateralOffset: 0, fps: null, description: 'shorter look-ahead 1.0 m' },
  { id: 'lookAhead-1.8', kind: 'lookAhead', lookAhead: 1.8, lateralOffset: 0, fps: null, description: 'longer look-ahead 1.8 m' },
  { id: 'lookAhead-2.0', kind: 'lookAhead', lookAhead: 2.0, lateralOffset: 0, fps: null, description: 'longer look-ahead 2.0 m' },
  { id: 'lateral-plus-0.6', kind: 'lateral', lookAhead: 1.5, lateralOffset: 0.6, fps: null, description: 'start 0.6 m right of the centreline' },
  { id: 'lateral-minus-0.6', kind: 'lateral', lookAhead: 1.5, lateralOffset: -0.6, fps: null, description: 'start 0.6 m left of the centreline' },
  { id: 'fps-33', kind: 'fps', lookAhead: 1.5, lateralOffset: 0, fps: 33, description: '33 fps display frame pacing, fixed 60 Hz physics ticks' },
]

const startedAtMs = Date.now()
const startedAt = new Date(startedAtMs).toISOString()
const bindingBefore = await captureWorldBinding({ worldPath: WORLD_PATH })

const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 960, height: 600 } })
try { await page.routeWebSocket('**', ws => ws.close()) } catch { /* W25: block Vite HMR reloads during long probe when other agents edit src */ }
const consoleErrors = []
const pageErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 500)))

let ready = false
let initialState = null
let routeMaxS = null
let stopS = null
let courtyardStartS = null
let served = null
let roundTrip = null
let traceMeta = null
let variants = []
let endState = null
let readyAt = null
let t0 = null
let body = null
let gzBuf = null
let roundTripWallMs = null

try {
  await page.goto(BASE + '/?zone=full&mainline=1&quality=standard', { waitUntil: 'domcontentloaded' })
  for (let i = 0; i < 400; i++) { try { ready = !!(await page.evaluate(() => window.__openworld?.state().ready)); if (ready) break } catch {} await page.waitForTimeout(250) }
  // Reload once so a page built before the latest world write is never measured.
  if (ready) {
    await page.reload({ waitUntil: 'domcontentloaded' })
    ready = false
    for (let i = 0; i < 400; i++) { try { ready = !!(await page.evaluate(() => window.__openworld?.state().ready)); if (ready) break } catch {} await page.waitForTimeout(250) }
  }
  readyAt = new Date().toISOString()
  t0 = Date.now()
  if (ready) {
    initialState = await page.evaluate(() => { const w = window.__openworld.state(); return { zone: w.zone, s: w.s, screen: w.screen, stats: w.stats, routeMaxS: w.routeMaxS } })
    routeMaxS = Number(initialState.routeMaxS)
    if (!Number.isFinite(routeMaxS) || routeMaxS <= 0) throw new Error('invalid initialState.routeMaxS: ' + JSON.stringify(initialState.routeMaxS))
    stopS = routeMaxS - FORWARD_BACKOFF_S

    served = await page.evaluate(async (routeId) => {
      try {
        const res = await fetch('./data/world.v2.json?b1walk=' + Date.now(), { cache: 'no-store' })
        const text = await res.text()
        const m = JSON.parse(text)
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(m.routes)))
        const recomputed = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16)
        const r = (m.routes || []).find((x) => x.id === routeId)
        return { checked: true, httpStatus: res.status, contentHash: m.contentHash, recomputed, selfConsistent: recomputed === m.contentHash, routeId, routeMaxS: r?.sMax ?? null, courtyardSMax: typeof r?.courtyardSMax === 'number' ? r.courtyardSMax : null, routeGuideSha256: r?.guide?.sha256 ?? null, guideUrl: r?.guide?.url ?? null }
      } catch (e) { return { checked: false, error: String(e) } }
    }, initialState.zone)

    // P2 B courtyard cut: walk starts at the Daimiao courtyard exit (courtyardSMax, s~284) — no route collision for s < courtyardSMax.
    courtyardStartS = served && typeof served.courtyardSMax === 'number' ? served.courtyardSMax : null
    if (courtyardStartS != null) { await page.evaluate((s) => window.__openworld.teleportAtS(s), courtyardStartS); await page.waitForTimeout(400) }
    const walkStartS = courtyardStartS != null ? courtyardStartS : 1.0
    // ---- 1. ONE continuous round trip (courtyard exit -> sMax -> courtyard exit), per-tick trace ----
    const rt0 = Date.now()
    const rt = await page.evaluate(async (args) => {
      const r = await window.__openworld.simulate(10000, {
        stopAt: args.stopAt,
        lookAhead: args.lookAhead,
        direction: 1,
        traceEvery: 1,
        roundTrip: true,
        returnStopAt: args.returnStopAt,
      })
      const trace = r.trace
      const fields = args.fields
      const lines = new Array(trace.length)
      for (let i = 0; i < trace.length; i++) {
        const q = trace[i]
        lines[i] = JSON.stringify([q.tick, q.t, q.s, q.x, q.y, q.z, q.lateral, q.grounded ? 1 : 0, q.speed, q.cell])
      }
      const header = JSON.stringify({ schemaVersion: 'b1-walk-trace-1', fields: fields, rows: trace.length, tickHz: 60, roundTrip: true, lookAhead: args.lookAhead, stopAt: args.stopAt, returnStopAt: args.returnStopAt })
      const text = header + '\n' + lines.join('\n')
      const gz = await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
      const bytes = new Uint8Array(gz)
      let bin = ''
      const CH = 0x8000
      for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH))
      window.__walkTraceB64 = btoa(bin)
      const summary = {}
      for (const k of Object.keys(r)) if (k !== 'trace') summary[k] = r[k]
      return { summary: summary, traceRows: trace.length, textBytes: text.length, gzBytes: bytes.length, b64Len: window.__walkTraceB64.length, fields: fields }
    }, { stopAt: stopS, returnStopAt: walkStartS, lookAhead: BASELINE_LOOKAHEAD, fields: TRACE_FIELDS })
    roundTripWallMs = Date.now() - rt0

    const b64Chunks = []
    const B64_CHUNK = 4 * 1024 * 1024
    for (let off = 0; off < rt.b64Len; off += B64_CHUNK) {
      b64Chunks.push(await page.evaluate(([o, n]) => window.__walkTraceB64.slice(o, o + n), [off, Math.min(B64_CHUNK, rt.b64Len - off)]))
    }
    gzBuf = Buffer.from(b64Chunks.join(''), 'base64')
    await page.evaluate(() => { window.__walkTraceB64 = '' })
    if (gzBuf.length !== rt.gzBytes) throw new Error('trace base64 transfer size mismatch: ' + gzBuf.length + ' vs ' + rt.gzBytes)

    // Decode once here to prove the artifact is valid before writing it.
    const raw = gunzipSync(gzBuf).toString('utf8')
    const nl = raw.indexOf('\n')
    const trHeader = JSON.parse(raw.slice(0, nl))
    const trLines = raw.slice(nl + 1).split('\n')
    if (trHeader.rows !== rt.traceRows || trLines.length !== rt.traceRows) throw new Error('trace row count mismatch: header=' + trHeader.rows + ' lines=' + trLines.length + ' traceRows=' + rt.traceRows)

    roundTrip = Object.assign({}, rt.summary, {
      lookAhead: BASELINE_LOOKAHEAD,
      roundTrip: true,
      direction: 1,
      teleports: 0,
      requestedSeconds: rt.summary.requestedSeconds,
      durationMs: roundTripWallMs,
      consoleErrorsDuring: consoleErrors.length,
      pageErrorsDuring: pageErrors.length,
    })
    traceMeta = {
      path: rel(OUT_TRACE),
      format: 'jsonl+gzip (line 1: JSON header; following lines: JSON rows in header.fields order)',
      gzip: true,
      sha256: sha256Hex(gzBuf),
      bytes: gzBuf.length,
      textBytes: rt.textBytes,
      rows: rt.traceRows,
      fields: rt.fields,
    }

    // ---- 2. robustness variants (each starts from a documented setup) ----
    for (const v of ROBUSTNESS) {
      const ceBefore = consoleErrors.length
      const peBefore = pageErrors.length
      const setup = await page.evaluate(([s, lat]) => { const w = window.__openworld.teleportAtS(s, lat); return { s: w.s, lateral: w.lateral, x: w.x, z: w.z, y: w.y } }, [walkStartS, v.lateralOffset])
      const v0 = Date.now()
      const r = await page.evaluate(async (args) => {
        const opts = { stopAt: args.stopAt, lookAhead: args.lookAhead, traceEvery: 60 }
        if (args.fps) opts.fps = args.fps
        const r = await window.__openworld.simulate(6000, opts)
        return {
          ok: r.ok, reachedStopAt: r.reachedStopAt, startS: r.startS, endS: r.endS,
          simulatedTicks: r.simulatedTicks, groundedTicks: r.groundedTicks, ungroundedTicks: r.ungroundedTicks,
          fallRespawns: r.fallRespawns, stuck: r.stuck, stuckAtS: r.stuckAtS,
          tickHz: r.tickHz, frameFps: r.frameFps, frames: r.frames, clockDroppedTicks: r.clockDroppedTicks,
          minY: r.minY, maxY: r.maxY,
        }
      }, { stopAt: stopS, lookAhead: v.lookAhead, fps: v.fps })
      variants.push(Object.assign({}, v, {
        setup: { teleportAtS: walkStartS, lateralOffset: v.lateralOffset, startS: setup.s, startLateral: setup.lateral, startX: setup.x, startZ: setup.z },
        durationMs: Date.now() - v0,
        consoleErrorsDuring: consoleErrors.length - ceBefore,
        pageErrorsDuring: pageErrors.length - peBefore,
      }, r))
    }

    endState = await page.evaluate(() => { const w = window.__openworld.state(); return { s: w.s, y: w.y, x: w.x, z: w.z, screen: w.screen, streaming: w.streaming, errors: window.__openworld.errors(), perf: window.__openworld.perf() } })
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
  ? Object.assign({}, served, { matchesDisk: servedMatchesDisk, matchesInitialState: servedMatchesInitialState })
  : { checked: false, error: ready ? 'served manifest not captured' : 'page not ready', matchesDisk: false, matchesInitialState: false }

if (gzBuf) {
  mkdirSync(dirname(OUT_TRACE), { recursive: true })
  writeFileSync(OUT_TRACE, gzBuf)
}

const summary = {
  schemaVersion: 'b1-walk-extras-1',
  probeVersion: '1.0.0',
  generator: 'tests/probe-full-route-walk.mjs',
  generatedAt: finishedAt,
  startedAt,
  readyAt,
  finishedAt,
  elapsedMs,
  totalElapsedMs,
  baseUrl: BASE,
  ready,
  routeId: bindingAfter.route.id,
  route: {
    id: bindingAfter.route.id,
    sMin: bindingAfter.route.sMin,
    sMax: bindingAfter.route.sMax,
    cellCount: bindingAfter.route.cellCount,
    guideUrl: bindingAfter.guide.url,
    guideSchemaVersion: bindingAfter.guide.schemaVersion,
  },
  worldContentHash: bindingAfter.world.contentHash,
  worldV2Sha256: bindingAfter.world.sha256,
  guideSha256: bindingAfter.guide.sha256,
  guideFileSha256: bindingAfter.guide.fileSha256,
  stopAt: { forward: stopS, return: courtyardStartS != null ? courtyardStartS : RETURN_STOP_S, forwardBackoffS: FORWARD_BACKOFF_S, courtyardStartS },
  courtyardStartS,
  baselineLookAhead: BASELINE_LOOKAHEAD,
  tickHz: 60,
  binding: {
    schemaVersion: bindingAfter.bindingSchemaVersion || 'b1-evidence-binding-1',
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
  initialState,
}

if (ready) {
  Object.assign(summary, {
    continuousRoundTrip: roundTrip,
    trace: traceMeta,
    robustness: {
      definition: 'full-route forward walks (stopAt = sMax - 0.7, startS = courtyardSMax ~284) from a documented teleport setup (P2 courtyard cut: courtyard free-roam is covered by panorama-e2e)',
      baselineLookAhead: BASELINE_LOOKAHEAD,
      variantCount: variants.length,
      variants: variants,
      allPass: variants.length > 0 && variants.every((v) => v.ok === true && v.reachedStopAt === true && v.stuck === false && v.fallRespawns === 0 && v.consoleErrorsDuring === 0 && v.pageErrorsDuring === 0),
    },
    endState,
    consoleErrors,
    pageErrors,
  })
} else {
  Object.assign(summary, { body, consoleErrors, pageErrors })
}

console.log(JSON.stringify(summary).slice(0, 4000))

const json = JSON.stringify(summary, null, 2) + '\n'
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, json)
if (OUT_TWIN) {
  mkdirSync(dirname(OUT_TWIN), { recursive: true })
  writeFileSync(OUT_TWIN, json)
}

// Self-check against the current snapshot (same validator the gate runs).
const verification = await verifyWalkExtras({ evidencePath: OUT, worldPath: WORLD_PATH })
console.log('WALK-EXTRAS-CHECK: ' + (verification.ok ? 'PASS' : 'FAIL') + ' (' + verification.checks.filter((c) => c.ok).length + '/' + verification.checks.length + ' checks)')
for (const f of verification.checks.filter((c) => !c.ok)) console.log('  FAIL ' + f.id + ' - ' + f.detail)
if (!ready || !bindingOk || !verification.ok) process.exitCode = 1