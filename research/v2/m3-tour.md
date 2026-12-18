# M3 红门朝圣自动游览数据（tour-data）

> 交付：`data/v2/tours/hongmen.json`（`schemaVersion: 2.0-tour.1`，57,066 bytes，sha256 `43b674740923947ad67b1ebad5708c12e6de27858efcc2d802cea12f5b5cb9ab`）
> 生成器：`scripts/v2/build-tour.mjs`（50,609 bytes，sha256 `7806f858a2d074a7dcf2129c8708f58f7c06644178ae867157db169d1ab8b8f3`）
> 消费方：`#/tour`（tour-ui）；契约来源：`docs/v2/M3_BRIEF.md`。
> 状态：2026-12-18 生成；构建期断言 **1033 条全部通过**；`node scripts/v2/build-tour.mjs --check` 与磁盘一致。

本文记录 `data/v2/tours/hongmen.json` 的字段契约、节奏推导、十八盘三段速度、机位与旁白来源、运行时相机高程做法与校验证据。复跑 `node scripts/v2/build-tour.mjs` 会重新生成同一份字节一致的 JSON；修改顶部编辑层后重新运行即可，校验失败时不会写盘。

## 0. 一览

| 项 | 值 |
|---|---|
| 站点 | **26 站**，`stops[].order` 1..26 == centerline stops 顺序 == `data/stops.json` == `data/v2/landmarks.seed.json` |
| 章节 | **4 章**：山麓 4 站 / 红门幽境 6 站 / 中天云梯 10 站 / 岱顶天街 6 站 |
| 中心线 | **10,412.2 m**（官方标注 9,500 m，+9.6%，含经石峪支路 664.9 m；不含支路 9,747.3 m）；873 点；官方 7,863 级台阶 |
| 海拔 | 154 → 1534 m；累计升 1383 m / 降 3 m；DEM 与站点控制海拔最大差 54.5 m |
| 1× 总时长 | **864 s = 14:24**（12–16 min 契约内） |
| 时长构成 | intro 10 + dwell 247 + walk 561 + cableway 36 + outro 10 = 864 s |
| beats | **57**：1 intro + 26 dwell + 28 walk + 1 cableway + 1 outro |
| 停靠 dwell | 26 段，7–16 s，均值 9.5 s；重点站 12–16 s |
| 步行 | 561 s 走 10,412.2 m，平均 18.56 m/s（**时间压缩游览速度，不是真实步速**） |
| 十八盘 | 638.6 m / 1633 级；walk 97 s = 慢 22 + 不紧不慢 41 + 紧 34 s；速度 10 / 6.5 / 4.5 m/s（中天云梯基准 17.5） |
| 索道 | 中天门索道 `cable-zhongtianmen`：OSM 2024 m（2 条平行线均值）/ 官方 2078 m；官方单程约 8–15 分；**动画 36 s（818–854 s）** |
| 机位 | 53 个相机 id / 26 站，全部解析到 `public/v2/layout/<stopId>.json`；`cameras[0] === defaultCamera`；岱庙 3 个、红门宫含 interior、十八盘用 overview（该 layout 无 hero） |
| 旁白 | 26 段；`lede` = stops.json `short`；`points` 3–4 条，**全部是 data/stops.json 原文的逐字子串**；`quote` 22 站有（4 站源数据无 quote 则省略） |

## 1. 数据源 → 字段

| 源文件 | 读取/使用 | 落到 |
|---|---|---|
| `data/v2/geo/hongmen-centerline.json` | `lengthM` 10412.2、`officialLengthM` 9500、`officialSteps` 7863、`pointCount` 873、`generatedAt`；`stops[]` 的 `id/name/order/index/distM/elevationM/x/z`；`points[]`/`cumulativeM[]`（只做运行时几何，不复制进 tour）；`sections[]`（十八盘三段）；`bounds`；`elevation.totalAscentM / totalDescentM / netRiseM / maxAbsDeltaM`；`lengthVariants`；`elevation.caveat` | `centerline`、`sections`、`stops[]` |
| `data/stops.json` | `name / chapter / type / short / quote / lat / lon / altitude_m`；`description / highlights / tips` 作为 `narration.points` 的原文出处 | `stops[].narration`、`stops[].chapter` |
| `public/v2/layout/<stopId>.json` | `cameras[].id`、`defaultCamera` | `stops[].cameras`（53 个 id 逐一校验存在；首项 == defaultCamera） |
| `data/v2/routes.json` | `routes[id=cable-zhongtianmen]` 的 `lengthM` 2078、`summary`（单程约 8–15 分钟）、`hours` 6:00–18:30；`officialSnapshot` 2026-04-29；`recommendedCombos[id=classic-hongmen-cable-down].durationNote` | `cableway.officialLengthM`、`officialDurationText`、`hours`、`source.officialSnapshot` |
| `data/v2/geo/cableways.json` | `cableways[id=cable-zhongtianmen]` 的 `lengthM` 2024、`wayIds`、`lines`（2 条）、`stations`（上下站 endpoint、endpointElevationM）、`elevationNote` | `cableway` |
| `data/v2/landmarks.seed.json` | 26 站 `order` / `id` / `name` 交叉校验 | 构建期校验 |
| `data/v2/world.json` | 本地坐标系说明（x=east、z=south、y=elevation） | `centerline.fields` / 本文 §8 |
| `docs/v2/M3_BRIEF.md` | 数据契约、节奏建议 | 本文 |

所有源路径也写进 JSON 的 `source` 对象（`centerline / stops / layouts / landmarks / routes / cableways / world / brief` + `generatedAt`、`officialSnapshot`、`attribution`、6 条 `notes`）。

**长度口径**：`centerline.lengthM = 10412.2` 是 873 点中心线（按站序最短路、含经石峪折返支路 664.9 m）的 2D 平面长度。官方口径 9.5 km / 7863 级台阶来自 2026-04-29 泰山景区快照。差 +9.6% 主要来自支路：不含支路 9,747.3 m（−0.5%）。这里不改写、不缩放，`centerline.officialLengthM` / `officialSteps` 原样保留，`stats` 两者都给出。站点的 `distM` 是中心线 `cumulativeM[pointIndex]` 的精确值；站点 `x/z` 是中心线 snap 点（`snapDistM` 最大 56.1 m，在快活三里），`lat/lon` 保留 `stops.json` 的种子坐标。

## 2. 章节划分与速度带

| 序 | 章节 | id | 站数 | 站序 | 距离带 (m) | 基础速度 m/s |
|---|---|---|---|---|---|---|
| 1 | 山麓 | `shanlu` | 4 | daimiao → yitianmen | 0–1897.5 | 32 |
| 2 | 红门幽境 | `hongmen` | 6 | hongmengong → huimaling | 1897.5–6269.4 | 23 |
| 3 | 中天云梯 | `zhongtian` | 10 | zhongtianmen → nantianmen | 6269.4–9248.9 | 17.5 |
| 4 | 岱顶天街 | `daiding` | 6 | tianjie → riguanfeng | 9248.9–10412.2 | 14.5 |

- **成员**：`stops[].chapter`（来自 `data/stops.json`）为唯一归属依据；`chapters[].stopIds` 依序列出 4/6/10/6 站，拼接即 26 站全序。
- **距离带**：连续覆盖 0 → 10412.2：起点 = 本章第一站 `distM`，终点 = 下一章第一站 `distM`（末章 = `lengthM`）。带尾包含“走向下一章第一站”的最后一段路：`walk-04`（一天门→红门宫，1881.2→1897.5）仍属山麓带，到 `dwell-hongmengong` 开始才是红门幽境。同理 `walk-10` 属红门幽境带、`walk-23` 属中天云梯带、`walk-28` 属岱顶天街带。
- **walk beat 的 `section` = `chapterId(fromStop)`**，与上表距离带严格一致；渲染章节高亮可以直接用 `beat.section`，当前站用最近一个 dwell 的 `stopId`。
- 基础速度是**游览时间压缩速度**：越往山顶越慢（32 → 23 → 17.5 → 14.5 m/s）；十八盘段另按三段覆盖（§5）。它们不是现实徒步速度，见 §10。

## 3. 时间线契约

`timeline` 共 57 个 beat，严格首尾相接：`timeline[0].t0 === 0`，每条 `beat.t0 === 上一条.t1`，`timeline[last].t1 === totalDurationSec === 864`。`t0/t1` 是 **1× 的整数秒**；UI 把当前播放位置换算成 tour 秒后，取“最大的 `beat.t0 <= t`”的 beat（`t===864` 用最后一个 beat）。倍速（0.5×/2×）由 UI 自己乘到播放时钟上，数据里不使用倍速。

公共字段：`{ id, type, t0, t1, durationSec }`（`durationSec === t1 - t0`），各类型还有：

| type | 个数 | 字段 | 说明 |
|---|---|---|---|
| `intro` | 1 | `stopId: 'daimiao', label` | `t0 0 → t1 10`；背景可用岱庙 hero。`stopId` 只用于“当前站”显示，**不计入 26 个 dwell**（统计站点请筛 `type === 'dwell'`）。 |
| `dwell` | 26 | `stopId`（= `stops[].id`） | `arriveT = t0`、`departT = t1`；机位用 `stops[byId].cameras`（layout camera id，直接传给 PilotViewer）；可在 dwell 内轮换相机。 |
| `walk` | 28 | `fromStop, toStop, distStart, distEnd, speedMps, avgSpeedMps, lengthM, section, sectionId?, sectionName?, elevStartM, elevEndM, label` | 仅 walk beat 有 `fromStop/toStop`；同一 leg 可被拆成多条（`fromStop/toStop` 相同）。 |
| `cableway` | 1 | `cablewayId: 'cable-zhongtianmen', routeId: 'cable-zhongtianmen', direction: 'down', label` | `t0 818 → t1 854`（36 s）；用顶层 `cableway` 的站点/几何信息；beat 没有 fromStop/toStop。 |
| `outro` | 1 | `label` | `t0 854 → t1 864`（10 s）。 |

**walk 位置插值（重要）**：`f = clamp((t - t0) / (t1 - t0), 0, 1)`，`dist = distStart + (distEnd - distStart) * f`；在 `t1` 正好得到 `distEnd`，相邻 beat 的 `distEnd === 下一条.distStart`（容差 0.001 m）。**不要用 `speedMps` 积分**：durationSec 是整秒取整，`speedMps` 是名义速度（32 / 23 / 17.5 / 14.5，十八盘 10 / 6.5 / 4.5），`avgSpeedMps = round(lengthM / durationSec, 2)` 才是有效均速（两者最多差约 1–2%）。`speedMps` 用来显示“当前速度/节奏”、`avgSpeedMps` 用来做校验或 ETA。

**顶层字段**（18 个）：
`schemaVersion, id, routeId, name, subtitle, description, generatedAt, units, totalDurationSec, centerline, chapters, sections, stops, timeline, cableway, stats, source, validation`。

- `centerline`：`id, name, routeId, path: 'v2/data/geo/hongmen-centerline.json', sourcePath: 'data/v2/geo/hongmen-centerline.json', lengthM, officialLengthM, officialSteps, lengthDeltaM, lengthDeltaPct, pointCount, elevationMinM, elevationMaxM, elevationGainM, elevationLossM, netRiseM, demMaxAbsDeltaM, eyeHeightM: 1.65, cameraYRule, cameraNote, lengthVariants, fields`。**不含 points**：运行时 `fetch(asset(centerline.path))` 读原始 centerline 的 `points` / `cumulativeM`（873 点，不重复拷贝）。
- `sections`：十八盘 3 段（§5）。
- `stats`：`stopCount 26, chapterCount 4, walkLengthM 10412.2, officialLengthM 9500, officialSteps 7863, elevationMinM 154, elevationMaxM 1534, elevationGainM 1383, elevationLossM 3, totalDurationSec 864, totalDurationMin 14.4, introDurationSec 10, dwellDurationSec 247, walkDurationSec 561, cablewayDurationSec 36, outroDurationSec 10, dwellBeatCount 26, walkBeatCount 28, averageDwellSec 9.5, averageWalkSpeedMps 18.56, shibapanWalkDurationSec 97, shibapanWalkLengthM 638.6, cameraCount 53, cameraStops 26`。
- `validation`：`checksPassed: 1033` + stopOrder / distMonotonic / timelineContiguous / allStopsDweltInOrder / cameraIdsResolved / shibapanSectionsCovered。

**beat 实例**（首尾）：

```json
{ "id": "intro", "type": "intro", "t0": 0, "t1": 10, "durationSec": 10, "stopId": "daimiao", "label": "序 · 岱庙" }
{ "id": "dwell-daimiao", "type": "dwell", "t0": 10, "t1": 26, "durationSec": 16, "stopId": "daimiao", "label": "岱庙" }
{ "id": "walk-01", "type": "walk", "t0": 26, "t1": 47, "durationSec": 21, "fromStop": "daimiao", "toStop": "daizongfang", "distStart": 0, "distEnd": 667.5, "speedMps": 32, "avgSpeedMps": 31.79, "lengthM": 667.5, "section": "shanlu", "elevStartM": 154, "elevEndM": 164, "label": "岱庙 → 岱宗坊" }
...
{ "id": "walk-18", "type": "walk", "t0": 520, "t1": 538, "durationSec": 18, "fromStop": "duisongshan", "toStop": "shibapan", "distStart": 8251.5, "distEnd": 8431.2, "speedMps": 10, "avgSpeedMps": 9.98, "lengthM": 179.7, "section": "zhongtian", "elevStartM": 1174.3, "elevEndM": 1228, "label": "对松山 → 十八盘", "sectionId": "man-shibapan", "sectionName": "慢十八盘" }
...
{ "id": "cableway-zhongtianmen", "type": "cableway", "t0": 818, "t1": 854, "durationSec": 36, "cablewayId": "cable-zhongtianmen", "routeId": "cable-zhongtianmen", "direction": "down", "label": "中天门索道 · 下山" }
{ "id": "outro", "type": "outro", "t0": 854, "t1": 864, "durationSec": 10, "label": "尾声 · 岱顶之后" }
```

（完整 57 条见 `data/v2/tours/hongmen.json` 的 `timeline`。）

## 4. 26 站停靠表（arriveT / departT / dwellSec / cameras）

`arriveT` = 该站 dwell beat 的 `t0`，`departT` = `t1`；点击站点跳 `arriveT`（若从 0 开始，先播 10 s intro）。`dwellSec = departT - arriveT`；分布：7 s×10、8 s×4、9 s×3、10 s×1、12 s×1、13 s×5、15 s×1、16 s×1。

| # | 站名 | id | 章 | distM | 海拔 m | dwell s | arrive–depart s | cameras |
|---|---|---|---|---|---|---|---|---|
| 1 | 岱庙 | `daimiao` | 山麓 | 0 | 154 | 16 | 10–26 | hero, tiankuang, interior |
| 2 | 岱宗坊 | `daizongfang` | 山麓 | 667.5 | 164 | 7 | 47–54 | hero, detail |
| 3 | 关帝庙 | `guandimiao` | 山麓 | 1652.6 | 229 | 7 | 85–92 | hero, detail |
| 4 | 一天门·孔子登临处 | `yitianmen` | 山麓 | 1881.2 | 240 | 7 | 99–106 | hero, detail |
| 5 | 红门宫 | `hongmengong` | 红门幽境 | 1897.5 | 243 | 13 | 107–120 | hero, interior |
| 6 | 万仙楼 | `wanxianlou` | 红门幽境 | 2305.4 | 295 | 7 | 138–145 | hero, detail |
| 7 | 斗母宫 | `doumugong` | 红门幽境 | 3181.5 | 380 | 8 | 183–191 | hero, mainhall |
| 8 | 经石峪 | `jingshiyu` | 红门幽境 | 3801.8 | 452 | 10 | 218–228 | hero, sutra |
| 9 | 壶天阁 | `hutian` | 红门幽境 | 5566.5 | 665 | 7 | 305–312 | hero, detail |
| 10 | 回马岭 | `huimaling` | 红门幽境 | 5772.3 | 669 | 7 | 321–328 | hero, arch_front |
| 11 | 中天门 | `zhongtianmen` | 中天云梯 | 6269.4 | 843 | 13 | 350–363 | hero, arch_front |
| 12 | 快活三里 | `kuaihuosanli` | 中天云梯 | 6848.4 | 840 | 7 | 396–403 | hero, yuyequan |
| 13 | 云步桥 | `yunbuqiao` | 中天云梯 | 7363.8 | 892 | 8 | 432–440 | hero, waterfall |
| 14 | 五大夫松 | `wudafusong` | 中天云梯 | 7415.1 | 914 | 7 | 443–450 | hero, pines |
| 15 | 望人松 | `wangrensong` | 中天云梯 | 7544.5 | 920 | 7 | 457–464 | hero, arm_detail |
| 16 | 朝阳洞 | `chaoyangdong` | 中天云梯 | 7619 | 1000 | 7 | 468–475 | hero, stele |
| 17 | 对松山 | `duisongshan` | 中天云梯 | 8059.1 | 1120 | 9 | 500–509 | hero, pines |
| 18 | 十八盘 | `shibapan` | 中天云梯 | 8431.2 | 1228 | 12 | 538–550 | overview, tight18 |
| 19 | 升仙坊 | `shengxianfang` | 中天云梯 | 8732.5 | 1341 | 8 | 594–602 | hero, detail_plaque |
| 20 | 南天门 | `nantianmen` | 中天云梯 | 8890.1 | 1416 | 13 | 637–650 | hero, detail_plaque |
| 21 | 天街 | `tianjie` | 岱顶天街 | 9248.9 | 1450 | 9 | 671–680 | hero, street |
| 22 | 碧霞祠 | `bixiaci` | 岱顶天街 | 9653.6 | 1477 | 13 | 708–721 | hero, hall |
| 23 | 唐摩崖 | `tangmoya` | 岱顶天街 | 9872.7 | 1490 | 9 | 736–745 | hero, detail |
| 24 | 五岳独尊 | `wuyueduzun` | 岱顶天街 | 10045.6 | 1511 | 8 | 757–765 | hero, detail |
| 25 | 玉皇顶 | `yuhuangding` | 岱顶天街 | 10117.7 | 1532.7 | 13 | 770–783 | hero, courtyard |
| 26 | 日观峰·拱北石 | `riguanfeng` | 岱顶天街 | 10412.2 | 1534 | 15 | 803–818 | hero, detail |

其它 stop 字段：`pointIndex`（= centerline.stops[].index，指向 `points`/`cumulativeM` 的精确采样下标）、`x`、`z`（world-local，中心线 snap 点）、`lat`、`lon`（`stops.json` 种子坐标）、`type`（博物馆/坊门/宫观/…，来自 stops.json）。站点 `distM` 严格递增，0 → 10412.2；`elevationM` 等于 `stops.json.altitude_m` 与 centerline stops 海拔。

## 5. 十八盘三段与 28 段步行

| 段 | id | 距离 m | 长度 m | 升 m | 官方台阶 | 平均/最大坡度 | 速度 m/s | walk s | 跨度 s | 带 sectionId 的 beat |
|---|---|---|---|---|---|---|---|---|---|---|
| 慢十八盘 | `man-shibapan` | 8251.5–8471.3 | 219.8 | 68.7 | 393 | 31.2% / 37.5% | 10 | 22 | 520–554 | walk-18, walk-19 |
| 不紧不慢又十八盘 | `bujinbuman-shibapan` | 8471.3–8735.6 | 264.3 | 99.5 | 767 | 37.7% / 48% | 6.5 | 41 | 554–603 | walk-20, walk-21 |
| 紧十八盘 | `jin-shibapan` | 8735.6–8890.1 | 154.5 | 73.5 | 473 | 47.6% / 54.1% | 4.5 | 34 | 603–637 | walk-22 |

- **慢十八盘**（`man-shibapan`）：`walk-18` 520–538s / 8251.5→8431.2 m；`walk-19` 550–554s / 8431.2→8471.3 m；walk 合计 22s，含段内停靠的区间跨度为 520–554s。
- **不紧不慢又十八盘**（`bujinbuman-shibapan`）：`walk-20` 554–594s / 8471.3→8732.5 m；`walk-21` 602–603s / 8732.5→8735.6 m；walk 合计 41s，含段内停靠的区间跨度为 554–603s。
- **紧十八盘**（`jin-shibapan`）：`walk-22` 603–637s / 8735.6→8890.1 m；walk 合计 34s，含段内停靠的区间跨度为 603–637s。

边界 anchor（centerline.sections，OSM anchor，confidence medium）：`shibapan-start` 十八盤起點標誌鐵石碑 index 641 / 8251.5 m；`longmenfang` 龍門牌坊 index 663 / 8471.3 m；`shengxianfang` 昇仙坊 index 689 / 8735.6 m；`nantianmen` 南天門 index 702 / 8890.1 m。

- **速度关系**：慢十八盘 10 m/s（17.5 的 0.57×）→ 不紧不慢又十八盘 6.5 m/s（0.37×）→ 紧十八盘 4.5 m/s（0.26×）。三段均慢于中天云梯基准 17.5 m/s，越“紧”越慢；由 `SHIBAPAN_SPEED_MPS` 显式给出并校验（10 > 6.5 > 4.5；全部 < 17.5）。
- **真实段量**：长度 / 高差 / 官方台阶（393、767、473）全部来自 centerline 原值；三段合计 638.6 m / 241.7 m / 1633 级 = `centerline.shibapan`。**官方没有分段时间，速度是压缩节奏的编辑选择**，不能当现实徒步用时。
- **切分原由**：在 anchor 边界处切开 walk leg，保证每条 walk beat 的距离区间完全落在一个 section 内 → `speedMps` 恒定。有三条 leg 被切开：`duisongshan→shibapan`、`shibapan→shengxianfang`、`shengxianfang→nantianmen`，于是 25 条 leg 变 28 条 walk beat。
- **两个短 beat 是真实的切分结果**：`walk-04` 16.3 m / 32 m/s → 1 s；`walk-21` 3.1 m（8732.5→8735.6，因升仙坊站在边界前 3.1 m）/ 6.5 m/s → 1 s。均非缺失或重复。
- **sections[] 的 t0/t1 与 durationSec**：`durationSec` = 该段带 `sectionId` 的 walk beat 时长和（22 / 41 / 34 s）；`t0/t1` = 该段第一条/最后一条带 sectionId 的 beat 起止（**包含段内 dwell**：慢段含 `dwell-shibapan` 538–550，不紧不慢段含 `dwell-shengxianfang` 594–602）。判断“当前段”用 `beat.sectionId`，或用 `t0 <= t < t1`。

28 段 walk 全表（`sectionId` 非空者即为十八盘段，`section` 列为章节带）：

| beat | from → to | distStart–distEnd | 长 m | 速度 m/s | 秒 | t0–t1 | section / 十八盘段 |
|---|---|---|---|---|---|---|---|
| `walk-01` | daimiao → daizongfang | 0–667.5 | 667.5 | 32 | 21 | 26–47 | shanlu |
| `walk-02` | daizongfang → guandimiao | 667.5–1652.6 | 985.1 | 32 | 31 | 54–85 | shanlu |
| `walk-03` | guandimiao → yitianmen | 1652.6–1881.2 | 228.6 | 32 | 7 | 92–99 | shanlu |
| `walk-04` | yitianmen → hongmengong | 1881.2–1897.5 | 16.3 | 32 | 1 | 106–107 | shanlu |
| `walk-05` | hongmengong → wanxianlou | 1897.5–2305.4 | 407.9 | 23 | 18 | 120–138 | hongmen |
| `walk-06` | wanxianlou → doumugong | 2305.4–3181.5 | 876.1 | 23 | 38 | 145–183 | hongmen |
| `walk-07` | doumugong → jingshiyu | 3181.5–3801.8 | 620.3 | 23 | 27 | 191–218 | hongmen |
| `walk-08` | jingshiyu → hutian | 3801.8–5566.5 | 1764.7 | 23 | 77 | 228–305 | hongmen |
| `walk-09` | hutian → huimaling | 5566.5–5772.3 | 205.8 | 23 | 9 | 312–321 | hongmen |
| `walk-10` | huimaling → zhongtianmen | 5772.3–6269.4 | 497.1 | 23 | 22 | 328–350 | hongmen |
| `walk-11` | zhongtianmen → kuaihuosanli | 6269.4–6848.4 | 579 | 17.5 | 33 | 363–396 | zhongtian |
| `walk-12` | kuaihuosanli → yunbuqiao | 6848.4–7363.8 | 515.4 | 17.5 | 29 | 403–432 | zhongtian |
| `walk-13` | yunbuqiao → wudafusong | 7363.8–7415.1 | 51.3 | 17.5 | 3 | 440–443 | zhongtian |
| `walk-14` | wudafusong → wangrensong | 7415.1–7544.5 | 129.4 | 17.5 | 7 | 450–457 | zhongtian |
| `walk-15` | wangrensong → chaoyangdong | 7544.5–7619 | 74.5 | 17.5 | 4 | 464–468 | zhongtian |
| `walk-16` | chaoyangdong → duisongshan | 7619–8059.1 | 440.1 | 17.5 | 25 | 475–500 | zhongtian |
| `walk-17` | duisongshan → shibapan | 8059.1–8251.5 | 192.4 | 17.5 | 11 | 509–520 | zhongtian |
| `walk-18` | duisongshan → shibapan | 8251.5–8431.2 | 179.7 | 10 | 18 | 520–538 | man-shibapan |
| `walk-19` | shibapan → shengxianfang | 8431.2–8471.3 | 40.1 | 10 | 4 | 550–554 | man-shibapan |
| `walk-20` | shibapan → shengxianfang | 8471.3–8732.5 | 261.2 | 6.5 | 40 | 554–594 | bujinbuman-shibapan |
| `walk-21` | shengxianfang → nantianmen | 8732.5–8735.6 | 3.1 | 6.5 | 1 | 602–603 | bujinbuman-shibapan |
| `walk-22` | shengxianfang → nantianmen | 8735.6–8890.1 | 154.5 | 4.5 | 34 | 603–637 | jin-shibapan |
| `walk-23` | nantianmen → tianjie | 8890.1–9248.9 | 358.8 | 17.5 | 21 | 650–671 | zhongtian |
| `walk-24` | tianjie → bixiaci | 9248.9–9653.6 | 404.7 | 14.5 | 28 | 680–708 | daiding |
| `walk-25` | bixiaci → tangmoya | 9653.6–9872.7 | 219.1 | 14.5 | 15 | 721–736 | daiding |
| `walk-26` | tangmoya → wuyueduzun | 9872.7–10045.6 | 172.9 | 14.5 | 12 | 745–757 | daiding |
| `walk-27` | wuyueduzun → yuhuangding | 10045.6–10117.7 | 72.1 | 14.5 | 5 | 765–770 | daiding |
| `walk-28` | yuhuangding → riguanfeng | 10117.7–10412.2 | 294.5 | 14.5 | 20 | 783–803 | daiding |

拼接校验：`walk-01.distStart = 0`，每条 `distStart = 上一条.distEnd`，`walk-28.distEnd = 10412.2`；25 条 leg 全覆盖（`walk[i].toStop === 下一条.fromStop` 或同 leg 拆分），长度和 10412.2 m；28 段 `elevStartM/elevEndM` 由中心线按 `cumulativeM` 线性插值（0.1 m 精度）。

## 6. 机位选择与旁白

**cameras**（全部是 `public/v2/layout/<stopId>.json` 的 `cameras[].id`；`cameras[0] === layout.defaultCamera`；互不重复；合计 53 个）：

- `daimiao`：`['hero','tiankuang','interior']`（按契约，三机位）。
- `hongmengong`：`['hero','interior']`（按契约）。
- `shibapan`：该 layout **没有 hero**，`defaultCamera = 'overview'` → `['overview','tight18']`。
- 其余 23 站：`['hero', '<1 个代表机位>']`：`daizongfang detail`、`guandimiao detail`、`yitianmen detail`、`wanxianlou detail`、`doumugong mainhall`、`jingshiyu sutra`、`hutian detail`、`huimaling arch_front`、`zhongtianmen arch_front`、`kuaihuosanli yuyequan`、`yunbuqiao waterfall`、`wudafusong pines`、`wangrensong arm_detail`、`chaoyangdong stele`、`duisongshan pines`、`shengxianfang detail_plaque`、`nantianmen detail_plaque`、`tianjie street`、`bixiaci hall`、`tangmoya detail`、`wuyueduzun detail`、`yuhuangding courtyard`、`riguanfeng detail`。
- 想显示机位说明文字时，可读 `public/v2/layout/<stopId>.json` 的 `cameras[].label`（tour 数据不重复存 label）。

**narration**（每站 `{lede, points[], quote?}`，全部来自 `data/stops.json`，不外采、不编造）：

- `lede` = `stops.json.short`（26/26 逐字相等）。
- `points` = 3–4 条要点（26 站共 86 条）；**每条都是 `data/stops.json` 中该站 `description` / `highlights` / `tips` / `quote` 的逐字子串**，构建期用 `includes` 全量断言（见 §9）。以描述性事实为主（如“古称东岳庙…”），不含新增史实。
- `quote` = `stops.json.quote`（含出处），22 站有；`hongmengong`、`zhongtianmen`、`wangrensong`、`tianjie` 4 站源数据无 quote → 字段**省略**（不是 null，不是编造）。
- 示例（daimiao）：`lede` = “帝王封禅的起点，红门御道的序章，一座浓缩泰山文化的古建博物馆。”；`points` = 东岳庙/封禅、天贶殿三大宫殿与壁画 62 m、庙中碑碣与秦泰山刻石；`quote` = 岱庙坊联。

## 7. 运行时相机高程（1.65 m 眼高）

运行时**不要**只拿 stop 的相机/静态坐标：行走段要在中心线上按 `dist` 连续采样。

```js
// 输入: centerline = await fetch(asset('v2/data/geo/hongmen-centerline.json')).json()  (points [x,y,z], cumulativeM)
// dist = distStart + (distEnd - distStart) * (t - t0) / (t1 - t0)   // 0 .. 10412.2 m
function sampleCenterline(centerline, dist) {
  const cum = centerline.cumulativeM
  let lo = 0, hi = cum.length - 1
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1
    if (cum[mid] <= dist) lo = mid; else hi = mid
  }
  const f = Math.min(1, Math.max(0, (dist - cum[lo]) / (cum[hi] - cum[lo])))
  const p = centerline.points
  return {
    x: p[lo][0] + (p[hi][0] - p[lo][0]) * f,
    y: p[lo][1] + (p[hi][1] - p[lo][1]) * f,
    z: p[lo][2] + (p[hi][2] - p[lo][2]) * f
  }
}
// terrainY = sampleTerrainAtXZ(terrain, world, x, z)  — src/v2/geo.ts 已有的双线性 DEM 采样
const eyeY = Math.max(centerlineY, terrainY == null ? centerlineY : terrainY) + 1.65
```

- JSON 已写 `centerline.eyeHeightM = 1.65`、`centerline.cameraYRule = 'max(centerlineY, sampledTerrainY) + 1.65'`、`cameraNote`。
- **为什么取 max**：中心线 `y` 的构造是“站点控制海拔精确 + 0.2 × tapered DEM residual + 单调包络”，在站点精确等于 `elevationM`；而 DEM 是 30 m SRTM，与站点控制海拔最大差 **54.5 m**（升仙坊 −54.5、望人松 −54.4、回马岭 −36.0、云步桥 −32.5、五大夫松 −21.9；玉皇顶 +16.2、日观峰 +19.2）。如果渲染地形网格用 DEM，而相机只用中心线 y，部分点会低于地形。取 `max(centerlineY, sampledTerrainY) + 1.65` 可保证永远不会埋进地形；DEM 更低时仍贴中心线 + 1.65 m。
- 这是折中：在 DEM 高于中心线的局部（最多 54.5 m）相机会被抬起，但仍保持 x/z 在中心线上、不会瞬移。若想少抬高，可在这些站点附近**另加脚下一层走廊/局部压平地形**（属渲染层，不在本数据内）；不要在数据里修改中心线高程或 stop 海拔。
- **UI 的“当前海拔”读数用中心线插值 y**（154 → 1534；与 stops[].elevationM 一致），不要用 max 后的 camera eye y。
- 采样请按 `cumulativeM` 二分/游标推进（点距 1.2–17.9 m 不均匀，**不要按 index 均分**）；连续播放时 dist 单调，可用游标 O(1) 均摊。
- 建议朝向沿路线取前方 8–15 m 的采样点（数据未规定视点朝向，由 tour-ui 决定）。

## 8. 中天门索道下山段

- **时间**：`cableway beat = t0 818 → t1 854（36 s）`；前一条是 `dwell-riguanfeng`（803–818），后一条是 `outro`（854–864）。顶层 `cableway.t0/t1/animationSec` 与之一致。`#/tour?t=818` 可直接进入索道段。
- **方向**：`direction: 'down'`：`fromStation: '月觀峰索道站'`（字符串，上站）→ `toStation: '中天门索道站'`（字符串，下站）；完整对象在 `fromStationInfo` / `toStationInfo`（role、name、endpoint [-2501.5, -6579.7] / [-1607.8, -4841]、endpointElevationM 1428.2 / 820.8）。`stations` 保留两条记录（含 role）。
- **几何**：`sourcePath: 'data/v2/geo/cableways.json'`，`geometrySelector: "cableways[].id === 'cable-zhongtianmen'"`；2 条平行 OSM 缆线 `wayIds [39046180, 169049695]`（2005.7 m / 2042.2 m，均值 `lengthM 2024`），官方 2078 m（`officialLengthM`；差 −54 m / −2.6%），官方来源 `officialSource`。`geometryNote` 提醒：y 为 DEM 平面值，不是缆高，无垂度/净空 → 由 CablewayStage 自行加 sag/clearance。`endpointElevationM` 同为 DEM 平面值，不是站房高度。
- **时长信息**：`officialDurationText: '单程约 8–15 分钟'`（routes.json 2026-04-29 快照摘要；2019 官方页约 15 分钟）；`hours: '6:00–18:30（2026-04-29 口径）'`。**动画 36 s 是压缩演示，不是真实乘坐时长**（`animationNote`）。
- CablewayStage 组件（cableway-ui）直接读 `data/v2/geo/cableways.json` 的 1:1 OSM 几何；tour 数据只提供时段、站点、统计和引用。`CablewayStage` 的播放进度可按 `(t - beat.t0) / (beat.t1 - beat.t0)` 与 `cableway.t0/t1` 同步。

## 9. 校验与复跑

```
$ node scripts/v2/build-tour.mjs
[build-tour] wrote data/v2/tours/hongmen.json (57066 bytes)
[build-tour] 红门朝圣: 26 stops | 4 chapters | 28 walk beats | 26 dwell | total 864 s = 14m24s at 1x
[build-tour] walk 561 s (10412.2 m, 18.56 m/s avg) | dwell 247 s | intro 10 s | cableway 36 s | outro 10 s
[build-tour] camera ids: 53 across 26 stops, all resolved against public/v2/layout/*.json
[build-tour] 十八盘: 慢 22 s | 不紧不慢 41 s | 紧 34 s | walk 97 s (638.6 m)
[build-tour] 1033 checks passed

$ node scripts/v2/build-tour.mjs --check
[build-tour] --check OK: data/v2/tours/hongmen.json matches a fresh build (57066 bytes, 1033 checks)
```

`--check` 不写盘：重新构建、跑全部断言，再与磁盘逐字节比较。任一项断言失败时 builder 打印失败清单并 `exit 1`，**不写文件**。可改脚本顶部 `DWELL_SEC` / `CHAPTER_SPEED_MPS` / `SHIBAPAN_SPEED_MPS` / `INTRO_SEC` / `CABLEWAY_SEC` / `OUTRO_SEC` 重算节奏（总时长有 720–960 s 与 864 s 两条断言，改节奏需同步改 864 这条；`validation.checksPassed` 会随断言数更新）。

**1033 条断言覆盖**：

- **源一致性**：26 站 id/order/name 与 centerline、`stops.json`、`landmarks.seed.json` 一致；elevationM 与 centerline/stops 一致；x/z ↔ centerline、lat/lon ↔ stops.json；`pointIndex` ↔ `cumulativeM === distM`；`cumulativeM` 严格递增、末值 = 10412.2；pointCount 873。
- **距离单调**：`stops[].distM` 严格递增（0 → 10412.2）；walk 的 `distStart/distEnd` 首尾相接无空隙；25 条 leg 全覆盖；长度总和 10412.2。
- **时间线连续**：`t0[0]=0`、`t0 === 上一条 t1`、整数秒、`durationSec === t1−t0`、末 t1 === totalDurationSec 864；类型/个数（1 intro、26 dwell、28 walk、1 cableway、1 outro）；cableway 倒数第二、outro 最后；总时长 720–960 且 = 864；dwell 顺序严格等于 26 站顺序且每站一次；`arriveT/departT` == dwell 窗。
- **walk 几何/速度**：每条 beat 相邻站；`section === chapterId(fromStop)`；速度 = 表值；duration 为整数 ≥1；`lengthM === distEnd−distStart`；`avgSpeedMps === length/duration`；`duration ≈ length/speed`（±0.6 s）；`elevStartM/elevEndM` 与中心线插值一致；leg 首尾与 stop distM 对齐。
- **十八盘**：3 段名称/顺序；带 sectionId 的 beat 恰好覆盖各段 from→to、连续、长度和 = 段长（219.8/264.3/154.5）且总和 638.6；速度表 10/6.5/4.5 全段应用、10>6.5>4.5 且 <17.5；无未知 sectionId；段外无 sectionId；walk 时长 22/41/34 s；sections[] 的 t0/t1/beatIds 与 beat 一致。
- **章节**：4 章 name/id/order；站数 4/6/10/6；距离带连续覆盖 0→10412.2；stopIds 分区 26 站全序且在带内。
- **相机**：53 个 id 全在对应 layout.cameras 里；无重复；首项 == layout.defaultCamera；daimiao 恰为 [hero,tiankuang,interior]；hongmengong 含 hero+interior；所有 26 layout 文件存在。
- **旁白**：26×3–4 条 points 全为 stops.json 逐字子串；lede == short；quote 存在时 == stops.json quote、不存在时省略。
- **索道**：cableways/routes 中找到 `cable-zhongtianmen`；上/下站角色与名称；OSM 2024 / 官方 2078；2 条线；beat 与 top-level t0/t1 一致；36 s 且在 30–45 s。
- **统计**：stats 各值与实际数组一致；cameraCount 53。

**其它已跑校验**（加入 tour 文件后）：

- `node scripts/v2/validate-v2.mjs` → `v2 checks: 71, failures: 0`
- `node scripts/v2/validate-geo.mjs` → `PASS 68 FAIL 0`
- `node scripts/v2/validate-batch.mjs` → `M2 landmarks: 26/26 layouts; M2 checks: 472, failures: 0`
- 这些旧校验并不读取 `data/v2/tours/**`；tour 数据由 `build-tour.mjs` 自身把关（1033 条）。
- `git status --porcelain -- data/v2/tours scripts/v2/build-tour.mjs research/v2/m3-tour.md` 只显示本任务新增路径；没有改 `src/` 下任何文件、没有 commit、没有 reset（branch `v2`）。

## 10. 限制、口径与已知取舍

1. **压缩速度，不是徒步时间**：`speedMps / avgSpeedMps` 是 1× 游览的剪辑速度（平均 18.56 m/s），不是现实步速；官方/2019 资料的红门徒步到岱顶约 4–6 小时（见 `routes.json` `recommendedCombos[id=classic-hongmen-cable-down].durationNote`）。不要用本数据估算真实登山耗时；dwell 时长同样是编辑值。
2. **时长整秒**：durationSec = max(1, round(length/speed))；所以 `avgSpeedMps` 与名义 `speedMps` 有 ±0.5 s 的舍入差；位置务必用 f 线性插值（不要积分 speed）。
3. **十八盘边界**：来自 OSM anchor，confidence medium；“开山”无独立 OSM 节点，以“十八盤起點標誌鐵石碑” (8251.5 m) 为代理。三段官方台阶 393+767+473 = 1633（与 7863 总台阶不是同一口径，各自只用于注记）。OSM 台阶编号差（5089→6912=1823）与官方 1633 不同，未用于计算。
4. **长度口径**：10,412.2 m 是 OSM 中心线量测（含经石峪支路 664.9 m）；官方 9.5 km；差 +9.6%；不含支路 9,747.3 m（−0.5%）。不重标定、不按官方缩尺。城市段前 ~1.9 km 用 OSM 道路中心线（centerline.caveats 有说明）。
5. **站点 snap**：站点位置是中心线 snap 点而非种子坐标：snapDistM 最大 56.1 m（快活三里）、43.1（对松山）、33.8（回马岭）。`lat/lon` 保留种子坐标只作元数据；导航/相机以 x/z+distM 为准。
6. **高程口径**：中心线 y = 站点控制海拔精确 + 0.2×DEM residual 形状（非实测台阶高程）；DEM 是 30 m SRTM，站点差最大 54.5 m。运行时用 §7 的 max 规则，可能局部抬升；不要把 camera y 或 DEM y 当作官方海拔。stop 的 `elevationM` / stats 的 154→1534 用控制值。
7. **索道**：OSM 平面长度 2024 m ≠ 官方 2078 m（−2.6%）；OSM 只有平面线（无塔架、站房、垂度/净空）；`endpointElevationM` 是 DEM 值（820.8 / 1428.2）不是缆高；动画 36 s 是压缩演示 vs 官方单程约 8–15 分钟；时刻 6:00–18:30 与长度是 2026-04-29 快照，非实时。索道状态会临时调整（routes.json caveats）。
8. **编辑层**：dwell 秒数、机位选择（除契约指定外）、旁白要点摘录、章节基础速度均为本任务编辑值；其余（距离/海拔/站序/边界/相机 id 存在性/旁白原文）全部机器校验。
9. **数据边界**：没有新增模型、没有改 src、没有引入音频；`intro.stopId` 只是显示用；outro 不再重复计站；`cableway` beat 无 fromStop/toStop。tour 数据只负责调度与文本，页面交互/视觉/索道动画由 tour-ui / cableway-ui 负责。

## 11. 文件与握手

- `data/v2/tours/hongmen.json` — 本契约唯一真源（约 57,066 B，sha256 `43b67474…`）。
- `scripts/v2/build-tour.mjs` — 构建 + 1033 断言校验；`--check` 模式；失败不写盘。
- `research/v2/m3-tour.md` — 本文件。
- 同步：`data/v2/**` 在 `predev/prebuild` 时由 `scripts/sync-public.mjs` 复制到 `public/v2/data/**` → 运行时路径 `v2/data/tours/hongmen.json`（`asset`），中心线 `v2/data/geo/hongmen-centerline.json`。
- tour-ui 接口要点（已发消息确认）：
  - 时间：`timeline` 按 t 查找（last beat with t0 <= t；t∈[0,864]）；`t = 1× 秒`，倍速由 UI 乘。
  - 站：`stops[order-1]`；`stop.arriveT` 跳转，`stop.departT` = 结束；dwell 显示 `stop.narration`；机位 `stop.cameras`。
  - 走：`dist = distStart + (distEnd−distStart)·f`，再按 `cumulativeM` 采样 centerline；相机 y 规则见 §7。
  - 十八盘：用 `beat.sectionId` 显示当前段；`sections[]` 提供段用时/跨度/速度/台阶。
  - 索道：`cableway beat 818–854` → 用 `cableway` 数据 + CablewayStage；之后 `outro` 864。
  - 深链建议：`#/tour?stop=riguanfeng` → 803；`#/tour?t=818` 索道；`#/tour?t=864` 尾声（UI 负责）。
