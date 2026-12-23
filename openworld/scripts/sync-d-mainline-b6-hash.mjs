#!/usr/bin/env node
/**
 * sync-d-mainline-b6-hash.mjs — keep the D mainline integration manifest's B6 evidence hash in sync.
 *
 * evidence/d-mainline-integration.json.evidenceHashes binds evidence/b6-b-gate-report.json.
 * Every `b6:gate` run rewrites that report (generatedAt / live numbers), so a bare
 * `npm run b6:gate` left the manifest evidenceHash stale and made validate-d-gate's
 * ev.dmainline.integration.integrity FAIL (evidenceHashes 10/11) -> D-EXIT-3/4/8 FAIL.
 * package.json's b6:gate chains this script after `validate-b-gate --report ... --budget ...`:
 * it re-hashes the B6 report, refreshes tests.b6Gate metadata, and appends a rebindHistory entry.
 *
 * Safety: refuses to rebind when the B6 report is not waiver-aware PASS, or when any OTHER
 * manifest hash is stale (that must be fixed by its own producer / rebind, not hidden here).
 * Only evidence/d-mainline-integration.json is written.
 *
 * Usage: node scripts/sync-d-mainline-b6-hash.mjs [--quiet]
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MANIFEST = 'evidence/d-mainline-integration.json'
const B6_REPORT = 'evidence/b6-b-gate-report.json'
const B6_BUDGET = 'evidence/b6-budget-report.json'
const QUIET = process.argv.includes('--quiet')
const sha = (buf) => createHash('sha256').update(buf).digest('hex')
const read = (rel) => readFileSync(resolve(ROOT, rel))

const b6buf = read(B6_REPORT)
const b6 = JSON.parse(b6buf.toString('utf8'))
if (b6.verdict !== 'PASS' || b6.waiverAware !== true || b6.literalVerdict !== 'NOT_PASS') {
  console.error('[sync-d-mainline-b6-hash] refusing: ' + B6_REPORT + ' is not waiver-aware PASS (verdict=' + b6.verdict + ', waiverAware=' + b6.waiverAware + ', literalVerdict=' + b6.literalVerdict + ')')
  process.exit(1)
}

const m = JSON.parse(read(MANIFEST).toString('utf8'))
const before = JSON.stringify(m)

// 1) every OTHER manifest hash must already match current files — never mask other staleness.
const stale = []
for (const k of ['hashes', 'evidenceHashes']) {
  for (const [f, v] of Object.entries(m[k] ?? {})) {
    if (k === 'evidenceHashes' && f === B6_REPORT) continue
    let buf
    try { buf = read(f) } catch { stale.push(k + ':' + f + ' (missing)'); continue }
    if (v.sha256 !== sha(buf) || v.bytes !== buf.length) stale.push(k + ':' + f)
  }
}
if (stale.length) {
  console.error('[sync-d-mainline-b6-hash] other manifest hashes are stale; NOT rebinding: ' + stale.join(', '))
  console.error('  -> regenerate the producing evidence (and re-run the appropriate rebind) first.')
  process.exit(2)
}

// 2) rebound the B6 evidenceHash to the report just written by validate-b-gate.
const old = m.evidenceHashes[B6_REPORT]
const cur = { bytes: b6buf.length, sha256: sha(b6buf) }
const hashChanged = !old || old.sha256 !== cur.sha256 || old.bytes !== cur.bytes
m.evidenceHashes[B6_REPORT] = cur

// 3) refresh tests.b6Gate metadata from the report.
const bg = m.tests.b6Gate
let metaChanged = false
const setIf = (key, val) => {
  if (JSON.stringify(bg[key]) !== JSON.stringify(val)) { bg[key] = val; metaChanged = true }
}
setIf('generatedAt', b6.generatedAt)
setIf('verdict', b6.verdict)
setIf('waiverAware', b6.waiverAware)
setIf('literalVerdict', b6.literalVerdict)
for (const k of ['total', 'pass', 'notDone', 'waived', 'advisory']) setIf(k, b6.summary[k])

// 4) budget consistency note (the --budget flag writes this file next to the report).
let budgetConsistent = false
try { budgetConsistent = JSON.stringify(JSON.parse(read(B6_BUDGET).toString('utf8'))) === JSON.stringify(b6.budget) } catch {}
if (!budgetConsistent && !QUIET) console.warn('[sync-d-mainline-b6-hash] WARN ' + B6_BUDGET + ' does not match report.budget (run validate-b-gate with --budget)')

if (JSON.stringify(m) === before) {
  if (!QUIET) console.log('[sync-d-mainline-b6-hash] manifest already up to date (' + B6_REPORT + ' sha256 ' + cur.sha256.slice(0, 16) + '…, ' + cur.bytes + ' B); no write.')
  process.exit(0)
}

const now = new Date().toISOString()
m.generatedAt = now
if (!Array.isArray(m.rebindHistory)) m.rebindHistory = []
m.rebindHistory.push({
  at: now,
  by: 'scripts/sync-d-mainline-b6-hash.mjs',
  task: 'task-88',
  trigger: 'npm run b6:gate (validate-b-gate --report --budget && sync-d-mainline-b6-hash)',
  b6GeneratedAt: b6.generatedAt,
  changedEvidenceHashes: hashChanged ? [B6_REPORT] : [],
  changedTestsB6Gate: metaChanged,
  budgetConsistent,
  note: 'rebound the manifest evidenceHash for evidence/b6-b-gate-report.json after b6:gate rewrote it; other hashes unchanged (all verified against current files).'
})
writeFileSync(resolve(ROOT, MANIFEST), JSON.stringify(m, null, 2) + '\n')
if (!QUIET) console.log('[sync-d-mainline-b6-hash] rebound ' + MANIFEST + ': ' + B6_REPORT + ' -> ' + cur.sha256.slice(0, 16) + '… (' + cur.bytes + ' B)' + (hashChanged ? '' : ' [was already current]') + '; history entries ' + m.rebindHistory.length)