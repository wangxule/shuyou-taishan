# 红门宫 · M1 1:1 三维样板 — 证据、建模与复核

> 任务：task-10 / M1 红门宫 pilot。产物：`models/v2/projects/hongmengong/**`、
> `public/v2/models/pilots/hongmengong.glb`、`public/v2/layout/hongmengong.json`、本文件。
> 流水线：dsh-blender-anything v0.7.0（ingest → plan → build ×7 → EEVEE render → compare → ledger → export）。
> 生成日期：2026-12-18（Asia/Shanghai）。

## 1. 结果一览

| 项目 | 值 |
| --- | --- |
| 最终 GLB | `public/v2/models/pilots/hongmengong.glb`；13,060,864 B（12.45 MiB，≤35 MB） |
| SHA-256 | `54C6A91064D70CD8B8DF682420C77929E3B015C3423E2760281222D380059AAE`（deliverables 与 public 副本一致） |
| 三角面 / 顶点 | 187,496 tris（目标 120k–600k）/ 257,917 Blender 顶点（glTF 按 primitive 拆分 299,919） |
| 节点 / 网格 / 材质 | 81 glTF nodes（69 mesh + 12 empty：Portal_* / POI_* / Marker_*）、52 materials、250 primitives |
| 贴图 | 49 张 PNG 全部嵌入 GLB（11+ 匾额、2 柱联、2 碑、1 彩画带、33 张平铺表面纹理）；0 外部依赖 |
| 包围盒（合同坐标） | min [-46.00, -7.95, -46.00] → max [40.00, 13.17, 70.00]；跨度 86.0 × 21.11 × 116.0 m（含地形背景与树冠） |
| 模型主体 | 红门宫建筑群约 50 × 33 m 院落（x≈−31…29，z≈−17…16）；南起一天门坊 z=56，北至盘道 z≈−41 |
| 坐标 | 1 unit = 1 m；+X 东、+Y 上、+Z 南；原点 = 飞云阁红门拱洞中心，y=0 = 拱前盘道地面；无缩放、无垂直夸张 |
| 流程证据 | `plan.json`（12 evidence / 27 parts）、`build.py`（可重跑，iter-07）、`scene.blend`、`renders/iter-01…07`、`renders/cameras/{hero,detail,overview,archways,aerial,interior}.png`、`reviews/compare-01.jpg|json`、`reviews/iterations.json`、`deliverables/REPORT.md|manifest.json` |
| 网格体检 | iter-07 `stats.meshAudit`：**Mesh QA clean**（0 non-manifold / 0 degenerate / 0 negative volume / 0 loose vertices）；无材质空槽警告 |
| GLB readback | version 2，sceneCount 1，nodeCount 81，meshCount 69，primitiveCount 250，triangleCount 187,496，materialCount 52，textureCount 77，imageCount 49，binBytes 12,866,648，warnings [] |

公开布局：`public/v2/layout/hongmengong.json` 含 6 个相机（hero/detail/overview/archways/aerial/interior）、
默认 hero、orbit、interior.enter（y=1.65 眼高）、3 张公开参考图、stats、portal/POI 锚点与 notes，字段形状与
`data/v2/PILOT_CONTRACT.md` 的 `PilotLayout` 一致（已核对 `src/v2/types.ts` 的 `PilotLayout`/`LayoutCamera`）。

## 2. 资料与证据（measured → estimated 分级）

### 2.1 主要文献（字面尺寸，measured）

1. **《泰山志》4·红门宫** — 山东地情档案 — https://shandong-chorography.org/database/b9/section/1/article/328/
   飞云阁：门楼式上下两层跨道而建；下层南北相通拱形门洞 **高 2.60 m、宽 2.95 m、进深 11 m**，镶「红门」石匾；
   上层三间 **面阔 8.1 m、前廊进深 1.95 m、殿阁进深 6.82 m**，五脊筒瓦硬山顶带卷棚悬山前廊，西侧石阶通西院。
   东院：山门西向（面阔 1.8、进深 2.1、通高 3.7，四柱四檩卷棚硬山顶）、弥勒殿三间 9.3×8.7×7.9（七架梁九檩带前廊）、
   更衣亭、南穿堂 9.2×6.9×6.5（卷棚，上筒瓦下仰瓦）。西院：东向三门（中门「红门宫」，南「泰山圣母」，北「显佑万方」）、
   元君殿 **三间 10.8×10.75×8.4**（四柱七檩五脊筒瓦硬山顶，前带四檩悬山卷棚廊）、且止亭、南茶亭（亦名合云亭）、
   道房院（正房三间、东西配房各二间），院墙、碑刻 11 通。
2. **《泰安历史文化遗迹志》13·354 红门宫** — https://shandong-chorography.org/database/b9/section/13/article/354/
   确认同上；补 更衣亭「穿堂式，三间」、且止亭「五脊硬山前步廊式，正脊施鸱吻」、南茶亭「四柱五架梁前带廊，卷棚硬山顶」、
   东院「山门向西，四柱四檩卷棚硬山顶」、飞云阁上层「高 4.25 米」。
3. **《泰安市志》3·876 中路名胜** — https://shandong-chorography.org/database/b9/section/3/article/876/
   弥勒殿「在院内坐北朝南，面阔 3 间 9.3 m、进深 8.7 m、通高 7.9 m（另一抄本 9 m），七架梁九檩带前廊」；
   更衣亭「与山门相对，穿堂式，3 间 8.5×5.7×6.6，其南头接一套间，东接后廊，临中溪」；
   且止亭「在正殿西侧，朝东，3 间 10.15×5.45×6.10，四柱五架梁六檩五脊筒瓦硬山顶带前廊」；
   茶亭「与正殿相对，穿堂式 3 间 10.30×7.65×6.85，四柱六檩六架梁卷棚硬山顶，亦名合云亭」；
   东院「山门三面，东向」→ 进一步确认两院围合关系。
4. **石坊**：
   - 一天门坊 —《泰山志》18 — https://shandong-chorography.org/database/b9/section/1/article/366/index.txt
     清康熙五十六年（1717）重建；**宽 3.55、门宽 2.65、通高 4.7 m**；二柱单门；方柱、额枋/额板/横楣、两层条石基、
     滚墩石、四斗、五脊四注石雕瓦垄顶。
   - 孔子登临处坊 —《泰山志》19 — https://shandong-chorography.org/database/b9/section/1/article/367/index.txt
     明嘉靖三十九年（1560）；**宽 6.8、通高 6.0、侧顶高 5.25；中门宽 3.17、高 3.15；侧门宽 1.1**；四柱三门；
     柱联「素王独步传千古，圣主遥临庆万年」；柱侧滚墩石上立内向雕狮；中门四大座斗、一斗三升、五脊石顶。
   - 天阶坊 —《泰山志》20 — https://shandong-chorography.org/database/b9/section/1/article/368/index.txt
     **宽 3.6、通高 6.0；门宽 2.5、门高 2.8**；八角棱柱、滚墩石、四大斗、五脊四注石顶；额「天阶」。
   - 红门宫坊 —《泰安历史文化遗迹志》13·464 — https://shandong-chorography.org/database/b9/section/13/article/464/index.txt
     **宽 3.1、通高 4.35**；双柱单门；方柱、抱鼓石、五个大斗、石雕五脊顶；额「瞻岩初步」；位西院正门前。
   - 孔子登临处坊 —《泰安历史文化遗迹志》13·462 — https://shandong-chorography.org/database/b9/section/13/article/462/index.txt
     额板「孔子登临处」、柱联、两侧碑：**东「登高必自」碑、西「第一山」碑**；坊立于 11 级台阶之上（《泰安地区志》）。
   - 一天门石坊群 —《泰安市情》2016-2 — https://shandong-chorography.org/database/b9/section/13-newsite-3510/article/461/
5. **泰山管委官网**：古建筑·红门宫 https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320987.html
   （「依托大藏岭地形呈倒凹字形布局，东、西两院通过飞云阁跨道相连」「门坊一体式石构建筑」「碑刻 11 通」）；
   红门游览线 https://tsgw.taian.gov.cn/art/2021/5/26/art_363479_10320188.html （关帝庙—孔子登临处—红门宫—…的次序）。
6. **形制补充**（网络检索摘要，仅作理解，不直接取尺）：红门宫为碧霞元君中庙，东院弥勒院、西院元君庙，儒释道三教合一；
   飞云阁旧祀观音，额「梯云」「普门圆应」；宫前「红门晓日」；「宫左右门额：泰山圣母、显佑万方」。

### 2.2 图像证据（已 ingest，`references/reference.json`）

| id | 文件 | 用途 |
| --- | --- | --- |
| image-01 | aerial-esri-z19-raw.jpg | Esri World Imagery z19 原图（3×3 瓦片，中心≈36.21072N,117.12167E） |
| image-02 | aerial-esri-z19-rotated.jpg | 以盘道走向（N20.9°W）旋正，10 m 比例尺；读院落地块/朝向/规模 |
| image-03 | aerial-esri-z19-zoom.jpg | 核心院落 33.6 m 视野放大（约 0.03 m/px 放大后仍模糊） |
| image-04 | hongmengong-1-east-gate-arch.jpg | 官网正面照（另一光线）：红门拱洞、红门宫坊、飞云阁阁楼、红墙 |
| image-05 | hongmengong-2-feiyun-arch.jpg | **主参考**：飞云阁正面、花砖栏杆、三间阁楼、匾额、两侧山门 |
| image-06 | pano-360-feiyun-east.jpg | 360Cities 全景东半：拱洞、花砖栏、弥勒院山门与石狮、红墙 |
| image-07 | pano-360-west-gate.jpg | 360Cities 全景西半：红门宫坊/「红门宫」「瞻岩初步」、三山门、铺地、石鼓 |
| image-08 | yitianmen-1-kongzi-arch.jpg | 官网孔子登临处坊：四柱三门、11 级台阶、柱联、第一山/登高必自碑 |

外部参考（仅本地比对，不进 GLB、不进公开 assets）：
- 360Cities 全景「泰山红门宫」— https://www.360cities.net/zh/image/taishan-red-gate-palace-taishan （摄影 landeshow，2007-09-29；版权归原作者，仅研究参考）。其下载的裁剪 panorama 仅存于项目 `refs/inputs`。
- Esri World Imagery z19（Esri / Maxar / Earthstar Geographics 等，在线瓦片）；仅用于核对平面格局，已注明为 estimated 级证据。
- 泰山晚报《泰山红门宫牌坊群的文化解码》（2025-04-10）检索摘要，仅作 7.32 m 等数字的交叉核对（本文以《泰山志》6.8 m 为准）。

### 2.3 尺寸表：measured vs estimated

| 构件 | 采用尺寸 (E-W × H × N-S, m) | 依据 / 置信 |
| --- | --- | --- |
| 飞云阁拱洞 | 2.95 × 2.60 × 11.0（半圆拱，起拱 1.125，r 1.475） | measured《泰山志》328 |
| 飞云阁城台（红墙） | 11.6 × 5.65 × 11.0；花砖栏 1.0；顶台板 5.65 | 进深 measured；宽 11.6 estimated（照片正面比例） |
| 飞云阁阁楼 | 8.1 × 4.25 身 + 屋顶 × 6.82（前廊 1.95） | measured；屋顶高度 estimated |
| 五脊/卷棚 | 檐口 9.20，正脊 11.50；前廊檐 8.55，卷棚顶 9.85 | 根据「通高/高 4.25」推定，estimated |
| 元君殿 | 10.8 × 8.4 × 10.75；台基 0.66；檐 6.40，脊 9.05 | measured；檐/脊高度 estimated |
| 且止亭 | 10.15 × 6.10 × 5.45（朝东） | measured《泰安市志》3·876 |
| 南茶亭/合云亭 | 10.30 × 6.85 × 7.65（朝北，卷棚） | measured |
| 弥勒殿 | 9.3 × 7.9 × 8.7（坐北朝南） | measured |
| 更衣亭 | 8.5 × 6.6 × 5.7（朝西，穿堂） | measured |
| 南穿堂 | 9.2 × 6.5 × 6.9（朝北，卷棚） | measured |
| 西院山门（三门） | 6.1 宽（N-S）× 4.0 高 × 2.5 深；中门 1.9 | 门洞尺寸 estimated；三门额 measured |
| 东院山门 | 2.4 宽 × 3.7 高 × 2.1 深（原「面阔 1.8、进深 2.1」） | measured（外框略放大） |
| 道房院 | 9.8×4.4 正房 + 两配房 5.8×3.2 | 间数 measured，尺寸 estimated |
| 一天门坊 | 3.55 × 4.7 × 0.9 | measured |
| 孔子登临处坊 | 6.8 × 6.0 × 0.9（侧顶 5.25） | measured |
| 天阶坊 | 3.6 × 6.0 × 0.8 | measured |
| 红门宫坊 | 3.1 × 4.35 × 0.9 | measured |
| 南段 11 级台阶 | 11 级 × 0.15 高 = 1.65，踏步 0.42 | 「11 级」measured；踏步/高度 estimated |
| 院墙 | 厚 0.44，红墙高 ~3.05，灰瓦压顶 | estimated（照片/航拍比例） |
| 院落平面 | 西院 x∈[−31,−9], z∈[−17,16]，院面 +0.50；东院 x∈[9,29], z∈[−17,16]，院面 +0.35 | estimated（z19 航拍 + 文字格局） |
| 树、香炉、石灯、碑、红石崖、溪 | 依类型与照片位置布置 | estimated / guessed |

未包含：岱宗坊（1.2 km 外）、关帝庙（南 130 m 外）、万仙楼、白骡冢、小泰山、合山会记碑林（仅以 4 通示意碑代）。

### 2.4 平面布局的决定（measured 文字 → 推定落位）

- 以《泰山志》「飞云阁跨道」「元君正殿在飞云阁西」+《泰安市志》两院建筑的朝向为骨架：
  - **西院**：元君殿坐北朝南（x=−20, z=−5.3），前带悬山卷棚廊；茶亭/合云亭在正殿南面对（z=+11.45，朝北）；
    且止亭在正殿西侧朝东（x=−27.65, z=5.2）；东侧三山门正对 红门宫坊（x=−9.2, z=6.0）；元君殿后为道房院（z≈−14.7）。
  - **东院**：弥勒殿坐北朝南（x=19.5, z=−4.4）；南穿堂在南面朝北（z=12.0）；山门在西南朝西（x=9.2, z=4.6）；
    更衣亭在东侧朝西、与山门相对（x=24.6, z=5.0，穿堂式）。
  - **飞云阁**横跨盘道（x∈[−5.8,5.8]，z∈[−5.5,5.5]），阁楼居中，前廊南向；西侧石阶通西院（x −7.55…−5.85, z 2.35…3.65）。
- 这一「西院四合 + 东院四合 + 跨道阁楼」是依据文字格局与 360° 全景的合理还原；**航空图仅用于核对规模与朝向**（z19 在该处约 0.24 m/px，且树冠遮挡，不能逐栋定位）。未能从公开资料确认每一栋的精确坐标 → 全部标 estimated。
- 盘道标高：原点 y=0；一天门坊地面 −4.10（《泰山志》140 段？不——采用停靠点官方海拔 240 m↔243 m 的 3 m 高差量级并放大到场地 4.1 m 的步行高差，estimated）；孔子登临处平台 −2.45（11 级台阶）；天阶坊 −0.65；院前 0；出拱北行 16 级升至 +2.40。
  该高程为场地局部塑形，不是 DEM 精度。

## 3. 建模方法（`build.py`，可重跑）

1. **坐标系**：脚本内部沿用合同坐标（+X 东/+Y 上/+Z 南）。构造完成后 `to_blender_axes()` 把全部顶点/空物体转成 Blender Z-up（x, −z, y）；glTF 导出器默认 +Y-up 再转一次 → GLB 中精确得到 (east, up, south)。**已用 GLB 节点复核**：`Portal_HongmenArch` translation = [0, 1.3, 0]、`Portal_KongziPaifang` = [0, 1.4, 44.2]（z 为正南）等。
2. **Builder**：`MB` 轻量网格累积器（box/cylinder/blob/tube/rot_box/自定义索引网格）；`realize()` 一次 from_pydata → 69 个语义 mesh 对象（`Structure_*`、`Site_*`、`Vegetation_*`、`Rocks_*`、`Water_*`）+ 12 个 empty（`Portal_*`、`POI_*`、`Marker_*`）。
3. **屋顶系统** `tiled_roof()`：举折曲线（硬山 y=eave+rise·t^1.45；卷棚用 sin 弧），角部微翘；板瓦基层 + 逐垄半圆瓦垄（沿坡 8 段）+ 瓦当 + 垂脊 + 正脊 + 脊端鸱吻（挤出多边形剪影）+ 檐椽 + 檐口暗色封檐 + 瓦垄明暗行（`tile_hi`）。主要屋顶：元君殿、弥勒殿、飞云阁、且止亭、更衣亭、茶亭、南穿堂、道房院、山门、4 座石坊顶（石质）。
4. **殿宇 `hall()`**：石台基 + 踏跺、山墙（按屋面曲线生成多边形挤出）、后墙、前檐隔扇（4 扇/间：格心木棂 + 裙板）、次间槛窗、檐柱/内柱 + 鼓形石柱础、额枋 + 平板枋、彩画带（贴图）、两层斗拱（大斗+十字拱+升+二跳拱）、雀替、前廊卷棚顶、悬山博风板、匾额。前廊/柱网按「通高、面阔、进深、七架梁九檩、五脊筒瓦硬山顶」等文字配置。
5. **飞云阁**：前后墙用带半圆拱洞的采样网格（拱弧 24 段）生成；拱券脸（内外弧石圈）、拱洞内壁（18 段筒拱）、门枕石、半圆拱与墙顶檐线；花砖栏杆用 8 段栏板 + 立柱 + 斜向交错的砖花（旋转盒）；上层阁楼调用 `hall()`（W=8.1, D=6.82, porch=1.95, 3×2.7 开间），匾「飞云阁」置于彩画额枋正中（`plaque_on_beam`）。
6. **石坊**：按实测宽/高/门宽逐座生成：柱础两层、八角柱（天阶）、滚墩石（圆盘 + 座 + 雕狮块）、额枋/额板、大斗、石雕五脊顶（tiled_roof 石材质）、匾额与柱联贴图（孔子登临处 + 红门宫坊双层匾）、第一山/登高必自碑（圆首石碑挤出 + 贴图）。
7. **贴图与 UV**：`make_textures.py`（PIL，楷体 STKAITI）生成 11+ 匾额、柱联、碑、彩画带；`make_surf_textures.py` 生成 33 张 256² 平铺表面纹理。`add_world_uvs()` 给所有无 UV 的网格按面法线做世界投影 UV（0.72 /m），`mat()` 给材质接 Image Texture + Bump。**表面变化随 GLB 导出**（GLB 内 49 张嵌入 PNG；不是只在 Blender 里的着色器）。
8. **植被/山石**：`tree2()` 古柏：弯曲主干 5 段 + 板根 + 8 主枝 + 每枝 2 细枝 + 约 20 个叶团（leaf_dark/mid/light 混合、jitter）；32 棵；院内 2 小树 + 牡丹丛 + 孔子登临处古藤（tube + 叶团）；大藏岭红石崖 7 块 blob；中溪水面 + 灰石。
9. **室内**：`Interior_YuanjunHall`（元君殿：须弥座+莲台、铜坐像、二侍者、供桌/供器、幡、梁架、灯具；中门前两扇敞开可进入；layout.interior.enter = [−20,1.65,−2.4]）。
10. **灯光/相机**：世界为渐变天空（程序节点：地平暖橙 → 天顶蓝），暖主日（1.0,0.84,0.65，4.6）+ 冷补光；6 台透视相机（`sensor_fit='VERTICAL'`，与 layout 的 fov 匹配）；`render_views.py` 以 EEVEE 1400×800、AgX Medium-High Contrast、exposure 0.25 渲染 6 张成图。
11. **网格体检**：修掉了 blob 法线反向（negative volume）、东门台阶退化的 4 个面；iter-06/07 meshAudit 全清。

## 4. 迭代记录（build → 看 → 改）

| iter | 主要变动 | 发现 |
| --- | --- | --- |
| 01 | 初版全量几何（141k tris）+ EEVEE QA | QA 轴错：曲线按 Y-up 建在 Blender 中 → 画面对不上；不能作为候选 |
| 02 | `to_blender_axes()` + 相机/灯光换算；重出 4 视图 | 构图正确，但偏小、偏亮、匾额缺失（贴图面在背板后 / 被前廊屋顶挡） |
| 03 | 调暗材质（线性→目标 sRGB）、修 `plaque()` 深度、重设相机、缩古藤 | 红墙/石色正常；匾额「红门」可读；hero 偏近仍切顶、飞云阁匾额未见 |
| 04 | 垂直视场相机（sensor_fit=VERTICAL）重定 6 机位；飞云阁匾额移到彩画额枋；移走中轴香炉；石色微暖 | hero 完整、「飞云阁」匾可读，overview 见元君殿匾；但表面仍平、树仍球状 |
| 05 | 表面纹理（33 张）+ 世界 UV + Bump；檐口封檐/瓦面明暗；两层斗拱+雀替；树重写（8 叉枝+20 叶团）；渐变天空+暖阳；更柔和纹理 | 纹理生效但第一版污渍过重、UV 平铺有方块感；meshAudit 2 警告（blob 反向、台阶退化面） |
| 06 | 纹理对比/污渍减弱、UV 0.72、修 winding & 台阶、`tile_hi` 等 | Mesh QA clean；187,496 tris；6 机位成图通过目视；对比图 compare-01.jpg 生成 |
| 07 | 仅把 interior 空物体改名 `Marker_YuanjunHallInterior`（避免与 `Interior_YuanjunHall` mesh 重名）→ 重建 | 最终 build（scene.blend / scene 哈希）；compare-01、ledger iter-07、export 完成；GLB readback 通过 |

**已知残差**（ledger `reviews/iterations.json`，均 accepted）：树为风格化多叶团（非植物学）；大墙表面 UV 贴图拼接可见方块接缝；元君殿室内为艺术抽象；石坊雕饰为几何简化（无云龙浮雕/一斗三升细雕）；铺地无卵石几何；场地间距/墙位±2–3 m；背景地形与红石崖为示意。

## 5. 复核

- `reviews/compare-01.jpg`：4 对参考/渲染并排（image-05↔hero；image-04↔detail；image-08↔archways；image-03↔overview）。
  自评：飞云阁红墙-拱洞-花砖栏-三间阁楼-卷层轮廓、红门宫坊＋红墙＋山门、孔子登临处四柱三门+11 级台阶+柱联+两碑可读；
  与实景差距主要在：材质更洁净、屋面瓦垄更大更规整、铺地无卵石、无游客/烟火/古木树冠氛围、photographic 透视不同。
- `reviews/iterations.json`：iter-07 共 10 条缺陷记录：7 条 accepted（P2×4/P3×3）+ 3 条 fixed（P1 轴向、P1 匾额、P2 材质/相机）。
- `blender_anything_review action=status` 的六项验收（plan / buildMatchesScript / meshAudit / reviewAfterBuild / exportAfterReview / glbReadback）见最终状态查询输出（lead 可复跑）。
- GLB 自检 `_glbcheck.py`：187,496 tris，81 nodes（含 8 Portal + 4 POI + 1 Marker + Interior mesh），52 materials，49 images 全部 image/png，TEXCOORD_0 存在，extensionsUsed=[KHR_materials_specular]（兼容 three.js GLTFLoader），warnings []。
- 尺度自检：GLB bbox 与 layout.bbox 一致（合同坐标）；无 scale 节点（根/节点 transform 仅 translation）；`Portal_*` y/z 符合平面；台阶/檐口尺寸均在实测±推定量级内。
- 渲染：`renders/iter-07/{front,iso}.png`（插件 auto-frame 正交/EEVEE），`renders/cameras/*.png`（6 机位 EEVEE 1400×800）；cameras/ 里 hero/detail/overview/archways/aerial/interior 与 layout.fov 一一对应。

## 6. 文件索引

```
models/v2/projects/hongmengong/
  project.json             # 插件项目记录（timeline、latestBuild、deliverables、glbReadback）
  plan.json / plan.md      # 证据台账：12 evidence × 27 parts，含尺寸/位置/置信度
  build.py                 # 可重跑源（~1970 行）：全部几何/材质/灯光/相机/UV
  make_textures.py         # 11+ 匾额、柱联、碑、彩画带（PIL）
  make_surf_textures.py    # 33 张平铺表面纹理（PIL/numpy）
  render_views.py          # 6 机位 EEVEE 成图
  scene.blend              # 最终场景（iter-07）
  build_meta.json          # 本次 build 的 bbox/统计/相机
  renders/iter-01..07/     # 插件每轮 auto-frame 预览 + report.json
  renders/cameras/*.png    # 6 张 1400×800 EEVEE 成图
  reviews/compare-01.jpg/json, iterations.json, palette-*.json
  deliverables/{hongmengong.glb, hongmengong.blend, manifest.json, REPORT.md}
  references/reference.json, EVIDENCE.md, contact-sheets/images.jpg  # ingest 证据包
  refs/inputs/*.jpg        # 8 张参考（公开图 + 360Cities 裁剪 + Esri z19）；仅本地
  textures/*.png           # 匾额/碑/彩画 + surf_*.png
  runs/build-* / export-*  # 每轮日志与脚本快照
public/v2/models/pilots/hongmengong.glb   # 最终自包含 GLB（同 deliverables，sha256 已核）
public/v2/layout/hongmengong.json         # 布局/相机/参考/统计/portal/POI
research/v2/hongmengong-model.md          # 本文件
```

## 7. 来源与版权

- 文本来源见 §2.1（《泰山志》《泰安历史文化遗迹志》《泰安市志》山东地情档案镜像；泰山管委官网）。
- 参考照片：泰山管委官网 3 张（hongmengong-1/2、yitianmen-1），按 `data/media.json` 的 licenseNote 仅作非商业演示/学习参考，不再许可、不商用。
- 360Cities 全景：摄影 landeshow，版权归原作者；仅本地参考（refs/inputs/pano-360-*.jpg），不在公开资产/GLB 中再分发。
- Esri World Imagery z19：版权归 Esri 及其影像供应商；仅本地 布局参考（refs/inputs/aerial-esri-z19-*.jpg），不进入公开资产。
- 模型为本项目原创程序化建模；匾额/碑文按史志所载字句重排（非拓片扫描）；不引入任何未授权扫描或第三方模型。

## 8. 最终验收状态（blender_anything_review action=status，2026-12-18）

六项确定性验收全通过：`plan` ok、`buildMatchesScript` ok、`meshAudit` ok（Mesh QA clean / quality audit clean）、
`reviewAfterBuild` ok（compare-01 after iter-07）、`exportAfterReview` ok、`glbReadback` ok。

附注：插件 `planReconciliation` 的弱校验会对本文献台账报一条 `level=check` 警告：它按 Blender Z-up 语义把
plan 的 `dimensions_m` 读成 [x, y(水平), z(垂直)]，而本 plan 依 PILOT_CONTRACT 使用 [E-W, 垂直, N-S]（+Y 向上）的
顺序，故 per-axis 比对出现 6.374 倍失配；这是**坐标约定差异的已知误报**，不是几何问题。实际 GLB bbox 与 layout.bbox、
build_meta.json 完全一致，并以 GLB 节点 translation（如 Portal_KongziPaifang z=44.2 正南、y=1.4 向上）复核了轴约定。


---

# Round 2 返修（M1-R2 · 2026-12-18 晚）

用户对 M1 的反馈（见 `docs/v2/M1_ROUND2_BRIEF.md`）：材质要更精细逼真（真 PBR、风化）、树木要逼真（分叉/树皮/层叠叶簇，不用团块或剪纸）、建筑更精致、碑记题刻严格还原、红门宫碧霞元君与侍者要精致有「仙气」。本轮按此对 `build.py` / `make_textures.py` / `make_surf_textures.py` 做大改，并读取独立审计 `research/v2/inscriptions.md` 逐条改正。

## R2.1 最终数字（iter-12，GLB）

| 项 | R1 | R2 |
| --- | --- | --- |
| GLB 字节 | 13,060,864 | **22,721,980**（21.7 MiB，≤35 MB） |
| SHA-256 | 54C6A910… | **14F9EEC98474006FB09552CE39DBC213473C7B069F7EAAE0A817E300F32CD8DA**（deliverables == public） |
| 三角面 | 187,496 | **176,938** |
| 顶点（Blender / glTF accessor） | 257,917 / 299,919 | **277,439 / 308,438** |
| 节点 / 网格 / primitive | 81 / 69 / 250 | **111 / 99 / 291** |
| 材质 | 52 | **84** |
| 贴图 / 图像 | 77 / 49 | **162 / 157**（全部嵌入 PNG） |
| baseColorTexture | 49 | **70** |
| normalTexture | 28 | **60** |
| metallicRoughnessTexture（roughness 贴图） | 0 | **28** |
| emissive 材质 | 0 | **6**（halo Fx、halo_gold、candle_flame、smoke） |
| alphaMode | 0 | **MASK ×3**（柏/松/槐叶卡）+ **BLEND ×4**（光晕/烟） |
| 扩展 | KHR_materials_specular | KHR_materials_specular + **KHR_materials_emissive_strength** |
| Mesh QA | clean | **clean**（0 non-manifold / 0 degenerate / 0 negative volume） |

包围盒 `[-46, -7.95, -46] → [40, 12.96, 70]`（86.0 × 20.90 × 116.0 m）；1:1 尺度事实、坐标系、原点不变。
新增/改动相机：`archways` 退到 z=60.8 / target y=−0.7 / fov 60（纳入一天门、侧碑与孔子登临处）；`interior` 改 [−20,2.45,−1.55]→[−20,3.55,−8.8], fov 68。
新节点：`Interior_YuanjunHall_Floor`、`Interior_Mural_{W,E,N}`、`Interior_Banner_{W,E}`、`Interior_HaloGlow(2)`、`Interior_CandleGlow_*`、`Interior_Smoke_*`、`Couplet_ShangLian_East` / `Couplet_XiaLian_West`、`Couplet_Tianjie_ShangLian_East` / `_XiaLian_West`、`Couplet_Fang_ShangLian_North` / `_XiaLian_South`、`Inscription_Fang_Luokuan`、`Stele_TianxiaQiguan`、`Stele_PanluQigongchu`、`Stele_Diyishan_Back`、`Plaque_Tiyun`、`Plaque_PengyuanDongtian`、`Plaque_PumenYuanying`、`Vegetation_LeafCards_{cypress,pine,huai}`。

## R2.2 材质（PBR + 风化）

- `make_surf_textures.py` 重写为 **FFT 周期噪声**（可无缝平铺）生成 33 套 × 3 图：`surf_<name>.png`（sRGB albedo）、`_n.png`（切线法线，265²，由高度场梯度）、`_r.png`（粗糙度）。
  风格分支：plaster（雨痕/裂纹/剥落/白华）、stone（颗粒/地衣苔斑/水渍）、tile（积尘/苔）、brick、wood（纹理/节疤）、paving、grass、earth、leaf、bark（纵向开裂+苔）、rock（层理+苔）、metal（铜绿）、paint（剥漆）、cloth（织纹）。
- `mat()`：Base Color ← albedo；Normal Map ← `_n`；Roughness ← `_r`（均为 Non-Color）。glTF 导出读取三者，得到 baseColor/normal/metallicRoughness 纹理。徽匾/柱联/碑也生成了 ink→浮雕法线（`_n.png`），由 `texmat()` 接到 Normal。
- 保留 11+ 匾额/碑 + 彩画带（重绘为「旋子+枋心」蓝绿金）+ 新增多块。
- 材质色调整体降低对比（首轮 R2 花纹过强已回退），并修掉 mesh QA 的 blob 反向与退化面（R1 已修）。
- 未做：AO/遮挡贴图（glTF occlusionTexture 未接）、三平面世界投影的 UV 接缝仍按面法线盒投影（大面基本连续，转角处有接缝）；roughness 映射只覆盖 28 个材质（叶卡/FX/雕塑等平涂材质无 roughness 图）。

## R2.3 树木（古柏 / 松 / 槐）

- 旧 blob 树冠全部移除（`tree2` 重定义为 `new_tree2`，旧函数仅保留定义）。每棵：多段弯曲主干（7 段 tube）+ 6 板根 + 3 树瘤；主枝 → 二级枝 → 细枝；新 `LeafAcc` 生成带 UV 的四边面「叶卡」若干（每簇 2–3 张随机 yaw/tilt/翻转），按树种累计到 `Vegetation_LeafCards_{cypress,pine,huai}` 三个 mesh。
- 三种叶卡 RGBA（512²，alpha clip）：柏 = 密集羽状鳞叶扇（两层 frond + apex）；松 = 5 主枝 + 密集针叶束；槐 = 5 羽状复叶（对生椭圆小叶 + 顶生小叶）。
- `leaf_material()`：Image α → Math(ROUND) → Alpha；导出为 alphaMode MASK（默认 cutoff 0.5），双面。`Leaf_cypress/Leaf_huai/Leaf_pine` 三个材质。
- 树种分配：`PINE_SEEDS={14,15,16,22,23,27,28,29}`、`HUAI_SEEDS={10,11,21,26,30}`，其余柏；院中小树与牡丹丛保留（叶卡+blob 混用）。古藤= tube + 叶团 + 26 簇 huai 叶卡。
- 未做：LOD/实例化（每个 GLB 独立，30 棵各带独立几何；1 个 GLB 内共 ~2 万张叶卡与分枝）。

## R2.4 元君殿室内 / 碧霞元君造像（艺术复原）

- 台基重做为须弥座（束腰、金线、雕花板）；**莲台**：鼓 + 16/12 瓣双层莲瓣 + 金座。坐像自台面至冠顶约 3.1 m：椭圆环放样下身/躯干、两膝、蔽膝红裙+金线、9 条衣褶、腰带、交领（红/金边）、璎珞胸饰、肩/大袖/前臂/腕环/手（指节用旋转小盒）、执**如意**。
- **脸**：椭球头 + 下颌，眉（旋转盒）、闭目眼睑、鼻梁+鼻头+鼻翼、上下唇、耳垂+耳珰、白毫；发髻/鬓发。
- **凤冠**：金冠箍、三羽冠饰（金+红宝）、两侧步摇垂珠、额前珠帘、冠顶珠、**金面框环**。
- **背光**：双金环（R 1.24 / 1.55）+ 32 道火焰光条 + 16 外焰瓣 + `fx_halo` 发光片（低强度 emissive BLEND）+ 顶光。
- **侍者** ×2（绿/红袍）：莲座、长袍放样、腰带、交领、袖/合手、发髻、鬓发、五官（同套 `_face_features`）、小光环、飘带。
- **五供**：供桌（雕花裙板/金线）、铜香炉（三足+双耳）、三炷香+香头（emissive 小点）、烛台×2（白烛+焰+光晕片）、绿瓶花×2、供果。
- **气氛**：深红云山壁画 ×3（`mural_clouds` 1024×512）、金线、幡 2（`banner_red`）、帷幔+流苏+侧帘、两盏吊灯、梁/檩、金面框…；暖色点光 5 盏（主 48 W、坛 13 W、门口 22 W、烛 2×4 W），`candle_flame`/`halo_gold` 自发光；`fx_smoke` 香烟 3 片、`fx_halo` 烛晕。
- **地面**：专用方砖 `floor_flag.png`（0.75 m 级）+ 法线 + 单独 UV 网格（`Interior_YuanjunHall_Floor`，UV 1.35 m/重复）+ 红地毯 + 金边。
- 近景：`_face_features` 用于元君（sc=1.0）与侍者（0.66），并使用 20/12 段球与 24 段放样→比 R1 blob 平滑。
- 标注：无实拍造像/殿内照片；形制按碧霞元君造像通例（凤冠、莲座、背光、如意）推定，全文标「艺术复原 / 推断」，不称还原实测。

## R2.5 碑记/匾额审计响应（`research/v2/inscriptions.md`）

已按审计 H-01…H-21 执行（R2 版）：

| audit | 处理 |
| --- | --- |
| H-01 紅門 RTL | ✔（照片确认） |
| H-02 飛雲閣 RTL | 文本按志书；**字序照片不能确认**（照片过曝）→ 按通例 RTL，文档标注推定 |
| H-03 紅門宮 RTL | ✔（照片确认） |
| H-04 瞻巖初步 RTL 白底红字 | ✔（照片确认；用「巖」不用「岩」） |
| H-05 落款 | ✔ 新增：`Inscription_Fang_Luokuan`（康熙癸己秋月吉立 / 山西汾州府汾阳县，据 tsgw 2023；照片未逐字核 → B 级） |
| H-06 红门宫坊联 | ✔ 新增：上联北柱（面西右）萬壑泉聲沉寶磬；下联南柱 千峰雲影護禪關（官方「禪關」，非「禪天」） |
| H-07 孔子登臨處 RTL | ✔ |
| H-08 孔子登臨處柱联 | ✔ 上联东/右 素王獨步傳千古；下联西/左 聖主遙臨慶萬年（原 R1 左右颠倒已改；1967 被凿毁，据文献重书） |
| H-09 天階 RTL | ✔（低清但字序可辨） |
| H-10 一天門 | ✔ 傳統字 RTL；照片只局部确认「天」，方向按通例 |
| H-11 泰山聖母 / 顯佑萬方 | 文本有据，**左右分侧无证据** → 保留东=泰山圣母 / 西=显佑万方，文档标「未证」 |
| H-13/14 元君殿/彌勒殿/且止亭/合雲亭/更衣亭/南穿堂/彌勒院 | 系志书**建筑名**，非已证匾额 → 作为「推定标牌」保留并在 layout.inscriptions.unverified 与本文标注；不是实测匾文 |
| H-15 天阶坊联 | ✔ 新增：上联东 人間靈應無雙境；下联西 天下巍巖第一山（高应芳 1564） |
| H-16 一天门东西碑 | ✔ 新增：东 天下奇觀；西 盤路起工處（`Stele_TianxiaQiguan`/`Stele_PanluQigongchu`） |
| H-17 第一山碑阴 | ✔ 新增 `Stele_Diyishan_Back` = 入雲有路（北面） |
| H-18 飞云阁三额 | ✔ 新增 梯雲（竖匾，西侧）、蓬元洞天（石刻）、普門圓應（北面上方；位置为推定） |
| H-20 外围（小泰山/汉柏第一/合山会记碑26通等） | 未做，不声称已做（本模型仅 4 通无名示意碑 + 2 通侧碑） |
| H-21 现代文保碑 | 未做（非古刻） |

`public/v2/layout/hongmengong.json` 新增 `inscriptions` 字段（audit 路径、RTL 匾额、三段柱联的左右/上下联、碑、新增匾、落款、unverified 清单），正文与 docs 可引用。未证事项不写成事实。

## R2.6 复核

- `reviews/compare-02.jpg`（5 对：image-05↔hero、image-04↔detail、image-08↔archways、image-03↔overview、image-06↔aerial）。
- `reviews/iterations.json` iter-12：5 条 fixed（P1 室内/材质/树/碑记、P2 地面）+ 4 条 accepted（P2 造像艺术复原、碑记不确定项、叶卡风格化、场地推定；P3 外围未做）。
- `blender_anything_review action=status`：六项验收全 true（plan / buildMatchesScript / meshAudit / reviewAfterBuild / exportAfterReview / glbReadback）；mesh QA clean。见 §8 关于 planReconciliation 的已知弱校验提示。
- GLB 自检（`_glbcheck.py`）：见 §R2.1；alpha 与 emissive 已验；node names 已验（新联/碑/匾节点见上）。
- 相机：`renders/cameras/{hero,detail,overview,archways,aerial,interior}.png` 重渲（1400×800, EEVEE, AgX, exposure 0.25）；`archways` 与 `interior` 为 R2 新机位；layout.cameras 与 build_meta 一致。
- 文件：`_glbcheck.py`、`make_interior_tex.py`、`_interior_v2.txt`、`_tree_code.txt` 为 R2 期间脚本/中间稿，保留于项目内可追溯；正式入口仍是 `build.py`（含新树/新室内/新碑记） + `make_textures.py` + `make_surf_textures.py` + `make_interior_tex.py` + `render_views.py`。

