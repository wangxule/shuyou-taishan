import { useEffect, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { asset } from '../lib/asset'
import { fmtFixed, parsePilotProse, resolveAssetPath } from './data'
import { PilotPending } from './PilotPending'
import { PilotViewer } from './PilotViewer'
import { PILOT_MODEL_IDS, type PilotDef } from './pilots'
import type { Landmark, LayoutReference, PilotContentRecord, PilotLayout } from './types'

interface PilotPanelProps {
  pilot: PilotDef
  landmark: Landmark | null
  content: PilotContentRecord | null
  /** Fallback photos from data/stops.json when a layout has no references yet. */
  fallbackReferences?: LayoutReference[]
  onLayoutResolved?: (id: string, ready: boolean) => void
}

type LayoutState =
  | { status: 'loading'; layout: null }
  | { status: 'ready'; layout: PilotLayout }
  | { status: 'missing'; layout: null }
  | { status: 'error'; layout: null; error: string }

const noop = () => undefined

function ReferenceCompare({ references, name }: { references: LayoutReference[]; name: string }) {
  const [active, setActive] = useState(0)
  if (references.length === 0) {
    return (
      <section className="v2-refs v2-refs--empty" aria-label="实景照片">
        <p className="eyebrow">PHOTOS · 实景对照</p>
        <p className="v2-refs__placeholder">暂无实景照片。</p>
      </section>
    )
  }
  const index = Math.min(active, references.length - 1)
  const current = references[index]
  const src = resolveAssetPath(current.file)
  return (
    <section className="v2-refs" aria-label="实景照片">
      <header className="v2-refs__head">
        <div>
          <p className="eyebrow">PHOTOS · 实景对照</p>
          <h4>对照实景照片</h4>
        </div>
        <span className="v2-refs__count">{references.length} 张 · 点击缩略图切换</span>
      </header>
      <div className="v2-refs__body">
        <figure className="v2-refs__main">
          <img key={src} src={src} alt={current.caption ?? name + ' 实景照片'} />
          <figcaption>
            <span className="v2-refs__num">
              {String(index + 1).padStart(2, '0')} / {String(references.length).padStart(2, '0')}
            </span>
            <p>{current.caption ?? name + ' 实景照片'}</p>
            {current.sourceUrl && (
              <a href={current.sourceUrl} target="_blank" rel="noreferrer">
                来源 <ArrowUpRight size={11} />
              </a>
            )}
          </figcaption>
        </figure>
        <div className="v2-refs__list" role="tablist" aria-label="实景照片列表">
          {references.map((reference, itemIndex) => (
            <button
              key={reference.file + ':' + itemIndex}
              type="button"
              role="tab"
              aria-selected={itemIndex === index}
              className={'v2-refs__thumb' + (itemIndex === index ? ' is-active' : '')}
              onClick={() => setActive(itemIndex)}
            >
              <img src={resolveAssetPath(reference.file)} alt="" loading="lazy" />
              <span>{reference.caption ?? '实景 ' + (itemIndex + 1)}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

/** One stop's tourism page: 3D scene, story, visiting notes and real-world photos. */
export function PilotPanel({ pilot, landmark, content, fallbackReferences = [], onLayoutResolved }: PilotPanelProps) {
  const [nonce, setNonce] = useState(0)
  const [state, setState] = useState<LayoutState>({ status: 'loading', layout: null })
  const layoutPath = 'v2/layout/' + pilot.id + '.json'
  const glbPath = PILOT_MODEL_IDS.includes(pilot.id) ? 'v2/models/pilots/' + pilot.id + '.glb' : 'v2/models/landmarks/' + pilot.id + '.glb'

  useEffect(() => {
    let cancelled = false
    setState({ status: 'loading', layout: null })
    fetch(asset(layoutPath), { cache: 'no-store' })
      .then(async (response) => {
        if (response.status === 404) return null
        if (!response.ok) throw new Error('HTTP ' + response.status)
        const text = await response.text()
        try {
          return JSON.parse(text) as PilotLayout
        } catch {
          // Vite's SPA fallback serves index.html for a missing layout URL; treat that as not generated yet.
          return null
        }
      })
      .then((layout) => {
        if (cancelled) return
        if (layout) {
          setState({ status: 'ready', layout })
          onLayoutResolved?.(pilot.id, true)
        } else {
          setState({ status: 'missing', layout: null })
          onLayoutResolved?.(pilot.id, false)
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setState({ status: 'error', layout: null, error: error instanceof Error ? error.message : String(error) })
      })
    return () => {
      cancelled = true
    }
  }, [layoutPath, nonce])

  const prose = parsePilotProse(content, pilot.name, [pilot.blurb])
  const layout = state.status === 'ready' ? state.layout : null
  const layoutReferences = (layout?.references ?? []).filter(
    (reference): reference is LayoutReference => Boolean(reference && typeof reference.file === 'string' && reference.file),
  )
  const references = layoutReferences.length > 0 ? layoutReferences : fallbackReferences
  const linkedSources = prose.sources.filter((source) => Boolean(source.url))
  const retry = () => setNonce((value) => value + 1)

  return (
    <div className="v2-pilot">
      <header className="v2-pilothead">
        <div className="v2-pilothead__main">
          <p className="eyebrow eyebrow--gold">泰山胜迹 · 第 {pilot.index} 站 · {pilot.chapter}{pilot.id === 'daimiao' ? ' · 起点' : ''}</p>
          <h3>
            {pilot.name}
            <span>{pilot.en}</span>
          </h3>
          <p className="v2-pilothead__scope">{pilot.scope}</p>
        </div>
        <dl className="v2-pilothead__meta">
          {landmark && (
            <>
              <div><dt>海拔</dt><dd>{fmtFixed(landmark.elevationM, 1)} m</dd></div>
              <div><dt>所在</dt><dd>{pilot.chapter}</dd></div>
              <div><dt>顺位</dt><dd>第 {landmark.order} / 26 站</dd></div>
            </>
          )}
        </dl>
      </header>

      {state.status === 'ready' ? (
        <PilotViewer
          key={pilot.id + ':' + nonce}
          pilotId={pilot.id}
          layout={state.layout}
          def={pilot}
          onRuntimeStats={noop}
        />
      ) : state.status === 'loading' ? (
        <div className="v2-pview v2-pview--skeleton" role="status">
          <span className="v2-pview__spinner" aria-hidden="true" />
          <p className="eyebrow eyebrow--gold">泰山胜迹 · {pilot.index}</p>
          <h3>正在打开 {pilot.name} 的三维实景…</h3>
          <p className="v2-pview__progress-text">请稍候，画面马上为您呈现。</p>
        </div>
      ) : state.status === 'missing' ? (
        <div className="v2-pview v2-pview--pending">
          <PilotPending
            def={pilot}
            expectedGlb={glbPath}
            expectedLayout={layoutPath}
            onRetry={retry}
          />
        </div>
      ) : (
        <div className="v2-pview v2-pview--pending">
          <PilotPending
            def={pilot}
            expectedGlb={glbPath}
            expectedLayout={layoutPath}
            detail={'三维实景暂时没有打开：' + state.error}
            onRetry={retry}
          />
        </div>
      )}

      <div className="v2-detail">
        <article className="v2-prose">
          <p className="eyebrow">STORY · 胜迹故事</p>
          <h4>{prose.title}</h4>
          {prose.paragraphs.map((paragraph, paragraphIndex) => (
            <p key={paragraphIndex} className="v2-prose__p">{paragraph}</p>
          ))}
          {prose.quote && <blockquote className="v2-quote">{prose.quote}</blockquote>}
          {prose.facts.length > 0 && (
            <ul className="v2-facts">
              {prose.facts.map((fact, factIndex) => (
                <li key={factIndex}>{fact}</li>
              ))}
            </ul>
          )}
          {linkedSources.length > 0 && (
            <p className="v2-sources">
              <span>来源</span>
              {linkedSources.map((source, sourceIndex) =>
                source.url ? (
                  <a key={sourceIndex} href={source.url} target="_blank" rel="noreferrer">
                    {source.title || source.url} <ArrowUpRight size={10} />
                  </a>
                ) : (
                  <em key={sourceIndex}>{source.title}</em>
                ),
              )}
            </p>
          )}
          {!content && (
            <p className="v2-prose__pending">更多介绍正在整理，先读这段简述。</p>
          )}
        </article>

        <aside className="v2-specs" aria-label="到访小贴士">
          <p className="eyebrow eyebrow--gold">VISIT · 到访小贴士</p>
          <dl className="v2-statgrid">
            <div><dt>海拔</dt><dd>{landmark ? fmtFixed(landmark.elevationM, 1) + ' m' : '—'}</dd></div>
            <div><dt>顺位</dt><dd>{landmark ? '第 ' + landmark.order + ' / 26 站' : '—'}</dd></div>
            <div><dt>章节</dt><dd>{pilot.chapter || '—'}</dd></div>
            <div><dt>所在</dt><dd>红门御道</dd></div>
          </dl>
          {prose.visitingNotes.length > 0 ? (
            <>
              <p className="v2-specs__note"><strong>参观提示</strong></p>
              <ul className="v2-specs__notes">
                {prose.visitingNotes.map((note, noteIndex) => (
                  <li key={noteIndex}>{note}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="v2-specs__note">山高路远，量力而行；开放时间、票务与索道运行以景区当日公告为准。</p>
          )}
          <p className="v2-specs__note">本页三维实景为艺术化呈现，供游览与文化了解，不作为导航或测绘依据。</p>
        </aside>
      </div>

      {references.length > 0 && <ReferenceCompare references={references} name={pilot.name} />}
    </div>
  )
}
