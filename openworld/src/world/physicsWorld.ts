/**
 * B2 collision runtime — collider-proxy-v1 document -> static Havok shapes.
 *
 * Contract: docs/plans/B2-collision-contract.md §3.3 / §5.3; adoption plan §5.
 *
 * Invariants enforced here:
 *   - one proxy = one identity TransformNode + one STATIC PhysicsBody + one shape;
 *     all shape geometry is expressed in the document's world coordinates;
 *   - PhysicsShapeBox extents are the TOTAL size: extents = 2 * halfExtents (F-01);
 *   - shape.filterMembershipMask = proxy.layer, shape.filterCollideMask = proxy.mask,
 *     set AFTER the shape is attached to its body;
 *   - water/trigger proxies are isTrigger = true (the character controller's internal
 *     queries do not apply the collision filter mask — F-06);
 *   - dispose order body -> shape -> tempMesh -> node, idempotent via `disposed`;
 *     PhysicsBody.dispose() does NOT dispose its shape (F-07).
 *
 * This module is pure instantiation: it never fetches, never reads guides, and never
 * builds collision from visual meshes. `collisionLoader.ts` owns fetching/binding.
 */

import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js'
import { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody.js'
import {
  PhysicsShapeBox,
  PhysicsShapeCapsule,
  PhysicsShapeConvexHull,
  PhysicsShapeCylinder,
  PhysicsShapeMesh,
} from '@babylonjs/core/Physics/v2/physicsShape.js'
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin.js'
import type { PhysicsShape } from '@babylonjs/core/Physics/v2/physicsShape.js'
import type { Scene } from '@babylonjs/core/scene.js'
import { COLLIDER_PROXY_SCHEMA_VERSION, CONTACT, RAY_MASK, expandRampGrid } from './colliderProxy.ts'
import type {
  BoxShape,
  CapsuleShape,
  ColliderProxy,
  ColliderProxyDocument,
  ColliderSemantic,
  ColliderShape,
  ConvexShape,
  CylinderShape,
  RampShape,
  TrimeshShape,
} from './colliderProxy.ts'
import type { WorldCell, WorldRoute } from './worldContract.ts'
import { isWalkableUnionActive, isWalkableUnionDoc, isW37InteriorColliderDoc, noteLegacyCollisionSuppressed, noteUnionDocInstantiated } from './walkableUnion.ts'

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export type CollisionErrorCode =
  | 'collision_layer_missing'
  | 'collision_format_unsupported'
  | 'collision_record_count'
  | 'collision_record_schema_mismatch'
  | 'collision_fetch_failed'
  | 'collision_json_invalid'
  | 'collision_binding_mismatch'
  | 'collision_unsupported_shape'

/** Fail-closed collision load error: the cell must stay gated, never fall back to legacy data. */
export class CollisionDocumentError extends Error {
  readonly code: CollisionErrorCode
  readonly cellId: string

  constructor(code: CollisionErrorCode, cellId: string, message: string) {
    super(message)
    this.name = 'CollisionDocumentError'
    this.code = code
    this.cellId = cellId
  }
}

// ---------------------------------------------------------------------------
// Instance types
// ---------------------------------------------------------------------------

export interface CollisionCellInstance {
  cellId: string
  document: ColliderProxyDocument
  bytes: number
  bodies: PhysicsBody[]
  shapes: PhysicsShape[]
  nodes: TransformNode[]
  tempMeshes: Mesh[]
  proxies: number
  semanticCounts: Record<ColliderSemantic, number>
  groundTriangles: number
  trimeshTriangles: number
  disposed: boolean
  dispose(): void
}

export type CollisionConsumer = 'player' | 'npc' | 'camera' | 'probe'

/** Consumer membership / collide-mask profile (contract §5.3). */
export const CONSUMER_FILTER: Readonly<Record<CollisionConsumer, { membership: number; collideMask: number }>> = {
  player: { membership: CONTACT.player, collideMask: RAY_MASK },
  npc: { membership: CONTACT.npc, collideMask: RAY_MASK },
  camera: { membership: CONTACT.camera, collideMask: RAY_MASK },
  probe: { membership: CONTACT.probe, collideMask: RAY_MASK },
}

// ---------------------------------------------------------------------------
// Binding
// ---------------------------------------------------------------------------

/**
 * Runtime top-level binding check (contract §3.3.2). Schema / semantic correctness is
 * validated offline by validateColliderProxyDocument; this is the cheap runtime gate.
 * Any mismatch is a `collision_binding_mismatch` -> cell.failed, no fallback.
 */
export function assertCollisionDocumentBinding(doc: unknown, cell: WorldCell, route: WorldRoute): asserts doc is ColliderProxyDocument {
  const fail = (message: string): never => {
    throw new CollisionDocumentError('collision_binding_mismatch', cell.id, message)
  }
  if (typeof doc !== 'object' || doc === null || Array.isArray(doc)) fail('collision document is not an object')
  const d = doc as Record<string, unknown>
  if (d.schemaVersion !== COLLIDER_PROXY_SCHEMA_VERSION) {
    fail(`schemaVersion ${JSON.stringify(d.schemaVersion)} !== ${COLLIDER_PROXY_SCHEMA_VERSION}`)
  }
  if (d.cellId !== cell.id) fail(`document cellId ${JSON.stringify(d.cellId)} !== cell.id ${JSON.stringify(cell.id)}`)
  if (d.routeId !== route.id) fail(`document routeId ${JSON.stringify(d.routeId)} !== route.id ${JSON.stringify(route.id)}`)
  const s = d.s
  if (
    !Array.isArray(s) || s.length !== 2
    || typeof s[0] !== 'number' || typeof s[1] !== 'number'
    || !Number.isFinite(s[0]) || !Number.isFinite(s[1])
    || Math.abs(s[0] - cell.s[0]) > 1e-9 || Math.abs(s[1] - cell.s[1]) > 1e-9
  ) {
    fail(`document s ${JSON.stringify(s)} !== cell.s ${JSON.stringify(cell.s)} (tolerance 1e-9)`)
  }
  if (d.units !== 'm') fail(`document units ${JSON.stringify(d.units)} !== 'm'`)
  if (d.overlapM !== route.streaming.groundOverlapM) {
    fail(`document overlapM ${JSON.stringify(d.overlapM)} !== route.streaming.groundOverlapM ${route.streaming.groundOverlapM}`)
  }
  if (!Array.isArray(d.proxies) || d.proxies.length < 1) fail('document proxies must be a non-empty array')
  if (!Array.isArray(d.portals)) fail('document portals must be an array')
}

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------

/**
 * F-01: Havok's PhysicsShapeBox extents are the TOTAL size of the box, not half extents.
 * The legacy code passed halfExtents straight through (colliders were half size). The
 * v1 contract (collision contract §4.3) defines halfExtents, so extents = 2 * half.
 */
export function boxExtentsFromHalfExtents(halfExtents: readonly [number, number, number]): [number, number, number] {
  return [halfExtents[0] * 2, halfExtents[1] * 2, halfExtents[2] * 2]
}

/**
 * Expand a ramp proxy to its world-space triangle strip (contract §4.5 / adoption §5.4).
 * Reuses colliderProxy.expandRampGrid's tangent / normal / lateral math verbatim.
 * Lats ascend -> the index winding below gives upward (+Y) face normals in a
 * right-handed scene (production sets scene.useRightHandedSystem = true).
 */
export function rampMeshData(shape: RampShape): { positions: Float32Array; indices: Uint32Array } {
  const grid = expandRampGrid(shape)
  const n = grid.length
  const m = n > 0 ? grid[0].length : 0
  const positions = new Float32Array(n * m * 3)
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const p = grid[i][j]
      const k = (i * m + j) * 3
      positions[k] = p[0]
      positions[k + 1] = p[1]
      positions[k + 2] = p[2]
    }
  }
  const indices: number[] = []
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < m - 1; j++) {
      const a = i * m + j
      const b = a + 1
      const c = (i + 1) * m + j
      const d = c + 1
      indices.push(a, b, c, b, d, c)
    }
  }
  return { positions, indices: Uint32Array.from(indices) }
}

function makeTempMesh(scene: Scene, name: string, positions: Float32Array, indices?: Uint32Array): Mesh {
  const mesh = new Mesh(name, scene)
  const vd = new VertexData()
  vd.positions = positions
  if (indices) vd.indices = indices
  vd.applyToMesh(mesh, true)
  mesh.isVisible = false
  mesh.isPickable = false
  mesh.checkCollisions = false
  mesh.metadata = { collisionTempMesh: true }
  return mesh
}

export interface BuiltCollisionShape {
  shape: PhysicsShape
  /** Temporary mesh backing a ramp / trimesh / convex shape; must be disposed with the instance. */
  mesh?: Mesh
}

/** Build the Havok shape for one proxy (world-space geometry, body/node are identity). */
export function buildProxyShape(scene: Scene, proxy: ColliderProxy, cellId = 'unknown'): BuiltCollisionShape {
  const shape = proxy?.shape as ColliderShape | undefined
  if (!shape || typeof shape !== 'object' || typeof (shape as { type?: unknown }).type !== 'string') {
    throw new CollisionDocumentError('collision_unsupported_shape', cellId, `proxy ${String(proxy?.id)} has no shape`)
  }
  switch (shape.type) {
    case 'box': {
      const box = shape as BoxShape
      const extents = boxExtentsFromHalfExtents(box.halfExtents)
      return {
        shape: new PhysicsShapeBox(
          new Vector3(box.center[0], box.center[1], box.center[2]),
          Quaternion.FromEulerAngles(0, box.yawRad, 0),
          new Vector3(extents[0], extents[1], extents[2]),
          scene,
        ),
      }
    }
    case 'cylinder': {
      const c = shape as CylinderShape
      const half = c.height / 2
      return {
        shape: new PhysicsShapeCylinder(
          new Vector3(c.center[0], c.center[1] - half, c.center[2]),
          new Vector3(c.center[0], c.center[1] + half, c.center[2]),
          c.radius,
          scene,
        ),
      }
    }
    case 'capsule': {
      const c = shape as CapsuleShape
      return {
        shape: new PhysicsShapeCapsule(
          new Vector3(c.a[0], c.a[1], c.a[2]),
          new Vector3(c.b[0], c.b[1], c.b[2]),
          c.radius,
          scene,
        ),
      }
    }
    case 'convex': {
      const c = shape as ConvexShape
      const positions = new Float32Array(c.points.length * 3)
      for (let i = 0; i < c.points.length; i++) {
        positions[i * 3] = c.points[i][0]
        positions[i * 3 + 1] = c.points[i][1]
        positions[i * 3 + 2] = c.points[i][2]
      }
      const mesh = makeTempMesh(scene, 'colmesh:' + proxy.id, positions)
      return { shape: new PhysicsShapeConvexHull(mesh, scene), mesh }
    }
    case 'ramp': {
      const data = rampMeshData(shape as RampShape)
      const mesh = makeTempMesh(scene, 'colmesh:' + proxy.id, data.positions, data.indices)
      return { shape: new PhysicsShapeMesh(mesh, scene), mesh }
    }
    case 'trimesh': {
      const t = shape as TrimeshShape
      const positions = new Float32Array(t.vertices.length * 3)
      for (let i = 0; i < t.vertices.length; i++) {
        positions[i * 3] = t.vertices[i][0]
        positions[i * 3 + 1] = t.vertices[i][1]
        positions[i * 3 + 2] = t.vertices[i][2]
      }
      const tri = t.indices
      const indices = new Uint32Array(tri.length * 3)
      for (let i = 0; i < tri.length; i++) {
        indices[i * 3] = tri[i][0]
        indices[i * 3 + 1] = tri[i][1]
        indices[i * 3 + 2] = tri[i][2]
      }
      const mesh = makeTempMesh(scene, 'colmesh:' + proxy.id, positions, indices)
      return { shape: new PhysicsShapeMesh(mesh, scene), mesh }
    }
    default:
      throw new CollisionDocumentError(
        'collision_unsupported_shape',
        cellId,
        `proxy ${proxy.id} has unsupported shape type ${JSON.stringify((shape as { type?: unknown }).type)}`,
      )
  }
}

// ---------------------------------------------------------------------------
// Instantiation
// ---------------------------------------------------------------------------

function zeroSemanticCounts(): Record<ColliderSemantic, number> {
  return { ground: 0, solid: 0, rail: 0, door: 0, water: 0, trigger: 0 }
}

/**
 * Instantiate every proxy of a bound `collider-proxy-v1` document as a static Havok body.
 * The body/node transform is identity: all geometry is already in world coordinates.
 * Throws CollisionDocumentError on unsupported shapes after cleaning up what was built.
 */
export function instantiateCollisionDocument(scene: Scene, doc: ColliderProxyDocument, bytes = 0): CollisionCellInstance {
  // W31 seam: in walkable-union mode the UE-style combined per-chunk collider is the ONLY collision.
  // Legacy per-system documents (terrain corridor, 26 landmark collisions, city-street, street-C)
  // are superseded: skip Havok instantiation so no body is duplicated. Callers still receive a valid
  // (empty) CollisionCellInstance so their bookkeeping/清理 paths keep working during the seam window.
  if (isWalkableUnionActive()) {
    if (isWalkableUnionDoc(doc)) {
      noteUnionDocInstantiated(doc)
    } else if (isW37InteriorColliderDoc(doc)) {
      // W37: interior cells own collider-proxy-v1 docs (generator build-w37-interiors) that are NOT
      // part of the W31 route union; instantiate them for real (26 W37 collision docs) but do not
      // count them as W31 union chunks in the union debug stats.
    } else {
      noteLegacyCollisionSuppressed(doc)
      return emptySupersededCollisionInstance(doc, bytes)
    }
  }
  const bodies: PhysicsBody[] = []
  const shapes: PhysicsShape[] = []
  const nodes: TransformNode[] = []
  const tempMeshes: Mesh[] = []
  const semanticCounts = zeroSemanticCounts()
  const instance: CollisionCellInstance = {
    cellId: doc.cellId,
    document: doc,
    bytes,
    bodies,
    shapes,
    nodes,
    tempMeshes,
    proxies: doc.proxies.length,
    semanticCounts,
    groundTriangles: 0,
    trimeshTriangles: 0,
    disposed: false,
    dispose(): void {
      disposeCollisionCellInstance(instance)
    },
  }

  try {
    for (const proxy of doc.proxies) {
      const node = new TransformNode('col:' + doc.cellId + ':' + proxy.id, scene)
      node.computeWorldMatrix(true)
      let built: BuiltCollisionShape | undefined
      let body: PhysicsBody | undefined
      try {
        built = buildProxyShape(scene, proxy, doc.cellId)
        body = new PhysicsBody(node, PhysicsMotionType.STATIC, false, scene)
        body.shape = built.shape
        // §5.3: masks are set AFTER the shape is attached to its body (Havok filter info).
        built.shape.filterMembershipMask = proxy.layer
        built.shape.filterCollideMask = proxy.mask
        // F-06: the character controller's internal queries ignore collision-filter masks;
        // water/trigger shapes must be triggers so they never block the player capsule.
        if (proxy.semantic === 'water' || proxy.semantic === 'trigger') built.shape.isTrigger = true
      } catch (error) {
        // Clean up the partial proxy before propagating.
        try { body?.dispose() } catch { /* best effort */ }
        try { built?.shape.dispose() } catch { /* best effort */ }
        try { built?.mesh?.dispose(false, true) } catch { /* best effort */ }
        try { node.dispose() } catch { /* best effort */ }
        throw error
      }
      bodies.push(body)
      shapes.push(built.shape)
      nodes.push(node)
      if (built.mesh) tempMeshes.push(built.mesh)
      if (Object.prototype.hasOwnProperty.call(semanticCounts, proxy.semantic)) semanticCounts[proxy.semantic] += 1
      const shape = proxy.shape
      if (proxy.semantic === 'ground' && shape.type === 'ramp') {
        instance.groundTriangles += (shape.rows.s.length - 1) * (shape.lats.length - 1) * 2
      }
      if (shape.type === 'trimesh') instance.trimeshTriangles += shape.indices.length
    }
  } catch (error) {
    disposeCollisionCellInstance(instance)
    throw error
  }
  return instance
}

/** W31 seam: zero-body stand-in for a legacy collision document superseded by the walkable union. */
function emptySupersededCollisionInstance(doc: ColliderProxyDocument, bytes: number): CollisionCellInstance {
  const semanticCounts: Record<ColliderSemantic, number> = { ground: 0, solid: 0, rail: 0, door: 0, water: 0, trigger: 0 }
  const instance: CollisionCellInstance = {
    cellId: doc.cellId, document: doc, bytes,
    bodies: [], shapes: [], nodes: [], tempMeshes: [],
    proxies: 0, semanticCounts, groundTriangles: 0, trimeshTriangles: 0, disposed: false,
    dispose(): void { disposeCollisionCellInstance(instance) },
  }
  return instance
}

/**
 * F-07: PhysicsBody.dispose() only detaches the shape; it never calls shape.dispose().
 * Dispose order: body -> shape -> tempMesh -> node. Idempotent via the `disposed` flag.
 */
export function disposeCollisionCellInstance(inst: CollisionCellInstance): void {
  if (inst.disposed) return
  inst.disposed = true
  for (const body of inst.bodies) body.dispose()
  for (const shape of inst.shapes) shape.dispose()
  for (const mesh of inst.tempMeshes) mesh.dispose(false, true)
  for (const node of inst.nodes) node.dispose()
}

/** Consumer filter profile for a player / NPC / camera / probe shape (contract §5.3). */
export function applyConsumerFilter(shape: PhysicsShape, consumer: CollisionConsumer): void {
  const filter = CONSUMER_FILTER[consumer]
  shape.filterMembershipMask = filter.membership
  shape.filterCollideMask = filter.collideMask
}