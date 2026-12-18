# 十八盘 · 1:1 三段盘道 M1 样板 — 建模记录

> 项目：`models/v2/projects/shibapan` · 最终 GLB：`public/v2/models/pilots/shibapan.glb`（14.55 MB / 287,203 tris）
> 布局：`public/v2/layout/shibapan.json` · 验证：`models/v2/projects/shibapan/validation.json`
> 坐标：+X 东、+Y 上、+Z 南（北=−Z），1 单位 = 1 m；原点在步道平面中心，y=0 = 开山起脚（海拔 1146 m），y=270 = 南天门城台地面（海拔 1416 m）。

## 1. 交付物

| 路径 | 说明 |
| --- | --- |
| `models/v2/projects/shibapan/build.py` + `route_design.py` + `build_kit.py` | 可复跑程序化建模（Blender 5.2 / bpy）；`route_design.py` 生成 1633 级台阶与平台数据 `route.json` |
| `models/v2/projects/shibapan/scene.blend`、`deliverables/shibapan.glb` | 16 个 mesh / 50 材质 / 287,203 tris；`deliverables/REPORT.md` 由插件 export 生成 |
| `public/v2/models/pilots/shibapan.glb` | 自包含 GLB（**内嵌 20 张 PBR 贴图 / 72 纹理引用**，无外部引用）；sha256 `3d23e4e6…a555`（Round 2） |
| `public/v2/layout/shibapan.json` | 14 个相机、3 段台阶数据、anchors、walkPath（6 m 抽样中心线）、references、stats、notes |
| `renders/cameras/*.png` | 14 张 1440×810 EEVEE 最终机位（overview / kaishan / slow18 / longmen / mid18 / shengxianfang / shengxianfang_close / tight18 / nantianmen / nantianmen_close / lookback / downlook / tianmen_yunti / ruden_tianji） |
| `reviews/compare-01.jpg|json`、`reviews/REVIEW.md` | 6 对参考↔渲染对比表与缺陷/审查记录 |
| `plan.json` / `plan.md` | 证据台账（13 条 evidence、13 个 part、assumptions） |
| `validation.json` | GLB 解析计数、逐节点 bbox、检查项 |

复跑：`python route_design.py → python make_cameras.py → blender_anything_run build (auto_render=false) → render_cameras.py → blender_anything_run export → python make_layout.py`。
（本机插件工具在 build 成功时返回 `engineId:null` 触发 host 输出校验报错，但 build 实际成功；以 `runs/build-*/summary.json` 为准。）

## 2. 尺度、来源与冲突

### 2.1 方志/实测（measured）

- **台阶数**：《泰山区志》泰山·十八盘——慢十八（开山→龙门坊）**393 级**、不紧不慢（又）十八（龙门坊→升仙坊）**767 级**、紧十八（升仙坊→南天门）**473 级**，共 **1633 级、约 0.8 公里**；1956 年拓宽台阶、重建护墙、增设铁栏扶手及休息台。（`https://shandong-chorography.org/database/c91/section/6/article/37/`）
- **升仙坊**（《泰安历史文化遗迹志》）：两柱单门式，宽 **2.82 m**、通高 **4.6 m**；基石长 **1.82**、宽 **0.65**、高 **0.5 m**；方形柱、滚墩石、门楣/额板/额枋，枋上五斗；石雕庑殿顶，大脊圆头吻，浮雕瓦垄、滴水、勾头；额题楷书“升仙坊”。
- **南天门**（《泰安市情》2016-2）：下层东西面阔 **9.65 m**、南北进深 **6.26 m**、高 **4.7 m**；中辟拱门宽 **3.7 m**、高 **3.25 m**；上层摩空阁面阔三间 **8.43 m**、进深 **5.2 m**、通高 **5.3 m**，黄琉璃瓦重檐歇山顶；关帝庙 **11.7×9.6×7.4 m**；门额“南天门”，楹联“门辟九霄仰步三天胜迹 / 阶崇万级俯临千嶂奇观”。
- **控制海拔**：开山 **1146 m**（游记/轨迹）、龙门 **1216 m**（两步路 GPS）、升仙坊 **1341 m**、南天门 **1416 m**（《泰安市情》/《泰安历史文化遗迹志》）。局部 y = 海拔 − 1146 → top y=270。
- **题刻**：《泰山志》列石壁谷“天門長嘯、層崖空谷、天門雲梯、如登天際”，龙门西岩清道光魏祥摹刻狂草“龍門”，紧十八西崖“迎客佛”。**Round 2 按 `research/v2/inscriptions.md` 独立审计改正为繁体、按石刻登记重排位置；“如登天际”按 registry 改 3 字“如登天”（志书异文存录）**，详见 §10。

### 2.2 高程冲突（必须记录）

| 来源 | 十八盘爬升 | 长度 |
| --- | --- | --- |
| 《泰山志》等官方/媒体口径 | **约 400 m**（“不足 1 公里升高 400 米”） | <1 km |
| 控制点海拔 1146→1416 / 1341→1416 | **270 m**（慢 70 + 中 125 + 紧 75） | 0.80 km |
| geo-v2 中心线（OSM 十八盘两步道 + 30 m DEM 控制点校正） | 241.7 m（68.7 + 99.5 + 73.5） | 638.6 m（OSM 两段） |

**取舍**：模型按控制点建 **270 m**（1633 级 × 0.159–0.178 m 级高是现实台阶尺寸；若按 400 m 则平均级高 0.245 m 且与 1341/1416 控制点矛盾）。“400 m”作为出版口径写进 `layout.elevationM.publishedClaim` 和 `notes`，**不按 400 m 拉伸**。平面长度取 0.80 km（志书“约 0.8 公里”）；OSM 实测 638.6 m 更短，二者差约 20%，由 16 处转弯/落地平台补足（本模型的“折/平台”布置为设计值，非逐米测绘）。

### 2.3 推定（estimated / guessed）

- 每段 tread/riser 统一设计：慢 0.45 / 0.1781 m，中 0.30 / 0.1630 m，紧 0.23 / 0.1586 m（照片只支持相对陡缓；升仙坊处台阶宽度≈坊宽 2.82 m 为目测校准）。
- 宽度：5.8→4.7 m（慢）→3.8 m（中）→3.0 m（紧）；慢十八最宽，紧十八最窄；升仙坊处加宽至 4.3 m，顶部 6.2 m 平台展开至 12 m 接南天门。
- 崖壁：距离场 V 形峡体（2.4 m 网格，x ±120 m、z −450…400 m、y 0…423.8 m），坡顶相对路面 56→138 m；高频岩阶/岩层带/侵蚀沟槽；飞龙岩（东）/翔凤岭（西）为位置推定。
- 松林/灌丛/秋色、题刻位置与尺寸、迎客佛岩石、南天门翼墙/台地/关帝庙屋顶细部、远山裙 —— 均为艺术化推定（布局里标注）。
- 地形是 30 m DEM 级大形 + 程序化峡体，不是测绘级 DEM；没有编造“实测”。

## 3. 几何设计（1633 级逐级建模）

`route_design.py` 用“直跑台阶 + 转弯平台（圆弧中心线）”序列生成 799.85 m 中心线；`route.json` 保存 1633 条 step 记录（s0/s1、x0/z0/x1/z1、y0/y1、tread、rise、heading、width）、25 个平台、3 段与 anchors。

| 段 | 起止 | 级数 | 水平长 | 爬升 | 平均纵坡 | tread | riser | 宽 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 慢十八 | 开山→龙门坊（s 0–349.85） | **393** | 349.85 m | 70.0 m | 20.0% | 0.45 m | 0.1781 m | 5.8→4.7 m |
| 不紧不慢又十八 | 龙门坊→升仙坊（349.85–649.85） | **767** | 300.0 m | 125.0 m | 41.7% | 0.30 m | 0.1630 m | 4.7→3.8 m |
| 紧十八 | 升仙坊→南天门（649.85–799.85） | **473** | 150.0 m | 75.0 m | 50.0% | 0.23 m | 0.1586 m | 3.8→3.0 m |
| 合计 | | **1633** | **799.85 m** | **270 m** | | | | |

- 慢十八：8 跑（65/45/60/40/50/55/38/40 级）+ 7 处转弯（−40°/+35°/−35°/+45°/−45°/+30°/−25°）+ 35 m 龙门坊平台 → 折转最多的“盘”。
- 不紧不慢：12 跑（70/55/60/72/48/65/58/70/62/66/63/78 级）+ 11 处短平台（±18–30° 轻折）+ 6.9 m 升仙坊平台。
- 紧十八：5 跑（95/100/90/95/93 级）+ 4 处平台（8/8/9/10 m）+ 6.2 m 南天门平台；台阶面坡度 34.6°。南天门立在台阶顶（s 796.7 坊前缘），不是远离坡顶。
- **逐级构件**：每级 = 4–6 块乱缝条石踏面（随机宽 + 石材色差 + 轻微高差）+ 竖面（暗色 riser）+ 45 mm 挑檐鼻，1633 × (≥4 踏面片 + ≥4 竖面片 + 檐口片)。合计 `Stairs_Man18 11,898 + Mid18 18,408 + Tight18 9,084 = 39,390 tris`。
- 15 个平台 + 南天门台地铺装：`Landings_and_Terraces 1,770` + `Nantianmen_Terrace 1,596` tris。
- 石栏板（两侧全程 0.34 m 厚 × 0.62 m 高压顶）+ 望柱（2.9 m 间距，方柱 + 覆斗）→ `Balustrade_Stone 29,080`；墨绿铁扶手（立柱 + 五边扶手管）→ `Balustrade_Handrail 15,368`。

## 4. 建筑与题刻

- **升仙坊**（`Shengxianfang_Archway`，s=648.5，2,596 tris）：按方志尺寸重建 —— 双层方石基 1.82×0.65×0.5 m、方柱（0.44 m，收分）、滚墩石（石鼓）、额板 2.82 m × 0.83 m 上书红字“升仙坊”（旧式右起：坊/仙/升，与 image-02 一致）+ 2 个红印、门楣、额枋、五斗、石雕庑殿顶（庑殿四坡 + 11 条瓦垄 + 大脊圆头吻 + 4 戗脊）。屋顶采用**石色**（非琉璃）。
- **南天门**（`Nantianmen_GateTower`，16,989 tris）：城台 9.65×6.26×4.7 m（椭圆券门 3.7×3.25 m，18 段石券圈/门垛/拱顶石，券洞内壁与铺地）、冰盘出檐、石基、朱红墙；门额“南天门”+ 1.9 m 金框青底匾、两侧 10 字青底金字楹联；摩空阁三间（红柱/红墙、中拱门两窗、金腰线、摩空阁匾、重檐黄琉璃瓦屋面：下檐裙坡 + 上檐庑殿坡，瓦垄、戗脊、正脊吻、角翘）；两侧红翼墙各约 11 m + 垛口；顶层平台 + 34×36 m 台地铺装 + 栏板；后侧关帝庙（11.7×9.6×7.4 m，红墙 + 4 柱前廊 + 灰瓦硬山顶）。匾额/楹联均为楷体（simkai）实体网格，非贴图。
- **题刻（Round 2 已按审计改正）**：`Inscriptions_Cliff` 共 15 处崖刻（全部繁体）；原 7 条按 tsgw 石刻登记重排，新增 8 条有据崖刻（飛龍岩、翔鳳嶺、知止觀止、唯天為大、絕頂雲峰、崧高峻極、神功利濟、東皇天路）；**原 4 通无据石碑（十八盘/龙门坊遗址/升仙坊明建/乾隆末年改建盘道）已删除**。名录与坐标见 layout.inscriptions。
- **植被**：近景松 150 株（5 棵 7 边松针团/层、5 段锥形干、枝杆）、远景松 260 株、灌丛 150、秋叶 26 → `Vegetation_Pines 67,514`、`Shrubs 3,000` tris。
- **岩石**：48 块坡面落石 + 9 处大露头 + 迎客佛（4 块叠石，紧十八西崖，s707）→ `Boulders_Outcrops 2,400`。
- **背景**：`Backdrop_Foothills`（800×1000 m、0–130 m 低山裙，7,392 tris）+ `Terrain_Block_Skirt`（1,816）+ `Terrain_Gorge_Shibapan`（70,800）。
- Round 2：`terrain_vc` = **cliff_base.jpg × 顶点色 tint（COLOUR_0） + cliff_normal.jpg**（连续展平 UV：u=s/12、v=y/12；glTF 同时带 baseColorTexture + COLOR_0 + normalTexture）。其余材质改为内嵌 PBR 贴图（granite / granite_dark / granite_warm / inscr / redwall / roofgold / roofgrey / metal / bark / needle_spray / autumn_spray）。
- 灯光：Sun 3.4 W/m²、仰角 ~46°、西南来光；World 用 MULTIPLE_SCATTERING 天空（强度 0.30）；AgX Medium High Contrast，exposure −0.65；EEVEE 48 samples。

## 5. 迭代记录（8 次 build，7 次 render）

1. **iter1** 台阶+平台（41k tris）——方向验证。
2. **iter2** 距离场 V 形峡体、sky/sun、初步 EEVEE 概览。
3. **iter3–4** 首次评价：过曝、锯齿天际线、无栏杆/建筑 → 重做地形公式（平滑 V 形 + 脊线噪声），修正太阳方向（原落在负高度），降曝光。
4. **iter5** 全面加建：石栏板/望柱/铁扶手、升仙坊、南天门/摩空阁/翼墙/关帝庙/台地、题刻/石碑、松林、灌丛、落石、迎客佛（491k tris；文字分辨率过高 185k）→ 把文字 `resolution_u=2` 压到 31k（263k tris）。
5. **iter6** 评价指正：崖壁过于光滑/“白石膏”、松树像纸片、overview 悬空、门在雾中看不清 → 岩层位移/色带/裂隙强化 + EEVEE bump；松树 6 层松针团 + 枝杆（7 边、smooth），色调转深；`Backdrop_Foothills` 低山裙 + skirt；升仙坊顶改石色；石碑/题刻机位对齐（tianmen_yunti / ruden_tianji）。
6. **路线修正**：南天门由“平台末端”移到**台阶顶**（最后 6.2 m 平台），并修正台地 mask 覆盖门前后 → tight18 从 s=706 可清晰看到南天门；新增 downlook 回望机位；overview 拉远到 126/390/650。最终 **iter7→8**: 287,203 tris。
7. Round 1 最终 GLB：14,551,636 B；16 nodes / 50 materials / 2 个顶点色 primitive；无贴图。
8. **Round 2**（见 §10）：内嵌 PBR 贴图 + alpha 针叶松 + 题刻审计改正 + 瓦当/斗拱/瓦面细节 → GLB 25,870,364 B；17 nodes / 48 materials / 20 images / 72 textures / 324,673 tris（validation.json 报告 324,673；validate-v2 打印 320,673 是因其 POSITION accessor 0 判 falsy 而略去 Backdrop 4,000 tris）。

## 6. 验证

- `validation.json`: triangles 287,203 (120k–700k ✓)、bytes 14,551,636 (≤35 MB ✓)、vertices 505,386、nodes 16、materials 50、colored primitives 2；bbox = [−400,−32,−500] → [400,423.84,500]（含远山裙）；coreBBox x±120 / z −450…400 / y 0…423.8；stairBBox 56×271×778；steps 393+767+473=1633 ✓。
- `node scripts/v2/validate-v2.mjs`：pilot shibapan 检查通过（见运行记录）。
- 逐节点 bbox 在 `validation.json.nodeBBox`。
- 已知 QA 警告：`Nantianmen_GateTower` 1 个退化面（面积 <1e-10 m²，来自拱券面板扇形三角化；不影响外观/导出）；其余 0 退化面。
- 无外部图片，sha256 `762afa4732d94be1e80b2f738235eb78206ad172e47df473f3675d3732e0c9fe`。

## 7. 机位（layout.cameras，1440×810 已渲染）

overview（东南俯瞰，fov56）、kaishan、slow18、longmen、mid18、shengxianfang、shengxianfang_close、tight18（s706 看南天门）、nantianmen（s781 仰望）、nantianmen_close（s790）、lookback（s790.5 回望）、downlook（s752 俯瞰）、tianmen_yunti（天门云梯题刻）、ruden_tianji（如登天际题刻）。默认 overview；orbit target [0,120,−20]，min 12 / max 900。

## 8. 已知局限（如实）

1. **400 m vs 270 m**：按控制点建 270 m，不按 400 m 拉伸；见 §2.2。
2. **平面长度** 799.85 m（志书 0.8 km）；geo-v2 OSM 中心线仅 638.6 m；转弯平台布局为设计值，不是逐米测绘。
3. **崖壁/松林/题刻位置**是艺术化推定；峡体为距离场程序化网格（2.4 m 格），不是摄影测量；远山裙与迎客佛属 guessed。
4. **建筑细部**：斗拱为简化块（五斗 + 腰线），未做逐攒斗拱；南天门翼墙长度/垛口数、关帝庙屋顶细化为推定；摩空阁重檐以“裙坡 + 主坡”近似歇山。
5. **文字**（Round 2 已改）：匾联为 KaiTi 实体网格；南天門匾**右起繁体**（左→右 門天南）、摩空閣右起繁体、楹联繁体（上联在右）；升仙坊旧式右起「坊仙升」；崖刻繁体并按审计位置。
6. **材质**：Round 2 起 GLB 内嵌 PBR 贴图（见 §10）；悬崖 normal map 在连续 UV 下工作，但 2.4 m 网格本身仍是大形；无 AO/roughness 贴图（粗糙度用标量）。
7. 南天门“南天门”匾的字体略偏现代楷体；石阶与栏板为程序化石材，非逐块人工雕凿。

## 9. 引用

- 《泰山区志》泰山·十八盘：https://shandong-chorography.org/database/c91/section/6/article/37/
- 《泰山志》十二·十八盘：https://shandong-chorography.org/database/b9/section/1/article/142/
- 《泰安历史文化遗迹志》升仙坊：https://shandong-chorography.org/database/b9/section/13/article/468/
- 《泰安市情》2016 年 2 期 南天门：https://shandong-chorography.org/database/b9/section/13-newsite-3510/article/454/
- geo-v2 中心线：`data/v2/geo/hongmen-centerline.json`（research/v2/geo.md §3.6/5）
- 图片：`media/images/shibapan-1.jpg`、`shengxianfang-1.jpg`、`nantianmen-1..4.jpg`（版权见 docs/CREDITS.md）
- 两步路轨迹 2024-06-03 / 2024-05-17（海拔佐证）


## 10. Round 2 返修（用户 M1 验收拒绝后；2026-12-18 晚）

用户反馈：材质要更精细逼真、体现泰山宏大、树木更逼真、建筑更精致、题刻严格还原。本轮范围仍为 1:1 十八盘（1633 级 / 799.85 m / +270 m 不变）。

### 10.1 内嵌 PBR 贴图（GLB 真正带图，不再只有顶点色）
- 新增 `make_textures.py`（numpy FFT 周期噪声 + Pillow → `textures/`，共 24 个文件，约 4.8 MB 源）：
  - 花岗岩：`granite_base/dark_base/warm_base.jpg` + `granite_normal.jpg`（云母斑点 + 长石 + 发丝纹）；台阶踏面 / 踢面 / 铺地 / 栏板 / 压顶 / 压条分别取不同明度变体，UV tile 1.1–2.5 m。
  - 悬崖：`cliff_base.jpg`（4 层水平层理 + 裂隙/节理 + 苔藓 + 风化亮带）+ `cliff_normal.jpg`；terrain 用连续 UV (u=s/12, v=y/12)，材质 = 贴图 × 顶点色 tint（`COLOR_0`）+ normal map。
  - 松树：`needle_spray.png` / `needle_spray_l.png`（RGBA alpha 针叶枝，alpha mean 13.6%）→ alphaMode **MASK**（Blender Alpha→Math:ROUND→Alpha 被 glTF 导出识别）；`autumn_spray.png` 秋叶变体；`bark_base.jpg` + `bark_normal.jpg` 树皮。
  - 题刻石：`inscr_base.jpg` + `inscr_normal.jpg`（凿痕麻点 + 风化）；红墙：`redwall_base.jpg` + `redwall_normal.jpg`；金瓦/灰瓦：`roofgold_* / roofgrey_*`；铁件：`metal_base.jpg` + `metal_normal.jpg`（绿漆 + 掉漆锈斑）。
- `build_kit.MB.finalize` 增加**世界尺盒式投影 UV**（按 face normal 主轴 + 每材质 tile）；terrain / backdrop 用专门连续 UV（(s,y) 与 (x,z)）；针叶卡用显式 0–1 UV。
- 导出结果：**20 images / 72 textures / 48 materials**；38 材质有 baseColorTexture，34 材质有 normalTexture；3 个 MASK 材质（needle ×2 + autumn）；79 prim 全部带 TEXCOORD_0；2 个 terrain prim 同时带 COLOR_0。贴图区约 4.6 MB；GLB 24.7 MiB（25,870,364 B，≤35 MB）。
- 注：EEVEE 的旧 Noise→Bump 已移除（被真实 normal map 取代）；不导出 world/sun（由 viewer 负责）。
- 材质槽仍保留原命名（step_top_* / parapet / stone_trim_* / ...），web-v2 无需改。

### 10.2 松树（不再是团块 / 纸片）
- 重写 `build_vegetation`：松 = 锥形主干（5 面、5 点）→ 6–8 根主枝（4 面锥管）+ 每主枝 2 根二级细枝（3 面）+ 针叶喷雾卡。
- 针叶卡：每喷雾 = 2 片十字交叉的直立 alpha 卡片（`needle_spray.png`，4 tris）；每棵树 ~43 喷雾（顶部 3 + 主枝 3 + 细枝 2）；150 株近景松 → `Vegetation_Needles` 28,176 tris；260 株远景松用 1 根干 + 3 喷雾（`add_far_pine`）；26 株秋叶树用 `autumn_spray` 卡。
- 保留 150 灌丛（低模团，占比小）；删除秋色团块灌丛。
- 结果：`Vegetation_Pines 58,712 tris`（干/枝，树皮贴图） + `Vegetation_Needles 28,176` + `Shrubs 3,000`。

### 10.3 题刻 / 匾联审计改正（依据 research/v2/inscriptions.md）
- **南天門匾**：右起繁体 — 画面左→右「門 天 南」；原「南天门」LTR 简体错误已改。
- **南天門楹联**：繁体，右柱上联「門闢九霄 仰步三天勝跡」、左柱下联「階崇萬級 俯臨千嶂奇觀」（2026 官方页作“千障” → 存异，未定）。
- **摩空閣**：改繁体「摩空閣」并按通例右起（画面 閣空摩）；照片过曝不能证字序，注明。
- **升仙坊**：保留「坊 仙 升」右起；用「升」非「昇」（照片右字疑日头，录文均作升 → 存异）。
- **崖刻**：全部繁体；按 tsgw 石刻登记重排 —— 天門雲梯 s642 东（升仙坊东南约10m，原660）；如登天 s680 西 3 字（原 455 西「如登天际」，志书异文）；天門長嘯 s600 东（原397）；層崖空谷 s631 西（原520）；神貺崇朝 s650.5 东（原712）；天地交泰 s639.5 西（原566 东 → 侧向纠正）；龍門 s341.5 西（原337，合理微调）；新增 飛龍岩/翔鳳嶺/知止觀止/唯天為大/絕頂雲峰/崧高峻極/神功利濟/東皇天路。
- **删除 4 通无据石碑**：十八盘/泰山、龙门坊/遗址、升仙坊/明建、乾隆末年改建盘道（《泰山志》散文，非刻石）。
- layout 新增 `inscriptions`（20 条：文字/读向/位置/证据/存异）与 `inscriptionsRemoved` 清单。固定机位更新：`tianmen_yunti`（s633→642 东崖）、`ruden_tianji`（s671→680 西崖「如登天」）。
- 未做（有据但未建模，审计 S-17–S-19）：清光绪柳堂《南天門銘》刻石、元《天門銘》碑、清乾隆《十八盤》詩刻 — 在 layout.notes/research 说明。

### 10.4 建筑细节 & 宏大感
- 南天門：重檐上下檐加 **瓦當**（前/后共 108 个六面圆瓦头）、重檐下加 **斗拱带**（蓝/金/赭三段小斗拱 38 组，前排）、原瓦垄/戗脊/正脊吻保持；屋面金瓦 + 灰瓦贴图 + 瓦垄法线。
- 升仙坊：石雕庑殿顶加 18 个瓦當（六面石瓦头）。
- 崖壁：崖顶 H 保持 56→138 m（y max 423.8）；层理/裂隙 normal + 苔藓贴图；远山裙 800×1000 m 继续留（overview 不悬空）。
- 曾试：mist 半透明卡片 & World Volume Scatter——EEVEE 出白块/全黑，已回退（留在 `build_mist`/未调用；`make_textures.make_mist` 产物保留）；本轮不把 mist 放进 GLB，留给 web-v2 的大气/雾在运行时实现（见 layout.notes）。

### 10.5 本轮验证（Round 2）
- GLB 25,870,364 B / **324,673 tris** / 568,839 glTF verts / 17 nodes / 48 materials / 20 images / 72 textures / 79 prims；sha256 `3d23e4e6b709f5ab120fd97951793fc9559e5a77f0e3d83f11c968cb1625a555`。
- `validation.json`：textures_embedded / normal_maps_present / alpha_mask_present / triangles_in_120k_700k / bytes_le_35mb / steps_total_1633 全 true。
- `node scripts/v2/validate-v2.mjs` → 69 checks, 0 failures（其打印 320,673 见上）。
- 14 张 1440×810 机位图全部按新 build 重渲染（renders/cameras/*.png）；compare-01 更新。
- 残余 QA：Nantianmen_GateTower 1 个退化面（advisory）；terrain 法线在 2.4 m 网格上有轻微分面感；松针卡为 alpha-tested 平面（侧视较薄）；unverified 项已在 inscriptions 里存异。
