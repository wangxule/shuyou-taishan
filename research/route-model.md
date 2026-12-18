# 红门御道 · 二十六站 — 三维长卷沙盘

> 模型 id：`hongmen-route` ｜ 交付：`public/models/hongmen-route.glb` ｜ 布局：`public/models/route-layout.json` ｜ 预览：`public/models/route-review.jpg`

## 交付物

| 文件 | 说明 |
| --- | --- |
| `public/models/hongmen-route.glb` | 6.16 MB / 181,449 三角面 / 33 mesh 节点 / 33 材质；无贴图，顶点色仅山体（COLOR_0） |
| `public/models/route-layout.json` | 26 站 anchor（高过模型顶 0.5）＋ camera（3/4 视角，距 7.0）＋ overviewCamera（距 66.8）＋ world bbox / routeLine |
| `public/models/route-review.jpg` | 1600×900 EEVEE 总览图（app 同款 34° 垂直 FOV 相机） |
| `data/model-route.json` | GLB 校验统计与来源（本文件由 `scripts/verify_glb.py` 统计写出） |
| `models/projects/hongmen-route/` | 完整 dsh-blender-anything 工程：`plan.json`、`build.py`、`scene.blend`、`deliverables/`、`renders/`、`reviews/`、`references/` |
| `models/projects/hongmen-route/renders/cam-check/contact-sheet.jpg` | 26 站相机逐个渲染验证（720×405，EEVEE） |
| `models/projects/hongmen-route/reviews/compare-01.jpg` | 参考图 vs 渲染对比（官方导览图 + 岱庙/南天门/碧霞祠/唐摩崖/望人松） |

## 数据与参考

- `data/stops.json`：26 站 id / order / name / chapter / altitude_m / lat / lon；与 `data/route-profile.json` 的 points 完全对齐（总程 8.41 km，上升约 1403 m）。
- `data/terrain/heightmap.bin` + `data/terrain.json`：512×512 SRTM（AWS Terrain Tiles）真实 DEM，46 m 栅格；用于山体大尺度形态与残差。`media/terrain/satellite.jpg` 与 `data/terrain/shaded-relief.png` 用于判读山脊/沟谷。
- 参考图 19 张（ingest：官方导览图、卫星、山影 + 16 张景点实拍）与 4 张高清局部 crop；详见 `references/reference.json` 与 `references/EVIDENCE.md`。图片来源见 `data/media.json`（media-collector 采集）。
- 官方导览图（image-14）确认 26 站先后顺序与整体南北爬升；`plan.json` 有 22 条 evidence、32 个 part、4 条 assumption。

## 坐标映射与尺度

- 平面：`x = (lon - 117.115) × 400`，`z = -(lat - 36.224) × 460`（three.js：+x 东、+z 南、−z 北）。经度按 cos(36.2°) 与纬度合算：1 世界单位 ≈ 224 m（东西）/ 241 m（南北）。
- 高程：`y = 0.80 + (altitude_m - 150) × 0.012` → 岱庙 154 m = 0.85；玉皇顶 1532.7 m = 17.39；1 单位 ≈ 83 m。垂直相对水平夸张约 **2.8×**（题名「龙脊」的戏剧性来源）。
- 站点锚点：真实 lat/lon 仿射映射后做 **局部松弛**（仅对重叠/紧邻的站簇，如一天门↔红门宫、唐摩崖—五岳独尊—玉皇顶—日观峰），中心最小间距约 1.8–2.3 单位，避免模型互压；整体方位与从南到北的次序保持地理关系。
- 海拔：`data/stops.json` altitude_m；缺省站（十八盘/天街/五岳独尊/日观峰等）沿用 route-profile 的 DEM 海拔。
- 建筑模型：程序化低模，相对地形按「沙盘模型」艺术放大（约 1 单位 ≈ 15–25 m 建筑尺度）；**不是**实测建筑比例。
- 盘道：Catmull-Rom 通过 26 站 gate 点与 20 个折返点（经石峪→壶天阁、回马岭→中天门、十八盘三折），全长 **70.92** 单位（≈ 直线 35.4 单位的 2 倍），含桥面跨度（云步桥）。

## 山体生成（龙脊）

1. DEM 双线性采样 → `h_dem = 0.8 + (elev-150)×0.012`，并以 `exp(-(d/4)²)` 把 DEM 拉向路径海拔（d = 到盘道最近距离）。
2. **沿路山脊**：`fall = 0.10 + 0.58·dw^1.30 + 0.40·max(dw−2,0)^1.5`，`dw = d·(0.78 + 0.50·fbm)`（domain warp 打散规则坡面）；`h = ypath − fall`。
3. DEM 残差 0.42×、ridged fbm（2.4 尺度）+ 细噪声、0.22 深度沟槽，共同形成崖壁/沟谷/侧脊；`d>5.2` 后向真实 DEM 混合回场。
4. 路径走廊 1.05 单位内压到 `ypath−0.17`，保证台阶贴地；云步桥处额外切出 1.22 深峡谷，上架石拱桥与瀑布。
5. 网格 **150×236**（约 7.0 万三角面）＋四边切面 skirt、金线收边；顶点色按海拔/坡度/噪声混合（深青墨绿→苔绿→岩褐→峰顶浅石）＋ 林地斑驳；高程上限 17.2。

## 26 站模型（程序化，全部可辨识）

- 建筑语汇：朱红宫墙（`brick_red`/`vermilion`）、青绿琉璃顶（`roof_teal`）、鎏金顶（`roof_gold`）/金线（`gold`）、暖灰石基/石阶、墨青底座；匾额与石刻用 Blender FONT（STXINGKA 行楷 / STLITI 隶书 / simkai 楷 / STSONG 宋，`resolution_u=1–2`）转 mesh 贴面。
- 26 站各 0.8–2.15 单位高（不含台基）：
  1 岱庙：红墙围合、南门楼、天贶殿重檐金顶、东西配殿、铜香炉、石牌、古柏；2 岱宗坊：四柱三间石坊；3 关帝庙：院落＋门殿＋香炉；4 一天门·孔子登临处：双石坊＋石碑；5 红门宫：朱红拱门＋门楼＋正殿；6 万仙楼：石基拱门＋两层重檐；7 斗母宫：院落＋正殿＋铜鼎；8 经石峪：斜刻经巨石（金色《金刚经》三行）＋溪＋小亭；9 壶天阁：圆拱石门＋两层阁；10 回马岭：石坊＋旗；11 中天门：三间石坊＋索道站＋缆车塔/缆车/缆索＋亭；12 快活三里：平缓山道＋亭＋茶棚＋碑；13 云步桥：石拱桥＋桥亭＋瀑布（峡谷）＋碑；14 五大夫松：五松＋红字刻石＋松亭；15 望人松：倾干探枝古松（球片云松冠）＋石栏＋题名石；16 朝阳洞：崖洞＋小阁＋题刻；17 对松山：两崖＋8 松＋亭＋题石；18 十八盘：题刻巨石＋“天梯”碑＋崖＋松；19 升仙坊：跨阶石坊＋石狮＋石栏；20 南天门：石城台拱门＋重檐城楼＋红墙＋匾；21 天街：两侧 7 间街屋＋灯笼＋店幡；22 碧霞祠：门殿＋红墙＋重檐金顶正殿＋配殿＋香炉＋灯笼；23 唐摩崖：暖色崖壁鎏金《纪泰山铭》＋石栏＋唐摩崖碑；24 五岳独尊：刻字巨石（竖排红字）＋石座＋石栏；25 玉皇顶：玉皇庙＋重檐金顶＋极顶石＋1532.7 m 碑＋石栏；26 日观峰·拱北石：探海斜石＋观日亭＋石栏＋题石。

## 盘道与景观细节

- **787 级石阶**（`DS=0.088`，宽 0.52，逐级盒体沿切线旋转），两侧石缘 + 石栏（停止点与桥段留空）+ 金顶望柱；11 面幡旗；
- 云步桥：桥面/拱肋/栏板/灯笼 + 桥旁石台 + 瀑布（9 段水带 + 3 段跌水 + 水潭）；
- 松林 **330 株**（云片松 + 塔松，3 色调），**96 块**散石，5 簇低多边形云气；
- 墨青漆金底座（24.2×39.7×1.55）＋金框边线＋南北卷轴（金轴头）＋南立面金书标题「红门御道 · 二十六站」与朱印「泰山」。

## 相机与 layout

- 相机与 app 一致：透视 fov **34°（垂直）**，aspect 16:9；y-up（three.js/glTF 坐标）。
- 26 站 `camera.position`：从站点主建筑中心（target）向东南方（az 36°，仰角 22–38°，距离 **7.0**）生成；逐站检查 ① 视线对地形高度不被挡（30 段采样）② 相机高于地形 ③ 不与其它站模型相交 ④ 模型包围盒投影在画面内。全部通过；对 快活三里 / 天街 / 碧霞祠 / 五岳独尊 等因台地拥挤改用了 27–38° 仰角。
- `overviewCamera`：position `[43.89, 26.86, 41.23]`，target `[-1.3, 4.0, -2.4]`，距 66.8，az 46°，el 20°；按实际场景 29,277 采样点做 16:9 取景拟合（|nx|≤0.94，|ny|≤0.90）。
- 26 站相机逐一渲染验证：`models/projects/hongmen-route/renders/cam-check/*.png` + `contact-sheet.jpg`（720×405 EEVEE，直接使用 `route-layout.json` 中相机值）。
- 建议 app 调整：当前 `RouteScene` 的 `FogExp2(0x091215, 0.012)` 在总览距离 ~67 时会产生约 35–45% 雾化；建议总览时降到 ≤0.006（或按距离线性淡出）。`OrbitControls.minDistance = worldRadius*0.22 ≈ 5.79`，本站相机距离 7.0 安全；`maxDistance ≈ 73.8`，总览 66.8 亦在范围内。

## 验证与统计

| 项 | 值 |
| --- | --- |
| 三角面 | 181,449（山体 70,030；其余 111,419） |
| GLB 顶点（accessor） | 192,277（扁平化法线/材质拆分后） |
| 节点 / mesh / 材质 | 33 / 33 / 33 |
| 贴图 | 0（全程序化材质 + 山体顶点色 COLOR_0） |
| GLB 大小 | 6,157,964 B（6.16 MB） |
| 台阶 | 787 |
| 松树 | 330 |
| 散石 / 云簇 | 96 / 5 |
| 盘道长度 | 70.92 单位 |
| 参考图 / 证据 / plan parts | 19 / 22 / 32 |
| 构建轮次 | 4（2 次插件 build 记录 + 2 次 EEVEE 调整重建） |

- GLB 校验脚本：`scripts/verify_glb.py`（解析 GLB header/JSON/BIN：tris、bbox、attributes、材质 alpha/doubleSided、无 cameras/lights）。
- 对比：`reviews/compare-01.jpg`（官方导览图 vs 总览 + 5 站照片对比）。
- 图：`public/models/route-review.jpg`（总览 1600×900）、`renders/eevee-03/{front,iso}.png`（1100 正交 QA）、`renders/cam-check/contact-sheet.jpg`。

## 复现

```powershell
cd models/projects/hongmen-route
python scripts\route_design.py             # 生成路径/高度场预览
python scripts\cameras.py                  # 26 站相机 + 遮挡检查
python scripts\write_layout.py             # 写 public/models/route-layout.json
& 'D:\tool\Blender 5.2\blender.exe' -b --factory-startup -P 'D:\project\opensource\dsh-blender-anything\scripts\ba_blender.py' -- build --script build.py --scene scene.blend --project-dir .
& 'D:\tool\Blender 5.2\blender.exe' -b scene.blend -P scripts\render_cameras.py -- all   # hero + 26 站
python scripts\verify_glb.py               # 校验 + 复制 GLB/review + 写 data/model-route.json
```

## 局限与未完成项

- 全程序化低模 + 少量 FONT 文字，**不是实测复刻**；建筑几何/纹样/彩画做了抽象（斗拱、瓦垄、脊兽省略；屋顶为简化歇山/庑殿体块）。
- 几何未与参考图做像素级对齐；`review compare` 仅作形态/配色参考（同机位 3D 复现不是目标）。
- 站点锚点做了局部松弛（最小间距 1.8），与严格 lat/lon 线性映射有每站 0–1.2 单位位移；路线整体走向不变。
- 山顶簇（南天门—天街—碧霞祠—唐摩崖—五岳独尊—玉皇顶—日观峰）在 7 单位距离下互相入镜较多（如碧霞祠视角右前方为唐摩崖崖壁）；主建筑均在画面中央，但「干净单体」构图有限。
- GLB 6.16 MB，低于 15–40 MB 的建议区间（无贴图、程序化几何，属于更轻量的良性结果）；三角面 181k 在 10–30 万区间内。
- 本次会话中运行中的插件实例未识别 `engine:'eevee'` 参数（返回 Workbench），EEVEE 预览改用插件自带 `ba_blender.py --engine eevee` 直接渲染；`reviews/`、`renders/` 的 EEVEE 图即由此产出。
- 云气为半透明 DITHERED/BLEND 材质；three.js 将按 alphaMode BLEND 处理（GLB 中 6 个 BLEND 材质，其余 OPAQUE）。
- 天空/灯光只存在于 scene.blend（不入 GLB，应用使用自身灯光）。

## 来源与署名

- 高程：Terrain Tiles by Mapzen/Tilezen via AWS Open Data（SRTM, NASA）；卫星：Esri, Maxar, Earthstar Geographics, GIS User Community。
- 导览图：泰山景区官方网站（见 `data/media.json`）；景点实拍：见 `data/media.json` 的 source/credit/licenseNote 字段。
