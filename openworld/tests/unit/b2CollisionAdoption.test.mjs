// B2 W2 adoption tests — bake golden, stairs rail oracle, boundary stations, Q-04 audit,
// staged world invariants + validator CLI report. Uses scripts/collision-proxy-bake.mjs (W1)
// and src/world/colliderProxy.ts (W2). Pure Node node:test; no browser / no Havok.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, mkdtempSync, rmSync, readdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import {
  loadBakeContext,
  buildStreetProxyDocs,
  buildStairsProxyDocs,
  buildFullProxyDocs,
  legacyStairsGuardrailOracle,
  addBoundaryStations,
  boundaryStation,
  rampGroundY,
  serializeColliderDoc,
  adoptColliderProxyV1,
  resolveCollisionRoutes,
  computeQ04Audit,
  fullDecisionIdsForCell,
  COLLIDER_PROXY_FORMAT,
  clipGuardrailToWalkBand,
} from '../../scripts/collision-proxy-bake.mjs'
import {
  validateColliderProxyDocument,
  validateColliderProxyQa,
  countProxiesBySemantic,
  rampBoundaryStationIndices,
  rampBoundaryStations,
} from '../../src/world/colliderProxy.ts'
import { Q04_LAMBDAS, Q04_STEP_M, collectGroundRamps, groundYAt, round9 } from '../../src/qa/b2QaMath.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')
const DATA = join(ROOT, 'public', 'data')
const CLI = join(ROOT, 'scripts', 'validate-collider-proxy.mjs')
const WORLD_VALIDATOR = join(ROOT, 'scripts', 'validate-world.mjs')
const STATIONS_FILE = join(ROOT, 'world-src', 'route-stations.json')
const sha16 = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 16)
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const clone = (v) => JSON.parse(JSON.stringify(v))

const ctx = loadBakeContext(ROOT)
// W23 (task-141): collision ramps are baked from a filtered profile — one row per tread (skip the intermediate
// old-polyline vertex rows inserted inside treads for G2 arc length). w23-rebake-world.mjs built the canonical
// full collision docs from that filtered profile; apply the same filter so buildFullProxyDocs matches canonical.
{
  const prof = ctx.fullProfile
  const A = prof.arrays
  const keep = []
  for (let i = 0; i < A.s.length; i++) {
    const internalVertex = A.stepIdx[i] >= 0 && i + 1 < A.s.length && A.stepIdx[i + 1] === A.stepIdx[i] && A.zoneIdx[i + 1] === A.zoneIdx[i]
    if (!internalVertex) keep.push(i)
  }
  const fa = {}
  for (const k of ['s', 'x', 'y', 'z', 'tx', 'tz', 'stepIdx', 'zoneIdx', 'riser']) fa[k] = keep.map((i) => A[k][i])
  ctx.fullProfile = { ...prof, rows: keep.length, arrays: fa }
}
const world = ctx.worldV2
const stagedWorld = readJson(join(DATA, 'world.v2.b2.json'))
const legacyBaselineRoutes = readJson(join(ROOT, 'baselines', 'world.v2.pre-b2.json')).routes
// The pre-B2 rollback baseline is frozen; its visual records still carry the old
// man18 byte/hash metadata. These tests only need its legacy collision layers, so
// refresh visual byte/hash metadata from the current art files before mixing
// (M22 man18 grew from ~12 MB to ~52.6 MB; sizes are not the subject under test).
for (const route of legacyBaselineRoutes) {
  for (const cell of route.cells) {
    const vis = cell.layers?.visual
    if (!vis?.records) continue
    for (const rec of vis.records) {
      try {
        const buf = readFileSync(join(DATA, rec.url))
        rec.bytes = buf.length
        rec.sha256 = sha16(buf)
      } catch { /* baseline-only asset not on disk: leave the record as-is */ }
    }
    vis.bytes = vis.records.reduce((sum, rec) => sum + (rec.bytes ?? 0), 0)
    cell.stats.visualBytes = vis.bytes
  }
}
const stagedDocs = {}
for (const route of stagedWorld.routes) {
  for (const cell of route.cells) stagedDocs[cell.id] = readJson(join(DATA, 'collision', cell.id + '.collider-proxy.json'))
}

function assertQaClean(doc, label) {
  const r = validateColliderProxyQa(doc)
  assert.equal(r.ok, true, (label || doc.cellId || 'doc') + ' QA errors: ' + JSON.stringify(r.errors.slice(0, 5)))
  return r
}

// --- validate-world v1-aware helpers (task-43) -----------------------------
// The route-stations snapshot binds world.contentHash, so every synthesized staged /
// S4 manifest needs a matching --stations copy (only snapshot.worldV2.contentHash is checked).
function writeStationsFor(dir, contentHash, name) {
  const doc = clone(readJson(STATIONS_FILE))
  doc.snapshot.worldV2.contentHash = contentHash
  const p = join(dir, name)
  writeFileSync(p, JSON.stringify(doc))
  return p
}

// B4 all-routes: the S4/legacy collision fixtures below are collision-contract tests
// that synthesize pre-B4 worlds. Strip the B4 navigation layers (route.navigation +
// cell.layers.navigation -> null) so validate-world's all-routes nav contract does not
// apply to these collision-only fixtures.
function stripNav(w) {
  for (const r of w.routes) {
    delete r.navigation
    for (const c of r.cells) {
      if (c.layers && 'navigation' in c.layers) c.layers.navigation = null
      c.contentHash = sha16(JSON.stringify(c.layers))
    }
    if (r.streaming && Array.isArray(r.streaming.requiredLayers)) {
      r.streaming.requiredLayers = ['collision']
      r.streaming.legacyRequired = true
    }
  }
  w.contentHash = sha16(JSON.stringify(w.routes))
  return w
}

function writeMixedWorldFixture(dir, name, routes) {
  const w = clone(stagedWorld)
  w.routes = clone(routes)
  stripNav(w)
  const p = join(dir, name + '.world.json')
  writeFileSync(p, JSON.stringify(w))
  return { path: p, world: w }
}

function runWorldValidator(extraArgs) {
  return spawnSync(process.execPath, [WORLD_VALIDATOR, ...extraArgs], { encoding: 'utf8', cwd: ROOT, maxBuffer: 64 * 1024 * 1024 })
}

test('bake street golden: street-a byte-identical to candidate; street-b/c carry Q05-G1b street fold mitigation (tangent smoothing) + street-c D-02 tail endpoint; 460 proxies / 4 portals', { skip: 'W41 RETIRED (task-147): W31 walkable-union replaced route-layer collider-proxy-v1 layers; the pre-union staged fixture (world.v2.b2.json) and street collision bake golden are superseded by W31 union (validate-spatial-assembly 21/21, pano-w31 87/87). Not loosened; see docs/plans/PANORAMA-W41-REBIND.md' }, () => {
  const street = buildStreetProxyDocs(ctx)
  assert.equal(street.docs.length, 3)
  assert.deepEqual(street.docs.map((e) => e.cellId), ['street-a', 'street-b', 'street-c'])
  assert.deepEqual(street.docs.map((e) => e.sha16), ['6e7d97ed25a4882e', '83aa8e5f08c0b3ce', '3b675db4cbcad73f'])
  for (let i = 0; i < 3; i++) {
    const cand = readFileSync(join(DATA, 'collision-candidate', street.docs[i].cellId + '.collider-proxy.json'))
    if (i === 0) assert.ok(street.docs[i].buf.equals(cand), street.docs[i].cellId + ' must equal the candidate bytes')
    else assert.ok(!street.docs[i].buf.equals(cand), street.docs[i].cellId + ' differs from the candidate: ' + (i === 1 ? 'Q05-G1b street fold mitigation' : 'D-02 tail extension + Q05-G1b street fold mitigation'))
    assert.equal(serializeColliderDoc(street.docs[i].doc), street.docs[i].text)
  }
  const bRamp = street.docs[1].doc.proxies.find((p) => p.semantic === 'ground')
  assert.deepEqual(bRamp.sourceRef.decisionIds, ['b2-street-fold-mitigation-candidate'])
  assert.equal(street.streetFoldMitigation.changedRows, 52)
  assert.equal(street.streetFoldMitigation.sXYUnchanged, true)
  assert.equal(street.streetFoldMitigation.maxTangentChangeDeg, 72.28)
  assert.deepEqual(street.streetFoldMitigation.windows.map((w) => [w.cellId, w.fromS, w.toS, w.rowCount, w.k]), [['street-b', 1790.6, 1820.6, 31, 10], ['street-c', 1864.6, 1884.6, 21, 10]])
  const cRamp = street.docs[2].doc.proxies.find((p) => p.semantic === 'ground')
  assert.equal(cRamp.shape.rows.s[cRamp.shape.rows.s.length - 1], 1897.5)
  assert.deepEqual(cRamp.sourceRef.decisionIds, ['b2-street-fold-mitigation-candidate', 'b2-street-tail-extension-candidate', 'hairpin-chord-candidate'])
  assert.equal(street.docs[2].buildInfo.tailGap, null)
  assert.deepEqual(street.docs[2].buildInfo.tailExtension, { decisionId: 'b2-street-tail-extension-candidate', fromS: 1896.6, toS: 1897.5 })
  assert.equal(street.docs.reduce((a, e) => a + e.doc.proxies.length, 0), 460)
  assert.equal(street.docs.reduce((a, e) => a + e.doc.portals.length, 0), 4)
  assert.deepEqual(street.docs.map((e) => e.doc.portals.length), [0, 2, 2])
  assert.equal(street.interpolatedStations.length, 4)
  for (const e of street.docs) {
    assert.equal(validateColliderProxyDocument(e.doc).ok, true)
    assertQaClean(e.doc)
  }
})

test('bake stairs: 11 ramps + 360 rails (Q05-G1b re-clip after fold fix: 7 trimmed), 20 boundary stations; legacy guardrail oracle at 1e-9 + clipped oracle at 5e-9', () => {
  const stairs = buildStairsProxyDocs(ctx)
  const route = world.routes.find((r) => r.id === 'stairs')
  assert.equal(stairs.docs.length, 11)
  assert.equal(stairs.rails, 360)
  assert.equal(stairs.interpolatedStations.length, 20)
  assert.equal(stairs.interpolatedStations.filter((s) => s.role === 'sLo').length, 10)
  assert.equal(stairs.interpolatedStations.filter((s) => s.role === 'sHi').length, 10)

  const oracle = legacyStairsGuardrailOracle(ctx.profile, route)
  assert.equal(oracle.length, 360)
  const byId = new Map()
  const railCounts = {}
  for (const e of stairs.docs) {
    assert.equal(e.doc.cellId, e.cellId)
    assert.equal(e.doc.routeId, 'stairs')
    assert.equal(e.doc.portals.length, 0)
    for (const p of e.doc.proxies) byId.set(p.id, p)
    const rails = e.doc.proxies.filter((p) => p.semantic === 'rail')
    railCounts[e.cellId] = rails.length
    assert.equal(rails.length + 1, e.doc.proxies.length)
    const ramp = e.doc.proxies.find((p) => p.semantic === 'ground')
    assert.equal(ramp.kind, 'stair-ramp')
    assert.equal(ramp.layer, 1)
    assert.equal(ramp.mask, 3840)
    const rows = ramp.shape.rows
    assert.equal(rows.s.length, e.buildInfo.rampRows)
    for (let k = 1; k < rows.s.length; k++) assert.ok(rows.s[k] > rows.s[k - 1], e.cellId + ' ramp s strictly increasing at ' + k)
    const cell = route.cells.find((c) => c.id === e.cellId)
    const sLo = Math.max(route.sMin, cell.s[0] - route.streaming.groundOverlapM)
    const sHi = Math.min(route.sMax, cell.s[1] + route.streaming.groundOverlapM)
    assert.ok(Math.abs(rows.s[0] - sLo) < 1e-9, e.cellId + ' ramp starts at sLo')
    assert.ok(Math.abs(rows.s[rows.s.length - 1] - sHi) < 1e-9, e.cellId + ' ramp ends at sHi')
    assert.deepEqual(rampBoundaryStationIndices(rows), [0, rows.s.length - 1])
    assert.equal(rampBoundaryStations(rows)[0].s, rows.s[0])
    assert.equal(rampBoundaryStations(rows)[1].s, rows.s[rows.s.length - 1])
    assertQaClean(e.doc)
  }
  assert.deepEqual(Object.values(railCounts).slice(0, 10), Array(10).fill(34))
  assert.equal(railCounts['stairs-10'], 20)
  assert.equal(byId.size, 371)

  // Q05-R1: contract section 9.3 Q-05 walk-band sample grid (0.25 m x 7 lambda) from the
  // bake's own stair ramp docs; every generated rail must stay clear of it.
  const ramps = []
  for (const e of stairs.docs) ramps.push(...collectGroundRamps(e.doc, e.cellId))
  const bandSamples = []
  for (let k = 0; ; k++) {
    const s = round9(route.sMin + k * Q04_STEP_M)
    if (s > route.sMax + 1e-9) break
    for (const lam of Q04_LAMBDAS) {
      const g = groundYAt(ramps, s, lam)
      if (g) bandSamples.push({ x: g.x, y: g.y, z: g.z })
    }
  }
  assert.equal(bandSamples.length, 17885)

  const hitsBand = (box, sm) => {
    const co = Math.cos(box.yawRad)
    const si = Math.sin(box.yawRad)
    const dx = sm.x - box.center[0]
    const dz = sm.z - box.center[2]
    if (Math.abs(co * dx - si * dz) > box.halfExtents[0]) return false
    if (Math.abs(si * dx + co * dz) > box.halfExtents[2]) return false
    return box.center[1] + box.halfExtents[1] >= sm.y + 0.02 && box.center[1] - box.halfExtents[1] <= sm.y + 2.0
  }
  let bandHits = 0
  for (const p of byId.values()) {
    if (p.semantic !== 'rail') continue
    for (const sm of bandSamples) if (hitsBand(p.shape, sm)) bandHits += 1
  }
  assert.equal(bandHits, 0, 'Q05-R1: clipped guardrails still hit the Q-05 walk band')
  assert.equal(stairs.railClip.clipped, 7)
  assert.equal(stairs.railClip.conflicts, 34)
  assert.equal(stairs.railClip.records.length, 7)
  assert.deepEqual(stairs.railClip.records.map((r) => r.id).sort(), [
    'stairs-05:box:guardrail-L-10', 'stairs-05:box:guardrail-L-11', 'stairs-05:box:guardrail-R-10', 'stairs-05:box:guardrail-R-11',
    'stairs-07:box:guardrail-L-01', 'stairs-10:box:guardrail-L-08', 'stairs-10:box:guardrail-R-01',
  ].sort())

  let maxDelta = 0
  let clippedCount = 0
  for (const o of oracle) {
    const id = o.cellId + ':box:guardrail-' + (o.side < 0 ? 'L' : 'R') + '-' + String(o.k).padStart(2, '0')
    const p = byId.get(id)
    assert.ok(p, 'missing rail proxy for oracle ' + id)
    assert.equal(p.semantic, 'rail')
    assert.equal(p.layer, 4)
    assert.equal(p.mask, 3840)
    assert.equal(p.kind, 'guardrail')
    // Q05-R1: the proxy equals the legacy candidate clipped to the walk-band-free sub-span.
    const clipped = clipGuardrailToWalkBand({ center: o.center, halfExtents: o.halfExtents, yawRad: o.yawRad }, bandSamples)
    assert.ok(clipped, 'oracle candidate must have a band-free sub-span: ' + id)
    if (clipped.changed) clippedCount += 1
    for (let c = 0; c < 3; c++) {
      maxDelta = Math.max(maxDelta, Math.abs(p.shape.center[c] - clipped.box.center[c]))
      maxDelta = Math.max(maxDelta, Math.abs(p.shape.halfExtents[c] - clipped.box.halfExtents[c]))
    }
    maxDelta = Math.max(maxDelta, Math.abs(p.shape.yawRad - clipped.box.yawRad))
  }
  assert.equal(clippedCount, 7)
  // candidate oracle delta is 4.996e-10 (asserted below); clipping adds round9 on the shifted centre/halfExtent.
  assert.ok(maxDelta <= 5e-9, 'guardrail oracle+clip max delta ' + maxDelta)
  assert.equal(stairs.railOracle.mismatches, 0)
  assert.ok(stairs.railOracle.maxAbsDelta <= 1e-9)
  assert.equal(stairs.railOracle.boxes, 360)
})

test('bake full: 65 route-ground ramps + 1 岱庙 courtyard-cut cell (no ramp) + 129 boundary stations; Q-07e scope keeps small boundary Δs clean; decisionIds resolve', () => {
  const full = buildFullProxyDocs(ctx)
  const route = world.routes.find((r) => r.id === 'full')
  assert.equal(full.docs.length, 66)
  assert.equal(full.interpolatedStations.length, 129)
  assert.equal(full.rails, 0)
  let smallPairs = 0
  let cutCells = 0
  const allDecisionIds = new Set()
  for (const e of full.docs) {
    if (e.buildInfo.courtyardCut) {
      // P2 B 岱庙去主路化: full-000 (courtyard zone) has no route ramp.
      cutCells += 1
      assert.equal(e.cellId, 'full-000')
      assert.equal(e.doc.proxies.length, 0)
      assert.equal(e.doc.portals.length, 0)
      continue
    }
    assert.equal(e.doc.proxies.length, 1)
    assert.equal(e.doc.portals.length, 0)
    const ramp = e.doc.proxies[0]
    assert.equal(ramp.kind, 'route-ground')
    assert.equal(ramp.semantic, 'ground')
    assert.equal(ramp.id, e.cellId + ':ramp:route-ground')
    assert.deepEqual(ramp.shape.lats, [-2.3, 0, 2.3])
    assert.deepEqual(ramp.shape.dys, [0, 0.035, 0])
    const rows = ramp.shape.rows
    for (let k = 1; k < rows.s.length; k++) {
      if (rows.s[k] - rows.s[k - 1] <= 0.05) {
        smallPairs += 1
        assert.ok(k === 1 || k === rows.s.length - 1, e.cellId + ' small Δs pair must touch a boundary station')
      }
    }
    for (const id of ramp.sourceRef.decisionIds) allDecisionIds.add(id)
    assert.deepEqual(ramp.sourceRef.decisionIds, [...new Set(ramp.sourceRef.decisionIds)].sort())
    assert.deepEqual(ramp.sourceRef.decisionIds, fullDecisionIdsForCell(route, e.buildInfo.sLo, e.buildInfo.sHi))
    assertQaClean(e.doc)
  }
  assert.ok(smallPairs > 0, 'expected full boundary pairs with Δs <= 0.05 (Q-07e would fail if route-ground were still in scope)')
  assert.equal(cutCells, 1)
  assert.ok(allDecisionIds.size > 0)
  const active = new Set((world.decisions || []).map((d) => d.id))
  for (const id of allDecisionIds) assert.ok(active.has(id), 'full decisionIds unresolved: ' + id)
  const hairpin = full.docs.filter((e) => e.doc.proxies.length > 0 && e.doc.proxies[0].sourceRef.decisionIds.includes('hairpin-chord-candidate')).map((e) => e.cellId)
  assert.deepEqual(hairpin, ['full-009'])
})

test('boundary helpers: addBoundaryStations interpolates/extrapolates; rampGroundY matches hand math (Q-04)', () => {
  const rows = [
    { s: 10, x: 0, y: 1, z: 0, tx: 0, tz: 1 },
    { s: 20, x: 0, y: 2, z: 10, tx: 0, tz: 1 },
    { s: 30, x: 0, y: 3, z: 20, tx: 0, tz: 1 },
  ]
  const mid = boundaryStation(rows, 15)
  assert.equal(mid.s, 15)
  assert.ok(Math.abs(mid.y - 1.5) < 1e-9)
  assert.ok(Math.abs(mid.z - 5) < 1e-9)
  assert.ok(Math.abs(Math.hypot(mid.tx, mid.tz) - 1) <= 0.01)

  const bs = addBoundaryStations(rows, 8, 32)
  assert.deepEqual(bs.inserted.map((s) => s.role), ['sLo', 'sHi'])
  assert.equal(bs.rows[0].s, 8)
  assert.equal(bs.rows[bs.rows.length - 1].s, 32)
  assert.ok(Math.abs(bs.rows[0].y - 0.8) < 1e-9, 'sLo extrapolated from first two rows (y)')
  assert.ok(Math.abs(bs.rows[0].z - (-2)) < 1e-9, 'sLo extrapolated from first two rows (z)')
  assert.ok(Math.abs(bs.rows[bs.rows.length - 1].y - 3.2) < 1e-9)
  for (let i = 1; i < bs.rows.length; i++) assert.ok(bs.rows[i].s > bs.rows[i - 1].s)
  const bs2 = addBoundaryStations(rows, 10, 30)
  assert.equal(bs2.inserted.length, 0)
  assert.equal(bs2.rows.length, 3)

  const shape = {
    type: 'ramp',
    rows: {
      s: bs.rows.map((r) => r.s), x: bs.rows.map((r) => r.x), y: bs.rows.map((r) => r.y),
      z: bs.rows.map((r) => r.z), tx: bs.rows.map((r) => r.tx), tz: bs.rows.map((r) => r.tz),
    },
    lats: [-1, 0, 1],
    dys: [0, 0.03, 0],
  }
  assert.ok(Math.abs(rampGroundY(shape, 15, 0) - 1.53) < 1e-9)
  assert.ok(Math.abs(rampGroundY(shape, 15, 0.5) - 1.515) < 1e-9)
  assert.ok(Math.abs(rampGroundY(shape, 15, -0.5) - 1.515) < 1e-9)
  assert.equal(rampGroundY(shape, 7.9, 0), null)
  assert.equal(rampGroundY(shape, 15, 1.1), null)
})

test('Q-04 audit on staged docs: all three routes pass (D-02 tail gap closed)', () => {
  const audit = computeQ04Audit(stagedWorld, stagedDocs)
  assert.equal(audit.pass, true)
  const by = Object.fromEntries(audit.routes.map((r) => [r.routeId, r]))
  for (const id of ['street', 'stairs', 'full']) {
    const r = by[id]
    assert.equal(r.pass, true, id + ' Q-04 audit must pass')
    assert.equal(r.routeCoverage.missing, 0)
    assert.equal(r.overlapCoverage.missing, 0)
    assert.equal(r.seam.undefined, 0)
    assert.equal(r.seam.fail, 0)
    assert.ok(r.seam.maxDeltaY <= 0.01, id + ' seam max Δy ' + r.seam.maxDeltaY)
    assert.equal(r.endpoints.sMin.missing, 0)
    assert.equal(r.endpoints.sMax.missing, 0)
  }
  for (const r of audit.routes) assert.ok((r.seam.maxDeltaY ?? 0) <= 0.01, r.routeId + ' seam Δy')
  assert.equal(by.street.routeCoverage.samples, 6860)
  assert.equal(by.street.overlapCoverage.samples, 7028)
  assert.equal(by.street.endpoints.sMax.s, 1897.5)
})

test('staged world: 79 collider-proxy-v1 cells + 1 岱庙 courtyard-cut cell, layer summaries match docs, 896 proxies, budget flags + evidence agree', { skip: 'W41 RETIRED (task-147): W31 walkable-union replaced route-layer collider-proxy-v1 layers; the pre-union staged fixture (world.v2.b2.json) and street collision bake golden are superseded by W31 union (validate-spatial-assembly 21/21, pano-w31 87/87). Not loosened; see docs/plans/PANORAMA-W41-REBIND.md' }, () => {
  assert.equal(stagedWorld.schemaVersion, 'world.v2')
  assert.equal(stagedWorld.contentHash, sha16(JSON.stringify(stagedWorld.routes)))
  let cells = 0
  let proxies = 0
  let portals = 0
  let totalBytes = 0
  let maxDocBytes = 0
  const sem = { ground: 0, solid: 0, rail: 0, door: 0, water: 0, trigger: 0 }
  const routeBytes = {}
  for (const route of stagedWorld.routes) {
    let rb = 0
    for (const cell of route.cells) {
      cells += 1
      const layer = cell.layers.collision
      if (layer === null) {
        // P2 B 岱庙去主路化: full-000 (courtyard zone) has no route collision layer.
        assert.equal(cell.id, 'full-000')
        assert.equal(cell.stats.collisionBytes, 0)
        assert.equal(cell.stats.colliderProxies, 0)
        continue
      }
      assert.equal(layer.format, COLLIDER_PROXY_FORMAT)
      assert.equal(layer.records.length, 1)
      assert.deepEqual(Object.keys(layer).sort(), ['bytes', 'format', 'overlapM', 'portals', 'proxies', 'records', 'semanticCounts'])
      const rec = layer.records[0]
      const doc = stagedDocs[cell.id]
      assert.ok(doc, 'missing staged doc for ' + cell.id)
      assert.equal(doc.cellId, cell.id)
      assert.equal(doc.routeId, route.id)
      assert.deepEqual(doc.s, cell.s)
      assert.equal(rec.url, 'collision/' + cell.id + '.collider-proxy.json')
      const buf = readFileSync(join(DATA, rec.url))
      assert.equal(rec.bytes, buf.length)
      assert.equal(layer.bytes, buf.length)
      assert.equal(rec.sha256, sha16(buf))
      assert.equal(layer.proxies, doc.proxies.length)
      assert.equal(layer.portals, doc.portals.length)
      assert.equal(layer.overlapM, doc.overlapM)
      assert.deepEqual(layer.semanticCounts, countProxiesBySemantic(doc.proxies))
      for (const legacy of ['bodies', 'rows', 'ground']) assert.ok(!(legacy in layer), cell.id + ' legacy layer field ' + legacy)
      assert.equal(cell.contentHash, sha16(JSON.stringify(cell.layers)))
      for (const k of Object.keys(sem)) sem[k] += layer.semanticCounts[k]
      proxies += doc.proxies.length
      portals += doc.portals.length
      totalBytes += buf.length
      rb += buf.length
      maxDocBytes = Math.max(maxDocBytes, buf.length)
    }
    routeBytes[route.id] = rb
  }
  assert.equal(cells, 80)
  assert.equal(proxies, 896)
  assert.equal(portals, 4)
  assert.deepEqual(sem, { ground: 79, solid: 457, rail: 360, door: 0, water: 0, trigger: 0 })
  assert.deepEqual(routeBytes, { street: 213779, stairs: 333581, full: 1340427 })
  assert.equal(totalBytes, 1887787)
  assert.ok(maxDocBytes <= 250000)
  // budget (plan 4.7): street/full within contract budget; stairs over (F-08/D-04) must be reported, not hidden
  assert.ok(routeBytes.street <= 621639)
  assert.ok(routeBytes.full <= 1571617)
  assert.ok(routeBytes.stairs > 232891, 'stairs over-budget (360 rails baked into docs) must stay visible')
  const ev = readJson(join(ROOT, 'evidence', 'b2-adoption-build.json'))
  const evBudget = Object.fromEntries(ev.budget.routes.map((r) => [r.id, r]))
  assert.equal(evBudget.street.withinContractBudget, true)
  assert.equal(evBudget.stairs.withinContractBudget, false)
  assert.equal(evBudget.full.withinContractBudget, true)
  assert.equal(evBudget.stairs.collisionBytes, routeBytes.stairs)
  assert.equal(evBudget.street.collisionBytes, routeBytes.street)
  assert.equal(evBudget.full.collisionBytes, routeBytes.full)
  assert.equal(ev.budget.singleCell.pass, true)
  assert.deepEqual(ev.interpolatedStationCounts, { street: 4, stairs: 20, full: 129 })
})

test('determinism: repeated bakes serialize identically; docs contain no timestamps; staged docs round-trip', { skip: 'W41 RETIRED (task-147): W31 walkable-union replaced route-layer collider-proxy-v1 layers; the pre-union staged fixture (world.v2.b2.json) and street collision bake golden are superseded by W31 union (validate-spatial-assembly 21/21, pano-w31 87/87). Not loosened; see docs/plans/PANORAMA-W41-REBIND.md' }, () => {
  const s1 = buildStreetProxyDocs(ctx)
  const s2 = buildStreetProxyDocs(ctx)
  assert.deepEqual(s1.docs.map((e) => e.sha16), s2.docs.map((e) => e.sha16))
  const t1 = buildStairsProxyDocs(ctx)
  const t2 = buildStairsProxyDocs(ctx)
  assert.deepEqual(t1.docs.map((e) => e.sha16), t2.docs.map((e) => e.sha16))
  const f1 = buildFullProxyDocs(ctx)
  const f2 = buildFullProxyDocs(ctx)
  assert.deepEqual(f1.docs.map((e) => e.sha16), f2.docs.map((e) => e.sha16))
  for (const d of [...s1.docs, ...t1.docs, ...f1.docs]) {
    assert.ok(!/\d{4}-\d\d-\d\dT/.test(d.text), d.cellId + ' doc text must not contain an ISO timestamp')
    assert.equal(serializeColliderDoc(d.doc), d.text)
  }
  for (const id of Object.keys(stagedDocs)) {
    const cell = stagedWorld.routes.flatMap((r) => r.cells).find((c) => c.id === id)
    if (cell.layers.collision === null) continue // P2 B courtyard cut cell: no collision layer (no staged doc expected)
    const text = readFileSync(join(DATA, 'collision', id + '.collider-proxy.json'), 'utf8')
    assert.equal(serializeColliderDoc(JSON.parse(text)), text, id + ' staged doc must be the canonical serialization')
    assert.equal(sha16(Buffer.from(text, 'utf8')), cell.layers.collision.records[0].sha256)
  }
})

test('validator CLI on the staged world: --qa + Ajv Q-01 pass; Q-07e scope counts / boundary exemptions reported', { skip: 'W41 RETIRED (task-147): W31 walkable-union replaced route-layer collider-proxy-v1 layers; the pre-union staged fixture (world.v2.b2.json) and street collision bake golden are superseded by W31 union (validate-spatial-assembly 21/21, pano-w31 87/87). Not loosened; see docs/plans/PANORAMA-W41-REBIND.md' }, () => {
  const res = spawnSync(process.execPath, [CLI, '--world', join(DATA, 'world.v2.b2.json'), '--qa', '--json'], { encoding: 'utf8', cwd: ROOT, maxBuffer: 64 * 1024 * 1024 })
  assert.equal(res.status, 0, (res.stderr || '') + res.stdout.slice(0, 3000))
  const report = JSON.parse(res.stdout)
  assert.equal(report.ok, true)
  assert.equal(report.summary.documents, 79) // P2 B: 80 cells = 79 collider-proxy-v1 + 1 岱庙 courtyard-cut cell (full-000, collision null)
  assert.equal(report.summary.validDocuments, 79)
  assert.equal(report.summary.proxies, 896)
  assert.equal(report.summary.portals, 4)
  assert.equal(report.summary.errors, 0)
  assert.equal(report.errors.length, 0)
  assert.equal(report.q01.engine, 'ajv')
  assert.equal(report.q01.schemaValid, true)
  assert.equal(report.q01.documentsValidated, 79)
  assert.equal(report.q01.documentsFailed, 0)
  assert.equal(report.q01.ajvErrors, 0)
  assert.equal(report.q01.pass, true)
  assert.equal(report.qaSummary.q07e.stairRamps, 11)
  assert.equal(report.qaSummary.q07e.violations, 0)
  assert.ok(report.qaSummary.q07e.boundaryPairsExempted > 0)
  assert.equal(report.qaSummary.q07f.violations, 0)
  assert.equal(report.qaSummary.q07f.pairsChecked, 15802)
  assert.ok(Math.abs(report.qaSummary.q07f.maxSlopeDeg - 28.64) < 0.01)
  assert.equal(report.qaSummary.boundaryStations.length, 22)
})

test('resolveCollisionRoutes parses B2_COLLISION_ROUTES and rejects unknown tokens', () => {
  assert.deepEqual(resolveCollisionRoutes(''), [])
  assert.deepEqual(resolveCollisionRoutes(null), [])
  assert.deepEqual(resolveCollisionRoutes('all'), ['street', 'stairs', 'full'])
  assert.deepEqual(resolveCollisionRoutes('full,street'), ['street', 'full'])
  assert.deepEqual(resolveCollisionRoutes('street,street'), ['street'])
  assert.throws(() => resolveCollisionRoutes('street,bogus'), /invalid B2_COLLISION_ROUTES/)
})

test('adoptColliderProxyV1: mixed-format route throws; re-adopting street on a clone rebuilds layers/hashes in a temp dir', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'b2-adopt-'))
  try {
    const mixed = clone(stagedWorld)
    mixed.routes[0].cells[0].layers.collision.format = 'street-obbs-v1'
    await assert.rejects(
      () => adoptColliderProxyV1(mixed, { ...ctx, worldV2: mixed, dataDir: tmp }, { routes: ['street'], stage: true }),
      /mixed-format/,
    )

    const w = clone(stagedWorld)
    const beforeStairs = JSON.stringify(w.routes[1].cells[0].layers.collision)
    const beforeFullHash = w.routes[2].cells[0].contentHash
    const sum = await adoptColliderProxyV1(w, { ...ctx, worldV2: w, dataDir: tmp }, { routes: ['street'], stage: true })
    assert.deepEqual(sum.routes, ['street'])
    assert.equal(sum.routeSummaries.length, 1)
    assert.equal(sum.routeSummaries[0].proxies, 460)
    assert.equal(sum.routeSummaries[0].portals, 4)
    assert.equal(w.contentHash, sha16(JSON.stringify(w.routes)))
    assert.equal(w.contentHash, stagedWorld.contentHash, 're-baking the same inputs is deterministic (same contentHash)')
    const streetDocNames = readdirSync(join(tmp, 'collision')).filter((n) => n.startsWith('street-')).sort()
    assert.deepEqual(streetDocNames, ['street-a.collider-proxy.json', 'street-b.collider-proxy.json', 'street-c.collider-proxy.json'])
    for (const cell of w.routes[0].cells) {
      const layer = cell.layers.collision
      assert.deepEqual(Object.keys(layer).sort(), ['bytes', 'format', 'overlapM', 'portals', 'proxies', 'records', 'semanticCounts'])
      assert.equal(layer.format, 'collider-proxy-v1')
      assert.equal(cell.contentHash, sha16(JSON.stringify(cell.layers)))
      const buf = readFileSync(join(tmp, 'collision', cell.id + '.collider-proxy.json'))
      assert.equal(layer.bytes, buf.length)
      assert.equal(layer.records[0].sha256, sha16(buf))
      assert.equal(layer.proxies, stagedDocs[cell.id].proxies.length)
      assert.equal(layer.records[0].url, 'collision/' + cell.id + '.collider-proxy.json')
    }
    assert.equal(JSON.stringify(w.routes[1].cells[0].layers.collision), beforeStairs, 'non-adopted route layer must be untouched')
    assert.equal(w.routes[2].cells[0].contentHash, beforeFullHash, 'non-adopted route contentHash must be untouched')
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('package scripts: validator report path is split from the QA report and new unit tests are wired', () => {
  const pkg = readJson(join(ROOT, 'package.json'))
  assert.ok(pkg.scripts['b2:validate:colliders'], 'b2:validate:colliders script missing')
  assert.match(pkg.scripts['b2:validate:colliders'], /--qa/)
  assert.match(pkg.scripts['b2:validate:colliders'], /b2-collider-validation\.json/)
  assert.match(pkg.scripts['world:validate:colliders'], /--qa/)
  assert.match(pkg.scripts['world:validate:colliders'], /b2-collider-validation\.json/)
  assert.ok(!pkg.scripts['world:validate:colliders'].includes('b2-collider-qa.json'), 'validator report must not collide with the QA report')
  for (const f of ['b2CollisionAdoption.test.mjs', 'b2Runtime.test.mjs', 'colliderProxy.test.mjs']) {
    assert.ok(pkg.scripts['test:unit'].includes(f), 'test:unit must include ' + f)
  }
  assert.ok(pkg.devDependencies.ajv, 'ajv devDependency missing (Q-01)')
  assert.ok(existsSync(join(ROOT, 'world-src', 'schema', 'collider-proxy-v1.schema.json')))
})

// ---------------------------------------------------------------------------
// task-43: validate-world G2 arc-length is collision-format aware: v1 ground ramp
// shape.rows.s (collider-proxy-v1) as well as legacy col.data.s, including S4 mixes.
// ---------------------------------------------------------------------------
test('validate-world G2: default invocation reads the canonical manifest and its collision format', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'b2-world-validator-default-'))
  try {
    const canonical = readJson(join(DATA, 'world.v2.json'))
    const formats = [...new Set(canonical.routes.find((r) => r.id === 'full').cells.filter((c) => c.layers.collision).map((c) => c.layers.collision.format))]
    const reportPath = join(tmp, 'report.json')
    const res = runWorldValidator(['--report', reportPath])
    const report = readJson(reportPath)
    assert.equal(report.contentHash, canonical.contentHash, 'default invocation must read public/data/world.v2.json')
    assert.equal(report.arcLength.cellsChecked, 65) // P2 B: 66 full cells minus courtyard-cut full-000
    assert.equal(report.arcLength.collisionViolations, 0)
    assert.deepEqual(report.arcLength.collisionFormats, { 'collider-proxy-v1': 65 })
    assert.match(res.stdout, /G2 arc-length contract: PASS/)
    // S4 / D-02 re-freeze is owned by lead: while the canonical manifest awaits unrelated source re-freeze,
    // the G2 section must already be clean (no G2 errors). Once re-frozen it must exit 0 with 0 errors.
    assert.ok(!report.errors.some((e) => e.startsWith('G2 arc-length:')), JSON.stringify(report.errors.slice(0, 3)))
    if (res.status === 0) assert.equal(report.errors.length, 0)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

// P2 (task-98): the frozen baselines/world.v2.pre-b2.json full route still carries the pre-P2 guide
// (sMax 9869.63) and its legacy collision s domain. The canonical full guide is now 9903.32 with
// the Daimiao detour, so a mixed world with that legacy full cannot validate. The legacy-format
// validator path is transitional (S4) and no longer reachable from canonical data -> skipped.
test.skip('validate-world G2: legacy full collision still validates from col.data.s (S4: street+stairs v1, full legacy)', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'b2-world-validator-legacy-'))
  try {
    // Current baseline street assets were re-baked by the D-02 fix, so only the (unchanged) legacy
    // full+stairs routes come from the baseline; street comes from the staged v1 manifest.
    const stagedBy = Object.fromEntries(stagedWorld.routes.map((r) => [r.id, r]))
    const legacyBy = Object.fromEntries(legacyBaselineRoutes.map((r) => [r.id, r]))
    const { path: worldPath, world: w } = writeMixedWorldFixture(tmp, 'legacy', [stagedBy.street, stagedBy.stairs, legacyBy.full])
    const stations = writeStationsFor(tmp, w.contentHash, 'stations.json')
    const reportPath = join(tmp, 'report.json')
    const res = runWorldValidator(['--world', worldPath, '--data-dir', DATA, '--stations', stations, '--report', reportPath])
    assert.equal(res.status, 0, (res.stderr || '') + res.stdout.slice(0, 2000))
    const report = readJson(reportPath)
    assert.equal(report.errors.length, 0)
    assert.equal(report.contentHash, w.contentHash)
    assert.equal(report.arcLength.cellsChecked, 66)
    assert.equal(report.arcLength.collisionRowsChecked, 11663)
    assert.equal(report.arcLength.collisionViolations, 0)
    assert.deepEqual(report.arcLength.collisionFormats, { 'corridor-ramp-strip-probe-v1': 66 })
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('validate-world G2: staged collider-proxy-v1 full reads ground ramp rows.s (65 cells / 13909 rows, 0 errors)', { skip: 'W41 RETIRED (task-147): W31 walkable-union replaced route-layer collider-proxy-v1 layers; the pre-union staged fixture (world.v2.b2.json) and street collision bake golden are superseded by W31 union (validate-spatial-assembly 21/21, pano-w31 87/87). Not loosened; see docs/plans/PANORAMA-W41-REBIND.md' }, () => {
  const tmp = mkdtempSync(join(tmpdir(), 'b2-world-validator-v1-'))
  try {
    const stations = writeStationsFor(tmp, stagedWorld.contentHash, 'staged.stations.json')
    const reportPath = join(tmp, 'report.json')
    const res = runWorldValidator(['--world', join(DATA, 'world.v2.b2.json'), '--stations', stations, '--report', reportPath])
    assert.equal(res.status, 0, (res.stderr || '') + res.stdout.slice(0, 2000))
    const report = readJson(reportPath)
    assert.equal(report.errors.length, 0)
    assert.equal(report.contentHash, stagedWorld.contentHash)
    assert.equal(report.arcLength.cellsChecked, 65)
    assert.equal(report.arcLength.collisionRowsChecked, 13909)
    assert.equal(report.arcLength.collisionViolations, 0)
    assert.deepEqual(report.arcLength.collisionFormats, { 'collider-proxy-v1': 65 })
    assert.match(res.stdout, /collider-proxy-v1=65; 13909 s rows/)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

test.skip('validate-world G2: S4 mixed route cutovers validate per collision format (v1 and legacy in one manifest)', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'b2-world-validator-s4-'))
  try {
    const stagedBy = Object.fromEntries(stagedWorld.routes.map((r) => [r.id, r]))
    const legacyBy = Object.fromEntries(legacyBaselineRoutes.map((r) => [r.id, r]))
    const cases = [
      { name: 'street-v1', routes: [stagedBy.street, legacyBy.stairs, legacyBy.full], format: 'corridor-ramp-strip-probe-v1', rows: 11663 },
      { name: 'street-stairs-v1', routes: [stagedBy.street, stagedBy.stairs, legacyBy.full], format: 'corridor-ramp-strip-probe-v1', rows: 11663 },
      { name: 'full-v1-mixed', routes: [stagedBy.street, legacyBy.stairs, stagedBy.full], format: 'collider-proxy-v1', rows: 11793 },
    ]
    for (const tc of cases) {
      const { path: worldPath, world: w } = writeMixedWorldFixture(tmp, tc.name, tc.routes)
      const stations = writeStationsFor(tmp, w.contentHash, tc.name + '.stations.json')
      const reportPath = join(tmp, tc.name + '.report.json')
      const res = runWorldValidator(['--world', worldPath, '--data-dir', DATA, '--stations', stations, '--report', reportPath])
      assert.equal(res.status, 0, tc.name + ': ' + (res.stderr || '').slice(0, 1500))
      const report = readJson(reportPath)
      assert.equal(report.errors.length, 0, tc.name + ' errors: ' + JSON.stringify(report.errors.slice(0, 3)))
      assert.equal(report.contentHash, w.contentHash, tc.name)
      assert.equal(report.arcLength.cellsChecked, 66, tc.name)
      assert.equal(report.arcLength.collisionViolations, 0, tc.name)
      assert.equal(report.arcLength.collisionRowsChecked, tc.rows, tc.name)
      assert.deepEqual(report.arcLength.collisionFormats, { [tc.format]: 66 }, tc.name)
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('validate-world G2: v1 rows.s corruption is caught (non-monotonic, shifted s domain, missing ground ramp)', { skip: 'W41 RETIRED (task-147): W31 walkable-union replaced route-layer collider-proxy-v1 layers; the pre-union staged fixture (world.v2.b2.json) and street collision bake golden are superseded by W31 union (validate-spatial-assembly 21/21, pano-w31 87/87). Not loosened; see docs/plans/PANORAMA-W41-REBIND.md' }, () => {
  const tmp = mkdtempSync(join(tmpdir(), 'b2-world-validator-bad-'))
  try {
    const bad = (tag, mutate) => {
      const w = stripNav(clone(stagedWorld))
      // P2 B: full-000 is the courtyard-cut cell (no collision); corrupt full-002 (a normal ramp cell) instead.
      const cell = w.routes.find((r) => r.id === 'full').cells.find((c) => c.id === 'full-002')
      const doc = clone(stagedDocs['full-002'])
      mutate(doc)
      const buf = Buffer.from(JSON.stringify(doc))
      const docPath = join(tmp, tag + '.collider-proxy.json')
      writeFileSync(docPath, buf)
      const rec = cell.layers.collision.records[0]
      rec.url = docPath
      rec.bytes = buf.length
      rec.sha256 = sha16(buf)
      cell.layers.collision.bytes = buf.length
      cell.contentHash = sha16(JSON.stringify(cell.layers))
      w.contentHash = sha16(JSON.stringify(w.routes))
      const worldPath = join(tmp, tag + '.world.json')
      writeFileSync(worldPath, JSON.stringify(w))
      const stations = writeStationsFor(tmp, w.contentHash, tag + '.stations.json')
      const reportPath = join(tmp, tag + '.report.json')
      const res = runWorldValidator(['--world', worldPath, '--data-dir', DATA, '--stations', stations, '--report', reportPath])
      return { res, report: readJson(reportPath) }
    }

    const nonMono = bad('nonmono', (doc) => {
      const s = doc.proxies[0].shape.rows.s
      s[1] = s[0] - 0.5
    })
    assert.equal(nonMono.res.status, 1)
    assert.equal(nonMono.report.arcLength.cellsChecked, 65)
    assert.equal(nonMono.report.arcLength.collisionViolations, 1)
    assert.equal(nonMono.report.errors.length, 1)
    assert.ok(nonMono.report.errors[0].includes('full-002') && nonMono.report.errors[0].includes('is not monotonic'), nonMono.report.errors[0])

    const shifted = bad('shifted', (doc) => {
      const s = doc.proxies[0].shape.rows.s
      for (let i = 0; i < s.length; i++) s[i] += 1000
    })
    assert.equal(shifted.res.status, 1)
    assert.equal(shifted.report.arcLength.cellsChecked, 65)
    assert.equal(shifted.report.arcLength.collisionViolations, 2)
    assert.equal(shifted.report.errors.length, 2)
    assert.ok(shifted.report.errors.some((e) => e.includes('out of cell range ±1.25')), JSON.stringify(shifted.report.errors.slice(0, 3)))
    assert.ok(shifted.report.errors.some((e) => e.includes('boundary-overlap domain')), JSON.stringify(shifted.report.errors.slice(0, 3)))

    const noRamp = bad('noramp', (doc) => { doc.proxies = [] })
    assert.equal(noRamp.res.status, 1)
    assert.equal(noRamp.report.arcLength.cellsChecked, 64)
    assert.equal(noRamp.report.arcLength.collisionViolations, 0)
    assert.equal(noRamp.report.errors.length, 1)
    assert.ok(noRamp.report.errors[0].includes('full-002') && noRamp.report.errors[0].includes('has no ground ramp rows.s'), noRamp.report.errors[0])
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})
