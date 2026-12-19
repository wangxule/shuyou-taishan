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
## r6d：S2 skip list（52 行）+ 对称 ±10 窗（task-69）

- 世界 builder 分析：非对称 window 无零阻塞配置（F=1 才 0）；改用 ±10 window + 52 行 skip 列表 S2（13 段 row indices）：1884–1885, 1899–1903, 3804–3807, 6272–6274, 7547–7549, 7620–7625, 9744–9755, 11879–11882, 11917–11918, 12085–12086, 12094–12094, 12284–12287, 12748–12751。
- 实现：`buildStripWindow` 先按 window 取行，再剔除 S2 行，剩下的行顺序 triangulate（跨 gap bridging）；`stripwin` 回到默认 ±10；保留 `stripahead`/`stripback`/`skipmore=from-to,...` 调参参数。
- 结果：
  - s0 全程 run（26×30s calls）→ **1884**（S2 前 1875；默认 1878）。cps 329/572/815/1058/1301/1546/1789，尾 call 24–26 s=1884 y=240.6。**仍被挡在 1884**（world-builder 期望 0 blocked 但 runtime 没通过）。
  - 从 1870 试：stripwin 10/8 → 1878；6 → 1884；4 → 掉落到 y −3204（bad）；加 skipmore 1886–1888 / 1886–1891 / 1892–1896 / 1899–1903 等仍停 1884；
  - 8251.5→8320.3（45s）allG、maxLat .36 ✓；栏杆 0→2.38→2.37 ✓；18pan stairs 正常。
  - 说明：S2 解析预测与 runtime 不一致（1884 仍 blocked，groundAt 241.6）。可能原因：bridge 几何 / 剩余近端行 / 偏差 row-index；待 world-builder 复核。
