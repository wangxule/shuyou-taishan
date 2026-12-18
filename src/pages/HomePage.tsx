import { useCallback, useMemo, useState } from 'react'
import { ArrowDown, ArrowRight, ArrowUpRight, BookOpen, Compass, Footprints, Mountain, Play, Sun, Sunrise, X } from 'lucide-react'
import { asset } from '../lib/asset'
import { CHAPTER_META } from '../lib/chapters'
import { media, stops as stopRecords } from '../lib/data'
import { navigate } from '../lib/hash'
import { GRAND_MOODS, GRAND_VIEWS, GrandWorld } from '../v2/grand/GrandWorld'
import type { GrandMood, GrandViewId } from '../v2/grand/GrandWorld'
import { CHAPTERS, PILOTS, isPilotId } from '../v2/pilots'
import { useV2Data } from '../v2/useV2Data'

const MOOD_TIME: Record<GrandMood, string> = { dawn: '06:00', day: '12:00', dusk: '18:00' }

const FEATURED: Array<{ id: string; imageId: string }> = [
  { id: 'daimiao', imageId: 'daimiao-8' },
  { id: 'hongmengong', imageId: 'hongmengong-1' },
  { id: 'shibapan', imageId: 'shibapan-1' },
  { id: 'bixiaci', imageId: 'bixiaci-1' },
  { id: 'yuhuangding', imageId: 'yuhuangding-1' },
  { id: 'riguanfeng', imageId: 'riguanfeng-1' },
]

const GALLERY: Array<{ id: string; kind: 'image' | 'video'; size?: 'big' }> = [
  { id: 'riguanfeng-2', kind: 'image', size: 'big' },
  { id: 'yunbuqiao-1', kind: 'image' },
  { id: 'nantianmen-3', kind: 'image' },
  { id: 'tangmoya-1', kind: 'image' },
  { id: 'xinhua-world-heritage', kind: 'video' },
]

const CULTURE: Array<{ id: string; glyph: string; kicker: string; title: string; imageId: string; text: string; cta: string }> = [
  {
    id: 'daimiao',
    glyph: '封',
    kicker: '封禅 · 国之大典',
    title: '一座山的国之典仪',
    imageId: 'daimiao-1',
    text: '秦皇汉武，唐宗宋祖，历代帝王登临泰山封禅祭天。岱庙的宋天贶殿与《泰山神启跸回銮图》，仍回响着这场大国典仪的钟鼓。',
    cta: '走进岱庙',
  },
  {
    id: 'jingshiyu',
    glyph: '石',
    kicker: '石刻 · 字入山河',
    title: '石上的千年墨迹',
    imageId: 'jingshiyu-1',
    text: '经石峪一亩石坪，《金刚经》大字如斗；唐玄宗亲书《纪泰山铭》，五岳独尊立于岱顶。一座山的纹路，也是一部刻在石头上的书法史。',
    cta: '走进经石峪',
  },
  {
    id: 'bixiaci',
    glyph: '香',
    kicker: '香火 · 碧霞元君',
    title: '云端的千年香火',
    imageId: 'bixiaci-2',
    text: '泰山老奶奶的信仰，自宋元以来香火不绝。岱顶的碧霞祠铜瓦铜殿、晨钟暮鼓，是登山人心中最温柔的一处人间。',
    cta: '走进碧霞祠',
  },
]

function scrollToId(id: string): void {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

/** `#/` — the tourism-first Mount Tai home: monumental hero world, scenic guide, four chapters, imagery and culture. */
export function HomePage() {
  const data = useV2Data()
  const [mood, setMood] = useState<GrandMood>('dawn')
  const [view, setView] = useState<GrandViewId | null>('full')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const stopById = useMemo(() => new Map(stopRecords.map((stop) => [stop.id, stop])), [])
  const imageById = useMemo(() => new Map(media.images.map((image) => [image.id, image])), [])
  const videoById = useMemo(() => new Map(media.videos.map((video) => [video.id, video])), [])
  const selectedDef = selectedId ? PILOTS.find((item) => item.id === selectedId) ?? null : null
  const selectedStop = selectedId ? stopById.get(selectedId) ?? null : null
  const selectedImage = useMemo(() => {
    if (!selectedId) return null
    return media.images.find((image) => image.stopId === selectedId) ?? null
  }, [selectedId])

  const chapters = useMemo(
    () =>
      CHAPTERS.map((group, index) => ({
        group,
        meta: CHAPTER_META.find((item) => item.id === group.name) ?? CHAPTER_META[index] ?? CHAPTER_META[0],
        first: group.stops[0],
        last: group.stops[group.stops.length - 1],
      })),
    [],
  )

  const handleSelect = useCallback((id: string | null) => {
    setSelectedId(id && isPilotId(id) ? id : null)
    setView(null)
  }, [])

  const pickView = (id: GrandViewId) => {
    if (view === id) {
      setView(null)
      window.setTimeout(() => setView(id), 40)
      return
    }
    setView(id)
  }

  const heroClass = 'hp-hero' + (selectedId ? ' has-spot' : '') + ' hp-hero--' + mood

  return (
    <main className="hp-page">
      <section className={heroClass} id="home-hero" aria-label="泰山全景">
        <div className="hp-hero__stage">
          {data.world && data.terrain ? (
            <GrandWorld
              world={data.world}
              terrain={data.terrain}
              terrainCorners={data.terrainCorners}
              landmarks={data.landmarks}
              routeLine={data.routeLine}
              mood={mood}
              view={view}
              selectedId={selectedId}
              onSelect={handleSelect}
              onViewChange={setView}
              attribution={false}
              showLabels={true}
              className="hp-world"
            />
          ) : (
            <div className="hp-hero__placeholder" aria-hidden="true" />
          )}
        </div>
        <div className="hp-hero__veil" aria-hidden="true" />

        <div className="hp-hero__copy">
          <p className="eyebrow eyebrow--gold"><span className="eyebrow__line" />MOUNT TAI · DIGITAL PILGRIMAGE</p>
          <div className="hp-hero__title-wrap">
            <h1 className="hp-hero__title">数游<span>泰山</span></h1>
            <span className="seal seal--hero" aria-hidden="true">岱<br />宗</span>
          </div>
          <p className="hp-hero__poem">会当凌绝顶，一览众山小。</p>
          <p className="hp-hero__lede">从岱庙的晨钟到玉皇顶的云海，沿着红门御道拾级而上。<br />在可旋转、可穿行的数字泰山里，重读一座山的千年文脉。</p>
          <div className="hp-hero__actions">
            <button className="btn btn--gold" onClick={() => navigate('/tour')}><span>步入红门</span><ArrowRight size={17} /></button>
            <button className="btn btn--ghost" onClick={() => scrollToId('home-scenic')}>展开全山<ArrowDown size={16} /></button>
          </div>
          <div className="hp-hero__coords"><span>36.25° N</span><span>117.10° E</span><span>SHANDONG · CHINA</span></div>
        </div>

        <div className="hp-moods" role="group" aria-label="天光切换">
          {GRAND_MOODS.map((item) => (
            <button key={item.id} className={'hp-mood' + (mood === item.id ? ' is-active' : '')} onClick={() => setMood(item.id)} aria-pressed={mood === item.id}>
              <span className="hp-mood__dot" />
              <span>{item.label}</span><small>{MOOD_TIME[item.id]}</small>
            </button>
          ))}
        </div>

        <div className="hp-views" role="group" aria-label="全山视角">
          <span className="hp-views__label"><Compass size={13} />视角</span>
          {GRAND_VIEWS.map((item) => (
            <button
              key={item.id}
              className={'hp-view' + (view === item.id ? ' is-active' : '')}
              onClick={() => pickView(item.id)}
              aria-pressed={view === item.id}
              title={item.detail}
            >
              {item.label}
            </button>
          ))}
        </div>

        {selectedDef && selectedStop && (
          <aside className="hp-spotcard" aria-live="polite">
            <button className="hp-spotcard__close" type="button" onClick={() => setSelectedId(null)} aria-label="关闭胜迹简介"><X size={16} /></button>
            {selectedImage && (
              <div className="hp-spotcard__thumb">
                <img src={asset(selectedImage.thumb || selectedImage.file)} alt={selectedImage.title || selectedStop.name} />
              </div>
            )}
            <div className="hp-spotcard__content">
              <p className="eyebrow eyebrow--gold">胜迹 · {selectedDef.index} / {PILOTS.length} · {selectedDef.chapter}</p>
              <h2>{selectedDef.name}</h2>
              <p className="hp-spotcard__short">{selectedStop.short}</p>
              <div className="hp-spotcard__meta">
                <span><Mountain size={13} /> {selectedStop.altitude_m} m</span>
                <span>{selectedStop.type || '泰山胜迹'}</span>
                <span>停留约 {selectedStop.duration_min || 15} 分钟</span>
              </div>
              <div className="hp-spotcard__actions">
                <button className="btn btn--gold hp-spotcard__go" type="button" onClick={() => navigate('/pilot/' + selectedDef.id)}>走入{selectedDef.name} <ArrowUpRight size={15} /></button>
                <button className="hp-spotcard__tour" type="button" onClick={() => navigate('/tour?stop=' + selectedDef.id)}>在红门朝圣中停靠 <ArrowRight size={13} /></button>
              </div>
            </div>
          </aside>
        )}

        <div className="hp-hero__stats" aria-label="泰山关键数字">
          <div><span className="hp-hero__stat-label">主峰 · 玉皇顶</span><strong>1532.7<small>m</small></strong></div>
          <div><span className="hp-hero__stat-label">红门御道</span><strong>9.5<small>km</small></strong></div>
          <div><span className="hp-hero__stat-label">盘道石阶</span><strong>7000<small>+</small></strong></div>
          <div><span className="hp-hero__stat-label">沿线胜迹</span><strong>26<small>处</small></strong></div>
        </div>

        <div className="hp-hero__hint" aria-hidden="true">拖动旋转 · 滚轮缩放 · 点击标记读景</div>
        <button className="hp-hero__scroll" onClick={() => scrollToId('home-intro')} aria-label="向下滚动探索泰山"><span>向下阅卷</span><i aria-hidden="true" /></button>

        {data.loading && (
          <div className="hp-hero__loading" role="status"><span className="hp-loading-dot" />正在展开泰山全景…</div>
        )}
        {data.error && (
          <div className="hp-hero__error" role="alert">
            <strong>泰山全景暂时没有展开</strong>
            <p>{data.error}</p>
            <button className="btn btn--ghost" type="button" onClick={data.reload}>重新展开</button>
          </div>
        )}
      </section>

      <section className="hp-intro" id="home-intro">
        <div className="hp-intro__inner">
          <div className="hp-intro__lead">
            <p className="eyebrow eyebrow--dark"><span className="eyebrow__line" />何以泰山</p>
            <h2>一座山，<br /><em>半部中国史。</em></h2>
            <p className="hp-intro__quote">「泰山岩岩，鲁邦所詹。」<span>——《诗经·鲁颂》</span></p>
          </div>
          <div className="hp-intro__prose">
            <p>泰山古称岱宗，雄峙于齐鲁平原。这里既是世界文化与自然双重遗产，也是历代帝王封禅祭天、文人墨客登临题咏的精神高地。二十余处古建筑群、两千余处碑碣石刻，沿着一条红门御道，从山麓一直铺到云海之上。</p>
            <p>「数游泰山」把整座山放进一方屏幕：先俯瞰泰安城与层叠山脊，再沿红门御道拾级而上，于一殿一坊、一石一松之间，读懂这座山的来路。这不是一张静止的照片，而是一段可以亲手展开的登山旅程。</p>
            <div className="hp-intro__facts">
              <div><span>世界遗产</span><strong>文化与自然双遗产</strong><small>1987 年列入《世界遗产名录》</small></div>
              <div><span>红门御道</span><strong>9.5 公里 · 7000+ 级</strong><small>从岱庙到玉皇顶的千年登山路</small></div>
              <div><span>全山胜迹</span><strong>26 处 · 四章</strong><small>岱庙 + 红门御道 25 站</small></div>
            </div>
          </div>
        </div>
      </section>

      <section className="hp-scenic" id="home-scenic" aria-labelledby="home-scenic-title">
        <div className="hp-shell">
          <header className="hp-sechead hp-sechead--dark">
            <div>
              <p className="eyebrow eyebrow--gold"><span className="eyebrow__line" />胜迹 · SCENIC SPOTS</p>
              <h2 id="home-scenic-title">拾级而上，<em>一站一景。</em></h2>
            </div>
            <p className="hp-sechead__desc">从山麓的殿宇到岱顶的云海，二十六处胜迹串成一条红门御道。选一处走入，看它的来路与故事。</p>
          </header>

          <div className="hp-scenic__grid">
            {FEATURED.map((item) => {
              const stop = stopById.get(item.id)
              const image = imageById.get(item.imageId)
              if (!stop) return null
              return (
                <button
                  key={item.id}
                  type="button"
                  className="hp-scenic-card"
                  onClick={() => navigate('/pilot/' + item.id)}
                  aria-label={'走入' + stop.name + '：' + stop.short}
                >
                  <span className="hp-scenic-card__media">
                    <img src={asset(image?.file || '')} alt={image?.title || stop.name} loading="lazy" />
                  </span>
                  <span className="hp-scenic-card__shade" aria-hidden="true" />
                  <span className="hp-scenic-card__body">
                    <span className="hp-scenic-card__kicker">{String(stop.order).padStart(2, '0')} · {stop.chapter} · {stop.type}</span>
                    <span className="hp-scenic-card__name">{stop.name}<span>{stop.englishName}</span></span>
                    <span className="hp-scenic-card__desc">{stop.short}</span>
                    <span className="hp-scenic-card__more">走入胜迹 <ArrowUpRight size={14} /></span>
                  </span>
                </button>
              )
            })}
          </div>

          <div className="hp-index" aria-label="红门御道二十六站">
            <div className="hp-index__head">
              <div>
                <p className="eyebrow eyebrow--gold"><span className="eyebrow__line" />红门御道 · 二十六站</p>
                <h3>从岱庙出发，<em>走到日观峰。</em></h3>
              </div>
              <p>山麓、红门幽境、中天云梯、岱顶天街。点选任一胜迹，走进它的来路与故事。</p>
            </div>
            <div className="hp-index__grid">
              {chapters.map(({ group, meta, first, last }) => (
                <section key={group.name} className="hp-index__col" aria-label={group.name}>
                  <header className="hp-index__colhead">
                    <span className="hp-index__no">{meta.index}</span>
                    <div className="hp-index__coltitle">
                      <span className="hp-index__sub">{meta.subtitle}</span>
                      <h4>{group.name}</h4>
                    </div>
                    <span className="hp-index__glyph" aria-hidden="true">{meta.glyph}</span>
                  </header>
                  <p className="hp-index__desc">{meta.description}</p>
                  <ul className="hp-index__list">
                    {group.stops.map((stop) => (
                      <li key={stop.id}>
                        <button type="button" className="hp-stop-row" onClick={() => navigate('/pilot/' + stop.id)} aria-label={'走入' + stop.name}>
                          <span className="hp-stop-row__order">{stop.index}</span>
                          <span className="hp-stop-row__name">{stop.name}</span>
                          <span className="hp-stop-row__alt">{stopById.get(stop.id)?.altitude_m ?? ''} m</span>
                          <ArrowUpRight size={13} className="hp-stop-row__arrow" />
                        </button>
                      </li>
                    ))}
                  </ul>
                  <p className="hp-index__range">{first?.name} → {last?.name}</p>
                </section>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="hp-route" id="home-route" aria-labelledby="home-route-title">
        <div className="hp-shell">
          <header className="hp-sechead hp-sechead--light">
            <div>
              <p className="eyebrow eyebrow--dark"><span className="eyebrow__line" />红门御道 · THE HONGMEN WAY</p>
              <h2 id="home-route-title">红门御道，<em>九点五公里。</em></h2>
            </div>
            <p className="hp-sechead__desc">自岱庙中轴起，过红门、中天门、十八盘，直至南天门与玉皇顶。四章山路，把一场登山写成一首长诗。</p>
          </header>
          <div className="hp-chapters">
            {chapters.map(({ group, meta, first, last }) => (
              <button
                key={group.name}
                type="button"
                className="hp-chapter"
                onClick={() => navigate('/tour?stop=' + (first?.id || ''))}
                style={{ ['--accent' as string]: meta.accent }}
                aria-label={'进入' + group.name + '：' + (first?.name || '') + '至' + (last?.name || '')}
              >
                <span className="hp-chapter__index">{meta.index}</span>
                <span className="hp-chapter__glyph" aria-hidden="true">{meta.glyph}</span>
                <span className="hp-chapter__sub">{meta.subtitle}</span>
                <span className="hp-chapter__name">{group.name}</span>
                <span className="hp-chapter__range">{first?.name} → {last?.name}</span>
                <span className="hp-chapter__desc">{meta.description}</span>
                <span className="hp-chapter__meta"><span>{group.stops.length} 处胜迹</span><span className="hp-chapter__go">由此启程 <ArrowUpRight size={14} /></span></span>
              </button>
            ))}
          </div>
          <div className="hp-route__actions">
            <button type="button" className="btn btn--ink" onClick={() => navigate('/tour')}>开始红门朝圣 <ArrowRight size={16} /></button>
            <button type="button" className="btn btn--ghost-dark" onClick={() => navigate('/routes')}>全山路线总览 <ArrowUpRight size={15} /></button>
            <span className="hp-route__meta"><Footprints size={15} /> 9.5 km · 7000+ 级石阶 · 4–6 小时 · 26 处胜迹</span>
          </div>
        </div>
      </section>

      <section className="hp-media" id="home-media" aria-labelledby="home-media-title">
        <div className="hp-shell">
          <header className="hp-sechead hp-sechead--dark">
            <div>
              <p className="eyebrow eyebrow--gold"><span className="eyebrow__line" />影像 · IN FRAMES</p>
              <h2 id="home-media-title">从镜头里，<em>再看一次泰山。</em></h2>
            </div>
            <p className="hp-sechead__desc">三十九张实景、七段影像与一幅官方导览图。日出、云海、飞瀑与摩崖，都在这里。</p>
          </header>
          <div className="hp-media__grid">
            {GALLERY.map((item) => {
              const image = item.kind === 'image' ? imageById.get(item.id) : null
              const video = item.kind === 'video' ? videoById.get(item.id) : null
              if (item.kind === 'image' && !image) return null
              if (item.kind === 'video' && !video) return null
              return (
                <button
                  key={item.id}
                  type="button"
                  className={'hp-media__item' + (item.size === 'big' ? ' hp-media__item--big' : '')}
                  onClick={() => navigate('/media')}
                  aria-label={(image?.title || video?.title || '泰山影像') + ' · 走进影像志'}
                >
                  <img src={asset(image?.file || video?.poster || '')} alt={image?.title || video?.title || ''} loading="lazy" />
                  <span className="hp-media__shade" aria-hidden="true" />
                  <span className="hp-media__caption">
                    <span className="hp-media__kicker">{item.kind === 'video' ? '影像 · 新华社' : '实景 · 泰山'}</span>
                    <span className="hp-media__title">{image?.title || video?.title}</span>
                  </span>
                  {item.kind === 'video' && <span className="hp-media__play" aria-hidden="true"><Play size={18} fill="currentColor" /></span>}
                </button>
              )
            })}
          </div>
          <div className="hp-media__foot">
            <span className="hp-media__counts"><Sun size={14} /> {media.images.length} 张实景 · {media.videos.length} 段影像 · 官方导览图</span>
            <button type="button" className="text-link" onClick={() => navigate('/media')}>走进影像志 <ArrowRight size={15} /></button>
          </div>
        </div>
      </section>

      <section className="hp-culture" id="home-culture" aria-labelledby="home-culture-title">
        <div className="hp-culture__inner">
          <div className="hp-culture__top">
            <div>
              <p className="eyebrow eyebrow--dark"><span className="eyebrow__line" />文化 · CULTURE</p>
              <h2 id="home-culture-title">山，是一部<br /><em>读不完的书。</em></h2>
            </div>
            <blockquote className="hp-culture__poem">
              <p>岱宗夫如何？齐鲁青未了。<br />造化钟神秀，阴阳割昏晓。<br />荡胸生曾云，决眦入归鸟。<br />会当凌绝顶，一览众山小。</p>
              <cite>—— 杜甫《望岳》</cite>
            </blockquote>
          </div>
          <div className="hp-culture__cards">
            {CULTURE.map((item) => {
              const image = imageById.get(item.imageId)
              return (
                <article key={item.id} className="hp-culture-card">
                  <button type="button" className="hp-culture-card__hit" onClick={() => navigate('/pilot/' + item.id)} aria-label={item.cta}>
                    <span className="hp-culture-card__media"><img src={asset(image?.file || '')} alt={image?.title || item.title} loading="lazy" /></span>
                    <span className="hp-culture-card__body">
                      <span className="hp-culture-card__kicker"><i aria-hidden="true">{item.glyph}</i>{item.kicker}</span>
                      <span className="hp-culture-card__title">{item.title}</span>
                      <span className="hp-culture-card__text">{item.text}</span>
                      <span className="hp-culture-card__more">{item.cta} <ArrowUpRight size={14} /></span>
                    </span>
                  </button>
                </article>
              )
            })}
          </div>
          <div className="hp-culture__more">
            <span>从封禅祭典到摩崖石刻，从碧霞元君到诗客题咏——一座山的千年，等你慢慢读。</span>
            <button type="button" className="text-link text-link--ink" onClick={() => navigate('/atlas')}><BookOpen size={15} /> 翻阅景点志</button>
          </div>
        </div>
      </section>

      <section className="hp-cta" aria-label="开始登泰山">
        <div className="hp-cta__bg" style={{ backgroundImage: 'url(' + asset('media/images/riguanfeng-2.jpg') + ')' }} aria-hidden="true" />
        <div className="hp-cta__inner">
          <p className="eyebrow eyebrow--gold"><span className="eyebrow__line" />START THE CLIMB · 登泰山</p>
          <h2>会当凌绝顶，<br /><em>一览众山小。</em></h2>
          <p className="hp-cta__lede">从岱庙的晨钟出发，沿红门御道走过四章二十六站。<br />山在脚下，也在眼前。</p>
          <div className="hp-cta__actions">
            <button type="button" className="btn btn--gold" onClick={() => navigate('/tour')}>步入红门 <ArrowRight size={17} /></button>
            <button type="button" className="btn btn--ghost" onClick={() => navigate('/routes')}>全山路线 <ArrowUpRight size={15} /></button>
            <button type="button" className="btn btn--ghost" onClick={() => navigate('/atlas')}>景点志 <ArrowUpRight size={15} /></button>
          </div>
          <p className="hp-cta__meta"><Sunrise size={14} /> 1532.7 m 玉皇顶 · 9.5 km 红门御道 · 26 处胜迹</p>
        </div>
      </section>
    </main>
  )
}