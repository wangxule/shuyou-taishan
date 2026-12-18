# v2 预览页 — 1:1 世界 + M1 样板检视（`#/v2`）

> 状态：**M1 预览可用，三件真实样板已接入并通过页面验证**（2026-12-18 20:30 CST）。
> `public/v2/models/pilots/{daimiao,hongmengong,shibapan}.glb` 与 `public/v2/layout/{id}.json` 均已落盘：15 / 6 / 14 个 layout 机位、8 / 3 / 6 张参考图、dimensionsM 与 stats 都已在页面上检视；1440×900 与 390×844 截图、typecheck、生产 build、生产 preview 全部通过，console error / warning = 0。
> M1 闸门仍属「验收中」：本页只提供检视与数据口径，不替代用户视觉验收；验收通过前不铺开 25 景。

## 1. 入口与导航

- `#/v2` — 预览页；`#/v2?pilot=daimiao` / `hongmengong` / `shibapan` — 深链到对应样板标签。
- 桌面主导航新增第 6 项「06 v2 预览」（`src/components/SiteHeader.tsx`，最小改动）；移动端菜单由同一 `LINKS` 驱动。
- 页面内 v1 入口：hero「回到 v1 全景」、M1 闸门卡「v1 全景 / v1 红门御道 / v1 景点志」、数据区链接、页尾 CTA（v1 全景 / v1 红门御道 / v1 模型档案）；全局页脚照常。
- 路由：`src/lib/hash.ts` 的 `HashRoute['name']` 增加 `'v2'`；`src/App.tsx` 渲染 `<V2Page initialPilot={route.params.get('pilot')} />`。
- 切换样板标签时用 `history.replaceState` 更新 `#/v2?pilot=<id>`（不触发滚动）；点地图上的样板站点 → 选中该标签并滚动到 `#v2-pilots`。

## 2. 真实 1:1 世界（`#v2-world`）

### 数据与映射

- DEM：`data/terrain/heightmap.bin`（512 × 512，uint16 LE，row 0 = 北，col 0 = 西，单位 m）。按 `data/terrain/meta.json` 的像素中心约定取 u/v：`u=(lon−lonMin)/(lonMax−lonMin)`、`v=(latMax−lat)/(latMax−latMin)`；顶点 `y = heights[i]`（米，**无任何垂直系数**）。
- 网格顶点 x/z 优先用 `data/v2/geo/terrain-corners.json` 的 `corners`（nw/ne/sw/se）做双线性；缺文件时回退到与 `scripts/v2/build-world-seed.mjs` 完全相同的 WGS84 → UTM 50N 前向公式（`src/v2/geo.ts` 的 `utm50n`）。
- 26 站标记：从 `data/v2/landmarks.seed.json` 的 lat/lon 用同一 UTM 公式反算局部 x/z，`y` 用 DEM 双线性采样（高程文本仍显示 seed 的 `elevationM`）。
- 世界原点：岱庙中轴（36.194667°N, 117.124528°E；easting 511195.767, northing 4005547.405；海拔 154 m）；x=东、y=海拔、z=南（北为 −z）。
- 红门路线：`data/v2/geo/hongmen-centerline.json` → 873 点连续中心线（Line2 粗线，抬 26 m 只为避免与 DEM 表面 z-fight，不进入长度统计）；缺文件时回退到 26 站弦线并明确标注「站点弦线（中心线待接入）」。
- `terrain-corners.json` 的角点双线性网格 vs 站点 UTM 精确投影：在 26 站处最大差 **8.15 m**（经石峪，< 0.2 个 DEM 格）。标记因此用 UTM 保证与 seed local 对齐（见下）。

### 页面实测数字（均由已载入数据实时计算，非硬编码）

| 指标 | 值 | 来源 |
| --- | --- | --- |
| 地形 UTM 范围 | **23.72 × 23.62 km**（东西 × 南北） | terrain-corners 四角 / world bbox |
| 地形网格 | 262,144 顶点 / 522,242 三角面 | 512 × 512 DEM 索引网格 |
| DEM 格距 | ≈ 46.3 m | 范围 / (512−1) |
| 高程 | 118–1,521 m（DEM 峰值 1,521 m） | heightmap 实测 min/max |
| 玉皇顶控制点 | **1,532.7 m** | landmarks.seed.json / world.elevationControlPoints |
| 控制点 vs DEM 差 | 11.7 m（控制点校正尚未全域生效） | 页面数据区明示 |
| 站点 UTM 反算 vs seed local | ≤ 0.01 m | 26 站逐点比对（`deriveWorldStats`） |
| 红门中心线 | 873 点，整线 **10.41 km**（含经石峪支线，+9.6%）；去支线主线 **9.45 km（−0.5%）** | hongmen-centerline.json 的 `lengthM` / `lengthVariants` |
| 官方口径 | 9.5 km / 7,863 级（2026-04-29 快照） | routes.json；`routes.seed.json` 可回退 |
| 垂直夸张 | **1.00×** | 页面标注 + 网格 y 直接取 DEM |

### 交互与信息层

- OrbitControls：拖动旋转、滚轮缩放、右键平移；`minDistance 500 / maxDistance 70000`（真实米），`maxPolarAngle 0.495π`。
- 视角预设（相机 tween ≈ 950 ms）：「全山」「红门御道」「岱顶」；用户一拖动即退出预设、进入自由视角。
- 标记：26 站全部可点；3 个 M1 样板站用金色脉冲点，默认常显站名；其它站名按屏幕碰撞自动避让，可点「展开全部站名」；悬停/选中会强制显名。点击站点出信息卡（名称、类型、海拔、第 n 站）；样板站显示「在样板检视台打开」，会选中对应标签并滚动到 `#v2-pilots`。
- 动态比例尺：按相机到 Orbit target 的距离、FOV 与画布 CSS 高度算 `m/px`，再取 10 m–50 km 的整数档；标注「视点深度」，**只在该深度成立**（透视下近大远小，不冒充全图比例尺）。
- 北针：把 target 北方 1 km 的点投影到屏幕求角度，随相机旋转。
- 高程图例：低/高 118–1,521 m，与地形顶点色同一组 8 色带；等高线每 100 m 一条（着色器 `fwidth` 抗锯齿）。
- 右上角实时 overlay：23.72 × 23.62 km、玉皇顶 1,532.7 m、DEM 118–1,521 m、垂直夸张 1.00×。
- 移动端（≤760px）：隐藏 overlay 的统计/图例/提示（下方 statband 仍完整显示），比例尺移到底部左侧，北针右下；视口高度 470px（≤420px 时 430px）。

## 3. M1 三件样板（`#v2-pilots`）

### 结构与闸门

- 顶部明显标注 **M1 闸门**：「样板未过验收，不铺开 25 景」；说明本页只是 M1 样板与 1:1 世界底座，并给出 v1 入口（全景 / 红门御道 / 景点志）。
- 三张样板标签（`role=tablist`，支持 ←/→ 键盘切换）：01 岱庙 / 02 红门宫 / 03 十八盘；当前标签写回 `?pilot=`。
- 样板头：名称、英文、chapter、scope、海拔、坐标、顺位；数据来自 landmarks.seed.json + `src/v2/pilots.ts` 的静态元数据。
- 样板释义：`data/v2/content/pilot-landmarks.json` → `landmarks[id]`，渲染 `title`、`summary[]`、`facts[{label,text}]`、`visitingNotes[]`、`sources[]`（非 http 的 local-data 来源不渲染链接）；文案缺失时回退到 `pilot.blurb` 并标注「样板文案生成中」。

### 三件真实样板（2026-12-18 落盘，页面实测）

| 样板 | GLB | layout.stats（三角面 / 顶点 / 对象 / 材质） | dimensionsM（X × Y × Z） | 机位 | 参考图 | GLB 载入实测 | 到机位可用* |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 岱庙 daimiao | 25,095,088 B（23.9 MB） | 281,754 / 640,564 / 32 / 53 | 236.7 × 24.55 × 527.3 m | 15 | 8 | 281,748 三角面 · 243 网格 · 53 材质 · 网格 100 m | 3.0 s |
| 红门宫 hongmengong | 13,060,864 B（12.5 MB） | 187,496 / 257,917 / 81 / 52 | 86 × 21.11 × 116 m | 6 | 3 | 187,496 三角面 · 250 网格 · 52 材质 · 网格 20 m | 3.8 s |
| 十八盘 shibapan | 14,551,636 B（13.9 MB） | 287,203 / 505,386 / 16 / 50 | 800 × 455.8 × 1,000 m | 14 | 6 | 287,203 三角面 · 83 网格 · 50 材质 · 网格 200 m | 3.1 s |

\* 到机位可用 = 无头 Chromium 从 `goto` 到 `.v2-camselect` 出现（页面数据已载入、GLB 解析完成、可操作机位）的观测时间；本机、本地 dev server，仅作可交互性参考，不是性能验收。

- 三角面/尺寸/材质数来自 `layout.stats` 与 `layout.dimensionsM`；「GLB 载入实测」是 `PilotViewer` 遍历已加载 scene 的结果（三角面与 layout 基本一致；岱庙差 6 个三角面，因为 GLTFLoader 把多 primitive 拆成 Mesh，按各 mesh 计）。两者都显示在数据卡里。
- 岱庙 `dimensionsM.z = 527.3 m` 含遥参亭 + 岱庙坊前导段；城垣本体 405.7 m × 236.7 m（layout.notes 与页面 notes 已写明）。十八盘 `bbox` 含两侧崖壁/背景地形（800 × 1,000 m）；三段台阶与 core bbox 在 layout 的 `sections` / `stairBBox` 里（页面展示 layout 给出的总尺寸，不另改数）。
- 默认机位：岱庙 `hero`「中轴全景 · 自南向北（遥参亭→厚载门）」(FOV 21.7°)；红门宫 `hero`「飞云阁·红门中轴（人视）」(FOV 56°)；十八盘 `overview`「十八盘全景 · 东南俯瞰」(FOV 56°)。

### 检视台（`PilotViewer`）

- 读取 `public/v2/layout/<id>.json`（PILOT_CONTRACT 形状）：`glb`（public 根相对路径，如 `v2/models/pilots/daimiao.glb`，经 `asset()` 解析）、`cameras[{id,name,position,target,fov}]`、`defaultCamera`、`orbit{minDistance,maxDistance}`、`dimensionsM`、`bbox`、`stats`、`references`、`notes`、`originNote`、`sourceProject`。
- **机位选择器**：`layout.cameras` 的全部条目都在 selector 里（岱庙 15 / 红门宫 6 / 十八盘 14）——上一机位 / 下一机位按钮 + 当前机位按钮展开下拉列表（含序号、完整名称、FOV）。选一个机位 → 900 ms ease 动画到 position/target/fov；「重置视角」回默认；「自动旋转」切 autoRotate；用户开始拖动即进入自由视角并清空当前机位高亮。最初把全部机位按钮平铺在画面上方，岱庙 15 个按钮会盖住 4 行画面，因此改为当前紧凑 picker；全部 layout 机位仍可一键到达。
- Orbit：`enableDamping`、`minDistance/maxDistance` 取 layout.orbit（缺失时按 bbox 推算）；`maxPolarAngle≈0.495π`。
- GLB：`GLTFLoader` 载入，`1 unit = 1 m`；按真实包围盒建地面 + 参考网格（nice step，如 100 m）、平行光阴影（PCFShadowMap，2048 map，阴影相机随 bbox 适配）、半球光 + 轮廓光、RoomEnvironment 环境反射、ACES 色调映射、近远裁面随 bbox 调整。
- 数据卡（`M1 DATA CARD`）：`dimensionsM`（东西 X / 高程 Y / 南北 Z）、`layout.stats`（三角面、顶点、对象、材质、文件 bytes）、`units`、`originNote`、`notes[]`、可展开的 bbox / sourceProject；另显示 **GLB 载入实测**（由已加载 scene 统计的三角面、网格数、材质数、参考网格步长）。
- 参考对照：`layout.references[]`（`file` 相对 public 根，如 `media/images/daimiao-8.jpg`）→ 大图 + 缩略图切换 + caption + 来源链接；图片走 `asset()`（本地 `/media/...`，sync-public 负责把 `media/` 复制到 `public/media/`）；缺 references 时给占位。真实数量：岱庙 8、红门宫 3、十八盘 6。
- 缺文件状态：layout 返回 404 或被 Vite SPA fallback 成 HTML → 解析为 `missing` → 显示「样板生成中」（字形水印、名称、期望的两个文件路径、「重新检查」按钮）；layout 已到但 GLB 尚未到 → 同一 friendly pending 覆盖层，但数据卡/文案仍可用。不抛异常、不显示白屏。此路径在真实样板落盘前用 `#/v2?pilot=hongmengong` 实测（见 §5 截图 `v2-1440-fallback-pending.png`、`v2-390-fallback-pending.png`）；落盘后刷新即恢复，无需改码。
- 载入中：进度条 + 百分比（拿到 Content-Length 时），无总长时显示不定进度文案。

### 路线摘要（`#v2-route`）

- 优先 `data/v2/routes.json` 的 `walk-hongmen`（name / summary / description / highlights / caveats / hours / entry / exits / difficulty / eligibility / sourceUrl / officialTimes），回退 `data/v2/routes.seed.json`；页面明示当前来源。
- 统计：官方里程 9.5 km、台阶 7,863 级、中心线量测 10.41 km；旁边给出口径说明：OSM 走线量测非官方测绘，整线含经石峪支线 10.41 km（+9.6%），去支线主线 9.45 km（−0.5%）。
- 中心线分段（慢十八盘 0.22 km / 不紧不慢又十八盘 0.26 km / 紧十八盘 0.15 km）来自 centerline.sections；线路目录 11 条（含索道）来自 routes.json 的 `routes.length`。

## 4. 数据流与改动文件

### `scripts/sync-public.mjs` 新增

```js
['data/v2', 'public/v2/data'],          // world, landmarks.seed, routes.json, content/**, geo/**
['data/terrain', 'public/v2/terrain'],  // heightmap.bin, meta.json, peaks.json …
```

- `predev` / `prebuild` 都是 `node scripts/sync-public.mjs`，所以 `npm run dev` 与 `npm run build`（以及生产 dist）都自带 `v2/data/**` 与 `v2/terrain/**`。
- `public/v2/models/**` 与 `public/v2/layout/**` 由建模 agent 直接写入 public（不在 sync 的删除/覆盖范围内），Vite 自动作为静态资源提供，`vite build` 原样拷入 `dist/v2/`。
- 页面读取的 URL：`v2/data/world.json`、`v2/data/landmarks.seed.json`、`v2/data/routes.json`（缺失回退 `routes.seed.json`）、`v2/data/content/pilot-landmarks.json`、`v2/data/geo/hongmen-centerline.json`、`v2/data/geo/terrain-corners.json`、`v2/terrain/heightmap.bin`、`v2/terrain/meta.json`、`v2/layout/<id>.json`、`v2/models/pilots/<id>.glb`、`media/...`。

### 文件

| 文件 | 作用 |
| --- | --- |
| `src/v2/types.ts` | 世界/地形/路线/layout/content 类型 |
| `src/v2/geo.ts` | UTM 50N 前向公式（同 build-world-seed）、terrainFrame、DEM 双线性采样、XZ 反查采样 |
| `src/v2/data.ts` | centerline / stop-chain fallback、路线目录、样板文案、世界统计推导、格式化与字段容错 |
| `src/v2/useV2Data.ts` | 一次性加载并解码 DEM/JSON；可选文件缺失时安静回退；`reload()` |
| `src/v2/TerrainWorld.tsx` | 512² 地形网格、等高线着色、中心线、26 marker + 标签避让、三个视角、动态比例尺、北针、站点卡 |
| `src/v2/PilotViewer.tsx` | GLB + layout 检视台、机位 picker 与 tween、OrbitControls、光照/阴影/地面/网格、加载/缺失状态 |
| `src/v2/PilotPanel.tsx` | layout 拉取与状态机、样板头、文案、数据卡、参考对照 |
| `src/v2/PilotPending.tsx` | 「样板生成中」友好占位 |
| `src/v2/pilots.ts` | 三件样板的静态元数据与 `PilotId` 守卫 |
| `src/pages/V2Page.tsx` | hero、世界、闸门、标签、路线摘要、数据口径、v1 CTA |
| `src/styles/v2.css` | 全部 v2 样式（含 980/760/420 断点） |
| `src/lib/hash.ts`、`src/App.tsx`、`src/components/SiteHeader.tsx`、`src/styles.css` | 路由 `v2`、页面挂载、导航第 6 项、引入 v2.css |
| `scripts/sync-public.mjs` | 新增 data/v2 + data/terrain 复制 |
| `docs/v2/screenshots/v2-*.png` | 本轮 Playwright 截图（真实样板状态 + 缺失状态）；`m1-*.png` 为 lead 的 M1 截图，未改 |

## 5. 验证记录

### 命令（全部通过，真实样板落盘后重跑）

```text
npx tsc --noEmit                         → exit 0
npm run build                            → 2275 modules, ✓ built in 967 ms；dist/assets/index-*.js 1,134.62 kB、CSS 110.12 kB
node scripts/v2/validate-v2.mjs          → v2 checks: 69, failures: 0（含三件 GLB 尺寸与 stats 检查）
```

- 生产构建检查：`dist/v2/data/geo/{hongmen-centerline,terrain-corners,cableways}.json`、`dist/v2/data/content/pilot-landmarks.json`、`dist/v2/terrain/heightmap.bin`、`dist/v2/layout/{daimiao,hongmengong,shibapan}.json`、`dist/v2/models/pilots/{daimiao,hongmengong,shibapan}.glb` 均在。
- 生产 preview（`npx vite preview --port 4181`）+ Playwright：`#/v2?pilot=daimiao` → 依次切 红门宫 / 十八盘 / 岱庙 全部载入，`scrollWidth=1440`，console error/warning/requestfailed = **0**。

### Playwright（chromium-1255 headless，`--enable-webgl --ignore-gpu-blocklist`）

| 场景 | 结果 | console error+warning+requestfailed |
| --- | --- | --- |
| 1440 × 900：`#/v2` hero / world / route / data | `scrollWidth 1440 = clientWidth 1440` | **0** |
| 1440 × 900：岱庙（默认 hero、机位下拉、切天贶殿机位、refs 切换） | 15 机位菜单、01/15 → 04/15、8 张参考图、裁切正常 | **0** |
| 1440 × 900：红门宫（默认 hero、切西南俯瞰机位） | 6 机位、01/6 → 03/6、3 张参考图 | **0** |
| 1440 × 900：十八盘（默认 overview、切 slow18、切 tight18） | 14 机位、01/14 → 03/14 → 08/14、6 张参考图 | **0** |
| 1440 × 900：标签往返 daimiao→hongmengong→shibapan→daimiao→hongmengong→shibapan | 每次 active tab / hash 正确、canvas 恒为 2（旧 viewer dispose）、无残留 pending | **0** |
| 390 × 844：hero / world / route / daimiao viewer / 机位 bottom-sheet / 切东南俯瞰 | `scrollWidth 390 = clientWidth 390`；stage 350 宽；菜单 366 宽 x 12–378、y 326–832 完整可见 | **0** |
| 1440 × 900 production preview（三个样板切换） | 全部载入，`scrollWidth 1440` | **0** |

- 实测加载（headless，goto → `.v2-camselect` 出现）：岱庙 3.0 s、红门宫 3.8 s、十八盘 3.1 s（含页面数据与 GLB 解析）。
- 交互实测：岱庙点「天贶殿 · 重檐庑殿正面」→ 机位文字变「机位 04 / 15」；点第 4 张参考缩略图 → 主图 `src=/media/images/daimiao-4.jpg`、caption「04 / 08 正阳门城台与五凤楼：…」；红门宫切「红门宫全景·西南俯瞰」→「机位 03 / 6」；十八盘切「慢十八 · 盘道」→「机位 03 / 14」、切「紧十八 · 仰望南天门」→「机位 08 / 14」。
- 标签切换后页面 console 为 0；canvas 只有 world + 当前 viewer 两个，说明旧 WebGL 资源已卸载。
- 缺失状态（样板落盘前真实状态）：三个 layout 请求被 Vite SPA fallback 返回 HTML，页面按「未生成」处理，显示「样板生成中」+ 期望路径 + 重新检查；无 detail 报错、无 console 错误。证据截图保留为 `v2-1440-fallback-pending.png` / `v2-390-fallback-pending.png`。
- 合成测试（真实 GLB 未到时的通路验证）：用 Playwright `page.route` 注入 40×20×30 m 合成 GLB + 合成 layout，走通 GLB/机位 tween/参考图切换；期间发现 three 0.187 已移除 `PCFSoftShadowMap` → 改用 `PCFShadowMap`，之后 console = 0。该测试未进入交付截图。

### 截图（`docs/v2/screenshots/`）

- 1440：`v2-1440-hero.png`、`v2-1440-world.png`、`v2-1440-pilot-daimiao.png`、`v2-1440-pilot-daimiao-cameras.png`、`v2-1440-pilot-daimiao-tiankuang.png`、`v2-1440-references-daimiao.png`、`v2-1440-pilot-hongmengong.png`、`v2-1440-pilot-hongmengong-overview.png`、`v2-1440-pilot-shibapan.png`、`v2-1440-pilot-shibapan-slow18.png`、`v2-1440-route.png`、`v2-1440-data.png`、`v2-1440-fallback-pending.png`。
- 390：`v2-390-hero.png`、`v2-390-world.png`、`v2-390-pilot-daimiao.png`、`v2-390-pilot-daimiao-cameras.png`、`v2-390-pilot-daimiao-iso.png`、`v2-390-route.png`、`v2-390-fallback-pending.png`。

### 复验

```powershell
node scripts/sync-public.mjs
npm run typecheck; npm run build
npx vite --host 127.0.0.1 --port 4180 --strictPort --bypass-lock
node .tmp/v2-shoot.mjs out=.tmp/v2-pilot.png width=1440 height=900 wait=12000 url=http://127.0.0.1:4180/#/v2?pilot=daimiao   # 本地脚本，未入库
```

## 6. 已知限制（不粉饰）

- **视觉验收归 M1 闸门，不归本页**：本页验证的是「数据可得、机位可切、参考可对照、统计可读、无报错」；模型本身的形制/材质/细部是否达到 M1 标准由 `docs/v2/M1_GATE.md` 与用户验收决定，本页不替它背书。
- **控制点校正未作用于地形**：DEM 最高 1,521 m，玉皇顶官方控制点 1,532.7 m，差 11.7 m；页面的 1532.7 是控制点口径，不是 DEM 实测。高程数字分开展示。
- **DEM 是 30 m 级公共数据**（重采样到 512²、格距 ≈46 m），只能表达山体大形；不是测绘级，也不是台阶级。
- **中心线长度是 OSM 走线量测**，不是官方测绘：整线含经石峪支线 10.41 km（比 9.5 km 官方口径 +9.6%）；去支线主线 9.45 km（−0.5%）。前 ~1.9 km 岱庙/岱宗坊城市段用 OSM 道路中心线；站点是投影到中心线的 snapped 点；十八盘分界为 OSM anchor 推定（medium confidence）。页面按 `lengthVariants` / `caveats` 明示，不改数凑 9.5。
- **1:1 只承诺比例与坐标真实**，不承诺测绘级精度；`terrain-corners` 双线性网格与逐点 UTM 最大差 8.15 m（已选 UTM 放标记、corner 网格放地形，页面未宣称亚米级）。
- **尺寸口径**：岱庙 `dimensionsM.z=527.3 m` 是含遥参亭 + 前导段的模型总包络（城垣本体 405.7 m × 236.7 m）；十八盘 800 × 455.8 × 1,000 m 的 bbox 包含崖壁/背景地形（非纯台阶）。都在 layout.notes / 数据卡中说明，不裁数。
- **不是 v2.0**：没有 25 景、LOD 流式、TourEngine、碰撞、室内/portal 进入、索道动画；`#/v2` 只是 M1 样板预览。v1 未改动。
- 地形以 512² 全量网格（522,242 三角面）渲染，移动端未降采样；三个样板合计约 50 MB 的 GLB 只在选中对应标签时加载（切走即 dispose）。本轮只做 headless 截图与交互探测，未做真机 FPS/持久性能测量（PLAN 的 ≥45 fps 属于 v2.0 验收）；到机位可用 3.0–3.8 s 是无头 Chromium 本地观测，不是性能门槛结论。
- 比例尺只在 Orbit target 深度精确；overlay 已写「视点深度」。透视下屏上不同深度不能用同一比例。
- 移动端隐藏了世界 overlay 的统计/图例/提示（下方 statband 与说明仍在）；机位菜单在移动端是底部固定面板（不溢出不裁切）。这是 390px 可读性取舍。
- `layout.references` 的 `file` 按「public 根相对路径」处理（`media/...`、`v2/...`）；若给 `public/...` 前缀会被剥掉。真实 layout 的 `cameras` 若为空，检视台会用 bbox 自动 fallback 机位。
- 参考对照只展示 layout 声明的参考图及其 caption；没有做 pixel-diff 或相似度评分（不伪造对比结论）。
- 岱庙 `GLB 载入实测` 281,748 三角面与 layout.stats 281,754 差 6（GLTFLoader 多 primitive 拆 mesh 计数）；两者都显示，不掩盖。

## 7. 验收对照（task-12）

- [x] `#/v2` 路由 + App 挂载 + 导航入口；深链 `?pilot=`；v1 入口多处以按钮/链接呈现。
- [x] 真实 1:1 地形（DEM 米制、无垂直夸张、UTM/terrain-corners 对齐）、26 站标记、连续中心线、Orbit/zoom、动态比例尺、北针、统计 overlay 与 statband。
- [x] 三件真实样板 tabs/cards；GLB + layout 读取；`layout.cameras` 全部可达（picker + 上一/下一 + tween）；OrbitControls；dimensionsM/stats/三角面；references 对照（8/3/6）；文案与路线摘要（附 seed 回退）；M1 闸门与 v1 链接。
- [x] 缺文件 friendly「样板生成中」（落盘前实测，并有截图）；不存在白屏/异常。
- [x] `sync-public.mjs` 复制 `data/v2 → public/v2/data`、`data/terrain → public/v2/terrain`；`npm run typecheck`、`npm run build`、生产 preview 通过；`validate-v2` 69 checks / 0 failures。
- [x] 1440×900 与 390×844 截图、无横向溢出、console 0 error/warning（真实样板 + 生产 preview）。
- [ ] 用户视觉验收（M1 闸门）— 页面与数据已就绪，待用户/lead 按 `docs/v2/M1_GATE.md` 确认，不属本页可判定项。
