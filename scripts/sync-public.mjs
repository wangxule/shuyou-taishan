// Copies app-facing media into public/ (the Vite public dir) without duplicating it in git.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const map = [
  ['media/images', 'public/media/images'],
  ['media/thumbs', 'public/media/thumbs'],
  ['media/posters', 'public/media/posters'],
  ['media/official', 'public/media/official'],
  ['media/video', 'public/media/video'],
  ['media/terrain', 'public/media/terrain'],
]
for (const [from, to] of map) {
  const src = join(root, from)
  if (!existsSync(src)) continue
  const dest = join(root, to)
  mkdirSync(dirname(dest), { recursive: true })
  rmSync(dest, { recursive: true, force: true })
  cpSync(src, dest, { recursive: true })
  console.log(`[sync-public] ${from} -> ${to}`)
}

// v2 preview data: the page reads data/v2/* and the DEM heightmap from public/v2/.
const v2Map = [
  ['data/v2', 'public/v2/data'],
  ['data/terrain', 'public/v2/terrain'],
]
for (const [from, to] of v2Map) {
  const src = join(root, from)
  if (!existsSync(src)) continue
  const dest = join(root, to)
  mkdirSync(dirname(dest), { recursive: true })
  rmSync(dest, { recursive: true, force: true })
  cpSync(src, dest, { recursive: true })
  console.log(`[sync-public] ${from} -> ${to}`)
}
