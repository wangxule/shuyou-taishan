import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Bus,
  CableCar,
  CalendarClock,
  ChevronDown,
  Clock,
  Footprints,
  Info,
  Layers,
  Phone,
  Route as RouteIcon,
  ShieldAlert,
  TriangleAlert,
} from 'lucide-react'
import routesRaw from '../../data/v2/routes.json'
import tourRaw from '../../data/v2/tours/hongmen.json'
import { PILOTS } from '../v2/pilots'

type RouteMode = 'bus' | 'walk' | 'cableway'

interface OfficialBranch {
  to: string
  hours: string
}

interface OfficialTimes {
  snapshotDate: string
  sourceId: string
  display: string
  branches?: OfficialBranch[]
  note?: string
}

interface StatusTimelineEntry {
  date: string
  text: string
  sourceRefs: string[]
}

interface RouteRecord {
  id: string
  name: string
  short: string
  mode: RouteMode
  status: 'open' | 'conditional'
  hours: string
  summary: string
  description: string
  highlights: string[]
  entry: string
  exits: string[]
  branches?: OfficialBranch[]
  lengthM?: number
  steps?: number
  stepsNote?: string
  difficulty: string
  difficultyNote: string
  eligibility: string
  caveats: string[]
  sourceRefs: string[]
  officialTimes: OfficialTimes
  color: string
  statusNote?: string
  statusTimeline?: StatusTimelineEntry[]
}

interface ComboRecord {
  id: string
  name: string
  routeIds: string[]
  summary: string
  forWhom: string
  steps: string[]
  caveats: string[]
  durationNote: string
  conditional?: boolean
}

interface SourceRecord {
  id: string
  title: string
  publisher: string
  url: string
  publishedAt: string
  retrievedAt: string
  type: string
  note: string
}

interface RoutesData {
  snapshotNote: string
  officialTimesSnapshot: { snapshotDate: string; sourceId: string; note: string }
  sources: SourceRecord[]
  recommendedCombos: ComboRecord[]
  routes: RouteRecord[]
  notes: string[]
  retrievedAt: string
}

const DATA = routesRaw as RoutesData

/** Deep link to the cableway beat at the tail of the Hongmen tour (data/v2/tours/hongmen.json). */
const TOUR_CABLEWAY_HREF: string = (() => {
  const timeline = (tourRaw as { timeline?: Array<{ type?: string; t0?: number }> }).timeline
  const beat = timeline?.find((item) => item.type === 'cableway')
  if (beat && typeof beat.t0 === 'number' && Number.isFinite(beat.t0)) return `#/tour?t=${Math.floor(beat.t0)}`
  return '#/tour'
})()

const ROUTE_BY_ID = new Map<string, RouteRecord>(DATA.routes.map((route) => [route.id, route]))
const SOURCE_BY_ID = new Map<string, SourceRecord>(DATA.sources.map((source) => [source.id, source]))
const PILOT_BY_ID = new Map(PILOTS.map((pilot) => [pilot.id, pilot]))

const MODE_LABEL: Record<RouteMode, string> = { bus: '乘车', walk: '徒步', cableway: '索道' }
const MODE_GLYPH: Record<RouteMode, string> = { bus: '乘', walk: '步', cableway: '索' }
const DIFFICULTY_LEVEL: Record<string, number> = { 轻松: 1, 中等: 2, 较高: 3 }

const SOURCE_KIND: Record<string, string> = {
  'official-snapshot': '官方快照',
  'official-media': '官方媒体',
  official: '官方资料',
  gazetteer: '方志资料',
  media: '媒体探访',
}

/** Curated stop links: the 26-stop pilot ids a visitor can connect to from this route. */
const ROUTE_STOP_IDS: Record<string, string[]> = {
  'bus-pinghu': ['zhongtianmen', 'nantianmen', 'tianjie', 'yuhuangding'],
  'bus-taohuayu': ['nantianmen', 'tianjie', 'bixiaci', 'yuhuangding'],
  'bus-huancheng': ['zhongtianmen', 'shibapan', 'nantianmen', 'yuhuangding'],
  'bus-tianwaicun': ['zhongtianmen', 'nantianmen', 'tianjie', 'bixiaci', 'yuhuangding'],
  'walk-hongmen': [
    'daimiao',
    'hongmengong',
    'jingshiyu',
    'zhongtianmen',
    'shibapan',
    'nantianmen',
    'bixiaci',
    'yuhuangding',
    'riguanfeng',
  ],
  'walk-taohuayu': ['nantianmen', 'tianjie', 'bixiaci', 'yuhuangding'],
  'walk-dongyudao': ['zhongtianmen', 'shibapan', 'nantianmen', 'yuhuangding'],
  'walk-tianzhufeng': ['nantianmen', 'tianjie', 'yuhuangding'],
  'cable-zhongtianmen': ['zhongtianmen', 'nantianmen', 'tianjie', 'bixiaci', 'yuhuangding'],
  'cable-taohuayuan': ['nantianmen', 'tianjie', 'bixiaci', 'yuhuangding'],
  'cable-houshiwu': ['nantianmen', 'tianjie', 'yuhuangding'],
}

interface CableFact {
  length: string
  duration: string
  note: string
  warning: string
}

const CABLE_FACTS: Record<string, CableFact> = {
  'cable-zhongtianmen': {
    length: '2,078 m',
    duration: '8–15 分钟',
    note: '全长 2078 米为 2019 官方页口径；单程约 8–15 分钟见线路简介。',
    warning: '大风、冰冻等天气可能临时停运，出发前查泰山索道与景区公告。',
  },
  'cable-taohuayuan': {
    length: '快照未给',
    duration: '快照未给',
    note: '2026-04-29 快照未给出索道长度与单程耗时，本页不估算。',
    warning: '若步行到桃花源，须在桃花峪进山口 16:00 前入山并预留徒步时间。',
  },
  'cable-houshiwu': {
    length: '快照未给',
    duration: '快照未给',
    note: '2026-04-29 快照未给出索道长度与单程耗时，本页不估算。',
    warning: '索道运营不等于步道开放：天烛峰—后石坞徒步线属条件性线路。',
  },
}

const ORDERED_ROUTES: RouteRecord[] = [
  ...DATA.routes.filter((route) => route.status === 'open' && route.mode === 'bus'),
  ...DATA.routes.filter((route) => route.status === 'open' && route.mode === 'walk'),
  ...DATA.routes.filter((route) => route.mode === 'cableway'),
  ...DATA.routes.filter((route) => route.status === 'conditional'),
]

const ROUTE_ORDER = new Map<string, number>(ORDERED_ROUTES.map((route, index) => [route.id, index + 1]))
const CABLE_ROUTES = ORDERED_ROUTES.filter((route) => route.mode === 'cableway')
const OFFICIAL_OPEN_LAND = ORDERED_ROUTES.filter((route) => route.status === 'open' && route.mode !== 'cableway')
const OPEN_BUS_COUNT = OFFICIAL_OPEN_LAND.filter((route) => route.mode === 'bus').length
const OPEN_WALK_COUNT = OFFICIAL_OPEN_LAND.filter((route) => route.mode === 'walk').length
const CONDITIONAL_COUNT = ORDERED_ROUTES.filter((route) => route.status === 'conditional').length
const MAIN_SOURCE = SOURCE_BY_ID.get(DATA.officialTimesSnapshot.sourceId) ?? DATA.sources[0]

type FilterId = 'all' | 'bus' | 'walk' | 'cableway' | 'conditional'

const FILTERS: Array<{ id: FilterId; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'bus', label: '乘车' },
  { id: 'walk', label: '徒步' },
  { id: 'cableway', label: '索道' },
  { id: 'conditional', label: '条件线路' },
]

function matchesFilter(route: RouteRecord, filter: FilterId): boolean {
  if (filter === 'all') return true
  if (filter === 'conditional') return route.status === 'conditional'
  if (route.status === 'conditional') return false
  return route.mode === filter
}

function scrollToElement(id: string): void {
  const element = document.getElementById(id)
  if (!element) return
  const reduceMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  element.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
}

function accentStyle(color: string): CSSProperties {
  return { '--rt-accent': color } as CSSProperties
}

/** Replace a few data-file field names in quoted caveats with visitor-facing wording. */
const TEXT_FIXES: Array<[string, string]> = [
  ['别与徒步线 walk-taohuayu（桃花峪进山口，8:30–16:00）混淆。', '别与桃花峪进山口徒步线（8:30–16:00）混淆。'],
  ['lengthM 沿用 seed 的 10000（2026 快照口径）', '本页采用 10 公里（2026 快照口径）'],
  ['本数据不填 lengthM', '本页不填长度数字'],
]

function displayText(text: string): string {
  let result = text
  for (const [from, to] of TEXT_FIXES) result = result.split(from).join(to)
  return result
}

function formatLength(lengthM: number): string {
  // Walking routes are quoted in kilometres; cableway lengths stay in metres (2,078 m).
  if (lengthM >= 5000) {
    const km = lengthM / 1000
    return `${Number.isInteger(km) ? km : km.toFixed(1)} km`
  }
  return `${lengthM.toLocaleString('en-US')} m`
}

function formatSteps(route: RouteRecord): string {
  if (route.steps === undefined) return '未给出'
  const suffix = route.stepsNote?.includes('余') ? ' 余级' : ' 级'
  return `${route.steps.toLocaleString('en-US')}${suffix}`
}

function FilterGlyph({ id }: { id: FilterId }) {
  if (id === 'bus') return <Bus size={14} aria-hidden="true" />
  if (id === 'walk') return <Footprints size={14} aria-hidden="true" />
  if (id === 'cableway') return <CableCar size={14} aria-hidden="true" />
  if (id === 'conditional') return <TriangleAlert size={14} aria-hidden="true" />
  return <Layers size={14} aria-hidden="true" />
}

function ModeGlyph({ mode, size = 14 }: { mode: RouteMode; size?: number }) {
  if (mode === 'bus') return <Bus size={size} aria-hidden="true" />
  if (mode === 'walk') return <Footprints size={size} aria-hidden="true" />
  return <CableCar size={size} aria-hidden="true" />
}

function DifficultyMeter({ difficulty }: { difficulty: string }) {
  const level = DIFFICULTY_LEVEL[difficulty] ?? 0
  return (
    <span className="rt-diff">
      <span>{difficulty}</span>
      <span className="rt-diff__bars" aria-hidden="true">
        {[0, 1, 2].map((index) => (
          <i key={index} className={index < level ? 'is-on' : undefined} />
        ))}
      </span>
    </span>
  )
}

function SourceLinks({ ids }: { ids: string[] }) {
  return (
    <ul className="rt-srclist">
      {ids.map((id) => {
        const source = SOURCE_BY_ID.get(id)
        if (!source) return null
        return (
          <li key={id}>
            <a href={source.url} target="_blank" rel="noreferrer">
              <span className="rt-srclist__date">{source.publishedAt}</span>
              <span className="rt-srclist__title">{source.title}</span>
              <span className="rt-srclist__id">{source.id}</span>
              <ArrowUpRight size={12} aria-hidden="true" />
              <span className="rt-sr-only">（新窗口打开）</span>
            </a>
          </li>
        )
      })}
    </ul>
  )
}

interface RouteCardProps {
  route: RouteRecord
  index: number
  expanded: boolean
  onToggle: () => void
}

function RouteCard({ route, index, expanded, onToggle }: RouteCardProps) {
  const detailId = `rt-route-detail-${route.id}`
  const titleId = `rt-route-title-${route.id}`
  const conditional = route.status === 'conditional'
  const stops = (ROUTE_STOP_IDS[route.id] ?? []).filter((id) => PILOT_BY_ID.has(id))
  const featured = route.id === 'walk-hongmen'
  const modeLabel = MODE_LABEL[route.mode] ?? route.mode
  return (
    <article
      id={`rt-route-${route.id}`}
      className={
        'rt-card' +
        (featured ? ' rt-card--featured' : '') +
        (conditional ? ' rt-card--conditional' : '')
      }
      style={accentStyle(route.color)}
      aria-labelledby={titleId}
    >
      <header className="rt-card__top">
        <span className="rt-card__index">{String(index).padStart(2, '0')}</span>
        <span className="rt-chip rt-chip--mode">
          <ModeGlyph mode={route.mode} size={13} />
          {modeLabel}
        </span>
        {conditional ? (
          <span className="rt-chip rt-chip--conditional">
            <TriangleAlert size={12} aria-hidden="true" />
            条件线路 · 未列入开放名单
          </span>
        ) : (
          <span className="rt-chip rt-chip--open">
            <i className="rt-chip__dot" aria-hidden="true" />
            2026-04-29 开放
          </span>
        )}
        {featured && <span className="rt-card__flag">红门朝圣 · 自动游览</span>}
      </header>

      <div className="rt-card__head">
        <div className="rt-card__headtext">
          <h3 id={titleId} className="rt-card__name">{route.name}</h3>
          <p className="rt-card__short">{route.short}</p>
        </div>
        <span className="rt-card__glyph" aria-hidden="true">{MODE_GLYPH[route.mode] ?? '路'}</span>
      </div>

      <p className="rt-card__summary">{route.summary}</p>

      <div className="rt-card__time">
        <span className="rt-card__time-label">
          <Clock size={13} aria-hidden="true" />
          2026-04-29 时段
        </span>
        <strong className="rt-card__time-value">{route.officialTimes.display}</strong>
      </div>

      <dl className="rt-card__ends">
        <div>
          <dt>入口</dt>
          <dd>{route.entry}</dd>
        </div>
        <div>
          <dt>出口</dt>
          <dd>{route.exits.join(' / ')}</dd>
        </div>
      </dl>

      <dl className="rt-card__metrics">
        <div className="rt-metric">
          <dt>里程</dt>
          <dd>
            {route.lengthM !== undefined ? formatLength(route.lengthM) : <span className="rt-metric__empty">未给出</span>}
          </dd>
        </div>
        <div className="rt-metric">
          <dt>台阶</dt>
          <dd>
            {route.steps !== undefined ? formatSteps(route) : <span className="rt-metric__empty">未给出</span>}
          </dd>
        </div>
        <div className="rt-metric">
          <dt>难度</dt>
          <dd><DifficultyMeter difficulty={route.difficulty} /></dd>
        </div>
      </dl>

      {!conditional && route.caveats.length > 0 && (
        <p className="rt-card__caveat">
          <span className="rt-card__caveat-tag">注意</span>
          <span>{displayText(route.caveats[0])}</span>
        </p>
      )}

      {conditional && (
        <p className="rt-card__warn">
          <ShieldAlert size={15} aria-hidden="true" />
          <span>
            <strong>仅限官方确认开放时进入。</strong>
            未列入 2026-04-29 七条开放线路；仅作条件性历史线路收录，不判定当前开放或关闭。是否开放以景区最新公告为准，未开放时严禁进入非开放区域。
          </span>
        </p>
      )}

      <div className="rt-card__actions">
        <button type="button" className="rt-toggle" aria-expanded={expanded} aria-controls={detailId} onClick={onToggle}>
          {expanded ? '收起详情' : '展开详情'}
          <ChevronDown size={14} aria-hidden="true" className={expanded ? 'is-open' : undefined} />
        </button>
        {featured && (
          <a className="rt-linkbtn rt-linkbtn--gold" href="#/tour">
            <RouteIcon size={14} aria-hidden="true" />
            红门朝圣 · 自动游览
            <ArrowRight size={14} aria-hidden="true" />
          </a>
        )}
        {route.id === 'cable-zhongtianmen' && (
          <a className="rt-linkbtn" href={TOUR_CABLEWAY_HREF} title="中天门索道下山动画在红门朝圣自动游览的尾段">
            <CableCar size={14} aria-hidden="true" />
            看索道下山 · 自动游览尾段
            <ArrowRight size={14} aria-hidden="true" />
          </a>
        )}
        <span className="rt-card__srccount">来源 {route.sourceRefs.length} 条</span>
      </div>

      <div id={detailId} className="rt-card__details" hidden={!expanded}>
        <p className="rt-detail__desc">{route.description}</p>
        {route.officialTimes.note && <p className="rt-detail__note">{route.officialTimes.note}</p>}
        <div className="rt-detail__grid">
          <section>
            <h4>线路亮点</h4>
            <ul className="rt-bullets rt-bullets--plus">
              {route.highlights.map((highlight) => (
                <li key={highlight}>{highlight}</li>
              ))}
            </ul>
          </section>
          <section>
            <h4>适合与难度</h4>
            <p className="rt-detail__p">{route.eligibility}</p>
            <p className="rt-detail__p rt-detail__p--muted">{route.difficultyNote}</p>
          </section>
          {route.branches && route.branches.length > 0 && (
            <section>
              <h4>支线时段</h4>
              <ul className="rt-branches">
                {route.branches.map((branch) => (
                  <li key={branch.to}>
                    <span>{branch.to}</span>
                    <strong>{branch.hours}</strong>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {route.stepsNote && (
            <section>
              <h4>台阶口径</h4>
              <p className="rt-detail__p rt-detail__p--muted">{route.stepsNote}</p>
            </section>
          )}
        </div>

        <section className="rt-detail__block">
          <h4>注意事项 <span>{route.caveats.length}</span></h4>
          <ul className="rt-caveats">
            {route.caveats.map((caveat) => (
              <li key={caveat}>{displayText(caveat)}</li>
            ))}
          </ul>
        </section>

        {route.statusTimeline && route.statusTimeline.length > 0 && (
          <section className="rt-detail__block">
            <h4>开放状态时间线 <span>{route.statusTimeline.length} 条证据</span></h4>
            <ol className="rt-timeline">
              {route.statusTimeline.map((entry) => (
                <li key={entry.date}>
                  <time dateTime={entry.date}>{entry.date}</time>
                  <p>{entry.text}</p>
                  <span className="rt-timeline__refs">
                    {entry.sourceRefs.map((ref) => {
                      const source = SOURCE_BY_ID.get(ref)
                      if (!source) return null
                      return (
                        <a key={ref} href={source.url} target="_blank" rel="noreferrer">
                          {ref}
                          <ArrowUpRight size={10} aria-hidden="true" />
                        </a>
                      )
                    })}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}

        <section className="rt-detail__block rt-detail__sources">
          <h4>来源 <span>{route.sourceRefs.length} 条</span></h4>
          <SourceLinks ids={route.sourceRefs} />
        </section>
      </div>

      {stops.length > 0 && (
        <div className="rt-card__stops">
          <span className="rt-card__stops-label">可衔接景点</span>
          {stops.map((id) => (
            <a key={id} className="rt-stopchip" href={`#/pilot/${id}`}>
              {PILOT_BY_ID.get(id)?.name ?? id}
            </a>
          ))}
          {featured && (
            <a className="rt-card__allstops" href="#/tour">
              全线 26 站自动游览
              <ArrowRight size={13} aria-hidden="true" />
            </a>
          )}
        </div>
      )}
    </article>
  )
}

interface ComboCardProps {
  combo: ComboRecord
  index: number
  expanded: boolean
  onToggle: () => void
  onFocusRoute: (id: string) => void
}

function ComboCard({ combo, index, expanded, onToggle, onFocusRoute }: ComboCardProps) {
  const detailId = `rt-combo-detail-${combo.id}`
  const titleId = `rt-combo-title-${combo.id}`
  const routeRecords = combo.routeIds
    .map((id) => ROUTE_BY_ID.get(id))
    .filter((route): route is RouteRecord => Boolean(route))
  const hasHongmen = combo.routeIds.includes('walk-hongmen')
  const hasZhongtianCable = combo.routeIds.includes('cable-zhongtianmen')
  return (
    <article
      id={`rt-combo-${combo.id}`}
      className={'rt-combo' + (combo.conditional ? ' rt-combo--conditional' : '')}
      aria-labelledby={titleId}
    >
      <header className="rt-combo__top">
        <span className="rt-combo__no">{String(index).padStart(2, '0')}</span>
        <span className="rt-combo__label">推荐组合</span>
        {combo.conditional && (
          <span className="rt-chip rt-chip--conditional">
            <ShieldAlert size={11} aria-hidden="true" />
            仅限官方确认开放时
          </span>
        )}
      </header>
      <h3 id={titleId} className="rt-combo__name">{combo.name}</h3>
      <div className="rt-combo__chain">
        {routeRecords.map((route, routeIndex) => (
          <span className="rt-chain__item" key={route.id}>
            {routeIndex > 0 && <ArrowRight size={13} aria-hidden="true" className="rt-chain__arrow" />}
            <button
              type="button"
              className="rt-pill"
              style={accentStyle(route.color)}
              onClick={() => onFocusRoute(route.id)}
              aria-label={`查看线路：${route.name}`}
            >
              <span className="rt-pill__dot" aria-hidden="true" />
              {route.short}
            </button>
          </span>
        ))}
      </div>
      <p className="rt-combo__summary">{combo.summary}</p>
      <dl className="rt-combo__meta">
        <div>
          <dt>适合</dt>
          <dd>{combo.forWhom}</dd>
        </div>
        <div>
          <dt>耗时</dt>
          <dd>{combo.durationNote}</dd>
        </div>
      </dl>
      <div className="rt-combo__actions">
        <button type="button" className="rt-toggle" aria-expanded={expanded} aria-controls={detailId} onClick={onToggle}>
          {expanded ? '收起步骤' : '展开步骤'}
          <ChevronDown size={14} aria-hidden="true" className={expanded ? 'is-open' : undefined} />
        </button>
        {hasHongmen && (
          <a className="rt-linkbtn rt-linkbtn--gold" href="#/tour">
            <RouteIcon size={14} aria-hidden="true" />
            沿红门御道 · 自动游览
            <ArrowRight size={14} aria-hidden="true" />
          </a>
        )}
        {hasZhongtianCable && (
          <a
            className="rt-linkbtn"
            href={TOUR_CABLEWAY_HREF}
            title="中天门索道下山动画在红门朝圣自动游览的尾段"
          >
            <CableCar size={14} aria-hidden="true" />
            中天门索道 · 自动游览尾段
            <ArrowRight size={14} aria-hidden="true" />
          </a>
        )}
      </div>
      <div id={detailId} className="rt-combo__detail" hidden={!expanded}>
        <h4>推荐走法</h4>
        <ol className="rt-steps">
          {combo.steps.map((step, stepIndex) => (
            <li key={step}>
              <span className="rt-steps__no">{String(stepIndex + 1).padStart(2, '0')}</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
        <h4>注意事项</h4>
        <ul className="rt-caveats">
          {combo.caveats.map((caveat) => (
            <li key={caveat}>{displayText(caveat)}</li>
          ))}
        </ul>
      </div>
    </article>
  )
}

interface CablewayCardProps {
  route: RouteRecord
  index: number
  onFocusRoute: (id: string) => void
}

function CablewayCard({ route, index, onFocusRoute }: CablewayCardProps) {
  const fact = CABLE_FACTS[route.id]
  const from = route.entry.replace('索道站', '')
  const to = (route.exits[0] ?? '').replace('索道站', '')
  return (
    <article className="rt-cable" style={accentStyle(route.color)}>
      <div className="rt-cable__top">
        <span className="rt-cable__tag">
          <CableCar size={13} aria-hidden="true" />
          索道 {String(index).padStart(2, '0')}
        </span>
        <span className="rt-cable__hours">
          <Clock size={12} aria-hidden="true" />
          {route.officialTimes.display}
        </span>
      </div>
      <h3>{route.name}</h3>
      <p className="rt-cable__line">
        <span className="rt-cable__station">{from}</span>
        <span className="rt-cable__track" aria-hidden="true"><CableCar size={14} /></span>
        <span className="rt-cable__station">{to}</span>
      </p>
      <p className="rt-cable__summary">{route.summary}</p>
      <dl className="rt-cable__facts">
        <div>
          <dt>全长</dt>
          <dd>{fact?.length ?? '快照未给'}</dd>
        </div>
        <div>
          <dt>单程</dt>
          <dd>{fact?.duration ?? '快照未给'}</dd>
        </div>
        <div>
          <dt>难度</dt>
          <dd>{route.difficulty}</dd>
        </div>
      </dl>
      {fact?.note && <p className="rt-cable__note">{fact.note}</p>}
      {fact?.warning && (
        <p className="rt-cable__warn">
          <TriangleAlert size={13} aria-hidden="true" />
          <span>{fact.warning}</span>
        </p>
      )}
      <div className="rt-cable__foot">
        <span className="rt-cable__snapshot">2026-04-29 快照口径</span>
        <button type="button" className="rt-textbtn" onClick={() => onFocusRoute(route.id)}>
          查看完整线路卡
          <ArrowDown size={12} aria-hidden="true" />
        </button>
      </div>
    </article>
  )
}

/** Full-mountain route atlas: 11 routes, 10 recommended combos, 3 cableway quick facts and sources. */
export function RoutesPage() {
  const [filter, setFilter] = useState<FilterId>('all')
  const [openRoutes, setOpenRoutes] = useState<Set<string>>(() => new Set())
  const [openCombos, setOpenCombos] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    const previousTitle = document.title
    document.title = '全山路线 · 数游泰山'
    return () => {
      document.title = previousTitle
    }
  }, [])

  const filterCounts = useMemo(() => {
    const counts: Record<FilterId, number> = { all: 0, bus: 0, walk: 0, cableway: 0, conditional: 0 }
    for (const route of ORDERED_ROUTES) {
      counts.all += 1
      if (route.status === 'conditional') {
        counts.conditional += 1
      } else if (route.mode === 'bus' || route.mode === 'walk' || route.mode === 'cableway') {
        counts[route.mode] += 1
      }
    }
    return counts
  }, [])

  const visibleRoutes = useMemo(
    () => ORDERED_ROUTES.filter((route) => matchesFilter(route, filter)),
    [filter],
  )

  const allVisibleRoutesOpen =
    visibleRoutes.length > 0 && visibleRoutes.every((route) => openRoutes.has(route.id))
  const allCombosOpen = DATA.recommendedCombos.every((combo) => openCombos.has(combo.id))

  const toggleRoute = (id: string) => {
    setOpenRoutes((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleAllRoutes = () => {
    setOpenRoutes((previous) => {
      const next = new Set(previous)
      for (const route of visibleRoutes) {
        if (allVisibleRoutesOpen) next.delete(route.id)
        else next.add(route.id)
      }
      return next
    })
  }

  const toggleCombo = (id: string) => {
    setOpenCombos((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleAllCombos = () => {
    setOpenCombos((previous) => {
      const next = new Set(previous)
      for (const combo of DATA.recommendedCombos) {
        if (allCombosOpen) next.delete(combo.id)
        else next.add(combo.id)
      }
      return next
    })
  }

  const focusRoute = (id: string) => {
    setFilter('all')
    setOpenRoutes((previous) => {
      if (previous.has(id)) return previous
      const next = new Set(previous)
      next.add(id)
      return next
    })
    window.setTimeout(() => scrollToElement(`rt-route-${id}`), 70)
  }

  return (
    <main className="rt-page">
      <header className="rt-hero">
        <div className="rt-hero__grid" aria-hidden="true" />
        <div className="rt-hero__seal" aria-hidden="true">路</div>
        <div className="rt-shell rt-hero__inner">
          <div className="rt-hero__copy">
            <p className="eyebrow eyebrow--gold">
              <span className="eyebrow__line" />
              TAISHAN ROUTE ATLAS
            </p>
            <h1>
              全山路线<em>总览</em>
            </h1>
            <p className="rt-hero__lede">
              {'从岱庙御道到岱顶天街：七条官方开放线路、三条索道与一条条件性后山线，一张路书看清怎么上山、怎么下山、几点收班。'}
            </p>
            <div className="rt-hero__actions">
              <a className="btn btn--gold" href="#/tour">
                <RouteIcon size={16} aria-hidden="true" />
                红门朝圣 · 自动游览
                <ArrowRight size={15} aria-hidden="true" />
              </a>
              <button type="button" className="btn btn--ghost" onClick={() => scrollToElement('rt-route-index')}>
                查看 11 条线路
                <ArrowDown size={15} aria-hidden="true" />
              </button>
            </div>
            <p className="rt-hero__meta">
              <CalendarClock size={13} aria-hidden="true" />
              <span>官方快照 <strong>2026-04-29</strong></span>
              <span aria-hidden="true">·</span>
              <span>资料检索 2026-12-18</span>
              <span aria-hidden="true">·</span>
              <span>非实时数据</span>
            </p>
          </div>

          <aside className="rt-hero__datum" aria-label="2026-04-29 路线快照概览">
            <div className="rt-hero__datum-head">
              <span>快照一览</span>
              <span className="rt-stamp">2026.04.29</span>
            </div>
            <div className="rt-hero__counts">
              <div className="rt-count rt-count--main">
                <strong>{OFFICIAL_OPEN_LAND.length}</strong>
                <span>官方开放线路</span>
                <small>{OPEN_BUS_COUNT} 乘车 · {OPEN_WALK_COUNT} 徒步</small>
              </div>
              <div className="rt-count">
                <strong>{CABLE_ROUTES.length}</strong>
                <span>索道</span>
                <small>中天门 · 桃花源 · 后石坞</small>
              </div>
              <div className="rt-count">
                <strong>{DATA.recommendedCombos.length}</strong>
                <span>推荐组合</span>
                <small>含 1 组条件线</small>
              </div>
              <div className="rt-count">
                <strong>{CONDITIONAL_COUNT}</strong>
                <span>条件性后山线</span>
                <small>天烛峰—后石坞</small>
              </div>
            </div>
            <p className="rt-hero__datum-note">
              <Info size={13} aria-hidden="true" />
              <span>开放状态与时段均为 2026-04-29 快照口径，不是实时数据；出发前请查景区最新公告。</span>
            </p>
          </aside>
        </div>
      </header>

      <section className="rt-notice" aria-label="快照与免责声明">
        <div className="rt-shell rt-notice__inner">
          <span className="rt-notice__icon" aria-hidden="true"><Info size={16} /></span>
          <div className="rt-notice__text">
            <strong>先看口径：这不是实时时刻表</strong>
            <p>
              {'开放状态、运营时段均取自 2026-04-29《泰山景区“五一”节假日旅游服务温馨提示》官方快照，不是实时数据；索道可能因大风、冰冻、检修临时停运，节假日线路也会因客流、天气调整。出发前请查泰山景区最新公告（24 小时热线 0538-96008888）。'}
            </p>
          </div>
          <a className="rt-notice__link" href={MAIN_SOURCE.url} target="_blank" rel="noreferrer">
            主快照
            <ArrowUpRight size={13} aria-hidden="true" />
          </a>
        </div>
      </section>

      <section className="rt-section rt-index" id="rt-route-index" aria-labelledby="rt-index-title">
        <div className="rt-shell">
          <header className="rt-sechead">
            <div>
              <p className="eyebrow eyebrow--gold"><span className="eyebrow__line" />ROUTE INDEX</p>
              <h2 id="rt-index-title"><span className="rt-sechead__num">01</span> 线路一览</h2>
            </div>
            <p className="rt-sechead__lede">
              {'4 条乘车入园线、3 条徒步登山线、3 条索道，以及仅在官方确认开放后才可进入的天烛峰—后石坞后山线。点击「展开详情」看亮点、注意事项与逐条来源。'}
            </p>
          </header>
        </div>

        <div className="rt-filterbar">
          <div className="rt-shell rt-filterbar__inner">
            <div className="rt-filters" role="group" aria-label="按方式筛选线路">
              {FILTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={'rt-filter' + (filter === item.id ? ' is-active' : '')}
                  aria-pressed={filter === item.id}
                  onClick={() => setFilter(item.id)}
                >
                  <FilterGlyph id={item.id} />
                  {item.label}
                  <span className="rt-filter__count">{filterCounts[item.id]}</span>
                </button>
              ))}
            </div>
            <div className="rt-filterbar__side">
              <p className="rt-filterbar__result" role="status" aria-live="polite">
                显示 <strong>{visibleRoutes.length}</strong> / {ORDERED_ROUTES.length} 条
              </p>
              <button type="button" className="rt-textbtn" onClick={toggleAllRoutes}>
                {allVisibleRoutesOpen ? '收起全部详情' : '展开全部详情'}
              </button>
            </div>
          </div>
        </div>

        <div className="rt-shell">
          <div className="rt-grid">
            {visibleRoutes.map((route) => (
              <RouteCard
                key={route.id}
                route={route}
                index={ROUTE_ORDER.get(route.id) ?? 0}
                expanded={openRoutes.has(route.id)}
                onToggle={() => toggleRoute(route.id)}
              />
            ))}
          </div>
          <p className="rt-gridnote">
            {'难度为编辑评估（非官方分级），依据官方里程、台阶、耗时与换乘关系；官方未给出的里程或台阶不补写数字。开放状态与时段均为 2026-04-29 快照口径，不是实时数据。'}
          </p>
        </div>
      </section>

      <section className="rt-section rt-combos" id="rt-combos" aria-labelledby="rt-combos-title">
        <div className="rt-shell">
          <header className="rt-sechead">
            <div>
              <p className="eyebrow eyebrow--gold"><span className="eyebrow__line" />RECOMMENDED COMBOS</p>
              <h2 id="rt-combos-title"><span className="rt-sechead__num">02</span> 推荐组合</h2>
            </div>
            <p className="rt-sechead__lede">
              {'根据官方线路与索道时段整理的 10 组走法，不是官方固定产品。点线路名可跳到上方对应线路卡；含红门线或中天门索道的组合，可直达自动游览。'}
            </p>
          </header>

          <div className="rt-combos__toolbar">
            <p>
              <Info size={13} aria-hidden="true" />
              组合为编辑整理，请以最新公告核对末班时间与开放状态。
            </p>
            <button type="button" className="rt-textbtn" onClick={toggleAllCombos}>
              {allCombosOpen ? '收起全部步骤' : '展开全部步骤'}
            </button>
          </div>

          <div className="rt-combo-grid">
            {DATA.recommendedCombos.map((combo, index) => (
              <ComboCard
                key={combo.id}
                combo={combo}
                index={index + 1}
                expanded={openCombos.has(combo.id)}
                onToggle={() => toggleCombo(combo.id)}
                onFocusRoute={focusRoute}
              />
            ))}
          </div>
        </div>
      </section>

      <section className="rt-section rt-cables" id="rt-cables" aria-labelledby="rt-cables-title">
        <div className="rt-shell">
          <header className="rt-sechead">
            <div>
              <p className="eyebrow eyebrow--gold"><span className="eyebrow__line" />CABLEWAYS</p>
              <h2 id="rt-cables-title"><span className="rt-sechead__num">03</span> 索道速查</h2>
            </div>
            <p className="rt-sechead__lede">
              {'三条索道的区间、时段、长度与单程耗时。快照没有给出的数字就留空，不估算；索道会因大风、冰冻、检修临时停运，出发前请复核。'}
            </p>
          </header>

          <div className="rt-cable-grid">
            {CABLE_ROUTES.map((route, index) => (
              <CablewayCard key={route.id} route={route} index={index + 1} onFocusRoute={focusRoute} />
            ))}
          </div>

          <div className="rt-cablefoot">
            <p>
              <Info size={13} aria-hidden="true" />
              快照时段不含排队时间；后石坞索道有运营时段，不等于天烛峰—后石坞徒步线开放。
            </p>
            <a className="rt-cablefoot__tour" href={TOUR_CABLEWAY_HREF}>
              中天门索道下山 · 自动游览尾段
              <ArrowRight size={13} aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      <section className="rt-section rt-prov" id="rt-provenance" aria-labelledby="rt-prov-title">
        <div className="rt-shell">
          <header className="rt-sechead">
            <div>
              <p className="eyebrow eyebrow--gold"><span className="eyebrow__line" />SOURCES &amp; BASIS</p>
              <h2 id="rt-prov-title"><span className="rt-sechead__num">04</span> 来源与口径</h2>
            </div>
            <p className="rt-sechead__lede">
              {`每一条线路的时段、里程、台阶与开放状态，都能在 ${DATA.sources.length} 条来源里找到对应出处；快照日 2026-04-29，检索日 2026-12-18。`}
            </p>
          </header>

          <div className="rt-prov__grid">
            <div className="rt-snapshot">
              <div className="rt-snapshot__main">
                <p className="rt-snapshot__kicker"><span>主快照</span> 2026-04-29</p>
                <a className="rt-snapshot__title" href={MAIN_SOURCE.url} target="_blank" rel="noreferrer">
                  {MAIN_SOURCE.title}
                  <ArrowUpRight size={15} aria-hidden="true" />
                </a>
                <p className="rt-snapshot__pub">
                  {MAIN_SOURCE.publisher} · 发布于 {MAIN_SOURCE.publishedAt} · 检索于 {MAIN_SOURCE.retrievedAt}
                </p>
              </div>
              <div className="rt-snapshot__body">
                <p>
                  {'开放状态、运营时段与官方口径均以 2026-04-29《泰山景区“五一”节假日旅游服务温馨提示》快照为准，'}
                  <strong>不是实时数据</strong>
                  {'。出发前请以泰山景区最新公告为准。'}
                </p>
                <p className="rt-snapshot__phone">
                  <Phone size={13} aria-hidden="true" />
                  24 小时热线 <a href="tel:053896008888">0538-96008888</a>
                </p>
              </div>
            </div>

            <div className="rt-basis">
              <h3>数据口径</h3>
              <ul>
                <li>开放状态与时段只代表 2026-04-29 快照口径；索道会因大风、冰冻、检修临时停运，节假日线路也会因客流、天气调整。</li>
                <li>难度为编辑评估（非官方分级），依据官方里程、台阶、耗时与换乘关系；适合人群尽量引用官方表述。</li>
                <li>里程只在有官方依据时给出：红门 9.5 公里、桃花峪徒步 10 公里、东御道 5 公里（2026-04-29 口径），中天门索道 2078 米（2019 官方页）。</li>
                <li>台阶：红门线 7863 级（2026-04-29 口径；2019 官方页曾写“7000 余级”，两说并存）；东御道 4000 余级（官方英文页）。</li>
                <li>票价未写入本页；2024-09-29 官方发布会曾列门票、车票与索道票价（时点数据），请以官方购票渠道为准。</li>
                <li>天烛峰—后石坞仅作条件性历史线路收录，不判定当前开放或关闭；完整状态证据见该线路卡的时间线。</li>
                <li>推荐组合为编辑整理，不是官方固定产品；请以最新公告核对末班时间。</li>
              </ul>
            </div>
          </div>

          <details className="rt-srcdetails" open>
            <summary>
              <span>全部来源</span>
              <strong>{DATA.sources.length} 条</strong>
              <ChevronDown size={16} aria-hidden="true" className="rt-chev" />
            </summary>
            <div className="rt-sourcegrid">
              {DATA.sources.map((source) => (
                <a key={source.id} className="rt-source" href={source.url} target="_blank" rel="noreferrer">
                  <span className="rt-source__top">
                    <span className="rt-source__date">{source.publishedAt}</span>
                    <span className="rt-source__kind">{SOURCE_KIND[source.type] ?? source.type}</span>
                    <span className="rt-source__id">{source.id}</span>
                    <ArrowUpRight size={12} aria-hidden="true" />
                  </span>
                  <strong className="rt-source__title">{source.title}</strong>
                  <span className="rt-source__pub">{source.publisher}</span>
                </a>
              ))}
            </div>
          </details>
        </div>
      </section>

      <section className="rt-cta" aria-labelledby="rt-cta-title">
        <div className="rt-shell rt-cta__inner">
          <div>
            <p className="eyebrow eyebrow--gold">红门朝圣 · 自动游览</p>
            <h2 id="rt-cta-title">选好路线，就沿红门御道走一遍</h2>
            <p>
              {'从岱庙出发，沿 26 站红门御道到日观峰，最后乘中天门索道下山——自动游览把这条 9.5 公里的经典御道，串成一段可暂停、可拖动的行程。'}
            </p>
          </div>
          <div className="rt-cta__actions">
            <a className="btn btn--gold" href="#/tour">
              进入红门朝圣自动游览
              <ArrowRight size={15} aria-hidden="true" />
            </a>
            <a className="btn btn--ghost" href="#/">
              回到泰山世界
            </a>
          </div>
        </div>
      </section>
    </main>
  )
}

export default RoutesPage
