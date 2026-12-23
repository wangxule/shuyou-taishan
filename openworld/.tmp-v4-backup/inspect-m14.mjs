import { readFile, stat } from 'node:fs/promises'
const mm = JSON.parse(await readFile('../public/v4/corridor/man18-full-manifest.json','utf8'))
const am = JSON.parse(await readFile('../public/v4/corridor/allpaving/allpaving-manifest.json','utf8'))
console.log('man18 keys', Object.keys(mm)); console.log('man18 totals', JSON.stringify(mm.totals)); console.log('man18 chunk0', JSON.stringify(mm.chunks[0])); console.log('man18 s ranges:', mm.chunks.map(c=>c.sFrom+'-'+c.sTo).join('|'))
console.log('allpaving keys', Object.keys(am)); console.log('am totals', JSON.stringify(am.totals)); console.log('am chunk0', JSON.stringify(am.chunks[0])); console.log('am chunk1', JSON.stringify(am.chunks[1])); console.log('am chunk2', JSON.stringify(am.chunks[2])); console.log('am chunk3', JSON.stringify(am.chunks[3]))
console.log('materials', JSON.stringify([...new Set(am.chunks.map(c=>c.material||c.mat||c.materialName||'?'))]))
const tm = JSON.parse(await readFile('../public/v4/textures/textures-manifest.json','utf8')); console.log('textures keys', Object.keys(tm)); console.log('tex sets', JSON.stringify(Object.keys(tm.sets||tm.textures||tm)).slice(0,800))
const {readdir} = await import('node:fs/promises')
for (const d of ['granite_paving','stair_tread','stone_balustrade']) console.log(d, (await readdir('../public/v4/textures/'+d)).join(','))