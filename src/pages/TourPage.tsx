import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowRight, ArrowUpRight, CableCar, Clock, Footprints, Mountain } from 'lucide-react'
import { asset } from '../lib/asset'
import { useJson } from '../lib/useJson'
import { fmtInt } from '../v2/data'
import { buildCenterlineRuntime } from '../v2/tour/centerline'
import { chapterBlurb } from '../v2/tour/copy'
import { TourPlayer } from '../v2/tour/TourPlayer'
import type { TourData, TourStop } from '../v2/tour/types'
import { useV2Data } from '../v2/useV2Data'

export interface TourPageProps {
  initialStopId?: string | null
  initialT?: number | null
}

function fmtDuration(totalSec: number): string {
  const whole = Math.max(0, Math.round(totalSec))
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0')
}

const METHOD_CARDS: Array<{ no: string; title: string; body: string; mono?: string }> = [
  {
    no: '01',
    title: '中心线 · 873 点',
    body: '从岱庙中轴到日观峰·拱北石，按 OSM 走线量测 10.41 km（含经石峪支线约 665 m）；官方口径 9.5 km、7,863 级台阶并存。去支线主线约 9.75 km，与官方相差 −0.5%。走线量测不是官方测绘，差值如实保留。',
    mono: '红门御道中心线 · 873 点 · 10.41 km',
  },
  {
    no: '02',
    title: '时间 · 1× 全程 14:24',
    body: '1× 是压缩后的游览节奏，不是真实步行时间：走线按章节 32 / 23 / 17.5 / 14.5 m/s 推进，十八盘三段降到 10 / 6.5 / 4.5 m/s；26 站停靠共 247 秒。速度按钮 0.5× / 1× / 2× 等比缩放，索道动画固定 36 秒。',
    mono: '行程时间线 · 57 个 beat · 864 秒',
  },
  {
    no: '03',
    title: '海拔 · 154 → 1,534 m',
    body: '屏幕上的海拔与剖面始终取中心线高程（控制点 + 0.2×DEM 残差）。行走相机以 max(中心线, DEM 网格) 的平滑包络 + 1.65 m 徒步眼高 + 0.55 m 网格安全余量为基准，再沿路线后移 16 m、抬高 5.5 m 作追随视角——46 m 网格下 1.65 m 眼高会被单个三角面挡住。DEM 个别路段最高比中心线高约 54 m，平滑后不穿模、不跳变。',
    mono: 'max(centerlineY, sampledTerrainY) + 1.65 m',
  },
  {
    no: '04',
    title: '精雕 · 26 站 53 机位',
    body: '停靠段直接加载该站 1:1 GLB，并切到其 layout 机位（hero / detail / interior 等，全山共 53 个）。进入时只取当前站与下一站，切换停靠即释放上一站的 GLB；首次进入不会一次加载 26 个模型。',
    mono: '各站 layout · cameras[] · 53 个机位',
  },
  {
    no: '05',
    title: '索道 · 中天门索道下山',
    body: '走完 26 站后，动画沿中天门索道真实 OSM 几何从月觀峰索道站下行至中天门索道站：OSM 量测 2,024 m，官方全长 2,078 m；动画 36 秒，官方单程约 8–15 分钟。吊厢、塔架与速度均为演示示意。',
    mono: '中天门索道 · OSM aerialway 几何',
  },
]

/** #/tour — 红门朝圣: 1:1 walk + 26 GLB dwell stops + Zhongtianmen cableway finale. */
export function TourPage({ initialStopId = null, initialT = null }: TourPageProps) {
  const data = useV2Data()
  const tourState = useJson<TourData>(asset('v2/data/tours/hongmen.json'))
  const centerlineState = useJson<unknown>(asset('v2/data/geo/hongmen-centerline.json'))
  const [seekRequest, setSeekRequest] = useState<{ stopId: string; seq: number } | null>(null)
  const seqRef = useRef(0)
  const didAutoScroll = useRef(false)

  const tour = tourState.data
  const centerline = useMemo(() => {
    if (!data.world || !data.terrain || !centerlineState.data) return null
    return buildCenterlineRuntime(centerlineState.data, data.world, data.terrain, data.terrainCorners)
  }, [data.world, data.terrain, data.terrainCorners, centerlineState.data])

  const ready = Boolean(tour && centerline && data.world && data.terrain)
  const loadError = data.error || tourState.error || centerlineState.error

  // A deep link (#/tour?stop=… or #/tour?t=…) lands on the player, not the hero.
  useEffect(() => {
    if (!ready || didAutoScroll.current) return
    didAutoScroll.current = true
    if (initialStopId || (initialT !== null && Number.isFinite(initialT))) {
      window.requestAnimationFrame(() => {
        document.getElementById('tour-player')?.scrollIntoView({ block: 'start', behavior: 'auto' })
      })
    }
  }, [ready, initialStopId, initialT])

  const stopById = useMemo(() => {
    const map = new Map<string, TourStop>()
    if (tour) for (const stop of tour.stops) map.set(stop.id, stop)
    return map
  }, [tour])

  const jumpFromPage = (stopId: string) => {
    seqRef.current += 1
    setSeekRequest({ stopId, seq: seqRef.current })
    window.requestAnimationFrame(() => {
      document.getElementById('tour-player')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  const scrollToPlayer = () => {
    document.getElementById('tour-player')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const lineKm = tour ? tour.centerline.lengthM / 1000 : 10.41
  const officialKm = tour ? (tour.centerline.officialLengthM ?? 9500) / 1000 : 9.5
  const steps = tour?.centerline.officialSteps ?? 7863
  const elevMin = tour?.centerline.elevationMinM ?? 154
  const elevMax = tour?.centerline.elevationMaxM ?? 1534
  const cameraCount = typeof tour?.stats?.cameraCount === 'number' ? (tour.stats.cameraCount as number) : 53
  const totalSec = tour?.totalDurationSec ?? 864

  return (
    <main className="tour-page">
      <header className="tour-hero">
        <div className="tour-hero__bg" aria-hidden="true" />
        <div className="tour-hero__inner">
          <div className="tour-hero__copy">
            <p className="eyebrow eyebrow--gold">
              <span className="eyebrow__line" />HONGMEN PILGRIMAGE · 红门朝圣
            </p>
            <h1>
              红门朝圣<span>一步一景，走到日观峰。</span>
            </h1>
            <p className="tour-hero__lede">
              从岱庙中轴出发，沿 873 点 1:1 中心线，一站一停：26 站精雕在途中依次亮起，十八盘三段放慢脚步，最后由中天门索道下山。
            </p>
            <div className="tour-hero__actions">
              <button type="button" className="btn btn--gold" onClick={scrollToPlayer}>
                开始游览 <ArrowDown size={15} />
              </button>
              <a className="btn btn--ghost" href="#/routes">
                全山路线 <ArrowUpRight size={14} />
              </a>
            </div>
          </div>
          <dl className="tour-hero__stats" aria-label="红门朝圣数据概览">
            <div>
              <dt>中心线量测</dt>
              <dd>{lineKm.toFixed(2)}<small> km</small></dd>
              <span>官方 {officialKm} km · {fmtInt(steps)} 级台阶</span>
            </div>
            <div>
              <dt>二十六站</dt>
              <dd>{tour?.stops.length ?? 26}<small> 站 · 四章</small></dd>
              <span>{cameraCount} 个 1:1 机位</span>
            </div>
            <div>
              <dt>海拔</dt>
              <dd>{fmtInt(elevMin)}<small> → </small>{fmtInt(elevMax)}<small> m</small></dd>
              <span>垂直夸张 1.00×</span>
            </div>
            <div>
              <dt>1× 全程</dt>
              <dd>{fmtDuration(totalSec)}</dd>
              <span>0.5× / 1× / 2× 可调</span>
            </div>
          </dl>
        </div>
      </header>

      {ready && tour && centerline && data.world && data.terrain ? (
        <TourPlayer
          tour={tour}
          centerline={centerline}
          world={data.world}
          terrain={data.terrain}
          terrainCorners={data.terrainCorners}
          initialStopId={initialStopId}
          initialT={initialT}
          seekRequest={seekRequest}
        />
      ) : loadError ? (
        <section id="tour-player" className="tour-loading tour-loading--error" role="alert">
          <p className="eyebrow eyebrow--gold">LOAD ERROR</p>
          <h2>红门朝圣的数据未能载入</h2>
          <p>{loadError}</p>
          <button type="button" className="btn btn--ghost" onClick={() => window.location.reload()}>
            重新载入
          </button>
        </section>
      ) : (
        <section id="tour-player" className="tour-loading" aria-busy="true" role="status">
          <span className="v2-pview__spinner" aria-hidden="true" />
          <p className="eyebrow eyebrow--gold">LOADING THE PILGRIMAGE</p>
          <h2>正在装载 1:1 山世界、中心线与 26 站行程…</h2>
          <p>首次进入只预取岱庙与岱宗坊两站精雕，其余按停靠相邻预取。</p>
        </section>
      )}

      <section className="tour-chapters" id="tour-chapters" aria-labelledby="tour-chapters-title">
        <div className="tour-shell">
          <header className="tour-sechead">
            <div>
              <p className="eyebrow eyebrow--gold">
                <span className="eyebrow__line" />FOUR CHAPTERS · 四章二十六站
              </p>
              <h2 id="tour-chapters-title">四章，二十六站，一条御道</h2>
            </div>
            <p className="tour-sechead__lede">
              按红门御道行进顺序分四章：山麓、红门幽境、中天云梯、岱顶天街。点任意一站，直接跳到播放器里的该站停靠；点站名右侧的小标，也能进入该站 1:1 精雕检视台。
            </p>
          </header>

          {tour ? (
            <div className="tour-chaptergrid">
              {tour.chapters.map((chapter) => (
                <article key={chapter.id} className={'tour-chaptercard tour-chaptercard--' + chapter.id}>
                  <header className="tour-chaptercard__head">
                    <span className="tour-chaptercard__no">{String(chapter.order).padStart(2, '0')}</span>
                    <div>
                      <h3>{chapter.name}</h3>
                      <p>
                        {(chapter.fromDistM / 1000).toFixed(2)}–{(chapter.toDistM / 1000).toFixed(2)} km · {chapter.stopIds.length} 站
                      </p>
                    </div>
                  </header>
                  <p className="tour-chaptercard__blurb">{chapterBlurb(chapter.id)}</p>
                  <ol className="tour-chaptercard__stops">
                    {chapter.stopIds.map((id) => {
                      const stop = stopById.get(id)
                      if (!stop) return null
                      return (
                        <li key={id}>
                          <a
                            className="tour-chaptercard__stop"
                            href={'#/tour?stop=' + id}
                            onClick={() => jumpFromPage(id)}
                          >
                            <span className="tour-chaptercard__order">{String(stop.order).padStart(2, '0')}</span>
                            <span className="tour-chaptercard__stopname">{stop.name}</span>
                            <span className="tour-chaptercard__elev">{Math.round(stop.elevationM)} m</span>
                          </a>
                          <a className="tour-chaptercard__pilot" href={'#/pilot/' + id} title={'进入 ' + stop.name + ' 1:1 精雕检视台'} aria-label={'进入 ' + stop.name + ' 1:1 精雕检视台'}>
                            <ArrowUpRight size={12} />
                          </a>
                        </li>
                      )
                    })}
                  </ol>
                </article>
              ))}
            </div>
          ) : (
            <p className="tour-chapters__pending" role="status">行程数据载入后显示四章索引…</p>
          )}
        </div>
      </section>

      <section className="tour-method" id="tour-method" aria-labelledby="tour-method-title">
        <div className="tour-shell">
          <header className="tour-sechead">
            <div>
              <p className="eyebrow eyebrow--gold">
                <span className="eyebrow__line" />METHOD &amp; SOURCES · 数据与方法
              </p>
              <h2 id="tour-method-title">一段可复核的行走</h2>
            </div>
            <p className="tour-sechead__lede">
              中心线、海拔、时间线与 53 个机位都来自可复查的数据文件。下面写明哪些被压缩、哪些没有——以及它们各自的口径。
            </p>
          </header>

          <div className="tour-method__grid">
            {METHOD_CARDS.map((card) => (
              <article key={card.no} className="tour-method__card">
                <span className="tour-method__no">{card.no}</span>
                <h3>{card.title}</h3>
                <p>{card.body}</p>
                {card.mono && <p className="tour-method__mono">{card.mono}</p>}
              </article>
            ))}
          </div>

          <div className="tour-method__source">
            <div>
              <p className="eyebrow">SOURCES · 数据来源</p>
              <p>
                线路与站点：data/stops.json · landmarks.seed.json · routes.json（官方快照 {tour?.source?.officialSnapshot as string ?? '2026-04-29'}）。
                走线几何：© OpenStreetMap contributors, ODbL 1.0。地形：data/terrain/heightmap.bin（512 × 512，约 46 m 格距）。索道：OSM 空中索道几何 + 泰山索道官网口径。
              </p>
              <p className="tour-method__fine">
                数据生成于 {tour?.source?.generatedAt as string ?? '2026-12-18'}。本页为开源数字文旅演示，不是测绘产品，也不代表景区实时开放与运行状态；出行请以景区当日公告为准。
              </p>
            </div>
            <div className="tour-method__links">
              <a className="tour-explore" href="#/routes">
                <span className="tour-explore__icon"><Mountain size={18} /></span>
                <span><strong>全山路线</strong><small>7 条官方线路 · 3 条索道 · 10 个组合</small></span>
                <ArrowRight size={14} />
              </a>
              <a className="tour-explore" href="#/atlas">
                <span className="tour-explore__icon"><Footprints size={18} /></span>
                <span><strong>26 站景点志</strong><small>每站的故事、看点与到访提示</small></span>
                <ArrowRight size={14} />
              </a>
              <a className="tour-explore" href="#/making">
                <span className="tour-explore__icon"><CableCar size={18} /></span>
                <span><strong>模型档案</strong><small>1:1 精雕的尺度、面数与制作记录</small></span>
                <ArrowRight size={14} />
              </a>
              <a className="tour-explore" href="#/">
                <span className="tour-explore__icon"><Clock size={18} /></span>
                <span><strong>泰山世界</strong><small>1:1 DEM 全山地形与 26 站检视台</small></span>
                <ArrowRight size={14} />
              </a>
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}
