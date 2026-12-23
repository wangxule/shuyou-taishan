# B1 门状态独立审计（2026-12-19 17:16 +08 快照）

> **task-34 note（2026-12-19 20:24 +08）**：S7 `g1.fullRouteProvenance` 完成并重冻（`docs/gates/B1-s7-snapshot.md`、`docs/plans/B1-provenance.md`）。gate 现 **28 PASS / 0 FAIL / 1 NOT_DONE / 0 ADVISORY（blockers 1 = `portals.coverage`，exit 1；`evidence/b1-provenance-gate-report.json`）**；world contentHash `bc7b79a810fce2b7`、sha `4a950e86…`，full-profile 仍 `f3e1fc83…`。**B1 NOT PASSED（1 NOT_DONE）。**

> **task-25 note（2026-12-19）**：本文件快照 17:16（已过时）。最新状态：`docs/plans/B1-g2-corners.md` §10–§11、`docs/gates/B1-waiver-request.md`；S4 full-profile `4e013c96…`，contentHash `a61a04952840217d`，gate 10 PASS / 5 FAIL / 13 NOT_DONE / 1 advisory（18 blockers）。

> **task-27 note（2026-12-19 19:40 +08）**：S5 station reroute 完成并重冻（`docs/gates/B1-s5-snapshot.md`）。gate 现 **20 PASS / 0 FAIL / 9 NOT_DONE / 0 ADVISORY（9 blockers，exit 1；`evidence/b1-station-reroute-gate-report.json`）**：`g2.minTurnRadius`、`g2.thresholdsSigned`、`stations.reachability` 转 PASS（W-R1 signed 1.5 m；7 low 站 0.01–7.78 m，low 0）；`stations.sNearestCurrentMonotonic` 也转 PASS。**B1 NOT PASSED（9 NOT_DONE）。**

> **task-26 note（2026-12-19）**：S4 快照证据已重冻，见 `docs/gates/B1-s4-snapshot.md`。gate 现 **13 PASS / 2 FAIL / 13 NOT_DONE / 1 ADVISORY（15 blockers，0 warning，exit 1；`evidence/b1-s4-refreeze-gate-report.json`）**：`evidence.snapshotChain` / `afterbypass.binding` / `walk.repeatability` 已转 PASS；剩余 FAIL 仍是 `g2.minTurnRadius`（1.61 m @93，waiver 待签）与 `stations.reachability`（7 low 站）。**B1 NOT PASSED。**

- 审计者：b1-gate-auditor（task-14）。独立只读复核；只新增本文件，未跑 build / probe，未改数据 / 代码。
- **判定：B1 NOT PASSED（blocked）。** 不能进入 B2 签收，不能对外称「0→10412.2→0 可走」或「B1 通过」。
- 快照时间 2026-12-19 17:16 +08；最后 build 17:06:59。写本文件时 task-13 仍在 `.tmp/b1-clear02-topology/` 做 clear-02 新拓扑分析（未改 state）；**之后任何 rebuild 都必须重跑本审计**。

> 当前可接受的最高表述：在 candidate guide + 3 列 QA collision strip 下，固定 tick 的 autopilot 双向到达端点（1→10412.1，250,902 ticks；10412.1→1，239,984 ticks；reachedStopAt=true，stuck=false，fallRespawns=0，console/page errors=0）。after-bypass 复扫仍有 **25 flagged / 1 zone**（clear-02，s 3472–3476，25 点，max excess 62.98 m，**无 owner 签字 / waiver**）。全部 candidate 仍是 `candidate-pending-field-validation` / `designed`。**B1 未通过。**

## 0. 快照绑定（可复算）

| 对象 | 当前值 |
|---|---|
| `public/data/generated/full-profile.json` | sha256 `269811809ac00c9a885a7f52d6c0ecdd73bf26b570bbd28f10da7b2b20960761`（1,492,154 B）；11,700 行；s 0–10412.2 |
| `public/data/world.v2.json` | sha256 `52edce6f09e06b145a0103aa1ed1337bd55dd22ee5ec98acbfa2a15308436f03`；contentHash `13b2de90e1084d6c`；3 routes / 80 cells（full 66） |
| `world-src/decisions/data-repairs.json` | sha256 `da2b798169f6b52f5f45195abdc96084f94bf24bd59f6feb5cfccff8294760b1` |
| `scripts/build-world.mjs` | sha256 `53879f4241708d39534261f9fd5210727046d86b1755c368d5f1cc110cb141c5` |
| `world-src/route-audit/after-bypass-audit.json` | **25 flagged / 1 zone**；live sha256 `f6c8580247a274f566506de680539f103890f179d3041834a5ea97623f661685`；`evidence/b1-after-bypass-audit-final.json` = `29a1d984…964b`，两者只差 generatedAt（09:07:01Z vs 09:12:34Z），逐字段相同 |
| 双向走测 | `evidence/b-full-route-probe.json` sha256 `9e496318…158a`（= test-results 副本）；`-bi.json` `ab653e0b…4cd9`；F 250902 ticks / R 239984 ticks |
| 链式 ledger | `evidence/b1-clear06-fix.json` sha256 `7da2ef1d…bd6b`；`evidence/b1-low-clearance-fix.json` `229d2514…2a55` |
| `test-results/world-v2-validation.json` | 0 errors / 320 warnings / 3 routes / 80 cells（full 66）；contentHash 与 world.v2 一致 |

- `docs/gates/B.md` 最后修改 16:49（写于 clear-01..06 修复之前），只记到 356 flagged / 6 zones 与「并行 wave 完成」，**不含当前 25/1 状态**；本文件不改 B.md。
- 多份既有文档绑定旧快照：`after-bypass-culprits.json` 是 356 快照（sha `d0afbd…1bae`），`B1-stations.md` 绑定 `9b205b…2895`（clear-06 前），`B1-overpass-disposition.md` 是 356 快照。**引用它们的数字时必须看快照**；本文件只认 17:16 的 state。

## 1. 本审计采用的门要求（来源）

- `docs/development-plan.md` §3 阶段 B：B1 要「把 0–10,412.2 m 中心线、13,042 行 profile、66 个 corridor chunk 与 26 站统一到 s 主定义；对 738 行 topmost 异常、19 个重叠区、7 个 portal 与旧模型偏移逐项给出源级处理」；B 门退出要 0→10412.2→0 双向 0 fall/respawn、0 死卡、0 缺 cell、26 站可到、全部 portal/桥/台阶通过、33 帧率变化固定 tick 测试、流式无「可走空单元」（L128、L135）。
- `docs/plans/B1-route-cleanup.md#L58`（B1 门证据）：**topmost=0（或逐区有签字接受的例外）、26 站有 s、portal 净空可校、0 站无映射**；同文 L54/L57/L96 还要 19 区逐区 disposition、新 profile/chunks 重跑 topmost/净空/台阶 QA、18 个低净空块全部清掉、≥2.0 m 上跨逐区签字。
- `docs/reviews/b1-bypass-review.md` §3.2 的 **G1–G7**（`docs/adr/0003-owner-approved-route-rework.md` L9 已把 G1–G7 定为 owner 批准的执行口径）：G1 决策/provenance；G2 弧长重采样 + 几何；G3 after-bypass 复扫 + 逐区 disposition；G4 visual/source 同源；G5 s 口径 + 26 站 + portal；G6 双向全 trace 走测；G7 blocking validator。
- 注意：**不存在一份 owner 签字的数值化 B1 检查表**。G2 的「≤30° / minRadius≥4 m」等是 reviewer 的**建议**（`b1-bypass-review.md` §3.2 G2：「阈值建议写进 validator，owner 签」）；下文若只靠建议阈值判 FAIL 会注明。未签阈值前 G2 至少是 NOT DONE，不能判 PASS。
- 图例：**PASS** = 现有证据支持达到该条；**FAIL** = 有反证 / 未满足门要求；**NOT DONE** = 没做 / 没证据 / 没接入。部分完成项拆成多行，不用「半 PASS」含糊过去。

## 2. 逐条判定

### 2.1 G6 · 走测与可达性

| # | 门要求 | 判定 | 证据 / 缺口 |
|---|---|---|---|
| 1 | full route 0–10412.2、66 cells 连续、guide+collision 齐全、结构 validator 0 error | PASS | `world-v2-validation.json`：0 errors / 320 warnings（4 个 null 层 × 80 cells）、3 routes / 80 cells、contentHash `13b2de90…`；full s = [0, 10412.2]。 |
| 2 | 双向自动走测（candidate guide + 3 列 QA collision） | PASS（candidate-only） | `evidence/b-full-route-probe-bi.json`：F 1→10412.1，250,902 ticks（grounded 248,521 / ungrounded 2,381）；R 10412.1→1，239,984 ticks（94,027 / 145,957）；两次 `reachedStopAt=true`、`stuck=false`、`fallRespawns=0`；consoleErrors 0、pageErrors 0。 |
| 3 | 走测重复 2 次一致 | PASS | clear-06 ledger + `.tmp/fixer-high/probe-run1-canonical.json` / `probe-run2.json`：同为 F 250902 / R 239984，reached、stuck=false、0 fall（elapsed 47918 / 46048 ms）；canonical evidence 是 run2。 |
| 4 | 连续 0→10412.2→0 往返（不 teleport） | NOT DONE | forward 到 10412.1 后 `teleportAtS(10411.5)` 再 direction=-1 simulate（`tests/probe-full-route.mjs` L24–26）；是两段走测，不是连续往返。 |
| 5 | per-tick 全 trace（s/x/y/z/grounded/speed/cell） | NOT DONE | probe 只有 summary + `traceTail` 30 条（t,s,y,lateral,grounded,speed；无 x/z/cell，t 为秒级采样）。 |
| 6 | probe 内 contentHash / guide sha 绑定 | NOT DONE | `b-full-route-probe.json` 全文不含 `13b2de90` / `26981180`；绑定只在 ledger `inputs.final` 里人工记。 |
| 7 | lookAhead / 横向偏移 / 33 fps 变化鲁棒性 | NOT DONE | 只有 lookAhead 1.5 单一值、无横向扰动、无 33 fps 变体。 |
| 8 | full probe 纳入 CI | NOT DONE | `check:e2e` = smoke + probe-state（`--full` 也只加 cross-browser/throttle，无 full probe）；`check` = typecheck + world:validate + test:unit。 |
| 9 | 正常游戏入口 | NOT DONE | 探针走 `/?zone=full&quality=standard`；initialState.screen=`title`，不是正式 title→playing 入口。 |
| 10 | 走测期间 0 缺 cell / 0 缺 collision 的显式断言 | NOT DONE | 只有间接：endState.errors=[]、pending=[]；validator 保证 66 cells 各有 collision records。probe 没有逐 tick 断言。 |

### 2.2 G3 · after-bypass 净空

| # | 门要求 | 判定 | 证据 / 缺口 |
|---|---|---|---|
| 1 | after-bypass 复扫跑在 current geometry 上、阈值未放宽 | PASS | 5 lat probes `[-0.75,-0.32,0,0.32,0.75]`，`ex > 0.35 m`；`after-bypass-audit.json` generatedAt 17:12:34、25 点；脚本未改阈值。 |
| 2 | after-bypass = 0（或逐区签字例外） | **FAIL** | **25 flagged / 1 zone**：clear-02，s 3472–3476，5 行 × 5 lat，excess 61.67–62.98 m。 |
| 3 | clear-06（10016.1–10095.1，312 点）清零 | PASS | `b1-clear06-fix.json` afterBypass：312→0，removed 312 / added 0；原 25 点与 baseline clear-02 逐字段相同。 |
| 4 | clear-01/03/04/05（19 点）清零 | PASS | `b1-low-clearance-fix.json` ledger：4 区清零且随后步骤无回潮；当前 25 点全属 clear-02。 |
| 5 | clear-02（25 点 / 62.98 m）有处置 | NOT DONE | 未动。`B1-overpass-disposition.md` §0：「今天两者都判不签」；`overpass-disposition.json` 不存在；D1–D6 未做。 |
| 6 | owner waiver / 逐区签字 | **NOT DONE** | `docs/gates/B.md` 没有任何 waiver / 签字条目，无 owner / signedAt；**未签的 waiver 不能当例外**。 |
| 7 | 19 区逐区 disposition 表 | NOT DONE | 无机器可读 register；旧 738/19 是 pre-bypass 旧扫描，不是 current 证据。 |
| 8 | 18 个低净空 block 逐块 closure 证据 | NOT DONE | 旧 18 块 → 现行 after-bypass 6 区没有逐块映射表；只能就现行扫描说「当前无低净空 flag」。 |
| 9 | 当前 after-bypass 无 <2.0 m flag | PASS | 25 点 excess 全在 61.67–62.98 m；min 61.67。 |
| 10 | visual topmost 复扫（改后视觉几何） | NOT DONE | after-bypass 的 topY 来自 66 个 collision ribbon（3 列），不是 visual GLB；visual topmost 没重扫。 |
| 11 | after-bypass JSON 内 hash 绑定 | NOT DONE | 无 contentHash / guide sha 字段；只有 ledger 人工记录；live 与 evidence 副本 generatedAt 不同。 |

### 2.3 G2 · 几何与 s 弧长（含台阶 QA）

| # | 门要求 | 判定 | 证据 / 缺口 |
|---|---|---|---|
| 1 | 仓库内正式 G2 检查（弧长重采样 / 单步角 / minR / 坡度 / 边界角） | NOT DONE | 只有 `.tmp/fixer-high/g2-check.mjs`；不在 scripts/、不在 validator、不在测试；不可复跑进 CI。 |
| 2 | G2 阈值 owner 签 | NOT DONE | reviewer 建议值（≤30°、minR≥4 m 等）无签字。 |
| 3 | s = 弧长 / `\|Δs−水平长\|` 在容差 | **NOT DONE** | sMax 10412.2 vs 当前折线水平长 **9251.58**（−1160.62 m，−11.15%）；s 仍被当米用（lookAhead 1.5、streaming lookaheadM 300 / unloadBehindM 100、station s）。旧的 9439.55 是 9b205b 快照，已过时。 |
| 4 | 全局几何（按 reviewer 建议阈值） | **FAIL（建议阈值）** | 独立复算：maxStepAngle **88.86° @7469**；>30° 步 **80** 个；maxSlope 36.49° @5803；>50° 0；zero-length 824（riser 重复行）。 |
| 5 | clear-06 candidate window G2 | PASS（局部 derived） | maxStep 0.30° @9933.1；maxSlope 26.59°；边界 0.15°/0.02°；1 m 弧长重采样 1.26° / minR 45.4 m；`.tmp/fixer-high/g2-check.json`。 |
| 6 | 全路线自交 / 重叠、minRadius、端点切向 | NOT DONE | 只有局部窗口数字，无全路线检查。 |
| 7 | 台阶 QA（候选改线后 step rise / run / stepIdx） | **FAIL** | 三条 stair bypass 把十八盘结构换成 1 行/s 坡道：`stepIdx>0` 行 3260→1643；step 数 1631→825（慢 392 不变，不紧不慢 766→305，紧 473→128）；`stairSections` 仍写 1633 steps。无台阶 QA 报告、无签字。详见 §3.2。 |

### 2.4 G4 · visual / 源级同源

| # | 门要求 | 判定 | 证据 / 缺口 |
|---|---|---|---|
| 1 | visual 与 candidate collision 同源 | **NOT DONE** | full visual 仍是 66 个 v4 corridor GLB（312,984 tris，11,369,504 B）；guide/collision 是 generated/full-profile candidate。disposition §3.1 量到 7.2 m@3472、62.5 m@4065、5.2 m@10050、4.1 m@10144 的偏差（clear-06 前快照）。 |
| 2 | 源级新 profile / chunks | NOT DONE | raw `corridor/profile.json` 未改；候选只在 data-repairs + generated/full-profile.json 的 candidate 层。 |
| 3 | 端点/弯心截图、无悬空/嵌入/穿墙抽查 | NOT DONE | 无截图、无 visual QA。 |
| 4 | G4 缺位时只能用 probe-only 口径 | PASS（口径） | 不能叫 design-level accepted，不能叫 B1 通过。 |

### 2.5 G5 · 26 站 / portal / s 口径

| # | 门要求 | 判定 | 证据 / 缺口 |
|---|---|---|---|
| 1 | 26/26 station→s 映射数据 | PASS（数据） | `world-src/route-stations.json` sha `19557001…a3ad`；26/26 s = centerline `distM`；validation 11/11；15 high / 6 medium / 5 low（旧快照）。 |
| 2 | 映射接入 build / world.v2 / validator / runtime | NOT DONE | grep 无引用；world.v2 无 station 表；validate-world 不读 route-stations；runtime 不消费。 |
| 3 | 映射对 current profile 仍有效 | NOT DONE（已过期） | 输入是 9b205b（08:35Z）。按 current 269811 复算：hongmengong 0.69→2.22（high→medium）、wuyueduzun 0.64→39.23（high→low）、yuhuangding 6.27→82.14（medium→low）→ 新分布 13/6/7，low 7 站。复算公式在 9b205b 上逐站复现旧 offset（0 mismatch）。 |
| 4 | 26 站可达性 | **FAIL** | low 7 站 unresolved：jingshiyu 96.2、yuhuangding 82.1、chaoyangdong 61.5、tianjie 58.9、wangrensong 41.7、wuyueduzun 39.2、bixiaci 25.1。 |
| 5 | portal 净空清单 / 可校 | NOT DONE | 只有 4 个 street portal（`portals-street.json`）；M11 的 7 portal 还有 3 个没有同口径 s/宽/高。 |
| 6 | s 口径（F4） | NOT DONE | 同 2.3 #3。 |

### 2.6 G1 · provenance 与 G7 · blocking validator

| # | 门要求 | 判定 | 证据 / 缺口 |
|---|---|---|---|
| 1 | candidate decisions 写入 world.v2.decisions | PASS | 42 条 decisions（25 candidate-pending、若干 superseded/rejected）；23 个 active candidate id 全可解析；status/confidence 齐。评审 F7 的「decisions 不在 manifest」已修。 |
| 2 | 状态保持 designed、未接受 | PASS | 无 accepted；全部 candidate-pending-field-validation / superseded / rejected，confidence=designed。 |
| 3 | full route provenance / sourceIds | NOT DONE | full.sourceIds 仍只有 corridor-profile、corridor-manifest、v4-allpaving-manifest、v4-textures-manifest；无 route-level decisionIds；0/66 cells 含 decisionIds；无 per-row provenance；guide schema `full-profile-candidate-1`。 |
| 4 | blocking validator（G1/G2/G3/G5） | NOT DONE | validate-world 只强制 2 条 A 阶段 decision；不查 candidate 是否登记/范围/弧长/坡度/净空/站；
pm run check` 在 B1 未过时仍绿。 |
| 5 | evidence 内 hash 绑定 | NOT DONE | 只有 ledger inputs.final 记 hash；probe/after-bypass JSON 本身无 contentHash / sha；live audit 与 evidence 副本 generatedAt 不同。 |
| 6 | 回归现状（≠ B1 通过） | PASS | 本次重跑 `tsc --noEmit` 0 错、unit 96 pass；world-v2-validation report 0 errors；ledger 记 check:e2e PASS（17:12 前）。`check` 通过不覆盖 B1。 |

### 2.7 B 门整体（上下文，不属 B1 单门）

- B 门 exit 未满足：B1 blocked；B2/B3 只有设计/核心库+单测，未接 runtime（full collision 仍是 legacy `corridor-ramp-strip-probe-v1`；B4–B6 未开始）。按 development-plan「前 Gate 未过不进入下一阶段」，不能签 B 门。
- 33 fps 变化、目标中端机实测、全路线「0 缺 cell」断言等也未做。

## 3. 独立复算的新发现（现有文档没记或已过期）

### 3.1 26 站映射在 clear-06 之后过期（重要，且更糟）

- `world-src/route-stations.json` 的 `offsetCurrentM` / `sNearestCurrent` / `confidence` 是对 9b205b 快照算的（08:35Z），**不是** current 269811。
- 用与 B1-stations 同一定义（站 x,z 到 full-profile 平面折线的最短 point→segment 距离；在 9b205b 基线上 26/26 逐站复现旧 `offsetCurrentM`，0 mismatch）在 current profile 上复算：**3 站变了**
  - hongmengong：0.69 → **2.22 m**（high → medium）
  - wuyueduzun：0.64 → **39.23 m**（high → low）
  - yuhuangding：6.27 → **82.14 m**（medium → low）
- 新分布：high 13 / medium 6 / low 7（旧 15/6/5）。7 个 low 站：jingshiyu 96.2、yuhuangding 82.1、chaoyangdong 61.5、tianjie 58.9、wangrensong 41.7、wuyueduzun 39.2、bixiaci 25.1。
- 结论：clear-06 的 9931.1→10240.1 改线把 wuyueduzun / yuhuangding 两站甩出 20 m 以外；`B1-stations.md` 的「low 5 站」与 offset 表、confidence 都需按 269811 重算。**任何「26 站已对齐」的说法都必须先更新这份映射。**

### 3.2 三条 stair bypass 删掉了十八盘一半台阶结构（未被任何门记录）

- 当前 `full-profile` 11,700 行 vs raw `corridor/profile.json` 13,042 行（−1,342）。逐窗口定位：`b1-8588-stairs-bypass`（8573.6–8658.4）−406 行、`b1-8871-stairs-bypass`（8816.5–8939.1）−376 行、`b1-8682-small-bypass`（8660.8–8774.8）−561 行，`b1-1896-corner-fillet` +1 行。
- `stepIdx>0` 的行 3,260 → 1,643；按 `stairSections` 分段的 distinct step 数：慢 392→392（未变）、不紧不慢 **766→305**、紧 **473→128**（合计 1,631→825，−806）。`stairSections` 元数据仍写 1,633 steps（393/767/473）。
- 三条都是 `candidate-pending-field-validation` / designed；没有台阶 QA 报告，没有任何 owner 签字接受「楼梯换坡道」。B1 计划 L57 要求改线后重跑「台阶 QA」，B 门退出要求「全部 portal/桥/台阶通过」。**这条现在既不是 PASS，也算不上已接受的债务。**
- 建议：要么用 `fullStairSmooth`-级保行机制（参考 clear-05）重做这三段，要么列为 explicit waiver/重做项并补台阶 QA；不能拿「双向走通」覆盖。

### 3.3 s-弧长差继续扩大，引用数字已过期

- `B1-stations.md`（9b205b 快照）写 9439.55 m（−972.65）；current 269811 独立复算 9251.58 m（−1160.62，−11.15%）。clear-06 单曲线把水平长度进一步压短。
- `full-profile.lengthM` 仍是 10412.2（= sMax），不是弧长；s 被 lookAhead / streaming / station 当米用的旧问题仍在。

### 3.4 文档与证据卫生

- `docs/gates/B.md` 过期（16:49）：没有 clear-01..06 结果、没有 25/1、没有 clear-06 改线。以本文件为准（lead 应补记 B.md）。
- after-bypass 的 live copy（17:12:34）与 evidence copy（17:07:01）除 generatedAt 外相同；但 evidence 副本的 sha 与 live sha 不同，审计时必须说明是「同数据、不同 timestamp」。
- `after-bypass-culprits.json` 还是 356 快照；`audit-culprits.mjs` 复跑会把剩余区按位置改名 clear-01 且 narrative 模板过期（ledger 已说明，正式副本已恢复 356 快照）——**不要引用复跑版 narrative**。
- 当前 after-bypass `geometry.badAngles 1728 / badSlope 824` 含 824 个 zero-length riser 的 90° 伪影；G2 必须按「去 zero-length」口径（maxStep 88.86°、maxSlope 36.49°）读数。

## 4. 不能写成 PASS 的表述（口径清单）

| 不能写 | 当前事实 / 可接受写法 |
|---|---|
| 「B1 通过 / B1 gate PASS」 | **未通过**。写 B1 NOT PASSED / blocked。 |
| 「0→10412.2→0 双向往返已验收 / 10.4 km 可走」 | candidate guide + QA collision 的**双向到达**（两次独立 simulate，反向 teleport 起走）；不是连续往返、不是 design acceptance。 |
| 「after-bypass 已清零 / topmost 已清」 | 25 flagged / 1 zone（clear-02）未清；visual topmost 未重扫。 |
| 「clear-02 已签 / overpass accepted」 | 无 owner 签字；D1–D6 未做；`docs/gates/B.md` 无 waiver。 |
| 「26 站已对齐 / 全可到」 | 26/26 有 s 数据；未接 validator；current 快照重算 7 个 low（含新增 2 个）。 |
| 「G2 已过 / 弧长已对齐」 | 无正式 G2 检查/阈值签字；s 仍不是弧长；全局 88.86° / 80 个 >30° 步。 |
| 「visual 已同源 / design-level 路线」 | visual 仍是 raw GLB；只能写 probe-only candidate。 |
| 「G6 全 trace 走测已过」 | 只有 summary+traceTail 30；无 per-tick trace、无 hash 绑定、无鲁棒性、未入 CI。 |

## 5. 下一步顺序（建议）

**P0（立即，0.5 h）**
1. 采纳本文件为 B1 当前状态；把 `docs/gates/B.md` 从 16:49 的旧状态推进到 17:06 后的状态（25/1、clear-06 清 0、B1 blocked），不要让「并行 wave 完成」那条继续充当 current。
2. 冻结快照 hash（§0），在 task-13 结束前不要拿 `after-bypass` / `probe` 的中间态说事。

**P0（blocker；等 task-13，二选一）**
3. **clear-02 是整个 after-bypass 唯一的 blocker**。task-13 若成功清 0：重新 build → after-bypass（=0）→ G2 局部 → 双向 probe → 更新 ledger/evidence。若不成：只能 owner waiver，但先补 D1–D6（机器可读 `overpass-disposition.json`、B2 overpass/level 契约、Havok Q-05 + xz 净空、上下层 capsule 走测、per-tick trace+hash、`docs/gates/B.md` 的 owner 签字）——**现在 0 项达标，不能直接签**；也不建议叫 bridge（无桥面/护栏/桥台/视觉）。

**P1（便宜、能立即改变结论）**
4. **按 current 269811 重算 26 站映射**：更新 `route-stations.json` / `B1-stations.md`（新分布 13/6/7，low 7 站）；对 wuyueduzun (39.2)、yuhuangding (82.1) 这两个被 clear-06 甩掉的站做 source-level 处置（恢复支路或重画）或显式列债；然后把站表接进 build / world.v2 / validate-world。
5. **把 G2 变成可执行门**：把 `.tmp/fixer-high/g2-check.mjs` 落进 `scripts/`（含弧长重采样 / 单步角 / minR / 坡度 / 边界角），owner 签阈值；列全局 offender（88.86° @7469、80 个 >30° step）并逐段修；做 s 弧长重参数化或由 owner 重定 s 语义；补自交/重叠检查。
6. **台阶 QA**：对 §3.2 的 806 个丢失 step 做处置（重做 3 条 stair bypass 或签 waiver），补台阶 QA 报告；`stairSections` 元数据必须与 arrays 一致。

**P2（门要件的实质补齐）**
7. **G4**：候选几何要有同源 visual（重烘 chunks）或明确退回 probe-only——后者意味着 B1 design acceptance 不能签。补端点/弯心截图抽查。
8. **G1/G7**：full route / cell 的 candidate provenance（sourceIds / decisionIds / per-row）；把 candidate 登记+范围、G2、after-bypass、station、portal 写进 blocking validator，让 
pm run check` 在 B1 未过时真的红；把站表接进 validator。
9. **G6**：per-tick 全 trace（含 x/z/cell）、evidence JSON 内 contentHash/guide sha、重复 ≥2、lookAhead / 横向 / 33 fps 鲁棒性、连续往返、正常入口、把 full probe 纳入 CI。

**P3（最后）**
10. 重新冻结 → `world:validate` → after-bypass → G2 → 双向 probe → ledger 全绿 → **才在 `docs/gates/B.md` 写 B1 PASS** → 然后再做 B2/B3 签收（B2 的 collider-proxy-v1 迁移、B3 streamer 接入、B4–B6 都还没做）。**在以上任何一条未完成前，不得进入 B2 签收，也不得用「B1 通过 / 可走」对外。**

## 附：本次核对的主要输入

- 计划/评审：`docs/development-plan.md`、`docs/gates/B.md`、`docs/plans/B1-route-cleanup.md`、`docs/plans/B1-clearance-culprits.md`、`docs/plans/B1-overpass-disposition.md`、`docs/plans/B1-stations.md`、`docs/reviews/b1-bypass-review.md`、`docs/adr/0003-owner-approved-route-rework.md`
- 数据/证据：`public/data/generated/full-profile.json`、`public/data/world.v2.json`、`world-src/decisions/data-repairs.json`、`world-src/route-audit/after-bypass-audit.json`、`world-src/route-audit/after-bypass-culprits.json`、`world-src/route-stations.json`、`world-src/route-audit/portals-street.json`、`evidence/b1-clear06-fix.json`、`evidence/b1-low-clearance-fix.json`、`evidence/b-full-route-probe.json`、`evidence/b-full-route-probe-bi.json`、`test-results/world-v2-validation.json`
- 代码：`scripts/build-world.mjs`、`scripts/validate-world.mjs`、`scripts/check-e2e.mjs`、`scripts/audit-after-bypass.mjs`、`tests/probe-full-route.mjs`、`package.json`；`world.v2` full route 的 66 cells / decisions / sourceIds；`.tmp/fixer-high/g2-check.json`


> **SUPERSEDED SNAPSHOT (lead, 2026-12-19后)**：17:16快照中的 after-bypass 25/1 已被 clear-02 新拓扑（3386→4190 chord）清零为 **0 flagged/0 zones**；双向 ticks F242760/R230904，world:validate通过。本文件的其余逐条FAIL/NOT DONE仍基本有效（G2弧长、visual同源、站映射接线等），B1仍未判PASS。
