# B1 G7 gate closure — task-30：`g2.selfIntersectionEndpoints` + `afterbypass.dispositionRegister`

日期：2026-12-19 · 作者：b1-gate-closure（task-30） · 状态：**只读 gate 变更 + 新 disposition register；B1 gate 仍未通过（7 NOT_DONE）。**

**结果：gate 20 PASS / 0 FAIL / 9 NOT_DONE / 0 ADVISORY（9 blockers，exit 1）→ 22 PASS / 0 FAIL / 7 NOT_DONE / 0 ADVISORY（7 blockers，exit 1）。**
29 checks；blocking 28，blockingPass 19→21，blockers 9→7。本轮只把两个 extended NOT_DONE 接成 computed PASS：
`g2.selfIntersectionEndpoints`（接入既有 `scripts/audit-g2-topology.mjs`）与 `afterbypass.dispositionRegister`（新增 19 区 disposition register）。
**未改 world / build / decisions（full-profile、world.v2、data-repairs、build-world 的 sha 全部不变）；B1 仍未 PASS，剩余 7 个 NOT_DONE 见 §4。**

## 0. 变更文件（本轮只改这些）

| 文件 | 动作 | sha256 |
|---|---|---|
| `scripts/validate-b1-gate.mjs` | 改：接入 topology audit + disposition register 判定 | 76,493 B / `1ca5d602…309` → 80,030 B / `8b5c898d93931728013b1c4f4ea38f50ecb51629ac7ad36dd0a442231dd6c189` |
| `world-src/route-audit/overpass-disposition.json` | 新：19 区 disposition register | 22,949 B / `ae0e8a822fdb0f6e76bc553bfaa65379a54753ca4199d777c0f7e0c2db24d6f3` |
| `docs/plans/B1-gate-closure.md` | 新：本说明 | — |
| `evidence/b1-gate-closure-gate-report.json` | 新：本轮 gate report（= `test-results/b1-gate-report.json` 同内容副本） | 43,146 B / `bebb19d5687259c1d062ad207092ea4cf387f1a46a6a32193fb9d106eae7b6e8` |
| `evidence/b1-gate-report.json` | 重跑 `npm run check:b1` 刷新 | 43,147 B / `7216efa9add78aa0469f5ff9182c992affd0b960d906da5b1f61b085320730dd` |

未动（逐值/逐 sha 不变）：`public/data/generated/full-profile.json` `f3e1fc83…9349ee`、`public/data/world.v2.json` `2393c8ce…b772e49f`（contentHash `17314c5a85530fc0`）、
`world-src/decisions/data-repairs.json` `662c874a…3e4710f`、`scripts/build-world.mjs`、`scripts/audit-g2-topology.mjs`、`world-src/route-audit/topmost-culprits.json`、
`world-src/route-audit/after-bypass-audit.json`、`evidence/b1-arc-reparam.json`、全部 probe/ledger 证据。

## 1. before → after summary

| 项 | before（S5，20 PASS） | after（本轮） |
|---|---:|---:|
| total | 29 | 29 |
| PASS | 20 | **22** |
| FAIL | 0 | 0 |
| NOT_DONE | 9 | **7** |
| ADVISORY | 0 | 0 |
| blocking | 28 | 28 |
| blockingPass | 19 | **21** |
| blockers | 9 | **7** |

by gate：G2 6→7 PASS（7/7），G3 2→3 PASS（3/4），其余不变：G7 3/3、G6 4 PASS/3 NOT_DONE、G5 4 PASS/1 NOT_DONE、G1 1 PASS/1 NOT_DONE、G4 0 PASS/1 NOT_DONE。
verdict 仍 `FAIL`，exit 1。

本轮转 PASS 的两项：

- `g2.selfIntersectionEndpoints` — extended / G2 / basis `computed`
- `afterbypass.dispositionRegister` — extended / G3 / basis `computed`

## 2. `g2.selfIntersectionEndpoints` — 接入既有 topology audit

### 2.1 gate 现在判定什么

`buildReport()` 里新增子进程调用（记录进 `execution`）：

```
node scripts/audit-g2-topology.mjs --json --check
```

并 `readJsonFile('world-src/route-audit/g2-topology-audit.json')` 读已存报告。PASS 需要全部成立（任一不成立即 `FAIL`，不再是硬编码 NOT_DONE）：

1. 子进程 exit 0；stdout JSON 的 `checks[]` 全部 `pass === true`（当前 10/10）；
2. `verdict.computed === 'PASS'`；
3. 快照绑定：`inputs.fullProfile.sha256 === 当前 full-profile sha`（`f3e1fc83…`）；
4. `goldenCheck.pass === true && goldenCheck.registered === true`（当前 20/20，`S5-post-station-reroute-f3e1fc83`）；
5. `selftest.pass === true`（7/7）；
6. 已存 `g2-topology-audit.json` 的 `summary` 与 fresh run 的 `summary` 逐字段相等、且其 `inputs.fullProfile.sha256` 也等于当前 full-profile（防陈旧报告）。

原 `NOT_DONE`（basis `known-gap`）条目替换为上述 computed 判定；失败时 detail 会列出 exitCode / checks / golden / selftest / snapshotBound / savedBound / verdictOk。

### 2.2 当前数字（S5，full-profile `f3e1fc83…`，rows 13042，sMax 9869.632718559）

| 量 | 值 |
|---|---:|
| validEdges / zeroLengthSteps | 11,408 / 1,633 |
| 非相邻候选对（evaluated / bbox pass） | 306,860 / 306,860 |
| crossings / touches / overlaps | **0 / 0 / 0** |
| near pairs（d ≤ 4.6 m、s-gap ≥ 10 m） | **0** |
| min non-local self-distance | **6.734 m**（rows 12230↔12340，arc gap 109.129 m） |
| endpoint tangent deviation（start / end） | **0.027° / 1.585°**（tol 5°） |
| boundary turns（82 points / 41 union windows） | max **25.058°** @ row 13032；median 4.577°；>30°: **0** |
| boundary snap | 82/82，max err 0.100333 m（tol 0.15 m） |
| tangent unit norm max |hypot−1| | 0.000678（>0.01: 0） |
| non-adjacent duplicate xz vertices | 0 |

阈值口径：stepAngle 30 / maxSlope 50 / minRadius 1.5 / arcTolerance 1e-6 为 W-R1 owner-signed；边界转角复用 signed 30°。
**near threshold 4.6 m、min s-gap 10 m、endpoint tangent tol 5°、boundary snap 0.15 m 仍是 audit-provisional-unsigned**（`thresholds.signedStatus = partly-unsigned`），gate detail 里明确写了 
`Provisional-unsigned: near 4.6 m, min s-gap 10 m, endpoint tol 5 deg`。该条 PASS 只表示「既有 topology audit 的 10 项判据 + golden + selftest 在该快照上通过」，不等于 B1 G2 其余项或 B1 整体通过。

审计边界（沿用 `docs/plans/B1-g2-topology.md` 的 limitations）：xz 中心线拓扑，y 仅记录不参与判据；不覆盖三维净空（那是 after-bypass 的职责），也不等于 visual 同源验收。

## 3. `afterbypass.dispositionRegister` — 19 区逐区 disposition register

### 3.1 文件与语义

新增 `world-src/route-audit/overpass-disposition.json`（schema `b1-overpass-disposition-1`，generatedAt `2026-12-19T11:45:57.032Z`，sha256 `ae0e8a82…d6f3`）。
它不是 owner waiver：`ownerWaiver: null`，`dispositionSummary.ownerWaivers: 0`；**没有任何 owner 签名声明**。
它记录的是：**原 19 个 topmost zone 已由 candidate 改线处理，当前 after-bypass 复扫 0 flagged / 0 zones，因此按「closed-by-candidate-rework」逐区结案（不是按 waiver 例外）**。

- 原始扫描：`world-src/route-audit/topmost-culprits.json`（sha `8db5adeb…7868a`，generatedAt 2026-12-19T06:54:49.680Z，schema `route-topmost-culprits-2`）：**738 flagged rows / 19 zones**，max excess 69.22 m，source-s（arc 重参数化之前）。
- 当前 after-bypass：`world-src/route-audit/after-bypass-audit.json`（sha `cfe671ed…222d83`，generatedAt 11:38:54.690Z）：**flaggedPoints 0 / flagged 0 / zones 0**，probes `[-0.75,-0.32,0,0.32,0.75]`，geometry rows 13042 / sMax 9869.632718558894。
- 绑定：full-profile `f3e1fc83…`、world.v2 `2393c8ce…`、data-repairs `662c874a…`、topmost-culprits `8db5adeb…`、g2-topology-audit `794c810c…`、after-bypass `cfe671ed…`；gate 逐项与当前文件 sha 比对。

每条 zone 字段：`id`、`s0`、`s1`、`original{flaggedRows,maxExcessM,farLegRows,shoulderRows,maxAbsDeltaS,culpritChunks}`（逐值来自 topmost-culprits.json）、`disposition`、`candidateDecisions[{id,kind,fromS,toS,overlapS}]`、`basis`。
`farLegRows/shoulderRows` 是 topmost-culprits.json 的 triage 归因，不是最终设计判决，本 register 不拿它当结论。

### 3.2 19 区 → active candidate decision（source-s 窗口重叠）

Overlap 由 `data-repairs.json` 中 `status === 'candidate-pending-field-validation'` 的 full 路线 decision 窗口算（`fullBypasses` / `fullCurves` / `fullStairSmooths` / `fullStairBypasses` / `fullDetours`，加 `hairpin-chord-candidate` 的 `fullExtensionToS`=1914）；括号内为 overlap 米数。

| zone | source-s | flaggedRows | maxExcessM | active candidate decisions（overlap m） |
|---|---:|---:|---:|---|
| topo-01 | 1872–1879 | 8 | 0.95 | b1-g2-radius-02 (6), b1-g2-fillet-t1-f01-c06-1875 (4.6), hairpin-chord-candidate (4.4) |
| topo-02 | 1887–1899 | 13 | 2.37 | b1-1896-corner-fillet (12), b1-g2-radius-02 (12), hairpin-chord-candidate (12) |
| topo-03 | 3464–3800 | 337 | 69.22 | b1-station-detour-jingshiyu-3386-4190 (336) |
| topo-04 | 5855–5865 | 11 | 7.08 | b1-5860-uturn-bezier (10) |
| topo-05 | 6260–6268 | 9 | 2.54 | b1-6264-loop-bypass (8), b1-6264-loop-entry-fillet (2) |
| topo-06 | 7536–7549 | 14 | 8.76 | b1-station-detour-wangrensong-chaoyangdong-7488-7734 (13) |
| topo-07 | 7607–7623 | 17 | 14.14 | b1-station-detour-wangrensong-chaoyangdong-7488-7734 (16) |
| topo-08 | 8584.3–8592.3 | 46 | 2.99 | b1-8588-stairs-redrape (8) |
| topo-09 | 8854.5–8867.2 | 80 | 8.64 | b1-8871-stairs-requantize (12.7) |
| topo-10 | 9123.1–9126.1 | 4 | 0.50 | b1-station-detour-tianjie-9093-9378 (3) |
| topo-11 | 9236.1–9246.1 | 11 | 1.29 | b1-station-detour-tianjie-9093-9378 (10) |
| topo-12 | 9271.1–9273.1 | 3 | 0.44 | b1-station-detour-tianjie-9093-9378 (2) |
| topo-13 | 9278.1–9284.1 | 7 | 0.69 | b1-station-detour-tianjie-9093-9378 (6) |
| topo-14 | 9445.1–9455.1 | 11 | 0.54 | b1-9453-zone14-bypass (10) |
| topo-15 | 9597.1–9651.1 | 55 | 5.37 | b1-station-detour-bixiaci-9577-9721 (54) |
| topo-16 | 9931.1–9941.1 | 11 | 2.47 | b1-station-detour-wuyueduzun-yuhuangding-9931-10240 (10) |
| topo-17 | 9969.1–9973.1 | 5 | 0.74 | b1-station-detour-wuyueduzun-yuhuangding-9931-10240 (4) |
| topo-18 | 10012.1–10073.1 | 62 | 25.42 | b1-station-detour-wuyueduzun-yuhuangding-9931-10240 (61) |
| topo-19 | 10083.1–10116.1 | 34 | 9.81 | b1-station-detour-wuyueduzun-yuhuangding-9931-10240 (33) |

共 15 个 distinct active decisions。**19/19 zone 窗口至少与 1 个 active decision 重叠**；重叠不是「整窗全覆盖」，也没有声称单条 decision = 单区归因；closure 的证据是**当前 after-bypass 0/0 + 原窗口被 candidate rework 覆盖**。

### 3.3 gate 如何判定（防止编造/陈旧）

`afterbypass.dispositionRegister` 不再硬编码 NOT_DONE，改为读 register 并做如下校验（全过才 PASS）：

1. `schemaVersion === 'b1-overpass-disposition-1'`；
2. `originalScan.sha256 === topmost-culprits.json 当前 sha`，`flaggedRows === 738`，`zones === 19`；
3. `zones[]` 长度 19，逐项 `id/s0/s1/original{flaggedRows,maxExcessM,farLegRows,shoulderRows,maxAbsDeltaS,culpritChunks}` 与 topmost-culprits.json 的 19 区**逐值相等**；
4. 每区 `disposition === 'closed-by-candidate-rework'`，且 `candidateDecisions` 非空；每个引用的 decision id 必须**当前仍是 active**（`candidate-pending-field-validation`），其 fromS/toS 与 register 一致、与 zone 的 source-s 窗口 overlap > 0、overlapS 与 gate 重算相差 ≤0.01 m；
5. `currentAfterBypass.sha256 === 当前 after-bypass-audit.json sha`，`flaggedPoints === 0`（= 当前 ab），`zones === 0`（= 当前 ab）；
6. `binding.fullProfileSha256 / worldV2Sha256 / dataRepairsSha256 / topmostCulpritsSha256` 全等于当前文件 sha；
7. 当前 after-bypass 必须 0 flagged / 0 zones；`ownerWaiver === null` 且 `dispositionSummary.ownerWaivers === 0`（本轮不是 waiver 路径，不接受伪造签字）。

register 缺失 → 仍 `NOT_DONE`（detail 带缺失 path）；存在但不一致 → `FAIL`（detail 列出 problems）。

### 3.4 与其它 gate 项的关系 / 不能声称的事

- **`afterbypass.visualTopmost` 仍 NOT_DONE**：原 topmost 扫描（738/19）是 v4 visual 几何（312,984 tris）的 pre-bypass 扫描；当前 after-bypass 的 topY 来自 66 条 collision ribbon（3 列 × 5 lat），**不是 visual GLB**。本 register 只做「19 区逐区 disposition + 当前 after-bypass 0/0」；**不声称 visual topmost 已清零，也不声称 G4 visual 同源**。
- 所有 cited candidate decisions 仍是 `candidate-pending-field-validation` / `confidence: designed`，**没有任何 decision 被 accepted**；本 register 不是 source-level 设计验收，也不改 `world.v2.decisions`。
- `docs/plans/B1-overpass-disposition.md` 的旧 clear-02/clear-06 分析（356 快照）已被后续 candidate 改线（clear-06 z18 bezier → clear-02 topology → task-27 station detour）取代；本轮不引用旧数字当 current 证据。
- 旧 19 区以 source-s 记；当前 `arrays.s` 是 arc length。register 的窗口比较都在 source-s 域（topmost-culprits 与 data-repairs 的 fromS/toS 同域），没有把 old-s 与 arc-s 直接混比。

## 4. 剩余 7 NOT_DONE（blocking；均不在本轮范围）

| gate | id | 缺口 |
|---|---|---|
| G3 | `afterbypass.visualTopmost` | after-bypass topY 来自 66 collision ribbons（3 列），非 visual GLB；无 visual topmost 复扫（B1-status G3 #10） |
| G6 | `walk.perTickTrace` | 只有 30 行 traceTail（t,s,y,lateral,grounded,speed）；无 x/z/cell 全量 per-tick trace |
| G6 | `walk.continuousRoundTrip` | 反向是 `teleportAtS` 后另起 simulate，不是连续 0→sMax→0 往返 |
| G6 | `walk.robustness` | 只跑过 lookAhead 1.5 / 固定 tick / 0 lateral；无 33 fps / lateral offset 变体 |
| G5 | `portals.coverage` | `portals-street.json` 只有 4 street portal；其余 M11 portal 无同口径 s/宽/高，validate-world 无 portal 检查 |
| G1 | `g1.fullRouteProvenance` | full route 无 decisionIds，0/66 cell 带 decisionIds，无 per-row provenance |
| G4 | `g4.visualSource` | full visual 仍是 66 个 raw v4 corridor GLB，与 candidate guide/collision 不同源 |

## 5. 负向测试（隔离副本，未动真 state）

把 patched gate 复制到 `.tmp/b1-gate-closure/negtest/scripts/validate-b1-gate.mjs`（只改 ROOT 与 DISPOSITION_PATH 指向测试文件）后逐场景跑：

| 场景 | 结果 |
|---|---|
| register 文件缺失 | `afterbypass.dispositionRegister` → NOT_DONE；21 PASS / 8 blockers（exit 1） |
| 改一个 zone disposition 为 `owner-waiver` | → FAIL（`topo-01:disposition`） |
| 改一个 candidate decision 为非 active id | → FAIL（`topo-04:inactive-decision:not-a-real-decision`） |
| 原样 valid copy | → PASS；22 PASS / 7 NOT_DONE |
| topology 子进程加 `--near 6.8`（收紧 near 阈值） | `g2.selfIntersectionEndpoints` → FAIL（checks 8/10, golden false, verdict false） |

说明 gate 不是「有文件就 PASS」。

## 6. 复跑 / 报告

```
node scripts/validate-b1-gate.mjs --report evidence/b1-gate-closure-gate-report.json
node scripts/validate-b1-gate.mjs                     # 文本 checklist，exit 1
npm run check:b1                                       # 刷新 evidence/b1-gate-report.json
```

本轮 gate report：`evidence/b1-gate-closure-gate-report.json`（另同内容副本 `test-results/b1-gate-report.json`）；`evidence/b1-gate-report.json` 由 `npm run check:b1` 刷新。

sha256：closure report `bebb19d5…e7b6e8`（= test-results 副本，generatedAt `2026-12-19T11:48:07.579Z`）；`evidence/b1-gate-report.json` `7216efa9…0730dd`（generatedAt `2026-12-19T11:48:08.892Z`）。两者 summary 相同（22/0/7/0，blockers 7）。

结果行（文本）：`checks: 29 total = 22 PASS / 0 FAIL / 7 NOT_DONE / 0 ADVISORY (blocking 28, blockers 7)`，verdict FAIL，exit 1。

## 7. 边界 / 给 lead 的注记

- 未改 world / build / decisions：full-profile sha `f3e1fc83…`、world.v2 sha `2393c8ce…`、contentHash `17314c5a85530fc0`、data-repairs sha `662c874a…` 均与 S5 一致；`evidence.snapshotChain` 仍 PASS（12/12 file sha + 15/15 assertions）。
- **S5 ledger `evidence/b1-arc-reparam.json` 的 `inputs.final.validateB1GateSha256` 仍记 pre-task-30 gate (`1ca5d602…309`)**，因为本轮没有改 ledger。它不是 gate `evidence.snapshotChain` 检查的 12 个文件之一（也不在 ledger A15 的 12 个 required hashes 内），不影响任何 gate check；若 lead 要 ledger 与最新 validator 完全对齐，需要另行 refreeze。
- 本轮未运行 `npm run check` / `world:validate --report test-results/world-v2-validation.json`：那会重写 validation report 的 generatedAt（哈希漂移 → `evidence.snapshotChain` FAIL），所以只跑 gate 与 `check:b1`。
- 阈值注记：G2 topology 的 near/minSgap/endpointTol/boundarySnap 仍是 audit-provisional-unsigned；本轮 PASS 不把它们变成 owner-signed。
- B1 gate 总体仍是 FAIL（7 NOT_DONE）；本轮没有让 B1 通过。
