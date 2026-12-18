// Material/texture richness audit for the three v2 pilot GLBs (read-only).
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
for (const id of ['daimiao', 'hongmengong', 'shibapan']) {
  const f = join(root, 'public/v2/models/pilots', id + '.glb')
  if (!existsSync(f)) { console.log(id, 'missing'); continue }
  const b = readFileSync(f), jsonLen = b.readUInt32LE(12)
  const j = JSON.parse(b.subarray(20, 20 + jsonLen).toString('utf8'))
  const ms = j.materials ?? []
  const c = {
    bytes: b.length, materials: ms.length,
    baseColorTex: ms.filter(m => m.pbrMetallicRoughness?.baseColorTexture).length,
    normalTex: ms.filter(m => m.normalTexture).length,
    roughMetalTex: ms.filter(m => m.pbrMetallicRoughness?.metallicRoughnessTexture).length,
    occlusionTex: ms.filter(m => m.occlusionTexture).length,
    emissive: ms.filter(m => m.emissiveTexture || (m.emissiveFactor || []).some(x => x > 0)).length,
    alphaMASK: ms.filter(m => m.alphaMode === 'MASK').length,
    alphaBLEND: ms.filter(m => m.alphaMode === 'BLEND').length,
    images: (j.images ?? []).length, textures: (j.textures ?? []).length,
    externalImages: (j.images ?? []).filter(im => im.uri).length,
    animations: (j.animations ?? []).length,
  }
  console.log(id, JSON.stringify(c))
}
