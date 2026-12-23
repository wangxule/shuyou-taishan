/**
 * audio-experience-e2e.mjs — task-111 audio experience e2e (real app + Chromium).
 *
 * Covers: AudioExperience start (user gesture) → 6 music + 8 ambience loaded →
 * section switching by route s → soundscape mix per place → guide panel →
 * narration play (subtitle cue, duck, stop) → offline AI answer → Esc close →
 * pause/resume via screen state. Uses the dev API on window.__openworld and the
 * real #audio-guide-* DOM.
 *
 * Usage: node tests/audio-experience-e2e.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/pano-audio/audio-experience-e2e.json.
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.AUDIO_E2E_OUT || resolve(ROOT, 'evidence', 'pano-audio', 'audio-experience-e2e.json')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await context.newPage()
const consoleErrors = []
const pageErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))

const checks = []
const samples = {}
let failed = false
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 600) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 260) : ''))
}
const waitFor = async (pred, timeout = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(70) } return false }
const ae = () => page.evaluate(() => window.__openworld.audioExperience?.() ?? null)
const guideDbg = () => page.evaluate(() => window.__openworld.audioGuide?.() ?? null)
const screenState = () => page.evaluate(() => window.__openworld.state())
const isShown = async (sel) => (await page.locator(sel).count()) > 0 && !((await page.locator(sel).getAttribute('class')) || '').includes('is-hidden')

try {
  await page.goto(BASE + '/?zone=full&vista=0&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitFor(() => page.evaluate(() => !!window.__openworld?.state?.().ready), 60000)
  check('boot.ready', ready)
  if (!ready) throw new Error('app did not become ready')
  await page.waitForTimeout(300)

  // ---- 1. before gesture: audio experience exists but not started ----------------
  const a0 = await ae()
  samples.boot = a0
  check('boot.audioExperienceApi', !!a0, a0 ? 'started=' + a0.started : 'null')
  check('boot.notStarted', a0 && a0.started === false && a0.musicPlaying === null, JSON.stringify({ started: a0?.started, music: a0?.musicPlaying }))
  check('boot.fabMounted', (await page.locator('#audio-guide-fab').count()) === 1)

  // Audio-v2: this suite covers the manual 听山 flow, so switch proximity auto-guide off first
  // (the default-on auto-guide path has its own tests/audio-autoguide-e2e.mjs).
  const sDis = await page.evaluate(() => window.__openworld.settingsUpdate({ autoGuide: false }))
  check('boot.autoGuideOffForManualFlow', sDis.autoGuide === false, JSON.stringify({ autoGuide: sDis.autoGuide }))

  // ---- 2. start click: AudioBus resumes, all clips load, daimiao music begins -----
  await page.click('#start-btn')
  await waitFor(() => page.evaluate(() => window.__openworld.audioExperience?.()?.bus?.contextState === 'running'), 8000)
  const loadedOk = await waitFor(async () => { const a = await ae(); return !!a && a.ready && a.loadedMusic.length === 6 && a.loadedAmbience.length === 8 }, 30000)
  check('start.audioRunning', (await ae())?.bus?.contextState === 'running', JSON.stringify((await ae())?.bus?.contextState))
  check('start.loadedAll', loadedOk, JSON.stringify({ m: (await ae())?.loadedMusic?.length, a: (await ae())?.loadedAmbience?.length }))
  const a1 = await ae()
  samples.afterStart = a1
  check('start.sectionDaimiao', a1.section.id === 'daimiao' && a1.musicPlaying === 'daimiao', JSON.stringify({ section: a1.section.id, playing: a1.musicPlaying }))
  check('start.soundscapeTemple', a1.soundscape.temple > 0.4 && a1.soundscape.wind > 0.1, JSON.stringify({ temple: a1.soundscape.temple, wind: a1.soundscape.wind }))
  check('start.noErrors', a1.errors.length === 0, JSON.stringify(a1.errors))
  check('start.oldDroneBedsOff', (await page.evaluate(() => window.__openworld.gameplay?.()?.audio?.beds ?? null)) === null, 'gameplay() is null without mainline; street check is c-slice-e2e')

  // ---- 3. section switching by s (teleport through the 6 movements) ---------------
  const steps = [
    { s: 1785, section: 'hongmen', label: '红门朝圣', want: (a) => a.soundscape.market > 0.4 },
    { s: 3000, section: 'shandao', label: '林泉问道', want: (a) => a.soundscape.birds > 0.2 },
    { s: 7038.0, section: 'yunti', label: '云梯天险', want: (a) => a.soundscape.stream > 0.5 && a.soundscape.waterfall > 0.5 },
    { s: 9168, section: 'tiandao', label: '天街云阙', want: (a) => a.soundscape.temple > 0.4 },
    { s: 9700, section: 'riguan', label: '旭日东升', want: (a) => a.section.id === 'riguan' },
  ]
  for (const step of steps) {
    await page.evaluate((s) => window.__openworld.teleportAtS(s), step.s)
    const reached = await waitFor(async () => { const a = await ae(); return !!a && a.section.id === step.section && a.musicPlaying === step.section }, 5000)
    const a = await ae()
    check('section.' + step.section, reached, JSON.stringify({ want: step.section, got: a.section.id, playing: a.musicPlaying, s: step.s }))
    check('soundscape.' + step.section, step.want(a), JSON.stringify(a.soundscape))
    samples['section_' + step.section] = { section: a.section, musicPlaying: a.musicPlaying, soundscape: a.soundscape, ambienceSummary: a.ambienceSummary }
    await page.waitForTimeout(120)
  }

  // ---- 4. guide panel opens with U (pointer lock is active, so the fab is covered by the canvas),
  //        26 stations, current = 玉皇顶 (s 9700). U releases pointer lock; screen stays playing. --
  const lockedBeforeU = (await screenState()).locked
  await page.keyboard.press('KeyU')
  const opened = await waitFor(() => isShown('#audio-guide-layer'), 3000)
  check('guide.panelOpens', opened, 'lockedBeforeU=' + lockedBeforeU)
  await waitFor(async () => (await screenState()).locked === false, 2000)
  check('guide.pointerLockReleased', (await screenState()).locked === false, 'locked=' + (await screenState()).locked)
  check('guide.screenStaysPlaying', (await screenState()).screen === 'playing', (await screenState()).screen)
  await waitFor(async () => (await guideDbg())?.stationId === 'yuhuangding', 3000)
  const gdbg = await guideDbg()
  check('guide.nearestStation', gdbg?.stationId === 'yuhuangding', JSON.stringify(gdbg))
  const optionCount = await page.locator('#ag-station option').count()
  check('guide.26StationOptions', optionCount === 26, String(optionCount))
  const narrationText = await page.locator('#ag-narration').textContent()
  check('guide.narrationRendered', (narrationText || '').includes('玉皇顶'), (narrationText || '').slice(0, 60))
  const sceneText = await page.locator('#ag-scene').textContent()
  check('guide.sceneStrip', (sceneText || '').includes('旭日东升') && (sceneText || '').includes('声景'), (sceneText || '').slice(0, 120))

  // ---- 5. play narration: playing, subtitle cue, duck music, then stop -----------
  const musicBefore = (await ae()).bus.effectiveGains.music
  await page.click('#ag-play')
  const started = await waitFor(async () => (await ae())?.guide?.playing === true, 5000)
  check('guide.playStarts', started, JSON.stringify((await ae())?.guide))
  await page.waitForTimeout(1100)
  const aPlay = await ae()
  samples.narration = { guide: aPlay.guide, ducks: aPlay.bus.ducks, effMusic: aPlay.bus.effectiveGains.music, musicBefore }
  check('guide.subtitleCue', aPlay.guide.cueIndex >= 0 && aPlay.guide.cueText.length > 0, JSON.stringify({ cueIndex: aPlay.guide.cueIndex, cueText: aPlay.guide.cueText }))
  check('guide.elapsedAdvances', aPlay.guide.elapsedMs > 500, String(aPlay.guide.elapsedMs))
  check('guide.ducksMusic', aPlay.bus.ducks.length === 1 && aPlay.bus.effectiveGains.music < musicBefore * 0.6, JSON.stringify({ ducks: aPlay.bus.ducks.length, before: musicBefore, after: aPlay.bus.effectiveGains.music }))
  await page.click('#ag-stop')
  await waitFor(async () => (await ae())?.guide?.playing === false, 3000)
  const aStop = await ae()
  check('guide.stop', aStop.guide.playing === false && aStop.guide.stationId === null, JSON.stringify(aStop.guide))
  await page.waitForTimeout(500)

  // ---- 6. offline AI guide: ask a seeded FAQ from the panel ------------------------
  await page.fill('#ag-ai-input', '十八盘有多少级台阶？')
  await page.click('#ag-ai-ask')
  const answered = await waitFor(async () => ((await page.locator('#ag-ai-answer').textContent()) || '').includes('1633'), 5000)
  const answerText = (await page.locator('#ag-ai-answer').textContent()) || ''
  samples.ai = { text: answerText.slice(0, 300) }
  check('guide.aiOfflineAnswer', answered, answerText.slice(0, 120))
  check('guide.aiOfflineMode', (await page.locator('#ag-ai-answer .ag-answer-meta').textContent() || '').includes('离线知识库'), '')
  check('guide.aiDebug', (await guideDbg())?.aiMode === 'offline' && (await guideDbg())?.historyLen >= 2, JSON.stringify(await guideDbg()))

  // ---- 7. station select: switch to 十八盘 → narration/anecdotes refresh ----------
  await page.selectOption('#ag-station', 'shibapan')
  await page.waitForTimeout(200)
  const shiNarr = (await page.locator('#ag-narration').textContent()) || ''
  const shiAnecd = (await page.locator('#ag-anecdotes').textContent()) || ''
  check('guide.selectStation', shiNarr.includes('十八盘') && shiAnecd.includes('1633'), JSON.stringify({ n: shiNarr.slice(0, 30), a: shiAnecd.slice(0, 50) }))

  // ---- 8. Esc closes the panel; Esc pauses the game → bus suspended; Esc resumes ---
  await page.keyboard.press('Escape')
  await waitFor(async () => !(await isShown('#audio-guide-layer')), 2000)
  check('guide.escCloses', !(await isShown('#audio-guide-layer')))
  check('guide.screenStillPlayingAfterClose', (await screenState()).screen === 'playing', (await screenState()).screen)

  await page.keyboard.press('Escape')
  const paused = await waitFor(async () => (await screenState()).screen === 'paused', 2500)
  check('pause.screen', paused, (await screenState()).screen)
  await waitFor(async () => (await ae())?.bus?.paused === true, 2500)
  const aPause = await ae()
  samples.pause = { screen: (await screenState()).screen, paused: aPause.bus.paused, ctx: aPause.bus.contextState }
  check('pause.busSuspended', aPause.bus.paused === true && aPause.bus.contextState === 'suspended', JSON.stringify(samples.pause))

  await page.keyboard.press('Escape')
  const resumed = await waitFor(async () => (await screenState()).screen === 'playing', 2500)
  await waitFor(async () => (await ae())?.bus?.paused === false && (await ae())?.bus?.contextState === 'running', 2500)
  const aResume = await ae()
  samples.resume = { screen: (await screenState()).screen, paused: aResume.bus.paused, ctx: aResume.bus.contextState }
  check('pause.resume', resumed && aResume.bus.paused === false && aResume.bus.contextState === 'running', JSON.stringify(samples.resume))
  check('final.noErrors', aResume.errors.length === 0, JSON.stringify(aResume.errors))
  check('final.noPageErrors', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 300))
} catch (error) {
  failed = true
  checks.push({ id: 'exception', ok: false, detail: String(error && error.stack || error).slice(0, 1200) })
  console.log('FAIL exception — ' + String(error && error.message || error).slice(0, 500))
}

const failedChecks = checks.filter((c) => !c.ok)
const report = {
  schemaVersion: 'audio-experience-e2e-1',
  generatedAt: new Date().toISOString(),
  url: BASE + '/?zone=full&vista=0&quality=standard',
  ok: failedChecks.length === 0 && !failed,
  total: checks.length,
  passed: checks.length - failedChecks.length,
  failed: failedChecks.length,
  checks,
  samples,
  consoleErrors: consoleErrors.slice(0, 30),
  pageErrors: pageErrors.slice(0, 30),
}
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(report, null, 2))
console.log('\n' + (report.ok ? 'PASS' : 'FAIL') + ': ' + report.passed + '/' + report.total + ' checks — wrote ' + OUT)
await browser.close()
process.exit(report.ok ? 0 : 1)
