// Fetch OSM/Overpass source data for the v2 Hongmen corridor geodata proposal.
// Usage: node scripts/v2/fetch-osm-geo.mjs
// Raw responses are cached under .tmp/geo-v2/ (not committed); derived data lives in data/v2/geo/.
import { mkdirSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const outDir = join(root, '.tmp', 'geo-v2')
mkdirSync(outDir, { recursive: true })
const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
]
const UA = 'shuyou-taishan-v2-geo/0.2 (research; contact via repo issues)'

const queries = {
  corridor: `[out:json][timeout:180];
(way["highway"~"^(path|footway|steps|pedestrian)$"](36.185,117.085,36.262,117.14);
 way["highway"~"^(path|footway|steps|pedestrian)$"](36.252,117.092,36.262,117.112););
out body geom;`,
  aerialways: `[out:json][timeout:120];
(way["aerialway"](36.13,116.95,36.36,117.25);
 node["aerialway"](36.13,116.95,36.36,117.25);
 relation["aerialway"](36.13,116.95,36.36,117.25););
out body geom;`,
  named: `[out:json][timeout:120];
(node["name"](36.185,117.085,36.262,117.14);
 way["name"](36.185,117.085,36.262,117.14););
out tags center;`,
}

async function run(name) {
  const file = join(outDir, name + '.json')
  if (existsSync(file) && statSync(file).size > 1000) {
    console.log('[cache]', name, statSync(file).size)
    return
  }
  let lastErr
  for (let attempt = 0; attempt < 4; attempt++) {
    for (const endpoint of ENDPOINTS) {
      try {
        console.log('[fetch]', name, 'via', endpoint, 'attempt', attempt + 1)
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'User-Agent': UA },
          body: queries[name],
          signal: AbortSignal.timeout(240000),
        })
        const text = await res.text()
        if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + text.slice(0, 200))
        const json = JSON.parse(text)
        if (!Array.isArray(json.elements)) throw new Error('no elements: ' + text.slice(0, 200))
        writeFileSync(file, JSON.stringify(json))
        console.log('[ok]', name, json.elements.length, 'elements', statSync(file).size, 'bytes')
        return
      } catch (e) {
        lastErr = e
        console.log('[fail]', endpoint, e.message?.slice(0, 200))
      }
    }
    await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)))
  }
  throw lastErr
}

for (const name of Object.keys(queries)) await run(name)
console.log('done')
