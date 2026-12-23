/**
 * W48 — `?merged=1` merged-static-world preview entry e2e (REAL app, headless Chrome).
 *
 *   A. default entry (no flag): contentHash stays 797d (world.v2.json), mergedStations 0,
 *      start-screen link 融合世界预览 -> ?merged=1, title unchanged.
 *   B. ?merged=1: world.v2.merged.json (7ebc...) + world.v3.merged.json loaded; 26 mergedStations;
 *      title/chip/back-link/merged-preserving links; 0 errors; #start-btn -> playing.
 *   C. teleport 1892.6 (full-009): visualLoaded full-009 (merged gltf+textures), siteStream.loadedVisual []
 *      (no duplicate landmark LOD0), loadedCollision kept, landmarkRuntime stations 0, merged landmark meshes >0,
 *      walk 30 ticks > 0.3m / 0 fall.
 *   D. teleport 9168.2 (full-061): visualLoaded full-061, collision bixiaci, loadedVisual [].
 *   E. 返回默认世界 link -> default entry again (797d, mergedStations 0).
 *
 * Usage: OPENWORLD_URL=http://127.0.0.1:4180 node tests/pano-w48-merged-preview-e2e.mjs
 * Writes evidence/pano-w48/merged-preview-e2e.json
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.PANO_W48_E2E_OUT || resolve(ROOT, 'evidence/pano-w48/merged-preview-e2e.json')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)
mkdirSync(dirname(OUT), { recursive: true })

const worldV2 = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v2.json'), 'utf8'))
const meta = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v2.merged.meta.json'), 'utf8'))
const defaultHash = worldV2.contentHash
const mergedHash = meta.mergedContentHash
const checks = [], samples = {}, consoleErrors = [], pageErrors = []
function check(id, ok, detail) { checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 700) }); console.log((ok ? 'PASS ' : 'FAIL ') + id + (detail != null ? ' — ' + String(detail).slice(0, 220) : '')) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
async function openApp(query, label) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } }); const page = await ctx.newPage()
  try { await page.routeWebSocket('**', (ws) => ws.close()) } catch { /* older playwright */ }
  const ce = [], pe = []
  page.on('console', (m) => { if (m.type() === 'error' && !/failed to connect to websocket/i.test(m.text())) ce.push(m.text().slice(0, 400)) })
  page.on('pageerror', (e) => pe.push(String(e).slice(0, 500)))
  const t0 = Date.now()
  await page.goto(BASE + '/' + query + (query.includes('?') ? '&' : '?') + 'run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  let ready = false; const deadline = Date.now() + 300000
  while (Date.now() < deadline) { try { if (await page.evaluate(() => !!window.__openworld?.state?.().ready)) { ready = true; break } } catch { /* nav */ } await page.waitForTimeout(200) }
  samples.runs = samples.runs || {}; samples.runs[label] = { url: query, ready, bootMs: Date.now() - t0 }
  consoleErrors.push(...ce.map((x) => label + ': ' + x)); pageErrors.push(...pe.map((x) => label + ': ' + x))
  return { ctx, page, ready, ce, pe }
}
async function waitFor(page, fn, timeout = 200000, step = 400) { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await fn()) return Math.round(Date.now() - t0) } catch { /* retry */ } await page.waitForTimeout(step) } return -1 }

let failed = false
try {
  // ---------------- A. default entry ----------------
  const def = await openApp('?', 'default')
  const d = await def.page.evaluate(() => { const ow = window.__openworld, ss = ow.siteStream(); const pv = document.querySelector('#merged-preview-link'); return { hash: window.__openworldApp.worldDb.manifest.contentHash, merged: ss?.mergedStations?.length ?? -1, pv: pv ? { text: pv.textContent, href: pv.getAttribute('href') } : null, title: document.title, errs: ow.errors?.() || [] } })
  samples.default = d
  check('A.ready', def.ready, 'boot ' + samples.runs.default.bootMs + ' ms')
  check('A.defaultWorldHash', d.hash === defaultHash, d.hash + ' vs ' + defaultHash)
  check('A.noMergedStations', d.merged === 0, 'mergedStations=' + d.merged)
  check('A.previewLink', !!d.pv && d.pv.text === '融合世界预览' && d.pv.href === '?merged=1', JSON.stringify(d.pv))
  check('A.titleUnchanged', d.title === '数游泰山 · 泰山御道 · 一日登顶', d.title)
  check('A.noErrors', def.ce.length === 0 && def.pe.length === 0 && d.errs.length === 0, JSON.stringify([def.ce.slice(0, 2), def.pe.slice(0, 2), d.errs.slice(0, 2)]))
  await def.ctx.close()

  // ---------------- B. ?merged=1 entry ----------------
  const app = await openApp('?merged=1', 'merged')
  const page = app.page
  const b = await page.evaluate(() => { const ow = window.__openworld, ss = ow.siteStream(); const pv = document.querySelector('#merged-preview-link'); const ml = document.querySelector('#zone-link-mainline'); const ql = document.querySelector('#quality-switch'); return { hash: window.__openworldApp.worldDb.manifest.contentHash, merged: ss?.mergedStations || [], pv: pv ? { text: pv.textContent, href: pv.getAttribute('href') } : null, ml: ml ? ml.getAttribute('href') : null, ql: ql ? ql.getAttribute('href') : null, title: document.title, chip: document.querySelector('#start-zone-chip')?.textContent || '', errs: ow.errors?.() || [] } })
  samples.merged = b
  check('B.ready', app.ready, 'boot ' + samples.runs.merged.bootMs + ' ms')
  check('B.mergedWorldHash', b.hash === mergedHash, b.hash + ' vs ' + mergedHash)
  check('B.mergedStations26', b.merged.length === 26 && b.merged.includes('daimiao') && b.merged.includes('riguanfeng'), 'n=' + b.merged.length)
  check('B.title', b.title === '数游泰山 · 融合世界预览', b.title)
  check('B.chipBadge', b.chip.includes('融合世界预览'), b.chip)
  check('B.backLink', !!b.pv && b.pv.text === '返回默认世界' && b.pv.href === '?', JSON.stringify(b.pv))
  check('B.linksKeepMerged', !!b.ml && b.ml.includes('merged=1') && !!b.ql && b.ql.includes('merged=1'), JSON.stringify({ ml: b.ml, ql: b.ql }))
  check('B.noErrors', app.ce.length === 0 && app.pe.length === 0 && b.errs.length === 0, JSON.stringify([app.ce.slice(0, 2), app.pe.slice(0, 2), b.errs.slice(0, 2)]))
  await page.click('#start-btn')
  const started = await waitFor(page, async () => (await page.evaluate(() => window.__openworld.state().screen)) === 'playing', 60000)
  check('B.startClick', started >= 0, 'playing after ' + started + ' ms')

  // ---------------- C. merged chunk full-009 at s=1892.6 ----------------
  await page.evaluate(() => window.__openworld.teleportAtS(1892.6, 0))
  const t9 = await waitFor(page, async () => (await page.evaluate(() => window.__openworld.state().streaming?.visualLoaded || [])).includes('full-009'), 240000)
  const c = await page.evaluate(() => { const ow = window.__openworld, app = window.__openworldApp, ss = ow.siteStream(), st = ow.state(); const names = app.scene.meshes.filter((m) => m.isEnabled()).map((m) => m.name); const lmv = app.landmarkRuntime?.debugView?.() || null; return { s: st.s, grounded: st.grounded, vl: st.streaming?.visualLoaded || [], lv: ss.loadedVisual, lc: ss.loadedCollision, stations: lmv ? lmv.stations.length : null, lmMeshes: names.filter((n) => /Yitianmen|Hongmengong|Hongmen/i.test(n)).length, meshes: names.length } })
  samples.s1892 = { waitVisualMs: t9, ...c }
  check('C.full009Visual', t9 >= 0 && c.vl.includes('full-009'), 'wait ' + t9 + ' ms · vl=' + JSON.stringify(c.vl))
  check('C.siteLoadedVisualEmpty', Array.isArray(c.lv) && c.lv.length === 0, JSON.stringify(c.lv))
  check('C.collisionKept', c.lc.includes('yitianmen') && c.lc.includes('hongmengong'), JSON.stringify(c.lc))
  check('C.landmarkRuntimeEmpty', c.stations === 0, 'landmarkRuntime stations=' + c.stations)
  check('C.mergedLandmarkMeshes', c.lmMeshes > 0, 'lmMeshes=' + c.lmMeshes + ' sceneMeshes=' + c.meshes)
  const w = await page.evaluate(() => { const app = window.__openworldApp, ow = window.__openworld; const a = ow.state(); const yaw = app.input.yaw; for (let i = 0; i < 30; i++) app.fixedTick({ forward: 1, strafe: 0, run: false, jump: false }, yaw, -0.02); const b = ow.state(); return { moved: +Math.hypot(b.x - a.x, b.z - a.z).toFixed(2), falls: b.fallRespawns - a.fallRespawns, grounded: b.grounded } })
  samples.s1892.walk = w
  check('C.walk', w.moved > 0.25 && w.falls === 0 && w.grounded === true, JSON.stringify(w))

  // ---------------- D. merged chunk full-061 at s=9168.2 ----------------
  await page.evaluate(() => window.__openworld.teleportAtS(9168.2, 0))
  const t6 = await waitFor(page, async () => (await page.evaluate(() => window.__openworld.state().streaming?.visualLoaded || [])).includes('full-061'), 240000)
  const d2 = await page.evaluate(() => { const ow = window.__openworld, ss = ow.siteStream(), st = ow.state(); return { s: st.s, grounded: st.grounded, vl: st.streaming?.visualLoaded || [], lv: ss.loadedVisual, lc: ss.loadedCollision } })
  samples.s9168 = { waitVisualMs: t6, ...d2 }
  check('D.full061Visual', t6 >= 0 && d2.vl.includes('full-061'), 'wait ' + t6 + ' ms · vl=' + JSON.stringify(d2.vl))
  check('D.collisionBixiaci', d2.lc.includes('bixiaci'), JSON.stringify(d2.lc))
  check('D.siteLoadedVisualEmpty', Array.isArray(d2.lv) && d2.lv.length === 0, JSON.stringify(d2.lv))
  const errs2 = await page.evaluate(() => window.__openworld.errors?.() || [])
  check('D.noErrors', app.ce.length === 0 && app.pe.length === 0 && errs2.length === 0, JSON.stringify([app.ce.slice(0, 2), app.pe.slice(0, 2), errs2.slice(0, 2)]))

  // ---------------- E. 返回默认世界 link ----------------
  const backHref = await page.evaluate(() => document.querySelector('#merged-preview-link')?.getAttribute('href') || '')
  await page.goto(BASE + '/' + (backHref || '?') + '&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  let backReady = false; const dl = Date.now() + 300000
  while (Date.now() < dl) { try { if (await page.evaluate(() => !!window.__openworld?.state?.().ready)) { backReady = true; break } } catch { /* nav */ } await page.waitForTimeout(200) }
  const e = await page.evaluate(() => ({ hash: window.__openworldApp.worldDb.manifest.contentHash, merged: window.__openworld.siteStream()?.mergedStations?.length ?? -1 }))
  samples.backToDefault = { backHref, ready: backReady, ...e }
  check('E.backToDefault', backReady && e.hash === defaultHash && e.merged === 0, JSON.stringify(samples.backToDefault))
  await app.ctx.close()
} catch (error) { failed = true; console.log('ERROR', error && error.stack ? error.stack.slice(0, 800) : String(error)) }
await browser.close()
const passed = checks.filter((c) => c.ok).length, total = checks.length
writeFileSync(OUT, JSON.stringify({ schemaVersion: 'pano-w48-merged-preview-e2e-1', ts: new Date().toISOString(), base: BASE, defaultHash, mergedHash, passed, total, checks, samples, consoleErrors, pageErrors }, null, 1))
const allPass = !failed && passed === total
console.log('')
console.log('W48-MERGED-PREVIEW-E2E: ' + (allPass ? 'PASS' : 'FAIL') + ' ' + passed + '/' + total + ' → ' + OUT)
if (!allPass) process.exitCode = 1