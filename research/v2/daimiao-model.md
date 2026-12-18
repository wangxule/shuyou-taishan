# 岱庙 Daimiao — M1 1:1 样板模型研究记录

> 任务：M1 1:1 岱庙 pilot（task-9）· 模型：`public/v2/models/pilots/daimiao.glb` · 布局：`public/v2/layout/daimiao.json` · 工程：`models/v2/projects/daimiao/` · 2026-12-18
> 工具链：dsh-blender-anything v0.7.0（ingest → plan → build → EEVEE render/review → export）+ Blender 5.2.1 headless。

## 0. 一句话结论

按 1:1 米制从零程序化生成岱庙中轴 + 城垣 + 三路侧院 + 天贶殿可走入室内：**城垣本体 405.7 m（南北）× 236.7 m（东西）原样不压缩**；因遥参亭（66.2 m）与岱庙坊在城垣以南，整包络为 **236.7 × 527.3 m**（详见 §2）。GLB **281,748 三角面 / 640,546 顶点 / 53 材质 / 30 张自包含贴图 / 25,095,088 B（23.9 MiB）**；稳定节点含 `Structure_*`、`Interior_天贶殿`、`Portal_*` 12 个。全流程 6 轮 build，自动验收 6/6 通过。

## 1. 交付物清单

| 产物 | 路径 | 备注 |
| --- | --- | --- |
| 最终 GLB | `public/v2/models/pilots/daimiao.glb` | 25,095,088 B；glTF 2.0；Y-up |
| 布局清单 | `public/v2/layout/daimiao.json` | 15 相机 + interior + references + portals + stats |
| 工程 | `models/v2/projects/daimiao/` | project.json / plan.json / plan.md / build.py / kit.py / scene.blend / render_hero.py |
| 证据 | `references/reference.json`、`references/EVIDENCE.md`、`references/satellite/` | 10 张参考图（8 张官方实景 + 2 张 z19 卫星量测图） |
| 贴图 | `textures/`（33 文件） | 全部由 `scripts/gen_textures.py` 程序生成，无外部版权图 |
| EEVEE hero | `renders/hero/01..15_*.png` | 15 张 1600×1000 / 1600×900 / 1400×800，见 `render_hero.py` |
| 插件自动视图 | `renders/iter-04/{front,iso,top,right}.png` | 插件 ortho 机位，1400² |
| 复核 | `reviews/compare-01.jpg`、`reviews/compare-02.jpg`、`reviews/iterations.json` | 6 组 reference↔render 对比 + P2/P3 缺陷台账 |
| 导出 | `deliverables/daimiao.{glb,blend}`、`manifest.json`、`REPORT.md`、`export-report.json` | 来自 `blender_anything_run export`（basename=daimiao） |

**节点结构（GLB 32 nodes = 20 mesh + 12 Portal empty）**

- Structure：`Structure_CityWall`（城垣/城堞/仰高门/见大门/东西华门）、`Structure_角楼`、`Structure_正阳门_五凤楼`、`Structure_遥参亭`、`Structure_岱庙坊`、`Structure_配天门`、`Structure_仁安门`、`Structure_天贶殿_Exterior`、`Structure_后寝宫`、`Structure_厚载门_望岳阁`、`Structure_汉柏院`、`Structure_东御座`、`Structure_唐槐院`、`Structure_雨花道院`、`Structure_后花园_金阙铁塔`。
- `Interior_天贶殿`：独立可走进入的室内网格（地面、壁画、藻井、神龛、神像、供桌、匾）。
- `Corridors_环廊`、`Props_碑刻香炉石狮`、`Vegetation_古柏古槐`、`Ground_岱庙`。
- `Portal_*`（12）：遥参亭、岱庙坊、正阳门、配天门、仁安门、天贶殿、后寝宫、厚载门、东华门、西华门、汉柏院、东御座（位置见 layout.portals）。

## 2. 尺度定标与坐标（重要决策）

- 合同：1 unit = 1 m；**+X 东、+Y 上、+Z 南**；ground y=0；原点=场地中心。GLB 经 `export_yup` 后已符合此约定；`scene.blend` 内为 Blender 常规 Z-up（X 东 / Y 北 / Z 上，纯旋转 90° 导出，不缩放）。
- **主轴线不是正南北**：Esri World Imagery z19 正射（0.241 m/px，2026-12-18 取 88 张瓦片拼接）量得 遥参亭正殿 (1161,3064px) → 厚载门 (914,1105px) 的轴线相对真北偏西 **7.2°**（atan 247/1959）。按合同局部轴约定把**场地主轴对齐 −Z**（整体纯旋转 7.2°，建筑尺寸不变）。
- **“405.7 m”的口径**：官方与《泰山志》：「庙南北长 406 米，东西宽 237 米」「下宽 17.9、上宽 10.8、最高 8.2 米」。卫星量测城垣轴线 1683 px ≈ 405.7 m、城垣宽 982 px ≈ 236.7 m，吻合。**遥参亭（志书 66.2 × 52 m）在城垣之外**（“庙前有遥参亭”），再加岱庙坊与前导段，实测全轴 ≈ 527.3 m。经 lead 裁定：**城垣 405.7 m 原样 1:1，不压缩院内纵深**；把遥参亭+岱庙坊置于城垣南侧外扩，layout `dimensionsM` 用整体 bbox（z=527.3），notes 里拆开写。旧《泰安市志》「南北长 465.7 米」或为含遥参亭之旧测，存此备查（与现测 527.3 m 不符，采用卫星量测+官方 405.7 的组合口径）。
- 原点：**城垣矩形中心**（中轴 × 城垣南北中点）。所以 正阳门中心 z=+193.9（y 向上、z 南向），城垣外缘 z=+202.85 / −202.85，x=±118.35。整包络 bbox：x∈[−118.35,118.35]，y∈[−0.35,24.20]，z∈[−203.9,323.4]。
- 所有建筑本体尺寸 1:1 按志书；**只对“院落→建筑中心”的间距做卫星配准（±3 m，estimated）**，未整体缩放。

### 轴线 z 坐标（m，+Z 南）

| 节点 | 主轴 z | 说明 |
| --- | ---: | --- |
| 遥参坊 | +321 | 4 柱 3 间石坊，铁狮一对；南端界 |
| 遥参亭·南山门 | +312 | 3 间 12.95×5.8 m，通高 7.6 m |
| 遥参亭·正殿 | +280.5 | 5 间 19.15×11.4 m，通高 11.9 m，台基 21.5×14.4×0.65 |
| 遥参亭·北山门 | +250.6 | 同南山门 |
| 岱庙坊 | +228 | 4 柱 3 间 3 楼石坊 9.8×3.0×11.3 m |
| 正阳门（五凤楼） | +193.9 | 城台 8.2 m 高，5 间 24×9.5 m，总高 19 m |
| 配天门 | +96.3 | 5 间 25.35×10.5 m，通高 11.1 m，单檐歇山 |
| 仁安门 | +35.9 | 5 间 25.25×11.15 m，通高 11.0 m |
| 天贶殿 | −80.8 | 9 间 43.67×17.18 m，通高 22.3 m；台基 49.82×35.2 m；露台 29.5×21.85 m |
| 后寝宫 | −126.5 | 5 间 23.1×13.27 m，通高 11.7 m；东西寝殿 12.7×9.45×9.6 m @ x=±20.6 |
| 厚载门 | −193.9 | 城台 7.6 m + 望岳阁 5 间重檐歇山，总高 ~15.9 m |
| 城垣北外缘 | −202.85 | — |
| 城垣南外缘 | +202.85 | 正阳门城台外缘 z=203.9（含出挑） |

侧院（z 沿轴、x 横向，estimated）：汉柏院 x 42..100 / z 66..130（炳灵门 @71,128；汉柏亭 @71,96；5 汉柏 (53,86)(63,79)(88,85)(90,104)(60,113)；南茶亭 @87,118；碑列 x=97）；东御座 x 52..102 / z −152..−94；唐槐院 x −100..−42 / z 66..130（唐槐 @−68,96；古槐抱子 @−56,104）；雨花道院 x −100..−56 / z −152..−96；后花园（z −134..−190）铜亭 @48,−160、铁塔 @−40,−160；御碑亭 @±24.6,−21。环廊：x=±31.8、z −112..29，北廊 z=−113.5。阁老池 @(0,−66)，扶桑石 @(0,−57.5)，孤忠柏 @(0,−52.5)。东华门/西华门 z=−70。

## 3. 量测依据（measured）

来源均为公开资料，检索 2026-12-18：

| 内容 | 数值 | 来源 |
| --- | --- | --- |
| 城垣 | 405.7×236.7 m；下宽 17.9 / 上宽 10.8 / 高 8.2 m；南 5 门（正阳、掖门×2、仰高、见大）、东华/西华/厚载门；四角角楼 | 泰山管委《岱庙（景点介绍）》；《泰山志》1·岱庙 |
| 天贶殿 | 9 间 43.67 m × 进深 17.18 m（志书「4 间」/官方「5 间」并存，柱网按 5 间）; 通高 22.3 m；台基 49.82×35.2 m + 殿基 45.67×19.75×0.6；露台 29.5×21.85 m；60 柱、柱径 0.78 m、前廊柱距 1.48 m；正间 5.3 次间 4.5 再次 4.0 末次 3.75 稍间 3.8 m；壁画 3.3×62 m；重檐庑殿黄琉璃瓦 | 《泰山志》1·岱庙；《泰安市志》3·880；泰山管委 |
| 天贶殿内部 | 泰山神像 4.4 m；『配天作镇』（康熙）『大德曰生』（乾隆）；明间/次间藻井；东/北/西三面壁画；铜五供 | 泰山管委；百度百科「天贶殿」 |
| 配天门 | 5 间 25.35×10.5 m，通高 11.1 m；黄琉璃瓦九脊歇山；铜狮一对 | 《泰山志》/《泰安市志》 |
| 仁安门 | 5 间 25.25×11.15 m，通高 11.0 m；石狮一对 | 同上 |
| 后寝宫 | 中殿 5 间 23.1×13.27 m，通高 11.7 m；东西寝殿 12.7×9.45 m，通高 9.6 m | 《泰山志》/《泰安市志》 |
| 正阳门 | 总高 19 m；五凤楼 5 间、高 11 m、九脊单檐歇山黄瓦、24 根四方明柱；门洞宽 4.03、进深 17.7 m、高 4.97 m | 百度百科「正阳门」；泰山管委 |
| 岱庙坊 | 4 柱 3 间 3 楼；宽 9.8 m、深 3 m、通高约 11.3 m；柱联/石狮/抱鼓石 | 百度百科；泰山管委；《泰山志》 |
| 遥参亭 | 院 66.2×52 m；正殿 5 间 19.15×11.4 m 通高 11.9 m；南山门 12.95×5.8 m 通高 7.6 m；配殿 10.8×7.75 m 通高 7.9 m | 《泰山志》1·岱庙 |
| 铜亭（金阙） | 面阔 4.45 m、进深 3.27 m、高 5.6 m，重檐歇山，明万历四十二年铸 | 田承军《泰山文物｜岱庙的铁塔和铜亭》 |
| 御碑亭 | 方形 6.2×6.2 m，通高 7.9 m，四通柱，重檐歇山黄瓦 | 《山东省志·泰山志》相关条（省情网 page 346） |
| 汉柏亭 | 通高 5.75 m，卷棚歇山灰筒瓦，3 层台基 | 百度百科「汉柏院」 |
| 汉柏 | 5 株（汉柏院），传汉武帝所植 | 泰山管委；《泰安市志》 |
| 厚载门 | 门洞 4.6 宽、进深 14、高 4.35 m；望岳阁重檐歇山 165 m² | 百度百科「厚载门」 |
| 平面/距离 | 上面 §2 的 z 坐标、侧院矩形 | Esri World Imagery z19 正射量测（0.241 m/px，见 `references/satellite/`） |

### 卫星量测方法（可复核）

- Esri World Imagery z19 瓦片（`server.arcgisonline.com/.../World_Imagery/MapServer/tile/19/{y}/{x}`），中心 36.194667N,117.124528E；拼成 2048×3840 px 正射（0.2410 m/px）。文件：`references/satellite/daimiao_sat_z19_big.jpg`、`local_grid_inside.jpg`（叠加本地米制网格）。
- 橙色屋顶色块 blob（OpenCV connectedComponents 阈值）得到中心像素：天贶殿 (972,1570)、后寝宫 (946,1382)、厚载门 (914,1105)、仁安门 (1036,2050)、配天门 (1066,2299)、正阳门 (1118,2717)、遥参亭正殿 (1161,3064)。以 (1118,2717) 为原点旋转 7.2° 后得 §2 表；天贶殿屋顶色块 197×121 px ≈ 47.5×29.2 m（含出檐，与 43.67×17.18 m 柱网+出檐相符）。
- 城垣：轴线 正阳门 y=2717 → 北墙 y≈1034（1683 px=405.6 m）；城垣宽（x=±490 px）≈ 982 px=236.7 m。

## 4. 估计、形制推定与艺术复原（estimated）

| 项目 | 处理 | 依据 |
| --- | --- | --- |
| 院落到建筑中心距离 | 卫星配准 ±3 m | §3 量测 |
| 侧院四至、廊庑、配殿的位置与开间 | 卫星判读 + 形制推定 | 卫星、泰山志描述（汉柏院/东御座/唐槐院/雨花道院） |
| 御碑亭位置 (±24.6,−21)、阁老池/扶桑石/孤忠柏 | 志书文字 + 形制推定 | 「露台南有孤忠柏，南为扶桑石，再南为阁老池」 |
| 厚载门望岳阁、东西华门门楼尺寸 | 部分推定 | 只有「门洞 4.6×4.35 m、重檐歇山 165 m²、通高 9.2 m」等零星数据 |
| 天贶殿室内：神像/神龛/藻井/天花板/供桌/五供/拜垫 | **艺术复原**（程序生成，非文物扫描） | 志书与官方文字描述；4.4 m 像高；『配天作镇』『大德曰生』 |
| 壁画《泰山神启跸回銮图》 | **程序生成示意纹理** 4096×256（山、云、车马/仪仗剪影、题名边饰），不冒充实拍 | 高 3.3 m、长 62 m、675–697 人；本次不复制原画 |
| 屋面：正脊/垂脊/脊兽/鸱吻/翘角 | 曲面檐坡 + 管状瓦纹贴图 + 几何脊线/鸱吻/脊兽 | 参考照片轮廓 |
| 匾额/柱联文字 | 程序渲染：宋天贶殿/配天门/仁安门/正阳门/厚载门/后寝宫/遥参亭/汉柏院/东御座/炳灵门/岱庙坊/配天作镇/大德曰生/岱庙；岱庙坊南北柱联（4 条） | 泰山管委原文 |
| 树 80+、石碑 30+、石狮/铜狮、香炉、铜亭/铁塔 | 程序化造型（形制推定） | 参考照片 + 志书 |
| 瓦垄数量、斗拱细部（单翘重昂七踩→几何简化 3 层十字拱） | 简化但逐间可辨 | 参考照片 |

## 5. 建模方法

**全程序化 bpy**（`build.py` + `kit.py`，共约 1600 行；严禁手改 scene.blend）。任何一次 build 从空场景重建，产物=`scene.blend`。`scripts/gen_textures.py` 用 PIL 生成 33 张纹理（瓦、砖、红墙、石铺、彩画、格扇、天花板、壁画、匾联、碑文），再在 build 里载入。

- **Acc 累加器**：一个对象=一个多材质网格；`from_pydata` + 每面材质索引 + 每 loop UV + smooth 标记。
- **屋面**（核心）：`roof_hip`（庑殿）、`roof_xieshan`（歇山，含山花三角/垂脊/戗脊/鸱吻）、`roof_gable`（硬山/卷棚）、`roof_skirt`（重檐下檐环）、`double_eave_hip/xieshan`。全部为 **ring-loft 曲面**：从檐口矩形环逐环内收、高度按幂函数举折；四角按 `(ax·az)^4` 起翘（翼角）+ 外推；瓦纹 UV 沿檐长/坡长；加正脊、垂脊、脊兽、鸱吻几何。→ 无 box 屋顶。
- **木构**：`column`（覆盆式柱础+石柱础+收分柱身）、`dougong`（斗+3 层十字拱+金斗）、`beam_band`（彩画额枋，沿长 UV）、`facade_panels`（每间格扇/门扇+槛墙+木框）、`plaque`（匾）、`balustrade`（石栏：望柱+栏板+扶手+柱头）、`stairs`（实体踏步+垂带）。
- **城垣**：梯形截面 run（下 17.9→上 10.8，高 8.2，u=3 m 砖纹），城堞（2.8 m 周期、1.05 m 高）+宇墙；`arch_wall` 用**分条拼面**生成券门洞（前/后/洞壁/拱券 12 段），不依赖布尔；南墙 3 券（正中 4.4×5.3 m，两侧掖门 3.2×4.0）、仰高/见大 3.4×4.6、东/西华门 3.8×4.8、厚载门 4.6×4.5。正阳门中门双扇 2.2 m 红门叶内开 72°，铺首钉纹贴图。
- **天贶殿**：台基 49.82×35.2（顶 2.05）+ 殿基 0.6（顶 2.65）+ 露台 29.5×21.85（顶 2.45）+ 三面/露台汉白玉石栏；60 柱网（前/后檐各 10、侧 8、内金柱 32）；前檐 9 间隔扇（明间门洞开）；上下檐斗拱 71 攒；下檐 50×28 → 上檐 42×20.5 → 脊 22.3；竖匾「宋天贶殿」；御碑亭 2、香炉、铁桶 2、阁老池（24 边石池 + 9 玲珑石）、扶桑石、孤忠柏、石碑 4。
- **天贶殿室内**（`Interior_天贶殿` 独立对象）：室内地面（stone_floor）→ 三面壁画带（3.35..6.65 m，u 0→0.27→0.73→1 连卷）→ 天花 `ceiling.png` 3 座藻井（阶梯方井+金顶）→ 梁 5 道 → 神龛（屏板/4 金柱/顶板/金顶）→ 神像：loft 椭球袍身 8 环、袖、手、圭板、颈、头、须、冕冠（綖板）+ 冕旒 30 珠 → 供桌 + 铜五供（香炉/烛台×2/瓶×2）→ 拜垫 → 匾『配天作镇』(神龛上) / 『大德曰生』(门内，朝北)。**Layout.interior.enter** = [0,2.65,−73.2]，eyeHeight 1.65 → 眼点 y=4.30。
- **侧院**：`_court_walls` 红墙灰瓦压顶 + 缺口；汉柏院（炳灵门/汉柏亭 3 层台/南茶亭/5 汉柏/8 碑）；东御座（5 间正殿 18.8×10.1×6.9 + 2 配殿 + 垂花门 + 秦刻石示意）；唐槐院（唐槐/古槐抱子 + 延禧殿 + 碑）；雨花道院（5 间殿 + 树碑）；后花园（铜亭：石台+4 铜柱+重檐歇山铜顶；铁塔：八角 5 层）。
- **环廊**：东西廊 z −112..29（x=±31.8）+ 北廊 z=−113.5 + 南回廊接仁安门；石柱（每 2.8 m）+ 彩画额枋 + 双坡灰瓦；东西廊各 11 碑。
- **植被/小品**：柏（cypress）、槐（huai/tanghuai）、汉柏（hanbai）、松（pine）4 种程序树，80+ 株，叶团 subdiv-2 icosphere；石狮/铜狮、铁狮、香炉、铁桶、御碑亭、碑刻等。
- **纹理**：`roof_yellow/grey`（瓦垄 8 列×12 行+高光/阴影）、`brick_grey`、`wall_red`、`stone_paving/floor`、`caihua`（蓝绿金线彩画带 4 段）、`lattice`（三交六椀简化菱格）、`door_red`（81 钉+铺首）、`ceiling`（金团龙）、`mural_taishan.jpg`、`plaque_*` 14、`couplet_*` 4、`stele_*` 2。

## 6. 迭代记录（build → review）

| iter | run | 改动/发现 | 三角面 | 结果 |
| ---: | --- | --- | ---: | --- |
| — | build-…105058 | 首次跑：`main()` 定义顺序导致 NameError（part4 被插到部分 part3 之前） | — | fail |
| — | build-…105105 | 修顺序；EEVEE 枚举 `BLENDER_EEVEE_NEXT` 在 5.2 不存在 → `BLENDER_EEVEE` | — | fail → ok |
| 1 | build-…105112 | 首次成功 243,558 tris / 32 对象；发现边界异常：`facade_panels` 未加 cx（侧院立面错位到 x=0）＆`_wall_cap` 参数错位（遥参亭 x 到 315） | 243,558 | 问题定位 |
| 2 | build-…105136 | **加 90° 旋转**（Blender Z-up → glTF Y-up），天空/太阳；bounds 出现 450×545（错误未除） | 243,558 | bounds 诊断 |
| 3 | build-…105237 | 修 facade x 偏移、_wall_cap、御碑亭位置（±33→±24.6）；bounds 236.7×545×24.55 | 243,558 | 边界正常 |
| 4 | build-…105247 | 地面裁到场地包络；东/西华门 block 宽度 19→17.9；**EEVEE 4 视图**（iter-04） | 243,558 | 首轮自动视图（偏小偏暗） |
| 5 | build-…122138 | 室内部「配天作镇」匾抬高；遥参坊改「遥参亭」匾、去柱联/石狮；汉柏亭脊色；树叶 subdiv 1→2；**重做 15 张 hero 相机**（修正 Y-up ↔ Blender 坐标换算）；修 04/08/09/10 机位 | 281,754 | 15 张 EEVEE hero |
| 6 | build-…122511 | 修 `roof_gable`/`roof_xieshan` 山花扇面三角化：去掉 62 个退化三角、补回端角三角形 → meshAudit **0 退化**；compare-02；导出 25,095,088 B；**acceptance 6/6** | 281,748 | ✅ 交付 |

**自动验收**（`blender_anything_review status`，iter 6 后）：plan ✓ / buildMatchesScript ✓ / meshAudit ✓（0 deg / 0 nonmanifold / 0 loose）/ reviewAfterBuild ✓（compare-02）/ exportAfterReview ✓ / glbReadback ✓ → `acceptance.ok = true`，`missing = []`。Ledger（`reviews/iterations.json`）：5 条已接受 P2/P3（树冠低模、瓦垄贴图、室内艺术复原、侧院推定、门楼推定）。

**GLB 实测**（Node 解析，不依赖 Blender）：magic glTF v2，bytes=25,095,088；triangles=281,748（exact），accessor verts=640,546，materials=53，images=30（内嵌，2.75 MB），nodes=32（20 mesh + 12 portal），meshes=20，accessors=880；bbox min [−118.35,−0.35,−203.9] max [118.35,24.2,323.4]（Y-up，+Z south）。根节点无缩放、无旋转（几何已烘进顶点）。`Portal_*` 为 empty node。

## 7. 复核（reference ↔ render）

- `reviews/compare-01.jpg`、`compare-02.jpg`：6 组并排（岱庙鸟瞰↔中轴全景、宋天贶殿正面、正阳门·五凤楼、岱庙坊、铜亭、汉柏院·汉柏）。
- 15 张 hero 成图（1600×1000/1600×900/1400×800，EEVEE，AgX Medium High Contrast，exposure +0.35，渐变天空 + 主太阳 5.0 + 冷 Fill 1.1；室内 5 盏点光）：
  - 中轴：`01_hero_axis_from_south`；3/4 鸟瞰：`02_hero_iso_southeast`；正阳门 `03`；天贶殿正面 `04`（≈ref image-08 机位）、3/4 `05`、檐下近景 `06`；**室内 `07_tiankuang_interior`**；汉柏院 `08`；岱庙坊 `09`；遥参亭 `10_yaocan_forecourt`；环廊碑刻 `11`；厚载门 `12`；东侧俯瞰 `13`；配天门 `14`；铜亭 `15`。
- 读图确认：比例/中轴次序/重檐庑殿轮廓/斗拱+彩画+匾额/格扇/石栏/香炉/碑林/汉柏/铜亭均可辨；未发现 P0/P1 级几何错误（悬空/穿模/丢面）。已知视觉缺陷列 §8。

## 8. 已知局限

1. **风格化低模质感**：树冠为 subdiv-2 icosphere 团块，近景能看出低多边形；无写实树皮/枝叶。
2. 屋面：瓦纹是程序贴图 + 真几何脊线/鸱吻/脊兽；没有逐瓦（瓦垄）几何，极近看檐口是单层壳（无望板/椽）。
3. 斗拱为 3 层十字拱的简化几何（非逐跳单翘重昂七踩）；彩画为 4 段循环图案，非逐间题名。
4. 天贶殿室内为**艺术复原**：神像/藻井/壁画/供桌为程序化几何+示意纹理，非文物原样；壁画为程序生成的剪影式《启跸回銮图》示意（非原画复制）；神像面部简化。
5. 侧院配殿、廊庑、铜亭/铁塔的细部、后花园树石为推定；厚载门望岳阁/东西华门门楼的尺寸有推定成分。
6. 仅做 LOD0；无 LOD、碰撞盒、导览 path 数据（由 M2/M3 处理）。`Portal_*` 只是一批锚点 empty，未含 width/depth 碰撞数据（layout.portals 文字给出）。
7. 未做“完整走廊内穿行动线”的碰撞验证；`Interior_天贶殿` 地面为 y=2.65，门洞处可进入，但台阶与门洞槛的衔接为简化。
8. 自动 ortho 视图（iter-04）光照偏小偏暗：只作流程证据，最终看 hero 图（`render_hero.py`）。
9. 未包含 后花园 的全部盆景/碑刻、东御座室内、钟鼓楼（文献有载）等次要要素。

## 9. 来源

1. 《泰山志》1·岱庙 — 山东地情档案：<https://shandong-chorography.org/database/b9/section/1/article/325/>
2. 《泰安市志》3·880 第二节 岱庙 — 山东地情档案：<https://shandong-chorography.org/database/b9/section/3/article/880/>
3. 泰山风景名胜区管理委员会《岱庙（景点介绍）》：<https://tsgw.taian.gov.cn/art/2021/6/13/art_363479_10320189.html>
4. 百度百科「正阳门（泰山岱庙的南向正门）」：<https://baike.baidu.com/item/正阳门/4025163>
5. 百度百科「厚载门」：<https://baike.baidu.com/item/厚载门/20419683>
6. 百度百科「汉柏院」：<https://baike.baidu.com/item/汉柏院/8163419>
7. 百度百科「天贶殿」：<https://baike.baidu.com/item/天贶殿/11032321>
8. 田承军《泰山文物｜岱庙的铁塔和铜亭》（铜亭 4.45×3.27×5.6 m）— 泰山景区公众号
9. 《山东省志·泰山志》相关条（御碑亭 6.2×6.2×7.9 m）— 省情网：<http://119.148.161.32/sdsqw/upload/h5/FZ202101086_20211129105828/index.html?page=346>
10. Esri World Imagery z19（量测底图，2026-12-18）— `references/satellite/`
11. 参考实景图：`media/images/daimiao-1..8.jpg`（来源见 `docs/CREDITS.md` / `data/media.json`）

> 说明：本次未使用任何外部 3D 模型、照片贴图或扫描；贴图/匾联/壁画/碑文均为程序生成（`scripts/gen_textures.py`）。参考实景照片仅用于形制/配色读取。

## 10. 复跑

```powershell
# 1. 贴图（可用系统 Python，Pillow）
python models/v2/projects/daimiao/scripts/gen_textures.py
# 2. 构建 + EEVEE 自动视图（插件）
#    blender_anything_run action=build  project_dir=...\models\v2\projects\daimiao auto_render=false
#    blender_anything_run action=render project_dir=... views=[front,iso,top,right] size=1400 engine=eevee
# 3. hero 15 机位（Blender CLI）
& 'D:\tool\Blender 5.2\blender.exe' -b models/v2/projects/daimiao/scene.blend -P models/v2/projects/daimiao/render_hero.py
# 4. 复核 + 导出（插件）
#    blender_anything_review action=compare ...
#    blender_anything_run action=export project_dir=... basename=daimiao
# 5. 拷贝 deliverables/daimiao.glb → public/v2/models/pilots/daimiao.glb
```

**注意（工具层）**：本轮后半段 `blender_anything_run`（build/render）的返回值在 SDK 校验时偶发 `value.engineId must be a string`（工具输出缺少 engineId）。动作本身已在磁盘成功（`runs/<id>/summary.json`、`scene.blend` mtime 可证），故 build/export 的结果以 `runs/*/summary.json` 与 `deliverables/` 为准；`review status`、`plan`、`compare` 返回正常。记录于此供 lead 参考。

## 11. 与 web-v2 的接口

- `public/v2/layout/daimiao.json` 字段严格按 PILOT_CONTRACT：`id,name,glb,units,dimensionsM,bbox,originNote,cameras[{id,name,position,target,fov}],defaultCamera,orbit,interior,references[{file,caption}],stats,sourceProject,notes`；另附 `portals[]` 与 `cameras[].hFov`、`interior.eyePosition`（扩展字段）。
- `fov` = three.js PerspectiveCamera 的**垂直** FOV（单位 °）；另附 hFov 供参考（渲染时的水平 FOV）。相机位置/目标为合同轴：**x 东、y 上、z 南**（与 GLB 一致）。
- references.file 用 public 根相对路径 `media/images/daimiao-*.jpg`（8 张均存在）。
- `glb` = `v2/models/pilots/daimiao.glb`（相对 public 根）；文件在 `public/v2/models/pilots/daimiao.glb`。
- `stats`：triangles 281748 / vertices 640546 / objects 32 / meshObjects 20 / materials 53 / textures 30 / images 30 / bytes 25095088 / glbVersion 2。
- `dimensionsM` = {x:236.7,y:24.55,z:527.3}；`bbox` = {min:[-118.35,-0.35,-203.9],max:[118.35,24.2,323.4]}。

（全文完）
