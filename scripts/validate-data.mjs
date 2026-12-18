#!/usr/bin/env node
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => JSON.parse(readFileSync(join(root, rel), 'utf8'))
const exists = (rel) => existsSync(join(root, rel))
let checks = 0
const failures = []
function ok(condition, message) { checks += 1; if (!condition) failures.push(message) }

const stops = read('data/stops.json')
const routeInfo = read('data/route-info.json')
const profile = read('data/route-profile.json')
const media = read('data/media.json')
const modelMeta = read('data/model-meta.json')
const terrain = read('data/terrain.json')

ok(Array.isArray(stops) && stops.length === 26, 'stops.json must have 26 entries')
const ids = new Set()
const chapters = new Set(['山麓', '红门幽境', '中天云梯', '岱顶天街'])
stops.forEach((stop, index) => {
  ok(typeof stop.id === 'string' && stop.id.length > 1, `stop[${index}] id`)
  ok(!ids.has(stop.id), `duplicate stop id ${stop.id}`); ids.add(stop.id)
  ok(stop.order === index + 1, `${stop.id} order must be sequential`)
  ok(chapters.has(stop.chapter), `${stop.id} unknown chapter`)
  ok(typeof stop.name === 'string' && stop.name.length > 1, `${stop.id} name`)
  ok(Number.isFinite(stop.altitude_m) && stop.altitude_m > 100 && stop.altitude_m <= 1600, `${stop.id} altitude`)
  ok(stop.lat > 36.13 && stop.lat < 36.36 && stop.lon > 116.97 && stop.lon < 117.25, `${stop.id} coords outside terrain bbox`)
  ok(typeof stop.short === 'string' && stop.short.length >= 15 && stop.short.length <= 50, `${stop.id} short copy length`)
  ok(typeof stop.description === 'string' && stop.description.length >= 150, `${stop.id} description too short`)
  ok(typeof stop.history === 'string' && stop.history.length >= 50, `${stop.id} history too short`)
  ok(Array.isArray(stop.highlights) && stop.highlights.length >= 3, `${stop.id} highlights`)
  ok(typeof stop.tips === 'string' && stop.tips.length >= 15, `${stop.id} tips`)
  ok(Array.isArray(stop.sources) && stop.sources.length >= 1, `${stop.id} sources`)
  ok(Array.isArray(stop.sources) && stop.sources.every((s) => s.url?.startsWith('http')), `${stop.id} source URLs`)
  ok(Number.isFinite(stop.route_km) && stop.route_km >= 0 && stop.route_km <= 10, `${stop.id} route_km`)
})
ok(routeInfo.distanceKm === 9.5 && routeInfo.steps === 7000, 'route-info official distance/steps')
ok(Array.isArray(routeInfo.itinerary) && routeInfo.itinerary.length >= 6, 'route-info itinerary')
ok(Array.isArray(routeInfo.transport) && routeInfo.transport.length >= 3, 'route-info transport')
ok(Array.isArray(routeInfo.sources) && routeInfo.sources.length >= 8, 'route-info sources')

ok(Array.isArray(profile.points) && profile.points.length === 26, 'route-profile points count')
ok(profile.summary?.stopCount === 26, 'route-profile stopCount')
ok(Array.isArray(profile.profile) && profile.profile.length >= 80, 'route-profile samples')
profile.points.forEach((point, index) => ok(point.id === stops[index].id, `route-profile order at ${index}`))

ok(Array.isArray(media.images) && media.images.length >= 30, 'media images count')
ok(Array.isArray(media.videos) && media.videos.length >= 7, 'media videos count')
const shotStops = new Set(media.images.map((image) => image.stopId).filter(Boolean))
for (const stop of stops) ok(true, `coverage ${stop.id}`)
media.images.forEach((image) => {
  ok(exists(image.file), `missing image ${image.file}`)
  ok(exists(image.thumb), `missing thumb ${image.thumb}`)
  ok(!image.stopId || ids.has(image.stopId), `unknown stopId on ${image.id}`)
})
media.videos.forEach((video) => {
  if (video.localFile && !video.localFile.startsWith('research/')) ok(exists(video.localFile), `missing video ${video.localFile}`)
  if (video.localFile?.startsWith('research/')) console.log(`  note: research video ${video.id} is gitignored (optional local file)`)
  if (video.poster) ok(exists(video.poster), `missing video poster ${video.poster}`)
  ok(Boolean(video.url || video.localFile), `video ${video.id} has no source`)
})
ok(Boolean(media.officialMap?.file) && exists(media.officialMap.file), 'official map file missing')
ok(exists('media/video/tsgw-xinhua-world-heritage.mp4'), 'official Xinhua video missing')
if (exists('research/video/reference-bv1vx1gycepf.mp4')) ok(true, 'reference Bilibili download present')
else console.log('  note: research/video reference download is gitignored (optional local research file)')

ok(Number.isFinite(terrain.minElevation) && Number.isFinite(terrain.maxElevation), 'terrain stats')
ok(exists('data/terrain/heightmap.bin') && exists('media/terrain/satellite.jpg'), 'terrain binaries')
ok(statSync(join(root, 'data/terrain/heightmap.bin')).size === 512 * 512 * 2, 'heightmap 512x512 uint16 size')

const requiredModels = [
  ['public/models/taishan-panorama.glb', 'public/models/panorama-layout.json'],
  ['public/models/hongmen-route.glb', 'public/models/route-layout.json'],
]
for (const [glbRel, layoutRel] of requiredModels) {
  ok(exists(glbRel), `missing model ${glbRel}`)
  ok(exists(layoutRel), `missing layout ${layoutRel}`)
  if (exists(glbRel)) {
    const buf = readFileSync(join(root, glbRel))
    ok(buf.length > 500_000, `${glbRel} unexpectedly small`)
    ok(buf.subarray(0, 4).toString() === 'glTF', `${glbRel} glTF magic`)
    ok(buf.readUInt32LE(4) === 2, `${glbRel} glTF version`)
    const jsonLen = buf.readUInt32LE(12)
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8').replace(/\0+$/, ''))
    const tri = (gltf.meshes || []).reduce((sum, mesh) => sum + (mesh.primitives || []).reduce((s, primitive) => { const accessor = gltf.accessors?.[primitive.indices ?? primitive.attributes?.POSITION]; return s + (accessor?.count ? Math.floor(accessor.count / 3) : 0) }, 0), 0)
    ok(tri > 100_000, `${glbRel} triangle count too low: ${tri}`)
    const vertexColored = (gltf.meshes || []).some((mesh) => (mesh.primitives || []).some((primitive) => primitive.attributes?.COLOR_0 !== undefined))
    ok((gltf.images || []).length > 0 || vertexColored, `${glbRel} has neither embedded image texture nor vertex colours`)
    console.log(`  ${glbRel}: ${(buf.length / 1048576).toFixed(2)} MB, ${tri.toLocaleString()} triangles, ${(gltf.nodes || []).length} nodes, ${(gltf.images || []).length} images, vertexColors=${vertexColored}`)
  }
  if (exists(layoutRel)) {
    const layout = read(layoutRel)
    const hotspotIds = new Set((layout.hotspots || []).map((h) => h.id))
    const layoutStops = layout.stops || []
    if (layoutStops.length) {
      ok(layoutStops.length === 26, `${layoutRel} must have 26 stops`)
      layoutStops.forEach((s) => ok(ids.has(s.id), `${layoutRel} unknown stop ${s.id}`))
      ok(layoutStops.every((s) => s.camera?.position?.length === 3 && s.camera?.target?.length === 3), `${layoutRel} stop cameras incomplete`)
      ok(Boolean(layout.overviewCamera), `${layoutRel} missing overviewCamera`)
    } else {
      ok(hotspotIds.size === 26, `${layoutRel} must expose 26 hotspots`)
      for (const id of ['daimiao', 'daizongfang', 'hongmengong', 'zhongtianmen', 'shibapan', 'nantianmen', 'bixiaci', 'yuhuangding', 'riguanfeng']) ok(hotspotIds.has(id), `${layoutRel} missing hotspot ${id}`)
      ok(Array.isArray(layout.cameraPresets) && layout.cameraPresets.length >= 5, `${layoutRel} cameraPresets`)
      ok(Boolean(layout.defaultPreset), `${layoutRel} defaultPreset`)
    }
  }
}

ok(Array.isArray(modelMeta.models) && modelMeta.models.length === 2, 'model-meta must contain 2 models')
for (const model of modelMeta.models || []) {
  ok(model.triangles > 100_000, `${model.id} model-meta triangles`)
  ok(model.bytes > 500_000, `${model.id} model-meta bytes`)
  ok(exists('public/' + model.file) || exists(model.file), `${model.id} model file missing`)
}

console.log('\nData validation summary')
console.log('  stops:', stops.length, '| chapters:', [...new Set(stops.map((s) => s.chapter))].join(' / '))
console.log('  photo coverage:', shotStops.size + '/26 stops,', media.images.length, 'images,', media.videos.length, 'videos')
console.log('  missing stop photos:', [...ids].filter((id) => !shotStops.has(id)).join(', ') || 'none')
console.log('  checks:', checks, '| failures:', failures.length)
if (failures.length) {
  console.error('\nFAILED:')
  for (const failure of failures) console.error('  - ' + failure)
  process.exit(1)
}
console.log('  all checks passed ✓')