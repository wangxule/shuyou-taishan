/**
 * B1 G4 — endpoint / apex screenshot probe for the same-source full visual.
 *
 * Drives the running dev server with Playwright, teleports to the candidate arc-s
 * samples below (endpoint 2 + curvature apex 6 + max-offset 10 + the cross-leg
 * shoulder-overlap disclosure pair 2), waits for streaming, screenshots the canvas,
 * and writes evidence/b1-visual-source-shots.json bound to the current snapshot.
 *
 * Env: OPENWORLD_URL (default http://127.0.0.1:4180), PLAYWRIGHT_MODULE, PLAYWRIGHT_CHROMIUM
 *      B1_VISUAL_SHOTS_OUT (json path override), B1_VISUAL_SHOTS_DIR (png dir override)
 */
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT_JSON = process.env.B1_VISUAL_SHOTS_OUT ? resolve(ROOT, process.env.B1_VISUAL_SHOTS_OUT) : resolve(ROOT, 'evidence', 'b1-visual-source-shots.json')
const OUT_DIR_REL = process.env.B1_VISUAL_SHOTS_DIR || 'evidence/b1-visual-source-shots'
const OUT_DIR = resolve(ROOT, OUT_DIR_REL)
const SCHEMA = 'b1-full-visual-shots-1'
const sha256 = (b) => createHash('sha256').update(b).digest('hex')

const worldBuf = await readFile(resolve(ROOT, 'public/data/world.v2.json'))
const world = JSON.parse(worldBuf.toString('utf8'))
const profileBuf = await readFile(resolve(ROOT, 'public/data/generated/full-profile.json'))
const manifestBuf = await readFile(resolve(ROOT, 'public/data/generated/full-visual-manifest.json'))
const generatorBuf = await readFile(resolve(ROOT, 'scripts/full-visual-source.mjs'))
const probeScriptSha256 = sha256(await readFile(fileURLToPath(import.meta.url)))
const full = world.routes.find((r) => r.id === 'full')
const cellForS = (s) => { let found = full.cells[0]; for (const c of full.cells) if (s >= c.s[0] - 1e-9) found = c; return found }

// endpoint 2 + curvature apex 6 + max-offset 10 + cross-leg shoulder overlap disclosure pair 2 = 20
const SHOT_DEFS = [
  { name: 'endpoint-start', group: 'endpoint', s: 0.7 },
  { name: 'endpoint-end', group: 'endpoint', s: 9868.9 },
  { name: 'apex-8639.6', group: 'apex', s: 8639.6 },
  { name: 'apex-6731.5', group: 'apex', s: 6731.5 },
  { name: 'apex-2554.7', group: 'apex', s: 2554.7 },
  { name: 'apex-7841.5', group: 'apex', s: 7841.5 },
  { name: 'apex-3223.6', group: 'apex', s: 3223.6 },
  { name: 'apex-9009.6', group: 'apex', s: 9009.6 },
  { name: 'offset-3494.9', group: 'max-offset', s: 3494.9 },
  { name: 'offset-3867.5', group: 'max-offset', s: 3867.5 },
  { name: 'offset-7221.1', group: 'max-offset', s: 7221.1 },
  { name: 'offset-3768.9', group: 'max-offset', s: 3768.9 },
  { name: 'offset-9585.5', group: 'max-offset', s: 9585.5 },
  { name: 'offset-3698.9', group: 'max-offset', s: 3698.9 },
  { name: 'offset-6575.6', group: 'max-offset', s: 6575.6 },
  { name: 'offset-5624.8', group: 'max-offset', s: 5624.8 },
  { name: 'offset-8747.8', group: 'max-offset', s: 8747.8 },
  { name: 'offset-8328.9', group: 'max-offset', s: 8328.9 },
  { name: 'overlap-lower-9097.6', group: 'cross-leg-disclosure', s: 9097.6 },
  { name: 'overlap-upper-9208.7', group: 'cross-leg-disclosure', s: 9208.7 },
]
const shotsDef = SHOT_DEFS.map((d, i) => ({ ...d, index: i, cell: cellForS(d.s).id, file: OUT_DIR_REL + '/' + 'shot-' + String(i + 1).padStart(2, '0') + '-' + d.name + '.png' }))

const binding = {
  worldContentHash: world.contentHash,
  worldV2Sha256: sha256(worldBuf),
  fullProfileSha256: sha256(profileBuf),
  manifestSha256: sha256(manifestBuf),
  generatorSha256: sha256(generatorBuf),
}

await mkdir(OUT_DIR, { recursive: true })
const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const page = await context.newPage()
const consoleErrors = [], pageErrors = [], requestFailed = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 600)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 1000)))
const otherRequestFailed = []
const abortedDataRequests = []
// Only /data/ resource failures matter (same filter as tests/probe-v4.mjs). Vite dev-server
// reloads abort in-flight dependency module fetches (net::ERR_ABORTED) and are not data errors.
// A streaming lookahead GLB that is cancelled by the next teleport also reports net::ERR_ABORTED:
// record it separately as abortedDataRequests (cancelled prefetch), not as a failed resource.
page.on('requestfailed', (r) => { const u = r.url(); const err = String(r.failure()?.errorText ?? '').slice(0, 200); const rec = { url: u.slice(0, 300), error: err }; if (!u.includes('/data/')) otherRequestFailed.push(rec); else if (err.includes('ERR_ABORTED')) abortedDataRequests.push(rec); else requestFailed.push(rec) })
const visualGlbResponses = new Map()
const textureResponses = new Map()
page.on('response', (res) => {
  const u = res.url()
  if (u.includes('/data/generated/full-visual/') && /\.glb(\?|$)/.test(u)) visualGlbResponses.set(u.split('/data/')[1], res.status())
  if (u.includes('/data/v4/textures/granite_paving/') && /\.png(\?|$)/.test(u)) textureResponses.set(u.split('/data/')[1], res.status())
})

let ready = false; let bodyText = ''; let initialState = null
const shots = []
try {
  await page.goto(BASE + '/?zone=full&quality=standard', { waitUntil: 'domcontentloaded' })
  for (let i = 0; i < 400; i++) { try { ready = !!(await page.evaluate(() => window.__openworld?.state().ready)); if (ready) break } catch {} await page.waitForTimeout(250) }
  if (ready) { await page.reload({ waitUntil: 'domcontentloaded' }); ready = false; for (let i = 0; i < 400; i++) { try { ready = !!(await page.evaluate(() => window.__openworld?.state().ready)); if (ready) break } catch {} await page.waitForTimeout(250) } }
  if (!ready) bodyText = (await page.locator('body').innerText()).slice(0, 900)
  if (ready) {
    await page.evaluate(() => window.__openworld.startForTest())
    await page.waitForTimeout(1200)
    await page.evaluate((starts) => { window.__vvCellStarts = starts }, full.cells.map((c) => c.s[0]))
    initialState = await page.evaluate(() => { const w = window.__openworld.state(); return { zone: w.zone, s: w.s, routeMaxS: w.routeMaxS, screen: w.screen, stats: w.stats } })
    for (const d of shotsDef) {
      const before = { console: consoleErrors.length, page: pageErrors.length, req: requestFailed.length }
      await page.evaluate((s) => window.__openworld.teleportAtS(s), d.s)
      let waited = false
      for (let k = 0; k < 300; k++) {
        const okWait = await page.evaluate(() => { const st = window.__openworld.state(); const cs = window.__vvCellStarts || []; let id = null; for (let i = 0; i < cs.length; i++) if (st.s >= cs[i] - 1e-6) id = 'full-' + String(i).padStart(3, '0'); const ss = st.streaming; return !!(ss && id && ss.current === id && ss.loaded.includes(id) && (!ss.pending || ss.pending.length === 0)) })
        if (okWait) { waited = true; break }
        await page.waitForTimeout(200)
      }
      await page.waitForTimeout(900)
      const st = await page.evaluate(() => { const w = window.__openworld.state(); const s = w.streaming; return { ready: w.ready, zone: w.zone, s: w.s, x: w.x, y: w.y, z: w.z, screen: w.screen, routeMaxS: w.routeMaxS, streaming: s ? { current: s.current, loaded: s.loaded, pending: s.pending, loadedBytes: s.loadedBytes, cells: s.cells } : null, stats: w.stats, errors: window.__openworld.errors(), perf: window.__openworld.perf() } })
      const shotPath = resolve(ROOT, d.file)
      await page.screenshot({ path: shotPath })
      const png = await readFile(shotPath)
      const shot = {
        index: d.index, name: d.name, group: d.group, s: d.s, cell: (st.streaming && st.streaming.current) || d.cell, expectedCell: d.cell,
        file: d.file, sha256: sha256(png), bytes: png.length,
        waitedForCell: waited,
        streamingLoaded: st.streaming ? st.streaming.loaded : [],
        state: { ready: st.ready, zone: st.zone, s: st.s, x: st.x, y: st.y, z: st.z, screen: st.screen, routeMaxS: st.routeMaxS, streaming: st.streaming, stats: st.stats },
        stateErrors: st.errors, perf: st.perf,
        consoleErrors: consoleErrors.slice(before.console), pageErrors: pageErrors.slice(before.page), requestFailed: requestFailed.slice(before.req),
      }
      shots.push(shot)
      console.log('shot', String(d.index + 1).padStart(2, '0'), d.name, 's=' + st.s.toFixed(1), 'cell=' + d.cell, 'loaded=' + (st.streaming ? st.streaming.loaded.length : 0), 'png=' + png.length + 'B', 'waited=' + waited)
    }
    await page.waitForTimeout(300)
  }
} finally { await browser.close() }

const worldAfterBuf = await readFile(resolve(ROOT, 'public/data/world.v2.json'))
const bindingStable = sha256(worldAfterBuf) === binding.worldV2Sha256
const badStatuses = [...visualGlbResponses].filter(([, s]) => s !== 200).map(([u, s]) => ({ url: u, status: s })).concat([...textureResponses].filter(([, s]) => s !== 200).map(([u, s]) => ({ url: u, status: s })))
const noStreaming = shots.filter((x) => !x.streamingLoaded.length).map((x) => x.name)
const totalErr = consoleErrors.length + pageErrors.length + requestFailed.length
const ok = ready && bindingStable && shots.length === SHOT_DEFS.length && totalErr === 0 && noStreaming.length === 0 && badStatuses.length === 0
const out = {
  schemaVersion: SCHEMA,
  generatedAt: new Date().toISOString(),
  probe: 'tests/probe-full-visual.mjs',
  probeScriptSha256,
  base: BASE,
  viewport: { width: 1440, height: 900 },
  binding,
  bindingStableAfterProbe: bindingStable,
  initialState, bodyText,
  shots,
  errors: { consoleErrors, pageErrors, requestFailed },
  otherRequestFailed,
  abortedDataRequests,
  network: { visualGlbResponses: [...visualGlbResponses].map(([url, status]) => ({ url, status })), textureResponses: [...textureResponses].map(([url, status]) => ({ url, status })), badStatuses },
  summary: { shots: shots.length, expected: SHOT_DEFS.length, consoleErrors: consoleErrors.length, pageErrors: pageErrors.length, requestFailed: requestFailed.length, noStreaming: noStreaming.length, badStatuses: badStatuses.length, distinctVisualGlbsLoaded: visualGlbResponses.size, distinctTexturesLoaded: textureResponses.size, errorTotal: totalErr, otherRequestFailedCount: otherRequestFailed.length, abortedDataRequests: abortedDataRequests.length, ok },
  ok,
}
await writeFile(OUT_JSON, JSON.stringify(out, null, 2) + '\n')
console.log('wrote', OUT_JSON)
console.log(JSON.stringify(out.summary))
if (!ok) process.exitCode = 1
