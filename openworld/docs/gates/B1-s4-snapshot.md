# B1 S4 快照证据重冻（task-26 · b1-s4-refreeze · 2026-12-19）

**结论：三个证据链 FAIL 已消除；B1 gate 仍 FAIL，不是 PASS。**

- 重冻前（S4 原状，10:44:33Z 实跑）：29 项 = **10 PASS / 5 FAIL / 13 NOT_DONE / 1 ADVISORY**（18 blockers，1 warning = boundary 证据过期）。
- 重冻后（10:50:04Z，`evidence/b1-s4-refreeze-gate-report.json`，sha256 `fd3e0f9fe13ee941…`）：**13 PASS / 2 FAIL / 13 NOT_DONE / 1 ADVISORY**（**15 blockers，0 warning，exit 1**）。
- 转 PASS 的 3 项：`evidence.snapshotChain`、`afterbypass.binding`、`walk.repeatability`；boundary stale warning 同时消失。
- 剩余 FAIL（**本次未动**）：`g2.minTurnRadius`（min 1.61 m @ arc s 93，14 个重采样步 >30°，4 m 为 reviewer 建议阈值、未签字，waiver 待 owner 签）、`stations.reachability`（7 个 low 站 >20 m，最大 200.26 m @ jingshiyu）。13 个 NOT_DONE 照旧。
- **未改** world / full-profile / decisions / build-world / 任何脚本 / 路线 / `docs/gates/B1-waiver-request.md`（mtime 仍 18:43:22）；没有 build，没有 git 操作。

## 0. 快照（未变，仍是 S4）

| 对象 | 值 |
|---|---|
| `public/data/generated/full-profile.json` | sha256 `4e013c96c7c8668b518e7b4f55b1d2116587d8eaa3a62770abbf1ad302797896`；1,925,013 B；13,042 行；sMax `8821.601574565528` |
| `public/data/world.v2.json` | sha256 `b1188e556559d499e4bda668264ece725c3cb8f21f51de990b824ea844214d2c`；contentHash `a61a04952840217d`；generatedAt `2026-12-19T10:39:50.588Z` |
| `world-src/decisions/data-repairs.json` | sha256 `dbc7022259bb4bce…`（未改） |
| `scripts/build-world.mjs` | sha256 `350df1ac702af489…`（未改） |
| `docs/gates/B1-waiver-request.md` | mtime 18:43:22，未改 |

数据 mtime 仍是 18:39:50（任务开始前 task-25 的 S4 build 结果）；本次只改 evidence / test-results / docs。全部实测在 S4 快照上完成。

## 1. 三个 FAIL 的旧因（重冻前）

| check | 旧状态 | 原因 |
|---|---|---|
| `evidence.snapshotChain` | FAIL | `evidence/b1-arc-reparam.json` 的 `inputs.final` 还是 S1（8902 m / 11700 行）的 12 个哈希；重冻前初跑为 6/12 匹配、metaOk=false。 |
| `afterbypass.binding` | FAIL | live audit 已是 S4（`451b92e0…`）但 evidence 两份副本还是旧的（`54241e3b…` / `3a4dc2d1…`），且 ledger 记的是 S1 audit。 |
| `walk.repeatability` | FAIL | `evidence/b-full-route-probe-bi.json` 还是 S1 的重复走测（F 242666 / R 230805），与 S4 的 probe（F 241150 / R 228916）对不上。 |

另有 warning：`evidence/b1-arc-reparam-boundaries.json` 的 66 个 from/to 仍是 S1 的 cell 边界（sMax 8902）。

## 2. 本次重跑（全部实跑，非复制旧值）

| 步骤 | 命令 | 结果 |
|---|---|---|
| after-bypass 复扫 | `node scripts/audit-after-bypass.mjs` | exit 0；**flagged 0 / zones 0**；probes `[-0.75,-0.32,0,0.32,0.75]`；geometry rows 13042 / sMax 8821.601574565528；generatedAt `2026-12-19T10:45:58.250Z`；sha256 `64ad6a4947c4d544…` |
| audit 副本 | 字节复制 live → `evidence/b1-after-bypass-audit-final.json`、`-arc.json` | 两份 sha256 都 = `64ad6a49…`（= live） |
| validate-world | `node scripts/validate-world.mjs --report test-results/world-v2-validation.json` | exit 0；0 errors / 320 warnings；3 routes / 80 cells；contentHash `a61a04952840217d`；arc contract PASS；generatedAt `2026-12-19T10:46:03.734Z`；sha `102ca2a1…` |
| probe run 1（canonical） | `node tests/probe-full-route.mjs` | exit 0；binding.ok=true；B1-EVIDENCE-CHECK PASS 25/25；generatedAt `2026-12-19T10:47:28.962Z`；elapsedMs 53353；sha256 `bc75daa7…`；twin 逐字节相同 |
| probe run 2（repeat） | `B1_PROBE_OUT=.tmp/b1-s4-refreeze/probe-repeat.json node tests/probe-full-route.mjs` | exit 0；ticks / grounded / ungrounded / fall / reached / stuck 及 traceTail 与 run1 **完全一致**；generatedAt `2026-12-19T10:48:27.593Z`；elapsedMs 53425；`evidence/b-full-route-probe-repeat.json` sha256 `dc9305bd…` |
| bi 摘要重建 | `node .tmp/b1-s4-refreeze/write-bi.mjs` | `evidence/b-full-route-probe-bi.json`（2170 B，sha `2b0d8c69…`）：`repeatRun2IdenticalTicks=true`、`probeFileSha256=bc75daa7…`、`repeatRun2GeneratedAt=2026-12-19T10:48:27.593Z` |
| boundary 重建 | `node .tmp/b1-s4-refreeze/refreeze-boundaries.mjs` | 66 个 mapping 的 from/to = 当前 `world.v2 routes[full].cells[i].s`，首尾 0..8821.601574565528，连续；sha `c63ff409…`（旧 `a0fd998d…` 存档） |
| ledger 重冻 | `node .tmp/b1-s4-refreeze/build-ledger.mjs` | `evidence/b1-arc-reparam.json`（20,350 B，sha `6cef16a0…`）：12/12 inputs.final、15/15 assertions ok |
| gate 重跑 | `node scripts/validate-b1-gate.mjs --report evidence/b1-s4-refreeze-gate-report.json` | **13 PASS / 2 FAIL / 13 NOT_DONE / 1 ADVISORY**；blockers 15；warnings 0；exit 1；报告 sha `fd3e0f9f…`（同份复制到 `test-results/b1-gate-report.json`） |

### 2.1 双向走测数字（run1 = canonical）

| 方向 | startS → endS | simulatedTicks | grounded / ungrounded | fallRespawns | reachedStopAt | stuck |
|---|---:|---:|---:|---:|---|---|
| forward | 1 → 8821.5 | **241150** | 238596 / 2554 | 0 | true | false |
| reverse | 8821.5 → 0 | **228916** | 89071 / 139845 | 0 | true | false |

- consoleErrors 0 / pageErrors 0；`stopAt` forward `8820.901574565527`、reverse 1、forwardBackoffS 0.7；`binding.ok=true`（before==after，served==disk）。
- 两次 run 的 `sim` / `reverse` 10 个 tick 字段、`traceTail`、console/page errors 完全一致（`repeatRun2IdenticalTicks=true`）。
- 与 task-25 的 S4 probe（曾被 `b1-g2-radius-probe.json` 记录）相比 tick 数相同：241150 / 228916。

## 3. 账本重冻（`evidence/b1-arc-reparam.json`）

- S1 原账本（sha `e3aefcc5…`，18,737 B，generatedAt `2026-12-19T09:42:04.808Z`）**原样存档**：`evidence/b1-arc-reparam.s1-archive.json`。
- S1 boundary 映射（sha `a0fd998d…`）**原样存档**：`evidence/b1-arc-reparam-boundaries.s1-archive.json`。
- 现 `evidence/b1-arc-reparam.json`：`snapshotStage: "S4"`，`author: "b1-s4-refreeze"`，`task: "task-26"`，`generatedAt` = 18:50:02 +08；`inputs.final` 换成 S4 的 12 个必检哈希（另含 probeRepeat / probeBi / dataRepairs / routeStations 的附加哈希）；`inputs.previousFinalS1` 保留旧 S1 final 便于对照；`history` 指到 S1 存档；`reFreeze` 记录重跑项与未动项。
- `assertions` = 15 条，全部 ok=true：弧长合同 3 条、cell/boundary 1 条、collision 覆盖 1 条、after-bypass 2 条、G2 几何 1 条、双向走测 1 条、repeat 1 条、validate-world 1 条、stairs QA 1 条、probe binding 1 条、S4 快照未变 1 条、12 哈希链 1 条。
- 12 个必检哈希里 **7 个变化**（fullProfile、worldV2、afterBypassAudit、validation、probe、boundaryEvidence、buildWorld）；**5 个未变**（v4Overlay `6b82cca0…`、validateWorld `43b17764…`、stairsWorld `476e1730…`、appTs `3845f875…`、probeScript `da72e8cb…`）。
- 新的 12 个哈希全 64 位列在 ledger 的 `inputs.final`；gate 现报 **12/12 file sha256 + contentHash/generatedAt/bytes match the current snapshot；15/15 ledger assertions ok**。

## 4. boundary 证据

- 旧文件 66 个 from/to 是 S1 的（最大偏差 80.86 m）；已按当前 S4 的 `world.v2 routes[full].cells[*].s` 重建：`mappings.length=66`，`from`/`to` 精确等于 cell.s，`0 → 8821.601574565528` 连续。
- 新增字段：`prevFrom/prevTo/prevCollisionRows`（S1 对照）、`previousSha256`、`snapshotStage:"S4"`、`refrozenBy`；collisionRows 合计 11725（S1 11156）。
- gate 的 `g2.arcLength` 现含 **+ boundary mapping OK**，warnings 由 1 → 0。

## 5. gate 重冻后状态（`evidence/b1-s4-refreeze-gate-report.json`）

| 状态 | 数量 | checks |
|---|---:|---|
| PASS | 13 | world.validation, **evidence.snapshotChain**, afterbypass.zero, **afterbypass.binding**, evidence.probeBinding, walk.bidirectional, **walk.repeatability**, g2.arcLength, g2.maxSlope, g2.stepAngle, stairs.qa, stations.mapping, g1.decisionsInManifest |
| FAIL | 2 | g2.minTurnRadius（1.61 m @93，14 步>30°，4 m 阈值未签）; stations.reachability（7 low 站，max 200.26 m @jingshiyu） |
| NOT_DONE | 13 | g2.thresholdsSigned, g2.selfIntersectionEndpoints, afterbypass.visualTopmost, afterbypass.dispositionRegister, walk.perTickTrace, walk.continuousRoundTrip, walk.robustness, walk.ciWired, stations.wired, portals.coverage, g1.fullRouteProvenance, g4.visualSource, g7.gateWired |
| ADVISORY | 1 | stations.sNearestCurrentMonotonic |

- gate 仍 exit 1，**B1 NOT PASSED**；18 → 15 blockers 的变化只来自 3 个证据链 FAIL 转 PASS 与 1 条 warning 消失，**没有**改任何阈值/waiver/数据结构。
- 未被本次触碰的 FAIL：g2.minTurnRadius 的 waiver 请求仍是 unsigned（`docs/gates/B1-waiver-request.md` 未改）；stations.reachability 的 7 low 站未做 source-level 处置。

## 6. 复现

```powershell
node scripts/audit-after-bypass.mjs
Copy-Item world-src/route-audit/after-bypass-audit.json evidence/b1-after-bypass-audit-final.json -Force
Copy-Item world-src/route-audit/after-bypass-audit.json evidence/b1-after-bypass-audit-arc.json -Force
node scripts/validate-world.mjs --report test-results/world-v2-validation.json
node tests/probe-full-route.mjs
$env:B1_PROBE_OUT='.tmp/b1-s4-refreeze/probe-repeat.json'; node tests/probe-full-route.mjs
node .tmp/b1-s4-refreeze/refreeze-boundaries.mjs
node .tmp/b1-s4-refreeze/write-bi.mjs
node .tmp/b1-s4-refreeze/build-ledger.mjs
node scripts/validate-b1-gate.mjs --report evidence/b1-s4-refreeze-gate-report.json
```

- 中间产物/脚本在 `.tmp/b1-s4-refreeze/`（before/ 为改前备份、probe-run1/2.log、gate 中间 JSON、3 个 .mjs 脚本）；S1 存档在 evidence 里。
- `test-results/b1-gate-report.json` = `evidence/b1-s4-refreeze-gate-report.json` 的逐字节副本。

## 7. 本次改动 / 新文件（sha256）

| 文件 | 改后 | 说明 |
|---|---|---|
| `evidence/b1-arc-reparam.json` | `6cef16a0…`（20,350 B） | S4 账本；原 S1 账本 → `evidence/b1-arc-reparam.s1-archive.json`（`e3aefcc5…`） |
| `evidence/b1-arc-reparam-boundaries.json` | `c63ff409…`（23,536 B） | 66 cell 映射；S1 原文件 → `…boundaries.s1-archive.json`（`a0fd998d…`） |
| `world-src/route-audit/after-bypass-audit.json` | `64ad6a49…`（449,998 B） | 新跑到 10:45:58.250Z；0/0 |
| `evidence/b1-after-bypass-audit-final.json` `-arc.json` | `64ad6a49…` | 字节级副本 |
| `test-results/world-v2-validation.json` | `102ca2a1…`（27,124 B） | 新跑于 10:46:03.734Z |
| `evidence/b-full-route-probe.json` / `test-results/…` | `bc75daa7…`（36,378 B） | run1，twin 逐字节相同 |
| `evidence/b-full-route-probe-repeat.json` | `dc9305bd…`（36,380 B） | run2（新） |
| `evidence/b-full-route-probe-bi.json` | `2b0d8c69…`（2,170 B） | 重建 repeat 摘要 |
| `evidence/b1-s4-refreeze.json` | `a4a97fe5…`（12,406 B） | 本次重冻摘要（before→after 表、命令、结果） |
| `evidence/b1-s4-refreeze-gate-report.json` / `test-results/b1-gate-report.json` | `fd3e0f9f…`（43,628 B） | 重冻后 gate 报告 |
| 本文件 | — | `docs/gates/B1-s4-snapshot.md` |

旧值（供对照）：ledger `e3aefcc5…`；boundaries `a0fd998d…`；after-bypass `451b92e0…`（live） / `54241e3b…`（final 旧） / `3a4dc2d1…`（arc 旧）；validation `d521e60c…`；probe `5062e9ad…`；bi `ea8d75a8…`。

## 8. 口径 / 不做声称

- 只能写「S4 快照证据已重冻；3 个证据链 FAIL 转 PASS」——**不能写 B1 PASS / B1 gate PASS**（还有 2 FAIL + 13 NOT_DONE，exit 1）。
- 不能写「minTurnRadius 已解决」或「waiver 已签」：1.61 m < 4 m 仍 FAIL，waiver 仍待 owner 签。
- 走测仍是 candidate guide + 3 列 QA collision strip 的两次独立 simulate（反向用 teleportAtS 起走）；不是连续往返，不是 design acceptance。
- 没有改 route / build / decisions / world / waiver；没有跑 build；没有 git。
