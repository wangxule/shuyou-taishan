/**
 * W40 living-taishan FX (task-157) — 香火: incense smoke columns + ember glows at the six
 * temple sites. Purely additive presentation: no collider, no geometry edit, no world hash.
 *
 * Driven by the pure LivingWorldView (incense.intensity) + the live TimeWeatherView (wind,
 * daylight) + the camera position (only the nearest sites are enabled). Deterministic;
 * pooled at construction (6 sites × ≤6 smoke billboards + 1 ember = ≤42 meshes; only
 * the sites inside the 70 m window are enabled, so the live budget is ~7-12 planes).
 *
 * Textures are procedural (reuses sceneryFx's RawTexture builders: 'mist' for smoke,
 * 'sunGlow' for the ember), so no asset download and no DOM/canvas dependence.
 */
import { Color3 } from '@babylonjs/core/Maths/math.color.js'
import { Constants } from '@babylonjs/core/Engines/constants.js'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js'
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js'
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js'
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder.js'
import { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import type { Scene } from '@babylonjs/core/scene.js'
import { buildSceneryFxTextureData } from './sceneryFx.ts'
import type { RouteGuide } from './routeGuide.ts'
import type { TimeWeatherView } from '../world/timeWeather.ts'
import type { LivingWorldView } from './livingTaishan.ts'

export const LIVING_TAISHAN_FX_VERSION = 'w40-living-fx-1' as const
export const LIVING_INCENSE_ACTIVE_RADIUS_M = 70
export const LIVING_INCENSE_FADE_START_M = 46
export const LIVING_INCENSE_MAX_PUFFS = 6

export interface LivingIncenseSite {
  id: string
  stationId?: string
  name: string
  /** Full-route arc s of the site. */
  s: number
  /** Lateral offset from the route centreline: positive = left of walking direction. */
  lateralM: number
  /** Height above the route surface for the smoke base. */
  heightM?: number
  puffs?: number
  note?: string
}

export interface LivingTaishanAnchors {
  schemaVersion: string
  id: string
  title?: string
  worldContentHash?: string
  incenseSites: LivingIncenseSite[]
  heroShots?: unknown[]
  [key: string]: unknown
}

export interface LivingCameraPose { x: number; y: number; z: number }

export interface LivingTaishanFxSnapshot {
  version: typeof LIVING_TAISHAN_FX_VERSION
  enabled: boolean
  disposed: boolean
  siteCount: number
  activeSites: string[]
  visiblePuffs: number
  visibleEmbers: number
  meshCount: number
  tickCount: number
  timeSec: number
  avgTickMs: number
  maxTickMs: number
  lastIntensity: number
  sites: Array<{ id: string; name: string; s: number; distanceM: number | null; active: boolean; puffsVisible: number }>
  errors: string[]
}

interface PuffItem { mesh: Mesh; siteIndex: number; phase: number; speed: number; riseM: number; driftM: number; size: number; spin: number }
interface EmberItem { mesh: Mesh; siteIndex: number; phase: number }

function clamp01(v: number): number { return v < 0 ? 0 : v > 1 ? 1 : v }
function round1(v: number): number { return Math.round(v * 10) / 10 }
function round2(v: number): number { return Math.round(v * 100) / 100 }

export function validateLivingAnchors(raw: unknown): LivingTaishanAnchors {
  const a = raw as LivingTaishanAnchors | null
  if (!a || typeof a !== 'object') throw new Error('living-anchors: not an object')
  if (a.schemaVersion !== 'living-taishan-anchors-1') throw new Error('living-anchors: schemaVersion ' + JSON.stringify(a.schemaVersion))
  if (!Array.isArray(a.incenseSites) || a.incenseSites.length === 0) throw new Error('living-anchors: incenseSites missing')
  for (const s of a.incenseSites) {
    if (typeof s.id !== 'string' || !s.id) throw new Error('living-anchors: site id missing')
    if (typeof s.s !== 'number' || !Number.isFinite(s.s)) throw new Error('living-anchors: site ' + s.id + ' s missing')
    if (typeof s.lateralM !== 'number' || !Number.isFinite(s.lateralM)) throw new Error('living-anchors: site ' + s.id + ' lateralM missing')
  }
  return a
}

export async function loadLivingAnchors(fetchImpl: typeof fetch = fetch, url = './data/living/living-taishan.anchors.json'): Promise<LivingTaishanAnchors> {
  const res = await fetchImpl(url, { cache: 'no-store' })
  if (!res.ok) throw new Error('living-anchors: HTTP ' + res.status + ' for ' + url)
  return validateLivingAnchors(await res.json())
}

export class LivingTaishanFx {
  readonly scene: Scene
  readonly guide: RouteGuide
  readonly anchors: LivingTaishanAnchors
  private readonly smokeMat: StandardMaterial
  private readonly emberMat: StandardMaterial
  private readonly textures: RawTexture[] = []
  private readonly allMeshes: Mesh[] = []
  private readonly puffs: PuffItem[] = []
  private readonly embers: EmberItem[] = []
  private readonly sites: Array<{ site: LivingIncenseSite; x: number; y: number; z: number }> = []
  private readonly errors: string[] = []
  private enabled = true
  private disposed = false
  private tickCount = 0
  private timeSec = 0
  private tickMsTotal = 0
  private tickMsMax = 0
  private lastIntensity = 0
  private lastCamera: LivingCameraPose | null = null
  private lastActive: string[] = []
  private lastVisiblePuffs = 0
  private lastVisibleEmbers = 0

  constructor(scene: Scene, guide: RouteGuide, anchors: LivingTaishanAnchors) {
    this.scene = scene
    this.guide = guide
    this.anchors = anchors
    const smokeTex = this.makeTexture('mist')
    const emberTex = this.makeTexture('sunGlow')
    this.smokeMat = this.makeMaterial('smoke', smokeTex, false)
    this.emberMat = this.makeMaterial('ember', emberTex, true)
    this.buildSites(anchors.incenseSites)
  }

  private makeTexture(kind: 'mist' | 'sunGlow'): RawTexture {
    const t = buildSceneryFxTextureData(kind)
    const tex = RawTexture.CreateRGBATexture(t.data, t.width, t.height, this.scene, true, false, Texture.TRILINEAR_SAMPLINGMODE)
    tex.name = 'living-taishan-tex:' + kind
    tex.hasAlpha = true
    tex.wrapU = Texture.CLAMP_ADDRESSMODE
    tex.wrapV = Texture.CLAMP_ADDRESSMODE
    this.textures.push(tex)
    return tex
  }

  private makeMaterial(name: string, tex: RawTexture, additive: boolean): StandardMaterial {
    const mat = new StandardMaterial('living-taishan-mat:' + name, this.scene)
    mat.diffuseColor = new Color3(0, 0, 0)
    mat.specularColor = new Color3(0, 0, 0)
    mat.emissiveColor = new Color3(1, 1, 1)
    mat.diffuseTexture = tex
    mat.emissiveTexture = tex
    mat.useAlphaFromDiffuseTexture = true
    mat.disableLighting = true
    mat.backFaceCulling = false
    mat.disableDepthWrite = true
    mat.fogEnabled = false
    mat.alpha = 1
    mat.alphaMode = additive ? Constants.ALPHA_ADD : Constants.ALPHA_COMBINE
    return mat
  }

  private buildSites(sites: LivingIncenseSite[]): void {
    for (let i = 0; i < sites.length; i++) {
      const site = sites[i]
      let x = 0, y = 0, z = 0
      try {
        const p = this.guide.atS(site.s)
        x = p.x - p.tz * site.lateralM
        z = p.z + p.tx * site.lateralM
        y = p.y + (typeof site.heightM === 'number' ? site.heightM : 0.5)
      } catch (error) {
        this.errors.push('site ' + site.id + ': ' + (error instanceof Error ? error.message : String(error)))
      }
      this.sites.push({ site, x, y, z })
      const n = Math.max(2, Math.min(LIVING_INCENSE_MAX_PUFFS, Math.floor(site.puffs ?? 5)))
      for (let k = 0; k < n; k++) {
        const mesh = CreatePlane('living-taishan:incense:' + site.id + ':' + k, { width: 1, height: 1, sideOrientation: Mesh.DOUBLESIDE }, this.scene)
        mesh.billboardMode = Mesh.BILLBOARDMODE_ALL
        mesh.material = this.smokeMat
        mesh.isPickable = false
        mesh.receiveShadows = false
        mesh.alwaysSelectAsActiveMesh = false
        mesh.metadata = { livingTaishanFx: true, kind: 'incense-puff', siteId: site.id, index: k }
        mesh.setEnabled(false)
        this.allMeshes.push(mesh)
        const h = fract(Math.sin((i + 1) * 12.9898 + (k + 1) * 78.233) * 43758.5453)
        const h2 = fract(Math.sin((i + 1) * 39.346 + (k + 1) * 11.135) * 24634.6345)
        this.puffs.push({ mesh, siteIndex: i, phase: (k / n + h * 0.25) % 1, speed: 0.13 + h2 * 0.05, riseM: 4.2 + h * 2.4, driftM: 0.5 + h2 * 1.2, size: 0.8 + h * 0.9, spin: h * 6.28 })
      }
      const ember = CreatePlane('living-taishan:incense:ember:' + site.id, { width: 1, height: 1, sideOrientation: Mesh.DOUBLESIDE }, this.scene)
      ember.billboardMode = Mesh.BILLBOARDMODE_ALL
      ember.material = this.emberMat
      ember.isPickable = false
      ember.receiveShadows = false
      ember.alwaysSelectAsActiveMesh = false
      ember.metadata = { livingTaishanFx: true, kind: 'incense-ember', siteId: site.id }
      ember.setEnabled(false)
      this.allMeshes.push(ember)
      this.embers.push({ mesh: ember, siteIndex: i, phase: (i * 0.37) % 1 })
    }
  }

  get meshCount(): number { return this.allMeshes.length }

  setEnabled(enabled: boolean): boolean {
    this.enabled = !!enabled
    if (!this.enabled) this.disableAll()
    return this.enabled
  }

  private disableAll(): void {
    for (const m of this.allMeshes) m.setEnabled(false)
    this.lastActive = []
    this.lastVisiblePuffs = 0
    this.lastVisibleEmbers = 0
  }

  /**
   * Per-frame tick. `view` is the live TimeWeatherView (wind/daylight), `living` the pure
   * LivingWorldView (incense.intensity), `camera` the live eye/camera position.
   */
  tick(dt: number, view: TimeWeatherView | null, living: LivingWorldView | null, camera: LivingCameraPose | null): void {
    if (this.disposed || !this.enabled) return
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0
    const step = Number.isFinite(dt) ? Math.max(0, Math.min(0.25, dt)) : 0
    this.timeSec += step
    this.tickCount++
    this.lastCamera = camera
    const intensity = clamp01(living?.incense?.intensity ?? 0)
    this.lastIntensity = round2(intensity)
    const wind = clamp01(view?.ambient?.wind ?? 0.2)
    const daylight = clamp01(view?.ambient?.daylight ?? 0.5)
    const smokeTint = 0.62 + 0.38 * daylight
    this.smokeMat.emissiveColor.set(0.78 * smokeTint, 0.74 * smokeTint, 0.67 * smokeTint)
    const emberPulse = 0.72 + 0.28 * Math.sin(this.timeSec * 2.7)
    this.emberMat.emissiveColor.set(1.0 * emberPulse, 0.52 * emberPulse, 0.2 * emberPulse)

    const active: string[] = []
    let visiblePuffs = 0
    let visibleEmbers = 0
    for (const item of this.puffs) item.mesh.setEnabled(false)
    for (const item of this.embers) item.mesh.setEnabled(false)

    for (let i = 0; i < this.sites.length; i++) {
      const s = this.sites[i]
      let dist: number | null = null
      if (camera) dist = Math.sqrt((camera.x - s.x) ** 2 + (camera.z - s.z) ** 2)
      const isActive = (dist === null || dist <= LIVING_INCENSE_ACTIVE_RADIUS_M) && intensity > 0.02
      if (!isActive) continue
      active.push(s.site.id)
      const fade = dist === null ? 1 : clamp01(1 - (dist - LIVING_INCENSE_FADE_START_M) / (LIVING_INCENSE_ACTIVE_RADIUS_M - LIVING_INCENSE_FADE_START_M))
      const alpha = intensity * fade
      for (const item of this.puffs) {
        if (item.siteIndex !== i) continue
        const cyc = fract(this.timeSec * item.speed + item.phase)
        const breathe = Math.sin(Math.PI * cyc)
        const vis = clamp01(0.55 * alpha * Math.pow(breathe, 0.75))
        if (vis <= 0.008) continue
        const sway = Math.sin(this.timeSec * 0.7 + item.phase * 6.28 + i) * item.driftM * 0.5
        const windDrift = wind * 1.9 * cyc * cyc
        item.mesh.position.set(s.x + sway + windDrift, s.y + 0.15 + cyc * item.riseM, s.z + Math.cos(this.timeSec * 0.53 + item.phase * 5.1) * item.driftM * 0.4)
        const scale = item.size * (0.5 + 2.1 * cyc)
        item.mesh.scaling.set(scale, scale, scale)
        item.mesh.rotation.z = item.spin + this.timeSec * 0.3
        item.mesh.visibility = vis
        item.mesh.setEnabled(true)
        visiblePuffs++
      }
      for (const item of this.embers) {
        if (item.siteIndex !== i) continue
        const pulse = 0.7 + 0.3 * Math.sin(this.timeSec * 3.1 + item.phase * 6.28)
        const scale = 0.42 * (0.85 + 0.25 * pulse)
        item.mesh.position.set(s.x, s.y + 0.05, s.z)
        item.mesh.scaling.set(scale, scale, scale)
        item.mesh.visibility = clamp01(0.85 * alpha * pulse)
        item.mesh.setEnabled(true)
        visibleEmbers++
      }
    }
    this.lastActive = active
    this.lastVisiblePuffs = visiblePuffs
    this.lastVisibleEmbers = visibleEmbers
    if (t0 > 0) { const ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0; this.tickMsTotal += ms; if (ms > this.tickMsMax) this.tickMsMax = ms }
  }

  snapshot(): LivingTaishanFxSnapshot {
    const camera = this.lastCamera
    const sites = this.sites.map((s) => {
      let distanceM: number | null = null
      if (camera) distanceM = round1(Math.sqrt((camera.x - s.x) ** 2 + (camera.z - s.z) ** 2))
      const active = this.lastActive.includes(s.site.id)
      return { id: s.site.id, name: s.site.name, s: s.site.s, distanceM, active, puffsVisible: active ? this.puffs.filter((p) => p.siteIndex === this.sites.indexOf(s) && p.mesh.isEnabled()).length : 0 }
    })
    return {
      version: LIVING_TAISHAN_FX_VERSION,
      enabled: this.enabled,
      disposed: this.disposed,
      siteCount: this.sites.length,
      activeSites: this.lastActive.slice(),
      visiblePuffs: this.lastVisiblePuffs,
      visibleEmbers: this.lastVisibleEmbers,
      meshCount: this.allMeshes.length,
      tickCount: this.tickCount,
      timeSec: round2(this.timeSec),
      avgTickMs: this.tickCount > 0 ? round2(this.tickMsTotal / this.tickCount) : 0,
      maxTickMs: round2(this.tickMsMax),
      lastIntensity: this.lastIntensity,
      sites,
      errors: this.errors.slice(),
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const m of this.allMeshes) { try { m.dispose() } catch { /* best effort */ } }
    try { this.smokeMat.dispose() } catch { /* best effort */ }
    try { this.emberMat.dispose() } catch { /* best effort */ }
    for (const t of this.textures) { try { t.dispose() } catch { /* best effort */ } }
    this.allMeshes.length = 0
    this.puffs.length = 0
    this.embers.length = 0
  }
}

function fract(v: number): number { return v - Math.floor(v) }

export function createLivingTaishanFx(scene: Scene, guide: RouteGuide, anchors: LivingTaishanAnchors): LivingTaishanFx {
  return new LivingTaishanFx(scene, guide, anchors)
}
