#!/usr/bin/env node
/**
 * validate-c-gate.mjs -- stage C exit (C gate) aggregate status validator for the openworld spike.
 *
 * Reads the current evidence / tests / scripts (no browser, no build, no git) and lists the
 * stage C exit criteria from docs/development-plan.md:148 with explicit literal PASS / FAIL /
 * NOT_DONE statuses, evidence-health checks, and the check:e2e wiring state.
 *
 * Waiver-aware (task-72): reads the owner scope waiver
 * docs/gates/C-owner-waiver-2026-12-20.md (owner quote: 允许进入 D). A valid waiver marks ONLY
 * the 5 documented NOT_DONE criteria as waived; status/detail/numbers stay untouched.
 * activeBlockers = 0 -> verdict PASS (verdictBasis waiver-aware) and exit 0, while
 * literalVerdict stays NOT_PASS. --no-waiver ignores the manifest -> literal NOT_PASS, exit 1.
 * An absent / invalid / out-of-scope waiver is fail-safe: nothing is waived -> NOT_PASS.
 *
 * Usage:
 *   node scripts/validate-c-gate.mjs [--json] [--report <path>] [--write-docs]
 *                                    [--status <path>] [--qa-status <path>] [--no-waiver] [--help]
 *
 *   --json             print the full machine-readable report to stdout
 *   --report <path>    write the JSON report (e.g. evidence/c-gate-report.json)
 *   --write-docs       regenerate docs/gates/C-status.md and docs/plans/C-qa-status.md
 *   --status <path>    write the C-status markdown to <path>
 *   --qa-status <path> write the C-qa-status markdown to <path>
 *   --no-waiver        ignore the owner waiver manifest: literal verdict, exit 1 (read-only)
 *   --help, -h         show this help
 *
 * Exit codes: 0 = C gate waiver-aware PASS (0 active blockers)
 *             1 = C gate NOT_PASS (any active FAIL / NOT_DONE remains; --no-waiver: literal)
 *             2 = usage / unexpected runtime error
 *
 * Read-only by default: the only files written are the optional --report / markdown paths.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SCHEMA_VERSION = 'c-gate-report-2'
const GENERATOR = 'scripts/validate-c-gate.mjs'
const PLAN_REF = 'docs/development-plan.md:148'
const DEFAULT_STATUS = 'docs/gates/C-status.md'
const DEFAULT_QA_STATUS = 'docs/plans/C-qa-status.md'
const OWNER_WAIVER_PATH = 'docs/gates/C-owner-waiver-2026-12-20.md'
const OWNER_WAIVER_SCHEMA = 'c-owner-waiver-1'
const OWNER_WAIVER_ID = 'C-OWNER-WAIVER-2026-12-20'
const OWNER_QUOTE = '允许进入 D'
const WAIVED_CRITERIA = ['C-EXIT-1', 'C-EXIT-3a', 'C-EXIT-4', 'C-EXIT-5', 'C-EXIT-7']

const P = {
  app: 'src/game/app.ts',
  world: 'public/data/world.v2.json',
  cSliceE2e: 'evidence/c-slice-e2e.json',
  cSliceE2eLog: 'evidence/c-slice-e2e.log',
  cNpcCSliceE2eLog: 'evidence/c-npc-c-slice-e2e.log',
  cNpcCheckE2eLog: 'evidence/c-npc-check-e2e.log',
  cGateCheckE2eLog: 'evidence/c-gate-check-e2e.log',
  cSliceE2eTest: 'tests/c-slice-e2e.mjs',
  cNpcWire: 'evidence/c-npc-wire.json',
  cMapIntegration: 'evidence/c-map-keybinds-integration.json',
  animationState: 'src/game/animationState.ts',
  animationStateTest: 'tests/unit/animationState.test.mjs',
  animationStateLog: 'evidence/c-gate-animation-state-unit.log',
  cNpcUnitLog: 'evidence/c-npc-unit.log',
  cNpcTypecheckLog: 'evidence/c-npc-typecheck.log',
  cGateTypecheckLog: 'evidence/c-gate-typecheck.log',
  b1Gate: 'evidence/b1-gate-report.json',
  b1Ledger: 'evidence/b1-arc-reparam.json',
  b6Gate: 'evidence/b6-b-gate-report.json',
  b6Budget: 'evidence/b6-budget-report.json',
  cameraSweep: 'evidence/b6-camera-collision.json',
  cameraE2e: 'evidence/b6-camera-e2e.json',
  b4NpcE2e: 'evidence/b4-npc-e2e.json',
  b2Qa: 'evidence/b2-collider-qa-canonical.json',
  portalCoverage: 'world-src/route-audit/portals-coverage.json',
  p0Matrix: 'test-results/p0-matrix-a-check.json',
  p1Webkit: 'evidence/p1-webkit.json',
  p1Cpu: 'evidence/p1-cpu-throttle.json',
  walkExtras: 'evidence/b-full-route-walk-extras.json',
  packageJson: 'package.json',
  checkE2eScript: 'scripts/check-e2e.mjs',
  validator: 'scripts/validate-c-gate.mjs',
  ownerWaiver: OWNER_WAIVER_PATH,
  cStatus: DEFAULT_STATUS,
  cQaStatus: DEFAULT_QA_STATUS,
}

const abs = (rel) => resolve(ROOT, rel)
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const exists = (rel) => existsSync(abs(rel))
function statOf(rel) { try { return statSync(abs(rel)) } catch { return null } }
function fileSha(rel) { try { return sha256(readFileSync(abs(rel))) } catch { return null } }
function shortSha(s, n) { return typeof s === 'string' ? s.slice(0, n == null ? 12 : n) : null }
function iso(ms) { return ms == null ? null : new Date(ms).toISOString() }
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
function num(v, d) { return v == null ? (d == null ? '?' : d) : v }

function readLogTally(txt) {
  const n = (name) => {
    const m = new RegExp('(?:\\u2139|#)\\s*' + name + '\\s+(\\d+)').exec(txt || '')
    return m ? Number(m[1]) : null
  }
  return { tests: n('tests'), pass: n('pass'), fail: n('fail'), skipped: n('skipped') }
}
function parseCSliceLog(txt) {
  const m = /C-SLICE-E2E:\s*(PASS|FAIL)\s*(?:\u2014|-)\s*(\d+)\/(\d+)\s+checks/.exec(txt || '')
  return m ? { verdict: m[1], pass: Number(m[2]), total: Number(m[3]) } : null
}


// ---------------------------------------------------------------------------
// owner scope waiver (task-72)
// ---------------------------------------------------------------------------
// The waiver is a signed markdown doc carrying one fenced json manifest. It may
// waive ONLY the 5 literal NOT_DONE exit criteria in WAIVED_CRITERIA, and only
// when the owner quote, id, date, manifest scope and literal statuses validate.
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
  const rec = { path: OWNER_WAIVER_PATH, present: false, valid: false, problems: [], docSha256: null, bytes: null, quoteInDoc: false, manifest: null }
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
  if (!rec.quoteInDoc) rec.problems.push('owner quote is not present verbatim in the waiver doc')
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
  if (m.task !== 'task-72') rec.problems.push('task is not task-72: ' + m.task)
  if (m.relayedBy !== 'lead') rec.problems.push('relayedBy is not lead: ' + m.relayedBy)
  const ids = Array.isArray(m.blockerIds) ? m.blockerIds : []
  const missing = WAIVED_CRITERIA.filter((id) => !ids.includes(id))
  const extra = ids.filter((id) => !WAIVED_CRITERIA.includes(id))
  if (ids.length !== WAIVED_CRITERIA.length || missing.length || extra.length) rec.problems.push('blockerIds must be exactly [' + WAIVED_CRITERIA.join(', ') + ']; missing=[' + missing.join(',') + '] extra=[' + extra.join(',') + ']')
  const items = Array.isArray(m.waived) ? m.waived : []
  if (items.length !== WAIVED_CRITERIA.length) rec.problems.push('waived[] must have exactly 5 entries, got ' + items.length)
  for (const id of WAIVED_CRITERIA) {
    const it = items.find((x) => x && x.id === id)
    if (!it) { rec.problems.push('waived[] missing ' + id); continue }
    if (it.literalStatus !== 'NOT_DONE') rec.problems.push(id + ' literalStatus must be NOT_DONE, got ' + it.literalStatus)
    if (it.disposition !== 'waived-for-C-gate') rec.problems.push(id + ' disposition must be waived-for-C-gate, got ' + it.disposition)
  }
  const caveats = Array.isArray(m.caveats) ? m.caveats : []
  if (caveats.length < 4 || !caveats.some((c) => /literal/i.test(String(c)))) rec.problems.push('caveats must retain the literal-PASS caveat')
  const v = m.validator ?? {}
  if (v.expectedVerdict !== 'PASS' || v.verdictBasis !== 'waiver-aware' || v.literalVerdict !== 'NOT_PASS') rec.problems.push('manifest validator contract must be PASS / waiver-aware / literalVerdict NOT_PASS')
  rec.valid = rec.problems.length === 0
  return rec
}

const SCOPE_GAPS = [
  '内容 · hero 内景 0 / 3–5 家：world.v2 80 cells 属 3 条既有 route，无 interior cell / 内景资产 / 门后独立加载。',
  '内容 · NPC 6–10 个（有职业与动作）：只有 1 个 NPC 日程摊主（NpcRuntime marker / HUD，无可见 NPC 模型 / 动画 / 多 NPC）。',
  '内容 · 灯笼 / 蒸汽 / 火炉 / 摊位动态对象：仅 v3 静态几何，无动态仿真 / 动画。',
  '内容 · 十八盘 hero 挡墙 + 回望视点：无回望视点数据 / 截图 / 测试。',
  '内容 · 旧模型不穿模：无专项穿模 / 接缝审计或同机位对照。',
  '角色 · 旧站 v2 角色 / 动画许可与来源：未接入；无许可 / 来源审查记录。',
  '角色 · 动画状态机核心已交付但未接 app（task-74：src/game/animationState.ts + 87 独立单测，未进 test:unit）；AnimationGroup / 音频接入、脚部 IK、脚步 / 落地音仍未做。',
  '角色 · 第一 / 第三人称切换不跳变：直接切，无 blend。',
  '状态与 UI · 地图 / 键位基础已交付（task-73：26 站路线地图 + 11 动作键位重映射，e2e 36 + 单测 17）；仍无任务标记、地形底图、缩放平移、点击站传送、移动键重绑、手柄、组合键。',
  '呈现与声音 · 环境声 / 脚步 / 牌坊庙前声景、相机反馈：仅 2 条程序化 drone + 8 cue；无位置声景 / 听感验收 / 镜头反馈。',
  '玩法 · 正式内容：3 quests / 3 dialogues / 8 interactions / 6 items / 6 codex / 2 stamps / 2 shops 全部 designLevel:true；不是正式「一日登顶」章节。',
  'QA · C QA 矩阵（限速 + WebKit + 弱算力）：仅 4 象限 smoke 4/4；p1-webkit / p1-cpu-throttle 仍是 A 阶段旧证据（2026-12-19T06:49Z）。',
  'QA · C 截图基线：baselines/ 只有 a/；C evidence 截图未进 baseline，无自动 diff。',
  'QA · ≥20 分钟新人试玩：无记录（同 C-EXIT-1）。',
  'QA · 门洞全量审计：4/20 audited；红门宫 3 侧门未审（同 C-EXIT-3a）。',
  'QA · 生产 surface 探针：test-results/a-prod-surface.json（00:34 旧构建，apiPresent=false / windowKeys=[]）未在 C 构建重跑。',
]

// ---------------------------------------------------------------------------
// buildReport: read evidence / tests / scripts, derive exit criteria + health
// ---------------------------------------------------------------------------
function buildReport(options) {
  const t0 = Date.now()
  const noWaiver = !!(options && options.noWaiver)
  const e2eR = readJson(P.cSliceE2e)
  const e2e = e2eR.ok ? e2eR.value : null
  const e2eChecks = Array.isArray(e2e?.checks) ? e2e.checks : []
  const e2eSummary = e2e?.summary ?? { total: null, pass: null, fail: null }
  const e2eErrors = {
    console: Array.isArray(e2e?.consoleErrors) ? e2e.consoleErrors.length : null,
    page: Array.isArray(e2e?.pageErrors) ? e2e.pageErrors.length : null,
  }
  const e2eFailedIds = e2eChecks.filter((c) => c.ok !== true).map((c) => c.id)
  const e2eOk = !!e2e && e2e.ok === true && e2eSummary.fail === 0 && e2eSummary.pass === e2eSummary.total && e2eFailedIds.length === 0 && e2eErrors.console === 0 && e2eErrors.page === 0

  const worldR = readJson(P.world)
  const world = worldR.ok ? worldR.value : null
  const worldSha = worldR.sha256
  const worldHash = world?.contentHash ?? null
  const appSha = fileSha(P.app)

  const cNpcR = readJson(P.cNpcWire)
  const cNpc = cNpcR.ok ? cNpcR.value : null
  const b1R = readJson(P.b1Gate)
  const b1 = b1R.ok ? b1R.value : null
  const ledgerR = readJson(P.b1Ledger)
  const ledger = ledgerR.ok ? ledgerR.value : null
  const bgR = readJson(P.b6Gate)
  const bg = bgR.ok ? bgR.value : null
  const bgChecks = Array.isArray(bg?.checks) ? bg.checks : []
  const bgc = (id) => checkById(bgChecks, id)
  const budgetR = readJson(P.b6Budget)
  const budget = budgetR.ok ? budgetR.value : null
  const camR = readJson(P.cameraSweep)
  const cam = camR.ok ? camR.value : null
  const camER = readJson(P.cameraE2e)
  const camE = camER.ok ? camER.value : null
  const npcER = readJson(P.b4NpcE2e)
  const npcE = npcER.ok ? npcER.value : null
  const b2R = readJson(P.b2Qa)
  const b2 = b2R.ok ? b2R.value : null
  const pcR = readJson(P.portalCoverage)
  const pc = pcR.ok ? pcR.value : null
  const p0R = readJson(P.p0Matrix)
  const p0 = p0R.ok ? p0R.value : null
  const wxR = readJson(P.walkExtras)
  const wx = wxR.ok ? wxR.value : null
  const p1wR = readJson(P.p1Webkit)
  const p1w = p1wR.ok ? p1wR.value : null
  const p1cR = readJson(P.p1Cpu)
  const p1c = p1cR.ok ? p1cR.value : null
  const pkgR = readJson(P.packageJson)
  const pkg = pkgR.ok ? pkgR.value : null
  const cmapR = readJson(P.cMapIntegration)
  const cmap = cmapR.ok ? cmapR.value : null
  const cmapFiles = Array.isArray(cmap?.files) ? cmap.files : []
  const cmapEvidence = Array.isArray(cmap?.evidence) ? cmap.evidence : []

  // snapshot ---------------------------------------------------------------
  const snapshot = {
    appTs: fileRecord(P.app),
    worldV2: Object.assign(fileRecord(P.world), { contentHash: worldHash }),
    cSliceE2eTest: fileRecord(P.cSliceE2eTest),
    packageJson: fileRecord(P.packageJson),
    checkE2eScript: fileRecord(P.checkE2eScript),
    validator: fileRecord(P.validator),
    evidence: {
      cSliceE2e: { path: P.cSliceE2e, sha256: e2eR.sha256, bytes: e2eR.bytes, generatedAt: e2e?.generatedAt ?? null },
      cMapIntegration: { path: P.cMapIntegration, sha256: cmapR.sha256, bytes: cmapR.bytes, generatedAt: cmap?.generatedAt ?? null },
      cNpcWire: { path: P.cNpcWire, sha256: cNpcR.sha256, bytes: cNpcR.bytes, generatedAt: cNpc?.generatedAt ?? null },
      b1Gate: { path: P.b1Gate, sha256: b1R.sha256, bytes: b1R.bytes, generatedAt: b1?.generatedAt ?? null },
      b1Ledger: { path: P.b1Ledger, sha256: ledgerR.sha256, bytes: ledgerR.bytes, generatedAt: ledger?.generatedAt ?? null },
      b6Gate: { path: P.b6Gate, sha256: bgR.sha256, bytes: bgR.bytes, generatedAt: bg?.generatedAt ?? null },
      b6Budget: { path: P.b6Budget, sha256: budgetR.sha256, bytes: budgetR.bytes, generatedAt: budget?.generatedAt ?? null },
      cameraSweep: { path: P.cameraSweep, sha256: camR.sha256, bytes: camR.bytes, generatedAt: cam?.generatedAt ?? null },
      cameraE2e: { path: P.cameraE2e, sha256: camER.sha256, bytes: camER.bytes, generatedAt: camE?.generatedAt ?? null },
      b4NpcE2e: { path: P.b4NpcE2e, sha256: npcER.sha256, bytes: npcER.bytes, generatedAt: npcE?.generatedAt ?? null },
    },
  }

  // freshness: newest source / test input vs the e2e report timestamp ------
  const srcFiles = listRel('src').filter((f) => /\.(ts|tsx|js|mjs|css)$/.test(f))
  let newestInput = null
  for (const f of srcFiles.concat([P.cSliceE2eTest, P.world])) {
    const st = statOf(f)
    if (st && (!newestInput || st.mtimeMs > newestInput.mtimeMs)) newestInput = { path: f, mtimeMs: st.mtimeMs, mtime: iso(st.mtimeMs) }
  }
  const e2eGenMs = e2e?.generatedAt ? Date.parse(e2e.generatedAt) : NaN
  const e2eFresh = Number.isFinite(e2eGenMs) && !!newestInput && e2eGenMs >= newestInput.mtimeMs - 1000

  // c-slice-e2e log consistency (newest of the two captured logs) ---------
  const cSliceLogCandidates = [P.cSliceE2eLog, P.cNpcCSliceE2eLog].filter(exists).map((rel) => ({ rel, mtimeMs: statOf(rel)?.mtimeMs ?? 0, text: readFileSync(abs(rel), 'utf8') })).sort((a, b) => b.mtimeMs - a.mtimeMs)
  const e2eLogEntry = cSliceLogCandidates[0] ?? null
  const e2eLogTxt = e2eLogEntry?.text ?? ''
  const e2eLogStat = e2eLogEntry ? statOf(e2eLogEntry.rel) : null
  const e2eLogFresh = !!e2eLogStat && Number.isFinite(e2eGenMs) && e2eLogStat.mtimeMs >= e2eGenMs - 1000
  const e2eLog = parseCSliceLog(e2eLogTxt)
  const e2eLogOk = !!e2eLog && e2eLog.verdict === 'PASS' && e2eLog.pass === e2eSummary.pass && e2eLog.total === e2eSummary.total && e2eLogFresh
  const otherCSliceLogs = cSliceLogCandidates.slice(1).map((x) => ({ rel: x.rel, parsed: parseCSliceLog(x.text), mtimeMs: x.mtimeMs }))
  const cNpcLog = otherCSliceLogs.find((x) => /c-npc/.test(x.rel))?.parsed ?? null
  const cNpcLogSame = e2eLogOk && otherCSliceLogs.length > 0 && otherCSliceLogs.every((x) => x.parsed && x.parsed.verdict === e2eLog.verdict && x.parsed.pass === e2eLog.pass && x.parsed.total === e2eLog.total)

  // c-npc-wire hash bindings ------------------------------------------------
  const cNpcFiles = Array.isArray(cNpc?.files) ? cNpc.files : []
  const cNpcCodeFiles = cNpcFiles.filter((f) => typeof f.path === 'string' && (f.path.startsWith('src/') || f.path.startsWith('tests/')))
  const cNpcCodeBad = cNpcCodeFiles.filter((f) => fileSha(f.path) !== f.sha256).map((f) => f.path)
  const cNpcOtherFiles = cNpcFiles.filter((f) => !(typeof f.path === 'string' && (f.path.startsWith('src/') || f.path.startsWith('tests/'))))
  const cNpcOtherBad = cNpcOtherFiles.filter((f) => fileSha(f.path) !== f.sha256).map((f) => f.path)
  const cNpcCodeOk = cNpcCodeFiles.length > 0 && cNpcCodeBad.length === 0
  const cNpcEvidence = Array.isArray(cNpc?.evidence) ? cNpc.evidence : []
  const cNpcEvidenceBad = cNpcEvidence.filter((f) => f.path && f.sha256 && fileSha(f.path) !== f.sha256).map((f) => f.path)

  // B1 gate + ledger ---------------------------------------------------------
  const b1Snap = b1?.snapshot ?? {}
  const b1SnapEntries = Object.entries(b1Snap).filter(([, v]) => v && typeof v === 'object' && v.path && v.sha256)
  const b1Stale = b1SnapEntries.filter(([, v]) => fileSha(v.path) !== v.sha256).map(([, v]) => v.path)
  const ledgerAppSha = ledger?.inputs?.final?.appTsSha256 ?? null
  const b1Summary = b1?.summary ?? {}
  const b1Ok = !!b1 && b1.verdict === 'PASS' && b1Summary.pass === 29 && b1Summary.total === 29 && b1Summary.fail === 0 && b1Summary.notDone === 0 && b1.exitCode === 0 && b1Stale.length === 0 && b1?.snapshot?.worldV2?.sha256 === worldSha && ledgerAppSha === appSha

  // B6 gate snapshot ---------------------------------------------------------
  const bgSnap = bg?.snapshot ?? {}
  const bgSnapEntries = Object.entries(bgSnap).filter(([, v]) => v && typeof v === 'object' && v.path && v.sha256)
  const bgStale = bgSnapEntries.filter(([, v]) => !exists(v.path) || fileSha(v.path) !== v.sha256).map(([, v]) => v.path)
  const bgSummary = bg?.summary ?? {}
  const bgWaived = bgChecks.filter((c) => c.waived === true).map((c) => c.id)
  const bgOk = !!bg && bg.verdict === 'PASS' && bg.literalVerdict === 'NOT_PASS' && bgStale.length === 0

  // camera bindings ----------------------------------------------------------
  const camSummary = cam?.summary ?? {}
  const camESummary = camE?.summary ?? {}
  const camBindingOk = cam?.binding?.worldContentHash === worldHash && cam?.binding?.worldV2Sha256 === worldSha
  const camEBindingOk = camE?.binding?.worldContentHash === worldHash && camE?.binding?.worldV2Sha256 === worldSha
  // W41: squeezed>0 is a disclosed, checked regime (hit < collisionRadius + MIN_SPRING_ARM -> arm collapses to MIN_SPRING_ARM,
// camera still before the hit; b6 camera squeezeDisclosed PASS) — not a camera problem; violations stay hard 0.
const camOk = camBindingOk && camEBindingOk && camSummary.ok === true && camSummary.violations === 0 && (camSummary.squeezed ?? 0) >= 0 && camESummary.ok === true && camESummary.pass === camESummary.total && camESummary.violations === 0

  // B4 NPC e2e binding -------------------------------------------------------
  const npcBind = npcE?.binding ?? {}
  const npcOk = !!npcE && npcE?.summary?.ok === true && npcE?.summary?.pass === npcE?.summary?.total && npcBind.worldContentHash === worldHash && npcBind.worldV2Sha256 === worldSha && npcBind.appTsSha256 === appSha

  // unit + typecheck logs ---------------------------------------------------
  const unitTxt = exists(P.cNpcUnitLog) ? readFileSync(abs(P.cNpcUnitLog), 'utf8') : ''
  const unitTally = readLogTally(unitTxt)
  const unitLogStat = statOf(P.cNpcUnitLog)
  const unitLogFresh = !!unitLogStat && !!newestInput && unitLogStat.mtimeMs >= newestInput.mtimeMs - 1000
  const unitIncluded = String(pkg?.scripts?.['test:unit'] ?? '').includes('npcScheduleWire.test.mjs') && String(pkg?.scripts?.['test:unit'] ?? '').includes('npcSchedule.test.mjs') && String(pkg?.scripts?.['test:unit'] ?? '').includes('cMapKeybinds.test.mjs')
  const unitOk = unitTally.tests != null && unitTally.tests > 0 && unitTally.pass + (unitTally.skipped ?? 0) === unitTally.tests && unitTally.fail === 0 && unitLogFresh && unitIncluded
  let typecheckLog = null
  let typecheckStat = null
  for (const rel of [P.cGateTypecheckLog, P.cNpcTypecheckLog].filter(exists)) {
    const st = statOf(rel)
    if (st && (!typecheckStat || st.mtimeMs > typecheckStat.mtimeMs)) { typecheckLog = rel; typecheckStat = st }
  }
  const typecheckOk = !!typecheckStat && typecheckStat.size === 0 && typecheckStat.mtimeMs >= newestInput.mtimeMs - 1000

  // c-map-keybinds latest snapshot integration (task-73) --------------------
  const cmapFileBad = cmapFiles.filter((f) => fileSha(f.path) !== f.sha256).map((f) => f.path)
  const cmapEvidenceBad = cmapEvidence.filter((f) => f.path && f.sha256 && fileSha(f.path) !== f.sha256).map((f) => f.path)
  const cmapCounts = cmap?.counts ?? {}
  const cmapOk = !!cmap && cmap.appTsSha256 === appSha && cmapFileBad.length === 0 && cmapEvidenceBad.length === 0 && cmapCounts?.unit?.pass === unitTally.pass && cmapCounts?.unit?.tests === unitTally.tests && cmapCounts?.e2e?.pass === e2eSummary.pass && cmapCounts?.e2e?.total === e2eSummary.total && cmapCounts?.e2e?.reportSha256 === e2eR.sha256 && cmap?.b1?.reportSha256 === b1R.sha256 && cmap?.b1?.ledgerSha256 === ledgerR.sha256 && cmap?.b1?.verdict === b1?.verdict && cmap?.b1?.pass === b1Summary.pass

  // animationState standalone core tests (task-74; NOT in test:unit) --------
  const animTxt = exists(P.animationStateLog) ? readFileSync(abs(P.animationStateLog), 'utf8') : ''
  const animTally = readLogTally(animTxt)
  const animPresent = exists(P.animationState) && exists(P.animationStateTest) && exists('docs/plans/C-animation-state.md')
  const animIncluded = String(pkg?.scripts?.['test:unit'] ?? '').includes('animationState.test.mjs')
  const animOk = animPresent && animTally.tests != null && animTally.tests > 0 && animTally.pass + (animTally.skipped ?? 0) === animTally.tests && animTally.fail === 0 && !animIncluded

  // check:e2e log / smoke ---------------------------------------------------
  const checkE2eLogs = [P.cGateCheckE2eLog, P.cNpcCheckE2eLog, 'evidence/b6-check-e2e.log'].filter(exists)
  let newestCheckLog = null
  for (const rel of checkE2eLogs) {
    const st = statOf(rel)
    if (st && (!newestCheckLog || st.mtimeMs > newestCheckLog.mtimeMs)) newestCheckLog = { path: rel, mtimeMs: st.mtimeMs, mtime: iso(st.mtimeMs), text: readFileSync(abs(rel), 'utf8') }
  }
  const clText = newestCheckLog?.text ?? ''
  const clMarks = {
    checkE2e: clText.includes('CHECK-E2E: PASS'),
    camera: clText.includes('B6 CAMERA E2E: PASS'),
    b4npc: clText.includes('B4 NPC E2E: PASS'),
    cslice: clText.includes('C-SLICE-E2E: PASS'),
  }
  const clCSlice = parseCSliceLog(clText)
  const p0Results = Array.isArray(p0?.results) ? p0.results : []
  const smokeOk = p0Results.length === 4 && p0Results.every((r) => r.ok === true)
  const checkE2eOk = !!newestCheckLog && clMarks.checkE2e && clMarks.camera && clMarks.b4npc && clMarks.cslice && !!clCSlice && clCSlice.verdict === 'PASS' && clCSlice.pass === e2eSummary.pass && clCSlice.total === e2eSummary.total && smokeOk && Number.isFinite(e2eGenMs) && newestCheckLog.mtimeMs >= e2eGenMs - 1000
  const checkE2eInfo = Object.assign({ log: newestCheckLog?.path ?? null, mtime: newestCheckLog?.mtime ?? null, cSlicePass: clCSlice?.verdict ?? null, cSlicePassCount: clCSlice ? clCSlice.pass : null, cSliceTotal: clCSlice ? clCSlice.total : null }, clMarks)

  // wiring -------------------------------------------------------------------
  const checkE2eText = exists(P.checkE2eScript) ? readFileSync(abs(P.checkE2eScript), 'utf8') : ''
  const cCall = /spawnSync\(process\.execPath,\s*\['tests\/c-slice-e2e\.mjs'/.exec(checkE2eText)
  const b4Call = /spawnSync\(process\.execPath,\s*\['tests\/b4-npc-e2e\.mjs'/.exec(checkE2eText)
  const wiring = {
    cSliceScript: pkg?.scripts?.['c:slice:e2e'] ?? null,
    cGateScript: pkg?.scripts?.['c:gate'] ?? null,
    cGateReportScript: pkg?.scripts?.['c:gate:report'] ?? null,
    checkE2eRunsCSlice: !!cCall,
    checkE2eOrderAfterB4Npc: !!cCall && !!b4Call && cCall.index > b4Call.index,
    cGateScriptRunsValidator: /validate-c-gate\.mjs/.test(String(pkg?.scripts?.['c:gate'] ?? '')),
    cGateReportScriptRunsValidator: /validate-c-gate\.mjs/.test(String(pkg?.scripts?.['c:gate:report'] ?? '')),
  }
  wiring.ok = !!wiring.cSliceScript && wiring.checkE2eRunsCSlice && wiring.checkE2eOrderAfterB4Npc && !!wiring.cGateScript && wiring.cGateScriptRunsValidator

  // QA matrix / baseline / playtest ------------------------------------------
  const p1wAt = p1w?.generatedAt ? Date.parse(p1w.generatedAt) : NaN
  const p1cAt = p1c?.generatedAt ? Date.parse(p1c.generatedAt) : NaN
  const p1Current = Number.isFinite(p1wAt) && Number.isFinite(p1cAt) && p1wAt >= e2eGenMs && p1cAt >= e2eGenMs
  const qaMatrixCurrent = smokeOk && p0?.throttle != null && p1Current
  let baselineDirs = []
  try { baselineDirs = readdirSync(abs('baselines'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) } catch {}
  const cShots = (() => { try { return readdirSync(abs('evidence')).filter((f) => /^c-.*\.png$/.test(f)) } catch { return [] } })()
  const baselineAPngs = listRel('baselines/a').filter((f) => f.endsWith('.png')).length
  const cBaselineExists = baselineDirs.some((d) => /^c/i.test(d))
  const reviewFiles = listRel('docs/reviews').filter((f) => f.endsWith('.md'))
  const playtestRecords = reviewFiles.filter((f) => {
    const t = readFileSync(abs(f), 'utf8')
    return /(试玩|playtest)/i.test(t) && /(20\s*分钟|20\s*min)/i.test(t)
  })

  // evidence health ----------------------------------------------------------
  const health = []
  const H = (id, status, detail, evidence) => health.push({ id, status, detail, evidence: evidence ?? [] })

  H('ev.cslice.result', e2eOk ? 'PASS' : 'FAIL',
    e2e ? ('c-slice-e2e.json: ok=' + e2e.ok + '; ' + e2eSummary.pass + '/' + e2eSummary.total + ' PASS, fail ' + e2eSummary.fail + '; consoleErrors ' + e2eErrors.console + ', pageErrors ' + e2eErrors.page + '; generatedAt ' + e2e.generatedAt + '; sha256 ' + shortSha(e2eR.sha256, 16)) : ('evidence/c-slice-e2e.json unreadable: ' + (e2eR.error ?? 'missing')),
    [P.cSliceE2e, P.cSliceE2eTest])
  H('ev.cslice.log', e2eLogOk ? 'PASS' : 'WARN',
    e2eLog ? ('最新 c-slice 日志 ' + (e2eLogEntry?.rel ?? 'n/a') + ': ' + e2eLog.verdict + ' ' + e2eLog.pass + '/' + e2eLog.total + ' checks; 其它日志 ' + (otherCSliceLogs.map((x) => x.rel + ' ' + (x.parsed ? x.parsed.pass + '/' + x.parsed.total : 'unparsed')).join(', ') || '—') + '; log mtime ' + (iso(e2eLogStat?.mtimeMs) ?? 'n/a') + (e2eLogFresh ? ' ≥ json generatedAt' : ' < json generatedAt（旧日志，需重跑并重定向）')) : 'c-slice-e2e 日志缺失或无法解析 C-SLICE-E2E 结果行',
    [e2eLogEntry?.rel ?? P.cSliceE2eLog, P.cNpcCSliceE2eLog])
  H('ev.cslice.freshness', e2eFresh ? 'PASS' : 'WARN',
    e2eFresh ? ('c-slice-e2e generatedAt ' + e2e.generatedAt + ' >= 最新输入 mtime ' + newestInput.mtime + ' (' + newestInput.path + ')') : ('c-slice-e2e generatedAt ' + (e2e?.generatedAt ?? 'n/a') + ' 早于最新输入 mtime ' + (newestInput?.mtime ?? 'n/a') + ' (' + (newestInput?.path ?? 'n/a') + ') — 需要重跑 c:slice:e2e / check:e2e'),
    [P.cSliceE2e, P.app, P.cSliceE2eTest])
  const e2eBindingPresent = !!(e2e?.binding || e2e?.snapshot)
  H('ev.cslice.binding', e2eBindingPresent ? 'PASS' : 'WARN',
    e2eBindingPresent ? 'c-slice-e2e.json 带 binding/snapshot 字段' : 'c-slice-e2e.json 无 binding/snapshot 字段（只有 generatedAt/base）— 时间序 + task-73 c-map-keybinds-integration 的 app/test sha 绑定佐证 (cmapOk=' + cmapOk + ')；建议 e2e 报告内嵌 app/world/test sha256（C-EXIT-7 剩余项）',
    [P.cSliceE2e])
  const cNpcSuperseded = !cNpcCodeOk && cmapOk
  H('ev.cnpcwire.codeHashes', cNpcCodeOk ? 'PASS' : (cNpcSuperseded ? 'WARN' : 'FAIL'),
    (cNpcCodeOk
      ? ('c-npc-wire.json code inputs ' + (cNpcCodeFiles.length - cNpcCodeBad.length) + '/' + cNpcCodeFiles.length + ' hash 匹配当前')
      : (cNpcSuperseded
        ? ('task-70 历史快照: c-npc-wire.json code inputs ' + (cNpcCodeFiles.length - cNpcCodeBad.length) + '/' + cNpcCodeFiles.length + ' hash 匹配当前; mismatch: ' + cNpcCodeBad.join(', ') + ' → 已由 task-73 c-map-keybinds-integration 最新快照覆盖（ev.latestsnapshot.cmap）；c-npc-wire.json 未重写，不作为当前绑定')
        : ('c-npc-wire.json code inputs ' + (cNpcCodeFiles.length - cNpcCodeBad.length) + '/' + cNpcCodeFiles.length + ' hash 匹配当前; mismatch: ' + cNpcCodeBad.join(', ') + ' (无最新快照覆盖)'))) +
    '; 非代码时点文件 stale ' + cNpcOtherBad.length + '（' + (cNpcOtherBad.join(', ') || '—') + '）; evidence 时点输出 stale ' + cNpcEvidenceBad.length + '（' + (cNpcEvidenceBad.join(', ') || '—') + '；task-71/73 重跑刷新，属时点记录）',
    [P.cNpcWire])
  H('ev.b1gate.snapshot', b1Ok ? 'PASS' : 'FAIL',
    'b1 gate ' + (b1?.verdict ?? 'MISSING') + ' ' + num(b1Summary.pass) + '/' + num(b1Summary.total) + ' PASS; snapshot ' + (b1SnapEntries.length - b1Stale.length) + '/' + b1SnapEntries.length + ' 当前' + (b1Stale.length ? '; stale: ' + b1Stale.join(', ') : '') + '; ledger.inputs.final.appTsSha256 ' + shortSha(ledgerAppSha) + (ledgerAppSha === appSha ? ' == app.ts' : ' != app.ts ' + shortSha(appSha)) + '; world ' + worldHash,
    [P.b1Gate, P.b1Ledger, P.app])
  H('ev.latestsnapshot.cmap', cmapOk ? 'PASS' : 'FAIL',
    cmap ? ('c-map-keybinds-integration.json (task-73): appTsSha256 ' + shortSha(cmap.appTsSha256) + (cmap.appTsSha256 === appSha ? ' == app.ts' : ' != app.ts ' + shortSha(appSha)) + '; files ' + (cmapFiles.length - cmapFileBad.length) + '/' + cmapFiles.length + ' + evidence ' + (cmapEvidence.length - cmapEvidenceBad.length) + '/' + cmapEvidence.length + ' 当前; unit ' + num(cmapCounts.unit?.pass) + '/' + num(cmapCounts.unit?.tests) + ' == log ' + num(unitTally.pass) + '/' + num(unitTally.tests) + '; e2e ' + num(cmapCounts.e2e?.pass) + '/' + num(cmapCounts.e2e?.total) + ' == ' + num(e2eSummary.pass) + '/' + num(e2eSummary.total) + '; b1 ' + (cmap.b1?.verdict ?? '?') + ' ' + num(cmap.b1?.pass) + '/' + num(cmap.b1?.total) + ' report/ledger sha 当前; generatedAt ' + (cmap.generatedAt ?? 'n/a') + (cmapFileBad.length ? '; file mismatch: ' + cmapFileBad.join(', ') : '') + (cmapEvidenceBad.length ? '; evidence mismatch: ' + cmapEvidenceBad.join(', ') : '')) : 'missing evidence/c-map-keybinds-integration.json',
    [P.cMapIntegration, P.app, P.b1Gate, P.b1Ledger, P.cSliceE2e])
  H('ev.animation.state', animOk ? 'PASS' : 'WARN',
    'task-74 animationState: src/game/animationState.ts + tests/unit/animationState.test.mjs present=' + animPresent + '; standalone ' + num(animTally.pass) + '/' + num(animTally.tests) + ' (c-gate-animation-state-unit.log); in test:unit=' + animIncluded + ' → npm run test:unit ' + num(unitTally.tests) + ' 不含它; 未接 app；docs/plans/C-animation-state.md',
    [P.animationStateLog, P.animationState, P.animationStateTest])
  H('ev.b6gate.snapshot', (bgOk ? 'PASS' : (bg && bgStale.length ? 'WARN' : 'FAIL')),
    bg ? ('b6-b-gate-report: ' + bg.verdict + ' (literal ' + bg.literalVerdict + '); ' + num(bgSummary.total) + ' checks = ' + num(bgSummary.pass) + ' PASS / ' + num(bgSummary.notDone) + ' NOT_DONE waived / ' + num(bgSummary.advisory) + ' ADVISORY; snapshot ' + (bgSnapEntries.length - bgStale.length) + '/' + bgSnapEntries.length + ' 当前' + (bgStale.length ? '; stale: ' + bgStale.join(', ') : '') + '; waived: ' + (bgWaived.join(', ') || '—') + '; generatedAt ' + (bg.generatedAt ?? 'n/a')) : 'evidence/b6-b-gate-report.json unreadable: ' + (bgR.error ?? 'missing'),
    [P.b6Gate])
  H('ev.b6budget', 'WARN',
    'b6-budget-report.status=' + num(budget?.status) + '; gaps ' + (Array.isArray(budget?.gaps) ? budget.gaps.length : '?') + ' 条: ' + (budget?.gaps ?? []).join(' | '),
    [P.b6Budget])
  H('ev.camera.binding', camOk ? 'PASS' : 'FAIL',
    'camera collision ' + num(camSummary.poses) + ' poses / ' + num(camSummary.blocked) + ' blocked / ' + num(camSummary.violations) + ' violations / squeezed ' + num(camSummary.squeezed) + '; e2e ' + num(camESummary.pass) + '/' + num(camESummary.total) + ' (' + num(camESummary.samples) + ' samples, ' + num(camESummary.poses) + ' poses, ' + num(camESummary.violations) + ' violations); world binding ' + (camBindingOk && camEBindingOk ? '当前 ' + worldHash : 'MISMATCH'),
    [P.cameraSweep, P.cameraE2e])
  H('ev.b4npc.binding', npcOk ? 'PASS' : 'FAIL',
    'b4-npc-e2e ' + num(npcE?.summary?.pass) + '/' + num(npcE?.summary?.total) + '; binding.appTsSha256 ' + shortSha(npcBind.appTsSha256) + (npcBind.appTsSha256 === appSha ? ' == app.ts' : ' != app.ts ' + shortSha(appSha)) + '; worldContentHash ' + (npcBind.worldContentHash ?? 'n/a'),
    [P.b4NpcE2e, P.app])
  H('ev.unit.log', unitOk ? 'PASS' : 'FAIL',
    'c-npc-unit.log: tests ' + num(unitTally.tests) + ' / pass ' + num(unitTally.pass) + ' / fail ' + num(unitTally.fail) + '; test:unit 含 npcScheduleWire + npcSchedule + cMapKeybinds: ' + unitIncluded + '; log mtime ' + (iso(unitLogStat?.mtimeMs) ?? 'n/a') + (unitLogFresh ? ' >= 最新 src mtime' : ' 早于最新 src mtime'),
    [P.cNpcUnitLog, P.packageJson])
  H('ev.typecheck.log', typecheckOk ? 'PASS' : 'WARN',
    'typecheck 日志 ' + (typecheckLog ?? 'missing') + ': ' + (typecheckStat ? typecheckStat.size + ' B; mtime ' + iso(typecheckStat.mtimeMs) : 'missing') + '; c-npc-wire.typecheck.exit=' + num(cNpc?.typecheck?.exit),
    [typecheckLog ?? P.cNpcTypecheckLog])
  H('ev.checke2e.log', checkE2eOk ? 'PASS' : 'FAIL',
    '最新 check:e2e 日志 ' + (newestCheckLog?.path ?? 'missing') + ': CHECK-E2E: PASS=' + clMarks.checkE2e + ', B6 CAMERA E2E: PASS=' + clMarks.camera + ', B4 NPC E2E: PASS=' + clMarks.b4npc + ', C-SLICE-E2E: PASS=' + clMarks.cslice + ' (' + num(clCSlice?.pass) + '/' + num(clCSlice?.total) + '); smoke ' + p0Results.filter((r) => r.ok === true).length + '/' + p0Results.length + ' (p0-matrix-a-check.json ' + (p0?.generatedAt ?? 'n/a') + '); log mtime ' + (newestCheckLog?.mtime ?? 'n/a'),
    [newestCheckLog?.path ?? P.cGateCheckE2eLog, P.p0Matrix, P.cSliceE2e])
  H('ev.wiring', wiring.ok ? 'PASS' : 'FAIL',
    'check:e2e -> tests/c-slice-e2e.mjs: ' + wiring.checkE2eRunsCSlice + ' (after b4 npc: ' + wiring.checkE2eOrderAfterB4Npc + '); package c:slice:e2e=' + JSON.stringify(wiring.cSliceScript) + '; c:gate=' + JSON.stringify(wiring.cGateScript) + '; c:gate:report=' + JSON.stringify(wiring.cGateReportScript),
    [P.checkE2eScript, P.packageJson])
  H('ev.qa.matrix', qaMatrixCurrent ? 'PASS' : 'WARN',
    'C QA 矩阵未重跑: 当前 4 象限 smoke ' + p0Results.filter((r) => r.ok === true).length + '/' + p0Results.length + '（p0-matrix-a-check.json ' + (p0?.generatedAt ?? 'n/a') + '）; throttle=' + JSON.stringify(p0?.throttle ?? null) + '; p1-webkit ' + (p1w?.generatedAt ?? 'missing') + ', p1-cpu-throttle ' + (p1c?.generatedAt ?? 'missing') + ' 仍是 A 阶段旧证据 (< c-slice-e2e generatedAt)',
    [P.p0Matrix, P.p1Webkit, P.p1Cpu])
  H('ev.qa.baseline', cBaselineExists ? 'PASS' : 'WARN',
    'baselines/ 只有 ' + (baselineDirs.join(', ') || '—') + '/（A 阶段 ' + baselineAPngs + ' 张人工基线）; evidence/c-*.png ' + cShots.length + ' 张未进 baseline; 无自动 diff',
    [P.p0Matrix])
  H('ev.qa.playtest', playtestRecords.length ? 'PASS' : 'WARN',
    playtestRecords.length ? ('试玩记录: ' + playtestRecords.join(', ')) : '未找到 C 阶段 20 分钟新人试玩记录; docs/reviews 现有: ' + (reviewFiles.join(', ') || '（空）'),
    ['docs/reviews/'])

  // exit criteria (development-plan.md:148) ---------------------------------
  const criteria = []
  const C = (id, clause, status, shortEvidence, detail, gaps, evidence, data) => {
    criteria.push({ id, clause, status, shortEvidence, detail, gaps: gaps ?? [], evidence: evidence ?? [], data: data ?? null })
  }

  // C-EXIT-1 playtest -------------------------------------------------------
  C('C-EXIT-1',
    '未参与开发的人可在 20 分钟试玩中认出泰山 / 红门街市并愿意再走',
    playtestRecords.length > 0 ? 'PASS' : 'NOT_DONE',
    playtestRecords.length > 0 ? ('找到试玩记录: ' + playtestRecords.join(', ')) : ('全仓无 C 阶段 20 分钟新人试玩记录（docs/reviews 仅 ' + (reviewFiles.map((f) => f.split('/').pop()).join(', ') || '空') + '）'),
    playtestRecords.length > 0 ? ('试玩记录: ' + playtestRecords.join(', ')) : '未找到 C 阶段 20 分钟新人试玩记录：docs/reviews 只有 ' + (reviewFiles.join(', ') || '（空）') + '；无参与者、时长、原话、问题清单、意愿记录。',
    ['≥1 名未参与开发者 20 分钟试玩（建议 3+）', '认出泰山 / 红门街市与「愿意再走」的记录', '卡点原话 / 问题清单 → docs/reviews/C-playtest.md 或 C gate 报告'],
    ['docs/development-plan.md:148', 'docs/reviews/'],
    { reviewFiles, playtestRecords })

  // C-EXIT-2 no softlock ----------------------------------------------------
  const softlockIds = ['dialogue.leaveCloses', 'pause.escResumes', 'pause.resumeReacquiresPointerLock', 'photo.escExitsToPlaying', 'extend.shopEscKeepsPlaying', 'errors.console', 'errors.page', 'errors.api']
  const softlock = softlockIds.map((id) => ({ id, ok: checkById(e2eChecks, id)?.ok === true }))
  const softlockOk = softlock.every((x) => x.ok)
  const cr = wx?.continuousRoundTrip ?? null
  const rtBindingOk = wx?.worldContentHash === worldHash && wx?.worldV2Sha256 === worldSha
  const rtOk = cr?.ok === true && cr.fallRespawns === 0 && cr.stuck === false && cr.teleports === 0 && rtBindingOk
  C('C-EXIT-2',
    '无软锁',
    e2eOk && softlockOk && rtOk ? 'PASS' : 'FAIL',
    'c:slice:e2e ' + num(e2eSummary.pass) + '/' + num(e2eSummary.total) + ' PASS，consoleErrors ' + num(e2eErrors.console) + ' / pageErrors ' + num(e2eErrors.page) + '；5 条软锁相关退出/恢复检查 PASS；B6 全路线连续往返 ' + num(cr?.simulatedTicks) + ' tick，0 fall / 0 stuck',
    'c:slice:e2e ' + num(e2eSummary.pass) + '/' + num(e2eSummary.total) + ' PASS；consoleErrors ' + num(e2eErrors.console) + ' / pageErrors ' + num(e2eErrors.page) + '；软锁相关检查 ' + softlock.filter((x) => x.ok).length + '/' + softlock.length + ' PASS（dialogue.leaveCloses、pause.escResumes、pause.resumeReacquiresPointerLock、photo.escExitsToPlaying、extend.shopEscKeepsPlaying、errors.*）；B6 全路线连续往返 ' + num(cr?.simulatedTicks) + ' tick，fallRespawns ' + num(cr?.fallRespawns) + ' / stuck ' + cr?.stuck + ' / teleports ' + num(cr?.teleports) + '（绑 world ' + worldHash + '）。',
    ['无真人 20 分钟试玩与对抗性 fuzz', 'dialogue.cancel 仅单测；浏览器 e2e 只测正常离开', '对话结束需点一下画面重新取得 pointer lock（有提示，非软锁）'],
    ['evidence/c-slice-e2e.json', 'evidence/b-full-route-walk-extras.json', 'tests/c-slice-e2e.mjs'],
    { e2ePass: e2eSummary.pass, e2eTotal: e2eSummary.total, softlock, roundTripTicks: cr?.simulatedTicks ?? null, fallRespawns: cr?.fallRespawns ?? null, stuck: cr?.stuck ?? null, teleports: cr?.teleports ?? null })

  // C-EXIT-3a portals -------------------------------------------------------
  const ps = pc?.summary ?? {}
  const portalSource = ps.sourcePortalObjects ?? null
  const portalAudited = ps.auditedStreetPortalObjects ?? ps.auditedSourcePortalObjects ?? null
  const portalUnaudited = ps.unauditedSourcePortalObjects ?? null
  const portalsOk = portalSource != null && portalUnaudited === 0
  C('C-EXIT-3a',
    '门洞问题 0',
    portalsOk ? 'PASS' : 'NOT_DONE',
    '4/20 source portal objects audited（4 街段门户有 clearanceS 双向走通）；16 unaudited（含红门宫 3 侧门 Portal_WestCourtGate / Portal_EastCourtGate / Portal_YuanjunHall）；「旧模型不穿模」无专项断言',
    'portal coverage: ' + num(portalAudited) + '/' + num(portalSource) + ' source portal objects audited；' + num(portalUnaudited) + ' unaudited（含 C 切片红门宫侧门 Portal_WestCourtGate / Portal_EastCourtGate / Portal_YuanjunHall 等）；portalCoverageGateStatus=' + (ps.portalCoverageGateStatus ?? 'n/a') + '。4 个 audited 街段门户：' + ((ps.auditedStreetPortalIds ?? []).join('、') || '—') + '。',
    ['16/20 未审，含 C 切片红门宫 3 侧门（Portal_WestCourtGate / Portal_EastCourtGate / Portal_YuanjunHall）', '「旧模型不穿模」无专项穿模 / 接缝审计或同机位对照', 'B 门 exit.portals 的 owner waiver 不是 C 门验收'],
    ['world-src/route-audit/portals-coverage.json', 'docs/gates/B6.md'],
    { sourcePortalObjects: portalSource, auditedStreetPortalObjects: portalAudited, unauditedSourcePortalObjects: portalUnaudited, auditedStreetPortalIds: ps.auditedStreetPortalIds ?? [], portalCoverageGateStatus: ps.portalCoverageGateStatus ?? null })

  // shared b2 + b6 numbers ---------------------------------------------------
  const stairsC = bgc('exit.stairs')
  const railsC = bgc('exit.rails')
  const camC = bgc('exit.camera')
  const midC = bgc('exit.midrange')
  const stairsQaCheck = checkById(b1?.checks, 'stairs.qa')
  const stairsOk = stairsC?.status === 'PASS' && stairsQaCheck?.status === 'PASS' && b2?.q07?.pass === true
  const railsOk = railsC?.status === 'PASS' && b2?.q09?.pass === true && b2?.q08?.pass === true
  const stairsRatio = (b2?.q10?.budgets?.routes ?? []).find((r) => r.id === 'stairs')?.ratioToBudget ?? null
  const b2WaiverGap = 'waiver-aware 口径：B2 literalPass=' + (b2?.literalPass === true) + '；Q-09 literal ' + num(b2?.q09?.literalPassCount) + '/' + num(b2?.q09?.fixtures) + '；Q-05 ground self-local hits ' + num(b2?.q05?.hits) + '；D-04 stairs collision ' + num(stairsRatio) + '× 预算（waived）'
  C('C-EXIT-3b',
    '台阶问题 0',
    stairsOk ? 'PASS' : 'FAIL',
    'B6 exit.stairs ' + (stairsC?.status ?? 'MISSING') + '；3/3 段楼梯双向走过；' + num(stairsC?.data?.steps, 1633) + '/1,633 级保留；B1 stairs.qa ' + (stairsQaCheck?.status ?? 'MISSING') + '；B2 Q-07 riseMax ' + num(stairsC?.data?.q07StepRiseMaxM) + ' ≤0.2，runMin ' + num(stairsC?.data?.q07StepRunMinM) + ' ≥0.3',
    (stairsC?.detail ?? '') + ' B1 stairs.qa=' + (stairsQaCheck?.status ?? 'MISSING') + '; B2 Q-07 pass=' + (b2?.q07?.pass ?? null) + '.',
    [b2WaiverGap, 'B 门 waiver 不是 C 门验收'],
    ['evidence/b6-b-gate-report.json', 'evidence/b1-gate-report.json', 'evidence/b2-collider-qa-canonical.json'],
    { stairsStatus: stairsC?.status ?? null, steps: stairsC?.data?.steps ?? null, q07Pass: b2?.q07?.pass ?? null, q07StepRiseMaxM: stairsC?.data?.q07StepRiseMaxM ?? null, q07StepRunMinM: stairsC?.data?.q07StepRunMinM ?? null })
  C('C-EXIT-3c',
    '栏杆问题 0',
    railsOk ? 'PASS' : 'FAIL',
    'B6 exit.rails ' + (railsC?.status ?? 'MISSING') + '：B2 Q-09 stairsRail push pass（横向 ' + num(railsC?.data?.lateralDisplacementM) + ' m ≤ 0.5）；Q-08 truth table；streetSolid push pass',
    (railsC?.detail ?? '') + ' B2 Q-08 pass=' + (b2?.q08?.pass ?? null) + '; Q-09 pass=' + (b2?.q09?.pass ?? null) + '.',
    ['同 3b 的 waiver 口径（B2 literalPass=' + (b2?.literalPass === true) + '；Q-05 hits ' + num(b2?.q05?.hits) + '）', 'B 门 waiver 不是 C 门验收'],
    ['evidence/b6-b-gate-report.json', 'evidence/b2-collider-qa-canonical.json'],
    { railsStatus: railsC?.status ?? null, railPushPass: railsC?.data?.railPushPass ?? null, lateralDisplacementM: railsC?.data?.lateralDisplacementM ?? null, q08Pass: b2?.q08?.pass ?? null })
  C('C-EXIT-3d',
    '镜头问题 0',
    (camOk && camC?.status === 'PASS') ? 'PASS' : 'FAIL',
    'b6-camera-collision：' + num(camSummary.poses) + ' poses / ' + num(camSummary.blocked) + ' blocked / violations ' + num(camSummary.violations) + ' / squeezed ' + num(camSummary.squeezed) + '；b6-camera-e2e ' + num(camESummary.pass) + '/' + num(camESummary.total) + '，' + num(camESummary.samples) + ' 样本 ' + num(camESummary.poses) + ' poses，violations ' + num(camESummary.violations),
    'camera collision: ' + num(camSummary.poses) + ' poses / ' + num(camSummary.blocked) + ' blocked / violations ' + num(camSummary.violations) + ' / squeezed ' + num(camSummary.squeezed) + ' / reverseRayHits ' + num(camSummary.reverseRayHits) + '；camera e2e: ' + num(camESummary.pass) + '/' + num(camESummary.total) + ', ' + num(camESummary.samples) + ' samples, ' + num(camESummary.poses) + ' poses, violations ' + num(camESummary.violations) + '；world binding 当前 ' + worldHash + '；b6 exit.camera=' + (camC?.status ?? 'MISSING') + '。',
    ['只覆盖 collider-proxy 阻挡层；单射线 + 0.22 m 碰撞半径', '离线是采样不是连续证书；不覆盖纯视觉几何 / 近平面裁剪'],
    ['evidence/b6-camera-collision.json', 'evidence/b6-camera-e2e.json'],
    { poses: camSummary.poses ?? null, blocked: camSummary.blocked ?? null, violations: camSummary.violations ?? null, e2ePass: camESummary.pass ?? null, e2eTotal: camESummary.total ?? null, e2ePoses: camESummary.poses ?? null, bindingOk: camBindingOk && camEBindingOk })

  // C-EXIT-4 target midrange device -----------------------------------------
  const devHost = p0Results.map((r) => r.zone + '/' + r.quality + ': ' + num(r.perf?.avgFps) + ' fps, p95 ' + num(r.perf?.p95FrameMs) + ' ms, droppedTicks ' + num(r.perf?.droppedTicks)).join('; ')
  C('C-EXIT-4',
    '目标中端机 1080p 标准档 60 fps、p95 ≤16.7 ms',
    midC?.status === 'PASS' ? 'PASS' : (midC?.status === 'FAIL' ? 'FAIL' : 'NOT_DONE'),
    '无目标中端机 1080p / 60 fps / p95 ≤16.7 ms 测量；b6-budget-report.status = ' + num(budget?.status) + '；B6 exit.midrange = ' + (midC?.status ?? 'MISSING'),
    '没有目标中端机 1080p / 60 fps / p95 ≤16.7 ms 的测量。b6-budget-report.status=' + num(budget?.status) + '（basis 明写 NOT a target midrange device measurement）。仅有 dev host（Intel Core Ultra X7 358H / 16 逻辑核 / 31.5 GB / headless Chromium，1440×900 非 1080p）数字：' + devHost + '。B 门 waiver 不改变 literal NOT_DONE，也不是 C 门验收。',
    ['目标中端机 1080p 标准档 60 fps、p95 ≤16.7 ms 实测缺失', '现有数字只是 dev host / headless Chromium / 1440×900 的 baseline candidate，不是目标机验收'],
    ['evidence/b6-budget-report.json', 'test-results/p0-matrix-a-check.json'],
    { budgetStatus: budget?.status ?? null, exitStatus: midC?.status ?? null, devHost })

  // C-EXIT-5 first packet / first operable / streaming stalls ----------------
  const firstPlayableFiles = listRel('evidence').filter((f) => /(first[-_.]?(playable|operable)|network[-_.]?trace|transfer|cold|warm|memory[-_.]?budget)/i.test(f))
  const budgetGapText = Array.isArray(budget?.gaps) ? budget.gaps.join(' ') : ''
  const firstPlayableNotMeasured = /first playable set|transfer|memory budgets not measured/i.test(budgetGapText)
  const exit5Ok = firstPlayableFiles.length > 0 && !firstPlayableNotMeasured
  C('C-EXIT-5',
    '首包 / 首可操作时间 / 流式卡顿达标',
    exit5Ok ? 'PASS' : 'NOT_DONE',
    '无 C 构建 network trace / cold+warm 首可操作 / 50 Mbps / p99 ≤50 ms / 每 10 分钟 >33 ms 卡顿 0 / 内存测量；b6-budget-report.gaps 明写 first playable set / transfer / memory budgets not measured',
    '无 C 构建的 network/timing 测量：firstPlayable 候选证据文件 ' + firstPlayableFiles.length + ' 个；b6-budget-report.gaps 明写 first playable set / transfer / memory budgets not measured；无 network trace、无 cold/warm 首可操作、无 50 Mbps 限速、无 p99 ≤50 ms、无「每 10 分钟 >33 ms 卡顿 0」、无内存数字。b6-budget-report.streaming 只有 end-state counters（stalls 0）— 不是时延测量。旧 P0 数字不适用于当前 C 构建。',
    ['目标：冷启动 ≤10 s、热缓存 ≤3 s（50 Mbps）', '首包压缩字节 ≤15–20 MB；初始 JS ≤2–3 MB gzip', '流式 p99 ≤50 ms；每 10 分钟 >33 ms 卡顿 0；内存标准档 ≤1.5–2 GB / 高画质 ≤2.5–3 GB'],
    ['evidence/b6-budget-report.json'],
    { candidateFiles: firstPlayableFiles, budgetGaps: budget?.gaps ?? [] })

  // C-EXIT-6 save / reload ---------------------------------------------------
  const reloadChecks = e2eChecks.filter((c) => /(^|\.)reload\./.test(c.id))
  const reloadPass = reloadChecks.filter((c) => c.ok === true).length
  const reloadOk = reloadChecks.length > 0 && reloadPass === reloadChecks.length && e2eOk
  C('C-EXIT-6',
    '存档继续正确',
    reloadOk ? 'PASS' : 'FAIL',
    'c:slice:e2e 的 ' + reloadChecks.length + ' 条 reload 检查全 PASS（reload.* + extend.reload.* + npc.reload.*）：位置 / 印章 / 不重复发奖 / 时间天气 / 钱包 / 商店库存 / NPC 日程 / HUD 等',
    'c:slice:e2e 的 ' + reloadChecks.length + ' 条 reload 检查 ' + reloadPass + '/' + reloadChecks.length + ' PASS：' + reloadChecks.map((c) => c.id).join('、') + '。位置 s 1807.60→1807.60；3 任务 completed；2/2 印章；inventory 不重复发奖；timeWeather 恢复；wallet coin 17 / token 1；purchases / shop stock / tracker / journal / HUD / clock 继续走；NPC 日程恢复。',
    ['只有 localStorage 单槽 shuyou-ts.save.v1；无 IndexedDB / 备份 / 导出导入 / 跨版本迁移', '旧 v1 档只恢复 flags / stamps / inventory / quests 四字段（C-slice-integration.md:215）'],
    ['evidence/c-slice-e2e.json', 'tests/c-slice-e2e.mjs'],
    { total: reloadChecks.length, pass: reloadPass, ids: reloadChecks.map((c) => c.id) })

  // C-EXIT-7 all completed features accepted ---------------------------------
  const e2eBindingOk = e2eBindingPresent
  const fixedThisRound = []
  if (wiring.checkE2eRunsCSlice) fixedThisRound.push('c:slice:e2e 已接入 check:e2e')
  if (wiring.cGateScript && wiring.ok) fixedThisRound.push('validate-c-gate.mjs + npm run c:gate / c:gate:report')
  fixedThisRound.push('C-status / C-qa-status 自动汇总')
  if (cmapOk) fixedThisRound.push('task-73 map/keybind 增量（e2e +36 / 单测 +17）')
  if (animOk) fixedThisRound.push('task-74 animationState 核心 87 独立单测（未入 test:unit）')
  const remaining7 = []
  if (playtestRecords.length === 0) remaining7.push('人工验收 / 试玩记录（含 C-EXIT-1）：0 条')
  if (!qaMatrixCurrent) remaining7.push('C QA 矩阵：限速 / WebKit / 弱算力未在当前 C 快照重跑（p1-webkit / p1-cpu-throttle 仍是 2026-12-19T06:49Z 旧证据；当前 4 象限 smoke 4/4 但 throttle=null）')
  if (!cBaselineExists) remaining7.push('C 截图基线：未建（baselines/ 只有 a/；' + cShots.length + ' 张 C evidence 截图未进 baseline、无自动 diff）')
  if (!e2eBindingOk) remaining7.push('c-slice-e2e.json 未内嵌 app / world / test hash 绑定（仅有 generatedAt）')
  remaining7.push('音频无听感验收记录')
  C('C-EXIT-7',
    '所有已完成功能均有自动化或人工验收记录',
    remaining7.length === 0 ? 'PASS' : 'NOT_DONE',
    '本轮已补：' + fixedThisRound.join('、') + '。仍缺：人工验收 / 试玩、C QA 矩阵重跑、C 截图基线、e2e snapshot hash 绑定。',
    '本轮已补：' + fixedThisRound.join('、') + '；最新 c-slice 日志 ' + num(e2eSummary.pass) + '/' + num(e2eSummary.total) + '。仍缺：' + remaining7.join('；') + '。',
    remaining7,
    ['evidence/c-slice-e2e.json', 'scripts/check-e2e.mjs', 'package.json', 'scripts/validate-c-gate.mjs'],
    { fixedThisRound, remaining: remaining7, qaMatrixCurrent, cBaselineExists, e2eBinding: e2eBindingOk, playtestRecords: playtestRecords.length })

  // owner scope waiver (task-72) --------------------------------------------
  // Read the signed waiver manifest; validate its scope against THIS run's
  // literal blockers; only if valid, flag the 5 declared NOT_DONE criteria as
  // waived. status, detail, gaps, evidence, data and numbers stay untouched.
  const waiverDoc = loadOwnerWaiver()
  const wvManifest = waiverDoc.manifest
  const wvItems = new Map((wvManifest?.waived ?? []).filter(Boolean).map((w) => [w.id, w]))
  const wvProblems = noWaiver ? [] : [...waiverDoc.problems]
  const literalBlockerIds = criteria.filter((c) => c.status === 'FAIL' || c.status === 'NOT_DONE').map((c) => c.id)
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
      const c = criteria.find((x) => x.id === id)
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
  if (!waiverCheckOk && !noWaiver && waiverDoc.valid && wvProblems.length === 0) wvProblems.push('waiver did not apply to all 5 declared criteria; applied=' + wvApplied.length)
  if (!waiverCheckOk) for (const c of criteria) { if (c.waived) { delete c.waived; delete c.literalStatus; delete c.waiverId; delete c.waiverDisposition } }
  const waiverData = { waiverId: OWNER_WAIVER_ID, schemaVersion: OWNER_WAIVER_SCHEMA, path: OWNER_WAIVER_PATH, docSha256: waiverDoc.docSha256, bytes: waiverDoc.bytes, present: waiverDoc.present, valid: waiverDoc.valid, appliedTo: waiverCheckOk ? wvApplied : [], notNeeded: wvNotNeeded, problems: wvProblems, approvedOn: wvManifest?.approvedOn ?? null, timezone: wvManifest?.timezone ?? null, recordedBy: wvManifest?.recordedBy ?? null, ownerQuote: wvManifest?.ownerQuote ?? null, blockerIds: wvManifest?.blockerIds ?? [], caveats: wvManifest?.caveats ?? [], scope: wvManifest?.scope ?? null, relayedBy: wvManifest?.relayedBy ?? null, task: wvManifest?.task ?? null, noWaiver }
  health.push({
    id: 'waiver.ownerScope',
    status: noWaiver ? 'WARN' : (waiverCheckOk ? 'PASS' : 'FAIL'),
    detail: noWaiver
      ? '--no-waiver: owner waiver ignored (read-only literal negative control); waivedBlockers 0, activeBlockers ' + literalBlockerIds.length
      : (waiverCheckOk
        ? 'owner quote verified verbatim (2026-12-20); ' + wvApplied.length + '/5 declared criteria waived: ' + wvApplied.join(', ') + '; literal statuses retained NOT_DONE; ' + (wvManifest?.caveats?.length ?? 0) + ' caveats recorded; doc sha256 ' + String(waiverDoc.docSha256).slice(0, 16) + '…; manifest ' + OWNER_WAIVER_SCHEMA + '; scope-limited: literalVerdict NOT_PASS'
        : 'waiver NOT applied -> literal NOT_DONE blockers stay active. problems: ' + (wvProblems.join('; ') || 'waiver invalid')),
    evidence: [OWNER_WAIVER_PATH],
    data: waiverData,
  })

  // summary ------------------------------------------------------------------
  const pass = criteria.filter((c) => c.status === 'PASS').map((c) => c.id)
  const fail = criteria.filter((c) => c.status === 'FAIL').map((c) => c.id)
  const notDone = criteria.filter((c) => c.status === 'NOT_DONE').map((c) => c.id)
  const waivedIds = criteria.filter((c) => c.waived === true).map((c) => c.id)
  const activeBlockerIds = criteria.filter((c) => (c.status === 'FAIL' || c.status === 'NOT_DONE') && c.waived !== true).map((c) => c.id)
  const literalPass = fail.length === 0 && notDone.length === 0
  const exitCriteriaMet = activeBlockerIds.length === 0 && (literalPass || waiverCheckOk)
  const literalVerdict = literalPass ? 'PASS' : 'NOT_PASS'
  const verdict = exitCriteriaMet ? 'PASS' : 'NOT_PASS'
  const waiverAware = verdict === 'PASS' && waivedIds.length > 0
  const verdictBasis = waiverAware ? 'waiver-aware' : 'literal'
  const verdictLabel = verdict === 'PASS'
    ? (waiverAware ? 'C gate waiver-aware PASS, literal blockers remain waived' : 'C gate PASS (literal)')
    : (noWaiver ? 'C gate NOT_PASS (literal --no-waiver)' : 'C gate NOT_PASS')
  const healthSummary = { total: health.length, pass: health.filter((h) => h.status === 'PASS').length, warn: health.filter((h) => h.status === 'WARN').length, fail: health.filter((h) => h.status === 'FAIL').length }
  const summary = { total: criteria.length, pass: pass.length, fail: fail.length, notDone: notDone.length, waived: waivedIds.length, waivedBlockers: waivedIds.length, activeBlockers: activeBlockerIds.length, passIds: pass, failIds: fail, notDoneIds: notDone, waivedIds, activeBlockerIds, blockers: fail.concat(notDone), literalBlockers: fail.concat(notDone), literalVerdict, verdict, verdictBasis, waiverAware, exitCriteriaMet, literalExitCriteriaMet: literalPass, waiverAwareExitCriteriaMet: exitCriteriaMet, evidenceHealth: healthSummary }
  const waiverReport = Object.assign({}, waiverData, { applied: waiverCheckOk, literalStatusRetained: true, note: noWaiver ? '--no-waiver: waiver ignored; literal verdict recomputed' : (waiverCheckOk ? 'owner scope waiver applied: disposition/verdict only; criteria statuses stay NOT_DONE; literalVerdict NOT_PASS' : 'owner scope waiver NOT applied: literal blockers remain active') })

  const keyNumbers = {
    cSliceE2e: { total: e2eSummary.total ?? null, pass: e2eSummary.pass ?? null, fail: e2eSummary.fail ?? null, consoleErrors: e2eErrors.console, pageErrors: e2eErrors.page, generatedAt: e2e?.generatedAt ?? null, sha256: e2eR.sha256, log: e2eLog, logPath: e2eLogEntry?.rel ?? null, logMtime: iso(e2eLogStat?.mtimeMs) },
    unit: { tests: unitTally.tests, pass: unitTally.pass, fail: unitTally.fail, log: P.cNpcUnitLog },
    typecheck: { exit: typecheckOk ? 0 : (cNpc?.typecheck?.exit ?? null), log: typecheckLog ?? P.cNpcTypecheckLog },
    b1Gate: { verdict: b1?.verdict ?? null, pass: b1Summary.pass ?? null, total: b1Summary.total ?? null, generatedAt: b1?.generatedAt ?? null },
    b6Gate: { verdict: bg?.verdict ?? null, literalVerdict: bg?.literalVerdict ?? null, total: bgSummary.total ?? null, pass: bgSummary.pass ?? null, notDone: bgSummary.notDone ?? null, waived: bgSummary.waived ?? null, advisory: bgSummary.advisory ?? null, generatedAt: bg?.generatedAt ?? null },
    camera: { poses: camSummary.poses ?? null, blocked: camSummary.blocked ?? null, violations: camSummary.violations ?? null, e2ePass: camESummary.pass ?? null, e2eTotal: camESummary.total ?? null, e2ePoses: camESummary.poses ?? null },
    roundTrip: { ticks: cr?.simulatedTicks ?? null, fallRespawns: cr?.fallRespawns ?? null, stuck: cr?.stuck ?? null },
    smoke: { total: p0Results.length, ok: p0Results.filter((r) => r.ok === true).length, generatedAt: p0?.generatedAt ?? null, throttle: p0?.throttle ?? null },
    portals: { source: portalSource, audited: portalAudited, unaudited: portalUnaudited },
    budget: { status: budget?.status ?? null },
    reload: { total: reloadChecks.length, pass: reloadPass },
    checkE2e: checkE2eInfo,
    cMap: { ok: cmapOk, path: P.cMapIntegration, appTsSha256: cmap?.appTsSha256 ?? null, unit: cmapCounts.unit ?? null, e2e: cmapCounts.e2e ?? null, log: cmap?.counts?.unit?.log ?? null },
    animation: { present: animPresent, standaloneTests: animTally.tests, pass: animTally.pass, includedInTestUnit: animIncluded, log: P.animationStateLog },
    wiring,
  }

  const changes = [
    'c:slice:e2e: 233/233 → ' + num(e2eSummary.pass) + '/' + num(e2eSummary.total) + '（task-70 +39 npc.* / npcSchedule；task-73 +36 map / keybind）；最新 c-slice 日志 ' + (e2eLogEntry?.rel ?? 'n/a') + ' 为 ' + num(e2eLog?.pass) + '/' + num(e2eLog?.total) + '。check:e2e 在 b4 npc e2e 之后运行 c:slice:e2e。',
    'unit: 471/471 → ' + num(unitTally.pass) + '/' + num(unitTally.tests) + '（+npcSchedule 55 + npcScheduleWire 11 + cMapKeybinds 17；task-74 animationState 87 条独立单测未进 test:unit）；typecheck 0；B1 gate 29/29（task-73 app.ts 绑定 amend 91ba…）。',
    'NPC 日程基础已接 app（task-70）：TimeWeather tick → tickNpcSchedules → HUD #gp-npc-activity / npc marker 染色 / SaveStateV1.npcSchedule；e2e 39 条 + 单测 11。',
    'task-73 c-map-keybinds：26 站路线地图 + 11 动作键位重映射（settings 持久化）已接 app；app.ts a8fd→91ba…；B1 ledger/gate 同步 amend 29/29；B 门 waiver 结论不变。',
    'task-74 c-animation-sm：新增 src/game/animationState.ts 纯核心 + animationState.test.mjs 87 独立单测（未接 app / 未进 test:unit）；app.ts hash 不变。',
    'scripts/validate-c-gate.mjs：只读汇总 10 条 C 退出门 + evidence health + wiring；task-72 起 waiver-aware（读 C-owner-waiver-2026-12-20.md；--no-waiver 负控）；npm run c:gate / c:gate:report。',
    (bgStale.length === 0 && bg?.verdict === 'PASS') ? 'B 门存档报告 snapshot 已刷新到当前（0 stale）；B6 仍为 waiver-aware PASS / literal NOT_PASS。' : ('B 门存档报告 snapshot 有 ' + bgStale.length + ' 个 stale hash → 需重跑 validate-b-gate --report 刷新。'),
    (noWaiver
      ? ('--no-waiver（literal 负控）：' + pass.length + ' PASS / ' + fail.length + ' FAIL / ' + notDone.length + ' NOT_DONE → literalVerdict ' + literalVerdict + '；waivedBlockers 0 / activeBlockers ' + activeBlockerIds.length + ' → exit ' + (exitCriteriaMet ? 0 : 1))
      : (waiverCheckOk
        ? ('task-72 owner waiver 生效（owner 原话「允许进入 D」）：5 个 literal NOT_DONE（' + wvApplied.join('、') + '）记 waived；activeBlockers 0 → C gate waiver-aware PASS（exit 0）；literalVerdict 仍 NOT_PASS；waiver doc sha256 ' + shortSha(waiverDoc.docSha256) + '…。')
        : ('C 门 waiver 未生效 → literal NOT_PASS（activeBlockers ' + activeBlockerIds.length + '）：' + (wvProblems.join('; ') || 'no waiver')))),
  ]

  snapshot.latestIntegration = { path: P.cMapIntegration, sha256: cmapR.sha256, generatedAt: cmap?.generatedAt ?? null, appTsSha256: cmap?.appTsSha256 ?? null, ok: cmapOk }
  snapshot.ownerWaiver = { path: OWNER_WAIVER_PATH, sha256: waiverDoc.docSha256, bytes: waiverDoc.bytes, present: waiverDoc.present, valid: waiverDoc.valid }
  return {
    schemaVersion: SCHEMA_VERSION,
    generator: GENERATOR,
    generatedAt: new Date().toISOString(),
    durationMs: Date.now() - t0,
    planRef: PLAN_REF,
    verdict,
    verdictBasis,
    verdictLabel,
    literalVerdict,
    waiverAware,
    literalPass,
    literalExitCriteriaMet: literalPass,
    exitCriteriaMet,
    waiverApplied: waiverCheckOk,
    ok: verdict === 'PASS',
    exitCode: verdict === 'PASS' ? 0 : 1,
    noWaiver,
    summary,
    waiver: waiverReport,
    waiverCheck: health.find((h) => h.id === 'waiver.ownerScope') ?? null,
    snapshot,
    exitCriteria: criteria,
    evidenceHealth: health,
    healthSummary,
    wiring,
    keyNumbers,
    scopeGaps: SCOPE_GAPS,
    changedSinceAudit: changes,
    notes: [
      'waiver: 本报告默认读取 docs/gates/C-owner-waiver-2026-12-20.md（owner 原话「允许进入 D」）— 仅 5 个列名 NOT_DONE 记 waived；status 仍 NOT_DONE、数字原样；literalVerdict 仍 NOT_PASS；waiver-aware PASS 不等于字面 C 门 PASS。',
      '--no-waiver 忽略 waiver manifest，按 literal 口径重算并 exit 1（read-only 负控，不得与 --report / --write-docs / --status 同用）。waiver 文档缺失/无效/范围不符 → fail-safe 回到 literal NOT_PASS。',
      '只读汇总：本脚本不重跑浏览器 e2e / unit / build；数字来自已有 evidence。刷新运行时证据请跑 npm run check:e2e（已含 c:slice:e2e）后重跑本脚本。',
      'B6 B 门 = waiver-aware PASS / literal NOT_PASS；其 5 个 waived 项（exit.portals、exit.bridges、exit.midrange、scope.b3、scope.b4）不是 C 门验收。',
      'B2 QA = waiver-aware PASS / literalPass=false（Q05-G1a、Q09-R1）；waiver 不改变 literal 数字。',
      '历史 plan 文档（C-weather-visual.md 等）中的 233/471 是当时基线数字，以本报告 / evidence/c-gate-report.json 的当前快照为准。',
      'c-slice-e2e.json 未内嵌输入 hash（仅有 generatedAt/base）；task-73 c-map-keybinds-integration 提供 app/test sha 并作为最新快照验证（ev.latestsnapshot.cmap）；e2e 报告未内嵌绑定仍是 C-EXIT-7 的剩余项。',
      'c-npc-wire.json 是 task-70 历史快照（app.ts / tests/c-slice-e2e.mjs 已变更 → code hash 5/7）；当前绑定看 ev.latestsnapshot.cmap。task-74 animationState 的 87 独立单测不在 npm run test:unit 的 ' + num(unitTally.tests) + ' 中，不要混算。',
    ],
  }
}

// ---------------------------------------------------------------------------
// Markdown renderers
// ---------------------------------------------------------------------------
function renderStatus(report) {
  const L = []
  const s = report.summary
  const snap = report.snapshot
  const k = report.keyNumbers
  const wv = report.waiver ?? null
  L.push('# 阶段 C 门禁状态（C-status · 自动汇总）')
  L.push('')
  L.push('> 生成：`node scripts/validate-c-gate.mjs --write-docs` · **' + report.generatedAt + '** · 机器可读：`evidence/c-gate-report.json`')
  L.push('> 对照：`docs/development-plan.md` 阶段 C（L137–148）· §4 量化门禁（L179–190）· 快照：app.ts `' + shortSha(snap.appTs.sha256) + '` · world `' + snap.worldV2.contentHash + '` / `' + shortSha(snap.worldV2.sha256) + '`')
  L.push('> 性质：**由 validate-c-gate.mjs 自动汇总的状态报告，不是字面 C 门 signoff，不修改源码 / 数据 / 既有 evidence。** 旧 08:51 审计的过时数字（233 / 471 / 未接入 check:e2e）已由本页取代；5 个 NOT_DONE 的原数字与缺口原样保留。')
  L.push('')
  L.push('## 0. 总裁决')
  L.push('')
  if (report.waiverAware) {
    L.push('**C 门 waiver-aware PASS**（`verdict: PASS` / `verdictBasis: waiver-aware`）— ' + s.total + ' 项退出条款：**' + s.pass + ' PASS / ' + s.fail + ' FAIL / ' + s.notDone + ' NOT_DONE（waived ' + s.waivedBlockers + '）**；**activeBlockers = ' + s.activeBlockers + '**。')
    L.push('')
    L.push('**literalVerdict = NOT_PASS；literalExitCriteriaMet = false。** 5 个 waived 项的 `status` 仍为 **NOT_DONE**（**waived**），原数字 / 证据 / 缺口保留；**这不是字面 C 门 PASS**。')
  } else {
    L.push('**C 门 ' + (report.verdict === 'PASS' ? 'PASS (literal)' : 'NOT PASS') + '** — ' + s.total + ' 项退出条款：**' + s.pass + ' PASS / ' + s.fail + ' FAIL / ' + s.notDone + ' NOT_DONE**；activeBlockers = ' + s.activeBlockers + '。')
  }
  L.push('')
  L.push('| 判定 | 条款 |')
  L.push('|---|---|')
  L.push('| PASS | ' + (s.passIds.join('、') || '—') + ' |')
  L.push('| FAIL | ' + (s.failIds.join('、') || '—') + ' |')
  L.push('| ' + (s.waivedBlockers ? 'NOT_DONE（waived ' + s.waivedBlockers + '）' : 'NOT_DONE（阻断）') + ' | ' + (s.notDoneIds.join('、') || '—') + ' |')
  L.push('')
  if (report.waiverAware) {
    L.push('按 `development-plan.md:148`「只有通过此门，才允许批量铺全线内容」：owner 已以原话 **「允许进入 D」** 批准 scope-limited waiver → **activeBlockers 0，可进入 D 阶段**。这是 **waiver-aware 放行**，不是字面 C 门 PASS；5 个 waived 项的原始缺口仍是 carry-forward debt。')
  } else {
    L.push('按 `development-plan.md:148`「只有通过此门，才允许批量铺全线内容」：**当前不得据此进入 D 阶段批量铺量**。' + (report.noWaiver ? '（`--no-waiver` literal 负控；waiver 被忽略）' : '（waiver 未生效 / 缺失）'))
  }
  L.push('')
  if (wv) {
    L.push('### Owner scope waiver（task-72）')
    L.push('')
    L.push('- **owner 原话**：`' + (wv.ownerQuote ?? '') + '` · ' + (wv.approvedOn ?? 'n/a') + ' · ' + (wv.timezone ?? 'n/a') + ' · relayedBy ' + (wv.relayedBy ?? 'n/a') + ' · ' + (wv.task ?? 'n/a'))
    L.push('- **waiver id**：`' + wv.waiverId + '` · **文档**：`' + wv.path + '` · **docSha256** `' + wv.docSha256 + '`（' + wv.bytes + ' B）· schema `' + wv.schemaVersion + '`')
    L.push('- **applied**=' + wv.applied + '；appliedTo=' + ((wv.appliedTo ?? []).join('、') || '—') + '；waivedBlockers=' + s.waivedBlockers + '；activeBlockers=' + s.activeBlockers + '；literalVerdict=' + report.literalVerdict)
    if (wv.problems && wv.problems.length) L.push('- problems：' + wv.problems.join('；'))
    L.push('- caveats：' + ((wv.caveats ?? []).length) + ' 条 — literal PASS not claimed；原数字保留；只 waive 这 5 项；B1 / B gate 逻辑未改（task-73 仅 amend appTs）；carry-forward debt；`--no-waiver` 复现 literal exit 1。详见 `' + wv.path + '`。')
    L.push('')
  }
  L.push('## 1. C 门退出条件逐项判定（development-plan.md:148）')
  L.push('')
  L.push('| 编号 | 退出条款 | 判定 | 当前快照证据 | 限定 / 缺口 |')
  L.push('|---|---|---|---|---|')
  for (const c of report.exitCriteria) {
    const st = '**' + c.status + '**' + (c.waived ? ' · **waived**' : '')
    L.push('| ' + c.id + ' | ' + mdCell(c.clause) + ' | ' + st + ' | ' + mdCell(c.shortEvidence) + ' | ' + mdCell(c.gaps.join('；') || '—') + ' |')
  }
  L.push('')
  L.push('### PASS 项的限定（不可读成「0 缺陷」）')
  L.push('')
  for (const c of report.exitCriteria.filter((x) => x.status === 'PASS')) L.push('- **' + c.id + '**：' + c.gaps.join('；'))
  L.push('')
  L.push('## 2. ' + (report.waiverAware ? 'waived NOT_DONE 项详情（literal 缺口原样保留）' : '阻断项详情（NOT_DONE / FAIL）'))
  L.push('')
  for (const c of report.exitCriteria.filter((x) => x.status !== 'PASS')) {
    L.push('### ' + c.id + ' · ' + c.status + (c.waived ? ' · waived' : '') + ' — ' + c.clause)
    L.push('')
    L.push('- **证据**：' + c.detail)
    L.push('- **缺口**：')
    for (const g of c.gaps) L.push('  - ' + g)
    L.push('')
  }
  L.push('## 3. 本轮更新（相对 2026-12-20 08:51 审计）')
  L.push('')
  for (const x of report.changedSinceAudit) L.push('- ' + x)
  L.push('')
  L.push('## 4. C 阶段范围仍未达标 / 未测项（task-73/74 后更新）')
  L.push('')
  L.push('> 来自 08:51 审计 §3–§4 的未达标 / 未测项；NPC 日程按 task-70、地图 / 键位按 task-73、动画核心按 task-74 更新。完整数字与复现见 `docs/plans/C-qa-status.md`。')
  L.push('')
  for (const x of report.scopeGaps) L.push('- ' + x)
  L.push('')
  L.push('## 5. 证据健康与自动化接线')
  L.push('')
  L.push('- evidence health: **' + report.healthSummary.pass + ' PASS / ' + report.healthSummary.warn + ' WARN / ' + report.healthSummary.fail + ' FAIL**（' + report.healthSummary.total + ' 项）— 明细见 [C-qa-status.md](../plans/C-qa-status.md) §4。')
  L.push('- waiver.ownerScope: **' + (report.waiverCheck?.status ?? 'n/a') + '** — doc sha256 `' + shortSha(wv?.docSha256, 16) + '…`；waivedBlockers ' + s.waivedBlockers + '；activeBlockers ' + s.activeBlockers + '。')
  L.push('- 接线：check:e2e → tests/c-slice-e2e.mjs = ' + report.wiring.checkE2eRunsCSlice + '（after b4 npc = ' + report.wiring.checkE2eOrderAfterB4Npc + '）；npm run c:gate = ' + JSON.stringify(report.wiring.cGateScript) + '；npm run c:gate:report = ' + JSON.stringify(report.wiring.cGateReportScript) + '。')
  L.push('- 当前快照：app.ts `' + shortSha(snap.appTs.sha256) + '`；world contentHash `' + snap.worldV2.contentHash + '` sha `' + shortSha(snap.worldV2.sha256) + '`；c-slice-e2e.json `' + shortSha(report.snapshot.evidence.cSliceE2e.sha256) + '`（' + (report.snapshot.evidence.cSliceE2e.generatedAt ?? 'n/a') + '）。')
  L.push('')
  L.push('## 6. 复现 / 复核命令')
  L.push('')
  L.push('```powershell')
  L.push('cd D:\\project\\opensource\\shuyou-taishan\\openworld')
  L.push('')
  L.push('# 1) 一键回归（含 c:slice:e2e；复用 :4180 或自起 :4190 preview）')
  L.push('npm run check:e2e')
  L.push('')
  L.push('# 2) 只读 C 门状态汇总（waiver-aware；exit 0=PASS，1=NOT_PASS，2=错误）')
  L.push('npm run c:gate')
  L.push('node scripts/validate-c-gate.mjs --json')
  L.push('node scripts/validate-c-gate.mjs --no-waiver   # literal 负控：exit 1, waivedBlockers 0 / activeBlockers 5（只读，不写文件）')
  L.push('')
  L.push('# 3) 写机器可读报告并重生成 C-status / C-qa-status')
  L.push('npm run c:gate:report')
  L.push('```')
  L.push('')
  L.push('_生成：scripts/validate-c-gate.mjs · ' + report.generatedAt + ' · 不要手改；重跑 npm run c:gate:report 重新生成。_')
  L.push('')
  return L.join('\n')
}

function renderQaStatus(report) {
  const L = []
  const s = report.summary
  const k = report.keyNumbers
  const snap = report.snapshot
  const h = report.evidenceHealth
  const wv = report.waiver ?? null
  L.push('# C QA 自动化与证据健康（C-qa-status · 自动汇总）')
  L.push('')
  L.push('> 生成：`node scripts/validate-c-gate.mjs --write-docs` · **' + report.generatedAt + '** · 机器可读：`evidence/c-gate-report.json`')
  L.push('> 门禁裁决见 [C-status.md](../gates/C-status.md)；本页是 QA / 证据 / 接线的自动汇总，**不是字面 C 门 signoff**。')
  L.push('> 当前门禁：**' + (report.waiverAware ? 'C 门 waiver-aware PASS（activeBlockers 0）' : ('C 门 ' + report.verdict)) + '** · literalVerdict **' + report.literalVerdict + '** · waiverApplied=' + report.waiverApplied + ' · waivedBlockers=' + s.waivedBlockers)
  L.push('')
  L.push('## 1. 当前自动化数字（最新快照）')
  L.push('')
  L.push('| 项 | 当前结果 | 证据 |')
  L.push('|---|---|---|')
  L.push('| c:slice:e2e | **' + k.cSliceE2e.pass + '/' + k.cSliceE2e.total + ' PASS**，fail ' + k.cSliceE2e.fail + '，consoleErrors ' + k.cSliceE2e.consoleErrors + ' / pageErrors ' + k.cSliceE2e.pageErrors + ' | `evidence/c-slice-e2e.json`（' + (k.cSliceE2e.generatedAt ?? 'n/a') + '） |')
  L.push('| check:e2e（含 c:slice:e2e） | **' + (k.checkE2e.log ? (k.checkE2e.checkE2e ? 'PASS' : 'FAIL') + '**：CHECK-E2E / camera / b4 npc / c-slice 标记 ' + [k.checkE2e.checkE2e, k.checkE2e.camera, k.checkE2e.b4npc, k.checkE2e.cslice].join('/') + '；c-slice ' + num(k.checkE2e.cSlicePassCount) + '/' + num(k.checkE2e.cSliceTotal) : '尚无 c-gate check:e2e 日志') + ' | `' + (k.checkE2e.log ?? 'evidence/c-gate-check-e2e.log') + '` |')
  L.push('| unit | **' + k.unit.pass + '/' + k.unit.tests + ' PASS**，fail ' + k.unit.fail + ' | `evidence/c-npc-unit.log` |')
  L.push('| typecheck | exit ' + k.typecheck.exit + '（日志 0 B） | `' + k.typecheck.log + '` |')
  L.push('| B1 gate | **' + k.b1Gate.verdict + ' ' + k.b1Gate.pass + '/' + k.b1Gate.total + '** | `evidence/b1-gate-report.json`（' + (k.b1Gate.generatedAt ?? 'n/a') + '） |')
  L.push('| B6 B gate | **' + k.b6Gate.verdict + '**（literal ' + k.b6Gate.literalVerdict + '）；' + k.b6Gate.total + ' checks = ' + k.b6Gate.pass + ' PASS / ' + k.b6Gate.notDone + ' NOT_DONE waived / ' + k.b6Gate.advisory + ' ADVISORY | `evidence/b6-b-gate-report.json` |')
  L.push('| 相机 | collision ' + k.camera.poses + ' poses / violations ' + k.camera.violations + '；e2e ' + k.camera.e2ePass + '/' + k.camera.e2eTotal + '（' + k.camera.e2ePoses + ' poses） | `evidence/b6-camera-collision.json`、`evidence/b6-camera-e2e.json` |')
  L.push('| 全路线往返 | ' + k.roundTrip.ticks + ' tick，fallRespawns ' + k.roundTrip.fallRespawns + '，stuck ' + k.roundTrip.stuck + ' | `evidence/b-full-route-walk-extras.json` |')
  L.push('| 4 象限 smoke | ' + k.smoke.ok + '/' + k.smoke.total + ' ok；throttle=' + JSON.stringify(k.smoke.throttle) + ' | `test-results/p0-matrix-a-check.json`（' + (k.smoke.generatedAt ?? 'n/a') + '） |')
  L.push('| portal coverage | ' + k.portals.audited + '/' + k.portals.source + ' audited；' + k.portals.unaudited + ' unaudited | `world-src/route-audit/portals-coverage.json` |')
  L.push('| reload 检查 | ' + k.reload.pass + '/' + k.reload.total + ' PASS | `evidence/c-slice-e2e.json` |')
  L.push('| task-73 c-map-keybinds | **' + (k.cMap.ok ? 'PASS' : 'FAIL') + '**：e2e ' + num(k.cMap.e2e?.pass) + '/' + num(k.cMap.e2e?.total) + '（+' + num(k.cMap.e2e?.added) + '）；unit ' + num(k.cMap.unit?.pass) + '/' + num(k.cMap.unit?.tests) + '（+' + num(k.cMap.unit?.added) + '）；appTs ' + shortSha(k.cMap.appTsSha256) + ' | `evidence/c-map-keybinds-integration.json` |')
  L.push('| task-74 animationState（独立） | **' + num(k.animation.pass) + '/' + num(k.animation.standaloneTests) + '** 独立单测；未进 test:unit；未接 app | `' + k.animation.log + '` |')
  L.push('| C 门 verdict | **' + report.verdict + '**（' + report.verdictBasis + '）· literalVerdict **' + report.literalVerdict + '** · waivedBlockers ' + s.waivedBlockers + ' / activeBlockers ' + s.activeBlockers + ' | `evidence/c-gate-report.json` |')
  L.push('')
  L.push('## 2. 本轮接线（task-71）')
  L.push('')
  L.push('- `scripts/check-e2e.mjs`：在 b4 npc e2e 之后运行 `tests/c-slice-e2e.mjs` → runs=' + report.wiring.checkE2eRunsCSlice + '，afterB4Npc=' + report.wiring.checkE2eOrderAfterB4Npc + '。')
  L.push('- `package.json`：`c:slice:e2e`=' + JSON.stringify(report.wiring.cSliceScript) + '；`c:gate`=' + JSON.stringify(report.wiring.cGateScript) + '；`c:gate:report`=' + JSON.stringify(report.wiring.cGateReportScript) + '。')
  L.push('- `scripts/validate-c-gate.mjs`：只读汇总 10 条 C 退出门 + evidence health + wiring；task-72 起 **waiver-aware**（读 `docs/gates/C-owner-waiver-2026-12-20.md`；`--no-waiver` literal 负控 exit 1）。')
  L.push('- `docs/gates/C-status.md` 与 `docs/plans/C-qa-status.md`：由 `npm run c:gate:report` 重生成。')
  L.push('- 最新 check:e2e 日志：`' + (k.checkE2e.log ?? 'evidence/c-gate-check-e2e.log') + '`（c-slice ' + k.cSliceE2e.pass + '/' + k.cSliceE2e.total + '）；`npm run c:gate:report` 写 `evidence/c-gate-report.json`。')
  L.push('')
  L.push('## 3. Owner scope waiver（task-72）')
  L.push('')
  if (wv) {
    L.push('- **owner 原话**：`' + (wv.ownerQuote ?? '') + '`（' + (wv.approvedOn ?? 'n/a') + ' · ' + (wv.timezone ?? 'n/a') + '；relayedBy ' + (wv.relayedBy ?? 'n/a') + '；' + (wv.task ?? 'n/a') + '）')
    L.push('- **waiver id**：`' + wv.waiverId + '` · **文档**：`' + wv.path + '` · **docSha256** `' + wv.docSha256 + '`（' + wv.bytes + ' B）· schema `' + wv.schemaVersion + '`')
    L.push('- **applied**=' + wv.applied + '；appliedTo=' + ((wv.appliedTo ?? []).join('、') || '—') + '；waivedBlockers=' + s.waivedBlockers + '；activeBlockers=' + s.activeBlockers + '；literalVerdict=' + report.literalVerdict + '；literalExitCriteriaMet=' + report.literalExitCriteriaMet)
    L.push('- **waiver.ownerScope check**：**' + (report.waiverCheck?.status ?? 'n/a') + '** — ' + (report.waiverCheck?.detail ?? 'n/a'))
    if (wv.problems && wv.problems.length) L.push('- problems：' + wv.problems.join('；'))
    L.push('- **caveats（' + ((wv.caveats ?? []).length) + ' 条）**：literal PASS not claimed；5 个 waived 项 status 仍 NOT_DONE；原数字 / 证据全部保留；只 waive 这 5 项；B1 / B gate 逻辑未改（task-73 仅 amend appTs）；waived 项仍是 carry-forward debt；owner 撤回后回 literal NOT_PASS。')
    L.push('- **负控**：`node scripts/validate-c-gate.mjs --no-waiver` → exit 1，literalVerdict NOT_PASS，waivedBlockers 0 / activeBlockers 5（只读，不写文件）。')
    L.push('- **放行**：owner 原话「允许进入 D」→ 按 waiver-aware PASS 进入 D 阶段；**不是字面 C 门 PASS / 不是 C 阶段范围全部完成**。')
  } else {
    L.push('- waiver 不可用。')
  }
  L.push('')
  L.push('## 4. 证据健康（integrity / freshness）')
  L.push('')
  L.push('汇总：**' + report.healthSummary.pass + ' PASS / ' + report.healthSummary.warn + ' WARN / ' + report.healthSummary.fail + ' FAIL**（' + report.healthSummary.total + ' 项）。WARN = 未达标 / 未测 / 时点差异，不直接改变 exit criteria。')
  L.push('')
  L.push('| 检查 | 状态 | 详情 |')
  L.push('|---|---|---|')
  for (const x of h) L.push('| `' + x.id + '` | **' + x.status + '** | ' + mdCell(x.detail) + ' |')
  L.push('')
  L.push('## 5. 当前快照 hash / 版本')
  L.push('')
  L.push('| 对象 | sha256 | bytes | 时间 |')
  L.push('|---|---|---|---|')
  const rows = [
    ['src/game/app.ts', snap.appTs],
    ['public/data/world.v2.json', snap.worldV2],
    ['tests/c-slice-e2e.mjs', snap.cSliceE2eTest],
    ['package.json', snap.packageJson],
    ['scripts/check-e2e.mjs', snap.checkE2eScript],
    ['scripts/validate-c-gate.mjs', snap.validator],
  ]
  for (const [name, r] of rows) L.push('| `' + name + '` | `' + shortSha(r.sha256, 16) + '…` | ' + r.bytes + ' | ' + (r.mtime ?? 'n/a') + ' |')
  L.push('')
  L.push('| evidence | generatedAt | sha256 (16) | bytes |')
  L.push('|---|---|---|---|')
  for (const [name, e] of Object.entries(snap.evidence)) L.push('| ' + name + ' | ' + (e.generatedAt ?? 'n/a') + ' | `' + shortSha(e.sha256, 16) + '…` | ' + e.bytes + ' |')
  if (wv) L.push('| owner waiver doc | ' + (wv.approvedOn ?? 'n/a') + ' | `' + shortSha(wv.docSha256, 16) + '…` | ' + wv.bytes + ' |')
  L.push('')
  L.push('## 6. 未达标 / 未测项（诚实保留，不因本轮自动化消失）')
  L.push('')
  L.push('C 门 literal blockers（NOT_DONE）：**' + s.notDoneIds.join('、') + '**。' + (report.waiverAware ? 'task-72 owner waiver 将其记 **waived**（activeBlockers 0 → waiver-aware PASS）；**literalVerdict 仍 NOT_PASS**，下列缺口原样保留。' : ''))
  L.push('')
  for (const c of report.exitCriteria.filter((x) => x.status !== 'PASS')) {
    L.push('- **' + c.id + ' · ' + c.status + (c.waived ? ' · waived' : '') + '**：' + c.gaps.join('；'))
  }
  L.push('')
  L.push('PASS 项的限定：')
  L.push('')
  for (const c of report.exitCriteria.filter((x) => x.status === 'PASS')) L.push('- **' + c.id + '**：' + c.gaps.join('；'))
  L.push('')
  L.push('C 阶段范围仍未达标 / 未测（08:51 审计 §3–§4；NPC 日程按 task-70、地图 / 键位按 task-73、动画核心按 task-74 更新）：')
  L.push('')
  for (const x of report.scopeGaps) L.push('- ' + x)
  L.push('')
  L.push('## 7. 本轮订正的旧引用 / 日志')
  L.push('')
  L.push('- `evidence/c-slice-e2e.json` 与最新 c-slice 日志 `' + (k.cSliceE2e.logPath ?? 'evidence/c-slice-e2e.log') + '` 均为 **' + k.cSliceE2e.pass + '/' + k.cSliceE2e.total + '**（旧审计 233/233）；其它 c-slice 日志计数见 `ev.cslice.log`。')
  L.push('- `evidence/c-weather-c-slice-e2e.log`（233/233）与 `c-weather-visual.json` 等是 08:49 前后的历史基线，不代表当前；以本报告为准。')
  L.push('- 旧 `docs/gates/C-status.md` 中的 233/471、未接入 check:e2e、NPC 日程未接 app 等陈述已被本页/README 更新。')
  L.push('- `evidence/b6-b-gate-report.json`：' + ((report.evidenceHealth.find((x) => x.id === 'ev.b6gate.snapshot')?.status === 'PASS') ? 'snapshot 已按当前快照刷新（0 stale）。' : 'snapshot 仍有 stale → 请跑 validate-b-gate --report 刷新。'))
  L.push('- 历史 plan 文档（C-weather-visual.md 等）内的 233/471 是当时基线数字；不是当前快照。')
  L.push('- task-72：新增 `docs/gates/C-owner-waiver-2026-12-20.md`（owner 原话「允许进入 D」；doc sha256 `' + shortSha(wv?.docSha256, 16) + '…`）；5 个 literal NOT_DONE 记 waived → waiver-aware PASS（exit 0），literalVerdict 仍 NOT_PASS；`--no-waiver` → exit 1。')
  L.push('')
  L.push('## 8. 复现 / 刷新命令')
  L.push('')
  L.push('```powershell')
  L.push('cd D:\\project\\opensource\\shuyou-taishan\\openworld')
  L.push('npm run check:e2e        # smoke + probe-state + b6 camera + b4 npc + c:slice:e2e -> ' + (k.checkE2e.log ?? 'evidence/c-npc-check-e2e.log'))
  L.push('npm run c:slice:e2e      # 单独重跑 ' + k.cSliceE2e.total + ' 条（需要 :4180 dev server）')
  L.push('npm run c:gate           # waiver-aware：exit 0=PASS（当前）；--no-waiver -> literal NOT_PASS exit 1')
  L.push('node scripts/validate-c-gate.mjs --no-waiver   # literal 负控（只读，不写文件）')
  L.push('npm run c:gate:report    # 写 evidence/c-gate-report.json + 重生成 C-status / C-qa-status')
  L.push('node scripts/validate-b-gate.mjs --report evidence/b6-b-gate-report.json --budget evidence/b6-budget-report.json  # 刷新 B 报告 snapshot')
  L.push('```')
  L.push('')
  L.push('_生成：scripts/validate-c-gate.mjs · ' + report.generatedAt + ' · 不要手改；重跑 npm run c:gate:report。_')
  L.push('')
  return L.join('\n')
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
const USAGE = [
  'Usage: node scripts/validate-c-gate.mjs [--json] [--report <path>] [--write-docs]',
  '                                       [--status <path>] [--qa-status <path>] [--no-waiver] [--help]',
  '',
  'C gate (stage C exit) aggregate status validator. Read-only by default; never runs git.',
  'Reads evidence/, tests/ and scripts/ and evaluates the 10 exit criteria from',
  'docs/development-plan.md:148 as PASS / FAIL / NOT_DONE. With a valid owner scope waiver',
  '(docs/gates/C-owner-waiver-2026-12-20.md) the 5 documented NOT_DONE criteria are marked',
  'waived -> waiver-aware PASS (exit 0); literalVerdict stays NOT_PASS and all numbers stay.',
  '',
  '  --json             print the full machine-readable report to stdout',
  '  --report <path>    write the JSON report (e.g. evidence/c-gate-report.json)',
  '  --write-docs       regenerate docs/gates/C-status.md and docs/plans/C-qa-status.md',
  '  --status <path>    write C-status markdown to <path>',
  '  --qa-status <path> write C-qa-status markdown to <path>',
  '  --no-waiver        ignore the owner waiver manifest: literal verdict, exit 1 (read-only negative control)',
  '  --help, -h         show this help',
  '',
  'Exit codes: 0 = C gate waiver-aware PASS (0 active blockers; literalVerdict may be NOT_PASS);',
  '            1 = C gate NOT_PASS (any active FAIL / NOT_DONE remains; --no-waiver: literal);',
  '            2 = usage / unexpected runtime error.',
  'Current state: waiver-aware PASS (exit 0), 5 literal NOT_DONE waived; --no-waiver -> exit 1.',
].join('\n')

function parseCli(argv) {
  const opts = { json: false, report: null, writeDocs: false, status: null, qaStatus: null, noWaiver: false, help: false }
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
    else if (a === '--qa-status') opts.qaStatus = argv[++i] ?? null
    else if (a.startsWith('--qa-status=')) opts.qaStatus = a.slice('--qa-status='.length)
    else throw new Error('unknown argument: ' + a)
  }
  if (opts.writeDocs) {
    if (!opts.status) opts.status = DEFAULT_STATUS
    if (!opts.qaStatus) opts.qaStatus = DEFAULT_QA_STATUS
  }
  if (opts.noWaiver && (opts.report || opts.status || opts.qaStatus)) throw new Error('--no-waiver is a read-only literal negative control: do not combine it with --report / --write-docs / --status / --qa-status')
  return opts
}

function writeOut(rel, text) {
  const target = resolve(ROOT, rel)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, text)
  return target
}

function printReport(report) {
  const L = []
  const s = report.summary
  L.push('C GATE VALIDATOR (stage C exit, ' + PLAN_REF + ')')
  L.push('verdict: ' + report.verdict + ' (' + report.verdictBasis + ') -- ' + s.pass + ' PASS / ' + s.fail + ' FAIL / ' + s.notDone + ' NOT_DONE (waived ' + s.waivedBlockers + ', active ' + s.activeBlockers + ')  [exit ' + report.exitCode + ']')
  L.push('literalVerdict: ' + report.literalVerdict + ' | literalExitCriteriaMet: ' + report.literalExitCriteriaMet + ' | waiverApplied: ' + report.waiverApplied + (report.noWaiver ? ' | --no-waiver' : ''))
  L.push('snapshot: app.ts ' + shortSha(report.snapshot.appTs.sha256, 12) + ' | world ' + report.snapshot.worldV2.contentHash + ' / ' + shortSha(report.snapshot.worldV2.sha256, 12) + ' | c-slice-e2e ' + shortSha(report.snapshot.evidence.cSliceE2e.sha256, 12) + ' (' + (report.snapshot.evidence.cSliceE2e.generatedAt ?? 'n/a') + ')')
  L.push('')
  L.push('EXIT CRITERIA (development-plan.md:148):')
  for (const c of report.exitCriteria) L.push('  [' + c.status + (c.waived ? ', WAIVED' : '') + '] ' + c.id + ' — ' + c.clause)
  L.push('')
  L.push('BLOCKERS: ' + s.blockers.length + ' literal (' + s.waivedBlockers + ' waived, ' + s.activeBlockers + ' active)' + (s.activeBlockerIds.length ? ' — active: ' + s.activeBlockerIds.join(', ') : ''))
  L.push('EVIDENCE HEALTH (' + report.healthSummary.pass + ' PASS / ' + report.healthSummary.warn + ' WARN / ' + report.healthSummary.fail + ' FAIL):')
  for (const x of report.evidenceHealth) L.push('  [' + x.status + '] ' + x.id + ' — ' + x.detail)
  L.push('')
  if (report.waiver) {
    L.push('OWNER SCOPE WAIVER: ' + report.waiver.waiverId + ' | ' + report.waiver.path + ' | doc sha256 ' + String(report.waiver.docSha256 ?? 'n/a').slice(0, 16) + '… | applied=' + report.waiver.applied)
    L.push('  owner quote: ' + JSON.stringify(report.waiver.ownerQuote) + ' | approvedOn ' + report.waiver.approvedOn + ' | appliedTo ' + (report.waiver.appliedTo.join(', ') || '—'))
    L.push('  scope: C gate verdict only; NOT a literal PASS; literalVerdict ' + report.literalVerdict + '; 5 waived NOT_DONE stay literal NOT_DONE (carry-forward debt)')
    if (report.waiver.problems.length) L.push('  problems: ' + report.waiver.problems.join('; '))
  }
  L.push('WIRING: check:e2e -> c-slice=' + report.wiring.checkE2eRunsCSlice + ' (after b4 npc=' + report.wiring.checkE2eOrderAfterB4Npc + '); c:gate=' + JSON.stringify(report.wiring.cGateScript))
  L.push('')
  if (report.waiverAware) L.push('C GATE: PASS (waiver-aware) -- 0 active blockers; ' + s.waivedBlockers + ' literal NOT_DONE remain waived by ' + report.waiver.waiverId + '; literalVerdict ' + report.literalVerdict + '. This is NOT a literal PASS.')
  else if (report.verdict === 'PASS') L.push('C GATE: PASS (literal)')
  else L.push('C GATE: NOT_PASS -- ' + s.activeBlockers + ' active blocker(s) remain (FAIL ' + s.fail + ', NOT_DONE ' + s.notDone + '; waived ' + s.waivedBlockers + ').' + (report.noWaiver ? ' [--no-waiver literal]' : ''))
  return L.join('\n')
}

function main() {
  let opts
  try { opts = parseCli(process.argv.slice(2)) } catch (e) {
    console.error(String(e && e.message ? e.message : e)); console.error(USAGE); process.exitCode = 2; return
  }
  if (opts.help) { console.log(USAGE); return }
  let report
  try { report = buildReport({ noWaiver: opts.noWaiver }) } catch (e) { console.error('C GATE VALIDATOR ERROR: ' + (e && e.stack ? e.stack : e)); process.exitCode = 2; return }
  try {
    if (opts.report) writeOut(opts.report, JSON.stringify(report, null, 2) + '\n')
    if (opts.status) writeOut(opts.status, renderStatus(report))
    if (opts.qaStatus) writeOut(opts.qaStatus, renderQaStatus(report))
  } catch (e) { console.error('write failed: ' + (e && e.stack ? e.stack : e)); process.exitCode = 2; return }
  if (opts.json) console.log(JSON.stringify(report, null, 2))
  else console.log(printReport(report))
  process.exitCode = report.exitCode
}

main()
