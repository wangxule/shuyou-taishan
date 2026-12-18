# 数游泰山 · Shuyou Taishan

> **一山一米，重写泰山。** 1:1 米制泰山世界，首批开放岱庙 / 红门宫 / 十八盘三处精雕。

[在线体验](https://wangxule.github.io/shuyou-taishan/) · [dsh-blender-anything 插件](https://github.com/wangxule/dsh-blender-anything) · [资料出处](docs/SOURCES.md) · [影像版权](docs/CREDITS.md) · [首页与精雕实现记录](docs/v2/PREVIEW.md)

![数游泰山首页](docs/v2/screenshots/home-1440-hero.png)

## 这是什么

「数游泰山」是一个可以在浏览器里**旋转、检视、阅读**的数字泰山。打开首页，就是一座按米计的 1:1 泰山世界；岱庙、红门宫、十八盘三段作为首批精雕率先开放，可以逐景旋转、切换机位、对照参考图。

- **泰山世界（首页 `#/`）** — 512 × 512 DEM 按 WGS84 / UTM 50N 逐点投影成 23.72 × 23.62 km 的 1:1 山体，垂直夸张 1.00×；26 站标记、873 点红门中心线、等高线、实时「视点深度」比例尺与北针。支持拖动旋转、滚轮缩放、右键平移与「全山 / 红门御道 / 岱顶」三个视角。
- **首批开放三景** — 每处一份 1:1 GLB 与机位 layout，可旋转、缩放、按机位逐一定位，并对照参考图。
  - **岱庙** — 南起遥参亭、岱庙坊，经正阳门、配天门、仁安门至天贶殿与后寝宫的中轴院落；17 个机位、8 张参考图；天贶殿室内可看泰山神像、藻井与壁画带。
  - **红门宫** — 飞云阁跨路门洞、东西两院与元君殿；6 个机位、3 张参考图；元君殿为艺术复原室内。
  - **十八盘** — 慢十八、不紧不慢又十八、紧十八三段盘道至南天门；14 个机位、6 张参考图。
  - 室内机位（天贶殿 / 元君殿）带有克制的暖色背光、柔和光柱、香烟与微光尘粒氛围。
  - 其余 22 处胜迹的 1:1 精雕将按批次上线；它们的位置已在全山世界标出，完整资料仍可在景点志、影像志与红门御道长卷中查看。
- **红门御道** — 26 站数字长卷：从岱庙到日观峰·拱北石，每一站都有可辨识的建筑、石刻、松石与盘道，配文、图、海拔剖面、上一站/下一站、自动巡游与「行前须知」。
- **景点志** — 26 处胜迹的详细档案：180–240 字正文、山史典故、不可错过、行山贴士与逐条出处；支持章节筛选与搜索。
- **影像志** — 39 张实景、新华社官方短片、7 条视频条目与官方导览图；每项附来源与版权说明。
- **模型档案** — 三处精雕与更早的全景 DEM 沙盘、26 站御道数字长卷的完整制作记录，以及 dsh-blender-anything 在实战中新增的能力。

## 数字一览

| 维度 | 数字 |
| --- | --- |
| 世界范围 | 23.72 × 23.62 km（UTM 四角）；DEM 512²，格距约 46 m，海拔 118–1,521 m |
| 地形网格 | 262,144 顶点 / 522,242 三角面；垂直夸张 1.00× |
| 玉皇顶 | 官方控制点 1,532.7 m；DEM 峰值 1,521 m（控制点校正仍在进行） |
| 红门御道 | 官方 9.5 km / 7,863 级台阶；中心线 873 点，整线 10.41 km（含经石峪支线），去支线 9.45 km（−0.5%） |
| 首批三景 | 岱庙、红门宫、十八盘三段，均为 1:1 米制；其余 22 处待精雕 |
| 内容档案 | 26 处景点志、39 张实景、7 条视频、1 张官方导览图 |
| 模型证据 | 三处精雕的 project / plan / build / render / review / export 全流程产物 |

## 画面

| 泰山世界 · 1:1 | 首批精雕 · 岱庙 |
| --- | --- |
| ![泰山世界](docs/v2/screenshots/home-1440-world.png) | ![岱庙](docs/v2/screenshots/home-1440-pilot-daimiao.png) |
| **天贶殿室内 · 暖光与香烟** | **十八盘 · 紧十八** |
| ![天贶殿室内](docs/v2/screenshots/home-1440-daimiao-interior.png) | ![十八盘](docs/v2/screenshots/home-1440-pilot-shibapan.png) |
| **红门宫 · 飞云阁** | **移动端 · 390 × 844** |
| ![红门宫](docs/v2/screenshots/home-1440-pilot-hongmengong.png) | ![移动端首页](docs/v2/screenshots/home-390-hero.png) |

## 快速开始

要求 Node.js 24+。无需 API Key，也没有外部运行时依赖。

```sh
npm ci
npm run dev        # http://127.0.0.1:4173
npm run build      # -> dist/
npm run preview    # 预览构建产物
npm run validate   # 传统内容数据校验
npm run validate:v2 # 1:1 世界 / 路线 / 样板 layout 与 GLB 校验
npm run typecheck
```

`npm run dev` 与 `npm run build` 会先执行 `scripts/sync-public.mjs`：把 `media/` 的图片、视频、海报、导览图复制到 `public/media/`，把 `data/v2/` 与 `data/terrain/` 复制到 `public/v2/data/` 与 `public/v2/terrain/`；`public/v2/models/pilots/` 与 `public/v2/layout/` 是精雕模型与机位数据本身。`media/` 原件仍在仓库里以保留来源记录。

站点为 hash 路由，纯静态部署：

| 路由 | 内容 |
| --- | --- |
| `#/` | 首页：1:1 泰山世界 + 首批开放三景 + 路线摘要 + 数据口径 |
| `#/pilot/daimiao` · `#/pilot/hongmengong` · `#/pilot/shibapan` | 首页定位到对应精雕（亦可 `#/?pilot=<id>`） |
| `#/route` / `#/route?stop=nantianmen` | 红门御道 26 站数字长卷 |
| `#/atlas` / `#/atlas?stop=yuhuangding` | 景点志与详情 |
| `#/media` | 影像志（图库 / 视频 / 导览图） |
| `#/making` | 模型档案与插件改进 |
| `#/v2` · `#/v2?pilot=<id>` | 旧预览地址 → 自动重定向到 `#/` 或 `#/pilot/<id>` |
| `#/home` | 旧首页地址 → 自动重定向到 `#/` |

交互：首页世界拖动旋转、滚轮缩放、右键平移，可切「全山 / 红门御道 / 岱顶」视角与「展开全部站名」，点击站点看信息卡并跳到对应精雕；精雕检视台里用「上一机位 / 下一机位」或机位列表切换 `layout.cameras`（岱庙 17 / 红门宫 6 / 十八盘 14），「重置视角」「自动旋转」也可用；参考对照区点缩略图切换大图。御道中点击左侧站点 / 地图标记 / 海拔剖面的圆点，`←` `→` 可切换站点，自动巡游每 7.2 秒前进一站；图库点击放大，`Esc` 关闭，`←` `→` 翻页；御道左下「行前须知」展开门票、时间、行程与交通。移动端自动改为精简布局，机位列表变为底部面板。

## 三维模型与尺度

首批三处精雕都由 [dsh-blender-anything](https://github.com/wangxule/dsh-blender-anything) 在 Blender 5.2 里从空场景构建，按 1:1 米制（1 unit = 1 m，+X 东 / +Y 上 / +Z 南），没有全局缩放或垂直夸张。

```text
references ──ingest──> plan.json ──build.py──> scene.blend ──review──> render / compare ──export──> GLB + layout
```

| 精雕 | 数据与工程 |
| --- | --- |
| 岱庙 | `public/v2/models/pilots/daimiao.glb` · `public/v2/layout/daimiao.json` · [`models/v2/projects/daimiao`](models/v2/projects/daimiao) |
| 红门宫 | `public/v2/models/pilots/hongmengong.glb` · `public/v2/layout/hongmengong.json` · [`models/v2/projects/hongmengong`](models/v2/projects/hongmengong) |
| 十八盘 | `public/v2/models/pilots/shibapan.glb` · `public/v2/layout/shibapan.json` · [`models/v2/projects/shibapan`](models/v2/projects/shibapan) |

每处精雕保留 `project.json`、`references/`、`plan.json`、`build.py`、`runs/`、`renders/`、`reviews/` 与 `deliverables/`；`layout.json` 记录机位、参考图、`dimensionsM`、`stats`、`notes` 与来源说明。更早的全景 DEM 沙盘与 26 站御道数字长卷工程仍在 [`models/projects/`](models/projects)，并在「模型档案」页与 `#/route` 中保留。

### 模型边界（请先读）

- 1:1 仅指比例与坐标真实，不宣称测绘级。岱庙城垣 405.7 m × 236.7 m（含遥参亭前导段总包络 z=527.3 m）；红门宫 86 × 20.9 × 116 m；十八盘 800 × 455.8 × 1,000 m（含崖壁/背景）。尺寸与来源见各 layout `notes` / `research/v2/*-model.md`。
- DEM 是 30 m 级公共高程（重采样 512²，格距 ≈46 m）：峰值 1,521 m，玉皇顶官方控制点 1,532.7 m，差约 11.7 m；控制点校正尚未全域生效。地形不做垂直夸张。
- 红门中心线是 OSM 走线量测，不是官方测绘：整线含经石峪支线 10.41 km（比官方 9.5 km 长 9.6%）；去支线主线 9.45 km（−0.5%）。前 ~1.9 km 岱庙—岱宗坊城市段使用 OSM 道路中心线；站点是投影到中心线的 snapped 点。页面按 `lengthVariants` 明示，不改数凑 9.5。
- 首批三景中的神像、藻井、壁画等室内部分为艺术复原；碑记/题刻/匾额以公开资料校字。未在来源中出现的尺寸标为 estimated，不补造。
- 更早的「全景」与「红门御道」沙盘是艺术化数字长卷：站点相对位置 / 海拔取自资料，建筑体量为了可读性有所概括，不能用于施工、导航或测量。
- 官方导览图、实景图片、视频、卫星底图均为第三方媒体，版权归原权利人所有。Esri World Imagery 仅带署名用于非商业演示，不在 MIT 范围内。
- 本应用不是泰山景区官方应用；门票、开放时间、索道与交通为检索时点资料（2026-04-29 官方快照），出发前请以泰山景区最新公告为准。

## 资料与出处

- [`docs/SOURCES.md`](docs/SOURCES.md) — 官方线路 / 景点 / 票务 / 地方志出处，数据冲突与取舍。
- [`docs/CREDITS.md`](docs/CREDITS.md) — 39 张图片、7 条视频、导览图逐项来源与许可说明。
- [`docs/v2/RESEARCH.md`](docs/v2/RESEARCH.md) / [`docs/v2/ROUTES.md`](docs/v2/ROUTES.md) — 1:1 世界、路线目录、三处精雕的来源与证据。
- [`research/v2/geo.md`](research/v2/geo.md) — UTM、DEM 采样、红门中心线与地形角点。
- [`research/stops.md`](research/stops.md) — 26 站逐站坐标、海拔与冲突考证底稿。
- [`data/stops.json`](data/stops.json) / [`data/v2/landmarks.seed.json`](data/v2/landmarks.seed.json) — 站点资料与 UTM 局部坐标。

## 项目结构

```text
src/v2/                 1:1 世界（TerrainWorld）、样板检视台（PilotViewer/PilotPanel）、数据适配
src/pages/V2Page.tsx    首页（#/）：世界、首批三景、路线摘要、数据口径
src/pages/              RoutePage · AtlasPage · MediaPage · MakingPage 等内容页
src/styles/v2.css       首页与检视台样式
public/v2/models/pilots/ 三处精雕 GLB
public/v2/layout/       机位 / 参考图 / dimensionsM / stats / notes
public/models/          早期全景 / 御道长卷 GLB 与 layout（模型档案）
data/v2/                world.json、geo/**、routes.json、content/**
data/terrain/           heightmap.bin、meta.json、peaks.json、shaded-relief.png
models/v2/projects/     三处精雕的 Blender 工程与评审记录
models/projects/        早期全景 / 御道工程
scripts/v2/             validate-v2、validate-geo、build-world-seed 等
scripts/sync-public.mjs media → public/media；data/v2 → public/v2/data；data/terrain → public/v2/terrain
research/v2/            1:1 地理、样板模型、题刻审计底稿
docs/v2/                PLAN / PREVIEW / GATE / RESEARCH / ROUTES 与截图
```

## 验证

当前首页的验证记录（typecheck、build、生产 preview、1440×900 / 390×844 Playwright 截图、console 0、误差与限制）见 [`docs/v2/PREVIEW.md`](docs/v2/PREVIEW.md)。历史内容页验证见 [`docs/VERIFICATION.md`](docs/VERIFICATION.md)。

## 许可与致谢

- 本项目原创代码、原创文案与程序化模型：MIT，见 [LICENSE](LICENSE)。
- 第三方图片 / 视频 / 地图 / 卫星影像：版权归原权利人，仅用于非商业文化展示与学习，**不在 MIT 范围内**，见 [docs/CREDITS.md](docs/CREDITS.md)。
- 字体：Ma Shan Zheng、Noto Serif SC，SIL Open Font License 1.1。
- 资料：泰山风景名胜区管理委员会官网、山东省情资源库 / 泰安市情资料库、新华社、Bilibili 公开内容。
- 制作工具：Blender 5.2.1 LTS、dsh-blender-anything、React、Three.js、Vite。

---

**English summary.** Shuyou Taishan ("Digital Pilgrimage of Mount Tai") is an open-source interactive 3D guide. The homepage is a 1:1 metric Mount Tai world built from a 512² DEM and UTM 50N coordinates, with no vertical exaggeration; Da Miao, Hongmen Palace and the Eighteen Bends are the first three detailed 1:1 models, each with camera presets, reference comparison, dimension and provenance cards. The site also keeps a 26-stop Hongmen route scroll, an atlas, a media archive and a making-of archive. Not an official Mount Tai product; not a survey-grade reconstruction. Photography, video and satellite imagery remain the property of their respective rights holders and are used for non-commercial demonstration only.
