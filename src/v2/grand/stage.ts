/** Assemble the shared grand-world scene (satellite terrain, atmosphere, city, stations, route) for hero and walk. */
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Line2 } from 'three/addons/lines/Line2.js'
import { LineGeometry } from 'three/addons/lines/LineGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { asset } from '../../lib/asset'
import { terrainFrame, type TerrainFrame } from '../geo'
import type { TerrainCorners } from '../useV2Data'
import type { RouteLine, TerrainData, WorldData } from '../types'
import { hydrateGrandAnchors, type GrandAnchor } from './anchors'
import { GrandAtmosphere } from './atmosphere'
import { createGrandCity, type GrandCity } from './city'
import { createGrandCloudSea, type GrandCloudSea } from './clouds'
import { createGrandStationLayer, type GrandStationLayer } from './stations'
import { applyTerrainReliefShader, buildSatelliteTerrainGeometry, sampleGrandTerrainHeight } from './terrain'
import { createUnifiedSiteLayer } from '../unified/UnifiedSiteLayer'
import type { UnifiedWorldAssets } from '../unified/worldAssets'
import type { GrandMood } from './types'

export interface GrandStageOptions {
  renderer: THREE.WebGLRenderer
  world: WorldData
  terrain: TerrainData
  terrainCorners: TerrainCorners | null
  anchors: GrandAnchor[]
  routeLine: RouteLine | null
  mood: GrandMood
  /** Auto detail radius (m) for the nearest-station LOD. */
  detailRadius: number
  showCity?: boolean
  showRoute?: boolean
  onWarn?: (message: string) => void
  /** M8: unified placement anchors + world LOD assets + trail mesh. When absent the legacy (M6) stack is used. */
  unified?: UnifiedWorldAssets | null
  /** M8: anchors closer than this get their cleaned LOD0 (default 700; GrandWorld passes a larger radius). */
  lod0Radius?: number
  /** M8: max simultaneous LOD0 targets. */
  maxLod0?: number
  /** M8 fallback: hide LOD1 proxies closer than this to the camera (walk beats use 500 m). */
  lod1NearHideRadius?: number
}

export interface GrandStage {
  scene: THREE.Scene
  frame: TerrainFrame
  anchors: GrandAnchor[]
  atmosphere: GrandAtmosphere
  stations: GrandStationLayer
  city: GrandCity | null
  clouds: GrandCloudSea
  terrainMesh: THREE.Mesh
  satelliteReady: boolean
  satelliteHd: boolean
  /** M8: true when the scene runs on unified placement anchors + world LODs + trail mesh. */
  unified: boolean
  trailReady: boolean
  setMood: (mood: GrandMood, immediate?: boolean) => void
  update: (dt: number, camera: THREE.PerspectiveCamera, selectedId: string | null, preferredId?: string | null) => void
  setViewport: (width: number, height: number) => void
  dispose: () => void
}

async function loadSatelliteTexture(renderer: THREE.WebGLRenderer): Promise<{ texture: THREE.Texture; hd: boolean } | null> {
  // M6: prefer the z14 3072² mosaic (same bbox, same Web-Mercator layout); fall back to the z13 1536² one.
  const candidates = renderer.capabilities.maxTextureSize >= 4096
    ? ['media/terrain/satellite-hd.jpg', 'media/terrain/satellite.jpg']
    : ['media/terrain/satellite.jpg']
  for (let index = 0; index < candidates.length; index++) {
    try {
      const texture = await new THREE.TextureLoader().loadAsync(asset(candidates[index]))
      texture.colorSpace = THREE.SRGBColorSpace
      texture.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy())
      texture.wrapS = THREE.ClampToEdgeWrapping
      texture.wrapT = THREE.ClampToEdgeWrapping
      texture.minFilter = THREE.LinearMipmapLinearFilter
      texture.magFilter = THREE.LinearFilter
      texture.needsUpdate = true
      return { texture, hd: index === 0 && candidates.length > 1 }
    } catch {
      // try the next (lower) resolution
    }
  }
  return null
}

/** Soft neutral outdoor environment so PBR metals read correctly; sky/fog remain mood-driven. */
function createGrandEnvironment(renderer: THREE.WebGLRenderer): { texture: THREE.Texture; dispose: () => void } | null {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 128
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    const gradient = ctx.createLinearGradient(0, 0, 0, 128)
    gradient.addColorStop(0, '#2a6a9a')
    gradient.addColorStop(0.44, '#a7c7d6')
    gradient.addColorStop(0.52, '#ecdfc8')
    gradient.addColorStop(0.6, '#7f8370')
    gradient.addColorStop(1, '#3c3a2e')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 256, 128)
    const equirect = new THREE.CanvasTexture(canvas)
    equirect.mapping = THREE.EquirectangularReflectionMapping
    equirect.colorSpace = THREE.SRGBColorSpace
    const pmrem = new THREE.PMREMGenerator(renderer)
    const target = pmrem.fromEquirectangular(equirect)
    equirect.dispose()
    pmrem.dispose()
    return { texture: target.texture, dispose: () => target.dispose() }
  } catch {
    return null
  }
}

async function loadTrailMesh(path: string): Promise<THREE.Object3D | null> {
  try {
    const response = await fetch(asset(path))
    if (!response.ok) throw new Error('HTTP ' + response.status)
    const buffer = await response.arrayBuffer()
    const gltf = await new GLTFLoader().parseAsync(buffer, '')
    gltf.scene.traverse((node) => {
      const mesh = node as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.frustumCulled = false
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const material of materials) {
        if (!material) continue
        material.polygonOffset = true
        material.polygonOffsetFactor = -2
        material.polygonOffsetUnits = -2
      }
    })
    return gltf.scene
  } catch (error) {
    console.warn('[unified] trail mesh failed:', error instanceof Error ? error.message : String(error))
    return null
  }
}

/** Build the shared scene. Resolves once the satellite texture + station layouts (or unified assets) are loaded. */
export async function createGrandStage(options: GrandStageOptions): Promise<GrandStage> {
  const { renderer, world, terrain, terrainCorners, routeLine, detailRadius } = options
  const unified = options.unified ?? null
  const frame = terrainFrame(world)
  const [hydratedAnchors, satellite] = await Promise.all([
    unified ? Promise.resolve(unified.anchors) : hydrateGrandAnchors(options.anchors),
    loadSatelliteTexture(renderer),
  ])
  const anchors = hydratedAnchors
  const satelliteTexture = satellite?.texture ?? null
  const scene = new THREE.Scene()
  scene.name = 'GrandWorldScene'

  const atmosphere = new GrandAtmosphere(scene, frame.centerX, frame.centerZ)
  atmosphere.setMood(options.mood, true)

  // ── satellite-draped 1:1 DEM ──
  const geometry = buildSatelliteTerrainGeometry(
    terrain,
    world,
    terrainCorners,
    unified?.terrainAnchors ?? null,
    unified?.blendRule ?? 'mean',
  )
  const material = new THREE.MeshStandardMaterial({
    color: satelliteTexture ? 0xffffff : 0x4d5a45,
    roughness: 0.97,
    metalness: 0,
  })
  material.envMapIntensity = 0
  applyTerrainReliefShader(material)
  if (satelliteTexture) {
    material.map = satelliteTexture
    material.needsUpdate = true
  }
  const terrainMesh = new THREE.Mesh(geometry, material)
  terrainMesh.name = 'GrandSatelliteTerrain'
  terrainMesh.frustumCulled = false
  scene.add(terrainMesh)
  if (!satelliteTexture) options.onWarn?.('卫星影像未能载入，已退回单色地形。')

  // ── PBR environment for the detailed station models ──
  const environment = createGrandEnvironment(renderer)
  if (environment) {
    scene.environment = environment.texture
    scene.environmentIntensity = atmosphere.envIntensity
  }

  // ── Tai'an city massing + lights, derived from the satellite's urban pixels ──
  let city: GrandCity | null = null
  if (options.showCity !== false) {
    city = createGrandCity({
      terrain,
      world,
      corners: terrainCorners,
      image: satelliteTexture ? (satelliteTexture.image as CanvasImageSource) : null,
      anchors,
    })
    scene.add(city.group)
  }

  // ── M6: cloud sea / mist banks around the summit block ──
  const clouds = createGrandCloudSea({ centerX: frame.centerX, centerZ: frame.centerZ })
  scene.add(clouds.group)

  // ── M8 unified site layer (all 26 LOD1 + near/selected LOD0) OR legacy beacons/detail ──
  const stations = unified
    ? createUnifiedSiteLayer({
        anchors,
        lod0Radius: options.lod0Radius ?? 700,
        maxLod0: options.maxLod0 ?? 3,
        lod1NearHideRadius: options.lod1NearHideRadius ?? 0,
      })
    : createGrandStationLayer({ anchors, detailRadius })
  scene.add(stations.group)

  // ── M8: terrain-conforming trail mesh from the manifest replaces the +18 m line thread ──
  let trailRoot: THREE.Object3D | null = null
  let trailReady = false
  if (unified?.trailPath && options.showRoute !== false) {
    trailRoot = await loadTrailMesh(unified.trailPath)
    if (trailRoot) {
      trailRoot.name = 'UnifiedTrail'
      scene.add(trailRoot)
      trailReady = true
    } else {
      options.onWarn?.('trail.glb 未能载入，已退回线状路线。')
    }
  }

  // ── legacy route thread (only when there is no unified trail mesh) ──
  const lineMaterials: LineMaterial[] = []
  const routeObjects: Array<Line2> = []
  const routeGeometries: LineGeometry[] = []
  const routeGroup = new THREE.Group()
  routeGroup.name = 'GrandRoute'
  if (!trailRoot && options.showRoute !== false && routeLine && routeLine.points.length > 1) {
    const positions: number[] = []
    for (const point of routeLine.points) {
      const surface = sampleGrandTerrainHeight(terrain, world, terrainCorners, point[0], point[2])
      positions.push(point[0], Math.max(point[1], surface) + 18, point[2])
    }
    const geometry2 = new LineGeometry()
    geometry2.setPositions(positions)
    routeGeometries.push(geometry2)
    const glowMaterial = new LineMaterial({ color: 0xe2ad63, linewidth: 8, transparent: true, opacity: 0.2, depthWrite: false })
    const mainMaterial = new LineMaterial({ color: 0xffe3a8, linewidth: 2.2, transparent: true, opacity: 0.95 })
    glowMaterial.resolution.set(1, 1)
    mainMaterial.resolution.set(1, 1)
    lineMaterials.push(glowMaterial, mainMaterial)
    const glow = new Line2(geometry2, glowMaterial)
    const main = new Line2(geometry2, mainMaterial)
    glow.renderOrder = 3
    main.renderOrder = 4
    routeObjects.push(glow, main)
    routeGroup.add(glow, main)
    scene.add(routeGroup)
  }

  let disposed = false
  const stage: GrandStage = {
    scene,
    frame,
    anchors,
    atmosphere,
    stations,
    city,
    clouds,
    terrainMesh,
    satelliteReady: Boolean(satelliteTexture),
    satelliteHd: Boolean(satellite?.hd),
    unified: Boolean(unified),
    trailReady,
    setMood(mood: GrandMood, immediate = false) {
      atmosphere.setMood(mood, immediate)
    },
    update(dt: number, camera: THREE.PerspectiveCamera, selectedId: string | null, preferredId?: string | null) {
      if (disposed) return
      atmosphere.tick(dt, camera)
      scene.environmentIntensity = atmosphere.envIntensity
      renderer.toneMappingExposure = atmosphere.exposure
      city?.setLightStrength(atmosphere.cityLightStrength)
      clouds.setStrength(atmosphere.cloudOpacity)
      clouds.tick(dt)
      stations.update(dt, camera.position, selectedId, preferredId)
    },
    setViewport(width: number, height: number) {
      for (const line of lineMaterials) line.resolution.set(Math.max(1, width), Math.max(1, height))
    },
    dispose() {
      if (disposed) return
      disposed = true
      stations.dispose()
      if (trailRoot) {
        trailRoot.traverse((node) => {
          const mesh = node as THREE.Mesh
          if (!mesh.isMesh) return
          mesh.geometry?.dispose()
          const list = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []
          for (const item of list) item.dispose()
        })
        trailRoot.removeFromParent()
        trailRoot = null
      }
      city?.dispose()
      clouds.dispose()
      atmosphere.dispose()
      for (const line of lineMaterials) line.dispose()
      for (const geo of routeGeometries) geo.dispose()
      routeObjects.length = 0
      routeGroup.removeFromParent()
      geometry.dispose()
      material.dispose()
      satelliteTexture?.dispose()
      environment?.dispose()
      scene.environment = null
      scene.fog = null
      scene.clear()
    },
  }
  return stage
}



 
 
 
 
 
