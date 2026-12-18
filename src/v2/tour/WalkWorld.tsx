import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { Line2 } from 'three/addons/lines/Line2.js'
import { LineGeometry } from 'three/addons/lines/LineGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { terrainFrame } from '../geo'
import { sampleGrandTerrainHeight } from '../grand/terrain'
import { buildGrandAnchors, grandSitesFromSeed, grandSitesFromStops } from '../grand/anchors'
import { createGrandStage, type GrandStage } from '../grand/stage'
import type { GrandMood } from '../grand/types'
import type { TerrainCorners } from '../useV2Data'
import type { TerrainData, WorldData } from '../types'
import type { CenterlineRuntime, TourStop } from './types'

export interface WalkWorldProps {
  world: WorldData
  terrain: TerrainData
  terrainCorners: TerrainCorners | null
  centerline: CenterlineRuntime
  stops: TourStop[]
  /** Current centerline distance in metres. */
  distance: number
  /** All three non-stop beats share this 1:1 world camera. */
  mode: 'intro' | 'walk' | 'outro'
  /** 0..1 progress inside the intro / outro beat, used for the establishing drift. */
  beatProgress: number
  active: boolean
  /** Optional mood override; default: intro=dawn, walk=day, outro=dusk. */
  mood?: GrandMood
}

/** A ribbon that follows the centerline surface so the trail reads from eye height. */
function buildRibbon(centerline: CenterlineRuntime, width: number, lift: number): THREE.BufferGeometry {
  const { points } = centerline
  const count = points.length
  const positions = new Float32Array(count * 2 * 3)
  const indices: number[] = []
  for (let i = 0; i < count; i++) {
    const prev = points[Math.max(0, i - 1)]
    const next = points[Math.min(count - 1, i + 1)]
    let dx = next[0] - prev[0]
    let dz = next[2] - prev[2]
    const len = Math.hypot(dx, dz)
    if (len < 1e-6) {
      dx = 1
      dz = 0
    } else {
      dx /= len
      dz /= len
    }
    const nx = -dz
    const nz = dx
    // cameraY = smoothed ground + 1.65 + 0.55; peel the eye and margin back off.
    const ground = centerline.cameraY[i] - centerline.eyeHeightM - 0.55
    const y = Math.max(points[i][1] - 0.4, ground) + lift
    const half = width / 2
    positions[i * 6] = points[i][0] + nx * half
    positions[i * 6 + 1] = y
    positions[i * 6 + 2] = points[i][2] + nz * half
    positions[i * 6 + 3] = points[i][0] - nx * half
    positions[i * 6 + 4] = y
    positions[i * 6 + 5] = points[i][2] - nz * half
    if (i < count - 1) {
      const a = i * 2
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  return geometry
}

function moodForMode(mode: WalkWorldProps['mode']): GrandMood {
  return mode === 'intro' ? 'dawn' : mode === 'outro' ? 'dusk' : 'day'
}

/** Per-chapter aerial chase framing (metres relative to the centerline): back, up, look-ahead, fov, look lift. */
interface WalkCamProfile {
  back: number
  up: number
  ahead: number
  fov: number
  lift: number
}

const WALK_CAM: Record<string, WalkCamProfile> = {
  shanlu: { back: 110, up: 70, ahead: 850, fov: 44, lift: 20 },
  hongmen: { back: 90, up: 130, ahead: 700, fov: 44, lift: 20 },
  zhongtian: { back: 70, up: 190, ahead: 560, fov: 46, lift: 22 },
  daiding: { back: 50, up: 210, ahead: 420, fov: 46, lift: 36 },
}


/**
 * The 1:1 satellite mountain world for the walking beats. Shares the grand hero stage:
 * satellite-draped DEM, sky/moods/fog, Tai'an city massing + lights, 26 station beacons and
 * a lazy detailed GLB for the station being approached. The camera hugs the centerline; the
 * props contract stays identical to the previous contour world.
 */
export function WalkWorld({
  world,
  terrain,
  terrainCorners,
  centerline,
  stops,
  distance,
  mode,
  beatProgress,
  active,
  mood,
}: WalkWorldProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const liveRef = useRef({ distance, mode, beatProgress, active })
  liveRef.current = { distance, mode, beatProgress, active }
  const stageRef = useRef<GrandStage | null>(null)
  const moodRef = useRef<GrandMood>(mood ?? moodForMode(mode))
  moodRef.current = mood ?? moodForMode(mode)
  const [error, setError] = useState<string | null>(null)

  // Seed anchors (seed local x/z, terrain-adjusted y) are shared with GrandWorld; fall back to stop coords if a stop is not in the seed.
  const anchors = useMemo(() => {
    const seed = grandSitesFromSeed()
    const known = new Set(seed.map((site) => site.id))
    const sites = stops.some((stop) => !known.has(stop.id)) ? grandSitesFromStops(stops, centerline) : seed
    return buildGrandAnchors(sites, terrain, world, terrainCorners)
  }, [terrain, world, terrainCorners, stops, centerline])
  const anchorsRef = useRef(anchors)
  anchorsRef.current = anchors

  useEffect(() => {
    stageRef.current?.setMood(mood ?? moodForMode(mode))
  }, [mode, mood])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let disposed = false
    let raf = 0
    let cleanup: () => void = () => undefined

    const fail = (message: string) => {
      if (!disposed) setError(message)
    }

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
      renderer.domElement.setAttribute('aria-label', '红门御道 1:1 卫星实景泰山行走视图')
      host.appendChild(renderer.domElement)

      const camera = new THREE.PerspectiveCamera(62, width / height, 0.5, 160000)
      camera.position.set(frame.centerX + 3600, 5400, frame.centerZ + 10600)

      // Trail ribbon: wide glow underlay + crisp gold path, following the centerline surface.
      const glowRibbonGeometry = buildRibbon(centerline, 9, 0.55)
      const ribbonGeometry = buildRibbon(centerline, 2.4, 0.75)
      const glowRibbonMaterial = new THREE.MeshBasicMaterial({
        color: 0xf0c37a,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
      const ribbonMaterial = new THREE.MeshBasicMaterial({
        color: 0xffe2a6,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        toneMapped: false,
      })
      const glowRibbon = new THREE.Mesh(glowRibbonGeometry, glowRibbonMaterial)
      glowRibbon.renderOrder = 2
      const ribbon = new THREE.Mesh(ribbonGeometry, ribbonMaterial)
      ribbon.renderOrder = 3

      // Overview route line, shown for the intro and outro establishing shots.
      const linePositions: number[] = []
      for (let i = 0; i < centerline.points.length; i++) {
        linePositions.push(centerline.points[i][0], centerline.cameraY[i] + 1.5, centerline.points[i][2])
      }
      const lineGeometry = new LineGeometry()
      lineGeometry.setPositions(linePositions)
      const lineGlowMaterial = new LineMaterial({ color: 0xf0c37a, linewidth: 9, transparent: true, opacity: 0.22, depthWrite: false })
      const lineMainMaterial = new LineMaterial({ color: 0xffe3ab, linewidth: 2.6, transparent: true, opacity: 0.96 })
      lineGlowMaterial.resolution.set(width, height)
      lineMainMaterial.resolution.set(width, height)
      const lineGroup = new THREE.Group()
      lineGroup.add(new Line2(lineGeometry, lineGlowMaterial))
      lineGroup.add(new Line2(lineGeometry, lineMainMaterial))
      lineGroup.visible = false

      const size = { w: width, h: height }
      let resizeObserver: ResizeObserver | null = null
      const resize = () => {
        const w = Math.max(1, host.clientWidth)
        const h = Math.max(1, host.clientHeight)
        if (w === size.w && h === size.h) return
        size.w = w
        size.h = h
        renderer.setSize(w, h, false)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
        lineGlowMaterial.resolution.set(w, h)
        lineMainMaterial.resolution.set(w, h)
        stageRef.current?.setViewport(w, h)
      }
      resizeObserver = new ResizeObserver(resize)
      resizeObserver.observe(host)

      const lookVec = new THREE.Vector3()
      const desired = new THREE.Vector3()
      const introStart = new THREE.Vector3(frame.centerX + 3600, 5400, frame.centerZ + 10600)
      const introEnd = new THREE.Vector3(frame.centerX + 1900, 3200, frame.centerZ + 7000)
      const introTargetStart = new THREE.Vector3(-900, 640, -2800)
      const introTargetEnd = new THREE.Vector3(-1050, 820, -4200)
      const outroStart = new THREE.Vector3(frame.centerX + 1900, 3500, frame.centerZ + 6400)
      const outroEnd = new THREE.Vector3(frame.centerX + 4700, 6000, frame.centerZ + 12100)
      const outroTargetStart = new THREE.Vector3(-1050, 820, -4300)
      const outroTargetEnd = new THREE.Vector3(frame.centerX - 700, 520, frame.centerZ - 1400)

      let curDist = liveRef.current.distance
      let lastMode = ''
      let lookInit = false
      let lastFov = 0
      let lastNow = performance.now()
      let detailId: string | null = null
      let detailSignature = ''
      let currentStage: GrandStage | null = null
      let camBack = WALK_CAM.hongmen.back
      let camUp = WALK_CAM.hongmen.up
      let camAhead = WALK_CAM.hongmen.ahead
      let camLift = WALK_CAM.hongmen.lift
      let camFov = WALK_CAM.hongmen.fov

      // Chapter intervals from the stop list (stop.chapterId), used to pick the chase framing.
      const chapterRanges: Array<{ from: number; to: number; profile: WalkCamProfile }> = []
      for (let i = 0; i < stops.length; i++) {
        const chapterId = stops[i].chapterId
        if (i > 0 && stops[i - 1].chapterId === chapterId) continue
        let end = i
        while (end + 1 < stops.length && stops[end + 1].chapterId === chapterId) end++
        chapterRanges.push({
          from: stops[i].distM,
          to: end + 1 < stops.length ? stops[end + 1].distM : centerline.totalM,
          profile: WALK_CAM[chapterId] ?? WALK_CAM.hongmen,
        })
      }

      const animate = (now: number) => {
        if (disposed) return
        raf = requestAnimationFrame(animate)
        const live = liveRef.current
        const stage = currentStage
        if (!live.active || !stage) {
          lastNow = now
          return
        }
        const dt = Math.min(0.1, Math.max(0.001, (now - lastNow) / 1000))
        lastNow = now

        if (live.mode === 'walk') {
          const entering = lastMode !== 'walk' || !lookInit
          if (entering) {
            curDist = live.distance
            lookInit = false
          }
          lastMode = 'walk'
          const target = live.distance
          if (Math.abs(target - curDist) > 260) curDist = target
          else curDist += (target - curDist) * (1 - Math.exp(-dt * 7))
          // Chapter-framed aerial chase: a high cinematic vantage that looks far along the trail.
          // (A near-eye camera fills the frame with 46 m DEM triangles and 15 m satellite texels.)
          const range = chapterRanges.find((item) => curDist >= item.from && curDist < item.to) ?? chapterRanges[chapterRanges.length - 1]
          const goal = range?.profile ?? WALK_CAM.hongmen
          if (entering) {
            camBack = goal.back
            camUp = goal.up
            camAhead = goal.ahead
            camLift = goal.lift
            camFov = goal.fov
          } else {
            const k = 1 - Math.exp(-dt * 1.1)
            camBack += (goal.back - camBack) * k
            camUp += (goal.up - camUp) * k
            camAhead += (goal.ahead - camAhead) * k
            camLift += (goal.lift - camLift) * k
            camFov += (goal.fov - camFov) * k
          }
          const backDist = Math.max(0, curDist - camBack)
          const behind = centerline.sample(backDist)
          const floor = sampleGrandTerrainHeight(terrain, world, terrainCorners, behind.x, behind.z)
          camera.position.set(behind.x, Math.max(centerline.cameraYAt(backDist) + camUp, floor + 34), behind.z)
          const aheadDist = Math.min(centerline.totalM, curDist + camAhead)
          const ahead = centerline.sample(aheadDist)
          desired.set(ahead.x, centerline.cameraYAt(aheadDist) + camLift, ahead.z)
          if (entering) {
            lookVec.copy(desired)
            lookInit = true
          } else {
            lookVec.lerp(desired, 1 - Math.exp(-dt * 3.2))
          }
          camera.lookAt(lookVec)
          if (Math.abs(camera.fov - camFov) > 0.01) {
            camera.fov = camFov
            camera.updateProjectionMatrix()
          }
          lineGroup.visible = false
        } else {
          const f = Math.min(1, Math.max(0, live.beatProgress))
          const ease = f < 0.5 ? 2 * f * f : 1 - (-2 * f + 2) ** 2 / 2
          if (live.mode === 'intro') {
            camera.position.lerpVectors(introStart, introEnd, ease)
            lookVec.lerpVectors(introTargetStart, introTargetEnd, ease)
          } else {
            camera.position.lerpVectors(outroStart, outroEnd, ease)
            lookVec.lerpVectors(outroTargetStart, outroTargetEnd, ease)
          }
          lastMode = live.mode
          lookInit = false
          camera.lookAt(lookVec)
          if (lastFov !== 34) {
            lastFov = 34
            camera.fov = 34
            camera.updateProjectionMatrix()
          }
          lineGroup.visible = true
        }

        // Detail LOD: only the stop we are walking toward is loaded, and only once the camera
        // is near enough for its detail to read; the old station fades out when the next one
        // takes over. Never more than one detailed station is targeted at a time.
        if (live.mode === 'walk') {
          let next: TourStop | null = null
          for (const stop of stops) {
            if (stop.distM >= curDist + 8) {
              next = stop
              break
            }
          }
          const anchor = next ? anchors.find((item) => item.id === next!.id) : undefined
          if (anchor) {
            const d = Math.hypot(anchor.x - camera.position.x, anchor.y - camera.position.y, anchor.z - camera.position.z)
            detailId = d <= 620 ? anchor.id : null
          } else {
            detailId = null
          }
        } else {
          detailId = null
        }

        stage.update(dt, camera, null, detailId)
        const stats = stage.stations.stats()
        const signature = (stats.detailId ?? '') + '|' + stats.detailState
        if (signature !== detailSignature) {
          detailSignature = signature
          host.dataset.grandDetail = stats.detailId ?? ''
          host.dataset.grandDetailState = stats.detailState
        }
        renderer.render(stage.scene, camera)
      }

      cleanup = () => {
        disposed = true
        if (raf) cancelAnimationFrame(raf)
        resizeObserver?.disconnect()
        stageRef.current = null
        currentStage?.dispose()
        glowRibbonGeometry.dispose()
        glowRibbonMaterial.dispose()
        ribbonGeometry.dispose()
        ribbonMaterial.dispose()
        lineGeometry.dispose()
        lineGlowMaterial.dispose()
        lineMainMaterial.dispose()
        renderer.dispose()
        renderer.forceContextLoss()
        if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement)
      }

      void (async () => {
        try {
          const created = await createGrandStage({
            renderer,
            world,
            terrain,
            terrainCorners,
            anchors: anchorsRef.current,
            routeLine: null,
            mood: moodRef.current,
            detailRadius: 480,
            showCity: false,
          })
          if (disposed) {
            created.dispose()
            return
          }
          currentStage = created
          stageRef.current = created
          created.scene.add(glowRibbon, ribbon, lineGroup)
          created.setViewport(size.w, size.h)
          lastNow = performance.now()
          raf = requestAnimationFrame(animate)
          setError(null)
        } catch (err) {
          fail(err instanceof Error ? err.message : String(err))
        }
      })()
    } catch (err) {
      fail(err instanceof Error ? err.message : String(err))
      disposed = true
      if (raf) cancelAnimationFrame(raf)
    }

    return () => {
      disposed = true
      cleanup()
    }
  }, [world, terrain, terrainCorners, centerline, anchors])

  return (
    <div className="tour-walk" ref={hostRef}>
      {error && (
        <div className="tour-walk__error" role="alert">
          <strong>山世界三维视图未能启动</strong>
          <p>{error}</p>
        </div>
      )}
    </div>
  )
}
