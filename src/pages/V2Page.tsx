import { useCallback, useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { ArrowDown, ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, ExternalLink, RefreshCw, Sparkles } from 'lucide-react'
import { SOURCE_LINKS } from '../lib/constants'
import { stops as legacyStops } from '../lib/data'
import { navigate } from '../lib/hash'
import { PilotPanel } from '../v2/PilotPanel'
import { TerrainWorld } from '../v2/TerrainWorld'
import { deriveWorldStats, fmtFixed, fmtInt, fmtKm } from '../v2/data'
import { CHAPTERS, PILOTS, isPilotId, pilotDef } from '../v2/pilots'
import { useStopAvailability } from '../v2/useStopAvailability'
import { useV2Data } from '../v2/useV2Data'
import type { LayoutReference, PilotContentRecord, PilotId } from '../v2/types'
import type { Stop } from '../types'

interface V2PageProps {
  initialPilot?: string | null
}

function scrollToSection(id: string): void {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

/** Content fallback for stops without a dedicated pilot-landmarks entry. */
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

/** `#/` — the main 1:1 Mount Tai world, all 26 Hongmen-route stops, route summary and data notes. */
export function V2Page({ initialPilot }: V2PageProps) {
  const data = useV2Data()
  const [pilot, setPilot] = useState<PilotId>(() => (isPilotId(initialPilot) ? initialPilot : 'daimiao'))
  const {
    ready: layoutReady,
    checked: availabilityChecked,
    probing: availabilityProbing,
    refresh: refreshAvailability,
    mark: markLayout,
  } = useStopAvailability()

  useEffect(() => {
    if (!isPilotId(initialPilot)) return
    setPilot(initialPilot)
    // Deep links (#/pilot/<id>, #/v2?pilot=<id>) land directly on that stop's viewer.
    const timer = window.setTimeout(() => scrollToSection('v2-pilot-panel'), 350)
    return () => window.clearTimeout(timer)
  }, [initialPilot])

  const selectPilot = useCallback((id: PilotId, scrollTo?: string) => {
    setPilot(id)
    const nextHash = '#/pilot/' + id
    if (window.location.hash !== nextHash) window.history.replaceState(null, '', nextHash)
    if (scrollTo) {
      window.requestAnimationFrame(() => document.getElementById(scrollTo)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
  }, [])

  const openPilotFromWorld = useCallback((id: PilotId) => selectPilot(id, 'v2-pilot-panel'), [selectPilot])

  const stats = useMemo(() => {
    if (!data.world) return null
    try {
      return deriveWorldStats(data.world, data.terrain, data.landmarks, data.routeLine)
    } catch {
      return null
    }
  }, [data.world, data.terrain, data.landmarks, data.routeLine])

  const route = data.routes.route
  const routeLine = data.routeLine
  const currentDef = pilotDef(pilot)
  const currentLandmark = data.landmarks.find((landmark) => landmark.id === pilot) ?? null
  const currentIndex = PILOTS.findIndex((item) => item.id === pilot)
  const prevStop = currentIndex > 0 ? PILOTS[currentIndex - 1] : null
  const nextStop = currentIndex >= 0 && currentIndex < PILOTS.length - 1 ? PILOTS[currentIndex + 1] : null
  const legacyStop = legacyStops.find((stop) => stop.id === pilot) ?? null
  const overrideContent = data.pilotContent[pilot] ?? null
  const currentContent: PilotContentRecord | null = overrideContent
    ? {
        ...overrideContent,
        quote:
          typeof overrideContent.quote === 'string' && overrideContent.quote
            ? overrideContent.quote
            : legacyStop?.quote ?? undefined,
      }
    : fallbackContentFor(legacyStop)
  const fallbackReferences: LayoutReference[] = (legacyStop?.images ?? []).map((file, imageIndex) => ({
    file,
    caption: (legacyStop?.name ?? currentDef.name) + ' · 实景参考 ' + (imageIndex + 1),
  }))
  const readyCount = PILOTS.reduce((count, item) => count + (layoutReady[item.id] ? 1 : 0), 0)
  const pendingCount = PILOTS.length - readyCount
  const hasCenterline = routeLine?.kind === 'centerline'
  const routeKm = routeLine ? (routeLine.reportedLengthM ?? routeLine.lengthM) / 1000 : null
  const officialRouteKm = route?.lengthM ? route.lengthM / 1000 : 9.5
  const routeSteps = route?.steps ?? 7863
  const routeSections = (routeLine?.sections ?? []).filter((section) => section.name)

  const onStopKey = (event: ReactKeyboardEvent<HTMLButtonElement>, id: string) => {
    const index = PILOTS.findIndex((item) => item.id === id)
    if (index < 0) return
    let nextIndex: number | null = null
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') nextIndex = (index + 1) % PILOTS.length
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') nextIndex = (index - 1 + PILOTS.length) % PILOTS.length
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = PILOTS.length - 1
    if (nextIndex === null) return
    event.preventDefault()
    const next = PILOTS[nextIndex]
    selectPilot(next.id)
    window.requestAnimationFrame(() => document.getElementById('v2-tab-' + next.id)?.focus())
  }

  return (
    <main className="v2-page">
      <header className="v2-hero">
        <div className="v2-hero__grid" aria-hidden="true" />
        <div className="v2-hero__inner">
          <div className="v2-hero__copy">
            <p className="eyebrow eyebrow--gold">
              <span className="eyebrow__line" />SHUYOU TAISHAN · ONE METRE, ONE MOUNTAIN
            </p>
            <h1>
              按米，
              <br />
              <em>重写泰山。</em>
            </h1>
            <p className="v2-hero__lede">
              数游泰山把整座山交给米制：UTM 50N 逐点投影、真实高程、不做垂直夸张。岱庙与红门御道 25 站——全山25景，与一座按米计的山体，落在同一张坐标网里。
            </p>
            <div className="v2-hero__actions">
              <button type="button" className="btn btn--gold" onClick={() => scrollToSection('v2-world')}>
                检视 1:1 世界 <ArrowDown size={15} />
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => scrollToSection('v2-pilots')}>
                看全山25景
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => navigate('/atlas')}>
                读 26 站景点志 <ArrowUpRight size={14} />
              </button>
            </div>
            <p className="v2-hero__notice">
              <Sparkles size={13} /> 全山25景 · 25 站红门御道 + 起点岱庙 · 从山麓到岱顶
            </p>
          </div>
          <aside className="v2-hero__datum" aria-label="世界基准">
            <p className="v2-hero__datum-title">
              世界基准 <span>DATUM</span>
            </p>
            <dl>
              <div><dt>投影</dt><dd>EPSG:32650 · UTM 50N</dd></div>
              <div><dt>世界原点</dt><dd>岱庙中轴 · 海拔 154 m</dd></div>
              <div><dt>尺度</dt><dd>1 单位 = 1 m</dd></div>
              <div><dt>垂直夸张</dt><dd>1.00× <span className="v2-hero__ok">未夸张</span></dd></div>
              <div><dt>地形范围</dt><dd>{stats ? fmtFixed(stats.spanX / 1000) + ' × ' + fmtFixed(stats.spanZ / 1000) + ' km' : '…'}</dd></div>
              <div><dt>玉皇顶</dt><dd>{stats ? fmtFixed(stats.summitElevM, 1) + ' m（控制点）' : '…'}</dd></div>
            </dl>
          </aside>
        </div>
        <span className="v2-hero__seal" aria-hidden="true">1:1</span>
      </header>

      <section id="v2-world" className="v2-section v2-worldsec" aria-labelledby="v2-world-title">
        <div className="v2-section__inner">
          <div className="v2-sechead">
            <div>
              <p className="eyebrow"><span className="eyebrow__line" />01 · THE WORLD IN METRES</p>
              <h2 id="v2-world-title">一座按米计的山</h2>
            </div>
            <p className="v2-sechead__lede">
              由 512 × 512 DEM 逐点 UTM 投影生成的 1:1 山体：东西约 23.7 km、南北约 23.6 km，海拔 118–1521 m。高程不做任何倍数拉伸，玉皇顶 1532.7 m 为官方控制点。
            </p>
          </div>

          {data.loading ? (
            <div className="v2-world v2-world--loading" role="status">
              <span className="v2-pview__spinner" aria-hidden="true" />
              <p className="eyebrow eyebrow--gold">LOADING 1:1 WORLD</p>
              <h3>正在装载 512² DEM 与 UTM 站点…</h3>
            </div>
          ) : data.error ? (
            <div className="v2-error" role="alert">
              <strong>泰山世界数据未能载入</strong>
              <p>{data.error}</p>
              <button type="button" className="btn btn--ghost" onClick={data.reload}>重新载入</button>
            </div>
          ) : data.world && data.terrain && stats ? (
            <>
              <TerrainWorld
                world={data.world}
                terrain={data.terrain}
                landmarks={data.landmarks}
                routeLine={data.routeLine}
                terrainCorners={data.terrainCorners}
                stats={stats}
                onOpenPilot={openPilotFromWorld}
              />
              <div className="v2-statband">
                <div>
                  <span>地形范围 · UTM 四角</span>
                  <strong>{fmtFixed(stats.spanX / 1000)} × {fmtFixed(stats.spanZ / 1000)}<small> km</small></strong>
                  <em>东西 × 南北，逐点投影到局部米</em>
                </div>
                <div>
                  <span>高程</span>
                  <strong>{fmtInt(stats.demMin)}–{fmtInt(stats.demMax)}<small> m</small></strong>
                  <em>DEM 峰值 · 玉皇顶控制点 1532.7 m</em>
                </div>
                <div>
                  <span>站点对齐</span>
                  <strong>≤ {fmtFixed(stats.alignMaxErrM ?? 0, 2)}<small> m</small></strong>
                  <em>UTM 反算 vs landmarks.seed.json local</em>
                </div>
                <div>
                  <span>红门中心线</span>
                  <strong>{routeKm !== null ? routeKm.toFixed(2) : '—'}<small> km</small></strong>
                  <em>
                    {hasCenterline
                      ? '中心线 ' + routeLine?.pointCount + ' 点 · 含经石峪支线；主线 ' + (routeLine?.withoutBranchLengthM ? (routeLine.withoutBranchLengthM / 1000).toFixed(2) + ' km（' + (routeLine.withoutBranchDeltaPct ?? 0).toFixed(1) + '%）' : '—') + ' ≈ 官方 ' + officialRouteKm.toFixed(1) + ' km'
                      : routeLine
                        ? '站点弦线（中心线待接入）· ' + routeLine.pointCount + ' 站'
                        : '等待路线数据'}
                  </em>
                </div>
              </div>
              <p className="v2-footnote">
                地形网格 {fmtInt(stats.vertexCount)} 顶点 / {fmtInt(stats.triangleCount)} 三角面 · DEM 格距约 {fmtFixed(stats.cellM, 1)} m · 垂直方向 = 海拔差（1:1）。{hasCenterline ? '路线为红门御道连续中心线（OSM 走线量测）。' : '路线暂为 26 站弦线 fallback，不代表实际步道。'}
                {data.terrainCorners ? ' 地形网格按四角双线性展开，逐点落在同一套 UTM 坐标里。' : ''}
              </p>
            </>
          ) : (
            <div className="v2-error" role="alert">
              <strong>地形数据未能载入</strong>
              <p>{data.terrainError ?? '未能读取 heightmap.bin 或 world.json；请运行 node scripts/sync-public.mjs 后重试。'}</p>
              <button type="button" className="btn btn--ghost" onClick={data.reload}>重新载入</button>
            </div>
          )}
        </div>
      </section>

      <section id="v2-pilots" className="v2-section v2-pilotsec" aria-labelledby="v2-pilots-title">
        <div className="v2-section__inner">
          <div className="v2-sechead">
            <div>
              <p className="eyebrow"><span className="eyebrow__line" />02 · THE 25 STOPS IN 1:1</p>
              <h2 id="v2-pilots-title">全山25景，从岱庙出发</h2>
            </div>
            <p className="v2-sechead__lede">
              按 26 站顺序与四章编排：山麓 → 红门幽境 → 中天云梯 → 岱顶天街。点选任意站点，即载入它的 1:1 精雕、机位与参考对照；尚未落盘的站点会显示「精雕中」。
            </p>
          </div>

          <div className="v2-gate" id="v2-gate">
            <div className="v2-gate__flag">
              <Sparkles size={16} />
              <span>全山25景</span>
            </div>
            <div className="v2-gate__text">
              <h3>25 站红门御道，加上起点岱庙，一站不落。</h3>
              <p>
                从岱庙中轴到日观峰·拱北石：四章二十六站，一站一景，全部接入同一张 1:1 坐标网。选一站即可旋转、缩放、切机位、对照参考图；模型仍在落盘的站点显示「精雕中」，随时可以刷新上线状态。
              </p>
            </div>
            <div className="v2-gate__links">
              <button type="button" onClick={() => navigate('/atlas')}>26 站景点志 <ArrowUpRight size={13} /></button>
              <button type="button" onClick={() => navigate('/media')}>影像志 <ArrowUpRight size={13} /></button>
              <button type="button" onClick={() => navigate('/route')}>红门御道长卷 <ArrowUpRight size={13} /></button>
            </div>
          </div>

          <div className="v2-index" aria-label="全山25景章节索引">
            <div className="v2-index__head">
              <p className="eyebrow"><span className="eyebrow__line" />STOP INDEX · 四章二十六站</p>
              <div className="v2-index__status">
                {availabilityChecked ? (
                  <>
                    <span className="v2-index__count"><i className="v2-dot v2-dot--ready" /> 已上线 {readyCount} / {PILOTS.length}</span>
                    {pendingCount > 0 && <span className="v2-index__count"><i className="v2-dot v2-dot--pending" /> 精雕中 {pendingCount}</span>}
                  </>
                ) : (
                  <span className="v2-index__count">检测上线状态…</span>
                )}
                <button type="button" className="v2-index__refresh" onClick={refreshAvailability} disabled={availabilityProbing}>
                  <RefreshCw size={12} className={availabilityProbing ? 'is-spinning' : ''} /> {availabilityChecked ? '刷新上线状态' : '检测中…'}
                </button>
              </div>
            </div>
            <div className="v2-index__chapters" role="tablist" aria-label="全山25景">
              {CHAPTERS.map((chapter) => {
                const chapterReady = chapter.stops.filter((item) => layoutReady[item.id]).length
                return (
                  <section key={chapter.name} className="v2-chapter" role="presentation">
                    <header className="v2-chapter__head">
                      <span className="v2-chapter__no">{chapter.index}</span>
                      <h3>{chapter.name}</h3>
                      <span className="v2-chapter__meta">{chapter.stops.length} 站 · {chapterReady} 已上线</span>
                    </header>
                    <div className="v2-chapter__stops">
                      {chapter.stops.map((item) => {
                        const isReady = layoutReady[item.id] === true
                        const isActive = pilot === item.id
                        return (
                          <button
                            key={item.id}
                            id={'v2-tab-' + item.id}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            aria-controls="v2-pilot-panel"
                            tabIndex={isActive ? 0 : -1}
                            className={'v2-stop' + (isActive ? ' is-active' : '') + (isReady ? ' is-ready' : ' is-pending')}
                            onClick={() => selectPilot(item.id, 'v2-pilot-panel')}
                            onKeyDown={(event) => onStopKey(event, item.id)}
                            title={item.name + ' · ' + (isReady ? '精雕已上线' : '精雕中')}
                          >
                            <span className="v2-stop__order">{item.index}</span>
                            <span className="v2-stop__name">{item.name}</span>
                            {item.id === 'daimiao' && <span className="v2-stop__tag">起点</span>}
                            <span className="v2-stop__dot" aria-hidden="true" />
                          </button>
                        )
                      })}
                    </div>
                  </section>
                )
              })}
            </div>
          </div>

          <div
            id="v2-pilot-panel"
            className="v2-tabpanel"
            role="tabpanel"
            aria-labelledby={'v2-tab-' + pilot}
            key={pilot}
          >
            <nav className="v2-stopnav" aria-label="上一景 / 下一景">
              <button type="button" className="v2-stopnav__btn" disabled={!prevStop} onClick={() => prevStop && selectPilot(prevStop.id, 'v2-pilot-panel')}>
                <ChevronLeft size={14} /> {prevStop ? prevStop.index + ' ' + prevStop.name : '已到起点'}
              </button>
              <span className="v2-stopnav__pos">第 {currentIndex + 1} / {PILOTS.length} 站 · {currentDef.chapter}{pilot === 'daimiao' ? ' · 起点' : ''}</span>
              <button type="button" className="v2-stopnav__btn" disabled={!nextStop} onClick={() => nextStop && selectPilot(nextStop.id, 'v2-pilot-panel')}>
                {nextStop ? nextStop.index + ' ' + nextStop.name : '已到终点'} <ChevronRight size={14} />
              </button>
            </nav>
            <PilotPanel
              pilot={currentDef}
              landmark={currentLandmark}
              content={currentContent}
              fallbackReferences={fallbackReferences}
              onLayoutResolved={markLayout}
            />
          </div>
        </div>
      </section>

      <section id="v2-route" className="v2-section v2-routesec" aria-labelledby="v2-route-title">
        <div className="v2-section__inner">
          <div className="v2-sechead">
            <div>
              <p className="eyebrow"><span className="eyebrow__line" />03 · HONGMEN TRAIL</p>
              <h2 id="v2-route-title">红门御道，九点五公里</h2>
            </div>
            <p className="v2-sechead__lede">
              {data.routes.hasFile ? '路线摘要取自线路目录数据；' : '路线摘要取自基础路线数据；'}
              里程、台阶与开放口径以 2026-04-29 官方快照为准，出行以景区当日公告为准。
            </p>
          </div>

          <div className="v2-route">
            <div className="v2-route__copy">
              <p className="v2-route__name">{route?.name ?? '红门游客中心（徒步）'}</p>
              <p className="v2-route__lead">
                {route?.summary ?? '泰山人文景观最集中的经典御道：岱庙→红门→中天门→十八盘→南天门→岱顶，约 9.5 km、7863 级台阶。'}
              </p>
              {route?.description && <p className="v2-route__desc">{route.description}</p>}
              {route?.highlights && route.highlights.length > 0 && (
                <ul className="v2-route__tags">
                  {route.highlights.slice(0, 7).map((highlight) => (
                    <li key={highlight}>{highlight}</li>
                  ))}
                </ul>
              )}
              {route?.caveats && route.caveats.length > 0 && (
                <ul className="v2-route__caveats">
                  {route.caveats.slice(0, 3).map((caveat) => (
                    <li key={caveat}>{caveat}</li>
                  ))}
                </ul>
              )}
              {routeSections.length > 0 && (
                <p className="v2-route__sections">
                  <span>中心线分段</span>
                  {routeSections.map((section) => (
                    <em key={section.id ?? section.name}>
                      {section.name}
                      {section.lengthM ? ' · ' + fmtKm(section.lengthM) : ''}
                    </em>
                  ))}
                </p>
              )}
            </div>
            <aside className="v2-route__side">
              <dl className="v2-route__stats">
                <div><dt>官方里程</dt><dd>{fmtFixed(officialRouteKm, 1)}<small> km</small></dd></div>
                <div><dt>台阶</dt><dd>{fmtInt(routeSteps)}<small> 级</small></dd></div>
                <div><dt>中心线量测</dt><dd>{hasCenterline && routeKm !== null ? <>{routeKm.toFixed(2)}<small> km</small></> : '—'}</dd></div>
              </dl>
              {hasCenterline && routeLine && (
                <p className="v2-route__measure">
                  中心线为 OSM 走线量测（非官方测绘）：整线含经石峪支线 {routeKm?.toFixed(2)} km，比官方 9.5 km 长 {routeLine.reportedLengthM && routeLine.officialLengthM ? (((routeLine.reportedLengthM - routeLine.officialLengthM) / routeLine.officialLengthM) * 100).toFixed(1) : '—'}%；
                  {routeLine.withoutBranchLengthM ? '去支线主线 ' + (routeLine.withoutBranchLengthM / 1000).toFixed(2) + ' km（' + (routeLine.withoutBranchDeltaPct ?? 0).toFixed(1) + '% vs 官方）。' : ''}
                </p>
              )}
              <dl className="v2-route__meta">
                {route?.hours && <div><dt>开放</dt><dd>{route.hours}</dd></div>}
                {route?.entry && <div><dt>入口</dt><dd>{route.entry}</dd></div>}
                {route?.exits && route.exits.length > 0 && <div><dt>可至</dt><dd>{route.exits.join(' / ')}</dd></div>}
                {route?.difficulty && <div><dt>强度</dt><dd>{route.difficulty}</dd></div>}
                {route?.eligibility && <div><dt>适合</dt><dd>{route.eligibility}</dd></div>}
                <div><dt>线路目录</dt><dd>{data.routes.routeCount > 0 ? data.routes.routeCount + ' 条（含索道）' : '—'}</dd></div>
              </dl>
              <p className="v2-route__source">
                <span>口径快照</span> {data.routes.officialSnapshot ?? route?.officialSnapshot ?? '2026-04-29'}
                {data.routes.retrievedAt ? ' · 检索 ' + data.routes.retrievedAt : ''}
                {route?.sourceUrl && (
                  <a href={route.sourceUrl} target="_blank" rel="noreferrer">
                    来源 <ExternalLink size={11} />
                  </a>
                )}
              </p>
            </aside>
          </div>
        </div>
      </section>

      <section id="v2-data" className="v2-section v2-datasec" aria-labelledby="v2-data-title">
        <div className="v2-section__inner">
          <div className="v2-sechead">
            <div>
              <p className="eyebrow"><span className="eyebrow__line" />04 · DATA &amp; LIMITS</p>
              <h2 id="v2-data-title">口径、边界与还在路上的事</h2>
            </div>
            <p className="v2-sechead__lede">1:1 说的是比例与坐标真实，不宣称测绘级。看得见的数字都来自已载入的数据文件；没做到的，直说。</p>
          </div>

          <div className="v2-datagrid">
            <article className="v2-datacard">
              <span className="v2-datacard__no">A</span>
              <h3>坐标与尺度</h3>
              <p>
                WGS84 经 UTM 50N（EPSG:32650）投为局部米：x 东、y 海拔、z 南（北为 −z）。原点设于岱庙中轴（36.194667°N, 117.124528°E），海拔 154 m。1 单位 = 1 m。
              </p>
              <p className="v2-datacard__mono">
                站点 UTM 反算与 seed local 最大差 ≤ {fmtFixed(stats?.alignMaxErrM ?? 0, 2)} m
              </p>
            </article>
            <article className="v2-datacard">
              <span className="v2-datacard__no">B</span>
              <h3>地形与高程</h3>
              <p>
                地形由 data/terrain/heightmap.bin（512 × 512 uint16，格距约 46 m）生成，逐格取其米制海拔，不乘任何垂直系数。DEM 峰值 {fmtInt(stats?.demMax)} m；玉皇顶官方控制点 1532.7 m，差约 {fmtFixed((stats?.summitElevM ?? 1532.7) - (stats?.demMax ?? 1521), 1)} m——控制点校正仍在进行，尚未全域生效。
              </p>
              <p className="v2-datacard__mono">
                DEM {stats?.gridWidth ?? '—'}² · 三角面 {fmtInt(stats?.triangleCount)} · 无垂直夸张
              </p>
            </article>
            <article className="v2-datacard">
              <span className="v2-datacard__no">C</span>
              <h3>还在路上</h3>
              <ul className="v2-datacard__list">
                <li>全山 25 景 + 岱庙按 26 站顺序接入：模型已落盘的站点可直接检视，未落盘的显示「精雕中」，就绪后自动点亮。</li>
                <li>控制点平滑校正（岱庙 154 / 中天门 843 / 南天门 1416 / 玉皇顶 1532.7）尚未作用于地形。</li>
                <li>每站精雕的尺寸以各自的 dimensionsM 与 stats 为准；模型未就位时明确显示「精雕中」，不拿占位体充数。</li>
                <li>路线当前呈现红门中心线；全山 7 条线路、3 条索道的目录与数据已收录，将在后续更新中逐步上线。</li>
              </ul>
            </article>
          </div>

          <div className="v2-datalinks">
            <button type="button" className="text-link" onClick={() => scrollToSection('v2-world')}>回到 1:1 世界 <ArrowUpRight size={12} /></button>
            <button type="button" className="text-link" onClick={() => navigate('/atlas')}>景点志 <ArrowUpRight size={12} /></button>
            <button type="button" className="text-link" onClick={() => navigate('/media')}>影像志 <ArrowUpRight size={12} /></button>
            <button type="button" className="text-link" onClick={() => navigate('/making')}>模型档案 <ArrowUpRight size={12} /></button>
            <a className="text-link" href={SOURCE_LINKS.appRepo} target="_blank" rel="noreferrer">GitHub 仓库 <ArrowUpRight size={12} /></a>
            <span className="v2-datalinks__note">数据口径与实现说明见仓库 docs 目录。</span>
          </div>
        </div>
      </section>

      <div className="v2-next">
        <div className="v2-next__inner">
          <div>
            <p className="eyebrow eyebrow--gold">KEEP EXPLORING</p>
            <h2>看完 25 景，再读完整的泰山。</h2>
            <p>26 处胜迹的景点志、实景与视频的影像志、以及一路走来的模型档案。</p>
          </div>
          <div className="v2-next__actions">
            <button type="button" className="btn btn--gold" onClick={() => navigate('/atlas')}>读 26 站景点志 <ArrowRight size={15} /></button>
            <button type="button" className="btn btn--ghost" onClick={() => navigate('/media')}>影像志 <ArrowUpRight size={14} /></button>
            <button type="button" className="btn btn--ghost" onClick={() => navigate('/making')}>模型档案 <ArrowUpRight size={14} /></button>
          </div>
        </div>
      </div>
    </main>
  )
}
