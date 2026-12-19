import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, Eye, Footprints, Maximize2, Minimize2, Play, RotateCcw, X } from 'lucide-react'
import { asset } from '../lib/asset'
import { useJson } from '../lib/useJson'
import { HikePhysicsPage, PHYSICS_AREA_OPTIONS, asPhysicsArea, type PhysicsArea, type PhysicsHudState } from './HikePhysicsPage'
import type { TourData } from '../v2/tour/types'

const CARDINALS = ['北', '东北', '东', '东南', '南', '西南', '西', '西北']
const ELEV_MIN = 154
const ELEV_MAX = 1534

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

function pressCode(code: string) {
  window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }))
  window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }))
}

export interface HikePhysicsShellProps {
  areaParam?: string | null
  initialStopId?: string | null
}

/**
 * M11-r3 default #/hike: fullscreen immersive shell around grand-world's Rapier
 * physics free-walk page (HikePhysicsPage embedded). Reuses the M11 A1 HUD/CSS:
 * start overlay, pointer lock, Tab HUD hide, Esc pause/settings, F fullscreen,
 * area picker (street default), C third-person (real in physics), touch fallback.
 */
export function HikePhysicsShell({ areaParam, initialStopId }: HikePhysicsShellProps) {
  const area = asPhysicsArea(areaParam ?? undefined)
  const areaInfo = PHYSICS_AREA_OPTIONS.find((item) => item.id === area) ?? PHYSICS_AREA_OPTIONS[0]
  const tourState = useJson<TourData>(asset('v2/data/tours/hongmen.json'))
  const tour = tourState.data
  const [hud, setHud] = useState<PhysicsHudState | null>(null)
  const [started, setStarted] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [locked, setLocked] = useState(false)
  const [hudVisible, setHudVisible] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [fov, setFov] = useState(72)
  const [sensitivity, setSensitivity] = useState(1)
  const [notice, setNotice] = useState<string | null>(null)
  const [stick, setStick] = useState({ x: 0, y: 0 })
  const [stickActive, setStickActive] = useState(false)

  const startedRef = useRef(started)
  startedRef.current = started
  const menuOpenRef = useRef(menuOpen)
  menuOpenRef.current = menuOpen
  const wasLockedRef = useRef(false)
  const noticeTimer = useRef<number | null>(null)
  const stickRef = useRef<HTMLDivElement | null>(null)
  const stickActiveRef = useRef(false)
  const lookDragRef = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null)

  const say = useCallback((message: string) => {
    setNotice(message)
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(null), 2200)
  }, [])

  useEffect(() => {
    document.documentElement.classList.add('hike-immersive')
    document.body.classList.add('hike-immersive')
    return () => {
      document.documentElement.classList.remove('hike-immersive')
      document.body.classList.remove('hike-immersive')
    }
  }, [])
  useEffect(() => () => { if (noticeTimer.current) window.clearTimeout(noticeTimer.current) }, [])

  // Area switch (hash param): the child is keyed by area, so reset HUD and close the menu.
  useEffect(() => {
    setHud(null)
    menuOpenRef.current = false
    setMenuOpen(false)
  }, [area])

  const onHudChange = useCallback((next: PhysicsHudState) => { setHud(next) }, [])
  const phase = hud?.phase ?? 'loading'
  const ready = phase === 'ready'
  const canStart = ready

  const requestLock = useCallback(() => {
    const canvas = document.querySelector('.hp-host canvas') as HTMLCanvasElement | null
    if (!canvas) return
    if (document.pointerLockElement === canvas) return
    if (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) return
    try {
      const result = canvas.requestPointerLock?.()
      if (result && typeof (result as Promise<void>).catch === 'function') void (result as Promise<void>).catch(() => {})
    } catch {
      // pointer lock optional; drag fallback is in the physics page (canvas click) — ignored on touch
    }
  }, [])

  const startHike = useCallback(() => {
    if (!ready) return
    setStarted(true)
    startedRef.current = true
    setMenuOpen(false)
    menuOpenRef.current = false
    setHudVisible(true)
    requestLock()
  }, [ready, requestLock])

  const openMenu = useCallback(() => {
    if (!startedRef.current) return
    menuOpenRef.current = true
    setMenuOpen(true)
    if (document.pointerLockElement) document.exitPointerLock()
  }, [])

  const resumeHike = useCallback(() => {
    if (!startedRef.current) return
    setMenuOpen(false)
    menuOpenRef.current = false
    requestLock()
  }, [requestLock])

  const switchArea = useCallback((next: PhysicsArea) => {
    if (next === area) return
    menuOpenRef.current = false
    setMenuOpen(false)
    if (document.pointerLockElement) document.exitPointerLock()
    window.location.hash = '#/hike?area=' + next
  }, [area])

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

  useEffect(() => {
    const onChange = () => {
      const pe = document.pointerLockElement as HTMLElement | null
      const isLocked = Boolean(pe && pe.closest('.hp-host'))
      setLocked(isLocked)
      if (isLocked) {
        wasLockedRef.current = true
        menuOpenRef.current = false
        setMenuOpen(false)
      } else if (wasLockedRef.current && startedRef.current && !menuOpenRef.current) {
        wasLockedRef.current = false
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

  useEffect(() => {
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
      if (code === 'KeyC') {
        // physics page toggles its real third-person avatar; report the resulting state.
        window.setTimeout(() => {
          const host = document.querySelector('.hp-host') as HTMLElement | null
          say(host?.dataset.physicsThirdPerson === '1' ? '第三人称 · 开' : '第一人称 · 开')
        }, 160)
        return
      }
      if (code === 'KeyV') {
        event.preventDefault()
        say('物理自由行走暂无俯瞰视角 · 可到「传统路线漫游」体验 V 俯瞰')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [startHike, resumeHike, openMenu, toggleFullscreen, say])

  // Touch joystick → synthesised keyboard events for the physics page.
  const sendKey = (code: string, down: boolean) => {
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }))
  }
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
    sendKey('KeyW', dy < -max * 0.22)
    sendKey('KeyS', dy > max * 0.22)
    sendKey('KeyA', dx < -max * 0.22)
    sendKey('KeyD', dx > max * 0.22)
  }
  const clearStick = () => {
    for (const code of ['KeyW', 'KeyS', 'KeyA', 'KeyD']) sendKey(code, false)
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
    clearStick()
  }

  // Touch drag look: physics page's mousemove is pointer-lock-only; drive its yaw/pitch through the debug hook.
  const onStagePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'touch') return
    if (!startedRef.current || menuOpenRef.current) return
    if ((event.target as HTMLElement).closest('button, a, input, select, textarea, .hike-stick, .hike-touch, .hike-pause, .hike-intro, .hike-game__actions')) return
    lookDragRef.current = { x: event.clientX, y: event.clientY, yaw: hud?.yaw ?? 0, pitch: hud?.pitch ?? -0.05 }
  }
  const onStagePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = lookDragRef.current
    if (!drag || event.pointerType !== 'touch') return
    const dx = event.clientX - drag.x
    const dy = event.clientY - drag.y
    drag.x = event.clientX
    drag.y = event.clientY
    drag.yaw -= dx * 0.0026 * sensitivity
    drag.pitch = clamp(drag.pitch - dy * 0.0022 * sensitivity, -1.35, 1.35)
    const hooks = window as Window & { __hikePhysics?: { setView?: (yaw: number, pitch: number) => void } }
    hooks.__hikePhysics?.setView?.(drag.yaw, drag.pitch)
  }
  const endLookDrag = () => { lookDragRef.current = null }

  const heading = useMemo(() => {
    if (!hud) return 0
    return ((-hud.yaw * 180) / Math.PI % 360 + 360) % 360
  }, [hud])
  const cardinal = CARDINALS[Math.round(heading / 45) % 8]
  const elev = hud?.y ?? 0
  const altPct = clamp(((elev - ELEV_MIN) / (ELEV_MAX - ELEV_MIN)) * 100, 0, 100)
  const third = Boolean(hud?.third)
  const nearest = useMemo(() => {
    if (!hud || !tour) return null
    let best: { name: string; dist: number } | null = null
    for (const stop of tour.stops) {
      if (typeof stop.x !== 'number' || typeof stop.z !== 'number') continue
      const dist = Math.hypot(stop.x - hud.x, stop.z - hud.z)
      if (!best || dist < best.dist) best = { name: stop.name, dist }
    }
    return best
  }, [hud, tour])

  return (
    <main
      className={'hike-page hike-game' + (hudVisible ? '' : ' is-hud-hidden') + (menuOpen ? ' is-paused' : '')}
      data-hike-mode="physics"
      data-hike-area={area}
      data-hike-view={third ? 'third' : 'eye'}
      data-hike-ready={canStart ? '1' : '0'}
      data-hike-started={started ? '1' : '0'}
      data-hike-hud={hudVisible ? '1' : '0'}
      data-hike-menu={menuOpen ? '1' : '0'}
      data-hike-locked={locked ? '1' : '0'}
      data-hike-fullscreen={isFullscreen ? '1' : '0'}
      data-hike-fov={fov}
      data-hike-sensitivity={sensitivity.toFixed(2)}
      data-hike-third={third ? '1' : '0'}
      data-hike-heading={Math.round(heading)}
      data-hike-speed={(hud?.speed ?? 0).toFixed(1)}
    >
      <div
        className="hike-stage hike-game__stage"
        onPointerDown={onStagePointerDown}
        onPointerMove={onStagePointerMove}
        onPointerUp={endLookDrag}
        onPointerCancel={endLookDrag}
        onLostPointerCapture={endLookDrag}
      >
        <HikePhysicsPage
          key={area}
          area={area}
          embedded
          inputEnabled={started && !menuOpen}
          fov={fov}
          sensitivity={sensitivity}
          onHudChange={onHudChange}
        />
        <div className="hike-stage__vignette" aria-hidden="true" />
        {locked && <div className="hike-reticle" aria-hidden="true" />}

        {started && !ready && (
          <div className="hike-canvas__loading hike-phys-loading" role="status">
            <span className="v2-pview__spinner" aria-hidden="true" />
            <p>{phase === 'error' ? (hud?.message || '物理世界载入失败') : '正在载入 ' + areaInfo.label + ' 的物理世界…'}</p>
          </div>
        )}

        {started && (
          <>
            <header className="hike-game__top">
              <div className="hike-brand">
                <span className="hike-brand__seal" aria-hidden="true">岱</span>
                <div className="hike-brand__text">
                  <strong>数游泰山</strong>
                  <span>物理自由行走 · {areaInfo.label}</span>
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

            <div className="hike-altimeter" aria-label={'海拔 ' + Math.round(elev) + ' 米'}>
              <span className="hike-altimeter__label">海拔</span>
              <div className="hike-altimeter__track">
                <span className="hike-altimeter__fill" style={{ height: altPct.toFixed(1) + '%' }} />
                <i className="hike-altimeter__dot" style={{ bottom: 'calc(' + altPct.toFixed(1) + '% - 4px)' }} />
              </div>
              <span className="hike-altimeter__now">{Math.round(elev)} m</span>
              <span className="hike-altimeter__max">{ELEV_MAX}</span>
              <span className="hike-altimeter__min">{ELEV_MIN}</span>
            </div>

            <div className="hike-game__now">
              <p className="hike-hud__kicker">M11 · 物理自由行走 · {areaInfo.label} · {third ? '第三人称' : '第一人称'}</p>
              <h2>{areaInfo.label}</h2>
              <p className="hike-hud__meta">
                {areaInfo.hint} · 海拔 {Math.round(elev)} m · {((hud?.speed ?? 0) * 3.6).toFixed(1)} km/h · {hud?.grounded ? '落地' : '腾空'}
                {nearest ? ' · 最近 ' + nearest.name + ' ' + Math.round(nearest.dist) + ' m' : ''}
              </p>
            </div>

            <div className="hike-hints" aria-hidden="true">
              <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 行走</span>
              <span><kbd>Shift</kbd> 跑</span>
              <span><kbd>Space</kbd> 跳</span>
              <span><kbd>鼠标</kbd> 环视</span>
              <span><kbd>C</kbd> 第三人称</span>
              <span><kbd>R</kbd> 重生</span>
              <span><kbd>Tab</kbd> 隐藏</span>
              <span><kbd>Esc</kbd> 暂停</span>
            </div>

            <div className="hike-touch" onPointerDown={(event) => event.stopPropagation()} aria-label="触屏物理自由行走控制">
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
                <button type="button" className="hike-tbtn hike-tbtn--text" onClick={() => { pressCode('Space') }}>跳</button>
                <button type="button" className="hike-tbtn hike-tbtn--text" onClick={() => { pressCode('KeyC') }}>第三人称</button>
                <button type="button" className="hike-tbtn hike-tbtn--text" onClick={openMenu}>暂停</button>
              </div>
            </div>

            {!hudVisible && <div className="hike-hudpeek">界面已隐藏 · 按 <kbd>Tab</kbd> 显示</div>}
            {notice && <div className="hike-toast" role="status">{notice}</div>}
          </>
        )}
      </div>

      {!started && (
        <div className="hike-intro" role="dialog" aria-modal="true" aria-label="开始泰山物理自由行走">
          <div className="hike-intro__inner">
            <p className="hike-intro__eyebrow">M11 · 泰山物理自由行走 · Rapier3D</p>
            <h1>泰山，<em>走进去。</em></h1>
            <p className="hike-intro__lede">真实台阶与地面碰撞，WASD 自由行走 / Shift 跑 / Space 跳 / C 切换第三人称。选一个区域开始：{PHYSICS_AREA_OPTIONS.map((item) => item.label).join('、')}。</p>
            <div className="hike-area-picker" role="group" aria-label="区域选择">
              {PHYSICS_AREA_OPTIONS.map((item) => (
                <button key={item.id} type="button" className={'hike-areachip' + (item.id === area ? ' is-active' : '')} aria-pressed={item.id === area} onClick={() => switchArea(item.id)}>
                  <strong>{item.label}</strong><span>{item.hint}</span>
                </button>
              ))}
            </div>
            <button type="button" className="hike-intro__start" disabled={!canStart} onClick={startHike}>
              <Play size={16} aria-hidden="true" /> {canStart ? '按 Enter 开始自由行走' : '正在载入 ' + areaInfo.label + ' 的物理世界…'}
            </button>
            <ul className="hike-intro__keys">
              <li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 行走</li>
              <li><kbd>Shift</kbd> 奔跑</li>
              <li><kbd>Space</kbd> 跳跃</li>
              <li><kbd>鼠标</kbd> 点击画面锁定环视</li>
              <li><kbd>C</kbd> 第一 / 第三人称</li>
              <li><kbd>R</kbd> 回到起点</li>
              <li><kbd>Esc</kbd> 暂停与设置</li>
            </ul>
            <p className="hike-intro__hint">开始后点击画面锁定鼠标 · <kbd>Tab</kbd> 隐藏界面 · <kbd>F</kbd> 全屏 · Esc 打开暂停 / 设置 · 触屏：左下摇杆行走，拖动画面环视。<br />想要沿红门御道 26 站自动前进？<a href="#/hike?route=1">传统路线漫游</a></p>
            <div className="hike-intro__links">
              <a href="#/hike?route=1">传统路线漫游</a>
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
              {areaInfo.label} · 海拔 {Math.round(elev)} m · {((hud?.speed ?? 0) * 3.6).toFixed(1)} km/h · {hud?.grounded ? '落地' : '腾空'} · {third ? '第三人称' : '第一人称'}
              {nearest ? ' · 最近 ' + nearest.name + ' ' + Math.round(nearest.dist) + ' m' : ''}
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
            </div>

            <div className="hike-pause__areas">
              <p className="hike-pause__areatitle">区域选择 <span>点击切换物理场景</span></p>
              <div className="hike-area-picker hike-area-picker--menu" role="group" aria-label="区域选择">
                {PHYSICS_AREA_OPTIONS.map((item) => (
                  <button key={item.id} type="button" className={'hike-areachip' + (item.id === area ? ' is-active' : '')} aria-pressed={item.id === area} onClick={() => switchArea(item.id)}>
                    <strong>{item.label}</strong><span>{item.hint}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="hike-pause__row">
              <button type="button" className="hike-pausepill" onClick={toggleFullscreen}>
                {isFullscreen ? <Minimize2 size={13} aria-hidden="true" /> : <Maximize2 size={13} aria-hidden="true" />}
                {isFullscreen ? '退出全屏' : '进入全屏'} <kbd>F</kbd>
              </button>
              <button type="button" className="hike-pausepill" onClick={() => { resumeHike(); window.setTimeout(() => pressCode('KeyR'), 250) }}><RotateCcw size={13} aria-hidden="true" /> 回到起点 <kbd>R</kbd></button>
              <button type="button" className="hike-pausepill" onClick={() => { resumeHike(); window.setTimeout(() => pressCode('KeyC'), 250) }}>
                <Eye size={13} aria-hidden="true" /> {third ? '切回第一人称' : '切换第三人称'} <kbd>C</kbd>
              </button>
            </div>

            <div className="hike-pause__links">
              <a href="#/hike?route=1"><Footprints size={12} aria-hidden="true" /> 传统路线漫游</a>
              <a href="#/tour">红门朝圣 <ArrowUpRight size={12} aria-hidden="true" /></a>
              <a href="#/routes">全山路线</a>
              <a href="#/">回全山</a>
            </div>

            <div className="hike-pause__foot">
              <button type="button" className="hike-pause__resume" onClick={resumeHike}><Play size={15} aria-hidden="true" /> 继续自由行走</button>
              <span>Esc / Enter 继续 · 鼠标环视：点击画面重新锁定</span>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
