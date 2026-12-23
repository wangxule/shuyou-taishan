/**
 * Panorama entry vista (task-110) — the 3D "泰山御道全览线": a golden ribbon that
 * traces the canonical full-route guide from 岱庙 (s=0) to 日观峰 (sMax), plus one
 * light beacon per station. Shown only while the entry-vista camera owns the view
 * (establishing shot / route overview); hidden during normal walking (no gameplay impact).
 *
 * Pure visual: no physics body, not pickable, not collidable.
 */
import { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js'
import { Color3 } from '@babylonjs/core/Maths/math.color.js'
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js'
import type { Scene } from '@babylonjs/core/scene.js'
import { ENTRY_VISTA } from './entryVista.ts'

export interface EntryVistaRouteLineSnapshot {
  built: boolean
  visible: boolean
  points: number
  stationBeacons: number
  meshes: number
  liftM: number
  fromS: number
  toS: number
  names: string[]
}

interface RibbonSpec { name: string; width: number; widthEnd?: number; lift: number; alpha: number; emissive: [number, number, number]; zOffset?: number }

// The ribbon tapers from a narrow line on the temple axis to a wider golden band on the summit
// ridge so the whole 9.887 km route reads from the establishing camera (and from the valley).
const RIBBONS: RibbonSpec[] = [
  { name: 'entry-vista-route-line-glow', width: 26, widthEnd: 46, lift: 2.45, alpha: 0.2, emissive: [1.0, 0.74, 0.28], zOffset: -1 },
  { name: 'entry-vista-route-line-core', width: 6.5, widthEnd: 16, lift: 2.6, alpha: 0.95, emissive: [1.0, 0.86, 0.44], zOffset: -2 },
]

export class EntryVistaRouteLine {
  private readonly scene: Scene
  private meshes: Mesh[] = []
  private materials: StandardMaterial[] = []
  private built = false
  private visible = false
  private beaconCount = 0

  constructor(scene: Scene) { this.scene = scene }

  /** Build the ribbon + beacons on first use (keeps boot cost at zero for non-full zones). */
  ensureBuilt(): void {
    if (this.built) return
    this.built = true
    const pts = ENTRY_VISTA.routeLine.points
    if (!pts || pts.length < 2) return
    for (const spec of RIBBONS) {
      const mesh = this.buildRibbon(spec, pts)
      if (mesh) this.meshes.push(mesh)
    }
    this.buildBeacons()
    // Do NOT call setVisible() from here (it calls ensureBuilt -> recursion): just sync enabled.
    for (const m of this.meshes) m.setEnabled(this.visible)
  }

  private material(name: string, emissive: [number, number, number], alpha: number, zOffset = 0): StandardMaterial {
    const m = new StandardMaterial(name + '-mat', this.scene)
    m.disableLighting = true
    m.emissiveColor = new Color3(emissive[0], emissive[1], emissive[2])
    m.diffuseColor = new Color3(0, 0, 0)
    m.specularColor = new Color3(0, 0, 0)
    m.fogEnabled = false
    m.backFaceCulling = false
    m.alpha = alpha
    m.zOffset = zOffset
    this.materials.push(m)
    return m
  }

  private buildRibbon(spec: RibbonSpec, pts: number[][]): Mesh | null {
    const n = pts.length
    const positions: number[] = []
    const normals: number[] = []
    const indices: number[] = []
    for (let i = 0; i < n; i++) {
      const prev = pts[Math.max(0, i - 1)]
      const next = pts[Math.min(n - 1, i + 1)]
      const dx = next[0] - prev[0]
      const dz = next[2] - prev[2]
      const len = Math.hypot(dx, dz) || 1
      const nx = -dz / len
      const nz = dx / len
      const x = pts[i][0], z = pts[i][2]
      const y = pts[i][1] + spec.lift
      const w = spec.width + ((spec.widthEnd ?? spec.width) - spec.width) * (i / Math.max(1, n - 1))
      positions.push(x + nx * w * 0.5, y, z + nz * w * 0.5)
      positions.push(x - nx * w * 0.5, y, z - nz * w * 0.5)
      normals.push(0, 1, 0, 0, 1, 0)
    }
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3
      indices.push(a, c, b, b, c, d)
    }
    const mesh = new Mesh(spec.name, this.scene)
    const vd = new VertexData()
    vd.positions = positions
    vd.indices = indices
    vd.normals = normals
    vd.applyToMesh(mesh)
    mesh.material = this.material(spec.name, spec.emissive, spec.alpha, spec.zOffset ?? 0)
    mesh.isPickable = false
    mesh.checkCollisions = false
    mesh.alwaysSelectAsActiveMesh = true
    mesh.metadata = { entryVista: true, kind: 'route-line', widthM: spec.width }
    return mesh
  }

  private buildBeacons(): void {
    const stations = ENTRY_VISTA.stations
    const sMax = stations[stations.length - 1]?.s ?? 1
    const pts = ENTRY_VISTA.routeLine.points
    const step = ENTRY_VISTA.routeLine.stepM
    for (const st of stations) {
      // The start (岱庙, order 1) is the temple itself; no pillar over the courtyard.
      if (st.order <= 1) continue
      const i = Math.min(pts.length - 1, Math.max(0, Math.round(st.s / step)))
      const p = pts[i]
      const frac = st.s / sMax
      const h = 18 + 18 * frac
      const beacon = CreateCylinder('entry-vista-beacon-' + st.id, {
        height: h, diameterTop: 0.8, diameterBottom: 5.5, tessellation: 6, subdivisions: 1,
      }, this.scene)
      beacon.position.set(p[0], p[1] + h * 0.5 + 1.5, p[2])
      beacon.material = this.material('entry-vista-beacon-' + st.id, [1.0, 0.82, 0.36], 0.82)
      beacon.isPickable = false
      beacon.checkCollisions = false
      beacon.alwaysSelectAsActiveMesh = true
      beacon.metadata = { entryVista: true, kind: 'station-beacon', stationId: st.id, order: st.order }
      this.meshes.push(beacon)
      this.beaconCount++
    }
  }

  setVisible(visible: boolean): void {
    this.visible = !!visible
    if (this.visible) this.ensureBuilt()
    for (const m of this.meshes) m.setEnabled(this.visible)
  }

  get isVisible(): boolean { return this.visible }
  get meshCount(): number { return this.meshes.length }

  snapshot(): EntryVistaRouteLineSnapshot {
    const stations = ENTRY_VISTA.stations
    return {
      built: this.built,
      visible: this.visible,
      points: ENTRY_VISTA.routeLine.points.length,
      stationBeacons: this.beaconCount,
      meshes: this.meshes.length,
      liftM: ENTRY_VISTA.routeLine.liftM,
      fromS: stations[0]?.s ?? 0,
      toS: stations[stations.length - 1]?.s ?? 0,
      names: this.meshes.map((m) => m.name),
    }
  }

  dispose(): void {
    for (const m of this.meshes) { try { m.dispose() } catch { /* best effort */ } }
    for (const m of this.materials) { try { m.dispose() } catch { /* best effort */ } }
    this.meshes = []
    this.materials = []
    this.built = false
    this.visible = false
    this.beaconCount = 0
  }
}
