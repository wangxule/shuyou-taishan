# B1 · G4 visual 同源重生成方案（full 66-cell re-loft）

> **task-31（b1-g4-visual，只读研究）· 2026-12-19**。本文件只新增文档，**未改代码、未改数据、未跑 build/probe**。文中「本次复算」均为在这份只读快照上的 derived 计算，**不是签收证据**；正式验收按 §5 重跑并落 evidence。
>
> **当前快照（S5 / task-27）**：`public/data/generated/full-profile.json` sha256 `f3e1fc83b92845da…`（1,921,500 B；13,042 行；sMax `9869.632718558894`）；`public/data/world.v2.json` sha256 `2393c8ce16f9b25a…` / contentHash `17314c5a85530fc0` / generatedAt `2026-12-19T11:37:08.438Z`；`world-src/decisions/data-repairs.json` `662c874a7d84a8ba…`；`public/data/v4/corridor/allpaving/allpaving-manifest.json` `1ca01bcfc0e3877b…`；gate `evidence/b1-station-reroute-gate-report.json` = **20 PASS / 0 FAIL / 9 NOT_DONE**（blockers 9，其中包含 `g4.visualSource` 与 `afterbypass.visualTopmost`）。
>
> 依据：`docs/gates/B1-s5-snapshot.md`、`docs/gates/B1-status.md` §2.4、`docs/reviews/b1-bypass-review.md` §3.2 G4、`docs/plans/B1-overpass-disposition.md` §3.1、`public/data/{world.v2.json,generated/full-profile.json,corridor/profile.json,corridor/manifest.json}`、`scripts/{build-world.mjs,v4-overlay.mjs,audit-after-bypass.mjs,validate-b1-gate.mjs,validate-world.mjs}`、`src/game/stairsWorld.ts`、`../scripts/v3/build-corridor.mjs`、`../scripts/v4/build-allpaving-v4.mjs`。

## 0. TL;DR（结论先行）

1. **G4 仍是 NOT_DONE，且它不是文书问题，是几何不同源。** full 的 66 个 visual 是 v4 allpaving GLB = **raw** `corridor/profile.json` 的 13 列 sweep + v4 铺装材质（312,984 tris / 11,369,504 B）；guide/collision 是 **candidate** `generated/full-profile.json`。S5 快照下：**44/66 个 cell 有 >0.05 m 的中心线偏差**；candidate 行里 **26.1% 距 raw 中心线 >1 m，13.7% >6.5 m（连 13 m 宽旧视觉带都盖不到），最大 67.1 m @ arc s 3494.9**。用 after-bypass 的同一 topmost 口径对**现有 raw visual** 做 derived 复算：65,210 个抽样中 **9,122 个 noSurface、5,865 个 high>0.35 m、2,307 个 low<−0.35 m，仅 73.5% ok**。
2. **推荐方案：全量 66-cell re-loft（也就是本数据上的 re-drape）**。allpaving 本来就是由 raw profile 按 13 列横断面逐行放样出来的（公式可逐顶点复现，见 §1.2）；candidate `full-profile.json` 恰好也是 **13,042 行、同一套 `lats/crossSectionDy`**。所以最简同源物不是「新雕刻」也不是「切旧网格」：**直接用同一个 13 列 sweep 公式，把输入数组换成 candidate 的 `x,y,z,tx,tz,s`，重放 66 块**即可。输出 66 个新 GLB（`public/data/generated/full-visual/paving-XXX.glb`，170,391 verts / 312,984 tris / ~11.4 MB）+ manifest + audit + 截图证据。
3. **不要「按窗口切割旧 visual 再补洞」**：44/66 cells 被改、多个 decision 窗互相重叠/嵌套；raw 的行到 candidate 行不是同一个参数化（弧长也重参数化了），旧几何与新线在窗口边界没有可用的共享边；切割只会带来拼接缝、法线/UV 断、重叠和混合 provenance。全量重放同样是「一遍 sweep」，比 patch 更短、更可验收。
4. **工作量（单 agent，含重冻）约 2–4 h**：新增 `scripts/full-visual-source.mjs`（生成器，~200–300 行）+ `scripts/audit-visual-source.mjs`（同源审计 + visual topmost，~200–300 行）+ `tests/probe-full-visual.mjs`（端点/弯心截图，~150 行）；改 `build-world.mjs` 末尾 hook、`validate-b1-gate.mjs` 的 `g4.visualSource` / `afterbypass.visualTopmost` 从硬编码 NOT_DONE 改为 computed、`world.v2` provenance / `world-src/sources.json`、`evidence/b1-arc-reparam.json` inputs.final re-freeze。纯机时约 10–15 min：build 几秒、after-bypass/validate/G2/stairs 各几秒、probe 单次 54.3 s ×（F/R + repeat）= 约 4–6 min、截图约 1 min。
5. **验收一句话**：170,391/170,391 个顶点能由 `full-profile` 逐点复算（≤1e-3 m）、UV 一致、66/66 cell provenance 绑定 full-profile sha、**visual-topmost 0 flagged / 0 noSurface / 0 zone**（同 after-bypass 的 5 个 probe、阈值 0.35 m）、seam 0 gap、端点+弯心截图 0 error，且 after-bypass 0/0、stairs QA、G2 corners、stations、probe ticks（F 266,618 / R 256,160）全部回归通过。完成后 gate 预计 **22 PASS / 0 FAIL / 7 NOT_DONE**——**B1 仍 FAIL**（另 7 项未关），且仍是 candidate-level，**不是 design acceptance**。
6. **不做的**：不改 raw `corridor/profile.json` / v3 / `v4/allpaving` 源文件；不动 stairs 的 man18；不动 guide/collision；不新造护栏/桥面/桥台（full 全线本来就没有）；不把 G4 直接写成 PASS 而不挂证据；不把「重铺装」说成「桥设计」。

---

## 1. 当前 state（S5，逐项可复算）

### 1.1 快照与 gate

| 对象 | 当前值 |
|---|---|
| `generated/full-profile.json` | sha256 `f3e1fc83b92845da…`；1,921,500 B；13,042 行；`sMax = 9869.632718558894`；`arcLength.sourceSMax = 10412.2`；`zeroLengthSteps = 1633` |
| `world.v2.json` | sha256 `2393c8ce16f9b25a…`；contentHash `17314c5a85530fc0`；generatedAt `2026-12-19T11:37:08.438Z`；3 routes / 80 cells（full 66） |
| `world-src/decisions/data-repairs.json` | `662c874a7d84a8ba…`；5 `fullDetours`（candidate-pending）；3 `fullStairBypasses`；2 `fullStairSmooths`；active `fullCurves` 若干 |
| `v4/corridor/allpaving/allpaving-manifest.json` | `1ca01bcfc0e3877b…`；66 chunks；totals 170,391 verts / 312,984 tris / 11,369,504 B |
| gate | `evidence/b1-station-reroute-gate-report.json`：20 PASS / 0 FAIL / 9 NOT_DONE（blockers 9） |
| after-bypass | 0 flagged / 0 zones（**只基于 66 条 3 列 collision ribbon**；不是 visual） |
| probe | F 266,618 ticks / R 256,160 ticks；reachedStopAt=true，stuck=false，fallRespawns=0 |
| stations | 26/26 有 s，low 0，max offset 19.28 m |

G4 两条相关检查目前都是**硬编码 NOT_DONE（basis: known-gap）**，不是现算出来的：

- `validate-b1-gate.mjs:977–984` → `g4.visualSource`：
  `"Full visual is still the 66 raw v4 corridor GLBs while guide/collision are the candidate full-profile; no same-source visual rebuild, endpoint/apex screenshots or draw-call QA exist. Candidate can only be called probe-only (B1-status G4)."`
- `validate-b1-gate.mjs:835–842` → `afterbypass.visualTopmost`：
  `"after-bypass topY is computed from the 66 collision ribbons (3 columns), not from the visual GLBs; no visual topmost re-scan evidence exists."`

当前 9 个 blockers：`g2.selfIntersectionEndpoints`, `afterbypass.visualTopmost`, `afterbypass.dispositionRegister`, `walk.perTickTrace`, `walk.continuousRoundTrip`, `walk.robustness`, `portals.coverage`, `g1.fullRouteProvenance`, `g4.visualSource`。**G4 只占其中 1 条；就算 G4 修好，B1 仍不过。** 但 G4 缺位时只能写 probe-only，不能签 B1 design acceptance（`docs/gates/B1-status.md` §2.4 #4）。

### 1.2 full visual 到底是什么（可逐顶点复算）

- `world.v2.routes[full].cells[0..65].layers.visual.records[0].url` **全部**是 `v4/corridor/allpaving/paving-XXX.glb`，`artSet: m12-v4-allpaving`，`material: v4_paving_slab_all`；66 cell 合计 **312,984 tris / 11,369,504 B**。
- `scripts/v4-overlay.mjs:44–72` 对 full 只做一件事：把 `layers.visual` 的 url/bytes/triangles/artSet/material **换成 allpaving**；**不改几何**。stairs 的 man18 是另一条 route，不在 G4 这条。
- allpaving 的来历（`../scripts/v4/build-allpaving-v4.mjs:13–35`）：取 v3 `corridor-XXX.glb` 的 **原 POSITION/NORMAL/索引**，改 TEXCOORD（`u' = u*3.25 − 1.625 = lat/4`，`v' = v = s/4`）、把 COLOR 抬成 `0.82+0.2*c`、换成 v4 granite PBR 材质（按 chunk index%3 轮换 `granite_paving` / `_b` / `_c`）。**v3 的 GLB 是 raw profile 的 13 列网格 sweep**（`../scripts/v3/build-corridor.mjs:112–149,168–173`）：
  - `N = (−tz, tx)`；`P(i,j) = (x_i + N.x·lat_j, y_i + crossSectionDy_j, z_i + N.z·lat_j)`
  - `lats = [−6.5,−5.5,−4.5,−3.2,−2.3,−1.6,0,1.6,2.3,3.2,4.5,5.5,6.5]`；`crossSectionDy = [−0.807,−0.567,−0.327,−0.015,0,0.018,0.035,0.018,0,−0.015,−0.327,−0.567,−0.807]`
  - 顶点顺序 row-major（13 列）；索引 `(a, a+13, a+1), (a+1, a+13, a+14)`；**面积加权法线全网格统一算**；chunk 按 200 行一段：`r0=200c, r1=min(13041,200(c+1))`（65 块 201 行 + 末块 42 行 → 170,391 verts；65×4800+984 = 312,984 tris）。
- **本次复算**：用上式的 raw `corridor/profile.json arrays` 重建 chunk 0 的 2,613 个 POSITION，与 allpaving `paving-000.glb` 对比：**maxErr 0.010 m，mean 5.1e−3 m**（差异来自 v3 生成时用了未舍入的中心线而 profile.json 舍入到 0.01 m / float32）。→ **allpaving 无独立几何来源，就是 raw profile sweep。**
- `full-profile.json` 原样继承 `lats` / `crossSectionDy`（同值，见 §1.3），所以换 candidate 数组重放 13 列 sweep 不需要任何新艺术资产。

### 1.3 candidate 相对 raw 改了什么（S5）

- **行数不变**：raw 13,042 行 = candidate 13,042 行。各决策窗在 `build-world.mjs:457–724` 里按 n=round(toS−fromS) 等同行数替换（5 条 `fullDetours` 还显式 assert `i1−i0+1 === n+1`），再统一做 `arcAtSourceS` 重参数化（`:738–761`）。**所以 row index / 200 行 chunk 切分可原样沿用。**
- **x/z 改动**：4,875 / 13,042 行与 raw 不同（>0.005 m）。
- **y 也改**：2,871 行 |Δy|>0.01 m，max 22.64 m @ arc 9503.66（fullDetours 的 y anchors/线性插值）→ **只 warp xz 不够**，新 visual 必须用 candidate y。
- **s 改为弧长**：`arrays.s` 是 candidate 中心线累计水平长度（0–9869.6327）；`zeroLengthSteps 1633`（踏步 riser 的重复 s）。
- **切向可用性（本次复算）**：candidate `tx/tz` 与"到下一行方向"的点积 min **0.874**、0 个负值、无非单位长度 → 13 列 `N=(−tz,tx)` 的放样不会翻转/退化。
- 主要窗：5 条 `fullDetours`（3386–4190、7488–7734、9093.1–9378.1、9577.1–9721.1、9931.1–10240.1，source-s）+ 3 条 `fullStairBypasses`（8573.6–8658.4、8660.8–8774.8、8816.5–8939.1）+ 多条 `fullCurves` / `fullStairSmooths`（均为 candidate-pending-field-validation，confidence designed）。

### 1.4 现有 visual ↔ candidate 的差距（本次 derived 复算）

定义：candidate 每一行中心线点到 **raw 中心线折线（13,042 点）的最近 xz 距离**（不区分 switchback 的腿，故是保守的近似量纲；不包含 y；按 candidate 行计数，含 1,633 个 riser 重复 s 行）。

| 阈值 | candidate 行数 | 占 13,042 行 | 连续段合计弧长 | 占 9,869.6 m | 有超阈值的 cell 数 |
|---:|---:|---:|---:|---:|---:|
| >0.05 m | 4,798 | 36.8% | 2,832.8 m | 28.7% | **44 / 66** |
| >0.25 m | 4,354 | 33.4% | — | — | 41 |
| >1 m | 3,406 | 26.1% | 2,133.8 m | 21.6% | 32 |
| >3.2 m | 2,503 | 19.2% | 1,600.3 m | 16.2% | 25 |
| >6.5 m | 1,790 | 13.7% | 1,198.7 m | 12.1% | 20 |
| >20 m | 640 | 4.9% | — | — | 9 |
| >50 m | 75 | 0.6% | — | — | — |

（>6.5 m = 连 13 m 宽旧视觉带的半边都到不了；>0.05 m 是「基本没动」的余量。44 个受影响 cell：`full-000,007,008,009,016–020,022,023,027–038,040,042,043,048–065`；22 个 ≤0.05 m：`full-001–006,010–015,021,024–026,039,041,044–047`，见附录 A。）

最坏点（candidate arc s）：`3494.9→67.1 m`（full-017）、`3867.5→50.7`（full-019）、`7221.1→47.6`（full-037）、`3768.9→40.3`（full-019）、`9585.5→36.8`、`3698.9→36.1`、`9548.6→32.2`、`9631.4→27.8`（full-063）、`6575.6→22.6`（full-034）、`5624.8→18.7`（full-029）、`8747.8→17.5`（full-059）、`8328.9→15.6`（full-051）。

> **旧数字已过期**：`B1-overpass-disposition.md` §3.1 的 `7.2 m@3472 / 62.5 m@4065 / 5.2 m@10050 / 4.1 m@10144` 是 clear-02/clear-06 修复、S5 station reroute 之前的快照，**不能当 current 引用**；current 用上面的 S5 复算（max 67.1 m）。

### 1.5 现有 raw visual 的 after-bypass 式 visual-topmost 复算（baseline）

做法与 `scripts/audit-after-bypass.mjs:30–53` 同：从 **66 个 allpaving GLB 的 312,984 个三角形**（NodeIO 读入 394 ms）建 6 m 网格；对 13,042 行 × probes `[-0.75,-0.32,0,0.32,0.75]` 共 **65,210 个样本**取 topmost（point-in-triangle），expected 用 collision 的 `A.y[i] + dyAt(lat,[-2.3,0,2.3],[0,0.035,0])`；`excess>0.35 m` 为 flag：

| 结果 | 样本 | 占比 |
|---|---:|---:|
| **noSurface**（旧 visual 覆盖不到） | 9,122 | 14.0% |
| **high >0.35 m**（旧 visual 比 candidate 预期高） | 5,865 | 9.0% |
| **low <−0.35 m**（旧 visual 比 candidate 预期低） | 2,307 | 3.5% |
| ok（±0.35 m 内） | 47,916 | 73.5% |

- 31 个 high 区 / 35 个 low 区；max excess **28.63 m @ 3573.6–3595.2**；max low **−69.53 m @ 3970.3–3987.6**；1,916 行（14.7%）至少 1 个 probe 无面。
- 结论：**若今天真跑 "visual topmost 复扫"，会大面积 fail**；`after-bypass = 0 flagged` 只是 collision ribbon 的 0，不代表 visual 对齐。**（derived，不作为 signoff 数据；按 §5 实施后要产出正式 evidence。）**

### 1.6 与重建相关的现有约束（必须知道，决定工作量）

- `world.contentHash = sha(JSON.stringify(world.routes))`；改 visual records 就改 contentHash ⇒ **所有 hash-bound 证据都过期**：probe（`worldContentHash`）、`world-src/route-stations.json` snapshot、`b1-arc-reparam.json` inputs.final 的 12 个 hash、after-bypass binding（`generatedAt > world.generatedAt`）、gate report 等。
- `validate-world.mjs`：26 行 contentHash 自洽；asset 需 `bytes/sha256` 匹配；`sources[]` 的 path/sha/bytes/license/confidence 逐条校验（:42–52）；cell `layers.visual.bytes` == sum(records)、`stats.visualBytes`、`stats.triangles` 都要对上（:95–109）；arc-length contract（:122–168）不动。
- `world-src/sources.json` → `worldSources` 在 `build-world.mjs:352–356` 先算（在 v4 overlay 之前），若新增 generated manifest source 要**在 manifest 写完之后**补（或挪到末尾再算），否则 sha 是旧文件。
- gate `evidence.snapshotChain`（`validate-b1-gate.mjs:443–502`）校验 `evidence/b1-arc-reparam.json` inputs.final 的 12 个 file sha（map：fullProfile、worldV2、afterBypassAudit、validation、probe、boundaryEvidence、buildWorld、v4Overlay、validateWorld、stairsWorld、appTs、probeScript；ledger 还有 probeRepeat/probeBi/routeStations/audit*/validateB1Gate 等字段）。**改了任何一个脚本都要 re-freeze ledger**；`route-stations.json`、`after-bypass`、`validation`、`probe` 都要重写并回填。
- `validate-b1-gate` 的 `g4.visualSource` / `afterbypass.visualTopmost` 是 **hard-coded NOT_DONE**：只产 evidence 不改 gate，两者不会变 PASS；反过来只改 gate 不产证据是作假。必须一起做。
- `evidence/b1-arc-reparam-boundaries.json` 要求和 cell.s 完全一致（66 mappings）：**本方案不改 cell.s**，所以它可原样保留（前提：不要顺手改 chunk 边界，见 §3.3）。
- after-bypass 的 `afterbypass.binding` 还要求 `afterBypass generatedAt > world.generatedAt` 且 live/两个 evidence 副本/ledger 的 sha 一致 → build 后必须重跑。
- 有 `.tmp/b1-station-reroute/` 的 helper（`build-ledger.mjs`、`refreeze-boundaries.mjs`、`write-bi.mjs`）可参考/复用；**它们不在 scripts/ 里，不是正式资产**，实施时最好把复算/重冻的入口固定进 scripts。

---

## 2. 方案比较：切割 vs re-drape vs 全量 re-loft

### 2.1 G4 的原文要求（`docs/reviews/b1-bypass-review.md:108`）

> **G4 源级与视觉一致**：bypass 有新的 source profile/chunks（或明确的新源级 design 文件），visual 与 collision 同源并都重烘；抽查各端点 / 弯心截图，无悬空、嵌入、穿墙；否则只能标 **probe-only**，不算 B1 设计验收。

另见 `docs/gates/B1-status.md` §2.4：G4 #1 visual 与 candidate collision 同源（NOT DONE）；#2 源级新 profile/chunks（NOT DONE）；#3 端点/弯心截图、无悬空/嵌入/穿墙抽查（NOT DONE）；#4 缺位时只能 probe-only（PASS 口径）。`g4.visualSource` 就是这条的机器检查。

### 2.2 四个选项

| 选项 | 做法 | 结果 / 代价 | 判定 |
|---|---|---|---|
| **A. 全量 66-cell re-loft（推荐）** | 用 §3.2 的 13 列 sweep，输入换 candidate `full-profile` 数组，重放 66 块新 GLB + manifest | 只改 visual 层；代码核心就是 v3 生成器的一个函数；312,984 tris 不变；1 份 provenance；audit 可逐顶点验证 | **推荐** |
| B. 按 candidate 窗口切 raw visual + 局部补面 | 按 row index/窗口删旧三角，窗口内新放样 | 44/66 cells 被改；窗重叠；边界没有共享 row（candidate 是重采样后新行）；切缝/法线/UV/重叠 + 混合 provenance；还有 22 个「没改」cell 的微小差也可能不闭合 | 不划算，**否** |
| C. 只重烘受影响 cell，其余保留旧 allpaving | 44 新 + 22 旧 | 看不到工时收益（生成器同一遍）；图省事但 provenance 要按 cell 分支，门/审计要认两套来源；接缝处（若在阈值边缘）容易出小裂 | 否 |
| D. 只把旧网格顶点 warp 到新中心线（re-drape by vertex） | 对每个旧顶点按 row index 用 candidate 的 `x,z,tx,tz,y,s` 重算 | **在本数据上就是 A**（allpaving 是 13 列 × 行的一一网格，无独立拓扑可保留）；仍要重算 UV 的 v（s 变了）和法线；没有省 | = A，直接 A |
| E. waiver / probe-only | 不产同源 visual，只把口径退回 probe-only | 0 代码，但 G4 保持 NOT_DONE，**不能签 B1 design acceptance** | 仅作为「不投工时」的保底，不叫解决 G4 |
| F. 超轻量 3 列路带状 visual（可选 fallback） | 只放样 `lats [-2.3,0,2.3]`、`dys` 用 collision 的 [0,0.035,0]；约 52k tris | 严格同源、与 collision 顶面完全一致；但丢掉 13 列 shoulder/路缘的现有外观，full 变成窄带 | 只当「时间不够且只要同源证据」的 fallback；本文不推荐 |

### 2.3 为什么不是「程序切割」

- candidate 不是「同一条 polyline 的重新参数化」：它把多段线移到新位置（最大 67.1 m），还改了 y（max 22.64 m）；`fullCurves` / `fullDetours` / `fullStairBypasses` 生成的是**新行**，与 raw 行没有「同参数」的对应边；按到 raw 的最近点去切，switchback 会跳腿（near-parallel 两腿相距 <1 m 的例子见 `B1-overpass-disposition.md` §3.4）。
- 要切的话每个窗都要处理 4 条边：旧边界的接缝 + 新旧切向差 + 法线 + UV v（s 已变弧长）。而全量 re-loft 只要一遍：**每个 candidate 行直接生成 13 个顶点**。所以「切割」既省不了代码也不省机时。
- 「re-drape」在别的资产里可能指「把已有非网格几何按新中心线变形」；**本数据的 allpaving 恰好是纯 grid sweep**，re-drape 就是重新放样（re-loft），不需要任何 nearest/权重/变形场。§1.2 已验证。
- 反过来说：**若保留旧几何（不重放），G4 就还是 NOT_DONE**，不能靠改文案过。

### 2.4 新源级 design 文件（满足 reviewer 的「或明确的新源级 design 文件」）

新 visual 的源 = `generated/full-profile.json` 本身（candidate guide；已有 sha）+ 新 `generated/full-visual-manifest.json`（声明：source sha、cross-section 常量、row 切分、生成器、每块 sha）。这就把「新 source profile + 新 source chunks + 明确 design 文件」三件都挂上了；但 **status 仍是 candidate-pending-field-validation / designed，不是 owner accepted**，G4 关闭 ≠ B1 通过。

---

## 3. 推荐方案详设：full 66-cell re-loft

### 3.1 输入 → 输出

**只读输入**：`public/data/generated/full-profile.json`（13,042 行；`arrays.{x,y,z,tx,tz,s,stepIdx,zoneIdx,riser}` + `lats`/`crossSectionDy`）；`public/data/corridor/manifest.json`（行数/旧 chunk 元数据，可选）；`public/data/v4/corridor/allpaving/allpaving-manifest.json`（texture variant 按 index%3 的来源/命名）；`public/data/v4/textures/granite_paving/*`（外部贴图，**只引用不复制**）。

**新产物**（全部新文件，不动旧 allpaving/v3）：

| 文件 | 内容 |
|---|---|
| `public/data/generated/full-visual/paving-000.glb` … `paving-065.glb` | 66 个新 GLB；170,391 v / 312,984 t，预计 ~11.4 MB（拓扑/材质与现 allpaving 一一对应） |
| `public/data/generated/full-visual-manifest.json` | schema `b1-full-visual-source-1`：full-profile sha、常量、row 切分、每块 `url/rowRange/arcRange/verts/tris/bytes/sha256/textureVariant`、totals；**这是新源级 design 记录** |
| `world-src/route-audit/visual-source-audit.json` | 同源审计 + visual topmost 结果（§4.1）；`evidence/b1-visual-source-audit.json` 同字节副本 |
| `evidence/b1-visual-source-shots/*.png` + `evidence/b1-visual-source-shots.json` | 端点/弯心截图 + 每张 s/state/errors/文件 sha |
| `evidence/b1-visual-source-gate-report.json` | 重跑后的 gate report（新快照） |

**要改的代码**（不改数据文件本身，见 §3.5）：

| 文件 | 改动 | 估行 |
|---|---|---:|
| **新** `scripts/full-visual-source.mjs` | 导出 `applyFullVisualSource(worldV2, ctx)` + CLI：读 full-profile，按 §3.2 生成 66 GLB、写 manifest、改 world.v2 full cells 的 visual / provenance / artSet / sourceIds、补 source 条目、返回摘要 | 200–300 |
| **新** `scripts/audit-visual-source.mjs` | §4.1 的全部检查与 evidence 输出；`--check` 只读复验 | 200–300 |
| **新** `tests/probe-full-visual.mjs` | 端点/弯心截图（§4.2），写 shots JSON；与 `tests/probe-full-route.mjs` 同 Playwright 环境 | ~150 |
| `scripts/build-world.mjs` | 在 `applyV4Overlay` 之后（`:847–851`）调用 `applyFullVisualSource`；重算 `contentHash`；补 `worldV2.visualSource` / full route `artSet` / `sourceIds` / source 条目 | +20–40 |
| `scripts/validate-b1-gate.mjs` | `g4.visualSource` 与 `afterbypass.visualTopmost` 改 computed（读 audit + 当前 sha/sha 绑定），非 NOT_DONE；detail 更新 | ~60–100 |
| `scripts/validate-world.mjs` | 可选：加 full visual → manifest → full-profile 的 hash 链强校验（至少对 66 个 url 前缀/full.visualSource 存在） | ~20 |
| `world-src/sources.json` | 加 `b1-full-visual-manifest` 条目（`path: ../public/data/generated/full-visual-manifest.json`，license `MIT-project-original`，confidence `designed`）——注意 build 顺序（§3.4） | +10 |
| `evidence/b1-arc-reparam.json` | **re-freeze**：`inputs.final` 全部 hash 换新（含 buildWorld / v4Overlay / validateWorld / audit scripts / validateB1Gate），新增 `fullVisualManifestSha256` 等；`afterBypass`/`validation`/`walk`/`snapshot` 段落同步 | 重写 |
| `docs/gates/B1-s5-snapshot.md` 或新 `B1-s6-snapshot.md` | 新快照/gate 数字（可选但建议） | 新文件 |

### 3.2 生成器算法（逐顶点 spec）

```js
const A = profile.arrays, N = A.s.length                 // 13042
const L = profile.lats, DY = profile.crossSectionDy      // 13 列；两个数组与 raw 完全一致
for (let c = 0; c < 66; c++) {
  const r0 = 200 * c, r1 = Math.min(N - 1, 200 * (c + 1)) // 201 行；末块 42 行
  for (let i = r0; i <= r1; i++) for (let j = 0; j < 13; j++) {
    const nx = -A.tz[i], nz = A.tx[i]                      // normal = (-tz, tx)
    pos = [A.x[i] + nx * L[j], A.y[i] + DY[j], A.z[i] + nz * L[j]]
    uv  = [L[j] / 4, A.s[i] / 4]                           // 等价 u=(lat+6.5)/13*3.25-1.625；v=s/4 (弧长)
    col = lift(v3Color(i, j, A.riser[i]))                  // 0.82 + 0.2*c；hash 公式照抄 build-corridor.mjs:108–127
  }
  idx: a=i*13+j; (a, a+13, a+1), (a+1, a+13, a+14)        // 与 v3 相同：addTri(a,c,b)+addTri(b,c,d)
}
// normals: 先对 13042 行全局做面积加权面法线 (addTri(a,c,b), addTri(b,c,d))，归一化，
//          再按 chunk 切片 —— 不能每块单独算，否则 chunk 边界法线会断。
```

硬约束 / 易错点：

- **使用 `profile.lats` / `profile.crossSectionDy` 原数组**，不要重推 `dyFor` 公式（数值应一致但没必要）；`dyFor` 只在 v3 生成阶段用过。
- **UV 的 v 必须用 candidate `A.s[i]`（弧长）**，不是 raw s；u 用 `L[j]/4`（或写回 `(L[j]+6.5)/13*3.25−1.625` 等价形式）。
- **法线全局算**（§1.2；面积加权），不能每 chunk 独立；索引顺序与 v3 一致（否则背面剔除/光照会炸）。
- **chunk 边界行双份**：行 `200c` 同时属于上一块最后一行与下一块第一行（与 v3/allpaving 相同）；相邻块边界行的 pos/uv/normal 必须逐位相同（同一计算路径）→ 无 seam。
- **颜色**：`isRiserRow` 用 candidate `A.riser[i]`；v3 hash 基于 `i,j`（全局行号）——重放后原位置颜色不变；别用新 s 重算 hash。
- **材质/贴图**：`v4_paving_slab_all`：baseColor [1,1,1,1], metallic 1, rough 1, baseColorTexture→`granite_paving_<v>_albedo.png`、normalTexture、metallicRoughnessTexture→`granite_paving_<v>_orm.png`，sampler wrapS/T=10497；`v = ['granite_paving','granite_paving_b','granite_paving_c'][c%3]`；`doubleSided: true`。**GLB 放在 `generated/full-visual/` 后，外部 URI 应写 `../../v4/textures/granite_paving/…`** —— `stairsWorld.ts:99–108` 的 `preprocessUrlAsync` 收到 `rootUrl + uri` 后用 `new URL(url, document.baseURI)` 规范化 `..`，新相对路径同样有效（当前 allpaving 的 `../../textures/…` 走的就是这条路）。
- **代码位置**：用 `@gltf-transform/core` 的 NodeIO（已是依赖）；**不要**用 `weld()/prune()` 合并顶点（会改 vertex count/顺序）；也可以直接写 GLB JSON/BIN（参照 v3 的 `writeGlb`），两者皆可，以「vertex 顺序 = row-major 13 列」为准。
- 预期计数：`66` block；`(65×201 + 42)×13 = 170,391` verts；`65×4800 + 984 = 312,984` tris。任何别的数字都 fail。
- **不要把新 GLB 写到 `v4/` 或 `corridor/` 下**：`prepare-assets` 会重建 `public/data/v4`（`prepare-assets.mjs:48–49`），源资产保持只读；`generated/` 不会被它清掉，`npm run assets` 每次会重新生成。

### 3.3 边界与 `cell.s`（保留现状；明确记录 0.0456 m 的既有残差）

- 沿用 **row-index 切分**（`200c..200(c+1)`）就保住了原 allpaving 每块的 verts/tris 形状（201 行×13 = 2,613 verts；末块 42×13 = 546）。
- 但 **现有 `cell.s` 的边界是用 raw manifest 的 fromM/toM（0.1 m 舍入）经 `arcAtSourceS` 映射来的**，与 candidate 行 `A.s[200c]` 并不逐位相等：**17 个 cell（full-041…full-057）有 0.0099–0.0456 m 的边界差**（max 0.0456 在 full-049/full-050 交界）。这是 B1 G2 弧长重参数化已存在的残差，不是本方案造成。
- **建议：本方案不复位 cell.s**（不动 collision 的 sRange / `b1-arc-reparam-boundaries.json`），而在 `layers.visual.provenance` 里记录 `rowRange` + 真实 `arcRange=[A.s[r0],A.s[r1]]`；audit 对 `|A.s[r0] − cell.s[0]|` 允许 ≤0.05 m 并记录 maxBoundaryDelta=0.0456。**不要**把这 0.0456 写进「同源 residual」当成几何误差——它是 chunk 边界标签的舍入残差（若想清零：改 `build-world.mjs:758` 的 `chunkBoundariesArc` 为按 row index 取 `A.s[200c]`，则碰撞 sRange 也会变，需重建 boundary evidence + 重跑 collision/probe，是另一个可选 cleanup）。
- 因为 cell.s 没改：`validate-world` 的 `full.sMin/sMax==full-profile`、arc contract、`b1-arc-reparam-boundaries.json`（66 mappings）都保持 PASS；只需重写 world.v2/visual 相关 hash。

### 3.4 provenance / 接线（建议字段）

**每 cell**（放进 `layers.visual.provenance`，会被 contentHash 覆盖）：`{ schemaVersion: 'b1-full-visual-source-1', sourceSha256: <full-profile 64hex>, rowRange: [r0,r1], arcRange: [A.s[r0],A.s[r1]], chunk: 'full-XXX', generator: 'scripts/full-visual-source.mjs' }`。
**full route 上**（`full.visualSource`，也在 contentHash 里）：

```json
{
  "schemaVersion": "b1-full-visual-source-1",
  "mode": "reloft-13col-from-full-profile",
  "generator": "scripts/full-visual-source.mjs",
  "source": { "url": "generated/full-profile.json", "sha256": "f3e1fc83…（64hex）", "rows": 13042, "sMax": 9869.632718558894 },
  "manifest": { "url": "generated/full-visual-manifest.json", "sha256": "…" },
  "chunkRows": 200, "columns": 13,
  "lats": [ … ], "crossSectionDy": [ … ],
  "material": "v4_paving_slab_all", "textureVariants": ["granite_paving","granite_paving_b","granite_paving_c"],
  "counts": { "cells": 66, "verts": 170391, "tris": 312984, "bytes": "…" }
}
```

- `full.artSet = 'b1-full-visual-source'`；`full.sourceIds`：**去掉 `v4-allpaving-manifest`**（不再被 full 使用）、加 `b1-full-visual-manifest`，保留 `corridor-profile`, `corridor-manifest`, `v4-textures-manifest`（贴图仍来自 v4）；`world.sources` 里 `v4-allpaving-manifest` 可留（文件还在，validate 会校验存在）。`world.v4.full` 摘要也要同步（不然还是写「66 allpaving」）。
- `world.sources` 新增 `b1-full-visual-manifest`（`path: ../public/data/generated/full-visual-manifest.json`，`role: visual-source-manifest`，`license: MIT-project-original`，`confidence: designed`，`bytes/sha256` 用写完后的文件）。**顺序陷阱**：`worldSources` 在 `build-world.mjs:352–356` 已经先算完（早于 visual 生成）——实现时在 manifest 写完之后 push({...bytes,sha256})，不要提前。
- 每 cell `contentHash = sha(JSON.stringify(cell.layers))` 重算；`stats.visualBytes/triangles`、`layers.visual.bytes/triangles`、`records[0]` 的 `url/bytes/sha256/triangles/artSet/material/schemaVersion:'gltf2'` 全部按新文件重填；`worldV2.contentHash = sha(JSON.stringify(worldV2.routes))` 在最后重算。`worldV2.generatedAt` 会变（after-bypass freshness 要用）。

### 3.5 `build-world` hook 的接法（建议）

```js
// build-world.mjs 末尾（现 :847–851）
const v4Summary = await applyV4Overlay(worldV2, { data, io, sha, layerRecord, profile, fullChunkBoundariesArc })
worldV2.contentHash = sha(JSON.stringify(worldV2.routes))
worldV2.v4 = v4Summary

const { applyFullVisualSource } = await import('./full-visual-source.mjs')
const vs = await applyFullVisualSource(worldV2, { data, io, sha, layerRecord })  // 内部重新 readFile generated/full-profile.json
worldV2.contentHash = sha(JSON.stringify(worldV2.routes))
worldV2.visualSource = vs
```

- 现行 v4 overlay 会把 full visual 换成 allpaving（保持不动，随后被同源层覆盖）；**不要**改 v4-overlay 的 full 段逻辑（减少差异），只在其后加一步。
- `fullProfile` 变量在 `build-world.mjs:787` 的块作用域内，末尾不可见 → 新模块里再 `readFile(join(data,'generated','full-profile.json'))` 即可（注意读的是刚写出的同一字节）。
- 重跑顺序 / re-freeze 清单见 §5.3。

### 3.6 风险 / 边界

| 风险 | 处理 |
|---|---|
| tangent 翻转/退化 → 13 列法向反转 | 已复算：min dot 0.874，0 negative，无零/非单位；audit 再验 `|N|=1` 且相邻行法向点积>0 |
| 法线在 chunk 边界断开（明暗缝） | 法线全 13,042 行一起算后切片；audit 查 seam 顶点逐位相等 |
| 边界 s 标签对不上（≤0.0456 m） | 不改 cell.s；provenance 记录 row `arcRange`；audit 允许 0.05 并在报告显著写 maxBoundaryDelta |
| 新 GLB 的 relative texture URI 404 | 路径从 `generated/full-visual/` 出发写 `../../v4/textures/...`；probe 里检查 0 failed request（参考 `probe-v4.mjs`） |
| 老 allpaving 仍被别的 route 引用 | stairs 用 man18，不用 allpaving；改后 grep `full.cells.visual` 全部是 `generated/full-visual/`，旧 v4/allpaving 只作只读源/对比 |
| 出现「全部同源」但画面在远线处穿模/悬空 | 需要 §4.2 的截图复核（不能只靠数字）；full 是 QA 探针，没有 props/护栏/桥，不要把缺护栏说成通过桥 |
| 改了 contentHash 后旧证据全红 | 按 §5.3 全链重跑 + ledger re-freeze；**不要**只改 world 不重冻 → `evidence.snapshotChain`/probeBinding 会 FAIL |
| 别的工作同时改 world | 写之前 `git status` / 对照 S5 hash；本方案期间串行；备份原 world.v2（或 `.tmp` copy） |
| 误把 candidate-level 当 design | 交付措辞只用「candidate G4 evidence / same-source visual rebuild」；B1 仍 7 NOT_DONE，不能写 B1 PASS；status 仍是 candidate-pending-field-validation |

---

## 4. 验收（可执行判据）

### 4.1 同源审计 `scripts/audit-visual-source.mjs`（新，必须落 evidence）

建议输出 `world-src/route-audit/visual-source-audit.json`（+ `evidence/b1-visual-source-audit.json` 同字节副本），`ok` 由下列 check 全 true 才为 true（gate 直接读它，**不再硬编码**）：

| # | check | 判据 / 期望 |
|---|---|---|
| V1 | 66/66 cell 的 visual record 在 `generated/full-visual/`；`full.artSet='b1-full-visual-source'`；manifest 66 块与 records 一一对应；sha/bytes/triangles 相同 | 66/66 |
| V2 | **逐顶点复算**：每 cell 按 §3.2 从 full-profile 算 expected，与 GLB POSITION 比 maxErr | ≤1e-3 m（float32；预期 ~1e-4），覆盖 170,391 / 170,391 顶点 |
| V3 | UV：`u==L[j]/4`、`v==A.s[i]/4`；法线单位长度、与重算法线 maxErr | ≤1e-5；法线 ≤1e-3（复算法线可能因为法线归一化/浮点） |
| V4 | 顶点/三角形/topology：每块 `verts=2613/546`（末块）、`tris=4800/984`；index 全 `0..V-1`；全局 totals 170,391 / 312,984 | 精确相等 |
| V5 | **seam**：`c` 最后一行（13 个顶点 pos/uv/normal）== `c+1` 第一行（跨 chunk 边界逐位相等） | 0 mismatch；边界 gap 0 |
| V6 | **hash 绑定**：audit.snapshot.fullProfileSha256 == 当前 full-profile file sha；worldV2Sha256/contentHash == 当前 world；manifest sha；per-cell provenance.sourceSha256 == 该 sha；generator sha；audit 文件自身 sha 写回后校验 | 全 true |
| V7 | **visual-topmost**：按 `audit-after-bypass.mjs` 同口径（6 m grid、point-in-triangle、probes `[-0.75,-0.32,0,0.32,0.75]` × 13,042 行 = 65,210 样本；expected `A.y+dy3`；flag `excess>0.35`） | **flagged 0、noSurface 0、zones 0**；maxExcess 预期 ≈0.0034 m（13 列 crown vs 3 列 collision 的差，理论 max 0.0073；远低于 0.35） |
| V8 | 边界标签：`|A.s[200c]−cell.s[0]|`≤0.05，记录 maxBoundaryDelta=0.0456；cell.s 连续、sMin/sMax 与 full-profile 一致 | 记录 not fail |
| V9 | `world.v2` 里 full 66 cells 无 allpaving url；`full.sourceIds` 含 `b1-full-visual-manifest`；`world.sources` 有 id 且 sha/bytes/license/confidence 对 | 66/66 |

> 额外建议：audit 的 topmost 块同时报「visual top 与 collision ribbon top 的差」；同点 collision top 来自 3 列 ribbon；差应为 crown 差 ≤0.0073 m（+ y 插值）——现在不用单独写脚本（可复用 `audit-after-bypass.mjs` 的 `topAt` 逻辑）。

### 4.2 端点 / 弯心截图（reviewer G4 的「抽查各端点 / 弯心截图，无悬空、嵌入、穿墙」）

新 `tests/probe-full-visual.mjs`（Playwright，与 `tests/probe-full-route.mjs` 同环境：`OPENWORLD_URL` 默认 4180、`PLAYWRIGHT_MODULE`/`PLAYWRIGHT_CHROMIUM` 同默认）：
`goto ?zone=full&quality=standard` → 等 ready → reload → 对每个 sample `window.__openworld.teleportAtS(s)` → 等 0.6–1 s（`tickStreaming` 加载 current+next）→ 截图 → 记录 `state().streaming.loaded`、`state().stats`、`perf()`、`errors()`；监听 console error / pageerror / requestfailed。

**建议采样（candidate arc s，均来自 §1.4/§1.5 复算，足够覆盖 5 条 fullDetours、3 条 stair 重铺窗、最坏偏移与最大弯）**：

- 端点：`s = 0.7`、`s = 9868.9`（= sMax−0.7，即 probe 的 stopS）
- 最大弯心（curvature top）：`8639.6, 6731.5, 2554.7, 7841.5, 3223.6, 9009.6, 8894.3, 6540.7, 9861.6`
- 最大偏移：`3494.9 (67.1), 3867.5 (50.7), 7221.1 (47.6), 3768.9 (40.3), 9585.5 (36.8), 3698.9 (36.1), 6575.6 (22.6), 5624.8 (18.7), 8747.8 (17.5), 8328.9 (15.6)`
- 建议至少 16 张（去重后 ~18）：端点 2 + 弯心 6–8 + 偏移 8–10；另可选 2 张旧 allpaving 同 s 的 before/after 对照。
- 判据：0 console error / 0 pageerror / 0 requestfailed；every shot `streaming.loaded.length ≥ 1`；每张以中心线附近可见铺装 + 连续无空洞/悬空/嵌入/穿墙、**由 reviewer 目检**；shots JSON 写 sha256。
- **draw-call QA**：现 `window.__openworld.perf()` 只有帧率/帧时（`app.ts:565–579`），**没有 drawCalls**。若要把 gate 文案里的 "draw-call QA" 真当验收，需要给 e2e API 加 drawCalls 统计（或改成只要求截图 QA）。这是小改（1 个 getter），别在文档里写「draw-call QA 已过」。

### 4.3 回归 / gate 结果

- `node scripts/validate-world.mjs --report test-results/world-v2-validation.json` → 0 errors；3 routes / 80 cells；contentHash 与 world 自洽。
- `node scripts/audit-after-bypass.mjs` → **仍 0 flagged / 0 zones**（candidate 几何未动）；`generatedAt > world.generatedAt`；两份 evidence 副本同 sha；ledger 指向新 sha。
- `node scripts/audit-g2-corners.mjs --check` → 21/21 PASS（预期完全不变，geometry 未动）；`audit-stairs-qa` → PASS 7/7；`update-route-stations.mjs --check` → 14/14 hard PASS（重写 snapshot contentHash 后）。
- `tests/probe-full-route.mjs` 重跑（因为 contentHash 变）→ **F 266,618 / R 256,160 ticks** 预期逐位不变（collision/guide 未动）；reached、stuck=false、fall 0；repeat 两次 ticks 相同；bi binding OK；`b1-evidence-check.mjs --require-walk-pass` 通过。
- `validate-b1-gate.mjs`：**22 PASS / 0 FAIL / 7 NOT_DONE**（原 20/0/9；`g4.visualSource` 与 `afterbypass.visualTopmost` 转 PASS）；blockers 7：`g2.selfIntersectionEndpoints, afterbypass.dispositionRegister, walk.perTickTrace, walk.continuousRoundTrip, walk.robustness, portals.coverage, g1.fullRouteProvenance`。**B1 仍 FAIL / NOT PASSED**——不要写 B1 PASS。G4 这一条变成 PASS 的前提是：gate 里真的做 computed 检查（读 audit + snapshot 绑定），而不是把字符串改成 PASS。
- 备注：G4 修复不会让 `g1.fullRouteProvenance` 自动 PASS（不要为了凑数顺手给 cell 加 decisionIds 而不做 provenance 设计）。

### 4.4 明确不验收 / 不许宣称

- 不是「B1 通过」「0→10412.2 双向走通」「design-level accepted」「visual source 已 owner 接受」。
- 不关闭 G1/G2/G3/G6/G5 的其他 7 个 NOT_DONE（G4 只是一条）。
- 不能把重铺装的 candidate full visual 说成「桥/上跨设计」；clear-02/clear-06 的 overpass disposition 仍空，护栏/桥面没有新造。
- 不能把 derived 复算（本文 §1.4/§1.5）当签收 evidence——要重新运行 audit 落盘。
- 不能改 `B1-status.md` 的历史结论来「补 G4」——只写新快照/新 gate。

---

## 5. 实施顺序与时间预算

### 5.1 分步 / 估时（单 agent，2–4 h；机时 ~10–15 min）

| # | 步骤 | 估时 | 说明 |
|---:|---|---:|---|
| 1 | 冻结/备份：确认 S5 hash；备份 `world.v2.json`（`.tmp`）；确认没有别的 writer | 5–10 min | 拿写 scope；串行；不要与别的 task 同时 rebuild |
| 2 | 写 `scripts/full-visual-source.mjs`（§3.2）+ `build-world` hook | 40–70 min | 先用 1 块与现 allpaving 对比；全量后计 170,391/312,984；self-test residual |
| 3 | 写 `scripts/audit-visual-source.mjs`（V1–V9）+ evidence 副本 | 30–50 min | topmost 复用 after-bypass 的 grid 思路（可 import 函数或复制） |
| 4 | 跑 `node scripts/build-world.mjs` → 检查 log、contentHash、66 chunk 文件、counts | 1–3 min | build 增量：生成 66 GLB + manifest（~11.4 MB） |
| 5 | 重跑 after-bypass / validate-world / stairs QA / G2 corners / update-route-stations（写） | ~5 min | 后 4 个应 PASS/不变；更新 stations snapshot |
| 6 | 起 dev server，`node tests/probe-full-route.mjs` 两次 + 重建 bi（sticky helper）；`b1-evidence-check --require-walk-pass` | 4–6 min | 单次 elapsed 54.3 s、total 57.6 s（现 evidence）；重复运行 tick 相同；F/R ticks 预期不变 |
| 7 | 写/跑 `tests/probe-full-visual.mjs` 截图 16–18 张 | 20–40 min | Playwright + 目检；写 shots JSON |
| 8 | 改 `validate-b1-gate.mjs` 的两个 check → computed；重跑 gate report | 30–50 min | 注意 `validate-b1-gate` hash 也进 ledger |
| 9 | re-freeze：`evidence/b1-arc-reparam.json` inputs.final 全 12+ hash、after-bypass 两份副本、boundary evidence、evidence 副本、gate report；`b1-evidence-check` | 20–40 min | `.tmp/b1-station-reroute/*` 有 helper 可参考；把新 key 加进 ledger |
| 10 | docs：`docs/gates/B1-s6-snapshot.md`（或 S5 追记）+ 本文件更新「实现状态」；如有新 gate report 命名 | 10–20 min | 只说 candidate G4 证据；B1 仍 FAIL |

**只做最小「可审」切片**（不做 gate 接线）≈ 1.5–2 h：2–7 + audit；但此时 gate 仍是 NOT_DONE（不能写 G4 PASS），只能把结果交 reviewer。

### 5.2 建议的重跑命令（有序；具体 flag 以脚本帮助为准）

```bash
# 0) before: snapshot hash / backup world.v2
# 1) 生成 + 同源审计
node scripts/build-world.mjs
node scripts/audit-after-bypass.mjs
node scripts/audit-visual-source.mjs                 # 新；--check 只读复验
node scripts/validate-world.mjs --report test-results/world-v2-validation.json
node scripts/audit-stairs-qa.mjs --json .tmp/stairs-qa/stairs-qa-audit.json --quiet
node scripts/audit-g2-corners.mjs --check
node scripts/update-route-stations.mjs               # 写 station json + B1-stations AUTO；再 --check 14/14
# 2) dev server (127.0.0.1:4180) 常驻，然后：
node tests/probe-full-route.mjs                      # 写 test-results + evidence；再跑 repeat 生成 bi
node tests/probe-full-visual.mjs                     # 新；截图
node scripts/validate-b1-gate.mjs --report evidence/b1-visual-source-gate-report.json
node scripts/b1-evidence-check.mjs --require-walk-pass
# 3) re-freeze ledger / evidence 副本（用 .tmp helper 或新写的 refreeze 脚本），再重跑 gate 确认 snapshotChain PASS
```

（`npm run assets` = `prepare-assets` + `build-world`：`prepare-assets` 只重建 `public/data/v4` 与若干 copy，`generated/` 不受影响；之后 build-world 会重新生成 `generated/full-visual`。如果从 clean 状态走 `npm run assets`，要先确保新 generator 在 build-world 中，否则 `generated/full-visual` 不会被生成/更新 → world 会引用旧文件。）

### 5.3 re-freeze 要动的文件（遗漏任何一个都会把 PASS 打回 FAIL）

- `evidence/b1-arc-reparam.json` `inputs.final` 全部 hash 换新：gate map 校验的 12 项（fullProfile、worldV2、afterBypassAudit、validation、probe、boundaryEvidence、buildWorld、v4Overlay、validateWorld、stairsWorld、appTs、probeScript）+ ledger 其它字段（probeRepeatSha256、probeBiSha256、routeStationsSha256、dataRepairsSha256、auditG2CornersSha256、auditAfterBypassSha256、auditStairsQaSha256、updateRouteStationsSha256、validateB1GateSha256）+ 新文件（full-visual-manifest、audit-visual-source、visual shots、gate 等）；`worldV2ContentHash`、`worldV2GeneratedAt`、`probeBytes`、`fullProfileBytes` 同步。
- `evidence/b1-after-bypass-audit-final.json` / `-arc.json` 必须与 live `world-src/route-audit/after-bypass-audit.json` 同 sha（gate 的 afterbypass.binding 要求两份副本一致）。
- `world-src/route-stations.json` snapshot（contentHash 变了）→ 跑 `update-route-stations.mjs`。
- `test-results/world-v2-validation.json`（contentHash）；`evidence/b1-arc-reparam-boundaries.json`（cell.s 未变可保留；但 ledger 里 boundaryEvidenceSha 要跟它一致）。
- probe 三件套：`test-results/b-full-route-probe.json` = `evidence/b-full-route-probe.json`；`evidence/b-full-route-probe-bi.json`；`evidence/b1-arc-reparam.json` 里的 probe sha。
- `evidence/b1-visual-source-audit.json`、shots、manifest、gate report；`evidence.snapshotChain` 会对当前 hashes 重新核。
- 如果改了 gate 脚本的 `g4.visualSource`/`afterbypass.visualTopmost` 文案，`validateB1GateSha256` 也变 → ledger 必须写新 sha；别把 ledger 的旧 hash 抄回去。

### 5.4 与其它 blocker 的关系

修 G4 后 gate：`g4.visualSource` + `afterbypass.visualTopmost` 两条 PASS；剩 7 blockers 仍是 extended NOT_DONE。**不要**把这当成「B1 现在可以签」：B1 仍 FAIL；本方案不改 G1/G2/G3 disposition/G5 portal/G6 trace/robustness。如果 owner 想的是「先把 G4 变 PASS 给 B1 让路」，另一条路是 owner 明确接受 probe-only（不签 design）——文档里已经写明。

---

## 附录 A · 受影响 / 未受影响 cell（derived，nearest raw-centerline）

**>0.05 m（44）**：`full-000, full-007, full-008, full-009, full-016, full-017, full-018, full-019, full-020, full-022, full-023, full-027, full-028, full-029, full-030, full-031, full-032, full-033, full-034, full-035, full-036, full-037, full-038, full-040, full-042, full-043, full-048, full-049, full-050, full-051, full-052, full-053, full-054, full-055, full-056, full-057, full-058, full-059, full-060, full-061, full-062, full-063, full-064, full-065`

**≤0.05 m（22）**：`full-001, full-002, full-003, full-004, full-005, full-006, full-010, full-011, full-012, full-013, full-014, full-015, full-021, full-024, full-025, full-026, full-039, full-041, full-044, full-045, full-046, full-047`

**边界残差（17，cell.s 对行边界 arc）**：`full-041…full-057`；差值 0.0099–0.0456 m（max @ full-049/full-050 交界 0.0456）。

## 附录 B · 复算口径（可重做）

1. **nearest 距离**：`d[i] = min_k hypot(A.x[k]−B.x[i], A.z[k]−B.z[i])`（raw `A` / candidate `B`，n=13042，brute force；leg 未区分；纯 xz）。阈值的「连续段合计弧长」按 candidate `B.s` 累加。结果见 §1.4。
2. **visual topmost**：同 `audit-after-bypass.mjs:30–53`：读 66 个 `full.cells[i].layers.visual.records[0].url` 的 POSITION/索引 → 312,984 三角形 → 6 m 网格（`Math.floor(cx/6)*100000+floor(cz/6)`）→ 对 13,042 行 × 5 probes 取 point-in-triangle top y（±2 邻格）→ `expected = A.y[i] + dyAt(lat,[-2.3,0,2.3],[0,0.035,0])` → excess `top−expected`、`>0.35` flag / `noSurface`。结果见 §1.5。**只用 NodeIO 读 GLB（394 ms），未写任何文件。**
3. **allpaving 可重建**：raw `profile.arrays` 按 §1.2 公式重建 `paving-000.glb` 的 2,613 POSITION，maxErr 0.010 m（mean 5.1e−3）。用于证明 allpaving = raw sweep。
4. **candidate tangent sanity**：对 i=0..n−2，`dot(t_i, unit(P_{i+1}−P_i))` 的 min 0.874、负值 0、单位长度 0 违例；相邻 `s` 重复 1633 次（= zeroLengthSteps）。用于证明 13 列 `N=(−tz,tx)` 放样安全。

## 附录 C · 必读的原文位置

- G4 原文：`docs/reviews/b1-bypass-review.md` §3.2（L108）；`docs/gates/B1-status.md` §2.4（L84–92）、§4（L162）、§5 #7（L180）。
- 旧 offset 数（已过期，不要当 current）：`docs/plans/B1-overpass-disposition.md` §3.1 L58。
- S5 快照：`docs/gates/B1-s5-snapshot.md`（full-profile f3e…、world 2393…、gate 20/0/9）。
- 生成链：`scripts/build-world.mjs:738–761`（arc 重参数化）、`:787–800`（full-profile 写盘）、`:801–833`（full collision + cells）、`:847–851`（v4 overlay + contentHash）；`scripts/v4-overlay.mjs:44–72`（full visual = allpaving swap）；`../scripts/v4/build-allpaving-v4.mjs:13–35`；`../scripts/v3/build-corridor.mjs:112–149,168–173`。
- 校验/门：`scripts/validate-world.mjs:26,42–52,91,95–109,122–168`；`scripts/validate-b1-gate.mjs:443–502`（snapshotChain）、`:835–842`（visualTopmost）、`:977–984`（g4.visualSource）。
- after-bypass topmost 口径：`scripts/audit-after-bypass.mjs:30–53`。
- 运行时 visual 加载：`src/game/stairsWorld.ts:92–120`（full 与 stairs 共用；`preprocessUrlAsync` L107）。
- 回归证据/命令：`docs/gates/B1-s5-snapshot.md` §复算；`tests/probe-full-route.mjs`（probe elapsed 54.3 s / total 57.6 s，见 evidence）；`scripts/b1-evidence-check.mjs --require-walk-pass`。

---

## 实施状态（S6，task-32 b1-visual-reloft，2026-12-19）

本方案已实施并重冻（candidate-level；B1 仍 FAIL：27 PASS / 0 FAIL / 2 NOT_DONE）。要点：

- 新 `scripts/full-visual-source.mjs`（`applyFullVisualSource`，build-world 在 applyV4Overlay 后调用）→ 66 个 `public/data/generated/full-visual/paving-000..065.glb`（170,391 v / 312,984 t / 11,373,392 B）+ `public/data/generated/full-visual-manifest.json`（26e6fb42…）；world contentHash `bb500b2a8ce54973`，world sha `fa52b793…`，full-profile 未变 f3e1fc83…。
- 新 `scripts/audit-visual-source.mjs`（V1–V10）10/10 PASS，`world-src/route-audit/visual-source-audit.json` = `evidence/b1-visual-source-audit.json`（63202289…）。
- 新 `tests/probe-full-visual.mjs` → 20 张截图（endpoint 2 + apex 6 + max-offset 10 + cross-leg disclosure 2）+ `evidence/b1-visual-source-shots.json`（9b293455…），0 console/page/request errors。
- **与 §4.1 V7 的差异（lead 已同意）**：主判据 = **walkable band**（核心 cols 4..8 = lats ±2.3，与 after-bypass 3 列 collision ribbon 同宽）104,328 tris × 65,210 样本 → 0 flagged / 0 noSurface / 0 zones；**全 13 列 surface 辅助扫有 6 high / 1 zone**（s 9096.6–9100.6，rows 12340–12343 shoulder cols 11–12 的 cross-leg shoulder 重叠；G2 min non-local approach 12230↔12340，d 6.734 m），作为 disclosure 写入 audit/gate，**不得写「全表面 0 flagged」**。
- gate：`afterbypass.visualTopmost` 与 `g4.visualSource` 改 computed；`evidence.snapshotChain` map 12→18 key；ledger S6（18/18 assertions）；gate 最终 27 PASS / 0 FAIL / 2 NOT_DONE（`portals.coverage`, `g1.fullRouteProvenance`），gate report 13d735be…。
- 详情：`docs/gates/B1-s6-snapshot.md`、`evidence/b1-visual-source-audit.json`、`evidence/b1-visual-source-shots.json`、`public/data/generated/full-visual-manifest.json`。
