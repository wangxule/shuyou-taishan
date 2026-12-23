# PANORAMA W9 — 25 景点与泰山山体融合（terrainPolicy · terrain clamp · 岩台基座）

> task-119 · pano-terrain-fusion · 2026-12-20 → 2026-12-21
> **2026-12-21 W23/W28 round：本文件第 9 节为当前 FINAL 数据**（W23 stair profile e73bd7d4 → W28 25 站 ground 重烘 → W9 terrain 重烘，world contentHash ce981b25…）。
> 第 1–8 节是 2026-12-20 的 W8-final 版本（world 7e4c5242…），仅作历史记录；数字以第 9 节为准。
> 不涉及 app.ts 改动、不跑 gate 重绑、不 git。

## 9. 2026-12-21 W23/W28 round（当前 FINAL）

### 9.1 为什么必须重烘

- W23 按 W10 台阶方案重烘了 full-profile y：**sha e73bd7d4**，rows 13,042 → **22,246**（stairs windows 15 段/6,249 步），s/x/z/tx/tz 不变；anchor/stationAnchor 等随 y 更新。
- W23 **只重烘了 zhongtianmen 的 collision ground terrace**（为修 walk 卡点），其余 24 站 ground 仍是旧 y（W9/W11 都在 12-21 08:4x 发现：s7106 route 927 vs terrain 913，s7182 961 vs 918，s7197 968 vs 921 → 差 13–47 m）。
- lead 令 W9 暂停；pano-site25-fix **W28** 按 e73bd7d4 重烘 **25/25 站** collision ground terrace + boundary walls（保留 3 站扩 rect：huimaling 46×45 / kuaihuosanli 36×50 / duisongshan 49×42；重跑 shell+tree），attractionsHash → **33740da972f85b4d**。
- 最终状态（W9 重烘输入）：**world contentHash ce981b251e6ba171** / world.v3 sha16 **cab85948f85003e2** / world.v2 sha16 6139c33577c0fdd8 / attractionsHash 33740da972f85b4d / full-profile e73bd7d488dae4cc。
- W28 的 ground↔route 对齐结果（W9 复测）：route centre 1961 采样 worstUp **−0.20**（ground 从不高于 route）、worstDown **−2.86**（TASK-109 5 m corridor clamp 残差）。

### 9.2 W23 stairs 引发的 corridor clearance 修正（新代码）

W23 台阶 profile 后，P2 走廊 blend 在 3 处 30 m main-grid 三角形 / 旧 ground 上出现 terrain 高于 route（|lat|≤3）：
`s1684.7`（guandimiao +1.23）、`s7779–7784`（duisongshan +1.63）、`s5650–5660`（huimaling +2.27）。
W9 新增 **`applyRouteClearanceErosion`**（`terrain-fusion-lib.mjs`）：只对违反 `terrain(q) ≤ routeY(q) − 0.15` 的 route 采样点（lats 0,±1,±2,±3，每 2 row）所在的 terrain 三角形做**外科式**降高；
不是宽泛 minY cap（试过 D=45 minY clamp：main 573 + zone 551 + bench 166 verts，最大 drop 139 m，太狠→弃用）。
实际效果：1 次迭代、**lowered 8 verts**（bixiaci+tangmoya bench 4 个 + 其余），residual 0；clearance worst **−0.220**（both tiers）。
`build-landscape.mjs` 在 `applyTerrainFusion` 之后调用 `applyRouteClearanceErosion`（结果写在 `terrain-fusion-build.json.routeClearance`）。

### 9.3 W28 重烘结果

| 项 | 值 |
|---|---|
| audit 采样（3 m，20 clusters） | **17,140** |
| before terrain 高于 ground >0.05 m | **3,912**（worst **+84.012**） |
| after terrain 高于 ground >0.05 m | **0**（worst **−1.143**） |
| after 最低（bench 内） | −8.953（=clearance erosion 的 4 个 bixiaci bench verts） |
| hidden DEM 最高（under） | **−1.304** |
| route clearance worst（±3 m） | **−0.220**（0 处 >0.75） |
| ground↔route centre | worstUp −0.20 / worstDown −2.86（n=1961） |
| benches | 20 / **30,065 verts / 57,046 tris** |
| rim | 3,044 边界节点，2.5–50 m，p90 8.63，633 个 >5 m |
| seam after | min −47.43 / max 4.69 |
| terrain-high sha16 | **b5ae555d9cd7042d** (924,340 B，未变) |
| terrain-standard sha16 | 44d60fbff6983b01 |
| landscape.json sha16 | 74104c1a5a98f9cc（sources: worldV3 cab85948…, fullProfile e73bd7d4…） |
| audit / e2e / build JSON sha16 | 25c1e2a2aa8299d0 / 8e70b960ba4908fd / 2d73ec1477df9168 |

### 9.4 验证（2026-12-21，W28 FINAL 09:05Z 后 sync：attr 33740da9 / world.v3 cab85948）

> W28 09:00Z 又做了：wangrensong/wuyueduzun 模型整体上移（anchor/bounds/lod +48.20/+21.70；bounds 957.36–987.47 / 1501.34–1540.72）、jingshiyu arrival view y 466→484（+18）。W9 已在其后 sync 重烘（terrain-high 字节未变 b5ae555d…）；occluded primary views 复测 = 0（jingshiyu arrival 现在 h−y=−5.7）。

- `node scripts/audit-terrain-fusion.mjs --write` → **PASS**（上面 9.3）。
- `node tests/pano-terrain-fusion-e2e.mjs` → **18/18 PASS**（worldContentHash ce981b25…）。新增/改动检查：
  - `static.groundAlignedToRoute`（ground 与 route 对齐：worstUp≤0.05, worstDown≥−5）；
  - `static.benchAlignedGroundMinusDrop`（bench=ground−1.15，允许 clearance erosion 的 4 个 bixiaci verts 更低：loweredVerts=4, loweredWorst −1.979, worstAbove 0）；
  - `static.routeClearance` worst −0.220；`static.rimDepths` n=3044 max=50 deep>5=633；
  - 其余：benches 20 / 30065 / 57046；beforeOver05=3912；afterOver05=0；underOver05=0；runtime 20 bench+20 rim、toggle、legacy counters（6/5/85544/165670）、25 站 arrival 截图、0 page error。
- 截图：`evidence/pano-w9/shots/{before,after}/<25站>-arrival.png`（09:00 重拍）+ `terrain-fusion-before-after.jpg`（6 最坏站）已更新。
- W11 已通知重跑古松（之前报的 8:48 trial 问题—旧 ground—已解决）；W18 已通知。

### 9.5 terrain corridor collision（free-roam 可走面，experimental-unwired）

按 lead 要求（用户：去掉路线左右硬限制、到处走、到处有碰撞）新增：`scripts/build-terrain-collision.mjs`（`node --experimental-strip-types scripts/build-terrain-collision.mjs 30`）→
从 final terrain-high（可见面：bench > zone > main；bench 矩形内 zone/main 的 hidden DEM 跳过）切 **route 走廊 ±30 m** 的 trimesh，按 collider-proxy-v1 合同分块：

- `public/data/landscape/terrain-collision.json`（manifest；`state: experimental-unwired`；corridorM 30；hashes；docs[]）；
- `public/data/landscape/terrain-collision/doc-00..14.json`：**15 docs / 29 proxies / 57,350 tris**（bench 46,792 + zone 9,913 + main 645）/ 1.9 MB；每 proxy ≤2048 tris，每 doc ≤4096 tris；
- proxy: `kind:'landscape-terrain-corridor'`, semantic `ground`, layer 1, mask 3840；
- 全部 15 docs 通过 `validateColliderProxyDocument`；并已用真 Havok + NullEngine 验证：`instantiateCollisionDocument` 15 docs 219 ms、trimeshTriangles 57,350；raycast 从 (−1441.6,760,−4569.5) 向下命中 695.4。
- **未接 app**（`app.ts` 未动；W24 在改）：接法 = fetch manifest → 每 doc → `instantiateCollisionDocument(scene, doc, bytes)` → 存 instances/dispose；W25 准备在 travelGuard 加 `physicalRoam`（跳过 proactive edge block，保留 observe fallback），app 调用点 W24 接。
- 提醒：collision docs 中仍有 W28 重生成的 `landmark-boundary-wall`（ground terrace 周边），要真『到处走』需 physicalRoam 下忽略/不放这些墙（W25/W28 决定）；collision ground terrace 仍比 bench 高 1.15 m，从 terrace 走出落到 bench 正常。

### 9.5b W24 terrain-collision 接线确认（2026-12-21 09:14）

- W24 已把 terrain corridor collision 接进 app：`initLandscape` → `initTerrainCollision`（manifest → 15 docs → bytes+sha16 → instantiate；dispose 清理）；`window.__openworld.terrainCollision()` = ready:true / 15 docs / 29 proxies / 57,350 tris / 1,908,313 B。
- `physicalRoam=true` 已接 TravelGuard；boundary-wall skip 已接 `PHYSICAL_ROAM_SKIP_KINDS`。W24 e2e 74/74 含 `terrain.physicalRoamMode` / `terrain.corridorCollisionLoaded` / `boundaryWallsSkipped` 断言；app.ts frozen `06bc3ff6d5c383b8`。
- W9 数据未再改（terrain-high b5ae555d… / terrain-collision manifest 9bd0e546… 未变）。
- **注意 contentHash 在 09:07–09:14 间又变（W24/W25 等改 routes）**：audit 记录 2012082d（09:07:58Z），e2e 记录 01110a95（09:08:29Z），当前 2012082d；attractionsHash 33740da9、profile e73bd7d4、ground rect 均未变 → W9 terrain 仍有效（landscape.json sources.worldV3 是 sync 时 sha cab85948…，只作 provenance，terrain 输入已核对未变）。

### 9.5c KNOWN LIMITATION — zhongtianmen 仰视 bench「岩板」（lead 裁决 (a) 接受，2026-12-21 09:20）

- 现象：W11 在 s=6012（zhongtianmen）按 `lookAt(pine, +5)` 仰视 14° 的截图，上方被棕色「岩板」遮天。
- 排查：**不是 rim**，是 W9 bench（=W28 ground−1.15）。`bench-zhongtianmen` bbox y 818.5–842.3；s6012 路 y 837.04、眼 838.9。
  842.3 平台来自上一条 switchback 支路的地面（s6051–6061 y 843.44，距 bench 点 (−1457,−4905) 6.6 m，nearest-centreline 取到它）；剖面 s6012→(−1464,−4901) 834→842.3（20 m 升 8 m，末端 ~47°）。
- 这是 W28 ground terrace（nearest-centreline heightfield 在 switchback 两层）的固有形状，不是 W9 新几何；W9 bench 必须 = ground−1.15（e2e/audit/clearance 一致性）→ 不能单方面挖掉。
- **lead 裁决 (a) 接受（不再改 zhongtianmen terrace；不在最终门收口前再动 world）→ 记为 KNOWN LIMITATION**：W28 nearest-centreline heightfield 在 switchback 的 20 m / 8 m 坡与上支路平台（s6051–6061 y 843.44）造成从 s6012 仰视 ~47° 的 bench 岩板（bench bbox 高 842.3）。**arrival 25/25 正常，W11 树可见不受影响**。W9 不做任何 carve（bench=ground−1.15 一致性）；若未来 W28 改 ground terrace，W9 再重烘（~3 分钟）。
- 复现：`.tmp/pano-w9/probe-shots/p2-*.png`（`landscapeSet({vegetation:false})` 后同机位才明显；初始满植被时同位置是平滑坡）+ `diag-ztm-bench-grid.mjs` / `diag-ztm-slope-profile.mjs`。

### 9.6 仍未解决 / 非 W9 事项（如实）

- ~~jingshiyu arrival 机位被新地形埋~~ **已由 W28 修**：arrival y 466→484（+18），W9 复测 occluded primary views=0（h−y=−5.7）。W28 报仍有 4 个 primary view 的 lookAt 点低于 terrain（kuaihuosanli arrival 9.4m / yunbuqiao arrival 5.3 / yunbuqiao hero 4.7 / tianjie hero 1.5）与 5 个 legacyView 被埋 → 未改，非 W9。
- **wangrensong / wuyueduzun shell=0** → W28 09:00Z 已把模型整体上移（anchor/bounds/lod +48.20/+21.70）并重烘 shell；W9 sync 后 bench 仍匹配（ground rect 未变；mismatch 仅 bixiaci 4 个 clearance-eroded verts）。
- W23 的 stairs main-grid 修正只用了 point 采样（lats 0,±1,±2,±3）；其它 lat 未测（unit test 用 ±3 内）。
- 未跑 gate 重绑；未 git；未改 world/collision/anchor。app.ts 由 W24/W25 接入 terrain collision + physicalRoam（W9 未改 app）。

---

# （以下为 2026-12-20 W8-final 历史记录）

> 状态：**FINAL（2026-12-20 21:52 +08）**。W8 final 输入冻结：full-profile sha `2d09eb06…`、attractionsHash `25cde4c4…`；当前 world contentHash `7e4c5242…`（W16 加 `w16StairsVisual`，W16 已修 derived；W8 的 ground/collision 输入未变，仍 e18 状态；world sha `3f433e44…`）。已按当前 7e4c world 最终重烘 baseline+fusion → audit → e2e 17/17 → 25 站 before/after 重拍 → 联络表。
> 不涉及 app.ts 改动、不跑 gate 重绑、不 git。

## 0. TL;DR

- **问题**：25 个非岱庙站点共用 P2 的 `route-following heightfield terrace` 碰撞地坪（2–2.75 m 网格），
  而 build-landscape 的渲染 DEM 只在路线走廊内贴路线（main 42 m / conflict 10 m），其余回到 raw DEM。
  5 个 switchback conflict-zone 的 6 m 网格用 `minY` 只压 10 m 内的最低支路，导致 raw DEM 在可走地坪上方
  高 **+55.6 m**（shengxianfang）、+46.5 m（wangrensong）、+43.8 m（yunbuqiao）、+22.8 m（jingshiyu）、
  +17.4 m（huimaling）等 → 景点被绿色山体盖住/埋住（穿地）；同时另一侧低至 **−41.8 m**（悬空）。
  W8 y 重烘（20:44）并扩 3 站 ground（21:03）后更严重：3 m 采样里 terrain 高于地坪>0.05 m 的点 2424 → **6416**（17,087 采样，最高 +85.3 m）。
- **修**：W9 把 collision ground 的 2 m 网格**原样下沉 dropM=1.15 m** 做成 20 个 `site bench` terrain patch
  （27,787 verts / 52,598 tris，覆盖 25 站），叠在 DEM 之上；把隐藏 DEM 侵蚀（erosion）到 bench 以下；
  bench 边界外 24 m 与天然山体平滑过渡；再给边界挂**自适应深度的岩台石壁 rim**（每边界节点 2.5–50 m，
  盖住与 DEM 的接缝/落差）。
- **结果（final：world 7e4c5242… / attractionsHash 25cde4c4…）**：terrain 高于 walkable ground 的 3 m 采样 **6416 → 0**；
  可见最高 = **−1.136 m**（= ground−drop 的数值误差），隐藏 DEM 最高 −1.319 m（无 poke-through）；
  route 净空最坏 −0.144 m（无横墙）；e2e **17/17 PASS**（含 rimDepths 断言；unit landscape 18/18）；25 站前后 arrival 截图见 `evidence/pano-w9/shots/`。
- **等 W8 final**：W8 还要加 structure shell collision 并可能扩 3 站 ground rect（kuaihuosanli/huimaling/duisongshan）。
  收到 final ping 后：`node scripts/build-landscape.mjs` → `node scripts/audit-terrain-fusion.mjs --write` →
  `node tests/pano-terrain-fusion-e2e.mjs` → 重拍 before/after → 更新本文件与 evidence。

## 1. 旧站 terrainPolicy / landscape build 审计回顾

读了 `shuyou-taishan/docs/v2/M8_PLACEMENT.md`、`M8_WORLD_ASSETS.md`（`data/v2/world-placement.json`、
`scripts/v2/build-world-placement.mjs`、`scripts/v2/world-assets/terrain.mjs`）与 openworld 的
`scripts/build-landscape.mjs`：

| 旧站机制 | 内容 | 对 W9 的意义 |
|---|---|---|
| `terrainPolicy` | 9 站 `global`（用全局 DEM + footprint 内 clamp 到 baseElevationM）；17 站 `clip-corridor`（站点自带地形裁剪后与 DEM 缝合，失败则 drop→global） | 旧站最终 **15/15 clip 全部 seam fail → drop → global**；文档明确写「要近景边缘是同一山体，需要下一步做 DEM 融合/地形修整」 |
| `terrain-anchors.json` / `makeBlendSampler` | 每站 `baseElevationM` + `radiusHintM = clamp(40+2.5|Δ|,40,300)`，半径内把 512² DEM 拉向站点基准高（`nearest` 规则）；shibapan/shengxianfang 因冲突被排除 | 旧站是「粗网格站点级 blend」；openworld 现在是 30 m main + 6 m conflict 的 graded DEM，需按真实 collision ground 做精确 bench，而不是再做一次粗 blend |
| 旧站问题 | base−DEM 差 −128.67 m（shibapan）… +17 m；clip 边界差 5–87 m；trail 用混合地形贴地 | openworld 的路线走廊 blend 已替代 trail；站点仍缺「站点级地形贴合」 → 即本次 W9 |
| 岱庙先例 | build-landscape 已有 `TERRAIN_SITE_CLAMPS`：仅在 daimiao bounds(+45 m pad) 内 `min(h, groundY−1.0)` | W9 把它推广到其余 25 站，但用**精确 ground 网格对齐的 bench**，不是简单 clamp（因为冲突区 DEM 与 ground 差最多 55 m 且有崖） |

结论：旧站 `clip-corridor` 的意图（站点地形与山体接缝）是正确的，但因接缝失败全部退回 global。
W9 用 P2 的 collision ground 做「现代版 clip-corridor」：bench = ground grid − 1.15 m 叠加 + DEM 侵蚀 + 过渡 + 岩台 rim。

## 2. 现状审计（before）

审计器 `scripts/audit-terrain-fusion.mjs` 用与运行时 triangle-exact 一致的采样器（`scripts/terrain-fusion-lib.mjs`）：
在 20 个 ground cluster 的 rect 内以 3 m 网格取 17,087 个点（扩 rect 后），比较 `terrain(x,z) − collision ground(x,z)`。

### 2.1 汇总（final：world contentHash 7e4c5242… / attractionsHash 25cde4c4…；full-profile sha 2d09eb06…）

| 指标 | before（W9 前） | after（W9 后） |
|---|---:|---:|
| 采样点（3 m 网格，20 cluster） | 17,087 | 17,087 |
| terrain 高于 ground > 0.05 m | **6,416（37.6%）** | **0** |
| 最高（terrain−ground） | **+85.319 m**（huimaling，ground 扩到山门后） | **−1.136 m** |
| 最低（terrain−ground） | −41.834 m | −5.384 m（bench 网格内） |
| 隐藏 DEM 最高（under） | — | −1.304 m |
| route 净空 max(terrain−route)（±3 m） | — | −0.144 m（0 处 >0.75） |
| 自适应 rim 深度 | — | 3,040 边界节点：min 2.5 / p50 2.5 / p90 4.96 / max 50 m（298 个 >5 m） |
| bench | — | 20 clusters / 29,991 verts / 56,902 tris（扩 rect 后；扩前 27,787 / 52,598） |

演化：W8 y 重烘前（pre-W8）同口径 before 2424 / max +55.56 m；W8 y 重烘后（799a…）5586 / +55.56；
W8 扩 3 站 ground 后 6416 / +85.32（huimaling 山门区域新纳入）；均被 W9 bench 清零（e18→0fec→7e4c 输入不变，数字相同）。

### 2.2 逐 cluster before → after（3 m 采样；`over` = terrain−ground>0.05 点数；final 状态）

| cluster | before max m | before over | after max m | after over | hidden under max m |
|---|---:|---:|---:|---:|---:|
| daizongfang | +0.50 | 4 | −1.15 | 0 | −1.34 |
| guandimiao | +2.36 | 287 | −1.15 | 0 | −1.37 |
| yitianmen+hongmengong | +8.56 | 292 | −1.15 | 0 | −1.36 |
| wanxianlou | +5.46 | 471 | −1.15 | 0 | −1.33 |
| doumugong | +11.49 | 436 | −1.15 | 0 | −1.33 |
| jingshiyu | +22.81 | 165 | −1.15 | 0 | −1.33 |
| hutian | +6.45 | 42 | −1.15 | 0 | −1.33 |
| huimaling | +85.32 | 964 | −1.15 | 0 | −1.30 |
| zhongtianmen | +0.88 | 22 | −1.15 | 0 | −1.54 |
| kuaihuosanli | +3.38 | 52 | −1.15 | 0 | −1.33 |
| yunbuqiao+wudafusong | +43.82 | 720 | −1.15 | 0 | −1.32 |
| wangrensong+chaoyangdong | +46.45 | 399 | −1.14 | 0 | −1.33 |
| duisongshan | +51.37 | 1115 | −1.15 | 0 | −1.48 |
| shibapan | +4.47 | 90 | −1.15 | 0 | −1.37 |
| shengxianfang | +55.56 | 342 | −1.15 | 0 | −1.33 |
| nantianmen | +21.21 | 158 | −1.15 | 0 | −1.33 |
| tianjie | +6.04 | 338 | −1.15 | 0 | −1.33 |
| bixiaci+tangmoya | +38.66 | 511 | −1.15 | 0 | −1.33 |
| wuyueduzun+yuhuangding | +6.65 | 8 | −1.15 | 0 | −1.33 |
| riguanfeng | −0.97 | 0 | −1.15 | 0 | −1.33 |

注：before 的 4 列对应 `evidence/pano-w9/terrain-fusion-audit.json` 的 `clusters[]`；after `over=0` 表示 bench 覆盖后
可见面严格等于 ground−1.15。`under` 是被 bench 遮住的 DEM，必须 < −1.1（`hiddenDemBelowBench`）。

### 2.3 根因（三个叠加）

1. **conflict zones**：`bakeConflictZones` 用 `blendMinY(x,z,raw,CONFLICT_R0=10,CONFLICT_R1=60,15)`：只在 10 m 内贴最低支路；
   其余是 raw DEM。switchback 两条支路高差 20–75 m，DEM 在 terrace 范围上可高出 55 m / 低 40 m。
2. **main 30 m grid**：`blendNearest` 42→60 m 过渡；站点 rect 可到 100 m 宽，远离路线即 raw DEM（+4~+11 m，hongmengong +7.9）。
3. **ground 自身 Voronoi 崖**：`h(x,z)=nearest centreline y` 在 branch 等距线处跳 5–75 m（wangrensong 155 条边 >5 m，max 74.8）。
   6 m zone 网格线插值无法跟随 → 即使顶点 clamp 到 ground−drop，三角形内部仍可高出最多 35 m（原型验证）。
4. **W8 的 y 错位**：route y 与 25 站模型实际地面不一致（W8 已获准改 y 重烘；W9 不直接改 y）。

> 旧站「terrain anchor blend」类比失败原因：把 512² DEM 拉向站点 base 会与 route corridor 打架，且
switchback 的 Voronoi 崖不在同一个高度；只有按 collision ground 的精确网格做 bench 才能真正贴合。

## 3. 方案（terrain clamp → 精确 bench → 侵蚀 → 过渡 → 岩台 rim）

### 3.1 数据源

- `public/data/world.v3.json` 每个 attraction：`collision.ground.rect` / `.grid`（用于 cluster 分组与 rect）。
- `public/data/landmarks/<id>/collision.json`：`kind` 含 `ground` 的 trimesh proxies = walkable `route-following heightfield terrace`。
  （20 个 cluster / 25 站；同 cluster 的成员站共享同一份 ground 网格，如 yitianmen+hongmengong、bixiaci+tangmoya。）
- 从 ground vertices 重建规则网格（distinct x = cols, distinct z = rows；与 collision 网格完全一致的三角剖分）。

### 3.2 Bench 网格（`terrain-high.json` / `terrain-standard.json` 的 `benches[]`）

```json
{ "id": "bench-yunbuqiao", "cluster": "yunbuqiao+wudafusong", "members": ["yunbuqiao", "wudafusong"],
  "rect": [-1643.305, -1567.12, -5757.037, -5639.05], "cols": 35, "rows": 54, "x0": ..., "z0": ...,
  "dx": 2.240735, "dz": 2.22617, "heights": [/* ground − 1.15 */], "dropM": 1.15, "rimDepths": [/* per boundary node */] }
```

- 20 个 bench：29,991 verts / 56,902 tris（扩 rect 后；= collision ground 网格同构，只是高度 −1.15 m）。
- `dropM = 1.15` = 与 build-landscape route corridor 的 `BLEND_DROP` 一致：路线铺装边缘（±6.5 m）→ 地面自然衔接。
- 三角剖分/索引与 collision ground 完全相同（`a,b,c / b,d,c`；heights 索引 `j*cols+i`）。
- **未改**既有 `meshCount / zoneMeshCount / vertexCount / triangleCount`：`tier.vertexCount=85544`、`triangleCount=165670` 仍= main+zones；
  bench 计数单独放 `tier.benchVertexCount / benchTriangleCount` 与 snapshot `benchMeshCount / benchVertexCount / benchTriangleCount / rimMeshCount`。
  旧 `pano-landscape-e2e` 的 6/5 计数与 scene census 不受影响（bench mesh 名以 `terrain-fusion:` 开头，不进 `landscape:*`）。

### 3.3 DEM 侵蚀（erosion）

1. 逐 main/zone 顶点：rect 内 → `min(h, ground(x,z) − dropM)`；rect 外 `d<transitionM` → `lerp(h, ground(最近边界点)−dropM, 1−smoothstep(0,24,d))`。
2. 对所有与 bench rect 有交叠的 main+zone 三角形做采样（barycentric lattice ~1 m 步长 + 该三角形内**所有 ground 网格顶点**，避免漏掉窄崖尖）：
   计算 `max(terrain_sample − (ground−dropM))`，若 > −0.18 m 就把三角形三个顶点一起压低 `violation+0.18`；循环直到无违例（实测 1 次即收敛）。
3. 结果：hidden DEM 最高 −1.304 m（全部在 bench 之下，绝不 poke-through；audit `underOver05=0`）。
4. 侵蚀必须覆盖所有 main 三角形（不只渲染保留的），因为 zone bbox 的 quad-centre 跳过规则不是几何洞 → 否则边界残 26 个违例（已修复）。

### 3.4 过渡带与岩台 rim

- transitionM=24 m：bench 边界外 24 m 内 DEM 与 `ground(最近边界点)−dropM` 混合 → 形成切坡/填坡过渡；再往外是自然 DEM。
- bench 边界自身可能贴 ground Voronoi 崖 → 边界外 0.5 m 处地形可低于边界 16–37 m（seam audit：min −37.35 wangrensong，−23.98 wuyueduzun，−16.3 nantianmen…）。
  因此给每条边界节点算 `rimDepths[k]`：看边界外 1/2.5/4 m 的最低地形，`depth = clamp(boundaryY − minOut + 1.0, 2.5, 50)`；
  runtime `buildTerrainBenchRimArrays` 用 per-node 深度生成岩壁 quad（`terrain-fusion:rim:...`，单独 `terrain-fusion:rim-material` 岩石色）。
  边界外地形高于边界（切坡）时 rim 2.5 m 被埋——正常。
- rim 是视觉（无碰撞）：碰撞仍旧由 collision boundary walls / ground 管。

### 3.5 运行时（`src/game/landscapeBackdrop.ts`）

- `TerrainBenchGrid` 接口 + `buildTerrainBenchMeshArrays` + `buildTerrainBenchRimArrays` + `benchBoundaryLoop`。
- `LandscapeBackdrop` 构造时建 20 个 bench mesh + 20 个 rim mesh（共用 terrain 材质 / 单独 rock rim 材质）；`setEnabled` / `dispose` / snapshot 全部接好。
- snapshot 新字段：`benchMeshCount`、`benchVertexCount`、`benchTriangleCount`、`rimMeshCount`。
- **未改 app.ts**；`landscape()` debug 自动带出 snapshot。
- build-landscape 的植被 `terrainH()` 改为先看 benches（否则树会按被侵蚀的 hidden DEM 落位）；植被总数随新地形重算。
  与 W11 约定：W11 的古松用最终 `terrain-high` / `terrainH` 重算 y（`build-ancient-pines`）；W9 完成后 ping。

## 4. 文件 / 复现

| 文件 | 作用 |
|---|---|
| `scripts/terrain-fusion-lib.mjs` | 新：triangle-exact terrain sampler / ground cluster loader / applyTerrainFusion（clamp+erode+bench+rimDepths）/ auditTerrainFusion |
| `scripts/build-landscape.mjs` | 接入 fusion（terrain bake 后、植被前）；`benches` 写进 tier JSON；manifest.terrain.terrainFusion + 计数；`TERRAIN_FUSION_OFF=1` 可烘 pre-fusion baseline |
| `src/game/landscapeBackdrop.ts` | 新 bench/rim mesh 构建 + snapshot（不改 app） |
| `scripts/audit-terrain-fusion.mjs` | before/after 3 m 采样审计 + seam + rim 统计 → `evidence/pano-w9/terrain-fusion-audit.json` |
| `tests/pano-terrain-fusion-e2e.mjs` | 静态审计 + 运行时 bench/rim/toggle/legacy 计数 + 25 站 arrival 截图（16 checks） |
| `tests/pano-terrain-fusion-shots.mjs` | before/after 25 站 arrival 截图（`PANO_W9_SHOTS=...`） |
| `evidence/pano-w9/baseline/` | pre-fusion baseline (terrain-high/standard/landscape.json) — 供 before 对比 |
| `evidence/pano-w9/shots/before/` `shots/after/` | 25 站 arrival 前后对比（final 状态，21:41 重拍） |
| `public/data/landscape/terrain-*.json` | 新 `benches[]`（+ rimDepths）；DEM 侵蚀后 |
| `public/data/landscape/landscape.json` | `terrain.terrainFusion` summary + tier bench counts |
| `evidence/pano-w9/terrain-fusion-build.json` | 本次 fusion 参数/计数/侵蚀迭代 |

复现：
```bash
cd openworld
# 1) (可选) 新 world 的 pre-fusion baseline（before 对比 + audit 的 before）：
$env:TERRAIN_FUSION_OFF='1'; node scripts/build-landscape.mjs; Remove-Item Env:TERRAIN_FUSION_OFF
Copy-Item public/data/landscape/terrain-high.json evidence/pano-w9/baseline/terrain-high.json -Force
Copy-Item public/data/landscape/terrain-standard.json evidence/pano-w9/baseline/terrain-standard.json -Force
Copy-Item public/data/landscape/landscape.json evidence/pano-w9/baseline/landscape.json -Force
# 2) fusion bake
node scripts/build-landscape.mjs
# 3) audit
node scripts/audit-terrain-fusion.mjs --write
# 4) e2e (dev/preview server on 4180 or OPENWORLD_URL)
$env:OPENWORLD_URL='http://127.0.0.1:4180'; node tests/pano-terrain-fusion-e2e.mjs
```

## 5. 验证（FINAL：world 7e4c5242ed684f3a / attractionsHash 25cde4c399d42d49）

- `node scripts/audit-terrain-fusion.mjs --write` → **PASS**，aggregate: beforeOver05 6416 → afterOver05 0；afterWorstOver −1.136；underOver05 0 / −1.304；
- e2e 走稳定 preview build（`.tmp/pano-w9/e2e-dist`，4198），避免 dev server 被其他 agent HMR 重载打断；脚本用 `OPENWORLD_URL`。
  17,087 采样；20 cluster 全部有 bench。
- `node tests/pano-terrain-fusion-e2e.mjs` → **17/17 PASS**（`evidence/pano-w9/terrain-fusion-e2e.json`）；`landscapeBackdropVeg.test.mjs` 18/18（更新了 terrainH/bench 断言 + 新增 bench mesh/rim 测试）：
  - static: manifest terrainFusion；benches 20/20 两 tier；benchVertexCount 29991 / triangleCount 56902；bench=ground−1.15 (maxAlign<0.002)；rimDepths n=3040 max=50；
    beforeOver05=6416；afterOver05=0；hiddenDemBelowBench；routeClearance worst −0.144；
  - runtime: snapshot benchMeshCount 20 / rimMeshCount 20 / 29991 / 56902；scene 20 bench + 20 rim 且 enabled；
    legacy counters 6/5/85544/165670 未变（terrainPrefix=6）；landscapeSet(false) 隐藏全部 40 个 fusion mesh，true 恢复；25/25 arrival 截图；0 page error。
- 兼容：既有 `pano-landscape-e2e.mjs` 在 4198 重跑 **44/44 PASS**（`evidence/pano-w9/landscape-e2e-compat.json`；未覆盖 pano-backdrop evidence）；bench/rim 名以 `terrain-fusion:` 开头，不进 `landscape:*` census。
- 截图：`evidence/pano-w9/shots/before/<id>-arrival.png`（25）vs `.../after/<id>-arrival.png`（25）— FINAL 状态（21:41 重拍）
  - contact sheet: `evidence/pano-w9/terrain-fusion-before-after.jpg`（6 最坏站 before|after）
  — 例：huimaling before 山门悬空（天空露底）→ after 山门落在 bench 上（ground 已扩 rect）；wangrensong before 整屏被绿山埋住 → after 能看见树/岩/场院；doumugong before 山体压住院落 → after 院落完整；shengxianfang before 山体悬在头顶 → after 台阶两侧山体下切。
- 数据：terrain-high.json 940,097 B（含 benches 29,991 heights）；world contentHash 7e4c5242ed684f3a / attractionsHash 25cde4c399d42d49 / full-profile sha 2d09eb0687e58b28（只记录，未改 world）。

## 6. 与 W8 / W11 协调

- 分工：W8 改 `collision.json`、`world.v3`（壳碰撞/门洞/入口/ground rect 扩）、`full-profile` y；W9 改 `build-landscape` / `landscape data` / `landscapeBackdrop.ts` / 新 lib+audit+e2e；不动 collision / anchor / bounds / y。
- trial 历程：W8 20:44 y 重烘（799a5796…）→ 21:03 shell collision + 3 站 ground 扩 rect（e18aeadf…）→ 21:31 W16 加 `w16StairsVisual`（contentHash → 0fec749e…）→ W9 21:39–21:42 按 0fec 烘 → 21:42 W16 修 derived（contentHash → **7e4c5242…**，world sha 3f433e44…；attractionsHash 仍 25cde4c4…，terrain 输入不变）→ W8 21:39 **final 输入冻结**（full-profile sha 2d09eb06…）→ W9 21:49–21:51 按 7e4c 最终重烘。
  最终核对：landscape.json `sources.worldV3.sha256` = 3f433e44…（= 当前 world sha），`sources.fullProfile.sha256` = 2d09eb06…。
- 3 站 ground 覆盖缺口（W8 审计）已由 W8 扩 rect 解决：huimaling 28×43→46×45、kuaihuosanli→36×50、duisongshan→49×42；W9 bench 自动跟随（重新烘后 huimaling 山门不再悬空）。
- W11：古松 y 用最终 terrain-high / terrainH（bench→zone→main）重算；W11 已按 final terrain 重烘（trees manifest a2a293c3…，unit 9/9，e2e 48/48），确认不再改。

## 7. 限制 / 未做（如实）

1. **bench 跟随 collision ground**：ground 本身的 Voronoi 崖（switchback）会原样出现在地形里（变成「梯田+崖」）；
   这是 collision 的真实形状，不是新问题。若以后 W8 重做 ground（更自然），W9 重烘自动跟随。
2. **ground↔route y / 模型地坪** 的对齐是 W8 的 y 重烘工作；W9 之前的 bench−1.15 不能修复「ground 本身高过模型地面」的情况
   （如 yunbuqiao 模型中心地面 ~892 vs ground 895 → bench 893.5 仍略盖住屋檐/地面；等 W8 final 看是否解决）。
3. main 30 m 网格的站点（hongmengong/shibapan/duisongshan 等）过渡带 24 m 只覆盖 0–1 个顶点 → seam 略粗（audit seam max ~5 m），
   但 bench 自身是 2 m 精确网格，walkable 内 after 仍 0 违例；如需要可给 main 站点加局部 6 m 过渡 patch（未做）。
4. rim 最大 50 m 封顶（wangrensong 17 个边界节点 >5 m，最大 50）→ 会看到很高的岩石壁；适合「悬崖台地」但非实测。
5. rim 是纯视觉；边界碰撞仍由 W8 的 boundary walls / 新 ground 负责。
6. 未跑 gate 重绑（按要求）；既有 gate 证据按 W8 final 后再统一处理。
7. 未 git。

## 8. Evidence 文件

- `evidence/pano-w9/terrain-fusion-audit.json`（before/after clusters、aggregate、seam before/after、rim、stations）
- `evidence/pano-w9/terrain-fusion-e2e.json`（16 checks + samples + shots 列表）
- `evidence/pano-w9/terrain-fusion-build.json`（build 时 fusion report，含 params/counts/erosionIters）
- `evidence/pano-w9/baseline/{terrain-high,terrain-standard,landscape}.json`（pre-fusion baseline）
- `evidence/pano-w9/shots/{before,after}/<id>-arrival.png` × 25 × 2
- `.tmp/pano-w9/`（scratch：prototype、logs；非交付）

---

## W28 后记 — 中天门 s6012 仰视 bench 平台（lead 裁决 A：接受，不改 ground）

W11 报中天门 s6012 仰视被“岩板”遮天。W9+W28 定位：bench-zhongtianmen 842.3 = ground 843.44−1.15，ground 的 nearest-centreline 取了 L 弯外侧腿 s6051–6061 (y 843.44，距该点 6.6m；本段 s6012 y 837.4 距 26.2m)；underlying DEM 839.2，bench 抬高 3.1m → 14° 仰角像天花板。
**lead 裁决 A：接受（gate-rebind 期间不动 world），W28 不改 ground。**
后续可选（B，未实施）：W9 cut-only — 对 bench−DEM>1.5 且距中心线>8m 的格 `bench=min(ground−1.15, DEM+0.5)`（或 bench hole→DEM）；仍满足 terrain≤ground−1.15。详见 `docs/plans/PANORAMA-W28-REBASE-GROUND.md` §8。


> W9 复核（若未来做 B）：`bench−DEM>1.5 且 nearest-centreline>8m` 的判据会漏掉 842.3 平台不少格（该平台不少格 nearest 是 6.6 m < 8 m）；且全 20 bench 满足 `bench−DEM>1.5` 的格有 6,253 个（其中 dist>8m 3,842 个 / 18 站）→ B 的范围若不加 s 区间/阈值过滤会动很多站，不是只动中天门。建议未来 B 仅限 zhongtianmen 的 842.3 平台（s~6045–6070 的 L 弯内侧）+ 逐格 `bench>DEM+1.5`。
