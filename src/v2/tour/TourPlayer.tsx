import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react'
import { CablewayStage } from '../CablewayStage'
import { fmtInt } from '../data'
import type { TerrainCorners } from '../useV2Data'
import type { TerrainData, WorldData } from '../types'
import { ElevationProfile } from './ElevationProfile'
import { CLIMB_STOP_ID, shortCameraName, shotsForStop } from './cinema'
import { StopStage } from './StopStage'
import { TourNarration } from './TourNarration'
import { TourRoster } from './TourRoster'
import { WalkWorld } from './WalkWorld'
import { useTourAssets } from './useTourAssets'
import type { CenterlineRuntime, TourBeat, TourData, TourStop } from './types'

const SPEEDS = [0.5, 1, 2] as const

export interface TourPlayerProps {
  tour: TourData
  centerline: CenterlineRuntime
  world: WorldData
  terrain: TerrainData
  terrainCorners: TerrainCorners | null
  initialStopId: string | null
  initialT: number | null
  /** Page-level jump requests (chapter cards / links). Bump seq to trigger a seek. */
  seekRequest?: { stopId: string; seq: number } | null
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function beatIndexAt(timeline: TourBeat[], t: number): number {
  let lo = 0
  let hi = timeline.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (timeline[mid].t0 <= t) lo = mid
    else hi = mid - 1
  }
  return lo
}

function initialTimeFor(tour: TourData, initialStopId: string | null, initialT: number | null): number {
  const total = tour.totalDurationSec
  if (initialStopId) {
    const stop = tour.stops.find((item) => item.id === initialStopId)
    if (stop) return clamp(stop.arriveT, 0, total)
  }
  if (initialT !== null && Number.isFinite(initialT)) return clamp(initialT, 0, total)
  return 0
}

function fmtClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds))
  const minutes = Math.floor(whole / 60)
  return String(minutes).padStart(2, '0') + ':' + String(whole % 60).padStart(2, '0')
}

/**
 * The guided tour player: one clock drives the 1:1 walk camera, 26 dwell beat
 * stops and the Zhongtianmen cableway finale; it owns the timeline controls,
 * stop roster, narration, prefetch and URL sync.
 */
export function TourPlayer({
  tour,
  centerline,
  world,
  terrain,
  terrainCorners,
  initialStopId,
  initialT,
  seekRequest = null,
}: TourPlayerProps) {
  const total = tour.totalDurationSec
  const timeline = tour.timeline

  const [now, setNow] = useState(() => initialTimeFor(tour, initialStopId, initialT))
  const [playing, setPlaying] = useState(() => initialTimeFor(tour, initialStopId, initialT) < total)
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1)
  const [cableNonce, setCableNonce] = useState(0)

  const nowRef = useRef(now)
  const playingRef = useRef(playing)
  const speedRef = useRef(speed)
  const scrubRef = useRef(false)
  const phaseRef = useRef('intro')
  playingRef.current = playing
  speedRef.current = speed

  const beatIndex = beatIndexAt(timeline, now)
  const beat = timeline[beatIndex]
  const phase = beat.type
  phaseRef.current = phase
  const atEnd = now >= total - 0.05

  const stopById = useMemo(() => new Map(tour.stops.map((stop) => [stop.id, stop])), [tour.stops])
  const dwellStop = phase === 'dwell' ? stopById.get(beat.stopId ?? '') ?? null : null
  const fromStop = beat.fromStop ? stopById.get(beat.fromStop) ?? null : null
  const toStop = beat.toStop ? stopById.get(beat.toStop) ?? null : null
  const dwellIndex = dwellStop ? tour.stops.findIndex((stop) => stop.id === dwellStop.id) : -1
  const fromIndex = fromStop ? tour.stops.findIndex((stop) => stop.id === fromStop.id) : -1
  const toIndex = toStop ? tour.stops.findIndex((stop) => stop.id === toStop.id) : -1
  const activeStop: TourStop | null =
    phase === 'dwell'
      ? dwellStop
      : phase === 'walk'
        ? toStop ?? fromStop
        : phase === 'intro'
          ? tour.stops[0] ?? null
          : tour.stops[tour.stops.length - 1] ?? null
  const chapter = activeStop ? tour.chapters.find((item) => item.id === activeStop.chapterId) ?? null : null

  let assetIndex: number | null = null
  if (phase === 'dwell' && dwellIndex >= 0) assetIndex = dwellIndex
  else if (phase === 'walk' && toIndex >= 0) assetIndex = toIndex
  else if (phase === 'intro' && tour.stops.length > 0) assetIndex = 0
  const { assets, retry: retryAsset } = useTourAssets(tour.stops, assetIndex)

  const asideRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    asideRef.current?.scrollTo({ top: 0 })
  }, [beatIndex])

  const cablewayBeat = useMemo(() => timeline.find((item) => item.type === 'cableway') ?? null, [timeline])
  const cablewayBeatRef = useRef<TourBeat | null>(cablewayBeat)
  cablewayBeatRef.current = cablewayBeat

  // ── position, distance and elevation for the current instant ──
  const beatDuration = Math.max(0.001, beat.t1 - beat.t0)
  const beatFraction = clamp((now - beat.t0) / beatDuration, 0, 1)
  const walkStart = beat.distStart ?? fromStop?.distM ?? 0
  const walkEnd = beat.distEnd ?? toStop?.distM ?? walkStart
  const distance =
    phase === 'walk'
      ? walkStart + (walkEnd - walkStart) * beatFraction
      : phase === 'dwell' && dwellStop
        ? dwellStop.distM
        : phase === 'intro'
          ? 0
          : centerline.totalM
  let elevation: number
  if (phase === 'walk') elevation = centerline.sample(distance).y
  else if (phase === 'dwell' && dwellStop) elevation = dwellStop.elevationM
  else if (phase === 'intro') elevation = tour.stops[0]?.elevationM ?? centerline.minElevationM
  else if (phase === 'cableway') {
    const high = tour.cableway?.fromStationInfo?.endpointElevationM ?? centerline.maxElevationM
    const low = tour.cableway?.toStationInfo?.endpointElevationM ?? centerline.minElevationM
    elevation = high + (low - high) * beatFraction
  } else {
    elevation = tour.cableway?.toStationInfo?.endpointElevationM ?? centerline.minElevationM
  }
  const remainingWalkM = phase === 'walk' ? Math.max(0, walkEnd - distance) : 0

  // ── dwell cinematic shots: all layout cameras, 俯瞰 → 推近 → 穿门 / 入殿 ──
  const dwellLayout = dwellStop ? assets.get(dwellStop.id)?.layout : undefined
  const shots = useMemo(() => {
    if (!dwellStop) return []
    const available = dwellLayout?.cameras?.map((camera) => camera.id) ?? null
    return shotsForStop(dwellStop.id, dwellStop.cameras, available)
  }, [dwellStop, dwellLayout])
  const [cameraState, setCameraState] = useState<{ stopId: string; index: number } | null>(null)
  const [cameraRequest, setCameraRequest] = useState<{ stopId: string; id: string; seq: number } | null>(null)
  const cameraSeqRef = useRef(0)
  const manualStopRef = useRef<string | null>(null)
  const dwellSpan = dwellStop ? Math.max(0.1, dwellStop.departT - dwellStop.arriveT) : 1
  const autoShotIndex =
    dwellStop && shots.length > 0
      ? Math.min(shots.length - 1, Math.floor(clamp((now - dwellStop.arriveT) / dwellSpan, 0, 1) * shots.length))
      : 0
  const shotIndex =
    dwellStop && cameraState?.stopId === dwellStop.id
      ? Math.min(cameraState.index, Math.max(0, shots.length - 1))
      : autoShotIndex
  const currentShot = shots[shotIndex] ?? null
  const cameraRequestForStop =
    dwellStop && cameraRequest && cameraRequest.stopId === dwellStop.id
      ? { id: cameraRequest.id, seq: cameraRequest.seq }
      : null
  const cameraLabel = (id: string): string => dwellLayout?.cameras?.find((camera) => camera.id === id)?.name ?? id
  const shortShotName = currentShot ? shortCameraName(cameraLabel(currentShot.camera)) : ''
  const isClimbStop = dwellStop?.id === CLIMB_STOP_ID
  const isClimbing = phase === 'dwell' && isClimbStop && currentShot?.role === '登阶'
  const isManualShot = Boolean(dwellStop && manualStopRef.current === dwellStop.id)

  const landOnShot = (index: number, markManual: boolean) => {
    if (!dwellStop || shots.length === 0) return
    const nextIndex = clamp(index, 0, shots.length - 1)
    if (markManual) manualStopRef.current = dwellStop.id
    setCameraState({ stopId: dwellStop.id, index: nextIndex })
    cameraSeqRef.current += 1
    setCameraRequest({ stopId: dwellStop.id, id: shots[nextIndex].camera, seq: cameraSeqRef.current })
  }
  const chooseShot = (index: number) => landOnShot(index, true)
  const resumeAuto = () => {
    manualStopRef.current = null
    if (dwellStop) landOnShot(autoShotIndex, false)
  }

  // Reset a manual choice when leaving the dwell so a later revisit starts from the sequence again.
  useEffect(() => {
    if (phase !== 'dwell') {
      manualStopRef.current = null
      setCameraState(null)
    }
  }, [phase])

  // Advance the cinematic shot list with the dwell clock. The first frame adopts the shot
  // matching the current time via initialCamera (no request), then each boundary requests
  // the next layout camera through PilotViewer's tween.
  useEffect(() => {
    if (phase !== 'dwell' || !dwellStop || shots.length < 2) return
    if (manualStopRef.current === dwellStop.id) return
    if (cameraState?.stopId !== dwellStop.id) {
      setCameraState({ stopId: dwellStop.id, index: autoShotIndex })
      return
    }
    if (autoShotIndex !== cameraState.index) {
      setCameraState({ stopId: dwellStop.id, index: autoShotIndex })
      cameraSeqRef.current += 1
      setCameraRequest({ stopId: dwellStop.id, id: shots[autoShotIndex].camera, seq: cameraSeqRef.current })
    }
  }, [phase, dwellStop, shots, autoShotIndex, cameraState])

  // ── seeking ──
  const seekTo = useCallback(
    (rawT: number) => {
      const endWasReached = nowRef.current >= total - 0.05
      const t = clamp(rawT, 0, total)
      const targetBeat = timeline[beatIndexAt(timeline, t)]
      const wasCableway = phaseRef.current === 'cableway'
      nowRef.current = t
      setNow(t)
      if (targetBeat.type === 'cableway' && wasCableway) setCableNonce((value) => value + 1)
      if (endWasReached && t < total - 0.05) setPlaying(true)
    },
    [timeline, total],
  )
  const seekRef = useRef(seekTo)
  seekRef.current = seekTo

  const jumpToStop = (stop: TourStop) => seekTo(stop.arriveT)
  const replay = () => {
    seekTo(0)
    setPlaying(true)
  }
  const togglePlay = () => {
    if (nowRef.current >= total - 0.05) {
      nowRef.current = 0
      setNow(0)
      setPlaying(true)
      return
    }
    setPlaying((value) => !value)
  }

  const prevStopIndex = useMemo(() => {
    if (phase === 'dwell' && dwellIndex > 0) return dwellIndex - 1
    if (phase === 'walk' && fromIndex >= 0) return fromIndex
    if (phase === 'cableway' || phase === 'outro') return tour.stops.length - 1
    return null
  }, [phase, dwellIndex, fromIndex, tour.stops.length])

  const nextTarget: { kind: 'stop'; index: number } | { kind: 'cableway' } | null = useMemo(() => {
    if (phase === 'dwell' && dwellIndex >= 0) {
      if (dwellIndex < tour.stops.length - 1) return { kind: 'stop', index: dwellIndex + 1 }
      return cablewayBeat ? { kind: 'cableway' } : null
    }
    if (phase === 'walk' && toIndex >= 0) return { kind: 'stop', index: toIndex }
    if (phase === 'intro' && tour.stops.length > 0) return { kind: 'stop', index: 0 }
    return null
  }, [phase, dwellIndex, toIndex, tour.stops.length, cablewayBeat])

  const goPrev = () => {
    if (prevStopIndex !== null) seekTo(tour.stops[prevStopIndex].arriveT)
  }
  const goNext = () => {
    if (!nextTarget) return
    if (nextTarget.kind === 'stop') seekTo(tour.stops[nextTarget.index].arriveT)
    else if (cablewayBeat) seekTo(cablewayBeat.t0)
  }

  // React to deep-link props / hash changes, and to page-level jump requests.
  useEffect(() => {
    const targetStop = initialStopId ? tour.stops.find((stop) => stop.id === initialStopId) ?? null : null
    if (targetStop) seekRef.current(targetStop.arriveT)
    else if (initialT !== null && Number.isFinite(initialT)) seekRef.current(initialT)
    else seekRef.current(0)
    // Only react to a new deep-link value; seekRef reads the latest seekTo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialStopId, initialT])

  const lastSeekSeq = useRef<number | null>(null)
  useEffect(() => {
    if (!seekRequest || lastSeekSeq.current === seekRequest.seq) return
    lastSeekSeq.current = seekRequest.seq
    const stop = tour.stops.find((item) => item.id === seekRequest.stopId)
    if (stop) seekRef.current(stop.arriveT)
  }, [seekRequest, tour.stops])

  // Keep the hash in sync with the clock (silent replaceState: no hashchange storm).
  useEffect(() => {
    const target = phase === 'dwell' && dwellStop ? '#/tour?stop=' + dwellStop.id : '#/tour?t=' + Math.floor(now)
    if (window.location.hash !== target) window.history.replaceState(null, '', target)
  }, [now, phase, dwellStop])

  // Master clock at 1× (speed multiplies); the cableway beat is driven by CablewayStage.
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let lastEmit = 0
    const tick = (ts: number) => {
      raf = requestAnimationFrame(tick)
      const dt = Math.min(0.12, Math.max(0, (ts - last) / 1000))
      last = ts
      if (!playingRef.current || scrubRef.current) return
      const current = nowRef.current
      if (current >= total - 1e-6) {
        if (playingRef.current) {
          playingRef.current = false
          setPlaying(false)
        }
        return
      }
      const currentBeat = timeline[beatIndexAt(timeline, current)]
      if (currentBeat.type === 'cableway') return
      const next = Math.min(total, current + dt * speedRef.current)
      nowRef.current = next
      if (next >= total - 1e-6) {
        nowRef.current = total
        setNow(total)
        playingRef.current = false
        setPlaying(false)
        return
      }
      if (ts - lastEmit >= 64) {
        lastEmit = ts
        setNow(next)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [timeline, total])

  // CablewayStage owns the clock while riding: progress 0..1 maps onto its beat.
  const onCableProgress = useCallback((p: number) => {
    const b = cablewayBeatRef.current
    if (!b || phaseRef.current !== 'cableway') return
    const t = b.t0 + clamp(p, 0, 1) * (b.t1 - b.t0)
    nowRef.current = t
    setNow(t)
  }, [])
  const onCableComplete = useCallback(() => {
    const b = cablewayBeatRef.current
    if (!b || phaseRef.current !== 'cableway') return
    nowRef.current = b.t1
    setNow(b.t1)
  }, [])
  const cablewayInitialProgress = phase === 'cableway' ? beatFraction : 0

  // Scrubbing should not fight the clock: freeze advancement until pointer up.
  const beginScrub = () => {
    scrubRef.current = true
  }
  const endScrub = () => {
    scrubRef.current = false
  }
  useEffect(() => {
    const clear = () => {
      scrubRef.current = false
    }
    window.addEventListener('pointerup', clear)
    window.addEventListener('pointercancel', clear)
    return () => {
      window.removeEventListener('pointerup', clear)
      window.removeEventListener('pointercancel', clear)
    }
  }, [])

  // Keyboard: space toggles, arrows step ±5 s.
  const keyApiRef = useRef({ toggle: () => undefined as void, step: (delta: number) => undefined as void })
  keyApiRef.current = {
    toggle: togglePlay,
    step: (delta: number) => seekTo(nowRef.current + delta),
  }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
      if (event.target instanceof Element && event.target.closest('input, textarea, select, button, a, [contenteditable="true"]')) return
      if (event.key === ' ') {
        event.preventDefault()
        keyApiRef.current.toggle()
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        keyApiRef.current.step(-5)
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        keyApiRef.current.step(5)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ── display strings ──
  let readoutTitle = tour.name
  let readoutHint = ''
  let contextLabel = chapter ? '第 ' + chapter.order + ' 章 · ' + chapter.name : '—'
  if (phase === 'dwell' && dwellStop) {
    readoutTitle = dwellStop.name
    readoutHint = '停靠 ' + dwellStop.dwellSec + ' 秒 · 第 ' + dwellStop.order + ' / ' + tour.stops.length + ' 站'
  } else if (phase === 'walk' && toStop) {
    readoutTitle = '前往 ' + toStop.name
    readoutHint = '第 ' + toStop.order + ' / ' + tour.stops.length + ' 站 · 还有 ' + fmtInt(remainingWalkM) + ' m'
  } else if (phase === 'intro') {
    readoutTitle = '序 · 岱庙'
    readoutHint = '红门朝圣 · ' + tour.stops.length + ' 站'
  } else if (phase === 'cableway') {
    readoutTitle = tour.cableway?.name ?? '中天门索道'
    readoutHint = (tour.cableway?.fromStation ?? '月觀峰') + ' → ' + (tour.cableway?.toStation ?? '中天门')
    contextLabel = '下山 · 中天门索道'
  } else if (phase === 'outro') {
    readoutTitle = '山高水长'
    readoutHint = '全程 ' + (centerline.totalM / 1000).toFixed(2) + ' km · ' + fmtClock(total)
    contextLabel = '尾声 · 岱顶之后'
  }

  const prevName = prevStopIndex !== null ? tour.stops[prevStopIndex]?.name ?? null : null
  const nextName = nextTarget
    ? nextTarget.kind === 'stop'
      ? tour.stops[nextTarget.index]?.name ?? null
      : tour.cableway?.name ?? '中天门索道'
    : null
  const nextIsCableway = nextTarget?.kind === 'cableway'
  const isWorldPhase = phase === 'intro' || phase === 'walk' || phase === 'outro'
  const walkMode = phase === 'walk' ? 'walk' : phase === 'outro' ? 'outro' : 'intro'

  // Keep the world rendering for a moment after leaving it, so the outgoing zoom/fade
  // actually crossfades with the incoming stop / cableway layer.
  const [worldHold, setWorldHold] = useState(false)
  useEffect(() => {
    if (isWorldPhase) {
      setWorldHold(false)
      return
    }
    setWorldHold(true)
    const timer = window.setTimeout(() => setWorldHold(false), 980)
    return () => window.clearTimeout(timer)
  }, [isWorldPhase, phase])
  const worldActive = isWorldPhase || worldHold

  return (
    <section
      id="tour-player"
      className={'tour-player tour-player--' + phase + (phase === 'cableway' ? ' tour-player--cableway' : '') + (isClimbing ? ' tour-player--climb' : '')}
      aria-label="红门朝圣自动游览播放器"
    >
      <div className="tour-player__stage">
        <div className="tour-player__world">
          <WalkWorld
            world={world}
            terrain={terrain}
            terrainCorners={terrainCorners}
            centerline={centerline}
            stops={tour.stops}
            distance={distance}
            mode={walkMode}
            beatProgress={phase === 'intro' || phase === 'outro' ? beatFraction : 0}
            active={worldActive}
          />
        </div>

        {phase === 'dwell' && dwellStop && (
          <div className="tour-player__pilot" key={dwellStop.id}>
            <StopStage
              stop={dwellStop}
              asset={assets.get(dwellStop.id)}
              initialCamera={currentShot?.camera ?? dwellStop.cameras[0]}
              cameraRequest={cameraRequestForStop}
              climbing={isClimbing}
              onCameraChange={() => undefined}
              onRetry={() => retryAsset(dwellStop.id)}
            />
          </div>
        )}

        {phase === 'cableway' && (
          <div className="tour-player__cable" key={cableNonce}>
            <CablewayStage
              key={cableNonce}
              active={playing}
              initialProgress={cablewayInitialProgress}
              onProgress={onCableProgress}
              onComplete={onCableComplete}
            />
          </div>
        )}

        {phase !== 'cableway' && (
          <>
            <div className="tour-stage__shade" aria-hidden="true" />

            {(phase === 'dwell' || phase === 'walk') && (
              <>
                <div className="tour-hud tour-hud--top" key={'top:' + phase + ':' + (dwellStop?.id ?? '')}>
                  <div className="tour-hud__topleft">
                    <div className="tour-hud__chapter">
                      <span className="tour-hud__chapno">{chapter ? '第 ' + chapter.order + ' 章' : '行走'}</span>
                      <span className="tour-hud__chapname">{chapter?.name ?? ''}</span>
                    </div>
                    {phase === 'dwell' && currentShot && (
                      <div
                        key={shotIndex}
                        className={'tour-shotnow' + (isClimbStop ? ' tour-shotnow--climb' : '')}
                        data-shot-index={shotIndex}
                        data-shot-camera={currentShot.camera}
                        data-shot-role={currentShot.role}
                        data-shot-count={shots.length}
                      >
                        <span className="tour-shotnow__role">{currentShot.role}</span>
                        <span className="tour-shotnow__no">镜头 {String(shotIndex + 1).padStart(2, '0')} / {String(shots.length).padStart(2, '0')}</span>
                        {shortShotName && <span className="tour-shotnow__name">{shortShotName}</span>}
                        {isClimbStop && <span className="tour-shotnow__climb">第一人称 · 登十八盘</span>}
                      </div>
                    )}
                  </div>
                  <div className="tour-hud__topright">
                    {phase === 'dwell' && dwellStop ? (
                      <a className="tour-hud__link" href={'#/pilot/' + dwellStop.id}>
                        细看这一站 <ArrowUpRight size={13} />
                      </a>
                    ) : (
                      <span className="tour-hud__scale">泰山实景 · 沿御道而行</span>
                    )}
                  </div>
                </div>

                <div className="tour-hud tour-hud--bottom" key={'bottom:' + phase + ':' + (dwellStop?.id ?? '')}>
                  <div className="tour-hud__title">
                    {phase === 'dwell' && dwellStop ? (
                      <>
                        <p className="tour-hud__kicker">第 {String(dwellStop.order).padStart(2, '0')} 站 / {tour.stops.length} 站 · {dwellStop.chapter}</p>
                        <h2>{dwellStop.name}</h2>
                      </>
                    ) : (
                      <>
                        <p className="tour-hud__kicker">行走中 · 距 {toStop?.name ?? ''} {fmtInt(remainingWalkM)} m</p>
                        <h2>前往 {toStop?.name ?? ''}</h2>
                      </>
                    )}
                  </div>
                  {phase === 'dwell' && dwellStop && shots.length > 1 && (
                    <div className={'tour-shots' + (shots.length > 6 ? ' tour-shots--dense' : '')} role="group" aria-label="本站镜头序列：俯瞰到入殿">
                      {shots.map((shot, index) => (
                        <button
                          key={shot.camera + ':' + index}
                          type="button"
                          className={'tour-shot' + (index === shotIndex ? ' is-active' : '')}
                          aria-pressed={index === shotIndex}
                          aria-label={'镜头 ' + (index + 1) + '：' + shot.role + ' · ' + cameraLabel(shot.camera)}
                          title={shot.role + ' · ' + cameraLabel(shot.camera)}
                          onClick={() => chooseShot(index)}
                        >
                          <span className="tour-shot__no">{String(index + 1).padStart(2, '0')}</span>
                          <span className="tour-shot__role">{shot.role}</span>
                        </button>
                      ))}
                      {isManualShot && (
                        <button type="button" className="tour-shot tour-shot--auto" onClick={resumeAuto} title="继续自动镜头">自动</button>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}

            {phase === 'intro' && (
              <div className="tour-cinema tour-cinema--intro">
                <p className="tour-cinema__eyebrow"><span className="tour-cinema__line" />序 · 岱庙出发</p>
                <h2 className="tour-cinema__title">红门朝圣</h2>
                <p className="tour-cinema__poem">会当凌绝顶，一览众山小</p>
                <p className="tour-cinema__sub">从岱庙中轴，到日观峰顶 · 二十六站，一程山水</p>
                <p className="tour-cinema__hint">自动播放中 · 随时可暂停、拖动进度，或点选任意一站</p>
              </div>
            )}

            {phase === 'outro' && (
              <div className="tour-cinema tour-cinema--outro">
                <p className="tour-cinema__eyebrow"><span className="tour-cinema__line" />尾声 · 岱顶之后</p>
                <h2 className="tour-cinema__title">山高水长</h2>
                <p className="tour-cinema__sub">从岱庙到日观峰，一程山水，后会有期</p>
                <p className="tour-cinema__hint">可再走一遍，或前往全山路线继续探索</p>
              </div>
            )}
          </>
        )}
      </div>

      <aside className="tour-player__aside" aria-label="当前讲解与行程" ref={asideRef}>
        <div className="tour-player__nowwrap">
          <TourNarration
            phase={phase}
            tour={tour}
            beat={beat}
            stop={dwellStop}
            toStop={toStop}
            fromStop={fromStop}
            now={now}
            speed={speed}
            onReplay={replay}
          />
        </div>
        <TourRoster tour={tour} activeStopId={activeStop?.id ?? null} onJump={jumpToStop} />
      </aside>

      <div className="tour-player__transport">
        <div className="tour-readout">
          <div className="tour-readout__cell tour-readout__cell--now">
            <span>此刻</span>
            <strong>{readoutTitle}</strong>
            <em>{readoutHint}</em>
          </div>
          <div className="tour-readout__cell">
            <span>当前海拔</span>
            <strong>{fmtInt(elevation)}<small> m</small></strong>
          </div>
          <div className="tour-readout__cell">
            <span>累计距离</span>
            <strong>{(distance / 1000).toFixed(2)}<small> km</small></strong>
          </div>
          <div className="tour-readout__cell">
            <span>{phase === 'cableway' ? '索道方向' : phase === 'outro' ? '尾声' : '所在章节'}</span>
            <strong>{contextLabel}</strong>
          </div>
        </div>

        <ElevationProfile
          centerline={centerline}
          chapters={tour.chapters}
          sections={tour.sections}
          stops={tour.stops}
          totalDurationSec={total}
          now={now}
          distance={distance}
          elevation={elevation}
          onSeekTime={seekTo}
          onScrubStart={beginScrub}
          onScrubEnd={endScrub}
        />

        <div className="tour-controls">
          <div className="tour-controls__group tour-controls__group--nav">
            <button
              type="button"
              className="tour-stepbtn"
              onClick={goPrev}
              disabled={prevStopIndex === null}
              aria-label={prevName ? '上一站：' + prevName : '已在起点'}
            >
              <ChevronLeft size={16} aria-hidden="true" />
              <span><small>上一站</small><strong>{prevName ?? '已在起点'}</strong></span>
            </button>
            <button
              type="button"
              className={'tour-playbtn' + (playing ? ' is-playing' : '')}
              onClick={togglePlay}
              aria-label={playing ? '暂停' : atEnd ? '重新播放' : '播放'}
              aria-pressed={playing}
              title={playing ? '暂停（空格）' : atEnd ? '重新播放' : '播放（空格）'}
            >
              {playing ? <Pause size={20} fill="currentColor" aria-hidden="true" /> : atEnd ? <RotateCcw size={19} aria-hidden="true" /> : <Play size={20} fill="currentColor" aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="tour-stepbtn tour-stepbtn--next"
              onClick={goNext}
              disabled={!nextTarget}
              aria-label={nextName ? (nextIsCableway ? '乘索道下山' : '下一站：' + nextName) : '已到终点'}
            >
              <span><small>{nextIsCableway ? '乘索道' : '下一站'}</small><strong>{nextName ?? '已到终点'}</strong></span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="tour-controls__time">
            <span className="tour-controls__clock">{fmtClock(now)}</span>
            <span className="tour-controls__total">/ {fmtClock(total)}</span>
            <span className={'tour-controls__state' + (playing ? ' is-playing' : '')}>
              {playing ? '播放中' : atEnd ? '已结束' : '已暂停'}
            </span>
          </div>

          <div className="tour-controls__right">
            <div className="tour-speed" role="group" aria-label="播放速度">
              <span className="tour-speed__label">速度</span>
              {SPEEDS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={'tour-speed__btn' + (speed === value ? ' is-active' : '')}
                  aria-pressed={speed === value}
                  onClick={() => setSpeed(value)}
                  title={phase === 'cableway' ? '索道动画固定为 36 秒，不受速度影响' : '播放速度 ' + value + '×'}
                >
                  {value}×
                </button>
              ))}
            </div>
            <span className="tour-controls__hint">空格 播放/暂停 · ← → 快退/快进 5 秒</span>
          </div>
        </div>
      </div>
    </section>
  )
}
