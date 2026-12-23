/**
 * W37 (task-154) pano-w37-interiors-e2e — real-browser walk evidence for the 6 interior cells.
 *
 * For each world.interiors cell (default full mainline world, ?zone=full&mainline=1):
 *   1. teleportAtS(host.s, 0) on the host route centreline → ensureCoverage → wait for the
 *      WorldStreamer portal lease to load the interior cell (6 layers: collision/navigation gate +
 *      visual/gameplay/audio/hlod);
 *   2. fixedTick walk from the route centreline through the REAL DOOR OPENING into the room;
 *      assert insideId flips, grounded, 0 fallRespawns, prompt becomes an available int.w37.* prompt;
 *   3. use every available interior interaction (incl. quest take / visit / turn-in): interaction.used,
 *      codex + inventory + quest state change; assert the W37 side quest completes (5 visits);
 *   4. wall-clip: turn into a side wall and walk 120 ticks → local a stays within roomLocal (±0.12
 *      tolerance) and insideId unchanged; then walk into the back wall → stays inside;
 *   5. exit: teleport to entry anchor, walk back through the door until insideId === null; assert
 *      inside flag cleared + prompt gone + interior audio scene cleared;
 *   6. unload: teleport 30 m along the route → lease released → after evictGraceMs the cell is
 *      evicted (loaded no longer includes it; all six layers gone from the streamer) and lease=0;
 *   7. reload: teleport back to host.s → the same interior loads again (lease re-acquired).
 * Also checks: union stats not polluted (interior ids not in unionDocs), 0 console/page errors,
 * screenshots (approach / inside with prompt / door from outside), interior audio doc reachable.
 *
 * Usage: OPENWORLD_URL=http://127.0.0.1:4180 node tests/pano-w37-interiors-e2e.mjs
 * Writes: evidence/pano-w37/pano-w37-interiors-e2e.json + evidence/pano-w37/shots/w37-*.png
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = (process.env.OPENWORLD_URL || 'http://127.0.0.1:4180').replace(/\/$/, '')
const OUT = resolve(ROOT, 'evidence/pano-w37/pano-w37-interiors-e2e.json')
const SHOTS = resolve(ROOT, 'evidence/pano-w37/shots')
mkdirSync(SHOTS, { recursive: true })
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const world = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v4.json'), 'utf8'))
const ib = world.interiors
const cells = ib.cells
const ORDER = ['w37-hongmen-tea', 'w37-hutian-tea', 'w37-yunbu-tea', 'w37-tianjie-inn', 'w37-yuhuang-hall', 'w37-tangmoya-study']
const sha16 = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16)

const checks = []
function check(id, ok, detail, extra) { checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 700), ...(extra ? { extra } : {}) }); if (!ok) console.log('FAIL ' + id + ' — ' + String(detail).slice(0, 300)) }
const consoleErrors = [], pageErrors = []
function wire(page) {
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)) })
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 500)))
}
async function waitReady(page, timeout = 180000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) { try { if (await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready))) return true } catch { /* navigating */ } await page.waitForTimeout(200) }
  return false
}

const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
wire(page)
const report = { schemaVersion: 'pano-w37-interiors-e2e-1', generatedAt: new Date().toISOString(), base: BASE, world: { contentHash: world.contentHash, interiorsContentHash: ib.contentHash, w2sha16: sha16(readFileSync(resolve(ROOT, 'public/data/world.v2.json'))), w4sha16: sha16(readFileSync(resolve(ROOT, 'public/data/world.v4.json'))) }, checks, perInterior: {}, screenshots: [] }
const tAll = Date.now()
try {
  await page.goto(BASE + '/?zone=full&mainline=1&quality=standard&w37e2e=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 120000 })
  const ready = await waitReady(page)
  check('boot.ready', ready, 'app ready within wait window')
  if (!ready) throw new Error('boot timeout')
  await page.evaluate(() => window.__openworld.startForTest())
  await page.waitForTimeout(600)
  await page.evaluate(async () => {
    const w = await (await fetch('./data/world.v4.json', { cache: 'no-store' })).json()
    window.__w37cells = Object.fromEntries(w.interiors.cells.map((c) => [c.id, c]))
  })
  const snap0 = await page.evaluate(() => window.__openworld.interiors())
  check('boot.interiorsSnapshot', snap0 && snap0.enabled === true && snap0.interiorCount === 6, JSON.stringify(snap0 && { count: snap0.interiorCount, inside: snap0.insideId, loaded: snap0.loaded }))
  check('boot.noInteriorPreloaded', snap0.loaded.length === 0 && snap0.leasing.length === 0, 'loaded ' + JSON.stringify(snap0.loaded) + ' leasing ' + JSON.stringify(snap0.leasing))
  check('boot.unionNotPolluted', await page.evaluate(() => { const d = window.__walkableUnionDebug ? window.__walkableUnionDebug() : null; return !d || d.unionDocIds.every((x) => !x.startsWith('w37-')) }), 'unionDocIds contains no w37-* interior cell')
  const audio0 = await page.evaluate(() => window.__openworld.audioExperience())
  check('boot.audioExperienceInteriorNull', audio0 === null || audio0.interiorId == null, 'audio interiorId=' + String(audio0 && audio0.interiorId))

  for (const id of ORDER) {
    const cell = cells.find((c) => c.id === id)
    const key = id.split('-')[1]
    const rec = { id, hostS: cell.host.s, floorY: cell.roomLocal.floorY, steps: [], interactions: [], checks: [] }
    report.perInterior[id] = rec
    console.log('=== ' + id + ' ===')

    // ---------- 1. teleport to route centreline, load lease ----------
    await page.evaluate(async (hostS) => {
      window.__openworld.teleportAtS(hostS, 0)
      await window.__openworldApp.zone.ensureCoverage?.(window.__openworld.state().s, window.__openworldApp.player.feet)
      await new Promise((r) => setTimeout(r, 300))
    }, cell.host.s)
    let loaded = false
    try {
      await page.waitForFunction((id) => { const s = window.__openworld.interiors(); const c = s.interiors.find((x) => x.id === id); return !!(c && ['visual', 'collision', 'navigation', 'gameplay', 'audio', 'hlod'].every((l) => c.layers[l])) }, id, { timeout: 45000 })
      loaded = true
    } catch { /* check below */ }
    const snapBefore = await page.evaluate(() => window.__openworld.interiors())
    const cs = snapBefore.interiors.find((x) => x.id === id)
    check(id + '.leaseLoadedFromRoute', loaded && cs && cs.leaseActive, 'phase=' + cs?.phase + ' layers=' + JSON.stringify(cs?.layers) + ' distance=' + cs?.distanceM)
    check(id + '.leaseOwner', snapBefore.leasing.includes(id), 'leasing ' + JSON.stringify(snapBefore.leasing))
    const layerStats = await page.evaluate((id) => {
      const get = (l) => window.__w39Streamer.getLayer(id, l)
      const collision = get('collision'), visual = get('visual'), nav = get('navigation'), audio = get('audio'), gp = get('gameplay'), hlod = get('hlod')
      return {
        collisionBodies: collision ? collision.bodies.length : null,
        collisionProxies: collision ? collision.proxies : null,
        collisionGroundTriangles: collision ? collision.groundTriangles : null,
        collisionTrimeshTriangles: collision ? collision.trimeshTriangles : null,
        collisionBytes: collision ? collision.bytes : null,
        visualMeshes: visual ? visual.meshes.length : null, visualTriangles: visual ? visual.triangles : null, visualBytes: visual ? visual.bytes : null,
        navNodes: nav ? nav.nodes : null, navEdges: nav ? nav.edges : null,
        audioMusic: audio ? (audio.doc && audio.doc.music ? audio.doc.music.sectionId : null) : null,
        audioInterior: audio && audio.doc && audio.doc.interiorAudio ? audio.doc.interiorAudio.id : null,
        gameplayNodes: gp ? gp.nodes : null, hlodTriangles: hlod ? hlod.triangles : null,
      }
    }, id)
    rec.layers = layerStats
    check(id + '.collisionBodiesInstantiated', layerStats.collisionBodies > 0 && layerStats.collisionBodies === layerStats.collisionProxies, JSON.stringify({ bodies: layerStats.collisionBodies, proxies: layerStats.collisionProxies, tris: layerStats.collisionTrimeshTriangles }))
    check(id + '.visualLoaded', layerStats.visualMeshes >= 1 && layerStats.visualTriangles > 300, JSON.stringify({ meshes: layerStats.visualMeshes, triangles: layerStats.visualTriangles, bytes: layerStats.visualBytes }))
    check(id + '.gameplayAudioHlodLoaded', layerStats.gameplayNodes >= 7 && !!layerStats.audioMusic && !!layerStats.audioInterior && layerStats.hlodTriangles > 0, JSON.stringify({ nodes: layerStats.gameplayNodes, music: layerStats.audioMusic, interiorAudio: layerStats.audioInterior, hlod: layerStats.hlodTriangles }))

    // approach screenshot (from the route, looking at the door)
    await page.evaluate((id) => {
      const app = window.__openworldApp, c = window.__w37cells[id], st = app.state()
      const yaw = Math.atan2(c.anchors.door.position[0] - st.x, c.anchors.door.position[2] - st.z)
      app.setView(yaw, -0.05)
    }, id)
    await page.waitForTimeout(500)
    await page.screenshot({ path: resolve(SHOTS, 'w37-' + key + '-approach.png') })
    report.screenshots.push('evidence/pano-w37/shots/w37-' + key + '-approach.png')

    // ---------- 2. walk through the real door opening (fixedTick) ----------
    const walkIn = await page.evaluate((id) => {
      const api = window.__openworld, app = window.__openworldApp, c = window.__w37cells[id]
      const st0 = api.state()
      const yaw = Math.atan2(c.anchors.door.position[0] - st0.x, c.anchors.door.position[2] - st0.z)
      const fall0 = st0.fallRespawns
      let ticks = 0, insideAt = -1, trace = []
      for (let i = 0; i < 600; i++) {
        app.fixedTick({ forward: 1, strafe: 0, run: false, jump: false }, yaw, 0)
        ticks = i + 1
        if (i % 20 === 0 || api.interiors().insideId === id) {
          const st = api.state(); const lf = c.localFrame
          const dx = st.x - lf.origin[0], dz = st.z - lf.origin[2]
          trace.push([i, +st.y.toFixed(2), +(dx * lf.ux + dz * lf.uz).toFixed(2), +(dx * lf.vx + dz * lf.vz).toFixed(2), api.interiors().insideId === id ? 1 : 0])
        }
        if (api.interiors().insideId === id) { insideAt = i; break }
      }
      const st = api.state()
      const view = api.gameplay()?.view
      const lf = c.localFrame; const dx = st.x - lf.origin[0], dz = st.z - lf.origin[2]
      return { ticks, insideAt, yaw, fallDelta: st.fallRespawns - fall0, end: { x: +st.x.toFixed(2), y: +st.y.toFixed(2), z: +st.z.toFixed(2), s: +st.s.toFixed(1) }, local: { a: +(dx * lf.ux + dz * lf.uz).toFixed(2), b: +(dx * lf.vx + dz * lf.vz).toFixed(2) }, grounded: st.grounded, insideId: api.interiors().insideId, prompt: view?.prompt ?? null, nearby: (view?.nearby ?? []).map((p) => p.id), flags: Object.fromEntries(Object.entries(api.gameplay()?.state?.flags ?? {}).filter(([k]) => k.startsWith('w37.'))), trace: trace.slice(-8) }
    }, id)
    rec.walkIn = walkIn
    check(id + '.walkedInThroughDoor', walkIn.insideId === id && walkIn.insideAt >= 0, JSON.stringify({ ticks: walkIn.ticks, insideAt: walkIn.insideAt, end: walkIn.end, local: walkIn.local }))
    check(id + '.walkInGroundedNoFall', walkIn.grounded === true && walkIn.fallDelta === 0, JSON.stringify({ grounded: walkIn.grounded, fallDelta: walkIn.fallDelta, y: walkIn.end.y }))
    check(id + '.floorYReached', Math.abs(walkIn.end.y - cell.roomLocal.floorY) <= 0.1, 'end y ' + walkIn.end.y + ' vs floorY ' + cell.roomLocal.floorY)
    check(id + '.insideFlagSet', walkIn.flags['w37.inside.' + id] === true, JSON.stringify(walkIn.flags))
    check(id + '.promptInsideAvailable', !!walkIn.prompt && walkIn.prompt.id.startsWith('int.w37.') && walkIn.prompt.available === true, JSON.stringify(walkIn.prompt))

    // inside screenshot with prompt visible
    await page.waitForTimeout(250)
    await page.screenshot({ path: resolve(SHOTS, 'w37-' + key + '-inside.png') })
    report.screenshots.push('evidence/pano-w37/shots/w37-' + key + '-inside.png')

    // interior audio state
    const audioIn = await page.evaluate(() => window.__openworld.audioExperience())
    rec.audioInside = audioIn ? { interiorId: audioIn.interiorId, soundscape: audioIn.soundscape, ambienceSummary: audioIn.ambienceSummary } : null
    check(id + '.audioInteriorScene', !!audioIn && audioIn.interiorId === id, JSON.stringify(rec.audioInside && { interiorId: audioIn.interiorId, wind: audioIn.soundscape?.wind, temple: audioIn.soundscape?.temple }))

    // ---------- 3. use every available interior interaction (quest take → visit → turn-in) ----------
    const inter = await page.evaluate(async (id) => {
      const api = window.__openworld
      const out = []
      for (let k = 0; k < 10; k++) {
        const view = api.gameplay()?.view
        const p = view?.prompt
        if (!p) break
        if (!p.id.startsWith('int.w37.')) break
        const before = api.gameplay().state
        const res = api.gameplayInteract()
        const after = api.gameplay().state
        out.push({ prompt: p.id, available: p.available, ok: !!res?.ok, reason: res?.reason ?? null, codex: after.codex.length - before.codex.length, inv: Object.keys(after.inventory).length - Object.keys(before.inventory).length, quest: JSON.stringify(after.quests['w37.side.inners']?.status ?? 'notStarted') + ':' + String(after.quests['w37.side.inners']?.stage ?? '-') })
      }
      const st = api.gameplay().state
      return { used: out, codexCount: st.codex.length, w37codex: st.codex.filter((c) => c.startsWith('codex.w37.')).length, items: Object.fromEntries(Object.entries(st.inventory).filter(([k]) => k.startsWith('item.w37.'))), quest: st.quests['w37.side.inners'] ?? null, flags: Object.fromEntries(Object.entries(st.flags).filter(([k]) => k.startsWith('w37.'))), counters: Object.fromEntries(Object.entries(st.counters).filter(([k]) => k.startsWith('w37.'))) }
    }, id)
    rec.interactions = inter
    rec.interactions.used.forEach((u, i) => check(id + '.interact.' + i + '.' + u.prompt.split('.').slice(-1)[0], u.ok === true, JSON.stringify(u)))
    check(id + '.usedInteractions', inter.used.length >= 3, 'used ' + inter.used.length + ': ' + inter.used.map((u) => u.prompt).join(','))
    check(id + '.w37CodexUnlocked', inter.w37codex >= 1, 'w37 codex ' + inter.w37codex + ' / total ' + inter.codexCount)

    // ---------- 4. wall-clip tests (side wall then back wall) ----------
    const wall = await page.evaluate((id) => {
      const api = window.__openworld, app = window.__openworldApp, c = window.__w37cells[id], lf = c.localFrame, fy = c.roomLocal.floorY
      const P = (a, b) => [lf.origin[0] + lf.ux * a + lf.vx * b, lf.origin[2] + lf.uz * a + lf.vz * b]
      function local() { const st = api.state(); const dx = st.x - lf.origin[0], dz = st.z - lf.origin[2]; return { a: dx * lf.ux + dz * lf.uz, b: dx * lf.vx + dz * lf.vz, y: st.y, grounded: st.grounded } }
      const fall0 = api.state().fallRespawns
      // Try a few safe start points inside the room, walk straight into a side wall; pick the trial
      // that actually reaches the wall (some b rows are blocked by furniture before the wall).
      const trials = []
      let best = null
      for (const bT of [0.95, 2.8, 1.7]) {
        for (const side of [1, -1]) {
          const p = P(0, bT)
          api.teleportAtPoint(p[0], p[1], fy + 0.1) // P returns [x, z]; y = fy+0.1 (entry floor)
          for (let i = 0; i < 8; i++) app.fixedTick({ forward: 0, strafe: 0, run: false, jump: false }, 0, 0)
          const start = local()
          const yawSide = Math.atan2(lf.ux * side, lf.uz * side)
          let maxAbsA = Math.abs(start.a), maxB = start.b, minB = start.b
          let insideAlways = api.interiors().insideId === id
          for (let i = 0; i < 150; i++) { app.fixedTick({ forward: 1, strafe: 0, run: false, jump: false }, yawSide, 0); const l = local(); maxAbsA = Math.max(maxAbsA, Math.abs(l.a)); maxB = Math.max(maxB, l.b); minB = Math.min(minB, l.b); if (api.interiors().insideId !== id) insideAlways = false }
          const afterSide = local()
          const tr = { bT, side, startA: +start.a.toFixed(2), maxAbsA: +maxAbsA.toFixed(2), afterA: +afterSide.a.toFixed(2), insideAlways, minB: +minB.toFixed(2), maxB: +maxB.toFixed(2) }
          trials.push(tr)
          if (insideAlways && maxAbsA >= c.roomLocal.aMax - 0.45 && (!best || maxAbsA > best.maxAbsA)) best = tr
          if (best) break
        }
        if (best) break
      }
      // back-wall walk from where we stand (or from b=0.95): walk +v and assert never past bMax
      const yawBack = Math.atan2(lf.vx, lf.vz)
      let maxB2 = local().b, minB2 = local().b
      for (let i = 0; i < 150; i++) { app.fixedTick({ forward: 1, strafe: 0, run: false, jump: false }, yawBack, 0); const l = local(); maxB2 = Math.max(maxB2, l.b); minB2 = Math.min(minB2, l.b) }
      const afterBack = local()
      return { trials, best, maxAbsA: best ? best.maxAbsA : Math.max(...trials.map((x) => x.maxAbsA)), maxB: +maxB2.toFixed(2), minB: +minB2.toFixed(2), aMax: c.roomLocal.aMax, bMax: c.roomLocal.bMax, insideId: api.interiors().insideId, insideAfterSide: best ? best.insideAlways : false, afterBack, fallDelta: api.state().fallRespawns - fall0, grounded: api.state().grounded }
    }, id)
    rec.wall = wall
    check(id + '.sideWallBlocks', wall.insideId === id && wall.insideAfterSide === true && wall.maxAbsA <= cell.roomLocal.aMax + 0.12 && wall.maxAbsA >= cell.roomLocal.aMax - 0.45, JSON.stringify({ maxAbsA: wall.maxAbsA, aMax: cell.roomLocal.aMax, insideId: wall.insideId }))
    check(id + '.backWallBlocks', wall.insideId === id && wall.maxB <= cell.roomLocal.bMax + 0.12 && wall.minB >= cell.roomLocal.bMin - 0.12, JSON.stringify({ maxB: wall.maxB, bMax: cell.roomLocal.bMax, minB: wall.minB }))
    check(id + '.wallWalkGroundedNoFall', wall.fallDelta === 0 && wall.grounded === true, JSON.stringify({ fallDelta: wall.fallDelta, grounded: wall.grounded }))

    // ---------- 5. exit through the door (walk back out) ----------
    const walkOut = await page.evaluate(async (id) => {
      const api = window.__openworld, app = window.__openworldApp, c = window.__w37cells[id]
      api.interiorTeleport(id) // to the entry anchor (inside)
      await new Promise((r) => setTimeout(r, 250))
      const entry = c.anchors.entry.position, exit = c.anchors.exit.position
      const yaw = Math.atan2(exit[0] - entry[0], exit[2] - entry[2])
      const fall0 = api.state().fallRespawns
      let ticks = 0, outAt = -1
      for (let i = 0; i < 400; i++) {
        app.fixedTick({ forward: 1, strafe: 0, run: false, jump: false }, yaw, 0)
        ticks = i + 1
        if (api.interiors().insideId === null) { outAt = i; break }
      }
      const st = api.state(); const view = api.gameplay()?.view
      return { ticks, outAt, out: { x: +st.x.toFixed(2), y: +st.y.toFixed(2), z: +st.z.toFixed(2) }, fallDelta: st.fallRespawns - fall0, grounded: st.grounded, insideId: api.interiors().insideId, prompt: view?.prompt ? { id: view.prompt.id, available: view.prompt.available } : null, flags: Object.fromEntries(Object.entries(api.gameplay()?.state?.flags ?? {}).filter(([k]) => k.startsWith('w37.inside.'))) }
    }, id)
    rec.walkOut = walkOut
    check(id + '.walkedOutThroughDoor', walkOut.insideId === null && walkOut.outAt >= 0, JSON.stringify({ ticks: walkOut.ticks, outAt: walkOut.outAt, out: walkOut.out }))
    check(id + '.exitFlagCleared', Object.values(walkOut.flags).every((v) => v !== true), JSON.stringify(walkOut.flags))
    check(id + '.exitPromptGone', !walkOut.prompt || !walkOut.prompt.id.startsWith('int.w37.'), JSON.stringify(walkOut.prompt))
    check(id + '.exitGroundedNoFall', walkOut.fallDelta === 0 && walkOut.grounded === true, JSON.stringify({ fallDelta: walkOut.fallDelta, grounded: walkOut.grounded }))
    await page.waitForTimeout(200)
    const audioOut = await page.evaluate(() => window.__openworld.audioExperience())
    check(id + '.audioInteriorClearedAfterExit', audioOut === null || audioOut.interiorId == null, 'audio interiorId=' + String(audioOut && audioOut.interiorId))

    // door-from-outside screenshot
    await page.evaluate((id) => {
      const app = window.__openworldApp, c = window.__w37cells[id], st = app.state()
      const yaw = Math.atan2(c.anchors.entry.position[0] - st.x, c.anchors.entry.position[2] - st.z)
      app.setView(yaw, 0.02)
    }, id)
    await page.waitForTimeout(350)
    await page.screenshot({ path: resolve(SHOTS, 'w37-' + key + '-door.png') })
    report.screenshots.push('evidence/pano-w37/shots/w37-' + key + '-door.png')

    // ---------- 6. unload: move 30 m along the route → lease release → eviction ----------
    await page.evaluate(async (hostS) => {
      window.__openworld.teleportAtS(hostS + 30, 0)
      await window.__openworldApp.zone.ensureCoverage?.(window.__openworld.state().s, window.__openworldApp.player.feet)
      await new Promise((r) => setTimeout(r, 300))
    }, cell.host.s)
    let unloaded = false
    try {
      await page.waitForFunction((id) => { const s = window.__openworld.interiors(); const c = s.interiors.find((x) => x.id === id); return c && !s.loaded.includes(id) && !s.leasing.includes(id) }, id, { timeout: 15000 })
      unloaded = true
    } catch { /* check below */ }
    const snapUnloaded = await page.evaluate(() => window.__openworld.interiors())
    const cu = snapUnloaded.interiors.find((x) => x.id === id)
    rec.unload = { unloaded, phase: cu?.phase, distanceM: cu?.distanceM, layers: cu?.layers, loaded: snapUnloaded.loaded }
    check(id + '.releasedAndEvicted', unloaded && cu && cu.leaseActive === false && ['visual', 'collision', 'navigation', 'gameplay', 'audio', 'hlod'].every((l) => cu.layers[l] === false), JSON.stringify({ phase: cu?.phase, distanceM: cu?.distanceM, layers: cu?.layers }))
    const streamerSnap = await page.evaluate(() => window.__openworld.streamer())
    check(id + '.streamerNoLongerLoaded', !streamerSnap.loaded.includes(id), 'streamer.loaded includes ' + id + '? ' + streamerSnap.loaded.includes(id))

    // ---------- 7. reload the same interior (lease re-acquired) ----------
    await page.evaluate(async (hostS) => {
      window.__openworld.teleportAtS(hostS, 0)
      await window.__openworldApp.zone.ensureCoverage?.(window.__openworld.state().s, window.__openworldApp.player.feet)
      await new Promise((r) => setTimeout(r, 300))
    }, cell.host.s)
    let reloaded = false
    try {
      await page.waitForFunction((id) => { const s = window.__openworld.interiors(); const c = s.interiors.find((x) => x.id === id); return !!(c && c.leaseActive && ['visual', 'collision', 'navigation', 'gameplay', 'audio', 'hlod'].every((l) => c.layers[l])) }, id, { timeout: 45000 })
      reloaded = true
    } catch { /* check below */ }
    check(id + '.reloadAfterEvict', reloaded, 'lease re-acquired and six layers ready')
    rec.timingMs = Date.now() - tAll
    console.log('  done', id, 'checks', checks.filter((c) => c.id.startsWith(id + '.')).length, 'ok', checks.filter((c) => c.id.startsWith(id + '.') && c.ok).length)
  }
  // quest completion global check
  const quest = await page.evaluate(() => { const st = window.__openworld.gameplay().state; return { q: st.quests['w37.side.inners'] ?? null, items: Object.keys(st.inventory).filter((k) => k.startsWith('item.w37.')), codex: st.codex.filter((c) => c.startsWith('codex.w37.')), flags: Object.fromEntries(Object.entries(st.flags).filter(([k]) => k.startsWith('w37.'))) } })
  report.quest = quest
  check('quest.completed', quest.q && (quest.q.status === 'completed' || quest.q.stage >= 3), JSON.stringify({ status: quest.q?.status, stage: quest.q?.stage }))
  check('quest.rewardItem', !!quest.items.find((x) => x === 'item.w37.visit_rubbing'), 'items ' + JSON.stringify(quest.items))
  check('quest.codexUnlocked', quest.codex.includes('codex.w37.quest'), 'w37 codex ' + quest.codex.length)
  check('quest.w37CodexCoverage', quest.codex.length >= 14, 'w37 codex ' + quest.codex.length)
  check('noConsoleErrors', consoleErrors.length === 0, JSON.stringify(consoleErrors.slice(0, 4)))
  check('noPageErrors', pageErrors.length === 0, JSON.stringify(pageErrors.slice(0, 4)))
} catch (e) {
  check('fatal', false, e && e.stack ? e.stack.slice(0, 600) : String(e))
}
const passed = checks.filter((c) => c.ok).length
report.passed = passed
report.failed = checks.length - passed
report.durationMs = Date.now() - tAll
report.consoleErrors = consoleErrors.slice(0, 10)
report.pageErrors = pageErrors.slice(0, 10)
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('\nW37-INTERIORS-E2E: ' + (passed === checks.length ? 'PASS' : 'FAIL') + ' ' + passed + '/' + checks.length + ' → ' + OUT)
await browser.close()
process.exit(passed === checks.length ? 0 : 1)
