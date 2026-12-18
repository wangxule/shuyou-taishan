import { ESSENCE_STOP_IDS } from './essence'
import type { TourData, TourStop } from './types'

export interface TourRosterProps {
  tour: TourData
  /** Stop highlighted as the current target (dwell stop, upcoming walk stop, or null). */
  activeStopId: string | null
  onJump: (stop: TourStop) => void
  /** essence = 5 处精华停靠；full = 26 站全山巡礼。 */
  mode?: 'essence' | 'full'
}

/** Four chapters, 26 clickable stops: the accessible index that doubles as chapter navigation. */
export function TourRoster({ tour, activeStopId, onJump, mode = 'full' }: TourRosterProps) {
  const byId = new Map(tour.stops.map((stop) => [stop.id, stop]))
  const activeChapterId = activeStopId ? byId.get(activeStopId)?.chapterId ?? null : null
  return (
    <div className="tour-roster">
      <header className="tour-roster__head">
        <p className="eyebrow">ROUTE INDEX · 行程</p>
        <p className="tour-roster__count">{tour.chapters.length} 章 · {tour.stops.length} 站</p>
      </header>
      <p className="tour-roster__legend">
        {mode === 'essence' ? '● 精华停靠 5 处 · 点其余站点会自动切到「全山 26 站」' : '● 全山 26 站 · 点任意一站停在它的镜头序列'}
      </p>
      <div className="tour-roster__body">
        {tour.chapters.map((chapter) => {
          const isActiveChapter = chapter.id === activeChapterId
          return (
            <section key={chapter.id} className={'tour-roster__chapter' + (isActiveChapter ? ' is-active' : '')}>
              <header className="tour-roster__chapterhead">
                <span className="tour-roster__chapno">{String(chapter.order).padStart(2, '0')}</span>
                <h3>{chapter.name}</h3>
                <span className="tour-roster__chaprange">
                  {(chapter.fromDistM / 1000).toFixed(2)}–{(chapter.toDistM / 1000).toFixed(2)} km
                </span>
              </header>
              <div className="tour-roster__stops">
                {chapter.stopIds.map((id) => {
                  const stop = byId.get(id)
                  if (!stop) return null
                  const isActive = stop.id === activeStopId
                  const isEssence = mode === 'essence' && ESSENCE_STOP_IDS.includes(stop.id)
                  return (
                    <button
                      key={stop.id}
                      type="button"
                      className={'tour-roster__stop' + (isActive ? ' is-active' : '') + (isEssence ? ' is-essence' : '')}
                      aria-current={isActive ? 'true' : undefined}
                      onClick={() => onJump(stop)}
                      title={'第 ' + stop.order + ' 站 · ' + stop.name + ' · 海拔 ' + Math.round(stop.elevationM) + ' m'}
                    >
                      <span className="tour-roster__order">{String(stop.order).padStart(2, '0')}</span>
                      <span className="tour-roster__sname">{stop.name}</span>
                      {isEssence && <span className="tour-roster__key">精华</span>}
                    </button>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
