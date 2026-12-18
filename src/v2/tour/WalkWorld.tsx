import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { Line2 } from 'three/addons/lines/Line2.js'
import { LineGeometry } from 'three/addons/lines/LineGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { terrainFrame } from '../geo'
import { applyContourShader, buildTerrainGeometry, disposeObject } from '../TerrainWorld'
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
}

/** Soft glow sprite for stop beacons along the route. */
function makeBeaconTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    glow.addColorStop(0, 'rgba(255, 241, 207, 1)')
    glow.addColorStop(0.22, 'rgba(255, 214, 148, 0.82)')
    glow.addColorStop(0.55, 'rgba(241, 181, 96, 0.24)')
    glow.addColorStop(1, 'rgba(241, 181, 96, 0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, 128, 128)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/** A ribbon that follows the centerline surface so the trail reads from eye height. */
function buildRibbon(centerline: CenterlineRuntime, width: number, lift: number): THREE.BufferGeometry {
  const { points, cumulative, totalM } = centerline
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
  void totalM
  void cumulative
  return geometry
}

/**
 * The 1:1 mountain world for the walking beats: terrain from the shared builder,
 * a gold trail ribbon, stop beacons, and a camera that hugs the centerline.
 * Camera eye = smoothed max(centerline, DEM mesh) + 1.65 m eye height (+0.55 m mesh margin).
 */
export function WalkWorld({ world, terrain, terrainCorners, centerline, stops, distance, mode, beatProgress, active }: WalkWorldProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const liveRef = useRef({ distance, mode, beatProgress, active })
  liveRef.current = { distance, mode, beatProgress, active }
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let disposed = false
    let raf = 0
    let renderer: THREE.WebGLRenderer | null = null
    let resizeObserver: ResizeObserver | null = null

    try {
      const width = Math.max(1, host.clientWidth)
      const height = Math.max(1, host.clientHeight)
      const frame = terrainFrame(world)

      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance', logarithmicDepthBuffer: true })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
      renderer.setSize(width, height, false)
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 0.78
      renderer.domElement.style.width = '100%'
      renderer.domElement.style.height = '100%'
      renderer.domElement.style.display = 'block'
      renderer.domElement.setAttribute('aria-label', '红门御道 1:1 泰山地形行走视图')
      host.appendChild(renderer.domElement)

      const scene = new THREE.Scene()
      scene.fog = new THREE.Fog(0x8fa6a0, 3200, 22000)

      const camera = new THREE.PerspectiveCamera(62, width / height, 0.35, 70000)
      camera.position.set(frame.centerX + 3600, 5400, frame.centerZ + 10600)

      // Dawn sky dome.
      const skyMaterial = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          topColor: { value: new THREE.Color('#07171f') },
          midColor: { value: new THREE.Color('#31525a') },
          horizonColor: { value: new THREE.Color('#e6b17a') },
          bottomColor: { value: new THREE.Color('#26322e') },
        },
        vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'varying vec3 vDir;',
          'uniform vec3 topColor;',
          'uniform vec3 midColor;',
          'uniform vec3 horizonColor;',
          'uniform vec3 bottomColor;',
          'void main() {',
          '  vec3 d = normalize(vDir);',
          '  float h = d.y;',
          '  vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.16, h));',
          '  col = mix(col, topColor, smoothstep(0.12, 0.62, h));',
          '  col = mix(col, bottomColor, smoothstep(0.0, 0.3, -h));',
          '  gl_FragColor = vec4(col, 1.0);',
          '  #include <tonemapping_fragment>',
          '  #include <colorspace_fragment>',
          '}',
        ].join('\n'),
      })
      const sky = new THREE.Mesh(new THREE.SphereGeometry(42000, 32, 16), skyMaterial)
      sky.frustumCulled = false
      sky.renderOrder = -10
      scene.add(sky)

      // Terrain: same 1:1 DEM mesh and contour shader as the homepage world.
      const geometry = buildTerrainGeometry(terrain, world, terrainCorners)
      const contourMaterial = new THREE.MeshStandardMaterial({ color: 0xd8d5c2, vertexColors: true, roughness: 0.93, metalness: 0.02 })
      applyContourShader(contourMaterial)
      const terrainMesh = new THREE.Mesh(geometry, contourMaterial)
      terrainMesh.frustumCulled = false
      scene.add(terrainMesh)

      const hemi = new THREE.HemisphereLight(0xa9c7d4, 0x1d2620, 0.86)
      scene.add(hemi)
      const sun = new THREE.DirectionalLight(0xffd9a8, 1.85)
      sun.position.set(frame.centerX + frame.spanX * 0.5, 12500, frame.centerZ + frame.spanZ * 0.34)
      sun.target.position.set(frame.centerX, 500, frame.centerZ)
      scene.add(sun)
      scene.add(sun.target)

      // Trail ribbon: wide glow underlay + crisp gold path.
      const glowMaterial = new THREE.MeshBasicMaterial({
        color: 0xf0c37a,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
      const glowRibbon = new THREE.Mesh(buildRibbon(centerline, 9, 0.55), glowMaterial)
      glowRibbon.renderOrder = 2
      scene.add(glowRibbon)
      const ribbonMaterial = new THREE.MeshBasicMaterial({
        color: 0xe8c684,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        toneMapped: false,
      })
      const ribbon = new THREE.Mesh(buildRibbon(centerline, 2.4, 0.75), ribbonMaterial)
      ribbon.renderOrder = 3
      scene.add(ribbon)

      // Overview route line, shown for the intro and outro establishing shots.
      const linePositions: number[] = []
      for (let i = 0; i < centerline.points.length; i++) {
        linePositions.push(centerline.points[i][0], centerline.cameraY[i] + 0.5, centerline.points[i][2])
      }
      const glowLineGeometry = new LineGeometry()
      glowLineGeometry.setPositions(linePositions)
      const lineGlowMaterial = new LineMaterial({ color: 0xf0c37a, linewidth: 9, transparent: true, opacity: 0.2, depthWrite: false })
      const lineMainMaterial = new LineMaterial({ color: 0xffe3ab, linewidth: 2.6, transparent: true, opacity: 0.96 })
      lineGlowMaterial.resolution.set(width, height)
      lineMainMaterial.resolution.set(width, height)
      const lineGroup = new THREE.Group()
      lineGroup.add(new Line2(glowLineGeometry, lineGlowMaterial))
      lineGroup.add(new Line2(glowLineGeometry, lineMainMaterial))
      scene.add(lineGroup)

      // Stop beacons (26 soft gold sprites).
      const beaconTexture = makeBeaconTexture()
      const beaconMaterial = new THREE.SpriteMaterial({
        map: beaconTexture,
        color: 0xffeecc,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
      const beacons = new THREE.Group()
      for (const stop of stops) {
        const sample = centerline.sample(stop.distM)
        const sprite = new THREE.Sprite(beaconMaterial)
        sprite.position.set(sample.x, centerline.cameraYAt(stop.distM) + 1.5, sample.z)
        sprite.scale.set(26, 26, 1)
        beacons.add(sprite)
      }
      scene.add(beacons)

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

      const size = { w: width, h: height }
      const resize = () => {
        const w = Math.max(1, host.clientWidth)
        const h = Math.max(1, host.clientHeight)
        if (w === size.w && h === size.h) return
        size.w = w
        size.h = h
        renderer?.setSize(w, h, false)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
        lineGlowMaterial.resolution.set(w, h)
        lineMainMaterial.resolution.set(w, h)
      }
      resizeObserver = new ResizeObserver(resize)
      resizeObserver.observe(host)

      const animate = (now: number) => {
        if (disposed) return
        raf = requestAnimationFrame(animate)
        const live = liveRef.current
        if (!live.active) {
          lastNow = now
          return
        }
        const dt = Math.min(0.1, Math.max(0.001, (now - lastNow) / 1000))
        lastNow = now

        if (live.mode === 'walk') {
          if (lastMode !== 'walk' || !lookInit) {
            curDist = live.distance
            lookInit = false
          }
          lastMode = 'walk'
          const target = live.distance
          if (Math.abs(target - curDist) > 260) curDist = target
          else curDist += (target - curDist) * (1 - Math.exp(-dt * 7))
          // Trail-following chase camera: a few metres behind and above the route point,
          // looking ahead along the centerline. At 46 m DEM resolution a 1.65 m eye-level
          // view would sit inside a single raster triangle, so the walk view follows the
          // route from a low ridge vantage instead (still 1:1 metres, elevation hugging).
          const backDist = Math.max(0, curDist - 16)
          const behind = centerline.sample(backDist)
          camera.position.set(behind.x, centerline.cameraYAt(backDist) + 5.5, behind.z)
          const aheadDist = Math.min(centerline.totalM, curDist + 26)
          const ahead = centerline.sample(aheadDist)
          desired.set(ahead.x, centerline.cameraYAt(aheadDist) + 0.6, ahead.z)
          if (!lookInit) {
            lookVec.copy(desired)
            lookInit = true
          } else {
            lookVec.lerp(desired, 1 - Math.exp(-dt * 4.5))
          }
          camera.lookAt(lookVec)
          if (lastFov !== 56) {
            lastFov = 56
            camera.fov = 56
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

        sky.position.copy(camera.position)
        renderer?.render(scene, camera)
      }
      raf = requestAnimationFrame(animate)
      setError(null)

      return () => {
        disposed = true
        if (raf) cancelAnimationFrame(raf)
        resizeObserver?.disconnect()
        disposeObject(scene)
        geometry.dispose()
        contourMaterial.dispose()
        skyMaterial.dispose()
        beacons.traverse((node) => {
          const sprite = node as THREE.Sprite
          if (sprite.isSprite) sprite.material.dispose()
        })
        beaconTexture.dispose()
        renderer?.dispose()
        renderer?.forceContextLoss()
        if (renderer && renderer.domElement.parentElement === host) host.removeChild(renderer.domElement)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      disposed = true
      if (raf) cancelAnimationFrame(raf)
      resizeObserver?.disconnect()
      renderer?.dispose()
      if (renderer && renderer.domElement.parentElement === host) host.removeChild(renderer.domElement)
      return undefined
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
