export interface SourceLink { title: string; url: string }

export interface Stop {
  id: string
  order: number
  name: string
  englishName?: string
  chapter: string
  type?: string
  altitude_m: number
  lat: number
  lon: number
  route_km?: number | null
  duration_min?: number
  short: string
  description: string
  history?: string
  highlights?: string[]
  tips?: string
  quote?: string | null
  sources?: SourceLink[]
  imageNote?: string
  /** Filled by the client from data/media.json. */
  image?: string | null
  images?: string[]
}

export interface ChapterInfo {
  id: string
  name: string
  label: string
  description: string
  blurb: string
  accent: string
}

export interface RouteInfo {
  title?: string
  subtitle?: string
  distanceKm?: number
  steps?: number
  altitudeRange?: string
  ascent?: number
  durationHours?: string
  routeSummary?: string
  highlights?: string[]
  ticketNote?: string
  openingNote?: string
  transport?: string[]
  sources?: SourceLink[]
  [key: string]: unknown
}

export interface MediaImage {
  id: string
  stopId?: string | null
  file: string
  thumb?: string
  title?: string
  caption?: string
  sourcePage?: string
  sourceUrl?: string
  credit?: string
  licenseNote?: string
}

export interface MediaVideo {
  id: string
  title: string
  author?: string
  url?: string
  durationSec?: number
  poster?: string | null
  localFile?: string | null
  sourcePage?: string
  description?: string
  licenseNote?: string
  kind?: string
}

export interface OfficialMap { title?: string; file?: string; sourcePage?: string; sourceUrl?: string; note?: string; credit?: string }

export interface MediaData {
  images: MediaImage[]
  videos: MediaVideo[]
  officialMap?: OfficialMap | null
  generatedAt?: string
  notes?: string[]
}

export interface RouteProfilePoint {
  id?: string
  name?: string
  lat?: number
  lon?: number
  altitude_m?: number
  demElevation?: number
  distanceKm?: number
  [key: string]: unknown
}

export interface RouteProfile {
  points?: RouteProfilePoint[]
  profile?: RouteProfilePoint[]
  samples?: RouteProfilePoint[]
  summary?: Record<string, unknown>
  [key: string]: unknown
}

export interface TerrainMeta {
  bbox: { latMin: number; latMax: number; lonMin: number; lonMax: number }
  width: number
  height: number
  minElevation: number
  maxElevation: number
  [key: string]: unknown
}

export interface HotspotLayout { id: string; x: number; y: number; z: number }
export interface CameraPreset { id?: string; name: string; position: [number, number, number]; target: [number, number, number]; fov?: number }
export interface SceneLayout {
  hotspots: HotspotLayout[]
  stops?: Array<HotspotLayout & { camera?: { position: [number, number, number]; target: [number, number, number] } }>
  cameraPresets?: CameraPreset[]
  world?: Record<string, unknown>
  routeLine?: Array<[number, number, number]>
  [key: string]: unknown
}

export interface ModelMeta {
  models: Array<{ id: string; file: string; title: string; description?: string; bytes?: number; triangles?: number; vertices?: number; objects?: number; materials?: number; builtAt?: string; iterations?: number; planParts?: number; evidence?: number }>
  plugin?: { name: string; version?: string; repo?: string; pr?: string }
  generation?: Record<string, unknown>
}
