
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
const W = 'D:/project/opensource/shuyou-taishan';
const P = join(W, 'models/v2/projects/batch-mid-a');
const PUBGLB = join(W, 'public/v2/models/landmarks');
const PUBLAY = join(W, 'public/v2/layout');
mkdirSync(PUBGLB, { recursive: true }); mkdirSync(PUBLAY, { recursive: true });

function stats(id) {
  const f = join(P, 'deliverables', id + '.glb');
  const b = readFileSync(f);
  const jl = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + jl).toString('utf8'));
  let tris = 0, verts = 0, prims = 0;
  for (const m of j.meshes || []) for (const p of m.primitives || []) {
    if ((p.mode ?? 4) !== 4) continue;
    prims++;
    tris += Math.floor((p.indices !== undefined ? j.accessors[p.indices].count : j.accessors[p.attributes.POSITION].count) / 3);
    verts += j.accessors[p.attributes.POSITION].count;
  }
  const ms = j.materials || [];
  let mn = [1e9,1e9,1e9], mx = [-1e9,-1e9,-1e9];
  for (const m of j.meshes || []) for (const p of m.primitives || []) {
    const a = j.accessors[p.attributes.POSITION]; if (!a?.min) continue;
    for (let i=0;i<3;i++){ mn[i]=Math.min(mn[i],a.min[i]); mx[i]=Math.max(mx[i],a.max[i]); }
  }
  const sha = createHash('sha256').update(b).digest('hex');
  return { tris, verts, prims, meshes: (j.meshes||[]).length, nodes: (j.nodes||[]).length,
    materials: ms.length, images: (j.images||[]).length, textures: (j.textures||[]).length,
    baseColorTex: ms.filter(m=>m.pbrMetallicRoughness?.baseColorTexture).length,
    normalTex: ms.filter(m=>m.normalTexture).length,
    alphaMASK: ms.filter(m=>m.alphaMode==='MASK').length,
    externalImages: (j.images||[]).filter(im=>im.uri).length,
    bytes: b.length, sha256: sha,
    bbox: {min: mn.map(v=>+v.toFixed(2)), max: mx.map(v=>+v.toFixed(2))},
    dims: [mx[0]-mn[0], mx[1]-mn[1], mx[2]-mn[2]].map(v=>+v.toFixed(2)) };
}

const ids = ['huimaling', 'zhongtianmen', 'kuaihuosanli'];
const S = {}; for (const id of ids) S[id] = stats(id);
console.log(JSON.stringify(S, null, 1));

const layouts = {};

// ---------------- huimaling ----------------
{
  const s = S.huimaling;
  layouts.huimaling = {
    id: 'huimaling',
    name: '回马岭 · 石坊与古石关盘道',
    glb: 'v2/models/landmarks/huimaling.glb',
    units: 'm',
    dimensionsM: { x: s.dims[0], y: s.dims[1], z: s.dims[2] },
    bbox: s.bbox,
    coreBBox: { min: [-24, -8, -26], max: [24, 12, 22] },
    originNote: '局部米制：+X 东、+Y 上、+Z 南（北=−Z）。原点 = 回马岭石坊中心，y=0 为石坊下盘道平台（海拔 669 m，据《泰安历史文化遗迹志》）。南来石阶自 z=+16 的 −5.1 m 升至 z=+3 的 0 m；坊北石阶自 z=−3 的 0 m 升至 z=−15 的 +5.1 m。',
    elevationM: { base: 669, note: '海拔 669 m 据《泰安历史文化遗迹志》回马岭坊条（东经117°06′27.8″，北纬36°14′07.3″）；模型内部相对高差为设计推定。' },
    cameras: [
      { id: 'hero', name: '回马岭石坊 · 自南来盘道仰看', position: [0.7, 2.9, 12.2], target: [0.0, 2.0, 0.0], fov: 50 },
      { id: 'arch_front', name: '回马岭石坊 · 正立面与「回馬嶺」额', position: [0.7, 3.5, 9.5], target: [0.0, 2.5, 0.0], fov: 56 },
      { id: 'plaque', name: '额板细部 · 回馬嶺（右起）', position: [0.35, 4.0, 3.3], target: [0.0, 3.8, 0.05], fov: 30 },
      { id: 'lookback', name: '坊北回望 · 石阶与山色', position: [2.0, 7.75, -18.0], target: [0.0, 1.2, -0.5], fov: 52 },
      { id: 'poem', name: '乾隆《回马岭》诗刻 · 坊西岩石', position: [2.25, 1.9, -1.9], target: [-3.55, 1.55, -2.0], fov: 48 }
    ],
    defaultCamera: 'hero',
    orbit: { target: [0, 1.6, 0], minDistance: 2.0, maxDistance: 120 },
    references: [],
    inscriptions: [
      { text: '回馬嶺', kind: 'plaque', reading: 'right-to-left', displayLeftToRight: '嶺馬回', where: '石坊额板',
        evidence: '《泰安历史文化遗迹志》回马岭坊条：「坊额书“回马岭”，1937年重建」；游记称 1937 年重修吴绍曾题额。无 A 级照片，字序按通例右起；字形作「回馬嶺」，文献亦作「迴馬嶺」（存异）。' },
      { text: '昔人回馬地，進馬跋巖扃。天子有明訓，功毋一簣停。', kind: 'poem_stele', where: '坊西岩石上（本模型置于石坊西南侧岩面）',
        byline: '丁丑清和度回馬嶺作', evidence: 'tsgw 2023-04-13「清乾隆题“迴馬岭”诗刻之一」录文；《御制诗集》二集卷七十二作「夫子有明训」，与 tsgw 碑刻录文「天子」异文，本模型从 tsgw 录文。' }
    ],
    notes: [
      '石坊按《泰安历史文化遗迹志》尺寸建模：全石二柱单门式，宽 2.9 m、通高 5.0 m；方柱立于两层条石基上，前后施抱鼓石，柱上额枋、额板、过梁，梁上立七斗，斗上承五脊四注顶，四翼角飞翘；1937 年重建。',
      '无实拍图入库（media/images 无 huimaling）：references 留空；文字与形制证据见 research/v2/batch-mid-a.md（方志录文 + 乾隆诗刻 + 相邻视频帧 t174 壶天阁、t180 中天门，仅作路线环境参考，不用于直接识别回马岭）。',
      '古石关岩体、石阶步数/坡度、岩面题刻位置与视角均为按文献与地形推定（estimated）；未获可靠楹联录文，按 inscription-audit 意见不造联。',
      '石阶：南 30 级（z +3→+16，降 5.1 m）、北 30 级（z −3→−15，升 5.1 m），单级约 0.17 m × 0.43 m；两侧岩体、松树、石凳及东侧观景台为艺术化布置。',
      '南侧远山上的小型建筑为壶天阁方向示意（非实测位置）；背景山脊为程序化远景，不计入核心体量。',
      '贴图内嵌：' + s.images + ' 张图像 / ' + s.textures + ' 纹理引用；' + s.materials + ' 材质中 ' + s.baseColorTex + ' 有 baseColorTexture、' + s.normalTex + ' 有 normalTexture（含 granite/inscr_rock/cliff/redwall/roofgrey/bark/metal 与 alpha MASK 松针）。'
    ],
    stats: { triangles: s.tris, vertices: s.verts, objects: s.meshes, materials: s.materials, primitives: s.prims, images: s.images, textures: s.textures, baseColorTexturedMaterials: s.baseColorTex, normalTexturedMaterials: s.normalTex, bytes: s.bytes, sha256: s.sha256 },
    sourceProject: 'models/v2/projects/batch-mid-a',
    elevationNote: '石坊相对高差与坡度为设计推定；控制点海拔 669 m 来自 seed 与方志。'
  };
}

// ---------------- zhongtianmen ----------------
{
  const s = S.zhongtianmen;
  layouts.zhongtianmen = {
    id: 'zhongtianmen',
    name: '中天门 · 石坊、广场与索道站',
    glb: 'v2/models/landmarks/zhongtianmen.glb',
    units: 'm',
    dimensionsM: { x: s.dims[0], y: s.dims[1], z: s.dims[2] },
    bbox: s.bbox,
    coreBBox: { min: [-46, -8, -42], max: [36, 24, 34] },
    originNote: '局部米制：+X 东、+Y 上、+Z 南（北=−Z）。原点 = 中天门石坊中心，y=0 为广场地面；石坊依「泰山上唯一东南向的牌坊」面向东南（偏东 25°）。控制点海拔 843 m（方志/seed）；2021 官方景点页作 847 m（异说）。',
    elevationM: { base: 843, note: '控制点 843 m（《泰安地区志》、seed）；2021 红门游览线官方页作 847 m。模型用 843。' },
    cameras: [
      { id: 'hero', name: '中天门广场全景 · 石坊、财神庙、茶楼、红墙蓝窗楼与慈恩亭', position: [-14.0, 12.5, 34.0], target: [1.5, 2.5, -6.0], fov: 55 },
      { id: 'arch_front', name: '中天门石坊 · 正立面（門天中 右起）', position: [2.0, 3.1, 10.2], target: [0.3, 2.5, 0.0], fov: 54 },
      { id: 'plaque', name: '石坊额板细部 · 中天門（集经石峪大字）', position: [1.25, 4.15, 5.05], target: [0.05, 3.68, 0.1], fov: 33 },
      { id: 'cien', name: '中溪山 · 慈恩亭（六角重檐攒尖亭）', position: [14.5, 12.5, 8.0], target: [26.0, 11.6, -26.0], fov: 44 },
      { id: 'cableway', name: '中天门索道站 · 塔架、钢缆与吊厢（方位示意）', position: [4.0, 12.5, 13.0], target: [-26.0, 9.5, -30.0], fov: 52 }
    ],
    defaultCamera: 'hero',
    orbit: { target: [0, 2.5, -2], minDistance: 2.5, maxDistance: 220 },
    references: [
      { file: 'media/images/zhongtianmen-1.jpg', caption: '中天门建筑群远望：红墙蓝窗二层楼、灰瓦屋面、白挡墙与山脊' }
    ],
    evidenceFrames: [
      { file: 'research/v2/video-frames/t180s-zhongtianmen.jpg', caption: 't=180s 实拍：石坊额自右向左「門 天 中」、五斗与石雕五脊四坡顶；石坊右侧立「天下奇觀」碑。' },
      { file: 'models/v2/projects/batch-mid-a/references/ztm_frame_178.2.jpg', caption: 't=178.2s 实拍帧：石坊正立面与「天下奇觀」碑全貌（上款「庚午仲春吉旦」）。' }
    ],
    inscriptions: [
      { text: '中天門', kind: 'plaque', reading: 'right-to-left', displayLeftToRight: '門天中', where: '石坊额板（正面）',
        evidence: 't180 视频帧（左→右 門 天 中）；泰山志：额书“中天门”三字集经石峪大字而成；齐鲁网 2017《泰山上的那些石牌坊》。' },
      { text: '天下奇觀', kind: 'standing_stele', where: '石坊右侧（东南侧）立碑，竖排；旁刻「庚午仲春吉旦」',
        evidence: 'research/v2/video-frames/t180 邻近实拍帧 178.2s（画面右侧立碑，红字竖排「天下奇觀」，右上小字「庚午仲春吉旦」）；本模型按帧中版式录入。' },
      { text: '中天門索道', kind: 'modern_sign', where: '索道站正面匾（现代功能标识，非古刻）',
        evidence: '现代站名标识，场景示意；不属金石录文。' }
    ],
    notes: [
      '石坊尺寸按 2017 年《泰安晚报》/微信《泰山上唯一东南向的牌坊》实测数据：通高 5.20 m、满外阔 3.65 m、门净宽 2.45 m、进深 1.6 m、方柱高 3.0 m 边长 0.48 m、垫石 0.7×1.6 m；五斗上托石雕五脊四坡顶（5 块瓦垄式石板、正脊石三块、通长 2.46 m）。本模型石雕顶脊饰略加高，通高约 5.2–5.3 m。',
      '坊额「中天門」右起（照片左→右「門 天 中」），红字楷书；三字集经石峪大字而成（齐鲁网 2017）。石坊朝向东南（偏东 25°，文献称“泰山上唯一东南向的牌坊”）；未获可靠柱联录文，按 inscription-audit 意见不造联。',
      '「天下奇觀」立碑据 t178.2 实拍帧；庚午仲春吉旦小字从帧中可辨；其余小字不清，未录。',
      '建筑布置：石坊北侧财神庙（原黑虎神庙，现祀财神赵公元帅；匾文无据，留素面匾板）；东侧仿古茶楼；东北商铺带；东侧红墙蓝窗二层楼按 media/images/zhongtianmen-1.jpg 意向（2017 年报道称中天门游人中心一带红色仿古建筑已重建）；中溪山巅慈恩亭（1989 年台胞陈英杰捐资，亭内澎湖石，未录碑文）；中天门索道站及索道线、塔架、吊厢为 context 示意。',
      '索道站方位为示意图（2021 泰安日报称下站位于中天门景区游客服务中心西南约 300 m；另有“西北为中天门索道站”的旧说）；场景置于广场西缘，塔架跨向北西山谷，不代表实测坐标。索道 2078 m / 6:00–18:30（2019 官方页、2026-04-29 快照）仅供 research。',
      '地形为设计推定：黄岘岭脊背平台（海拔 843 m），东中溪山（慈恩亭所在，约 +9.6 m）、西凤凰岭；南侧石阶 18 级下接来路、北侧 14 级上接快活三里方向；登山步道、松林、秋色树、摊位、路灯与石凳为艺术化布置。',
      '预算：三角面 ' + s.tris.toLocaleString('en-US') + ' / ' + (s.bytes/1048576).toFixed(1) + ' MB（重点景点预算 250k–350k 为上限，本模型 134k 落在一般预算 30k–200k 上段并保留重点层次）；含地形 (0.85 m 网格) 与 100 株近景松。',
      '贴图内嵌：' + s.images + ' 张图像 / ' + s.textures + ' 纹理引用；' + s.materials + ' 材质中 ' + s.baseColorTex + ' 有 baseColorTexture、' + s.normalTex + ' 有 normalTexture；3 个 alpha MASK 松针材质；无外部 URI。',
      'references 仅含 media/images 实拍；视频帧另列 evidenceFrames（research 路径，不进主站画廊）。',
      '局限：无实测地形/建筑测绘；财神庙、茶楼、红墙楼、商铺尺度为按照片与常规形制的推定；室内未建。'
    ],
    stats: { triangles: s.tris, vertices: s.verts, objects: s.meshes, materials: s.materials, primitives: s.prims, images: s.images, textures: s.textures, baseColorTexturedMaterials: s.baseColorTex, normalTexturedMaterials: s.normalTex, bytes: s.bytes, sha256: s.sha256 },
    sourceProject: 'models/v2/projects/batch-mid-a'
  };
}

// ---------------- kuaihuosanli ----------------
{
  const s = S.kuaihuosanli;
  layouts.kuaihuosanli = {
    id: 'kuaihuosanli',
    name: '快活三里 · 缓坡盘道与泉石题刻',
    glb: 'v2/models/landmarks/kuaihuosanli.glb',
    units: 'm',
    dimensionsM: { x: s.dims[0], y: s.dims[1], z: s.dims[2] },
    bbox: s.bbox,
    coreBBox: { min: [-28, -6, -82], max: [26, 20, 74] },
    originNote: '局部米制：+X 东、+Y 上、+Z 南（北=−Z）。原点 = 缓坡中段、斩云剑南侧的盘道中心线（s=75 m 处）。盘道自南（z=+70，近中天门）向北（z=−80，向云步桥）缓降 3 m：y=+1.5→−1.5 m，全程 150 m，平均 2% 缓坡。',
    elevationM: { base: 840, note: 'seed 控制点：中天门 843 m → 快活三里 840 m（−3 m，跨 579 m）；本模型 150 m 缓段复现 −3 m。' },
    cameras: [
      { id: 'hero', name: '快活三里缓坡盘道 · 南望北（玉液泉、石笋、东崖题刻）', position: [0.2, 4.4, 63.0], target: [2.5, 0.8, 18.0], fov: 56 },
      { id: 'zhanyunjian', name: '斩云剑 · 路西石笋题刻', position: [2.55, 4.2, 12.0], target: [-0.93, 3.2, 1.47], fov: 42 },
      { id: 'yuyequan', name: '玉液泉 · 泉池与武中奇题刻', position: [2.6, 2.95, 38.6], target: [6.3, 0.9, 43.4], fov: 52 },
      { id: 'cliff', name: '东崖摩崖 · 雲路先聲 / 山輝川媚 / 人間天上 / 天下名山第一 / 五嶽之尊', position: [-0.8, 5.7, -27.5], target: [2.6, 1.7, -54.0], fov: 64 },
      { id: 'overview', name: '缓坡盘道全景 · 自西南高处俯瞰', position: [-5.0, 15.5, 72.0], target: [0.0, 0.4, -12.0], fov: 58 }
    ],
    defaultCamera: 'hero',
    orbit: { target: [0, 0.6, -2], minDistance: 2.0, maxDistance: 120 },
    references: [],
    inscriptions: [
      { text: '玉液泉', kind: 'spring_stele', where: '玉液泉池旁立石（竖排，左下方小字「武中奇」）', evidence: '《泰山志》：「南侧有名泉，武中奇题“玉液泉”，水甚甘冽」；《泰山药物志》列为泰山十二大名药之一。' },
      { text: '斬雲劍', kind: 'rock_inscription', where: '路西石笋（斩云剑）东面', evidence: '《泰山志》：「西折而北有石笋如剑，上刻“斩云剑”」；山东地情档案地名条亦载。繁体字形按通例转写。' },
      { text: '蛟龍石', kind: 'boulder_inscription', where: '路东巨石（又名龙纹石）西面', evidence: '《泰山志》：「再北路东有巨石，风化后纹理盘旋若龙，上刻“蛟龙石”，又名龙纹石」；百度百科同。' },
      { text: '雲路先聲', kind: 'cliff', where: '东崖（南起第一组大字题刻）', evidence: '《泰山志》：「东崖有“云路先声”、“山辉川媚”、“人间天上”、“天下名山第一”等大字题刻」；山东地情档案、百度百科同。' },
      { text: '山輝川媚', kind: 'cliff', where: '东崖', evidence: '同上（《泰山志》）。' },
      { text: '人間天上', kind: 'cliff', where: '东崖', evidence: '同上（《泰山志》）。' },
      { text: '天下名山第一', kind: 'cliff', where: '东崖（6 字长列）', evidence: '《泰山志》作「天下名山第一」；stops 简介作「天下第一名山」（异文，本模型从《泰山志》；见 research）。' },
      { text: '五嶽之尊', kind: 'rock_inscription', where: '快活三里北段石面（旁刻「富波王普題」）', evidence: 'tsgw 石刻库：民国王普「五岳之尊」题刻，位置 泰山中天门快活三里北段，民国十年（1921），字面高 172×宽 73 cm，立碑人「富波王普题」。与玉皇顶 1907 玉构「五嶽獨尊」非同一刻。版式待核，本模型按竖排四字布置。' },
      { text: '如', kind: 'rock_inscription', where: '路东岩面（字谜，形似「如意」）', evidence: '《泰山志》快活三里条：李和谦书字谜“如”，形似“如意”。位置为示意。' }
    ],
    inscriptionsNote: '无可靠「快活三里」匾额/碑刻，未自造地名碑（inscription-audit §4.3）。「天下名山第一」与 stops 的「天下第一名山」并存，从《泰山志》；「五嶽之尊」版式待核；「如」的位置为示意。',
    notes: [
      '本模型取快活三里缓坡段 150 m（s=0..150，z=+70→−80），按 seed 中天门 843 → 快活三里 840 的 −3 m 缓降；盘道 3.0 m 宽石板路 + 路缘石，东侧为溪谷（下行约 1.35 m）与东崖，西侧为拦住山坡。模型未覆盖「约 1 公里」全段（只做代表性缓段，150 m）。',
      '无实拍图入库（media/images 无 kuaihuosanli）：references 留空。证据为《泰山志》/山东地情档案/tsgw 石刻库录文 + 地理志文字；无本地视频帧直接确认该站。',
      '题刻全部按资料录文，繁体字形按通例（雲、聲、輝、媚、間、嶽、龍、劍）；未获照片核对版式/书体者已在 inscriptions 中注明。题刻石板、岩面与字位为按文献方位的艺术化布置（东崖 / 路西 / 路东 / 南侧），非测绘。',
      '玉液泉：八角石栏泉池（外径 3.3 m）与立石「玉液泉」；斩云剑：西侧石笋约 6.5 m 高，上嵌「斬雲劍」石面；蛟龙石：东侧巨石；小龙口：东崖石隙跌水入溪；另有石凳 4 处、路旁茶舍/商店 2 间、木导览桩 1 根（无字碑，不作古刻）。',
      '商铺/茶舍、石凳、松林、秋色树、溪石与山形为艺术化布置（estimated）；「月牙亭故址」「上下双层停车场」未建模。',
      '贴图内嵌：' + s.images + ' 张图像 / ' + s.textures + ' 纹理引用；' + s.materials + ' 材质中 ' + s.baseColorTex + ' 有 baseColorTexture、' + s.normalTex + ' 有 normalTexture；3 个 alpha MASK 松针材质；无外部 URI。'
    ],
    stats: { triangles: s.tris, vertices: s.verts, objects: s.meshes, materials: s.materials, primitives: s.prims, images: s.images, textures: s.textures, baseColorTexturedMaterials: s.baseColorTex, normalTexturedMaterials: s.normalTex, bytes: s.bytes, sha256: s.sha256 },
    sourceProject: 'models/v2/projects/batch-mid-a'
  };
}

for (const id of ids) {
  copyFileSync(join(P, 'deliverables', id + '.glb'), join(PUBGLB, id + '.glb'));
  writeFileSync(join(PUBLAY, id + '.json'), JSON.stringify(layouts[id], null, 2) + '\n');
  console.log('published', id, readFileSync(join(PUBGLB, id + '.glb')).length, 'bytes; layout ok');
}
