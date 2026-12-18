# 数游泰山 · Shuyou Taishan

> **一山一米，重写泰山。** 1:1 米制泰山世界：岱庙 + 红门御道 25 站，全山25景、26 站逐站 1:1 精雕；红门朝圣自动游览与全山路线总览。

[在线体验](https://wangxule.github.io/shuyou-taishan/) · [dsh-blender-anything 插件](https://github.com/wangxule/dsh-blender-anything) · [资料出处](docs/SOURCES.md) · [影像版权](docs/CREDITS.md) · [首页与精雕实现记录](docs/v2/PREVIEW.md) · [M3 验收](docs/v2/M3_GATE.md)

![数游泰山首页](docs/v2/screenshots/m2-1440-hero.png)

## 这是什么

「数游泰山」是一个可以在浏览器里**旋转、检视、阅读**的数字泰山。打开首页，就是一座按米计的 1:1 泰山世界：岱庙加上红门御道 25 站，全山25景按四章编排，一站一景，逐站可旋转、切机位、对照参考图。

- **泰山世界（首页 `#/`）** — 512 × 512 DEM 按 WGS84 / UTM 50N 逐点投影成 23.72 × 23.62 km 的 1:1 山体，垂直夸张 1.00×；26 站标记、873 点红门中心线、等高线、实时「视点深度」比例尺与北针。支持拖动旋转、滚轮缩放、右键平移与「全山 / 红门御道 / 岱顶」三个视角；点击任一站点 → 查看 1:1 精雕。
- **全山25景 · 章节索引** — 26 站按 `data/v2/landmarks.seed.json` 的顺序与章节分四章：

  | 章 | 站数 | 站点 |
  | --- | --- | --- |
  | 01 山麓 | 4 | 岱庙（起点）· 岱宗坊 · 关帝庙 · 一天门·孔子登临处 |
  | 02 红门幽境 | 6 | 红门宫 · 万仙楼 · 斗母宫 · 经石峪 · 壶天阁 · 回马岭 |
  | 03 中天云梯 | 10 | 中天门 · 快活三里 · 云步桥 · 五大夫松 · 望人松 · 朝阳洞 · 对松山 · 十八盘 · 升仙坊 · 南天门 |
  | 04 岱顶天街 | 6 | 天街 · 碧霞祠 · 唐摩崖 · 五岳独尊 · 玉皇顶 · 日观峰·拱北石 |

  每站读 `public/v2/layout/<id>.json` 与其中的 `glb`（R2 三件在 `public/v2/models/pilots/`，M2 23 件在 `public/v2/models/landmarks/`），显示 1:1 检视台、机位列表、尺寸/三角面数据卡与参考对照；「全山25景」索引按 `data/stops.json` 与 `layout.references` 给参考图。尚未落盘的站点会自动标「精雕中」，可就地查看 `data/stops.json` 的释义内容，并每 15 秒轮询（也可手动「刷新上线状态」）——模型落盘后自动点亮。
- **机位与氛围** — 每站 1–17 个机位：上一机位 / 下一机位、机位下拉、重置视角、自动旋转；OrbitControls 的左右/距离限制按该站全部机位自适应，37+ 个已有相机逐一比对与 layout 完全一致。岱庙天贶殿室内（泰山神像 / 藻井 / 壁画）与红门宫元君殿室内带克制的暖色背光、柔光柱、香烟与微光尘粒；一拖动即退出机位、氛围淡出。
- **红门朝圣（`#/tour`）** — 14:24（1×）自动游览：873 点 1:1 中心线行走进度 + 26 站按序停靠（每站加载该站精雕 GLB 与机位）；四章节奏、十八盘三段减速、岭拔剖面与当前距离/海拔、播放/暂停/拖动/倍速/上一站下一站；岱庙内殿、红门宫元君殿室内停靠；结尾中天门索道 3D 下山动画（2,078m 官方长度、36 秒）。
- **全山路线总览（`#/routes`）** — 7 条官方开放线路（4 乘车 + 3 徒步）+ 3 条索道 + 条件性天烛峰—后石坞；10 组推荐组合、入口/换乘/时段/里程/台阶/难度/来源，快照 2026-04-29 非实时。
- **景点志** — 26 处胜迹的详细档案：180–240 字正文、山史典故、不可错过、行山贴士与逐条出处；支持章节筛选与搜索。
- **影像志** — 39 张实景、新华社官方短片、7 条视频条目与官方导览图；每项附来源与版权说明。
- **模型档案** — 全山25景精雕与更早的全景 DEM 沙盘、26 站御道数字长卷的完整制作记录，以及 dsh-blender-anything 在实战中新增的能力。

## 数字一览

| 维度 | 数字 |
| --- | --- |
| 世界范围 | 23.72 × 23.62 km（UTM 四角）；DEM 512²，格距约 46 m，海拔 118–1,521 m |
| 地形网格 | 262,144 顶点 / 522,242 三角面；垂直夸张 1.00× |
| 玉皇顶 | 官方控制点 1,532.7 m；DEM 峰值 1,521 m（控制点校正仍在进行） |
| 红门御道 | 官方 9.5 km / 7,863 级台阶；中心线 873 点，整线 10.41 km（含经石峪支线），去支线 9.45 km（−0.5%） |
| 全山25景 | 26 站（岱庙 + 25 站红门御道），4 章；每站独立 layout（机位 / 参考图 / 尺寸 / 数据卡） |
| 模型资产 | 26 个 GLB：R2 样板 3 件（`models/pilots/`）+ M2 批量 23 件（`models/landmarks/`） |
| 内容档案 | 26 处景点志、39 张实景、7 条视频、1 张官方导览图 |

## 画面

| 全山25景 · 章节索引 | 1:1 泰山世界 |
| --- | --- |
| ![章节索引](docs/v2/screenshots/m2-1440-index.png) | ![泰山世界](docs/v2/screenshots/m2-1440-world.png) |
| **碧霞祠 · 铜瓦大殿** | **中天门 · 中天云梯** |
| ![碧霞祠](docs/v2/screenshots/m2-1440-pilot-bixiaci.png) | ![中天门](docs/v2/screenshots/m2-1440-pilot-zhongtianmen.png) |
| **天贶殿室内 · 暖光与香烟** | **移动端 · 390 × 844** |
| ![天贶殿室内](docs/v2/screenshots/m2-1440-daimiao-interior.png) | ![移动端首页](docs/v2/screenshots/m2-390-index.png) |

## 快速开始

要求 Node.js 24+。无需 API Key，也没有外部运行时依赖。

```sh
npm ci
npm run dev        # http://127.0.0.1:4173
npm run build      # -> dist/
npm run preview    # 预览构建产物
npm run validate   # 传统内容数据校验
npm run validate:v2 # 1:1 世界 / 路线 / 3 件 R2 样板校验
npm run validate:batch # 26 站 layout / GLB / PBR / 机位 / 参考图全量校验
npm run validate:tour # 自动游览时间线 / 26站 / 53机位 / 索道数据 1033 checks
npm run typecheck
```

`npm run dev` 与 `npm run build` 会先执行 `scripts/sync-public.mjs`：把 `media/` 的图片、视频、海报、导览图复制到 `public/media/`，把 `data/v2/` 与 `data/terrain/` 复制到 `public/v2/data/` 与 `public/v2/terrain/`；`public/v2/models/pilots/`、`public/v2/models/landmarks/` 与 `public/v2/layout/` 是精雕模型与机位数据本身。`media/` 原件仍在仓库里以保留来源记录。

站点为 hash 路由，纯静态部署：

| 路由 | 内容 |
| --- | --- |
| `#/` | 首页：1:1 泰山世界 + 全山25景章节索引 + 精雕检视台 + 路线摘要 + 数据口径 |
| `#/pilot/<id>` | 首页定位到对应站点，`<id>` 为 26 个站点 id 之一（如 `daimiao`、`bixiaci`、`zhongtianmen`、`yuhuangding`）；亦可 `#/?pilot=<id>` |
| `#/tour` / `#/tour?stop=shibapan` / `#/tour?t=818` | 红门朝圣自动游览（14:24 1×；26 站停靠、十八盘三段、中天门索道 3D 下山） |
| `#/routes` | 全山路线总览（7 官方线路 + 3 索道 + 10 组合 + 27 来源） |
| `#/route` / `#/route?stop=nantianmen` | 旧红门御道地址 → 重定向到 `#/tour`（带 stop 参数） |
| `#/atlas` / `#/atlas?stop=yuhuangding` | 景点志与详情 |
| `#/media` | 影像志（图库 / 视频 / 导览图） |
| `#/making` | 模型档案与插件改进 |
| `#/v2` · `#/v2?pilot=<id>` | 旧预览地址 → 自动重定向到 `#/` 或 `#/pilot/<id>` |
| `#/home` | 旧首页地址 → 自动重定向到 `#/` |

交互：首页世界拖动旋转、滚轮缩放、右键平移，可切「全山 / 红门御道 / 岱顶」视角与「展开全部站名」，点击任一站点看信息卡并跳到对应精雕；章节索引可点选 26 站（支持 ← → / ↑ ↓ / Home / End 键盘切换），检视台顶部有上一景 / 下一景；精雕检视台里用「上一机位 / 下一机位」或机位列表切换 `layout.cameras`，「重置视角」「自动旋转」也可用；参考对照区点缩略图切换大图。自动游览中可用播放/暂停、速度 0.5×/1×/2×、拖动海拔剖面、上一站/下一站、站点列表；空格切换播放、←→ 快退/快进；点击任一站可直达 `#/pilot/<id>` 精雕检视台。路线总览可按类别筛选、展开详情、查看推荐组合与全部来源。图库点击放大，`Esc` 关闭，`←` `→` 翻页。移动端自动改为精简布局，章节索引改单列，机位列表变为底部面板。

## 三维模型与尺度

全山25景由 [dsh-blender-anything](https://github.com/wangxule/dsh-blender-anything) 在 Blender 5.2 里从空场景构建，按 1:1 米制（1 unit = 1 m，+X 东 / +Y 上 / +Z 南），没有全局缩放或垂直夸张。

```text
references ──ingest──> plan.json ──build.py──> scene.blend ──review──> render / compare ──export──> GLB + layout
```

| 模型组 | 位置 | 说明 |
| --- | --- | --- |
| R2 样板（3 件） | `public/v2/models/pilots/` · `public/v2/layout/` · `models/v2/projects/{daimiao,hongmengong,shibapan}` | 岱庙 17 机位 / 8 参考图，红门宫 6 / 3，十八盘 14 / 6 |
| M2 批量（23 件） | `public/v2/models/landmarks/<id>.glb` · `public/v2/layout/<id>.json` · `models/v2/projects/batch-*` | 2–5 个机位；每站 `stats` / `dimensionsM` / `notes` / 参考图 |

每处精雕保留 `project.json`、`references/`、`plan.json`、`build.py`、`renders/`、`reviews/` 与 `deliverables/`；`layout.json` 记录机位、参考图、`dimensionsM`、`stats`、`notes` 与来源说明。更早的全景 DEM 沙盘与 26 站御道数字长卷工程仍在 [`models/projects/`](models/projects)，并在「模型档案」页与 `#/route` 中保留。

### 模型边界（请先读）

- 1:1 仅指比例与坐标真实，不宣称测绘级。岱庙城垣 405.7 m × 236.7 m（含遥参亭前导段总包络 z=527.3 m）；红门宫 86 × 20.9 × 116 m；十八盘 800 × 455.8 × 1,000 m（含崖壁/背景）。各站尺寸与来源见其 layout `notes` / `research/v2/*-model.md`；尺寸与三角面以页面数据卡为准。
- DEM 是 30 m 级公共高程（重采样 512²，格距 ≈46 m）：峰值 1,521 m，玉皇顶官方控制点 1,532.7 m，差约 11.7 m；控制点校正尚未全域生效。地形不做垂直夸张。
- 红门中心线是 OSM 走线量测，不是官方测绘：整线含经石峪支线 10.41 km（比官方 9.5 km 长 9.6%）；去支线主线 9.45 km（−0.5%）。前 ~1.9 km 岱庙—岱宗坊城市段使用 OSM 道路中心线；站点是投影到中心线的 snapped 点。页面按 `lengthVariants` 明示，不改数凑 9.5。
- 神像、藻井、壁画等室内部分为艺术复原；碑记/题刻/匾额以公开资料校字。未在来源中出现的尺寸标为 estimated，不补造。
- M2 批量模型（23 景）按批次建设：部分站点（尤其自然景观）以程序化地形、植被与远山背景概括；每站精度与局限写在 `layout.notes` 与 `research/v2/*.md`。
- 更早的「全景」与「红门御道」沙盘是艺术化数字长卷：站点相对位置 / 海拔取自资料，建筑体量为了可读性有所概括，不能用于施工、导航或测量。
- 官方导览图、实景图片、视频、卫星底图均为第三方媒体，版权归原权利人所有。Esri World Imagery 仅带署名用于非商业演示，不在 MIT 范围内。
- 本应用不是泰山景区官方应用；门票、开放时间、索道与交通为检索时点资料（2026-04-29 官方快照），出发前请以泰山景区最新公告为准。

## 资料与出处

- [`docs/SOURCES.md`](docs/SOURCES.md) — 官方线路 / 景点 / 票务 / 地方志出处，数据冲突与取舍。
- [`docs/CREDITS.md`](docs/CREDITS.md) — 39 张图片、7 条视频、导览图逐项来源与许可说明。
- [`docs/v2/RESEARCH.md`](docs/v2/RESEARCH.md) / [`docs/v2/ROUTES.md`](docs/v2/ROUTES.md) — 1:1 世界、路线目录、各处精雕的来源与证据。
- [`docs/v2/M2_BATCH_BRIEF.md`](docs/v2/M2_BATCH_BRIEF.md) — 全山25景批量生产清单、质量要求与验收。
- [`research/v2/geo.md`](research/v2/geo.md) — UTM、DEM 采样、红门中心线与地形角点。
- [`research/stops.md`](research/stops.md) — 26 站逐站坐标、海拔与冲突考证底稿。
- [`data/stops.json`](data/stops.json) / [`data/v2/landmarks.seed.json`](data/v2/landmarks.seed.json) — 站点资料与 UTM 局部坐标。

## 项目结构

```text
src/v2/pilots.ts        26 站（名称 / 章节 / 顺序）与四章分组：全山25景索引的唯一来源
src/v2/useStopAvailability.ts  布局自动探测（15 s 轮询 + 手动刷新 + 面板回报）
src/v2/                 1:1 世界（TerrainWorld）、精雕检视台（PilotViewer/PilotPanel/PilotPending）、数据适配
src/pages/V2Page.tsx    首页（#/）：世界、全山25景索引、精雕检视台、路线摘要、数据口径
src/pages/              RoutePage · AtlasPage · MediaPage · MakingPage 等内容页
src/styles/v2.css       首页、章节索引与检视台样式
public/v2/models/pilots/  R2 样板 3 件精雕 GLB
public/v2/models/landmarks/ M2 批量 23 件精雕 GLB
public/v2/layout/       26 站机位 / 参考图 / dimensionsM / stats / notes
public/models/          早期全景 / 御道长卷 GLB 与 layout（模型档案）
data/v2/                world.json、geo/**、routes.json、landmarks.seed.json、content/**
data/terrain/           heightmap.bin、meta.json、peaks.json、shaded-relief.png
models/v2/projects/     精雕 Blender 工程与评审记录（daimiao / hongmengong / shibapan / batch-*）
models/projects/        早期全景 / 御道工程
scripts/v2/             validate-v2、validate-geo、build-world-seed 等
scripts/sync-public.mjs media → public/media；data/v2 → public/v2/data；data/terrain → public/v2/terrain
research/v2/            1:1 地理、样板模型、题刻审计底稿
docs/v2/                PLAN / PREVIEW / GATE / RESEARCH / ROUTES 与截图
```

## 验证

全山25景首页的验证记录（typecheck、build、生产 preview、1440×900 / 390×844 Playwright 截图、console 0、26 站轮换结果与限制）见 [`docs/v2/PREVIEW.md`](docs/v2/PREVIEW.md)。历史内容页验证见 [`docs/VERIFICATION.md`](docs/VERIFICATION.md)。

## 许可与致谢

- 本项目原创代码、原创文案与程序化模型：MIT，见 [LICENSE](LICENSE)。
- 第三方图片 / 视频 / 地图 / 卫星影像：版权归原权利人，仅用于非商业文化展示与学习，**不在 MIT 范围内**，见 [docs/CREDITS.md](docs/CREDITS.md)。
- 字体：Ma Shan Zheng、Noto Serif SC，SIL Open Font License 1.1。
- 资料：泰山风景名胜区管理委员会官网、山东省情资源库 / 泰安市情资料库、新华社、Bilibili 公开内容。
- 制作工具：Blender 5.2.1 LTS、dsh-blender-anything、React、Three.js、Vite。

---

**English summary.** Shuyou Taishan ("Digital Pilgrimage of Mount Tai") is an open-source interactive 3D guide. The homepage is a 1:1 metric Mount Tai world built from a 512² DEM and UTM 50N coordinates, with no vertical exaggeration. All 25 Hongmen-route stops plus Daimiao are presented in a four-chapter index: each stop has its own 1:1 GLB, camera layouts, dimension/provenance cards and reference comparison. The site also keeps a 26-stop Hongmen route scroll, an atlas, a media archive and a making-of archive. Not an official Mount Tai product; not a survey-grade reconstruction. Photography, video and satellite imagery remain the property of their respective rights holders and are used for non-commercial demonstration only.