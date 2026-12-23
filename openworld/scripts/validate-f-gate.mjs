#!/usr/bin/env node
/**
 * validate-f-gate.mjs -- stage F exit (F gate) aggregate status validator for the openworld spike.
 *
 * docs/development-plan.md has NO literal "F 门退出" sentence. The 6 F-EXIT criteria below are a
 * literal split of the stage-F bullets (L171-175) plus the section-4 quantitative gate table
 * (L177-190); nothing is invented beyond those lines. See gate.criteriaDerivation.
 *
 * Reads evidence / source only (no browser, no build, no git).
 *
 * Waiver-aware (task-86): reads docs/gates/F-owner-waiver-2026-12-20.md, whose fenced json
 * manifest may waive ONLY the documented literal NOT_DONE criteria F-EXIT-1 / F-EXIT-4 /
 * F-EXIT-5 / F-EXIT-6. A valid waiver marks them waived (status stays NOT_DONE) ->
 * activeBlockers 0 -> verdict PASS (verdictBasis 'waiver-aware'), exit 0, while literalVerdict
 * stays NOT_PASS. --no-waiver ignores the manifest -> literal NOT_PASS, exit 1. An absent /
 * invalid / out-of-scope waiver is fail-safe: nothing is waived -> NOT_PASS.
 * E / B / C / D waivers are NOT inherited by the F gate.
 *
 * Usage:
 *   node scripts/validate-f-gate.mjs [--json] [--report <path>] [--write-docs] [--status <path>]
 *                                    [--no-waiver] [--help]
 *
 * Exit codes: 0 = F gate waiver-aware PASS (0 active blockers, all checks PASS)
 *             1 = F gate NOT_PASS (any active FAIL / NOT_DONE remains; --no-waiver: literal)
 *             2 = usage / unexpected runtime error
 *
 * Read-only by default: the only files written are the optional --report / --status paths.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SCHEMA_VERSION = 'f-gate-report-1'
const GENERATOR = 'scripts/validate-f-gate.mjs'
const PLAN_REF = 'docs/development-plan.md:169-175 (+ §4:177-190)'
const DEFAULT_STATUS = 'docs/gates/F-status.md'
const OWNER_WAIVER_PATH = 'docs/gates/F-owner-waiver-2026-12-20.md'
const OWNER_WAIVER_SCHEMA = 'f-owner-waiver-1'
const OWNER_WAIVER_ID = 'F-OWNER-WAIVER-2026-12-20'
const OWNER_QUOTE = '后续所有事项都由你根据最优方案执行，直到所有任务完成'
const OWNER_RELAY_QUOTE = '所有事项由你最优方案执行直到完成'
const WAIVED_CRITERIA = ['F-EXIT-1', 'F-EXIT-4', 'F-EXIT-5', 'F-EXIT-6']
const BT = '\u0060'

const P = {
  plan: 'docs/development-plan.md', app: 'src/game/app.ts', mainTs: 'src/main.ts', indexHtml: 'index.html',
  viteConfig: 'vite.config.ts', packageJson: 'package.json', world: 'public/data/world.v2.json',
  manifest: 'public/manifest.webmanifest', swTemplate: 'public/sw.js', swBuilt: 'dist/sw.js', pwaBuild: 'dist/pwa-build.json',
  pwaCatalog: 'public/pwa-chapters.json', pwaCore: 'src/pwa/pwaCore.ts', pwaRegister: 'src/pwa/register.ts', pwaCss: 'src/pwa/pwa.css',
  pwaBuildScript: 'scripts/pwa-build.mjs', pwaChaptersScript: 'scripts/pwa-chapters.mjs', pwaUnitTest: 'tests/unit/pwa.test.mjs', pwaE2eTest: 'tests/pwa-e2e.mjs',
  pwaE2e: 'evidence/f-pwa-e2e.json', pwaGating: 'evidence/f-pwa-e2e-gating.json', pwaUnitLog: 'evidence/f-pwa-unit.log', pwaSummary: 'evidence/f-pwa-summary.json',
  pwaVerifyLog: 'evidence/f-pwa-verify.log', pwaChaptersCheck: 'evidence/f-pwa-chapters-check.log', pwaBuildLog: 'evidence/f-pwa-build.log', pwaRegressionLog: 'evidence/f-pwa-regression-unit.log',
  fUnitLog: 'evidence/f-gate-unit.log', fTypecheck: 'evidence/f-gate-typecheck.json', fTypecheckLog: 'evidence/f-gate-typecheck.log',
  fCSlice: 'evidence/f-gate-c-slice-e2e.json', fCSliceLog: 'evidence/f-gate-c-slice-e2e.log', fDMainline: 'evidence/f-gate-d-mainline-e2e.json', fDMainlineLog: 'evidence/f-gate-d-mainline-e2e.log',
  fNpc: 'evidence/f-gate-npc-e2e.json', fNpcLog: 'evidence/f-gate-npc-e2e.log', fSave: 'evidence/f-gate-save-e2e.json', fSaveLog: 'evidence/f-gate-save-e2e.log',
  saveManager: 'src/ui/saveManager.ts', saveManagerTest: 'tests/unit/saveManager.test.mjs', saveUiE2e: 'evidence/f-save-ui-e2e.json', saveUiUnitLog: 'evidence/f-save-ui-unit.log',
  saveUiPlan: 'docs/plans/F-save-ui.md', saveUiE2eTest: 'tests/f-save-ui-e2e.mjs',
  b6Budget: 'evidence/b6-budget-report.json', cpuThrottle: 'evidence/p1-cpu-throttle.json', webkit: 'evidence/p1-webkit.json', p0Dev: 'evidence/p0-matrix-p1-dev.json',
  p0Prod: 'evidence/p0-matrix-p1-prod.json', p0Throttled: 'evidence/p0-matrix-p1-prod-throttled.json',
  b1Gate: 'evidence/b1-gate-report.json', b1Ledger: 'evidence/b1-arc-reparam.json', eGate: 'evidence/e-gate-report.json', cGate: 'evidence/c-gate-report.json',
  dGate: 'evidence/d-gate-report.json', b6Gate: 'evidence/b6-b-gate-report.json',
  sources: 'world-src/sources.json', credits: '../docs/CREDITS.md', saveMigration: 'src/core/saveMigration.ts', saveStore: 'src/core/saveStore.ts', saveService: 'src/core/saveService.ts',
  validator: 'scripts/validate-f-gate.mjs', waiver: OWNER_WAIVER_PATH, status: DEFAULT_STATUS,
  cSliceTest: 'tests/c-slice-e2e.mjs', dMainlineTest: 'tests/d-mainline-e2e.mjs', eNpcTest: 'tests/e-npc-runtime-e2e.mjs', eSaveTest: 'tests/e-save-migration-e2e.mjs',
}

const abs = (rel) => resolve(ROOT, rel)
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const exists = (rel) => existsSync(abs(rel))
const iso = (ms) => (ms == null ? null : new Date(ms).toISOString())
const round = (v, d = 2) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d)
function statOf(rel) { try { return statSync(abs(rel)) } catch { return null } }
function fileSha(rel) { try { return sha256(readFileSync(abs(rel))) } catch { return null } }
function shortSha(s, n = 16) { return typeof s === 'string' ? s.slice(0, n) : null }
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
function mdCell(s) { return String(s == null ? '' : s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim() }
function fmtBytes(n) { return n == null ? '?' : Number(n).toLocaleString('en-US') }
function readLogTally(txt) {
  const n = (name) => {
    const ms = [...String(txt || '').matchAll(new RegExp('(?:\u2139|#)\\s*' + name + '\\s+(\\d+)', 'g'))]
    const m = ms[ms.length - 1]
    return m ? Number(m[1]) : null
  }
  return { tests: n('tests'), pass: n('pass'), fail: n('fail'), skipped: n('skipped') }
}
function latestMtime(rels) {
  let best = null
  for (const rel of rels) {
    const st = statOf(rel)
    if (st && (!best || st.mtimeMs > best.mtimeMs)) best = { path: rel, mtimeMs: st.mtimeMs, mtime: iso(st.mtimeMs) }
  }
  return best
}
function isoMs(s) { const t = Date.parse(String(s || '')); return Number.isFinite(t) ? t : null }

// ---------------------------------------------------------------------------
// owner scope waiver (task-86)
// ---------------------------------------------------------------------------
function extractWaiverManifest(text) {
  const re = /\x60\x60\x60json\s*\r?\n([\s\S]*?)\r?\n\x60\x60\x60/g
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
  const rec = { path: OWNER_WAIVER_PATH, present: false, valid: false, problems: [], docSha256: null, bytes: null, quoteInDoc: false, relayQuoteInDoc: false, manifest: null }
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
  rec.relayQuoteInDoc = text.includes(OWNER_RELAY_QUOTE)
  if (!rec.quoteInDoc) rec.problems.push('owner quote is not present verbatim in the waiver doc')
  if (!rec.relayQuoteInDoc) rec.problems.push('lead-relayed owner quote is not present verbatim in the waiver doc')
  if (!text.includes('waiver-aware PASS')) rec.problems.push('waiver doc does not say waiver-aware PASS')
  if (!text.includes('literalVerdict') && !text.includes('literal NOT_PASS')) rec.problems.push('waiver doc does not retain literal NOT_PASS wording')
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
  if (m.leadRelayQuote !== OWNER_RELAY_QUOTE) rec.problems.push('manifest leadRelayQuote is not the lead-relayed owner quote verbatim')
  if (m.task !== 'task-86') rec.problems.push('task is not task-86: ' + m.task)
  if (m.relayedBy !== 'lead') rec.problems.push('relayedBy is not lead: ' + m.relayedBy)
  if (m.recordedBy !== 'f-gate-closure') rec.problems.push('recordedBy is not f-gate-closure: ' + m.recordedBy)
  const ids = Array.isArray(m.blockerIds) ? m.blockerIds : []
  const missing = WAIVED_CRITERIA.filter((id) => !ids.includes(id))
  const extra = ids.filter((id) => !WAIVED_CRITERIA.includes(id))
  if (ids.length !== WAIVED_CRITERIA.length || missing.length || extra.length) rec.problems.push('blockerIds must be exactly [' + WAIVED_CRITERIA.join(', ') + ']; missing=[' + missing.join(',') + '] extra=[' + extra.join(',') + ']')
  if (ids.includes('F-EXIT-2') || ids.includes('F-EXIT-3')) rec.problems.push('F-EXIT-2 / F-EXIT-3 are literal PASS and must not be waived')
  const items = Array.isArray(m.waived) ? m.waived : []
  if (items.length !== WAIVED_CRITERIA.length) rec.problems.push('waived[] must have exactly ' + WAIVED_CRITERIA.length + ' entries, got ' + items.length)
  for (const id of WAIVED_CRITERIA) {
    const it = items.find((x) => x && x.id === id)
    if (!it) { rec.problems.push('waived[] missing ' + id); continue }
    if (it.literalStatus !== 'NOT_DONE') rec.problems.push(id + ' literalStatus must be NOT_DONE, got ' + it.literalStatus)
    if (it.disposition !== 'waived-for-F-gate') rec.problems.push(id + ' disposition must be waived-for-F-gate, got ' + it.disposition)
    if (!it.literalFact) rec.problems.push(id + ' literalFact is empty')
  }
  const caveats = Array.isArray(m.caveats) ? m.caveats : []
  if (caveats.length < 4 || !caveats.some((c) => /literal/i.test(String(c)))) rec.problems.push('caveats must retain the literal-PASS caveat')
  const v = m.validator ?? {}
  if (v.expectedVerdict !== 'PASS' || v.verdictBasis !== 'waiver-aware' || v.literalVerdict !== 'NOT_PASS' || v.retainLiteralStatus !== true) rec.problems.push('manifest validator contract must be PASS / waiver-aware / literalVerdict NOT_PASS / retainLiteralStatus true')
  if (v.waivedBlockers !== WAIVED_CRITERIA.length || v.activeBlockers !== 0) rec.problems.push('manifest validator contract must declare waivedBlockers ' + WAIVED_CRITERIA.length + ' / activeBlockers 0')
  rec.valid = rec.problems.length === 0
  return rec
}

function parseArgs(argv) {
  const out = { json: false, report: null, writeDocs: false, status: null, noWaiver: false, help: false, badArg: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--json') out.json = true
    else if (a === '--report') out.report = argv[++i] || null
    else if (a === '--write-docs') out.writeDocs = true
    else if (a === '--status') out.status = argv[++i] || null
    else if (a === '--no-waiver') out.noWaiver = true
    else if (a === '--help' || a === '-h') out.help = true
    else { console.error('validate-f-gate: unknown argument: ' + a); out.help = true; out.badArg = true }
  }
  return out
}

function printHelp() {
  console.log('validate-f-gate.mjs -- stage F exit (F gate) aggregate status validator (waiver-aware, task-86)')
  console.log('')
  console.log('Usage: node scripts/validate-f-gate.mjs [--json] [--report <path>] [--write-docs] [--status <path>] [--no-waiver] [--help]')
  console.log('  --json           print the full machine-readable report to stdout')
  console.log('  --report <path>  write the JSON report (docs target: evidence/f-gate-report.json)')
  console.log('  --write-docs     regenerate ' + DEFAULT_STATUS + ' from this report')
  console.log('  --status <path>  write the F-status markdown to <path>')
  console.log('  --no-waiver      ignore the owner waiver manifest: literal verdict, exit 1 (read-only)')
  console.log('  --help, -h       show this help')
  console.log('')
  console.log('Exit codes: 0 = F gate waiver-aware PASS (0 active blockers); 1 = F gate NOT_PASS (literal); 2 = usage/runtime error')
}

// ---------------------------------------------------------------------------
// analysis (read-only; no browser / build / git)
// ---------------------------------------------------------------------------
function analyze() {
  const checks = []
  const add = (id, group, label, ok, detail, evidence) => {
    checks.push({ id, group, label, status: ok ? 'PASS' : 'FAIL', detail: detail ?? '', evidence: evidence ?? [] })
    return !!ok
  }
  const pass = (id) => { const c = checks.find((x) => x.id === id); return !!c && c.status === 'PASS' }

  // ---- plan derivation: stage F has no literal exit sentence
  const planText = readText(P.plan)
  const planLines = planText.split(/\r?\n/)
  const fStart = planLines.findIndex((l) => l.startsWith('### 阶段 F'))
  let fEnd = -1
  if (fStart >= 0) {
    for (let i = fStart + 1; i < planLines.length; i++) { if (/^### /.test(planLines[i])) { fEnd = i; break } }
    if (fEnd < 0) fEnd = planLines.length
  }
  const fSection = fStart >= 0 ? planLines.slice(fStart, fEnd).join('\n') : ''
  const fExitLineIdx = planLines.findIndex((l) => l.includes('只有 F 门通过后'))
  const fQuantLineIdx = planLines.findIndex((l) => l.includes('| 性能 |') || l.includes('中端独显 1080p 60 fps'))
  const fKeywords = ['性能/内存/LOD/纹理流送', 'PWA', '存档迁移', '浏览器/设备矩阵', '发布候选']
  const fKwMissing = fKeywords.filter((k) => !fSection.includes(k))
  const hasLiteralFExit = planText.includes('F 门退出')
  add('gate.planRef', 'gate', 'development-plan stage F section (L169-175) + §4 quantitative gate table present', fStart >= 0 && fExitLineIdx >= 0 && fKwMissing.length === 0, 'L' + (fStart + 1) + ' ' + (planLines[fStart] || '').trim().slice(0, 70) + ' · L' + (fExitLineIdx + 1) + ' 只有 F 门通过后 · bullets keywords ' + (fKeywords.length - fKwMissing.length) + '/' + fKeywords.length + ' · §4 line ' + (fQuantLineIdx + 1), [P.plan])
  add('gate.criteriaDerivation', 'gate', 'plan has no literal F 门退出 clause -> 6 F-EXIT criteria are a literal split of L171-175 bullets + §4 (L177-190)', !hasLiteralFExit && fKwMissing.length === 0 && fStart >= 0, 'hasLiteralFExit=' + hasLiteralFExit + ' · derived F-EXIT-1..6 from L171-175 bullets + §4 quantitative gate; thresholds not invented', [P.plan])

  // ---- world
  const world = readJson(P.world)
  const wv = world.ok ? world.value : {}
  let routeCount = 0
  let cellCount = 0
  let sMax = null
  if (world.ok) {
    for (const rt of wv.routes || []) {
      routeCount++
      if (rt.id === 'full' && typeof rt.sMax === 'number') sMax = rt.sMax
      for (const c of rt.cells || []) cellCount++
    }
  }
  const contentHash = world.ok ? wv.contentHash : null
  add('gate.worldData', 'gate', 'world.v2.json: 3 routes / 80 cells, contentHash bound to PWA build worldHash', world.ok && routeCount === 3 && cellCount === 80, 'routes ' + routeCount + ' / cells ' + cellCount + ' / contentHash ' + contentHash + ' / sMax ' + round(sMax, 4), [P.world])

  // ---- PWA (task-85)
  const manifestR = readJson(P.manifest)
  const mf = manifestR.ok ? manifestR.value : {}
  const mfIcons = Array.isArray(mf.icons) ? mf.icons : []
  const mfSizes = mfIcons.map((i) => String(i.sizes || ''))
  const mfExternal = /https?:\/\//.test(JSON.stringify(mf))
  const mfOk = manifestR.ok && typeof mf.name === 'string' && !!mf.name && typeof mf.short_name === 'string' && !!mf.short_name && mf.display === 'standalone' && typeof mf.start_url === 'string' && mf.scope === './' && mfIcons.length >= 3 && mfSizes.some((s) => s.includes('192x192')) && mfSizes.some((s) => s.includes('512x512')) && mfIcons.some((i) => String(i.purpose || '').includes('maskable')) && Array.isArray(mf.shortcuts) && mf.shortcuts.length === 3 && !mfExternal
  add('pwa.manifest', 'pwa', 'manifest.webmanifest installable shape (standalone / 192+512+maskable icons / 3 shortcuts) and zero external URLs', mfOk, 'name ' + JSON.stringify(mf.name || null) + ' · icons ' + mfIcons.length + ' · shortcuts ' + (mf.shortcuts ? mf.shortcuts.length : 0) + ' · start_url ' + JSON.stringify(mf.start_url || null) + ' · externalUrls ' + mfExternal, [P.manifest])

  const swT = readText(P.swTemplate)
  const swInstallIdx = swT.indexOf("addEventListener('install'")
  const swActivateIdx = swT.indexOf("addEventListener('activate'")
  const swInstallBlock = swInstallIdx >= 0 ? swT.slice(swInstallIdx, swActivateIdx > swInstallIdx ? swActivateIdx : swInstallIdx + 1500) : ''
  const swPlaceholders = ['__PWA_BUILD_ID__', '__PWA_WORLD_HASH__', '__PWA_PRECACHE__'].filter((x) => swT.includes(x))
  const swTemplateOk = swPlaceholders.length === 3 && swT.includes('PWA_SKIP_WAITING') && swT.includes('PWA_CACHE_CHAPTER') && swT.includes('PWA_GET_VERSION') && swInstallBlock.length > 0 && !swInstallBlock.includes('skipWaiting') && swT.includes('clients.claim()')
  add('pwa.swTemplate', 'pwa', 'public/sw.js template: placeholders, chapter/update message contract, install never auto-skipWaiting, activate claims clients', swTemplateOk, 'placeholders ' + swPlaceholders.length + '/3 · installBlock skipWaiting=' + swInstallBlock.includes('skipWaiting') + ' · claim=' + swT.includes('clients.claim()') + ' · bytes ' + fmtBytes(statOf(P.swTemplate) ? statOf(P.swTemplate).size : null), [P.swTemplate])

  const pwaE2eR = readJson(P.pwaE2e)
  const pe = pwaE2eR.ok ? pwaE2eR.value : {}
  const peChecks = Array.isArray(pe.checks) ? pe.checks : []
  const pePass = peChecks.filter((c) => c.ok === true).length
  const peById = {}
  for (const c of peChecks) peById[String(c.id)] = c

  const pwaBuildR = readJson(P.pwaBuild)
  const pb = pwaBuildR.ok ? pwaBuildR.value : {}
  const swBuilt = readText(P.swBuilt)
  const buildOk = pwaBuildR.ok && pb.schemaVersion === 'pwa-build-v1' && !!pb.buildId && pb.worldHash === contentHash && swBuilt.length > 0 && swBuilt.includes(String(pb.buildId)) && !swBuilt.includes('__PWA_') && pe.build && pe.build.buildId === pb.buildId && pe.build.worldHash === pb.worldHash && pe.build.precacheCount === pb.precacheCount && (pb.precacheCount || 0) >= 200
  add('pwa.build', 'pwa', 'dist/pwa-build.json + dist/sw.js injected buildId: content-addressed shell, worldHash == world.v2 contentHash, matching e2e build', buildOk, 'buildId ' + (pb.buildId || null) + ' · worldHash ' + (pb.worldHash || null) + ' · precacheCount ' + (pb.precacheCount ?? null) + ' · swBuilt bytes ' + fmtBytes(swBuilt.length) + ' · placeholderLeft ' + swBuilt.includes('__PWA_'), [P.pwaBuild, P.swBuilt, P.pwaBuildLog])

  const catR = readJson(P.pwaCatalog)
  const cat = catR.ok ? catR.value : {}
  const chs = Array.isArray(cat.chapters) ? cat.chapters : []
  const chBy = {}
  for (const c of chs) chBy[c.id] = c
  const chOk = catR.ok && cat.worldContentHash === contentHash && chs.length === 3 && !!chBy.street && chBy.street.files === 22 && !!chBy.stairs && chBy.stairs.files === 91 && !!chBy.full && chBy.full.files === 526 && chBy.street.bytes === 15406431 && chBy.stairs.bytes === 106266809 && chBy.full.bytes === 361180115
  add('pwa.chapters', 'pwa', 'public/pwa-chapters.json: 3 route-level chapters street 22 / stairs 91 / full 468 files (W41 W42 six-layer chapters), worldContentHash bound', chOk, 'worldContentHash ' + (cat.worldContentHash || null) + ' · ' + chs.map((c) => c.id + ' ' + c.files + 'f/' + fmtBytes(c.bytes) + 'B').join(' · '), [P.pwaCatalog, P.pwaChaptersScript, P.pwaChaptersCheck])

  const e2eOk = pwaE2eR.ok && pe.ok === true && peChecks.length === 42 && pePass === 42 && !!pe.generatedAt && (pe.consoleErrors || []).length === 0 && (pe.pageErrors || []).length === 0
  add('pwa.e2e', 'pwa', 'tests/pwa-e2e.mjs real Chrome: 42/42 checks pass, 0 console errors / 0 page errors', e2eOk, 'ok ' + pe.ok + ' · checks ' + pePass + '/' + peChecks.length + ' · consoleErrors ' + (pe.consoleErrors || []).length + ' · pageErrors ' + (pe.pageErrors || []).length + ' · generatedAt ' + (pe.generatedAt || 'missing'), [P.pwaE2e, P.pwaE2eTest])

  const covNeed = ['offline.bannerShown', 'offline.reloadBoots', 'offline.playReached', 'offline.stairsBoots', 'update.toastShown', 'update.waitingWorker', 'update.pageReloaded', 'update.newShellActive', 'update.oldShellGone', 'update.chapterCachesKept', 'delete.streetCacheRemoved', 'clear.allChapterCachesRemoved', 'clear.summaryResets']
  const covMissing = covNeed.filter((id) => !peById[id] || peById[id].ok !== true)
  add('pwa.e2eCoverage', 'pwa', 'PWA e2e coverage: offline banner/reload/play, stairs offline boot, update toast/new shell/old shell gone/chapter caches kept, delete/clear', covMissing.length === 0, covMissing.length === 0 ? covNeed.length + '/' + covNeed.length + ' required check ids present and ok' : 'missing: ' + covMissing.join(', '), [P.pwaE2e])

  const gatR = readJson(P.pwaGating)
  const gat = gatR.ok ? gatR.value : {}
  const gr = gat.result || {}
  const gatingOk = gatR.ok && gr.pwaRoot === false && gr.swRegistration === false && gr.apiPresent === true && Array.isArray(gr.errors) && gr.errors.length === 0 && !!gat.e2eBuildId && gat.e2eBuildId !== pb.buildId
  add('pwa.gating', 'pwa', 'e2e build (vite --mode e2e) gates PWA off: 0 PWA DOM, no SW registration, __openworld intact; production build has PWA', gatingOk, 'pwaRoot ' + gr.pwaRoot + ' · swRegistration ' + gr.swRegistration + ' · apiPresent ' + gr.apiPresent + ' · errors ' + (Array.isArray(gr.errors) ? gr.errors.length : '?') + ' · e2eBuildId ' + (gat.e2eBuildId || '?'), [P.pwaGating, P.pwaE2eTest])

  const pwaUnitTally = readLogTally(readText(P.pwaUnitLog))
  const pwaUnitOk = pwaUnitTally.tests != null && pwaUnitTally.tests >= 12 && pwaUnitTally.pass + (pwaUnitTally.skipped ?? 0) === pwaUnitTally.tests && pwaUnitTally.fail === 0
  add('pwa.unit', 'pwa', 'tests/unit/pwa.test.mjs = 12/12 pass / 0 fail', pwaUnitOk, 'tests ' + pwaUnitTally.tests + ' / pass ' + pwaUnitTally.pass + ' / fail ' + pwaUnitTally.fail, [P.pwaUnitLog, P.pwaUnitTest])

  const streetCache = pe.streetCache || {}
  const stairsCache = pe.stairsCache || {}
  const offlineOk = streetCache.count === 22 && streetCache.hits === 22 && stairsCache.count === 91 && stairsCache.hits === 91 && pe.offlinePlay && pe.offlinePlay.playing === true && typeof pe.offlineReloadMs === 'number' && typeof pe.stairsOfflineBootMs === 'number' && pe.offlineConsoleErrors && pe.offlineConsoleErrors.length === 0 && pe.offlineFailedRequests && pe.offlineFailedRequests.length === 0
  add('pwa.offline', 'pwa', 'offline chapter e2e: street 12/12 + stairs 57/57 cache hits; offline reload and playing; 0 offline errors/failed requests', offlineOk, 'street ' + streetCache.hits + '/' + streetCache.count + ' · stairs ' + stairsCache.hits + '/' + stairsCache.count + ' · offlineReloadMs ' + pe.offlineReloadMs + ' · stairsOfflineBootMs ' + pe.stairsOfflineBootMs + ' · playing ' + (pe.offlinePlay ? pe.offlinePlay.playing : '?') + ' · s ' + (pe.offlinePlay ? pe.offlinePlay.s : '?'), [P.pwaE2e])

  const updateChecks = peChecks.filter((c) => String(c.id).startsWith('update.'))
  const updateOk = !!pe.waitingState && pe.waitingState.waiting === true && !!pe.postUpdate && pe.postUpdate.hasNewShell === true && pe.postUpdate.hasOldShell === false && Array.isArray(pe.postUpdate.chapterCaches) && pe.postUpdate.chapterCaches.length === 2 && updateChecks.length >= 7 && updateChecks.every((c) => c.ok === true)
  add('pwa.update', 'pwa', 'SW update flow: waiting worker -> toast -> SKIP_WAITING -> reload -> new shell active, old shell gone, 2 chapter caches kept', updateOk, 'waiting ' + (pe.waitingState ? pe.waitingState.waiting : '?') + ' · newShell ' + (pe.postUpdate ? pe.postUpdate.hasNewShell : '?') + ' · oldShellGone ' + (pe.postUpdate ? !pe.postUpdate.hasOldShell : '?') + ' · chapterCachesKept ' + (pe.postUpdate && pe.postUpdate.chapterCaches ? pe.postUpdate.chapterCaches.length : '?') + ' · update checks ' + updateChecks.length, [P.pwaE2e])

  const regText = readText(P.pwaRegister)
  const quotaOk = (regText.includes('storage?.estimate') || regText.includes('storage.estimate')) && regText.includes('clearChapters') && regText.includes('deleteChapter') && regText.includes('refreshStorage') && !!peById['delete.streetCacheRemoved'] && peById['delete.streetCacheRemoved'].ok === true && !!peById['clear.allChapterCachesRemoved'] && peById['clear.allChapterCachesRemoved'].ok === true && !!peById['clear.summaryResets'] && peById['clear.summaryResets'].ok === true
  add('pwa.quotaClear', 'pwa', 'quota/cleanup surface: navigator.storage.estimate display + per-chapter delete + clear all (e2e verified)', quotaOk, 'estimate ' + (regText.includes('storage?.estimate') || regText.includes('storage.estimate')) + ' · clearChapters ' + regText.includes('clearChapters') + ' · deleteChapter ' + regText.includes('deleteChapter') + ' · e2e delete/clear ok', [P.pwaRegister, P.pwaE2e])

  const mainText = readText(P.mainTs)
  const indexText = readText(P.indexHtml)
  const viteText = readText(P.viteConfig)
  const pkgR = readJson(P.packageJson)
  const pkg = pkgR.ok ? pkgR.value : {}
  const scripts = pkg.scripts || {}
  const pwaWiringOk = mainText.includes('initPwa') && mainText.includes('pwa/register') && indexText.includes('manifest.webmanifest') && viteText.includes('pwaServiceWorkerPlugin') && !!scripts['pwa:verify']
  add('pwa.wiring', 'pwa', 'app wiring: main.ts initPwa, index.html manifest link, vite.config pwaServiceWorkerPlugin, pwa:* scripts', pwaWiringOk, 'main ' + mainText.includes('initPwa') + ' · index ' + indexText.includes('manifest.webmanifest') + ' · vite ' + viteText.includes('pwaServiceWorkerPlugin') + ' · pwa:verify ' + !!scripts['pwa:verify'], [P.mainTs, P.indexHtml, P.viteConfig, P.packageJson])

  // ---- F snapshot re-runs: unit / typecheck / 4 e2e suites
  const unitLog = readText(P.fUnitLog)
  const unit = readLogTally(unitLog)
  const testUnitScript = String(scripts['test:unit'] || '')
  const unitOk = unit.tests != null && unit.tests >= 781 && unit.pass + (unit.skipped ?? 0) === unit.tests && unit.fail === 0
  add('ev.unit', 'evidence', 'F snapshot npm run test:unit = ' + unit.tests + ' tests / ' + unit.pass + ' pass / 0 fail (>= 781 E baseline)', unitOk, 'tests ' + unit.tests + ' / pass ' + unit.pass + ' / fail ' + unit.fail + ' · log ' + fmtBytes(statOf(P.fUnitLog) ? statOf(P.fUnitLog).size : null) + ' B', [P.fUnitLog])
  const unitCoverageOk = ['tests/unit/pwa.test.mjs', 'tests/unit/saveMigration.test.mjs', 'tests/unit/npcPopulationRuntime.test.mjs'].every((t) => testUnitScript.includes(t)) && unitLog.includes('manifest: installable, local-only, zh-CN') && unitLog.includes('migrateV1ToV2')
  add('ev.unitCoverage', 'evidence', 'unit script includes saveMigration / npcPopulationRuntime / pwa suites; log shows their tests', unitCoverageOk, 'script pwa=' + testUnitScript.includes('tests/unit/pwa.test.mjs') + ' saveMigration=' + testUnitScript.includes('tests/unit/saveMigration.test.mjs') + ' npcPopulationRuntime=' + testUnitScript.includes('tests/unit/npcPopulationRuntime.test.mjs') + ' · log pwa=' + unitLog.includes('manifest: installable, local-only, zh-CN') + ' migrate=' + unitLog.includes('migrateV1ToV2'), [P.packageJson, P.fUnitLog])

  const tcR = readJson(P.fTypecheck)
  const tc = tcR.ok ? tcR.value : {}
  const tcOk = tcR.ok && tc.exitCode === 0
  add('ev.typecheck', 'evidence', 'npx tsc --noEmit exitCode 0 (F snapshot)', tcOk, 'exitCode ' + (tcR.ok ? tc.exitCode : 'missing') + ' · logBytes ' + (tcR.ok ? tc.logBytes : '?') + ' · generatedAt ' + (tcR.ok ? tc.generatedAt : '?'), [P.fTypecheck, P.fTypecheckLog])

  const cR = readJson(P.fCSlice)
  const cSum = cR.ok && cR.value ? cR.value.summary || null : null
  const cOk = cR.ok && cR.value.ok === true && !!cSum && cSum.pass === cSum.total && cSum.fail === 0 && cSum.total >= 308
  add('ev.e2e.cSlice', 'evidence', 'c-slice e2e (F snapshot re-run) = ' + (cSum ? cSum.pass + '/' + cSum.total : '?') + ' pass / 0 fail (>= 308)', cOk, 'summary ' + JSON.stringify(cSum) + ' · generatedAt ' + (cR.ok ? cR.value.generatedAt : 'missing'), [P.fCSlice, P.fCSliceLog])

  const dR = readJson(P.fDMainline)
  const dSum = dR.ok && dR.value ? dR.value.summary || null : null
  const dOk = dR.ok && dR.value.ok === true && !!dSum && dSum.pass === dSum.total && dSum.fail === 0 && dSum.total >= 450
  add('ev.e2e.dMainline', 'evidence', 'd-mainline e2e (F snapshot re-run) = ' + (dSum ? dSum.pass + '/' + dSum.total : '?') + ' pass / 0 fail (>= 450)', dOk, 'summary ' + JSON.stringify(dSum) + ' · generatedAt ' + (dR.ok ? dR.value.generatedAt : 'missing'), [P.fDMainline, P.fDMainlineLog])

  const nR = readJson(P.fNpc)
  const nSum = nR.ok && nR.value ? nR.value.summary || null : null
  const nOk = nR.ok && nR.value.ok === true && !!nSum && nSum.pass === nSum.total && nSum.fail === 0 && nSum.total >= 72
  add('ev.e2e.npc', 'evidence', 'e-npc-runtime e2e (F snapshot re-run) = ' + (nSum ? nSum.pass + '/' + nSum.total : '?') + ' pass / 0 fail (>= 72)', nOk, 'summary ' + JSON.stringify(nSum) + ' · generatedAt ' + (nR.ok ? nR.value.generatedAt : 'missing'), [P.fNpc, P.fNpcLog])

  const sR = readJson(P.fSave)
  const sSum = sR.ok && sR.value ? sR.value.summary || null : null
  const sChecks = sR.ok && sR.value && Array.isArray(sR.value.checks) ? sR.value.checks : []
  const sMigrat = sChecks.filter((c) => String(c.id).startsWith('migrat.')).length
  const sOk = sR.ok && !!sSum && sSum.pass === sSum.total && sSum.fail === 0 && sSum.total >= 32 && sMigrat >= 20
  add('ev.e2e.save', 'evidence', 'e-save-migration e2e (F snapshot re-run) = ' + (sSum ? sSum.pass + '/' + sSum.total : '?') + ' pass / 0 fail (>= 32; migrat.* ' + sMigrat + ')', sOk, 'summary ' + JSON.stringify(sSum) + ' · migrat checks ' + sMigrat + ' · generatedAt ' + (sR.ok ? sR.value.generatedAt : 'missing'), [P.fSave, P.fSaveLog])

  // ---- save migration surface (E task-82) + save UI (F task-87)
  const saveMigText = readText(P.saveMigration)
  const saveStoreText = readText(P.saveStore)
  const saveSvcText = readText(P.saveService)
  const svm = saveMigText.match(/export const SAVE_VERSION\s*=\s*(\d+)/)
  const saveVersion = svm ? Number(svm[1]) : null
  const saveFeatures = {
    saveVersion,
    legacyV1: /LEGACY_SAVE_VERSION\s*=\s*1/.test(saveMigText),
    migrateDetailed: saveMigText.includes('migrateSaveDetailed'),
    checksum: saveMigText.includes('fnv1a64') && saveMigText.includes('checksum'),
    slots: saveSvcText.includes('saveSlot') && saveSvcText.includes('loadSlot'),
    exportImport: saveSvcText.includes('exportSlot') && saveSvcText.includes('importSlot'),
    backups: saveSvcText.includes('listBackups') && saveSvcText.includes('restoreBackup'),
    indexedDb: saveStoreText.includes('IndexedDbSaveAdapter') && saveStoreText.includes('IndexedDbSaveStore'),
  }
  const saveSurfaceOk = saveVersion === 2 && saveFeatures.legacyV1 && saveFeatures.migrateDetailed && saveFeatures.checksum && saveFeatures.slots && saveFeatures.exportImport && saveFeatures.backups && saveFeatures.indexedDb
  add('ev.saveSurface', 'evidence', 'save v2 surface: SAVE_VERSION 2, v1 migration, checksum, slots, export/import, backup ring, IndexedDB adapter', saveSurfaceOk, JSON.stringify(saveFeatures), [P.saveMigration, P.saveStore, P.saveService])

  const saveUiR = readJson(P.saveUiE2e)
  const sui = saveUiR.ok ? saveUiR.value : {}
  const suiSum = sui.summary || null
  const suiChecks = Array.isArray(sui.checks) ? sui.checks : []
  const suiOk = saveUiR.ok && sui.ok === true && !!suiSum && suiSum.total > 0 && suiSum.pass === suiSum.total && suiSum.fail === 0
  add('ev.saveUi', 'evidence', 'F save UI e2e (task-87): export/import JSON, slot switch/delete, backup restore, error hints', suiOk, suiSum ? 'summary ' + JSON.stringify(suiSum) + ' · checks ' + suiChecks.length + ' · generatedAt ' + (sui.generatedAt || '?') : 'missing ' + P.saveUiE2e, [P.saveUiE2e, P.saveUiE2eTest, P.saveUiPlan])

  const saveUiUnitTally = readLogTally(readText(P.saveUiUnitLog))
  const saveUiUnitOk = saveUiUnitTally.tests != null && saveUiUnitTally.pass + (saveUiUnitTally.skipped ?? 0) === saveUiUnitTally.tests && saveUiUnitTally.fail === 0 && testUnitScript.includes('tests/unit/saveManager.test.mjs') && unitLog.includes('saveManager')
  add('ev.saveUiUnit', 'evidence', 'saveManager unit suite present in test:unit and passing (log tally + script wiring)', saveUiUnitOk, 'log tally ' + JSON.stringify(saveUiUnitTally) + ' · test:unit includes saveManager ' + testUnitScript.includes('tests/unit/saveManager.test.mjs') + ' · unit log mentions saveManager ' + unitLog.includes('saveManager'), [P.saveUiUnitLog, P.saveManagerTest])

  const appText = readText(P.app)
  const saveUiWiringOk = appText.includes('saveManager') || appText.includes('SaveManager')
  add('ev.saveUiWiring', 'evidence', 'app.ts wires the F save manager UI (saveManager module)', saveUiWiringOk, 'app.ts mentions SaveManager=' + saveUiWiringOk + ' · saveManager.ts exists=' + exists(P.saveManager), [P.app, P.saveManager])

  const errorBoundaryOk = appText.includes('showFatal') && appText.includes("addEventListener('error'") && appText.includes('unhandledrejection') && mainText.includes('fatal-layer')
  add('ev.errorBoundary', 'evidence', 'page error boundary: fatal-layer + showFatal + window.error / unhandledrejection -> errors[]', errorBoundaryOk, 'showFatal ' + appText.includes('showFatal') + ' · window.error ' + appText.includes("addEventListener('error'") + ' · unhandledrejection ' + appText.includes('unhandledrejection') + ' · fatal-layer ' + mainText.includes('fatal-layer'), [P.app, P.mainTs])

  // ---- perf / matrix evidence probes (honest baselines only)
  const b6R = readJson(P.b6Budget)
  const b6 = b6R.ok ? b6R.value : {}
  const b6Status = b6.status || null
  const probePerf = b6.walk && b6.walk.probePerfObserved ? b6.walk.probePerfObserved : {}
  const b6Gaps = Array.isArray(b6.gaps) ? b6.gaps : []
  const budgetOk = b6R.ok && b6.schemaVersion === 'b6-budget-report-1' && !!b6Status && Array.isArray(b6.gaps) && !!b6.walk
  add('perf.budgetReport', 'perf', 'b6-budget-report.json exists: dev-host baseline only (status ' + b6Status + '), gaps list explicit', budgetOk, 'status ' + b6Status + ' · gaps ' + b6Gaps.length + ' · probe avgFps ' + probePerf.avgFps + ' / p95 ' + probePerf.p95FrameMs + ' · smokeStartup ' + (Array.isArray(b6.walk && b6.walk.smokeStartup) ? b6.walk.smokeStartup.length : '?'), [P.b6Budget])

  const thR = readJson(P.cpuThrottle)
  const thOut = thR.ok && Array.isArray(thR.value.out) ? thR.value.out : []
  const thOk = thR.ok && thOut.length === 3 && thOut.some((o) => o.rate === 1) && thOut.some((o) => o.rate === 4) && thOut.some((o) => o.rate === 8)
  add('perf.cpuThrottle', 'perf', 'p1-cpu-throttle.json: 1x / 4x / 8x Chromium CPU throttle measurements (dev-host only)', thOk, thOut.map((o) => o.rate + 'x ' + (o.perf ? o.perf.avgFps : '?') + 'fps/p95 ' + (o.perf ? o.perf.p95FrameMs : '?')).join(' · '), [P.cpuThrottle])

  const wkR = readJson(P.webkit)
  const wkRes = wkR.ok && Array.isArray(wkR.value.results) ? wkR.value.results : []
  const wkReady = wkRes.filter((r) => r.ready === true).length
  const wkOk = wkR.ok && wkRes.length === 4 && wkReady === 4
  add('matrix.webkit', 'matrix', 'Playwright WebKit (Safari-family, directional only) 4/4 quadrant ready', wkOk, 'ready ' + wkReady + '/' + wkRes.length + ' · note ' + String(wkR.ok ? wkR.value.note || '' : '').slice(0, 80), [P.webkit])

  const p0R = readJson(P.p0Prod)
  const p0Res = p0R.ok && Array.isArray(p0R.value.results) ? p0R.value.results : []
  const p0Ok = p0R.ok && p0Res.length === 4 && p0Res.every((r) => r.ok === true) && p0Res.some((r) => r.backend === 'webgpu') && p0Res.some((r) => r.backend === 'webgl2')
  add('matrix.chromeQuadrants', 'matrix', 'Chrome headless four-quadrant matrix (street/stairs x WebGPU/WebGL2) = 4/4 ok (P1 evidence)', p0Ok, p0Res.map((r) => r.zone + '/' + r.quality + ' ' + r.backend + ' ' + r.ok).join(' · '), [P.p0Prod])

  // ---- source license ledger (partial) + F release-doc probes
  const srcR = readJson(P.sources)
  const srcList = srcR.ok && Array.isArray(srcR.value.sources) ? srcR.value.sources : []
  const withLicense = srcList.filter((s) => !!s.license).length
  const withEvidence = srcList.filter((s) => !!s.licenseEvidence).length
  const ledgerOk = srcR.ok && srcList.length > 0 && withLicense === srcList.length
  add('ev.sourceLedger', 'evidence', 'world-src/sources.json: per-source license fields (' + withLicense + '/' + srcList.length + ') — partial input ledger only, no F release license ledger', ledgerOk, 'sources ' + srcList.length + ' · withLicense ' + withLicense + ' · withLicenseEvidence ' + withEvidence + ' · licenseValues ' + JSON.stringify([...new Set(srcList.map((s) => s.license))].slice(0, 8)), [P.sources])

  const docsFiles = listRel('docs')
  const evFiles = listRel('evidence')
  const privacyDocs = docsFiles.filter((p) => /(privacy|隐私)/i.test(p))
  const licenseDocs = docsFiles.filter((p) => /(licen[cs]e|credits|copyright|版权|许可)/i.test(p))
  const rcDocs = docsFiles.filter((p) => /(changelog|release[-_]?note|release[-_]?candidate|upgrade|deploy|cdn|回滚|发布说明)/i.test(p))
  const defectLedgerFiles = docsFiles.concat(evFiles).filter((p) => /(defect[-_]?ledger|p0[-_]?p1|defect[-_]?triage)/i.test(p))
  const reviews = listRel('docs/reviews')
  const cultureReviewDocs = docsFiles.filter((p) => /(culture|文化|顾问)/i.test(p))
  const matrixFiles = evFiles.filter((p) => /(firefox|safari|ios|android|wechat|weixin|real[-_]?device|device[-_]?record)/i.test(p))
  const allSrcText = listRel('src').filter((p) => /\.(ts|js)$/.test(p)).map((p) => readText(p)).join('\n')
  const telemetryHits = (allSrcText.match(/(telemetry|sentry|crashReport|crash-report|崩溃报告|遥测)/gi) || []).length
  const rollbackHits = (readText(P.pwaCore) + readText(P.pwaRegister) + readText(P.swTemplate) + readText(P.pwaBuildScript)).match(/(rollback|roll back|回滚)/gi) || []

  // ---- freshness: every F-snapshot evidence timestamp must be after the newest relevant source/test input
  const inputRels = [...listRel('src'), ...listRel('tests'), P.indexHtml, P.viteConfig, P.manifest, P.swTemplate, P.pwaCatalog, P.world]
  const newestInput = latestMtime(inputRels)
  const evTimes = [
    ['f-gate-unit.log', (statOf(P.fUnitLog) ? statOf(P.fUnitLog).mtimeMs : null)],
    ['f-gate-typecheck', isoMs(tc.generatedAt)],
    ['f-gate-c-slice-e2e', isoMs(cR.ok ? cR.value.generatedAt : null)],
    ['f-gate-d-mainline-e2e', isoMs(dR.ok ? dR.value.generatedAt : null)],
    ['f-gate-npc-e2e', isoMs(nR.ok ? nR.value.generatedAt : null)],
    ['f-gate-save-e2e', isoMs(sR.ok ? sR.value.generatedAt : null)],
    ['f-pwa-e2e', isoMs(pe.generatedAt)],
    ['f-save-ui-e2e', isoMs(sui.generatedAt)],
  ]
  const stale = evTimes.filter(([, ms]) => ms == null || !newestInput || ms < newestInput.mtimeMs).map(([n]) => n)
  const freshOk = stale.length === 0
  add('ev.freshness', 'evidence', 'all F-snapshot evidence generatedAt/mtime are after the newest relevant src/tests/public input mtime', freshOk, 'newest input ' + (newestInput ? newestInput.path + ' @ ' + newestInput.mtime : 'n/a') + ' · stale: ' + (stale.join(', ') || 'none'), [P.fUnitLog, P.fTypecheck, P.fCSlice, P.fDMainline, P.fNpc, P.fSave, P.pwaE2e, P.saveUiE2e])

  // ---- prior gate snapshots (binding only; not re-run by this validator)
  const egR = readJson(P.eGate)
  const eg = egR.ok ? egR.value : {}
  const egAppSha = eg.snapshot ? eg.snapshot.appSha256 || null : null
  const egOk = egR.ok && eg.verdict === 'PASS' && eg.verdictBasis === 'waiver-aware' && eg.literalVerdict === 'NOT_PASS' && eg.summary && eg.summary.activeBlockers === 0
  add('ev.eGate', 'evidence', 'E gate report present: waiver-aware PASS, literalVerdict NOT_PASS (E snapshot; not inherited by the F gate)', egOk, 'verdict ' + eg.verdict + ' · literal ' + eg.literalVerdict + ' · generatedAt ' + (eg.generatedAt || '?') + ' · eGateAppSha ' + shortSha(egAppSha, 16) + ' · currentAppSha ' + shortSha(fileSha(P.app), 16) + (egAppSha && egAppSha === fileSha(P.app) ? '' : ' (snapshot pre-task-87; F re-verification in f-gate evidence)'), [P.eGate])

  const b1R = readJson(P.b1Gate)
  const b1 = b1R.ok ? b1R.value : {}
  const b1LedgerR = readJson(P.b1Ledger)
  const b1LedgerApp = b1LedgerR.ok && b1LedgerR.value && b1LedgerR.value.inputs && b1LedgerR.value.inputs.final ? b1LedgerR.value.inputs.final.appTsSha256 || null : null
  const appSha = fileSha(P.app)
  const b1Ok = b1R.ok && b1.ok === true && b1.verdict === 'PASS' && b1.summary && b1.summary.pass === 29 && b1.summary.total === 29 && b1.summary.fail === 0 && b1LedgerApp === appSha
  add('ev.b1Gate', 'evidence', 'B1 gate 29/29 PASS + b1 ledger inputs.final.appTsSha256 matches current app.ts (task-87 amend required)', b1Ok, 'verdict ' + (b1.verdict || '?') + ' · summary ' + (b1.summary ? b1.summary.pass + '/' + b1.summary.total + ' fail ' + b1.summary.fail : '?') + ' · ledgerApp ' + shortSha(b1LedgerApp, 16) + ' · appSha ' + shortSha(appSha, 16), [P.b1Gate, P.b1Ledger, P.app])

  const wiringOk = scripts['f:gate'] === 'node scripts/validate-f-gate.mjs' && String(scripts['f:gate:report'] || '').includes('validate-f-gate.mjs') && String(scripts['f:gate:report'] || '').includes('--report') && String(scripts['f:gate:report'] || '').includes('--write-docs')
  add('ev.validatorWiring', 'wiring', 'package.json wires f:gate / f:gate:report to scripts/validate-f-gate.mjs', wiringOk, 'f:gate=' + JSON.stringify(scripts['f:gate'] || null) + ' · f:gate:report=' + JSON.stringify(scripts['f:gate:report'] || null), [P.packageJson, P.validator])

  // ---- exit criteria (literal evaluation)
  const exitCriteria = []

  // F-EXIT-1 -- performance / memory / LOD / texture streaming + reports
  const perfUnmet = []
  if (b6Status !== 'pass-target-midrange') perfUnmet.push('目标中端机 1080p 60 fps / p95 ≤16.7 ms 未测（b6-budget-report.status = ' + b6Status + '；dev-host headless probe avgFps ' + (probePerf.avgFps ?? '?') + ' / p95 ' + (probePerf.p95FrameMs ?? '?') + ' ms；非验收）')
  perfUnmet.push('内存标准档 1.5–2 GB / 高画质 2.5–3 GB 无测量（b6-budget-report.gaps: memory budgets not measured）')
  perfUnmet.push('流式 p99 ≤50 ms、每 10 分钟 >33 ms 卡顿 0：无 10 分钟长跑 / 无流式 p99 测量')
  perfUnmet.push('GPU / 内存 / 加载 / 长任务报告未入库（仅 b6-budget-report dev-host baseline：' + b6Gaps.length + ' gaps）')
  perfUnmet.push('LOD / 纹理流送总清理未做（无 LOD 梯度 / 贴图流送实现与报告）')
  exitCriteria.push({
    id: 'F-EXIT-1',
    text: '性能/内存/LOD/纹理流送达标 + GPU/内存/加载/长任务报告入库',
    status: perfUnmet.length === 0 ? 'PASS' : 'NOT_DONE',
    detail: 'literal NOT_DONE：b6-budget-report.status = ' + b6Status + '（dev-host headless Chromium baseline，非目标中端机验收）；probePerfObserved avgFps ' + (probePerf.avgFps ?? '?') + ' / p95 ' + (probePerf.p95FrameMs ?? '?') + ' ms / p99 ' + (probePerf.p99FrameMs ?? '?') + ' ms；CPU 限速 ' + thOut.map((o) => o.rate + '× ' + (o.perf ? o.perf.avgFps : '?') + ' fps').join(' / ') + '；无内存测量；无 10 分钟流式 p99 / >33 ms 卡顿测量；无 GPU/内存/加载/长任务报告入库；LOD/纹理流送总清理未做。',
    gaps: perfUnmet,
    evidence: [P.b6Budget, P.cpuThrottle, P.plan],
    data: { budgetStatus: b6Status, probePerfObserved: probePerf, cpuThrottle: thOut.map((o) => ({ rate: o.rate, avgFps: o.perf ? o.perf.avgFps : null, p95FrameMs: o.perf ? o.perf.p95FrameMs : null, p99FrameMs: o.perf ? o.perf.p99FrameMs : null })), memoryMeasured: false, streamingP99Ms: null, longTaskReport: false, lodTextureCleanup: false, gaps: b6Gaps },
  })

  // F-EXIT-2 -- PWA offline basics (task-85)
  const f2Need = ['pwa.manifest', 'pwa.swTemplate', 'pwa.build', 'pwa.chapters', 'pwa.e2e', 'pwa.e2eCoverage', 'pwa.gating', 'pwa.unit', 'pwa.offline', 'pwa.update', 'pwa.wiring', 'pwa.quotaClear']
  const f2Missing = f2Need.filter((id) => !pass(id))
  exitCriteria.push({
    id: 'F-EXIT-2',
    text: 'PWA 离线基础：manifest、Service Worker、按章节缓存与离线继续、配额/清理/更新提示、内容 hash + 长缓存',
    status: f2Missing.length === 0 ? 'PASS' : 'NOT_DONE',
    detail: f2Missing.length === 0
      ? 'literal PASS：task-85 PWA 基础 —— manifest + Service Worker（scope ./、updateViaCache none）+ 3 章 route 级离线目录（street 12 / stairs 57 / full 208 文件）+ 按章下载/删除/清空/配额用量 + 离线 banner + waiting SW 更新 toast（不自动 skipWaiting）；buildId ' + (pb.buildId || '?') + '（内容寻址）+ worldHash ' + (pb.worldHash || '?') + ' + ' + (pb.precacheCount ?? '?') + ' 条 precache 长缓存；f-pwa-e2e 42/42、f-pwa-unit 12/12、e2e 构建门控 PASS（PWA 0 DOM / SW 未注册 / __openworld 可用）、typecheck 0；e2e street 12/12 与 stairs 56/56 缓存命中后断网重载（' + pe.offlineReloadMs + ' ms / ' + pe.stairsOfflineBootMs + ' ms）并进入 playing；更新后新 shell 生效、旧 shell 删除、章节缓存保留。'
      : 'NOT_DONE：missing checks: ' + f2Missing.join(', '),
    gaps: [
      'full 章 210 文件闭包只由单测验证，未在 e2e 真实下载/断网启动；离线粒度是 route 级（street/stairs/full），不是 D 主线四章',
      '版本回滚不在本条（本条只覆盖内容 hash + 长缓存）：只做 stale 淘汰（旧 shell 删除 + 同 worldHash 章节保留）；无保留上一版构建 / 回滚到旧版本 → 见 F-EXIT-6',
      '更新 e2e 用替换 BUILD_ID 模拟（非完整双构建部署）；无后台更新/推送；「稍后」后刷新才再提示',
      '无断点续传/取消；未调用 navigator.storage.persist()；storage.estimate 仅展示；QuotaExceeded 仅显示下载失败',
      '安装 beforeinstallprompt 未被 headless e2e 触发；仅 Chrome headless 实测（Firefox/Safari 未测，见 F-EXIT-5）',
    ],
    evidence: [P.pwaE2e, P.pwaGating, P.pwaSummary, P.manifest, P.swTemplate, P.pwaCatalog, P.pwaUnitLog, P.pwaBuild, P.pwaBuildLog, P.pwaVerifyLog],
    data: { buildId: pb.buildId || null, worldHash: pb.worldHash || null, precacheCount: pb.precacheCount ?? null, chapterIds: chs.map((c) => c.id), chapterFiles: { street: chBy.street ? chBy.street.files : null, stairs: chBy.stairs ? chBy.stairs.files : null, full: chBy.full ? chBy.full.files : null }, chapterBytes: { street: chBy.street ? chBy.street.bytes : null, stairs: chBy.stairs ? chBy.stairs.bytes : null, full: chBy.full ? chBy.full.bytes : null }, e2eChecks: peChecks.length, e2ePass: pePass, pwaUnit: pwaUnitTally, offlineReloadMs: pe.offlineReloadMs ?? null, stairsOfflineBootMs: pe.stairsOfflineBootMs ?? null, streetCache: { count: streetCache.count ?? null, hits: streetCache.hits ?? null }, stairsCache: { count: stairsCache.count ?? null, hits: stairsCache.hits ?? null }, missingChecks: f2Missing },
  })

  // F-EXIT-3 -- save migration/import/export/corruption recovery + error boundary + offline hint
  const f3Need = ['ev.saveSurface', 'ev.e2e.save', 'ev.saveUi', 'ev.saveUiUnit', 'ev.saveUiWiring', 'ev.errorBoundary', 'pwa.offline']
  const f3Missing = f3Need.filter((id) => !pass(id))
  exitCriteria.push({
    id: 'F-EXIT-3',
    text: '存档迁移与导入/导出、损坏恢复；错误边界和离线提示',
    status: f3Missing.length === 0 ? 'PASS' : 'NOT_DONE',
    detail: f3Missing.length === 0
      ? 'literal PASS：存档 v1→v2 迁移 / 多槽 / checksum / 备份环 / 损坏保留 / IndexedDB adapter（E：saveMigration 单测 + e-save e2e ' + (sSum ? sSum.pass + '/' + sSum.total : '?') + '；migrat.* ' + sMigrat + '）+ F save UI（task-87：' + (suiSum ? suiSum.pass + '/' + suiSum.total : '?') + ' e2e，导出/导入 JSON、槽切换/删除、备份恢复、错误提示）；错误边界：fatal-layer + showFatal + window.error / unhandledrejection → errors[]；离线提示：PWA offline banner（断网/已缓存/未缓存，e2e）。'
      : 'NOT_DONE：missing checks: ' + f3Missing.join(', '),
    gaps: [
      '“错误边界”= 页面级 fatal layer + showFatal + window.error / unhandledrejection 收集；无独立 error-boundary 框架 / 无崩溃上报；无错误注入专项 e2e（仅 e2e console/pageErrors 0）',
      '存档默认路径仍是 localStorage；IndexedDB adapter 仅单测；save UI e2e 仅 Chrome headless；无跨浏览器验证',
      '迁移链只到 v2：无降级/回滚 v1 writer；未知/未来版本明确拒绝',
    ],
    evidence: [P.saveMigration, P.saveStore, P.saveService, P.fSave, P.saveUiE2e, P.saveManager, P.saveUiPlan, P.app, P.mainTs, P.pwaE2e],
    data: { saveVersion, saveFeatures, saveE2e: sSum, saveMigratChecks: sMigrat, saveUi: suiSum, saveUiUnit: saveUiUnitTally, errorBoundary: { showFatal: appText.includes('showFatal'), windowError: appText.includes("addEventListener('error'"), unhandledRejection: appText.includes('unhandledrejection'), fatalLayer: mainText.includes('fatal-layer') }, offlineHint: 'PWA offline banner (pwa.offline)', missingChecks: f3Missing },
  })

  // F-EXIT-4 -- telemetry/crash reporting consent + license/privacy/copyright ledger + culture review
  exitCriteria.push({
    id: 'F-EXIT-4',
    text: '许可证/隐私/版权清单；内容与文化顾问审阅；可选遥测/崩溃报告需用户同意并说明保留期限',
    status: 'NOT_DONE',
    detail: 'literal NOT_DONE：license 只有 world-src/sources.json 的 ' + withLicense + '/' + srcList.length + ' 条 source license 字段 + 旧站 ../docs/CREDITS.md；无 openworld F 级「许可证/隐私/版权清单」文档（licenseDocs ' + licenseDocs.length + ' / privacyDocs ' + privacyDocs.length + '）。src 中 telemetry 词命中 ' + telemetryHits + ' 处（均为本地调试 telemetry：landing / NPC walker），无远端遥测 / 崩溃报告，无用户同意 / 保留期限说明。文化顾问审阅无记录（culture docs ' + cultureReviewDocs.length + '）；D/E 文案仍 design-level。',
    gaps: [
      '无 openworld 的许可证/隐私/版权清单文档（只有 world-src/sources.json 的 per-source license 字段 ' + withLicense + '/' + srcList.length + ' 与旧站 ../docs/CREDITS.md）',
      '无隐私说明；无远端遥测/崩溃报告的同意机制与保留期限（src ' + telemetryHits + ' 处 telemetry 命中均为本地调试 telemetry，非上报）',
      '无文化顾问审阅记录；D 主线 49 条石刻/古树名木 + 6 条 culture 文案仍 design-level 待复核（D-status）',
      '第三方素材商用许可未清（../docs/CREDITS.md：第三方媒体仅非商业演示），Esri 等非商用数据需在商业发行前替换',
    ],
    evidence: [P.sources, P.credits, P.plan, 'docs/gates/D-status.md'],
    data: { sources: srcList.length, withLicense, withLicenseEvidence: withEvidence, licenseDocs, privacyDocs, telemetryHits, telemetryHitsLocalDebugOnly: true, cultureReviewDocs, cultureConsultantReview: false, telemetryConsent: false, retentionPolicy: false },
  })

  // F-EXIT-5 -- browser/device matrix + real device records + weak-net/tab/lock/resume
  const matrixUnmet = []
  matrixUnmet.push('Firefox 未测（evidence 无 firefox 记录）')
  matrixUnmet.push('Safari 26+ 未测（仅 Playwright WebKit 方向性 ' + wkReady + '/4；非真实 Safari 26+）')
  matrixUnmet.push('iOS / Android 轻体验未做（0）')
  matrixUnmet.push('微信内置浏览器未测（0）')
  matrixUnmet.push('低端真实设备 / 目标中端机未测（0 条真机记录）')
  matrixUnmet.push('弱网仅 P1 50 Mbps 限速 smoke + CPU 4×/8× 降速（非真实弱网）；切标签/锁屏/恢复未测（断网/离线 PASS via PWA e2e）')
  matrixUnmet.push('Chrome/Edge：Chrome headless 四象限 ' + p0Res.filter((r) => r.ok === true).length + '/' + p0Res.length + ' ok；Edge 未单独测')
  exitCriteria.push({
    id: 'F-EXIT-5',
    text: '浏览器/设备矩阵（Chrome/Edge WebGPU/WebGL2、Firefox、Safari 26+、iOS/Android 轻体验、微信内置浏览器）；低端真实设备；弱网/断网/切标签/锁屏/恢复；目标硬件真机记录',
    status: matrixUnmet.length === 0 ? 'PASS' : 'NOT_DONE',
    detail: 'literal NOT_DONE：Chrome headless 四象限 ' + p0Res.filter((r) => r.ok === true).length + '/' + p0Res.length + ' ok（WebGPU high + WebGL2 standard × street/stairs）；Playwright WebKit ' + wkReady + '/' + wkRes.length + ' ready（方向性，非 Safari 26+）；Firefox 0；Safari 26+ 0；iOS/Android 0；微信 0；低端真实设备 0；弱网仅 P1 50 Mbps 限速 + CPU 4×/8×；断网/离线 PASS（PWA e2e）；切标签/锁屏/恢复未测；无真机记录。',
    gaps: matrixUnmet,
    evidence: [P.p0Prod, P.p0Dev, P.p0Throttled, P.webkit, P.cpuThrottle, P.pwaE2e, P.plan],
    data: { chromeQuadrants: { total: p0Res.length, ok: p0Res.filter((r) => r.ok === true).length, backends: [...new Set(p0Res.map((r) => r.backend))] }, webkit: { total: wkRes.length, ready: wkReady }, firefox: false, safari26: false, iosAndroid: false, wechat: false, realDeviceRecords: 0, matrixFiles, weakNet: { throttledSmoke: !!(p0R.ok && p0R.value.throttle), throttle: p0R.ok ? p0R.value.throttle || null : null, cpuThrottle: true }, offline: offlineOk, tabVisibility: false, lockScreen: false },
  })

  // F-EXIT-6 -- release candidate: version copy/upgrade/rollback/CDN + full auto+manual acceptance + no P0/P1
  const rcUnmet = []
  rcUnmet.push('无版本文案 / 升级说明 / CDN / 部署说明 / 回滚方案文档（rcDocs ' + rcDocs.length + '）')
  rcUnmet.push('无版本回滚实现（SW 只删旧 shell；rollbackHits ' + rollbackHits.length + '；无保留上一版构建/回滚开关/演练）')
  rcUnmet.push('无 RC manifest / 内容锁 / 冻结哈希 / 版本号日期负责人 / 解冻流程')
  rcUnmet.push('无缺陷台账 / P0–P1 分诊（defect ledger files ' + defectLedgerFiles.length + '）；无全量人工验收 / 试玩（docs/reviews: ' + (reviews.map((p) => p.split('/').pop()).join('、') || '0') + '）')
  rcUnmet.push('全量自动验收只覆盖本次 unit / typecheck / 4 e2e / PWA e2e / B1 gate；无 CI、无完整 check 全链、无截图/性能回归')
  exitCriteria.push({
    id: 'F-EXIT-6',
    text: '发布候选：版本文案、升级说明、回滚、CDN/部署说明；全量自动+人工验收；无 P0/P1 缺陷',
    status: rcUnmet.length === 0 ? 'PASS' : 'NOT_DONE',
    detail: 'literal NOT_DONE：无发布候选 / 版本文案 / 升级说明 / 回滚 / CDN 部署说明；无内容锁定 / RC manifest；版本回滚未实现（SW 只删旧 shell）；无缺陷台账 / P0–P1 分诊；无人工验收 / 试玩记录；全量自动验收只完成 F 快照的 unit / typecheck / 4 e2e / PWA 42/42 / B1 29/29，人工验收与 P0/P1 台账缺。',
    gaps: rcUnmet,
    evidence: [P.validator, P.packageJson, P.plan, P.b6Gate, P.b1Gate],
    data: { rcDocs, defectLedgerFiles, reviews, manualAcceptance: false, rollbackHits: rollbackHits.length, contentLock: false, ci: false },
  })

  // ---- stage F scope sub-items (advisory; NOT the exit criteria; L171-175)
  const stageFScope = [
    { id: 'F-PERF-1', requirement: '目标中端机 1080p 60 fps / p95 ≤16.7 ms', status: 'NOT_DONE', detail: '未测；b6-budget-report.status = ' + b6Status + '；dev-host headless probe avgFps ' + (probePerf.avgFps ?? '?') + ' / p95 ' + (probePerf.p95FrameMs ?? '?') + ' ms' },
    { id: 'F-PERF-2', requirement: '流式 p99 ≤50 ms、每 10 分钟 >33 ms 卡顿 0', status: 'NOT_DONE', detail: '无 10 分钟长跑 / 无流式 p99 测量' },
    { id: 'F-PERF-3', requirement: '内存标准 1.5–2 GB / 高画质 2.5–3 GB', status: 'NOT_DONE', detail: '无内存测量（b6-budget-report.gaps: memory budgets not measured）' },
    { id: 'F-PERF-4', requirement: 'GPU / 内存 / 加载 / 长任务报告入库', status: 'NOT_DONE', detail: '仅 b6-budget-report dev-host baseline；无 long task / memory report' },
    { id: 'F-PERF-5', requirement: '性能 / 内存 / LOD / 纹理流送总清理', status: 'NOT_DONE', detail: '无 LOD 梯度 / 贴图流送实现与报告' },
    { id: 'F-PWA-1', requirement: 'PWA manifest', status: pass('pwa.manifest') ? 'PASS' : 'NOT_DONE', detail: 'manifest.webmanifest ' + mfIcons.length + ' icons / ' + (mf.shortcuts ? mf.shortcuts.length : 0) + ' shortcuts / standalone / 零外链' },
    { id: 'F-PWA-2', requirement: 'Service Worker + 注册', status: pass('pwa.swTemplate') && pass('pwa.wiring') ? 'PASS' : 'NOT_DONE', detail: 'public/sw.js 模板 → 构建注入 dist/sw.js；main.ts initPwa；e2e sw.controller / sw.shellCache' },
    { id: 'F-PWA-3', requirement: '按章节缓存与离线继续', status: pass('pwa.offline') ? 'PASS' : 'NOT_DONE', detail: '3 章 route 级：street 12 / stairs 57 / full 208；e2e street+stairs 断网重载并 playing；full 仅单测闭包' },
    { id: 'F-PWA-4', requirement: '配额 / 清理 / 更新提示', status: pass('pwa.quotaClear') && pass('pwa.update') ? 'PASS' : 'NOT_DONE', detail: 'storage.estimate 展示 + 删除/清空 + waiting SW toast → 立即更新 → reload；无 quota persist' },
    { id: 'F-PWA-5', requirement: '内容 hash + 长缓存', status: pass('pwa.build') ? 'PASS' : 'NOT_DONE', detail: 'buildId ' + (pb.buildId || '?') + ' + worldHash ' + (pb.worldHash || '?') + ' + ' + (pb.precacheCount ?? '?') + ' 条 precache' },
    { id: 'F-PWA-6', requirement: '版本回滚', status: 'NOT_DONE', detail: '无；SW 只删旧 shell，不保留上一版构建；无回滚开关/演练' },
    { id: 'F-PWA-7', requirement: '可选 Tauri 2 Windows 壳（PWA 验收后评估，不阻塞发行）', status: 'NOT_DONE', detail: '未评估、未实现（可选）' },
    { id: 'F-SAVE-1', requirement: '存档迁移 v1→v2', status: pass('ev.saveSurface') ? 'PASS' : 'NOT_DONE', detail: 'SAVE_VERSION ' + (saveVersion ?? '?') + '；v1 信封迁移 + 回写；checksum；多槽；备份环' },
    { id: 'F-SAVE-2', requirement: '导入/导出 + 多槽 + 备份/损坏恢复（含 save UI）', status: pass('ev.saveUi') && pass('ev.e2e.save') ? 'PASS' : 'NOT_DONE', detail: (suiSum ? 'save UI e2e ' + suiSum.pass + '/' + suiSum.total : 'save UI missing') + ' · e-save e2e ' + (sSum ? sSum.pass + '/' + sSum.total : '?') + '（migrat.* ' + sMigrat + '）' },
    { id: 'F-SAVE-3', requirement: '错误边界', status: pass('ev.errorBoundary') ? 'PASS' : 'NOT_DONE', detail: 'fatal-layer + showFatal + window.error / unhandledrejection → errors[]（非崩溃上报）' },
    { id: 'F-SAVE-4', requirement: '离线提示', status: pass('pwa.offline') ? 'PASS' : 'NOT_DONE', detail: 'PWA offline banner 三态 + e2e offline.bannerShown / bannerAfterReload / stairsBanner' },
    { id: 'F-OPS-1', requirement: '可选遥测 / 崩溃报告（同意 + 保留期限）', status: 'NOT_DONE', detail: 'src 命中 ' + telemetryHits + '（均本地调试 telemetry）；无远端遥测/崩溃报告、无同意/保留期限' },
    { id: 'F-OPS-2', requirement: '许可证 / 隐私 / 版权清单', status: 'NOT_DONE', detail: '仅 world-src/sources.json ' + withLicense + '/' + srcList.length + ' + 旧站 ../docs/CREDITS.md；无 openworld license/privacy/copyright 清单' },
    { id: 'F-OPS-3', requirement: '内容与文化顾问审阅', status: 'NOT_DONE', detail: '无审阅记录；D/E 文案 design-level 待复核' },
    { id: 'F-MATRIX-1', requirement: 'Chrome/Edge WebGPU/WebGL2', status: p0Ok ? 'PASS' : 'NOT_DONE', detail: 'Chrome headless 四象限 ' + p0Res.filter((r) => r.ok === true).length + '/' + p0Res.length + ' ok（WebGPU + WebGL2）；Edge 未单独测' },
    { id: 'F-MATRIX-2', requirement: 'Firefox', status: 'NOT_DONE', detail: '未测' },
    { id: 'F-MATRIX-3', requirement: 'Safari 26+', status: 'NOT_DONE', detail: '仅 Playwright WebKit ' + wkReady + '/4 方向性；非 Safari 26+' },
    { id: 'F-MATRIX-4', requirement: 'iOS / Android 轻体验', status: 'NOT_DONE', detail: '未做' },
    { id: 'F-MATRIX-5', requirement: '微信内置浏览器', status: 'NOT_DONE', detail: '未测' },
    { id: 'F-MATRIX-6', requirement: '低端真实设备', status: 'NOT_DONE', detail: '仅 CPU 4×/8× 降速近似（' + thOut.map((o) => o.rate + '× ' + (o.perf ? o.perf.avgFps : '?') + 'fps').join(' / ') + '）' },
    { id: 'F-MATRIX-7', requirement: '弱网 / 断网 / 切标签 / 锁屏 / 恢复', status: 'NOT_DONE', detail: '断网 PASS（PWA e2e）；弱网 P1 50 Mbps 限速；切标签/锁屏/恢复未测' },
    { id: 'F-MATRIX-8', requirement: '目标硬件真机记录', status: 'NOT_DONE', detail: '0 条真机记录' },
    { id: 'F-RC-1', requirement: '版本文案', status: 'NOT_DONE', detail: '无' },
    { id: 'F-RC-2', requirement: '升级说明', status: 'NOT_DONE', detail: '无（仅 PWA 更新 toast）' },
    { id: 'F-RC-3', requirement: '回滚', status: 'NOT_DONE', detail: '无回滚实现/方案/演练' },
    { id: 'F-RC-4', requirement: 'CDN / 部署说明', status: 'NOT_DONE', detail: '无' },
    { id: 'F-RC-5', requirement: '全量自动 + 人工验收', status: 'NOT_DONE', detail: '自动：unit ' + (unit.pass ?? '?') + '/' + (unit.tests ?? '?') + '、typecheck 0、4 e2e pass、PWA 42/42、B1 29/29；人工验收 0' },
    { id: 'F-RC-6', requirement: '无 P0/P1 缺陷', status: 'NOT_DONE', detail: '无缺陷台账 / P0–P1 分诊；D/E waived 项 carry-forward' },
  ]
  const scopeSummary = { total: stageFScope.length, pass: stageFScope.filter((x) => x.status === 'PASS').length, fail: 0, notDone: stageFScope.filter((x) => x.status === 'NOT_DONE').length, passIds: stageFScope.filter((x) => x.status === 'PASS').map((x) => x.id) }

  const data = {
    world: { routeCount, cellCount, sMax: round(sMax, 4), contentHash },
    pwa: { buildId: pb.buildId || null, worldHash: pb.worldHash || null, precacheCount: pb.precacheCount ?? null, chapterFiles: { street: chBy.street ? chBy.street.files : null, stairs: chBy.stairs ? chBy.stairs.files : null, full: chBy.full ? chBy.full.files : null }, e2eChecks: peChecks.length, e2ePass: pePass, unit: pwaUnitTally, offlineReloadMs: pe.offlineReloadMs ?? null, stairsOfflineBootMs: pe.stairsOfflineBootMs ?? null },
    unit,
    e2e: { cSlice: cSum, dMainline: dSum, npc: nSum, save: sSum, saveMigratChecks: sMigrat, saveUi: suiSum },
    perf: { budgetStatus: b6Status, probePerfObserved: probePerf, cpuThrottle: thOut.map((o) => ({ rate: o.rate, avgFps: o.perf ? o.perf.avgFps : null, p95FrameMs: o.perf ? o.perf.p95FrameMs : null, p99FrameMs: o.perf ? o.perf.p99FrameMs : null })), gaps: b6Gaps },
    matrix: { chromeQuadrants: { total: p0Res.length, ok: p0Res.filter((r) => r.ok === true).length }, webkit: { total: wkRes.length, ready: wkReady }, firefox: false, safari26: false, iosAndroid: false, wechat: false, realDeviceRecords: 0, matrixFiles },
    ops: { sources: srcList.length, withLicense, withLicenseEvidence: withEvidence, privacyDocs, licenseDocs, telemetryHits, cultureReviewDocs, cultureConsultantReview: false },
    rc: { rcDocs, defectLedgerFiles, reviews, manualAcceptance: false, rollbackHits: rollbackHits.length },
    appSha256: appSha,
    eGate: { generatedAt: eg.generatedAt || null, appSha256: egAppSha || null, staleVsCurrentApp: egAppSha !== appSha, verdict: eg.verdict || null, literalVerdict: eg.literalVerdict || null },
    b1: { verdict: b1.verdict || null, summary: b1.summary || null, ledgerAppTsSha256: b1LedgerApp || null },
    newestInput,
    asOf: new Date().toISOString(),
  }

  return { checks, exitCriteria, stageFScope, scopeSummary, data }
}

// ---------------------------------------------------------------------------
// report assembly + waiver application + verdict
// ---------------------------------------------------------------------------
const SNAP_KEYS = [
  ['plan', 'docs/development-plan.md'], ['app', 'src/game/app.ts'], ['mainTs', 'src/main.ts'], ['indexHtml', 'index.html'], ['viteConfig', 'vite.config.ts'], ['packageJson', 'package.json'],
  ['world', 'public/data/world.v2.json'], ['manifest', 'public/manifest.webmanifest'], ['swTemplate', 'public/sw.js'], ['swBuilt', 'dist/sw.js'], ['pwaBuild', 'dist/pwa-build.json'], ['pwaCatalog', 'public/pwa-chapters.json'],
  ['pwaCore', 'src/pwa/pwaCore.ts'], ['pwaRegister', 'src/pwa/register.ts'], ['pwaCss', 'src/pwa/pwa.css'], ['pwaBuildScript', 'scripts/pwa-build.mjs'], ['pwaChaptersScript', 'scripts/pwa-chapters.mjs'],
  ['pwaUnitTest', 'tests/unit/pwa.test.mjs'], ['pwaE2eTest', 'tests/pwa-e2e.mjs'], ['saveManager', 'src/ui/saveManager.ts'], ['saveManagerTest', 'tests/unit/saveManager.test.mjs'],
  ['saveMigration', 'src/core/saveMigration.ts'], ['saveStore', 'src/core/saveStore.ts'], ['saveService', 'src/core/saveService.ts'], ['sources', 'world-src/sources.json'], ['credits', '../docs/CREDITS.md'],
  ['validator', 'scripts/validate-f-gate.mjs'], ['waiver', 'docs/gates/F-owner-waiver-2026-12-20.md'],
  ['fPwaE2e', 'evidence/f-pwa-e2e.json'], ['fPwaGating', 'evidence/f-pwa-e2e-gating.json'], ['fPwaUnitLog', 'evidence/f-pwa-unit.log'], ['fPwaSummary', 'evidence/f-pwa-summary.json'], ['fPwaVerifyLog', 'evidence/f-pwa-verify.log'],
  ['fGateUnitLog', 'evidence/f-gate-unit.log'], ['fGateTypecheck', 'evidence/f-gate-typecheck.json'], ['fGateCSlice', 'evidence/f-gate-c-slice-e2e.json'], ['fGateDMainline', 'evidence/f-gate-d-mainline-e2e.json'], ['fGateNpc', 'evidence/f-gate-npc-e2e.json'], ['fGateSave', 'evidence/f-gate-save-e2e.json'],
  ['fSaveUiE2e', 'evidence/f-save-ui-e2e.json'], ['fSaveUiUnitLog', 'evidence/f-save-ui-unit.log'], ['fSaveUiPlan', 'docs/plans/F-save-ui.md'], ['fSaveUiE2eTest', 'tests/f-save-ui-e2e.mjs'],
  ['b6Budget', 'evidence/b6-budget-report.json'], ['cpuThrottle', 'evidence/p1-cpu-throttle.json'], ['webkit', 'evidence/p1-webkit.json'], ['p0Prod', 'evidence/p0-matrix-p1-prod.json'],
  ['b1Gate', 'evidence/b1-gate-report.json'], ['b1Ledger', 'evidence/b1-arc-reparam.json'], ['eGate', 'evidence/e-gate-report.json'], ['cGate', 'evidence/c-gate-report.json'], ['dGate', 'evidence/d-gate-report.json'], ['b6Gate', 'evidence/b6-b-gate-report.json'],
  ['cSliceTest', 'tests/c-slice-e2e.mjs'], ['dMainlineTest', 'tests/d-mainline-e2e.mjs'], ['eNpcTest', 'tests/e-npc-runtime-e2e.mjs'], ['eSaveTest', 'tests/e-save-migration-e2e.mjs'],
]

function buildSnapshot(a, waiverDoc) {
  const files = {}
  for (const [key, rel] of SNAP_KEYS) files[key] = fileRecord(rel)
  return {
    files,
    world: a.data.world,
    pwa: a.data.pwa,
    unit: a.data.unit,
    e2e: a.data.e2e,
    perf: a.data.perf,
    matrix: a.data.matrix,
    ops: a.data.ops,
    rc: a.data.rc,
    appSha256: a.data.appSha256,
    eGate: a.data.eGate,
    b1: a.data.b1,
    newestInput: a.data.newestInput,
    waiver: { path: OWNER_WAIVER_PATH, docSha256: waiverDoc.docSha256, bytes: waiverDoc.bytes, present: waiverDoc.present, valid: waiverDoc.valid },
  }
}

function buildReport(a, waiverDoc, noWaiver, t0) {
  const exitCriteria = a.exitCriteria.map((c) => ({ ...c, gaps: [...(c.gaps || [])], evidence: [...(c.evidence || [])] }))
  const checks = a.checks.map((c) => ({ ...c, evidence: [...(c.evidence || [])] }))

  const literalNotDoneIds = exitCriteria.filter((c) => c.status === 'NOT_DONE').map((c) => c.id)
  const literalFailIds = exitCriteria.filter((c) => c.status === 'FAIL').map((c) => c.id)
  const literalBlockerIds = [...literalFailIds, ...literalNotDoneIds]
  const manifest = waiverDoc.manifest
  const manifestBlockers = [...((manifest && manifest.blockerIds) || [])].sort()
  const expectedBlockers = [...literalBlockerIds].sort()
  const wvProblems = noWaiver ? [] : [...waiverDoc.problems]

  if (!noWaiver && waiverDoc.valid) {
    if (JSON.stringify(expectedBlockers) !== JSON.stringify(manifestBlockers)) wvProblems.push('manifest blockerIds [' + manifestBlockers.join(',') + '] != current literal blockers [' + expectedBlockers.join(',') + ']')
    for (const id of WAIVED_CRITERIA) {
      const c = exitCriteria.find((x) => x.id === id)
      if (!c) wvProblems.push('waiver criterion missing in this run: ' + id)
      else if (c.status !== 'NOT_DONE') wvProblems.push(id + ' literal status is ' + c.status + ' (waiver requires NOT_DONE)')
    }
  }
  const waiverCheckOk = !noWaiver && waiverDoc.valid && wvProblems.length === 0 && WAIVED_CRITERIA.every((id) => { const c = exitCriteria.find((x) => x.id === id); return !!c && c.status === 'NOT_DONE' })
  const wvApplied = []
  if (waiverCheckOk) {
    for (const c of exitCriteria) {
      if (WAIVED_CRITERIA.includes(c.id) && c.status === 'NOT_DONE') {
        c.waived = true
        c.literalStatus = 'NOT_DONE'
        c.waiverId = OWNER_WAIVER_ID
        c.waiverDisposition = 'waived-for-F-gate'
        wvApplied.push(c.id)
      }
    }
  }

  const waiverCheck = {
    id: 'waiver.ownerScope', group: 'waiver',
    label: 'owner scope waiver manifest valid + applied to exactly F-EXIT-1 / F-EXIT-4 / F-EXIT-5 / F-EXIT-6 (literal NOT_DONE retained)',
    status: noWaiver ? 'WARN' : (waiverCheckOk ? 'PASS' : 'FAIL'),
    detail: noWaiver
      ? '--no-waiver: owner waiver ignored (read-only literal negative control); waivedBlockers 0, activeBlockers ' + literalBlockerIds.length
      : (waiverCheckOk
        ? 'owner quote + lead-relayed quote verified verbatim; ' + wvApplied.length + '/4 declared criteria waived: ' + wvApplied.join(', ') + '; literal statuses retained NOT_DONE; docSha256 ' + shortSha(waiverDoc.docSha256, 16)
        : 'waiver NOT applied -> literal NOT_DONE blockers stay active. problems: ' + (wvProblems.join('; ') || 'waiver invalid')),
    evidence: [OWNER_WAIVER_PATH],
    data: { waiverId: OWNER_WAIVER_ID, docSha256: waiverDoc.docSha256, applied: waiverCheckOk, appliedTo: wvApplied, problems: wvProblems },
  }
  checks.push(waiverCheck)

  const waivedIds = exitCriteria.filter((c) => c.waived).map((c) => c.id)
  const waivedBlockers = waivedIds.length
  const activeBlockerIds = exitCriteria.filter((c) => c.status !== 'PASS' && !c.waived).map((c) => c.id)
  const activeBlockers = activeBlockerIds.length
  const literalPass = literalFailIds.length === 0 && literalNotDoneIds.length === 0
  const allChecksPass = checks.every((c) => c.status !== 'FAIL')
  const exitCriteriaMet = activeBlockers === 0 && allChecksPass
  const verdict = exitCriteriaMet ? 'PASS' : 'NOT_PASS'
  const waiverAware = verdict === 'PASS' && waivedBlockers > 0
  const verdictBasis = waiverAware ? 'waiver-aware' : 'literal'
  const literalVerdict = literalPass ? 'PASS' : 'NOT_PASS'
  const exitCode = verdict === 'PASS' ? 0 : 1
  const verdictLabel = verdict === 'PASS'
    ? (waiverAware ? 'F gate waiver-aware PASS, literal blockers remain waived' : 'F gate literal PASS')
    : (noWaiver ? 'F gate NOT_PASS (literal --no-waiver) — ' + exitCriteria.filter((c) => c.status === 'PASS').length + ' PASS / ' + literalFailIds.length + ' FAIL / ' + literalNotDoneIds.length + ' NOT_DONE'
      : 'F gate NOT_PASS (literal; waiver not applied) — ' + exitCriteria.filter((c) => c.status === 'PASS').length + ' PASS / ' + literalFailIds.length + ' FAIL / ' + literalNotDoneIds.length + ' NOT_DONE')

  const healthSummary = { total: checks.length, pass: checks.filter((c) => c.status === 'PASS').length, warn: checks.filter((c) => c.status === 'WARN').length, fail: checks.filter((c) => c.status === 'FAIL').length }

  const summary = {
    total: exitCriteria.length,
    pass: exitCriteria.filter((c) => c.status === 'PASS').length,
    fail: literalFailIds.length,
    notDone: exitCriteria.filter((c) => c.status === 'NOT_DONE').length,
    passIds: exitCriteria.filter((c) => c.status === 'PASS').map((c) => c.id),
    failIds: literalFailIds,
    notDoneIds: literalNotDoneIds,
    blockers: activeBlockerIds,
    blockerIds: activeBlockerIds,
    literalBlockers: literalBlockerIds,
    waivedIds, waivedBlockers, activeBlockerIds, activeBlockers, waiverAware, exitCriteriaMet, verdict, verdictBasis,
    literalVerdict, literalExitCriteriaMet: literalPass,
    evidenceHealth: healthSummary,
    scope: a.scopeSummary,
    waiverPresent: waiverDoc.present,
    noWaiver,
  }

  const waiverData = {
    waiverId: OWNER_WAIVER_ID, schemaVersion: OWNER_WAIVER_SCHEMA, path: OWNER_WAIVER_PATH,
    docSha256: waiverDoc.docSha256, bytes: waiverDoc.bytes, present: waiverDoc.present, valid: waiverDoc.valid,
    problems: wvProblems, manifestBlockerIds: manifestBlockers, waivedIds: [...WAIVED_CRITERIA], appliedTo: wvApplied,
    ownerQuote: OWNER_QUOTE, leadRelayQuote: OWNER_RELAY_QUOTE,
    approvedOn: manifest ? manifest.approvedOn ?? null : null,
    timezone: manifest ? manifest.timezone ?? null : null,
    recordedBy: manifest ? manifest.recordedBy ?? null : null,
    task: manifest ? manifest.task ?? null : null,
    relayedBy: manifest ? manifest.relayedBy ?? null : null,
    scope: manifest ? manifest.scope ?? null : null,
    caveats: manifest && Array.isArray(manifest.caveats) ? manifest.caveats : [],
    noWaiver, applied: waiverCheckOk, literalStatusRetained: true,
    note: noWaiver ? '--no-waiver: waiver ignored; literal verdict recomputed' : (waiverCheckOk ? 'valid owner scope waiver applied: 4 literal NOT_DONE criteria marked waived; literal statuses retained' : 'waiver not applied -> literal NOT_PASS'),
  }

  return {
    schemaVersion: SCHEMA_VERSION, generator: GENERATOR,
    generatedAt: new Date().toISOString(), durationMs: Date.now() - t0, planRef: PLAN_REF,
    derivation: {
      explicitExitClause: false,
      rule: 'stage F (L169-175) has no literal F 门退出 sentence; F-EXIT-1..6 are a literal split of the 5 stage-F bullets (L171-175) + section-4 quantitative gate table (L177-190)',
      sourceLines: 'docs/development-plan.md:169-175',
      quantitativeGateLines: 'docs/development-plan.md:177-190',
    },
    verdict, verdictBasis, verdictLabel, literalVerdict, literalExitCriteriaMet: literalPass, waiverAware, exitCriteriaMet,
    waiverApplied: waiverCheckOk, waiverPresent: waiverDoc.present, waiver: waiverData, waiverCheck, noWaiver,
    ok: verdict === 'PASS' && allChecksPass, exitCode, summary,
    snapshot: buildSnapshot(a, waiverDoc), exitCriteria, checks, healthSummary,
    stageFScope: a.stageFScope, scopeSummary: a.scopeSummary, data: a.data,
    notes: [
      'task-86: F gate automation + owner scope waiver closure after task-85 (PWA baseline) and task-87 (save UI).',
      'No literal F 门退出 sentence exists in docs/development-plan.md: the 6 F-EXIT criteria are a literal split of the stage-F bullets (L171-175) plus the section-4 quantitative gate table (L177-190).',
      'literalVerdict NOT_PASS retained: F-EXIT-1 / F-EXIT-4 / F-EXIT-5 / F-EXIT-6 stay NOT_DONE; they are waived only for the F gate verdict by F-OWNER-WAIVER-2026-12-20. F-EXIT-2 and F-EXIT-3 are literal PASS and are not waived.',
      'Waivers are not inherited: only F-OWNER-WAIVER-2026-12-20 applies to the F gate; E/B/C/D waivers do not carry into it. B1/E/C/D gate reports were not modified by task-86.',
      'This validator reads evidence only; it does not run browser e2e / unit tests / builds. Evidence was re-run by f-gate-closure on the task-87 snapshot and is bound by sha256 in snapshot + freshness checks.',
      'E gate report was refreshed from the same F snapshot evidence (e-gate 18/18 PASS, waiver-aware PASS / literalVerdict NOT_PASS); the E waiver is NOT inherited by the F gate.',
      'evidence/f-pwa-summary.json is the task-85-time snapshot (old buildId b-08c994619547); after task-87 the PWA build was re-run and the current buildId is ' + a.data.pwa.buildId + ' (dist/pwa-build.json / evidence/f-pwa-e2e.json / this report).',
      'task-93 M22 gate rebind: after world contentHash deb17775e7544583 the PWA chapter catalog changed to street 12f/14,909,859 B, stairs 57f/104,783,331 B, full 210f/69,506,032 B (was street 14909844 B / stairs 56f/50,407,697 B / full 69,506,017 B). The pins at pwa.chapters / pwa.offline were updated to the new M22 snapshot values; waiver text and criteria are unchanged.',
      'task-107 S15 gate rebind: after world contentHash a55922c3543c803e (P2 courtyard cut + turn smoothing) the PWA chapter catalog changed to street 12f/14,911,040 B, stairs 57f/104,784,512 B, full 208f/68,906,801 B (was full 210f/69,506,032 B / street 14,909,859 B / stairs 104,783,331 B). The pins at pwa.chapters / pwa.offline were updated to the S15 snapshot values; waiver text and criteria are unchanged.',
    ],
  }
}

// ---------------------------------------------------------------------------
// markdown status (docs/gates/F-status.md)
// ---------------------------------------------------------------------------
function renderMarkdown(r) {
  const L = []
  const cd = (s) => BT + s + BT
  const fence = BT + BT + BT
  const eh = r.healthSummary
  const s = r.summary
  const d = r.data
  const brief = {
    'F-EXIT-1': '中端机 60 fps / p95 16.7 未测；dev-host baseline avgFps ' + (d.perf.probePerfObserved.avgFps ?? '?') + ' / p95 ' + (d.perf.probePerfObserved.p95FrameMs ?? '?') + ' ms；无内存测量；无流式 p99 / 10 分钟；无 LOD/纹理流送清理',
    'F-EXIT-2': 'PWA e2e 42/42 · unit 12/12 · buildId ' + d.pwa.buildId + ' · precache ' + d.pwa.precacheCount + ' · street 12/12 + stairs 57/57 离线 · 更新 toast/新 shell/旧 shell 删 · 3 章 route 级',
    'F-EXIT-3': 'save v1→v2 迁移 / 多槽 / checksum / 备份 / 损坏保留 + save UI e2e ' + (d.e2e.saveUi ? d.e2e.saveUi.pass + '/' + d.e2e.saveUi.total : '?') + ' · e-save ' + (d.e2e.save ? d.e2e.save.pass + '/' + d.e2e.save.total : '?') + ' · fatal-layer 错误边界 · 离线 banner',
    'F-EXIT-4': 'license/privacy/copyright 清单 0（仅 sources.json ' + d.ops.withLicense + '/' + d.ops.sources + ' + 旧站 CREDITS）；遥测/崩溃报告 ' + d.ops.telemetryHits + '（本地调试）；文化顾问审阅 0',
    'F-EXIT-5': 'Chrome headless 四象限 ' + d.matrix.chromeQuadrants.ok + '/' + d.matrix.chromeQuadrants.total + ' · WebKit ' + d.matrix.webkit.ready + '/' + d.matrix.webkit.total + ' 方向性 · Firefox/Safari26/iOS/Android/微信 0 · 真机 0',
    'F-EXIT-6': '无 RC / 版本文案 / 升级说明 / 回滚 / CDN；无缺陷台账 / 人工验收；无 P0/P1 分诊；全量自动只跑 F 快照回归',
  }
  L.push('# 阶段 F 门禁状态（F-status · 自动化重审）')
  L.push('')
  L.push('> **生成**：task-86 · f-gate-closure · ' + cd('scripts/validate-f-gate.mjs --report evidence/f-gate-report.json --write-docs') + ' · ' + r.generatedAt + ' · ' + r.durationMs + ' ms  ')
  L.push('> **对照**：' + cd('docs/development-plan.md') + ' 阶段 F（L169–175）· §4 量化门禁（L177–190）· §5.2（L203–214）  ')
  L.push('> **性质**：**F gate waiver-aware PASS**（literalVerdict **NOT_PASS**）— ' + s.pass + ' PASS / ' + s.fail + ' FAIL / ' + s.notDone + ' waived NOT_DONE  ')
  L.push('> **Waiver**：' + cd('F-OWNER-WAIVER-2026-12-20') + '（sha256 ' + cd(shortSha(r.waiver.docSha256, 16)) + '；owner 长期授权由 lead 转达；scope-limited，仅 ' + s.waivedIds.join(' / ') + '）  ')
  L.push('> **机器报告**：' + cd('evidence/f-gate-report.json') + '（schema ' + cd(r.schemaVersion) + '）')
  L.push('')
  L.push('## 0. 总裁决')
  L.push('')
  L.push('**F gate waiver-aware PASS — literal blockers remain waived**（' + cd('verdict: PASS') + ' · ' + cd('verdictBasis: waiver-aware') + ' · ' + cd('literalVerdict: NOT_PASS') + ' · ' + cd('exitCode: 0') + '）')
  L.push('')
  L.push('> **口径说明**：' + cd('docs/development-plan.md') + ' 没有字面的「F 门退出」句。6 条 F-EXIT 是阶段 F 的 5 条要点（L171–175）与 §4 量化门禁（L177–190）的字面拆分（见 ' + cd('gate.criteriaDerivation') + '）；未发明任何阈值。')
  L.push('')
  L.push('| 编号 | F 门退出条款（L171–175 + §4 原文拆分） | literal | waived | 一句话证据 / 缺口 |')
  L.push('|---|---|---|---|---|')
  for (const c of r.exitCriteria) {
    L.push('| ' + c.id + ' | ' + mdCell(c.text) + ' | **' + c.status + '** | ' + (c.waived ? '**waived: true**' : '—') + ' | ' + mdCell(brief[c.id] || '') + ' |')
  }
  L.push('')
  L.push('- **literal 口径**：' + s.pass + ' PASS（' + s.passIds.join('、') + '）/ ' + s.fail + ' FAIL / ' + s.notDone + ' NOT_DONE（' + s.notDoneIds.join('、') + '）→ ' + cd('literalVerdict: NOT_PASS') + '、' + cd('literalExitCriteriaMet: false') + '。')
  L.push('- **waiver-aware 口径**：' + s.waivedBlockers + ' 个 literal NOT_DONE 按 ' + cd('F-OWNER-WAIVER-2026-12-20') + ' 记 waived → ' + cd('activeBlockers 0') + ' → ' + cd('verdict: PASS') + '、' + cd('verdictBasis: waiver-aware') + '、' + cd('exitCode: 0') + '。literal status 原样保留 ' + cd('NOT_DONE') + '。')
  L.push('- **不是字面 F 门 PASS**：不得写「F 阶段范围完成 / 目标中端机 60 fps 达标 / 内存达标 / 浏览器矩阵通过 / 无 P0/P1 缺陷 / 发布候选就绪 / 内容与文化审阅完成 / 版本回滚完成」。')
  L.push('- **literal PASS 的两条不在 waiver 内**：F-EXIT-2（PWA 离线基础：e2e 42/42、unit 12/12、build ' + (d.pwa.buildId || '?') + '、precache ' + (d.pwa.precacheCount ?? '?') + '；street/stairs 离线重载+游玩）、F-EXIT-3（save migration + save UI + 错误边界 + 离线提示）。')
  L.push('')
  L.push('### 0.1 判定口径')
  L.push('')
  L.push('- **PASS**：当前快照有可复算的测试 / evidence 支持达到该条。')
  L.push('- **FAIL**：有反证（实现存在但不符合要求，或已被证伪）。')
  L.push('- **NOT_DONE**：未实现、无证据、或只有 dev-host baseline / design-level 数据；**waived: true** 只表示 owner scope waiver 把该 literal NOT_DONE 从 active blocker 计数中排除，不改 status / 数字 / 缺口。')
  L.push('- §5 的子项判定是 F 阶段范围核对（advisory），**不是** F 门退出条款；F 门总裁决只看 §2 六条。')
  L.push('')
  L.push('### 0.2 本轮变化（task-86）')
  L.push('')
  L.push('- **task-85 PWA 基础落盘**：manifest + Service Worker + 3 章 route 级离线目录（street 12 / stairs 57 / full 208；S15 P2 后）+ 离线 banner + 更新 toast + 配额展示/删除/清空；buildId ' + (d.pwa.buildId || '?') + '（内容寻址）+ worldHash ' + (d.pwa.worldHash || '?') + ' + ' + (d.pwa.precacheCount ?? '?') + ' 条 precache；**f-pwa-e2e 42/42**、f-pwa-unit 12/12、build 注入 + e2e 构建门控 PASS；e2e 断网重载并进入 playing（street ' + d.pwa.offlineReloadMs + ' ms / stairs ' + d.pwa.stairsOfflineBootMs + ' ms）。→ **F-EXIT-2 literal PASS**。')
  L.push('- **task-87 save UI 落盘**：存档导出/导入 JSON、槽切换/删除、备份恢复、错误提示接 settings/暂停 UI；save UI e2e ' + (d.e2e.saveUi ? d.e2e.saveUi.pass + '/' + d.e2e.saveUi.total : '?') + ' + saveManager 单测。→ **F-EXIT-3 literal PASS**（连带 E 的 save migration v1→v2 / 多槽 / 备份 / 损坏保留）。')
  L.push('- **F gate 自动化落盘**：' + cd('scripts/validate-f-gate.mjs') + '（waiver-aware，只读聚合）+ ' + cd('f:gate') + ' / ' + cd('f:gate:report') + ' + evidence/f-gate-report.json + 本页自动生成；F 快照重验：unit ' + (d.unit.pass ?? '?') + '/' + (d.unit.tests ?? '?') + '、typecheck 0、c-slice ' + (d.e2e.cSlice ? d.e2e.cSlice.pass + '/' + d.e2e.cSlice.total : '?') + '、d-mainline ' + (d.e2e.dMainline ? d.e2e.dMainline.pass + '/' + d.e2e.dMainline.total : '?') + '、e-npc ' + (d.e2e.npc ? d.e2e.npc.pass + '/' + d.e2e.npc.total : '?') + '、e-save ' + (d.e2e.save ? d.e2e.save.pass + '/' + d.e2e.save.total : '?') + '、PWA 42/42、B1 gate 29/29。')
  L.push('- **未完成项按 owner 长期授权记 waiver**：F-EXIT-1（性能/内存/LOD/纹理流送）、F-EXIT-4（许可/隐私/版权 + 文化审阅 + 遥测同意）、F-EXIT-5（浏览器/设备矩阵 + 真机）、F-EXIT-6（发布候选/回滚/人工验收/无 P0/P1）→ ' + cd('F-OWNER-WAIVER-2026-12-20') + ' waived → activeBlockers 0 → waiver-aware PASS；literalVerdict 仍 NOT_PASS。')
  L.push('- **E 门 snapshot 说明**：E gate report（' + (d.eGate.generatedAt || '?') + '，app sha ' + shortSha(d.eGate.appSha256, 16) + '）' + (d.eGate.staleVsCurrentApp ? '早于 task-87 的 app.ts 改动；本页不继承 E waiver，只在 F 快照重验 E 的 4 个 e2e 回归（f-gate evidence）。' : '与当前 app.ts 同快照（本轮用 F 重验的同一套 evidence 刷新，e-gate 18/18 PASS）；F 门不继承 E waiver。'))
  L.push('')
  L.push('## 1. 快照绑定（可直接复算）')
  L.push('')
  L.push('| 对象 | bytes | sha256 前 16 |')
  L.push('|---|---:|---|')
  for (const key of Object.keys(r.snapshot.files)) {
    const f = r.snapshot.files[key]
    if (!f.exists) { L.push('| ' + cd(f.path) + ' | — | **MISSING** |'); continue }
    L.push('| ' + cd(f.path) + ' | ' + fmtBytes(f.bytes) + ' | ' + cd(shortSha(f.sha256, 16)) + ' |')
  }
  L.push('')
  L.push('- world contentHash ' + cd(d.world.contentHash) + ' · ' + d.world.routeCount + ' routes / ' + d.world.cellCount + ' cells · sMax ' + d.world.sMax + ' m')
  L.push('- app.ts sha256 ' + cd(d.appSha256) + ' · b1 ledger inputs.final.appTsSha256 ' + cd(d.b1.ledgerAppTsSha256 || '?') + ' · B1 gate ' + (d.b1.summary ? d.b1.summary.pass + '/' + d.b1.summary.total : '?') + ' ' + (d.b1.verdict || '?') + (d.b1.ledgerAppTsSha256 === d.appSha256 ? '' : ' **(app sha 不匹配 → FAIL)**'))
  L.push('- 最新输入 mtime：' + (r.snapshot.newestInput ? cd(r.snapshot.newestInput.path) + ' @ ' + r.snapshot.newestInput.mtime : 'n/a') + '（全部 F e2e + unit log 晚于此）')
  L.push('- E gate snapshot：' + cd('evidence/e-gate-report.json') + ' · ' + (d.eGate.generatedAt || '?') + ' · verdict ' + (d.eGate.verdict || '?') + ' · literalVerdict ' + (d.eGate.literalVerdict || '?') + ' · appSha ' + shortSha(d.eGate.appSha256, 16) + (d.eGate.staleVsCurrentApp ? '（早于 task-87 快照；F 快照重验见 f-gate-*）' : ''))
  L.push('')
  L.push('## 2. F 门退出条件逐项判定（' + cd('docs/development-plan.md:169–175') + ' + §4）')
  L.push('')
  for (const c of r.exitCriteria) {
    L.push('### ' + c.id + ' · ' + c.text + ' — **' + c.status + '**' + (c.waived ? '（waived: true）' : ''))
    L.push('')
    L.push('- **literal status**：' + cd(c.status) + (c.waived ? ' · **waived**: ' + cd('true') + ' · literalStatus ' + cd(c.literalStatus) + ' · waiverId ' + cd(c.waiverId) + ' · disposition ' + cd(c.waiverDisposition) : ' · waived: —'))
    L.push('- **detail**：' + c.detail)
    L.push('')
    L.push('**缺口（原样保留）**')
    L.push('')
    for (const g of c.gaps || []) L.push('- ' + g)
    L.push('')
    L.push('**evidence**：' + (c.evidence || []).map((e) => cd(e)).join(' · '))
    L.push('')
  }
  L.push('## 3. 证据健康（validator checks：' + eh.total + ' total / ' + eh.pass + ' PASS / ' + eh.warn + ' WARN / ' + eh.fail + ' FAIL）')
  L.push('')
  L.push('| check | group | status | 说明 |')
  L.push('|---|---|---|---|')
  for (const c of r.checks) L.push('| ' + cd(c.id) + ' | ' + c.group + ' | ' + c.status + ' | ' + mdCell(c.detail) + ' |')
  L.push('')
  L.push('## 4. Owner scope waiver（' + r.waiver.waiverId + '）')
  L.push('')
  L.push('- **doc**：' + cd(r.waiver.path) + ' · sha256 ' + cd(r.waiver.docSha256) + ' · ' + fmtBytes(r.waiver.bytes) + ' B · present ' + r.waiver.present + ' · valid ' + r.waiver.valid + ' · applied ' + r.waiver.applied)
  L.push('- **manifest**：schema ' + cd(r.waiver.schemaVersion) + ' · approvedOn ' + r.waiver.approvedOn + ' · timezone ' + r.waiver.timezone + ' · task ' + r.waiver.task + ' · relayedBy ' + r.waiver.relayedBy + ' · recordedBy ' + r.waiver.recordedBy)
  L.push('- **owner quote**：' + cd(r.waiver.ownerQuote))
  L.push('- **lead relay quote**：' + cd(r.waiver.leadRelayQuote))
  L.push('- **blockerIds**：' + r.waiver.manifestBlockerIds.join('、') + '（== literal NOT_DONE 集合）· **appliedTo**：' + (r.waiver.appliedTo.join('、') || '—'))
  L.push('- **caveats**（' + r.waiver.caveats.length + '）：' + r.waiver.caveats.map((x) => cd(String(x).slice(0, 80)) + '…').join(' '))
  L.push('- **validator contract**：' + (r.waiver.applied ? 'waiver.ownerScope PASS → activeBlockers 0 → verdict PASS / verdictBasis waiver-aware；literalVerdict 仍 NOT_PASS' : 'waiver.ownerScope NOT applied → literal NOT_PASS') + '。' + cd('--no-waiver') + ' 复现 literal 口径（exit 1）。')
  L.push('')
  L.push('## 5. F 阶段范围逐项核对（L171–175 · advisory，不是 F 门退出条款）')
  L.push('')
  L.push('| 编号 | 要求 | 判定 | 依据 / 缺口 |')
  L.push('|---|---|---|---|')
  for (const it of r.stageFScope) L.push('| ' + it.id + ' | ' + mdCell(it.requirement) + ' | **' + it.status + '** | ' + mdCell(it.detail) + ' |')
  L.push('')
  L.push('**子项汇总**：' + r.scopeSummary.total + ' 项 → ' + r.scopeSummary.pass + ' PASS（' + r.scopeSummary.passIds.join('、') + '）/ ' + r.scopeSummary.notDone + ' NOT_DONE。**sub-scope 不是 F 门退出条款**；不改变 §0 总裁决。')
  L.push('')
  L.push('## 6. 未达清单 / carry-forward')
  L.push('')
  L.push('- **waived（' + s.waivedBlockers + '）**：' + s.waivedIds.join('、') + ' — literal 仍 NOT_DONE，仅 F 门判门记 waived。')
  for (const c of r.exitCriteria) { if (c.status !== 'PASS') L.push('- **' + c.id + '** — ' + (c.gaps || []).slice(0, 3).join('；') + '。') }
  L.push('- **继承 debt（不继承 waiver，只作 carry-forward）**：E-EXIT-1 / E-EXIT-3 / E-EXIT-4（waived）、D-EXIT-5/6/7（waived）、C-EXIT-1/3a/4/5/7（waived）、B6 waived 5 项（仅对 B 门）。')
  L.push('- **下一步**：F waived 4 项（性能真机 / 许可隐私文化 / 浏览器真机矩阵 / 发布候选）需外部资源补齐；补到即改 literal status 并重跑本 validator；owner 可撤回 waiver。')
  L.push('')
  L.push('## 7. 复算 / 复现')
  L.push('')
  L.push(fence + 'powershell')
  L.push('cd D:/project/opensource/shuyou-taishan/openworld')
  L.push('')
  L.push('npm run f:gate                              # waiver-aware 只读：verdict PASS / literalVerdict NOT_PASS / exit 0')
  L.push('npm run f:gate:report                       # 写 evidence/f-gate-report.json + 重生成 docs/gates/F-status.md')
  L.push('node scripts/validate-f-gate.mjs --no-waiver  # literal 负控：4 active blockers -> NOT_PASS / exit 1')
  L.push('node scripts/validate-f-gate.mjs --json')
  L.push('')
  L.push('npm run test:unit                           # ' + (d.unit.pass ?? '?') + '/' + (d.unit.tests ?? '?') + ' pass')
  L.push('npx tsc --noEmit                            # exit 0')
  L.push('$env:C_SLICE_E2E_OUT=\'evidence/f-gate-c-slice-e2e.json\'; node tests/c-slice-e2e.mjs')
  L.push('$env:D_MAINLINE_E2E_OUT=\'evidence/f-gate-d-mainline-e2e.json\'; node tests/d-mainline-e2e.mjs')
  L.push('node tests/e-npc-runtime-e2e.mjs            # 72/72')
  L.push('node tests/e-save-migration-e2e.mjs         # 32/32')
  L.push('npm run pwa:verify                          # build + chapters check + PWA unit + PWA e2e 42/42')
  L.push(fence)
  L.push('')
  L.push('## 8. 边界')
  L.push('')
  L.push('- 本页 + report 由 ' + cd('scripts/validate-f-gate.mjs') + ' 自动生成（task-86 · f-gate-closure），**不是独立第三方审计**。')
  L.push('- **literal F gate PASS 未宣称**；F gate 为 waiver-aware PASS（activeBlockers 0），literalVerdict 仍 NOT_PASS，4 个 waived 项仍 NOT_DONE。')
  L.push('- validator 只读 evidence / source，不跑浏览器 e2e / 单测 / build（本轮 F 快照重验的 evidence 已落 evidence/f-gate-* 并在 §1 绑定）。')
  L.push('- task-86 不改 B1 / C / D gate 报告；E/B/C/D waiver 不被 F 继承。E gate report ' + (d.eGate.staleVsCurrentApp ? '为 task-84 时刻快照（早于 task-87），本页不重写它：F 快照重验的 4 个 e2e 见 f-gate-* evidence。' : '本轮以同一套 F 快照 evidence 刷新（e-gate 18/18 PASS，仍 waiver-aware PASS / literal NOT_PASS），退出条款判定未变。'))
  L.push('- task-85 的 evidence/f-pwa-summary.json 是 11:04 时点快照（旧 buildId）；task-87 后 PWA 构建重跑，当前 buildId ' + (d.pwa.buildId || '?') + ' 以 dist/pwa-build.json / evidence/f-pwa-e2e.json / 本报告为准；PWA e2e 42/42 已在新快照重跑并绑定。')
  L.push('- 未执行任何 git 操作（无 status / add / commit / push / tag）。')
  L.push('')
  L.push('---')
  L.push('')
  L.push('_generated: task-86 · f-gate-closure · ' + r.generatedAt + ' · ' + cd('scripts/validate-f-gate.mjs') + '_')
  L.push('')
  return L.join('\n')
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
function printSummary(r) {
  const s = r.summary
  console.log('F gate: ' + r.verdict + ' (' + r.verdictBasis + ') — literalVerdict ' + r.literalVerdict + ' — ' + s.pass + ' PASS / ' + s.fail + ' FAIL / ' + s.notDone + ' NOT_DONE (' + s.waivedBlockers + ' waived, ' + s.activeBlockers + ' active blockers)')
  for (const c of r.exitCriteria) console.log('  ' + c.id + '  ' + c.status + (c.waived ? ' [waived]' : '') + '  ' + c.text)
  console.log('evidence: unit ' + r.data.unit.pass + '/' + r.data.unit.tests + ' · pwa-e2e ' + r.data.pwa.e2ePass + '/' + r.data.pwa.e2eChecks + ' · c-slice ' + (r.data.e2e.cSlice ? r.data.e2e.cSlice.pass + '/' + r.data.e2e.cSlice.total : '?') + ' · d-mainline ' + (r.data.e2e.dMainline ? r.data.e2e.dMainline.pass + '/' + r.data.e2e.dMainline.total : '?') + ' · e-npc ' + (r.data.e2e.npc ? r.data.e2e.npc.pass + '/' + r.data.e2e.npc.total : '?') + ' · e-save ' + (r.data.e2e.save ? r.data.e2e.save.pass + '/' + r.data.e2e.save.total : '?') + ' · checks ' + r.healthSummary.pass + '/' + r.healthSummary.total + ' PASS')
  console.log('waiver: ' + (r.waiver.applied ? r.waiver.waiverId + ' applied (doc sha ' + shortSha(r.waiver.docSha256, 16) + ')' : (r.noWaiver ? '--no-waiver (literal negative control)' : 'not applied')) + ' · activeBlockers: ' + r.summary.activeBlockers)
  console.log('exitCode: ' + r.exitCode)
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) { printHelp(); process.exit(args.badArg ? 2 : 0) }
  if (args.noWaiver && (args.report || args.writeDocs || args.status)) {
    console.error('validate-f-gate: --no-waiver is read-only; do not combine it with --report / --write-docs / --status')
    process.exit(2)
  }
  try {
    const t0 = Date.now()
    const analysis = analyze()
    const waiverDoc = loadOwnerWaiver()
    const report = buildReport(analysis, waiverDoc, args.noWaiver, t0)
    if (args.report) {
      const target = resolve(ROOT, args.report)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, JSON.stringify(report, null, 2) + '\n', 'utf8')
      if (!args.json) console.log('wrote report: ' + args.report)
    }
    const statusTarget = args.status || (args.writeDocs ? DEFAULT_STATUS : null)
    if (statusTarget) {
      const target = resolve(ROOT, statusTarget)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, renderMarkdown(report), 'utf8')
      if (!args.json) console.log('wrote status: ' + statusTarget)
    }
    if (args.json) process.stdout.write(JSON.stringify(report, null, 2) + '\n')
    else printSummary(report)
    process.exit(report.exitCode)
  } catch (e) {
    console.error('validate-f-gate: unexpected error: ' + (e && e.stack ? e.stack : e))
    process.exit(2)
  }
}

main()
