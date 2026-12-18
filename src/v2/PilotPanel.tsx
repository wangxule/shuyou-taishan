import { useEffect, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { asset } from '../lib/asset'
import { fmtBytes, fmtFixed, fmtInt, isNum, parsePilotProse, resolveAssetPath } from './data'
import { PilotPending } from './PilotPending'
import { PilotViewer, type PilotRuntimeStats } from './PilotViewer'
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

function dimValue(value: number | undefined): string {
  if (!isNum(value)) return '—'
  return value.toLocaleString('en-US', { maximumFractionDigits: 1 })
}

function ReferenceCompare({ references, name }: { references: LayoutReference[]; name: string }) {
  const [active, setActive] = useState(0)
  if (references.length === 0) {
    return (
      <section className="v2-refs v2-refs--empty" aria-label="参考图对照">
        <p className="eyebrow">REFERENCE · 参考对照</p>
        <p className="v2-refs__placeholder">暂无参考图。</p>
      </section>
    )
  }
  const index = Math.min(active, references.length - 1)
  const current = references[index]
  const src = resolveAssetPath(current.file)
  return (
    <section className="v2-refs" aria-label="参考图对照">
      <header className="v2-refs__head">
        <div>
          <p className="eyebrow">REFERENCE · 参考对照</p>
          <h4>对照参考图</h4>
        </div>
        <span className="v2-refs__count">{references.length} 张 · 点击缩略图切换</span>
      </header>
      <div className="v2-refs__body">
        <figure className="v2-refs__main">
          <img key={src} src={src} alt={current.caption ?? name + ' 参考图'} />
          <figcaption>
            <span className="v2-refs__num">
              {String(index + 1).padStart(2, '0')} / {String(references.length).padStart(2, '0')}
            </span>
            <p>{current.caption ?? name + ' 参考图'}</p>
            {current.sourceUrl && (
              <a href={current.sourceUrl} target="_blank" rel="noreferrer">
                来源 <ArrowUpRight size={11} />
              </a>
            )}
          </figcaption>
        </figure>
        <div className="v2-refs__list" role="tablist" aria-label="参考图列表">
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
              <span>{reference.caption ?? '参考 ' + (itemIndex + 1)}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

/** One featured 1:1 model: fetch its layout, show the stage, prose, data card and reference compare. */
export function PilotPanel({ pilot, landmark, content, fallbackReferences = [], onLayoutResolved }: PilotPanelProps) {
  const [nonce, setNonce] = useState(0)
  const [state, setState] = useState<LayoutState>({ status: 'loading', layout: null })
  const [runtimeStats, setRuntimeStats] = useState<PilotRuntimeStats | null>(null)
  const layoutPath = 'v2/layout/' + pilot.id + '.json'
  const glbPath = PILOT_MODEL_IDS.includes(pilot.id) ? 'v2/models/pilots/' + pilot.id + '.glb' : 'v2/models/landmarks/' + pilot.id + '.glb'

  useEffect(() => {
    let cancelled = false
    setState({ status: 'loading', layout: null })
    setRuntimeStats(null)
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
  const dims = layout?.dimensionsM
  const stats = layout?.stats
  const cleanNote = (text: string): string => text.replace(/[A-Za-z0-9_./*<>-]*\/v2\/[A-Za-z0-9_./*<>-]*/g, '模型档案')
  const notes = (layout?.notes ?? []).filter((note) => typeof note === 'string' && note.trim()).map(cleanNote)
  const linkedSources = prose.sources.filter((source) => Boolean(source.url))
  const retry = () => {
    setNonce((value) => value + 1)
    setRuntimeStats(null)
  }

  return (
    <div className="v2-pilot">
      <header className="v2-pilothead">
        <div className="v2-pilothead__main">
          <p className="eyebrow eyebrow--gold">全山25景 · {pilot.index} · {pilot.chapter}{pilot.id === 'daimiao' ? ' · 起点' : ''}</p>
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
              <div><dt>坐标</dt><dd>{landmark.lat.toFixed(5)}°N · {landmark.lon.toFixed(5)}°E</dd></div>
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
          onRuntimeStats={setRuntimeStats}
        />
      ) : state.status === 'loading' ? (
        <div className="v2-pview v2-pview--skeleton" role="status">
          <span className="v2-pview__spinner" aria-hidden="true" />
          <p className="eyebrow eyebrow--gold">全山25景 · {pilot.index}</p>
          <h3>读取 layout…</h3>
          <p className="v2-pview__progress-text">正在读取 1:1 模型与机位…</p>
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
            detail={'layout 读取失败：' + state.error}
            onRetry={retry}
          />
        </div>
      )}

      <div className="v2-detail">
        <article className="v2-prose">
          <p className="eyebrow">NOTES · 胜迹释义</p>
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
          {prose.visitingNotes.length > 0 && (
            <div className="v2-notes">
              <h5>参观提示</h5>
              <ul>
                {prose.visitingNotes.map((note, noteIndex) => (
                  <li key={noteIndex}>{note}</li>
                ))}
              </ul>
            </div>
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
            <p className="v2-prose__pending">文案生成中：以上为当前简述，完整内容写入后会自动替换。</p>
          )}
        </article>

        <aside className="v2-specs" aria-label="胜迹数据卡">
          <p className="eyebrow eyebrow--gold">DATA CARD · 尺度与数据</p>
          {layout ? (
            <>
              {dims && (
                <div className="v2-dims">
                  <div><span>东西 X</span><strong>{dimValue(dims.x)}<small> m</small></strong></div>
                  <div><span>高程 Y</span><strong>{dimValue(dims.y)}<small> m</small></strong></div>
                  <div><span>南北 Z</span><strong>{dimValue(dims.z)}<small> m</small></strong></div>
                </div>
              )}
              <dl className="v2-statgrid">
                <div><dt>三角面</dt><dd>{fmtInt(stats?.triangles)}</dd></div>
                <div><dt>顶点</dt><dd>{fmtInt(stats?.vertices)}</dd></div>
                <div><dt>对象</dt><dd>{fmtInt(stats?.objects)}</dd></div>
                <div><dt>材质</dt><dd>{fmtInt(stats?.materials)}</dd></div>
                <div><dt>文件</dt><dd>{fmtBytes(stats?.bytes)}</dd></div>
                <div><dt>单位</dt><dd>{layout.units ?? 'm'}</dd></div>
              </dl>
              {runtimeStats && (
                <p className="v2-specs__runtime">
                  <span>GLB 载入实测</span>
                  {fmtInt(runtimeStats.triangles)} 三角面 · {runtimeStats.meshes} 网格 · {runtimeStats.materials} 材质 · 参考网格 {runtimeStats.gridStepM} m
                </p>
              )}
              {layout.originNote && <p className="v2-specs__note">{layout.originNote}</p>}
              {notes.length > 0 && (
                <ul className="v2-specs__notes">
                  {notes.map((note, noteIndex) => <li key={noteIndex}>{note}</li>)}
                </ul>
              )}
              {(layout.sourceProject || layout.bbox) && (
                <details className="v2-specs__more">
                  <summary>bbox 与来源</summary>
                  {layout.bbox && (
                    <p>
                      min [{layout.bbox.min.map((value) => fmtFixed(value, 1)).join(', ')}] · max [{layout.bbox.max.map((value) => fmtFixed(value, 1)).join(', ')}]
                    </p>
                  )}
                  {layout.sourceProject && <p>sourceProject: <code>{layout.sourceProject}</code></p>}
                </details>
              )}
            </>
          ) : (
            <p className="v2-specs__pending">模型与机位就位后，这里显示 dimensionsM、三角面与文件统计。</p>
          )}
        </aside>
      </div>

      {references.length > 0 && <ReferenceCompare references={references} name={pilot.name} />}
    </div>
  )
}
