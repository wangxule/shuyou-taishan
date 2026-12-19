import fs from 'node:fs'
const file = process.argv[2]
const buf = fs.readFileSync(file)
const jsonLen = buf.readUInt32LE(12)
const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'))
const anims = (json.animations || []).map(a => ({ name: a.name, channels: a.channels.length, dur: Math.max(...a.samplers.map(s => json.accessors[s.input].max?.[0] ?? 0)) }))
console.log(JSON.stringify({
  file, bytes: buf.length,
  meshes: (json.meshes||[]).map(m => m.name),
  nodes: (json.nodes||[]).length,
  skins: (json.skins||[]).map(s => ({ joints: s.joints.length, skeleton: s.skeleton })),
  materials: (json.materials||[]).map(m => m.name),
  textures: (json.textures||[]).length, images: (json.images||[]).length,
  animations: anims,
  requiredExtensions: json.extensionsRequired || []
}, null, 1))
const roots = json.nodes.filter(n => !(json.nodes.some(p => (p.children||[]).includes(json.nodes.indexOf(n)))))
console.log('root nodes:', roots.map(n => n.name))
if (json.skins?.[0]) console.log('joint names:', json.skins[0].joints.map(i => json.nodes[i].name).join(', '))