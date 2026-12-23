import { Engine } from '@babylonjs/core/Engines/engine.js'
import { Scene } from '@babylonjs/core/scene.js'
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js'

export type QualityRequest = 'auto' | 'high' | 'standard'
export type QualityTier = 'high' | 'standard'
export type RenderBackend = 'webgpu' | 'webgl2'

export interface QualityReport {
  requested: QualityRequest
  tier: QualityTier
  backend: RenderBackend
  reason?: string
  devicePixelRatio: number
  /** Tier-capped base pixel ratio before the user's renderScale (min(devicePixelRatio, tier cap)). */
  basePixelRatio: number
  /** Panorama settings render-scale multiplier (0.5–1.5), clamped. */
  renderScale: number
  /** Effective pixel ratio actually applied = basePixelRatio × renderScale. */
  effectivePixelRatio: number
  hardwareScaling: number
  userAgent: string
  gpuAdapter?: string
}

export const RENDER_SCALE_MIN = 0.5
export const RENDER_SCALE_MAX = 1.5

export interface RenderScaleState {
  renderScale: number
  basePixelRatio: number
  effectivePixelRatio: number
  hardwareScaling: number
}

export function clampRenderScale(renderScale: unknown): number {
  const n = Number(renderScale)
  if (!Number.isFinite(n) || n <= 0) return 1
  return Math.max(RENDER_SCALE_MIN, Math.min(RENDER_SCALE_MAX, n))
}

/** Tier DPR cap: high may use up to 1.5× DPR, standard caps at 1×. */
export function tierMaxDpr(tier: QualityTier): number { return tier === 'high' ? 1.5 : 1 }

export function computeBaseDpr(tier: QualityTier, devicePixelRatio: number): number {
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1
  return Math.min(dpr, tierMaxDpr(tier))
}

/** Pure render-scale arithmetic shared by createRenderer and the live settings update path. */
export function renderScaleState(tier: QualityTier, devicePixelRatio: number, renderScale: number): RenderScaleState {
  const scale = clampRenderScale(renderScale)
  const basePixelRatio = computeBaseDpr(tier, devicePixelRatio)
  const effectivePixelRatio = basePixelRatio * scale
  return { renderScale: scale, basePixelRatio, effectivePixelRatio, hardwareScaling: 1 / effectivePixelRatio }
}

export type RenderScaleTarget = Pick<AbstractEngine, 'setHardwareScalingLevel' | 'resize'>

/** Apply the panorama render scale immediately: set hardware scaling then resize the target. */
export function applyRenderScale(target: RenderScaleTarget, tier: QualityTier, devicePixelRatio: number, renderScale: number): RenderScaleState {
  const state = renderScaleState(tier, devicePixelRatio, renderScale)
  target.setHardwareScalingLevel(state.hardwareScaling)
  target.resize()
  return state
}

interface AdapterLike {
  info?: { vendor?: string; architecture?: string; device?: string; description?: string }
  requestAdapterInfo?: () => Promise<{ vendor?: string; architecture?: string; description?: string }>
}

export function readQualityRequest(): QualityRequest {
  const raw = new URLSearchParams(location.search).get('quality')
  return raw === 'high' || raw === 'standard' ? raw : 'auto'
}

function canUseWebGPU(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator && !!navigator.gpu
}

/** Probe WebGPU and try to get a real adapter (not just API presence). */
export async function probeWebGPU(): Promise<{ ok: boolean; adapterName?: string; reason?: string }> {
  if (!canUseWebGPU()) return { ok: false, reason: 'navigator.gpu is unavailable' }
  try {
    const adapter = (await (navigator.gpu as unknown as { requestAdapter: () => Promise<AdapterLike | null> }).requestAdapter()) as AdapterLike | null
    if (!adapter) return { ok: false, reason: 'no WebGPU adapter' }
    let info = adapter.info
    if (!info && adapter.requestAdapterInfo) info = await adapter.requestAdapterInfo()
    const name = [info?.vendor, info?.architecture, info?.device, info?.description].filter(Boolean).join(' ')
    return { ok: true, adapterName: name || undefined }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) }
  }
}

/**
 * Create a renderer. High tries real WebGPU first and falls back to WebGL2;
 * standard always uses WebGL2 with reduced pixel cost. No rendering feature is
 * allowed to depend on an API the fallback does not provide.
 */
export async function createRenderer(canvas: HTMLCanvasElement, requested: QualityRequest, renderScale = 1): Promise<{ engine: AbstractEngine; scene: Scene; quality: QualityReport }> {
  const wantHigh = requested !== 'standard'
  let engine: AbstractEngine | null = null
  let backend: RenderBackend = 'webgl2'
  let tier: QualityTier = 'standard'
  let reason: string | undefined
  let gpuAdapter: string | undefined

  if (wantHigh) {
    const probe = await probeWebGPU()
    if (probe.ok) {
      try {
        const { WebGPUEngine } = await import('@babylonjs/core/Engines/webgpuEngine.js')
        const webgpu = new WebGPUEngine(canvas, { antialias: true, adaptToDeviceRatio: true, stencil: true })
        await webgpu.initAsync()
        engine = webgpu
        backend = 'webgpu'
        tier = 'high'
        gpuAdapter = probe.adapterName
      } catch (error) {
        reason = `WebGPU engine init failed: ${error instanceof Error ? error.message : String(error)}`
      }
    } else {
      reason = probe.reason
    }
  }

  if (!engine) {
    engine = new Engine(canvas, wantHigh, {
      adaptToDeviceRatio: true,
      preserveDrawingBuffer: true,
      stencil: true,
      powerPreference: 'high-performance',
    })
    backend = 'webgl2'
    tier = wantHigh ? 'high' : 'standard'
  }

  const rawDpr = window.devicePixelRatio || 1
  const scaled = applyRenderScale(engine, tier, rawDpr, renderScale)

  const scene = new Scene(engine)
  scene.useRightHandedSystem = true
  scene.skipPointerMovePicking = true

  const quality: QualityReport = {
    requested,
    tier,
    backend,
    reason,
    devicePixelRatio: rawDpr,
    basePixelRatio: scaled.basePixelRatio,
    renderScale: scaled.renderScale,
    effectivePixelRatio: scaled.effectivePixelRatio,
    hardwareScaling: scaled.hardwareScaling,
    userAgent: navigator.userAgent,
    gpuAdapter,
  }
  return { engine, scene, quality }
}
