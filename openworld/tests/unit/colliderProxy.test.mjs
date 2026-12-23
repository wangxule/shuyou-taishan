import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  COLLIDER_PROXY_SCHEMA_VERSION,
  LAYER,
  CONTACT,
  RAY_MASK,
  SENSOR_MASK,
  SOLID_MASK,
  BLOCKING_MASK,
  SENSOR_CONTACT_MASK,
  SEMANTIC_LAYER,
  SEMANTIC_MASK,
  PORTAL_MIN_WIDTH_M,
  PORTAL_MIN_HEIGHT_M,
  MAX_SLOPE_DEG,
  STAIR_RAMP_KIND,
  CONVEX_MIN_VOLUME_M3,
  validateColliderProxyDocument,
  validateColliderProxyQa,
  parseColliderProxyDocument,
  ColliderProxyValidationError,
  summarizeColliderProxyDocument,
  countProxiesBySemantic,
  boxAabb,
  expandRampGrid,
  convexHullVolume,
  triangleArea,
  contactsMatch,
  isColliderSemantic,
  rampBoundaryStationIndices,
  rampBoundaryStations,
} from '../../src/world/colliderProxy.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')
const CLI = join(ROOT, 'scripts', 'validate-collider-proxy.mjs')

const clone = (v) => JSON.parse(JSON.stringify(v))
const sha16 = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 16)
const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps

function ref(extra = {}) {
  return { sourceId: 'test-source', confidence: 'designed', license: 'MIT-project-original', ...extra }
}

function makeRampShape() {
  return {
    type: 'ramp',
    rows: {
      s: [0, 2, 4],
      x: [0, 0, 0],
      y: [0, 0.3, 0.6],
      z: [0, 2, 4],
      tx: [0, 0, 0],
      tz: [1, 1, 1],
    },
    lats: [-1, 0, 1],
    dys: [0, 0.03, 0],
  }
}

function makePortal(overrides = {}) {
  return {
    id: 'test-portal',
    name: 'Test Portal',
    s: 2,
    sRange: [1, 3],
    clearWidthM: 2,
    clearHeightM: 2.4,
    center: [0, 0, 2],
    yawRad: 0,
    passable: true,
    sourceRef: ref(),
    ...overrides,
  }
}

function makeBoxProxy(overrides = {}) {
  return {
    id: 'test-cell:box:post-1',
    kind: 'post',
    semantic: 'solid',
    layer: 2,
    mask: 3840,
    shape: { type: 'box', center: [1, 1, 1], halfExtents: [0.1, 1, 0.1], yawRad: 0.5 },
    sourceRef: ref(),
    ...overrides,
  }
}

function makeDoc(overrides = {}) {
  return {
    schemaVersion: 'collider-proxy-v1',
    cellId: 'test-cell',
    routeId: 'test-route',
    s: [0, 4],
    units: 'm',
    overlapM: 1.2,
    generator: 'unit-test',
    portals: [makePortal()],
    proxies: [
      {
        id: 'test-cell:ramp:ground',
        kind: 'route-ground',
        semantic: 'ground',
        layer: 1,
        mask: 3840,
        shape: makeRampShape(),
        sourceRef: ref(),
      },
      makeBoxProxy(),
    ],
    ...overrides,
  }
}

function mutated(mutator) {
  const doc = clone(makeDoc())
  mutator(doc)
  return doc
}

function codes(result) {
  return result.errors.map((e) => e.code)
}

function expectIssue(result, code, pathPart) {
  assert.equal(result.ok, false, 'expected validation to fail with ' + code)
  const hit = result.errors.find((e) => e.code === code && (!pathPart || e.path.includes(pathPart)))
  assert.ok(hit, 'expected error ' + code + (pathPart ? ' at path containing ' + pathPart : '') + '; got: ' + JSON.stringify(result.errors.map((e) => e.code + ' @ ' + e.path)))
  return hit
}

function expectClean(result) {
  assert.equal(result.ok, true, 'expected valid document, got: ' + JSON.stringify(result.errors))
  assert.deepEqual(result.errors, [])
  return result
}

/**
 * Build a small world.v2 fixture (one route, docs in s order) under <root>/data and return
 * { worldPath, dataDir, rootDir }. Every document gets a correct collision layer envelope.
 */
function writeWorldFixture(rootDir, docs, extra = {}) {
  const dataDir = join(rootDir, 'data')
  mkdirSync(join(dataDir, 'collision'), { recursive: true })
  const cells = []
  for (const doc of docs) {
    const buf = Buffer.from(JSON.stringify(doc, null, 2) + '\n')
    const url = 'collision/' + doc.cellId + '.collider-proxy.json'
    writeFileSync(join(dataDir, url), buf)
    const layer = {
      format: 'collider-proxy-v1',
      bytes: buf.length,
      records: [{ schemaVersion: 'collider-proxy-v1', url, bytes: buf.length, sha256: sha16(buf) }],
      proxies: doc.proxies.length,
      semanticCounts: countProxiesBySemantic(doc.proxies),
      portals: doc.portals.length,
      overlapM: doc.overlapM,
      ...(extra.layerExtra ?? {}),
    }
    const cell = { id: doc.cellId, routeId: doc.routeId, s: doc.s, layers: { collision: layer } }
    cell.contentHash = sha16(JSON.stringify(cell.layers))
    cells.push(cell)
  }
  const route = {
    id: docs[0].routeId,
    sMin: docs[0].s[0],
    sMax: docs[docs.length - 1].s[1],
    streaming: { groundOverlapM: docs[0].overlapM },
    cells,
  }
  const routes = [route]
  const world = {
    schemaVersion: 'world.v2',
    worldId: 'test-world',
    contentHash: sha16(JSON.stringify(routes)),
    routes,
    sources: [{ id: 'test-source', path: 'sources.json', confidence: 'designed', license: 'MIT-project-original' }],
    decisions: [],
    ...(extra.world ?? {}),
  }
  const worldPath = join(dataDir, 'world.v2.json')
  writeFileSync(worldPath, JSON.stringify(world, null, 2) + '\n')
  writeFileSync(join(rootDir, 'sources.json'), JSON.stringify({ a: { b: 1 } }))
  return { worldPath, dataDir, rootDir, world }
}

function runCli(args, options = {}) {
  const res = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', cwd: options.cwd ?? ROOT, maxBuffer: 32 * 1024 * 1024 })
  return res
}

// ---------------------------------------------------------------------------
// 1. Frozen constants / contact filter truth table
// ---------------------------------------------------------------------------

test('contract constants: semantic layer/mask and contact channels are frozen', () => {
  assert.equal(COLLIDER_PROXY_SCHEMA_VERSION, 'collider-proxy-v1')
  assert.deepEqual(LAYER, { ground: 1, solid: 2, rail: 4, door: 8, water: 16, trigger: 32 })
  assert.deepEqual(CONTACT, { player: 0x100, npc: 0x200, camera: 0x400, probe: 0x800 })
  assert.equal(RAY_MASK, 0x000f)
  assert.equal(SENSOR_MASK, 0x0030)
  assert.equal(SOLID_MASK, 0x000e)
  assert.equal(BLOCKING_MASK, 3840)
  assert.equal(SENSOR_CONTACT_MASK, 768)
  assert.deepEqual(SEMANTIC_LAYER, { ground: 1, solid: 2, rail: 4, door: 8, water: 16, trigger: 32 })
  assert.deepEqual(SEMANTIC_MASK, { ground: 3840, solid: 3840, rail: 3840, door: 3840, water: 768, trigger: 768 })
  assert.equal(PORTAL_MIN_WIDTH_M, 1.5)
  assert.equal(PORTAL_MIN_HEIGHT_M, 2.0)
  assert.equal(MAX_SLOPE_DEG, 50)
  assert.equal(CONVEX_MIN_VOLUME_M3, 1e-4)
})

test('contactsMatch implements the §5.3 two-way masking truth table', () => {
  const player = { layer: CONTACT.player, mask: RAY_MASK }
  const camera = { layer: CONTACT.camera, mask: RAY_MASK }
  const probe = { layer: CONTACT.probe, mask: RAY_MASK }
  const ground = { layer: LAYER.ground, mask: BLOCKING_MASK }
  const solid = { layer: LAYER.solid, mask: BLOCKING_MASK }
  const rail = { layer: LAYER.rail, mask: BLOCKING_MASK }
  const door = { layer: LAYER.door, mask: BLOCKING_MASK }
  const water = { layer: LAYER.water, mask: SENSOR_CONTACT_MASK }
  const trigger = { layer: LAYER.trigger, mask: SENSOR_CONTACT_MASK }
  const sensorQuery = { layer: CONTACT.player, mask: SENSOR_MASK }

  assert.equal(contactsMatch(player, ground), true)
  assert.equal(contactsMatch(player, solid), true)
  assert.equal(contactsMatch(player, rail), true)
  assert.equal(contactsMatch(player, door), true)
  assert.equal(contactsMatch(player, water), false) // player physics collidesWith=0xF, sensor excluded
  assert.equal(contactsMatch(player, trigger), false)
  assert.equal(contactsMatch(camera, water), false)
  assert.equal(contactsMatch(probe, ground), true)
  assert.equal(contactsMatch(probe, solid), true)
  assert.equal(contactsMatch(probe, water), false)
  assert.equal(contactsMatch(ground, solid), false) // static-static never collide
  assert.equal(contactsMatch(solid, rail), false)
  assert.equal(contactsMatch(sensorQuery, water), true) // sensor overlap query uses collideWith=0x30
  assert.equal(contactsMatch(sensorQuery, trigger), true)
  assert.equal(contactsMatch(sensorQuery, ground), false)
})

// ---------------------------------------------------------------------------
// 2. Happy path: valid document, parse, summary
// ---------------------------------------------------------------------------

test('valid collider-proxy document passes structural validation with no warnings', () => {
  const doc = makeDoc()
  const result = validateColliderProxyDocument(doc)
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.warnings, [])
  assert.equal(result.ok, true)
})

test('parseColliderProxyDocument accepts an object or JSON text and returns the typed document', () => {
  const doc = makeDoc()
  const fromObject = parseColliderProxyDocument(doc)
  assert.equal(fromObject.cellId, 'test-cell')
  assert.equal(fromObject.proxies.length, 2)
  const fromText = parseColliderProxyDocument(JSON.stringify(doc))
  assert.deepEqual(fromText, doc)
})

test('parseColliderProxyDocument throws ColliderProxyValidationError on invalid JSON and invalid documents', () => {
  assert.throws(() => parseColliderProxyDocument('{not json'), (err) => {
    assert.ok(err instanceof ColliderProxyValidationError)
    assert.equal(err.name, 'ColliderProxyValidationError')
    assert.equal(err.errors[0].code, 'invalid_json')
    return true
  })
  const bad = mutated((d) => { d.units = 'ft' })
  assert.throws(() => parseColliderProxyDocument(bad), (err) => {
    assert.ok(err instanceof ColliderProxyValidationError)
    assert.ok(err.errors.some((e) => e.code === 'invalid_const' && e.path === '/units'))
    return true
  })
})

test('summaries count semantic/shape/trimesh totals', () => {
  const s = summarizeColliderProxyDocument(makeDoc())
  assert.equal(s.cellId, 'test-cell')
  assert.equal(s.routeId, 'test-route')
  assert.deepEqual(s.s, [0, 4])
  assert.equal(s.proxies, 2)
  assert.equal(s.portals, 1)
  assert.deepEqual(s.semanticCounts, { ground: 1, solid: 1, rail: 0, door: 0, water: 0, trigger: 0 })
  assert.deepEqual(s.shapeCounts, { box: 1, cylinder: 0, capsule: 0, convex: 0, ramp: 1, trimesh: 0 })
  assert.equal(s.trimeshProxies, 0)
  assert.equal(s.trimeshTriangles, 0)
  assert.deepEqual(countProxiesBySemantic([{ semantic: 'rail' }, { semantic: 'rail' }, { semantic: 'ground' }]), { ground: 1, solid: 0, rail: 2, door: 0, water: 0, trigger: 0 })
  assert.equal(isColliderSemantic('ground'), true)
  assert.equal(isColliderSemantic('floor'), false)
})

// ---------------------------------------------------------------------------
// 3. Top-level structural validation (schema-equivalent, no Ajv)
// ---------------------------------------------------------------------------

test('top-level required/const/range/pattern constraints are enforced', () => {
  const cases = [
    ['schemaVersion wrong', (d) => { d.schemaVersion = 'collider-proxy-v2' }, 'invalid_const', '/schemaVersion'],
    ['units wrong', (d) => { d.units = 'ft' }, 'invalid_const', '/units'],
    ['unknown top-level field', (d) => { d.extra = 1 }, 'unknown_property', '/extra'],
    ['missing proxies', (d) => { delete d.proxies }, 'missing_required', '/proxies'],
    ['missing portals', (d) => { delete d.portals }, 'missing_required', '/portals'],
    ['missing overlapM', (d) => { delete d.overlapM }, 'missing_required', '/overlapM'],
    ['s reversed', (d) => { d.s = [4, 0] }, 'invalid_range', '/s'],
    ['s wrong length', (d) => { d.s = [0] }, 'expected_span', '/s'],
    ['cellId bad pattern', (d) => { d.cellId = 'bad cell' }, 'pattern_mismatch', '/cellId'],
    ['routeId bad pattern', (d) => { d.routeId = '-bad' }, 'pattern_mismatch', '/routeId'],
    ['overlapM above max', (d) => { d.overlapM = 9 }, 'out_of_range', '/overlapM'],
    ['overlapM negative', (d) => { d.overlapM = -1 }, 'out_of_range', '/overlapM'],
    ['generator empty', (d) => { d.generator = '' }, 'string_length', '/generator'],
    ['notes not an array', (d) => { d.notes = 'x' }, 'expected_array', '/notes'],
    ['notes too many', (d) => { d.notes = Array(33).fill('x') }, 'too_many_items', '/notes'],
    ['proxies empty', (d) => { d.proxies = [] }, 'too_few_items', '/proxies'],
    ['portals not an array', (d) => { d.portals = {} }, 'expected_array', '/portals'],
    ['proxy missing mask', (d) => { delete d.proxies[1].mask }, 'missing_required', '/proxies/1/mask'],
    ['proxy unknown property', (d) => { d.proxies[1].transform = {} }, 'unknown_property', '/proxies/1/transform'],
    ['proxy kind invalid', (d) => { d.proxies[1].kind = 'POST' }, 'pattern_mismatch', '/proxies/1/kind'],
    ['proxy notes too long', (d) => { d.proxies[1].notes = 'x'.repeat(401) }, 'string_length', '/proxies/1/notes'],
  ]
  for (const [name, mut, code, pathPart] of cases) {
    const result = validateColliderProxyDocument(mutated(mut))
    expectIssue(result, code, pathPart)
  }
  // non-object roots
  for (const root of [null, 42, 'text', []]) {
    const r = validateColliderProxyDocument(root)
    assert.equal(r.ok, false)
    assert.equal(r.errors[0].code, 'expected_object')
  }
})

test('non-finite numbers are rejected even when JSON would not contain them', () => {
  const doc = makeDoc()
  doc.proxies[1].shape.center[1] = NaN
  doc.proxies[1].shape.halfExtents[0] = Infinity
  doc.overlapM = NaN
  const result = validateColliderProxyDocument(doc)
  assert.equal(result.ok, false)
  assert.ok(result.errors.some((e) => e.code === 'expected_number' && e.path.includes('/shape/center')))
  assert.ok(result.errors.some((e) => e.code === 'expected_number' && e.path.includes('/shape/halfExtents')))
  assert.ok(result.errors.some((e) => e.code === 'expected_number' && e.path === '/overlapM'))
})

test('validator never throws on wildly malformed input', () => {
  const weird = [
    null, undefined, 1, 'x', [], [1],
    { proxies: [null, 42, 'x', { shape: null }], portals: [null, {}], s: 'x', overlapM: 'x', notes: [1] },
    { ...makeDoc(), proxies: [{ ...makeDoc().proxies[0], shape: { type: 'ramp', rows: null, lats: 'x', dys: {} } }] },
    { ...makeDoc(), proxies: [{ ...makeDoc().proxies[1], shape: { type: 'trimesh', vertices: 'x', indices: [null, [1, 'a']] } }] },
  ]
  for (const v of weird) assert.doesNotThrow(() => validateColliderProxyQa(v))
})

test('url / glb / gltf keys are rejected explicitly (N1 / Q-10)', () => {
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].url = 'https://example.test/model.glb' })), 'forbidden_key', '/proxies/1/url')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].shape.glbUrl = 'x' })), 'forbidden_key', '/proxies/1/shape/glbUrl')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.portals[0].gltf = 'x' })), 'forbidden_key', '/portals/0/gltf')
})

// ---------------------------------------------------------------------------
// 4. semantic / layer / mask mapping
// ---------------------------------------------------------------------------

test('every semantic maps to its canonical layer and mask; mismatches are rejected', () => {
  for (const semantic of ['ground', 'solid', 'rail', 'door', 'water', 'trigger']) {
    const doc = makeDoc()
    doc.proxies = [makeBoxProxy({ semantic, layer: SEMANTIC_LAYER[semantic], mask: SEMANTIC_MASK[semantic] })]
    if (semantic === 'door') doc.proxies[0].portalId = 'test-portal'
    expectClean(validateColliderProxyDocument(doc))
  }
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].layer = 1 })), 'semantic_layer_mismatch', '/proxies/1/layer')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].mask = 768 })), 'semantic_mask_mismatch', '/proxies/1/mask')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[0].layer = 4 })), 'semantic_layer_mismatch', '/proxies/0/layer')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[0].mask = 768 })), 'semantic_mask_mismatch', '/proxies/0/mask')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].layer = 3 })), 'invalid_enum', '/proxies/1/layer')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].mask = 1 })), 'invalid_enum', '/proxies/1/mask')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].semantic = 'floor' })), 'invalid_enum', '/proxies/1/semantic')
  // water/trigger use the sensor mask (768) and layer 16/32
  const water = makeDoc()
  water.proxies[1] = makeBoxProxy({ id: 'test-cell:box:water', semantic: 'water', layer: 16, mask: 768 })
  expectClean(validateColliderProxyDocument(water))
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[0].semantic = 'water' })), 'semantic_layer_mismatch', '/proxies/0/layer')
})

// ---------------------------------------------------------------------------
// 5. portal references for door proxies, duplicate ids
// ---------------------------------------------------------------------------

test('door proxies require portalId that resolves inside the same document', () => {
  const door = () => makeBoxProxy({ id: 'test-cell:door:post', semantic: 'door', layer: 8, mask: 3840 })
  // valid door (portalId added)
  const ok = makeDoc()
  ok.proxies[1] = { ...door(), portalId: 'test-portal' }
  expectClean(validateColliderProxyDocument(ok))

  const missing = makeDoc()
  missing.proxies[1] = door()
  expectIssue(validateColliderProxyDocument(missing), 'door_portal_missing', '/proxies/1/portalId')

  const dangling = makeDoc()
  dangling.proxies[1] = { ...door(), portalId: 'nope' }
  expectIssue(validateColliderProxyDocument(dangling), 'portal_ref_not_found', '/proxies/1/portalId')

  const noPortal = makeDoc()
  noPortal.portals = []
  noPortal.proxies[1] = { ...door(), portalId: 'test-portal' }
  expectIssue(validateColliderProxyDocument(noPortal), 'portal_ref_not_found', '/proxies/1/portalId')

  // portalId on a non-door proxy is allowed by the schema but warned about
  const nonDoor = makeDoc()
  nonDoor.proxies[1].portalId = 'test-portal'
  const r = validateColliderProxyDocument(nonDoor)
  assert.equal(r.ok, true)
  assert.ok(r.warnings.some((w) => w.code === 'portal_id_on_non_door'))
})

test('duplicate proxy ids and duplicate portal ids are rejected', () => {
  const dupProxy = mutated((d) => { d.proxies[1].id = d.proxies[0].id })
  expectIssue(validateColliderProxyDocument(dupProxy), 'duplicate_proxy_id', '/proxies/1/id')

  const dupPortal = mutated((d) => { d.portals.push({ ...clone(d.portals[0]) }) })
  expectIssue(validateColliderProxyDocument(dupPortal), 'duplicate_portal_id', '/portals/1/id')

  const twoPortals = mutated((d) => { d.portals.push(makePortal({ id: 'test-portal-2', sRange: [0.5, 1.5] })) })
  expectClean(validateColliderProxyDocument(twoPortals))
})

// ---------------------------------------------------------------------------
// 6. Box / cylinder / capsule geometry
// ---------------------------------------------------------------------------

test('box: positive halfExtents and yawRad in [-π, π] are enforced', () => {
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].shape.halfExtents[0] = 0 })), 'must_be_positive', '/proxies/1/shape/halfExtents/0')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].shape.halfExtents[1] = -1 })), 'must_be_positive', '/proxies/1/shape/halfExtents/1')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].shape.yawRad = 3.2 })), 'out_of_range', '/proxies/1/shape/yawRad')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].shape.yawRad = -3.2 })), 'out_of_range', '/proxies/1/shape/yawRad')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].shape.extra = 1 })), 'unknown_property', '/proxies/1/shape/extra')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].shape.center = [1, 2] })), 'expected_vec3', '/proxies/1/shape/center')
  expectIssue(validateColliderProxyDocument(mutated((d) => { delete d.proxies[1].shape.yawRad })), 'missing_required', '/proxies/1/shape/yawRad')
  expectClean(validateColliderProxyDocument(mutated((d) => { d.proxies[1].shape.yawRad = Math.PI })))
  expectClean(validateColliderProxyDocument(mutated((d) => { d.proxies[1].shape.yawRad = -Math.PI })))
})

test('boxAabb matches the §4.3 yaw formula', () => {
  const zero = boxAabb({ center: [10, 20, 30], halfExtents: [1, 2, 3], yawRad: 0 })
  assert.deepEqual(zero.min, [9, 18, 27])
  assert.deepEqual(zero.max, [11, 22, 33])

  // yaw = π/2: ex = hz, ez = hx
  const quarter = boxAabb({ center: [10, 20, 30], halfExtents: [1, 2, 3], yawRad: Math.PI / 2 })
  assert.ok(close(quarter.min[0], 7) && close(quarter.max[0], 13))
  assert.ok(close(quarter.min[2], 29) && close(quarter.max[2], 31))
  assert.equal(quarter.min[1], 18)
  assert.equal(quarter.max[1], 22)

  // 45°: a unit square box expands to ±√2 on x/z
  const diag = boxAabb({ center: [0, 0, 0], halfExtents: [1, 1, 1], yawRad: Math.PI / 4 })
  assert.ok(close(diag.min[0], -Math.SQRT2, 1e-12) && close(diag.max[2], Math.SQRT2, 1e-12))

  // contract §11.1 example values: aabb stays symmetric around the center
  const sample = boxAabb({ center: [-233.992, 238.193, -1729.069], halfExtents: [0.06, 1.08, 0.06], yawRad: 1.911294 })
  for (let k = 0; k < 3; k++) assert.ok(close((sample.min[k] + sample.max[k]) / 2, [-233.992, 238.193, -1729.069][k], 1e-9))
  assert.ok(close(sample.max[1] - sample.min[1], 2.16, 1e-12))
})

test('cylinder: radius/height must be positive', () => {
  const cyl = mutated((d) => { d.proxies[1].shape = { type: 'cylinder', center: [1, 1, 1], radius: 0.15, height: 2 } })
  expectClean(validateColliderProxyDocument(cyl))
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].shape = { type: 'cylinder', center: [1, 1, 1], radius: 0, height: 2 } })), 'out_of_range', '/proxies/1/shape/radius')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].shape = { type: 'cylinder', center: [1, 1, 1], radius: 0.15, height: -2 } })), 'out_of_range', '/proxies/1/shape/height')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].shape = { type: 'cylinder', center: [1, 1, 1], radius: 0.15 } })), 'missing_required', '/proxies/1/shape/height')
})

test('capsule: radius positive and |b−a| > 0', () => {
  const cap = mutated((d) => { d.proxies[1].shape = { type: 'capsule', a: [0, 0, 0], b: [0, 2.5, 0], radius: 0.18 } })
  expectClean(validateColliderProxyDocument(cap))
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].shape = { type: 'capsule', a: [0, 0, 0], b: [0, 0, 0], radius: 0.18 } })), 'capsule_zero_length', '/proxies/1/shape/b')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].shape = { type: 'capsule', a: [0, 0, 0], b: [0, 2, 0], radius: 0 } })), 'out_of_range', '/proxies/1/shape/radius')
})

// ---------------------------------------------------------------------------
// 7. convex hull volume (§4.4 / §4.7)
// ---------------------------------------------------------------------------

const TETRA = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]]
const CUBE = []
for (const x of [0, 1]) for (const y of [0, 1]) for (const z of [0, 1]) CUBE.push([x, y, z])

test('convexHullVolume computes known hull volumes and handles degenerate sets', () => {
  assert.ok(close(convexHullVolume(TETRA), 1 / 6, 1e-12))
  assert.ok(close(convexHullVolume(CUBE), 1, 1e-12))
  assert.ok(close(convexHullVolume([CUBE[7], CUBE[0], CUBE[3], CUBE[5], CUBE[4], CUBE[1], CUBE[6], CUBE[2]]), 1, 1e-12))
  assert.ok(close(convexHullVolume([...CUBE, [0.5, 0.5, 0.5]]), 1, 1e-12), 'interior points must not change the hull volume')
  assert.ok(close(convexHullVolume([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]), 4 / 3, 1e-12))
  assert.equal(convexHullVolume([[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]]), 0, 'coplanar points have zero volume')
  assert.equal(convexHullVolume([[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0]]), 0, 'collinear points have zero volume')
  assert.equal(convexHullVolume([[0, 0, 0], [1, 0, 0], [0, 1, 0]]), 0, 'fewer than 4 points have zero volume')
  // dense points on the boundary of a cube still give volume 1 (coplanar handling)
  const dense = []
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) for (let k = 0; k <= 4; k++) {
    if (i === 0 || i === 4 || j === 0 || j === 4 || k === 0 || k === 4) dense.push([i / 4, j / 4, k / 4])
  }
  assert.ok(close(convexHullVolume(dense), 1, 1e-9))
  assert.ok(close(triangleArea([0, 0, 0], [1, 0, 0], [0, 1, 0]), 0.5, 1e-15))
})

test('convex shape: valid tetra passes; coplanar and tiny hulls are rejected', () => {
  const tetra = mutated((d) => { d.proxies[1].shape = { type: 'convex', points: clone(TETRA) } })
  expectClean(validateColliderProxyDocument(tetra))

  const coplanar = mutated((d) => { d.proxies[1].shape = { type: 'convex', points: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]] } })
  expectIssue(validateColliderProxyDocument(coplanar), 'convex_coplanar', '/proxies/1/shape')

  const tiny = mutated((d) => { d.proxies[1].shape = { type: 'convex', points: TETRA.map((p) => p.map((v) => v * 0.05)) } })
  expectIssue(validateColliderProxyDocument(tiny), 'convex_volume_too_small', '/proxies/1/shape')

  const few = mutated((d) => { d.proxies[1].shape = { type: 'convex', points: TETRA.slice(0, 3) } })
  expectIssue(validateColliderProxyDocument(few), 'too_few_items', '/proxies/1/shape')

  const many = mutated((d) => { d.proxies[1].shape = { type: 'convex', points: Array.from({ length: 65 }, (_, i) => (i < 4 ? TETRA[i] : [0, 0, 0])) } })
  expectIssue(validateColliderProxyDocument(many), 'too_many_items', '/proxies/1/shape')

  const collinear = mutated((d) => { d.proxies[1].shape = { type: 'convex', points: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0]] } })
  expectIssue(validateColliderProxyDocument(collinear), 'convex_coplanar', '/proxies/1/shape')
})

// ---------------------------------------------------------------------------
// 8. ramp preconditions (§4.5 / §4.7)
// ---------------------------------------------------------------------------

test('ramp: equal-length columns, strictly increasing s, Δs <= 5, unit tangents', () => {
  const rows = (d) => d.proxies[0].shape.rows
  expectIssue(validateColliderProxyDocument(mutated((d) => { rows(d).x = [0, 0] })), 'ramp_rows_length_mismatch', '/proxies/0/shape/rows')
  expectIssue(validateColliderProxyDocument(mutated((d) => { rows(d).s = [0, 2, 2] })), 'ramp_s_not_increasing', '/proxies/0/shape/rows/s/2')
  expectIssue(validateColliderProxyDocument(mutated((d) => { rows(d).s = [0, 2, 10] })), 'ramp_s_step_too_large', '/proxies/0/shape/rows/s/2')
  expectIssue(validateColliderProxyDocument(mutated((d) => { rows(d).tx = [2, 0, 0] })), 'ramp_tangent_not_unit', '/proxies/0/shape/rows/tx/0')
  expectIssue(validateColliderProxyDocument(mutated((d) => { delete rows(d).tz })), 'missing_required', '/proxies/0/shape/rows/tz')
  expectIssue(validateColliderProxyDocument(mutated((d) => { rows(d).bogus = [1, 2, 3] })), 'unknown_property', '/proxies/0/shape/rows/bogus')

  // tangent tolerance: |hypot(tx,tz)-1| <= 0.01 passes; 0.02 fails
  expectClean(validateColliderProxyDocument(mutated((d) => { rows(d).tx = [0.009, 0.009, 0.009] })))
  expectIssue(validateColliderProxyDocument(mutated((d) => { rows(d).tx = [0.2, 0, 0] })), 'ramp_tangent_not_unit', '/proxies/0/shape/rows/tx/0')

  // Δs exactly 5 is allowed
  const edge = mutated((d) => {
    d.proxies[0].shape = { type: 'ramp', rows: { s: [0, 5], x: [0, 0], y: [0, 0], z: [0, 5], tx: [0, 0], tz: [1, 1] }, lats: [-1, 0, 1], dys: [0, 0, 0] }
  })
  expectClean(validateColliderProxyDocument(edge))
})

test('ramp: lats/dys length and monotonicity, bounds, and vertical-riser rejection', () => {
  const shape = (d) => d.proxies[0].shape
  expectIssue(validateColliderProxyDocument(mutated((d) => { shape(d).lats = [1, 1, 2] })), 'ramp_lats_not_increasing', '/proxies/0/shape/lats/1')
  expectIssue(validateColliderProxyDocument(mutated((d) => { shape(d).dys = [0, 0.03] })), 'ramp_lats_dys_length_mismatch', '/proxies/0/shape')
  expectIssue(validateColliderProxyDocument(mutated((d) => { shape(d).lats = [-31, 0, 1] })), 'ramp_lat_out_of_range', '/proxies/0/shape/lats/0')
  expectIssue(validateColliderProxyDocument(mutated((d) => { shape(d).dys = [0, 6, 0] })), 'ramp_dy_out_of_range', '/proxies/0/shape/dys/1')
  expectIssue(validateColliderProxyDocument(mutated((d) => { shape(d).lats = [0] })), 'too_few_items', '/proxies/0/shape/lats')

  // vertical riser: Δs=0.03 < 0.05 with |Δy|=0.2 > 0.05 → must be rejected
  const riser = mutated((d) => {
    const r = shape(d).rows
    r.s = [0, 0.03, 4]
    r.y = [0, 0.2, 0.4]
    r.z = [0, 0.03, 4]
  })
  expectIssue(validateColliderProxyDocument(riser), 'ramp_riser_row', '/proxies/0/shape/rows/s/1')

  // small Δy at the same Δs is fine for §4.7. Q-07e spacing is a --qa check, and since F-04
  // it only applies to kind==='stair-ramp' — so a route-ground doc stays clean, while the
  // same interior station pair on a stair-ramp is reported (boundary stations stay exempt).
  const smallStep = mutated((d) => {
    const r = shape(d).rows
    r.s = [0, 1, 1.03, 2, 4]
    r.y = [0, 0.1, 0.103, 0.2, 0.4]
    r.z = [0, 1, 1.03, 2, 4]
    r.x = [0, 0, 0, 0, 0]
    r.tx = [0, 0, 0, 0, 0]
    r.tz = [1, 1, 1, 1, 1]
  })
  expectClean(validateColliderProxyDocument(smallStep))
  expectClean(validateColliderProxyQa(smallStep))
  const smallStepStair = clone(smallStep)
  smallStepStair.proxies[0].kind = STAIR_RAMP_KIND
  expectIssue(validateColliderProxyQa(smallStepStair), 'qa_ramp_station_spacing', '/proxies/0/shape/rows/s/2')
})

test('expandRampGrid follows n=(−tz,0,tx), normalizes tangents, and applies dys', () => {
  const grid = expandRampGrid(makeRampShape())
  assert.equal(grid.length, 3)
  assert.equal(grid[0].length, 3)
  // heading +z → right-hand normal is −x: lats[0]=-1 maps to +x
  for (let i = 0; i < 3; i++) {
    const y = [0, 0.3, 0.6][i]
    assert.ok(close(grid[i][0][0], 1) && close(grid[i][0][1], y) && close(grid[i][0][2], [0, 2, 4][i]))
    assert.ok(close(grid[i][1][0], 0) && close(grid[i][1][1], y + 0.03) && close(grid[i][1][2], [0, 2, 4][i]))
    assert.ok(close(grid[i][2][0], -1) && close(grid[i][2][1], y) && close(grid[i][2][2], [0, 2, 4][i]))
  }
  // unnormalized tangent (0.3, 0.4) → normalized (0.6, 0.8); n=(−0.8,0,0.6)
  const skewed = expandRampGrid({ type: 'ramp', rows: { s: [0, 1], x: [0, 0], y: [0, 0], z: [0, 0], tx: [0.3, 0.3], tz: [0.4, 0.4] }, lats: [0, 1], dys: [0, 0] })
  assert.ok(close(skewed[0][1][0], -0.8) && close(skewed[0][1][2], 0.6))
})

// ---------------------------------------------------------------------------
// 9. trimesh rules (§4.6 / §4.7)
// ---------------------------------------------------------------------------

function makeTrimeshProxy(overrides = {}) {
  return {
    id: 'test-cell:trimesh:arch',
    kind: 'arch-inner',
    semantic: 'solid',
    layer: 2,
    mask: 3840,
    shape: {
      type: 'trimesh',
      vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]],
      indices: [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3]],
    },
    sourceRef: ref(),
    notes: 'dedicated arch collision triangles',
    ...overrides,
  }
}

test('trimesh: a valid dedicated-collision mesh passes with a trimesh_present warning', () => {
  const doc = makeDoc()
  doc.proxies[1] = makeTrimeshProxy()
  const r = validateColliderProxyDocument(doc)
  expectClean(r)
  assert.ok(r.warnings.some((w) => w.code === 'trimesh_present'))
  const s = summarizeColliderProxyDocument(doc)
  assert.equal(s.trimeshProxies, 1)
  assert.equal(s.trimeshTriangles, 4)
  assert.equal(s.shapeCounts.trimesh, 1)
})

test('trimesh: notes are required (>= 8 chars) and max 400', () => {
  const noNotes = makeDoc()
  noNotes.proxies[1] = makeTrimeshProxy()
  delete noNotes.proxies[1].notes
  expectIssue(validateColliderProxyDocument(noNotes), 'trimesh_notes_required', '/proxies/1/notes')

  const shortNotes = makeDoc()
  shortNotes.proxies[1] = makeTrimeshProxy({ notes: 'short' })
  expectIssue(validateColliderProxyDocument(shortNotes), 'trimesh_notes_too_short', '/proxies/1/notes')

  const longNotes = makeDoc()
  longNotes.proxies[1] = makeTrimeshProxy({ notes: 'x'.repeat(401) })
  expectIssue(validateColliderProxyDocument(longNotes), 'string_length', '/proxies/1/notes')
})

test('trimesh: indices must be in range integers, triangles non-degenerate and unique', () => {
  const withShape = (shapeOverrides) => {
    const doc = makeDoc()
    const base = makeTrimeshProxy()
    doc.proxies[1] = { ...base, shape: { ...base.shape, ...shapeOverrides } }
    return doc
  }
  expectIssue(validateColliderProxyDocument(withShape({ indices: [[0, 1, 9]] })), 'trimesh_index_out_of_range', '/proxies/1/shape/indices/0/2')
  expectIssue(validateColliderProxyDocument(withShape({ indices: [[-1, 1, 2]] })), 'invalid_triangle_index', '/proxies/1/shape/indices/0/0')
  expectIssue(validateColliderProxyDocument(withShape({ indices: [[0, 1.5, 2]] })), 'invalid_triangle_index', '/proxies/1/shape/indices/0/1')
  expectIssue(validateColliderProxyDocument(withShape({ indices: [[0, 1]] })), 'expected_triangle', '/proxies/1/shape/indices/0')

  // collinear vertices → zero area triangle
  expectIssue(validateColliderProxyDocument(withShape({
    vertices: [[0, 0, 0], [1, 0, 0], [2, 0, 0]],
    indices: [[0, 1, 2]],
  })), 'trimesh_degenerate_triangle', '/proxies/1/shape/indices/0')

  // duplicate triangle ignoring winding
  expectIssue(validateColliderProxyDocument(withShape({ indices: [[0, 1, 2], [1, 2, 0]] })), 'trimesh_duplicate_triangle', '/proxies/1/shape/indices/1')

  // empty indices / too few vertices
  expectIssue(validateColliderProxyDocument(withShape({ indices: [] })), 'too_few_items', '/proxies/1/shape/indices')
  expectIssue(validateColliderProxyDocument(withShape({ vertices: [[0, 0, 0], [1, 0, 0]] })), 'too_few_items', '/proxies/1/shape/vertices')
})

test('trimesh: per-proxy 2048 and per-cell 4096 triangle budgets are enforced', () => {
  const overBudget = makeDoc()
  const tri = makeTrimeshProxy()
  tri.shape.indices = Array.from({ length: 2049 }, () => [0, 1, 2])
  overBudget.proxies[1] = tri
  expectIssue(validateColliderProxyDocument(overBudget), 'trimesh_proxy_tri_budget_exceeded', '/proxies/1/shape/indices')

  const cellBudget = makeDoc()
  const trips = []
  for (let k = 0; k < 3; k++) {
    const t = makeTrimeshProxy({ id: 'test-cell:trimesh:t' + k })
    t.shape.indices = Array.from({ length: 1500 }, () => [0, 1, 2])
    trips.push(t)
  }
  cellBudget.proxies = [cellBudget.proxies[0], ...trips]
  expectIssue(validateColliderProxyDocument(cellBudget), 'trimesh_cell_tri_budget_exceeded', '/proxies')
})

// ---------------------------------------------------------------------------
// 10. sourceRef provenance (Q-03) with optional ledger context
// ---------------------------------------------------------------------------

test('sourceRef: shape, enum, pattern and length constraints', () => {
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].sourceRef.confidence = 'guessed' })), 'invalid_enum', '/sourceRef/confidence')
  expectIssue(validateColliderProxyDocument(mutated((d) => { delete d.proxies[1].sourceRef.license })), 'missing_required', '/sourceRef/license')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].sourceRef.license = '' })), 'string_length', '/sourceRef/license')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].sourceRef.sourceId = 'bad id' })), 'pattern_mismatch', '/sourceRef/sourceId')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].sourceRef.hack = 1 })), 'unknown_property', '/sourceRef/hack')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].sourceRef.pointer = 'colliders/0' })), 'pattern_mismatch', '/sourceRef/pointer')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].sourceRef.pointer = '/a~2b' })), 'source_pointer_invalid', '/sourceRef/pointer')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].sourceRef.note = 'x'.repeat(401) })), 'string_length', '/sourceRef/note')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].sourceRef.decisionIds = ['a', 'a'] })), 'duplicate_item', '/sourceRef/decisionIds/1')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.proxies[1].sourceRef.decisionIds = Array.from({ length: 17 }, (_, i) => 'd' + i) })), 'too_many_items', '/sourceRef/decisionIds')
})

test('provenance: source ledger resolves sourceId/confidence/license and decisions', () => {
  const sources = [{ id: 'test-source', confidence: 'designed', license: 'MIT-project-original' }]
  const withDecision = makeDoc()
  withDecision.proxies[1].sourceRef.decisionIds = ['d-ok']
  expectClean(validateColliderProxyDocument(withDecision, { sources, decisions: ['d-ok'] }))
  expectClean(validateColliderProxyDocument(withDecision, { sources: { 'test-source': sources[0] }, decisions: { 'd-ok': true } }))
  // no ledger context → existence is not checked (schema only)
  expectClean(validateColliderProxyDocument(withDecision))

  expectIssue(validateColliderProxyDocument(makeDoc(), { sources: [{ id: 'other', confidence: 'designed', license: 'MIT-project-original' }] }), 'source_unknown', '/proxies/0/sourceRef/sourceId')
  expectIssue(validateColliderProxyDocument(makeDoc(), { sources: [{ ...sources[0], confidence: 'measured' }] }), 'source_confidence_mismatch', '/proxies/0/sourceRef/confidence')
  expectIssue(validateColliderProxyDocument(makeDoc(), { sources: [{ ...sources[0], license: 'Apache-2.0' }] }), 'source_license_mismatch', '/proxies/0/sourceRef/license')
  const unreviewed = makeDoc()
  for (const p of unreviewed.proxies) p.sourceRef.license = 'unreviewed'
  unreviewed.portals[0].sourceRef.license = 'unreviewed'
  expectIssue(validateColliderProxyDocument(unreviewed, { sources: [{ ...sources[0], license: 'unreviewed' }] }), 'source_license_unreviewed', '/proxies/0/sourceRef/license')
  expectIssue(validateColliderProxyDocument(withDecision, { sources, decisions: ['other'] }), 'decision_unknown', '/proxies/1/sourceRef/decisionIds/0')
})

test('provenance: resolvePointer callback reports unresolved JSON pointers', () => {
  const doc = makeDoc()
  doc.proxies[1].sourceRef.pointer = '/colliders/17'
  const seen = []
  const ok = validateColliderProxyDocument(doc, {
    sources: [{ id: 'test-source', confidence: 'designed', license: 'MIT-project-original' }],
    resolvePointer: (sourceId, pointer) => { seen.push([sourceId, pointer]); return true },
  })
  expectClean(ok)
  assert.deepEqual(seen, [['test-source', '/colliders/17']])
  const bad = validateColliderProxyDocument(doc, { resolvePointer: () => false })
  expectIssue(bad, 'source_pointer_unresolved', '/proxies/1/sourceRef/pointer')
  // no pointer → callback is never called
  const none = validateColliderProxyDocument(makeDoc(), { resolvePointer: () => { throw new Error('should not be called') } })
  expectClean(none)
})

// ---------------------------------------------------------------------------
// 11. Portal fields + static QA thresholds
// ---------------------------------------------------------------------------

test('portal: field constraints (sRange, positive clear sizes, passable boolean)', () => {
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.portals[0].sRange = [3, 1] })), 'invalid_range', '/portals/0/sRange')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.portals[0].sRange = [1, 2, 3] })), 'expected_span', '/portals/0/sRange')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.portals[0].clearWidthM = 0 })), 'out_of_range', '/portals/0/clearWidthM')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.portals[0].clearWidthM = 21 })), 'out_of_range', '/portals/0/clearWidthM')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.portals[0].clearHeightM = -1 })), 'out_of_range', '/portals/0/clearHeightM')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.portals[0].passable = 'yes' })), 'expected_boolean', '/portals/0/passable')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.portals[0].name = '' })), 'string_length', '/portals/0/name')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.portals[0].bogus = 1 })), 'unknown_property', '/portals/0/bogus')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.portals[0].center = [0, 0] })), 'expected_vec3', '/portals/0/center')
  expectIssue(validateColliderProxyDocument(mutated((d) => { d.portals[0].yawRad = 4 })), 'out_of_range', '/portals/0/yawRad')
})

test('static QA: passable portal hard thresholds W>=1.5, H>=2.0 (Q-06)', () => {
  expectClean(validateColliderProxyQa(makeDoc()))
  const narrow = mutated((d) => { d.portals[0].clearWidthM = 1.2 })
  expectClean(validateColliderProxyDocument(narrow)) // schema-valid; QA-only gate
  expectIssue(validateColliderProxyQa(narrow), 'qa_portal_too_narrow', '/portals/0/clearWidthM')
  const low = mutated((d) => { d.portals[0].clearHeightM = 1.9 })
  expectIssue(validateColliderProxyQa(low), 'qa_portal_too_low', '/portals/0/clearHeightM')
  // non-passable portals skip the clearance gate
  const closed = mutated((d) => { d.portals[0].passable = false; d.portals[0].clearWidthM = 1.2; d.portals[0].clearHeightM = 1.9 })
  expectClean(validateColliderProxyQa(closed))
  // soft s window warning
  const off = mutated((d) => { d.portals[0].s = 100 })
  expectClean(validateColliderProxyDocument(off))
  const qa = validateColliderProxyQa(off)
  assert.equal(qa.ok, true)
  assert.ok(qa.warnings.some((w) => w.code === 'qa_portal_s_out_of_window'))
})

test('static QA: overlap floor, ramp station spacing/dy/slope, zero-trimesh gate', () => {
  const lowOverlap = mutated((d) => { d.overlapM = 0.4 })
  expectClean(validateColliderProxyDocument(lowOverlap))
  expectIssue(validateColliderProxyQa(lowOverlap), 'qa_overlap_too_small', '/overlapM')

  const steep = mutated((d) => {
    const r = d.proxies[0].shape.rows
    r.s = [0, 1, 2]
    r.y = [0, 1.3, 2.6]
    r.z = [0, 1, 2]
  })
  expectClean(validateColliderProxyDocument(steep))
  expectIssue(validateColliderProxyQa(steep), 'qa_ramp_slope_exceeded', '/proxies/0/shape/rows/s/1')
  // route-ground is NOT subject to Q-07e |Δy| since F-04; Q-07f slope is global
  assert.ok(!codes(validateColliderProxyQa(steep)).includes('qa_ramp_step_dy_exceeded'))
  // custom slope ceiling: base ramp is 8.53°
  expectIssue(validateColliderProxyQa(makeDoc(), { maxSlopeDeg: 5 }), 'qa_ramp_slope_exceeded', '/proxies/0/shape/rows/s/1')

  const trimeshDoc = makeDoc()
  trimeshDoc.proxies[1] = makeTrimeshProxy()
  const qaDefault = validateColliderProxyQa(trimeshDoc)
  assert.equal(qaDefault.ok, true)
  assert.ok(qaDefault.warnings.some((w) => w.code === 'trimesh_present'))
  expectIssue(validateColliderProxyQa(trimeshDoc, { requireZeroTrimesh: true }), 'qa_trimesh_forbidden', '/proxies')

  // structural errors short-circuit QA without crashing
  const broken = mutated((d) => { d.units = 'ft' })
  assert.equal(validateColliderProxyQa(broken).ok, false)
  assert.ok(codes(validateColliderProxyQa(broken)).includes('invalid_const'))
})


// ---------------------------------------------------------------------------
// 11b. Q-07e scope (F-04) + boundary-station exemption (F-05 / D-03)
// ---------------------------------------------------------------------------

const STAIR_S0 = 10
const STAIR_S1 = 20
const STAIR_LO = 8.8
const STAIR_HI = 21.2
const STAIR_S = [8.8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21.2]
const stairY = (s) => 0.1 * (s - 8.8)

function stairRows(s = STAIR_S, y = s.map(stairY)) {
  return { s, x: s.map(() => 0), y, z: s.slice(), tx: s.map(() => 0), tz: s.map(() => 1) }
}

/** Stair-ramp doc whose row window is exactly [s0−1.2, s1+1.2] = [8.8, 21.2] (first ≡ sLo, last ≡ sHi). */
function makeStairDoc(rows = stairRows()) {
  const doc = makeDoc({ s: [STAIR_S0, STAIR_S1], overlapM: 1.2, portals: [] })
  doc.proxies[0] = {
    ...doc.proxies[0],
    id: 'test-cell:ramp:stair-ramp',
    kind: STAIR_RAMP_KIND,
    shape: { ...doc.proxies[0].shape, rows, lats: [-2.3, 0, 2.3], dys: [0, 0.018, 0] },
  }
  return doc
}

test('Q-07e scope (F-04): stair-ramp spacing / |Δy| only; route-ground exempt; Q-07f slope stays global', () => {
  // stair-ramp with an interior Δs = 0.03 pair at s 14 → 14.03 (not at a boundary; no riser)
  const smallS = [...STAIR_S.slice(0, 6), 14.03, ...STAIR_S.slice(6)]
  const smallDoc = makeStairDoc(stairRows(smallS, smallS.map(stairY)))
  expectClean(validateColliderProxyDocument(smallDoc))
  expectIssue(validateColliderProxyQa(smallDoc), 'qa_ramp_station_spacing', '/proxies/0/shape/rows/s/6')

  // identical rows as a route-ground: Q-07e no longer applies (F-04)
  const smallGround = clone(smallDoc)
  smallGround.proxies[0].kind = 'route-ground'
  expectClean(validateColliderProxyQa(smallGround))

  // stair-ramp with an interior |Δy| = 0.35 over Δs = 1 (19.3° < 50°, not a structural riser)
  const jumpS = STAIR_S.slice()
  const jumpY = STAIR_S.map(stairY)
  const i15 = jumpS.indexOf(15)
  for (let i = i15; i < jumpS.length; i++) jumpY[i] = stairY(14) + 0.35 + 0.1 * (jumpS[i] - 15)
  const jumpDoc = makeStairDoc(stairRows(jumpS, jumpY))
  expectClean(validateColliderProxyDocument(jumpDoc))
  expectIssue(validateColliderProxyQa(jumpDoc), 'qa_ramp_step_dy_exceeded', '/proxies/0/shape/rows/s/' + i15)
  assert.ok(!codes(validateColliderProxyQa(jumpDoc)).includes('qa_ramp_slope_exceeded'))
  const jumpGround = clone(jumpDoc)
  jumpGround.proxies[0].kind = 'route-ground'
  expectClean(validateColliderProxyQa(jumpGround))

  // stairRampKind option lets a QA harness use another kind label
  assert.equal(STAIR_RAMP_KIND, 'stair-ramp')
  const customKind = clone(smallDoc)
  customKind.proxies[0].kind = 'stair-ramp-v1'
  expectClean(validateColliderProxyQa(customKind))
  expectIssue(validateColliderProxyQa(customKind, { stairRampKind: 'stair-ramp-v1' }), 'qa_ramp_station_spacing', '/proxies/0/shape/rows/s/6')
})

test('Q-07e boundary exemption (F-05): first/last stair station (sLo/sHi) pairs are exempt by default', () => {
  // lo boundary: sLo 8.8 → 8.83 (Δs 0.03), y follows the slope → dy 0.003, not a riser
  const loS = [8.8, 8.83, ...STAIR_S.slice(1)]
  const loDoc = makeStairDoc(stairRows(loS, loS.map(stairY)))
  expectClean(validateColliderProxyDocument(loDoc))
  expectClean(validateColliderProxyQa(loDoc))
  expectIssue(validateColliderProxyQa(loDoc, { exemptStairBoundaryStations: false }), 'qa_ramp_station_spacing', '/proxies/0/shape/rows/s/1')

  // hi boundary: 21.17 → 21.2 (Δs 0.03) is the last pair
  const hiS = [...STAIR_S.slice(0, -1), 21.17, 21.2]
  const hiDoc = makeStairDoc(stairRows(hiS, hiS.map(stairY)))
  expectClean(validateColliderProxyQa(hiDoc))
  expectIssue(validateColliderProxyQa(hiDoc, { exemptStairBoundaryStations: false }), 'qa_ramp_station_spacing', '/proxies/0/shape/rows/s/' + (hiS.length - 1))

  // no blanket exemption: an interior small pair still fails with the boundary exemption on
  const innerS = [...STAIR_S.slice(0, 6), 14.03, ...STAIR_S.slice(6)]
  expectIssue(validateColliderProxyQa(makeStairDoc(stairRows(innerS, innerS.map(stairY)))), 'qa_ramp_station_spacing', '/proxies/0/shape/rows/s/6')

  // the boundary exemption must NOT hide Q-07f slope: 0.2 m over 0.1 m = 63.4° at sLo
  const steepS = [8.8, 8.9, ...STAIR_S.slice(1)]
  const steepY = steepS.map(stairY)
  steepY[1] = steepY[0] + 0.2
  expectIssue(validateColliderProxyQa(makeStairDoc(stairRows(steepS, steepY))), 'qa_ramp_slope_exceeded', '/proxies/0/shape/rows/s/1')

  // helper + boundary roles
  const rows = stairRows()
  assert.deepEqual(rampBoundaryStationIndices(rows), [0, rows.s.length - 1])
  assert.deepEqual(rampBoundaryStations(rows), [
    { index: 0, s: 8.8, role: 'sLo' },
    { index: rows.s.length - 1, s: 21.2, role: 'sHi' },
  ])
  assert.deepEqual(rampBoundaryStationIndices({ s: [5] }), [0])
  assert.deepEqual(rampBoundaryStationIndices({ s: [] }), [])
})

// ---------------------------------------------------------------------------
// 11c. Q-01 Ajv 2020-12 JSON Schema check + report fields
// ---------------------------------------------------------------------------

test('Q-01: CLI report carries the Ajv 2020-12 schema result for every document', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cp-cli-q01-'))
  try {
    const file = join(dir, 'valid.collider-proxy.json')
    writeFileSync(file, JSON.stringify(makeDoc(), null, 2))
    const res = runCli(['--doc', file, '--json'])
    assert.equal(res.status, 0, res.stderr + res.stdout.slice(0, 2000))
    const report = JSON.parse(res.stdout)
    assert.equal(report.ok, true)
    assert.ok(report.q01, 'report.q01 missing')
    assert.equal(report.q01.engine, 'ajv')
    assert.match(String(report.q01.ajvVersion), /^8\./)
    assert.equal(report.q01.schemaLoaded, true)
    assert.equal(report.q01.schemaValid, true)
    assert.equal(report.q01.documentsValidated, 1)
    assert.equal(report.q01.documentsFailed, 0)
    assert.equal(report.q01.ajvErrors, 0)
    assert.equal(report.q01.pass, true)
    assert.match(report.q01.schemaPath, /collider-proxy-v1\.schema\.json$/)
    assert.equal(typeof report.q01.schemaSha16, 'string')
    assert.equal(report.documents[0].ajvErrors, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Q-01: Ajv really validates via --schema; schema-only violations fail; --no-schema disables it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cp-cli-q01-schema-'))
  try {
    const file = join(dir, 'valid.collider-proxy.json')
    writeFileSync(file, JSON.stringify(makeDoc(), null, 2))
    const probeSchema = join(dir, 'probe.schema.json')
    writeFileSync(probeSchema, JSON.stringify({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      required: ['ajvProbeOnlyField'],
      properties: { ajvProbeOnlyField: { const: true } },
      additionalProperties: true,
    }))
    const res = runCli(['--doc', file, '--schema', probeSchema, '--json'])
    assert.equal(res.status, 1)
    const report = JSON.parse(res.stdout)
    assert.equal(report.q01.engine, 'ajv')
    assert.equal(report.q01.schemaValid, true)
    assert.ok(report.q01.ajvErrors > 0)
    assert.equal(report.q01.pass, false)
    assert.ok(report.errors.length > 0)
    assert.ok(report.errors.every((e) => e.code === 'q01_schema_violation'), JSON.stringify(report.errors.map((e) => e.code)))
    assert.equal(report.documents[0].ok, false)
    assert.equal(report.documents[0].ajvErrors, report.q01.ajvErrors)

    const skipped = runCli(['--doc', file, '--no-schema', '--json'])
    assert.equal(skipped.status, 0)
    const skippedReport = JSON.parse(skipped.stdout)
    assert.equal(skippedReport.q01.engine, 'disabled')
    assert.equal(skippedReport.q01.pass, null)
    assert.ok(skippedReport.warnings.some((w) => w.code === 'q01_schema_check_disabled'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('CLI --qa world mode: q01 block, q07e scope counts, boundary pairs/exemptions and q07f max slope are reported', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cp-cli-qa-summary-'))
  try {
    const { worldPath } = writeWorldFixture(dir, [makeStairDoc()])
    const res = runCli(['--world', worldPath, '--qa', '--json'])
    assert.equal(res.status, 0, res.stderr + res.stdout.slice(0, 3000))
    const report = JSON.parse(res.stdout)
    assert.equal(report.ok, true)
    assert.equal(report.q01.engine, 'ajv')
    assert.equal(report.q01.documentsValidated, 1)
    assert.equal(report.q01.ajvErrors, 0)
    assert.ok(report.qaSummary, 'qaSummary missing with --qa')
    assert.equal(report.qaSummary.q07e.stairRamps, 1)
    assert.equal(report.qaSummary.q07e.boundaryPairsExempted, 2)
    assert.equal(report.qaSummary.q07e.pairsChecked, 10)
    assert.equal(report.qaSummary.q07e.violations, 0)
    assert.equal(report.qaSummary.q07e.exemptStairBoundaryStations, true)
    assert.match(report.qaSummary.q07e.scope, /stair-ramp/)
    assert.ok(Math.abs(report.qaSummary.q07f.maxSlopeDeg - 5.711) < 0.01, String(report.qaSummary.q07f.maxSlopeDeg))
    assert.equal(report.qaSummary.q07f.violations, 0)
    assert.equal(report.qaSummary.boundaryStations.length, 2)
    assert.deepEqual(report.qaSummary.boundaryStations.map((b) => b.role), ['sLo', 'sHi'])
    assert.equal(report.qaSummary.boundaryStations[0].s, 8.8)
    assert.equal(report.qaSummary.boundaryStations[1].s, 21.2)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('CLI --qa --no-boundary-exemption restores literal Q-07e on stair boundary stations', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cp-cli-boundary-flag-'))
  try {
    const loS = [8.8, 8.83, ...STAIR_S.slice(1)]
    const doc = makeStairDoc(stairRows(loS, loS.map(stairY)))
    const file = join(dir, 'stair-lo-boundary.json')
    writeFileSync(file, JSON.stringify(doc, null, 2))

    const relaxed = runCli(['--doc', file, '--qa', '--json'])
    assert.equal(relaxed.status, 0, relaxed.stdout.slice(0, 2000))
    assert.equal(JSON.parse(relaxed.stdout).qaSummary.q07e.boundaryPairsExempted, 2)

    const literal = runCli(['--doc', file, '--qa', '--no-boundary-exemption', '--json'])
    assert.equal(literal.status, 1)
    const report = JSON.parse(literal.stdout)
    assert.ok(report.errors.some((e) => e.code === 'qa_ramp_station_spacing'))
    assert.equal(report.qaSummary.q07e.exemptStairBoundaryStations, false)
    assert.equal(report.qaSummary.q07e.boundaryPairsExempted, 0)
    assert.ok(report.qaSummary.q07e.violations >= 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// ---------------------------------------------------------------------------
// 12. CLI: standalone document mode
// ---------------------------------------------------------------------------

test('CLI --doc: valid document exits 0 and prints a machine-readable report', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cp-cli-ok-'))
  try {
    const file = join(dir, 'valid.collider-proxy.json')
    writeFileSync(file, JSON.stringify(makeDoc(), null, 2))
    const res = runCli(['--doc', file, '--json'])
    assert.equal(res.status, 0, 'stderr: ' + res.stderr + '\nstdout: ' + res.stdout.slice(0, 2000))
    const report = JSON.parse(res.stdout)
    assert.equal(report.schemaVersion, 'collider-proxy-validation-1')
    assert.equal(report.mode, 'docs')
    assert.equal(report.ok, true)
    assert.equal(report.documents.length, 1)
    assert.equal(report.documents[0].ok, true)
    assert.equal(report.summary.proxies, 2)
    assert.equal(report.summary.portals, 1)
    assert.deepEqual(report.summary.semanticCounts, { ground: 1, solid: 1, rail: 0, door: 0, water: 0, trigger: 0 })
    assert.equal(report.errors.length, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('CLI --doc: invalid document exits 1, lists errors and writes --report JSON', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cp-cli-bad-'))
  try {
    const file = join(dir, 'bad.collider-proxy.json')
    writeFileSync(file, JSON.stringify(mutated((d) => { d.proxies[1].layer = 1 }), null, 2))
    const reportPath = join(dir, 'nested', 'report.json')
    const res = runCli(['--doc', file, '--report', reportPath, '--json'])
    assert.equal(res.status, 1)
    const report = JSON.parse(res.stdout)
    assert.equal(report.ok, false)
    assert.ok(report.errors.some((e) => e.code === 'semantic_layer_mismatch' && String(e.file).endsWith('bad.collider-proxy.json')))
    assert.equal(report.summary.errors, report.errors.length)
    const onDisk = JSON.parse(readFileSync(reportPath, 'utf8'))
    assert.equal(onDisk.ok, false)
    assert.equal(onDisk.errors.length, report.errors.length)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('CLI --qa: static QA portal threshold surfaces as a failing error', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cp-cli-qa-'))
  try {
    const file = join(dir, 'narrow.json')
    writeFileSync(file, JSON.stringify(mutated((d) => { d.portals[0].clearWidthM = 1.2 }), null, 2))
    const plain = runCli(['--doc', file, '--json'])
    assert.equal(plain.status, 0)
    const qa = runCli(['--doc', file, '--qa', '--json'])
    assert.equal(qa.status, 1)
    const report = JSON.parse(qa.stdout)
    assert.equal(report.qa, true)
    assert.ok(report.errors.some((e) => e.code === 'qa_portal_too_narrow'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('CLI --docs-dir validates several documents; --help exits 0 and unknown options exit 2', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cp-cli-dir-'))
  try {
    writeFileSync(join(dir, 'a.json'), JSON.stringify(makeDoc()))
    writeFileSync(join(dir, 'b.json'), JSON.stringify(mutated((d) => { d.units = 'ft' })))
    const res = runCli(['--docs-dir', dir, '--json'])
    assert.equal(res.status, 1)
    const report = JSON.parse(res.stdout)
    assert.equal(report.documents.length, 2)
    assert.equal(report.summary.validDocuments, 1)
    assert.ok(report.errors.some((e) => e.code === 'invalid_const'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  const help = runCli(['--help'])
  assert.equal(help.status, 0)
  assert.match(help.stdout, /Usage:/)
  const bad = runCli(['--not-an-option'])
  assert.equal(bad.status, 2)
})

// ---------------------------------------------------------------------------
// 13. CLI: world mode (Q-02 binding, ledger, portals, non-v1 gate)
// ---------------------------------------------------------------------------

test('CLI world mode: valid one-cell world passes all binding, hash and ledger checks', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cp-cli-world-'))
  try {
    const { worldPath } = writeWorldFixture(dir, [makeDoc()])
    const res = runCli(['--world', worldPath, '--json'])
    assert.equal(res.status, 0, 'stderr: ' + res.stderr + '\nstdout: ' + res.stdout.slice(0, 3000))
    const report = JSON.parse(res.stdout)
    assert.equal(report.mode, 'world')
    assert.equal(report.ok, true)
    assert.equal(report.summary.cells, 1)
    assert.equal(report.summary.v1Cells, 1)
    assert.equal(report.summary.nonV1Cells, 0)
    assert.equal(report.documents.length, 1)
    assert.equal(report.documents[0].cellId, 'test-cell')
    assert.equal(report.routes[0].proxies, 2)
    assert.equal(report.routes[0].portals, 1)
    assert.ok(report.worldContentHash)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('CLI world mode: detects sha/bytes mismatch and layer-summary disagreement', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cp-cli-binding-'))
  try {
    const { worldPath } = writeWorldFixture(dir, [makeDoc()])
    const original = readFileSync(worldPath, 'utf8')
    const world = JSON.parse(original)

    world.routes[0].cells[0].layers.collision.records[0].sha256 = '0'.repeat(16)
    writeFileSync(worldPath, JSON.stringify(world))
    let res = runCli(['--world', worldPath, '--json'])
    assert.equal(res.status, 1)
    let report = JSON.parse(res.stdout)
    assert.ok(report.errors.some((e) => e.code === 'record_sha256_mismatch'))

    const world2 = JSON.parse(original)
    world2.routes[0].cells[0].layers.collision.proxies = 999
    world2.routes[0].cells[0].layers.collision.records[0].bytes = 1
    world2.routes[0].cells[0].layers.collision.bytes = 1
    writeFileSync(worldPath, JSON.stringify(world2))
    res = runCli(['--world', worldPath, '--json'])
    assert.equal(res.status, 1)
    report = JSON.parse(res.stdout)
    assert.ok(report.errors.some((e) => e.code === 'layer_proxies_count_mismatch'))
    assert.ok(report.errors.some((e) => e.code === 'record_bytes_mismatch'))
    assert.ok(report.errors.some((e) => e.code === 'layer_bytes_mismatch'))

    const world3 = JSON.parse(original)
    world3.routes[0].cells[0].layers.collision.semanticCounts.solid = 99
    world3.routes[0].cells[0].layers.collision.overlapM = 2
    writeFileSync(worldPath, JSON.stringify(world3))
    res = runCli(['--world', worldPath, '--json'])
    assert.equal(res.status, 1)
    report = JSON.parse(res.stdout)
    assert.ok(report.errors.some((e) => e.code === 'layer_semantic_counts_mismatch'))
    assert.ok(report.errors.some((e) => e.code === 'layer_overlap_mismatch'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('CLI world mode: non-v1 collision formats fail by default and can be skipped with --allow-non-v1', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cp-cli-legacy-'))
  try {
    const dataDir = join(dir, 'data')
    mkdirSync(dataDir, { recursive: true })
    const legacyLayer = { format: 'street-obbs-v1', bytes: 1, records: [{ schemaVersion: 'street-obbs-v1', url: 'x.json', bytes: 1, sha256: '0'.repeat(16) }] }
    const cell = { id: 'old-0', routeId: 'old', s: [0, 10], layers: { collision: legacyLayer } }
    cell.contentHash = sha16(JSON.stringify(cell.layers))
    const routes = [{ id: 'old', sMin: 0, sMax: 10, streaming: { groundOverlapM: 1.2 }, cells: [cell] }]
    const world = { schemaVersion: 'world.v2', contentHash: sha16(JSON.stringify(routes)), routes, sources: [], decisions: [] }
    const worldPath = join(dataDir, 'world.v2.json')
    writeFileSync(worldPath, JSON.stringify(world))

    const strict = runCli(['--world', worldPath, '--json'])
    assert.equal(strict.status, 1)
    const strictReport = JSON.parse(strict.stdout)
    assert.ok(strictReport.errors.some((e) => e.code === 'collision_not_v1'))

    const allow = runCli(['--world', worldPath, '--allow-non-v1', '--json'])
    assert.equal(allow.status, 0)
    const allowReport = JSON.parse(allow.stdout)
    assert.equal(allowReport.ok, true)
    assert.equal(allowReport.summary.nonV1Cells, 1)
    assert.ok(allowReport.warnings.some((w) => w.code === 'collision_not_v1_skipped'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('CLI world mode: portals must appear once in every intersecting cell and be identical', () => {
  const dirA = mkdtempSync(join(tmpdir(), 'cp-cli-portal-a-'))
  const dirB = mkdtempSync(join(tmpdir(), 'cp-cli-portal-b-'))
  const dirC = mkdtempSync(join(tmpdir(), 'cp-cli-portal-c-'))
  try {
    const docA = makeDoc({ cellId: 'test-cell-a', s: [0, 4] })
    docA.portals[0].sRange = [3, 6]
    const docB = clone(docA)
    docB.cellId = 'test-cell-b'
    docB.s = [4, 8]
    const { worldPath: wpA } = writeWorldFixture(dirA, [docA, docB])
    let res = runCli(['--world', wpA, '--json'])
    assert.equal(res.status, 0, res.stdout.slice(0, 2000))

    // missing portal in the second intersecting cell
    const docBMissing = clone(docB)
    docBMissing.portals = []
    const { worldPath: wpB } = writeWorldFixture(dirB, [docA, docBMissing])
    res = runCli(['--world', wpB, '--json'])
    assert.equal(res.status, 1)
    let report = JSON.parse(res.stdout)
    const miss = report.errors.find((e) => e.code === 'portal_missing_in_intersecting_cell')
    assert.ok(miss, JSON.stringify(report.errors.map((e) => e.code)))
    assert.equal(miss.cellId, 'test-cell-b')

    // same portal id but a different value in the second cell
    const docBDiff = clone(docB)
    docBDiff.portals[0].name = 'A different name'
    const { worldPath: wpC } = writeWorldFixture(dirC, [docA, docBDiff])
    res = runCli(['--world', wpC, '--json'])
    assert.equal(res.status, 1)
    report = JSON.parse(res.stdout)
    assert.ok(report.errors.some((e) => e.code === 'portal_inconsistent_across_cells'))
  } finally {
    rmSync(dirA, { recursive: true, force: true })
    rmSync(dirB, { recursive: true, force: true })
    rmSync(dirC, { recursive: true, force: true })
  }
})

test('CLI world mode: JSON Pointer resolution via source ledger (and --no-pointer-check)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cp-cli-pointer-'))
  try {
    const doc = makeDoc()
    doc.portals[0].sourceRef.pointer = '/a/b'
    const { worldPath } = writeWorldFixture(dir, [doc])
    // default sourceRoot is two levels up from the world manifest; point it at the fixture dir
    let res = runCli(['--world', worldPath, '--source-root', dir, '--json'])
    assert.equal(res.status, 0, res.stdout.slice(0, 2000))

    const docBad = makeDoc()
    docBad.portals[0].sourceRef.pointer = '/a/c'
    const { worldPath: wpBad } = writeWorldFixture(dir, [docBad])
    res = runCli(['--world', wpBad, '--source-root', dir, '--json'])
    assert.equal(res.status, 1)
    let report = JSON.parse(res.stdout)
    assert.ok(report.errors.some((e) => e.code === 'source_pointer_unresolved'))

    res = runCli(['--world', wpBad, '--source-root', dir, '--no-pointer-check', '--json'])
    assert.equal(res.status, 0)
    report = JSON.parse(res.stdout)
    assert.equal(report.ok, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// ---------------------------------------------------------------------------
// 14. Contract examples + doc mode with world ledger context
// ---------------------------------------------------------------------------

test('contract §11.1 + §11.2 examples validate (structure, ledger, static QA)', () => {
  const md = readFileSync(join(ROOT, 'docs', 'plans', 'B2-collision-contract.md'), 'utf8')
  const lines = md.split('\n')
  const extractAfter = (heading) => {
    const start = lines.findIndex((l) => l.startsWith(heading))
    assert.ok(start >= 0, 'heading not found: ' + heading)
    let i = start
    while (i < lines.length && lines[i].trim() !== '```json') i++
    const out = []
    i++
    while (i < lines.length && lines[i].trim() !== '```') out.push(lines[i++])
    return out.join('\n')
  }
  const doc = JSON.parse(extractAfter('### 11.1'))
  const extraProxies = JSON.parse(extractAfter('### 11.2'))
  doc.proxies.push(...extraProxies)
  const sources = [
    { id: 'street-layout', confidence: 'designed', license: 'MIT-project-original' },
    { id: 'street-colliders', confidence: 'designed', license: 'MIT-project-original' },
    { id: 'stairs-guardrail-design', confidence: 'designed', license: 'MIT-project-original' },
  ]
  const decisions = ['b2-stairs-guardrail-candidate']
  const r = validateColliderProxyDocument(doc, { sources, decisions })
  expectClean(r)
  assert.ok(r.warnings.some((w) => w.code === 'trimesh_present'))
  expectClean(validateColliderProxyQa(doc, { sources, decisions }))
  const s = summarizeColliderProxyDocument(doc)
  assert.equal(s.proxies, 11)
  assert.deepEqual(s.semanticCounts, { ground: 1, solid: 6, rail: 1, door: 1, water: 1, trigger: 1 })
  assert.equal(s.shapeCounts.trimesh, 1)
  assert.equal(s.trimeshTriangles, 1)
})

test('CLI --doc with --world uses the world ledger as provenance context', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cp-cli-docworld-'))
  try {
    const { worldPath } = writeWorldFixture(dir, [makeDoc()])
    const file = join(dir, 'doc.json')
    writeFileSync(file, JSON.stringify(makeDoc()))
    let res = runCli(['--doc', file, '--world', worldPath, '--json'])
    assert.equal(res.status, 0, res.stdout.slice(0, 2000))

    const ghost = makeDoc()
    ghost.proxies[1].sourceRef.sourceId = 'ghost-source'
    writeFileSync(file, JSON.stringify(ghost))
    res = runCli(['--doc', file, '--world', worldPath, '--json'])
    assert.equal(res.status, 1)
    const report = JSON.parse(res.stdout)
    assert.ok(report.errors.some((e) => e.code === 'source_unknown'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
