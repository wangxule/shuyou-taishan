import { useEffect, useMemo } from 'react'
import { ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, Clock, Mountain } from 'lucide-react'
import { asset } from '../lib/asset'
import { media, stops as stopRecords } from '../lib/data'
import { navigate } from '../lib/hash'
import { PILOTS, pilotDef } from '../v2/pilots'
import { PilotPanel } from '../v2/PilotPanel'
import { useV2Data } from '../v2/useV2Data'
import type { LayoutReference } from '../v2/types'

interface PilotPageProps { pilotId: string }

/** `#/pilot/<id>` — a clean tourism detail page for one of the 26 Hongmen-route stops. */
export function PilotPage({ pilotId }: PilotPageProps) {
  const data = useV2Data()
  const def = pilotDef(pilotId)
  const stop = useMemo(() => stopRecords.find((item) => item.id === pilotId) ?? null, [pilotId])
  const image = useMemo(() => media.images.find((item) => item.stopId === pilotId) ?? null, [pilotId])
  const landmark = useMemo(() => data.landmarks.find((item) => item.id === pilotId) ?? null, [data.landmarks, pilotId])
  const content = data.pilotContent[pilotId] ?? null
  const index = PILOTS.findIndex((item) => item.id === pilotId)
  const prev = index > 0 ? PILOTS[index - 1] : null
  const next = index >= 0 && index < PILOTS.length - 1 ? PILOTS[index + 1] : null
  const fallbackReferences: LayoutReference[] = (stop?.images ?? []).map((file, imageIndex) => ({
    file,
    caption: (stop?.name ?? def.name) + ' · 实景参考 ' + (imageIndex + 1),
  }))

  useEffect(() => {
    const previous = document.title
    document.title = def.name + ' · 数游泰山'
    return () => { document.title = previous }
  }, [def.name])

  const goStop = (id: string | undefined) => { if (id) navigate('/pilot/' + id) }

  return (
    <main className="pl-page">
      <header className="pl-hero">
        {image && (
          <div className="pl-hero__bg" aria-hidden="true">
            <img src={asset(image.file)} alt="" />
          </div>
        )}
        <div className="pl-hero__veil" aria-hidden="true" />
        <div className="pl-hero__inner">
          <nav className="pl-crumbs" aria-label="当前位置">
            <button type="button" onClick={() => navigate('/')}>泰山全景</button>
            <span aria-hidden="true">/</span>
            <button type="button" onClick={() => navigate('/atlas')}>景点志</button>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{def.name}</span>
          </nav>
          <div className="pl-hero__row">
            <div className="pl-hero__copy">
              <p className="eyebrow eyebrow--gold"><span className="eyebrow__line" />红门御道 · {def.chapter} · 第 {index + 1} / {PILOTS.length} 站</p>
              <h1>{def.name}<span>{def.en}</span></h1>
              <p className="pl-hero__short">{stop?.short ?? def.blurb}</p>
              <div className="pl-hero__meta">
                <span><Mountain size={14} /> 海拔 {stop?.altitude_m ?? '—'} m</span>
                <span>{stop?.type ?? def.type}</span>
                <span><Clock size={14} /> 建议停留 {stop?.duration_min ?? 15} 分钟</span>
              </div>
            </div>
            <div className="pl-hero__nav">
              <button type="button" className="pl-hero__step" disabled={!prev} onClick={() => goStop(prev?.id)}>
                <span className="pl-hero__step-dir"><ChevronLeft size={14} /> 上一处</span>
                <span className="pl-hero__step-name">{prev ? prev.index + ' · ' + prev.name : '已到起点'}</span>
              </button>
              <button type="button" className="pl-hero__step pl-hero__step--next" disabled={!next} onClick={() => goStop(next?.id)}>
                <span className="pl-hero__step-dir">下一处 <ChevronRight size={14} /></span>
                <span className="pl-hero__step-name">{next ? next.index + ' · ' + next.name : '已到终点'}</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      <div className="pl-body">
        <div className="pl-body__inner">
          {data.error && <p className="pl-error" role="alert">部分图文暂未载入：{data.error}</p>}
          <PilotPanel
            pilot={def}
            landmark={landmark}
            content={content}
            fallbackReferences={fallbackReferences}
          />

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
