import { useMemo } from 'react'
import { withDistances } from '../lib/geo'
import type { Stop } from '../types'

interface ElevationProfileProps {
  stops: Stop[]
  selectedId: string | null
  onSelect: (id: string) => void
}

export function ElevationProfile({ stops, selectedId, onSelect }: ElevationProfileProps) {
  const points = useMemo(() => withDistances(stops), [stops])
  const W = 760
  const H = 128
  const left = 38
  const right = 20
  const top = 18
  const bottom = 26
  const maxKm = Math.max(10, Math.ceil((points[points.length - 1]?.distanceKm || 9.5) * 2) / 2)
  const maxAlt = 1600
  const x = (km: number) => left + (km / maxKm) * (W - left - right)
  const y = (alt: number) => H - bottom - (alt / maxAlt) * (H - top - bottom)
  const linePath = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${x(point.distanceKm).toFixed(1)} ${y(point.altitude_m).toFixed(1)}`).join(' ')
  const areaPath = `${linePath} L ${x(points[points.length - 1]?.distanceKm || 0).toFixed(1)} ${H - bottom} L ${left} ${H - bottom} Z`
  const selected = points.find((point) => point.id === selectedId)
  const chapters = ['山麓', '红门幽境', '中天云梯', '岱顶天街']
  const chapterStart = chapters.map((chapter) => points.find((point) => point.chapter === chapter)).filter(Boolean)

  return (
    <div className="elevation" aria-label="红门御道海拔剖面">
      <div className="elevation__head">
        <span className="elevation__title">海拔剖面 <small>ELEVATION PROFILE</small></span>
        <span className="elevation__current">{selected ? `${selected.name} · ${selected.altitude_m} m` : `全线 ${Math.round(points[points.length - 1]?.altitude_m || 1532)} m`}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`从${points[0]?.name || '岱庙'}到${points[points.length - 1]?.name || '日观峰'}的海拔变化`} preserveAspectRatio="none">
        <defs>
          <linearGradient id="elevFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e7c382" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#e7c382" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="elevStroke" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#7eab98" />
            <stop offset="65%" stopColor="#e1b76d" />
            <stop offset="100%" stopColor="#e37b4f" />
          </linearGradient>
        </defs>
        {[0, 500, 1000, 1500].map((alt) => (
          <g key={alt}>
            <line x1={left} x2={W - right} y1={y(alt)} y2={y(alt)} stroke="rgba(241,234,219,0.13)" strokeDasharray="2 5" />
            <text x={left - 8} y={y(alt) + 3} textAnchor="end" className="elevation__tick">{alt}</text>
          </g>
        ))}
        {[0, 2.5, 5, 7.5, 10].filter((km) => km <= maxKm).map((km) => (
          <text key={km} x={x(km)} y={H - 8} textAnchor="middle" className="elevation__tick">{km === 0 ? '0 km' : km}</text>
        ))}
        {chapterStart.map((point) => point && (
          <g key={point.chapter}>
            <line x1={x(point.distanceKm)} x2={x(point.distanceKm)} y1={top - 6} y2={H - bottom} stroke="rgba(241,234,219,0.09)" strokeDasharray="1 4" />
            <text x={x(point.distanceKm) + 5} y={top - 7} className="elevation__chapter">{point.chapter}</text>
          </g>
        ))}
        <path d={areaPath} fill="url(#elevFill)" />
        <path d={linePath} fill="none" stroke="url(#elevStroke)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        {points.map((point) => {
          const active = point.id === selectedId
          return (
            <g key={point.id} className={'elevation__dot-group' + (active ? ' is-active' : '')} onClick={() => onSelect(point.id)}>
              <circle cx={x(point.distanceKm)} cy={y(point.altitude_m)} r={active ? 10 : 8} fill="transparent" />
              <circle cx={x(point.distanceKm)} cy={y(point.altitude_m)} r={active ? 4.3 : 2.5} fill={active ? '#f3d18c' : '#b5c7b7'} stroke={active ? '#0d1618' : 'none'} strokeWidth="1.2" />
              <title>{point.name} · {point.altitude_m} m</title>
            </g>
          )
        })}
        {selected && (
          <g pointerEvents="none">
            <line x1={x(selected.distanceKm)} x2={x(selected.distanceKm)} y1={y(selected.altitude_m)} y2={H - bottom} stroke="#e7c382" strokeDasharray="2 4" strokeOpacity="0.7" />
            <text x={Math.min(x(selected.distanceKm) + 8, W - 90)} y={Math.max(y(selected.altitude_m) - 9, 13)} className="elevation__active-label">{selected.name}</text>
          </g>
        )}
      </svg>
    </div>
  )
}
