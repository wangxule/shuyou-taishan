# B1 G2 `minTurnRadius` — owner waiver request（task-25）

> **状态：REQUESTED / 待 owner 签。这不是 waiver，也不是 G2 PASS。**
> `docs/gates/B.md` 仍无 owner 签字；`g2.thresholdsSigned` 仍 NOT_DONE；
> 按 reviewer 建议阈值（minTurnRadius ≥ 4 m，provisional-unsigned）`g2.minTurnRadius` 仍 **FAIL**；B1 gate 仍 **FAIL**（10 PASS / 5 FAIL / 13 NOT_DONE / 1 advisory，18 blockers）。

- 提交者：b1-g2-radius（task-25）｜日期：2026-12-19（+08）｜快照：**S4**
- 工作底稿：`docs/plans/B1-g2-corners.md` §11（task-25 实施结果）；主账本：`evidence/b1-g2-radius.json`
- 绑定快照：full-profile sha256 `4e013c96c7c8668b…`（1,925,013 B，13042 行，sMax **8821.601574565528**）；world contentHash **`a61a04952840217d`**；decisions sha256 `dbc70222…`

---

## 0. 一页请求（给 owner）

1. **现状**：S3 的唯一 G2 数值 FAIL 是 `g2.minTurnRadius`（min 1.259 m @ arc 7362；170/8858 个 1 m 重采样样本 R<4 m；22 个重采样 step >30°）。task-25 已做一轮实际的 fillet/曲线修复并用完整链验证：**minR 1.259 → 1.609 m**（@93），R<4 样本 **170 → 109**（−35.9%），簇 **75 → 53**，重采样 >30° **22 → 14**，max resampled step **44.8° → 35.36°**；`g2.stepAngle` 仍 PASS（max 29.59°，0 个 >30°）；after-bypass **0/0**、双向 probe 通、stairs **7/7**、validate PASS。
2. **清零做不到（在既有硬门约束下）**，证据见 §4：top offender 7362 在十八盘楼梯段，fullCurve 会删台阶 → stairs QA 必挂（有前例 `b1-8356-stairs-corner-fillet`）；保台阶的 Laplacian smooth 扫描的局部上限是 **3.58 m**（<4）；T4 最宽 fillet（位移 3.1–4.28 m）的局部 minR 也只有 3.45 / 3.78 / 2.16 m；4 m 半径 ≈ 1 m 重采样 **14.4°/步**，比已签门槛 30° 严约 2 倍；清完 53 簇仍需 ≥50 条 fillet。
3. **请 owner 二选一签**（详见 §5）：
   - **W-R1（推荐，threshold waiver）**：签 `minTurnRadiusM = 1.5 m` 作为正式阈值 + `thresholdsSigned` → 按测量 `g2.minTurnRadius` 即 PASS（min 1.609 ≥ 1.5，0 个样本 <1.5）。4 m 只是 reviewer 在 3800 U-turn cusp 语境下的建议、从未签字。
   - **W-R2（fallback，exception waiver）**：保留 4 m，但把 `g2.minTurnRadius` 在本快照上 waive 为 accepted exception（记残余 109/8822、53 簇，绑 sha）；只能写 “G2 waiver accepted (owner)”，**不得写 G2 PASS**。
   - 不推荐只 waive 楼梯段（W-R3）：那只覆盖 6 样本 / 3 簇，仍余 103 样本 / 50 簇 ≥4 m，清不掉。
4. **不签 = `g2.minTurnRadius` 继续 FAIL、B1 不能签收**；任何 geometry 再变（rebuild）本 request 的残余数字与 sha 绑定立即失效、须重跑重提。

---

## 1. 约束与口径（引用，不新造）

- 口径（与 `scripts/validate-b1-gate.mjs` `computeResampled()` 完全一致）：full-profile `arrays.s`（arc length）上每 1 m 线性插值重采样（`d = 0,1,…,sMax`；S4 得 8822 个样本）；对连续 3 点 `(i−1,i,i+1)` 取水平转角 `angle` 与外接圆半径 `R = ab·bc·ca / (2·|cross|)`；`g2.minTurnRadius` 要求全部样本 `R ≥ 4 m`（reviewer 建议，`thresholdStatus: provisional-unsigned`）。
- `g2.stepAngle` 口径：相邻 **row** 水平转角（`h1,h2 ≥ 0.05 m`）≤30°；`g2.maxSlope`：每步坡度 ≤50°。两项在 S4 仍 PASS：max step **29.59°**（i 11689，arc 7985.399，src 9061.1），max slope **36.04°**（arc 5040）。
- 阈值来源：`docs/reviews/b1-bypass-review.md` §3.2 —— 「无 cusp、最小半径 ≥4 m、单步朝向变化 ≤30°，**最终阈值由 owner 签**」。4 m 与 30° 都没有 owner 签字。
- 相关硬门（S4 均 PASS）：after-bypass 0 flagged / 0 zones；stairs QA 7/7（1633/1633 steps retained）；validate-world 0 error / 320 warning；双向 probe F 1→8821.5 / R 8821.5→0；`g2.arcLength` PASS；`stations.mapping` PASS。

---

## 2. 本轮做了什么（S3 → S4）

1. **归因**：对 S3 的 170 个 R<4 样本 / 75 簇按窗口归类：`fullCurve`（既有 36 条 G2 fillet 窗口）93 样本 / 35 簇；`raw` 71 样本 / 37 簇；`fullStairSmooth` 4 样本 / 1 簇；`fullBypass` 2 / 2；`fullCurve+repair` 等 2。→ 4 m 半径不是 T4 残留，而是全路线 75 簇的普遍几何状况（`evidence/b1-g2-radius-baseline-analysis.json`）。
2. **fillet 尝试（in-memory 同构预筛 → 落地）**：复刻 build-world 的 geometric-tangent cubic Hermite fillet 与 gate 的 1 m 重采样；对按 minR 排序的非楼梯簇做窗口 ±25 source-s、pull 2–30 的扫描（每簇 ~9,000 候选，`evidence/b1-g2-radius-search-c05.json` / `-c15.json`）。按「该簇清零 + 全局 R<4 最少 + row step ≤30°」贪心接受 **9 条 fillet**（`b1-g2-radius-01..09`，`fullCurves` 54 → 63，追加在末尾，`prescreenFix:'R01'..'R09'`）。位移 0.61–8.49 m；逐条明细见账本 `changes.fullCurvesAdded`。
3. **楼梯段尝试（top offender 7362）**：不能 fillet（见 §4 E1）。改用保台阶的 `fullStairSmooth`（Laplacian，只动 x/z）：把窗口从 8352.17–8361.12（10 iters）扩为 **8335–8375（71 个 distinct-s 组），λ 0.5，40 iterations**，追加 `b1-8356-stairs-centerline-smooth-wide`。局部 minR **1.26 → 3.58 m**（局部 R<4 10 → 2），全局 170 → 162（in-memory）。
4. **重建并全链验证（一次 S4 落地）**：build → after-bypass → 双向 probe → stairs QA → validate → audit-g2-corners → stations → gate。
5. **脚本**（仅 2 处小改）：`update-route-stations.mjs` 把 active `fullStairSmooth` 的 source-s 窗口从「窗外几何必须等于 pre-reparam 参考」的检查里排除（wide smooth 是该检查的新窗口）；`audit-g2-corners.mjs` 注册 S4 golden（21/21 PASS，不改判据）。

### 2.1 S3 → S4 数字

| 指标 | S3（task-24 后） | **S4（task-25 后）** |
|---|---:|---:|
| full-profile sha256（16） | `8bf1613c7a7286c0` | **`4e013c96c7c8668b`** |
| world contentHash | `53e67fd5acc0c8bf` | **`a61a04952840217d`** |
| rows / sMax | 13042 / 8857.009334686632 | 13042 / **8821.601574565528**（−35.408） |
| fullCurves / fullStairSmooths | 54 / 1 | **63 / 2** |
| 1 m resample samples | 8858 | 8822 |
| **minTurnRadius** | **1.259 m @ 7362**（turn 44.8°） | **1.609 m @ 93**（turn 35.36°） |
| resampled step >30° | 22 | **14** |
| max resampled step | 44.8° @ 7362 | **35.36° @ 93** |
| samples R<4 m | 170 | **109**（−61，−35.9%） |
| R<4 clusters（gap 15 m） | 75 | **53**（−22） |
| 楼梯段内 R<4 样本 / 簇 | 13 / 3 | **6 / 3** |
| eligible row step >30° / max | 0 / 29.59° | **0 / 29.59°**（unchanged） |
| maxSlope | 36.23° | **36.04°**（@5040） |
| after-bypass | 0 flagged / 0 zones | **0 / 0** |
| 双向 probe F / R ticks | 241939 / 229768 | **241150 / 228916**（reached, stuck=false, falls=0） |
| stairs QA | 7/7 | **7/7**（1633/1633 steps） |
| validate-world | PASS（0 err / 320 warn） | **PASS**（0 err / 320 warn） |
| audit-g2-corners --check | 21/21（S3 golden） | **21/21（S4 golden）**；over30 0，maxStep 29.59° |
| stations | 26 站；union 42 intervals；inside 17/26 | 26 站；union 41；inside 17/26；14/14 hard PASS |
| gate checklist | 10 PASS / 5 FAIL / 13 NOT_DONE / 1 adv；18 blockers | **同左，无 status 变化** |

- 复现链（S4，全部实跑）：`node scripts/build-world.mjs` → `node scripts/audit-after-bypass.mjs` → `node tests/probe-full-route.mjs` → `node scripts/audit-stairs-qa.mjs --json evidence/b1-g2-radius-stairs-qa.json --check` → `node scripts/validate-world.mjs --report test-results/world-v2-validation.json` → `node scripts/audit-g2-corners.mjs --check` → `node scripts/update-route-stations.mjs` / `--check` → `node scripts/validate-b1-gate.mjs --report evidence/b1-g2-radius-gate-report.json`。
- 回滚：`.tmp/b1-g2-radius/baseline/`（S3 全量快照 + `MANIFEST.sha256.txt`）；`pwsh -NoProfile -File .tmp/b1-g2-radius/restore-state.ps1 baseline` 整组恢复。

---

## 3. 残余数字（S4，waiver 的对象）

- **minTurnRadius = 1.609 m @ arc s 93**（turn 35.36°）；**109/8822** 个 1 m 样本 R<4 m（**1.23%**；98.77% ≥4 m）；**53 簇**；**14** 个重采样 step >30°；max resampled step **35.36°**。
- 分布：R<1.5 m：**0**；1.5–2：18；2–2.5：14；2.5–3：27；3–3.5：27；3.5–4：23。
- 残余簇归类（53）：`fullCurve`（既有 G2 fillet 窗口）22；`raw` 29；`fullStairBypass+fullCurve` 1；`fullBypass+fullCurve` 1。
- 楼梯段（stairSections）内：6 样本 / 3 簇：**1.786 @7260–7266**、**2.618 @7409–7421**、**3.366 @7546**。
- top 15 簇（minR@arc，样本数）：`1.609@93 (3)`、`1.686@5982 (4)`、`1.693@40 (6)`、`1.707@8020 (3)`、`1.716@5685 (2)`、`1.732@8309 (4)`、`1.759@130 (3)`、`1.764@6174 (2)`、`1.786@7260 (2)`、`1.801@8377 (2)`、`1.830@5948 (2)`、`1.861@5766 (2)`、`1.867@5880 (3)`、`1.955@8440 (2)`、`1.969@7883 (5)`。
- 全量 53 簇 + 109 样本清单：`evidence/b1-g2-radius-after-analysis.json`（`clusters[]` / `offenders[]`，含 arc s、src、R、angle、窗口归属）；门槛计数：T=1.5 → 0 个；T=1.61 → 1；T=1.7 → 3；T=2 → 18；T=2.5 → 32；T=3 → 59；T=4 → 109。

---

## 4. 无解证据（为什么清不到 0）

### E1 — 楼梯段：top offender 在 stair 行内，fullCurve 被 stairs QA 禁止；保台阶 smooth 的 ceiling 是 3.58 m
- S3 的 top offender **1.259 m @7362** 位于 `man-shibapan`（慢十八盘）楼梯行（src 8343–8357；stepIdx≥0）。stairs QA 的硬检查要求 **1633/1633 steps 全在**（`no-steps-lost` / `no-partial-steps` / `step-tags-clean` / `step-index-contiguous-per-zone` / `afters-bypass-zero`）。
- `fullCurve` 会把窗口内行全部换成 `n+1` 条 1 m 行（stepIdx=−1）→ 台阶丢失。**前例（已在 decisions 里 superseded）**：`b1-8356-stairs-corner-fillet`（fullCurve 8352.17→8361.12，pull 2.67）「cleared clear-05 and passed bidirectional walk, but replaced 34 stair rows with 10 1m ramp rows -> step rise/run QA lost; superseded by this stair-preserving smoothing」。
- 唯一保台阶算子是 `fullStairSmooth`（只动 x/z）。**扫描**（in-memory，S3 上，窗口 8335–8375 至 8300–8410；iterations 40/60/100/150/200/300；λ 0.5/0.8/1.0；共 162 组）局部 minR 上限 **3.58 m**（2 个局部 offender 仍在）；窗口再宽、迭代再多都收敛到 **3.58**，不是参数没调够。已落地最好那组（8335–8375, λ0.5, 40 iters）：局部 1.26 → 3.58；S4 楼梯段仍 6 样本 / 3 簇（1.786 / 2.618 / 3.366），**没有一簇到 4 m**。
- → 只要 stairs QA 是硬门（无 waiver），全局 minR 的楼梯段上限就是 **3.58 m < 4 m**；也就是说 **4 m 阈值与 stairs QA 硬门不相容**（在不重画楼梯中心线的前提下；重画路线超出本 task 的 fillet/曲线修复范围）。

### E2 — 最宽 fillet 也够不到 4 m
- task-24 的 T4 是此前位移最大的 3 条 wide fillet（3.55 / 4.28 / 3.09 m）：「local minR 3.45 / 3.78 / 2.16 m」—— 依旧 <4 m（`docs/plans/B1-g2-corners.md` §10.2）。本轮 9 条 fillet 的位移 0.61–8.49 m，也只把全局 minR 推到 1.609 m。
- 「把 fillet 拉宽」到 4 m 半径意味着基础线形要整体外移/重画（route-level re-alignment），不是局部曲线编辑。

### E3 — 4 m 阈值与 30° step 阈值不同尺度：4 m ≈ 14.4°/步
- 1 m 重采样下 R ≥4 m ⇔ 步转角 ≤ `2·asin(1/(2·4))` = **14.36°**。`g2.stepAngle` 的 PASS 阈值是 **30°**（现在 max 29.59° 已 PASS），但对 minTurnRadius 完全不够。
- raw profile 有 **239** 个 >30° 角（max 179.43°）；T1–T4 的 39 条 fillet 之后还剩 **170** 个 R<4 样本 / 75 簇；本轮再加 9 条 fillet + 楼梯 smooth 后仍 **109 / 53 簇**。
- 剩余 53 簇 = 22 个既有 fillet 窗口 + 29 个 raw 簇 + 2 个 bypass 相关；要清 0 至少还要处理 50 簇（29 个 raw 簇一簇未动），每簇一条 1–5 m+ 位移的 fillet → 超过本轮可验证的范围，且与 E1 的 3.58 m 上限冲突（即使其它全清也不可能 ≥4）。

### E4 — 贪心尝试的轨迹（降不动了）
- 贪心每步取 minR 最小（非楼梯）簇、在 ±25 source-s 窗口 × pull 2–30 里选「全局 R<4 最少 + row step≤30°」的候选：**170 → 165 → 138 → 132 → 127 → 126 → 125 → 121 → 116 → 110**（9 条 fillet，in-memory）；+楼梯 wide smooth → 105（in-memory）；**实际 build S4 = 109**。
- 单条 fillet 的局部收益 1–5 个样本（个别含 arc 相位偏移的偶然收益）；minR 一度在 1.15–1.21 徘徊（arc 相位变化把楼梯簇的采样点对齐改了），wide smooth 后才回到 **1.609**。→ 靠继续同法贪心不可能清零；且每轮都是「build + after-bypass + 双向 probe + stairs + validate」全链（一轮 ~3–4 分钟）。

### E5 — 其余候选路线为何不选
- **route-level 重画**（把全路线做成 ≥4 m 半径）：需要改 raw 线形/走廊宽度 → 超出 fillet/曲线范围，须重跑 after-bypass 0 / 双向走测 / 楼梯 QA / 站映射；非本 task 可完成。
- **放宽楼梯**（允许删台阶换 fillet）：stairs QA 7/7 是当前 PASS 的硬门（task-20/23/24 的成果），会让 1633 steps 丢 34 行 → 回退。

---

## 5. 建议 waiver 范围（三选一，owner 签）

| 方案 | 覆盖 | 后果 | 说明 |
|---|---|---|---|
| **W-R1（推荐）：签正式阈值 `minTurnRadiusM = 1.5 m` + `thresholdsSigned`** | 全路线 `g2.minTurnRadius` 阈值 4 m → **1.5 m** | 按测量 **PASS**：min 1.609 ≥1.5（0 个样本 <1.5，见 §3 门槛计数）；`g2.thresholdsSigned` 可同时 PASS；B1 仍受其余 FAIL/NOT_DONE 约束 | 4 m 只是 reviewer 在 3800 U-turn cusp（0.3 m）语境下的**建议**、从未签；1.5 m 是 S4 实测可达的保守值（98.77% ≥4 m；无 <1.5）。若 owner 想要更大余量，签 1.6 m 亦可（min 1.609）|
| **W-R2（fallback）：保留 4 m，waive `g2.minTurnRadius` accepted exception（绑 S4 sha）** | `g2.minTurnRadius` 整个 criterion（1 m resample，全路线）| 只能写 “G2 waiver accepted (owner)”，**不得写 G2 PASS** | 残余 = §3 的 109/8822、53 簇、min 1.609@93；须把 §7 的 sign-off block 填好 |
| **W-R3（不推荐）：只 waive 楼梯段 3 簇 / 6 样本** | 楼梯段 3 簇（1.786@7260、2.618@7409、3.366@7546） | 还剩 103 样本 / 50 簇 ≥4 m → 仍 FAIL，仍要修 | 只有 owner 坚持 4 m 且愿意继续投 fillet 才选这条；也不是「省事」 |

- 三个方案都**不豁免**：`g2.stepAngle`（30°，S4 max 29.59 PASS）、`g2.maxSlope`（50°，36.04 PASS）、`g2.arcLength`、after-bypass 0、stairs QA 7/7、双向 probe、validate、stations。这些都已经是 PASS，waiver 不得用它们换。
- **W-R1 的细则**（若 owner 签）：`THRESHOLDS.minTurnRadiusM = 1.5`（`scripts/validate-b1-gate.mjs` 的 `THRESHOLDS`，现 4）并令 `signed=true`/`thresholdsSigned` PASS——这属于**改 gate 阈值**，不是 waiver；是否允许改由 owner/lead 定。若 owner 不改代码，只签 W-R2。

---

## 6. owner 签字需要写什么（放 `docs/gates/B.md` 的 waiver 段）

```
### Owner waiver — B1 G2 minTurnRadius（待签）
- id: B1-G2-MINRADIUS-WAIVER-01（或 owner 自定）
- scope: g2.minTurnRadius（1 m arc-length resample；threshold 4 m 为 reviewer 建议，provisional-unsigned）
- bound snapshot: full-profile sha256 4e013c96c7c8668b518e7b4f55b1d2116587d8eaa3a62770abbf1ad302797896；
  world contentHash a61a04952840217d；decisions sha256 dbc7022259bb4bce3dcf8a8d90d243c47c7aed2acbbe6b0e237ddbca0bf5ed64
- residual accepted: minR 1.609 m @ arc 93；109/8822 samples R<4 m；53 clusters；14 resampled steps >30°；max 35.36°
  （清单：evidence/b1-g2-radius-after-analysis.json；top15 见本文件 §3）
- accepted threshold: 4 m（W-R2） 或 改为 1.5 m（W-R1）
- basis: docs/gates/B1-waiver-request.md §3–§4；evidence/b1-g2-radius.json；audit-g2-corners --check 21/21（S4 golden）
- owner: ______    signedAt: ______    expires/重审: 下一次 full-profile 变化（sha 变即失效）
- conditions: 只可写 “G2 waiver accepted (owner)”，不得写 G2 PASS；其它 G2 检查（stepAngle/maxSlope/arcLength/stairs/after-bypass/walk/validate）必须保持 PASS；
  任何 rebuild / geometry 改动 → 本 waiver 自动失效，须重跑 audit 并重提。
```

- `docs/gates/B.md` 今天仍**没有**任何 owner waiver 条目（无 owner / signedAt）。本文件只是 request，**未签之前不得当例外**。

---

## 7. 不签的话还差什么

1. 把 53 簇 / 109 样本全部清掉：29 个 raw 簇还没动过；22 个既有 fillet 窗口要重开窗口/改 pull；楼梯 3 簇受 E1 ceiling 3.58 m 限制（无解，除非改 stairs QA 或重画楼梯中心线）。
2. 如果 owner 坚持 4 m：至少要 (a) 允许楼梯中心线重画（≥4 m，离开 Laplacian），或 waive 楼梯段；(b) route-level re-alignment 的 29 个 raw 簇；(c) 每步重跑全链 —— 远超本轮任务范围。
3. 其它 B1 FAIL 未动（与 task-24 相同）：`evidence.snapshotChain`、`afterbypass.binding`、`walk.repeatability`、`stations.reachability`（7 low 站）、13 NOT_DONE（含 `g2.thresholdsSigned`、`g2.selfIntersectionEndpoints`）。**即使签了 G2 waiver，B1 gate 仍不是 PASS。**

---

## 8. 复现 / 证据索引

| 文件 | 内容 |
|---|---|
| `evidence/b1-g2-radius.json` | 主账本：S3→S4、9 条 fillet、楼梯 smooth、验证、残余、无解证据 |
| `evidence/b1-g2-radius-baseline-analysis.json` | S3 的 1 m 重采样归因（170 样本 / 75 簇 / 分类 / top） |
| `evidence/b1-g2-radius-after-analysis.json` | S4 的 1 m 重采样归因（109 / 53 簇 / offender 全量） |
| `evidence/b1-g2-radius-g2-corners.json` | S4 `audit-g2-corners --json`（over30 0，max 29.59） |
| `evidence/b1-g2-radius-gate-report.json` | S4 `validate-b1-gate` 全报告（10 PASS / 5 FAIL / 13 NOT_DONE / 18 blockers） |
| `evidence/b1-g2-radius-after-bypass-audit.json` | S4 after-bypass：0 flagged / 0 zones |
| `evidence/b1-g2-radius-probe.json` | S4 双向 probe（= evidence/b-full-route-probe.json） |
| `evidence/b1-g2-radius-stairs-qa.json` | S4 stairs QA 7/7 |
| `evidence/b1-g2-radius-validation.json` | S4 validate-world（0 err / 320 warn） |
| `evidence/b1-g2-radius-search-c05.json` / `-c15.json` | 两个 top 簇的 in-memory 窗口×pull 扫描（各 ~9,000 候选） |
| `evidence/b1-g2-radius-greedy-state.json` / `-greedy-final.json` | 贪心 9 条 fillet 的接受记录 + 末态数字 |
| `.tmp/b1-g2-radius/` | 脚本（`lib-radius.mjs` / `greedy.mjs` / `analyze-radius.mjs` / `stair-test*.mjs`）、`baseline/`（S3 回滚点） |

复现：见 §2.1 的 8 条命令；`audit-g2-corners --check` 现在匹配 `S4-post-g2-radius-4e013c96` 21/21。
