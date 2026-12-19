# M11 r6c：profile-strip walk collider 原型（?strip=1，corridor-full only）

状态：原型完成（flag only，未改默认行为）· 2026-12-19 · 20min timebox

## 用法

- `#/hike?area=corridor&s=<s>&strip=1`（+ 可选 `&stripwin=N`，默认 10）→ 仅 corridor-full 生效。
- 无 strip 参数 → 默认 corridor 行为完全不变（chunk trimesh colliders）。

## 实现（src/pages/HikePhysicsPage.tsx）

- `buildStripWindow(sCenter)`：由 profile arrays 生成 trimesh 路带，3 列 lat **−2.3 / 0 / +2.3**，y=profile y + crossSectionDy 插值（lats/crossSectionDy 来自 profile.json）。
  - 行窗口：`s ∈ [sCenter−stripWin, sCenter+stripWin]`（默认 ±10m）；当前 s 前进超过 `stripRebuild = max(1, min(3, stripWin*0.4))` 时重建（simulateFollow 的 0.5s trace 块 & animate 的 updateChunkStreaming 都调用）。
  - 每次重建 remove 旧 collider + create 新 collider；strip 占 1 个 extraCollider。stripTris：s0 初始 40、8251.5 初始 180。
- stripMode 时 `loadCorridorChunk` **不再创建 chunk trimesh collider**（collider=null；视觉 chunk / chunkTris 统计仍保留）；street 457 OBB 与 props（shibapan 69,782 tris）collider 保留。
- stats: `__hikePhysics.strip()`, `stripTris()`, host dataset `physics-strip`, `data-physics-strip-tris`。

## 测试（1440×900/1000×640 headless SwiftShader，0 console error）

| 测试 | 结果 |
| --- | --- |
| s0 strip ±10 全程 run（26×30s + 900ms 流等待）| **停在 1875**（默认 1878；基本同）— 与 world-builder window-10 预测的 1876–1879 一致 |
| s0 stripwin=3/4/5/6（从 1870 起 25s）| 越过 1875–1879 到 **1884** 后停：win3/4/5 grounded=false（疑似重建窗口边缘掉下），win6 grounded=true 但卡 1884 |
| 8251.5 → 8320.3（45s strip ±10）| **allG true**, maxLat 0.36 ✓ 楼梯 riser autostep 正常（y 1174.3→1196.0）|
| 栏杆 block（8251.5→8320 后 strafe）| lateral 0 → **2.38**，再 2.5s **2.37**（被栏杆挡）✓（默认 2.33）|
| road-column overlap s3800 | 3800 → **3803** 停（allG）|
| road-column overlap s9645 | 9645 → 9662.1 **g=false**（掉落，allG=false）|
| road-column overlap s10110 | 10110 → 10111.1 **g=false** |
| 默认（无 strip）| 未改（代码分流）— 仍 s0→…→1878 等 |

## 结论

- strip 原型成立的部分：18pan 60m 楼梯、栏杆阻挡都 OK；stripTris 50k 完整版→window 版 40–180 tris 很轻。
- 仍未解的部分：±10 window 在 **1875** 仍被同路由 switchback（1884–85 leg）挡住；把 window 缩到 3–6 能过 1875–79 但停在 **1884**（且 3–5 出现 g=false，疑似重建窗口/边缘支持问题）。road-column overlap 3805/9652/10121 依旧 blocked/falls。
- 建议：保留 flag 原型（默认关闭）；如需继续，需 per-row gate list（world-builder `.tmp/m11r6b-strip-window-10.json`）/ 调 window & 重建时机 / 处理 fall 重建边界。