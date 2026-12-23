/**
 * B2 W3 runtime tests — collider-proxy-v1 loader + Havok instantiation.
 *
 * Real Havok via NullEngine in Node: HavokPhysics() is given the wasm binary read from
 * node_modules so no dev server / browser is needed. This is the same Havok build the app
 * ships (initialisation differs only in how the wasm bytes are located).
 *
 * Covers: F-01 (box extents = 2 * halfExtents, raycast + bounding box), F-06 (sensor
 * isTrigger / filters, character capsule does not block on water/trigger), F-07 (dispose
 * ordering + no leaked body/shape/temp mesh/node), ramp expansion winding, binding/loader
 * error codes, shape coverage (box/cylinder/capsule/convex/ramp/trimesh).
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin.js'
import '@babylonjs/core/Physics/physicsEngineComponent.js'
import HavokPhysics from '@babylonjs/havok'
import { ProximityCastResult } from '@babylonjs/core/Physics/proximityCastResult.js'
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin.js'

import {
  CONTACT,
  RAY_MASK,
  SENSOR_MASK,
  BLOCKING_MASK,
  SENSOR_CONTACT_MASK,
  SEMANTIC_LAYER,
  SEMANTIC_MASK,
  LAYER,
  boxAabb,
  contactsMatch,
  expandRampGrid,
} from '../../src/world/colliderProxy.ts'
import {
  CollisionDocumentError,
  assertCollisionDocumentBinding,
  instantiateCollisionDocument,
  disposeCollisionCellInstance,
  rampMeshData,
  boxExtentsFromHalfExtents,
  applyConsumerFilter,
  CONSUMER_FILTER,
} from '../../src/world/physicsWorld.ts'
import {
  LEGACY_COLLISION_FORMATS,
  collisionLayerMode,
  loadCollisionDocument,
  loadCollisionCell,
} from '../../src/world/collisionLoader.ts'
import { PlayerController } from '../../src/game/playerController.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..')
const WASM = readFileSync(resolve(ROOT, 'node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm'))
const hp = await HavokPhysics({ wasmBinary: new Uint8Array(WASM) })

// ---------------------------------------------------------------------------
// Fixtures / helpers
// ---------------------------------------------------------------------------

const REF = { sourceId: 'b2-runtime-unit', confidence: 'designed', license: 'MIT-project-original' }

/** One valid proxy with canonical layer/mask for its semantic. */
function proxy(id, semantic, shape) {
  return { id, semantic, layer: SEMANTIC_LAYER[semantic], mask: SEMANTIC_MASK[semantic], shape, sourceRef: { ...REF } }
}

function boxProxy(id, semantic, center, halfExtents, yawRad = 0) {
  return proxy(id, semantic, { type: 'box', center, halfExtents, yawRad })
}

function flatRamp(id = 'ramp', { length = 8, halfWidth = 1.5, crown = 0.035 } = {}) {
  return proxy(id, 'ground', {
    type: 'ramp',
    rows: { s: [0, length], x: [0, 0], y: [0, 0], z: [0, length], tx: [0, 0], tz: [1, 1] },
    lats: [-halfWidth, 0, halfWidth],
    dys: [0, crown, 0],
  })
}

function makeDoc(proxies, overrides = {}) {
  return {
    schemaVersion: 'collider-proxy-v1', cellId: 'unit-cell', routeId: 'unit-route',
    s: [0, 10], units: 'm', overlapM: 1.2, portals: [], proxies, ...overrides,
  }
}

function makeRoute(overrides = {}) {
  return { id: 'unit-route', streaming: { lookaheadM: 60, unloadBehindM: 20, groundOverlapM: 1.2 }, ...overrides }
}

function collisionLayer(recordOverrides = {}, layerOverrides = {}) {
  return {
    format: 'collider-proxy-v1',
    bytes: 0,
    records: [{
      schemaVersion: 'collider-proxy-v1',
      url: 'collision/unit-cell.collider-proxy.json',
      bytes: 0,
      sha256: '0123456789abcdef',
      ...recordOverrides,
    }],
    ...layerOverrides,
  }
}

function okResponse(text) {
  return { ok: true, status: 200, text: async () => text }
}

async function newPhysicsScene() {
  const engine = new NullEngine()
  const scene = new Scene(engine)
  // Same handedness as production (src/game/quality.ts) — mesh winding relies on it.
  scene.useRightHandedSystem = true
  const plugin = new HavokPlugin(true, hp)
  scene.enablePhysics(new Vector3(0, -9.81, 0), plugin)
  return { engine, scene, plugin }
}

async function disposeScene(ctx) {
  await ctx.scene.dispose()
  ctx.engine.dispose()
}

function assertBBox(bb, min, max, eps = 5e-4, label = '') {
  const got = [bb.minimum.x, bb.minimum.y, bb.minimum.z, bb.maximum.x, bb.maximum.y, bb.maximum.z]
  const want = [...min, ...max]
  for (let i = 0; i < 6; i++) {
    assert.ok(Math.abs(got[i] - want[i]) <= eps, label + ' bbox axis ' + i + ': ' + got[i] + ' vs ' + want[i])
  }
}

// ---------------------------------------------------------------------------
// 1. Pure geometry helpers (no Havok)
// ---------------------------------------------------------------------------

test('b2 runtime: boxExtentsFromHalfExtents doubles every axis (F-01)', () => {
  assert.deepEqual(boxExtentsFromHalfExtents([0.06, 1.08, 0.06]), [0.12, 2.16, 0.12])
  assert.deepEqual(boxExtentsFromHalfExtents([0.07, 0.7, 2.0]), [0.14, 1.4, 4.0])
  assert.deepEqual(boxExtentsFromHalfExtents([0, 1, 2]), [0, 2, 4])
})

test('b2 runtime: rampMeshData expands expandRampGrid with +Y winding', () => {
  const shape = {
    type: 'ramp',
    rows: { s: [0, 1], x: [0, 0], y: [0, 1], z: [0, 1], tx: [0, 0], tz: [1, 1] },
    lats: [-1, 0, 1],
    dys: [0, 0.03, 0],
  }
  const grid = expandRampGrid(shape)
  const data = rampMeshData(shape)
  assert.equal(data.positions.length, 2 * 3 * 3)
  // indices = 3 per triangle, triangles = (n-1)(m-1)*2
  assert.equal(data.indices.length, 3 * (2 - 1) * (3 - 1) * 2)
  assert.ok(data.indices instanceof Uint32Array)
  assert.deepEqual(Array.from(data.positions.slice(0, 3)), grid[0][0])
  assert.deepEqual(Array.from(data.positions.slice(15, 18)), grid[1][2])
  for (let t = 0; t < data.indices.length; t += 3) {
    const [ia, ib, ic] = [data.indices[t], data.indices[t + 1], data.indices[t + 2]]
    const a = [data.positions[ia * 3], data.positions[ia * 3 + 1], data.positions[ia * 3 + 2]]
    const b = [data.positions[ib * 3], data.positions[ib * 3 + 1], data.positions[ib * 3 + 2]]
    const c = [data.positions[ic * 3], data.positions[ic * 3 + 1], data.positions[ic * 3 + 2]]
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const ny = ab[2] * ac[0] - ab[0] * ac[2]
    assert.ok(ny > 0, 'triangle ' + t / 3 + ' faces +Y (ny=' + ny + ')')
  }
  // Larger grid: triangle count is (n-1)(m-1)*2
  const big = { ...shape, rows: { s: [0, 1, 2, 3], x: [0, 0, 0, 0], y: [0, 1, 2, 3], z: [0, 1, 2, 3], tx: [0, 0, 0, 0], tz: [1, 1, 1, 1] } }
  assert.equal(rampMeshData(big).indices.length, 3 * (4 - 1) * (3 - 1) * 2)
})

test('b2 runtime: contactsMatch truth table (contract §5.3)', () => {
  const player = { layer: CONTACT.player, mask: RAY_MASK }
  const camera = { layer: CONTACT.camera, mask: RAY_MASK }
  const probe = { layer: CONTACT.probe, mask: RAY_MASK }
  const sensorQuery = { layer: CONTACT.player, mask: SENSOR_MASK }
  const ground = { layer: LAYER.ground, mask: BLOCKING_MASK }
  const solid = { layer: LAYER.solid, mask: BLOCKING_MASK }
  const water = { layer: LAYER.water, mask: SENSOR_CONTACT_MASK }
  const trigger = { layer: LAYER.trigger, mask: SENSOR_CONTACT_MASK }
  assert.equal(contactsMatch(player, ground), true)
  assert.equal(contactsMatch(player, solid), true)
  assert.equal(contactsMatch(player, water), false) // layer matches but mask has no water bit
  assert.equal(contactsMatch(player, trigger), false)
  assert.equal(contactsMatch(camera, water), false)
  assert.equal(contactsMatch(probe, ground), true)
  assert.equal(contactsMatch(probe, solid), true)
  assert.equal(contactsMatch(probe, water), false)
  assert.equal(contactsMatch(ground, solid), false) // static-static
  assert.equal(contactsMatch(water, trigger), false)
  assert.equal(contactsMatch(sensorQuery, water), true)
  assert.equal(contactsMatch(sensorQuery, trigger), true)
  assert.equal(contactsMatch(sensorQuery, solid), false)
  assert.equal(contactsMatch(sensorQuery, ground), false)
})

// ---------------------------------------------------------------------------
// 2. Binding + loader error codes (no Havok needed)
// ---------------------------------------------------------------------------

test('b2 runtime: assertCollisionDocumentBinding accepts a well-bound document and rejects each mismatch', () => {
  const cell = { id: 'unit-cell', s: [0, 10] }
  const route = makeRoute()
  const good = makeDoc([boxProxy('b', 'solid', [0, 1, 0], [0.5, 0.5, 0.5])])
  assert.doesNotThrow(() => assertCollisionDocumentBinding(good, cell, route))
  // s comparison tolerance is 1e-9 inclusive
  assert.doesNotThrow(() => assertCollisionDocumentBinding({ ...good, s: [1e-10, 10 - 1e-10] }, cell, route))
  const bad = [
    ['schemaVersion', { ...good, schemaVersion: 'collider-proxy-v2' }],
    ['cellId', { ...good, cellId: 'another-cell' }],
    ['routeId', { ...good, routeId: 'another-route' }],
    ['s values', { ...good, s: [0, 10.01] }],
    ['s length', { ...good, s: [0] }],
    ['units', { ...good, units: 'cm' }],
    ['overlapM', { ...good, overlapM: 1.1 }],
    ['proxies empty', { ...good, proxies: [] }],
    ['proxies missing', { ...good, proxies: undefined }],
    ['portals missing', { ...good, portals: undefined }],
  ]
  for (const [name, doc] of bad) {
    let err = null
    try { assertCollisionDocumentBinding(doc, cell, route) } catch (e) { err = e }
    assert.ok(err instanceof CollisionDocumentError, name + ': throws CollisionDocumentError')
    assert.equal(err.code, 'collision_binding_mismatch', name + ': code')
    assert.equal(err.cellId, 'unit-cell', name + ': cellId')
    assert.equal(err.name, 'CollisionDocumentError', name + ': name')
  }
})

test('b2 runtime: collisionLayerMode classifies v1, every legacy format and unknown', () => {
  assert.equal(collisionLayerMode(null), 'missing')
  assert.equal(collisionLayerMode(undefined), 'missing')
  assert.equal(collisionLayerMode({ format: 'collider-proxy-v1', bytes: 0, records: [] }), 'v1')
  assert.deepEqual([...LEGACY_COLLISION_FORMATS].sort(), ['corridor-ramp-strip-probe-v1', 'stairs-ramp-rows-v1', 'street-obbs-v1'])
  for (const format of LEGACY_COLLISION_FORMATS) {
    assert.equal(collisionLayerMode({ format, bytes: 0, records: [] }), 'legacy')
  }
  assert.equal(collisionLayerMode({ format: 'mystery-v9', bytes: 0, records: [] }), 'unsupported')
  assert.equal(collisionLayerMode({ bytes: 0, records: [] }), 'unsupported')
})

test('b2 runtime: loadCollisionDocument returns doc/text/bytes and builds the record URL', async () => {
  const doc = makeDoc([boxProxy('b', 'solid', [0, 1, 0], [0.5, 0.5, 0.5])])
  const text = JSON.stringify(doc)
  const cell = { id: 'unit-cell', s: [0, 10], layers: { collision: collisionLayer() } }
  let seen = null
  const out = await loadCollisionDocument(cell, makeRoute(), {
    fetchImpl: async (url) => { seen = url; return okResponse(text) },
  })
  assert.equal(seen, './data/collision/unit-cell.collider-proxy.json')
  assert.deepEqual(out.doc, doc)
  assert.equal(out.text, text)
  assert.equal(out.bytes, Buffer.byteLength(text))
  assert.equal(out.record.url, 'collision/unit-cell.collider-proxy.json')
  // baseUrl override (used by the QA fixture): prefix + record.url
  let seen2 = null
  await loadCollisionDocument(cell, makeRoute(), {
    baseUrl: 'https://qa.test/data/',
    fetchImpl: async (url) => { seen2 = url; return okResponse(text) },
  })
  assert.equal(seen2, 'https://qa.test/data/collision/unit-cell.collider-proxy.json')
})

test('b2 runtime: loadCollisionDocument maps each failure to its CollisionDocumentError code', async () => {
  const doc = makeDoc([boxProxy('b', 'solid', [0, 1, 0], [0.5, 0.5, 0.5])])
  const text = JSON.stringify(doc)
  const route = makeRoute()
  const baseCell = (collision) => ({ id: 'unit-cell', s: [0, 10], layers: { collision } })
  const expectCode = async (label, cell, fetchImpl, code) => {
    let err = null
    try { await loadCollisionDocument(cell, route, { fetchImpl }) } catch (e) { err = e }
    assert.ok(err instanceof CollisionDocumentError, label + ': expected CollisionDocumentError, got ' + err)
    assert.equal(err.code, code, label + ': code')
    assert.equal(err.cellId, 'unit-cell', label + ': cellId')
  }
  await expectCode('missing layer', baseCell(null), async () => okResponse(text), 'collision_layer_missing')
  await expectCode('legacy format', baseCell(collisionLayer({}, { format: 'street-obbs-v1' })), async () => okResponse(text), 'collision_format_unsupported')
  await expectCode('unknown format', baseCell(collisionLayer({}, { format: 'mystery-v9' })), async () => okResponse(text), 'collision_format_unsupported')
  await expectCode('zero records', baseCell(collisionLayer({}, { records: [] })), async () => okResponse(text), 'collision_record_count')
  await expectCode('two records', baseCell(collisionLayer({}, { records: [collisionLayer().records[0], collisionLayer().records[0]] })), async () => okResponse(text), 'collision_record_count')
  await expectCode('record schema mismatch', baseCell(collisionLayer({ schemaVersion: 'street-obbs-v1' })), async () => okResponse(text), 'collision_record_schema_mismatch')
  await expectCode('fetch throws', baseCell(collisionLayer()), async () => { throw new Error('network down') }, 'collision_fetch_failed')
  await expectCode('HTTP 404', baseCell(collisionLayer()), async () => ({ ok: false, status: 404, text: async () => '' }), 'collision_fetch_failed')
  await expectCode('invalid JSON', baseCell(collisionLayer()), async () => okResponse('{ not json'), 'collision_json_invalid')
  await expectCode('binding mismatch', baseCell(collisionLayer()), async () => okResponse(JSON.stringify({ ...doc, cellId: 'other' })), 'collision_binding_mismatch')
  // loadCollisionCell uses the same path: the code survives untouched
  let err = null
  try { await loadCollisionCell(null, baseCell(collisionLayer()), route, { fetchImpl: async () => okResponse('{ nope') }) } catch (e) { err = e }
  assert.ok(err instanceof CollisionDocumentError)
  assert.equal(err.code, 'collision_json_invalid')
})

test('b2 runtime: loadCollisionCell fetches, binds and instantiates (real Havok)', async () => {
  const ctx = await newPhysicsScene()
  try {
    const doc = makeDoc([flatRamp('ramp'), boxProxy('solid', 'solid', [0, 1, 2], [0.5, 0.5, 0.5])])
    const text = JSON.stringify(doc)
    const cell = { id: 'unit-cell', s: [0, 10], layers: { collision: collisionLayer() } }
    const inst = await loadCollisionCell(ctx.scene, cell, makeRoute(), { fetchImpl: async () => okResponse(text) })
    assert.equal(inst.cellId, 'unit-cell')
    assert.equal(inst.proxies, 2)
    assert.equal(inst.bodies.length, 2)
    assert.equal(inst.bytes, Buffer.byteLength(text))
    assert.equal(inst.groundTriangles, 4)
    assert.equal(ctx.plugin._bodies.size, 2)
    assert.equal(ctx.plugin._shapes.size, 2)
    inst.dispose()
    assert.equal(ctx.plugin._bodies.size, 0)
    assert.equal(ctx.plugin._shapes.size, 0)
  } finally { await disposeScene(ctx) }
})

// ---------------------------------------------------------------------------
// 3. Real Havok: shape mapping, masks, triggers, dispose (F-01 / F-06 / F-07)
// ---------------------------------------------------------------------------

test('b2 runtime: six semantics -> one static body each, layer/mask and isTrigger set', async () => {
  const ctx = await newPhysicsScene()
  try {
    const doc = makeDoc([
      flatRamp('ramp', { length: 8 }),
      boxProxy('solid', 'solid', [0, 1, 3], [0.5, 0.5, 0.5], 0.3),
      boxProxy('rail', 'rail', [2, 1, 3], [0.07, 0.7, 2.0], 0),
      boxProxy('door', 'door', [-2, 1, 3], [0.2, 1, 0.2], 0),
      boxProxy('water', 'water', [0, 0.2, 10], [0.5, 0.2, 0.5], 0),
      boxProxy('trigger', 'trigger', [2, 0.5, 10], [0.3, 0.5, 0.3], 0),
    ])
    assert.equal(ctx.plugin._bodies.size, 0)
    assert.equal(ctx.plugin._shapes.size, 0)
    const inst = instantiateCollisionDocument(ctx.scene, doc, 999)
    assert.equal(inst.proxies, 6)
    assert.equal(inst.bytes, 999)
    assert.equal(inst.bodies.length, 6)
    assert.equal(inst.shapes.length, 6)
    assert.equal(inst.nodes.length, 6)
    assert.equal(inst.tempMeshes.length, 1) // only the ramp needs a temp mesh
    assert.deepEqual(inst.semanticCounts, { ground: 1, solid: 1, rail: 1, door: 1, water: 1, trigger: 1 })
    assert.equal(inst.groundTriangles, 4)
    assert.equal(inst.trimeshTriangles, 0)
    assert.equal(ctx.plugin._bodies.size, 6)
    assert.equal(ctx.plugin._shapes.size, 6)
    assert.equal(ctx.scene.meshes.length, 1)
    assert.equal(ctx.scene.transformNodes.length, 6)
    doc.proxies.forEach((p, i) => {
      const shape = inst.shapes[i]
      const node = inst.nodes[i]
      assert.equal(shape.filterMembershipMask, p.layer, p.id + ' membership')
      assert.equal(shape.filterCollideMask, p.mask, p.id + ' collide mask')
      assert.equal(shape.isTrigger, p.semantic === 'water' || p.semantic === 'trigger', p.id + ' trigger flag')
      assert.equal(inst.bodies[i].motionType, PhysicsMotionType.STATIC, p.id + ' static')
      assert.equal(inst.bodies[i].shape, shape, p.id + ' body.shape')
      // identity node: all geometry stays in the document's world coordinates
      assert.equal(node.position.x, 0)
      assert.equal(node.position.y, 0)
      assert.equal(node.position.z, 0)
      const rq = node.rotationQuaternion
      if (rq) assert.deepEqual(rq.asArray(), [0, 0, 0, 1], p.id + ' identity rotation')
    })
    inst.dispose()
    assert.equal(ctx.plugin._bodies.size, 0)
    assert.equal(ctx.plugin._shapes.size, 0)
    assert.equal(ctx.scene.meshes.length, 0)
    assert.equal(ctx.scene.transformNodes.length, 0)
  } finally { await disposeScene(ctx) }
})

test('b2 runtime: F-01 — PhysicsShapeBox extents are total size (2 * halfExtents), proven by bbox and raycast', async () => {
  const ctx = await newPhysicsScene()
  try {
    const half = [0.5, 0.5, 0.5]
    const doc = makeDoc([
      boxProxy('b', 'solid', [0, 2, 0], half, 0),
      boxProxy('rot', 'solid', [3, 1, 0], [0.5, 0.5, 0.25], 0.3),
    ])
    const inst = instantiateCollisionDocument(ctx.scene, doc)
    const bb = inst.shapes[0].getBoundingBox()
    const want = boxAabb(doc.proxies[0].shape)
    assertBBox(bb, want.min, want.max, 1e-4, 'axis-aligned')
    // total size, not half size: y span is 2*halfExtents[1] (= 1.0), not half (= 0.5)
    assert.ok(Math.abs((bb.maximum.y - bb.minimum.y) - 2 * half[1]) < 1e-4)
    assert.ok(Math.abs((bb.maximum.x - bb.minimum.x) - 2 * half[0]) < 1e-4)
    // ray raycast at y=center: hits x=0.5 (halfExtents), not x=0.25 (old half-size bug)
    const pe = ctx.scene.getPhysicsEngine()
    const q = { membership: CONTACT.probe, collideWith: RAY_MASK, shouldHitTriggers: false }
    const hitCenter = pe.raycast(new Vector3(2, 2, 0), new Vector3(0, 2, 0), q)
    assert.equal(hitCenter.hasHit, true)
    assert.ok(Math.abs(hitCenter.hitPointWorld.x - half[0]) < 0.01, 'hit at halfExtents, got x=' + hitCenter.hitPointWorld.x)
    // 0.98 * halfExtents below the top face still hits -> the box is NOT the old half-size box
    const hitNearTop = pe.raycast(new Vector3(2, 2.49, 0), new Vector3(0, 2.49, 0), q)
    assert.equal(hitNearTop.hasHit, true)
    assert.ok(Math.abs(hitNearTop.hitPointWorld.x - half[0]) < 0.01)
    // just above the top face misses
    assert.equal(pe.raycast(new Vector3(2, 2.51, 0), new Vector3(0, 2.51, 0), q).hasHit, false)
    // rotated box: Havok's getBoundingBox is a slightly conservative (lower) AABB of the
    // rotated box — empirically <= ~0.0062 m error at 45 deg (0.015*(|cos|+|sin|-1)); it is
    // NOT an exact analytic AABB. Allow 0.01 here; the yaw=0 check above is exact.
    const rotBb = inst.shapes[1].getBoundingBox()
    const rotWant = boxAabb(doc.proxies[1].shape)
    const rotDiff = Math.max(
      Math.abs(rotBb.minimum.x - rotWant.min[0]), Math.abs(rotBb.minimum.y - rotWant.min[1]), Math.abs(rotBb.minimum.z - rotWant.min[2]),
      Math.abs(rotBb.maximum.x - rotWant.max[0]), Math.abs(rotBb.maximum.y - rotWant.max[1]), Math.abs(rotBb.maximum.z - rotWant.max[2]),
    )
    assert.ok(rotDiff <= 0.01, 'rotated bbox within 0.01 of boxAabb (got ' + rotDiff + ')')
    assert.ok(rotBb.maximum.x <= rotWant.max[0] + 1e-4 && rotBb.maximum.z <= rotWant.max[2] + 1e-4)
    inst.dispose()
  } finally { await disposeScene(ctx) }
})

test('b2 runtime: raycast / point proximity filter truth table with real triggers', async () => {
  const ctx = await newPhysicsScene()
  try {
    const doc = makeDoc([
      boxProxy('solid', 'solid', [0, 1, 0], [0.5, 0.5, 0.5]),
      boxProxy('water', 'water', [10, 1, 0], [0.5, 0.5, 0.5]),
      boxProxy('trigger', 'trigger', [20, 1, 0], [0.5, 0.5, 0.5]),
    ])
    const inst = instantiateCollisionDocument(ctx.scene, doc)
    const pe = ctx.scene.getPhysicsEngine()
    const down = (x, query) => pe.raycast(new Vector3(x, 5, 0), new Vector3(x, -1, 0), query)
    const probeQuery = { membership: CONTACT.probe, collideWith: RAY_MASK, shouldHitTriggers: false }
    assert.equal(down(0, probeQuery).hasHit, true, 'probe ray hits solid')
    assert.equal(down(10, probeQuery).hasHit, false, 'probe ray skips water')
    assert.equal(down(20, probeQuery).hasHit, false, 'probe ray skips trigger')
    // RAY_MASK has no sensor bits: enabling triggers does not expose water/trigger to probes
    assert.equal(down(10, { ...probeQuery, shouldHitTriggers: true }).hasHit, false)
    // sensor ray query: player membership + SENSOR_MASK reaches water/trigger only
    const sensorQuery = { membership: CONTACT.player, collideWith: SENSOR_MASK, shouldHitTriggers: true }
    assert.equal(down(0, sensorQuery).hasHit, false, 'sensor query ignores solid')
    assert.equal(down(10, sensorQuery).hasHit, true, 'sensor query hits water')
    assert.equal(down(20, sensorQuery).hasHit, true, 'sensor query hits trigger')
    assert.equal(down(10, { ...sensorQuery, shouldHitTriggers: false }).hasHit, false, 'trigger flag is required')

    const proximity = (x, collideWith, shouldHitTriggers) => {
      const r = new ProximityCastResult()
      ctx.plugin.pointProximity({
        position: new Vector3(x, 1, 0),
        maxDistance: 0.01,
        collisionFilter: { membership: CONTACT.player, collideWith },
        shouldHitTriggers,
      }, r)
      return r.hasHit
    }
    assert.equal(proximity(0, SENSOR_MASK, true), false, 'pointProximity SENSOR_MASK ignores solid')
    assert.equal(proximity(10, SENSOR_MASK, true), true, 'pointProximity SENSOR_MASK hits water')
    assert.equal(proximity(20, SENSOR_MASK, true), true, 'pointProximity SENSOR_MASK hits trigger')
    assert.equal(proximity(10, SENSOR_MASK, false), false, 'pointProximity needs shouldHitTriggers')
    assert.equal(proximity(0, RAY_MASK, true), true, 'pointProximity RAY_MASK hits solid')
    assert.equal(proximity(10, RAY_MASK, true), false, 'pointProximity RAY_MASK skips water')
    inst.dispose()
  } finally { await disposeScene(ctx) }
})

test('b2 runtime: F-06 — capsule is blocked by solid/rail/door and passes water/trigger (isTrigger)', async () => {
  async function walkInto(semantic) {
    const ctx = await newPhysicsScene()
    try {
      const doc = makeDoc([
        flatRamp('ramp', { length: 30, halfWidth: 3 }),
        boxProxy('block', semantic, [0, 0.5, 3], [1, 0.5, 1]),
      ])
      const inst = instantiateCollisionDocument(ctx.scene, doc)
      const pc = new PlayerController(ctx.scene, new Vector3(0, 0.1, 0))
      applyConsumerFilter(pc.controller.shape, 'player')
      for (let i = 0; i < 8; i++) pc.step({ forward: 0, strafe: 0, run: false, jump: false, yaw: 0 })
      let snap = pc.snapshot(0, 0)
      for (let i = 0; i < 120; i++) snap = pc.step({ forward: 1, strafe: 0, run: false, jump: false, yaw: 0 })
      pc.dispose()
      disposeCollisionCellInstance(inst)
      return snap
    } finally { await disposeScene(ctx) }
  }
  for (const semantic of ['solid', 'rail', 'door']) {
    const end = await walkInto(semantic)
    assert.ok(end.z < 1.9, semantic + ' blocks the player capsule (end z=' + end.z.toFixed(3) + ')')
    assert.equal(end.grounded, true, semantic + ': player stays grounded')
  }
  for (const semantic of ['water', 'trigger']) {
    const end = await walkInto(semantic)
    assert.ok(end.z > 3.5, semantic + ' does NOT block the player capsule (end z=' + end.z.toFixed(3) + ')')
    assert.equal(end.grounded, true, semantic + ': player stays grounded')
  }
})

test('b2 runtime: disposeCollisionCellInstance is idempotent and returns engine counts to baseline (F-07)', async () => {
  const ctx = await newPhysicsScene()
  try {
    assert.equal(ctx.plugin._bodies.size, 0)
    assert.equal(ctx.plugin._shapes.size, 0)
    const doc = makeDoc([flatRamp('ramp'), boxProxy('solid', 'solid', [0, 1, 2], [0.5, 0.5, 0.5])])
    const inst = instantiateCollisionDocument(ctx.scene, doc, 77)
    assert.equal(ctx.plugin._bodies.size, 2)
    assert.equal(ctx.plugin._shapes.size, 2)
    assert.equal(ctx.scene.meshes.length, 1)
    assert.equal(ctx.scene.transformNodes.length, 2)
    assert.equal(inst.disposed, false)
    inst.dispose()
    assert.equal(inst.disposed, true)
    assert.equal(ctx.plugin._bodies.size, 0, 'bodies released')
    assert.equal(ctx.plugin._shapes.size, 0, 'shapes released (PhysicsBody.dispose does NOT release shapes)')
    assert.equal(ctx.scene.meshes.length, 0, 'temp ramp mesh released')
    assert.equal(ctx.scene.transformNodes.length, 0, 'nodes released')
    assert.ok(inst.bodies.every((b) => b.isDisposed === true))
    assert.ok(inst.shapes.every((s) => s._isDisposed === true))
    disposeCollisionCellInstance(inst) // must be a no-op
    assert.equal(ctx.plugin._bodies.size, 0)
    assert.equal(ctx.plugin._shapes.size, 0)
  } finally { await disposeScene(ctx) }
})

test('b2 runtime: a bad shape rolls back partially instantiated proxies', async () => {
  const ctx = await newPhysicsScene()
  try {
    const doc = makeDoc([
      boxProxy('ok', 'solid', [0, 1, 0], [0.5, 0.5, 0.5]),
      proxy('bad', 'solid', { type: 'sphere', center: [0, 1, 0], radius: 1 }),
    ])
    let err = null
    try { instantiateCollisionDocument(ctx.scene, doc) } catch (e) { err = e }
    assert.ok(err instanceof CollisionDocumentError)
    assert.equal(err.code, 'collision_unsupported_shape')
    assert.equal(err.cellId, 'unit-cell')
    assert.equal(ctx.plugin._bodies.size, 0, 'no leaked bodies after rollback')
    assert.equal(ctx.plugin._shapes.size, 0, 'no leaked shapes after rollback')
    assert.equal(ctx.scene.meshes.length, 0)
    assert.equal(ctx.scene.transformNodes.length, 0)
  } finally { await disposeScene(ctx) }
})

test('b2 runtime: cylinder, capsule, convex and trimesh map to Havok geometry', async () => {
  const ctx = await newPhysicsScene()
  try {
    const convexPts = []
    for (const x of [-0.5, 0.5]) for (const y of [1, 2]) for (const z of [-0.5, 0.5]) convexPts.push([4 + x, y, z])
    const triVerts = [[5.5, 1, -0.5], [6.5, 1, -0.5], [6.5, 1, 0.5], [5.5, 1, 0.5]]
    const doc = makeDoc([
      proxy('cyl', 'solid', { type: 'cylinder', center: [0, 2, 0], radius: 0.3, height: 1.5 }),
      proxy('cap', 'solid', { type: 'capsule', a: [2, 1, 0], b: [2, 2, 0], radius: 0.2 }),
      proxy('convex', 'solid', { type: 'convex', points: convexPts }),
      proxy('tri', 'solid', { type: 'trimesh', vertices: triVerts, indices: [[0, 2, 1], [0, 3, 2]] }),
    ])
    const inst = instantiateCollisionDocument(ctx.scene, doc)
    assert.equal(inst.shapes.length, 4)
    assert.equal(inst.tempMeshes.length, 2, 'convex + trimesh temp meshes')
    assert.equal(inst.trimeshTriangles, 2)
    assert.equal(inst.groundTriangles, 0)
    assertBBox(inst.shapes[0].getBoundingBox(), [-0.3, 1.25, -0.3], [0.3, 2.75, 0.3], 5e-4, 'cylinder')
    assertBBox(inst.shapes[1].getBoundingBox(), [1.8, 0.8, -0.2], [2.2, 2.2, 0.2], 5e-4, 'capsule')
    assertBBox(inst.shapes[2].getBoundingBox(), [3.5, 1, -0.5], [4.5, 2, 0.5], 5e-4, 'convex')
    assertBBox(inst.shapes[3].getBoundingBox(), [5.5, 1, -0.5], [6.5, 1, 0.5], 5e-4, 'trimesh')
    const pe = ctx.scene.getPhysicsEngine()
    const q = { membership: CONTACT.probe, collideWith: RAY_MASK, shouldHitTriggers: false }
    const down = (x) => pe.raycast(new Vector3(x, 5, 0), new Vector3(x, -1, 0), q)
    assert.ok(Math.abs(down(0).hitPointWorld.y - 2.75) < 0.02, 'cylinder top hit')
    assert.ok(Math.abs(down(2).hitPointWorld.y - 2.2) < 0.02, 'capsule top hit')
    assert.ok(Math.abs(down(4).hitPointWorld.y - 2) < 0.02, 'convex top hit')
    assert.ok(Math.abs(down(6).hitPointWorld.y - 1) < 0.02, 'trimesh quad hit')
    inst.dispose()
  } finally { await disposeScene(ctx) }
})

test('b2 runtime: applyConsumerFilter writes the contract consumer membership / collide mask', async () => {
  const ctx = await newPhysicsScene()
  try {
    const { Quaternion } = await import('@babylonjs/core/Maths/math.vector.js')
    const { PhysicsShapeBox } = await import('@babylonjs/core/Physics/v2/physicsShape.js')
    const shape = new PhysicsShapeBox(new Vector3(0, 0, 0), Quaternion.Identity(), new Vector3(1, 1, 1), ctx.scene)
    for (const [consumer, expected] of Object.entries(CONSUMER_FILTER)) {
      applyConsumerFilter(shape, consumer)
      assert.equal(shape.filterMembershipMask, expected.membership, consumer + ' membership')
      assert.equal(shape.filterCollideMask, expected.collideMask, consumer + ' collide mask')
      assert.equal(shape.filterCollideMask, RAY_MASK)
    }
    assert.equal(CONSUMER_FILTER.player.membership, CONTACT.player)
    assert.equal(CONSUMER_FILTER.npc.membership, CONTACT.npc)
    assert.equal(CONSUMER_FILTER.camera.membership, CONTACT.camera)
    assert.equal(CONSUMER_FILTER.probe.membership, CONTACT.probe)
    shape.dispose()
  } finally { await disposeScene(ctx) }
})
