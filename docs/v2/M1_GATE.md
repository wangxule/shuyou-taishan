# M1 样板闸门 — 验收记录（R1 归档）

> 本文件是 R1 验收记录，已被 [M1_ROUND2_GATE.md](M1_ROUND2_GATE.md) 的第二轮返修取代；本轮结果与当前入口以 R2 为准。

**状态（2026-12-18）：M0/M1 机器验收通过；用户视觉验收待定。未进入 M2。**

按批准方案：先做三件 1:1 样板和可运行的 v2 预览，用户确认质量后才铺开 25 景。此文件是这一闸门的证据索引与未完成清单，不是“v2.0 成品”声明。

## 1. 机器验收结果

| 检查 | 结果 |
| --- | --- |
| `node scripts/v2/validate-v2.mjs` | **69 checks, 0 failures**：世界米制/坐标系/26 站投影、路线中心线长度、3 个 GLB、3 个 layout、相机/尺寸/三角面；三件实体均通过 |
| `node scripts/v2/validate-geo.mjs` | **PASS 68 / FAIL 0**；OSM 数据、停靠点、分段、索道、转角/定位单调性 |
| `npm run typecheck` | 通过（0 错误） |
| `npm run build` | 通过：2275 modules，`dist/` 约 123 MB（包含 3 个 pilot GLB 与数据/地形） |
| 浏览器（Chromium headless，1440×900） | `#/v2` hero / 1:1 世界 / 三件样板全部可加载；**console error 0、pageerror 0、requestfailed 0**；三 tab 切换、机位选择、参考图切换通过 |
| 移动端 390×844 | 无横向溢出（scrollWidth=390/390）；hero、世界、样板与相机菜单 bottom-sheet 可用 |
| 生产构建 preview | 三个 tab 均加载真实 GLB；见 [PREVIEW.md](PREVIEW.md) §5 |
| Plugin 验收 | 岱庙/红门宫：`review status` acceptance 6/6（plan、buildMatchesScript、meshAudit、reviewAfterBuild、exportAfterReview、glbReadback）；红门宫 mesh QA clean。十八盘：1 个 GateTower 退化面 advisory（非 blocking）；见各自 review/validation 记录 |

## 2. 三件 1:1 样板

| 样板 | GLB / 三角面 / 材质 | 包络（米，1 unit = 1 m） | 机位 / 参考 | 交付 |
| --- | --- | --- | --- | --- |
| **岱庙** | 25,095,088 B · 281,748 tris（GLB 实测 274,244 个索引三角；布局 tri 计数为 Blender 统计） · 53 材质 / 30 贴图 · 32 nodes（20 mesh + 12 Portal） | 236.7 × 24.55 × 527.3（城垣本体 405.7 南北 × 236.7 东西；遥参亭/岱庙坊在城垣南侧外扩，**不压缩院内纵深**） | 15 机位 / 8 参考 | `public/v2/models/pilots/daimiao.glb`、`public/v2/layout/daimiao.json`、`models/v2/projects/daimiao/`、[daimiao-model.md](../../research/v2/daimiao-model.md) |
| **红门宫** | 13,060,864 B · 187,496 tris · 257,917 verts · 81 nodes · 52 材质 / 49 贴图 | 86 × 21.11 × 116（飞云阁门洞高 2.60 × 宽 2.95 × 进深 11 m，按《泰山志》） | 6 机位 / 3 参考 | `public/v2/models/pilots/hongmengong.glb`、`public/v2/layout/hongmengong.json`、`models/v2/projects/hongmengong/`、[hongmengong-model.md](../../research/v2/hongmengong-model.md) |
| **十八盘** | 14,551,636 B · 287,203 tris · 505,386 verts · 16 nodes · 50 材质 · 0 贴图（顶点色） | 800 × 455.8 × 1000（含远山裙/背景；核心可走盘道 799.85 m × +270 m，1633 级逐级踏面） | 14 机位 / 6 参考 | `public/v2/models/pilots/shibapan.glb`、`public/v2/layout/shibapan.json`、`models/v2/projects/shibapan/`、[shibapan-model.md](../../research/v2/shibapan-model.md) |

### 岱庙：v2 第一优先级

- 建了城垣、城堞、角楼、五门、遥参亭—岱庙坊—正阳门—配天门—仁安门—天贶殿—后寝宫—厚载门的整条中轴，以及汉柏院、东御座、唐槐院、后花园（铜亭/铁塔）等。
- 天贶殿按 43.67 × 17.18 m、通高 22.3 m、60 柱、重檐庑殿、九间隔扇建模；`Interior_天贶殿` 可进入（神像/神龛/藻井/程序壁画带/五供为**艺术复原**）。
- 匾额 14、柱联 4、碑文 2；80+ 古柏古槐、30+ 碑；15 张 EEVEE hero（`renders/hero/01…15`）与 6 组 reference↔render 对比（`reviews/compare-*.jpg`）。
- 关键局限：瓦垄仍为贴图+几何脊线（非逐瓦）；斗拱为简化三层十字拱；树冠低模；壁画/室内不是原画原状。志书/卫星数值为 measured；院落距离、侧院配置、树石为 estimated。

### 红门宫

- 飞云阁跨路门楼：下层进深 11 m 拱形门洞（2.95 × 2.60 m）与「红门」石匾；上层三间 8.1 m 飞云阁、卷棚悬山前廊、五脊筒瓦硬山。
- 西院碧霞元君中庙（元君殿 10.8 × 10.75 × 8.4 m、且止亭、南茶亭、道房），东院弥勒院（弥勒殿 9.3 × 8.7 × 7.9 m、更衣亭、南穿堂），山门，一天门/孔子登临处/天阶/红门宫石坊群；院墙、踏跺、石灯、碑、古柏、红石崖、中溪。
- 元君殿室内为艺术复原；`Portal_*`、`POI_*` 节点保留给后续 tour 引擎。7 轮构建；`reviews/compare-01.jpg` 4 组参考对照；残留：树冠风格化、大墙面 UV 接缝、石雕简化（均为 P2/P3 已记录）。

### 十八盘三段

- **慢十八** 393 级（0–349.85 m，+70 m，踏面 .45，宽 5.8→4.7 m，7 处转弯）；**不紧不慢又十八** 767 级（+125 m，.30，4.7→3.8 m）；**紧十八** 473 级（+75 m，.23，3.8→3.0 m，5 跑），合计 **1633 级 / 799.85 m / +270 m**。
- 逐级石踏面/竖面/挑檐、石栏板/望柱/墨绿铁扶手、升仙坊（2.82 × 4.6 m）、南天门城台 9.65 × 6.26 × 4.7 m + 3.7 × 3.25 m 券门 + 摩空阁 + 关帝庙、台地、7 处摩崖题刻、4 碑；150 近景松 + 260 远景松 + 灌丛 + 落石 + 迎客佛 + 远山裙。
- **必须记录的高程冲突**：按控制点 1146→1216→1341→1416，三段抬升 270 m；《泰山志》“不足 1 km 升高 400 m”写入 `publishedClaim`，**没有拉伸模型去凑 400 m**。OSM 中心线该段约 638.6 m/+241.7 m，与设计的 799.85 m 不同（走 16 处转弯平台）；详见 [shibapan-model.md](../../research/v2/shibapan-model.md) 与 plan。

## 3. M0 世界与数据地基

- `data/v2/world.json`：**1 unit = 1 m**，EPSG:32650 / UTM 50N，x=east、y=elevation、z=south；原点=岱庙轴线，海拔 154 m；26 站 local 坐标、地形四角、控制高程。
- `data/v2/geo/hongmen-centerline.json`：873 点连续中心线；**含经石峪支路共 10,412.2 m**（不含支路到日观峰 9,747.3 m、到玉皇顶 9,452.8 m；官方 9.5 km）。与当前 26 点弦线（8.41 km）相比是 1:1 的实测 OSM 步道几何，**未缩放去凑官方值**；第一段约 1.9 km 部分使用 OSM 道路中心线（城区步道不连通），已标注。18 盘分段为中置信度：慢 219.8m/+68.7、中 264.3/+99.5、紧 154.5/+73.5。
- `data/v2/routes.json`：**7 条官方 2026-04-29 线路（4 乘车 + 3 徒步）+ 3 条索道 + 1 条条件线路（天烛峰—后石坞）**；27 来源、10 个推荐组合；开放时间/里程全部带日期口径。[ROUTES.md](ROUTES.md)。
- 索道几何（中天门/桃花源/后石坞）来自 OSM 平面线（已标注非测绘）；`data/v2/geo/terrain-corners.json` 的 exact inverse-UTM 配方供 1:1 地形用。
- 页面：`#/v2`；世界用 512² DEM 逐点 UTM 投影，等高线 shader；26 站、873 点中心线、实时深度比例尺；三件样板检视台有 15/6/14 机位与 8/3/6 张参考图对照。
- **视频证据（M0 增补）**：[video-evidence.md](../../research/v2/video-evidence.md) + `research/v2/video-frames/`。本地参考视频 0–354 s 每 6 s 共 60 格的两张 contact sheet、21 张代表帧：可辨认岱庙 198/200/202 s（岱庙坊/正阳门/天贶殿）、红门宫 142/144 s、十八盘 192/204 s（+升仙坊 206、南天门 288）。现有 7 条视频条目不覆盖桃花峪/东御道/天烛峰/三条索道；新检索 17 条 B 站候选已核实标题/链接但未下载未逐帧核验；官方无单线专题。这些是 M2 全山视频补证待办。
- 关键文档：[docs/v2/PLAN.md](PLAN.md)（批准方案）、[docs/v2/PREVIEW.md](PREVIEW.md)（页面实现/验证）、[docs/v2/RESEARCH.md](RESEARCH.md)（来源与证据）、[docs/v2/ROUTES.md](ROUTES.md)。

## 4. 已做对的 / 尚未做的

**已实现**：米制统一世界（无垂直夸张）、1:1 岱庙/红门宫/十八盘样板、真实步道中心线、三索道数据、完整线路目录与来源、可运行的 v2 预览与可复看的相机/参考图对照。

**未做（在后续阶段）**：25 景逐站精雕（目前只有 3 件样板）；全山其他路线/索道的逐帧视频核验（仅 17 条 B 站候选链接，无下载）；v2 的自动游览引擎（从台阶走到台阶、穿门入室、索道吊厢动画）；真实 1:1 全山所有路线模型；老 v1 的 `#/route` 游览尚未替换为 v2；DEM 控制点平滑校正（当前 DEM 118–1521，玉皇顶控制 1532.7，差 11.7 m 仍显示为控制点）；其余 6 条路线的三维路径/地标模型。

**不能夸大的边界**：这些是公开资料 + 参考图 + 志书尺寸 + 程序化建模的**精度分级复原**，不是测绘级扫描；红门宫、岱庙室内与壁画为艺术复原；十八盘崖壁/题刻/树位为估计；v1 的 26 站文案仍是旧展示版本，v2 的 M2 才会统一重写。

## 5. 需要你验收什么

1. 打开 **http://127.0.0.1:4174/#/v2**（或运行 `npm run dev -- --port 4174`）；先看 `#v2-world` 的 1:1 全山，再切三件样板标签，右下角「参考图对照」和机位下拉逐一对照。
2. 特别看：[v2-1440-pilot-daimiao.png](screenshots/v2-1440-pilot-daimiao.png)、[v2-1440-pilot-daimiao-tiankuang.png](screenshots/v2-1440-pilot-daimiao-tiankuang.png)、[v2-1440-pilot-hongmengong.png](screenshots/v2-1440-pilot-hongmengong.png)、[v2-1440-pilot-shibapan.png](screenshots/v2-1440-pilot-shibapan.png)、[v2-1440-pilot-shibapan-slow18.png](screenshots/v2-1440-pilot-shibapan-slow18.png)、[m1-04-daimiao-interior.png](screenshots/m1-04-daimiao-interior.png)、[m1-06-shibapan-tight18.png](screenshots/m1-06-shibapan-tight18.png)。
3. 认可则回复「M1 通过，进入 M2」；如需改，请指出：比例/轮廓、屋顶/斗拱/彩画、材质质感、室内、地形/石阶/题刻、UI 哪一项不达标。**未通过前不铺开 25 景，不写 v2.0 成品。**

**自动化截图与对比**：`docs/v2/screenshots/`（v2-1440-*/v2-390-*/m1-*）；各项目 `reviews/*.jpg`；批量重跑：`npm run check:web`（现有 v1 工具）与此处的 Playwright 脚本。