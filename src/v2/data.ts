/** Adapters that turn the v2 data files into the shapes the preview UI consumes. */
import { asset } from '../lib/asset'
import { lonLatToLocal, resolveOrigin, sampleTerrainAtLonLat, sampleTerrainAtXZ, terrainFrame } from './geo'
import type { LocalOrigin } from './geo'
import type {
  Landmark,
  PilotContentRecord,
  PilotProse,
  RouteCatalog,
  RouteLine,
  RouteSummary,
  TerrainData,
  WorldData,
} from './types'

type Rec = Record<string, unknown>

export const isNum = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const asRec = (value: unknown): Rec | null => (value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Rec) : null)
const str = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value.trim() : undefined)
const strArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : []

/** Resolve a path that is written relative to the public root (e.g. `v2/models/...`, `media/...`). */
export function resolveAssetPath(path: string | null | undefined): string {
  if (!path) return ''
  if (/^(https?:)?\/\//.test(path) || path.startsWith('data:')) return path
  return asset(path.replace(/^\/+/, '').replace(/^public\//, ''))
}

/* ───────────────────────────── centerline ───────────────────────────── */

function pointArrays(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw
  const rec = asRec(raw)
  if (!rec) return []
  if (Array.isArray(rec.points) && rec.points.length > 0) return rec.points
  if (Array.isArray(rec.pointsXZ) && rec.pointsXZ.length > 0) return rec.pointsXZ
  for (const key of ['centerline', 'path', 'vertices', 'line', 'coordinates']) {
    const value = rec[key]
    if (Array.isArray(value) && value.length > 0) return value
  }
  const geometry = asRec(rec.geometry)
  if (geometry && Array.isArray(geometry.coordinates)) return geometry.coordinates
  return []
}

interface PointSeed {
  x: number
  z: number
  y?: number
  lat?: number
  lon?: number
}

function arrayPoint(point: unknown, treatAsLonLat: boolean, origin: LocalOrigin): PointSeed | null {
  if (!Array.isArray(point)) return null
  const nums = point.filter(isNum)
  if (nums.length < 2) return null
  if (treatAsLonLat) {
    const [lon, lat, elev] = nums
    if (!isNum(lon) || !isNum(lat)) return null
    const [x, z] = lonLatToLocal(lat, lon, origin)
    return { x, z, y: isNum(elev) ? elev : undefined, lat, lon }
  }
  if (nums.length >= 3) return { x: nums[0], y: nums[1], z: nums[2] }
  return { x: nums[0], z: nums[1] }
}

function objectPoint(point: unknown, origin: LocalOrigin): PointSeed | null {
  const rec = asRec(point)
  if (!rec) return null
  const lat = isNum(rec.lat) ? rec.lat : isNum(rec.latitude) ? rec.latitude : undefined
  const lon = isNum(rec.lon) ? rec.lon : isNum(rec.lng) ? rec.lng : isNum(rec.longitude) ? rec.longitude : undefined
  const elevation =
    [rec.y, rec.elevM, rec.elevationM, rec.elevation, rec.elev, rec.alt, rec.altitude_m].find(isNum) ?? undefined
  if (lat !== undefined && lon !== undefined) {
    const [x, z] = lonLatToLocal(lat, lon, origin)
    return { x, z, y: elevation, lat, lon }
  }
  const local = asRec(rec.local)
  const x = isNum(rec.x) ? rec.x : local && isNum(local.x) ? local.x : undefined
  const z = isNum(rec.z) ? rec.z : local && isNum(local.z) ? local.z : undefined
  if (x === undefined || z === undefined) return null
  return { x, z, y: elevation }
}

function polylineLength(points: number[][]): { lengthM: number; horizontalM: number } {
  let horizontalM = 0
  let lengthM = 0
  for (let i = 1; i < points.length; i++) {
    const dx = points[i][0] - points[i - 1][0]
    const dy = points[i][1] - points[i - 1][1]
    const dz = points[i][2] - points[i - 1][2]
    horizontalM += Math.hypot(dx, dz)
    lengthM += Math.hypot(dx, dy, dz)
  }
  return { lengthM, horizontalM }
}

/** Parse data/v2/geo/hongmen-centerline.json (or a similar polyline file) into a world-space route. */
export function parseCenterline(raw: unknown, world: WorldData, terrain: TerrainData | null): RouteLine | null {
  const origin = resolveOrigin(world)
  const list = pointArrays(raw)
  if (list.length < 2) return null
  const rec = asRec(raw)
  const bbox = world.terrain?.bbox ?? world.bbox
  const arrayLike = list.filter((item) => Array.isArray(item)) as number[][]
  const geoNumeric =
    bbox && arrayLike.length >= 2
      ? arrayLike.filter((nums) => {
          const lon = nums[0]
          const lat = nums[1]
          return (
            isNum(lon) && isNum(lat) &&
            lon > bbox.lonMin - 0.6 && lon < bbox.lonMax + 0.6 &&
            lat > bbox.latMin - 0.6 && lat < bbox.latMax + 0.6
          )
        }).length / arrayLike.length
      : 0
  const treatAsLonLat = geoNumeric > 0.8
  const points: number[][] = []
  for (const item of list) {
    const seed = Array.isArray(item) ? arrayPoint(item, treatAsLonLat, origin) : objectPoint(item, origin)
    if (!seed || !Number.isFinite(seed.x) || !Number.isFinite(seed.z)) continue
    let y = seed.y
    if (y === undefined || !Number.isFinite(y) || y < -50 || y > 8000) {
      const sampled =
        seed.lat !== undefined && seed.lon !== undefined
          ? terrain && sampleTerrainAtLonLat(terrain, seed.lat, seed.lon)
          : terrain
            ? sampleTerrainAtXZ(terrain, world, seed.x, seed.z)
            : null
      y = sampled ?? 0
    }
    points.push([seed.x, y, seed.z])
  }
  if (points.length < 2) return null
  const { lengthM, horizontalM } = polylineLength(points)
  const reported = rec && isNum(rec.lengthM) ? rec.lengthM : null
  const sectionsRaw = rec && Array.isArray(rec.sections) ? rec.sections : []
  const variants = rec ? asRec(rec.lengthVariants) : null
  const officialLengthM = rec && isNum(rec.officialLengthM) ? rec.officialLengthM : undefined
  const officialSteps = rec && isNum(rec.officialSteps) ? rec.officialSteps : undefined
  const withoutBranchLengthM = variants && isNum(variants.daimiaoToYuhuangdingWithoutBranchM) ? variants.daimiaoToYuhuangdingWithoutBranchM : undefined
  const withoutBranchDeltaPct = variants && isNum(variants.daimiaoToYuhuangdingWithoutBranchDeltaPct) ? variants.daimiaoToYuhuangdingWithoutBranchDeltaPct : undefined
  const sections = sectionsRaw
    .map((item) => asRec(item))
    .filter((item): item is Rec => item !== null)
    .map((item) => ({
      id: str(item.id),
      name: str(item.name),
      lengthM: isNum(item.lengthM) ? item.lengthM : undefined,
      steps: isNum(item.steps) ? item.steps : undefined,
    }))
  return {
    points,
    kind: 'centerline',
    label: (rec && str(rec.name)) ?? '红门御道中心线',
    pointCount: points.length,
    lengthM,
    horizontalM,
    reportedLengthM: reported,
    sourceFile: 'data/v2/geo/hongmen-centerline.json',
    officialLengthM,
    officialSteps,
    withoutBranchLengthM,
    withoutBranchDeltaPct,
    sections,
  }
}

/** Fallback when the centerline is not there yet: straight chords between the 26 seed stops. */
export function buildStopLine(landmarks: Landmark[], world: WorldData, terrain: TerrainData | null): RouteLine | null {
  const ordered = [...landmarks].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  if (ordered.length < 2) return null
  const origin = resolveOrigin(world)
  const points: number[][] = []
  for (const landmark of ordered) {
    if (!isNum(landmark.lat) || !isNum(landmark.lon)) continue
    const [x, z] = lonLatToLocal(landmark.lat, landmark.lon, origin)
    const y =
      (terrain && sampleTerrainAtLonLat(terrain, landmark.lat, landmark.lon)) ?? landmark.elevationM ?? landmark.local?.y ?? 0
    points.push([x, y, z])
  }
  if (points.length < 2) return null
  const { lengthM, horizontalM } = polylineLength(points)
  return {
    points,
    kind: 'stops',
    label: '站点弦线（中心线待接入）',
    pointCount: points.length,
    lengthM,
    horizontalM,
    reportedLengthM: null,
    sourceFile: null,
  }
}

/* ───────────────────────────── routes ───────────────────────────── */

function routeList(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw
  const rec = asRec(raw)
  if (!rec) return []
  if (Array.isArray(rec.routes)) return rec.routes
  const routesObj = asRec(rec.routes)
  if (routesObj) return Object.values(routesObj)
  return []
}

/** Read walk-hongmen from data/v2/routes.json (or routes.seed.json) plus catalog-level metadata. */
export function parseRouteCatalog(raw: unknown, hasFile: boolean): RouteCatalog {
  const list = routeList(raw)
  const rec = asRec(raw)
  const sourceRec = asRec(rec?.source)
  const pick =
    list.find((item) => asRec(item)?.id === 'walk-hongmen') ??
    list.find((item) => String(asRec(item)?.id ?? '').includes('hongmen') && asRec(item)?.mode === 'walk') ??
    list.find((item) => asRec(item)?.mode === 'walk') ??
    null
  const routeRec = asRec(pick)
  let route: RouteSummary | null = null
  if (routeRec) {
    route = {
      id: str(routeRec.id) ?? 'walk-hongmen',
      name: str(routeRec.name) ?? '红门游客中心（徒步）',
      short: str(routeRec.short),
      mode: str(routeRec.mode),
      status: str(routeRec.status),
      summary: str(routeRec.summary),
      description: str(routeRec.description),
      hours: str(routeRec.hours),
      lengthM: isNum(routeRec.lengthM) ? routeRec.lengthM : undefined,
      steps: isNum(routeRec.steps) ? routeRec.steps : undefined,
      difficulty: str(routeRec.difficulty),
      eligibility: str(routeRec.eligibility),
      entry: str(routeRec.entry),
      exits: strArray(routeRec.exits),
      highlights: strArray(routeRec.highlights),
      caveats: strArray(routeRec.caveats),
      color: str(routeRec.color),
      sourceTitle: sourceRec ? str(sourceRec.title) : undefined,
      sourceUrl: sourceRec ? str(sourceRec.url) : undefined,
      retrievedAt: rec ? str(rec.retrievedAt) : undefined,
      officialSnapshot: rec ? str(rec.officialSnapshot) : undefined,
    }
  }
  return {
    route,
    routeCount: list.length,
    hasFile,
    retrievedAt: rec ? str(rec.retrievedAt) : undefined,
    officialSnapshot: rec ? str(rec.officialSnapshot) : undefined,
    sourceTitle: sourceRec ? str(sourceRec.title) : undefined,
    sourceUrl: sourceRec ? str(sourceRec.url) : undefined,
  }
}

/* ───────────────────────────── pilot content ───────────────────────────── */

/** Accept data/v2/content/pilot-landmarks.json: `{landmarks: {id: record}}`, an array, or an id map. */
export function parsePilotContent(raw: unknown): Record<string, PilotContentRecord> {
  if (!raw) return {}
  if (Array.isArray(raw)) {
    const out: Record<string, PilotContentRecord> = {}
    for (const item of raw) {
      const rec = asRec(item)
      const id = rec && str(rec.id)
      if (rec && id) out[id] = rec as PilotContentRecord
    }
    return out
  }
  const top = asRec(raw)
  if (!top) return {}
  const landmarksRaw = top.landmarks
  if (Array.isArray(landmarksRaw)) return parsePilotContent(landmarksRaw)
  const record = asRec(landmarksRaw)
  if (record) {
    const out: Record<string, PilotContentRecord> = {}
    for (const [key, value] of Object.entries(record)) {
      const rec = asRec(value)
      if (rec) out[key] = { id: key, ...(rec as PilotContentRecord) }
    }
    return out
  }
  // Top-level id map, e.g. { daimiao: { ... } }.
  if (top.daimiao || top.hongmengong || top.shibapan) {
    const out: Record<string, PilotContentRecord> = {}
    for (const key of ['daimiao', 'hongmengong', 'shibapan']) {
      const rec = asRec(top[key])
      if (rec) out[key] = { id: key, ...(rec as PilotContentRecord) }
    }
    return out
  }
  return {}
}

function collectParagraphs(value: unknown): string[] {
  if (typeof value === 'string') return value.trim() ? [value.trim()] : []
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const item of value) {
    if (typeof item === 'string' && item.trim()) out.push(item.trim())
    else if (item !== null && typeof item === 'object') {
      const rec = asRec(item)
      const text = rec ? (str(rec.text) ?? str(rec.body) ?? str(rec.content) ?? str(rec.paragraph)) : undefined
      if (text) out.push(text)
    }
  }
  return out
}

function collectFactLines(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const item of value) {
    if (typeof item === 'string' && item.trim()) out.push(item.trim())
    else {
      const rec = asRec(item)
      if (!rec) continue
      const text = str(rec.text) ?? str(rec.note)
      if (text) {
        const prefix = str(rec.label) ?? str(rec.title) ?? str(rec.key)
        out.push(prefix ? `${prefix}：${text}` : text)
        continue
      }
      const label = str(rec.label) ?? str(rec.title) ?? str(rec.key)
      const val = str(rec.value) ?? str(rec.detail)
      if (label && val) out.push(`${label}：${val}`)
      else if (val) out.push(val)
      else if (label) out.push(label)
    }
  }
  return out
}

/** Normalise the prose leaf (title/summary/facts/notes/sources) for display. */
export function parsePilotProse(
  record: PilotContentRecord | null | undefined,
  fallbackTitle: string,
  fallbackParagraphs: string[],
): PilotProse {
  const rec = asRec(record)
  const paragraphs = rec ? collectParagraphs(rec.summary) : []
  const facts = rec ? collectFactLines(rec.facts) : []
  const notes: string[] = []
  if (rec && Array.isArray(rec.visitingNotes)) {
    for (const item of rec.visitingNotes) {
      if (typeof item === 'string' && item.trim()) notes.push(item.trim())
      else {
        const o = asRec(item)
        if (!o) continue
        const title = str(o.title)
        const text = str(o.text) ?? str(o.body)
        if (text) notes.push(title ? `${title}：${text}` : text)
        else if (title) notes.push(title)
      }
    }
  }
  const sources: Array<{ title: string; url?: string }> = []
  if (rec && Array.isArray(rec.sources)) {
    for (const item of rec.sources) {
      if (typeof item === 'string' && item.trim()) sources.push({ title: item.trim() })
      else {
        const o = asRec(item)
        if (!o) continue
        const title = str(o.title) ?? str(o.name) ?? str(o.publisher)
        const url = str(o.url)
        if (title || url) sources.push({ title: title ?? url ?? '', url: url && /^https?:\/\//.test(url) ? url : undefined })
      }
    }
  }
  const quote = rec ? str(rec.quote) : undefined
  return {
    title: (rec && (str(rec.title) ?? str(rec.name))) ?? fallbackTitle,
    paragraphs: paragraphs.length ? paragraphs : fallbackParagraphs,
    facts,
    visitingNotes: notes,
    sources,
    quote,
  }
}

/* ───────────────────────────── world stats ───────────────────────────── */

export interface WorldStats {
  spanX: number
  spanZ: number
  demMin: number | null
  demMax: number | null
  summitElevM: number | null
  summitName: string | null
  alignMaxErrM: number | null
  cellM: number | null
  gridWidth: number | null
  gridHeight: number | null
  vertexCount: number | null
  triangleCount: number | null
  landmarkCount: number
  pilotCount: number
  routeKm: number | null
  routeKind: 'centerline' | 'stops' | null
  controlPointCount: number
}

/** Numbers derived from the loaded terrain + landmarks, never hard-coded. */
export function deriveWorldStats(
  world: WorldData,
  terrain: TerrainData | null,
  landmarks: Landmark[],
  routeLine: RouteLine | null,
): WorldStats {
  const frame = terrainFrame(world)
  const origin = resolveOrigin(world)
  let alignMaxErrM: number | null = null
  let summitElevM: number | null = null
  let summitName: string | null = null
  for (const landmark of landmarks) {
    if (isNum(landmark.lat) && isNum(landmark.lon) && landmark.local && isNum(landmark.local.x) && isNum(landmark.local.z)) {
      const [x, z] = lonLatToLocal(landmark.lat, landmark.lon, origin)
      const err = Math.hypot(x - landmark.local.x, z - landmark.local.z)
      alignMaxErrM = alignMaxErrM === null ? err : Math.max(alignMaxErrM, err)
    }
    if (landmark.id === 'yuhuangding') {
      summitElevM = isNum(landmark.elevationM) ? landmark.elevationM : null
      summitName = landmark.name
    }
  }
  if (summitElevM === null && world.elevationControlPoints) {
    const cp = world.elevationControlPoints.find((point) => point.id === 'yuhuangding')
    if (cp) summitElevM = cp.elevM
  }
  let demMin: number | null = null
  let demMax: number | null = null
  let cellM: number | null = null
  let vertexCount: number | null = null
  let triangleCount: number | null = null
  if (terrain) {
    demMin = terrain.minElevation
    demMax = terrain.maxElevation
    cellM = (frame.spanX + frame.spanZ) / 2 / Math.max(terrain.width - 1, terrain.height - 1)
    vertexCount = terrain.width * terrain.height
    triangleCount = 2 * (terrain.width - 1) * (terrain.height - 1)
  }
  return {
    spanX: frame.spanX,
    spanZ: frame.spanZ,
    demMin,
    demMax,
    summitElevM,
    summitName,
    alignMaxErrM,
    cellM,
    gridWidth: terrain?.width ?? null,
    gridHeight: terrain?.height ?? null,
    vertexCount,
    triangleCount,
    landmarkCount: landmarks.length,
    pilotCount: landmarks.filter((landmark) => landmark.pilot).length,
    routeKm: routeLine ? (routeLine.reportedLengthM ?? routeLine.lengthM) / 1000 : null,
    routeKind: routeLine?.kind ?? null,
    controlPointCount: world.elevationControlPoints?.length ?? 0,
  }
}

/* ───────────────────────────── formatting ───────────────────────────── */

const intFmt = new Intl.NumberFormat('en-US')
export const fmtInt = (value: number | null | undefined): string => (isNum(value) ? intFmt.format(Math.round(value)) : '—')
export const fmtFixed = (value: number | null | undefined, digits = 2): string =>
  isNum(value) ? value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }) : '—'
export function fmtBytes(bytes: number | null | undefined): string {
  if (!isNum(bytes) || bytes <= 0) return '—'
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${bytes} B`
}
export function fmtKm(metres: number | null | undefined, digits = 2): string {
  if (!isNum(metres)) return '—'
  return `${(metres / 1000).toFixed(digits)} km`
}
