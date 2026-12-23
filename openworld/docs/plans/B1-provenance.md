# B1 G1 fullRouteProvenance：candidate decision window → full route / 66 cells 溯源（task-34 · 2026-12-19）

**结论：`g1.fullRouteProvenance` 由 NOT_DONE → PASS（basis=computed）。B1 gate：27 PASS / 0 FAIL / 2 NOT_DONE → 28 PASS / 0 FAIL / 1 NOT_DONE / 0 ADVISORY（29 checks；blocking 28，blockers 1，exit 1）；剩余唯一 blocker = `portals.coverage`（未改动，非本 task 范围）。B1 仍未通过；本 task 只做 provenance，不改 geometry / 不改 decisions / 不写 owner acceptance / 不用 git。**

## 1. 做了什么（语义）

- `world.decisions` 共 97 条：68 条 `candidate-pending-field-validation`，其余为 superseded/rejected。**只有 active candidate 进入 provenance**（status === `candidate-pending-field-validation`）。
- full route 实际应用的 active candidate = 5 个窗口组 + hairpin 的 full 扩展，共 **67** 条：
  - `fullBypasses` 7、`fullCurves` 49、`fullStairSmooths` 2、`fullStairBypasses` 3、`fullDetours` 5 = 66；
  - `repairs.hairpin-chord-candidate` 的 full-route 窗口 = `[fromS 1874.6, fullExtensionToS 1914]`（build-world 的 `fullChordEndS` 用的就是它）= 1 条；合计 **67**。
  - `repairs.stairs-riser-omit` **不计入**：appliesTo=stairs 的台阶 collision 高度场过滤器，没有 fromS/toS 窗口，也未应用到 full guide（`fullRoute.decisionProvenance.excludedActiveCandidates` 里显式记了原因）。
  - superseded / rejected 的窗口一律不算（不是 applied candidate）。
- **域换算**：decisions 的 `fromS/toS` 是 source-s（raw profile 0..10412.2）；full-profile 的 `arrays.s` 是 arc length（0..9869.6327）。build-world 用**同一个 `arcAtSourceS`**（guide / cell 边界用的表）把窗口端点映射为 `arcFromS = arcAtSourceS(fromS)`、`arcToS = arcAtSourceS(toS)`，再和 cell 的 arc 区间 `[s0,s1]` 判交叠（`arcFromS <= s1 && arcToS >= s0`）。
- **cell → decisionIds**：与 cell arc 区间相交的 active candidate 窗口 id（按 arcFromS 排序，再按 id）。所有交叠都是正长度（min overlap 1.628 m，无 boundary-only 触碰），所以不存在「只擦边也算」的歧义。
- **无候选 window 的 cell**：`decisionIds = ["corridor-baseline-no-candidate-change"]` 基线标记 + `decisionProvenance.kind="baseline"`。含义：该 cell 的 arc 区间没有任何 active candidate window 相交，几何就是未经 candidate 改动的 corridor baseline（raw profile 行；仅 s 按 G2 重参数化为 arc length）。
- 归属语义是「window 相交」不是「整 cell 每行都被改写」：window 内被对应 decision 改写的只是该 source-s 窗口内的行；窗口外/无窗口的 x/y/z 仍是 raw profile 行。
- **源绑定**：`world.sources` 新增 `b1-decision-ledger`（`world-src/decisions/data-repairs.json`，sha256 `662c874a7d84a8ba…`，bytes 76710，license MIT-project-original，confidence designed）；`fullRoute.sourceIds` 加入 `b1-decision-ledger` → `['corridor-profile','corridor-manifest','b1-decision-ledger','v4-textures-manifest','b1-full-visual-manifest']`。

## 2. 数据模型（world.v2，schema `b1-decision-provenance-1` / `b1-full-route-decision-provenance-1`）

```jsonc
// full route
fullRoute.decisionIds: [ ...67 active candidate ids (candidate-pending-field-validation only) ],
fullRoute.decisionProvenance: {
  schemaVersion: 'b1-full-route-decision-provenance-1',
  method: 'active candidate windows source-s -> arc-s via arcAtSourceS; cell ids = intersecting windows; baseline marker otherwise',
  sAxis: 'arc-s = full-profile arrays.s = cumulative horizontal (x,z) distance (0..9869.632718558894)',
  sourceSMax: 10412.2, source: 'world-src/decisions/data-repairs.json',
  baselineMarker: 'corridor-baseline-no-candidate-change',
  candidateWindowCount: 67, candidateCellCount: 44, baselineCellCount: 22,
  baselineCellIds: [ 'full-001', ... 22 ids ],
  windows: [ { id, group, fromS, toS, arcFromS, arcToS }, ... 67 ],
  excludedActiveCandidates: [ { id: 'stairs-riser-omit', reason: '... stairs-only collision filter ...' } ],
  note: '...'
}

// each of 66 cells
cell.decisionIds: [ 'b1-...', ... ] | [ 'corridor-baseline-no-candidate-change' ],
cell.decisionProvenance: {
  schemaVersion: 'b1-decision-provenance-1',
  kind: 'candidate-window' | 'baseline', baseline: false | true,
  baselineMarker: null | 'corridor-baseline-no-candidate-change',
  windows: [ { id, group, fromS, toS, arcS: [arcFromS, arcToS], overlapM } ],  // baseline: []
  note: '...'
}
```

`cell.contentHash` / `cell.layers` 未动（`contentHash = sha(JSON.stringify(layers))` 不变）；`fullRoute.decisions` 未动；`world.decisions` 未动；decisions 文件 sha 仍为 `662c874a7d84a8ba…`。

## 3. 覆盖统计（66 cells）

| 项 | 值 |
|---|---|
| `fullRoute.decisionIds` / `decisionProvenance.windows` | 67 / 67（67 个 active candidate id 全被至少一个 cell 引用；无重复/无遗漏） |
| cells.decisionIds 非空 | 66/66 |
| candidate-window cells（≥1 个候选窗口相交） | 44/66 |
| baseline cells（仅 `corridor-baseline-no-candidate-change`） | 22/66 |
| 窗口→cell 归属条数 | 90（每 cell 0..8 个；分布 0:22, 1:25, 2:5, 3:7, 4:5, 6:1, 8:1） |
| 最大 cell | full-062（8 个：b1-9858-zone16-bypass, b1-g2-radius-01, b1-g2-fillet-t1-f08-c32-9861, b1-9863-zone16-bypass, b1-g2-radius-03, b1-g2-fillet-t1-f09-c32-9895, b1-9909-hermite, b1-station-detour-wuyueduzun-yuhuangding-9931-10240） |
| 交叠长度 min / max | 1.628 m / 199.517 m（<5 m 的 13 条；无 ≤0 交叠） |

baseline 22 cells：`full-001, full-002, full-003, full-004, full-005, full-006, full-010, full-011, full-012, full-013, full-014, full-015, full-021, full-024, full-025, full-026, full-039, full-041, full-044, full-045, full-046, full-047`。

（注意：与「未换算域、拿 source-s 直接比 arc-s」的错误做法相比，正确映射后是 44/66 candidate cells 而不是 35/66；例如 detour 3386–4190 的正确 arc 区间是 3351.48–4046.36。）

## 4. gate 判定（`scripts/validate-b1-gate.mjs` → `g1.fullRouteProvenance`）

`g1.fullRouteProvenance` 不再是「非空就算过」：从 `data-repairs.json` **独立重算** active full-route id 集合（5 组 + hairpin），再校验：
1. `fullRoute.decisionIds` 无重复、恰等于 active 集合（67/67）；
2. `decisionProvenance.windows` 恰覆盖 active 集合、每个窗口 arc 合法（`arcToS > arcFromS`，source fromS/toS 有限）；
3. 每个 cell：`decisionIds` 恰等于「arc 窗口相交该 cell.s」的 id 集合；baseline cell 必须只有一个基线 marker 且 `kind='baseline'`；candidate cell 的 `decisionProvenance.windows` id 集合与 `decisionIds` 一致；
4. 汇总计数 `candidateWindowCount=67 / candidateCellCount=44 / baselineCellCount=22` 与逐 cell 重算一致、分割覆盖 66 cells；
5. `world.sources` 的 `b1-decision-ledger` 的 sha256/bytes 与 data-repairs 一致且 `fullRoute.sourceIds` 含该 id；
6. 缺失（无 decisionIds/无 decisionProvenance）→ NOT_DONE；存在但语义不一致 → FAIL。

结果：**PASS**（reported data 记了 candidateWindowCount / candidateCellCount / baselineCellCount / baselineMarker / baselineCellIds / provenanceProblems=[] / decisionLedgerSourceBound=true / provenanceSchema）。

## 5. S7 重冻（world contentHash 改变 → 全链路重跑）

world contentHash `bb500b2a8ce54973` → **`bc7b79a810fce2b7`**（sha `fa52b793…` → `4a950e86…`，296,793 → 386,389 B，generatedAt `2026-12-19T12:15:17.121Z`）。geometry 未变：full-profile 仍 **`f3e1fc83…`**（1,921,500 B，13,042 行，sMax 9869.632718558894）。

| 对象 | S7 sha256（前 16 已足够定位，此表用全值前 16） |
|---|---|
| world.v2.json | `4a950e86d247a7c8…`；contentHash `bc7b79a810fce2b7`；386,389 B |
| full-profile.json | `f3e1fc83b92845da…`（未变） |
| full-visual-manifest.json | `03babb16b7ad3fae…`（manifest.generatedAt=world.generatedAt，故重建后 sha 变；GLB 内容未变） |
| visual-source-audit.json = evidence 副本 | `38be1c2be4c63cf0…`（V1–V10 10/10 PASS） |
| b1-visual-source-shots.json | `f92c54a8d14a43e6…`（20 shots，0 console/page/request errors） |
| after-bypass-audit.json（= final/-arc 副本） | `87f1bfc5b2975dff…`；0 flagged / 0 zones；generatedAt `12:15:29.124Z` |
| test-results/world-v2-validation.json | `dd51d3b91e78d328…`；0 errors / 320 warnings；3 routes / 80 cells |
| route-stations.json | `9f73a3e4a140f28e…`；14/14 hard PASS，26 站，high16/medium10/low0 |
| g2-topology-audit.json | `5653a374350fceb3…`；10/10 checks PASS，golden 20/20 |
| overpass-disposition.json | `f3090c03ba979ed3…`；19/19 zones，bound to 新 after-bypass |
| b-full-route-probe.json（+ test-results twin） | `d979f90c27346113…`；F 266,618 / R 256,160 ticks |
| b-full-route-probe-repeat.json | `36e46b69e2d81f9f…`；gate-level 一致（groundedTicks ±25 抖动照旧） |
| b-full-route-probe-bi.json | `a75ab5e175f811eb…`；repeatRun2IdenticalTicks=true，hashes bound |
| b-full-route-walk-extras.json（twin 同） | `08ea8e5d5fe73e11…`；43/43 PASS；continuous round trip 522,774 ticks（turnTick 266,619；teleports 0）；7 变体全过 |
| b-full-route-walk-trace.json.gz | `c7e176420f21f28c…`；7,080,917 B |
| b1-arc-reparam-boundaries.json | `9f1b05622c71b223…`（未变；cell.s 未变） |
| **ledger** evidence/b1-arc-reparam.json（S7） | `9a1a608f8e76bf79…`；21/21 assertions；18/18 snapshotChain hashes |
| 上一版 ledger 存档 | evidence/b1-arc-reparam.s6-archive.json = `5089cf73a1cf63ef…` |
| **gate report** evidence/b1-provenance-gate-report.json = evidence/b1-gate-report.json = test-results/b1-gate-report.json | `6114067e3850831e…`；28 PASS / 0 FAIL / 1 NOT_DONE；blockers `portals.coverage`；generatedAt `2026-12-19T12:24:54.966Z` |
| 上一版 gate 存档 | evidence/b1-gate-report.s6-archive.json = `13d735beb6a8a5d9…`；evidence/b1-visual-source-gate-report.json 仍是 S6 报告 |
| 代码 | build-world.mjs `7ab5386a8902835f…`；validate-b1-gate.mjs `2625b3cf4a66f690…` |

重跑顺序（每一环都对新快照）：`build-world` → `audit-after-bypass`（+ 两份 evidence 副本）→ `validate-world --report` → `update-route-stations` → `audit-stairs-qa --json` → `audit-g2-topology --json --out` → `audit-g2-corners --check` → `probe-full-visual`（先于 visual audit 的 V10）→ `audit-visual-source` → `probe-full-route`（run1）→ repeat → bi → `probe-full-route-walk` → disposition rebuild → ledger refreeze → gate report（3 份同 sha）→ `b1-evidence-check --require-walk-pass`（26/26 PASS）。

## 6. 变更文件 / 未动 / 残余

- 代码：`scripts/build-world.mjs`（+ provenance 计算/字段/source 条目）、`scripts/validate-b1-gate.mjs`（g1 语义化判定 + USAGE/notes 文案）。
- 数据：`public/data/world.v2.json`；`world-src/route-stations.json`（contentHash 重绑）；`world-src/route-audit/{after-bypass-audit,g2-topology-audit,overpass-disposition,visual-source-audit}.json`；`public/data/generated/full-visual-manifest.json`（generatedAt 重绑；66 个 GLB 字节未改）。
- 证据：上表列到的 `evidence/*` + `test-results/*`；新档案 `evidence/b1-arc-reparam.s6-archive.json`、`evidence/b1-gate-report.s6-archive.json`、`evidence/b1-provenance-gate-report.json`。
- 未动：`full-profile.json`、`world-src/decisions/data-repairs.json`、66 个 visual GLB、collision JSON、`scripts/full-visual-source.mjs` 等（geometry 完全未改）。
- 历史文档 `docs/gates/B1-s6-snapshot.md`、`docs/plans/B1-visual-source-plan.md`、`docs/plans/B1-walk-extras.md` 里仍是 S6 的旧 contentHash/sha 文字（作为历史快照保留，未改）；当前口径以 `docs/gates/B1-s7-snapshot.md` 为准。
- **残余（不宣称）**：gate 仍 FAIL（exit 1）——唯一 blocker `portals.coverage` NOT_DONE；B1 未通过；provenance 是 candidate-level（67 条全部 candidate-pending-field-validation，0 accepted），不是 design acceptance；未新签任何 waiver。

## 7. 复验命令

```
node scripts/validate-b1-gate.mjs --report evidence/b1-provenance-gate-report.json   # exit 1: 28 PASS / 0 FAIL / 1 NOT_DONE
node scripts/validate-b1-gate.mjs --json | node -e "...g1.fullRouteProvenance.status..."
node -e "const w=require('./public/data/world.v2.json'),f=w.routes.find(r=>r.id==='full'); console.log(f.decisionIds.length, f.cells.filter(c=>c.decisionIds.length).length, f.decisionProvenance.candidateCellCount, f.decisionProvenance.baselineCellCount)"
```

