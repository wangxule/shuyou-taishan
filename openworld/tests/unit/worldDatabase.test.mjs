/** B3 M4 data tests: canonical streaming contract, WorldDatabase strict queries, validator-grade checks. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WorldDatabase, GATE_LAYERS, validateStreamingContract } from '../../src/world/worldDatabase.ts'
import { WorldStreamer } from '../../src/world/worldStreamer.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const canonical = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v2.json'), 'utf8'))
const alias = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v2.b3.json'), 'utf8'))
const aliasB4 = JSON.parse(readFileSync(resolve(ROOT, 'public/data/world.v2.b4.json'), 'utf8'))
const appTs = readFileSync(resolve(ROOT, 'src/game/app.ts'), 'utf8')
const sha16 = (v) => createHash('sha256').update(v).digest('hex').slice(0, 16)
const clone = (v) => structuredClone(v)
const microtask = () => new Promise((r) => setTimeout(r, 0))

test('B4 S12 canonical manifest: all-route navigation gate is canonical, hash consistent, b3/b4 aliases are mirrors', () => {
  assert.equal(canonical.contentHash, '4997064cd74b8e0d')
  assert.equal(sha16(JSON.stringify(canonical.routes)), canonical.contentHash)
  assert.equal(alias.contentHash, canonical.contentHash)
  assert.equal(aliasB4.contentHash, canonical.contentHash)
  assert.deepEqual(alias.routes, canonical.routes, 'world.v2.b3.json is a byte-identical alias of canonical')
  assert.deepEqual(aliasB4.routes, canonical.routes, 'world.v2.b4.json is a byte-identical alias of canonical')
  const full = canonical.routes.find((r) => r.id === 'full')
  assert.equal(full.navigation.format, 'nav-graph-v1')
  assert.equal(full.cells.filter((c) => c.layers.navigation && c.layers.navigation.format === 'nav-cell-v1').length, 66)
  assert.deepEqual(full.streaming.requiredLayers, ['gameplay', 'collision', 'navigation'])
  assert.equal('legacyRequired' in full.streaming, false)
  const expectedCells = { street: 3, stairs: 11, full: 66 }
  for (const route of canonical.routes) {
    assert.equal(route.streaming.keepBehindM, route.streaming.unloadBehindM)
    assert.equal(route.streaming.maxConcurrent, 2)
    // B4 all-routes: every route is on the navigation gate, no legacy route is left.
    assert.equal(route.navigation.format, 'nav-graph-v1', route.id + ' route.navigation')
    assert.equal(route.navigation.routeId, route.id)
    assert.deepEqual(route.streaming.requiredLayers, ['gameplay', 'collision', 'navigation'])
    assert.equal('legacyRequired' in route.streaming, false)
    assert.equal(route.cells.filter((c) => c.layers.navigation && c.layers.navigation.format === 'nav-cell-v1').length, expectedCells[route.id])
    assert.equal(route.cells.every((c) => c.layers.navigation !== null), true)
  }
})

test('B3 M4: app.ts defaults ALL routes to the WorldStreamer runtime (no legacy loader import)', () => {
  assert.match(appTs, /loadWorldDatabase\('\.\/data\/world\.v2\.json'\)/)
  assert.match(appTs, /loadStreamerZone\(this\.scene, onProgress, route, this\.worldDb, \{/)
  assert.ok(!appTs.includes("from './stairsWorld'"), 'stairsWorld must not be imported by app.ts after M4')
  assert.ok(!appTs.includes("from './streetWorld'"), 'streetWorld must not be imported by app.ts after M4')
  assert.ok(!appTs.includes('world.v2.b3.json'), 'app must load the canonical world.v2.json, not the b3 alias')
})

test('B3 WorldDatabase.cellAtS is strict (no clamping): boundary, sMax, out-of-range, NaN', () => {
  const db = new WorldDatabase(canonical)
  const route = db.route('street')
  assert.equal(db.cellAtS('street', route.sMin)?.id, 'street-a')
  assert.equal(db.cellAtS('street', 1733)?.id, 'street-b') // boundary belongs to the next cell
  assert.equal(db.cellAtS('street', 1732.999)?.id, 'street-a')
  assert.equal(db.cellAtS('street', route.sMax)?.id, 'street-c') // closed right endpoint
  assert.equal(db.cellAtS('street', route.sMax + 0.001), null)
  assert.equal(db.cellAtS('street', route.sMin - 0.001), null)
  assert.equal(db.cellAtS('street', Number.NaN), null)
  assert.equal(db.cellAtS('no-such-route', 1700), null)
  assert.equal(db.cellAtS('stairs', 8251.5)?.id, 'stairs-00')
  assert.equal(db.cellAtS('full', 0)?.id, 'full-000')
  const full = canonical.routes.find((r) => r.id === 'full')
  assert.equal(db.cellAtS('full', full.sMax)?.id, 'full-065')
  assert.equal(db.cellAtS('full', full.sMax + 0.001), null)
})

test('B3 WorldDatabase.cellsInS returns all cells intersecting the s window, sorted', () => {
  const db = new WorldDatabase(canonical)
  assert.deepEqual(db.cellsInS('street', 1762, 1847).map((c) => c.id), ['street-b', 'street-c'])
  assert.deepEqual(db.cellsInS('street', 0, 1), [])
  assert.deepEqual(db.cellsInS('street', 1890, 2000).map((c) => c.id), ['street-c'])
  assert.equal(db.cellsInS('full', 0, 400).length, 2) // P2: full-000 is 0..222.77 after the Daimiao detour -> cells 0 and 1
})

test('B3 WorldDatabase.requiredLayers: canonical all-route navigation gate vs implicit triad default', () => {
  const db = new WorldDatabase(canonical)
  const street = db.route('street')
  assert.deepEqual(db.requiredLayers(street, street.cells[0]), ['gameplay', 'collision', 'navigation'])
  const bare = clone(canonical)
  for (const r of bare.routes) delete r.streaming.requiredLayers
  const bareDb = new WorldDatabase(bare)
  const bareStreet = bareDb.route('street')
  assert.deepEqual(bareDb.requiredLayers(bareStreet, bareStreet.cells[0]), [...GATE_LAYERS])
})

test('B3 WorldDatabase.resolveLayerUrl prefixes the manifest directory (never the page cwd)', () => {
  const db = new WorldDatabase(canonical, { baseUrl: 'https://cdn.example/openworld/data/' })
  assert.equal(db.resolveLayerUrl({ url: 'collision/street-a.collider-proxy.json' }), 'https://cdn.example/openworld/data/collision/street-a.collider-proxy.json')
  assert.equal(db.resolveLayerUrl({ url: 'https://other.example/x.glb' }), 'https://other.example/x.glb')
  assert.equal(new WorldDatabase(canonical).resolveLayerUrl({ url: 'street/cells/street-a.glb' }), './data/street/cells/street-a.glb')
})

test('B4 validateStreamingContract: canonical all-route gate has 0 warnings; a pre-B3 manifest is accepted untouched', () => {
  const warns = validateStreamingContract(canonical)
  assert.deepEqual(warns, [])
  const preB3 = clone(canonical)
  for (const r of preB3.routes) for (const k of ['requiredLayers', 'legacyRequired', 'keepBehindM', 'maxConcurrent', 'visualLookaheadM', 'layerTimeoutMs', 'stallAfterMs', 'evictGraceMs', 'teleportHoldMs', 'retry', 'budgets']) delete r.streaming[k]
  assert.deepEqual(validateStreamingContract(preB3), [])
})

test('B3 validateStreamingContract rejects null required layer, bad maxConcurrent, keepBehind conflict, unknown layer', () => {
  const expectThrow = (mutate, re) => {
    const m = clone(canonical)
    mutate(m.routes[0])
    assert.throws(() => validateStreamingContract(m), re)
  }
  expectThrow((r) => { r.cells[0].layers.gameplay = null }, /missing-required-layer/)
  expectThrow((r) => { r.streaming.maxConcurrent = 4 }, /maxConcurrent/)
  expectThrow((r) => { r.streaming.keepBehindM = 99 }, /keepBehindM/)
  expectThrow((r) => { r.streaming.requiredLayers = ['visual'] }, /include collision/)
  expectThrow((r) => { r.streaming.requiredLayers = ['collision', 'bogus'] }, /unknown layer/)
  expectThrow((r) => { r.streaming.requiredLayers = [] }, /non-empty/)
  expectThrow((r) => { r.streaming.lookaheadM = -1 }, /lookaheadM/)
  expectThrow((r) => { r.streaming.retry = { maxAttempts: 9 } }, /maxAttempts/)
})

test('B3 WorldDatabase + WorldStreamer: all-route requiredLayers gate (W42 triad gameplay+collision+navigation) drives the gate; visual defers; out-of-range is uncovered', async () => {
  const db = new WorldDatabase(canonical)
  const calls = { gameplay: [], collision: [], navigation: [], visual: [] }
  const pending = new Map()
  const loader = (layer, bytes) => ({
    load(input) {
      calls[layer].push(input.cell.id)
      return new Promise((resolve) => pending.set(input.cell.id + '|' + layer, () => resolve({ layer, cellId: input.cell.id, bytes })))
    },
    dispose() {},
  })
  const streamer = new WorldStreamer({
    db,
    loaders: { gameplay: loader('gameplay', 10), collision: loader('collision', 20), navigation: loader('navigation', 30), visual: loader('visual', 100) },
    config: { eventRing: 500, disposeWaitMs: 50 },
  })
  const release = (key) => { const f = pending.get(key); assert.ok(f, 'no pending ' + key); pending.delete(key); f() }
  try {
    const s = 1654.2
    streamer.setAnchor({ kind: 'route', routeId: 'street', s, dirSign: 1 })
    streamer.tick(16)
    // W42 triad gate: gameplay + collision for street-a dispatch first (maxConcurrent 2), navigation follows.
    assert.deepEqual([...calls.gameplay], ['street-a'])
    assert.deepEqual([...calls.collision], ['street-a'])
    assert.deepEqual(calls.navigation, [])
    assert.deepEqual(calls.visual, [])
    assert.equal(streamer.isCovered(s), false)
    assert.deepEqual(streamer.state('street-a').requiredLayers, ['gameplay', 'collision', 'navigation'])
    const gate = streamer.ensure('street-a')
    release('street-a|gameplay')
    await microtask()
    streamer.tick(16)
    assert.deepEqual([...calls.navigation], ['street-a'])
    assert.equal(streamer.isCovered(s), false, 'collision+navigation still pending -> gate closed')
    release('street-a|collision')
    await microtask()
    streamer.tick(16)
    assert.deepEqual(calls.gameplay, ['street-a', 'street-b'])
    assert.equal(streamer.isCovered(s), false, 'navigation still pending -> gate closed')
    release('street-a|navigation')
    await microtask()
    streamer.tick(16)
    await gate
    assert.equal(streamer.isCovered(s), true)
    assert.equal(streamer.isCovered(0), false, 'out-of-range s must not be covered')
    assert.equal(streamer.isCovered(99999), false)
    assert.deepEqual(streamer.state('street-a').requiredLayers, ['gameplay', 'collision', 'navigation'])
    // gate-first: street-b is still an unfinished ahead-gate in the active window -> no visual yet.
    streamer.tick(16)
    assert.deepEqual(calls.visual, [])
    release('street-b|gameplay')
    release('street-b|collision')
    await microtask()
    streamer.tick(16)
    release('street-b|navigation')
    await microtask()
    streamer.tick(16)
    assert.ok(calls.visual.includes('street-a'), 'visual dispatch after required committed')
    assert.equal(streamer.state('street-a').visualReady, false)
    assert.equal(streamer.isCovered(s), true, 'visual presence never participates in the gate')
    release('street-a|visual')
    await microtask()
    assert.equal(streamer.state('street-a').visualReady, true)
  } finally {
    await streamer.dispose()
  }
})
test('B3 complete triad fixture: gameplay+collision+navigation all required before isCovered/ensure resolve', async () => {
  const mkLayer = (bytes) => ({ format: 'fake', bytes, records: [{ url: 'x', bytes, sha256: '0'.repeat(16), schemaVersion: 'fake' }] })
  const layers = { gameplay: mkLayer(1), collision: mkLayer(2), navigation: mkLayer(3), visual: mkLayer(4), audio: null, hlod: null }
  const cell = { id: 'gate-cell', title: 'gate', routeId: 'gate', s: [0, 100], contentHash: 'x', layers, stats: { visualBytes: 4, triangles: 0 } }
  const route = { id: 'gate', title: 'gate', kind: 'route', sMin: 0, sMax: 100, guide: { url: 'x', bytes: 0, sha256: '', schemaVersion: '' }, spawn: { s: 1 }, streaming: { lookaheadM: 10, unloadBehindM: 10, groundOverlapM: 0, requiredLayers: ['gameplay', 'collision', 'navigation'], maxConcurrent: 1 }, cells: [cell] }
  const db = new WorldDatabase({ schemaVersion: 'world.v2', routes: [route] })
  const pending = new Map()
  const order = []
  const loader = (layer) => ({ load(input) { order.push(layer); return new Promise((resolve) => pending.set(layer, () => resolve({ layer }))) }, dispose() {} })
  const streamer = new WorldStreamer({ db, loaders: { gameplay: loader('gameplay'), collision: loader('collision'), navigation: loader('navigation'), visual: loader('visual') }, config: { maxConcurrent: 1, disposeWaitMs: 50 } })
  try {
    streamer.setAnchor({ kind: 'route', routeId: 'gate', s: 5, dirSign: 1 })
    streamer.tick(16)
    assert.deepEqual(order, ['gameplay'])
    let ensured = false
    const gate = streamer.ensure('gate-cell').then(() => { ensured = true })
    assert.equal(streamer.isCovered(5), false)
    pending.get('gameplay')(); await microtask(); streamer.tick(16)
    assert.deepEqual(order, ['gameplay', 'collision'])
    assert.equal(streamer.isCovered(5), false)
    assert.equal(ensured, false)
    pending.get('collision')(); await microtask(); streamer.tick(16)
    assert.deepEqual(order, ['gameplay', 'collision', 'navigation'])
    assert.equal(streamer.isCovered(5), false, 'navigation still missing -> gate closed')
    assert.equal(ensured, false)
    pending.get('navigation')(); await microtask()
    await gate
    assert.equal(ensured, true)
    assert.equal(streamer.isCovered(5), true)
    streamer.tick(16)
    assert.equal(order[3], 'visual', 'visual only after the full triad')
    assert.equal(streamer.isCovered(5), true, 'visual pending does not close the gate')
    // One missing required layer would keep the gate closed (tested via state): all three are ready.
    assert.equal(streamer.state('gate-cell').loaded, true)
    assert.deepEqual(streamer.state('gate-cell').requiredLayers, ['gameplay', 'collision', 'navigation'])
  } finally {
    await streamer.dispose()
  }
})
