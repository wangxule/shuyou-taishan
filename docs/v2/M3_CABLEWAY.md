# M3_CABLEWAY — 中天门索道下山 3D 舞台

> task-31 · owner: cableway-ui · 2026-12-18
> 写作用域：`src/v2/CablewayStage.tsx`、`src/styles/cableway.css`、`docs/v2/M3_CABLEWAY.md`、`docs/v2/screenshots/m3-cableway-*`。未改 App / hash / 路由 / tour 页面 / 数据文件；未 git commit。

## 1. 交付物

| 文件 | 说明 |
| --- | --- |
| [`src/v2/CablewayStage.tsx`](../../src/v2/CablewayStage.tsx)（1449 行） | Three.js 场景 + 数据模型 + 字幕/剖面/进度 UI，导出 `{ CablewayStage, CablewayStageProps }`；自己 import 样式。 |
| [`src/styles/cableway.css`](../../src/styles/cableway.css)（544 行） | 舞台、叠层、剖面、滑杆、replay、loading、1440 / 390 响应式；只在 `.cableway-stage` 作用域内。 |
| [`docs/v2/M3_CABLEWAY.md`](M3_CABLEWAY.md) | 本文件：契约、数据来源、实测 vs 示意、验证证据、局限。 |
| [`docs/v2/screenshots/m3-cableway-*.png`](screenshots/) | 8 张 1440（1312×720 元素截图）+ 3 张 390（DPR2）= 11 张验收图。 |

### 与 #/tour 的接入（tour-ui 已完成）

`src/v2/tour/TourPlayer.tsx` 已按下列方式接入（不是我方文件，此处仅记录事实）：

```tsx
import { CablewayStage } from '../CablewayStage'

{phase === 'cableway' && (
  <div className="tour-player__cable">
    <CablewayStage
      key={cableNonce}
      active={playing}
      initialProgress={cablewayInitialProgress}   // (now - beat.t0) / (beat.t1 - beat.t0)
      onProgress={(p) => setNow(beat.t0 + p * (beat.t1 - beat.t0))}
      onComplete={() => setNow(beat.t1)}
    />
  </div>
)}
```

- `data/v2/tours/hongmen.json` 的 cableway beat：`t0=818, t1=854, durationSec=36`；本组件 `DURATION_MS = 36000`，`onProgress` 的 p 与 tour 时间按 36 s 等长 1:1 映射。TourPlayer 在 cableway beat 内不再推进主时钟，由本组件持有动画时钟（TourPage 方法卡也写明「索道动画固定 36 秒」）。
- 进入 cableway：`initialProgress = beatFraction` 在被挂载时读取一次；从别处 seek 进来会重新挂载组件。在 cableway 内拖时间轴时 `TourPlayer` 会给 `cableNonce++` 重挂载，让 `initialProgress` 生效。
- `active={playing}`：tour 暂停 → 组件冻结当前 p；继续播放 → 从 p 继续。`onComplete` 只设 `now=beat.t1`，随后 phase 进入 outro 并卸载舞台。
- 容器：tour-ui 在 `.tour-player--cableway` 把 stage 改为全宽、`height:auto; overflow:visible`；组件自身 width:100%、height `clamp(560px, 50vw, 760px)`，**不要**再套固定高度或 `overflow:hidden` 的 wrapper。
- 深链：`#/tour?t=820`（或 `#/tour?t=818`）直接落进索道段。

## 2. 组件契约

```ts
export interface CablewayStageProps {
  /** true = 播放；false = 冻结在当前进度，恢复 true 继续。 */
  active: boolean
  /** 约 10 Hz + 起点 0 + 终点 1，数值 0..1 单调递增。 */
  onProgress?: (p: number) => void
  /** 到 p=1 时触发一次（自然播完 / 拖到末尾 / 重播再播完）；unmount、暂停、重播不触发。 */
  onComplete?: () => void
  /** 可选 0..1 初始进度；仅 mount 时读取（tour seek 用）。默认 0。 */
  initialProgress?: number
}
export function CablewayStage(props: CablewayStageProps): React.ReactElement
```

| 行为 | 契约 |
| --- | --- |
| 自动播放 | mount 且 `active=true` 时从 `initialProgress` 起按 36 s 播到 1；`active=false` 时停在当前帧（仍渲染），变 true 继续。 |
| 状态 | `data-cableway-status` = `loading` / `running` / `paused` / `complete` / `error`；`data-cableway-progress` = 三位小数 p。 |
| 重播 | 组件内 `button[data-cableway-replay]`（「重播」）：p→0、`onProgress(0)`、清 completed，`active=true` 即重播；`active=false` 时归零并等 active 变 true。到 1 时 `onComplete` 会再触发一次。 |
| 拖拽 | 内部 `<input type=range min=0 max=1000>`（键盘、触摸、鼠标）；拖动期间暂停推进、松手继续（若 active）；拖到 1000 也会走 `onComplete`。 |
| 初始已完成 | `initialProgress >= 1` 时直接是 complete，不补发 `onComplete`。 |
| 生命周期 | 组件自建 WebGLRenderer/canvas；`ResizeObserver` 跟随容器；卸载 cancel RAF、abort 地形 fetch、dispose geometry/material/texture、移除 canvas。StrictMode 双挂载已验证。 |
| 外部依赖 | 无 localStorage / 无网络 API；高度图用 `asset('v2/terrain/heightmap.bin')`（随项目静态资源）；OSM/冠层数据静态 import 进 bundle。 |
| WebGL 不可用 | 捕获构造异常，显示 `cableway-nogl` 文字提示，字幕/剖面/进度/replay 仍工作；不崩溃。 |

e2e 钩子：`.cableway-stage`、`[data-cableway-status]`、`[data-cableway-progress]`、`[data-cableway-replay]`、`.cableway-range`、`.cableway-phase__copy`。

## 3. 数据与事实（可追溯）

| 事实 | 数值 | 来源 |
| --- | --- | --- |
| 名称 | 中天门索道（`cable-zhongtianmen`） | `data/v2/geo/cableways.json` |
| 官方全长 | **2078 m**（2019 官方页口径） | 同上 `officialLengthM` / `officialSource`（tssd.com.cn） |
| OSM 平面量测 | **2024 m**（两条 way 平均：2005.7 / 2042.2），差 −54 m / −2.6% | 同上 `lengthM`、`lines[].lengthM` |
| OSM ways | 39046180（lower→upper，oneway）+ 169049695（upper→lower，oneway），均 `aerialway=cable_car`、`oneway=yes` | `data/v2/geo/source/osm-aerialways.json`（2026-12-18 快照） |
| 上站 | 月觀峰索道站，**1428.2 m**，endpoint `[−2501.5, −6579.7]` | `cableways.json` `stations[role=upper]` |
| 下站 | 中天门索道站，**820.8 m**，endpoint `[−1607.8, −4841]` | 同上 `stations[role=lower]` |
| 高差 | 1428.2 − 820.8 = 607.4 → 文案 **607 m** | 由上面两个 endpointElevationM 计算 |
| 单程约 8–15 分钟 | 「全长 2078 m，单程约 8–15 分钟」 | `data/v2/routes.json` → `routes[id=cable-zhongtianmen].summary` / `highlights`（2019 官方页 15 分钟 + 8 分钟口径） |
| 运营时段 | 6:00–18:30（**2026-04-29 快照**，非实时） | `routes.json` `officialTimes` / `hours`；文案含「非实时，以景区当日公告为准」 |
| 上站站房 footprint | OSM relation **19918895**，31 个顶点的 outer 折线 | `osm-aerialways.json`（`members[].geometry`）→ 投影到 local x/z 写入 `UPPER_FOOTPRINT` |
| 下站站房 footprint | OSM way **169049674** 的 bounds `x −1620.5..−1573.0, z −4850.5..−4774.1`，按 6 m 切角矩形 | `osm-aerialways.json`（way.bounds，快照没有该 way 的节点几何；不编造细节） |
| 地形 | SRTM / AWS Terrain Tiles，512×512 uint16（约 46 m/px） | `data/terrain/heightmap.bin`、`data/v2/geo/terrain-corners.json` |
| 署名 | © OpenStreetMap contributors, ODbL 1.0；Terrain Tiles by Mapzen/Tilezen（见 `data/terrain/meta.json`） | 舞台脚注 + 本文件 |

本地核对（脚本一次性检查，未提交）：用 `terrain-corners.json` 的四角双线性 + 512 高度图采样，在 32 个 OSM 点上与 `cableways.json` 的 OSM y 比较：mean |Δ| = **2.0 m**，范围 −6.1..+2.4 m（OSM y 也是同一 DEM 的双线性采样；差值为取整/采样次序误差）。DEM 与 OSM 的 1:1 对齐可信。

## 4. 几何：哪些是实测，哪些是示意

### 4.1 实测（来自数据）

- **线位 x/z**：两条 OSM ways 直接用于几何。`trimStationLoop()` 以「上站 endpoint 为起点」定向，并裁掉两端 `60 m` 半径内的站内环线（OSM 在站内画了回环），得两条 20 点折线，裁后长度 **1955.1 m / 1955.0 m**。裁掉的只是站内回环；全程仍为上站→下站 1:1 线位。
- **站点位置**：上下站 endpoint / endpointElevationM 来自数据；上站 footprint 用 OSM relation 几何；下站 footprint 用 OSM way bounds 的切角矩形。
- **上下行分工**：按 OSM `oneway=yes` 的 way 方向：**169049695 作下行线**（上站→下站），**39046180 作上行线**。两条线在 `buildTrack` 里都统一成上站→下站的采样方向（上行吊厢沿反方向行进）；上行 cabin 的 yaw/朝向也取反。
- **地面高程**：沿 OSM 折线 y 插值（= 该点 DEM）；并用于地形网格/树/相机防穿地。

### 4.2 示意（OSM aerialway 不包含，按 `caveats` 明示）

| 项 | 做法 | 是否声称实测 |
| --- | --- | --- |
| 塔架数量/位置 | 6 座，t（占裁后长度）`0.026, 0.209, 0.343, 0.619, 0.686, 0.85`；每座跨接两条线（同一 t 的 down/up 点，间距 5–8 m） | 否，**示意**。布置由 DEM 剖面迭代选点：保证线缆离地不穿山。 |
| 塔高 / 净空 | 塔顶 = 塔位 DEM + **32 m**；站端线缆 = 站地面 + **18 m** | 否 |
| 缆索垂度 | 每跨抛物线垂度 = min(14 m, 跨距 × 2%)，塔位处 sag=0；全 prof 的最小净空按 OSM DEM 自检：下行 17.0 m / 上行 18.0 m | 否；数据 `elevationNote` 明确说 OSM y 不是缆高，需渲染器加净空/垂度 |
| 缆索几何 | 每线 281 个采样 → `CatmullRomCurve3` → `TubeGeometry(620, r=0.32 m)`，共 2 条 | 线位实测；r 与垂度为展示 |
| 站房体量 | 实测 footprint 上叠 4 层挤出：podium 3.6 m、灯带 3.2 m、hall 3.6 m、屋顶 0.72 m；hallScale 0.76（上）/0.72（下）；门框、顶棚、天窗、迎宾光板、文字 sprite 均为示意 | 否（只有 footprint 是 OSM） |
| 站名牌 | `月观峰索道站 / 海拔 1428 m · 上站`、`中天门索道站 / 海拔 821 m · 下站`；CanvasTexture sprite；高程/站名为数据值 | 是（名/高程来自数据） |
| 吊厢 | 4 个：`hero` 下山 p→0.996（驶入站口）、同伴下山 `0.12+0.82p`、上山 `0.94−0.84p` 与 `0.58−0.36p`；4.2×2.65×2.9 m 示意体量、奶油顶/朱红身/金饰条/暖窗 | 否，示意 |
| 地形网格 | 取自 DEM；x `−6000..1300`、z `−9600..−1200`；核心区 22.5×20 m；106×152=**16,112** 顶点 / **31,710** 三角；高程着色 + 坡度岩色 + 秋色斑块 | 数据来自 DEM；着色为展示 |
| 松林 | 最多 1500 个 `InstancedMesh` 五边锥松（8–17 m），种子 20261218；避开缆线 28 m、相机路径 26 m、站址 100 m；16% 秋色 | 否，示意植被 |
| 天空/光 | Canvas 1024×512 渐变 + 星点 + 地平线暖光；`FogExp2`；ACES tone mapping；Hemisphere + 暖主光 + 冷补光 | 否，氛围 |
| 相机 | 11 个关键帧（p↔位置/目标），见 §5；不是实测机位 | 否 |
| 地形加载失败时 | 退化：14 km 起伏 plane 代替 DEM/树；缆线/站房/字幕照常 | — |

### 4.3 里程读数口径

- 屏幕「OSM 平面量测 **2024 m**」与「已行 x / 2.02 km」用数据文件 `lengthM`（两条 OSM way 的平均，含站内环线，2024）。
- 几何采样用裁掉站内环线后的 1955 m 线位（动画更顺，避免站内打结）。两者差 69 m（3.4%），明确写在这里；不做测距承诺。

## 5. 动画 / 镜头 / 叠层

- **时长**：`DURATION_MS = 36000`（36 s），进度 p 线性 0→1（`onProgress` 约 10 Hz 节流；`data-cableway-progress` 同步）。
- **字幕 5 段（`PHASES`，切换点 p = 0 / .14 / .40 / .68 / .88）**：
  1. `月观峰 · 启程` — 从海拔 1428 米的月观峰上站出发——上站紧邻南天门，缆线由此一路向东南降向中天门。
  2. `掠过山脊` — 吊厢沿 OSM 实测线位缓缓下行，缆线下方是泰山南麓层叠的松林与山脊。
  3. `飞越深谷` — 塔架一座接一座退到身后；谷底在脚下展开，中天门的方向渐渐清晰。
  4. `回望南天门` — 回头望去，月观峰与南天门的方向已高高在上；前方，中天门的站房在松林尽头露出屋脊。
  5. `抵达中天门` — 吊厢驶入中天门索道站，海拔降到 821 米。乘索道可省去十八盘，红门御道也在此接驳。
- **必须的 caption**：`中天门索道 · 2078m · 单程约8–15分钟`（`CABLEWAY.name` + `officialLengthM`，精确串在 `.cableway-fact`）。
- **统计条**：官方全长 2078 m · OSM 平面量测 2024 m · 上下站高差 607 m · 演绎时长 36 秒。
- **脚注 caveat**（常显 `.cableway-caveat`）：线位与站址取自 OpenStreetMap aerialway 快照（© OpenStreetMap contributors, ODbL 1.0）；塔架位置、站房体量与缆索垂度为示意。OSM 平面量测 2024 m，官方 2078 m（−2.6%）。运营时段 6:00–18:30 为 2026-04-29 快照，非实时，请以景区当日公告为准。
- **高程剖面 SVG**（260×116 viewBox，右上卡片）：从下行线采样 84 段——金色 `索道纵剖`（含示意净空）+ 灰绿 `地面 DEM` 面积 + 6 个塔架三角 + 当前进度圆点/竖虚线；左侧 800/1100/1400 轴；右上「海拔约 N m」（按 1428.2→820.8 线性）；图例：缆线（净空示意）/地面 DEM/塔架示意。
- **滑杆**：全宽 range，已行里程/百分比/海拔读值居中；两端 月观峰 1428 m 与 中天门 821 m；CSS 用 `--cw-progress` 填色。
- **镜头关键帧**（`CAMERA_KEYS`，`back` 负值=镜头在吊厢前方，`side` 正=行进方向右侧/西南谷侧）：

| p | 视角 |
| --- | --- |
| 0.00 | 上站侧后上方广角（看月观峰站房 + 缆线沿山脊而下） |
| 0.08–0.20 | 跟拍入轨；镜头移到吊厢后上方 |
| 0.36 | 贴近跟拍（吊厢居中前景，塔架/缆线指向远方） |
| 0.52 | 谷侧侧面跟拍：两条线 + 两吊厢 + 对向吊厢 |
| 0.68 | 近塔侧拍（32 m 塔架、横担、轮组、吊厢） |
| 0.82 | 前视回望：镜头在吊厢前方看回月观峰方向（「回望南天门」） |
| 0.86–0.94 | 环绕到侧后，转向前方下站 |
| 0.97–1.00 | 到站侧前：中天门索道站、门框、站牌；hero 吊厢停在站口前 0.996 |

- 相机每帧 `max(y, DEM(x,z) + 12 m)` 防埋地；树场避开 120 个相机采样点 26 m。FOV 42°，near 2，far 26000；朝向不变。
- **竖屏适配**：`camera.aspect < 0.9` 时（如 390 舞台 342×690 → aspect 0.496）镜头所有偏移乘以 `fit = min(3, 1.35 / aspect)`（≈2.72），即把相机拉远，使 16:9 构图基本完整保留在窄屏；树场避让也按 fit 1 / 3 两套路径生成。实测 390 无横向溢出（见 §6）。
- 动态：吊厢摆动 `sway.rotation`（±0.03 rad）、塔顶航标呼吸（opacity 0.5±0.45）、缆线金属高光；p 决定所有动画，暂停时画面冻结。

## 6. 验证证据

### 6.1 命令

| 命令 | 结果 |
| --- | --- |
| `npx tsc --noEmit` | **exit 0**（含最终改完 36 s、OSM 方向交换、数据驱动文案之后） |
| `npm run build` | **成功**：`vite v8.4.4 … 2286 modules transformed … ✓ built in 1.06s`；dist `index-DpAYMveR.js 1,346.79 kB` / `index-C5TZnka1.css 180.11 kB` |
| Playwright（Chromium headless，`--enable-webgl --ignore-gpu-blocklist`）跑 `.tmp/cw-behavior.mjs` | 见 6.2 |
| Playwright `#/tour?t=820` 集成（1440） | stage 出现；status=running，5 s 后 progress=0.192；stage rect x=64.36,y=86.55,**1311.27×720**；pageerror / console error / HTTP≥400 = **[]** |
| Playwright 390×844 DPR2 | stage **342×690**，`scrollW 340`（内宽 342），`docW 390`，**越界元素 0**；三张 390 图无文字溢出 |
| 文案扫描（`.cableway-stage` innerText） | `/v2|M1|M3|v1|preview/gi` → **null**；含 `中天门索道 · 2078m · 单程约8–15分钟`、`OpenStreetMap`、`示意`、`非实时` |

> 说明：独立 `.tmp` 预览页缺 favicon，会出现一条 `Failed to load resource 404` 控制台噪声；`#/tour` 正式页面（有 favicon）的集成测试 0 error / 0 404。

### 6.2 行为测试（Playwright，1440，自动播放）

| 步骤 | 观测 |
| --- | --- |
| 自动播放 2 s（36 s 制） | p=0.055，status=running |
| 暂停（active=false） | p=0.058 → 1 s 后 0.058，**Δ=0.0000**，status=paused |
| 恢复（active=true） | 1.2 s 后 p=0.092（Δ=0.034） |
| range 拖到 500 | p=0.505，status=running |
| 点击「重播」 | 150 ms 后 p=0.003，status=running |
| 从 p=0.985 起播到结束 | `__completeCount=1`，p=1.000，status=complete；再等 1.2 s count 仍 **1** |
| 结束后再点「重播」 | p=0.005，status=running（可再次完整播放） |

### 6.3 截图（`docs/v2/screenshots/`）

| 文件 | 内容 |
| --- | --- |
| [`m3-cableway-1440-opening.png`](screenshots/m3-cableway-1440-opening.png) | p=0 月观峰站房、门框、hero 吊厢、缆线沿脊而下 |
| [`m3-cableway-1440-chase.png`](screenshots/m3-cableway-1440-chase.png) | p=.36 跟拍吊厢与前方塔/缆 |
| [`m3-cableway-1440-valley.png`](screenshots/m3-cableway-1440-valley.png) | p=.52 谷侧两线两厢 + 松林 |
| [`m3-cableway-1440-tower.png`](screenshots/m3-cableway-1440-tower.png) | p=.68 塔架近景/吊厢交会 |
| [`m3-cableway-1440-lookback.png`](screenshots/m3-cableway-1440-lookback.png) | p=.82 回望视角 |
| [`m3-cableway-1440-approach.png`](screenshots/m3-cableway-1440-approach.png) | p=.94 中天门下站与山脊 |
| [`m3-cableway-1440-arrival.png`](screenshots/m3-cableway-1440-arrival.png) | p=.97 到站门框与 hero 吊厢 |
| [`m3-cableway-1440-complete.png`](screenshots/m3-cableway-1440-complete.png) | p=1 完成帧（p 100%，动画 completed；仍可重播） |
| [`m3-cableway-390-opening.png`](screenshots/m3-cableway-390-opening.png) | 390 开篇 |
| [`m3-cableway-390-valley.png`](screenshots/m3-cableway-390-valley.png) | 390 谷侧 |
| [`m3-cableway-390-complete.png`](screenshots/m3-cableway-390-complete.png) | 390 抵达 |

1440 图为 1312×720 元素截图（1440×900 viewport，应用页边距）；390 图为 342×690 CSS、DPR2 的 684×1380 像素。

## 7. 局限 / 不声称的内容

- **不是实时运营信息**：6:00–18:30 是 2026-04-29 官方快照；8–15 分钟来自 routes 的公开口径；天气/检修/排队会变——脚注已写「非实时，以景区当日公告为准」。
- **不是测绘/工程模型**：塔架数量、塔位、塔高、缆索净空与垂度、站房体量、站内设备、吊厢尺寸/数量、植被、天空光效、机位全部是演示示意；只有 OSM 线位、站址 footprint、站名/高程与长度是数据事实。
- 上站 footprint 用了 OSM relation 的 31 点 outer；下站只用了 OSM way bounds 的切角矩形（快照没有几何，未编造）。
- 地形为 30 m SRTM 派生的 46 m 栅格，峰顶偏低、细节平滑；不是场地级 DEM。
- OSM `oneway=yes` 给出的上下行分工是依据，但没有官方运行方向图核对；两条平行线同高同址，视觉差别很小。
- 里程读数用数据 `lengthM`（2024 m）；相机/剖面几何用裁环后的 1955 m 线位；两者口径已在 §4.3 说明。
- 动画时长 36 s 是演示压缩，不是真实 8–15 分钟；不模拟排队/加减速物理（线性进度 + 镜头 ease 关键帧）。
- 未处理 `prefers-reduced-motion` 的降级播放（只关掉字幕淡入与 loading 动画）；场景仍会自动播放。

## 8. 复跑

- 开发：`npm run dev` → `#/tour?t=818`（索道段入口）或 `#/tour?t=820`；当前 4175 端口的临时 `.tmp/cableway-preview.html` 仅用于隔离调镜头（`.tmp` 已在 `.gitignore`，不入库）。
- 数据一致性：`npm run validate:v2`（未被我改动的数据）；`npm run typecheck`；`npm run build`。
- 复核：`npx tsc --noEmit`、`npm run build`，打开 `#/tour` 走到 26 站末尾或直接 `#/tour?t=818`；观察 36 s 自动播完→outro；重播按钮；范围滑杆；暂停/恢复。
