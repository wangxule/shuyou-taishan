import { useState } from 'react'
import { ArrowDown, ArrowRight, ArrowUpRight, BookOpen, Boxes, Clapperboard, Compass, Mountain, X } from 'lucide-react'
import { PanoramaScene, type Mood } from '../components/PanoramaScene'
import { CHAPTER_META } from '../lib/chapters'
import { ROUTE_STATS, SOURCE_LINKS } from '../lib/constants'
import { navigate } from '../lib/hash'
import { fmt } from '../lib/format'
import type { MediaData, ModelMeta, RouteInfo, SceneLayout, Stop } from '../types'

const MOODS: Array<{ id: Mood; label: string; sub: string }> = [
  { id: 'dawn', label: '晨岚', sub: '06:00' },
  { id: 'day', label: '晴昼', sub: '12:00' },
  { id: 'dusk', label: '夕照', sub: '18:00' },
]

interface HomePageProps {
  stops: Stop[]
  routeInfo: RouteInfo | null
  layout: SceneLayout | null
  media: MediaData | null
  modelMeta: ModelMeta | null
}

export function HomePage({ stops, routeInfo, layout, media, modelMeta }: HomePageProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mood, setMood] = useState<Mood>('dawn')
  const selected = selectedId ? stops.find((stop) => stop.id === selectedId) : null
  const highlights = selected?.highlights?.slice(0, 3) || []
  const chapterCounts = CHAPTER_META.map((chapter) => ({ ...chapter, count: stops.filter((stop) => stop.chapter === chapter.id).length }))
  const mediaCount = media?.images?.length || 0
  const videoCount = media?.videos?.length || 0
  const modelTriangles = modelMeta?.models?.reduce((sum, model) => sum + (model.triangles || 0), 0) || 0
  const totalKm = Number(routeInfo?.distanceKm || ROUTE_STATS.distanceKm)
  const totalSteps = Number(routeInfo?.steps || ROUTE_STATS.steps)

  return (
    <main className="home-page">
      <section className={`hero mood-${mood}`} aria-label="泰山全景">
        <div className="hero__stage">
          <PanoramaScene stops={stops} layout={layout} selectedId={selectedId} onSelect={setSelectedId} mood={mood} />
        </div>
        <div className="hero__veil" aria-hidden="true" />

        <div className="hero__copy">
          <p className="eyebrow eyebrow--gold"><span className="eyebrow__line" />MOUNT TAI · DIGITAL PILGRIMAGE</p>
          <div className="hero__title-wrap">
            <h1 className="hero__title">数游<span>泰山</span></h1>
            <span className="seal seal--hero" aria-hidden="true">岱<br />宗</span>
          </div>
          <p className="hero__poem">会当凌绝顶，一览众山小。</p>
          <p className="hero__lede">从岱庙的晨钟到玉皇顶的云海，沿着红门御道拾级而上。<br />在可旋转、可穿行的数字泰山里，重读一座山的千年文脉。</p>
          <div className="hero__actions">
            <button className="btn btn--gold" onClick={() => navigate('/route')}><span>步入红门御道</span><ArrowRight size={17} /></button>
            <button className="btn btn--ghost" onClick={() => document.getElementById('home-intro')?.scrollIntoView({ behavior: 'smooth' })}>展开全景<ArrowDown size={16} /></button>
          </div>
          <div className="hero__coords"><span>36.25° N</span><span>117.10° E</span><span>SHANDONG · CHINA</span></div>
        </div>

        <div className="hero__mood" role="group" aria-label="天光切换">
          {MOODS.map((item) => (
            <button key={item.id} className={'mood-btn' + (mood === item.id ? ' is-active' : '')} onClick={() => setMood(item.id)} aria-pressed={mood === item.id}>
              <span className="mood-btn__dot" />
              <span>{item.label}</span><small>{item.sub}</small>
            </button>
          ))}
        </div>

        {selected && (
          <aside className="hero__spot-card" aria-live="polite">
            <button className="hero__spot-close" onClick={() => setSelectedId(null)} aria-label="关闭景点简介"><X size={16} /></button>
            <p className="eyebrow eyebrow--gold">胜迹 · {String(selected.order).padStart(2, '0')} / {stops.length}</p>
            <h2>{selected.name}</h2>
            <p className="hero__spot-sub">{selected.short}</p>
            <div className="hero__spot-meta"><span><Mountain size={13} /> {selected.altitude_m} m</span><span>{selected.type || '泰山胜迹'}</span><span>停留约 {selected.duration_min || 15} 分钟</span></div>
            {highlights.length > 0 && <ul className="hero__spot-list">{highlights.map((item) => <li key={item}>{item}</li>)}</ul>}
            <button className="text-link" onClick={() => navigate(`/route?stop=${selected.id}`)}>在红门御道中走近它 <ArrowUpRight size={15} /></button>
          </aside>
        )}

        <div className="hero__stats" aria-label="泰山关键数字">
          <div><span className="hero__stat-label">主峰 · 玉皇顶</span><strong>1532.7<small>m</small></strong></div>
          <div><span className="hero__stat-label">红门御道</span><strong>{fmt(totalKm, 1)}<small>km</small></strong></div>
          <div><span className="hero__stat-label">盘道石阶</span><strong>{fmt(totalSteps)}<small>+</small></strong></div>
          <div><span className="hero__stat-label">沿线胜迹</span><strong>{stops.length}<small>处</small></strong></div>
        </div>
        <button className="hero__scroll" onClick={() => document.getElementById('home-intro')?.scrollIntoView({ behavior: 'smooth' })} aria-label="向下阅卷"><span>向下阅卷</span><i /></button>
      </section>

      <section className="home-intro" id="home-intro">
        <div className="home-intro__inner">
          <div className="home-intro__lead">
            <p className="eyebrow"><span className="eyebrow__line" />何以泰山</p>
            <h2>一座山，<br /><em>半部中国史。</em></h2>
            <p className="home-intro__quote">「泰山岩岩，鲁邦所詹。」<span>——《诗经·鲁颂》</span></p>
          </div>
          <div className="home-intro__prose">
            <p>泰山古称岱宗，雄峙于齐鲁平原。这里既是世界文化与自然双重遗产，也是历代帝王封禅祭天、文人墨客登临题咏的精神高地。二十余处古建筑群、两千余处碑碣石刻，沿着一条红门御道，从山麓一直铺到云海之上。</p>
            <p>「数游泰山」不是把照片贴进网页。我们把卫星影像、真实高程与二十六处胜迹，放进一座可旋转、可穿行的三维泰山：先俯瞰山河，再沿红门御道拾级而上，于一殿一坊、一石一松之间，读懂这座山的来路。</p>
            <div className="home-intro__facts">
              <div><span>世界遗产</span><strong>文化与自然双遗产</strong><small>1987 年列入《世界遗产名录》</small></div>
              <div><span>红门御道</span><strong>9.5 公里 · 7000+ 级</strong><small>古时帝王登临的御道</small></div>
              <div><span>数字模型</span><strong>{stops.length} 处胜迹 · {fmt(modelTriangles)} 三角面</strong><small>dsh-blender-anything 构建</small></div>
            </div>
          </div>
        </div>
      </section>

      <section className="home-chapters" aria-label="红门御道四章">
        <div className="home-chapters__head">
          <div><p className="eyebrow"><span className="eyebrow__line" />THE HONGMEN WAY</p><h2>红门御道 · 四章</h2></div>
          <p className="home-chapters__desc">从山麓的礼制建筑，到岱顶的云中天街，一条御道走过四段山河。</p>
        </div>
        <div className="chapter-grid">
          {chapterCounts.map((chapter) => {
            const chapterStops = stops.filter((stop) => stop.chapter === chapter.id).sort((a, b) => a.order - b.order)
            const first = chapterStops[0];
            const last = chapterStops[chapterStops.length - 1];
            return (
              <button key={chapter.id} className="chapter-card" onClick={() => navigate(`/route?stop=${first?.id || ''}`)} style={{ ['--accent' as string]: chapter.accent }}>
                <span className="chapter-card__index">{chapter.index}</span>
                <span className="chapter-card__glyph" aria-hidden="true">{chapter.glyph}</span>
                <span className="chapter-card__sub">{chapter.subtitle}</span>
                <strong className="chapter-card__name">{chapter.name}</strong>
                <span className="chapter-card__range">{first?.name} → {last?.name}</span>
                <span className="chapter-card__desc">{chapter.description}</span>
                <span className="chapter-card__meta"><span>{chapter.count} 处胜迹</span><span className="chapter-card__go">进入 <ArrowUpRight size={14} /></span></span>
              </button>
            )
          })}
        </div>
      </section>

      <section className="home-links" aria-label="继续探索">
        <div className="home-links__head">
          <p className="eyebrow"><span className="eyebrow__line" />KEEP EXPLORING</p>
          <h2>继续，读懂这座山</h2>
        </div>
        <div className="home-links__grid">
          <button className="explore-card" onClick={() => navigate('/atlas')}>
            <BookOpen size={24} strokeWidth={1.5} /><span className="explore-card__kicker">景点志 · ATLAS</span>
            <h3>二十六处胜迹的来龙去脉</h3><p>从岱庙到日观峰，每一处都有详细讲解、看点提示与史料出处。</p>
            <span className="explore-card__more">翻阅景点志 <ArrowRight size={15} /></span>
          </button>
          <button className="explore-card" onClick={() => navigate('/media')}>
            <Clapperboard size={24} strokeWidth={1.5} /><span className="explore-card__kicker">影像志 · ARCHIVE</span>
            <h3>{mediaCount} 张实景 · {videoCount} 段影像</h3><p>从景区官方影像到航拍视频，在照片与动态镜头里再看一次泰山。</p>
            <span className="explore-card__more">打开影像志 <ArrowRight size={15} /></span>
          </button>
          <button className="explore-card" onClick={() => navigate('/making')}>
            <Boxes size={24} strokeWidth={1.5} /><span className="explore-card__kicker">模型档案 · MAKING</span>
            <h3>一座数字泰山，如何被造出来</h3><p>从真实 DEM、卫星影像到 Blender 沙盘，以及 dsh-blender-anything 的实战改进。</p>
            <span className="explore-card__more">查看模型档案 <ArrowRight size={15} /></span>
          </button>
        </div>
        <div className="home-source">资料与影像来源：<a href={SOURCE_LINKS.officialSite} target="_blank" rel="noreferrer">泰山风景名胜区管理委员会</a> · 泰安市情资料库 · 新华社 · 哔哩哔哩。本应用为非官方开源数字文旅演示。</div>
      </section>
    </main>
  )
}
