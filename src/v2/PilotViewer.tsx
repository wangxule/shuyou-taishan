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
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh & { isLine?: boolean; isLineSegments?: boolean }
    if (!mesh.isMesh && !mesh.isLine && !mesh.isLineSegments) return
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

/** Pilot model stage: loads the real GLB at 1 unit = 1 m, moves through layout.cameras and orbits freely. */
export function PilotViewer({ pilotId, layout, def, onRuntimeStats }: PilotViewerProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const runtimeRef = useRef<ViewportRuntime | null>(null)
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

  useEffect(() => {
    runtimeRef.current?.setAutoRotate(autoRotate)
  }, [autoRotate])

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

    setStatus('loading')
    setProgress(null)
    setErrorMessage(null)
    setGridStep(null)
    setActiveCamera(null)
    setAutoRotate(false)
    onRuntimeStats(null)

    const defaultCamera = cameras.find((camera) => camera.id === layout.defaultCamera) ?? cameras[0] ?? null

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
      renderer.domElement.setAttribute('aria-label', def.name + ' 1:1 样板三维视图，拖动旋转，滚轮缩放')
      host.appendChild(renderer.domElement)

      scene = new THREE.Scene()
      camera = new THREE.PerspectiveCamera(defaultCamera?.fov ?? 42, width / height, 0.2, 30000)
      orbit = new OrbitControls(camera, renderer.domElement)
      orbit.enableDamping = true
      orbit.dampingFactor = 0.08
      orbit.rotateSpeed = 0.72
      orbit.zoomSpeed = 0.9
      orbit.panSpeed = 0.8
      orbit.maxPolarAngle = Math.PI * 0.495
      orbit.minDistance = 1
      orbit.maxDistance = 5000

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

      if (defaultCamera) {
        camera.position.fromArray(defaultCamera.position)
        orbit.target.fromArray(defaultCamera.target)
        camera.fov = defaultCamera.fov ?? 42
        camera.updateProjectionMatrix()
        setActiveCamera(defaultCamera.id)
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

        if (layout.orbit && Number.isFinite(layout.orbit.minDistance)) orbit.minDistance = layout.orbit.minDistance as number
        else orbit.minDistance = Math.max(span * 0.02, 0.5)
        if (layout.orbit && Number.isFinite(layout.orbit.maxDistance)) orbit.maxDistance = layout.orbit.maxDistance as number
        else orbit.maxDistance = Math.max(span * 5, 200)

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
      loader.load(
        resolveAssetPath(glbPath),
        (gltf) => onLoaded(gltf.scene),
        (event) => {
          if (disposed) return
          if (event.total > 0) setProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)))
        },
        (error) => {
          if (disposed) return
          setStatus('missing')
          const message = error instanceof Error ? error.message : String(error)
          setErrorMessage(message.slice(0, 200))
        },
      )

      const tick = (now: number) => {
        if (disposed) return
        raf = requestAnimationFrame(tick)
        if (tween && camera && orbit) {
          const t = Math.min(1, (now - tween.start) / 900)
          const k = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
          camera.position.lerpVectors(tween.fromPos, tween.toPos, k)
          orbit.target.lerpVectors(tween.fromTarget, tween.toTarget, k)
          camera.fov = tween.fromFov + (tween.toFov - tween.fromFov) * k
          camera.updateProjectionMatrix()
          needsRender = true
          if (t >= 1) tween = null
        }
        if (orbit && orbit.update()) needsRender = true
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
    <div className="v2-pview" ref={stageRef}>
      <div className="v2-pview__canvas" ref={hostRef} />
      <div className="v2-pview__bar">
        <div className="v2-pview__meta">
          <p className="eyebrow eyebrow--gold">M1 PILOT · REAL SCALE 1:1</p>
          <h3>{layout.name ?? def.name}</h3>
          <p className="v2-pview__tags">
            <span>1 unit = 1 m</span>
            <span>UTM 50N</span>
            {gridStep !== null && <span>参考网格 {gridStep} m</span>}
            {status === 'ready' && <span>layout 机位 {cameras.length}</span>}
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
      {status === 'ready' && (
        <div className="v2-pview__foot">
          <span>拖动旋转 · 滚轮缩放 · 右键平移</span>
          <span>1:1 原尺度 · 未缩放模型</span>
        </div>
      )}
      {status === 'loading' && (
        <div className="v2-pview__overlay v2-pview__overlay--loading" role="status">
          <span className="v2-pview__spinner" aria-hidden="true" />
          <p className="eyebrow eyebrow--gold">LOADING 1:1 PILOT</p>
          <h3>正在载入{def.name}样板…</h3>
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
              <p className="eyebrow eyebrow--gold">M1 PILOT · 三维视图</p>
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
