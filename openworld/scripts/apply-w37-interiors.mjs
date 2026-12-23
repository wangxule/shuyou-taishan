#!/usr/bin/env node
/**
 * W37 (task-154) apply-w37-interiors.mjs — register the 6 W37 interior cells in world.v4/v3/v2.
 *
 * Adds top-level `world.interiors` (schema w37-interiors-1): cells (kind: 'interior', s, bounds,
 * localFrame, anchors, portal, six layers, contentHash, stats), portals[], anchors[], sources.
 * The 80 route cells and all route-derived data are NOT touched: `world.contentHash`
 * (= sha16(JSON.stringify(routes))) stays 4b4daf39ae2ba9f6 and the W31 union 790d038a56d15c2f
 * is untouched. The nav-source projection strips `interiors` (see validate-world.mjs) so the
 * existing nav manifests stay valid.
 *
 * Usage: node scripts/apply-w37-interiors.mjs [--revert]
 * Backup: .tmp/w37/backup-pre-apply/ (first run).
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DATA = join(ROOT, 'public', 'data')
const EVID = join(ROOT, 'evidence', 'pano-w37')
const BK = join(ROOT, '.tmp', 'w37', 'backup-pre-apply')
const sha256 = (b) => createHash('sha256').update(b).digest('hex')
const sha16 = (b) => sha256(b).slice(0, 16)
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))

const pack = readJson(join(ROOT, 'world-src', 'interiors', 'w37-interiors.by-cell.json'))
const block = pack.interiors
if (!block || block.schemaVersion !== 'w37-interiors-1' || !Array.isArray(block.cells) || block.cells.length < 5) throw new Error('w37 interiors pack invalid')
const blockContentHash = sha16(Buffer.from(JSON.stringify(block.cells)))
if (blockContentHash !== block.contentHash) throw new Error('interiors block contentHash mismatch: ' + blockContentHash + ' vs ' + block.contentHash)

const FILES = ['world.v2.json', 'world.v3.json', 'world.v4.json']
const before = {}
for (const f of FILES) before[f] = readFileSync(join(DATA, f))
for (const f of FILES) if (!existsSync(join(BK, f))) { mkdirSync(BK, { recursive: true }); writeFileSync(join(BK, f), before[f]) }

const after = {}
let contentHashBefore = null
for (const f of FILES) {
  const w = JSON.parse(before[f].toString('utf8'))
  contentHashBefore = w.contentHash
  w.interiors = JSON.parse(JSON.stringify(block))
  // keep the world file's current 1-space pretty style (W49 world writer uses indent 1)
  const buf = Buffer.from(JSON.stringify(w, null, 1) + '\n')
  // invariant: routes untouched -> contentHash unchanged
  const shaRoutes = sha16(Buffer.from(JSON.stringify(w.routes)))
  if (shaRoutes !== w.contentHash) throw new Error(f + ': route contentHash drift ' + shaRoutes + ' != ' + w.contentHash)
  writeFileSync(join(DATA, f), buf)
  after[f] = { sha256: sha256(buf), sha16: sha16(buf), bytes: buf.length, contentHash: w.contentHash, cells: w.routes.reduce((n, r) => n + r.cells.length, 0), interiorCells: w.interiors.cells.length, interiorsContentHash: w.interiors.contentHash }
}
const report = {
  schemaVersion: 'w37-interiors-apply-1', generatedAt: new Date().toISOString(), generator: 'scripts/apply-w37-interiors.mjs (W37 task-154)',
  action: 'apply', worldContentHashUnchanged: contentHashBefore, interiorsContentHash: block.contentHash,
  before: Object.fromEntries(FILES.map((f) => [f, { sha256: sha256(before[f]), sha16: sha16(before[f]), bytes: before[f].length }])),
  after,
  blockCounts: block.counts,
  note: 'world.v4/v3/v2 top-level interiors block added. Route cells (80) unchanged; world.contentHash unchanged; W31 union unchanged. Nav-source projection ignores interiors (validate-world).',
  backupDir: '.tmp/w37/backup-pre-apply/',
}
mkdirSync(EVID, { recursive: true })
writeFileSync(join(EVID, 'apply-report.json'), JSON.stringify(report, null, 2) + '\n')
console.log('[w37-apply] applied interiors', block.cells.map((c) => c.id).join(', '))
console.log('[w37-apply] world contentHash', contentHashBefore, '(unchanged); interiors contentHash', block.contentHash)
for (const f of FILES) console.log(' ', f, 'sha16', after[f].sha16, 'bytes', after[f].bytes)
