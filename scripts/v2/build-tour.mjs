#!/usr/bin/env node
/**
 * Build the 红门朝圣 auto-tour schedule: data/v2/tours/hongmen.json.
 *
 * Sources (read, never modified):
 *   data/v2/geo/hongmen-centerline.json   873-point centerline, cumulativeM, stop anchors, 十八盘 sections
 *   data/stops.json                       stop names, chapters, narration source text
 *   public/v2/layout/<stopId>.json        layout camera ids referenced by stops[].cameras
 *   data/v2/routes.json                   cable-zhongtianmen official length / duration / hours
 *   data/v2/geo/cableways.json            cable-zhongtianmen stations and OSM endpoints
 *   data/v2/landmarks.seed.json           stop order cross-check
 *
 * Usage:
 *   node scripts/v2/build-tour.mjs           validate and write data/v2/tours/hongmen.json
 *   node scripts/v2/build-tour.mjs --check   rebuild, validate, compare with the file on disk (no write)
 *
 * Every distance, elevation, 十八盘 boundary, stop order, camera id, quote and narration
 * point is verified against the source files. The hand-authored layer is limited to
 * DWELL_SEC, CAMERAS, NARRATION_POINTS and the compressed chapter speeds.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT_PATH = join(ROOT, 'data', 'v2', 'tours', 'hongmen.json')
const OUT_REL = 'data/v2/tours/hongmen.json'
const CHECK_ONLY = process.argv.includes('--check')

const passed = []
const failed = []
function check(ok, label, detail) {
  if (ok) passed.push(label)
  else failed.push(detail === undefined ? label : label + ' | ' + detail)
  return !!ok
}
function round1(v) { return Math.round(v * 10) / 10 }
function round2(v) { return Math.round(v * 100) / 100 }
function readJson(rel) { return JSON.parse(readFileSync(join(ROOT, rel), 'utf8')) }

const centerline = readJson('data/v2/geo/hongmen-centerline.json')
const stopSeed = readJson('data/stops.json')
const seedLandmarks = readJson('data/v2/landmarks.seed.json')
const routes = readJson('data/v2/routes.json')
const cableways = readJson('data/v2/geo/cableways.json')

/* ───────────────────────── editorial layer ───────────────────────── */

const CHAPTERS = [
  { id: 'shanlu', name: '山麓', order: 1 },
  { id: 'hongmen', name: '红门幽境', order: 2 },
  { id: 'zhongtian', name: '中天云梯', order: 3 },
  { id: 'daiding', name: '岱顶天街', order: 4 }
]
const CHAPTER_ID_BY_NAME = Object.fromEntries(CHAPTERS.map(function (c) { return [c.name, c.id] }))

// Compressed 1x walking speeds (m/s) per chapter band. These are tour speeds, not real walking pace.
const CHAPTER_SPEED_MPS = { shanlu: 32, hongmen: 23, zhongtian: 17.5, daiding: 14.5 }

// 十八盘 three-section speeds (m/s): 慢十八盘 > 不紧不慢又十八盘 > 紧十八盘.
const SHIBAPAN_SPEED_MPS = { 'man-shibapan': 10, 'bujinbuman-shibapan': 6.5, 'jin-shibapan': 4.5 }

const INTRO_SEC = 10
const CABLEWAY_SEC = 36
const OUTRO_SEC = 10

// 26 stop dwell times (seconds at 1x): important stops 12–16 s, all others 7–10 s.
const DWELL_SEC = {
  daimiao: 16,
  daizongfang: 7,
  guandimiao: 7,
  yitianmen: 7,
  hongmengong: 13,
  wanxianlou: 7,
  doumugong: 8,
  jingshiyu: 10,
  hutian: 7,
  huimaling: 7,
  zhongtianmen: 13,
  kuaihuosanli: 7,
  yunbuqiao: 8,
  wudafusong: 7,
  wangrensong: 7,
  chaoyangdong: 7,
  duisongshan: 9,
  shibapan: 12,
  shengxianfang: 8,
  nantianmen: 13,
  tianjie: 9,
  bixiaci: 13,
  tangmoya: 9,
  wuyueduzun: 8,
  yuhuangding: 13,
  riguanfeng: 15
}

// Layout camera ids (public/v2/layout/<stopId>.json); cameras[0] is the layout defaultCamera.
const CAMERAS = {
  daimiao: ['hero', 'tiankuang', 'interior'],
  daizongfang: ['hero', 'detail'],
  guandimiao: ['hero', 'detail'],
  yitianmen: ['hero', 'detail'],
  hongmengong: ['hero', 'interior'],
  wanxianlou: ['hero', 'detail'],
  doumugong: ['hero', 'mainhall'],
  jingshiyu: ['hero', 'sutra'],
  hutian: ['hero', 'detail'],
  huimaling: ['hero', 'arch_front'],
  zhongtianmen: ['hero', 'arch_front'],
  kuaihuosanli: ['hero', 'yuyequan'],
  yunbuqiao: ['hero', 'waterfall'],
  wudafusong: ['hero', 'pines'],
  wangrensong: ['hero', 'arm_detail'],
  chaoyangdong: ['hero', 'stele'],
  duisongshan: ['hero', 'pines'],
  shibapan: ['overview', 'tight18'],
  shengxianfang: ['hero', 'detail_plaque'],
  nantianmen: ['hero', 'detail_plaque'],
  tianjie: ['hero', 'street'],
  bixiaci: ['hero', 'hall'],
  tangmoya: ['hero', 'detail'],
  wuyueduzun: ['hero', 'detail'],
  yuhuangding: ['hero', 'courtyard'],
  riguanfeng: ['hero', 'detail']
}

// narration.points: each entry must be a verbatim substring of that stop in data/stops.json.
const NARRATION_POINTS = {
daimiao: [
 '古称东岳庙，是历代帝王祭祀泰山神、举行封禅大典的场所，今为泰安市博物馆。',
 '天贶殿与故宫太和殿、曲阜孔庙大成殿并称中国古代三大宫殿，殿内《泰山神启跸回銮图》壁画长62米。',
 '庙中碑碣、汉画像石、汉柏唐槐与秦泰山刻石皆为珍宝。'],
daizongfang: [
 '岱宗坊坐落在岱庙以北的红门路上，是泰山中路登山的起点，素有“泰山第一坊”之称。',
 '坊为全石四柱三门式，立于长方形石台基上，通高7.5米、宽9.8米，中门宽3.2米。',
 '额板篆书“岱宗坊”，落款“雍正八年岁次庚戌季春谷旦奉敕敬建”。'],
guandimiao: [
 '关帝庙在泰山南麓登山盘道起点西侧，是盘道旁的第一座庙宇，主祀关公。',
 '门前影壁题“神威巨镇”，传为清乾隆题书。',
 '庙内有“汉柏第一”古柏、龙凤槐和近两百年凌霄，碑刻23通；西院原为山西会馆。'],
yitianmen: [
 '一天门坊位于红门宫南的登山盘道上，创建于明代，清康熙五十六年（1717）重建，为二柱单门式石坊，通高4.7米。',
 '其北数十米内依次立有孔子登临处坊、天阶坊、红门宫坊，合称“一天门石坊群”。',
 '孔子登临处坊为四柱三门式，明嘉靖三十九年（1560）建，额题“孔子登临处”，柱联“素王独步传千古，圣主遥临庆万年”，坊侧立有“登高必自”“第一山”碑。'],
hongmengong: [
 '红门宫位于孔子登临处坊北，因大藏岭有红石并列如门而得名。',
 '建筑群以盘道为界分东西两院，由飞云阁跨路相连，阁下拱形门洞上题“红门”二字。',
 '西院是碧霞元君中庙，祀泰山女神，有元君殿、且止亭、南茶亭；东院原为更衣亭，后改弥勒院，佛道同居一宫。',
 '现存建筑多为清代风格，碑刻11通。登岱者多在此小憩，听中溪水声；旧时“红门晓月”为岱麓一景。'],
wanxianlou: [
 '万仙楼又名望仙楼，在红门宫以北约600米，横跨登山盘道而建，是泰山中路旧时的进山检票处。',
 '建筑下层为石砌拱形门洞，南额“万仙楼”，北额“谢恩处”；上层是面阔三间的楼阁，高11米，重檐歇山顶覆黄琉璃瓦。',
 '殿墙四周镶有明代朝山进香题名碑63块，楼东有隐真洞，附近有桃花涧、三义柏与革命烈士纪念碑。'],
doumugong: [
 '斗母宫位于万仙楼北约1公里、盘路东侧，古称龙泉观，又名妙香院、斗姥宫。',
 '宫临中溪而建，由南、中、北三进院落组成，有寄云楼、钟鼓楼、斗母殿、观音堂、听泉山房与龙泉亭等建筑。',
 '宫前古槐“卧龙槐”蟠曲，宫外飞龙涧可赏三潭叠瀑，泉鸣幽谷，历来是品茗听泉的佳境。'],
jingshiyu: [
 '峪中缓坡石坪面积约两千平方米，自东而西刻《金刚般若波罗蜜经》，字径约50厘米，为北齐摩崖刻经，现存约1069字。',
 '书法以隶为主，兼有楷、行、篆意，被誉为“大字鼻祖”“榜书之宗”。',
 '石坪上有“曝经石”题刻，周围有漱玉桥、高山流水亭、神聆桥；经文历经千余年风雨剥蚀与捶拓，已残泐过半。'],
hutian: [
 '壶天阁在泰山中路四槐树北、回马岭下，始建于明代，旧称升仙阁，清乾隆十二年（1747）拓建后改今名。',
 '阁跨盘道而建，下层为条石砌筑的拱形门洞，上建三间阁楼，黄琉璃瓦歇山顶；门额“壶天阁”传为乾隆御题。',
 '门洞两侧刻有“登此山一半已是壶天，造极顶千重尚多福地”等楹联。'],
huimaling: [
 '回马岭位于壶天阁北的盘道上，古称“石关”，是泰山第一道天然关隘。',
 '现有“回马岭”石坊为1937年重建，二柱单门式，宽2.9米、通高5米。',
 '民间相传唐玄宗骑马登封至此，马不能上，折返而回，故名；也有传说与宋真宗或乾隆帝有关。'],
zhongtianmen: [
 '中天门位于黄岘岭脊背，海拔约843米，是泰山东西两路登山盘道的交汇点，也是登顶行程的半程。',
 '中天门坊为全石双柱单门式，额书“中天门”三字，集经石峪大字而成。',
 '坊附近有财神庙、慈恩亭、步天桥、金星亭等，东望中溪山，西眺凤凰岭，北瞻岱峰云梯。',
 '此处索道与旅游车可直达，是补给、休整与分流的重要节点。'],
kuaihuosanli: [
 '快活三里在中天门北，又名快活山，是登山盘道上一段难得的平缓山路。',
 '游人一路拾级至此，忽逢坦途，青山四围，下临绝涧，心神为之一畅，故名。',
 '路东有玉液泉，水味甘冽；路西石笋如剑，刻“斩云剑”，北有蛟龙石，石北小龙峪飞泉奔泻。',
 '崖壁上“云路先声”“山辉川媚”“天下第一名山”等题刻遍布，是歇脚赏石刻的好去处。'],
yunbuqiao: [
 '云步桥在快活三里北首、五松亭下，是一座东西向单孔石拱桥，长12.2米、宽4.35米、跨度11.8米。',
 '桥北御帐坪断崖壁立，中溪水自崖顶飞泻，形成云桥飞瀑；传说宋真宗封禅曾在此扎帐驻跸。',
 '桥旁酌泉亭与50余处崖刻相映，是泰山中路观瀑佳处。'],
wudafusong: [
 '五大夫松位于云步桥北的五松亭前。相传秦始皇登封泰山时中途遇雨，避于松树下，因护驾有功，封其为“五大夫”。',
 '今存两株为清雍正八年（1730）丁皂保奉诏补植，树龄近三百年，枝干虬曲、针叶苍翠，“秦松挺秀”为泰安八景之一。',
 '松旁立“五大夫松”石坊与五松亭，坊为1984年重修。五松亭又名憩客亭，因亭前古松得名，是登山中途的休憩之所。'],
wangrensong: [
 '望人松生于五大夫松西侧的拦住山东坡，海拔约920米，树龄五百余年，树高约7.5米，冠幅约15米。',
 '主干略向东南倾斜，一枝自3米多高处斜伸而出，下垂如臂，仿佛向盘路上的游人行礼招呼，故又名“迎客松”。',
 '树冠如华盖，针叶浓密，与南天门、拱北石并称泰山三大标志。'],
chaoyangdong: [
 '朝阳洞在五松亭西北侧的山腰，是一处坐北朝南的天然石洞，深约十几米、宽四五米，洞内石壁有线刻碧霞元君像。',
 '洞口东向迎日，故名朝阳。乾隆十三年（1748）帝登泰山，作《咏朝阳洞》诗，后被镌于洞东御风崖上，字径近米，俗称“万丈碑”。',
 '此处海拔约1000米，是登十八盘前的重要休整点。'],
duisongshan: [
 '对松山在朝阳洞北、十八盘下，双峰对峙，古松万株，苍翠层叠，又称万松山、松海。',
 '这里分布着泰山少见的天然油松林，云起松间，风过时松涛如潮。',
 '谷口有“松门”“松云绝壁”“举足腾云”等题刻，西崖有“永居九幽”线刻画。',
 '乾隆诗句“岱宗穷佳处，对松真绝奇”，道尽松海之胜。'],
shibapan: [
 '自开山至龙门为“慢十八”，龙门至升仙坊为“不紧不慢又十八”，升仙坊至南天门为“紧十八”，共1630余级石阶。',
 '这段盘道不足一公里，却陡升四百余米，倾角70至80度，两崖夹峙，远望如天门云梯倒挂。',
 '石壁上有“天门云梯”“如登天际”等题刻，是登山者体力与意志的试炼。'],
shengxianfang: [
 '升仙坊在紧十八盘的石庙子以北，是紧十八盘的起点，也是泰山盘道上的重要标志。',
 '坊创建于明代，两柱单门式，宽2.82米、通高4.6米，额题楷书“升仙坊”。',
 '坊旁有“天门云梯”“神贶崇朝”“天地交泰”等题刻，回望山下已有腾身云霄之感。'],
nantianmen: [
 '南天门又名三天门，在十八盘尽头、飞龙岩与翔凤岭之间的山口，是泰山标志性景观。',
 '门为城楼式建筑，下为石砌拱门，上建摩空阁三间，黄琉璃瓦重檐歇山顶；门额“南天门”，两侧楹联“门辟九霄，仰步三天胜迹；阶崇万级，俯临千嶂奇观”。',
 '登门回望，十八盘如天梯倒挂；穿门而入，天街即在眼前。'],
tianjie: [
 '天街在岱顶，西起南天门，东止碧霞祠，古称“天上街市”。',
 '街北依岩壁，南临悬崖，是岱顶较平坦的一段山径。',
 '1984年拓修路面，1986年建“天街”花岗岩牌坊，北侧为仿古商铺，南侧可凭栏远眺中天胜景与泰城夜色。'],
bixiaci: [
 '碧霞祠位于岱顶天街东端，是泰山最大的高山古建筑群，主祀碧霞元君（泰山老奶奶）。',
 '祠始建于宋大中祥符元年（1008），金、明、清多次拓建，现存大殿、香亭等十二座古建筑。',
 '正殿、配殿的瓦、鸱吻等构件多为铜铁铸就，为我国高山建筑所罕见。',
 '祠内有乾隆御碑亭、明代铜碑与万岁楼等文物，香火千年不绝。'],
tangmoya: [
 '唐摩崖又称《纪泰山铭》，在岱顶大观峰南向崖壁上。',
 '摩崖高13.2米、宽5.3米，隶书24行，满行51字，连额题共1000字，字径约16×25厘米。',
 '铭文记封禅盛况，宣示“至诚动天，福我万姓”“道在观政，名非从欲”。',
 '铭文文辞雅驯，书法端严雄浑，被誉为“汉以来碑碣之雄”。'],
wuyueduzun: [
 '“五岳独尊”石刻在玉皇顶东南、去往玉皇顶的必经路上，是泰山最著名的标志之一。',
 '石刻为清光绪三十三年（1907）泰安府宗室玉构所题，正楷四字，端庄苍劲，石高约2.1米、宽约0.65米。',
 '这里还是第五套人民币5元纸币背面的取景地，游人多在此举币合影。'],
yuhuangding: [
 '玉皇顶是泰山主峰，海拔1532.7米，因峰顶有玉皇庙而得名，古称天柱峰。',
 '玉皇庙始建年代无考，明成化十九年（1483）重建，山门额“敕修玉皇顶”，内嵌“泰山极顶”石匾。',
 '院内“极顶石”标示泰山最高点，旧刻1545米的说法流传甚广；殿内供玉皇大帝铜像，殿前有迎旭亭、望河亭。',
 '登顶可览“旭日东升”“云海玉盘”等胜景。'],
riguanfeng: [
 '日观峰在玉皇顶东南，古称介丘岩，因可观日出而名。',
 '峰北有巨石斜出，名拱北石，又称探海石，石长6.5米，北偏西约8度，与地面夹角30度，是观日出的理想位置。',
 '峰顶旧有迎旭亭，民国时建泰山气象站，1984年又筑观日长廊。',
 '晨光初照，云海翻金；晴日可望山海，阴天可见云海玉盘。']
};

/* ───────────────────────── source cross-checks ───────────────────────── */

const clStops = centerline.stops
const seedStops = [...stopSeed].sort(function (a, b) { return a.order - b.order })
const landmarkStops = [...seedLandmarks].sort(function (a, b) { return a.order - b.order })
const seedById = Object.fromEntries(stopSeed.map(function (s) { return [s.id, s] }))
const stopIds = clStops.map(function (s) { return s.id })
const orderIndex = new Map(stopIds.map(function (id, i) { return [id, i] }))
const chapterIdOfStop = Object.fromEntries(clStops.map(function (s) { return [s.id, CHAPTER_ID_BY_NAME[seedById[s.id] && seedById[s.id].chapter]] }))

check(clStops.length === 26, 'centerline has 26 stops')
check(stopSeed.length === 26, 'data/stops.json has 26 stops')
check(seedLandmarks.length === 26, 'data/v2/landmarks.seed.json has 26 stops')
check(clStops.every(function (s, i) { return s.order === i + 1 }), 'centerline stop order is 1..26')
check(clStops.every(function (s, i) { return seedStops[i] && seedStops[i].id === s.id }), 'centerline order == data/stops.json order')
check(clStops.every(function (s, i) { return landmarkStops[i] && landmarkStops[i].id === s.id }), 'centerline order == landmarks.seed.json order')
check(clStops.every(function (s) { return seedById[s.id] && seedById[s.id].name === s.name }), 'centerline stop names == data/stops.json names')
check(clStops.every(function (s) { return CHAPTER_ID_BY_NAME[seedById[s.id] && seedById[s.id].chapter] !== undefined }), 'every stop chapter is one of the four chapter names')
check(centerline.pointCount === 873 && centerline.points.length === 873, 'centerline has 873 points')
check(centerline.cumulativeM.length === 873, 'cumulativeM has 873 entries')
check(Math.abs(centerline.cumulativeM[872] - centerline.lengthM) < 0.05, 'cumulativeM ends at lengthM', centerline.cumulativeM[872] + ' vs ' + centerline.lengthM)
check(centerline.cumulativeM.every(function (v, i, arr) { return i === 0 || v > arr[i - 1] }), 'cumulativeM is strictly increasing')
check(Math.abs(centerline.lengthM - 10412.2) < 0.01, 'centerline lengthM is 10412.2')

function elevationAtDist(dist) {
  const cs = centerline.cumulativeM
  const pts = centerline.points
  if (dist <= cs[0]) return pts[0][1]
  if (dist >= cs[cs.length - 1]) return pts[cs.length - 1][1]
  let lo = 0
  let hi = cs.length - 1
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1
    if (cs[mid] <= dist) lo = mid
    else hi = mid
  }
  const f = (dist - cs[lo]) / (cs[hi] - cs[lo])
  return pts[lo][1] + (pts[hi][1] - pts[lo][1]) * f
}

/* ───────────────────────── stops and cameras ───────────────────────── */

const layouts = {}
for (const id of stopIds) layouts[id] = readJson('public/v2/layout/' + id + '.json')

let cameraCount = 0
for (const id of stopIds) {
  const layout = layouts[id]
  const list = CAMERAS[id]
  check(Array.isArray(list) && list.length >= 2, 'cameras: at least 2 for ' + id)
  check(new Set(list).size === list.length, 'cameras: no duplicate ids for ' + id)
  const layoutCam = new Map((layout.cameras || []).map(function (c) { return [c.id, c] }))
  for (const cam of list) {
    check(layoutCam.has(cam), 'camera id resolves: ' + id + '.' + cam + ' in public/v2/layout/' + id + '.json')
  }
  check(list[0] === layout.defaultCamera, 'cameras[0] == layout.defaultCamera for ' + id, list[0] + ' vs ' + layout.defaultCamera)
  cameraCount += list.length
}
check(CAMERAS.daimiao.join(',') === 'hero,tiankuang,interior', 'daimiao cameras == [hero, tiankuang, interior]')
check(CAMERAS.hongmengong.includes('hero') && CAMERAS.hongmengong.includes('interior'), 'hongmengong cameras include hero + interior')
check(Object.keys(CAMERAS).length === 26 && Object.keys(DWELL_SEC).length === 26, 'CAMERAS and DWELL_SEC cover exactly 26 stops')
check(stopIds.every(function (id) { return Number.isInteger(DWELL_SEC[id]) && DWELL_SEC[id] >= 6 && DWELL_SEC[id] <= 18 }), 'dwellSec is an integer 6..18 for every stop')

/* ───────────────────────── narration provenance ───────────────────────── */

for (const seed of seedStops) {
  const pts = NARRATION_POINTS[seed.id]
  check(Array.isArray(pts) && pts.length >= 3 && pts.length <= 4, 'narration has 3-4 points for ' + seed.id)
  const hay = [seed.description || '', (seed.highlights || []).join('；'), seed.tips || '', seed.quote || '', seed.history || ''].join('|||')
  for (const pt of pts || []) check(hay.includes(pt), 'narration point is verbatim in data/stops.json: ' + seed.id, pt)
  check(typeof seed.short === 'string' && seed.short.length > 0, 'stops.json short exists for ' + seed.id)
}
check(Object.keys(NARRATION_POINTS).length === 26, 'NARRATION_POINTS covers 26 stops')

/* ───────────────────────── timeline ───────────────────────── */

const timeline = []
timeline.push({ id: 'intro', type: 'intro', t0: 0, t1: INTRO_SEC, durationSec: INTRO_SEC, stopId: 'daimiao', label: '序 · 岱庙' })
let cursor = INTRO_SEC
let walkNo = 0

for (let i = 0; i < clStops.length; i += 1) {
  const cs = clStops[i]
  const dw = DWELL_SEC[cs.id]
  timeline.push({ id: 'dwell-' + cs.id, type: 'dwell', t0: cursor, t1: cursor + dw, durationSec: dw, stopId: cs.id, label: cs.name })
  cursor += dw
  if (i === clStops.length - 1) break

  const next = clStops[i + 1]
  const chapterId = chapterIdOfStop[cs.id]
  const cuts = [cs.distM, next.distM]
  for (const sec of centerline.sections) {
    for (const cut of [sec.fromDistM, sec.toDistM]) {
      if (cut > cs.distM + 1e-6 && cut < next.distM - 1e-6) cuts.push(cut)
    }
  }
  cuts.sort(function (a, b) { return a - b })
  const bounds = []
  for (const c of cuts) if (bounds.length === 0 || c - bounds[bounds.length - 1] > 1e-6) bounds.push(c)

  for (let k = 0; k < bounds.length - 1; k += 1) {
    const d0 = bounds[k]
    const d1 = bounds[k + 1]
    if (d1 - d0 < 1e-6) continue
    const mid = (d0 + d1) / 2
    const sp = centerline.sections.find(function (s) { return mid > s.fromDistM && mid < s.toDistM }) || null
    const speed = sp ? SHIBAPAN_SPEED_MPS[sp.id] : CHAPTER_SPEED_MPS[chapterId]
    check(typeof speed === 'number' && speed > 0, 'speed resolved for ' + cs.id + ' -> ' + next.id + ' @ ' + d0.toFixed(1))
    const durationSec = Math.max(1, Math.round((d1 - d0) / speed))
    walkNo += 1
    const beat = {
      id: 'walk-' + String(walkNo).padStart(2, '0'),
      type: 'walk',
      t0: cursor,
      t1: cursor + durationSec,
      durationSec,
      fromStop: cs.id,
      toStop: next.id,
      distStart: round1(d0),
      distEnd: round1(d1),
      speedMps: speed,
      avgSpeedMps: round2((d1 - d0) / durationSec),
      lengthM: round1(d1 - d0),
      section: chapterId,
      elevStartM: round1(elevationAtDist(d0)),
      elevEndM: round1(elevationAtDist(d1)),
      label: cs.name + ' → ' + next.name
    }
    if (sp) {
      beat.sectionId = sp.id
      beat.sectionName = sp.name
    }
    timeline.push(beat)
    cursor += durationSec
  }
}

const cablewayT0 = cursor
timeline.push({
  id: 'cableway-zhongtianmen',
  type: 'cableway',
  t0: cablewayT0,
  t1: cablewayT0 + CABLEWAY_SEC,
  durationSec: CABLEWAY_SEC,
  cablewayId: 'cable-zhongtianmen',
  routeId: 'cable-zhongtianmen',
  direction: 'down',
  label: '中天门索道 · 下山'
})
cursor += CABLEWAY_SEC
const outroT0 = cursor
timeline.push({ id: 'outro', type: 'outro', t0: outroT0, t1: outroT0 + OUTRO_SEC, durationSec: OUTRO_SEC, label: '尾声 · 岱顶之后' })
cursor += OUTRO_SEC
const totalDurationSec = cursor

const dwellBeats = timeline.filter(function (b) { return b.type === 'dwell' })
const walkBeats = timeline.filter(function (b) { return b.type === 'walk' })
const dwellByStop = new Map(dwellBeats.map(function (b) { return [b.stopId, b] }))

/* ───────────────────────── stops (final) ───────────────────────── */

const stops = clStops.map(function (cs) {
  const seed = seedById[cs.id]
  const dw = dwellByStop.get(cs.id)
  const narration = { lede: seed.short, points: NARRATION_POINTS[cs.id] }
  if (seed.quote) narration.quote = seed.quote
  return {
    id: cs.id,
    name: seed.name,
    order: cs.order,
    chapter: seed.chapter,
    chapterId: chapterIdOfStop[cs.id],
    type: seed.type,
    distM: cs.distM,
    elevationM: cs.elevationM,
    dwellSec: DWELL_SEC[cs.id],
    cameras: CAMERAS[cs.id].slice(),
    narration: narration,
    arriveT: dw ? dw.t0 : null,
    departT: dw ? dw.t1 : null,
    pointIndex: cs.index,
    x: cs.x,
    z: cs.z,
    lat: seed.lat,
    lon: seed.lon
  }
})

/* ───────────────────────── chapters / 十八盘 / cableway / stats ───────────────────────── */

const chapters = CHAPTERS.map(function (ch, ci) {
  const ids = stops.filter(function (s) { return s.chapterId === ch.id }).map(function (s) { return s.id })
  const first = stops.find(function (s) { return s.id === ids[0] })
  const nextChapter = CHAPTERS[ci + 1]
  const nextFirst = nextChapter ? stops.find(function (s) { return s.chapterId === nextChapter.id }) : null
  return {
    id: ch.id,
    name: ch.name,
    order: ch.order,
    stopIds: ids,
    fromDistM: first ? first.distM : null,
    toDistM: nextFirst ? nextFirst.distM : centerline.lengthM
  }
})

const shibapanSections = centerline.sections.map(function (sec) {
  const beats = walkBeats.filter(function (b) { return b.sectionId === sec.id })
  return {
    id: sec.id,
    name: sec.name,
    altName: sec.altName,
    fromAnchor: sec.fromAnchor,
    toAnchor: sec.toAnchor,
    fromDistM: sec.fromDistM,
    toDistM: sec.toDistM,
    lengthM: sec.lengthM,
    elevStartM: sec.elevStartM,
    elevEndM: sec.elevEndM,
    riseM: sec.riseM,
    avgGradePct: sec.avgGradePct,
    maxGradePct: sec.maxGradePct,
    stepsOfficial: sec.stepsOfficial,
    speedMps: SHIBAPAN_SPEED_MPS[sec.id],
    durationSec: beats.reduce(function (a, b) { return a + b.durationSec }, 0),
    t0: beats.length ? Math.min.apply(null, beats.map(function (b) { return b.t0 })) : null,
    t1: beats.length ? Math.max.apply(null, beats.map(function (b) { return b.t1 })) : null,
    beatIds: beats.map(function (b) { return b.id })
  }
})

const cw = cableways.cableways.find(function (c) { return c.id === 'cable-zhongtianmen' })
const cwRoute = routes.routes.find(function (r) { return r.id === 'cable-zhongtianmen' })
const cwUpper = cw.stations.find(function (s) { return s.role === 'upper' })
const cwLower = cw.stations.find(function (s) { return s.role === 'lower' })
const cwStation = function (s) {
  return { role: s.role, name: s.name, endpoint: s.endpoint, endpointElevationM: s.endpointElevationM }
}
const cableway = {
  id: cw.id,
  name: cw.name,
  routeId: cw.routeId,
  sourcePath: 'data/v2/geo/cableways.json',
  geometrySelector: "cableways[].id === 'cable-zhongtianmen'",
  direction: 'down',
  fromStation: cwUpper ? cwUpper.name : null,
  toStation: cwLower ? cwLower.name : null,
  fromStationInfo: cwUpper ? cwStation(cwUpper) : null,
  toStationInfo: cwLower ? cwStation(cwLower) : null,
  stations: cw.stations.map(cwStation),
  lengthM: cw.lengthM,
  officialLengthM: cw.officialLengthM,
  lengthDeltaM: cw.lengthDeltaM,
  lengthDeltaPct: cw.lengthDeltaPct,
  wayIds: cw.wayIds,
  wayCount: cw.wayCount,
  lineCount: cw.lines.length,
  officialSource: cw.officialSource,
  officialDurationText: '单程约 8–15 分钟',
  officialDurationNote: 'data/v2/routes.json routes[id=cable-zhongtianmen].summary = 单程约 8–15 分钟；2019 官方页约 15 分钟（recommendedCombos[id=classic-hongmen-cable-down].durationNote）',
  hours: cwRoute ? cwRoute.hours : null,
  animationSec: CABLEWAY_SEC,
  t0: cablewayT0,
  t1: cablewayT0 + CABLEWAY_SEC,
  animationNote: 'Riding time is compressed to a 36 s animation at 1x; real ride is about 8–15 min per the official snapshot. Animation runs 月觀峰 upper station → 中天门 lower station (direction: down).',
  geometryNote: cw.elevationNote,
  attribution: cableways.source.attribution
}

const walkDurationSec = walkBeats.reduce(function (a, b) { return a + b.durationSec }, 0)
const dwellDurationSec = dwellBeats.reduce(function (a, b) { return a + b.durationSec }, 0)
const shibapanWalkBeats = walkBeats.filter(function (b) { return !!b.sectionId })
const shibapanWalkDurationSec = shibapanWalkBeats.reduce(function (a, b) { return a + b.durationSec }, 0)
const shibapanWalkLengthM = round1(shibapanWalkBeats.reduce(function (a, b) { return a + b.lengthM }, 0))

const stats = {
  stopCount: stops.length,
  chapterCount: chapters.length,
  walkLengthM: centerline.lengthM,
  officialLengthM: centerline.officialLengthM,
  officialSteps: centerline.officialSteps,
  elevationMinM: centerline.bounds.minY,
  elevationMaxM: centerline.bounds.maxY,
  elevationGainM: centerline.elevation.totalAscentM,
  elevationLossM: centerline.elevation.totalDescentM,
  totalDurationSec: totalDurationSec,
  totalDurationMin: round1(totalDurationSec / 60),
  introDurationSec: INTRO_SEC,
  dwellDurationSec: dwellDurationSec,
  walkDurationSec: walkDurationSec,
  cablewayDurationSec: CABLEWAY_SEC,
  outroDurationSec: OUTRO_SEC,
  dwellBeatCount: dwellBeats.length,
  walkBeatCount: walkBeats.length,
  averageDwellSec: round1(dwellDurationSec / stops.length),
  averageWalkSpeedMps: round2(centerline.lengthM / walkDurationSec),
  shibapanWalkDurationSec: shibapanWalkDurationSec,
  shibapanWalkLengthM: shibapanWalkLengthM,
  cameraCount: cameraCount,
  cameraStops: stops.length
}

const centerlineInfo = {
  id: centerline.id,
  name: centerline.name,
  routeId: centerline.routeId,
  path: 'v2/data/geo/hongmen-centerline.json',
  sourcePath: 'data/v2/geo/hongmen-centerline.json',
  lengthM: centerline.lengthM,
  officialLengthM: centerline.officialLengthM,
  officialSteps: centerline.officialSteps,
  lengthDeltaM: centerline.lengthDeltaM,
  lengthDeltaPct: centerline.lengthDeltaPct,
  pointCount: centerline.pointCount,
  elevationMinM: centerline.bounds.minY,
  elevationMaxM: centerline.bounds.maxY,
  elevationGainM: centerline.elevation.totalAscentM,
  elevationLossM: centerline.elevation.totalDescentM,
  netRiseM: centerline.elevation.netRiseM,
  demMaxAbsDeltaM: centerline.elevation.maxAbsDeltaM,
  eyeHeightM: 1.65,
  cameraYRule: 'max(centerlineY, sampledTerrainY) + 1.65',
  cameraNote: 'Walk camera: sample the centerline x/z at the current distance, take y = centerline point elevation (linear by cumulativeM) + 1.65 m eye height; if the bilinear DEM sampled at the same x/z is higher, use max(centerlineY, sampledTerrainY) + 1.65 so the eye never sinks into the terrain. Centerline y already carries the stop control elevations; DEM is 30 m SRTM and disagrees by up to ' + centerline.elevation.maxAbsDeltaM + ' m at stops (see centerline.elevation.caveat).',
  lengthVariants: centerline.lengthVariants,
  fields: {
    points: 'points[i] = [x east m, elevation m ASL, z south m]; world-local, same frame as data/v2/world.json',
    distance: 'cumulativeM[i] = metres along centerline from daimiao (0 .. 10412.2)',
    stopIndex: 'centerline.stops[].index = index into points / cumulativeM; stops[].pointIndex mirrors it',
    stopDistances: 'stops[].distM = cumulativeM[stops[].pointIndex]'
  }
}

const generatedAt = centerline.generatedAt || '2026-12-18'
const mm = Math.floor(totalDurationSec / 60)
const ss = totalDurationSec % 60

const source = {
  builder: 'scripts/v2/build-tour.mjs',
  brief: 'docs/v2/M3_BRIEF.md',
  centerline: 'data/v2/geo/hongmen-centerline.json',
  stops: 'data/stops.json',
  layouts: 'public/v2/layout/<stopId>.json',
  landmarks: 'data/v2/landmarks.seed.json',
  routes: 'data/v2/routes.json',
  cableways: 'data/v2/geo/cableways.json',
  world: 'data/v2/world.json',
  generatedAt: generatedAt,
  officialSnapshot: routes.officialSnapshot,
  attribution: centerline.source.attribution,
  notes: [
    'Distances, elevations, stop order, 十八盘 boundaries and lengths come from data/v2/geo/hongmen-centerline.json; nothing is re-measured here.',
    'Stop names/chapters, narration.lede (= data/stops.json short), narration.points (verbatim substrings of description/highlights/tips/quote) and narration.quote come from data/stops.json.',
    'cameras[].id are ids from public/v2/layout/<stopId>.json; the builder resolves every id and checks cameras[0] == defaultCamera.',
    'Cableway length, duration, hours come from data/v2/routes.json routes[id=cable-zhongtianmen]; station endpoints are data/v2/geo/cableways.json cableways[id=cable-zhongtianmen].',
    'dwellSec and the compressed chapter speeds (m/s at 1x) are editorial pacing for a 12–16 minute tour; they are not real walking times.',
    '十八盘 speeds: 慢十八盘 10 m/s, 不紧不慢又十八盘 6.5 m/s, 紧十八盘 4.5 m/s vs 中天云梯 base 17.5 m/s; walk beats are split at the exact section boundaries so each beat has one constant speed.'
  ]
}

/* ───────────────────────── validation: stops ───────────────────────── */

check(stops.length === 26, 'stops: exactly 26')
check(stops.every(function (s, i) { return s.order === i + 1 }), 'stops: order 1..26')
check(stops.every(function (s, i) { return s.id === clStops[i].id }), 'stops: ids follow centerline order')
check(stops.every(function (s, i) { return i === 0 || s.distM > stops[i - 1].distM }), 'stops: distM strictly increasing')
check(stops[0].distM === 0 && Math.abs(stops[25].distM - centerline.lengthM) < 0.01, 'stops: distM spans 0 .. lengthM')
for (let i = 0; i < stops.length; i += 1) {
  const s = stops[i]
  const cs = clStops[i]
  const seed = seedById[s.id]
  check(s.name === seed.name && s.chapter === seed.chapter && s.type === seed.type, 'stop name/chapter/type matches stops.json: ' + s.id)
  check(Math.abs(s.elevationM - cs.elevationM) < 0.001 && Math.abs(s.elevationM - seed.altitude_m) < 0.001, 'stop elevationM matches centerline and stops.json: ' + s.id)
  check(Math.abs(s.distM - cs.distM) < 0.001, 'stop distM matches centerline: ' + s.id)
  check(s.pointIndex === cs.index && Math.abs(centerline.cumulativeM[s.pointIndex] - s.distM) < 0.001, 'stop pointIndex maps to cumulativeM == distM: ' + s.id)
  check(Math.abs(s.x - cs.x) < 0.001 && Math.abs(s.z - cs.z) < 0.001, 'stop x/z match centerline: ' + s.id)
  check(s.lat === seed.lat && s.lon === seed.lon, 'stop lat/lon match stops.json: ' + s.id)
  check(s.dwellSec === DWELL_SEC[s.id], 'stop dwellSec matches timetable: ' + s.id)
  check(s.arriveT !== null && s.departT !== null && s.departT - s.arriveT === s.dwellSec, 'stop arriveT/departT span dwellSec: ' + s.id)
  check(s.narration.lede === seed.short, 'narration.lede == data/stops.json short: ' + s.id)
  if (seed.quote) check(s.narration.quote === seed.quote, 'narration.quote == data/stops.json quote: ' + s.id)
  else check(!('quote' in s.narration), 'narration.quote omitted when stops.json has none: ' + s.id)
}

/* ───────────────────────── validation: timeline ───────────────────────── */

const ALLOWED_TYPES = ['intro', 'walk', 'dwell', 'cableway', 'outro']
check(timeline[0].t0 === 0, 'timeline: starts at t0 = 0')
check(timeline.every(function (b) { return ALLOWED_TYPES.includes(b.type) }), 'timeline: only intro/walk/dwell/cableway/outro')
check(timeline.every(function (b) { return Number.isInteger(b.t0) && Number.isInteger(b.t1) && b.t1 > b.t0 && b.durationSec === b.t1 - b.t0 }), 'timeline: integer t0/t1, durationSec == t1 - t0')
check(timeline.every(function (b, i) { return i === 0 || b.t0 === timeline[i - 1].t1 }), 'timeline: contiguous, t0 == previous t1')
check(timeline[timeline.length - 1].t1 === totalDurationSec, 'timeline: last t1 == totalDurationSec')
check(totalDurationSec >= 720 && totalDurationSec <= 960, 'total duration in 12–16 min (720–960 s)', String(totalDurationSec))
check(totalDurationSec === 864, 'total duration is 864 s = 14.4 min')

const intros = timeline.filter(function (b) { return b.type === 'intro' })
const outros = timeline.filter(function (b) { return b.type === 'outro' })
const cableBeats = timeline.filter(function (b) { return b.type === 'cableway' })
check(intros.length === 1 && timeline[0].type === 'intro', 'timeline: one intro beat first')
check(outros.length === 1 && timeline[timeline.length - 1].type === 'outro', 'timeline: one outro beat last')
check(cableBeats.length === 1, 'timeline: one cableway beat')
check(cableBeats[0] && cableBeats[0].cablewayId === 'cable-zhongtianmen' && cableBeats[0].routeId === 'cable-zhongtianmen' && cableBeats[0].direction === 'down', 'cableway beat references cable-zhongtianmen (down)')
check(cableBeats[0] && cableBeats[0].durationSec >= 30 && cableBeats[0].durationSec <= 45, 'cableway beat is 30–45 s', cableBeats[0] && String(cableBeats[0].durationSec))
check(cableBeats[0] && cableBeats[0].durationSec === CABLEWAY_SEC, 'cableway beat duration == animationSec')
check(timeline.indexOf(cableBeats[0]) === timeline.length - 2, 'cableway beat is penultimate (after all stops, before outro)')
check(intros[0].stopId === 'daimiao' && intros[0].durationSec === INTRO_SEC, 'intro: t0 0..10 at daimiao')
check(outros[0].durationSec === OUTRO_SEC, 'outro: 10 s')

const dwellIds = dwellBeats.map(function (b) { return b.stopId })
check(dwellIds.join(',') === stopIds.join(','), 'timeline: 26 dwell beats in stop order, each stop once')
check(dwellBeats.every(function (b) { return b.durationSec === DWELL_SEC[b.stopId] }), 'timeline: dwell duration == stop.dwellSec')
for (const s of stops) {
  check(s.arriveT === dwellByStop.get(s.id).t0 && s.departT === dwellByStop.get(s.id).t1, 'stop arriveT/departT == dwell beat window: ' + s.id)
}
check(dwellBeats[0].t0 === INTRO_SEC, 'timeline: first dwell follows intro')
check(dwellBeats[dwellBeats.length - 1].t1 === cablewayT0, 'timeline: cableway follows last dwell')

check(walkBeats.length === 28, 'timeline: 28 walk beats', String(walkBeats.length))
check(walkBeats[0].fromStop === stops[0].id && walkBeats[walkBeats.length - 1].toStop === stops[25].id, 'timeline: walk chain spans daimiao .. riguanfeng')
check(walkBeats.every(function (b, i) { if (i === 0) return true; const prev = walkBeats[i - 1]; return b.fromStop === prev.toStop || (b.fromStop === prev.fromStop && b.toStop === prev.toStop) }), 'timeline: walk beats follow stop order (split beats allowed)')
check(walkBeats.filter(function (b, i) { return i === 0 || b.fromStop !== walkBeats[i - 1].fromStop }).map(function (b) { return b.fromStop }).join(',') === stopIds.slice(0, 25).join(','), 'timeline: walk legs start in stop order')
for (const b of walkBeats) {
  const fi = orderIndex.get(b.fromStop)
  const ti = orderIndex.get(b.toStop)
  check(Number.isInteger(fi) && ti === fi + 1, 'walk beat connects adjacent stops: ' + b.id)
  check(b.section === chapterIdOfStop[b.fromStop], 'walk beat section == chapter of fromStop: ' + b.id)
  const exp = b.sectionId ? SHIBAPAN_SPEED_MPS[b.sectionId] : CHAPTER_SPEED_MPS[b.section]
  check(b.speedMps === exp, 'walk beat speed == timetable: ' + b.id)
  check(b.durationSec >= 1 && Number.isInteger(b.durationSec), 'walk beat duration is a positive integer: ' + b.id)
  check(Math.abs(b.lengthM - (b.distEnd - b.distStart)) < 0.11, 'walk beat lengthM == distEnd - distStart: ' + b.id)
  check(Math.abs(b.avgSpeedMps - b.lengthM / b.durationSec) < 0.02, 'walk beat avgSpeedMps == length / duration: ' + b.id)
  check(Math.abs(b.durationSec - b.lengthM / b.speedMps) <= 0.6, 'walk beat duration ~ length / speed: ' + b.id)
  check(Math.abs(b.elevStartM - round1(elevationAtDist(b.distStart))) < 0.11, 'walk beat elevStartM matches centerline: ' + b.id)
  check(Math.abs(b.elevEndM - round1(elevationAtDist(b.distEnd))) < 0.11, 'walk beat elevEndM matches centerline: ' + b.id)
}

check(Math.abs(walkBeats[0].distStart - stops[0].distM) < 0.001, 'walk beats: first distStart == daimiao distM 0')
check(walkBeats.every(function (b, i) { return i === 0 || Math.abs(b.distStart - walkBeats[i - 1].distEnd) < 0.001 }), 'walk beats: distStart == previous distEnd (no gaps)')
check(Math.abs(walkBeats[walkBeats.length - 1].distEnd - centerline.lengthM) < 0.01, 'walk beats: last distEnd == centerline lengthM')
check(Math.abs(walkBeats.reduce(function (a, b) { return a + b.lengthM }, 0) - centerline.lengthM) < 0.6, 'walk beats: lengths sum to 10412.2 m')
for (let i = 0; i < 25; i += 1) {
  const leg = walkBeats.filter(function (b) { return b.fromStop === stops[i].id && b.toStop === stops[i + 1].id })
  check(leg.length >= 1, 'leg has walk beat(s): ' + stops[i].id + ' -> ' + stops[i + 1].id)
  check(Math.abs(leg[0].distStart - stops[i].distM) < 0.001, 'leg starts at stop distM: ' + stops[i].id)
  check(Math.abs(leg[leg.length - 1].distEnd - stops[i + 1].distM) < 0.001, 'leg ends at next stop distM: ' + stops[i].id)
}

/* ───────────────────────── validation: 十八盘 ───────────────────────── */

check(shibapanSections.length === 3, '十八盘: 3 section summaries')
const sbNames = ['慢十八盘', '不紧不慢又十八盘', '紧十八盘']
check(shibapanSections.map(function (s) { return s.name }).join(',') === sbNames.join(','), '十八盘: section names in order')
check(SHIBAPAN_SPEED_MPS['man-shibapan'] > SHIBAPAN_SPEED_MPS['bujinbuman-shibapan'] && SHIBAPAN_SPEED_MPS['bujinbuman-shibapan'] > SHIBAPAN_SPEED_MPS['jin-shibapan'], '十八盘: 慢 > 不紧不慢 > 紧 speeds')
check(SHIBAPAN_SPEED_MPS['man-shibapan'] < CHAPTER_SPEED_MPS.zhongtian, '十八盘: all three sections slower than the 中天云梯 base speed')
for (const sec of shibapanSections) {
  const bs = walkBeats.filter(function (b) { return b.sectionId === sec.id })
  check(bs.length >= 1 && bs.every(function (b) { return b.section === 'zhongtian' }), '十八盘 ' + sec.id + ': beats are in 中天云梯 section')
  check(Math.abs(bs[0].distStart - sec.fromDistM) < 0.11, '十八盘 ' + sec.id + ': starts at fromDistM')
  check(Math.abs(bs[bs.length - 1].distEnd - sec.toDistM) < 0.11, '十八盘 ' + sec.id + ': ends at toDistM')
  check(bs.every(function (b, i) { return i === 0 || Math.abs(b.distStart - bs[i - 1].distEnd) < 0.11 }), '十八盘 ' + sec.id + ': beats contiguous')
  check(Math.abs(bs.reduce(function (a, b) { return a + b.lengthM }, 0) - sec.lengthM) < 0.2, '十八盘 ' + sec.id + ': beats cover lengthM ' + sec.lengthM)
  check(bs.every(function (b) { return b.speedMps === SHIBAPAN_SPEED_MPS[sec.id] }), '十八盘 ' + sec.id + ': speed ' + SHIBAPAN_SPEED_MPS[sec.id])
  check(sec.durationSec === bs.reduce(function (a, b) { return a + b.durationSec }, 0), '十八盘 ' + sec.id + ': summary duration')
  check(sec.t0 === bs[0].t0 && sec.t1 === bs[bs.length - 1].t1, '十八盘 ' + sec.id + ': summary t0/t1')
  check(sec.beatIds.join(',') === bs.map(function (b) { return b.id }).join(','), '十八盘 ' + sec.id + ': beatIds')
}
check(Math.abs(shibapanSections.reduce(function (a, s) { return a + s.lengthM }, 0) - centerline.shibapan.lengthM) < 0.05, '十八盘: three section lengths sum to 638.6 m')
check(walkBeats.filter(function (b) { return b.sectionId && !SHIBAPAN_SPEED_MPS[b.sectionId] }).length === 0, '十八盘: no unknown sectionId')
check(walkBeats.filter(function (b) { return !b.sectionId }).every(function (b) { return b.distEnd <= 8251.5 + 0.001 || b.distStart >= 8890.1 - 0.001 }), '十八盘: no sectionId outside the 十八盘 range')
check(shibapanSections[0].durationSec === 22 && shibapanSections[1].durationSec === 41 && shibapanSections[2].durationSec === 34, '十八盘: walk durations are 22 / 41 / 34 s', shibapanSections.map(function (s) { return s.durationSec }).join('/'))

/* ───────────────────────── validation: chapters / stats / cableway ───────────────────────── */

let chapFrom = 0
for (let i = 0; i < chapters.length; i += 1) {
  const ch = chapters[i]
  check(ch.order === i + 1 && ch.name === CHAPTERS[i].name && ch.id === CHAPTERS[i].id, 'chapter order/name: ' + ch.id)
  check(ch.stopIds.length >= 1, 'chapter has stops: ' + ch.id)
  check(Math.abs(ch.fromDistM - chapFrom) < 0.001, 'chapter ranges contiguous: ' + ch.id)
  check(ch.toDistM > ch.fromDistM, 'chapter range increasing: ' + ch.id)
  check(ch.stopIds.every(function (id) { const s = stops[orderIndex.get(id)]; return s.chapterId === ch.id && s.distM >= ch.fromDistM - 0.001 && (s.distM < ch.toDistM - 0.001 || (i === chapters.length - 1 && s.distM <= ch.toDistM + 0.001)) }), 'chapter stopIds inside range: ' + ch.id)
  chapFrom = ch.toDistM
}
check(Math.abs(chapFrom - centerline.lengthM) < 0.01, 'chapters cover the full centerline 0 .. 10412.2')
check(chapters.map(function (c) { return c.stopIds.length }).join(',') === '4,6,10,6', 'chapter stop counts are 4/6/10/6')
check(chapters.flatMap(function (c) { return c.stopIds }).join(',') === stopIds.join(','), 'chapters partition all 26 stops in order')

check(stats.totalDurationSec === totalDurationSec && stats.stopCount === 26 && stats.chapterCount === 4, 'stats: counts consistent')
check(stats.dwellDurationSec === dwellDurationSec && stats.walkDurationSec === walkDurationSec && stats.cablewayDurationSec === CABLEWAY_SEC, 'stats: durations consistent')
check(stats.walkBeatCount === walkBeats.length && stats.dwellBeatCount === 26, 'stats: beat counts consistent')
check(stats.elevationMinM === 154 && stats.elevationMaxM === 1534, 'stats: elevation 154 -> 1534')
check(stats.officialSteps === 7863 && stats.officialLengthM === 9500, 'stats: official 7863 steps / 9500 m')
check(cameraCount === 53, 'cameras: 53 ids across 26 stops', String(cameraCount))
check(cw && cwRoute && cwUpper && cwLower, 'cableway sources: cable-zhongtianmen found in cableways.json + routes.json')
check(cableway.fromStation === '月觀峰索道站' && cableway.toStation === '中天门索道站' && cableway.fromStationInfo && cableway.fromStationInfo.role === 'upper' && cableway.toStationInfo && cableway.toStationInfo.role === 'lower', 'cableway: down = 月觀峰 -> 中天门')
check(cableway.fromStationInfo && cableway.fromStationInfo.endpoint[0] === -2501.5 && cableway.toStationInfo && cableway.toStationInfo.endpoint[0] === -1607.8, 'cableway: station endpoints match cableways.json')
check(cableway.lengthM === 2024 && cableway.officialLengthM === 2078, 'cableway: OSM 2024 m / official 2078 m')
check(cableway.animationSec === CABLEWAY_SEC && cableway.t0 === cablewayT0 && cableway.t1 === cablewayT0 + CABLEWAY_SEC, 'cableway: animation window matches beat')
check(cableway.wayCount === 2 && cableway.lineCount === 2, 'cableway: 2 parallel OSM lines')
check(existsSync(join(ROOT, 'data/v2/geo/hongmen-centerline.json')) && existsSync(join(ROOT, 'data/stops.json')) && existsSync(join(ROOT, 'data/v2/routes.json')) && existsSync(join(ROOT, 'data/v2/geo/cableways.json')) && existsSync(join(ROOT, 'data/v2/landmarks.seed.json')), 'source files exist on disk')
check(stopIds.every(function (id) { return existsSync(join(ROOT, 'public/v2/layout/' + id + '.json')) }), 'layout files exist for all 26 stops')

const validation = {
  builder: 'scripts/v2/build-tour.mjs',
  command: 'node scripts/v2/build-tour.mjs --check',
  checksPassed: 0,
  stopCount: 26,
  stopOrder: 'centerline stops == data/stops.json == data/v2/landmarks.seed.json',
  distMonotonic: true,
  timelineContiguous: true,
  allStopsDweltInOrder: true,
  cameraIdsResolved: cameraCount,
  shibapanSectionsCovered: 3,
  totalDurationSec: totalDurationSec
}

const description = '从岱庙出发，沿红门御道 26 站一路停靠到日观峰，再乘中天门索道下山。1× 全程 ' + mm + ' 分 ' + ss + ' 秒。'

const out = {
  schemaVersion: '2.0-tour.1',
  id: 'hongmen-pilgrimage',
  routeId: 'walk-hongmen',
  name: '红门朝圣',
  subtitle: '岱庙 → 日观峰 · 26 站自动游览',
  description: description,
  generatedAt: generatedAt,
  units: 'm',
  totalDurationSec: totalDurationSec,
  centerline: centerlineInfo,
  chapters: chapters,
  sections: shibapanSections,
  stops: stops,
  timeline: timeline,
  cableway: cableway,
  stats: stats,
  source: source,
  validation: validation
}
validation.checksPassed = passed.length

const json = JSON.stringify(out, null, 2) + String.fromCharCode(10)

if (failed.length > 0) {
  console.error('[build-tour] ' + failed.length + ' check(s) FAILED; nothing written:')
  for (const line of failed) console.error('  - ' + line)
  process.exit(1)
}

if (CHECK_ONLY) {
  if (!existsSync(OUT_PATH)) {
    console.error('[build-tour] --check: missing ' + OUT_REL + '; run node scripts/v2/build-tour.mjs first')
    process.exit(1)
  }
  const existing = readFileSync(OUT_PATH, 'utf8')
  if (existing !== json) {
    console.error('[build-tour] --check: ' + OUT_REL + ' differs from a fresh build')
    const a = existing.split(String.fromCharCode(10))
    const b = json.split(String.fromCharCode(10))
    for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
      if (a[i] !== b[i]) { console.error('  first diff line ' + (i + 1) + ': disk=' + JSON.stringify(a[i]) + ' built=' + JSON.stringify(b[i])); break }
    }
    process.exit(1)
  }
  console.log('[build-tour] --check OK: ' + OUT_REL + ' matches a fresh build (' + Buffer.byteLength(json) + ' bytes, ' + passed.length + ' checks)')
} else {
  mkdirSync(dirname(OUT_PATH), { recursive: true })
  writeFileSync(OUT_PATH, json)
  console.log('[build-tour] wrote ' + OUT_REL + ' (' + Buffer.byteLength(json) + ' bytes)')
}

console.log('[build-tour] 红门朝圣: 26 stops | 4 chapters | 28 walk beats | 26 dwell | total ' + totalDurationSec + ' s = ' + mm + 'm' + ss + 's at 1x')
console.log('[build-tour] walk ' + walkDurationSec + ' s (10412.2 m, ' + stats.averageWalkSpeedMps + ' m/s avg) | dwell ' + dwellDurationSec + ' s | intro ' + INTRO_SEC + ' s | cableway ' + CABLEWAY_SEC + ' s | outro ' + OUTRO_SEC + ' s')
console.log('[build-tour] camera ids: ' + cameraCount + ' across 26 stops, all resolved against public/v2/layout/*.json')
console.log('[build-tour] 十八盘: 慢 ' + shibapanSections[0].durationSec + ' s | 不紧不慢 ' + shibapanSections[1].durationSec + ' s | 紧 ' + shibapanSections[2].durationSec + ' s | walk ' + shibapanWalkDurationSec + ' s (' + shibapanWalkLengthM + ' m)')
console.log('[build-tour] ' + passed.length + ' checks passed')
