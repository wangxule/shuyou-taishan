import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Info, Pause, Play, Route as RouteIcon } from 'lucide-react'
import { ElevationProfile } from '../components/ElevationProfile'
import { RouteScene } from '../components/RouteScene'
import { RouteGuide } from '../components/RouteGuide'
import { StopArticle } from '../components/StopArticle'
import { CHAPTER_META } from '../lib/chapters'
import { ROUTE_STATS } from '../lib/constants'
import { fmt } from '../lib/format'
import type { RouteInfo, SceneLayout, Stop } from '../types'

interface RoutePageProps {
  stops: Stop[]
  routeInfo: RouteInfo | null
  layout: SceneLayout | null
  initialStopId?: string | null
}

export function RoutePage({ stops, routeInfo, layout, initialStopId }: RoutePageProps) {
  const ordered = useMemo(() => [...stops].sort((a, b) => a.order - b.order), [stops])
  const validInitial = initialStopId && ordered.some((stop) => stop.id === initialStopId) ? initialStopId : null
  const [selectedId, setSelectedId] = useState<string>(validInitial || ordered[0]?.id || 'daimiao')
  const [autoplay, setAutoplay] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const lastInitial = useRef(initialStopId)

  useEffect(() => {
    if (initialStopId && initialStopId !== lastInitial.current && ordered.some((stop) => stop.id === initialStopId)) {
      setSelectedId(initialStopId)
    }
    lastInitial.current = initialStopId
  }, [initialStopId, ordered])

  const selectedIndex = Math.max(0, ordered.findIndex((stop) => stop.id === selectedId))
  const selected = ordered[selectedIndex] || ordered[0]
  const totalKm = Number(routeInfo?.distanceKm || ROUTE_STATS.distanceKm)
  const totalSteps = Number(routeInfo?.steps || ROUTE_STATS.steps)

  const selectStop = (id: string) => {
    setSelectedId(id)
    try { window.history.replaceState(null, '', `#/route?stop=${encodeURIComponent(id)}`) } catch { /* hash update is optional */ }
  }

  const go = (direction: -1 | 1) => {
    const index = (selectedIndex + direction + ordered.length) % ordered.length
    selectStop(ordered[index].id)
  }

  useEffect(() => {
    if (!autoplay) return
    const timer = window.setTimeout(() => {
      const next = ordered[(selectedIndex + 1) % ordered.length]
      selectStop(next.id)
    }, 7200)
    return () => window.clearTimeout(timer)
  }, [autoplay, selectedIndex, ordered])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && /INPUT|TEXTAREA|SELECT/.test(target.tagName)) return
      if (event.key === 'ArrowLeft') { setAutoplay(false); go(-1) }
      if (event.key === 'ArrowRight') { setAutoplay(false); go(1) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  useEffect(() => {
    const el = itemRefs.current.get(selectedId)
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [selectedId])

  return (
    <main className="route-page">
      <div className="route-mobile-head">
        <p className="eyebrow eyebrow--gold">ROUTE 01 · THE HONGMEN WAY</p>
        <strong>红门御道</strong>
        <small>岱庙 → 玉皇顶 · {fmt(totalKm, 1)} km · {fmt(totalSteps)} + 级台阶</small>
      </div>
      <div className="route-stage">
        <RouteScene stops={ordered} layout={layout} selectedId={selectedId} onSelect={(id) => { setAutoplay(false); selectStop(id) }} />
      </div>
      <div className="route-rail route-rail--left">
        <header className="route-rail__head">
          <p className="eyebrow eyebrow--gold">ROUTE 01 · THE HONGMEN WAY</p>
          <h1>红门御道</h1>
          <p className="route-rail__sub">岱庙 → 玉皇顶<span>{fmt(totalKm, 1)} km</span><span>{fmt(totalSteps)} + 级台阶</span></p>
          <p className="route-rail__note">艺术化数字沙盘 · 高程取真实 DEM 与景点资料 · 建筑尺度略放大</p>
        </header>
        <div className="stop-list" role="list" aria-label="红门御道二十六站">
          {CHAPTER_META.map((chapter) => {
            const chapterStops = ordered.filter((stop) => stop.chapter === chapter.id)
            if (chapterStops.length === 0) return null
            return (
              <section key={chapter.id} className="stop-list__chapter" style={{ ['--accent' as string]: chapter.accent }}>
                <div className="stop-list__chapter-head"><span>{chapter.index}</span><strong>{chapter.name}</strong><small>{chapterStops.length} 站</small></div>
                {chapterStops.map((stop) => (
                  <button
                    key={stop.id}
                    ref={(el) => { if (el) itemRefs.current.set(stop.id, el); else itemRefs.current.delete(stop.id) }}
                    className={'stop-list__item' + (stop.id === selectedId ? ' is-active' : '')}
                    onClick={() => { setAutoplay(false); selectStop(stop.id) }}
                    aria-current={stop.id === selectedId ? 'true' : undefined}
                  >
                    <span className="stop-list__num">{String(stop.order).padStart(2, '0')}</span>
                    <span className="stop-list__text"><strong>{stop.name}</strong><small>{stop.short}</small></span>
                    <span className="stop-list__alt">{stop.altitude_m}<small>m</small></span>
                  </button>
                ))}
              </section>
            )
          })}
        </div>
        <div className="route-rail__foot"><RouteIcon size={14} /> 点击站点或标记，即可飞往该处<button className="route-guide-link" onClick={() => setGuideOpen(true)}><Info size={14} /> 行前须知</button></div>
      </div>

      <div className="route-controls">
        <button className="icon-button icon-button--hero" onClick={() => { setAutoplay(false); go(-1) }} aria-label="上一站"><ChevronLeft size={19} /></button>
        <button className={'route-play' + (autoplay ? ' is-active' : '')} onClick={() => setAutoplay((value) => !value)} aria-label={autoplay ? '暂停自动巡游' : '开始自动巡游'}>
          {autoplay ? <Pause size={16} /> : <Play size={16} />}<span>{autoplay ? '暂停巡游' : '自动巡游'}</span>
        </button>
        <button className="icon-button icon-button--hero" onClick={() => { setAutoplay(false); go(1) }} aria-label="下一站"><ChevronRight size={19} /></button>
        <span className="route-controls__index"><strong>{String(selectedIndex + 1).padStart(2, '0')}</strong> / {ordered.length}</span>
      </div>

      <aside className="route-rail route-rail--right" aria-label="当前景点详情">
        <StopArticle stop={selected} compact />
      </aside>

      <div className="route-bottom">
        <ElevationProfile stops={ordered} selectedId={selectedId} onSelect={(id) => { setAutoplay(false); selectStop(id) }} />
      </div>
      {guideOpen && <RouteGuide routeInfo={routeInfo} onClose={() => setGuideOpen(false)} />}
    </main>
  )
}
