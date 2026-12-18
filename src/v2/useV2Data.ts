import { useCallback, useEffect, useState } from 'react'
import { asset } from '../lib/asset'
import { buildStopLine, parseCenterline, parsePilotContent, parseRouteCatalog } from './data'
import type {
  Landmark,
  PilotContentRecord,
  RouteCatalog,
  RouteLine,
  TerrainData,
  WorldBBox,
  WorldData,
} from './types'

export interface TerrainCorners {
  nw: [number, number]
  ne: [number, number]
  sw: [number, number]
  se: [number, number]
}

export interface V2DataState {
  loading: boolean
  error: string | null
  world: WorldData | null
  landmarks: Landmark[]
  terrain: TerrainData | null
  terrainError: string | null
  routeLine: RouteLine | null
  routes: RouteCatalog
  pilotContent: Record<string, PilotContentRecord>
  terrainCorners: TerrainCorners | null
  reload: () => void
}

type Rec = Record<string, unknown>
const rec = (value: unknown): Rec | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Rec) : null
const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)

async function getJson(path: string): Promise<unknown | null> {
  try {
    const response = await fetch(asset(path), { cache: 'no-store' })
    if (!response.ok) return null
    return (await response.json()) as unknown
  } catch {
    return null
  }
}

function isWorldData(value: unknown): value is WorldData {
  const r = rec(value)
  if (!r) return false
  const origin = rec(r.origin)
  return Boolean(origin && num(origin.lat) !== null && num(origin.lon) !== null)
}

function isBBox(value: unknown): value is WorldBBox {
  const r = rec(value)
  return Boolean(
    r &&
      num(r.latMin) !== null &&
      num(r.latMax) !== null &&
      num(r.lonMin) !== null &&
      num(r.lonMax) !== null,
  )
}

function parseTerrainCorners(raw: unknown): TerrainCorners | null {
  const r = rec(raw)
  if (!r) return null
  const cornersXZ = rec(r.cornersXZ)
  const corners = rec(r.corners)
  const pick = (key: 'nw' | 'ne' | 'sw' | 'se'): [number, number] | null => {
    const arr = cornersXZ ? cornersXZ[key] : null
    if (Array.isArray(arr) && num(arr[0]) !== null && num(arr[1]) !== null) return [arr[0] as number, arr[1] as number]
    const obj = corners ? rec(corners[key]) : null
    const x = obj ? num(obj.x) : null
    const z = obj ? num(obj.z) : null
    return x !== null && z !== null ? [x, z] : null
  }
  const nw = pick('nw')
  const ne = pick('ne')
  const sw = pick('sw')
  const se = pick('se')
  if (!nw || !ne || !sw || !se) return null
  return { nw, ne, sw, se }
}

function decodeHeights(buffer: ArrayBuffer, count: number): Uint16Array {
  const view = new DataView(buffer)
  const littleEndian = new Uint16Array(count)
  const bigEndian = new Uint16Array(count)
  let leMax = 0
  let beMax = 0
  for (let i = 0; i < count; i++) {
    const offset = i * 2
    const le = view.getUint16(offset, true)
    const be = view.getUint16(offset, false)
    littleEndian[i] = le
    bigEndian[i] = be
    if (le > leMax) leMax = le
    if (be > beMax) beMax = be
  }
  // A plausible Tai Shan DEM peaks below ~2100 m; pick the byte order that matches.
  return leMax <= 2100 || leMax <= beMax ? littleEndian : bigEndian
}

async function loadTerrain(world: WorldData, metaRaw: unknown): Promise<TerrainData> {
  const meta = rec(metaRaw)
  const terrainInfo = world.terrain
  const width = num(meta?.width) ?? terrainInfo?.width ?? null
  const height = num(meta?.height) ?? terrainInfo?.height ?? null
  const bbox = isBBox(meta?.bbox) ? meta.bbox : isBBox(terrainInfo?.bbox) ? terrainInfo.bbox : isBBox(world.bbox) ? world.bbox : null
  if (!width || !height || !bbox) throw new Error('world.json / meta.json 缺少 terrain 尺寸或 bbox')
  const response = await fetch(asset('v2/terrain/heightmap.bin'), { cache: 'no-store' })
  if (!response.ok) throw new Error(`heightmap HTTP ${response.status}`)
  const buffer = await response.arrayBuffer()
  if (buffer.byteLength < width * height * 2) {
    throw new Error(`heightmap 大小 ${buffer.byteLength} 字节，不足 ${width}×${height}×2`)
  }
  const heights = decodeHeights(buffer, width * height)
  let min = Infinity
  let max = -Infinity
  for (let i = 0; i < heights.length; i++) {
    if (heights[i] < min) min = heights[i]
    if (heights[i] > max) max = heights[i]
  }
  return { width, height, heights, bbox, minElevation: min, maxElevation: max }
}

const INITIAL: Omit<V2DataState, 'reload'> = {
  loading: true,
  error: null,
  world: null,
  landmarks: [],
  terrain: null,
  terrainError: null,
  routeLine: null,
  routes: { route: null, routeCount: 0, hasFile: false },
  pilotContent: {},
  terrainCorners: null,
}

/** Load and normalise every data file the v2 preview reads. Missing optional files fall back quietly. */
export function useV2Data(): V2DataState {
  const [nonce, setNonce] = useState(0)
  const [state, setState] = useState<V2DataState>(() => ({ ...INITIAL, reload: () => undefined }))

  useEffect(() => {
    let cancelled = false
    setState((previous) => ({ ...previous, loading: true, error: null }))

    const run = async () => {
      const worldRaw = await getJson('v2/data/world.json')
      if (cancelled) return
      if (!isWorldData(worldRaw)) {
        setState((previous) => ({
          ...previous,
          loading: false,
          error: '无法载入 v2/data/world.json。请先运行 node scripts/sync-public.mjs（npm run dev / build 会自动执行）。',
        }))
        return
      }
      const world = worldRaw

      const [landmarksRaw, metaRaw, cornersRaw, centerlineRaw, routesRaw, seedRoutesRaw, contentRaw] = await Promise.all([
        getJson('v2/data/landmarks.seed.json'),
        getJson('v2/terrain/meta.json'),
        getJson('v2/data/geo/terrain-corners.json'),
        getJson('v2/data/geo/hongmen-centerline.json'),
        getJson('v2/data/routes.json'),
        getJson('v2/data/routes.seed.json'),
        getJson('v2/data/content/pilot-landmarks.json'),
      ])
      if (cancelled) return

      let terrain: TerrainData | null = null
      let terrainError: string | null = null
      try {
        terrain = await loadTerrain(world, metaRaw)
      } catch (error) {
        terrainError = error instanceof Error ? error.message : String(error)
      }
      if (cancelled) return

      const landmarks = Array.isArray(landmarksRaw)
        ? (landmarksRaw.filter((item): item is Landmark => {
            const r = rec(item)
            return Boolean(r && typeof r.id === 'string' && typeof r.name === 'string' && num(r.lat) !== null && num(r.lon) !== null)
          }))
        : []
      const centerline = centerlineRaw ? parseCenterline(centerlineRaw, world, terrain) : null
      const routeLine = centerline ?? buildStopLine(landmarks, world, terrain)
      const routes = routesRaw
        ? parseRouteCatalog(routesRaw, true)
        : seedRoutesRaw
          ? parseRouteCatalog(seedRoutesRaw, false)
          : { route: null, routeCount: 0, hasFile: false }
      const pilotContent = parsePilotContent(contentRaw)
      const terrainCorners = parseTerrainCorners(cornersRaw)

      if (cancelled) return
      setState((previous) => ({
        ...previous,
        loading: false,
        error: null,
        world,
        landmarks,
        terrain,
        terrainError,
        routeLine,
        routes,
        pilotContent,
        terrainCorners,
      }))
    }

    void run().catch((error: unknown) => {
      if (cancelled) return
      setState((previous) => ({
        ...previous,
        loading: false,
        error: error instanceof Error ? error.message : String(error),
      }))
    })
    return () => {
      cancelled = true
    }
  }, [nonce])

  const reload = useCallback(() => setNonce((value) => value + 1), [])
  return { ...state, reload }
}
