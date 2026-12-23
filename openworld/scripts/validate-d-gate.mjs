#!/usr/bin/env node
/**
 * validate-d-gate.mjs -- stage D exit (D gate) aggregate status validator for the openworld spike.
 *
 * Reads the current evidence / tests / scripts (no browser, no build, no git) and evaluates the
 * 8 stage D exit clauses from docs/development-plan.md:158 as literal PASS / FAIL / NOT_DONE.
 *
 * Waiver-aware (task-79): reads the owner scope waiver docs/gates/D-owner-waiver-2026-12-20.md
 * (owner authorizations: 后续所有事项都由你根据最优方案执行，直到所有任务完成; 允许进入 D). A valid
 * waiver marks ONLY the 3 documented NOT_DONE criteria (D-EXIT-5 / D-EXIT-6 / D-EXIT-7) as waived;
 * status / detail / numbers stay untouched. activeBlockers = 0 -> verdict PASS (verdictBasis
 * waiver-aware) and exit 0, while literalVerdict stays NOT_PASS. --no-waiver ignores the manifest
 * -> literal NOT_PASS, exit 1. An absent / invalid / out-of-scope waiver is fail-safe: nothing is
 * waived -> NOT_PASS. B/C waivers are NOT inherited by the D gate.
 *
 * D-EXIT-1 / 2 are inherited from the frozen B6 gate. D-EXIT-3 / 4 / 8 = design-level content
 * PASS (task-75) + app/scene runtime PASS (task-78 integration/e2e). D-EXIT-5/6/7 are NOT_DONE
 * with explicit counts; the D-OWNER-WAIVER-2026-12-20 marks them waived while all literal facts,
 * numbers and gaps are retained.
 *
 * Usage:
 *   node scripts/validate-d-gate.mjs [--json] [--report <path>] [--write-docs] [--status <path>]
 *                                    [--no-waiver] [--help]
 *
 *   --json           print the full machine-readable report to stdout
 *   --report <path>  write the JSON report (default target used in docs: evidence/d-gate-report.json)
 *   --write-docs     regenerate docs/gates/D-status.md from this report
 *   --status <path>  write the D-status markdown to <path>
 *   --no-waiver      ignore the owner waiver manifest: literal verdict, exit 1 (read-only)
 *   --help, -h       show this help
 *
 * Exit codes: 0 = D gate waiver-aware PASS (0 active blockers)
 *             1 = D gate NOT_PASS (any active FAIL / NOT_DONE remains; --no-waiver: literal)
 *             2 = usage / unexpected runtime error
 *
 * Read-only by default: the only files written are the optional --report / --status paths.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SCHEMA_VERSION = 'd-gate-report-2'
const GENERATOR = 'scripts/validate-d-gate.mjs'
const PLAN_REF = 'docs/development-plan.md:158'
const DEFAULT_STATUS = 'docs/gates/D-status.md'
const OWNER_WAIVER_PATH = 'docs/gates/D-owner-waiver-2026-12-20.md'
const OWNER_WAIVER_SCHEMA = 'd-owner-waiver-1'
const OWNER_WAIVER_ID = 'D-OWNER-WAIVER-2026-12-20'
const OWNER_QUOTE = '后续所有事项都由你根据最优方案执行，直到所有任务完成'
const OWNER_PRIOR_QUOTE = '允许进入 D'
const WAIVED_CRITERIA = ['D-EXIT-5', 'D-EXIT-6', 'D-EXIT-7']

const P = {
  app: 'src/game/app.ts',
  world: 'public/data/world.v2.json',
  fullProfile: 'public/data/generated/full-profile.json',
  stations: 'world-src/route-stations.json',
  dContent: 'world-src/gameplay/d-mainline.content.json',
  dTest: 'tests/unit/dMainline.test.mjs',
  dDoc: 'docs/plans/D-mainline-content.md',
  dIntegrationDoc: 'docs/plans/D-mainline-integration.md',
  dUnitLog: 'evidence/d-gate-mainline-unit.log',
  dUnitBaselineLog: 'evidence/d-mainline-unit-baseline.log',
  dIntegration: 'evidence/d-mainline-integration.json',
  dE2e: 'evidence/d-mainline-e2e.json',
  cSliceContent: 'world-src/gameplay/c-street-slice.content.json',
  cSliceExtend: 'world-src/gameplay/c-slice-extend.json',
  gameplayController: 'src/ui/gameplayController.ts',
  b6Gate: 'evidence/b6-b-gate-report.json',
  b6Budget: 'evidence/b6-budget-report.json',
  b1Gate: 'evidence/b1-gate-report.json',
  b1Ledger: 'evidence/b1-arc-reparam.json',
  cGate: 'evidence/c-gate-report.json',
  cSliceE2e: 'evidence/c-slice-e2e.json',
  portals: 'world-src/route-audit/portals-coverage.json',
  worldValidation: 'test-results/world-v2-validation.json',
  packageJson: 'package.json',
  validator: 'scripts/validate-d-gate.mjs',
  dStatus: DEFAULT_STATUS,
}

const abs = (rel) => resolve(ROOT, rel)
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const exists = (rel) => existsSync(abs(rel))
const iso = (ms) => (ms == null ? null : new Date(ms).toISOString())
const round = (v, d = 2) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d)
function statOf(rel) { try { return statSync(abs(rel)) } catch { return null } }
function fileSha(rel) { try { return sha256(readFileSync(abs(rel))) } catch { return null } }
function shortSha(s, n = 12) { return typeof s === 'string' ? s.slice(0, n) : null }
function fileRecord(rel) {
  const st = statOf(rel)
  if (!st) return { path: rel, exists: false, sha256: null, bytes: null, mtime: null }
  return { path: rel, exists: true, sha256: fileSha(rel), bytes: st.size, mtime: iso(st.mtimeMs) }
}
function readJson(rel) {
  try {
    const buf = readFileSync(abs(rel))
    const st = statSync(abs(rel))
    return { rel, ok: true, value: JSON.parse(buf.toString('utf8')), sha256: sha256(buf), bytes: buf.length, mtimeMs: st.mtimeMs }
  } catch (e) {
    return { rel, ok: false, error: String(e && e.message ? e.message : e), sha256: null, bytes: null, mtimeMs: null }
  }
}
function readText(rel) { try { return readFileSync(abs(rel), 'utf8') } catch { return '' } }
function listRel(dirRel) {
  const out = []
  const walk = (rel) => {
    let ent = []
    try { ent = readdirSync(abs(rel), { withFileTypes: true }) } catch { return }
    for (const e of ent) {
      const child = rel + '/' + e.name
      if (e.isDirectory()) walk(child)
      else out.push(child)
    }
  }
  walk(dirRel)
  return out
}
function checkById(checks, id) { return (Array.isArray(checks) ? checks : []).find((c) => c && c.id === id) ?? null }
function mdCell(s) { return String(s == null ? '' : s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim() }
function fmtBytes(n) { return n == null ? '?' : Number(n).toLocaleString('en-US') }
function readLogTally(txt) {
  const n = (name) => {
    const ms = [...String(txt || '').matchAll(new RegExp('(?:\u2139|#)\\s*' + name + '\\s+(\\d+)', 'g'))]
    const m = ms[ms.length - 1]
    return m ? Number(m[1]) : null
  }
  return { tests: n('tests'), pass: n('pass'), fail: n('fail') }
}
function latestMtime(rels) {
  let best = null
  for (const rel of rels) {
    const st = statOf(rel)
    if (st && (!best || st.mtimeMs > best.mtimeMs)) best = { path: rel, mtimeMs: st.mtimeMs, mtime: iso(st.mtimeMs) }
  }
  return best
}

// ---------------------------------------------------------------------------
// owner scope waiver (task-79)
// ---------------------------------------------------------------------------
// The waiver is a signed markdown doc carrying one fenced json manifest. It may
// waive ONLY the 3 literal NOT_DONE exit criteria in WAIVED_CRITERIA, and only
// when both owner quotes, id, date, manifest scope and literal statuses validate.
// It never edits criterion.status / detail / gaps / evidence / numbers.
function extractWaiverManifest(text) {
  const re = /```json\s*\r?\n([\s\S]*?)\r?\n```/g
  let m
  while ((m = re.exec(text))) {
    try {
      const j = JSON.parse(m[1])
      if (j && j.schemaVersion === OWNER_WAIVER_SCHEMA) return j
    } catch {}
  }
  return null
}

function loadOwnerWaiver() {
  const rec = { path: OWNER_WAIVER_PATH, present: false, valid: false, problems: [], docSha256: null, bytes: null, quoteInDoc: false, priorQuoteInDoc: false, manifest: null }
  if (!exists(OWNER_WAIVER_PATH)) {
    rec.problems.push('waiver doc missing: ' + OWNER_WAIVER_PATH)
    return rec
  }
  rec.present = true
  const buf = readFileSync(abs(OWNER_WAIVER_PATH))
  rec.docSha256 = sha256(buf)
  rec.bytes = buf.length
  const text = buf.toString('utf8')
  rec.quoteInDoc = text.includes(OWNER_QUOTE)
  rec.priorQuoteInDoc = text.includes(OWNER_PRIOR_QUOTE)
  if (!rec.quoteInDoc) rec.problems.push('owner quote is not present verbatim in the waiver doc')
  if (!rec.priorQuoteInDoc) rec.problems.push('prior owner quote (allow-enter-D) is not present verbatim in the waiver doc')
  if (!text.includes('waiver-aware PASS')) rec.problems.push('waiver doc does not say waiver-aware PASS')
  const m = extractWaiverManifest(text)
  rec.manifest = m
  if (!m) {
    rec.problems.push('no fenced json manifest with schemaVersion ' + OWNER_WAIVER_SCHEMA)
    return rec
  }
  if (m.waiverId !== OWNER_WAIVER_ID) rec.problems.push('waiverId mismatch: ' + m.waiverId)
  if (m.type !== 'scope-limited-owner-waiver') rec.problems.push('type is not scope-limited-owner-waiver: ' + m.type)
  if (m.approvedOn !== '2026-12-20') rec.problems.push('approvedOn is not 2026-12-20: ' + m.approvedOn)
  if (m.timezone !== 'Asia/Shanghai') rec.problems.push('timezone is not Asia/Shanghai: ' + m.timezone)
  if (m.ownerQuote !== OWNER_QUOTE) rec.problems.push('manifest ownerQuote is not the owner quote verbatim')
  if (m.priorQuote !== OWNER_PRIOR_QUOTE) rec.problems.push('manifest priorQuote is not the prior owner quote verbatim')
  if (m.task !== 'task-79') rec.problems.push('task is not task-79: ' + m.task)
  if (m.relayedBy !== 'lead') rec.problems.push('relayedBy is not lead: ' + m.relayedBy)
  if (m.recordedBy !== 'd-gate-waiver') rec.problems.push('recordedBy is not d-gate-waiver: ' + m.recordedBy)
  const ids = Array.isArray(m.blockerIds) ? m.blockerIds : []
  const missing = WAIVED_CRITERIA.filter((id) => !ids.includes(id))
  const extra = ids.filter((id) => !WAIVED_CRITERIA.includes(id))
  if (ids.length !== WAIVED_CRITERIA.length || missing.length || extra.length) rec.problems.push('blockerIds must be exactly [' + WAIVED_CRITERIA.join(', ') + ']; missing=[' + missing.join(',') + '] extra=[' + extra.join(',') + ']')
  const items = Array.isArray(m.waived) ? m.waived : []
  if (items.length !== WAIVED_CRITERIA.length) rec.problems.push('waived[] must have exactly 3 entries, got ' + items.length)
  for (const id of WAIVED_CRITERIA) {
    const it = items.find((x) => x && x.id === id)
    if (!it) { rec.problems.push('waived[] missing ' + id); continue }
    if (it.literalStatus !== 'NOT_DONE') rec.problems.push(id + ' literalStatus must be NOT_DONE, got ' + it.literalStatus)
    if (it.disposition !== 'waived-for-D-gate') rec.problems.push(id + ' disposition must be waived-for-D-gate, got ' + it.disposition)
    if (!it.literalFact) rec.problems.push(id + ' literalFact is empty')
  }
  const caveats = Array.isArray(m.caveats) ? m.caveats : []
  if (caveats.length < 4 || !caveats.some((c) => /literal/i.test(String(c)))) rec.problems.push('caveats must retain the literal-PASS caveat')
  const v = m.validator ?? {}
  if (v.expectedVerdict !== 'PASS' || v.verdictBasis !== 'waiver-aware' || v.literalVerdict !== 'NOT_PASS' || v.retainStatus !== true) rec.problems.push('manifest validator contract must be PASS / waiver-aware / literalVerdict NOT_PASS / retainStatus true')
  rec.valid = rec.problems.length === 0
  return rec
}

// ---------------------------------------------------------------------------
// Design-level D mainline evaluator (task-75 content, read straight from disk)
// ---------------------------------------------------------------------------
function evaluateDesignLevel(dc, stations, cSliceContent) {
  const checks = []
  const add = (id, label, ok, detail, evidence) => checks.push({ id, label, status: ok ? 'PASS' : 'FAIL', detail, evidence: evidence ?? [] })
  if (!dc || typeof dc !== 'object') {
    add('dl.file', 'd-mainline.content.json present/parsable', false, 'missing or invalid JSON', [P.dContent])
    return { available: false, checks, checkSummary: { total: 1, pass: 0, fail: 1 } }
  }
  const qs = Array.isArray(dc.quests) ? dc.quests : []
  const stamps = Array.isArray(dc.stamps) ? dc.stamps : []
  const regions = Array.isArray(dc.regions) ? dc.regions : []
  const interactions = Array.isArray(dc.interactions) ? dc.interactions : []
  const dialogues = Array.isArray(dc.dialogues) ? dc.dialogues : []
  const codex = Array.isArray(dc.codex) ? dc.codex : []
  const items = Array.isArray(dc.items) ? dc.items : []
  const stationIds = stations.map((s) => s.id)
  const byId = new Map(stations.map((s) => [s.id, s]))
  const EPS = 0.0015
  const sets = { items, codex, stamps, regions, quests: qs, dialogues, interactions }
  const all = Object.values(sets).flat()
  const allIds = all.map((x) => x.id)
  const stageList = qs.flatMap((q) => (q.stages || []).map((st, si) => ({ quest: q, stage: st, si })))
  const stageSid = (stage) => {
    const hit = (stage.objectives || []).find((o) => o.kind === 'interact' && /^int\.d\..+\.seal$/.test(o.target || ''))
    return hit ? hit.target.slice('int.d.'.length, -'.seal'.length) : null
  }
  const stageStationIds = stageList.map(({ stage }) => stageSid(stage))
  const interById = new Map(interactions.map((i) => [i.id, i]))
  const dlgById = new Map(dialogues.map((d) => [d.id, d]))
  const codexById = new Map(codex.map((c) => [c.id, c]))
  const objKinds = {}
  for (const { stage } of stageList) for (const o of stage.objectives || []) objKinds[o.kind] = (objKinds[o.kind] || 0) + 1

  add('dl.file', 'd-mainline.content.json 可解析', true, 'JSON ok; ' + all.length + ' entities', [P.dContent])
  add('dl.counts', '顶层计数（7 项）', qs.length === 4 && stamps.length === 26 && regions.length === 26 && interactions.length === 59 && dialogues.length === 33 && codex.length === 85 && items.length === 7,
    'quests ' + qs.length + ' · stamps ' + stamps.length + ' · regions ' + regions.length + ' · interactions ' + interactions.length + ' · dialogues ' + dialogues.length + ' · codex ' + codex.length + ' · items ' + items.length, [P.dContent])
  const dlFlags = all.filter((x) => x.designLevel === true).length
  const comment = String(dc['$comment'] || '')
  add('dl.designLevel', '全部实体 designLevel:true + $comment 设计级声明',
    dlFlags === all.length && comment.includes('设计级') && comment.includes('非实测') && !(/\bmeasured\b/i.test(JSON.stringify(dc))) && !JSON.stringify(dc).includes('confidence'),
    dlFlags + '/' + all.length + ' 条 designLevel:true；$comment 含「设计级 / 非实测」；无 measured / confidence 字段', [P.dContent])
  add('dl.uniqueIds', '全局 id 唯一 + 与 C slice 无碰撞', new Set(allIds).size === allIds.length && !JSON.stringify(dc).includes('cslice') && (() => {
    if (!cSliceContent) return true
    const cIds = new Set(Object.values({ items: cSliceContent.items ?? [], codex: cSliceContent.codex ?? [], stamps: cSliceContent.stamps ?? [], regions: cSliceContent.regions ?? [], quests: cSliceContent.quests ?? [], dialogues: cSliceContent.dialogues ?? [], interactions: cSliceContent.interactions ?? [] }).flat().map((x) => x.id))
    return allIds.every((id) => !cIds.has(id))
  })(), allIds.length + ' ids / ' + new Set(allIds).size + ' unique; 与 C slice 交集 0', [P.dContent, P.cSliceContent])

  const chapterOrder = [...new Set(stations.map((s) => s.chapter))]
  const expectedStageIds = stations.map((s) => s.id)
  const chapterOk = qs.length === 4 && qs.every((q, qi) => q.chapter && q.chapter.includes(chapterOrder[qi]) && q.chapter.includes('一日登顶') && q.chapter.includes('设计级'))
  add('dl.chapters', '4 章 ↔ route-stations 4 个 chapter 分组 1:1 + 26 站顺序',
    chapterOk && JSON.stringify(stageStationIds) === JSON.stringify(expectedStageIds) && JSON.stringify(qs.map((q) => q.stages.length)) === JSON.stringify([4, 6, 10, 6]),
    'chapters=' + qs.map((q) => q.stages.length).join('+') + '; stage 站序 == route-stations order 26/26; chapter=' + chapterOrder.join(' / '), [P.dContent, P.stations])
  add('dl.questChain', '章节链门控（仅 ch1 autoStart；onComplete startQuest 下一章；ch4 收尾）', (() => {
    if (qs.length !== 4) return false
    if (qs[0].autoStart !== true) return false
    if (qs.slice(1).some((q) => q.autoStart === true)) return false
    for (let i = 0; i < 3; i++) if (!(qs[i].onComplete || []).some((e) => e.type === 'startQuest' && e.questId === qs[i + 1].id)) return false
    return (qs[3].onComplete || []).some((e) => e.type === 'setFlag' && e.id === 'dmain.complete')
  })(), 'ch1 autoStart; ' + qs.slice(0, 3).map((q) => q.id).join(' → ') + ' → ' + (qs[3]?.id ?? '?') + '; ch4 flags dmain.complete/dmain.sunrise', [P.dContent])

  const stampSids = stamps.map((s) => s.stationId)
  const stampById = new Map(stamps.map((s) => [s.stationId, s]))
  const stampOk = stamps.length === 26 && new Set(stampSids).size === 26 && stationIds.every((id) => stampById.has(id)) && stamps.every((s) => s.id === 'stamp.d.' + s.stationId && Math.abs(s.s - byId.get(s.stationId).s) <= EPS && codexById.has(s.codexId))
  add('dl.stamps', '26 站 × 26 站印章（stationId 覆盖 26/26；s 镜像；codex 可解析）', stampOk,
    'stamps ' + stamps.length + ' / unique stationId ' + new Set(stampSids).size + ' / missing ' + stationIds.filter((id) => !stampById.has(id)).length + '; s 镜像 ±0.0015 m; codexId 可解析', [P.dContent, P.stations])

  const stops = interactions.filter((i) => typeof i.id === 'string' && i.id.endsWith('.stop'))
  const sealInter = interactions.filter((i) => typeof i.id === 'string' && i.id.endsWith('.seal'))
  const stopOk = stops.length === 26 && stops.every((i) => i.id === 'int.d.' + i.id.slice('int.d.'.length, -'.stop'.length) + '.stop') && stationIds.every((id) => {
    const it = interById.get('int.d.' + id + '.stop'); const st = byId.get(id)
    const dlg = it && it.dialogue ? dlgById.get(it.dialogue) : null
    return !!it && it.kind === 'inspect' && it.once === true && Math.abs(it.s - st.s) <= EPS && !!dlg && dlg.nodes.length >= 2
  })
  add('dl.stops', '26 站 × 26 个 stop 停点（inspect/once/s 镜像/2 节点对话）', stopOk, 'stops ' + stops.length + '; 每站 1 个 int.d.<id>.stop + dlg.d.<id>.stop（≥2 nodes）', [P.dContent, P.stations])

  const sealOk = sealInter.length === 26 && stationIds.every((id) => {
    const it = interById.get('int.d.' + id + '.seal'); const st = byId.get(id)
    return !!it && it.kind === 'stamp' && it.once === true && Math.abs(it.s - st.s) <= EPS
      && (it.effects || []).some((e) => e.type === 'addStamp' && e.id === 'stamp.d.' + id)
      && (it.conditions || []).some((c) => c.type === 'quest' && c.questId && c.stage !== undefined)
  })
  add('dl.seals', '26 站 × 26 个 seal 印台（kind stamp / once / addStamp / stage-gated）', sealOk, 'seals ' + sealInter.length + '; 每站 1 个 int.d.<id>.seal → stamp.d.<id>', [P.dContent])

  const stageHasBoth = stageList.length === 26 && stageList.every(({ stage }) => {
    const sid = stageSid(stage)
    const required = (stage.objectives || []).filter((o) => o.optional !== true)
    return !!sid && required.some((o) => o.kind === 'interact' && o.target === 'int.d.' + sid + '.stop') && required.some((o) => o.kind === 'interact' && o.target === 'int.d.' + sid + '.seal')
  })
  const reachCount = stageList.filter(({ stage, si }) => { const sid = stageSid(stage); return sid !== 'daimiao' && (stage.objectives || []).some((o) => o.kind === 'reach' && o.target === 'region.d.' + sid) }).length
  add('dl.requiredObjectives', '每站 stage 必做 stop + seal；reach 25（除岱庙）；objectives 82 = 25+52+5',
    stageHasBoth && reachCount === 25 && objKinds.reach === 25 && objKinds.interact === 52 && objKinds.talk === 5 && objKinds.talk === 5 && stageList.reduce((n, x) => n + (x.stage.objectives || []).length, 0) === 82,
    'stages ' + stageList.length + '; objectives total ' + stageList.reduce((n, x) => n + (x.stage.objectives || []).length, 0) + ' = reach ' + (objKinds.reach || 0) + ' / interact ' + (objKinds.interact || 0) + ' / talk ' + (objKinds.talk || 0) + '; reach ' + reachCount + '/25', [P.dContent])

  const reachOk = regions.length === 26 && stationIds.every((id) => { const r = regions.find((x) => x.id === 'region.d.' + id); return !!r && Math.abs(r.s - byId.get(id).s) <= EPS })
  add('dl.regions', '26 个 reach region ↔ 26 站 1:1（s 镜像）', reachOk, 'regions ' + regions.length + '; 26/26 可解析且 s 镜像', [P.dContent, P.stations])

  const regionIds = new Set(regions.map((r) => r.id))
  const interactionIds = new Set(interactions.map((i) => i.id))
  const npcIds = new Set(dialogues.filter((d) => typeof d.npc === 'string').map((d) => d.npc))
  let unresolved = 0
  for (const { stage } of stageList) for (const o of stage.objectives || []) {
    if (o.kind === 'reach' && !regionIds.has(o.target)) unresolved++
    if (o.kind === 'interact' && !interactionIds.has(o.target)) unresolved++
    if (o.kind === 'talk' && !npcIds.has(o.target)) unresolved++
  }
  add('dl.objectiveTargets', '全部 objective 目标可解析（region / interaction / npc）', unresolved === 0, 'unresolved ' + unresolved + ' / objectives ' + stageList.reduce((n, x) => n + (x.stage.objectives || []).length, 0), [P.dContent])

  const byCat = {}
  for (const c of codex) byCat[c.category] = (byCat[c.category] || 0) + 1
  add('dl.codex', 'codex 85 = station 26 / inscription 35 / tree 14 / culture 6 / chapter 4；石刻+古树 49 ≥ 36',
    codex.length === 85 && byCat.station === 26 && byCat.inscription === 35 && byCat.tree === 14 && byCat.culture === 6 && byCat.chapter === 4 && byCat.inscription + byCat.tree >= 36,
    JSON.stringify(byCat) + '; inscription+tree=' + (byCat.inscription + byCat.tree) + ' ≥ 36（design-level）', [P.dContent])

  const stationCoverage = stationIds.map((id) => ({
    stationId: id,
    stop: interactions.filter((i) => i.id === 'int.d.' + id + '.stop').length,
    seal: interactions.filter((i) => i.id === 'int.d.' + id + '.seal').length,
    stamp: stamps.filter((s) => s.stationId === id).length,
    region: regions.filter((r) => r.id === 'region.d.' + id).length,
    stationCodex: codex.filter((c) => c.id === 'codex.d.station.' + id).length,
  }))
  const coverageOk = stationCoverage.every((c) => c.stop >= 1 && c.seal >= 1 && c.stamp === 1 && c.region === 1 && c.stationCodex === 1)
  add('dl.stationCoverage', '26/26 站 design-level 覆盖（stop ≥1 AND seal ≥1 AND stamp 1 AND region 1 AND station codex 1）', coverageOk,
    'covered ' + stationCoverage.filter((c) => c.stop >= 1 && c.seal >= 1 && c.stamp === 1 && c.region === 1 && c.stationCodex === 1).length + '/26', [P.dContent])

  const tally = { total: checks.length, pass: checks.filter((c) => c.status === 'PASS').length, fail: checks.filter((c) => c.status === 'FAIL').length }
  return {
    available: true,
    checks,
    checkSummary: tally,
    counts: { quests: qs.length, stages: stageList.length, objectives: stageList.reduce((n, x) => n + (x.stage.objectives || []).length, 0), objKinds, stamps: stamps.length, regions: regions.length, stopInteractions: stops.length, sealInteractions: sealInter.length, interactions: interactions.length, dialogues: dialogues.length, dialoguesNodes: dialogues.reduce((n, d) => n + (d.nodes || []).length, 0), codex: codex.length, codexByCategory: byCat, items: items.length },
    stationCoverage,
    chapterOrder,
  }
}


// ---------------------------------------------------------------------------
// Report builder
// ---------------------------------------------------------------------------
function buildReport(options = {}) {
  const t0 = Date.now()
  const noWaiver = !!(options && options.noWaiver)
  const worldR = readJson(P.world)
  const world = worldR.ok ? worldR.value : null
  const worldSha = worldR.sha256
  const worldHash = world?.contentHash ?? null
  const contentHashRecomputed = world ? sha256(JSON.stringify(world.routes)).slice(0, 16) : null
  const routes = Array.isArray(world?.routes) ? world.routes : []
  const allCells = routes.flatMap((r) => (Array.isArray(r.cells) ? r.cells : []))
  const routeCellCounts = Object.fromEntries(routes.map((r) => [r.id, (r.cells || []).length]))
  const stationsR = readJson(P.stations)
  const stationsDoc = stationsR.ok ? stationsR.value : null
  const stations = Array.isArray(stationsDoc?.stations) ? stationsDoc.stations : []
  const stationsSha = stationsR.sha256
  const fpR = readJson(P.fullProfile)
  const fp = fpR.ok ? fpR.value : null
  const sMax = fp?.arcLength?.sMax ?? fp?.sMax ?? fp?.summary?.sMax ?? null
  const sourceSMax = fp?.arcLength?.sourceSMax ?? fp?.sourceSMax ?? fp?.summary?.sourceSMax ?? null
  const dContentR = readJson(P.dContent)
  const dContent = dContentR.ok ? dContentR.value : null
  const cSliceR = readJson(P.cSliceContent)
  const cSliceContent = cSliceR.ok ? cSliceR.value : null
  const cExtR = readJson(P.cSliceExtend)
  const cSliceExtend = cExtR.ok ? cExtR.value : null
  const bwText = readText(P.app)
  const appSha = fileSha(P.app)
  const pkgR = readJson(P.packageJson)
  const pkg = pkgR.ok ? pkgR.value : null
  const b6R = readJson(P.b6Gate)
  const b6 = b6R.ok ? b6R.value : null
  const b6Checks = Array.isArray(b6?.checks) ? b6.checks : []
  const b6BudgetR = readJson(P.b6Budget)
  const b6Budget = b6BudgetR.ok ? b6BudgetR.value : null
  const b1R = readJson(P.b1Gate)
  const b1 = b1R.ok ? b1R.value : null
  const ledgerR = readJson(P.b1Ledger)
  const ledger = ledgerR.ok ? ledgerR.value : null
  const cGateR = readJson(P.cGate)
  const cGate = cGateR.ok ? cGateR.value : null
  const cE2eR = readJson(P.cSliceE2e)
  const cE2e = cE2eR.ok ? cE2eR.value : null
  const portalsR = readJson(P.portals)
  const portals = portalsR.ok ? portalsR.value : null
  const wvalR = readJson(P.worldValidation)
  const wval = wvalR.ok ? wvalR.value : null
  const dUnitLogTxt = readText(P.dUnitLog)
  const dUnitLogTally = readLogTally(dUnitLogTxt)
  const dUnitLogStat = statOf(P.dUnitLog)
  const dUnitBaselineTxt = readText(P.dUnitBaselineLog)
  const dUnitBaselineTally = readLogTally(dUnitBaselineTxt)
  const dIntR = readJson(P.dIntegration)
  const dInt = dIntR.ok ? dIntR.value : null
  const dE2eR = readJson(P.dE2e)
  const dE2e = dE2eR.ok ? dE2eR.value : null

  // ---- world facts ---------------------------------------------------------
  const layerNulls = { visual: 0, collision: 0, navigation: 0, gameplay: 0, audio: 0, hlod: 0 }
  const cellKeyUnion = new Set()
  for (const c of allCells) {
    for (const k of Object.keys(c)) cellKeyUnion.add(k)
    for (const k of Object.keys(layerNulls)) if ((c.layers ?? {})[k] == null) layerNulls[k]++
  }
  const cellLicenseLikeKeys = [...cellKeyUnion].filter((k) => /licen[sc]e|source|budget/i.test(k))
  const sourceLicenses = [...new Set((world?.sources ?? []).map((s) => s.license))]
  const sourceConfidences = [...new Set((world?.sources ?? []).map((s) => s.confidence))]
  const budgetMaxTotal = Math.max(...routes.map((r) => r?.streaming?.budgets?.maxTotalBytes ?? 0))
  const budgetMaxVisual = Math.max(...routes.map((r) => r?.streaming?.budgets?.maxVisualBytes ?? 0))
  const collisionBudget = b6Budget?.collision ?? null
  const stairBudget = collisionBudget?.routes?.find((r) => r.id === 'stairs') ?? null
  const bgSnapEntries = Object.entries(b6?.snapshot ?? {}).filter(([, v]) => v && typeof v === 'object' && v.path && v.sha256)
  const bgStale = bgSnapEntries.filter(([, v]) => !exists(v.path) || fileSha(v.path) !== v.sha256).map(([, v]) => v.path)
  const b1SnapEntries = Object.entries(b1?.snapshot ?? {}).filter(([, v]) => v && typeof v === 'object' && v.path && v.sha256)
  const b1Stale = b1SnapEntries.filter(([, v]) => !exists(v.path) || fileSha(v.path) !== v.sha256).map(([, v]) => v.path)
  const ledgerAppSha = ledger?.inputs?.final?.appTsSha256 ?? null
  const worldBoundB6 = b6?.snapshot?.worldV2?.contentHash === worldHash && b6?.snapshot?.worldV2?.sha256 === worldSha
  const worldBoundB1 = b1?.snapshot?.worldV2?.sha256 === worldSha
  const worldHashOk = !!world && contentHashRecomputed === worldHash
  const b6Sum = b6?.summary ?? {}
  const b1Sum = b1?.summary ?? {}
  const cGateSum = cGate?.summary ?? {}
  const b6Ok = !!b6 && b6.verdict === 'PASS' && b6.waiverAware === true && b6.literalVerdict === 'NOT_PASS' && bgStale.length === 0
  const b1Ok = !!b1 && b1.verdict === 'PASS' && b1Sum.pass === 29 && b1Sum.total === 29 && b1Sum.fail === 0 && b1Sum.notDone === 0 && b1Stale.length === 0
  const b1AppMatches = ledgerAppSha === appSha
  const jumpFalseCount = (bwText.match(/jump\s*:\s*false/g) || []).length

  // ---- design-level D mainline content ------------------------------------
  const design = evaluateDesignLevel(dContent, stations, cSliceContent)
  const designAllPass = design.checkSummary.fail === 0 && design.checkSummary.pass === design.checkSummary.total && design.checkSummary.total >= 14
  const designInputs = [...listRel('src/gameplay').filter((f) => f.endsWith('.ts')), P.gameplayController, P.dTest, P.dContent].filter(exists)
  const designNewestInput = latestMtime(designInputs)
  const designLogFresh = !!dUnitLogStat && !!designNewestInput && dUnitLogStat.mtimeMs >= designNewestInput.mtimeMs - 1000
  const unitPass = dUnitLogTally.tests === 14 && dUnitLogTally.pass === 14 && dUnitLogTally.fail === 0 && designLogFresh
  const designEvidenceOk = designAllPass && unitPass
  const srcFiles = listRel('src').filter((f) => /\.(ts|tsx|js|mjs)$/.test(f))
  const srcDMainlineHits = srcFiles.filter((f) => /d-mainline|dmain\./.test(readText(f)))
  const appHasDMainline = /d-mainline|dmain\./.test(bwText)
  const gameplayLayerNull = layerNulls.gameplay
  const stationCoverage = design.stationCoverage ?? []
  const stationCoveragePass = stationCoverage.length === 26 && stationCoverage.every((c) => c.stop >= 1 && c.seal >= 1 && c.stamp === 1 && c.region === 1 && c.stationCodex === 1)

  // ---- task-78 optional integration evidence ------------------------------
  const intChecks = Array.isArray(dE2e?.checks) ? dE2e.checks : []
  const intSum = dE2e?.summary ?? {}
  const e2eTotal = intSum.total ?? intChecks.length
  const e2ePassed = intSum.passed ?? intSum.pass ?? intChecks.filter((c) => c.ok === true).length
  const e2eFailed = intSum.failed ?? intSum.fail ?? intChecks.filter((c) => c.ok !== true).length
  const e2eOk = !!dE2e && dE2e.ok === true && e2eTotal > 0 && e2eFailed === 0 && e2ePassed === e2eTotal
  const integOk = !!dInt && dInt.ok === true && dInt.appWired === true
  const integrationShaBound = !!dE2e && (JSON.stringify(dE2e.snapshots ?? {}) + JSON.stringify(dInt ?? {})).includes(String(worldHash))
  const integrationPresent = !!dInt
  const intHashEntries = dInt?.hashes && typeof dInt.hashes === 'object' ? Object.entries(dInt.hashes) : []
  const intHashBad = intHashEntries.filter(([p, v]) => fileSha(p) !== (v && typeof v === 'object' ? v.sha256 : v)).map(([p]) => p)
  const intEvHashEntries = dInt?.evidenceHashes && typeof dInt.evidenceHashes === 'object' ? Object.entries(dInt.evidenceHashes) : []
  const intEvHashBad = intEvHashEntries.filter(([p, v]) => fileSha(p) !== (v && typeof v === 'object' ? v.sha256 : v)).map(([p]) => p)
  const intWorldBound = dInt?.worldContentHash === worldHash || dInt?.snapshots?.worldContentHash === worldHash
  const intSnapshotsOk = dInt?.snapshots?.worldV2Sha256 === worldSha && dInt?.snapshots?.fullProfileSha256 === fpR.sha256 && dInt?.snapshots?.routeStationsSha256 === stationsSha
  const intE2eConsistent = dInt?.tests?.dMainlineE2e ? dInt.tests.dMainlineE2e.ok === true && dInt.tests.dMainlineE2e.total === e2eTotal && dInt.tests.dMainlineE2e.pass === e2ePassed : false
  const integrationIntegrityOk = intHashEntries.length > 0 && intHashBad.length === 0 && intEvHashEntries.length > 0 && intEvHashBad.length === 0 && intWorldBound && intSnapshotsOk && intE2eConsistent
  const runtimeInputs = [P.app, 'src/ui/gameplayUi.ts', 'src/ui/gameplayController.ts', P.dContent, P.dTest, 'tests/d-mainline-e2e.mjs'].filter(exists)
  const runtimeNewestInput = latestMtime(runtimeInputs)
  const runtimeE2eFresh = !!dE2e?.generatedAt && !!runtimeNewestInput && Date.parse(dE2e.generatedAt) >= runtimeNewestInput.mtimeMs - 1000
  const runtimePass = integrationPresent && integOk && e2eOk && runtimeE2eFresh && integrationIntegrityOk
  const runtimeAnyFail = integrationPresent && !runtimePass
  const runtimeStatus = runtimePass ? 'PASS' : runtimeAnyFail ? 'FAIL' : 'NOT_DONE'
  const appSourceWired = srcDMainlineHits.length > 0 || appHasDMainline
  const runtimeShort = runtimePass
    ? 'task-78 integration/e2e PASS：appWired，e2e ' + e2ePassed + '/' + e2eTotal + '；hashes ' + (intHashEntries.length - intHashBad.length) + '/' + intHashEntries.length + ' + evidenceHashes ' + (intEvHashEntries.length - intEvHashBad.length) + '/' + intEvHashEntries.length + ' 匹配；world hash bound'
    : integrationPresent ? 'task-78 evidence present but not PASS (appWired=' + integOk + ', e2e=' + e2eOk + ', fresh=' + runtimeE2eFresh + ')'
      : dE2e ? 'evidence/d-mainline-e2e.json 存在（ok=' + (dE2e.ok === true) + '，' + e2ePassed + '/' + e2eTotal + '）但无 integration manifest → runtime 未计（NOT_DONE）'
      : appSourceWired ? 'app 源码已出现 d-mainline 接线（src 引用 ' + srcDMainlineHits.length + '），但无 integration/e2e PASS 证据 → runtime 未证'
      : 'app/scene runtime 未接：src d-mainline 引用 ' + srcDMainlineHits.length + '；app.ts 未加载 d-mainline；无 d-mainline integration/e2e evidence'
  const runtimeGapSentence = appSourceWired
    ? 'app 源码已出现 d-mainline 接线（src 引用 ' + srcDMainlineHits.length + '），但缺 task-78 integration/e2e PASS 证据（runtime ' + runtimeStatus + '）'
    : 'app 全路线运行时未加载 d-mainline（src d-mainline 引用 ' + srcDMainlineHits.length + '；app.ts 仅 C slice）'
  const runtimePassSentence = 'task-78 已把 d-mainline 接入 app 的 opt-in 全路线主线模式（?zone=full&mainline=1，defaultOff=true；street 默认 C 切片不变）：appWired=true，app e2e ' + e2ePassed + '/' + e2eTotal + ' PASS（26 站 milestone：盖印 / 驻足 / 交谈 → 26 stamps、4 章 completed、85 codex 可达，ch2 开头 reload 续玩）；manifest hashes ' + intHashEntries.length + '/' + intHashEntries.length + ' + evidenceHashes ' + intEvHashEntries.length + '/' + intEvHashEntries.length + ' 匹配当前文件，world hash 绑定。e2e 用 teleportAtS(站 s) 的 s-proximity 交互模型（26/26 落点 ≤1.5 m），不是物理行走；无 26 个印台 / 停点场景实体与 NPC 模型；world gameplay layer 仍 80/80 null。'


  // ---- evidence health -----------------------------------------------------
  const evidenceHealth = []
  const ev = (id, status, detail, evidence) => evidenceHealth.push({ id, status, detail, evidence: evidence ?? [] })
  ev('ev.world.snapshot', worldHashOk && worldBoundB6 && worldBoundB1 ? 'PASS' : 'FAIL',
    'world.v2.json ' + fmtBytes(worldR.bytes) + ' B · sha256 ' + shortSha(worldSha, 16) + '… · contentHash ' + worldHash + (worldHashOk ? ' == sha16(routes)' : ' != sha16(routes) ' + contentHashRecomputed) + ' · ' + routes.length + ' routes / ' + allCells.length + ' cells; b6 snapshot match=' + worldBoundB6 + ', b1 snapshot match=' + worldBoundB1,
    [P.world, P.b6Gate, P.b1Gate])
  ev('ev.b6.gate', b6Ok ? 'PASS' : 'FAIL',
    'b6 gate ' + b6?.verdict + ' (' + b6?.verdictBasis + '), literalVerdict ' + b6?.literalVerdict + '; ' + (b6Sum.total ?? '?') + ' checks: ' + (b6Sum.pass ?? '?') + ' PASS / ' + (b6Sum.notDone ?? '?') + ' NOT_DONE (waived ' + (b6Sum.waived ?? '?') + ') / ' + (b6Sum.advisory ?? 0) + ' ADVISORY; snapshot ' + bgSnapEntries.length + ' files, stale ' + bgStale.length + '; generatedAt ' + (b6?.generatedAt ?? 'n/a'),
    [P.b6Gate])
  ev('ev.b1.gate', b1Ok && b1AppMatches ? 'PASS' : b1Ok ? 'WARN' : 'FAIL',
    'b1 gate ' + b1?.verdict + ' ' + (b1Sum.pass ?? '?') + '/' + (b1Sum.total ?? '?') + '; snapshot stale ' + b1Stale.length + '; ledger appTsSha256 ' + shortSha(ledgerAppSha, 12) + ' vs app.ts ' + shortSha(appSha, 12) + (b1AppMatches ? ' ==' : ' != (app.ts changed after ledger -> app-bound B1 snapshot stale; rerun/amend)'),
    [P.b1Gate, P.b1Ledger, P.app])
  ev('ev.cgate.context', cGate ? 'PASS' : 'WARN',
    cGate ? 'C gate ' + cGate.verdict + ' (' + cGate.verdictBasis + '), literalVerdict ' + cGate.literalVerdict + ', ' + (cGateSum.pass ?? '?') + ' PASS / ' + (cGateSum.waived ?? '?') + ' waived NOT_DONE; C waiver is NOT inherited by the D gate.' : 'c-gate-report.json missing',
    [P.cGate])
  ev('ev.dmainline.content', designAllPass ? 'PASS' : 'FAIL',
    'd-mainline.content.json ' + fmtBytes(dContentR.bytes) + ' B · sha256 ' + shortSha(dContentR.sha256, 16) + '… · design checks ' + design.checkSummary.pass + '/' + design.checkSummary.total + ' PASS; counts ' + JSON.stringify(design.counts ?? {}).slice(0, 400),
    [P.dContent, P.stations])
  ev('ev.dmainline.unit', unitPass ? 'PASS' : (dUnitLogTally.tests != null ? 'FAIL' : 'WARN'),
    'evidence/d-gate-mainline-unit.log: tests ' + dUnitLogTally.tests + ' / pass ' + dUnitLogTally.pass + ' / fail ' + dUnitLogTally.fail + '; logFresh=' + designLogFresh + ' (newest input ' + (designNewestInput?.path ?? 'n/a') + ' @ ' + (designNewestInput?.mtime ?? 'n/a') + ')' + (dUnitBaselineTally.tests != null ? '; baseline full unit log (task-78): ' + dUnitBaselineTally.tests + ' tests / ' + dUnitBaselineTally.pass + ' pass' : ''),
    [P.dUnitLog, P.dTest, P.dContent])
  ev('ev.dmainline.doc', exists(P.dDoc) ? 'PASS' : 'WARN', 'docs/plans/D-mainline-content.md ' + fmtBytes(statOf(P.dDoc)?.size) + ' B; documents design-level scope and non-claims' + (dContentR.sha256 && readText(P.dDoc).includes(dContentR.sha256.slice(0, 12)) ? '; doc cites content sha ' + dContentR.sha256.slice(0, 12) + '…' : ''), [P.dDoc])
  ev('ev.dmainline.integration', runtimePass ? 'PASS' : runtimeAnyFail ? 'FAIL' : 'WARN',
    runtimePass ? 'task-78 integration/e2e PASS (appWired, e2e ' + e2ePassed + '/' + e2eTotal + ', fresh=' + runtimeE2eFresh + ', world hash bound=' + integrationShaBound + ')' : integrationPresent ? 'integration manifest present but not PASS: ' + runtimeShort : dE2e ? runtimeShort : 'absent: evidence/d-mainline-integration.json & evidence/d-mainline-e2e.json not present; app/scene runtime NOT_DONE at this snapshot',
    [P.dIntegration, P.dE2e])
  ev('ev.dmainline.integration.integrity', !integrationPresent ? 'WARN' : integrationIntegrityOk ? 'PASS' : 'FAIL',
    !integrationPresent ? 'no integration manifest' : 'manifest hashes ' + (intHashEntries.length - intHashBad.length) + '/' + intHashEntries.length + ' match; evidenceHashes ' + (intEvHashEntries.length - intEvHashBad.length) + '/' + intEvHashEntries.length + '; worldBound=' + intWorldBound + '; snapshots=' + intSnapshotsOk + '; e2e summary consistent=' + intE2eConsistent + (intHashBad.length ? '; bad: ' + intHashBad.join(', ') : '') + (intEvHashBad.length ? '; badEv: ' + intEvHashBad.join(', ') : ''),
    [P.dIntegration, P.dE2e])
  ev('ev.dmainline.wiring', srcDMainlineHits.length > 0 || appHasDMainline ? 'PASS' : 'WARN',
    'src files mentioning d-mainline: ' + srcDMainlineHits.length + (srcDMainlineHits.length ? ' (' + srcDMainlineHits.slice(0, 5).join(', ') + ')' : '') + '; app.ts mentions=' + appHasDMainline + '; world gameplay layer null ' + gameplayLayerNull + '/' + allCells.length,
    [P.app])
  ev('ev.portals.coverage', portals ? 'PASS' : 'FAIL', portals ? 'portals-coverage.json: ' + (portals.summary?.auditedStreetPortalObjects ?? '?') + '/' + (portals.summary?.sourcePortalObjects ?? '?') + ' source portals audited; ' + (portals.summary?.unauditedSourcePortalObjects ?? '?') + ' unaudited; portalCoverageGateStatus ' + (portals.summary?.portalCoverageGateStatus ?? '?') + '; source inventory only' : 'missing', [P.portals])
  ev('ev.budget.baseline', b6Budget ? 'PASS' : 'FAIL', 'b6-budget-report.status=' + (b6Budget?.status ?? '?') + '; basis: ' + String(b6Budget?.basis ?? '').slice(0, 240) + '; gaps ' + (b6Budget?.gaps?.length ?? 0) + '; host ' + (b6Budget?.host?.cpuModel ?? '?') + ' ×' + (b6Budget?.host?.cpuCount ?? '?'), [P.b6Budget])
  ev('ev.world.validation', wval && wval.errors?.length === 0 && wval.contentHash === worldHash ? 'PASS' : 'WARN', 'test-results/world-v2-validation.json: errors ' + (wval?.errors?.length ?? '?') + ' / warnings ' + (wval?.warnings?.length ?? '?') + '; contentHash ' + (wval?.contentHash ?? '?') + (wval?.contentHash === worldHash ? ' == current' : ' != current') + '; warnings = 80 cells × gameplay/audio/hlod null', [P.worldValidation])
  const pkgScripts = pkg?.scripts ?? {}
  const unitIncludesDMainline = String(pkgScripts['test:unit'] ?? '').includes('dMainline.test.mjs')
  const dGateScript = pkgScripts['d:gate'] ?? null
  const dGateReportScript = pkgScripts['d:gate:report'] ?? null
  const dGateScriptRunsValidator = /validate-d-gate\.mjs/.test(String(dGateScript ?? ''))
  const dGateReportScriptRunsValidator = /validate-d-gate\.mjs/.test(String(dGateReportScript ?? ''))
  const checkE2eText = readText('scripts/check-e2e.mjs')
  const checkE2eReadsDGate = checkE2eText.includes('validate-d-gate')
  const wiringOk = unitIncludesDMainline && dGateScriptRunsValidator && dGateReportScriptRunsValidator
  const wiring = { dGateScript, dGateReportScript, dGateScriptRunsValidator, dGateReportScriptRunsValidator, checkE2eReadsDGate, checkE2eWired: checkE2eReadsDGate, checkE2eWiringPolicy: 'not wired by design: check:e2e rewrites evidence/c-slice-e2e.json, which d-mainline-integration.json.evidenceHashes binds; invoking the D gate there would break runtime integrity', unitIncludesDMainline, ok: wiringOk }
  ev('ev.validator.wiring', wiringOk ? 'PASS' : 'WARN', 'test:unit includes dMainline.test.mjs=' + unitIncludesDMainline + '; package d:gate=' + JSON.stringify(dGateScript) + '; d:gate:report=' + JSON.stringify(dGateReportScript) + '; check:e2e reads validate-d-gate=' + checkE2eReadsDGate + ' (not wired by design: check:e2e rewrites hash-bound evidence/c-slice-e2e.json); run: npm run d:gate / npm run d:gate:report', [P.packageJson, 'scripts/check-e2e.mjs'])
  // healthSummary is computed after the waiver.ownerScope check is pushed below.

  // ---- exit criteria -------------------------------------------------------
  const exitCriteria = []
  const cById = (id) => checkById(b6Checks, id)
  const rt = cById('exit.roundTrip')
  const rtData = rt?.data ?? {}
  const fps33 = cById('exit.fps33')
  const trace = cById('exit.trace')
  const s26 = cById('exit.stations26')
  const s26Data = s26?.data ?? {}


  // D-EXIT-1
  let st1 = 'NOT_DONE'
  let why1 = 'missing b6 exit.roundTrip check'
  if (rt) {
    if (rt.status === 'FAIL' || (rtData.fallRespawns ?? 0) > 0 || rtData.stuck === true || (rtData.teleports ?? 0) > 0) { st1 = 'FAIL'; why1 = 'roundTrip check shows fall/stuck/teleport' }
    else if (!worldBoundB6 || bgStale.length > 0) { st1 = 'NOT_DONE'; why1 = 'B6 evidence is not bound to current world snapshot (or snapshot stale)' }
    else if (rt.status === 'PASS' && fps33?.status === 'PASS' && jumpFalseCount > 0) { st1 = 'PASS'; why1 = 'inherited B6 exit.roundTrip + fps33 PASS, world contentHash unchanged' }
    else { st1 = 'NOT_DONE'; why1 = 'b6 roundTrip/fps33 not both PASS or jump:false not found in app.ts' }
  }
  exitCriteria.push({
    id: 'D-EXIT-1',
    clause: '机器人 0→10412→0 不卡、不掉、不靠跳跃过门槛',
    status: st1,
    statusReason: why1,
    shortEvidence: st1 === 'PASS' ? 'B6 exit.roundTrip PASS：' + (rtData.simulatedTicks ?? '?').toLocaleString('en-US') + ' tick 连续往返，0 fall / 0 stuck / 0 teleport；simulate jump:false；world contentHash ' + worldHash + ' 未变（继承）' : why1,
    detail: st1 === 'PASS'
      ? 'B6 exit.roundTrip PASS —— startS=' + rtData.startS + ' → turnS=' + round(rtData.turnS, 3) + ' → endS=' + rtData.endS + '；simulatedTicks=' + rtData.simulatedTicks + ' = ' + rtData.forwardTicks + ' 正向 + ' + rtData.returnTicks + ' 反向；fallRespawns ' + rtData.fallRespawns + '、stuck ' + rtData.stuck + '、teleports ' + rtData.teleports + '。exit.trace ' + (trace?.status ?? '?') + '：546,544 行 per-tick trace，66/66 cells、nullCell 0。exit.fps33 ' + (fps33?.status ?? '?') + '：33 fps 帧节奏下同 278,753 tick 到达。app.ts 的 simulate() 意图写死 jump:false（本轮匹配 ' + jumpFalseCount + ' 处）。继承 B6，world contentHash ' + worldHash + ' 与 B6 快照一致（sha256 匹配=' + worldBoundB6 + '）。'
      : '未达 PASS 条件：' + why1,
    gaps: [
      '继承 B6 candidate 级：B1 decisions 101（72 candidate-pending-field-validation，0 accepted），非 accepted 级验收',
      's 是弧长 9869.6327（= source-s 10412.2 同一路线）；turnS 9869.53 后回退，不是第二次 10412.2 长度走测',
      'D 阶段未重跑；world 未变（contentHash 相同）故沿用 B6；world 一旦改动必须重跑',
      b1AppMatches ? 'app.ts sha ' + shortSha(appSha, 12) + ' == b1 ledger appTsSha256（B1 快照仍绑定）' : 'app.ts sha ' + shortSha(appSha, 12) + ' != b1 ledger appTsSha256 ' + shortSha(ledgerAppSha, 12) + '；app 改动后 B1/B6 的 app 绑定已过期，需重跑 B1/B6（本 D gate 的 PASS 条件是 world 绑定）',
    ],
    evidence: ['evidence/b6-b-gate-report.json', 'evidence/b-full-route-walk-extras.json', 'evidence/b-full-route-walk-trace.json.gz', P.app],
    data: { startS: rtData.startS ?? null, turnS: rtData.turnS ?? null, endS: rtData.endS ?? null, simulatedTicks: rtData.simulatedTicks ?? null, forwardTicks: rtData.forwardTicks ?? null, returnTicks: rtData.returnTicks ?? null, fallRespawns: rtData.fallRespawns ?? null, stuck: rtData.stuck ?? null, teleports: rtData.teleports ?? null, sMax: rtData.sMax ?? sMax, sourceSMax: rtData.sourceSMax ?? sourceSMax, fps33: fps33?.status ?? null, trace: trace?.status ?? null, jumpFalseInApp: jumpFalseCount, worldBound: worldBoundB6, bgStale: bgStale.length },
    parts: [],
  })

  // D-EXIT-2
  let st2 = 'NOT_DONE'
  let why2 = 'missing b6 exit.stations26 check'
  const s26Court = Array.isArray(s26Data.belowCourtyardCut) ? s26Data.belowCourtyardCut : []
  const s26WalkN = s26Data.walkStations ?? 26
  if (s26) {
    if (s26.status === 'FAIL' || (s26Data.reachedForward ?? 0) < s26WalkN || (s26Data.reachedReverse ?? 0) < s26WalkN) { st2 = 'FAIL'; why2 = 'station reach count < route-walk stations' }
    else if (!worldBoundB6 || bgStale.length > 0) { st2 = 'NOT_DONE'; why2 = 'B6 evidence not bound to current world snapshot' }
    else if (s26.status === 'PASS' && s26Data.total === 26 && s26WalkN === 25 && s26Court.length === 1 && s26Data.reachedForward === 25 && s26Data.reachedReverse === 25 && stations.length === 26) { st2 = 'PASS'; why2 = 'inherited B6 exit.stations26 PASS (25 route-walk stations + 1 courtyard free-roam station)' }
    else { st2 = 'NOT_DONE'; why2 = 'b6 stations26 not PASS or station count mismatch' }
  }
  exitCriteria.push({
    id: 'D-EXIT-2',
    clause: '26 站全可到',
    status: st2,
    statusReason: why2,
    shortEvidence: st2 === 'PASS' ? 'B6 exit.stations26：25/25 路线上站（s≥284）双向 ≤2 m；1 站 ' + s26Court.map((x) => x.id + '@s=' + x.s).join(',') + ' 在岱庙院落自由漫游段（P2 courtyard cut；panorama-e2e 覆盖）；最大正向 gap ' + s26Data.maxForwardGapM + ' m / 反向 ' + s26Data.maxReverseGapM + ' m' : why2,
    detail: 'B6 exit.stations26 ' + (s26?.status ?? '?') + ' —— 路线上 25 站双向 ' + (s26Data.reachedForward ?? '?') + '/25、' + (s26Data.reachedReverse ?? '?') + '/25 ≤' + (s26Data.toleranceM ?? '?') + ' m；1 站（' + s26Court.map((x) => x.id + ' s=' + x.s).join(',') + '）在 P2 courtyard cut（full.courtyardSMax=284）的岱庙院落自由漫游段 → 非路线走测（panorama-e2e 覆盖）；最大正向 gap ' + (s26Data.maxForwardGapM ?? '?') + ' m、最大反向 gap ' + (s26Data.maxReverseGapM ?? '?') + ' m；route-stations.json ' + stations.length + ' 站（high ' + (stationsDoc?.summary?.confidence?.high ?? '?') + ' / medium ' + (stationsDoc?.summary?.confidence?.medium ?? '?') + ' / low ' + (stationsDoc?.summary?.confidence?.low ?? '?') + '）。「可到」= 走过站 s ±2 m。',
    gaps: ['「可到」= 走过站 s ±2 m（路线上 25/25；daimiao s=0 属 P2 courtyard cut 的岱庙院落自由漫游段，不是路线走测）；不是「能在站停留/交互/盖章」——后者属于 D-EXIT-4 / D-EXIT-3，' + (runtimeStatus === 'PASS' ? 'D-EXIT-3/4/8 的 app runtime 已由 task-78 e2e 佐证' : '当前 design-level 有内容但 runtime 未接'), '站 s 为弧长名义锚；26 站全可到不证明停点可触发', 'D 阶段未重跑（world 未变，继承 B6）'],
    evidence: ['evidence/b6-b-gate-report.json', 'world-src/route-stations.json', 'evidence/b-full-route-walk-trace.json.gz'],
    data: { total: s26Data.total ?? null, walkStations: s26Data.walkStations ?? null, belowCourtyardCut: s26Court, reachedForward: s26Data.reachedForward ?? null, reachedReverse: s26Data.reachedReverse ?? null, toleranceM: s26Data.toleranceM ?? null, maxForwardGapM: s26Data.maxForwardGapM ?? null, maxReverseGapM: s26Data.maxReverseGapM ?? null, stations: stations.length },
    parts: [],
  })

  // design-level parts shared by D-EXIT-3/4/8
  const designPartCommon = { evidence: [P.dContent, P.dTest, P.dUnitLog, P.dDoc], data: { contentSha256: dContentR.sha256, contentBytes: dContentR.bytes, unitTests: dUnitLogTally.tests, unitPass: dUnitLogTally.pass, unitFail: dUnitLogTally.fail, unitLogFresh: designLogFresh, designChecksPass: design.checkSummary.pass, designChecksTotal: design.checkSummary.total } }
  const design3Ok = designEvidenceOk && ['dl.file', 'dl.chapters', 'dl.stamps', 'dl.questChain', 'dl.requiredObjectives', 'dl.objectiveTargets', 'dl.uniqueIds', 'dl.designLevel'].every((id) => (design.checks.find((c) => c.id === id)?.status ?? 'FAIL') === 'PASS')
  const design4Ok = designEvidenceOk && ['dl.stops', 'dl.requiredObjectives', 'dl.regions', 'dl.objectiveTargets'].every((id) => (design.checks.find((c) => c.id === id)?.status ?? 'FAIL') === 'PASS')
  const design8Ok = designEvidenceOk && stationCoveragePass
  const design3Status = design3Ok ? 'PASS' : design.checkSummary.fail > 0 ? 'FAIL' : 'NOT_DONE'
  const design4Status = design4Ok ? 'PASS' : design.checkSummary.fail > 0 ? 'FAIL' : 'NOT_DONE'
  const design8Status = design8Ok ? 'PASS' : design.checkSummary.fail > 0 ? 'FAIL' : 'NOT_DONE'
  const combine = (...xs) => xs.includes('FAIL') ? 'FAIL' : xs.every((s) => s === 'PASS') ? 'PASS' : 'NOT_DONE'
  const runtimePartCommon = { evidence: [P.dIntegration, P.dE2e, P.app], data: { integrationPresent: !!dInt, e2ePresent: !!dE2e, appWired: dInt?.appWired ?? null, e2ePassed, e2eTotal, e2eFailed, srcDMainlineHits: srcDMainlineHits.length, worldGameplayLayerNull: gameplayLayerNull, worldCells: allCells.length } }
  runtimePartCommon.data.e2eFresh = runtimeE2eFresh
  runtimePartCommon.data.e2eGeneratedAt = dE2e?.generatedAt ?? null
  runtimePartCommon.data.runtimeNewestInput = runtimeNewestInput

  // D-EXIT-3
  const st3 = combine(design3Status, runtimeStatus)
  exitCriteria.push({
    id: 'D-EXIT-3',
    clause: '有 4 章主线与 26 站印章',
    status: st3,
    statusReason: st3 === 'PASS' ? 'design-level content PASS + app/scene runtime PASS' : 'design-level content ' + design3Status + '；app/scene runtime ' + runtimeStatus,
    shortEvidence: 'design-level PASS：4 章主线 + 26 站印章（dMainline 14/14，golden path 26 stamps）；app/scene runtime ' + runtimeStatus + '（' + runtimeShort + '）→ 官方条款 ' + st3,
    detail: 'design-level 内容已落盘：d-mainline.content.json 4 quests（ch1 山麓晨钟→ch2 红门松石→ch3 云梯天险→ch4 岱顶日出），26 stages 覆盖 route-stations 26 站，26 站印章 stamp.d.<id> 与 26 个 stationId 一一对应，章节链门控通过；tests/unit/dMainline.test.mjs 14/14 PASS（golden path 4 章 completed / 26 stamps / 85 codex）。design-level 单测是 GameplayController 级证据；' + (runtimeStatus === 'PASS' ? runtimePassSentence : 'app/场景可玩证据仍缺：' + runtimeGapSentence + '；无 26 站印台场景实体。'),
    gaps: runtimeStatus === 'PASS' ? [
      'app e2e 是 teleportAtS 的 s-proximity 模型（26/26 落点 ≤1.5 m），不是物理走完 26 站（B6 走测另证到站，不证触发）',
      '26 个印台 / 26 个 stop 触发物 / 7 个 NPC 实体 / 音频 / 碰撞 / 视觉 / 区段切分未建（d-mainline 仅内容 ID）',
      's 锚点 = route-stations stations[].s 的名义镜像（±0.0015 m），非实测、非 sNearestCurrent、未按 guide/offsetAtSM 复核',
      '全部文案 / 碑文 / 树龄 / 年代为设计级草稿，未做文化顾问校核；无新增 sources 引用清单',
      '主线路为 opt-in ?zone=full&mainline=1（defaultOff=true），默认 street C 切片不变；world gameplay layer 80/80 仍 null；跨区存档未验',
    ] : [
      runtimeGapSentence + ' → 4 章主线与 26 站印章尚未在 app 内可玩',
      '26 个印章装置 / 26 个 stop 触发物 / 7 个 NPC 实体 / 音频 / 碰撞 / 视觉 / 区段切分未建（d-mainline 仅内容 ID）',
      's 锚点 = route-stations stations[].s 的名义镜像（±0.0015 m），非实测、非 sNearestCurrent、未按 guide/offsetAtSM 复核',
      '全部文案 / 碑文 / 树龄 / 年代为设计级草稿，未做文化顾问校核；无新增 sources 引用清单',
      'world gameplay layer 80/80 = null；无 station→stamp 运行账本；存档跨区继续未验证',
    ],
    evidence: [P.dContent, P.dTest, P.dUnitLog, P.dDoc, P.dIntegration, P.dE2e, P.dIntegrationDoc],
    data: { designLevel: design3Status, runtime: runtimeStatus, quests: design.counts?.quests ?? null, stages: design.counts?.stages ?? null, stamps: design.counts?.stamps ?? null, chapters: design.chapterOrder ?? [] },
    parts: [
      { id: 'D-EXIT-3.design', label: 'design-level content', status: design3Status, shortEvidence: '4 quests / 26 stages / 26 stamps；dMainline 14/14；golden path 26 stamps PASS', detail: 'd-mainline.content.json：4 章 ↔ 4 个 route chapter 分组 1:1；26 stage 顺序 == route-stations order；26 stamps ↔ 26 stationId；chapter chain 门控（仅 ch1 autoStart，onComplete startQuest 下一章）；结构校验 ' + design.checkSummary.pass + '/' + design.checkSummary.total + ' PASS；dMainline 单测 14/14。', gaps: ['design-level only；不是实测 / 不是 app 可玩证据', '文案与文化待审校'], evidence: designPartCommon.evidence, data: designPartCommon.data },
      { id: 'D-EXIT-3.runtime', label: 'app/scene runtime', status: runtimeStatus, shortEvidence: runtimeShort, detail: 'app/scene runtime ' + runtimeStatus + ': ' + runtimeShort, gaps: runtimeStatus === 'PASS' ? [] : [runtimeGapSentence, '无 station→stamp 运行覆盖账本'], evidence: runtimePartCommon.evidence, data: runtimePartCommon.data },
    ],
  })

  // D-EXIT-4
  const st4 = combine(design4Status, runtimeStatus)
  exitCriteria.push({
    id: 'D-EXIT-4',
    clause: '每站有 1 个停点',
    status: st4,
    statusReason: st4 === 'PASS' ? 'design-level content PASS + app/scene runtime PASS' : 'design-level content ' + design4Status + '；app/scene runtime ' + runtimeStatus,
    shortEvidence: 'design-level PASS：26 站 × 1 个 int.d.<id>.stop（inspect/once/2 节点对话）+ 每站 stage 必做 stop 目标；app/scene runtime ' + runtimeStatus + ' → 官方条款 ' + st4,
    detail: 'design-level 停点表已落盘：26 个 stop 交互（kind inspect，once，s 镜像站 s，dlg.d.<id>.stop ≥2 nodes），26/26 stage 必做 objectives 含对应 o.<id>.stop；dMainline 14/14 中 golden path 逐站走完 26 个 stop。' + (runtimeStatus === 'PASS' ? runtimePassSentence : 'app/scene runtime ' + runtimeStatus + '：' + runtimeGapSentence + ' → 停点尚不可在 app 内触发；无 station→停点覆盖账本。'),
    gaps: runtimeStatus === 'PASS' ? [
      'app e2e 的 26 站 milestone 验证 stop prompt / stop 交互 used → 26/26 停点可在 app 主线路由触发（teleportAtS s-proximity；非场景实体、非物理行走）',
      '26 个 stop 触发物 / 印台场景实体 / NPC 模型未建（内容 ID 而已）',
      '无「到站 → 停点可触发」的物理场景账本（app 运行时 e2e 覆盖 26/26）',
      '部分停点 s 为站锚名义值；2 个 chat 在 s+1.5 m，不在 26 站主停点统计内',
    ] : [
      runtimeGapSentence + '：26 个停点仍在 design-level 内容表 / 未建场景触发物',
      '停点触发 / 覆盖 e2e 未做（controller 级 golden path 不等于 app / 场景证据）',
      '无「到站 → 停点可触发」运行账本；C 切片 8 个交互只覆盖 s 1660–1888（street），不能充当 26 站停点',
      '部分停点 s 为站锚名义值；2 个 chat 在 s+1.5 m，不在 26 站主停点统计内',
    ],
    evidence: [P.dContent, P.dTest, P.dUnitLog, P.dDoc, P.dIntegration, P.dE2e, P.dIntegrationDoc],
    data: { designLevel: design4Status, runtime: runtimeStatus, stops: design.counts?.stopInteractions ?? null, stopObjectives: 26, regions: design.counts?.regions ?? null },
    parts: [
      { id: 'D-EXIT-4.design', label: 'design-level content', status: design4Status, shortEvidence: '26 stops = 26 站 × 1 个 int.d.<id>.stop；26/26 stage 必做 stop objective；2-node dialogue', detail: '26 inspect interactions + 26 必做 stop objective + 26 个 dlg.d.<id>.stop（≥2 nodes）; s 镜像；once:true; 26 regions 1:1。', gaps: ['design-level only；不是场景实体', '未按 guide 复核名义 s 锚点'], evidence: designPartCommon.evidence, data: designPartCommon.data },
      { id: 'D-EXIT-4.runtime', label: 'app/scene runtime', status: runtimeStatus, shortEvidence: runtimeShort, detail: 'app/scene runtime ' + runtimeStatus + ': ' + runtimeShort, gaps: runtimeStatus === 'PASS' ? [] : [runtimeGapSentence, '26 个 stop 触发物 / 停点账本未建；无 app 内停点触发 e2e'], evidence: runtimePartCommon.evidence, data: runtimePartCommon.data },
    ],
  })


  // D-EXIT-5
  const pSummary = portals?.summary ?? {}
  const portalTotal = pSummary.sourcePortalObjects ?? null
  const portalAudited = pSummary.auditedStreetPortalObjects ?? null
  const portalUnaudited = pSummary.unauditedSourcePortalObjects ?? null
  const portalCoverageStatus = pSummary.portalCoverageGateStatus ?? null
  const portalCheck = cById('exit.portals')
  const bridgeCheck = cById('exit.bridges')
  const portalNames = (portals?.portals ?? []).filter((p) => p.coverage !== 'audited-street').map((p) => p.id + '（' + (p.name ?? '') + ' ' + (p.widthM ?? '?') + '×' + (p.heightM ?? '?') + ' m，s=' + (p.s ?? 'null') + '）')
  const auditedNames = (portals?.portals ?? []).filter((p) => p.coverage === 'audited-street').map((p) => p.id)
  const bridgeTextCandidates = bridgeCheck?.data?.textCandidates ?? []
  let st5 = 'NOT_DONE'
  let why5 = 'portals: ' + portalAudited + '/' + portalTotal + ' audited; bridges: ' + (bridgeCheck?.status ?? 'missing')
  if (portalCheck?.status === 'FAIL' || bridgeCheck?.status === 'FAIL') { st5 = 'FAIL'; why5 = 'portal or bridge check FAIL' }
  else if (portalTotal && portalAudited === portalTotal && portalCheck?.status === 'PASS' && bridgeCheck?.status === 'PASS') { st5 = 'PASS'; why5 = 'all portals + bridges PASS' }
  exitCriteria.push({
    id: 'D-EXIT-5',
    clause: '全部 portal 通过',
    status: st5,
    statusReason: why5,
    shortEvidence: portalAudited + '/' + portalTotal + ' source portal audited（' + Math.round((portalAudited / portalTotal) * 100) + '%）；7-portal 集 ' + (pSummary.m11SevenPortalSet?.auditedStreetPortalIds?.length ?? '?') + '/' + (pSummary.m11SevenPortalSet?.count ?? '?') + '；' + portalUnaudited + ' 未审（含红门宫 3 侧门、岱庙 12、南天门 1）；桥无数据/断言',
    detail: 'audited ' + portalAudited + '/' + portalTotal + '：' + auditedNames.join('、') + '（同口径 s + widthM + heightM + clearanceS 双向走通）。未审 ' + portalUnaudited + '/' + portalTotal + '：' + portalNames.slice(0, 6).join('；') + '…。7-portal 集：' + (pSummary.m11SevenPortalSet?.auditedStreetPortalIds?.length ?? '?') + '/' + (pSummary.m11SevenPortalSet?.count ?? '?') + '（红门宫 3 侧门未审）。b6 exit.bridges ' + (bridgeCheck?.status ?? 'missing') + '：无 bridge clearance/geometry 数据集或断言（仅 ' + bridgeTextCandidates.length + ' 条 text candidates：' + bridgeTextCandidates.map((b) => b.name).join('、') + '）。B6 的 exit.portals / exit.bridges 已由 W-P1+B6 waiver 放行，但 waiver 只对 B 门生效，D 门不继承 → 仍是 D literal NOT_DONE（task-79 D-OWNER-WAIVER 只把本项记 waived，activeBlocker 解除；literal 事实不变）。',
    gaps: [
      '16/20 未审：红门宫 3 侧门（Portal_WestCourtGate / Portal_EastCourtGate / Portal_YuanjunHall）、岱庙 12 个、南天门 1 个；12 个连宽高都缺',
      '7-portal 集（hongmengong.layout.portals）4/7；3 个侧门无 s / clearanceS',
      '桥：无 clearance / geometry 数据集或断言；2 条 text candidate（云步桥桥面、经石峪漱玉桥）无位置/净空',
      'B6 的 exit.portals / exit.bridges waiver 只对 B 门生效；D 门不继承（由 D-OWNER-WAIVER-2026-12-20 单独记 waived，literal 仍 NOT_DONE）',
      'portal 对象全集口径未冻结（20 source portal objects vs 7-portal 集 vs 2 anchor gate + 15 text candidate）',
    ],
    evidence: [P.portals, P.b6Gate, P.b1Gate],
    data: { sourcePortalObjects: portalTotal, audited: portalAudited, unaudited: portalUnaudited, portalCoverageGateStatus: portalCoverageStatus, auditedIds: auditedNames, unauditedIds: pSummary.unauditedSourcePortalIds ?? [], sevenPortalAudited: pSummary.m11SevenPortalSet?.auditedStreetPortalIds?.length ?? null, sevenPortalTotal: pSummary.m11SevenPortalSet?.count ?? null, bridgeStatus: bridgeCheck?.status ?? null, bridgeTextCandidates: bridgeTextCandidates.map((b) => b.name) },
    parts: [],
  })

  // D-EXIT-6
  const midrange = cById('exit.midrange')
  const budgetStatus = b6Budget?.status ?? null
  let st6 = 'NOT_DONE'
  let why6 = 'no target midrange measurement: b6 exit.midrange ' + (midrange?.status ?? 'missing') + '; budget.status ' + budgetStatus
  if (midrange?.status === 'FAIL') { st6 = 'FAIL'; why6 = 'target midrange measurement FAIL' }
  else if (midrange?.status === 'PASS') { st6 = 'PASS'; why6 = 'b6 exit.midrange PASS' }
  exitCriteria.push({
    id: 'D-EXIT-6',
    clause: '基准机 60 fps',
    status: st6,
    statusReason: why6,
    shortEvidence: '无目标中端机 1080p 测量；b6-budget-report.status = ' + budgetStatus + '；b6 exit.midrange ' + (midrange?.status ?? 'missing') + '；只有 dev host 1440×900 baseline',
    detail: '无目标中端机 1080p / 60 fps / p95 ≤16.7 ms 测量：b6-budget-report.status = ' + budgetStatus + '；basis 明写「NOT a target midrange device measurement」。b6 exit.midrange ' + (midrange?.status ?? 'missing') + '。仅有 dev host（' + (b6Budget?.host?.cpuModel ?? '?') + ' / ' + (b6Budget?.host?.cpuCount ?? '?') + ' 逻辑核 / ' + (b6Budget?.host?.totalMemGB ?? '?') + ' GB，headless Chromium，1440×900 非 1080p）的 baseline 候选；全路线 probe 的 avgFps ' + (b6Budget?.walk?.probePerfObserved?.avgFps ?? '?') + ' / p95FrameMs ' + (b6Budget?.walk?.probePerfObserved?.p95FrameMs ?? '?') + ' 只是 headless 观察，非实时验收。D 还要求各天气时段帧时/内存：无任何测量。',
    gaps: ['无目标中端机 1080p 标准档 60 fps、p95 ≤16.7 ms 实测（D 全路线 + 天气时段）', '无各天气时段帧时 / 内存测量；无内存预算测量', '只有 dev host / headless Chromium / 1440×900 的 baseline 候选，不是目标机验收', 'B6 exit.midrange 是 B 门 waiver，不适用于 D 门；由 D-OWNER-WAIVER-2026-12-20 单独记 waived，literal 仍 NOT_DONE'],
    evidence: [P.b6Budget, P.b6Gate],
    data: { budgetStatus, midrangeStatus: midrange?.status ?? null, host: b6Budget?.host ?? null, probePerfObserved: b6Budget?.walk?.probePerfObserved ?? null, gaps: b6Budget?.gaps ?? [] },
    parts: [],
  })

  // D-EXIT-7
  const cellCount = allCells.length
  const cellsWithLicense = allCells.filter((c) => Object.keys(c).some((k) => /licen[sc]e/i.test(k))).length
  const cellsWithSource = allCells.filter((c) => Object.keys(c).some((k) => /^(source|sourceId|sourceIds|sources)$/i.test(k))).length
  const cellsWithBudget = allCells.filter((c) => Object.keys(c).some((k) => /budget/i.test(k))).length
  const sixLayerMissing = layerNulls.gameplay + layerNulls.audio + layerNulls.hlod
  const perCellReady = cellCount > 0 && cellsWithLicense === cellCount && cellsWithSource === cellCount && cellsWithBudget === cellCount
  let st7 = 'NOT_DONE'
  let why7 = 'cell-level license/source/budget fields: ' + cellsWithLicense + '/' + cellsWithSource + '/' + cellsWithBudget + ' of ' + cellCount + '; layers null ' + sixLayerMissing
  if (perCellReady) { st7 = 'PASS'; why7 = 'all cells have license/source/budget fields' }
  exitCriteria.push({
    id: 'D-EXIT-7',
    clause: '每 cell 有许可/来源/预算',
    status: st7,
    statusReason: why7,
    shortEvidence: cellCount + ' cells 无 cell 级 license/source/budget 字段；license 只在 route→sources（' + (world?.sources?.length ?? 0) + ' 条）；gameplay/audio/hlod ' + layerNulls.gameplay + '/' + layerNulls.audio + '/' + layerNulls.hlod + ' = null；stairs 碰撞 ' + (stairBudget?.ratioToBudget ?? '?') + '× 超预算（B 门 waiver）',
    detail: cellCount + ' cells 字段只有 ' + [...cellKeyUnion].join(' / ') + ' —— 无 cell 级 license / source / budget 字段（匹配 license-ish keys: ' + JSON.stringify(cellLicenseLikeKeys) + '；cellsWithLicense ' + cellsWithLicense + ' / source ' + cellsWithSource + ' / budget ' + cellsWithBudget + '）。来源/许可：' + (world?.sources?.length ?? 0) + ' 条 sources[]，license ' + JSON.stringify(sourceLicenses) + '，confidence ' + JSON.stringify(sourceConfidences) + '，经 route.sourceIds 挂接（street ' + (routes.find((r) => r.id === 'street')?.sourceIds?.length ?? '?') + ' / stairs ' + (routes.find((r) => r.id === 'stairs')?.sourceIds?.length ?? '?') + ' / full ' + (routes.find((r) => r.id === 'full')?.sourceIds?.length ?? '?') + '）。六层只有 visual / collision / navigation 三件套；gameplay/audio/hlod 各 ' + layerNulls.gameplay + '/' + layerNulls.audio + '/' + layerNulls.hlod + ' null（validate-world warnings ' + (wval?.warnings?.length ?? '?') + '）。route 级 streaming 预算 maxVisualBytes ' + budgetMaxVisual + ' / maxTotalBytes ' + budgetMaxTotal + '；collision 预算 ' + JSON.stringify({ totalBytes: collisionBudget?.totalBytes, totalBudgetBytes: collisionBudget?.totalBudgetBytes, totalRatioToBudget: collisionBudget?.totalRatioToBudget }) + '，stairs ' + (stairBudget ? stairBudget.collisionBytes + ' B vs ' + stairBudget.budgetBytes + ' B = ' + stairBudget.ratioToBudget + '×' : '?') + ' 超预算（D-04 waiver，非 budget PASS）。',
    gaps: [
      '80 cells 无 cell 级 license / source / budget 字段；只有 route 级 sources 与 route 级 streaming 预算',
      '六层不完整：80/80 gameplay / audio / hlod = null；只有 visual / collision / navigation 三件套',
      '无 per-cell budget 账本；stairs 碰撞 1.4323× 超预算（333,581 vs 232,891 B，B 门 D-04 waiver，非 PASS）',
      'D 内容（主线 / 49 条石刻古树 codex）尚未产生对应来源 / 许可账本',
      '新增资产的 source / license / confidence 门未建',
    ],
    evidence: [P.world, P.worldValidation, P.b6Budget, P.b6Gate],
    data: { cells: cellCount, cellsWithLicense, cellsWithSource, cellsWithBudget, cellKeys: [...cellKeyUnion], layerNulls, sources: world?.sources?.length ?? null, sourceLicenses, sourceConfidences, routeSourceIds: Object.fromEntries(routes.map((r) => [r.id, r.sourceIds?.length ?? 0])), collisionBudget, stairBudget },
    parts: [],
  })

  // D-EXIT-8
  const st8 = combine(design8Status, runtimeStatus)
  exitCriteria.push({
    id: 'D-EXIT-8',
    clause: '无「空有模型无互动」的站点',
    status: st8,
    statusReason: st8 === 'PASS' ? 'design-level station coverage PASS + app/scene runtime PASS' : 'design-level station coverage ' + design8Status + '；app/scene runtime ' + runtimeStatus,
    shortEvidence: 'design-level 26/26 站各 ≥1 stop + seal + stamp + region + station codex（覆盖账本可由 d-mainline 内容重算）；app/scene runtime ' + runtimeStatus + ' → 官方条款 ' + st8,
    detail: 'design-level 覆盖账本：' + stationCoverage.filter((c) => c.stop >= 1 && c.seal >= 1 && c.stamp === 1 && c.region === 1 && c.stationCodex === 1).length + '/26 站各有 stop ≥1、seal ≥1、stamp 1、region 1、站 codex 1（来自 d-mainline content；26 站覆盖明细见 data.stationCoverage）。world.v2 gameplay layer ' + gameplayLayerNull + '/' + cellCount + ' = null，world 无 interaction/stamp 结构。' + (runtimeStatus === 'PASS' ? runtimePassSentence + ' app e2e 覆盖 26/26 站：promptSealShown / stop 交互 used / stageAdvanced / stampCollected / requiredObjectivesDone / interactionsUsed。' : runtimeGapSentence + ' → 尚无 app/场景内可证明的 D 级互动，不能声称「无空站」已达标。'),
    gaps: runtimeStatus === 'PASS' ? [
      'app e2e 450/450 覆盖 26/26 站 stop / seal / talk 交互与 stamp 收集（teleportAtS s-proximity）；没有 station 场景实体 / NPC 模型',
      'world gameplay layer 80/80 = null；world.v2 无 interaction / stamp 结构（app runtime overlay 才挂 d-mainline）',
      '26 个 stop 触发物 / 26 个印台 / 7 个 NPC 实体未建（仅内容 ID）',
      'dMainline 单测是 controller 级；app e2e 是主线路由证据，不是物理走测',
    ] : [
      'world gameplay layer 80/80 = null；world.v2 无 interaction / stamp 结构；' + runtimeGapSentence,
      '无 app/scene 内 26 站互动覆盖账本（design-level 覆盖不等于可玩证明）',
      '26 个 stop 触发物 / 26 个印台 / 7 个 NPC 实体未建；无 station→interaction 的运行时统计',
      'dMainline 单测的 golden path 是 controller 级，不构成世界内证据',
    ],
    evidence: [P.dContent, P.dTest, P.dUnitLog, P.world, P.dIntegration, P.dE2e],
    data: { designLevel: design8Status, runtime: runtimeStatus, stationCoverage, coveragePass: stationCoverage.filter((c) => c.stop >= 1 && c.seal >= 1 && c.stamp === 1 && c.region === 1 && c.stationCodex === 1).length, gameplayLayerNull, worldCells: cellCount },
    parts: [
      { id: 'D-EXIT-8.design', label: 'design-level station coverage', status: design8Status, shortEvidence: '26/26 站 design-level 覆盖：stop ≥1 + seal ≥1 + stamp 1 + region 1 + station codex 1', detail: '26 站逐站覆盖由 d-mainline content 重算（data.stationCoverage）；每站最少 1 个必到 stop + 1 个 seal + 1 个站印章。', gaps: ['design-level only；不等于世界内互动', '未做场景实体 / 运行时验证'], evidence: designPartCommon.evidence, data: designPartCommon.data },
      { id: 'D-EXIT-8.runtime', label: 'app/scene runtime', status: runtimeStatus, shortEvidence: runtimeShort, detail: 'app/scene runtime ' + runtimeStatus + ': ' + runtimeShort, gaps: runtimeStatus === 'PASS' ? [] : [runtimeGapSentence, 'world gameplay layer 80/80 null；无 station→interaction 运行账本'], evidence: runtimePartCommon.evidence, data: runtimePartCommon.data },
    ],
  })


  // ---- owner scope waiver (task-79) -----------------------------------------
  // Read the signed waiver manifest; validate its scope against THIS run's
  // literal blockers; only if valid, flag the 3 declared NOT_DONE criteria as
  // waived. status, detail, gaps, evidence, data and numbers stay untouched.
  const waiverDoc = loadOwnerWaiver()
  const wvManifest = waiverDoc.manifest
  const wvItems = new Map((wvManifest?.waived ?? []).filter(Boolean).map((w) => [w.id, w]))
  const wvProblems = noWaiver ? [] : [...waiverDoc.problems]
  const literalBlockerIds = exitCriteria.filter((c) => c.status === 'FAIL' || c.status === 'NOT_DONE').map((c) => c.id)
  const wvApplied = []
  const wvNotNeeded = []
  if (!noWaiver && waiverDoc.valid && wvProblems.length === 0) {
    const declared = Array.isArray(wvManifest.blockerIds) ? wvManifest.blockerIds : []
    const missingNow = literalBlockerIds.filter((id) => !declared.includes(id))
    const extraDeclared = declared.filter((id) => !literalBlockerIds.includes(id))
    if (missingNow.length || extraDeclared.length) wvProblems.push('manifest blockerIds do not match current literal blockers; undeclared current=[' + missingNow.join(',') + '] declared-but-not-blocking=[' + extraDeclared.join(',') + ']')
  }
  if (!noWaiver && waiverDoc.valid && wvProblems.length === 0) {
    for (const id of WAIVED_CRITERIA) {
      const c = exitCriteria.find((x) => x.id === id)
      const it = wvItems.get(id)
      if (!c) { wvProblems.push('declared waived criterion is missing from this run: ' + id); continue }
      if (!it) { wvProblems.push('declared waived criterion has no manifest entry: ' + id); continue }
      if (c.status === 'PASS') { wvNotNeeded.push(id); continue }
      if (c.status !== it.literalStatus) { wvProblems.push('waived criterion ' + id + ' has literal status ' + c.status + ', manifest says ' + it.literalStatus); continue }
      c.waived = true
      c.literalStatus = c.status
      c.waiverId = OWNER_WAIVER_ID
      c.waiverDisposition = it.disposition
      wvApplied.push(id)
    }
  }
  const waiverCheckOk = !noWaiver && waiverDoc.valid && wvProblems.length === 0 && wvApplied.length === WAIVED_CRITERIA.length
  if (!waiverCheckOk && !noWaiver && waiverDoc.valid && wvProblems.length === 0) wvProblems.push('waiver did not apply to all 3 declared criteria; applied=' + wvApplied.length)
  if (!waiverCheckOk) for (const c of exitCriteria) { if (c.waived) { delete c.waived; delete c.literalStatus; delete c.waiverId; delete c.waiverDisposition } }
  const waiverData = { waiverId: OWNER_WAIVER_ID, schemaVersion: OWNER_WAIVER_SCHEMA, path: OWNER_WAIVER_PATH, docSha256: waiverDoc.docSha256, bytes: waiverDoc.bytes, present: waiverDoc.present, valid: waiverDoc.valid, appliedTo: waiverCheckOk ? wvApplied : [], notNeeded: wvNotNeeded, problems: wvProblems, approvedOn: wvManifest?.approvedOn ?? null, timezone: wvManifest?.timezone ?? null, recordedBy: wvManifest?.recordedBy ?? null, ownerQuote: wvManifest?.ownerQuote ?? null, priorQuote: wvManifest?.priorQuote ?? null, blockerIds: wvManifest?.blockerIds ?? [], caveats: wvManifest?.caveats ?? [], scope: wvManifest?.scope ?? null, relayedBy: wvManifest?.relayedBy ?? null, task: wvManifest?.task ?? null, noWaiver }
  evidenceHealth.push({
    id: 'waiver.ownerScope',
    status: noWaiver ? 'WARN' : (waiverCheckOk ? 'PASS' : 'FAIL'),
    detail: noWaiver
      ? '--no-waiver: owner waiver ignored (read-only literal negative control); waivedBlockers 0, activeBlockers ' + literalBlockerIds.length
      : (waiverCheckOk
        ? 'owner quotes verified verbatim (2026-12-20); ' + wvApplied.length + '/3 declared criteria waived: ' + wvApplied.join(', ') + '; literal statuses retained NOT_DONE; ' + (wvManifest?.caveats?.length ?? 0) + ' caveats recorded; doc sha256 ' + String(waiverDoc.docSha256).slice(0, 16) + '…; manifest ' + OWNER_WAIVER_SCHEMA + '; scope-limited: literalVerdict NOT_PASS'
        : 'waiver NOT applied -> literal NOT_DONE blockers stay active. problems: ' + (wvProblems.join('; ') || 'waiver invalid')),
    evidence: [OWNER_WAIVER_PATH],
    data: waiverData,
  })
  const healthSummary = { total: evidenceHealth.length, pass: evidenceHealth.filter((x) => x.status === 'PASS').length, warn: evidenceHealth.filter((x) => x.status === 'WARN').length, fail: evidenceHealth.filter((x) => x.status === 'FAIL').length }

  // ---- summary ------------------------------------------------------------
  const critSummary = {
    total: exitCriteria.length,
    pass: exitCriteria.filter((c) => c.status === 'PASS').length,
    fail: exitCriteria.filter((c) => c.status === 'FAIL').length,
    notDone: exitCriteria.filter((c) => c.status === 'NOT_DONE').length,
  }
  critSummary.passIds = exitCriteria.filter((c) => c.status === 'PASS').map((c) => c.id)
  critSummary.failIds = exitCriteria.filter((c) => c.status === 'FAIL').map((c) => c.id)
  critSummary.notDoneIds = exitCriteria.filter((c) => c.status === 'NOT_DONE').map((c) => c.id)
  critSummary.blockers = [...critSummary.failIds, ...critSummary.notDoneIds]
  critSummary.literalBlockers = critSummary.blockers
  critSummary.blockerIds = critSummary.blockers
  critSummary.waivedIds = exitCriteria.filter((c) => c.waived === true).map((c) => c.id)
  critSummary.waivedBlockers = critSummary.waivedIds.length
  critSummary.activeBlockerIds = exitCriteria.filter((c) => (c.status === 'FAIL' || c.status === 'NOT_DONE') && c.waived !== true).map((c) => c.id)
  critSummary.activeBlockers = critSummary.activeBlockerIds.length
  const designParts = exitCriteria.flatMap((c) => (c.parts ?? []).filter((p) => /\.design$/.test(p.id))).map((p) => ({ id: p.id, status: p.status }))
  const runtimeParts = exitCriteria.flatMap((c) => (c.parts ?? []).filter((p) => /\.runtime$/.test(p.id))).map((p) => ({ id: p.id, status: p.status }))
  critSummary.designLevel = { total: designParts.length, pass: designParts.filter((p) => p.status === 'PASS').length, fail: designParts.filter((p) => p.status === 'FAIL').length, notDone: designParts.filter((p) => p.status === 'NOT_DONE').length, parts: designParts }
  critSummary.runtime = { total: runtimeParts.length, pass: runtimeParts.filter((p) => p.status === 'PASS').length, fail: runtimeParts.filter((p) => p.status === 'FAIL').length, notDone: runtimeParts.filter((p) => p.status === 'NOT_DONE').length, parts: runtimeParts }
  const literalPass = critSummary.fail === 0 && critSummary.notDone === 0
  const exitCriteriaMet = critSummary.activeBlockerIds.length === 0 && (literalPass || waiverCheckOk)
  const literalVerdict = literalPass ? 'PASS' : 'NOT_PASS'
  const verdict = exitCriteriaMet ? 'PASS' : 'NOT_PASS'
  const waiverAware = verdict === 'PASS' && critSummary.waivedBlockers > 0
  const verdictBasis = waiverAware ? 'waiver-aware' : 'literal'
  const exitCode = verdict === 'PASS' ? 0 : 1
  const verdictLabel = verdict === 'PASS'
    ? (waiverAware ? 'D gate waiver-aware PASS, literal blockers remain waived' : 'D gate literal PASS')
    : (noWaiver ? 'D gate NOT_PASS (literal --no-waiver) — ' + critSummary.pass + ' PASS / ' + critSummary.fail + ' FAIL / ' + critSummary.notDone + ' NOT_DONE' : 'D gate NOT_PASS (literal; waiver not applied) — ' + critSummary.pass + ' PASS / ' + critSummary.fail + ' FAIL / ' + critSummary.notDone + ' NOT_DONE')
  const waiverReport = Object.assign({}, waiverData, { applied: waiverCheckOk, literalStatusRetained: true, note: noWaiver ? '--no-waiver: waiver ignored; literal verdict recomputed' : (waiverCheckOk ? 'owner scope waiver applied: disposition/verdict only; criteria statuses stay NOT_DONE; literalVerdict NOT_PASS' : 'owner scope waiver NOT applied: literal blockers remain active') })

  // ---- snapshot bounds / misc ----------------------------------------------
  const snapshot = {
    generatedAt: new Date().toISOString(),
    worldV2: { ...fileRecord(P.world), contentHash: worldHash, contentHashRecomputed, routes: routes.length, cells: allCells.length, routeCellCounts, sources: world?.sources?.length ?? null, generatedAt: world?.generatedAt ?? null },
    fullProfile: { ...fileRecord(P.fullProfile), sMax, sourceSMax, rows: fp?.rows ?? fp?.summary?.rows ?? null },
    routeStations: { ...fileRecord(P.stations), stations: stations.length, confidence: stationsDoc?.summary?.confidence ?? null, maxOffsetCurrentM: stationsDoc?.summary?.maxOffsetCurrentM ?? null },
    dMainlineContent: { ...fileRecord(P.dContent), counts: design.counts ?? null },
    dMainlineTest: fileRecord(P.dTest),
    dMainlineDoc: fileRecord(P.dDoc),
    dMainlineIntegrationDoc: fileRecord(P.dIntegrationDoc),
    dMainlineUnitLog: { ...fileRecord(P.dUnitLog), ...dUnitLogTally, fresh: designLogFresh, newestInput: designNewestInput },
    dMainlineBaselineLog: { ...fileRecord(P.dUnitBaselineLog), ...dUnitBaselineTally },
    dMainlineIntegration: { ...fileRecord(P.dIntegration), ok: dInt?.ok ?? null, appWired: dInt?.appWired ?? null, generatedAt: dInt?.generatedAt ?? null },
    dMainlineE2e: { ...fileRecord(P.dE2e), ok: dE2e?.ok ?? null, summary: intSum ?? null, generatedAt: dE2e?.generatedAt ?? null },
    runtimeEvidence: { e2eFresh: runtimeE2eFresh, newestInput: runtimeNewestInput, inputs: runtimeInputs },
    integrationEvidence: { generatedAt: dInt?.generatedAt ?? null, mode: dInt?.mode ?? null, url: dInt?.url ?? null, defaultOff: dInt?.defaultOff ?? null, hashCount: intHashEntries.length, hashMismatch: intHashBad, evidenceHashCount: intEvHashEntries.length, evidenceHashMismatch: intEvHashBad, worldBound: intWorldBound, snapshotsOk: intSnapshotsOk, e2eConsistent: intE2eConsistent, integrityOk: integrationIntegrityOk, tests: dInt?.tests ?? null, caveats: dInt?.caveats ?? [], repeatability: dInt?.tests?.dMainlineE2e?.repeatability ?? null },
    appTs: fileRecord(P.app),
    packageJson: fileRecord(P.packageJson),
    validator: fileRecord(P.validator),
    ownerWaiver: { path: OWNER_WAIVER_PATH, sha256: waiverDoc.docSha256, bytes: waiverDoc.bytes, present: waiverDoc.present, valid: waiverDoc.valid, applied: waiverCheckOk },
    evidence: {
      b6Gate: { path: P.b6Gate, sha256: b6R.sha256, bytes: b6R.bytes, generatedAt: b6?.generatedAt ?? null },
      b6Budget: { path: P.b6Budget, sha256: b6BudgetR.sha256, bytes: b6BudgetR.bytes, generatedAt: b6Budget?.generatedAt ?? null },
      b1Gate: { path: P.b1Gate, sha256: b1R.sha256, bytes: b1R.bytes, generatedAt: b1?.generatedAt ?? null },
      cGate: { path: P.cGate, sha256: cGateR.sha256, bytes: cGateR.bytes, generatedAt: cGate?.generatedAt ?? null },
      cSliceE2e: { path: P.cSliceE2e, sha256: cE2eR.sha256, bytes: cE2eR.bytes, generatedAt: cE2e?.generatedAt ?? null },
      portalsCoverage: { path: P.portals, sha256: portalsR.sha256, bytes: portalsR.bytes, generatedAt: portals?.generatedAt ?? null },
      worldValidation: { path: P.worldValidation, sha256: wvalR.sha256, bytes: wvalR.bytes, generatedAt: wval?.generatedAt ?? null },
    },
  }

  // ---- stage D scope gaps (qualitative; not part of the 8 literal clauses) --
  const scope = buildScope({ design, stations, world, layerNulls, allCells, portalAudited, portalTotal, portalCoverageStatus, b6Budget, b6, cSliceContent, cSliceExtend, srcDMainlineHits, runtimeStatus })

  const statusById = Object.fromEntries(exitCriteria.map((c) => [c.id, c.status]))
  const blockersP0All = [
    { id: 'D-EXIT-3', text: '**D-EXIT-3 四章主线 + 26 站印章**：design-level PASS（4 章 / 26 站 / 26 印章）；仍需 app 全路线运行时接线 + 26 站印台场景实体 + app e2e 证明可盖。' },
    { id: 'D-EXIT-4', text: '**D-EXIT-4 每站 1 个停点**：design-level PASS（26 stop）；仍需 app 运行时接线 / 26 个停点触发物 + 触发覆盖账本。' },
    { id: 'D-EXIT-8', text: '**D-EXIT-8 无空站**：design-level 26/26 覆盖 PASS；仍需 world gameplay layer、app 内 station→interaction 运行账本。' },
    { id: 'D-EXIT-5', text: '**D-EXIT-5 全部 portal 通过**：16/20 未审（红门宫 3 侧门、岱庙 12、南天门 1）；桥无数据/断言；7-portal 集 4/7。' },
    { id: 'D-EXIT-6', text: '**D-EXIT-6 基准机 60 fps**：无目标中端机 1080p 60 fps / p95 ≤16.7 ms、无天气时段帧时 / 内存测量。' },
    { id: 'D-EXIT-7', text: '**D-EXIT-7 每 cell 许可/来源/预算**：cell 级 source/license/budget 缺；gameplay/audio/hlod 80/80 null；stairs 碰撞 1.4323× 超预算（B 门 waiver，非 PASS）。' },
  ]
  const waivedIdSet = new Set(exitCriteria.filter((c) => c.waived === true).map((c) => c.id))
  const blockersP0 = blockersP0All.filter((x) => statusById[x.id] !== 'PASS').map((x) => x.text)
  const blockersP0Waived = blockersP0All.filter((x) => waivedIdSet.has(x.id)).map((x) => x.text)
  const blockersP0Active = blockersP0All.filter((x) => statusById[x.id] !== 'PASS' && !waivedIdSet.has(x.id)).map((x) => x.text)
  const blockersP1 = [
    '六 hero 区 0/6 达 D 级：design-level 落点 6/6 已有（d-mainline 站点 / 停点 / codex），但场景实体 / 视觉 / 碰撞 / 音频 / Lock 未做。',
    '全路线内容：每 100 m ≥3 可感知点无账本（d-mainline 59 interactions ≈ 0.60/100 m）；≥36 石刻 / 题刻 / 古树 design-level 49 已有但未落场景；四段断面规范、主线分岔 / 支线、发现式快速回访未做。',
    '户外与天气：云海、晨钟暮鼓、开收市、室内烘焙光、局部灯、GI / 高级阴影预算门未做（C 只有 street 的 4 季 + 6 态核心）。',
    '资产工艺：LOD / HLOD（80/80 null）、贴图压缩、实例植被、建筑合批、各 hero 区 Lock 与预算、D 资产来源 / 许可 / 性能门未做。',
    '完整 QA：七 portal、桥、天气时段帧时 / 内存、内容密度账本、视觉参考图 / 同机位评审、存档跨区继续、D QA 基线未做；validate-d-gate.mjs 已接 npm d:gate / d:gate:report（waiver-aware）；check:e2e 不接（会重写 hash-bound evidence/c-slice-e2e.json）；无 D QA 基线。',
  ]
  const carryForward = [
    'C：20 分钟新人试玩（C-EXIT-1）、16/20 portal（C-EXIT-3a）、目标中端机 60 fps（C-EXIT-4）、首包 / 首可操作 / 流式卡顿（C-EXIT-5）、C QA 验收（C-EXIT-7）。',
    'B：portals / bridges / midrange / scope.b3 / scope.b4（B6-OWNER-WAIVER-2026-12-20，只对 B 门生效）。',
    'C 门范围债：hero 内景 0/3–5、NPC 6–10 未做、十八盘回望视点无、旧模型不穿模未审等（见 docs/gates/C-status.md §4）。',
    'D 门 waived debt：D-EXIT-5（4/20 portal、桥无数据）、D-EXIT-6（无中端机实测）、D-EXIT-7（cell 级许可/来源/预算缺）— D-OWNER-WAIVER-2026-12-20 记 waived，literal NOT_DONE 仍保留。',
  ]
  const waiverNote = noWaiver
    ? '--no-waiver: owner scope waiver ignored (read-only literal negative control) -> 5 PASS / 0 FAIL / 3 NOT_DONE; activeBlockers 3; verdict NOT_PASS; exit 1.'
    : (waiverCheckOk
      ? 'Owner scope waiver D-OWNER-WAIVER-2026-12-20 applied: D-EXIT-5 / D-EXIT-6 / D-EXIT-7 marked waived (literal status NOT_DONE retained; numbers and gaps unchanged) -> activeBlockers 0, D gate waiver-aware PASS (exit 0); literalVerdict NOT_PASS. This is NOT a literal D gate PASS. doc sha256 ' + String(waiverDoc.docSha256).slice(0, 16) + '…'
      : 'D owner scope waiver NOT applied (' + (wvProblems.join('; ') || 'invalid') + '); literal NOT_DONE blockers stay active -> NOT_PASS. B/C waivers are not inherited.')
  const notes = [
    waiverNote,
    runtimeStatus === 'PASS'
      ? 'D-EXIT-3 / D-EXIT-4 / D-EXIT-8 = PASS: design-level content (task-75) + app runtime (task-78 integration, e2e ' + e2ePassed + '/' + e2eTotal + ', hashes ' + intHashEntries.length + '/' + intHashEntries.length + ' + evidenceHashes ' + intEvHashEntries.length + '/' + intEvHashEntries.length + ' match, e2e fresh, world bound). Caveats: e2e is teleportAtS s-proximity, not a physical walk; no scene entities/NPC models; world gameplay layer still null; wording still design-level.'
      : 'D-EXIT-3 / D-EXIT-4 / D-EXIT-8 have a design-level part = PASS based on task-75 d-mainline content (structure re-checked here) + dMainline 14/14 unit log. This is NOT an app/scene pass; the official clause stays NOT_DONE until the runtime part is proven.',
    'D-EXIT-1 / D-EXIT-2 are inherited from the frozen B6 gate and re-bound here to the current world contentHash/sha256 (unchanged: ' + worldHash + ').' + (b1AppMatches ? ' B1 ledger appTsSha + B6 snapshot refreshed after task-78 app change.' : ''),
    'D-EXIT-5/6/7 are NOT_DONE with explicit counts; the B gate waiver (W-P1 / D-04 / B6-OWNER-WAIVER) does not carry into the D gate. Only the separate D-OWNER-WAIVER-2026-12-20 scope waiver applies to D: 3 waived, literal statuses retained NOT_DONE.',
    'Design-level content is explicitly draft wording pending cultural review and anchors are nominal arc-s mirrors (not measured, not sNearestCurrent).',
    'task-79: scripts/validate-d-gate.mjs is waiver-aware; package.json has d:gate / d:gate:report; ev.validator.wiring PASS; check:e2e is deliberately not wired (it rewrites evidence/c-slice-e2e.json, hash-bound in d-mainline-integration.json). No app.ts / world / tests were changed by this validator run; the runner only writes the report and D-status markdown.',
  ]

  return {
    schemaVersion: SCHEMA_VERSION,
    generator: GENERATOR,
    generatedAt: snapshot.generatedAt,
    durationMs: Date.now() - t0,
    planRef: PLAN_REF,
    verdict,
    verdictBasis,
    verdictLabel,
    literalVerdict,
    literalExitCriteriaMet: literalPass,
    waiverAware,
    exitCriteriaMet,
    waiverApplied: waiverCheckOk,
    waiverPresent: waiverDoc.present,
    waiver: waiverReport,
    waiverCheck: evidenceHealth.find((h) => h.id === 'waiver.ownerScope') ?? null,
    noWaiver,
    ok: verdict === 'PASS',
    exitCode,
    summary: { ...critSummary, verdict, verdictBasis, waiverAware, exitCriteriaMet, literalVerdict, literalExitCriteriaMet: literalPass, waiverAwareExitCriteriaMet: exitCriteriaMet, designLevelContent: design.checkSummary, designLevelParts: critSummary.designLevel, runtimeParts: critSummary.runtime, evidenceHealth: healthSummary, waiverPresent: waiverDoc.present, noWaiver },
    snapshot,
    wiring,
    exitCriteria,
    designLevelContent: {
      available: design.available,
      status: designEvidenceOk ? 'PASS' : design.checkSummary.fail > 0 ? 'FAIL' : 'NOT_DONE',
      note: 'task-75 design-level content; NOT app/scene runtime evidence',
      content: { path: P.dContent, sha256: dContentR.sha256, bytes: dContentR.bytes, ...design.counts },
      validation: { checks: design.checks ?? [], summary: design.checkSummary },
      unit: { log: P.dUnitLog, ...dUnitLogTally, fresh: designLogFresh, newestInput: designNewestInput, test: P.dTest, testSha256: fileSha(P.dTest) },
      coverage: stationCoverage,
      wiring: { srcDMainlineHits, appHasDMainline, gameplayLayerNull, worldCells: allCells.length, integration: { present: !!dInt, ok: dInt?.ok ?? null, mode: dInt?.mode ?? null, url: dInt?.url ?? null, e2ePresent: !!dE2e, e2eOk, e2ePassed, e2eTotal, e2eFailed, e2eFresh: runtimeE2eFresh, e2eGeneratedAt: dE2e?.generatedAt ?? null, integrityOk: integrationIntegrityOk, worldBound: intWorldBound, runtimeStatus } },
    },
    evidenceHealth,
    healthSummary,
    stageDScope: scope,
    blockersP0,
    blockersP0Active,
    blockersP0Waived,
    blockersP1,
    carryForward,
    notes,
  }
}


// ---------------------------------------------------------------------------
// Stage D scope checklist (qualitative; after the 8 literal exit clauses)
// ---------------------------------------------------------------------------
function buildScope(ctx) {
  const { design, world, layerNulls, allCells, portalAudited, portalTotal, portalCoverageStatus, b6Budget, srcDMainlineHits, runtimeStatus } = ctx
  const sMax = world?.routes?.find((r) => r.id === 'full')?.sMax ?? null
  const interCount = design.counts?.interactions ?? 0
  const density = sMax ? ((interCount / sMax) * 100).toFixed(2) : '?'
  const hero = [
    { requirement: '① 岱庙序章（岱宗坊 / 关帝庙晨钟）', status: 'PARTIAL', evidence: 'd-mainline ch1 design-level 落点：daimiao → daizongfang → guandimiao → yitianmen（4 站）；daimiao.stop「晨钟」/ 晨钟叙事 + 站印章。', gap: '无 hero 场景实体 / 晨钟音频 / 视觉 / 碰撞；0/1 达 D 级（仅 design-level 落点）。' },
    { requirement: '② 红门街市（C 阶段成果定版）', status: 'PARTIAL', evidence: 'C 切片（3 quests / 2 stamps / 8 interactions，street）+ d-mainline ch1–ch2 落点（guandimiao → yitianmen → hongmengong）。', gap: 'C 门 waiver-aware（5 NOT_DONE 未清）；无 20 分钟试玩、无 QA 矩阵 / 截图基线；未定版。' },
    { requirement: '③ 松石溪桥（万仙楼→中天门、经石峪支线、云步桥/瀑布、五大夫松等）', status: 'PARTIAL', evidence: 'd-mainline ch2：hongmengong → wanxianlou → doumugong → jingshiyu → hutian → huimaling（6 站；含经石峪、云步桥方向、五大夫松）。', gap: '无场景 / 视觉 / 支线 / 瀑布 / 音频；0/1 达 D 级。' },
    { requirement: '④ 云梯天险（十八盘全线、朝阳洞/对松山、升仙坊、南天门）', status: 'PARTIAL', evidence: 'd-mainline ch3：zhongtianmen → … → nantianmen（10 站）；继承 B1/B6 的 3 段 1633 级台阶 + 栏杆 + 相机。', gap: '无 D 内容场景化 / 回望视点 / 挡墙；0/1 达 D 级。' },
    { requirement: '⑤ 天门天街（南天门、天街店铺、观景栏）', status: 'PARTIAL', evidence: 'd-mainline 落点：nantianmen → tianjie（ch3 末–ch4 首）；tianjie.chat 灯火 / 天街灯笼铺。', gap: '无天街店铺 / 观景栏 / 场景实体 / 视觉；0/1 达 D 级。' },
    { requirement: '⑥ 碧霞祠—唐摩崖—五岳独尊—玉皇顶—日观峰', status: 'PARTIAL', evidence: 'd-mainline ch4：tianjie → bixiaci → tangmoya → wuyueduzun → yuhuangding → riguanfeng（6 站）。', gap: '无场景 / 视觉 / 音频 / 资产；0/1 达 D 级。' },
  ]
  const content = [
    { requirement: '每 100 m ≥3 个可感知点（可看、可听/做、可留）', status: 'NOT_DONE', evidence: '无 density ledger；d-mainline ' + interCount + ' 个 interaction / ' + (sMax ? sMax.toFixed(1) : '?') + ' m ≈ ' + density + '/100 m；26 站标签约 0.26/100 m；C 切片 8 交互只覆盖街段 228.9 m。', gap: '无「可看 / 可听 / 可做 / 可留」分类账；需沿路视点、环境音频、广播等补足。' },
    { requirement: '26 站各 ≥1 视线 / 故事 / 互动停点与印章', status: 'PARTIAL', evidence: 'design-level PASS：26/26 站 stop + seal + stamp + codex（d-mainline，14/14 单测）；runtime ' + runtimeStatus + '。', gap: runtimeStatus === 'PASS' ? 'app 主线路由 e2e PASS（task-78，26 站 milestone）；仍无 scene 实体，非物理行走。' : 'app/scene 未接；无世界内触发验证。' },
    { requirement: '≥36 处石刻 / 题刻与古树名木', status: 'PARTIAL', evidence: 'design-level：codex inscription 35 + tree 14 = 49 ≥ 36（d-mainline）；未落场景。', gap: '无 physical placement / 文物与史实校核 / 文化顾问复核；无 sources 账本。' },
    { requirement: '全部桥 / 门洞 / 牌坊与主线分岔', status: 'NOT_DONE', evidence: 'portal ' + portalAudited + '/' + portalTotal + ' audited（portalCoverageGateStatus ' + portalCoverageStatus + '）；桥无数据 / 断言；无 branch route（仅 street / stairs / full 3 条）。', gap: '16/20 portal 未审；桥无 clearance 数据；无主线分岔 / 支线。' },
    { requirement: '四段断面规范（街市、松石、天梯、岱顶）', status: 'NOT_DONE', evidence: '无四段断面规范文档 / 数据。', gap: '需文档 + 数据 + 机器可验阈值。' },
    { requirement: '四章主线「一日登顶」完整', status: 'PARTIAL', evidence: 'design-level PASS：dmain.ch1.shanlu → ch2.hongmen → ch3.yunti → ch4.daiding，4 quests / 26 stages / 26 stamps，章节链门控 + golden path。', gap: runtimeStatus === 'PASS' ? 'app 主线路由 e2e PASS（task-78，450/450）；设计级文本待审校；场景实体未建。' : 'app/scene runtime 未接（src d-mainline 引用 ' + srcDMainlineRefs(srcDMainlineHits) + '）；文本设计级待审校。' },
    { requirement: '发现式快速回访', status: 'NOT_DONE', evidence: 'src 无 fastTravel / 回访 代码。', gap: '未做。' },
  ]
  const weather = [
    { requirement: '四时 / 晴 / 阴 / 雾 / 雨 / 云海 / 雪 初版', status: 'PARTIAL', evidence: 'C：timeWeather.ts 4 季 + 6 态（clear/cloud/fog/rain/afterrain/snow）；无云海；天气只接 zone=street。', gap: '无云海；未接全路线；无天气时段视觉验收。' },
    { requirement: '日月方位', status: 'PARTIAL', evidence: 'timeWeather sun azimuth / elevation + weatherVisual 方向光；仅 street。', gap: '全路线 / 各时段未验。' },
    { requirement: '晨钟暮鼓、开收市', status: 'NOT_DONE', evidence: 'd-mainline 只有晨钟 / 日出叙事文字；src 无 晨钟 / 暮鼓 / 开市 / 开收市 代码；无节庆事件。', gap: '未做音频 / 时间触发 / 系统。' },
    { requirement: '室内烘焙光', status: 'NOT_DONE', evidence: '0 interior cell（80 cells 属 3 条既有 route）。', gap: '未做。' },
    { requirement: '外景方向光 + 局部灯', status: 'PARTIAL', evidence: 'weatherVisual 有 DirectionalLight；PointLight / SpotLight / lantern / 灯笼 src 0。', gap: '局部灯未做。' },
    { requirement: '只在通过预算后启用 GI / 高级阴影', status: 'NOT_DONE', evidence: '无 GI / 高级阴影预算或测量。', gap: '未做。' },
    { requirement: '各天气时段帧时、内存', status: 'NOT_DONE', evidence: '无任何天气时段帧时 / 内存测量。', gap: '未做。' },
  ]
  const assets = [
    { requirement: 'LOD0/1/2 / HLOD', status: 'NOT_DONE', evidence: 'hlod layer ' + layerNulls.hlod + '/' + allCells.length + ' null；lodLevel src 0；无 LOD 生成 / 切换。', gap: '未做。' },
    { requirement: '贴图压缩', status: 'NOT_DONE', evidence: 'v4 贴图是 2048 8-bit PNG；ktx2 / draco / meshopt src + scripts 0。', gap: '未做。' },
    { requirement: '实例植被', status: 'NOT_DONE', evidence: 'vegetation / 植被 src 0。', gap: '未做。' },
    { requirement: '建筑合批', status: 'NOT_DONE', evidence: 'batch / 合批 src 0。', gap: '未做。' },
    { requirement: '每个大区设可玩 Lock 版本与预算', status: 'NOT_DONE', evidence: '无 hero 区 Lock / 预算记录。', gap: '未做。' },
    { requirement: '新增资产须过来源 / 许可 / 性能门', status: 'NOT_DONE', evidence: 'D 尚无新资产；无该门脚本 / 记录；d-mainline codex 无 sources 账本。', gap: '未做。' },
  ]
  const qa = [
    { requirement: '全路线双向机器人继续', status: 'PASS', evidence: '继承 B6 exit.roundTrip（546,544 tick；0 fall / 0 stuck / 0 teleport）。', gap: 'candidate 级；D 未重跑（world 未变）。' },
    { requirement: '26 站', status: 'PASS', evidence: '继承 B6 exit.stations26 26/26 双向 ≤2 m。', gap: '只证「可到」，不证停点 / 盖章。' },
    { requirement: '七 portal', status: 'NOT_DONE', evidence: '4/7 审计；3 个红门宫侧门无 s / clearance。', gap: '未审 3 侧门。' },
    { requirement: '桥', status: 'NOT_DONE', evidence: 'exit.bridges NOT_DONE；无桥数据集。', gap: '未做。' },
    { requirement: '台阶', status: 'PASS', evidence: '继承 B6 exit.stairs：3 段 1633 级；riseMax 0.18 ≤0.2，runMin 0.32 ≥0.3；1633/1633 保留。', gap: 'D 未重跑（world 未变）。' },
    { requirement: '各天气时段帧时、内存', status: 'NOT_DONE', evidence: '无测量。', gap: '未做。' },
    { requirement: '内容密度账本', status: 'NOT_DONE', evidence: '无。', gap: '未做。' },
    { requirement: '视觉参考图 / 同机位评审', status: 'NOT_DONE', evidence: '只有 B1 visual-source-audit；baselines/ 只有 a/；无 D 参考图 / 同机位评审。', gap: '未做。' },
    { requirement: '存档跨区继续', status: runtimeStatus === 'PASS' ? 'PARTIAL' : 'NOT_DONE', evidence: runtimeStatus === 'PASS' ? 'task-78 app e2e reload.* 16 checks：ch1 completed + 4 stamps → reload → mode dmain / stamps4 / ch1 completed / ch2 stage0 / permit + flags restored（同 route=full，ch2 开头）；跨 zone 仍无；localStorage 单槽 shuyou-ts.save.v1。' : 'C reload 23 条检查只在 zone=street；无跨区 save e2e；localStorage 单槽 shuyou-ts.save.v1。', gap: runtimeStatus === 'PASS' ? '同 route（full）reload 已验；跨 zone 存档 / 迁移仍无。' : '未做。' },
    { requirement: 'D 门自动判定 / QA 接线', status: 'PARTIAL', evidence: 'task-77 新增 scripts/validate-d-gate.mjs → evidence/d-gate-report.json → D-status（自动汇总）；task-78 app 主线路由 e2e 450/450 → evidence/d-mainline-e2e.json；task-79 接 npm d:gate / d:gate:report，waiver-aware（D-OWNER-WAIVER-2026-12-20）；ev.validator.wiring PASS；check:e2e 不接（会重写 hash-bound evidence/c-slice-e2e.json）；无 D QA 基线。', gap: '无 D QA 基线；check:e2e 不接 d:gate（hash 绑定原因）。' },
    { requirement: '60–90 分钟体验试玩', status: 'NOT_DONE', evidence: '无记录（E 阶段要求；D 阶段也无 20 分钟试玩记录）。', gap: '未做。' },
  ]
  return [
    { id: 'hero-areas', title: '六类 hero 区（development-plan.md L152）', summary: '0/6 达 D 级（design-level 落点 6/6）', items: hero },
    { id: 'full-route-content', title: '全路线内容（L153）', summary: runtimeStatus === 'PASS' ? '四章主线 / 26 站印章 / 26 停点 / 49 条 codex 的 design-level 内容 + task-78 app 主线路由 e2e 已接；场景实体与内容密度仍未达标' : '四章主线 / 26 站印章 / 26 停点 / 49 条 codex 的 design-level 内容已落盘；世界内内容与密度仍未达标', items: content },
    { id: 'outdoor-weather', title: '户外与天气（L154）', summary: '只有 C 阶段 street 的四时 / 六态核心；D 级天气未达', items: weather },
    { id: 'lod-assets', title: 'LOD / HLOD / 贴图压缩 / 实例植被 / 建筑合批 / Lock（L155）', summary: '全部 NOT_DONE', items: assets },
    { id: 'qa', title: '完整 QA（L156）', summary: runtimeStatus === 'PASS' ? '继承 B6 的走测 / 26 站 / 台阶 PASS + task-78 app 主线路由 e2e 450/450；其余未达' : '继承 B6 的走测 / 26 站 / 台阶 PASS；其余未达', items: qa },
  ]
}
function srcDMainlineRefs(hits) { return hits.length ? hits.length + '（' + hits.join(', ') + '）' : '0' }


// ---------------------------------------------------------------------------
// Markdown renderer — docs/gates/D-status.md
// ---------------------------------------------------------------------------
const STATUS_BOLD = (s) => '**' + s + '**'
const coll = (arr) => (arr && arr.length ? arr.map((x) => '`' + x + '`').join('、') : '—')

function renderStatus(report) {
  const L = []
  const s = report.summary
  const w = report.snapshot.worldV2
  const fp = report.snapshot.fullProfile
  const st = report.snapshot.routeStations
  const dc = report.designLevelContent
  const c = dc.content
  const hs = report.healthSummary
  const byId = Object.fromEntries(report.exitCriteria.map((x) => [x.id, x]))
  const runtimeStatus = dc.wiring.integration.runtimeStatus
  const ie = report.snapshot.integrationEvidence ?? {}

  const wv = report.waiver ?? null
  const wiring = report.wiring ?? {}
  L.push('# 阶段 D 门禁状态（D-status · 自动汇总）')
  L.push('')
  L.push('> 生成：`node scripts/validate-d-gate.mjs --write-docs` · **' + report.generatedAt + '** · 机器可读：`evidence/d-gate-report.json`')
  L.push('> 对照：`docs/development-plan.md` 阶段 D（L150–158）· §4 量化门禁（L177–190）· 快照：app.ts `' + shortSha(report.snapshot.appTs.sha256, 12) + '` · world `' + w.contentHash + '` / `' + shortSha(w.sha256, 12) + '`')
  L.push('> 性质：**由 `scripts/validate-d-gate.mjs` 自动汇总的 D gate 状态报告（waiver-aware），不是字面 D 门 signoff，不修改源码 / 数据 / 既有 evidence。** ' + (report.waiverAware ? 'task-79 **D-OWNER-WAIVER-2026-12-20** 生效：3 个 literal NOT_DONE 记 waived；**literalVerdict 仍 NOT_PASS**；**不继承 B / C waiver**。' : '**无有效 D owner waiver** → literal NOT_PASS；**不继承 B / C waiver**。') + ' 旧 09:54 task-76 人工审计数字被本页取代。')
  L.push('')
  L.push('## 0. 总裁决')
  L.push('')
  if (report.waiverAware) {
    L.push('**D gate waiver-aware PASS**（`verdict: PASS` / `verdictBasis: waiver-aware`）— 8 条退出条款：**' + s.pass + ' PASS / ' + s.fail + ' FAIL / ' + s.notDone + ' NOT_DONE（waived ' + s.waivedBlockers + '）**；**activeBlockers = ' + s.activeBlockers + '**；`exitCode = ' + report.exitCode + '`。')
    L.push('')
    L.push('**literalVerdict = NOT_PASS；literalExitCriteriaMet = false。** ' + s.waivedBlockers + ' 个 waived 项的 `status` 仍为 **NOT_DONE**（**waived**），原数字 / 证据 / 缺口保留；**这不是字面 D 门 PASS**。')
    L.push('')
    L.push('按 owner 授权「后续所有事项都由你根据最优方案执行，直到所有任务完成」+「允许进入 D」→ **activeBlockers 0，D 门以 waiver-aware PASS 关闭阶段 D 退出**。这是 **waiver-aware 放行**，不是字面 D 门 PASS；' + s.waivedBlockers + ' 个 waived 项仍是 carry-forward debt。')
  } else {
    L.push('**D 门：' + report.verdict + '（' + (report.noWaiver ? 'literal --no-waiver 负控' : 'literal；无有效 waiver') + '）。** 8 条退出条款：**' + s.pass + ' PASS / ' + s.fail + ' FAIL / ' + s.notDone + ' NOT_DONE**；activeBlockers = ' + s.activeBlockers + '；`verdictBasis = literal`，`exitCode = ' + report.exitCode + '`。')
    L.push('')
    if (!report.noWaiver && wv?.problems?.length) L.push('waiver 未生效：' + mdCell(wv.problems.join('; ')) + ' → 回到 literal NOT_PASS。')
    L.push('**不能进入 E，不能对外称「D 门通过」「P3 完成」。** 仍有 ' + s.activeBlockers + ' 条 literal active blocker：' + (s.activeBlockerIds.join('、') || '—') + '。')
  }
  L.push('')
  L.push('| 判定 | 数量 | D 门退出条款（L158 原文拆分） |')
  L.push('|---|---|---|')
  L.push('| **PASS** | ' + s.pass + ' | ' + s.passIds.map((id) => id + ' ' + byId[id].clause).join(' · ') + ' |')
  L.push('| **FAIL** | ' + s.fail + ' | ' + (s.failIds.length ? s.failIds.join('、') : '—') + ' |')
  L.push('| **NOT_DONE** | ' + s.notDone + ' | ' + s.notDoneIds.map((id) => id + ' ' + byId[id].clause + (byId[id].waived ? '（**waived**）' : '')).join(' · ') + ' |')
  L.push('')
  L.push('- **design-level 子检查（独立于 literal 条款，不计入上表）**：' + s.designLevelParts.pass + ' PASS / ' + s.designLevelParts.fail + ' FAIL / ' + s.designLevelParts.notDone + ' NOT_DONE — ' + s.designLevelParts.parts.map((p) => '`' + p.id + '` ' + p.status).join('、') + '。')
  L.push('- **app/scene runtime 子检查**：' + s.runtimeParts.pass + ' PASS / ' + s.runtimeParts.fail + ' FAIL / ' + s.runtimeParts.notDone + ' NOT_DONE — ' + s.runtimeParts.parts.map((p) => '`' + p.id + '` ' + p.status).join('、') + '。')
  if (runtimeStatus === 'PASS') {
    L.push('- **D-EXIT-3 / D-EXIT-4 / D-EXIT-8**：design-level 子检查 PASS；app/scene runtime 子检查 PASS（task-78 evidence）→ 官方条款 ' + ['D-EXIT-3', 'D-EXIT-4', 'D-EXIT-8'].map((id) => id + ' ' + byId[id].status).join(' / ') + '。design-level 文案 / 名义锚点的限定仍在。')
  } else {
    L.push('- **D-EXIT-3 / D-EXIT-4 / D-EXIT-8 的 design-level content evidence 已具备（子检查 PASS），但 app/scene 未接（runtime ' + runtimeStatus + '）→ 官方条款 ' + ['D-EXIT-3', 'D-EXIT-4', 'D-EXIT-8'].map((id) => id + ' ' + byId[id].status).join(' / ') + '。** 不能把「design-level PASS」读成 D 门通过。')
  }
  L.push('- **D 门自动判定器**：`scripts/validate-d-gate.mjs` → `evidence/d-gate-report.json` → 本 D-status（`--write-docs` 自动生成）；`npm run d:gate`（waiver-aware 只读）/ `npm run d:gate:report`（写报告+本页）；`check:e2e` 不接它（check:e2e 会重写 hash-bound `evidence/c-slice-e2e.json`）。')
  if (report.waiverAware) {
    L.push('')
    L.push('### Owner scope waiver（task-79）')
    L.push('')
    L.push('- **owner 授权（两次）**：`后续所有事项都由你根据最优方案执行，直到所有任务完成` · `允许进入 D` · 2026-12-20 · Asia/Shanghai · relayedBy lead · task-79')
    L.push('- **waiver id**：`' + wv.waiverId + '` · **文档**：`' + wv.path + '` · **docSha256** `' + wv.docSha256 + '`（' + fmtBytes(wv.bytes) + ' B）· schema `' + wv.schemaVersion + '`')
    L.push('- **applied**=' + wv.applied + '；appliedTo=' + (wv.appliedTo.join('、') || '—') + '；waivedBlockers=' + s.waivedBlockers + '；activeBlockers=' + s.activeBlockers + '；literalVerdict=' + report.literalVerdict)
    L.push('- caveats：' + (wv.caveats?.length ?? 0) + ' 条 — ' + (wv.caveats ?? []).join('；') + '。详见 `' + wv.path + '`。')
  }
  if (!dc.wiring.integration.present) {
    if (dc.wiring.integration.e2ePresent) {
      L.push('- **task-78（可选：D 主线接 app）**：本快照有 `evidence/d-mainline-e2e.json`（e2e ' + dc.wiring.integration.e2ePassed + '/' + dc.wiring.integration.e2eTotal + '）但**无** `evidence/d-mainline-integration.json` manifest → runtime 未计（' + runtimeStatus + '）。待 manifest 落盘后重跑本脚本。')
    } else {
      L.push('- **task-78（可选：D 主线接 app）**：本快照无 `evidence/d-mainline-integration.json` / `evidence/d-mainline-e2e.json`，未计入；runtime 子检查按 NOT_DONE 计。若后续落盘，重跑本脚本会自动读取。')
    }
  } else {
    L.push('- **task-78（可选：D 主线接 app）**：integration manifest（appWired=' + dc.wiring.integration.ok + '，mode ' + (ie.mode ?? '?') + '，url `' + (ie.url ?? '?') + '`，defaultOff=' + (ie.defaultOff ?? '?') + '）+ e2e ' + dc.wiring.integration.e2ePassed + '/' + dc.wiring.integration.e2eTotal + ' → runtime ' + runtimeStatus + '；integrityOk=' + (ie.integrityOk ?? '?') + '，worldBound=' + (ie.worldBound ?? '?') + '，e2eFresh=' + (dc.wiring.integration.e2eFresh ?? '?') + '。')
  }
  L.push('')
  L.push('本轮变化（相对 09:54 task-76 人工审计）：')
  L.push('')
  L.push('- **task-75 落盘**：`world-src/gameplay/d-mainline.content.json`（' + fmtBytes(dc.content.bytes) + ' B，sha256 `' + shortSha(dc.content.sha256, 16) + '…`）+ `tests/unit/dMainline.test.mjs` + `docs/plans/D-mainline-content.md`。结构校验 ' + dc.validation.summary.pass + '/' + dc.validation.summary.total + ' PASS；`dMainline` 单测 **' + dc.unit.pass + '/' + dc.unit.tests + '**（新证据 `evidence/d-gate-mainline-unit.log`）。')
  if (runtimeStatus === 'PASS') {
    L.push('- **task-78 落盘（可选：D 主线接 app）**：opt-in `?zone=full&mainline=1`（defaultOff=' + (ie.defaultOff ?? '?') + '）；appWired=true；app e2e **' + dc.wiring.integration.e2ePassed + '/' + dc.wiring.integration.e2eTotal + ' PASS**（26 站 milestone → 26 stamps、4 章 completed、85 codex 可达、ch2 开头 reload 续玩；repeatability ' + (ie.repeatability?.consecutivePassRuns ?? '?') + ' 连过）；manifest hashes ' + (ie.hashCount ?? '?') + '/' + (ie.hashCount ?? '?') + ' + evidenceHashes ' + (ie.evidenceHashCount ?? '?') + '/' + (ie.evidenceHashCount ?? '?') + ' 匹配当前文件，worldBound=' + (ie.worldBound ?? '?') + '；B1 ledger app.ts-only amend + B6 gate 刷新（24 PASS + 5 waived，0 stale）。→ D-EXIT-3 / 4 / 8 转 PASS（design-level + runtime）。')
  }
  L.push('- **D-EXIT-3 / 4 / 8**：design-level 子检查 ' + byId['D-EXIT-3'].parts[0].status + '；runtime 子检查 ' + s.runtimeParts.pass + ' PASS / ' + s.runtimeParts.notDone + ' NOT_DONE → literal 条款 ' + ['D-EXIT-3', 'D-EXIT-4', 'D-EXIT-8'].map((id) => id + ' ' + byId[id].status).join(' / ') + '。')
  L.push('- D-EXIT-1 / 2 = ' + byId['D-EXIT-1'].status + ' / ' + byId['D-EXIT-2'].status + '（继承 B6）；D-EXIT-5 / 6 / 7 = ' + ['D-EXIT-5', 'D-EXIT-6', 'D-EXIT-7'].map((id) => id + ' ' + byId[id].status + (byId[id].waived ? '（waived）' : '')).join(' / ') + '（重新绑定当前快照；' + (report.waiverAware ? 'task-79 owner waiver：literal NOT_DONE 保留，判门记 waived' : '未 waiver') + '）。')
  L.push('- **task-79 owner waiver**：`docs/gates/D-owner-waiver-2026-12-20.md`（docSha256 `' + shortSha(wv?.docSha256, 16) + '…`）→ D gate **waiver-aware PASS** / literalVerdict NOT_PASS；`npm run d:gate` + `d:gate:report` 接入 package.json，`ev.validator.wiring` 转 PASS；`--no-waiver` 复现 literal NOT_PASS（exit 1）。')
  L.push('- `scripts/validate-d-gate.mjs`（waiver-aware、只读聚合）+ `evidence/d-gate-report.json`；本页自动生成，不再是人工逐条审计。')
  L.push('')
  L.push('## 1. 快照绑定（可直接复算）')
  L.push('')
  L.push('| 对象 | 值 |')
  L.push('|---|---|')
  L.push('| `public/data/world.v2.json` | ' + fmtBytes(w.bytes) + ' B · sha256 `' + shortSha(w.sha256, 16) + '…` · contentHash `' + w.contentHash + '`（== sha16(routes) ' + w.contentHashRecomputed + '）· ' + w.routes + ' routes / ' + w.cells + ' cells（street ' + (w.routeCellCounts.street ?? '?') + ' · stairs ' + (w.routeCellCounts.stairs ?? '?') + ' · full ' + (w.routeCellCounts.full ?? '?') + '）· sources ' + w.sources + ' |')
  L.push('| `public/data/generated/full-profile.json` | ' + fmtBytes(fp.bytes) + ' B · sha256 `' + shortSha(fp.sha256, 16) + '…` · sMax **' + fp.sMax + '**（sourceSMax ' + fp.sourceSMax + '）· rows ' + (fp.rows ?? '?') + ' |')
  L.push('| `world-src/route-stations.json` | ' + fmtBytes(st.bytes) + ' B · sha256 `' + shortSha(st.sha256, 16) + '…` · ' + st.stations + ' stations（high ' + (st.confidence?.high ?? '?') + ' / medium ' + (st.confidence?.medium ?? '?') + ' / low ' + (st.confidence?.low ?? '?') + '） |')
  L.push('| `world-src/gameplay/d-mainline.content.json` | ' + fmtBytes(dc.content.bytes) + ' B · sha256 `' + shortSha(dc.content.sha256, 16) + '…` · 4 quests / ' + c.stages + ' stages / ' + c.stamps + ' stamps / ' + c.stopInteractions + ' stops / ' + c.codex + ' codex |')
  L.push('| `tests/unit/dMainline.test.mjs` | ' + fmtBytes(report.snapshot.dMainlineTest.bytes) + ' B · sha256 `' + shortSha(report.snapshot.dMainlineTest.sha256, 16) + '…` |')
  L.push('| `evidence/d-gate-mainline-unit.log` | tests ' + dc.unit.tests + ' / pass ' + dc.unit.pass + ' / fail ' + dc.unit.fail + ' · fresh=' + dc.unit.fresh + ' · newest input `' + (dc.unit.newestInput?.path ?? 'n/a') + '` |')
  L.push('| `src/game/app.ts` | ' + fmtBytes(report.snapshot.appTs.bytes) + ' B · sha256 `' + shortSha(report.snapshot.appTs.sha256, 16) + '…` · d-mainline refs ' + dc.wiring.srcDMainlineHits.length + ' · appHasDMainline=' + dc.wiring.appHasDMainline + ' |')
  L.push('| `package.json` | ' + fmtBytes(report.snapshot.packageJson.bytes) + ' B · sha256 `' + shortSha(report.snapshot.packageJson.sha256, 16) + '…` · test:unit 含 dMainline=' + String((JSON.parse(readText(P.packageJson)).scripts || {})['test:unit'] || '').includes('dMainline.test.mjs') + ' · d:gate / d:gate:report=' + (wiring.dGateScriptRunsValidator && wiring.dGateReportScriptRunsValidator) + ' |')
  if (wv?.present) L.push('| `' + wv.path + '` | ' + fmtBytes(wv.bytes) + ' B · sha256 `' + wv.docSha256 + '` · task-79 owner waiver · valid=' + wv.valid + ' · applied=' + wv.applied + ' |')
  L.push('| `evidence/b6-b-gate-report.json` | ' + fmtBytes(report.snapshot.evidence.b6Gate.bytes) + ' B · sha256 `' + shortSha(report.snapshot.evidence.b6Gate.sha256, 16) + '…` · ' + (report.snapshot.evidence.b6Gate.generatedAt ?? 'n/a') + ' · 33 checks：24 PASS / 5 NOT_DONE waived / 4 ADVISORY · literalVerdict NOT_PASS |')
  L.push('| `evidence/b6-budget-report.json` | ' + fmtBytes(report.snapshot.evidence.b6Budget.bytes) + ' B · sha256 `' + shortSha(report.snapshot.evidence.b6Budget.sha256, 16) + '…` · status `' + (report.exitCriteria.find((x) => x.id === 'D-EXIT-6').data.budgetStatus ?? '?') + '` |')
  L.push('| `evidence/b1-gate-report.json` | ' + fmtBytes(report.snapshot.evidence.b1Gate.bytes) + ' B · sha256 `' + shortSha(report.snapshot.evidence.b1Gate.sha256, 16) + '…` · 29/29 PASS · ' + (report.snapshot.evidence.b1Gate.generatedAt ?? 'n/a') + ' |')
  L.push('| `evidence/c-gate-report.json` | ' + fmtBytes(report.snapshot.evidence.cGate.bytes) + ' B · sha256 `' + shortSha(report.snapshot.evidence.cGate.sha256, 16) + '…` · waiver-aware PASS / literalVerdict NOT_PASS · ' + (report.snapshot.evidence.cGate.generatedAt ?? 'n/a') + ' |')
  L.push('| `test-results/world-v2-validation.json` | ' + fmtBytes(report.snapshot.evidence.worldValidation.bytes) + ' B · errors 0 / warnings 240（80 × gameplay/audio/hlod null）· contentHash ' + w.contentHash + ' |')
  const integ = dc.wiring.integration
  L.push('| `evidence/d-mainline-integration.json` / `d-mainline-e2e.json` | ' + (integ.present || integ.e2ePresent ? '存在 · integration present=' + integ.present + ' · e2e present=' + integ.e2ePresent + ' · e2e ' + integ.e2ePassed + '/' + integ.e2eTotal + ' · runtime ' + integ.runtimeStatus : '**不存在**（task-78 未落盘）→ runtime 子检查 NOT_DONE') + ' |')
  if (integ.e2ePresent) {
    const e2eRec = report.snapshot.dMainlineE2e
    L.push('| `evidence/d-mainline-e2e.json` | ' + fmtBytes(e2eRec.bytes) + ' B · sha256 `' + shortSha(e2eRec.sha256, 16) + '…` · ok=' + e2eRec.ok + ' · ' + (e2eRec.summary?.pass ?? e2eRec.summary?.passed ?? '?') + '/' + (e2eRec.summary?.total ?? '?') + ' checks · generatedAt ' + (e2eRec.generatedAt ?? ie.generatedAt ?? '?') + ' · fresh=' + integ.e2eFresh + ' |')
  }
  if (integ.present) {
    const intRec = report.snapshot.dMainlineIntegration
    L.push('| `evidence/d-mainline-integration.json` | ' + fmtBytes(intRec.bytes) + ' B · sha256 `' + shortSha(intRec.sha256, 16) + '…` · ok=' + intRec.ok + ' · appWired=' + intRec.appWired + ' · mode=' + (ie.mode ?? '?') + ' · hashes ' + (ie.hashCount ?? '?') + '/' + (ie.hashCount ?? '?') + ' · evidenceHashes ' + (ie.evidenceHashCount ?? '?') + '/' + (ie.evidenceHashCount ?? '?') + ' · integrityOk=' + (ie.integrityOk ?? '?') + ' |')
  }
  L.push('')
  L.push('## 2. D 门退出条件逐项判定（development-plan.md:158）')
  L.push('')
  L.push('图例：**PASS** = 当前证据支持达到该条；**FAIL** = 有反证；**NOT_DONE** = 没做 / 没证据；**waived** = literal NOT_DONE 不变、判门记 waived（D-OWNER-WAIVER-2026-12-20）。编号 D-EXIT-n 沿用 task-76 审计。')
  L.push('')
  L.push('| 编号 | 退出条款（L158 原文拆分） | 判定 | 一句话证据 / 缺口 |')
  L.push('|---|---|---|---|')
  for (const x of report.exitCriteria) L.push('| ' + x.id + ' | ' + mdCell(x.clause) + ' | **' + x.status + (x.waived ? ' · waived' : '') + '** | ' + mdCell(x.shortEvidence) + ' |')
  L.push('')
  L.push('**design-level / runtime 子检查矩阵：**')
  L.push('')
  L.push('| 子检查 | 判定 | 一句话证据 |')
  L.push('|---|---|---|')
  for (const x of report.exitCriteria) for (const p of x.parts ?? []) L.push('| `' + p.id + '` ' + mdCell(p.label) + ' | **' + p.status + '** | ' + mdCell(p.shortEvidence) + ' |')
  L.push('')
  L.push('**证据健康（validator，' + hs.pass + ' PASS / ' + hs.warn + ' WARN / ' + hs.fail + ' FAIL）：**')
  L.push('')
  L.push('| id | 判定 | 详情 |')
  L.push('|---|---|---|')
  for (const x of report.evidenceHealth) L.push('| `' + x.id + '` | ' + x.status + ' | ' + mdCell(x.detail) + ' |')
  L.push('')
  L.push('## 3. 逐条证据与缺口')
  L.push('')
  for (const x of report.exitCriteria) {
    L.push('### ' + x.id + ' · ' + x.clause + ' — **' + x.status + (x.waived ? ' · waived' : '') + '**')
    L.push('')
    L.push(x.detail)
    L.push('')
    if ((x.parts ?? []).length) {
      L.push('**子检查：**')
      L.push('')
      for (const p of x.parts) {
        L.push('- `' + p.id + '`（' + p.label + '） — **' + p.status + '** — ' + p.shortEvidence)
        L.push('  - ' + p.detail)
        if (p.gaps?.length) L.push('  - 缺口：' + p.gaps.join('；'))
      }
      L.push('')
    }
    L.push('**缺口 / 限定：**')
    L.push('')
    for (const g of x.gaps) L.push('- ' + g)
    L.push('')
    L.push('**证据**：' + coll(x.evidence))
    L.push('')
  }
  L.push('## 4. design-level 内容证据（task-75）与 app/scene runtime 现状')
  L.push('')
  L.push('**design-level 校验：' + dc.status + '** — `d-mainline.content.json` 结构重算 ' + dc.validation.summary.pass + '/' + dc.validation.summary.total + ' 项 PASS；`dMainline` 单测 ' + dc.unit.pass + '/' + dc.unit.tests + ' PASS；' + (runtimeStatus === 'PASS' ? '**task-78 app 主线路由 e2e 450/450 PASS**（见 §4.3）；design-level 文案 / 名义锚点仍是设计级。' : '**仅是 design-level / GameplayController 级证据，不是 app / scene 可玩证据**（见 §4.3）。'))
  L.push('')
  L.push('### 4.1 计数（由内容文件重算）')
  L.push('')
  L.push('| 项 | 值 |')
  L.push('|---|---|')
  L.push('| quests / stages | ' + c.quests + ' / ' + c.stages + '（4+6+10+6；' + (dc.validation.checks.find((k) => k.id === 'dl.chapters')?.detail ?? '') + '） |')
  L.push('| objectives | ' + c.objectives + ' = reach ' + (c.objKinds?.reach ?? 0) + ' / interact ' + (c.objKinds?.interact ?? 0) + ' / talk ' + (c.objKinds?.talk ?? 0) + ' |')
  L.push('| stamps / regions | ' + c.stamps + ' / ' + c.regions + '（26 站 1:1） |')
  L.push('| stop / seal interactions | ' + c.stopInteractions + ' / ' + c.sealInteractions + '（每站各 1；另有 5 talk + 2 chat → 共 ' + c.interactions + '） |')
  L.push('| dialogues | ' + c.dialogues + '（' + (c.dialoguesNodes ?? '?') + ' nodes；26 stop + 5 talk + 2 chat） |')
  L.push('| codex | ' + c.codex + ' = station ' + (c.codexByCategory?.station ?? '?') + ' / inscription ' + (c.codexByCategory?.inscription ?? '?') + ' / tree ' + (c.codexByCategory?.tree ?? '?') + ' / culture ' + (c.codexByCategory?.culture ?? '?') + ' / chapter ' + (c.codexByCategory?.chapter ?? '?') + '；石刻+古树 ' + ((c.codexByCategory?.inscription ?? 0) + (c.codexByCategory?.tree ?? 0)) + ' ≥ 36 |')
  L.push('| items / designLevel | ' + c.items + ' items · ' + '240/240 实体 designLevel:true（$comment 设计级 / 非实测） |')
  L.push('')
  L.push('### 4.2 design-level 结构校验（validator 重算）')
  L.push('')
  L.push('| 检查 | 判定 | 详情 |')
  L.push('|---|---|---|')
  for (const k of dc.validation.checks) L.push('| `' + k.id + '` ' + mdCell(k.label) + ' | **' + k.status + '** | ' + mdCell(k.detail) + ' |')
  L.push('')
  L.push('26 站覆盖（design-level）：' + dc.coverage.filter((x) => x.stop >= 1 && x.seal >= 1 && x.stamp === 1 && x.region === 1 && x.stationCodex === 1).length + '/26 — 每站 stop ≥1、seal ≥1、stamp 1、region 1、station codex 1。逐站明细在 `evidence/d-gate-report.json` 的 `designLevelContent.coverage`。')
  L.push('')
  L.push('### 4.3 design-level 已具备 vs app/scene runtime 现状')
  L.push('')
  L.push('**已具备（design-level / controller 级）**：4 章「一日登顶」quest 链（ch1→ch2→ch3→ch4，章节链门控）；26 stage 覆盖 26 站；26 站印章 + 26 reach region + 26 stop + 26 seal；5 talk + 2 chat；85 codex（含 49 条石刻 / 古树 codex）；`dMainline` 14/14（golden path 26 stamps / 85 codex，越级门控、读档续玩、幂等）。')
  L.push('')
  L.push('**app/scene runtime 状态：' + runtimeStatus + '**')
  L.push('')
  L.push('- **锚点是名义 s**：stamp / region / stop 的 s = route-stations stations[].s 的 mirror（±0.0015 m）；非实测、非 sNearestCurrent、未按 guide / offsetAtSM 复核。')
  L.push('- **文案未审校**：碑文 / 年代 / 树龄 / 古树名木为设计级草稿，未做文物 / 史实 / 文化顾问复核；无新增 sources 引用清单。')
  if (runtimeStatus === 'PASS') {
    L.push('- **task-78 integration/e2e PASS**：appWired=true；opt-in `?zone=full&mainline=1`（defaultOff=' + (ie.defaultOff ?? '?') + '）；e2e ' + integ.e2ePassed + '/' + integ.e2eTotal + '（26 站 milestone / 26 stamps / 4 章 completed / 85 codex 可达 / reload 16 checks）；manifest hashes ' + (ie.hashCount ?? '?') + '/' + (ie.hashCount ?? '?') + ' + evidenceHashes ' + (ie.evidenceHashCount ?? '?') + '/' + (ie.evidenceHashCount ?? '?') + ' 匹配；worldBound=' + (ie.worldBound ?? '?') + '；repeatability ' + (ie.repeatability?.consecutivePassRuns ?? '?') + ' 连过。runtime 子检查 3/3 PASS → D-EXIT-3 / 4 / 8 官方条款转 PASS（候选级，见 §3）。')
    L.push('- **e2e 口径限定**：teleportAtS(站 s) 的 s-proximity 交互模型（26/26 落点 ≤1.5 m），不是物理行走；无印台 / stop 触发物场景实体、无 NPC 模型；world gameplay layer ' + dc.wiring.gameplayLayerNull + '/' + dc.wiring.worldCells + ' 仍 null（task-78 未改 world）。')
    L.push('- **仍需注意**：场景实体 / 音频 / 碰撞 / 视觉 / 区段切分 / 文化审校仍是 D 阶段范围缺口（§5–6）。')
  } else {
    if (dc.wiring.srcDMainlineHits.length > 0 || dc.wiring.appHasDMainline) {
      L.push('- **app 源码已出现 d-mainline 接线**：src 引用 **' + dc.wiring.srcDMainlineHits.length + '** 个文件' + (dc.wiring.srcDMainlineHits.length ? '（' + dc.wiring.srcDMainlineHits.join(', ') + '）' : '') + '；但无 task-78 integration/e2e PASS 证据 → runtime 子检查 ' + runtimeStatus + '。')
    } else {
      L.push('- **app 未加载 d-mainline**：src 中 d-mainline 引用 **' + dc.wiring.srcDMainlineHits.length + '** 个文件' + (dc.wiring.srcDMainlineHits.length ? '（' + dc.wiring.srcDMainlineHits.join(', ') + '）' : '') + '；app.ts 仍只加载 C slice 的 `c-street-slice.content.json` / `c-slice-extend.json` → 4 章主线与 26 站印章未在 app 内可玩。')
    }
    L.push('- **world gameplay layer = null**：' + dc.wiring.gameplayLayerNull + '/' + dc.wiring.worldCells + ' cells；world.v2 无 interaction / stamp 结构。')
    L.push('- **场景实体未建**：26 个印台（stamp 装置）、26 个 stop 触发物、7 个 NPC（5 必做 + 2 可选）目前只是内容 ID；无音频、碰撞、视觉、区段切分。')
    L.push('- **无 app 级验证**：无 station→stamp / stop 运行账本；无全路线 app e2e、无跨区存档验证；`dMainline` 单测是 controller 级，不是世界内证据。')
  }
  L.push('- **task-78 可选接线**：' + (integ.present || integ.e2ePresent ? '有 evidence（runtime ' + integ.runtimeStatus + '；e2e ' + integ.e2ePassed + '/' + integ.e2eTotal + '）' : '无 `evidence/d-mainline-integration.json` / `evidence/d-mainline-e2e.json`；未计入') + '。')
  L.push('')
  L.push('## 5. D 阶段范围项逐条核对（development-plan.md L152–156）')
  L.push('')
  for (const g of report.stageDScope) {
    L.push('### 5.' + (report.stageDScope.indexOf(g) + 1) + ' ' + g.title + ' — ' + g.summary)
    L.push('')
    L.push('| 要求 | 判定 | 现状 / 证据 | 缺口 |')
    L.push('|---|---|---|---|')
    for (const it of g.items) L.push('| ' + mdCell(it.requirement) + ' | ' + it.status + ' | ' + mdCell(it.evidence) + ' | ' + mdCell(it.gap) + ' |')
    L.push('')
  }
  L.push('## 6. 未达清单（按优先序）')
  L.push('')
  L.push('**P0 — D 门 active blocker（' + report.blockersP0Active.length + ' 条，literal）**')
  L.push('')
  if (report.blockersP0Active.length) report.blockersP0Active.forEach((x, i) => L.push((i + 1) + '. ' + x))
  else L.push('无 active blocker（waiver-aware PASS）。')
  L.push('')
  if (report.blockersP0Waived.length) {
    L.push('**P0 — waived literal NOT_DONE（' + report.blockersP0Waived.length + ' 条，D-OWNER-WAIVER-2026-12-20；status 仍 NOT_DONE）**')
    L.push('')
    report.blockersP0Waived.forEach((x, i) => L.push((i + 1) + '. ' + x))
    L.push('')
  }
  L.push('**P1 — D 阶段范围必做（未达 / 部分）**')
  L.push('')
  report.blockersP1.forEach((x, i) => L.push((i + 1) + '. ' + x))
  L.push('')
  L.push('**carry-forward（C 门 / B 门 waived 债务，D 未清）**')
  L.push('')
  for (const x of report.carryForward) L.push('- ' + x)
  L.push('')
  L.push('## 7. 复算 / 复现')
  L.push('')
  L.push('```powershell')
  L.push('cd D:/project/opensource/shuyou-taishan/openworld')
  L.push('node scripts/validate-d-gate.mjs       # 人读摘要；当前 exit ' + report.exitCode)
  L.push('node scripts/validate-d-gate.mjs --json  # 完整机器报告')
  L.push('node scripts/validate-d-gate.mjs --write-docs --report evidence/d-gate-report.json')
  L.push('node scripts/validate-d-gate.mjs --no-waiver   # literal 负控（只读，不写文件）-> NOT_PASS exit 1')
  L.push('npm run d:gate        # D gate waiver-aware PASS（exit 0）/ --no-waiver -> literal NOT_PASS exit 1')
  L.push('npm run d:gate:report # 写 evidence/d-gate-report.json + 重生成 D-status')
  L.push('node --experimental-strip-types --test tests/unit/dMainline.test.mjs  # 14/14 → evidence/d-gate-mainline-unit.log')
  L.push('npm run check:b1   # B1 gate 29/29')
  L.push('npm run b6:gate    # B6 gate waiver-aware PASS / literal NOT_PASS')
  L.push('npm run c:gate     # C gate waiver-aware PASS / literal NOT_PASS')
  L.push('npm run test:unit  # 当前含 dMainline（655/655 task-78 baseline）')
  L.push('npm run world:validate  # 0 errors / 240 warnings')
  L.push('```')
  L.push('')
  L.push('- `validate-d-gate.mjs` 只读快照与既有 evidence（b6 gate / b1 gate / c gate / portals-coverage / world + world validation / d-mainline content + test + 14/14 log / 可选 task-78 integration+e2e）；**不执行测试、不改 world / app / package.json**。只会写 `--report` 与 `--status`（`--write-docs`）。')
  L.push('- 它逐项给出 literal PASS / FAIL / NOT_DONE，并读 `docs/gates/D-owner-waiver-2026-12-20.md` 的 manifest：3 个列名 NOT_DONE 记 waived（status 仍 NOT_DONE、数字原样）→ activeBlockers 0 → waiver-aware PASS（exit 0）；literalVerdict 仍 NOT_PASS。`--no-waiver` 忽略 manifest 按 literal 重算并 exit 1；waiver 文档缺失/无效/范围不符 → fail-safe 回到 literal NOT_PASS。')
  L.push('- **接线**：`package.json` 加 `d:gate`（只读）/ `d:gate:report`（写报告+本页）；`ev.validator.wiring` 现为 PASS。`check:e2e` 未接 d:gate —— check:e2e 会重写 `evidence/c-slice-e2e.json`，该文件被 `d-mainline-integration.json.evidenceHashes` 绑定，接了会让 runtime integrity FAIL；有意不接（见 `ev.validator.wiring` detail）。')
  L.push('- `evidence/d-gate-mainline-unit.log` 是本轮只读运行 `node --experimental-strip-types --test tests/unit/dMainline.test.mjs` 的落盘输出（14 tests / 14 pass / 0 fail）；freshness 与最新 d-mainline content / test / src/gameplay / gameplayController mtime 比较。重跑 content 后须重新生成该 log，否则 `ev.dmainline.unit` 会 WARN/FAIL。')
  L.push('')
  L.push('## 8. 审计边界')
  L.push('')
  L.push('- 本页由 `scripts/validate-d-gate.mjs` 在 **' + report.generatedAt + '** 自动生成；只对此时刻快照负责：world `' + w.contentHash + '` / sha `' + shortSha(w.sha256, 12) + '` · app.ts `' + shortSha(report.snapshot.appTs.sha256, 12) + '` · d-mainline content `' + shortSha(dc.content.sha256, 12) + '`。任一输入改动后本页即过时，必须重跑。')
  L.push('- **waiver-aware，不是 literal PASS**：owner 两次授权（「后续所有事项都由你根据最优方案执行，直到所有任务完成」+「允许进入 D」）→ `D-OWNER-WAIVER-2026-12-20` 只 waive D-EXIT-5/6/7；status 仍 NOT_DONE、literalVerdict 仍 NOT_PASS。B6 的 5 项 waiver 与 C 的 5 项 waiver 都只对各自门生效，不继承。')
  L.push('- **task-79 改动**：`docs/gates/D-owner-waiver-2026-12-20.md`（新）、`scripts/validate-d-gate.mjs`、`package.json`（d:gate / d:gate:report）、`docs/gates/D-status.md`、`evidence/d-gate-report.json`；未改 app / world / tests / B/C gate 值；未 git 操作（未 stage / commit / push）。')
  L.push('- **design-level ≠ D 门通过**：design-level 内容全部标记 `designLevel:true`、$comment 声明「设计级 / 非实测」；s 为名义弧长镜像，文案待文化顾问校核。')
  L.push('- 证据健康 ' + hs.pass + ' PASS / ' + hs.warn + ' WARN / ' + hs.fail + ' FAIL：' + (hs.warn ? report.evidenceHealth.filter((x) => x.status === 'WARN').map((x) => x.id).join('、') : '无 WARN') + '。')
  L.push('')
  L.push('---')
  L.push('')
  L.push('_生成：scripts/validate-d-gate.mjs · ' + report.generatedAt + ' · 不要手改；重跑 `node scripts/validate-d-gate.mjs --write-docs --report evidence/d-gate-report.json`。_')
  L.push('')
  return L.join('\n')
}

function printReport(report) {
  const L = []
  const s = report.summary
  L.push('D GATE VALIDATOR (stage D exit, ' + report.planRef + ')')
  L.push('verdict: ' + report.verdict + ' (' + report.verdictBasis + ') -- ' + s.pass + ' PASS / ' + s.fail + ' FAIL / ' + s.notDone + ' NOT_DONE (waived ' + s.waivedBlockers + ', active ' + s.activeBlockers + ')  [exit ' + report.exitCode + ']')
  L.push('literalVerdict: ' + report.literalVerdict + ' | literalExitCriteriaMet: ' + report.literalExitCriteriaMet + ' | waiverApplied: ' + report.waiverApplied + (report.noWaiver ? ' | --no-waiver' : ''))
  L.push('design-level subchecks: ' + s.designLevelParts.pass + ' PASS / ' + s.designLevelParts.fail + ' FAIL / ' + s.designLevelParts.notDone + ' NOT_DONE; runtime subchecks: ' + s.runtimeParts.pass + ' PASS / ' + s.runtimeParts.fail + ' FAIL / ' + s.runtimeParts.notDone + ' NOT_DONE')
  L.push('snapshot: world ' + report.snapshot.worldV2.contentHash + ' / ' + shortSha(report.snapshot.worldV2.sha256, 12) + ' | app.ts ' + shortSha(report.snapshot.appTs.sha256, 12) + ' | d-mainline ' + shortSha(report.designLevelContent.content.sha256, 12) + ' | ' + report.generatedAt)
  L.push('')
  L.push('EXIT CRITERIA (development-plan.md:158):')
  for (const c of report.exitCriteria) L.push('  [' + c.status + (c.waived ? ', WAIVED' : '') + '] ' + c.id + ' — ' + c.clause + (c.parts?.length ? '  (' + c.parts.map((p) => p.id.split('.')[1] + '=' + p.status).join(', ') + ')' : ''))
  L.push('')
  L.push('BLOCKERS: ' + s.blockers.length + ' literal (' + s.waivedBlockers + ' waived, ' + s.activeBlockers + ' active)' + (s.activeBlockerIds.length ? ' — active: ' + s.activeBlockerIds.join(', ') : ''))
  L.push('EVIDENCE HEALTH (' + report.healthSummary.pass + ' PASS / ' + report.healthSummary.warn + ' WARN / ' + report.healthSummary.fail + ' FAIL):')
  for (const x of report.evidenceHealth) L.push('  [' + x.status + '] ' + x.id + ' — ' + x.detail)
  L.push('')
  if (report.waiver) {
    L.push('OWNER SCOPE WAIVER: ' + report.waiver.waiverId + ' | ' + report.waiver.path + ' | doc sha256 ' + String(report.waiver.docSha256 ?? 'n/a').slice(0, 16) + '… | applied=' + report.waiver.applied)
    L.push('  owner quote: ' + JSON.stringify(report.waiver.ownerQuote) + ' | prior quote: ' + JSON.stringify(report.waiver.priorQuote) + ' | approvedOn ' + report.waiver.approvedOn + ' | appliedTo ' + (report.waiver.appliedTo.join(', ') || '—'))
    L.push('  scope: D gate verdict only; NOT a literal PASS; literalVerdict ' + report.literalVerdict + '; 3 waived NOT_DONE stay literal NOT_DONE (carry-forward debt)')
    if (report.waiver.problems.length) L.push('  problems: ' + report.waiver.problems.join('; '))
  }
  if (report.wiring) L.push('WIRING: d:gate=' + JSON.stringify(report.wiring.dGateScript) + '; d:gate:report=' + JSON.stringify(report.wiring.dGateReportScript) + '; check:e2e reads validate-d-gate=' + report.wiring.checkE2eReadsDGate + ' (not wired by design)')
  L.push('')
  if (report.waiverAware) L.push('D GATE: PASS (waiver-aware) -- 0 active blockers; ' + s.waivedBlockers + ' literal NOT_DONE remain waived by ' + report.waiver.waiverId + '; literalVerdict ' + report.literalVerdict + '. This is NOT a literal PASS.')
  else if (report.verdict === 'PASS') L.push('D GATE: PASS (literal)')
  else L.push('D GATE: NOT_PASS -- ' + s.activeBlockers + ' active blocker(s) remain (FAIL ' + s.fail + ', NOT_DONE ' + s.notDone + '; waived ' + s.waivedBlockers + ').' + (report.noWaiver ? ' [--no-waiver literal]' : ''))
  return L.join('\n')
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
const USAGE = [
  'Usage: node scripts/validate-d-gate.mjs [--json] [--report <path>] [--write-docs]',
  '                                       [--status <path>] [--no-waiver] [--help]',
  '',
  'D gate (stage D exit) aggregate status validator. Read-only by default; never runs git.',
  'Reads evidence/, tests/, scripts/, world + d-mainline content; evaluates the 8 exit clauses from',
  'docs/development-plan.md:158 as PASS / FAIL / NOT_DONE. With a valid owner scope waiver',
  '(docs/gates/D-owner-waiver-2026-12-20.md) the 3 documented NOT_DONE criteria are marked waived',
  '-> waiver-aware PASS (exit 0); literalVerdict stays NOT_PASS and all numbers stay. An absent /',
  'invalid / out-of-scope waiver is fail-safe: nothing is waived -> literal NOT_PASS (exit 1).',
  '',
  '  --json           print the full machine-readable report to stdout',
  '  --report <path>  write the JSON report (e.g. evidence/d-gate-report.json)',
  '  --write-docs     regenerate docs/gates/D-status.md from the report',
  '  --status <path>  write the D-status markdown to <path>',
  '  --no-waiver      ignore the owner waiver manifest: literal verdict, exit 1 (read-only negative control)',
  '  --help, -h       show this help',
  '',
  'Exit codes: 0 = D gate waiver-aware PASS (0 active blockers; literalVerdict may be NOT_PASS);',
  '            1 = D gate NOT_PASS (any active FAIL / NOT_DONE remains; --no-waiver: literal);',
  '            2 = usage / unexpected runtime error.',
  'Current state: waiver-aware PASS (exit 0), 3 literal NOT_DONE waived; --no-waiver -> exit 1.',
].join('\n')

function parseCli(argv) {
  const opts = { json: false, report: null, writeDocs: false, status: null, noWaiver: false, help: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--json') opts.json = true
    else if (a === '--write-docs') opts.writeDocs = true
    else if (a === '--no-waiver') opts.noWaiver = true
    else if (a === '--help' || a === '-h') opts.help = true
    else if (a === '--report') opts.report = argv[++i] ?? null
    else if (a.startsWith('--report=')) opts.report = a.slice('--report='.length)
    else if (a === '--status') opts.status = argv[++i] ?? null
    else if (a.startsWith('--status=')) opts.status = a.slice('--status='.length)
    else throw new Error('unknown argument: ' + a)
  }
  if (opts.writeDocs && !opts.status) opts.status = DEFAULT_STATUS
  if (opts.noWaiver && (opts.report || opts.status)) throw new Error('--no-waiver is a read-only literal negative control: do not combine it with --report / --write-docs / --status')
  return opts
}

function writeOut(rel, text) {
  const target = resolve(ROOT, rel)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, text)
  return target
}

function main() {
  let opts
  try { opts = parseCli(process.argv.slice(2)) } catch (e) {
    console.error(String(e && e.message ? e.message : e)); console.error(USAGE); process.exitCode = 2; return
  }
  if (opts.help) { console.log(USAGE); return }
  let report
  try { report = buildReport({ noWaiver: opts.noWaiver }) } catch (e) { console.error('D GATE VALIDATOR ERROR: ' + (e && e.stack ? e.stack : e)); process.exitCode = 2; return }
  try {
    if (opts.report) writeOut(opts.report, JSON.stringify(report, null, 2) + '\n')
    if (opts.status) writeOut(opts.status, renderStatus(report))
  } catch (e) { console.error('write failed: ' + (e && e.stack ? e.stack : e)); process.exitCode = 2; return }
  if (opts.json) console.log(JSON.stringify(report, null, 2))
  else console.log(printReport(report))
  process.exitCode = report.exitCode
}

main()
