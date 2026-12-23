#!/usr/bin/env node
/**
 * W8 (task-118) — build per-station "enter -> courtyard" walk data for the 25 non-daimiao sites.
 *
 * For every station: a collision-grounded waypoint route from the station anchor (on the main
 * route, after the W8 y-reprofile it is at the lod0 floor) into the site's open courtyard, plus
 * a wall probe (direction + hit distance) for the "blocked by a wall" e2e.
 *
 * Method (live app + Havok raycasts, same style as scripts/build-courtyard-route.mjs):
 *   - 0.5 m grid around the station anchor (+/-24 m)
 *   - floor: vertical raycast down from anchor.y + 2.0 to anchor.y - 2.6; accept the first hit
 *   - clearance: 8 horizontal rays at floor + 0.9 m for 0.70 m -> walkable
 *   - BFS 4-neighbour with |dy| <= 0.30 m per 0.5 m step
 *   - courtyard = reachable cell maximising (distance from anchor + 0.3*openness) where neighbourhood
 *     of radius 1.5 m is walkable (an open plaza, not a corridor slot)
 *   - wall probe = nearest horizontal raycast hit (0.9 m .. 4.5 m) from the courtyard in 16 directions
 *
 * Usage: node scripts/build-site25-entries.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes: world-src/panorama/site25-entries.json + evidence/pano-w8/site25-entries-build.json
 */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const OUT = resolve(ROOT, 'world-src/panorama/site25-entries.json')
const EVID = resolve(ROOT, 'evidence/pano-w8/site25-entries-build.json')
const { chromium } = await import(PW)
mkdirSync(dirname(EVID), { recursive: true })

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await (await browser.newContext({ viewport: { width: 1000, height: 640 } })).newPage()
await page.goto(BASE + '/?quality=standard&w8entries=' + Date.now(), { waitUntil: 'domcontentloaded' })
const waitFor = async (pred, timeout = 180000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(100) } return false }
if (!(await waitFor(() => page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready))))) throw new Error('app did not become ready')
await page.evaluate(() => window.__openworld.startForTest())
await page.waitForTimeout(400)

const sites = await page.evaluate(() => window.__openworld.tour.list().map((a) => ({ id: a.id, s: a.s, anchor: a.stationAnchor })).filter((a) => a.id !== 'daimiao'))
const out = { schemaVersion: 'w8-site25-entries-1', generatedAt: new Date().toISOString(), generator: 'scripts/build-site25-entries.mjs', note: 'W8 enter->courtyard waypoint data from the live app collision (Havok raycasts); no world change.', method: { gridStepM: 0.5, clearanceM: 0.7, clearanceDirs: 8, floorStepMaxM: 0.3, corridorHalfM: 24 }, sites: {} }
const results = []
for (const st of sites) {
  const built = await page.evaluate(async ({ id, s }) => {
    const app = window.__openworldApp
    const pe = app.scene.getPhysicsEngine()
    const V = (x, y, z) => app.player.feet.clone().set(x, y, z)
    const g = app.zone.guide.atS(s)
    const sx = g.x, sz = g.z, sy = g.y
    const HALF = 24, STEP = 0.5
    const nx = Math.round((2 * HALF) / STEP) + 1, nz = nx
    const X0 = sx - HALF, Z0 = sz - HALF
    const NC = nx * nz
    const idx = (ix, iz) => iz * nx + ix
    const walk = new Uint8Array(nx * nz)
    const fy = new Float32Array(nx * nz).fill(NaN)
    const dirs = []
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; dirs.push([Math.sin(a), Math.cos(a)]) }
    const CLEAR = 0.7, MAX_STEP = 0.24
    const CLEAR_HEIGHTS = [0.3, 0.75, 1.2] // capsule body at low/mid/high: catches low ledges (> maxStepHeight 0.26) too
    const q = { membership: 0x800, collideWith: 0x000f, shouldHitTriggers: false }
    for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
      const x = X0 + ix * STEP, z = Z0 + iz * STEP
      const r = pe.raycast(V(x, sy + 2.0, z), V(x, sy - 2.6, z), q)
      if (!r.hasHit) continue
      const y = r.hitPointWorld.y
      if (y < sy - 1.8 || y > sy + 1.8) continue
      let ok = true
      outer: for (const hy of CLEAR_HEIGHTS) for (const [dx, dz] of dirs) {
        const rr = pe.raycast(V(x, y + hy, z), V(x + dx * CLEAR, y + hy, z + dz * CLEAR), q)
        if (rr.hasHit && rr.hitDistance < CLEAR) { ok = false; break outer }
      }
      if (ok) { walk[idx(ix, iz)] = 1; fy[idx(ix, iz)] = y }
    }
    const toCell = (x, z) => [Math.round((x - X0) / STEP), Math.round((z - Z0) / STEP)]
    const [startIx, startIz] = toCell(sx, sz)
    let si = -1
    // nearest walkable cell to the anchor within 3 cells
    for (let rad = 0; rad <= 6 && si < 0; rad++) for (let dx = -rad; dx <= rad && si < 0; dx++) for (let dz = -rad; dz <= rad && si < 0; dz++) {
      const ix = startIx + dx, iz = startIz + dz
      if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) continue
      if (walk[idx(ix, iz)]) si = idx(ix, iz)
    }
    if (si < 0) return { id, error: 'no walkable cell near anchor' }
    const prev = new Int32Array(nx * nz).fill(-2), queue = new Int32Array(nx * nz)
    let h = 0, t = 0; queue[t++] = si; prev[si] = -1
    const dist = new Int32Array(nx * nz).fill(-1); dist[si] = 0
    while (h < t) {
      const c = queue[h++]; const cx = c % nx, cz = (c / nx) | 0
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x1 = cx + dx, z1 = cz + dz
        if (x1 < 0 || z1 < 0 || x1 >= nx || z1 >= nz) continue
        const n = idx(x1, z1)
        if (prev[n] !== -2 || !walk[n]) continue
        if (Math.abs(fy[n] - fy[c]) > MAX_STEP) continue
        prev[n] = c; dist[n] = dist[c] + 1; queue[t++] = n
      }
    }
    let reachable = 0
    for (let i = 0; i < NC; i++) if (prev[i] !== -2) reachable++
    // openness: count walkable cells in a 1.5 m radius (7x7)
    function openness(ix, iz) { let n = 0; for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) { const x1 = ix + dx, z1 = iz + dz; if (x1 >= 0 && z1 >= 0 && x1 < nx && z1 < nz && walk[idx(x1, z1)]) n++ } return n }
    let best = -1, bestScore = -1
    for (let i = 0; i < NC; i++) { if (prev[i] === -2) continue; const ix = i % nx, iz = (i / nx) | 0; const op = openness(ix, iz); if (op < 45) continue; const sc = dist[i] + 0.4 * op; if (sc > bestScore) { bestScore = sc; best = i } }
    if (best < 0) { for (let i = 0; i < NC; i++) if (prev[i] !== -2 && dist[i] > bestScore) { bestScore = dist[i]; best = i } }
    const path = []
    for (let c = best; c >= 0; c = prev[c]) path.push([+(X0 + (c % nx) * STEP).toFixed(2), +(Z0 + ((c / nx) | 0) * STEP).toFixed(2)])
    path.reverse()
    // simplify: keep every 4th point + the last
    const wp = path  // full BFS path (no corner-cutting simplification)
    const cx = X0 + (best % nx) * STEP, cz = Z0 + ((best / nx) | 0) * STEP, cy = fy[best]
    // wall probe: nearest horizontal hit from the courtyard (16 dirs, 0.9..4.5 m)
    let wall = null
    for (let k = 0; k < 16; k++) {
      const a = k * Math.PI / 8
      const rr = pe.raycast(V(cx, cy + 0.9, cz), V(cx + Math.sin(a) * 4.5, cy + 0.9, cz + Math.cos(a) * 4.5), q)
      if (rr.hasHit && rr.hitDistance >= 0.9) { if (!wall || rr.hitDistance < wall.dist) wall = { yaw: +a.toFixed(4), dist: +rr.hitDistance.toFixed(2), source: 'ray16-4.5m' } }
    }
    if (!wall) {
      for (let k = 0; k < 32; k++) {
        const a = k * Math.PI / 16
        const rr = pe.raycast(V(cx, cy + 0.9, cz), V(cx + Math.sin(a) * 6.5, cy + 0.9, cz + Math.cos(a) * 6.5), q)
        if (rr.hasHit && rr.hitDistance >= 0.9) { if (!wall || rr.hitDistance < wall.dist) wall = { yaw: +a.toFixed(4), dist: +rr.hitDistance.toFixed(2), source: 'ray32-6.5m' } }
      }
    }
    if (!wall) {
      // grid frontier: walk outward on the 0.5 m grid until a non-walkable cell (blocked by geometry or a drop)
      const cix = best % nx, ciz = (best / nx) | 0
      let fw = null
      for (let k = 0; k < 16; k++) {
        const a = k * Math.PI / 8
        for (let stp = 1; stp <= 40; stp++) {
          const ix1 = Math.round(cix + Math.sin(a) * stp), iz1 = Math.round(ciz + Math.cos(a) * stp)
          if (ix1 < 0 || iz1 < 0 || ix1 >= nx || iz1 >= nz) break
          const w1 = walk[idx(ix1, iz1)] === 1
          const dY = w1 ? Math.abs(fy[idx(ix1, iz1)] - fy[best]) : 99
          if (!w1 || dY > MAX_STEP + 0.01) { const dist = stp * STEP - STEP; if (stp >= 2 && (!fw || dist < fw.dist)) fw = { yaw: +a.toFixed(4), dist: +dist.toFixed(2), source: 'grid-frontier' }; break }
        }
      }
      if (fw) wall = fw
    }
    return { id, anchor: [sx, sy, sz], s, walkable: walk.reduce((a, b) => a + b, 0), reachable, pathLen: path.length, waypoints: wp, courtyard: [cx, cz, +cy.toFixed(2)], wall, openness: openness(best % nx, (best / nx) | 0) }
  }, st)
  out.sites[st.id] = built
  results.push({ id: st.id, ok: !built.error, reachable: built.reachable, wp: built.waypoints ? built.waypoints.length : 0, courtyard: built.courtyard, wall: built.wall })
  console.log(st.id.padEnd(13), built.error ? built.error : ('reach ' + built.reachable + ' wp ' + built.waypoints.length + ' courtyard ' + JSON.stringify(built.courtyard) + ' wall ' + JSON.stringify(built.wall)))
}
writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n')
writeFileSync(EVID, JSON.stringify({ generatedAt: new Date().toISOString(), generator: 'scripts/build-site25-entries.mjs', sites: results }, null, 2) + '\n')
console.log('wrote', OUT)
await browser.close()
