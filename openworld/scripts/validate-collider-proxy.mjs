#!/usr/bin/env node
/**
 * validate-collider-proxy.mjs — dependency-free CLI for the ColliderProxy v1 contract.
 *
 *   node scripts/validate-collider-proxy.mjs [--world <world.v2.json>] [options]   # world mode (default)
 *   node scripts/validate-collider-proxy.mjs --doc <file> [--doc <file> ...]      # standalone document mode
 *
 * World mode (Q-01/Q-02/Q-03 + §4.7 static geometry + Q-10 static):
 *   - for every cell: collision layer format/schemaVersion, exactly one record, bytes/sha256/url,
 *     layer.bytes, optional summary fields (proxies/semanticCounts/portals/overlapM), legacy fields,
 *     cell.contentHash and world.contentHash (when present)
 *   - document validation: schema-equivalent structure, cross-field + geometry rules (§4.7),
 *     world.v2.sources[] / decisions[] provenance, optional JSON Pointer resolution
 *   - route-level portal consistency: same portal across intersecting cells, exactly once per cell,
 *     same value, cell range covers sRange
 *   - non-v1 cell collisions are errors unless --allow-non-v1 is given (pre-migration checkpoint)
 *
 * Standalone document mode (--doc / --docs-dir):
 *   - schema-equivalent structure + §4.7 geometry; pass --world to add source/decision ledger context
 *
 * --qa additionally enables the static QA thresholds that need no sampling/Havok:
 *   Q-04 overlapM >= 0.5, Q-06 portal W>=1.5/H>=2.0 + s-window warning, Q-07e/f ramp station
 *   spacing / |dy| / slope <= 50 deg, Q-10 --require-zero-trimesh equivalent via QA option.
 *   Q-07e applies ONLY to ground ramps with kind === 'stair-ramp' (B2-adoption-plan F-04); its
 *   first/last boundary stations (sLo/sHi) are exempt from the Δs / |Δy| checks (F-05; pass
 *   --no-boundary-exemption to disable). Q-07f slope applies to every ground ramp.
 *   Q-04 coverage, Q-05 clearance, Q-06 measured clearance, Q-07a-d/g/h and Q-08/Q-09 physics are
 *   NOT part of this CLI.
 *
 * Q-01 JSON Schema: every document is also validated against
 * world-src/schema/collider-proxy-v1.schema.json with Ajv 2020-12 (ajv@8 devDependency).
 * --schema <path> overrides the schema, --no-schema skips the Ajv pass. If ajv is not installed
 * the CLI falls back to the dependency-free schema-equivalent validator and says so in
 * report.q01 (it never claims a JSON Schema 0-error result without Ajv).
 *
 * Exit code: 0 when there are no errors, 1 otherwise, 2 for CLI usage errors.
 *
 * With no arguments the CLI validates public/data/world.v2.json (world mode).
 */
import { createHash } from 'node:crypto'
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { dirname, resolve, join, relative, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import {
  COLLIDER_PROXY_SCHEMA_VERSION,
  validateColliderProxyDocument,
  validateColliderProxyQa,
  summarizeColliderProxyDocument,
  countProxiesBySemantic,
  STAIR_RAMP_KIND,
  MAX_SLOPE_DEG,
  rampBoundaryStationIndices,
  rampBoundaryStations,
} from '../src/world/colliderProxy.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(HERE, '..')
const DEFAULT_WORLD = join(REPO_ROOT, 'public', 'data', 'world.v2.json')
const DEFAULT_SCHEMA = join(REPO_ROOT, 'world-src', 'schema', 'collider-proxy-v1.schema.json')

const HELP = [
  'Usage:',
  '  node scripts/validate-collider-proxy.mjs [--world <world.v2.json>] [options]',
  '  node scripts/validate-collider-proxy.mjs --doc <file> [--doc <file>...] [options]',
  '',
  'Options:',
  '  --world <path>          world.v2 manifest (default for world mode: public/data/world.v2.json)',
  '  --doc <path>            validate one collider-proxy JSON document (repeatable)',
  '  --docs-dir <dir>        validate every *.json file directly inside <dir> as a document',
  '  --data-dir <dir>        base dir for collision record urls in world mode (default: dirname(world))',
  '  --decisions-dir <dir>   extra decision ledger JSON dir(s) for decisionIds resolution (repeatable)',
  '  --source-root <dir>     root used to resolve world.sources[].path for pointer checks',
  '                          (default: two levels up from the world manifest, i.e. openworld/)',
  '  --allow-non-v1          world mode: report non-collider-proxy-v1 cells as warnings, not errors',
  '  --qa                    also run static QA thresholds (Q-04 overlap, Q-06 portal, Q-07e/f ramp)',
  '  --schema <path>         Q-01 JSON Schema 2020-12 (default: world-src/schema/collider-proxy-v1.schema.json)',
  '  --no-schema             skip the Q-01 Ajv JSON Schema pass (schema-equivalent structure only)',
  '  --no-boundary-exemption Q-07e: do NOT exempt stair-ramp boundary stations (sLo/sHi)',
  '  --no-pointer-check      skip JSON Pointer resolution against JSON source files',
  '  --report <path>         write the machine-readable JSON report to this path',
  '  --json                  print the JSON report to stdout (suppresses the human summary)',
  '  --quiet                 suppress per-document OK lines',
  '  -h, --help              show this help',
  '',
  'Note: the pre-migration world.v2 still uses legacy collision formats, so world mode reports',
  'collision_not_v1 for each cell. Use --allow-non-v1 for a pre-migration checkpoint.',
  '',
  'World mode verifies Q-01 schema-equivalent structure, Q-02 world binding (bytes/sha/record/summary),',
  'Q-03 references/provenance, §4.7 geometry, and the Q-10 static parts (no url/glb/gltf keys,',
  'trimesh count/triangle budget/bytes). Sampling-based Q-04 coverage, Q-05 clearance, Q-06 measured',
  'clearance, Q-07 visual-profile and Q-08/Q-09 physics are out of scope for this CLI.',
].join('\n')

function usageError(message) {
  console.error('validate-collider-proxy: ' + message)
  console.error('Run with --help for usage.')
  process.exit(2)
}

function parseArgs(argv) {
  const args = {
    docs: [],
    docsDir: [],
    world: null,
    dataDir: null,
    decisionsDir: [],
    sourceRoot: null,
    report: null,
    json: false,
    quiet: false,
    allowNonV1: false,
    qa: false,
    pointerCheck: true,
    schema: null,
    noSchema: false,
    boundaryExemption: true,
    help: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const next = () => {
      if (i + 1 >= argv.length) usageError('missing value for ' + a)
      return argv[++i]
    }
    switch (a) {
      case '--doc': args.docs.push(next()); break
      case '--docs-dir': args.docsDir.push(next()); break
      case '--world': args.world = next(); break
      case '--data-dir': args.dataDir = next(); break
      case '--decisions-dir': args.decisionsDir.push(next()); break
      case '--source-root': args.sourceRoot = next(); break
      case '--report': args.report = next(); break
      case '--json': args.json = true; break
      case '--quiet': args.quiet = true; break
      case '--allow-non-v1': args.allowNonV1 = true; break
      case '--qa': args.qa = true; break
      case '--schema': args.schema = next(); break
      case '--no-schema': args.noSchema = true; break
      case '--no-boundary-exemption': args.boundaryExemption = false; break
      case '--no-pointer-check': args.pointerCheck = false; break
      case '--help': case '-h': args.help = true; break
      default:
        if (a.startsWith('--')) usageError('unknown option: ' + a)
        args.docs.push(a)
    }
  }
  return args
}

const sha16 = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 16)

// ---------------------------------------------------------------------------
// Q-01: Ajv 2020-12 JSON Schema check (ajv@8 devDependency; optional at runtime)
// ---------------------------------------------------------------------------

async function createQ01Checker(args) {
  const stats = {
    engine: 'schema-equivalent',
    ajvVersion: null,
    schemaPath: null,
    schemaLoaded: false,
    schemaValid: null,
    schemaSha16: null,
    documentsValidated: 0,
    documentsFailed: 0,
    ajvErrors: 0,
  }
  if (args.noSchema) {
    stats.engine = 'disabled'
    return {
      stats,
      validate: null,
      warning: { code: 'q01_schema_check_disabled', message: '--no-schema: Q-01 JSON Schema validation skipped (schema-equivalent structure only)' },
      fatal: null,
    }
  }
  const schemaPath = args.schema ? resolve(args.schema) : DEFAULT_SCHEMA
  stats.schemaPath = displayPath(schemaPath)
  let raw
  let schema
  try {
    raw = await readFile(schemaPath)
    schema = JSON.parse(raw.toString('utf8'))
    stats.schemaLoaded = true
    stats.schemaSha16 = sha16(raw)
  } catch (err) {
    return { stats, validate: null, warning: null, fatal: { code: 'q01_schema_load_failed', message: 'cannot load Q-01 schema ' + stats.schemaPath + ': ' + String(err.message || err) } }
  }
  let Ajv2020
  try {
    const mod = await import('ajv/dist/2020.js')
    Ajv2020 = mod.default ?? mod
    try {
      const req = createRequire(import.meta.url)
      stats.ajvVersion = JSON.parse(readFileSync(req.resolve('ajv/package.json'), 'utf8')).version
    } catch { /* version is informational only */ }
  } catch (err) {
    return {
      stats,
      validate: null,
      warning: { code: 'q01_ajv_unavailable', message: 'ajv is not installed: Q-01 fell back to the dependency-free schema-equivalent validator; a JSON Schema 0-error result is NOT claimed' },
      fatal: null,
    }
  }
  stats.engine = 'ajv'
  let ajv
  try {
    ajv = new Ajv2020({ strict: false, allErrors: true, allowUnionTypes: true })
    stats.schemaValid = ajv.validateSchema(schema) === true
  } catch (err) {
    stats.schemaValid = false
    return { stats, validate: null, warning: null, fatal: { code: 'q01_schema_invalid', message: 'Q-01 schema ' + stats.schemaPath + ' failed Ajv validateSchema: ' + String(err.message || err) } }
  }
  if (!stats.schemaValid) {
    const detail = (ajv.errors ?? []).map((e) => (e.instancePath || '/') + ' ' + e.keyword + ': ' + e.message).join('; ')
    return { stats, validate: null, warning: null, fatal: { code: 'q01_schema_invalid', message: 'Q-01 schema ' + stats.schemaPath + ' failed Ajv validateSchema: ' + detail } }
  }
  let compiled
  try {
    compiled = ajv.compile(schema)
  } catch (err) {
    return { stats, validate: null, warning: null, fatal: { code: 'q01_schema_compile_failed', message: 'cannot compile Q-01 schema ' + stats.schemaPath + ': ' + String(err.message || err) } }
  }
  const validate = (doc) => {
    stats.documentsValidated += 1
    let ok = false
    try { ok = compiled(doc) === true } catch { ok = false }
    if (ok) return []
    stats.documentsFailed += 1
    const errs = Array.isArray(compiled.errors) ? compiled.errors : []
    const out = []
    for (const e of errs) {
      stats.ajvErrors += 1
      out.push({
        code: 'q01_schema_violation',
        path: e.instancePath || '',
        message: 'ajv 2020-12 schema: ' + (e.instancePath || '/') + ' ' + e.keyword + ': ' + e.message + (e.params ? ' ' + JSON.stringify(e.params) : ''),
      })
    }
    if (out.length === 0) {
      stats.ajvErrors += 1
      out.push({ code: 'q01_schema_violation', path: '', message: 'ajv 2020-12 schema: document rejected without a structured error' })
    }
    return out
  }
  return { stats, validate, warning: null, fatal: null }
}

// ---------------------------------------------------------------------------
// --qa report summary: Q-07e scope / boundary exemption counts, Q-07f measured max slope
// ---------------------------------------------------------------------------

function summarizeRampQa(entries, args) {
  const exempt = args.boundaryExemption !== false
  const q07e = {
    scope: "ground ramps with kind === '" + STAIR_RAMP_KIND + "'",
    exemptStairBoundaryStations: exempt,
    stairRamps: 0,
    pairsChecked: 0,
    boundaryPairsExempted: 0,
    violations: 0,
  }
  const q07f = { scope: 'all ground ramps', pairsChecked: 0, maxSlopeDeg: 0, maxSlopeAt: null, violations: 0 }
  const boundaryStations = []
  for (const { doc, cellId } of entries) {
    if (!isRecord(doc) || !Array.isArray(doc.proxies)) continue
    for (const proxy of doc.proxies) {
      if (!isRecord(proxy) || proxy.semantic !== 'ground' || !isRecord(proxy.shape) || proxy.shape.type !== 'ramp') continue
      const rows = proxy.shape.rows
      if (!isRecord(rows) || !Array.isArray(rows.s) || !Array.isArray(rows.y)) continue
      const isStair = proxy.kind === STAIR_RAMP_KIND
      const boundaryIdx = new Set(rampBoundaryStationIndices(rows))
      if (isStair) {
        q07e.stairRamps += 1
        for (const b of rampBoundaryStations(rows)) boundaryStations.push({ cellId, proxyId: proxy.id, index: b.index, s: b.s, role: b.role })
      }
      for (let k = 1; k < rows.s.length; k++) {
        const ds = rows.s[k] - rows.s[k - 1]
        const dy = rows.y[k] - rows.y[k - 1]
        const absDy = Math.abs(dy)
        if (!(ds > 0)) continue
        const angle = Math.atan2(absDy, ds) * 180 / Math.PI
        q07f.pairsChecked += 1
        if (angle > q07f.maxSlopeDeg) {
          q07f.maxSlopeDeg = angle
          q07f.maxSlopeAt = { cellId, proxyId: proxy.id, station: k, ds, dy }
        }
        if (angle > MAX_SLOPE_DEG) q07f.violations += 1
        if (isStair) {
          const boundaryPair = exempt && (boundaryIdx.has(k - 1) || boundaryIdx.has(k))
          if (boundaryPair) q07e.boundaryPairsExempted += 1
          else {
            q07e.pairsChecked += 1
            if (ds <= 0.05 || absDy > 0.30) q07e.violations += 1
          }
        }
      }
    }
  }
  q07f.maxSlopeDeg = Math.round(q07f.maxSlopeDeg * 1000) / 1000
  if (q07f.maxSlopeAt) {
    q07f.maxSlopeAt.ds = Math.round(q07f.maxSlopeAt.ds * 1e6) / 1e6
    q07f.maxSlopeAt.dy = Math.round(q07f.maxSlopeAt.dy * 1e6) / 1e6
  }
  return { q07e, q07f, boundaryStations }
}

function isRecord(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** JSON value equality by sorted keys (for "same portal value across cells"). */
function canonicalJson(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']'
  if (isRecord(value)) {
    return '{' + Object.keys(value).sort().map((k) => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}'
  }
  return JSON.stringify(value)
}

function sameValue(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 1e-9
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false
    return a.every((v, i) => sameValue(v, b[i]))
  }
  if (isRecord(a) && isRecord(b)) {
    const ka = Object.keys(a).sort()
    const kb = Object.keys(b).sort()
    if (ka.length !== kb.length || ka.some((k, i) => k !== kb[i])) return false
    return ka.every((k) => sameValue(a[k], b[k]))
  }
  return a === b
}

function jsonPointerExists(doc, pointer) {
  if (pointer === '') return true
  const tokens = pointer.slice(1).split('/').map((t) => t.replaceAll('~1', '/').replaceAll('~0', '~'))
  let cur = doc
  for (const token of tokens) {
    if (Array.isArray(cur)) {
      if (!/^(0|[1-9][0-9]*)$/.test(token)) return false
      const idx = Number(token)
      if (idx >= cur.length) return false
      cur = cur[idx]
    } else if (isRecord(cur)) {
      if (!Object.prototype.hasOwnProperty.call(cur, token)) return false
      cur = cur[token]
    } else {
      return false
    }
  }
  return true
}

function makePointerResolver(world, sourceRoot) {
  const byId = new Map()
  for (const s of world.sources ?? []) if (s && typeof s.id === 'string') byId.set(s.id, s)
  const cache = new Map()
  return (sourceId, pointer) => {
    const src = byId.get(sourceId)
    if (!src || typeof src.path !== 'string') return true // unknown source is reported by the ledger checks
    if (!src.path.toLowerCase().endsWith('.json')) return true // pointer checks only make sense for JSON sources
    const full = resolve(sourceRoot, src.path)
    let entry = cache.get(full)
    if (!entry) {
      try {
        entry = { ok: true, value: JSON.parse(readFileSync(full, 'utf8')) }
      } catch {
        entry = { ok: false }
      }
      cache.set(full, entry)
    }
    if (!entry.ok) return true // unverifiable source: do not invent a blocker
    return jsonPointerExists(entry.value, pointer)
  }
}

function collectDecisionIdsFromJson(node, set) {
  if (Array.isArray(node)) {
    for (const v of node) collectDecisionIdsFromJson(v, set)
    return
  }
  if (!isRecord(node)) return
  if (typeof node.id === 'string' && ('confidence' in node || 'status' in node)) set.add(node.id)
  for (const v of Object.values(node)) if (v && typeof v === 'object') collectDecisionIdsFromJson(v, set)
}

async function loadExtraDecisionIds(dirs) {
  const set = new Set()
  for (const dir of dirs) {
    let names
    try {
      names = (await readdir(resolve(dir))).filter((n) => n.endsWith('.json')).sort()
    } catch {
      continue
    }
    for (const name of names) {
      try {
        collectDecisionIdsFromJson(JSON.parse(await readFile(join(resolve(dir), name), 'utf8')), set)
      } catch {
        // ignore unreadable extra decision files
      }
    }
  }
  return [...set]
}

function displayPath(p) {
  const r = relative(process.cwd(), p)
  return r && !r.startsWith('..') && !isAbsolute(r) ? r.split('\\').join('/') : p
}

function issueLocation(e) {
  const bits = []
  if (e.file) bits.push(e.file)
  if (e.cellId) bits.push('cell=' + e.cellId)
  if (e.path) bits.push(e.path)
  return bits.join(' ') || '-'
}

function pushDocIssues(target, issues, context) {
  for (const it of issues) target.push({ code: it.code, path: it.path, message: it.message, ...context })
}

/**
 * Build the ledger context for validating documents against a world.v2 manifest:
 * sources[] (id/confidence/license), decisions[] (+ world-src/decisions/*.json), optional pointer resolver.
 */
async function buildWorldContext(world, worldPath, args) {
  const dataDir = args.dataDir ? resolve(args.dataDir) : dirname(worldPath)
  const worldRoot = resolve(dirname(worldPath), '..', '..')
  const sourceRoot = args.sourceRoot ? resolve(args.sourceRoot) : worldRoot
  const extraDirs = args.decisionsDir.length ? args.decisionsDir : [join(worldRoot, 'world-src', 'decisions')]
  const extraIds = await loadExtraDecisionIds(extraDirs)

  const decisionSet = new Set()
  for (const d of Array.isArray(world.decisions) ? world.decisions : []) {
    if (typeof d === 'string') decisionSet.add(d)
    else if (isRecord(d) && typeof d.id === 'string') decisionSet.add(d.id)
  }
  for (const id of extraIds) decisionSet.add(id)

  const options = {
    sources: Array.isArray(world.sources) ? world.sources : [],
    decisions: [...decisionSet],
  }
  if (args.pointerCheck) options.resolvePointer = makePointerResolver(world, sourceRoot)
  return { dataDir, worldRoot, sourceRoot, decisionSet, validationOptions: options }
}

// ---------------------------------------------------------------------------
// Standalone document mode (--doc / --docs-dir)
// ---------------------------------------------------------------------------

async function runDocMode(args, q01) {
  const allErrors = []
  const allWarnings = []
  const documents = []
  const qaEntries = []

  // Expand --docs-dir into files.
  for (const dir of args.docsDir) {
    const absDir = resolve(dir)
    let entries
    try {
      entries = await readdir(absDir, { withFileTypes: true })
    } catch (err) {
      allErrors.push({ code: 'docs_dir_unreadable', message: 'cannot read --docs-dir ' + absDir + ': ' + String(err.message || err) })
      continue
    }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.isFile() && e.name.endsWith('.json')) args.docs.push(join(absDir, e.name))
    }
  }

  let validationOptions = {}
  if (args.world) {
    const worldPath = resolve(args.world)
    try {
      const world = JSON.parse(await readFile(worldPath, 'utf8'))
      const ctx = await buildWorldContext(world, worldPath, args)
      validationOptions = ctx.validationOptions
    } catch (err) {
      allErrors.push({ code: 'world_context_load_failed', file: displayPath(worldPath), message: 'cannot use --world as ledger context: ' + String(err.message || err) })
    }
  }

  for (const given of args.docs) {
    const abs = resolve(given)
    const file = displayPath(abs)
    let buf
    try {
      buf = await readFile(abs)
    } catch (err) {
      allErrors.push({ code: 'doc_read_failed', file, message: 'cannot read document: ' + String(err.message || err) })
      documents.push({ file, ok: false, errors: 1, warnings: 0 })
      continue
    }
    let doc
    try {
      doc = JSON.parse(buf.toString('utf8'))
    } catch (err) {
      allErrors.push({ code: 'doc_json_parse', file, message: 'invalid JSON: ' + String(err.message || err) })
      documents.push({ file, ok: false, errors: 1, warnings: 0 })
      continue
    }
    const ajvErrors = q01.validate ? q01.validate(doc) : []
    const result = args.qa
      ? validateColliderProxyQa(doc, { ...validationOptions, exemptStairBoundaryStations: args.boundaryExemption !== false })
      : validateColliderProxyDocument(doc, validationOptions)
    pushDocIssues(allErrors, result.errors, { file })
    pushDocIssues(allWarnings, result.warnings, { file })
    for (const e of ajvErrors) allErrors.push({ ...e, file })
    let summary = null
    if (result.ok) summary = summarizeColliderProxyDocument(doc)
    documents.push({
      file,
      ok: result.ok && ajvErrors.length === 0,
      bytes: buf.length,
      sha256: sha16(buf),
      ...(summary ?? {}),
      errors: result.errors.length + ajvErrors.length,
      warnings: result.warnings.length,
      ajvErrors: ajvErrors.length,
    })
    qaEntries.push({ doc, cellId: isRecord(doc) && typeof doc.cellId === 'string' ? doc.cellId : undefined, file })
  }

  return { mode: 'docs', documents, routes: [], errors: allErrors, warnings: allWarnings, qaEntries }
}

// ---------------------------------------------------------------------------
// World mode (default): --world or public/data/world.v2.json
// ---------------------------------------------------------------------------

async function runWorldMode(args, q01) {
  const worldPath = resolve(args.world ?? DEFAULT_WORLD)
  const worldFile = displayPath(worldPath)
  const allErrors = []
  const allWarnings = []
  const documents = []
  const routesReport = []
  const qaEntries = []

  let worldBuf
  try {
    worldBuf = await readFile(worldPath)
  } catch (err) {
    allErrors.push({ code: 'world_read_failed', file: worldFile, message: 'cannot read world manifest: ' + String(err.message || err) })
    return { mode: 'world', worldFile, documents, routes: routesReport, errors: allErrors, warnings: allWarnings }
  }
  let world
  try {
    world = JSON.parse(worldBuf.toString('utf8'))
  } catch (err) {
    allErrors.push({ code: 'world_json_parse', file: worldFile, message: 'invalid JSON: ' + String(err.message || err) })
    return { mode: 'world', worldFile, documents, routes: routesReport, errors: allErrors, warnings: allWarnings }
  }
  if (!isRecord(world)) {
    allErrors.push({ code: 'world_not_object', file: worldFile, message: 'world.v2 manifest must be a JSON object' })
    return { mode: 'world', worldFile, documents, routes: routesReport, errors: allErrors, warnings: allWarnings }
  }
  if (world.schemaVersion !== 'world.v2') {
    allErrors.push({ code: 'world_schema_version', file: worldFile, message: 'world.schemaVersion must be "world.v2" (got ' + JSON.stringify(world.schemaVersion) + ')' })
  }
  if (typeof world.contentHash === 'string' && world.contentHash !== sha16(Buffer.from(JSON.stringify(world.routes ?? [])))) {
    allErrors.push({ code: 'world_content_hash_mismatch', file: worldFile, message: 'world.contentHash does not equal sha256(JSON.stringify(routes)).slice(0,16) — rebuild the manifest (never hand-edit it)' })
  }

  const ctx = await buildWorldContext(world, worldPath, args)
  const { dataDir, validationOptions } = ctx
  const routes = Array.isArray(world.routes) ? world.routes : []
  if (routes.length === 0) allErrors.push({ code: 'world_routes_missing', file: worldFile, message: 'world.v2 has no routes[]' })

  const docRecords = []
  const seenUrls = new Map()

  for (const route of routes) {
    const rr = { id: route?.id, cells: 0, v1Cells: 0, nonV1Cells: 0, documents: 0, proxies: 0, portals: 0, collisionBytes: 0, errors: 0, warnings: 0 }
    const errStart = allErrors.length
    const warnStart = allWarnings.length
    const cells = Array.isArray(route?.cells) ? route.cells : []
    rr.cells = cells.length
    if (cells.length === 0) allErrors.push({ code: 'route_cells_missing', routeId: route?.id, message: 'route ' + route?.id + ' has no cells[]' })

    for (const cell of cells) {
      if (typeof route.courtyardSMax === 'number' && Array.isArray(cell?.s) && cell.s[1] <= route.courtyardSMax + 1e-9) continue // P2 B courtyard cell: no route collision layer
      const context = { cellId: cell?.id, routeId: route?.id }
      const layer = cell?.layers?.collision
      if (!isRecord(layer)) {
        allErrors.push({ code: 'collision_layer_missing', ...context, message: 'cell.layers.collision is missing or null' })
        continue
      }
      const records = layer.records
      const rec0 = Array.isArray(records) ? records[0] : undefined
      const formatV1 = layer.format === COLLIDER_PROXY_SCHEMA_VERSION
      const recV1 = isRecord(rec0) && rec0.schemaVersion === COLLIDER_PROXY_SCHEMA_VERSION
      if (!formatV1 && !recV1) {
        rr.nonV1Cells += 1
        const detail = 'collision format/schemaVersion is ' + JSON.stringify(layer.format) + ' / ' + JSON.stringify(isRecord(rec0) ? rec0.schemaVersion : undefined) + '; expected "' + COLLIDER_PROXY_SCHEMA_VERSION + '"'
        if (args.allowNonV1) allWarnings.push({ code: 'collision_not_v1_skipped', ...context, message: detail + ' (skipped: --allow-non-v1)' })
        else allErrors.push({ code: 'collision_not_v1', ...context, message: detail })
        continue
      }
      rr.v1Cells += 1
      if (!formatV1) allErrors.push({ code: 'collision_layer_format_mismatch', ...context, message: 'layers.collision.format must be "' + COLLIDER_PROXY_SCHEMA_VERSION + '" (got ' + JSON.stringify(layer.format) + ')' })
      if (!Array.isArray(records)) allErrors.push({ code: 'collision_records_missing', ...context, message: 'layers.collision.records must be an array' })
      else if (records.length !== 1) allErrors.push({ code: 'collision_record_count', ...context, message: 'each cell collision layer must have exactly 1 record (got ' + records.length + ')' })
      if (!isRecord(rec0)) { allErrors.push({ code: 'collision_record_missing', ...context, message: 'layers.collision.records[0] is missing' }); continue }
      if (rec0.schemaVersion !== COLLIDER_PROXY_SCHEMA_VERSION) allErrors.push({ code: 'record_schema_version_mismatch', ...context, message: 'records[0].schemaVersion must be "' + COLLIDER_PROXY_SCHEMA_VERSION + '" (got ' + JSON.stringify(rec0.schemaVersion) + ')' })
      if (typeof rec0.url !== 'string' || rec0.url.length === 0) { allErrors.push({ code: 'record_url_missing', ...context, message: 'records[0].url must be a non-empty string' }); continue }

      const abs = resolve(dataDir, rec0.url)
      const rel = relative(dataDir, abs)
      if (rel.startsWith('..') || isAbsolute(rel)) { allErrors.push({ code: 'record_url_outside_data_dir', ...context, message: 'record url ' + JSON.stringify(rec0.url) + ' escapes the data dir ' + dataDir }); continue }
      if (seenUrls.has(rel)) {
        allErrors.push({ code: 'duplicate_record_url', ...context, message: 'record url ' + JSON.stringify(rec0.url) + ' is already referenced by cell ' + seenUrls.get(rel) + ' (same URL must belong to one cell only)' })
      } else {
        seenUrls.set(rel, cell?.id)
      }

      let buf
      try {
        buf = await readFile(abs)
      } catch (err) {
        allErrors.push({ code: 'record_file_missing', ...context, file: displayPath(abs), message: 'cannot read collision record: ' + String(err.message || err) })
        continue
      }
      if (rec0.bytes !== buf.length) allErrors.push({ code: 'record_bytes_mismatch', ...context, message: 'records[0].bytes ' + JSON.stringify(rec0.bytes) + ' != actual file size ' + buf.length })
      if (layer.bytes !== buf.length) allErrors.push({ code: 'layer_bytes_mismatch', ...context, message: 'layers.collision.bytes ' + JSON.stringify(layer.bytes) + ' != actual file size ' + buf.length })
      if (rec0.sha256 !== sha16(buf)) allErrors.push({ code: 'record_sha256_mismatch', ...context, message: 'records[0].sha256 ' + JSON.stringify(rec0.sha256) + ' != sha256(file).slice(0,16) ' + sha16(buf) })

      let doc
      try {
        doc = JSON.parse(buf.toString('utf8'))
      } catch (err) {
        allErrors.push({ code: 'record_json_parse', ...context, file: displayPath(abs), message: 'collision record is not valid JSON: ' + String(err.message || err) })
        continue
      }

      const ajvErrors = q01.validate ? q01.validate(doc) : []
      const result = args.qa
        ? validateColliderProxyQa(doc, { ...validationOptions, exemptStairBoundaryStations: args.boundaryExemption !== false })
        : validateColliderProxyDocument(doc, validationOptions)
      pushDocIssues(allErrors, result.errors, { ...context, file: displayPath(abs) })
      pushDocIssues(allWarnings, result.warnings, { ...context, file: displayPath(abs) })
      for (const e of ajvErrors) allErrors.push({ ...e, ...context, file: displayPath(abs) })

      let summary = null
      if (result.ok) summary = summarizeColliderProxyDocument(doc)
      const docRep = {
        file: displayPath(abs),
        url: rec0.url,
        cellId: cell?.id,
        routeId: route?.id,
        ok: result.ok && ajvErrors.length === 0,
        bytes: buf.length,
        sha256: sha16(buf),
        ...(summary ?? {}),
        errors: result.errors.length + ajvErrors.length,
        warnings: result.warnings.length,
        ajvErrors: ajvErrors.length,
      }
      documents.push(docRep)
      rr.documents += 1
      rr.collisionBytes += buf.length
      if (summary) { rr.proxies += summary.proxies; rr.portals += summary.portals }
      docRecords.push({ cell, route, doc, report: docRep })
      qaEntries.push({ doc, cellId: cell?.id, routeId: route?.id })

      if (!isRecord(doc)) continue

      // --- Q-02 world binding -------------------------------------------------
      if (doc.cellId !== cell?.id) allErrors.push({ code: 'binding_cell_id_mismatch', ...context, message: 'document.cellId ' + JSON.stringify(doc.cellId) + ' != manifest cell.id ' + JSON.stringify(cell?.id) })
      if (doc.routeId !== route?.id) allErrors.push({ code: 'binding_route_id_mismatch', ...context, message: 'document.routeId ' + JSON.stringify(doc.routeId) + ' != manifest route.id ' + JSON.stringify(route?.id) })
      if (!sameValue(doc.s, cell?.s)) allErrors.push({ code: 'binding_s_mismatch', ...context, message: 'document.s ' + JSON.stringify(doc.s) + ' != manifest cell.s ' + JSON.stringify(cell?.s) + ' (tolerance 1e-9)' })
      if (doc.units !== 'm') allErrors.push({ code: 'binding_units_mismatch', ...context, message: 'document.units must be "m" (got ' + JSON.stringify(doc.units) + ')' })
      const overlap = route?.streaming?.groundOverlapM
      if (typeof overlap !== 'number') allErrors.push({ code: 'binding_overlap_source_missing', ...context, message: 'route.streaming.groundOverlapM is missing' })
      else if (!sameValue(doc.overlapM, overlap)) allErrors.push({ code: 'binding_overlap_mismatch', ...context, message: 'document.overlapM ' + doc.overlapM + ' != route.streaming.groundOverlapM ' + overlap })

      // --- optional layer summaries must equal the document exactly -----------
      if ('proxies' in layer) {
        const n = Array.isArray(doc.proxies) ? doc.proxies.length : undefined
        if (layer.proxies !== n) allErrors.push({ code: 'layer_proxies_count_mismatch', ...context, message: 'layers.collision.proxies ' + JSON.stringify(layer.proxies) + ' != document.proxies.length ' + n })
      }
      if ('portals' in layer) {
        const n = Array.isArray(doc.portals) ? doc.portals.length : undefined
        if (layer.portals !== n) allErrors.push({ code: 'layer_portals_count_mismatch', ...context, message: 'layers.collision.portals ' + JSON.stringify(layer.portals) + ' != document.portals.length ' + n })
      }
      if ('overlapM' in layer && !sameValue(layer.overlapM, doc.overlapM)) {
        allErrors.push({ code: 'layer_overlap_mismatch', ...context, message: 'layers.collision.overlapM ' + JSON.stringify(layer.overlapM) + ' != document.overlapM ' + doc.overlapM })
      }
      if ('semanticCounts' in layer) {
        const sc = layer.semanticCounts
        if (!isRecord(sc) || !Array.isArray(doc.proxies)) {
          allErrors.push({ code: 'layer_semantic_counts_mismatch', ...context, message: 'layers.collision.semanticCounts must be an object and document.proxies an array' })
        } else {
          const expected = countProxiesBySemantic(doc.proxies)
          for (const sem of Object.keys(expected)) {
            if (sc[sem] !== expected[sem]) allErrors.push({ code: 'layer_semantic_counts_mismatch', ...context, message: 'layers.collision.semanticCounts.' + sem + ' ' + JSON.stringify(sc[sem]) + ' != document count ' + expected[sem] })
          }
          for (const k of Object.keys(sc)) if (!(k in expected)) allErrors.push({ code: 'layer_semantic_counts_mismatch', ...context, message: 'layers.collision.semanticCounts has unknown key ' + JSON.stringify(k) })
        }
      }
      for (const legacy of ['bodies', 'rows', 'ground']) {
        if (legacy in layer) allErrors.push({ code: 'legacy_layer_field', ...context, message: 'legacy layer field "' + legacy + '" must be removed after switching to collider-proxy-v1' })
      }

      if (typeof cell?.contentHash === 'string' && cell.contentHash !== sha16(Buffer.from(JSON.stringify(cell.layers ?? {})))) {
        allErrors.push({ code: 'cell_content_hash_mismatch', ...context, message: 'cell.contentHash != sha256(JSON.stringify(cell.layers)).slice(0,16) — rebuild, do not hand-edit the manifest' })
      }
    }

    rr.errors = allErrors.length - errStart
    rr.warnings = allWarnings.length - warnStart
    routesReport.push(rr)
  }

  // --- Q-03 route-level portal consistency -----------------------------------
  const byRoute = new Map()
  for (const rec of docRecords) {
    const rid = rec.route?.id
    if (!byRoute.has(rid)) byRoute.set(rid, { route: rec.route, docs: [] })
    byRoute.get(rid).docs.push(rec)
  }
  for (const [rid, group] of byRoute) {
    const portals = new Map()
    for (const rec of group.docs) {
      const list = Array.isArray(rec.doc.portals) ? rec.doc.portals : []
      for (const p of list) {
        if (!isRecord(p) || typeof p.id !== 'string') continue
        const canon = canonicalJson(p)
        let e = portals.get(p.id)
        if (!e) { e = { def: p, canon, cells: new Set() }; portals.set(p.id, e) }
        else if (e.canon !== canon) allErrors.push({ code: 'portal_inconsistent_across_cells', routeId: rid, cellId: rec.cell?.id, portalId: p.id, message: 'portal "' + p.id + '" differs across intersecting cells (same id must be the same object/value)' })
        e.cells.add(rec.cell?.id)
      }
    }
    const cells = Array.isArray(group.route?.cells) ? group.route.cells : []
    for (const [pid, e] of portals) {
      const range = e.def.sRange
      if (!Array.isArray(range) || range.length !== 2 || typeof range[0] !== 'number' || typeof range[1] !== 'number') continue
      const expected = cells.filter((c) => Array.isArray(c?.s) && c.s[0] < range[1] && c.s[1] > range[0]).map((c) => c.id)
      for (const cid of expected) {
        if (!e.cells.has(cid)) allErrors.push({ code: 'portal_missing_in_intersecting_cell', routeId: rid, cellId: cid, portalId: pid, message: 'portal "' + pid + '" sRange [' + range[0] + ', ' + range[1] + '] intersects cell ' + cid + ' but the portal is missing from that cell document' })
      }
      for (const cid of e.cells) {
        if (!expected.includes(cid)) allErrors.push({ code: 'portal_in_non_intersecting_cell', routeId: rid, cellId: cid, portalId: pid, message: 'portal "' + pid + '" is declared in cell ' + cid + ' whose s does not intersect sRange [' + range[0] + ', ' + range[1] + ']' })
      }
    }
  }

  return { mode: 'world', worldFile, worldContentHash: world.contentHash ?? null, worldSchemaVersion: world.schemaVersion ?? null, documents, routes: routesReport, errors: allErrors, warnings: allWarnings, qaEntries }
}

// ---------------------------------------------------------------------------
// Report assembly + output
// ---------------------------------------------------------------------------

function buildQ01Report(q01) {
  const s = q01.stats
  return {
    engine: s.engine,
    ajvVersion: s.ajvVersion,
    schemaPath: s.schemaPath,
    schemaLoaded: s.schemaLoaded,
    schemaValid: s.schemaValid,
    schemaSha16: s.schemaSha16,
    documentsValidated: s.documentsValidated,
    documentsFailed: s.documentsFailed,
    ajvErrors: s.ajvErrors,
    pass: s.engine === 'ajv'
      ? (s.documentsValidated > 0 ? (s.schemaValid === true && s.ajvErrors === 0) : null)
      : null,
  }
}

function assembleReport(parts, args, q01, qaSummary) {
  const documents = parts.documents
  const semanticCounts = { ground: 0, solid: 0, rail: 0, door: 0, water: 0, trigger: 0 }
  let proxies = 0
  let portals = 0
  let collisionBytes = 0
  let trimeshProxies = 0
  let trimeshTriangles = 0
  for (const d of documents) {
    if (d.semanticCounts) for (const k of Object.keys(semanticCounts)) semanticCounts[k] += d.semanticCounts[k] ?? 0
    proxies += d.proxies ?? 0
    portals += d.portals ?? 0
    collisionBytes += d.bytes ?? 0
    trimeshProxies += d.trimeshProxies ?? 0
    trimeshTriangles += d.trimeshTriangles ?? 0
  }
  const routes = parts.routes ?? []
  const report = {
    schemaVersion: 'collider-proxy-validation-1',
    generatedAt: new Date().toISOString(),
    validator: 'scripts/validate-collider-proxy.mjs',
    mode: parts.mode,
    qa: Boolean(args.qa),
    q01: buildQ01Report(q01),
    ok: parts.errors.length === 0,
    summary: {
      routes: routes.length,
      cells: routes.reduce((a, r) => a + (r.cells ?? 0), 0),
      v1Cells: routes.reduce((a, r) => a + (r.v1Cells ?? 0), 0),
      nonV1Cells: routes.reduce((a, r) => a + (r.nonV1Cells ?? 0), 0),
      documents: documents.length,
      validDocuments: documents.filter((d) => d.ok).length,
      proxies,
      portals,
      collisionBytes,
      semanticCounts,
      trimeshProxies,
      trimeshTriangles,
      errors: parts.errors.length,
      warnings: parts.warnings.length,
    },
    routes,
    documents,
    errors: parts.errors,
    warnings: parts.warnings,
  }
  if (qaSummary) report.qaSummary = qaSummary
  if (parts.mode === 'world') {
    report.world = parts.worldFile
    report.worldSchemaVersion = parts.worldSchemaVersion ?? null
    report.worldContentHash = parts.worldContentHash ?? null
  }
  return report
}

function printHuman(report, args) {
  if (report.mode === 'world') {
    console.log('world: ' + report.world + ' (schemaVersion=' + report.worldSchemaVersion + ', contentHash=' + report.worldContentHash + ')')
    for (const r of report.routes ?? []) {
      console.log('route ' + r.id + ': ' + r.cells + ' cells (' + r.v1Cells + ' v1, ' + r.nonV1Cells + ' non-v1), ' + r.documents + ' docs, ' + r.proxies + ' proxies, ' + r.portals + ' portals, ' + r.collisionBytes + ' collision bytes' + (r.errors ? ', ' + r.errors + ' errors' : '') + (r.warnings ? ', ' + r.warnings + ' warnings' : ''))
    }
  }
  if (!args.quiet) {
    for (const d of report.documents ?? []) {
      console.log((d.ok ? 'OK   ' : 'FAIL ') + (d.file || d.cellId || '?') + (d.cellId ? ' [cell ' + d.cellId + ']' : '') + ' proxies=' + (d.proxies ?? '?') + ' portals=' + (d.portals ?? '?') + (typeof d.bytes === 'number' ? ' bytes=' + d.bytes : '') + ' errors=' + (d.errors ?? 0) + ' warnings=' + (d.warnings ?? 0))
    }
  }
  const maxPrint = 200
  for (const e of report.errors.slice(0, maxPrint)) console.log('ERROR [' + e.code + '] ' + issueLocation(e) + ': ' + e.message)
  if (report.errors.length > maxPrint) console.log('... ' + (report.errors.length - maxPrint) + ' more error(s) — use --json or --report for the full list')
  for (const w of report.warnings.slice(0, maxPrint)) console.log('WARN  [' + w.code + '] ' + issueLocation(w) + ': ' + w.message)
  if (report.warnings.length > maxPrint) console.log('... ' + (report.warnings.length - maxPrint) + ' more warning(s) — use --json or --report for the full list')
  const s = report.summary
  console.log((report.ok ? 'PASS' : 'FAIL') + ': ' + s.documents + ' document(s), ' + s.validDocuments + ' valid; ' + s.proxies + ' proxies, ' + s.portals + ' portals, ' + s.collisionBytes + ' bytes; ' + s.errors + ' error(s), ' + s.warnings + ' warning(s)' + (report.qa ? ' [--qa]' : ''))
  const q01 = report.q01
  if (q01) {
    if (q01.engine === 'ajv') {
      console.log('Q-01 schema: ajv ' + q01.ajvVersion + ' · ' + q01.schemaPath + ' · schemaValid=' + q01.schemaValid + ' · documentsValidated=' + q01.documentsValidated + ' · ajvErrors=' + q01.ajvErrors + ' · pass=' + q01.pass)
    } else {
      console.log('Q-01 schema: ' + q01.engine + ' (JSON Schema NOT evaluated' + (q01.engine === 'disabled' ? ': --no-schema' : ': ajv unavailable') + '; schema-equivalent structure only)')
    }
  }
  if (report.qaSummary) {
    const e = report.qaSummary.q07e
    const f = report.qaSummary.q07f
    console.log('Q-07: stairRamps=' + e.stairRamps + ' pairsChecked=' + e.pairsChecked + ' boundaryPairsExempted=' + e.boundaryPairsExempted + ' q07eViolations=' + e.violations + ' | q07f maxSlopeDeg=' + f.maxSlopeDeg + ' pairs=' + f.pairsChecked + ' violations=' + f.violations)
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    console.log(HELP)
    return
  }
  const q01 = await createQ01Checker(args)
  const docMode = args.docs.length > 0 || args.docsDir.length > 0
  let parts
  if (docMode) {
    parts = await runDocMode(args, q01)
    if (args.docs.length === 0 && parts.errors.length === 0) {
      parts.warnings.push({ code: 'no_documents', message: 'no documents were found to validate' })
    }
  } else {
    parts = await runWorldMode(args, q01)
  }
  if (q01.warning) parts.warnings.unshift(q01.warning)
  if (q01.fatal) parts.errors.unshift(q01.fatal)
  const qaSummary = args.qa ? summarizeRampQa(parts.qaEntries ?? [], args) : null
  const report = assembleReport(parts, args, q01, qaSummary)
  if (args.report) {
    const out = resolve(args.report)
    await mkdir(dirname(out), { recursive: true })
    await writeFile(out, JSON.stringify(report, null, 2) + '\n')
  }
  if (args.json) console.log(JSON.stringify(report, null, 2))
  else printHuman(report, args)
  process.exitCode = report.ok ? 0 : 1
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : String(err))
  process.exitCode = 1
})
