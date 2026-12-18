// Merge the two modeler records into the single metadata file consumed by the app.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (name) => JSON.parse(readFileSync(join(root, 'data', name), 'utf8'))
const panorama = read('model-panorama.json')
const route = existsSync(join(root, 'data/model-route.json')) ? read('model-route.json') : null

const meta = {
  generatedAt: new Date().toISOString(),
  plugin: {
    name: 'dsh-blender-anything',
    version: '0.2.0',
    repo: 'https://github.com/wangxule/dsh-blender-anything',
    release: 'https://github.com/wangxule/dsh-blender-anything/releases/tag/v0.2.0',
    pr: 'https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/24208',
    caseStudy: 'https://github.com/wangxule/dsh-blender-anything/blob/main/docs/case-study-shuyou-taishan.md',
  },
  models: [
    {
      id: panorama.id,
      title: panorama.title,
      subtitle: panorama.subtitle,
      description: '以 512×512 SRTM 高程生成 300×300 的地形网格，并把 1536×1536 卫星影像贴回山体；含岩层裙边、双层石质台座、红门御道金线与 26 个坐标锚点。真实 DEM 垂直夸张 5.91×。',
      file: panorama.file,
      layout: panorama.layout,
      reviewImage: panorama.reviewImage,
      triangles: panorama.triangles,
      vertices: panorama.vertices,
      objects: panorama.objects,
      materials: panorama.materials,
      bytes: panorama.bytes,
      builtAt: panorama.builtAt,
      iterations: panorama.iterations,
      planParts: panorama.planParts,
      evidence: panorama.evidence,
      referenceCount: panorama.referenceCount,
      projectDir: panorama.projectDir,
      notes: panorama.notes,
    },
  ],
  verification: {
    note: 'Counts come from the modelers\' records and the app validation script re-parses the exported GLBs.',
  },
}

if (route) {
  meta.models.push({
    id: route.id,
    title: route.title,
    subtitle: route.subtitle || '',
    description: route.description || '沿真实站点相对位置与海拔抬升的 26 站数字长卷沙盘：从岱庙到日观峰·拱北石，包含 26 处可辨识的胜迹模型、连续石阶盘道、松林、云带与题刻匾额。',
    file: route.file,
    layout: route.layout,
    reviewImage: route.reviewImage || 'models/route-review.jpg',
    triangles: route.triangles,
    vertices: route.vertices,
    objects: route.objects,
    materials: route.materials,
    bytes: route.bytes,
    builtAt: route.builtAt,
    iterations: route.iterations,
    planParts: route.planParts,
    evidence: route.evidence,
    referenceCount: route.referenceCount,
    projectDir: route.projectDir,
    notes: route.notes || [],
  })
}

writeFileSync(join(root, 'data/model-meta.json'), JSON.stringify(meta, null, 2) + '\n')
console.log(`model-meta: ${meta.models.length} models, ${meta.models.reduce((sum, m) => sum + (m.triangles || 0), 0).toLocaleString()} triangles`)
