import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { Compass, RotateCw } from 'lucide-react'
import { asset } from '../lib/asset'
import { clamp, easeInOutCubic } from '../lib/format'
import type { SceneLayout, Stop } from '../types'
import { clearSceneDiagnostics, exposeRenderer, markSceneReady } from '../lib/sceneDiagnostics'

export type Mood = 'dawn' | 'day' | 'dusk'

export const MOOD_PALETTE: Record<Mood, { sun: number; sunIntensity: number; sky: number; ground: number; hemi: number; fog: number; fogDensity: number; exposure: number }> = {
  dawn: { sun: 0xffd6a0, sunIntensity: 2.5, sky: 0xb7cde0, ground: 0x4a4034, hemi: 0.95, fog: 0xaebfc4, fogDensity: 0.0038, exposure: 1.08 },
  day: { sun: 0xfff5e2, sunIntensity: 3.1, sky: 0xd2e6f0, ground: 0x514737, hemi: 1.0, fog: 0xb9cbc6, fogDensity: 0.0032, exposure: 1.1 },
  dusk: { sun: 0xffa970, sunIntensity: 2.2, sky: 0x8e8aae, ground: 0x332c2f, hemi: 0.8, fog: 0x8c8794, fogDensity: 0.0042, exposure: 1.02 },
}

const HOTSPOT_IDS = ['daimiao', 'daizongfang', 'hongmengong', 'zhongtianmen', 'shibapan', 'nantianmen', 'bixiaci', 'yuhuangding', 'riguanfeng']
const HOTSPOT_PRIORITY = ['yuhuangding', 'nantianmen', 'shibapan', 'zhongtianmen', 'hongmengong', 'daimiao', 'bixiaci', 'daizongfang', 'riguanfeng']

function makeCloudTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, 512, 256)
    const blobs = [[150, 130, 120, 65], [260, 115, 150, 80], [370, 140, 120, 55], [210, 155, 100, 45], [315, 150, 110, 50]]
    for (const [x, y, rx, ry] of blobs) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, rx)
      g.addColorStop(0, 'rgba(245, 248, 244, 0.48)')
      g.addColorStop(0.5, 'rgba(244, 246, 240, 0.22)')
      g.addColorStop(1, 'rgba(240, 244, 238, 0)')
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(1, ry / rx)
      ctx.translate(-x, -y)
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(x, y, rx, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

interface PanoramaSceneProps {
  stops: Stop[]
  layout: SceneLayout | null
  selectedId: string | null
  onSelect: (id: string | null) => void
  mood: Mood
}

export function PanoramaScene({ stops, layout, selectedId, onSelect, mood }: PanoramaSceneProps) {
  const shellRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const labelRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const runtimeRef = useRef<any>(null)
  const selectedIdRef = useRef(selectedId)
  const moodRef = useRef(mood)
  const [loading, setLoading] = useState(true)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [presets, setPresets] = useState<Array<{ id: string; name: string }>>([])
  const [activePreset, setActivePreset] = useState<string | null>(null)
  const [autoRotate, setAutoRotate] = useState(false)
  const [reloadNonce, setReloadNonce] = useState(0)
  const autoRotateRef = useRef(false)
  const activePresetRef = useRef<string | null>(null)

  const hotspots = layout?.hotspots || []
  const hotspotStops = HOTSPOT_IDS.map((id) => stops.find((stop) => stop.id === id)).filter(Boolean) as Stop[]
  const hasHotspot = (id: string) => hotspots.some((hotspot) => hotspot.id === id)

  useEffect(() => { selectedIdRef.current = selectedId }, [selectedId])
  useEffect(() => { moodRef.current = mood; runtimeRef.current?.applyMood?.(mood) }, [mood])
  useEffect(() => { autoRotateRef.current = autoRotate; if (runtimeRef.current) runtimeRef.current.controls.autoRotate = autoRotate }, [autoRotate])

  useEffect(() => {
    const cameraPresets = layout?.cameraPresets || []
    setPresets(cameraPresets.map((preset) => ({ id: preset.id || preset.name, name: preset.name })))
    setActivePreset((prev) => prev || (layout?.defaultPreset as string | undefined) || (cameraPresets[0]?.id || cameraPresets[0]?.name || null))
  }, [layout])

  useEffect(() => {
    const container = canvasRef.current
    const shell = shellRef.current
    if (!container || !shell) return
    let disposed = false
    let raf = 0
    let renderer: THREE.WebGLRenderer | null = null
    let controls: OrbitControls | null = null
    let scene: THREE.Scene | null = null
    let camera: THREE.PerspectiveCamera | null = null
    let sun: THREE.DirectionalLight | null = null
    let hemi: THREE.HemisphereLight | null = null
    let clouds: THREE.Sprite[] = []
    let cloudTexture: THREE.CanvasTexture | null = null
    let modelRoot: THREE.Object3D | null = null
    let labels: Array<{ id: string; vector: THREE.Vector3; priority: number }> = []
    let tween: { start: number; duration: number; fromPos: THREE.Vector3; toPos: THREE.Vector3; fromTarget: THREE.Vector3; toTarget: THREE.Vector3 } | null = null
    let worldRadius = 16
    let destroyed = false

    const applyMood = (nextMood: Mood) => {
      if (!scene || !sun || !hemi) return
      const p = MOOD_PALETTE[nextMood]
      sun.color.setHex(p.sun)
      sun.intensity = p.sunIntensity
      sun.position.set(nextMood === 'dusk' ? -16 : 18, 24, 12)
      hemi.color.setHex(p.sky)
      hemi.groundColor.setHex(p.ground)
      hemi.intensity = p.hemi
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.setHex(p.fog)
        scene.fog.density = p.fogDensity
      }
      if (renderer) renderer.toneMappingExposure = p.exposure
    }

    setLoading(true)
    setProgress(0)
    setError(null)

    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.1
      renderer.domElement.style.display = 'block'
      renderer.domElement.style.width = '100%'
      renderer.domElement.style.height = '100%'
      renderer.domElement.setAttribute('aria-label', '泰山全景三维地形，拖动旋转，滚轮缩放')
      container.appendChild(renderer.domElement)
      exposeRenderer(renderer)
    } catch (err) {
      setError('当前浏览器无法创建 WebGL 画布。请启用硬件加速或换用现代浏览器。')
      setLoading(false)
      return
    }

    scene = new THREE.Scene()
    scene.fog = new THREE.FogExp2(MOOD_PALETTE[moodRef.current].fog, MOOD_PALETTE[moodRef.current].fogDensity)
    camera = new THREE.PerspectiveCamera(36, 1, 0.05, 400)
    camera.position.set(2, 10, 21)
    scene.add(camera)

    sun = new THREE.DirectionalLight(0xfff5e2, 3)
    sun.position.set(18, 24, 12)
    scene.add(sun)
    hemi = new THREE.HemisphereLight(0xd2e6f0, 0x514737, 1)
    scene.add(hemi)
    const pmrem = new THREE.PMREMGenerator(renderer)
    try {
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
      scene.environmentIntensity = 0.35
    } catch { /* environment is an optional polish */ }
    pmrem.dispose()

    controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.065
    controls.enablePan = false
    controls.autoRotate = autoRotateRef.current
    controls.autoRotateSpeed = 0.42
    controls.target.set(0, 2.4, 0)
    controls.addEventListener('start', () => { tween = null; setAutoRotate(false) })

    cloudTexture = makeCloudTexture()
    const cloudRandom = (seed: number) => { const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
    for (let i = 0; i < 12; i += 1) {
      const material = new THREE.SpriteMaterial({ map: cloudTexture, transparent: true, depthWrite: false, opacity: 0.16 + cloudRandom(i + 40) * 0.12, color: 0xf8f4e8 })
      const sprite = new THREE.Sprite(material)
      const sx = (cloudRandom(i + 1) - 0.5) * 36
      const sz = (cloudRandom(i + 2) - 0.5) * 26 - 2
      const sy = 2.2 + cloudRandom(i + 3) * 2.6
      sprite.position.set(sx, sy, sz)
      const sc = 7 + cloudRandom(i + 4) * 8
      sprite.scale.set(sc * 1.75, sc * 0.68, 1)
      sprite.userData.drift = (cloudRandom(i + 5) - 0.5) * 0.5
      sprite.userData.phase = cloudRandom(i + 6) * 6.28
      scene.add(sprite)
      clouds.push(sprite)
    }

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

    const loader = new GLTFLoader()
    loader.load(asset('models/taishan-panorama.glb'), (gltf) => {
      if (disposed || !scene || !camera || !controls) return
      modelRoot = gltf.scene
      modelRoot.traverse((child) => {
        const mesh = child as THREE.Mesh
        if (mesh.isMesh) {
          mesh.frustumCulled = false
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
          for (const material of mats) {
            if (material instanceof THREE.MeshStandardMaterial) {
              material.envMapIntensity = 0.5
              material.needsUpdate = true
            }
          }
        }
      })
      scene.add(modelRoot)
      const box = new THREE.Box3().setFromObject(modelRoot)
      const sphere = box.getBoundingSphere(new THREE.Sphere())
      worldRadius = Math.max(sphere.radius, 5)
      controls.minDistance = worldRadius * 0.45
      controls.maxDistance = worldRadius * 3.2
      controls.maxPolarAngle = Math.PI * 0.48
      controls.minPolarAngle = Math.PI * 0.08
      const presetList = (layout?.cameraPresets || []).map((preset) => ({ ...preset, id: preset.id || preset.name }))
      const initial = presetList.find((preset) => preset.id === (layout?.defaultPreset || presetList[0]?.id)) || presetList[0]
      if (initial) {
        camera.position.set(...initial.position)
        controls.target.set(...initial.target)
      } else {
        camera.position.set(sphere.center.x + worldRadius * 0.25, sphere.center.y + worldRadius * 0.5, sphere.center.z + worldRadius * 1.25)
        controls.target.copy(sphere.center)
      }
      controls.update()
      const anchors = new Map((layout?.hotspots || []).map((h) => [h.id, h]))
      labels = hotspotStops.map((stop) => {
        const anchor = anchors.get(stop.id)
        return { id: stop.id, vector: anchor ? new THREE.Vector3(anchor.x, anchor.y, anchor.z) : new THREE.Vector3(0, 0, 0), priority: HOTSPOT_PRIORITY.indexOf(stop.id) }
      })
      setActivePreset(initial?.id || null)
      setLoading(false)
      setProgress(100)
      applyMood(moodRef.current)
      markSceneReady()
    }, (event) => {
      if (event.total) setProgress(clamp(Math.round((event.loaded / event.total) * 100), 0, 99))
    }, (err) => {
      if (disposed) return
      console.error('[panorama] load failed', err)
      setError('泰山全景模型未能载入。请刷新重试。')
      setLoading(false)
    })

    const applyPreset = (presetId: string | null) => {
      if (!camera || !controls) return
      const preset = (layout?.cameraPresets || []).find((item) => (item.id || item.name) === presetId)
      if (!preset) return
      tween = {
        start: performance.now(),
        duration: 1400,
        fromPos: camera.position.clone(),
        toPos: new THREE.Vector3(...preset.position),
        fromTarget: controls.target.clone(),
        toTarget: new THREE.Vector3(...preset.target),
      }
    }

    const frame = (now: number) => {
      if (disposed || destroyed) return
      if (!scene || !camera || !renderer || !controls) return
      if (tween) {
        const t = clamp((now - tween.start) / tween.duration, 0, 1)
        const e = easeInOutCubic(t)
        camera.position.lerpVectors(tween.fromPos, tween.toPos, e)
        controls.target.lerpVectors(tween.fromTarget, tween.toTarget, e)
        if (t >= 1) tween = null
      }
      controls.update()
      for (let i = 0; i < clouds.length; i += 1) {
        const cloud = clouds[i]
        cloud.position.x += (cloud.userData.drift || 0) * 0.006
        cloud.position.y += Math.sin(now * 0.00012 + (cloud.userData.phase || 0)) * 0.0007
        if (cloud.position.x > 22) cloud.position.x = -22
        if (cloud.position.x < -24) cloud.position.x = 20
      }
      const w = container.clientWidth
      const h = container.clientHeight
      const projected = new THREE.Vector3()
      const selectedNow = selectedIdRef.current
      const order = [...labels].sort((a, b) => {
        if (a.id === selectedNow) return -1
        if (b.id === selectedNow) return 1
        return a.priority - b.priority
      })
      const placed: Array<{ left: number; right: number; top: number; bottom: number }> = []
      let copyBox: { left: number; right: number; top: number; bottom: number } | null = null
      if (window.innerWidth <= 860) {
        const copyEl = document.querySelector('.hero__copy')
        if (copyEl) {
          const rect = copyEl.getBoundingClientRect()
          copyBox = { left: rect.left - 6, right: rect.right + 6, top: rect.top - 4, bottom: rect.bottom + 8 }
        }
      }
      for (const label of order) {
        const el = labelRefs.current.get(label.id)
        if (!el) continue
        projected.copy(label.vector).project(camera)
        const inView = projected.z > -1 && projected.z < 1 && projected.x > -1.02 && projected.x < 1.02 && projected.y > -1.02 && projected.y < 1.02
        if (!inView) { el.style.opacity = '0'; el.style.pointerEvents = 'none'; continue }
        const px = (projected.x * 0.5 + 0.5) * w
        const py = (-projected.y * 0.5 + 0.5) * h
        const bw = el.offsetWidth || 110
        const bh = el.offsetHeight || 32
        const pad = 5
        const attempts = [
          { dx: 0, dy: -8, shift: 'translate(-50%, -100%)', left: px - bw / 2, top: py - bh - 8 },
          { dx: 13, dy: -4, shift: 'translate(0, -50%)', left: px + 13, top: py - bh / 2 - 4 },
          { dx: -13, dy: -4, shift: 'translate(-100%, -50%)', left: px - bw - 13, top: py - bh / 2 - 4 },
          { dx: 0, dy: 15, shift: 'translate(-50%, 0)', left: px - bw / 2, top: py + 15 },
        ]
        let chosen: { shift: string; left: number; top: number } | null = null
        for (const attempt of attempts) {
          const box = { left: attempt.left - pad, right: attempt.left + bw + pad, top: attempt.top - pad, bottom: attempt.top + bh + pad }
          const overlaps = placed.some((other) => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top)
          const outOfBounds = box.left < 8 || box.right > w - 8 || box.top < 80 || box.bottom > h - 10
          const hidesCopy = Boolean(copyBox && box.left < copyBox.right && box.right > copyBox.left && box.top < copyBox.bottom && box.bottom > copyBox.top)
          if (!overlaps && !outOfBounds && !hidesCopy) { chosen = attempt; placed.push(box); break }
        }
        if (!chosen && label.id === selectedNow) {
          chosen = attempts[0]
          placed.push({ left: chosen.left - pad, right: chosen.left + bw + pad, top: chosen.top - pad, bottom: chosen.top + bh + pad })
        }
        if (!chosen) { el.style.opacity = '0'; el.style.pointerEvents = 'none'; continue }
        el.style.opacity = '1'
        el.style.pointerEvents = 'auto'
        el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) ${chosen.shift}`
      }
      renderer.render(scene, camera)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)

    runtimeRef.current = { controls, applyMood, applyPreset, setAutoRotate: (v: boolean) => { if (controls) controls.autoRotate = v }, scene }

    return () => {
      disposed = true
      destroyed = true
      cancelAnimationFrame(raf)
      observer.disconnect()
      controls?.dispose()
      cloudTexture?.dispose()
      for (const cloud of clouds) (cloud.material as THREE.SpriteMaterial).dispose()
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
    if (!activePreset) return
    runtimeRef.current?.applyPreset?.(activePreset)
  }, [activePreset])

  return (
    <div className="scene-shell panorama-scene" ref={shellRef} data-mood={mood}>
      <div className="scene-canvas" ref={canvasRef} />
      <div className="scene-vignette" aria-hidden="true" />
      <div className="scene-sun" aria-hidden="true" />
      <div className="scene-label-layer" aria-label="全景景点标记">
        {hotspotStops.filter((stop) => hasHotspot(stop.id)).map((stop) => (
          <button
            key={stop.id}
            ref={(el) => { if (el) labelRefs.current.set(stop.id, el); else labelRefs.current.delete(stop.id) }}
            className={'hotspot' + (selectedId === stop.id ? ' is-active' : '')}
            style={{ opacity: 0, pointerEvents: 'none' }}
            onClick={() => onSelect(selectedId === stop.id ? null : stop.id)}
            aria-label={`查看${stop.name}`}
            aria-pressed={selectedId === stop.id}
          >
            <span className="hotspot__dot" />
            <span className="hotspot__num">{String(stop.order).padStart(2, '0')}</span>
            <span className="hotspot__body"><span className="hotspot__name">{stop.name}</span><span className="hotspot__alt">{stop.altitude_m} m</span></span>
          </button>
        ))}
      </div>
      {presets.length > 0 && (
        <div className="scene-presets" role="group" aria-label="全景视角">
          <span className="scene-presets__icon"><Compass size={14} strokeWidth={1.8} /></span>
          {presets.map((preset) => (
            <button key={preset.id} className={'chip' + (activePreset === preset.id ? ' is-active' : '')} onClick={() => { setAutoRotate(false); setActivePreset(preset.id) }}>{preset.name}</button>
          ))}
        </div>
      )}
      <div className="scene-tools">
        <button className={'icon-button' + (autoRotate ? ' is-active' : '')} onClick={() => setAutoRotate((value) => !value)} aria-label={autoRotate ? '暂停自动环绕' : '自动环绕'} title={autoRotate ? '暂停自动环绕' : '自动环绕'}>
          <RotateCw size={17} strokeWidth={1.8} />
        </button>
      </div>
      <div className="scene-hint">拖动旋转 · 滚轮缩放 · 点击标记读景</div>
      {loading && !error && (
        <div className="scene-loading" role="status" aria-live="polite">
          <div className="scene-loading__mark">岱</div>
          <p className="scene-loading__title">正在展开岱宗山河</p>
          <p className="scene-loading__sub">加载卫星影像与地形网格 · {progress}%</p>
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
