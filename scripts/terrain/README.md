# scripts/terrain — 泰山真实地形数据流水线

从公开高程/卫星瓦片生成「数游泰山」用的 DEM 栅格、卫星底图、峰顶表与红门路线高程剖面。

## 一键复跑

环境：Windows，Python 3.12+，已安装 Pillow 与 numpy（当前机器系统 Python 自带）。联网仅首次拉瓦片时需要。

```powershell
cd D:\project\opensource\shuyou-taishan
python scripts/terrain/build_all.py
```

- 第一次会下载 12 张 z=12 高程瓦片 + 36 张 z=13 卫星瓦片到 `scripts/terrain/cache/`（之后自动命中缓存）。
- 只要 `data/stops.json` 出现，更新路线数据：

```powershell
python scripts/terrain/build_route.py
python scripts/terrain/make_charts.py
python scripts/terrain/validate.py
# 或：python scripts/terrain/build_all.py --refresh-stops
```

- 只重建、不联网：`python scripts/terrain/build_all.py --skip-fetch`
- 强制重下瓦片：`python scripts/terrain/fetch_tiles.py --force`
- JS 采样公式校验：`node scripts/terrain/check_js_sample.mjs`

## 文件

| 脚本/文件 | 作用 |
| --- | --- |
| `config.py` | bbox、瓦片范围（由 bbox 计算）、路径、haversine、坐标↔索引公式 |
| `fetch_tiles.py` | 下载/校验/缓存 Terrarium 与 Esri 瓦片，写 `cache/fetch_log.json` |
| `build_terrain.py` | 解码 RGB→高程、裁切、面积平均重采样 512×512、写 heightmap/meta/terrain.json/satellite.jpg/shaded-relief.png |
| `build_peaks.py` | 读 `peaks_reference.json` + 双线性 DEM 采样 + 5×5 局部极大值检测 → `data/terrain/peaks.json` |
| `build_route.py` | stops（`data/stops.json` 优先，否则 `route_seed.json`）→ `data/route-profile.json` |
| `make_charts.py` | `media/terrain/route-profile.png`、`media/terrain/terrain-overview.png` |
| `validate.py` | 318 项一致性检查（高程、bbox、图片尺寸、峰值/路线与 heightmap 对齐、summary 复算） |
| `check_js_sample.mjs` | 用 Node 实测 `terrain.json.sampling.js` 与 Python 双线性采样一致（40 点，最大差 0.5 m） |
| `peaks_reference.json` | 人工整理的 14 个命名峰/高点：坐标、资料高程、来源 URL、可信度依据 |
| `route_seed.json` | 26 站预发布坐标表（stops-researcher 定稿表 + 4 个缺失点用 OSM/内插补齐） |
| `build_all.py` | 串起全流程 |
| `cache/` | 瓦片缓存、`fetch_log.json`、OSM Overpass 原始响应（`osm_*.json`） |

## 关键约定（高度图）

- `data/terrain/heightmap.bin`：512×512，**little-endian uint16**，单位 m，**行优先**，**行 0 = 最北**，**列 0 = 最西**。
  `index = row * width + col`。
- bbox：`{latMin: 36.13787472, latMax: 36.35052701, lonMin: 116.98242188, lonMax: 117.24609375}`（z=13 瓦片对齐，6×6 瓦片，完整覆盖题目给的 36.14–36.34 / 116.99–117.23）。
- 像素中心：`lon = lonMin + (col+0.5)/512*(lonMax-lonMin)`；`lat = latMax - (row+0.5)/512*(latMax-latMin)`。
- 双线性采样与 JS 片段见 `data/terrain/meta.json → sample` / `data/terrain.json → sampling`。
- 底图 `media/terrain/satellite.jpg`：1536×1536（z=13，6×6），与高程同一 bbox，JPEG q=90 4:4:4。
- 设计/算式/局限/验证见 [research/terrain.md](../../research/terrain.md)。

## 路线数据的来源优先级

1. 若 `data/stops.json` 存在：按 `order` 升序（缺省按 id），坐标取 stops 的 `lat/lon/name/altitude_m`。
2. 否则：用 `route_seed.json`（stops-researcher 2026-12-18 的预发布定稿表；其中 快活三里/十八盘/天街/五岳独尊 4 个未给坐标，分别用线性内插与 OSM 节点/way 中心补齐；文件内 `coordinateSource` 逐点注明）。
3. `route-profile.json` 的 `source.stops` 会明确写出实际用了哪个来源。`data/stops.json` 落盘后跑 `--refresh-stops` 即可切换。
