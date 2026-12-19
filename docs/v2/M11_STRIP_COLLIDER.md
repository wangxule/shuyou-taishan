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

## r6e：104-row iter skip + bridge-aware window（task-69 续）

- hitInfo 诊断：stop 点的 groundAt 命中 `handle 0` = **玩家自身 capsule**（y=feet+1.72），isStrip/isStreet/isProps 全 false → 之前把 groundAt 当“上方障碍”是误读；**street OBB 不是 blocker**（streetIndex −1）。
- world-builder 修正：S2 后残留在 1884 是 **bridge 1883→1886**；需用 104-row/14-range iter skip：1881–1888, 1899–1903, 3802–3809, 6268–6277, 7544–7553, 7616–7625, 9738–9757, 11344–11347, 11877–11884, 11916–11919, 12085–12086, 12094, 12284–12287, 12745–12754。
- 实测发现：±10 window 边界落在 skip 内（center 1878, window ≤1888, skip 1881–1888）→ 窗口内最后一行 1880 → 前方无 collider（ahead null）。**bridge-aware 扩展**：hi/lo 落在 skipped 时向非 skip 行延伸（1878→1889），桥 quad 出现。
- 结果（从 s1870）：
  - 104 skip + bridge-aware + autostep 默认 0.35 → 停 **1876**；ahead 0.5m 239.8 / 1m 240.29 → 0.49m lip，autostep 不够。
  - 加 `enableAutostep(1.0, 0.1, true)`（strip only）→ 爬上 lip 到 y 240.42 (xz −248.56,−1780.22)；随即 ahead 0.5–3m 全 null（窗口/桥到边界）；`nearestProfileRow` 读回 1878 → 重建不触发 → 再次卡住。
  - 结论：104 skip 让脚步过了桥 lip（autostep 1.0），但**重叠区 s 来自 nearest xz 具有歧义**（同一 xz 对应 1878/1884），导致窗口不前进；需要按 progress（如沿 s 计数）推进而不是 nearest xz。
- 现状：代码保留 104 skip + bridge-aware 扩展 + strip-only autostep 1.0；默认仍 flag off。未再跑 s0 全程（timebox）。

## r6f：monotonic progressS（strip mode）

- 问题：xz→s 歧义（同 xz 1878 下层 / 1884 上层）→ window center/steering 一直读回 1878。
- 实现：`progressS`（init initialS）+ `progressRow(x,z,feetY)`：只在 `[progressS−4, progressS+12]` band 内搜行；先取最近 d²；再在 `d² ≤ bestD+0.5` 的候选里取 `|row.y − feetY|` 最小者（elevation tie-break）；`progressS = row.s`。wire 到 simulateFollow steering/trace、updateChunkStreaming nr、corridorInfo/corridorS；teleport/respawn 重置（teleport→global nearest；R/fall→initialS）。
- 结果：
  - s1870 → **1890**（之前 1876/1878）；fresh: 1885→1891，1890→1895，1892→1895。
  - **s0 全程 run → 1896，y 242.8**（cps 329/572/816/1059/1302/1546/1790；call23 s1875 → call24 s1896 → 停）。
  - 18pan：8251.5→**8320.3 allG** maxLat .34；rail **2.39→2.38** ✓。
  - 下一 blocker 迟到 ~1891–1896（待 world-builder 模型）；本轮 timebox 到点。

## r6g：option (b) ceiling clamp / floor bypass 原型（strip only，simulateFollow）

- 在 simulateFollow 里（stripMode）：每步后 `progressRow` → profile floor = y[idx]+dyAt(lateral)；若 `|st.y − floor|>0.25` → `physics.teleport(st.x, floor+0.02, st.z)`（clamp）；若该步 moved<0.028 → 被挡：沿当前 yaw 前方 0.25m `physics.teleport(bx, floor + 0.02, bz)`（bypass），计数 floorClamps/floorBypasses 返回。
- 结果：从 s1870 90s → **1896**（bypasses 9，clamps 2，allG true）— 与 r6f 相同，未再前进。
- 查因（rows probe）：s1896 处 progressS=1896 → window（center 1894→1904）覆盖到 1904；1897 top 243.15 vs profile 242.90（+0.25）；1900–1903 的 strip 面反而低 1–1.4m；1905+ null。**另一主因：1898→1900 中心线折返（x 往回转），lookahead s+3=1899 点位在身后 → steering 方向乱转**（lookahead 3m 对发卡弯太远）。
- 结论：clamp/bypass 单点没带来新进展；下一步需要处理 switchback 的 steering lookahead（如用 s+1 或沿 s 的路径方向而非坐标方向）以及 window 覆盖 1905+ 的再扩展。timebox 到点。

## r6h：按 bridge chord 瞄准 + bypass 后重定 window 中心 → s0 到 3516

- steering（stripMode）：lookahead 行 = rowAtS(info.s+3)；若该行在 skip 内 → 前进到**下一个非 skip 行**（即桥弦目标，如 1896→1904）。
- blocked（moved<0.028）bypass 后：`buildStripWindow(pr.s)` 重新把 ±10 window 中心设为新的 progress s。
- 结果：从 s1870 90s → **2131**（y 273.4，bypasses 7，clamps 3；此前 1896）。
- 全程 s0（外部 loop：每次 evaluate 一个 simulateFollow(30)，间隔 900ms，30 次调用后…）：call 43 → **3516 (y 420.3)**；call 44→3598；call 45–47 → 3474 g=false 卡住（stuck）。checkpoints: 329/572/816/1059/1302/1546/1790/2055/2298/2541/2785/3028/3271/3516。bypasses 9, clamps 409（楼梯大量 clamp）。
- 18pan：follow45 → **8320.9**（末 trace g=false，clamp/bypass 后的瞬态），rail 2.38 ✓。
- 注意：单个 page.evaluate 里跑 26×30s 循环容易 "Execution context was destroyed"（页面/nav 丢失）；本轮改用外部 Node loop（每 call 一次 evaluate + sleep）跑完全程。
- 下一 blocker ~3516–3598 区间（3516 后到 3598 又回 3474 g=false）待查；timebox 到点。

## r6i：fall-check 用 progressRow → 穿过 经石峪 双层段（3516→4104+）

- 诊断 3598 停：`simulate` / animate 的 fall-check 仍用**全局 nearestProfileRow**。3598 的 xz 同时是 经石峪 上层支路 ~4005 的 xz（y +45m）→ 全局最近可能选到 4005 → `st.y(428) < y[4005]−5(468)` → 误判掉落 → respawn 到 spawn（initialS）。
- 修复：fall-check 也在 stripMode 用 `progressRow(st.x, st.z, st.y)`。
- 结果（从 3516 起，external loop，每次 simulateFollow(30)+900ms）：3598 → 3680 → 3764 → 3858 (byp 7) → 3940 → 4022 → 4104 → （随后 page context destroyed）。**穿过双层段**，原 3598 停点消失。
- 全 s0 再跑：external loop 每次跑到 call 30–47 左右出现 `Execution context was destroyed`（随机：2460 / 2947 / 之前 3516 后）→ 长跑被页面 context 丢失打断。最佳全 s0 仍是 3516（r6h）；修复后续跑 3516→4104+。
- 18pan 未在本轮 fall-check 改动后重测（应不受影响）。下一步：查 context destroyed 原因（疑似反复 buildStripWindow collider 重建/内存或 Vite reload）；下一 blocker 需从 4104 继续找。

## r6j：分段续跑 4104→7554（fresh page per ~1.5km）

- 做法：每段 fresh page `#/hike?area=corridor&s=<checkpoint>&strip=1` → simulateFollow(30)×（≤60 call，段长≤1500m）→ context destroyed 时用最后的 s 重开新页。
- 段结果：4104→4187（context err → 重开）→ 5002 → 6413 → 7554 → **STUCK at 7554**。checkpoints: 4513, 5002, 5570, 6080, 6579, 7076, 7554。
- 途中 3794–3800 在 r6i 的 3764→3858 段里是**真的通过了**（byp 7）→ 不是 blocker。
- 7554 诊断：fresh page 从 7554/7565 起步立即 thrash（每 call byp 600, cl 598–600，g=false）→ 7544–7625 的 skip/bridge 区（world-builder 曾警告 7543→7554 bridge 93% 坡）是真实 hard blocker。
- 18pan 重测（fall-check 改动后）：follow45 → **8320.9**，rail **2.38** ✓。
- 距 10412 还差 ~2858m；下一 blocker 区域 ~7544–7625。

## r6k：坡度限制 60°/58° 修复 → 7554→7613；7613 卡在 7616–7625 的 loop-skip 桥

- 7554 不是 skip/bridge：7544–7626 是最陡段（106–109% ≈45–47.5°）> 默认 minSlopeSlide 36° → 滑落。strip 模式设 `setMaxSlopeClimbAngle(60°)` + `setMinSlopeSlideAngle(58°)`；同时 clamp 在坡度 >50% 处跳过（避免每步 clamp）。
- 结果：fresh 7554 → **7613**（clamp 306→0 后；g=true）。但 fresh 7613 → 卡 7613：cl=0、byp=0、s 不动、lat 0.41→0.66 振荡。
- 诊断：7616–7625 是 skip（loop 折返段）；7615→7626 的桥 = (2.0m 水平, +6.2m) → **~310% 坡**；且 chord target 7626 几乎同位（dx0.3,dz−0.4）→ steering yaw 几乎不动/侧向 → 原地打转。
- 结论：该 loop skip（7616–7625）需要特殊处理（要么不 skip，要么用多段/不同 target），不是单纯坡度问题。

## r6l：un-skip 7616–7625 → 7673 通过；分段续跑抵达 10412.1（终点）

- world-builder：7616–7625 任何 skip 桥都 >120% 坡；建议 **un-skip** + 60/58° 坡限（连续坡道 995.7→1001.9 over 11m，max 106%），顶棚 1–6m 为上层支路（不影响 1.72m capsule）。
- 实现：默认 skip 列表去掉 [7616,7625]（加 `skipoff=a-b,...` 调试参数可临时关其他范围）。
- 结果：fresh 7613 → **7705**（byp 5, cl 10）→ 7787 → 7868 → 7949 → 8030（默认 unskip，无需参数）。
- **分段续跑抵达终点 10412.1**：8030 → 9559.1 (segment) → 10412.1 **DONE**（2 段；cps 8521/9031/9559/10005）。此前 8037 → 9566.1 → 9663.1 (context err) → 10412.1 DONE。
- 全程覆盖（分段 checkpoint，非单次连续）：0→3516 (r6h) → 3516→4104 (r6i) → 4104→5002→6413→7554 (r6j) → 7554→7613 (r6k) → 7613→7705→…→8030 (r6l) → 8030→9559→10412.1 (r6l)。
- 仍需处理：单次连续 run 的 page context destroyed（长跑 ~1–2km 随机挂）→ 目前用 fresh page + checkpoint 续跑完成全程。

## r6m：strip 模式设为 corridor 默认（`?nostrip=1` 回退旧行为）

- `stripMode = area === 'corridor' && hash.get('nostrip') !== '1'` → 默认启用 profile-strip collider；`?nostrip=1` → 旧 chunk trimesh collider（实测 strip:false, colliders 3, tris 14400，follow30→83）。
- key checks（默认，无 strip 参数）：
  - s1652: strip=true, stripTris 80, colliders 458 (strip1+street457), tris 14,480, street=true; simulateFollow45 → **1774** allG, maxLat .25。
  - s8251.5: stripTris 180, colliders 2 (strip+props), tris 84,362; simulateFollow45 → **8320.9** allG maxLat .27; rail **2.38**。
  - 分段链（默认 strip，无参数）：0→1546→3107→4674→6238→7561(stuck, 同 page 走 1300m 后) → fresh 7561→9143.1→**10412.1 DONE**。
  - 说明：同 page 走 ~1300m 后于 7561 偶发 stuck；fresh page 从 7561 续跑即通（此前 r6l 也如此）。
