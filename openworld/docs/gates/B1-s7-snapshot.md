# B1 S7 snapshot — G1 fullRouteProvenance（task-34 b1-provenance-fixer，2026-12-19）

**结论：B1 gate 仍未通过（verdict FAIL，exit 1）：28 PASS / 0 FAIL / 1 NOT_DONE / 0 ADVISORY（29 checks；blocking 28，blockers 1 → `portals.coverage`）。** 本轮 `g1.fullRouteProvenance` 由 NOT_DONE → PASS（basis=computed）；唯一剩余 blocker 是未改动的 `portals.coverage`。**candidate-level 证据，不是 design acceptance。**

## 快照

| 对象 | sha256 / 值 | 其它 |
|---|---|---|
| `public/data/generated/full-profile.json` | `f3e1fc83b92845da…` | **未变**；1,921,500 B；13,042 行；sMax 9869.632718558894 |
| `public/data/world.v2.json` | `4a950e86d247a7c8…` | contentHash **bc7b79a810fce2b7**；386,389 B；generatedAt 2026-12-19T12:15:17.121Z |
| `world-src/decisions/data-repairs.json` | `662c874a7d84a8ba…` | 76,710 B；**未改**（97 decisions：68 candidate-pending；0 accepted） |
| `public/data/generated/full-visual-manifest.json` | `03babb16b7ad3fae…` | 49,722 B；66 chunks；170,391 v / 312,984 t（generatedAt 随 world 重绑；GLB 字节未变） |
| visual audit（live = evidence 副本） | `38be1c2be4c63cf0…` | V1–V10 10/10 PASS；band topmost 0 flagged；全 13 列披露 6 high / 1 zone cross-leg |
| visual shots `evidence/b1-visual-source-shots.json` | `f92c54a8d14a43e6…` | 20 shots；0 console/page/request errors |
| after-bypass audit（live = final = arc 副本） | `87f1bfc5b2975dff…` | 0 flagged / 0 zones；generatedAt 12:15:29.124Z |
| validation `test-results/world-v2-validation.json` | `dd51d3b91e78d328…` | 0 errors / 320 warnings；3 routes / 80 cells |
| route-stations | `9f73a3e4a140f28e…` | 14/14 hard PASS；26 stations；high16 / medium10 / low0 |
| g2 topology audit | `5653a374350fceb3…` | 10/10 topology checks PASS；golden 20/20；selftest 7/7 |
| disposition register | `f3090c03ba979ed3…` | 19/19 zones；after-bypass 0/0 bound |
| probe run1（= test-results twin） | `d979f90c27346113…` | F 266,618 / R 256,160 ticks；reachedStopAt, stuck=false, fallRespawns=0；errors 0/0 |
| probe repeat | `36e46b69e2d81f9f…` | gate-level 一致（groundedTicks ±25 异步抖动，同 S6） |
| probe bi | `a75ab5e175f811eb…` | repeatRun2IdenticalTicks=true；hashes bound |
| walk extras（= twin） | `08ea8e5d5fe73e11…` | 43/43 PASS；continuous round trip 522,774 ticks（turnTick 266,619，teleports 0）；7 变体全过 |
| walk trace gz | `c7e176420f21f28c…` | 7,080,917 B |
| boundaries | `9f1b05622c71b223…` | 未变（cell.s 未变） |
| **ledger** `evidence/b1-arc-reparam.json` | `9a1a608f8e76bf79…` | S7；21/21 assertions；18/18 snapshotChain map hashes；S6 存档 `evidence/b1-arc-reparam.s6-archive.json`（`5089cf73…`） |
| **gate report** `evidence/b1-provenance-gate-report.json` = `evidence/b1-gate-report.json` = `test-results/b1-gate-report.json` | `6114067e3850831e…` | 28 PASS / 0 FAIL / 1 NOT_DONE / 0 ADVISORY；54,609 B；generatedAt 12:24:54.966Z；S6 存档 `evidence/b1-gate-report.s6-archive.json`（`13d735be…`） |
| 代码 | build-world `7ab5386a8902835f…`；validate-b1-gate `2625b3cf4a66f690…` | 仅改 provenance 相关（见下） |

## G1 fullRouteProvenance（task-34）

- **`fullRoute.decisionIds` = 67** 条 active candidate id（`candidate-pending-field-validation` only，0 accepted）：`fullBypasses` 7 + `fullCurves` 49 + `fullStairSmooths` 2 + `fullStairBypasses` 3 + `fullDetours` 5 + `hairpin-chord-candidate` fullExtension（[1874.6, 1914]，build 的 fullChordEndS）= 67。`stairs-riser-omit`（stairs-only filter，无 fromS/toS）显式排除并记录在 `excludedActiveCandidates`。
- **66/66 cells.decisionIds 非空**：**44** 个 cell 带 candidate window ids（窗口与 cell arc 区间相交）；**22** 个 cell 仅带基线 marker **`corridor-baseline-no-candidate-change`**（无 active candidate window 相交 → 未改动的 corridor baseline 几何）。窗口→cell 归属 90 条（每 cell 0..8；最多 full-062=8），交叠长度 1.628–199.517 m（无 ≤0 擦边）。
- **域**：decisions 的 fromS/toS 是 source-s；build-world 用与 guide/cell 边界相同的 `arcAtSourceS` 映射成 arc-s 后再与 cell.s 相交。`cell.decisionProvenance` 记 kind/windows/fromS/toS/arcS/overlapM；`fullRoute.decisionProvenance` 记 67 窗口 + baselineCellIds + counts + note。
- **源绑定**：`world.sources` 新增 `b1-decision-ledger`（= `world-src/decisions/data-repairs.json`，sha `662c874a…`，76,710 B）；`fullRoute.sourceIds` 加 `b1-decision-ledger`。
- **gate 语义化**：`g1.fullRouteProvenance` 现在从 data-repairs 独立重算 active id 集合，校验 route ids 恰等集合、windows 恰覆盖集合、每 cell 的 ids 恰等『与 cell.s 相交的窗口』（baseline cell 只能带 marker）、汇总计数一致、source 条目 sha/bytes 绑定。缺失→NOT_DONE；语义不一致→FAIL。
- **geometry 未变**：full-profile sha 仍 f3e1fc83…；未改 decisions / GLB / collision JSON / 风险阈值。world contentHash 仅因 route/cell 新增 provenance 字段与 sourceIds/ledger source 改变（bb500b2a → bc7b79a8）。

## 重跑 / 重冻（world contentHash 改变 → 全局）

`build-world` → `audit-after-bypass`（+ final/arc evidence 副本）→ `validate-world` → `update-route-stations` → `audit-stairs-qa` → `audit-g2-topology` → `audit-g2-corners --check` → `probe-full-visual`（先于 audit 的 V10）→ `audit-visual-source` → `probe-full-route` run1 → repeat → bi → `probe-full-route-walk` → disposition rebuild → ledger refreeze（21 assertions）→ gate report ×3 → `b1-evidence-check --require-walk-pass`（26/26 PASS）。

## 残余（不宣称）

- gate 仍 **FAIL**（exit 1）：唯一 blocker `portals.coverage` NOT_DONE（4 个 street portal only；未改）。
- 本快照为 candidate-level provenance（67 条全部 candidate-pending-field-validation，无 accepted）；不是 design acceptance。
- 旧文档 `B1-s6-snapshot.md` / `B1-visual-source-plan.md` / `B1-walk-extras.md` 的旧 contentHash 文字作为历史快照保留；当前口径以本文件 / `docs/plans/B1-provenance.md` 为准。

详情：`docs/plans/B1-provenance.md`。
