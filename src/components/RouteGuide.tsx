import { useEffect } from 'react'
import { AlertTriangle, Bus, Clock, ExternalLink, Ticket, X } from 'lucide-react'
import type { RouteInfo } from '../types'

interface RouteGuideProps {
  routeInfo: RouteInfo | null
  onClose: () => void
}

interface ItineraryItem { stage: string; from: string; to: string; suggestedMin: number; note: string }

export function RouteGuide({ routeInfo, onClose }: RouteGuideProps) {
  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = previous; window.removeEventListener('keydown', onKey) }
  }, [onClose])

  const itinerary = (routeInfo?.itinerary as ItineraryItem[] | undefined) || []
  const transport = (routeInfo?.transport as string[] | undefined) || []
  const sources = routeInfo?.sources || []

  return (
    <div className="guide-modal" role="dialog" aria-modal="true" aria-label="行前须知" onClick={onClose}>
      <div className="guide-modal__panel" onClick={(event) => event.stopPropagation()}>
        <button className="guide-modal__close" onClick={onClose} aria-label="关闭行前须知"><X size={20} /></button>
        <p className="eyebrow eyebrow--gold">BEFORE YOU GO · 行前须知</p>
        <h2>把脚步交给山路之前</h2>
        <p className="guide-modal__lede">山路全程约 {routeInfo?.distanceKm || 9.5} 公里、{routeInfo?.steps || 7000} 余级石阶。以下信息整理自泰山景区公开资料，政策与开放时间会调整，出发前请以景区最新公告为准。</p>
        <div className="guide-modal__grid">
          <section className="guide-modal__section">
            <h3><Ticket size={16} /> 门票与开放</h3>
            <p>{String(routeInfo?.ticketNote || '门票与开放时间请以泰山景区最新公告为准。')}</p>
            <p>{String(routeInfo?.openingNote || '')}</p>
          </section>
          <section className="guide-modal__section">
            <h3><Clock size={16} /> 时间与节奏</h3>
            <p>{String(routeInfo?.durationDetail || '官方口径：红门步行至岱顶约 4–6 小时；下山约 3 小时。')}</p>
            <p>建议早出发，在中天门休整补水；看日出可宿岱顶。体力不支可在中天门换乘索道。</p>
          </section>
        </div>
        {itinerary.length > 0 && (
          <section className="guide-modal__section">
            <h3>一日慢游节奏 <small>按本文 26 站建议停留估算，可自行取舍</small></h3>
            <ol className="guide-itinerary">
              {itinerary.map((item, index) => (
                <li key={`${item.from}-${item.to}-${index}`}>
                  <span className="guide-itinerary__index">{String(index + 1).padStart(2, '0')}</span>
                  <div><strong>{item.from} → {item.to}</strong><p>{item.note}</p></div>
                  <span className="guide-itinerary__min">{item.suggestedMin} 分钟</span>
                </li>
              ))}
            </ol>
          </section>
        )}
        {transport.length > 0 && (
          <section className="guide-modal__section">
            <h3><Bus size={16} /> 到达与换乘</h3>
            <ul className="guide-modal__list">{transport.map((line) => <li key={line}>{line}</li>)}</ul>
          </section>
        )}
        <div className="guide-modal__warning"><AlertTriangle size={16} /><p>安全提醒：十八盘等路段陡峭，雨雪天注意防滑；不要进入未开放区域。本应用为非官方演示，数据与政策请以泰山景区官网为准。</p></div>
        {sources.length > 0 && (
          <details className="guide-modal__sources"><summary>资料来源（{sources.length}）</summary><ul>{sources.map((source) => <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.title} <ExternalLink size={11} /></a></li>)}</ul></details>
        )}
      </div>
    </div>
  )
}
