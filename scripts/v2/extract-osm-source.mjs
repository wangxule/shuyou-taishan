// Turn the cached Overpass responses in .tmp/geo-v2/ into the checked-in source snapshot
// under data/v2/geo/source/. Run once after fetch-osm-geo.mjs; build-geo.mjs reads these files.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const P = (p) => path.join(root, p)
const read = (p) => JSON.parse(fs.readFileSync(P(p), 'utf8'))
const write = (p, v) => { fs.mkdirSync(path.dirname(P(p)), { recursive: true }); fs.writeFileSync(P(p), JSON.stringify(v) + '\n') }

const corridor = read('.tmp/geo-v2/corridor.json')
const south = read('.tmp/geo-v2/south-highways.json')
const aerial = read('.tmp/geo-v2/aerialways.json')
const named = read('.tmp/geo-v2/named.json')

const WALK = new Set(['path', 'footway', 'steps', 'pedestrian'])
const ROAD = new Set(['residential', 'living_street', 'service', 'unclassified', 'tertiary', 'secondary'])
const URBAN_MAX_LAT = 36.2115

const southKeep = south.elements.filter((w) => {
  const hw = w.tags?.highway
  if (!w.geometry || !w.nodes || w.geometry.length < 2) return false
  if (WALK.has(hw)) return true
  return ROAD.has(hw) && w.geometry.every((g) => g.lat <= URBAN_MAX_LAT)
})

const anchorIds = [4267566392, 13298430822, 3444365415]
const anchors = named.elements.filter((e) => anchorIds.includes(e.id) || /索道(站|上站|下站)/.test(e.tags?.name || ''))

write('data/v2/geo/source/osm-hongmen-walkways.json', corridor)
write('data/v2/geo/source/osm-south-approach-roads.json', { ...south, elements: southKeep })
write('data/v2/geo/source/osm-aerialways.json', aerial)
write('data/v2/geo/source/osm-anchors.json', { ...named, elements: anchors })
write('data/v2/geo/source/manifest.json', {
  generatedAt: '2026-12-18',
  license: '© OpenStreetMap contributors, ODbL 1.0 — https://www.openstreetmap.org/copyright',
  endpoint: 'https://overpass-api.de/api/interpreter (POST text/plain, User-Agent shuyou-taishan-v2-geo/0.2)',
  queries: {
    'osm-hongmen-walkways.json': 'way["highway"~"^(path|footway|steps|pedestrian)$"](36.185,117.085,36.262,117.14) + summit bbox (36.252,117.092,36.262,117.112); out body geom;',
    'osm-south-approach-roads.json': 'way["highway"](36.185,117.105,36.225,117.14); out body geom — filtered to walkway classes plus urban road connector classes with all vertices lat <= 36.2115 (to bridge the disconnected 岱庙→红门 OSM walkway graph).',
    'osm-aerialways.json': 'way/node/relation["aerialway"](36.13,116.95,36.36,117.25); out body geom;',
    'osm-anchors.json': 'node/way["name"](36.185,117.085,36.262,117.14); out tags center — filtered to 十八盘 anchor nodes 4267566392, 13298430822, 3444365415 + 索道站 nodes.',
  },
  counts: { corridorWays: corridor.elements.length, southKept: southKeep.length, aerialElements: aerial.elements.length, anchors: anchors.length },
})
console.log('source snapshots written:', JSON.parse(fs.readFileSync(P('data/v2/geo/source/manifest.json'), 'utf8')).counts)

