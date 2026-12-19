/** M11-A2/r2 physics page: Rapier3D free-walk on the unified terrain + street/corridor streaming + third-person avatar. */
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { asset } from '../lib/asset'
import { useV2Data } from '../v2/useV2Data'
import { loadUnifiedWorldAssets } from '../v2/unified/worldAssets'
import { createGrandStage } from '../v2/grand/stage'
import type { GamePhysics } from '../game/rapierPhysics'

const EYE_HEIGHT = 1.62

export type PhysicsArea = 'hongmen' | 'daimiao' | 'shibapan' | 'street' | 'shibapan-corridor' | 'corridor'

interface AreaConfig {
  label: string
  stopId: string
  spawn: [number, number]
  spawnAlt: Array<[number, number]>
  yaw: number
  hint: string
  special?: 'street' | 'corridor' | 'corridor-full'
}

const AREAS: Record<PhysicsArea, AreaConfig> = {
  hongmen: { label: '红门', stopId: 'hongmengong', spawn: [-259.45, -1720], spawnAlt: [[-259.45, -1760], [-280, -1710], [-259.45, -1780.47]], yaw: 0, hint: '红门宫 · 登山起点' },
  daimiao: { label: '岱庙', stopId: 'daimiao', spawn: [46.62, 369.07], spawnAlt: [[45, 353], [0, 380], [0, 400], [46.62, 340]], yaw: 0, hint: '岱庙 · 正阳门南侧' },
  shibapan: { label: '十八盘', stopId: 'shibapan', spawn: [-2058, -6247], spawnAlt: [[-2091, -6304], [-2156, -6411], [-2120, -6340], [-2140, -6400]], yaw: 0.52, hint: '十八盘 · 开山第一级台阶' },
  street: { label: '古街', stopId: '', spawn: [-202, 230, -1575] as unknown as [number, number], spawnAlt: [], yaw: 0, hint: '关帝庙→红门宫 古风商铺街', special: 'street' },
  'shibapan-corridor': { label: '御道·十八盘', stopId: '', spawn: [-2057.6, -6246.3], spawnAlt: [], yaw: 0.735, hint: 'man-shibapan 起点 s=8251.5', special: 'corridor' },
  corridor: { label: '全御道', stopId: '', spawn: [-200, -3.3], spawnAlt: [], yaw: 0, hint: '0–10.4 km 全御道走廊 · ?s=<起点m>', special: 'corridor-full' },
}

export function asPhysicsArea(value: string | undefined): PhysicsArea {
  return value === 'hongmen' || value === 'daimiao' || value === 'shibapan' || value === 'street' || value === 'shibapan-corridor' || value === 'corridor' ? value : 'street'
}

export const PHYSICS_AREA_OPTIONS: Array<{ id: PhysicsArea; label: string; hint: string }> = [
  { id: 'street', label: '古街', hint: '关帝庙→红门宫 古风商铺街 · 默认' },
  { id: 'corridor', label: '全御道', hint: '0–10.4 km 全御道走廊流加载 (?s= 起点)' },
  { id: 'shibapan-corridor', label: '御道·十八盘', hint: '十八盘精修走廊 · 御道登顶' },
  { id: 'hongmen', label: '红门宫', hint: '红门宫 · 登山起点' },
  { id: 'daimiao', label: '岱庙', hint: '岱庙 · 正阳门南侧' },
  { id: 'shibapan', label: '十八盘（旧区）', hint: '十八盘 · 开山第一级台阶' },
]

export interface PhysicsHudState {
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
  third: boolean
  avatar: string
  sNow: number | null
  chunks: string
  yaw: number
  pitch: number
}

const initialHud = (area: PhysicsArea): PhysicsHudState => ({
  phase: 'loading', message: '正在载入地形与 Rapier 物理世界…', area,
  x: 0, y: 0, z: 0, grounded: false, speed: 0, fps: 0,
  colliders: 0, triangles: 0, locked: false, third: false, avatar: '—', sNow: null, chunks: '', yaw: 0, pitch: -0.05,
})

interface CorridorProfile { arrays: { s: number[]; x: number[]; y: number[]; z: number[]; tx: number[]; tz: number[] } }
interface CorridorChunkMeta { index: number; id: string; glb: string; fromM: number; toM: number; bounds: { min: number[]; max: number[] } }
interface CorridorManifest { chunks: CorridorChunkMeta[] }

function nearestProfileRow(p: CorridorProfile, x: number, z: number): { idx: number; s: number; lateral: number } {
  const a = p.arrays
  let best = -1
  let bestD = Infinity
  for (let i = 0; i < a.s.length; i += 6) {
    const dx = a.x[i] - x, dz = a.z[i] - z
    const d = dx * dx + dz * dz
    if (d < bestD) { bestD = d; best = i }
  }
  for (let i = Math.max(0, best - 8); i < Math.min(a.s.length, best + 8); i++) {
    const dx = a.x[i] - x, dz = a.z[i] - z
    const d = dx * dx + dz * dz
    if (d < bestD) { bestD = d; best = i }
  }
  const lat = (x - a.x[best]) * -a.tz[best] + (z - a.z[best]) * a.tx[best]
  return { idx: best, s: a.s[best], lateral: lat }
}

export interface HikePhysicsPageProps {
  area?: string
  /** M11-r3: render only the fill-stage host (shell owns HUD/chrome). */
  embedded?: boolean
  /** Shell: pause/menu/start gate for keyboard + look input. */
  inputEnabled?: boolean
  /** Shell settings (deg); default 72. */
  fov?: number
  /** Shell settings multiplier for pointer-lock look; default 1. */
  sensitivity?: number
  /** Shell HUD data feed (throttled hud state, includes yaw/third/phase). */
  onHudChange?: (hud: PhysicsHudState) => void
}

export function HikePhysicsPage({ area: areaParam, embedded = false, inputEnabled = true, fov = 72, sensitivity = 1, onHudChange }: HikePhysicsPageProps) {
  const area = asPhysicsArea(areaParam)
  const cfg = AREAS[area]
  const initialS = (() => {
    const raw = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('s')
    const n = raw == null || raw === '' ? 0 : Number(raw)
    return Number.isFinite(n) ? Math.max(0, Math.min(10412, n)) : 0
  })()
  // M11 r6c prototype: ?strip=1 in corridor-full replaces chunk trimesh colliders with a synthesized
  // profile-following walk strip (cols lat −2.3/0/+2.3), sidestepping overlapping upper switchback branches.
  // r6m: profile-strip walk collider is now the DEFAULT for corridor-full (segment runs reached s=10412.1).
  // `?nostrip=1` falls back to the old chunk-trimesh collider behaviour (also accepts explicit ?strip=1).
  const stripMode = area === 'corridor' && new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('nostrip') !== '1'
  const data = useV2Data()
  const hostRef = useRef<HTMLDivElement>(null)
  const [hud, setHud] = useState<PhysicsHudState>(() => initialHud(area))
  const keysRef = useRef(new Set<string>())
  const activeRef = useRef(true)
  activeRef.current = inputEnabled
  const sensRef = useRef(1)
  sensRef.current = sensitivity
  const fovRef = useRef(72)
  fovRef.current = fov
  const camRef = useRef<THREE.PerspectiveCamera | null>(null)

  useEffect(() => { if (!inputEnabled) keysRef.current.clear() }, [inputEnabled])
  useEffect(() => { onHudChange?.(hud) }, [hud, onHudChange])
  useEffect(() => {
    const cam = camRef.current
    if (!cam) return
    cam.fov = fov
    cam.updateProjectionMatrix()
  }, [fov])

  useEffect(() => {
    const host = hostRef.current
    if (!host || !data.world || !data.terrain) return
    let disposed = false
    let raf = 0
    let physics: GamePhysics | null = null
    let stage: Awaited<ReturnType<typeof createGrandStage>> | null = null
    let renderer: THREE.WebGLRenderer | null = null
    let avatar: { root: THREE.Object3D; update: (dt: number, i: Record<string, number>) => string; snapshot: () => unknown } | null = null
    let spring: { camera: THREE.PerspectiveCamera; update: (dt: number, t: THREE.Vector3, p: Record<string, number>) => { armLength: number; blocked: boolean }; setColliders: (o: THREE.Object3D[]) => void } | null = null
    let thirdPerson = false
    let avatarHeading = 0
    let visualRoots: THREE.Object3D[] = []
    let corridor: {
      profile: CorridorProfile
      chunks: CorridorChunkMeta[]
      loaded: Map<number, { root: THREE.Object3D; collider: unknown; tris: number }>
      loading: Set<number>
      desired: number[]
      sNow: number
      sAt: (x: number, z: number) => number
    } | null = null
    let streetLane: number[][] | null = null
    const keys = keysRef.current
    let jumpQueued = false
    let yaw = cfg.yaw
    let pitch = -0.05
    let locked = false
    let lastHud = 0
    let fps = 0
    let last = performance.now()
    let extraColliders = 0
    let stationTris = 0
    let hasStationCollider = false
    let fallRespawns = 0
    let spawnYaw = cfg.yaw
    let chunkTris = 0
    let propsTris = 0
    let stripTris = 0
    let stripCollider: unknown = null
    let restPropsTris = 0
    let streetStreamOn = false
    let streetStreaming = false
    let streetStreamRoot: THREE.Object3D | null = null
    let streetStreamColliders: unknown[] = []
    let streetStreamColliderCount = 0
    let propsStreamOn = false
    let propsStreaming = false
    let propsStreamRoot: THREE.Object3D | null = null
    let propsStreamCollider: unknown = null
    const canvasListeners: Array<[string, EventListener]> = []
    const winListeners: Array<[string, EventListener]> = []
    const docListeners: Array<[string, EventListener]> = []

    const updateHud = (patch: Partial<PhysicsHudState>) => setHud((prev) => ({ ...prev, ...patch }))

    const onKeyDown = (e: KeyboardEvent) => {
      if (!activeRef.current) return
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
      if (e.code === 'Space' && !keys.has('Space')) jumpQueued = true
      if (e.code === 'KeyC' && !keys.has('KeyC')) {
        thirdPerson = !thirdPerson
        if (avatar) avatar.root.visible = thirdPerson
        updateHud({ third: thirdPerson })
      }
      keys.add(e.code)
    }
    const onKeyUp = (e: KeyboardEvent) => { keys.delete(e.code) }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    winListeners.push(['keydown', onKeyDown as EventListener], ['keyup', onKeyUp as EventListener])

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
        const onCanvasClick = () => {
          if (!activeRef.current) return
          if (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) return
          if (document.pointerLockElement !== canvas) void canvas.requestPointerLock?.()
        }
        canvas.addEventListener('click', onCanvasClick)
        canvasListeners.push(['click', onCanvasClick as EventListener])

        const camera = new THREE.PerspectiveCamera(fovRef.current, width / height, 0.05, 160000)
        camera.rotation.order = 'YXZ'
        camRef.current = camera
        const onMouseMove = (e: MouseEvent) => {
          if (document.pointerLockElement !== canvas || !activeRef.current) return
          yaw -= e.movementX * 0.0022 * sensRef.current
          pitch = Math.max(-1.35, Math.min(1.35, pitch - e.movementY * 0.0022 * sensRef.current))
        }
        document.addEventListener('mousemove', onMouseMove)
        docListeners.push(['mousemove', onMouseMove as EventListener])
        const onLock = () => { locked = document.pointerLockElement === canvas; updateHud({ locked }) }
        document.addEventListener('pointerlockchange', onLock)
        docListeners.push(['pointerlockchange', onLock as EventListener])

        const { createGamePhysics, initRapier, loadGlbTrimesh } = await import('../game/rapierPhysics')
        const RAPIER = (await import('@dimforge/rapier3d-compat')).default
        const unified = await loadUnifiedWorldAssets()
        if (disposed) return
        stage = await createGrandStage({
          renderer, world: data.world!, terrain: data.terrain!, terrainCorners: data.terrainCorners,
          anchors: unified ? unified.anchors : [], routeLine: null, mood: 'day', detailRadius: 0, showCity: false,
          unified, lod0Radius: 220, maxLod0: 2,
        })
        if (disposed) { stage.dispose(); return }
        // M11 r5b: in the full-corridor walk the unified site layer (26 LOD1 + near LOD0) overlaps the
        // detailed route: guandimiao LOD1/LOD0 covers s 1634–1686 and made s1652 a dark screen. The stage
        // reads unified.anchors itself (options.anchors is ignored when unified is set), so hide the whole
        // UnifiedSites group after creation; corridor chunks / street / props streaming stay intact.
        if (area === 'corridor') stage.stations.group.visible = false
        stage.setViewport(width, height)
        visualRoots = [stage.terrainMesh]

        const anchor = unified?.anchors.find((a) => a.id === cfg.stopId)
        let spawnXZ: [number, number] = [cfg.spawn[0], cfg.spawn[1]]
        let spawnGround: number | null = null
        let terrainFilter: ((cx: number, cz: number, minX: number, maxX: number, minZ: number, maxZ: number) => boolean) | undefined

        // ── area-specific world prep before the Rapier world is created ──
        const initialChunkIndexes: number[] = []
        const isFullCorridor = area === 'corridor'
        if (area === 'shibapan-corridor' || isFullCorridor) {
          const [manRes, profRes] = await Promise.all([
            fetch(asset('v3/corridor/manifest.json'), { cache: 'no-store' }),
            fetch(asset('v3/corridor/profile.json'), { cache: 'no-store' }),
          ])
          const man = (await manRes.json()) as CorridorManifest
          const prof = (await profRes.json()) as CorridorProfile
          const sStart = isFullCorridor ? initialS : 8251.5
          if (!isFullCorridor) {
            // Hole in the 46 m terrain collider: union bbox of chunks 040..044 (old 1.7 m lip lives here).
            let hx0 = Infinity, hx1 = -Infinity, hz0 = Infinity, hz1 = -Infinity
            for (const c of man.chunks) {
              if (c.index < 40 || c.index > 44) continue
              hx0 = Math.min(hx0, c.bounds.min[0]); hx1 = Math.max(hx1, c.bounds.max[0])
              hz0 = Math.min(hz0, c.bounds.min[2]); hz1 = Math.max(hz1, c.bounds.max[2])
            }
            // Drop any 46 m terrain triangle whose XZ bounds touch the hole (a centroid-only test left
            // stray big triangles overhanging the corridor at ~1182 m and blocking the stairs again).
            terrainFilter = (_cx, _cz, minX, maxX, minZ, maxZ) => maxX < hx0 || minX > hx1 || maxZ < hz0 || minZ > hz1
          }
          corridor = {
            profile: prof, chunks: man.chunks, loaded: new Map(), loading: new Set(), desired: [], sNow: sStart,
            sAt: (x, z) => nearestProfileRow(prof, x, z).s,
          }
          const ci = man.chunks.findIndex((c) => sStart >= c.fromM && sStart < c.toM)
          if (isFullCorridor) {
            // full 10.4 km: start with current + next 2 chunks; stream from current s (no terrain collider).
            if (ci >= 0) initialChunkIndexes.push(ci, ci + 1, ci + 2)
          } else {
            initialChunkIndexes.push(40, 41, 42, 43)
          }
          const i0 = Math.max(0, prof.arrays.s.findIndex((v) => v >= sStart))
          spawnXZ = [prof.arrays.x[i0], prof.arrays.z[i0]]
          spawnGround = prof.arrays.y[i0]
          yaw = Math.atan2(-prof.arrays.tx[i0], -prof.arrays.tz[i0])
          spawnYaw = yaw
        }

        let streetGltfRoot: THREE.Object3D | null = null
        if (area === 'street') {
          const gltf = await new GLTFLoader().loadAsync(asset('v3/street/street-full.glb'))
          streetGltfRoot = gltf.scene
          stage.scene.add(gltf.scene)
          visualRoots.push(gltf.scene)
          const colRes = await fetch(asset('v3/street/street-colliders.json'), { cache: 'no-store' })
          const cols = (await colRes.json()) as { lane: { points: number[][]; fromS: number; sampleStepM: number } }
          streetLane = cols.lane.points
        }

        // ── Rapier world ──
        const ray0 = new THREE.Raycaster(new THREE.Vector3(cfg.spawn[0], 6000, cfg.spawn[1]), new THREE.Vector3(0, -1, 0), 0, 20000)
        let spawnY = ray0.intersectObject(stage.terrainMesh, false)[0]?.point.y ?? 0
        if (spawnGround != null) spawnY = spawnGround
        await initRapier()
        if (disposed) return
        physics = createGamePhysics(stage.terrainMesh.geometry, [spawnXZ[0], spawnY, spawnXZ[1]], terrainFilter, isFullCorridor)

        // ── M11 r6c prototype: profile-strip walk collider (corridor-full, ?strip=1 only) ──
        //      cols lat −2.3/0/+2.3 from profile y+crossSectionDy; rebuilt as a local s-window (±stripwin m)
        //      because the corridor ribbon self-overlaps far-away branches (world-builder topmost scan).
        const stripQ = new URLSearchParams(window.location.hash.split('?')[1] ?? '')
        const stripWinRaw = stripQ.get('stripwin')
        // r6d: world-builder's scan says asymmetric windows alone do not clear the remaining blocked rows;
        // keep the symmetric ±10 window + the 52-row skip list S2: excluded rows are dropped before
        // triangulation so the strip bridges across the gaps (blocked set → 0).
        const stripAhead = (() => { const v = stripQ.get('stripahead') ?? stripWinRaw ?? 10; const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 10 })()
        const stripBack = (() => { const v = stripQ.get('stripback') ?? stripWinRaw ?? 10; const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 10 })()
        const stripRebuild = Math.max(1, Math.min(3, stripAhead * 0.4))
        // S2 skip rows (inclusive profile row indices) from world-builder .tmp/m11r7-strip-skip-rows-S2.json
        const stripSkipExtra = (stripQ.get('skipmore') ?? '').split(',').filter(Boolean).map((x) => x.split('-').map(Number)).filter((v) => v.length === 2 && Number.isFinite(v[0]) && Number.isFinite(v[1])) as Array<[number, number]>
        const skipOffRaw = stripQ.get('skipoff') ?? ''
        const skipOff = skipOffRaw.split(',').filter(Boolean).map((x) => x.split('-').map(Number)).filter((v) => v.length === 2 && Number.isFinite(v[0]) && Number.isFinite(v[1])) as Array<[number, number]>
        // r6l: 7616–7625 un-skipped — world-builder: no skip gives both blocked=0 and a climbable bridge there;
        // the loop is a continuous ramp (max 106%) that the raised 60°/58° slope limits climb (7613→7705 verified).
        const stripSkipRanges: Array<[number, number]> = [...([[1881, 1888], [1899, 1903], [3802, 3809], [6268, 6277], [7544, 7553], [9738, 9757], [11344, 11347], [11877, 11884], [11916, 11919], [12085, 12086], [12094, 12094], [12284, 12287], [12745, 12754]] as Array<[number, number]>), ...stripSkipExtra].filter(([x0, x1]) => !skipOff.some(([o0, o1]) => o0 === x0 && o1 === x1))
        const stripSkipped = (i: number) => stripSkipRanges.some(([x0, x1]) => i >= x0 && i <= x1)
        let stripCenter = -1
        const buildStripWindow = (sCenter: number) => {
          if (!stripMode || !corridor || !physics) return
          const a = corridor.profile.arrays
          const pExt = corridor.profile as CorridorProfile & { lats?: number[]; crossSectionDy?: number[] }
          const lats = pExt.lats ?? [-2.3, 0, 2.3]
          const dys = pExt.crossSectionDy ?? [0, 0.035, 0]
          const dyAt = (lat: number) => {
            if (lat <= lats[0]) return dys[0]
            for (let k = 1; k < lats.length; k++) {
              if (lat <= lats[k]) { const t = (lat - lats[k - 1]) / (lats[k] - lats[k - 1]); return dys[k - 1] + (dys[k] - dys[k - 1]) * t }
            }
            return dys[dys.length - 1]
          }
          let lo = 0
          while (lo < a.s.length && a.s[lo] < sCenter - stripBack) lo++
          let hi = a.s.length - 1
          while (hi > 0 && a.s[hi] > sCenter + stripAhead) hi--
          // r6e: the window boundary can fall inside a skip range (e.g. center 1878, window ends 1888,
          // skip 1881–1888) → extend to the first non-skipped row so the bridge quad still exists.
          while (hi < a.s.length - 1 && stripSkipped(hi)) hi++
          while (lo > 0 && stripSkipped(lo)) lo--
          const kept: number[] = []
          for (let i = lo; i <= hi; i++) if (!stripSkipped(i)) kept.push(i)
          if (kept.length < 2) return
          const n = kept.length
          const cols = [-2.3, 0, 2.3]
          const pos = new Float32Array(n * 3 * 3)
          for (let r = 0; r < n; r++) {
            const i = kept[r]
            const nx = -a.tz[i], nz = a.tx[i]
            for (let c = 0; c < 3; c++) {
              const lat = cols[c]
              const k = (r * 3 + c) * 3
              pos[k] = a.x[i] + nx * lat
              pos[k + 1] = a.y[i] + dyAt(lat)
              pos[k + 2] = a.z[i] + nz * lat
            }
          }
          const idx = new Uint32Array((n - 1) * 2 * 6)
          let q = 0
          for (let r = 0; r < n - 1; r++) {
            for (let c = 0; c < 2; c++) {
              const v0 = r * 3 + c, v1 = r * 3 + c + 1, v2 = (r + 1) * 3 + c, v3 = (r + 1) * 3 + c + 1
              idx[q++] = v0; idx[q++] = v2; idx[q++] = v1
              idx[q++] = v1; idx[q++] = v2; idx[q++] = v3
            }
          }
          if (stripCollider) { try { physics.world.removeCollider(stripCollider as never, true) } catch { /* already gone */ } }
          else extraColliders += 1
          stripCollider = physics.world.createCollider(RAPIER.ColliderDesc.trimesh(pos, idx).setFriction(0.85))
          stripTris = idx.length / 3
          stripCenter = sCenter
          host.dataset.physicsStrip = '1'
          host.dataset.physicsStripTris = String(stripTris)
        }

        // ── r6f: monotonic progress-s for strip mode. xz→s is ambiguous inside switchback overlaps
        // (same xz maps to 1878 lower leg and 1884 upper leg); search only a local band around the last
        // progressS and tie-break by |row.y − feetY| so the walked-to level wins. ──
        let progressS = initialS
        const progressRow = (x: number, z: number, feetY?: number) => {
          if (!corridor) return { idx: 0, s: progressS, lateral: 0 }
          const a = corridor.profile.arrays
          const sLo = progressS - 4, sHi = progressS + 12
          let lo = 0, hi = a.s.length - 1
          while (lo < hi) { const mid = (lo + hi) >> 1; if (a.s[mid] < sLo) lo = mid + 1; else hi = mid }
          let best = -1, bestD = Infinity
          for (let i = lo; i < a.s.length && a.s[i] <= sHi; i++) {
            const dx = a.x[i] - x, dz = a.z[i] - z
            const d = dx * dx + dz * dz
            if (d < bestD) { bestD = d; best = i }
          }
          if (best < 0) { const nr = nearestProfileRow(corridor.profile, x, z); progressS = nr.s; return nr }
          if (feetY != null) {
            let c2 = -1, c2e = Infinity
            for (let i = lo; i < a.s.length && a.s[i] <= sHi; i++) {
              const dx = a.x[i] - x, dz = a.z[i] - z
              if (dx * dx + dz * dz <= bestD + 0.5) {
                const e = Math.abs(a.y[i] - feetY)
                if (e < c2e) { c2e = e; c2 = i }
              }
            }
            if (c2 >= 0) best = c2
          }
          progressS = a.s[best]
          const lat = (x - a.x[best]) * -a.tz[best] + (z - a.z[best]) * a.tx[best]
          return { idx: best, s: a.s[best], lateral: lat }
        }
        if (stripMode) {
          buildStripWindow(initialS)
          // r6k: s 7544–7626 is a 106–109% grade ramp (45–47.5°); default slide angle 36° makes the capsule
          // slide / lose grounding there. Strip prototype only: raise climb/slide limits above 47.5°.
          try {
            physics.controller.setMaxSlopeClimbAngle((60 * Math.PI) / 180)
            physics.controller.setMinSlopeSlideAngle((58 * Math.PI) / 180)
          } catch { /* controller api */ }
          // bridge quads can leave a ~0.5 m lip; strip prototype only: raise autostep to 1.0 m.
          try { physics.controller.enableAutostep(1.0, 0.1, true) } catch { /* controller api */ }
        }

        // ── street colliders (OBBs from street-colliders.json) ──
        if (area === 'street') {
          const colRes = await fetch(asset('v3/street/street-colliders.json'), { cache: 'no-store' })
          const cols = (await colRes.json()) as { colliders: Array<{ center: number[]; halfExtents: number[]; yawRad: number }> }
          const q = new THREE.Quaternion()
          for (const c of cols.colliders) {
            q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), c.yawRad)
            physics.world.createCollider(
              RAPIER.ColliderDesc.cuboid(c.halfExtents[0], c.halfExtents[1], c.halfExtents[2])
                .setTranslation(c.center[0], c.center[1], c.center[2])
                .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
            )
          }
          extraColliders = cols.colliders.length
        }

        // ── corridor chunks: visuals + trimesh colliders (initial load) ──
        const loadCorridorChunk = async (index: number) => {
          if (!corridor || corridor.loaded.has(index) || corridor.loading.has(index)) return
          const meta = corridor.chunks.find((c) => c.index === index)
          if (!meta || !physics) return
          corridor.loading.add(index)
          try {
            const mod = await import('../game/rapierPhysics')
            const g = await mod.loadGltfWithTrimesh(asset(meta.glb))
            if (disposed || !physics) return
            stage?.scene.add(g.scene)
            // street owns the look inside s 1600–1910: hide the corridor chunk mesh (collider stays) so its
            // road strip does not poke through the street paving (visual clash seen at s~1760).
            if (streetStreamOn) g.scene.visible = false
            visualRoots.push(g.scene)
            const collider = stripMode ? null : physics.world.createCollider(RAPIER.ColliderDesc.trimesh(g.vertices, g.indices).setFriction(0.85))
            corridor.loaded.set(index, { root: g.scene, collider, tris: g.triangles })
            chunkTris += g.triangles
            if (!stripMode) extraColliders += 1
            if (spring) spring.setColliders(visualRoots)
            updateHud({ chunks: [...corridor.loaded.keys()].sort((a, b) => a - b).map((i) => 'c' + String(i).padStart(3, '0')).join(' ') })
          } catch (err) {
            console.warn('[corridor] chunk failed:', index, err instanceof Error ? err.message : String(err))
          } finally {
            corridor?.loading.delete(index)
          }
        }
        const unloadCorridorChunk = (index: number) => {
          if (!corridor || !physics) return
          const entry = corridor.loaded.get(index)
          if (!entry) return
          try { if (entry.collider) physics.world.removeCollider(entry.collider as never, true) } catch { /* already gone */ }
          entry.root.removeFromParent()
          visualRoots = visualRoots.filter((r) => r !== entry.root)
          corridor.loaded.delete(index)
          chunkTris = Math.max(0, chunkTris - entry.tris)
          if (entry.collider) extraColliders = Math.max(0, extraColliders - 1)
          if (spring) spring.setColliders(visualRoots)
        }
        const syncCorridorChunks = (desired: number[]) => {
          if (!corridor) return
          corridor.desired = desired
          for (const i of [...corridor.loaded.keys()]) if (!desired.includes(i)) unloadCorridorChunk(i)
          for (const i of desired) void loadCorridorChunk(i)
          if (spring) spring.setColliders(visualRoots)
        }
        // ── M11 r5: full 御道 = one continuous route. Based on current s, stream the street visuals +
        //    457 OBB colliders around s 1600–1910 and props-shibapan (638.6m kit) + collider around 8240–8900.
        //    They are unloaded when the walker leaves the range. shibapan-corridor keeps its static props.
        const streamStreetSet = async (on: boolean) => {
          if (!isFullCorridor || streetStreaming || on === streetStreamOn) return
          streetStreaming = true
          try {
            if (on) {
              const gltf = await new GLTFLoader().loadAsync(asset('v3/street/street-full.glb'))
              if (disposed || !physics) return
              const colRes = await fetch(asset('v3/street/street-colliders.json'), { cache: 'no-store' })
              const cols = (await colRes.json()) as { colliders: Array<{ center: number[]; halfExtents: number[]; yawRad: number }> }
              streetStreamRoot = gltf.scene
              stage?.scene.add(gltf.scene)
              visualRoots.push(gltf.scene)
              const q = new THREE.Quaternion()
              for (const c of cols.colliders) {
                q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), c.yawRad)
                streetStreamColliders.push(physics.world.createCollider(
                  RAPIER.ColliderDesc.cuboid(c.halfExtents[0], c.halfExtents[1], c.halfExtents[2])
                    .setTranslation(c.center[0], c.center[1], c.center[2])
                    .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
                ))
              }
              streetStreamColliderCount = cols.colliders.length
              extraColliders += streetStreamColliderCount
              streetStreamOn = true
            } else {
              for (const c of streetStreamColliders) { try { physics?.world.removeCollider(c as never, true) } catch { /* gone */ } }
              streetStreamColliders = []
              extraColliders = Math.max(0, extraColliders - streetStreamColliderCount)
              streetStreamColliderCount = 0
              streetStreamRoot?.removeFromParent()
              visualRoots = visualRoots.filter((r) => r !== streetStreamRoot)
              streetStreamRoot = null
              streetStreamOn = false
            }
            // street on → hide corridor chunk meshes (colliders stay); off → show them again.
            if (corridor) for (const e of corridor.loaded.values()) e.root.visible = !streetStreamOn
            // M11 r5c: the old UnifiedTrail mesh (v2/world/trail.glb) also runs through the street section and
            // showed as a wedge/beam at s1760/1800. Hide it only while the street stream is on; restore after.
            const unifiedTrail = stage?.scene.getObjectByName('UnifiedTrail')
            if (unifiedTrail) unifiedTrail.visible = !streetStreamOn
            if (spring) spring.setColliders(visualRoots)
          } catch (err) {
            console.warn('[stream] street failed:', err instanceof Error ? err.message : String(err))
          } finally {
            streetStreaming = false
          }
        }
        const streamPropsSet = async (on: boolean) => {
          if (!isFullCorridor || propsStreaming || on === propsStreamOn) return
          propsStreaming = true
          try {
            if (on) {
              const pm = await import('../game/rapierPhysics')
              const pg = await pm.loadGltfWithTrimesh(asset('v3/corridor/props-shibapan.glb'))
              if (disposed || !physics) return
              propsStreamRoot = pg.scene
              stage?.scene.add(pg.scene)
              visualRoots.push(pg.scene)
              propsStreamCollider = physics.world.createCollider(RAPIER.ColliderDesc.trimesh(pg.vertices, pg.indices).setFriction(0.8))
              propsTris = pg.triangles
              extraColliders += 1
              propsStreamOn = true
            } else {
              if (propsStreamCollider) { try { physics?.world.removeCollider(propsStreamCollider as never, true) } catch { /* gone */ } }
              propsStreamCollider = null
              extraColliders = Math.max(0, extraColliders - 1)
              propsStreamRoot?.removeFromParent()
              visualRoots = visualRoots.filter((r) => r !== propsStreamRoot)
              propsStreamRoot = null
              propsTris = 0
              propsStreamOn = false
            }
            if (spring) spring.setColliders(visualRoots)
          } catch (err) {
            console.warn('[stream] props failed:', err instanceof Error ? err.message : String(err))
          } finally {
            propsStreaming = false
          }
        }
        const syncWorldStreams = async (sNow: number) => {
          if (!isFullCorridor) return
          await streamStreetSet(sNow >= 1600 && sNow <= 1910)
          await streamPropsSet(sNow >= 8240 && sNow <= 8900)
        }
        if ((area === 'shibapan-corridor' || isFullCorridor) && corridor) {
          for (const i of initialChunkIndexes) await loadCorridorChunk(i)
        }

        // ── M11 r4b: full 十八盘 638.6m props kit (831 props: 635 balustrade / pine 60 / cypress 45 / rock 88 / stele 3)
        //    supersedes props-man18-60m.glb (do NOT load both). One vertex-colour mesh + trimesh collider. ──
        if (area === 'shibapan-corridor' && corridor) {
          try {
            const pm = await import('../game/rapierPhysics')
            const pg = await pm.loadGltfWithTrimesh(asset('v3/corridor/props-shibapan.glb'))
            if (disposed) return
            stage.scene.add(pg.scene)
            visualRoots.push(pg.scene)
            physics.world.createCollider(RAPIER.ColliderDesc.trimesh(pg.vertices, pg.indices).setFriction(0.8))
            extraColliders += 1
            propsTris = pg.triangles
            if (spring) spring.setColliders(visualRoots)
            host.dataset.physicsProps = String(propsTris)
          } catch (err) {
            console.warn('[props] props-shibapan unavailable:', err instanceof Error ? err.message : String(err))
          }
        }


        // ── M11 r7: default corridor → remaining 9.46km scatter/rails/bridge (props-corridor-rest.glb, 2575 props, 111,176 tris).
        //    The asset's ranges already exclude street (1600–1910) and 18pan (8251.5–8890.1); we load it whole once and use
        //    its full trimesh as collider (rail 758 + 云步桥 + trees/rocks; all placed off the 2.3m walk band). ──
        if (isFullCorridor) {
          try {
            const pm = await import('../game/rapierPhysics')
            const rg = await pm.loadGltfWithTrimesh(asset('v3/corridor/props-corridor-rest.glb'))
            if (disposed) return
            stage.scene.add(rg.scene)
            visualRoots.push(rg.scene)
            physics.world.createCollider(RAPIER.ColliderDesc.trimesh(rg.vertices, rg.indices).setFriction(0.8))
            extraColliders += 1
            restPropsTris = rg.triangles
            host.dataset.physicsRestProps = String(restPropsTris)
          } catch (err) {
            console.warn('[props] corridor-rest unavailable:', err instanceof Error ? err.message : String(err))
          }
        }
        // full corridor: preload whatever s-range assets apply to the initial spawn s (street or 18pan props).
        if (isFullCorridor) await syncWorldStreams(initialS)

        // ── station LOD0 trimesh collider (legacy 3 areas) ──
        if (!cfg.special) {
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
        }

        physics.world.step()
        physics.world.step()

        // ── spawn ──
        if ((cfg.special === 'corridor' || cfg.special === 'corridor-full') && corridor) {
          // spawn from the corridor profile at s=8251.5 / initialS (already set above)
        } else if (cfg.special === 'street' && streetLane) {
          const i = Math.max(0, Math.min(streetLane.length - 1, Math.round((1700 - 1652.6) / 1)))
          const pt = streetLane[i]
          spawnXZ = [pt[1], pt[3]]
          spawnGround = physics.groundAt(spawnXZ[0], spawnXZ[1]) ?? pt[2]
          yaw = Math.atan2(-pt[4], -pt[5])
        } else {
          let chosen = false
          for (const cand of [cfg.spawn, ...cfg.spawnAlt]) {
            if (cand.length < 2) continue
            const gy = physics.groundAt(cand[0], cand[1])
            if (gy == null) continue
            const rr = new THREE.Raycaster(new THREE.Vector3(cand[0], 6000, cand[1]), new THREE.Vector3(0, -1, 0), 0, 20000)
            const th = rr.intersectObject(stage.terrainMesh, false)[0]?.point.y
            if (th == null || gy - th <= 6) { spawnXZ = [cand[0], cand[1]]; spawnGround = gy; chosen = true; break }
          }
          if (!chosen) spawnGround = physics.groundAt(spawnXZ[0], spawnXZ[1]) ?? spawnY
        }
        if (spawnGround == null) spawnGround = physics.groundAt(spawnXZ[0], spawnXZ[1]) ?? spawnY
        physics.teleport(spawnXZ[0], spawnGround + 0.02, spawnXZ[1])
        pitch = -0.05

        // ── avatar (third-person, C toggle; default first) ──
        try {
          const avMod = await import('../game/avatar')
          const gltf = await new GLTFLoader().loadAsync(asset('v3/avatar/taishan-xingzhe.glb'))
          const ctrl = new avMod.AvatarController(gltf, { walkSpeed: 2.7, runSpeed: 6.0 })
          stage.scene.add(ctrl.root)
          ctrl.root.visible = false
          try { avMod.dressXingzhe(ctrl) } catch { /* optional hat */ }
          avatar = ctrl as unknown as typeof avatar
          spring = new avMod.SpringArmCamera({
            fov: 62, near: 0.12, far: 160000, distance: 4.6, targetHeight: 1.35, pitch: 0.22,
            collisionObjects: visualRoots, groundSampler: (x: number, z: number) => physics?.groundAt(x, z) ?? null,
          }) as unknown as typeof spring
          stage.scene.add(spring!.camera)
        } catch (err) {
          console.warn('[avatar] unavailable:', err instanceof Error ? err.message : String(err))
        }

        const st0 = physics.state()
        camera.position.set(st0.x, st0.y + EYE_HEIGHT, st0.z)

        const resize = () => {
          if (!renderer) return
          const w = Math.max(1, host.clientWidth)
          const h = Math.max(1, host.clientHeight)
          renderer.setSize(w, h)
          camera.aspect = w / h
          camera.updateProjectionMatrix()
          if (spring) { spring.camera.aspect = w / h; spring.camera.updateProjectionMatrix() }
          stage?.setViewport(w, h)
        }
        window.addEventListener('resize', resize)
        winListeners.push(['resize', resize as EventListener])

        Object.assign(window, {
          __hikePhysics: {
            area,
            state: () => physics?.state(),
            groundAt: (x: number, z: number) => physics?.groundAt(x, z) ?? null,
            teleport: (x: number, z: number) => {
              if (!physics) return null
              const gy = physics.groundAt(x, z) ?? 0
              physics.teleport(x, gy + 0.02, z)
              if (stripMode && corridor) progressS = nearestProfileRow(corridor.profile, x, z).s
              return gy
            },
            setView: (nextYaw: number, nextPitch = 0) => { yaw = nextYaw; pitch = nextPitch },
            setThirdPerson: (v: boolean) => { thirdPerson = v; if (avatar) avatar.root.visible = v; updateHud({ third: v }) },
            thirdPerson: () => thirdPerson,
            avatarSnapshot: () => avatar?.snapshot() ?? null,
            laneAt: (s: number) => {
              if (!streetLane) return null
              const i = Math.round(s - 1652.6)
              return streetLane[Math.max(0, Math.min(streetLane.length - 1, i))]
            },
            corridorS: (x: number, z: number) => (stripMode && corridor ? progressRow(x, z, physics?.state().y).s : corridor?.sAt(x, z) ?? null),
            profileAt: (s: number) => {
              if (!corridor) return null
              const a = corridor.profile.arrays
              let lo = 0, hi = a.s.length - 1
              while (lo < hi) { const mid = (lo + hi) >> 1; if (a.s[mid] < s) lo = mid + 1; else hi = mid }
              const i = Math.max(0, Math.min(a.s.length - 1, lo))
              return { s: a.s[i], x: a.x[i], y: a.y[i], z: a.z[i], tx: a.tx[i], tz: a.tz[i] }
            },
            respawns: () => fallRespawns,
            chunkTris: () => chunkTris,
            propsTris: () => propsTris,
            strip: () => stripMode,
            stripTris: () => stripTris,
            progressS: () => progressS,
            stripCenter: () => stripCenter,
            hitInfo: (x: number, z: number) => {
              if (!physics) return null
              const ray = new RAPIER.Ray({ x, y: 6000, z }, { x: 0, y: -1, z: 0 })
              const hit = physics.world.castRay(ray, 12000, true) as unknown as { collider?: { handle?: number }; toi?: number } | null
              if (!hit) return null
              const h = hit.collider?.handle ?? -1
              const toHandle = (c: unknown) => (c as { handle?: number } | null)?.handle ?? -2
              return {
                y: +(6000 - (hit.toi ?? 0)).toFixed(2), handle: h,
                isStrip: stripCollider != null && toHandle(stripCollider) === h,
                isStreet: streetStreamColliders.some((c) => toHandle(c) === h),
                streetIndex: streetStreamColliders.findIndex((c) => toHandle(c) === h),
                isProps: propsStreamCollider != null && toHandle(propsStreamCollider) === h,
              }
            },
            corridorInfo: (x: number, z: number) => {
              if (!corridor) return null
              const r = stripMode ? progressRow(x, z, physics?.state().y) : nearestProfileRow(corridor.profile, x, z)
              return { s: r.s, lateral: r.lateral, tx: corridor.profile.arrays.tx[r.idx], tz: corridor.profile.arrays.tz[r.idx], cy: corridor.profile.arrays.y[r.idx] }
            },
            corridorChunks: () => corridor ? [...corridor.loaded.keys()].sort((a, b) => a - b) : null,
            streams: () => ({ street: streetStreamOn, props: propsStreamOn, streetColliders: streetStreamColliderCount }),
            addWall: async (x: number, z: number, yawDeg: number, w: number, h: number, d: number) => {
              if (!physics) return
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
            simulate: (seconds: number, opts?: { forward?: number; strafe?: number; run?: boolean; jump?: boolean; yaw?: number }) => {
              if (!physics) return null
              const steps = Math.max(1, Math.round(seconds * 60))
              let st = physics.state()
              for (let i = 0; i < steps; i++) {
                st = physics.step(1 / 60, {
                  forward: opts?.forward ?? 0, strafe: opts?.strafe ?? 0, run: opts?.run ?? false,
                  jump: Boolean(opts?.jump && i === 0), yaw: opts?.yaw ?? yaw,
                })
                // full-corridor QA: deterministic fall-off detection (same rule as the animate loop).
                if (area === 'corridor' && corridor) {
                  const inf = stripMode ? progressRow(st.x, st.z, st.y) : nearestProfileRow(corridor.profile, st.x, st.z)
                  if (Math.abs(inf.lateral) > 8 || st.y < corridor.profile.arrays.y[inf.idx] - 5) {
                    fallRespawns += 1
                    physics.teleport(spawnXZ[0], spawnGround! + 0.02, spawnXZ[1])
                    if (stripMode) progressS = initialS
                    yaw = spawnYaw
                    st = physics.state()
                    break
                  }
                }
              }
              return st
            },
            /** M11 r6 QA: fixed-60Hz follow run, re-aimed every steerEvery steps toward a look-ahead
             *  centreline point (handles hairpins where per-row tangents are noisy) plus a small lateral
             *  centering bias + strafe. Returns the path trace + final row.
             *  opts.stopAt default 8320 (the 18pan 60m QA); full route uses stopAt:10412. */
            simulateFollow: (seconds: number, opts?: { stopAt?: number; lookAhead?: number; steerEvery?: number }) => {
              const cor = corridor
              if (!physics || !cor) return null
              let st = physics.state()
              const steps = Math.max(1, Math.round(seconds * 60))
              const trace: Array<{ t: number; s: number; y: number; lateral: number; g: boolean }> = []
              const a = cor.profile.arrays
              const stopAt = opts?.stopAt ?? 8320
              const lookAhead = opts?.lookAhead ?? 3
              const steerEvery = opts?.steerEvery ?? 6
              let yawNow = yaw
              let strafe = 0
              let info = stripMode ? progressRow(st.x, st.z, st.y) : nearestProfileRow(cor.profile, st.x, st.z)
              const rowAtS = (s: number) => {
                let lo = 0, hi = a.s.length - 1
                while (lo < hi) { const mid = (lo + hi) >> 1; if (a.s[mid] < s) lo = mid + 1; else hi = mid }
                return Math.max(0, Math.min(a.s.length - 1, lo))
              }
              const pExt2 = cor.profile as CorridorProfile & { lats?: number[]; crossSectionDy?: number[] }
              const lats2 = pExt2.lats ?? [-2.3, 0, 2.3]
              const dys2 = pExt2.crossSectionDy ?? [0, 0.035, 0]
              const dyAtLat = (lat: number) => {
                if (lat <= lats2[0]) return dys2[0]
                for (let k = 1; k < lats2.length; k++) {
                  if (lat <= lats2[k]) { const t = (lat - lats2[k - 1]) / (lats2[k] - lats2[k - 1]); return dys2[k - 1] + (dys2[k] - dys2[k - 1]) * t }
                }
                return dys2[dys2.length - 1]
              }
              let floorClamps = 0, floorBypasses = 0
              for (let i = 0; i < steps; i++) {
                if (i % steerEvery === 0) {
                  info = stripMode ? progressRow(st.x, st.z, st.y) : nearestProfileRow(cor.profile, st.x, st.z)
                  let j = rowAtS(info.s + lookAhead)
                  // r6h: switchback chords (skip ranges) — steer to the first non-skipped row ahead (bridge
                  // chord target) instead of a centreline point behind the turnaround.
                  if (stripMode) { while (j < a.s.length - 1 && stripSkipped(j)) j++ }
                  yawNow = Math.atan2(-(a.x[j] - st.x), -(a.z[j] - st.z)) + Math.max(-0.3, Math.min(0.3, info.lateral * 0.15))
                  strafe = Math.max(-0.6, Math.min(0.6, -info.lateral * 0.7))
                }
                const prevX = st.x, prevZ = st.z
                st = physics.step(1 / 60, { forward: 1, strafe, run: false, jump: false, yaw: yawNow })
                if (stripMode) {
                  // r6g option(b) ceiling clamp prototype: profile floor y(s)+crossSectionDy(lateral) is
                  // authoritative for capsule Y; a blocked overlap step is bypassed along the same heading.
                  const after = progressRow(st.x, st.z, st.y)
                  const floorHere = a.y[after.idx] + dyAtLat(after.lateral)
                  const moved = Math.hypot(st.x - prevX, st.z - prevZ)
                  if (moved < 0.028) {
                    const bx = prevX - Math.sin(yawNow) * 0.25
                    const bz = prevZ - Math.cos(yawNow) * 0.25
                    const pr = progressRow(bx, bz)
                    const fl = a.y[pr.idx] + dyAtLat(pr.lateral)
                    physics.teleport(bx, fl + 0.02, bz)
                    st = physics.state()
                    floorBypasses += 1
                    buildStripWindow(pr.s) // re-centre the ±10 window at the new progress s
                  } else if (Math.abs(st.y - floorHere) > 0.25 && (() => {
                    // r6k: on very steep ramps (>50% grade) a per-step y residual is normal — skip clamping there.
                    const ni = Math.min(a.s.length - 1, after.idx + 1)
                    const ds = Math.max(0.05, a.s[ni] - a.s[after.idx])
                    return Math.abs(a.y[ni] - a.y[after.idx]) / ds <= 0.5
                  })()) {
                    physics.teleport(st.x, floorHere + 0.02, st.z)
                    st = physics.state()
                    floorClamps += 1
                  }
                }
                if (i % 30 === 29) {
                  const tr = stripMode ? progressRow(st.x, st.z, st.y) : nearestProfileRow(cor.profile, st.x, st.z)
                  trace.push({ t: +((i + 1) / 60).toFixed(1), s: +tr.s.toFixed(1), y: +st.y.toFixed(1), lateral: +tr.lateral.toFixed(2), g: st.grounded })
                  if (stripMode && Math.abs(tr.s - stripCenter) > stripRebuild) buildStripWindow(tr.s)
                  if (tr.s >= stopAt) break
                }
              }
              const fin = stripMode ? progressRow(st.x, st.z, st.y) : nearestProfileRow(cor.profile, st.x, st.z)
              return { s: +fin.s.toFixed(1), y: +st.y.toFixed(1), z: +st.z.toFixed(1), grounded: st.grounded, trace, floorClamps, floorBypasses }
            },
            colliders: () => physics?.colliderCount ?? 0,
            triangles: () => physics?.triangleCount ?? 0,
            stationTris: () => stationTris,
            stage: () => stage,
            camera: () => camera,
            spring: () => spring,
          },
        })

        host.dataset.physicsReady = '1'
        host.dataset.physicsArea = area
        host.dataset.physicsColliders = String(physics.colliderCount + extraColliders + (hasStationCollider ? 1 : 0))
        host.dataset.physicsTriangles = String(physics.triangleCount + stationTris + chunkTris + propsTris + stripTris + restPropsTris)
        updateHud({
          phase: 'ready', message: '物理世界就绪：点击画面锁定鼠标，WASD 自由行走 / C 切换第三人称', area,
          colliders: physics.colliderCount + extraColliders + (hasStationCollider ? 1 : 0),
          triangles: physics.triangleCount + stationTris + chunkTris + propsTris + stripTris + restPropsTris,
          chunks: corridor ? [...corridor.loaded.keys()].sort((a, b) => a - b).map((i) => 'c' + String(i).padStart(3, '0')).join(' ') : '',
        })

        let streamAt = 0
        const updateChunkStreaming = (now: number, x: number, z: number) => {
          const cor = corridor
          if (!cor || (area !== 'shibapan-corridor' && area !== 'corridor') || now - streamAt < 350) return
          streamAt = now
          const nr = stripMode ? progressRow(x, z, physics?.state().y) : nearestProfileRow(cor.profile, x, z)
          cor.sNow = nr.s
          if (stripMode && Math.abs(nr.s - stripCenter) > stripRebuild) buildStripWindow(nr.s)
          const ci = cor.chunks.findIndex((c) => nr.s >= c.fromM && nr.s < c.toM)
          if (ci < 0) return
          const desired: number[] = []
          // shibapan-corridor keeps one chunk behind (prev+next2); full-corridor streaming loads current+next2
          // and unloads the chunk behind once s leaves it.
          const lo = area === 'corridor' ? ci : Math.max(0, ci - 1)
          for (let k = lo; k <= Math.min(cor.chunks.length - 1, ci + 2); k++) desired.push(cor.chunks[k].index)
          const same = desired.length === cor.desired.length && desired.every((v, i) => v === cor.desired[i])
          if (!same) syncCorridorChunks(desired)
          // M11 r5: based on current s, stream the street visuals/colliders and the 18pan props.
          if (isFullCorridor) void syncWorldStreams(nr.s)
        }

        const animate = (now: number) => {
          if (disposed || !physics || !stage || !renderer) return
          raf = requestAnimationFrame(animate)
          const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
          last = now
          fps = fps ? fps * 0.92 + (1 / dt) * 0.08 : 1 / dt

          const active = activeRef.current
          const fwd = active ? (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) : 0
          const strafe = active ? (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) : 0
          if (active && keys.has('ArrowLeft')) yaw += 1.8 * dt
          if (active && keys.has('ArrowRight')) yaw -= 1.8 * dt
          const run = active && (keys.has('ShiftLeft') || keys.has('ShiftRight'))
          const jump = active && jumpQueued
          jumpQueued = false
          if (active && keys.has('KeyR')) {
            physics.teleport(spawnXZ[0], spawnGround! + 0.02, spawnXZ[1])
            if (stripMode) progressS = initialS
            yaw = spawnYaw
            pitch = -0.05
          }
          const st = physics.step(dt, { forward: fwd, strafe, run, jump, yaw })
          // full-corridor mode has no terrain collider: falling off the corridor (or losing the strip)
          // respawns at the initial s without any hole in the old 46 m terrain.
          if (area === 'corridor' && corridor) {
            const inf = stripMode ? progressRow(st.x, st.z, st.y) : nearestProfileRow(corridor.profile, st.x, st.z)
            if (Math.abs(inf.lateral) > 8 || st.y < corridor.profile.arrays.y[inf.idx] - 5) {
              fallRespawns += 1
              physics.teleport(spawnXZ[0], spawnGround! + 0.02, spawnXZ[1])
              yaw = spawnYaw
              pitch = -0.05
            }
          }
          updateChunkStreaming(now, st.x, st.z)

          if (thirdPerson && avatar && spring) {
            const heading = yaw + Math.PI
            let slope = 0
            const aheadX = st.x - Math.sin(yaw) * 0.9
            const aheadZ = st.z - Math.cos(yaw) * 0.9
            const gyAhead = physics.groundAt(aheadX, aheadZ)
            if (gyAhead != null) slope = Math.atan2(gyAhead - st.y, 0.9)
            avatar.update(dt, { speed: st.speed, slopeRadians: slope, groundY: st.y, heading, x: st.x, z: st.z })
            spring.update(dt, new THREE.Vector3(st.x, st.y, st.z), { yaw, pitch: 0.22, distance: 4.6 })
            spring.camera.aspect = Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight)
            spring.camera.updateProjectionMatrix()
            stage.update(dt, spring.camera, null, null)
            renderer.render(stage.scene, spring.camera)
          } else {
            camera.position.set(st.x, st.y + EYE_HEIGHT, st.z)
            camera.rotation.y = yaw
            camera.rotation.x = pitch
            stage.update(dt, camera, null, null)
            renderer.render(stage.scene, camera)
          }

          if (now - lastHud > 120) {
            lastHud = now
            host.dataset.physicsX = st.x.toFixed(2)
            host.dataset.physicsY = st.y.toFixed(2)
            host.dataset.physicsZ = st.z.toFixed(2)
            host.dataset.physicsGrounded = st.grounded ? '1' : '0'
            host.dataset.physicsSpeed = st.speed.toFixed(2)
            host.dataset.physicsFps = String(Math.round(fps))
            host.dataset.physicsColliders = String(physics.colliderCount + extraColliders + (hasStationCollider ? 1 : 0))
            host.dataset.physicsTriangles = String(physics.triangleCount + stationTris + chunkTris + propsTris + stripTris + restPropsTris)
            host.dataset.physicsRespawns = String(fallRespawns)
            host.dataset.physicsStreams = [streetStreamOn ? 'street' : '', propsStreamOn ? 'props' : ''].filter(Boolean).join('+')
            host.dataset.physicsThirdPerson = thirdPerson ? '1' : '0'
            const snap = avatar ? (avatar.snapshot() as { state?: string } | null) : null
            const sVal = corridor ? nearestProfileRow(corridor.profile, st.x, st.z).s : null
            setHud((prev) => ({
              ...prev, x: st.x, y: st.y, z: st.z, grounded: st.grounded, speed: st.speed, fps: Math.round(fps),
              locked, third: thirdPerson, avatar: snap?.state ?? '—', sNow: sVal, yaw, pitch,
              chunks: corridor ? [...corridor.loaded.keys()].sort((a, b) => a - b).map((i) => 'c' + String(i).padStart(3, '0')).join(' ') : '',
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
  }, [data.world, data.terrain, data.terrainCorners, area, cfg])

  const gotoArea = (next: PhysicsArea) => { window.location.hash = '#/hike?physics=1&area=' + next }

  if (embedded) {
    return (
      <div ref={hostRef} className="hp-host hp-host--embedded" data-physics-ready="0" data-physics-area={area}>
        {hud.phase === 'error' && <div className="hp-embedded-error" role="alert">{hud.message}</div>}
      </div>
    )
  }

  return (
    <div className="hp-page" style={{ maxWidth: 1440, margin: '0 auto', padding: '16px 20px 28px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 16, marginBottom: 10 }}>
        <div>
          <div style={{ fontSize: 12, letterSpacing: '0.18em', color: '#8a7655' }}>M11 · PHYSICS SPIKE</div>
          <h1 style={{ margin: '4px 0 0', fontSize: 30, lineHeight: 1.1 }}>泰山 · Rapier 物理自由行走</h1>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {(Object.keys(AREAS) as PhysicsArea[]).map((id) => (
            <button key={id} type="button" onClick={() => gotoArea(id)}
              style={{ padding: '7px 14px', borderRadius: 999, border: '1px solid ' + (id === area ? '#c79a52' : '#cbd1d6'), background: id === area ? '#c79a52' : '#fff', color: id === area ? '#fff' : '#2c363d', cursor: 'pointer', fontWeight: 600, fontSize: 13 }}>
              {AREAS[id].label}
            </button>
          ))}
        </div>
        <div style={{ fontSize: 13, color: '#5b6670', marginLeft: 'auto' }}>
          点击画面锁定鼠标 · WASD 行走 · Shift 跑 · Space 跳 · C 第三人称 · ← → 转身 · R 重生
        </div>
      </div>
      <div ref={hostRef} className="hp-host" data-physics-ready="0" data-physics-area={area}
        style={{ position: 'relative', width: '100%', height: 'calc(100vh - 190px)', minHeight: 520, background: '#0b141a', borderRadius: 14, overflow: 'hidden' }}>
        {hud.phase !== 'ready' && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#e7eef2', zIndex: 2, background: 'rgba(8,15,20,0.72)' }}>
            <div style={{ fontFamily: 'ui-monospace, monospace', fontSize: 14 }}>{hud.message}</div>
          </div>
        )}
        <div style={{ position: 'absolute', left: 14, top: 14, zIndex: 3, minWidth: 270, padding: '10px 13px', borderRadius: 10, background: 'rgba(7,14,20,0.78)', color: '#e6eef3', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12, lineHeight: 1.6, pointerEvents: 'none' }}>
          <div style={{ color: '#f0c987', fontWeight: 700 }}>● Rapier3D 碰撞自由行走 — {AREAS[area].label}</div>
          <div>位置 x {hud.x.toFixed(1)} · y {hud.y.toFixed(1)} · z {hud.z.toFixed(1)}</div>
          <div>地面 {hud.grounded ? '✓ grounded' : '— 空中'} · 速度 {hud.speed.toFixed(1)} m/s · {hud.fps} fps</div>
          <div>碰撞体 {hud.colliders} · 三角面 {hud.triangles.toLocaleString()}</div>
          <div>第三人称 {hud.third ? '✓ 开' : '关'} · avatar {hud.avatar}</div>
          {hud.sNow != null && <div>走廊 s {hud.sNow.toFixed(1)} · chunks {hud.chunks || '—'}</div>}
          <div style={{ color: '#a9c4d4' }}>WASD 自由走 · Shift 跑 · Space 跳 · C 第三人称 · ←→ 看</div>
        </div>
      </div>
    </div>
  )
}
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
