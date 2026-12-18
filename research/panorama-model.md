# 泰山 · 全景数字沙盘 — 建模与验证记录

> 任务：数游泰山首页「全景 3D 地形模型」（`id: taishan-panorama`）。
> 产出目录：`public/models/`；Blender 工程：`models/projects/taishan-panorama/`。
> 数据快照：`data/terrain.json`、`data/terrain/heightmap.bin`、`media/terrain/satellite.jpg`、`data/stops.json`、`data/route-profile.json`（2026-12-18）。
> 插件流程：dsh-blender-anything 0.1.0 — ingest → plan → build → render → review compare → export。

## 0. 交付物

| 文件 | 内容 | 大小 |
| --- | --- | --- |
| `public/models/taishan-panorama.glb` | 自包含 GLB（17 mesh nodes / 184,882 tris / 7 materials / 2 张内嵌贴图） | 6,227,316 B（5.939 MiB） |
| `public/models/panorama-layout.json` | 26 个 hotspots、6 个 cameraPresets、defaultPreset=overview、world、bbox、routeLine | 8,831 B |
| `public/models/panorama-review.jpg` | 最佳 EEVEE 预览（overview，1600×900，+0.35 EV，JPEG q90） | 197,508 B |
| `data/model-panorama.json` | 模型元数据（面数、字节、evidence、attribution…） | 4,789 B |
| `research/panorama-model.md` | 本文档 | — |
| `models/projects/taishan-panorama/` | `build.py`、`scene.blend`、`plan.json`、`deliverables/`、`renders/`、`reviews/compare-02.jpg`、`references/`、`validation.json` 等 | — |

GLB sha256：`d1d1fe13e2c9caa1d0a85599007fa7bd77c19fce804f36eb878ccc51bf96c912`

## 1. 输入与依据

- **DEM**：`data/terrain.json` + `heightmap.bin` — 512×512 uint16 LE（行 0=北，列 0=西）；118–1521 m；mean 346.4 m；46.29×46.09 m/px；bbox `lat 36.13787472–36.35052701, lon 116.98242188–117.24609375`（23.7 × 23.6 km）；SRTM / Mapzen Terrain Tiles z=12。
- **卫星影像**：`media/terrain/satellite.jpg` — 1536×1536，与 DEM 同一 bbox（15.43 m/px），Esri World Imagery；作为地形 Base Color 内嵌。
- **站点**：`data/stops.json` 26 条（order 1–26：daimiao … riguanfeng），经纬度与 `data/route-profile.json` 的 26 个 points 完全一致；直线站链 8.41 km，DEM 高程 157.3→1516.6 m。
- **参考图（ingest，5 张）**：`image-01` satellite（方向/地物）、`image-02` 官方导览图（路线顺序与相对位置）、`image-03` 玉皇顶唐摩崖、`image-04` 十八盘、`image-05` 红门宫；另有 4 张高分辨率导览图细节裁切 `image-02-detail-01..04`。照片仅作参考，未进入 GLB。
- **证据**：`plan.json` 11 条 evidence（E01–E11）+ 11 个 parts；其中 2 个 measured，9 个 estimated。关键实测：DEM 最高 1521 m 位于 lat 36.256038 / lon 117.105761（row 227, col 239，近日观峰）；玉皇顶 DEM 采样 1514.1 m（官方 1532.7 m，−18.6 m）。

## 2. 坐标映射（app 直接读 layout，不依赖公式；此处留档）

### 2.1 世界坐标（layout / glTF / three.js）

右手系 glTF / three.js：**+X 东、+Y 上、−Z 北、+Z 南**（北 = −Z）。
App 默认相机在 +Z 一侧朝北看（overview 相机 position.z=45），所以屏幕下方是南/城区，屏幕上方是北/主峰。

Blender 建模坐标（+Z up、+Y north）→ glTF：`(x_gltf, y_gltf, z_gltf) = (x_blender, z_blender, −y_blender)`。layout 中所有 hotspot / camera / bbox 均为 **glTF/three.js 坐标**，与 GLB 内顶点一致。

### 2.2 经纬度 → x,z

常量：lonMid=117.114257815，lonSpan=0.26367187，latMid=36.244200865，latSpan=0.21265229。

~~~
x = (lon − lonMid) / lonSpan × 28.0
z = (latMid − lat) / latSpan × 27.88186        # 北为负、南为正
~~~

等价的 bbox 归一形式：`u=(lon−lonMin)/lonSpan`，`v=(latMax−lat)/latSpan`；`x=(u−0.5)×28`，`z=(v−0.5)×27.88186`。
几何范围：x ∈ [−14, 14]，z ∈ [−13.9409, 13.9409]；**footprint 28.0 × 27.8819 u**（由 terrain extent 23.7×23.6 km 定比例：1 u = 846.43 m 水平）。

### 2.3 高程 → y（垂直夸张）

~~~
y = 0.15 + (elev_m − 118) × 9.8 / 1403 = 0.15 + (elev_m − 118) × 0.00698503
~~~

- 垂直 1 u = 1403 / 9.8 = 143.16 m；水平 1 u = 846.43 m ⇒ **垂直夸张 5.912×**。
- 原始 DEM 118–1521 m → 理论 0.15–9.95 u。DEM 先做 σ=0.65 px（≈30 m）高斯平滑再采样到 300×300 网格，实际网格 y ∈ [0.1569, 9.8902]（最高 ≈1512 m）。
- 归一化用原始 min/max（118 / 1521），因此 9.95 是公式上限，实际网格峰值为 9.890 u（「顶部 9–10 u」）。
- 1 u 垂直 ≠ 1 u 水平；**此模型不是 1:1 真实比例**。

### 2.4 DEM 双线性采样规则（与 data/terrain/meta.json 一致）

```
u=(lon−lonMin)/lonSpan ; v=(latMax−lat)/latSpan
x=u*512−0.5 ; y=v*512−0.5 ; clamp 到 [0,511]
elev = (1−fx)(1−fy)h[y0,x0] + fx(1−fy)h[y0,x1] + (1−fx)fy h[y1,x0] + fx fy h[y1,x1]
```
300 网格采样：i,j = 0..299，u=i/299，v=j/299；顶点 `x=(u−0.5)*28，z=(v−0.5)*27.88186，y=…`，行主序 index=j*300+i。
三角化：每格拆 (a,d,c) 与 (a,c,b)，对角线 a→c，其中 a=(i,j)、b=(i+1,j)、d=(i,j+1)、c=(i+1,j+1)；法线 +Y。
网格高度查询（hotspot/路线）：`fx=u*299, fy=v*299`，`fy≥fx` 用三角形 (a,d,c)，否则用 (a,c,b) 做重心插值；与导出的三角形几何一致。
更细的 300 网格顶点不是直接取 DEM 像素，而是先在 512 栅格做双线性再按上式；σ=0.65 px 的高斯平滑作用在 512 栅格上（边缘 replicate），**仅抑制 SRTM 毛刺，不改变 bbox 或标高标定**。

### 2.5 UV（卫星影像对齐）

~~~ 
u = (lon − lonMin) / lonSpan = x/28 + 0.5
v_gltf = (latMax − lat) / latSpan = z/27.88186 + 0.5   # glTF 贴图 v=0 在上沿=北
~~~

Blender 内 UV 的 v 为 1−v_gltf（v=0 在底=南），glTF exporter 自动翻转回 v_gltf，所以 GLB 的 TEXCOORD_0 直接对应卫星图像像素（u 左→右=西→东，v 上→下=北→南）。

方向验证（从 GLB 读取 TEXCOORD_0）：最高顶点 pos=[−0.89, 9.89, −1.539] 的 uv=[0.4682, 0.4448] → lon 117.10588, lat 36.25594，与 `highestDemPoint`（117.105761, 36.256038）一致；UV 范围恰为 [0,1]，无越界。北缘 z≈−13.47 的 uv v≈0.0167，南缘 z≈13.47 的 v≈0.9833。

### 2.6 hotspots（26 个）

`{id, x, y, z}`，按 stops.order 1–26 排列；x,z 由 §2.2 的经纬度公式求得；`y = 三角网格在 (x,z) 处的地表高度 + 0.42`（在要求 0.25–0.6 之间）。例：

- `yuhuangding`: x=−1.1867, y=10.2631, z=−1.6818（地表约 9.84 + 0.42）
- `nantianmen`: x=−1.6881, y=9.6877, z=−1.4778
- `zhongtianmen`: x=−0.6055, y=5.5804, z=0.7110
- `hongmengong`: x=0.7868, y=1.54, z=4.3896
- `daimiao`: x=1.0906, y=0.8388, z=6.4946

9 个 UI 主热点 id（daimiao, daizongfang, hongmengong, zhongtianmen, shibapan, nantianmen, bixiaci, yuhuangding, riguanfeng）都在内；26 个 id 与 stops.json 顺序完全一致（verify_layout.py 检查 issues=[]）。
另有 `routeLine`（51 个 [x,y,z] 抽样点）与 `world`（坐标系、bbox、公式、attribution、高程/尺度常量）可供 UI 使用。

### 2.7 cameraPresets（6 个，fov=36）

| id | name | position | target | 距离 |
| --- | --- | --- | --- | --- |
| overview | 全景总览 | [5.9, 25.0, 45.0] | [0.2, 4.0, 0.0] | 49.98 |
| summit | 玉皇顶 | [2.0, 15.6, 11.8] | [−1.187, 9.342, −1.682] | 15.21 |
| nantianmen | 南天门 · 十八盘 | [1.9, 14.2, 10.0] | [−1.52, 8.2, −1.25] | 13.20 |
| zhongtianmen | 中天门 | [3.0, 14.6, 11.3] | [−0.606, 5.246, 0.711] | 14.59 |
| hongmen | 红门 · 山麓 | [6.0, 12.5, 13.0] | [0.8, 2.3, 4.4] | 14.32 |
| daimiao | 岱庙 · 山城 | [6.0, 14.0, 20.5] | [1.09, 2.24, 5.29] | 19.84 |

`defaultPreset: "overview"`。按 app 的 OrbitControls 约束估算：全模型包围球半径 ≈22.7 u ⇒ minDistance≈10.2 u、maxDistance≈72.6 u；上表距离 13.2–49.98 均在范围内，可被预设直接 tween。相机垂直 FOV 36°（与 PanoramaScene 的 PerspectiveCamera(36) 匹配）；在 16:9 下垂直构图。
`summit` 与 `nantianmen` 的 target 使用了字面量微调（中心点取十八盘↔南天门中点附近并下压 0.9 u），保证画面中同时看到山脊线。

### 2.8 其他

- **bbox**（glTF 坐标，含台座/珠子）：min=[−15.55, −1.45, −15.4909]，max=[15.55, 10.0331, 15.4909]。
- **geo → 3D 单位约定**：`world.units = 1 u = 846.43 m horizontal; 1 unit vertical = 143.11/143.16 m`。
- **route 高度**：金管中线 = 网格高度 + 0.10 u（光顺后取 max(平滑, 原始+0.09)），半径 0.04 u（直径 0.08 u），略高于地表防 z-fight。

## 3. 几何构成

| 对象（GLB node） | 三角面 | 顶点 | 材质 | 说明 |
| --- | ---: | ---: | --- | --- |
| Terrain_DEM | 178,802 | 90,000 | Terrain_Satellite | 300×300 顶点，299²×2 三角形 |
| Terrain_Skirt | 2,392 | 2,392 | Skirt_Strata | 边界下切至 z=−0.12 的切面（北缘最高 4.85 u） |
| Plinth_Upper | 188 | 96 | Plinth_Stone_Warm | 29.9×29.78×0.68 u，z −0.70…−0.02，bevel 0.09 |
| Plinth_Lower | 300 | 152 | Plinth_Basalt_Dark | 31.1×30.98×0.72 u，z −1.45…−0.70，bevel 0.16 |
| Gold_Top_Rim | 32 | 16 | Gold_Trim | 台面细金框 0.055 u 宽 |
| Gold_Ledge_Ring | 32 | 16 | Gold_Trim | 下层台面 ledge 金环 |
| Gold_Waist_Band | 32 | 16 | Gold_Trim | 上层台座腰线金带 |
| Route_Taishan | 2,384 | 1,200 | Gold_Route_Emissive | 150 环 × 8 边管，半径 0.04 u，中线贴地 +0.10 |
| Route_Node_* ×9 | 720 | 378 | Gold_Node | 9 个主 hotspot 处的金珠（r=0.09，ico subdiv 2） |
| **合计** | **184,882** | **94,266**（Blender；GLB 94,370 因法线/UV 拆分） | 7 材质 | 17 个 mesh node |

- 300×300 顶点网格的三角形数 = 2×299² = **178,802**（不是 179,400）；总三角面 **184,882**（> 12 万）。
- 地形为单层，无 LOD/instancing；法线为平滑 shading（Blender 自定义法线按几何平均，export 为 NORMAL）。
- 3 个金边 frame 是闭合环带网格（顶/底/内外壁），不是曲线；route 管由平行输运 frame 生成，端头藏在 daimiao / riguanfeng 金珠内。
- 无天空球、无地面网格、无文字/标签、无建筑；灯光/相机只存在于 .blend，不导出。
- 灯光（.blend）：Key Sun（WSW 高 46°，4.9，暖）、Fill Sun（NE，1.7，冷）、Rim Sun（N 低角，2.0，琥珀）；World 用 1024×512 equirect 暮色天空 `textures/sky_taishan_dawn.png`（strength 1.05）。Blender [AgX] view transform，look “AgX - Medium High Contrast”。

### 材质（GLB）

| material | 用途 | PBR 关键值 |
| --- | --- | --- |
| Terrain_Satellite | 地形 | baseColorTexture=satellite（sRGB），roughness 0.92，metallic 0，doubleSided=false |
| Skirt_Strata | 切面 | baseColorTexture=skirt_strata，roughness 0.88 |
| Plinth_Stone_Warm | 上层台座 | #453e35，roughness 0.68 |
| Plinth_Basalt_Dark | 下层台座 | #202329，roughness 0.52，metallic 0.05 |
| Gold_Trim | 3 道金边 | metallic 1.0，roughness 0.30，emissive (0.217,0.126,0.035)（烘焙自 0.62,0.36,0.10 × 0.35） |
| Gold_Route_Emissive | 御道金线 | metallic 0.30，roughness 0.30，emissiveFactor (1,0.54,0.14)，KHR_materials_emissive_strength 1.15 |
| Gold_Node | 9 颗金珠 | metallic 0.55，roughness 0.25，emissive (0.95,0.57,0.19) |

内嵌图片（2 张，全部 bufferView 内嵌，无 URI）：
`satellite` image/jpeg 1536×1536 / 933,293 B；`skirt_strata` image/png 256×512 / 99,477 B。
extensionsUsed 只有 `KHR_materials_emissive_strength`（three.js GLTFLoader 支持）；无相机、无 KHR_lights_punctual、无动画。

## 4. 制作流程与迭代（dsh-blender-anything）

1. **ingest**：`blender_anything_ingest` 5 张参考（satellite、导览图、3 张实景）+ 4 张裁剪；`references/reference.json`、`references/EVIDENCE.md`。
2. **plan**：`blender_anything_plan` 保存 11 evidence / 11 parts / 6 assumptions（`plan.json`、`plan.md`）；确认路线顺序来自导览图（E02/E03），山体/城区方向来自 satellite（E01）。
3. **build**：`build.py`（约 31 KB）纯 bpy/numpy 程序化生成，初始空场景中跑完。`blender_anything_run build` 共 7 个 iteration：iter-01 Workbench 验证几何；iter-02 加 equirect 天空+阳光；iter-03–06 调 6 个相机预设（含 hongmen target z 号修正）与曝光；iter-07 把 σ=0.65 px DEM 高斯平滑前置到采样前（再验证 top/iso）。最终场景 `scene.blend` 不依赖手工编辑。
4. **render**：Workbench QA 由插件 `action=render/build` 出图；**EEVEE** 由同一插件脚本 `ba_blender.py --engine eevee` 直接调用渲染（见下方说明）：`renders/iter-07-eevee/{front,top,iso,iso_back}.png`（900×900，32 samples，AgX）；16:9 预设 `renders/presets-v7/*.png`（1280×720，+0.35 EV）；hero `renders/hero/panorama-hero.png`（1600×900，64 samples，+0.35 EV）。
   - 说明：本会话里已加载的 `blender_anything_run` 插件实例仍是旧版（传 `engine:'eevee'` 时 render.log 的命令行没有 `--engine`，且返回无 engine 字段）；插件版 `ba_blender.py` 已支持 `--engine eevee`，于是用同一脚本、同一 `scene.blend` 直接 CLI 渲染 EEVEE（report 中 engine=BLENDER_EEVEE）。**build / review compare / export 均通过插件工具调用**。
   - QA 的 orthographic “top” 相机在 Blender track-quat 下南北旋转了 180°；为与 satellite 比较，额外生成 `renders/iter-07-eevee/top-north-up.png`（旋转 180°）。EEVEE 正交 QA 图的背景为黑色（Blender 5.2 的 equirect world 只在透视相机采样）；透视 hero/presets 有暮色天空。GLB 不含天空。
5. **review compare**：`blender_anything_review action=compare` 生成 6 对参考/渲染拼图 `reviews/compare-02.jpg`（第 1 轮 `compare-01.jpg` 在平滑前）。配对：satellite↔top-north-up、导览图↔iso、玉皇顶↔summit、十八盘↔nantianmen、红门宫↔hongmen、satellite↔hero。仅用肉眼核对形状/方向；pixel metrics 仅为诊断值不作精度分。
6. **export**：`blender_anything_run action=export basename=taishan-panorama` → `deliverables/{taishan-panorama.blend, taishan-panorama.glb, manifest.json, REPORT.md}`；随后复制 GLB/layout/review 到 `public/models/`。

## 5. GLB 验证（validate_glb.py / verify_uv.py / verify_layout.py）

- 文件：6,227,316 B（5.939 MiB）；glTF 2.0，generator `Khronos glTF Blender I/O v5.2.40`；1 scene / 17 nodes（17 个都是 mesh node）/ 17 meshes / 17 primitives。
- **184,882 triangles**；**94,370 vertices**（POSITION accessor 总数；Blender 统计 94,266）；attributes: POSITION×17, NORMAL×17, TEXCOORD_0×2。
- 7 materials；2 textures / 2 images（见 §3）；extensionsUsed: KHR_materials_emissive_strength；cameras=0、lights ext=false、animations=0。
- 地形 POSITION min [−14, 0.1502, −13.9409]、max [14, 9.9267, 13.9409]（平滑前 iter-06 的 GLB 值；iter-07 平滑后为 y 0.1569–9.8902 —— 以最终 validation.json 为准）。最终 bbox（含台座、金珠）min=[−15.55,−1.45,−15.4909]、max=[15.55,10.0331,15.4909]。
- UV：min [0,0]，max [1,1]，越界 0 个；最高顶点 uv→(lon 117.10588, lat 36.25594)。
- hotspot 校验：26 个 id/顺序 = stops.json；x,z 公式重算差 <0.002；y−0.42 ∈ [0.15, 9.8902]；6 个预设 id 齐全，defaultPreset=overview；预设距离 13.2–50.0 u 在 app 相机约束内；issues=[]。
- 磁盘文件与 `data/model-panorama.json` 的 sha256 一致；GLB 的 magic/version/长度自检通过；所有 bufferView 内嵌（无外部 URI）。

> 注：iter-06 的旧 GLB 在平滑前导出；最终 GLB 是 iter-07 平滑后的版本（validation.json 为最终值：bytes 6,227,316 / triangles 184,882 / vertices 94,370 / images 2）。平滑不改变顶点数/面数，只改变 y 值。

## 6. 局限与已知近似

1. **DEM 与官方高程**：最高 DEM 1521 m（近日观峰）；玉皇顶 DEM 1514.1 m vs 官方 1532.7 m（−18.6 m）；网格平滑+重采样后最高 y=9.890 u（≈1512 m），比「9.95 u 理论上限」低约 0.06 u。模型没有把峰顶抬到官方 1532.7 m —— 不虚构海拔。
2. **分辨率**：DEM 46 m/px、网格 300×300（约 79 m 步长）；SRTM 区域平均使陡崖/峡谷（十八盘）偏钝。卫星 15.43 m/px，近景会软。二者非同一传感器分辨率。
3. **垂直夸张 5.912×**：坡度、爬升的几何角度被夸大，不可当作量测模型；1 u = 846.43 m 水平、1 u = 143.16 m 垂直（非等比）。
4. **红线是站点连线**：金线是 26 个 stops 的 centripetal Catmull-Rom 样条（150 采样、半径 0.04 u），按 DEM 贴地；不是实测步道中心线，不会走出十八盘的真实折返台阶；实际步道约 8.5–9.5 km vs 站链 8.41 km。
5. **占位坐标**：stops-researcher 标注 4 个坐标是占位/插值：kuaihuosanli、shibapan、tianjie、wuyueduzun；其余来自公开资料/OSM。热点 anchors 因此继承此不确定性。
6. **无地物**：没有建筑（碧霞祠、南天门、岱庙等）、树木、索道、文字标签；仅地形+卫星影像+设计台座。导览图中的景点、建筑不会出现在几何里。
7. **边界是裁切块**：bbox 以外没有地形；四周裙边为地层纹理设计，非真实地质剖面；切面高程从 DEM 边缘起伏自然形成。
8. **光照/预览**：EEVEE 预览的天空、3 盏 Sun、曝光只用于出图；GLB 不含灯/相机/天空，由 app 的 hemisphere + directional + RoomEnvironment 打光。`KHR_materials_emissive_strength` 需要支持该扩展的查看器（three.js 支持）。无烘焙 AO / 法线贴图；阴影为 EEVEE 实时。
9. **相机预设**：按 36° 垂直 FOV/16:9 设计；若 app 改 FOV 或画幅，构图会变。app 的 OrbitControls 初始 minDistance≈10.2 / maxDistance≈72.6，预设距离已对齐。若以后调整模型 bbox，重算。
10. **QA 正交图**：EEVEE ortho 无天空背景（黑色）/top 旋转 180°（已生成 top-north-up 对照）。这些只影响预览，不影响 GLB。
11. **几何文件**：`plan.json` 的 dimensions_m 实际单位为 scene unit（u），不是米；已在 plan.summary 里注明。iterations=7（含预览/相机调参，非 7 次不同几何方案）。
12. **未做**：没有在浏览器里加载 GLB 实测（three.js 版本 0.187）；未做 Draco 压缩（不需要，5.9 MB）；没有 bake 光照贴图。

## 7. 复现

```powershell
cd models/projects/taishan-panorama
python prepare_inputs.py                 # 复制 inputs/ + 生成 textures/skirt_strata.png、sky_taishan_dawn.png
python -m py_compile build.py
# ① 插件工具：blender_anything_run {action:'build', project_dir, views:['front','top','iso','iso_back'], size:900}
#    或 CLI：blender -b --factory-startup -P <plugin>/scripts/ba_blender.py -- build --script build.py --scene scene.blend --project-dir .
# ② EEVEE QA：blender -b --factory-startup scene.blend -P <plugin>/scripts/ba_blender.py -- render --outdir renders/iter-07-eevee --views front,top,iso,iso_back --size 900 --engine eevee
# ③ 预设/hero：blender -b scene.blend -P render_presets.py -- renders/presets-v7 0.35
#              blender -b scene.blend -P render_hero.py -- renders/hero/panorama-hero.png
# ④ 校验：python validate_glb.py deliverables/taishan-panorama.glb ; python verify_uv.py ; python verify_layout.py
# ⑤ 插件工具：blender_anything_review {action:'compare', project_dir, pairs:[...]}；blender_anything_run {action:'export', project_dir, basename:'taishan-panorama'}
```

`build.py` 依赖 `inputs/{terrain.json,heightmap.bin,satellite.jpg,stops.json,route-profile.json,peaks.json}` 与 `textures/{skirt_strata.png,sky_taishan_dawn.png}`。主脚本确定性（无随机）；`prepare_inputs.py` 的纹理用固定 `np.random.default_rng(20261218)`。

## 8. 来源与署名

- 高程：Terrain Tiles by Mapzen/Tilezen via AWS Open Data（SRTM, NASA）。
- 影像：Esri, Maxar, Earthstar Geographics, and the GIS User Community。
- 参考：泰山景区官方导览图（`media/official/taishan-guide-map.jpg`，本工程 ingest 用 `.tmp/taishan-guide-map.jpg` 副本）；玉皇顶/十八盘/红门宫实景候选图（`.tmp/media-work/candidates/`，仅作参考，未嵌入 GLB）。引用与许可见 media 相关记录。
- 插件：dsh-blender-anything 0.1.0（dsh-blender-anything 仓库；本会话中 plugin-enhancer 修复了 -0.0 JSON 与 EEVEE 预览参数）。

---

关键路径索引：`public/models/taishan-panorama.glb` 、`public/models/panorama-layout.json` 、`public/models/panorama-review.jpg` 、`data/model-panorama.json` 、`models/projects/taishan-panorama/reviews/compare-02.jpg` 、`models/projects/taishan-panorama/deliverables/REPORT.md` 、`models/projects/taishan-panorama/validation.json`。

