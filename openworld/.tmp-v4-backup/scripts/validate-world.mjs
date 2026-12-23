/**
 * Offline validator for the world.v2 contract. Pure read-only (writes only an optional report).
 * Usage: node scripts/validate-world.mjs [--report path]
 */
import { createHash } from 'node:crypto'
import { stat, readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dataDir = join(root, 'public', 'data')
const errors = []
const warnings = []
const err = (m) => errors.push(m)
const warn = (m) => warnings.push(m)
const sha = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16)
const isStr = (v) => typeof v === 'string' && v.length > 0
const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const world = JSON.parse(await readFile(join(dataDir, 'world.v2.json'), 'utf8'))

if (world.schemaVersion !== 'world.v2') err('schemaVersion must be world.v2, got: ' + world.schemaVersion)
if (!isStr(world.worldId)) err('worldId missing')
if (!Array.isArray(world.routes) || !world.routes.length) err('routes[] empty')
if (!Array.isArray(world.sources) || !world.sources.length) err('sources[] empty')
if (!Array.isArray(world.decisions) || !world.decisions.length) err('decisions[] empty')
if (world.contentHash !== sha(JSON.stringify(world.routes ?? []))) err('world.contentHash mismatch (routes changed without rebuild or manifest edited)')

const fileCache = new Map()
async function readAsset(rec, label) {
  if (!isStr(rec?.url)) { err(label + ': missing url'); return null }
  const path = resolve(dataDir, rec.url)
  let st
  try { st = await stat(path) } catch { err(label + ': file missing ' + rec.url); return null }
  if (st.size !== rec.bytes) err(`${label}: bytes ${rec.bytes} != actual ${st.size} (${rec.url})`)
  let buf = fileCache.get(path)
  if (!buf) { buf = await readFile(path); fileCache.set(path, buf) }
  if (rec.sha256 !== sha(buf)) err(`${label}: sha256 mismatch (${rec.url})`)
  if (!isStr(rec.schemaVersion)) err(`${label}: schemaVersion missing`)
  return buf
}

// Source ledger: the source file must still hash to the recorded value.
for (const s of world.sources ?? []) {
  if (!isStr(s.id) || !isStr(s.path)) { err('source entry missing id/path'); continue }
  if (!isStr(s.license)) err('source ' + s.id + ': license missing')
  if (!isStr(s.confidence)) err('source ' + s.id + ': confidence missing')
  let buf
  try { buf = await readFile(resolve(root, s.path)) } catch { err('source ' + s.id + ': file missing ' + s.path); continue }
  if (s.bytes !== buf.length) err('source ' + s.id + ': bytes mismatch')
  if (s.sha256 !== sha(buf)) err('source ' + s.id + ': sha256 mismatch')
  if (s.license === 'unreviewed') warn('source ' + s.id + ': license is unseen/unreviewed')
}

// Decisions that currently exist must remain explicitly labelled design-level.
for (const need of ['hairpin-chord-candidate', 'stairs-riser-omit']) {
  const d = (world.decisions ?? []).find((x) => x.id === need)
  if (!d) err('required candidate decision missing: ' + need)
  else if (!isStr(d.status) || !isStr(d.confidence)) err('decision ' + need + ': needs status/confidence')
}

const globalCellIds = new Set()
const summaries = []
for (const r of world.routes ?? []) {
  const rl = 'route ' + r.id
  if (!isStr(r.id) || !isStr(r.title) || !isStr(r.kind)) err(rl + ': id/title/kind missing')
  if (!isNum(r.sMin) || !isNum(r.sMax) || r.sMax <= r.sMin) err(rl + ': invalid sMin/sMax')
  if (!isNum(r.spawn?.s) || r.spawn.s < r.sMin || r.spawn.s > r.sMax) err(rl + ': spawn.s out of range')
  if (!Array.isArray(r.cells) || !r.cells.length) { err(rl + ': no cells'); continue }
  const guideBuf = await readAsset(r.guide, rl + '.guide')
  if (guideBuf) {
    try { JSON.parse(guideBuf.toString('utf8')) } catch { err(rl + '.guide: not JSON') }
  }
  if (r.cells[0].s?.[0] !== r.sMin) err(rl + ': first cell s0 != route sMin')
  if (r.cells[r.cells.length - 1].s?.[1] !== r.sMax) err(rl + ': last cell s1 != route sMax')
  let prevEnd = r.sMin
  let sumTris = 0, sumVisual = 0
  for (let i = 0; i < r.cells.length; i++) {
    const c = r.cells[i]
    const cl = `${rl}.${c.id}`
    if (!isStr(c.id)) { err(rl + ': cell id missing'); continue }
    if (globalCellIds.has(c.id)) err('duplicate cell id: ' + c.id)
    globalCellIds.add(c.id)
    if (c.routeId !== r.id) err(cl + ': routeId mismatch')
    if (!Array.isArray(c.s) || c.s.length !== 2 || !(c.s[0] < c.s[1])) err(cl + ': invalid s range')
    if (Math.abs(c.s[0] - prevEnd) > 1e-6) err(cl + ': gap/overlap from previous cell')
    prevEnd = c.s[1]
    if (c.contentHash !== sha(JSON.stringify(c.layers ?? {}))) err(cl + ': contentHash mismatch')
    const needLayers = ['visual', 'collision', 'navigation', 'gameplay', 'audio', 'hlod']
    for (const k of needLayers) if (!(k in (c.layers ?? {}))) err(cl + ': missing layer key ' + k)
    for (const k of ['visual', 'collision']) if (!c.layers?.[k]?.records?.length) err(cl + ': required layer empty: ' + k)
    for (const [k, layer] of Object.entries(c.layers ?? {})) {
      if (layer === null) { warn(cl + ': layer ' + k + ' is explicitly null (not delivered yet)'); continue }
      if (!layer.records?.length) { err(cl + ': layer ' + k + ' has no records'); continue }
      let recBytes = 0
      for (let j = 0; j < layer.records.length; j++) {
        const rec = layer.records[j]
        await readAsset(rec, `${cl}.${k}[${j}]`)
        recBytes += rec.bytes ?? 0
      }
      if (layer.bytes !== recBytes) err(cl + '.' + k + ': layer.bytes != sum(records)')
    }
    if (c.layers?.visual?.bytes !== c.stats?.visualBytes) err(cl + ': stats.visualBytes mismatch')
    if (c.layers?.visual?.triangles !== c.stats?.triangles) err(cl + ': stats.triangles mismatch')
    sumTris += c.stats?.triangles ?? 0
    sumVisual += c.layers?.visual?.bytes ?? 0
  }
  summaries.push({ route: r.id, cells: r.cells.length, visualBytes: sumVisual, triangles: sumTris, s: [r.sMin, r.sMax] })
  console.log(`route ${r.id}: ${r.cells.length} cells, ${sumVisual} visual bytes, ${sumTris} triangles, s ${r.sMin}..${r.sMax}`)
}

// Spot-check collision records carry the expected structural data (not deep semantic validation yet).
for (const r of world.routes ?? []) for (const c of r.cells ?? []) for (const [k, layer] of Object.entries(c.layers ?? {})) {
  if (!layer) continue
  for (const rec of layer.records ?? []) if (rec.url.endsWith('.json')) {
    try { JSON.parse(fileCache.get(resolve(dataDir, rec.url)).toString('utf8')) } catch { err(`${c.id}.${k}: record JSON parse failed: ${rec.url}`) }
  }
}

const report = { generatedAt: new Date().toISOString(), validator: 'scripts/validate-world.mjs', schemaVersion: world.schemaVersion, contentHash: world.contentHash, errors, warnings, summaries }
const reportArg = process.argv.indexOf('--report')
if (reportArg >= 0 && process.argv[reportArg + 1]) {
  const out = resolve(root, process.argv[reportArg + 1]); await mkdir(dirname(out), { recursive: true }); await writeFile(out, JSON.stringify(report, null, 2) + '\n')
}
if (warnings.length) console.log('warnings:', warnings.length, '(explicit null layers in the A-stage contract)')
if (errors.length) { console.error('WORLD V2 VALIDATION FAILED\n' + errors.slice(0, 80).join('\n')); process.exitCode = 1 }
else console.log('world.v2 validation passed:', summaries.length, 'routes,', globalCellIds.size, 'cells')
