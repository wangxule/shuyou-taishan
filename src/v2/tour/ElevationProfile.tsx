import { useMemo } from 'react'
import type { CenterlineRuntime, TourChapter, TourSection, TourStop } from './types'

export interface ElevationProfileProps {
  centerline: CenterlineRuntime
  chapters: TourChapter[]
  sections: TourSection[]
  stops: TourStop[]
  totalDurationSec: number
  now: number
  distance: number
  elevation: number
  /** Called with a time in seconds (0..totalDurationSec) when the range is dragged. */
  onSeekTime: (seconds: number) => void
  onScrubStart: () => void
  onScrubEnd: () => void
}

const W = 1000
const H = 104
const TOP = 9
const BOTTOM = 92

/** Centerline elevation profile with 26 stop ticks and a draggable time scrubber. */
export function ElevationProfile({
  centerline,
  chapters,
  sections,
  stops,
  totalDurationSec,
  now,
  distance,
  elevation,
  onSeekTime,
  onScrubStart,
  onScrubEnd,
}: ElevationProfileProps) {
  const totalM = centerline.totalM
  const minElev = centerline.minElevationM
  const maxElev = centerline.maxElevationM
  const span = Math.max(1, maxElev - minElev)
  const xFor = (distM: number) => (Math.min(1, Math.max(0, distM / Math.max(1, totalM))) * W).toFixed(1)
  const yFor = (elev: number) => (TOP + (1 - (elev - minElev) / span) * (BOTTOM - TOP)).toFixed(1)

  const paths = useMemo(() => {
    const line: string[] = []
    const { points, cumulative } = centerline
    for (let i = 0; i < points.length; i++) {
      const x = (cumulative[i] / Math.max(1, totalM)) * W
      const y = TOP + (1 - (points[i][1] - minElev) / span) * (BOTTOM - TOP)
      line.push((i === 0 ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1))
    }
    const linePath = line.join(' ')
    const areaPath = linePath + ' L ' + W + ' ' + H + ' L 0 ' + H + ' Z'
    return { linePath, areaPath }
  }, [centerline, minElev, span, totalM])

  const gridElevations = [500, 1000, 1500].filter((value) => value > minElev && value < maxElev)
  const total = Math.max(1, totalDurationSec)
  const safeNow = Math.min(total, Math.max(0, now))
  const cursorPct = Math.min(100, Math.max(0, (distance / Math.max(1, totalM)) * 100))
  const cursorTop = Math.min(100, Math.max(0, ((TOP + (1 - (elevation - minElev) / span) * (BOTTOM - TOP)) / H) * 100))

  return (
    <div className="tour-profile">
      <div className="tour-profile__band" aria-hidden="true">
        {chapters.map((chapter) => {
          const width = ((chapter.toDistM - chapter.fromDistM) / Math.max(1, totalM)) * 100
          return (
            <span
              key={chapter.id}
              className={'tour-profile__banditem tour-profile__banditem--' + chapter.id}
              style={{ width: Math.max(0, width) + '%' }}
            >
              <i>{String(chapter.order).padStart(2, '0')}</i>
              {chapter.name}
            </span>
          )
        })}
      </div>
      <div className="tour-profile__chart">
        <svg viewBox={'0 0 ' + W + ' ' + H} preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id="tour-elev-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#e3bf80" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#e3bf80" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {chapters.map((chapter, index) => (
            <rect
              key={chapter.id}
              x={Number(xFor(chapter.fromDistM))}
              y={0}
              width={Math.max(0, Number(xFor(chapter.toDistM)) - Number(xFor(chapter.fromDistM)))}
              height={H}
              fill={index % 2 === 0 ? 'rgba(240, 232, 215, 0.035)' : 'rgba(0, 0, 0, 0)'}
            />
          ))}
          {gridElevations.map((value) => (
            <line key={value} x1={0} x2={W} y1={yFor(value)} y2={yFor(value)} stroke="rgba(240, 232, 215, 0.11)" strokeWidth={1} strokeDasharray="2 5" vectorEffect="non-scaling-stroke" />
          ))}
          {sections.map((section) => {
            if (section.fromDistM === undefined || section.toDistM === undefined) return null
            const x1 = Number(xFor(section.fromDistM))
            const x2 = Number(xFor(section.toDistM))
            return (
              <rect key={section.id} x={x1} y={TOP - 4} width={Math.max(0, x2 - x1)} height={BOTTOM - TOP + 8} fill="rgba(189, 72, 45, 0.13)" stroke="rgba(227, 191, 128, 0.3)" strokeWidth={0.7} vectorEffect="non-scaling-stroke" />
            )
          })}
          <path d={paths.areaPath} fill="url(#tour-elev-fill)" />
          <path d={paths.linePath} fill="none" stroke="#e8c98f" strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          {stops.map((stop) => (
            <line key={stop.id} x1={xFor(stop.distM)} x2={xFor(stop.distM)} y1={H - 7} y2={H - 1} stroke="rgba(240, 232, 215, 0.55)" strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        <span className="tour-profile__stem" style={{ left: cursorPct + '%' }} aria-hidden="true" />
        <span className="tour-profile__dot" style={{ left: cursorPct + '%', top: cursorTop + '%' }} aria-hidden="true" />
        <input
          className="tour-profile__range"
          type="range"
          min={0}
          max={totalDurationSec}
          step={0.1}
          value={safeNow}
          aria-label="游览进度"
          aria-valuetext={Math.floor(safeNow) + ' 秒'}
          onChange={(event) => onSeekTime(Number(event.currentTarget.value))}
          onPointerDown={onScrubStart}
          onPointerUp={onScrubEnd}
          onPointerCancel={onScrubEnd}
        />
      </div>
      <div className="tour-profile__foot" aria-hidden="true">
        <span>海拔 {Math.round(minElev)} m</span>
        <span className="tour-profile__legend"><i className="tour-profile__swatch tour-profile__swatch--bend" /> 十八盘三段</span>
        <span>{Math.round(maxElev)} m</span>
      </div>
    </div>
  )
}
