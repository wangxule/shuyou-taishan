import { ArrowUpRight, CableCar, RotateCcw } from 'lucide-react'
import { fmtInt } from '../data'
import type { TourBeat, TourBeatType, TourData, TourStop } from './types'

export interface TourNarrationProps {
  phase: TourBeatType
  tour: TourData
  beat: TourBeat
  /** Dwell stop (only for phase === 'dwell'). */
  stop: TourStop | null
  /** Walk target (only for phase === 'walk'). */
  toStop: TourStop | null
  fromStop: TourStop | null
  now: number
  speed: number
  onReplay: () => void
}

function statNumber(tour: TourData, key: string): number | null {
  const value = tour.stats?.[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function stopById(tour: TourData, id: string | undefined): TourStop | null {
  if (!id) return null
  return tour.stops.find((stop) => stop.id === id) ?? null
}

/** The "now" panel beside the stage: narration, chapter context and stop details. */
export function TourNarration({ phase, tour, beat, stop, toStop, fromStop, now, speed, onReplay }: TourNarrationProps) {
  const total = tour.totalDurationSec
  const centerline = tour.centerline

  if (phase === 'dwell' && stop) {
    const chapterOrder = tour.chapters.find((chapter) => chapter.id === stop.chapterId)?.order ?? 0
    return (
      <div className="tour-now tour-now--dwell">
        <p className="tour-now__kicker">
          <span className="tour-now__step">第 {String(stop.order).padStart(2, '0')} / {String(tour.stops.length).padStart(2, '0')} 站</span>
          <span>第 {chapterOrder} 章 · {stop.chapter}</span>
          {stop.type && <span>{stop.type}</span>}
        </p>
        <h2 className="tour-now__name">{stop.name}</h2>
        <p className="tour-now__lede">{stop.narration.lede}</p>
        {stop.narration.points.length > 0 && (
          <ul className="tour-now__points">
            {stop.narration.points.map((point, index) => (
              <li key={index}>{point}</li>
            ))}
          </ul>
        )}
        {stop.narration.quote && <blockquote className="tour-now__quote">{stop.narration.quote}</blockquote>}
        <dl className="tour-now__meta">
          <div><dt>海拔</dt><dd>{fmtInt(stop.elevationM)} m</dd></div>
          <div><dt>累计里程</dt><dd>{(stop.distM / 1000).toFixed(2)} km</dd></div>
          <div><dt>停靠</dt><dd>{stop.dwellSec} 秒</dd></div>
          <div><dt>机位</dt><dd>{stop.cameras.length} 个</dd></div>
        </dl>
        <a className="btn btn--ghost btn--small tour-now__cta" href={'#/pilot/' + stop.id}>
          进入 1:1 精雕检视台 <ArrowUpRight size={13} />
        </a>
      </div>
    )
  }

  if (phase === 'walk' && toStop) {
    const from = fromStop ?? toStop
    const span = Math.max(0.001, beat.t1 - beat.t0)
    const fraction = Math.min(1, Math.max(0, (now - beat.t0) / span))
    const distStart = beat.distStart ?? from.distM
    const distEnd = beat.distEnd ?? toStop.distM
    const distance = distStart + (distEnd - distStart) * fraction
    const remaining = Math.max(0, distEnd - distance)
    const eta = Math.max(0, Math.ceil((beat.t1 - now) / Math.max(0.5, speed)))
    const section = beat.sectionId ? tour.sections.find((item) => item.id === beat.sectionId) ?? null : null
    const climb = Math.round((beat.elevEndM ?? toStop.elevationM) - (beat.elevStartM ?? from.elevationM))
    return (
      <div className="tour-now tour-now--walk">
        <p className="tour-now__kicker">
          <span className="tour-now__step">行走中</span>
          <span>{from.name} → {toStop.name}</span>
        </p>
        <h2 className="tour-now__name">前往 {toStop.name}</h2>
        <p className="tour-now__lede">{toStop.narration.lede}</p>
        {section && (
          <div className="tour-now__section">
            <p className="eyebrow eyebrow--gold">十八盘 · {section.name}</p>
            <p>
              长 {section.lengthM ?? '—'} m · 升 {section.riseM ?? '—'} m · {fmtInt(section.stepsOfficial)} 级台阶 · 播放 {section.durationSec ?? '—'} 秒
            </p>
          </div>
        )}
        <dl className="tour-now__meta tour-now__meta--walk">
          <div><dt>距 {toStop.name}</dt><dd>{fmtInt(remaining)} <small>m</small></dd></div>
          <div><dt>预计抵达</dt><dd>{eta} <small>秒</small></dd></div>
          <div><dt>本段爬升</dt><dd>{climb >= 0 ? '+' : ''}{climb} <small>m</small></dd></div>
        </dl>
        <p className="tour-now__hint">本段走完即自动停靠 {toStop.name}，切换该站 1:1 精雕机位。</p>
      </div>
    )
  }

  if (phase === 'cableway') {
    const cable = tour.cableway
    const from = cable?.fromStationInfo?.name ?? cable?.fromStation ?? '月觀峰索道站'
    const to = cable?.toStationInfo?.name ?? cable?.toStation ?? '中天门索道站'
    const fromElev = cable?.fromStationInfo?.endpointElevationM
    const toElev = cable?.toStationInfo?.endpointElevationM
    return (
      <div className="tour-now tour-now--cable">
        <p className="tour-now__kicker">
          <span className="tour-now__step">下山</span>
          <span>{cable?.name ?? '中天门索道'}</span>
        </p>
        <h2 className="tour-now__name">{cable?.name ?? '中天门索道'}<CableCar size={20} aria-hidden="true" /></h2>
        <p className="tour-now__lede">
          从 {from} 乘缆车下至 {to}。索道段以 {cable?.animationSec ?? 36} 秒动画压缩呈现；官方口径单程约 {cable?.officialDurationText ?? '8–15 分钟'}。
        </p>
        <dl className="tour-now__meta tour-now__meta--cable">
          <div><dt>线路长度</dt><dd>{fmtInt(cable?.lengthM)} <small>m</small><em>OSM 量测</em></dd></div>
          <div><dt>官方全长</dt><dd>{fmtInt(cable?.officialLengthM)} <small>m</small></dd></div>
          <div><dt>起讫</dt><dd>{from} → {to}</dd></div>
          <div><dt>高差</dt><dd>{fmtInt(fromElev)} → {fmtInt(toElev)} <small>m</small></dd></div>
        </dl>
        <p className="tour-now__hint">
          动画依据 OpenStreetMap 空中索道几何（© OpenStreetMap contributors, ODbL 1.0）制作，吊厢、塔架与运行速度均为演示用示意，不代表实际运行。
        </p>
        <a className="btn btn--ghost btn--small tour-now__cta" href="#/routes">查看全山路线与索道信息 <ArrowUpRight size={13} /></a>
      </div>
    )
  }

  if (phase === 'outro') {
    const lastStop = stopById(tour, tour.stops[tour.stops.length - 1]?.id)
    return (
      <div className="tour-now tour-now--outro">
        <p className="tour-now__kicker"><span className="tour-now__step">尾声</span><span>岱顶之后</span></p>
        <h2 className="tour-now__name">行程完成</h2>
        <p className="tour-now__lede">
          从岱庙中轴到日观峰，再乘中天门索道下山：{tour.stops.length} 站精雕、{(centerline.lengthM / 1000).toFixed(2)} km 中心线、海拔 {fmtInt(centerline.elevationMinM ?? 154)} → {fmtInt(centerline.elevationMaxM ?? 1534)} m。
        </p>
        <dl className="tour-now__meta">
          <div><dt>全程时长</dt><dd>{Math.floor(total / 60)} 分 {total % 60} 秒</dd></div>
          <div><dt>停靠</dt><dd>{tour.stops.length} 站 · {statNumber(tour, 'cameraCount') ?? '—'} 个机位</dd></div>
          <div><dt>官方里程</dt><dd>{(centerline.officialLengthM ?? 9500) / 1000} km</dd></div>
          <div><dt>台阶</dt><dd>{fmtInt(centerline.officialSteps)} 级</dd></div>
        </dl>
        <div className="tour-now__actions">
          <button type="button" className="btn btn--gold btn--small" onClick={onReplay}>
            <RotateCcw size={13} /> 再走一遍
          </button>
          <a className="btn btn--ghost btn--small" href="#/routes">全山路线 <ArrowUpRight size={13} /></a>
          {lastStop && <a className="btn btn--ghost btn--small" href={'#/pilot/' + lastStop.id}>日观峰精雕 <ArrowUpRight size={13} /></a>}
        </div>
      </div>
    )
  }

  // intro (or fallback)
  return (
    <div className="tour-now tour-now--intro">
      <p className="tour-now__kicker"><span className="tour-now__step">序</span><span>岱庙 · 出发</span></p>
      <h2 className="tour-now__name">红门朝圣</h2>
      <p className="tour-now__lede">{tour.description}</p>
      <dl className="tour-now__meta">
        <div><dt>中心线</dt><dd>{(centerline.lengthM / 1000).toFixed(2)} <small>km</small></dd></div>
        <div><dt>官方里程</dt><dd>{(centerline.officialLengthM ?? 9500) / 1000} <small>km</small></dd></div>
        <div><dt>海拔</dt><dd>{fmtInt(centerline.elevationMinM ?? 154)} → {fmtInt(centerline.elevationMaxM ?? 1534)} <small>m</small></dd></div>
        <div><dt>停靠</dt><dd>{tour.stops.length} 站 · {statNumber(tour, 'cameraCount') ?? '—'} 机位</dd></div>
      </dl>
      <p className="tour-now__hint">
        自动播放中：行走段沿 873 点 1:1 中心线贴地行进，进站后停靠观看该站 1:1 精雕，最后乘中天门索道下山。随时可暂停、拖动进度或点击任意站点。
      </p>
    </div>
  )
}
