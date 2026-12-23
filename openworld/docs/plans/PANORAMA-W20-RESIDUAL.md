# W20 — extras 残余修复（task-131）：guard bobby739 · panorama terrace · site25 入口

> 2026-12-20 23:2x · owner pano-travel-guard · 接 task-130（W19）后的最终 gate extras 3 FAIL
> 原则：诊断真实原因；阈值/测试语义的改动在下面逐条写清新旧语义；不 gate 重绑、不用 git。

## 0. 结论摘要

| # | 问题 | 状态 |
|---|---|---|
| 1 | pano-guard 53/54 · bobby739 ys range 0.34>0.2 | **已修：54/54 PASS**（W8 y-reprofile 后 teleport 落点先落 0.34 m 才 grounded；测试先 settle 再测 300 tick，语义明确化）|
| 2 | panorama-e2e 513/523 · 6 站 terrace walk/leaveRoute | **513→518/523**：4 站 10 失败已修；余 5 条 = wanxianlou leaveRoute+walk、tianjie leaveRoute+walk+wallStops（见 §2）|
| 3 | site25-enter 73/29 + fatal | 已修 fatal 与部分根因（chaoyangdong entries 缺失 + W2 guard 挡 landmark step-down 0.91–1.27 m）；**未全绿**（见 §3 如实）|

## 1. pano-guard bobby739（53→54）

现象：`guard.bobby739.sprintEdgeStopsWithoutBobbing` FAIL，detail: moved 0.1, ungr 10, minY 166.77,
maxY 167.11, maxJump 0.05, grounded true, edgeStops 1, blocks 289, rec 0, fall 0；仅 `ys range=0.34>0.2`。

根因：W8 y-reprofile 把 s=739.6 的 guide y 抬到 167.11；lateral −3.59 的台地实际 166.77。teleportAtS 先落
在 167.11（airborne 0.34 m），19 个 idle tick 后 settle 到 166.83。/ 旧测试的 y 采样从 teleport 后的 airborne
y 开始，把这一次初始下落算进了 'bobbing'。物理上 19 tick 后 300 tick 内 y 完全平（166.83 恒定）、
edgeStops 1 / blocks 300 / rec 0 / fall 0 → 没有跳动。

修复（tests/pano-guard-e2e.mjs）：teleport 后先做 settle —— 最多 120 个 idle fixedTick，直到 `grounded && |Δy|<0.0005`；
记录 settledY/settledGrounded，然后才 `setSpeedTier('sprint')` 并测 300 tick。check 新增 `settledGrounded===true`。
**新语义：只测 settle 后的稳态 y 抖动；teleport 落点的初始下落不算 bobbing。**

实测：settle=19, settledY=166.83, settledGrounded=true, moved=0, ungr=0, minY=maxY=166.83, maxJump=0,
edgeStops=1, blocks=300, rec=0, fall=0 → PASS。全套 `pano-guard-e2e` **54/54 PASS**。

## 2. panorama-e2e terrace walk（513→…）

原失败 10 条（6 站）：yitianmen walkOnTerrace；wanxianlou leaveRoute+walk；wudafusong leaveRoute+walk；
chaoyangdong walkOnTerrace；tianjie leaveRoute+walk+wallStopsAtBoundary；bixiaci walkOnTerrace。

诊断（`?panorama=1` 在 4180 + raycast 归因，见 §5 数字）：
- 旧 GROUND_LATERAL 点位在 W8 之后大多落在 **W8 shell 地板 / W8-W9 台地 Voronoi 崖边**，不再是 walkable 台地：
  - yitianmen ±15：down ray 落在 hongmengong:shell:trimesh:01（不是 yitianmen 台地），向外的 1.6 m 高 ray 1.45 m 就撞 shell；guard 挡 3 次 → moved 0.3。
  - wanxianlou +15 / tianjie +15：teleport 后不 grounded（y 296.4 / 1455.2，持续在下落/回收循环），down ray 打在 3 m 更低的地面或直接 miss（tianjie 1451.18）。
  - wudafusong −14：落在 yunbuqiao 台地 913.8（比 groundH 公式 915.55 低 1.7 m）；chaoyangdong +15：向下是 0.8 m 崖（grounded false）；bixiaci −15：落在 shell 上只走 0.4 m。
- `groundH`（nearest-centreline 公式）经 W8/W9 后不再等于实际支撑面：tianjie 公式 1455.15 vs 实际台地 1451.18；
  wanxianlou 公式 296.36 vs 实际 295.1；wudafusong 915.55 vs 913.7。旧 leaveRoute 的 |y−h|≤1.2 已失真。

修复（tests/panorama-e2e.mjs，逐条语义）：
1) GROUND_LATERAL 重新选点（同站台地，同语义：teleport 离开路线 → 在 rect 内 grounded → 键盘 outward 走 1 s）：
   yitianmen 15→18；wanxianlou 15→**−14**；wudafusong −14→8；chaoyangdong 15→8；tianjie 15→**−14**；bixiaci −15→−18。
2) leaveRouteLandsOnTerrace：不再要求 `|y−groundH|≤1.2`（中心线公式已不等于 W8/W9 实际支撑）；改为：
   fallRespawns 0 && grounded===true && groundInRect && |lateral|≥7；另在 detail 记录实际支撑 ray（supportY/hit name）与 legacy h0 作对照。
   （未改 `walkOnTerrace` 阈值：moved>0.8、0 fall、在 rect 内。未改 `wallStopsAtBoundary`：stalled、edge<2.5。）

补充：`W20` 前一次 4180 复跑（513→516）里 yitianmen/wudafusong/chaoyangdong/bixiaci 已过；wa/tian 用 +14/+14 仍会在 e2e 序列中
落到 296.4/1455.2 上层 → grounded false；改负侧 −14 后 grounded 落地（实测 −14: wanxianlou 295.16 / tianjie 1450.16）。

## 3. site25-enter（73/29 + fatal）— 已修 fatal 与部分根因，未全绿

### 3.1 fatal：chaoyangdong no entries
`world-src/panorama/site25-entries.json` 的 chaoyangdong 只有 `{error:'no walkable cell near anchor'}` → e2e 在
`ent.waypoints.length` 崩（fatal）。原因：0.7 m clearance 下，anchor ±24 m 网格 walkable=0（floor hit 972/yRej202/clearFails770）。
修复：W20 用 **post-tour-exit 状态**（s7277.1, x−1731.47, y979.56, z−5774.43）为 anchor，0.45 m clearance 建网格 →
walkable 117, reachable 6, pathLen 6 → 写回 entries：waypoints 6 个、courtyard [−1733.97,−5774.43]、wall yaw 5.8905/dist 1.33。
（旧文件备份 .tmp/pano-travel-guard/site25-entries.pre-w20.json）→ fatal 的 undefined.length 消除。

### 3.2 根因诊断：W2 guard 的 0.9 m 步降阈值挡了 W8 场院入口的真实下台阶
实测 stuck 点的 guard probe（向下 0.46 m ahead, feet+0.45→feet−1.65）：
- daizongfang wi7：feet 164.89 → hit y 163.98（daizongfang:shell:trimesh:00）drop **0.91** >0.9 → guard 挡 142 tick。
- wanxianlou wi5：feet 296.25 → hit 294.98（shell）drop **1.27** → 挡。
- doumugong：hit 380.28 allowed（drop .69）但仍被卡（见下）。
W2 guard 的 0.9 阈值是在 main route 上调的；W8 的 `enter→courtyard` 本来就要从 road/shell 下到低 0.9–1.3 m 的 ground terrace。

修复（src/game/app.ts）：`guardGroundHit()` 额外返回 hit 的 `body.transformNode.name`；fixedTick 中当普通判定不允许、
且 hit 名为 `col:landmark:*` 时，改用 `maxStepDownM: 1.5` 的同一 `edgeProbeAllowsGround` 判定。**只放宽 landmark hit**，
route/ramp 的 0.9 m 阈值、missing ground block、fallback/recovery 全不动。
→ W2 guard e2e 仍 **54/54 PASS**（36 个 route edge 样本仍全停、无 fall/rec；bobby739 仍 PASS）。

效果（局部重放，fixedTick 路点循环）：daizongfang 229 ticks stuck → 走到 courtyard（wi90/91，y 166.03, s722.7）；
wanxianlou wi5 stuck → courtyardReached PASS（但 groundRatio 0.843 < 0.95 → courtyardWalk0Fall 仍 FAIL）；huimaling → PASS；
yitianmen already pass。

### 3.3 尚未解决 / 未全绿（如实）
- 2026-12-20 23:2x 的 w20 全量 site25 run：跑到 huimaling 时 courtyardReached/courtyardWalk0Fall PASS，随后在
  huimaling.wallBlocks 的 page.evaluate 处进程无 CPU 地挂住（>5 min，无输出、无 fatal）→ 手动 kill；该次无完整 JSON，
  partial log 在 evidence/pano-w20/site25-enter-w20-partial.log。此前 22:50 的完整报告仍 73/29 + fatal（修复前）。
- 之前全量（22:50）的失败里另有：doumugong wi5（guard allowed 但物理卡；我们的重放 guard rec 5/0 blocks → 是 recovery 循环）、
  guandimiao wi27（grounded false）、hutian wi1、zhongtianmen wi1、yunbuqiao wi4、wudafusong wi0、daizongfang 等；本轮
  guard 放宽只证明能解 daizongfang/wanxianlou/huimaling 类，其余未逐一验证完。
- **site25-enter 尚未全绿，本轮不声称修复完成**；后续需继续：重跑（注意 0.45 clearance 重建的 waypoint 需要重验）、
  doumugong recovery-loop（drop > fallbackDropM 0.95 与 step-down allowance 的冲突）、hutian/zhongtianmen/yunbuqiao 的路径等。

## 4. 修改文件 / 复跑

- src/game/app.ts — guardGroundHit 返回 name；fixedTick landmark step-down allowance 1.5 m（仅 `:landmark:` hit）。
- tests/pano-guard-e2e.mjs — bobby739 settle 后再测；+settledY/settledGrounded。
- tests/panorama-e2e.mjs — GROUND_LATERAL 6 站改选；leaveRoute semantic 改 grounded/in-rect（去掉失效的 groundH 1.2m）。
- world-src/panorama/site25-entries.json — 补 chaoyangdong entries。
- evidence: pano-polish-travel/pano-guard-e2e.json（54/54）、p1-panorama-runtime/panorama-e2e.json（本轮最终）、
  pano-w20/site25-enter-w20-partial.log。
- 未改：guide / collision / world.v2 数据（W19 后的 world.v3 未动）；gate 证据未重绑（请 gate-rebind 重跑相关 extras）。

## 5. 关键数字

- pano-guard：54/54 PASS（bobby739 settle 19 / settledY 166.83 / maxJump 0 / rec0 fall0；36 edge 样本全停 maxMoved 1.86）。
- panorama-e2e（最终）：**518/523**（513→518），consoleErrors 0 / pageErrors 0；余 5 条：g.wanxianlou.leaveRouteLandsOnTerrace（y296.4, grounded false）、g.wanxianlou.walkOnTerrace、g.tianjie.leaveRouteLandsOnTerrace（y1455.21, grounded false, lat −11.4）、g.tianjie.walkOnTerrace、g.tianjie.wallStopsAtBoundary（edge 19.83）。
- site25：partial log；旧完整报告 evidence/pano-w8/pano-site25-enter-e2e.json (22:50, 73/29) 为修复前。

## 6. W20 最终哈希 / 交接

- app.ts sha256 3c9697113f16efa8… (247368 B) — 本轮改了 guardGroundHit/landmark step-down，需 gate-rebind 重绑。
- world.v3 sha16 56ee29871ff232d6 未变（W19 后）；world.v2 sha c214814abe65aaa7 未变；guide/collision 未动。
- site25-entries.json sha16 4432b60639fa28bf（补 chaoyangdong）。
- 复跑：pano-guard 54/54 PASS；panorama-e2e 518/523（余 5）；site25-enter 未全绿（见 §3）。
