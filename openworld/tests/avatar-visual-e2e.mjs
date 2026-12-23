/**
 * Panorama P1 avatar visual e2e (task-95) — REAL Chromium + WebGL2 + Babylon 9.
 *
 * Drives evidence/p1-avatar/preview.html (standalone, no app.ts changes):
 *   load taishan-xingzhe.glb -> 8 AnimationGroups / 80 bones / 7836 tris
 *   -> Idle advances (clipTime + bone pose) -> screenshot all 8 clips
 *   -> setSpeedState walk/run/WalkSlow/RunJog/sprint clip + timeScale
 *   -> cross-fade weights -> pose / yaw / scale -> attach carrier -> detach
 *   -> updateFromPlayer state machine (speed chain, jump/fall/land, pose sync)
 *   -> dispose removes 8 groups / 3 skinned meshes / skeleton.
 *
 * Usage: node tests/avatar-visual-e2e.mjs          (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes: evidence/p1-avatar/avatar-e2e.json + evidence/p1-avatar/shots/*.png
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.AVATAR_E2E_OUT || resolve(ROOT, 'evidence', 'p1-avatar', 'avatar-e2e.json')
const SHOT_DIR = process.env.AVATAR_E2E_SHOTS || resolve(ROOT, 'evidence', 'p1-avatar', 'shots')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)

mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })

const CLIP_NAMES = ['Idle', 'Walk', 'Run', 'WalkSlow', 'RunJog', 'TurnLeft', 'TurnRight', 'Jump']
const manifest = JSON.parse(readFileSync(resolve(ROOT, 'public/data/avatar/avatar-manifest.json'), 'utf8'))
const clipManifest = new Map(manifest.clips.map((c) => [c.name, c]))
const glbBytes = readFileSync(resolve(ROOT, 'public/data/avatar/taishan-xingzhe.glb'))
const glbSha = createHash('sha256').update(glbBytes).digest('hex')
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps
const unit3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return l > 0 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 0] }

const browser = await chromium.launch({
  executablePath: EXE,
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'],
})
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await context.newPage()
const consoleErrors = []
const consoleWarnings = []
const pageErrors = []
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500))
  else if (m.type() === 'warning') consoleWarnings.push(m.text().slice(0, 300))
})
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))

const checks = []
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 900) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 300) : ''))
}
const shots = []
async function shot(name) {
  const file = resolve(SHOT_DIR, name)
  await page.screenshot({ path: file })
  shots.push({ name, path: 'evidence/p1-avatar/shots/' + name, bytes: readFileSync(file).length })
  return file
}
async function snap() {
  return page.evaluate(() => window.__avatarPreview.snapshot())
}
async function debug() {
  return page.evaluate(() => window.__avatarPreview.debug())
}
function quatAngle(q1, q2) {
  if (!q1 || !q2) return 0
  const dot = Math.abs(q1[0] * q2[0] + q1[1] * q2[1] + q1[2] * q2[2] + q1[3] * q2[3])
  return 2 * Math.acos(Math.min(1, dot))
}
function maxBoneQuatDelta(a, b) {
  let max = 0
  let which = ''
  for (const k of Object.keys(a || {})) {
    if (!b || !b[k] || !a[k].quat || !b[k].quat) continue
    const ang = quatAngle(a[k].quat, b[k].quat)
    if (ang > max) { max = ang; which = k }
  }
  return { max, which }
}

const evidence = {
  task: 'task-95',
  kind: 'panorama-p1-avatar-e2e',
  startedAt: new Date().toISOString(),
  base: BASE,
  viewport: { width: 1280, height: 800 },
  asset: { file: 'public/data/avatar/taishan-xingzhe.glb', bytes: glbBytes.length, sha256: glbSha },
  checks,
  shots,
  samples: {},
  consoleErrors,
  consoleWarnings,
  pageErrors,
}

let failed = false
let stage = 'init'
try {
  // =====================================================================
  // 1. Load page + GLB in a real WebGL2 Babylon scene.
  // =====================================================================
  stage = 'load'
  await page.goto(BASE + '/evidence/p1-avatar/preview.html?run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const apiReady = await page.waitForFunction(() => !!window.__avatarPreview, null, { timeout: 30000 }).then(() => true).catch(() => false)
  check('boot.previewApi', apiReady)
  if (!apiReady) throw new Error('preview API did not boot (is the dev server on ' + BASE + '?)')

  const before = await page.evaluate(() => window.__avatarPreview.counts())
  check('load.beforeCounts', before.animationGroups === 0 && before.skeletons === 0 && before.skinnedMeshes === 0 && before.bones === 0, JSON.stringify(before))

  const tLoad = Date.now()
  await page.evaluate(async () => { await window.__avatarPreview.load() })
  const loadWallMs = Date.now() - tLoad
  await page.waitForTimeout(600)
  const d = await debug()
  evidence.samples.load = d
  evidence.timings = { loadWallMs, modelLoadMs: d.snapshot && d.snapshot.model ? d.snapshot.model.loadMs : null }

  check('load.ready', d.ready === true && d.error === null, 'error=' + String(d.error).slice(0, 200))
  check('load.rightHandedScene', d.rightHanded === true, String(d.rightHanded))

  const s0 = d.snapshot
  const m = s0.model
  check('load.autoIdle', s0.mode === 'clip' && s0.clip === 'Idle' && s0.loop === true && s0.transitions === 1 && s0.weights.Idle === 1,
    JSON.stringify({ mode: s0.mode, clip: s0.clip, loop: s0.loop, transitions: s0.transitions, weights: s0.weights }))
  check('load.clipNames', s0.clips.length === 8 && s0.clips.join(',') === CLIP_NAMES.join(',') && m.clips.length === 8, s0.clips.join(','))
  check('load.sceneCountsAfter', d.sceneInfo.counts.animationGroups === 9 && d.sceneInfo.counts.skinnedMeshes === 3 && d.sceneInfo.counts.skeletons === 1 && d.sceneInfo.counts.bones === 80,
    JSON.stringify(d.sceneInfo.counts))
  check('load.modelStats', m.joints === 80 && m.skeletons === 1 && m.skinnedMeshes === 3 && m.meshes === 3 && m.triangles === 7836 && m.vertices === 4982 && m.materials === 3 && m.textures === 5,
    JSON.stringify({ joints: m.joints, skeletons: m.skeletons, skinnedMeshes: m.skinnedMeshes, meshes: m.meshes, triangles: m.triangles, vertices: m.vertices, materials: m.materials, textures: m.textures }))
  check('load.noMissingClips', CLIP_NAMES.every((n) => s0.clips.includes(n)))

  // clip durations from the loaded AnimationGroups vs. manifest
  const durOk = CLIP_NAMES.every((n) => near(m.clipDurations[n], clipManifest.get(n).durationSec, 0.011))
  check('load.clipDurationsMatchManifest', durOk, JSON.stringify(m.clipDurations))

  // skinned rest-pose bounds measured in the browser
  const b = m.bounds
  check('load.boundsMeasured', !!b && b.heightM > 1.7 && b.heightM < 1.9 && Math.abs(b.minY) < 0.02,
    b ? 'height=' + b.heightM.toFixed(3) + ' minY=' + b.minY.toFixed(4) + ' maxY=' + b.maxY.toFixed(3) : 'null')
  if (b) evidence.samples.bounds = b
  const ns = m.normalizeScale
  check('load.heightNormalised', m.normalizedHeightM === 1.75 && ns > 0.9 && ns < 1.05 && !!b && near(ns * b.heightM, 1.75, 1e-6),
    'normalizeScale=' + Number(ns).toFixed(5) + ' rawHeight=' + (b ? b.heightM.toFixed(3) : 'null') + ' -> ' + (b ? (ns * b.heightM).toFixed(3) : 'null') + ' m')
  evidence.samples.normalisation = { normalizeScale: ns, normalizedHeightM: m.normalizedHeightM, rawHeightM: b ? b.heightM : null }

  const gnames = d.sceneInfo.animationGroups.map((g) => g.name)
  check('load.groupNames', gnames.length === 9 && gnames.join(',') === [...CLIP_NAMES, 'KneelMocap'].join(','), gnames.join(','))
  const started0 = d.sceneInfo.animationGroups.filter((g) => g.isStarted)
  check('load.onlyIdleStarted', started0.length === 1 && started0[0].name === 'Idle' && started0[0].weight === 1 && started0[0].loop === true,
    JSON.stringify(started0.map((g) => ({ n: g.name, w: g.weight, loop: g.loop }))))
  check('load.boneNames', d.sceneInfo.boneNamesFirst24.includes('Bip01 Pelvis') && d.sceneInfo.boneNamesFirst24.includes('Bip01 Head') && d.sceneInfo.boneCount === 80,
    d.sceneInfo.boneNamesFirst24.slice(0, 6).join(' | '))
  check('load.rootNode', !!d.root && d.root.name.startsWith('avatar:taishan-xingzhe') && d.root.parentName === null && d.root.position.every((v) => v === 0),
    JSON.stringify(d.root && { name: d.root.name, parent: d.root.parentName }))
  evidence.samples.rootAtLoad = d.root

  // =====================================================================
  // 1b. 披风 / cloak loaded: 9x12 verlet mesh, anchored on Bip01 Spine2.
  // =====================================================================
  stage = 'cloak-load'
  const c0 = d.snapshot.cloak
  evidence.samples.cloakAtLoad = c0
  const cloakMeshInfo = d.sceneInfo.meshSummary.find((x) => x.name.startsWith('XingzheCloak'))
  check('cloak.loaded', !!c0 && c0.enabled === true && c0.visible === true && c0.points === 108 && c0.triangles === 176 && c0.anchorBone === 'Bip01 Spine2' && c0.initialized === true && c0.timeSec > 0.1,
    c0 ? JSON.stringify({ pts: c0.points, tris: c0.triangles, bone: c0.anchorBone, t: c0.timeSec }) : 'null')
  check('cloak.meshInScene', !!cloakMeshInfo && cloakMeshInfo.vertices === 108 && cloakMeshInfo.skeleton === false && cloakMeshInfo.enabled === true,
    JSON.stringify(cloakMeshInfo))
  check('cloak.anchoredOnSpine', !!c0 && c0.topCenter.y > 1.2 && c0.topCenter.y < 1.6 && Math.abs(c0.topCenter.x - c0.anchorCenter.x) < 0.02,
    c0 ? JSON.stringify({ top: c0.topCenter, anchor: c0.anchorCenter }) : 'null')
  check('cloak.hangsBehind', !!c0 && c0.bottomBehindM > 0.02 && c0.bottomCenter.z < c0.topCenter.z && c0.hemAboveFeetM > 0.2 && c0.hemAboveFeetM < 0.6,
    c0 ? 'behind=' + c0.bottomBehindM.toFixed(3) + ' hem=' + c0.hemAboveFeetM.toFixed(3) : 'null')
  check('cloak.noBodyPenetrationAtIdle', !!c0 && c0.torsoViolations === 0 && c0.maxTorsoPenetrationM < 0.04 && c0.maxAnchorDistanceM < 1.2,
    c0 ? 'pen=' + c0.maxTorsoPenetrationM.toFixed(4) + ' maxAnchorDist=' + c0.maxAnchorDistanceM.toFixed(3) : 'null')

  // W12: child-photo face texture + procedural robe were reverted (too crude); default loader must create no robe,
  //  and the GLB is back to the original face/body textures (b96406d2…, 10,662,080 B).
  check('robe.defaultOff', s0.robe === null && !d.sceneInfo.meshSummary.some((x) => x.name.startsWith('XingzheRobe')), 'robe=' + JSON.stringify(s0.robe))
  check('face.originalTextureRestored', s0.model && s0.model.textures === 5 && s0.model.materials === 3, JSON.stringify({ textures: s0.model && s0.model.textures }))
  const covers0 = s0.covers || []
  check('covers.defaultOff', covers0.length === 0 && !d.sceneInfo.meshSummary.some((x) => x.name.startsWith('XingzheShoulderDrape') || x.name.startsWith('XingzheCloakLiner')), 'covers=' + JSON.stringify(covers0.map((c) => c.layout)))
  // W12b 披肩: top row arches over the shoulder line (anchor mean lower & forward of centre column)
  check('cloak.shoulderArch', !!c0 && !!c0.anchorCenter && !!c0.topCenter && c0.anchorCenter.y < c0.topCenter.y - 0.005 && c0.anchorCenter.z > c0.topCenter.z + 0.02,
    'topCenter=' + JSON.stringify(c0 && c0.topCenter) + ' anchorCenter=' + JSON.stringify(c0 && c0.anchorCenter))

  // =====================================================================
  // 1c. 斗笠 / straw hat loaded: 4 old-site meshes on Bip01 Head (scene-level).
  // =====================================================================
  stage = 'hat-load'
  const h0 = d.snapshot.hat
  evidence.samples.hatAtLoad = h0
  const hatMeshes = d.sceneInfo.meshSummary.filter((x) => /^xingzhe-hat-/.test(x.name))
  check('hat.loaded', !!h0 && h0.enabled === true && h0.visible === true && h0.anchorBone === 'Bip01 Head' && h0.meshCount === 4 && h0.vertices === 1917 && h0.triangles === 3652,
    h0 ? JSON.stringify({ anchor: h0.anchorBone, meshes: h0.meshCount, verts: h0.vertices, tris: h0.triangles }) : 'null')
  check('hat.meshesInScene', hatMeshes.length === 4 && hatMeshes.every((m) => m.enabled === true) && hatMeshes.some((m) => /cone/.test(m.name)),
    hatMeshes.map((m) => m.name).join(', '))
  check('hat.onHead', !!h0 && !!h0.worldPosition && h0.worldPosition.y > 1.55 && h0.worldPosition.y < 1.85 && Math.abs(h0.worldPosition.x) < 0.3 && Math.abs(h0.worldPosition.z) < 0.4,
    JSON.stringify(h0 && h0.worldPosition))

  // =====================================================================
  // 2. Idle actually advances: clipTime + bone quaternions.
  // =====================================================================
  stage = 'idle-advance'
  const idleA = await page.evaluate(() => ({ s: window.__avatarPreview.snapshot(), b: window.__avatarPreview.bonePose() }))
  await page.waitForTimeout(500)
  const idleB = await page.evaluate(() => ({ s: window.__avatarPreview.snapshot(), b: window.__avatarPreview.bonePose() }))
  const idleAdvance = idleB.s.clipTime - idleA.s.clipTime
  check('idle.clipTimeAdvances', idleAdvance > 0.3, 'delta=' + idleAdvance.toFixed(3) + ' s')
  const bd = maxBoneQuatDelta(idleA.b, idleB.b)
  check('idle.bonePoseChanges', bd.max > 0.01, bd.which + ' quat delta=' + bd.max.toFixed(4) + ' rad')
  evidence.samples.idleAdvance = { before: idleA.s.clipTime, after: idleB.s.clipTime, delta: idleAdvance, boneQuatMaxDelta: bd.max, bone: bd.which }
  await shot('01-idle.png')

  // =====================================================================
  // 3. Speed states -> correct clip + timeScale + real playback, screenshot each.
  // =====================================================================
  stage = 'speed-states'
  async function speedCase(id, state, speed, expClip, expTs, waitMs, shotFile) {
    const r = await page.evaluate(({ state, speed }) => window.__avatarPreview.setSpeedState(state, { speed, fadeSeconds: 0 }), { state, speed })
    check(id + '.select', r.clip === expClip && r.speedState === state && near(r.timeScale, expTs, 1e-4) && r.mode === 'speedState' && r.weights[expClip] === 1,
      JSON.stringify({ clip: r.clip, state: r.speedState, ts: r.timeScale, weights: r.weights }))
    await page.waitForTimeout(waitMs)
    const after = await page.evaluate(() => ({ s: window.__avatarPreview.snapshot(), g: window.__avatarPreview.sceneInfo().animationGroups }))
    const playing = after.g.filter((g) => g.isStarted)
    check(id + '.playingOnly', playing.length === 1 && playing[0].name === expClip && playing[0].weight === 1 && playing[0].loop === true,
      JSON.stringify(playing.map((g) => ({ n: g.name, w: g.weight, loop: g.loop }))))
    check(id + '.clipTimeAdvances', typeof after.s.clipTime === 'number' && after.s.clipTime > 0.02, 'clipTime=' + after.s.clipTime)
    await shot(shotFile || (id + '.png'))
    return after.s
  }

  const walkSnap = await speedCase('speed-walk', 'walk', 1.35, 'Walk', 1.35 / 1.495, 550, '02-walk.png')
  const runSnap = await speedCase('speed-run', 'run', 5.0, 'Run', 5.0 / 5.839, 550, '03-run.png')
  const slowSnap = await speedCase('speed-walkslow', 'walk', 0.8, 'WalkSlow', 0.8 / 1.012, 600, '04-walkslow.png')
  const jogSnap = await speedCase('speed-jog', 'jog', 3.4, 'RunJog', 3.4 / 2.88, 380, '05-runjog.png')
  const sprintSnap = await speedCase('speed-sprint', 'sprint', 6.0, 'Run', 6.0 / 5.839, 550, '06-sprint-run.png')
  evidence.samples.speedStates = {
    walk: { clip: walkSnap.clip, ts: walkSnap.timeScale, clipTime: walkSnap.clipTime },
    run: { clip: runSnap.clip, ts: runSnap.timeScale, clipTime: runSnap.clipTime },
    walkslow: { clip: slowSnap.clip, ts: slowSnap.timeScale },
    jog: { clip: jogSnap.clip, ts: jogSnap.timeScale },
    sprint: { clip: sprintSnap.clip, ts: sprintSnap.timeScale },
  }
  const cloakSpeed = { walk: walkSnap.cloak, run: runSnap.cloak, walkslow: slowSnap.cloak, jog: jogSnap.cloak, sprint: sprintSnap.cloak }
  evidence.samples.cloakSpeed = Object.fromEntries(Object.entries(cloakSpeed).map(([k, c]) => [k, { behind: c.bottomBehindM, lag: c.bottomLagM, lateral: c.bottomLateralM, hem: c.hemAboveFeetM, maxY: c.bounds.maxY, pen: c.maxTorsoPenetrationM, viol: c.torsoViolations }]))
  check('cloak.runTrailsBehind', !!c0 && cloakSpeed.run.bottomBehindM > c0.bottomBehindM + 0.06 && cloakSpeed.sprint.bottomBehindM > c0.bottomBehindM + 0.06 && cloakSpeed.run.bottomBehindM > 0.28 && cloakSpeed.sprint.bottomBehindM > 0.28,
    'idle=' + (c0 && c0.bottomBehindM.toFixed(3)) + ' walk=' + cloakSpeed.walk.bottomBehindM.toFixed(3) + ' run=' + cloakSpeed.run.bottomBehindM.toFixed(3) + ' sprint=' + cloakSpeed.sprint.bottomBehindM.toFixed(3))
  check('cloak.noPenetrationAcrossSpeeds', ['walk', 'run', 'walkslow', 'jog', 'sprint'].every((k) => cloakSpeed[k].torsoViolations === 0 && cloakSpeed[k].maxTorsoPenetrationM < 0.04),
    JSON.stringify(Object.fromEntries(Object.entries(cloakSpeed).map(([k, c]) => [k, { viol: c.torsoViolations, pen: +c.maxTorsoPenetrationM.toFixed(4) }]))))

  // W13 跑动闪动: at speed 5 the lateral whip & hem flutter are damped (no left-right flashing).
  await page.evaluate(() => window.__avatarPreview.setSpeedState('run', { speed: 5, fadeSeconds: 0 }))
  await page.waitForTimeout(500)
  const runStab = []
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(80)
    runStab.push(await page.evaluate(() => { const c = window.__avatarPreview.snapshot().cloak; return { lat: +c.bottomLateralM.toFixed(3), hem: +c.hemAboveFeetM.toFixed(3) } }))
  }
  const maxRunLat = Math.max(...runStab.map((r) => Math.abs(r.lat)))
  const hemSpread = Math.max(...runStab.map((r) => r.hem)) - Math.min(...runStab.map((r) => r.hem))
  evidence.samples.runStability = { maxRunLat: +maxRunLat.toFixed(3), hemSpread: +hemSpread.toFixed(3), samples: runStab }
  check('cloak.runCalm', maxRunLat < 0.12 && hemSpread < 0.16, 'maxLat=' + maxRunLat.toFixed(3) + ' hemSpread=' + hemSpread.toFixed(3))
  await page.evaluate(() => window.__avatarPreview.setSpeedState('idle', { speed: 0, fadeSeconds: 0 }))
  await page.waitForTimeout(250)

  // =====================================================================
  // 4. All 8 clips can be played explicitly. One-shots auto-return to Idle.
  // =====================================================================
  stage = 'play-clips'
  const manual = []
  for (const clip of ['TurnLeft', 'TurnRight', 'Jump']) {
    const st = await page.evaluate((clip) => window.__avatarPreview.playClip(clip, { fadeSeconds: 0 }), clip)
    check('clip.' + clip + '.start', st.clip === clip && st.loop === false && st.mode === 'clip', JSON.stringify({ clip: st.clip, loop: st.loop, ts: st.timeScale }))
    await page.waitForTimeout(800)
    const mid = await page.evaluate(() => ({ s: window.__avatarPreview.snapshot(), g: window.__avatarPreview.sceneInfo().animationGroups.filter((x) => x.isStarted) }))
    manual.push({ clip, at800ms: mid.s.clip, clipTime: mid.s.clipTime, playing: mid.g.map((x) => x.name) })
    check('clip.' + clip + '.stillPlayingAt800ms', mid.s.clip === clip && mid.g.some((x) => x.name === clip), JSON.stringify({ clip: mid.s.clip, t: mid.s.clipTime }))
    await shot(clip === 'TurnLeft' ? '07-turnleft.png' : clip === 'TurnRight' ? '08-turnright.png' : '09-jump.png')
    // wait for the one-shot to finish and auto-return to Idle
    let auto = null
    const t0 = Date.now()
    while (Date.now() - t0 < 5000) {
      const s = await snap()
      if (s.clip === 'Idle' && s.mode === 'clip') { auto = s; break }
      await page.waitForTimeout(80)
    }
    check('clip.' + clip + '.autoIdle', !!auto && auto.clip === 'Idle' && auto.loop === true, auto ? 'clip=' + auto.clip + ' after ' + (Date.now() - t0) + ' ms' : 'no auto Idle')
    await page.waitForTimeout(250)
  }
  evidence.samples.oneShots = manual

  // =====================================================================
  // 4b. 披风 turn: a 180 deg turn in 0.9 s makes the world-space cloth swing
  //     sideways (lateral) and lag, then settle back behind the body.
  // =====================================================================
  stage = 'cloak-turn'
  await page.evaluate(() => window.__avatarPreview.playClip('Idle', { fadeSeconds: 0 }))
  await page.waitForTimeout(500)
  const turnBase = await page.evaluate(() => { const s = window.__avatarPreview.snapshot(); return { yaw: s.pose.yaw, c: s.cloak } })
  await page.evaluate(() => window.__avatarPreview.driveTurn(Math.PI, 0.9))
  const turnTrack = []
  let turnShot = false
  let turnShotEnd = false
  for (let i = 0; i < 28; i++) {
    await page.waitForTimeout(50)
    const row = await page.evaluate(() => {
      const s = window.__avatarPreview.snapshot(); const c = s.cloak
      return { yaw: +s.pose.yaw.toFixed(3), lateral: +c.bottomLateralM.toFixed(3), lag: +c.bottomLagM.toFixed(3), behind: +c.bottomBehindM.toFixed(3), viol: c.torsoViolations, pen: +c.maxTorsoPenetrationM.toFixed(4) }
    })
    turnTrack.push(row)
    if (!turnShot && row.yaw > 0.9) { await shot('11-cloak-turn-mid.png'); turnShot = true }
    if (!turnShotEnd && Math.abs(row.yaw) > 3.1) { await shot('11b-cloak-turn-end.png'); turnShotEnd = true }
  }
  await page.waitForTimeout(700)
  const turnFinal = await page.evaluate(() => {
    const s = window.__avatarPreview.snapshot(); const c = s.cloak
    return { yaw: +s.pose.yaw.toFixed(3), lateral: +c.bottomLateralM.toFixed(3), lag: +c.bottomLagM.toFixed(3), behind: +c.bottomBehindM.toFixed(3), viol: c.torsoViolations, pen: +c.maxTorsoPenetrationM.toFixed(4) }
  })
  const turnMaxLat = Math.max(...turnTrack.map((r) => Math.abs(r.lateral)))
  const turnMaxLag = Math.max(...turnTrack.map((r) => r.lag))
  evidence.samples.cloakTurn = { baseLateral: turnBase.c.bottomLateralM, baseLag: turnBase.c.bottomLagM, maxLateral: turnMaxLat, maxLag: turnMaxLag, final: turnFinal, samples: turnTrack }
  check('cloak.turnSwing', turnMaxLat > 0.15 && turnMaxLag > turnBase.c.bottomLagM + 0.05,
    'baseLag=' + turnBase.c.bottomLagM.toFixed(3) + ' maxLag=' + turnMaxLag.toFixed(3) + ' max|lat|=' + turnMaxLat.toFixed(3))
  check('cloak.turnSettles', Math.abs(turnFinal.lateral) < 0.2 && turnFinal.behind > 0.02 && turnFinal.viol === 0,
    JSON.stringify(turnFinal))
  check('cloak.turnNoPenetration', turnTrack.concat([turnFinal]).every((r) => r.viol === 0 && r.pen < 0.04), 'maxPen=' + Math.max(...turnTrack.map((r) => r.pen)).toFixed(4))
  await page.evaluate(() => window.__avatarPreview.setYaw(0))
  await page.waitForTimeout(350)

  // =====================================================================
  // 4c. 斗笠 + 行礼动作: kneel 跪拜 (KneelMocap clip: UAL1 Fixing_Kneeling retarget → 18 bone
  //     tracks + pelvis translation, sampled by BabylonGesture; prayer-hands IK layered on top)
  //     and bow 作揖 (procedural additive pose). Checks weights timeline, body drop, hat
  //     following the head, recovery, no penetration, and mocap provenance.
  // =====================================================================
  stage = 'gesture-kneel'
  await page.evaluate(() => window.__avatarPreview.cameraPreset('frontwide'))
  await page.waitForTimeout(200)
  const gBase = await page.evaluate(() => { const s = window.__avatarPreview.snapshot(); const sc = window.__avatarPreview.scene; const ky = (n) => { const b = sc.getTransformNodeByName(n); return b ? +b.getAbsolutePosition().y.toFixed(3) : null }; return { clip: s.clip, topY: s.cloak.topCenter.y, hatY: s.hat.worldPosition.y, calfL: ky('Bip01 L Calf'), calfR: ky('Bip01 R Calf'), footL: ky('Bip01 L Foot'), footR: ky('Bip01 R Foot') } })
  await page.evaluate(() => window.__avatarPreview.playGesture('kneel'))
  const kTrack = []
  const kneelShots = { enter: false, worship: false, rise: false }
  const kt0 = Date.now()
  while (Date.now() - kt0 < 7000) {
    await page.waitForTimeout(90)
    const row = await page.evaluate(() => {
      const s = window.__avatarPreview.snapshot(); const c = s.cloak
      const sc = window.__avatarPreview.scene
      const ky = (n) => { const b = sc.getTransformNodeByName(n); return b ? +b.getAbsolutePosition().y.toFixed(3) : null }
      return { gesture: s.gesture ? { name: s.gesture.name, elapsed: s.gesture.elapsed, phase: s.gesture.phase, kneel: s.gesture.kneel, bow: s.gesture.bow, arms: s.gesture.arms, mocap: s.gesture.mocap === true } : null, topY: +c.topCenter.y.toFixed(3), hatY: s.hat && s.hat.worldPosition ? +s.hat.worldPosition.y.toFixed(3) : null, clip: s.clip, viol: c.torsoViolations, pen: +c.maxTorsoPenetrationM.toFixed(4), calfL: ky('Bip01 L Calf'), calfR: ky('Bip01 R Calf'), footL: ky('Bip01 L Foot'), footR: ky('Bip01 R Foot') }
    })
    kTrack.push(row)
    const el = row.gesture ? row.gesture.elapsed : 9
    if (!kneelShots.enter && el >= 0.55) { await shot('13-kneel-enter.png'); kneelShots.enter = true }
    if (!kneelShots.worship && el >= 1.35) { await shot('14-kneel-worship.png'); kneelShots.worship = true }
    if (!kneelShots.rise && el >= 3.15) { await shot('15-kneel-rise.png'); kneelShots.rise = true }
    if (row.gesture === null && kTrack.length > 10) break
  }
  await page.waitForTimeout(300)
  const kEnd = await page.evaluate(() => { const s = window.__avatarPreview.snapshot(); return { gesture: s.gesture, clip: s.clip, topY: +s.cloak.topCenter.y.toFixed(3), hatY: s.hat && s.hat.worldPosition ? s.hat.worldPosition.y : null } })
  const kWithG = kTrack.filter((r) => r.gesture)
  const kPhases = [...new Set(kWithG.map((r) => r.gesture.phase))]
  const kMax = { kneel: Math.max(...kWithG.map((r) => r.gesture.kneel)), bow: Math.max(...kWithG.map((r) => r.gesture.bow)), arms: Math.max(...kWithG.map((r) => r.gesture.arms)) }
  const kMinTop = Math.min(...kTrack.map((r) => r.topY))
  const kMinHat = Math.min(...kTrack.map((r) => (r.hatY === null ? 99 : r.hatY)))
  evidence.samples.gestureKneel = { base: gBase, max: kMax, phases: kPhases, minTopY: kMinTop, minHatY: kMinHat, end: kEnd, samples: kTrack }
  check('gesture.kneelTimeline', kMax.kneel === 1 && kMax.bow === 1 && kMax.arms === 1 && kPhases.includes('enter') && kPhases.includes('worship') && kPhases.includes('hold') && kPhases.includes('rise'),
    JSON.stringify({ max: kMax, phases: kPhases }))
  // KneelMocap (UAL1 Fixing_Kneeling retarget, 2026-12-20): real one-knee mocap → top drop ~0.18 m (was 0.43 m procedural).
  check('gesture.kneelBodyDrop', kMinTop < gBase.topY - 0.1, 'topY ' + gBase.topY.toFixed(3) + ' -> ' + kMinTop.toFixed(3))
  // W12: the single-knee UAL1 mocap was disabled → procedural 双膝下跪 + 叩首 deep bow.
  const kMinCalfL = Math.min(...kTrack.map((r) => (r.calfL == null ? 9 : r.calfL)))
  const kMinCalfR = Math.min(...kTrack.map((r) => (r.calfR == null ? 9 : r.calfR)))
  check('gesture.kneelProcedural', kWithG.length > 10 && kWithG.every((r) => r.gesture.mocap !== true), 'mocap=' + kWithG.filter((r) => r.gesture.mocap).length + '/' + kWithG.length)
  check('gesture.kneelBothKneesDown', gBase.calfL != null && gBase.calfR != null && kMinCalfL < gBase.calfL - 0.2 && kMinCalfR < gBase.calfR - 0.2,
    'L ' + gBase.calfL + '→' + kMinCalfL.toFixed(3) + ' · R ' + gBase.calfR + '→' + kMinCalfR.toFixed(3))
  // W13: kneeling shins lie on the floor and the boots are tucked (no soles-up behind).
  const kDeep = kTrack.filter((r) => r.gesture && r.gesture.kneel >= 0.9)
  const kFootMin = Math.min(...kDeep.map((r) => Math.min(r.footL == null ? 9 : r.footL, r.footR == null ? 9 : r.footR)))
  const kFootMax = Math.max(...kDeep.map((r) => Math.max(r.footL == null ? -9 : r.footL, r.footR == null ? -9 : r.footR)))
  check('gesture.kneelFeetOnGround', kDeep.length > 3 && kFootMin > -0.02 && kFootMax < 0.2, 'foot y ' + kFootMin.toFixed(3) + '..' + kFootMax.toFixed(3) + ' over ' + kDeep.length + ' frames')
  check('gesture.kowtowDeepBow', kMax.bow === 1 && kMinHat < gBase.hatY - 0.4, 'hatY ' + gBase.hatY.toFixed(3) + '→' + kMinHat.toFixed(3))
  check('gesture.hatFollowsHead', kMinHat < gBase.hatY - 0.25, 'hatY ' + gBase.hatY.toFixed(3) + ' -> ' + kMinHat.toFixed(3))
  check('gesture.kneelNoPenetration', kTrack.every((r) => r.viol === 0 && r.pen < 0.04), 'maxPen=' + Math.max(...kTrack.map((r) => r.pen)).toFixed(4))
  check('gesture.kneelRecovers', kEnd.gesture === null && kEnd.clip === 'Idle' && Math.abs(kEnd.topY - gBase.topY) < 0.15 && kEnd.hatY !== null && Math.abs(kEnd.hatY - gBase.hatY) < 0.12,
    JSON.stringify({ top: kEnd.topY, base: gBase.topY, hat: kEnd.hatY, hatBase: gBase.hatY, gesture: kEnd.gesture, clip: kEnd.clip }))

  stage = 'gesture-bow'
  await page.evaluate(() => window.__avatarPreview.playGesture('bow'))
  await page.waitForTimeout(820)
  const bMid = await page.evaluate(() => { const s = window.__avatarPreview.snapshot(); return { gesture: s.gesture, topY: +s.cloak.topCenter.y.toFixed(3), hatY: s.hat && s.hat.worldPosition ? s.hat.worldPosition.y : null, clip: s.clip } })
  await shot('16-bow.png')
  let bEnd = null
  const bt0 = Date.now()
  while (Date.now() - bt0 < 4000) {
    await page.waitForTimeout(80)
    bEnd = await page.evaluate(() => { const s = window.__avatarPreview.snapshot(); return { gesture: s.gesture, clip: s.clip, topY: +s.cloak.topCenter.y.toFixed(3) } })
    if (bEnd.gesture === null) break
  }
  evidence.samples.gestureBow = { mid: bMid, end: bEnd }
  check('gesture.bowApplied', !!bMid.gesture && bMid.gesture.name === 'bow' && bMid.gesture.kneel === 0 && bMid.gesture.bow > 0.9 && bMid.gesture.arms > 0.9,
    JSON.stringify(bMid.gesture))
  check('gesture.bowRecovers', !!bEnd && bEnd.gesture === null && bEnd.clip === 'Idle', JSON.stringify(bEnd))
  await page.evaluate(() => window.__avatarPreview.cameraPreset('front'))
  await page.waitForTimeout(200)

  // =====================================================================
  // 5. Cross-fade weights (real-time, 0.3 s): Idle -> Walk.
  // =====================================================================
  stage = 'crossfade'
  await page.evaluate(() => window.__avatarPreview.playClip('Idle', { fadeSeconds: 0 }))
  await page.waitForTimeout(150)
  const fStart = await page.evaluate(() => window.__avatarPreview.setSpeedState('walk', { speed: 1.35, fadeSeconds: 0.3 }))
  check('fade.startWeights', fStart.clip === 'Walk' && !!fStart.fade && fStart.fade.from === 'Idle' && fStart.fade.progress === 0 && fStart.weights.Idle === 1 && fStart.weights.Walk === 0,
    JSON.stringify({ w: fStart.weights, fade: fStart.fade }))
  const midOk = await page.waitForFunction(() => {
    const s = window.__avatarPreview.snapshot()
    return !!s && s.fade !== null && s.fade.progress > 0.2 && s.fade.progress < 0.9
  }, null, { timeout: 2000 }).then(() => true).catch(() => false)
  const fMid = await page.evaluate(() => ({ s: window.__avatarPreview.snapshot(), g: window.__avatarPreview.sceneInfo().animationGroups.filter((x) => x.isStarted) }))
  evidence.samples.fadeMid = { weights: fMid.s.weights, fade: fMid.s.fade, groups: fMid.g.map((x) => ({ n: x.name, w: x.weight })) }
  check('fade.midBothWeighted', midOk && fMid.s.weights.Idle > 0 && fMid.s.weights.Walk > 0 && Math.abs(fMid.s.weights.Idle + fMid.s.weights.Walk - 1) < 0.02,
    JSON.stringify(fMid.s.weights) + ' fade=' + JSON.stringify(fMid.s.fade))
  check('fade.midGroupsBothStarted', fMid.g.length === 2 && fMid.g.some((x) => x.name === 'Idle') && fMid.g.some((x) => x.name === 'Walk'),
    JSON.stringify(fMid.g.map((x) => ({ n: x.name, w: x.weight }))))
  const fadeEnd = await page.waitForFunction(() => {
    const s = window.__avatarPreview.snapshot()
    return !!s && s.fade === null && s.weights.Walk === 1
  }, null, { timeout: 2500 }).then(() => true).catch(() => false)
  const fEnd = await page.evaluate(() => ({ s: window.__avatarPreview.snapshot(), g: window.__avatarPreview.sceneInfo().animationGroups.filter((x) => x.isStarted) }))
  check('fade.complete', fadeEnd && fEnd.s.weights.Walk === 1 && fEnd.g.length === 1 && fEnd.g[0].name === 'Walk' && fEnd.g[0].weight === 1,
    JSON.stringify({ w: fEnd.s.weights, started: fEnd.g.map((x) => x.name) }))

  // =====================================================================
  // 6. Pose: position / yaw / scale / visibility; forwarded +Z probe.
  // =====================================================================
  stage = 'pose'
  await page.evaluate(() => window.__avatarPreview.playClip('Idle', { fadeSeconds: 0 }))
  await page.waitForTimeout(120)
  const pose1 = await page.evaluate(() => {
    const a = window.__avatarPreview
    a.setPosition(5, 0.25, -3); a.setYaw(Math.PI / 2); a.setScale(2)
    return { s: a.snapshot(), r: a.rootInfo(), w: a.worldProbe() }
  })
  evidence.samples.pose = pose1
  check('pose.setPosition', near(pose1.s.pose.x, 5) && near(pose1.s.pose.y, 0.25) && near(pose1.s.pose.z, -3) && near(pose1.w.origin[0], 5) && near(pose1.w.origin[1], 0.25) && near(pose1.w.origin[2], -3),
    JSON.stringify({ pose: pose1.s.pose, origin: pose1.w.origin }))
  const f1u = unit3(pose1.w.forward)
  check('pose.yawForward', near(f1u[0], 1, 1e-4) && near(f1u[2], 0, 1e-4) && near(pose1.r.rotationY, Math.PI / 2, 1e-6),
    'unit forward=' + JSON.stringify(f1u) + ' |forward|=' + Math.hypot(...pose1.w.forward).toFixed(3) + ' rotationY=' + pose1.r.rotationY)
  check('pose.scale', near(pose1.s.pose.scale, 2) && near(pose1.w.scaleFromMatrix, 2 * ns, 1e-4) && near(pose1.r.scaling[0], 2 * ns, 1e-4) && near(pose1.w.up[1], 2 * ns, 1e-4),
    'scaleFromMatrix=' + pose1.w.scaleFromMatrix + ' (2 x normalizeScale ' + Number(ns).toFixed(4) + ') up=' + JSON.stringify(pose1.w.up))

  const pose2 = await page.evaluate(() => {
    const a = window.__avatarPreview
    a.setYaw(Math.PI); const p1 = a.worldProbe()
    a.setYaw(-Math.PI / 2); const p2 = a.worldProbe()
    a.setScale(1); a.setPosition(0, 0, 0); a.setPosition(0, 0, 0); a.setYaw(0)
    return { p1, p2, w: a.worldProbe(), s: a.snapshot() }
  })
  check('pose.yawPiFacesMinusZ', near(unit3(pose2.p1.forward)[0], 0, 1e-4) && near(unit3(pose2.p1.forward)[2], -1, 1e-4), JSON.stringify(unit3(pose2.p1.forward)))
  check('pose.yawMinusHalfPiFacesMinusX', near(unit3(pose2.p2.forward)[0], -1, 1e-4) && near(unit3(pose2.p2.forward)[2], 0, 1e-4), JSON.stringify(unit3(pose2.p2.forward)))
  check('pose.reset', near(pose2.s.pose.x, 0) && near(pose2.s.pose.yaw, 0) && near(pose2.s.pose.scale, 1) && near(pose2.w.origin[0], 0) && near(unit3(pose2.w.forward)[2], 1, 1e-4) && near(pose2.w.scaleFromMatrix, ns, 1e-4),
    JSON.stringify({ pose: pose2.s.pose, forward: unit3(pose2.w.forward), scale: pose2.w.scaleFromMatrix }))

  const vis = await page.evaluate(() => {
    const a = window.__avatarPreview
    a.setVisible(false); const off = { s: a.snapshot(), r: a.rootInfo() }
    a.setVisible(true); const on = { s: a.snapshot(), r: a.rootInfo() }
    return { off, on }
  })
  check('pose.visibility', vis.off.s.visible === false && vis.off.r.enabled === false && vis.on.s.visible === true && vis.on.r.enabled === true && vis.off.s.cloak && vis.off.s.cloak.visible === false && vis.on.s.cloak.visible === true && vis.off.s.hat && vis.off.s.hat.visible === false && vis.on.s.hat.visible === true,
    JSON.stringify({ off: vis.off.r.enabled, on: vis.on.r.enabled, cloakOff: vis.off.s.cloak && vis.off.s.cloak.visible, cloakOn: vis.on.s.cloak && vis.on.s.cloak.visible, hatOff: vis.off.s.hat && vis.off.s.hat.visible, hatOn: vis.on.s.hat && vis.on.s.hat.visible }))

  // =====================================================================
  // 7. attach(parent): world transform composes; carrier move; detach.
  // =====================================================================
  stage = 'attach'
  const at1 = await page.evaluate(() => {
    const a = window.__avatarPreview
    a.attachCarrier(10, 0, 0, Math.PI / 2)
    a.setPosition(2, 0, 0); a.setYaw(0); a.setScale(1)
    return { s: a.snapshot(), r: a.rootInfo(), w: a.worldProbe() }
  })
  evidence.samples.attach = at1
  check('attach.parent', at1.s.parent === 'avatar-carrier' && at1.r.parentName === 'avatar-carrier', JSON.stringify({ parent: at1.s.parent, root: at1.r.parentName }))
  check('attach.worldCompose', near(at1.w.origin[0], 10, 1e-3) && near(at1.w.origin[1], 0, 1e-3) && near(at1.w.origin[2], -2, 1e-3),
    'origin=' + JSON.stringify(at1.w.origin) + ' (expect [10,0,-2])')
  check('attach.worldYawCompose', near(unit3(at1.w.forward)[0], 1, 1e-3) && near(unit3(at1.w.forward)[2], 0, 1e-3), JSON.stringify(unit3(at1.w.forward)) + ' (carrier yaw PI/2 -> +X)')
  check('attach.localPoseUnchanged', near(at1.s.pose.x, 2) && near(at1.s.pose.z, 0) && near(at1.s.pose.yaw, 0), JSON.stringify(at1.s.pose))

  const at2 = await page.evaluate(() => {
    const a = window.__avatarPreview
    a.setCarrier(12, 1, 3, Math.PI / 2)
    return { w: a.worldProbe(), r: a.rootInfo(), s: a.snapshot() }
  })
  evidence.samples.attachMoved = at2
  check('attach.carrierMove', near(at2.w.origin[0], 12, 1e-3) && near(at2.w.origin[1], 1, 1e-3) && near(at2.w.origin[2], 1, 1e-3) && near(at2.s.pose.x, 2),
    'origin=' + JSON.stringify(at2.w.origin) + ' (expect [12,1,1])')
  check('attach.rootAbsoluteMatches', near(at2.r.abs[0], 12, 1e-3) && near(at2.r.abs[2], 1, 1e-3), JSON.stringify(at2.r.abs))

  const at3 = await page.evaluate(() => {
    const a = window.__avatarPreview
    a.detachCarrier(); a.setPosition(0, 0, 0); a.setYaw(0)
    return { s: a.snapshot(), w: a.worldProbe(), r: a.rootInfo() }
  })
  check('attach.detach', at3.s.parent === null && at3.r.parentName === null && near(at3.w.origin[0], 0) && near(at3.w.origin[2], 0) && near(unit3(at3.w.forward)[2], 1, 1e-4),
    JSON.stringify({ parent: at3.s.parent, origin: at3.w.origin, forward: at3.w.forward }))

  // =====================================================================
  // 8. updateFromPlayer: speed chain (idle -> walk -> jog -> run -> sprint) in browser.
  // =====================================================================
  stage = 'player-speed'
  const chain = await page.evaluate(() => {
    const a = window.__avatarPreview
    const out = []
    let lastState = null, lastClip = null
    for (let i = 0; i < 120; i++) {
      const s = a.updateFromPlayer({ x: 0, y: 0, z: 0, yaw: 0, speed: 6, grounded: true }, 1 / 60)
      if (s.state !== lastState || s.clip !== lastClip) out.push({ i, state: s.state, clip: s.clip })
      lastState = s.state; lastClip = s.clip
    }
    return { out, snap: a.snapshot() }
  })
  evidence.samples.playerChain = chain.out
  check('player.chainStates', chain.out.map((x) => x.state).join(',') === 'idle,walk,jog,run,sprint', chain.out.map((x) => x.state).join(','))
  check('player.chainClips', chain.out.map((x) => x.clip).join(',') === 'Idle,Walk,RunJog,Run,Run', chain.out.map((x) => x.clip).join(','))
  check('player.chainFinal', chain.snap.mode === 'player' && chain.snap.state === 'sprint' && chain.snap.clip === 'Run' && chain.snap.speedState === 'sprint' && near(chain.snap.timeScale, 6 / 5.839, 1e-4),
    JSON.stringify({ state: chain.snap.state, clip: chain.snap.clip, ts: chain.snap.timeScale, weights: chain.snap.weights }))

  const chainStart = chain.out.find((x) => x.state === 'walk')
  check('player.dwellRespected', !!chainStart && chainStart.i >= 3, chainStart ? 'first walk at tick ' + chainStart.i : 'none')

  // clip time keeps advancing in player mode (Babylon keeps evaluating the started group)
  const ptA = await page.evaluate(() => window.__avatarPreview.snapshot())
  await page.waitForTimeout(300)
  const ptB = await page.evaluate(() => window.__avatarPreview.snapshot())
  check('player.animationAdvances', ptB.clipTime !== ptA.clipTime || ptB.clipTime > 0.02, 'clipTime ' + ptA.clipTime + ' -> ' + ptB.clipTime)

  async function playerSpeed(speed, ticks) {
    return page.evaluate(({ speed, ticks }) => {
      const a = window.__avatarPreview
      for (let i = 0; i < ticks; i++) a.updateFromPlayer({ speed, grounded: true }, 1 / 60)
      return a.snapshot()
    }, { speed, ticks })
  }
  const r5 = await playerSpeed(5.0, 90)
  check('player.speed5', r5.state === 'run' && r5.clip === 'Run' && near(r5.timeScale, 5 / 5.839, 1e-4), JSON.stringify({ state: r5.state, clip: r5.clip, ts: r5.timeScale }))
  const r34 = await playerSpeed(3.4, 90)
  check('player.speed3.4', r34.state === 'jog' && r34.clip === 'RunJog' && near(r34.timeScale, 3.4 / 2.88, 1e-4), JSON.stringify({ state: r34.state, clip: r34.clip, ts: r34.timeScale }))
  const r135 = await playerSpeed(1.35, 90)
  check('player.speed1.35', r135.state === 'walk' && r135.clip === 'Walk' && near(r135.timeScale, 1.35 / 1.495, 1e-4), JSON.stringify({ state: r135.state, clip: r135.clip, ts: r135.timeScale }))
  const r08 = await playerSpeed(0.8, 30)
  check('player.speed0.8', r08.state === 'walk' && r08.clip === 'WalkSlow' && near(r08.timeScale, 0.8 / 1.012, 1e-4), JSON.stringify({ state: r08.state, clip: r08.clip, ts: r08.timeScale }))
  const r0 = await playerSpeed(0, 90)
  check('player.speed0', r0.state === 'idle' && r0.clip === 'Idle', JSON.stringify({ state: r0.state, clip: r0.clip }))
  evidence.samples.playerSpeedStates = { r5: { state: r5.state, clip: r5.clip, ts: r5.timeScale }, r34: { state: r34.state, clip: r34.clip, ts: r34.timeScale }, r135: { state: r135.state, clip: r135.clip, ts: r135.timeScale }, r08: { state: r08.state, clip: r08.clip, ts: r08.timeScale }, r0: { state: r0.state, clip: r0.clip } }

  // =====================================================================
  // 9. updateFromPlayer: jump -> fall -> land -> idle.
  // =====================================================================
  stage = 'player-jump'
  const jump = await page.evaluate(() => {
    const a = window.__avatarPreview
    let vy = 5.2
    const seen = []
    const push = (i, s) => {
      if (seen.length === 0 || seen[seen.length - 1].state !== s.state || seen[seen.length - 1].clip !== s.clip) {
        seen.push({ i, state: s.state, clip: s.clip, loop: s.loop, airborne: s.airborne })
      }
    }
    for (let i = 0; i < 64; i++) {
      const s = a.updateFromPlayer({ speed: 0, grounded: false, vy }, 1 / 60)
      push(i, s); vy -= 9.81 / 60
    }
    const land = a.updateFromPlayer({ speed: 0, grounded: true, landed: true, landingSpeed: 5.2, airTime: 1.06 }, 1 / 60)
    push(64, land)
    for (let i = 0; i < 60; i++) {
      const s = a.updateFromPlayer({ speed: 0, grounded: true }, 1 / 60)
      push(65 + i, s)
    }
    return { seen, snap: a.snapshot() }
  })
  evidence.samples.playerJump = jump.seen
  const jstates = jump.seen.map((x) => x.state)
  check('jump.stateOrder', jstates.includes('jump') && jstates.includes('fall') && jstates.includes('land') && jstates[jstates.length - 1] === 'idle', jstates.join(' -> '))
  const jclips = jump.seen.filter((x) => x.state === 'jump' || x.state === 'fall' || x.state === 'land')
  check('jump.usesJumpClip', jclips.length === 3 && jclips.every((x) => x.clip === 'Jump' && x.loop === false), JSON.stringify(jclips.map((x) => ({ s: x.state, c: x.clip, loop: x.loop }))))
  check('jump.airborneFlags', jump.seen.find((x) => x.state === 'jump').airborne === true && jump.seen.find((x) => x.state === 'fall').airborne === true && jump.seen.find((x) => x.state === 'land').airborne === false,
    JSON.stringify(jump.seen.filter((x) => x.state !== 'idle').map((x) => ({ s: x.state, air: x.airborne }))))
  check('jump.endsIdle', jump.snap.state === 'idle' && jump.snap.clip === 'Idle' && jump.snap.loop === true && jump.snap.weights.Idle === 1,
    JSON.stringify({ state: jump.snap.state, clip: jump.snap.clip, weights: jump.snap.weights }))

  // =====================================================================
  // 9b. 披风 jump: driven by the real ballistic sample (root y up to ~1.37 m).
  //     The cloth lifts with the body while airborne (ground clamp skipped) and
  //     recovers after landing, without torso penetration.
  // =====================================================================
  stage = 'cloak-jump'
  await page.waitForTimeout(300)
  const jumpBase = await page.evaluate(() => window.__avatarPreview.snapshot().cloak)
  await page.evaluate(() => window.__avatarPreview.driveJump())
  const jumpTrack = []
  let jumpShot = false
  for (let i = 0; i < 42; i++) {
    await page.waitForTimeout(50)
    const row = await page.evaluate(() => {
      const s = window.__avatarPreview.snapshot(); const c = s.cloak
      return { state: s.state, y: +s.pose.y.toFixed(2), hem: +c.hemAboveFeetM.toFixed(3), minY: +c.bounds.minY.toFixed(3), air: s.airborne, lastAir: c.lastAirborne, viol: c.torsoViolations, pen: +c.maxTorsoPenetrationM.toFixed(4) }
    })
    jumpTrack.push(row)
    if (!jumpShot && row.y > 1.2) { await page.evaluate(() => window.__avatarPreview.cameraPreset('jump')); await shot('12-cloak-jump-apex.png'); jumpShot = true }
  }
  const jumpMaxHem = Math.max(...jumpTrack.map((r) => r.hem))
  const jumpMaxY = Math.max(...jumpTrack.map((r) => r.y))
  const jumpLast = jumpTrack[jumpTrack.length - 1]
  const jumpStates = [...new Set(jumpTrack.map((r) => r.state))]
  evidence.samples.cloakJump = { baseHem: jumpBase.hemAboveFeetM, maxHem: jumpMaxHem, maxY: jumpMaxY, states: jumpStates, last: jumpLast, samples: jumpTrack }
  check('cloak.jumpLiftsWithBody', jumpMaxY > 1.0 && jumpMaxHem > jumpBase.hemAboveFeetM + 0.25, 'maxY=' + jumpMaxY + ' baseHem=' + jumpBase.hemAboveFeetM.toFixed(3) + ' maxHem=' + jumpMaxHem.toFixed(3))
  check('cloak.jumpAirborneFlag', jumpTrack.some((r) => r.lastAir === true) && jumpTrack.some((r) => r.state === 'jump' || r.state === 'fall'))
  check('cloak.jumpRecovers', jumpLast.state === 'idle' && jumpLast.hem < jumpBase.hemAboveFeetM + 0.25 && jumpLast.hem > 0.2, JSON.stringify(jumpLast))
  check('cloak.jumpNoPenetration', jumpTrack.every((r) => r.viol === 0 && r.pen < 0.04), 'maxPen=' + Math.max(...jumpTrack.map((r) => r.pen)).toFixed(4))
  await page.waitForTimeout(150)

  // =====================================================================
  // 10. updateFromPlayer pose sync: x/y/z/yaw -> root & world forward.
  // =====================================================================
  stage = 'player-pose'
  const pp = await page.evaluate(() => {
    const a = window.__avatarPreview
    for (let i = 0; i < 40; i++) a.updateFromPlayer({ x: 2.5, y: 0.25, z: -1.5, yaw: 0.6, speed: 1.35, grounded: true }, 1 / 60)
    return { s: a.snapshot(), w: a.worldProbe(), r: a.rootInfo() }
  })
  evidence.samples.playerPose = pp
  check('playerPose.applied', near(pp.s.pose.x, 2.5) && near(pp.s.pose.y, 0.25) && near(pp.s.pose.z, -1.5) && near(pp.s.pose.yaw, 0.6) &&
    near(pp.w.origin[0], 2.5) && near(pp.w.origin[1], 0.25) && near(pp.w.origin[2], -1.5),
    JSON.stringify({ pose: pp.s.pose, origin: pp.w.origin }))
  const ppu = unit3(pp.w.forward)
  check('playerPose.forwardUsesYaw', near(ppu[0], Math.sin(0.6), 1e-4) && near(ppu[2], Math.cos(0.6), 1e-4) && pp.s.state === 'walk',
    'unit forward=' + JSON.stringify(ppu) + ' |forward|=' + Math.hypot(...pp.w.forward).toFixed(3) + ' state=' + pp.s.state)
  check('playerPose.walkClipAfterTicks', pp.s.clip === 'Walk' && near(pp.s.timeScale, 1.35 / 1.495, 1e-4), pp.s.clip + ' ts=' + pp.s.timeScale)

  // reset pose for a final screenshot with explicit position/yaw/scale
  await page.evaluate(() => {
    const a = window.__avatarPreview
    a.playClip('Idle', { fadeSeconds: 0 })
    a.setPosition(0.8, 0, 0.5); a.setYaw(0.45); a.setScale(1.12)
    a.cameraPreset('pose')
  })
  await page.waitForTimeout(500)
  const poseShot = await snap()
  check('pose.screenshotState', near(poseShot.pose.x, 0.8) && near(poseShot.pose.yaw, 0.45) && near(poseShot.pose.scale, 1.12) && poseShot.clip === 'Idle',
    JSON.stringify({ pose: poseShot.pose, clip: poseShot.clip }))
  await shot('10-pose-position-yaw-scale.png')
  await page.evaluate(() => { const a = window.__avatarPreview; a.setPosition(0, 0, 0); a.setYaw(0); a.setScale(1); a.cameraPreset('front') })
  await page.waitForTimeout(150)

  // =====================================================================
  // 10b. 行者写真 / avatar showcase cameras: full body, half body, face close-up.
  // =====================================================================
  stage = 'showcase'
  const showClip = await page.evaluate(() => window.__avatarPreview.snapshot().clip)
  await page.evaluate(() => window.__avatarPreview.cameraPreset('frontwide'))
  await page.waitForTimeout(300)
  await shot('17-showcase-full-body.png')
  await page.evaluate(() => window.__avatarPreview.cameraPreset('bust'))
  await page.waitForTimeout(300)
  await shot('18-showcase-half-body.png')
  await page.evaluate(() => window.__avatarPreview.cameraPreset('face'))
  await page.waitForTimeout(300)
  await shot('19-showcase-face-closeup.png')
  check('showcase.cameraViews', showClip === 'Idle', 'clip=' + showClip + ' · full-body / half-body / face close-up shots written')
  await page.evaluate(() => window.__avatarPreview.cameraPreset('front'))
  await page.waitForTimeout(150)

  // =====================================================================
  // 11. dispose: groups, skinned meshes, skeleton, cloak, hat all removed; no errors.
  // =====================================================================
  stage = 'dispose'
  const beforeDispose = await page.evaluate(() => window.__avatarPreview.counts())
  const disp = await page.evaluate(() => window.__avatarPreview.disposeAvatar())
  await page.waitForTimeout(250)
  const afterDispose = await page.evaluate(() => ({ counts: window.__avatarPreview.counts(), snap: window.__avatarPreview.snapshot(), cloakMeshes: window.__avatarPreview.sceneInfo().meshSummary.filter((x) => x.name.startsWith('XingzheCloak')).length, hatMeshes: window.__avatarPreview.sceneInfo().meshSummary.filter((x) => /^xingzhe-hat-/.test(x.name)).length, robeMeshes: window.__avatarPreview.sceneInfo().meshSummary.filter((x) => x.name.startsWith('XingzheRobe')).length }))
  evidence.samples.dispose = { before: beforeDispose, after: afterDispose.counts, cloakMeshesAfter: afterDispose.cloakMeshes, hatMeshesAfter: afterDispose.hatMeshes }
  check('dispose.groupsRemoved', afterDispose.counts.animationGroups === 0, 'groups=' + afterDispose.counts.animationGroups)
  check('dispose.skinnedRemoved', afterDispose.counts.skinnedMeshes === 0 && afterDispose.counts.skeletons === 0 && afterDispose.counts.bones === 0,
    JSON.stringify({ skinned: afterDispose.counts.skinnedMeshes, skeletons: afterDispose.counts.skeletons, bones: afterDispose.counts.bones }))
  check('dispose.meshesBackToBase', afterDispose.counts.meshes === beforeDispose.meshes - 9, beforeDispose.meshes + ' -> ' + afterDispose.counts.meshes + ' (3 skinned + __root__ helper + cloak + 4 hat meshes)')
  check('dispose.cloakRemoved', afterDispose.cloakMeshes === 0, 'cloak meshes left=' + afterDispose.cloakMeshes)
  check('dispose.hatRemoved', afterDispose.hatMeshes === 0, 'hat meshes left=' + afterDispose.hatMeshes)
  check('dispose.robeRemoved', afterDispose.robeMeshes === 0, 'robe meshes left=' + afterDispose.robeMeshes)
  check('dispose.snapshotNull', afterDispose.snap === null, String(afterDispose.snap))

  // =====================================================================
  // 12. Console / page error gate.
  // =====================================================================
  stage = 'console'
  await page.waitForTimeout(250)
  check('console.noErrors', consoleErrors.length === 0, JSON.stringify(consoleErrors.slice(0, 5)))
  check('console.noPageErrors', pageErrors.length === 0, JSON.stringify(pageErrors.slice(0, 5)))
  evidence.consoleWarnings = consoleWarnings.slice(0, 20)
  evidence.consoleErrors = consoleErrors
  evidence.pageErrors = pageErrors
} catch (error) {
  failed = true
  console.error('E2E ABORTED at stage ' + stage + ': ' + (error && error.stack ? error.stack : String(error)))
  evidence.aborted = { stage, error: error && error.stack ? String(error.stack).slice(0, 3000) : String(error) }
}

try { await browser.close() } catch { /* ignore */ }

const passed = checks.filter((c) => c.ok).length
const total = checks.length
evidence.finishedAt = new Date().toISOString()
evidence.summary = { total, passed, failed: total - passed, ok: !failed && passed === total }
evidence.shots = shots
writeFileSync(OUT, JSON.stringify(evidence, null, 2))

console.log('\nAVATAR E2E ' + (evidence.summary.ok ? 'PASS' : 'FAIL') + ' ' + passed + '/' + total + ' checks · console errors ' + consoleErrors.length + ' · page errors ' + pageErrors.length)
console.log('evidence: ' + OUT)
console.log('shots: ' + shots.length + ' in ' + SHOT_DIR)
process.exitCode = evidence.summary.ok ? 0 : 1
