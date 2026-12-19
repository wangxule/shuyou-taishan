/** Satellite-draped 1:1 DEM terrain: the 512x512 height raster is positioned in local
 * UTM metres and UV-mapped onto the Web-Mercator satellite mosaic.
 *
 * The height raster is equirectangular in WGS84 lat/lon while media/terrain/satellite.jpg is
 * the raw 6x6 z=13 tile mosaic, i.e. linear in Web-Mercator y. Latitude therefore has to be
 * un-projected (asinh(tan(lat))) before it can be used as a texture coordinate; using a plain
 * lat-fraction UV would slide the imagery by up to ~60 m across the 23.7 km frame.
 */
import * as THREE from 'three'
import { lonLatToLocal, resolveOrigin, sampleTerrainAtXZ, terrainFrame } from '../geo'
import type { TerrainCorners } from '../useV2Data'
import type { TerrainData, WorldData } from '../types'

const DEG = Math.PI / 180

/** Web-Mercator row fraction (0 = north edge, 1 = south edge) for a WGS84 latitude. */
export function satelliteMercatorV(lat: number, latMin: number, latMax: number): number {
  const top = Math.asinh(Math.tan(latMax * DEG))
  const bottom = Math.asinh(Math.tan(latMin * DEG))
  const here = Math.asinh(Math.tan(lat * DEG))
  return (top - here) / (top - bottom)
}

export interface TerrainBlendHint {
  x: number
  z: number
  baseElevationM: number
  radiusHintM: number
}

/** M10 blend rule: 'mean' = legacy weighted mean of all covering hints; 'nearest' = the closest covering hint wins. */
export type TerrainBlendRule = 'nearest' | 'mean'

/** Build the 1:1 terrain mesh (same vertex ordering and triangulation as the DEM sampler in centerline.ts) with satellite UVs.
 *  M8: optional blend hints smoothly pull the rendered DEM to anchor.baseElevationM inside radiusHintM
 *  (full weight), easing back to the raw DEM by 2 x radius. */
export function buildSatelliteTerrainGeometry(
  terrain: TerrainData,
  world: WorldData,
  corners: TerrainCorners | null,
  blend?: TerrainBlendHint[] | null,
  blendRule: TerrainBlendRule = 'mean',
): THREE.BufferGeometry {
  const { width, height, heights, bbox } = terrain
  const count = width * height
  const positions = new Float32Array(count * 3)
  const uvs = new Float32Array(count * 2)
  const indices = new Uint32Array((width - 1) * (height - 1) * 6)
  const origin = resolveOrigin(world)
  for (let row = 0; row < height; row++) {
    const v = (row + 0.5) / height
    const lat = bbox.latMax - v * (bbox.latMax - bbox.latMin)
    const satV = 1 - satelliteMercatorV(lat, bbox.latMin, bbox.latMax)
    for (let col = 0; col < width; col++) {
      const i = row * width + col
      const u = (col + 0.5) / width
      let x: number
      let z: number
      if (corners) {
        const w00 = (1 - u) * (1 - v)
        const w10 = u * (1 - v)
        const w01 = (1 - u) * v
        const w11 = u * v
        x = corners.nw[0] * w00 + corners.ne[0] * w10 + corners.sw[0] * w01 + corners.se[0] * w11
        z = corners.nw[1] * w00 + corners.ne[1] * w10 + corners.sw[1] * w01 + corners.se[1] * w11
      } else {
        const lon = bbox.lonMin + u * (bbox.lonMax - bbox.lonMin)
        const pair = lonLatToLocal(lat, lon, origin)
        x = pair[0]
        z = pair[1]
      }
      positions[i * 3] = x
      positions[i * 3 + 1] = heights[i]
      positions[i * 3 + 2] = z
      uvs[i * 2] = u
      uvs[i * 2 + 1] = satV
    }
  }
  if (blend && blend.length > 0) {
    // Spatial bucket: the M8 shibapan surface chain adds ~371 tiny-radius hints. Comparing every
    // terrain vertex against every hint is O(V*H); bucket hints by the cells their 2x-radius reach
    // touches and look each vertex up in its own cell instead.
    const cell = 64
    const buckets = new Map<number, TerrainBlendHint[]>()
    const keyOf = (cx: number, cz: number) => cx * 1000000 + cz
    for (const hint of blend) {
      const reach = hint.radiusHintM * 2
      const cx0 = Math.floor((hint.x - reach) / cell)
      const cx1 = Math.floor((hint.x + reach) / cell)
      const cz0 = Math.floor((hint.z - reach) / cell)
      const cz1 = Math.floor((hint.z + reach) / cell)
      for (let cx = cx0; cx <= cx1; cx++) {
        for (let cz = cz0; cz <= cz1; cz++) {
          const k = keyOf(cx, cz)
          let bucket = buckets.get(k)
          if (!bucket) {
            bucket = []
            buckets.set(k, bucket)
          }
          bucket.push(hint)
        }
      }
    }
    for (let i = 0; i < count; i++) {
      const x = positions[i * 3]
      const y0 = positions[i * 3 + 1]
      const z = positions[i * 3 + 2]
      const bucket = buckets.get(keyOf(Math.floor(x / cell), Math.floor(z / cell)))
      if (!bucket) continue
      let weightSum = 0
      let targetSum = 0
      let bestD = Infinity
      let bestW = 0
      let bestBase = 0
      for (const hint of bucket) {
        const radius = hint.radiusHintM
        const dx = x - hint.x
        const dz = z - hint.z
        if (dx > 2 * radius || dx < -2 * radius || dz > 2 * radius || dz < -2 * radius) continue
        const d = Math.hypot(dx, dz)
        if (d >= 2 * radius) continue
        let w: number
        if (d <= radius) {
          w = 1
        } else {
          const t = (d - radius) / radius
          w = 1 - t * t * (3 - 2 * t)
        }
        if (w <= 0) continue
        if (blendRule === 'nearest') {
          // M10: dense overlapping hints made the weighted mean drift from every station's base.
          // Nearest covering hint wins (tie → larger weight).
          if (d < bestD || (d === bestD && w > bestW)) {
            bestD = d
            bestW = w
            bestBase = hint.baseElevationM
          }
        } else {
          weightSum += w
          targetSum += w * hint.baseElevationM
        }
      }
      if (blendRule === 'nearest') {
        if (bestW > 0) positions[i * 3 + 1] = y0 + (bestBase - y0) * Math.min(1, bestW)
      } else if (weightSum > 0) {
        const w = Math.min(1, weightSum)
        positions[i * 3 + 1] = y0 + (targetSum / weightSum - y0) * w
      }
    }
  }

  let p = 0
  for (let row = 0; row < height - 1; row++) {
    for (let col = 0; col < width - 1; col++) {
      const a = row * width + col
      const b = a + 1
      const c = a + width
      const d = c + 1
      indices[p++] = a
      indices[p++] = c
      indices[p++] = b
      indices[p++] = b
      indices[p++] = c
      indices[p++] = d
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geometry.setIndex(new THREE.BufferAttribute(indices, 1))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()

  // M6 relief attributes: slope (1 - normal.y) + a discrete Laplacian curvature (m).
  // The shading pass uses them to brighten ridges / rock faces and deepen gullies.
  const normals = geometry.getAttribute('normal') as THREE.BufferAttribute
  const slope = new Float32Array(count)
  const curvature = new Float32Array(count)
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const i = row * width + col
      slope[i] = 1 - normals.getY(i)
      const left = heights[row * width + Math.max(0, col - 1)]
      const right = heights[row * width + Math.min(width - 1, col + 1)]
      const up = heights[Math.max(0, row - 1) * width + col]
      const down = heights[Math.min(height - 1, row + 1) * width + col]
      curvature[i] = heights[i] - (left + right + up + down) / 4
    }
  }
  geometry.setAttribute('aSlope', new THREE.BufferAttribute(slope, 1))
  geometry.setAttribute('aCurv', new THREE.BufferAttribute(curvature, 1))
  return geometry
}

/** Relief shading for the satellite material: ridge/gully contrast + pale rock on steep faces. */
export function applyTerrainReliefShader(material: THREE.MeshStandardMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute float aSlope;\nattribute float aCurv;\nvarying float vTerrainSlope;\nvarying float vTerrainCurv;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvTerrainSlope = aSlope; vTerrainCurv = aCurv;',
    )
    shader.fragmentShader = 'varying float vTerrainSlope;\nvarying float vTerrainCurv;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      [
        '#include <map_fragment>',
        'float terrainRock = smoothstep(0.2, 0.56, vTerrainSlope);',
        'float terrainRidge = smoothstep(0.0, 13.0, vTerrainCurv);',
        'float terrainGully = smoothstep(0.0, 15.0, -vTerrainCurv);',
        'vec3 terrainTint = diffuseColor.rgb;',
        'terrainTint *= 1.0 + terrainRidge * 0.3 - terrainGully * 0.17;',
        'terrainTint = mix(terrainTint, terrainTint * vec3(1.17, 1.08, 0.92) + vec3(0.024, 0.021, 0.011), terrainRock * 0.62);',
        'diffuseColor.rgb = terrainTint;',
      ].join('\n'),
    )
  }
  material.customProgramCacheKey = () => 'grand-terrain-relief-v1'
}

/** Inverse bilinear map from local XZ back to raster (u, v) for the four terrain corners. */
function inverseCornerUV(corners: TerrainCorners, x: number, z: number): [number, number] | null {
  const [nw, ne, sw, se] = [corners.nw, corners.ne, corners.sw, corners.se]
  const bx = ne[0] - nw[0]
  const bz = ne[1] - nw[1]
  const cx = sw[0] - nw[0]
  const cz = sw[1] - nw[1]
  const dx = nw[0] - ne[0] - sw[0] + se[0]
  const dz = nw[1] - ne[1] - sw[1] + se[1]
  let u = 0.5
  let v = 0.5
  for (let k = 0; k < 12; k++) {
    const px = nw[0] + bx * u + cx * v + dx * u * v
    const pz = nw[1] + bz * u + cz * v + dz * u * v
    const ex = x - px
    const ez = z - pz
    const au = bx + dx * v
    const az = bz + dz * v
    const bu = cx + dx * u
    const bz2 = cz + dz * u
    const det = au * bz2 - bu * az
    if (Math.abs(det) < 1e-9) return null
    u += (ex * bz2 - bu * ez) / det
    v += (au * ez - ex * az) / det
    if (!Number.isFinite(u) || !Number.isFinite(v)) return null
  }
  return [u, v]
}

/** Height of the rendered terrain triangle at local XZ (matches buildSatelliteTerrainGeometry's triangulation). */
export function sampleGrandTerrainHeight(
  terrain: TerrainData,
  world: WorldData,
  corners: TerrainCorners | null,
  x: number,
  z: number,
): number {
  if (!corners) return sampleTerrainAtXZ(terrain, world, x, z) ?? terrain.minElevation
  const uv = inverseCornerUV(corners, x, z)
  if (!uv) return sampleTerrainAtXZ(terrain, world, x, z) ?? terrain.minElevation
  const { width, height, heights } = terrain
  if (width < 2 || height < 2) return terrain.minElevation
  const u = Math.min(1, Math.max(0, uv[0]))
  const v = Math.min(1, Math.max(0, uv[1]))
  const ci = Math.min(width - 1, Math.max(0, u * width - 0.5))
  const cj = Math.min(height - 1, Math.max(0, v * height - 0.5))
  const i0 = Math.min(width - 2, Math.max(0, Math.floor(ci)))
  const j0 = Math.min(height - 2, Math.max(0, Math.floor(cj)))
  const fx = Math.min(1, Math.max(0, ci - i0))
  const fy = Math.min(1, Math.max(0, cj - j0))
  const h00 = heights[j0 * width + i0]
  const h10 = heights[j0 * width + i0 + 1]
  const h01 = heights[(j0 + 1) * width + i0]
  const h11 = heights[(j0 + 1) * width + i0 + 1]
  if (fx + fy <= 1) return h00 + fx * (h10 - h00) + fy * (h01 - h00)
  return h11 + (1 - fx) * (h01 - h11) + (1 - fy) * (h10 - h11)
}

/** Raster (u, v) for local XZ; v is linear in latitude (same convention as the DEM raster). */
export function localToRasterUv(world: WorldData, corners: TerrainCorners | null, x: number, z: number): [number, number] {
  if (corners) {
    const uv = inverseCornerUV(corners, x, z)
    if (uv) return [Math.min(1, Math.max(0, uv[0])), Math.min(1, Math.max(0, uv[1]))]
  }
  const frame = terrainFrame(world)
  return [(x - frame.xMin) / frame.spanX, (z - frame.zMin) / frame.spanZ]
}

/** Satellite pixel fraction (u, v from top-left) for local XZ; v uses the Mercator un-projection. */
export function localToSatelliteUv(world: WorldData, corners: TerrainCorners | null, x: number, z: number): [number, number] {
  const frame = terrainFrame(world)
  const [u, v] = localToRasterUv(world, corners, x, z)
  const lat = frame.bbox.latMax - v * (frame.bbox.latMax - frame.bbox.latMin)
  return [u, satelliteMercatorV(lat, frame.bbox.latMin, frame.bbox.latMax)]
}



 
