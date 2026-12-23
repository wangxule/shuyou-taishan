# B1 台阶 QA — candidate bypass 删台阶独立核查（task-17）

- 作者：b1-stairs-qa　｜　日期：2026-12-19　｜　任务：task-17
- 范围：**只读核查 + 报告**。新增 `scripts/audit-stairs-qa.mjs` 与本文件；**未改** build-world / decisions / full-profile / world.v2（避免与 task-16 弧长重参数化冲突）。
- 当前快照：**post-arc（17:30:30Z b1-arc-reparam 重建后）**；快照 hash 见 §1.1。
- 判定：**台阶 QA FAIL；B1 仍未通过。** after-bypass=0、双向走通**不能**覆盖本条。

---

## 0. 一页结论

| 指标 | raw `public/data/corridor/profile.json` | full candidate `public/data/generated/full-profile.json` | 变化 |
|---|---:|---:|---:|
| 行数 rows | 13,042 | 11,700 | −1,342 |
| distinct step（`(zoneIdx, stepIdx)`，stepIdx>=0，含第 0 阶） | **1,633** | **826** | **−807（−49.4%）** |
| `stepIdx>0` 行 | 3,260 | 1,643 | −1,617 |
| `riser==1` 行 | 1,634（in-step 1,633 + 尾部边界 1 行） | 824 | −810 |
| `stepIdx>=0` 行 | 3,266（全是真台阶行） | 4,541＝真台阶 1,647 + **污染 2,894** | 真台阶行 −1,619 |
| 完整 step（2 行 / 1 riser） | 1,633 | 821 | −812 |
| **仅剩 1 行的 partial step** | 0 | **5** | +5 |
| `stairSections.steps` 声明 | 1,633（= arrays，一致） | **仍写 1,633** | arrays 实有 826 → **元数据与 arrays 不一致（+807 stale）** |
| after-bypass flagged（旁证） | — | **0 / 0 zones** | 与台阶 QA 无关，不能相抵 |

**根因**：3 条仍为 `candidate-pending-field-validation` 的 `fullBypasses` 窗口把窗口内**所有** raw 行（含 stair rows）整段 splice 掉，再插入 `Math.round(toS−fromS)+1` 条 1 m/s 直弦坡道行，且这些行被写成 `stepIdx:0, zoneIdx:0, riser:0`（`build-world.mjs` L457–466）。三条窗口互不重叠，正好覆盖全部 807 个丢失 step：

| 受影响的 active bypass | source-s 窗口 | 丢 stepIdx | 丢 distinct steps | 行 前→后（净） |
|---|---|---:|---:|---:|
| `b1-8588-stairs-bypass` | 8573.6–8658.4 | 1:297–541 | 245 | 492→86（−406） |
| `b1-8682-small-bypass` | 8660.8–8774.8 | 1:550–766；2:0–119 | 337 | 676→115（−561） |
| `b1-8871-stairs-bypass` | 8816.5–8939.1 | 2:248–472 | 225 | 500→124（−376） |
| **合计** | | | **807** | 1,668→325（−1,343） |

- 按 `stairSections` 分：**慢十八盘 393→393（0）**；**不紧不慢又十八盘 767→305（−462，−60.2%）**；**紧十八盘 473→128（−345，−72.9%）**。慢十八盘完整，损失全在后两段。
- 另有 5 个边界 step 只剩 1 行（1:296、1:542、1:549、2:120、2:247）；全部来自窗口端点把 step 切成两半（见 §3.1）。
- 唯一在楼梯区内的其它 active 编辑是 `b1-8356-stairs-centerline-smooth`：34 行 / 18 step 全保留，只改 x/z（30/34 行，max 0.619 m）。**不是 culprit**（§2.3）。
- 修复/处置选项（**修复优先**，§5）：**R1** 保台阶 re-drape 8588 可行（1:1 恢复 245 步，Q-07b run≥0.30 全过）；8682/8871 的 chord 比原路径短，需要 re-quantize 或缺口让步——不存在一键直达的全恢复修复。**R2** owner waiver（需签字 + 元数据诚实化）。**R3** 直接回滚 3 条 bypass 会重开 topmost 净空/走测 blocker，不建议单独用。

---

## 1. 输入、快照与口径

### 1.1 快照（本报告全部数字绑定这一份）

| 文件 | bytes | sha256（前 16） | 备注 |
|---|---:|---|---|
| `public/data/corridor/profile.json`（raw） | 674,343 | `e3e1d6fdafa69f9e` | source-s 域，sMax 10412.2；未被动过 |
| `public/data/generated/full-profile.json`（candidate） | 1,649,654 | `b1c0a9e9ada4eb9a` | **arc-length s 域**（`arcLength.schemaVersion=arc-length-1`，sMax **8902.465**，sourceSMax 10412.2） |
| `world-src/decisions/data-repairs.json` | 23,864 | `afc5860a0be591a9` | 21 fullBypasses / 18 fullCurves / 1 fullStairSmooth |
| `scripts/build-world.mjs` | 37,018 | `c4672cd4b0a8e8a6` | 17:30 带 arc reparam 的版本 |
| `public/data/world.v2.json` | 195,411 | `6e675576575a4e63` | contentHash `59c699b8617b8a6d`，generatedAt 09:37:30.241Z |
| `world-src/route-audit/after-bypass-audit.json` | 236,178 | `3a4dc2d164132f1e` | flaggedPoints 0 / zones 0（arc 重建后） |

- 17:30:30Z 左右 **b1-arc-reparam** 完成 full s 的 arc-length 重参数化（`arrays.s` 改成累计水平距离，`stairSections.fromM/toM` 同步映射；`steps/riseM/runM` 仍是 raw 声明）；17:37:30Z 又重建一次：**full-profile sha 与 build sha 没变**（step 计数不变），world.v2 generatedAt 更新为 09:37:30.241Z、contentHash 仍 `59c699b8617b8a6d`，after-bypass 重生成（flagged 0 不变）。**step 结构计数在重参数化前后完全一致**：17:22 的 pre-arc 快照（full sha `163a0a69…`，sMax 10412.2）同样 826 distinct / 1,643 stepIdx>0 / 824 riser / 4,541 stepIdx>=0。 b1-arc-reparam 随后 **FINAL 确认冻结**（17:37:30 world build；17:38:36 canonical probe 后不再改 world）：最终 full sha `b1c0a9e9…`、world contentHash `59c699b8617b8a6d`，x/y/z/tx/tz/stepIdx/zoneIdx/riser 与 pre-reparam 逐值相同（未改 fullBypasses/fullStairSmooths/台阶数据）；证据 `evidence/b1-arc-reparam.json`、`evidence/b1-arc-reparam-boundaries.json`、`evidence/b1-after-bypass-audit-arc.json`、`evidence/b-full-route-probe.json`。
- 本报告之后若 arc 再动 `full-profile`，重跑 `node scripts/audit-stairs-qa.mjs` 并看 `snapshot` 段。

### 1.2 口径（canonical）

- **step** ＝ distinct `(zoneIdx, stepIdx)` 对，`stepIdx>=0`。`stepIdx=0` 是每段的第 1 阶，**计入**；这与 `stairSections[].steps`（393/767/473）一致。
- **stair row** ＝ 属于某个 raw step 的行。raw 的不变量（已断言）：每 step 恰 2 行 = 1 个 `riser==1` + 1 个 `riser==0` 踏面行，1633 个 step 全满足、0 anomaly。
- **real step（full 侧）** ＝ full 中仍有 ≥1 行、且 `(zoneIdx, stepIdx, riser, y)` 与 raw 同签名匹配的 step。**不能用 key set 判存活**：bypass 行全是 `stepIdx:0, zoneIdx:0`，会和真 `(0,0)` 混在一起。
- **lost** ＝ raw 有、full 无签名匹配行的 step key。
- **s 域**：`decisions.fullBypasses/fullCurves/fullStairSmooths` 的 `fromS/toS` 与 raw `arrays.s` 都是 **source-s**；当前 full `arrays.s` 是 **arc-length**（`stairSections.fromM/toM` 也是 arc）。本报告窗口一律给 source-s，另列由 full 实测的 arc 窗口。
- **`stepIdx>0` 口径**（gate 用的行数）与 inclusive 口径的差 = 各 zone 的 `stepIdx=0` 那一阶（raw 有 3 个，full 只剩 2 个：1:0 还在，2:0 已丢）。

### 1.3 gate 数字复核（B1-status §3.2）

| 数字 | gate 原文 | 本次复算 | 结论 |
|---|---:|---|---|
| rows 13042→11700 | ✓ | 13042→11700 | 一致 |
| 窗口行差 −406 / −561 / −376 | ✓ | 492→86 / 676→115 / 500→124 | 一致 |
| `stepIdx>0` 行 3260→1643 | ✓ | 3260→1643 | 一致 |
| distinct 按段 慢392→392、不紧不慢766→305、紧473→128；合计 1631→825（−806） | 混用口径 | **inclusive: 393→393 / 767→305 / 473→128 = 1633→826（−807）**；exclusive: 392→392 / 766→304 / 472→128 = 1630→824（−806） | gate 的 3 个 per-zone 数字有两处排除了 stepIdx=0、一处包含，合计因此 ±1 混搭；**结论（≈49% step 丢失）不变**，精确计数请改用 **1633→826（−807）** |

**建议**：gate 文档把 distinct-step 口径统一为 «`(zoneIdx, stepIdx)` 且 stepIdx>=0，含 step 0»，与 `stairSections.steps` 同口径；之后所有台阶报告沿用此定义。

---

## 2. 按 s 区 / stepIdx 的统计

### 2.1 按 `stairSections`（zoneIdx 顺序 = section 顺序，raw 已验证 s 范围逐段相等）

| section | raw source-s | full arc s（stairSections） | 实测 full stair rows arc s | raw steps | full steps | lost | lost % | lost stepIdx runs |
|---|---|---|---:|---:|---:|---:|---:|---|
| man-shibapan 慢十八盘 | 8251.5–8471.3 | 7302.05–7520.52 | 7302.05–7520.52 | 393 | 393 | 0 | 0% | — |
| bujinbuman-shibapan 不紧不慢又十八盘 | 8471.3–8735.6 | 7520.52–7769.23 | **7520.52–7702.36** | 767 | 305 | **462** | 60.2% | 297–541（245）；550–766（217） |
| jin-shibapan 紧十八盘 | 8735.6–8890.1 | 7769.23–7897.30 | **7804.44–7845.60** | 473 | 128 | **345** | 72.9% | 0–119（120）；248–472（225） |
| **合计** | 8251.5–8890.1 | 7302.05–7897.30 | 7302.05–7845.60 | **1633** | **826** | **807** | **49.4%** | |

- full 的 `stairSections.fromM/toM` 已随 arc 映射，但后两段的 toM/fromM **仍覆盖已被坡道替换的区段**（zone1 实际止于 7702.36 而 toM 7769.23；zone2 实际始于 7804.44 而 fromM 7769.23、止 7845.60 而 toM 7897.30）。
- full 的正向 stepIdx 连续段（`fullStepIdxRuns`）：慢 `[0,392]`；不紧不慢 `[0,296] + [542,549]`（两段孤岛）；紧 `[120,247]`。**不再连续**。

### 2.2 按丢失 run（source-s / stepIdx / 高差）

| zone | lost stepIdx | steps | rows | source s | Δy (m) |
|---|---|---:|---:|---|---:|
| 1 · 不紧不慢 | 297–541 | 245 | 490 | 8573.64–8658.07 | 31.67 |
| 1 · 不紧不慢 | 550–766 | 217 | 434 | 8660.82–8735.60 | 28.03 |
| 2 · 紧 | 0–119 | 120 | 240 | 8735.60–8774.80 | 18.49 |
| 2 · 紧 | 248–472 | 225 | 450 | 8816.61–8890.10 | 34.81 |

（每个 lost run 的 `rows = 2 × steps`，`riser = steps`；raw 完整。`0–119` 这段同时把 2:0（紧十八盘第 1 阶）也删掉了，zone1→zone2 的分段点落在 `b1-8682-small-bypass` 弦内部。）

### 2.3 逐个受影响 bypass（归因）

`fullBypasses` 中 active（`candidate-pending-field-validation`）且与楼梯 source-s 区间 [8251.5, 8890.1] 相交的正好 **3 条**（其余 active bypass 均不碰楼梯）。其它 active 楼梯区编辑只有 `fullStairSmooths` 1 条（保行，见下）。

**b1-8588-stairs-bypass**（8573.6→8658.4，84.8 s；弧长窗口 7622.86–7700.28，86 行）
- 窗口内 raw：492 行（全 stair 行，riser 246）。
- touched 247 distinct steps（1:296–542）→ **fully lost 245** = 1:297–541；partial 2 = `1:296`、`1:542`。
- lost source s 8573.64–8658.07，y 1281.62–1313.29（Δy 31.67）。
- 行 492→86（−406）；新增 86 行全为 `stepIdx=0 zoneIdx=0 riser=0`。
- 历史依据（决策 `basis`）：`walk stuck@8588.46`；旧 topmost 基线在窗口内 46 行 flagged（0.42–2.99 m，topo-08 8584.3–8592.3）。
- **唯一可以 1:1 re-drape 的窗口**（见 §5）。

**b1-8682-small-bypass**（8660.8→8774.8，114 s；弧长窗口 7702.68–7804.10，115 行）
- 窗口内 raw：676 行（全 stair 行，riser 338）。
- touched 339 distinct steps（1:549–766 **跨** 2:0–120）→ **fully lost 337** = 1:550–766（217） + 2:0–119（120）；partial 2 = `1:549`、`2:120`。
- lost source s 8660.82–8774.80（1:550–766 Δy 28.03；2:0–119 Δy 18.49）。
- 行 676→115（−561）；跨 8735.6 的 section 边界（弦把 zone1→zone2 过渡也吞了）。
- 历史依据：清 `8681.8–8682.2` after-bypass zone（0.45 m）+ 复测 3386 bypass 前向；旧 topmost 基线在窗口内 0 行（它不是 topmost 区）。
- 此窗 **跨 zone**：chord 分段 66.55 m（zone1）/ 34.87 m（zone2）。

**b1-8871-stairs-bypass**（8816.5→8939.1，122.6 s；弧长窗口 7845.82–7931.58，124 行）
- 窗口内 raw：500 行；其中 stair 行 451（riser 226），另 49 行是非 stair（8890.1–8939.1，楼梯段之外）。
- touched 226 distinct steps（2:247–472）→ **fully lost 225** = 2:248–472；partial 1 = `2:247`。
- lost source s 8816.61–8890.10，y 1381.19–1416.00（Δy 34.81）。
- 行 500→124（−376）；窗口末端**超出楼梯段 49 m**（到 8939.1）。
- 历史依据：`walk stuck@8871.81`；旧 topmost 基线 80 行 flagged（1.55–8.64 m，topo-09 8854.5–8867.2，其中 5 行 <2 m）。
- stair 部分 chord 仅 **51.48 m**（85.76 × 73.6/122.6）→ 225 步要保 run≥0.30 最多 ~171 步（§5）。

**唯一其它 active 楼梯区编辑（不是 culprit）**：`b1-8356-stairs-centerline-smooth`（fullStairSmooth，8352.17–8361.12）：窗口内 raw 34 行 / 18 step；full 里 34 行全部签名匹配、**0 缺**；y/riser/stepIdx 全同，仅 30/34 行 x/z 改变（max 0.619 m）。这是 clear-05 的「只改 x/z」先例，**可作为 R1 的实现参照**。
- 另两条楼梯相关的**非 active** 历史：`b1-8860-stairs-bypass`（superseded-by-b1-8871-bypass）、`b1-8356-stairs-corner-fillet`（superseded-by-stair-centerline-smooth；fullCurves 里但非 active，未应用）。未计入归因。

---

## 3. full 里还剩什么（stair islands）

按 `(zoneIdx,stepIdx,riser,y)` 签名匹配后，**真 stair rows 的连续段**只有 3 个 island：

| island | rows | arc s | zone | stepIdx | distinct steps | risers |
|---|---|---:|---|---|---:|---:|
| A | 8254–9632（1,379） | 7302.05–7622.56 | 0,1 | 0:0–392；1:0–296 | **690**（393+297） | 690 |
| B | 9719–9732（14） | 7700.29–7702.36 | 1 | 542–549 | **8** | 7 |
| C | 9848–10101（254） | 7804.44–7845.60 | 2 | 120–247 | **128** | 127 |
| **合计** | 1,647 | | | | **826** | **824** |

- 中间夹着 3 段 ramp block（由 `!matched && stepIdx>=0` 的连续段测出，行数 86/115/124），与 3 个 bypass 窗口一一对应，arc s 如上。
- 也就是说：慢十八盘整段没问题；不紧不慢只剩「前 297 阶 + 末尾 8 阶孤岛」；紧十八盘只剩「120–247 共 128 阶」；其后的台阶全部变坡。

### 3.1 5 个 partial step（边界残行）

| step key | 剩余 row | arc s | y | riser | 缺的行 | 成因 |
|---|---:|---:|---:|---:|---|---|
| `1:296` | 9632 | 7622.56 | 1281.49 | 1 | 踏面行 | 8573.64 的 riser=0 行被 8573.6 窗切掉，只剩 riser 行 |
| `1:542` | 9719 | 7700.29 | 1313.42 | 0 | riser 行 | 8658.07 riser 行被切；8658.41 的踏面行大于 8658.4，留下 |
| `1:549` | 9732 | 7702.36 | 1314.33 | 1 | 踏面行 | 8660.82 的 riser=0 行被 8660.8 窗切掉 |
| `2:120` | 9848 | 7804.44 | 1361.29 | 0 | riser 行 | 8775.12 的 riser=0 行；其 riser（8774.80）被 8774.8 窗切掉 |
| `2:247` | 10101 | 7845.60 | 1381.03 | 1 | 踏面行 | 8816.61 的 riser=0 行被 8816.5 窗切掉 |

- 后果：`riser` 行 vs distinct step 对不上 —— zone1 305 对 / 304 riser，zone2 128 对 / 127 riser（缺 1:542 与 2:120 的 riser）。
- 它们不计入 807 lost（key 还在），但都属于 **damaged**：共 5 个。`touched = lost 807 + partial 5 = 812`。

---

## 4. 结构后果 / 与 QA 契约的冲突

1. **step 数/结构**：distinct step 1633→826（−49.4%）；3 个 island；zone1/zone2 stepIdx 不连续（§2.1）；5 个 partial step。
2. **元数据与 arrays 不一致**：full `stairSections[].steps` 仍 393/767/473（和 1633），arrays 实有 393/305/128（826），**stale +807**。raw 侧 1633 == 1633、0 anomaly（可以当基准）。`fromM/toM` 在 arc 映射后也不再等于实际剩余 stair 范围的边界（§2.1）。
3. **`stepIdx/zoneIdx` 标签污染**：`build-world` 对所有 bypass/curve 生成行写 `stepIdx:0, zoneIdx:0, riser:0` → full 有 **2,894** 行 `stepIdx>=0` 其实不是台阶（全 route；其中 325 在 3 个 ramp block 内，2,569 在其它 bypass/curve）。
   - `stepIdx>=0` 行 4,541，其中真台阶 1,647，污染占 **63.7%**；`stepIdx==0` 2,898 行，真 step0 只 4 行（(0,0) 2 行 + (1,0) 2 行）。
   - 任何「用 `stepIdx>=0` 过滤台阶」的 QA/运行时都会把这些坡道当台阶读（2.76× 虚高），反之做 stepIdx 连续性也会被骗。**R1 方案必须同时修这个（保 raw stepIdx/zoneIdx），或者另加标签约定。**
4. **Q-07 参考量（只测完整 surviving step）**：821 个完整 step 的 rise 0.12–0.18（mean 0.1552，>0.20 计 0），run 0.319–0.573（mean 0.4431，<0.30 计 0）——**剩下的 821 个完整 step 几何本身没坏**。raw 1633 个：rise 0.12–0.18 mean 0.148；run 0.32–0.56 mean 0.3911。即问题是「丢了 807 阶 + 5 个断半 + 标签污染」，不是「剩下台阶坏了」。
5. *不* 受影响：y 连续性（绕过接缝与坡道端 y 对齐，未出现跳变）；after-bypass 0（arc 重建后）；全局 rows 数/长度等见 snapshot。
6. **不能用来结案的表述**：「after-bypass=0」「双向走通」「full 总行数/长度没变」都不能覆盖台阶 QA FAIL。B1 计划 L57 明确要求改线后重跑台阶 QA，B 门要求「全部 portal/桥/台阶通过」。

---

## 5. 修复 / QA disposition 选项（**修复优先**；本 task 只有提案，未实施）

> 现状：task-16（b1-arc-reparam）刚在 17:30 重建并改 `build-world`；为避免冲突，本 task **不改 build/decisions/数据**。以下为有数据算术支撑的候选，实施需另开 task（等 arc 落地）。所有数字见 `repairFeasibility`（脚本输出）。

### 5.1 R1（首选）— 保台阶的 bypass：re-drape / re-quantize

**机制思路**：沿用 clear-05 `fullStairSmooths` 的「保 row、只改 x/z」原则：新增 `fullStairBypasses`（或让 `fullBypasses` 支持 `stairPreserving:true`），
- **不删**窗口内 raw stair rows（保 `s, y, stepIdx, zoneIdx, riser`）；
- 只用 chord 的 x/z 线性重投影（`t=(s−fromS)/(toS−fromS)`，端点 = 现在 bypass 的 rawAt 端点），tx/tz 用 chord 方向；
- 不打 `stepIdx=0` 标签、不插入 1 m ramp 行；
- 进 arc reparam 后 s 自动重算；`stairSections.steps` 自然回到 1633（**不用改 metadata**）。

**可行性算术（Q-07b 门槛 run≥0.30 m；chord 与 source-s 分数推算；未构建、未走测）**：

| window | chord m | stair-chord m | lost steps | re-drape min run | run<0.30 | re-quantize 最大步数 @0.30 | 结论 |
|---|---:|---:|---:|---:|---:|---:|---|
| b1-8588-stairs-bypass | 77.42 | 77.42 | 245 | **0.310** | **0/245** | 258（现有 247 阶都放得下） | **R1a 直接 re-drape 可行**：245 全恢复 + 修好 2 个 partial |
| b1-8682-small-bypass | 101.42 | 101.42 | 337 | **0.285** | **120/337** | 338（全窗均匀）；按 8735.6 分：zone1 66.55 m→221、zone2 34.87 m→116，需 217/120 → 丢 4 | re-drape 不达标；需 R1b re-quantize（约 333–337 步可恢复） |
| b1-8871-stairs-bypass | 85.76 | **51.48** | 225 | **0.224** | **225/225** | **171** | chord 比原路径短太多：最多 ~171/225，**至少 ~54 步补不回** |

- **R1a（8588，建议先做试点）**：保 247 个 raw step（含 partial）只重投影 x/z → 预测 min run 0.310、0 个低于 0.30，distinct 回到 1633 的一部分（+245 lost + 修 2 partial）。风险：碰撞 strip 仍是「过滤 riser 行 → 台阶逐级」的既有形态（未变的慢十八盘就是这么走的），after-bypass 与双向走测需重跑确认。
- **R1b（8682/8871）**：re-quantize（重排 stepIdx / y 序列、等距 run，必要时把 step 数从 337 降到 333、225→≤171）——这是**新的台阶设计**，必须重算 `riseM/stepRiseM` 并更新 `stairSections`；仍要满足 rise≤0.20。**8871 上限 171/225 意味着做不到 1633 全恢复**：最好情况约 **749–754 / 807**（93–93.5%），**仍有 53–58 步缺口**，要么 owner waiver，要么改弦长/路径（会重新面对 topmost 净空）。
- 若选 R1，**验收清单（缺一不可）**：`node scripts/audit-stairs-qa.mjs --check` → PASS（no-steps-lost / no-partial-steps / step-tags-clean / step-index-contiguous / metadata 一致）→ build → after-bypass 0 → 双向 probe → 几何 G2（含 arc s）→ 更新 `stairSections` 与 docs/gates/B1-status §3.2。**在完成前不能把 R1 写成已修复**。
- R1c（更远）：源级修 topmost 的 overhead 再整段回滚 3 条 bypass（可拿回 807 步），成本高、未评估。

### 5.2 R2 — owner waiver / 接受 ramp 作为 disposition（不是「通过」）

若 owner 决定接受 3 条 ramp（**必须 owner 签字**；现 `docs/gates/B.md` 无 waiver；本 task 不能签）：
- 先让 **metadata 诚实**：`stairSections` 的 `steps` 改成实数（393/305/128＝826）或加 `actualSteps`/`lostSteps`；记录 3 个 ramp window（id/fromS/toS/arc 区间）、5 个 partial step、807 lost；`stepRiseM/runM` 对剩余完整 step 的复算值也一并说明。
- 同时处理 **标签污染**（否则 `stepIdx>=0` 语义仍是个坑）：建议 `ramp`/`stairSection` 显式字段，不要再用 0:0。
- 在 `docs/gates/B.md` 写 waiver（scope：3 bypass id、807 step、Q-07 例外、owner、signedAt、到期/复审条件）。`B1-status` §6「台阶 QA FAIL」在签字前不得改 PASS；签字后也只能写「explicit waiver accepted」，不能写「台阶 QA PASS」。
- QA 仍 FAIL，只是被 conscious accept；B1 是否可签由 owner 定。**本报告不推荐把它当默认**。

### 5.3 R3 — 回滚 3 条 bypass（只恢复 raw steps）

- 恢复 1633 全部 steps，但会**重开 blocker**：旧 topmost 基线窗口内 46 行（0.42–2.99 m，topo-08）与 80 行（1.55–8.64 m，topo-09），以及 `B1-route-cleanup.md` 记的 walk stuck 点 8588.46 / 8871.81（`basis` 也这么写）；8681.8–8682.2 的 0.45 m after-bypass zone 也会回来。**不建议单独使用**（除非同时源级修 overhead，见 R1c）。

### 5.4 不可以做的

- **只把 `stairSections.steps` 改成 826 就当通过**：那只是让 metadata 一致，不是台阶 QA 通过（Q-07 的 step 数/连续/edge 仍全错）。
- 用 after-bypass=0 / 双向走通 / 总行数不变来「覆盖」本条。
- 本 task 只报告；不动 build / decisions / data。

### 5.5 建议的下一步

1. **把本文件作为台阶 QA 的 current 结论并同步 gate**：`B1-status` §3.2 的 distinct 数字改成 inclusive 口径（1633→826，−807），加本文件链接；`B1-status` G2 台阶 QA 仍 FAIL。
2. 等 task-16 落地后，开 **R1a 试点 task**（只 8588）：实现 `fullStairBypasses` → build → audit → after-bypass → probe；通过后再做 8682 的 requantize。
3. 8871（以及 8682 残余）**先选**：改弦长/源级修 overhead（拿不回成本）还是 owner waiver（至少 53–58 步）。无论选哪个都要把数字写进 gate。
4. 若任何修复改了 `build-world`，必须重跑本脚本，确认 `snapshot` 已更新、checks 全绿。

---

## 6. 复跑与验证

```bash
cd openworld
node scripts/audit-stairs-qa.mjs                 # 人读 report（本文件所有表的来源）
node scripts/audit-stairs-qa.mjs --json .tmp/stairs-qa/stairs-qa-audit.json
node scripts/audit-stairs-qa.mjs --check         # 当前 exit 1（5 个 check FAIL）
```

- 本 task 实际执行（2026-12-19 17:35+，post-arc 快照）：上述 3 条；`--check` 实测 exit code **1**；`node --check` 语法 OK。
- 脚本**只读** 3 个 JSON + build hash + after-bypass/topmost 参考；唯一可选写是 `--json` 的报告路径（本次 `.tmp/stairs-qa/stairs-qa-audit.json`）。
- JSON 结构：`snapshot / summary / checks / stageCounts / bySection / byBypass / partialSteps / stairIslands / rampBlocks / contamination / metadata / geometry / stairSmooths / repairFeasibility / methodology`。
- 本次 JSON 关键 results：`failures = [full-stair-metadata-consistent, no-steps-lost, no-partial-steps, step-tags-clean, step-index-contiguous-per-zone]`；passed 2/7（raw metadata consistent、after-bypass zero）。
- 本报告未重新 build、未跑 after-bypass、未跑 probe；「修复可行性」只是算术（§5），不是验证结果。

## 7. 未决 / 限制

- 快照绑定 post-arc（§1.1）；task-16 若再改 full-profile / build，数字需在最终快照上重跑（结构性 stair 计数预计不变，arc s 会变）。
- 「受影响 bypass」指 active `fullBypasses` ∩ stair source-s；被 supersede 的 b1-8860 与 b1-8356 fillet 未计（不生效）。
- `topmostBaseline` 是非 active 的 738 行旧 topmost 扫描（raw 基线），只用于说明「回滚会重开什么」；不是当前 after-bypass 结论。
- 5 个 partial 的「边界成因」是「窗口端点 vs raw 行坐标」的（已核数）推断；重建后的实际 row 顺序可能因 arc 重排略变，但 partial key/行内容已按当前数组实测。
- 本报告不改 `docs/gates/B1-status.md` / `B1-route-cleanup.md`（写权限/协调留给 lead）；请 lead 把本报告并入 gate 记录。


---

## 8. R1 落地：fullStairBypasses 保行 re-drape / re-quantize（task-20 · b1-stair-redrape · 2026-12-19）

**状态：** 上文 §0–§7 的台阶 QA FAIL 已在 candidate 层修复。`node scripts/audit-stairs-qa.mjs --check` → **PASS 7/7**（baseline 2/7）；distinct steps **1633 → 1633**（lost 807→0）、partial 5→0、contamination 2894→0；after-bypass **0/0**；双向 walk 通过（F 242698 / R 230801 ticks）；G2 arc-length 合同 PASS。**B1 gate 仍未签**（G2 其余阈值 / G4/G5/G6/G7 旧债未动；gate docs 由 lead 更新）。

### 8.1 机制

- 新增 `decisions.fullStairBypasses`（active，3 条），原 3 条 stair `fullBypasses` 标 `superseded-by-…`（不再生效）：

  | id | window (source-s) | mode | rows | chord m | 结果 |
  |---|---|---|---:|---:|---|
  | b1-8588-stairs-redrape | 8573.6–8658.4 | redrape | 492 | 77.421 | 245 lost + 2 partial 全恢复；run 0.310–0.364 |
  | b1-8682-stairs-requantize | 8660.8–8774.8 | requantize (fill) | 676 | 101.420 | 337 全恢复；337 个 run 均为 0.30095 |
  | b1-8871-stairs-requantize | 8816.5–8939.1 | requantize (runM 0.301 + tail spread) | 500 | 85.759 | 225 lost + 1 partial 全恢复；226 run ≥0.301；49 尾行摊入 17.95 m |

- build-world：`fullStairBypasses` 在 fullBypasses 之后、fullCurves 之前应用：
  - `redrape`：保留窗口内全部 raw 行，`t=(s−fromS)/(toS−fromS)` 把 x/z 投到原 chord，tx/tz=弦向；s/y/stepIdx/zoneIdx/riser 逐值不变。
  - `requantize`：窗口内 step 沿同一 chord 重排 run：首 partial tread 相对窗口前固定 riser 行解 t 使 run=runM（或至少 0.30 → 取 t=0 时已 ≥0.30）；之后每个 riser/tread pair 前进 runM。8682 不设 runM → 余量均分填满（0.30095）；8871 设 runM=0.301，余下 chord 分给窗口内 49 条尾行（stepIdx<0），step 247–472 全保留。
  - 标签清理：所有生成的非台阶行（hairpin chord/extension、fullBypasses chord、fullCurves）`stepIdx:-1, zoneIdx:-1`（原 0/0）→ `stepIdx>=0` 只剩 3266 条真台阶行（contamination 2894→0）。
  - `world.v2.decisions` 纳入 fullStairBypasses；`arcLength.note` 同步。
  - `stairSections`：fromM/toM 随 arc 映射更新（7520.52 / 7767.99 / 7913.63）；`stepRiseM` 不变（y 未动）；`runM` 重算为实测 arc 空间平均 run（0.5559 / 0.3227 / 0.3079，原 raw 0.5593 / 0.3446 / 0.3266）。
- **8871 关键点**：stair-only chord 51.48 m 确实放不下 225 步（上限 171）；但 b1-8871 的完整窗口 chord 是 85.76 m。窗口内 49 条非台阶尾行保留并摊到 17.95 m（y 1416.0→1420.42，13.7°）后，226 步 × 0.301 m 全部放得下 → 恢复全部 225，**不是只能 171**。因此 **807/807 全恢复**（不是 750）。
- 8682：全窗均匀 337×0.30095=101.42 m 恰好填满 chord（0.30 下界要 101.1 m < 101.42）→ 不用按 §5.1 预算丢 4 步，337/337 全恢复。

### 8.2 数字

| 阶段 | full sha16 | contentHash | rows | sMax | distinct | lost | partial | contamination | QA checks |
|---|---|---|---:|---:|---:|---:|---:|---:|---|
| baseline | b1c0a9e9 | 59c699b8 | 11700 | 8902.465391 | 826 | 807 | 5 | 2894 | FAIL 2/7 |
| +8588 pilot | 4d22d479 | 10ff9503 | 12106 | 8902.465385 | 1071 | 562 | 3 | 0 | FAIL 3/7 |
| +8682 | 2739b875 | 13806b71 | 12667 | 8902.465385 | 1408 | 225 | 1 | 0 | FAIL 3/7 |
| +8871 (final) | 08e43c31 | 5059d0fa | 13043 | 8902.464951 | 1633 | 0 | 0 | 0 | **PASS 7/7** |

- geometry（final，1633 complete steps）：rise 0.12–0.18（mean 0.148，0 >0.20）；run 0.30095–0.573（mean 0.3745，0 <0.30）；maxStep 88.86° / 77 步 >30° / 39 步 >50°、maxSlope 36.49°、0 >50° slope —— **与 baseline 逐项相同**（未引入新转角/陡坡）。
- zeroLengthSteps 824→1633（1633 步都补齐 riser 行）；audit-after-bypass 的 `badAngles 1725→3343` / `badSlope 824→1633` / `tiny 824→1633` 是同一 zero-length 伪影（badAngles = 2×zeroLength + 77）；真实几何不变。
- 每阶段 gates：after-bypass 0/0；probe F/R：S1 242659/230803、S2 242672/230805、S3 **242698/230801**；S3 repeat F 242694 / R 230801（F ±4 tick jitter，R 同）——均 reached、stuck=false、fallRespawns=0、console/page errors 0、binding.ok=true。
- validate：errors 0 / warnings 320 / 3 routes / 80 cells；G2 arc contract：sMax 8902.46495118527 == horizontal length、rows 13043、max|ds−h| 9.03e-13、zeroLength 1633、66 collision cells；typecheck PASS；test:unit 96/0；check:e2e PASS；b1-evidence-check 25/25。
- 证据：`evidence/b1-stair-redrape.json`（ledger）、`evidence/b1-stair-redrape-stairs-qa.json`（final QA JSON）、`…-8588.json`/`…-8682.json`、`evidence/b1-stair-redrape-probe-8588.json`/`-8682.json`/`-final-repeat.json`、`evidence/b1-after-bypass-audit-stairs-r1.json`（= `…-final.json` = `world-src/route-audit/after-bypass-audit.json`）、`evidence/b-full-route-probe.json`、`test-results/world-v2-validation.json`。回滚快照 `.tmp/b1-stair-redrape/baseline/`。

### 8.3 口径 / 遗留

- **arc s 只在 3 个窗口内变**：stairSections 边界 7520.52 不变、7769.23→7767.99、7897.30→7913.63；sMax 8902.46539098→8902.46495119（−0.00044 m）。`world-src/route-stations.json` 的 station 18/19 s 与 candidateRanges 8–10 仍是旧 arc 值（task-18 快照）→ 需重算（本轮未动，非本 task 写域）。
- `scripts/audit-culprits.mjs` / `scripts/update-route-stations.mjs` 仍按旧 fullBypasses / 1:1 sourceS→arc 行假定 replay → 未更新；复跑前需适配。
- `audit-stairs-qa` 的 `activeStairBypasses` 现为 `[]`（3 条旧 fullBypasses 已 superseded；脚本不读 fullStairBypasses）→ `byBypass` / `repairFeasibility` 段为空属预期；新机制见 data-repairs.json `fullStairBypasses`。
- 未改 raw `public/data/corridor/profile.json`（sha 仍 e3e1d6fd…）；未签 B1 gate、未改 `docs/gates/B1-status.md`（lead 负责）。
- 终态绑定：full-profile sha256 `08e43c315811cee9238ea78b439d1a64f5eca7c1f718dd8a9b17863523932d52`（1,887,990 B，13043 行）；world.v2 sha256 `0ef14b96e0a5a5afd1905eb0b353753f70b52f951a83f7202a953ce85ecb8ec6` / contentHash `5059d0fa2f1b35fb` / generatedAt `2026-12-19T09:54:03.454Z`；build `350df1ac702af489…`；decisions `53723ef3375209e7…`；after-bypass `54241e3b28853ef1…`；validation `390c61f1b1dc4961…`；probe `c2e357e80ce8aa5c…`。
