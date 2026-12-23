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
import { fetchJson, type CorridorProfile } from './data'
import { createCorridorGuide } from './routeGuide'
import type { LoadStats, ZoneRuntime } from './zone'
import type { WorldCell, WorldRoute } from '../world/worldContract'

const WALL_LEN = 3.6

export interface StairsProgress { phase: string; loaded?: number; total?: number }

interface StairsCollision {
  sRange: [number, number]
  lats: number[]
  dys: number[]
  rows: number
  data: { s: number[]; x: number[]; y: number[]; z: number[]; tx: number[]; tz: number[] }
}

interface LoadedCell {
  spec: WorldCell
  meshes: Mesh[]
  ground: Mesh
  bodies: PhysicsBody[]
  nodes: TransformNode[]
  bytes: number
  triangles: number
}

/**
 * P1 stairs runtime: two spatial cells (each one corridor chunk + spatially
 * filtered props + its own generated ramp collision). Uses the same streamer
 * semantics as the street: current cell gated, next warm, behind unloaded.
 */
export async function loadStairsZone(scene: Scene, onProgress: ((p: StairsProgress) => void) | undefined, route: WorldRoute): Promise<ZoneRuntime> {
  const t0 = performance.now()
  onProgress?.({ phase: '读取十八盘剖面与 cell…' })
  const tf = performance.now()
  const profile = await fetchJson<CorridorProfile>('./data/' + route.guide.url)
  const fetchMs = performance.now() - tf
  const guide = createCorridorGuide(profile)
  const cells = route.cells
  const loaded = new Map<string, LoadedCell>()
  const pending = new Map<string, Promise<LoadedCell>>()
  const events: { t: number; kind: string; cell: string; s: number }[] = []
  const noteEvent = (kind: string, cell: string, s: number) => {
    events.push({ t: +(performance.now() - t0).toFixed(1), kind, cell, s: +s.toFixed(1) })
    if (events.length > 200) events.shift()
  }
  let currentS = route.spawn.s
  let disposed = false
  const lookaheadM = route.streaming.lookaheadM
  const unloadBehindM = route.streaming.unloadBehindM

  scene.clearColor = new Color4(0.46, 0.6, 0.72, 1)
  scene.ambientColor = new Color3(0.22, 0.26, 0.29)
  const hemi = new HemisphericLight('stairs-sky-fill', new Vector3(0.2, 1, -0.1), scene)
  hemi.intensity = 0.85
  hemi.diffuse = new Color3(0.76, 0.85, 1)
  hemi.groundColor = new Color3(0.24, 0.21, 0.16)
  const sun = new DirectionalLight('stairs-sun', new Vector3(-0.45, -0.8, 0.38), scene)
  sun.intensity = 2.5
  sun.diffuse = new Color3(1, 0.88, 0.7)

  function cellIndex(s: number): number {
    const i = cells.findIndex((c) => s >= c.s[0] && s < c.s[1])
    return i >= 0 ? i : s < cells[0].s[0] ? 0 : cells.length - 1
  }

  async function loadCell(spec: WorldCell, report?: (p: StairsProgress) => void): Promise<LoadedCell> {
    const already = loaded.get(spec.id)
    if (already) return already
    const inflight = pending.get(spec.id)
    if (inflight) return inflight
    const promise = (async () => {
      const tc = performance.now()
      const collision = await fetchJson<StairsCollision>('./data/' + spec.layers.collision!.records[0].url)
      const meshes: Mesh[] = []
      let triangles = 0
      let loadedBytes = 0
      for (const vis of spec.layers.visual!.records) {
        const dir = './data/' + vis.url.slice(0, vis.url.lastIndexOf('/') + 1)
        const file = vis.url.split('/').pop()!
        const before = loadedBytes
        const gltf = await SceneLoader.ImportMeshAsync('', dir, file, scene, (ev) => {
          const part = ev.total > 0 ? ev.total * Math.min(1, ev.loaded / ev.total) : 0
          report?.({ phase: `加载 ${spec.id} 视觉…`, loaded: before + part, total: spec.layers.visual!.bytes })
        }, '.glb')
        for (const m of gltf.meshes) {
          if (!m || !m.getTotalIndices) continue
          const mesh = m as Mesh
          mesh.isPickable = false
          mesh.receiveShadows = true
          mesh.computeWorldMatrix(true)
          triangles += Math.floor(mesh.getTotalIndices() / 3)
          meshes.push(mesh)
        }
        loadedBytes += vis.bytes
      }
      const bodies: PhysicsBody[] = []
      const nodes: TransformNode[] = []
      const tg = performance.now()
      const ground = buildStairsGround(collision, scene)
      const groundBody = new PhysicsBody(ground, PhysicsMotionType.STATIC, false, scene)
      groundBody.shape = new PhysicsShapeMesh(ground, scene)
      bodies.push(groundBody)

      // P1 guard walls persist until a prop-derived collider layer replaces
      // them. They are generated per cell so unloading removes the right bodies.
      let guardCount = 0
      // Full-route guide now comes from the same generated profile as the
      // collision (incl. the candidate extended chord), so guards can follow
      // it and keep the QA walker on the 4.6 m strip through sharp bends.
      for (let s = spec.s[0] + 1.6; s < spec.s[1]; s += WALL_LEN) {
        const a = guide.atS(s)
        const b = guide.atS(Math.min(spec.s[1], s + WALL_LEN))
        const cx = (a.x + b.x) / 2
        const cz = (a.z + b.z) / 2
        const cy = (a.y + b.y) / 2 + 0.62
        const yaw = Math.atan2(b.x - a.x, b.z - a.z)
        const nx = -a.tz, nz = a.tx
        for (const side of [-1, 1]) {
          const node = new TransformNode(`stairs-guard-${spec.id}-${guardCount++}`, scene)
          node.position.set(cx + nx * 2.48 * side, cy, cz + nz * 2.48 * side)
          node.rotationQuaternion = Quaternion.FromEulerAngles(0, yaw, 0)
          node.computeWorldMatrix(true)
          const body = new PhysicsBody(node, PhysicsMotionType.STATIC, false, scene)
          body.shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), new Vector3(0.07, 0.7, (b.z - a.z || 0) * 0 + WALL_LEN / 2 + 0.2), scene)
          bodies.push(body)
          nodes.push(node)
        }
      }
      const physicsMs = performance.now() - tg
      return {
        spec, meshes, ground, bodies, nodes, triangles,
        bytes: spec.layers.visual!.bytes,
      }
    })()
    pending.set(spec.id, promise)
    try {
      const rec = await promise
      if (disposed) { disposeCellRecord(rec); throw new Error('stairs zone disposed while loading') }
      loaded.set(spec.id, rec)
      noteEvent('load-end', spec.id, currentS)
      return rec
    } finally { pending.delete(spec.id) }
  }

  function disposeCellRecord(rec: LoadedCell): void {
    for (const b of rec.bodies) b.dispose()
    for (const n of rec.nodes) n.dispose()
    for (const m of rec.meshes) m.dispose(false, true)
    rec.ground.dispose(false, true)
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
    for (let i = ci; i <= Math.min(cells.length - 1, ci + 1); i++) {
      const spec = cells[i]
      if (loaded.has(spec.id) || pending.has(spec.id)) continue
      if (i === ci || spec.s[0] - s <= lookaheadM) {
        noteEvent('load-start', spec.id, s)
        void loadCell(spec).catch((err) => console.warn('[stairs-stream] cell load failed', spec.id, err))
      }
    }
    for (const rec of [...loaded.values()]) {
      const wanted = rec.spec.id === cells[ci]?.id || rec.spec.id === cells[ci + 1]?.id
      if (!wanted && s > rec.spec.s[1] + unloadBehindM) unloadCell(rec.spec.id)
    }
  }

  async function ensureCoverage(s: number): Promise<void> {
    const spec = cells[cellIndex(s)]
    if (!loaded.has(spec.id)) {
      noteEvent('ensure-wait', spec.id, s)
      const rec = await loadCell(spec)
      loaded.set(spec.id, rec)
    }
    tickStreaming(s)
  }

  function isCovered(s: number): boolean {
    return loaded.has(cells[cellIndex(s)].id)
  }

  function streamingInfo() {
    return {
      current: cells[cellIndex(currentS)]?.id ?? null,
      loaded: [...loaded.keys()],
      pending: [...pending.keys()],
      loadedBytes: [...loaded.values()].reduce((a, c) => a + c.bytes, 0),
      cells: cells.length,
      events: events.slice(-80),
    }
  }

  const first = cells[cellIndex(route.spawn.s)]
  onProgress?.({ phase: '加载十八盘当前 cell…', loaded: 0, total: first.layers.visual!.bytes })
  const firstRec = await loadCell(first, onProgress)
  loaded.set(first.id, firstRec)

  const spawnRow = guide.atS(route.spawn.s)
  const spawn = new Vector3(spawnRow.x, spawnRow.y + 0.1, spawnRow.z)
  const spawnYaw = Math.atan2(spawnRow.tx, spawnRow.tz)
  let lowest = Infinity
  for (let i = 0; i < profile.arrays.s.length; i++) {
    const s = profile.arrays.s[i]
    if (s >= route.sMin && s <= route.sMax) lowest = Math.min(lowest, profile.arrays.y[i])
  }

  const notes = [
    'P1: stairs now streams 2 cells (corridor chunk + spatially filtered props + per-cell 3-column ramp collision).',
    'P1: collision is generated at build time from profile non-riser rows; visual steps remain intact.',
    'P1: rails/props still use 52 simple invisible boundary walls, not per-prop collision.',
  ]

  const stats: LoadStats = {
    zone: route.id, startedAt: new Date().toISOString(),
    fetchMs: +fetchMs.toFixed(1), glbLoadMs: 0, physicsMs: 0,
    totalMs: +(performance.now() - t0).toFixed(1),
    glbBytes: first.layers.visual!.bytes, colliderBytes: 0,
    glbTriangles: firstRec.triangles, glbMeshes: firstRec.meshes.length,
    colliderBodies: firstRec.bodies.length,
    groundTriangles: Math.floor(firstRec.ground.getTotalIndices() / 3), notes,
  }

  return {
    id: route.id, title: route.title, guide, spawn, spawnYaw,
    lowestAllowedY: lowest - 4, stats,
    ensureCoverage, tickStreaming, isCovered, streamingInfo,
    dispose() {
      disposed = true
      for (const id of [...loaded.keys()]) unloadCell(id)
      hemi.dispose(); sun.dispose()
    },
  }
}

function buildStairsGround(stairs: StairsCollision, scene: Scene): Mesh {
  const s = stairs.data
  const lats = stairs.lats
  const dys = stairs.dys
  const n = s.s.length
  const positions = new Float32Array(n * 3 * 3)
  const indices: number[] = []
  for (let r = 0; r < n; r++) {
    const nx = -s.tz[r], nz = s.tx[r]
    for (let c = 0; c < 3; c++) {
      const k = (r * 3 + c) * 3
      positions[k] = s.x[r] + nx * lats[c]
      positions[k + 1] = s.y[r] + dys[c]
      positions[k + 2] = s.z[r] + nz * lats[c]
    }
  }
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < 2; c++) {
      const va = r * 3 + c, vb = va + 1, vc = (r + 1) * 3 + c, vd = vc + 1
      indices.push(va, vb, vc, vb, vd, vc)
    }
  }
  const normals: number[] = []
  VertexData.ComputeNormals(positions, indices, normals)
  const mesh = new Mesh('stairs-ground-strip', scene)
  const vd = new VertexData()
  vd.positions = Array.from(positions)
  vd.indices = indices
  vd.normals = normals
  vd.applyToMesh(mesh, true)
  mesh.isVisible = false; mesh.isPickable = false; mesh.checkCollisions = false
  return mesh
}
