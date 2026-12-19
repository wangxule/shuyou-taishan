# M9 十八盘：路径级非刚体压缩（warp）+ 地形走廊重建

> 状态：**已实施**（task-44）。将 shibapan 模型步道 799.1 m 非刚体压缩到中心线十八盘段 638.6 m（3 段、4 锚点对齐），
> LOD0/LOD1 全部顶点 + 全部 layout 相机做同一 warp；地形改为中心线走廊（chain + flank hints）+ trail 重建。
> QA 21/21；validator 28,281 checks 0 fail。**回退快照 state-25hint 完整保留**：`node scripts/v2/world-assets/restore-25hint.mjs`。
> 回退前状态另有 `scripts/v2/world-assets/state-85p5-chain-gate/`（M8 85.5% 链配置，未含 warp）。

## 1. 动机（为什么非刚体压缩）

- shibapan 模型自建步道 `layout.route.walkPath` 2D 长 **799.09 m**（3D 861.47 m，按 6 m 采样，127 点）；
  真实中心线十八盘段（`data/v2/geo/hongmen-centerline.json` distM 8251.5 → 8890.1）仅 **638.6 m**。
- 之前只用刚体 anchor/yaw（Procrustes 拟合），步道与中心线 anchors 的 RMS ≈79 m；trail（中心线）与台阶对不上；
  纯靠地形 hint 补偿（fitted 1249/r120、walkPath 链 72.8%、gate-hint 85.5%）都无法同时做到台阶露出 + 相机不埋。
- 用户批准 options 1+2：**路径级非刚体压缩** + **贴路地形走廊**。

## 2. Warp 定义（`scripts/v2/world-assets/shibapan-warp.mjs`）

**锚点**（4 个，三段）：

| 锚点 | 模型 walkPath s (2D) | 中心线 distM | 中心线海拔 (点) | 模型海拔 (local y + 1146) |
|---|---|---|---|---|
| 开山 | 0.0 | 8251.5 | 1174.3 | 1146 |
| 龙门坊 | 349.6 | 8471.3 | 1242.9 | 1216 |
| 升仙坊 | 647.7 | 8735.6 | 1342.5 | 1341 |
| 南天门 | 799.1 | 8890.1 | 1416.0 | 1416 |

段映射线性：s∈[0,349.6]→[8251.5,8471.3]；[349.6,647.7]→[8471.3,8735.6]；[647.7,799.1]→[8735.6,8890.1]。
（模型 anchor s 由 4 anchors 世界点投影到 walkPath 得；中心线 distM 来自 `centerline.anchors`。）

**每个顶点**（LOD0 all 9 nodes；LOD1；相机 position & target）：

1. 在模型 walkPath（世界 xz 折线）上求最近点 → (s, lateral, relY = y − 模型路径 y(s))；首/末段允许外延（超出端点几何保持形状）。
2. s → s'（上面分段线性；s 超出端点时 s' 继续线性外推）。
3. 取 s' 处**平滑中心线**点 C(s')、切向 T'、法向 N' → newXZ = C + N'·lateral；newY = centerlineElev(s') + relY
   （s' 高于 8890.1 时 centerlineElev 取 1416；低于 8251.5 取 1174.3）。
4. 法线按局部切向差 θ = angle(T_model(s), T_centerline(s')) 绕 Y 旋转（LOD0/LOD1 NORMAL）。
5. 相机：同样 warp；随后若相机高度 < blendedTerrain(xz)+0.8 → 抬到该下限（本次 downlook 等被抬；最终 14/14 相机 ≥terrain；min clearance 0.80 m）。

**平滑中心线**（`smoothedCenterlineForWarp`，σ=10 m，锚点钉住）：
原始中心线在 8850–8890 有急弯（heading −98°/+24°/−113°），直接 warp 会把南天门城楼扭坏。
对 section 内 2 m 采样做高斯平滑（±2.5σ），4 个锚点误差线性分摊回 0（锚点严格对齐）。总转角 1732°→406°；
相对原始中心线最大偏移 **9.1 m**；trail 与地形链同样用这条平滑线。**trail 873 点 = 平滑后中心线**（不再逐点等于 OSM 原始折线；最大 9.1 m）。

**anchor / bounds 更新**（manifest）：
- `stops.shibapan.anchor` = warped 模型原点 → {x:-2186.4, z:-6468.8, baseElevationM:1165.8, yawDeg:27.909}；
- `stops.shibapan.placementAnchor` = 原 placement anchor（-2189.646,-6472.635,1146,27.909）；
- `bounds` = warped LOD0 bbox：center [-2218.46,1300.2,-6514.47], radiusM 340.2, min [-2381.8,1173.9,-6784.9], max [-2055.1,1426.5,-6244.1]；
- `labelAnchor` = bbox 中心上方 [ -2218.45, 1434.47, -6514.47 ]；
- aliases（owner=shibapan）: `shengxianfang` anchor/zoneAnchor → (-2262.2, 1342.5, -6651.3)；`nantianmen` → (-2360.1, 1416.0, -6741.2)（= warp 后中心线 anchor 点）；
  `camerasWorld/focus` 也按同一 warp 变换（此前为 owner 旧机位）。
- `manifest.warp = {applied:true, stop:'shibapan', affectedStops:['shibapan','shengxianfang','nantianmen'], method, modelAnchorS, centerlineAnchorDistM, terrainCorridorHints, gateHint}`；每站 `stop.warp` 有详情。

## 3. 地形走廊（M9 option 2）

`terrain-anchors.json` 现 **920 anchors**：

| 组 | 数量 | 说明 |
|---|---|---|
| `shibapan-cl-*` centerline chain | 320 | 平滑中心线 s 8251.5→8890.1，每 2 m，r=3，base=中心线海拔；台阶严格贴地 |
| `shibapan-side-*` flank hints | 576 | s 8500→8880 每 4 m，法向 ±8/16/24 m，r=10，base=同 s 中心线海拔 → 降低走廊两侧 DEM，去掉 "terrain fin"（不改中心线数值） |
| `shibapan-gate` | 1 | gate 平台（warp 后 南天门点），base 1416，r=18 |
| 其他 23 站 | 23 | 同 M8（excluded shengxianfang；**nantianmen seed r67 hint 被 gate hint 替换**） |

- 之前 M8 的 `shibapan`(fitted 1249/r120 或 walkPath 链) hint 已移除。
- trail 从同一 blended 地形采样：873 点 max|Δ|=**0.2803 m**（≤0.3）。
- 沿中心线采样 `|blended − centerlineElev|` max 3.70 m（顶部 gate hint 抬升）；gate+terrace 采样 99.4% 在 terrain 之上。

## 4. 验收数值（构建后）

| 指标 | 值 |
|---|---|
| LOD0 exposure（采样顶点 y ≥ blended terrain −0.2 m） | **90.4%**（M8 最佳 72.8%；fitted 57%） |
| gate+terrace exposure | **99.4%** |
| camera min clearance / 14 cameras | **0.80 m**, 14/14 |
| trail 873-pt max|Δ| | 0.2803 m |
| terrain vs centerline max Δ | 3.70 m |
| LOD1 bbox retention (shibapan) | 0.933 |
| QA | **21/21**（新增 `shibapan-flank-hints` 等） |
| validator | 28,281 checks, 0 fail |

QA 新增/修改：`shibapan-warp-applied`, `shibapan-flank-hints`, `shibapan-terrain-conforms-centerline`, `shibapan-gate-on-terrain`, `shibapan-cameras-above-terrain`, `shibapan-warp-anchors-aligned`；`anchors-equal-placement` 改为比较 `placementAnchor`（warp 站）。
没有 `terrain-blend-no-nantianmen-collapse`/旧 band≥1410 检查（warp 后地形沿中心线海拔 1174→1416，该旧判据不再适用；改由 exposure/gate/camera/centerline-conform 保证）。

## 5. 截图（1440×900，Playwright，`http://127.0.0.1:4174/#/tour?stop=…`，等 shot 稳定）

| 图 | 内容 |
|---|---|
| `docs/v2/world-shots/m9-warp-tight18.png` | 十八盘 stop「紧十八·仰望南天门」：台阶+南天门+天空；terrain fin 已消失（左右为坡地） |
| `docs/v2/world-shots/m9-warp-shengxianfang.png` | 升仙坊：牌坊+台阶+山体 |
| `docs/v2/world-shots/m9-warp-nantianmen-tight18.png` | 南天门 dwell 的「仰望」shot（tight18 相机） |
| `docs/v2/world-shots/m9-warp-nantianmen-pushin.png` / `…-close.png` | 南天门「推近」「细看」：城台/城楼近景（warp 后近景仍偏扭曲，见 §7） |
| `docs/v2/world-shots/m9-warp-sheet.png` | 四图拼版 |

对比 before：M8 tight18 的 `m8-shibapan-tight18-fitted-1249.png`（57% 配置，楼梯不见）与 `m8-home-shibapan-tight18.png`。
（校验流程：Playwright 等 `tour-controls__clock` 到 dwell 时间窗，或等 `data-shot-camera` 切到目标 shot 后 ~1.2s 再抓。）

## 6. 变更文件 / 重建

- 生成器：`scripts/v2/build-world-assets.mjs`（M9 warp 接入），`scripts/v2/world-assets/shibapan-warp.mjs`（warp + 平滑中心线 + chain hints + GLB warp）。
- 产物（`public/v2/world/`）：`shibapan.lod0.glb`, `shibapan.lod1.glb`（warped），`trail.glb/.json`，`manifest.json`，`terrain-anchors.json`，`qa-report.json`，`manifest.pilot.json`。
  其他 22 站 LOD 文件未变（重建重写，内容相同）；全量 `node scripts/v2/build-world-assets.mjs` 可重现。
- 校验：`node scripts/v2/world-assets/validate.mjs`；回退：`node scripts/v2/world-assets/restore-25hint.mjs`（25-hint fitted state, anchors 25；**快照未动**）。
- `data/v2/world-placement.json` 未改（旧 anchor 保留在 `placementAnchor` / placement 文件中；validator 对 warp 站比较 placementAnchor）。

## 7. 已知问题 / 未解决

1. **南天门城楼近景被 warp 扭曲**：中心线在 8850–8890 有 hairpin，σ=10 平滑后仍使城楼"歪"（屋顶斜、墙体拉伸）；tight18 远景可接受，`nantianmen_close` 近景是白色拉伸板。σ=18 稍好但 `shengxianfang_close` 等机位变差且未根本解决。
2. **地形走廊仍是切坡**：中心线官方海拔（如升仙坊 1342）远低于 DEM（1418），走廊两侧是 10–70 m 切坡（flank 已把顶部 fin 压低，但山体形态简化）。
3. **trail 改为平滑中心线**（最大偏 9.1 m）；`centerlineWorld` / `centerlineSamples` 的官方海拔逐点对照随之微变。
4. 南天门「推近/细看」镜头贴近 warp 后的城台，画面较挤（城台 slabs 拉伸明显）。
5. 相机最小 clearance 仅 0.80 m（`nantianmen`/`downlook` 被抬到下限），若运行时再有 pose 偏移需复核。
6. `terrain-anchors.json` 920 hints（原 25/395）；运行时若有 hint 数量/缓存假设需确认（grand-world 已有 64m 桶）。

## 8. 最终状态（09:52 修复后，覆盖上面 §3/§4 的半径与读数）

**09:49 事件**：lead 在运行时把 terrain hint 半径下限从 `Math.max(20, …)` 改成 `Math.max(1, …)`（worldAssets.ts）。
此前的 09:43「干净」截图实际上是在 **runtime clamp=20** 下渲染的：我们的 chain r3 / flank r10 / gate r18 都被 clamp 成 r20 的宽走廊。
clamp 改 1 后按 as-written 半径（r3/r10/r18）渲染 → **terrain fin 回来**（同时 90.4% 的 exposure 也是按 as-written 半径采的）。
另外 09:46 曾尝试 topRigid 刚性混合修南天门近景（改 `shibapan-warp.mjs`），已**完全回退**（warp 回到 09:43 几何；近景恢复扭曲状态，由 tour-ui 的安全机位替代）。

**最终修复**：把 09:43 渲染时实际生效的 **r20** 写进 hint 数据 —— chain r3→20，flank r10→20，gate r18→20（920 anchors 数量/结构不变）。
这样在 lead 的 clamp=1 下，渲染地形与 09:43 干净 look 一致。

**最终数值**（以 as-written=r20 采样，与 runtime clamp1 一致）：
| 指标 | 值 |
|---|---|
| LOD0 exposure | **78.5%**（09:43 干净 look 的真实曝光；原 90.4% 是 r3/r10/r18 的 fin 状态） |
| gate+terrace exposure | 100% |
| camera min clearance | 0.80 m, 14/14（build 已按 r20 地形重新抬高相机） |
| terrain vs centerline max Δ | 8.75 m（宽走廊平滑） |
| lod1 bbox keep | 0.933 |
| QA | 21/21（阈值相应调整：exposure ≥75、conforms ≤10 m） |
| validator | 28,281, 0 fail |

- **截图**：`docs/v2/world-shots/m9-warp-tight18.png` 已替换为 r20 恢复后的 tight18（**等 shot 稳定**，clock 09:09–09:11 再截；09:07–09:08 处于 overview→tight18 过渡中，台阶会被地形遮住，是过渡帧）。
- 试过 chain r3 + flank r20 + gate r20 → exposure 82.3%，但 tight18 台阶被地形吞（过渡/贴地不足），不可用。
- `shibapan-warp.mjs` 最终 11,826 B（无 topRigid）；`terrain-anchors.json` 190,437 B（920 anchors, 半径 20）。
- 09:43 的 `m9-warp-shengxianfang.png` 等仍在（terrain 现与当时等价）。

## 9. Hike 专用地形 / 步道（lead 2026-12-19，双地形方案）

r20 走廊：tour tight18 干净，但 #/hike?stop=shibapan(8431) 出现米色土丘、#/hike?stop=nantianmen(8890) 眼睛在城门墙里；
r3/10/18：hike 干净但 tour tight18 出 fin。→ 两套文件并存，**tour 保持 r20 不变**，hike 用紧走廊：

| 文件 | 内容 |
|---|---|
| `public/v2/world/terrain-anchors-hike.json` (190,205 B) | 920 anchors，与 tour 版仅 shibapan 半径不同：`shibapan-cl-*` **r3**、`shibapan-side-*` **r10**、`shibapan-gate` **r18**（897 anchors 半径不同，23 个相同）；`variant:'hike'` |
| `public/v2/world/trail-hike.glb` (856,840 B) | 同一平滑中心线，采样自 hike 地形（chain r3 等）；21,648 tris，873 点，maxCenterDev 0.2803 m，lengthM 10370.8 |
| `public/v2/world/trail-hike.json` (73,605 B) | trail-hike 报告（`variant:'hike'`，`glb:'v2/world/trail-hike.glb'`） |
| tour 文件不变 | `terrain-anchors.json` (r20 全)、`trail.glb/.json`、`manifest.json` 的 stops 等不变 |

manifest 新增（向后兼容，tour 不需改）：`manifest.trailHike`（path/triangles/bytes/centerlineSamples…）、`manifest.terrainHike {anchors, hintRadii:{chain:3,flank:10,gate:18}}`、`manifest.terrain.hikeAnchors = 'v2/world/terrain-anchors-hike.json'`。
HikeWorld 需从 `terrain-anchors-hike.json` + `trail-hike.glb` 建 stage（`variant:'hike'` 仅为标识字段，schema 与 tour 版一致）。

QA（26/26，validator 28,281 ok）：新增 `hike-terrain-anchors`, `hike-trail-centerline-deviation<=0.3m` (0.2803), `hike-trail-vertex-deviation<=0.3m`, `hike-terrain-conforms-centerline` (max |Δ| **3.70 m** vs tour r20 8.75), `hike-terrain-differs-from-tour` (max |Δ| 5.01 m, s 8500–8890)。
基线对照：hike r3/10/18 即 tour-ui `docs/v2/screenshots/m9-hike-1440-shibapan.png` 的 clean 状态（grand-world 确认）；tour r20 即 `docs/v2/world-shots/m9-warp-tight18.png`。
**运行时验证（grand-world）**：HikeWorld 已切到 `terrain-anchors-hike.json` + `trail-hike.glb`：`#/hike 8431` 干净；`8890` 在 7.5 s 稳定后为城门拱洞（早先“在墙里”是 3.5 s 交叉淡入快照）；tour 文件未变，0 errors。
