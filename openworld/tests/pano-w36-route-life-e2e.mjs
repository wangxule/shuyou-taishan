/**
 * W36 (task-153) runtime wiring e2e — REAL browser: app + DOM + keyboard on ?zone=full&mainline=1.
 *
 * W42-03 found W36 content was data-only (0 src references). This suite proves it is now actually
 * merged into the mainline GameplayController (mergeGameplayContent -> D_MAINLINE_W37_W36_CONTENT):
 *   boot   : journal lists 13 quests = 4 mainline + w37.side.inners + 8 w36.side.* (all notStarted)
 *   daimiao: mainline seal/stop/talk flow unchanged -> after ch1 stage 1 the W36 岱庙 bell anchor
 *            becomes the visible prompt (prompt-visibility rule); 晨钟暮鼓 runs take -> morning ->
 *            reach 关帝庙 -> drum -> turn-in -> completed, reward item + codex + flag
 *   accept : each of the other 7 w36 side quests is started through the REAL prompt (KeyG) at its
 *            anchor: teleportAtS(take.s) -> #gp-prompt data-interaction-id == int.w36.side.<k>.take
 *            (available) -> quest active stage 1; #gp-quest tracker lists all active w36 quests
 *   journal: J opens the journal; all 8 w36 side quest titles are listed
 *   finish : 岱顶留影 + 等一场日出 completed through prompt path (steps + reach + turn-in)
 *   reload : save -> reload -> W36 quest states restored (3 completed, 5 active) & content still merged
 *   street : ?zone=street journal still has the 2 c-slice side quests; distinct side quests across
 *            mainline + street journals >= 10 (8 w36 + 1 w37 + 2 c-slice = 11)
 *   poi    : one W36 look POI (int.w36.see.daimiao.01) is prompt-visible and unlocks its codex
 *
 * Usage: OPENWORLD_URL=http://127.0.0.1:4180 node tests/pano-w36-route-life-e2e.mjs
 * Writes: evidence/pano-w36/pano-w36-route-life-e2e.json + evidence/pano-w36/shots/w36-*.png
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = (process.env.OPENWORLD_URL || 'http://127.0.0.1:4180').replace(/\/$/, '')
const OUT = resolve(ROOT, 'evidence/pano-w36/pano-w36-route-life-e2e.json')
const SHOTS = resolve(ROOT, 'evidence/pano-w36/shots')
mkdirSync(SHOTS, { recursive: true })
const PW = process.env.PLAYWRIGHT_MODULE || 'file:///D:/project/ai/deepseek-harness/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs'
const EXE = process.env.PLAYWRIGHT_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const W36 = JSON.parse(readFileSync(resolve(ROOT, 'world-src/gameplay/w36-route-life.content.json'), 'utf8'))
const WORLD = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v4.json'), 'utf8'))
const sha16 = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16)
const W36_SIDE = W36.quests.map((q) => q.id)
const takeOf = (key) => W36.interactions.find((i) => i.id === 'int.w36.side.' + key + '.take')
const KEY_ORDER = ['songshi', 'sunrise', 'spring', 'poem', 'pine', 'street', 'photo']
const TITLE_OF = Object.fromEntries(W36.quests.map((q) => [q.id, q.title]))

const checks = []
const consoleErrors = [], pageErrors = []
function check(id, ok, detail, extra) { checks.push({ id, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 700), ...(extra ? { extra } : {}) }); if (!ok) console.log('FAIL ' + id + ' — ' + String(detail).slice(0, 300)); else console.log('PASS ' + id) }
function wire(page) {
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 400)) })
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 600)))
}
async function waitReady(page, timeout = 180000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) { try { if (await page.evaluate(() => !!(window.__openworld && window.__openworld.state().ready))) return true } catch { /* navigating */ } await page.waitForTimeout(200) }
  return false
}

const { chromium } = await import(PW)
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--use-angle=d3d11'] })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await context.newPage()
wire(page)
const report = { schemaVersion: 'pano-w36-route-life-e2e-1', generatedAt: new Date().toISOString(), base: BASE, world: { contentHash: WORLD.contentHash, w4sha16: sha16(readFileSync(resolve(ROOT, 'public/data/world.v4.json'))) }, w36: { contentSha16: sha16(readFileSync(resolve(ROOT, 'world-src/gameplay/w36-route-life.content.json'))) }, checks, samples: {} }

const waitFor = async (pred, timeout = 5000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { try { if (await pred()) return true } catch { /* */ } await page.waitForTimeout(60) } return false }
const gp = () => page.evaluate(() => window.__openworld.gameplay())
const screenNow = () => page.evaluate(() => window.__openworld.state().screen)
async function promptDom() {
  return page.evaluate(() => {
    const el = document.getElementById('gp-prompt')
    if (!el) return null
    const cls = el.getAttribute('class') || ''
    return { id: el.getAttribute('data-interaction-id'), available: el.getAttribute('data-available'), hidden: cls.includes('is-hidden') }
  })
}
async function waitPrompt(id, timeout = 15000) {
  return waitFor(async () => { const p = await promptDom(); return !!p && !p.hidden && p.id === id && p.available === 'true' }, timeout)
}
async function dialogueSnapshot() {
  return page.evaluate(() => {
    const g = window.__openworld && window.__openworld.gameplay()
    const v = g && g.view && g.view.dialogue
    if (!v) return null
    return { dialogueId: v.dialogueId, nodeId: v.nodeId, canAdvance: v.canAdvance, choices: v.choices.map((c) => ({ id: c.id, available: c.available })) }
  })
}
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
    const changed = await waitFor(async () => { const v = await dialogueSnapshot(); if (!v) return true; return v.nodeId !== d.nodeId || v.dialogueId !== d.dialogueId }, 2500)
    if (!changed) return false
  }
  return false
}
/** Real keyboard G -> if a dialogue opens, play it to its end with real Enter/Digit keys. */
async function pressG() {
  await page.keyboard.press('KeyG')
  await page.waitForTimeout(150)
  const d = await dialogueSnapshot()
  if (!d) return { dialogue: false, ok: true }
  const ok = await playDialogueKeyboard()
  await waitFor(async () => (await screenNow()) === 'playing', 4000)
  return { dialogue: true, ok }
}
async function questState(qid) { return page.evaluate((q) => { const s = window.__openworld.gameplay().state.quests[q]; return s ? { status: s.status, stage: s.stage, objectives: s.objectives } : null }, qid) }
async function journalQuests() { return page.evaluate(() => window.__openworld.gameplay().view.journal.quests.map((q) => ({ id: q.id, title: q.title, status: q.status, active: q.active, stage: q.stage, stageCount: q.stageCount, objectives: q.objectives.length }))) }

let fatal = null
try {
  // ---------------------------------------------------------------- boot
  await page.goto(BASE + '/?zone=full&mainline=1&quality=standard&w36e2e=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 120000 })
  const ready = await waitReady(page)
  check('boot.ready', ready, 'app ready within 180 s')
  if (!ready) throw new Error('boot timeout')
  await page.evaluate(() => window.__openworld.startForTest())
  await page.waitForTimeout(700)
  check('boot.playing', (await screenNow()) === 'playing', await screenNow())

  const boot = await page.evaluate(() => {
    const g = window.__openworld.gameplay()
    return { mode: g.mode, s: g.s, screen: g.screen, quests: g.view.journal.quests.map((q) => ({ id: q.id, title: q.title, status: q.status, active: q.active })), prompt: g.view.prompt ? { id: g.view.prompt.id, available: g.view.prompt.available } : null, nearby: g.view.nearby.map((p) => p.id), codexTotal: g.view.journal.codex.length }
  })
  report.samples.boot = { mode: boot.mode, s: boot.s, questCount: boot.quests.length, prompt: boot.prompt, codexTotal: boot.codexTotal }
  check('boot.modeDmain', boot.mode === 'dmain', boot.mode)
  check('boot.questCount13', boot.quests.length === 13, boot.quests.length + ' quests: ' + boot.quests.map((q) => q.id).join(','))
  const bootW36 = boot.quests.filter((q) => q.id.startsWith('w36.side.'))
  check('boot.w36SideQuests8', bootW36.length === 8 && W36_SIDE.every((id) => bootW36.some((q) => q.id === id)), bootW36.map((q) => q.id).join(','))
  check('boot.w36AllNotStarted', bootW36.every((q) => q.status === 'notStarted'), JSON.stringify(bootW36.map((q) => q.status)))
  check('boot.mainlineCh1Active', boot.quests[0].id === 'dmain.ch1.shanlu' && boot.quests[0].status === 'active', JSON.stringify(boot.quests[0]))
  check('boot.w37SideQuestPresent', boot.quests.some((q) => q.id === 'w37.side.inners'), boot.quests.filter((q) => q.id === 'w37.side.inners').length + '')
  check('boot.w36TakeInController', boot.nearby.includes('int.w36.side.bell.take'), 'nearby=' + boot.nearby.slice(0, 8).join(','))
  check('boot.promptSeal', boot.prompt && boot.prompt.id === 'int.d.daimiao.seal' && boot.prompt.available === true, JSON.stringify(boot.prompt))
  const bootMainlineSide = boot.quests.filter((q) => q.id.includes('.side.')).map((q) => q.id)
  report.samples.boot.mainlineSide = bootMainlineSide
  check('boot.mainlineSideCount9', bootMainlineSide.length === 9, bootMainlineSide.length + ': ' + bootMainlineSide.join(','))
  await page.screenshot({ path: resolve(SHOTS, 'w36-boot-title.png') })

  // ---------------------------------------------------------------- daimiao mainline stage -> bell side quest
  check('daimiao.promptSeal', await waitPrompt('int.d.daimiao.seal', 8000), JSON.stringify(await promptDom()))
  await pressG()
  check('daimiao.sealUsed', await waitFor(async () => (await page.evaluate(() => window.__openworld.gameplay().state.stamps.includes('stamp.d.daimiao'))), 5000), 'stamp.d.daimiao')
  check('daimiao.promptStop', await waitPrompt('int.d.daimiao.stop', 8000), JSON.stringify(await promptDom()))
  await pressG()
  check('daimiao.stopDialoguePlayed', await waitFor(async () => (await screenNow()) === 'playing' && !(await dialogueSnapshot()), 5000), await screenNow())
  check('daimiao.promptTalk', await waitPrompt('int.d.daimiao.talk', 8000), JSON.stringify(await promptDom()))
  await pressG()
  check('daimiao.ch1Stage1', await waitFor(async () => { const q = await questState('dmain.ch1.shanlu'); return !!q && q.stage === 1 }, 5000), JSON.stringify(await questState('dmain.ch1.shanlu')))
  report.samples.afterDaimiao = await page.evaluate(() => ({ s: window.__openworld.gameplay().s, stage: window.__openworld.gameplay().state.quests['dmain.ch1.shanlu']?.stage, prompt: window.__openworld.gameplay().view.prompt }))
  // THE prompt-visibility rule: after ch1 stage 0 the mainline keeper talk is hidden so the W36 bell anchor is the prompt
  const bellPromptShown = await waitPrompt('int.w36.side.bell.take', 8000)
  const bellPrompt = await promptDom()
  check('bell.promptVisibleAfterCh1Stage1', bellPromptShown && bellPrompt.available === 'true', JSON.stringify(bellPrompt))
  await page.screenshot({ path: resolve(SHOTS, 'w36-bell-prompt.png') })
  await pressG()
  check('bell.acceptedStage1', await waitFor(async () => { const q = await questState('w36.side.bell'); return !!q && q.status === 'active' && q.stage === 1 }, 5000), JSON.stringify(await questState('w36.side.bell')))
  check('bell.morningPrompt', await waitPrompt('int.w36.side.bell.morning', 8000), JSON.stringify(await promptDom()))
  await pressG()
  check('bell.morningDone', await waitFor(async () => { const q = await questState('w36.side.bell'); return !!q && q.objectives['o.w36.bell.morning'] === 1 }, 5000), JSON.stringify(await questState('w36.side.bell')))
  await page.evaluate(() => window.__openworld.teleportAtS(1677.313, 0))
  await page.waitForTimeout(500)
  check('bell.drumPrompt', await waitPrompt('int.w36.side.bell.drum', 15000), JSON.stringify(await promptDom()))
  const bellReach = await questState('w36.side.bell')
  check('bell.reachDone', !!bellReach && bellReach.objectives['o.w36.bell.reach_guandi'] === 1, JSON.stringify(bellReach && bellReach.objectives))
  await pressG()
  check('bell.turninPrompt', await waitPrompt('int.w36.side.bell.turnin', 8000), JSON.stringify(await promptDom()))
  await pressG()
  const bellDone = await waitFor(async () => { const q = await questState('w36.side.bell'); return !!q && q.status === 'completed' }, 5000)
  check('bell.completed', bellDone, JSON.stringify(await questState('w36.side.bell')))
  report.samples.bell = await page.evaluate(() => { const st = window.__openworld.gameplay().state; return { quest: st.quests['w36.side.bell'] || null, flag: st.flags['w36.side.bell.done'] === true, item: st.inventory['item.w36.bell_card'] || 0, codex: st.codex.includes('codex.w36.side.bell'), counter: st.counters['w36.side.completions'] || 0 } })
  check('bell.rewards', report.samples.bell.flag === true && report.samples.bell.item === 1 && report.samples.bell.codex === true, JSON.stringify(report.samples.bell))

  // ---------------------------------------------------------------- accept the other 7 side quests through the REAL prompt
  report.samples.takes = []
  for (const key of KEY_ORDER) {
    const it = takeOf(key)
    await page.evaluate((s) => window.__openworld.teleportAtS(s, 0), it.s)
    await page.waitForTimeout(350)
    const shown = await waitPrompt(it.id, 15000)
    const p = await promptDom()
    check('take.' + key + '.promptShown', shown && p && p.available === 'true', JSON.stringify(p))
    if (shown) await pressG()
    const active = await waitFor(async () => { const q = await questState('w36.side.' + key); return !!q && q.status === 'active' && q.stage === 1 }, 6000)
    const qv = await questState('w36.side.' + key)
    check('take.' + key + '.activeStage1', active, JSON.stringify(qv && { status: qv.status, stage: qv.stage, objects: Object.keys(qv.objectives).length }))
    report.samples.takes.push({ key, s: it.s, prompt: p, quest: qv })
  }
  const allTakes = await page.evaluate(() => Object.fromEntries(Object.entries(window.__openworld.gameplay().state.quests).filter(([k]) => k.startsWith('w36.')).map(([k, v]) => [k, v.status + ':' + v.stage])))
  report.samples.afterAllTakes = allTakes
  check('takes.all8StartedOrCompleted', W36_SIDE.every((id) => allTakes[id] && allTakes[id] !== 'notStarted:0'), JSON.stringify(allTakes))
  check('takes.7Active', W36_SIDE.filter((id) => id !== 'w36.side.bell').every((id) => allTakes[id] === 'active:1'), JSON.stringify(W36_SIDE.map((id) => [id, allTakes[id]])))

  // tracker DOM: active W36 quests listed with objectives
  const tracker = await page.evaluate(() => { const root = document.getElementById('gp-quest'); const items = [...document.querySelectorAll('#gp-quest .gp-quest-item')].map((el) => ({ id: el.getAttribute('data-quest-id'), status: el.getAttribute('data-status'), text: (el.textContent || '').slice(0, 160) })); return { items, text: (root && root.textContent) || '' } })
  report.samples.tracker = tracker.items.map((x) => x.id)
  const trackerW36 = tracker.items.filter((x) => x.id && x.id.startsWith('w36.side.') && x.status === 'active')
  check('tracker.activeW36Items7', trackerW36.length === 7 && tracker.items.some((x) => x.id === 'w36.side.bell' && x.status === 'completed'), trackerW36.map((x) => x.id).join(','))
  check('tracker.w36TitlesShown', W36_SIDE.filter((id) => id !== 'w36.side.bell').every((id) => tracker.text.includes(TITLE_OF[id])), trackerW36.map((x) => x.text.slice(0, 40)).join(' | '))
  await page.screenshot({ path: resolve(SHOTS, 'w36-sidequests-tracker.png') })

  // journal (J): all 8 w36 side quests listed
  await page.keyboard.press('KeyJ')
  const jOpen = await waitFor(async () => await page.evaluate(() => { const el = document.getElementById('gp-journal'); return !!el && !(el.getAttribute('class') || '').includes('is-hidden') }), 3000)
  await page.waitForTimeout(200)
  const jtext = await page.evaluate(() => (document.getElementById('gp-journal')?.textContent) || '')
  check('journal.opened', jOpen, 'screen=' + (await screenNow()) + ' ' + JSON.stringify(await page.evaluate(() => document.getElementById('gp-journal')?.getAttribute('class'))))
  check('journal.listsAll8W36', W36_SIDE.every((id) => jtext.includes(TITLE_OF[id])), W36_SIDE.filter((id) => !jtext.includes(TITLE_OF[id])).join(','))
  check('journal.listsW37', jtext.includes('五内景'), 'w37 title')
  await page.screenshot({ path: resolve(SHOTS, 'w36-journal-sidequests.png') })
  await page.keyboard.press('KeyJ')
  const jClosed = await waitFor(async () => await page.evaluate(() => { const el = document.getElementById('gp-journal'); return !!el && (el.getAttribute('class') || '').includes('is-hidden') }), 2000)
  check('journal.closedAgain', jClosed, String(jClosed))

  // ---------------------------------------------------------------- complete 岱顶留影 (photo) through prompts
  check('photo.wuyuePrompt', await waitPrompt('int.w36.side.photo.wuyue', 8000), JSON.stringify(await promptDom()))
  await pressG()
  await page.evaluate(() => window.__openworld.teleportAtS(9602, 0))
  await page.waitForTimeout(450)
  check('photo.yuhuangPrompt', await waitPrompt('int.w36.side.photo.yuhuang', 15000), JSON.stringify(await promptDom()))
  await pressG()
  await page.evaluate(() => window.__openworld.teleportAtS(9887, 0))
  await page.waitForTimeout(450)
  check('photo.riguanPrompt', await waitPrompt('int.w36.side.photo.riguan', 15000), JSON.stringify(await promptDom()))
  await pressG()
  check('photo.turninPrompt', await waitPrompt('int.w36.side.photo.turnin', 8000), JSON.stringify(await promptDom()))
  await pressG()
  check('photo.completed', await waitFor(async () => { const q = await questState('w36.side.photo'); return !!q && q.status === 'completed' }, 5000), JSON.stringify(await questState('w36.side.photo')))
  check('photo.reward', await page.evaluate(() => window.__openworld.gameplay().state.inventory['item.w36.photo_postcard'] === 1), 'item.w36.photo_postcard')

  // ---------------------------------------------------------------- complete 等一场日出 (sunrise): steps + reach + turn-in
  await page.evaluate(() => window.__openworld.teleportAtS(9800, 0))
  await page.waitForTimeout(450)
  check('sunrise.riguanPrompt', await waitPrompt('int.w36.side.sunrise.riguan', 15000), JSON.stringify(await promptDom()))
  await pressG()
  await page.evaluate(() => window.__openworld.teleportAtS(9830, 0))
  await page.waitForTimeout(450)
  check('sunrise.gongbeiPrompt', await waitPrompt('int.w36.side.sunrise.gongbei', 15000), JSON.stringify(await promptDom()))
  await pressG()
  await page.evaluate(() => window.__openworld.teleportAtS(9840, 0))
  await page.waitForTimeout(600)
  const srReach = await waitFor(async () => { const q = await questState('w36.side.sunrise'); return !!q && q.stage === 2 }, 5000)
  check('sunrise.reachAdvancesToStage2', srReach, JSON.stringify(await questState('w36.side.sunrise')))
  await page.evaluate(() => window.__openworld.teleportAtS(9875, 0))
  await page.waitForTimeout(450)
  check('sunrise.turninPrompt', await waitPrompt('int.w36.side.sunrise.turnin', 15000), JSON.stringify(await promptDom()))
  await pressG()
  check('sunrise.completed', await waitFor(async () => { const q = await questState('w36.side.sunrise'); return !!q && q.status === 'completed' }, 5000), JSON.stringify(await questState('w36.side.sunrise')))
  check('sunrise.reward', await page.evaluate(() => window.__openworld.gameplay().state.inventory['item.w36.sunrise_postcard'] === 1), 'item.w36.sunrise_postcard')
  await page.screenshot({ path: resolve(SHOTS, 'w36-sunrise-complete.png') })

  const finalQuests = await page.evaluate(() => Object.fromEntries(Object.entries(window.__openworld.gameplay().state.quests).filter(([k]) => k.startsWith('w36.')).map(([k, v]) => [k, v.status + ':' + v.stage])))
  report.samples.finalW36 = finalQuests
  const stFinal = await page.evaluate(() => { const st = window.__openworld.gameplay().state; return { inventory: Object.keys(st.inventory).filter((k) => k.startsWith('item.w36.')), codex: st.codex.filter((c) => c.startsWith('codex.w36.')).length, w36codex: st.codex.filter((c) => c.startsWith('codex.w36.side.')).length } })
  report.samples.finalW36State = stFinal
  check('final.3Completed5Active', ['w36.side.bell', 'w36.side.photo', 'w36.side.sunrise'].every((id) => finalQuests[id] === 'completed:2') && ['w36.side.songshi', 'w36.side.spring', 'w36.side.poem', 'w36.side.pine', 'w36.side.street'].every((id) => finalQuests[id] === 'active:1'), JSON.stringify(finalQuests))
  check('final.w36Rewards3', stFinal.inventory.length === 3 && stFinal.w36codex === 3, JSON.stringify(stFinal))

  // ---------------------------------------------------------------- W36 POI interaction (look) is live in the controller
  await page.evaluate(() => window.__openworld.teleportAtS(100, 0))
  await page.waitForTimeout(400)
  const poiPrompt = await waitPrompt('int.w36.see.daimiao.01', 8000)
  check('poi.promptVisible', poiPrompt, JSON.stringify(await promptDom()))
  if (poiPrompt) await pressG()
  check('poi.codexUnlocked', await waitFor(async () => page.evaluate(() => window.__openworld.gameplay().state.codex.includes('codex.w36.see.daimiao.01')), 5000), 'codex.w36.see.daimiao.01')

  // ---------------------------------------------------------------- save -> reload -> W36 quest state restored
  const saved = await page.evaluate(() => window.__openworld.gameplaySave('w36-e2e'))
  check('reload.saveWritten', saved === true, String(saved))
  await page.reload({ waitUntil: 'domcontentloaded' })
  const ready2 = await waitReady(page)
  check('reload.ready', ready2)
  await page.evaluate(() => window.__openworld.startForTest())
  await page.waitForTimeout(700)
  const rel = await page.evaluate(() => { const g = window.__openworld.gameplay(); return { mode: g.mode, quests: Object.fromEntries(Object.entries(g.state.quests).filter(([k]) => k.startsWith('w36.')).map(([k, v]) => [k, v.status + ':' + v.stage])), journalW36: g.view.journal.quests.filter((q) => q.id.startsWith('w36.side.')).length } })
  report.samples.reload = rel
  check('reload.w36ContentStillMerged', rel.mode === 'dmain' && rel.journalW36 === 8, JSON.stringify({ mode: rel.mode, journalW36: rel.journalW36 }))
  check('reload.w36QuestStatesRestored', rel.quests['w36.side.bell'] === 'completed:2' && rel.quests['w36.side.photo'] === 'completed:2' && rel.quests['w36.side.sunrise'] === 'completed:2' && ['w36.side.songshi', 'w36.side.spring', 'w36.side.poem', 'w36.side.pine', 'w36.side.street'].every((id) => rel.quests[id] === 'active:1'), JSON.stringify(rel.quests))
  const relTracker = await page.evaluate(() => [...document.querySelectorAll('#gp-quest .gp-quest-item')].map((el) => ({ id: el.getAttribute('data-quest-id'), status: el.getAttribute('data-status') })))
  const relTrackerActive = relTracker.filter((x) => x.id && x.id.startsWith('w36.side.') && x.status === 'active')
  check('reload.trackerShowsW36', relTrackerActive.length === 5 && relTracker.some((x) => x.id === 'w36.side.bell' && x.status === 'completed'), JSON.stringify(relTracker.map((x) => x.id + ':' + x.status)))

  // ---------------------------------------------------------------- street mode: 2 c-slice side quests still live -> distinct side quests >= 10
  const sp = await context.newPage()
  wire(sp)
  await sp.goto(BASE + '/?zone=street&quality=standard&w36e2e=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 120000 })
  const sready = await waitReady(sp)
  if (sready) { await sp.evaluate(() => window.__openworld.startForTest()); await sp.waitForTimeout(500) }
  const streetQuests = sready ? await sp.evaluate(() => (window.__openworld.gameplay()?.view?.journal?.quests || []).map((q) => ({ id: q.id, title: q.title, status: q.status }))) : []
  report.samples.streetQuestIds = streetQuests.map((q) => q.id)
  check('street.ready', sready)
  const streetSide = streetQuests.filter((q) => q.id.includes('.side.')).map((q) => q.id)
  report.samples.streetSide = streetSide
  check('street.cSliceSideQuests2', streetSide.includes('cslice.side.tea') && streetSide.includes('cslice.side.market'), streetSide.join(','))
  const mainlineSideAfter = (await journalQuests()).filter((q) => q.id.includes('.side.')).map((q) => q.id)
  const distinctSide = [...new Set([...mainlineSideAfter, ...streetSide])].sort()
  report.samples.distinctSideQuests = distinctSide
  check('playableSideQuests10', distinctSide.length >= 10, distinctSide.length + ': ' + distinctSide.join(','))
  check('playableSideQuestsBreakdown', distinctSide.filter((x) => x.startsWith('w36.side.')).length === 8 && distinctSide.includes('w37.side.inners') && distinctSide.includes('cslice.side.tea') && distinctSide.includes('cslice.side.market'), distinctSide.length + ' = 8 w36 + 1 w37 + 2 c-slice')
  await sp.screenshot({ path: resolve(SHOTS, 'w36-street-journal-boot.png') })
  await sp.close()

  check('errors.console0', consoleErrors.length === 0, consoleErrors.length + ' ' + consoleErrors.slice(0, 4).join(' | '))
  check('errors.page0', pageErrors.length === 0, pageErrors.length + ' ' + pageErrors.slice(0, 3).join(' | '))
} catch (e) {
  fatal = String(e && e.stack ? e.stack : e)
  console.error('FATAL', fatal.slice(0, 1000))
}

report.checks = checks
report.passed = checks.filter((c) => c.ok).length
report.failed = checks.length - report.passed
report.fatal = fatal
report.consoleErrors = consoleErrors.slice(0, 20)
report.pageErrors = pageErrors.slice(0, 20)
report.ok = !fatal && report.failed === 0
report.finishedAt = new Date().toISOString()
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n')
console.log('\nW36-ROUTE-LIFE-E2E: ' + (report.ok ? 'PASS' : 'FAIL') + ' ' + report.passed + '/' + checks.length + (fatal ? ' (fatal: ' + fatal.slice(0, 200) + ')' : ''))
await browser.close()
process.exit(report.ok ? 0 : 1)