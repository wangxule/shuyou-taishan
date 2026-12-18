import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Line2 } from 'three/addons/lines/Line2.js'
import { LineGeometry } from 'three/addons/lines/LineGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { ArrowRight, X } from 'lucide-react'
import { fmtFixed, fmtInt } from './data'
import type { WorldStats } from './data'
import { lonLatToLocal, resolveOrigin, sampleTerrainAtLonLat, terrainFrame } from './geo'
import { isPilotId } from './pilots'
import type { TerrainCorners } from './useV2Data'
import type { Landmark, PilotId, RouteLine, TerrainData, WorldData } from './types'

type WorldViewId = 'full' | 'trail' | 'summit'
const WORLD_VIEWS: Array<{ id: WorldViewId; label: string }> = [
  { id: 'full', label: '全山' },
  { id: 'trail', label: '红门御道' },
  { id: 'summit', label: '岱顶' },
]
const KEY_LABEL_IDS = new Set(['yuhuangding', 'nantianmen', 'zhongtianmen'])
const elevText = (value: number): string => (Number.isInteger(value) ? String(value) : value.toFixed(1))

interface Marker {
  id: string
  name: string
  order: number
  chapter: string
  type: string
  pilot: boolean
  x: number
  y: number
  z: number
  elevationM: number
}

interface ViewDef {
  position: THREE.Vector3
  target: THREE.Vector3
  fov: number
}

interface WorldRuntime {
  setView: (id: WorldViewId) => void
}

interface TerrainWorldProps {
  world: WorldData
  terrain: TerrainData
  landmarks: Landmark[]
  routeLine: RouteLine | null
  terrainCorners: TerrainCorners | null
  stats: WorldStats
  onOpenPilot: (id: PilotId) => void
}

const RAMP_HEX = ['#17322e', '#214238', '#33523f', '#506349', '#7b7652', '#a58e5d', '#cbb27b', '#ead8ac']

function buildTerrainGeometry(terrain: TerrainData, world: WorldData, corners: TerrainCorners | null): THREE.BufferGeometry {
  const { width, height, heights, bbox } = terrain
  const count = width * height
  const positions = new Float32Array(count * 3)
  const colors = new Float32Array(count * 3)
  const indices = new Uint32Array((width - 1) * (height - 1) * 6)
  const origin = resolveOrigin(world)
  const stops = RAMP_HEX.map((hex) => new THREE.Color(hex))
  const lut = new Float32Array(256 * 3)
  for (let i = 0; i < 256; i++) {
    const scaled = (i / 255) * (stops.length - 1)
    const a = Math.min(stops.length - 2, Math.floor(scaled))
    const f = scaled - a
    const c = stops[a].clone().lerp(stops[a + 1], f)
    lut[i * 3] = c.r
    lut[i * 3 + 1] = c.g
    lut[i * 3 + 2] = c.b
  }
  const range = Math.max(1, terrain.maxElevation - terrain.minElevation)
  for (let row = 0; row < height; row++) {
    const v = (row + 0.5) / height
    let lat = 0
    let lon0 = 0
    let lonSpan = 0
    if (!corners) {
      lat = bbox.latMax - v * (bbox.latMax - bbox.latMin)
      lon0 = bbox.lonMin
      lonSpan = bbox.lonMax - bbox.lonMin
    }
    for (let col = 0; col < width; col++) {
      const i = row * width + col
      const u = (col + 0.5) / width
      let x: number
      let z: number
      if (corners) {
        const w00 = (1 - u) * (1 - v)
        const w10 = u * (1 - v)
        const w01 = (1 - u) * v
        const w11 = u * v
        x = corners.nw[0] * w00 + corners.ne[0] * w10 + corners.sw[0] * w01 + corners.se[0] * w11
        z = corners.nw[1] * w00 + corners.ne[1] * w10 + corners.sw[1] * w01 + corners.se[1] * w11
      } else {
        const pair = lonLatToLocal(lat, lon0 + u * lonSpan, origin)
        x = pair[0]
        z = pair[1]
      }
      const elevation = heights[i]
      positions[i * 3] = x
      positions[i * 3 + 1] = elevation
      positions[i * 3 + 2] = z
      const t = Math.max(0, Math.min(1, (elevation - terrain.minElevation) / range))
      const li = Math.round(t * 255) * 3
      colors[i * 3] = lut[li]
      colors[i * 3 + 1] = lut[li + 1]
      colors[i * 3 + 2] = lut[li + 2]
    }
  }
  let p = 0
  for (let row = 0; row < height - 1; row++) {
    for (let col = 0; col < width - 1; col++) {
      const a = row * width + col
      const b = a + 1
      const c = a + width
      const d = c + 1
      indices[p++] = a
      indices[p++] = c
      indices[p++] = b
      indices[p++] = b
      indices[p++] = c
      indices[p++] = d
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geometry.setIndex(new THREE.BufferAttribute(indices, 1))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  return geometry
}

function applyContourShader(material: THREE.MeshStandardMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying float vElevation;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvElevation = position.y;',
    )
    shader.fragmentShader = 'varying float vElevation;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      [
        '#include <color_fragment>',
        'float contourW = fwidth(vElevation);',
        'float contourD = abs(fract(vElevation / 100.0 + 0.5) - 0.5) * 100.0;',
        'float contourLine = 1.0 - smoothstep(0.0, max(contourW * 1.6, 3.0), contourD);',
        'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.82, 0.58), contourLine * 0.2);',
      ].join('\n'),
    )
  }
  material.customProgramCacheKey = () => 'v2-terrain-contour'
}

function makeRouteLine(points: number[][], lift: number): LineGeometry {
  const positions: number[] = []
  for (const p of points) {
    positions.push(p[0], p[1] + lift, p[2])
  }
  const geometry = new LineGeometry()
  geometry.setPositions(positions)
  return geometry
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (!mesh.isMesh && !(node as THREE.Line).isLine) return
    mesh.geometry?.dispose()
    const material = mesh.material
    const list = Array.isArray(material) ? material : material ? [material] : []
    for (const item of list) {
      for (const value of Object.values(item)) {
        if (value && typeof value === 'object' && (value as THREE.Texture).isTexture) (value as THREE.Texture).dispose()
      }
      item.dispose()
    }
  })
}

/** 1:1 world viewer: DEM in metres, UTM landmarks, route centerline and a live depth-correct scale bar. */
export function TerrainWorld({ world, terrain, landmarks, routeLine, terrainCorners, stats, onOpenPilot }: TerrainWorldProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const runtimeRef = useRef<WorldRuntime | null>(null)
  const markerRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const scaleBarRef = useRef<HTMLSpanElement>(null)
  const scaleTextRef = useRef<HTMLSpanElement>(null)
  const compassRef = useRef<HTMLSpanElement>(null)
  const selectedRef = useRef<string | null>(null)
  const showAllRef = useRef(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [activeView, setActiveView] = useState<WorldViewId | null>('full')
  const [sceneError, setSceneError] = useState<string | null>(null)

  const markers = useMemo<Marker[]>(() => {
    if (!world) return []
    const origin = resolveOrigin(world)
    return [...landmarks]
      .sort((a, b) => a.order - b.order)
      .map((landmark) => {
        const [x, z] = lonLatToLocal(landmark.lat, landmark.lon, origin)
        const sampled = sampleTerrainAtLonLat(terrain, landmark.lat, landmark.lon)
        const elevationM = landmark.elevationM ?? landmark.altitude_m ?? sampled ?? 0
        return {
          id: landmark.id,
          name: landmark.name,
          order: landmark.order,
          chapter: landmark.chapter ?? '',
          type: landmark.type ?? '',
          pilot: Boolean(landmark.pilot),
          x,
          y: sampled ?? elevationM,
          z,
          elevationM,
        }
      })
  }, [landmarks, terrain, world])

  useEffect(() => {
    selectedRef.current = selectedId
  }, [selectedId])
  useEffect(() => {
    showAllRef.current = showAll
  }, [showAll])
  useEffect(() => {
    if (!selectedId) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedId(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedId])

  useEffect(() => {
    const container = canvasRef.current
    if (!container) return
    let disposed = false
    let raf = 0
    let renderer: THREE.WebGLRenderer | null = null
    let geometry: THREE.BufferGeometry | null = null
    let contourMaterial: THREE.MeshStandardMaterial | null = null
    const lineMaterials: LineMaterial[] = []
    let resizeObserver: ResizeObserver | null = null
    let removeKeyListener: (() => void) | null = null

    try {
      const frame = terrainFrame(world)
      const stage = stageRef.current
      if (!stage) return
      const width = Math.max(1, container.clientWidth || stage.clientWidth)
      const height = Math.max(1, container.clientHeight || stage.clientHeight)

      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
        logarithmicDepthBuffer: true,
      })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
      renderer.setSize(width, height, false)
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.02
      renderer.domElement.style.width = '100%'
      renderer.domElement.style.height = '100%'
      renderer.domElement.style.display = 'block'
      renderer.domElement.setAttribute('aria-label', '1:1 泰山地形三维视图，拖动旋转，滚轮缩放')
      container.appendChild(renderer.domElement)

      const scene = new THREE.Scene()
      scene.fog = new THREE.Fog(0x0a1315, frame.spanX * 1.15, frame.spanX * 2.6)
      const camera = new THREE.PerspectiveCamera(34, width / height, 20, 140000)
      const orbit = new OrbitControls(camera, renderer.domElement)
      orbit.enableDamping = true
      orbit.dampingFactor = 0.08
      orbit.rotateSpeed = 0.62
      orbit.zoomSpeed = 0.85
      orbit.panSpeed = 0.7
      orbit.screenSpacePanning = false
      orbit.minDistance = 500
      orbit.maxDistance = 70000
      orbit.maxPolarAngle = Math.PI * 0.495
      orbit.target.set(frame.centerX, 500, frame.centerZ)

      geometry = buildTerrainGeometry(terrain, world, terrainCorners)
      contourMaterial = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.93,
        metalness: 0.02,
      })
      applyContourShader(contourMaterial)
      const terrainMesh = new THREE.Mesh(geometry, contourMaterial)
      terrainMesh.frustumCulled = false
      scene.add(terrainMesh)

      const hemi = new THREE.HemisphereLight(0xc5d9dc, 0x1b251f, 1.15)
      scene.add(hemi)
      const sun = new THREE.DirectionalLight(0xffe4bd, 2.5)
      sun.position.set(frame.centerX - frame.spanX * 0.42, 16500, frame.centerZ + frame.spanZ * 0.32)
      sun.target.position.set(frame.centerX, 500, frame.centerZ)
      scene.add(sun)
      scene.add(sun.target)

      const routeGroup = new THREE.Group()
      if (routeLine && routeLine.points.length > 1) {
        const glowGeometry = makeRouteLine(routeLine.points, 26)
        const mainGeometry = makeRouteLine(routeLine.points, 26)
        const glowMaterial = new LineMaterial({
          color: 0xd9a75f,
          linewidth: 7,
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
        })
        const mainMaterial = new LineMaterial({
          color: 0xffdc96,
          linewidth: 2.1,
          transparent: true,
          opacity: 0.96,
        })
        glowMaterial.resolution.set(width, height)
        mainMaterial.resolution.set(width, height)
        lineMaterials.push(glowMaterial, mainMaterial)
        routeGroup.add(new Line2(glowGeometry, glowMaterial))
        routeGroup.add(new Line2(mainGeometry, mainMaterial))
      }
      scene.add(routeGroup)

      const views: Record<WorldViewId, ViewDef> = {
        full: {
          position: new THREE.Vector3(
            frame.centerX + frame.spanX * 0.16,
            frame.spanX * 0.39,
            frame.centerZ + frame.spanZ * 0.68,
          ),
          target: new THREE.Vector3(frame.centerX, 420, frame.centerZ - frame.spanZ * 0.04),
          fov: 34,
        },
        trail: {
          position: new THREE.Vector3(frame.centerX + 4300, 7800, frame.centerZ + 11400),
          target: new THREE.Vector3(-1180, 640, -2950),
          fov: 34,
        },
        summit: {
          position: new THREE.Vector3(600, 3300, -3900),
          target: new THREE.Vector3(-1870, 1350, -6350),
          fov: 36,
        },
      }
      const initial = views.full
      camera.position.copy(initial.position)
      orbit.target.copy(initial.target)
      camera.fov = initial.fov
      camera.updateProjectionMatrix()
      orbit.update()

      interface CameraTween {
        start: number
        fromPos: THREE.Vector3
        toPos: THREE.Vector3
        fromTarget: THREE.Vector3
        toTarget: THREE.Vector3
        fromFov: number
        toFov: number
      }
      let tween: CameraTween | null = null
      const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

      const applyView = (id: WorldViewId) => {
        const view = views[id]
        if (!view) return
        tween = {
          start: performance.now(),
          fromPos: camera.position.clone(),
          toPos: view.position.clone(),
          fromTarget: orbit.target.clone(),
          toTarget: view.target.clone(),
          fromFov: camera.fov,
          toFov: view.fov,
        }
      }
      const onControlStart = () => {
        tween = null
        setActiveView(null)
      }
      orbit.addEventListener('start', onControlStart)
      runtimeRef.current = {
        setView: (id) => {
          setActiveView(id)
          applyView(id)
        },
      }

      const size = { w: width, h: height }
      const resize = () => {
        const w = Math.max(1, container.clientWidth)
        const h = Math.max(1, container.clientHeight)
        if (w === size.w && h === size.h) return
        size.w = w
        size.h = h
        renderer?.setSize(w, h, false)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
        for (const material of lineMaterials) material.resolution.set(w, h)
      }
      resizeObserver = new ResizeObserver(resize)
      resizeObserver.observe(container)

      const projected = new THREE.Vector3()
      const north0 = new THREE.Vector3()
      const north1 = new THREE.Vector3()
      const niceLengths = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000]
      let lastScaleText = ''
      let lastCompass = Number.NaN

      const updateOverlay = () => {
        const w = size.w
        const h = size.h
        const placed: Array<[number, number, number, number]> = []
        const shown = new Set<string>()
        const selected = selectedRef.current
        const showAllNow = showAllRef.current
        const candidates: Array<{ marker: Marker; px: number; py: number }> = []
        for (const marker of markers) {
          const el = markerRefs.current[marker.id]
          if (!el) continue
          projected.set(marker.x, marker.y + 14, marker.z).project(camera)
          const onScreen = projected.z > -1 && projected.z < 1 && Math.abs(projected.x) < 1.08 && Math.abs(projected.y) < 1.08
          if (!onScreen) {
            el.style.visibility = 'hidden'
            continue
          }
          const px = (projected.x * 0.5 + 0.5) * w
          const py = (-projected.y * 0.5 + 0.5) * h
          el.style.visibility = 'visible'
          el.style.transform = 'translate3d(' + px.toFixed(1) + 'px,' + py.toFixed(1) + 'px,0)'
          candidates.push({ marker, px, py })
        }
        const labelCandidates = candidates.filter(
          (item) => showAllNow || selected === item.marker.id || item.marker.pilot || KEY_LABEL_IDS.has(item.marker.id),
        )
        labelCandidates.sort((a, b) => {
          const sa = selected === a.marker.id ? -1 : 0
          const sb = selected === b.marker.id ? -1 : 0
          if (sa !== sb) return sa - sb
          if (a.marker.pilot !== b.marker.pilot) return a.marker.pilot ? -1 : 1
          return a.marker.order - b.marker.order
        })
        for (const item of labelCandidates) {
          const labelWidth = Math.min(205, item.marker.name.length * 15 + 48)
          const left = item.px + 11
          const top = item.py - 20
          const right = left + labelWidth
          const bottom = item.py + 8
          let overlaps = false
          for (const [l, t, r, b] of placed) {
            if (left < r && right > l && top < b && bottom > t) {
              overlaps = true
              break
            }
          }
          if (!overlaps || selected === item.marker.id) {
            shown.add(item.marker.id)
            placed.push([left, top, right, bottom])
          }
        }
        for (const item of candidates) {
          const el = markerRefs.current[item.marker.id]
          if (el) el.classList.toggle('is-label-hidden', !shown.has(item.marker.id))
        }

        // Scale bar: metres per CSS pixel at the orbit target depth.
        const distance = camera.position.distanceTo(orbit.target)
        const metresPerPixel = (2 * distance * Math.tan((camera.fov * Math.PI) / 360)) / h
        let chosen = niceLengths[0]
        for (const value of niceLengths) {
          if (value / metresPerPixel <= 150) chosen = value
        }
        const barPx = Math.max(24, Math.min(150, chosen / metresPerPixel))
        const scaleText = chosen >= 1000 ? chosen / 1000 + ' km' : chosen + ' m'
        if (scaleBarRef.current) scaleBarRef.current.style.width = barPx.toFixed(0) + 'px'
        if (scaleTextRef.current && scaleText !== lastScaleText) {
          scaleTextRef.current.textContent = scaleText
          lastScaleText = scaleText
        }

        // North needle: project a point 1 km north of the orbit target.
        north0.copy(orbit.target).project(camera)
        north1.set(orbit.target.x, orbit.target.y, orbit.target.z - 1000).project(camera)
        const angle = Math.atan2((north1.x - north0.x) * w, -(north1.y - north0.y) * h)
        if (compassRef.current && Math.abs(angle - lastCompass) > 0.002) {
          compassRef.current.style.transform = 'rotate(' + angle.toFixed(4) + 'rad)'
          lastCompass = angle
        }
      }

      const animate = (now: number) => {
        if (disposed) return
        raf = requestAnimationFrame(animate)
        if (tween) {
          const t = Math.min(1, (now - tween.start) / 950)
          const k = ease(t)
          camera.position.lerpVectors(tween.fromPos, tween.toPos, k)
          orbit.target.lerpVectors(tween.fromTarget, tween.toTarget, k)
          camera.fov = tween.fromFov + (tween.toFov - tween.fromFov) * k
          camera.updateProjectionMatrix()
          if (t >= 1) tween = null
        }
        orbit.update()
        updateOverlay()
        renderer?.render(scene, camera)
      }
      raf = requestAnimationFrame(animate)

      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') setSelectedId(null)
      }
      window.addEventListener('keydown', onKeyDown)
      removeKeyListener = () => window.removeEventListener('keydown', onKeyDown)
      setSceneError(null)

      return () => {
        disposed = true
        if (raf) cancelAnimationFrame(raf)
        resizeObserver?.disconnect()
        removeKeyListener?.()
        orbit.removeEventListener('start', onControlStart)
        orbit.dispose()
        runtimeRef.current = null
        if (routeGroup) scene.remove(routeGroup)
        disposeObject(scene)
        geometry?.dispose()
        contourMaterial?.dispose()
        for (const material of lineMaterials) material.dispose()
        renderer?.dispose()
        renderer?.forceContextLoss()
        if (renderer && renderer.domElement.parentElement === container) container.removeChild(renderer.domElement)
      }
    } catch (error) {
      setSceneError(error instanceof Error ? error.message : String(error))
      disposed = true
      if (raf) cancelAnimationFrame(raf)
      resizeObserver?.disconnect()
      runtimeRef.current = null
      if (geometry) geometry.dispose()
      if (contourMaterial) contourMaterial.dispose()
      for (const material of lineMaterials) material.dispose()
      if (renderer) {
        renderer.dispose()
        if (renderer.domElement.parentElement === container) container.removeChild(renderer.domElement)
      }
    }
  }, [world, terrain, landmarks, routeLine, terrainCorners])

  const selectedMarker = selectedId ? markers.find((marker) => marker.id === selectedId) ?? null : null
  const openPilot = (id: string) => {
    if (isPilotId(id)) onOpenPilot(id)
  }

  return (
    <div className="v2-world" ref={stageRef}>
      <div className="v2-world__canvas" ref={canvasRef} />
      <div className="v2-world__shade" aria-hidden="true" />
      <div className="v2-world__labels">
        {markers.map((marker) => (
          <button
            key={marker.id}
            type="button"
            ref={(el) => {
              markerRefs.current[marker.id] = el
            }}
            className={
              'v2-marker' +
              (marker.pilot ? ' v2-marker--pilot' : '') +
              (selectedId === marker.id ? ' is-selected' : '')
            }
            onClick={() => setSelectedId(marker.id)}
            aria-label={marker.name + '，海拔 ' + Math.round(marker.elevationM) + ' 米'}
            aria-pressed={selectedId === marker.id}
          >
            <span className="v2-marker__dot" aria-hidden="true" />
            <span className="v2-marker__label">
              <span className="v2-marker__name">{marker.name}</span>
              <span className="v2-marker__alt">{elevText(marker.elevationM)} m</span>
            </span>
          </button>
        ))}
      </div>
      <div className="v2-world__top">
        <div className="v2-world__views" role="group" aria-label="地形视角">
          {WORLD_VIEWS.map((view) => (
            <button
              key={view.id}
              type="button"
              className={'v2-viewbtn' + (activeView === view.id ? ' is-active' : '')}
              onClick={() => runtimeRef.current?.setView(view.id)}
            >
              {view.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={'v2-viewbtn v2-viewbtn--ghost' + (showAll ? ' is-active' : '')}
          onClick={() => setShowAll((value) => !value)}
          aria-pressed={showAll}
          title="站名会按屏幕自动避让"
        >
          {showAll ? '收起站名' : '展开全部站名'}
        </button>
      </div>
      <div className="v2-world__stats">
        <div>
          <span>地形范围 · UTM</span>
          <strong>
            {fmtFixed(stats.spanX / 1000)} × {fmtFixed(stats.spanZ / 1000)}
            <small> km</small>
          </strong>
        </div>
        <div>
          <span>玉皇顶 · 官方控制点</span>
          <strong>
            {fmtFixed(stats.summitElevM, 1)}
            <small> m</small>
          </strong>
        </div>
        <div>
          <span>DEM 高程</span>
          <strong>
            {fmtInt(stats.demMin)}–{fmtInt(stats.demMax)}
            <small> m</small>
          </strong>
        </div>
        <div>
          <span>垂直夸张</span>
          <strong>
            1.00<small> ×</small>
          </strong>
        </div>
      </div>
      <div className="v2-world__legend" aria-hidden="true">
        <span className="v2-world__legend-label">低</span>
        <span className="v2-world__ramp" />
        <span className="v2-world__legend-label">高</span>
        <span className="v2-world__legend-num">
          {fmtInt(stats.demMin)}–{fmtInt(stats.demMax)} m
        </span>
      </div>
      <div className="v2-world__scale">
        <span className="v2-world__scale-note">视点深度</span>
        <span className="v2-world__scale-bar">
          <span ref={scaleBarRef} />
        </span>
        <span className="v2-world__scale-text" ref={scaleTextRef}>
          —
        </span>
      </div>
      <div className="v2-world__compass" aria-hidden="true">
        <span className="v2-world__compass-needle" ref={compassRef}>
          <i />
          <b>N</b>
        </span>
      </div>
      <div className="v2-world__hint">拖动旋转 · 滚轮缩放 · 右键平移 · 点击站点查看</div>
      {selectedMarker && (
        <aside className="v2-world__card" aria-live="polite">
          <button className="v2-world__card-close" type="button" onClick={() => setSelectedId(null)} aria-label="关闭站点卡">
            <X size={14} />
          </button>
          <p className="v2-world__card-kicker">
            {selectedMarker.pilot ? 'M1 样板 · ' : ''}第 {selectedMarker.order} 站 · {selectedMarker.chapter}
          </p>
          <h3>{selectedMarker.name}</h3>
          <p className="v2-world__card-meta">
            {selectedMarker.type} · 海拔 {elevText(selectedMarker.elevationM)} m
          </p>
          {selectedMarker.pilot && (
            <button className="btn btn--gold v2-world__card-btn" type="button" onClick={() => openPilot(selectedMarker.id)}>
              在样板检视台打开 <ArrowRight size={14} />
            </button>
          )}
        </aside>
      )}
      {sceneError && (
        <div className="v2-world__error" role="alert">
          <strong>三维视图初始化失败</strong>
          <p>{sceneError}</p>
        </div>
      )}
    </div>
  )
}
