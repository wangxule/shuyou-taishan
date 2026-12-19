import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { terrainFrame } from '../geo'
import { sampleGrandTerrainHeight } from '../grand/terrain'
import { createGrandStage, type GrandStage } from '../grand/stage'
import { loadUnifiedWorldAssets } from '../unified/worldAssets'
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
  /** M8 tour dwell: world-space camera pose to fly to (ease ~0.9 s) and hold while set. seq change = new shot; null = normal intro/walk/outro camera. */
  dwellCamera?: WalkDwellCamera | null
  /** M8 tour dwell: station whose LOD0 is forced while the camera sits at/inside it (alias ids map to their owner zone). */
  focusStopId?: string | null
  /** Optional in-walk auto LOD0 radius; default 0 (LOD0 is loaded only for focusStopId). */
  lod0Radius?: number
}

export interface WalkDwellCamera {
  position: [number, number, number]
  target: [number, number, number]
  fov: number
  seq: number
}

interface DwellTween {
  start: number
  duration: number
  fromPos: THREE.Vector3
  fromTarget: THREE.Vector3
  fromFov: number
  toPos: THREE.Vector3
  toTarget: THREE.Vector3
  toFov: number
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
 * The 1:1 satellite mountain world for the walking beats (M8 unified world). Shares the grand
 * stage (satellite DEM, sky/moods/fog/clouds) and adds the unified world assets: all 26 cleaned
 * LOD1 proxies, nearby LOD0 crossfade and the terrain-conforming trail mesh. The camera follows
 * the centerline with a chapter-framed aerial chase; the props contract is unchanged.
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
  dwellCamera = null,
  focusStopId = null,
  lod0Radius = 0,
}: WalkWorldProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const liveRef = useRef({ distance, mode, beatProgress, active, dwellCamera, focusStopId, lod0Radius })
  liveRef.current = { distance, mode, beatProgress, active, dwellCamera, focusStopId, lod0Radius }
  const stageRef = useRef<GrandStage | null>(null)
  const moodRef = useRef<GrandMood>(mood ?? moodForMode(mode))
  moodRef.current = mood ?? moodForMode(mode)
  const [error, setError] = useState<string | null>(null)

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
      let detailSignature = ''
      let currentStage: GrandStage | null = null
      let camBack = WALK_CAM.hongmen.back
      let camUp = WALK_CAM.hongmen.up
      let camAhead = WALK_CAM.hongmen.ahead
      let camLift = WALK_CAM.hongmen.lift
      let camFov = WALK_CAM.hongmen.fov
      let dwellTween: DwellTween | null = null
      let lastDwellSeq = -1
      let walkEntry: { start: number; duration: number; fromPos: THREE.Vector3; fromTarget: THREE.Vector3; fromFov: number } | null = null
      const chasePos = new THREE.Vector3()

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

        if (!live.dwellCamera && lastDwellSeq !== -1) {
          lastDwellSeq = -1
          dwellTween = null
        }

        if (live.dwellCamera) {
          // M8 tour dwell: ease the camera from wherever it is (walk chase or previous shot) to the
          // world-space camera pose and hold. seq change starts a fresh 0.9 s tween.
          const dc = live.dwellCamera
          if (dc.seq !== lastDwellSeq || !dwellTween) {
            lastDwellSeq = dc.seq
            // Layout cameras were authored over each station's former local terrain. After
            // the M8 unification the blended DEM can sit above a camera (e.g. tight18 /
            // tangmoya), turning the whole frame into a green wall. Lift the dwell camera
            // just above the rendered terrain at its own x/z; keep the pose otherwise.
            const toPos = new THREE.Vector3(dc.position[0], dc.position[1], dc.position[2])
            const toTarget = new THREE.Vector3(dc.target[0], dc.target[1], dc.target[2])
            const groundRay = new THREE.Raycaster()
            const terrainMesh = currentStage?.terrainMesh
            // Only these two layout cameras were authored below the post-M8 terrain; applying the
            // lift everywhere displaced good views (wuyueduzun / shengxianfang).
            const needsClearance = live.focusStopId === 'tangmoya' || live.focusStopId === 'nantianmen'
            if (terrainMesh && needsClearance) {
              const fall = new THREE.Vector3(0, -1, 0)
              groundRay.set(new THREE.Vector3(toPos.x, 6000, toPos.z), fall)
              const camHit = groundRay.intersectObject(terrainMesh, false)[0]
              if (camHit && toPos.y < camHit.point.y + 0.35) toPos.y = camHit.point.y + 1.8
              groundRay.set(new THREE.Vector3(toTarget.x, 6000, toTarget.z), fall)
              const targetHit = groundRay.intersectObject(terrainMesh, false)[0]
              if (targetHit && toTarget.y < targetHit.point.y + 0.3) toTarget.y = targetHit.point.y + 0.3
            }
            dwellTween = {
              start: now,
              duration: 900,
              fromPos: camera.position.clone(),
              fromTarget: lookVec.clone(),
              fromFov: camera.fov,
              toPos,
              toTarget,
              toFov: dc.fov,
            }
            lastMode = 'dwell'
            lookInit = false
            lastFov = -1
          }
          const t = Math.min(1, (now - dwellTween.start) / dwellTween.duration)
          const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
          camera.position.lerpVectors(dwellTween.fromPos, dwellTween.toPos, ease)
          lookVec.lerpVectors(dwellTween.fromTarget, dwellTween.toTarget, ease)
          const fov = dwellTween.fromFov + (dwellTween.toFov - dwellTween.fromFov) * ease
          if (Math.abs(camera.fov - fov) > 0.001) {
            camera.fov = fov
            camera.updateProjectionMatrix()
          }
          camera.lookAt(lookVec)
          lastMode = 'dwell'
        } else if (live.mode === 'walk') {
          const entering = lastMode !== 'walk' || !lookInit
          const fromDwell = entering && lastMode === 'dwell'
          if (entering) {
            curDist = live.distance
            lookInit = false
            // Dwell → walk: ease from the last dwell camera pose to the chase pose over 0.9 s
            // (the same canvas stays visible in M8, so a snap would read as a cut).
            walkEntry = fromDwell
              ? { start: now, duration: 900, fromPos: camera.position.clone(), fromTarget: lookVec.clone(), fromFov: camera.fov }
              : null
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
          chasePos.set(behind.x, Math.max(centerline.cameraYAt(backDist) + camUp, floor + 34), behind.z)
          const aheadDist = Math.min(centerline.totalM, curDist + camAhead)
          const ahead = centerline.sample(aheadDist)
          desired.set(ahead.x, centerline.cameraYAt(aheadDist) + camLift, ahead.z)
          if (walkEntry) {
            const t = Math.min(1, (now - walkEntry.start) / walkEntry.duration)
            const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
            camera.position.lerpVectors(walkEntry.fromPos, chasePos, e)
            lookVec.lerpVectors(walkEntry.fromTarget, desired, e)
            const fov = walkEntry.fromFov + (camFov - walkEntry.fromFov) * e
            if (Math.abs(camera.fov - fov) > 0.001) {
              camera.fov = fov
              camera.updateProjectionMatrix()
            }
            camera.lookAt(lookVec)
            lookInit = true
            if (t >= 1) walkEntry = null
          } else {
            camera.position.copy(chasePos)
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
          }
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
        }

        // M8: unified world LODs — every walk beat shows the 26 world LOD1 proxies and the terrain-
        // conforming trail mesh; nearby anchors swap to cleaned LOD0 automatically (selectedId null →
        // the layer picks anchors within its lod0Radius, maxLod0). No local detail GLB attach here.
        stage.update(dt, camera, live.focusStopId ?? null, null)
        // During a dwell the focused LOD0/stairs own the path; hiding the global trail ribbon prevents
        // its switchbacks from reading as floating ribbons above the steep Shibapan / Nantianmen shots.
        const focusTrail = stage.scene.getObjectByName('UnifiedTrail')
        if (focusTrail) focusTrail.visible = !live.focusStopId
        const stats = stage.stations.stats()
        const lod0Ids = stats.lod0Ids ?? stats.loadedIds
        const lod1Loaded = stats.lod1Loaded ?? 0
        const lod1Total = stats.lod1Total ?? 0
        const signature = (stats.detailId ?? '') + '|' + stats.detailState + '|' + stats.loadedIds.join(',') + '|' + lod0Ids.join(',') + '|' + lod1Loaded + '/' + lod1Total
        if (signature !== detailSignature) {
          detailSignature = signature
          host.dataset.grandDetail = stats.detailId ?? ''
          host.dataset.grandDetailState = stats.detailState
          host.dataset.grandLod0 = lod0Ids.join(',')
          host.dataset.grandLod1 = lod1Loaded + '/' + lod1Total
        }
        renderer.render(stage.scene, camera)
      }

      cleanup = () => {
        disposed = true
        if (raf) cancelAnimationFrame(raf)
        resizeObserver?.disconnect()
        stageRef.current = null
        currentStage?.dispose()
        renderer.dispose()
        renderer.forceContextLoss()
        if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement)
      }

      void (async () => {
        try {
          const unified = await loadUnifiedWorldAssets()
          if (disposed) return
          const created = await createGrandStage({
            renderer,
            world,
            terrain,
            terrainCorners,
            anchors: unified ? unified.anchors : [],
            routeLine: null,
            mood: moodRef.current,
            detailRadius: 0,
            showCity: false,
            unified,
            // Walking shows all 23 world LOD1 proxies + trail; LOD0 is reserved for the tour dwell
            // focus (focusStopId) so the cleaned ground pads do not read as floating patches from the
            // high chase camera. (Set a positive radius if in-walk LOD0 is wanted.)
            lod0Radius,
            maxLod0: 2,
            // fallback (lead M8 decision): the LOD1 far proxies still carry Ground_*/Vegetation_* pads,
            // so hide them within 500 m of the walk chase camera; far proxies stay for the overview.
            lod1NearHideRadius: 0,
          })
          if (disposed) {
            created.dispose()
            return
          }
          currentStage = created
          stageRef.current = created
          Object.assign(window, { __grandWalk: { stage: created, camera } })
          host.dataset.grandUnified = created.unified ? '1' : '0'
          host.dataset.grandTrail = created.trailReady ? 'ready' : 'none'
          host.dataset.grandLod1 = '0/' + created.stations.stats().lod1Total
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
  }, [world, terrain, terrainCorners, centerline, stops])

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
 
 
 
 
 
 
 
