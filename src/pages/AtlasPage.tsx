import { useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, Search, X } from 'lucide-react'
import { StopArticle } from '../components/StopArticle'
import { asset } from '../lib/asset'
import { CHAPTER_META, chapterMeta } from '../lib/chapters'
import { navigate } from '../lib/hash'
import type { MediaData, Stop } from '../types'

interface AtlasPageProps {
  stops: Stop[]
  media: MediaData | null
  initialStopId?: string | null
}

export function AtlasPage({ stops, media, initialStopId }: AtlasPageProps) {
  const [chapter, setChapter] = useState<string>('all')
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState<string | null>(initialStopId || null)
  const ordered = useMemo(() => [...stops].sort((a, b) => a.order - b.order), [stops])
  const openStop = openId ? ordered.find((stop) => stop.id === openId) || null : null

  useEffect(() => {
    if (initialStopId && ordered.some((stop) => stop.id === initialStopId)) setOpenId(initialStopId)
  }, [initialStopId, ordered])

  useEffect(() => {
    if (!openStop) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpenId(null) }
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = previous; window.removeEventListener('keydown', onKey) }
  }, [openStop])

  const visible = ordered.filter((stop) => {
    if (chapter !== 'all' && stop.chapter !== chapter) return false
    if (!query.trim()) return true
    const haystack = `${stop.name} ${stop.englishName || ''} ${stop.short} ${stop.type || ''} ${stop.description}`.toLowerCase()
    return haystack.includes(query.trim().toLowerCase())
  })

  return (
    <main className="atlas-page subpage">
      <header className="subpage-hero atlas-hero">
        <div className="subpage-hero__inner">
          <p className="eyebrow eyebrow--dark"><span className="eyebrow__line" />ATLAS OF MOUNT TAI</p>
          <h1>景点志<span>· 二十六处胜迹</span></h1>
          <p className="subpage-hero__lede">从岱庙的香火，到日观峰的日出；从一方石坊、一株古松，到悬在云里的十八盘。每一处胜迹，都有它的来路与读法。</p>
          <div className="atlas-hero__meta"><span>4 章</span><span>{ordered.length} 处胜迹</span><span>{media?.images?.length || 0} 张实景</span><span>资料可溯源</span></div>
        </div>
      </header>

      <section className="atlas-tools" aria-label="筛选景点">
        <div className="atlas-tools__chips" role="tablist" aria-label="章节筛选">
          <button role="tab" aria-selected={chapter === 'all'} className={'filter-chip' + (chapter === 'all' ? ' is-active' : '')} onClick={() => setChapter('all')}>全部 <small>{ordered.length}</small></button>
          {CHAPTER_META.map((item) => (
            <button key={item.id} role="tab" aria-selected={chapter === item.id} className={'filter-chip' + (chapter === item.id ? ' is-active' : '')} onClick={() => setChapter(item.id)}>
              {item.index} · {item.name} <small>{ordered.filter((stop) => stop.chapter === item.id).length}</small>
            </button>
          ))}
        </div>
        <label className="atlas-search">
          <Search size={17} strokeWidth={1.7} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索景点、看点或关键词" aria-label="搜索景点" />
          {query && <button onClick={() => setQuery('')} aria-label="清除搜索"><X size={15} /></button>}
        </label>
      </section>

      <div className="atlas-count"><span>共 <strong>{visible.length}</strong> 处</span><span>按红门御道行进顺序排列</span></div>
      {visible.length === 0 ? (
        <div className="atlas-empty"><p>没有找到匹配的胜迹。</p><button className="btn btn--ink" onClick={() => { setQuery(''); setChapter('all') }}>清空筛选</button></div>
      ) : (
        <div className="atlas-grid">
          {visible.map((stop) => {
            const chapterInfo = chapterMeta(stop.chapter)
            const image = stop.images?.[0]
            return (
              <article key={stop.id} className="atlas-card" style={{ ['--accent' as string]: chapterInfo.accent }}>
                <button className="atlas-card__media" onClick={() => setOpenId(stop.id)} aria-label={`打开${stop.name}详情`}>
                  {image ? <img src={asset(image)} alt={`${stop.name} 实景`} loading="lazy" /> : <div className="atlas-card__placeholder" aria-hidden="true">{chapterInfo.glyph}</div>}
                  <span className="atlas-card__chapter">{chapterInfo.name}</span>
                  <span className="atlas-card__order">{String(stop.order).padStart(2, '0')}</span>
                  <span className="atlas-card__alt">海拔 {stop.altitude_m} m</span>
                </button>
                <div className="atlas-card__body">
                  <div className="atlas-card__title-row"><h2>{stop.name}</h2><span>{stop.type}</span></div>
                  <p className="atlas-card__short">{stop.short}</p>
                  <div className="atlas-card__foot">
                    <span>{stop.englishName || stop.chapter}</span>
                    <button onClick={() => setOpenId(stop.id)} className="text-link text-link--ink">读详情 <ArrowUpRight size={15} /></button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <div className="atlas-end">
        <p>一山一石，皆有出处。景点文字依据泰山景区官网、地方志等资料整理，完整来源见各条目。</p>
        <button className="btn btn--ink" onClick={() => navigate('/media')}>继续看影像志 <ArrowUpRight size={16} /></button>
      </div>

      {openStop && (
        <div className="stop-modal" role="dialog" aria-modal="true" aria-label={`${openStop.name} 详情`} onClick={() => setOpenId(null)}>
          <div className="stop-modal__panel" onClick={(event) => event.stopPropagation()}>
            <button className="stop-modal__close" onClick={() => setOpenId(null)} aria-label="关闭详情"><X size={20} /></button>
            <StopArticle stop={openStop} onLocate={(id) => navigate(`/route?stop=${id}`)} />
            <div className="stop-modal__nav">
              {(() => {
                const index = ordered.findIndex((stop) => stop.id === openStop.id)
                const prev = ordered[(index - 1 + ordered.length) % ordered.length]
                const next = ordered[(index + 1) % ordered.length]
                return (<><button className="btn btn--ghost-dark" onClick={() => setOpenId(prev.id)}>← {prev.name}</button><span>{index + 1} / {ordered.length}</span><button className="btn btn--ghost-dark" onClick={() => setOpenId(next.id)}>{next.name} →</button></>)
              })()}
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
