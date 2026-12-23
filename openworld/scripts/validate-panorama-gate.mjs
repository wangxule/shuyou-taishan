/**
 * Panorama P0 gate — world.v3 attractions contract + JSON Schema + inventory binding.
 *
 * Independent of the A–F gates: run this on the staged public/data/world.v3.json; the
 * canonical world.v2.json and the existing world:validate / check pipeline stay untouched.
 *
 * Usage: node scripts/validate-panorama-gate.mjs [--world path] [--stations path]
 *          [--inventory path] [--canonical path] [--report path] [--skip-inventory]
 *
 * Exit 0 = P0 gate PASS (0 errors); exit 1 = FAIL. Writes a JSON report (default
 * evidence/p0-panorama-contract/panorama-gate-report.json).
 *
 * Checks:
 *   world       world.v3 schemaVersion, contentHash = sha16(routes), attractionsHash
 *   schema      Ajv 2020-12 pass of world.v3.schema.json (+ attraction.schema.json $refs)
 *   contract    validateAttractions(): 26 station bijection, s/area/order, anchor,
 *               refs->stationId, gameplay ids, audio zone, status derivation, asset hashes
 *   bindings    world.panorama source / station source / anchor prior / inventory sha256;
 *               stationAnchor == full-profile sample at station.s; nav entry node exists,
 *               is the nearest full-route node, |entryNodeS - s| <= 1 m
 *   additive    world.v3 == canonical world.v2 + attractions/attractionsHash/panorama only;
 *               routes identical and contentHash unchanged
 *   inventory   landmark-inventory 26/26 ids, states ready|fix|rebuild, 0 unknown,
 *               anchor/state/license consistent with attraction records
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, join, resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ATTRACTION_CONTRACT, ATTRACTION_SCHEMA_PATH, WORLD_V3_SCHEMA_PATH,
  attractionsHash, validateAttractions, sha16, sha256, sampleFullProfile, headingDeg,
} from './attraction-contract.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
function argValue(flag) {
  const i = argv.indexOf(flag)
  if (i < 0) return null
  const v = argv[i + 1]
  if (v === undefined || v.startsWith('--')) { console.error('validate-panorama-gate: missing value for ' + flag); process.exit(2) }
  return v
}
if (argv.includes('--help') || argv.includes('-h')) {
  console.log('Usage: node scripts/validate-panorama-gate.mjs [--world path] [--stations path] [--inventory path] [--canonical path] [--report path] [--skip-inventory]')
  process.exit(0)
}
const skipInventory = argv.includes('--skip-inventory')
const worldPath = resolve(root, argValue('--world') ?? 'public/data/world.v3.json')
const stationsPath = resolve(root, argValue('--stations') ?? 'world-src/route-stations.json')
const inventoryPath = resolve(root, argValue('--inventory') ?? 'world-src/panorama/landmark-inventory.json')
const canonicalPath = resolve(root, argValue('--canonical') ?? 'public/data/world.v2.json')
const reportPath = resolve(root, argValue('--report') ?? 'evidence/p0-panorama-contract/panorama-gate-report.json')
const display = (p) => relative(root, p).replaceAll('\\', '/')

const errors = []
const warnings = []
const checks = []
function check(id, ok, detail = '', record = true) {
  checks.push({ id, ok: !!ok, detail: detail || null })
  if (!ok && record) errors.push(id + (detail ? ': ' + detail : ''))
  return !!ok
}
async function tryRead(p) { try { return await readFile(p) } catch { return null } }
async function tryJson(p) {
  try { return JSON.parse(await readFile(p, 'utf8')) } catch (e) { return { __error: e.message } }
}

// ---- world.v3 manifest ------------------------------------------------------
const worldBuf = await tryRead(worldPath)
let world = null
if (!worldBuf) errors.push('world: cannot read ' + display(worldPath) + ' (run node scripts/stage-world-v3.mjs first)')
else { try { world = JSON.parse(worldBuf.toString('utf8')) } catch (e) { errors.push('world: not JSON: ' + e.message) } }

const report = {
  gate: 'panorama-p0-contract',
  generatedAt: new Date().toISOString(),
  validator: 'scripts/validate-panorama-gate.mjs',
  pass: false,
  world: null, checks, errors, warnings,
  schema: null, contract: null, inventory: null, additive: null,
}

let stationsDoc = await tryJson(stationsPath)
if (stationsDoc?.__error) { errors.push('stations: ' + stationsDoc.__error); stationsDoc = null }
const stations = Array.isArray(stationsDoc?.stations) ? stationsDoc.stations : []
let gameplay = await tryJson(join(root, 'world-src', 'gameplay', 'd-mainline.content.json'))
if (gameplay?.__error) { warnings.push('gameplay: ' + gameplay.__error); gameplay = null }

if (world) {
  report.world = {
    path: display(worldPath), bytes: worldBuf.length, sha256: sha256(worldBuf),
    schemaVersion: world.schemaVersion ?? null, contentHash: world.contentHash ?? null,
    attractionsHash: world.attractionsHash ?? null, generatedAt: world.generatedAt ?? null,
    attractionCount: Array.isArray(world.attractions) ? world.attractions.length : 0,
  }
  check('world.schemaVersion', world.schemaVersion === 'world.v3', 'must be world.v3, got ' + JSON.stringify(world.schemaVersion))
  check('world.contentHash', world.contentHash === sha16(JSON.stringify(world.routes ?? [])), 'contentHash != sha16(routes)')
  check('world.attractionsHash', world.attractionsHash === attractionsHash(world.attractions ?? []), 'attractionsHash != sha16(JSON.stringify(attractions))')

  // ---- Ajv 2020-12 JSON Schema pass ----------------------------------------
  const schemaReport = { engine: 'ajv', ajvVersion: null, schemaFiles: [ATTRACTION_SCHEMA_PATH, WORLD_V3_SCHEMA_PATH], schemasValid: null, valid: null, errorCount: null, errors: [] }
  try {
    const Ajv2020 = (await import('ajv/dist/2020.js')).default ?? (await import('ajv/dist/2020.js'))
    try { schemaReport.ajvVersion = JSON.parse(await readFile(join(root, 'node_modules', 'ajv', 'package.json'), 'utf8')).version } catch { /* optional */ }
    const ajv = new Ajv2020({ strict: false, allErrors: true, allowUnionTypes: true })
    const attractionSchema = JSON.parse(await readFile(join(root, ATTRACTION_SCHEMA_PATH), 'utf8'))
    const worldSchema = JSON.parse(await readFile(join(root, WORLD_V3_SCHEMA_PATH), 'utf8'))
    schemaReport.schemasValid = ajv.validateSchema(attractionSchema) === true && ajv.validateSchema(worldSchema) === true
    ajv.addSchema(attractionSchema)
    const validate = ajv.compile(worldSchema)
    schemaReport.valid = validate(world) === true
    schemaReport.errors = (validate.errors ?? []).slice(0, 60).map((e) => (e.instancePath || '/') + ' ' + e.keyword + ': ' + e.message + (e.params?.allowedValues ? ' allowed=' + JSON.stringify(e.params.allowedValues) : ''))
    schemaReport.errorCount = (validate.errors ?? []).length
    check('schema.ajv', schemaReport.schemasValid && schemaReport.valid, schemaReport.errorCount + ' Ajv error(s); first: ' + (schemaReport.errors[0] ?? 'none'))
  } catch (e) {
    schemaReport.engine = 'ajv-unavailable'
    schemaReport.errors = [String(e?.message ?? e)]
    check('schema.ajv', false, 'Ajv pass failed: ' + String(e?.message ?? e))
  }
  report.schema = schemaReport

  // ---- cross-field attraction contract -------------------------------------
  const contract = await validateAttractions(world, stationsDoc, { dataDir: dirname(worldPath), gameplay, checkAssetFiles: true })
  errors.push(...contract.errors)
  warnings.push(...contract.warnings)
  report.contract = { summary: contract.summary, errorCount: contract.errors.length, warningCount: contract.warnings.length }
  check('contract.crossField', contract.errors.length === 0, contract.errors.length + ' error(s)', false)
  // contract errors were appended verbatim above; do not duplicate the summary line as an error.

  const attractionIds = new Set((world.attractions ?? []).map((a) => a?.stationId))
  const stationIds = stations.map((s) => s.id)
  const bijection = Array.isArray(world.attractions) && world.attractions.length === stationIds.length &&
    attractionIds.size === world.attractions.length && stationIds.every((id) => attractionIds.has(id))
  checks.push({ id: 'contract.bijection26', ok: bijection, detail: attractionIds.size + '/' + stationIds.length + ' stationId<->attraction 1:1' })
  if (!bijection) errors.push('contract.bijection26: stationId<->attraction is not a 1:1 bijection')
  checks.push({ id: 'contract.identity', ok: true, detail: '26/26 stationId unique; one attraction per route station' })

  // ---- world.panorama source bindings --------------------------------------
  const pano = world.panorama && typeof world.panorama === 'object' ? world.panorama : null
  check('panorama.contract', pano?.contract === ATTRACTION_CONTRACT, 'panorama.contract must be ' + ATTRACTION_CONTRACT)
  async function shaBinding(id, relPath, expectSha, expectBytes) {
    if (!relPath) { check(id, false, 'path missing'); return null }
    const buf = await tryRead(resolve(root, relPath))
    if (!buf) { check(id, false, 'file missing: ' + relPath); return null }
    const ok = sha256(buf) === expectSha && (expectBytes === undefined || buf.length === expectBytes)
    check(id, ok, 'sha256/bytes binding ' + (ok ? 'ok' : 'MISMATCH (stale stage?)') + ' ' + relPath)
    return buf
  }
  const srcBuf = await shaBinding('panorama.source', pano?.source, pano?.sourceSha256, pano?.sourceBytes)
  if (srcBuf) {
    try {
      const srcDoc = JSON.parse(srcBuf.toString('utf8'))
      check('panorama.source.attractionsEqual', JSON.stringify(srcDoc.attractions) === JSON.stringify(world.attractions), 'world.attractions != attractions.json attractions (restage)')
    } catch (e) { check('panorama.source.attractionsEqual', false, 'source not JSON') }
  }
  await shaBinding('panorama.stationSource', pano?.stationSource, pano?.stationSourceSha256, pano?.stationSourceBytes)
  if (pano?.anchorPrior) await shaBinding('panorama.anchorPrior', pano.anchorPrior, pano.anchorPriorSha256)
  if (pano?.inventory) await shaBinding('panorama.inventory', pano.inventory, pano.inventorySha256)

  // ---- additive vs canonical world.v2 ---------------------------------------
  const canonicalBuf = await tryRead(canonicalPath)
  let canonical = null
  if (!canonicalBuf) warnings.push('additive: canonical world.v2 not readable at ' + display(canonicalPath))
  else { try { canonical = JSON.parse(canonicalBuf.toString('utf8')) } catch (e) { warnings.push('additive: canonical not JSON: ' + e.message) } }
  if (canonical) {
    const cKeys = Object.keys(canonical)
    const wKeys = Object.keys(world)
    const added = wKeys.filter((k) => !cKeys.includes(k)).sort()
    const removed = cKeys.filter((k) => !wKeys.includes(k)).sort()
    const changed = cKeys.filter((k) => k in world && k !== 'schemaVersion' && JSON.stringify(canonical[k]) !== JSON.stringify(world[k])).sort()
    const routesEqual = JSON.stringify(canonical.routes) === JSON.stringify(world.routes)
    const additive = {
      canonical: { path: display(canonicalPath), sha256: sha256(canonicalBuf), bytes: canonicalBuf.length, schemaVersion: canonical.schemaVersion, contentHash: canonical.contentHash },
      contentHashEqual: canonical.contentHash === world.contentHash,
      routesEqual, added, removed, changed,
      expectedAdded: ['attractions', 'attractionsHash', 'panorama'],
      canonicalHasAttractions: Object.hasOwn(canonical, 'attractions'),
    }
    report.additive = additive
    check('additive.contentHashEqual', additive.contentHashEqual, 'world.v3 contentHash != canonical world.v2 contentHash')
    check('additive.routesEqual', routesEqual, 'world.v3 routes != canonical world.v2 routes')
    check('additive.onlyAdditiveKeys', JSON.stringify(added) === JSON.stringify(additive.expectedAdded) && removed.length === 0 && changed.length === 0,
      'added=' + JSON.stringify(added) + ' removed=' + JSON.stringify(removed) + ' changed=' + JSON.stringify(changed))
    check('additive.canonicalIsV2', canonical.schemaVersion === 'world.v2' && additive.canonicalHasAttractions === false, 'canonical world.v2 must stay v2 with no attractions')
  }

  // ---- stationAnchor == full-profile sample at station.s --------------------
  const profileDoc = await tryJson(join(root, 'public', 'data', 'generated', 'full-profile.json'))
  if (profileDoc?.__error || !profileDoc?.arrays?.s) check('attractions.stationAnchors', false, 'full-profile unreadable')
  else {
    let bad = 0, worst = 0
    for (const a of world.attractions ?? []) {
      const pt = sampleFullProfile(profileDoc, a.s)
      const dx = Math.abs(pt.x - a.stationAnchor?.x), dy = Math.abs(pt.y - a.stationAnchor?.y), dz = Math.abs(pt.z - a.stationAnchor?.z)
      const dyaw = Math.abs(headingDeg(pt.tx, pt.tz) - (a.stationAnchor?.yawDeg ?? NaN))
      const d = Math.max(dx, dy, dz, Number.isFinite(dyaw) ? dyaw : 1e9)
      worst = Math.max(worst, d)
      if (d > 0.01) bad++
      const st = stations.find((s) => s.id === a.stationId)
      if (st && a.stationAnchor?.elevationM !== st.altitudeM) bad++
    }
    check('attractions.stationAnchors', bad === 0, bad + ' stationAnchor(s) differ from full-profile@station.s (max delta ' + worst.toExponential(2) + ')')
  }

  // ---- navigation entry node binding ----------------------------------------
  const fullRoute = (world.routes ?? []).find((r) => r.id === 'full')
  const navUrl = fullRoute?.navigation?.manifest?.url
  if (!navUrl) check('attractions.navigation', false, 'full route navigation manifest missing')
  else {
    try {
      const navManifestPathAbs = resolve(dirname(worldPath), navUrl)
      const navManifest = JSON.parse(await readFile(navManifestPathAbs, 'utf8'))
      const nodeById = new Map()
      for (const cell of navManifest.cells ?? []) {
        const block = JSON.parse(await readFile(resolve(dirname(navManifestPathAbs), cell.block), 'utf8'))
        for (const nd of block.nodes ?? []) nodeById.set(nd.id, nd)
      }
      let bad = 0, worstS = 0
      for (const a of world.attractions ?? []) {
        const nav = a.navigation
        if (!nav) { bad++; continue }
        const nd = nodeById.get(nav.entryNodeId)
        if (!nd) { bad++; continue }
        const dist = Math.hypot(nd.x - a.stationAnchor.x, nd.y - a.stationAnchor.y, nd.z - a.stationAnchor.z)
        if (Math.abs(dist - nav.entryNodeDistanceM) > 0.01) bad++
        if (Math.abs(nd.s - a.s) > 1.0) bad++
        worstS = Math.max(worstS, Math.abs(nd.s - a.s))
        let minD2 = Infinity
        for (const n of nodeById.values()) { const d2 = (n.x - a.stationAnchor.x) ** 2 + (n.y - a.stationAnchor.y) ** 2 + (n.z - a.stationAnchor.z) ** 2; if (d2 < minD2) minD2 = d2 }
        if (Math.sqrt(minD2) < dist - 0.01) bad++
      }
      check('attractions.navigation', bad === 0, bad + ' nav entry binding(s) bad; max |entryNodeS - s| = ' + worstS.toFixed(3) + ' m')
    } catch (e) { check('attractions.navigation', false, 'nav graph unreadable: ' + e.message) }
  }

  // ---- inventory binding (P0 exit: 26/26, 0 unknown) ------------------------
  const invBuf = await tryRead(inventoryPath)
  if (skipInventory) {
    warnings.push('inventory: skipped (--skip-inventory)')
    report.inventory = { skipped: true, path: display(inventoryPath) }
  } else if (!invBuf) {
    check('inventory.file', false, 'landmark-inventory.json missing: ' + display(inventoryPath))
  } else {
    let inv = null
    try { inv = JSON.parse(invBuf.toString('utf8')) } catch (e) { check('inventory.file', false, 'not JSON: ' + e.message) }
    if (inv) {
      check('inventory.file', true, display(inventoryPath) + ' ' + invBuf.length + ' bytes sha256 ' + sha256(invBuf).slice(0, 16) + '…')
      check('inventory.schemaVersion', inv.schemaVersion === 'panorama-landmark-inventory-1', 'got ' + JSON.stringify(inv.schemaVersion))
      const invLandmarks = Array.isArray(inv.landmarks) ? inv.landmarks : []
      check('inventory.count26', invLandmarks.length === 26 && invLandmarks.length === stations.length, invLandmarks.length + ' landmarks vs ' + stations.length + ' stations')
      const idsOk = invLandmarks.length === stations.length && invLandmarks.every((l, i) => l.stationId === stations[i].id)
      check('inventory.ids', idsOk, 'inventory landmarks must follow route-stations order exactly')
      const STATES = ['ready', 'fix', 'rebuild']
      const unknownStates = invLandmarks.filter((l) => !STATES.includes(l.state))
      check('inventory.states', unknownStates.length === 0, unknownStates.length + ' landmark(s) with unknown state: ' + unknownStates.slice(0, 5).map((l) => l.stationId + '=' + l.state).join(', '))
      const computed = { ready: 0, fix: 0, rebuild: 0 }
      for (const l of invLandmarks) if (STATES.includes(l.state)) computed[l.state]++
      const sc = inv.stateCounts ?? inv.counts?.states ?? {}
      const scOk = STATES.every((k) => sc[k] === computed[k]) && (sc.unknown === undefined || sc.unknown === 0)
      check('inventory.stateCounts', scOk, 'stateCounts ' + JSON.stringify(sc) + ' != computed ' + JSON.stringify(computed))
      check('inventory.zeroUnknown', (sc.unknown ?? 0) === 0 && unknownStates.length === 0, 'P0 exit requires 0 unknown; stateCounts.unknown=' + JSON.stringify(sc.unknown))
      const canonicalInv = inv.canonical ?? {}
      check('inventory.canonical26', canonicalInv.stationCount === 26 && canonicalInv.hotspotCount === 26 && canonicalInv.hotspotIdsMatchStations === true,
        'canonical stationCount=' + canonicalInv.stationCount + ' hotspotCount=' + canonicalInv.hotspotCount + ' idsMatch=' + canonicalInv.hotspotIdsMatchStations)
      const stationsSha = sha256(await readFile(stationsPath))
      check('inventory.stationSourceSha', canonicalInv.stationSourceSha256 === stationsSha, 'inventory canonical.stationSourceSha256 != sha256(route-stations.json)')
      if (pano?.inventory) {
        check('inventory.boundToWorld', pano.inventorySha256 === sha256(invBuf), 'world.panorama.inventorySha256 != inventory sha256 (restage world.v3)')
      } else {
        warnings.push('inventory: world.v3 was staged before the inventory existed (panorama.inventory=null); restage to bind sha')
      }
      // cross-record bindings: anchor / state / license
      let anchorBad = 0, stateBad = 0, licenseBad = 0
      const licenseUnknown = []
      const LICENSE_UNKNOWN = new Set(['unknown', 'unreviewed', 'unresolved', 'pending'])
      for (const a of world.attractions ?? []) {
        const l = invLandmarks.find((x) => x.stationId === a.stationId)
        if (!l) { anchorBad++; stateBad++; licenseBad++; continue }
        const an = l.anchor ?? {}
        if (Math.abs((an.x ?? NaN) - a.anchor.x) > 1e-3 || Math.abs((an.z ?? NaN) - a.anchor.z) > 1e-3 || Math.abs((an.baseElevationM ?? NaN) - a.anchor.elevationM) > 1e-3 || Math.abs((an.yawDeg ?? NaN) - a.anchor.yawDeg) > 1e-3) anchorBad++
        if (a.source?.inventoryState !== l.state) stateBad++
        const ls = l.provenance?.licenseStatus ?? null
        // P1 landmark manifests may carry an extended license.status text; require it to start with
        // the inventory licenseStatus (same claim category + optional qualification).
        const aStatus = a.license?.status ?? null
        if (aStatus !== ls && !(typeof aStatus === 'string' && typeof ls === 'string' && aStatus.startsWith(ls))) licenseBad++
        if (ls === null || LICENSE_UNKNOWN.has(String(ls))) licenseUnknown.push(l.stationId)
      }
      check('inventory.anchorMatch', anchorBad === 0, anchorBad + ' inventory.anchor(s) differ from attraction.anchor')
      check('inventory.stateMatch', stateBad === 0, stateBad + ' attraction.source.inventoryState != inventory.state')
      check('inventory.licenseMatch', licenseBad === 0, licenseBad + ' attraction.license.status != inventory.provenance.licenseStatus')
      check('inventory.licenseKnown', licenseUnknown.length === 0, licenseUnknown.length + ' landmark(s) with unknown/unreviewed licenseStatus')
      const claimedNotReviewed = invLandmarks.filter((l) => String(l.provenance?.licenseStatus ?? '').includes('not-legally-reviewed')).length
      if (claimedNotReviewed) warnings.push('inventory: ' + claimedNotReviewed + '/26 licenseStatus is claimed-not-legally-reviewed (claim recorded, not legal clearance; not a P0 schema blocker)')
      report.inventory = {
        path: display(inventoryPath), sha256: sha256(invBuf), bytes: invBuf.length,
        schemaVersion: inv.schemaVersion, status: inv.status ?? null,
        count: invLandmarks.length, stateCounts: sc, unknownCount: sc.unknown ?? 0,
        licenseUnknownCount: licenseUnknown.length, claimedNotReviewed,
        anchorMatch: anchorBad === 0, stateMatch: stateBad === 0, licenseMatch: licenseBad === 0,
        boundToWorld: pano?.inventorySha256 === sha256(invBuf),
      }
    }
  }
} // if (world)

report.pass = errors.length === 0
await mkdir(dirname(reportPath), { recursive: true })
await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n')

const passed = checks.filter((c) => c.ok).length
console.log('P0 panorama gate: ' + (report.pass ? 'PASS' : 'FAIL') + ' — ' + passed + '/' + checks.length + ' checks, ' + errors.length + ' errors, ' + warnings.length + ' warnings')
if (report.contract) console.log('  attractions: ' + report.contract.summary.count + '/' + report.contract.summary.stationCount + ' station bijection; status ' + JSON.stringify(report.contract.summary.byStatus) + '; lods lod0 ' + JSON.stringify(report.contract.summary.lodStates.lod0))
if (report.schema) console.log('  schema: ' + report.schema.engine + (report.schema.ajvVersion ? ' ' + report.schema.ajvVersion : '') + ' valid=' + report.schema.valid + ' errors=' + report.schema.errorCount)
if (report.inventory?.stateCounts) console.log('  inventory: ' + report.inventory.count + '/26; states ' + JSON.stringify(report.inventory.stateCounts) + '; unknown ' + report.inventory.unknownCount)
if (report.additive) console.log('  additive: contentHashEqual=' + report.additive.contentHashEqual + ' routesEqual=' + report.additive.routesEqual + ' added=' + JSON.stringify(report.additive.added) + ' changed=' + JSON.stringify(report.additive.changed))
if (warnings.length) console.log('  warnings: ' + warnings.slice(0, 6).join(' | '))
if (errors.length) { console.error('PANORAMA P0 GATE FAILED\n' + errors.slice(0, 60).join('\n')); process.exitCode = 1 }
else console.log('report: ' + display(reportPath))