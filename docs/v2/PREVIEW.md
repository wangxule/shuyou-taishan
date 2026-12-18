# 首页与首批精雕 — 实现与验证记录

> 当前状态（2026-12-18，第二轮改版后）：**主站首页 `#/` 直接就是 1:1 米制泰山世界 + 首批开放三景（岱庙 / 红门宫 / 十八盘）**。
> 不再有「版本预览」入口、版本对比文案或旧首页入口；旧预览地址 `#/v2`、`#/v2?pilot=…` 与旧首页地址 `#/home` 会自动重定向。
> 页面可见文案（正文 + aria-label / title / alt）中已无 `v2` / `v1` / `M1` / `PREVIEW` 字样；内部数据与源码目录仍沿用 `data/v2`、`src/v2` 等历史命名（文件路径，不上屏）。

## 1. 路由与导航

| 地址 | 结果 |
| --- | --- |
| `#/` | 新首页：hero → 1:1 世界 → 首批开放三景 → 红门御道摘要 → 数据口径 |
| `#/pilot/daimiao` · `#/pilot/hongmengong` · `#/pilot/shibapan` | 首页并选中对应精雕标签（标签点击后地址写为 `#/pilot/<id>`；`#/?pilot=<id>` 同样可用） |
| `#/v2` | `history.replaceState` → `#/` |
| `#/v2?pilot=daimiao` | `#/pilot/daimiao`；非法 pilot → `#/` |
| `#/home` | `#/`（旧首页不再默认，也不再被引用） |
| `#/route` / `#/route?stop=…` | 红门御道 26 站数字长卷（保留） |
| `#/atlas` / `#/atlas?stop=…` | 景点志 / 详情（保留） |
| `#/media` | 影像志（保留） |
| `#/making` | 模型档案（保留） |

- 主导航改为 5 项，无版本标签：**01 泰山世界 / 02 红门御道 / 03 景点志 / 04 影像志 / 05 模型档案**；品牌按钮回 `#/`；移动端菜单同一套链接，底部说明改为「1:1 米制泰山 · 首批开放岱庙 / 红门宫 / 十八盘」。
- 旧 `HomePage` 不再被 `App.tsx` 引入（旧首页代码留在仓库但不可路由）；`App` 的 `home` 路由渲染新首页。`SiteFooter` 的游览链接改为 泰山世界 / 红门御道 / 景点志 / 影像志，文案改为“一山一米…首批开放三处 1:1 精雕，更多胜迹陆续上线”。
- `skip-link` 改为脚本聚焦 `#main-content`（不再改 hash 造成路由跳转）。
- 路由解析：`parseHash` 产出 `redirectTo`，`App` 用 `navigate(target, { replace: true })` 替换 hash 并派发 `hashchange`；未匹配路径 → `#/`。
- 旧预览深链在首次进入时会先短暂显示「正在进入泰山…」，随后被替换为新地址。

## 2. 首页文案（去版本化）

- Hero eyebrow：`SHUYOU TAISHAN · ONE METRE, ONE MOUNTAIN`；h1「按米，重写泰山。」；lede：「数游泰山把整座山交给米制…岱庙、红门宫、十八盘三处 1:1 精雕…」。
- 主按钮：`检视 1:1 世界` / `看首批三景` / `读 26 站景点志`。
- 首批提示：`首批开放 · 岱庙 / 红门宫 / 十八盘三段 · 更多胜迹陆续上线`。
- 样板段落改为「02 · THE FIRST THREE IN 1:1 / 首批开放，三处 1:1 精雕」；原 M1 闸门卡改为「首批开放 · 三处精雕先开放，其余胜迹陆续上线」并只链接 景点志 / 影像志 / 红门御道长卷。
- 标签徽标 `M1` → `首批`；标签 eyebrow `首批开放 · 01 · 山麓 · 起点`；数据卡 eyebrow `DATA CARD · 尺度与数据`；释义 eyebrow `NOTES · 胜迹释义`。
- 数据区「仍在路上」改为：其余 22 处胜迹按批次上线；控制点校正未全域生效；模型未就位时显示「精雕生成中」；全山 7 线 / 3 索道目录已收录，后续逐步上线。
- 原「CONTINUE IN V1 / v2 是样板，v1 仍是完整的山」整段替换为「KEEP EXPLORING / 看完三处精雕，再读完整的泰山。」+ 景点志 / 影像志 / 模型档案。
- 模型方在 `layout.name` 里写的 `M1` / `样板` 由 UI 清洗（`displayLayoutName` → 如「岱庙 · 1:1 泰山古建筑群精雕」）；`layout.notes` 中 `…/v2/…` 文件路径替换为「模型档案」；只展示带 http(s) 链接的来源（避免本地种子来源的 v1 字样）。
- 首页最终可见文本与 `aria-label/title/alt/placeholder` 已用 Playwright 全量扫描：`/v2|M1|v1|PREVIEW|预览/` 命中 **0**（三个精雕标签均检查）。

## 3. 真实 1:1 世界（`#v2-world`，未变）

### 数据与映射

- DEM：`data/terrain/heightmap.bin`（512 × 512，uint16 LE，row 0 = 北，col 0 = 西，单位 m）。按 `data/terrain/meta.json` 的像素中心约定取 u/v：`u=(lon−lonMin)/(lonMax−lonMin)`、`v=(latMax−lat)/(latMax−latMin)`；顶点 `y = heights[i]`（米，**无任何垂直系数**）。
- 网格顶点 x/z 优先用 `data/v2/geo/terrain-corners.json` 的 `corners` 做双线性；缺文件时回退到与 `scripts/v2/build-world-seed.mjs` 相同的 WGS84 → UTM 50N 前向公式（`src/v2/geo.ts` 的 `utm50n`）。
- 26 站标记：从 `data/v2/landmarks.seed.json` 的 lat/lon 用同一 UTM 公式反算局部 x/z，`y` 用 DEM 双线性采样（高程文本仍显示 seed 的 `elevationM`）。
- 世界原点：岱庙中轴（36.194667°N, 117.124528°E；easting 511195.767, northing 4005547.405；海拔 154 m）；x=东、y=海拔、z=南（北为 −z）。
- 红门路线：`data/v2/geo/hongmen-centerline.json` → 873 点连续中心线（Line2 粗线，抬 26 m 只为避免与 DEM 表面 z-fight，不进入长度统计）；缺文件时回退到 26 站弦线并标注「站点弦线（中心线待接入）」。
- `terrain-corners.json` 的角点双线性网格 vs 站点 UTM 精确投影：在 26 站处最大差 **8.15 m**（经石峪，< 0.2 个 DEM 格）。标记因此用 UTM 保证与 seed local 对齐。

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
- 标记：26 站全部可点；3 个首批样板站用金色脉冲点、默认常显站名；其它站名按屏幕碰撞自动避让，可点「展开全部站名」；悬停/选中会强制显名。点击站点出信息卡；首批站显示「查看 1:1 精雕」，会选中对应标签并滚动到 `#v2-pilots`。
- 动态比例尺：按相机到 Orbit target 的距离、FOV 与画布 CSS 高度算 `m/px`，取 10 m–50 km 的整数档；标注「视点深度」，只在该深度成立。
- 北针、高程色带图例、100 m 等高线、右上角实时 overlay 与下方 statband（23.72 × 23.62 km / 玉皇顶 1,532.7 m / DEM 118–1,521 m / 垂直夸张 1.00×）。
- 移动端（≤760px）：隐藏 overlay 的统计/图例/提示（下方 statband 仍完整显示），比例尺移到底部左侧，北针右下；视口高度 470px（≤420px 时 430px）。

## 4. 首批开放三景

| 样板 | GLB | layout.stats（三角面 / 顶点 / 对象 / 材质） | dimensionsM（X × Y × Z） | 机位 | 参考图 | 载入实测（R2） |
| --- | --- | --- | --- | --- | --- | --- |
| 岱庙 daimiao | 31,171,452 B（29.7 MB） | 467,081 / 652,164 / 32 / 68 | 236.7 × 24.55 × 527.3 m | 17 | 8 | 5.49 s；467,081 tris · 252 网格 · 68 材质 · 网格 100 m |
| 红门宫 hongmengong | 22,721,980 B（21.7 MB） | 176,938 / 277,439 / 111 / 84 | 86 × 20.9 × 116 m | 6 | 3 | 3.36 s；176,938 tris · 291 网格 · 84 材质 · 网格 20 m |
| 十八盘 shibapan | 25,870,364 B（24.7 MB） | 324,673 / 568,839 / 17 / 48 | 800 × 455.8 × 1,000 m | 14 | 6 | 2.79 s；324,673 tris · 79 网格 · 48 材质 · 网格 200 m |

- 以上为第二轮返修（R2 / R2.1）最终落盘值（stats 与 21:06 核对一致；R2.1 只调整 daimiao 机位与 `orbit.minDistance`，未改 GLB/stats）；页面读 layout 实时显示。`载入实测` 为 dev server 观测（`goto` → 机位可用）；生产 preview 为 2.84 / 2.33 / 1.64 s。
- 三角面/尺寸/材质数来自 `layout.stats` 与 `layout.dimensionsM`；「GLB 载入实测」是 `PilotViewer` 遍历已加载 scene 的结果（三角面与 layout 基本一致；差异来自 GLTFLoader 把多 primitive 拆成 Mesh 后的计数方式）。两者都显示在数据卡里。
- 岱庙 `dimensionsM.z = 527.3 m` 含遥参亭 + 岱庙坊前导段；城垣本体 405.7 m × 236.7 m（layout.notes 已写明）。十八盘 `bbox` 含两侧崖壁/背景地形（800 × 1,000 m）；三段台阶与 core bbox 在 layout 的 `sections` / `stairBBox` 里。
- 默认机位：岱庙 `hero`「中轴全景 · 自南向北（遥参亭→厚载门）」(FOV 21.7°)；红门宫 `hero`「飞云阁·红门中轴（人视）」(FOV 56°)；十八盘 `overview`「十八盘全景 · 东南俯瞰」(FOV 56°)。

### 检视台（`PilotViewer`）

- 读取 `public/v2/layout/<id>.json`（PILOT_CONTRACT 形状）：`glb`、`cameras`、`defaultCamera`、`orbit`、`dimensionsM`、`bbox`、`stats`、`references`、`notes`、`originNote`、`sourceProject`。
- **机位选择器**：`layout.cameras` 的全部条目都在 selector 里（岱庙 17 / 红门宫 6 / 十八盘 14）——上一机位 / 下一机位按钮 + 当前机位按钮展开下拉列表（含序号、完整名称、FOV）。选中后 900 ms 动画到 position/target/fov；「重置视角」回默认；「自动旋转」切 autoRotate；用户开始拖动即进入自由视角。
- GLB：`GLTFLoader`，`1 unit = 1 m`；按真实包围盒建地面 + 参考网格（100 m / 20 m / 200 m）、平行光阴影（PCFShadowMap，2048 map）、半球光 + 轮廓光、RoomEnvironment 环境反射、ACES 色调映射、近远裁面随 bbox 调整。
- 数据卡：`dimensionsM`、`layout.stats`（三角面、顶点、对象、材质、bytes）、`units`、`originNote`、`notes[]`、可展开 bbox / sourceProject；另显示 **GLB 载入实测**（遍历 loaded scene 的三角面、网格数、材质数、参考网格步长）。
- 参考对照：`layout.references[]` → 大图 + 缩略图切换 + caption + 来源链接；图片走 `asset()`（本地 `/media/...`，sync-public 把 `media/` 复制到 `public/media/`）。
- 缺文件状态：layout 404 / SPA fallback HTML → `missing` → 「精雕生成中」+ 模型/机位文件名 + 「重新检查」；layout 到了但 GLB 未到 → 同一覆盖层，文案与数据卡仍可用。
- 载入中：进度条 + 百分比（拿到 Content-Length 时）。

### 室内「仙气」氛围（新增，仅室内机位）

当选中 `id === 'interior'`、id 含 `interior` / `deity`、或名字含「室内 / 殿内 / 神像」的机位时（岱庙「天贶殿室内 · 泰山神像/藻井/壁画」+ 新 R2 的「天贶殿神像近景」「天贶殿神像 3/4 近景」、红门宫「元君殿室内·碧霞元君（艺术复原）」；十八盘无室内机位），在 `PilotViewer` 的 three.js 场景中淡入一层克制的氛围，全部用程序生成贴图 + Additive 混合，无外部资源：

| 元素 | 实现 | 参数 |
| --- | --- | --- |
| 暖色背光 | 2 张 `Sprite`（`makeHaloTexture` 径向暖金渐变，`toneMapped:false`）置于神像/神龛锚点后方 | 9.6×8.4 m @0.34 + 4.8×4.8 m @0.20 |
| 柔和光柱 | 3 张 `Sprite`（`makeShaftTexture` 纵向渐隐 + 横向柔边），轻微倾斜 | 2.6×8.4 / 3.2×9.2 / 2.4×8.0 m，0.13–0.20 |
| 暖光 | `PointLight(0xffb066)`，在神像前上方 | base intensity 24，distance 26，decay 2，随氛围强度淡入 |
| 香烟 | 96 个 `Points`（`makeSmokeTexture` 柔烟团，`vertexColors`，Additive），从供桌/香炉附近升起、左右摆动、生命周期内淡入淡出 | size 0.42 m，opacity 0.6 |
| 微光尘粒 | 110 个 `Points`（`makeMoteTexture` 光点，`vertexColors`，Additive），在像前空间缓慢漂浮 | size 0.07 m，opacity 0.55；三轴正弦漂移 |

- 锚点取自室内机位的 `target`（天贶殿 [0,6.2,−84.5] / 元君殿 [−20,3.55,−8.8]）；氛围组默认 `visible=false`，`strength 0→1` 以 `dt*4.2` 指数淡入、淡出；`activeCamera` 变为非室内 / null 时自动淡出并停止动画循环（`needsRender`）。
- 室内机位激活时，顶部标签追加「室内氛围 · 暖光 / 香烟 / 微尘」。
- 验证：`#/pilot/daimiao` 选 07/17 室内机位 + 16/17 神像近景、`#/pilot/hongmengong` 选 06/6 室内机位均截图确认光晕 / 光柱 / 香烟 / 微尘可见；切回外景机位 / 拖动后氛围淡出（`home-1440-daimiao-exterior.png` 对照；拖动后 active camera 变自由视角、tag 消失），console = 0。

## 5. 数据流与改动文件

### `scripts/sync-public.mjs`（沿用）

```js
['data/v2', 'public/v2/data'],          // world / geo / routes / content / landmarks.seed
['data/terrain', 'public/v2/terrain'],  // heightmap.bin, meta.json …
```

- `predev` / `prebuild` 自动执行；`public/v2/models/**` 与 `public/v2/layout/**` 由建模 agent 直接写入，不在 sync 的删除/覆盖范围。
- 页面读取：`v2/data/world.json`、`landmarks.seed.json`、`routes.json`、`content/pilot-landmarks.json`、`geo/hongmen-centerline.json`、`geo/terrain-corners.json`、`v2/terrain/heightmap.bin`、`meta.json`、`v2/layout/<id>.json`、`v2/models/pilots/<id>.glb`、`media/...`。

### 本轮改动文件

| 文件 | 作用 |
| --- | --- |
| `src/lib/hash.ts` | 新路由模型 `home|route|atlas|media|making`；`/pilot/<id>`；`/v2`、`/v2?pilot=`、`/home`、未知路径 → 重定向；`navigate(..., {replace})` |
| `src/App.tsx` | `home` 渲染新首页（旧 `HomePage` 移除）；redirect 处理；`#main-content` focus |
| `src/components/SiteHeader.tsx` | 5 项无版本导航；brand → `/`；移动菜单文案；skip-link 不改 hash |
| `src/components/SiteFooter.tsx` | 文案/链接去版本化（泰山世界、首批开放三处精雕） |
| `src/pages/V2Page.tsx` | 首页全部文案、批次说明、链接、`/pilot/<id>` 写回、`displayLayoutName` 相关入口 |
| `src/v2/PilotViewer.tsx` | 室内氛围（贴图、Sprite/Points/PointLight、淡入淡出、标签）＋ 相机感知的 OrbitControls limits（37/37 机位不被 clamp）＋ tween 终点 snap ＋ `displayLayoutName`；文案去 M1 |
| `src/v2/PilotPanel.tsx` / `PilotPending.tsx` / `TerrainWorld.tsx` / `useV2Data.ts` | 文案去 M1/样板；notes 路径清洗；来源过滤；布局名清洗；错误文案 |
| `src/pages/MakingPage.tsx` | 模型档案 CTA：`#/` 与「回泰山世界」 |
| `index.html` | title = 数游泰山 · 1:1 米制泰山世界；description 改为产品描述 |
| `README.md` | 去掉预览/版本提示，按当前产品重写；新路由表与截图 |
| `docs/v2/PREVIEW.md` | 本文件 |
| `docs/v2/screenshots/home-*.png` | 第二轮截图（真实 R2 模型） |

## 6. 验证记录

### 命令

```text
npx tsc --noEmit          → exit 0
npm run build             → ✓ 2275 modules, built in 964 ms；dist/assets/index-*.js 1,121.62 kB、CSS 110.26 kB
node scripts/v2/validate-v2.mjs → v2 checks: 71, failures: 0（daimiao 459,605 tris / 31,171,452 B；hongmengong 176,936 / 22,721,980；shibapan 320,673 / 25,870,364）
node scripts/v2/validate-geo.mjs → PASS 68 / FAIL 0
```

### 路由 / 文案 / 交互（Playwright，chromium-1255 headless，1440×900）

- `#/`：h1「按米，重写泰山。」；主导航 5 项正确；标题 = `数游泰山 · 1:1 米制泰山世界`。
- `#/v2` → `#/`；`#/v2?pilot=shibapan` → `#/pilot/shibapan` 且选中 03 十八盘、机位 01/14；`#/pilot/hongmengong` 直接打开 02 红门宫；`#/home` → `#/`（R2 模型下复测）。
- `#/atlas`、`#/media`、`#/making`、`#/route` 仍可进入，导航高亮对应项；无版本字样。
- 三个精雕标签的正文 + aria-label / title / alt / placeholder 扫描：`/v2|M1|v1|PREVIEW|预览/` → **0**。
- 室内氛围：`#/pilot/daimiao` 07/17、16/17；`#/pilot/hongmengong` 06/6 截图；外景→室内→外景切换后氛围正常淡出；拖动后自由视角 tag 消失。
- 1440 / 390 无横向溢出（1440/1440、390/390）；首页 + 三个精雕切换 + 室内机位 console error / warning / requestfailed = 0（媒体页的视频中止是既有行为）。
- 手机 390：菜单 5 项；机位菜单为底部面板（366 宽）；无版本字样。
- 生产 preview（`vite preview :4181`）同套脚本复测：daimiao / hongmengong / shibapan 到机位可操作 2839 / 2327 / 1642 ms（本地 headless）；17 / 6 / 14 机位；室内 tag 生效；重定向同上；banned 0；console 0；`scrollWidth` 1440 = `clientWidth`。
- **机位落点校验（R2.1 修复后）**：临时暴露 camera 读数，逐个选中 37 个 layout 机位并等 tween 结束，比对实际 `camera.position` / `target` / `fov` 与 layout：**37/37 完全一致，最大误差 0.000**（daimiao 17 / hongmengong 6 / shibapan 14）；console 0。
- **相机被 clamp 的根因与修复**：R2 初版 viewer 固定 `maxPolarAngle=0.495π`（89.1°）并直接用 `layout.orbit.minDistance`。凡相机低于 target 或比 minDistance 近的机位会被 OrbitControls 推远/抬高（岱庙 9 个、红门宫 hero/detail/interior 3 个、十八盘 10 个），web 视角因此 ≠ EEVEE（初看像‘被梁架遮挡’）。修复：① viewer 按全部 layout 机位计算 limits：`minDistance = min(layout.minDistance, 最小机位半径×0.95)`、`maxDistance = max(layout.maxDistance, 最大机位半径×1.05)`、`maxPolarAngle = max(0.495π, 最大机位极角+0.03)`（实测 daimiao 2–900 / 90.5°，hongmengong 6.97–180 / 102.7°，shibapan 6.93–900 / 125.5°），tween 结束时直接 snap 到目标机位；② 建模方把 daimiao `orbit.minDistance` 15→2 并调整 9 个违规机位（17/17 polar<89.1°、r≥2）。
- **R2.1 复测**：`tiankuang_deity` 16/17 近景与 `tiankuang_deity_3q` 不再被格扇遮挡，构图与模型方 EEVEE `16_tiankuang_deity_close.png` 一致（`home-1440-daimiao-deity.png` 已重拍）；hongmen hero / detail / interior、shibapan slow18 / tight18 / nantianmen 等“仰望”机位恢复真实低角度（`home-1440-hongmengong-interior.png`、`home-1440-shibapan-tight18.png` 等已重拍）；全部截图与 console 复测通过。
- dev server 观测的到机位可用时间：5.49 / 3.36 / 2.79 s（含 dev 转译开销；上表为 dev 观测）。

### 截图（`docs/v2/screenshots/`）

- 1440：`home-1440-hero.png`、`home-1440-world.png`、`home-1440-pilot-daimiao.png`、`home-1440-daimiao-cameras.png`、`home-1440-daimiao-interior.png`、`home-1440-daimiao-deity.png`、`home-1440-daimiao-exterior.png`、`home-1440-references-daimiao.png`、`home-1440-pilot-hongmengong.png`、`home-1440-hongmengong-interior.png`、`home-1440-pilot-shibapan.png`、`home-1440-shibapan-tight18.png`、`home-1440-route.png`、`home-1440-data.png`。
- 390：`home-390-hero.png`、`home-390-world.png`、`home-390-pilot-daimiao.png`、`home-390-pilot-daimiao-cameras.png`、`home-390-daimiao-interior.png`、`home-390-route.png`。
- 上轮（M1）验收证据仍保留在 `docs/v2/screenshots/v2-*`、`m1-*`，未删除。

## 7. 已知限制（不粉饰）

- **首批只开放三处精雕**：其余 22 处胜迹的 1:1 精雕尚未上线；位置与 26 站档案（景点志 / 影像志 / 红门御道长卷）仍可查看。不把首批说成 25 景已完成。
- 视觉质量是否达标由用户验收决定，本页只验证数据、机位、参考对照、氛围与稳定性。
- **控制点校正未作用于地形**：DEM 最高 1,521 m，玉皇顶官方控制点 1,532.7 m，差 11.7 m；1532.7 是控制点口径，不是 DEM 实测。
- **DEM 是 30 m 级公共数据**（重采样到 512²、格距 ≈46 m），只能表达山体大形；不是测绘级，也不是台阶级。
- **中心线长度是 OSM 走线量测**：整线含经石峪支线 10.41 km（比官方 9.5 km 多 9.6%）；去支线主线 9.45 km（−0.5%）。前 ~1.9 km 城市段用 OSM 道路中心线；站点为 snapped 点；十八盘分界为 OSM anchor 推定（medium confidence）。页面按 `lengthVariants` 明示，不改数凑 9.5。
- **1:1 只承诺比例与坐标真实**：角点双线性网格与逐点 UTM 最大差 8.15 m；不是测绘产品。
- **尺寸口径**：岱庙 `dimensionsM.z=527.3 m` 是含遥参亭 + 前导段的模型总包络（城垣本体 405.7 m × 236.7 m）；十八盘 800 × 455.8 × 1,000 m 的 bbox 含崖壁/背景地形。
- 地形以 512² 全量网格（522,242 三角面）渲染，移动端未降采样；三处精雕共约几十 MB GLB，只在选中对应标签时加载（切走即 dispose）。本轮只做 headless 截图与交互探测，未做真机 FPS 测量。
- 室内氛围是 viewer 侧的灯光/粒子补充（不改变 GLB），只对室内机位生效；用户一拖动会退出机位 → 氛围淡出。
- OrbitControls 的 limits 由 viewer 按全部 layout 机位自适应放宽（见 §6），所以用户可以低角度绕到 target 下方（十八盘仰望段落需要）；`maxPolarAngle` 在三个页面分别约 90.5° / 102.7° / 125.5°，不是固定的 89.1°。
- 比例尺只在 Orbit target 深度精确（已写「视点深度」）。
- 参考对照只展示 layout 声明的参考图与 caption；没有做 pixel-diff 或相似度评分。
- 少量模型 `layout.notes` 中仍保留 `research/v2` 等文件路径（已替换为「模型档案」）；内部路径/类名不在可见文案中。

## 8. 验收对照（task-17）

- [x] 新 1:1 首页直接作为 `#/`；旧首页不再默认/不再被引用；导航无「v2 预览」。
- [x] `#/v2`、`#/v2?pilot=`、`#/home` 重定向到新路由；`#/pilot/<id>` 深链会选中对应精雕。
- [x] 所有可见 v2 / M1 PREVIEW / v1 文案与链接清除（正文 + 属性扫描 0 命中）；保留 景点志 / 影像志 / 模型档案 / 红门御道 内容页。
- [x] 首批开放措辞诚实；无 25 景完成暗示。
- [x] 室内暖光 / 光柱 / 香烟 / 微尘氛围（限室内机位；淡入淡出；截图）。
- [x] README、index.html、PREVIEW 更新；截图 1440 × 900 + 390 × 844；typecheck/build/production preview。
- [ ] 用户确认本轮 R2 精雕质量后再进入 25 景批量（不在本任务判定范围）。
