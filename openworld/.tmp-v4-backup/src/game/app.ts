import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import type { Scene } from '@babylonjs/core/scene.js'
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js'
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin.js'
import '@babylonjs/core/Physics/physicsEngineComponent.js'
import '@babylonjs/core/Materials/standardMaterial.js'
import HavokPhysics from '@babylonjs/havok'
import { createRenderer, readQualityRequest, type QualityReport } from './quality'
import { DesktopInput, IDLE_INTENT, type MoveIntent } from './input'
import { FixedStepClock, FIXED_DT } from './fixedStep'
import { PlayerController, EYE_HEIGHT, type PlayerSnapshot } from './playerController'
import type { ZoneRuntime, LoadStats } from './zone'
import { loadWorldDatabase, type WorldDatabase } from '../world/worldDatabase'
import { GameRoot, type GameScreen } from '../core/gameRoot'
import { InputContextStack, type InputContextName } from '../core/inputContext'
import { SettingsService } from '../core/settings'
import { SaveService, newSaveState } from '../core/saveService'

export interface PerfSummary {
  renderFrames: number
  simTicks: number
  elapsedSec: number
  avgFps: number
  p50FrameMs: number
  p95FrameMs: number
  p99FrameMs: number
  droppedTicks: number
  maxFrameMs: number
}

export interface WorldState {
  zone: string
  ready: boolean
  started: boolean
  locked: boolean
  x: number
  y: number
  z: number
  s: number
  lateral: number
  speed: number
  grounded: boolean
  yaw: number
  pitch: number
  tick: number
  fallRespawns: number
  quality: QualityReport
  stats: LoadStats
  timeToReadyMs: number
  timeToFirstInteractiveMs: number | null
  routeMaxS: number
  streaming: ReturnType<NonNullable<ZoneRuntime['streamingInfo']>> | null
  screen: GameScreen
  inputContext: InputContextName
}

export interface SimResult {
  ok: boolean
  reachedStopAt: boolean
  startS: number
  endS: number
  requestedSeconds: number
  simulatedTicks: number
  minY: number
  maxY: number
  groundedTicks: number
  ungroundedTicks: number
  fallRespawns: number
  trace: { t: number; s: number; y: number; lateral: number; grounded: boolean; speed: number }[]
  stuck: boolean
  stuckAtS: number | null
}

export interface OpenWorldApi {
  state(): WorldState
  simulate(seconds: number, opts?: { run?: boolean; stopAt?: number; lookAhead?: number }): Promise<SimResult>
  teleportAtS(s: number): WorldState
  setView(yaw: number, pitch?: number): void
  reset(): void
  perf(): PerfSummary
  quality(): QualityReport
  loadStats(): LoadStats
  errors(): string[]
  startForTest(): void
}

declare global {
  interface Window {
    __openworld?: OpenWorldApi
  }
}

type $ = <T extends HTMLElement>(id: string) => T
const $id = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id)
  if (!el) throw new Error('Missing UI element #' + id)
  return el as T
}

const CARDINALS = ['北', '东北', '东', '东南', '南', '西南', '西', '西北']
/** Test adapter is compiled in for dev and the explicit e2e build; a release build has no window API. */
export const HAS_E2E_ADAPTER = import.meta.env.DEV || import.meta.env.VITE_E2E === '1'

export class OpenWorldApp {
  private canvas = $id<HTMLCanvasElement>('view')
  private engine!: AbstractEngine
  private scene!: Scene
  private camera!: FreeCamera
  private quality!: QualityReport
  private input!: DesktopInput
  private player!: PlayerController
  private zone!: ZoneRuntime
  private clock = new FixedStepClock(5)
  private gameRoot = new GameRoot()
  private inputContexts = new InputContextStack()
  private settingsService = new SettingsService()
  private settings = this.settingsService.load()
  private saveService = new SaveService()
  private ready = false
  private bootAt = performance.now()
  private readyAt = 0
  private firstInteractiveAt: number | null = null
  private lastFrameAt = 0
  private lastHudAt = 0
  private snapshot!: PlayerSnapshot
  private lastS = 0
  private lastLateral = 0
  private fallRespawns = 0
  private errors: string[] = []
  private lastHintText = ''
  private frameTimes: number[] = []
  private renderFrames = 0
  private simTicks = 0
  private perfStart = 0
  private lastAutoYaw = 0
  private hasStarted = false
  private hudHidden = false
  private listeners: Array<() => void> = []
  private lastPointerLocked = false
  private requestedZone: 'street' | 'stairs' | 'full' = 'street'
  private worldDb!: WorldDatabase

  private get started(): boolean { return this.gameRoot.state === 'playing' }

  async init(): Promise<void> {
    this.gameRoot.transition('loading')
    window.addEventListener('error', (ev) => {
      this.errors.push('window.error: ' + (ev.message || 'unknown'))
    })
    window.addEventListener('unhandledrejection', (ev) => {
      this.errors.push('unhandledrejection: ' + String(ev.reason))
    })
    const query = new URLSearchParams(location.search)
    const zoneParam = query.get('zone')
    this.requestedZone = zoneParam === 'stairs' || zoneParam === 'full' ? zoneParam : 'street'
    this.setLoad('初始化渲染器…', 0)
    try {
      const qualityRequest = new URLSearchParams(location.search).has('quality') ? readQualityRequest() : this.settings.quality
      const made = await createRenderer(this.canvas, qualityRequest)
      this.engine = made.engine
      this.scene = made.scene
      this.quality = made.quality
      this.populateQualityUI()

      this.setLoad('初始化 Havok 物理…', 0.05)
      const hp = await HavokPhysics()
      const plugin = new HavokPlugin(true, hp)
      this.scene.enablePhysics(new Vector3(0, -9.81, 0), plugin)
      plugin.setTimeStep(FIXED_DT)

      this.setLoad('载入场景数据…', 0.1)
      this.worldDb = await loadWorldDatabase()
      const route = this.worldDb.route(this.requestedZone)
      const onProgress = (p: { phase: string; loaded?: number; total?: number }) => {
        if (p.total && p.total > 0) {
          const loaded = p.loaded ?? 0
          this.setLoad(p.phase, 0.1 + 0.78 * Math.min(1, loaded / p.total), `${formatMB(loaded)} / ${formatMB(p.total)}`)
        } else {
          this.setLoad(p.phase, 0.1)
        }
      }
      if (this.requestedZone === 'stairs' || this.requestedZone === 'full') {
        const { loadStairsZone } = await import('./stairsWorld')
        this.zone = await loadStairsZone(this.scene, onProgress, route)
      } else {
        const { loadStreetZone } = await import('./streetWorld')
        this.zone = await loadStreetZone(this.scene, onProgress, route)
      }
      this.setLoad('装配角色与镜头…', 0.95)
      this.applyZoneCopy()

      this.camera = new FreeCamera('first-person-camera', new Vector3(0, 0, 0), this.scene)
      this.camera.fov = this.settings.fov
      this.camera.minZ = 0.06
      this.camera.maxZ = 1400
      this.camera.inertia = 0

      this.input = new DesktopInput(this.canvas)
      this.input.sensitivity = 0.0022 * this.settings.sensitivity
      this.input.yaw = this.zone.spawnYaw
      this.input.pitch = -0.02
      this.input.onKey = (code) => this.onKey(code)
      this.player = new PlayerController(this.scene, this.zone.spawn)
      for (let i = 0; i < 8; i++) this.player.step({ ...IDLE_INTENT, yaw: this.input.yaw })
      this.snapshot = this.player.snapshot(this.input.yaw, this.input.pitch)
      this.lastS = this.zone.guide.nearest(this.snapshot.x, this.snapshot.z).s
      this.lastLateral = 0
      this.setCameraFromState()

      this.readyAt = performance.now()
      this.ready = true
      this.gameRoot.transition('title')
      this.perfStart = performance.now()
      this.lastFrameAt = performance.now()
      // Warm the next stream cell only after the player can enter; never gate
      // first interactive time on the next cell's download.
      this.zone.tickStreaming?.(this.lastS)
      this.installEvents()
      if (HAS_E2E_ADAPTER) this.installApi()

      this.setLoad('就绪', 1)
      this.showStart()
      this.updateQualityLinks()
      this.renderHud()
      this.engine.runRenderLoop(() => this.frame())
      this.scene.executeWhenReady(() => this.hideLoading())
      // Some engines finish their first compile asynchronously after the first frame.
      requestAnimationFrame(() => {
        this.scene.executeWhenReady(() => {
          if (this.ready) this.hideLoading()
        })
      })
    } catch (error) {
      this.errors.push(error instanceof Error ? (error.stack || error.message) : String(error))
      this.showFatal(error instanceof Error ? error.message : String(error))
      throw error
    }
  }

  private populateQualityUI(): void {
    const q = this.quality
    const tierLabel = q.backend === 'webgpu' ? 'WebGPU 高画质' : q.tier === 'high' ? 'WebGL2 高画质回退' : 'WebGL2 标准画质'
    $id('quality-line').textContent = `${tierLabel} · DPR ${Math.min(window.devicePixelRatio || 1, q.tier === 'high' ? 1.5 : 1).toFixed(2)}`
    $id('backend-badge').textContent = q.backend === 'webgpu' ? 'WEBGPU' : 'WEBGL2'
    $id('backend-badge').dataset.backend = q.backend
    $id('quality-note').textContent = q.reason ? `渲染回退原因：${q.reason}` : q.gpuAdapter ? `GPU：${q.gpuAdapter}` : '质量由真实适配器检测决定'
  }

  private updateQualityLinks(): void {
    const quality = new URLSearchParams(location.search).get('quality')
    const qs = quality ? `&quality=${encodeURIComponent(quality)}` : ''
    for (const id of ['street', 'stairs'] as const) {
      const link = document.getElementById('zone-link-' + id) as HTMLAnchorElement | null
      if (link) {
        link.href = `?zone=${id}${qs}`
        link.classList.toggle('is-active', id === this.zone.id)
      }
    }
    const link = document.getElementById('quality-switch') as HTMLAnchorElement | null
    if (!link) return
    const zoneQ = `zone=${this.zone.id}&`
    if (this.quality.backend === 'webgpu') {
      link.href = `?${zoneQ}quality=standard`
      link.textContent = '切到 WebGL2 标准档（兼容性测试）'
    } else if (this.quality.tier === 'standard') {
      link.href = `?${zoneQ}quality=high`
      link.textContent = '尝试 WebGPU 高画质档'
    } else {
      link.href = `?${zoneQ}quality=high`
      link.textContent = '重试 WebGPU 高画质档'
    }
  }

  private installEvents(): void {
    this.gameRoot.onScreenChange(({ to }) => this.syncInputContext(to))
    this.syncInputContext(this.gameRoot.state)
    window.addEventListener('pagehide', () => this.persistProgress('pagehide'))
    const resize = () => this.engine.resize()
    window.addEventListener('resize', resize)
    this.listeners.push(() => window.removeEventListener('resize', resize))

    const start = $id<HTMLButtonElement>('start-btn')
    start.addEventListener('click', () => void this.begin())
    const fs = $id<HTMLButtonElement>('fullscreen-btn')
    fs.addEventListener('click', () => void this.toggleFullscreen())
    const reset = $id<HTMLButtonElement>('reset-btn')
    reset.addEventListener('click', () => this.resetPlayer())
    const resume = $id('resume-tip')
    resume.addEventListener('click', () => void this.canvas.requestPointerLock?.())
    this.listeners.push(() => {
      // button listeners are attached to persistent DOM children; they die with the page.
    })

    const lock = () => {
      const locked = document.pointerLockElement === this.canvas
      if (locked) {
        if (this.firstInteractiveAt == null) this.firstInteractiveAt = performance.now()
        this.lastPointerLocked = true
        if (this.gameRoot.state === 'paused') this.gameRoot.transition('playing')
      } else {
        this.lastPointerLocked = false
        this.input?.releaseKeys?.()
        if (this.gameRoot.state === 'playing' && this.hasStarted) {
          this.gameRoot.transition('paused')
          this.persistProgress('pointer-unlock')
        }
      }
      document.body.classList.toggle('is-locked', locked)
      this.updateResumeTip()
      this.renderHud()
    }
    document.addEventListener('pointerlockchange', lock)
    document.addEventListener('fullscreenchange', () => this.updateFullscreenButton())
    this.listeners.push(() => document.removeEventListener('pointerlockchange', lock))

    const context = (e: Event) => e.preventDefault()
    this.canvas.addEventListener('contextmenu', context)
  }

  private syncInputContext(screen: GameScreen): void {
    const ctx: InputContextName = screen === 'playing' ? 'gameplay' : screen === 'title' ? 'title' : screen === 'paused' ? 'pause' : screen === 'dialogue' ? 'dialogue' : screen === 'photo' ? 'photo' : 'system'
    this.inputContexts.reset(ctx)
    if (screen !== 'playing') this.input?.releaseKeys?.()
  }

  /** A-stage save skeleton: persist progress at stable points; full restore/migration lands in C. */
  private persistProgress(reason: string): void {
    if (!this.ready || !this.zone || !this.worldDb) return
    const previous = this.saveService.load()
    const state = previous?.state ?? newSaveState(this.worldDb.manifest.contentHash)
    state.worldVersion = this.worldDb.manifest.contentHash
    state.routeId = this.zone.id
    state.s = this.lastS
    state.playtimeSec = Math.round(performance.now() / 1000)
    this.saveService.save(state, reason)
  }

  private onKey(code: string): void {
    if (code === 'KeyF') {
      void this.toggleFullscreen()
    } else if (code === 'KeyR') {
      this.resetPlayer()
    } else if (code === 'Tab') {
      this.hudHidden = !this.hudHidden
      document.body.classList.toggle('hud-hidden', this.hudHidden)
    }
  }

  private async begin(): Promise<void> {
    if (!this.ready) return
    if (this.gameRoot.state === 'title' || this.gameRoot.state === 'paused') this.gameRoot.transition('playing')
    this.hasStarted = true
    if (this.firstInteractiveAt == null) this.firstInteractiveAt = performance.now()
    $id('start-layer').classList.add('is-hidden')
    document.body.classList.add('is-playing')
    this.updateResumeTip()
    await this.canvas.requestPointerLock?.()
  }

  startForTest(): void {
    if (!this.ready) return
    if (this.gameRoot.state === 'title' || this.gameRoot.state === 'paused') this.gameRoot.transition('playing')
    this.hasStarted = true
    if (this.firstInteractiveAt == null) this.firstInteractiveAt = performance.now()
    $id('start-layer').classList.add('is-hidden')
    document.body.classList.add('is-playing')
    // No pointer lock in automated tests; simulate() drives the same fixed tick.
  }

  private async toggleFullscreen(): Promise<void> {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      this.toast('此浏览器拒绝了全屏请求')
    }
  }

  private updateFullscreenButton(): void {
    const b = $id<HTMLButtonElement>('fullscreen-btn')
    b.textContent = document.fullscreenElement ? '退出全屏' : '全屏 F'
  }

  private updateResumeTip(): void {
    const tip = $id('resume-tip')
    const locked = document.pointerLockElement === this.canvas
    if (this.hasStarted && !locked) tip.classList.remove('is-hidden')
    else tip.classList.add('is-hidden')
    document.body.classList.toggle('is-playing-locked', locked)
  }

  private setLoad(phase: string, fraction: number, detail = ''): void {
    $id('load-phase').textContent = phase
    $id('load-bar-inner').style.width = `${Math.max(0, Math.min(1, fraction)) * 100}%`
    $id('load-detail').textContent = detail
    $id('load-percent').textContent = `${Math.round(fraction * 100)}%`
  }

  private hideLoading(): void {
    $id('load-layer').classList.add('is-hidden')
  }

  private showStart(): void {
    $id('load-layer').classList.add('is-hidden')
    $id('start-layer').classList.remove('is-hidden')
    $id('hud-root').classList.remove('is-hidden')
    const readyMs = Math.round(this.readyAt - this.bootAt)
    $id('start-load-note').textContent = `场景已就绪：${readyMs} ms · ${this.zone.stats.glbTriangles.toLocaleString()} 三角面 · ${this.zone.stats.colliderBodies} 个碰撞体`
  }

  private applyZoneCopy(): void {
    const isStairs = this.zone.id === 'stairs'
    const isFull = this.zone.id === 'full'
    if (isFull) {
      $id('hud-eyebrow').textContent = 'TAISHAN YUDAO · FULL ROUTE QA PROBE'
      $id('start-zone-chip').textContent = '全御道 · 0 → 10412.2 m QA 探针'
      $id('start-lead').innerHTML = '泰山御道 · 全路线碰撞探针<br/>66 个 200 m cell · 自动 QA 用；未通过走测前不对外开放。'
      return
    }
    $id('hud-eyebrow').textContent = isStairs ? 'SHIBAPAN · P0 WALK 8252 → 8342' : 'RED GATE STREET · P0 WALK 1654 → 1896'
    $id('start-zone-chip').textContent = isStairs ? '十八盘 · P0 90 m 验证段' : '红门街 · 244.9 m 验证段'
    $id('start-lead').innerHTML = isStairs
      ? '十八盘 · 天梯段 · 第一人称 · 固定 60 Hz 物理<br/>三条弦线地面 + 57 个简化碰撞体：验证台阶爬升、镜头视角与 WebGPU / WebGL2 两条渲染路径。'
      : '关帝庙 → 红门宫古街 · 第一人称 · 固定 60 Hz 物理<br/>这是新 Web 内核的可走验证场：先证明手感、碰撞与加载，再长成一座世界。'
  }

  private showFatal(message: string): void {
    const el = $id('fatal-layer')
    el.classList.remove('is-hidden')
    $id('fatal-message').textContent = message
  }

  private toast(message: string): void {
    const el = $id('toast')
    el.textContent = message
    el.classList.add('is-visible')
    window.setTimeout(() => el.classList.remove('is-visible'), 1800)
  }

  private frame(): void {
    if (!this.ready) return
    const now = performance.now()
    const rawDt = (now - this.lastFrameAt) / 1000
    this.lastFrameAt = now
    const dt = Math.max(0, Math.min(rawDt, 0.25))
    this.frameTimes.push(dt * 1000)
    if (this.frameTimes.length > 900) this.frameTimes.shift()
    this.renderFrames++

    const ticks = this.clock.take(dt)
    for (let i = 0; i < ticks; i++) {
      const intent: MoveIntent = this.started && this.inputContexts.isGameplay() ? this.input.intent() : { ...IDLE_INTENT }
      this.fixedTick(intent, this.input.yaw, this.input.pitch)
    }
    this.updateCameraFromState()
    this.scene.render()

    if (now - this.lastHudAt > 120) {
      this.lastHudAt = now
      this.renderHud()
    }
  }

  private fixedTick(intent: MoveIntent, yaw: number, pitch: number): void {
    if (!this.started) {
      // Idle physics settle is fine; but don't let auto tests/start-gate fall due to zero input.
    }
    // Never step the physics capsule when the cell under its current s is not
    // loaded yet (e.g. right after R teleports back to the spawn cell). Keep
    // pumping the streamer so the cell loads and movement resumes next tick.
    if (this.zone.isCovered && !this.zone.isCovered(this.lastS)) {
      this.zone.tickStreaming?.(this.lastS)
      return
    }
    const snap = this.player.step({ ...intent, yaw })
    this.simTicks++
    const info = this.zone.guide.nearest(snap.x, snap.z, this.lastS)
    this.lastS = info.s
    this.lastLateral = info.lateral
    this.zone.tickStreaming?.(this.lastS)
    if (snap.y < this.zone.lowestAllowedY) {
      this.fallRespawns++
      this.resetPlayer(false)
      return
    }
    this.snapshot = { ...snap, yaw, pitch }
    this.lastAutoYaw = yaw
  }

  private resetPlayer(announce = true): void {
    if (!this.player) return
    this.player.teleport(this.zone.spawn)
    this.input.yaw = this.zone.spawnYaw
    this.input.pitch = -0.02
    this.lastS = this.zone.guide.nearest(this.zone.spawn.x, this.zone.spawn.z).s
    this.lastLateral = 0
    this.snapshot = this.player.snapshot(this.input.yaw, this.input.pitch)
    this.zone.tickStreaming?.(this.lastS)
    this.updateCameraFromState()
    if (announce) this.toast('已回到起点')
  }

  private cameraDir(yaw: number, pitch: number): Vector3 {
    const cp = Math.cos(pitch)
    return new Vector3(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp)
  }

  private updateCameraFromState(): void {
    if (!this.camera) return
    const feet = this.player.feet
    this.camera.position.set(feet.x, feet.y + EYE_HEIGHT, feet.z)
    const dir = this.cameraDir(this.input.yaw, this.input.pitch)
    this.camera.setTarget(this.camera.position.add(dir))
  }

  private setCameraFromState(): void {
    this.updateCameraFromState()
  }

  private resetHudTimer(): void {
    this.lastHudAt = 0
  }

  private renderHud(): void {
    if (!this.ready) return
    const snap = this.snapshot ?? this.player.snapshot(this.input.yaw, this.input.pitch)
    $id('hud-zone').textContent = this.zone.title
    $id('hud-pos').textContent = `${snap.x.toFixed(1)}, ${(snap.y + EYE_HEIGHT).toFixed(1)}, ${snap.z.toFixed(1)}`
    $id('hud-s').textContent = `${this.lastS.toFixed(1)} m / ${this.zone.guide.sMax.toFixed(1)} m`
    $id('hud-lateral').textContent = `${this.lastLateral.toFixed(2)} m`
    $id('hud-speed').textContent = `${snap.speed.toFixed(2)} m/s`
    $id('hud-state').textContent = snap.grounded ? '着地' : '腾空'
    $id('hud-state').dataset.grounded = snap.grounded ? '1' : '0'
    $id('hud-tick').textContent = String(snap.tick)
    $id('hud-respawns').textContent = String(this.fallRespawns)
    const perf = this.perf()
    $id('hud-fps').textContent = `${perf.avgFps.toFixed(0)} fps · p95 ${perf.p95FrameMs.toFixed(1)} ms`
    $id('hud-quality').textContent = `${this.quality.backend.toUpperCase()} · ${this.quality.tier}`
    const stream = this.zone.streamingInfo?.()
    $id('hud-cell').textContent = stream
      ? `${stream.current ?? '—'} · ${stream.loaded.length}/${stream.cells} loaded · ${stream.pending.length} loading`
      : 'single slice'
    // Forward is (sin(yaw), 0, cos(yaw)), so yaw=0 points +Z (south) and
    // yaw=PI points -Z (north). Convert to a clockwise-from-north bearing.
    const yawDeg = (((this.input.yaw * 180) / Math.PI) % 360 + 360) % 360
    const bearing = (180 - yawDeg + 360) % 360
    const idx = Math.round(bearing / 45) % 8
    $id('hud-compass').textContent = `${CARDINALS[idx]} · ${Math.round(bearing)}°`
    $id('hud-hint').textContent = this.hasStarted
      ? (this.input.isLocked() ? 'WASD 走 · Shift 跑 · Space 跳 · 鼠标环视' : '点击画面继续 · Esc 释放鼠标')
      : '点击「开始行走」进入'
  }

  private sortedFrameTimes(): number[] {
    return this.frameTimes.slice().sort((a, b) => a - b)
  }

  private pct(sorted: number[], p: number): number {
    if (!sorted.length) return 0
    return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))]
  }

  perf(): PerfSummary {
    const sorted = this.sortedFrameTimes()
    const elapsedSec = Math.max(0.001, (performance.now() - this.perfStart) / 1000)
    return {
      renderFrames: this.renderFrames,
      simTicks: this.simTicks,
      elapsedSec: +elapsedSec.toFixed(2),
      avgFps: +(this.renderFrames / elapsedSec).toFixed(2),
      p50FrameMs: +this.pct(sorted, 0.5).toFixed(2),
      p95FrameMs: +this.pct(sorted, 0.95).toFixed(2),
      p99FrameMs: +this.pct(sorted, 0.99).toFixed(2),
      droppedTicks: this.clock.droppedTicks,
      maxFrameMs: +(sorted[sorted.length - 1] ?? 0).toFixed(2),
    }
  }

  state(): WorldState {
    const s = this.snapshot ?? this.player?.snapshot(this.input?.yaw ?? Math.PI, 0)
    return {
      zone: this.zone?.id ?? 'unknown',
      ready: this.ready,
      started: this.started,
      locked: document.pointerLockElement === this.canvas,
      x: s?.x ?? 0,
      y: s?.y ?? 0,
      z: s?.z ?? 0,
      s: this.lastS,
      lateral: this.lastLateral,
      speed: s?.speed ?? 0,
      grounded: s?.grounded ?? false,
      yaw: s?.yaw ?? 0,
      pitch: s?.pitch ?? 0,
      tick: s?.tick ?? 0,
      fallRespawns: this.fallRespawns,
      quality: this.quality,
      stats: this.zone?.stats,
      timeToReadyMs: this.readyAt ? +(this.readyAt - this.bootAt).toFixed(1) : 0,
      timeToFirstInteractiveMs: this.firstInteractiveAt != null ? +(this.firstInteractiveAt - this.bootAt).toFixed(1) : null,
      routeMaxS: this.zone?.guide.sMax ?? 0,
      streaming: this.zone?.streamingInfo?.() ?? null,
      screen: this.gameRoot.state,
      inputContext: this.inputContexts.current,
    }
  }

  /** Deterministic autopilot on fixed 60 Hz ticks; does not render between ticks. */
  async simulate(seconds: number, opts: { run?: boolean; stopAt?: number; lookAhead?: number } = {}): Promise<SimResult> {
    const guide = this.zone.guide
    const startS = guide.nearest(this.player.feet.x, this.player.feet.z, this.lastS).s
    const maxTicks = Math.max(1, Math.floor(seconds * 60))
    const lookAhead = opts.lookAhead ?? 4
    const stopAt = Math.min(guide.sMax - 0.1, opts.stopAt ?? guide.sMax - 1)
    const trace: SimResult['trace'] = []
    let minY = Infinity
    let maxY = -Infinity
    let groundedTicks = 0
    let ungroundedTicks = 0
    let simulatedTicks = 0
    let last = startS
    let lastProgressS = startS
    let lastProgressTick = 0
    let stuckAtS: number | null = null
    const respawnsBefore = this.fallRespawns
    await this.zone.ensureCoverage?.(startS)
    for (let i = 0; i < maxTicks; i++) {
      const feet = this.player.feet
      const near = guide.nearest(feet.x, feet.z, last)
      last = near.s
      await this.zone.ensureCoverage?.(last)
      const ahead = guide.atS(Math.min(guide.sMax, near.s + lookAhead))
      const targetYaw = Math.atan2(ahead.x - feet.x, ahead.z - feet.z)
      // Positive lateral means right of the trail: add a small left turn to
      // stay in the centre of the street instead of cutting the hairpin corners.
      const steerCorrection = Math.max(-0.32, Math.min(0.32, near.lateral * 0.24))
      const autoYaw = targetYaw + steerCorrection
      const snap = this.player.step({ forward: 1, strafe: 0, run: !!opts.run, jump: false, yaw: autoYaw })
      simulatedTicks++
      this.simTicks++
      const now = guide.nearest(snap.x, snap.z, last)
      last = now.s
      this.lastS = now.s
      this.lastLateral = now.lateral
      this.lastAutoYaw = autoYaw
      this.snapshot = { ...snap, yaw: autoYaw, pitch: 0.0 }
      minY = Math.min(minY, snap.y)
      maxY = Math.max(maxY, snap.y)
      if (now.s > lastProgressS + 0.2) { lastProgressS = now.s; lastProgressTick = simulatedTicks }
      else if (simulatedTicks - lastProgressTick > 300) { stuckAtS = +now.s.toFixed(2); break }
      if (snap.grounded) groundedTicks++
      else ungroundedTicks++
      if (i % 60 === 59) trace.push({ t: +(i + 1) / 60, s: +now.s.toFixed(2), y: +snap.y.toFixed(2), lateral: +now.lateral.toFixed(2), grounded: snap.grounded, speed: +snap.speed.toFixed(2) })
      if (snap.y < this.zone.lowestAllowedY) {
        this.fallRespawns++
        break
      }
      if (now.s >= stopAt) break
    }
    this.input.yaw = this.lastAutoYaw
    this.input.pitch = 0
    this.updateCameraFromState()
    this.renderHud()
    const endS = guide.nearest(this.player.feet.x, this.player.feet.z, this.lastS).s
    const reachedStopAt = endS >= stopAt - 0.15
    const noFall = this.fallRespawns === respawnsBefore
    const moved = endS > startS + 0.5
    return {
      ok: noFall && moved && (opts.stopAt == null || reachedStopAt),
      reachedStopAt,
      startS: +startS.toFixed(2),
      endS: +endS.toFixed(2),
      requestedSeconds: seconds,
      simulatedTicks,
      minY: +minY.toFixed(2),
      maxY: +maxY.toFixed(2),
      groundedTicks,
      ungroundedTicks,
      fallRespawns: this.fallRespawns,
      trace,
      stuck: stuckAtS !== null,
      stuckAtS,
    }
  }

  teleportAtS(s: number): WorldState {
    const p = this.zone.guide.atS(s)
    this.player.teleport(new Vector3(p.x, p.y + 0.08, p.z))
    this.input.yaw = Math.atan2(p.tx, p.tz)
    this.input.pitch = -0.02
    this.lastS = this.zone.guide.nearest(p.x, p.z).s
    this.lastLateral = 0
    this.snapshot = this.player.snapshot(this.input.yaw, this.input.pitch)
    this.updateCameraFromState()
    this.renderHud()
    return this.state()
  }

  setView(yaw: number, pitch = 0): void {
    this.input.yaw = yaw
    this.input.pitch = Math.max(-1.35, Math.min(1.35, pitch))
    this.snapshot = { ...this.snapshot, yaw: this.input.yaw, pitch: this.input.pitch }
    this.updateCameraFromState()
  }

  reset(): void {
    this.resetPlayer()
  }

  qualityReport(): QualityReport {
    return this.quality
  }

  loadStats(): LoadStats {
    return this.zone.stats
  }

  installApi(): void {
    window.__openworld = {
      state: () => this.state(),
      simulate: (seconds, opts) => this.simulate(seconds, opts),
      teleportAtS: (s) => this.teleportAtS(s),
      setView: (yaw, pitch) => this.setView(yaw, pitch),
      reset: () => this.reset(),
      perf: () => this.perf(),
      quality: () => this.qualityReport(),
      loadStats: () => this.loadStats(),
      errors: () => this.errors.slice(),
      startForTest: () => this.startForTest(),
    }
  }
}

function formatMB(bytes: number): string {
  return `${(bytes / 1048576).toFixed(1)} MB`
}
