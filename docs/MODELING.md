# 三维模型是怎么造出来的 · MODELING

本应用里的两组 GLB 均由 [dsh-blender-anything](https://github.com/wangxule/dsh-blender-anything) 的 `ingest → plan → build → review → export` 流程在 Blender 5.2.1 中生成。详细底稿见 `research/panorama-model.md`、`research/route-model.md` 与各项目的 `plan.md` / `REPORT.md`。

## 1. 全景 · taishan-panorama

**输入**：`data/terrain/heightmap.bin`（512×512 uint16，SRTM / Mapzen Terrarium z12）、`media/terrain/satellite.jpg`（1536×1536，Esri World Imagery z13）、`data/stops.json`、`data/route-profile.json`、官方导览图与 4 张实景参考。

**坐标**：+X 东、+Y 上、−Z 北（glTF / three.js）；北 = −Z。

```text
x = (lon − 117.114257815) / 0.26367187 × 28.0
z = (36.244200865 − lat) / 0.21265229 × 27.8819
y = 0.15 + (elev − 118) × 9.8 / 1403      # 垂直夸张 5.91×，1 u 水平 ≈ 846 m
```

- 先在 512 栅格上做 σ=0.65 px 高斯平滑（抑制 SRTM 毛刺），再重采样为 300×300 顶点 → 178,802 面地形。
- 17 个 mesh：DEM 地形、裙边、两层台座、三道金边、御道管与 9 个站点金珠；7 种材质、2 张内嵌贴图（卫星 1536²、岩层裙边 256×512）。26 个 hotspot 与 6 个相机预设在 layout JSON 中。
- 红门御道金线沿 26 站经纬度 centripetal Catmull-Rom 样条贴 DEM 取高；它是站点连线近似，不是实测步道中心线或台阶折返。
- 双层石座：31.1 × 30.98 × 1.45 u；3 道细金镶边；台座 + 裙边让地形成为一件「数字沙盘」展品。
- 方向验证：最高顶点 UV → lon 117.10588 / lat 36.25594，与 DEM 最高点一致；北 = −Z。
- 模型不对 DEM 做虚构抬升：DEM 最高 1521 m，官方主峰 1532.7 m，差 18.6 m 原样保留并在 `data/model-panorama.json` 的 `limits` 中说明。

**产物**：`public/models/taishan-panorama.glb`（184,882 三角面，94,370 顶点，17 节点，7 材质，6.23 MB，sha256 `d1d1fe13…`）、`panorama-layout.json`（26 hotspots / 6 相机 / 默认 overview / routeLine 51 点）、`panorama-review.jpg`。

## 2. 红门御道 · hongmen-route

**输入**：`data/stops.json` 的 26 站顺序、相对经纬度与海拔；`data/terrain.json` 作大尺度形态参考；官方导览图、卫星/山影与 16 张实景照片（参考 19 张，仅作参考，不内嵌）。

**坐标**：+x 东、+z 南、−z 北；透视相机 fov 34°（垂直，y-up / glTF 坐标）。

```text
x = (lon − 117.115) × 400
z = −(lat − 36.224) × 460         # 北为 −z、南为 +z
y = 0.80 + (altitude_m − 150) × 0.012
```

- 1 世界单位 ≈ 224 m（东西）/ 241 m（南北）/ 83 m（垂直），垂直相对水平夸张约 2.8×。
- 真实站点落位后做**局部松弛**（仅对一天门↔红门宫、唐摩崖↔五岳独尊↔玉皇顶↔日观峰等拥挤站簇），中心最小间距约 1.8–2.3 单位；整体南北顺序与相对方位保持。
- 山体「龙脊」：由 512² DEM 采样后同路径海拔融合、沿路山脊衰减、domain warp / ridged fbm / 沟槽噪声共同生成；`150×236` 网格（约 7.0 万三角面）+ 四边切面裙边 + 金线收边；山体顶点色 `COLOR_0` 按海拔 / 坡度 / 噪声混合。
- 26 站全部程序化建模（0.8–2.15 单位高）：牌坊、殿宇、门楼、桥、洞、石刻、望人松、十八盘、南天门、天街、碧霞祠、唐摩崖、五岳独尊、玉皇顶、日观峰·拱北石等；匾额与石刻以 Blender FONT（行楷 / 隶书 / 楷 / 宋）转 mesh。
- 连续盘道：Catmull-Rom 经 26 站 gate 点与 20 个折返点，全长 70.92 单位；**787 级石阶**、石缘石栏、金顶望柱、11 面幡旗；云步桥含桥面/拱肋/栏板与瀑布；330 株松、96 块散石、5 簇低模云气；墨青漆金底座 24.2×39.7×1.55，南北卷轴金轴头与金书标题。
- **相机**：每站 3/4 东南视角、距离 7.0，朝主建筑中心；逐个以 720×405 EEVEE 渲染验证（`renders/cam-check/contact-sheet.jpg` 26 张）。总览相机 pos [43.89,26.86,41.23] → target [-1.3,4.0,-2.4]（距 66.8）。应用把雾密度从 0.012 降到 0.006 以保留总览清晰度。
- **统计**：181,449 三角面（山体 70,030 + 其余 111,419）；192,277 accessor 顶点（法线/材质拆分后）；33 mesh / 33 材质；0 贴图（全程序化材质 + 顶点色）；6.16 MB；4 轮构建（2 次插件 build 记录 + 2 次 EEVEE 调整）。

**产物**：`public/models/hongmen-route.glb`、`route-layout.json`（26 站 anchor + camera、overviewCamera、world、routeLine、stopCount）、`route-review.jpg`（1600×900）。

**局限**：局部锚点松弛改变了少数站点的精确相对距离；建筑相对地形按沙盘艺术放大（约 1 单位 ≈ 15–25 m 建筑尺度），不是逐构件实测；石阶数、松树数、云气均为可读性概括；0 贴图，近看材质以纯色/顶点色为主。

## 3. 应用如何读取模型

- `PanoramaScene.tsx`：`GLTFLoader` 载入 GLB；`layout.cameraPresets` 驱动六个视角；`layout.hotspots` 投影成 HTML 标记，带多位置避碰（上 / 右 / 左 / 下）与优先级；`data-mood` 切换 Directional / Hemisphere 灯与雾；24 片程序化云 Sprite。
- `RouteScene.tsx`：读 `route-layout.json` 的 `stops[].camera`；选择站点 / 自动巡游 → 1200 ms 三次缓动；26 个编号标记按锚点投影；`overviewCamera` 是总览沙盘视角；PCF 柔和阴影 + 环境光 + 轮廓光。
- 两者都是纯静态资源：无后端、无运行时外部请求；GLB 中不含相机、灯或动画。

## 4. 复跑

```sh
# 地形数据（可选；已提交）
python scripts/terrain/build_all.py --skip-fetch

# 全景模型
cd models/projects/taishan-panorama
# 使用 dsh-blender-anything 工具（或 e2e harness）：
#   blender_anything_run { action: 'build', project_dir, engine: 'eevee' }
#   blender_anything_review { action: 'compare', project_dir, ... }
#   blender_anything_run { action: 'export', project_dir }

# 御道模型：同 models/projects/hongmen-route
```

模型项目含 `build.py`、`plan.json`、`references/`、`renders/`、`reviews/`、`deliverables/`。`build.py` 读取仓库根目录的 `data/` 与 `media/`，因此请保持项目位于当前仓库内。

## 5. 边界

- 地形是真实 DEM + 卫星影像，但 30 m 级 DEM 会平滑尖峰；不是测绘成果。
- 御道建筑体量为可读性放大、台阶数为视觉概括；不是逐构件测绘图。
- 卫星影像、实景照片、导览图均为第三方版权，保留在本地只为非商业演示；模型 geometry / 代码为 MIT。
