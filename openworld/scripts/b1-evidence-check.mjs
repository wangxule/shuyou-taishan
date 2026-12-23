#!/usr/bin/env node
/**
 * B1 evidence binding check (read-only).
 *
 * Verifies that evidence/b-full-route-probe.json is bound to the world snapshot that is
 * currently on disk:
 *   - world.v2 contentHash = sha256(JSON.stringify(manifest.routes))[0:16]
 *     (same algorithm as src/world/worldDatabase.ts)
 *   - world.v2.json full-file sha256 / byte size
 *   - full route guide sha256: manifest route.guide.sha256 == guide file sha256[0:16]
 *   - route id / sMin / sMax / cellCount / guide url+schemaVersion
 *   - probe timestamps / probeVersion, before==after binding, served-manifest digest,
 *     sim+reverse shape, and byte-identical test-results twin
 *
 * Exit code: 0 = every check passed; 1 = missing/malformed evidence or stale hash.
 *
 * Usage:
 *   node scripts/b1-evidence-check.mjs [evidencePath]
 *   node scripts/b1-evidence-check.mjs --evidence <path> --world <path>
 *        [--twin <path> | --no-twin] [--json] [--report <path>] [--require-walk-pass] [--help]
 *
 * Defaults: evidence/b-full-route-probe.json, public/data/world.v2.json and (for the
 * default evidence path only) test-results/b-full-route-probe.json.
 *
 * tests/probe-full-route.mjs builds its binding with captureWorldBinding() below, so a
 * rebuild of world.v2.json / full-profile.json makes old probe evidence fail this check
 * until the probe is rerun:  node tests/probe-full-route.mjs
 */
import { createHash } from 'node:crypto'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const EVIDENCE_SCHEMA = 'b-full-route-probe-2'
export const BINDING_SCHEMA = 'b1-evidence-binding-1'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const DEFAULT_EVIDENCE = resolve(ROOT, 'evidence', 'b-full-route-probe.json')
export const DEFAULT_WORLD = resolve(ROOT, 'public', 'data', 'world.v2.json')
export const DEFAULT_TWIN = resolve(ROOT, 'test-results', 'b-full-route-probe.json')
const PROBE_SCRIPT = resolve(ROOT, 'tests', 'probe-full-route.mjs')
const ROUTE_ID = 'full'

export const sha256Hex = (buf) => createHash('sha256').update(buf).digest('hex')
export const shortSha256 = (buf) => sha256Hex(buf).slice(0, 16)

const toPosix = (p) => p.split(sep).join('/')
const relToRoot = (p) => {
  const r = relative(ROOT, resolve(p))
  return r.startsWith('..') ? toPosix(resolve(p)) : toPosix(r)
}

async function readJsonFile(path) {
  const buf = await readFile(path)
  try {
    return { buf, json: JSON.parse(buf.toString('utf8')) }
  } catch (e) {
    throw new Error(relToRoot(path) + ' is not valid JSON: ' + e.message)
  }
}

/**
 * Capture everything the probe evidence is bound to from the CURRENT files on disk.
 * Used by tests/probe-full-route.mjs at probe start and end; pure read-only.
 */
export async function captureWorldBinding({ worldPath = DEFAULT_WORLD, routeId = ROUTE_ID } = {}) {
  const capturedAt = new Date().toISOString()
  const { buf: worldBuf, json: world } = await readJsonFile(worldPath)
  const routes = Array.isArray(world.routes) ? world.routes : []
  const contentHashRecomputed = shortSha256(Buffer.from(JSON.stringify(routes)))
  const route = routes.find((r) => r.id === routeId)
  if (!route) throw new Error('world.v2 has no route "' + routeId + '" (routes: ' + routes.map((r) => r.id).join(', ') + ')')
  const guide = route.guide ?? {}
  const guidePath = resolve(dirname(worldPath), String(guide.url ?? ''))
  const guideBuf = await readFile(guidePath)
  const guideFileSha256 = sha256Hex(guideBuf)
  return {
    capturedAt,
    world: {
      path: relToRoot(worldPath),
      bytes: worldBuf.length,
      sha256: sha256Hex(worldBuf),
      contentHash: world.contentHash ?? null,
      contentHashRecomputed,
      contentHashSelfConsistent: world.contentHash === contentHashRecomputed,
      worldId: world.worldId ?? null,
      generatedAt: world.generatedAt ?? null,
      generatedBy: world.generatedBy ?? null,
      routeCount: routes.length,
    },
    guide: {
      path: relToRoot(guidePath),
      url: guide.url ?? null,
      schemaVersion: guide.schemaVersion ?? null,
      sha256: guide.sha256 ?? null,
      fileSha256: guideFileSha256,
      bytes: guideBuf.length,
      recordBytes: guide.bytes ?? null,
    },
    route: {
      id: route.id,
      title: route.title ?? null,
      kind: route.kind ?? null,
      sMin: route.sMin ?? null,
      sMax: route.sMax ?? null,
      cellCount: Array.isArray(route.cells) ? route.cells.length : null,
    },
  }
}

/** Hash fields that identify the world snapshot; timestamps are deliberately excluded. */
export function bindingFingerprint(b) {
  return [b.route.id, b.world.contentHash, b.world.sha256, b.guide.sha256, b.guide.fileSha256].join('|')
}

/** Compact before/after record written into evidence.binding.{before,after}. */
export function bindingSignature(b) {
  return {
    capturedAt: b.capturedAt,
    routeId: b.route.id,
    worldContentHash: b.world.contentHash,
    worldV2Sha256: b.world.sha256,
    guideSha256: b.guide.sha256,
    guideFileSha256: b.guide.fileSha256,
  }
}

const isHex = (v, n) => typeof v === 'string' && new RegExp('^[0-9a-f]{' + n + '}$').test(v)

/**
 * Verify one probe evidence file against the current world files.
 * Returns { ok, checks[], warnings[], failures[], evidenceSha256, worldSha256, summary }.
 */
export async function verifyEvidence(options = {}) {
  const {
    evidencePath = DEFAULT_EVIDENCE,
    worldPath = DEFAULT_WORLD,
    twinPath = null,
    requireWalkPass = false,
  } = options

  const checks = []
  const warnings = []
  const add = (id, ok, detail) => { checks.push({ id, ok: !!ok, detail }); return !!ok }
  const finish = (extra = {}) => ({
    ok: checks.every((c) => c.ok),
    evidencePath,
    worldPath,
    twinPath,
    checks,
    warnings,
    failures: checks.filter((c) => !c.ok).map((c) => c.id),
    ...extra,
  })

  let evBuf
  let ev
  try {
    evBuf = await readFile(evidencePath)
    ev = JSON.parse(evBuf.toString('utf8'))
  } catch (e) {
    add('evidence.readable', false, 'cannot read ' + relToRoot(evidencePath) + ': ' + e.message)
    return finish()
  }
  if (!ev || typeof ev !== 'object' || Array.isArray(ev)) {
    add('evidence.readable', false, relToRoot(evidencePath) + ' is not a JSON object')
    return finish()
  }
  add('evidence.readable', true, relToRoot(evidencePath) + ' (' + evBuf.length + ' B, sha256 ' + sha256Hex(evBuf) + ')')

  // ---- evidence envelope ---------------------------------------------------
  add('evidence.schema', ev.schemaVersion === EVIDENCE_SCHEMA, 'schemaVersion=' + JSON.stringify(ev.schemaVersion) + ' (want ' + EVIDENCE_SCHEMA + ')')
  add('evidence.probeVersion', typeof ev.probeVersion === 'string' && ev.probeVersion.length > 0, 'probeVersion=' + JSON.stringify(ev.probeVersion))

  const tsParsed = ['generatedAt', 'startedAt', 'finishedAt'].map((k) => Date.parse(ev[k] ?? ''))
  const tsFinite = tsParsed.every(Number.isFinite)
  const tsOk = tsFinite && tsParsed[1] <= tsParsed[2] + 1000 && tsParsed[0] >= tsParsed[1] - 1000 && tsParsed[0] <= tsParsed[2] + 1000
  add('evidence.timestamps', tsOk, 'startedAt=' + ev.startedAt + ' generatedAt=' + ev.generatedAt + ' finishedAt=' + ev.finishedAt)

  const er = ev.route ?? {}
  const routeFieldsOk = typeof er.id === 'string' && er.id.length > 0 && Number.isFinite(er.sMin) && Number.isFinite(er.sMax) && Number.isFinite(er.cellCount) && er.sMax > er.sMin
  add('evidence.route', routeFieldsOk, 'route=' + er.id + ' s=[' + er.sMin + ',' + er.sMax + '] cells=' + er.cellCount)

  const shapeKeys = ['ok', 'reachedStopAt', 'startS', 'endS', 'simulatedTicks', 'fallRespawns', 'stuck']
  const hasShape = (x) => !!x && typeof x === 'object' && shapeKeys.every((k) => k in x)
  const simShapeOk = hasShape(ev.sim) && hasShape(ev.reverse)
  add(
    'evidence.simReverse',
    simShapeOk,
    'forward ok=' + ev.sim?.ok + ' reached=' + ev.sim?.reachedStopAt + ' s=' + ev.sim?.startS + '->' + ev.sim?.endS + ' ticks=' + ev.sim?.simulatedTicks + ' stuck=' + ev.sim?.stuck + ' fallRespawns=' + ev.sim?.fallRespawns +
      ' | reverse ok=' + ev.reverse?.ok + ' reached=' + ev.reverse?.reachedStopAt + ' s=' + ev.reverse?.startS + '->' + ev.reverse?.endS + ' ticks=' + ev.reverse?.simulatedTicks + ' stuck=' + ev.reverse?.stuck + ' fallRespawns=' + ev.reverse?.fallRespawns,
  )

  const hashFieldsOk = isHex(ev.worldContentHash, 16) && isHex(ev.guideSha256, 16) && isHex(ev.worldV2Sha256, 64) && isHex(ev.guideFileSha256, 64)
  add('evidence.hashFields', hashFieldsOk, 'worldContentHash=' + ev.worldContentHash + ' guideSha256=' + ev.guideSha256 + ' worldV2Sha256=' + String(ev.worldV2Sha256).slice(0, 16) + '... guideFileSha256=' + String(ev.guideFileSha256).slice(0, 16) + '...')

  // ---- current world files -------------------------------------------------
  let worldBuf
  let world
  try {
    worldBuf = await readFile(worldPath)
    world = JSON.parse(worldBuf.toString('utf8'))
  } catch (e) {
    add('world.readable', false, 'cannot read ' + relToRoot(worldPath) + ': ' + e.message)
    return finish({ evidenceSha256: sha256Hex(evBuf) })
  }
  const routes = Array.isArray(world.routes) ? world.routes : []
  const recomputed = shortSha256(Buffer.from(JSON.stringify(routes)))
  const currentWorldSha = sha256Hex(worldBuf)
  add('world.readable', true, relToRoot(worldPath) + ' (' + worldBuf.length + ' B, sha256 ' + currentWorldSha + ')')
  add('world.contentHash.selfConsistent', world.contentHash === recomputed, 'manifest=' + world.contentHash + ' recomputed=' + recomputed + ' (sha256(JSON.stringify(routes))[0:16])')
  add(
    'world.contentHash.bound',
    ev.worldContentHash === recomputed && ev.worldContentHash === world.contentHash,
    'evidence=' + ev.worldContentHash + ' current=' + world.contentHash + ' recomputed=' + recomputed + (ev.worldContentHash === recomputed ? '' : '  <-- STALE: world changed since probe; rerun node tests/probe-full-route.mjs'),
  )
  add(
    'world.sha256.bound',
    ev.worldV2Sha256 === currentWorldSha,
    'evidence=' + String(ev.worldV2Sha256).slice(0, 16) + '... current=' + currentWorldSha.slice(0, 16) + '...' + (ev.worldV2Sha256 === currentWorldSha ? '' : '  <-- STALE: world.v2.json after probe'),
  )

  const route = routes.find((r) => r.id === er.id)
  if (!route) {
    add('route.exists', false, 'current world has no route ' + JSON.stringify(er.id) + ' (routes: ' + routes.map((r) => r.id).join(', ') + ')')
    return finish({ evidenceSha256: sha256Hex(evBuf), worldSha256: currentWorldSha })
  }
  add('route.exists', true, 'route ' + route.id + ' exists in current world.v2')
  const cellCount = Array.isArray(route.cells) ? route.cells.length : null
  const routeMatch = er.id === route.id && er.sMin === route.sMin && er.sMax === route.sMax && er.cellCount === cellCount
  add('route.snapshot', routeMatch, 'evidence s=[' + er.sMin + ',' + er.sMax + '] cells=' + er.cellCount + '; current s=[' + route.sMin + ',' + route.sMax + '] cells=' + cellCount + (routeMatch ? '' : '  <-- STALE route range changed'))
  const guideMetaMatch = er.guideUrl === route.guide?.url && er.guideSchemaVersion === route.guide?.schemaVersion
  add('route.guideMeta', guideMetaMatch, 'evidence ' + er.guideUrl + ' / ' + er.guideSchemaVersion + '; current ' + route.guide?.url + ' / ' + route.guide?.schemaVersion)

  // ---- current guide file --------------------------------------------------
  let guideBuf
  const guidePath = resolve(dirname(worldPath), String(route.guide?.url ?? ''))
  try {
    guideBuf = await readFile(guidePath)
  } catch (e) {
    add('guide.readable', false, 'cannot read ' + relToRoot(guidePath) + ': ' + e.message)
    return finish({ evidenceSha256: sha256Hex(evBuf), worldSha256: currentWorldSha })
  }
  const guideFileSha = sha256Hex(guideBuf)
  add('guide.readable', true, relToRoot(guidePath) + ' (' + guideBuf.length + ' B, sha256 ' + guideFileSha + ')')
  add('guide.sha256.manifestRecord', route.guide?.sha256 === ev.guideSha256, 'current route.guide.sha256=' + route.guide?.sha256 + ' evidence=' + ev.guideSha256)
  add(
    'guide.sha256.fileBound',
    ev.guideFileSha256 === guideFileSha && ev.guideSha256 === guideFileSha.slice(0, 16) && guideFileSha.slice(0, 16) === route.guide?.sha256,
    'evidenceFile=' + String(ev.guideFileSha256).slice(0, 16) + '... actual=' + guideFileSha.slice(0, 16) + '... evidenceGuide=' + ev.guideSha256 + ' actualPrefix=' + guideFileSha.slice(0, 16) + (ev.guideFileSha256 === guideFileSha ? '' : '  <-- STALE guide file changed'),
  )
  const bytesOk = guideBuf.length === route.guide?.bytes && guideBuf.length === ev.binding?.guide?.bytes
  add('guide.bytes', bytesOk, 'actual=' + guideBuf.length + ' manifest=' + route.guide?.bytes + ' evidence=' + ev.binding?.guide?.bytes)

  // ---- binding self-consistency -------------------------------------------
  const binding = ev.binding ?? {}
  const sigBefore = binding.before ?? {}
  const sigAfter = binding.after ?? {}
  const sigMatchesTop = (s) => s.worldContentHash === ev.worldContentHash && s.worldV2Sha256 === ev.worldV2Sha256 && s.guideSha256 === ev.guideSha256 && s.guideFileSha256 === ev.guideFileSha256 && s.routeId === er.id
  add('binding.beforeAfter', sigMatchesTop(sigBefore) && sigMatchesTop(sigAfter), 'before=' + sigBefore.capturedAt + ' after=' + sigAfter.capturedAt + '; both match top-level hashes')
  add('binding.stableDuringProbe', binding.stableDuringProbe === true && binding.ok === true, 'stableDuringProbe=' + binding.stableDuringProbe + ' ok=' + binding.ok + (binding.ok === true ? '' : '  <-- world/guide changed while the probe was running; rerun'))
  const bWorld = binding.world ?? {}
  const bGuide = binding.guide ?? {}
  const bRoute = binding.route ?? {}
  const detailsOk = bWorld.sha256 === ev.worldV2Sha256 && bWorld.contentHash === ev.worldContentHash && bWorld.contentHashRecomputed === recomputed && bGuide.sha256 === ev.guideSha256 && bGuide.fileSha256 === ev.guideFileSha256 && bRoute.id === er.id && bRoute.sMin === er.sMin && bRoute.sMax === er.sMax && bRoute.cellCount === er.cellCount
  add('binding.details', detailsOk, 'binding.world/binding.guide/binding.route agree with top-level hashes and the recomputed contentHash')
  const served = binding.served ?? {}
  const servedOk = served.checked === true && served.contentHash === ev.worldContentHash && served.recomputed === recomputed && served.matchesDisk === true && served.matchesInitialState === true
  add('binding.servedWorld', servedOk, 'served contentHash=' + (served.contentHash ?? '(none)') + ' recomputed=' + (served.recomputed ?? '(none)') + ' matchesDisk=' + served.matchesDisk + ' matchesInitialState=' + served.matchesInitialState + (served.error ? ' error=' + served.error : ''))
  add('evidence.initialState.zone', ev.initialState?.zone === er.id, 'initialState.zone=' + ev.initialState?.zone + ' route=' + er.id)
  add(
    'evidence.initialState.routeMaxS',
    ev.initialState?.routeMaxS === route.sMax,
    'initialState.routeMaxS=' + ev.initialState?.routeMaxS + ' current sMax=' + route.sMax,
  )

  // ---- test-results twin ---------------------------------------------------
  if (twinPath) {
    try {
      const twinBuf = await readFile(twinPath)
      const same = twinBuf.equals(evBuf)
      add('test-results.twin', same, relToRoot(twinPath) + (same ? ' byte-identical to evidence' : ' DIFFERS from evidence; regenerate both with node tests/probe-full-route.mjs'))
    } catch (e) {
      add('test-results.twin', false, 'missing/unreadable ' + relToRoot(twinPath) + ': ' + e.message)
    }
  }

  // ---- optional walk assertions -------------------------------------------
  if (requireWalkPass) {
    const f = ev.sim ?? {}
    const r = ev.reverse ?? {}
    const pass =
      f.ok === true && f.reachedStopAt === true && f.stuck === false && f.fallRespawns === 0 &&
      r.ok === true && r.reachedStopAt === true && r.stuck === false && r.fallRespawns === 0 &&
      Array.isArray(ev.consoleErrors) && ev.consoleErrors.length === 0 &&
      Array.isArray(ev.pageErrors) && ev.pageErrors.length === 0
    add('walk.pass', pass, 'forward ok=' + f.ok + ' reached=' + f.reachedStopAt + ' stuck=' + f.stuck + ' fallRespawns=' + f.fallRespawns + '; reverse ok=' + r.ok + ' reached=' + r.reachedStopAt + ' stuck=' + r.stuck + ' fallRespawns=' + r.fallRespawns + '; consoleErrors=' + ev.consoleErrors?.length + ' pageErrors=' + ev.pageErrors?.length)
  }

  // ---- warnings (not fatal) ------------------------------------------------
  try {
    const probeBuf = await readFile(PROBE_SCRIPT)
    if (ev.probeScriptSha256 && ev.probeScriptSha256 !== sha256Hex(probeBuf)) warnings.push('probe script changed since this evidence was generated (probeScriptSha256 differs); rerun the probe if the change affects measurement')
  } catch {}
  try {
    const worldStat = await stat(worldPath)
    const finishedMs = Date.parse(ev.finishedAt ?? '')
    if (Number.isFinite(finishedMs) && worldStat.mtimeMs > finishedMs + 2000) warnings.push('world.v2.json mtime (' + worldStat.mtime.toISOString() + ') is newer than evidence.finishedAt (' + ev.finishedAt + '); hash equality is authoritative but consider rerunning the probe')
  } catch {}
  try {
    if (world.generatedAt && ev.finishedAt && Date.parse(ev.finishedAt) < Date.parse(world.generatedAt)) warnings.push('evidence.finishedAt is earlier than world.v2 generatedAt (' + world.generatedAt + ')')
  } catch {}

  return finish({
    evidenceSha256: sha256Hex(evBuf),
    worldSha256: currentWorldSha,
    summary: {
      routeId: route.id,
      sMin: route.sMin,
      sMax: route.sMax,
      cellCount,
      worldContentHash: world.contentHash,
      worldV2Sha256: currentWorldSha,
      guideSha256: ev.guideSha256,
      guideFileSha256: guideFileSha,
      probeVersion: ev.probeVersion,
      generatedAt: ev.generatedAt,
      forward: ev.sim ? { ok: ev.sim.ok, reachedStopAt: ev.sim.reachedStopAt, startS: ev.sim.startS, endS: ev.sim.endS, simulatedTicks: ev.sim.simulatedTicks, stuck: ev.sim.stuck, fallRespawns: ev.sim.fallRespawns } : null,
      reverse: ev.reverse ? { ok: ev.reverse.ok, reachedStopAt: ev.reverse.reachedStopAt, startS: ev.reverse.startS, endS: ev.reverse.endS, simulatedTicks: ev.reverse.simulatedTicks, stuck: ev.reverse.stuck, fallRespawns: ev.reverse.fallRespawns } : null,
    },
  })
}

// ---- CLI -------------------------------------------------------------------

const HELP = [
  'Usage: node scripts/b1-evidence-check.mjs [evidencePath] [options]',
  '',
  'Verifies evidence/b-full-route-probe.json is hash-bound to the current world files.',
  'Exit 0 = pass, 1 = stale/missing evidence or malformed binding.',
  '',
  'Options:',
  '  --evidence <path>       evidence JSON (default evidence/b-full-route-probe.json)',
  '  --world <path>          world manifest (default public/data/world.v2.json)',
  '  --twin <path>           byte-identical test-results copy to compare',
  '  --no-twin               skip the test-results twin comparison',
  '  --require-walk-pass     also require forward+reverse ok/reached, no stuck/fall, no console/page errors',
  '  --json                  print the verification report as JSON',
  '  --report <path>         write the JSON report to this path',
  '  --help                  show this help',
].join('\n')

function parseArgs(argv) {
  const opts = { evidence: null, world: null, twin: null, noTwin: false, json: false, report: null, requireWalkPass: false, help: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--help' || a === '-h') opts.help = true
    else if (a === '--json') opts.json = true
    else if (a === '--no-twin') opts.noTwin = true
    else if (a === '--require-walk-pass') opts.requireWalkPass = true
    else if (a === '--evidence') opts.evidence = argv[++i] ?? null
    else if (a.startsWith('--evidence=')) opts.evidence = a.slice('--evidence='.length)
    else if (a === '--world') opts.world = argv[++i] ?? null
    else if (a.startsWith('--world=')) opts.world = a.slice('--world='.length)
    else if (a === '--twin') opts.twin = argv[++i] ?? null
    else if (a.startsWith('--twin=')) opts.twin = a.slice('--twin='.length)
    else if (a === '--report') opts.report = argv[++i] ?? null
    else if (a.startsWith('--report=')) opts.report = a.slice('--report='.length)
    else if (!a.startsWith('-') && opts.evidence == null) opts.evidence = a
    else throw new Error('unknown argument: ' + a)
  }
  return opts
}

async function main() {
  let opts
  try {
    opts = parseArgs(process.argv.slice(2))
  } catch (e) {
    console.error(String(e.message ?? e))
    console.error(HELP)
    process.exitCode = 1
    return
  }
  if (opts.help) {
    console.log(HELP)
    return
  }
  const evidencePath = opts.evidence ? resolve(process.cwd(), opts.evidence) : DEFAULT_EVIDENCE
  const worldPath = opts.world ? resolve(process.cwd(), opts.world) : DEFAULT_WORLD
  let twinPath = null
  if (!opts.noTwin) {
    if (opts.twin) twinPath = resolve(process.cwd(), opts.twin)
    else if (evidencePath === DEFAULT_EVIDENCE) twinPath = DEFAULT_TWIN
  }
  const result = await verifyEvidence({ evidencePath, worldPath, twinPath, requireWalkPass: opts.requireWalkPass })
  const report = {
    schemaVersion: 'b1-evidence-check-1',
    generatedAt: new Date().toISOString(),
    ok: result.ok,
    evidencePath,
    worldPath,
    twinPath,
    evidenceSha256: result.evidenceSha256 ?? null,
    worldSha256: result.worldSha256 ?? null,
    checks: result.checks,
    warnings: result.warnings,
    failures: result.failures,
    summary: result.summary ?? null,
  }
  if (opts.report) {
    await writeFile(resolve(process.cwd(), opts.report), JSON.stringify(report, null, 2) + '\n')
  }
  if (opts.json) {
    console.log(JSON.stringify(report, null, 2))
  } else {
    console.log('B1 evidence check: ' + relToRoot(evidencePath))
    for (const c of result.checks) console.log((c.ok ? 'PASS' : 'FAIL') + '  ' + c.id + ' - ' + c.detail)
    for (const w of result.warnings) console.log('WARN  ' + w)
    console.log('')
    if (result.ok) console.log('B1-EVIDENCE-CHECK: PASS (' + result.checks.length + ' checks; world contentHash ' + (result.summary?.worldContentHash ?? '?') + ', guide sha256 ' + (result.summary?.guideSha256 ?? '?') + ')')
    else console.log('B1-EVIDENCE-CHECK: FAIL (' + result.failures.length + ' of ' + result.checks.length + ' checks failed: ' + result.failures.join(', ') + ') -- rerun: node tests/probe-full-route.mjs')
  }
  process.exitCode = result.ok ? 0 : 1
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) await main()
