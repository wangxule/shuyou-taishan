/**
 * pano-hlod-batch (task-103) A/B capture: real panorama runtime via Playwright, same camera views,
 * hides UI, screenshots; optional LOD0 override via request interception (no file change).
 *
 * Usage: node scripts/pano-hlod-ab-capture.mjs <outDir> [lod0OverridePath] [--id bixiaci]
 *
 * HMR-resilient: the shared dev server can reload when other agents edit src; every evaluate/settle
 * is retried after waiting for window.__openworld.state().ready to come back.
 */
import { chromium } from 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

const argv = process.argv.slice(2)
const outDir = argv[0]
const override = argv[1] && !argv[1].startsWith('--') ? argv[1] : null
const idIdx = argv.indexOf('--id')
const ID = idIdx >= 0 ? argv[idIdx + 1] : 'bixiaci'
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
if (!outDir) throw new Error('outDir required')
fs.mkdirSync(outDir, { recursive: true })

const sha256 = (p) => createHash('sha256').update(fs.readFileSync(p)).digest('hex')

const PLANS = {
  bixiaci: [
    { name: 'arrival', view: 'arrival' },
    { name: 'arrival_orbit_l', view: 'arrival', orbit: [-60, 0] },
    { name: 'arrival_orbit_r', view: 'arrival', orbit: [60, 0] },
    { name: 'arrival_orbit_back', view: 'arrival', orbit: [180, 0] },
    { name: 'hero', view: 'hero' },
    { name: 'shanmen', view: 'shanmen', converge: true },
    { name: 'hall', view: 'hall', converge: true },
    { name: 'courtyard', view: 'courtyard', converge: true },
  ],
}
if (!PLANS[ID]) throw new Error('no A/B plan for ' + ID)
const plan = PLANS[ID]

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'],
})
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e).slice(0, 500)))
page.on('console', (m) => { if (m.type() === 'error') errors.push('console:' + m.text().slice(0, 300)) })

if (override) {
  await page.route('**/landmarks/' + ID + '/lod0.glb*', async (route) => {
    await route.fulfill({ status: 200, contentType: 'model/gltf-binary', body: fs.readFileSync(override) })
  })
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function appReady(timeout = 120000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    try { if (await page.evaluate(() => !!(window.__openworld && window.__openworld.state && window.__openworld.state().ready))) return true } catch {}
    await sleep(500)
  }
  return false
}
async function appEval(fn, arg) {
  for (let i = 0; i < 120; i++) {
    try {
      if (await page.evaluate(() => !!(window.__openworld && window.__openworld.state && window.__openworld.state().ready))) return await page.evaluate(fn, arg)
    } catch {}
    await sleep(500)
  }
  throw new Error('app not ready for evaluate')
}

await page.goto(BASE + '/?panorama=1&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
if (!(await appReady(120000))) throw new Error('app did not become ready')

const hideUi = () => page.evaluate(() => {
  const c = document.querySelector('canvas')
  for (const el of document.querySelectorAll('body *')) {
    if (el === c || el.contains(c) || el === document.body) continue
    const cs = getComputedStyle(el)
    if (cs.position === 'fixed' || cs.position === 'absolute') el.style.visibility = 'hidden'
  }
})

async function waitSettled(pred = () => true, timeout = 10000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    try {
      const s = await page.evaluate(() => window.__openworld.tour.snapshot())
      if (s && pred(s) && s.transition && s.transition.active === false) return s
    } catch {}
    await sleep(80)
  }
  return null
}

async function ensureEntered() {
  for (let k = 0; k < 5; k++) {
    try {
      const mode = await appEval(() => window.__openworld.tour.snapshot().mode)
      if (mode === 'guided' || mode === 'orbit') return true
      await appEval(async (id) => { await window.__openworld.enterStation(id) }, ID)
      const t0 = Date.now()
      while (Date.now() - t0 < 30000) {
        try { const s = await page.evaluate(() => window.__openworld.tour.snapshot()); if (s.mode === 'guided' && s.transition.active === false) break } catch {}
        await sleep(100)
      }
      await hideUi()
      return true
    } catch (e) { await sleep(1000) }
  }
  return false
}

const meta = { outDir, id: ID, override: override ? { path: override, sha256: sha256(override), bytes: fs.statSync(override).size } : null, base: BASE, shots: [], errors: [] }
for (const item of plan) {
  const repeats = item.orbit ? 1 : (item.converge ? 6 : 1)
  let captured = false
  for (let attempt = 0; attempt < 5 && !captured; attempt++) {
    await ensureEntered()
    let settled = null
    try {
      for (let k = 0; k < repeats; k++) {
        await appEval((v) => window.__openworld.tour.setView(v), item.view)
        settled = await waitSettled((s) => s.viewId === item.view)
        if (!settled) break
        if (k + 1 < repeats) await sleep(40)
      }
      if (!settled) throw new Error('not settled')
      if (item.orbit) {
        await appEval(([y, p]) => window.__openworld.tour.setOrbit(y, p), item.orbit)
        await sleep(200)
      }
      await sleep(450)
      const snap = await appEval(() => window.__openworld.tour.snapshot())
      const st = await appEval(() => window.__openworld.state())
      if (snap.viewId !== item.view) throw new Error('view changed before shot: ' + snap.viewId)
      const file = path.join(outDir, item.name + '.png')
      await page.screenshot({ path: file })
      const snap2 = await appEval(() => window.__openworld.tour.snapshot())
      if (snap2.viewId !== item.view) throw new Error('view changed during shot: ' + snap2.viewId)
      const lm = snap.landmark?.stations?.find((x) => x.stationId === ID)
      meta.shots.push({
        name: item.name, view: item.view, orbit: item.orbit ?? null, file: path.basename(file),
        shotSha256: sha256(file), camera: snap.camera,
        state: { s: st.s, tick: st.tick },
        landmark: lm ? {
          status: lm.status, activeLod: lm.activeLod, distanceM: lm.distanceM, loadedTriangles: lm.loadedTriangles, meshes: lm.meshes,
          lod0: { state: lm.lods.lod0.state, loadedTriangles: lm.lods.lod0.loadedTriangles, meshes: lm.lods.lod0.meshes, loadMs: lm.lods.lod0.loadMs, error: lm.lods.lod0.error },
          lod1: { state: lm.lods.lod1.state, loadedTriangles: lm.lods.lod1.loadedTriangles, meshes: lm.lods.lod1.meshes },
        } : null,
      })
      console.log('shot', item.name, 'lod=' + (lm?.activeLod), 'tris=' + (lm?.loadedTriangles), 'cam', JSON.stringify(snap.camera?.position))
      captured = true
    } catch (e) {
      meta.errors.push('retry ' + item.name + ': ' + String(e).slice(0, 200))
      await sleep(1000)
    }
  }
  if (!captured) meta.errors.push('FAILED: ' + item.name)
}
meta.errors.push(...errors.slice(0, 10))
fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(meta, null, 2))
console.log('errors:', JSON.stringify(meta.errors.slice(0, 5)))
await browser.close()