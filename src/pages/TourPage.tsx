import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowRight, ArrowUpRight, CableCar, Clock, Compass, Footprints, Images, Mountain, Sunrise } from 'lucide-react'
import { asset } from '../lib/asset'
import { useJson } from '../lib/useJson'
import { fmtInt } from '../v2/data'
import { buildCenterlineRuntime } from '../v2/tour/centerline'
import { chapterBlurb } from '../v2/tour/copy'
import { buildEssenceTour, ESSENCE_BUILDING_IDS } from '../v2/tour/essence'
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

const GUIDE_CARDS: Array<{ no: string; title: string; body: string }> = [
  {
    no: '01',
    title: '起于岱庙，止于日观峰',
    body: '从岱庙中轴出发，过岱宗坊、关帝庙、一天门，入红门，经中天门与十八盘直上南天门，再沿天街走到碧霞祠、玉皇顶与日观峰。封禅古建、摩崖题刻、松涛云海，都在这一条路上。',
  },
  {
    no: '02',
    title: '十八盘，慢慢走',
    body: '慢十八盘、不紧不慢又十八盘、紧十八盘——三段石阶愈走愈陡，是全程最费脚力、也最值得抬头多看几眼的一段。想细看，可在「全山 26 站」里用第一人称登阶镜头一路走上去。',
  },
  {
    no: '03',
    title: '什么时候出发',
    body: '红门游览路 24 小时开放（夜间票达到限量阈值时 0:00–5:00 停止入园）。想在山顶看日出，记得提前查好天气；中天门索道 6:00–18:30 运行，走累了可在此换乘索道下山。',
  },
  {
    no: '04',
    title: '带什么、穿什么',
    body: '全程约 9.5 公里、7,863 级台阶，徒步登顶约需 4–6 小时。山顶风大、温差明显，带件外套、饮用水和小食；石阶湿滑时慢行，雨雪结冰天气请以景区临时管控为准。',
  },
]

/** #/tour — 云上朝圣: default essence aerial tour (4 traversable buildings) + optional full 26-stop tour. */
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

  const officialKm = tour ? (tour.centerline.officialLengthM ?? 9500) / 1000 : 9.5
  const lineKm = tour ? tour.centerline.lengthM / 1000 : 10.41
  const steps = tour?.centerline.officialSteps ?? 7863
  const elevMin = tour?.centerline.elevationMinM ?? 154
  const elevMax = tour?.centerline.elevationMaxM ?? 1534
  const totalSec = tour?.totalDurationSec ?? 864
  const essenceTour = useMemo(() => (tour ? buildEssenceTour(tour) : null), [tour])
  const essenceTotalSec = essenceTour?.totalDurationSec ?? 395
  const essenceBuildings = useMemo(() => new Set<string>(ESSENCE_BUILDING_IDS), [])
  // The mode URL param is read straight from the hash (the router passes stop/t only).
  const hashModeRaw = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('mode')
  const initialMode = hashModeRaw === 'essence' || hashModeRaw === 'full' ? hashModeRaw : null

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
              云上朝圣<span>俯瞰一座山，走进四座古建。</span>
            </h1>
            <p className="tour-hero__lede">
              先在云上俯瞰泰山与泰安城——御道、松林、十八盘与岱顶在脚下铺开；再依次走进岱庙、红门宫、南天门与碧霞祠四处可穿越的建筑，穿门入殿，抬头看匾；最后乘中天门索道下山。想逐站看遍 26 站，随时切到「全山 26 站」，或点任意一处景点放大看。
            </p>
            <div className="tour-hero__actions">
              <button type="button" className="btn btn--gold" onClick={scrollToPlayer}>
                开始游览 <ArrowDown size={15} />
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => document.getElementById('tour-picker')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              >
                26 处景点 · 点一处放大看
              </button>
              <a className="btn btn--ghost tour-hero__climb" href="#/tour?stop=shibapan" onClick={() => jumpFromPage('shibapan')}>
                <Footprints size={14} /> 第一人称·登十八盘
              </a>
              <a className="btn btn--ghost" href="#/routes">
                全山路线 <ArrowUpRight size={14} />
              </a>
            </div>
          </div>
          <dl className="tour-hero__stats" aria-label="红门朝圣概览">
            <div>
              <dt>御道里程</dt>
              <dd>{officialKm}<small> km</small></dd>
              <span>山道 {lineKm.toFixed(1)} km（含支线）· {fmtInt(steps)} 级台阶</span>
            </div>
            <div>
              <dt>沿途胜迹</dt>
              <dd>{tour?.stops.length ?? 26}<small> 站 · 四章</small></dd>
              <span>精华停靠 5 处 · 4 处可穿越建筑</span>
            </div>
            <div>
              <dt>海拔</dt>
              <dd>{fmtInt(elevMin)}<small> → </small>{fmtInt(elevMax)}<small> m</small></dd>
              <span>山麓到岱顶</span>
            </div>
            <div>
              <dt>1× 精华</dt>
              <dd>{fmtDuration(essenceTotalSec)}</dd>
              <span>全山 26 站 {fmtDuration(totalSec)}</span>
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
          initialMode={initialMode}
        />
      ) : loadError ? (
        <section id="tour-player" className="tour-loading tour-loading--error" role="alert">
          <p className="eyebrow eyebrow--gold">泰山 · 红门朝圣</p>
          <h2>红门朝圣的行程未能载入</h2>
          <p>{loadError}</p>
          <button type="button" className="btn btn--ghost" onClick={() => window.location.reload()}>
            重新载入
          </button>
        </section>
      ) : (
        <section id="tour-player" className="tour-loading" aria-busy="true" role="status">
          <span className="v2-pview__spinner" aria-hidden="true" />
          <p className="eyebrow eyebrow--gold">TAISHAN · 红门朝圣</p>
          <h2>正在展开从岱庙到日观峰的山水长卷…</h2>
          <p>云海、松涛与山城，马上与您相见。</p>
        </section>
      )}

      <section className="tour-picker" id="tour-picker" aria-labelledby="tour-picker-title">
        <div className="tour-shell">
          <header className="tour-sechead">
            <div>
              <p className="eyebrow eyebrow--gold">
                <span className="eyebrow__line" />SELF-SERVICE · 自助点景
              </p>
              <h2 id="tour-picker-title">26 处景点 · 点一处，放大看</h2>
            </div>
            <p className="tour-sechead__lede">
              不想被行程带着走？点任意一处，镜头就从云上飞向那一站：<strong>4 处可穿越建筑</strong>（岱庙、红门宫、南天门、碧霞祠）带您穿门入殿；其余站点会自动切到「全山 26 站」模式，从那一站开始停靠。想回云上，点播放器上方的「精华 · 云上朝圣」。
            </p>
          </header>
          {tour ? (
            <div className="tour-picker__grid" role="group" aria-label="26 处景点自助点景">
              {tour.stops.map((stop) => {
                const isBuilding = essenceBuildings.has(stop.id)
                return (
                  <button
                    key={stop.id}
                    type="button"
                    className={'tour-pickstop' + (isBuilding ? ' is-key' : '')}
                    onClick={() => jumpFromPage(stop.id)}
                    title={'放大看 ' + stop.name + ' · ' + Math.round(stop.elevationM) + ' m'}
                  >
                    <span className="tour-pickstop__no">{String(stop.order).padStart(2, '0')}</span>
                    <span className="tour-pickstop__body">
                      <strong>{stop.name}</strong>
                      <small>{stop.chapter} · {Math.round(stop.elevationM)} m</small>
                    </span>
                    {isBuilding && <span className="tour-pickstop__tag">可穿越</span>}
                  </button>
                )
              })}
            </div>
          ) : (
            <p className="tour-picker__pending" role="status">行程载入后显示 26 处景点…</p>
          )}
          <p className="tour-picker__hint">
            点选后会滚到播放器并转场：在「精华 · 云上朝圣」里点其余 21 站，会自动切到「全山 26 站」从该站停靠；点 4 处可穿越建筑仍留在精华镜头。当前模式可在播放器上方随时切换。
          </p>
        </div>
      </section>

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
              按红门御道行进顺序分四章：山麓、红门幽境、中天云梯、岱顶天街。点任意一站，镜头就从云上飞向该站（4 处可穿越建筑保持精华镜头，其余自动切到全山 26 站）；点站名右侧的小标，也能走进该站的三维实景。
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
                          <a className="tour-chaptercard__pilot" href={'#/pilot/' + id} title={'走进 ' + stop.name + ' 的三维实景'} aria-label={'走进 ' + stop.name + ' 的三维实景'}>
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
            <p className="tour-chapters__pending" role="status">行程载入后显示四章索引…</p>
          )}
        </div>
      </section>

      <section className="tour-cinecall" aria-labelledby="tour-cinecall-title">
        <div className="tour-shell">
          <div className="tour-cinecall__inner">
            <div className="tour-cinecall__copy">
              <p className="eyebrow eyebrow--gold"><span className="eyebrow__line" />SPECIAL SHOT · 全山特别镜头</p>
              <h2 id="tour-cinecall-title">一步一阶，<em>登十八盘。</em></h2>
              <p>
                想步步登阶？切到「全山 26 站」，或点这里直接落到第 18 站：从「开山」到「南天门」，九段登阶镜头贴着一级级石阶往上走，第一人称步频起伏——抬头是南天门，回头是来路。
              </p>
            </div>
            <div className="tour-cinecall__action">
              <a className="btn btn--gold" href="#/tour?stop=shibapan" onClick={() => jumpFromPage('shibapan')}>
                <Footprints size={15} /> 第一人称·登十八盘
              </a>
              <span>切到全山 26 站 · 第 18 站登阶</span>
            </div>
          </div>
        </div>
      </section>

      <section className="tour-guide" id="tour-guide" aria-labelledby="tour-guide-title">
        <div className="tour-shell">
          <header className="tour-sechead">
            <div>
              <p className="eyebrow eyebrow--gold">
                <span className="eyebrow__line" />TRAVEL NOTES · 行前小笺
              </p>
              <h2 id="tour-guide-title">把一路山水，走成一段记忆</h2>
            </div>
            <p className="tour-sechead__lede">
              红门御道是泰山最经典的人文登山路。动身之前，先读几页行前小笺：什么时候走、路上看什么、该带些什么。
            </p>
          </header>

          <div className="tour-guide__grid">
            {GUIDE_CARDS.map((card) => (
              <article key={card.no} className="tour-guide__card">
                <span className="tour-guide__no">{card.no}</span>
                <div className="tour-guide__copy">
                  <h3>{card.title}</h3>
                  <p>{card.body}</p>
                </div>
              </article>
            ))}
          </div>

          <div className="tour-guide__foot">
            <div className="tour-guide__about">
              <p className="eyebrow eyebrow--gold">ABOUT · 关于这段游览</p>
              <p>
                默认「精华 · 云上朝圣」1× 约 {fmtDuration(essenceTotalSec)}：云上俯瞰泰山与泰安城，只停岱庙、红门宫、南天门、碧霞祠四处可穿越的古建（加日观峰岱顶一瞥），最后由中天门索道下山。想逐站看遍 26 站，可在播放器上方切到「全山 · 26 站」，约 {fmtDuration(totalSec)}；或点「26 处景点」任选一处放大看。自动游览是浓缩的观赏节奏，不是实际登山用时；可随时暂停、拖动进度。
              </p>
              <p className="tour-guide__fine">
                路线与开放信息依据泰山景区 2026-04-29 官方快照；山体影像与实景资料来自公开遥感影像、OpenStreetMap（© OpenStreetMap contributors, ODbL 1.0）与公开影像。本页为开源数字文旅演示，并非官方平台；票务、开放时间与索道运行以景区当日公告为准。
              </p>
            </div>
            <div className="tour-guide__links">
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
              <a className="tour-explore" href="#/media">
                <span className="tour-explore__icon"><Images size={18} /></span>
                <span><strong>影像志</strong><small>走近泰山的山川、古建与四时</small></span>
                <ArrowRight size={14} />
              </a>
              <a className="tour-explore" href="#/">
                <span className="tour-explore__icon"><Compass size={18} /></span>
                <span><strong>泰山世界</strong><small>俯瞰全山与泰安城的卫星实景</small></span>
                <ArrowRight size={14} />
              </a>
            </div>
          </div>

          <div className="tour-guide__ribbon" aria-hidden="true">
            <Sunrise size={16} />
            <span>会当凌绝顶，一览众山小</span>
            <Sunrise size={16} />
          </div>
        </div>
      </section>
    </main>
  )
}
