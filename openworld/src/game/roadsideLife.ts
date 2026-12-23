/**
 * roadsideLife.ts — W18 / task-127: natural life layer for the two street clusters
 * (cityStreet 岱庙—岱宗坊 + street-c-mainline 关帝庙—红门) and the wet stair/rail glints.
 *
 * Purely additive (no world/guide edits; no collision). Driven every frame by the app's
 * TimeWeatherView (wind / wetness / daylight / minuteOfDay) and the player's route s:
 *   - lantern glows: warm additive sprites at every baked lantern, wind-swayed + flickering;
 *   - banner ribbons: one dynamic mesh whose vertices flutter with wind (visible near player);
 *   - steam: soft billboards rising from open food stalls;
 *   - shop state: per-bay opening hours (open/closed) drive glow + steam intensity;
 *   - wet glints: cool additive sprites along the man18 stair rails/steps when wetness > 0;
 *   - wind: ambient.wind -> gust curve shared by glows/banners/steam.
 *
 * Streaming: only bays inside [s-18, s+70] are represented (active window), capped by tier budget.
 * Public API: createRoadsideLife(scene, opts) -> tick(dt, s, timeWeatherView) / setEnabled / snapshot / dispose.
 * Embedded by cityStreet.ts (CityStreetSnapshot.life) so app only adds one tickLife() call.
 */
import type { Scene } from '@babylonjs/core/scene.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js'
import { SpriteManager } from '@babylonjs/core/Sprites/spriteManager.js'
import { Sprite } from '@babylonjs/core/Sprites/sprite.js'
import { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js'
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js'
import { Constants } from '@babylonjs/core/Engines/constants.js'
import type { TimeWeatherView } from '../world/timeWeather.ts'

export const ROADSIDE_LIFE_SCHEMA = 'roadside-life-anchors-1'
export const ROADSIDE_LIFE_RUNTIME = 'roadside-life-runtime-1'
export const ROADSIDE_LIFE_BASE_URL = './data/roadside-life/'

export interface RoadsideLifeBayAnchor {
  id: string; cluster: string; s: number; side: number; index: number; typeId: string; storeys: number; awning: boolean; stall: boolean
  widthM: number; groundY: number; x: number; z: number; yaw: number
  lanterns: number[][]; banner: { center: number[]; top: number[]; width: number; height: number; tangent: number[]; lateral: number[] }
  steam: number[] | null; windowGlow: number[]
}
export interface RoadsideLifeClusterAnchor { id: string; facadeZ: number; fromS: number; toS: number; bays: RoadsideLifeBayAnchor[] }
export interface RoadsideLifeAnchors {
  schemaVersion: string; generatedAt?: string; clusters: RoadsideLifeClusterAnchor[]
  stairs: { fromS: number; toS: number; cells?: string[]; sections?: Array<{ id: string; fromS: number; toS: number; steps?: number }>; glints?: Array<{ s: number; kind: string; x: number; y: number; z: number; section?: string }> } | null
}
export interface RoadsideLifeTierBudget { maxActiveBays: number; maxGlows: number; maxBanners: number; maxSteam: number; maxGlints: number }
export interface RoadsideLifeOptions { baseUrl?: string; fetchImpl?: typeof fetch; tier?: 'high' | 'standard' }

export interface RoadsideLifeSnapshot {
  schemaVersion: string
  enabled: boolean
  disposed: boolean
  s: number
  activeWindowM: { behind: number; ahead: number }
  activeClusterIds: string[]
  activeBays: number
  shopState: { minuteOfDay: number; clockText: string; daylight: number; open: number; closed: number; openBayIds: string[] }
  wind: { wind01: number; gust: number; effective: number; timeSec: number }
  weather: { weather: string; wetness: number; inStairs: boolean; stairSection?: string | null }
  lanterns: { visible: number; capacity: number; swayM: number }
  banners: { visible: number; capacity: number; maxWaveM: number }
  steam: { visible: number; capacity: number }
  glints: { visible: number; capacity: number; wetness: number }
  tier: string
  totalTicks: number
  lastTickMs: number
  avgTickMs: number
  errors: string[]
}

export interface RoadsideLifeRuntime {
  readonly anchors: RoadsideLifeAnchors
  tick(dt: number, s: number, view: TimeWeatherView | null): void
  setEnabled(enabled: boolean): boolean
  snapshot(): RoadsideLifeSnapshot
  dispose(): void
}

const TIER_BUDGETS: Record<'high' | 'standard', RoadsideLifeTierBudget> = {
  high: { maxActiveBays: 64, maxGlows: 150, maxBanners: 28, maxSteam: 36, maxGlints: 22 },
  standard: { maxActiveBays: 36, maxGlows: 90, maxBanners: 14, maxSteam: 20, maxGlints: 12 },
}
const WINDOW_BEHIND_M = 18
const WINDOW_AHEAD_M = 70
const BANNER_COLS = 4, BANNER_ROWS = 5
const BANNER_VERTS = BANNER_COLS * BANNER_ROWS
const BANNER_COLORS: [number, number, number][] = [[0.86, 0.74, 0.52], [0.62, 0.19, 0.16], [0.17, 0.30, 0.42], [0.67, 0.48, 0.17]]

// ---------------------------------------------------------------------------------------------
// pure helpers (unit-testable; no Babylon)
// ---------------------------------------------------------------------------------------------

/** Opening hours per shop type (minutes since midnight; ranges are [start, end)). */
export const SHOP_HOURS: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
  tea: [[360, 1260]], inn: [[0, 1440]], xiangke: [[0, 1440]], jianbing: [[300, 690], [960, 1200]],
  shanhuo: [[420, 1200]], suanmei: [[480, 1200]], luwei: [[600, 1320]], mian: [[300, 840]],
  xianghuo: [[360, 1260]], zhusha: [[480, 1200]], shigandang: [[480, 1140]], daizong: [[420, 1260]],
}
export function roadsideHash01(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619) }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15
  return (h >>> 0) / 4294967296
}
/** Deterministic per-bay open state from type opening hours + minuteOfDay + bay-id roll. */
export function roadsideShopOpen(typeId: string, minuteOfDay: number, roll = 0.5): boolean {
  if (!Number.isFinite(minuteOfDay)) return true
  const day = ((minuteOfDay % 1440) + 1440) % 1440
  if (roll < 0.06) return false // a few shops rest all day
  const ranges = SHOP_HOURS[typeId] ?? [[420, 1200]]
  return ranges.some(([a, b]) => day >= a && day < b)
}
/** Smooth gust curve 0..1 from time (s): shared by banner/glow/steam animation. */
export function roadsideGust(timeSec: number): number {
  const a = Math.sin(timeSec * 0.83) * 0.5 + 0.5
  const b = Math.sin(timeSec * 2.11 + 0.7) * 0.5 + 0.5
  return Math.max(0, Math.min(1, 0.30 + 0.52 * a + 0.18 * b))
}
/** Effective wind 0..1 from ambient wind (0..1) and the slow gust. */
export function roadsideWindEffective(wind01: number, timeSec: number): number {
  const w = Math.max(0, Math.min(1, Number.isFinite(wind01) ? wind01 : 0.2))
  return Math.max(0, Math.min(1, w * (0.65 + 0.7 * roadsideGust(timeSec))))
}
/** Bays inside the life streaming window, nearest to s first, capped by maxBays. */
export function roadsideActiveBays(anchors: Pick<RoadsideLifeAnchors, 'clusters'>, s: number, maxBays: number): RoadsideLifeBayAnchor[] {
  if (!Number.isFinite(s)) return []
  const all: RoadsideLifeBayAnchor[] = []
  for (const c of anchors.clusters) { if (s < c.fromS - 40 || s > c.toS + 110) continue; for (const b of c.bays) if (b.s >= s - WINDOW_BEHIND_M && b.s <= s + WINDOW_AHEAD_M) all.push(b) }
  all.sort((a, b) => Math.abs(a.s - s) - Math.abs(b.s - s))
  return all.slice(0, maxBays)
}

// ---------------------------------------------------------------------------------------------
// runtime
// ---------------------------------------------------------------------------------------------

function clamp01(v: number): number { return v < 0 ? 0 : v > 1 ? 1 : v }
function isFiniteNum(v: unknown): v is number { return typeof v === 'number' && Number.isFinite(v) }
function makeRadial(data: Array<[number, string]>, size = 64): string {
  if (typeof document === 'undefined') return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  const cv = document.createElement('canvas'); cv.width = size; cv.height = size
  const ctx = cv.getContext('2d')
  if (!ctx) return ''
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  for (const [p, c] of data) g.addColorStop(p, c)
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size)
  return cv.toDataURL('image/png')
}

function validateAnchors(raw: unknown): RoadsideLifeAnchors {
  if (!raw || typeof raw !== 'object') throw new Error('roadsideLife: anchors is not an object')
  const a = raw as RoadsideLifeAnchors
  if (a.schemaVersion !== ROADSIDE_LIFE_SCHEMA) throw new Error('roadsideLife: anchors schemaVersion ' + JSON.stringify(a.schemaVersion))
  if (!Array.isArray(a.clusters) || a.clusters.length === 0) throw new Error('roadsideLife: anchors.clusters missing')
  for (const c of a.clusters) if (!Array.isArray(c.bays) || c.bays.length === 0) throw new Error('roadsideLife: cluster ' + c.id + ' has no bays')
  return a
}

class RoadsideLifeImpl implements RoadsideLifeRuntime {
  readonly anchors: RoadsideLifeAnchors
  private readonly scene: Scene
  private readonly tier: 'high' | 'standard'
  private readonly budget: RoadsideLifeTierBudget
  private readonly glowManager: SpriteManager
  private readonly steamManager: SpriteManager
  private readonly glintManager: SpriteManager
  private readonly glowSprites: Sprite[] = []
  private readonly steamSprites: Sprite[] = []
  private readonly glintSprites: Sprite[] = []
  private readonly bannerMesh: Mesh
  private readonly bannerMat: StandardMaterial
  private readonly bannerPos: Float32Array
  private readonly bannerCol: Float32Array
  private enabled = true
  private disposed = false
  private lastS = 0
  private timeSec = 0
  private wind01 = 0.2
  private windEff = 0.15
  private wetness = 0
  private daylight = 1
  private minuteOfDay = 720
  private clockText = '12:00'
  private weather = 'clear'
  private activeBays: RoadsideLifeBayAnchor[] = []
  private activeKey = ''
  private openIds: string[] = []
  private openCount = 0
  private glowVisible = 0
  private bannerVisible = 0
  private steamVisible = 0
  private glintVisible = 0
  private stairActive = false
  private stairSection: string | null = null
  private ticks = 0
  private lastTickMs = 0
  private avgTickMs = 0
  private readonly errors: string[] = []

  constructor(scene: Scene, anchors: RoadsideLifeAnchors, tier: 'high' | 'standard') {
    this.scene = scene; this.anchors = anchors; this.tier = tier; this.budget = TIER_BUDGETS[tier]
    const glowUrl = makeRadial([[0, 'rgba(255,224,170,1)'], [0.28, 'rgba(255,190,105,0.55)'], [0.62, 'rgba(255,150,60,0.16)'], [1, 'rgba(255,120,30,0)']])
    const steamUrl = makeRadial([[0, 'rgba(255,255,255,0.85)'], [0.45, 'rgba(255,252,246,0.42)'], [0.8, 'rgba(250,250,250,0.10)'], [1, 'rgba(250,250,250,0)']])
    const glintUrl = makeRadial([[0, 'rgba(220,235,255,0.95)'], [0.35, 'rgba(170,205,255,0.5)'], [0.7, 'rgba(120,170,255,0.12)'], [1, 'rgba(100,150,255,0)']])
    this.glowManager = new SpriteManager('roadsideLife:glow', glowUrl, this.budget.maxGlows, 64, scene, 0.01)
    this.glowManager.blendMode = Constants.ALPHA_ADD
    this.glowManager.isPickable = false
    this.steamManager = new SpriteManager('roadsideLife:steam', steamUrl, this.budget.maxSteam, 64, scene, 0.01)
    this.steamManager.blendMode = Constants.ALPHA_COMBINE
    this.steamManager.isPickable = false
    this.glintManager = new SpriteManager('roadsideLife:glint', glintUrl, this.budget.maxGlints, 64, scene, 0.01)
    this.glintManager.blendMode = Constants.ALPHA_ADD
    this.glintManager.isPickable = false
    for (let i = 0; i < this.budget.maxGlows; i++) { const sp = new Sprite('rl-glow-' + i, this.glowManager); sp.isVisible = false; sp.isPickable = false; sp.color = new Color4(1, 1, 1, 0); this.glowSprites.push(sp) }
    for (let i = 0; i < this.budget.maxSteam; i++) { const sp = new Sprite('rl-steam-' + i, this.steamManager); sp.isVisible = false; sp.isPickable = false; sp.color = new Color4(1, 1, 1, 0); this.steamSprites.push(sp) }
    for (let i = 0; i < this.budget.maxGlints; i++) { const sp = new Sprite('rl-glint-' + i, this.glintManager); sp.isVisible = false; sp.isPickable = false; sp.color = new Color4(1, 1, 1, 0); this.glintSprites.push(sp) }

    this.bannerMesh = new Mesh('roadsideLife:banners', scene)
    this.bannerMat = new StandardMaterial('roadsideLife:banner-material', scene)
    this.bannerMat.diffuseColor = new Color3(1, 1, 1); this.bannerMat.emissiveColor = new Color3(0.22, 0.22, 0.22)
    this.bannerMat.specularColor = new Color3(0, 0, 0); this.bannerMat.backFaceCulling = false
    this.bannerMat.maxSimultaneousLights = 2
    this.bannerMesh.material = this.bannerMat
    this.bannerMesh.isPickable = false; this.bannerMesh.checkCollisions = false; this.bannerMesh.alwaysSelectAsActiveMesh = true
    this.bannerMesh.metadata = { roadsideLife: true, role: 'banners' }
    const maxSlots = this.budget.maxBanners
    const positions = new Float32Array(maxSlots * BANNER_VERTS * 3)
    const colors = new Float32Array(maxSlots * BANNER_VERTS * 4)
    const normals = new Float32Array(maxSlots * BANNER_VERTS * 3)
    for (let i = 0; i < maxSlots * BANNER_VERTS; i++) { normals[i * 3 + 1] = 1 }
    const indices: number[] = []
    for (let sIdx = 0; sIdx < maxSlots; sIdx++) {
      const base = sIdx * BANNER_VERTS
      for (let r = 0; r < BANNER_ROWS - 1; r++) for (let c = 0; c < BANNER_COLS - 1; c++) {
        const a = base + r * BANNER_COLS + c, b = a + 1, d = a + BANNER_COLS, e = d + 1
        indices.push(a, b, e, a, e, d)
      }
    }
    const vd = new VertexData()
    vd.positions = positions; vd.indices = indices; vd.normals = normals; vd.colors = colors
    vd.applyToMesh(this.bannerMesh, true)
    this.bannerPos = positions; this.bannerCol = colors
    this.bannerMesh.setEnabled(false)
  }

  setEnabled(enabled: boolean): boolean {
    this.enabled = !!enabled
    if (!this.enabled) {
      for (const sp of this.glowSprites) sp.isVisible = false
      for (const sp of this.steamSprites) sp.isVisible = false
      for (const sp of this.glintSprites) sp.isVisible = false
      this.bannerMesh.setEnabled(false)
    }
    return this.enabled
  }

  private refreshActive(s: number): void {
    this.activeBays = roadsideActiveBays(this.anchors, s, this.budget.maxActiveBays)
    const key = this.activeBays.map((b) => b.id).join(',')
    if (key !== this.activeKey) this.activeKey = key
    // Recompute opening state every tick so time-of-day changes take effect immediately.
    this.openIds = []; this.openCount = 0
    for (const b of this.activeBays) { if (roadsideShopOpen(b.typeId, this.minuteOfDay, roadsideHash01(b.id))) { this.openCount++; if (this.openIds.length < 24) this.openIds.push(b.id) } }
  }

  tick(dt: number, s: number, view: TimeWeatherView | null): void {
    if (this.disposed) return
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
    this.ticks++
    this.lastS = s
    const step = Math.max(0, Math.min(0.25, Number.isFinite(dt) ? dt : 0.016))
    this.timeSec += step
    try {
      // --- environment inputs (all optional: defaults keep the scene alive before gameplay exists) ---
      const ambientWind = view && isFiniteNum(view.ambient?.wind) ? clamp01(view.ambient.wind) : 0.2
      this.wind01 = ambientWind
      this.windEff = roadsideWindEffective(ambientWind, this.timeSec)
      this.wetness = view && isFiniteNum(view.wetness) ? clamp01(view.wetness) : 0
      this.daylight = view && isFiniteNum(view.ambient?.daylight) ? clamp01(view.ambient.daylight) : 1
      const mod = view?.timeContext?.minuteOfDay ?? view?.clock?.minuteOfDay ?? 720
      this.minuteOfDay = Number.isFinite(mod) ? mod : 720
      this.clockText = view?.clockText ?? '12:00'
      this.weather = view?.weather ?? 'clear'
      this.refreshActive(s)
      const night = 1 - this.daylight
      const t = this.timeSec
      const wind = this.windEff, gust = roadsideGust(t)
      if (!this.enabled) { this.lastTickMs = 0; return }

      // --- lantern + window glows ---
      let gi = 0, si = 0, di = 0
      const nightGlow = 0.20 + 0.62 * night
      for (let bi = 0; bi < this.activeBays.length; bi++) {
        const b = this.activeBays[bi]
        const roll = roadsideHash01(b.id)
        const isOpen = roadsideShopOpen(b.typeId, this.minuteOfDay, roll)
        const phase = roll * 6.283 + b.s * 0.13
        const flicker = 0.84 + 0.16 * Math.sin(t * 6.3 + phase * 5.1)
        const swayAmp = 0.012 + 0.045 * wind
        for (let li = 0; li < b.lanterns.length && gi < this.budget.maxGlows; li++) {
          const p = b.lanterns[li], sp = this.glowSprites[gi++]
          sp.isVisible = true
          sp.position.set(p[0] + Math.sin(t * 1.9 + phase + li * 1.3) * swayAmp, p[1] - 0.02 + Math.cos(t * 2.3 + phase) * swayAmp * 0.5, p[2] + Math.cos(t * 1.6 + phase + li) * swayAmp * 0.8)
          const size = (0.58 + 0.2 * flicker) * (0.9 + 0.25 * night)
          sp.width = size; sp.height = size; sp.angle = Math.sin(t * 1.7 + phase) * 0.15 * wind
          const k = isOpen ? (0.55 + 0.45 * nightGlow) : (0.10 + 0.10 * night)
          sp.color.set(1.0, 0.71, 0.42, clamp01(k * flicker))
        }
        if (gi < this.budget.maxGlows) {
          const p = b.windowGlow, sp = this.glowSprites[gi++]
          sp.isVisible = true; sp.position.set(p[0], p[1], p[2])
          const warm = isOpen ? (0.07 + 0.30 * night) : (0.01 + 0.03 * night)
          const size = isOpen ? (1.05 + 0.55 * night) : 0.6
          sp.width = size; sp.height = size * 1.1; sp.angle = 0
          sp.color.set(1.0, 0.81, 0.52, clamp01(warm))
        }
      }
      for (let i = gi; i < this.glowSprites.length; i++) this.glowSprites[i].isVisible = false
      this.glowVisible = gi

      // --- steam from open stalls ---
      for (const b of this.activeBays) {
        if (!b.steam || si >= this.budget.maxSteam) continue
        if (!roadsideShopOpen(b.typeId, this.minuteOfDay, roadsideHash01(b.id))) continue
        if (b.typeId === 'zhusha' || b.typeId === 'shigandang' || b.typeId === 'daizong') continue
        const roll = roadsideHash01(b.id + ':steam')
        for (let k = 0; k < 3 && si < this.budget.maxSteam; k++) {
          const sp = this.steamSprites[si++]
          const u = ((t * (0.26 + 0.10 * gust) + roll + k / 3) % 1 + 1) % 1
          sp.isVisible = true
          sp.position.set(b.steam[0] + Math.sin(t * 1.1 + k * 2.1 + roll * 5) * 0.10 + wind * 0.35 * u, b.steam[1] + 0.08 + u * 1.25, b.steam[2] + Math.cos(t * 1.25 + k + roll * 3) * 0.07 + wind * 0.15 * u)
          const sz = 0.34 + u * 0.95
          sp.width = sz; sp.height = sz * 1.25; sp.angle = k * 0.8 + roll * 2
          sp.color.set(0.94, 0.94, 0.92, clamp01((1 - u) * (1 - u) * 0.32 * (0.8 + 0.3 * night)))
        }
      }
      for (let i = si; i < this.steamSprites.length; i++) this.steamSprites[i].isVisible = false
      this.steamVisible = si

      // --- banners: dynamic fluttering cloth mesh ---
      this.updateBanners(t, wind, gust)

      // --- wet glints on man18 stairs / rails ---
      this.updateGlints(t, s)
      this.lastTickMs = Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) * 100) / 100
      this.avgTickMs = this.avgTickMs === 0 ? this.lastTickMs : Math.round((this.avgTickMs * 0.92 + this.lastTickMs * 0.08) * 100) / 100
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      if (this.errors.length < 12) this.errors.push('tick: ' + msg)
      this.lastTickMs = 0
    }
  }

  private updateBanners(t: number, wind: number, _gust: number): void {
    const maxSlots = this.budget.maxBanners
    const bays = this.activeBays
    let used = 0
    const pos = this.bannerPos, col = this.bannerCol
    for (const b of bays) {
      if (used >= maxSlots) break
      const bnc = b.banner
      if (!bnc || !bnc.top) continue
      const slot = used++
      const phase = roadsideHash01(b.id + ':banner') * 6.283
      const waveMax = (0.035 + 0.16 * wind) * (0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 0.9 + phase * 0.4)))
      const tx = bnc.tangent[0], tz = bnc.tangent[1], lx = bnc.lateral[0], lz = bnc.lateral[1]
      const w = bnc.width, h = bnc.height
      const base = slot * BANNER_VERTS
      const palette = BANNER_COLORS[Math.floor(roadsideHash01(b.id + ':color') * BANNER_COLORS.length) % BANNER_COLORS.length]
      for (let r = 0; r < BANNER_ROWS; r++) {
        const v = r / (BANNER_ROWS - 1)
        for (let c = 0; c < BANNER_COLS; c++) {
          const u = c / (BANNER_COLS - 1) - 0.5
          const idx = base + r * BANNER_COLS + c
          const wave = Math.sin(t * 4.4 - v * 4.0 + phase + u * 2.4) * waveMax * (0.15 + 0.85 * v)
          const bridge = Math.sin(t * 2.7 + phase + u * 3.0) * waveMax * 0.4 * v
          pos[idx * 3] = bnc.top[0] + tx * (u * w + bridge) + lx * wave
          pos[idx * 3 + 1] = bnc.top[1] - v * h - Math.abs(wave) * 0.25
          pos[idx * 3 + 2] = bnc.top[2] + tz * (u * w + bridge) + lz * wave
          const edge = 1 - Math.abs(u) * 0.20 - v * 0.06
          col[idx * 4] = palette[0] * edge; col[idx * 4 + 1] = palette[1] * edge; col[idx * 4 + 2] = palette[2] * edge; col[idx * 4 + 3] = 1
        }
      }
    }
    // hide unused slots (collapse to a point at origin, far from view)
    for (let slot = used; slot < maxSlots; slot++) {
      const base = slot * BANNER_VERTS
      for (let k = 0; k < BANNER_VERTS; k++) { pos[(base + k) * 3] = 0; pos[(base + k) * 3 + 1] = -9999; pos[(base + k) * 3 + 2] = 0 }
    }
    this.bannerMesh.updateVerticesData(VertexBuffer.PositionKind, pos)
    this.bannerMesh.updateVerticesData(VertexBuffer.ColorKind, col)
    this.bannerMesh.setEnabled(used > 0 && this.enabled)
    this.bannerVisible = used
  }

  private updateGlints(t: number, s: number): void {
    const st = this.anchors.stairs
    // W26: 15 W23 stair sections (6249 steps) — wet glints only inside a section's ±25 m halo.
    const sections = st?.sections ?? (st ? [{ id: 'stairs', fromS: st.fromS, toS: st.toS }] : [])
    const nearSection = sections.find((sec) => s >= sec.fromS - 25 && s <= sec.toS + 25) ?? null
    const inStairs = !!nearSection
    this.stairActive = inStairs
    this.stairSection = nearSection ? nearSection.id : null
    const wet = this.wetness
    let di = 0
    const glints = st?.glints ?? []
    if (inStairs && wet > 0.05 && glints.length) {
      const near = glints.filter((g) => Math.abs(g.s - s) <= 30).sort((a, b) => Math.abs(a.s - s) - Math.abs(b.s - s))
      for (let i = 0; i < near.length && di < this.budget.maxGlints; i++) {
        const g = near[i], sp = this.glintSprites[di++]
        sp.isVisible = true
        const tw = 0.55 + 0.45 * Math.sin(t * 2.3 + i * 1.7 + g.s * 0.31)
        sp.position.set(g.x + Math.sin(t * 1.7 + i) * 0.03, g.y + 0.02, g.z + Math.cos(t * 1.9 + i * 2.1) * 0.03)
        const sz = (g.kind === 'rail' ? 0.42 : 0.55) * (0.75 + 0.35 * tw) * (0.75 + 0.4 * wet)
        sp.width = sz; sp.height = sz * (g.kind === 'rail' ? 1.5 : 0.75); sp.angle = g.kind === 'rail' ? 0.22 : -0.35
        sp.color.set(0.74, 0.85, 1.0, clamp01(wet * (0.28 + 0.34 * tw)))
      }
    }
    for (let i = di; i < this.glintSprites.length; i++) this.glintSprites[i].isVisible = false
    this.glintVisible = di
  }
  snapshot(): RoadsideLifeSnapshot {
    return {
      schemaVersion: ROADSIDE_LIFE_RUNTIME,
      enabled: this.enabled, disposed: this.disposed, s: this.lastS,
      activeWindowM: { behind: WINDOW_BEHIND_M, ahead: WINDOW_AHEAD_M },
      activeClusterIds: [...new Set(this.activeBays.map((b) => b.cluster))],
      activeBays: this.activeBays.length,
      shopState: { minuteOfDay: this.minuteOfDay, clockText: this.clockText, daylight: this.daylight, open: this.openCount, closed: Math.max(0, this.activeBays.length - this.openCount), openBayIds: this.openIds.slice() },
      wind: { wind01: this.wind01, gust: roadsideGust(this.timeSec), effective: this.windEff, timeSec: this.timeSec },
      weather: { weather: this.weather, wetness: this.wetness, inStairs: this.stairActive, stairSection: this.stairSection },
      lanterns: { visible: this.glowVisible, capacity: this.budget.maxGlows, swayM: 0.012 + 0.045 * this.windEff },
      banners: { visible: this.bannerVisible, capacity: this.budget.maxBanners, maxWaveM: 0.035 + 0.16 * this.windEff },
      steam: { visible: this.steamVisible, capacity: this.budget.maxSteam },
      glints: { visible: this.glintVisible, capacity: this.budget.maxGlints, wetness: this.wetness },
      tier: this.tier, totalTicks: this.ticks, lastTickMs: this.lastTickMs, avgTickMs: this.avgTickMs,
      errors: this.errors.slice(),
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    try { this.glowManager.dispose() } catch { /* best effort */ }
    try { this.steamManager.dispose() } catch { /* best effort */ }
    try { this.glintManager.dispose() } catch { /* best effort */ }
    try { this.bannerMesh.dispose(false, true) } catch { /* best effort */ }
    try { this.bannerMat.dispose(false, false) } catch { /* best effort */ }
  }
}

export async function createRoadsideLife(scene: Scene, options: RoadsideLifeOptions = {}): Promise<RoadsideLifeRuntime> {
  if (!scene) throw new Error('roadsideLife: a Babylon scene is required')
  const baseUrl = options.baseUrl ?? ROADSIDE_LIFE_BASE_URL
  const fetchImpl: typeof fetch = options.fetchImpl ?? ((input, init) => fetch(input, init))
  const url = (baseUrl.endsWith('/') ? baseUrl : baseUrl + '/') + 'anchors.json'
  const res = await fetchImpl(url)
  if (!res.ok) throw new Error('roadsideLife: anchors HTTP ' + res.status + ' for ' + url)
  const anchors = validateAnchors(await res.json())
  const tier: 'high' | 'standard' = options.tier === 'standard' ? 'standard' : 'high'
  return new RoadsideLifeImpl(scene, anchors, tier)
}