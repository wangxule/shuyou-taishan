# batch-upper-a — 对松山 · 升仙坊 · 南天门（M2 簇）

> 簇：`batch-upper-a`（task-23）；站点：`duisongshan`、`shengxianfang`、`nantianmen`。
> 工程：`models/v2/projects/batch-upper-a/`（`r2lib.py` = 从 R2 shibapan 抽出的构建/题刻/贴图库；`sitekit.py` = 本地站点地形/台阶/栏杆；`build_<id>.py`；`cam_<id>.json`；`render_cams.py`；`scene_<id>.blend`；`deliverables/<id>.glb`）。
> 全部 1:1 米制，+X 东 / +Y 上 / +Z 南；贴图内嵌（无外链）；未改 pilot / src / data。

## 1. 交付清单

| id | GLB | tris | 顶点 | 字节 | 材质 / images / textures | baseColor / normal / MASK | 相机 |
|---|---|---:|---:|---:|---|---|---:|
| duisongshan | `public/v2/models/landmarks/duisongshan.glb` | 95,508 | 174,363 | 10,001,144 | 22 / 13 / 37 | 20 / 17 / 2 | 5 |
| shengxianfang | `public/v2/models/landmarks/shengxianfang.glb` | 39,580 | 65,508 | 6,075,812 | 30 / 13 / 54 | 28 / 26 / 2 | 5 |
| nantianmen | `public/v2/models/landmarks/nantianmen.glb` | 45,473 | 76,535 | 6,971,500 | 42 / 17 / 65 | 34 / 31 / 2 | 5 |

layout：`public/v2/layout/{duisongshan,shengxianfang,nantianmen}.json`；渲染：`models/v2/projects/batch-upper-a/renders/<id>_<cam>.png`（1440×810，EEVEE）；统计：`stats_<id>.json`；sha256 见各 layout.stats.sha256。

自检：3 件 GLB 直读（POSITION/index accessor）tri 与 layout.stats 相符；图片 `uri` 计数 0（全内嵌）；`node scripts/v2/validate-v2.mjs` → 71 checks / 0 failures（该脚本当前只遍历 3 个 pilot 布局，不覆盖新 landmark 布局）；layout 字段另以 `_check_layouts.cjs` 自检（cameras 2–5、hero 存在、refs 文件存在、bbox/dims 一致）。
**相机约定已确认**：`src/v2/PilotViewer.tsx` 读入全部 layout 相机并动态放宽 `maxPolarAngle`（`maxCameraPolar+0.03`），故含仰视机位（如 hero 仰望）也可精确到达；未改 viewer。

## 2. 复用 R2 十八盘构成

- `r2lib.py`：从 `models/v2/projects/shibapan/build.py` 以 AST 抽出 R2 审计后的函数与材质块（`MATDEF` 30 材质、`UV_TILE`、`_apply_tex`、`build_shengxianfang`、`build_nantianmen`、`_roof_tile_surface`、`add_inscription`、`NeedleBuilder/add_cross_spray/add_pine/add_far_pine`、`_fbm` 等）；`textures/` 复制自 R2（granite×3+normal、cliff+normal、inscr、redwall、roofgold、roofgrey、metal、bark、needle_spray(-l)、autumn_spray 等）。
- **升仙坊**：直接调用 R2 的 `build_shengxianfang`（2.82×4.6 m 石坊：四柱三间、额板、五斗、石雕庑殿顶、抱鼓石、石瓦當 18）；`L.arch_frame()` 重定向到本地原点。
- **南天门**：直接调用 R2 的 `build_nantianmen`（城台 9.65×6.26×4.7 m、椭圆券门 3.7×3.25、18 段石券圈、摩空阁重檐、108 瓦當、38 组斗拱、翼墙、台地 34×36 m、关帝庙、台地石栏）→ 全复制。
- 新增的只是**局部环境**：按站点设计的台阶/平台/栏杆/局部悬崖高度场/针叶松/落石（`sitekit.py`）。因此三件是独立 1:1 站点模型（bbox 60–135 m），不是 800 m 走廊的切片导出。
- 所有 `_tex` 贴图来自 `batch-upper-a/textures`（同 R2 源，无外链）。

## 3. 逐站

### 3.1 shengxianfang 升仙坊（elevationM 1341）
- 局部站点：原点 = 石坊中心、平台地面 y=0。石坊前（南）0.30/0.162 台阶 12.9 m（s 630–642.9，自 y −6.97 升至 0）；平台 s 642.9–649.85（宽 4.3 m）；其后紧十八 s 649.85–688（tread 0.23、rise 0.1586 近似，局部 0.69 坡度）+ 3 m 平台 s 664–667 + 上端平台 s 688–700；两端平台到 s 626 / 700。栏杆按站位两侧（望柱 2.8 m 一根、铁扶手、压顶、栏板）；地形 1.35 m 网格、x ±30 / z −52…22，连续 UV (s/12,(y+195)/12) + 顶点色 tint + cliff normal。
- 额外：10 块题刻 → 最后保留 6 块（见 §4）。16 株近景松（`add_pine`：主干 5 面 + 6–8 主枝 + 2 级细枝 + 十字 alpha 针叶卡）+ 26 远松 + 18 落石。
- 相机（5）：`hero`（s632 仰望石坊，fov48）、`detail_plaque`（额板「坊仙升」,fov36）、`detail_roof`（五斗/石雕顶,fov42）、`tianmen_yunti`（崖刻天門雲梯,fov40）、`lookback`（紧十八回望升仙坊，y 17.62→1.8）。
- 局限：地形/树木为程序化；远景南天门留白；层叠的 6 块崖刻仍略密（审计要求的位置关系所致）；1.35 m 网格崖面较平滑；无雾。

### 3.2 nantianmen 南天门（含摩空阁）（elevationM 1416）
- 原点 = 城台中心、城台地面 y=0；门洞正立面 z≈+3.13；台地自 z≈+0.2 向北至 z≈−36（34 m 宽）；城台前平台/坡道 z 6.2→0.15（宽 3→12 m 渐变）+ 紧十八石阶 z 6.2→26（86 级，tread .23/rise .69 斜率）+ 南端平台 z 26–30；台地后山体 z<−36 抬升。
- 环境：局部崖壁 1.5 m 网格（x ±44，z −52…38）+ 16 近松（避开正前廊道 z 2–25 以免遮门）+ 22 远松 + 16 落石；栏杆沿台阶/坡道至城门。全部重檐瓦當/斗拱/瓦垄细节沿用 R2。
- 相机（5）：`hero`（台阶仰望，pos 0,−6.49,18 → target 0,4.6,0, fov46）、`detail_plaque`（匾+楹联，fov34）、`detail_mokongge`（重檐歇山+摩空阁匾，fov36）、`overview`（东南高位，fov50）、`three_quarter`（东南 3/4 俯瞰，fov44）。
- 局限：地形为局部估；`overview` 右侧有近景山体略挡（可见门楼、城台、台阶）——`three_quarter`/hero 更佳；未做元《天門銘》碑/柳堂南天門銘刻石/乾隆十八盤詩刻；未做天街远景；无雾。

### 3.3 duisongshan 对松山
- 无专门实拍照片（`research/v2/inscriptions-batch.md` §6.1：无照片，只有 B/C 级文献）→ `references: []`，外观按《泰山志·对松山》文字 + R2 岭谷语汇**艺术化推定**（明确不冒充测绘）。
- 地形：x ±68 / z ±58，1.9 m 网格，双峰（西峰 (−30,−6) 、东峰 (30,−10)，峰值 46/52 m 叠加，ymax ≈ 93.5）；谷底盘道 y = clip((45−z)·0.20,0,18)（z 45→−26 缓升），两侧山体经 `smooth(1,18,d)` 掩蔽峰体贡献，留出 ~6.4 m 宽谷底 + 2.8 m 铺石盘道；崖面带层理/苔与 normal。
- 松海：120 近景松（`add_pine`，4.4–9.4 m；枝干 + alpha 针叶卡，须离中线 ≥4.2 m）+ 260 远景松（`add_far_pine`）+ 34 落石。`Vegetation` = Pines（枝干 MB）+ Needles（`NeedleBuilder`）+ Boulders。
- 对松亭：六柱六角攒尖小亭（灰瓦、朱柱、石基、坐凳石栏），位于 (4.9, 9.0) 盘道东侧；**示意配景**，无实测形制来源，不作主景。
- 题刻（5）：松門、松雲絕壁、舉足騰雲、永居九幽、發育萬物峻極于天（见 §4）。
- 相机（5）：`hero`（南侧高位看双峰，pos 0,46,82 → target 0,40,−8, fov55）、`hero_valley`（东南侧望，30,52,40→0,30,−10）、`pines`（松林+对松亭，fov50）、`inscriptions`（松雲絕壁，fov47）、`overlook`（西岭俯瞰）。
- 局限：峰高/相对高差为意境推定（非 DEM）；松为 alpha-tested 平面卡（侧视薄）；无云海/雾（EEVEE 的 alpha mist/World Volume 试过回退）；无远景山脊/升仙坊方向。

## 4. 题刻 / 匾联（逐字来源与采信）

审计依据：`research/v2/inscriptions.md` §4（R2 审计）+ `research/v2/inscriptions-batch.md` §6（M2 速查）。

### 4.1 南天门（nantianmen）
| 位置 | 文字（繁体，原读向） | 画面/排布 | 证据 | 采信/存异 |
|---|---|---|---|---|
| 门额 | **南天門** 右起 | 观者左→右 **門 天 南** | nantianmen-4（A）；tsgw 石刻库 1936 年 284×53cm | 定 |
| 右柱上联 | **門闢九霄 仰步三天勝跡** | 竖排，上联在观者右 | nantianmen-4（A）；tsgw 2021 题联页 | 定；「勝跡」依 2021 页 |
| 左柱下联 | **階崇萬級 俯臨千嶂奇觀** | 竖排，观者左 | nantianmen-4（A）；tsgw 2021 题联页 | 采「千嶂」；tsgw 2026 页作「千障」→ **存异，无法确认** |
| 摩空阁额 | **摩空閣**（按通例右起） | 观者左→右 **閣 空 摩** | tsgw 石刻库：民国王易门书刻 1936 年 67×145cm；照片过曝 | 文字有据；**字序无照片证据**，按通例右起；注明 |

未做（有据）：元《天門銘》碑（南天门西南石棚，杜仁杰撰）、清光绪柳堂《南天門銘》刻石（升仙坊北15m）、清乾隆《十八盤》詩刻（紧十八盘东5m）。

### 4.2 升仙坊（shengxianfang）
| 位置 | 文字 | 证据 | 存异 |
|---|---|---|---|
| 额板 | **升仙坊**，右起（画面 坊／仙／升） | shengxianfang-1（A）；tsgw 石刻库「升仙坊题额」43×211 cm | 右字上半疑「日」头（昇?）→ 照录文用「升」；**昇/升 无法确认** |

崖刻（繁体，按 tsgw 石刻登记位置；`s`= 升仙坊 648.5 站位）：
| 文字 | 模型 s / 侧 | 官方登记 | 证据 |
|---|---|---|---|
| 天門雲梯 | 642.0 东 | 升仙坊东南约 10m | tsgw p43；萧娴 1983，300×150 |
| 天地交泰 | 639.5 西 | 升仙坊西约 10m | tsgw p41；乾隆四十八年 何有炳书 |
| 神貺崇朝 | 650.5 东 | 升仙坊东约 6m | tsgw p40；乾隆五十七年 1792 |
| 飛龍岩 | 659.0 东 | 升仙坊北约 9m | tsgw（明隆庆 1567 刘翾） |
| 翔鳳嶺 | 662.0 西 | 升仙坊北约 12m | tsgw（明隆庆） |
| 層崖空谷 | 631.0 西（侧为推定） | 升仙坊南约 19m（侧未载） | tsgw p39；川东苏进题 |

未做（有据，见 `inscriptions.md` §4.2）：唯天為大、知止觀止、絕頂雲峰、東皇天路、神功利濟、崧高峻極、天門長嘯、如登天（3 字，升仙坊北 30m 西）、龍門、清乾隆《十八盤》詩刻、清光緒柳堂《南天門銘》刻石等。
删除（无据）：原 R2 前稿的 4 通石碑（十八盤/泰山、龍門坊/遺址、升仙坊/明建、乾隆末年改建盤道）——本簇从未建立。

### 4.3 对松山（duisongshan）——全部 B 级（志书文字，无可读照片）
| 文字 | 模型位置 | 依据 |
|---|---|---|
| **松門** | 谷口，盘道南段东侧（s=20） | 《泰山志·对松山》 |
| **舉足騰雲** | 谷口，盘道中段东侧（s=30） | 同上 |
| **松雲絕壁** | 谷口/中段西崖（s=50） | 同上 |
| **永居九幽** | 西崖（s=60） | 同上（「西崖线刻」） |
| **發育萬物峻極于天** | 谷口，盘道南段东侧（s=15） | 同上（8 字） |

位置仅为「谷口诸刻」「西崖线刻」的示意排布，**无坐标级证据**（`inscriptions-batch.md` §6.1 记：无照片→B级）；未引用 t158 航拍（无字）。`duisongshan` 无匾联/碑记。

## 5. 局限与诚实声明

- 地形均为程序化局部大形（18–20 m 见方到 130 m 见方），非 DEM/实测；峰高、坡度、台地形状为推定。
- 3 件都只做「站点范围」：不含其它站；`shengxianfang` 远景南天门、`nantianmen` 天街方向、`duisongshan` 周边山脊均留白。
- 材质：baseColor+normal 为主，粗糙度/金属度用标量；无 AO/roughness 贴图。alpha 针叶为 MASK。
- 建筑本体完全复用已过 R2 审计的几何与题刻（未改字/未缩放）；新增环境（台阶/地形/松树）是首次用于 M2，优先级低于建筑本体。
- 无雾/云海；未做 S-17–S-19 类有据未建的碑刻；题刻异文（千嶂/千障、升/昇、摩空閣字序）已在 layout.inscriptions 标注。
- `validate-v2` 目前不检查 26 个新 layout（只 3 pilots）→ 已用自检脚本覆盖字段契约；正式 26 站 gate 由 lead 执行。
- 时间盒：本簇约 60 分钟完成（含重渲染与 2 次地形返工）。

## 6. 复跑

```powershell
cd models/v2/projects/batch-upper-a
& "D:\tool\Blender 5.2\blender.exe" -b --factory-startup --python-exit-code 1 -P build_shengxianfang.py
& "D:\tool\Blender 5.2\blender.exe" -b scene_shengxianfang.blend -P render_cams.py -- shengxianfang
& "D:\tool\Blender 5.2\blender.exe" -b scene_shengxianfang.blend -P "D:\project\opensource\dsh-blender-anything\scripts\ba_blender.py" -- export --outdir deliverables --basename shengxianfang
# 同样对 build_nantianmen.py / build_duisongshan.py 执行
node _stats.cjs   # 生成 stats_<id>.json
```
（同法已对 nantianmen、duisongshan 执行；layout 由脚本汇总 stats + cam json 生成。）
