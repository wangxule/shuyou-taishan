# geo-v2 研究记录：红门御道 1:1 中心线、索道与地形角点

- 任务：共享任务 `task-7`（M0/M1 地理数据：中心线 + 索道 + 地形角点）。
- 生成日：2026-12-18（Asia/Shanghai）；OSM / Overpass 快照日：2026-12-18。
- 写作用域：`data/v2/geo/**`、`data/v2/world.json`、`scripts/v2/**`（geo 脚本）、`research/v2/geo.md`。未改 `src/`，未 commit。
- 相关：`docs/v2/PLAN.md`、`data/v2/landmarks.seed.json`、`data/v2/routes.seed.json`、`data/terrain/meta.json`。

## 1. 交付与一句话结论

| 文件 | 内容 |
| --- | --- |
| `data/v2/geo/hongmen-centerline.json` | 873 点的连续 1:1 中心线（岱庙→日观峰，26 站按顺序），含 stops / anchors / sections / legs / elevation 方法 / 对账 |
| `data/v2/geo/cableways.json` | 中天门、桃花源、后石坞 3 条索道的 OSM aerialway 平面几何、长度、站点端点、官方长度对照 |
| `data/v2/geo/terrain-corners.json` | 512² DEM bbox 的四角 UTM→本地米坐标、localBbox、精确双线性采样步骤与“本地矩形线性近似”误差 |
| `data/v2/geo/source/` | 固定 OSM 快照（597 条 corridor 步道、506 条南段道路/步道、23 条 aerialway、8 个锚点/索道站要素）+ `manifest.json` 查询与许可 |
| `data/v2/world.json` | **只追加** `geo` 与 `terrain.localMapping`（并扩充 `sources`）；seed 字段原样保留 |
| `scripts/v2/geo-lib.mjs`、`build-geo.mjs`、`validate-geo.mjs`、`fetch-osm-geo.mjs`、`extract-osm-source.mjs` | 投影/图/重采样/高程/输出 + 校验 + 取数 |

**实测中心线长度 = 10,412.2 m（26 站全顺序，含经石峪支线）**。官方口径 9.5 km：+912.2 m（+9.6%）。不缩放、不凑数。对账：

- 经石峪支线（斗母宫→经石峪→回主路）绕行增量 **664.9 m**（相对斗母宫→壶天阁直连最短路）。
- **去掉经石峪支线时，岱庙→玉皇顶 = 9,452.8 m**，相对 9.5 km 为 **−0.5%**；说明官方 9.5 km 与“岱庙→玉皇顶的主线、不含经石峪支线”一致。
- 含支线的岱庙→玉皇顶 = 10,117.7 m；到日观峰（多 294.5 m）= 10,412.2 m。
- 主要区间：岱庙→南天门 8,890.1 m；中天门→南天门 2,620.7 m；南天门→玉皇顶 1,227.6 m；红门宫→玉皇顶 8,220.2 m。

## 2. 数据源与许可

| 来源 | 用途 | 链接 / 备注 |
| --- | --- | --- |
| OpenStreetMap / Overpass API | 步道、台阶、道路连接线、aerialway、命名锚点；`© OpenStreetMap contributors, ODbL 1.0` | <https://www.openstreetmap.org/copyright>；endpoint `https://overpass-api.de/api/interpreter`（POST text/plain，UA `shuyou-taishan-v2-geo/0.2`）；2026-12-18 抓取；查询原文见 `data/v2/geo/source/manifest.json` |
| `data/v2/landmarks.seed.json` | 26 站顺序、经纬度、local (x,z)、`elevationM` 控制高程 | 本仓库 seed；位置按此 snap |
| `data/terrain/heightmap.bin` + `data/terrain/meta.json` | 512² uint16 LE DEM（~46 m/px，AWS Terrain Tiles/Mapzen，SRTM）与双线性采样约定 | 本仓库 |
| 泰山景区 2026-04-29 口径 | 红门线 9.5 km / 7863 级 | `data/v2/routes.seed.json`；<http://gxq.taian.gov.cn/art/2026/4/29/art_350045_10332904.html> |
| 泰山景区 2019 红门游览路页 | 9.5 km / 盘道 7000 余级 / 4–6 小时 | <https://tsgw.taian.gov.cn/art/2019/4/28/art_198322_5665476.html> |
| 光明日报 2022-06-10《作家带你游泰山》；泰山区志《十八盘》 | 十八盘三段 393 / 767 / 473 级，共 1633 级，约 0.8 km，高差约 400 m | <https://epaper.gmw.cn/gmrb/html/2022-06/10/nw.D110000gmrb_20220610_3-16.htm>；<https://shandong-chorography.org/database/c91/section/1/article/926/> |
| 大众网 2014-05-19（泰山冠军赛） | “从岱庙厚载门广场出发……到玉皇顶，全长约 9.5 公里” | <https://taian.dzwww.com/xinwen/taxw/tash/201405/t20140519_10281183.html> |
| 泰山索道官网 | 中天门 2078 m / 桃花源 2178 m / 后石坞 518 m | <https://www.tssd.com.cn/contents/28/6.html>（桃花源）、<https://www.tssd.com.cn/phone/contents/13/12.html>（后石坞）、官网索道简介（中天门 2078 m） |
| 央广网 2017（异说） | “岱庙北门→玉皇顶约 8.9 km、7300 多台阶” | <http://www.cnr.cn/sd/gd/20170907/t20170907_523939463.shtml>（转引自 `research/terrain.md`） |

## 3. 方法（可复现）

### 3.1 本地坐标

`EPSG:32650`（WGS84 UTM 50N）前向公式见 `scripts/v2/geo-lib.mjs` 的 `utmForward`（与 `scripts/v2/build-world-seed.mjs` 同一公式；复核 岱庙 origin: 511195.767 / 4005547.405，误差 <0.01 m）。`x = E − E0`，`z = −(N − N0)`，`y` = 海拔 m；原点/轴向不动。`utmInverse` 的反算已验证（`utmInverse(E0,N0)` → 36.194667, 117.124528）。

### 3.2 OSM 步行图与 snap

- Corridor 查询 bbox：`36.185..36.262, 117.085..117.14` 再加 summit `36.252..36.262, 117.092..117.112`；`highway ∈ {path, footway, steps, pedestrian}` → **597 ways**。
- **连通性问题**：只含这四类时，岱庙内部 footway（63 节点）与岱宗坊步行道（15 节点）跟主线图 **不连通**（最近 gap ~760–920 m），因为 OSM 在岱庙→红门这一段的步道数据断开。
- 因此加入 **仅用于城区接近段** 的 OSM road centerline：`highway ∈ {residential, living_street, service, unclassified, tertiary, secondary}` 且 way 所有点 `lat ≤ 36.2115`（一天门以南）。南段 all-highway 查询 568 ways 中过滤后保留 506 ways；最终图 **940 ways（597 walkway + 343 urban-road）**。
- 图：7513 节点、8135 条无向边（way 共享 OSM node 即连通；way 的每个顶点都进 coord map）。
- 26 个 stop 坐标逐个投影到最近的图边（`distPointSegment`），在边上插入虚拟节点分割；**snap 距离中位数 5.8 m、平均 10.4 m、最大 56.1 m**。大于 20 m 的：快活三里 56.1、对松山 43.1、回马岭 33.8、岱庙 26.9；另有壶天阁 13.4、岱宗坊 11.7、斗母宫 11.4、关帝庙 11.3。**`stops[].x/z` 是 snap 后的步道点，不是 seed 坐标**；`snapDistM` 记录偏移。
- Road connectors 共 **934.9 m（9.0%）**，只出现在 3 段：岱庙→岱宗坊 169.3 m（红门路+secondary）、岱宗坊→关帝庙 762.9 m（红门路+secondary）、关帝庙→一天门 2.7 m；**一天门之后仅用 walkway 类**。该事实固化在 `centerline.urbanApproach`。

### 3.3 连续有序路径

- 按 seed 顺序 1..26 对每一对相邻 snap 点跑 Dijkstra 最短路，25 段拼成一条连续 polyline（总 819 raw 点，raw 2D 长度 10,423.0 m）。
- **经石峪是支线**：第 18 站排在斗母宫、壶天阁之间，路由为 斗母宫→经石峪（620.3 m）→壶天阁（1,764.7 m），相对 斗母宫→壶天阁 直连（1,720.1 m；见 `lengthVariants`）多 664.9 m，是真实 out-and-back。
- 结果只走主线步道名（红门-中天门、十八盘、天街、登山道等）；没有走应急通道、东御道、天外村绿道作捷径。

### 3.4 重采样（~18 m，保拐点）

- 直接 18 m 等距采样会把十八盘回头弯的折角切掉（试算 10,423→9,927 m，−4.8%），因此先 Douglas–Peucker（ε=1.0 m）保留 516/819 raw 顶点（拐点/回折都在），再在相邻强制点之间按 `n = ceil(Δ/18)` 细分，并把 26 stop + 4 段界锚点也强制成采样点。
- 最终 **873 点 / 10,412.2 m**（比 raw 短 10.8 m，−0.10%）；间距 min 1.2 / p25 9.1 / median 12.8 / p75 15.8 / p90 17.2 / max 17.9 m。小间距来自拐点与强制 stop/锚点（不是随机抖动）。`spacingM.target=18`。
- 长度是 reported polyline 的 2D 平面长度；`cumulativeM` 为同一 polyline 上的累计。`stops[].index` 指向 `points` 的下标，`stops[].distM = cumulativeM[index]`。
- 数据形状：`points:[[x,y,z],...]`、`pointsXZ:[[x,z],...]`、`cumulativeM`, `stops[{id,name,order,index,distM,snapDistM,elevationM,x,z,snap{...},demM,deltaM}]`, `anchors[...]`, `sections[3]`, `shibapan`, `legs[25]`, `elevation`, `urbanApproach`, `source`, `method`, `caveats`。

### 3.5 高程（控制点 + DEM 形状）

**最终公式**（逐 leg，`a=stop[i-1].index, b=stop[i].index`, `t=(cum−cum[a])/(cum[b]−cum[a])`）：

```
res(p)  = DEM_bilinear(p) − ((1−t)·DEM(stop_a) + t·DEM(stop_b))
y(p)    = control_a + (control_b − control_a)·t  +  0.2 · res(p) · sin(π·t)
然后：单调包络（up: running max）→ 线性归一到 control_b；stop 样点严格钉到 seed elevationM。
```

- DEM：`data/terrain/heightmap.bin`，512² uint16 LE；`u=(lon−lonMin)/(lonMax−lonMin)`、`v=(latMax−lat)/(latMax−latMin)`，pixel-centre 双线性（与 `data/terrain/meta.json → sample.bilinear` 一致）。每点 local x,z 用 `utmInverse` 回 lat/lon。
- 控制点：**全部 26 个 seed `elevationM`**（154 → 1534）。DEM 只以带 taper 的残差 20% 参与“局部形状”，不能推翻控制点；`elevation.demWeightAlpha=0.2`、`demResidualAbsMaxM=64.6`。
- 这样得到 total ascent **1383.0 m** / descent **3.0 m** / net 1380 m（154→1534）。唯一允许的下降就是 seed 自己的 中天门 843 → 快活三里 840（−3 m，跨 579 m；单步 <0.5 m）。无编造下坡；`elevation.totalDescentM=3.0`。
- **控制点 vs DEM 的冲突**（`elevation.stopDeltasM`，delta = 控制 − DEM@snap）：昇仙坊 −54.5（DEM 1395.5）、望人松 −54.4（974.4）、回马岭 −36.0（705.0）、云步桥 −32.5（924.5）、五大夫松 −21.9（935.9）、玉皇顶 +16.2（1516.5）、日观峰 +19.2（1514.8）。maxAbsDelta 54.5 m。说明 seed 站点高程与 30 m DEM 存在系统差（seed 有的可能是景点/碑刻高程、坐标偏移或旧资料）；本数据**以 seed 控制点为准**，这是“控制点锚定 DEM 形状”，不是实测。
- 因控制点稀疏、个别相邻高差很大：望人松 920 → 朝阳洞 1000 仅 74.5 m 路径 → max grade 108.2%（控制值驱动）；升仙坊→南天门 157.6 m 上升 75 m → 47.6% avg。**不要把这些作为工程坡度使用**；只作 1:1 场景高度和浏览节奏的近似。

### 3.6 十八盘三段（medium confidence）

锚点来自 OSM 命名 stair-index 节点（`data/v2/geo/source/osm-anchors.json`）：

| 锚点 | OSM id | 台阶号 | index | distM | y |
| --- | --- | --- | --- | --- | --- |
| 十八盤起點標誌鐵石碑 | node 4267566392 | 5089 | 641 | 8251.5 | 1174.28 |
| 龍門牌坊 | node 13298430822 | 5643 | 663 | 8471.3 | 1242.94 |
| 昇仙坊 | node 3444365415 | 6429 | 689 | 8735.6 | 1342.49 |
| 南天門 | stop `nantianmen` | 6912 | 702 | 8890.1 | 1416 |

| section | from→to index | 长度 | 高差 | avg grade | max grade | 官方台阶 | OSM stair-index 差 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 慢十八盘（慢十八） | 641→663 | 219.8 m | +68.7 m | 31.2% | 37.5% | 393 | 554 |
| 不紧不慢又十八盘（不紧不慢又十八） | 663→689 | 264.3 m | +99.5 m | 37.7% | 48.0% | 767 | 786 |
| 紧十八盘（紧十八） | 689→702 | 154.5 m | +73.5 m | 47.6% | 54.1% | 473 | 483 |
| 十八盘合计（起點→南天門） | 641→702 | 638.6 m | +241.7 m | — | — | 1633 | 1823 |

规则：`慢十八盘 = 十八盤起點鐵石碑→龍門牌坊`、`不紧不慢又十八盘 = 龍門牌坊→昇仙坊`、`紧十八盘 = 昇仙坊→南天門`。

**冲突/置信度**：官方“开山→龙门坊”的“开山”没有独立 OSM 节点（对松山北/旧称云门）。本数据以 OSM 的“十八盤起點標誌鐵石碑”作代理，所以 慢十八 的起点置信度为 medium；若官方“开山”实际更靠下（近对松山），慢十八长度会更大。官方口径 1633 级、约 0.8 km、垂直高差约 400 m 与本次测得的 638.6 m / 241.7 m 不一致：①OSM stair-index 差 1823 ≠ 1633（编号定义/来源不同，未拿来充台阶数）；②若从对松山（1120）算到南天门（1416）也只有 ~296 m，仍不到 400 m。我们不修改几何/高程去凑 400 m；`stepsOfficial` 单列官方值，`stairIndexDelta` 透明给出。

### 3.7 索道（OSM aerialway 平面几何）

OSM aerialway 快照 23 元素（16 个 node 塔/站 + 6 条 way + 1 个 relation）。3 条线的 cable ways：

| 线路 | OSM cable way | OSM 长度 | 官方长度 | 差 | 说明 |
| --- | --- | ---: | ---: | ---: | --- |
| 中天门索道 | 39046180, 169049695（两条平行/上下行线） | 2006.0 / 2042.0 → 平均 2024.0 | 2078 | −2.6% | 两条都保留；上站 月觀峰，下站 中天门 |
| 桃花源索道 | 374510569（仅 1 条） | 2111.2 | 2178 | −3.1% | OSM 另有同名 way 374509717 但 aerialway 查询未返回其几何（未编造）；上站 桃花源索道上站 |
| 后石坞索道 | 542897473（仅 1 条） | 475.8 | 518 | −8.1% | 另有 542897474 未返回几何；下站 后石坞索道站、上站 后石坞索道上站 |

- 方向按 OSM 站点要素/中天门 stop 位置判定（下/上），`stations[]` 给出 `endpoint`、`endpointElevationM`（DEM 采样）和 350 m 内的 `osmStationFeaturesNearby`（含 OSM id、距离）。
- `lines[].points` 为 `[[x,y,z],...]`，y 只是该平面点的 DEM 高程（**不是缆索净空/垂度**；渲染时请自行加 clearance/sag）。无塔架位置、站房几何、垂度模型。
- 长度是平面折线长度，官方是公开“线路全长”（含两端站内段等），不重标定。

### 3.8 地形四角与双线性映射（`data/v2/geo/terrain-corners.json`）

`data/terrain` 的 512×512 栅格是 **经纬度 equirectangular**（lon 线性、lat 线性），不是等积投影；把 bbox 四角投到本地 UTM 后是一个**上窄下宽的四边形**（不是矩形）：

| corner | lat | lon | local [x,z] |
| --- | --- | --- | --- |
| nw | 36.35052701 | 116.98242188 | [−12773.00, −17280.90] |
| ne | 36.35052701 | 117.24609375 | [10885.53, −17308.87] |
| sw | 36.13787472 | 116.98242188 | [−12777.28, 6306.31] |
| se | 36.13787472 | 117.24609375 | [10945.43, 6278.41] |

- `localBbox = x[−12777.28, 10945.43], z[−17308.87, 6306.31]`；extent 23,722.7 × 23,615.2 m；四边：北 23.659 km / 南 23.723 / 西 23.587 / 东 23.587。
- **精确采样**：`(x,z) → E=E0+x, N=N0−z → utmInverse → lon,lat → u=(lon−lonMin)/(lonMax−lonMin), v=(latMax−lat)/(latMax−latMin) → 512×512 heightmap 双线性（pixel-centre）`。`bilinear.exact` 有逐步公式和 JS 片段；`scripts/v2/geo-lib.mjs → utmInverse` 可直接照抄。
- **快速近似**：`u≈(x−xMin)/(xMax−xMin); v≈(z−zMin)/(zMax−zMin)`。在 41×41 采样网上的最大误差：**u 1.29 px、v 0.61 px，最坏 59.9 m**（在东北角）。只适合粗贴图/平面；不要用于精确地形查询。
- 还给出 `quadBilinear`：对四角做双线性 `(u,v)→(x,z)` 反解，能精确重现 UTM 四边形，亚米级。
- `world.json.terrain.localMapping` 追加了同信息的压缩版（cornersXZ/localBbox/extent/采样约定/近似误差）；`world.geo` 指向 3 个 geo 文件和本文。未改原 seed 字段（origin/bbox/elevationControlPoints/terrain 数值均逐项校验未变）。

## 4. 校验（`node scripts/v2/validate-geo.mjs` → `PASS 68 FAIL 0`）

覆盖：points 全有限且为 [x,y,z]、cumulative 严格递增且等于几何、gap ≤18 m、26 站 id/order 与 seed 一致、stop index 与坐标/高程/dist 对齐、sections 链式有序且与 anchors 对齐、十八盘合计=三段和、elevation 总升−总降=1380、总降<4 m、25 legs 链式一致、所有点位于 terrain bbox 内、原点 UTM 可复算、四角投影、world seed 值未变、world geo/localMapping 存在、3 个索道长度/端点/站点匹配、至少 1 个 OSM 站要素匹配。

另外：`build-geo.mjs` 自带 `stops[].y === elevationM`、`stops[].index` 严格递增、anchor 顺序单调等运行时断言；`node scripts/v2/build-geo.mjs` 可重复生成。

## 5. 与官方口径的差异记录（不掩盖）

| 项 | 官方 | 本数据 | 说明 |
| --- | --- | --- | --- |
| 红门线全程 | 9.5 km（2019 官网；2026-04-29 仍 9.5） | 10,412.2 m（26 站全顺序，含经石峪）；10,117.7 m（岱庙→玉皇顶含支线）；**9,452.8 m（岱庙→玉皇顶不含支线）** | 官方未说明是否含经石峪。不含支线时 9.45 km 与 9.5 km 在 −0.5%；含支线 10.42 km 高 9.6%。见 `lengthVariants` / `lengthComparisons`。2014 冠军赛起点是“岱庙厚载门广场”（北门），本数据起点是 seed 岱庙点（院内偏东），起算点不同，比较为近似。 |
| 台阶 | 7863（2026 官方）；7000 余级（2019） | 十八盘段 1633 官方数分列 | 本数据不重算全程台阶；不能拿 OSM 楼梯编号替代 |
| 十八盘 | 1633 级（393/767/473）、约 0.8 km、高差约 400 m | 638.6 m、+241.7 m（三段 219.8/264.3/154.5） | 锚点定义与官方“开山”不完全一致；控制点给不出 400 m 高差（对松山 1120→南天门 1416 也只有 296 m）。如实记录冲突 |
| 中天门索道 | 2078 m | 2024 m（两条平均） | −2.6%；OSM 线可能不含站内段/端点 |
| 桃花源索道 | 2178 m | 2111.2 m | −3.1%；只有一条 cable way 几何 |
| 后石坞索道 | 518 m | 475.8 m | −8.1%；只有一条 cable way 几何 |
| 岱庙→玉皇顶异说 | 央广 2017 约 8.9 km（岱庙北门起） | 9.45 km（岱庙 seed 点起，不含支线） | 差 0.55 km，起算点与年份不同；仅记录，不用它改数据 |

## 6. 已知限制

1. **不是测绘**：几何是 OSM 志愿者数字化的 1:1 平面中心线，非 RTK/实测。OSM 步道在十八盘可能只画出主折线；台阶实体与遮挡需模型层补。
2. **snap 偏移**：4 个 stop snapDist >20 m（快活三里 56.1、对松山 43.1、回马岭 33.8、岱庙 26.9）。`stops[].x/z` 是最近的步道点；如果要标牌/建筑定位仍需 seed 原坐标。景点标记若用 centerline 的 stop 点，会落在步道上（合理），但不是原 seed 坐标。
3. **城区 approach 用道路中线**（934.9 m，9.0%，仅前 3 段；红门路等），不是专用人行道；如后续拿到实测人行道或官方导览图，可替换该段。
4. **短路径选择**：同一 stop 区域可能有多条并行步道（平台、支路、应急道），Dijkstra 取最短路；未用“红门-天外村绿道”“碧霞祠-方台子紧急通道”等。不能保证与现场指示牌逐米一致。
5. **经石峪 out-and-back** 让 `points` 出现重复路段（从斗母宫到支线分叉往返）。这是为了“26 站按顺序”所必需；若只做观光线可改用 `lengthVariants.withoutJingshiyuBranchM` 的“主线版”（本文件未单独存该线，需 build 时跳过第 18 站的支线）。
6. **高程是控制点锚定形状**：不是实测。30 m DEM 缺楼梯级细节；seed 控制点与 DEM 最多差 55 m；单调包络后没有假下坡，但由控制点驱动的局部坡度可达 ~108%。不应用于工程/救援剖面。
7. **十八盘段的 confidence=medium**：`开山` 无 OSM 节点，用“十八盤起點鐵石碑”代理；官方高差 400 m 与三段计数不能被本数据的锚点/高程复现，已列冲突。
8. **索道**：只有平面线，无塔架/站房/垂度/净空；桃花源 & 后石坞各缺第二条平行 cable way 的几何（OSM 命名有，aerialway 查询未返回）。官方长度未做重标定。
9. **地形**：`terrain-corners` 的 UTM 四角是算出来的（WGS84），不是测绘控制点。DEM 是 30 m SRTM 重采样到 512² 的公共栅格（~46 m/px），不是 1:1 细节。本地矩形线性近似在角点最坏 59.9 m，必须用 inverse-UTM 的精确双线性。
10. **时间性**：OSM 快照 = 2026-12-18；后续 OSM 编辑会改变几何。官方数字 = 2026-04-29 口径快照。

## 7. 复现

```powershell
node scripts/v2/fetch-osm-geo.mjs      # 走 Overpass；缓存 .tmp/geo-v2/（网络可用时）
node scripts/v2/extract-osm-source.mjs # .tmp → data/v2/geo/source/（已提交快照，可跳过 fetch）
node scripts/v2/build-geo.mjs          # 生成 3 个 geo json + 更新 world.json
node scripts/v2/validate-geo.mjs       # PASS 68 FAIL 0
```

`build-geo.mjs` 只读 `data/v2/geo/source/*.json`（不联网）；因此 checkout 后可复现。`fetch-osm-geo.mjs` 的查询见源码顶部。

## 8. 给下游的字段速查（web-v2 / shibapan-v2）

- 中心线：`points[i] = [x, y, z]`，`pointsXZ[i]=[x,z]`，`cumulativeM[i]`；`stops[i].index` 指向同一数组；`stops[i].distM`；`sections[j].fromIndex/toIndex` 可直接切片（十八盘三段）；`sections[j].elevStartM/elevEndM/riseM/avgGradePct/stepsOfficial`。
- 主线路段：`legs[k]` 从 `stops[k]` 到 `stops[k+1]`，含 `lengthM/ascM/descM/maxGradePct/fromIndex/toIndex`。
- 地形：`terrain-corners.json → cornersXZ{nw,ne,sw,se} / localBbox / bilinear.exact|approxLocal`；`world.terrain.localMapping` 是压缩版。
- 索道：`cableways[].lines[].points`（`[x,y,z]`，y=DEM）与 `pointsXZ`；`cableways[].stations[]`；`lengthM / officialLengthM / lengthDeltaPct`。

---
*数据许可：OSM 部分 © OpenStreetMap contributors, ODbL 1.0；地形来自 `data/terrain/meta.json` 所述 AWS Terrain Tiles（Mapzen/Tilezen，SRTM）。官方文本/数字只作对照引用，不改变其版权归属。*

