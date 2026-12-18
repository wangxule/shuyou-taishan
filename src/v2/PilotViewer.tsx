import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { ChevronDown, ChevronLeft, ChevronRight, RotateCcw, RotateCw } from 'lucide-react'
import { resolveAssetPath } from './data'
import { PilotPending } from './PilotPending'
import type { PilotDef } from './pilots'
import type { LayoutCamera, PilotId, PilotLayout } from './types'

export interface PilotRuntimeStats {
  triangles: number
  meshes: number
  materials: number
  gridStepM: number
  sizeM: [number, number, number]
}

interface PilotViewerProps {
  pilotId: PilotId
  layout: PilotLayout
  def: PilotDef
  onRuntimeStats: (stats: PilotRuntimeStats | null) => void
  /** Layout camera used for the first frame instead of layout.defaultCamera. */
  initialCamera?: string
  /** Request another layout camera; bump seq to repeat the same request. */
  cameraRequest?: { id: string; seq: number } | null
  /** Called whenever the active layout camera changes. */
  onCameraChange?: (id: string) => void
  /** Pre-fetched GLB bytes; when absent the viewer fetches layout.glb itself. */
  glbBuffer?: ArrayBuffer | null
  /** Hide the built-in title bar and camera menu so a host view can supply its own chrome. */
  hideChrome?: boolean
}

interface CameraTween {
  start: number
  fromPos: THREE.Vector3
  toPos: THREE.Vector3
  fromTarget: THREE.Vector3
  toTarget: THREE.Vector3
  fromFov: number
  toFov: number
}

interface ViewportRuntime {
  goToCamera: (id: string) => void
  goToDefault: () => void
  setAutoRotate: (value: boolean) => void
  setInteriorAtmosphere: (active: boolean) => void
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh & { isLine?: boolean; isLineSegments?: boolean; isPoints?: boolean; isSprite?: boolean }
    if (!mesh.isMesh && !mesh.isLine && !mesh.isLineSegments && !mesh.isPoints && !mesh.isSprite) return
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

function isInteriorCamera(camera: LayoutCamera): boolean {
  return camera.id === 'interior' || /interior|deity/.test(camera.id) || /室内|殿内|神像/.test(camera.name ?? '')
}

function displayLayoutName(layout: PilotLayout, def: PilotDef): string {
  const cleaned = (layout.name ?? '')
    .replace(/\bM1\b/g, '')
    .replace(/样板/g, '精雕')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s*·\s*·\s*/g, ' · ')
    .replace(/\s*·\s*$/, '')
    .trim()
  return cleaned || def.name + ' · 1:1 精雕'
}

function niceStep(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return 10
  const exponent = Math.floor(Math.log10(raw))
  const fraction = raw / 10 ** exponent
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10
  return nice * 10 ** exponent
}

function makeGroundTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const gradient = ctx.createRadialGradient(128, 128, 8, 128, 128, 128)
    gradient.addColorStop(0, 'rgba(35, 52, 47, 0.92)')
    gradient.addColorStop(0.42, 'rgba(22, 36, 34, 0.8)')
    gradient.addColorStop(0.75, 'rgba(12, 22, 22, 0.34)')
    gradient.addColorStop(1, 'rgba(10, 18, 20, 0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 256, 256)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function canvasTexture(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx) paint(ctx)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function makeHaloTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (ctx) => {
    const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
    gradient.addColorStop(0, 'rgba(255, 246, 222, 1)')
    gradient.addColorStop(0.18, 'rgba(255, 228, 174, 0.72)')
    gradient.addColorStop(0.42, 'rgba(255, 198, 112, 0.28)')
    gradient.addColorStop(0.72, 'rgba(255, 172, 80, 0.08)')
    gradient.addColorStop(1, 'rgba(255, 160, 70, 0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 256, 256)
  })
}

function makeShaftTexture(): THREE.CanvasTexture {
  return canvasTexture(128, 512, (ctx) => {
    const vertical = ctx.createLinearGradient(0, 0, 0, 512)
    vertical.addColorStop(0, 'rgba(255, 232, 184, 0)')
    vertical.addColorStop(0.12, 'rgba(255, 232, 184, 0.6)')
    vertical.addColorStop(0.48, 'rgba(255, 224, 168, 0.34)')
    vertical.addColorStop(1, 'rgba(255, 214, 146, 0)')
    ctx.fillStyle = vertical
    ctx.fillRect(0, 0, 128, 512)
    ctx.globalCompositeOperation = 'destination-in'
    const horizontal = ctx.createLinearGradient(0, 0, 128, 0)
    horizontal.addColorStop(0, 'rgba(0, 0, 0, 0)')
    horizontal.addColorStop(0.34, 'rgba(0, 0, 0, 0.82)')
    horizontal.addColorStop(0.66, 'rgba(0, 0, 0, 0.82)')
    horizontal.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = horizontal
    ctx.fillRect(0, 0, 128, 512)
  })
}

function makeSmokeTexture(): THREE.CanvasTexture {
  return canvasTexture(64, 64, (ctx) => {
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    gradient.addColorStop(0, 'rgba(255, 244, 224, 0.62)')
    gradient.addColorStop(0.45, 'rgba(255, 240, 216, 0.28)')
    gradient.addColorStop(1, 'rgba(255, 236, 208, 0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 64, 64)
  })
}

function makeMoteTexture(): THREE.CanvasTexture {
  return canvasTexture(32, 32, (ctx) => {
    const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16)
    gradient.addColorStop(0, 'rgba(255, 247, 224, 1)')
    gradient.addColorStop(0.35, 'rgba(255, 234, 190, 0.65)')
    gradient.addColorStop(1, 'rgba(255, 224, 160, 0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 32, 32)
  })
}

interface SmokeSeed { age: number; life: number; x: number; z: number; rise: number; phase: number; drift: number }
interface MoteSeed { x: number; y: number; z: number; phase: number; speed: number; amp: number }
interface AtmosphereState {
  group: THREE.Group
  materials: Array<{ material: THREE.Material; base: number }>
  light: THREE.PointLight
  lightBase: number
  smoke: THREE.Points
  smokeSeeds: SmokeSeed[]
  smokePositions: Float32Array
  smokeColors: Float32Array
  motes: THREE.Points
  moteSeeds: MoteSeed[]
  motePositions: Float32Array
  anchor: THREE.Vector3
  strength: number
  target: number
}

/** Pilot model stage: loads the real GLB at 1 unit = 1 m, moves through layout.cameras and orbits freely. */
export function PilotViewer({
  pilotId,
  layout,
  def,
  onRuntimeStats,
  initialCamera,
  cameraRequest,
  onCameraChange,
  glbBuffer,
  hideChrome = false,
}: PilotViewerProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const runtimeRef = useRef<ViewportRuntime | null>(null)
  const onCameraChangeRef = useRef(onCameraChange)
  onCameraChangeRef.current = onCameraChange
  const [nonce, setNonce] = useState(0)
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading')
  const [progress, setProgress] = useState<number | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [activeCamera, setActiveCamera] = useState<string | null>(null)
  const [autoRotate, setAutoRotate] = useState(false)
  const [gridStep, setGridStep] = useState<number | null>(null)
  const [camMenuOpen, setCamMenuOpen] = useState(false)

  const glbPath = (layout.glb || 'v2/models/pilots/' + pilotId + '.glb').replace(/^\/+/, '')
  const layoutPath = 'v2/layout/' + pilotId + '.json'
  const cameras = (layout.cameras ?? []).filter(
    (camera: LayoutCamera) =>
      camera &&
      Array.isArray(camera.position) &&
      camera.position.length >= 3 &&
      Array.isArray(camera.target) &&
      camera.target.length >= 3,
  )

  const activeCameraDef = activeCamera ? cameras.find((camera) => camera.id === activeCamera) ?? null : null
  const interiorActive = Boolean(activeCameraDef && isInteriorCamera(activeCameraDef))

  useEffect(() => {
    if (activeCamera) onCameraChangeRef.current?.(activeCamera)
  }, [activeCamera])

  useEffect(() => {
    if (!cameraRequest || cameraRequest.seq <= 0 || status !== 'ready') return
    runtimeRef.current?.goToCamera(cameraRequest.id)
  }, [cameraRequest, status])

  useEffect(() => {
    runtimeRef.current?.setAutoRotate(autoRotate)
  }, [autoRotate])

  useEffect(() => {
    runtimeRef.current?.setInteriorAtmosphere(interiorActive)
  }, [interiorActive])

  useEffect(() => {
    if (!camMenuOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCamMenuOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [camMenuOpen])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let disposed = false
    let raf = 0
    let renderer: THREE.WebGLRenderer | null = null
    let orbit: OrbitControls | null = null
    let scene: THREE.Scene | null = null
    let camera: THREE.PerspectiveCamera | null = null
    let envRT: THREE.WebGLRenderTarget | null = null
    let resizeObserver: ResizeObserver | null = null
    let tween: CameraTween | null = null
    let needsRender = true
    let gridStepValue = 10
    let fallbackCamera: { position: [number, number, number]; target: [number, number, number]; fov: number } | null = null
    let atmosphere: AtmosphereState | null = null
    let atmosphereActive = false
    let lastTick = performance.now()

    setStatus('loading')
    setProgress(null)
    setErrorMessage(null)
    setGridStep(null)
    setActiveCamera(null)
    setAutoRotate(false)
    onRuntimeStats(null)

    const defaultCamera = cameras.find((camera) => camera.id === layout.defaultCamera) ?? cameras[0] ?? null
    const initialCameraDef = cameras.find((camera) => camera.id === initialCamera) ?? defaultCamera

    try {
      const width = Math.max(1, host.clientWidth)
      const height = Math.max(1, host.clientHeight)
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
      renderer.setSize(width, height, false)
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 0.94
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = THREE.PCFShadowMap
      renderer.domElement.style.width = '100%'
      renderer.domElement.style.height = '100%'
      renderer.domElement.style.display = 'block'
      renderer.domElement.setAttribute('aria-label', def.name + ' 1:1 三维视图，拖动旋转，滚轮缩放')
      host.appendChild(renderer.domElement)

      scene = new THREE.Scene()
      camera = new THREE.PerspectiveCamera(initialCameraDef?.fov ?? 42, width / height, 0.2, 30000)
      orbit = new OrbitControls(camera, renderer.domElement)
      orbit.enableDamping = true
      orbit.dampingFactor = 0.08
      orbit.rotateSpeed = 0.72
      orbit.zoomSpeed = 0.9
      orbit.panSpeed = 0.8
      // OrbitControls clamps to its limits on every update; widen the limits so that every
      // layout camera (including low-angle / close-up interior cameras) is reachable exactly.
      const cameraSpheres = cameras.map((cam) => {
        const dx = cam.position[0] - cam.target[0]
        const dy = cam.position[1] - cam.target[1]
        const dz = cam.position[2] - cam.target[2]
        const radius = Math.hypot(dx, dy, dz) || 1
        const polar = Math.acos(Math.max(-1, Math.min(1, dy / radius)))
        return { radius, polar }
      })
      const minCameraRadius = cameraSpheres.length ? Math.min(...cameraSpheres.map((item) => item.radius)) : null
      const maxCameraRadius = cameraSpheres.length ? Math.max(...cameraSpheres.map((item) => item.radius)) : null
      const maxCameraPolar = cameraSpheres.length ? Math.max(...cameraSpheres.map((item) => item.polar)) : null
      const orbitMinDistance = Math.min(
        layout.orbit && Number.isFinite(layout.orbit.minDistance) ? (layout.orbit.minDistance as number) : 1,
        minCameraRadius !== null ? minCameraRadius * 0.95 : Infinity,
      )
      const orbitMaxDistance = Math.max(
        layout.orbit && Number.isFinite(layout.orbit.maxDistance) ? (layout.orbit.maxDistance as number) : 5000,
        maxCameraRadius !== null ? maxCameraRadius * 1.05 : 5000,
      )
      const orbitMaxPolar = Math.max(
        Math.PI * 0.495,
        maxCameraPolar !== null ? Math.min(Math.PI - 0.02, maxCameraPolar + 0.03) : 0,
      )
      orbit.maxPolarAngle = orbitMaxPolar
      orbit.minDistance = orbitMinDistance
      orbit.maxDistance = orbitMaxDistance

      const hemi = new THREE.HemisphereLight(0xdde8e4, 0x24231d, 0.68)
      scene.add(hemi)
      const sun = new THREE.DirectionalLight(0xffe8c8, 2.1)
      sun.castShadow = true
      scene.add(sun)
      scene.add(sun.target)
      const rim = new THREE.DirectionalLight(0xa6c4ce, 0.38)
      rim.position.set(1, 0.5, -0.8)
      scene.add(rim)

      const pmrem = new THREE.PMREMGenerator(renderer)
      const room = new RoomEnvironment()
      envRT = pmrem.fromScene(room, 0.04)
      scene.environment = envRT.texture
      scene.environmentIntensity = 0.32
      room.dispose()
      pmrem.dispose()

      if (initialCameraDef) {
        camera.position.fromArray(initialCameraDef.position)
        orbit.target.fromArray(initialCameraDef.target)
        camera.fov = initialCameraDef.fov ?? 42
        camera.updateProjectionMatrix()
        setActiveCamera(initialCameraDef.id)
      } else {
        const target = Array.isArray(layout.orbit?.target) && layout.orbit.target.length === 3
          ? new THREE.Vector3().fromArray(layout.orbit.target)
          : new THREE.Vector3()
        orbit.target.copy(target)
        camera.position.copy(target).add(new THREE.Vector3(80, 60, 110))
      }
      orbit.update()

      interface LocalCamera { id: string; position: [number, number, number]; target: [number, number, number]; fov: number }
      const startCameraTween = (cam: LocalCamera) => {
        if (!camera || !orbit) return
        tween = {
          start: performance.now(),
          fromPos: camera.position.clone(),
          toPos: new THREE.Vector3().fromArray(cam.position),
          fromTarget: orbit.target.clone(),
          toTarget: new THREE.Vector3().fromArray(cam.target),
          fromFov: camera.fov,
          toFov: cam.fov ?? 42,
        }
      }
      const snapCamera = (cam: LocalCamera) => {
        if (!camera || !orbit) return
        camera.position.fromArray(cam.position)
        orbit.target.fromArray(cam.target)
        camera.fov = cam.fov ?? 42
        camera.updateProjectionMatrix()
        orbit.update()
        needsRender = true
      }
      const onControlStart = () => {
        tween = null
        setActiveCamera(null)
        if (orbit && orbit.autoRotate) {
          orbit.autoRotate = false
          setAutoRotate(false)
        }
      }
      orbit.addEventListener('start', onControlStart)
      orbit.addEventListener('change', () => {
        needsRender = true
      })

      // 室内氛围：暖色背光、柔和光柱、香烟与微光尘粒（仅在室内机位淡入）。
      const interiorCamera = cameras.find(isInteriorCamera) ?? null
      if (interiorCamera) {
        const anchor = new THREE.Vector3().fromArray(interiorCamera.target)
        const group = new THREE.Group()
        group.visible = false
        const materials: Array<{ material: THREE.Material; base: number }> = []
        const addSprite = (texture: THREE.Texture, color: number, opacity: number, x: number, y: number, z: number, sx: number, sy: number, rotation = 0) => {
          const material = new THREE.SpriteMaterial({ map: texture, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false })
          materials.push({ material, base: opacity })
          const sprite = new THREE.Sprite(material)
          sprite.position.set(x, y, z)
          sprite.scale.set(sx, sy, 1)
          sprite.material.rotation = rotation
          group.add(sprite)
          return sprite
        }
        const haloTexture = makeHaloTexture()
        addSprite(haloTexture, 0xffc37a, 0.34, anchor.x, anchor.y + 0.2, anchor.z - 0.35, 9.6, 8.4)
        addSprite(haloTexture, 0xfff0cf, 0.2, anchor.x, anchor.y + 0.35, anchor.z - 0.2, 4.8, 4.8)
        const shaftTexture = makeShaftTexture()
        addSprite(shaftTexture, 0xffe1ae, 0.15, anchor.x - 1.7, anchor.y + 2.7, anchor.z + 0.6, 2.6, 8.4, 0.16)
        addSprite(shaftTexture, 0xffe1ae, 0.2, anchor.x - 0.15, anchor.y + 2.9, anchor.z + 0.55, 3.2, 9.2, -0.05)
        addSprite(shaftTexture, 0xffe1ae, 0.13, anchor.x + 1.8, anchor.y + 2.7, anchor.z + 0.6, 2.4, 8.0, -0.18)

        const light = new THREE.PointLight(0xffb066, 0, 26, 2)
        light.position.set(anchor.x, anchor.y + 1.5, anchor.z + 2.2)
        group.add(light)

        const smokeCount = 96
        const smokeSeeds: SmokeSeed[] = []
        const smokePositions = new Float32Array(smokeCount * 3)
        const smokeColors = new Float32Array(smokeCount * 3)
        for (let i = 0; i < smokeCount; i++) {
          smokeSeeds.push({
            age: Math.random() * 8,
            life: 5.5 + Math.random() * 5,
            x: (Math.random() - 0.5) * 0.5,
            z: (Math.random() - 0.5) * 0.3,
            rise: 0.26 + Math.random() * 0.4,
            phase: Math.random() * Math.PI * 2,
            drift: 0.14 + Math.random() * 0.22,
          })
        }
        const smokeGeometry = new THREE.BufferGeometry()
        smokeGeometry.setAttribute('position', new THREE.BufferAttribute(smokePositions, 3))
        smokeGeometry.setAttribute('color', new THREE.BufferAttribute(smokeColors, 3))
        const smokeMaterial = new THREE.PointsMaterial({
          map: makeSmokeTexture(),
          size: 0.42,
          sizeAttenuation: true,
          transparent: true,
          opacity: 0.6,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          vertexColors: true,
          toneMapped: false,
        })
        materials.push({ material: smokeMaterial, base: 0.6 })
        const smoke = new THREE.Points(smokeGeometry, smokeMaterial)
        smoke.frustumCulled = false
        smoke.renderOrder = 3
        group.add(smoke)

        const moteCount = 110
        const moteSeeds: MoteSeed[] = []
        const motePositions = new Float32Array(moteCount * 3)
        const moteColors = new Float32Array(moteCount * 3)
        for (let i = 0; i < moteCount; i++) {
          moteSeeds.push({
            x: anchor.x + (Math.random() - 0.5) * 8.5,
            y: anchor.y + 0.2 + (Math.random() - 0.5) * 4.2,
            z: anchor.z + 0.7 + (Math.random() - 0.5) * 3.6,
            phase: Math.random() * Math.PI * 2,
            speed: 0.18 + Math.random() * 0.32,
            amp: 0.12 + Math.random() * 0.34,
          })
          motePositions[i * 3] = moteSeeds[i].x
          motePositions[i * 3 + 1] = moteSeeds[i].y
          motePositions[i * 3 + 2] = moteSeeds[i].z
          const warmth = 0.55 + Math.random() * 0.45
          moteColors[i * 3] = warmth
          moteColors[i * 3 + 1] = 0.88 * warmth
          moteColors[i * 3 + 2] = 0.62 * warmth
        }
        const moteGeometry = new THREE.BufferGeometry()
        moteGeometry.setAttribute('position', new THREE.BufferAttribute(motePositions, 3))
        moteGeometry.setAttribute('color', new THREE.BufferAttribute(moteColors, 3))
        const moteMaterial = new THREE.PointsMaterial({
          map: makeMoteTexture(),
          size: 0.07,
          sizeAttenuation: true,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          vertexColors: true,
          toneMapped: false,
        })
        materials.push({ material: moteMaterial, base: 0.55 })
        const motes = new THREE.Points(moteGeometry, moteMaterial)
        motes.frustumCulled = false
        motes.renderOrder = 4
        group.add(motes)

        scene.add(group)
        atmosphere = {
          group,
          materials,
          light,
          lightBase: 24,
          smoke,
          smokeSeeds,
          smokePositions,
          smokeColors,
          motes,
          moteSeeds,
          motePositions,
          anchor,
          strength: 0,
          target: 0,
        }
      }

      runtimeRef.current = {
        goToCamera: (id: string) => {
          const cam = cameras.find((item) => item.id === id)
          if (!cam) return
          setActiveCamera(id)
          startCameraTween({
            id: cam.id,
            position: cam.position,
            target: cam.target,
            fov: cam.fov ?? 42,
          })
        },
        goToDefault: () => {
          if (defaultCamera) {
            setActiveCamera(defaultCamera.id)
            startCameraTween({
              id: defaultCamera.id,
              position: defaultCamera.position,
              target: defaultCamera.target,
              fov: defaultCamera.fov ?? 42,
            })
          } else if (fallbackCamera) {
            setActiveCamera(null)
            startCameraTween({ id: 'fallback', ...fallbackCamera })
          }
        },
        setAutoRotate: (value: boolean) => {
          if (orbit) {
            orbit.autoRotate = value
            orbit.autoRotateSpeed = 0.55
            needsRender = true
          }
        },
        setInteriorAtmosphere: (active: boolean) => {
          atmosphereActive = active
          if (atmosphere) atmosphere.target = active ? 1 : 0
        },
      }

      resizeObserver = new ResizeObserver(() => {
        if (!renderer || !camera) return
        const w = Math.max(1, host.clientWidth)
        const h = Math.max(1, host.clientHeight)
        renderer.setSize(w, h, false)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
        needsRender = true
      })
      resizeObserver.observe(host)

      const onLoaded = (root: THREE.Group) => {
        if (disposed || !scene || !camera || !orbit || !renderer) {
          disposeObject(root)
          return
        }
        root.updateMatrixWorld(true)
        const box = new THREE.Box3().setFromObject(root)
        if (box.isEmpty()) {
          setStatus('error')
          setErrorMessage('GLB 内没有可渲染的几何体。')
          disposeObject(root)
          return
        }
        const size = box.getSize(new THREE.Vector3())
        const center = box.getCenter(new THREE.Vector3())
        const span = Math.max(size.x, size.y, size.z, 1)

        let triangles = 0
        let meshes = 0
        const materialSet = new Set<THREE.Material>()
        root.traverse((node) => {
          const mesh = node as THREE.Mesh
          if (!mesh.isMesh) return
          meshes++
          mesh.castShadow = true
          mesh.receiveShadow = true
          const position = mesh.geometry.getAttribute('position')
          const count = mesh.geometry.index ? mesh.geometry.index.count : position ? position.count : 0
          triangles += Math.floor(count / 3)
          const meshMaterials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
          for (const material of meshMaterials) if (material) materialSet.add(material)
        })
        scene.add(root)

        const floorY = box.min.y - Math.max(0.05, span * 0.002)
        const groundSize = Math.max(span * 6.5, 120)
        const groundTexture = makeGroundTexture()
        const ground = new THREE.Mesh(
          new THREE.PlaneGeometry(groundSize, groundSize),
          new THREE.MeshStandardMaterial({
            map: groundTexture,
            transparent: true,
            roughness: 0.98,
            metalness: 0.0,
            depthWrite: false,
          }),
        )
        ground.rotation.x = -Math.PI / 2
        ground.position.set(center.x, floorY, center.z)
        ground.receiveShadow = true
        ground.renderOrder = -2
        scene.add(ground)

        gridStepValue = niceStep(Math.max(size.x, size.z, 8) / 8)
        const gridSpan = Math.ceil((Math.max(size.x, size.z) * 1.1) / gridStepValue) * gridStepValue
        const grid = new THREE.GridHelper(gridSpan, Math.max(2, Math.round(gridSpan / gridStepValue)), 0xc6b183, 0x667c74)
        const gridMaterial = grid.material as THREE.LineBasicMaterial
        gridMaterial.transparent = true
        gridMaterial.opacity = 0.26
        gridMaterial.depthWrite = false
        grid.position.set(center.x, floorY + Math.max(0.02, span * 0.0003), center.z)
        grid.renderOrder = -1
        scene.add(grid)
        setGridStep(gridStepValue)

        const camDistance = camera.position.distanceTo(orbit.target)
        const fogStart = Math.max(span * 1.8, camDistance * 1.6)
        scene.fog = new THREE.Fog(0x0a1314, fogStart, fogStart * 3.2 + span)

        camera.near = Math.max(0.05, span * 0.0004)
        camera.far = Math.max(span * 40, 5000)
        camera.updateProjectionMatrix()

        sun.position.copy(center).add(new THREE.Vector3(-span * 0.55, span * 1.0, span * 0.48))
        sun.target.position.copy(center)
        sun.shadow.mapSize.set(2048, 2048)
        const shadowCamera = sun.shadow.camera
        shadowCamera.left = -span * 0.9
        shadowCamera.right = span * 0.9
        shadowCamera.top = span * 0.9
        shadowCamera.bottom = -span * 0.9
        shadowCamera.near = 0.1
        shadowCamera.far = span * 4.5
        shadowCamera.updateProjectionMatrix()
        sun.shadow.bias = -0.0002
        sun.shadow.normalBias = Math.max(0.02, span * 0.0007)
        rim.position.set(center.x + span, center.y + span * 0.5, center.z - span * 0.8)
        rim.target = sun.target

        // Orbit limits were already widened to admit every layout camera and the default
        // camera was applied against those limits in setup. With no layout cameras or orbit
        // values, fall back to a span-based range for free orbiting.
        if (cameraSpheres.length === 0 && !(layout.orbit && Number.isFinite(layout.orbit.minDistance))) {
          orbit.minDistance = Math.min(orbit.minDistance, Math.max(span * 0.02, 0.5))
          orbit.maxDistance = Math.max(orbit.maxDistance, Math.max(span * 5, 200))
        }

        if (!defaultCamera) {
          fallbackCamera = {
            position: [center.x + span * 0.75, center.y + span * 0.5, center.z + span * 1.05],
            target: [center.x, center.y, center.z],
            fov: 42,
          }
          snapCamera({ id: 'fallback', ...fallbackCamera })
        } else {
          // Keep the layout default camera, but let it re-clamp against orbit limits after load.
          orbit.update()
          needsRender = true
        }

        onRuntimeStats({
          triangles,
          meshes,
          materials: materialSet.size,
          gridStepM: gridStepValue,
          sizeM: [size.x, size.y, size.z],
        })
        setProgress(100)
        setStatus('ready')
        needsRender = true
      }

      const loader = new GLTFLoader()
      const reportLoadError = (error: unknown) => {
        if (disposed) return
        setStatus('missing')
        const message = error instanceof Error ? error.message : String(error)
        setErrorMessage(message.slice(0, 200))
      }
      if (glbBuffer) {
        setProgress(100)
        loader.parse(glbBuffer, '', (gltf) => onLoaded(gltf.scene), reportLoadError)
      } else {
        loader.load(
          resolveAssetPath(glbPath),
          (gltf) => onLoaded(gltf.scene),
          (event) => {
            if (disposed) return
            if (event.total > 0) setProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)))
          },
          reportLoadError,
        )
      }

      const tick = (now: number) => {
        if (disposed) return
        raf = requestAnimationFrame(tick)
        const dt = Math.min(0.05, Math.max(0, (now - lastTick) / 1000))
        lastTick = now
        if (tween && camera && orbit) {
          const t = Math.min(1, (now - tween.start) / 900)
          const k = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
          if (t >= 1) {
            camera.position.copy(tween.toPos)
            orbit.target.copy(tween.toTarget)
            camera.fov = tween.toFov
            tween = null
          } else {
            camera.position.lerpVectors(tween.fromPos, tween.toPos, k)
            orbit.target.lerpVectors(tween.fromTarget, tween.toTarget, k)
            camera.fov = tween.fromFov + (tween.toFov - tween.fromFov) * k
          }
          camera.updateProjectionMatrix()
          needsRender = true
        }
        if (orbit && orbit.update()) needsRender = true
        if (atmosphere) {
          const goal = atmosphereActive ? 1 : 0
          atmosphere.strength += (goal - atmosphere.strength) * Math.min(1, dt * 4.2)
          if (Math.abs(goal - atmosphere.strength) < 0.003) atmosphere.strength = goal
          if (atmosphere.strength > 0.002 || goal > 0) {
            atmosphere.group.visible = true
            for (const entry of atmosphere.materials) entry.material.opacity = entry.base * atmosphere.strength
            atmosphere.light.intensity = atmosphere.lightBase * atmosphere.strength
            const time = now / 1000
            const smokeBaseY = atmosphere.anchor.y - 1.85
            const smokeBaseZ = atmosphere.anchor.z + 1.4
            for (let i = 0; i < atmosphere.smokeSeeds.length; i++) {
              const seed = atmosphere.smokeSeeds[i]
              seed.age += dt
              if (seed.age > seed.life) seed.age = 0
              const progress = seed.age / seed.life
              atmosphere.smokePositions[i * 3] = atmosphere.anchor.x + seed.x + Math.sin(seed.age * 1.7 + seed.phase) * seed.drift * (0.35 + progress * 1.7)
              atmosphere.smokePositions[i * 3 + 1] = smokeBaseY + seed.age * seed.rise
              atmosphere.smokePositions[i * 3 + 2] = smokeBaseZ + seed.z + Math.cos(seed.age * 1.15 + seed.phase) * seed.drift * 0.7
              const fade = Math.pow(Math.sin(Math.PI * Math.min(1, progress)), 0.7) * (1 - progress * 0.55)
              atmosphere.smokeColors[i * 3] = 0.46 * fade
              atmosphere.smokeColors[i * 3 + 1] = 0.34 * fade
              atmosphere.smokeColors[i * 3 + 2] = 0.2 * fade
            }
            const smokePosAttr = atmosphere.smoke.geometry.getAttribute('position') as THREE.BufferAttribute
            const smokeColAttr = atmosphere.smoke.geometry.getAttribute('color') as THREE.BufferAttribute
            smokePosAttr.needsUpdate = true
            smokeColAttr.needsUpdate = true
            for (let i = 0; i < atmosphere.moteSeeds.length; i++) {
              const seed = atmosphere.moteSeeds[i]
              atmosphere.motePositions[i * 3] = seed.x + Math.sin(time * seed.speed + seed.phase) * seed.amp
              atmosphere.motePositions[i * 3 + 1] = seed.y + Math.sin(time * seed.speed * 0.7 + seed.phase * 1.7) * seed.amp * 0.8
              atmosphere.motePositions[i * 3 + 2] = seed.z + Math.cos(time * seed.speed * 0.8 + seed.phase) * seed.amp * 0.7
            }
            const motePosAttr = atmosphere.motes.geometry.getAttribute('position') as THREE.BufferAttribute
            motePosAttr.needsUpdate = true
            needsRender = true
          } else if (atmosphere.group.visible) {
            atmosphere.group.visible = false
            needsRender = true
          }
        }
        if (needsRender && renderer && scene && camera) {
          renderer.render(scene, camera)
          needsRender = false
        }
      }
      raf = requestAnimationFrame(tick)

      return () => {
        disposed = true
        if (raf) cancelAnimationFrame(raf)
        resizeObserver?.disconnect()
        orbit?.removeEventListener('start', onControlStart)
        orbit?.dispose()
        runtimeRef.current = null
        if (scene) disposeObject(scene)
        envRT?.dispose()
        renderer?.dispose()
        renderer?.forceContextLoss()
        if (renderer && renderer.domElement.parentElement === host) host.removeChild(renderer.domElement)
      }
    } catch (error) {
      setStatus('error')
      setErrorMessage(error instanceof Error ? error.message : String(error))
      disposed = true
      if (raf) cancelAnimationFrame(raf)
      resizeObserver?.disconnect()
      orbit?.dispose()
      runtimeRef.current = null
      if (scene) disposeObject(scene)
      envRT?.dispose()
      if (renderer) {
        renderer.dispose()
        if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement)
      }
    }
  }, [layout, pilotId, nonce])

  const retry = () => {
    setNonce((value) => value + 1)
    onRuntimeStats(null)
  }

  const activeCamIndex = activeCamera ? cameras.findIndex((camera) => camera.id === activeCamera) : -1
  const activeCamLabel = activeCamIndex >= 0 ? cameras[activeCamIndex].name ?? cameras[activeCamIndex].id : '自由视角 · 选择机位'
  const stepCamera = (direction: 1 | -1) => {
    if (cameras.length === 0) return
    const nextIndex =
      activeCamIndex < 0
        ? direction > 0
          ? 0
          : cameras.length - 1
        : (activeCamIndex + direction + cameras.length) % cameras.length
    const next = cameras[nextIndex]
    setCamMenuOpen(false)
    setActiveCamera(next.id)
    runtimeRef.current?.goToCamera(next.id)
  }

  return (
    <div className={'v2-pview' + (hideChrome ? ' v2-pview--bare' : '')} ref={stageRef}>
      <div className="v2-pview__canvas" ref={hostRef} />
      <div className="v2-pview__bar" style={hideChrome ? { display: 'none' } : undefined}>
        <div className="v2-pview__meta">
          <p className="eyebrow eyebrow--gold">1:1 REAL SCALE · 原尺度</p>
          <h3>{displayLayoutName(layout, def)}</h3>
          <p className="v2-pview__tags">
            <span>1 unit = 1 m</span>
            <span>UTM 50N</span>
            {gridStep !== null && <span>参考网格 {gridStep} m</span>}
            {status === 'ready' && <span>layout 机位 {cameras.length}</span>}
            {status === 'ready' && interiorActive && <span>室内氛围 · 暖光 / 香烟 / 微尘</span>}
          </p>
        </div>
        {status === 'ready' && (
          <div className="v2-pview__cams" role="group" aria-label="layout 相机机位">
            <button type="button" className="v2-cambtn v2-cambtn--icon" onClick={() => stepCamera(-1)} aria-label="上一机位" title="上一机位">
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              className="v2-camselect"
              onClick={() => setCamMenuOpen((value) => !value)}
              aria-haspopup="listbox"
              aria-expanded={camMenuOpen}
              title="选择 layout 机位"
            >
              <span className="v2-camselect__kicker">
                {activeCamIndex >= 0 ? '机位 ' + String(activeCamIndex + 1).padStart(2, '0') + ' / ' + cameras.length : 'layout 机位 ' + cameras.length}
              </span>
              <span className="v2-camselect__name">
                {activeCamLabel}
                <ChevronDown size={13} className={camMenuOpen ? 'is-open' : ''} />
              </span>
            </button>
            <button type="button" className="v2-cambtn v2-cambtn--icon" onClick={() => stepCamera(1)} aria-label="下一机位" title="下一机位">
              <ChevronRight size={14} />
            </button>
            <button
              type="button"
              className="v2-cambtn v2-cambtn--icon"
              onClick={() => runtimeRef.current?.goToDefault()}
              aria-label="重置视角"
              title="重置视角"
            >
              <RotateCcw size={13} />
            </button>
            <button
              type="button"
              className={'v2-cambtn v2-cambtn--icon' + (autoRotate ? ' is-active' : '')}
              onClick={() => setAutoRotate((value) => !value)}
              aria-label="自动旋转"
              aria-pressed={autoRotate}
              title="自动旋转"
            >
              <RotateCw size={13} />
            </button>
            {camMenuOpen && (
              <>
                <span className="v2-camscrim" aria-hidden="true" onClick={() => setCamMenuOpen(false)} />
                <div className="v2-cam-menu" role="listbox" aria-label="选择机位">
                  {cameras.map((cam, index) => (
                    <button
                      key={cam.id}
                      type="button"
                      role="option"
                      aria-selected={activeCamera === cam.id}
                      className={'v2-cam-menu__item' + (activeCamera === cam.id ? ' is-active' : '')}
                      onClick={() => {
                        setCamMenuOpen(false)
                        runtimeRef.current?.goToCamera(cam.id)
                      }}
                    >
                      <span className="v2-cam-menu__no">{String(index + 1).padStart(2, '0')}</span>
                      <span className="v2-cam-menu__name">{cam.name ?? cam.id}</span>
                      {cam.fov ? <span className="v2-cam-menu__fov">FOV {cam.fov}°</span> : null}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>
      {status === 'ready' && !hideChrome && (
        <div className="v2-pview__foot">
          <span>拖动旋转 · 滚轮缩放 · 右键平移</span>
          <span>1:1 原尺度 · 未缩放模型</span>
        </div>
      )}
      {status === 'loading' && (
        <div className="v2-pview__overlay v2-pview__overlay--loading" role="status">
          <span className="v2-pview__spinner" aria-hidden="true" />
          <p className="eyebrow eyebrow--gold">LOADING 1:1 PILOT</p>
          <h3>正在载入 {def.name} 1:1 精雕…</h3>
          <div className="v2-pview__progress" aria-hidden="true">
            <span style={{ width: (progress ?? 12) + '%' }} />
          </div>
          <p className="v2-pview__progress-text">{progress !== null ? progress + '%' : '正在读取 GLB'}</p>
        </div>
      )}
      {(status === 'missing' || status === 'error') && (
        <div className="v2-pview__overlay v2-pview__overlay--pending">
          {status === 'missing' ? (
            <PilotPending
              def={def}
              expectedGlb={glbPath}
              expectedLayout={layoutPath}
              detail={errorMessage ? '模型文件尚未就绪：' + errorMessage : null}
              onRetry={retry}
              compact
            />
          ) : (
            <div className="v2-pending v2-pending--compact" role="alert">
              <span className="v2-pending__glyph" aria-hidden="true">{def.glyph}</span>
              <p className="eyebrow eyebrow--gold">1:1 精雕 · 三维视图</p>
              <h3>3D 视图未能启动</h3>
              <p className="v2-pending__text">浏览器未能初始化 WebGL 或模型载入失败。</p>
              {errorMessage && <p className="v2-pending__detail">{errorMessage}</p>}
              <button type="button" className="btn btn--ghost v2-pending__retry" onClick={retry}>再试一次</button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
