# W16 — 主线十八盘切回 man18 阶梯视觉 + W10 阶梯样式规范


> **W23（task-141，2026-12-21）更新**：W16 的 17 个 man18arc chunk 已被 W23 40-chunk `w23stair_*` 统一 man18-arc 取代（旧文件留盘、world 不引用；十八盘 1633 阶几何/视觉保留）；W16 的 e2e/trim URL 断言已过期，见 `docs/plans/PANORAMA-W23-STAIR-ROUTE.md`。
> task-125 · owner pano-stair-research · 2026-12-20 · **没跑 gate / 没跑 git** · world 改动仅 visual（world.v2/v3）
> 起点（W8 后）：world.v2 contentHash `e18aeadfd14da843` · full-profile sha16 `2d09eb0687e58b28` · world.v3 sha16 `11b3c11f038c8afa`
> 终点：world.v2 contentHash **`7e4c5242ed684f3a`** · full-profile **未变** · world.v2 sha16 `c214814abe65aaa7` · world.v3 sha16 `3f433e44caf83de0`
> 主证据：`evidence/pano-w16/{w16-stairs-visual-audit.json,w16-stairs-visual-apply.json,pano-w16-stairs-visual-e2e.json,before-after-montage.png}` · 脚本 `scripts/build-w16-man18-arc.mjs` / `scripts/w16-stairs-visual.mjs` / `scripts/audit-w16-stairs-visual.mjs` / `tests/pano-w16-stairs-visual-e2e.mjs`

## 0. 结论（TL;DR）

- **用户看到的是对的：full 主线的十八盘 visual 之前是 paving。** `full` 66 个 cell 的 visual 全是 `b1-full-visual-source`（13 列 `v4_paving_slab_all` 重放，`generated/full-visual/paving-0XX.glb`）；full-041..057（去程 7862.6→8572.8）覆盖十八盘，**没有一处 man18**。旧 `man18_000..010.glb` 只挂在 legacy `stairs` 路线（raw source-s 8251.5–8890.1）上；W6 之后默认主线是 `full`，所以用户看不到它。
- **原 man18 不能直接“切过去”。** 旧 man18 是按**重参数前**的 raw profile（`public/v3/corridor/profile.json` = `openworld/public/data/corridor/profile.json`，sha E3E1…）的 x/z 生成的；current full-profile 经 `fullStairBypasses` 3 个窗口（8588 redrape / 8682 requantize / 8871 requantize）后 x/z 偏移 **最大 26.25 m**（old chunk 7=16.19、chunk 10=26.25）；且 full 的十八盘 arc s 是 **7913.993–8523.388**（609.4 m），不是旧 stairs 的 **8251.5–8890.1**（638.6 m）。直接换 URL = 错位/浮空/穿模。
- **做法**：用同一套 **M22 man18 配方**（granite_face a/b/c + seam_dirt + 石栏墙）按 **current full-profile 的 arc-s 几何** 重造 **17 个 man18-arc chunks**（`man18arc_000..016.glb`，1,049,704 verts / 524,852 tris / 52,597,984 B，覆盖 1633 步全量）。按 `full-041..057` cell 边界切；边界 cell full-041 / full-057 留 trimming 13 列 paving 补齐非阶梯段。替换 17 个 cell 的 visual，其余 49 个 cell / collision / navigation / guide / s **完全未动**。
- **结果**：`audit` **18/18 PASS**；`e2e` **28/28 PASS**（7 个 s 采样：granite_face+seam_dirt 在场景里、无旧 paving 请求、17 个 man18arc 全加载、budgetSkips 0、3 段 simulate 走通 0 stuck / 0 fall）。before→after 截图在 `evidence/pano-w16/`（montage 见 §3.4）。
- **预算**：`full` 的 `streaming.budgets` 从 **32 MiB visual / 48 MiB total → 64 / 96 MiB**（400 m 窗口的 man18 约 35–42 MB，原 32 MiB 会 budget-skip）。只改 full 这一条 route。
- **W10 的新阶梯**：W10 仍是提案、未落盘（full-profile 仍 1633 阶）。将来落 W10 时按 §2.4 的 **man18 样式合同** 走同一生成器（不能再用 paving）。

## 1. 调查：full 当前十八盘段是什么 / man18 为什么没显示 / 重参数后 s 范围

### 1.1 现状（W16 前）

| 项 | 值 |
|---|---|
| full 路线 | 66 cells；full-041..057 覆盖 arc 7862.611→8572.802（其中 7913.993→8523.388 是十八盘） |
| full 十八盘段 visual | 每 cell `format: glb`，1 个 record：`generated/full-visual/paving-0XX.glb`；`artSet: b1-full-visual-source`；`material: v4_paving_slab_all`；4,800 tris / 174,400 B |
| full 路线级 | `full.artSet = b1-full-visual-source`；`full.visualSource.mode = reloft-13col-from-full-profile`；counts 66 cells / 167,024 verts / 306,792 tris / 11,149,136 B |
| before 场景 material（probe） | 有 `v4_paving_slab_all` + 4 个旧 stone_*；**无** `v4_granite_face_a/b/c`、**无** `v4_seam_dirt`；meshes 1948–1977 |
| before 网络 | 只加载 `generated/full-visual/paving-040..059.glb`；**0 个 man18** |

截图：`evidence/pano-w16/before/before-s{7960,8140,8300,8450}.png` · probe 摘要：`before/before-probe.json`。**用户描述“石铺面 + 低模石块”对应的是 13 列 paving loft**（跨踏面/立面的 v4 paving 纹理大面片），不是 man18 的 granite_face 长条踏石 + 石栏。

### 1.2 旧 stairs route / man18（为何没在主线上）

- `stairs` route：s **8251.5–8890.1**（raw source-s），11 cells `stairs-00..10`，每 cell `v4/corridor/man18_000..010.glb` + `corridor/cells/stairs-XX.props.glb`；`artSet: m12-v4-man18`；每 chunk 5 prims / 4 mats（`v4_granite_face_a/b/c` + `v4_seam_dirt` + 石栏）；1633 步 / 525,188 tris / 52,591,792 B。
- W6 单一登山路线后默认走 `full`，`stairs` 只是内部深链；`full` 的 cell visual 是独立重烘的 b1-full-visual-source → 旧 man18 没有进主线。
- man18 的源：`man18-full-manifest.json → source.profile = public/v3/corridor/profile.json`。该文件与 `openworld/public/data/corridor/profile.json` **sha256 相同**（E3E1D6FD…）：即 **reparam 前 raw source-s 几何**。

### 1.3 “重参数后各段 s 范围” + 几何偏移（关键）

- **full-profile（arc-s）十八盘**：
  - 慢十八盘 7913.993–8130.308（393 阶，216.315 m）
  - 不紧不慢又十八盘 8130.308–8377.750（767 阶，247.442 m）
  - 紧十八盘 8377.750–8523.388（473 阶，145.638 m）
  - 合计 **7913.993–8523.388，609.395 m**（raw source-s: 8251.5–8890.1，638.6 m；重参数后短 4.6%）。
- `route-stations.json` 的 `sNearestCurrent` 也是 arc-s；`data-repairs.json` 的 `fromS/toS` 仍是 source-s。**不要混域**。
- **fullStairBypasses（source-s → arc-s）**：

| id | mode | source-s | arc-s |
|---|---|---|---|
| b1-8588-stairs-redrape | redrape | 8573.6–8658.4 | 8232.7–8310.1 |
| b1-8682-stairs-requantize | requantize | 8660.8–8774.8 | 8312.4–8413.9 |
| b1-8871-stairs-requantize | requantize | 8816.5–8939.1 | 8455.7→（超十八盘末，有效裁到 8523.388） |

另有 `fullStairSmooths`（arc 7997.8–8034.3，x/z Laplacian）也计入偏移。

**旧 man18 chunk（11 个）→ full arc 映射 + 与当前 full-profile 的 x/z 最大偏差（逐 row）**：

| old chunk | steps | 旧 source-s | full arc-s | max offset vs full (m) |
|---|---|---|---|---:|
| 0 | 0–107 | 8251.5–8311.9 | 7914.0–7974.3 | 0.20 |
| 1 | 108–215 | 8311.9–8372.3 | 7974.3–8031.5 | 1.32 |
| 2 | 216–323 | 8372.3–8432.7 | 8031.5–8091.8 | 0.11 |
| 3 | 324–455 | 8432.7–8493.0 | 8091.8–8152.1 | 0.14 |
| 4 | 456–630 | 8493.0–8553.3 | 8152.1–8212.3 | 0.04 |
| 5 | 631–805 | 8553.3–8613.6 | 8212.3–8269.2 | **5.40** |
| 6 | 806–980 | 8613.6–8673.9 | 8269.2–8323.9 | **4.51** |
| 7 | 981–1155 | 8673.9–8734.2 | 8323.9–8376.5 | **16.19** |
| 8 | 1156–1339 | 8734.2–8794.4 | 8376.5–8433.5 | **8.87** |
| 9 | 1340–1523 | 8794.4–8854.5 | 8433.5–8490.6 | **9.68** |
| 10 | 1524–1632 | 8854.5–8890.1 | 8490.6–8523.4 | **26.25** |

→ 0–4 的偏差小（0.04–1.32 m）但 5–10 达到 4.5–26.3 m：**旧 man18 直接套到 full 上会错位/悬空/穿模**，不能只换 URL。

### 1.4 s 边界细节（重要）

- full cell 边界来自原 200 行 chunk 的 arc 映射，**不总落在台阶边界**：按 step 归属切时，chunk s 与 cell s 最大差 **0.547 m**（`full-041` 尾：cell 结束 7955.281，step75 从 7955.828 开始；`full-042` 起 7955.281）。其余 0.000–0.529 m。
- 所以 W16 的 17 个 chunk 按 **step 边界**（STEPS[k].s / 上一步 sB）切；每 cell 的 chunk 可能比 cell s 区间伸出 ≤0.547 m（被邻 cell 的 lookahead 覆盖，无缝）。
- 18 盘起点 7913.993 与 41 的 row 8252 对齐（row 8253 = 第一步）；终点 8523.388 与 row 11518 对齐。

## 2. 实施：man18-arc + 边界 paving trim

### 2.1 生成器 `scripts/build-w16-man18-arc.mjs`

- 从 repo 根的 `scripts/v4/build-corridor-v4-full-m22.mjs` 复制并改：input profile → `public/data/generated/full-profile.json`；s 域 → arc-s；输出 `public/data/v4/corridor/man18arc_000..016.glb` + `man18arc-full-manifest.json`。
- **几何/材质配方不变**：每步 4 个行进带（top quads ×3 + 3–5 cm 深缝），2/3 块错缝（bevel/chip/tilt）、3 套 `v4_granite_face_a/b/c` + `v4_seam_dirt` 深缝、石栏墙（0.56 m，±2.42–2.90 侧）；5 prims、4 materials；贴图路径仍 `../textures/granite_face/...`（所以文件放在 `public/data/v4/corridor/` 同目录，旧 man18 不用改）。
- **17 chunks = full-041..full-057**（按 STEPS 全局 step 0–1632 归属，连续性断言通过）。每 chunk `c0>0` 时带 `c0−1` 一步作为 riser 的 bottom 参考（与原 M22 相同做法，不重复绘制上一步 top）。
- **没有改任何 world-src / collision / guide / s / y / 既有 1633 阶的 full-profile 数据**（full-profile sha 仍 `2d09eb06…`）。

| idx | cell | chunk arc-s | steps(global) | 阶 | tris | bytes |
|---:|---|---|---|---:|---:|---:|
| 0 | full-041 | 7913.993–7955.828 | 0–74 | 75 | 24226 | 2429220 |
| 1 | full-042 | 7955.828–8010.253 | 75–173 | 99 | 31702 | 3176828 |
| 2 | full-043 | 8010.253–8063.873 | 174–273 | 100 | 32338 | 3240448 |
| 3 | full-044 | 8063.873–8120.288 | 274–374 | 101 | 32742 | 3280828 |
| 4 | full-045 | 8120.288–8158.282 | 375–473 | 99 | 31686 | 3175244 |
| 5 | full-046 | 8158.282–8193.060 | 474–574 | 101 | 32682 | 3274836 |
| 6 | full-047 | 8193.060–8227.146 | 575–673 | 99 | 31824 | 3189028 |
| 7 | full-048 | 8227.146–8259.400 | 674–774 | 101 | 32242 | 3230840 |
| 8 | full-049 | 8259.400–8290.551 | 775–873 | 99 | 31982 | 3204836 |
| 9 | full-050 | 8290.551–8321.773 | 874–973 | 100 | 32340 | 3240644 |
| 10 | full-051 | 8321.773–8352.169 | 974–1074 | 101 | 32458 | 3252428 |
| 11 | full-052 | 8352.169–8382.264 | 1075–1174 | 100 | 32280 | 3234620 |
| 12 | full-053 | 8382.264–8412.057 | 1175–1273 | 99 | 31650 | 3171644 |
| 13 | full-054 | 8412.057–8444.612 | 1274–1373 | 100 | 31886 | 3195240 |
| 14 | full-055 | 8444.612–8475.829 | 1374–1474 | 101 | 32400 | 3246644 |
| 15 | full-056 | 8475.829–8505.629 | 1475–1573 | 99 | 31618 | 3168424 |
| 16 | full-057 | 8505.629–8523.388 | 1574–1632 | 59 | 18796 | 1886232 |
| — | **合计** | 7913.993–8523.388 | 0–1632 | **1633** | **524,852** | **52,597,984** |

- `man18arc-full-manifest.json`：`qa.steps=1633`, `centerTopDev 0.018–0.030 m`, `profileSha256=2d09eb06…`, chunks 连续。`sha256 = 5c6a5488e65ea664…`。

### 2.2 边界 cell 的 paving trim（同 13 列 grid）

只有 full-041（前 51.38 m）与 full-057（后 49.41 m）还含非阶梯段，保留 paving 视觉：

| cell | 剩余段 | rows | arc-s | verts | tris | bytes | 文件 |
|---|---|---:|---|---:|---:|---:|---|
| full-041 | 7862.611–7913.993（前段） | 8200–8252 | 7862.611–7913.993 | 689 | 1,248 | 47,084 | `generated/full-visual/w16-paving-041-tail.glb` |
| full-057 | 8523.388–8572.802（后段） | 11518–11600 | 8523.388–8572.802 | 1,079 | 1,968 | 72,888 | `generated/full-visual/w16-paving-057-head.glb` |

用与 `full-visual-source.mjs` 完全相同的 13 列 sweep / UV / 纹理变体（041→granite_paving_c，057→granite_paving）从 current profile 生成；接在 man18 的端点上（row 8252 前 / row 11518 后）。

### 2.3 world.v2 / world.v3 改动（`scripts/w16-stairs-visual.mjs --write`）

- full-041..057 的 `layers.visual` 换成 w16：**15 个纯 man18-arc**（`format glb`）、**2 个 hybrid**（041/057：`format glb-set`，records = [man18arc, paving trim]）；`artSet` = `w16-man18-arc` / `w16-man18-arc+b1-full-visual-source`；`materials` = granite a/b/c + seam_dirt；`provenance` 带 chunk / stepFrom–To / s / sourceProfile sha。
- `cell.stats.visualBytes/triangles` 更新；`cell.contentHash = sha16(JSON.stringify(cell.layers))`；`full.artSet = b1-full-visual-source+w16-man18-arc`。
- 新 `worldV2.w16StairsVisual` / `full.w16StairsVisual` / `worldV2.visualSource.w16Stairs`（17 cells、steps、bytes、manifest、budget 前后、原 man18 offset 注记）；`full.sourceIds` 加 `w16-man18-arc-manifest`，`sources` 加该 manifest 条目。
- `full.streaming.budgets`：`maxVisualBytes 33554432→67108864`，`maxTotalBytes 50331648→100663296`（只改 full）。
- `world.v2.contentHash` 重算 → **`7e4c5242ed684f3a`**；`world.v3.routes` / `contentHash` / `sources` / `visualSource` 同步；**world.v3 的 attractions（26）/ attractionsHash / panorama 未动**。
- **没改**：guide、collision、navigation、s/x/y/z/tx/tz、full-profile、stairs route、其它 49 个 full cell、其余 routes、world.v4。审计 A10–A13 逐项验证。

### 2.4 W10 新阶梯的「同 style」规范

W10 仍是提案（本次没有改 full-profile，仍 1633 阶 / 3 段）；其 `docs/plans/PANORAMA-W10-STAIRS.md` 的 12 个新阶梯窗 / 4616 阶尚未落盘。将来落 W10 时必须：

1. **不能再用 paving**：新阶梯窗一律用 man18 配方（`granite_face_a/b/c` + `v4_seam_dirt` + 石栏墙；5 prims / 4 mats / 同 UV & 4 m 纹理尺度）。
2. **几何来源必须是落盘后的 full-profile 行**（x/y/z/tx/tz/s / stepIdx / riser / zoneIdx 与 stairSections 同源），先建 1633→6249 阶的 step 表，再按 W16 的「step 边界切 chunk → 对齐 full cell」办法切（可沿用 `build-w16-man18-arc.mjs`：把 STEPS 改为当前 full-profile 的 STEP 列表、CHUNKS 改为新 cell 列表，`stepAt/groundAt/posAt` 不变）。
3. **验收同款**：每窗 5 prims + 4 mats；无旧 paving-0XX 引用；step 覆盖连续；`centerTopDev` 0.018–0.030；e2e 无 old paving 请求、无 budgetSkips、simulate 走通。
4. landing / 间隔段：W10 的 rest 平路或缓坡要另用 paving / 石面（不能拿 man18 当平路）。
5. 若 W10 改 y 或增 s 长度，先重跑 W10 audit，再重生成 man18-arc（本 W16 的 42 个 s 区间会随 W10 改变）。

## 3. 验证（W16 完成态）

### 3.1 静态审计 — `node scripts/audit-w16-stairs-visual.mjs` → `w16-stairs-visual-audit.json`：**18/18 PASS**

| id | 结果 |
|---|---|
| A01 full-profile sha == baseline | PASS (`2d09eb06…`) |
| A02 stair topology 1633 & s range | PASS 7913.993–8523.388 |
| A03 cells == full-041..057 | PASS 17 |
| A04 chunk arc 连续覆盖 | PASS |
| A05 steps 0..1632 全覆盖 | PASS 1633 |
| A06 chunk 不越出 cell 超 0.60 m | PASS max 0.547 m @full-041 |
| A07 17 cells 换 w16，0 旧 paving 041..057 引用 | PASS |
| A08 041 tail / 057 head trim 恰补非阶梯段 | PASS |
| A09 contentHash 可复算 + v2/v3 一致 | PASS `7e4c5242ed684f3a` |
| A10 其它 49 个 cell 未动 | PASS 0 changed |
| A11 collision / navigation / guide 未动 | PASS 0/0/0 |
| A12 stairs route 未动（仅 nav manifest sha 重绑） | PASS |
| A13 world.v3 attractions / attractionsHash 未动 | PASS 26 |
| A14 budget 仅 full 提升 | PASS 32→64 / 48→96 MiB |
| A15 17 个 GLB：5 prims、granite_face a/b/c + seam_dirt | PASS 17/17 |
| A16 manifest steps / centerTopDev | PASS 0.018–0.030 |
| A17 组成：15 man18arc + 2 hybrid + 48 old paving + 1 none | PASS |
| A18 visual bytes Δ | PASS 2,964,776 → 52,717,956（+49,753,180） |

### 3.2 运行时 e2e — `node tests/pano-w16-stairs-visual-e2e.mjs`：**28/28 PASS**

- **7 个 s 采样**：7915 / 7960 / 8140 / 8300 / 8450 / 8520 / 8535 → 每个都 `visualLoaded` 且 scene 有 `v4_granite_face_a/b/c` + `v4_seam_dirt` + `manMeshes > 0`。
- **网络**：17 个 `v4/corridor/man18arc_000..016.glb` 全部被请求；**0 个** `generated/full-visual/paving-041..057.glb` 被请求；`w16-paving-041-tail.glb` 与 `w16-paving-057-head.glb` 均请求。
- **streamer**：`budgetSkips = 0`，`failed = []`，无 console/page/request 错误。
- **走测（collision 未改，只验证视觉替换后仍可走）**：
  - 7914.6→8090.1：5258 ticks，grounded 100%，0 stuck / 0 fall，minY 1174.53 maxY 1230.45
  - 8090.1→8260.0：5259 ticks，grounded 99.791%（11 tick），0 stuck / 0 fall，minY 1230.44 maxY 1292.94
  - 8260.0→8523.1：8756 ticks，grounded 99.566%（38 tick），0 stuck / 0 fall，minY 1292.86 maxY 1416
  - 这 11/38 个 ungrounded tick 是既有 grounding 小抖动（collision/guide 与 baseline 逐字节相同，非 W16 引入）
- 截图：`evidence/pano-w16/after/after-s{7915,7960,8140,8300,8450,8520,8535}.png`（与 before 相同视角/分辨率）。

### 3.3 几何对位 spot check — `w16-geometry-spot.json`

- 对 17 chunks 每 40 个顶点采样，对 current full-profile 行求最近点：max lateral 6.50 m（13 列 sweep 宽度上限，与 paving grid 同宽）；|lat|>4 的采样 3,287 个（侧坡栏墙段）。
- 中线带（最近距离 <0.25 m）的顶点 y 相对最近 profile row：−0.075…+0.217 m、平均 +0.061 m（n=1647）→ 等于 0.018–0.030 垫层 + 踏面 wear + 一步高差范围内；贴合 current profile。
- 另：`centerTopDev` 0.018–0.030 m（生成器按 step y 计算），与旧 man18 同值。

### 3.4 before → after 截图（同机位）

- `before/before-s7960.png` / `after/after-s7960.png` …（7960 / 8140 / 8300 / 8450）
- `before-after-s7960.png` … `before-after-s8450.png`（左右拼）；总览 `before-after-montage.png`
- 读法：before = 13 列 paving 大面片（无石栏）；after = man18 花岗岩长条踏石 + 深缝 + 两侧石栏墙（与旧 stairs 的 man18 同款材质/几何）。

### 3.5 关键 hash

| 对象 | 值 |
|---|---|
| world.v2 contentHash | `7e4c5242ed684f3a` |
| world.v2 sha256 | `c214814abe65aaa7…`（472,383 B） |
| world.v3 sha256 | `3f433e44caf83de0…`（1,017,202 B） |
| full-profile sha256 | `2d09eb0687e58b28…`（未变） |
| man18arc manifest sha256 | `5c6a5488e65ea664…` |
| w16-stairs-visual-audit.json | `a1ee136ea995f400…` |
| pano-w16-stairs-visual-e2e.json | `d658961989439b97…` |

### 3.6 派生同步（derived sync：validate-world 2 errors → PASS）

视觉 patch 第一版之后 contentHash 是 intermediate `0fec749e725ad3f8`。lead 复核发现 validate-world 报 2 个 derived error（3 条 nav manifest 的 `sources.world` 不等于新 nav-source projection、route-stations snapshot 仍旧 e18），pwa-chapters stale。已同步：

1. `scripts/w16-sync-derived.mjs`：`navSourceProjection(world)` → `eb06cfc285e8d238` / 411,740 B / sha256 `a2caf257…`；3 条 nav manifest `sources.world` 重绑；`route.navigation.manifest.sha256` → full `ab7cd17f…` / street `554861be…` / stairs `ae310bf9…`；重算 world contentHash。
2. `node scripts/update-route-stations.mjs` → snapshot 更新（sha16 `ffe5fcbb7566ae24`）+ `docs/plans/B1-stations.md` AUTO block；`--check` CURRENT。
3. `node scripts/pwa-chapters.mjs` → worldHash `7e4c5242ed684f3a`；`--check` OK。
4. panorama 绑定：`world-src/panorama/attractions.json` inputs（stationSource/world/nav/inventory）、`landmark-inventory.json canonical.stationSourceSha256`、`world.v3.panorama.{sourceSha256,sourceBytes,stationSourceSha256,stationSourceBytes,inventorySha256}` → `validate-panorama-gate` **33/33 PASS**。

终态：contentHash **`7e4c5242ed684f3a`**；world.v2 sha16 `c214814abe65aaa7`；world.v3 sha16 `3f433e44caf83de0`；`validate-world` **v2 PASS（0 err / 242 warn）+ v3 PASS（0 err）**。明细：`w16-derived-sync.json`。
注意：`full.navigation.preNavStreaming` 仍是历史 pre-B4 声明（32 MiB），所以 nav projection 里的预算还是 32 MiB；当前 `full.streaming.budgets` 是 **64 / 96 MiB**。

## 4. 边界 / gate 影响（B1/B6 门未重绑，别当 PASS）

- 为校验 derived 跑了 `validate-world`（v2/v3 PASS）与 `validate-panorama-gate`（33/33 PASS）；**没有跑 B1/B6/C/D/E/F gate 重绑，没有跑 git**。B1 gate 旧 evidence 仍 stale。**W12 统一重绑**时要处理 W16：
  - `validate-b1-gate g4.visualSource` 期望 66 cells `artSet === b1-full-visual-source`、`full.artSet === b1-full-visual-source` → 会被 W16 打断（17 个 cell 改 artSet / full.artSet 混合）→ 需要把 W16 纳入 G4（或 waiver）。`audit-visual-source` V1/V9 同理。
  - `full.visualSource.counts` 仍是旧 66-cell paving 的 167,024 verts / 306,792 tris / 11,149,136 B；没有把它改成新值（避免破坏未重绑的旧账）；新账在 `full.w16StairsVisual` / `w16-stairs-visual-audit.json`。W12 应改成“49 旧 + 15 man18arc + 2 hybrid”。
  - `v4.full.artSet` 仍 `b1-full-visual-source`（legacy v4 metadata，未动）；`full.artSet` 已为 `b1-full-visual-source+w16-man18-arc`。
  - `b3-streaming-config`/预算快照期待 32 MiB：现在 full 是 64 MiB → W12 更新预算账。
  - `validate-b-gate` 等旧 evidence hash 全部 stale（world contentHash 变了）。
- **依赖 W8**：本 W16 的 2d09eb06… 是 W8 改 y 后的；如果 W8 再改 y，`node scripts/build-w16-man18-arc.mjs` + `node scripts/w16-stairs-visual.mjs --write` 需重跑（否则 generator 的 profileSha guard 会拒绝）。
- `full.visualSource.manifest` 仍指向 `generated/full-visual-manifest.json`（66 old chunks），所以审计不能只看它；`w16StairsVisual.manifest` 指向 `man18arc-full-manifest.json`。
- 未验证：e2e 隔离 build（本次用 dev server 4180；数据是 public 实时）；长时间多 cell 内存/帧率；W10 新阶梯（未落盘）。

## 5. 复现 / 文件

```
cd shuyou-taishan/openworld
node scripts/build-w16-man18-arc.mjs          # 生成 17 man18arc GLB + manifest（~52.6MB）
node scripts/w16-stairs-visual.mjs --write    # 生成 2 个 paving trim + patch world.v2/v3（幂等）
node scripts/w16-sync-derived.mjs             # nav manifest sources.world + manifest sha + contentHash
node scripts/update-route-stations.mjs        # snapshot + B1-stations.md AUTO
node scripts/pwa-chapters.mjs                 # pwa-chapters.json（worldHash 7e4c…）
# panorama 绑定：attractions.json inputs / landmark-inventory canonical.stationSourceSha256 / world.v3.panorama.*
node scripts/audit-w16-stairs-visual.mjs      # 18/18 PASS
node scripts/validate-world.mjs --report test-results/w16-world-validation.json   # v2 PASS
OPENWORLD_URL=http://127.0.0.1:4180 node tests/pano-w16-stairs-visual-e2e.mjs   # 28/28 PASS
```

- 回滚：`evidence/pano-w16/baseline-world.v2.json` / `baseline-world.v3.json` 是 W16 前快照（contentHash e18aeadfd14da843 / sha16 06796ef0 / 11b3c11f）。复制回去即回滚（须同时删 w16 新文件可留）。
- 生成物：`public/data/v4/corridor/man18arc_000..016.glb` + `man18arc-full-manifest.json`；`public/data/generated/full-visual/w16-paving-041-tail.glb` / `w16-paving-057-head.glb`。
- 新脚本：`scripts/build-w16-man18-arc.mjs`（6e10caa8…）· `scripts/w16-stairs-visual.mjs`（a3ce9f8a…）· `scripts/w16-sync-derived.mjs`（10cef3a9…）· `scripts/audit-w16-stairs-visual.mjs`（9a8178d3…）· `tests/pano-w16-stairs-visual-e2e.mjs`（88032f2a…）。
- 证据：`evidence/pano-w16/` 见 README；before/after 截图 + 4 张对比 + montage；`w16-stairs-visual-apply.json` 记录 17 cell patch 与 budgets（intermediate 0fec + postDerivedSync）；`w16-derived-sync.json` 记录 derived 同步与最终 hash；`w16-geometry-spot.json` 几何 spot。

---

*W16 · task-125 · pano-stair-research · 无 gate / 无 git。*
