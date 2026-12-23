# B2 owner decisions — 2026-12-19（用户授权 lead 裁决 D-01..D-15）

> 授权：用户授权 lead 决定 B2 的 D-01..D-15 未决项；lead 于 2026-12-19 确认本记录（"按 D-04 waiver 与 D-01..15 默认写 B2-owner-decisions.md"）。
> 记录：b2-d02-fix（task-42）按 lead 指示落盘；B2 签收行由 lead 追加到 `docs/gates/B.md`。
> 依据：`docs/plans/B2-adoption-plan.md` §10（D-01..D-15 默认建议）、`docs/plans/B2-collision-contract.md`。
> 本文件只记录 owner 决策/waiver，不等于 B2/B 门通过；QA 结果与 S1–S10 状态仍以报告为准。

## 0. 结论摘要

- **D-04：ACCEPT owner waiver（暂缓优化 / deferred）** — stairs 319,126 B > 232,891 B（1.370×，+86,235 B）；记录为 over-budget，**不得**改预算/阈值或写 budget PASS；rail 不挪回运行时、sourceRef/decisionIds 不删。
- **D-01..D-03、D-05..D-15：按 B2-adoption-plan §10 的默认建议接受 / 已实施**（逐条见 §2）。
- D-02 的源级修复（street 尾 0.9 m）已按本记录实施：见 §3 与 `docs/plans/B2-adoption-status.md` §8。

- **Q05-G1a / Q09-R1（task-49）：ACCEPT owner-delegated waiver** — Q-05 余下 375 ground self-local 保留 hits（street 59 fold 已源级修 → 0）；Q-09 方向化 grounded（77 = 74 reverse + 3 down）。QA waiver-aware `pass=true`、`literalPass=false`。详见 §5。

## 1. D-04 — stairs 预算 waiver（ACCEPT，优化暂缓）

### 1.1 事实（staged world contentHash `0ec51dc66d802414`，D-02 后）

| route | collision bytes | contract budget (§8.6) | ratio | within budget |
|---|---:|---:|---:|---|
| street | 213,050 | 621,639 | 0.343× | PASS |
| **stairs** | **319,126** | **232,891** | **1.370×** | **OVER (+86,235 B)** |
| full | 993,268 | 1,571,617 | 0.632× | PASS |
| single cell max | 103,961 (street-b) | 250,000 | 0.416× | PASS |

- 超预算原因：`B2-collision-contract §8.5` 要求把原先由运行时 `src/game/stairsWorld.ts` 生成的 **360 个 stairs guardrail rail**（180 对，11 cells：stairs-00..09 各 34、stairs-10 20）搬入 collider-proxy-v1 文档。旧运行时 rails 0 文档字节 → 旧 stairs collision 155,261 B；搬入后 319,126 B（对合同预算 1.370×，对旧 155,261 B = 2.055×）。这是「guard-wall 从代码搬进数据」的一次性结构增项，不是几何/碰撞错误，也不是可删的冗余。
- stairs 文档组成：11 ramp + 360 rail = 371 proxies；rails 的 sourceRef = `stairs-guardrail-design` + `b2-stairs-guardrail-candidate` + 逐 rail notes（候选设计，非 measured）。

### 1.2 Owner decision（accepted 2026-12-19）

1. **接受 D-04 waiver**：stairs 预算 232,891 B 视为 **不达标，over-budget**；QA/报告必须写出 over-budget、ratio 1.370×、`waiver: 'D-04'`。**不得**修改预算数字或阈值，**不得**把 stairs 写成 within budget / budget PASS。
2. **优化暂缓（deferred，B2 之后 / C / B6 再评估）**：本阶段不做 rail 合并/压缩，不精简 sourceRef/notes，不把 rail 挪回运行时。
3. **保留 provenance**：`b2-stairs-guardrail-candidate` decision 与 `stairs-guardrail-design` source、逐 rail sourceRef/decisionIds/notes 原样保留；以 source-derived rail artwork/collision 替换是 C 阶段事项（candidate → 待 field validation）。
4. **Waiver 范围**：仅 stairs route 的 232,891 B 合同预算。不豁免单 cell 250,000 B 上限（当前最大 103,961 已过）、不豁免 street/full 预算、不豁免 Q-01..Q-10 任何阈值/断言。
5. **复审条件**：C 阶段出现 source-derived rail 设计或合并方案时重估；若 stairs rail 数量/字节再变，waiver 需重新确认。

**可引用 waiver 文案（给 QA / gate）**

> **D-04 owner waiver** (accepted 2026-12-19; user-authorized lead): stairs collision bytes 319,126 B exceed the 232,891 B contract budget by 86,235 B (1.370×). Cause: contract §8.5 moved the 360 stairs guardrail boxes (180 pairs, 11 cells) from runtime code into collider-proxy documents (155,261 → 319,126 B). Accepted as a recorded over-budget waiver; optimization **deferred** to C/B6; rails stay in data, sourceRef/decisionIds kept, budgets/thresholds unchanged. This is NOT a budget PASS.

## 2. D-01..D-15 逐条裁决 / 现状

| ID | 问题 | 裁决（2026-12-19，lead / 用户授权） | 落点 / 现状 |
|---|---|---|---|
| D-01 | full 旧运行时 5,836 个 guard walls | 取默认 **(a)**：按契约 full 不造 rail；QA 记「5,836 → 0」并说明；B6 再补（若 B1 走测需要再议 b）。 | full rail = 0；旧 runtime guard wall 移除；W1 已实施（D-01a）。 |
| D-02 | street 尾 0.9 m 缺口 | **源级补 lane 到 1897.5**：在 hairpin-chord 末站沿末 tangent 线性延 0.9 m（designed candidate）；保持 sMax=1897.5 / cell.s / portal 不变；不用上游 switchback 顶点。 | 已实施：`b2-street-tail-extension-candidate` + `street-tail-extension-design`；street.normalized 246 行；Q-04 全 PASS。详见 §3。 |
| D-03 | Q-07e 作用域 + 边界站豁免 | 按契约：Q-07e 仅 `stair-ramp`；Q-07h 豁免 stair ramp 首/末边界站（sLo/sHi）；QA 报告单列。 | W2 已实施：stairRamps 11 / pairsChecked 1685 / boundaryPairsExempted 22 / violations 0；interpolated stations 20。 |
| D-04 | stairs 预算 319,126 B > 232,891 B | **ACCEPT waiver，优化暂缓** | 见 §1。 |
| D-05 | full-050 的 0.01 m 站对（B1 bypass 端点） | 按默认：**暂不修源**；报告 WARN（非 riser、非 blocking）；B1 源级去重后置。 | 未改 `data-repairs`/profile；W4 QA 记 WARN；不阻断。 |
| D-06 | stairs guardrail 来源 | 新 source `stairs-guardrail-design` + 新 decision `b2-stairs-guardrail-candidate`（不借 corridor-profile）。 | W1 已实施；source ledger + collision-design 文件在册。 |
| D-07 | `stats.colliderBodies` 新语义 | = `proxies.length`；另加 `colliderProxies`；旧值作废。 | W1 已实施（staged world cells）。 |
| D-08 | 接受 F-01（box extents ×2）行为变化 | **接受**（契约 §4.3 全尺寸定义）；必须重跑 Q-08/Q-09/e2e；不保留半尺寸兼容。 | 已按 F-01 实现；Q-08/Q-09 Havok QA 由 W4 跑（待结果）。 |
| D-09 | 契约 §7.3 文字表 vs 公式（portal 归属） | 按规范公式：street-b 2（yitianmen、kongzi）、street-c 2（tianjie、hongmen-arch）；改契约文字（W-01），不按文字违约。 | W1 已实施：portal 计数 [0,2,2]；contract 文字修正归 lead。 |
| D-10 | water/trigger `isTrigger` 方案 | 默认：mask 照设 + sensor 设 `isTrigger=true`；Q-08 实测确认；若无效再考虑 sensor 独立 registry。 | v1 water/trigger = 0 个；Q-08 待 W4 实测确认。 |
| D-11 | 是否加 Ajv 做 Q-01 | **加** ajv ^8 devDependency，真跑 2020-12 schema。 | 已装 ajv 8.20.0；Q-01 80/80 doc、0 ajvErrors、pass=true。 |
| D-12 | S4 逐步切 vs 一次切 all | 按默认推荐**逐步**（street→stairs→full）；cutover commit 仍需一个（S5 删 legacy 时）。实际 S4 执行由 lead 统一做。 | 目前仅 staged（`world.v2.b2.json`）；canonical 未切（lead 统一 S4）。 |
| D-13 | B2 签收时删旧文件/旧代码 | **不**：旧数据文件 B 门后再删；旧代码（legacyCollision/旧 builders）S5 删（回滚靠 git）。 | 已按默认：旧 collision 文件留在磁盘，仍不被 staged world 引用。 |
| D-14 | full decisionIds 的应用边界 | 用 **[sLo, sHi]**（含 overlap 区决定）；QA 独立同规则复算。 | W1 已实施：67/67 window 覆盖；44 cells 有 id / 22 baseline-only；full-033 含 overlap-only id。 |
| D-15 | hongmen-arch s/center 源不一致 | **不改源**；按 sRange 测 Q-06；notes + QA WARN；不把 s 拉到 sRange 内。 | 保留 s=1898 / sRange [1892.5,1897.5]；notes 写明；D-02 后 center xz 距 guide 末端 0.74 m（原 0.43）→ WARN，不调整源。 |

## 3. D-02 实施记录（task-42，2026-12-19）

- **问题**：street route `sMax=1897.5`、`lane.toS=1897.5`，但 `public/data/generated/street.normalized.json` 的 lane.points（1652.6 起 1 m 网格）只有 245 行、末行 `s=1896.6` → Q-04：route 21/6860、endpoint 7、street-c overlap 35 缺（contract §7.5-4）。
- **裁决**：源级延长 lane 0.9 m 到 1897.5；**不**降 sMax、不改 cell.s / portal sRange、**不**用上游 `hongmen-centerline.json` 的 1897.5 点（[-258.77,243,-1778.61] 是 switchback 顶点，与 chord 末站夹角 55°，会造急弯）。
- **方法**（design-level candidate，**不是 surveyed data**）：
  - 末站 1896.6 = `[-258.293, 242.824, -1777.816]`，末 tangent `[-0.9975552360077301, -0.06988240918544443]`（= ADR 0002 hairpin chord 方向）。
  - 追加行：`[1897.5, -259.190799712, 242.952127273, -1777.878894168, -0.9975552360077301, -0.06988240918544443]`；y 用末段斜率 0.142363636/m → 8.102°；s 步 0.9。
  - 实测：新段 7 列 × 3 高度对 457 个源 collider 0 命中（min 水平净空 5.337 m，step-L-53-step-lo）。
- **登记**：
  - decision `b2-street-tail-extension-candidate`（`world-src/decisions/b2-collision.json`；appliesTo street；candidate-pending-field-validation；confidence designed；fromS 1896.6 / toS 1897.5；sourceId `street-tail-extension-design`）。
  - source `street-tail-extension-design`（`world-src/sources.json`，role collision-design）→ 文件 `world-src/collision-design/street-tail-extension.json`（公式、坐标、拒绝的备选、检查）。
  - `street.normalized.json` `repairs` 追加同名条目（+1）；street-c ground ramp `sourceRef.decisionIds = ['b2-street-tail-extension-candidate','hairpin-chord-candidate']`（其余 street cell 不变）。
- **结果**（staged world contentHash `0ec51dc66d802414`）：
  - street.normalized.json：270,148 B（原 269,546），sha `b17e72910e68eea4…`，246 行；street-c doc 30,464 B，sha16 `c5c3c936c8194080`（street-a/b 仍 `6e7d97ed25a4882e`/`7d4de8777193c572`，与 candidate 逐字节同）。
  - street collision bytes 213,050（原 212,887）；total 1,525,444（原 1,525,281）；proxies 897、portals 4 不变。
  - **Q-04**：street routeCoverage 6860 samples / 0 missing；overlap 7028 / 0 missing；endpoint 7→0；seam max Δy 0；**street/stairs/full 全 PASS**。
  - validator `--qa`：80/80 valid、0 err、0 warn；q07f pairs 13,685（+1），max 36.493° 不变；ajv 80/80。
  - 两次连续 stage bake 全等（80 docs sha + contentHash + files）→ `evidence/b2-d02-determinism.json`。
- **留待 lead 统一处理（不重冻）**：canonical `world.v2.json` 仍 `bc7b79a8…`，其 street.guide 仍指旧 269,546 B / `6eb58d20…` → 默认 validate-world 现报 guide 2 条；`route-stations.json` street-normalized sha 旧；B1 ledger inputs.final 待重冻。待 b2-v1-validator 落地后由 lead 做 S4 canonical rebuild + route-stations update + ledger re-freeze。
- **证据**：`evidence/b2-d02-q04-audit.json`、`evidence/b2-d02-determinism.json`、`evidence/b2-d02-report.json`（hash 清单 + 需重算项）。

## 4. 不宣称

- 本文件不是 B2 通过 / B 门通过 / 10.4 km 可走；不表示 Q-05/Q-06/Q-08/Q-09 已跑；不把 candidate 数据（含 D-02 的 0.9 m 延长）称为 measured。

## 5. B2 QA closure — owner-delegated waivers Q05-G1a / Q09-R1 + Q05-G1b street fold fix（task-49，2026-12-19）

> 授权：用户授权 lead 裁决 B2 未决项（见文首）；lead 于 2026-12-19 以 delegated owner 身份记录本节两条 **owner-delegated waiver**，并选定「Q05-G1b street fold 源级修，不 waive」。
> 快照：staged `public/data/world.v2.b2.json` contentHash **9ee23d194051617a**（sha256 0d5973f9…，396,418 B；collision 1,540,628 B / 897 proxies / 4 portals）。前一快照 3671fb4bea54fc51 的 QA 读数保留在 `evidence/b2-collider-qa-pre-closure-3671.json`。**未切 canonical**（world.v2.json sha 4a950e86… 未变）。
> 依据：`docs/plans/B2-residual-disposition.md` §2.3 / §2.4 / §3.1 / §4.1；`docs/plans/B2-qa-status.md` §10–§11。
> 口径：以下为 **waiver**（判定按 waiver-aware 语义），**不是**「字面通过」：`hits=375`、grounded 百分比等原数字必须原样保留；不得写成 0 命中 / 字面 PASS。

### 5.1 Q05-G1a — ground self-local hits（ACCEPT，owner-delegated waiver）

**Q05-G1a — ACCEPTED owner-delegated waiver.**

- **事实（world 9ee23…，street fold 已源级修，见 §5.4）**：Q-05 `hits=375`，全部 `semantic=ground`（solid/rail/door/water/trigger=0，`nonGroundHits=[]`，`blockingOnlyPass=true`）；`groundHitClasses={sameStation:3, localFold:372, farGround:0, unknown:0}`（legacy 桶名，保留）；`minHeadroomM=0.0201`（stairs-10 s=8867.75 λ=0.75），`minBlockingHeadroomM=2.0`；by route：street 0 / stairs 53 / full 322。
- **独立分类（按 hit.triangleIndex 的 quadDist）**：375 = `groundSelfLocal` **375**（同 ground ribbon、quadDist≤1） + `groundFold` **0** + `groundFarRamp` **0** + unknown 0；`groundQuadDistHistogram={0:344, 1:30, −1:1}`；其中 8 条是 full cell overlap 区内 Havok 命中相邻 covering ramp 的同一三角面（两 ramp 的 groundY 与 triangle y 完全相同；记为 `groundCrossCellOverlapHits=8`，按 covering-ramp 归 same ribbon）。
- **来源（修前→修后）**：3671 时 484 = street 109（selfLocal 50 + **fold 59**，Q05-G1b）+ stairs 53 + full 322。59 条 street fold 已按 §5.4 **源级修复**（不 waive）；修后 street 0 命中。Q05-G1a 只覆盖余下 375 条 self-local。
- **裁决（ACCEPT，owner-delegated waiver）**：Q-05 的 blocker 判据改为 `nonGroundHits==0 && groundFold==0 && farGround==0 && groundUnknown==0`；`groundSelfLocal`（same ribbon，quadDist≤1）**保留计数并报告（含最差位置）**，**不作为** Q-05 blocker；**不得**删除 `hits`、不得改写 `groundHitClasses` 的 legacy 语义、不得改阈值 2.0 / 0.02 / 0.25 / 7 列。
- **报告字段**：`q05.hits=375` 原样；`groundSelfLocalHits=375`、`groundFoldHits=0`、`groundFarRampHits=0`、`groundUnknownHits=0`、`groundQuadDistHistogram`、`groundCrossCellOverlapHits=8`、`groundSelfLocalWorst`；`q05.literalPass=false`、`q05.waived=true`、`q05.waiver.id='Q05-G1a'`、`q05.pass=true`（waiver-aware）。**不得**称 Q-05 字面零命中。
- **复审条件**：若未来 `groundFold>0` / `farGround>0` / `nonGround>0` / 分类不完整，waiver 不适用，Q-05 仍红。C 阶段做源级平滑时重估。

### 5.2 Q09-R1 — directional grounded（ACCEPT，owner-delegated waiver）

**Q09-R1 — ACCEPTED owner-delegated waiver.**

- **事实（world 9ee23…）**：Q-09 字面 `passCount=13/90`；失败 77 个 fixture 全部是**方向性 grounded**：`reverse_grounded_below_0.99` 74（seam reverse）+ `down_grounded_below_0.95` 3（3 段 stairs down）。全部 `reached=true`、`stuck=false`、`fall=false`；seam reverse `crossSeamDeltaY ≤0.05`（max 0.0436）；portal reverse `maxTickDeltaY ≤0.05`（max 0.0245）；无 not-reached/stuck/fall。stairs up 3/3 literal pass（含 reach 边界修后的 jin-shibapan：4854 ticks，grounded 0.9845，reached@8890.1）。
- **依据**：B1 全路线 trace 中 99,805/99,805 个 dy<0 tick 均被既有 `PlayerController.checkSupport` 判 UNSUPPORTED（`B2-residual-disposition.md` §3.1）——这是既有 controller 语义，不是 B2 碰撞几何。
- **裁决（ACCEPT，owner-delegated waiver）**：grounded 占比阈值只对 **forward / 上坡** leg 生效（seam/portal forward ≥0.99；stairs up ≥0.95）。**下坡 leg**（seam reverse、portal reverse、stairs down）改用：`reached=true`、`stuck=false`、`fall=false`；seam reverse 仍须 `crossSeamDeltaY ≤0.05`、portal reverse 仍须 `maxTickDeltaY ≤0.05`（现有判据，双向一致）；stairs down 不新增 Δy 判据（原 QA 对 down 无 Δy 判据），stairs up 的 `maxNegativeDeltaY ≤0.05` 不变。**grounded 占比原样报告（informational），不作 pass/fail 判据**；不得把 grounded 比例写成 1 或删掉。
- **报告字段**：`q09.passCount=13`（literal 原样）、`q09.reasonsHistogram` 原样（74+3）；新增 `q09.waiverAware.passCount=90`、`waivedFixtureCount=77`、`waivedReasonHistogram`、`waivedFixtureIds`；`q09.literalPass=false`、`q09.waived=true`、`q09.waiver.id='Q09-R1'`、`q09.pass=true`（waiver-aware）。
- **复审条件**：若任一下坡 leg 出现 reached=false / stuck / fall / Δy 超限，waiver 不适用，Q-09 仍红。真正的 controller 修法（落地 snap / grounded 滞回）留作后续 controller task，不阻塞 B2。
- 注：street fold 源级修（§5.4）改变了 street ramp 的三角化表面（中心线 xz 未动），Q-09 street reverse grounded 0.6756→0.6667（seam 0.6937/0.6404）；仍 <0.99 属 Q09-R1，waiver 判据不受影响；forward 仍 1.0、crossSeamΔy ≤0.0054。

### 5.3 QA reach 边界修复（非 waiver、不涉及阈值）

- 现象：`buildPath` 的 0.25 m 网格末位是 8890.0，而 `stairSections[2].toM = route.sMax = 8890.1`；`leg()` reach 判据 `now.s >= toS − 0.05` 的阈值 8890.05 在网格上不可达 → jin-shibapan up 走到 8890.0 后 `up_not_reached` + `up_stuck`（`B2-qa-status.md` §10.4）。
- 修法（**QA harness 采样边界，不是阈值**）：`buildPath` 末尾追加 `route.sMax` 的端点样本（仅 1 个）；0.05 m reach 容差、0.25 m 采样网格、7 列、阈值全部未改；Q-05 射线网格未改。
- 结果：stairs `upPassCount` 2→**3**；jin-shibapan up 4854 ticks / grounded 0.9845 / reached，endS=8890.1；`up_not_reached` / `up_stuck` 1→0。literal reasons 只剩 74 reverse + 3 down = **77**（全部 Q09-R1 类）。

### 5.4 Q05-G1b — street fold 源级修复（task-49，不 waive；lead 选 C）

- **问题**：task-47 只修了 stairs；（9459→3671 只有 11 个 stairs doc 变，street 未动）。3671 上独立 quadDist 复算：street 109 = local 50 + **fold 59**（quadDist 2:43, 3:16；5 簇：street-b 1797.85–1798.6 / 1800.85–1802.6 / 1804.35–1805.6 / 1807.35–1808.6；street-c 1873.35–1873.6；clearance 0.021–0.125 m）。按 residual §2.4 必须修，不 waive。
- **根因**：street-b 是 1 m 间距急折（四次 ~90°：94.5°@1800.6、67.9°@1804.6、66.5°@1807.6、89.3°@1810.6）；street-c 在 1874.6 转 64.0°；ribbon 宽 5.4 m（lats [-2.7,0,2.7]）→ per-row 切线分段恒定 → 截面互相扫过。
- **修法**（**只改 tx,tz**）：`scripts/collision-proxy-bake.mjs` 的 `applyStreetFoldMitigation()` 对 street lane points 两个窗口做**局部切线场平滑**（chord over ±10 lane points）：street-b s 1790.6–1820.6（31 点）、street-c s 1864.6–1884.6（21 点）；tx,tz 6 位；**x,y,z,s,lats,dys,row count 全未动**（bake assert）。设计账本 `world-src/collision-design/street-fold-mitigation.json`（decisionId `b2-street-fold-mitigation-candidate`，revision `Q05-G1b-street`）；`world-src/decisions/b2-collision.json` +decision；street-b/c ramp `sourceRef.decisionIds` 加该 id；`build-world.mjs` b2InputRels 加设计文件。
- **结果**：解析复算 street Q-05 hits **109→0**（fold 59→0，local 50→0）；Havok QA street **hits=0**（6,860 samples，min 2.0）；Q-05 total 484→**375**（stairs 53 + full 322，全 selfLocal）。Q-04/Q-06 measured/Q-07 逐项同修前（Q-04 seam 0 / 0.03 / 1.13e-10；Q-06 measured 4/4 同值；Q-07 36.493°）；Q-10 pass（street bytes 213,050→213,779=+729；determinism 重新绑定 9ee23…）；Q-09 见 §5.2 注。
- **确定性**：两次 stage bake → 80/80 doc sha 相等；contentHash **9ee23d194051617a** ×2；staged sha256 0d5973f9… ×2；只 street-b/street-c 两个 doc 变（78/80 与 3671 逐字节相同）；canonical 4a950e86… 未动。证据：`evidence/b2-street-fold-determinism.json`、`evidence/b2-w1-determinism.json`。

### 5.5 复核证据

- 报告：`test-results/b2-collider-qa.json` / `evidence/b2-collider-qa.json`（pass=true，literalPass=false，failures=0，warnings=5）、`evidence/b2-collider-physics.json`、`evidence/b2-collider-validation.json`、`evidence/b2-qa-closure.json`。
- 前态快照：`evidence/b2-collider-qa-pre-closure-3671.json`（pass=false，hits=484，13/90，up_not_reached 1，up_stuck 1）。
- 负对照：`evidence/b2-qa-closure-nowaiver-control.json`（`--no-waivers`：照旧 pass=false，failures=[Q-05,Q-09]）。
- `docs/plans/B2-qa-status.md` §11（task-49 closure 状态 / 读数 / 复跑命令）。
