# B2 residual disposition — Q-05 ground hits 与 Q-09 其余失败（推荐裁决）

> 日期：2026-12-19 · 作者：**b2-residual-analyst**（task-46）· 类型：**只读归因 + 推荐裁决草案**（不是 waiver 记录；未改代码 / 数据 / gate）
> 快照：`public/data/world.v2.b2.json` contentHash **0ec51dc66d802414**（80 cells / 897 proxies / 1,525,444 B）· QA：`evidence/b2-collider-qa.json`（`test-results/b2-collider-qa.json` 复跑同一读数）
> QA 现状：`pass=false` · `failures=[Q-05,Q-09]` · `warnings=3` · `q09.passCount=9/90`。本文不宣称 B2 通过。
> 依据：[B2-qa-status.md](B2-qa-status.md) §5、[B2-collision-contract.md](B2-collision-contract.md) §9.0–§9.7。
> **R1 后更新（task-45，21:29）**：当前 staged contentHash **9459335dd5ce9a7b**（1,525,988 B）· Q-05 rail 6→0、剩 ground 762 · Q-09 仍 9/90（bujinbuman down 解开，up-stuck 保留）。§1–§6 主分析绑定 R1 前基线 0ec51；**§7 = R1 后复核**（ground 复算数字逐项不变）。
> **task-49 closure（2026-12-19）**：Q05-G1b street fold 59 已源级修（切线场平滑；street hits 109→0），Q05-G1a（余 375 self-local hits，保留）与 Q09-R1（77 个方向化 grounded fixture）已签 owner-delegated waiver → QA waiver-aware `pass=true`、`literalPass=false`。见 `docs/gates/B2-owner-decisions.md` §5、`docs/plans/B2-qa-status.md` §11、`evidence/b2-qa-closure.json`。

## 0. 推荐裁决（TL;DR）

| 编号 | 残留（量为 QA 快照口径） | 归因 | 推荐裁决 | owner 需要做的 |
|---|---|---|---|---|
| **Q05-G1a** | ground self-local 命中（复算 545/758：street 50 / stairs 174 / full 321） | 同 ramp **同/邻 quad** 的三角面自接触（急转角 quad 扭曲/warp）；不是外来障碍 | **ACCEPT — owner waiver / 判据澄清**：同 ramp self-local 不计 §9.3 净空 blocker，但必须照实报告（不删 hits） | lead 以 delegated owner 写 decision；QA 报告加 `groundSelfLocal` 分类 |
| **Q05-G1b** | ground **fold** 命中（复算 213/758：street 59 / stairs 154 / full 0） | 同 ramp 远段 ribbon 折返重叠（quadDist 2–16；clearance 低至 0.021 m）；其中两簇**直接卡死 Q09 stairs up** | **REJECT waiver → 必须修（源级）** | W1/B1 owner：平滑折返点/重采样中心线 → rebake → 重跑 Q04/Q05/Q07/Q09 |
| **Q05-R1** | 6 rail hits / 4 rail proxy（基线 0ec51）→ **R1 后 0** | rail 侵入 1.5 m 带（clearance 0.393–1.435 m） | **已修 — task-45（§7）**：rail 6→0、nonGround 0 | 复核；Q-05 只剩 Q05-G1 |
| **Q09-R1** | reverse/downhill grounded 低：78 fixtures（74 seam reverse + 4 portal reverse） | **既有 PlayerController** 下坡 `checkSupport` 返回 UNSUPPORTED（B1 trace：99,805/99,805 个下坡 tick 全部 ungrounded） | **ACCEPT — owner waiver（方向化判据）**：grounded 只对 forward/上坡生效；下坡改判 reached/no-stuck/no-fall/Δy≤0.05 | lead 写 decision；QA 报告按方向拆分判据 |
| **Q09-F1** | 2 个 full 正向 seam grounded 88%（s=6117.79 / 6304.03） | contact distance 漂到 `keepDistance+keepContactTolerance`=0.11 上限 → manifold 被清空 2 tick，约每 8 tick 一次 | **FIX（controller 参数，已验证）**：`keepContactTolerance 0.08→0.12` 后 77/77 forward seam 0 ungrounded | `src/game/playerController.ts:61` 改 0.12；重跑 Q08/Q09/e2e |
| **Q09-S1** | stairs sections 0/3 | up-stuck = rail + **fold**（no-rail 仍卡死）；down-grounded = Q09-R1 | 依赖 Q05-R1 + **Q05-G1b** 修 + Q09-R1 waiver | **只修 rail 不够**；修 fold 后重跑 |
| **W1** | seam 7234.78 window max absΔy=0.0545（crossing tick 0.049≤0.05） | contract §9.7 的字面判据是「跨缝相邻 tick」；window 是 QA 自加 WARN | **不改判据**；保留 WARN（不能算 fail） | 注记即可 |
| 门洞 hongmen | `targetClamped=true` 2 fixtures | sRange 到 sMax，无「sRange 外 2 m」 | 已文档化的方法注记 | 无动作 |

**一句话**：把「同 ramp 的局部三角面自接触（G1a）」「下坡 grounded 的既有 controller 语义（R1）」判为 owner 可解释/可 waiver；把「fold（G1b）」「rail（R1）」「forward 88%（F1，一行 controller 参数）」判为必须修。**只 waive G1a 不能清 Q05（还要 rail + fold=0）；只修 rail 不能清 Q09 stairs（fold 仍卡死）**。

---

## 1. 口径与方法

### 1.1 官方 QA 读数（R1 前基线 0ec51；R1 后见 §7）

- Q-05：301,098 samples → **768 hits** = `ground 762` + `rail 6`；`groundHitClasses = {sameStation:9, localFold:753, farGround:0}`；`minHeadroomM=0.0201`（stairs-01 s=8343.75 λ=−0.25）；`minBlockingHeadroomM=0.3927`；`clearanceBuckets.lt005=475`。
- Q-09：90 fixtures → 9 pass；`reasonsHistogram = {reverse_grounded_below_0.99:78, forward_grounded_below_0.99:2, down_grounded_below_0.95:3, up_not_reached:2, up_stuck:2, up_grounded_below_0.95:1, down_not_reached:1, down_stuck:1}`。
- 失败 fixture 账：77 seam − 3 pass = **74 seam fail**（street 2 / stairs 10 / full 62）+ **4 portal reverse** + **3 stairs sections** = 81 = `failedCount`；push 2/2 pass。
- 全部 74+4 个反向 leg 的失败理由都是 `reverse_grounded_below_0.99`（其中 2 个 full seam 的 forward leg 另外也 grounded<0.99）；这些反向 leg 的 `stuck=0 / fall=0 / notReached=0`（`q09.seams.*.aggregate`、`q09.portals` 均如此）。

### 1.2 本报告的独立复算（Q-05 ground 重新分类）

方法（只读；脚本 `.tmp/b2-residual/analyze-q05.mjs` → `q05-reclassify.json`）：

1. 用与 `physicsWorld.rampMeshData` / `expandRampGrid` 相同的三角化（`(a,b,c),(b,d,c)`）重建三条 route 的 ground ramp 网格（street 1,004 tris；stairs 6,828；full 46,908）；
2. 对 §9.2 的 301,098 个 `(s,λ)` 用 contract 的 `groundYAt` 取 `(x,z,y0)`，竖直射线从 `y0+0.02` 到 `y0+2.0`，取最低的上方三角面交点（= Havok raycast 的最近命中）；
3. 用 `hitQuadI = floor(triangleIndex / (2·(m−1)))` 与 `ownQuadI`（包含 `s` 的 station 区间）之差 **`quadDist`** 分类：`≤1` = **self-local**（同/邻 quad），`≥2` = **fold**（同 ramp 远段）。**`quadDist=1/2` 的界线是本报告选的诊断约定，不是 contract 阈值**（local/fold 是连续谱）；真正判「fold 挡路」的是 §3.3 的 no-rail 接触证据（quadDist 16 / 11 的远段腿）。

复算与官方对照：

| route | 官方 ground hits | 复算 hits | 一致度 | 备注 |
|---|---:|---:|---|---|
| street | 109 | 109 | 100% | 逐命中一致 |
| stairs | 331 | 328 | 99.1% | 差 3 个 Havok 近起点数值边界 |
| full | 322 | 321 | 99.7% | 差 1 |
| 合计 | 762 | 758 | 99.5% | 类别结论不受 ±4 影响 |

- Top-20 worst 复核：street 20/20、stairs 20/20、full 15/20 与报告 `worst[]` 对上（full 的剩余是掐在 4 位小数并列边界，排位差）。
- 复算只做 ground（不做 box/rail 的解析求交），所以 `rail 6` 仍引用官方值（task-45 范围）。

---

## 2. Q-05 ground hits（Q05-G1）逐类归因

### 2.1 官方 `localFold` 名不副实 —— 需按 quadDist 拆成两类

`q05.groundHitClasses` 的 `sameStation` 只认「命中三角面所在 row 距样本 s < 0.01 m」（9 个），其余 753 个一律叫 `localFold`（`hitTriRowDeltaS < 20`）。这 753 个里**绝大多数是同一带的相邻 quad**，不是折返。按 quadDist 重新分：

| route | 复算 hits | 全部 sameRamp | quadDist=0 | =1 | ≥2（fold） | local（0+1）clearance min / median / max | fold clearance min / median / max |
|---|---:|---:|---:|---:|---:|---|---|
| street | 109 | 109 | 2 | 48 | **59** | 0.0205 / 0.034 / 0.100 | 0.021 / 0.055 / 0.125 |
| stairs | 328 | 328 | 121 | 53 | **154** | 0.0201 / 0.042 / 0.247 | 0.194 / 0.666 / 1.981 |
| full | 321 | 321 | 313 | 8 | **0** | 0.0200 / 0.027 / 0.100 | — |
| **合计** | **758** | **758** | **436** | **109** | **213** | 545 hits（72%） | 213 hits（28%） |

- **100% sameRamp**：758/758 命中的三角面属于样本自身的 ground ramp；没有一例来自别的 ramp，也没有 solid/rail/door；`farGround=0`。harness 里 `Q-05` 的「上层 ground」在本快照上并不存在（真正不同面的 ground 命中 = 0）。
- 758 hits 的 clearance 分布：<0.05 = 469（443 是 local）；<0.1 = 563；<0.5 = 655；<1.0 = 720。
- **full 的 321 个全是 quadDist≤1（313 同 quad）**，`hitTriRowDeltaS ≤ 0.52 m` → full **没有**折返 fold；之前 QA 文字里「full 的若干 candidate 折返」不成立（是 `localFold` 分类名造成的误读）。

### 2.2 机理（为什么是转角自交而不是外来净空障碍）

- 命中只出现在**航向突变**处：相邻 station 的最大 heading 转角，街 94.5°（s=1800.6）、stairs 62.1°（s=8591.91）、full 52.1°（s=8996.96）。命中 s 簇与这些转角行一一对应。
- ramp 网格按 `expandRampGrid` 用**每站自己的 tangent** 法线铺横向 `lats`（street ±2.7、stairs/full ±2.3）。当 1 m 内 heading 变 50–95° 时，相邻横截面互相扫过 → quad 扭成非平面/蝴蝶结，同一 ramp 的另一三角形就落在样本点上方几 cm–m。射线从 `groundY+0.02` 向上便命中了**自己这条 ramp**。
- **不是 `groundY` 公式的锅**：把 groundY 换成「网格一致」版本（grid 双线性 `(t,u)` 点 + 参数三角面 y）重扫，命中数 108/326/320（原 109/328/321）**基本不变**。所以「只改 QA 的 groundY 数学」不解决；自交是 mesh 本身的性质。
- 也**不是**阈值/容差问题：命中的实际高度差有 0.02–0.33 m（max local 0.247 stairs、fold 1.98）→ 超 2 cm 容差很远。

### 2.3 Q05-G1a（self-local，545/758）— 推荐：owner waiver / 判据澄清

**理由**：这些是「脚底下同一块 ramp 的三角面（同/邻 quad）因为急转扭曲，微高于解析 groundY」的**自接触**，不是 §5 意义上的「上层 ground 障碍」。按 contract 自己的注释「自身所站的 floor … 不会被自己命中」的**意图**，它们不该是 blocker；但它们确实违反了 §9.3 的「命中任一 ground 即 fail」字面。

**建议写入 owner decision 的文案（草稿）**：

> **Q05-G1a waiver (proposed, owner-delegated)**: Q-05 §9.3 的「0 命中」按意图解释为：`nonGroundHits=0` **且** `farGround=0` **且** `groundFold=0`。命中三角面属于样本自身的 ground ramp 且属于同/邻 station quad（`quadDist ≤ 1`）的 ground 自接触，记为 `groundSelfLocal`（必须报告计数与最差位置），**不作为** Q-05 blocker：它是同一可行走带三角面在急转角处的 quad warp（clearance 0.02–0.25 m），不是外来/上层障碍。**不得**删除 `hits` 或修改阈值 2.0 / 容差 0.02；`hits`、`groundHitClasses` 原样保留并新增分类字段；C 阶段再做源级平滑。

**注意**：这是 waiver，不是「PASS」；报告必须保留 `hits=768` / `minHeadroomM=0.0201` 原样，只改 pass 的判据与新增 `groundSelfLocal` 字段。

### 2.4 Q05-G1b（fold，213/758）— 推荐：必须修（源级）

fold = 命中来自同一 ramp 但 quadDist≥2 的远段（同一 ribbon 折返）。**这不能 waive 的理由**：(1) street 的 fold clearance 只有 **0.021–0.125 m**（另一条腿几乎贴在同一 y 上）；(2) stairs 的 fold 中有 **2 簇直接卡死 Q09 up 走测**（§3.3：no-rail 仍卡死，manifold 接触全来自 ramp）。

**street（59 hits / 5 簇，全部 street-b 除最后一簇）**

| s 范围 | hits | 样本数 | max quadDist | clearance min–max | cell |
|---|---:|---:|---:|---|---|
| 1797.85–1798.60 | 13 | 4 | 3 | 0.057–0.125 | street-b |
| 1800.85–1802.60 | 19 | 8 | 3 | **0.021**–0.062 | street-b |
| 1804.35–1805.60 | 6 | 6 | 3 | 0.070–0.117 | street-b |
| 1807.35–1808.60 | 18 | 6 | 3 | **0.022**–0.059 | street-b |
| 1873.35–1873.60 | 3 | 2 | 2 | 0.043–0.110 | street-c |

**stairs（154 hits / 12 簇；只列主要；完整在 `q05-reclassify.json`）**

| s 范围 | hits | 样本数 | max quadDist | clearance min–max | cell |
|---|---:|---:|---:|---|---|
| 8354.25–8355.50 | 10 | 6 | 5 | 0.232–0.851 | stairs-01 |
| 8356.25 | 1 | 1 | 2 | 0.323 | stairs-01 |
| **8588.50–8591.75** | **62** | 14 | **16** | **0.194**–1.981 | stairs-05 |
| 8592.75–8594.50 | 18 | 8 | 10 | 0.294–1.330 | stairs-05 |
| 8606.00–8606.75 | 5 | 4 | 6 | 0.289–0.739 | stairs-05 |
| 8607.50 | 1 | 1 | 2 | 0.260 | stairs-05 |
| 8681.75–8682.50 | 4 | 4 | 3 | 0.213–0.344 | stairs-07 |
| **8858.75–8860.50** | **21** | 8 | **11** | 0.379–1.741 | stairs-10 |
| **8866.25–8868.50** | **19** | 9 | **10** | 0.254–1.531 | stairs-10 |
| 8870.75–8871.25 | 3 | 3 | 6 | 0.464–0.894 | stairs-10 |
| 8872.00 | 1 | 1 | 3 | 0.380 | stairs-10 |
| 8884.75–8886.50 | 9 | 8 | 8 | 0.301–1.218 | stairs-10 |

**修法方向（给 owner / B1-W1）**：根因是「ribbon 半宽（2.3–2.7 m） ≥ 转角半径」。候选：
1. 对这些折返点做**中心线重采样 / heading 平滑**（把 1 m 内 60–95° 的急转摊开；B1 arc profile 层；影响 Q04 需重算）——首选；
2. 折返处**拆 ramp / 收窄 lats**（当前 v1 的 lats 是整条 ramp 一个数组，只能整 cell 收窄）。**验证过仅收窄不够**：在内存里把 stairs 折返 cell 的 lats 改 ±0.9 重扫 → 328→164 hits；全局 ±0.9 → 148 hits（仍 nonzero，且 walk band ±0.75 仍被覆盖，不能作豁免理由）；
3. 直接削掉/替换 zigzag 行（要看 B1 G2/B6 的走向约束）；
4. 不能靠 Q-05 容差 0.02 或 `groundY` 公式修复（见 2.2，无效果）。

改完必须 **rebake**（contentHash 变）+ 重跑 Q04/Q05/Q07/Q09 + 记 decision；随后 Q-05 的 fold 归零、Q09 stairs up 才可能解卡。

### 2.5 Q05-R1（rail 6 hits / 4 proxies）— 交叉引用（task-45）

`stairs-10:box:guardrail-L-01`（s=8860.5, λ=−0.25/−0.5, 0.3927/0.3946）、`stairs-05:box:guardrail-L-11`（s=8594.75, λ=0.25, 0.5155）、`stairs-05:box:guardrail-R-10`（s=8590.25, λ=0.75, 0.9218）、`stairs-01:box:guardrail-L-12`（s=8354, λ=−0.5/−0.75, 1.4326/1.4345）。**task-45 已落地（§7）**：rail hits 6→0、`minBlockingHeadroomM` 2.0、`nonGroundHits` 0；4 个曾命中的 proxy（6 样本）全部不再命中（band clip：10 条 rail 被沿 local z 裁剪，0 丢弃）。这清掉了 `blockingOnlyPass=false` 这一半；Q-05 仍因 ground 762 字面 FAIL（只剩 Q05-G1）。

---

## 3. Q-09 其余失败逐项归因

### 3.1 Q09-R1 — reverse / 下坡 grounded 低（78 fixtures）：推荐 owner waiver（方向化判据）

**事实**

- 78 = 74 个 seam reverse + 4 个 portal reverse；这些反向 leg 的失败理由都是 grounded<0.99（其中 2 个 full seam 的 forward leg 另外也 fail）；`stuck=0`、`fall=0`、`notReached=0`（全部到达终点）。
- 聚合 grounded：street reverse 0.5644（0.5439–0.5856）；stairs reverse 0.2273（0.1982–0.2523）；full reverse 0.4283（0.1748–1）；portal reverse 0.27–0.51。
- **B1 既有证据（旧快照，与 B2 无关）**：`evidence/b-full-route-walk-extras.json` 的 522,774 tick trace：

| B1 full roundtrip trace | ticks | grounded | 占比 |
|---|---:|---:|---:|
| 全部 | 522,774 | 366,429 | 70.1% |
| 去程（forward） | 266,627 | 264,080 | 99.04% |
| 回程（reverse） | 256,145 | 102,349 | 39.96% |
| **dy<0 的 tick** | **99,805** | **0** | **0%** |
| dy>0 的 tick | 123,113 | 122,911 | 99.84% |
| dy=0 的 tick | 299,854 | 243,518 | 81.24% |

  即：**下坡 tick 100% 被 `checkSupport` 判 UNSUPPORTED**；上坡 99.8%。这不是 B2 的碰撞几何参数问题，是既有 PlayerController 的语义。

**tick 级机制（本报告诊断，`diag-q09-rev.mjs` / `diag-q09b.mjs`）**

- `PlayerController.step()`（`src/game/playerController.ts:79–81`）在 `integrate` **之前**调 `controller.checkSupport(dt,DOWN)`，`snapshot.grounded = state != UNSUPPORTED`。
- 站立/行进时 manifold contact 的 `distance` 会从 ~0.079 慢慢**漂到 0.110**（= `keepDistance 0.03 + keepContactTolerance 0.08`）。一旦超过 0.11，`_updateManifold` 走「No start hits → clear manifold」→ 下一 tick `checkSupport` 返回 UNSUPPORTED（`grounded=false`）→ `vy` 开始累计 → 自由落体 2–5 tick 把 capsule 落回接触 → 再生 support。
- 平/上坡时该循环偶尔发生；**下坡时每次 cycle 都掉**（例：full seam 5 reverse：`m` 1→0 于 tick14，15–17 ungrounded，18 重新接触 0.105，19–20 grounded，21 又 m=0…；y 每 cycle 落 0.0027→0.0055→0.0081… = 重力）。
- 所以 reverse grounded 的 0.2–0.56 是「support-state 定时掉线」的占空比，**不是**走不动/掉落：`reached=true` 且 `stuck=0/fall=0`。

**建议 owner 裁决 / 判据**：

> **Q09-R1 waiver (proposed, owner-delegated)**: Q-09 §9.7 的 grounded 占比阈值（seam ≥99%、stairs up ≥95%）只对 **forward / 上坡** leg 生效。**下坡 leg（seam reverse、portal reverse、stair down）** 改用：`reached=true`、`stuck=false`、`fall=false`、跨缝相邻 tick `|Δy|≤0.05`；grounded 占比照常报告（informational）但不作 pass/fail 判据。依据：B1 全路线 trace 中 99,805/99,805 个 dy<0 tick 皆 UNSUPPORTED（既有 PlayerController semantics，B2 数据不可改）；Q-09 全部 78 个下坡 fixture reached、0 stuck、0 fall；唯一失败理由即 grounded。

- 若 owner **不**采纳该 waiver，就必须改 PlayerController（ground snap / coyote / contact tolerance）——但见下：单靠参数增大搞不定 reverse，不建议在 B2 签收前动。
- **不推荐**把 grounded「门槛降成 0.2」之类的数值改法；要改就按方向拆语义，并在 QA 报告里同时保留 forward 与 reverse 的实测值（不能藏）。

**可选的 controller 修法（只作后续，不作 B2 前提）**

| 变体 | full reverse ungrounded / 7180 | reverse 失败数 / 65 | full forward ungrounded / 7299 |
|---|---:|---:|---:|
| baseline `keepContactTolerance=0.08` | 4105 | 62 | 24（2 fail） |
| 0.12 | 3759 | 58 | **0** |
| 0.15 | 3520 | 56 | 0 |
| 0.20 | 3182 | 56 | 0 |
| 0.30 | 2515 | 54 | 0 |
| 0.60 | 1318 | 27 | 0 |

（`diag-q09-all.mjs` / `diag-q09-kctbig.mjs`；全部 seam 逐条复算。）结论：越大越好但 0.6 仍剩 27 条 reverse fail，**不是正确的修法**。真正的 controller 修法得是「落地 snap / grounded 滞回（coyote）」，属于 B2 外的 controller task；不建议和 B2 签收绑在一起。

### 3.2 Q09-F1 — 2 个 full forward seam grounded 88%：推荐修（controller 参数，已定位并验证）

| seam | s | forward grounded | ungrounded ticks | reverse grounded | cross-seam absΔy | maxTickΔy |
|---|---:|---|---:|---|---:|---:|
| full-031→full-032 | 6117.794579 | 90/102 = 0.8824 | 12 | 106/108 = 0.9815 | 0.0027 | 0.0027 |
| full-032→full-033 | 6304.032418 | 91/103 = 0.8835 | 12 | 108/110 = 0.9818 | 0.0004 | 0.0027 |

两处 reached、无 stuck、无 fall；crossSeamΔy 远低于 0.05。**不是几何（y 起伏仅 0.01 m）**。

**tick 级 trace（`diag-q09b.mjs`，seam31 forward）**：

- settle 后 contact distance 0.079 → 用 ~50 tick 一路涨到 **0.110**（= 0.03+0.08 上限）→ tick 54 `_manifold` 被清空 → tick 55–56 grounded=false → tick 56 重新接触 0.108 → 之后每 **~8 tick 一次**（0.307 m 间距）掉 2 tick，直到窗口结束。
- ungrounded tick 序号 seam31 fwd = `[55,56,63,64,71,72,79,80,87,88,96,97]`；seam32 fwd = `[55,56,63,64,71,72,80,81,88,89,96,97]`。
- 每次掉线 y 掉 0.0027 m（=9.81·(1/60)²），所以 `maxTickΔy=0.0027`。
- **推翻 QA 状态里的「boundary 短站 ds 0.19–0.21 附近闪断」猜想**：ungrounded 是**整个 4 m 窗口内的周期现象**（并不落在 boundary 插值行 6116.789 / 6118.995），且 KCT 一改就两个窗口全好。

**已验证的修法**：`src/game/playerController.ts:61` 的 `this.controller.keepContactTolerance = 0.08` 改为 **0.12**：

| | baseline 0.08 | 0.12 |
|---|---:|---:|
| full seam forward ungrounded | 24 / 7,299 | **0 / 7,299** |
| full seam forward 失败 fixture | 2 | **0** |
| street / stairs forward ungrounded | 0 | 0 |
| full reverse ungrounded（附） | 4105 / 7180 | 3759 / 7176 |

- 0.12 是「最小够用」的取值（0.10 时 seam32 reverse 仍有 4 ungrounded；0.12 全清；0.15 亦可，但离默认更远）。
- 另一条等价路径：`keepDistance 0.05` 也可把两处 forward 清 0（0.03→0.05）；会更贴地、影响面更大，不首选。
- **代价 / 待验证**：`keepContactTolerance` 是 Babylon character controller 的全局支撑探测余量（+4 cm）→ 改完必须重跑 Q08（push/capsule）、Q09 全部、portal、stairs、e2e/smoke 与 B1 相关 gate；本报告只在 Node 复现了 seams，未替 owner 做完整回归。

### 3.3 Q09-S1 — stairs sections 0/3：只修 rail 不够（fold 也卡），down 归 Q09-R1

**baseline（all proxies，Node 复现，与 QA 数完全一致）**：

| section | up | down |
|---|---|---|
| man-shibapan | 6,295 tick · grounded 0.9936 · reached ✔ | 5,615 · 0.1758 · reached ✔ |
| bujinbuman-shibapan | 4,061 · 0.9409 · **stuck@8589** | 3,915 · 0.2330 · **stuck@8595.25** |
| jin-shibapan | 4,337 · 0.9537 · **stuck@8860.25** | 3,900 · 0.1456 · reached ✔ |

**R1 后（9459335d…）实测**：bujinbuman down 已 reached（6,718 tick, .1618）；jin up 4,350 tick / .9857 / 仍 stuck@8860.5；bujinbuman up 4,061 / .9409 / 仍 stuck@8589；man 不变。`down_not_reached`/`down_stuck` 清零。**与下表的 no-rail 预测逐项一致 → up-stuck 仍是 fold。**

**内存诊断：把 stairs 的 360 个 rail proxy 全去掉后（`diag-q09-stairs.mjs`，不改文件）**：

| section | no-rail | 结论 |
|---|---|---|
| man up / down | 0.9936 reach / 0.1758 reach | 不变 |
| **bujinbuman up** | **0.9409 · 仍 stuck@8589（4,061 tick）** | **rail 不是 cause** |
| bujinbuman down | 0.1617 · **reached（6,718 tick）** | 它的 down-stuck 是 rail 造成 |
| **jin up** | **0.9858 · 仍 stuck@8860.75（4,379 tick）** | **rail 不是（唯一）cause** |
| jin down | 0.1477 reach | 归 Q09-R1 |

**卡死时的 manifold（no-rail）**：

- bujinbuman up @8589：接触法线 `(0.44, 0, 0.90)`（ny=0，竖直墙）的证据点在 **stairs-05 ramp 的 row s≈8592.3**（`quadDist` 大的 fold 腿）上；另有 8589.1 的 ramp 接触。→ 是 **Q05-G1b 的 fold 腿**挡住 capsule。
- jin up @8860.75：两个接触都落在 **stairs-10 ramp** 的 row s≈8860.7–8861.4（对应 fold 簇 8858.75–8860.5 / 8866.25–8868.5），其中一个三角面法线朝下 `(−0.07,−0.99,0.09)`（折返扭成倒面）。→ 同属 **Q05-G1b**。
- no-rail + KCT 0.12：bujinbuman up 仍 stuck@8589（0.9239）、jin up 仍 stuck@8860.75（0.9863）→ 调 tolerance 也救不了 stairs up。

**结论**：`Q09-S1` = `Q05-R1`（rail）+ `Q05-G1b`（fold）两个**都要修** + down 的 grounded 归 `Q09-R1` 的 waiver。**task-45 只修 rail 不会让 Q09 stairs 变绿**；要提醒 lead/owner 别在 rail 修完后就宣称 stairs pass。

### 3.4 W1（full seam 7234.78）与 hongmen clamp

- seam full-037→038 s=7234.784161：forward grounded 149/149，crossSeamΔy=0.0178，window 0.0208。reverse 18/103=0.1748（Q09-R1），crossSeamΔy=**0.049 ≤ 0.05**（过），但 `seamWindowMaxDeltaY=0.0545`（WARN）。0.0572 的 maxTickΔy 来自 reverse 掉线后自由落体那 1 tick。
- **contract §9.7 的字面判据是「跨缝相邻 tick 的 |Δy| ≤ 0.05 m」→ 0.049 过。** `seamWindowMaxDeltaY`（±0.5 m 窗口）是 QA 自己加的监视项，不是合同判据。**推荐：保留 WARN，不算 fail；不改判据**。若 owner 要按窗口严格读，则它是 1 个新 FAIL（+ waiver 或修），不建议临时改合同口径。
- 门洞：hongmen-arch sRange 到 route.sMax=1897.5，没有「sRange 外 2 m」→ target clamp 到 sMax−0.15（2 个 fixture `targetClamped=true`），QA 已注记；forward 104 tick 过；reverse grounded 0.27 归 Q09-R1。无动作。

---

## 4. 可执行变更清单（按优先级；全部待 lead/owner 签）

### 4.1 Owner 写进 `docs/gates/B2-owner-decisions.md`（+ `docs/gates/B.md` 引用）

1. **Q05-G1a waiver**（文案见 §2.3）：Q-05 pass 条件 = `nonGroundHits==0 && farGround==0 && groundFold==0`，`groundSelfLocal` 报数不算 blocker。
2. **Q09-R1 waiver**（文案见 §3.1）：grounded 阈值按方向；down leg 改判 reached/no-stuck/no-fall/Δy。
3. **W1 注记**：window 指标是 WARN，不改为 fail（contract 判据为 crossing tick = 0.049 ≤0.05）。
4. 把 `keepContactTolerance=0.12` 的 controller 改动记成 owner-approved controller fix（或记为 task-47 的修）。

### 4.2 QA 报告 / harness 的「判定调整」（不改阈值；不静默过滤）

- Q-05：保留 `hits=768`、`bySemantic`、`groundHitClasses`、`minHeadroomM=0.0201` 原样；新增按 `hit.triangleIndex` 的 `groundSelfLocal`（quadDist≤1）与 `groundFold`（quadDist≥2）计数、最差位置；pass 条件按 owner decision 改成「blocking = nonGround + fold + farGround = 0」。**不要**改 `sameStation/localFold` 语义冒充通过。
- Q-09：`q09.seams.aggregate` 已分 `forwardGroundedRatio` / `reverseGroundedRatio`，也可照此把 pass 判据按方向拆：forward 仍 0.99，reverse grounded 只记录；portal/stairs 同样。额外保留 `crossSeamDeltaY`、stuck/fall/reached 作 hard 判据。
- 不能动：§9.3 阈值 2.0 / 0.02 / 步长 0.25 / 7 列；§9.7 0.99 / 0.95 / 0.05 / stuck 5 s / fall 0.75。

### 4.3 Controller（Q09-F1）

- `src/game/playerController.ts:61`：`this.controller.keepContactTolerance = 0.08` → **`0.12`**（1 行）。
- 回归：`npm run b2:qa`（Q08 push、Q09 全部）、e2e/smoke、B1 gate（如果仍认）。**若回归发现 Q08 push 偏移变差，可回退改 waiver 这两条 forward**（并记录同因）。
- 后续（不阻塞 B2）：真正的下坡 support 问题（Q09-R1）另开 controller task：落地 snap / grounded 滞回（coyote）；本报告不建议在 B2 签收前做。

### 4.4 Source geometry（Q05-G1b）

- 先修 **stairs-05 8588.5–8595.0** 与 **stairs-10 8858.75–8872**（Q09 up 卡死 blocker）；再修 street-b 1797.85–1808.6 + street-c 1873.35–1873.6；其余 stairs fold 同理。
- 首选中心线 heading 平滑/重采样（减小 1 m 内 60–95° 的转角）；整 cell 收窄 lats 证明不够；改后 rebake + 重跑 Q04/Q05/Q07/Q09 + contentHash 更新 + 新 decision。
- 若 owner 只能接受最小改动：至少修 above two stair clusters；其余 fold 可并入 Q05-G1b 的 waiver（记录 WARN 与清单位置），但**不能**连 stairs up blocker 也 waive。

### 4.5 重跑顺序（建议）

1. task-45 rail 已落地 ✓（9459335d…，§7）；2. controller 0.12；3. `npm run b2:qa` 全量重跑（写新 `test-results/b2-collider-qa.json` → 拷 evidence）；4. validator/静态 QA 复核（Q-04/Q-07/Q-10 不应受这些改动影响 —— fold 改动会改 contentHash，要重算全部）；5. 把新读数与 disposition 对照后，lead 再决定 B2 签收。

---

## 5. 未验证 / 风险 / 不宣称

- 本报告是**只读归因**：未改代码、数据、QA gate；不是 waiver 记录；**不宣称 B2 通过**。采纳后仍需 owner 签字 + 重跑。
- 复算 758/762（street exact 109/109；stairs 328/331；full 321/322）；数字差来自 Havok 近起点浮点/容差，类别与结论稳定。
- KCT=0.12 只在 Node 复现的 seams 上验证（24→0 ungrounded）；未替 owner 跑 Q08/push/portal、浏览器 QA、e2e、B1 gate（需按 4.3 回归）。
- fold 修法没有在本报告内实现（只做了 lats 收窄的反证模拟）；实际修复需 B1/W1 评估（会改 contentHash）。
- 本报告不提出、也不应该：改阈值 2.0/0.02/0.99/0.95、删 `hits`、把 ground fold 叫「farGround」、静默过滤 ground 命中。

## 6. 证据索引

- QA：`evidence/b2-collider-qa.json`（q05 / q09 / warnings）；`test-results/b2-collider-qa.json` 同读数。
- QA 文字：`docs/plans/B2-qa-status.md` §4–§6；contract：`docs/plans/B2-collision-contract.md` §9.0/§9.3/§9.7。
- Q05 分类代码：`src/qa/b2ColliderFixture.ts:349–374`（`hitTriRowDeltaS` 的 ds<0.01 / <20 / else 三分）。
- 本报告复算脚本（临时目录，不在交付物内）：`.tmp/b2-residual/analyze-q05.mjs` → `.tmp/b2-residual/q05-reclassify.json`；`.tmp/b2-residual/diag-q09.mjs`、`diag-q09b.mjs`、`diag-q09-all.mjs`、`diag-q09-kctbig.mjs`、`diag-q09-rev.mjs`、`diag-q09-stairs.mjs`、`diag-stuck3.mjs`。
- B1 下坡证据：`evidence/b-full-route-walk-extras.json`（grounded/ungrounded 汇总）+ `evidence/b-full-route-walk-trace.json.gz`（522,774 tick；字段 tick,t,s,x,y,z,lateral,grounded,speed,cell）。
- PlayerController：`src/game/playerController.ts:61`（keepContactTolerance 0.08）、`:79–81`（checkSupport → grounded）；Babylon：`node_modules/@babylonjs/core/Physics/v2/characterController.js:1101–1154`（checkSupport 的 UNSUPPORTED 判定）、`:356–445`（_updateManifold 无 start hit 即清 manifold）。

---

## 7. task-45（Q05-R1）落地后的复核 — contentHash 9459335dd5ce9a7b（21:29）

> 新快照：`public/data/world.v2.b2.json` contentHash **9459335dd5ce9a7b**，sha256 e80bc907…，391,265 B；collision 1,525,988 B；`evidence/b2-collider-qa.json` 已刷新（547,381 B）。来源：`docs/plans/B2-qa-status.md` §8、`evidence/b2-q05-r1-fix.json`。

**ground 几何完全没变 → §2 的分类原样适用于新快照**：逐 doc 对比 80 cells 的 `semantic:ground` proxies，**80/80 逐 JSON 相等**（只有 3 个 stairs cell 的 rail 变化：10 条 rail band-clip、360→360 条）。重跑 `analyze-q05.mjs`（9459 快照）结果与 0ec51 完全一致：758（street 109 / stairs 328 / full 321）· local 545 · fold 213 · sameRamp 758。

**Q-05（after）**：`hits 768→762`；`bySemantic = {ground:762, rail:0}`；`groundHitClasses = {sameStation:9, localFold:753, farGround:0}`（未变）；`minHeadroomM=0.0201`；`minBlockingHeadroomM=2.0`（无 blocking hit）；`nonGroundHits=[]`；**仍 FAIL**（literal：ground 762）。

**Q-09（after）**：仍 **9/90**；reasons = `reverse_grounded_below_0.99:78`, `forward_grounded_below_0.99:2`, `down_grounded_below_0.95:3`, `up_not_reached:2`, `up_stuck:2`, `up_grounded_below_0.95:1`（R1 前的 `down_not_reached:1`, `down_stuck:1` 已清零）。

- bujinbuman **down**：stuck@8595.25 → **reached**（6,718 tick, .1618） → 这个 down-stuck 确实是 rail 造成（与 §3.3 no-rail 预测一致）。
- **bujinbuman up：仍 stuck@8589**（4,061 tick, .9409）—— 与 R1 前相同。
- **jin up：4,350 tick, .9857, 仍 stuck@8860.5**（R1 前 4,337 / .9537 / 8860.25）—— grounded 已过 .95，但**仍不 reached**。
- man up/down 不变；jin down .1477。

**结论**：R1 只修掉 rail（Q-05 的 blocking 一半、Q-09 的 bujinbuman down）；**Q09-S1 的 up-stuck 仍是 Q05-G1b fold**（`B2-qa-status.md` §8.3 的 no-rail 控制实验与我们 §3.3 的独立 no-rail 诊断同结论）。R1 后 residual 清单 = **Q05-G1a/G1b + Q09-R1 + Q09-F1 + Q09-S1(up fold)**；§0 的推荐裁决不变。

