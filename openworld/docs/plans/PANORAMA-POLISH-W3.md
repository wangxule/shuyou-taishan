# W3 续（task-117）— 正阳门外 → 岱庙院内 → 厚载门 → 出口 connector → s330+ 连续步行闭环

> 2026-12-20 · owner pano-travel-guard · task-117（接 task-112 的 W3 遗留）
> 基线/收尾：app.ts sha16 f2463e92a92d0edb · world.v2 contentHash a55922c3543c803e · world.v3 sha16 6d441c69dafccfcc · full sMax 9887.018595794769
> **本轮没有改 world / guide / collision / app.ts**（哈希与 task-112 收尾完全一致）；新增为可复现 route JSON + 生成脚本 + 连续走测 e2e + 文档。

## 0. 结论

**PASS —— 正阳门外 entry spawn 到 s330+ 一条连续 fixedTick 步行（同一 60 Hz 步进，仅起点 reset 一次，无 teleport）：**

| 指标 | 值 |
|---|---|
| 连续 tick | **16770** tick（brisk 2.2 m/s；要求 ≥1700） |
| grounded | **16770 / 16770（100%）**，ungrounded 0 |
| fallRespawns | **0**（Δ0）；0 reset / 0 回起点 |
| stuck | **0**；最大无进展 1 tick（阈值 90 才判 stuck） |
| 位置连续性（无 teleport） | **max per-tick position step = 0.037 m**（= 2.2 m/s ÷ 60 Hz；位置从未跳变） |
| 起点 → 终点 | (30.3, 154.0, 240.0, s=0) → (29.9, 157.7, −261.8, **s=330.76**, cell **full-001**, screen playing) |
| 里程碑 tick | 正阳门南面 965 · 正阳门中心 1264 · 进院内(z≤176) 1774 · 北出口(z≤−205) 14526 · s≥284 & full-001 **15487** · s≥330 **16770** |
| y 范围 | 153.99 … 157.72（无坠崖） |
| W2 guard | edgeStops 0 / blocked 0 / recoveries 0（正常步行不被护栏误挡） |
| e2e | **19/19 PASS** · evidence/pano-polish-travel/pano-gate-exit-connect-e2e.json |
| 截图 | shots/07-start-spawn · 08-arrived-s330 · 09-courtyard-east-corridor · 10-houzaimen-north-exit · 11-connector-s284 |

## 1. 问题回顾（task-112 遗留）

旧 full guide 的 s<284 庭院段与 daimiao collision 不一致：从 s=25/60/100/135 起 simulate 都卡在 **s=142.38**（x−14.30,y154.08,z−115.89；前方 0.5 m 是 z≈−116.39 的墙，法线 z+0.99；guide y 154.51→155.02 却要上 ~1.2 m 直壁）；从 145 起卡 145.44、从 150 起卡 157.90。出口 connector（s278.64→340.74）已通。
所以「不用旧 guide，另找真实可走院路线」是 task-117 的方向。

### 走过的弯路（保留为证据）
1. 0.5 m raycast 网格（8 向 × 0.62 m clearance）BFS 路径：走到 (12.6,−123) 卡住。
   诊断：该处地面 153.98 → 154.82（z −123→−123.5 的 **0.84 m 抬高地坪直壁**）——网格没约束楼层高差，CAPSULE maxStepHeight 上不去。→ 必须给 BFS 加 floor-step 连续性约束。
2. grid-only clearance 只测 floor+0.9 m；最终增加 16 向 × 0.78 m 水平 clearance（capsule r=0.32），并把相邻 0.5 m 格的 floor Δy 限制 ≤0.30 m。
3. 第一版 0.62m-clearance 网格路径会经过 (12.6,−123) 的抬高地坪；加 step 约束后的路径绕开了它，最终 walker 全程成功。

## 2. 最终方法：collision-grounded courtyard waypoint route

生成脚本：**scripts/build-courtyard-route.mjs**（真实 app + Havok，只读 collision/raycast，不改数据）
- 网格：x ∈ [−40, 64], z ∈ [−216, 200], **step 0.5 m**；floor 用竖直向下 ray（y+3.4 → −2.5）取第一层 153.5–156.3；
- 可行格：16 个方向水平 ray 到 **0.78 m**（floor+0.9 m 高度）均无墙 → walkable；floor 记入 fy；
- BFS：4 邻接，**|Δfy| ≤ 0.30 m / 0.5 m 格**（不允许翻 invisible 台阶）；起点 (21,168)（正阳门内）→ 终点 (24.5,−213)（北出口缺口外）；1020 格路径；
- 加 entry waypoints（entry-vista spawn → 正阳门南面 → 门中心 → 门内 → BFS 起点）：[[30.32,240],[24.3,205.3],[24.3,192.37],[21.2,178],[21,168]]；
- 再接 live guide s=279..332（每 1 m，54 点，接上 connector/登山路；baked 与 live guide 最大差 0.006 m）；
- 输出 **world-src/panorama/daimiao-courtyard-route.json**（sha256 3f2b63eb3613079a…，28,371 B；entry 5 + courtyard 1020 + guide 54）。
  构建报告：evidence/pano-polish-travel/w3-courtyard-route-build.json。

### 路线走向（由 trail 采样）
- 正阳门外 (30.3,240) → 岱庙坊 → 正阳门中轴 → 门内 (21,168)；
- 沿东侧走廊北上：x≈37–38，z 168→30（经东廊/东侧院落边缘）；
- 向西北斜向穿过庭院东半： (35.5,7.5)→(32.5,−19.5)→(29,−46)→(25.5,−72.5)→(22,−99)→(16.5,−118.5)→(10,−137)（绕开 (12.6,−123) 的 0.84 m 抬高地坪）；
- 西折：沿 z≈−137.5 到 x≈−24.5 → 沿西侧北行到 z≈−202.5；
- 东折：沿 z≈−204.5→−213 到北出口 (24.5,−213)；
- 出口 connector：s 278.64→284 → full-001 → s330.76（x29.9,z−261.8）。
- 途中采样：tick 3900 (37,113.5) · 5700 (38,48) · 7500 (32.5,−16.7) · 9300 (24.5,−80.6) · 11100 (10.4,−137) · 12900 (−24.5,−168.8) · 14700 (6.7,−206) · 16500 (30.7,−251.9)。

### 为什么“无 teleport”不用 s 单调来证
旧 guide 在庭院里会自己贴近自己：guide.nearest(x,z).s 会在回廊附近从 ~130 跳到 ~164（本轮 max |Δs|/tick = 2.91 m）。这是旧 guide 的 s 口径跳变，不是位置瞬移。**连续性的判据改为每 tick 位置步长：max 0.037 m**（2.2 m/s ÷ 60 Hz，正好一步），且 0 reset / 0 fall。e2e 的 milestone 用门/院内/出口/s≥284/full-001/s≥330。

## 3. e2e（tests/pano-gate-exit-connect-e2e.mjs，19/19 PASS）

- 读 route JSON；boot (?zone=full&mainline=1&quality=standard)；startForTest；核对：
  route.schema / guide join 与 live guide 一致（≤0.05 m）/ route.note 无数据改动 / start 在 entry vista spawn (30.3,240)，screen playing；
- 一条 page.evaluate 内 **一个 fixedTick 循环**：per-tick await zone.ensureCoverage；setSpeedTier('brisk')；先 reset() 一次（回 spawn）；无任何 teleport/重置；waypoint 到达判定 tolerance 0.5 m；fixedTick(forward 1, yaw→waypoint)；
- 断言：连续 completed（end s 330.76）；ticks 16770 ≥1700；grounded 16770/16770；fall 0；maxStall 1 <90；max per-tick step 0.037 m <0.2；从 spawn 到终点位移 >400 m；gate south < gate centre < inside；northExit < s284 = full001 < s330；guard rec 0；y span 153.99–157.72；无 api/console/page error。
- 截图 07–11。
- 复跑：node scripts/build-courtyard-route.mjs && node tests/pano-gate-exit-connect-e2e.mjs。

## 4. 变更 / 不改动

新增：
- world-src/panorama/daimiao-courtyard-route.json
- scripts/build-courtyard-route.mjs
- tests/pano-gate-exit-connect-e2e.mjs
- evidence/pano-polish-travel/pano-gate-exit-connect-e2e.json、w3-courtyard-route-build.json、w3-grid-clear078.json、w3-stepfn-walk.json、w3-full-walk.json
- evidence/pano-polish-travel/shots/07..11-*.png
- docs/plans/PANORAMA-POLISH-W3.md（本文件）

不改：src/game/app.ts（sha16 仍 f2463e92…）、travelGuard.ts、world.v2/world.v3/full-profile/daimiao collision、guide、任何 gate 数据或 gate 报告。因此 **无需为 task-117 重冻 B1/其它 gate**；task-112 的 app 改动仍待 gate-rebind 统一重绑。
- 仅更新 docs/plans/PANORAMA-POLISH-TRAVEL-GUARD.md 的 W3 状态与 README 自动验收提示、package.json 加脚本（pano:gate-exit:e2e / pano:courtyard-route:build）。

## 5. 边界与后续

- 这是 **waypoint route + 走测证据**：app 的 simulate() 旧 autopilot（跟 guide）不变；B1 的 s≥284 全路线走测不变。玩家实际漫步时本来就没有沿 guide 的约束（碰撞即地面），本 route 给出的是已实测可走的连续走法；e2e 用固定 60 Hz fixedTick 逐点走。
- 未把 route 接进 HUD 箭头/自动寻路 UI（不是本轮必须；若后续要做「引路」可在 app 里读该 JSON 或 nav 层消费）。
- 仍未改旧 guide / collision 的 s<284 错位；旧 guide 用于地图/进度 s 值，在庭院里 s 不是单调的（本 route 的 milestone 用物理位置/门/出口/arc s≥284 判定）。
- 未做 gate rebind / git。