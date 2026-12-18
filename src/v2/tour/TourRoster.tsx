import type { TourData, TourStop } from './types'

export interface TourRosterProps {
  tour: TourData
  /** Stop highlighted as the current target (dwell stop, upcoming walk stop, or null). */
  activeStopId: string | null
  onJump: (stop: TourStop) => void
}

/** Four chapters, 26 clickable stops: the accessible index that doubles as chapter navigation. */
export function TourRoster({ tour, activeStopId, onJump }: TourRosterProps) {
  const byId = new Map(tour.stops.map((stop) => [stop.id, stop]))
  const activeChapterId = activeStopId ? byId.get(activeStopId)?.chapterId ?? null : null
  return (
    <div className="tour-roster">
      <header className="tour-roster__head">
        <p className="eyebrow">ROUTE INDEX · 行程</p>
        <p className="tour-roster__count">{tour.chapters.length} 章 · {tour.stops.length} 站</p>
      </header>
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
                  return (
                    <button
                      key={stop.id}
                      type="button"
                      className={'tour-roster__stop' + (isActive ? ' is-active' : '')}
                      aria-current={isActive ? 'true' : undefined}
                      onClick={() => onJump(stop)}
                      title={'第 ' + stop.order + ' 站 · ' + stop.name + ' · 海拔 ' + Math.round(stop.elevationM) + ' m'}
                    >
                      <span className="tour-roster__order">{String(stop.order).padStart(2, '0')}</span>
                      <span className="tour-roster__sname">{stop.name}</span>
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
