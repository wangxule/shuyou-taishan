/**
 * Copy only the P0/P1 assets from the existing site into this standalone spike.
 * Source of truth remains ../public and ../data; this script never modifies it.
 */
import { cp, mkdir, readFile, writeFile, readdir, rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const oldRoot = resolve(root, '..')
const oldPublic = join(oldRoot, 'public')
const out = join(root, 'public', 'data')

await mkdir(out, { recursive: true })

// The app shell icon (served from the project root, not under public/data).
await cp(join(oldRoot, 'public', 'favicon.svg'), join(root, 'public', 'favicon.svg'), { force: true })

const copies = [
  ['v3/street/street-full.glb', 'street/street-full.glb'],
  ['v3/street/street-colliders.json', 'street/street-colliders.json'],
  ['v3/street/street-layout.json', 'street/street-layout.json'],
  ['v3/corridor/manifest.json', 'corridor/manifest.json'],
  ['v3/corridor/profile.json', 'corridor/profile.json'],
  ['v3/corridor/corridor-041.glb', 'corridor/corridor-041.glb'],
  ['v3/corridor/corridor-042.glb', 'corridor/corridor-042.glb'],
  ['v3/corridor/props-shibapan.glb', 'corridor/props-shibapan.glb'],
]

for (const [src, dst] of copies) {
  await cp(join(oldPublic, src), join(out, dst), { force: true })
  console.log('copied', src, '->', dst)
}

// B1/B2: the full 10.4 km corridor needs all 66 chunks. They are still source
// assets; the bake (build-world) decides cells/collision and records hashes.
for (const f of await readdir(join(oldPublic, 'v3', 'corridor'))) {
  if (/^corridor-\d{3}\.glb$/.test(f)) {
    await cp(join(oldPublic, 'v3', 'corridor', f), join(out, 'corridor', f), { force: true })
  }
}
console.log('copied all corridor-*.glb chunks')

// M12 v4 realistic art sets (M13): allpaving 66 chunks + man18 full 11 chunks +
// shared external PBR textures. Relative texture URIs (../textures/... and
// ../../textures/...) resolve unchanged under public/data/v4.
await rm(join(out, 'v4'), { recursive: true, force: true })
await cp(join(oldPublic, 'v4'), join(out, 'v4'), { recursive: true, force: true })
console.log('copied v4 tree (corridor man18, allpaving, textures)')

// Minimal cell manifest: the source assets are still unsplit; this exposes the seam
// where the future bake/pipeline replaces the single-GLB prototypes with cells.
const manifest = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  units: 'metres',
  crs: 'local x=east,y=up,z=south (same as shuyou-taishan public data)',
  zones: [
    {
      id: 'street',
      title: '关帝庙 → 红门宫古街',
      sRange: [1652.6, 1897.5],
      kind: 'street',
      assets: {
        visual: ['street/street-full.glb'],
        colliders: 'street/street-colliders.json',
        layout: 'street/street-layout.json',
      },
      notes: '单 GLB 原型，尚未拆分为 100m cells；P0 用于验证操作/碰撞/渲染可行性。',
    },
    {
      id: 'stairs',
      title: '十八盘起始段',
      sRange: [8251.5, 8340],
      kind: 'stairs',
      assets: {
        visual: ['corridor/corridor-041.glb', 'corridor/corridor-042.glb', 'corridor/props-shibapan.glb'],
        profile: 'corridor/profile.json',
        corridorManifest: 'corridor/manifest.json',
      },
      notes: 'P0 只接 2 个 corridor chunk + props；首次行走前仍需验证地面/台阶碰撞与起点。',
    },
  ],
}

await writeFile(join(out, 'cells.manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log('wrote public/data/cells.manifest.json')
