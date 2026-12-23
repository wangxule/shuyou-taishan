# B1 G7 · blocking validator prototype（`scripts/validate-b1-gate.mjs`）

- 任务：task-22（b1-g7-validator）｜2026-12-19
- 范围：只新增 `scripts/validate-b1-gate.mjs` 与本说明；**未改** build-world / validate-world / world 数据 / package.json / decisions。
- 本次运行快照（2026-12-19 17:49 +08）：world contentHash `59c699b8617b8a6d`、world sha256 `6e675576…b9da`、full-profile sha256 `b1c0a9e9…4283`（11,700 行，sMax `8902.465390980335`）。

> **快照提示（重要）**：下面的逐项数字来自 17:49 +08 的 S0 快照（= `evidence/b1-arc-reparam.json` 完整绑定的最后一版：11,700 行）。写本说明期间 **task-20 b1-stair-redrape** 已把 full-profile/world/build 重建为 S1（13,043 行，full sha `08e43c31…`，contentHash `5059d0fa2f1b35fb`），但 arc ledger/probe-bi/after-bypass evidence 副本等尚未重新冻结：此时重跑本脚本仍判 **FAIL**，新增 `evidence.snapshotChain` / `afterbypass.binding` / `walk.repeatability` / `stations.mapping` 等 FAIL（20 blockers），其中 `stairs.qa` 已变 PASS（1633/1633）。**结论以 `node scripts/validate-b1-gate.mjs --json` 的当前输出为准**；旧 ledger 一遇 state 变化就 FAIL 是脚本的有意设计。
- **结论：B1 GATE = FAIL（17 blockers；exit 1）**。29 项检查：11 PASS / 4 FAIL / 13 NOT_DONE / 1 ADVISORY（28 项 blocking）。
  - 过的：world validation、after-bypass 0/0、双向 evidence/hash、G2 弧长、G2 坡度、station 映射数据。
  - 挡门的：G2 转角（88.86° / 77 步 >30°）、G2 最小半径（0.77 m <4 m）、stairs QA（807/1633 阶丢失）、7 个 low 站可达性，以及 G1/G2/G3/G4/G5/G6/G7 的已知未完成项（见 §3）。

## 1. 用法

```bash
node scripts/validate-b1-gate.mjs                  # 人读 checklist + verdict
node scripts/validate-b1-gate.mjs --json           # 完整 JSON report → stdout
node scripts/validate-b1-gate.mjs --report <path>  # JSON report 写到 path（相对 cwd）
node scripts/validate-b1-gate.mjs --help
```

- 退出码：`0` = 所有 blocking 检查 PASS；`1` = gate FAIL（有 FAIL 或 NOT_DONE）；`2` = 参数/运行时错误。
- 当前 `node scripts/validate-b1-gate.mjs` → 文本 checklist，`exit 1`；`--json` → 同一份 report 的 JSON，`exit 1`。
- 只读：子进程都按只读方式调用；临时报告写在 OS temp 并清理；唯一可选写入是 `--report`。

### Report 结构（`schemaVersion: "b1-gate-report-1"`）

```jsonc
{
  "verdict": "FAIL", "ok": false, "exitCode": 1,
  "summary": { "total": 29, "pass": 11, "fail": 4, "notDone": 13, "advisory": 1,
               "blocking": 28, "blockers": 17, "core": {...}, "extended": {...}, "byGate": {...} },
  "snapshot": { "worldV2": {...}, "fullProfile": {...}, "afterBypassAudit": {...}, ... },
  "thresholds": { "maxStepAngleDeg": 30, "minTurnRadiusM": 4, "maxSlopeDeg": 50, "signed": false },
  "checks": [{ "id", "tier", "gate", "title", "status", "blocking", "basis", "detail", "evidence", "data" }],
  "blockers": [{ "id", "gate", "tier", "status", "title", "detail" }],
  "warnings": [], "execution": [{ "name", "exitCode", "ms" }], "notes": [...]
}
```

- `status`：`PASS` / `FAIL`（有反证）/ `NOT_DONE`（要件或证据缺失，同样挡门）/ `ADVISORY`（非 blocking）。
- `tier: "core"` = 本次要求的汇总范围；`tier: "extended"` = G1–G7 审计里仍未完成的其余 B1 要件。
- `basis: "computed"` = 本次从文件/子进程现算；`basis: "known-gap"` = 沿用 `docs/gates/B1-status.md` 的已记录缺口（原型不重新推导）。

## 2. Core checklist（13 项；本次 10 PASS / 3 FAIL）

| id | 结果 | 关键数字 / 来源 |
|---|---|---|
| `world.validation` | PASS | 新跑 `validate-world.mjs` exit 0：0 errors / 320 warnings；3 routes / 80 cells（full 66）；contentHash 与 manifest、`sha256(routes)[:16]` 一致 |
| `evidence.snapshotChain` | PASS | `evidence/b1-arc-reparam.json` 的 `inputs.final` 12/12 文件 sha + contentHash/generatedAt/bytes 与当前快照一致；11/11 assertions ok |
| `afterbypass.zero` | PASS | flaggedPoints 0 / flagged 0 / zones 0；5 个 lat probes `[-0.75,-0.32,0,0.32,0.75]`；rows 11700、sMax 与当前 profile 一致 |
| `afterbypass.binding` | PASS | live audit sha `3a4dc2d1…` = 两份 evidence 副本 = arc ledger 记录；generatedAt 晚于 world.generatedAt（full-profile mtime 更早） |
| `evidence.probeBinding` | PASS | `b1-evidence-check.mjs --json --require-walk-pass` exit 0，26/26 checks（含 walk.pass；twin 逐字节相同） |
| `walk.bidirectional` | PASS | F 1→8902.36，242,666 ticks；R 8902.36→0，230,805 ticks；reached、stuck=false、falls=0、console/page errors 0/0 |
| `walk.repeatability` | PASS | `repeatRun2IdenticalTicks=true`（F 242666 / R 230805）；bi 文件与 probeFileSha256/世界 hash 绑定 |
| `g2.arcLength` | PASS | sMax = 水平折线长 8902.465390980335；max|Δs−Δh| 9.03e-13（tol 1e-6）；gap 0 / non-mono 0；66 cell 连续 + boundary 映射 OK；11,156 collision 行 / 0 violation；824 个 zero-length riser 步 |
| `g2.maxSlope` | PASS | 去 zero-length 后 max slope 36.49°（@arc s 5063.99）；>50° 0 步（50° = controller design value） |
| `g2.stepAngle` | **FAIL** | max 相邻行转角 **88.86° @ arc s 6602.258**（row 7470→7471）；**77 步 >30°**（top: 84.56@5656.8, 84.42@40.7, 83.68@6560.7, 83.53@8877.8）；30° 为 reviewer 建议阈值、未签 |
| `g2.minTurnRadius` | **FAIL** | 1 m 弧长重采样 8,903 点：**min turn radius 0.77 m @ s 3971**（turn 79.61°）；重采样 >30° 77 步；阈值 ≥4 m 为 reviewer 建议、未签 |
| `stairs.qa` | **FAIL** | 现跑 `audit-stairs-qa.mjs`：distinct steps **1633→826（lost 807 / 49.4%）**；partial 5；contaminated stepIdx 行 2,894；5/7 QA checks fail；无 owner waiver |
| `stations.mapping` | PASS | `update-route-stations.mjs --check` exit 0；13/13 hard PASS；26/26 站有 s、0 missing；high 13 / medium 6 / low 7；snapshot 绑定当前 full-profile/world |

补充：`stations.sNearestCurrentMonotonic` 为 **ADVISORY**（yuhuangding 8680.3 < wuyueduzun 8693.3；不得用 sNearestCurrent 排序）。

## 3. Extended gate items（16 项；1 PASS / 1 FAIL / 13 NOT_DONE / 1 ADVISORY）

- **FAIL `stations.reachability`**：7 个 low 站 >20 m（jingshiyu 200.26 m 最大；wangrensong、chaoyangdong、tianjie、bixiaci、wuyueduzun、yuhuangding）未做 source-level 处置/waiver。
- **NOT_DONE（13）**：`g2.thresholdsSigned`、`g2.selfIntersectionEndpoints`、`afterbypass.visualTopmost`、`afterbypass.dispositionRegister`、`walk.perTickTrace`、`walk.continuousRoundTrip`、`walk.robustness`、`walk.ciWired`、`stations.wired`、`portals.coverage`、`g1.fullRouteProvenance`、`g4.visualSource`、`g7.gateWired`。详见 `--json` 的 `checks[].detail`。
- **PASS**：`g1.decisionsInManifest`（43 decisions，24 个 candidate-pending，0 accepted）。
- 这些都是 `docs/gates/B1-status.md` 里已记录、本次没有关闭的 B1 门债：owner 阈值签字、visual 同源、per-tick trace、连续往返、鲁棒性、CI 接线、站表接线、portal、provenance、gate 接入 `npm run check`。

### 相关：task-21 G2 转角归因

同时期新增的 `scripts/audit-g2-corners.mjs` + `docs/plans/B1-g2-corners.md` 用同口径给出 77 个 >30° 角的来源（67 raw / 10 candidate-seam / 0 candidate-interior）、34 簇与 T1–T4 预筛；本脚本 `g2.stepAngle` 独立复算的 88.86° @ 6602.258 / 77 步与它一致（脚本不依赖该报告，未把它当 waiver）。

## 4. 实现要点 / 限制

- **复用而非复制**：子进程调用 `validate-world.mjs`（临时 `--report`）、`b1-evidence-check.mjs --json --require-walk-pass`、`audit-stairs-qa.mjs --json <tmp> --quiet`、`update-route-stations.mjs --check`；读取 after-bypass audit、probe/bi、route-stations、arc ledgers 及当前 world/full-profile。
- **G2 现算**：`computeGeometry()` 在 S0 的 11,700 行上重算 Δs−水平长、坡度、相邻行转角（h<1e-6 的 824 个 riser 重复行不计角度/坡度）；`computeResampled()` 按 1 m 弧长重采样（s 已是弧长，直接按 s 线性插值）并用连续三点外接圆半径求 minR（0.77 m）。结果与既有 88.86° / 77 步 / 36.49° 口径一致。S1（13,043 行 / 1,633 个 zero-length）下同口径仍是 88.86° @ 6602.258 / 77 步 / maxSlope 36.49°。
- **hash 绑定**：report 带完整 snapshot hashes；`evidence.snapshotChain` 对 `evidence/b1-arc-reparam.json.inputs.final` 的 12 个文件 hash 逐一比对，`afterbypass.binding` 比对 live audit 与两份 evidence 副本/ledger，`evidence.probeBinding` 用现有 b1-evidence-check（含 served world、twin）。state 一变，旧 ledger 就会 FAIL，提示重新冻结——这是有意的。
- **阈值**：30° / 4 m 来自 B1-status 的 reviewer 建议；50° 来自 controller 设计值。**没有 owner 签名**，故 `g2.thresholdsSigned` 保持 NOT_DONE；改阈值先改 `THRESHOLDS` 常量，再补签字。
- **不是最终门**：这是 G7 prototype，`g7.gateWired` 仍 NOT_DONE，`package.json` 的 `npm run check` 不会调用它；且 `basis: known-gap` 项与 `stations.wired` / `walk.*` 的判定部分来自已审计文档/静态检查，并非全部可自动推导。正式接线/补证后应重跑本脚本。
- **复跑**：任何 rebuild / probe / decisions 改动后直接运行 `node scripts/validate-b1-gate.mjs`；若 `evidence.snapshotChain` FAIL，先更新 ledger/evidence 再读结论。
