/**
 * D mainline full-route app e2e (task-78): the REAL app + DOM + keyboard on ?zone=full&mainline=1.
 *
 * Proves the optional D mainline mode is wired end-to-end:
 *   boot (4 quests, 26 stamps) -> title -> start -> ahead-walk gate ->
 *   26 station milestones (route-stations.json stations[].s teleport -> reach -> seal -> stop -> [talk])
 *   -> save/reload at the ch1->ch2 boundary -> 4 chapters / 26 stamps / 83 codex -> journal -> map
 *   -> 2 optional chats (85/85 codex).
 *
 * Content is DESIGN-LEVEL: world-src/gameplay/d-mainline.content.json (task-75).
 * Usage: node tests/d-mainline-e2e.mjs   (OPENWORLD_URL default http://127.0.0.1:4180)
 * Writes evidence/d-mainline-e2e.json + evidence/d-mainline-*.png (D_MAINLINE_E2E_OUT overrides).
 */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.OPENWORLD_URL || 'http://127.0.0.1:4180'
const OUT = process.env.D_MAINLINE_E2E_OUT || resolve(ROOT, 'evidence', 'd-mainline-e2e.json')
const SHOT_DIR = resolve(ROOT, 'evidence')
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const { chromium } = await import(PW)

const CONTENT = JSON.parse(readFileSync(resolve(ROOT, 'world-src/gameplay/d-mainline.content.json'), 'utf8'))
const ROUTE = JSON.parse(readFileSync(resolve(ROOT, 'world-src/route-stations.json'), 'utf8'))
const STATIONS = ROUTE.stations
const STATION = new Map(STATIONS.map((s) => [s.id, s]))
const EPS = 0.0015

// Linear 26-stage plan: quest stage -> station id via the required seal interaction target.
const STAGE_PLAN = []
CONTENT.quests.forEach((quest, qi) => {
  quest.stages.forEach((stage, si) => {
    const sealObj = stage.objectives.find((o) => o.kind === 'interact' && o.target.startsWith('int.d.') && o.target.endsWith('.seal'))
    const sid = sealObj.target.slice('int.d.'.length, -'.seal'.length)
    const st = STATION.get(sid)
    STAGE_PLAN.push({ qi, si, qid: quest.id, qCount: quest.stages.length, sid, s: st.s, name: st.name, stage, quest })
  })
})
if (STAGE_PLAN.length !== 26) throw new Error('expected a 26-stage plan, got ' + STAGE_PLAN.length)

// W42 layer-prompt priority: at these 4 stations the gameplay-layer W36 side interaction sorts ahead of the dmain seal.
const W36_FIRST_PROMPT = { yitianmen: 'int.w36.side.street.take', jingshiyu: 'int.w36.side.songshi.take', wuyueduzun: 'int.w36.side.photo.take', yuhuangding: 'int.w36.side.photo.yuhuang' }

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await context.newPage()
const consoleErrors = []
const pageErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500)) })
page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 700)))

const checks = []
const samples = { milestones: [] }
function check(id, ok, detail) {
  checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 500) })
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + id + (detail != null ? ' — ' + String(detail).slice(0, 240) : ''))
}
const waitFor = async (pred, timeout = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch {} await page.waitForTimeout(50) } return false }
const waitReady = () => waitFor(() => page.evaluate(() => !!window.__openworld && window.__openworld.state().ready), 120000)
const gp = () => page.evaluate(() => window.__openworld.gameplay())
const state = () => page.evaluate(() => window.__openworld.state())
const promptId = () => page.evaluate(() => document.getElementById('gp-prompt')?.getAttribute('data-interaction-id') || null)
const visible = async (sel) => (await page.locator(sel).count()) > 0 && !((await page.locator(sel).getAttribute('class')) || '').includes('is-hidden')
const promptEl = page.locator('#gp-prompt')
async function waitPrompt(id, timeout = 5000) { return waitFor(async () => (await promptId()) === id && (await visible('#gp-prompt')), timeout) }
async function waitScreen(screen, timeout = 4000) { return waitFor(async () => (await state()).screen === screen, timeout) }

async function dialogueSnapshot() {
  return page.evaluate(() => {
    const g = window.__openworld && window.__openworld.gameplay()
    const v = g && g.view && g.view.dialogue
    if (!v) return null
    return { dialogueId: v.dialogueId, nodeId: v.nodeId, speaker: v.speaker, canAdvance: v.canAdvance, choices: v.choices.map((c) => ({ id: c.id, available: c.available })) }
  })
}

/** Play the open dialogue to its natural end with real keys: first available choice else Enter. */
async function playDialogueKeyboard() {
  for (let guard = 0; guard < 80; guard++) {
    const d = await dialogueSnapshot()
    if (!d) return true
    if (d.choices.length > 0) {
      const idx = d.choices.findIndex((c) => c.available)
      if (idx < 0) return false
      await page.keyboard.press('Digit' + (idx + 1))
    } else {
      await page.keyboard.press('Enter')
    }
    const changed = await waitFor(async () => {
      const v = await dialogueSnapshot()
      if (!v) return true
      return v.nodeId !== d.nodeId || v.dialogueId !== d.dialogueId
    }, 2500)
    if (!changed) return false
  }
  return false
}

let failed = false
let dialogueShot = false
try {
  await page.goto(BASE + '/?zone=full&mainline=1&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
  const ready = await waitReady()
  check('boot.ready', ready)
  if (!ready) throw new Error('app did not become ready on ?zone=full&mainline=1')
  await page.waitForTimeout(400)

  // ---- 1. boot: D mainline mode over the full route, title screen, 4 quests / 26 stamps ----
  let g = await gp()
  let st = await state()
  samples.boot = { mode: g && g.mode, screen: g && g.screen, s: g && g.s, zone: st.zone, routeMaxS: st.routeMaxS, quests: g && g.view.journal.quests.map((q) => [q.id, q.status, q.stage]), stampTotal: g && g.view.journal.stampTotal, inventory: g && g.view.journal.inventory.map((i) => [i.id, i.count]) }
  check('boot.modeDmain', !!g && g.mode === 'dmain', g && g.mode)
  check('boot.fullRouteS', st.zone === 'full' && Math.abs(st.routeMaxS - 9887.018595794769) < 0.01, st.zone + ' sMax=' + st.routeMaxS)
  check('boot.titleScreen', !!g && g.screen === 'title' && g.view.dialogue === null)
  const dmainBootQ = g.view.journal.quests.filter((q) => q.id.startsWith('dmain.'))
  const sideBootQ = g.view.journal.quests.filter((q) => !q.id.startsWith('dmain.'))
  check('boot.quests4', dmainBootQ.length === 4 && g.view.journal.quests.length === 13 && sideBootQ.some((q) => q.id === 'w37.side.inners') && sideBootQ.filter((q) => q.id.startsWith('w36.side.')).length === 8, g.view.journal.quests.map((q) => q.id).join(','))
  check('boot.ch1Active', g.view.journal.quests[0].status === 'active' && g.view.journal.quests[0].stage === 0, JSON.stringify([g.view.journal.quests[0].status, g.view.journal.quests[0].stage]))
  check('boot.nextQuestsNotStarted', dmainBootQ.slice(1).every((q) => q.status === 'notStarted'))
  check('boot.stampTotal26', g.view.journal.stampTotal === 26 && g.view.journal.stampCount === 0, g.view.journal.stampCount + ' / ' + g.view.journal.stampTotal)
  check('boot.permit', g.view.journal.inventory.some((i) => i.id === 'item.d.permit' && i.count === 1), JSON.stringify(samples.boot.inventory))
  const stampDefs = g.view.journal.stamps
  const sDelta = stampDefs.map((s) => { const station = STATION.get(String(s.id).slice('stamp.d.'.length)); return station ? Math.abs(s.s - station.s) : 999 })
  check('boot.stampsFollowRouteStationsS', stampDefs.length === 26 && sDelta.every((d) => d <= EPS), 'max|stamp.s - route-stations.s| = ' + Math.max(...sDelta))
  check('boot.titleTrackerHidden', ((await page.locator('#gp-quest').getAttribute('class')) || '').includes('is-hidden'))
  const bootCopy = await page.evaluate(() => ({ eyebrow: document.getElementById('hud-eyebrow').textContent, chip: document.getElementById('start-zone-chip').textContent, lead: document.getElementById('start-lead').textContent, journalTitle: document.querySelector('#gp-journal .gp-journal-head h2')?.textContent || '', eyebrowQuest: document.querySelector('#gp-quest .gp-eyebrow')?.textContent || '' }))
  check('boot.mainlineCopy', bootCopy.eyebrow.includes('泰山御道') && bootCopy.chip.includes('26 站') && bootCopy.lead.includes('26 站') && bootCopy.lead.includes('岱庙') && bootCopy.journalTitle.includes('一日登顶') && bootCopy.eyebrowQuest.includes('山行手记'), JSON.stringify(bootCopy).slice(0, 300))
  const linkInfo = await page.evaluate(() => { const a = document.getElementById('zone-link-mainline'); return a ? { href: a.getAttribute('href'), active: a.classList.contains('is-active'), text: a.textContent } : null })
  check('boot.mainlineLinkActive', !!linkInfo && linkInfo.href.includes('zone=full') && linkInfo.href.includes('mainline=1') && linkInfo.active === true, JSON.stringify(linkInfo))
  const bootMap = await page.evaluate(() => { const m = window.__openworld.map(); return { stationCount: m.stationCount, sMax: m.sMax, zoneTitle: document.getElementById('map-zone-title')?.textContent || '' } })
  check('boot.mapStationCount26', bootMap.stationCount === 26, JSON.stringify(bootMap))
  check('boot.insideDaimiaoSeeded', g.view.insideRegions.includes('region.d.daimiao'), JSON.stringify(g.view.insideRegions))
  check('boot.audioNotStartedBeforeGesture', g.audio && g.audio.started === false)
  await page.screenshot({ path: resolve(SHOT_DIR, 'd-mainline-title.png') })

  // ---- 2. start: title -> playing, audio starts, tracker + prompt show the 岱庙 stop ----
  await page.click('#start-btn')
  await page.waitForTimeout(650)
  g = await gp()
  st = await state()
  check('start.playing', g.screen === 'playing', g.screen)
  check('start.audioStarted', !!g.audio && g.audio.started === true, g.audio && g.audio.contextState)
  check('start.trackerVisible', (await visible('#gp-quest')) && (await page.locator('#gp-quest').textContent()).includes('第一章 · 山麓晨钟'))
  check('start.trackerObjectivesRendered', (await page.locator('.gp-obj[data-objective-id="o.daimiao.stop"]').count()) === 1 && (await page.locator('.gp-obj[data-objective-id="o.daimiao.seal"]').count()) === 1 && (await page.locator('.gp-obj').count()) === 3)
  check('start.promptSealShown', (await promptId()) === 'int.d.daimiao.seal' && (await visible('#gp-prompt')), await promptId())
  check('start.promptSealAvailable', (await promptEl.getAttribute('data-available')) === 'true')
  await page.screenshot({ path: resolve(SHOT_DIR, 'd-mainline-start.png') })

  // ---- 3. ahead-walk gate: daizongfang seal is blocked at stage 0, G only hints, no state change ----
  await page.evaluate((s) => window.__openworld.teleportAtS(s), STATION.get('daizongfang').s)
  const gateShown = await waitPrompt('int.d.daizongfang.seal', 5000)
  const gateAvail = await promptEl.getAttribute('data-available')
  const gateReason = await promptEl.getAttribute('data-reason')
  const gateHint = await page.locator('#gp-prompt-hint').textContent()
  samples.gate = { id: await promptId(), avail: gateAvail, reason: gateReason, hint: gateHint }
  check('gate.promptShown', gateShown)
  check('gate.promptBlocked', gateAvail === 'false' && gateReason === 'conditions', gateAvail + ' / ' + gateReason)
  check('gate.hintText', String(gateHint).includes('第 2 站'), gateHint)
  await page.keyboard.press('KeyG')
  await page.waitForTimeout(200)
  const gateToast = await page.locator('#toast').textContent()
  check('gate.GShowsHintToast', String(gateToast).includes('第 2 站'), gateToast)
  g = await gp()
  check('gate.noStateChange', g.view.journal.stampCount === 0 && g.view.journal.quests[0].stage === 0 && g.view.dialogue === null && g.screen === 'playing', JSON.stringify([g.view.journal.stampCount, g.view.journal.quests[0].stage]))

  // ---- 4. 26 station milestones via the real app: teleport to route-stations s, G through seal/stop/... ----
  async function playStation(i) {
    const p = STAGE_PLAN[i]
    await page.evaluate((s) => window.__openworld.teleportAtS(s), p.s)
    const sAfter = (await state()).s
    check('station.' + p.sid + '.teleportS', Math.abs(sAfter - p.s) <= 1.5, 'want ' + p.s + ' got ' + sAfter)
    const firstPromptShown = await waitFor(async () => { const id = await promptId(); return !!id && (await visible('#gp-prompt')) }, 5000)
    const firstPromptId = await promptId()
    const expectedFirstPrompt = W36_FIRST_PROMPT[p.sid] || ('int.d.' + p.sid + '.seal')
    check('station.' + p.sid + '.promptSealShown', firstPromptShown && firstPromptId === expectedFirstPrompt, 'prompt=' + firstPromptId + ' expected=' + expectedFirstPrompt)
    const sealNear = await page.evaluate((sid) => { const v = window.__openworld.gameplay().view; const x = (v.nearby || []).find((q) => q.id === 'int.d.' + sid + '.seal'); return x ? { available: x.available, distanceM: x.distanceM } : null }, p.sid)
    check('station.' + p.sid + '.sealPromptAvailable', firstPromptShown && !!sealNear && sealNear.available === true && sealNear.distanceM <= 2.5, 'prompt=' + firstPromptId + ' sealNear=' + JSON.stringify(sealNear))
    let gg = await gp()
    let qv = gg.view.journal.quests.find((q) => q.id === p.qid)
    check('station.' + p.sid + '.stageActive', qv.status === 'active' && qv.stage === p.si, qv.status + ' / stage ' + qv.stage)
    const reach = qv.objectives.find((o) => o.id === 'o.' + p.sid + '.reach')
    if (reach) check('station.' + p.sid + '.reachDone', reach.done === true && reach.value === 1, JSON.stringify(reach))
    check('station.' + p.sid + '.sealAvailable', (await promptEl.getAttribute('data-available')) === 'true')
    const used = []
    let allAvailable = true
    let guard = 0
    while (guard++ < 16) {
      gg = await gp()
      if (gg.view.dialogue) { await playDialogueKeyboard(); await waitScreen('playing', 3000); continue }
      qv = gg.view.journal.quests.find((q) => q.id === p.qid)
      if (!(qv.status === 'active' && qv.stage === p.si)) break
      const pid = await promptId()
      if (!pid) { await page.waitForTimeout(60); continue }
      if ((await promptEl.getAttribute('data-available')) !== 'true') allAvailable = false
      used.push(pid)
      await page.keyboard.press('KeyG')
      await waitFor(async () => (await dialogueSnapshot()) !== null || (await promptId()) !== pid, 1500)
      const dNow = await dialogueSnapshot()
      if (dNow) {
        if (!dialogueShot && String(dNow.dialogueId).includes('.stop')) { dialogueShot = true; await page.screenshot({ path: resolve(SHOT_DIR, 'd-mainline-dialogue.png') }) }
        // Realistic reading beat: lets the async pointerlockchange from dialogue.started land while screen==='dialogue'.
        // (Without it, a fast Enter-Enter can close the dialogue before the event, and the lock-loss handler pauses.)
        await page.waitForTimeout(180)
        const done = await playDialogueKeyboard()
        if (!done) throw new Error('dialogue did not complete for ' + pid + ' at ' + p.sid)
        await waitScreen('playing', 3000)
      }
    }
    gg = await gp()
    qv = gg.view.journal.quests.find((q) => q.id === p.qid)
    const lastStage = p.si === p.qCount - 1
    const advanced = lastStage ? qv.status === 'completed' : (qv.status === 'active' && qv.stage === p.si + 1)
    check('station.' + p.sid + '.stageAdvanced', advanced, qv.status + ' / stage ' + qv.stage + ' (guard ' + guard + ')')
    const stamp = gg.view.journal.stamps.find((s) => s.id === 'stamp.d.' + p.sid)
    check('station.' + p.sid + '.stampCollected', !!stamp && stamp.collected === true)
    check('station.' + p.sid + '.stampCount', gg.view.journal.stampCount === i + 1, gg.view.journal.stampCount + ' expected ' + (i + 1))
    check('station.' + p.sid + '.stampsUnique', new Set(gg.state.stamps).size === gg.state.stamps.length && gg.state.stamps.length === i + 1, gg.state.stamps.length)
    check('station.' + p.sid + '.stampCountUi', ((await page.locator('#gp-stamp-count').textContent()) || '').trim() === (i + 1) + ' / 26 印', await page.locator('#gp-stamp-count').textContent())
    const required = p.stage.objectives.filter((o) => o.optional !== true)
    const doneMap = (gg.state.quests[p.qid] && gg.state.quests[p.qid].objectives) || {}
    check('station.' + p.sid + '.requiredObjectivesDone', required.every((o) => doneMap[o.id] === 1), JSON.stringify(required.map((o) => [o.id, doneMap[o.id]])))
    const reqInteracts = required.filter((o) => o.kind === 'interact').map((o) => o.target)
    check('station.' + p.sid + '.interactionsUsed', reqInteracts.every((t) => used.indexOf(t) >= 0), used.join(', '))
    check('station.' + p.sid + '.sealPromptUsed', used.indexOf('int.d.' + p.sid + '.seal') >= 0, used.join(','))
    check('station.' + p.sid + '.promptsAvailable', allAvailable)
    const endState = await state()
    check('station.' + p.sid + '.screenPlaying', endState.screen === 'playing', 'screen=' + endState.screen + ' locked=' + endState.locked + ' input=' + endState.inputContext)
    samples.milestones.push({ order: i + 1, id: p.sid, name: p.name, s: p.s, sAfter, promptIds: used.slice(), stampCount: gg.view.journal.stampCount, questId: p.qid, stage: p.si, questStatus: qv.status, stageAfter: qv.stage, stageTitle: qv.stageTitle })
  }

  let stageIndex = 0
  for (; stageIndex < 4; stageIndex++) await playStation(stageIndex)

  // ---- 5. save -> reload at the ch1 -> ch2 boundary (after 4 of 26 stations) ----
  {
    const gCut = await gp()
    check('reload.preStamps4', gCut.view.journal.stampCount === 4, gCut.view.journal.stampCount)
    check('reload.preCh1Completed', gCut.view.journal.quests[0].status === 'completed')
    check('reload.preCh2Active', gCut.view.journal.quests[1].status === 'active' && gCut.view.journal.quests[1].stage === 0, JSON.stringify([gCut.view.journal.quests[1].status, gCut.view.journal.quests[1].stage]))
    const apiErrorsBefore = await page.evaluate(() => window.__openworld.errors())
    check('reload.noApiErrorsBeforeReload', apiErrorsBefore.length === 0, JSON.stringify(apiErrorsBefore.slice(0, 3)))
    const saved = await page.evaluate(() => window.__openworld.gameplaySave('dmain-e2e-cut4'))
    check('reload.saveWritten', saved === true)
    await page.reload({ waitUntil: 'domcontentloaded' })
    const ready2 = await waitReady()
    check('reload.ready', ready2)
    if (!ready2) throw new Error('app did not become ready after reload')
    await page.waitForTimeout(300)
    const g2 = await gp()
    samples.reload = { screen: g2 && g2.screen, mode: g2 && g2.mode, stampCount: g2 && g2.view.journal.stampCount, quests: g2 && g2.view.journal.quests.map((q) => [q.id, q.status, q.stage]), s: (await state()).s }
    check('reload.modeDmain', !!g2 && g2.mode === 'dmain')
    check('reload.screenTitle', !!g2 && g2.screen === 'title')
    check('reload.stamps4', g2.view.journal.stampCount === 4 && g2.state.stamps.length === 4, g2.view.journal.stampCount)
    check('reload.ch1Completed', g2.view.journal.quests[0].status === 'completed')
    check('reload.ch2ActiveStage0', g2.view.journal.quests[1].status === 'active' && g2.view.journal.quests[1].stage === 0, JSON.stringify([g2.view.journal.quests[1].status, g2.view.journal.quests[1].stage]))
    check('reload.stampsRestored', ['daimiao', 'daizongfang', 'guandimiao', 'yitianmen'].every((id) => g2.state.stamps.indexOf('stamp.d.' + id) >= 0) && new Set(g2.state.stamps).size === 4, g2.state.stamps.join(','))
    check('reload.permitKept', g2.view.journal.inventory.some((i) => i.id === 'item.d.permit' && i.count === 1))
    check('reload.flagsKept', g2.state.flags['dmain.ch1.done'] === true, JSON.stringify(g2.state.flags['dmain.ch1.done']))
    await page.click('#start-btn')
    await page.waitForTimeout(650)
    check('reload.playingAgain', (await waitScreen('playing', 4000)) && (await state()).screen === 'playing')
    check('reload.trackerRestored', (await visible('#gp-quest')) && (await page.locator('#gp-quest').textContent()).includes('第二章 · 红门松石') && (await page.locator('.gp-quest-item.is-completed[data-quest-id="dmain.ch1.shanlu"]').count()) === 1, (await page.locator('#gp-quest').textContent()).slice(0, 120))
  }

  for (; stageIndex < 26; stageIndex++) await playStation(stageIndex)

  // ---- 6. final state: 4 chapters, 26 stamps, 83/85 codex (only the 2 optional chats left) ----
  g = await gp()
  const fq = g.view.journal.quests
  const unlocked = g.view.journal.codex.filter((c) => c.unlocked).map((c) => c.id)
  const missing = g.view.journal.codex.filter((c) => !c.unlocked).map((c) => c.id).sort()
  samples.final = { stamps: g.view.journal.stampCount, quests: fq.map((q) => [q.id, q.status, q.stage]), codex: unlocked.length, missing, talked: g.state.talked.length, inventory: g.view.journal.inventory.map((i) => [i.id, i.count]), flags: g.state.flags, counters: g.state.counters }
  const fqDmain = fq.filter((q) => q.id.startsWith('dmain.'))
  const fqSide = fq.filter((q) => !q.id.startsWith('dmain.'))
  check('final.allQuestsCompleted', fq.length === 13 && fqDmain.length === 4 && fqDmain.every((q) => q.status === 'completed') && fqSide.length === 9, JSON.stringify(fq.map((q) => [q.id, q.status])))
  check('final.stampCount26', g.view.journal.stampCount === 26 && g.state.stamps.length === 26, g.view.journal.stampCount)
  check('final.stampsUnique', new Set(g.state.stamps).size === 26)
  check('final.all26StationStamps', STATIONS.every((s) => g.state.stamps.indexOf('stamp.d.' + s.id) >= 0))
  check('final.flags', g.state.flags['dmain.complete'] === true && g.state.flags['dmain.sunrise'] === true && g.state.flags['dmain.ch1.done'] === true && g.state.flags['dmain.ch2.done'] === true && g.state.flags['dmain.ch3.done'] === true && g.state.flags['dmain.ch4.done'] === true, JSON.stringify(g.state.flags))
  check('final.counters', g.state.counters['dmain.chapters'] === 4 && g.state.counters['dmain.mainline.completions'] === 1, JSON.stringify(g.state.counters))
  check('final.talked5', g.state.talked.length === 5, g.state.talked.join(','))
  const dcodexFinal = g.view.journal.codex.filter((c) => c.id.startsWith('codex.d.'))
  const dUnlockedFinal = dcodexFinal.filter((c) => c.unlocked).length
  check('final.codex83', dUnlockedFinal === 83, dUnlockedFinal + ' / ' + dcodexFinal.length)
  const missingDmain = missing.filter((id) => id.startsWith('codex.d.'))
  check('final.missingOnlyOptionalChats', JSON.stringify(missingDmain) === JSON.stringify(['codex.d.culture.tea', 'codex.d.culture.tianjie']), JSON.stringify(missingDmain) + ' / total missing ' + missing.length + ' (non-dmain ' + (missing.length - missingDmain.length) + ')')
  const inv = (id) => { const it = g.view.journal.inventory.find((i) => i.id === id); return it ? it.count : 0 }
  check('final.rewards', inv('item.d.permit') === 1 && inv('item.d.rubbing') === 1 && inv('item.d.spring') === 1 && inv('item.d.sachet') === 1 && inv('item.d.postcard') === 1 && inv('item.d.ribbon') === 1 && inv('item.d.tea') === 0, JSON.stringify(g.view.journal.inventory.map((i) => [i.id, i.count])))
  check('final.trackerAllCompleted', (await page.locator('.gp-quest-item.is-completed[data-quest-id^="dmain."]').count()) === 4, await page.locator('.gp-quest-item.is-completed').count())
  check('final.screenPlaying', g.screen === 'playing')
  await page.screenshot({ path: resolve(SHOT_DIR, 'd-mainline-complete.png') })

  // ---- 7. journal (J): 26/26 stamps, 83/85 codex, 4 completed chapters + mainline chrome ----
  await page.keyboard.press('KeyJ')
  const journalOpen = await waitFor(() => visible('#gp-journal'), 3000)
  await page.waitForTimeout(150)
  const jtext = (await page.locator('#gp-journal').textContent()) || ''
  check('journal.opened', journalOpen)
  check('journal.mainlineTitle', jtext.includes('一日登顶 · 主线行记'), jtext.slice(0, 60))
  check('journal.stamps26of26', jtext.includes('印章 26 / 26'), jtext.match(/印章[^<]{0,16}/)?.[0] || '')
  check('journal.codex83of85', jtext.includes('图鉴 83 / ' + g.view.journal.codex.length))
  check('journal.fourChaptersListed', jtext.includes('第一章 · 山麓晨钟') && jtext.includes('第二章 · 红门松石') && jtext.includes('第三章 · 云梯天险') && jtext.includes('第四章 · 岱顶日出') && jtext.includes('已完成'))
  await page.screenshot({ path: resolve(SHOT_DIR, 'd-mainline-journal.png') })
  await page.keyboard.press('KeyJ')
  check('journal.closed', await waitFor(async () => (await visible('#gp-journal')) === false, 2000))

  // ---- 8. map (M): full-route 26-station map opens after finishing at 日观峰 ----
  await page.keyboard.press('KeyM')
  const mapOpen = await waitFor(async () => (await page.evaluate(() => window.__openworld.map().open)) && (await visible('#map-layer')), 3000)
  const mapNow = await page.evaluate(() => { const m = window.__openworld.map(); return { open: m.open, stationCount: m.stationCount, s: m.s, sMax: m.sMax, percent: m.percent, zoneTitle: document.getElementById('map-zone-title').textContent, counter: document.getElementById('map-counter').textContent } })
  samples.map = mapNow
  check('map.openedAtEnd', mapOpen && mapNow.open === true)
  check('map.26StationsFullRoute', mapNow.stationCount === 26 && Math.abs(mapNow.sMax - 9887.018595794769) < 0.01, JSON.stringify(mapNow))
  check('map.percentNear100', mapNow.percent >= 99.9, mapNow.percent)
  await page.screenshot({ path: resolve(SHOT_DIR, 'd-mainline-map.png') })
  await page.keyboard.press('Escape')
  check('map.closedEsc', await waitFor(async () => (await page.evaluate(() => window.__openworld.map().open === false)), 2000))

  // ---- 9. optional chats (s + 1.5 m): after mainline only these 2 codex entries remain ----
  await page.evaluate((s) => window.__openworld.teleportAtS(s), STATION.get('kuaihuosanli').s + 1.5)
  check('chat.kuaihuo.promptShown', await waitPrompt('int.d.kuaihuosanli.chat', 5000), await promptId())
  await page.keyboard.press('KeyG')
  check('chat.kuaihuo.dialogueOpened', await waitFor(async () => (await dialogueSnapshot()) !== null, 2500))
  check('chat.kuaihuo.dialogueFinished', await playDialogueKeyboard())
  await waitScreen('playing', 3000)
  g = await gp()
  check('chat.kuaihuo.codexUnlocked', g.state.codex.includes('codex.d.culture.tea'))
  check('chat.kuaihuo.teaGiven', g.state.inventory['item.d.tea'] === 1, g.state.inventory['item.d.tea'])
  check('chat.kuaihuo.codex84', g.view.journal.codex.filter((c) => c.id.startsWith('codex.d.') && c.unlocked).length === 84)

  await page.evaluate((s) => window.__openworld.teleportAtS(s), STATION.get('tianjie').s + 1.5)
  check('chat.tianjie.promptShown', await waitPrompt('int.d.tianjie.chat', 5000), await promptId())
  await page.keyboard.press('KeyG')
  check('chat.tianjie.dialogueOpened', await waitFor(async () => (await dialogueSnapshot()) !== null, 2500))
  check('chat.tianjie.dialogueFinished', await playDialogueKeyboard())
  await waitScreen('playing', 3000)
  g = await gp()
  check('chat.tianjie.codexUnlocked', g.state.codex.includes('codex.d.culture.tianjie'))
  const dcodexT = g.view.journal.codex.filter((c) => c.id.startsWith('codex.d.'))
  check('chat.tianjie.codex85', dcodexT.length === 85 && dcodexT.every((c) => c.unlocked), dcodexT.filter((c) => c.unlocked).length + ' / ' + dcodexT.length)
  check('chat.after.copy', dcodexT.length === CONTENT.codex.length && dcodexT.every((c) => c.unlocked) && g.state.codex.filter((id) => id.startsWith('codex.d.')).length === CONTENT.codex.length)

  // ---- 10. post-game repeat talk is idempotent (the talk interaction has no once flag) ----
  await page.evaluate((s) => window.__openworld.teleportAtS(s), STATION.get('riguanfeng').s)
  check('postgame.talkPromptShown', await waitPrompt('int.d.riguanfeng.talk', 5000), await promptId())
  await page.keyboard.press('KeyG')
  check('postgame.talkDialogueOpened', await waitFor(async () => (await dialogueSnapshot()) !== null, 2500))
  check('postgame.talkDialogueFinished', await playDialogueKeyboard())
  await waitScreen('playing', 3000)
  g = await gp()
  check('postgame.stampsStill26Unique', g.state.stamps.length === 26 && new Set(g.state.stamps).size === 26 && g.view.journal.stampCount === 26, g.state.stamps.length)
  check('postgame.codexStill85', g.view.journal.codex.filter((c) => c.unlocked).length === 85)

  // ---- 11. opt-in guard: plain ?zone=full (no mainline flag) mounts no gameplay controller ----
  const page2 = await context.newPage()
  try {
    await page2.goto(BASE + '/?zone=full&quality=standard&run=' + Date.now(), { waitUntil: 'domcontentloaded' })
    const ready3 = await waitFor(() => page2.evaluate(() => !!window.__openworld && window.__openworld.state().ready), 60000)
    const guard = await page2.evaluate(() => ({ gameplay: window.__openworld.gameplay(), zone: window.__openworld.state().zone, errors: window.__openworld.errors() }))
    check('optin.plainFullRouteHasNoGameplay', ready3 && guard.gameplay === null && guard.zone === 'full', JSON.stringify({ zone: guard.zone, gameplay: guard.gameplay === null, errors: guard.errors.length }))
    check('optin.plainFullRouteNoErrors', guard.errors.length === 0, JSON.stringify(guard.errors.slice(0, 2)))
  } finally { await page2.close() }

  // ---- 12. error budgets ----
  const apiErrors = await page.evaluate(() => window.__openworld.errors())
  check('errors.console', consoleErrors.length === 0, JSON.stringify(consoleErrors.slice(0, 4)))
  check('errors.page', pageErrors.length === 0, JSON.stringify(pageErrors.slice(0, 4)))
  check('errors.api', apiErrors.length === 0, JSON.stringify(apiErrors.slice(0, 4)))

  failed = checks.some((c) => !c.ok)
} catch (error) {
  failed = true
  console.error('D-MAINLINE-E2E ERROR:', error && error.stack ? error.stack : error)
  checks.push({ id: 'e2e.exception', ok: false, detail: String(error).slice(0, 800) })
}

const summary = { total: checks.length, pass: checks.filter((c) => c.ok).length, fail: checks.filter((c) => !c.ok).length }
const report = { generatedAt: new Date().toISOString(), base: BASE, ok: !failed && summary.fail === 0, summary, checks, samples, consoleErrors, pageErrors }
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(report, null, 2))
console.log('D-MAINLINE-E2E: ' + (report.ok ? 'PASS' : 'FAIL') + ' — ' + summary.pass + '/' + summary.total + ' checks — ' + OUT)
await browser.close()
process.exitCode = report.ok ? 0 : 1
