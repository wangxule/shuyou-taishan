import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, Eye, Footprints, Maximize2, Minimize2, Mountain, Play, RotateCcw, X } from 'lucide-react'
import { asset } from '../lib/asset'
import { useJson } from '../lib/useJson'
import { fmtInt } from '../v2/data'
import { buildCenterlineRuntime } from '../v2/tour/centerline'
import type { TourData, TourStop } from '../v2/tour/types'
import { useV2Data } from '../v2/useV2Data'
import { HikeWorld, HIKE_DEFAULT_ZOOM, HIKE_ZOOM_MAX, HIKE_ZOOM_MIN, type HikeViewMode } from '../v2/hike/HikeWorld'
import { HikePhysicsShell } from './HikePhysicsShell'

export interface HikePageProps {
  initialStopId?: string | null
}

const MOVE_KEYS = new Set(['KeyW', 'ArrowUp', 'KeyS', 'ArrowDown', 'KeyA', 'ArrowLeft', 'KeyD', 'ArrowRight', 'ShiftLeft', 'ShiftRight'])
const CARDINALS = ['北', '东北', '东', '东南', '南', '西南', '西', '西北']

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

/**
 * #/hike — M11 exclusive immersive hike. Same HikeWorld path-follow movement as M9/M10,
 * now inside a fullscreen game shell: pointer-lock mouse look, minimal cinematic HUD,
 * pause/settings menu (Esc), Fullscreen API (F), HUD toggle (Tab), touch joystick + drag.
 */
function HikePathPage({ initialStopId = null }: HikePageProps) {
  const data = useV2Data()
  const tourState = useJson<TourData>(asset('v2/data/tours/hongmen.json'))
  const centerlineState = useJson<unknown>(asset('v2/data/geo/hongmen-centerline.json'))
  const trailState = useJson<{ centerlineWorld?: number[][] } | null>(asset('v2/world/trail-hike.json'))
  const hintsState = useJson<{ anchors?: Array<{ x: number; z: number; baseElevationM: number; radiusHintM: number }>; blendRule?: string } | null>(asset('v2/world/terrain-anchors-hike.json'))
  const routeState = useJson<{ routes?: Record<string, { label?: string; dIn: number; dOut: number; points: number[][] }> } | null>(asset('v2/world/hike-route.json'))
  const clearanceBlendRule = hintsState.data?.blendRule === 'nearest' ? ('nearest' as const) : ('mean' as const)

  const tour = tourState.data
  const centerline = useMemo(() => {
    if (!data.world || !data.terrain || !centerlineState.data) return null
    return buildCenterlineRuntime(centerlineState.data, data.world, data.terrain, data.terrainCorners)
  }, [data.world, data.terrain, data.terrainCorners, centerlineState.data])

  const trail = useMemo(() => {
    const raw = trailState.data?.centerlineWorld
    if (!centerline || !Array.isArray(raw) || raw.length !== centerline.points.length) return null
    const points = raw.filter((pt) => Array.isArray(pt) && pt.length >= 3 && pt.every((v) => typeof v === 'number')) as number[][]
    if (points.length !== trailState.data?.centerlineWorld?.length) return null
    return { points, cumulative: centerline.cumulative }
  }, [centerline, trailState.data])

  const clearanceAnchors = useMemo(() => {
    const raw = hintsState.data?.anchors
    if (!Array.isArray(raw)) return []
    return raw
      .filter((item) => Number.isFinite(item.x) && Number.isFinite(item.z) && Number.isFinite(item.baseElevationM) && Number.isFinite(item.radiusHintM))
      .map((item) => ({ x: item.x, z: item.z, baseElevationM: item.baseElevationM, radiusHintM: Math.max(1, item.radiusHintM) }))
  }, [hintsState.data])
  const trailSettled = trailState.data !== null || trailState.error !== null
  const hintsSettled = hintsState.data !== null || hintsState.error !== null
  const routeSettled = routeState.data !== null || routeState.error !== null
  const hikeRoutes = routeState.data?.routes ?? null
  const ready = Boolean(tour && centerline && data.world && data.terrain) && trailSettled && hintsSettled && routeSettled
  const loadError = data.error || tourState.error || centerlineState.error

  const totalM = centerline?.totalM ?? 0
  const startStop = initialStopId && tour ? tour.stops.find((stop) => stop.id === initialStopId) ?? null : null
  const initialDistance = startStop?.distM ?? 0

  const [distance, setDistance] = useState(0)
  const [viewMode, setViewMode] = useState<HikeViewMode>('eye')
  const [runLock, setRunLock] = useState(false)
  const [ready2, setReady2] = useState(false)
  const [seekDistance, setSeekDistance] = useState<{ value: number; seq: number } | null>(null)
  const [started, setStarted] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [locked, setLocked] = useState(false)
  const [hudVisible, setHudVisible] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [fov, setFov] = useState(68)
  const [sensitivity, setSensitivity] = useState(1)
  const [headBob, setHeadBob] = useState(true)
  const [yawTick, setYawTick] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const [stick, setStick] = useState({ x: 0, y: 0 })
  const [stickActive, setStickActive] = useState(false)

  const startApplied = useRef(false)
  const seekSeqRef = useRef(0)
  const keysRef = useRef(new Set<string>())
  const yawRef = useRef(0)
  const pitchRef = useRef(0)
  const zoomRef = useRef(HIKE_DEFAULT_ZOOM)
  const dragRef = useRef<{ x: number; y: number } | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const stickRef = useRef<HTMLDivElement | null>(null)
  const stickActiveRef = useRef(false)
  const viewModeRef = useRef<HikeViewMode>(viewMode)
  viewModeRef.current = viewMode
  const startedRef = useRef(started)
  startedRef.current = started
  const menuOpenRef = useRef(menuOpen)
  menuOpenRef.current = menuOpen
  const wasLockedRef = useRef(false)
  const sensitivityRef = useRef(sensitivity)
  sensitivityRef.current = sensitivity
  const noticeTimer = useRef<number | null>(null)

  const say = useCallback((message: string) => {
    setNotice(message)
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(null), 2200)
  }, [])

  // Exclusive shell: hide site chrome + lock page scroll while #/hike is mounted.
  useEffect(() => {
    document.documentElement.classList.add('hike-immersive')
    document.body.classList.add('hike-immersive')
    return () => {
      document.documentElement.classList.remove('hike-immersive')
      document.body.classList.remove('hike-immersive')
    }
  }, [])
  useEffect(() => () => { if (noticeTimer.current) window.clearTimeout(noticeTimer.current) }, [])

  const toggleView = useCallback(() => {
    setViewMode((value) => (value === 'eye' ? 'aerial' : 'eye'))
  }, [])
  const resetLook = useCallback(() => {
    yawRef.current = 0
    pitchRef.current = 0
  }, [])
  const jumpToDistance = useCallback(
    (value: number, reset = false) => {
      if (!centerline) return
      const next = clamp(value, 0, centerline.totalM)
      setDistance(next)
      seekSeqRef.current += 1
      setSeekDistance({ value: next, seq: seekSeqRef.current })
      if (reset) resetLook()
    },
    [centerline, resetLook],
  )
  const jumpToStop = useCallback(
    (stop: TourStop) => {
      jumpToDistance(stop.distM, true)
      window.history.replaceState(null, '', '#/hike?stop=' + stop.id)
    },
    [jumpToDistance],
  )

  // Apply initial stop (deep link) once the world is ready.
  useEffect(() => {
    if (!ready || startApplied.current) return
    startApplied.current = true
    if (initialDistance > 0) {
      setDistance(initialDistance)
      seekSeqRef.current += 1
      setSeekDistance({ value: initialDistance, seq: seekSeqRef.current })
    }
  }, [ready, initialDistance])

  const requestLook = useCallback(() => {
    const el = stageRef.current
    if (!el || document.pointerLockElement === el) return
    if (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) return
    try {
      const result = el.requestPointerLock?.()
      if (result && typeof (result as Promise<void>).catch === 'function') void (result as Promise<void>).catch(() => {})
    } catch {
      // pointer lock is optional; drag-look remains available
    }
  }, [])

  const startHike = useCallback(() => {
    if (!ready || !ready2) return
    setStarted(true)
    startedRef.current = true
    setMenuOpen(false)
    menuOpenRef.current = false
    setHudVisible(true)
    requestLook()
  }, [ready, ready2, requestLook])

  const openMenu = useCallback(() => {
    if (!startedRef.current) return
    keysRef.current.clear()
    menuOpenRef.current = true
    setMenuOpen(true)
    if (document.pointerLockElement) document.exitPointerLock()
  }, [])

  const resumeHike = useCallback(() => {
    if (!startedRef.current) return
    setMenuOpen(false)
    menuOpenRef.current = false
    keysRef.current.clear()
    requestLook()
  }, [requestLook])

  const toggleFullscreen = useCallback(() => {
    const doc = document as Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> }
    const active = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null
    try {
      if (active) {
        const p = doc.exitFullscreen ? doc.exitFullscreen() : doc.webkitExitFullscreen?.()
        if (p && typeof p.catch === 'function') void p.catch(() => {})
      } else {
        const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void }
        const p = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen?.()
        if (p && typeof (p as Promise<void>).catch === 'function') void (p as Promise<void>).catch(() => say('浏览器未允许全屏'))
      }
    } catch {
      say('浏览器未允许全屏')
    }
  }, [say])

  // Pointer lock state: unlocking (Esc / browser) opens the pause/settings menu.
  useEffect(() => {
    const onChange = () => {
      const el = stageRef.current
      const isLocked = Boolean(el && document.pointerLockElement === el)
      setLocked(isLocked)
      if (isLocked) {
        wasLockedRef.current = true
        menuOpenRef.current = false
        setMenuOpen(false)
      } else if (wasLockedRef.current && startedRef.current && !menuOpenRef.current) {
        wasLockedRef.current = false
        keysRef.current.clear()
        menuOpenRef.current = true
        setMenuOpen(true)
      }
    }
    document.addEventListener('pointerlockchange', onChange)
    return () => document.removeEventListener('pointerlockchange', onChange)
  }, [])

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onChange)
    onChange()
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  // Pointer-lock mouse look (sensitivity multiplier from settings).
  useEffect(() => {
    const onMove = (event: MouseEvent) => {
      const el = stageRef.current
      if (!el || document.pointerLockElement !== el) return
      if (!startedRef.current || menuOpenRef.current) return
      const k = 0.0024 * sensitivityRef.current
      yawRef.current -= event.movementX * k
      pitchRef.current = clamp(pitchRef.current - event.movementY * k, -0.85, 0.95)
    }
    document.addEventListener('mousemove', onMove)
    return () => document.removeEventListener('mousemove', onMove)
  }, [])

  useEffect(() => {
    if (!started) return
    const id = window.setInterval(() => setYawTick(yawRef.current), 180)
    return () => window.clearInterval(id)
  }, [started])

  // Keyboard: Enter start/resume, Esc pause, F fullscreen, Tab HUD, V aerial, R level, C third-person placeholder.
  useEffect(() => {
    const keys = keysRef.current
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const code = event.code
      if (code === 'Tab') {
        if (isTypingTarget(event.target)) return
        event.preventDefault()
        if (startedRef.current) setHudVisible((value) => !value)
        return
      }
      if (code === 'Escape') {
        event.preventDefault()
        if (!startedRef.current) return
        if (menuOpenRef.current) resumeHike()
        else openMenu()
        return
      }
      if (code === 'KeyF') {
        event.preventDefault()
        toggleFullscreen()
        return
      }
      if (isTypingTarget(event.target)) return
      if (code === 'Enter') {
        event.preventDefault()
        if (!startedRef.current) startHike()
        else if (menuOpenRef.current) resumeHike()
        return
      }
      if (!startedRef.current || menuOpenRef.current) return
      if (code === 'KeyV') {
        event.preventDefault()
        toggleView()
        return
      }
      if (code === 'KeyR') {
        event.preventDefault()
        resetLook()
        return
      }
      if (code === 'KeyC') {
        event.preventDefault()
        say('第三人称视角 · 预留中（C）')
        return
      }
      if (MOVE_KEYS.has(code)) {
        event.preventDefault()
        keys.add(code)
      }
    }
    const onKeyUp = (event: KeyboardEvent) => { keys.delete(event.code) }
    const clear = () => keys.clear()
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', clear)
      keys.clear()
    }
  }, [toggleView, resetLook, startHike, resumeHike, openMenu, toggleFullscreen, say])

  // Wheel zooms the aerial camera's altitude (only while in 俯瞰).
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (event: WheelEvent) => {
      if (viewModeRef.current !== 'aerial') return
      event.preventDefault()
      zoomRef.current = clamp(zoomRef.current - event.deltaY * 0.55, HIKE_ZOOM_MIN, HIKE_ZOOM_MAX)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('button, a, input, select, textarea, .hike-stick, .hike-touch, .hike-pause, .hike-intro')) return
    if (!startedRef.current || menuOpenRef.current) return
    if (event.pointerType === 'mouse' && !document.pointerLockElement) requestLook()
    dragRef.current = { x: event.clientX, y: event.clientY }
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // pointer capture is best-effort; drag still works while over the stage
    }
  }
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (document.pointerLockElement) return
    const drag = dragRef.current
    if (!drag) return
    const dx = event.clientX - drag.x
    const dy = event.clientY - drag.y
    drag.x = event.clientX
    drag.y = event.clientY
    yawRef.current -= dx * 0.0034 * sensitivity
    pitchRef.current = clamp(pitchRef.current - dy * 0.0026 * sensitivity, -0.85, 0.95)
  }
  const endDrag = () => { dragRef.current = null }

  const updateStick = (clientX: number, clientY: number) => {
    const el = stickRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    let dx = clientX - (rect.left + rect.width / 2)
    let dy = clientY - (rect.top + rect.height / 2)
    const max = rect.width * 0.32
    const len = Math.hypot(dx, dy)
    if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max }
    setStick({ x: dx, y: dy })
    const keys = keysRef.current
    const press = (code: string, on: boolean) => { if (on) keys.add(code); else keys.delete(code) }
    press('KeyW', dy < -max * 0.22)
    press('KeyS', dy > max * 0.22)
    press('KeyA', dx < -max * 0.22)
    press('KeyD', dx > max * 0.22)
  }
  const onStickDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!startedRef.current || menuOpenRef.current) return
    event.stopPropagation()
    event.preventDefault()
    try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* best effort */ }
    stickActiveRef.current = true
    setStickActive(true)
    updateStick(event.clientX, event.clientY)
  }
  const onStickMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!stickActiveRef.current) return
    event.stopPropagation()
    updateStick(event.clientX, event.clientY)
  }
  const endStick = () => {
    stickActiveRef.current = false
    setStickActive(false)
    setStick({ x: 0, y: 0 })
    for (const code of ['KeyW', 'KeyS', 'KeyA', 'KeyD']) keysRef.current.delete(code)
  }

  const elev = centerline ? centerline.sample(distance).y : 0
  const nearestStop = tour
    ? tour.stops.reduce<TourStop | null>((best, stop) => (best === null || Math.abs(stop.distM - distance) < Math.abs(best.distM - distance) ? stop : best), null)
    : null
  const atStop = Boolean(nearestStop && Math.abs(nearestStop.distM - distance) <= 20)
  const nextStop = tour
    ? atStop
      ? nearestStop
      : tour.stops.find((stop) => stop.distM > distance) ?? tour.stops[tour.stops.length - 1] ?? null
    : null
  const nextRemaining = nextStop ? Math.max(0, nextStop.distM - distance) : 0
  const section = tour
    ? tour.sections.find((item) => item.fromDistM != null && distance >= item.fromDistM && distance < (item.toDistM ?? totalM)) ?? null
    : null
  const localRoute = useMemo(() => {
    if (!hikeRoutes) return null
    for (const [id, route] of Object.entries(hikeRoutes)) {
      if (route && distance >= route.dIn && distance < route.dOut) return { id, label: route.label ?? id }
    }
    return null
  }, [hikeRoutes, distance])
  const pct = totalM > 0 ? clamp((distance / totalM) * 100, 0, 100) : 0
  const canStart = ready && ready2

  const elevations = tour?.stops.map((stop) => stop.elevationM) ?? [0]
  const elevationMin = Math.min(...elevations)
  const elevationMax = Math.max(...elevations)
  const altPct = clamp(elevationMax > elevationMin ? ((elev - elevationMin) / (elevationMax - elevationMin)) * 100 : 0, 0, 100)

  const heading = useMemo(() => {
    if (!centerline) return 0
    const a = centerline.sample(distance)
    const b = centerline.sample(Math.min(totalM, distance + 8))
    const pathBearing = (Math.atan2(b.x - a.x, -(b.z - a.z)) * 180) / Math.PI
    return ((pathBearing - (yawTick * 180) / Math.PI) % 360 + 360) % 360
  }, [centerline, distance, totalM, yawTick])
  const cardinal = CARDINALS[Math.round(heading / 45) % 8]

  return (
    <main
      className={'hike-page hike-game' + (hudVisible ? '' : ' is-hud-hidden') + (menuOpen ? ' is-paused' : '')}
      data-hike-mode="route"
      data-hike-view={viewMode}
      data-hike-distance={Math.round(distance)}
      data-hike-ready={canStart ? '1' : '0'}
      data-hike-started={started ? '1' : '0'}
      data-hike-hud={hudVisible ? '1' : '0'}
      data-hike-menu={menuOpen ? '1' : '0'}
      data-hike-locked={locked ? '1' : '0'}
      data-hike-fullscreen={isFullscreen ? '1' : '0'}
      data-hike-fov={fov}
      data-hike-sensitivity={sensitivity.toFixed(2)}
      data-hike-bob={headBob ? '1' : '0'}
      data-hike-heading={Math.round(heading)}
    >
      <div
        className={'hike-stage hike-game__stage' + (viewMode === 'aerial' ? ' is-aerial' : '')}
        ref={stageRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
      >
        {ready && tour && centerline && data.world && data.terrain ? (
          <HikeWorld
            world={data.world}
            terrain={data.terrain}
            terrainCorners={data.terrainCorners}
            centerline={centerline}
            trail={trail}
            clearanceAnchors={clearanceAnchors}
            clearanceBlendRule={clearanceBlendRule}
            hikeRoutes={hikeRoutes}
            stops={tour.stops}
            initialDistance={initialDistance}
            seekDistance={seekDistance}
            viewMode={viewMode}
            runLock={runLock}
            keysRef={keysRef}
            yawRef={yawRef}
            pitchRef={pitchRef}
            zoomRef={zoomRef}
            fov={fov}
            headBob={headBob}
            onDistance={setDistance}
            onReady={() => setReady2(true)}
          />
        ) : (
          <div className="hike-canvas__loading" role="status">
            <span className="v2-pview__spinner" aria-hidden="true" />
            <p>正在铺开泰山与红门御道…</p>
          </div>
        )}

        <div className="hike-stage__vignette" aria-hidden="true" />
        {locked && <div className="hike-reticle" aria-hidden="true" />}

        {started && (
          <>
            <header className="hike-game__top">
              <div className="hike-brand">
                <span className="hike-brand__seal" aria-hidden="true">岱</span>
                <div className="hike-brand__text">
                  <strong>数游泰山</strong>
                  <span>十里御道 · 第一人称徒步</span>
                </div>
              </div>
              <div className="hike-compass" aria-label={'罗盘：' + cardinal + ' ' + Math.round(heading) + ' 度'}>
                <span className="hike-compass__arrow" style={{ transform: 'rotate(' + heading.toFixed(0) + 'deg)' }} aria-hidden="true">▲</span>
                <span className="hike-compass__card">{cardinal}</span>
                <span className="hike-compass__deg">{String(Math.round(heading)).padStart(3, '0')}°</span>
              </div>
              <div className="hike-game__actions">
                <button type="button" onClick={() => setHudVisible(false)} title="隐藏界面（Tab）">隐藏<kbd>Tab</kbd></button>
                <button type="button" onClick={toggleFullscreen} title="全屏（F）">
                  {isFullscreen ? <Minimize2 size={13} aria-hidden="true" /> : <Maximize2 size={13} aria-hidden="true" />}
                  {isFullscreen ? '退出全屏' : '全屏'}<kbd>F</kbd>
                </button>
                <button type="button" onClick={openMenu} title="暂停与设置（Esc）">暂停<kbd>Esc</kbd></button>
              </div>
            </header>

            <div className="hike-altimeter" aria-label={'海拔 ' + fmtInt(elev) + ' 米，线路 ' + fmtInt(elevationMin) + ' 至 ' + fmtInt(elevationMax) + ' 米'}>
              <span className="hike-altimeter__label">海拔</span>
              <div className="hike-altimeter__track">
                <span className="hike-altimeter__fill" style={{ height: altPct.toFixed(1) + '%' }} />
                <i className="hike-altimeter__dot" style={{ bottom: 'calc(' + altPct.toFixed(1) + '% - 4px)' }} />
              </div>
              <span className="hike-altimeter__now">{fmtInt(elev)} m</span>
              <span className="hike-altimeter__max">{fmtInt(elevationMax)}</span>
              <span className="hike-altimeter__min">{fmtInt(elevationMin)}</span>
            </div>

            {nextStop && (
              <div className="hike-game__now">
                <p className="hike-hud__kicker">
                  第 {String(nextStop.order).padStart(2, '0')} 站 · {nextStop.chapter}
                  {section ? ' · ' + section.name : ''}
                  {localRoute ? ' · 站内路线' : ''}
                </p>
                <h2>{nextStop.name}</h2>
                <p className="hike-hud__meta">
                  {nextRemaining <= 1 ? '已到站' : '还有 ' + fmtInt(nextRemaining) + ' m'} · 海拔 {fmtInt(elev)} m · {(distance / 1000).toFixed(2)} / {(totalM / 1000).toFixed(2)} km
                </p>
                {localRoute && <p className="hike-hud__route">站内路线 · {localRoute.label}</p>}
              </div>
            )}

            <div className="hike-hints" aria-hidden="true">
              <span><kbd>W</kbd><kbd>S</kbd> 行走</span>
              <span><kbd>Shift</kbd> 跑</span>
              <span><kbd>A</kbd><kbd>D</kbd> 转向</span>
              <span><kbd>鼠标</kbd> 环视</span>
              <span><kbd>V</kbd> 俯瞰</span>
              <span><kbd>Tab</kbd> 隐藏</span>
              <span><kbd>Esc</kbd> 暂停</span>
            </div>

            <div className="hike-rail" aria-hidden="true">
              <span className="hike-rail__fill" style={{ width: pct.toFixed(2) + '%' }} />
              {tour?.stops.map((stop) => (
                <span
                  key={stop.id}
                  className={'hike-rail__tick' + (nextStop && stop.id === nextStop.id ? ' is-next' : '')}
                  style={{ left: (totalM > 0 ? (stop.distM / totalM) * 100 : 0).toFixed(2) + '%' }}
                />
              ))}
              <span className="hike-rail__here" style={{ left: pct.toFixed(2) + '%' }} />
            </div>

            <div className="hike-touch" onPointerDown={(event) => event.stopPropagation()} aria-label="触屏徒步控制">
              <div
                className={'hike-stick' + (stickActive ? ' is-active' : '')}
                ref={stickRef}
                role="group"
                aria-label="虚拟摇杆：前后左右行走"
                onPointerDown={onStickDown}
                onPointerMove={onStickMove}
                onPointerUp={endStick}
                onPointerCancel={endStick}
                onLostPointerCapture={endStick}
              >
                <span className="hike-stick__ring" aria-hidden="true" />
                <span className="hike-stick__knob" style={{ transform: 'translate(' + stick.x.toFixed(1) + 'px, ' + stick.y.toFixed(1) + 'px)' }} aria-hidden="true" />
              </div>
              <div className="hike-touch__btns">
                <button type="button" className={'hike-tbtn hike-tbtn--text' + (runLock ? ' is-active' : '')} aria-pressed={runLock} onClick={() => setRunLock((value) => !value)}>跑</button>
                <button type="button" className="hike-tbtn hike-tbtn--text" onClick={toggleView}>{viewMode === 'eye' ? '俯瞰' : '步行'}</button>
                <button type="button" className="hike-tbtn hike-tbtn--text" onClick={openMenu}>暂停</button>
              </div>
            </div>

            {!hudVisible && <div className="hike-hudpeek">界面已隐藏 · 按 <kbd>Tab</kbd> 显示</div>}
            {notice && <div className="hike-toast" role="status">{notice}</div>}
          </>
        )}
      </div>

      {!started && (
        <div className="hike-intro" role="dialog" aria-modal="true" aria-label="开始泰山徒步">
          <div className="hike-intro__inner">
            <p className="hike-intro__eyebrow">M11 · 泰山沉浸式徒步 · 第一人称</p>
            <h1>十里御道，<em>走上去。</em></h1>
            <p className="hike-intro__lede">从岱庙出发，沿红门御道走完 10.41 km、26 站，直到玉皇顶与日观峰。同一个世界，换一种走法。</p>
            <button type="button" className="hike-intro__start" disabled={!canStart} onClick={startHike}>
              <Play size={16} aria-hidden="true" /> {canStart ? '按 Enter 开始徒步' : '正在铺开泰山与红门御道…'}
            </button>
            <ul className="hike-intro__keys">
              <li><kbd>W</kbd><kbd>S</kbd> 行走 / 下山</li>
              <li><kbd>Shift</kbd> 奔跑</li>
              <li><kbd>鼠标</kbd> 点击画面锁定环视</li>
              <li><kbd>A</kbd><kbd>D</kbd> 转向</li>
              <li><kbd>V</kbd> 俯瞰</li>
              <li><kbd>Esc</kbd> 暂停与设置</li>
            </ul>
            <p className="hike-intro__hint">开始后点击画面锁定鼠标 · <kbd>Tab</kbd> 隐藏界面 · <kbd>F</kbd> 全屏 · Esc 打开暂停/设置<br />触屏：左下摇杆行走，拖动画面环视，右下按钮奔跑/俯瞰/暂停。</p>
            <div className="hike-intro__links">
              <a href="#/hike">物理自由行走</a>
              <a href="#/tour">红门朝圣 <ArrowUpRight size={12} aria-hidden="true" /></a>
              <a href="#/">回全山</a>
            </div>
          </div>
        </div>
      )}

      {menuOpen && started && (
        <div className="hike-pause" role="dialog" aria-modal="true" aria-label="暂停与设置">
          <div className="hike-pause__panel">
            <div className="hike-pause__head">
              <div>
                <p className="hike-intro__eyebrow">PAUSED · 暂停</p>
                <h2>山间小憩</h2>
              </div>
              <button type="button" className="hike-iconbtn" onClick={resumeHike} aria-label="继续徒步"><X size={18} /></button>
            </div>
            <p className="hike-pause__where">
              {nextStop ? '第 ' + String(nextStop.order).padStart(2, '0') + ' 站 · ' + nextStop.name : ''} · 海拔 {fmtInt(elev)} m · {(distance / 1000).toFixed(2)} / {(totalM / 1000).toFixed(2)} km
              {nextStop ? ' · ' + (nextRemaining <= 1 ? '已到站' : '下一站余 ' + fmtInt(nextRemaining) + ' m') : ''}
            </p>

            <div className="hike-pause__grid">
              <label className="hike-set">
                <span>视野 FOV <output>{fov}°</output></span>
                <input type="range" min={55} max={85} step={1} value={fov} onChange={(event) => setFov(Number(event.target.value))} aria-label="视野 FOV" />
              </label>
              <label className="hike-set">
                <span>鼠标灵敏度 <output>{sensitivity.toFixed(2)}×</output></span>
                <input type="range" min={0.4} max={2.2} step={0.05} value={sensitivity} onChange={(event) => setSensitivity(Number(event.target.value))} aria-label="鼠标灵敏度" />
              </label>
              <label className="hike-set hike-set--toggle">
                <span>行走头部轻晃 <output>{headBob ? '开' : '关'}</output></span>
                <input type="checkbox" checked={headBob} onChange={(event) => setHeadBob(event.target.checked)} aria-label="行走头部轻晃" />
              </label>
            </div>

            <div className="hike-pause__row">
              <button type="button" className="hike-pausepill" onClick={toggleFullscreen}>
                {isFullscreen ? <Minimize2 size={13} aria-hidden="true" /> : <Maximize2 size={13} aria-hidden="true" />}
                {isFullscreen ? '退出全屏' : '进入全屏'} <kbd>F</kbd>
              </button>
              <button type="button" className="hike-pausepill" onClick={resetLook}><RotateCcw size={13} aria-hidden="true" /> 视线回正 <kbd>R</kbd></button>
              <button type="button" className="hike-pausepill" onClick={toggleView}>
                {viewMode === 'eye' ? <Eye size={13} aria-hidden="true" /> : <Footprints size={13} aria-hidden="true" />}
                {viewMode === 'eye' ? '俯瞰模式' : '第一人称'} <kbd>V</kbd>
              </button>
            </div>

            <div className="hike-pause__jump">
              <label className="hike-set">
                <span>站点直达 <output>{tour?.stops.length ?? 0} 站</output></span>
                <select value="" onChange={(event) => {
                  const stop = tour?.stops.find((item) => item.id === event.target.value)
                  if (stop) { jumpToStop(stop); setHudVisible(true); resumeHike() }
                }} aria-label="站点直达">
                  <option value="">选一站，立即前往…</option>
                  {tour?.stops.map((stop) => (
                    <option key={stop.id} value={stop.id}>{String(stop.order).padStart(2, '0')} · {stop.name} — {(stop.distM / 1000).toFixed(2)} km · {fmtInt(stop.elevationM)} m</option>
                  ))}
                </select>
              </label>
              <label className="hike-set">
                <span>拖动里程 <output>{Math.round(distance)} / {Math.round(totalM)} m</output></span>
                <input type="range" min={0} max={Math.max(1, Math.round(totalM))} step={5} value={Math.round(distance)} onChange={(event) => jumpToDistance(Number(event.target.value))} aria-label="徒步里程" />
              </label>
            </div>

            <div className="hike-pause__links">
              <a href="#/hike">物理自由行走</a>
              <a href="#/tour">红门朝圣 <ArrowUpRight size={12} aria-hidden="true" /></a>
              <a href="#/routes">全山路线</a>
              <a href="#/">回全山</a>
              <span><Mountain size={12} aria-hidden="true" /> C · 第三人称（预留）</span>
            </div>

            <div className="hike-pause__foot">
              <button type="button" className="hike-pause__resume" onClick={resumeHike}><Play size={15} aria-hidden="true" /> 继续徒步</button>
              <span>Esc / Enter 继续 · 鼠标环视：点击画面重新锁定</span>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}


/** M11-r3: the physics free-walk is the default #/hike; old path-walk retains via ?route=1. */
function areaForStop(stopId: string | null): string | undefined {
  if (!stopId) return undefined
  if (stopId === 'daimiao') return 'daimiao'
  if (stopId === 'hongmengong' || stopId === 'yitianmen') return 'hongmen'
  if (stopId === 'shibapan' || stopId === 'shengxianfang' || stopId === 'nantianmen') return 'shibapan'
  return undefined
}

export function HikePage({ initialStopId = null }: HikePageProps) {
  const raw = window.location.hash.split('?')[1] ?? ''
  const params = new URLSearchParams(raw)
  if (params.get('route') === '1') return <HikePathPage initialStopId={initialStopId} />
  const stopId = params.get('stop') ?? initialStopId ?? null
  const areaParam = params.get('area') ?? areaForStop(stopId) ?? ''
  return <HikePhysicsShell areaParam={areaParam} initialStopId={stopId} />
}
