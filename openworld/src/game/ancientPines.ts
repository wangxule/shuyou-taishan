/**
 * W11 — 泰山古松精模运行时（ancientPines.ts）
 *
 * 6 个 high-poly 古松资产（望人松 / 五大夫松南北株 / 对松山高松+卧松 / 岱宗古松）由
 * scripts/build-ancient-pines.mjs 程序化烘焙为 public/data/trees/（assets/*.bin + manifest.json）。
 * 本模块在 Babylon 场景中按玩家路线 s 的窗口（±windowM ≈ 80 m）懒加载：
 *   · 每个资产 = 2 个 thin-instance Mesh（bark / needles），共享 2 个 StandardMaterial；
 *   · 每株一个 thin-instance matrix（位置 / yaw / scale）；
 *   · 只加载当前窗口内的资产，切 s 时更新 thin-instance 矩阵并启停 mesh；
 *   · 纯 visual：isPickable=false、checkCollisions=false、无 physics body、无 shadow；
 *   · high / standard 两档 LOD 由 build 的 tier 数据决定。
 *
 * 由 roadsideVegetation.ts 内嵌持有（app.ts 无需改动）：
 *   landscape().vegetation.ancientPines → AncientPineSnapshot
 *   landscapeSet({vegetation:false}) / setEnabled(false) 同时隐藏古松；
 *   ?pines=0 关闭古松（A/B 对比截图用）。
 */
import { Color3 } from '@babylonjs/core/Maths/math.color.js'
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js'
import { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js'
import type { Scene } from '@babylonjs/core/scene.js'
import '@babylonjs/core/Meshes/thinInstanceMesh.js'
import type { LandscapeTier } from './landscapeBackdrop'

export const ANCIENT_PINES_SCHEMA = 'taishan-ancient-pines-1'
export const ANCIENT_PINE_MESH_PREFIX = 'ancientPine:'
export const ANCIENT_PINE_TRIBE_NAME = 'ancient-pines'

export interface AncientPinePart {
  name: string
  material: 'bark' | 'needles'
  vertexStart: number
  vertexCount: number
  indexStart: number
  indexCount: number
}

export interface AncientPineTierAsset {
  file: string
  bytes: number
  sha256: string
  vertexCount: number
  triangleCount: number
  layout: { positionByte: number; colorByte: number; indexByte: number }
  parts: AncientPinePart[]
  barkTriangles: number
  needleTriangles: number
  bounds: { min: number[]; max: number[] }
  height: number
  widthX: number
  widthZ: number
  buildMs?: number
}

export interface AncientPineAsset {
  id: string
  name: string
  nameEn: string
  aliases: string[]
  ageYears: number
  heightM: number
  crownEWM: number
  crownNSM: number
  breastDiameterM: number
  baseDiameterM: number
  blurb: string
  sourceRefs: string[]
  leadAzDeg: number
  tiers: { high: AncientPineTierAsset; standard: AncientPineTierAsset }
}

export interface AncientPinePlacement {
  id: string
  assetId: string
  spotId: string
  role: 'hero' | 'companion' | 'roadside' | string
  s: number
  lat: number
  x: number
  z: number
  groundY: number
  y: number
  yawDeg: number
  slope: number
  nearestRouteM: number
  insideAttraction: string | null
  windowM: number
  aim: number
  scale: number
  label: string
}

export interface AncientPineSpot {
  id: string
  name: string
  stationId: string
  s: number
  area: string
  note: string
}

export interface AncientPineExclusion { placementId: string; x: number; z: number; r: number }

export interface AncientPineManifest {
  schemaVersion: string
  title: string
  sinkM: number
  windowM: number
  assets: AncientPineAsset[]
  placements: AncientPinePlacement[]
  spots: AncientPineSpot[]
  exclusions: AncientPineExclusion[]
  exclusionKinds: string[]
  totals: Record<string, number>
  tierPolicy?: Record<string, string>
  sources?: Array<{ id: string; url: string; title: string; facts: string }>
}

export interface AncientPinePartBuffers {
  material: 'bark' | 'needles'
  positions: Float32Array
  normals: Float32Array
  colors: Float32Array
  indices: Uint32Array
}

/** Decode one baked tier bundle into per-material buffer sets (pure; unit-testable). */
export function decodeAncientPineTier(buffer: ArrayBuffer, tier: AncientPineTierAsset): AncientPinePartBuffers[] {
  if (buffer.byteLength < tier.bytes) throw new Error('ancient pine bundle shorter than declared: ' + buffer.byteLength + ' < ' + tier.bytes)
  const allPos = new Float32Array(buffer, tier.layout.positionByte, tier.vertexCount * 3)
  const allCol = new Uint8Array(buffer, tier.layout.colorByte, tier.vertexCount * 4)
  const allIdx = new Uint32Array(buffer, tier.layout.indexByte, tier.triangleCount * 3)
  const out: AncientPinePartBuffers[] = []
  for (const part of tier.parts) {
    const vc = part.vertexCount
    const positions = new Float32Array(vc * 3)
    positions.set(allPos.subarray(part.vertexStart * 3, (part.vertexStart + vc) * 3))
    const colors = new Float32Array(vc * 4)
    for (let i = 0; i < vc; i++) {
      const s = (part.vertexStart + i) * 4
      const d = i * 4
      colors[d] = allCol[s] / 255; colors[d + 1] = allCol[s + 1] / 255; colors[d + 2] = allCol[s + 2] / 255; colors[d + 3] = allCol[s + 3] / 255
    }
    const indices = new Uint32Array(part.indexCount)
    for (let i = 0; i < part.indexCount; i++) {
      const v = allIdx[part.indexStart + i] - part.vertexStart
      if (v < 0 || v >= vc) throw new Error('ancient pine index out of range in part ' + part.name + ': ' + v)
      indices[i] = v
    }
    const normals = new Float32Array(vc * 3)
    VertexData.ComputeNormals(positions, indices, normals)
    out.push({ material: part.material, positions, normals, colors, indices })
  }
  return out
}

export interface AncientPineSnapshot {
  version: 1
  schemaVersion: string
  active: boolean
  enabled: boolean
  tier: LandscapeTier
  s: number
  windowM: number
  placementCount: number
  activePlacements: string[]
  activeSpots: string[]
  loadedAssets: string[]
  loadingAssets: string[]
  failedAssets: string[]
  meshCount: number
  visibleMeshCount: number
  instances: number
  visibleInstances: number
  visibleTriangles: number
  plannedTriangles: number
  totalTriangles: number
  trianglesByAsset: Record<string, number>
  loadMs: number
  fetchCount: number
  fetchBytes: number
  assetErrors: Record<string, string>
  errors: string[]
  exclusionCount: number
  lowPolyExcluded: { pine: number; broadleaf: number }
  placements: Array<{ id: string; assetId: string; spotId: string; role: string; s: number; label: string; active: boolean; x: number; z: number }>
  assets: Array<{ id: string; name: string; ageYears: number; heightM: number; triangles: number; state: string }>
}

export interface AncientPinesOptions {
  tier: LandscapeTier
  baseUrl?: string
  windowM?: number
}

const DEG = Math.PI / 180
const r1 = (v: number): number => Math.round(v * 10) / 10
const r2 = (v: number): number => Math.round(v * 100) / 100

interface LoadedAsset {
  meshes: Mesh[]
  triangles: number
  vertices: number
  bytes: number
  loadMs: number
  source: 'fetch' | 'cache'
}

export class AncientPines {
  readonly scene: Scene
  readonly manifest: AncientPineManifest
  readonly tier: LandscapeTier
  readonly baseUrl: string
  readonly windowM: number
  readonly barkMaterial: StandardMaterial
  readonly needleMaterial: StandardMaterial

  private disposed = false
  private enabled = true
  private s = 0
  private activeIds = new Set<string>()
  // W18: additive wind sway (thin instance matrices; root fixed at base, tiny tilt/yaw).
  private windTime = 0
  private wind01 = 0
  private windWasActive = false
  private windSwayedPlacements = 0
  private windSwayedAssets = 0
  private readonly assetById: Map<string, AncientPineAsset>
  private readonly state = new Map<string, 'idle' | 'loading' | 'loaded' | 'error'>()
  private readonly loaded = new Map<string, LoadedAsset>()
  private readonly pending = new Map<string, Promise<void>>()
  private readonly assetErrors: Record<string, string> = {}
  private readonly errors: string[] = []
  private fetchCount = 0
  private fetchBytes = 0
  private loadMs = 0
  private totalTriangles = 0

  constructor(scene: Scene, manifest: AncientPineManifest, opts: AncientPinesOptions) {
    this.scene = scene
    this.manifest = manifest
    this.tier = opts.tier
    this.baseUrl = (opts.baseUrl ?? './data/trees/').replace(/\/?$/, '/')
    this.windowM = opts.windowM ?? manifest.windowM ?? 80
    this.assetById = new Map(manifest.assets.map((a) => [a.id, a]))
    for (const a of manifest.assets) { this.state.set(a.id, 'idle'); this.totalTriangles += a.tiers[this.tier].triangleCount }
    const bark = new StandardMaterial('ancientPine:bark-material', scene)
    bark.diffuseColor = new Color3(1, 1, 1)
    bark.specularColor = new Color3(0.045, 0.042, 0.035)
    bark.specularPower = 14
    bark.ambientColor = new Color3(0.16, 0.15, 0.12)
    bark.backFaceCulling = true
    bark.fogEnabled = true
    bark.maxSimultaneousLights = 4
    this.barkMaterial = bark
    const needles = new StandardMaterial('ancientPine:needle-material', scene)
    needles.diffuseColor = new Color3(1, 1, 1)
    needles.specularColor = new Color3(0.03, 0.035, 0.025)
    needles.specularPower = 6
    needles.ambientColor = new Color3(0.13, 0.17, 0.11)
    needles.backFaceCulling = false
    needles.fogEnabled = true
    needles.maxSimultaneousLights = 4
    try { (needles as unknown as { twoSidedLighting: boolean }).twoSidedLighting = true } catch { /* optional */ }
    this.needleMaterial = needles
  }

  get isDisposed(): boolean { return this.disposed }
  get exclusions(): AncientPineExclusion[] { return this.manifest.exclusions || [] }
  get exclusionKinds(): string[] { return this.manifest.exclusionKinds || [] }
  get activePlacementIds(): string[] { return [...this.activeIds] }

  /** Placements whose s is inside the active window. */
  private computeActive(s: number): Set<string> {
    const next = new Set<string>()
    for (const p of this.manifest.placements) {
      const w = p.windowM ?? this.windowM
      if (Math.abs(p.s - s) <= w) next.add(p.id)
    }
    return next
  }

  private sameSet(a: Set<string>, b: Set<string>): boolean {
    if (a.size !== b.size) return false
    for (const v of a) if (!b.has(v)) return false
    return true
  }

  /** Per-frame sync: only touches meshes when the active placement window changes. */
  tick(s: number): void {
    if (this.disposed || !Number.isFinite(s)) return
    this.s = s
    const next = this.computeActive(s)
    if (this.sameSet(next, this.activeIds)) return
    this.activeIds = next
    this.syncActive()
  }

  /**
   * W18 additive wind sway. Root-fixed: same placement (x,y,z) + scale; only a tiny yaw/pitch/roll
   * (<=1.2° yaw, <=0.6° tilt) is layered on the base rotation. Called every frame by the app after
   * roadside.tick(); wind=0 restores the exact base matrices. No geometry/schema/snapshot changes.
   */
  tickWind(dt: number, wind01: number): void {
    if (this.disposed) return
    const w = Number.isFinite(wind01) ? Math.max(0, Math.min(1, wind01)) : 0
    this.wind01 = w
    this.windTime += Math.max(0, Math.min(0.12, Number.isFinite(dt) ? dt : 0.016))
    if (!this.enabled) { this.windWasActive = false; return }
    const activeAssets = new Set<string>()
    for (const p of this.manifest.placements) if (this.activeIds.has(p.id)) activeAssets.add(p.assetId)
    if (w <= 0.001) {
      if (this.windWasActive) {
        this.windWasActive = false
        for (const id of activeAssets) this.refreshAssetMeshes(id)
        this.windSwayedPlacements = 0; this.windSwayedAssets = 0
      }
      return
    }
    this.windWasActive = true
    let swayed = 0, swayedAssets = 0
    for (const id of activeAssets) {
      const entry = this.loaded.get(id)
      if (!entry) continue
      const placements = this.manifest.placements.filter((p) => p.assetId === id && this.activeIds.has(p.id))
      if (!placements.length) continue
      const mats = new Float32Array(placements.length * 16)
      for (let i = 0; i < placements.length; i++) {
        const p = placements[i]
        const sc = p.scale ?? 1
        const phase = p.s * 0.017 + i * 1.37 + p.x * 0.01
        const gust = 0.55 + 0.45 * Math.sin(this.windTime * 0.83 + phase * 0.6)
        const rad = DEG * w * gust
        const yaw = (p.yawDeg || 0) * DEG + rad * 1.2 * Math.sin(this.windTime * 1.9 + phase)
        const pitch = rad * 0.5 * Math.sin(this.windTime * 1.3 + phase * 1.7)
        const roll = rad * 0.35 * Math.sin(this.windTime * 2.4 + phase * 2.1)
        Matrix.Compose(new Vector3(sc, sc, sc), Quaternion.RotationYawPitchRoll(yaw, pitch, roll), new Vector3(p.x, p.y, p.z)).copyToArray(mats, i * 16)
      }
      for (const mesh of entry.meshes) mesh.thinInstanceSetBuffer('matrix', mats, 16, true)
      swayed += placements.length; swayedAssets += 1
    }
    this.windSwayedPlacements = swayed; this.windSwayedAssets = swayedAssets
  }

  /** W18 diagnostic for e2e (not part of snapshot()/schema). */
  windSnapshot(): { wind01: number; timeSec: number; swayedPlacements: number; swayedAssets: number; active: boolean } {
    return { wind01: this.wind01, timeSec: Math.round(this.windTime * 100) / 100, swayedPlacements: this.windSwayedPlacements, swayedAssets: this.windSwayedAssets, active: this.windWasActive }
  }

  private syncActive(): void {
    if (this.disposed) return
    const activeAssets = new Set<string>()
    for (const p of this.manifest.placements) if (this.activeIds.has(p.id)) activeAssets.add(p.assetId)
    for (const id of activeAssets) {
      const st = this.state.get(id)
      if (st === 'idle' || st === 'error') void this.ensureAsset(id)
    }
    for (const id of this.manifest.assets.map((a) => a.id)) this.refreshAssetMeshes(id)
  }

  private refreshAssetMeshes(assetId: string): void {
    const entry = this.loaded.get(assetId)
    if (!entry) return
    const placements = this.manifest.placements.filter((p) => p.assetId === assetId && this.activeIds.has(p.id))
    if (placements.length > 0) {
      const mats = new Float32Array(placements.length * 16)
      for (let i = 0; i < placements.length; i++) {
        const p = placements[i]
        const sc = p.scale ?? 1
        const m = Matrix.Compose(
          new Vector3(sc, sc, sc),
          Quaternion.RotationYawPitchRoll((p.yawDeg || 0) * DEG, 0, 0),
          new Vector3(p.x, p.y, p.z),
        )
        m.copyToArray(mats, i * 16)
      }
      for (const mesh of entry.meshes) mesh.thinInstanceSetBuffer('matrix', mats, 16, true)
    }
    const on = this.enabled && placements.length > 0
    for (const mesh of entry.meshes) mesh.setEnabled(on)
  }

  private ensureAsset(assetId: string): Promise<void> {
    if (this.state.get(assetId) === 'loaded') return Promise.resolve()
    const existing = this.pending.get(assetId)
    if (existing) return existing
    const asset = this.assetById.get(assetId)
    if (!asset || this.disposed) return Promise.resolve()
    this.state.set(assetId, 'loading')
    const tier = asset.tiers[this.tier]
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const p = (async () => {
      try {
        const res = await fetch(this.baseUrl + tier.file)
        if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + tier.file)
        const ab = await res.arrayBuffer()
        this.fetchCount += 1
        this.fetchBytes += ab.byteLength
        if (this.disposed) return
        const parts = decodeAncientPineTier(ab, tier)
        const meshes: Mesh[] = []
        for (const part of parts) {
          const vd = new VertexData()
          vd.positions = part.positions
          vd.indices = part.indices
          vd.normals = part.normals
          vd.colors = part.colors
          const mesh = new Mesh(ANCIENT_PINE_MESH_PREFIX + assetId + ':' + part.material, this.scene)
          vd.applyToMesh(mesh, false)
          mesh.material = part.material === 'bark' ? this.barkMaterial : this.needleMaterial
          mesh.isPickable = false
          mesh.checkCollisions = false
          mesh.receiveShadows = false
          mesh.alwaysSelectAsActiveMesh = true
          mesh.metadata = { role: 'ancient-pine', assetId, name: asset.name, material: part.material, visualOnly: true }
          mesh.setEnabled(false)
          meshes.push(mesh)
        }
        const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0
        this.loaded.set(assetId, { meshes, triangles: tier.triangleCount, vertices: tier.vertexCount, bytes: ab.byteLength, loadMs: r2(elapsed), source: 'fetch' })
        this.loadMs = r1(this.loadMs + elapsed)
        this.state.set(assetId, 'loaded')
        this.refreshAssetMeshes(assetId)
      } catch (error) {
        if (this.disposed) return
        const msg = error instanceof Error ? error.message : String(error)
        this.state.set(assetId, 'error')
        this.assetErrors[assetId] = msg
        this.errors.push('ancient-pine-asset-' + assetId + ': ' + msg)
      } finally {
        this.pending.delete(assetId)
      }
    })()
    this.pending.set(assetId, p)
    return p
  }

  /** Set s and await the loads needed by its window (init / teleport / e2e). */
  async activateForS(s: number): Promise<void> {
    this.tick(s)
    const ids = new Set<string>()
    for (const p of this.manifest.placements) if (this.activeIds.has(p.id)) ids.add(p.assetId)
    await Promise.all([...ids].map((id) => this.ensureAsset(id)))
    if (!this.disposed) this.syncActive()
  }

  /** Load one asset now (debug / e2e prefetch). */
  async ensureAssetLoaded(assetId: string): Promise<void> { await this.ensureAsset(assetId) }

  setEnabled(enabled: boolean): void {
    if (this.disposed) return
    this.enabled = !!enabled
    for (const id of this.loaded.keys()) this.refreshAssetMeshes(id)
  }

  snapshot(): AncientPineSnapshot {
    const activeAssetIds = new Set<string>()
    for (const p of this.manifest.placements) if (this.activeIds.has(p.id)) activeAssetIds.add(p.assetId)
    let visibleTriangles = 0, plannedTriangles = 0, instances = 0, visibleInstances = 0
    for (const p of this.manifest.placements) {
      if (!this.activeIds.has(p.id)) continue
      const a = this.assetById.get(p.assetId)
      if (!a) continue
      plannedTriangles += a.tiers[this.tier].triangleCount
      if (this.loaded.has(p.assetId)) {
        instances += 1
        if (this.enabled) { visibleInstances += 1; visibleTriangles += a.tiers[this.tier].triangleCount }
      }
    }
    let meshCount = 0, visibleMeshCount = 0
    for (const e of this.loaded.values()) {
      meshCount += e.meshes.length
      visibleMeshCount += e.meshes.reduce((n, m) => n + (m.isEnabled() ? 1 : 0), 0)
    }
    const trianglesByAsset: Record<string, number> = {}
    for (const a of this.manifest.assets) trianglesByAsset[a.id] = a.tiers[this.tier].triangleCount
    const activeSpots = [...new Set(this.manifest.placements.filter((p) => this.activeIds.has(p.id)).map((p) => p.spotId))]
    return {
      version: 1,
      schemaVersion: this.manifest.schemaVersion,
      active: !this.disposed,
      enabled: this.enabled,
      tier: this.tier,
      s: r1(this.s),
      windowM: this.windowM,
      placementCount: this.manifest.placements.length,
      activePlacements: this.manifest.placements.filter((p) => this.activeIds.has(p.id)).map((p) => p.id),
      activeSpots,
      loadedAssets: this.manifest.assets.filter((a) => this.state.get(a.id) === 'loaded').map((a) => a.id),
      loadingAssets: this.manifest.assets.filter((a) => this.state.get(a.id) === 'loading').map((a) => a.id),
      failedAssets: this.manifest.assets.filter((a) => this.state.get(a.id) === 'error').map((a) => a.id),
      meshCount,
      visibleMeshCount,
      instances,
      visibleInstances,
      visibleTriangles,
      plannedTriangles,
      totalTriangles: this.totalTriangles,
      trianglesByAsset,
      loadMs: r1(this.loadMs),
      fetchCount: this.fetchCount,
      fetchBytes: this.fetchBytes,
      assetErrors: { ...this.assetErrors },
      errors: this.errors.slice(),
      exclusionCount: (this.manifest.exclusions || []).length,
      lowPolyExcluded: { pine: this.manifest.totals?.excludedLowPolyPines ?? 0, broadleaf: this.manifest.totals?.excludedLowPolyBroadleaf ?? 0 },
      placements: this.manifest.placements.map((p) => ({ id: p.id, assetId: p.assetId, spotId: p.spotId, role: p.role, s: p.s, label: p.label, active: this.activeIds.has(p.id), x: p.x, z: p.z })),
      assets: this.manifest.assets.map((a) => ({ id: a.id, name: a.name, ageYears: a.ageYears, heightM: a.heightM, triangles: a.tiers[this.tier].triangleCount, state: this.state.get(a.id) ?? 'idle' })),
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.activeIds.clear()
    for (const entry of this.loaded.values()) {
      for (const mesh of entry.meshes) { try { mesh.dispose(false, false) } catch { /* best effort */ } }
    }
    this.loaded.clear()
    this.pending.clear()
    try { this.barkMaterial.dispose(false, false) } catch { /* best effort */ }
    try { this.needleMaterial.dispose(false, false) } catch { /* best effort */ }
  }
}

/** Load public/data/trees/manifest.json and build the runtime (does not load an asset yet). */
export async function createAncientPines(scene: Scene, opts: AncientPinesOptions): Promise<AncientPines> {
  const base = (opts.baseUrl ?? './data/trees/').replace(/\/?$/, '/')
  const res = await fetch(base + 'manifest.json')
  if (!res.ok) throw new Error('HTTP ' + res.status + ' for trees/manifest.json')
  const manifest = (await res.json()) as AncientPineManifest
  if (manifest.schemaVersion !== ANCIENT_PINES_SCHEMA) throw new Error('unexpected ancient-pines schemaVersion: ' + String(manifest.schemaVersion))
  if (!Array.isArray(manifest.assets) || !Array.isArray(manifest.placements)) throw new Error('ancient-pines manifest invalid')
  if (manifest.placements.some((p) => !manifest.assets.some((a) => a.id === p.assetId))) throw new Error('ancient-pines placement references unknown asset')
  return new AncientPines(scene, manifest, { ...opts, baseUrl: base })
}