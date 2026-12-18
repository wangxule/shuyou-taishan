import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { asset } from '../lib/asset'
import { clamp, easeInOutCubic } from '../lib/format'
import type { SceneLayout, Stop } from '../types'
import { clearSceneDiagnostics, exposeRenderer, markSceneReady } from '../lib/sceneDiagnostics'

interface RouteSceneProps {
  stops: Stop[]
  layout: SceneLayout | null
  selectedId: string | null
  onSelect: (id: string) => void
}

interface RouteStop {
  id: string
  x: number
  y: number
  z: number
  camera?: { position: [number, number, number]; target: [number, number, number] }
}

export function RouteScene({ stops, layout, selectedId, onSelect }: RouteSceneProps) {
  const shellRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const labelRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const runtimeRef = useRef<any>(null)
  const selectedRef = useRef(selectedId)
  const [loading, setLoading] = useState(true)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [reloadNonce, setReloadNonce] = useState(0)
  const [overview, setOverview] = useState(false)

  useEffect(() => { selectedRef.current = selectedId }, [selectedId])

  const routeStops: RouteStop[] = (layout?.stops || []) as RouteStop[]
  const selectedStop = selectedId ? stops.find((stop) => stop.id === selectedId) : null

  useEffect(() => {
    const container = canvasRef.current
    if (!container) return
    let disposed = false
    let raf = 0
    let renderer: THREE.WebGLRenderer | null = null
    let controls: OrbitControls | null = null
    let scene: THREE.Scene | null = null
    let camera: THREE.PerspectiveCamera | null = null
    let sun: THREE.DirectionalLight | null = null
    let hemi: THREE.HemisphereLight | null = null
    let modelRoot: THREE.Object3D | null = null
    let labels: Array<{ id: string; vector: THREE.Vector3; order: number }> = []
    let tween: { start: number; duration: number; fromPos: THREE.Vector3; toPos: THREE.Vector3; fromTarget: THREE.Vector3; toTarget: THREE.Vector3 } | null = null
    let worldRadius = 18

    setLoading(true)
    setProgress(0)
    setError(null)
    setReady(false)

    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.12
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = THREE.PCFShadowMap
      renderer.domElement.style.display = 'block'
      renderer.domElement.style.width = '100%'
      renderer.domElement.style.height = '100%'
      renderer.domElement.setAttribute('aria-label', '红门御道三维沙盘，拖动旋转，滚轮缩放')
      container.appendChild(renderer.domElement)
      exposeRenderer(renderer)
    } catch (err) {
      setError('当前浏览器无法创建 WebGL 画布。请启用硬件加速或换用现代浏览器。')
      setLoading(false)
      return
    }

    scene = new THREE.Scene()
    scene.fog = new THREE.FogExp2(0x091215, 0.006)
    camera = new THREE.PerspectiveCamera(34, 1, 0.05, 400)
    camera.position.set(13, 9, 19)
    scene.add(camera)

    sun = new THREE.DirectionalLight(0xffe7c0, 3.2)
    sun.position.set(-12, 20, 13)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.bias = -0.001
    sun.shadow.normalBias = 0.04
    scene.add(sun)
    hemi = new THREE.HemisphereLight(0xc4d8e2, 0x2f2a25, 1.15)
    scene.add(hemi)
    const fill = new THREE.DirectionalLight(0x9fb6cc, 1.15)
    fill.position.set(12, 7, -10)
    scene.add(fill)
    const rim = new THREE.DirectionalLight(0xffc786, 1.3)
    rim.position.set(-8, 9, -14)
    scene.add(rim)

    const pmrem = new THREE.PMREMGenerator(renderer)
    try {
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
      scene.environmentIntensity = 0.45
    } catch { /* optional polish */ }
    pmrem.dispose()

    controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.07
    controls.enablePan = true
    controls.screenSpacePanning = true
    controls.maxPolarAngle = Math.PI * 0.49
    controls.minPolarAngle = Math.PI * 0.06
    controls.addEventListener('start', () => { tween = null; setOverview(false) })

    const resize = () => {
      if (!renderer || !camera) return
      const w = Math.max(1, container.clientWidth)
      const h = Math.max(1, container.clientHeight)
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(container)

    const focusCamera = (next: { position: [number, number, number]; target: [number, number, number] } | undefined, duration = 1200) => {
      if (!camera || !controls || !next) return
      tween = {
        start: performance.now(),
        duration,
        fromPos: camera.position.clone(),
        toPos: new THREE.Vector3(...next.position),
        fromTarget: controls.target.clone(),
        toTarget: new THREE.Vector3(...next.target),
      }
    }

    const loader = new GLTFLoader()
    loader.load(asset('models/hongmen-route.glb'), (gltf) => {
      if (disposed || !scene || !camera || !controls) return
      modelRoot = gltf.scene
      modelRoot.traverse((child) => {
        const mesh = child as THREE.Mesh
        if (!mesh.isMesh) return
        mesh.castShadow = true
        mesh.receiveShadow = true
        mesh.frustumCulled = false
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
        for (const material of mats) {
          if (material instanceof THREE.MeshStandardMaterial) {
            material.envMapIntensity = 0.75
            material.needsUpdate = true
          }
        }
      })
      scene.add(modelRoot)
      const box = new THREE.Box3().setFromObject(modelRoot)
      const sphere = box.getBoundingSphere(new THREE.Sphere())
      worldRadius = Math.max(sphere.radius, 8)
      controls.minDistance = Math.max(1.2, worldRadius * 0.22)
      controls.maxDistance = worldRadius * 2.8
      sun.shadow.camera.left = -worldRadius * 1.2
      sun.shadow.camera.right = worldRadius * 1.2
      sun.shadow.camera.top = worldRadius * 1.2
      sun.shadow.camera.bottom = -worldRadius * 1.2
      sun.shadow.camera.near = 0.1
      sun.shadow.camera.far = worldRadius * 5
      sun.shadow.camera.updateProjectionMatrix()
      const anchors = new Map(routeStops.map((stop) => [stop.id, stop]))
      labels = stops.map((stop) => {
        const anchor = anchors.get(stop.id)
        return { id: stop.id, vector: anchor ? new THREE.Vector3(anchor.x, anchor.y, anchor.z) : new THREE.Vector3(0, 0, 0), order: stop.order }
      })
      const initialCamera = (layout?.overviewCamera as { position: [number, number, number]; target: [number, number, number] } | undefined) || routeStops[0]?.camera
      if (initialCamera) {
        camera.position.set(...initialCamera.position)
        controls.target.set(...initialCamera.target)
      }
      controls.update()
      setReady(true)
      setLoading(false)
      setProgress(100)
      markSceneReady()
    }, (event) => {
      if (event.total) setProgress(clamp(Math.round((event.loaded / event.total) * 100), 0, 99))
    }, (err) => {
      if (disposed) return
      console.error('[route] load failed', err)
      setError('红门御道三维沙盘未能载入。请刷新重试。')
      setLoading(false)
    })

    const frame = (now: number) => {
      if (disposed) return
      if (!scene || !camera || !renderer || !controls) return
      if (tween) {
        const t = clamp((now - tween.start) / tween.duration, 0, 1)
        const e = easeInOutCubic(t)
        camera.position.lerpVectors(tween.fromPos, tween.toPos, e)
        controls.target.lerpVectors(tween.fromTarget, tween.toTarget, e)
        if (t >= 1) tween = null
      }
      controls.update()
      const w = container.clientWidth
      const h = container.clientHeight
      const projected = new THREE.Vector3()
      const selectedNow = selectedRef.current
      const markerOrder = [...labels].sort((a, b) => {
        if (a.id === selectedNow) return -1
        if (b.id === selectedNow) return 1
        return a.order - b.order
      })
      const placedMarkers: Array<{ x: number; y: number }> = []
      for (const label of markerOrder) {
        const el = labelRefs.current.get(label.id)
        if (!el) continue
        projected.copy(label.vector).project(camera)
        const inView = projected.z > -1 && projected.z < 1 && projected.x > -1.05 && projected.x < 1.05 && projected.y > -1.05 && projected.y < 1.05
        if (!inView) { el.style.opacity = '0'; el.style.pointerEvents = 'none'; continue }
        const px = (projected.x * 0.5 + 0.5) * w
        const py = (-projected.y * 0.5 + 0.5) * h
        const isSelected = label.id === selectedNow
        const nearEdge = px < 16 || px > w - 16 || py < 86 || py > h - 18
        const collides = placedMarkers.some((other) => Math.hypot(other.x - px, other.y - py) < 27)
        if ((nearEdge || collides) && !isSelected) { el.style.opacity = '0'; el.style.pointerEvents = 'none'; continue }
        placedMarkers.push({ x: px, y: py })
        el.style.opacity = '1'
        el.style.pointerEvents = 'auto'
        el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -50%)`
      }
      renderer.render(scene, camera)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)

    runtimeRef.current = { focusStop: (id: string | null) => { const stop = routeStops.find((item) => item.id === id); focusCamera(stop?.camera) }, focusOverview: () => { focusCamera(layout?.overviewCamera as any, 1400); setOverview(true) } }

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      observer.disconnect()
      controls?.dispose()
      if (modelRoot) {
        modelRoot.traverse((child) => {
          const mesh = child as THREE.Mesh
          if (mesh.isMesh) {
            mesh.geometry?.dispose()
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
            for (const material of mats) material?.dispose?.()
          }
        })
      }
      clearSceneDiagnostics(renderer)
      renderer?.dispose()
      if (renderer?.domElement?.parentElement === container) container.removeChild(renderer.domElement)
      runtimeRef.current = null
    }
  }, [reloadNonce, layout])

  useEffect(() => {
    if (!ready) return
    runtimeRef.current?.focusStop?.(selectedId)
    setOverview(false)
  }, [selectedId, ready])

  return (
    <div className="scene-shell route-scene" ref={shellRef}>
      <div className="scene-canvas" ref={canvasRef} />
      <div className="route-vignette" aria-hidden="true" />
      <div className="route-marker-layer" aria-label="红门御道景点标记">
        {stops.map((stop) => (
          <button
            key={stop.id}
            ref={(el) => { if (el) labelRefs.current.set(stop.id, el); else labelRefs.current.delete(stop.id) }}
            className={'route-marker' + (selectedId === stop.id ? ' is-active' : '')}
            style={{ opacity: 0, pointerEvents: 'none' }}
            onClick={() => onSelect(stop.id)}
            aria-label={`${stop.order} ${stop.name}`}
            aria-pressed={selectedId === stop.id}
          >
            <span className="route-marker__num">{String(stop.order).padStart(2, '0')}</span>
            <span className="route-marker__name">{stop.name}</span>
          </button>
        ))}
      </div>
      <div className="route-view-tools">
        <button className={'btn btn--glass' + (overview ? ' is-active' : '')} onClick={() => { if (overview) { runtimeRef.current?.focusStop?.(selectedId); setOverview(false) } else { runtimeRef.current?.focusOverview?.() } }}>
          {overview ? '回到当前景点' : '总览沙盘'}
        </button>
      </div>
      {loading && !error && (
        <div className="scene-loading" role="status" aria-live="polite">
          <div className="scene-loading__mark">道</div>
          <p className="scene-loading__title">正在铺开红门御道</p>
          <p className="scene-loading__sub">加载山体沙盘与二十六处胜迹 · {progress}%</p>
          <div className="scene-loading__bar"><span style={{ width: `${Math.max(6, progress)}%` }} /></div>
        </div>
      )}
      {error && (
        <div className="scene-error" role="alert">
          <p>{error}</p>
          <button className="btn btn--ghost" onClick={() => setReloadNonce((value) => value + 1)}>重新载入</button>
        </div>
      )}
    </div>
  )
}
