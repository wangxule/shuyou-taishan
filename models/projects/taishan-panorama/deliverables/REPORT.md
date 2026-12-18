# 泰山 · 全景数字沙盘 (Taishan Panorama Diorama)

Deliverable files: `taishan-panorama.blend` (Blender scene) and `taishan-panorama.glb` (self-contained glTF binary).

## Modeling plan

以 data/terrain.json 的 512×512 DEM 与同 bbox 的 1536×1536 卫星影像，在 28.0 × 27.88 场景单位（1 u = 846.4 m 地面）的底板上重建泰山主峰区 300×300 顶点地形（178,802 tris），配深色石质双层台座、切面裙边、细金镶边与沿 26 个站点 DEM 高度铺设的红门御道金线，并导出 26 个 hotspots 与 6 个相机预设。DEM 先做 σ=0.65 像元（≈30 m）轻高斯平滑再采样到 300×300 网格（实际 y 0.157–9.890）。地形几何、UV 与路线由实测数据推导；台座、线宽、金边与灯光为设计估计。注意：本计划 dimensions_m / position_m 字段单位为场景单位 u（+Z up，Blender 坐标；导出 glTF 后 Y-up，北=-Z），不是米。

## Scale

- Status: **known**
- Basis: data/terrain.json: bbox lat 36.13787472–36.35052701, lon 116.98242188–117.24609375 → 23.700 × 23.597 km；映射到 28.0 × 27.878 u（1 u = 846.43 m 地面）。DEM 118–1521 m → y = 0.15 + (elev−118)×9.8/1403（平滑后网格 0.157–9.890 u），垂直夸张 5.91×。
- Unit: scene unit (1 u = 846.43 m ground; vertical 1 u = 143.1 m)

## Evidence (11)

| ID | Source | Observation | Confidence |
| --- | --- | --- | --- |
| E01 | image-01 | satellite.jpg 1536×1536：上=北、右=东。中部偏北为泰山主山体（最高山脊带），南部及东南为泰安城区棋盘格街区，东北角与西南可见水库；与 data/terrain.json bbox 方向一致，可直接作地形 UV。 | measured |
| E02 | image-02 | 泰山景区全景导览图：红门御道自南部岱庙→岱宗坊→红门宫→中天门→十八盘→南天门→天街→玉皇顶→日观峰，自南向北再偏西北上山；玉皇顶在图中部偏北，城区在南侧。 | measured |
| E03 | image-02-detail-03 | 导览图下半部可读：岱庙、岱宗坊、红门、中天门、十八盘、南天门、玉皇顶标注与相对山势；红门在山麓、中天门在中部、十八盘在天街之下。 | measured |
| E04 | image-03 | 玉皇顶/唐摩崖实景：山顶为灰黄色岩壁与题刻的陡峭岩脊，周边松林覆盖；山顶不是平坦广场，DEM 的陡岩与高差表现合理。 | measured |
| E05 | image-04 | 十八盘实景：两侧山脊夹一条狭窄陡阶峡谷，说明该段需高垂直夸张才读得出盘道险势。 | measured |
| E06 | image-05 | 红门宫实景：红色门楼与石阶位于山麓，背面即开始上坡；山麓段海拔 < 300 m。 | measured |
| E07 | data/terrain.json | 512×512 uint16 LE，row 0 北→南、col 0 西→东；min 118 m、max 1521 m、mean 346.4 m；46.29×46.09 m/px；extent 23.700×23.597 km；bbox 同 scale.basis。heightmap.bin 524,288 B。 | measured |
| E08 | data/terrain.json | highestDemPoint 1521 m @ lat 36.256038, lon 117.105761（row 227, col 239，近日观峰）；玉皇顶 DEM 采样 1514.1 m vs 官方 1532.7 m（−18.6 m）；日观峰 1514.6 m；中天门 838.7 m；南天门 1426.4 m。 | measured |
| E09 | data/terrain.json | satellite.jpg 与 DEM 共用同一 bbox，1536×1536、15.43 m/px；来源 Esri World Imagery。 | measured |
| E10 | data/route-profile.json | 26 个 stops（order 1–26，含 id/name/lat/lon）；沿站直线链 8.41 km；DEM 157.3→1516.6 m；最高在玉皇顶；profile 110 点。26 个 id 与 data/stops.json 定稿一致（stops-researcher 确认）。 | measured |
| E11 | data/terrain/meta.json | 采样约定：u=(lon−lonMin)/(lonMax−lonMin), v=(latMax−lat)/(latMax−latMin)，双线性取高程；equirectangular（非等积）网格；SRTM/Terrarium z=12。 | measured |

## Parts (11)

| ID | Name | Dimensions (m) | Position (m) | Confidence | Evidence |
| --- | --- | --- | --- | --- | --- |
| terrain-mesh | DEM 地形网格 Terrain_DEM（300×300 顶点 / 178,802 tris） | 28 × 27.8819 × 9.78 | 0, 0, 5.02 | measured | E07, E09, E11 |
| terrain-skirt | 地形切面裙边 Terrain_Skirt（岩层纹理） | 28 × 27.878 × 4.9 | 0, 0, 2 | estimated | E07, E02 |
| plinth-upper | 上层石质台座 Plinth_Upper（暖炭色） | 29.9 × 29.78 × 0.68 | 0, 0, -0.36 | estimated | E02 |
| plinth-lower | 下层石质台座 Plinth_Lower（玄色宽边） | 31.1 × 30.98 × 0.72 | 0, 0, -1.06 | estimated | E02 |
| gold-trim | 细金镶边 Gold_Trim（顶面细线 + 腰线） | 29.4 × 29.3 × 0.05 | 0, 0, 0 | estimated | E02 |
| route-line | 红门御道金线 Route_Taishan（沿 26 站 Catmull-Rom 样条 + DEM 高程，管径 0.08 u） | 2.8 × 8.2 × 9.8 | -0.3, 2.4, 4.9 | estimated | E02, E10 |
| route-beads | 站点金珠 Route_Nodes（9 个主 hotspot） | — | — | estimated | E02, E10 |
| hotspot-anchors | 26 个 hotspots 锚点（glTF Y-up，北=-Z） | — | — | estimated | E07, E10 |
| camera-presets | 6 个相机预设（overview / summit / nantianmen / zhongtianmen / hongmen / daimiao） | — | — | estimated | E01, E02 |
| lighting-world | EEVEE 预览：equirect 暮色天空 World（1024×512）+ Key/Fill/Rim 三 Sun + 6 台相机（不导出） | — | — | estimated | E03, E04 |
| surface-material | 地形材质 Terrain_Satellite：Image Texture → Principled Base Color（1536² 卫星内嵌 GLB） | — | — | measured | E01, E09 |

## Assumptions

- DEM 为 SRTM/Mapzen z=12 约 46 m 像元；最高点 1521 m 比玉皇顶官方 1532.7 m 低 18.6 m，不虚构抬升到官方值。
- 垂直夸张 5.91×（z = 0.15 + (elev−118)×9.8/1403；DEM σ=0.65 px 平滑后网格最高 9.890 u，顶 9.890 u）；水平 1 u = 846.43 m。
- 红门御道金线沿 26 stops 经纬度 Catmull-Rom 样条连接并在采样点取 DEM 网格高度；不是实测步道中心线（直线链 8.41 km，实际步道约 8.5–9.5 km）。
- 台座、金边、金珠、灯光与相机位置为设计估计；相机预设在 glTF Y-up 坐标（X 东、Y 上、Z 南，北=-Z）。
- satellite 与 DEM 的 bbox 对齐依据 data/terrain.json 的声明；未再做配准。
- hotspot 锚点 = 三角网格插值地表高度 + 0.42 u；6 个主要站点（daimiao, daizongfang, hongmengong, zhongtianmen, shibapan, nantianmen, bixiaci, yuhuangding, riguanfeng）与 UI 热点一致。
- DEM 在采样前做 σ=0.65 像元的轻高斯平滑（约 30 m）以抑制 SRTM 单像元毛刺，未改变 bbox 与高程标定。
- EEVEE 预览使用 1024×512 equirect 自定义暮色天空（sky_taishan_dawn.png）与 3 盏 Sun，均不导出 GLB；GLB 只含网格与材质。

---
Confidence legend: **measured** — directly observed or fixed by a known dimension; **estimated** — inferred from proportions or perspective; **guessed** — not visible in the references.

## Scene statistics

- Objects: 26
- Mesh objects: 17
- Vertices: 94266
- Triangles: 184882
- Materials: 7
- Collections: 5

## Reference inputs

5 source file(s) were indexed. The reference images and video frames remain in the project's references/ directory; they are not embedded in the GLB.

## Limits

This is an AI-assisted reconstruction from the supplied references. Areas never shown in the references are guesses, and the GLB does not contain reference photography. Check `plan.json` for measured, estimated, and guessed items before relying on dimensions.
