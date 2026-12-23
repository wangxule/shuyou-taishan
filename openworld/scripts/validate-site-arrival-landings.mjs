#!/usr/bin/env node
/**
 * W24 (task-142) — live walkability validation for the outside-gate arrival landings.
 *
 * Geometry alone (capsule clearance + LOS) is not enough: a clear spot can still sit on a
 * collision seam where the player capsule jitters (e.g. 钟天门 s=5984.7). This script boots the
 * real app in Chrome, teleports to each ranked candidate, waits for the s-window site stream to
 * bring the landmark + collision in, then runs the real autopilot:
 *   - simulate(3 s) forward: must move >= 1.5 m, stay grounded, no fall, not stuck;
 *   - simulate(60 s, stopAt station.s): must reach the station anchor.
 * The first candidate that passes becomes the final landing in
 *   world-src/panorama/site-arrival-landings.json
 * and the validation evidence goes to evidence/pano-w24/site-arrival-landing-validation.json.
 *
 * Usage: OPENWORLD_URL=http://127.0.0.1:4195 node scripts/validate-site-arrival-landings.mjs [--write]
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const WRITE = process.argv.includes('--write')
const OUT = resolve(ROOT, 'evidence/pano-w24/site-arrival-landing-validation.json')
const LANDINGS_PATH = resolve(ROOT, 'world-src/panorama/site-arrival-landings.json')
const CANDIDATES_PATH = resolve(ROOT, 'evidence/pano-w24/site-arrival-landing-candidates.json')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)

const world = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v3.json'), 'utf8'))
const attrById = new Map(world.attractions.map((a) => [a.stationId, a]))
const doc = JSON.parse(readFileSync(LANDINGS_PATH, 'utf8'))
const candDoc = JSON.parse(readFileSync(CANDIDATES_PATH, 'utf8'))
const ids = Object.keys(doc.landings)

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const consoleErrors = []
const pageErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 400)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 400)))
const waitFor = async (pred, timeout = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(80) } return false }

await page.goto(BASE + '/?quality=standard&w24validate=' + Date.now(), { waitUntil: 'domcontentloaded' })
const ready = await waitFor(() => page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready)), 180000)
if (!ready) { console.error('not ready'); process.exit(2) }
await page.evaluate(() => window.__openworld.startForTest())
await page.waitForTimeout(400)

const rows = []
let failed = 0
for (const id of ids) {
  const station = attrById.get(id)
  const candidates = candDoc.candidates[id] || []
  const tried = []
  let chosen = null
  for (let ci = 0; ci < candidates.length; ci++) {
    const c = candidates[ci]
    await page.evaluate((s) => window.__openworld.teleportAtS(s), c.s)
    const loaded = await waitFor(() => page.evaluate((sid) => { const ss = window.__openworld.siteStream(); return ss.loadedVisual.includes(sid) && ss.loadedCollision.includes(sid) && ss.loading.length === 0 && !ss.loading.includes(sid) }, id), 40000)
    await page.waitForTimeout(500)
    const s0 = await page.evaluate(() => window.__openworld.state())
    let sim = null
    let reached = null
    if (loaded && s0.grounded) {
      sim = await page.evaluate(() => window.__openworld.simulate(3, { lookAhead: 1.5 }))
      const walkOk = sim.ok === true && sim.endS - sim.startS >= 1.5 && sim.fallRespawns === 0 && sim.stuck === false
      if (walkOk) {
        reached = await page.evaluate((stopAt) => window.__openworld.simulate(60, { stopAt, lookAhead: 1.5 }), station.s - 0.3)
      }
      const rec = { ci, s: c.s, loaded, grounded0: s0.grounded, dS3: +(sim.endS - sim.startS).toFixed(2), walkOk, reached: reached ? !!reached.reachedStopAt : false, reachEndS: reached ? reached.endS : null, fall: reached ? reached.fallRespawns : sim.fallRespawns, stuck: sim.stuck, grounded3: sim.groundedTicks, ungrounded3: sim.ungroundedTicks }
      tried.push(rec)
      if (walkOk && reached && reached.reachedStopAt === true && reached.fallRespawns === 0) { chosen = { ...c, validated: { forwardWalk: true, reachesAnchor: true, dS3: rec.dS3, reachEndS: rec.reachEndS, walkTries: tried.length } }; break }
    } else {
      tried.push({ ci, s: c.s, loaded, grounded0: s0.grounded, walkOk: false })
    }
    // failed -> try next candidate (stream tick will settle on the new s next iteration)
  }
  if (chosen) {
    doc.landings[id] = chosen
    console.log('OK  ', id.padEnd(13), 'candidate #' + tried.length + ' s=' + chosen.s + ' d=' + chosen.dAnchorM + ' tries=' + tried.length)
    rows.push({ stationId: id, ok: true, chosenS: chosen.s, dAnchorM: chosen.dAnchorM, tries: tried })
  } else {
    failed++
    console.log('FAIL', id, JSON.stringify(tried.slice(0, 3)))
    rows.push({ stationId: id, ok: false, tries: tried })
  }
}

const report = { schemaVersion: 'site-arrival-landing-validation-1', generatedAt: new Date().toISOString(), base: BASE, ok: failed === 0, count: ids.length, failed, rows, consoleErrors, pageErrors }
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
if (WRITE && failed === 0) {
  doc.validation = { validatedAt: report.generatedAt, validator: 'scripts/validate-site-arrival-landings.mjs', method: 'real app autopilot: teleport -> stream load -> simulate(3s) forward -> simulate(60s stopAt station.s); first passing ranked candidate' }
  writeFileSync(LANDINGS_PATH, JSON.stringify(doc, null, 2) + '\n')
  console.log('wrote ' + LANDINGS_PATH)
}
console.log('\nVALIDATION ' + (failed === 0 ? 'PASS' : 'FAIL') + ' ' + (ids.length - failed) + '/' + ids.length + ' → ' + OUT)
await browser.close()
process.exit(failed === 0 ? 0 : 1)
