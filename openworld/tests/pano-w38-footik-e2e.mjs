/**
 * W38 (task-155) — foot-ground IK e2e (real Chromium + WebGL2 + Babylon 9 + Havok union world).
 *
 *   node tests/pano-w38-footik-e2e.mjs
 *   -> evidence/pano-w38/footik-e2e.json + evidence/pano-w38/screens/*.png
 *
 * Phases:
 *   A. default page (no ?footik) — HOTFIX regression: foot IK OFF, standing pose = pre-W38 (legs straight).
 *   B. ?footik=1 — idle standing pose unchanged (both feet planted, no crouch/lift), then:
 *      flat walk, W33 slope walk, W23 stairs walk, run, jump (airborne = IK off), W32 Gongbei climb,
 *      and footIKSetEnabled(false/true) A/B toggle.
 *
 * Metrics computed from per-render-frame rows (rAF sampler, 10-125 Hz in headless):
 *   - slip: max horizontal toe drift inside a settled stance run (weight >= 0.9), IK vs the
 *     animated (pre-IK) toe drift over the same rel-height stance runs;
 *   - penetration (settled stance): (anchor ground = anchor.y - clearance) - toe.y;
 *   - penetration (swing): groundY - toe.y;
 *   - before/after: toeHeightBefore = toeBefore.y - groundY (the pre-IK animation);
 *   - pelvis drop (max), reach clamping, state weights, ground kind.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = resolve(ROOT, 'evidence/pano-w38/footik-e2e.json')
const SHOT_DIR = resolve(ROOT, 'evidence/pano-w38/screens')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const clearance = 0.004 // DEFAULT_FOOT_IK_OPTIONS.soleClearance
const PEN_TOL = 0.02 // 2 cm: no foot buried in a 12-20 cm W23 step (baseline penetration is 18-21 cm deep)
const SLIP_TOL = 0.06 // max settled-stance toe drift (m); baseline animated drift is 0.05-0.4 m per stance


mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })

const checks = []
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 700) })
  console.log((ok ? 'PASS ' : 'FAIL ') + id + (detail != null ? ' — ' + String(detail).slice(0, 260) : ''))
}
const samples = {}
const shots = []

const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const consoleErrors = []
const pageErrors = []
const newPage = async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  try { await page.routeWebSocket('**', ws => ws.close()) } catch {}
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('websocket')) consoleErrors.push(m.text().slice(0, 300)) })
  page.on('pageerror', e => pageErrors.push(String(e).slice(0, 300)))
  return page
}
async function waitReady(page) {
  for (let i = 0; i < 900; i++) {
    if (await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready))) return true
    await page.waitForTimeout(100)
  }
  return false
}
async function shot(page, name) {
  const path = resolve(SHOT_DIR, name)
  await page.screenshot({ path })
  shots.push({ name: 'evidence/pano-w38/screens/' + name, bytes: readFileSync(path).length })
}
async function installSampler(page, opts = {}) {
  await page.evaluate(({ steer, fixedYaw }) => {
    const app = window.__openworldApp
    const guide = app.zone.guide
    window.__w38 = { on: true, rows: [] }
    const step = () => {
      if (!window.__w38.on) return
      if (typeof fixedYaw === 'number') app.input.yaw = fixedYaw
      else if (steer) {
        const st0 = app.state()
        const ahead = guide.atS(Math.min(guide.sMax, st0.s + 2.0))
        let yaw = Math.atan2(ahead.x - st0.x, ahead.z - st0.z)
        const near = guide.nearest(st0.x, st0.z, st0.s)
        yaw += Math.max(-0.32, Math.min(0.32, near.lateral * 0.24))
        app.input.yaw = yaw
      }
      const st = app.state()
      const a = window.__openworld.avatar()
      const f = window.__openworld.footIK()
      window.__w38.rows.push({
        t: +(performance.now() / 1000).toFixed(3),
        x: +st.x.toFixed(4), y: +st.y.toFixed(4), z: +st.z.toFixed(4), s: +st.s.toFixed(2), lat: +st.lateral.toFixed(3),
        g: st.grounded ? 1 : 0, sp: +st.speed.toFixed(3), clip: a ? a.clip : null, state: a ? a.state : null,
        ct: a && a.clipTime != null ? +a.clipTime.toFixed(3) : null,
        fall: st.fallRespawns,
        fk: f ? { sw: f.stateWeight, drop: f.pelvisDrop, tf: f.totalFrames, en: f.enabled, l: f.left, r: f.right } : null,
      })
      requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }, { steer: opts.steer !== false, fixedYaw: typeof opts.fixedYaw === 'number' ? opts.fixedYaw : null })
}
async function stopSampler(page) {
  return page.evaluate(() => { window.__w38.on = false; return window.__w38.rows })
}

// ---- metric helpers ---------------------------------------------------------
const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2])
function metricsForSide(rows, side) {
  const key = side
  const runs = []
  let cur = null
  for (let i = 0; i < rows.length; i++) {
    const f = rows[i].fk && rows[i].fk[key]
    if (f && f.stance && f.weight >= 0.9) { if (!cur) cur = { a: i, b: i }; else cur.b = i }
    else if (cur) { runs.push(cur); cur = null }
  }
  if (cur) runs.push(cur)
  let driftMax = 0
  const drifts = []
  for (const r of runs) {
    const f0 = rows[r.a].fk[key]; let mx = 0
    for (let i = r.a; i <= r.b; i++) mx = Math.max(mx, dist2(rows[i].fk[key].toe, f0.toe))
    drifts.push(+mx.toFixed(4)); driftMax = Math.max(driftMax, mx)
  }
  // animated (pre-IK) stance drift: rel-height runs (toeBefore.y - state.y <= 0.02, release > 0.045)
  const bruns = []
  let cb = null
  for (let i = 0; i < rows.length; i++) {
    const f = rows[i].fk && rows[i].fk[key]; if (!f) continue
    const rel = f.toeBefore[1] - rows[i].y
    if (rel <= 0.02 && rows[i].g) { if (!cb) cb = { a: i, b: i }; else cb.b = i }
    else if (cb) { if (rel > 0.045) { bruns.push(cb); cb = null } }
  }
  if (cb) bruns.push(cb)
  const baseDrifts = []
  for (const r of bruns) {
    if (r.b - r.a < 2) continue
    let mx = 0; const f0 = rows[r.a].fk[key]
    for (let i = r.a; i <= r.b; i++) mx = Math.max(mx, dist2(rows[i].fk[key].toeBefore, f0.toeBefore))
    baseDrifts.push(+mx.toFixed(4))
  }
  let penSettled = 0, penSettledMax = 0, penSwing = 0, penSwingMax = 0, nSettled = 0, nSwing = 0
  let beforePenFrames = 0, beforePenMin = 0, beforePenSum = 0
  for (const r of rows) {
    const f = r.fk && r.fk[key]; if (!f) continue
    if (f.toeHeightBefore != null) {
      if (f.toeHeightBefore < -0.01) beforePenFrames++
      beforePenMin = Math.min(beforePenMin, f.toeHeightBefore)
      if (f.toeHeightBefore < 0) beforePenSum += -f.toeHeightBefore
    }
    if (f.toeHeight == null) continue
    if (f.stance && f.weight >= 0.9 && f.anchor) {
      nSettled++
      const pen = (f.anchor[1] - clearance) - f.toe[1]
      if (pen > PEN_TOL) { penSettled++; penSettledMax = Math.max(penSettledMax, pen) }
    } else if (!f.stance) {
      nSwing++
      const pen = f.groundY - f.toe[1]
      if (pen > PEN_TOL) { penSwing++; penSwingMax = Math.max(penSwingMax, pen) }
    }
  }
  return { runs: runs.length, drifts, driftMax: +driftMax.toFixed(4), baseDrifts, baseDriftMax: baseDrifts.length ? Math.max(...baseDrifts) : 0, nSettled, penSettled, penSettledMax: +penSettledMax.toFixed(3), nSwing, penSwing, penSwingMax: +penSwingMax.toFixed(3), beforePenFrames, beforePenMin: +beforePenMin.toFixed(3), beforePenSum: +beforePenSum.toFixed(2) }
}
function walkMetrics(rows) {
  const fk = rows.filter(r => r.fk)
  const out = { rows: rows.length, fkRows: fk.length, s0: rows[0]?.s, s1: rows[rows.length - 1]?.s, dropMax: 0, states: [...new Set(rows.map(r => r.state))], groundKinds: {}, fallDelta: (rows[rows.length - 1]?.fall || 0) - (rows[0]?.fall || 0), groundedFrac: 0 }
  for (const r of fk) { out.dropMax = Math.max(out.dropMax, r.fk.drop || 0) }
  out.dropMax = +out.dropMax.toFixed(3)
  out.groundedFrac = +(rows.filter(r => r.g).length / Math.max(1, rows.length)).toFixed(3)
  for (const r of fk) for (const s of ['l', 'r']) { const k = r.fk[s].groundKind; out.groundKinds[k] = (out.groundKinds[k] || 0) + 1 }
  out.L = metricsForSide(fk, 'l')
  out.R = metricsForSide(fk, 'r')
  return out
}

// W43/W44 rebind: record the world hashes this run is bound to (world must NOT be modified by W38).
const worldRebind = (() => {
  try {
    const w4 = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v4.json'), 'utf8'))
    const fullRoute = w4.routes?.find((r) => r.id === 'full')
    const profileSha16 = fullRoute?.guide?.sha256?.slice(0, 16) ?? null
    const sha16File = (rel) => { try { return createHash('sha256').update(readFileSync(resolve(ROOT, rel))).digest('hex').slice(0, 16) } catch { return null } }
    return { v4ContentHash: w4.contentHash, unionContentHash: w4.walkableUnion?.contentHash ?? null, unionManifestSha16: w4.walkableUnion?.manifestSha16 ?? null, spatialGraphSha16: w4.spatial?.graphSha16 ?? null, profileSha16, profileBytes: fullRoute?.guide?.bytes ?? null, attractionsHash: w4.attractionsHash ?? null, worldV2Sha16: sha16File('public/data/world.v2.json'), worldV3Sha16: sha16File('public/data/world.v3.json'), worldV4Sha16: sha16File('public/data/world.v4.json'), attractionsJsonSha16: sha16File('world-src/panorama/attractions.json'), unionManifestFileSha16: sha16File('public/data/spatial/walkable-union.json') }
  } catch { return null }
})()
let failed = false
try {
  // =====================================================================================
  // A. HOTFIX default: no ?footik -> foot IK OFF, idle standing pose = pre-W38
  // =====================================================================================
  {
    const page = await newPage()
    await page.goto(BASE + '/?quality=standard&w38e2e=off&t=' + Date.now(), { waitUntil: 'domcontentloaded' })
    const ok = await waitReady(page)
    check('A.ready', ok)
    await page.evaluate(() => window.__openworld.startForTest()); await page.waitForTimeout(400)
    await page.evaluate(() => window.__openworld.setCameraMode('third')); await page.waitForTimeout(900)
    const off = await page.evaluate(() => {
      const f = window.__openworld.footIK(); const a = window.__openworld.avatar(); const st = window.__openworld.state()
      return { enabled: f ? f.enabled : null, frames: f ? f.frames : null, state: a.state, clip: a.clip, ay: st.y,
        pose: a.pose, footIK: a.footIK ? { enabled: a.footIK.enabled, frames: a.footIK.frames } : null }
    })
    samples.defaultOff = off
    check('A.defaultOff.enabledFalse', off.enabled === false, JSON.stringify(off.footIK))
    check('A.defaultOff.ikIdle', off.frames === 0 && off.state === 'idle' && off.clip === 'Idle', JSON.stringify({ frames: off.frames, state: off.state, clip: off.clip }))
    await shot(page, '01-default-off-idle.png')
    await page.close()
  }

  // =====================================================================================
  // B. ?footik=1 — idle standing pose must be unchanged (no crouch, no lifted foot)
  // =====================================================================================
  const page = await newPage()
  await page.goto(BASE + '/?quality=standard&footik=1&w38e2e=on&t=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitReady(page)
  check('B.ready', ready)
  await page.evaluate(() => window.__openworld.startForTest()); await page.waitForTimeout(400)
  await page.evaluate(() => window.__openworld.setCameraMode('third'))
  await page.evaluate(() => window.__openworld.setTierMode(true))
  await page.evaluate(() => window.__openworld.setSpeedTier('brisk'))
  await page.evaluate(() => { window.__openworldApp.input.allowUnlockedIntent = true })
  await page.waitForTimeout(1200)
  const readIdle = () => page.evaluate(() => {
    const f = window.__openworld.footIK(); const a = window.__openworld.avatar(); const st = window.__openworld.state()
    return { enabled: f.enabled, frames: f.frames, tf: f.totalFrames, state: f.state, sw: f.stateWeight, stairSurface: f.stairSurface,
      drop: f.pelvisDrop, l: f.left, r: f.right, avatarState: a.state, clip: a.clip, pose: a.pose, y: st.y }
  })
  // slow headless under load: wait until enough idle frames were rendered before asserting (was: frames>10 after a fixed 1.2 s -> flake at 10 frames)
  let idle = await readIdle()
  for (let k = 0; k < 30 && !(idle.frames > 10 && idle.tf >= 5); k++) { await page.waitForTimeout(250); idle = await readIdle() }
  samples.idle = idle
  check('B.idle.enabled', idle.enabled === true && idle.frames > 10 && idle.avatarState === 'idle', JSON.stringify({ frames: idle.frames, tf: idle.tf, state: idle.avatarState }))
  const idleFeet = ['l', 'r'].map(k => idle[k])
  check('B.idle.bothStance', idleFeet.every(f => f.stance && f.weight >= 0.95), JSON.stringify(idleFeet.map(f => ({ st: f.stance, w: f.weight }))))
  check('B.idle.toeOnGround', idleFeet.every(f => f.toeHeight != null && f.toeHeight >= -0.005 && f.toeHeight <= 0.02), JSON.stringify(idleFeet.map(f => f.toeHeight)))
  check('B.idle.noCrouchOrLift', idleFeet.every(f => f.appliedLift <= 0.05 && f.alignDeg <= 3 && f.reachRatio >= 0.96), JSON.stringify(idleFeet.map(f => ({ lift: f.appliedLift, align: f.alignDeg, reach: f.reachRatio }))))
  check('B.idle.pelvisDropSmall', idle.drop <= 0.09, 'drop ' + idle.drop)
  await shot(page, '02-footik-on-idle.png')

  // ---- helper: run a measured walk ------------------------------------------------
  async function runWalk(label, s, ms, tier = 'brisk') {
    await page.evaluate(async (s) => {
      window.__openworld.teleportAtS(s)
      try { await window.__openworldApp.zone.ensureCoverage?.(window.__openworld.state().s) } catch {}
    }, s)
    await page.evaluate((t) => window.__openworld.setSpeedTier(t), tier)
    await page.waitForTimeout(900)
    await installSampler(page)
    await page.keyboard.down('KeyW')
    let t0 = Date.now()
    let started = false
    for (let k = 0; k < 6; k++) { // did the walk start? (max 1.2 s)
      await page.waitForTimeout(200)
      const sNow = await page.evaluate(() => window.__openworld.state().s)
      if (Math.abs(sNow - s) > 0.3) { started = true; break }
    }
    let recovered = false
    if (!started) {
      // flake: right after a teleport the avatar can sit in a 'land' loop (grounded flicker) -> locomotion locked.
      // Re-teleport once + restart the sampler from scratch, then try again.
      recovered = true
      await page.keyboard.up('KeyW')
      await stopSampler(page)
      await page.evaluate(async (s) => { window.__openworld.teleportAtS(s); try { await window.__openworldApp.zone.ensureCoverage?.(window.__openworld.state().s) } catch {} }, s)
      await page.waitForTimeout(800)
      await installSampler(page)
      await page.keyboard.down('KeyW')
      t0 = Date.now()
      await page.waitForTimeout(700)
    }
    await page.waitForTimeout(Math.max(0, ms - (Date.now() - t0)))
    await page.keyboard.up('KeyW')
    const rows = await stopSampler(page)
    const m = walkMetrics(rows)
    samples[label] = { ...m, rows: rows.length, recovered }
    console.log('  ' + label + ':', JSON.stringify({ s: [m.s0, m.s1], rows: m.rows, recovered, drop: m.dropMax, L: { drift: m.L.driftMax, base: m.L.baseDrifts, penS: m.L.penSettled, penW: m.L.penSwing }, R: { drift: m.R.driftMax, base: m.R.baseDrifts, penS: m.R.penSettled, penW: m.R.penSwing }, kinds: m.groundKinds }))
    return rows
  }
  const bothFit = (m) => [m.L, m.R].every(x => x.penSettled === 0 && x.penSwing === 0) // penetration only (drift is checked by the noSlip checks)
  const driftedLess = (m) => [m.L, m.R].every(x => x.baseDrifts.length > 0 && x.driftMax < Math.max(0.02, 0.5 * Math.max(...x.baseDrifts)))

  // =====================================================================================
  // C. flat walk (s=6100, brisk 2.2 m/s, union route ramp)
  // =====================================================================================
  {
    const rows = await runWalk('flat', 6100, 3200)
    const m = samples.flat
    check('C.flat.walkState', m.states.includes('walk') && m.groundKinds.ray > 0.8 * (m.L.nSettled + m.R.nSettled + m.L.nSwing + m.R.nSwing), JSON.stringify({ states: m.states, kinds: m.groundKinds }))
    check('C.flat.progressNoFall', m.s1 - m.s0 >= 4 && m.fallDelta === 0 && m.groundedFrac > 0.95, JSON.stringify({ s0: m.s0, s1: m.s1, fall: m.fallDelta, grounded: m.groundedFrac }))
    check('C.flat.stanceRuns', m.L.runs >= 2 && m.R.runs >= 2, JSON.stringify({ L: m.L.runs, R: m.R.runs }))
    check('C.flat.noSlip', m.L.driftMax <= SLIP_TOL && m.R.driftMax <= SLIP_TOL, JSON.stringify({ L: m.L.drifts, R: m.R.drifts, baseL: m.L.baseDrifts, baseR: m.R.baseDrifts }))
    check('C.flat.slipLessThanBaseline', driftedLess(m), JSON.stringify({ L: [m.L.driftMax, m.L.baseDrifts], R: [m.R.driftMax, m.R.baseDrifts] }))
    check('C.flat.noPenetration', bothFit(m), JSON.stringify({ L: [m.L.penSettled, m.L.penSwing, m.L.penSettledMax, m.L.penSwingMax], R: [m.R.penSettled, m.R.penSwing, m.R.penSettledMax, m.R.penSwingMax] }))
    check('C.flat.dropBounded', m.dropMax <= 0.09 + 1e-6, 'drop ' + m.dropMax)
    await shot(page, '03-flat-walk-footik-on.png')
  }

  // =====================================================================================
  // D. W33 slope walk (s=1000, Daizongfang -> Guandi ~6.6% grade)
  // =====================================================================================
  {
    const rows = await runWalk('slope', 1000, 3200)
    const m = samples.slope
    const yA = rows.find(r => r.g)?.y ?? 0; const yB = rows[rows.length - 1].y
    check('D.slope.climbs', yB - yA >= 0.25, (yB - yA).toFixed(2) + ' m')
    check('D.slope.noFall', m.fallDelta === 0 && m.groundedFrac > 0.95, JSON.stringify({ fall: m.fallDelta, grounded: m.groundedFrac }))
    check('D.slope.noSlip', m.L.driftMax <= SLIP_TOL && m.R.driftMax <= SLIP_TOL, JSON.stringify({ L: m.L.drifts, R: m.R.drifts, baseL: m.L.baseDrifts, baseR: m.R.baseDrifts }))
    check('D.slope.slipLessThanBaseline', driftedLess(m))
    check('D.slope.noPenetration', bothFit(m), JSON.stringify({ L: [m.L.penSettled, m.L.penSwing], R: [m.R.penSettled, m.R.penSwing] }))
    await shot(page, '04-slope-walk-footik-on.png')
  }

  // =====================================================================================
  // E. W23 stairs walk (s=8554.5, w23-u16 324 steps @ 0.1208 m rise / 0.4504 m run)
  // =====================================================================================
  {
    const rows = await runWalk('stairs', 8554.5, 3500)
    const m = samples.stairs
    const kindTotal = Object.values(m.groundKinds).reduce((a, b) => a + b, 0)
    const stairPct = 100 * (m.groundKinds.stair || 0) / Math.max(1, kindTotal)
    check('E.stairs.usesW23TreadSurface', (m.groundKinds.stair || 0) > 0.8 * (m.L.nSettled + m.R.nSettled + m.L.nSwing + m.R.nSwing), JSON.stringify(m.groundKinds) + ' stair%=' + stairPct.toFixed(0))
    check('E.stairs.climbs', m.s1 - m.s0 >= 4 && m.fallDelta === 0 && m.groundedFrac > 0.9, JSON.stringify({ s0: m.s0, s1: m.s1, fall: m.fallDelta, grounded: m.groundedFrac }))
    check('E.stairs.noSlip', m.L.driftMax <= SLIP_TOL && m.R.driftMax <= SLIP_TOL, JSON.stringify({ L: m.L.drifts, R: m.R.drifts, baseL: m.L.baseDrifts, baseR: m.R.baseDrifts }))
    check('E.stairs.slipLessThanBaseline', driftedLess(m), JSON.stringify({ L: [m.L.driftMax, m.L.baseDrifts], R: [m.R.driftMax, m.R.baseDrifts] }))
    check('E.stairs.noPenetration', bothFit(m), JSON.stringify({ L: [m.L.penSettled, m.L.penSwing, m.L.penSettledMax], R: [m.R.penSettled, m.R.penSwing, m.R.penSettledMax] }))
    check('E.stairs.beforePenetrationHuge', m.L.beforePenFrames + m.R.beforePenFrames > 50, JSON.stringify({ beforeFrames: m.L.beforePenFrames + m.R.beforePenFrames, beforeMin: Math.min(m.L.beforePenMin, m.R.beforePenMin) }))
    await shot(page, '05-stairs-walk-footik-on.png')
  }

  // =====================================================================================
  // F. run tier: state weights relax (0.8) but IK still plants / no penetration
  // =====================================================================================
  {
    const rows = await runWalk('run', 6100, 2400, 'run')
    const m = samples.run
    const sws = [...new Set(rows.filter(r => r.fk && r.state === 'run').map(r => Math.round(r.fk.sw * 100) / 100))]
    check('F.run.stateRun', m.states.includes('run'), m.states.join(','))
    check('F.run.stateWeightRelaxed', sws.length > 0 && sws.every(w => w > 0 && w <= 0.85), JSON.stringify(sws))
    check('F.run.noFall', m.fallDelta === 0 && m.groundedFrac > 0.9, JSON.stringify({ fall: m.fallDelta, grounded: m.groundedFrac }))
    check('F.run.noPenetration', bothFit(m), JSON.stringify({ L: [m.L.penSettled, m.L.penSwing], R: [m.R.penSettled, m.R.penSwing] }))
    await shot(page, '06-run-footik-on.png')
  }

  // =====================================================================================
  // G. jump: airborne frames have stateWeight 0 (IK off), landing recovers
  // =====================================================================================
  {
    await page.evaluate(async () => { window.__openworld.teleportAtS(6100); await window.__openworldApp.zone.ensureCoverage?.(window.__openworld.state().s) })
    await page.waitForTimeout(900)
    await installSampler(page)
    await page.keyboard.press('Space')
    // adaptive landing wait: after the jump, keep polling until grounded again (max ~7 s) + settle
    await page.waitForTimeout(600)
    for (let k = 0; k < 30; k++) {
      const ok = await page.evaluate(() => { const s = window.__openworld.state(); return s.grounded === true && s.jumpCount >= 1 })
      if (ok) break
      await page.waitForTimeout(200)
    }
    await page.waitForTimeout(500)
    const rows = await stopSampler(page)
    const air = rows.filter(r => r.state === 'jump' || r.state === 'fall')
    const airZero = air.filter(r => r.fk && r.fk.sw === 0)
    const landed = rows.slice(rows.findIndex(r => air.length ? r.state !== 'jump' && r.state !== 'fall' && rows.indexOf(r) > rows.indexOf(air[air.length - 1]) : 0))
    samples.jump = { rows: rows.length, airFrames: air.length, airZeroWeight: airZero.length, states: [...new Set(rows.map(r => r.state))], endedGrounded: rows[rows.length - 1].g === 1, endState: rows[rows.length - 1].state }
    check('G.jump.airborneIKOff', air.length > 0 && airZero.length === air.length, JSON.stringify(samples.jump))
    check('G.jump.landedGrounded', rows[rows.length - 1].g === 1, JSON.stringify({ endState: rows[rows.length - 1].state, g: rows[rows.length - 1].g }))
  }

  // =====================================================================================
  // H. W32 Gongbei climb compatibility (37.7 deg ramp + rock, world.v4 union)
  // =====================================================================================
  {
    await page.evaluate(() => window.__openworld.setSpeedTier('brisk'))
    await page.evaluate(async () => {
      const app = window.__openworldApp
      window.__openworld.teleportAtPoint(-1696.5, -6824.5, 1533.83)
      try { await app.zone.ensureCoverage?.(app.state().s) } catch {}
      await new Promise(r => setTimeout(r, 700))
      window.__openworld.setView(Math.PI, 0)
      app.input.yaw = Math.PI
    })
    await page.waitForTimeout(400)
    await installSampler(page, { steer: false, fixedYaw: Math.PI })
    await page.keyboard.down('KeyW')
    // adaptive: under load the climb can take longer than 4.7 s -> keep walking until the rock top is reached (max 12 s)
    for (let k = 0; k < 60; k++) {
      await page.waitForTimeout(200)
      const st = await page.evaluate(() => { const s = window.__openworld.state(); return { y: s.y, z: s.z } })
      if (st.y >= 1537.9 || st.z <= -6831.2) break
    }
    await page.keyboard.up('KeyW')
    await page.waitForTimeout(1100) // settle on the rock top before we read the final grounded state
    const rows = await stopSampler(page)
    const fkRows = rows.filter(r => r.fk)
    const last = rows[rows.length - 1]
    let maxY = 0, minZ = 0, rampFrames = 0, activeFrames = 0, penAfter = 0, penBefore = 0
    for (const r of rows) {
      if (r.y > maxY) maxY = r.y; if (r.z < minZ) minZ = r.z
      if (!r.fk) continue
      for (const s of ['l', 'r']) {
        const f = r.fk[s]
        if (f.groundKind === 'ray' && f.groundNormalY != null && f.groundNormalY < 0.95) rampFrames++
        if (f.toeHeight != null) { activeFrames++; if (f.toeHeight < -0.01) penAfter++; if (f.toeHeightBefore < -0.01) penBefore++ }
      }
    }
    samples.gongbei = { rows: rows.length, maxY: +maxY.toFixed(2), minZ: +minZ.toFixed(1), endY: +last.y.toFixed(2), endZ: +last.z.toFixed(1), endGrounded: last.g, fallDelta: (last.fall || 0) - (rows[0].fall || 0), activeFrames, rampFrames, penAfter, penBefore, states: [...new Set(rows.map(r => r.state))] }
    check('H.gongbei.climbsToTop', maxY >= 1537.5 && minZ <= -6831.0, JSON.stringify({ maxY: samples.gongbei.maxY, minZ: samples.gongbei.minZ }))
    check('H.gongbei.noFallGrounded', samples.gongbei.fallDelta === 0 && samples.gongbei.endGrounded === 1, JSON.stringify({ fall: samples.gongbei.fallDelta, endGrounded: samples.gongbei.endGrounded }))
    check('H.gongbei.ikActiveOnRamp', activeFrames > 50 && rampFrames > 20, JSON.stringify({ activeFrames, rampFrames }))
    check('H.gongbei.penetrationReduced', penAfter < penBefore * 0.2, JSON.stringify({ penAfter, penBefore }))
    await shot(page, '07-gongbei-top-footik-on.png')
  }

  // =====================================================================================
  // I. runtime toggle A/B (rollback switch) + final error check
  // =====================================================================================
  {
    await page.evaluate(() => window.__openworld.teleportAtS(6100))
    await page.waitForTimeout(700)
    const before = await page.evaluate(() => window.__openworld.footIK().frames)
    await page.evaluate(() => window.__openworld.footIKSetEnabled(false))
    await page.waitForTimeout(400)
    const off = await page.evaluate(() => { const f = window.__openworld.footIK(); return { enabled: f.enabled, frames: f.frames } })
    await page.waitForTimeout(400)
    const off2 = await page.evaluate(() => window.__openworld.footIK().frames)
    await page.evaluate(() => window.__openworld.footIKSetEnabled(true))
    await page.waitForTimeout(500)
    const on = await page.evaluate(() => { const f = window.__openworld.footIK(); return { enabled: f.enabled, frames: f.frames } })
    samples.toggle = { before, off, off2, on }
    check('I.toggle.offStopsIK', off.enabled === false && off2 === off.frames, JSON.stringify({ off, off2 }))
    check('I.toggle.onResumes', on.enabled === true && on.frames > off2, JSON.stringify(on))
  }
  check('J.noConsolePageErrors', consoleErrors.length === 0 && pageErrors.length === 0, JSON.stringify({ console: consoleErrors.slice(0, 3), page: pageErrors.slice(0, 3) }))
  await page.close()
} catch (error) {
  failed = true
  check('fatal', false, error && error.stack ? error.stack.slice(0, 700) : String(error))
}

const passed = checks.filter(c => c.ok).length
const report = { schemaVersion: 'pano-w38-footik-e2e-1', task: 'task-155', generatedAt: new Date().toISOString(), base: BASE, world: worldRebind, passed, failed: checks.length - passed, checks, samples, shots, consoleErrors, pageErrors }
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('\nW38-FOOTIK: ' + (passed === checks.length && !failed ? 'PASS' : 'FAIL') + ' ' + passed + '/' + checks.length + ' → ' + OUT)
await browser.close()
process.exit(passed === checks.length && !failed ? 0 : 1)
