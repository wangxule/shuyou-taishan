# B 门 owner scope waiver — 2026-12-20（task-61）

**waiver id**: `B6-OWNER-WAIVER-2026-12-20`  
**性质**: scope-limited owner waiver（仅覆盖 B 门 5 个 blocker 的判门口径）— **B gate waiver-aware PASS, literal blockers remain waived**  
**记录**: task-61 · agent `b-gate-waiver` · owner 授权由 lead 转达

## 1. Owner 原话（授权依据）

> 批准范围 waiver，后续所有事项都由你根据最优方案执行，直到所有任务完成。

- 日期：2026-12-20（Asia/Shanghai）。
- 授权范围：lead 请求的 B 门 5 个 blockers — `exit.portals`、`exit.bridges`、`exit.midrange`、`scope.b3`、`scope.b4`。
- 语义：owner 批准**范围 waiver**（scope-limited waiver）。被列出的 5 项在 B 门判门中记为 `waived`，B 门 verdict 由 `NOT_PASS` 变为 **waiver-aware PASS**（`exit 0`）；这 5 项的 literal 状态仍是 `NOT_DONE`，**不得**写成字面 PASS。

## 2. 授权范围（精确到 5 个 check id；其它一律不 waive）

| check id | waiver 前 | literal 事实（原样保留，不删不改） | waiver 后 |
|---|---|---|---|
| `exit.portals` | NOT_DONE | 4/20 源 portal 有同口径审计（yitianmen-fang 2.65×2.8 @1827、kongzi-denglinchu-fang 3.1×3.1 @1844、tianjie-fang 2.5×2.8 @1861、hongmen-arch 2.95×2.6 @1898；4 个 clearanceS 窗口双向走通）；16/20 未审计/延后（W-P1 scope-limited）；**不宣称「全部 portal 通过」** | `waived: true`；status 仍 `NOT_DONE` |
| `exit.bridges` | NOT_DONE | 无桥净空数据/断言：仅有 textCandidates（`yunbuqiao-bridge` 云步桥桥面、`jingshiyu-shuyu-bridge` 经石峪漱玉桥（示意）），无 position/净宽/净高；云步桥站 s=7017.1（gap 0.15 m）只算站可达，**不是桥过检** | `waived: true`；status 仍 `NOT_DONE` |
| `exit.midrange` | NOT_DONE | evidence/ 无目标中端机测量；全部数字来自本 dev host（Intel Core Ultra X7 358H / 16 逻辑核 / 31.5 GB / headless Chromium）；`evidence/b6-budget-report.json` 是 dev-host baseline candidate，**不是** target-device 实测，**不是** 60 fps/p95 验收 | `waived: true`；status 仍 `NOT_DONE` |
| `scope.b3` | NOT_DONE | `docs/gates/B3.md` §6 自述「B3 整体：未完成（NOT CLAIMED）」：UI retry 仅 debug API；2D/室内/HLOD/switchRoute 未接；teleport 两阶段回滚缺；基准未锁参；M5 legacy 文件保留；worldFetch/JSON LRU 未实现 | `waived: true`；status 仍 `NOT_DONE` |
| `scope.b4` | NOT_DONE | `docs/gates/B4.md` §11.9 自述「B4 整体仍不宣称通过」；task-60 已交付 in-game NPC 沿 NavWorld 跨 cell 行走（`agg.b4.npcE2e` 34/34）；仍缺：动态障碍/净空过滤、Recast NavMesh（当前 3-lane 路点图 49,665 nodes）、seam query-level only、NavWorld ~9.85 MB 全量加载无增量 | `waived: true`；status 仍 `NOT_DONE` |

允许措辞：**“B gate waiver-aware PASS, literal blockers remain waived”**（B 门 waiver-aware PASS；literal blockers 仍 waived / NOT_DONE）。
不允许措辞：**“B gate literal PASS”**、**“全部 portal 通过”**、**“全部桥通过”**、**“目标中端机达标”**、**“B3 整体完成”**、**“B4 整体完成”**。

## 3. Caveats（不得写 literal PASS）

1. **literal PASS is NOT claimed.** 5 个 waived check 的 `status` 保持 `NOT_DONE`；报告 `literalVerdict: NOT_PASS`、`literalExitCriteriaMet: false`；只新增 `waived: true` + `literalStatus: 'NOT_DONE'` 字段。
2. **no data deleted, no number changed, no threshold relaxed.** 4/20、16/20、375 ground self-local hits、Q-09 literal 13/90、D-04 stairs 1.4323× over budget、546,544-tick trace 等原数字与 ADVISORY 披露全部保留；B2 仍是 waiver-aware 且 `literalPass=false`。
3. **B1 gate 未改。** `scripts/validate-b1-gate.mjs` / `evidence/b1-gate-report.json` 不动，仍 29/29 PASS。
4. **只 waive 这 5 个 check id。** 任何其它 `FAIL` / `NOT_DONE`（包括 waiver manifest 缺失/无效本身）仍是 B 门 blocker。
5. **不宣称**：20/20 portal 审计、桥净空/桥面过检、目标中端机 60 fps/p95、B3 整体完成、B4 整体完成、或字面 B 门 PASS。
6. **carry-forward debt**：这 5 项不因 waiver 消失，仍列为 C / 后续验收的未尽事项；若 owner 撤回 waiver，B 门立即回到 `NOT_PASS`（`--no-waiver` 可复现 literal 口径 exit 1）。

## 4. Validator 行为（waiver-aware）

- `scripts/validate-b-gate.mjs` 读取本文 §5 的 fenced JSON manifest，并计算本文 sha256 写入报告的 `waiver` 块（`waiver.docSha256`）。
- 对 5 个被 waive 且当前为 blocking NOT_DONE 的 check：**不改 `status`**，新增 `waived: true`、`literalStatus: 'NOT_DONE'`、`waiver: { id, ... }`；标题/detail/data/evidence/原数字全部保留。
- 新增 blocking check `waiver.ownerScope`（group `waiver`）：校验 owner 原话、日期、5 个 id 的精确集合、literal status 与 caveats；通过才算 waiver 生效。
- verdict 以 **active blockers**（未被 waive 的 FAIL/NOT_DONE）为准：0 active → `verdict: PASS`、`verdictBasis: 'waiver-aware'`、`exitCode: 0`；同时记录 `literalVerdict: NOT_PASS`、`literalPass: false`、`literalExitCriteriaMet: false`，summary 保留 literal 计数并另列 waived/active 计数。
- `--no-waiver`：忽略 manifest，按 literal 口径重算（不写 report 时 stdout only）→ exit 1 NOT_PASS（负控）。
- 当 waiver 文档缺失 / manifest 校验失败时，validator 不 waive 任何 check，并让 `waiver.ownerScope` 变 FAIL → verdict 回到 `NOT_PASS`（fail-safe）。

## 5. 机器可读 waiver manifest（validator 读取；sha256 绑定本文件）

```json
{
  "schemaVersion": "b6-owner-waiver-1",
  "waiverId": "B6-OWNER-WAIVER-2026-12-20",
  "type": "scope-limited-owner-waiver",
  "approvedOn": "2026-12-20",
  "timezone": "Asia/Shanghai",
  "recordedBy": "b-gate-waiver",
  "task": "task-61",
  "relayedBy": "lead",
  "ownerQuote": "批准范围 waiver，后续所有事项都由你根据最优方案执行，直到所有任务完成。",
  "scope": "B gate (stage B exit) verdict only: waiver-aware PASS; literal NOT_DONE blockers remain waived; NOT a literal PASS",
  "blockerIds": ["exit.portals", "exit.bridges", "exit.midrange", "scope.b3", "scope.b4"],
  "waived": [
    { "id": "exit.portals", "literalStatus": "NOT_DONE", "disposition": "waived-for-B-gate", "literalFact": "4/20 source portals audited; 16/20 unaudited (W-P1 scope-limited); all-portals PASS not claimed" },
    { "id": "exit.bridges", "literalStatus": "NOT_DONE", "disposition": "waived-for-B-gate", "literalFact": "no bridge clearance dataset/assertion; only textCandidates; yunbuqiao station reach is not a bridge pass" },
    { "id": "exit.midrange", "literalStatus": "NOT_DONE", "disposition": "waived-for-B-gate", "literalFact": "no target-midrange device measurement; dev-host baseline candidate only; not a 60 fps/p95 acceptance" },
    { "id": "scope.b3", "literalStatus": "NOT_DONE", "disposition": "waived-for-B-gate", "literalFact": "B3 overall not claimed (UI retry, 2D/indoor/HLOD, benchmark lock, etc.)" },
    { "id": "scope.b4", "literalStatus": "NOT_DONE", "disposition": "waived-for-B-gate", "literalFact": "B4 overall not claimed (dynamic obstacles, NavMesh, incremental loading, seam query-level); NPC nav walking delivered task-60" }
  ],
  "caveats": [
    "literal PASS is NOT claimed: the 5 waived checks keep status NOT_DONE; literalVerdict stays NOT_PASS; literalExitCriteriaMet stays false",
    "no data, count, evidence or threshold is deleted or relaxed (4/20 portals, 16/20 unaudited, 375 Q-05 hits, Q-09 literal 13/90, D-04 1.4323x over budget all retained)",
    "B1 gate is untouched (29/29 PASS), B2 literalPass=false retained, all ADVISORY disclosures retained",
    "waiver covers exactly the 5 listed check ids; any FAIL/NOT_DONE outside this list (or an absent/invalid waiver manifest) remains a B gate blocker",
    "not claimed: all portals pass, bridge clearance pass, target-midrange 60 fps/p95, B3 overall complete, B4 overall complete, literal B gate PASS",
    "waived items remain carry-forward debt for C / final acceptance; owner may revoke, after which the B gate returns NOT_PASS (--no-waiver reproduces the literal verdict)"
  ],
  "validator": {
    "expectedVerdict": "PASS",
    "verdictBasis": "waiver-aware",
    "literalVerdict": "NOT_PASS",
    "retainStatus": true
  }
}
```

## 6. 相关文件

- `docs/gates/B6.md` §11 — task-61 waiver addendum（waiver 后数字与复现命令）。
- `docs/gates/B.md` — 追加 owner scope waiver 记录。
- `scripts/validate-b-gate.mjs` — waiver-aware validator。
- `evidence/b6-b-gate-report.json` — waiver-aware 报告（`waiver` 块带本文 sha256）；`evidence/b6-budget-report.json`。
