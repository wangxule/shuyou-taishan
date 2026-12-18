import { Clock, ExternalLink, Footprints, Mountain } from 'lucide-react'
import { asset } from '../lib/asset'
import { chapterMeta } from '../lib/chapters'
import type { Stop } from '../types'

interface StopArticleProps {
  stop: Stop
  onLocate?: (id: string) => void
  compact?: boolean
}

export function StopArticle({ stop, onLocate, compact = false }: StopArticleProps) {
  const chapter = chapterMeta(stop.chapter)
  const image = stop.images && stop.images.length > 0 ? stop.images[0] : null
  const extraImages = stop.images?.slice(1, 4) || []
  return (
    <article className={'stop-article' + (compact ? ' stop-article--compact' : '')} style={{ ['--accent' as string]: chapter.accent }}>
      <div className="stop-article__media">
        {image ? (
          <img src={asset(image)} alt={`${stop.name} 实景`} loading="lazy" />
        ) : (
          <div className="stop-article__placeholder" aria-hidden="true"><span>{chapter.glyph}</span><small>{stop.name}</small></div>
        )}
        <div className="stop-article__media-top">
          <span className="stop-article__chapter">{chapter.subtitle.split(' · ')[0]} / {stop.chapter}</span>
          <span className="stop-article__number">{String(stop.order).padStart(2, '0')}</span>
        </div>
      </div>
      <div className="stop-article__body">
        <div className="stop-article__heading">
          <div>
            <p className="eyebrow eyebrow--gold">{stop.englishName || 'MOUNT TAI'}</p>
            <h2>{stop.name}</h2>
          </div>
          {onLocate && (
            <button className="btn btn--tiny" onClick={() => onLocate(stop.id)}>在沙盘中查看</button>
          )}
        </div>
        <p className="stop-article__short">{stop.short}</p>
        <div className="stop-article__meta">
          <span><Mountain size={14} /> 海拔 {stop.altitude_m} m</span>
          {stop.type && <span>{stop.type}</span>}
          {stop.duration_min ? <span><Clock size={14} /> 建议停留 {stop.duration_min} 分钟</span> : null}
          {stop.route_km !== undefined && stop.route_km !== null && <span><Footprints size={14} /> 距起点约 {Number(stop.route_km).toFixed(1)} km</span>}
        </div>
        {stop.quote && <blockquote className="stop-article__quote">{stop.quote}</blockquote>}
        <p className="stop-article__desc">{stop.description}</p>
        {stop.history && (
          <section className="stop-article__section">
            <h3><span />山史 · 典故</h3>
            <p>{stop.history}</p>
          </section>
        )}
        {stop.highlights && stop.highlights.length > 0 && (
          <section className="stop-article__section">
            <h3><span />不可错过</h3>
            <ul className="stop-article__highlights">
              {stop.highlights.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </section>
        )}
        {stop.tips && (
          <section className="stop-article__section stop-article__section--tip">
            <h3><span />行山小贴士</h3>
            <p>{stop.tips}</p>
          </section>
        )}
        {extraImages.length > 0 && (
          <div className="stop-article__thumbs">
            {extraImages.map((path) => <img key={path} src={asset(path)} alt={`${stop.name} 实景补充`} loading="lazy" />)}
          </div>
        )}
        {stop.sources && stop.sources.length > 0 && (
          <details className="stop-article__sources">
            <summary>资料出处（{stop.sources.length}）</summary>
            <ul>
              {stop.sources.map((source) => (
                <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.title} <ExternalLink size={11} /></a></li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </article>
  )
}
