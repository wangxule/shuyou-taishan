/**
 * C vertical slice e2e (task-62): the real app + real DOM + real pointer-locked keyboard.
 *
 * Proves the gameplay core is wired end-to-end on the street slice:
 *   prompt (G) → dialogue UI → quest tracker → stamp / reach / collect → completion
 *   + journal (J), AudioBus ducking on dialogue, and save→reload resume.
 *
 * All content is DESIGN-LEVEL test content from world-src/gameplay/c-street-slice.content.json.
 * Usage: node tests/c-slice-e2e.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/c-slice-e2e.json + evidence/c-slice-*.png (override C_SLICE_E2E_OUT).
 */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.C_SLICE_E2E_OUT || resolve(ROOT, 'evidence', 'c-slice-e2e.json')
const SHOT_DIR = resolve(ROOT, 'evidence')
const ROUTE_STATION_NAMES = JSON.parse(readFileSync(resolve(ROOT, 'world-src/route-stations.json'), 'utf8')).stations.map((s) => s.name)
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await context.newPage()
const consoleErrors = []; const pageErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))

const checks = []
const samples = {}
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 500) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 260) : ''))
}
const waitFor = async (pred, timeout = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(60) } return false }
const waitReady = async (p = page) => waitFor(() => p.evaluate(() => !!window.__openworld?.state().ready), 60000)
const gp = () => page.evaluate(() => window.__openworld.gameplay())
const state = () => page.evaluate(() => window.__openworld.state())
const visible = async (sel) => (await page.locator(sel).count()) > 0 && !(await page.locator(sel).getAttribute('class') || '').includes('is-hidden')
const promptId = () => page.evaluate(() => document.getElementById('gp-prompt')?.getAttribute('data-interaction-id') || null)
async function teleport(interactionId) {
  await page.evaluate((id) => window.__openworld.gameplayTeleport(id), interactionId)
  await page.waitForTimeout(160)
}
async function waitPrompt(id) {
  return waitFor(async () => (await promptId()) === id && (await visible('#gp-prompt')))
}
async function waitDialogue(nodeId) {
  return waitFor(async () => (await page.evaluate(() => window.__openworld.gameplay()?.view.dialogue?.nodeId || null)) === nodeId && (await visible('#gp-dialogue')))
}
async function waitScreen(screen) {
  return waitFor(async () => (await state()).screen === screen)
}

const wvDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
/** WebGL canvas pixel stats only (no HUD): 160x100 downscale of the rendered frame. */
async function canvasStats() {
  return page.evaluate(async () => {
    const canvas = document.getElementById('view')
    const url = canvas.toDataURL('image/png')
    const im = new Image(); im.src = url; await im.decode()
    const c = document.createElement('canvas'); c.width = 160; c.height = 100
    const g = c.getContext('2d'); g.drawImage(im, 0, 0, 160, 100)
    const d = g.getImageData(0, 0, 160, 100).data
    let sum = 0, sum2 = 0, n = 0, rs = 0, gs = 0, bs = 0
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], gg = d[i + 1], b = d[i + 2]
      const v = (r + gg + b) / 3
      sum += v; sum2 += v * v; rs += r; gs += gg; bs += b; n++
    }
    const mean = sum / n
    return { mean: +mean.toFixed(2), std: +Math.sqrt(sum2 / n - mean * mean).toFixed(2), r: +(rs / n).toFixed(1), g: +(gs / n).toFixed(1), b: +(bs / n).toFixed(1), bytes: url.length }
  })
}

let failed = false
try {
  await page.goto(BASE + '/?zone=street&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitReady()
  check('boot.ready', ready)
  if (!ready) throw new Error('app did not become ready')
  await page.waitForTimeout(350)

  // ---- 1. boot state: title screen, autoStart quest, tracker hidden until play ----------
  let g = await gp()
  samples.boot = { screen: g.screen, quests: g.view.journal.quests.map((q) => [q.id, q.status, q.stage]), inventory: g.view.journal.inventory, prompt: g.view.prompt, stampCount: g.view.journal.stampCount }
  check('boot.gameplayApi', !!g, 'gameplay()=' + (g ? 'object' : 'null'))
  check('boot.titleScreen', g.screen === 'title' && g.view.dialogue === null && g.view.prompt === null)
  check('boot.autoStartMainQuest', g.view.journal.quests.find((q) => q.id === 'cslice.main.first_seal')?.status === 'active' && g.view.journal.quests.find((q) => q.id === 'cslice.main.first_seal')?.stage === 0)
  check('boot.stampbookGiven', g.view.journal.inventory.length === 1 && g.view.journal.inventory[0].id === 'item.cslice.stampbook' && g.view.journal.inventory[0].count === 1)
  check('boot.trackerHiddenOnTitle', await page.locator('#gp-quest').getAttribute('class').then((c) => c.includes('is-hidden')))
  check('boot.audioNotStartedBeforeGesture', g.audio.started === false, 'started=' + g.audio.started + ' ctx=' + g.audio.contextState)
  check('boot.designLevelUi', (await page.locator('#gp-quest').textContent()).includes('山行手记'), 'quest tracker uses 数游泰山 narrative copy (no design/dev wording)')


  // ---- 0b. C route map (task-73): title entry opens the 26-station map; Esc closes and stays on title ----
  check('map.titleButtonRendered', (await page.locator('#map-title-btn').isVisible()) && (await page.locator('#map-title-btn').textContent()).includes('御道全图'))
  await page.click('#map-title-btn')
  const titleMapOpened = await waitFor(async () => (await page.evaluate(() => window.__openworld.map().open)) && (await visible('#map-layer')), 3000)
  await page.waitForTimeout(200)
  const titleMap = await page.evaluate(() => ({ screen: window.__openworld.state().screen, m: window.__openworld.map(), rows: document.querySelectorAll('#map-stations [data-station-id]').length, nodes: document.querySelectorAll('#map-svg .map-node').length, names: [...document.querySelectorAll('.map-station-name')].map((el) => el.textContent), sText: document.getElementById('map-s-text').textContent, pct: document.getElementById('map-progress-pct').textContent, title: document.getElementById('map-zone-title').textContent, hint: document.getElementById('map-key-hint').textContent }))
  samples.titleMap = { screen: titleMap.screen, open: titleMap.m.open, s: titleMap.m.s, sMax: titleMap.m.sMax, percent: titleMap.m.percent, rows: titleMap.rows, nodes: titleMap.nodes, sText: titleMap.sText, pct: titleMap.pct }
  check('map.titleButtonOpensFromTitle', titleMapOpened && titleMap.screen === 'title' && titleMap.m.open === true)
  check('map.stationRows26', titleMap.rows === 26 && titleMap.nodes === 26 && titleMap.m.stationCount === 26 && titleMap.m.stations.length === 26)
  check('map.all26StationNames', titleMap.names.length === 26 && ROUTE_STATION_NAMES.every((name) => titleMap.names.includes(name)), titleMap.names.slice(0, 3).join(' / '))
  check('map.sProgressShown', titleMap.sText === titleMap.m.s.toFixed(1) + ' m / ' + titleMap.m.sMax.toFixed(1) + ' m' && titleMap.pct === titleMap.m.percent.toFixed(1) + '%' && titleMap.title.includes('关帝庙—红门宫古街') && titleMap.hint.includes('Esc'), titleMap.sText + ' · ' + titleMap.pct)
  await page.screenshot({ path: resolve(SHOT_DIR, 'c-map-title.png') })
  await page.keyboard.press('Escape')
  const titleMapClosed = await waitFor(async () => (await page.evaluate(() => window.__openworld.map().open === false)) && (await visible('#map-layer') === false), 2000)
  check('map.titleEscCloses', titleMapClosed && (await state()).screen === 'title' && (await page.evaluate(() => window.__openworld.settings().mapOpen === false)))

  // C NPC schedule (task-70): initialised at boot from TimeWeather (08:00 spring clear → stall-morning).
  const bootNpc = g.view.npcSchedule
  check('npc.bootSchedule', !!bootNpc && bootNpc.version === 1 && bootNpc.npcs.length === 1 && bootNpc.npcs[0].npcId === 'npc_street_vendor' && bootNpc.npcs[0].name === '红门街市摊主' && bootNpc.npcs[0].activity === 'stall' && bootNpc.npcs[0].activityLabel === '摆摊' && bootNpc.npcs[0].ruleId === 'stall-morning' && bootNpc.npcs[0].transitions === 0 && bootNpc.lastContext?.day === 0 && bootNpc.lastContext?.minuteOfDay === 480 && bootNpc.lastContext?.season === 'spring' && bootNpc.lastContext?.weather === 'clear', JSON.stringify(bootNpc?.npcs?.[0]))
  check('npc.bootApi', JSON.stringify(await page.evaluate(() => window.__openworld.gameplayNpcSchedule())) === JSON.stringify(bootNpc))
  check('npc.hudHiddenOnTitle', (await page.locator('#gp-twhud').getAttribute('class')).includes('is-hidden'))

  // C weather visual (task-67): the default first frame keeps the pre-existing lighting baseline.
  const wvBoot = await page.evaluate(() => window.__openworld.weatherVisual())
  samples.weatherBoot = wvBoot && { weather: wvBoot.weather, clockText: wvBoot.clockText, sunIntensity: wvBoot.sunIntensity, hemiIntensity: wvBoot.hemiIntensity, clearColor: wvBoot.clearColor, sunDirection: wvBoot.sunDirection, fogDensity: wvBoot.fogDensity }
  check('weather.bootBaselineUnchanged', !!wvBoot && wvBoot.weather === 'clear' && wvBoot.clockText === '08:00' && wvBoot.sunLight === 'street-sun' && wvBoot.hemiLight === 'street-sky-fill' && Math.abs(wvBoot.sunIntensity - wvBoot.baseline.sunIntensity) < 1e-4 && Math.abs(wvBoot.hemiIntensity - wvBoot.baseline.hemiIntensity) < 1e-4 && Math.abs(wvBoot.clearColor[0] - wvBoot.baseline.clearColor[0]) < 1e-4 && Math.abs(wvBoot.clearColor[1] - wvBoot.baseline.clearColor[1]) < 1e-4 && Math.abs(wvBoot.clearColor[2] - wvBoot.baseline.clearColor[2]) < 1e-4 && wvBoot.fogDensity < 0.001, wvBoot ? JSON.stringify({ sunI: wvBoot.sunIntensity, hemiI: wvBoot.hemiIntensity, clear: wvBoot.clearColor, fogD: wvBoot.fogDensity }) : 'null')

  // ---- 2. Start (user gesture): screen playing, pointer lock, AudioBus starts -----------
  await page.click('#start-btn')
  await page.waitForTimeout(700)
  g = await gp()
  samples.afterStart = { screen: g.screen, audio: { started: g.audio.started, contextState: g.audio.contextState, beds: g.audio.beds }, locked: (await state()).locked }
  check('start.playing', g.screen === 'playing')
  check('start.pointerLocked', (await state()).locked === true)
  const aeAfterStart = await page.evaluate(() => window.__openworld.audioExperience?.() ?? null)
  check('start.audioStarted', g.audio.started === true && g.audio.contextState === 'running' && g.audio.beds === false, JSON.stringify(samples.afterStart.audio))
  check('start.audioExperienceStarted', !!aeAfterStart && aeAfterStart.started === true, aeAfterStart ? JSON.stringify({ started: aeAfterStart.started, section: aeAfterStart.section.id, playing: aeAfterStart.musicPlaying }) : 'null')
  check('start.trackerVisible', (await visible('#gp-quest')) && (await page.locator('#gp-quest').textContent()).includes('红门初印'))
  check('start.trackerObjectives', (await page.locator('.gp-obj[data-objective-id="o.ask.gatekeeper"]').getAttribute('data-done')) === 'false' && (await page.locator('.gp-obj[data-objective-id="o.stamp.guanmiao"]').count()) === 1)
  check('start.promptHiddenAtSpawn', (await visible('#gp-prompt')) === false)

  // C NPC schedule (task-70): HUD activity chip is visible once playing (vendor is still 摆摊 at 08:00).
  const startNpcHud = await page.evaluate(() => { const el = document.getElementById('gp-npc-activity'); return el ? { activity: el.getAttribute('data-activity'), label: el.getAttribute('data-activity-label'), rule: el.getAttribute('data-rule-id'), text: el.textContent || '' } : null })
  check('npc.hudVisibleAfterStart', (await visible('#gp-twhud')) && (await visible('#gp-npc-activity')) && startNpcHud?.activity === 'stall' && startNpcHud?.rule === 'stall-morning' && startNpcHud?.label === '摆摊' && startNpcHud?.text.includes('红门街市摊主') && startNpcHud?.text.includes('摆摊'), JSON.stringify(startNpcHud))

  // ---- 3. Prompt near the gatekeeper: [G] 交谈 · 关帝庙守门人 ----------------------------

  // ---- 2b. C extend: kind:'shop' opens the overlay and releases pointer lock (no pause) ----
  await teleport('int.cslice.incense.shop')
  check('extend.pointerLockBeforeShop', (await state()).locked === true && (await waitPrompt('int.cslice.incense.shop')))
  await page.keyboard.press('KeyG')
  const earlyShopOpen = await waitFor(async () => (await visible('#gp-shop')) && (await page.evaluate(() => document.pointerLockElement === null)), 4000)
  const earlyState = await state()
  check('extend.shopOpensReleasesPointerLock', earlyShopOpen && earlyState.screen === 'playing' && earlyState.locked === false && (await page.evaluate(() => window.__openworld.gameplay().view.shop?.id)) === 'shop.cslice.incense')
  await page.keyboard.press('Escape')
  check('extend.shopEscKeepsPlaying', (await waitFor(async () => (await visible('#gp-shop')) === false)) && (await state()).screen === 'playing')
  await teleport('int.cslice.gatekeeper.talk') // back to the task-62 golden path

  await teleport('int.cslice.gatekeeper.talk')
  const promptOk = await waitPrompt('int.cslice.gatekeeper.talk')
  const promptEl = page.locator('#gp-prompt')
  // race: prompt id can render one frame before prompt.available flips (view refresh); wait briefly for available (same predicate, no threshold change).
  if (promptOk) await waitFor(async () => (await promptEl.getAttribute('data-available')) === 'true', 2000)
  samples.prompt = { id: await promptId(), text: (await promptEl.textContent()).replace(/\s+/g, ' ').trim() }
  check('prompt.gatekeeperShown', promptOk && (await promptEl.getAttribute('data-available')) === 'true', JSON.stringify(samples.prompt))
  check('prompt.gatekeeperText', (await promptEl.textContent()).includes('交谈') && (await promptEl.textContent()).includes('关帝庙守门人'))
  await page.screenshot({ path: resolve(SHOT_DIR, 'c-slice-prompt.png') })

  // ---- 4. G opens dialogue; pointer lock released; audio ducks; UI renders choices ------
  await page.keyboard.press('KeyG')
  const dlgOk = await waitDialogue('greet')
  await page.waitForTimeout(150)
  g = await gp()
  const dlgEl = page.locator('#gp-dialogue')
  samples.dialogue = { screen: g.screen, node: g.view.dialogue?.nodeId, speaker: g.view.dialogue?.speaker, text: g.view.dialogue?.text, choices: g.view.dialogue?.choices?.map((c) => c.id) }
  check('dialogue.opened', dlgOk && g.screen === 'dialogue' && (await visible('#gp-dialogue')))
  check('dialogue.pointerLockReleased', (await state()).locked === false && (await page.evaluate(() => document.pointerLockElement === null)))
  check('dialogue.speakerText', (await page.locator('#gp-dialogue-speaker').textContent()) === '关帝庙守门人' && (await page.locator('#gp-dialogue-text').textContent()).includes('关帝庙的印'))
  check('dialogue.choicesRendered', (await page.locator('.gp-choice').count()) === 3 && (await page.locator('.gp-choice[data-choice-id="ask_stamp"]').getAttribute('data-available')) === 'true')
  check('dialogue.promptHidden', (await visible('#gp-prompt')) === false)
  samples.duck = { duckActive: g.audio.duckActive, ducks: g.audio.ducks, music: g.audio.bus.effectiveGains.music, ambience: g.audio.bus.effectiveGains.ambience, sfx: g.audio.bus.effectiveGains.sfx }
  check('audio.dialogueDuck', g.audio.duckActive === true && g.audio.ducks === 1 && g.audio.bus.effectiveGains.music < 0.48 * 0.4, JSON.stringify(samples.duck))
  await page.screenshot({ path: resolve(SHOT_DIR, 'c-slice-dialogue.png') })

  // ---- 5. Dialogue interaction: digit key choice, Enter advance, click choice, leave ----
  await page.keyboard.press('Digit1')
  check('dialogue.digitChoice', await waitDialogue('way') && (await page.locator('#gp-dialogue-text').textContent()).includes('出庙门沿御道'))
  await page.keyboard.press('Enter')
  check('dialogue.enterAdvance', await waitDialogue('way_more'))
  await page.keyboard.press('Enter')
  check('dialogue.loopBack', await waitDialogue('greet'))
  await page.locator('.gp-choice[data-choice-id="ask_stamp"]').click()
  check('dialogue.clickChoice', await waitDialogue('stamp_info') && (await page.locator('#gp-dialogue-text').textContent()).includes('按 G'))
  await page.keyboard.press('Enter')
  check('dialogue.backToGreet', await waitDialogue('greet'))
  await page.locator('.gp-choice[data-choice-id="leave"]').click()
  const backPlaying = await waitScreen('playing')
  await page.waitForTimeout(250)
  g = await gp()
  samples.afterDialogue = { screen: g.screen, dialogue: g.view.dialogue, talked: g.view.journal.quests[0].objectives.map((o) => [o.id, o.value]), duckActive: g.audio.duckActive, saved: g.saved }
  check('dialogue.leaveCloses', backPlaying && g.view.dialogue === null && (await visible('#gp-dialogue')) === false)
  check('dialogue.talkObjectiveDone', g.view.journal.quests[0].objectives.find((o) => o.id === 'o.ask.gatekeeper').value === 1 && (await page.locator('.gp-obj[data-objective-id="o.ask.gatekeeper"]').getAttribute('data-done')) === 'true')
  check('dialogue.talkedFlag', (await page.evaluate(() => { const g = window.__openworld.gameplay(); return g.state.talked.includes('npc.cslice.gatekeeper') && g.state.counters['cslice.talk.gatekeeper'] === 1 })))
  check('audio.duckReleasedAfterDialogue', g.audio.duckActive === false, 'duckActive=' + g.audio.duckActive + ' ducks=' + g.audio.ducks)
  check('save.writtenAtDialogueEnd', g.saved === true)
  check('dialogue.resumeTipShown', await visible('#resume-tip'), 'pointer lock is released while in dialogue')

  // ---- 6. Blocked prompt: hongmen stamp is condition-gated before guanmiao stamp --------
  await teleport('int.cslice.hongmen.stamp')
  const blockedShown = await waitPrompt('int.cslice.hongmen.stamp')
  await page.waitForTimeout(180)
  samples.blocked = { id: await promptId(), available: await promptEl.getAttribute('data-available'), reason: await promptEl.getAttribute('data-reason'), hint: await page.locator('#gp-prompt-hint').textContent() }
  check('blocked.promptShown', blockedShown && (await promptEl.getAttribute('data-available')) === 'false' && (await promptEl.getAttribute('data-reason')) === 'conditions')
  check('blocked.hintText', (await page.locator('#gp-prompt-hint').textContent()).includes('先到关帝庙印台盖印') && (await promptEl.getAttribute('class')).includes('is-blocked'))
  const stampsBefore = await page.evaluate(() => window.__openworld.gameplay().view.journal.stampCount)
  await page.keyboard.press('KeyG')
  await page.waitForTimeout(150)
  check('blocked.useToastsHint', (await page.locator('#toast').textContent()).includes('先到关帝庙印台盖印'))
  check('blocked.noStateChange', (await gp()).view.journal.stampCount === stampsBefore && (await state()).screen === 'playing')

  // ---- 7. Guanmiao stamp: addStamp + codex + quest stage 0→1 ---------------------------
  await teleport('int.cslice.guanmiao.stamp')
  const stampPrompt = await waitPrompt('int.cslice.guanmiao.stamp')
  check('stamp.promptShown', stampPrompt && (await promptEl.getAttribute('data-available')) === 'true' && (await promptEl.textContent()).includes('盖印'))
  await page.keyboard.press('KeyG')
  const gotStamp = await waitFor(async () => (await page.evaluate(() => window.__openworld.gameplay().view.journal.stampCount)) === 1)
  await page.waitForTimeout(200)
  g = await gp()
  samples.stamp1 = { stamps: g.view.journal.stamps.map((s) => [s.id, s.collected]), stampCount: g.view.journal.stampCount, stage: g.view.journal.quests[0].stage, stageTitle: g.view.journal.quests[0].stageTitle, prompt: g.view.prompt, cueCounts: g.audio.cueCounts }
  check('stamp.collectedUi', gotStamp && (await page.locator('#gp-stamp-count').textContent()).trim() === '1 / 2 印')
  check('stamp.badgeCollected', (await page.locator('.gp-stamp[data-stamp-id="stamp.cslice.guanmiao"]').getAttribute('data-collected')) === 'true')
  check('stamp.stageAdvanced', g.view.journal.quests[0].stage === 1 && g.view.journal.quests[0].stageTitle === '红门寻印' && (await page.locator('.gp-quest-item[data-quest-id="cslice.main.first_seal"]').getAttribute('data-stage')) === '1')
  check('stamp.promptHiddenAfterOnce', g.view.prompt === null, 'once:true hides the used stamp prompt')
  check('stamp.audioCue', (g.audio.cueCounts.stamp ?? 0) >= 1, 'stamp cues=' + (g.audio.cueCounts.stamp ?? 0))
  check('stamp.questStageToast', (await page.locator('#toast').textContent()).includes('红门寻印'))

  // ---- 8. Reach region + inspect cooldown ----------------------------------------------
  await teleport('int.cslice.yitianmen.view')
  const reachDone = await waitFor(async () => (await page.evaluate(() => window.__openworld.gameplay().view.journal.quests[0].objectives.find((o) => o.id === 'o.reach.yitianmen').value)) === 1)
  await page.waitForTimeout(200)
  g = await gp()
  samples.reach = { inside: g.view.insideRegions, reach: g.view.journal.quests[0].objectives.find((o) => o.id === 'o.reach.yitianmen').value, prompt: g.view.prompt?.id }
  check('reach.enteredRegion', reachDone && g.view.insideRegions.includes('station.cslice.yitianmen'), JSON.stringify(samples.reach))
  check('reach.objectiveUi', (await page.locator('.gp-obj[data-objective-id="o.reach.yitianmen"]').getAttribute('data-done')) === 'true')
  check('inspect.promptShown', (await promptId()) === 'int.cslice.yitianmen.view')
  await page.keyboard.press('KeyG')
  await page.waitForTimeout(200)
  g = await gp()
  check('inspect.cooldownState', (await promptId()) === 'int.cslice.yitianmen.view' && (await promptEl.getAttribute('data-reason')) === 'cooldown' && (await page.evaluate(() => window.__openworld.gameplay().state.counters['cslice.yitianmen.viewed'])) === 1, 'reason=' + (await promptEl.getAttribute('data-reason')))
  check('inspect.cooldownHint', (await page.locator('#gp-prompt-hint').textContent()).includes('冷却'))
  await page.keyboard.press('KeyG')
  await page.waitForTimeout(150)
  check('inspect.blockedToast', (await page.locator('#toast').textContent()).includes('冷却'))

  // ---- 9. Tea owner → accept_side starts the side quest (dialogue→quest), collect works --
  await teleport('int.cslice.tea.talk')
  const teaPrompt = await waitPrompt('int.cslice.tea.talk')
  check('tea.promptShown', teaPrompt && (await promptEl.getAttribute('data-available')) === 'true')
  await page.keyboard.press('KeyG')
  check('tea.dialogueOpened', await waitDialogue('root'))
  const acceptAvail = (await page.locator('.gp-choice[data-choice-id="accept_side"]').getAttribute('data-available')) === 'true'
  check('tea.acceptChoiceAvailable', acceptAvail)
  await page.locator('.gp-choice[data-choice-id="accept_side"]').click()
  const sideStarted = await waitDialogue('side_offer')
  await page.waitForTimeout(200)
  g = await gp()
  samples.sideQuest = { quest: g.view.journal.quests.find((q) => q.id === 'cslice.side.tea'), inventory: g.view.journal.inventory }
  check('tea.sideQuestStarted', sideStarted && g.view.journal.quests.find((q) => q.id === 'cslice.side.tea').status === 'active')
  const sideView = g.view.journal.quests.find((q) => q.id === 'cslice.side.tea')
  check('tea.collectObjectiveDone', sideView.stage === 1 && sideView.stageTitle === '送茶' && sideView.objectives.length === 1 && sideView.objectives[0].id === 'o.side.porter' && sideView.objectives[0].value === 0)
  check('tea.sideQuestTrackerVisible', (await page.locator('.gp-quest-item[data-quest-id="cslice.side.tea"]').getAttribute('data-status')) === 'active')
  check('tea.teaInInventory', g.view.journal.inventory.find((i) => i.id === 'item.cslice.tea')?.count === 1)
  await page.keyboard.press('Enter')
  await waitDialogue('root')
  await page.locator('.gp-choice[data-choice-id="leave"]').click()
  await waitScreen('playing')

  // ---- 10. Porter: deliver consumes tea → talk objective → side quest completed --------
  await teleport('int.cslice.porter.talk')
  check('porter.promptShown', await waitPrompt('int.cslice.porter.talk'))
  await page.keyboard.press('KeyG')
  check('porter.dialogueOpened', await waitDialogue('greet'))
  check('porter.deliverAvailable', (await page.locator('.gp-choice[data-choice-id="deliver"]').getAttribute('data-available')) === 'true')
  await page.locator('.gp-choice[data-choice-id="deliver"]').click()
  check('porter.delivered', await waitDialogue('received'))
  g = await gp()
  check('porter.teaConsumed', g.view.journal.inventory.find((i) => i.id === 'item.cslice.tea') === undefined, JSON.stringify(g.view.journal.inventory.map((i) => [i.id, i.count])))
  await page.keyboard.press('Enter')
  check('porter.farewell', await waitDialogue('farewell'))
  await page.keyboard.press('Enter')
  const sideCompleted = await waitFor(async () => (await page.evaluate(() => window.__openworld.gameplay().view.journal.quests.find((q) => q.id === 'cslice.side.tea').status)) === 'completed')
  await page.waitForTimeout(250)
  check('porter.sideQuestCompleted', sideCompleted && (await page.locator('.gp-quest-item[data-quest-id="cslice.side.tea"]').getAttribute('data-status')) === 'completed')
  g = await gp()
  check('porter.sideReward', g.view.journal.inventory.find((i) => i.id === 'item.cslice.postcard')?.count === 1 && g.view.journal.codex.find((c) => c.id === 'codex.cslice.tea')?.unlocked === true)
  await waitScreen('playing')

  // ---- 11. Hongmen stamp: completes the main quest, stamps 2/2 --------------------------

  // ---- 10b. C extend (task-65): initial wallet + shop gates before the hongmen stamp ----
  const shops0 = await page.evaluate(() => window.__openworld.gameplayShops())
  samples.shopsInitial = { wallet: shops0.wallet, views: shops0.views.map((v) => [v.id, v.open, v.reason, v.hint]) }
  check('extend.walletInitial', shops0.wallet.balances.coin === 30 && shops0.wallet.balances.token === 2, JSON.stringify(shops0.wallet.balances))
  check('extend.walletHud', (await page.locator('#gp-wallet').textContent()).includes('铜钱') && (await page.locator('#gp-wallet').textContent()).includes('30'))
  check('extend.shopRequireOpen', shops0.views.find((v) => v.id === 'shop.cslice.morning')?.open === false && shops0.views.find((v) => v.id === 'shop.cslice.morning')?.reason === 'shop-locked')
  check('extend.shopTwoViewsLocked', shops0.views.length === 2 && shops0.views.every((v) => v.open === false))
  await teleport('int.cslice.incense.shop')
  check('extend.incensePrompt', (await waitPrompt('int.cslice.incense.shop')) && (await promptEl.textContent()).includes('交易') && (await promptEl.textContent()).includes('红门香火铺'))
  await page.keyboard.press('KeyG')
  const shopShown = await waitFor(() => visible('#gp-shop'))
  const lockedShop = await page.evaluate(() => window.__openworld.gameplay().view.shop)
  samples.lockedShop = lockedShop && { id: lockedShop.id, open: lockedShop.open, reason: lockedShop.reason, hint: lockedShop.hint }
  check('extend.shopOverlayOpens', shopShown && lockedShop?.id === 'shop.cslice.incense' && (await page.locator('#gp-shop').getAttribute('data-shop-id')) === 'shop.cslice.incense')
  check('extend.shopLockedByStampGate', lockedShop?.open === false && lockedShop?.reason === 'shop-locked' && (await page.locator('#gp-shop').getAttribute('data-open')) === 'false' && (await page.locator('#gp-shop-locked').textContent()).includes('红门宫'))
  check('extend.shopLockedOffersDisabled', (await page.locator('.gp-offer[data-offer-id="incense"]').getAttribute('data-can-buy')) === 'false' && (await page.locator('.gp-offer[data-offer-id="incense"] .gp-buy-btn').isDisabled()))
  check('extend.shopOpenStateRecorded', await page.evaluate(() => window.__openworld.gameplay().state.shops.includes('shop.cslice.incense')))
  const blockedBuy = await page.evaluate(() => window.__openworld.gameplayTrade('buy', 'shop.cslice.incense', 'incense', 1))
  samples.blockedBuy = { ok: blockedBuy?.ok, reason: blockedBuy?.reason }
  check('extend.lockedTradeDenied', blockedBuy?.ok === false && blockedBuy?.reason === 'shop-locked' && (await page.evaluate(() => window.__openworld.gameplay().view.wallet.balances.token)) === 2)
  await page.screenshot({ path: resolve(SHOT_DIR, 'c-extend-shop-locked.png') })
  await page.keyboard.press('Escape')
  check('extend.shopEscCloses', (await waitFor(async () => (await visible('#gp-shop')) === false)) && (await state()).screen === 'playing')
  check('extend.promptBackAfterShopClose', await waitPrompt('int.cslice.incense.shop'))

  await teleport('int.cslice.hongmen.stamp')
  const hongPrompt = await waitPrompt('int.cslice.hongmen.stamp')
  check('hongmen.promptUnlocked', hongPrompt && (await promptEl.getAttribute('data-available')) === 'true')
  await page.keyboard.press('KeyG')
  const mainDone = await waitFor(async () => (await page.evaluate(() => window.__openworld.gameplay().view.journal.quests[0].status)) === 'completed')
  await page.waitForTimeout(350)
  g = await gp()
  samples.final = { quests: g.view.journal.quests.map((q) => [q.id, q.status, q.stage]), stamps: g.view.journal.stamps.map((s) => [s.id, s.collected]), inventory: g.view.journal.inventory.map((i) => [i.id, i.count]), codex: g.view.journal.codex.map((c) => [c.id, c.unlocked]), audio: { started: g.audio.started, cueCounts: g.audio.cueCounts, ducks: g.audio.ducks }, saved: g.saved }
  check('main.completed', mainDone && g.view.journal.quests[0].status === 'completed')
  check('main.completedUi', (await page.locator('.gp-quest-item[data-quest-id="cslice.main.first_seal"]').getAttribute('data-status')) === 'completed')
  check('main.stamps2of2', g.view.journal.stampCount === 2 && (await page.locator('#gp-stamp-count').textContent()).trim() === '2 / 2 印')
  check('main.codex4', g.view.journal.codex.filter((c) => c.unlocked).length === 4)
  check('main.rewardPostcard', g.view.journal.inventory.find((i) => i.id === 'item.cslice.postcard')?.count === 2)
  check('main.audioQuestCue', (g.audio.cueCounts.quest ?? 0) >= 1 && g.audio.started === true)
  check('main.saveWritten', g.saved === true)
  await page.screenshot({ path: resolve(SHOT_DIR, 'c-slice-complete.png') })

  // ---- 12. Journal overlay (J): quests + stamps + codex + inventory --------------------

  // ---- 11b. C extend: incense shop unlocked after 2/2 stamps; token buy/sell + no-funds ---
  await teleport('int.cslice.incense.shop')
  check('extend.incenseUnlockedPrompt', await waitPrompt('int.cslice.incense.shop'))
  await page.keyboard.press('KeyG')
  await waitFor(() => visible('#gp-shop'))
  await page.waitForTimeout(140)
  let e = await gp()
  let eshop = e.view.shop
  samples.incenseShop = eshop && { id: eshop.id, open: eshop.open, currency: eshop.currency, offers: eshop.offers.map((o) => [o.id, o.canBuy, o.canSell, o.buyPrice, o.owned, o.stock]) }
  check('extend.incenseShopOpen', eshop?.id === 'shop.cslice.incense' && eshop?.open === true && eshop?.currency === 'token')
  check('extend.incenseOfferBuyable', eshop?.offers[0].canBuy === true && eshop?.offers[0].buyPrice === 2 && eshop?.offers[0].stock === 3)
  await page.locator('.gp-offer[data-offer-id="incense"] .gp-buy-btn').click()
  const tokenSpent = await waitFor(async () => (await page.evaluate(() => window.__openworld.gameplay().view.wallet.balances.token)) === 0)
  await page.waitForTimeout(200)
  e = await gp()
  eshop = e.view.shop
  samples.incenseBought = { wallet: e.view.wallet.balances, offer: eshop?.offers[0] && { owned: eshop.offers[0].owned, purchased: eshop.offers[0].purchased, stock: eshop.offers[0].stock, canBuy: eshop.offers[0].canBuy, buyHint: eshop.offers[0].buyHint } }
  check('extend.tokenBuy', tokenSpent && e.state.inventory['item.cslice.incense'] === 1 && e.view.wallet.balances.token === 0 && e.state.counters['shop.bought.shop.cslice.incense.incense'] === 1)
  check('extend.buyInsufficientFundsHint', eshop?.offers[0].canBuy === false && eshop?.offers[0].buyReason === 'insufficient-funds' && eshop?.offers[0].buyHint?.includes('余额不足') && (await page.locator('.gp-offer[data-offer-id="incense"] .gp-offer-hint').textContent()).includes('余额不足') && (await page.locator('.gp-offer[data-offer-id="incense"] .gp-buy-btn').isDisabled()))
  check('extend.buyToast', (await page.locator('#toast').textContent()).includes('买入'))
  check('extend.onBuyCodex', e.view.journal.codex.find((c) => c.id === 'codex.cslice.incense')?.unlocked === true)
  const beforeDenied = await page.evaluate(() => JSON.stringify(window.__openworld.gameplay().state))
  const deniedFunds = await page.evaluate(() => window.__openworld.gameplayTrade('buy', 'shop.cslice.incense', 'incense', 1))
  check('extend.insufficientFundsDenied', deniedFunds?.ok === false && deniedFunds?.reason === 'insufficient-funds' && (await page.evaluate(() => JSON.stringify(window.__openworld.gameplay().state))) === beforeDenied)
  await page.screenshot({ path: resolve(SHOT_DIR, 'c-extend-shop.png') })
  await page.locator('.gp-offer[data-offer-id="incense"] .gp-sell-btn').click()
  const tokenGain = await waitFor(async () => (await page.evaluate(() => window.__openworld.gameplay().view.wallet.balances.token)) === 1)
  await page.waitForTimeout(200)
  e = await gp()
  eshop = e.view.shop
  check('extend.sellToken', tokenGain && e.state.inventory['item.cslice.incense'] === undefined && e.view.wallet.balances.token === 1 && eshop?.offers[0].stock === 2 && eshop?.offers[0].purchased === 1)
  check('extend.sellToast', (await page.locator('#toast').textContent()).includes('卖出'))
  await page.locator('#gp-shop-close').click()
  check('extend.shopCloseButton', (await waitFor(async () => (await visible('#gp-shop')) === false)) && (await state()).screen === 'playing')

  // ---- 11c. C extend: timeWeather HUD + tick + time/weather condition gates --------------
  let tw = (await gp()).view.timeWeather
  samples.timeWeather0 = tw
  check('extend.timeHudVisible', (await visible('#gp-twhud')) && (await visible('#gp-timeweather')))
  check('extend.timeHudMatchesView', (await page.locator('#gp-timeweather').getAttribute('data-clock')) === tw.clockText && (await page.locator('#gp-timeweather').getAttribute('data-weather')) === tw.weather && (await page.locator('#gp-timeweather').getAttribute('data-season')) === tw.season && (await page.locator('#gp-timeweather').textContent()).includes(tw.seasonLabel))
  check('extend.timeHudWeatherText', (await page.locator('#gp-timeweather').textContent()).includes(tw.weatherLabel) && (await page.locator('#gp-tw-temp').textContent()).includes('°C'))
  check('extend.timeSyncedIntoRuntime', tw.runtimeTime?.minuteOfDay === tw.timeContext.minuteOfDay && tw.runtimeTime?.season === tw.timeContext.season && tw.runtimeWeather === tw.weather)
  const absBefore = tw.day * 1440 + tw.timeContext.minuteOfDay
  await page.waitForTimeout(1400)
  const tw2 = (await gp()).view.timeWeather
  const absAfter = tw2.day * 1440 + tw2.timeContext.minuteOfDay
  check('extend.timeTicksWithFixedLoop', absAfter > absBefore, absBefore + ' -> ' + absAfter)
  check('extend.timeHudFollowsTick', await waitFor(async () => (await page.locator('#gp-timeweather').getAttribute('data-clock')) === (await page.evaluate(() => window.__openworld.gameplay().view.timeWeather.clockText)), 4000))
  const set14 = await page.evaluate(() => window.__openworld.gameplaySetTime({ hour: 14, minute: 0 }))
  samples.setTime14 = set14 && { clockText: set14.clockText, minute: set14.timeContext.minuteOfDay, runtimeTime: set14.runtimeTime, weather: set14.weather }
  await page.waitForTimeout(120)
  check('extend.setTimeApi', set14?.clockText === '14:00' && set14?.timeContext.minuteOfDay === 840 && set14?.runtimeTime?.minuteOfDay === 840 && (await page.locator('#gp-timeweather').getAttribute('data-clock')) === '14:00')
  check('extend.setTimeHudText', (await page.locator('#gp-tw-clock').textContent()) === '14:00')
  await teleport('int.cslice.morning.shop')
  check('extend.morningPrompt', (await waitPrompt('int.cslice.morning.shop')) && (await promptEl.textContent()).includes('逛早市') && (await promptEl.textContent()).includes('红门晨市摊'))
  await page.keyboard.press('KeyG')
  check('extend.morningShopOpens', (await waitFor(() => visible('#gp-shop'))) && (await page.evaluate(() => window.__openworld.gameplay().view.shop?.id)) === 'shop.cslice.morning')
  let m = (await gp()).view.shop
  samples.morningAt14 = m && { open: m.open, offers: m.offers.map((o) => [o.id, o.canBuy, o.buyReason, o.buyHint]) }
  check('extend.morningOpenAfterInteraction', m?.open === true && (await page.evaluate(() => window.__openworld.gameplayShops().views[0].open)) === true)
  check('extend.timeGateLocksCake', m?.offers.find((o) => o.id === 'cake')?.canBuy === false && m?.offers.find((o) => o.id === 'cake')?.buyReason === 'offer-locked' && m?.offers.find((o) => o.id === 'cake')?.buyHint.includes('06:00') && (await page.locator('.gp-offer[data-offer-id="cake"] .gp-buy-btn').isDisabled()))
  await page.evaluate(() => window.__openworld.gameplaySetTime({ hour: 8, minute: 0 }))
  await page.waitForTimeout(140)
  m = (await gp()).view.shop
  check('extend.timeGateOpensCake', m?.offers.find((o) => o.id === 'cake')?.canBuy === true && (await page.locator('.gp-offer[data-offer-id="cake"]').getAttribute('data-can-buy')) === 'true')
  const setClear = await page.evaluate(() => window.__openworld.gameplaySetWeather('clear'))
  await page.waitForTimeout(140)
  m = (await gp()).view.shop
  samples.setClear = setClear && { weather: setClear.weather, forced: setClear.forced, runtimeWeather: setClear.runtimeWeather }
  check('extend.forcedClearHud', setClear?.weather === 'clear' && setClear?.forced === true && (await page.locator('#gp-timeweather').getAttribute('data-forced')) === 'true' && (await visible('#gp-tw-forced')))
  check('extend.weatherGateLocksGinger', m?.offers.find((o) => o.id === 'ginger_tea')?.canBuy === false && m?.offers.find((o) => o.id === 'ginger_tea')?.buyHint.includes('雨雪') && (await page.locator('.gp-offer[data-offer-id="ginger_tea"] .gp-offer-hint').textContent()).includes('雨雪'))

  // ---- 11d. C extend: buy (time candle) with buyLimit; weather gate + sell; HUD updates --
  await page.locator('.gp-offer[data-offer-id="cake"] .gp-buy-btn').click()
  const cakeBought = await waitFor(async () => (await page.evaluate(() => window.__openworld.gameplay().view.wallet.balances.coin)) === 26)
  await page.waitForTimeout(220)
  let g2 = await gp()
  m = g2.view.shop
  samples.cakeBuy1 = { wallet: g2.view.wallet.balances, quest: g2.view.journal.quests.find((q) => q.id === 'cslice.side.market')?.status, codex: g2.view.journal.codex.find((c) => c.id === 'codex.cslice.market')?.unlocked }
  check('extend.buyCake', cakeBought && g2.state.inventory['item.cslice.cake'] === 1 && g2.view.wallet.balances.coin === 26)
  check('extend.buyCompletesMarketQuest', g2.view.journal.quests.find((q) => q.id === 'cslice.side.market')?.status === 'completed' && (await page.locator('.gp-quest-item[data-quest-id="cslice.side.market"]').getAttribute('data-status')) === 'completed')
  check('extend.buyUnlocksCodex', g2.view.journal.codex.find((c) => c.id === 'codex.cslice.market')?.unlocked === true && g2.state.flags['cslice.market.tasted'] === true)
  check('extend.buyToast', (await page.locator('#toast').textContent()).includes('买入'))
  check('extend.cakeAfterBuy1', m?.offers.find((o) => o.id === 'cake')?.purchased === 1 && m?.offers.find((o) => o.id === 'cake')?.stock === 5 && (await page.locator('.gp-offer[data-offer-id="cake"]').getAttribute('data-owned')) === '1')
  await page.locator('.gp-offer[data-offer-id="cake"] .gp-buy-btn').click()
  const cake2 = await waitFor(async () => (await page.evaluate(() => window.__openworld.gameplay().view.wallet.balances.coin)) === 22)
  await page.waitForTimeout(220)
  g2 = await gp()
  m = g2.view.shop
  check('extend.buyLimitReached', cake2 && m?.offers.find((o) => o.id === 'cake')?.canBuy === false && m?.offers.find((o) => o.id === 'cake')?.buyReason === 'buy-limit' && m?.offers.find((o) => o.id === 'cake')?.buyHint.includes('限购 2 件') && (await page.locator('.gp-offer[data-offer-id="cake"] .gp-buy-btn').isDisabled()))
  const limitDenied = await page.evaluate(() => window.__openworld.gameplayTrade('buy', 'shop.cslice.morning', 'cake', 1))
  check('extend.buyLimitDenied', limitDenied?.ok === false && limitDenied?.reason === 'buy-limit')
  const setRain = await page.evaluate(() => window.__openworld.gameplaySetWeather('rain'))
  await page.waitForTimeout(160)
  g2 = await gp()
  m = g2.view.shop
  check('extend.rainHud', setRain?.weather === 'rain' && setRain?.forced === true && (await page.locator('#gp-timeweather').getAttribute('data-weather')) === 'rain' && (await page.locator('#gp-tw-weather').textContent()) === '雨')
  check('extend.rainUnlocksGinger', m?.offers.find((o) => o.id === 'ginger_tea')?.canBuy === true && (await page.locator('.gp-offer[data-offer-id="ginger_tea"] .gp-buy-btn').isEnabled()))
  await page.screenshot({ path: resolve(SHOT_DIR, 'c-extend-shop.png') })
  await page.locator('.gp-offer[data-offer-id="ginger_tea"] .gp-buy-btn').click()
  const gingerBought = await waitFor(async () => (await page.evaluate(() => window.__openworld.gameplay().view.wallet.balances.coin)) === 14)
  await page.waitForTimeout(220)
  g2 = await gp()
  m = g2.view.shop
  check('extend.buyGinger', gingerBought && g2.state.inventory['item.cslice.gingertea'] === 1 && m?.offers.find((o) => o.id === 'ginger_tea')?.stock === 3 && m?.offers.find((o) => o.id === 'ginger_tea')?.owned === 1)
  await page.locator('.gp-offer[data-offer-id="ginger_tea"] .gp-sell-btn').click()
  const gingerSold = await waitFor(async () => (await page.evaluate(() => window.__openworld.gameplay().view.wallet.balances.coin)) === 17)
  await page.waitForTimeout(220)
  g2 = await gp()
  m = g2.view.shop
  check('extend.sellGinger', gingerSold && g2.state.inventory['item.cslice.gingertea'] === undefined && m?.offers.find((o) => o.id === 'ginger_tea')?.owned === 0 && m?.offers.find((o) => o.id === 'ginger_tea')?.stock === 3 && m?.offers.find((o) => o.id === 'ginger_tea')?.purchased === 1)
  check('extend.sellToast', (await page.locator('#toast').textContent()).includes('卖出'))
  const set14b = await page.evaluate(() => window.__openworld.gameplaySetTime({ hour: 14, minute: 0 }))
  await page.waitForTimeout(140)
  g2 = await gp()
  m = g2.view.shop
  check('extend.timeGateClosesAgain', set14b?.clockText === '14:00' && m?.offers.find((o) => o.id === 'cake')?.canBuy === false && m?.offers.find((o) => o.id === 'ginger_tea')?.canBuy === true)
  await page.evaluate(() => window.__openworld.gameplaySetTime({ hour: 8, minute: 0 }))
  const clearRes = await page.evaluate(() => window.__openworld.gameplayClearWeather())
  await page.waitForTimeout(160)
  check('extend.clearForcedWeather', clearRes?.forced === false && clearRes?.weather === 'rain' && (await page.locator('#gp-timeweather').getAttribute('data-forced')) === 'false' && (await page.locator('#gp-tw-forced').getAttribute('class')).includes('is-hidden'))
  check('extend.clearedForcedKeepsRain', (await page.evaluate(() => window.__openworld.gameplay().view.timeWeather.runtimeWeather)) === 'rain')
  await page.keyboard.press('Escape')
  check('extend.shopEscAfterTrades', (await waitFor(async () => (await visible('#gp-shop')) === false)) && (await state()).screen === 'playing')

  // ---- 11e. C extend: clock keeps ticking; save -> reload state for persist checks --------
  let twBefore = (await gp()).view.timeWeather
  const absTwBefore = twBefore.day * 1440 + twBefore.timeContext.minuteOfDay
  await page.waitForTimeout(1500)
  const twAfter = (await gp()).view.timeWeather
  const absTwAfter = twAfter.day * 1440 + twAfter.timeContext.minuteOfDay
  check('extend.clockTicksAfterShop', absTwAfter > absTwBefore, absTwBefore + ' -> ' + absTwAfter)
  check('extend.hudAfterTick', await waitFor(async () => (await page.locator('#gp-tw-clock').textContent()) === (await page.evaluate(() => window.__openworld.gameplay().view.timeWeather.clockText)), 4000))
  check('extend.saveWritten', (await page.evaluate(() => window.__openworld.gameplaySave('c-extend-e2e'))) === true)
  const savedEnvelope = await page.evaluate(() => JSON.parse(localStorage.getItem('shuyou-ts.save.v1')))
  const savedTW = savedEnvelope.state.timeWeather
  samples.savedTimeWeather = savedTW && { clock: savedTW.clock, weather: savedTW.weather, forced: savedTW.forced }
  samples.savedExtWallet = savedEnvelope.state.gameplay.counters
  check('extend.saveHasTimeWeather', !!savedTW && savedTW.version === 1 && typeof savedTW.clock?.minuteOfDay === 'number' && !!savedEnvelope.state.gameplay.counters['wallet.coin'])
  check('extend.saveWalletCounters', savedEnvelope.state.gameplay.counters['wallet.coin'] === 17 && savedEnvelope.state.gameplay.counters['wallet.token'] === 1 && savedEnvelope.state.gameplay.counters['shop.bought.shop.cslice.morning.cake'] === 2 && savedEnvelope.state.gameplay.counters['shop.bought.shop.cslice.morning.ginger_tea'] === 1 && savedEnvelope.state.gameplay.counters['shop.bought.shop.cslice.incense.incense'] === 1)

  // C NPC schedule (task-70): the saved envelope carries SaveStateV1.npcSchedule too.
  const savedNpc = savedEnvelope.state.npcSchedule
  samples.savedNpcSchedule = savedNpc && { tickCount: savedNpc.tickCount, lastContext: savedNpc.lastContext, row: savedNpc.npcs?.npc_street_vendor }
  check('extend.saveHasNpcSchedule', !!savedNpc && savedNpc.version === 1 && !!savedNpc.npcs?.npc_street_vendor && typeof savedNpc.npcs.npc_street_vendor.activity === 'string' && typeof savedNpc.npcs.npc_street_vendor.transitions === 'number' && savedNpc.lastContext?.day === 0, savedNpc ? JSON.stringify(savedNpc.npcs.npc_street_vendor) : 'missing')

  await page.keyboard.press('KeyJ')
  const journalOpen = await waitFor(() => visible('#gp-journal'))
  const journalText = await page.locator('#gp-journal').textContent()
  check('journal.opens', journalOpen && journalText.includes('红门初印') && journalText.includes('一壶女儿茶'))
  check('journal.showsStampsCodex', journalText.includes('关帝庙印') && journalText.includes('红门宫印') && journalText.includes('图鉴') && journalText.includes('已解锁'))
  check('journal.promptHiddenWhileOpen', (await visible('#gp-prompt')) === false)
  await page.screenshot({ path: resolve(SHOT_DIR, 'c-slice-journal.png') })
  await page.keyboard.press('KeyJ')
  check('journal.togglesClosed', await waitFor(async () => (await visible('#gp-journal')) === false))

  // ---- 13. Save → reload → resume (gameplay state + s restored, no re-award) ------------
  const beforeReload = await gp()
  const sBefore = (await state()).s
  await page.reload({ waitUntil: 'domcontentloaded' })
  const ready2 = await waitReady()
  check('reload.ready', ready2)
  await page.waitForTimeout(300)
  const afterReload = await gp()
  samples.reload = { sBefore, sAfter: (await state()).s, screen: afterReload.screen, quests: afterReload.view.journal.quests.map((q) => [q.id, q.status]), stamps: afterReload.view.journal.stampCount, inventory: afterReload.view.journal.inventory.map((i) => [i.id, i.count]) }
  check('reload.gameplayRestored', afterReload.view.journal.quests[0].status === 'completed' && afterReload.view.journal.quests.find((q) => q.id === 'cslice.side.tea').status === 'completed')
  check('reload.stampsRestored', afterReload.view.journal.stampCount === 2 && afterReload.view.journal.stamps.every((s) => s.collected))
  check('reload.inventoryNoDoubleAward', afterReload.view.journal.inventory.find((i) => i.id === 'item.cslice.postcard')?.count === 2 && afterReload.view.journal.inventory.find((i) => i.id === 'item.cslice.stampbook')?.count === 1, JSON.stringify(samples.reload.inventory))
  check('reload.playerPositionRestored', Math.abs((await state()).s - sBefore) < 0.5, 's ' + sBefore.toFixed(2) + ' → ' + (await state()).s.toFixed(2))
  check('reload.startsOnTitle', afterReload.screen === 'title')
  check('extend.reload.timeWeatherRestored', afterReload.view.timeWeather.day === savedTW.clock.day && afterReload.view.timeWeather.timeContext.minuteOfDay === Math.floor(savedTW.clock.minuteOfDay) && afterReload.view.timeWeather.weather === savedTW.weather && afterReload.view.timeWeather.forced === savedTW.forced, JSON.stringify({ now: afterReload.view.timeWeather.clockText, saved: savedTW.clock }))
  check('extend.reload.runtimeResynced', afterReload.view.timeWeather.runtimeTime?.minuteOfDay === afterReload.view.timeWeather.timeContext.minuteOfDay && afterReload.view.timeWeather.runtimeWeather === afterReload.view.timeWeather.weather)
  const reloadNpcView = afterReload.view.npcSchedule
  const savedNpcRow = savedNpc?.npcs?.npc_street_vendor
  check('extend.reload.npcScheduleRestored', !!savedNpcRow && reloadNpcView?.npcs?.[0]?.activity === savedNpcRow.activity && reloadNpcView.npcs[0].ruleId === savedNpcRow.ruleId && reloadNpcView.npcs[0].transitions === savedNpcRow.transitions && reloadNpcView.npcs[0].sinceAbsMinute === savedNpcRow.sinceAbsMinute && reloadNpcView.tickCount === savedNpc.tickCount && reloadNpcView.lastContext?.minuteOfDay === savedNpc.lastContext.minuteOfDay && reloadNpcView.lastContext?.weather === savedNpc.lastContext.weather, JSON.stringify({ restored: reloadNpcView?.npcs?.[0], saved: savedNpcRow }))
  check('extend.reload.walletRestored', afterReload.view.wallet.balances.coin === 17 && afterReload.view.wallet.balances.token === 1, JSON.stringify(afterReload.view.wallet.balances))
  check('extend.reload.purchasesRestored', afterReload.state.counters['shop.bought.shop.cslice.morning.cake'] === 2 && afterReload.state.counters['shop.bought.shop.cslice.morning.ginger_tea'] === 1 && afterReload.state.counters['shop.bought.shop.cslice.incense.incense'] === 1 && afterReload.state.counters['cslice.wallet.seeded'] === 1)
  check('extend.reload.inventoryRestored', afterReload.state.inventory['item.cslice.cake'] === 2 && afterReload.state.inventory['item.cslice.gingertea'] === undefined && afterReload.state.inventory['item.cslice.incense'] === undefined)
  const reloadShops = await page.evaluate(() => window.__openworld.gameplayShops())
  const reloadMorning = reloadShops.views.find((v) => v.id === 'shop.cslice.morning')
  const reloadIncense = reloadShops.views.find((v) => v.id === 'shop.cslice.incense')
  samples.reloadShops = reloadShops.views.map((v) => [v.id, v.open, v.offers.map((o) => [o.id, o.stock, o.purchased, o.owned])])
  check('extend.reload.shopStockRestored', reloadMorning?.open === true && reloadIncense?.open === true && reloadMorning.offers.find((o) => o.id === 'cake')?.stock === 4 && reloadMorning.offers.find((o) => o.id === 'ginger_tea')?.stock === 3 && reloadIncense.offers[0].stock === 2)
  await page.click('#start-btn')
  await waitScreen('playing')
  await page.waitForTimeout(300)
  check('reload.trackerShowsCompleted', (await page.locator('.gp-quest-item.is-completed').count()) === 3 && (await visible('#gp-quest')))
  check('extend.reload.trackerHasMarketQuest', (await page.locator('.gp-quest-item.is-completed[data-quest-id="cslice.side.market"]').count()) === 1)
  check('extend.reload.timeHudVisible', (await visible('#gp-timeweather')) && (await page.locator('#gp-timeweather').getAttribute('data-clock')) === (await page.evaluate(() => window.__openworld.gameplay().view.timeWeather.clockText)))
  check('extend.reload.walletHudText', (await page.locator('#gp-wallet').textContent()).includes('铜钱') && (await page.locator('#gp-wallet').textContent()).includes('17') && (await page.locator('#gp-wallet').textContent()).includes('香火券'))
  const reloadNpcHudOk = await waitFor(async () => (await page.evaluate(() => document.getElementById('gp-npc-activity')?.getAttribute('data-activity') || null)) === afterReload.view.npcSchedule.npcs[0].activity, 3000)
  check('extend.reload.npcHudRestored', reloadNpcHudOk && (await page.evaluate(() => document.getElementById('gp-npc-activity')?.getAttribute('data-rule-id') || null)) === afterReload.view.npcSchedule.npcs[0].ruleId, 'hud activity ' + JSON.stringify(await page.evaluate(() => ({ ...document.getElementById('gp-npc-activity').dataset }))).slice(0, 300))
  const twReload0 = (await gp()).view.timeWeather
  await page.waitForTimeout(1300)
  const twReload1 = (await gp()).view.timeWeather
  check('extend.reload.clockTicksAgain', twReload1.day * 1440 + twReload1.timeContext.minuteOfDay > twReload0.day * 1440 + twReload0.timeContext.minuteOfDay)
  await page.keyboard.press('KeyJ')
  await waitFor(() => visible('#gp-journal'))
  check('reload.journalStillComplete', (await page.locator('#gp-journal').textContent()).includes('已完成') && (await page.locator('#gp-journal').textContent()).includes('2 / 2'))
  await page.locator('#gp-journal-close').click()
  check('journal.closeButton', await waitFor(async () => (await visible('#gp-journal')) === false))


  // ---- 19. C route map (task-73): M opens the 26-station map with s progress + live player marker; Esc closes ----
  await page.keyboard.press('KeyM')
  const mapOpened = await waitFor(async () => (await page.evaluate(() => window.__openworld.map().open)) && (await visible('#map-layer')), 3000)
  await page.waitForTimeout(250)
  const mapView = await page.evaluate(() => {
    const m = window.__openworld.map()
    const st = window.__openworld.state()
    const marker = document.getElementById('map-player-marker')
    const fill = document.getElementById('map-progress-fill')
    return {
      open: m.open, screen: st.screen, locked: st.locked, ctx: st.inputContext, mapOpen: window.__openworld.settings().mapOpen, stS: st.s,
      body: document.body.className, layer: getComputedStyle(document.getElementById('map-layer')).display, pause: getComputedStyle(document.getElementById('pause-layer')).display,
      s: m.s, sMin: m.sMin, sMax: m.sMax, percent: m.percent, fullSMax: m.fullSMax, fullPercent: m.fullPercent, keyCode: m.keyCode, keyLabel: m.keyLabel,
      nearest: m.nearestStation, next: m.nextStation, passed: m.passedCount, near: m.nearCount, zoneStations: m.zoneStations.map((z) => z.name), stationCount: m.stationCount, routeTitle: m.routeTitle,
      x: st.x, y: st.y, z: st.z, lateral: st.lateral,
      sText: document.getElementById('map-s-text').textContent, pctText: document.getElementById('map-progress-pct').textContent,
      fullText: document.getElementById('map-full-progress-text').textContent, counter: document.getElementById('map-counter').textContent,
      zoneTitle: document.getElementById('map-zone-title').textContent, zoneStationsText: document.getElementById('map-zone-stations').textContent,
      posText: document.getElementById('map-player-pos').textContent, nearestText: document.getElementById('map-nearest-station').textContent,
      hint: document.getElementById('map-key-hint').textContent,
      rows: document.querySelectorAll('#map-stations [data-station-id]').length, nodes: document.querySelectorAll('#map-svg .map-node').length,
      nearRows: document.querySelectorAll('#map-stations [data-station-state="near"]').length, nearestRows: document.querySelectorAll('#map-stations .is-nearest').length,
      markerS: marker ? marker.getAttribute('data-s') : null, markerX: marker ? marker.getAttribute('data-x') : null, markerZ: marker ? marker.getAttribute('data-z') : null, markerTransform: marker ? marker.getAttribute('transform') : null,
      fillWidth: fill ? fill.style.width : null,
      svgWidth: document.getElementById('map-svg').clientWidth, svgHeight: document.getElementById('map-svg').clientHeight,
    }
  })
  samples.mapOpen = { s: mapView.s, sMax: mapView.sMax, percent: mapView.percent, nearest: mapView.nearest?.name, next: mapView.next?.name, passed: mapView.passed, near: mapView.near, rows: mapView.rows, nodes: mapView.nodes, sText: mapView.sText, posText: mapView.posText, zoneStations: mapView.zoneStations }
  check('map.opensWithKeyM', mapOpened && mapView.open === true && mapView.screen === 'playing' && mapView.mapOpen === true && mapView.layer !== 'none', JSON.stringify({ screen: mapView.screen, open: mapView.open }))
  check('map.releasesPointerLockWithoutPausing', mapView.locked === false && !mapView.body.includes('is-paused') && mapView.pause === 'none' && mapView.ctx === 'gameplay')
  check('map.stationList26AndSvg26', mapView.rows === 26 && mapView.nodes === 26 && mapView.stationCount === 26 && mapView.nearRows === mapView.near && mapView.nearestRows === 1, JSON.stringify({ rows: mapView.rows, nodes: mapView.nodes, near: mapView.near, nearRows: mapView.nearRows }))
  check('map.sProgressMatchesState', mapView.s === mapView.stS && mapView.sText === mapView.s.toFixed(1) + ' m / ' + mapView.sMax.toFixed(1) + ' m' && mapView.pctText === mapView.percent.toFixed(1) + '%' && mapView.fullText.includes(mapView.fullSMax.toFixed(1)) && mapView.fullText.includes(mapView.fullPercent.toFixed(1) + '%') && Math.abs(parseFloat(mapView.fillWidth || 'NaN') - mapView.percent) < 0.11 && mapView.zoneTitle.includes(mapView.routeTitle) && mapView.zoneTitle.includes(mapView.sMin.toFixed(1) + ' – ' + mapView.sMax.toFixed(1)), JSON.stringify({ sText: mapView.sText, pct: mapView.pctText, fill: mapView.fillWidth }))
  check('map.playerPositionShown', mapView.posText.includes(mapView.x.toFixed(1)) && mapView.posText.includes(mapView.y.toFixed(1)) && mapView.posText.includes(mapView.z.toFixed(1)) && Math.abs(parseFloat(mapView.markerS || 'NaN') - mapView.s) < 0.1 && Math.abs(parseFloat(mapView.markerX || 'NaN') - mapView.x) < 0.1 && Math.abs(parseFloat(mapView.markerZ || 'NaN') - mapView.z) < 0.1 && !!mapView.markerTransform && mapView.svgWidth > 100 && mapView.svgHeight > 200, mapView.posText)
  check('map.nearestNextAndCounter', !!mapView.nearest && mapView.nearestText.includes(mapView.nearest.name) && mapView.counter.includes(String(mapView.passed)) && mapView.counter.includes('26') && mapView.counter.includes(String(mapView.near)) && mapView.keyCode === 'KeyM' && mapView.keyLabel === 'M' && mapView.hint.includes('M') && mapView.hint.includes('Esc'), mapView.nearestText)
  // P2 (task-98): full-route station s shifted +33.691 (Daimiao detour). street route s stays its own raw-s domain 1652.6..1897.5, so only guandimiao (1682.94) remains inside; yitianmen (1902.47) / hongmengong (1908.11) moved past street.sMax.
  check('map.zoneStationsStreet', mapView.zoneStations.length === 2 && mapView.zoneStations.includes('关帝庙') && mapView.zoneStations.includes('一天门·孔子登临处') && mapView.zoneStationsText.includes('本路段 2 站') && mapView.zoneStationsText.includes('关帝庙'), mapView.zoneStations.join(' / '))
  await page.screenshot({ path: resolve(SHOT_DIR, 'c-map-open.png') })
  const mapBeforeTeleport = mapView.s
  await page.evaluate((target) => { window.__openworld.teleportAtS(target) }, Math.max(mapView.sMin + 30, mapView.s - 20))
  await page.waitForTimeout(350)
  const mapMoved = await page.evaluate(() => ({ s: window.__openworld.map().s, stateS: window.__openworld.state().s, sText: document.getElementById('map-s-text').textContent, markerS: document.getElementById('map-player-marker')?.getAttribute('data-s') || null, open: window.__openworld.map().open }))
  check('map.playerMarkerFollowsTeleport', mapMoved.open === true && mapMoved.s < mapBeforeTeleport - 10 && Math.abs(mapMoved.s - mapMoved.stateS) < 1e-6 && mapMoved.sText.includes(mapMoved.s.toFixed(1)) && Math.abs(parseFloat(mapMoved.markerS || 'NaN') - mapMoved.s) < 0.1, JSON.stringify({ before: mapBeforeTeleport, after: mapMoved.s, marker: mapMoved.markerS }))
  await page.keyboard.press('Escape')
  const mapClosedByEsc = await waitFor(async () => (await page.evaluate(() => window.__openworld.map().open === false)) && (await visible('#map-layer') === false), 2000)
  await page.waitForTimeout(150)
  check('map.escClosesStaysPlaying', mapClosedByEsc && (await state()).screen === 'playing' && (await page.evaluate(() => window.__openworld.settings().mapOpen === false)) && (await page.evaluate(() => window.__openworld.settings().pauseOpen === false)) && (await visible('#pause-layer')) === false)
  check('map.escDoesNotPauseOrLock', (await state()).locked === false && (await state()).inputContext === 'gameplay' && (await page.evaluate(() => document.body.classList.contains('is-paused'))) === false)
  await page.click('#map-open-btn')
  const hudMapOpened = await waitFor(async () => (await page.evaluate(() => window.__openworld.map().open)) && (await visible('#map-layer')), 2500)
  check('map.hudButtonOpens', hudMapOpened && (await state()).screen === 'playing')
  await page.click('#map-close-btn')
  const mapClosedByButton = await waitFor(async () => (await page.evaluate(() => window.__openworld.map().open === false)) && (await visible('#map-layer') === false), 2000)
  check('map.closeButtonCloses', mapClosedByButton && (await state()).screen === 'playing')
  await page.click('#resume-tip')
  check('map.reacquirePointerLockAfterClose', await waitFor(async () => (await state()).locked === true, 3000))

  // ---- 15. C photo/settings (task-66): pause menu -> settings -> resume -> photo mode ----------
  // Pause: Esc in Playing opens the pause card (before task-66 pointer-lock loss paused silently).
  await page.keyboard.press('Escape')
  const pauseOk = await waitFor(async () => (await state()).screen === 'paused' && (await visible('#pause-layer')), 4000)
  await page.waitForTimeout(200)
  const pauseSample = await page.evaluate(() => ({ screen: window.__openworld.state().screen, context: window.__openworld.state().inputContext, pauseOpen: window.__openworld.settings().pauseOpen, body: document.body.className, hudDisplay: getComputedStyle(document.getElementById('hud-root')).display, gpDisplay: getComputedStyle(document.getElementById('gameplay-root')).display }))
  samples.pause = pauseSample
  check('pause.escOpensMenu', pauseOk && pauseSample.screen === 'paused' && pauseSample.context === 'pause' && pauseSample.pauseOpen === true && pauseSample.body.includes('is-paused'))
  check('pause.menuButtons', (await page.locator('#pause-resume-btn').isVisible()) && (await page.locator('#pause-settings-btn').isVisible()) && (await page.locator('#pause-save-btn').isVisible()) && (await page.locator('#pause-layer').textContent()).includes('暂歇'))
  check('pause.hudHidden', pauseSample.hudDisplay === 'none' && pauseSample.gpDisplay === 'none')
  const twPause0 = (await gp()).view.timeWeather
  await page.waitForTimeout(800)
  const twPause1 = (await gp()).view.timeWeather
  check('pause.worldClockFrozen', twPause0.day === twPause1.day && twPause0.timeContext.minuteOfDay === twPause1.timeContext.minuteOfDay, twPause0.clockText + ' -> ' + twPause1.clockText)
  await page.click('#pause-save-btn')
  await page.waitForTimeout(200)
  check('pause.saveButton', (await page.locator('#pause-save-note').textContent()).includes('已保存') && (await page.evaluate(() => !!JSON.parse(localStorage.getItem('shuyou-ts.save.v1') || 'null'))))
  await page.screenshot({ path: resolve(SHOT_DIR, 'c-photo-pause.png') })

  // Settings from pause: opens over the pause card; controls reflect the current settings.
  await page.click('#pause-settings-btn')
  const settingsOpened = await waitFor(async () => (await visible('#settings-layer')) && (await page.evaluate(() => window.__openworld.settings().panelOpen)), 4000)
  check('settings.opensFromPause', settingsOpened && (await state()).screen === 'paused' && (await visible('#pause-layer')) === false)
  const controlIds = ['settings-quality', 'settings-viewmode', 'settings-fov', 'settings-sensitivity', 'settings-inverty', 'settings-vol-master', 'settings-vol-music', 'settings-vol-ambience', 'settings-vol-sfx', 'settings-vol-voice', 'settings-vol-ui', 'settings-muted', 'settings-reduced-motion', 'settings-highcontrast', 'settings-subtitle', 'settings-textsize']
  check('settings.controlsRendered', (await page.evaluate((ids) => ids.every((id) => !!document.getElementById(id)), controlIds)) && (await page.locator('#settings-reset').isVisible()) && (await page.locator('#settings-close').isVisible()))
  check('settings.initialValues', (await page.locator('#settings-sensitivity').inputValue()) === '1' && (await page.locator('#settings-fov').inputValue()) === '1.18' && (await page.locator('#settings-viewmode').inputValue()) === 'first' && (await page.locator('#settings-quality').inputValue()) === 'auto' && (await page.locator('#settings-vol-master').inputValue()) === '0.8')
  await page.screenshot({ path: resolve(SHOT_DIR, 'c-photo-settings-default.png') })

  const setRangeInput = (id, value) => page.locator('#' + id).evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) }, value)
  const setSelectInput = (id, value) => page.locator('#' + id).evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })) }, value)
  const setCheckInput = (id, value) => page.locator('#' + id).evaluate((el, v) => { el.checked = v; el.dispatchEvent(new Event('change', { bubbles: true })) }, value)

  await setRangeInput('settings-sensitivity', '2.5')
  await setRangeInput('settings-fov', '1.3')
  await setSelectInput('settings-viewmode', 'third')
  await setRangeInput('settings-vol-master', '0.42')
  await setCheckInput('settings-inverty', true)
  await setCheckInput('settings-reduced-motion', true)
  await setCheckInput('settings-highcontrast', true)
  await setSelectInput('settings-textsize', 'large')
  await setCheckInput('settings-subtitle', false)
  await page.waitForTimeout(350)
  const st = await page.evaluate(() => window.__openworld.settings())
  samples.settingsChanged = { settings: st.settings, effective: { cameraMode: st.effective.cameraMode, cameraFov: st.effective.cameraFov, inputSensitivity: st.effective.inputSensitivity, invertY: st.effective.invertY, volumeMaster: st.effective.volume && st.effective.volume.master, accessibilityClasses: st.effective.accessibilityClasses, qualityNote: st.effective.qualityNote }, cameraMode: (await state()).cameraMode, body: await page.evaluate(() => document.body.className) }
  check('settings.sensitivityApplied', st.settings.sensitivity === 2.5 && Math.abs(st.effective.inputSensitivity - 0.0055) < 1e-9, JSON.stringify({ s: st.settings.sensitivity, eff: st.effective.inputSensitivity }))
  check('settings.fovApplied', st.settings.fov === 1.3 && Math.abs(st.effective.cameraFov - 1.3) < 0.002, 'camera fov ' + st.effective.cameraFov)
  check('settings.viewModeApplied', st.settings.viewMode === 'third' && st.effective.cameraMode === 'third' && (await state()).cameraMode === 'third')
  check('settings.volumeApplied', st.settings.volume.master === 0.42 && Math.abs(st.effective.volume.master - 0.42) < 1e-9 && Math.abs((await page.evaluate(() => window.__openworld.gameplay().audio.bus.volumes.master)) - 0.42) < 1e-9, JSON.stringify({ setting: st.settings.volume.master, audio: st.effective.volume.master }))
  check('settings.invertYApplied', st.settings.invertY === true && st.effective.invertY === true)
  check('settings.a11yClassesApplied', ['a11y-reduced-motion', 'a11y-high-contrast', 'a11y-text-large', 'a11y-no-subtitle'].every((c) => st.effective.accessibilityClasses.includes(c)) && (await page.evaluate(() => ['a11y-reduced-motion', 'a11y-high-contrast', 'a11y-text-large', 'a11y-no-subtitle'].every((c) => document.body.classList.contains(c)))), st.effective.accessibilityClasses.join(','))
  check('settings.a11yTextLargeFont', (await page.evaluate(() => parseFloat(getComputedStyle(document.getElementById('settings-layer')).fontSize))) >= 17, await page.evaluate(() => getComputedStyle(document.getElementById('settings-layer')).fontSize))
  check('settings.subtitleHidesToast', (await page.evaluate(() => getComputedStyle(document.getElementById('toast')).display)) === 'none')
  check('settings.readoutsUpdated', (await page.locator('#settings-sensitivity-out').textContent()).includes('2.50') && (await page.locator('#settings-fov-out').textContent()).includes('74°') && (await page.locator('#settings-vol-master-out').textContent()).includes('42%'))
  await page.screenshot({ path: resolve(SHOT_DIR, 'c-photo-settings.png') })
  const storedSettings = JSON.parse(await page.evaluate(() => localStorage.getItem('shuyou-ts.settings.v1')))
  check('settings.persistedToLocalStorage', storedSettings.schemaVersion === 2 && storedSettings.sensitivity === 2.5 && storedSettings.viewMode === 'third' && storedSettings.volume.master === 0.42 && storedSettings.textSize === 'large' && storedSettings.highContrast === true, JSON.stringify(storedSettings).slice(0, 200))
  // Quality is saved for the next load; the live renderer is unchanged (URL ?quality=standard in this run).
  await setSelectInput('settings-quality', 'high')
  await page.waitForTimeout(200)
  const qst = await page.evaluate(() => window.__openworld.settings())
  check('settings.qualitySavedForNextLoad', qst.settings.quality === 'high' && qst.effective.qualityRequested === 'standard' && qst.effective.qualityTier === 'standard' && qst.effective.qualityNote.includes('下次载入'))
  await setCheckInput('settings-subtitle', true)
  await page.waitForTimeout(150)
  check('settings.subtitleToggleBack', (await page.evaluate(() => document.body.classList.contains('a11y-no-subtitle'))) === false && (await page.evaluate(() => getComputedStyle(document.getElementById('toast')).display)) !== 'none')
  await page.click('#settings-reset')
  await page.waitForTimeout(300)
  const rst = await page.evaluate(() => window.__openworld.settings())
  samples.settingsReset = { settings: rst.settings, effective: { cameraMode: rst.effective.cameraMode, cameraFov: rst.effective.cameraFov, inputSensitivity: rst.effective.inputSensitivity } }
  check('settings.resetRestoresDefaults', JSON.stringify(rst.settings) === JSON.stringify(rst.defaults) && rst.settings.viewMode === 'first' && rst.settings.fov === 1.18 && rst.settings.sensitivity === 1 && rst.settings.volume.master === 0.8 && rst.effective.cameraMode === 'first' && Math.abs(rst.effective.cameraFov - 1.18) < 0.002 && Math.abs(rst.effective.inputSensitivity - 0.0022) < 1e-9, JSON.stringify(rst.effective).slice(0, 260))
  check('settings.resetClearsA11yClasses', (await page.evaluate(() => !document.body.classList.contains('a11y-high-contrast') && !document.body.classList.contains('a11y-reduced-motion') && !document.body.classList.contains('a11y-text-large'))))
  // ---- 20. C keybind remap (task-73): capture UI, conflict/reserved guards, reset button, persistence ----
  const kbDefault = await page.evaluate(() => window.__openworld.settings().settings.keybinds)
  check('keybind.defaults', kbDefault.map === 'KeyM' && kbDefault.photo === 'KeyP' && kbDefault.journal === 'KeyJ' && Object.keys(kbDefault).length === 11, JSON.stringify(kbDefault))
  check('keybind.rowsRendered', await page.evaluate(() => document.querySelectorAll('[data-keybind-edit]').length === 11 && document.querySelectorAll('[data-keybind-code]').length === 11 && !!document.getElementById('settings-keybinds-reset') && document.querySelector('[data-keybind-code="map"]').textContent === 'M'))
  await page.locator('#settings-keybind-map').scrollIntoViewIfNeeded()
  await page.click('[data-keybind-edit="map"]')
  await page.waitForTimeout(150)
  check('keybind.captureStarts', (await page.locator('#settings-keybind-status').textContent()).includes('请按下新的') && (await page.locator('#settings-keybind-map').textContent()).includes('按下新键'))
  await page.keyboard.press('KeyN')
  await page.waitForTimeout(250)
  const kb1 = await page.evaluate(() => ({ kb: window.__openworld.settings().settings.keybinds, stored: JSON.parse(localStorage.getItem('shuyou-ts.settings.v1')).keybinds, code: document.querySelector('[data-keybind-code="map"]').textContent, bodyCode: document.querySelector('[data-keybind-code="map"]').getAttribute('data-code'), status: document.getElementById('settings-keybind-status').textContent }))
  check('keybind.rebindMapToN', kb1.kb.map === 'KeyN' && kb1.code === 'N' && kb1.bodyCode === 'KeyN' && kb1.status.includes('已绑定'), JSON.stringify({ map: kb1.kb.map, code: kb1.code }))
  check('keybind.persistedToLocalStorage', kb1.stored.map === 'KeyN' && kb1.stored.photo === 'KeyP' && kb1.kb.photo === 'KeyP')
  await page.click('#settings-keybinds-reset')
  await page.waitForTimeout(200)
  const kbReset = await page.evaluate(() => ({ kb: window.__openworld.settings().settings.keybinds, code: document.querySelector('[data-keybind-code="map"]').textContent, storedMap: JSON.parse(localStorage.getItem('shuyou-ts.settings.v1')).keybinds.map, status: document.getElementById('settings-keybind-status').textContent }))
  check('keybind.resetButtonRestoresDefaults', kbReset.kb.map === 'KeyM' && kbReset.code === 'M' && kbReset.storedMap === 'KeyM' && kbReset.status.includes('默认'), JSON.stringify({ map: kbReset.kb.map, code: kbReset.code }))
  await page.click('[data-keybind-edit="map"]')
  await page.keyboard.press('KeyN')
  await page.waitForTimeout(200)
  const kb2 = await page.evaluate(() => window.__openworld.settings().settings.keybinds)
  check('keybind.rebindAgainAfterReset', kb2.map === 'KeyN', JSON.stringify({ map: kb2.map }))
  // Fixed movement key (W) is rejected and capture stays open; then a conflict with the rebound map key is rejected.
  await page.locator('#settings-keybind-camera').scrollIntoViewIfNeeded()
  await page.click('[data-keybind-edit="camera"]')
  await page.waitForTimeout(120)
  await page.keyboard.press('KeyW')
  await page.waitForTimeout(180)
  const kbRes = await page.evaluate(() => ({ status: document.getElementById('settings-keybind-status').textContent, kb: window.__openworld.settings().settings.keybinds, capturing: document.getElementById('settings-keybind-camera').textContent.includes('按下新键') }))
  check('keybind.reservedKeyRejected', kbRes.status.includes('固定操控键') && kbRes.kb.camera === 'KeyV' && kbRes.capturing, JSON.stringify({ status: kbRes.status, camera: kbRes.kb.camera }))
  await page.keyboard.press('KeyN')
  await page.waitForTimeout(180)
  const kbConflict = await page.evaluate(() => ({ status: document.getElementById('settings-keybind-status').textContent, kb: window.__openworld.settings().settings.keybinds, capturing: document.getElementById('settings-keybind-camera').textContent.includes('按下新键') }))
  check('keybind.conflictKeyRejected', kbConflict.status.includes('路线地图') && kbConflict.kb.camera === 'KeyV' && kbConflict.capturing, JSON.stringify({ status: kbConflict.status }))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  const kbCancel = await page.evaluate(() => ({ panel: window.__openworld.settings().panelOpen, layer: document.getElementById('settings-layer').className, status: document.getElementById('settings-keybind-status').textContent, btn: document.getElementById('settings-keybind-camera').textContent, kb: window.__openworld.settings().settings.keybinds }))
  check('keybind.escCancelsCaptureKeepsPanel', kbCancel.panel === true && !kbCancel.layer.includes('is-hidden') && kbCancel.status.includes('已取消') && kbCancel.btn === '更改' && kbCancel.kb.camera === 'KeyV')
  await page.screenshot({ path: resolve(SHOT_DIR, 'c-map-keybinds-settings.png') })
  await page.click('#settings-close')
  const backToPause = await waitFor(async () => (await visible('#settings-layer')) === false && (await visible('#pause-layer')) && (await page.evaluate(() => window.__openworld.state().screen === 'paused')), 3000)
  check('settings.closeButtonReturnsToPause', backToPause)
  await page.keyboard.press('Escape')
  const resumedByEsc = await waitFor(async () => (await state()).screen === 'playing' && (await state()).inputContext === 'gameplay', 3000)
  check('pause.escResumes', resumedByEsc && (await page.evaluate(() => document.body.classList.contains('is-paused'))) === false && (await visible('#pause-layer')) === false)
  await page.waitForTimeout(300)
  check('pause.resumeReacquiresPointerLock', (await state()).locked === true)
  // ---- 20b. C keybinds take effect live: old map key inert, rebound N opens the map, Esc closes, lock re-acquired ----
  await page.keyboard.press('KeyM')
  await page.waitForTimeout(250)
  check('keybind.oldMapKeyInactive', (await page.evaluate(() => window.__openworld.map().open)) === false && (await state()).screen === 'playing' && (await state()).locked === true)
  await page.keyboard.press('KeyN')
  const reboundMapOpened = await waitFor(async () => (await page.evaluate(() => window.__openworld.map().open)) && (await visible('#map-layer')), 3000)
  await page.waitForTimeout(200)
  const reboundMap = await page.evaluate(() => ({ m: window.__openworld.map(), hint: document.getElementById('map-key-hint').textContent }))
  samples.reboundMap = { open: reboundMap.m.open, keyCode: reboundMap.m.keyCode, keyLabel: reboundMap.m.keyLabel, hint: reboundMap.hint }
  check('keybind.reboundKeyOpensMap', reboundMapOpened && reboundMap.m.keyCode === 'KeyN' && reboundMap.m.keyLabel === 'N' && reboundMap.hint.includes('N') && (await state()).screen === 'playing')
  await page.screenshot({ path: resolve(SHOT_DIR, 'c-map-rebound.png') })
  await page.keyboard.press('Escape')
  check('keybind.reboundMapEscCloses', await waitFor(async () => (await page.evaluate(() => window.__openworld.map().open === false)) && (await state()).screen === 'playing', 2000))
  await page.click('#resume-tip')
  check('keybind.relockAfterReboundMap', await waitFor(async () => (await state()).locked === true, 3000))
  const twR0 = (await gp()).view.timeWeather
  await page.waitForTimeout(1250)
  const twR1 = (await gp()).view.timeWeather
  check('pause.worldClockResumes', (twR1.day * 1440 + twR1.timeContext.minuteOfDay) > (twR0.day * 1440 + twR0.timeContext.minuteOfDay), twR0.clockText + ' -> ' + twR1.clockText)
  await page.evaluate(() => document.exitPointerLock())
  const lockLossPause = await waitFor(async () => (await state()).screen === 'paused' && (await visible('#pause-layer')), 3000)
  check('pause.pointerLockLossOpensMenu', lockLossPause)
  await page.click('#pause-resume-btn')
  check('pause.resumeButtonReacquiresLock', await waitFor(async () => (await state()).screen === 'playing' && (await state()).locked === true, 4000))

  // ---- 16. C photo (task-66): P -> HUD hidden, view control, canvas dataURL capture, exit --------
  const prePhotoState = await state()
  await page.keyboard.press('KeyP')
  const photoEntered = await waitFor(async () => (await state()).screen === 'photo' && (await visible('#photo-layer')) && (await page.evaluate(() => window.__openworld.photo().active)), 4000)
  await page.waitForTimeout(200)
  const ph0 = await page.evaluate(() => ({ photo: window.__openworld.photo(), screen: window.__openworld.state().screen, ctx: window.__openworld.state().inputContext, locked: window.__openworld.state().locked, body: document.body.className, hud: getComputedStyle(document.getElementById('hud-root')).display, gp: getComputedStyle(document.getElementById('gameplay-root')).display, layer: getComputedStyle(document.getElementById('photo-layer')).display }))
  samples.photoEnter = { photo: ph0.photo, screen: ph0.screen, ctx: ph0.ctx, locked: ph0.locked, body: ph0.body, hud: ph0.hud, gp: ph0.gp, layer: ph0.layer }
  check('photo.enterFromKeyP', photoEntered && ph0.screen === 'photo' && ph0.ctx === 'photo' && ph0.photo.active === true)
  check('photo.hudHidden', ph0.hud === 'none' && ph0.gp === 'none' && ph0.body.includes('photo-mode') && ph0.layer !== 'none')
  check('photo.pointerLockReleased', ph0.locked === false)
  check('photo.seededFromCamera', Math.abs(ph0.photo.yaw - prePhotoState.yaw) < 0.02 && Math.abs(ph0.photo.fov - 1.18) < 0.02 && ph0.photo.shots === 0, 'photo yaw ' + ph0.photo.yaw + ' vs state yaw ' + prePhotoState.yaw + '; fov ' + ph0.photo.fov)
  await page.screenshot({ path: resolve(SHOT_DIR, 'c-photo-mode.png') })
  const yawBeforeArrow = ph0.photo.yaw
  await page.keyboard.press('ArrowLeft')
  await page.waitForTimeout(150)
  const phArrow = await page.evaluate(() => window.__openworld.photo())
  check('photo.arrowKeyLooks', phArrow.yaw > yawBeforeArrow + 0.03 && Math.abs(phArrow.pitch - ph0.photo.pitch) < 0.01, yawBeforeArrow + ' -> ' + phArrow.yaw)
  await page.mouse.move(640, 400)
  await page.mouse.down()
  await page.mouse.move(740, 380, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(150)
  const phDrag = await page.evaluate(() => window.__openworld.photo())
  check('photo.dragLooks', Math.abs(phDrag.yaw - phArrow.yaw) > 0.1 && phDrag.pitch > phArrow.pitch + 0.01, JSON.stringify({ yaw: [phArrow.yaw, phDrag.yaw], pitch: [phArrow.pitch, phDrag.pitch] }))
  check('photo.dragDoesNotLockPointer', (await state()).locked === false && (await state()).screen === 'photo' && (await page.evaluate(() => document.pointerLockElement === null)))
  const fovBeforeWheel = phDrag.fov
  await page.mouse.wheel(0, -300)
  await page.waitForTimeout(150)
  const phWheel = await page.evaluate(() => window.__openworld.photo())
  check('photo.wheelZooms', phWheel.fov < fovBeforeWheel - 0.1 && phWheel.zoom > 1, fovBeforeWheel + ' -> ' + phWheel.fov + ' zoom ' + phWheel.zoom)
  await page.keyboard.press('KeyW')
  await page.waitForTimeout(150)
  const phDolly = await page.evaluate(() => window.__openworld.photo())
  const movedDist = Math.hypot(phDolly.position.x - phWheel.position.x, phDolly.position.z - phWheel.position.z)
  check('photo.wasdDolly', movedDist > 0.2 && Math.abs(phDolly.position.y - phWheel.position.y) < 1e-6, movedDist.toFixed(3) + ' m')
  await page.keyboard.press('KeyR')
  await page.waitForTimeout(150)
  const phReset = await page.evaluate(() => window.__openworld.photo())
  check('photo.rResetsView', Math.abs(phReset.yaw - ph0.photo.yaw) < 0.002 && Math.abs(phReset.pitch - ph0.photo.pitch) < 0.002 && Math.abs(phReset.fov - ph0.photo.fov) < 0.002 && Math.hypot(phReset.position.x - ph0.photo.position.x, phReset.position.z - ph0.photo.position.z) < 1e-6)
  const apiView = await page.evaluate(() => window.__openworld.photoSetView(1.0, 0.05))
  await page.waitForTimeout(150)
  check('photo.apiSetView', !!apiView && Math.abs(apiView.yaw - 1.0) < 0.001 && Math.abs(apiView.pitch - 0.05) < 0.001 && (await page.locator('#photo-yaw').textContent()).includes('57.3°'))
  await page.click('#photo-capture')
  const shot1Ok = await waitFor(async () => (await page.evaluate(() => window.__openworld.photo().shots)) === 1, 4000)
  const shot1 = await page.evaluate(() => ({ view: window.__openworld.photo(), preview: { isHidden: document.getElementById('photo-preview-wrap').classList.contains('is-hidden'), prefix: document.getElementById('photo-preview').src.slice(0, 22), length: document.getElementById('photo-preview').src.length, meta: document.getElementById('photo-preview-meta').textContent, count: document.getElementById('photo-count').textContent, status: document.getElementById('photo-status').textContent } }))
  samples.photoShot1 = { shots: shot1.view.shots, lastShot: shot1.view.lastShot, previewPrefix: shot1.preview.prefix, previewLength: shot1.preview.length, meta: shot1.preview.meta, status: shot1.preview.status }
  check('photo.captureButton', shot1Ok && !!shot1.view.lastShot && shot1.view.lastShot.width === 1280 && shot1.view.lastShot.height === 800 && shot1.view.lastShot.bytes > 50000, JSON.stringify(shot1.view.lastShot).slice(0, 300))
  check('photo.previewIsPngDataUrl', shot1.preview.prefix === 'data:image/png;base64,' && shot1.preview.length > 100000 && shot1.preview.isHidden === false)
  check('photo.captureUiFeedback', shot1.preview.count === '1' && shot1.preview.meta.includes('1280×800') && shot1.preview.meta.includes('KB') && shot1.preview.status.includes('已拍摄'))
  const px = await page.evaluate(async () => {
    const im = new Image(); im.src = document.getElementById('photo-preview').src; await im.decode()
    const c = document.createElement('canvas'); c.width = 160; c.height = 100
    const g = c.getContext('2d'); g.drawImage(im, 0, 0, 160, 100)
    const d = g.getImageData(0, 0, 160, 100).data
    let sum = 0, sum2 = 0, n = 0; const colors = new Set()
    for (let i = 0; i < d.length; i += 16) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; sum += v; sum2 += v * v; n++; colors.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4)) }
    const mean = sum / n
    return { w: im.naturalWidth, h: im.naturalHeight, mean: +mean.toFixed(1), std: +Math.sqrt(sum2 / n - mean * mean).toFixed(1), colors: colors.size }
  })
  check('photo.screenshotDecodesNonBlank', px.w === 1280 && px.h === 800 && px.std > 10 && px.colors > 40, JSON.stringify(px))
  await page.screenshot({ path: resolve(SHOT_DIR, 'c-photo-captured.png') })
  const hashSrc = async (src) => page.evaluate(async (s) => { const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(buf)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('') }, src)
  const shot1Hash = await hashSrc(shot1.preview.length ? await page.evaluate(() => document.getElementById('photo-preview').src) : '')
  const shot2 = await page.evaluate(() => { window.__openworld.photoSetView(2.0, -0.1); return window.__openworld.photoCapture() })
  await page.waitForTimeout(150)
  const shot2Hash = shot2 ? await hashSrc(shot2.dataUrl) : null
  samples.photoShot2 = shot2 ? { id: shot2.id, width: shot2.width, height: shot2.height, bytes: shot2.bytes, yaw: shot2.yaw, pitch: shot2.pitch } : null
  check('photo.apiCaptureAfterViewChange', !!shot2 && shot2.id === 2 && shot2.width === 1280 && shot2.height === 800 && shot2.dataUrl.slice(0, 22) === 'data:image/png;base64,' && shot2.bytes > 50000, shot2 ? (shot2.bytes + ' B') : 'null')
  check('photo.viewsDiffer', !!shot2Hash && shot1Hash !== shot2Hash, shot1Hash + ' vs ' + shot2Hash)
  check('photo.secondCaptureCounts', (await page.evaluate(() => window.__openworld.photo().shots)) === 2 && (await page.locator('#photo-count').textContent()) === '2')
  const dlPromise = page.waitForEvent('download', { timeout: 6000 }).catch(() => null)
  await page.click('#photo-download')
  const download = await dlPromise
  check('photo.downloadButton', !!download && /^shuyou-taishan-photo-002-\d+\.png$/.test(download.suggestedFilename()), download ? download.suggestedFilename() : 'no download event')
  if (download) await download.delete().catch(() => {})
  await page.keyboard.press('Escape')
  const photoExited = await waitFor(async () => (await state()).screen === 'playing' && (await page.evaluate(() => window.__openworld.photo().active === false)), 3000)
  await page.waitForTimeout(200)
  const afterExit = await page.evaluate(() => ({ screen: window.__openworld.state().screen, ctx: window.__openworld.state().inputContext, body: document.body.className, hud: getComputedStyle(document.getElementById('hud-root')).display, layer: document.getElementById('photo-layer').className, fov: window.__openworld.settings().effective.cameraFov }))
  samples.photoExit = afterExit
  check('photo.escExitsToPlaying', photoExited && afterExit.ctx === 'gameplay' && afterExit.screen === 'playing' && !afterExit.body.includes('photo-mode') && afterExit.hud !== 'none' && afterExit.layer.includes('is-hidden'))
  check('photo.exitRestoresFov', Math.abs(afterExit.fov - 1.18) < 0.002, 'camera fov ' + afterExit.fov)
  await page.click('#photo-open-btn')
  const reentered = await waitFor(async () => (await state()).screen === 'photo' && (await visible('#photo-layer')), 3000)
  check('photo.hudButtonReenters', reentered && (await page.evaluate(() => window.__openworld.photo().shots)) === 2 && (await page.evaluate(() => window.__openworld.photo().active === true)))
  await page.click('#photo-exit')
  check('photo.exitButton', await waitFor(async () => (await state()).screen === 'playing' && (await visible('#photo-layer')) === false, 3000))

  // ---- 17. C weather visual (task-67): timeWeather -> scene sun/ambient/fog/sky/wetness ----
  // Entry state: after the reload section (rainy, ~08:0x). Everything below uses the same
  // timeWeather command path the HUD uses (gameplaySetTime / gameplaySetWeather -> syncWeatherVisual).
  const wvEntry = await page.evaluate(() => window.__openworld.weatherVisual())
  const twEntry = (await gp()).view.timeWeather
  check('weather.visualWired', !!wvEntry && wvEntry.sunLight === 'street-sun' && wvEntry.hemiLight === 'street-sky-fill' && wvEntry.applyCount > 0 && wvEntry.materialCount > 0, wvEntry ? JSON.stringify({ sunLight: wvEntry.sunLight, hemiLight: wvEntry.hemiLight, applyCount: wvEntry.applyCount, materialCount: wvEntry.materialCount, kinds: wvEntry.materialKinds }) : 'null')
  check('weather.visualMatchesTimeWeather', !!wvEntry && wvEntry.weather === twEntry.weather && wvEntry.clockText === twEntry.clockText, wvEntry ? wvEntry.weather + ' @ ' + wvEntry.clockText + ' vs hud ' + twEntry.weather + ' @ ' + twEntry.clockText : 'null')

  // Clear noon: full sun (baseline intensity), sun from the south/high, blue sky -> bright frame.
  await page.evaluate(() => { window.__openworld.gameplaySetWeather('clear'); window.__openworld.gameplaySetTime({ hour: 12, minute: 0 }) })
  await page.waitForTimeout(400)
  const wvNoon = await page.evaluate(() => window.__openworld.weatherVisual())
  const pxNoon = await canvasStats()
  samples.weatherNoon = { sunIntensity: wvNoon.sunIntensity, hemiIntensity: wvNoon.hemiIntensity, solarElevationDeg: wvNoon.solarElevationDeg, lightElevationDeg: wvNoon.lightElevationDeg, solarAzimuthDeg: wvNoon.solarAzimuthDeg, sunDirection: wvNoon.sunDirection, clearColor: wvNoon.clearColor, fogDensity: wvNoon.fogDensity, wetness: wvNoon.wetness, pixel: pxNoon }
  check('weather.clearNoonParams', wvNoon.weather === 'clear' && wvNoon.phase === 'day' && wvNoon.solarElevationDeg > 35 && wvNoon.solarElevationDeg < 40 && Math.abs(wvNoon.sunIntensity - 2.6) < 0.05 && Math.abs(wvNoon.hemiIntensity - 0.85) < 0.05, JSON.stringify({ sunI: wvNoon.sunIntensity, hemiI: wvNoon.hemiIntensity, elev: wvNoon.solarElevationDeg }))
  check('weather.noonSunFromSouthHigh', Math.abs(wvNoon.solarAzimuthDeg - 180) < 1.5 && wvNoon.lightElevationDeg > 65 && wvNoon.sunDirection[1] < -0.9 && Math.abs(wvNoon.sunDirection[0]) < 0.1, JSON.stringify({ az: wvNoon.solarAzimuthDeg, lightEl: wvNoon.lightElevationDeg, dir: wvNoon.sunDirection }))
  check('weather.noonSunDirectionChangedFromBaseline', wvDot(wvNoon.sunDirection, wvNoon.baseline.sunDirection) < 0.95, 'cos ' + wvDot(wvNoon.sunDirection, wvNoon.baseline.sunDirection).toFixed(4) + ' vs baseline')
  check('weather.clearNoonBlueSky', wvNoon.clearColor[2] > wvNoon.clearColor[0] && wvNoon.clearColor[2] > 0.7, JSON.stringify(wvNoon.clearColor))
  check('weather.clearNoonBrightPixels', pxNoon.mean > 100 && pxNoon.std > 20 && pxNoon.bytes > 100000, JSON.stringify(pxNoon))
  await page.screenshot({ path: resolve(SHOT_DIR, 'c-weather-clear-noon.png') })

  // Deep night (user feedback 2026-12-20): moonlight now drives the same directional light,
  // hemi gets a night floor and the sky is a readable deep blue — still darker than noon,
  // but no longer near-black. 夜间月光 off (settings) restores the old dark-night mapping.
  await page.evaluate(() => window.__openworld.gameplaySetTime({ hour: 23, minute: 0 }))
  await page.waitForTimeout(400)
  const wvNight = await page.evaluate(() => window.__openworld.weatherVisual())
  const pxNight = await canvasStats()
  samples.weatherNight = { sunIntensity: wvNight.sunIntensity, solarIntensity: wvNight.solarIntensity, moonIntensity: wvNight.moonIntensity, moonAmount: wvNight.moonAmount, lightSource: wvNight.lightSource, moonElevationDeg: wvNight.moonElevationDeg, moonAzimuthDeg: wvNight.moonAzimuthDeg, hemiIntensity: wvNight.hemiIntensity, clearColor: wvNight.clearColor, daylight: wvNight.daylight, pixel: pxNight }
  check('weather.nightParams', wvNight.weather === 'clear' && wvNight.phase === 'night' && wvNight.daylight === 0 && wvNight.solarIntensity === 0 && wvNight.lightSource === 'moon' && wvNight.sunIntensity > 1 && wvNight.sunIntensity < wvNoon.sunIntensity && wvNight.moonAmount === 1 && wvNight.moonIntensity > 1 && wvNight.moonElevationDeg > 20 && wvNight.hemiIntensity > 0.35 && wvNight.hemiIntensity < wvNoon.hemiIntensity && wvNight.clearColor[0] < 0.1 && wvNight.clearColor[2] > 0.2, JSON.stringify({ sunI: wvNight.sunIntensity, moonI: wvNight.moonIntensity, moonAmt: wvNight.moonAmount, src: wvNight.lightSource, hemiI: wvNight.hemiIntensity, clear: wvNight.clearColor }))
  check('weather.nightPixelsDarker', pxNight.mean < pxNoon.mean * 0.7 && pxNight.mean > 55 && pxNight.std > 20, pxNoon.mean + ' -> ' + pxNight.mean + ' std ' + pxNight.std)
  await page.screenshot({ path: resolve(SHOT_DIR, 'c-weather-night.png') })

  // Fog at noon: EXP2 fog density from visibilityM (195 m), fog colour from ambient -> hazy frame.
  await page.evaluate(() => { window.__openworld.gameplaySetTime({ hour: 12, minute: 0 }); window.__openworld.gameplaySetWeather('fog') })
  await page.waitForTimeout(400)
  const wvFog = await page.evaluate(() => window.__openworld.weatherVisual())
  const pxFog = await canvasStats()
  samples.weatherFog = { sunIntensity: wvFog.sunIntensity, hemiIntensity: wvFog.hemiIntensity, fogDensity: wvFog.fogDensity, fogAmount: wvFog.fogAmount, fogMode: wvFog.fogMode, fogColor: wvFog.fogColor, visibilityM: wvFog.visibilityM, clearColor: wvFog.clearColor, pixel: pxFog }
  check('weather.fogParams', wvFog.weather === 'fog' && wvFog.fogMode === 2 && wvFog.fogAmount === 1 && wvFog.visibilityM === 195 && wvFog.fogDensity > 0.008 && wvFog.fogDensity < 0.01 && wvFog.fogDensity > wvNoon.fogDensity * 10 && wvFog.sunIntensity < 1 && wvFog.hemiIntensity < 0.65, JSON.stringify({ fogD: wvFog.fogDensity, fogA: wvFog.fogAmount, sunI: wvFog.sunIntensity, hemiI: wvFog.hemiIntensity }))
  check('weather.fogPixelsHaze', pxFog.mean < pxNoon.mean - 4 && pxFog.std < pxNoon.std, JSON.stringify({ noon: [pxNoon.mean, pxNoon.std], fog: [pxFog.mean, pxFog.std] }))
  await page.screenshot({ path: resolve(SHOT_DIR, 'c-weather-fog.png') })

  // Rain at noon: dim sun/hemi, darker blue-grey sky -> visibly dimmer than clear noon.
  await page.evaluate(() => window.__openworld.gameplaySetWeather('rain'))
  await page.waitForTimeout(400)
  const wvRain = await page.evaluate(() => window.__openworld.weatherVisual())
  const pxRain = await canvasStats()
  samples.weatherRain = { sunIntensity: wvRain.sunIntensity, hemiIntensity: wvRain.hemiIntensity, clearColor: wvRain.clearColor, fogDensity: wvRain.fogDensity, wetness: wvRain.wetness, pixel: pxRain }
  check('weather.rainParams', wvRain.weather === 'rain' && wvRain.sunIntensity > 0.35 && wvRain.sunIntensity < 0.6 && wvRain.hemiIntensity < 0.6 && wvRain.clearColor[0] < wvNoon.clearColor[0] - 0.03 && wvRain.fogDensity < 0.002 && wvRain.wetness > 0, JSON.stringify({ sunI: wvRain.sunIntensity, hemiI: wvRain.hemiIntensity, clear: wvRain.clearColor, wet: wvRain.wetness }))
  check('weather.rainPixelsDimmer', pxRain.mean < pxNoon.mean, pxNoon.mean + ' -> ' + pxRain.mean)

  // After rain: wetness floor 0.6 -> PBR albedo darkened + roughness lowered (material gloss).
  await page.evaluate(() => window.__openworld.gameplaySetWeather('afterrain'))
  await page.waitForTimeout(400)
  const wvAfter = await page.evaluate(() => window.__openworld.weatherVisual())
  samples.weatherAfterrain = { sunIntensity: wvAfter.sunIntensity, wetness: wvAfter.wetness, wetMaterialCount: wvAfter.wetMaterialCount, materialCount: wvAfter.materialCount, sample: wvAfter.wetMaterials.slice(0, 3) }
  const wetMat = wvAfter.wetMaterials.find((m) => m.kind === 'pbr' && m.albedoBefore && m.albedoAfter && m.roughnessBefore !== null)
  check('weather.afterrainWetness', wvAfter.weather === 'afterrain' && wvAfter.wetness >= 0.55 && wvAfter.wetnessStrength >= 0.55 && wvAfter.wetMaterialCount > 0, JSON.stringify({ wet: wvAfter.wetness, wetCount: wvAfter.wetMaterialCount }))
  check('weather.wetMaterialsGlossy', !!wetMat && wetMat.albedoAfter[0] < wetMat.albedoBefore[0] - 0.01 && wetMat.roughnessAfter < wetMat.roughnessBefore - 0.01, wetMat ? JSON.stringify({ name: wetMat.name, albedo: [wetMat.albedoBefore[0], wetMat.albedoAfter[0]], roughness: [wetMat.roughnessBefore, wetMat.roughnessAfter] }) : 'no pbr detail')
  await page.screenshot({ path: resolve(SHOT_DIR, 'c-weather-afterrain.png') })

  // Snow at noon: softer white-grey sky, fog above rain, sun dimmed to ~0.7.
  await page.evaluate(() => window.__openworld.gameplaySetWeather('snow'))
  await page.waitForTimeout(400)
  const wvSnow = await page.evaluate(() => window.__openworld.weatherVisual())
  const pxSnow = await canvasStats()
  samples.weatherSnow = { sunIntensity: wvSnow.sunIntensity, hemiIntensity: wvSnow.hemiIntensity, clearColor: wvSnow.clearColor, fogDensity: wvSnow.fogDensity, pixel: pxSnow }
  check('weather.snowParams', wvSnow.weather === 'snow' && wvSnow.sunIntensity > 0.6 && wvSnow.sunIntensity < 0.85 && wvSnow.hemiIntensity < 0.6 && wvSnow.clearColor[2] > wvRain.clearColor[2] && wvSnow.fogDensity > wvRain.fogDensity, JSON.stringify({ sunI: wvSnow.sunIntensity, hemiI: wvSnow.hemiIntensity, clear: wvSnow.clearColor, fogD: wvSnow.fogDensity }))
  check('weather.snowPixelsDim', pxSnow.mean < pxNoon.mean && pxSnow.mean > pxNight.mean * 1.15, pxNoon.mean + ' -> ' + pxSnow.mean)

  // Back to the default view: sky/sun/hemi/fog return to the captured baseline (sun direction ~legacy).
  await page.evaluate(() => { window.__openworld.gameplaySetWeather('clear'); window.__openworld.gameplaySetTime({ hour: 8, minute: 0 }) })
  await page.waitForTimeout(400)
  const wvBack = await page.evaluate(() => window.__openworld.weatherVisual())
  const pxBack = await canvasStats()
  samples.weatherReset = { clockText: wvBack.clockText, sunIntensity: wvBack.sunIntensity, hemiIntensity: wvBack.hemiIntensity, clearColor: wvBack.clearColor, sunDirection: wvBack.sunDirection, fogDensity: wvBack.fogDensity, wetness: wvBack.wetness, pixel: pxBack }
  const backCos = wvDot(wvBack.sunDirection, wvBack.baseline.sunDirection)
  check('weather.resetToBaseline', wvBack.weather === 'clear' && wvBack.clockText === '08:00' && Math.abs(wvBack.sunIntensity - wvBack.baseline.sunIntensity) < 0.05 && Math.abs(wvBack.hemiIntensity - wvBack.baseline.hemiIntensity) < 0.05 && Math.abs(wvBack.clearColor[0] - wvBack.baseline.clearColor[0]) < 0.02 && backCos > 0.99 && wvBack.fogDensity < 0.001, JSON.stringify({ sunI: wvBack.sunIntensity, hemiI: wvBack.hemiIntensity, clear: wvBack.clearColor, cos: +backCos.toFixed(4), fogD: wvBack.fogDensity }))
  check('weather.resetPixelsRecover', pxBack.mean > pxNight.mean * 1.3 && pxBack.mean > 90, pxNight.mean + ' -> ' + pxBack.mean)

  // The weather visual follows the world-clock fixed tick (not only explicit setter calls).
  await page.evaluate(() => window.__openworld.gameplaySetTime({ hour: 12, minute: 0 }))
  await page.waitForTimeout(120)
  const wvT0 = await page.evaluate(() => window.__openworld.weatherVisual())
  await page.waitForTimeout(700)
  const wvT1 = await page.evaluate(() => window.__openworld.weatherVisual())
  samples.weatherTick = { apply0: wvT0.applyCount, apply1: wvT1.applyCount, az0: wvT0.solarAzimuthDeg, az1: wvT1.solarAzimuthDeg, sunDir0: wvT0.sunDirection, sunDir1: wvT1.sunDirection }
  check('weather.followsClockTick', wvT1.applyCount > wvT0.applyCount && wvT1.solarAzimuthDeg !== wvT0.solarAzimuthDeg && wvT1.sunDirection[0] !== wvT0.sunDirection[0], JSON.stringify(samples.weatherTick))

  // ---- 18. C NPC schedule (task-70): TimeWeather → tickNpcSchedules → HUD / marker / save ----
  // The schedule core (src/gameplay/npcSchedule.ts) is ticked by GameplayController after
  // every timeWeather tick / clock set / weather override; the read model rides in
  // gameplay().view.npcSchedule and window.__openworld.gameplayNpcSchedule().
  const npcApi0 = await page.evaluate(() => window.__openworld.gameplayNpcSchedule())
  check('npc.apiPresent', !!npcApi0 && npcApi0.version === 1 && Array.isArray(npcApi0.npcs) && npcApi0.npcs.length === 1 && npcApi0.npcs[0].npcId === 'npc_street_vendor' && npcApi0.npcs[0].name === '红门街市摊主' && typeof npcApi0.tickCount === 'number' && typeof npcApi0.byActivity === 'object', npcApi0 ? JSON.stringify({ tickCount: npcApi0.tickCount, npcIds: npcApi0.npcs.map((n) => n.npcId) }) : 'null')
  check('npc.apiMatchesView', JSON.stringify(npcApi0) === JSON.stringify((await gp()).view.npcSchedule))
  const npcRowNow = () => page.evaluate(() => window.__openworld.gameplay().view.npcSchedule.npcs[0])
  const npcHudNow = () => page.evaluate(() => {
    const el = document.getElementById('gp-npc-activity')
    if (!el) return null
    return { activity: el.getAttribute('data-activity'), label: el.getAttribute('data-activity-label'), rule: el.getAttribute('data-rule-id'), transitions: el.getAttribute('data-transitions'), text: (el.textContent || '').replace(/\s+/g, ' ').trim() }
  })
  const waitNpcActivity = (activity, ruleId) => waitFor(async () => {
    const r = await npcRowNow()
    return r?.activity === activity && r?.ruleId === ruleId
  }, 3000)
  const waitNpcHud = (activity, ruleId) => waitFor(async () => {
    const h = await npcHudNow()
    return h?.activity === activity && h?.rule === ruleId
  }, 3000)

  // 10:00 clear → stall-morning (摆摊): HUD chip + read model follow the TimeWeather clock.
  await page.evaluate(() => { window.__openworld.gameplaySetWeather('clear'); window.__openworld.gameplaySetTime({ day: 0, hour: 10, minute: 0 }) })
  check('npc.timeWindowStall', await waitNpcActivity('stall', 'stall-morning'))
  check('npc.hudShowsActivity', await waitNpcHud('stall', 'stall-morning'))
  const nh0 = await npcHudNow()
  check('npc.hudTextAndAttrs', nh0.text.includes('红门街市摊主') && nh0.text.includes('摆摊') && nh0.label === '摆摊' && (await page.locator('#gp-npc-activity').getAttribute('data-npc-id')) === 'npc_street_vendor' && (await visible('#gp-npc-activity')), JSON.stringify(nh0))
  const npcT0 = (await npcRowNow()).transitions
  const npcR0 = await npcRowNow()

  // Boundaries from the vendor schedule: 11:30 meal → 12:30 stall → 17:45 closeStall → 18:45 meal → 21:30 rest.
  await page.evaluate(() => window.__openworld.gameplaySetTime({ day: 0, hour: 11, minute: 30 }))
  check('npc.boundaryMeal', await waitNpcActivity('meal', 'meal-lunch'))
  const npcR1 = await npcRowNow()
  check('npc.transitionCounted', npcR1.transitions === npcT0 + 1 && npcR1.sinceClockText === '11:30' && npcR1.sinceMinuteOfDay === 690 && npcR1.activityLabel === '用膳', JSON.stringify({ before: npcT0, after: npcR1.transitions, since: npcR1.sinceClockText }))
  check('npc.hudFollowsBoundary', await waitNpcHud('meal', 'meal-lunch'))
  await page.evaluate(() => window.__openworld.gameplaySetTime({ day: 0, hour: 12, minute: 30 }))
  check('npc.boundaryAfternoonStall', await waitNpcActivity('stall', 'stall-afternoon'))
  await page.evaluate(() => window.__openworld.gameplaySetTime({ day: 0, hour: 17, minute: 45 }))
  check('npc.boundaryCloseStall', await waitNpcActivity('closeStall', 'close-stall'))
  await page.evaluate(() => window.__openworld.gameplaySetTime({ day: 0, hour: 18, minute: 45 }))
  check('npc.boundaryDinner', await waitNpcActivity('meal', 'meal-dinner'))
  await page.evaluate(() => window.__openworld.gameplaySetTime({ day: 0, hour: 21, minute: 30 }))
  check('npc.boundaryRest', await waitNpcActivity('rest', 'rest-night'))
  const npcRRest = await npcRowNow()
  check('npc.transitionChain', npcRRest.transitions === npcT0 + 5, JSON.stringify({ t0: npcT0, end: npcRRest.transitions }))
  check('npc.hudShowsRest', await waitNpcHud('rest', 'rest-night'))

  // Weather override wins over the routine; 05:45 fog → weather-close (收摊), 10:00 rain → weather-rest (休息).
  await page.evaluate(() => window.__openworld.gameplaySetTime({ day: 0, hour: 10, minute: 0 }))
  check('npc.returnStall', await waitNpcActivity('stall', 'stall-morning'))
  await page.evaluate(() => window.__openworld.gameplaySetWeather('rain'))
  check('npc.weatherRest', await waitNpcActivity('rest', 'weather-rest'))
  check('npc.hudShowsWeatherRest', await waitNpcHud('rest', 'weather-rest'))
  await page.evaluate(() => window.__openworld.gameplaySetWeather('clear'))
  check('npc.weatherClears', await waitNpcActivity('stall', 'stall-morning'))
  await page.evaluate(() => { window.__openworld.gameplaySetTime({ day: 0, hour: 5, minute: 45 }); window.__openworld.gameplaySetWeather('fog') })
  check('npc.weatherCloseStall', await waitNpcActivity('closeStall', 'weather-close'))
  await page.evaluate(() => window.__openworld.gameplaySetWeather('clear'))

  // Weekdays / fair-day / seasons from the TimeWeather context.
  await page.evaluate(() => { window.__openworld.gameplaySetWeather('clear'); window.__openworld.gameplaySetTime({ day: 5, hour: 11, minute: 45 }) })
  check('npc.fairDayStall', await waitNpcActivity('stall', 'fair-day-stall'))
  await page.evaluate(() => window.__openworld.gameplaySetTime({ day: 6, hour: 8, minute: 0 }))
  check('npc.weekendMountain', await waitNpcActivity('mountain', 'mountain-weekend'))
  await page.evaluate(() => window.__openworld.gameplaySetWeather('rain'))
  check('npc.weekendRainRest', await waitNpcActivity('rest', 'weather-rest'))
  await page.evaluate(() => { window.__openworld.gameplaySetWeather('clear'); window.__openworld.gameplaySetTime({ day: 90, hour: 6, minute: 0 }) })
  check('npc.winterLateOpen', await waitNpcActivity('rest', 'winter-late-open'))
  await page.evaluate(() => window.__openworld.gameplaySetTime({ day: 90, hour: 8, minute: 0 }))
  check('npc.winterWeekendMountain', await waitNpcActivity('mountain', 'mountain-winter-weekend'))
  const npcWinter = await page.evaluate(() => window.__openworld.gameplay().view.npcSchedule)
  check('npc.winterSeasonContext', npcWinter.lastContext?.season === 'winter' && npcWinter.lastContext?.day === 90 && npcWinter.lastContext?.minuteOfDay === 480, JSON.stringify(npcWinter.lastContext))

  // Save → reload: SaveStateV1.npcSchedule restores the exact activity/rule/transitions context.
  check('npc.viewMatchesApi', JSON.stringify((await gp()).view.npcSchedule) === JSON.stringify(await page.evaluate(() => window.__openworld.gameplayNpcSchedule())))
  await page.waitForTimeout(150)
  const npcSavedOk = await page.evaluate(() => window.__openworld.gameplaySave('c-npc-schedule-e2e'))
  const savedNpcEnv = await page.evaluate(() => JSON.parse(localStorage.getItem('shuyou-ts.save.v1')).state.npcSchedule)
  samples.savedNpcSchedule2 = savedNpcEnv
  check('npc.saveWritesState', npcSavedOk === true && !!savedNpcEnv && savedNpcEnv.version === 1 && savedNpcEnv.npcs.npc_street_vendor.activity === 'mountain' && savedNpcEnv.npcs.npc_street_vendor.ruleId === 'mountain-winter-weekend' && savedNpcEnv.lastContext?.day === 90 && savedNpcEnv.lastContext?.season === 'winter', JSON.stringify(savedNpcEnv?.npcs?.npc_street_vendor))
  await page.reload({ waitUntil: 'domcontentloaded' })
  const ready3 = await waitReady()
  await page.waitForTimeout(300)
  check('npc.reload.ready', ready3)
  const reloadedNpcView = await page.evaluate(() => window.__openworld.gameplay().view.npcSchedule)
  samples.reloadedNpcSchedule = reloadedNpcView
  check('npc.reload.restored', reloadedNpcView.tickCount === savedNpcEnv.tickCount && reloadedNpcView.npcs[0].activity === savedNpcEnv.npcs.npc_street_vendor.activity && reloadedNpcView.npcs[0].ruleId === savedNpcEnv.npcs.npc_street_vendor.ruleId && reloadedNpcView.npcs[0].transitions === savedNpcEnv.npcs.npc_street_vendor.transitions && reloadedNpcView.npcs[0].sinceAbsMinute === savedNpcEnv.npcs.npc_street_vendor.sinceAbsMinute && reloadedNpcView.lastContext?.minuteOfDay === savedNpcEnv.lastContext.minuteOfDay, JSON.stringify({ restored: reloadedNpcView.npcs[0], saved: savedNpcEnv.npcs.npc_street_vendor }))
  await page.click('#start-btn')
  await waitScreen('playing')
  await page.waitForTimeout(350)
  check('npc.reload.hudShowsRestoredActivity', await waitNpcHud('mountain', 'mountain-winter-weekend') && (await visible('#gp-npc-activity')), JSON.stringify(await npcHudNow()))

  // ---- 20c. C keybinds persist across reload: settings.keybinds.map === KeyN reopens the map with the N hint ----
  const reloadedKeybinds = await page.evaluate(() => window.__openworld.settings().settings.keybinds)
  check('keybind.reloadPersisted', reloadedKeybinds.map === 'KeyN' && reloadedKeybinds.photo === 'KeyP' && reloadedKeybinds.camera === 'KeyV', JSON.stringify({ map: reloadedKeybinds.map }))
  await page.keyboard.press('KeyN')
  const reloadedMapOpened = await waitFor(async () => (await page.evaluate(() => window.__openworld.map().open)) && (await visible('#map-layer')), 3000)
  await page.waitForTimeout(200)
  const reloadedMap = await page.evaluate(() => ({ open: window.__openworld.map().open, keyCode: window.__openworld.map().keyCode, hint: document.getElementById('map-key-hint').textContent, btn: document.getElementById('map-open-btn').textContent, s: window.__openworld.map().s }))
  check('map.reloadOpensWithPersistedKey', reloadedMapOpened && reloadedMap.keyCode === 'KeyN' && reloadedMap.hint.includes('N') && reloadedMap.btn.includes('N'), JSON.stringify(reloadedMap))
  await page.keyboard.press('Escape')
  check('map.reloadEscCloses', await waitFor(async () => (await page.evaluate(() => window.__openworld.map().open === false)) && (await state()).screen === 'playing', 2000))

  // Existing NPC runtime/marker (B4) shows the scheduled activity: NpcRuntime.activity + marker tint.
  await page.evaluate(() => window.__openworld.npcPause())
  const npcRuntimeStart = await page.evaluate(async () => { await window.__openworld.npcStart({ routeId: 'street' }); return window.__openworld.npc() })
  check('npc.markerShowsActivity', npcRuntimeStart?.activity?.activity === 'mountain' && npcRuntimeStart?.activity?.activityLabel === '上山' && npcRuntimeStart?.activity?.ruleId === 'mountain-winter-weekend' && npcRuntimeStart?.marker?.activity === 'mountain' && npcRuntimeStart?.marker?.activityLabel === '上山' && Array.isArray(npcRuntimeStart?.marker?.color) && npcRuntimeStart.marker.enabled === true, JSON.stringify({ activity: npcRuntimeStart?.activity, marker: npcRuntimeStart?.marker }))
  await page.evaluate(() => window.__openworld.gameplaySetTime({ day: 90, hour: 6, minute: 0 }))
  const npcMarkerMoved = await waitFor(async () => { const n = await page.evaluate(() => window.__openworld.npc()); return n?.activity?.activity === 'rest' && n?.marker?.activity === 'rest' && n?.marker?.color?.[2] > n?.marker?.color?.[0] }, 3000)
  check('npc.markerTintFollowsActivity', npcMarkerMoved, JSON.stringify(await page.evaluate(() => window.__openworld.npc()?.marker)))
  await page.evaluate(() => window.__openworld.npcStop())


  // ---- 14. Error budgets ----------------------------------------------------------------
  const apiErrors = await page.evaluate(() => window.__openworld.errors())
  check('errors.console', consoleErrors.length === 0, JSON.stringify(consoleErrors.slice(0, 4)))
  check('errors.page', pageErrors.length === 0, JSON.stringify(pageErrors.slice(0, 4)))
  check('errors.api', apiErrors.length === 0, JSON.stringify(apiErrors.slice(0, 4)))

  failed = checks.some((c) => !c.ok)
} catch (error) {
  failed = true
  console.error('C-SLICE-E2E ERROR:', error && error.stack ? error.stack : error)
  checks.push({ id: 'e2e.exception', ok: false, detail: String(error).slice(0, 800) })
}

const summary = { total: checks.length, pass: checks.filter((c) => c.ok).length, fail: checks.filter((c) => !c.ok).length }
const report = { generatedAt: new Date().toISOString(), base: BASE, ok: !failed && summary.fail === 0, summary, checks, samples, consoleErrors, pageErrors }
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('\nC-SLICE-E2E: ' + (report.ok ? 'PASS' : 'FAIL') + ' — ' + summary.pass + '/' + summary.total + ' checks → ' + OUT)
await browser.close()
process.exitCode = report.ok ? 0 : 1
