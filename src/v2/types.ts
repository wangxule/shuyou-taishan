/** Data types for the #/v2 preview: world seed, terrain raster, route line, pilot layouts and content. */

/** Any stop id from landmarks.seed.json (daimiao + 25 route stops). */
export type PilotId = string

export interface WorldBBox {
  latMin: number
  latMax: number
  lonMin: number
  lonMax: number
}

export interface WorldOrigin {
  lat: number
  lon: number
  easting?: number
  northing?: number
  elevationM?: number
  landmarkId?: string
}

export interface WorldTerrainInfo {
  source?: string
  width?: number
  height?: number
  bbox?: WorldBBox
  minElevation?: number
  maxElevation?: number
  note?: string
}

export interface WorldData {
  schemaVersion?: string
  units?: string
  crs?: {
    geographic?: string
    projected?: string
    zone?: string
    datum?: string
    vertical?: string
    horizontalConvention?: string
  }
  origin: WorldOrigin
  axes?: Record<string, string>
  bbox?: WorldBBox
  terrain?: WorldTerrainInfo
  elevationControlPoints?: Array<{ id: string; elevM: number }>
  sources?: unknown[]
  notes?: string[]
}

export interface Landmark {
  id: string
  order: number
  name: string
  chapter?: string
  type?: string
  routeIds?: string[]
  lat: number
  lon: number
  elevationM?: number
  altitude_m?: number
  local?: { x: number; y?: number; z: number }
  pilot?: boolean
  modelStatus?: string
}

export interface TerrainData {
  width: number
  height: number
  heights: Uint16Array
  bbox: WorldBBox
  minElevation: number
  maxElevation: number
}

export interface RouteLine {
  /** World-space polyline: [x east (m), y elevation (m), z south (m)]. */
  points: number[][]
  kind: 'centerline' | 'stops'
  label: string
  pointCount: number
  /** 3D polyline length (m). */
  lengthM: number
  /** Horizontal plan length (m). */
  horizontalM: number
  reportedLengthM: number | null
  sourceFile: string | null
  officialLengthM?: number
  officialSteps?: number
  /** Main line length without the 经石峪 detour, when the geo file provides it. */
  withoutBranchLengthM?: number
  withoutBranchDeltaPct?: number
  sections?: Array<{ id?: string; name?: string; lengthM?: number; steps?: number }>
}

export interface RouteSummary {
  id: string
  name: string
  short?: string
  mode?: string
  status?: string
  summary?: string
  description?: string
  hours?: string
  lengthM?: number
  steps?: number
  difficulty?: string
  eligibility?: string
  entry?: string
  exits?: string[]
  highlights?: string[]
  caveats?: string[]
  color?: string
  sourceTitle?: string
  sourceUrl?: string
  retrievedAt?: string
  officialSnapshot?: string
}

export interface RouteCatalog {
  route: RouteSummary | null
  routeCount: number
  hasFile: boolean
  retrievedAt?: string
  officialSnapshot?: string
  sourceTitle?: string
  sourceUrl?: string
}

export interface PilotContentRecord {
  id?: string
  name?: string
  title?: string
  summary?: string | string[]
  facts?: Array<string | { text?: string; label?: string; value?: string; note?: string }>
  visitingNotes?: Array<string | { title?: string; text?: string }>
  sources?: Array<{ title?: string; url?: string; publisher?: string }>
  [key: string]: unknown
}

export interface LayoutCamera {
  id: string
  name?: string
  position: [number, number, number]
  target: [number, number, number]
  fov?: number
}

export interface LayoutReference {
  file: string
  caption?: string
  credit?: string
  sourceUrl?: string
  [key: string]: unknown
}

export interface PilotLayout {
  id?: string
  name?: string
  glb?: string
  units?: string
  dimensionsM?: { x?: number; y?: number; z?: number }
  bbox?: { min: number[]; max: number[] }
  originNote?: string
  cameras?: LayoutCamera[]
  defaultCamera?: string
  orbit?: { target?: number[]; minDistance?: number; maxDistance?: number }
  interior?: { enter?: number[]; eyeHeightM?: number; note?: string } | null
  references?: LayoutReference[]
  stats?: {
    triangles?: number
    vertices?: number
    objects?: number
    materials?: number
    bytes?: number
    [key: string]: unknown
  }
  sourceProject?: string
  notes?: string[]
  [key: string]: unknown
}

export interface PilotProse {
  title: string
  paragraphs: string[]
  facts: string[]
  visitingNotes: string[]
  sources: Array<{ title: string; url?: string }>
  quote?: string
}

export interface RouteRef {
  title: string
  url: string
}
