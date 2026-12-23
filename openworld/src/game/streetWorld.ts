import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js'
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js'
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js'
import { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js'
import { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody.js'
import { PhysicsShapeBox, PhysicsShapeMesh } from '@babylonjs/core/Physics/v2/physicsShape.js'
import { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin.js'
import { SceneLoader } from '@babylonjs/core/Loading/sceneLoader.js'
import '@babylonjs/loaders/glTF/2.0'
import type { Scene } from '@babylonjs/core/scene.js'
import { fetchJson, streetAtS, type StreetColliderData } from './data'
import { createStreetGuide } from './routeGuide'
import type { LoadStats, ZoneRuntime } from './zone'
import type { WorldCell, WorldRoute } from '../world/worldContract'
import { collisionLayerMode, loadCollisionCell } from '../world/collisionLoader'
import { CollisionDocumentError, disposeCollisionCellInstance, type CollisionCellInstance } from '../world/physicsWorld'

export interface StreetProgress {
  phase: string
  loaded?: number
  total?: number
}

interface LoadedCell {
  spec: WorldCell
  meshes: Mesh[]
  /** collider-proxy-v1 instance (v1 cells). */
  collision: CollisionCellInstance | null
  /** Legacy collision resources — transition only; removed with the legacy path at cutover. */
  ground?: Mesh
  bodies?: PhysicsBody[]
  nodes?: TransformNode[]
  collisionMs: number
  bytes: number
  triangles: number
}

/**
 * P1 street runtime. Data comes from the build-world bake: three spatial cells,
 * a normalized guide lane, and per-cell collider subsets. The current cell is
 * required before movement; the next cell is fetched in the background; old
 * cells are disposed after a hysteresis window. Render meshes are never used
 * as walk colliders.
 */
export async function loadStreetZone(scene: Scene, onProgress: ((p: StreetProgress) => void) | undefined, route: WorldRoute): Promise<ZoneRuntime> {
  const t0 = performance.now()
  onProgress?.({ phase: '读取标准化路线与 cell…' })
  const tf = performance.now()
  const data = await fetchJson<StreetColliderData>('./data/' + route.guide.url)
  const fetchMs = performance.now() - tf
  const guide = createStreetGuide(data)
  const cells = route.cells
  const loaded = new Map<string, LoadedCell>()
  const pending = new Map<string, Promise<LoadedCell>>()
  /** Terminal collision document errors: a failed cell is never retried and never falls back. */
  const failed = new Map<string, CollisionDocumentError>()
  let currentS = route.spawn.s
  const lookaheadM = route.streaming.lookaheadM
  const unloadBehindM = route.streaming.unloadBehindM
  const overlapM = route.streaming.groundOverlapM
  let disposed = false
  const events: { t: number; kind: string; cell: string; s: number }[] = []
  const noteEvent = (kind: string, cell: string, s: number) => {
    events.push({ t: +(performance.now() - t0).toFixed(1), kind, cell, s: +s.toFixed(1) })
    if (events.length > 200) events.shift()
  }

  scene.clearColor = new Color4(0.43, 0.58, 0.71, 1)
  scene.ambientColor = new Color3(0.25, 0.28, 0.3)
  const hemi = new HemisphericLight('street-sky-fill', new Vector3(0.2, 1, -0.15), scene)
  hemi.intensity = 0.85
  hemi.diffuse = new Color3(0.76, 0.85, 1)
  hemi.groundColor = new Color3(0.23, 0.2, 0.16)
  const sun = new DirectionalLight('street-sun', new Vector3(-0.45, -0.8, 0.38), scene)
  sun.position = new Vector3(-30, 80, -40)
  sun.intensity = 2.6
  sun.diffuse = new Color3(1, 0.87, 0.68)

  const cellAtS = (s: number): WorldCell => {
    const i = cells.findIndex((c) => s >= c.s[0] && s < c.s[1])
    return i >= 0 ? cells[i] : cells[s >= cells[cells.length - 1].s[1] ? cells.length - 1 : 0]
  }
  const cellIndex = (s: number): number => {
    const i = cells.findIndex((c) => s >= c.s[0] && s < c.s[1])
    return i >= 0 ? i : s < cells[0].s[0] ? 0 : cells.length - 1
  }

  async function loadStreetVisual(spec: WorldCell, report?: (p: StreetProgress) => void): Promise<{ meshes: Mesh[]; triangles: number }> {
    report?.({ phase: `加载 ${spec.id} 视觉与碰撞…`, loaded: 0, total: spec.layers.visual!.bytes })
    const visualUrl = spec.layers.visual!.records[0].url
    const gltf = await SceneLoader.ImportMeshAsync('', './data/' + visualUrl.replace(/[^/]+$/, ''), visualUrl.split('/').pop()!, scene, (ev) => {
      report?.({ phase: `加载 ${spec.id} 视觉与碰撞…`, loaded: ev.total > 0 ? ev.total * Math.min(1, ev.loaded / ev.total) : 0, total: spec.layers.visual!.bytes })
    }, '.glb')
    const meshes: Mesh[] = []
    let triangles = 0
    for (const m of gltf.meshes) {
      if (!m || !m.getTotalIndices) continue
      const mesh = m as Mesh
      mesh.isPickable = false
      mesh.receiveShadows = true
      mesh.computeWorldMatrix(true)
      triangles += Math.floor(mesh.getTotalIndices() / 3)
      meshes.push(mesh)
    }
    return { meshes, triangles }
  }

  // B2 runtime: collider-proxy-v1 -> one static Havok shape per proxy (see world/physicsWorld.ts).
  async function loadCellV1(spec: WorldCell, report?: (p: StreetProgress) => void): Promise<LoadedCell> {
    const tc = performance.now()
    const collision = await loadCollisionCell(scene, spec, route)
    const collisionMs = performance.now() - tc
    try {
      const { meshes, triangles } = await loadStreetVisual(spec, report)
      return { spec, meshes, collision, collisionMs, triangles, bytes: spec.layers.visual!.bytes + collision.bytes }
    } catch (error) {
      // All-or-nothing: never leak collision bodies when the visual layer fails afterwards.
      disposeCollisionCellInstance(collision)
      throw error
    }
  }

  // Legacy street-obbs-v1 path — transition only; deleted with the old format at cutover.
  async function loadCellLegacy(spec: WorldCell, report?: (p: StreetProgress) => void): Promise<LoadedCell> {
    const cr = await fetch('./data/' + spec.layers.collision!.records[0].url)
    if (!cr.ok) throw new Error(`HTTP ${cr.status} for ${spec.layers.collision!.records[0].url}`)
    const colliderText = await cr.text()
    const cd = JSON.parse(colliderText) as StreetColliderData
    const { meshes, triangles } = await loadStreetVisual(spec, report)
    const bodies: PhysicsBody[] = []
    const nodes: TransformNode[] = []
    const ground = buildStreetGround(data, spec.s[0] - overlapM, spec.s[1] + overlapM, scene)
    const groundBody = new PhysicsBody(ground, PhysicsMotionType.STATIC, false, scene)
    groundBody.shape = new PhysicsShapeMesh(ground, scene)
    bodies.push(groundBody)
    for (const c of cd.colliders) {
      const node = new TransformNode('col-' + spec.id + '-' + c.id, scene)
      node.position.set(c.center[0], c.center[1], c.center[2])
      node.rotationQuaternion = Quaternion.FromEulerAngles(0, c.yawRad ?? 0, 0)
      node.computeWorldMatrix(true)
      const body = new PhysicsBody(node, PhysicsMotionType.STATIC, false, scene)
      body.shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(c.halfExtents[0], c.halfExtents[1], c.halfExtents[2]), scene)
      bodies.push(body)
      nodes.push(node)
    }
    return {
      spec, meshes, collision: null, ground, bodies, nodes, collisionMs: 0,
      bytes: spec.layers.visual!.bytes + new Blob([colliderText]).size,
      triangles,
    }
  }

  async function loadCell(spec: WorldCell, report?: (p: StreetProgress) => void): Promise<LoadedCell> {
    const already = loaded.get(spec.id)
    if (already) return already
    const inflight = pending.get(spec.id)
    if (inflight) return inflight
    const priorFailure = failed.get(spec.id)
    if (priorFailure) throw priorFailure
    const promise = (async () => {
      const mode = collisionLayerMode(spec.layers.collision)
      if (mode === 'v1') return loadCellV1(spec, report)
      if (mode === 'legacy') return loadCellLegacy(spec, report)
      if (mode === 'missing') {
        throw new CollisionDocumentError('collision_layer_missing', spec.id, `cell ${spec.id} has no collision layer`)
      }
      throw new CollisionDocumentError(
        'collision_format_unsupported',
        spec.id,
        `cell ${spec.id} collision layer format ${JSON.stringify(spec.layers.collision?.format)} is not supported`,
      )
    })()
    pending.set(spec.id, promise)
    try {
      const rec = await promise
      if (disposed) {
        disposeCellRecord(rec)
        throw new Error('street zone disposed while loading')
      }
      loaded.set(spec.id, rec)
      noteEvent('load-end', spec.id, currentS)
      return rec
    } catch (error) {
      // Document-level failures are terminal: keep the cell gated, do not retry every tick.
      if (error instanceof CollisionDocumentError) failed.set(spec.id, error)
      throw error
    } finally {
      pending.delete(spec.id)
    }
  }

  function disposeCellRecord(rec: LoadedCell): void {
    if (rec.collision) disposeCollisionCellInstance(rec.collision)
    for (const b of rec.bodies ?? []) b.dispose()
    for (const n of rec.nodes ?? []) n.dispose()
    for (const m of rec.meshes) m.dispose(false, true)
    rec.ground?.dispose(false, true)
  }
  function unloadCell(id: string): void {
    const rec = loaded.get(id)
    if (!rec) return
    loaded.delete(id)
    noteEvent('unload', id, currentS)
    disposeCellRecord(rec)
  }

  function tickStreaming(s: number): void {
    currentS = s
    if (disposed) return
    const ci = cellIndex(s)
    const wanted: WorldCell[] = []
    if (cells[ci]) wanted.push(cells[ci])
    if (cells[ci + 1]) wanted.push(cells[ci + 1])
    // Warm next cell as soon as current is loaded (or within lookahead).
    for (let i = ci; i <= Math.min(cells.length - 1, ci + 1); i++) {
      const spec = cells[i]
      if (loaded.has(spec.id) || pending.has(spec.id) || failed.has(spec.id)) continue
      if (i === ci || spec.s[0] - s <= lookaheadM) {
        noteEvent('load-start', spec.id, s)
        void loadCell(spec).catch((err) => console.warn('[street-stream] cell load failed', spec.id, err))
      }
    }
    // Hysteresis: keep the cell behind until we are `unloadBehindM` past its end.
    for (const rec of [...loaded.values()]) {
      const i = cells.findIndex((c) => c.id === rec.spec.id)
      const wantedNow = wanted.some((w) => w.id === rec.spec.id)
      const behindEnough = s > rec.spec.s[1] + unloadBehindM
      const farAhead = rec.spec.s[0] > s + lookaheadM * 2
      if ((!wantedNow && behindEnough) || farAhead) unloadCell(rec.spec.id)
    }
  }

  async function ensureCoverage(s: number): Promise<void> {
    const spec = cellAtS(s)
    if (!loaded.has(spec.id)) {
      const priorFailure = failed.get(spec.id)
      if (priorFailure) throw priorFailure
      noteEvent('ensure-wait', spec.id, s)
      const rec = await loadCell(spec)
      loaded.set(spec.id, rec)
    }
    tickStreaming(s)
  }

  function streamingInfo() {
    const ci = cellIndex(currentS)
    const cur = cells[ci]
    return {
      current: cur?.id ?? null,
      loaded: [...loaded.keys()],
      pending: [...pending.keys()],
      loadedBytes: [...loaded.values()].reduce((a, c) => a + c.bytes, 0),
      cells: cells.length,
      events: events.slice(-80),
    }
  }

  function isCovered(s: number): boolean {
    return loaded.has(cellAtS(s).id)
  }

  // Load only the spawn cell before exposing the start gate; the next cell is
  // warmed after the player is allowed in. Initial `stats` describe this first cell.
  const first = cellAtS(route.spawn.s)
  onProgress?.({ phase: '加载当前街段 cell…', loaded: 0, total: first.layers.visual!.bytes })
  const firstRec = await loadCell(first, onProgress)
  loaded.set(first.id, firstRec)
  const physicsStartupMs = performance.now() - t0

  const start = streetAtS(data, route.spawn.s)
  const spawn = new Vector3(start.x, start.y + 0.08, start.z)
  const spawnYaw = guide.yawTo(start)
  let simTickCount = 0
  let lastTick = 0

  const notes: string[] = [
    'P1: street loads one spatial cell (a/b/c) at a time; next cell is warmed in the background and the old cell is disposed after ' + unloadBehindM + ' m hysteresis.',
    'P1: cells are generated in scripts/build-world.mjs from the source GLB; materials/textures are cloned per cell.',
    'P1: the hairpin chord and smooth stair ramp are now produced by scripts/build-world.mjs (not runtime patches); they remain candidate data repairs needing field validation.',
  ]
  if (firstRec.collision) {
    notes.push('B2: collision is instantiated from collider-proxy-v1 documents (one static Havok shape per proxy, filter masks applied); guide is navigation only.')
  }

  const stats: LoadStats = {
    zone: 'street',
    startedAt: new Date().toISOString(),
    fetchMs: +fetchMs.toFixed(1),
    glbLoadMs: 0,
    physicsMs: +firstRec.collisionMs.toFixed(1),
    totalMs: +(performance.now() - t0).toFixed(1),
    glbBytes: first.layers.visual!.bytes,
    colliderBytes: firstRec.collision ? firstRec.collision.bytes : firstRec.bytes - first.layers.visual!.bytes,
    glbTriangles: firstRec.triangles,
    glbMeshes: firstRec.meshes.length,
    colliderBodies: firstRec.collision ? firstRec.collision.bodies.length : firstRec.bodies!.length,
    groundTriangles: firstRec.collision ? firstRec.collision.groundTriangles : Math.floor(firstRec.ground!.getTotalIndices() / 3),
    ...(firstRec.collision ? { colliderProxies: firstRec.collision.proxies, collisionDocBytes: firstRec.collision.bytes } : {}),
    notes,
  }

  void simTickCount
  void lastTick
  void physicsStartupMs

  return {
    id: route.id,
    title: route.title,
    guide,
    spawn,
    spawnYaw,
    lowestAllowedY: Math.min(...data.lane.points.map((p) => p[2])) - 7,
    stats,
    ensureCoverage,
    tickStreaming,
    isCovered,
    streamingInfo,
    dispose() {
      disposed = true
      for (const id of [...loaded.keys()]) unloadCell(id)
      hemi.dispose()
      sun.dispose()
    },
  }
}

function buildStreetGround(data: StreetColliderData, s0: number, s1: number, scene: Scene): Mesh {
  const pts = data.lane.points.filter((p) => p[0] >= s0 && p[0] <= s1)
  const hw = data.lane.halfWidthM
  const cols = [-hw, 0, hw]
  const crown = [0, 0.035, 0]
  const positions: number[] = []
  const indices: number[] = []
  for (let r = 0; r < pts.length; r++) {
    const p = pts[r]
    const nx = -p[5]
    const nz = p[4]
    for (let c = 0; c < cols.length; c++) positions.push(p[1] + nx * cols[c], p[2] + crown[c], p[3] + nz * cols[c])
  }
  for (let r = 0; r < pts.length - 1; r++) {
    for (let c = 0; c < cols.length - 1; c++) {
      const a = r * 3 + c
      const b = a + 1
      const d = (r + 1) * 3 + c
      const e = d + 1
      indices.push(a, b, d, b, e, d)
    }
  }
  const normals: number[] = []
  VertexData.ComputeNormals(positions, indices, normals)
  const mesh = new Mesh('street-ground-collider', scene)
  const vd = new VertexData()
  vd.positions = positions
  vd.indices = indices
  vd.normals = normals
  vd.applyToMesh(mesh, true)
  mesh.isVisible = false
  mesh.isPickable = false
  mesh.checkCollisions = false
  mesh.metadata = { groundCollider: true, s0, s1 }
  return mesh
}
