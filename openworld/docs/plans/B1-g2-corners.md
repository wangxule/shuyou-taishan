# B1 G2 剩余转角归因 — maxStep 88.86° @ arc 6602.3 / 77 个 >30° step（task-21）

- 作者：b1-g2-corner-analyst　｜　日期：2026-12-19　｜　任务：task-21
- 范围：**只读分析**。新增 `scripts/audit-g2-corners.mjs` 与本文件；**未改** build-world / decisions / full-profile / world.v2，未 rebuild，未跑走测。
- 主快照：post-stair-redrape current full-profile **`08e43c31…`**（13043 rows，arc sMax 8902.464951，17:54:03）；任务分配时快照 `b1c0a9e9…`（11700 rows，17:37:30）→ 77 个 >30° 角的 arc s / deg 完全一致（§1.3）。
- 判定：**G2 仍 FAIL（按 reviewer 建议阈值 ≤30°）；B1 仍未通过。** 本文件只做归因与候选建议，**不是 waiver，不改 gate**。`docs/gates/B.md` 今日没有任何 waiver / 签字。

---

## 0. 一页结论

1. **复算一致**：去 zero-length 口径下 **77 个 >30° step**、**max 88.86° @ arc s 6602.258**（row i=7469；source s 7468.0）。分布：>40° 57 / >45° 48 / >50° 39 / >60° 28 / >70° 15 / >80° 7。不过滤 zero-length 时是 **3343** 个 >30°（1633 个 riser 重复行的 90° 伪影，`h<0.05`）——**不是 G2 指标**。
2. **来源**：**67 raw + 10 candidate-seam + 0 candidate-interior**。和 raw-only 同点比较：**74 same-as-raw**（73 精确 + 1 差 0.1°）、**2 reduced-from-raw**、**1 new**。
   - 候选决策**没有制造新的内点转角**：77 个里有 74 个就是 raw 原折角（其中 10 个恰在候选窗口 seam 上）；2 个是候选削弱后仍 >30° 的残角（`1915`: 87.1→38.5；`11147`: 96.2→75.2）；1 个是新角（`1875`: 63.89°，hairpin chord 入口 1874.6）。
3. **34 个簇**（arc-s 相邻 gap >30 m）。7 个 seam 簇（C06/C09/C12/C28/C30/C31/C32）= 10 seam 角 + 4 个同簇 raw 角；其余 27 簇 = 67 个纯 raw 角。
4. **可修预筛（仅内存几何，未落盘）**：用与 build-world `fullCurves(tangentMode:'geometric')` 同公式的局部 Hermite fillet，34 簇全部可压到 ≤30°。分档：
   - **T1 seam 7 簇 / 14 角（含 10 seam）**：9 条 fillet，post ≤29.2°，位移 ≤1.01 m → **先修**。
   - **T2 raw 低位移 20 簇 / 33 角**：20 条，post ≤27.8°，位移 ≤1.0 m。
   - **T3 raw 中位移 4 簇 / 16 角**：C05/C15/C20/C08，位移 1.04–2.25 m。
   - **T4 raw 大位移 3 簇 / 14 角**：C21/C24/C34，单条 fillet 需位移 3.1–4.3 m → **waiver 候选**（或 route-level 重画）。
   - 组合预演（仅内存）：顺序应用 T1–T3 的 33 条 → **77→14 个 >30°**（只剩 C21/C24/C34），**max 仍 88.86°（C24）**；rows 13043→13042、sMax 8902.465→8881.037、maxSlope 36.49° 不变。**未 rebuild / 未 after-bypass / 未走测 → 只是预筛数字。**
5. **waiver**：今天**没有**任何 waiver 签字。若 owner 要签，建议范围 = **T4 的 14 个 raw 角（C21/C24/C34）**（配 T1–T3 33 条 fillet）；或更省事：**整体 waive raw 残角 67 个**（T2–T4），只修 T1 的 10 seam。阈值（≤30° 等）本身也还没 owner 签 → G2 目前是「FAIL(建议阈值) / 阈值与 waiver 未签」。
6. **最小路径**：P0 修 T1 7 簇（9 条 fillet；`decisions.fullCurves` **末尾追加**）→ rebuild → `audit-g2-corners --check` → after-bypass 0 → 双向 probe → 余 63；然后 owner 在 `docs/gates/B.md` 签「G2 raw-corner waiver」（绑 sha + §4.2 角清单）或继续 T2/T3。**未签前不得写 G2 PASS / accepted exception。**

---

## 1. 输入、快照与口径

### 1.1 快照（本报告数字绑定这一份；`--check` 复核）

| 输入 | bytes | sha256（前 16） | 备注 |
|---|---:|---|---|
| `public/data/generated/full-profile.json`（主快照 S1） | 1,887,990 | `08e43c315811cee9` | rows **13043**，sMax **8902.46495118527**，`arcLength-1`，zeroLengthSteps **1633**，sourceSMax 10412.2 |
| `world-src/decisions/data-repairs.json` | 27,694 | `53723ef3375209e7` | active windows 23：bypass 10 / curve 8 / smooth 1 / fullStairBypass 3 / repair 1（hairpin；另有 stairs-riser-omit 无 s 窗口，不参与） |
| `scripts/build-world.mjs` | 43,349 | `350df1ac702af489` | redrape 后 build（含 fullStairBypasses） |
| `world-src/route-audit/after-bypass-audit.json` | 456,758 | `54241e3b28853ef1` | **0 flagged / 0 zones**（S1） |
| `public/data/world.v2.json` | 199,254 | `0ef14b96e0a5a5af` | contentHash `5059d0fa2f1b35fb`，generatedAt 2026-12-19T09:54:03.454Z |
| `public/data/corridor/profile.json`（raw） | 674,343 | `e3e1d6fdafa69f9e` | 13042 rows，source-s 域，sMax 10412.2 |
| `.tmp/b1-arc-reparam/baseline/public/data/generated/full-profile.json`（pre-arc source-s 映射） | 1,504,703 | `163a0a6928c9ec45` | 11700 rows；`arrays.s` = source-s（§1.2） |
| `.tmp/b1-stair-redrape/baseline/public/data/generated/full-profile.json`（S0） | 1,649,654 | `b1c0a9e9ada4eb9a` | 任务分配时快照：11700 rows，sMax 8902.465390980335 |
| `test-results/world-v2-validation.json` | 27,122 | `390c61f1b1dc4961` | errors 0 / warnings 320 |
| `evidence/b-full-route-probe.json` | 36,354 | `c2e357e80ce8aa5c` | guideSha `08e43c31…`；F 242698 / R 230801 ticks，reached、stuck=false、0 fall（S1 走测） |

- 此快照之后若 full-profile 再变：`node scripts/audit-g2-corners.mjs` 直接重算；`--check` 只注册了 S0 与 S1 两个 sha，其他 sha 会提示「unregistered snapshot」并只验共享不变量（77 / 88.86 / 67-10-0 / 74-2-1 / 34 簇 / raw 239）。

### 1.2 口径（canonical）

- **step angle**：在行 i 取水平向量 `(i−1→i)` 与 `(i→i+1)` 的夹角 `acos(dot/(h1*h2))`（只用 x/z；与 `scripts/audit-after-bypass.mjs` 的 `badAngles` 同公式）。
- **eligible**：`hPrev ≥ 0.05 m && hNext ≥ 0.05 m`（`--hmin 0.05`）。当前 h<0.05 的步共 1633 个，全部 h<1e-6（= `arcLength.zeroLengthSteps` 1633，楼梯 riser 重复行）。不满足的步不参与 >30° 计数。**这就是「去 zero-length」的 G2 口径**。
- **threshold 30°** 是 reviewer 建议（`docs/reviews/b1-bypass-review.md` §3.2），**没有 owner 签字**。
- **s 域**：`arrays.s` / `arc s` = arc-length（累计水平距离）；`decisions.*.fromS/toS` 与 `stairSections` 原始值 / `source s` 是 source-s 域。本文表格两者都写：`arc s` 和 `src s`。
- **source-s 映射（S1，重建）**：S1 是 redrape 后的 13043 行，已不能逐行对齐 pre-arc 11700 行。重建：取 pre-arc baseline 的 source-s 数组，把 3 个 active `fullStairBypasses` 窗口的 slice 换成 raw-profile 的 s slice（8588: 86→492；8682: 115→676；8871: 124→500）→ 13043 行、单调；对 8588 redrape 窗口验证 `x/z` 与 `t=(s−fromS)/(toS−fromS)` 的线性误差 **0.0000 m**。重建后归因与 S0 完全一致（67/10/0，§1.3）。
- **origin**：取角点邻域 rows `{i−1,i,i+1}`，按 source-s 查 active 窗口（闭区间含端点）：三行都在同一窗内（且不在端点）= `candidate-interior`；否则只要有一行在窗内/端点上 = `candidate-seam`；都不是 = `raw`。窗口：pending fullBypasses / fullCurves / fullStairSmooths / fullStairBypasses + hairpin repair `[1874.6, fullExtensionToS=1914]`。
- **rawRelation**：在 raw-only profile 找 `|raw.s − src| ≤ 3` 的最近 >30° raw 角：`|Δ| ≤ 0.5°` → `same-as-raw`；raw 更高 → `reduced-from-raw`；找不到或 raw 更低 → `new`。
- **簇**：>30° 角按 arc s 升序，相邻 gap >30 m 切新簇 → 34 簇（C01…C34，簇号即升序）。

### 1.3 快照变动：S0 → S1（task-20 楼梯 redrape）

- task-21 在 ~17:43 分配时 full-profile 是 **S0 `b1c0a9e9`**（11700 rows，与任务文字里的 88.86°@arc6602.3 / 77 一步一致）。分析期间 **task-20 b1-stair-redrape** 依次把 8588/8682/8871 改成 `fullStairBypasses`（保行 re-drape / re-quantize）并重建（17:50–17:54）→ 当前 **S1 `08e43c31`**（13043 rows）。
- **77 个 >30° 角集合在两个快照逐角相同**：arc s 差 ≤ 4e-4 m（只在楼梯段之后整体有小偏移）、deg 逐角一致到 1e-4；只有 row index 变（例：7939.354: i 10233→11576；8376.360: i 10799→12142；8877.823: i 11673→13016）。因此来源、簇、tier 全部沿用，本文主表用 **S1 的 i**。
- 受影响的只是「总行数 / zero-length 计数」：rows 11700→13043，h<1e-6 824→1633，未过滤 >30° 1725→3343；**G2 的 eligible 口径仍 77 / 88.86°**。
- S1 下 source-s 重建后 origin 仍 67/10/0、rawRelation 74/2/1、34 簇；`--prescreen` 结果与 S0 相同（§5）。

### 1.4 复现

```
node scripts/audit-g2-corners.mjs                 # 摘要 + top15 + 34 簇
node scripts/audit-g2-corners.mjs --json          # 全量 JSON（corners[77] / clusters[34]）
node scripts/audit-g2-corners.mjs --prescreen     # 33 条 fillet 预筛 + 组合 what-if
node scripts/audit-g2-corners.mjs --check         # golden：S1 08e43c31 → 21/21 PASS
# S0（pre-redrape）仍可复核：
node scripts/audit-g2-corners.mjs --check --full .tmp/b1-stair-redrape/baseline/public/data/generated/full-profile.json --decisions .tmp/b1-stair-redrape/baseline/world-src/decisions/data-repairs.json
#   → golden check: 21/21 PASS (S0-pre-redrape-b1c0a9e9)
```

---

## 2. 全局复算

| 指标 | 值 |
|---|---:|
| eligible steps（hPrev,hNext≥0.05 m） | 9775 / 13042 |
| **>30°** | **77** |
| >40° / >45° / >50° / >60° / >70° / >80° | 57 / 48 / 39 / 28 / 15 / 7 |
| **maxStep** | **88.86°** @ arc s **6602.258**，row i=7469，src s 7468.0（`hPrev=0.997, hNext=0.995`，R） |
| 未过滤 >30°（含 zero-length 90° 伪影） | 3343（h<1e-6 步 1633；h<0.05 步 1633） |
| zeroLengthSteps（arcLength 合同） | 1633 |
| raw-only 同口径 | 239 个 >30°，max 179.43° @ source 10118.1 |
| 簇数 | 34（7 个 seam 簇 / 27 个 raw 簇） |
| 来源 | raw 67 / candidate-seam 10 / candidate-interior 0 |
| rawRelation | same-as-raw 74 / reduced-from-raw 2 / new 1 |

- 与 `evidence/b1-arc-reparam.json` 的 `geometryAfter` 逐项一致（88.86 / 6602.3 / 77）；当时是 S0，S1 同值。**旧文档的「@7469」是 source-s；arc 域是 6602.258，行号也是 i=7469（巧合同数）。**
- raw-only 239 中包括 3 个 ~179.4° 的 U 形折返（source 1881、3802、10118.1）；候选后 max 已降到 88.86°。239→77 的差不能逐一对账（raw 13042 行 vs 候选 13043 行），能逐角对上的 74 个是 same-as-raw。
- 不能拿 `audit-after-bypass.json` 的 `geometry.badAngles`（含 1633 个 90° riser 伪影；redrape 后更大）来当 G2 证据。

---

## 3. 来源归因（核心）

### 3.1 汇总（origin × rawRelation）

| origin | same-as-raw | reduced-from-raw | new | 合计 |
|---|---:|---:|---:|---:|
| raw | 67 | 0 | 0 | 67 |
| candidate-seam | 7 | 2 | 1 | 10 |
| candidate-interior | 0 | 0 | 0 | 0 |
| **合计** | **74** | **2** | **1** | **77** |

- **candidate-interior = 0**：没有任何 >30° 角落在候选窗口内部（不是在窗里由曲线/直弦产生）。
- **candidate-seam 10** = 角点邻域 {i−1,i,i+1} 碰到 active 窗口的端点（见 §3.2）。其中 **7 个是 raw 同角残差**（raw 原本就是同角；候选窗口端点刚好切在 raw 拐角上）、**2 个 raw 更大但候选削弱后残余**、**1 个是新角**。
- **raw 67** 全部 same-as-raw（同点同角）→ 纯 raw 折线债。

### 3.2 candidate-seam 10 详表（窗口端点/接缝）

| seam | arc s | deg° | i | src s | 窗口（source-s） | 边界 | raw 同点角° | rawRelation |
|---|---:|---:|---:|---:|---|---|---:|---|
| S01 | 1872.586 | 63.89 | 1875 | 1874.6 | `hairpin-chord-candidate` | start | — | new |
| S02 | 1889.678 | 38.50 | 1915 | 1914 | `hairpin-chord-candidate` | end | 87.1 | reduced-from-raw |
| S03 | 4931.367 | 49.86 | 5625 | 5624 | `b1-5660-zigzag-bypass` | start | 49.9 | same-as-raw |
| S04 | 5481.470 | 71.12 | 6297 | 6296 | `b1-6264-loop-bypass` | end | 71.1 | same-as-raw |
| S05 | 8094.865 | 34.50 | 11732 | 9103.1 | `b1-9211-long-bypass` | start | 34.5 | same-as-raw |
| S06 | 8445.013 | 51.15 | 12211 | 9582.1 | `b1-9638-zone15-bypass` | start | 51.1 | same-as-raw |
| S07 | 8507.514 | 32.30 | 12387 | 9758.1 | `b1-9858-zone16-bypass` | start | 32.3 | same-as-raw |
| S08 | 8508.369 | 32.51 | 12388 | 9759.1 | `b1-9858-zone16-bypass` | start | 32.2 | same-as-raw |
| S09 | 8598.735 | 75.20 | 12490 | 9861.1 | `b1-9858-zone16-bypass + b1-9863-zone16-bypass` | junction | 96.2 | reduced-from-raw |
| S10 | 8626.919 | 58.78 | 12524 | 9895.1 | `b1-9909-hermite` | start | 58.8 | same-as-raw |

- 边界：`start` = 邻域含窗口 fromS；`end` = 含 toS；`junction` = 两端各属一个窗口（11147 在 b1-9858 的 toS 9860.1 与 b1-9863 的 fromS 9861.1 之间）。
- 「raw 同点角」= raw-only profile 里 `|raw.s−src|≤3` 的最近 >30° 角；`reduced-from-raw` 的两个：**1915**（raw 87.1 @1911 → 现 38.5）、**11147**（raw 96.2 @9861.1 → 现 75.2）。**1875** 在 raw 邻域内没有 >30° 角 → `new`。

### 3.3 读法：candidate-seam ≠ 一定是候选造成的；不要用 decision 的 alignment 数字

- 10 个 seam 角里 7 个 `same-as-raw`：**候选窗口是从 raw 拐角端点开始/结束的，所以把 raw 残角留在 seam 上**（窗口替换了拐角之后的行，没覆盖拐角本身）。真正的「候选造成」只有 **1875**（hairpin chord 入口新角），另 2 个（1915、11147）是「候选取消了大部分但仍 >30 的残角」。
- decisions 里的 “alignment / tangent mismatch” 数值不是折线实际转向：它们多按端点 stored `tx/tz` 或出向切线算，**不等于进入方向到出向的折线转角**。实测对比（本文 `--json` 的 headingIn/Out）：
  - `b1-5660-zigzag-bypass` decision 写「tangent mismatch ~18–23°」→ seam 5625 实际 **49.86°**（-64.7→-114.6）。
  - `b1-6264-loop-bypass` 写「alignment ~4.3°」→ seam 6297 实际 **71.12°**（-94.6→-165.7，窗口 toS 之后 1 行）。
  - `b1-9211-long-bypass` 4.1° → seam 10389 实际 **34.50°**（43.0→77.5）。
  - `b1-9638-zone15-bypass` 0° → seam 10868 实际 **51.15°**（44.0→95.2）。
  - `b1-9858-zone16-bypass` 1.4° → seam 11044/11045 实际 **32.30° + 32.51°**（123.5→155.8→-171.7，两步折弯）。
  - `b1-9863-zone16-bypass` 3.8° → seam 11147 实际 **75.20°**（-155.8→-80.6）。
  - `b1-9909-hermite` 写「best start-angle 51°」→ seam 11181 实际 **58.78°**（-17.5→-76.3）。
  → 后续任何「边界角/alignment」引用都应改用折线实测转角（`audit-g2-corners --json` 的 `deg` / `headingInDeg` / `headingOutDeg`）。

### 3.4 三个非 same-as-raw 角的来龙去脉

- **1875 · 63.89°（new）**：hairpin `hairpin-chord-candidate` 的入口 1874.6。入向 -157.9° → chord 方向 -94.0°；raw 在 1874.6 附近没有 >30° 角（原路在 1877–1881 才转）。是 **chord 入口新角** → T1 修（F01）。
- **1915 · 38.50°（reduced）**：chord 终点 1914 → raw 恢复：163.2° → -158.3°；raw 原在 1911 有 87.1° 角（chord + `b1-1896-corner-fillet` 把它降到 38.5，但仍 >30）。→ T1 修（F02）。
- **11147 · 75.20°（reduced）**：b1-9858 的 toS 9860.1 与 b1-9863 的 fromS 9861.1 之间的 junction：-155.8° → -80.6°；raw 在 9861.1 原为 96.2°。→ T1 修（F08，见 §5.2）。

---

## 4. 34 簇 与 77 个 >30° 全表

### 4.1 簇表（arc s gap >30 m；tier / 预筛 fix 见 §5）

| 簇 | arc s 范围 | n | max° | 来源 | rawRelation | 档位 | 预筛 fix | 处置 |
|---|---:|---:|---:|---|---|---|---|---|
| C01 | 30.0–40.7 | 2 | 84.42 | raw×2 | same×2 | T2 | F10 | fix P1 |
| C02 | 93.7–93.7 | 1 | 65.97 | raw×1 | same×1 | T2 | F11 | fix P1 |
| C03 | 131.4–131.4 | 1 | 69.91 | raw×1 | same×1 | T2 | F12 | fix P1 |
| C04 | 1429.3–1438.0 | 2 | 65.75 | raw×2 | same×2 | T2 | F13 | fix P1 |
| C05 | 1798.9–1808.0 | 6 | 82.87 | raw×6 | same×6 | T3 | F30 | fix P2 |
| C06 | 1872.6–1889.7 | 2 | 63.89 | seam×2 | reduced×1 + new×1 | T1 | F01, F02 | fix P0 |
| C07 | 3755.1–3777.2 | 2 | 76.52 | raw×2 | same×2 | T2 | F14 | fix P1 |
| C08 | 3958.0–3984.9 | 4 | 80.33 | raw×4 | same×4 | T3 | F33 | fix P2 |
| C09 | 4913.7–4931.4 | 3 | 61.82 | raw×2 + seam×1 | same×3 | T1 | F03 | fix P0 |
| C10 | 5033.8–5043.7 | 2 | 42.23 | raw×2 | same×2 | T2 | F15 | fix P1 |
| C11 | 5273.9–5273.9 | 1 | 43.00 | raw×1 | same×1 | T2 | F16 | fix P1 |
| C12 | 5481.5–5485.5 | 2 | 71.12 | raw×1 + seam×1 | same×2 | T1 | F04 | fix P0 |
| C13 | 5524.4–5524.4 | 1 | 32.35 | raw×1 | same×1 | T2 | F17 | fix P1 |
| C14 | 5648.3–5656.8 | 2 | 84.56 | raw×2 | same×2 | T2 | F18 | fix P1 |
| C15 | 5721.7–5743.5 | 2 | 48.19 | raw×2 | same×2 | T3 | F31 | fix P2 |
| C16 | 5805.2–5805.2 | 1 | 56.39 | raw×1 | same×1 | T2 | F19 | fix P1 |
| C17 | 5919.0–5919.0 | 1 | 61.14 | raw×1 | same×1 | T2 | F20 | fix P1 |
| C18 | 5987.0–5987.0 | 1 | 49.20 | raw×1 | same×1 | T2 | F21 | fix P1 |
| C19 | 6021.8–6029.7 | 2 | 60.63 | raw×2 | same×2 | T2 | F22 | fix P1 |
| C20 | 6140.8–6168.4 | 4 | 66.32 | raw×4 | same×4 | T3 | F32 | fix P2 |
| C21 | 6302.1–6317.9 | 4 | 68.69 | raw×4 | same×4 | T4 | — | waiver 候选 |
| C22 | 6427.8–6427.8 | 1 | 45.33 | raw×1 | same×1 | T2 | F23 | fix P1 |
| C23 | 6459.7–6463.1 | 4 | 58.83 | raw×4 | same×4 | T2 | F24 | fix P1 |
| C24 | 6560.7–6602.3 | 6 | 88.86 | raw×6 | same×6 | T4 | — | waiver 候选 |
| C25 | 7172.7–7172.7 | 1 | 30.29 | raw×1 | same×1 | T2 | F25 | fix P1 |
| C26 | 7939.4–7948.2 | 3 | 38.24 | raw×3 | same×3 | T2 | F26 | fix P1 |
| C27 | 8009.0–8012.0 | 2 | 75.81 | raw×2 | same×2 | T2 | F27 | fix P1 |
| C28 | 8086.9–8094.9 | 2 | 78.49 | raw×1 + seam×1 | same×2 | T1 | F05 | fix P0 |
| C29 | 8376.4–8376.4 | 1 | 45.60 | raw×1 | same×1 | T2 | F28 | fix P1 |
| C30 | 8445.0–8445.0 | 1 | 51.15 | seam×1 | same×1 | T1 | F06 | fix P0 |
| C31 | 8507.5–8508.4 | 2 | 32.51 | seam×2 | same×2 | T1 | F07 | fix P0 |
| C32 | 8598.7–8626.9 | 2 | 75.20 | seam×2 | same×1 + reduced×1 | T1 | F08, F09 | fix P0 |
| C33 | 8764.1–8771.0 | 2 | 55.86 | raw×2 | same×2 | T2 | F29 | fix P1 |
| C34 | 8877.8–8893.6 | 4 | 83.53 | raw×4 | same×4 | T4 | — | waiver 候选 |

- 「档位」：**T1** = seam 簇（先修）/ **T2** = raw 低位移 / **T3** = raw 中位移 / **T4** = raw 大位移（无低位移单 fillet 候选 → waiver 候选）。
- 7 个 T1 簇里含 4 个 raw 同簇角（C09 的 5607/5608、C12 的 6301、C28 的 10381）；对应 fillet 窗口一并覆盖它们。

### 4.2 每个 >30° step（77 行，按 arc s 升序）

| # | arc s | i | deg° | 转 | src s | 来源 | rawRel | 簇 | 建议 |
|---:|---:|---:|---:|:--:|---:|---|---|:--:|---|
| 1 | 30.0 | 30 | 67.88 | R | 30 | raw | same | C01 | T2·F10 |
| 2 | 40.7 | 41 | 84.42 | L | 41 | raw | same | C01 | T2·F10 |
| 3 | 93.7 | 94 | 65.97 | L | 94 | raw | same | C02 | T2·F11 |
| 4 | 131.4 | 132 | 69.91 | R | 132 | raw | same | C03 | T2·F12 |
| 5 | 1429.3 | 1430 | 65.75 | R | 1430 | raw | same | C04 | T2·F13 |
| 6 | 1438.0 | 1439 | 45.78 | L | 1439 | raw | same | C04 | T2·F13 |
| 7 | 1798.9 | 1800 | 35.94 | L | 1800 | raw | same | C05 | T3·F30 |
| 8 | 1799.6 | 1801 | 58.06 | L | 1801 | raw | same | C05 | T3·F30 |
| 9 | 1801.6 | 1803 | 66.46 | R | 1803 | raw | same | C05 | T3·F30 |
| 10 | 1805.2 | 1807 | 82.87 | L | 1807 | raw | same | C05 | T3·F30 |
| 11 | 1807.2 | 1809 | 32.86 | R | 1809 | raw | same | C05 | T3·F30 |
| 12 | 1808.0 | 1810 | 56.60 | R | 1810 | raw | same | C05 | T3·F30 |
| 13 | 1872.6 | 1875 | 63.89 | R | 1874.6 | seam S01 | new | C06 | T1·F01 |
| 14 | 1889.7 | 1915 | 38.50 | R | 1914 | seam S02 | reduced | C06 | T1·F02 |
| 15 | 3755.1 | 4448 | 76.52 | L | 4447 | raw | same | C07 | T2·F14 |
| 16 | 3777.2 | 4470 | 65.12 | R | 4469 | raw | same | C07 | T2·F14 |
| 17 | 3958.0 | 4651 | 31.33 | L | 4650 | raw | same | C08 | T3·F33 |
| 18 | 3968.9 | 4662 | 31.31 | R | 4661 | raw | same | C08 | T3·F33 |
| 19 | 3971.0 | 4664 | 80.33 | L | 4663 | raw | same | C08 | T3·F33 |
| 20 | 3984.9 | 4678 | 54.97 | R | 4677 | raw | same | C08 | T3·F33 |
| 21 | 4913.7 | 5607 | 36.66 | R | 5606 | raw | same | C09 | T1·F03 |
| 22 | 4914.3 | 5608 | 61.82 | R | 5607 | raw | same | C09 | T1·F03 |
| 23 | 4931.4 | 5625 | 49.86 | L | 5624 | seam S03 | same | C09 | T1·F03 |
| 24 | 5033.8 | 5773 | 42.23 | L | 5772 | raw | same | C10 | T2·F15 |
| 25 | 5043.7 | 5783 | 37.30 | R | 5782 | raw | same | C10 | T2·F15 |
| 26 | 5273.9 | 6078 | 43.00 | R | 6077 | raw | same | C11 | T2·F16 |
| 27 | 5481.5 | 6297 | 71.12 | L | 6296 | seam S04 | same | C12 | T1·F04 |
| 28 | 5485.5 | 6301 | 34.77 | L | 6300 | raw | same | C12 | T1·F04 |
| 29 | 5524.4 | 6340 | 32.35 | R | 6339 | raw | same | C13 | T2·F17 |
| 30 | 5648.3 | 6464 | 72.77 | R | 6463 | raw | same | C14 | T2·F18 |
| 31 | 5656.8 | 6473 | 84.56 | L | 6472 | raw | same | C14 | T2·F18 |
| 32 | 5721.7 | 6538 | 45.96 | R | 6537 | raw | same | C15 | T3·F31 |
| 33 | 5743.5 | 6560 | 48.19 | R | 6559 | raw | same | C15 | T3·F31 |
| 34 | 5805.2 | 6622 | 56.39 | L | 6621 | raw | same | C16 | T2·F19 |
| 35 | 5919.0 | 6736 | 61.14 | R | 6735 | raw | same | C17 | T2·F20 |
| 36 | 5987.0 | 6804 | 49.20 | L | 6803 | raw | same | C18 | T2·F21 |
| 37 | 6021.8 | 6839 | 60.63 | R | 6838 | raw | same | C19 | T2·F22 |
| 38 | 6029.7 | 6847 | 49.15 | L | 6846 | raw | same | C19 | T2·F22 |
| 39 | 6140.8 | 6987 | 66.32 | R | 6986 | raw | same | C20 | T3·F32 |
| 40 | 6143.7 | 6990 | 56.53 | L | 6989 | raw | same | C20 | T3·F32 |
| 41 | 6167.7 | 7014 | 50.19 | R | 7013 | raw | same | C20 | T3·F32 |
| 42 | 6168.4 | 7015 | 31.10 | R | 7014 | raw | same | C20 | T3·F32 |
| 43 | 6302.1 | 7149 | 57.88 | L | 7148 | raw | same | C21 | waiver 候选 (T4) |
| 44 | 6308.0 | 7155 | 68.69 | R | 7154 | raw | same | C21 | waiver 候选 (T4) |
| 45 | 6313.9 | 7161 | 43.12 | R | 7160 | raw | same | C21 | waiver 候选 (T4) |
| 46 | 6317.9 | 7165 | 43.28 | L | 7164 | raw | same | C21 | waiver 候选 (T4) |
| 47 | 6427.8 | 7275 | 45.33 | R | 7274 | raw | same | C22 | T2·F23 |
| 48 | 6459.7 | 7307 | 44.45 | L | 7306 | raw | same | C23 | T2·F24 |
| 49 | 6460.4 | 7308 | 45.00 | L | 7307 | raw | same | C23 | T2·F24 |
| 50 | 6462.4 | 7310 | 35.86 | R | 7309 | raw | same | C23 | T2·F24 |
| 51 | 6463.1 | 7311 | 58.83 | R | 7310 | raw | same | C23 | T2·F24 |
| 52 | 6560.7 | 7427 | 83.68 | L | 7426 | raw | same | C24 | waiver 候选 (T4) |
| 53 | 6562.6 | 7429 | 63.39 | R | 7428 | raw | same | C24 | waiver 候选 (T4) |
| 54 | 6583.5 | 7450 | 44.72 | L | 7449 | raw | same | C24 | waiver 候选 (T4) |
| 55 | 6587.5 | 7454 | 42.05 | R | 7453 | raw | same | C24 | waiver 候选 (T4) |
| 56 | 6588.3 | 7455 | 41.08 | R | 7454 | raw | same | C24 | waiver 候选 (T4) |
| 57 | 6602.3 | 7469 | 88.86 | R | 7468 | raw | same | C24 | waiver 候选 (T4) |
| 58 | 7172.7 | 8123 | 30.29 | L | 8122 | raw | same | C25 | T2·F25 |
| 59 | 7939.4 | 11576 | 32.44 | L | 8947.1 | raw | same | C26 | T2·F26 |
| 60 | 7947.4 | 11584 | 38.03 | L | 8955.1 | raw | same | C26 | T2·F26 |
| 61 | 7948.2 | 11585 | 38.24 | L | 8956.1 | raw | same | C26 | T2·F26 |
| 62 | 8009.0 | 11646 | 31.16 | L | 9017.1 | raw | same | C27 | T2·F27 |
| 63 | 8012.0 | 11649 | 75.81 | R | 9020.1 | raw | same | C27 | T2·F27 |
| 64 | 8086.9 | 11724 | 78.49 | L | 9095.1 | raw | same | C28 | T1·F05 |
| 65 | 8094.9 | 11732 | 34.50 | R | 9103.1 | seam S05 | same | C28 | T1·F05 |
| 66 | 8376.4 | 12142 | 45.60 | L | 9513.1 | raw | same | C29 | T2·F28 |
| 67 | 8445.0 | 12211 | 51.15 | R | 9582.1 | seam S06 | same | C30 | T1·F06 |
| 68 | 8507.5 | 12387 | 32.30 | R | 9758.1 | seam S07 | same | C31 | T1·F07 |
| 69 | 8508.4 | 12388 | 32.51 | R | 9759.1 | seam S08 | same | C31 | T1·F07 |
| 70 | 8598.7 | 12490 | 75.20 | R | 9861.1 | seam S09 | reduced | C32 | T1·F08 |
| 71 | 8626.9 | 12524 | 58.78 | L | 9895.1 | seam S10 | same | C32 | T1·F09 |
| 72 | 8764.1 | 12902 | 35.63 | R | 10273.1 | raw | same | C33 | T2·F29 |
| 73 | 8771.0 | 12909 | 55.86 | L | 10280.1 | raw | same | C33 | T2·F29 |
| 74 | 8877.8 | 13016 | 83.53 | R | 10387.1 | raw | same | C34 | waiver 候选 (T4) |
| 75 | 8882.7 | 13021 | 78.97 | L | 10392.1 | raw | same | C34 | waiver 候选 (T4) |
| 76 | 8889.6 | 13028 | 70.46 | L | 10399.1 | raw | same | C34 | waiver 候选 (T4) |
| 77 | 8893.6 | 13032 | 40.25 | R | 10403.1 | raw | same | C34 | waiver 候选 (T4) |

- `#` = arc s 升序编号；`来源` 的 `seam Sxx` 对应 §3.2；`rawRel`：same / reduced / new；`建议` 的 `T1·F01` 对应 §5 的 fillet 候选；`waiver 候选 (T4)` 见 §6。
- 完整字段（headingIn/Out、hPrev/hNext、rawAngle、boundary）在 `node scripts/audit-g2-corners.mjs --json` 的 `corners[]`。

---

## 5. 修复候选预筛（in-memory only；**未改任何文件**）

### 5.1 方法

- 在内存里复制当前 full-profile，把 `fullCurves(tangentMode:'geometric')` 的构造原样套到 `[fromS,toS]`：`p0=curAt(fromS)`、`p3=curAt(toS)`、`t0= normalize(next−p0)`、`t3=normalize(p3−prev)`、`p1=p0+t0·pull`、`p2=p3−t3·pull`、`n=round(toS−fromS)`、三次 Bezier 采样、`y` 线性；**其余行不动**。
- 对每条候选只算：`postMax` = 该窗口 ±3 m 内 eligible 的最大 step angle；`postSlope` = 窗口内最大坡度（h≥0.05）；`dev` = 相对原路径的最大水平位移。
- `window` 用 **source-s**；endpoint 必须是当前 snapshot 里存在的 source-s 行（从 snapshot 的 src 值里挑）。**追加到 `decisions.fullCurves` 数组末尾**（build 按数组顺序施加 fullCurves；不能插在已有 fullCurve 前）。
- 预览命令：`node scripts/audit-g2-corners.mjs --prescreen`（数字来自本文件同一次运行）。

### 5.2 33 条 fillet 预筛表（T1 9 + T2 20 + T3 4）

| fix | 档 | 簇 | fromS→toS（source-s） | pull | post max° | post maxSlope° | 位移 m | 覆盖 # |
|---|---|:--:|---|---:|---:|---:|---:|---|
| F01 | T1 | C06 | 1874→1878.6 | 1 | 27.88 | 16.13 | 0.2 | 13 |
| F02 | T1 | C06 | 1913.6→1916 | 0.5 | 28.65 | 8.39 | 0.1 | 14 |
| F03 | T1 | C09 | 5604→5626 | 6 | 21.75 | 0.87 | 1.01 | 21, 22, 23 |
| F04 | T1 | C12 | 6294→6302 | 3 | 20.45 | 1.04 | 0.48 | 27, 28 |
| F05 | T1 | C28 | 9093.1→9104.1 | 5 | 25.5 | 7.98 | 0.64 | 64, 65 |
| F06 | T1 | C30 | 9577.1→9583.1 | 2 | 27.78 | 17.5 | 0.24 | 67 |
| F07 | T1 | C31 | 9757.1→9760.1 | 1 | 24.65 | 5.81 | 0.16 | 68, 69 |
| F08 | T1 | C32 | 9856.1→9865.1 | 4 | 28.01 | 10.07 | 0.48 | 70 |
| F09 | T1 | C32 | 9894.1→9899.1 | 1.5 | 29.2 | 9.74 | 0.29 | 71 |
| F10 | T2 | C01 | 28→43 | 6 | 25.54 | 0.94 | 0.6 | 1, 2 |
| F11 | T2 | C02 | 92→99 | 3 | 27.82 | 1.27 | 0.46 | 3 |
| F12 | T2 | C03 | 126→134 | 3 | 24.85 | 0.96 | 0.41 | 4 |
| F13 | T2 | C04 | 1428→1440 | 5 | 22.76 | 4.51 | 0.57 | 5, 6 |
| F14 | T2 | C07 | 4444→4472 | 10 | 11.85 | 5.7 | 1 | 15, 16 |
| F15 | T2 | C10 | 5771→5783 | 3 | 20.41 | 23.25 | 0.33 | 24, 25 |
| F16 | T2 | C11 | 6075→6078 | 1.25 | 24.58 | 23.96 | 0.16 | 26 |
| F17 | T2 | C13 | 6338→6340 | 1 | 24.72 | 1.17 | 0.07 | 29 |
| F18 | T2 | C14 | 6461→6474 | 4 | 27.3 | 2.22 | 0.89 | 30, 31 |
| F19 | T2 | C16 | 6619→6625 | 2.5 | 27.57 | 0.26 | 0.27 | 34 |
| F20 | T2 | C17 | 6733→6741 | 3 | 25.25 | 0 | 0.38 | 35 |
| F21 | T2 | C18 | 6801→6805 | 2 | 26 | 0 | 0.19 | 36 |
| F22 | T2 | C19 | 6836→6847 | 4 | 26.95 | 0 | 0.41 | 37, 38 |
| F23 | T2 | C22 | 7272→7275 | 1.25 | 25.48 | 7.24 | 0.17 | 47 |
| F24 | T2 | C23 | 7305→7311 | 1 | 27.11 | 10.73 | 0.6 | 48, 49, 50, 51 |
| F25 | T2 | C25 | 8121→8123 | 1 | 23.53 | 15.45 | 0.07 | 58 |
| F26 | T2 | C26 | 8945.1→8957.1 | 2.5 | 23.39 | 9.42 | 0.45 | 59, 60, 61 |
| F27 | T2 | C27 | 9015.1→9021.1 | 1 | 27.63 | 10.9 | 0.56 | 62, 63 |
| F28 | T2 | C29 | 9510.1→9515.1 | 2 | 26.78 | 4.97 | 0.24 | 66 |
| F29 | T2 | C33 | 10271.1→10282.1 | 5 | 22.42 | 0 | 0.39 | 72, 73 |
| F30 | T3 | C05 | 1796→1814 | 6 | 6.81 | 3.44 | 1.04 | 7, 8, 9, 10, 11, 12 |
| F31 | T3 | C15 | 6534→6561 | 1 | 25.17 | 0.58 | 2.25 | 32, 33 |
| F32 | T3 | C20 | 6983→7016 | 3 | 21 | 21.87 | 1.79 | 39, 40, 41, 42 |
| F33 | T3 | C08 | 4649→4687 | 20 | 9.59 | 7.93 | 2.12 | 17, 18, 19, 20 |

- 覆盖 # = 该 fillet 消掉的角（§4.2 的 #）；C06 用 F01/F02 两条（1875 / 1915），C32 用 F08/F09 两条（11147 / 11181），其余一簇一条。
- 所有候选把窗口内 max 压到 ≤29.2°；`post maxSlope` 最大 23.96°（F16 C11）/ 23.25°（F15 C10）/ 21.87°（F32 C20）——都在 50° 坡度线内（坡度是本地值，全路线 max 36.49° 不变）。

### 5.3 组合 what-if（仅内存顺序应用 33 条；**未落盘 / 未 rebuild**）

| 阶段 | 应用 fix | >30° 剩 | 说明 |
|---|---:|---:|---|
| 当前 S1 | — | **77** | max 88.86° @ 6602.258，34 簇 |
| T1 (seam) | F01–F09 (9) | **63** | 7 seam 簇的 14 角清零；seam 10→0 |
| +T2 | +F10–F29 (20) | **30** | 20 簇 33 角清零 |
| +T3 | +F30–F33 (4) | **14** | 只剩 T4：C21(4)/C24(6)/C34(4) |

- 全部 33 条：rows 13043→**13042**；sMax 8902.464951→**8881.037**；maxStep 仍 **88.86°**（C24；arc 6583.712，src 7468.0）；maxSlope（h≥0.05）**36.49°** 不变。
- 剩下的 14 个 >30°：
  - arc 6284.7 / 57.88°；arc 6290.7 / 68.69°；arc 6296.5 / 43.12°；arc 6300.6 / 43.28°；arc 6542.2 / 83.68°；arc 6544.1 / 63.39°；arc 6564.9 / 44.72°；arc 6569 / 42.05°；arc 6569.7 / 41.08°；arc 6583.7 / 88.86°；arc 8856.4 / 83.53°；arc 8861.3 / 78.97°；arc 8868.1 / 70.46°；arc 8872.2 / 40.25°。
- 这些数字只是几何预筛：**没有 rebuild、没有 after-bypass、没有走测、没有 visual 同源**。要采信必须按 §7 走完整链。

### 5.4 T4 的 wide-window 备选（不推荐，仅记录）

- 单条 fillet 在搜索盒（±10–16 source-s、pull≤15–30）里找不到 ≤1.0 m 位移的解，但放宽后可以：C21 `7138→7165 pull10`（16.2°，dev 3.55 m）、C24 `7417→7475 pull12`（7.6°，dev 4.28 m）、C34 `10381.1→10404.1 pull10`（25.1°，dev 3.09 m）。位移 3–4 m，after-bypass 风险大 → 不作默认推荐。
- C08 的宽窗解 `4649→4687 pull20`（9.6°，dev 2.12 m）已作为 F33 放进 T3。

### 5.5 采信前必须做的

- 改 decisions → `node scripts/build-world.mjs` → `node scripts/audit-after-bypass.mjs`（**须 0 flagged / 0 zones**）→ `node tests/probe-full-route.mjs` 双向（reached、stuck=false、fallRespawns=0）→ `node scripts/audit-g2-corners.mjs --prescreen` 复核 → ledger / gate。
- **预筛不是 clearance 证据**：fillet 改线会动 collision ribbon 与 guide；after-bypass 0 是上一状态的事实，不能假定新状态仍是 0。T1 的 F03（C09，dev 1.01 m）和 T3 的 F31（2.25 m）尤其要先看。
- 不要直接改 build 里的 fullCurves 逻辑，也不要把预筛窗口写成 accepted：只是 candidate。

---

## 6. Waiver 建议（**未签；不能当例外**）

- **现状**：`docs/gates/B.md` 无 waiver 条目（无 owner / signedAt）；B1-status 也写「未签的 waiver 不能当例外」。G2 的数值阈值（reviewer 建议 ≤30°、minR≥4 m）同样**没有 owner 签字**。→ 今天 G2 只能记 **FAIL（建议阈值） / NOT DONE（阈值签字）**。
- **建议的 waiver 对象（需 owner 签，二选一）**：

| 方案 | 覆盖 | 对应处置 | 说明 |
|---|---:|---|---|
| **W-A（推荐）** | T4 的 14 个 raw 角：C21(4)+C24(6)+C34(4) | T1–T3 33 条 fillet + W-A | 33 条预筛把 77→14；剩 14 全 raw same-as-raw；单 fillet 需 3.1–4.3 m 位移，风险高不硬修 |
| **W-B（最省事）** | 全部 raw 残角 67 个（T2–T4 的 27 簇） | 只修 T1 的 10 seam（9 条） | raw 是原折线旧债（67/67 same-as-raw）；修 T1 后 77→63，其余 waive |
| W-C（不推荐） | 全部 77 角 | 不修 | 会把 1875 新角等一起 waive；与「候选造成的一律修」冲突 |

- **waiver 文本必须含**：id；scope（绑 `full-profile sha256 08e43c31…` + §4.2 的 # 列表 / 或 §4.1 的簇列表）；被接受为例外的阈值（≤30°）；owner；signedAt；依据（本文 + `audit-g2-corners --check`）；条件（几何一改即失效重审；重跑 audit；只能写「G2 waiver accepted (owner)」，**不得写 G2 PASS**；不得称 bridge/overpass）；到期/复审条件。
- **不签的话**：T2–T4 的 27 簇必须继续用 fillet 消（T2/T3 有 24 条预筛，T4 3 簇只有 wide-window 解）→ 才可能在建议阈值下说 G2 通过；而且阈值本身仍要 owner 签。
- **严禁**：把 `same-as-raw` 当「不算」；把未签 waiver 写成 accepted exception；引用 decision 的 alignment 数字当边界角；拿未过滤的 3343 或旧 1725 当 G2 数字。

---

## 7. 建议下一步（未做，供 lead / owner 决定）

1. **P0 决定 gate 姿态**：先签阈值（≤30° 等）；选 W-A 或 W-B；`docs/gates/B.md` 记 waiver 条目（含 sha）。**不签 = 只有全修。**
2. **P0 修 T1（9 条 F01–F09）**：在 `world-src/decisions/data-repairs.json` 的 `fullCurves` **末尾**追加 9 条 `hermite-fillet`（`tangentMode:'geometric'`, `pull0=pull1=pull`, `status:'candidate-pending-field-validation'`, `confidence:'designed'`，id 建议 `b1-g2-fillet-c06-1875` 等）；**每条窗口 / pull 取 §5.2 表**。→ build → after-bypass（须 0）→ 双向 probe → `audit-g2-corners --prescreen`（期望 77→63，seam 10→0）→ 记 ledger。
3. **P1 修 T2（20 条 F10–F29）**，**P2 修 T3（4 条 F30–F33）**：可分批验证；每批后同上。预期 63→30→14。
4. **waiver**：W-A（14 角）或 W-B（67 角）；由 owner 在 `docs/gates/B.md` 签字（今天无）。
5. **重跑/更新**：`node scripts/audit-g2-corners.mjs --check` 若 gold sha 不是 S0/S1 会提示 unregistered（只验共享不变量）；把新 snapshot 的 rows / sMax / 绿计数记入 ledger；更新 `docs/gates/B1-status.md` 的 G2 行。
6. 即使 G2 关闭，仍有 G4（visual 同源）/ G5（站）/ G6（per-tick trace）/ G7（blocking validator）旧债 → **B1 仍非 PASS**。

---

## 8. 未做 / 局限 / 风险

- 只做了 **单步转角** 的归因；**没有**重算全路线 minRadius / 等弧长重采样 / 自交重叠（原有 g2-check 只覆盖 candidate window）。
- 预筛只算 **局部**（窗口 ±3 m）的 step angle / slope / 位移：**没有**做 rebuild、after-bypass、双向 probe、visual 同源、站/portal 影响；**不能**当 clearance 证据。
- 预筛的 pool 只搜了 source-s ±10–16、pull≤15–30 的对称 pull 盒；T4 的 wide 解不是不存在，只是位移大不推荐。
- 分析期间快照从 S0 b1c0a9e9（11700）变成 S1 08e43c31（13043，task-20 redrape）；本文以 S1 为主表、S0 复核一致（§1.3）。若后续再变，`--check` 会提示 unregistered。
- **未改** build / decisions / full-profile / world.v2；未提交任何 waiver；未改 gate。

---

## 附录 A：S1 → S0 的 77 角不变性（复核）

- 逐角比较（arc s、deg）：`arcS` 差 max 4e-4 m（楼梯段之后），deg 差 < 1e-4；77/77 同集合。例：arc 7939.354 → i 10233(S0)→11576(S1)；8376.360 → 10799→12142；8877.823 → 11673→13016。
- S0 用 `--check --full .tmp/b1-stair-redrape/baseline/.../full-profile.json --decisions .tmp/.../data-repairs.json` 21/21 PASS；S1 用 `--check` 21/21 PASS。
- S0 未过滤 >30° 1725（h<1e-6 824）、S1 3343（h<1e-6 1633）；eligible 都是 77。

## 附录 B：audit-g2-corners.mjs 输出字段（--json）

- `inputs`：fullProfile/decisions/rawProfile/sourceMap 的 path、bytes、sha256；`sourceMap.reconstructed=true` 时给 `reconstruction.windows`（3 个 stair window 的 oldRows/rawRows）。
- `summary`：`overThreshold 77`、`maxStepDeg 88.86`、`maxStepAt{i,arcS,sourceS}`、`byThreshold`、`origin`、`rawRelation`、`clusters 34`、`seamClusters`、`rawProfile`。
- `clusters[]`：id、arcS0/1、sourceS0/1、count、maxDeg、cornerIdxs、origins、rawRelations、seamWindows。
- `corners[]`：idx（arc 序）、degRank、i、arcS、sourceS、deg、hPrev、hNext、headingInDeg、headingOutDeg、turnSign、origin、windows、boundary、rawAngleDeg、rawAngleAtSourceS、rawRelation、cluster。
- `--prescreen`：`fixes[]`（fid、tier、cluster、fromS、toS、pull、postMaxDeg、postMaxSlopeDeg、maxDeviationM）、`combined`（rowsBefore/After、sMaxBefore/After、over30After、maxStep*After、maxSlopeDegAfter、remaining）、`notes`。
- `--check`：`goldenCheck{snapshot, registered, passed, total, checks[]}`；21 项：snapshot/rows/sMax/unfilteredOver30/hLt1e6/hLtHmin + 共享不变量 15 项。


---

## 9. task-23 实施结果 — T1 + T2 + T3(rev2) 已落地（2026-12-19 18:2x +08，b1-g2-fillet-fixer）

> 本节由 task-23 追加；§1–§8 是 task-21 的只读分析，数字仍绑定 S1 `08e43c31…`，保留不动。
> **新快照**：full-profile `5c771414a5ae006e…`（1,906,963 B，**13042 行**，sMax **8880.762113**，zeroLengthSteps 1633）
> world contentHash **`2fc64878f3402750`**（world sha `0fde3874defee2bd…`）；decisions 51 条 fullCurves（+33 条 `b1-g2-fillet`）。
> 结论：**G2 的 seam 已清零、T2/T3 已清；剩 14 个 >30° 全是 T4（原 C21/C24/C34 → 新 C01/C02/C03）**，未签 waiver；G2 仍未 PASS（阈值未签 + minTurnRadius 0.73 m @ arc 6542）。B1 gate 仍未 PASS。

### 9.1 一页数字

- `>30°`：**77 → 63 (T1) → 30 (T2) → 18 (T3a) → 14 (T3 final)**；簇数 **34 → 27 → 7 → 4 → 3**；seam **10 → 0**（T1 之后全是 raw same-as-raw）。
- maxStep 仍 **88.86° @ arc 6583.437**（source 7468，row i=7468，原 #57/C24）；minTurnRadius 仍 **0.73 m @ arc 6542**（T4 C02）——均为未修 T4。
- 每一步都过了：**build → after-bypass 0 flagged / 0 zones → 双向 probe (reached, stuck=false, fallRespawns=0) → stairs QA 7/7 → validate-world PASS（G2 arc contract PASS）**。
- `audit-g2-corners --check` 新增 S2 golden：**21/21 PASS**（S0/S1 goldens 仍 21/21）。
- **未改** `scripts/build-world.mjs`（sha 仍 `350df1ac702af489…`）；改了 `scripts/audit-g2-corners.mjs`（见 9.5）。

### 9.2 阶段表（每阶段都 rebuild 后实测）

| stage | fillets 累计 | rows | sMax | >30° | 簇 | seam | maxStep° | after-bypass | 双向 probe F / R ticks | stairs QA | validate |
|---|---:|---:|---:|---:|---:|---:|---|---|---|---|---|
| S1 baseline | 0 | 13043 | 8902.464951 | 77 | 34 | 10 | 88.86 @6602.258 | 0/0 | 242698 / 230801 | 7/7 | PASS |
| **T1** F01–F09 | 9 | 13042 | 8899.711065 | **63** | 27 | **0** | 88.86 @6600.783 | 0/0 | 242696 / 230741 | 7/7 | PASS |
| **T2** +F10–F29 | 29 | 13042 | 8890.520608 | **30** | 7 | 0 | 88.86 @6593.196 | 0/0 | 242501 / 230546 | 7/7 | PASS |
| **T3a** +F30–F32 | 32 | 13042 | 8882.085856 | **18** | 4 | 0 | 88.86 @6584.761 | 0/0 | 242430 / 230358 | 7/7 | PASS |
| T3 rev1 +F33(4687) — **FAIL** | 33 | 13042 | 8881.036758 | 14 | 3 | 0 | 88.86 @6583.712 | 0/0 | F 242402 OK / **R stuck@3987.51** (126984, reached=false) | 7/7 | PASS |
| **T3 rev2 = FINAL** F33(4688) | 33 | 13042 | 8880.762113 | **14** | 3 | 0 | 88.86 @6583.437 | **0/0** | **242385 / 230335** | **7/7** | **PASS** |

快照 hash（16 位）：

| stage | full-profile sha256 | world contentHash | world.v2 sha256 |
|---|---|---|---|
| S1 | 08e43c315811cee9 | 5059d0fa2f1b35fb | 0ef14b96e0a5a5af |
| T1 | ab76bdad8bce4ff1 | 8fb30909a48725eb | 1dc9ce13a68dc8df |
| T2 | 04ab8edc18903202 | 22220b66af3d3d4f | a62938499ad1bf55 |
| T3a | dcdd8d52743ccaea | 9aee3db42849225f | 5f1d916ad36124b7 |
| FINAL | 5c771414a5ae006e | 2fc64878f3402750 | 0fde3874defee2bd |

- T1 = F01–F09（9 条，7 个 seam 簇，14 角，含 10 seam + 4 同簇 raw）。
- T2 = F10–F29（20 条，20 簇 33 角）。
- T3 = F30–F33（4 条，C05/C15/C20/C08）；**F33 用 rev2（toS 4688，见 9.3）**，其余窗口/pull 取 §5.2。
- 33 条都追加在 `decisions.fullCurves` **末尾**：`type:'hermite-fillet'`, `tangentMode:'geometric'`, `pull0=pull1=§5.2 pull`, `status:'candidate-pending-field-validation'`, `group:'b1-g2-fillet'`, `stage`, `prescreenFix`, `cluster`, `coversCorners`。
- 逐条列表（id / fromS / toS / pull / covers）见 `evidence/b1-g2-fillet.json` → `change.fillets`。

### 9.3 T3 rev1 失败 → F33 rev2（唯一一次退化）

- **rev1**：F33 按 §5.2 原样 `4649→4687 pull20`（n=38）。build 后 after-bypass 0/0、14 角、stairs 7/7、validate PASS；forward probe 也过（242402 ticks）；**reverse 卡在 arc 3987.51（stuck，126984 ticks，fall 0）**。
- **根因**（不是 clearance）：guide 的 `atS(s)` = `corridorAtS` **不插值**，返回第一个 `s>=target` 的行；`simulate()` lookAhead=1.5 m。F33 的 uniform-t 采样在两端步长 1.505/1.506 m **> 1.5** → `near.s=3987.51` 时 `s−1.5=3986.01` 比上一行 3986.007 略大 → `atS` 返回**同一行** → `ahead==feet` → `targetYaw=atan2(~0,~0)` → 原地打转。其余状态的步长最大 1.496（source 5976，一直存在，<1.5 所以没触发）。
- **rev2**：`toS 4687→4688`（n 38→39，40 行）：**postMax 9.64°，max step 1.471 m，dev 2.06 m**（在原窗口附近搜的 723 个合格候选中 dev 最小之一）。id `b1-g2-fillet-t3-f33-c08-rev2`。
- 复测：after-bypass 0/0、14 角、stairs 7/7、validate PASS、**双向 F 242385 / R 230335 通过**。
- 失败证据 `evidence/b1-g2-fillet-probe-t3rev1-stuck.json`；rev2 `evidence/b1-g2-fillet-probe-t3rev2.json`；候选搜索 `.tmp/b1-g2-fillet/f33-eligible-withdev.json`。
- T3a（去掉 F33）是**通过的中间态**：18 角 / 4 簇 / F242430 / R230358；若 rev2 也失败本应保留它。

### 9.4 剩余 14 角（未修；原 T4 → 新簇 C01/C02/C03）

| 新簇 | (原 T4) | # (原§4.2) | 行 i | arc s | source s | deg° | 转向 |
|---|---|---|---:|---:|---:|---:|:--:|
| C01 | C21 | 43 | 7148 | 6284.462 | 7148 | 57.88 | L |
| C01 | C21 | 44 | 7154 | 6290.433 | 7154 | 68.69 | R |
| C01 | C21 | 45 | 7160 | 6296.265 | 7160 | 43.12 | R |
| C01 | C21 | 46 | 7164 | 6300.305 | 7164 | 43.28 | L |
| C02 | C24 | 52 | 7426 | 6541.882 | 7426 | 83.68 | L |
| C02 | C24 | 53 | 7428 | 6543.788 | 7428 | 63.39 | R |
| C02 | C24 | 54 | 7449 | 6564.651 | 7449 | 44.72 | L |
| C02 | C24 | 55 | 7453 | 6568.677 | 7453 | 42.05 | R |
| C02 | C24 | 56 | 7454 | 6569.432 | 7454 | 41.08 | R |
| C02 | C24 | 57 | 7468 | 6583.437 | 7468 | **88.86** | R |
| C03 | C34 | 74 | 13015 | 8856.120 | 10387.1 | 83.53 | R |
| C03 | C34 | 75 | 13020 | 8861.043 | 10392.1 | 78.97 | L |
| C03 | C34 | 76 | 13027 | 8867.864 | 10399.1 | 70.46 | L |
| C03 | C34 | 77 | 13031 | 8871.881 | 10403.1 | 40.25 | R |

全部 `origin=raw`、`rawRelation=same-as-raw`、`candidate-seam=0`、`candidate-interior=0`。
处置仍是 **T4 / waiver 候选**（无签字 waiver）或 route-level 重画；单条受限 fillet 会需 3–4 m 位移（§5.4），本 task 未碰。

### 9.5 修改 / 复现 / 证据

- 改动：`world-src/decisions/data-repairs.json`（+33 fullCurves）；`public/data/generated/full-profile.json`、`public/data/world.v2.json`、`public/data/generated/full/*.collision.json`（66）、`world-src/route-audit/after-bypass-audit.json`、`test-results/world-v2-validation.json`、`test-results/b-full-route-probe.json`、`evidence/b-full-route-probe.json` 由 build/audit/probe 重写；`scripts/audit-g2-corners.mjs`；docs/evidence。
- `scripts/audit-g2-corners.mjs` 两处改动（只为让新快照可归因/可 golden）：
  1. **source-s replay**：重建 stair-redrape source-s 之后，按数组顺序对带 `prescreenFix` 的 active fullCurve 做“删窗口内旧条目 → 插 n+1 个均匀 source-s”的重放（n = `round(toS-fromS)`，与 build 一致）。否则 rows 13043→13042 后 `rec.arr.length !== N` → origin 全 unknown。
  2. **S2 golden**：`S2-post-g2-fillet-5c771414`（rows 13042, sMax 8880.762113218037, hLt1e6/hLtHmin 1633, unfilteredOver30 3280, shared: over30 14 / clusters 3 / origin raw 14 / same 14 / maxStep 88.86 @6583.437 row 7468）；`--check` 现在按 golden.shared 覆写共享期望（S0/S1 仍 21/21）。
- 站映射：改了 `scripts/update-route-stations.mjs`（sourceS 重建里加 fillet replay + stair y 检查后置；`insideUnion` 期望 16→17）并重算 `world-src/route-stations.json` + `docs/plans/B1-stations.md` AUTO block（14/14 hard PASS，--check exit 0）。
- 复现链（final）：`node scripts/build-world.mjs` → `node scripts/audit-after-bypass.mjs` → `node tests/probe-full-route.mjs` → `node scripts/audit-stairs-qa.mjs --check` → `node scripts/validate-world.mjs --report test-results/world-v2-validation.json` → `node scripts/audit-g2-corners.mjs --check`。
- 证据：`evidence/b1-g2-fillet.json`（主账本：stages / 33 fillets / 14 角 / gate / rollback）；`evidence/b1-g2-fillet-g2-corners-final.json`、`-after-bypass-audit.json`、`-stairs-qa.json`、`-validation.json`、`-probe-t1/t2/t3a/t3rev1-stuck/t3rev2.json`、`-baseline-prescreen.json`。
- 回滚：`.tmp/b1-g2-fillet/{baseline,t1-good,t2-good,t3a-good,t3-final}/` 各有 MANIFEST.sha256.txt；`save-state.ps1` / `restore-state.ps1` 可整组恢复。基线 = S1 `08e43c31…`；T3 rev1 失败后已 rollback 到 t2-good 再重建；最终保留 T3 rev2。

### 9.6 未完成 / 交接（必须转告 lead）

- **B1 gate 仍未 PASS**。final 后跑 `node scripts/validate-b1-gate.mjs`（报告 `evidence/b1-g2-fillet-gate-report.json`，29 checks：9 PASS / 6 FAIL / 13 NOT_DONE / 1 advisory，19 blockers）；PASS = world.validation / afterbypass.zero / evidence.probeBinding / walk.bidirectional / g2.arcLength / g2.maxSlope / stairs.qa / stations.mapping；
  **FAIL = `g2.stepAngle`（14 个 T4 角）、`g2.minTurnRadius`（0.73 m @6542）、`afterbypass.binding`、`evidence.snapshotChain`、`walk.repeatability`、`stations.reachability`（7 个 low 站，旧账）**；其余 G1–G7 的 NOT_DONE 是旧债。
- 未重新冻结的旧账（我**没有**改）：`evidence/b1-arc-reparam.json`（inputs.final 的 12 个 sha 还是 S1 的）、`evidence/b1-after-bypass-audit-final.json` / `-arc.json`（旧 S1 audit 副本）、`evidence/b-full-route-probe-bi.json`（旧 S1 重复走测）、`evidence/b1-arc-reparam-boundaries.json`。
- **站映射已随快照重算**：`scripts/update-route-stations.mjs` 加了 fillet replay（同 9.5；stair 窗口的 y/stepIdx/zoneIdx/riser 检查推迟到 replay 之后——fillet 窗口让行号前移）；`--check` → exit 0，**14/14 hard PASS**，high 13 / medium 6 / low 7，union 40 intervals / arc 1692.23 m / inside 17/26（原 16），advisory `sNearestCurrentMonotonic` 1 处（旧账）。`world-src/route-stations.json` + `docs/plans/B1-stations.md` AUTO block 已重写。gate `stations.mapping` 由 FAIL → **PASS**；`stations.reachability`（7 个 low 站）是旧账未变。
- waiver：T4 的 14 角（C01/C02/C03）仍未签；`docs/gates/B.md` 无新增签字；`docs/gates/B1-status.md` 也仍是旧快照文字（未改）。

---

## 10. task-24 实施结果 — T4 宽窗 fillet 已落地（2026-12-19，b1-t4-fixer）

> 本节由 task-24 追加；§1–§9 保留为历史（S1/S2）。**新快照 S3**：full-profile `8bf1613c7a7286c0…`（1,913,302 B，**13042 行**，sMax **8857.009334686632**，zeroLengthSteps 1633），world contentHash **`53e67fd5acc0c8bf`**（world sha `dbb790ce…`）。decisions fullCurves **51 → 54**（+3 条 `b1-g2-t4-fillet-*`）。
> **结论**：T4 的 3 簇 14 角已清零（`>30°` **14 → 0**，簇 3 → 0）；`g2.stepAngle` **FAIL → PASS**（max 29.59°）。`g2.minTurnRadius` 仍 FAIL（1.26 m @ arc 7362，非 T4 位置）。**B1 gate 仍未 PASS**：10 PASS / 5 FAIL / 13 NOT_DONE / 1 advisory（S2：9/6/13/1）。未写 waiver 请求（不需要）。

### 10.1 一页数字（S2 → S3）

| 指标 | S2 (baseline) | S3 (T4 cleared) |
|---|---:|---:|
| full-profile sha256 (16) | `5c771414a5ae006e` | **`8bf1613c7a7286c0`** |
| world contentHash | `2fc64878f3402750` | **`53e67fd5acc0c8bf`** |
| rows / sMax | 13042 / 8880.762113 | 13042 / **8857.009334686632** |
| fullCurves | 51 | **54** |
| eligible `>30°` | 14 | **0** |
| clusters | 3 (C01/C02/C03) | **0** |
| max eligible step | 88.86° @ arc 6583.437 (i 7468, src 7468) | **29.59° @ arc 8015.750 (i 11689, src 9061.1)** |
| minTurnRadius (1 m resample) | 0.73 m @ arc 6542 | 1.26 m @ arc 7362 (仍 FAIL) |
| resampled steps >30° | 36 | 22 |
| resampled samples R < 4 m | 187 | 170 |
| maxSlope | 36.49° | 36.49° (unchanged) |
| after-bypass | 0 flagged / 0 zones | **0 / 0** |
| probe F / R ticks | 242385 / 230335 | **241939 / 229768** |
| stairs QA | 7/7 | **7/7** |
| validate-world | PASS (0 err / 320 warn) | **PASS** (0 err / 320 warn) |
| gate checklist | 9 PASS / 6 FAIL / 13 NOT_DONE / 1 adv | **10 PASS / 5 FAIL / 13 NOT_DONE / 1 adv** |

- S3 sha：full `8bf1613c7a7286c0cabbf1d0a819bcd1021eda629ced7d96128fab63ec3d41e0`；world sha `dbb790ce0438e9bcbde85402e82db8b323bc220dc4f9008aa4bccaf383a88f94`；decisions sha `07e0a6cfa62d33c1…`；audit sha `a7dd9fde…`。
- `scripts/build-world.mjs` 未改（sha 仍 `350df1ac702af489…`）。

### 10.2 3 条新 fillet（追加在 `decisions.fullCurves` 末尾；stage T4）

| id | 原 T4 簇 → 新簇 | fromS→toS（source-s） | pull | n / rows | post max° @ arc | post maxSlope° | max step m | 位移 m | local minR m | covers（原 §4.2 #） |
|---|---|---|---:|---:|---|---:|---:|---:|---:|---|
| `b1-g2-fillet-t4-f34-c01` | C21 → C01 | 7138 → 7165 | 10 | 27 / 28 | 16.19 @ 6294.846 | 10.43 | 1.071 | 3.55 | 3.45 | #43..#46 (57.88/68.69/43.12/43.28) |
| `b1-g2-fillet-t4-f35-c02` | C24 → C02 | 7417 → 7475 | 12 | 58 / 59 | 7.56 @ 6570.677 | 22.81 | 1.025 | 4.28 | 3.78 | #52..#57 (83.68/63.39/44.72/42.05/41.08/88.86) |
| `b1-g2-fillet-t4-f36-c03` | C34 → C03 | 10381.1 → 10404.1 | 10 | 23 / 24 | 25.06 @ 8848.974 | 0.85 | 1.230 | 3.09 | 2.16 | #74..#77 (83.53/78.97/70.46/40.25) |

- 3 条都是 `type:'hermite-fillet'`, `tangentMode:'geometric'`, `pull0=pull1`, `status:'candidate-pending-field-validation'`, `confidence:'designed'`, `group:'b1-g2-fillet'`, `prescreenFix:'F34'/'F35'/'F36'`, `cluster:'C01'/'C02'/'C03'`。
- 候选来自 §5.4 的 wide-window（与 S1 时几何相同）：c01 = 7138→7165 pull10；c02 = 7417→7475 pull12；c03 = 10381.1→10404.1 pull10 → **位移 3.09–4.28 m（与 §5.4 一致）**。
- 选法：在 S2 数组上以与 build 相同的 in-memory Hermite fillet 做网格扫描（C01 fromS 7128–7147 / toS 7164–7180 / pull 3..20 → 5100 试，4710 能清完本簇；C02 7405–7425 / 7468–7488 → 6615 / 6296；C03 10365–10386.1 / 10404.1–10412.2 → 3300 / 3127），按「本簇全清到 ≤30° 后位移最小」选；3 条 wide 候选都是各自簇最小位移档。
- 窗口内 max step 1.071 / 1.025 / 1.230 m（< lookAhead 1.5 m；全局 max step 仍 1.496 m 在 5162.56，来自既有 F33 附近）；**没有 T3 rev1 那类 1.506 m 步长**。
- 选 wide 不选窄窗：窄窗（见 §5.4）在 S2 数组上仍不能把整簇压到 ≤30°；wide 窗口才会。

### 10.3 复现链（每步实跑，S3）

`node scripts/build-world.mjs` → `node scripts/audit-after-bypass.mjs` → `node tests/probe-full-route.mjs` → `node scripts/audit-stairs-qa.mjs --check` → `node scripts/validate-world.mjs --report test-results/world-v2-validation.json` → `node scripts/audit-g2-corners.mjs --check` → `node scripts/update-route-stations.mjs` / `--check` → `node scripts/validate-b1-gate.mjs --report …`

| 步骤 | S3 实测 |
|---|---|
| build | exit 0；rows 13042；sMax 8857.009334686632；contentHash `53e67fd5acc0c8bf` |
| after-bypass | flaggedPoints **0** / zones **0**；probes `[-0.75,-0.32,0,0.32,0.75]`；geometry rows 13042 / sMax 8857.009 |
| probe（双向） | forward 1→8856.91 **241939 ticks**, reached=true, stuck=false, falls=0；reverse 8856.91→0 **229768 ticks**, reached=true, stuck=false, falls=0；console/page errors 0/0；b1-evidence-check **PASS 26/26** |
| stairs QA | **7/7 PASS**（1633/1633 steps, lost 0, partial 0, contamination 0, afterBypassFlagged 0） |
| validate-world | **PASS**（0 errors / 320 warnings；G2 arc contract PASS：sMax 8857.009334686632 == horizontal length；max\|ds−horizontal\| 9.07e-13；zeroLengthSteps 1633） |
| `audit-g2-corners --check` | **21/21 PASS（S3-post-g2-t4-fillet-8bf1613c）**；S0/S1/S2 goldens 仍 21/21 |
| stations | `update-route-stations.mjs --check` **exit 0**：14/14 hard PASS；26 stations；high 13 / medium 6 / low 7；union 42 intervals / arc 1774.67 m / source-s 3326.4 m / inside 17/26；advisory `sNearestCurrentMonotonic` |

### 10.4 gate 变化（`evidence/b1-g2-t4-fillet-gate-report.json`）

- **唯一 status 变化：`g2.stepAngle` FAIL → PASS**：`max adjacent-row step angle 29.59 deg; steps >30 deg: 0.`（阈值 30° 仍为 reviewer 建议、未签；gate detail 保留 `thresholdStatus: provisional-unsigned`）。
- `stations.mapping`：快照变了以后曾 FAIL（route-stations 旧快照），已随 S3 重算 → **PASS**（与 S2 相同，不是新增 PASS）。
- 其余不变：FAIL = `g2.minTurnRadius`（1.26 m @ 7362）、`evidence.snapshotChain`、`afterbypass.binding`、`walk.repeatability`、`stations.reachability`（后 4 个 S2 基线就是 FAIL，未动）。NOT_DONE 13 项旧债不变（含 `g2.thresholdsSigned`、`g2.selfIntersectionEndpoints`）。
- 即 10 PASS / 5 FAIL / 13 NOT_DONE / 1 advisory，blockers 19 → **18**。**B1 gate 仍未通过**。

### 10.5 `scripts/audit-g2-corners.mjs` 改动（task-24）

1. **S3 golden**：`S3-post-g2-t4-fillet-8bf1613c`（rows 13042, sMax 8857.009334686632, hLt1e6/hLtHmin 1633, unfilteredOver30 3266, over30 0, maxStepDeg 29.59, maxStepRow 11689, maxStepArcS 8015.75, maxStepSourceS 9061.1, origin/rawRelation 全 0, clusters 0, raw* 239 / 179.43 / 10118.1）。
2. **true max**：`stepStats` 增加 `maxEligibleDeg/maxEligibleI`（对**全部** eligible steps 取最大，不再只从 `>threshold` 的 corners 里取）；`summary.maxStepDeg` 现在在 0 个 `>30°` 角时显示真实的 29.59（而不是 0/`i=-1`）。S0/S1/S2 goldens 复核仍 21/21。

### 10.6 残余 / 未做（必须转告 lead）

- **`g2.minTurnRadius` 仍 FAIL**：1 m arc 重采样 8858 samples，min **1.26 m @ arc 7362**（turn 44.8°），22 个 resampled step >30°，**170/8858 samples R<4 m**。T4 的 local minR 只有 3.45 / 3.78 / 2.16 m，但**全局最小在 T4 之外**：7362 (1.26)、8560 (1.31, src 8337.63)、1867 (1.32)、8589 (1.32, src 8345.46)、5646 (1.36)…  → 只修 T4 不可能让 minTurnRadius 转 PASS；4 m 阈值还需另开 task 或 waiver。
- 未签阈值：`g2.thresholdsSigned` NOT_DONE；`g2.selfIntersectionEndpoints` NOT_DONE；旧 FAIL `evidence.snapshotChain` / `afterbypass.binding` / `walk.repeatability`（重复走测 bi）/ `stations.reachability`（7 low 站）**未重新冻结、未动**（S2 基线即 FAIL）。
- **未写 waiver 请求**：T4 已清零 → `docs/gates/B1-waiver-request.md` 未创建（任务说明仅「若失败/退化」才写）。`docs/gates/B.md` 无新增签字。
- `docs/gates/B1-status.md` 仍是旧快照文字（未改；本次未在写范围）。
- 回滚点：`.tmp/b1-t4-fillet/baseline/`（S2 全量快照 + MANIFEST）；`pwsh .tmp/b1-t4-fillet/restore-state.ps1 baseline` 可整组恢复。本次尝试**成功、未回滚**；没有失败/退化 stage。
- 证据：`evidence/b1-g2-t4-fillet.json`（主账本：S2/S3 hashes、3 fillets、stages、gate delta、residual）；`evidence/b1-g2-t4-fillet-{g2-corners,baseline-g2-corners,after-bypass-audit,validation,probe,stairs-qa,gate-report,search}.json`。

---

## 11. task-25 实施结果 — minTurnRadius top offenders：9 条 radius fillet + 宽楼梯 smooth（2026-12-19，b1-g2-radius）

> 本节由 task-25 追加；§1–§10 保留为历史（S1/S2/S3）。**新快照 S4**：full-profile `4e013c96c7c8668b…`（1,925,013 B，**13042 行**，sMax **8821.601574565528**，zeroLengthSteps 1633），world contentHash **`a61a04952840217d`**（world sha `b1188e55…`），decisions sha `dbc70222…`（fullCurves 54 → **63**，fullStairSmooths 1 → **2**）。
> **结论**：minTurnRadius **1.259 → 1.609 m**（@7362 → @93）；R<4 样本 **170 → 109**；簇 **75 → 53**；重采样 >30° **22 → 14**；max resampled step **44.8° → 35.36°**。`g2.stepAngle` 仍 **PASS**（max 29.59°，0 个 >30°）；after-bypass 0/0、双向 probe 通、stairs 7/7、validate PASS。**仍 FAIL（4 m 阈值）** → 已写 `docs/gates/B1-waiver-request.md`（待 owner 签）。B1 gate 仍 10 PASS / 5 FAIL / 13 NOT_DONE / 1 advisory，18 blockers（无 status 变化）。

### 11.1 一页数字（S3 → S4）

| 指标 | S3（task-24） | S4（task-25） |
|---|---:|---:|
| full-profile sha256 (16) | `8bf1613c7a7286c0` | **`4e013c96c7c8668b`** |
| world contentHash | `53e67fd5acc0c8bf` | **`a61a04952840217d`** |
| rows / sMax | 13042 / 8857.009334686632 | 13042 / **8821.601574565528** |
| fullCurves / fullStairSmooths | 54 / 1 | **63 / 2** |
| 1 m resample samples | 8858 | 8822 |
| minTurnRadius | **1.259 m @ 7362** (44.8°) | **1.609 m @ 93** (35.36°) |
| resampled steps >30° | 22 | **14** |
| max resampled step | 44.8° | **35.36°** |
| samples R<4 m | 170 | **109** |
| R<4 clusters (gap 15 m) | 75 | **53** |
| 楼梯段内 R<4 样本 / 簇 | 13 / 3 | **6 / 3** |
| eligible `>30°` / max step | 0 / 29.59° | **0 / 29.59°** |
| maxSlope | 36.23° | **36.04°** (@5040) |
| after-bypass | 0 / 0 | **0 / 0** |
| probe F / R ticks | 241939 / 229768 | **241150 / 228916** (reached, stuck=false, falls=0) |
| stairs QA | 7/7 | **7/7** |
| validate-world | PASS (0 err / 320 warn) | **PASS** |
| audit-g2-corners --check | 21/21 (S3) | **21/21 (S4 golden)** |
| gate checklist | 10 PASS / 5 FAIL / 13 ND / 1 adv | **same**（无 status 变化） |

- S4 sha：full `4e013c96c7c8668b518e7b4f55b1d2116587d8eaa3a62770abbf1ad302797896`；world sha `b1188e556559d499e4bda668264ece725c3cb8f21f51de990b824ea844214d2c`；decisions sha `dbc7022259bb4bce3dcf8a8d90d243c47c7aed2acbbe6b0e237ddbca0bf5ed64`；after-bypass `451b92e0…`；probe/test-results `5062e9ad…`；validation `d521e60c…`；route-stations `389dfc9b…`。
- `scripts/build-world.mjs` 未改（`350df1ac…`）。

### 11.2 改了什么

- **9 条 `b1-g2-radius-01..09`**（`hermite-fillet`，`tangentMode:'geometric'`，`prescreenFix:'R01'..'R09'`，追加在 `fullCurves` 末尾，`fullCurves` 54→63；stage `R1`）。来源：in-memory 同构预筛的贪心（每步取 minR 最小的非楼梯簇，±25 source-s 窗口 × pull 2–30，选全局 R<4 最少且 row step ≤30° 的候选）。

  | id | fromS→toS | pull | 位移 m | 目标簇（S3 arc） | numOff 前→后（in-memory） |
  |---|---:|---:|---:|---|---:|
  | `b1-g2-radius-01` | 9850.1→9873.1 | 3 | 3.41 | 8560 | 170→165 |
  | `b1-g2-radius-02` | 1873→1914.8 | 6 | 4.29 | 1867 | 165→138 |
  | `b1-g2-radius-03` | 9887.1→9901.1 | 4 | 0.61 | 8578 | 138→132 |
  | `b1-g2-radius-04` | 7281→7325 | 4 | 1.62 | 6430 | 132→127 |
  | `b1-g2-radius-05` | 6547→6570 | 2 | 3.44 | 5727 | 127→126 |
  | `b1-g2-radius-06` | 7004→7019 | 3 | 1.23 | 6146 | 126→125 |
  | `b1-g2-radius-07` | 9012.1→9025.1 | 2 | 1.49 | 7960 | 125→121 |
  | `b1-g2-radius-08` | 5584→5630 | 5 | 8.49 | 4900 | 121→116 |
  | `b1-g2-radius-09` | 6443→6487 | 2 | 3.53 | 5621 | 116→110 |

- **1 条 `b1-8356-stairs-centerline-smooth-wide`**（`fullStairSmooth`，`fromS 8335 → toS 8375`，λ 0.5，**40 iterations**，71 distinct-s 组；原 8352.17–8361.12 / 10 iters 保留并在前）→ 只动 x/z，全部 stair 行保留；楼梯局部 minR 1.26 → **3.58**（局部 10 → 2）。
- **脚本**：`scripts/update-route-stations.mjs` 把 active `fullStairSmooth` 的 source-s 窗口从 outside-reference 几何检查中排除（否则 wide smooth 的 x/z 改动报 560/142 个 mismatch）；`scripts/audit-g2-corners.mjs` 注册 S4 golden（`S4-post-g2-radius-4e013c96`，21/21 PASS）。
- 证据：`evidence/b1-g2-radius*` 共 15 个文件（13 .json + 2 .mjs）；主账本 `evidence/b1-g2-radius.json`；回滚 `.tmp/b1-g2-radius/baseline/`（S3）＋ `restore-state.ps1`。

### 11.3 残余 / 无解证据 / waiver

- **残余（S4）**：minR **1.609 m @ 93**；109/8822 样本 R<4（1.23%）；53 簇（22 fullCurve / 29 raw / 1 fullStairBypass+fullCurve / 1 fullBypass+fullCurve）；14 个重采样 step >30°；楼梯段 6 样本 / 3 簇（1.786@7260、2.618@7409、3.366@7546）。top15 簇见 `docs/gates/B1-waiver-request.md` §3。
- **无解证据（要点）**：① top offender 7362 在楼梯行内，fullCurve 必删台阶（`b1-8356-stairs-corner-fillet` 前例 → stairs QA 挂）；保台阶 Laplacian 扫描（窗口 8335–8375…8300–8410、iters 40–300、λ 0.5–1.0）**收敛上限 3.58 m < 4**；② T4 最宽 fillet（位移 3.1–4.28 m）local minR 仅 3.45/3.78/2.16 m；③ 4 m ≈ 14.36°/步（1 m 重采样），比 30° step 阈值严约 2 倍；raw 239 个 >30° 角；④ 贪心 170→165→138→132→127→126→125→121→116→110（9 fillet）→105（+smooth）in-memory → build 109；单条收益 1–5，51 簇未动；⑤ 要清 0 至少再 50 条 fillet（29 raw 簇），且楼梯段 3.58 ceiling 与 4 m 不相容。
- **waiver**：`docs/gates/B1-waiver-request.md` 已写（**待 owner 签，不是 waiver**）。建议 **W-R1**：签 `minTurnRadiusM = 1.5 m` + thresholdsSigned（则按测量 PASS：min 1.609）；**W-R2**（fallback）：保留 4 m、waive `g2.minTurnRadius` accepted exception（绑 S4 sha，只可写 “G2 waiver accepted (owner)”，不得写 PASS）；不推荐仅 waive 楼梯段（W-R3）。
- 未做 / 未动：其余 4 个 FAIL（`evidence.snapshotChain`、`afterbypass.binding`、`walk.repeatability`、`stations.reachability`）与 13 NOT_DONE；`docs/gates/B.md` 无新签字；`docs/gates/B1-status.md` 只在顶部加了一行「已过时」指针；未跑 repeat bi probe。

