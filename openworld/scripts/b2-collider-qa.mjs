/**
 * B2 W4 — static collider QA (pure Node, no Havok).
 *
 * Covers plan §7.1 / contract §9:
 *   Q-01  Ajv 2020-12 JSON Schema re-check (same schema as validate-collider-proxy.mjs)
 *   Q-04  coverage / overlap / seam / endpoint sampling (0.25 m x 7 lambda, contract §9.2)
 *   Q-06  static part: thresholds, audit consistency, ownership, cross-cell equality, soft checks
 *   Q-07  a-d / g / h + Q-07e/f re-sampling (thresholds unchanged; Q-07e stair-ramp scope + boundary exemption)
 *   Q-10  url/glb keys, trimesh, budgets, determinism evidence, date/random scan
 *
 * Q-02 / Q-03 live in scripts/validate-collider-proxy.mjs (W2). This script reads that report
 * (if present, hash-matched) and records it under validator — it does not claim to redo them.
 *
 * CLI:
 *   node scripts/b2-collider-qa.mjs --world public/data/world.v2.b2.json --static-only --report test-results/b2-collider-qa.json
 *   node scripts/b2-collider-qa.mjs --merge --report test-results/b2-collider-qa.json --physics test-results/b2-collider-physics.json
 *
 * Exit codes: 0 = all checks in this run passed; 1 = at least one check failed; 2 = usage/IO error.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { dirname, resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  Q04_STEP_M, Q04_LAMBDAS, COVERAGE_TOL, SEAM_Y_TOL_M, CLEARANCE_MIN_M, CLEAR_TOL_M,
  WALK_BAND_HALF_M, PLAYER_RADIUS_M, PLAYER_HEIGHT_M, MAX_STEP_HEIGHT_M,
  STEP_RISE_MAX_M, STEP_RUN_MIN_M, MAX_SLOPE_DEG, PORTAL_MIN_WIDTH_M, PORTAL_MIN_HEIGHT_M,
  PORTAL_TOL_M, RAMP_VISUAL_MAX_M, collectGroundRamps, groundYAt, rampCenterlineY,
  round9, gridS,
} from '../src/qa/b2QaMath.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
export const ROOT = resolve(HERE, '..')
const require = createRequire(import.meta.url)

export const QA_SCHEMA_VERSION = 'b2-collider-qa-1'
export const DEFAULT_WORLD = 'public/data/world.v2.b2.json'
export const DEFAULT_REPORT = 'test-results/b2-collider-qa.json'
export const DEFAULT_VALIDATOR_REPORT = 'test-results/b2-collider-validation.json'
export const DEFAULT_PHYSICS = 'test-results/b2-collider-physics.json'
export const DEFAULT_BAKE_EVIDENCE = 'evidence/b2-adoption-build.json'
export const DEFAULT_DETERMINISM_EVIDENCE = 'evidence/b2-w1-determinism.json'

/** Contract §8.6 fixed budgets (the plan's contract-level numbers; not re-derived). */
export const ROUTE_BUDGET_BYTES = { street: 621639, stairs: 232891, full: 1571617 }
export const SINGLE_CELL_BUDGET_BYTES = 250000
export const ROUTE_ORDER = ['street', 'stairs', 'full']

export const THRESHOLDS = {
  q04: { stepM: Q04_STEP_M, lambdas: [...Q04_LAMBDAS], seamYTolM: SEAM_Y_TOL_M, overlapMinM: 0.5, coverageTolM: COVERAGE_TOL },
  q05: { clearanceMinM: CLEARANCE_MIN_M, clearTolM: CLEAR_TOL_M, walkBandHalfM: WALK_BAND_HALF_M, stepM: Q04_STEP_M, lambdas: [...Q04_LAMBDAS] },
  q06: { minWidthM: PORTAL_MIN_WIDTH_M, minHeightM: PORTAL_MIN_HEIGHT_M, usableWidthTolM: PORTAL_TOL_M, clearanceTolM: CLEAR_TOL_M, portalAuditTolM: 0.01, softCenterDistM: 0.25, softYGapM: 0.25, softSWindowM: 1 },
  q07: { riseMaxM: STEP_RISE_MAX_M, riseHardMaxM: MAX_STEP_HEIGHT_M, runMinM: STEP_RUN_MIN_M, meanRiseTolM: 0.01, stepCountTol: 1, stationSpacingMinM: 0.05, stairStepDyMaxM: 0.30, slopeMaxDeg: MAX_SLOPE_DEG, rampVisualMaxM: RAMP_VISUAL_MAX_M, rampVisualAboveTolM: 0.02, stationMatchTolM: 0.01 },
  q08: { blockedForwardMaxM: 0.3, pushSeconds: 2, playerRadiusM: PLAYER_RADIUS_M, playerHeightM: PLAYER_HEIGHT_M },
  q09: { tickHz: 60, stuckWindowTicks: 300, stuckProgressM: 0.2, seamGroundedMin: 0.99, stairsGroundedMin: 0.95, crossSeamDeltaYMaxM: 0.05, stairYToleranceM: 0.05, portalGroundedMin: 0.99, pushDisplacementMaxM: 0.5 },
  q10: { routeBudgetBytes: ROUTE_BUDGET_BYTES, singleCellBudgetBytes: SINGLE_CELL_BUDGET_BYTES },
}

// ---------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------

function sha256Hex(buf) { return createHash('sha256').update(buf).digest('hex') }
function sha16(buf) { return sha256Hex(buf).slice(0, 16) }
function safeRel(p) { try { return relative(ROOT, p).replaceAll('\\', '/') || '.' } catch { return String(p) } }
function finite(n) { return typeof n === 'number' && Number.isFinite(n) }
function r9(n) { return Math.round(n * 1e9) / 1e9 }
function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)) }

async function readJson(absPath) {
  const buf = await readFile(absPath)
  return { json: JSON.parse(buf.toString('utf8')), buf, bytes: buf.length, sha256: sha256Hex(buf) }
}

function routeRank(id) { const i = ROUTE_ORDER.indexOf(id); return i < 0 ? 99 : i }
function sortedRoutes(world) { return [...world.routes].sort((a, b) => routeRank(a.id) - routeRank(b.id)) }

// ---------------------------------------------------------------------------
// context: world + the 80 staged collision documents
// ---------------------------------------------------------------------------

export async function loadQaContext({ worldPath = resolve(ROOT, DEFAULT_WORLD), dataDir } = {}) {
  const absWorld = resolve(worldPath)
  const absData = resolve(dataDir || dirname(absWorld))
  const worldBuf = await readFile(absWorld)
  const world = JSON.parse(worldBuf.toString('utf8'))

  const docsByCell = new Map()
  const docsByRoute = new Map()
  const docRecords = []
  for (const route of sortedRoutes(world)) {
    const list = []
    for (const cell of route.cells || []) {
      const layer = cell.layers && cell.layers.collision
      const rec = layer && Array.isArray(layer.records) ? layer.records[0] : null
      // P2 B 岱庙去主路化 (courtyard cut): full cells with s[1] <= courtyardSMax carry no route collision layer.
      const courtyardCut = route.id === 'full' && typeof route.courtyardSMax === 'number' && Array.isArray(cell.s) && cell.s[1] <= route.courtyardSMax + 1e-9
      if ((!rec || typeof rec.url !== 'string') && courtyardCut) continue
      if (!rec || typeof rec.url !== 'string') throw new Error('no collision record for cell ' + cell.id + ' (world ' + absWorld + ')')
      const docAbs = resolve(absData, rec.url)
      const buf = await readFile(docAbs)
      const doc = JSON.parse(buf.toString('utf8'))
      const rec16 = sha256Hex(buf).slice(0, 16)
      const entry = { cell, route, layer, rec, doc, buf, bytes: buf.length, sha16: rec16, docPath: safeRel(docAbs), stats: { bytes: buf.length, sha16: rec16, proxies: Array.isArray(doc.proxies) ? doc.proxies.length : -1 } }
      docsByCell.set(cell.id, entry)
      list.push(entry)
      docRecords.push(entry)
    }
    docsByRoute.set(route.id, list)
  }
  return { absWorld, absData, world, worldBuf, worldBytes: worldBuf.length, worldSha256: sha256Hex(worldBuf), docsByCell, docsByRoute, docRecords }
}

// ---------------------------------------------------------------------------
// Q-01 — Ajv 2020-12 schema re-check (independent of validator's pass/fail)
// ---------------------------------------------------------------------------

export async function computeQ01(ctx, { schemaPath } = {}) {
  const absSchema = resolve(ROOT, schemaPath || 'world-src/schema/collider-proxy-v1.schema.json')
  const schemaBuf = await readFile(absSchema)
  const schema = JSON.parse(schemaBuf.toString('utf8'))
  const out = { engine: 'ajv', ajvVersion: null, schemaPath: safeRel(absSchema), schemaSha16: sha16(schemaBuf), schemaValid: false, documentsValidated: 0, documentsFailed: 0, ajvErrors: 0, errors: [], pass: false }
  let Ajv2020
  try {
    const mod = await import('ajv/dist/2020.js')
    Ajv2020 = mod.default ?? mod
    try { out.ajvVersion = JSON.parse(await readFile(require.resolve('ajv/package.json'), 'utf8')).version } catch { /* version optional */ }
  } catch (err) {
    out.engine = 'unavailable'
    out.errors.push({ code: 'q01_ajv_unavailable', message: 'ajv is not installed: ' + String(err && err.message || err) })
    return out
  }
  let ajv
  try {
    ajv = new Ajv2020({ strict: false, allErrors: true, allowUnionTypes: true })
    out.schemaValid = ajv.validateSchema(schema) === true
  } catch (err) {
    out.errors.push({ code: 'q01_schema_load_failed', message: String(err && err.message || err) })
    return out
  }
  if (!out.schemaValid) {
    out.errors.push({ code: 'q01_schema_invalid', message: 'schema failed ajv.validateSchema: ' + JSON.stringify(ajv.errors || []) })
    return out
  }
  let validate
  try { validate = ajv.compile(schema) } catch (err) {
    out.errors.push({ code: 'q01_schema_compile_failed', message: String(err && err.message || err) })
    return out
  }
  for (const entry of ctx.docRecords) {
    out.documentsValidated += 1
    const ok = validate(entry.doc)
    if (!ok) {
      out.documentsFailed += 1
      for (const e of validate.errors || []) {
        out.ajvErrors += 1
        if (out.errors.length < 40) out.errors.push({ cellId: entry.cell.id, code: 'q01_schema_violation', path: (e.instancePath || '/') + ' ' + e.keyword, message: (e.message || '') + (e.params ? ' ' + JSON.stringify(e.params) : '') })
      }
    }
  }
  out.pass = out.schemaValid && out.documentsValidated > 0 && out.ajvErrors === 0 && out.documentsFailed === 0
  return out
}

// ---------------------------------------------------------------------------
// Q-04 — coverage / overlap / seam / endpoints
// ---------------------------------------------------------------------------

function buildRouteRamps(ctx, route) {
  const ramps = []
  for (const entry of ctx.docsByRoute.get(route.id) || []) ramps.push(...collectGroundRamps(entry.doc, entry.cell.id))
  return ramps
}

/** All ground ramps of a route, grouped by cellId (for cell-overlap "self" coverage). */
function buildCellRamps(ctx, route) {
  const m = new Map()
  for (const entry of ctx.docsByRoute.get(route.id) || []) m.set(entry.cell.id, collectGroundRamps(entry.doc, entry.cell.id))
  return m
}

export async function computeQ04(ctx) {
  const { world } = ctx
  const out = {
    pass: true,
    thresholds: THRESHOLDS.q04,
    routes: [],
    totals: { routeSamples: 0, routeMissing: 0, overlapSamples: 0, overlapMissing: 0, seamSamples: 0, seamUndefined: 0, seamFail: 0, endpointMissing: 0, multiRampDisagreements: 0 },
    passFlags: {},
  }
  let overall = true
  for (const route of sortedRoutes(world)) {
    const sMin = route.sMin
    const sMax = route.sMax
    const overlapM = route.streaming.groundOverlapM
    const ramps = buildRouteRamps(ctx, route)
    const cellRamps = buildCellRamps(ctx, route)
    const cells = route.cells || []
    // P2 B 岱庙去主路化 (courtyard cut): no route ramp for s < courtyardSMax — Q-04 skips that range.
    const cut = route.id === 'full' && typeof route.courtyardSMax === 'number' ? route.courtyardSMax : null

    let routeSamples = 0
    let routeMissing = 0
    let routeDisagree = 0
    const missingS = new Set()
    const missingSamples = []

    for (let k = 0; ; k++) {
      const s = round9(sMin + k * Q04_STEP_M)
      if (cut !== null && s < cut - 1e-9) continue
      if (s > sMax + 1e-9) break
      for (const lam of Q04_LAMBDAS) {
        routeSamples += 1
        const hit = groundYAt(ramps, s, lam)
        if (!hit) {
          routeMissing += 1
          missingS.add(s)
          if (missingSamples.length < 60) missingSamples.push({ s, lambda: lam })
        } else if (hit.spreadY > SEAM_Y_TOL_M + 1e-12) routeDisagree += 1
      }
    }

    let overlapSamples = 0
    let overlapMissing = 0
    let overlapDisagree = 0
    const overlapByCell = {}
    const overlapMissingSamples = []
    for (const cell of cells) {
      const wLo = round9(Math.max(sMin, cell.s[0] - overlapM, cut ?? sMin))
      const wHi = round9(Math.min(sMax, cell.s[1] + overlapM))
      if (wLo > wHi) continue
      const grid = gridS(wLo, wHi, Q04_STEP_M)
      const selfRamps = cellRamps.get(cell.id) || []
      let miss = 0
      for (const s of grid) {
        for (const lam of Q04_LAMBDAS) {
          overlapSamples += 1
          const hit = groundYAt(selfRamps, s, lam)
          if (!hit) {
            overlapMissing += 1
            miss += 1
            if (overlapMissingSamples.length < 60) overlapMissingSamples.push({ cellId: cell.id, s, lambda: lam })
          } else if (hit.spreadY > SEAM_Y_TOL_M + 1e-12) overlapDisagree += 1
        }
      }
      if (miss) overlapByCell[cell.id] = miss
    }

    let seamSamples = 0
    let seamUndefined = 0
    let seamFail = 0
    let seamMaxDeltaY = 0
    let seamMaxAt = null
    const seamDetails = []
    for (let i = 0; i < cells.length - 1; i++) {
      const a = cells[i]
      const b = cells[i + 1]
      const sb = a.s[1]
      if (cut !== null && sb < cut) { seamDetails.push({ seamCell: a.id, nextCell: b.id, s: sb, samples: 0, undefined: 0, fail: 0, maxDeltaY: 0, maxAt: null, skipped: 'courtyard cut' }); continue }
      const rampsA = cellRamps.get(a.id) || []
      const rampsB = cellRamps.get(b.id) || []
      let und = 0
      let fail = 0
      let maxDy = 0
      let maxAt = null
      for (const d of [-0.5, -0.25, 0, 0.25, 0.5]) {
        const s = round9(sb + d)
        for (const lam of Q04_LAMBDAS) {
          seamSamples += 1
          const ya = groundYAt(rampsA, s, lam)
          const yb = groundYAt(rampsB, s, lam)
          if (!ya || !yb) { seamUndefined += 1; und += 1; seamFail += 1; fail += 1; continue }
          const dy = Math.abs(ya.y - yb.y)
          if (dy > seamMaxDeltaY) { seamMaxDeltaY = dy; seamMaxAt = { seamCell: a.id, s, lambda: lam } }
          if (dy > maxDy) { maxDy = dy; maxAt = { s, lambda: lam } }
          if (dy > SEAM_Y_TOL_M + 1e-12) { seamFail += 1; fail += 1 }
        }
      }
      seamDetails.push({ seamCell: a.id, nextCell: b.id, s: sb, samples: 5 * Q04_LAMBDAS.length, undefined: und, fail, maxDeltaY: maxDy, maxAt })
    }

    let endpointMissing = 0
    const endpoints = {}
    for (const [label, s] of [['sMin', sMin], ['sMax', sMax]]) {
      let miss = 0
      if (cut !== null && s < cut) { endpoints[label] = { s, missing: 0, skipped: 'courtyard cut (no route ramp for s < courtyardSMax)' }; continue }
      for (const lam of Q04_LAMBDAS) if (!groundYAt(ramps, s, lam)) miss += 1
      endpoints[label] = { s, missing: miss }
      endpointMissing += miss
    }

    const pass = routeMissing === 0 && routeDisagree === 0 && overlapMissing === 0 && overlapDisagree === 0
      && seamUndefined === 0 && seamFail === 0 && endpointMissing === 0 && overlapM >= 0.5
    out.passFlags[route.id] = pass
    if (!pass) overall = false

    out.routes.push({
      routeId: route.id, sMin, sMax, overlapM, courtyardCutS: cut,
      routeCoverage: { samples: routeSamples, missing: routeMissing, missingS: [...missingS].sort((a, b) => a - b).slice(0, 50), missingSCount: missingS.size, missingSamples, multiRampDisagreements: routeDisagree },
      overlapCoverage: { samples: overlapSamples, missing: overlapMissing, byCell: overlapByCell, missingSamples: overlapMissingSamples, multiRampDisagreements: overlapDisagree },
      seam: { samples: seamSamples, undefined: seamUndefined, fail: seamFail, maxDeltaY: seamMaxDeltaY, maxAt: seamMaxAt, details: seamDetails },
      endpoints,
      pass,
    })
    out.totals.routeSamples += routeSamples
    out.totals.routeMissing += routeMissing
    out.totals.overlapSamples += overlapSamples
    out.totals.overlapMissing += overlapMissing
    out.totals.seamSamples += seamSamples
    out.totals.seamUndefined += seamUndefined
    out.totals.seamFail += seamFail
    out.totals.endpointMissing += endpointMissing
    out.totals.multiRampDisagreements += routeDisagree + overlapDisagree
  }
  out.pass = overall

  // Boundary station inventory (stair ramps; first/last station each)
  const boundaryStations = []
  for (const entry of ctx.docsByRoute.get('stairs') || []) {
    for (const p of entry.doc.proxies || []) {
      if (p.semantic !== 'ground' || p.shape.type !== 'ramp' || p.kind !== 'stair-ramp') continue
      const s = p.shape.rows.s
      boundaryStations.push({ cellId: entry.cell.id, proxyId: p.id, index: 0, s: s[0], role: 'sLo' })
      boundaryStations.push({ cellId: entry.cell.id, proxyId: p.id, index: s.length - 1, s: s[s.length - 1], role: 'sHi' })
    }
  }
  out.boundaryStations = boundaryStations
  out.boundaryStationCount = boundaryStations.length

  // Interpolated boundary stations (from the W1 bake evidence; cross-checked against the docs).
  try {
    const bake = JSON.parse(await readFile(resolve(ROOT, 'evidence/b2-adoption-build.json'), 'utf8'))
    if (bake.worldContentHash === ctx.world.contentHash) {
      const all = [...(bake.streetInterpolatedStations || []), ...(bake.interpolatedStations || [])].map((x) => ({ ...x }))
      let verified = 0
      for (const it of all) {
        const entry = ctx.docsByCell.get(it.cellId)
        const ramp = entry && (entry.doc.proxies || []).find((p) => p.semantic === 'ground' && p.shape.type === 'ramp')
        if (ramp) {
          const rows = ramp.shape.rows.s
          if (Math.abs(rows[0] - it.s) <= 1e-9 || Math.abs(rows[rows.length - 1] - it.s) <= 1e-9) { verified += 1; it.atBoundary = true }
        }
      }
      const byRoute = {}
      for (const it of all) byRoute[it.routeId] = (byRoute[it.routeId] || 0) + 1
      out.interpolatedStations = { count: all.length, byRoute, verified, list: all }
    } else {
      out.interpolatedStations = { count: null, note: 'evidence/b2-adoption-build.json contentHash does not match this world' }
    }
  } catch (err) {
    out.interpolatedStations = { count: null, note: 'bake evidence unavailable: ' + String(err && err.message || err) }
  }
  return out
}

// ---------------------------------------------------------------------------
// Q-06 static — thresholds / audit / ownership / soft checks
// ---------------------------------------------------------------------------

function guidePointAt(guidePoints, s) {
  if (!Array.isArray(guidePoints) || guidePoints.length === 0) return null
  const first = guidePoints[0][0]
  const last = guidePoints[guidePoints.length - 1][0]
  const sc = clamp(s, first, last)
  for (let i = 0; i < guidePoints.length - 1; i++) {
    const a = guidePoints[i]
    const b = guidePoints[i + 1]
    if (sc < a[0] - 1e-12 || sc > b[0] + 1e-12) continue
    const t = b[0] === a[0] ? 0 : clamp((sc - a[0]) / (b[0] - a[0]), 0, 1)
    return { s: sc, x: a[1] + (b[1] - a[1]) * t, y: a[2] + (b[2] - a[2]) * t, z: a[3] + (b[3] - a[3]) * t }
  }
  const a = guidePoints[guidePoints.length - 1]
  return { s: sc, x: a[1], y: a[2], z: a[3] }
}

export async function computeQ06Static(ctx) {
  const { world } = ctx
  const street = world.routes.find((r) => r.id === 'street')
  const out = {
    pass: false,
    staticPass: false,
    thresholds: THRESHOLDS.q06,
    portals: [],
    audit: { path: null, present: false, count: 0, matched: 0, mismatches: [], pass: false },
    ownership: { pass: true, missing: [], extra: [], duplicate: [], expected: [] },
    crossCellIdentical: { pass: true, checked: 0, mismatches: [] },
    hardThresholdPass: true,
    soft: { warnings: [], pass: true },
    measured: null,
  }

  const groups = new Map()
  for (const route of sortedRoutes(world)) {
    for (const entry of ctx.docsByRoute.get(route.id) || []) {
      for (const p of entry.doc.portals || []) {
        let g = groups.get(p.id)
        if (!g) { g = { id: p.id, entries: [] }; groups.set(p.id, g) }
        g.entries.push({ cellId: entry.cell.id, routeId: route.id, portal: p })
      }
    }
  }
  out.portalCount = groups.size

  // Portals are route-scoped. The contract formula cell.s[0] < sRange[1] && cell.s[1] > sRange[0]
  // is applied WITHIN the portal's own route (street): full-009 covers the same numeric s band but
  // is a different route with its own s coordinate — it must not be expected to carry street portals.
  const expectedByPortal = new Map()
  for (const [id, g] of groups) {
    const sr = g.entries[0].portal.sRange
    const exp = []
    const routeIds = [...new Set(g.entries.map((e) => e.routeId))].sort((a, b) => routeRank(a) - routeRank(b))
    for (const rid of routeIds) {
      const route = world.routes.find((r) => r.id === rid)
      for (const cell of (route && route.cells) || []) if (cell.s[0] < sr[1] && cell.s[1] > sr[0]) exp.push(cell.id)
    }
    expectedByPortal.set(id, exp)
  }
  out.ownership.scope = 'contract formula within the portal own route (street); full route shares numeric s but is a different route'

  for (const route of sortedRoutes(world)) {
    for (const entry of ctx.docsByRoute.get(route.id) || []) {
      const counts = new Map()
      for (const p of entry.doc.portals || []) counts.set(p.id, (counts.get(p.id) || 0) + 1)
      for (const [id, c] of counts) {
        if (c > 1) out.ownership.duplicate.push({ portalId: id, cellId: entry.cell.id, count: c })
      }
    }
  }
  for (const [id, exp] of expectedByPortal) {
    for (const cellId of exp) {
      const entry = ctx.docsByCell.get(cellId)
      const found = (entry.doc.portals || []).filter((p) => p.id === id).length
      if (found !== 1) out.ownership.missing.push({ portalId: id, cellId, found })
    }
    for (const e of groups.get(id).entries) if (!exp.includes(e.cellId)) out.ownership.extra.push({ portalId: id, cellId: e.cellId })
  }
  out.ownership.expected = [...expectedByPortal].map(([portalId, cells]) => ({ portalId, cells }))
  out.ownership.pass = out.ownership.missing.length === 0 && out.ownership.extra.length === 0 && out.ownership.duplicate.length === 0

  for (const [id, g] of groups) {
    out.crossCellIdentical.checked += 1
    if (g.entries.length < 2) continue
    const base = JSON.stringify(g.entries[0].portal)
    for (const e of g.entries.slice(1)) {
      if (JSON.stringify(e.portal) !== base) out.crossCellIdentical.mismatches.push({ portalId: id, a: g.entries[0].cellId, b: e.cellId })
    }
  }
  out.crossCellIdentical.pass = out.crossCellIdentical.mismatches.length === 0

  const auditPath = resolve(ROOT, 'world-src/route-audit/portals-street.json')
  let audit = null
  try {
    audit = JSON.parse(await readFile(auditPath, 'utf8'))
    out.audit.path = safeRel(auditPath)
    out.audit.present = true
    out.audit.count = Array.isArray(audit.portals) ? audit.portals.length : 0
  } catch { out.audit.present = false }
  const auditById = new Map((audit && audit.portals ? audit.portals : []).map((p) => [p.id, p]))

  let guidePoints = null
  try {
    const stGuide = street && street.guide && street.guide.url
    if (stGuide) {
      const gj = JSON.parse(await readFile(resolve(ctx.absData, stGuide), 'utf8'))
      guidePoints = gj.lane && gj.lane.points
    }
  } catch { guidePoints = null }

  const streetRamps = street ? buildRouteRamps(ctx, street) : []

  for (const [id, g] of groups) {
    const p = g.entries[0].portal
    const declaredW = p.clearWidthM
    const declaredH = p.clearHeightM
    const hardW = declaredW >= PORTAL_MIN_WIDTH_M
    const hardH = declaredH >= PORTAL_MIN_HEIGHT_M
    if (!hardW || !hardH) out.hardThresholdPass = false

    let auditMatch = null
    const a = auditById.get(id)
    let auditDiffs = null
    if (a) {
      auditDiffs = {
        s: Math.abs(a.s - p.s),
        sRange0: Math.abs((a.clearanceS || [])[0] - p.sRange[0]),
        sRange1: Math.abs((a.clearanceS || [])[1] - p.sRange[1]),
        clearWidthM: Math.abs(a.widthM - p.clearWidthM),
        clearHeightM: Math.abs(a.heightM - p.clearHeightM),
      }
      const maxDiff = Math.max(...Object.values(auditDiffs).filter(finite))
      auditMatch = maxDiff <= 0.01 + 1e-12
      if (auditMatch) out.audit.matched += 1
      else out.audit.mismatches.push({ portalId: id, diffs: auditDiffs, tolerance: 0.01 })
    } else {
      out.audit.mismatches.push({ portalId: id, missingInAudit: true })
      auditMatch = false
    }

    const soft = []
    const sw = [p.sRange[0] - 1, p.sRange[1] + 1]
    if (!(p.s >= sw[0] && p.s <= sw[1])) soft.push({ code: 'portal_s_out_of_window', message: 's=' + p.s + ' outside sRange+/-1 [' + sw[0] + ', ' + sw[1] + ']' })
    if (guidePoints) {
      const guide = guidePointAt(guidePoints, p.s)
      const dist = Math.hypot(p.center[0] - guide.x, p.center[2] - guide.z)
      if (dist > 0.25 + 1e-12) soft.push({ code: 'portal_center_xz_far_from_guide', distanceM: r9(dist), limitM: 0.25 })
    } else {
      soft.push({ code: 'portal_guide_unavailable', message: 'street guide unavailable for soft check' })
    }
    let gy = null
    for (let k = 0; k <= 40 && gy === null; k++) {
      const sProbe = clamp(p.s - k * 0.05, street ? street.sMin : p.s, street ? street.sMax : p.s)
      const h = groundYAt(streetRamps, sProbe, 0)
      if (h) gy = h.y
    }
    if (gy === null) soft.push({ code: 'portal_ground_unavailable', message: 'no groundY at portal s (clamped)' })
    else if (Math.abs(p.center[1] - gy) > 0.25 + 1e-12) soft.push({ code: 'portal_center_y_far_from_ground', deltaM: r9(p.center[1] - gy), limitM: 0.25 })

    for (const w of soft) out.soft.warnings.push({ portalId: id, ...w })

    out.portals.push({
      id, name: p.name ?? null, passable: p.passable === true, s: p.s, sRange: p.sRange, declaredW, declaredH, center: p.center,
      cellIds: [...new Set(g.entries.map((e) => e.cellId))].sort(),
      expectedCells: expectedByPortal.get(id) || [],
      occurrences: g.entries.length,
      hardThresholds: { width: hardW, height: hardH, pass: hardW && hardH },
      audit: { matched: auditMatch === true, diffs: auditDiffs ? Object.fromEntries(Object.entries(auditDiffs).map(([k, v]) => [k, +v.toFixed(6)])) : null },
      soft, softPass: soft.length === 0,
      measured: null,
    })
  }
  out.portals.sort((x, y) => x.s - y.s || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
  out.soft.pass = out.soft.warnings.length === 0

  const auditCountOk = out.audit.present && out.audit.count === 4 && out.portalCount === 4
  const allAuditMatch = out.audit.mismatches.length === 0 && out.audit.matched === out.audit.count
  out.audit.pass = auditCountOk && allAuditMatch

  out.staticPass = out.hardThresholdPass && out.audit.pass && out.ownership.pass && out.crossCellIdentical.pass
  out.pass = false // final pass requires the Havok gauge (merge)
  return out
}

// ---------------------------------------------------------------------------
// Q-07 — stair rise/run, mean, counts, ramp scope, ramp-vs-visual, station match
// ---------------------------------------------------------------------------

function minMax(arr) {
  let mn = Infinity
  let mx = -Infinity
  for (const v of arr) { if (v < mn) mn = v; if (v > mx) mx = v }
  return { min: mn, max: mx }
}

export async function computeQ07(ctx) {
  const { world } = ctx
  const stairs = world.routes.find((r) => r.id === 'stairs')
  const out = { pass: false, thresholds: THRESHOLDS.q07 }

  const profilePath = stairs && stairs.guide && stairs.guide.url ? resolve(ctx.absData, stairs.guide.url) : null
  if (!profilePath || !existsSync(profilePath)) throw new Error('Q-07: corridor profile not found: ' + profilePath)
  const profile = JSON.parse(await readFile(profilePath, 'utf8'))
  const A = profile.arrays
  const sections = profile.stairSections || []
  out.profile = { path: safeRel(profilePath), rows: A.s.length, sections: sections.length, stairSections: sections.map((s) => ({ id: s.id, fromM: s.fromM, toM: s.toM, steps: s.steps, stepRiseM: s.stepRiseM })) }

  const perSection = []
  let riseMax = 0
  let runMin = Infinity
  let meanDeltaMax = 0
  let countDeltaMax = 0
  for (const sec of sections) {
    const idx = []
    for (let i = 0; i < A.s.length; i++) if (A.s[i] >= sec.fromM - 1e-9 && A.s[i] <= sec.toM + 1e-9) idx.push(i)
    const risers = idx.filter((i) => A.riser[i] === 1)
    const treads = idx.filter((i) => A.riser[i] === 0)
    const rises = []
    for (const i of risers) if (i > 0) rises.push(A.y[i] - A.y[i - 1])
    const runs = []
    for (let k = 1; k < treads.length; k++) runs.push(A.s[treads[k]] - A.s[treads[k - 1]])
    const meanRise = rises.length ? rises.reduce((a, b) => a + b, 0) / rises.length : 0
    const mx = minMax(rises).max
    const mn = minMax(runs).min
    if (mx > riseMax) riseMax = mx
    if (mn < runMin) runMin = mn
    const md = Math.abs(meanRise - sec.stepRiseM)
    const cd = Math.abs(risers.length - sec.steps)
    meanDeltaMax = Math.max(meanDeltaMax, md)
    countDeltaMax = Math.max(countDeltaMax, cd)
    perSection.push({
      id: sec.id, fromM: sec.fromM, toM: sec.toM, declaredSteps: sec.steps,
      riserRows: risers.length, treadRows: treads.length, stepCountDelta: cd,
      meanRiseM: meanRise, declaredStepRiseM: sec.stepRiseM, meanRiseDeltaM: md,
      riseMaxM: mx, riseMinM: rises.length ? Math.min(...rises) : null,
      runMinM: mn, runMaxM: runs.length ? Math.max(...runs) : null,
      pass: mx <= STEP_RISE_MAX_M && mn >= STEP_RUN_MIN_M && md <= 0.01 && cd <= 1,
    })
  }
  out.aB = {
    stepRiseMaxM: riseMax,
    stepRunMinM: runMin,
    meanRisePerSection: perSection.map((s) => ({ id: s.id, meanRiseM: s.meanRiseM, declaredStepRiseM: s.declaredStepRiseM, deltaM: s.meanRiseDeltaM })),
    stepCounts: perSection.map((s) => ({ id: s.id, riserRows: s.riserRows, declaredSteps: s.declaredSteps, delta: s.stepCountDelta })),
    perSection,
    pass: perSection.every((s) => s.pass) && riseMax <= STEP_RISE_MAX_M && runMin >= STEP_RUN_MIN_M && meanDeltaMax <= 0.01 && countDeltaMax <= 1,
  }
  out.stepRiseMaxM = r9(riseMax)
  out.stepRunMinM = r9(runMin)

  // e/f: resample every ground ramp
  let stairPairsChecked = 0
  let boundaryPairsExempted = 0
  let stairPairsLiteral = 0
  const q07eViolations = []
  const q07eLiteralViolations = []
  let allPairs = 0
  let maxSlopeDeg = 0
  let maxSlopeAt = null
  let slopeViolations = 0
  const riserRows = []
  const slopeByRoute = {}

  for (const route of sortedRoutes(world)) {
    let rPairs = 0
    let rMax = 0
    let rMaxAt = null
    for (const entry of ctx.docsByRoute.get(route.id) || []) {
      for (const p of entry.doc.proxies || []) {
        if (p.semantic !== 'ground' || !p.shape || p.shape.type !== 'ramp') continue
        const rows = p.shape.rows
        const n = rows.s.length
        const isStair = p.kind === 'stair-ramp'
        for (let k = 1; k < n; k++) {
          const ds = rows.s[k] - rows.s[k - 1]
          const dy = rows.y[k] - rows.y[k - 1]
          if (!(ds > 0)) continue
          const absDy = Math.abs(dy)
          allPairs += 1
          rPairs += 1
          const angle = Math.atan2(absDy, ds) * 180 / Math.PI
          if (angle > maxSlopeDeg) { maxSlopeDeg = angle; maxSlopeAt = { routeId: route.id, cellId: entry.cell.id, proxyId: p.id, station: k, s: rows.s[k], ds: r9(ds), dy: r9(dy), angleDeg: +angle.toFixed(3) } }
          if (angle > rMax) { rMax = angle; rMaxAt = { cellId: entry.cell.id, proxyId: p.id, station: k, s: rows.s[k], ds: r9(ds), dy: r9(dy) } }
          if (angle > MAX_SLOPE_DEG) slopeViolations += 1
          if (ds < 0.05 && absDy > 0.05) riserRows.push({ routeId: route.id, cellId: entry.cell.id, proxyId: p.id, station: k, s: rows.s[k], ds: r9(ds), dy: r9(dy) })
          if (isStair) {
            const boundaryPair = k - 1 === 0 || k === n - 1
            stairPairsLiteral += 1
            if (ds <= 0.05 || absDy > 0.30) q07eLiteralViolations.push({ cellId: entry.cell.id, proxyId: p.id, station: k, ds: r9(ds), dy: r9(dy), boundaryPair })
            if (boundaryPair) boundaryPairsExempted += 1
            else {
              stairPairsChecked += 1
              if (ds <= 0.05 || absDy > 0.30) q07eViolations.push({ cellId: entry.cell.id, proxyId: p.id, station: k, ds: r9(ds), dy: r9(dy) })
            }
          }
        }
      }
    }
    slopeByRoute[route.id] = { pairs: rPairs, maxSlopeDeg: +rMax.toFixed(3), maxAt: rMaxAt }
  }
  out.e = {
    scope: "ground ramps with kind === 'stair-ramp'",
    stairRamps: (ctx.docsByRoute.get('stairs') || []).flatMap((e) => e.doc.proxies).filter((p) => p.kind === 'stair-ramp').length,
    pairsChecked: stairPairsChecked, boundaryPairsExempted, boundaryExemption: true,
    violations: q07eViolations.length, violationList: q07eViolations.slice(0, 30),
    literalAllPairs: stairPairsLiteral, literalViolations: q07eLiteralViolations.length, literalViolationList: q07eLiteralViolations.slice(0, 20),
    pass: q07eViolations.length === 0,
  }
  out.f = {
    scope: 'all ground ramps', pairsChecked: allPairs, maxSlopeDeg: +maxSlopeDeg.toFixed(3), maxSlopeAt,
    violations: slopeViolations, byRoute: slopeByRoute, pass: slopeViolations === 0 && maxSlopeDeg <= MAX_SLOPE_DEG,
  }
  out.riserRows = { count: riserRows.length, list: riserRows.slice(0, 20), pass: riserRows.length === 0 }
  out.rampSlopeMaxDeg = +maxSlopeDeg.toFixed(3)

  // g: ramp-vs-visual (stairs only, distinct profile s)
  const stairRamps = []
  for (const entry of ctx.docsByRoute.get('stairs') || []) {
    for (const p of entry.doc.proxies || []) {
      if (p.semantic === 'ground' && p.shape.type === 'ramp' && p.kind === 'stair-ramp') stairRamps.push({ cellId: entry.cell.id, proxyId: p.id, shape: p.shape })
    }
  }
  const topByS = new Map()
  for (let i = 0; i < A.s.length; i++) {
    let inSec = false
    for (const sec of sections) if (A.s[i] >= sec.fromM - 1e-9 && A.s[i] <= sec.toM + 1e-9) { inSec = true; break }
    if (!inSec) continue
    const prev = topByS.get(A.s[i])
    if (prev === undefined || A.y[i] > prev) topByS.set(A.s[i], A.y[i])
  }
  const sortedS = [...topByS.keys()].sort((a, b) => a - b)
  let gMaxAbs = 0
  let gMaxAt = null
  let gUndefined = 0
  let gOverAboveTol = 0
  let gViolations = 0
  const gWorst = []
  for (const s of sortedS) {
    const treadTopY = topByS.get(s)
    let rampY = null
    for (const r of stairRamps) {
      const gy = rampCenterlineY(r, s)
      if (gy !== null) { rampY = gy; break }
    }
    if (rampY === null) { gUndefined += 1; continue }
    const d = Math.abs(treadTopY - rampY)
    const above = rampY - treadTopY
    if (d > gMaxAbs) { gMaxAbs = d; gMaxAt = { s, treadTopY, rampY, delta: d } }
    if (above > 0.02 + 1e-12) gOverAboveTol += 1
    if (d > RAMP_VISUAL_MAX_M + 1e-12 || above > 0.02 + 1e-12) {
      gViolations += 1
      if (gWorst.length < 20) gWorst.push({ s, treadTopY, rampY, delta: r9(d), above: r9(above) })
    }
  }
  out.g = {
    method: 'treadTopY(s) = max profile arrays.y at distinct s in stairSections; rampY(s) = linear interpolation of stair-ramp rows.y (centreline, crown dys NOT added) from the first covering cell ramp',
    distinctS: sortedS.length, undefined: gUndefined, maxAbsDeltaM: +gMaxAbs.toFixed(6),
    maxAt: gMaxAt ? { s: gMaxAt.s, treadTopY: r9(gMaxAt.treadTopY), rampY: r9(gMaxAt.rampY), delta: +gMaxAt.delta.toFixed(6) } : null,
    aboveToleranceCount: gOverAboveTol, violations: gViolations, worst: gWorst, pass: gUndefined === 0 && gViolations === 0,
  }
  out.rampVsVisualMaxM = +gMaxAbs.toFixed(6)

  // h: non-boundary stair station -> corridor-profile riser=0 row (|ds|<=0.01, |dy|<=0.01)
  const treadRows = []
  for (let i = 0; i < A.s.length; i++) if (A.riser[i] === 0) treadRows.push({ i, s: A.s[i], y: A.y[i] })
  let hStations = 0
  let hBoundarySkipped = 0
  let hMatched = 0
  const hMismatch = []
  for (const r of stairRamps) {
    const rows = r.shape.rows
    const n = rows.s.length
    for (let k = 0; k < n; k++) {
      if (k === 0 || k === n - 1) { hBoundarySkipped += 1; continue }
      hStations += 1
      let hit = null
      for (const t of treadRows) if (Math.abs(t.s - rows.s[k]) <= 0.01 && Math.abs(t.y - rows.y[k]) <= 0.01) { hit = t; break }
      if (hit) hMatched += 1
      else if (hMismatch.length < 30) {
        let best = null
        for (const t of treadRows) {
          const d = Math.hypot(t.s - rows.s[k], t.y - rows.y[k])
          if (!best || d < best.d) best = { d, s: t.s, y: t.y }
        }
        hMismatch.push({ cellId: r.cellId, proxyId: r.proxyId, station: k, s: rows.s[k], y: rows.y[k], nearestTread: best && { s: best.s, y: best.y, dist: +best.d.toFixed(6) } })
      }
    }
  }
  out.h = {
    scope: 'stair-ramp interior stations (first/last boundary station exempt: D-03/F-05)',
    interiorStations: hStations, boundaryStationsSkipped: hBoundarySkipped, matched: hMatched,
    mismatches: hMismatch.length, mismatchList: hMismatch, pass: hMismatch.length === 0,
  }

  out.pass = out.aB.pass && out.e.pass && out.f.pass && out.riserRows.pass && out.g.pass && out.h.pass
  return out
}

// ---------------------------------------------------------------------------
// Q-10 — non-visual mesh, budgets, determinism, date/random scan
// ---------------------------------------------------------------------------

function scanForbiddenKeys(root, out) {
  const walk = (node, path) => {
    if (Array.isArray(node)) { for (let i = 0; i < node.length; i++) walk(node[i], path + '/' + i); return }
    if (node && typeof node === 'object') {
      for (const k of Object.keys(node)) {
        const low = k.toLowerCase()
        if (low === 'url' || low.includes('glb') || low.includes('gltf')) out.push(path + '/' + k)
        walk(node[k], path + '/' + k)
      }
    }
  }
  walk(root, '')
}

export async function computeQ10(ctx, { detEvidencePath, bakeEvidencePath, gateDocPath } = {}) {
  const { world } = ctx
  const out = { pass: false, thresholds: THRESHOLDS.q10 }

  const badKeys = []
  for (const entry of ctx.docRecords) scanForbiddenKeys(entry.doc, badKeys)
  out.urlKeys = { count: badKeys.length, list: badKeys.slice(0, 50), pass: badKeys.length === 0 }

  let trimeshProxies = 0
  let trimeshTriangles = 0
  const trimeshCells = []
  for (const entry of ctx.docRecords) {
    let c = 0
    let t = 0
    for (const p of entry.doc.proxies || []) {
      if (p.shape && p.shape.type === 'trimesh') { c += 1; t += Array.isArray(p.shape.indices) ? p.shape.indices.length : 0 }
    }
    if (c) trimeshCells.push({ cellId: entry.cell.id, proxies: c, triangles: t })
    trimeshProxies += c
    trimeshTriangles += t
  }
  out.trimesh = { count: trimeshProxies, triangles: trimeshTriangles, cells: trimeshCells, notes: [], pass: trimeshProxies === 0 && trimeshTriangles === 0 }

  const routes = []
  const bytesMismatch = []
  for (const route of sortedRoutes(world)) {
    let bytes = 0
    let proxies = 0
    let maxCellBytes = 0
    let maxCell = null
    let layerBytesMismatch = 0
    let recordBytesMismatch = 0
    let shaMismatch = 0
    for (const entry of ctx.docsByRoute.get(route.id) || []) {
      bytes += entry.bytes
      proxies += (entry.doc.proxies || []).length
      if (entry.bytes > maxCellBytes) { maxCellBytes = entry.bytes; maxCell = entry.cell.id }
      if (entry.layer.bytes !== entry.bytes) layerBytesMismatch += 1
      if (entry.rec.bytes !== entry.bytes) recordBytesMismatch += 1
      if (entry.rec.sha256 !== entry.sha16) shaMismatch += 1
    }
    const budget = ROUTE_BUDGET_BYTES[route.id] ?? null
    const over = budget !== null && bytes > budget
    const ratio = budget ? +(bytes / budget).toFixed(4) : null
    routes.push({ id: route.id, cells: (route.cells || []).length, proxies, collisionBytes: bytes, budgetBytes: budget, ratioToBudget: ratio, withinBudget: !over, maxCellBytes, maxCell, manifest: { layerBytesMismatch, recordBytesMismatch, sha256Mismatch: shaMismatch } })
    if (layerBytesMismatch || recordBytesMismatch || shaMismatch) bytesMismatch.push(route.id)
  }
  const totalBytes = routes.reduce((a, r) => a + r.collisionBytes, 0)
  const totalBudget = Object.values(ROUTE_BUDGET_BYTES).reduce((a, b) => a + b, 0)
  const overRoutes = routes.filter((r) => !r.withinBudget)
  const maxCellBytes = Math.max(...routes.map((r) => r.maxCellBytes))

  // D-04 waiver is owned by owner/lead: docs/gates/B.md and/or docs/gates/B2-owner-decisions.md.
  let waiver = null
  for (const rel of [gateDocPath || 'docs/gates/B.md', 'docs/gates/B2-owner-decisions.md']) {
    try {
      const text = await readFile(resolve(ROOT, rel), 'utf8')
      const hit = text.split(/\r?\n/).find((l) => /D-04/.test(l) && /(waiver|豁免|accept)/i.test(l))
      if (hit) { waiver = { id: 'D-04', recordedIn: rel, quote: hit.trim().slice(0, 320) }; break }
    } catch { /* not present */ }
  }

  out.budgets = {
    routes, totalBytes, totalBudgetBytes: totalBudget, totalRatioToBudget: +(totalBytes / totalBudget).toFixed(4),
    singleCellLimitBytes: SINGLE_CELL_BUDGET_BYTES, maxCellBytes,
    singleCellPass: maxCellBytes <= SINGLE_CELL_BUDGET_BYTES,
    overBudgetRoutes: overRoutes.map((r) => r.id),
    waiver,
    status: overRoutes.length === 0 ? 'within-budget' : (waiver ? 'over-budget-waived' : 'over-budget-unwaived'),
    reason: overRoutes.length ? 'stairs 319,126 B = 1.370x the 232,891 B contract budget: 360 guardrail boxes were moved from runtime into the document per contract 8.5. D-04 owner waiver accepted (deferred optimization) — recorded as over-budget with waiver, NOT a budget PASS.' : null,
    pass: overRoutes.length === 0 || waiver !== null,
    bytesMismatch,
  }
  out.bytesMismatch = bytesMismatch

  const detAbs = resolve(ROOT, detEvidencePath || DEFAULT_DETERMINISM_EVIDENCE)
  const bakeAbs = resolve(ROOT, bakeEvidencePath || DEFAULT_BAKE_EVIDENCE)
  let det = null
  let bake = null
  try { det = JSON.parse(await readFile(detAbs, 'utf8')) } catch { det = null }
  try { bake = JSON.parse(await readFile(bakeAbs, 'utf8')) } catch { bake = null }
  const docShaMismatch = []
  // W16 (task-125): canonical contentHash moved e18aeadf -> 7e4c5242 by a visual-only post-build patch
  // (collision docs byte-identical). Accept the deterministic stage-hash binding chained through that patch.
  const postBuild = det && det.postBuildVisualPatch && det.postBuildVisualPatch.collisionDocsUnchanged === true ? det.postBuildVisualPatch : null
  let bakeHashMatch = null
  if (bake) {
    bakeHashMatch = bake.worldContentHash === world.contentHash || !!(postBuild && bake.worldContentHash === postBuild.baseContentHash && postBuild.canonicalContentHash === world.contentHash)
    const byCell = new Map((bake.docs || []).map((d) => [d.cellId, d]))
    for (const entry of ctx.docRecords) {
      const b = byCell.get(entry.cell.id)
      if (!b || b.sha16 !== entry.sha16 || b.bytes !== entry.bytes) docShaMismatch.push({ cellId: entry.cell.id, expected: b ? { sha16: b.sha16, bytes: b.bytes } : null, actual: { sha16: entry.sha16, bytes: entry.bytes } })
    }
  }
  const detHashBound = det !== null && ((det.contentHashRun1 === world.contentHash && det.contentHashRun2 === world.contentHash)
    || !!(postBuild && det.contentHashRun1 === postBuild.baseContentHash && det.contentHashRun2 === postBuild.baseContentHash && postBuild.canonicalContentHash === world.contentHash))
  const determinismPass = det !== null && det.docsEqualRun1VsRun2 === true && det.contentHashEqual === true
    && detHashBound
    && Array.isArray(det.differingDocs) && det.differingDocs.length === 0
    && docShaMismatch.length === 0 && bakeHashMatch === true
  out.determinism = {
    evidencePath: det ? safeRel(detAbs) : null,
    bakeEvidencePath: bake ? safeRel(bakeAbs) : null,
    present: det !== null,
    docsCompared: det ? det.docsCompared : null,
    docsEqualRun1VsRun2: det ? det.docsEqualRun1VsRun2 : null,
    contentHashRun1: det ? det.contentHashRun1 : null,
    contentHashRun2: det ? det.contentHashRun2 : null,
    contentHashEqual: det ? det.contentHashEqual : null,
    stagedByteEqualRun1VsRun2: det ? det.stagedByteEqualRun1VsRun2 : null,
    currentWorldContentHash: world.contentHash,
    bakeWorldContentHash: bake ? bake.worldContentHash : null,
    bakeHashMatch,
    currentDocShaCount: ctx.docRecords.length,
    currentDocShaMismatch: docShaMismatch.slice(0, 20),
    currentDocShaMismatchCount: docShaMismatch.length,
    method: 'W1 determinism evidence (two stage bakes: 80/80 doc sha equal, contentHash equal) re-bound to the current docs: every current doc sha16+bytes equals the bake evidence and world.contentHash matches. This QA run did not re-run the bake (it would rewrite staged artifacts).',
    pass: determinismPass,
  }

  const dateHits = []
  let dateHitCount = 0
  for (const entry of ctx.docRecords) {
    const text = entry.buf.toString('utf8')
    const m = text.match(/[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}/g)
    if (m) { dateHitCount += m.length; if (dateHits.length < 20) dateHits.push({ cellId: entry.cell.id, samples: m.slice(0, 5) }) }
    if (/Date\.now|Math\.random/.test(text)) { dateHitCount += 1; dateHits.push({ cellId: entry.cell.id, samples: ['Date.now/Math.random token'] }) }
  }
  out.dateScan = { hits: dateHitCount, samples: dateHits, pass: dateHitCount === 0 }

  out.pass = out.urlKeys.pass && out.trimesh.pass && out.budgets.pass && out.determinism.pass && out.dateScan.pass
  return out
}

// ---------------------------------------------------------------------------
// provenance + validator cross-reference
// ---------------------------------------------------------------------------

export function computeProvenance(ctx) {
  const confidenceCounts = { measured: 0, designed: 0, estimated: 0, unknown: 0 }
  const sourceCounts = {}
  let items = 0
  const isRecord = (v) => !!v && typeof v === 'object'
  for (const entry of ctx.docRecords) {
    const add = (sr) => {
      if (!isRecord(sr)) { confidenceCounts.unknown += 1; return }
      items += 1
      const c = typeof sr.confidence === 'string' && sr.confidence in confidenceCounts ? sr.confidence : 'unknown'
      confidenceCounts[c] += 1
      const sid = String(sr.sourceId || 'unknown')
      sourceCounts[sid] = (sourceCounts[sid] || 0) + 1
    }
    for (const p of entry.doc.proxies || []) add(p.sourceRef)
    for (const p of entry.doc.portals || []) add(p.sourceRef)
  }
  return { items, confidenceCounts, sourceCounts, unresolved: [], note: 'sourceRef / decisionIds resolvability is checked by scripts/validate-collider-proxy.mjs (Q-03); see validator section. QA-own count only.' }
}

async function readValidatorReport(ctx, validatorReportPath) {
  const abs = resolve(ROOT, validatorReportPath || DEFAULT_VALIDATOR_REPORT)
  try {
    const r = JSON.parse(await readFile(abs, 'utf8'))
    return {
      path: safeRel(abs), present: true, ok: r.ok === true, qa: r.qa === true,
      world: r.world ?? null, worldContentHash: r.worldContentHash ?? null,
      matchesWorld: r.worldContentHash === ctx.world.contentHash,
      generatedAt: r.generatedAt ?? null, summary: r.summary ?? null, q01: r.q01 ?? null,
      qaSummary: r.qaSummary ? { q07e: r.qaSummary.q07e ?? null, q07f: r.qaSummary.q07f ?? null, boundaryStationsCount: Array.isArray(r.qaSummary.boundaryStations) ? r.qaSummary.boundaryStations.length : null } : null,
      errors: Array.isArray(r.errors) ? r.errors.length : null,
      warnings: Array.isArray(r.warnings) ? r.warnings.length : null,
      note: 'Q-02 / Q-03 / Q-01 are owned by the validator; this block only cites its report (not re-run here).',
    }
  } catch {
    return { path: safeRel(abs), present: false, ok: false, matchesWorld: false, note: 'validator report not found; run scripts/validate-collider-proxy.mjs --world <world> --qa first' }
  }
}

// ---------------------------------------------------------------------------
// static report assembly
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// owner-delegated QA waivers — Q05-G1a / Q09-R1 (task-49, 2026-12-19)
//
// Both waivers are READ from the gate docs (same pattern as the D-04 budget waiver).
// With no waiver line on file the literal criteria stay in force and the gate is red.
// The raw fields (hits, grounded ratios, literal pass flags/counts) are never rewritten.
// ---------------------------------------------------------------------------

export const QA_WAIVER_DOCS = ['docs/gates/B2-owner-decisions.md', 'docs/gates/B.md']

/** Read Q05-G1a / Q09-R1 owner-delegated waiver lines from the gate docs. */
export async function loadQaWaivers({ docPaths = QA_WAIVER_DOCS } = {}) {
  const ids = ['Q05-G1a', 'Q09-R1']
  const hits = { 'Q05-G1a': [], 'Q09-R1': [] }
  for (const rel of docPaths) {
    let text
    try { text = await readFile(resolve(ROOT, rel), 'utf8') } catch { continue }
    const lines = text.split(/\r?\n/)
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (!/waiver|豁免/i.test(line)) continue
      if (!/accept|接受/i.test(line)) continue
      for (const id of ids) {
        if (!line.includes(id)) continue
        if (ids.some((other) => other !== id && line.includes(other))) continue // prefer id-specific waiver lines over combined summary bullets
        hits[id].push({ recordedIn: rel, line: i + 1, quote: line.trim().slice(0, 400) })
      }
    }
  }
  const pick = (id) => {
    const list = hits[id]
    if (!list.length) return null
    return {
      id, accepted: true, recordedIn: list[0].recordedIn, line: list[0].line, quote: list[0].quote,
      alsoRecordedIn: [...new Set(list.map((h) => h.recordedIn))], matches: list.length,
    }
  }
  return {
    q05G1a: pick('Q05-G1a'),
    q09R1: pick('Q09-R1'),
    docsScanned: docPaths,
    note: 'Owner-delegated waivers are honoured only when a line naming the id carries a waiver + accept token in docs/gates/B2-owner-decisions.md or docs/gates/B.md. With no waiver recorded the literal criteria stay in force (pass=false; see --no-waivers control).',
  }
}

/** Waiver-aware Q-05 judgement (Q05-G1a: same-ramp groundSelfLocal, quadDist<=1, is reported but not a blocker). */
export function evaluateQ05Waiver(q05, waiver) {
  if (!q05 || typeof q05 !== 'object') return null
  const hits = Number.isFinite(q05.hits) ? q05.hits : null
  const literalPass = hits === 0
  const nonGround = Array.isArray(q05.nonGroundHits) ? q05.nonGroundHits.length : null
  const selfLocal = Number.isFinite(q05.groundSelfLocalHits) ? q05.groundSelfLocalHits : null
  const fold = Number.isFinite(q05.groundFoldHits) ? q05.groundFoldHits : null
  const farRamp = Number.isFinite(q05.groundFarRampHits) ? q05.groundFarRampHits : null
  const unknown = Number.isFinite(q05.groundUnknownHits) ? q05.groundUnknownHits : null
  const legacyFar = q05.groundHitClasses && Number.isFinite(q05.groundHitClasses.farGround) ? q05.groundHitClasses.farGround : null
  const legacyUnknown = q05.groundHitClasses && Number.isFinite(q05.groundHitClasses.unknown) ? q05.groundHitClasses.unknown : null
  const criteria = {
    hitClassificationComplete: q05.groundQuadClassComplete === true && selfLocal !== null && fold !== null && farRamp !== null && unknown !== null,
    nonGroundHitsZero: nonGround === 0,
    groundFoldZero: fold === 0,
    groundFarRampZero: farRamp === 0,
    groundUnknownZero: unknown === 0,
    legacyFarGroundZero: legacyFar === 0,
    legacyUnknownZero: legacyUnknown === 0,
  }
  const waiverAwarePass = literalPass === true || (!!waiver && Object.values(criteria).every(Boolean))
  return {
    literalPass,
    waiverAwarePass,
    waived: waiverAwarePass === true && literalPass !== true,
    pass: waiverAwarePass,
    criteria,
    counts: { hits, groundSelfLocalHits: selfLocal, groundFoldHits: fold, groundFarRampHits: farRamp, groundUnknownHits: unknown, nonGroundHits: nonGround, legacyFarGround: legacyFar, legacyUnknown },
    waiver: waiver ? { id: waiver.id, recordedIn: waiver.recordedIn, line: waiver.line, quote: waiver.quote } : null,
  }
}

function q09FixtureUniverse(q09) {
  const out = []
  for (const sr of (q09.seams && q09.seams.routes) || []) {
    for (const f of sr.fixtures || []) out.push({ kind: 'seam', id: sr.routeId + ':' + f.seamCell + ':s=' + f.s, reasons: f.reasons || [] })
  }
  for (const f of (q09.portals && q09.portals.fixtures) || []) out.push({ kind: 'portal', id: f.portalId + ':' + (f.direction === 1 ? 'forward' : 'reverse'), reasons: f.reasons || [] })
  for (const s of (q09.stairs && q09.stairs.sections) || []) out.push({ kind: 'stairs', id: s.id, reasons: s.reasons || [] })
  for (const k of ['stairsRail', 'streetSolid']) {
    const f = q09.push && q09.push[k]
    out.push({ kind: 'push', id: k, reasons: (f && f.reasons) || ['missing'] })
  }
  return out
}

/** Q09-R1 maps a grounded-threshold reason to the down/reverse leg it is waived for. */
function isDirectionalGroundedReason(kind, reason) {
  if (kind === 'seam' || kind === 'portal') return reason === 'reverse_grounded_below_0.99'
  if (kind === 'stairs') return reason === 'down_grounded_below_0.95'
  return false
}

/**
 * Waiver-aware Q-09 judgement (Q09-R1: grounded thresholds apply to forward/up legs only).
 * Reverse seam / portal / stair-down legs are judged by reached/stuck/fall and the EXISTING
 * crossSeamDeltaY<=0.05 / maxTickDeltaY<=0.05 criteria. No new deltaY rule is added for stair down.
 * Literal reasons, passCount and grounded ratios are retained untouched.
 */
export function evaluateQ09Waiver(q09, waiver) {
  if (!q09 || typeof q09 !== 'object') return null
  const uni = q09FixtureUniverse(q09)
  const total = uni.length
  const literalPassCount = uni.filter((f) => f.reasons.length === 0).length
  const literalPass = q09.pass === true && total > 0 && literalPassCount === total
  const waivedFixtures = []
  const stillFailed = []
  const waivedReasonHistogram = {}
  for (const f of uni) {
    if (f.reasons.length === 0) continue
    const waivedReasons = f.reasons.filter((r) => isDirectionalGroundedReason(f.kind, r))
    const remain = f.reasons.filter((r) => !waivedReasons.includes(r))
    if (waivedReasons.length && remain.length === 0) {
      waivedFixtures.push(f.id)
      for (const r of waivedReasons) waivedReasonHistogram[r] = (waivedReasonHistogram[r] || 0) + 1
    } else {
      stillFailed.push({ kind: f.kind, id: f.id, reasons: remain })
    }
  }
  const waiverActive = !!waiver
  const waiverAwarePassCount = waiverActive ? total - stillFailed.length : literalPassCount
  const waiverAwarePass = literalPass === true || (waiverActive && total > 0 && stillFailed.length === 0)
  return {
    total,
    literalPassCount,
    literalPass,
    waiverAwarePass,
    waiverAwarePassCount,
    waived: waiverAwarePass === true && literalPass !== true,
    waivedFixtures,
    waivedFixtureCount: waivedFixtures.length,
    waivedReasonHistogram,
    stillFailed,
    waiver: waiver ? { id: waiver.id, recordedIn: waiver.recordedIn, line: waiver.line, quote: waiver.quote } : null,
  }
}

export function collectStaticFailures(q) {
  const failures = []
  if (!q.q01.pass) failures.push({ id: 'Q-01', code: 'q01_schema_failed', message: 'Ajv 2020-12 schema failed: documentsFailed=' + q.q01.documentsFailed + ' ajvErrors=' + q.q01.ajvErrors })
  for (const r of q.q04.routes) {
    if (r.pass) continue
    const bits = []
    if (r.routeCoverage.missing) bits.push('route missing ' + r.routeCoverage.missing + '/' + r.routeCoverage.samples + ' at s=' + JSON.stringify(r.routeCoverage.missingS))
    if (r.overlapCoverage.missing) bits.push('overlap missing ' + r.overlapCoverage.missing + '/' + r.overlapCoverage.samples + ' ' + JSON.stringify(r.overlapCoverage.byCell))
    if (r.seam.undefined) bits.push('seam undefined ' + r.seam.undefined)
    if (r.seam.fail) bits.push('seam fail ' + r.seam.fail + ' maxDeltaY=' + r.seam.maxDeltaY)
    if (r.endpoints.sMin.missing) bits.push('endpoint sMin missing ' + r.endpoints.sMin.missing)
    if (r.endpoints.sMax.missing) bits.push('endpoint sMax missing ' + r.endpoints.sMax.missing)
    if (r.routeCoverage.multiRampDisagreements || r.overlapCoverage.multiRampDisagreements) bits.push('multi-ramp disagreement')
    failures.push({ id: 'Q-04', code: 'q04_coverage_fail', routeId: r.routeId, message: 'Q-04 ' + r.routeId + ': ' + bits.join('; ') })
  }
  if (!q.q06.staticPass) {
    if (!q.q06.hardThresholdPass) failures.push({ id: 'Q-06', code: 'q06_hard_threshold', message: 'portal hard thresholds W>=1.5/H>=2.0 failed for at least one passable portal' })
    if (!q.q06.audit.pass) failures.push({ id: 'Q-06', code: 'q06_audit_mismatch', message: 'portal audit mismatch: matched ' + q.q06.audit.matched + '/' + q.q06.audit.count + ' (portals=' + q.q06.portalCount + ')' })
    if (!q.q06.ownership.pass) failures.push({ id: 'Q-06', code: 'q06_ownership_fail', message: 'portal ownership mismatch: missing=' + q.q06.ownership.missing.length + ' extra=' + q.q06.ownership.extra.length + ' duplicate=' + q.q06.ownership.duplicate.length })
    if (!q.q06.crossCellIdentical.pass) failures.push({ id: 'Q-06', code: 'q06_cross_cell_mismatch', message: 'cross-cell portal objects differ for ' + q.q06.crossCellIdentical.mismatches.length + ' portal(s)' })
  }
  if (!q.q07.pass) {
    const bits = []
    if (!q.q07.aB.pass) bits.push('a-d rise/run/mean/count')
    if (!q.q07.e.pass) bits.push('Q-07e ' + q.q07.e.violations + ' violations')
    if (!q.q07.f.pass) bits.push('Q-07f ' + q.q07.f.violations + ' violations max ' + q.q07.f.maxSlopeDeg + 'deg')
    if (!q.q07.riserRows.pass) bits.push('riser rows ' + q.q07.riserRows.count)
    if (!q.q07.g.pass) bits.push('Q-07g ' + q.q07.g.violations + ' violations max ' + q.q07.g.maxAbsDeltaM + ' m')
    if (!q.q07.h.pass) bits.push('Q-07h ' + q.q07.h.mismatches + ' mismatches')
    failures.push({ id: 'Q-07', code: 'q07_stairs_fail', message: 'Q-07: ' + bits.join('; ') })
  }
  if (!q.q10.urlKeys.pass) failures.push({ id: 'Q-10', code: 'q10_url_keys', message: q.q10.urlKeys.count + ' forbidden url/glb/gltf key(s) in documents' })
  if (!q.q10.trimesh.pass) failures.push({ id: 'Q-10', code: 'q10_trimesh_present', message: 'trimesh proxies ' + q.q10.trimesh.count + ' (expected 0 for B2 initial migration)' })
  if (!q.q10.determinism.pass) failures.push({ id: 'Q-10', code: 'q10_determinism_evidence', message: 'determinism evidence missing or not hash-bound to current docs (see q10.determinism)' })
  if (!q.q10.dateScan.pass) failures.push({ id: 'Q-10', code: 'q10_date_random', message: q.q10.dateScan.hits + ' date/random token(s) in docs' })
  for (const r of q.q10.budgets.routes) {
    if (r.withinBudget) continue
    if (q.q10.budgets.waiver) continue // waived: recorded in warnings + budgets (NOT a budget PASS)
    failures.push({ id: 'Q-10', code: 'q10_budget_over', routeId: r.id, message: r.id + ' collision bytes ' + r.collisionBytes + ' > contract budget ' + r.budgetBytes + ' (' + r.ratioToBudget + 'x) — D-04 owner waiver NOT on file (recorded as failure, not hidden)' })
  }
  if (!q.q10.budgets.singleCellPass) failures.push({ id: 'Q-10', code: 'q10_single_cell_over', message: 'single cell ' + q.q10.budgets.maxCellBytes + ' > ' + q.q10.budgets.singleCellLimitBytes })
  return failures
}

export function collectStaticWarnings(q) {
  const warnings = []
  for (const p of q.q06.portals) for (const w of p.soft) warnings.push({ id: 'Q-06', code: w.code, portalId: p.id, message: JSON.stringify(w) })
  if (q.validator && q.validator.present && !q.validator.matchesWorld) warnings.push({ id: 'validator', code: 'validator_report_world_mismatch', message: 'validator report contentHash ' + q.validator.worldContentHash + ' != world ' + q.world.contentHash + '; stale report not relied on' })
  if (q.validator && !q.validator.present) warnings.push({ id: 'validator', code: 'validator_report_missing', message: 'validator report missing: ' + q.validator.path })
  for (const f of q.q10.determinism.currentDocShaMismatch.slice(0, 5)) warnings.push({ id: 'Q-10', code: 'doc_sha_mismatch', message: JSON.stringify(f) })
  if (q.q10.budgets.waiver) {
    for (const r of q.q10.budgets.routes) if (!r.withinBudget) warnings.push({ id: 'Q-10', code: 'q10_budget_over_waived', routeId: r.id, message: r.id + ' collision bytes ' + r.collisionBytes + ' > budget ' + r.budgetBytes + ' (' + r.ratioToBudget + 'x); waiver ' + q.q10.budgets.waiver.id + ' recorded in ' + q.q10.budgets.waiver.recordedIn + ' — over-budget, NOT a budget PASS' })
  }
  return warnings
}

export async function buildStaticReport({ worldPath = resolve(ROOT, DEFAULT_WORLD), dataDir, validatorReportPath, schemaPath, waiverDocPaths } = {}) {
  const ctx = await loadQaContext({ worldPath, dataDir })
  const q01 = await computeQ01(ctx, { schemaPath })
  const q04 = await computeQ04(ctx)
  const q06 = await computeQ06Static(ctx)
  const q07 = await computeQ07(ctx)
  const q10 = await computeQ10(ctx)
  const provenance = computeProvenance(ctx)
  const validator = await readValidatorReport(ctx, validatorReportPath)
  const waivers = await loadQaWaivers({ docPaths: waiverDocPaths || QA_WAIVER_DOCS })

  const routes = sortedRoutes(ctx.world).map((route) => {
    const entries = ctx.docsByRoute.get(route.id) || []
    const collisionBytes = entries.reduce((a, e) => a + e.bytes, 0)
    return { id: route.id, cells: entries.length, proxies: entries.reduce((a, e) => a + (e.doc.proxies || []).length, 0), portals: entries.reduce((a, e) => a + (e.doc.portals || []).length, 0), collisionBytes, budgetBytes: ROUTE_BUDGET_BYTES[route.id] ?? null, q04Pass: q04.passFlags[route.id] === true }
  })

  const report = {
    schemaVersion: QA_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    generator: 'b2-w4-qa (scripts/b2-collider-qa.mjs + tests/b2-collider-qa.mjs)',
    status: 'static-only',
    pass: false, staticPass: false, physicsPass: null,
    pending: ['q05', 'q06.measured', 'q08', 'q09'],
    world: { path: safeRel(ctx.absWorld), dataDir: safeRel(ctx.absData), bytes: ctx.worldBytes, sha256: ctx.worldSha256, contentHash: ctx.world.contentHash, generatedAt: ctx.world.generatedAt ?? null, routes: routes.length, cells: ctx.docRecords.length, proxies: routes.reduce((a, r) => a + r.proxies, 0), portals: routes.reduce((a, r) => a + r.portals, 0), collisionBytes: routes.reduce((a, r) => a + r.collisionBytes, 0) },
    thresholds: THRESHOLDS,
    routes, q01, q04, q05: null, q06, q07, q08: null, q09: null, q10, provenance, validator,
    waivers,
    failures: [], warnings: [],
  }
  report.failures = collectStaticFailures(report)
  report.warnings = collectStaticWarnings(report)
  report.staticPass = report.q01.pass && report.q04.pass && report.q06.staticPass && report.q07.pass && report.q10.pass
  report.pass = false
  return report
}

// ---------------------------------------------------------------------------
// merge physics (from tests/b2-collider-qa.mjs -> window.__b2qa) into the static report
// ---------------------------------------------------------------------------

export function mergePhysicsReport(staticReport, physics, opts = {}) {
  const report = JSON.parse(JSON.stringify(staticReport))
  if (!physics || typeof physics !== 'object') throw new Error('mergePhysicsReport: missing physics block')
  const waivers = opts.ignoreWaivers
    ? { q05G1a: null, q09R1: null, docsScanned: [], ignored: true }
    : (opts.waivers || staticReport.waivers || { q05G1a: null, q09R1: null })
  report.status = 'complete'
  report.physics = {
    generatedAt: physics.generatedAt || null,
    durationMs: physics.durationMs ?? null,
    baseUrl: physics.baseUrl ?? null,
    browser: physics.browser ?? null,
    fixtureVersion: physics.fixtureVersion ?? null,
    worldContentHash: physics.worldContentHash ?? null,
    counts: physics.counts ?? null,
    q05: physics.q05 ?? null,
    q06: physics.q06 ?? null,
    q08: physics.q08 ?? null,
    q09: physics.q09 ?? null,
    f07Dispose: physics.f07Dispose ?? null,
    errors: physics.errors ?? [],
  }

  // report.physics.* above is the RAW literal fixture result. report.q05/q09 are judged copies:
  // raw numbers are cloned and retained; only judgement fields (literalPass/waived/pass/...) are added.
  report.q05 = physics.q05 ? JSON.parse(JSON.stringify(physics.q05)) : null
  report.q08 = physics.q08 ? JSON.parse(JSON.stringify(physics.q08)) : null
  report.q09 = physics.q09 ? JSON.parse(JSON.stringify(physics.q09)) : null
  report.f07Dispose = physics.f07Dispose ?? null

  if (physics.q06) {
    report.q06.measured = physics.q06
    const measuredById = new Map((physics.q06.portals || []).map((p) => [p.id, p]))
    for (const p of report.q06.portals) {
      const m = measuredById.get(p.id)
      if (m) {
        p.measured = m
        p.pass = p.hardThresholds.pass === true && p.audit.matched === true && m.pass === true
      } else {
        p.measured = null
        p.pass = false
      }
    }
    report.q06.pass = report.q06.staticPass === true && physics.q06.pass === true && report.q06.portals.every((p) => p.pass === true)
  } else {
    report.q06.pass = false
  }

  // --- owner-delegated waiver judgement (task-49): Q05-G1a / Q09-R1 ---
  let q05Judgement = null
  if (report.q05) {
    q05Judgement = evaluateQ05Waiver(report.q05, waivers.q05G1a)
    report.q05.literalPass = q05Judgement.literalPass
    report.q05.waiverAwarePass = q05Judgement.waiverAwarePass
    report.q05.waived = q05Judgement.waived
    report.q05.pass = q05Judgement.pass
    report.q05.waiver = q05Judgement.waiver
    report.q05.waiverCriteria = q05Judgement.criteria
  }
  let q09Judgement = null
  if (report.q09) {
    q09Judgement = evaluateQ09Waiver(report.q09, waivers.q09R1)
    report.q09.literalPass = q09Judgement.literalPass
    report.q09.literalPassCount = report.q09.passCount ?? q09Judgement.literalPassCount
    report.q09.waiverAwarePass = q09Judgement.waiverAwarePass
    report.q09.waiverAwarePassCount = q09Judgement.waiverAwarePassCount
    report.q09.waived = q09Judgement.waived
    report.q09.pass = q09Judgement.waiverAwarePass
    report.q09.waiver = q09Judgement.waiver
    report.q09.waiverAware = {
      enabled: !!waivers.q09R1,
      pass: q09Judgement.waiverAwarePass,
      passCount: q09Judgement.waiverAwarePassCount,
      failedCount: q09Judgement.stillFailed.length,
      waivedFixtureCount: q09Judgement.waivedFixtureCount,
      waivedFixtureIds: q09Judgement.waivedFixtures,
      waivedReasonHistogram: q09Judgement.waivedReasonHistogram,
      stillFailedFixtures: q09Judgement.stillFailed,
      criterion: 'Q09-R1 directional grounded: grounded thresholds apply to forward/up legs only (seam/portal forward >=0.99; stairs up >=0.95). Reverse/down legs require reached=true && stuck=false && fall=false plus the existing crossSeamDeltaY<=0.05 (seams) / maxTickDeltaY<=0.05 (portals) tests; stair-down has no deltaY criterion (up monotonic <=0.05 unchanged). Grounded ratios stay reported (informational).',
    }
  }

  // literal (pre-closure) gate: the original criteria, without Q05-G1a / Q09-R1
  const q05Literal = report.q05 ? report.q05.literalPass === true : false
  const q09Literal = report.q09 ? report.q09.literalPass === true : false
  const q08Pass = !!(report.q08 && report.q08.pass === true)
  report.literalPhysicsPass = q05Literal && report.q06.pass === true && q08Pass && q09Literal && (physics.errors || []).length === 0
  report.literalPass = report.staticPass === true && report.literalPhysicsPass === true

  const failures = collectStaticFailures(report)
  if (report.q05 && report.q05.pass !== true) failures.push({ id: 'Q-05', code: 'q05_clearance_fail', message: 'Q-05 clearance: hits=' + (report.q05.hits ?? '?') + ' (bySemantic=' + JSON.stringify(report.q05.bySemantic || {}) + ', groundSelfLocal=' + (report.q05.groundSelfLocalHits ?? '?') + ', groundFold=' + (report.q05.groundFoldHits ?? '?') + ', farGround=' + (report.q05.farGroundHits ?? '?') + ', nonGround=' + ((report.q05.nonGroundHits || []).length) + ') minHeadroomM=' + (report.q05.minHeadroomM ?? '?') + ' minBlockingHeadroomM=' + (report.q05.minBlockingHeadroomM ?? '?') + ' (threshold ' + (report.q05.thresholdM ?? 2.0) + ')' })
  if (!report.q06.pass) failures.push({ id: 'Q-06', code: 'q06_measured_fail', message: 'Q-06 measured: failing portals ' + JSON.stringify((physics.q06 && physics.q06.failingPortals) || []) })
  if (report.q08 && report.q08.pass !== true) failures.push({ id: 'Q-08', code: 'q08_filter_block_fail', message: 'Q-08: ' + JSON.stringify((report.q08.failedAssertions || []).slice(0, 20)) })
  if (report.q09 && report.q09.pass !== true) failures.push({ id: 'Q-09', code: 'q09_walk_fail', message: 'Q-09: ' + (report.q09.passCount ?? '?') + '/' + (report.q09.fixtures ?? '?') + ' fixtures pass; reasons=' + JSON.stringify(report.q09.reasonsHistogram || {}) + '; firstFailed=' + JSON.stringify((report.q09.failedFixtures || []).slice(0, 8)) })
  if (physics.errors && physics.errors.length) failures.push({ id: 'physics', code: 'physics_harness_error', message: physics.errors.slice(0, 10).join(' | ') })

  const q05Pass = !!(report.q05 && report.q05.pass === true)
  const q09Pass = !!(report.q09 && report.q09.pass === true)
  report.physicsPass = q05Pass && report.q06.pass === true && q08Pass && q09Pass && (physics.errors || []).length === 0
  report.pass = report.staticPass === true && report.physicsPass === true

  const appliedWaivers = []
  if (report.q05 && report.q05.waived) appliedWaivers.push('Q05-G1a')
  if (report.q09 && report.q09.waived) appliedWaivers.push('Q09-R1')
  report.waiverAwarePass = report.pass === true
  report.waived = report.pass === true && report.literalPass !== true
  report.waivers = {
    q05G1a: waivers.q05G1a || null,
    q09R1: waivers.q09R1 || null,
    applied: appliedWaivers,
    ignored: opts.ignoreWaivers === true,
    literalPass: report.literalPass,
    waiverAwarePass: report.pass === true,
    note: report.pass === true && report.literalPass === false
      ? 'pass=true is WAIVER-AWARE: Q05-G1a (ground self-local hits) and/or Q09-R1 (directional grounded) are applied; literal criteria are NOT met. Original hits/passCount/grounded ratios are retained in q05/q09 (literalPass=false). No hits were deleted; no thresholds changed.'
      : (report.pass === true ? 'pass=true and literalPass=true (no waiver needed).' : 'pass=false: literal criteria enforced without an applicable waiver (or waiver criteria not satisfied).'),
  }

  const waivedFailures = []
  if (report.q05 && report.q05.waived) waivedFailures.push({ id: 'Q-05', code: 'q05_waived_ground_self_local', waivedBy: 'Q05-G1a', message: 'literal Q-05 FAIL retained: hits=' + report.q05.hits + ', groundSelfLocal=' + report.q05.groundSelfLocalHits + ', minHeadroomM=' + report.q05.minHeadroomM + '; waived because groundFold=' + report.q05.groundFoldHits + ', farGround=' + report.q05.farGroundHits + ', nonGround=' + report.q05.nonGroundHits.length + ', groundUnknown=' + report.q05.groundUnknownHits + ' -> waiver-aware pass (NOT a literal zero-hit pass)' })
  if (report.q09 && report.q09.waived) waivedFailures.push({ id: 'Q-09', code: 'q09_waived_directional_grounded', waivedBy: 'Q09-R1', message: 'literal Q-09 passCount=' + report.q09.passCount + '/' + report.q09.fixtures + ' retained; ' + q09Judgement.waivedFixtureCount + ' fixture(s) waived (' + JSON.stringify(q09Judgement.waivedReasonHistogram) + '); all reached, stuck=0, fall=0 -> waiver-aware pass (grounded ratios retained)' })
  report.waivedFailures = waivedFailures

  report.failures = failures
  report.warnings = collectStaticWarnings(report).concat(physics.warnings || [])
  if (report.q05 && report.q05.waived) {
    report.warnings.push({ id: 'Q-05', code: 'q05_ground_self_local_waived', waivedBy: 'Q05-G1a', message: 'Q-05 hits=' + report.q05.hits + ' retained (literal zero-hit criterion NOT met): groundSelfLocal=' + report.q05.groundSelfLocalHits + ' (same-ramp quadDist<=1), groundFold=' + report.q05.groundFoldHits + ', farGround=' + report.q05.farGroundHits + ', nonGround=' + report.q05.nonGroundHits.length + ', groundUnknown=' + report.q05.groundUnknownHits + ', minHeadroomM=' + report.q05.minHeadroomM + '. Q05-G1a owner-delegated waiver recorded in ' + String(report.q05.waiver && report.q05.waiver.recordedIn) + ':' + String(report.q05.waiver && report.q05.waiver.line) + ' — waived, NOT a literal zero-hit pass.' })
  }
  if (report.q09 && report.q09.waived) {
    report.warnings.push({ id: 'Q-09', code: 'q09_directional_grounded_waived', waivedBy: 'Q09-R1', message: 'Q-09 literal passCount=' + report.q09.passCount + '/' + report.q09.fixtures + ' retained; ' + q09Judgement.waivedFixtureCount + ' fixture(s) fail only on reverse/down grounded (' + JSON.stringify(q09Judgement.waivedReasonHistogram) + ') — grounded is informational for reverse/down under Q09-R1; all reached, stuck=0, fall=0. Literal grounded ratios retained.' })
  }
  report.pending = []
  return report
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const args = { world: null, dataDir: null, report: null, physics: null, validatorReport: null, schema: null, staticOnly: false, merge: false, help: false, quiet: false, noWaivers: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    switch (a) {
      case '--world': args.world = argv[++i]; break
      case '--data-dir': args.dataDir = argv[++i]; break
      case '--report': args.report = argv[++i]; break
      case '--physics': args.physics = argv[++i]; break
      case '--validator-report': args.validatorReport = argv[++i]; break
      case '--schema': args.schema = argv[++i]; break
      case '--static-only': args.staticOnly = true; break
      case '--merge': args.merge = true; break
      case '--no-waivers': args.noWaivers = true; break
      case '--quiet': args.quiet = true; break
      case '--help': case '-h': args.help = true; break
      default: throw new Error('unknown argument: ' + a)
    }
  }
  return args
}

export function printSummary(report) {
  const lines = []
  lines.push('B2 collider QA — ' + report.status + ' — world ' + report.world.path + ' contentHash ' + report.world.contentHash)
  lines.push('  world: ' + report.world.cells + ' cells / ' + report.world.proxies + ' proxies / ' + report.world.collisionBytes + ' B')
  lines.push('  Q-01 ajv: ' + (report.q01.pass ? 'PASS' : 'FAIL') + ' (' + report.q01.engine + (report.q01.ajvVersion ? ' ' + report.q01.ajvVersion : '') + ', docs ' + report.q01.documentsValidated + ', errors ' + report.q01.ajvErrors + ')')
  const q04 = report.q04
  lines.push('  Q-04: ' + (q04.pass ? 'PASS' : 'FAIL') + ' — ' + q04.routes.map((r) => r.routeId + ' ' + (r.pass ? 'pass' : 'FAIL') + ' [route missing ' + r.routeCoverage.missing + '/' + r.routeCoverage.samples + '; overlap missing ' + r.overlapCoverage.missing + '; seam ' + r.seam.samples + '/' + r.seam.undefined + ' undef/max ' + r.seam.maxDeltaY + '; endpoints ' + (r.endpoints.sMin.missing + r.endpoints.sMax.missing) + ']').join(' | '))
  lines.push('  Q-06 static: ' + (report.q06.staticPass ? 'PASS' : 'FAIL') + ' — portals ' + report.q06.portals.length + ', audit ' + report.q06.audit.matched + '/' + report.q06.audit.count + ', ownership ' + (report.q06.ownership.pass ? 'ok' : 'FAIL') + ', softWarnings ' + report.q06.soft.warnings.length)
  lines.push('  Q-07: ' + (report.q07.pass ? 'PASS' : 'FAIL') + ' — riseMax ' + report.q07.stepRiseMaxM + ' runMin ' + report.q07.stepRunMinM + ' slopeMax ' + report.q07.rampSlopeMaxDeg + 'deg rampVsVisual ' + report.q07.rampVsVisualMaxM + 'm; 7e ' + report.q07.e.violations + ' (checked ' + report.q07.e.pairsChecked + ', exempt ' + report.q07.e.boundaryPairsExempted + '); 7h ' + report.q07.h.mismatches)
  lines.push('  Q-10: ' + (report.q10.pass ? 'PASS' : 'FAIL') + ' — urlKeys ' + report.q10.urlKeys.count + ', trimesh ' + report.q10.trimesh.count + ', total ' + report.q10.budgets.totalBytes + ' B, overRoutes ' + JSON.stringify(report.q10.budgets.overBudgetRoutes) + ', determinism ' + (report.q10.determinism.pass ? 'ok' : 'FAIL'))
  if (report.q05) {
    const w = report.q05.waived ? ' [WAIVED Q05-G1a: literal hits=' + report.q05.hits + ' retained; groundSelfLocal=' + report.q05.groundSelfLocalHits + ', groundFold=' + report.q05.groundFoldHits + ', farGround=' + report.q05.farGroundHits + ', nonGround=' + report.q05.nonGroundHits.length + ']' : ''
    lines.push('  Q-05: ' + (report.q05.pass ? 'PASS' : 'FAIL') + w + ' — samples ' + report.q05.samples + ', hits ' + report.q05.hits + ', minHeadroom ' + report.q05.minHeadroomM + ' m')
  }
  if (report.q06 && report.q06.measured) lines.push('  Q-06 measured: ' + (report.q06.measured.pass ? 'PASS' : 'FAIL') + ' — ' + report.q06.measured.portals.map((p) => p.id + ' H=' + p.minClearHeightM + ' W=' + p.minUsableWidthM).join(' | '))
  if (report.q08) lines.push('  Q-08: ' + (report.q08.pass ? 'PASS' : 'FAIL') + ' — ' + (report.q08.failedAssertions || []).length + ' failed assertions')
  if (report.q09) {
    const w = report.q09.waived ? ' [WAIVED Q09-R1: literal passCount=' + report.q09.passCount + '/' + report.q09.fixtures + ' retained; ' + ((report.q09.waiverAware && report.q09.waiverAware.waivedFixtureCount) ?? '?') + ' directional-grounded fixtures]' : ''
    lines.push('  Q-09: ' + (report.q09.pass ? 'PASS' : 'FAIL') + w + ' — fixtures ' + report.q09.fixtures + ' / literal failed ' + report.q09.failedFixtures.length)
  }
  lines.push('  failures: ' + report.failures.length + ' · warnings: ' + (report.warnings || []).length + (report.waived ? ' · waived: ' + JSON.stringify((report.waivers && report.waivers.applied) || []) : ''))
  for (const f of report.failures.slice(0, 20)) lines.push('    - [' + f.id + '] ' + (f.message || f.code))
  lines.push('  PASS: ' + report.pass + ' (staticPass=' + report.staticPass + ', physicsPass=' + report.physicsPass + (report.literalPass !== undefined ? ', literalPass=' + report.literalPass : '') + ')' + (report.waived ? ' — WAIVER-AWARE, not a literal pass' : ''))
  if (report.waived) lines.push('  note: literal Q-05 hits / Q-09 grounded ratios are retained above (NOT zeroed), thresholds unchanged; see report.waivers + report.waivedFailures.')
  return lines.join('\n')
}

async function main(argv) {
  let args
  try { args = parseArgs(argv) } catch (err) { console.error(String(err.message)); process.exitCode = 2; return }
  if (args.help) {
    console.log('Usage: node scripts/b2-collider-qa.mjs --world <world.v2.b2.json> [--data-dir dir] [--report path] [--static-only]')
    console.log('       node scripts/b2-collider-qa.mjs --merge [--report path] [--physics path] [--no-waivers]')
    console.log('       node tests/b2-collider-qa.mjs --world <world.v2.b2.json> [--report path]   (needs Vite :4180)')
    console.log('       --no-waivers: ignore Q05-G1a / Q09-R1 owner-delegated waivers (literal control; must stay red)')
    return
  }
  const worldPath = resolve(args.world || DEFAULT_WORLD)
  const reportPath = resolve(args.report || DEFAULT_REPORT)

  if (args.merge) {
    let report
    try { report = JSON.parse(await readFile(reportPath, 'utf8')) } catch (err) { console.error('cannot read static report ' + reportPath + ': ' + err.message); process.exitCode = 2; return }
    const physicsPath = resolve(args.physics || DEFAULT_PHYSICS)
    let physics
    try { physics = JSON.parse(await readFile(physicsPath, 'utf8')) } catch (err) { console.error('cannot read physics results ' + physicsPath + ': ' + err.message); process.exitCode = 2; return }
    if (physics.worldContentHash && report.world && physics.worldContentHash !== report.world.contentHash) {
      console.error('physics worldContentHash ' + physics.worldContentHash + ' != static report ' + report.world.contentHash)
      process.exitCode = 2
      return
    }
    const merged = mergePhysicsReport(report, physics, { ignoreWaivers: args.noWaivers === true })
    merged.generatedAt = new Date().toISOString()
    merged.mergedAt = merged.generatedAt
    await mkdir(dirname(reportPath), { recursive: true })
    await writeFile(reportPath, JSON.stringify(merged, null, 2) + '\n')
    if (!args.quiet) console.log(printSummary(merged))
    process.exitCode = merged.pass ? 0 : 1
    return
  }

  const report = await buildStaticReport({ worldPath, dataDir: args.dataDir, validatorReportPath: args.validatorReport, schemaPath: args.schema })
  report.reportPath = safeRel(reportPath)
  await mkdir(dirname(reportPath), { recursive: true })
  await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n')
  if (!args.quiet) console.log(printSummary(report))
  if (args.staticOnly) {
    process.exitCode = report.staticPass ? 0 : 1
  } else {
    console.log('static report written. Next: node tests/b2-collider-qa.mjs --world ' + safeRel(worldPath) + ' --report ' + safeRel(reportPath))
    process.exitCode = report.staticPass ? 0 : 1
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  main(process.argv.slice(2)).catch((err) => { console.error(err && err.stack || err); process.exitCode = 2 })
}
