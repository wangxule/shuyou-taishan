import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, Eye, Footprints, Mountain, RotateCcw } from 'lucide-react'
import { asset } from '../lib/asset'
import { useJson } from '../lib/useJson'
import { fmtInt } from '../v2/data'
import { buildCenterlineRuntime } from '../v2/tour/centerline'
import type { TourData, TourStop } from '../v2/tour/types'
import { useV2Data } from '../v2/useV2Data'
import { HikeWorld, HIKE_DEFAULT_ZOOM, HIKE_ZOOM_MAX, HIKE_ZOOM_MIN, type HikeViewMode } from '../v2/hike/HikeWorld'

export interface HikePageProps {
  initialStopId?: string | null
}

const MOVE_KEYS = new Set([
  'KeyW',
  'ArrowUp',
  'KeyS',
  'ArrowDown',
  'KeyA',
  'ArrowLeft',
  'KeyD',
  'ArrowRight',
  'ShiftLeft',
  'ShiftRight',
])

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

/**
 * #/hike — keyboard hike on the unified mountain: W/S climb / descend the full
 * Hongmen centerline at eye height, Shift runs, A/D turn, drag looks around,
 * V toggles the aerial overview. Same terrain, trail, 26 stations and near LOD0.
 */
export function HikePage({ initialStopId = null }: HikePageProps) {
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
  const startApplied = useRef(false)
  const seekSeqRef = useRef(0)
  const keysRef = useRef(new Set<string>())
  const yawRef = useRef(0)
  const pitchRef = useRef(0)
  const zoomRef = useRef(HIKE_DEFAULT_ZOOM)
  const dragRef = useRef<{ x: number; y: number } | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const viewModeRef = useRef<HikeViewMode>(viewMode)
  viewModeRef.current = viewMode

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

  useEffect(() => {
    if (!ready || startApplied.current) return
    startApplied.current = true
    if (initialDistance > 0) {
      setDistance(initialDistance)
      seekSeqRef.current += 1
      setSeekDistance({ value: initialDistance, seq: seekSeqRef.current })
    }
  }, [ready, initialDistance])

  // Keyboard: W/↑ climb, S/↓ descend, Shift run, A/D + ←/→ turn, V 俯瞰, R level.
  useEffect(() => {
    const keys = keysRef.current
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (isTypingTarget(event.target)) return
      if (event.code === 'KeyV') {
        event.preventDefault()
        toggleView()
        return
      }
      if (event.code === 'KeyR') {
        event.preventDefault()
        resetLook()
        return
      }
      if (MOVE_KEYS.has(event.code)) {
        event.preventDefault()
        keys.add(event.code)
      }
    }
    const onKeyUp = (event: KeyboardEvent) => {
      keys.delete(event.code)
    }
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
  }, [toggleView, resetLook])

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
    if ((event.target as HTMLElement).closest('button, a, input, select, textarea')) return
    dragRef.current = { x: event.clientX, y: event.clientY }
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // pointer capture is best-effort; drag still works while over the stage
    }
  }
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag) return
    const dx = event.clientX - drag.x
    const dy = event.clientY - drag.y
    drag.x = event.clientX
    drag.y = event.clientY
    yawRef.current -= dx * 0.0034
    pitchRef.current = clamp(pitchRef.current - dy * 0.0026, -0.85, 0.95)
  }
  const endDrag = () => {
    dragRef.current = null
  }

  const hold = (code: string) => ({
    onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => {
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      keysRef.current.add(code)
    },
    onPointerUp: () => keysRef.current.delete(code),
    onPointerCancel: () => keysRef.current.delete(code),
    onLostPointerCapture: () => keysRef.current.delete(code),
  })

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

  return (
    <main className="hike-page" data-hike-view={viewMode} data-hike-distance={Math.round(distance)} data-hike-ready={canStart ? '1' : '0'}>
      <header className="hike-hero">
        <div className="hike-shell hike-hero__inner">
          <div className="hike-hero__copy">
            <p className="eyebrow eyebrow--gold">
              <span className="eyebrow__line" />M9 · KEYBOARD HIKE · 键盘徒步
            </p>
            <h1>十里御道，<em>走上去。</em></h1>
          </div>
          <p className="hike-hero__lede">
            同一条红门御道，同一个统一世界：从岱庙出发，<kbd>W</kbd> / <kbd>↑</kbd> 沿石阶向上，<kbd>S</kbd> / <kbd>↓</kbd> 退回山下。按住 <kbd>Shift</kbd> 跑，<kbd>A</kbd> <kbd>D</kbd> / <kbd>←</kbd> <kbd>→</kbd> 转向，拖动画面环视，<kbd>V</kbd> 切换俯瞰——全程 10.4 km，26 站随走随到。
          </p>
          <div className="hike-hero__links">
            <a className="hike-linkbtn" href="#/tour">红门朝圣 <ArrowUpRight size={13} /></a>
            <a className="hike-linkbtn" href="#/routes">全山路线</a>
            <a className="hike-linkbtn" href="#/">回全山</a>
          </div>
        </div>
      </header>

      {loadError ? (
        <section className="hike-shell hike-loaderror" role="alert">
          <h2>徒步山世界未能载入</h2>
          <p>{loadError}</p>
        </section>
      ) : (
        <section className="hike-shell hike-layout" aria-label="键盘徒步游览">
          <div
            className={'hike-stage' + (viewMode === 'aerial' ? ' is-aerial' : '')}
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

            <div className="hike-hud hike-hud--top">
              <span className={'hike-modebadge' + (viewMode === 'aerial' ? ' is-aerial' : '')}>
                {viewMode === 'eye' ? <Footprints size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
                {viewMode === 'eye' ? '第一人称 · 徒步' : '俯瞰 · 云上'}
                <kbd>V</kbd>
              </span>
              <div className="hike-hud__links">
                <a href="#/tour">红门朝圣 <ArrowUpRight size={12} /></a>
                <a href="#/">回全山</a>
              </div>
            </div>

            <div className="hike-keys" aria-hidden="true">
              <span><kbd>W</kbd><kbd>↑</kbd>上行</span>
              <span><kbd>S</kbd><kbd>↓</kbd>下山</span>
              <span><kbd>Shift</kbd>跑</span>
              <span><kbd>A</kbd><kbd>D</kbd>转向</span>
              <span>拖拽 环视</span>
              <span><kbd>V</kbd>俯瞰</span>
            </div>

            <div className="hike-hud hike-hud--bottom">
              {nextStop ? (
                <div className="hike-hud__now">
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
              ) : null}
            </div>

            <div className="hike-touch" role="group" aria-label="触屏徒步控制">
              <button type="button" className="hike-tbtn hike-tbtn--turn" aria-label="向左转" title="向左转（A / ←）" {...hold('KeyA')}>
                <ArrowLeft size={18} />
              </button>
              <button type="button" className="hike-tbtn hike-tbtn--up" aria-label="向上走（按住）" title="向上走（W / ↑）" {...hold('KeyW')}>
                <ArrowUp size={20} />
              </button>
              <button type="button" className="hike-tbtn hike-tbtn--down" aria-label="向下退（按住）" title="下山（S / ↓）" {...hold('KeyS')}>
                <ArrowDown size={20} />
              </button>
              <button type="button" className="hike-tbtn hike-tbtn--turn" aria-label="向右转" title="向右转（D / →）" {...hold('KeyD')}>
                <ArrowRight size={18} />
              </button>
              <button
                type="button"
                className={'hike-tbtn hike-tbtn--text' + (runLock ? ' is-active' : '')}
                aria-pressed={runLock}
                onClick={() => setRunLock((value) => !value)}
                title="跑：Shift"
              >
                跑
              </button>
              <button type="button" className="hike-tbtn hike-tbtn--text" onClick={toggleView} aria-label="切换俯瞰与第一人称" title="V 俯瞰 / 第一人称">
                {viewMode === 'eye' ? '俯瞰' : '步行'}
              </button>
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
          </div>

          <aside className="hike-side" aria-label="徒步信息与站点">
            <div className="hike-side__now">
              <p className="eyebrow eyebrow--gold">ON FOOT · 此刻</p>
              <dl>
                <div><dt>当前里程</dt><dd>{(distance / 1000).toFixed(2)} <small>km</small></dd></div>
                <div><dt>海拔</dt><dd>{fmtInt(elev)} <small>m</small></dd></div>
                <div><dt>下一站</dt><dd>{nextStop ? nextStop.name : '—'}</dd></div>
                <div><dt>剩余</dt><dd>{fmtInt(nextRemaining)} <small>m</small></dd></div>
              </dl>
            </div>

            <label className="hike-side__range">
              <span>拖动里程 <em>{Math.round(distance)} / {Math.round(totalM)} m</em></span>
              <input
                type="range"
                min={0}
                max={Math.max(1, Math.round(totalM))}
                step={5}
                value={Math.round(distance)}
                onChange={(event) => jumpToDistance(Number(event.target.value))}
                aria-label="徒步里程"
              />
            </label>

            <div className="hike-side__tools">
              <button type="button" className="hike-toolbtn" onClick={resetLook}>
                <RotateCcw size={13} /> 视线回正 <kbd>R</kbd>
              </button>
              <button type="button" className="hike-toolbtn" onClick={toggleView}>
                <Eye size={13} /> {viewMode === 'eye' ? '俯瞰模式' : '第一人称'}
              </button>
            </div>

            <div className="hike-stops">
              <header className="hike-stops__head">
                <span><Mountain size={13} aria-hidden="true" /> 26 站 · 点一站直达</span>
                <span>{(totalM / 1000).toFixed(2)} km</span>
              </header>
              <div className="hike-stops__body">
                {tour?.chapters.map((chapter) => (
                  <section key={chapter.id} className="hike-stopgroup">
                    <h3>
                      <span>{String(chapter.order).padStart(2, '0')}</span>
                      {chapter.name}
                    </h3>
                    {chapter.stopIds.map((id) => {
                      const stop = tour.stops.find((item) => item.id === id)
                      if (!stop) return null
                      const isNext = nextStop && nextStop.id === stop.id
                      return (
                        <button
                          key={id}
                          type="button"
                          className={'hike-stop' + (isNext ? ' is-next' : '')}
                          onClick={() => jumpToStop(stop)}
                          title={'跳到 ' + stop.name + ' · ' + (stop.distM / 1000).toFixed(2) + ' km · 海拔 ' + Math.round(stop.elevationM) + ' m'}
                        >
                          <span className="hike-stop__no">{String(stop.order).padStart(2, '0')}</span>
                          <span className="hike-stop__name">{stop.name}</span>
                          <span className="hike-stop__km">{(stop.distM / 1000).toFixed(2)}</span>
                        </button>
                      )
                    })}
                  </section>
                ))}
              </div>
            </div>
          </aside>
        </section>
      )}
    </main>
  )
}

