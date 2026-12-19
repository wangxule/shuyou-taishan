import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, Clock, Mountain } from 'lucide-react'
import { asset } from '../lib/asset'
import { stops as stopRecords } from '../lib/data'
import { navigate } from '../lib/hash'
import { GRAND_MOODS, GrandWorld } from '../v2/grand/GrandWorld'
import type { GrandMood } from '../v2/grand/GrandWorld'
import { fmtFixed, parsePilotProse, resolveAssetPath } from '../v2/data'
import { PILOTS, pilotDef } from '../v2/pilots'
import { useV2Data } from '../v2/useV2Data'
import type { LayoutReference, PilotContentRecord, PilotLayout } from '../v2/types'
import type { Stop } from '../types'

interface PilotPageProps { pilotId: string }

const MOOD_TIME: Record<GrandMood, string> = { dawn: '06:00', day: '12:00', dusk: '18:00' }

/** Story fallback for stops without a dedicated pilot content record: reuse the atlas copy. */
function fallbackContentFor(stop: Stop | null): PilotContentRecord | null {
  if (!stop) return null
  return {
    id: stop.id,
    name: stop.name,
    title: stop.name,
    summary: [stop.description, stop.history].filter((text): text is string => Boolean(text && text.trim())),
    facts: (stop.highlights ?? []).map((text) => ({ text })),
    visitingNotes: stop.tips ? [stop.tips] : [],
    sources: stop.sources ?? [],
    quote: stop.quote ?? undefined,
  }
}

/** `#/pilot/<id>` — one stop inside the same unified Mount Tai world: focus view, story, tips and photos. */
export function PilotPage({ pilotId }: PilotPageProps) {
  const data = useV2Data()
  const def = pilotDef(pilotId)
  const stop = useMemo(() => stopRecords.find((item) => item.id === pilotId) ?? null, [pilotId])
  const landmark = useMemo(() => data.landmarks.find((item) => item.id === pilotId) ?? null, [data.landmarks, pilotId])
  const index = PILOTS.findIndex((item) => item.id === pilotId)
  const prev = index > 0 ? PILOTS[index - 1] : null
  const next = index >= 0 && index < PILOTS.length - 1 ? PILOTS[index + 1] : null
  const [mood, setMood] = useState<GrandMood>('dawn')
  const [photoIndex, setPhotoIndex] = useState(0)
  const [layoutState, setLayoutState] = useState<{ id: string; layout: PilotLayout } | null>(null)

  const record = useMemo(
    () => data.pilotContent[pilotId] ?? fallbackContentFor(stop),
    [data.pilotContent, pilotId, stop],
  )
  const prose = useMemo(
    () => parsePilotProse(record, def.name, [stop?.short ?? def.blurb]),
    [record, def.name, stop],
  )

  // Photos come from the site layout; the atlas images are a graceful fallback while it loads.
  useEffect(() => {
    let cancelled = false
    setLayoutState(null)
    fetch(asset('v2/layout/' + pilotId + '.json'), { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return null
        const text = await response.text()
        try {
          return JSON.parse(text) as PilotLayout
        } catch {
          return null
        }
      })
      .then((layout) => {
        if (cancelled || !layout) return
        setLayoutState({ id: pilotId, layout })
      })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [pilotId])

  useEffect(() => { setPhotoIndex(0) }, [pilotId])

  useEffect(() => {
    const previous = document.title
    document.title = def.name + ' · 数游泰山'
    return () => { document.title = previous }
  }, [def.name])

  const layout = layoutState && layoutState.id === pilotId ? layoutState.layout : null
  const layoutReferences = (layout?.references ?? []).filter(
    (reference): reference is LayoutReference => Boolean(reference && typeof reference.file === 'string' && reference.file),
  )
  const fallbackReferences: LayoutReference[] = useMemo(
    () => (stop?.images ?? []).map((file, imageIndex) => ({
      file,
      caption: (stop?.name ?? def.name) + ' · 实景 ' + (imageIndex + 1),
    })),
    [stop, def.name],
  )
  const references = layoutReferences.length > 0 ? layoutReferences : fallbackReferences
  const activePhotoIndex = references.length > 0 ? Math.min(photoIndex, references.length - 1) : 0
  const activePhoto = references[activePhotoIndex] ?? null
  const linkedSources = prose.sources.filter((source) => Boolean(source.url))
  const altitude = stop?.altitude_m ?? landmark?.elevationM
  const altitudeText = typeof altitude === 'number' ? fmtFixed(altitude, 1) + ' m' : '—'

  const goStop = (id: string | undefined) => { if (id) navigate('/pilot/' + id) }
  const scrollToStory = () => { document.getElementById('pl-story')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
  const handleSelect = useCallback((id: string | null) => {
    if (id && id !== pilotId) navigate('/pilot/' + id)
  }, [pilotId])

  return (
    <main className="pl-page">
      <section className="pl-world" aria-label={def.name + ' 三维实景'} data-pilot-world={pilotId}>
        <div className="pl-world__stage">
          {data.world && data.terrain ? (
            <GrandWorld
              world={data.world}
              terrain={data.terrain}
              terrainCorners={data.terrainCorners}
              landmarks={data.landmarks}
              routeLine={data.routeLine}
              selectedId={pilotId}
              view={null}
              mood={mood}
              onSelect={handleSelect}
              attribution={false}
              className="pl-world__gw"
            />
          ) : (
            <div className="pl-world__placeholder" aria-hidden="true" />
          )}
        </div>
        <div className="pl-world__veil" aria-hidden="true" />

        <div className="pl-world__inner">
          <div className="pl-world__top">
            <nav className="pl-crumbs" aria-label="当前位置">
              <button type="button" onClick={() => navigate('/')}>泰山全景</button>
              <span aria-hidden="true">/</span>
              <button type="button" onClick={() => navigate('/atlas')}>景点志</button>
              <span aria-hidden="true">/</span>
              <span aria-current="page">{def.name}</span>
            </nav>
            <div className="pl-world__topside">
              <span className="pl-world__tag"><i aria-hidden="true" />同一座泰山 · 三维实景</span>
              <div className="pl-moods" role="group" aria-label="天光切换">
                {GRAND_MOODS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={'pl-mood' + (mood === item.id ? ' is-active' : '')}
                    onClick={() => setMood(item.id)}
                    aria-pressed={mood === item.id}
                    title={item.detail}
                  >
                    <span className="pl-mood__dot" aria-hidden="true" />{item.label}<small>{MOOD_TIME[item.id]}</small>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pl-world__row">
            <div className="pl-world__copy">
              <p className="eyebrow eyebrow--gold"><span className="eyebrow__line" />红门御道 · {def.chapter} · 第 {index + 1} / {PILOTS.length} 站</p>
              <h1>{def.name}<span>{def.en}</span></h1>
              <p className="pl-world__short">{stop?.short ?? def.blurb}</p>
              <div className="pl-world__meta">
                <span><Mountain size={14} /> 海拔 {stop?.altitude_m ?? '—'} m</span>
                <span>{stop?.type ?? def.type}</span>
                <span><Clock size={14} /> 建议停留 {stop?.duration_min ?? 15} 分钟</span>
              </div>
              <div className="pl-world__actions">
                <button type="button" className="btn btn--gold" onClick={scrollToStory}>读这一站的故事 <ArrowDown size={16} /></button>
                <button type="button" className="btn btn--ghost" onClick={() => navigate('/')}>展开全山 <ArrowUpRight size={15} /></button>
              </div>
            </div>

            <div className="pl-world__aside">
              <div className="pl-world__nav">
                <button type="button" className="pl-step" disabled={!prev} onClick={() => goStop(prev?.id)}>
                  <span className="pl-step__dir"><ChevronLeft size={14} /> 上一处</span>
                  <span className="pl-step__name">{prev ? prev.index + ' · ' + prev.name : '已到起点'}</span>
                </button>
                <button type="button" className="pl-step pl-step--next" disabled={!next} onClick={() => goStop(next?.id)}>
                  <span className="pl-step__dir">下一处 <ChevronRight size={14} /></span>
                  <span className="pl-step__name">{next ? next.index + ' · ' + next.name : '已到终点'}</span>
                </button>
              </div>
              <p className="pl-world__hint">拖动旋转 · 滚轮缩放 · 点击山间标记继续前行</p>
            </div>
          </div>
        </div>

        {data.loading && (
          <div className="pl-world__loading" role="status"><span className="pl-loading-dot" />正在展开同一座泰山…</div>
        )}
        {data.error && (
          <div className="pl-world__error" role="alert">
            <strong>泰山实景暂时没有展开</strong>
            <p>{data.error}</p>
            <button type="button" className="btn btn--ghost" onClick={data.reload}>重新展开</button>
          </div>
        )}
      </section>

      <section className="pl-story" id="pl-story" aria-labelledby="pl-story-title">
        <div className="pl-story__inner">
          <header className="pl-story__head">
            <p className="eyebrow eyebrow--dark"><span className="eyebrow__line" />STORY · 胜迹故事</p>
            <h2 id="pl-story-title">{prose.title}</h2>
          </header>
          <div className="pl-story__grid">
            <article className="pl-prose">
              {prose.paragraphs.map((paragraph, paragraphIndex) => (
                <p key={paragraphIndex} className="pl-prose__p">{paragraph}</p>
              ))}
              {prose.quote && <blockquote className="pl-quote">{prose.quote}</blockquote>}
              {prose.facts.length > 0 && (
                <ul className="pl-facts" aria-label="胜迹看点">
                  {prose.facts.map((fact, factIndex) => (
                    <li key={factIndex}>{fact}</li>
                  ))}
                </ul>
              )}
              {linkedSources.length > 0 && (
                <p className="pl-sources">
                  <span>来源</span>
                  {linkedSources.map((source, sourceIndex) => (
                    <span key={sourceIndex} className="pl-sources__item">
                      <a href={source.url} target="_blank" rel="noreferrer">
                        {source.title || source.url} <ArrowUpRight size={10} />
                      </a>
                    </span>
                  ))}
                </p>
              )}
            </article>

            <aside className="pl-visit" aria-label="到访小贴士">
              <p className="eyebrow eyebrow--gold">VISIT · 到访小贴士</p>
              <dl className="pl-visit__stats">
                <div><dt>海拔</dt><dd>{altitudeText}</dd></div>
                <div><dt>顺位</dt><dd>第 {index + 1} / {PILOTS.length} 站</dd></div>
                <div><dt>章节</dt><dd>{def.chapter || '—'}</dd></div>
                <div><dt>所在</dt><dd>红门御道</dd></div>
              </dl>
              <h3 className="pl-visit__title">到访提示</h3>
              {prose.visitingNotes.length > 0 ? (
                <ul className="pl-visit__notes">
                  {prose.visitingNotes.map((note, noteIndex) => (
                    <li key={noteIndex}>{note}</li>
                  ))}
                </ul>
              ) : (
                <p className="pl-visit__notes">山高路远，量力而行；开放时间、票务与索道运行以景区当日公告为准。</p>
              )}
              <p className="pl-visit__fine">本页三维实景与泰山全景同一世界，为艺术化呈现，供游览与文化了解，不作为导航或测绘依据。</p>
            </aside>
          </div>
        </div>
      </section>

      {references.length > 0 && activePhoto && (
        <section className="pl-photos" aria-label="实景照片">
          <div className="pl-photos__inner">
            <header className="pl-photos__head">
              <div>
                <p className="eyebrow eyebrow--gold"><span className="eyebrow__line" />PHOTOS · 实景对照</p>
                <h2>对照实景照片</h2>
              </div>
              <span className="pl-photos__count">{references.length} 张 · 点击缩略图切换</span>
            </header>
            <div className="pl-photos__body">
              <figure className="pl-photos__main">
                <img key={resolveAssetPath(activePhoto.file)} src={resolveAssetPath(activePhoto.file)} alt={activePhoto.caption ?? def.name + ' 实景照片'} />
                <figcaption>
                  <span className="pl-photos__num">{String(activePhotoIndex + 1).padStart(2, '0')} / {String(references.length).padStart(2, '0')}</span>
                  <p>{activePhoto.caption ?? def.name + ' 实景照片'}</p>
                  {activePhoto.sourceUrl && (
                    <a href={activePhoto.sourceUrl} target="_blank" rel="noreferrer">来源 <ArrowUpRight size={11} /></a>
                  )}
                </figcaption>
              </figure>
              <div className="pl-photos__list" role="tablist" aria-label="实景照片列表">
                {references.map((reference, itemIndex) => (
                  <button
                    key={reference.file + ':' + itemIndex}
                    type="button"
                    role="tab"
                    aria-selected={itemIndex === activePhotoIndex}
                    className={'pl-photos__thumb' + (itemIndex === activePhotoIndex ? ' is-active' : '')}
                    onClick={() => setPhotoIndex(itemIndex)}
                  >
                    <img src={resolveAssetPath(reference.file)} alt="" loading="lazy" />
                    <span>{reference.caption ?? '实景 ' + (itemIndex + 1)}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      <div className="pl-pager-wrap">
        <div className="pl-pager-wrap__inner">
          <nav className="pl-pager" aria-label="上一处 / 下一处胜迹">
            <button type="button" className="pl-pager__btn" disabled={!prev} onClick={() => goStop(prev?.id)}>
              <ChevronLeft size={15} /> {prev ? prev.index + ' ' + prev.name : '已到起点'}
            </button>
            <span className="pl-pager__pos">第 {index + 1} / {PILOTS.length} 站 · {def.chapter}</span>
            <button type="button" className="pl-pager__btn" disabled={!next} onClick={() => goStop(next?.id)}>
              {next ? next.index + ' ' + next.name : '已到终点'} <ChevronRight size={15} />
            </button>
          </nav>
        </div>
      </div>

      <section className="pl-cta" aria-label="继续游览泰山">
        <div className="pl-cta__inner">
          <div>
            <p className="eyebrow eyebrow--gold"><span className="eyebrow__line" />继续登山</p>
            <h2>在红门朝圣中，<em>走到{def.name}。</em></h2>
            <p>从岱庙的晨钟出发，沿红门御道走过四章二十六站。让镜头带你一步步走近，再把这座山看个仔细。</p>
          </div>
          <div className="pl-cta__actions">
            <button type="button" className="btn btn--gold" onClick={() => navigate('/tour?stop=' + pilotId)}>在红门朝圣中停靠 <ArrowRight size={16} /></button>
            <button type="button" className="btn btn--ghost" onClick={() => navigate('/')}>返回全山 <ArrowUpRight size={15} /></button>
            <button type="button" className="btn btn--ghost" onClick={() => navigate('/atlas?stop=' + pilotId)}>景点志 <ArrowUpRight size={15} /></button>
          </div>
        </div>
      </section>
    </main>
  )
}