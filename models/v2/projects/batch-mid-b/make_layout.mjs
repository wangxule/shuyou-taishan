// Build public/v2/layout/<id>.json for the batch-mid-b landmarks from build_meta.json + curated notes.
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..', '..', '..', '..')
const OUT = join(ROOT, 'public', 'v2', 'layout')

const CREDIT = '泰山风景名胜区管理委员会（泰山景区官网）'
const SRC = {
  yunbuqiao: 'https://tsgw.taian.gov.cn/art/2018/5/16/art_363469_10321322.html',
  wudafusong: 'https://tsgw.taian.gov.cn/art/2021/5/26/art_363479_10320188.html',
  wangrensong: 'https://tsgw.taian.gov.cn/art/2021/5/26/art_363479_10320188.html',
}

const META = {
  yunbuqiao: {
    name: '云步桥 · 云桥飞瀑',
    elevationM: 892,
    refs: [
      ['media/images/yunbuqiao-1.jpg', '云步桥与云桥飞瀑：御帐坪崖壁、瀑布与「河山元脉」题刻（泰山景区官网《云步桥和仙人桥》）', 'https://tsgw.taian.gov.cn/art/2018/5/16/art_363469_10321322.html'],
      ['media/images/yunbuqiao-2.jpg', '云步桥单孔石拱、盘道石阶与飞瀑俯瞰', 'https://tsgw.taian.gov.cn/art/2018/5/16/art_363469_10321322.html'],
      ['media/images/yunbuqiao-3.jpg', '云桥飞瀑近景：断崖跌水与石壁', 'https://tsgw.taian.gov.cn/art/2018/5/16/art_363469_10321322.html'],
    ],
    notes: [
      '官方尺寸：桥长 12.2 m、宽 4.35 m、单孔跨度 11.8 m（data/stops.json 引《泰安市情》2016-2）；未放大建筑，1 unit = 1 m。',
      '云桥飞瀑按官方 2018 页「4 米高陡崖」取崖顶→潭面落差约 4.2 m，崖壁宽约 10 m；崖顶御帐坪 y≈1.0，潭面 y≈−2.95，桥面 y=0。',
      '题刻：『河山元脉』按 yunbuqiao-1 照片实读，右起（画面左→右为「脉元山河」）；『雲橋飛瀑』（1928 杨其观题，桥北 10 m）、『籋雲天衢』（邵元冲题，桥下西首）、『雲步橋』（1937 杨承训题）据泰山石刻登记，版式无照片，按竖排示意（推定）；『紅橋飛瀑』据 stops.json 崖壁题刻记载（字序/位置示意）。题记全文未上石（原录文有缺字）。',
      '酌泉亭：官方述为观瀑亭/酌泉亭（清泰安知县毛澂建）；模型取方亭、灰瓦、红柱的示意形制，无实测平立面；亭额「酌泉亭」为亭名示意（右起），非古匾。',
      '地形、崖壁、岩石与松/阔叶植被为程序化示意（alpha 针叶/叶簇卡）；无实测地形断面。',
    ],
  },
  wudafusong: {
    name: '五大夫松 · 五松亭',
    elevationM: 914,
    refs: [
      ['media/images/wudafusong-1.jpg', '五大夫松石坊（额题「五大夫松」，右起）与飞来石（红字「飞来石」，右起）', 'https://tsgw.taian.gov.cn/art/2021/5/26/art_363479_10320188.html'],
      ['media/images/wudafusong-2.jpg', '五松亭、侧殿、两株古松与盘道石阶航拍（泰山世界地质公园《古建筑·五松亭》）', 'https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320984.html'],
    ],
    notes: [
      '坊额『五大夫松』按 wudafusong-1 照片右起（画面左→右「松夫大五」）；飞来石按同照片右起「飞来石」（画面左→右「石来飞」）。',
      '今存两株古松为清雍正八年（1730）丁皂保奉诏补植（官方 2026 古树名木页），非秦代原物；「五大夫」为秦官爵，不是五株松。',
      '五大夫松坊高约 5.3 m、面宽约 4.6 m；五松亭面阔 13.4 m、深 7.8 m、脊高约 8.8 m —— 均按照片/人物比例估算（estimated），无公开实测数据。石坊按 1984 年重修的二柱一间石顶形制示意。',
      '乾隆《咏五大夫松》仅前四句有可靠录文，诗碑刻节录四句并标「节录」；后文未核，未刻。『秦松挺秀』未证实另有刻石，未刻。',
      '『五松亭』匾额为亭名示意（官方有亭名，未证悬匾）；台地、石阶、侧殿、石栏按 wudafusong-2 航拍布置示意。',
      '地形、岩石与松/阔叶植被为程序化示意（alpha 针叶/叶簇卡）。',
    ],
  },
  wangrensong: {
    name: '望人松 · 招手枝',
    elevationM: 920,
    refs: [
      ['media/images/wangrensong-1.jpg', '望人松：主干向东南倾斜，一枝自 3 m 余高处斜伸下垂如臂，树冠如华盖', 'https://tsgw.taian.gov.cn/art/2021/5/26/art_363479_10320188.html'],
    ],
    notes: [
      '官方古树名木（2026）：高 7.52 m、胸径 77.1 cm、冠幅 14.8×15 m、树龄 500 余年；模型树高约 7.5 m、冠幅约 14 m。',
      '主干略向东南倾斜，一枝自 3 m 余高处斜伸而出、下垂如臂（wudafusong-1 与官方描述）；华盖状树冠由 alpha 针叶卡 + 枝干管状网格构成。',
      '望人松没有可靠的古匾/刻石录文：模型未造任何题刻文字。',
      '东南侧观景台、石栏与盘道为示意（官方：「五松亭盘路旁远眺最神似」）；地形与远山为程序化示意，不是实测山体。',
      'hero 机位为仰视（相机低于 target）；viewer 会按全部机位的最大极角动态放宽 maxPolarAngle。',
    ],
  },
  chaoyangdong: {
    name: '朝阳洞 · 御风崖万丈碑',
    elevationM: 1000,
    refs: [
      ['media/images/chaoyangdong-1.jpg', '朝阳洞东御风崖乾隆《咏朝阳洞》诗刻（俗称「万丈碑」）远眺（泰山景区官网《题诗、题联石刻》）', 'https://tsgw.taian.gov.cn/art/2021/6/16/art_162237_10286433.html'],
    ],
    notes: [
      '朝阳洞：天然石洞，坐北朝南，洞深约十几米、宽约四五米（data/stops.json 引官方/方志）；模型洞口宽约 4.4 m、洞深约 11 m。',
      '万丈碑：乾隆十三年（1748）御制《咏朝阳洞》五言诗，刻于洞东御风崖；诗 6 句 30 字 + 款「乾隆戊辰春仲御筆」，据泰山管委 2023 官方录文；异文「窗牖/窗牅」「戒株守/戎株守」从官方 2023 页作「窗牖」「戒株守」。文献称 6 行、满行 12 字、字径近米（另一说字径 3 尺、高约 30 m、宽约 12 m）—— 本模型碑面约 10.8×14.2 m、字径约 1.0 m，排布为按文献的近似示意。',
      '洞口「朝陽洞」三字无法确认古刻，模型仅以「示意题名」小碑标示（非古刻）；未把它当作已证实题刻。',
      '洞内线刻碧霞元君像为按记载绘制的示意线刻画（非原刻摹本）；神龛、供桌、香炉为示意陈设。',
      '洞前平台、石阶、石栏、崖壁地形、松/阔叶植被为程序化示意。',
    ],
  },
}

for (const id of Object.keys(META)) {
  const mp = join(HERE, id, 'build_meta.json')
  if (!existsSync(mp)) { console.log('skip (no build_meta):', id); continue }
  const m = JSON.parse(readFileSync(mp, 'utf8'))
  const g = m.glb
  const md = META[id]
  const layout = {
    id,
    name: md.name,
    glb: 'v2/models/landmarks/' + id + '.glb',
    units: 'm',
    dimensionsM: m.dimensionsM,
    bbox: m.bbox,
    originNote: m.originNote,
    elevationM: md.elevationM,
    cameras: m.cameras,
    defaultCamera: m.defaultCamera,
    orbit: m.orbit,
    references: md.refs.map(([file, caption, sourceUrl]) => ({ file, caption, credit: CREDIT, sourceUrl })),
    stats: {
      triangles: g.triangles,
      vertices: m.meshStats.verticesRaw,
      objects: m.meshStats.meshObjects,
      materials: g.materials,
      textures: g.textures,
      images: g.images,
      baseColorTextures: g.baseColorTextures,
      normalTextures: g.normalTextures,
      alphaMaskMaterials: g.alphaMask,
      alphaBlendMaterials: g.alphaBlend,
      bytes: g.bytes,
      glbVersion: g.glbVersion,
    },
    sourceProject: 'models/v2/projects/batch-mid-b',
    notes: md.notes,
  }
  for (const r of layout.references) {
    if (!existsSync(join(ROOT, r.file))) throw new Error('missing reference ' + r.file)
  }
  const gp = join(ROOT, 'public', 'v2', 'models', 'landmarks', id + '.glb')
  if (!existsSync(gp)) throw new Error('missing glb ' + gp)
  const realBytes = statSync(gp).size
  if (realBytes !== g.bytes) layout.stats.bytes = realBytes
  writeFileSync(join(OUT, id + '.json'), JSON.stringify(layout, null, 2) + '\n')
  console.log('wrote layout', id, layout.stats.triangles, 'tris', layout.stats.bytes, 'bytes', layout.cameras.length, 'cams')
}
