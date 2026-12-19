/** M11-A2 physics spike page: free-walk with Rapier3D capsule character on the unified terrain. */
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { asset } from '../lib/asset'
import { useV2Data } from '../v2/useV2Data'
import { loadUnifiedWorldAssets } from '../v2/unified/worldAssets'
import { createGrandStage } from '../v2/grand/stage'
import type { GamePhysics } from '../game/rapierPhysics'

/** Eye height above feet (kept local so the Rapier module can stay a lazy dynamic import). */
const EYE_HEIGHT = 1.62

export type PhysicsArea = 'hongmen' | 'daimiao' | 'shibapan'

interface AreaConfig {
  label: string
  stopId: string
  spawn: [number, number]
  spawnAlt: Array<[number, number]>
  yaw: number
  hint: string
}

const AREAS: Record<PhysicsArea, AreaConfig> = {
  hongmen: { label: '红门', stopId: 'hongmengong', spawn: [-259.45, -1720], spawnAlt: [[-259.45, -1760], [-280, -1710], [-259.45, -1780.47]], yaw: 0, hint: '红门宫 · 登山起点' },
  daimiao: { label: '岱庙', stopId: 'daimiao', spawn: [46.62, 369.07], spawnAlt: [[45, 353], [0, 380], [0, 400], [46.62, 340]], yaw: 0, hint: '岱庙 · 正阳门南侧' },
  shibapan: { label: '十八盘', stopId: 'shibapan', spawn: [-2058, -6247], spawnAlt: [[-2091, -6304], [-2156, -6411], [-2120, -6340], [-2140, -6400]], yaw: 0.52, hint: '十八盘 · 开山第一级台阶' },
}

function asArea(value: string | undefined): PhysicsArea {
  return value === 'daimiao' || value === 'shibapan' ? value : 'hongmen'
}

interface Hud {
  phase: 'loading' | 'ready' | 'error'
  message: string
  area: PhysicsArea
  x: number
  y: number
  z: number
  grounded: boolean
  speed: number
  fps: number
  colliders: number
  triangles: number
  locked: boolean
  hasStationCollider: boolean
  stationTris: number
}

const initialHud = (area: PhysicsArea): Hud => ({
  phase: 'loading', message: '正在载入地形与 Rapier 物理世界…', area,
  x: 0, y: 0, z: 0, grounded: false, speed: 0, fps: 0,
  colliders: 0, triangles: 0, locked: false, hasStationCollider: false, stationTris: 0,
})

export function HikePhysicsPage({ area: areaParam }: { area?: string }) {
  const area = asArea(areaParam)
  const cfg = AREAS[area]
  const data = useV2Data()
  const hostRef = useRef<HTMLDivElement>(null)
  const [hud, setHud] = useState<Hud>(() => initialHud(area))
  const [reloadTick, setReloadTick] = useState(0)

  useEffect(() => {
    const host = hostRef.current
    if (!host || !data.world || !data.terrain) return
    let disposed = false
    let raf = 0
    let physics: GamePhysics | null = null
    let stage: Awaited<ReturnType<typeof createGrandStage>> | null = null
    let renderer: THREE.WebGLRenderer | null = null
    const keys = new Set<string>()
    let jumpQueued = false
    let yaw = cfg.yaw
    let pitch = -0.05
    let locked = false
    let lastHud = 0
    let hudFrames = 0
    let hudFpsAt = performance.now()
    let fps = 0
    let last = performance.now()
    let stationTris = 0
    let hasStationCollider = false
    const canvasListeners: Array<[string, EventListener]> = []
    const winListeners: Array<[string, EventListener]> = []
    const docListeners: Array<[string, EventListener]> = []

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
      if (e.code === 'Space' && !keys.has('Space')) jumpQueued = true
      keys.add(e.code)
    }
    const onKeyUp = (e: KeyboardEvent) => { keys.delete(e.code) }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    winListeners.push(['keydown', onKeyDown as EventListener], ['keyup', onKeyUp as EventListener])

    const updateHud = (patch: Partial<Hud>) => setHud((prev) => ({ ...prev, ...patch }))

    const boot = async () => {
      try {
        const width = Math.max(1, host.clientWidth)
        const height = Math.max(1, host.clientHeight)
        renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
        renderer.setSize(width, height)
        renderer.toneMapping = THREE.ACESFilmicToneMapping
        renderer.toneMappingExposure = 1
        renderer.outputColorSpace = THREE.SRGBColorSpace
        const canvas = renderer.domElement
        canvas.style.width = '100%'
        canvas.style.height = '100%'
        canvas.style.display = 'block'
        canvas.tabIndex = 0
        canvas.setAttribute('aria-label', '泰山 Rapier 物理自由行走原型')
        host.appendChild(canvas)
        const onCanvasClick = () => { if (document.pointerLockElement !== canvas) void canvas.requestPointerLock?.() }
        canvas.addEventListener('click', onCanvasClick)
        canvasListeners.push(['click', onCanvasClick as EventListener])

        const camera = new THREE.PerspectiveCamera(72, width / height, 0.05, 160000)
        camera.rotation.order = 'YXZ'

        const onMouseMove = (e: MouseEvent) => {
          if (document.pointerLockElement !== canvas) return
          yaw -= e.movementX * 0.0022
          pitch = Math.max(-1.35, Math.min(1.35, pitch - e.movementY * 0.0022))
        }
        document.addEventListener('mousemove', onMouseMove)
        docListeners.push(['mousemove', onMouseMove as EventListener])
        const onLock = () => { locked = document.pointerLockElement === canvas }
        document.addEventListener('pointerlockchange', onLock)
        docListeners.push(['pointerlockchange', onLock as EventListener])

        // Rapier (WASM) is loaded lazily only when this physics page is opened.
        const { createGamePhysics, initRapier, loadGlbTrimesh } = await import('../game/rapierPhysics')
        const RAPIER = (await import('@dimforge/rapier3d-compat')).default
        const unified = await loadUnifiedWorldAssets()
        if (disposed) return
        stage = await createGrandStage({
          renderer,
          world: data.world!,
          terrain: data.terrain!,
          terrainCorners: data.terrainCorners,
          anchors: unified ? unified.anchors : [],
          routeLine: null,
          mood: 'day',
          detailRadius: 0,
          showCity: false,
          unified,
          lod0Radius: 220,
          maxLod0: 2,
        })
        if (disposed) { stage.dispose(); return }
        stage.setViewport(width, height)

        const anchor = unified?.anchors.find((a) => a.id === cfg.stopId)
        const sx = anchor?.x ?? cfg.spawn[0]
        const sz = anchor?.z ?? cfg.spawn[1]
        const rayc = new THREE.Raycaster(new THREE.Vector3(cfg.spawn[0], 6000, cfg.spawn[1]), new THREE.Vector3(0, -1, 0), 0, 20000)
        const hit = rayc.intersectObject(stage.terrainMesh, false)[0]
        const spawnY = hit ? hit.point.y : (anchor?.y ?? 0)
        initRapier().then(() => undefined)
        await initRapier()
        if (disposed) return
        physics = createGamePhysics(stage.terrainMesh.geometry, [cfg.spawn[0], spawnY, cfg.spawn[1]])

        // Station LOD0 trimesh collider (walls / stairs / platforms) — fetched lazily for the area's stop only.
        try {
          if (anchor?.lod0Path) {
            const tri = await loadGlbTrimesh(asset(anchor.lod0Path))
            if (disposed) return
            const body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
            physics.world.createCollider(RAPIER.ColliderDesc.trimesh(tri.vertices, tri.indices).setFriction(0.8), body)
            stationTris = tri.triangles
            hasStationCollider = true
          }
        } catch (err) {
          console.warn('[physics] station collider unavailable:', err instanceof Error ? err.message : String(err))
        }

        // Query pipeline is populated on the first world.step().
        physics.world.step()
        physics.world.step()
        // Pick an open ground spawn (avoid landing on a station roof): candidates whose top collider is
        // within 1.2 m of the raw terrain surface.
        let spawnXZ: [number, number] = [cfg.spawn[0], cfg.spawn[1]]
        let spawnGround = spawnY
        for (const cand of [cfg.spawn, ...cfg.spawnAlt]) {
          const gy = physics.groundAt(cand[0], cand[1])
          if (gy == null) continue
          const rr = new THREE.Raycaster(new THREE.Vector3(cand[0], 6000, cand[1]), new THREE.Vector3(0, -1, 0), 0, 20000)
          const th = rr.intersectObject(stage.terrainMesh, false)[0]?.point.y
          // Allow stair/platform tops a few metres above the DEM; reject roofs/upper storeys.
          if (th == null || gy - th <= 6) { spawnXZ = cand; spawnGround = gy; break }
        }
        physics.teleport(spawnXZ[0], spawnGround + 0.02, spawnXZ[1])
        if (anchor) { yaw = cfg.yaw; pitch = -0.05 }

        const st0 = physics.state()
        camera.position.set(st0.x, st0.y + EYE_HEIGHT, st0.z)

        const resize = () => {
          if (!renderer) return
          const w = Math.max(1, host.clientWidth)
          const h = Math.max(1, host.clientHeight)
          renderer.setSize(w, h)
          camera.aspect = w / h
          camera.updateProjectionMatrix()
          stage?.setViewport(w, h)
        }
        window.addEventListener('resize', resize)
        winListeners.push(['resize', resize as EventListener])

        // debug/QA hook
        Object.assign(window, {
          __hikePhysics: {
            area,
            state: () => physics?.state(),
            groundAt: (x: number, z: number) => physics?.groundAt(x, z) ?? null,
            teleport: (x: number, z: number) => {
              if (!physics) return null
              const gy = physics.groundAt(x, z) ?? 0
              physics.teleport(x, gy + 0.02, z)
              return gy
            },
            setView: (nextYaw: number, nextPitch = 0) => { yaw = nextYaw; pitch = nextPitch },
            addWall: async (x: number, z: number, yawDeg: number, w: number, h: number, d: number) => {
              if (!physics) return
              const RAPIER = (await import('@dimforge/rapier3d-compat')).default
              const gy = physics.groundAt(x, z) ?? 0
              const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (yawDeg * Math.PI) / 180)
              const body = physics.world.createRigidBody(
                RAPIER.RigidBodyDesc.fixed().setTranslation(x, gy + h / 2, z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
              )
              physics.world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2), body)
              const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: 0x9aa3ab, roughness: 0.9 }))
              mesh.position.set(x, gy + h / 2, z)
              mesh.quaternion.copy(q)
              mesh.name = 'PhysicsTestWall'
              stage?.scene.add(mesh)
            },
            colliders: () => physics?.colliderCount ?? 0,
            triangles: () => physics?.triangleCount ?? 0,
            stationTris: () => stationTris,
            stage: () => stage,
            camera: () => camera,
            // Deterministic fixed-step simulation for QA (independent of headless SwiftShader fps).
            simulate: (seconds: number, opts?: { forward?: number; strafe?: number; run?: boolean; jump?: boolean; yaw?: number }) => {
              if (!physics) return null
              const steps = Math.max(1, Math.round(seconds * 60))
              let st = physics.state()
              for (let i = 0; i < steps; i++) {
                st = physics.step(1 / 60, {
                  forward: opts?.forward ?? 0,
                  strafe: opts?.strafe ?? 0,
                  run: opts?.run ?? false,
                  jump: Boolean(opts?.jump && i === 0),
                  yaw: opts?.yaw ?? yaw,
                })
              }
              return st
            },
          },
        })

        host.dataset.physicsReady = '1'
        host.dataset.physicsArea = area
        host.dataset.physicsColliders = String(physics.colliderCount + (hasStationCollider ? 1 : 0))
        host.dataset.physicsTriangles = String(physics.triangleCount + stationTris)
        updateHud({
          phase: 'ready', message: '物理世界就绪：点击画面锁定鼠标，WASD 自由行走', area,
          colliders: physics.colliderCount + (hasStationCollider ? 1 : 0),
          triangles: physics.triangleCount + stationTris,
          hasStationCollider, stationTris, grounded: true,
        })

        const animate = (now: number) => {
          if (disposed || !physics || !stage || !renderer) return
          raf = requestAnimationFrame(animate)
          const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
          last = now
          fps = fps ? fps * 0.92 + (1 / dt) * 0.08 : 1 / dt

          const fwd = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0)
          const strafe = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0)
          if (keys.has('ArrowLeft')) yaw += 1.8 * dt
          if (keys.has('ArrowRight')) yaw -= 1.8 * dt
          const run = keys.has('ShiftLeft') || keys.has('ShiftRight')
          const jump = jumpQueued
          jumpQueued = false
          if (keys.has('KeyR')) {
            physics.teleport(spawnXZ[0], spawnGround + 0.02, spawnXZ[1])
            yaw = cfg.yaw
            pitch = -0.05
          }
          const st = physics.step(dt, { forward: fwd, strafe, run, jump, yaw })
          camera.position.set(st.x, st.y + EYE_HEIGHT, st.z)
          camera.rotation.y = yaw
          camera.rotation.x = pitch
          stage.update(dt, camera, null, null)
          renderer.render(stage.scene, camera)

          if (now - lastHud > 120) {
            lastHud = now
            hudFrames += 1
            if (now - hudFpsAt > 600) {
              fps = (hudFrames * 1000) / (now - hudFpsAt)
              hudFrames = 0
              hudFpsAt = now
            }
            host.dataset.physicsX = st.x.toFixed(2)
            host.dataset.physicsY = st.y.toFixed(2)
            host.dataset.physicsZ = st.z.toFixed(2)
            host.dataset.physicsGrounded = st.grounded ? '1' : '0'
            host.dataset.physicsSpeed = st.speed.toFixed(2)
            host.dataset.physicsFps = String(Math.round(fps))
            setHud((prev) => ({
              ...prev,
              x: st.x, y: st.y, z: st.z, grounded: st.grounded, speed: st.speed, fps: Math.round(fps),
              locked, colliders: prev.colliders, triangles: prev.triangles,
            }))
          }
        }
        raf = requestAnimationFrame(animate)
      } catch (err) {
        console.error('[physics] boot failed', err)
        updateHud({ phase: 'error', message: err instanceof Error ? err.message : String(err) })
      }
    }
    void boot()

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      for (const [type, fn] of winListeners) window.removeEventListener(type, fn)
      for (const [type, fn] of docListeners) document.removeEventListener(type, fn)
      for (const [type, fn] of canvasListeners) (host.querySelector('canvas') as HTMLElement | null)?.removeEventListener(type, fn)
      physics?.dispose()
      stage?.dispose()
      renderer?.dispose()
      if (renderer && renderer.domElement.parentElement === host) host.removeChild(renderer.domElement)
      renderer?.forceContextLoss?.()
    }
  }, [data.world, data.terrain, data.terrainCorners, area, cfg, reloadTick])

  const gotoArea = (next: PhysicsArea) => {
    window.location.hash = '#/hike?physics=1&area=' + next
  }

  return (
    <div className="hp-page" style={{ maxWidth: 1440, margin: '0 auto', padding: '16px 20px 28px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 16, marginBottom: 10 }}>
        <div>
          <div style={{ fontSize: 12, letterSpacing: '0.18em', color: '#8a7655' }}>M11 · PHYSICS SPIKE</div>
          <h1 style={{ margin: '4px 0 0', fontSize: 30, lineHeight: 1.1 }}>泰山 · Rapier 物理自由行走</h1>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {(Object.keys(AREAS) as PhysicsArea[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => gotoArea(id)}
              style={{
                padding: '7px 14px', borderRadius: 999, border: '1px solid ' + (id === area ? '#c79a52' : '#cbd1d6'),
                background: id === area ? '#c79a52' : '#fff', color: id === area ? '#fff' : '#2c363d', cursor: 'pointer', fontWeight: 600,
              }}
            >
              {AREAS[id].label}
            </button>
          ))}
        </div>
        <div style={{ fontSize: 13, color: '#5b6670', marginLeft: 'auto' }}>
          点击画面锁定鼠标 · WASD 行走 · Shift 跑 · Space 跳 · ← → 转身 · R 重生
        </div>
      </div>
      <div
        ref={hostRef}
        className="hp-host"
        data-physics-ready="0"
        data-physics-area={area}
        style={{ position: 'relative', width: '100%', height: 'calc(100vh - 190px)', minHeight: 520, background: '#0b141a', borderRadius: 14, overflow: 'hidden' }}
      >
        {hud.phase !== 'ready' && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#e7eef2', zIndex: 2, background: 'rgba(8,15,20,0.72)' }}>
            <div style={{ fontFamily: 'ui-monospace, monospace', fontSize: 14 }}>{hud.message}</div>
          </div>
        )}
        <div
          style={{
            position: 'absolute', left: 14, top: 14, zIndex: 3, minWidth: 250, padding: '10px 13px', borderRadius: 10,
            background: 'rgba(7,14,20,0.78)', color: '#e6eef3', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12, lineHeight: 1.6,
            pointerEvents: 'none',
          }}
        >
          <div style={{ color: '#f0c987', fontWeight: 700 }}>● Rapier3D 碰撞自由行走 — {AREAS[area].label}</div>
          <div>位置 x {hud.x.toFixed(1)} · y {hud.y.toFixed(1)} · z {hud.z.toFixed(1)}</div>
          <div>地面 {hud.grounded ? '✓ grounded' : '— 空中'} · 速度 {hud.speed.toFixed(1)} m/s · {hud.fps} fps</div>
          <div>碰撞体 {hud.colliders} · 三角面 {hud.triangles.toLocaleString()}</div>
          <div>站点碰撞 {hud.hasStationCollider ? '✓ ' + hud.stationTris.toLocaleString() + ' tris' : '— (仅地形)'} · 鼠标 {hud.locked ? '已锁定' : '未锁定'}</div>
          <div style={{ color: '#a9c4d4' }}>WASD 自由走 · Shift 跑 · Space 跳 · 鼠标/←→ 看</div>
        </div>
      </div>
    </div>
  )
}
 
 
 
 
 
