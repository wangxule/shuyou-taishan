import { useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, ExternalLink, Film, Image as ImageIcon, Map as MapIcon, Play, X } from 'lucide-react'
import { asset } from '../lib/asset'
import { CHAPTER_META, chapterMeta } from '../lib/chapters'
import { SOURCE_LINKS } from '../lib/constants'
import { navigate } from '../lib/hash'
import type { MediaData, MediaImage, MediaVideo, Stop } from '../types'

interface MediaPageProps {
  stops: Stop[]
  media: MediaData | null
}

function fmtDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds)) return ''
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

export function MediaPage({ stops, media }: MediaPageProps) {
  const [filter, setFilter] = useState('all')
  const [lightbox, setLightbox] = useState<number | null>(null)
  const images = media?.images || []
  const videos = media?.videos || []
  const stopById = useMemo(() => new Map(stops.map((stop) => [stop.id, stop])), [stops])
  const imageChapter = (image: MediaImage) => (image.stopId && stopById.get(image.stopId)?.chapter) || '其他'
  const filtered = filter === 'all' ? images : images.filter((image) => imageChapter(image) === filter)
  const featuredVideo = videos.find((video) => Boolean(video.localFile)) || null
  const externalVideos = videos.filter((video) => video !== featuredVideo)
  const officialMap = media?.officialMap || null
  const heroImage = images.find((image) => image.stopId === 'yuhuangding')?.file || images[0]?.file || null
  const lightboxImage = lightbox !== null ? filtered[lightbox] : null

  useEffect(() => {
    if (lightbox === null) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightbox(null)
      if (event.key === 'ArrowRight') setLightbox((value) => (value === null ? null : (value + 1) % filtered.length))
      if (event.key === 'ArrowLeft') setLightbox((value) => (value === null ? null : (value - 1 + filtered.length) % filtered.length))
    }
    window.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = previous }
  }, [lightbox, filtered.length])

  return (
    <main className="media-page subpage">
      <header className="subpage-hero media-hero">
        {heroImage && <div className="media-hero__bg" style={{ backgroundImage: `url(${asset(heroImage)})` }} aria-hidden="true" />}
        <div className="subpage-hero__inner">
          <p className="eyebrow eyebrow--gold"><span className="eyebrow__line" />IMAGE &amp; MOTION ARCHIVE</p>
          <h1>影像志<span>· 看见泰山</span></h1>
          <p className="subpage-hero__lede">照片定格一瞬，影像留住山的呼吸。这里收录泰山景区官方与公开影像资料，也记下每一条素材的来处。</p>
          <div className="atlas-hero__meta"><span><ImageIcon size={14} /> {images.length} 张实景</span><span><Film size={14} /> {videos.length} 段影像</span><span>含官方导览图</span></div>
        </div>
      </header>

      {featuredVideo && (
        <section className="media-feature" aria-label="官方影像">
          <div className="media-feature__copy">
            <p className="eyebrow eyebrow--gold"><span className="eyebrow__line" />OFFICIAL FILM · 新华社</p>
            <h2>{featuredVideo.title || '世界遗产在中国 · 一览众山小：泰山'}</h2>
            <p>{featuredVideo.description || '「会当凌绝顶，一览众山小」——跟随镜头，从世界文化与自然双遗产的视角重新认识泰山。'}</p>
            <div className="media-feature__meta">
              <span>{featuredVideo.author || '新华社山东分社 · 中国新华新闻电视网（CNC）'}</span>
              {featuredVideo.durationSec ? <span>{fmtDuration(featuredVideo.durationSec)}</span> : null}
            </div>
            {featuredVideo.sourcePage && <a className="text-link" href={featuredVideo.sourcePage} target="_blank" rel="noreferrer">查看官方发布页 <ExternalLink size={14} /></a>}
          </div>
          <div className="media-feature__player">
            <video controls preload="metadata" playsInline poster={featuredVideo.poster ? asset(featuredVideo.poster) : undefined}>
              <source src={asset(featuredVideo.localFile!)} type="video/mp4" />
              您的浏览器不支持 HTML5 视频。
            </video>
            <p className="media-feature__credit">影像来源：泰山风景名胜区管理委员会官网 · 新华社。仅作非商业学习展示，版权归原作者所有。</p>
          </div>
        </section>
      )}

      <section className="media-gallery" aria-label="泰山实景图库">
        <div className="media-section-head">
          <div><p className="eyebrow eyebrow--dark"><span className="eyebrow__line" />STILLS</p><h2>山之相册</h2></div>
          <div className="media-filters" role="group" aria-label="图片筛选">
            <button className={'filter-chip filter-chip--light' + (filter === 'all' ? ' is-active' : '')} onClick={() => { setFilter('all'); setLightbox(null) }}>全部 <small>{images.length}</small></button>
            {CHAPTER_META.map((chapter) => {
              const count = images.filter((image) => imageChapter(image) === chapter.id).length
              if (count === 0) return null
              return <button key={chapter.id} className={'filter-chip filter-chip--light' + (filter === chapter.id ? ' is-active' : '')} onClick={() => { setFilter(chapter.id); setLightbox(null) }}>{chapter.name} <small>{count}</small></button>
            })}
          </div>
        </div>
        <div className="mosaic">
          {filtered.map((image, index) => (
            <button key={image.id} className={'mosaic__item' + (index % 7 === 0 ? ' mosaic__item--wide' : index % 7 === 3 ? ' mosaic__item--tall' : '')} onClick={() => setLightbox(index)} aria-label={`查看${image.title || image.caption || '实景图片'}`}>
              <img src={asset(image.thumb || image.file)} alt={image.title || image.caption || '泰山实景'} loading="lazy" />
              <span className="mosaic__overlay"><span className="mosaic__title">{image.title || image.caption || stopById.get(image.stopId || '')?.name || '泰山实景'}</span><span className="mosaic__meta"><ArrowUpRight size={14} /> 查看大图</span></span>
            </button>
          ))}
        </div>
      </section>

      {externalVideos.length > 0 && (
        <section className="media-videos" aria-label="更多影像">
          <div className="media-section-head">
            <div><p className="eyebrow eyebrow--gold"><span className="eyebrow__line" />MORE MOTION</p><h2>继续看山</h2></div>
            <p className="media-section-head__note">以下为公开平台上的相关视频条目，点击前往原平台观看；版权归原作者所有。</p>
          </div>
          <div className="video-grid">
            {externalVideos.map((video) => (
              <a key={video.id} className="video-card" href={video.url} target="_blank" rel="noreferrer">
                <div className="video-card__poster">
                  {video.poster ? <img src={asset(video.poster)} alt={`${video.title} 封面`} loading="lazy" /> : <div className="video-card__poster-fallback"><Film size={32} strokeWidth={1.2} /></div>}
                  <span className="video-card__play"><Play size={19} fill="currentColor" /></span>
                  {video.durationSec ? <span className="video-card__duration">{fmtDuration(video.durationSec)}</span> : null}
                </div>
                <div className="video-card__body">
                  <p className="video-card__kicker">{video.kind || (video.url?.includes('bilibili') ? 'BILIBILI' : 'VIDEO')} · {video.author || '公开影像'}</p>
                  <h3>{video.title}</h3>
                  {video.description && <p>{video.description}</p>}
                  <span className="video-card__link">前往原平台 <ExternalLink size={13} /></span>
                </div>
              </a>
            ))}
          </div>
        </section>
      )}

      {officialMap && (
        <section className="media-map" aria-label="官方导览图">
          <div className="media-map__copy">
            <p className="eyebrow eyebrow--dark"><span className="eyebrow__line" />OFFICIAL GUIDE MAP</p>
            <h2>泰山景区全景导览图</h2>
            <p>由泰山风景名胜区管理委员会发布的官方导览图。图中标出红门御道、天外村、桃花峪、东御道等线路，以及主要景点与游客中心分布。</p>
            <a className="btn btn--ink" href={officialMap.sourcePage || SOURCE_LINKS.guideMapPage} target="_blank" rel="noreferrer">查看官方原页 <ArrowUpRight size={16} /></a>
          </div>
          <button className="media-map__image" onClick={() => window.open(asset(officialMap.file || 'media/official/taishan-guide-map.jpg'), '_blank', 'noreferrer')} aria-label="查看导览图大图">
            <img src={asset(officialMap.file || 'media/official/taishan-guide-map.jpg')} alt="泰山景区全景导览图" loading="lazy" />
          </button>
        </section>
      )}

      <section className="media-credits">
        <MapIcon size={20} strokeWidth={1.5} />
        <div><h3>关于影像与版权</h3><p>本站图片与视频来自泰山景区官方网站、新华社官方发布及哔哩哔哩公开内容，仅作非商业文化展示与学习引用，版权归原作者及原机构所有，不随本项目代码许可再授权。完整逐项来源与使用说明见 <a href={`${SOURCE_LINKS.appRepo}/blob/main/docs/CREDITS.md`} target="_blank" rel="noreferrer">CREDITS.md</a>。</p></div>
        <button className="btn btn--ink" onClick={() => navigate('/making')}>看看它们如何变成模型 <ArrowUpRight size={16} /></button>
      </section>

      {lightboxImage && (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label="图片查看器" onClick={() => setLightbox(null)}>
          <button className="lightbox__close" onClick={() => setLightbox(null)} aria-label="关闭"><X size={22} /></button>
          <button className="lightbox__nav lightbox__nav--prev" onClick={(event) => { event.stopPropagation(); setLightbox((value) => (value === null ? null : (value - 1 + filtered.length) % filtered.length)) }} aria-label="上一张">←</button>
          <figure onClick={(event) => event.stopPropagation()}>
            <img src={asset(lightboxImage.file)} alt={lightboxImage.title || lightboxImage.caption || '泰山实景'} />
            <figcaption>
              <div><strong>{lightboxImage.title || lightboxImage.caption || stopById.get(lightboxImage.stopId || '')?.name}</strong>
                {lightboxImage.credit && <span>{lightboxImage.credit}</span>}
                {lightboxImage.sourcePage && <a href={lightboxImage.sourcePage} target="_blank" rel="noreferrer">来源页面 <ExternalLink size={12} /></a>}
              </div>
              <span>{lightbox! + 1} / {filtered.length}</span>
            </figcaption>
          </figure>
          <button className="lightbox__nav lightbox__nav--next" onClick={(event) => { event.stopPropagation(); setLightbox((value) => (value === null ? null : (value + 1) % filtered.length)) }} aria-label="下一张">→</button>
        </div>
      )}
    </main>
  )
}
