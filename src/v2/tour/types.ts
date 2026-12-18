/** Data contract and runtime types for the Hongmen pilgrimage tour (#/tour). */

export type TourBeatType = 'intro' | 'walk' | 'dwell' | 'cableway' | 'outro'

export interface TourNarration {
  lede: string
  points: string[]
  quote?: string
}

export interface TourStop {
  id: string
  name: string
  order: number
  chapter: string
  chapterId: string
  type?: string
  distM: number
  elevationM: number
  dwellSec: number
  cameras: string[]
  narration: TourNarration
  arriveT: number
  departT: number
  pointIndex?: number
  x?: number
  z?: number
  lat?: number
  lon?: number
}

export interface TourBeat {
  id: string
  type: TourBeatType
  t0: number
  t1: number
  durationSec?: number
  stopId?: string
  fromStop?: string
  toStop?: string
  distStart?: number
  distEnd?: number
  speedMps?: number
  section?: string
  sectionId?: string
  sectionName?: string
  elevStartM?: number
  elevEndM?: number
  label?: string
  cablewayId?: string
  routeId?: string
  direction?: string
}

export interface TourChapter {
  id: string
  name: string
  order: number
  stopIds: string[]
  fromDistM: number
  toDistM: number
}

export interface TourSection {
  id: string
  name: string
  fromDistM?: number
  toDistM?: number
  t0?: number
  t1?: number
  durationSec?: number
  lengthM?: number
  riseM?: number
  stepsOfficial?: number
  speedMps?: number
  beatIds?: string[]
}

export interface CablewayStationInfo {
  role?: string
  name?: string
  endpoint?: number[]
  endpointElevationM?: number
}

export interface TourCablewayInfo {
  id: string
  name: string
  routeId?: string
  sourcePath?: string
  geometrySelector?: string
  direction?: string
  fromStation?: string
  toStation?: string
  fromStationInfo?: CablewayStationInfo
  toStationInfo?: CablewayStationInfo
  stations?: CablewayStationInfo[]
  lengthM?: number
  officialLengthM?: number
  lengthDeltaM?: number
  lengthDeltaPct?: number
  officialSource?: string
  officialDurationText?: string
  officialDurationNote?: string
  hours?: string
  animationSec?: number
  animationNote?: string
  geometryNote?: string
  attribution?: string
  t0?: number
  t1?: number
}

export interface TourCenterlineMeta {
  id?: string
  name?: string
  path: string
  sourcePath?: string
  lengthM: number
  officialLengthM?: number
  officialSteps?: number
  pointCount?: number
  elevationMinM?: number
  elevationMaxM?: number
  eyeHeightM?: number
  cameraYRule?: string
}

export interface TourData {
  schemaVersion?: string
  id: string
  routeId: string
  name: string
  subtitle?: string
  description?: string
  generatedAt?: string
  units?: string
  totalDurationSec: number
  chapters: TourChapter[]
  centerline: TourCenterlineMeta
  sections: TourSection[]
  stops: TourStop[]
  timeline: TourBeat[]
  cableway: TourCablewayInfo | null
  stats?: Record<string, unknown>
  source?: Record<string, unknown>
}

/** One sampled point on the 1:1 centerline. */
export interface CenterlineSample {
  x: number
  y: number
  z: number
  distM: number
}

/** Browser-side centerline: raw 873-point polyline plus distance lookup helpers. */
export interface CenterlineRuntime {
  points: number[][]
  cumulative: number[]
  totalM: number
  minElevationM: number
  maxElevationM: number
  /** Walk camera eye elevation per centerline point: smoothed max(centerline, DEM) + 1.65 m eye height. */
  cameraY: Float32Array
  eyeHeightM: number
  sample: (distM: number) => CenterlineSample
  cameraYAt: (distM: number) => number
}
