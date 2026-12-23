/**
 * Panorama P1 avatar → app wiring e2e (task-96) — REAL app + WebGL2 + keyboard.
 *
 * Proves the 泰山行者 · 云阶 avatar is actually IN the running app:
 *   ?camera=third boot -> avatar loaded (GLB 7836 tris / 80 joints / 8 clips) ->
 *   visible=true, root enabled, 3 skinned meshes in the active-mesh list, projected screen box
 *   inside the viewport -> Idle advances -> start -> third-person A/B screenshot (photo mode
 *   hides the avatar at the SAME camera: pixel diff isolates the character silhouette) ->
 *   pointer-locked WASD walk (speed 2.2 -> Walk) -> Shift (5.0 -> Run) -> stop (Idle) ->
 *   V first-person hides / V again shows -> simulate() drives the state machine per tick ->
 *   teleport sync -> dispose removes groups/skeleton/skinned meshes -> default first-person
 *   boot has avatar hidden, then V shows it with the camera behind the character.
 *
 * Usage: node tests/avatar-app-e2e.mjs      (needs dev server: npm run dev, default 4180)
 * Writes: evidence/p1-avatar/app-e2e.json + evidence/p1-avatar/app-shots/*.png
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.AVATAR_APP_E2E_OUT || resolve(ROOT, 'evidence', 'p1-avatar', 'app-e2e.json')
const SHOT_DIR = process.env.AVATAR_APP_E2E_SHOTS || resolve(ROOT, 'evidence', 'p1-avatar', 'app-shots')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)

mkdirSync(SHOT_DIR, { recursive: true })
mkdirSync(dirname(OUT), { recursive: true })

const shaFile = (rel) => createHash('sha256').update(readFileSync(resolve(ROOT, rel))).digest('hex')
const GLB = 'public/data/avatar/taishan-xingzhe.glb'
const GLB_SHA = 'b96406d21a7ded719da4b431bd80ab9721121e49a3426dc2353724284657f337'
const EXPECT = { triangles: 7836, vertices: 4982, joints: 80, skinnedMeshes: 3, clips: 8, heightM: 1.75 }
const ARM = Math.hypot(4.2, 0.3) // third-person spring arm (4.2 m + 0.3 m shoulder offset)
const VIEWPORT = { width: 1280, height: 800 }
const CROP = { x0: 380, y0: 130, x1: 960, y1: 630 } // centre of the screen: free of HUD/photo UI text
const DIFF_THRESHOLD = 64

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: VIEWPORT })
const page = await context.newPage()
const consoleErrors = []
const pageErrors = []
const consoleWarnings = []
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500))
  else if (m.type() === 'warning') consoleWarnings.push(m.text().slice(0, 300))
})
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))

const checks = []
const samples = { timings: {}, shots: [] }
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 900) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 300) : ''))
}

const waitReady = async (pg, timeout = 120000) => {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    try { if (await pg.evaluate(() => !!(window.__openworld && window.__openworld.state().ready))) return true } catch {}
    await pg.waitForTimeout(100)
  }
  return false
}
const waitFor = async (pred, timeout = 5000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(60) } return false }
async function shot(pg, name) {
  const file = resolve(SHOT_DIR, name)
  await pg.screenshot({ path: file })
  samples.shots.push('evidence/p1-avatar/app-shots/' + name)
  return readFileSync(file)
}
/** One consistent read of avatar + state + b5 in the same JS turn. */
const readAll = (pg) => pg.evaluate(() => ({
  a: window.__openworld.avatar(),
  s: window.__openworld.state(),
  b5: window.__openworld.b5(),
}))
const near = (a, b, eps = 0.02) => Math.abs(a - b) <= eps
const brief = (a) => (a ? {
  loadState: a.loadState, error: a.error, visible: a.visible, shouldBeVisible: a.shouldBeVisible,
  clip: a.clip, state: a.state, stateKey: a.stateKey, mode: a.mode, speed: +a.speed.toFixed(3),
  pose: a.pose, clipTime: a.clipTime == null ? null : +a.clipTime.toFixed(3),
  transitions: a.transitions, weights: a.weights, scene: a.scene,
} : null)

/** Pixel diff between the third-person visible shot and the photo-mode (avatar hidden) shot.
 *  Both images are decoded in a throwaway page; the diff (a) counts, bbox and the AB crop /
 *  diff visual are returned as data URLs. */
async function diffShots(bufA, bufB, screenBox) {
  // Decode both PNGs in an offscreen canvas on the SAME page (a second page would become the
  // active tab and Chromium would throttle rAF / reject pointer lock on this one).
  // Photo mode seeds the exact third-person camera pose, so the only LARGE pixel change is the
  // avatar itself. HUD -> photo UI differences live outside CROP; the gradually advancing
  // time-of-day light only drifts a few grey levels, measured by the two control regions.
  const res = await page.evaluate(async ({ a, b, crop, box, threshold }) => {
    const load = async (b64) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + b64
      await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject })
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
      const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0)
      return ctx.getImageData(0, 0, c.width, c.height)
    }
    const A = await load(a); const B = await load(b)
    const W = A.width, H = A.height
    const boxW = box.x1 - box.x0
    const boxH = box.y1 - box.y0
    const boxPad = 8
    const inBox = (x, y) => x >= box.x0 - boxPad && x <= box.x1 + boxPad && y >= box.y0 - boxPad && y <= box.y1 + boxPad
    // Same-size background control regions left and right of the avatar (inside CROP).
    const controls = [
      { name: 'left', x0: Math.max(crop.x0, box.x0 - 40 - boxW), y0: box.y0 },
      { name: 'right', x0: box.x1 + 40, y0: box.y0 },
    ].map((c) => ({ ...c, x1: c.x0 + boxW, y1: c.y0 + boxH, pixels: 0 }))
    let changed = 0, inside = 0, outside = 0, total = 0, cxSum = 0, cySum = 0
    let minX = W, minY = H, maxX = -1, maxY = -1
    const diffCanvas = document.createElement('canvas'); diffCanvas.width = W; diffCanvas.height = H
    const dctx = diffCanvas.getContext('2d'); const dout = dctx.createImageData(W, H)
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4
        const d = Math.max(Math.abs(A.data[i] - B.data[i]), Math.abs(A.data[i + 1] - B.data[i + 1]), Math.abs(A.data[i + 2] - B.data[i + 2]))
        dout.data[i] = dout.data[i + 1] = dout.data[i + 2] = Math.min(255, d * 4); dout.data[i + 3] = 255
        if (x >= crop.x0 && x < crop.x1 && y >= crop.y0 && y < crop.y1) {
          total++
          if (d > threshold) {
            changed++
            if (inBox(x, y)) {
              inside++; cxSum += x; cySum += y
              if (x < minX) minX = x; if (x > maxX) maxX = x
              if (y < minY) minY = y; if (y > maxY) maxY = y
            } else {
              outside++
              for (const c of controls) if (x >= c.x0 && x < c.x1 && y >= c.y0 && y < c.y1) c.pixels++
            }
            dout.data[i] = 255; dout.data[i + 1] = 60; dout.data[i + 2] = 50
          }
        }
      }
    }
    dctx.putImageData(dout, 0, 0)
    const diffUrl = diffCanvas.toDataURL('image/png')
    // A/B side by side crop around the avatar screen box (margin 24 px).
    const m = 24
    const cx0 = Math.max(0, Math.floor(box.x0 - m)), cy0 = Math.max(0, Math.floor(box.y0 - m))
    const cx1 = Math.min(W, Math.ceil(box.x1 + m)), cy1 = Math.min(H, Math.ceil(box.y1 + m))
    const cw = cx1 - cx0, ch = cy1 - cy0
    const ab = document.createElement('canvas'); ab.width = cw * 2 + 8; ab.height = ch
    const actx = ab.getContext('2d')
    actx.fillStyle = '#111'; actx.fillRect(0, 0, ab.width, ab.height)
    const imgA = new Image(); imgA.src = 'data:image/png;base64,' + a; await new Promise((r, j) => { imgA.onload = r; imgA.onerror = j })
    const imgB = new Image(); imgB.src = 'data:image/png;base64,' + b; await new Promise((r, j) => { imgB.onload = r; imgB.onerror = j })
    actx.drawImage(imgA, cx0, cy0, cw, ch, 0, 0, cw, ch)
    actx.drawImage(imgB, cx0, cy0, cw, ch, cw + 8, 0, cw, ch)
    const boxArea = Math.max(1, Math.round(boxW * boxH))
    return {
      width: W, height: H,
      crop, threshold,
      cropPixels: total, changedPixels: changed,
      insideBoxPixels: inside, outsideBoxPixels: outside,
      insideRatio: +(inside / boxArea).toFixed(4),
      outsideRatio: +(outside / Math.max(1, total - boxArea)).toFixed(5),
      controls: controls.map((c) => ({ name: c.name, pixels: c.pixels, ratio: +(c.pixels / boxArea).toFixed(4) })),
      centroid: inside > 0 ? { x: Math.round(cxSum / inside), y: Math.round(cySum / inside) } : null,
      changedBox: maxX >= 0 ? { x0: minX, y0: minY, x1: maxX, y1: maxY } : null,
      diffUrl, abUrl: ab.toDataURL('image/png'), abCrop: { x0: cx0, y0: cy0, x1: cx1, y1: cy1, width: cw, height: ch },
    }
  }, { a: bufA.toString('base64'), b: bufB.toString('base64'), crop: CROP, box: screenBox, threshold: DIFF_THRESHOLD })
  const diffFile = resolve(SHOT_DIR, '05-avatar-pixel-diff.png')
  writeFileSync(diffFile, Buffer.from(res.diffUrl.split(',')[1], 'base64'))
  samples.shots.push('evidence/p1-avatar/app-shots/05-avatar-pixel-diff.png')
  const abFile = resolve(SHOT_DIR, '04b-avatar-ab-crop.png')
  writeFileSync(abFile, Buffer.from(res.abUrl.split(',')[1], 'base64'))
  samples.shots.push('evidence/p1-avatar/app-shots/04b-avatar-ab-crop.png')
  delete res.diffUrl; delete res.abUrl
  return res
}

let failed = false
let stage = 'init'
try {
  // =======================================================================================
  // A. ?camera=third boot: avatar loads before ready and is visible in the initial view.
  // =======================================================================================
  stage = 'boot'
  const tBoot = Date.now()
  await page.goto(BASE + '/?zone=street&camera=third&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitReady(page)
  samples.timings.bootMs = Date.now() - tBoot
  check('boot.ready', ready, samples.timings.bootMs + ' ms')
  if (!ready) throw new Error('app did not become ready on ?camera=third')
  await page.waitForTimeout(500)

  const boot = await readAll(page)
  samples.boot = { avatar: brief(boot.a), state: { screen: boot.s.screen, cameraMode: boot.s.cameraMode, x: boot.s.x, y: boot.s.y, z: boot.s.z, yaw: boot.s.yaw, s: boot.s.s, tick: boot.s.tick }, camera: boot.b5.camera }
  const ba = boot.a
  check('boot.avatarLoaded', !!ba && ba.loadState === 'ready' && ba.error === null, ba ? 'loadState=' + ba.loadState + ' error=' + ba.error : 'avatar() is null')
  check('boot.avatarIdle', !!ba && ba.clip === 'Idle' && ba.state === 'idle' && ba.mode === 'player' && ba.weights.Idle === 1 && ba.visible === true && ba.shouldBeVisible === true,
    ba ? JSON.stringify({ clip: ba.clip, state: ba.state, mode: ba.mode, weights: ba.weights, visible: ba.visible, should: ba.shouldBeVisible }) : 'null')
  check('boot.avatarModel', !!ba && ba.model && ba.model.triangles === EXPECT.triangles && ba.model.vertices === EXPECT.vertices && ba.model.joints === EXPECT.joints && ba.model.skinnedMeshes === EXPECT.skinnedMeshes && ba.model.clips.length === EXPECT.clips && ba.model.normalizedHeightM === EXPECT.heightM,
    ba && ba.model ? JSON.stringify({ tris: ba.model.triangles, verts: ba.model.vertices, joints: ba.model.joints, skinned: ba.model.skinnedMeshes, clips: ba.model.clips.length, height: ba.model.normalizedHeightM, loadMs: ba.model.loadMs }) : 'null')
  const bc0 = ba && ba.cloak
  // W14: the cloak was removed (default OFF) after it detached during running.
  check('boot.cloakRemoved', ba && ba.cloak === null, 'cloak=' + JSON.stringify(ba && ba.cloak))
  const bh0 = ba && ba.hat
  check('boot.hatLoaded', !!bh0 && bh0.enabled === true && bh0.visible === true && bh0.anchorBone === 'Bip01 Head' && bh0.meshCount === 4 && bh0.vertices === 1917 && bh0.triangles === 3652 && !!bh0.worldPosition && bh0.worldPosition.y > 1.55,
    bh0 ? JSON.stringify({ anchor: bh0.anchorBone, meshes: bh0.meshCount, verts: bh0.vertices, tris: bh0.triangles, y: +bh0.worldPosition.y.toFixed(3) }) : 'null')
  check('boot.sceneEnabled', !!ba && ba.scene && ba.scene.rootEnabled === true && ba.scene.geometryMeshes === 3 && ba.scene.enabledMeshes === 3 && ba.scene.activeMeshes === 3 && ba.scene.bones === 80,
    ba && ba.scene ? JSON.stringify(ba.scene) : 'null')
  check('boot.robeDefaultOff', ba && ba.robe === null, 'robe=' + JSON.stringify(ba && ba.robe))
  const bcovers = ba && ba.covers ? ba.covers : []
  check('boot.coversDefaultOff', bcovers.length === 0, JSON.stringify(bcovers.map((c) => c.layout)))
  const box = ba && ba.scene && ba.scene.screenBox
  const bcx = box ? (box.x0 + box.x1) / 2 : -1
  const bcy = box ? (box.y0 + box.y1) / 2 : -1
  check('boot.screenBoxOnScreen', !!box && box.onScreen === true && box.x0 > 380 && box.x1 < 900 && box.y0 > 250 && box.y1 < 700 && box.y1 - box.y0 > 120 && box.x1 - box.x0 > 40 && bcx > 500 && bcx < 780 && bcy > 320 && bcy < 600,
    box ? JSON.stringify({ ...box, center: [Math.round(bcx), Math.round(bcy)], w: box.x1 - box.x0, h: box.y1 - box.y0 }) : 'no screenBox')
  check('boot.poseMatchesSnapshot', !!ba && near(ba.pose.x, boot.s.x, 1e-6) && near(ba.pose.y, boot.s.y, 1e-6) && near(ba.pose.z, boot.s.z, 1e-6) && near(ba.pose.yaw, boot.s.yaw, 1e-6),
    ba ? JSON.stringify({ pose: ba.pose, state: { x: boot.s.x, y: boot.s.y, z: boot.s.z, yaw: boot.s.yaw } }) : 'null')
  const cam = boot.b5.camera
  check('boot.cameraThirdSeesAvatar', boot.b5.cameraMode === 'third' && !!cam && cam.mode === 'third' && cam.blocked === false && near(cam.armLength, ARM, 0.01) && near(cam.armLength, cam.desiredArmLength, 1e-6) && near(cam.pivot.y - boot.s.y, 1.55, 0.01) && near(Math.hypot(cam.position.x - cam.pivot.x, cam.position.y - cam.pivot.y, cam.position.z - cam.pivot.z), cam.armLength, 0.01),
    cam ? JSON.stringify({ arm: cam.armLength, desired: cam.desiredArmLength, blocked: cam.blocked, pivotY: +(cam.pivot.y - boot.s.y).toFixed(3), camY: cam.position.y }) : 'null')
  check('boot.titleThirdPersonShowsAvatar', boot.s.screen === 'title' && ba.visible === true && box && box.onScreen === true, 'screen=' + boot.s.screen + ' visible=' + ba.visible)
  check('boot.noApiErrors', (await page.evaluate(() => window.__openworld.errors())).length === 0, JSON.stringify(await page.evaluate(() => window.__openworld.errors())))

  const ct0 = ba.clipTime
  // Boot can be slow (hat build + GLB decode): poll up to ~3 s for the first visible Idle advance
  // instead of assuming 350 ms is always enough (2026-12-20: a 2.3 s boot produced a 0 -> 0 flake).
  let ct1 = ct0
  for (let i = 0; i < 20 && !(typeof ct1 === 'number' && ct1 !== ct0); i++) {
    await page.waitForTimeout(150)
    ct1 = (await readAll(page)).a.clipTime
  }
  check('boot.idleClipAdvances', typeof ct0 === 'number' && typeof ct1 === 'number' && ct1 !== ct0, ct0 + ' -> ' + ct1)

  await shot(page, '01-third-title.png')
  await page.evaluate(() => window.__openworld.startForTest())
  await page.waitForTimeout(500)
  const started = await readAll(page)
  check('start.screenPlaying', started.s.screen === 'playing' && started.s.started === true, 'screen=' + started.s.screen)
  check('start.avatarStillVisible', started.a.visible === true && started.a.shouldBeVisible === true && started.a.scene.enabledMeshes === 3 && started.a.scene.activeMeshes === 3 && started.a.clip === 'Idle', JSON.stringify({ v: started.a.visible, e: started.a.scene.enabledMeshes, a: started.a.scene.activeMeshes, clip: started.a.clip }))
  await page.waitForTimeout(250)
  const idleShot = await shot(page, '02-third-idle-visible.png')

  // =======================================================================================
  // B. Third-person A/B: photo mode seeds the SAME camera and hides the avatar.
  //    The pixel diff isolates the character silhouette from the unchanged street view.
  // =======================================================================================
  stage = 'photo-ab'
  const beforePhoto = await readAll(page)
  const preBox = beforePhoto.a.scene.screenBox
  const preCam = beforePhoto.b5.camera
  const photoEntered = await page.evaluate(() => window.__openworld.photoEnter())
  await page.waitForTimeout(400)
  const inPhoto = await page.evaluate(() => ({ photo: window.__openworld.photo(), screen: window.__openworld.state().screen }))
  const photoAv = await page.evaluate(() => window.__openworld.avatar())
  check('photo.entered', photoEntered === true && inPhoto.screen === 'photo' && inPhoto.photo.active === true, JSON.stringify({ photoEntered, screen: inPhoto.screen, active: inPhoto.photo.active }))
  check('photo.hidesAvatar', photoAv.visible === false && photoAv.shouldBeVisible === false && photoAv.scene.rootEnabled === false && photoAv.scene.enabledMeshes === 0 && photoAv.scene.activeMeshes === 0 && photoAv.clip === 'Idle',
    JSON.stringify({ visible: photoAv.visible, should: photoAv.shouldBeVisible, rootEnabled: photoAv.scene.rootEnabled, enabled: photoAv.scene.enabledMeshes, active: photoAv.scene.activeMeshes, clip: photoAv.clip }))
  check('photo.cloakRemoved', photoAv.cloak === null, 'cloak=' + JSON.stringify(photoAv.cloak))
  check('photo.cameraSeededFromThird', near(inPhoto.photo.position.x, preCam.position.x, 0.01) && near(inPhoto.photo.position.y, preCam.position.y, 0.01) && near(inPhoto.photo.position.z, preCam.position.z, 0.01) && near(inPhoto.photo.yaw, beforePhoto.s.yaw, 0.002) && near(inPhoto.photo.pitch, beforePhoto.s.pitch, 0.002) && near(inPhoto.photo.fov, 1.18, 0.002),
    JSON.stringify({ photo: { pos: inPhoto.photo.position, yaw: inPhoto.photo.yaw, pitch: inPhoto.photo.pitch, fov: inPhoto.photo.fov }, third: { pos: preCam.position, yaw: beforePhoto.s.yaw, pitch: beforePhoto.s.pitch } }))
  const hiddenShot = await shot(page, '03-photo-same-camera-avatar-hidden.png')
  const diff = await diffShots(idleShot, hiddenShot, preBox)
  samples.photoAB = diff
  const boxCenter = { x: (preBox.x0 + preBox.x1) / 2, y: (preBox.y0 + preBox.y1) / 2 }
  const ctrlMax = Math.max(...diff.controls.map((c) => c.ratio))
  // The character silhouette = a dense block of >64-level changes inside the avatar's projected
  // body screen box; the 2026-12-20 long robe/cloak extend a little outside it (outsideRatio .028
  // measured, still far above the same-size background controls).
  check('photo.pixelDiffFindsAvatar',
    diff.insideBoxPixels >= 3000 && diff.insideRatio >= 0.25 && diff.outsideRatio <= 0.05 && diff.insideRatio >= 15 * ctrlMax &&
    !!diff.centroid && near(diff.centroid.x, boxCenter.x, 30) && near(diff.centroid.y, boxCenter.y, 40) &&
    !!diff.changedBox && diff.changedBox.x0 >= preBox.x0 - 10 && diff.changedBox.x1 <= preBox.x1 + 10 && diff.changedBox.y0 >= preBox.y0 - 10 && diff.changedBox.y1 <= preBox.y1 + 10,
    JSON.stringify({ threshold: diff.threshold, changed: diff.changedPixels, inside: diff.insideBoxPixels, insideRatio: diff.insideRatio, outside: diff.outsideBoxPixels, outsideRatio: diff.outsideRatio, controls: diff.controls, centroid: diff.centroid, bbox: diff.changedBox, boxCenter, screenBox: preBox }))
  const photoExited = await page.evaluate(() => window.__openworld.photoExit())
  await page.waitForTimeout(400)
  const afterPhoto = await readAll(page)
  check('photo.exitRestoresAvatar', photoExited === true && afterPhoto.s.screen === 'playing' && afterPhoto.a.visible === true && afterPhoto.a.shouldBeVisible === true && afterPhoto.a.scene.enabledMeshes === 3 && afterPhoto.a.scene.activeMeshes === 3,
    JSON.stringify({ screen: afterPhoto.s.screen, visible: afterPhoto.a.visible, enabled: afterPhoto.a.scene.enabledMeshes, active: afterPhoto.a.scene.activeMeshes }))
  check('photo.exitCloakStillRemoved', afterPhoto.a.cloak === null, 'cloak=' + JSON.stringify(afterPhoto.a.cloak))

  // =======================================================================================
  // C. Real pointer-locked keyboard walk: Idle -> Walk (2.2 m/s) -> Run (5.0) -> Idle.
  // =======================================================================================
  stage = 'walk'
  await page.click('#resume-tip')
  const relocked = await waitFor(async () => (await page.evaluate(() => window.__openworld.state().locked)) === true, 3000)
  check('walk.pointerLock', relocked, 'locked=' + (await page.evaluate(() => window.__openworld.state().locked)))
  const startPos = (await readAll(page)).s
  const footBefore = await page.evaluate(() => window.__openworld.avatarFootsteps())
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(1200)
  const walk = await readAll(page)
  const footWalk = await page.evaluate(() => window.__openworld.avatarFootsteps())
  samples.footWalk = footWalk
  samples.walk = { avatar: brief(walk.a), state: { x: walk.s.x, z: walk.s.z, speed: walk.s.speed, s: walk.s.s, tick: walk.s.tick, cameraMode: walk.s.cameraMode } }
  check('walk.speedBrisk', walk.s.screen === 'playing' && walk.s.cameraMode === 'third' && walk.s.speed > 1.9 && walk.s.speed < 2.45, 'speed=' + walk.s.speed.toFixed(3) + ' tier=' + walk.s.speedTier)
  check('walk.avatarState', walk.a.state === 'walk' && (walk.a.clip === 'Walk' || walk.a.clip === 'WalkSlow') && walk.a.mode === 'player' && near(walk.a.speed, walk.s.speed, 0.01),
    JSON.stringify({ state: walk.a.state, stateKey: walk.a.stateKey, clip: walk.a.clip, ts: walk.a.timeScale, speed: walk.a.speed }))
  check('walk.poseTracksSnapshot', near(walk.a.pose.x, walk.s.x, 0.02) && near(walk.a.pose.z, walk.s.z, 0.02) && near(walk.a.pose.y, walk.s.y, 0.05) && near(walk.a.pose.yaw, walk.s.yaw, 0.01),
    JSON.stringify({ pose: walk.a.pose, state: { x: walk.s.x, y: walk.s.y, z: walk.s.z, yaw: walk.s.yaw } }))
  check('walk.movedInScene', Math.hypot(walk.a.pose.x - startPos.x, walk.a.pose.z - startPos.z) > 1.0, 'moved=' + Math.hypot(walk.a.pose.x - startPos.x, walk.a.pose.z - startPos.z).toFixed(2) + ' m')
  const walkBox = walk.a.scene.screenBox
  check('walk.visibleInScene', walk.a.visible === true && walk.a.scene.enabledMeshes === 3 && walk.a.scene.activeMeshes === 3 && !!walkBox && walkBox.onScreen === true, JSON.stringify(walkBox))
  check('footsteps.walkPlayed', !!footWalk && footWalk.played > ((footBefore && footBefore.played) || 0) && !!footWalk.last && footWalk.last.state === 'walk' && footWalk.last.surface === 'stone' && footWalk.last.gain > 0.2 && footWalk.last.gain < 0.8 && footWalk.enabled === true && footWalk.volume > 0.2 && footWalk.hasSink === true,
    JSON.stringify({ before: footBefore && footBefore.played, now: footWalk && { played: footWalk.played, last: footWalk.last, volume: footWalk.volume, audioState: footWalk.audioState, hasSink: footWalk.hasSink } }))
  const wt0 = walk.a.clipTime
  await page.waitForTimeout(250)
  const wt1 = (await readAll(page)).a.clipTime
  check('walk.clipTimeAdvances', typeof wt0 === 'number' && typeof wt1 === 'number' && wt1 !== wt0, wt0 + ' -> ' + wt1)
  await shot(page, '06-third-walk.png')

  await page.keyboard.down('ShiftLeft')
  await page.waitForTimeout(1100)
  const run = await readAll(page)
  const footRun = await page.evaluate(() => window.__openworld.avatarFootsteps())
  samples.footRun = footRun
  samples.run = { avatar: brief(run.a), state: { speed: run.s.speed, s: run.s.s, tick: run.s.tick } }
  check('run.speed', run.s.speed > 4.6 && run.s.speed < 5.35, 'speed=' + run.s.speed.toFixed(3))
  check('run.avatarState', run.a.state === 'run' && run.a.clip === 'Run', JSON.stringify({ state: run.a.state, clip: run.a.clip, ts: run.a.timeScale }))
  check('run.visibleInScene', run.a.visible === true && run.a.scene.activeMeshes === 3 && run.a.scene.screenBox && run.a.scene.screenBox.onScreen === true, JSON.stringify(run.a.scene.screenBox))
  check('footsteps.runLouder', !!footRun && !!footWalk && footRun.played > footWalk.played && !!footRun.last && footRun.last.state === 'run' && footRun.last.surface === 'stone' && footRun.last.gain > footWalk.last.gain,
    JSON.stringify({ walk: footWalk && { played: footWalk.played, gain: footWalk.last && footWalk.last.gain }, run: footRun && { played: footRun.played, last: footRun.last } }))
  await shot(page, '07-third-run.png')
  await page.keyboard.up('ShiftLeft')
  await page.keyboard.up('KeyW')
  await page.waitForTimeout(1500)
  const stopped = await readAll(page)
  check('stop.returnsToIdle', stopped.s.speed < 0.2 && stopped.a.state === 'idle' && stopped.a.clip === 'Idle' && stopped.a.weights.Idle === 1,
    JSON.stringify({ speed: stopped.s.speed, state: stopped.a.state, clip: stopped.a.clip, weights: stopped.a.weights }))

  // =======================================================================================
  // D. V toggles: first person hides the avatar; third person shows it again.
  // =======================================================================================
  stage = 'v-toggle'
  await page.keyboard.press('KeyV')
  await page.waitForTimeout(400)
  const fp = await readAll(page)
  check('first.vHidesAvatar', fp.s.cameraMode === 'first' && fp.a.visible === false && fp.a.shouldBeVisible === false && fp.a.scene.rootEnabled === false && fp.a.scene.enabledMeshes === 0 && fp.a.scene.activeMeshes === 0,
    JSON.stringify({ cameraMode: fp.s.cameraMode, visible: fp.a.visible, enabled: fp.a.scene.enabledMeshes, active: fp.a.scene.activeMeshes }))
  await shot(page, '08-first-person-avatar-hidden.png')
  await page.keyboard.press('KeyV')
  await page.waitForTimeout(400)
  const tp2 = await readAll(page)
  check('third.vShowsAvatarAgain', tp2.s.cameraMode === 'third' && tp2.a.visible === true && tp2.a.shouldBeVisible === true && tp2.a.scene.enabledMeshes === 3 && tp2.a.scene.activeMeshes === 3 && tp2.a.scene.screenBox && tp2.a.scene.screenBox.onScreen === true,
    JSON.stringify({ cameraMode: tp2.s.cameraMode, visible: tp2.a.visible, box: tp2.a.scene.screenBox }))

  // =======================================================================================
  // E. simulate() path: the per-tick updateFromPlayer hook drives the state machine, and
  //    reset()/teleportAtS() snap the avatar pose from the same snapshot (dt=0).
  // =======================================================================================
  stage = 'simulate'
  // reset() -> resetPlayer() -> PlayerController.teleport() warms up contact: the snapshot carries
  // landed=true, so the state machine legitimately plays one land/Jump beat, then settles to Idle.
  const afterReset = await page.evaluate(() => {
    window.__openworld.reset()
    const a = window.__openworld.avatar()
    const s = window.__openworld.state()
    return { pose: a && a.pose, state: { x: s.x, z: s.z }, clip: a && a.clip, stateId: a && a.state }
  })
  check('sim.resetSnapsAvatar', near(afterReset.pose.x, afterReset.state.x, 0.01) && near(afterReset.pose.z, afterReset.state.z, 0.01), JSON.stringify(afterReset))
  check('sim.resetLandedBeat', afterReset.stateId === 'land' && afterReset.clip === 'Jump', JSON.stringify({ stateId: afterReset.stateId, clip: afterReset.clip }))
  await page.waitForTimeout(800)
  const resetSettled = await readAll(page)
  check('sim.resetSettlesIdle', resetSettled.s.speed < 0.2 && resetSettled.a.state === 'idle' && resetSettled.a.clip === 'Idle', JSON.stringify({ speed: resetSettled.s.speed, state: resetSettled.a.state, clip: resetSettled.a.clip }))
  const beforeSimTransitions = resetSettled.a.transitions
  const sim = await page.evaluate(async () => {
    const r = await window.__openworld.simulate(1.2, { speedTier: 'run' })
    const afterSim = { a: window.__openworld.avatar(), s: window.__openworld.state() }
    return {
      sim: { ok: r.ok, startS: r.startS, endS: r.endS, simulatedTicks: r.simulatedTicks, speedTier: r.speedTier, stuck: r.stuck },
      afterSim: {
        pose: afterSim.a && afterSim.a.pose, state: { x: afterSim.s.x, y: afterSim.s.y, z: afterSim.s.z, yaw: afterSim.s.yaw, speed: afterSim.s.speed },
        clip: afterSim.a && afterSim.a.clip, stateId: afterSim.a && afterSim.a.state, speed: afterSim.a && afterSim.a.speed, transitions: afterSim.a && afterSim.a.transitions,
      },
    }
  })
  samples.simulate = { afterReset, resetSettled: { clip: resetSettled.a.clip, stateId: resetSettled.a.state }, beforeSimTransitions, ...sim }
  check('sim.tickDrivesRunState', sim.sim.ok === true && sim.sim.endS - sim.sim.startS > 2 && sim.sim.speedTier === 'run' && sim.afterSim.stateId === 'run' && sim.afterSim.clip === 'Run' && sim.afterSim.transitions > beforeSimTransitions,
    JSON.stringify({ sim: sim.sim, state: sim.afterSim.stateId, clip: sim.afterSim.clip, transitions: [beforeSimTransitions, sim.afterSim.transitions] }))
  check('sim.poseTracksSnapshot', near(sim.afterSim.pose.x, sim.afterSim.state.x, 0.01) && near(sim.afterSim.pose.z, sim.afterSim.state.z, 0.01) && near(sim.afterSim.pose.yaw, sim.afterSim.state.yaw, 0.01) && near(sim.afterSim.speed, sim.afterSim.state.speed, 0.01),
    JSON.stringify({ pose: sim.afterSim.pose, state: sim.afterSim.state }))
  await page.waitForTimeout(1600)
  const settled = await readAll(page)
  check('sim.settlesToIdle', settled.s.speed < 0.2 && settled.a.state === 'idle' && settled.a.clip === 'Idle', JSON.stringify({ speed: settled.s.speed, state: settled.a.state, clip: settled.a.clip }))
  await shot(page, '09-third-after-sim-idle.png')

  const tp = await page.evaluate(() => {
    const s = window.__openworld.teleportAtS(1700, 0)
    const a = window.__openworld.avatar()
    return { state: { x: s.x, y: s.y, z: s.z, yaw: s.yaw }, pose: a && a.pose, clip: a && a.clip, stateId: a && a.state }
  })
  check('teleport.avatarFollowsSnapshot', near(tp.pose.x, tp.state.x, 0.01) && near(tp.pose.z, tp.state.z, 0.01) && near(tp.pose.yaw, tp.state.yaw, 0.01), JSON.stringify(tp))
  await page.waitForTimeout(700)

  // =======================================================================================
  // E2. 寺庙跪拜 (B) + 观相镜头 (H): nearestWorshipSite → prompt → playGesture('kneel');
  //     H cycles off → full(全身) → bust(半身) → face(脸部特写) → off.
  // =======================================================================================
  stage = 'avatar-worship'
  await page.evaluate(() => { window.__openworld.teleportAtS(1677.3, 0) })
  const promptUp = await page.waitForFunction(() => {
    const w = window.__openworld.avatarWorship()
    return !!w && w.promptVisible === true && !!w.site && w.site.id === 'guandimiao'
  }, null, { timeout: 4000 }).then(() => true).catch(() => false)
  const w0 = await page.evaluate(() => {
    const el = document.getElementById('avatar-worship-prompt')
    return { w: window.__openworld.avatarWorship(), text: el ? el.textContent || '' : '', display: el ? getComputedStyle(el).display : null }
  })
  samples.worshipPrompt = w0
  check('worship.promptAtTemple', promptUp && w0.w.site && w0.w.site.id === 'guandimiao' && w0.w.promptVisible === true && w0.display === 'flex' && w0.text.indexOf('跪拜祈福') >= 0 && w0.text.indexOf('关帝庙') >= 0, JSON.stringify(w0))
  await shot(page, '12-third-worship-prompt.png')
  await page.keyboard.press('KeyB')
  await page.waitForTimeout(500)
  const k1 = await page.evaluate(() => { const a = window.__openworld.avatar(); return { g: a && a.gesture, clip: a && a.clip, state: a && a.state } })
  check('worship.kneelStarts', !!k1.g && k1.g.name === 'kneel' && k1.g.active === true && k1.g.kneel > 0.3, JSON.stringify(k1.g))
  check('worship.kneelProcedural', !!k1.g && k1.g.mocap !== true, JSON.stringify({ mocap: k1.g && k1.g.mocap, name: k1.g && k1.g.name }))
  await page.waitForTimeout(1000)
  const k2 = await page.evaluate(() => { const a = window.__openworld.avatar(); return { g: a && a.gesture } })
  check('worship.kneelBows', !!k2.g && k2.g.kneel >= 0.99 && k2.g.bow >= 0.9 && k2.g.arms >= 0.9, JSON.stringify(k2.g))
  await shot(page, '13-third-kneel.png')
  const kneelDone = await page.waitForFunction(() => window.__openworld.avatar() && window.__openworld.avatar().gesture === null, null, { timeout: 6000 }).then(() => true).catch(() => false)
  await page.waitForTimeout(300)
  const k3 = await page.evaluate(() => { const a = window.__openworld.avatar(); return { clip: a && a.clip, state: a && a.state, g: a && a.gesture, w: window.__openworld.avatarWorship() } })
  check('worship.kneelRecovers', kneelDone && k3.g === null && k3.clip === 'Idle' && k3.state === 'idle' && k3.w.promptVisible === true, JSON.stringify(k3))

  stage = 'avatar-view'
  const fov0 = await page.evaluate(() => window.__openworld.settings().settings.fov)
  const viewInfo = async () => page.evaluate(() => {
    const w = window.__openworld.avatarWorship()
    const a = window.__openworld.avatar()
    const p = a && a.pose
    let dot = null
    if (w.camera && p) dot = (w.camera.x - p.x) * Math.sin(p.yaw) + (w.camera.z - p.z) * Math.cos(p.yaw)
    return { w, dot, avatarVisible: a && a.visible, clip: a && a.clip }
  })
  await page.keyboard.press('KeyH')
  await page.waitForTimeout(400)
  const v1 = await viewInfo()
  check('view.fullBody', v1.w.view === 'full' && Math.abs(v1.w.camera.fov - 0.6) < 1e-6 && v1.dot > 3 && v1.avatarVisible === true, JSON.stringify({ view: v1.w.view, fov: v1.w.camera && v1.w.camera.fov, dot: v1.dot }))
  await shot(page, '14-avatar-full-body.png')
  await page.keyboard.press('KeyH')
  await page.waitForTimeout(400)
  const v2 = await viewInfo()
  check('view.halfBody', v2.w.view === 'bust' && Math.abs(v2.w.camera.fov - 0.5) < 1e-6 && v2.dot > 1.5, JSON.stringify({ view: v2.w.view, fov: v2.w.camera && v2.w.camera.fov, dot: v2.dot }))
  await shot(page, '15-avatar-half-body.png')
  await page.keyboard.press('KeyH')
  await page.waitForTimeout(400)
  const v3 = await viewInfo()
  check('view.faceCloseup', v3.w.view === 'face' && Math.abs(v3.w.camera.fov - 0.42) < 1e-6 && v3.dot > 0.8 && v3.dot < 1.2, JSON.stringify({ view: v3.w.view, fov: v3.w.camera && v3.w.camera.fov, dot: v3.dot }))
  await shot(page, '16-avatar-face-closeup.png')
  await page.keyboard.press('KeyH')
  await page.waitForTimeout(400)
  const v4 = await page.evaluate(() => ({ w: window.__openworld.avatarWorship(), fov: window.__openworldApp.scene.activeCamera.fov }))
  check('view.offRestoresCamera', v4.w.view === null && Math.abs(v4.fov - fov0) < 1e-6, JSON.stringify({ view: v4.w.view, fov: v4.fov, fov0 }))

  // =======================================================================================
  // F. Dispose: removes the 8 groups / 3 skinned meshes / skeleton / bones; avatar() -> null.
  // =======================================================================================
  stage = 'dispose'
  const countsBefore = await page.evaluate(() => {
    const sc = window.__openworldApp.scene
    return { meshes: sc.meshes.length, skinnedMeshes: sc.meshes.filter((m) => !!m.skeleton).length, skeletons: sc.skeletons.length, animationGroups: sc.animationGroups.length, transformNodes: sc.transformNodes.length }
  })
  const disposeRes = await page.evaluate(() => {
    try { window.__openworldApp.dispose() } catch (e) { return { error: String(e) } }
    const sc = window.__openworldApp.scene
    const after = { meshes: sc.meshes.length, skinnedMeshes: sc.meshes.filter((m) => !!m.skeleton).length, skeletons: sc.skeletons.length, animationGroups: sc.animationGroups.length, transformNodes: sc.transformNodes.length }
    let second = 'ok'
    try { window.__openworldApp.dispose() } catch (e) { second = String(e) }
    return { after, avatar: window.__openworld.avatar(), second, stateReady: window.__openworld.state().ready }
  })
  samples.dispose = { before: countsBefore, ...disposeRes }
  // 3 skinned geometry meshes + the loader's zero-vertex __root__ helper + 4 scene-level straw-hat
  // meshes leave scene.meshes (cloak removed in W14). GA-08 (bugfix-world-audio): dispose() now
  // also tears down the streamer zone (its cell visuals), weather binding, NPC population,
  // gameplay DOM and the shared AudioBus, so the total mesh delta is no longer exactly 8 — the
  // avatar-specific skinned/skeleton/animation-group deltas stay exact, and all skinned meshes
  // are gone.
  check('dispose.sceneCleaned', disposeRes.after && countsBefore.skinnedMeshes - disposeRes.after.skinnedMeshes === 3 && countsBefore.skeletons - disposeRes.after.skeletons === 1 && countsBefore.animationGroups - disposeRes.after.animationGroups === 9 && countsBefore.meshes - disposeRes.after.meshes >= 8 && disposeRes.after.skinnedMeshes === 0 && disposeRes.after.animationGroups === 0,
    JSON.stringify({ before: countsBefore, after: disposeRes.after }))
  check('dispose.avatarGone', disposeRes.avatar === null, 'avatar()=' + JSON.stringify(disposeRes.avatar))
  check('dispose.idempotentAndAlive', disposeRes.second === 'ok' && disposeRes.stateReady === true, JSON.stringify({ second: disposeRes.second, ready: disposeRes.stateReady }))
  const afterWiring = await page.evaluate(() => { const w = window.__openworld.avatarWorship(); const el = document.getElementById('avatar-worship-prompt'); return { site: w.site, view: w.view, promptDisplay: el ? el.style.display : null } })
  check('dispose.avatarWiringCleared', afterWiring.site === null && afterWiring.view === null && afterWiring.promptDisplay === 'none', JSON.stringify(afterWiring))
  await page.waitForTimeout(300)
  await shot(page, '10-after-dispose.png')
  check('dispose.noNewErrors', (await page.evaluate(() => window.__openworld.errors())).length === 0, JSON.stringify(await page.evaluate(() => window.__openworld.errors())))
  await page.close()

  // =======================================================================================
  // G. Default (first-person) boot in a FRESH context: avatar hidden, state machine alive;
  //    click 开始行走 → V → third-person camera behind the character = avatar visible.
  // =======================================================================================
  stage = 'default-first-person'
  const ctx2 = await browser.newContext({ viewport: VIEWPORT })
  const p2 = await ctx2.newPage()
  const p2Errors = []
  const p2ConsoleErrors = []
  p2.on('pageerror', (e) => p2Errors.push(String(e).slice(0, 500)))
  p2.on('console', (m) => { if (m.type() === 'error') p2ConsoleErrors.push(m.text().slice(0, 300)) })
  await p2.goto(BASE + '/?zone=street&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready2 = await waitReady(p2)
  check('default.ready', ready2)
  await p2.waitForTimeout(500)
  const d0 = await p2.evaluate(() => ({ s: window.__openworld.state(), a: window.__openworld.avatar() }))
  check('default.firstPersonBootHidesAvatar', d0.s.cameraMode === 'first' && d0.a.visible === false && d0.a.shouldBeVisible === false && d0.a.scene.enabledMeshes === 0 && d0.a.scene.activeMeshes === 0,
    JSON.stringify({ cameraMode: d0.s.cameraMode, visible: d0.a.visible, enabled: d0.a.scene.enabledMeshes }))
  check('default.hiddenAvatarStillAnimates', d0.a.clip === 'Idle' && d0.a.mode === 'player' && typeof d0.a.clipTime === 'number', JSON.stringify({ clip: d0.a.clip, mode: d0.a.mode, clipTime: d0.a.clipTime }))
  await p2.click('#start-btn')
  await p2.waitForTimeout(500)
  const lock2 = await p2.evaluate(() => window.__openworld.state().locked)
  await p2.keyboard.press('KeyV')
  await p2.waitForTimeout(500)
  const d1 = await p2.evaluate(() => ({ s: window.__openworld.state(), a: window.__openworld.avatar(), b5: window.__openworld.b5() }))
  samples.default = { locked: lock2, cameraMode: d1.s.cameraMode, visible: d1.a.visible, box: d1.a.scene.screenBox, arm: d1.b5.camera && d1.b5.camera.armLength, blocked: d1.b5.camera && d1.b5.camera.blocked }
  check('default.vShowsAvatarOnThirdPerson', lock2 === true && d1.s.cameraMode === 'third' && d1.a.visible === true && d1.a.shouldBeVisible === true && d1.a.scene.enabledMeshes === 3 && d1.a.scene.activeMeshes === 3 && !!d1.a.scene.screenBox && d1.a.scene.screenBox.onScreen === true,
    JSON.stringify(samples.default))
  check('default.thirdCameraNotBlockedAtSpawn', !!d1.b5.camera && d1.b5.camera.blocked === false && near(d1.b5.camera.armLength, ARM, 0.01) && d1.a.scene.screenBox.x1 - d1.a.scene.screenBox.x0 > 40 && d1.a.scene.screenBox.y1 - d1.a.scene.screenBox.y0 > 120,
    JSON.stringify({ arm: d1.b5.camera && d1.b5.camera.armLength, blocked: d1.b5.camera && d1.b5.camera.blocked, box: d1.a.scene.screenBox }))
  await shot(p2, '11-v-toggle-third-person-default.png')
  check('default.noErrors', p2Errors.length === 0 && p2ConsoleErrors.length === 0, JSON.stringify({ pageErrors: p2Errors.slice(0, 3), consoleErrors: p2ConsoleErrors.slice(0, 3) }))
  await ctx2.close()

  // =======================================================================================
  // H. Final error budgets (main page).
  // =======================================================================================
  stage = 'final'
  const apiErrors = await page.evaluate(() => window.__openworld.errors()).catch(() => [])
  samples.final = { consoleErrors: consoleErrors.length, pageErrors: pageErrors.length, consoleWarnings: consoleWarnings.slice(0, 10), apiErrors }
  check('final.consoleErrorsZero', consoleErrors.length === 0, JSON.stringify(consoleErrors.slice(0, 5)))
  check('final.pageErrorsZero', pageErrors.length === 0, JSON.stringify(pageErrors.slice(0, 5)))
  check('final.apiErrorsZero', apiErrors.length === 0, JSON.stringify(apiErrors.slice(0, 5)))
  check('final.shotsWritten', samples.shots.length >= 10, samples.shots.length + ' images')
} catch (error) {
  failed = true
  check('e2e.exception', false, error instanceof Error ? error.stack || error.message : String(error))
  console.error(error)
} finally {
  try { await browser.close() } catch {}
  const pass = checks.filter((c) => c.ok).length
  const fail = checks.length - pass
  const summary = {
    schemaVersion: 'panorama-p1-avatar-app-e2e-1',
    task: 'task-96',
    generatedAt: new Date().toISOString(),
    url: BASE + '/?camera=third',
    verdict: !failed && fail === 0 ? 'PASS' : 'FAIL',
    summary: { total: checks.length, pass, fail, consoleErrors: consoleErrors.length, pageErrors: pageErrors.length },
    inputs: {
      appTsSha256: shaFile('src/game/app.ts'),
      avatarFootstepsTsSha256: shaFile('src/game/avatarFootsteps.ts'),
      avatarVisualSha256: shaFile('src/game/avatarVisual.ts'),
      glbSha256: shaFile(GLB),
      glbBytes: readFileSync(resolve(ROOT, GLB)).length,
      glbShaMatches: shaFile(GLB) === GLB_SHA,
      manifestSha256: shaFile('public/data/avatar/avatar-manifest.json'),
      expect: EXPECT,
    },
    checks,
    samples,
    consoleErrors,
    consoleWarnings,
    pageErrors,
  }
  writeFileSync(OUT, JSON.stringify(summary, null, 2) + '\n')
  console.log('')
  console.log('AVATAR-APP-E2E: ' + summary.verdict + ' — ' + pass + '/' + checks.length + ' checks; consoleErrors=' + consoleErrors.length + ' pageErrors=' + pageErrors.length)
  console.log('evidence: ' + OUT)
  process.exit(summary.verdict === 'PASS' ? 0 : 1)
}