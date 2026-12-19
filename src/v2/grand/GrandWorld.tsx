/** `GrandWorld` — the reusable satellite-draped 1:1 Mount Tai + Tai'an city world for the home hero. */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import '../../styles/grand.css'
import type { TerrainCorners } from '../useV2Data'
import type { Landmark, RouteLine, TerrainData, WorldData } from '../types'
import { buildGrandAnchors, grandSitesFromLandmarks, stationFocusPose, type GrandAnchor } from './anchors'
import { createGrandStage, type GrandStage } from './stage'
import { loadUnifiedWorldAssets } from '../unified/worldAssets'
import { GRAND_MOODS, GRAND_VIEWS, type GrandMood, type GrandViewId } from './types'
import { grandViewPoses, type GrandCameraPose } from './views'

export { GRAND_MOODS, GRAND_VIEWS }
export type { GrandMood, GrandViewId } from './types'
export type { GrandAnchor } from './anchors'

/** Props for the reusable home-hero world. All world data comes from useV2Data(); the component fetches
 * only the satellite image and the lazily loaded station GLBs itself. */
export interface GrandWorldProps {
  world: WorldData
  terrain: TerrainData
  terrainCorners: TerrainCorners | null
  landmarks: Landmark[]
  routeLine: RouteLine | null
  /** Controlled sky/light mood; default 'dawn'. */
  mood?: GrandMood
  /** Controlled view preset request; changing it flies the camera. Pass null when onViewChange(null) fires so the same preset can be requested again. */
  view?: GrandViewId | null
  /** Optional controlled selection. Omit to let GrandWorld keep the selection itself. */
  selectedId?: string | null
  /** Marker click callback; null = the selection was cleared (same marker clicked again / Escape). */
  onSelect?: (id: string | null) => void
  /** Fires when the active view preset changes to an id, and with null when the user orbits or a station is focused. */
  onViewChange?: (id: GrandViewId | null) => void
  /** Fires after the first satellite frame has rendered. */
  onReady?: () => void
  onError?: (message: string) => void
  className?: string
  style?: CSSProperties
  /** Show every marker label (subject to overlap culling). Default true; false keeps only selected/pilot/key labels. */
  showLabels?: boolean
  /** Default true: orbit controls + clickable markers. False = decorative backdrop only. */
  interactive?: boolean
  /** Show the small satellite / DEM attribution line. Default true. */
  attribution?: boolean
}

const KEY_LABEL_IDS = new Set(['yuhuangding', 'nantianmen', 'zhongtianmen', 'bixiaci', 'riguanfeng'])

interface CameraTween {
  start: number
  duration: number
  fromPos: THREE.Vector3
  toPos: THREE.Vector3
  fromTarget: THREE.Vector3
  toTarget: THREE.Vector3
  fromFov: number
  toFov: number
  fromNear: number
  toNear: number
}

interface GrandRuntime {
  flyToPreset: (id: GrandViewId, immediate?: boolean) => void
  focusStation: (id: string, immediate?: boolean) => void
  leaveStation: () => void
  setMood: (mood: GrandMood, immediate?: boolean) => void
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

function elevationText(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
}

/** Satellite-draped 1:1 Mount Tai + city world with OrbitControls, 4 view presets, 3 moods and 26 clickable station LOD markers. */
export function GrandWorld({
  world,
  terrain,
  terrainCorners,
  landmarks,
  routeLine,
  mood = 'dawn',
  view,
  selectedId,
  onSelect,
  onViewChange,
  onReady,
  onError,
  className,
  style,
  showLabels = true,
  interactive = true,
  attribution = true,
}: GrandWorldProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const orbitRef = useRef<OrbitControls | null>(null)
  const runtimeRef = useRef<GrandRuntime | null>(null)
  const markerRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [uncontrolledSelected, setUncontrolledSelected] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [unifiedAnchors, setUnifiedAnchors] = useState<GrandAnchor[] | null>(null)
  const readyCalledRef = useRef(false)

  const selected = selectedId !== undefined ? selectedId : uncontrolledSelected
  const selectedRef = useRef<string | null>(selected)
  selectedRef.current = selected
  const viewRef = useRef<GrandViewId | null | undefined>(view)
  viewRef.current = view
  const moodRef = useRef(mood)
  moodRef.current = mood
  const showLabelsRef = useRef(showLabels)
  showLabelsRef.current = showLabels
  const interactiveRef = useRef(interactive)
  interactiveRef.current = interactive
  const controlledRef = useRef(selectedId !== undefined)
  controlledRef.current = selectedId !== undefined
  const callbacksRef = useRef({ onSelect, onViewChange, onReady, onError })
  callbacksRef.current = { onSelect, onViewChange, onReady, onError }
  const prevSelectedRef = useRef<string | null>(selected)
  const prevViewRef = useRef<GrandViewId | null | undefined>(view)

  const legacyAnchors = useMemo<GrandAnchor[]>(() => {
    if (!world || !terrain) return []
    return buildGrandAnchors(grandSitesFromLandmarks(landmarks, world), terrain, world, terrainCorners)
  }, [landmarks, world, terrain, terrainCorners])
  // M8: the async stage build resolves placement-based anchors + world LODs; DOM markers (and the
  // projection loop) switch to those once available. Before that, the legacy anchors keep the hero alive.
  const anchors = unifiedAnchors && unifiedAnchors.length > 0 ? unifiedAnchors : legacyAnchors
  const anchorsRef = useRef<GrandAnchor[]>(anchors)
  anchorsRef.current = anchors

  // ── selection / view / mood prop plumbing ──
  useEffect(() => {
    if (orbitRef.current) orbitRef.current.enabled = interactive
  }, [interactive])

  useEffect(() => {
    const host = hostRef.current
    if (host) host.dataset.grandMood = mood
    runtimeRef.current?.setMood(mood)
  }, [mood])

  useEffect(() => {
    const previous = prevSelectedRef.current
    prevSelectedRef.current = selected
    const runtime = runtimeRef.current
    if (!runtime) return
    if (selected && selected !== previous) runtime.focusStation(selected)
    else if (!selected && previous) runtime.leaveStation()
  }, [selected])

  useEffect(() => {
    const previous = prevViewRef.current
    prevViewRef.current = view
    const runtime = runtimeRef.current
    if (!runtime) return
    if (view && view !== previous) runtime.flyToPreset(view)
  }, [view])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let disposed = false
    let raf = 0
    let cleanup: () => void = () => undefined
    let stage: GrandStage | null = null

    const fail = (message: string) => {
      if (disposed) return
      setError(message)
      callbacksRef.current.onError?.(message)
    }

    try {
      const width = Math.max(1, host.clientWidth)
      const height = Math.max(1, host.clientHeight)
      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
        logarithmicDepthBuffer: true,
      })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
      renderer.setSize(width, height, false)
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1
      renderer.setClearColor(0x08131a, 1)
      const canvas = renderer.domElement
      canvas.style.width = '100%'
      canvas.style.height = '100%'
      canvas.style.display = 'block'
      canvas.setAttribute('aria-label', '泰山卫星实景三维世界，拖动旋转，滚轮缩放，点击站点查看')
      host.appendChild(canvas)

      const camera = new THREE.PerspectiveCamera(34, width / height, 20, 160000)
      camera.position.set(3200, 9200, 11000)
      const orbit = new OrbitControls(camera, canvas)
      orbit.enableDamping = true
      orbit.dampingFactor = 0.075
      orbit.rotateSpeed = 0.55
      orbit.zoomSpeed = 0.9
      orbit.panSpeed = 0.7
      orbit.screenSpacePanning = false
      orbit.minDistance = 35
      orbit.maxDistance = 72000
      orbit.maxPolarAngle = Math.PI * 0.495
      orbit.enabled = interactiveRef.current
      orbitRef.current = orbit

      let activeView: GrandViewId | null = viewRef.current ?? 'full'
      let lastPreset: GrandViewId = viewRef.current ?? 'full'
      let tween: CameraTween | null = null
      let poses: Record<GrandViewId, GrandCameraPose> | null = null
      let frameCount = 0
      let readyFired = false
      let prevDetailSignature = ''
      let last = performance.now()
      let removeKeyListener: (() => void) | null = null
      let cleaned = false

      const onOrbitStart = () => {
        tween = null
        if (activeView !== null) {
          activeView = null
          callbacksRef.current.onViewChange?.(null)
        }
      }
      orbit.addEventListener('start', onOrbitStart)

      // M10: close-range station focus cameras sit only a few metres above the terrain; the wide-angle
      // orbit camera used near=20, which clipped the whole foreground (nantianmen 'blue void'). Pull the
      // near plane in with the focus distance (presets keep 20).
      const nearForPose = (pose: GrandCameraPose) => {
        const dist = Math.hypot(pose.position[0] - pose.target[0], pose.position[1] - pose.target[1], pose.position[2] - pose.target[2])
        return Math.max(0.3, Math.min(20, dist * 0.04))
      }
      const applyPose = (pose: GrandCameraPose, immediate: boolean) => {
        if (immediate) {
          tween = null
          camera.position.set(pose.position[0], pose.position[1], pose.position[2])
          orbit.target.set(pose.target[0], pose.target[1], pose.target[2])
          camera.fov = pose.fov
          camera.near = nearForPose(pose)
          camera.updateProjectionMatrix()
          orbit.update()
          return
        }
        tween = {
          start: performance.now(),
          duration: 1600,
          fromPos: camera.position.clone(),
          toPos: new THREE.Vector3(pose.position[0], pose.position[1], pose.position[2]),
          fromTarget: orbit.target.clone(),
          toTarget: new THREE.Vector3(pose.target[0], pose.target[1], pose.target[2]),
          fromFov: camera.fov,
          toFov: pose.fov,
          fromNear: camera.near,
          toNear: nearForPose(pose),
        }
      }

      const runtime: GrandRuntime = {
        flyToPreset(id: GrandViewId, immediate = false) {
          const pose = poses?.[id]
          if (!pose) return
          activeView = id
          lastPreset = id
          applyPose(pose, immediate)
        },
        focusStation(id: string, immediate = false) {
          // Use the layout-hydrated anchors (hero camera + span), not the pre-hydration marker list.
          const anchor = (stage ? stage.anchors : anchorsRef.current).find((item) => item.id === id)
          if (!anchor || !poses) return
          const wasActive = activeView
          activeView = null
          applyPose(stationFocusPose(anchor), immediate)
          if (wasActive !== null) callbacksRef.current.onViewChange?.(null)
        },
        leaveStation() {
          runtime.flyToPreset(lastPreset)
          callbacksRef.current.onViewChange?.(lastPreset)
        },
        setMood(next: GrandMood, immediate = false) {
          stage?.setMood(next, immediate)
        },
      }
      runtimeRef.current = runtime

      const projected = new THREE.Vector3()
      const forward = new THREE.Vector3()
      const updateOverlay = () => {
        camera.getWorldDirection(forward)
        const w = host.clientWidth
        const h = host.clientHeight
        interface MarkerScreen { anchor: GrandAnchor; px: number; py: number; sx: number; sy: number }
        const visible: MarkerScreen[] = []
        for (const anchor of anchorsRef.current) {
          const el = markerRefs.current[anchor.id]
          if (!el) continue
          // M8: unified anchors carry a world label point (above the cleaned station bounds).
          const label = anchor.labelAnchor
          const tx = label ? label[0] : anchor.x
          const ty = label ? label[1] : anchor.y + 16
          const tz = label ? label[2] : anchor.z
          const dx = tx - camera.position.x
          const dy = ty - camera.position.y
          const dz = tz - camera.position.z
          const inFront = dx * forward.x + dy * forward.y + dz * forward.z > 0
          if (!inFront) {
            if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden'
            continue
          }
          projected.set(tx, ty, tz).project(camera)
          if (projected.z > 1 || Math.abs(projected.x) > 1.06 || Math.abs(projected.y) > 1.06) {
            if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden'
            continue
          }
          const px = (projected.x * 0.5 + 0.5) * w
          const py = (-projected.y * 0.5 + 0.5) * h
          el.style.visibility = 'visible'
          visible.push({ anchor, px, py, sx: px, sy: py })
        }
        const selection = selectedRef.current
        const showAll = showLabelsRef.current

        // Screen-space de-overlap: a dense summit cluster (7 stops within ~50 px in 全山 view)
        // gets its dots fanned out on a small golden-angle spiral so every marker stays clickable.
        const spreadOrder = [...visible].sort((a, b) => {
          const sa = a.anchor.id === selection ? -1 : 0
          const sb = b.anchor.id === selection ? -1 : 0
          if (sa !== sb) return sa - sb
          if (a.anchor.pilot !== b.anchor.pilot) return a.anchor.pilot ? -1 : 1
          return a.anchor.order - b.anchor.order
        })
        const placedDots: Array<{ x: number; y: number }> = []
        for (const item of spreadOrder) {
          let sx = item.px
          let sy = item.py
          for (let attempt = 0; attempt < 56; attempt++) {
            if (attempt > 0) {
              const angle = attempt * 2.399963229728653
              const radius = Math.min(58, 13 + Math.sqrt(attempt) * 5.2)
              sx = item.px + Math.cos(angle) * radius
              sy = item.py + Math.sin(angle) * radius
            }
            let clear = true
            for (const dot of placedDots) {
              if (Math.hypot(dot.x - sx, dot.y - sy) < 22) {
                clear = false
                break
              }
            }
            if (clear) break
          }
          item.sx = sx
          item.sy = sy
          placedDots.push({ x: sx, y: sy })
        }

        const candidates = visible.filter(
          (item) => showAll || item.anchor.id === selection || item.anchor.pilot || KEY_LABEL_IDS.has(item.anchor.id),
        )
        candidates.sort((a, b) => {
          const sa = a.anchor.id === selection ? -1 : 0
          const sb = b.anchor.id === selection ? -1 : 0
          if (sa !== sb) return sa - sb
          if (a.anchor.pilot !== b.anchor.pilot) return a.anchor.pilot ? -1 : 1
          return a.anchor.order - b.anchor.order
        })
        const placed: Array<[number, number, number, number]> = []
        const shown = new Set<string>()
        for (const item of candidates) {
          const labelWidth = Math.min(215, item.anchor.name.length * 14 + 56)
          const left = item.sx + 11
          const top = item.sy - 19
          const right = left + labelWidth
          const bottom = item.sy + 10
          let overlaps = false
          for (const rect of placed) {
            if (left < rect[2] && right > rect[0] && top < rect[3] && bottom > rect[1]) {
              overlaps = true
              break
            }
          }
          // A visible label is clickable; never let it cover another marker's dot (that would block its click).
          if (!overlaps) {
            for (const other of visible) {
              if (other.anchor.id === item.anchor.id) continue
              if (left < other.sx + 14 && right > other.sx - 14 && top < other.sy + 14 && bottom > other.sy - 14) {
                overlaps = true
                break
              }
            }
          }
          if (!overlaps || item.anchor.id === selection) {
            shown.add(item.anchor.id)
            placed.push([left, top, right, bottom])
          }
        }
        for (const item of visible) {
          const el = markerRefs.current[item.anchor.id]
          if (!el) continue
          el.style.transform = 'translate3d(' + item.sx.toFixed(1) + 'px,' + item.sy.toFixed(1) + 'px,0)'
          el.classList.toggle('is-spread', Math.hypot(item.sx - item.px, item.sy - item.py) > 1)
          el.classList.toggle('is-label-hidden', !shown.has(item.anchor.id))
        }
      }

      const resize = () => {
        const w = Math.max(1, host.clientWidth)
        const h = Math.max(1, host.clientHeight)
        renderer.setSize(w, h, false)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
        stage?.setViewport(w, h)
      }
      const resizeObserver = new ResizeObserver(resize)
      resizeObserver.observe(host)

      const animate = (now: number) => {
        if (disposed) return
        raf = requestAnimationFrame(animate)
        const dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000))
        last = now
        if (tween) {
          const t = Math.min(1, (now - tween.start) / tween.duration)
          const k = easeInOutCubic(t)
          camera.position.lerpVectors(tween.fromPos, tween.toPos, k)
          orbit.target.lerpVectors(tween.fromTarget, tween.toTarget, k)
          const fov = tween.fromFov + (tween.toFov - tween.fromFov) * k
          const near = tween.fromNear + (tween.toNear - tween.fromNear) * k
          if (Math.abs(fov - camera.fov) > 1e-4 || Math.abs(near - camera.near) > 1e-4) {
            camera.fov = fov
            camera.near = near
            camera.updateProjectionMatrix()
          }
          if (t >= 1) tween = null
        }
        orbit.update()
        if (stage) {
          stage.update(dt, camera, selectedRef.current, undefined)
          const stats = stage.stations.stats()
          const lod0Ids = stats.lod0Ids ?? stats.loadedIds
          const lod1Loaded = stats.lod1Loaded ?? 0
          const lod1Total = stats.lod1Total ?? 0
          const signature = (stats.detailId ?? '') + '|' + stats.detailState + '|' + stats.loadedIds.join(',') + '|' + lod0Ids.join(',') + '|' + lod1Loaded + '/' + lod1Total
          if (signature !== prevDetailSignature) {
            prevDetailSignature = signature
            host.dataset.grandDetail = stats.detailId ?? ''
            host.dataset.grandDetailState = stats.detailState
            host.dataset.grandLoaded = stats.loadedIds.join(',')
            host.dataset.grandLod0 = lod0Ids.join(',')
            host.dataset.grandLod1 = lod1Loaded + '/' + lod1Total
          }
        }
        updateOverlay()
        renderer.render(stage ? stage.scene : new THREE.Scene(), camera)
        if (stage) {
          frameCount += 1
          if (!readyFired && frameCount >= 2) {
            readyFired = true
            if (!readyCalledRef.current) {
              readyCalledRef.current = true
              callbacksRef.current.onReady?.()
            }
            if (!disposed) setReady(true)
          }
        }
      }

      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key !== 'Escape' || selectedRef.current === null) return
        if (!controlledRef.current) setUncontrolledSelected(null)
        callbacksRef.current.onSelect?.(null)
      }
      window.addEventListener('keydown', onKeyDown)
      removeKeyListener = () => window.removeEventListener('keydown', onKeyDown)

      cleanup = () => {
        if (cleaned) return
        cleaned = true
        disposed = true
        if (raf) cancelAnimationFrame(raf)
        resizeObserver.disconnect()
        removeKeyListener?.()
        orbit.removeEventListener('start', onOrbitStart)
        orbit.dispose()
        orbitRef.current = null
        runtimeRef.current = null
        stage?.dispose()
        stage = null
        renderer.dispose()
        renderer.forceContextLoss()
        if (canvas.parentElement === host) host.removeChild(canvas)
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
            anchors: unified ? unified.anchors : anchorsRef.current,
            routeLine,
            mood: moodRef.current,
            detailRadius: 5200,
            unified,
            // selected station is always forced; at most 1 extra nearby LOD0 (focus views stay light)
            lod0Radius: 900,
            maxLod0: 2,
            onWarn: (message) => console.warn('[grand]', message),
          })
          if (disposed) {
            created.dispose()
            return
          }
          stage = created
          host.dataset.grandSatellite = created.satelliteHd ? 'hd' : 'sd'
          host.dataset.grandUnified = created.unified ? '1' : '0'
          host.dataset.grandTrail = created.trailReady ? 'ready' : 'none'
          setUnifiedAnchors(created.anchors)
          poses = grandViewPoses(created.frame, created.anchors)
          created.setViewport(width, height)
          Object.assign(window, {
            __grandWorld: {
              camera,
              orbit,
              renderer,
              stage: created,
              anchors: created.anchors,
              poses,
              runtime,
            },
          })
          const initialSelected = selectedRef.current
          if (initialSelected) {
            runtime.focusStation(initialSelected, true)
          } else {
            const initialView = viewRef.current ?? 'full'
            activeView = initialView
            lastPreset = initialView
            applyPose(poses[initialView], true)
          }
          last = performance.now()
          raf = requestAnimationFrame(animate)
          setError(null)
        } catch (error) {
          fail(error instanceof Error ? error.message : String(error))
        }
      })()
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error))
      cleanup()
    }

    return () => {
      disposed = true
      cleanup()
    }
  }, [world, terrain, terrainCorners, landmarks, routeLine])

  // The view/mood effects above are intentionally tiny: they only talk to the runtime kept by the main effect.
  const handleMarker = (id: string) => {
    const next = selected === id ? null : id
    if (!controlledRef.current) setUncontrolledSelected(next)
    callbacksRef.current.onSelect?.(next)
  }

  return (
    <div
      ref={hostRef}
      className={'gw-root' + (interactive ? '' : ' gw-root--static') + (className ? ' ' + className : '')}
      style={style}
      data-mood={mood}
      data-ready={ready ? 'true' : 'false'}
      data-anchors={anchors.length}
      role={interactive ? 'region' : undefined}
      aria-label={interactive ? '泰山卫星实景三维世界' : undefined}
      aria-busy={!ready && !error ? true : undefined}
    >
      <div className="gw-markers" aria-label="泰山沿线胜迹">
        {anchors.map((anchor) => (
          <button
            key={anchor.id}
            type="button"
            ref={(el) => {
              markerRefs.current[anchor.id] = el
            }}
            className={
              'gw-marker' +
              (anchor.pilot ? ' gw-marker--pilot' : '') +
              (selected === anchor.id ? ' is-selected' : '') +
              (anchor.chapter === '岱顶天街' ? ' gw-marker--summit' : '')
            }
            data-anchor-id={anchor.id}
            data-anchor-order={anchor.order}
            onClick={() => handleMarker(anchor.id)}
            aria-label={'第 ' + anchor.order + ' 站 ' + anchor.name + '，海拔 ' + elevationText(anchor.elevationM) + ' 米'}
            aria-pressed={selected === anchor.id}
          >
            <span className="gw-marker__dot" aria-hidden="true" />
            <span className="gw-marker__label">
              <span className="gw-marker__name">{anchor.name}</span>
              <span className="gw-marker__alt">{elevationText(anchor.elevationM)} m</span>
            </span>
          </button>
        ))}
      </div>
      {attribution && (
        <div className="gw-attribution" aria-hidden="true">
          卫星影像 © Esri, Maxar, Earthstar Geographics · 高程 SRTM / AWS Terrain Tiles
        </div>
      )}
      {!ready && !error && (
        <div className="gw-loading" role="status" aria-live="polite">
          <span className="gw-loading__dot" aria-hidden="true" />
          <span>正在铺展泰山实景…</span>
        </div>
      )}
      {error && (
        <div className="gw-error" role="alert">
          <strong>泰山实景世界未能启动</strong>
          <p>{error}</p>
        </div>
      )}
    </div>
  )
}




