# 泰山真实地形数据与路线剖面 — 研究记录

- 生成时间：2026-12-18（Asia/Shanghai）；数据 JSON 的 `generatedAt` 为 UTC。
- 任务：task-3（「数游泰山」真实 DEM / 卫星底图 / 峰顶表 / 红门路线剖面）
- 交付目录：`data/terrain.json`、`data/terrain/**`、`data/route-profile.json`、`media/terrain/**`、`scripts/terrain/**`
- 复跑入口：`python scripts/terrain/build_all.py`（见 `scripts/terrain/README.md`）

## 0. 结论速览

| 项 | 结果 |
|---|---|
| 高程来源 | AWS Open Data Terrain Tiles（Mapzen/Tilezen Terrarium），z=12，3×4=12 张瓦片 |
| 卫星来源 | Esri World Imagery，z=13，6×6=36 张瓦片，1536×1536 px |
| 高程栅格 | 512×512 uint16 LE，524,288 B，约 46 m/px |
| bbox | lat 36.13787472–36.35052701；lon 116.98242188–117.24609375（完整覆盖题目给的 36.14–36.34 / 116.99–117.23，按 z=13 瓦片外扩） |
| 高程统计 | heightmap 118–1521 m，均值 346.4 m，中位数 242 m；原始 z=12 拼图 117–1525 m |
| 命名峰/高点 | 14 个（含玉皇顶、日观峰、傲徕峰、中天门、南天门等）+ 20 个 DEM 局部极大值 |
| 玉皇顶核对 | DEM 双线性采样 1514.1 m（OSM 节点）/ 1516.6 m（stops 坐标）；资料 1532.7 m → 偏低 18.6 / 16.1 m（约 1.2% / 1.1%） |
| 路线 | 26 站，8.41 km（站点弦长和），DEM 156.6–1516.6 m，爬升 1410 m，下降 52 m，110 个剖面点 |
| 自动检查 | `validate.py`：318 项，0 失败；Node 复算 JS 采样公式 40 点，最大差 0.5 m |

**先看这三个文件**：`data/terrain.json`（前端入口）、`data/terrain/meta.json`（完整规格）、`data/route-profile.json`（剖面）。人读预览：`data/terrain/shaded-relief.png`、`media/terrain/terrain-overview.png`、`media/terrain/route-profile.png`。

## 1. 数据来源、许可与引用

| 数据 | 来源 / URL | 本次用量 | 署名 / 许可 |
|---|---|---|---|
| 高程 | AWS Open Data **Terrain Tiles**（Mapzen → Tilezen），`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png`；项目页 `https://registry.opendata.aws/terrain-tiles/` | z=12，x 3379–3381，y 1603–1606 = 12 张 PNG（497,480 B） | 开放数据。署名：**Terrain Tiles by Mapzen/Tilezen via AWS Open Data**；底层含 SRTM（NASA）、GMTED2010（USGS）等，见 `https://github.com/tilezen/joerd/blob/master/docs/attribution.md`。SRTM 为公有领域。 |
| 卫星影像 | **Esri World Imagery**（ArcGIS REST），`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}` | z=13，x 6758–6763，y 3207–3212 = 36 张 JPEG（675,525 B），1536×1536 | **非开放数据**，受 Esri Master Agreement 约束；必须署名 **“Esri, Maxar, Earthstar Geographics, and the GIS User Community”**。本项目仅作带署名的演示底图，不单独再分发瓦片。引用说明：`https://support.esri.com/en-us/knowledge-base/what-is-the-correct-way-to-cite-an-arcgis-online-basema-000012040` |
| 山峰坐标 | OpenStreetMap（Overpass API，`natural=peak` 节点与命名 way） | 用于 10 个非站点命名峰及 4 个缺失站点坐标 | © OpenStreetMap contributors，ODbL；原始响应缓存在 `scripts/terrain/cache/osm_*.json` |
| 资料高程 / 站点坐标 | 山东省情网《泰安地区志》《泰山区志》《魅力泰山区》；百度百科；中国气象局；泰安市政府 | 见 `peaks_reference.json` 与下文的逐项来源 | 见各条 `referenceUrl` |
| 路线长度参照 | 泰安市政府《红门游览路》（全程 9.5 km，盘道 7000 余级）；央广网 2017（岱庙北门→玉皇顶约 8.9 km，7300 多台阶） | 用于验证弦长和 8.41 km 的合理性 | `https://tsgw.taian.gov.cn/art/2019/4/28/art_198322_5665476.html`；`http://www.cnr.cn/sd/gd/20170907/t20170907_523939463.shtml` |

所有瓦片于 **2026-12-18** 访问并缓存于 `scripts/terrain/cache/`；瓦片下载清单和字节数见 `cache/fetch_log.json`。

关键资料链接：

- 《泰安地区志·一、山地》：`https://shandong-chorography.org/database/b9/section/2/article/26/`（玉皇顶旧值 1545、尧观顶 1481、望府山 1468、丈人峰 1460、摩天岭 999、傲徕峰 997）
- 《魅力泰山区·泰山》：`https://shandong-chorography.org/database/c91/section/3/article/22/`（玉皇顶 1532.7 m）
- 中国气象局《大美中国 气象万千丨泰山气象站》：`https://www.cma.gov.cn/2011xwzx/2012spbd/202410/t20241001_6623985.html`（日观峰气象站 1534 m）
- 百度百科《傲来峰》：`https://baike.baidu.com/item/%E5%82%B2%E6%9D%A5%E5%B3%B0/2468463`（978 m）；《中天门》：`https://baike.baidu.com/item/%E4%B8%AD%E5%A4%A9%E9%97%A8/8882874`（847 m）

### 许可小结（给应用 credits）

> 高程：Terrain Tiles by Mapzen/Tilezen via AWS Open Data（https://registry.opendata.aws/terrain-tiles/），含 SRTM（NASA）等数据。
> 影像：Esri, Maxar, Earthstar Geographics, and the GIS User Community（World Imagery）。
> 山峰坐标：© OpenStreetMap contributors（ODbL）；资料高程来自公开方志/百科/气象局，逐条见 `data/terrain/peaks.json`。

## 2. 范围、瓦片与投影

### 2.1 bbox 与瓦片对齐

题目窗口是 **lat 36.14–36.34, lon 116.99–117.23**（约 21.6 × 22.2 km）。为了 **bbox 与 z=13 卫星瓦片严格对齐**、并保留 ≥1536 的原始像素宽度，把窗口外扩到 z=13 瓦片边界：

| | latMin | latMax | lonMin | lonMax |
|---|---:|---:|---:|---:|
| 题目给定 | 36.14 | 36.34 | 116.99 | 117.23 |
| 最终 bbox | 36.13787472 | 36.35052701 | 116.98242188 | 117.24609375 |
| 外扩量 | −0.00213°（≈236 m） | +0.01053°（≈1.17 km） | −0.00758°（≈681 m） | +0.01609°（≈1.45 km） |

最终 bbox 为 **36.13787472–36.35052701°N，116.98242188–117.24609375°E**，地面尺度 **东西 23.70 km × 南北 23.60 km**（在 36.244°N，1° 经 ≈ 89.89 km，1° 纬 ≈ 110.96 km）。几乎正方的 bbox 让 512×512 栅格像素为 **46.29 m（东西）× 46.09 m（南北）**，基本各向同性。

Web Mercator / XYZ 瓦片公式（脚本 `config.py` 内实现）：

```text
x = (lon + 180) / 360 * 2^z
y = (1 - asinh(tan(lat)) / pi) / 2 * 2^z
lon = x / 2^z * 360 - 180
lat = atan(sinh(pi * (1 - 2*y / 2^z)))
```

| 层 | 用途 | x 范围 | y 范围 | 瓦片数 | 拼接后 | 备注 |
|---|---|---|---:|---:|---:|---|
| z=12 | 高程（Terrarium PNG） | 3379–3381 | 1603–1606 | 3×4 = 12 | 768×1024 | 按 bbox 裁掉上 128 行 → 768×768，再重采样到 512×512 |
| z=13 | 卫星（Esri JPEG） | 6758–6763 | 3207–3212 | 6×6 = 36 | 1536×1536 | 不裁不缩，整幅即 bbox；1536 px 宽满足要求 |

- 行序：瓦片 y 增大 = 向南；拼图与高度图都是 **行 0 = 北**、**列 0 = 西**。
- z=12 原始像素约 **30.8 m**；z=13 卫星像素约 **15.4 m**。
- z=12 拼图 768×1024 覆盖 lat 36.10238–36.38591（4 行瓦片），我们只取 bbox 对应的第 128–896 行（768 行），所以高程与卫星同 bbox。
- 裁剪公式在 `config.py`：`ELEV_CROP_Y0 = round((lat_to_tile_y(bbox.latMax, 12) - 1603) * 256) = 128`。

### 2.2 投影、meridional 说明与重采样

**源瓦片是 Web Mercator（EPSG:3857），输出是 WGS84 经纬度等距圆柱（plate carrée）栅格**：列等经度、行等纬度，索引线性对应 bbox。没有用 UTM，也没有等面积投影。

- “meridional（子午线方向）”指图上的南北方向：在本区，1° 纬度 ≈ 110.96 km，而 1° 经度 ≈ 89.89 km（= 111.32·cos 36.244°）。**经线向两极收敛**，所以 lon/lat 不能等权当距离；所有距离用 haversine（`R = 6371.0088 km`），或至少乘 `cos(lat)`。512×512 的网格在 0.21°×0.26° 范围内可视为近似等面积（cos 变化约 0.27%，面积尺度差 <0.3%），但跨区距离仍应按 haversine。
- 重采样不是简单把 Mercator 行当线性纬度：对每个输出像元做 **3×3 子采样**（子采样点在像元内按 lon/lat 均匀），用 `y_merc = asinh(tan(lat))` 映射回 z=12 Mercator 行，再双线性插值，最后 9 点取均值（面积平均）。这同时完成两件事：把 30.8 m 源降到 46.3 m 栅格（低通，抑制混叠），以及 Web Mercator → 等纬度。
- 在这 0.213° 纬度窗口内，Mercator 比例尺只变化 **0.27%**；如果不做 unprojection、直接按线性纬度插值，行中心最大偏差 **0.26 个 z=12 像素（≈8 m）**。我们做了正确的 unprojection，故 meta 里的 `projection` 写明。
- 垂直基准：Terrarium 高程为 SRTM 正高（近似 EGM96 的大地水准面起算），按“海拔米”使用；不是 WGS84 椭球高。meta 中的 `verticalDatum` 已注明“SRTM/EGM96 近似”。
- 输出 bbox 不是等面积投影；公里尺度用 `extentKm` 字段（23.70 / 23.60 km）。

### 2.3 Terrarium 解码

```text
elevation_m = R * 256 + G + B / 256 - 32768       # 8-bit RGB, float64 中间计算
```

- 原始裁切后 768×768 的统计：**min 117.0 m，max 1525.0 m**（max 在 36.257148, 117.102757）；均值 346.46 m。
- 后处理：3×3 面积平均 → `np.rint` → `uint16 LE`。写出的 512×512 高度图：**min 118 m，max 1521 m，mean 346.4 m，median 242 m**；max 格点 (row 227, col 239) = 36.256038, 117.105761（日观峰附近）。
- 无 nodata 像元（全图有值），元数据 `noData: null`。

## 3. 输出文件清单

哈希为 SHA-256 前 16 位；每个 JSON 的 `generatedAt` 为 UTC 2026-12-18T06:03:46–06:03:49。重新构建会刷新时间戳（除高度图/影像内容不变外，哈希会随 JSON 时间戳变化）。

| 文件 | 字节 | sha256 前 16 位 | 内容 |
|---|---:|---|---|
| `data/terrain/heightmap.bin` | 524,288 | `f1ff560bf2db9a07` | 512×512 uint16 LE 高度栅格（行北→南，列西→东） |
| `data/terrain/heightmap.png` | 168,053 | `cc829720dbd33c37` | 同数据的 16-bit 灰度 PNG（校验用） |
| `data/terrain/meta.json` | 8,069 | `c307c183b3a054ec` | 完整元数据：bbox、采样公式、投影、来源、局限 |
| `data/terrain.json` | 8,195 | `6097660774474b22` | 前端入口：元数据 + 14 个峰的精简表 + summitCheck + routeSummary |
| `data/terrain/peaks.json` | 24,629 | `15e701a3c2f2d7cb` | 14 命名峰/高点（DEM/资料/差/可信度/来源）+ 20 个 DEM 局部极大值 + 玉皇顶核对 |
| `data/terrain/shaded-relief.png` | 1,002,802 | `b903919d3e8990b5` | 1024×1024 山影+分层设色+100 m 等高线（带图例，1024×1174） |
| `data/route-profile.json` | 22,559 | `1c31dc40d249f799` | 26 站 + 110 点剖面 + summary；`source.stops = data/stops.json` |
| `media/terrain/satellite.jpg` | 933,293 | `8986f4921b92661c` | 1536×1536 z=13 卫星拼图（JPEG q=90，4:4:4） |
| `media/terrain/route-profile.png` | 149,560 | `86d215366835cdc2` | 1600×960 路线高程剖面图（含 26 站表与资料高程对照） |
| `media/terrain/terrain-overview.png` | 3,098,715 | `ea4b4466ecf04cc4` | 1200×1386 卫星+路线+峰标注总览图 |

坐标系：WGS84（EPSG:4326）。高度单位：米。`heightmap.bin` 小端（x86/ARM 默认）读法：`np.fromfile(path, dtype="<u2").reshape(512, 512)`；JS 里用 `new Uint16Array(arrayBuffer)`（本机小端）。

## 4. terrain.json / meta.json 与高度图采样契约

`data/terrain.json` 是给前端的精简入口，**不内嵌 262,144 个高度的数组**（按 lead 指示避免重复大文件）；完整栅格在 `heightmap.bin`，规格在 `meta.json`。`terrain.json` 包含：

- `bbox`、`width`、`height`、`z`、`xRange`、`yRange`、`minElevation`、`maxElevation`、`meanElevation`、`pixelSizeMeters`、`extentKm`
- `heightmapFile` / `heightmapPng` / `metaFile` / `satellite` / `shadedRelief`
- `sampling`（= meta 的 `sample`：convention / nearest / bilinear / js）
- `projection`、`attribution`、`peaks`（14 条精简）、`highestDemPoint`、`summitCheck`、`routeSummary`、`routeProfileFile`

Heightmap 约定：**`heightmap[row * width + col]`，row 0 为北、col 0 为西，整数米，uint16 LE**。像元 (col,row) 中心：
`lon = lonMin + (col + 0.5) / width * (lonMax - lonMin)`；`lat = latMax - (row + 0.5) / height * (latMax - latMin)`。

最近邻：`u=(lon-lonMin)/(lonMax-lonMin); v=(latMax-lat)/(latMax-latMin); col=clamp(floor(u*w),0,w-1); row=clamp(floor(v*h),0,h-1)`。
双线性：`x=u*w-0.5; y=v*h-0.5`，clamp 到 `[0,w-1]` / `[0,h-1]`，取 x0,y0,x1,y1 加权。完整公式与 JS 见 `terrain.json.sampling`（即下面的函数）：

```js
function sampleTerrain(terrain, heightmap, lat, lon){
  const b=terrain.bbox, w=terrain.width, h=terrain.height;
  const u=(lon-b.lonMin)/(b.lonMax-b.lonMin), v=(b.latMax-lat)/(b.latMax-b.latMin);
  let x=Math.min(w-1,Math.max(0,u*w-0.5)), y=Math.min(h-1,Math.max(0,v*h-0.5));
  const x0=Math.floor(x), y0=Math.floor(y), x1=Math.min(x0+1,w-1), y1=Math.min(y0+1,h-1);
  const fx=x-x0, fy=y-y0;
  return Math.round((1-fx)*(1-fy)*heightmap[y0*w+x0]+fx*(1-fy)*heightmap[y0*w+x1]
       +(1-fx)*fy*heightmap[y1*w+x0]+fx*fy*heightmap[y1*w+x1]);
}
```

- `node scripts/terrain/check_js_sample.mjs` 实测：14 峰 + 26 站共 40 点，JS 取整值与 `peaks.json / route-profile.json` 的 `demElevation` 最大差 **0.5 m**（来自 1 位小数 vs Math.round），全图最高格点采样 1521 = `maxElevation`。
- 该 JS 返回整数（Math.round）；若前端要小数，用 `meta.sampling.bilinear` 的未取整版本。
- 例：玉皇顶 stops 坐标 (36.257028,117.103083) → `sampleTerrain(...) == 1517`（精确 1516.6）。所有 26 站、14 峰、110 剖面点的 DEM 值均由同一公式从 heightmap 得到（validate.py 逐点回算误差 ≤0.11 m）。

## 5. 峰顶与高点

### 5.1 方法

1. **命名峰/高点**由 `scripts/terrain/peaks_reference.json` 人工整理：坐标、资料高程、来源 URL、可信度依据。DEM 值 = 在坐标处对 512×512 heightmap 双线性采样（`demElevation`，1 位小数）；另记 **±4 px（约 ±185 m）邻域最高格点** `nearbyDemMax`（对山口类地点会包含上坡，仅作参考），并计算 `differenceM = demElevation − referenceElevation`。
2. **DEM 局部极大值**：5×5 邻域最大值（`h > 400 m`）→ 按高程降序、4 px 内去重取前 20；每个附 `isolationKm`（到最近更高格点的欧氏距离，作为 prominence 的粗略代理）、`localReliefM`（±10 px ≈ ±460 m 窗口内的高差）、最近命名峰（≤400 m 才认为匹配）。**这不是严格的地形 prominence**（未做鞍部搜索），只是“高点的孤立度/起伏度”。
3. **可信度**：`high` = 坐标有 OSM 节点/景区坐标支撑且高程有权威资料，DEM 偏差可用 SRTM 噪声解释；`medium` = 坐标有 OSM/公开资料但无权威高程或资料有冲突；`low` = 坐标或高程明显不确定。
4. 峰顶的 DEM 采样与 `data/terrain.json` 的 heightmap 完全一致；如果你修改 heightmap，重新跑 `build_peaks.py` 即可刷新。

### 5.2 14 个命名峰 / 高点

| 名称 (id) | 类型 | lat | lon | DEM m | 资料 m | Δ m | 4 px 邻域最高 | 可信度 |
|---|---|---|---|---:|---:|---:|---:|---|
| 玉皇顶 (yuhuangding) | 峰 | 36.25700 | 117.10327 | 1514.1 | 1532.7 | -18.6 | 1520 | high |
| 日观峰 (riguanfeng) | 峰 | 36.25624 | 117.10573 | 1514.6 | 1534 | -19.4 | 1521 | medium |
| 傲徕峰 (aolaifeng) | 峰 | 36.22276 | 117.08165 | 951.9 | 978 | -26.1 | 956 | high |
| 中天门 (zhongtianmen) | 山口/门 | 36.23878 | 117.10856 | 838.7 | 847 | -8.3 | 892 | high |
| 南天门 (nantianmen) | 山口/门 | 36.25547 | 117.09836 | 1426.4 | 1460 | -33.6 | 1484 | high |
| 大观峰 (daguanfeng) | 峰 | 36.25617 | 117.10349 | 1497.5 | — | — | 1521 | medium |
| 丈人峰 (zhangrenfeng) | 峰 | 36.25811 | 117.10142 | 1499.1 | 1460 | +39.1 | 1520 | low |
| 月观峰 (yueguanfeng) | 峰 | 36.25446 | 117.09673 | 1436.5 | — | — | 1439 | medium |
| 东尧观顶 (dongyaoguanding) | 峰 | 36.26396 | 117.10594 | 1455.9 | — | — | 1457 | medium |
| 西尧观顶 (xiyaoguanding) | 峰 | 36.26262 | 117.09750 | 1406.5 | — | — | 1430 | medium |
| 天烛峰 (tianzhufeng) | 峰 | 36.26215 | 117.11695 | 964.5 | — | — | 1131 | medium |
| 中溪山 (zhongxishan) | 峰 | 36.23925 | 117.11650 | 908.2 | — | — | 926 | medium |
| 摩天岭 (motianling) | 峰 | 36.30066 | 117.07068 | 969.3 | 999 | -29.7 | 977 | medium |
| 黄岘岭 (huangxianling) | 山脊 | 36.23850 | 117.10832 | 834.2 | 847 | -12.8 | 892 | medium |

说明与逐项来源（完整字段见 `peaks.json` 的 `peaks[]`）：

- **玉皇顶**：坐标用 OSM `natural=peak` 节点 (36.2570035, 117.1032653, `ele=1532.7`)。`data/stops.json` 的玉皇顶点 (36.257028, 117.103083) 与它相距 20 m，该点 DEM 1516.6 m。4 px 邻域最高 1520 m（36.257284, 117.102671，距 61.7 m）。
- **日观峰**：本表用 stops 定稿点 (36.25624, 117.10573，altitude 1534)；OSM `natural=peak` 节点在 36.2558816, 117.1054444（西南约 43 m，DEM 1519.6 m）。该点 4 px 邻域就是全图最高格点 1521 m。资料：气象站海拔 1534 m（中国气象局），部分旅游资料写 1545 m（与玉皇顶旧测值混用）。
- **傲徕峰**（OSM 写作“傲来峰”）：OSM 节点 (36.2227588, 117.0816531, `ele=978`)；百度百科 978 m；《泰安地区志》997 m（旧测）。DEM 951.9 m，偏低 26.1 m，符合尖峰被 30 m DEM 平滑。
- **中天门**：用 stops 定稿坐标 (36.238778, 117.108556)，与 OSM 中天门平台/牌坊 (36.2387–36.2407, 117.1083) 一致；OSM 黄岘岭节点 (36.2385033, 117.1083227, `ele=847`) 在其南约 30 m（DEM 834.2）。资料 847 m（景区/百科）与 stops 843 m（方志）并存；DEM 838.7 m，两者之间。
  **重要更正**：lead 种子坐标 `36.24294,117.10858` 在最终点以北 463 m，DEM 采样 873.8 m —— 已按 stops 定稿坐标更正；否则中天门会被放到 874 m 的坡上。
- **南天门**：stops/OSM way 中心 (36.255472, 117.098361)。资料冲突：景区/百科 **1460 m**，stops `altitude_m = 1416`（《泰安市情》方志）；DEM 1426.4 m，介于两者之间（更接近 1416）。`peaks.json` 的 `referenceElevation` 取 1460 并注明 1416。
- **大观峰**：OSM 节点；与唐摩崖 (36.256083, 117.103472, DEM 1494.3) 几乎重合；DEM 1497.5。
- **丈人峰**：OSM 节点其实是“丈人峰石刻”(36.2581064, 117.1014194)，不是峰顶；DEM 1499.1 m 反而高于方志 1460 m 约 39 m → **low**，坐标/高程至少一项有偏差；仅作参考，不宜作为峰顶打点。
- **月观峰 / 东尧观顶 / 西尧观顶 / 天烛峰 / 中溪山**：OSM `natural=peak` 节点，无独立资料高程；DEM 依次 1436.5 / 1455.9 / 1406.5 / 964.5 / 908.2 m，量级合理。《泰安地区志》“尧观顶 1481 m”未分东西，未强行套用。
- **摩天岭**：OSM 节点 + 《泰安地区志》999 m；DEM 969.3 m（−29.7 m）。不在红门路线上（主峰西北）。
- **黄岘岭**：OSM 节点 `ele=847`，中天门所在山脊；DEM 834.2 m；与中天门互相印证。

### 5.3 DEM 局部极大值 Top 10

| # | 高程 m | lat | lon | 孤立度 km | 局部起伏 m | 最近命名峰（距离） |
|---|---:|---|---|---:|---:|---|
| 1 | 1521 | 36.25604 | 117.10576 | 23.7 | 417 | riguanfeng (22.6 m) |
| 2 | 1520 | 36.25728 | 117.10267 | 0.31 | 303 | yuhuangding (61.7 m) |
| 3 | 1457 | 36.26393 | 117.10628 | 0.67 | 389 | dongyaoguanding (30.2 m) |
| 4 | 1451 | 36.26268 | 117.10113 | 0.37 | 270 | xiyaoguanding (325.6 m) |
| 5 | 1449 | 36.26351 | 117.10370 | 0.15 | 296 | dongyaoguanding (207 m) |
| 6 | 1439 | 36.25479 | 117.09701 | 0.23 | 330 | yueguanfeng (44.2 m) |
| 7 | 1340 | 36.25064 | 117.09701 | 0.18 | 385 | — |
| 8 | 1307 | 36.26144 | 117.09031 | 0.28 | 326 | — |
| 9 | 1301 | 36.26808 | 117.10216 | 0.18 | 344 | — |
| 10 | 1221 | 36.27016 | 117.08722 | 0.66 | 327 | — |

其余 10 个（11–20 名，1221.0 → 约 1100 m）见 `peaks.json → demLocalMaxima`。几点观察：

- 全图最高格点 1521 m 在 (36.256038, 117.105761)，距日观峰 stop 22.6 m，距玉皇顶 248.2 m；它是唯一“孤立度 23.7 km”的全局最高（bbox 内没有更高点）。第 2 名 1520 m 距玉皇顶 61.7 m（西北侧）。两者只差 1 m。
- 第 3、4、5、6 名对应东尧观顶（1457/1449）、西尧观顶附近（1451）、月观峰（1439）。第 7–12 名多为无名的 1300/1200 m 级山脊高点（可用作山脊参考）。
- **不要据此改“玉皇顶是最高峰”**：30 m SRTM 的噪声 + 面积平均会把 10–20 m 的峰顶差抹平/翻转。官方口径的泰山极顶高程是玉皇顶 1532.7 m（国家测绘局 2007 公布）；日观峰气象站 1534 m 是另一资料口径，两者仅差 1.3 m，本身就在 DEM 误差内。不要把 DEM 的 1521 m 当作新的“最高峰”依据。

### 5.4 玉皇顶高程核对（重点）

资料：**1532.7 m**（国家测绘局 2007-04-27 公布；《魅力泰山区》同；OSM node `ele=1532.7`）。极顶石旧刻 **1545 m** 是历史旧值，不是现行官方高程。

| 统计口径 | 高程 m | 与 1532.7 的差 |
|---|---:|---:|
| z=12 原始拼图最大像素（36.257148, 117.102757） | 1525.0 | −7.7 |
| z=12 原始双线性 @玉皇顶 stops 坐标(36.257028,117.103083) | 1522.5 | −10.2 |
| 512 高度图 4 px 邻域最高（36.257284, 117.102671，距 61.7 m） | 1520.0 | −12.7 |
| 512 高度图双线性 @stops 玉皇顶坐标 | 1516.6 | −16.1 |
| 512 高度图双线性 @OSM 玉皇顶节点 (36.2570035,117.1032653) | 1514.1 | −18.6 |
| 512 高度图全局最高格点（日观峰附近 36.256038,117.105761） | 1521.0 | −11.7 |

**结论：玉皇顶附近 DEM 高程 1514–1525 m，比官方 1532.7 m 低约 8–19 m（0.5–1.2%）。** 对 30 m SRTM + 46 m 面积平均后的栅格，这是预期的偏差量级，**不能据此认为官方高程有误**。原因（按贡献排序）：

1. **30 m SRTM 本身是面元平均**：一个 z=12 像素约 30.8×30.8 m（~950 m²），峰顶是窄脊/建筑+岩石，像素里混入周围下坡，最大值天然低于尖点。SRTM 的公开精度指标约为绝对垂直 ±16 m（90% 置信，平地；山地更差），此处偏差落在这个量级。
2. **我们又做了额外面积平均**：768×768 → 512×512（3×3 超采样），像元 ~46.3×46.1 m。单这一步就会把 1525 的原始最大降到 1521；把 1522.5 的原始双线性值降到 1516.6（约 −5.9 m）。
3. **双线性采样在峰顶格点之间再取平均**：峰顶坐标不一定正好落在最高格点（玉皇顶坐标离 1520 格点 62 m），所以 1514–1517 而不是 1520。
4. **DEM 噪声使峰顶排序翻转**：日观峰附近格点 1521 比玉皇顶邻域 1520 高 1 m。1 m 远小于 SRTM 误差，不能作数；官方口径玉皇顶 1532.7 m 与日观峰气象站 1534 m 也只差 1.3 m，两个峰在 30 m DEM 上本不可分。
5. 其他：SRTM 的绝对垂直基准（EGM96 近似）与我国 1985 国家高程基准的转换差通常 <1 m，不是主因；植被/建筑回波也可能影响。

**使用建议：**

- **展示海拔用资料值**：`peaks.json.peaks[].referenceElevation`（玉皇顶 1532.7）或 `stops.json.altitude_m`；同时可标 DEM 值，如「玉皇顶 1532.7 m（DEM 1516.6 m）」。
- **3D 地形/山影/剖面用 heightmap 原值**，不要逐峰硬调高度（会破坏相邻格点连续性与坡形）。
- 若必须让剖面/地形与标注同一量级：给整幅 DEM 加一个 **统一常数 +12~15 m**（玉皇顶附近 1514→1526~1529），并同步记录；**不要做非均匀拉伸**。中天门—南天门之间的相对高差（约 588 m）在 DEM 上约 1426−839=587 m，本身很准（资料 1460−847=613 或 1416−843=573），拉伸反而会破坏。
- 若需更高精度：换 ALOS AW3D30（30 m）、Copernicus GLO-30，或本地 LiDAR / 1:2000 测绘成果；仅提高 Terrarium z（z=13/14）不会提升 SRTM 源分辨率（仍 ~30 m）。用 12.5 m 级 DEM 可把峰顶误差降到 ~10 m 内；高精度峰顶仍应以测量标志为准。

### 5.5 资料高程冲突汇总

| 地点 | 资料值（来源） | 本数据采用 | 备注 |
|---|---|---|---|
| 玉皇顶 | **1532.7**（国家测绘局 2007；魅力泰山区）；1545（极顶石旧刻/多部旧方志） | 1532.7 | 旧值 1545 不再使用 |
| 日观峰 | **1534**（stops；中国气象局泰山气象站）；1545（常见旅游资料） | 1534 | 1545 疑与玉皇顶旧值混用 |
| 南天门 | **1460**（景区/百科）；1416（stops；《泰安市情》方志） | 1460（peaks）；stops 用 1416 | DEM 1426 更靠近 1416；应用内按 stops 值显示 |
| 中天门 | **847**（景区/百科）；843（stops；方志） | peaks 847；stops 843 | DEM 838.7；坐标已按 stops 更正 |
| 傲徕峰 | **978**（OSM/百度百科）；997（《泰安地区志》） | 978 | 旧测 997 可能为另一个点/旧基准 |
| 丈人峰 | **1460**（《泰安地区志》） | 1460 | DEM 1499 → OSM 点为石刻不是峰顶，low 可信度 |

## 6. 红门路线高程剖面

### 6.1 站点与坐标（已用 data/stops.json）

`build_route.py` 在 2026-12-18 06:03 UTC 运行时就已读到 `data/stops.json`（`source.stops = "data/stops.json"`），**26 个点的 id / name / lat / lon / altitude_m 全部来自 stops.json**，顺序按 `order` 1…26。stops.json 的 `route_km` 已由 stops-researcher 按本路线结果回填（validate.py 校验：26 个全部误差 <0.011 km）。

坐标来源（由 stops-researcher 整理）：多为《泰安市情》2016 年 2 期 /《泰安历史文化遗迹志》DMS 换算；日观峰、望人松、朝阳洞用 OSM/Mapcarta；**快活三里、十八盘、天街、五岳独尊 4 个点原缺坐标**，本脚本先补齐并被 stops.json 采纳：

- 快活三里：中天门↔云步桥之间线性内插 → 36.242278, 117.107625
- 十八盘：OSM `十八盘` way 中心 → 36.252321, 117.10085
- 天街：OSM `天街` way 中心 → 36.255405, 117.10049
- 五岳独尊：OSM `五岳独尊石(台阶7513)` 节点 → 36.256753, 117.103501

**相对 lead 最初种子坐标的订正（>30 m 的）**：岱庙 753 m、中天门 463 m、快活三里 415 m、朝阳洞 395 m、对松山 203 m、日观峰 179 m、十八盘 128 m、天街 113 m、升仙坊 86 m、五岳独尊 84 m、望人松 67 m、一天门 60 m、经石峪 49 m、唐摩崖 38 m。订正主要来自方志 DMS 坐标与 OSM（例如中天门：种子 36.24294 明显偏北，见 `5.2`）。旧种子仅作 `route_seed.json` 的 fallback 保留，不再用于当前输出。

### 6.2 计算方式

- **累计距离**：相邻站点 haversine（`R=6371.0088 km`）求和，得 `points[].distanceKm`；首站 0。**这是站点间直线弦长之和，不是盘道中心线**。
- **剖面**：取 0, 0.1, 0.2, … km 的 100 m 网格 ∪ 每个站点的累计距离（排序去重）→ 共 **110 点**；位置在对应站点弦上按距离线性插值（lat/lon 线性）；高程对 heightmap 双线性采样（1 位小数）。加密站点保证 summary 的 max 就是玉皇顶站点值（1516.6），不会被 100 m 网格漏掉。
- **summary**：`minElevation` / `maxElevation` 取 110 点极值；`ascentM` / `descentM` 为相邻剖面点高差的正/负部分求和（raw DEM，不做平滑）；另给 `ascentMThreshold2m` / `descentMThreshold2m`（忽略 |Δ|<2 m 的 DEM 噪声）作敏感性对照。
- **为何弦长 8.41 km vs 官方 9.5 km**：泰安市政府《红门游览路》说全程 9.5 km、盘道 7000 余级；央广网 2017 说“岱庙北门→玉皇顶约 8.9 km、7300 多台阶”。我们 26 站弦长 8.41 km，是折线切弯后的下限（短线不贴盘道；也不含庙内游览）。**展示时建议写“约 8.4 km（站点弦长；官方步道 9.5 km）”，不要把 8.41 当官方里程。**
- **上升/下降**：爬升 1410 m（阈值 2 m 时 1400 m），下降 52 m（阈值 51 m）。起点 157.3 → 终点 1514.6。主要下降来自 中天门→快活三里（−8.9）、天街附近小起伏、玉皇顶→日观峰（−2）、以及若干小回折。玉皇顶地方资料 1532.7 − 岱庙 154 ≈ 1379 m 的净升，与我们的 1410 m 爬升（含小幅回折）一致。
- 陡坡核对：100 m 网格里的最大爬升是 **73.1 m/100 m（约 36°）在 7.3 km 附近（十八盘）**，其次 49.3 m@7.2 km、41.2 m@7.12 km、38.6 m@6.9 km；与“十八盘最陡”的常识一致。

### 6.3 summary（data/route-profile.json）

| 指标 | 值 |
|---|---:|
| lengthKm | **8.41** |
| minElevation (DEM) | **156.6 m** @ 0.1 km |
| maxElevation (DEM) | **1516.6 m** @ 8.153 km（玉皇顶） |
| ascentM | **1410 m**（阈值 2 m：1400 m） |
| descentM | **52 m**（阈值 2 m：51 m） |
| startElevation / endElevation | 157.3 / 1514.6 m |
| stops / profile points | 26 / 110（100 m 网格 ∪ 站点） |
| profileStepM | 100 |

### 6.4 26 站数值表

| # | 站点 | 累计 km | DEM m | 资料 m | Δ m |
|---:|---|---:|---:|---:|---:|
| 1 | 岱庙 | 0.000 | 157.3 | 154 | +3.3 |
| 2 | 岱宗坊 | 0.621 | 171.1 | 164 | +7.1 |
| 3 | 关帝庙 | 1.598 | 228.0 | 229 | -1.0 |
| 4 | 一天门·孔子登临处 | 1.814 | 256.3 | 240 | +16.3 |
| 5 | 红门宫 | 1.827 | 258.5 | 243 | +15.5 |
| 6 | 万仙楼 | 2.217 | 289.7 | 295 | -5.3 |
| 7 | 斗母宫 | 3.067 | 385.2 | 380 | +5.2 |
| 8 | 经石峪 | 3.523 | 461.3 | 452 | +9.3 |
| 9 | 壶天阁 | 4.815 | 657.4 | 665 | -7.6 |
| 10 | 回马岭 | 4.979 | 719.0 | 669 | +50.0 |
| 11 | 中天门 | 5.367 | 838.7 | 843 | -4.3 |
| 12 | 快活三里 | 5.765 | 829.8 | 840 | -10.2 |
| 13 | 云步桥 | 6.163 | 925.1 | 892 | +33.1 |
| 14 | 五大夫松 | 6.208 | 937.6 | 914 | +23.6 |
| 15 | 望人松 | 6.279 | 974.9 | 920 | +54.9 |
| 16 | 朝阳洞 | 6.346 | 994.5 | 1000 | -5.5 |
| 17 | 对松山 | 6.761 | 1119.9 | 1120 | -0.1 |
| 18 | 十八盘 | 7.119 | 1228.0 | 1228 | 0.0 |
| 19 | 升仙坊 | 7.405 | 1395.5 | 1341 | +54.5 |
| 20 | 南天门 | 7.541 | 1426.4 | 1416 | +10.4 |
| 21 | 天街 | 7.732 | 1449.3 | 1450 | -0.7 |
| 22 | 碧霞祠 | 7.963 | 1477.0 | 1477 | 0.0 |
| 23 | 唐摩崖 | 8.030 | 1494.3 | 1490 | +4.3 |
| 24 | 五岳独尊 | 8.104 | 1510.7 | 1511 | -0.3 |
| 25 | 玉皇顶 | 8.153 | 1516.6 | 1532.7 | -16.1 |
| 26 | 日观峰·拱北石 | 8.406 | 1514.6 | 1534 | -19.4 |

- DEM vs 资料：26 站全部有 altitude_m；`demMinusAltitudeM` 均值 **+8.3 m**、中位数 **+1.65 m**、范围 **−19.4 ~ +54.9 m**、绝对值和 358 m。4 个 >25 m 的点：回马岭 +50.0、云步桥 +33.1、望人松 +54.9、升仙坊 +54.5。
- 这些偏差主要是 **DEM 像素是 30 m 面平均**、而站点坐标在盘道（切坡/台阶）上：SRTM 会把路堑上方/下方坡面混合进来，站点落在坡面高处时 `demElevation` 偏高；峰顶则偏低（玉皇顶 −16.1、日观峰 −19.4）。**DEM 不应用于校核站点海拔**；站点海拔用 `altitude_m`（资料值），剖面形状用 DEM。
- 个别点（回马岭、望人松、升仙坊）DEM 偏高 50 m 也可能与站点坐标和 DEM 最高格点的相对位置有关（±1 px≈46 m 就能带来数十米差），属正常不确定性。

## 7. 验证

1. **自动一致性检查**：`python scripts/terrain/validate.py` → **318 checks, 0 failures**。覆盖：
   - heightmap 字节数 / min / max / 最高点索引；PNG 与 bin 逐像元一致；north-south 方向（北 64 行均值 470.2 m > 南 64 行 147.7 m）；
   - bbox 与 C.BBOX 一致且覆盖题目窗口；瓦片 range / 瓦片数；512×512；采样字段存在；
   - 卫星 1536×1536 JPEG；shaded-relief 1024×1174；两张 chart 存在；
   - 14 峰全部在 bbox 内，`demElevation` 与 heightmap 双线性回算差 ≤0.11 m，`differenceM` 自洽；14 个 confidence/来源字段齐全；20 个局部极大值，第 1 名 == heightmap 最高格点；
   - 26 站 id 唯一、距离严格递增、逐段 haversine 复算误差 <0.003 km、全部在 bbox 内、`demElevation` 回算一致；110 个剖面点排序、相邻间距 ≤100.1 m（100 m 网格 ∪ 站点，实际最大 100 m）、高程回算一致；summary min/max/ascent/descent/length 复算一致；`terrain.json.routeSummary` 一致；
   - `data/stops.json` 存在时：26 个 id/顺序、lat/lon 最大差 <1e-4°、`route_km` 与本路线 `distanceKm` 差 <0.011 km。
2. **JS 采样公式**：`node scripts/terrain/check_js_sample.mjs` → “JS sample check: 40 points, worst |js - json| = 0.500 m, top cell sample = 1521”；即前端直接用 `terrain.json.sampling.js` + `heightmap.bin` 得到与 Python 相同的高度。
3. **原始数据与重采样对照**：z12 原始最大 1525.0 → 高度图 1521；原始双线性 @玉皇顶 1522.5 → 高度图 1516.6；原始平均 346.46 → 高度图 346.4。数量级与方向（平滑后峰值降低、均值基本不变）符合预期。
4. **视觉复核**：已逐张查看 `satellite.jpg`、`shaded-relief.png`、`terrain-overview.png`、`route-profile.png`：卫星拼图无缺块/错位（城区在南、山体在中北、黄前水库等在东北）；山影与等高线显示主峰区与十八盘陡坡；overview 的路线沿红门→中天门→南天门→玉皇顶山脊；剖面图 26 站位置与 DEM 曲线一致。
5. **独立长度核对**：官方 9.5 km（泰安市政府）/ 8.9 km（央广，岱庙北门→玉皇顶）；弦长 8.41 km 为其 ~89–94%，合理。

## 8. 局限与后续建议

- **DEM 精度**：SRTM 30 m → 46 m 面积平均；峰顶普遍偏低 10–30 m，谷底/坡面可能偏高；不能用于测量级高程。若只做展示/配图/概览剖面，够用。
- **bbox 略大于题目窗口**：为瓦片对齐外扩了 0.24–1.45 km。若前端必须严格 36.14–36.34 / 116.99–117.23，可在渲染时按 `bbox` 裁剪，**不要**改 `terrain.json.bbox`（会破坏与卫星/高度图的一致性）。
- **距离是弦长**：8.41 km 是站点弦长和。若需“真实步道里程”，可用 OSM `红门-中天门` steps 几何（已缓存 `cache/osm_trails.json`，27 条 way）拼出盘道中心线再算；本轮未纳入主输出以遵守“按参考坐标序列”的要求。
- **卫星**：Esri World Imagery 非开放许可（仅署名演示）；不同瓦片季节/光照可能有差异（拼图中可见色差，但无明显错位）。不要再单独分发瓦片。若上线公开产品，需改用可再分发影像（如 Sentinel-2、Landsat、或自购影像）。
- **坐标**：峰顶坐标多来自 OSM 节点（±几十米）；`丈人峰` 的坐标是石刻点（low）；`日观峰` 有 OSM 节点/站点两种取点（相差 43 m）。用 `confidence` 标注。
- **资料高程冲突**：见 `5.5`。应用内以 `stops.json.altitude_m` 为展示值，`peaks.json.referenceElevation` 为峰顶资料值并注明出处。
- **路线站点**：4 个补齐点是内插/OSM 中心，存在 ±100 m 量级误差；`朝阳洞` 等 OSM 与方志坐标差异需知悉。stops.json 更新后重跑 `build_route.py` 即可。
- **可以再做**：用 ALOS/Copernicus 12–30 m DEM 复核峰顶；用 1:2000 地形图/LiDAR；用 OSM 盘道几何做“真实路线剖面”作为 `route-profile` 的补充；把 `heightmap` 上采样为 1024×1024（视觉更细但无新信息）；z=14 卫星（若需要更清晰底图，需重新取瓦片并确认 Esri 许可）。

## 9. 复跑与依赖

环境：Windows 11，Python 3.12.10，Pillow 12.2.0，numpy 2.5.5，Node v24.15.0（仅 JS 检查用）。脚本全部只依赖 stdlib + Pillow + numpy（无需 scipy/matplotlib）。

```powershell
cd D:\project\opensource\shuyou-taishan
python scripts/terrain/build_all.py                # 全流程：取瓦片（缓存）→ terrain → peaks → route → charts → validate
python scripts/terrain/build_all.py --skip-fetch   # 离线重建
python scripts/terrain/build_all.py --refresh-stops # 只按 data/stops.json 重建路线/图/校验
node scripts/terrain/check_js_sample.mjs           # JS 采样公式复核
```

- 瓦片缓存：`scripts/terrain/cache/elev/12/{x}_{y}.png`（12 个）、`cache/sat/13/{x}_{y}.jpg`（36 个）、`cache/fetch_log.json`、`cache/osm_*.json`（Overpass 原始响应）。
- 生成时间：meta/terrain 06:03:46 UTC；peaks 06:03:49；route 06:03:49 UTC（2026-12-18）。
- 如果 `data/stops.json` 被更新（例如 route_km 或坐标再改），跑 `--refresh-stops` 即可；若你改 `route_seed.json` 也可用 `build_route.py --source seed` 强制 fallback。
- 细节说明见 `scripts/terrain/README.md`。

## 10. 给应用的引用文本（可直接放 About / credits）

> 地形高程：Terrain Tiles by Mapzen/Tilezen via AWS Open Data（https://registry.opendata.aws/terrain-tiles/），含 SRTM（NASA）等来源。
> 卫星影像：Esri, Maxar, Earthstar Geographics, and the GIS User Community（Esri World Imagery；仅作带署名示意）。
> 山峰坐标：© OpenStreetMap contributors（ODbL）。高程/文献资料：山东省情网《泰安地区志》《魅力泰山区》，中国气象局，泰安市政府，百度百科。
> 数据加工：`scripts/terrain/`（512×512 DEM，约 46 m；路线 26 站弦长 8.41 km；DEM 海拔较资料值低 8–19 m，详见 research/terrain.md）。
