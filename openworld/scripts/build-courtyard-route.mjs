/**
 * W3 follow-up (task-117): build the real walkable Daimiao courtyard route.
 *
 * The old full-route guide (s≈30–284) climbs onto raised back-palace floors where the
 * collision has ~1 m vertical steps (first blocker s=142.38) — the autopilot cannot
 * follow it. This script instead derives a collision-grounded waypoint route from the
 * LIVE app collision with:
 *   - 0.5 m grid over the courtyard (x −40..64, z −216..200)
 *   - 16-direction horizontal clearance 0.78 m at floor+0.9 m (capsule r=0.32)
 *   - floor-step continuity <= 0.3 m per 0.5 m cell (no invisible ~1 m ledge jumps)
 *   - BFS from the gate interior (21,168) to the north exit (24.5,−213)
 *   - plus the entry waypoints (entry-vista spawn → 正阳门 → gate interior)
 * The result is written to world-src/panorama/daimiao-courtyard-route.json and consumed by
 * tests/pano-gate-exit-connect-e2e.mjs (continuous fixedTick walk spawn → s330+).
 *
 * Usage: node scripts/build-courtyard-route.mjs
 * Writes: world-src/panorama/daimiao-courtyard-route.json + evidence/pano-polish-travel/w3-courtyard-route-build.json
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const OUT_ROUTE = resolve(ROOT, 'world-src/panorama/daimiao-courtyard-route.json')
const OUT_EVIDENCE = resolve(ROOT, 'evidence/pano-polish-travel/w3-courtyard-route-build.json')
const { chromium } = await import(PW)
mkdirSync(dirname(OUT_EVIDENCE), { recursive: true })

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await browser.newPage({ viewport: { width: 1000, height: 640 } })
await page.goto(BASE + '/?quality=standard&probe=courtyard-route-build&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
for (let i = 0; i < 1800; i++) { if (await page.evaluate(() => !!window.__openworld?.state().ready)) break; await page.waitForTimeout(100) }
if (!(await page.evaluate(() => !!window.__openworld?.state().ready))) throw new Error('app did not become ready for courtyard route build')
await page.evaluate(() => window.__openworld.startForTest())
await page.waitForTimeout(400)

const built = await page.evaluate(async () => {
  const app = window.__openworldApp
  const pe = app.scene.getPhysicsEngine()
  const V = (x, y, z) => app.player.feet.clone().set(x, y, z)
  const X0 = -40, X1 = 64, Z0 = -216, Z1 = 200, STEP = 0.5
  const nx = Math.round((X1 - X0) / STEP) + 1, nz = Math.round((Z1 - Z0) / STEP) + 1
  const idx = (ix, iz) => iz * nx + ix
  const walk = new Uint8Array(nx * nz)
  const fy = new Float32Array(nx * nz).fill(NaN)
  const dirs = []
  for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; dirs.push([Math.sin(a), Math.cos(a)]) }
  const CLEAR = 0.78, MAX_STEP = 0.3
  const q = { membership: 0x800, collideWith: 0x000f, shouldHitTriggers: false }
  const t0 = performance.now()
  let walkable = 0
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const x = X0 + ix * STEP, z = Z0 + iz * STEP
    const r = pe.raycast(V(x, 157.5, z), V(x, 152.4, z), q)
    if (!r.hasHit) continue
    const y = r.hitPointWorld.y
    if (y < 153.5 || y > 156.3) continue
    let ok = true
    for (const [dx, dz] of dirs) {
      const rr = pe.raycast(V(x, y + 0.9, z), V(x + dx * CLEAR, y + 0.9, z + dz * CLEAR), q)
      if (rr.hasHit && rr.hitDistance < CLEAR) { ok = false; break }
    }
    if (ok) { walk[idx(ix, iz)] = 1; fy[idx(ix, iz)] = y; walkable++ }
  }
  const gridMs = Math.round(performance.now() - t0)
  function bfs(sx, sz, tx, tz) {
    const si = idx(Math.round((sx - X0) / STEP), Math.round((sz - Z0) / STEP))
    const ti = idx(Math.round((tx - X0) / STEP), Math.round((tz - Z0) / STEP))
    const prev = new Int32Array(nx * nz).fill(-2), queue = new Int32Array(nx * nz)
    let h = 0, t = 0; queue[t++] = si; prev[si] = -1
    while (h < t) {
      const c = queue[h++]
      if (c === ti) break
      const cx = c % nx, cz = (c / nx) | 0
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x1 = cx + dx, z1 = cz + dz
        if (x1 < 0 || z1 < 0 || x1 >= nx || z1 >= nz) continue
        const n = idx(x1, z1)
        if (prev[n] !== -2 || !walk[n]) continue
        if (Math.abs(fy[n] - fy[c]) > MAX_STEP) continue
        prev[n] = c; queue[t++] = n
      }
    }
    if (prev[ti] === -2) return null
    const path = []
    let c = ti
    while (c >= 0) { path.push([+(X0 + (c % nx) * STEP).toFixed(2), +(Z0 + ((c / nx) | 0) * STEP).toFixed(2)]); c = prev[c] }
    return path.reverse()
  }
  const path = bfs(21, 168, 24.5, -213)
  return { gridMs, nx, nz, walkable, CLEAR, MAX_STEP, STEP, bounds: [X0, X1, Z0, Z1], path, guide: (() => { const out = []; for (let s = 279; s <= 332; s++) { const p = app.zone.guide.atS(s); out.push([+p.x.toFixed(2), +p.z.toFixed(2)]) } return out })() }
})
if (!built.path) throw new Error('courtyard BFS found no route')

const entryWaypoints = [[30.32, 240], [24.3, 205.3], [24.3, 192.37], [21.2, 178], [21, 168]]
const route = {
  schemaVersion: 'daimiao-courtyard-route-1',
  generatedAt: new Date().toISOString(),
  generator: 'scripts/build-courtyard-route.mjs',
  title: '正阳门外 → 正阳门 → 岱庙东侧 → 北侧 → 后花园 → 厚载门 → 出口 connector → s330+',
  note: 'Collision-grounded courtyard waypoint route (not the old s<284 guide). No world/guide/collision data change.',
  method: { gridStepM: built.STEP, clearanceM: built.CLEAR, floorStepMaxM: built.MAX_STEP, clearanceDirections: 16, bounds: built.bounds, start: [21, 168], end: [24.5, -213], gridMs: built.gridMs },
  walkSettings: { toleranceM: 0.5, speedTier: 'brisk', tickHz: 60 },
  entryWaypoints,
  courtyardWaypoints: built.path,
  guideJoinFromS: 279,
  guideJoinToS: 332,
  guideWaypoints: built.guide,
  stats: { entryCount: entryWaypoints.length, courtyardCount: built.path.length, guideCount: built.guide.length },
}
const text = JSON.stringify(route, null, 1) + '\n'
writeFileSync(OUT_ROUTE, text)
const buildReport = {
  schemaVersion: 'w3-courtyard-route-build-1',
  generatedAt: new Date().toISOString(),
  route: 'world-src/panorama/daimiao-courtyard-route.json',
  routeSha256: createHash('sha256').update(text).digest('hex'),
  routeBytes: Buffer.byteLength(text),
  stats: route.stats,
  method: route.method,
  grid: { nx: built.nx, nz: built.nz, walkable: built.walkable },
  pathStart: built.path[0],
  pathEnd: built.path[built.path.length - 1],
}
writeFileSync(OUT_EVIDENCE, JSON.stringify(buildReport, null, 2) + '\n')
console.log('COURTYARD-ROUTE BUILT:', route.stats, 'bytes', buildReport.routeBytes, 'sha16', buildReport.routeSha256.slice(0, 16), '→', OUT_ROUTE)
await browser.close()