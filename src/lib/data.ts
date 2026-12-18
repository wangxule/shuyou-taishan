import stopsRaw from '../../data/stops.json'
import routeInfoRaw from '../../data/route-info.json'
import mediaRaw from '../../data/media.json'
import modelMetaRaw from '../../data/model-meta.json'
import { withDistances } from './geo'
import type { MediaData, MediaImage, MediaVideo, ModelMeta, RouteInfo, Stop } from '../types'

function cleanPath(path: unknown): string | null {
  if (typeof path !== 'string' || !path.trim()) return null
  return path.trim().replace(/^\/+/, '')
}

const rawStops = Array.isArray(stopsRaw) ? (stopsRaw as Stop[]) : ((stopsRaw as { stops?: Stop[] }).stops || [])

const rawMedia = mediaRaw as Partial<MediaData> & { images?: MediaImage[]; videos?: MediaVideo[] }

export const media: MediaData = {
  ...rawMedia,
  images: (rawMedia.images || []).map((image) => ({
    ...image,
    file: cleanPath(image.file) || '',
    thumb: cleanPath(image.thumb) || undefined,
  })).filter((image) => image.file),
  videos: (rawMedia.videos || []).map((video) => ({
    ...video,
    poster: cleanPath(video.poster) || undefined,
    localFile: cleanPath(video.localFile)?.startsWith('research/') ? undefined : (cleanPath(video.localFile) || undefined),
  })),
  officialMap: rawMedia.officialMap ? { ...rawMedia.officialMap, file: cleanPath(rawMedia.officialMap.file) || undefined } : null,
}

export const stops: Stop[] = (() => {
  const sorted = [...rawStops].sort((a, b) => a.order - b.order)
  const computed = withDistances(sorted)
  const imagesByStop = new Map<string, string[]>()
  for (const image of media.images) {
    const stopId = image.stopId || ''
    if (!stopId) continue
    const list = imagesByStop.get(stopId) || []
    list.push(image.file)
    imagesByStop.set(stopId, list)
  }
  return sorted.map((stop, index) => {
    const images = imagesByStop.get(stop.id) || []
    const computedKm = computed[index]?.distanceKm ?? 0
    return {
      ...stop,
      route_km: stop.route_km ?? Number(computedKm.toFixed(2)),
      image: images[0] || null,
      images,
    }
  })
})()

export const routeInfo = routeInfoRaw as RouteInfo
export const modelMeta = modelMetaRaw as ModelMeta

export function stopById(id: string | null | undefined): Stop | undefined {
  if (!id) return undefined
  return stops.find((stop) => stop.id === id)
}