import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { terrainFrame } from '../geo'
import { createGrandStage, type GrandStage } from '../grand/stage'
import type { TerrainBlendRule } from '../grand/terrain'
import { loadUnifiedWorldAssets } from '../unified/worldAssets'
import type { HikeClearanceHint } from './terrainClearance'
import type { TerrainCorners } from '../useV2Data'
import type { TerrainData, WorldData } from '../types'
import type { CenterlineRuntime, TourStop } from '../tour/types'
import { hikeEyeHeight } from './terrainClearance'

export type HikeViewMode = 'eye' | 'aerial'

/** Demo hike pace along the 10.4 km centerline (Shift = x3 run). */
export const HIKE_BASE_SPEED = 24
export const HIKE_RUN_MULT = 3
export const HIKE_TURN_RATE = 1.35
export const HIKE_DEFAULT_ZOOM = 170
export const HIKE_ZOOM_MIN = 70
export const HIKE_ZOOM_MAX = 900

export interface HikeTrailLine {
  /** M9 warp: trail.json centerlineWorld (873 points, index-aligned with centerline.cumulative). */
  points: number[][]
  cumulative: number[]
}

/** M10: station-local walk route (world xz) used inside the centerline window dIn..dOut. */
export interface HikeRoute {
  label?: string
  dIn: number
  dOut: number
  points: number[][]
}
export type HikeRouteMap = Record<string, HikeRoute>

export interface HikeWorldProps {
  world: WorldData
  terrain: TerrainData
  terrainCorners: TerrainCorners | null
  centerline: CenterlineRuntime
  /** Smoothed trail line for xz (falls back to centerline points when absent). */
  trail?: HikeTrailLine | null
  /** Raw terrain-anchors hints for eye clearance (not the clamped worldAssets copy). */
  clearanceAnchors?: HikeClearanceHint[]
  /** M10: blend rule from terrain-anchors-hike.json top-level blendRule ('nearest' | 'mean'). */
  clearanceBlendRule?: TerrainBlendRule
  /** M10 station-local routes: inside dIn..dOut follow the attraction's own gate/courtyard axis. */
  hikeRoutes?: HikeRouteMap | null
  stops: TourStop[]
  initialDistance: number
  /** Stop-list / slider jump request (bump seq). */
  seekDistance: { value: number; seq: number } | null
  viewMode: HikeViewMode
  runLock: boolean
  keysRef: { current: Set<string> }
  yawRef: { current: number }
  pitchRef: { current: number }
  zoomRef: { current: number }
  /** M11 settings: base eye FOV (deg) and walking head-bob toggle. */
  fov?: number
  headBob?: boolean
  onDistance: (distance: number) => void
  onReady?: () => void
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t)
}

/**
 * The M9 hike world: one WebGL scene on the unified mountain (same satellite terrain,
 * 23 LOD1, near LOD0, trail, all 26 stations). W/S move along the centerline with the
 * camera at eye height above the blended terrain; V blends to a high aerial view.
 */
export function HikeWorld({
  world,
  terrain,
  terrainCorners,
  centerline,
  trail = null,
  clearanceAnchors = [],
  clearanceBlendRule = 'mean',
  hikeRoutes = null,
  stops,
  initialDistance,
  seekDistance,
  viewMode,
  runLock,
  keysRef,
  yawRef,
  pitchRef,
  zoomRef,
  fov = 68,
  headBob = true,
  onDistance,
  onReady,
}: HikeWorldProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const liveRef = useRef({ viewMode, runLock, fov, headBob })
  liveRef.current = { viewMode, runLock, fov, headBob }
  const cbRef = useRef({ onDistance, onReady })
  cbRef.current = { onDistance, onReady }
  const distanceRef = useRef(initialDistance)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!seekDistance) return
    distanceRef.current = clamp(seekDistance.value, 0, centerline.totalM)
  }, [seekDistance, centerline.totalM])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let disposed = false
    let raf = 0
    let cleanup: () => void = () => undefined

    try {
      const width = Math.max(1, host.clientWidth)
      const height = Math.max(1, host.clientHeight)
      const frame = terrainFrame(world)
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance', logarithmicDepthBuffer: true })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
      renderer.setSize(width, height, false)
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1
      renderer.setClearColor(0x08131a, 1)
      renderer.domElement.style.width = '100%'
      renderer.domElement.style.height = '100%'
      renderer.domElement.style.display = 'block'
      renderer.domElement.setAttribute('aria-label', '泰山红门御道键盘徒步三维视图')
      host.appendChild(renderer.domElement)

      const camera = new THREE.PerspectiveCamera(68, width / height, 0.1, 160000)
      camera.position.set(frame.centerX, 600, frame.centerZ + 500)
      const stageRef = { current: null as GrandStage | null }

      // M9 warp: the trail / terrain use a smoothed centerline (max 9.1 m off the OSM line);
      // walk on that line at eye level so stairs and portals stay aligned.
      const sampleAt = (d: number): { x: number; y: number; z: number } => {
        if (!trail || trail.points.length < 2 || trail.cumulative.length !== trail.points.length) return centerline.sample(d)
        const total = centerline.totalM
        const dist = Math.min(total, Math.max(0, d))
        let lo = 0
        let hi = trail.cumulative.length - 2
        let best = 0
        while (lo <= hi) {
          const mid = (lo + hi) >> 1
          if (trail.cumulative[mid] <= dist) {
            best = mid
            lo = mid + 1
          } else hi = mid - 1
        }
        const i = Math.max(0, Math.min(trail.cumulative.length - 2, best))
        const span = trail.cumulative[i + 1] - trail.cumulative[i]
        const f = span > 0 ? Math.min(1, Math.max(0, (dist - trail.cumulative[i]) / span)) : 0
        const a = trail.points[i]
        const b = trail.points[i + 1]
        return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, z: a[2] + (b[2] - a[2]) * f }
      }

      // M10 station-local routes (world xz): inside a route window follow the site's own
      // gate/courtyard axis, then rejoin the (smoothed) centerline. Elevation stays centerline.sample(d).y.
      type RouteTable = { dIn: number; dOut: number; cum: number[]; total: number; points: number[][] }
      const routeTables: RouteTable[] = []
      if (hikeRoutes) {
        for (const route of Object.values(hikeRoutes)) {
          if (!route || !Array.isArray(route.points) || route.points.length < 2) continue
          if (!(route.dOut > route.dIn)) continue
          const pts = route.points.map((p) => [Number(p[0]), Number(p[1])])
          const cum = [0]
          for (let k = 1; k < pts.length; k += 1) {
            cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]))
          }
          routeTables.push({ dIn: route.dIn, dOut: route.dOut, cum, total: cum[cum.length - 1], points: pts })
        }
      }
      const sampleAtWorld = (d: number): { x: number; y: number; z: number } => {
        for (const route of routeTables) {
          if (d >= route.dIn && d < route.dOut && route.total > 0.001) {
            const p = Math.min(1, Math.max(0, (d - route.dIn) / (route.dOut - route.dIn)))
            const target = p * route.total
            let lo = 0
            let hi = route.cum.length - 2
            let best = 0
            while (lo <= hi) {
              const mid = (lo + hi) >> 1
              if (route.cum[mid] <= target) {
                best = mid
                lo = mid + 1
              } else hi = mid - 1
            }
            const i = Math.max(0, Math.min(route.points.length - 2, best))
            const span = route.cum[i + 1] - route.cum[i]
            const f = span > 0 ? (target - route.cum[i]) / span : 0
            const a = route.points[i]
            const b = route.points[i + 1]
            return { x: a[0] + (b[0] - a[0]) * f, y: centerline.sample(d).y, z: a[1] + (b[1] - a[1]) * f }
          }
        }
        return sampleAt(d)
      }

      const size = { w: width, h: height }
      const resize = () => {
        const w = Math.max(1, host.clientWidth)
        const h = Math.max(1, host.clientHeight)
        if (w === size.w && h === size.h) return
        size.w = w
        size.h = h
        renderer.setSize(w, h, false)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
        stageRef.current?.setViewport(w, h)
      }
      const resizeObserver = new ResizeObserver(resize)
      resizeObserver.observe(host)

      const eyePos = new THREE.Vector3()
      const eyeTarget = new THREE.Vector3()
      const aPos = new THREE.Vector3()
      const aTarget = new THREE.Vector3()
      const camPos = new THREE.Vector3()
      const camTarget = new THREE.Vector3()

      let stage: GrandStage | null = null
      let last = performance.now()
      let lastUi = 0
      let lastData = 0
      let blend = 0
      const anchors: HikeClearanceHint[] = clearanceAnchors

      const animate = (now: number) => {
        if (disposed) return
        raf = requestAnimationFrame(animate)
        const stageNow = stageRef.current
        if (!stageNow) {
          last = now
          return
        }
        const dt = Math.min(0.06, Math.max(0.001, (now - last) / 1000))
        last = now

        const keys = keysRef.current
        const run = keys.has('ShiftLeft') || keys.has('ShiftRight') || liveRef.current.runLock
        let dir = 0
        if (keys.has('KeyW') || keys.has('ArrowUp')) dir += 1
        if (keys.has('KeyS') || keys.has('ArrowDown')) dir -= 1
        if (dir !== 0) {
          const speed = HIKE_BASE_SPEED * (run ? HIKE_RUN_MULT : 1)
          distanceRef.current = clamp(distanceRef.current + dir * speed * dt, 0, centerline.totalM)
        }
        let turn = 0
        if (keys.has('KeyA') || keys.has('ArrowLeft')) turn += 1
        if (keys.has('KeyD') || keys.has('ArrowRight')) turn -= 1
        if (turn !== 0) yawRef.current += turn * HIKE_TURN_RATE * dt

        const d = distanceRef.current
        const cur = sampleAtWorld(d)
        const aheadSample = sampleAtWorld(Math.min(centerline.totalM, d + 14))
        let fx = aheadSample.x - cur.x
        let fz = aheadSample.z - cur.z
        const fl = Math.hypot(fx, fz)
        if (fl < 1e-4) {
          fx = 0
          fz = -1
        } else {
          fx /= fl
          fz /= fl
        }
        const cy = Math.cos(yawRef.current)
        const sy = Math.sin(yawRef.current)
        // Rotate the path tangent around +Y by the look yaw (A/← = left, D/→ = right).
        const rfx = fx * cy + fz * sy
        const rfz = -fx * sy + fz * cy

        const eyeY = hikeEyeHeight(terrain, world, terrainCorners, anchors, cur.x, cur.y, cur.z)
        // M11 settings: optional light walking head-bob (off in aerial; phase follows distance so it is deterministic).
        const bob = liveRef.current.headBob && dir !== 0 ? Math.sin(d * (run ? 2.9 : 2.1)) * (run ? 0.055 : 0.032) : 0
        eyePos.set(cur.x, eyeY + bob, cur.z)
        const pitch = clamp(pitchRef.current, -0.85, 0.95)
        const cosP = Math.cos(pitch)
        eyeTarget.set(eyePos.x + rfx * cosP * 100, eyePos.y + Math.sin(pitch) * 100, eyePos.z + rfz * cosP * 100)

        const alt = clamp(zoomRef.current, HIKE_ZOOM_MIN, HIKE_ZOOM_MAX)
        aPos.set(cur.x - rfx * alt * 0.52, cur.y + alt, cur.z - rfz * alt * 0.52)
        aTarget.set(cur.x + rfx * 330, cur.y + 26, cur.z + rfz * 330)

        const targetBlend = liveRef.current.viewMode === 'aerial' ? 1 : 0
        blend += (targetBlend - blend) * (1 - Math.exp(-dt * 5.5))
        if (Math.abs(targetBlend - blend) < 0.0005) blend = targetBlend
        const e = smooth(blend)

        camPos.lerpVectors(eyePos, aPos, e)
        camTarget.lerpVectors(eyeTarget, aTarget, e)
        camera.position.copy(camPos)
        camera.lookAt(camTarget)
        const baseFov = liveRef.current.fov
        const camFov = baseFov + (50 - baseFov) * e
        if (Math.abs(camera.fov - camFov) > 0.01) {
          camera.fov = camFov
          camera.updateProjectionMatrix()
        }

        // Force the closest station's cleaned LOD0 while within ~180 m (and the layer's
        // own 320 m radius auto LOD0 handles neighbouring sites).
        let nearId: string | null = null
        let nearGap = Infinity
        for (const stop of stops) {
          const gap = Math.abs(stop.distM - d)
          if (gap < nearGap) {
            nearGap = gap
            nearId = stop.id
          }
        }
        if (nearGap > 180) nearId = null
        stageNow.update(dt, camera, nearId, null)
        renderer.render(stageNow.scene, camera)

        if (now - lastUi > 90) {
          lastUi = now
          cbRef.current.onDistance(d)
        }
        if (now - lastData > 120) {
          lastData = now
          const stats = stageNow.stations.stats()
          const lod0 = stats.lod0Ids ?? stats.loadedIds ?? []
          host.dataset.hikeReady = '1'
          host.dataset.hikeDistance = d.toFixed(1)
          host.dataset.hikeView = liveRef.current.viewMode
          host.dataset.hikeYaw = yawRef.current.toFixed(3)
          host.dataset.hikePitch = pitchRef.current.toFixed(3)
          host.dataset.hikeZoom = zoomRef.current.toFixed(0)
          host.dataset.hikeFov = camera.fov.toFixed(1)
          host.dataset.hikeBob = liveRef.current.headBob ? '1' : '0'
          host.dataset.hikeLod0 = lod0.join(',')
          host.dataset.grandUnified = stageNow.unified ? '1' : '0'
          host.dataset.grandTrail = stageNow.trailReady ? 'ready' : 'none'
          host.dataset.grandLod1 = (stats.lod1Loaded ?? 0) + '/' + (stats.lod1Total ?? 0)
        }
      }

      cleanup = () => {
        disposed = true
        if (raf) cancelAnimationFrame(raf)
        resizeObserver.disconnect()
        stageRef.current = null
        stage?.dispose()
        renderer.dispose()
        renderer.forceContextLoss()
        if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement)
      }

      void (async () => {
        try {
          const unified = await loadUnifiedWorldAssets()
          if (disposed) return
          // Hike uses the narrow r3/r10 corridor variant (terrain-anchors-hike + trail-hike) so the
          // first-person eye is not buried by the broad r20 tour corridor (and vice versa).
          const hikeUnified = unified
            ? {
                ...unified,
                terrainAnchors: clearanceAnchors.map((h, i) => ({
                  id: `hike-${i}`,
                  x: h.x,
                  z: h.z,
                  baseElevationM: h.baseElevationM,
                  demAtAnchorM: null,
                  radiusHintM: h.radiusHintM,
                })),
                trailPath: 'v2/world/trail-hike.glb',
                blendRule: clearanceBlendRule,
              }
            : null
          const created = await createGrandStage({
            renderer,
            world,
            terrain,
            terrainCorners,
            anchors: unified ? unified.anchors : [],
            routeLine: null,
            mood: 'day',
            detailRadius: 0,
            showCity: false,
            unified: hikeUnified,
            lod0Radius: 320,
            maxLod0: 2,
          })
          if (disposed) {
            created.dispose()
            return
          }
          stage = created
          stageRef.current = created
          created.setViewport(size.w, size.h)
          host.dataset.grandUnified = created.unified ? '1' : '0'
          host.dataset.grandTrail = created.trailReady ? 'ready' : 'none'
          host.dataset.grandLod1 = '0/' + (created.stations.stats().lod1Total ?? 0)
          last = performance.now()
          raf = requestAnimationFrame(animate)
          setLoading(false)
          setError(null)
          cbRef.current.onReady?.()
        } catch (err) {
          if (!disposed) setError(err instanceof Error ? err.message : String(err))
          setLoading(false)
        }
      })()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setLoading(false)
      disposed = true
    }

    return () => {
      disposed = true
      cleanup()
    }
  }, [world, terrain, terrainCorners, centerline, trail, clearanceAnchors, clearanceBlendRule, hikeRoutes, stops, keysRef, yawRef, pitchRef, zoomRef])

  return (
    <div className="hike-canvas" ref={hostRef}>
      {loading && !error && (
        <div className="hike-canvas__loading" role="status">
          <span className="v2-pview__spinner" aria-hidden="true" />
          <p>正在铺开泰山与红门御道…</p>
        </div>
      )}
      {error && (
        <div className="hike-canvas__error" role="alert">
          <strong>徒步山世界三维视图未能启动</strong>
          <p>{error}</p>
        </div>
      )}
    </div>
  )
}
 
