import type { Stop } from '../types'

const EARTH_RADIUS_KM = 6371.0088

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)))
}

export interface StopWithDistance extends Stop {
  distanceKm: number
}

/** Stops with a cumulative distance from the first stop (geodesic straight-line approximation). */
export function withDistances(stops: Stop[]): StopWithDistance[] {
  const ordered = [...stops].sort((a, b) => a.order - b.order)
  let total = 0
  return ordered.map((stop, index) => {
    if (index > 0) total += haversineKm(ordered[index - 1].lat, ordered[index - 1].lon, stop.lat, stop.lon)
    return { ...stop, distanceKm: total }
  })
}
