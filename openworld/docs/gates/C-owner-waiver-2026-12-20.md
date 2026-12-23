# C 门 owner scope waiver — 2026-12-20（task-72）

**waiver id**: `C-OWNER-WAIVER-2026-12-20`  
**性质**: scope-limited owner waiver（仅覆盖 C 门 5 个 NOT_DONE 的判门口径）— **C gate waiver-aware PASS, literal blockers remain waived**  
**记录**: task-72 · agent `c-gate-automation` · owner 授权由 lead 转达

## 1. Owner 原话（授权依据）

> 允许进入 D

- 日期：2026-12-20（Asia/Shanghai）。
- 转达：lead（task-72）。
- 语义：owner 批准进入 D 阶段；本文件将其落为 **C 门 scope-limited owner waiver**：5 个当前 NOT_DONE 在 C 门判门中记 `waived`，`activeBlockers=0` → **waiver-aware PASS（exit 0）**；`literalVerdict` 仍为 `NOT_PASS`，这 5 项 literal 状态仍为 `NOT_DONE`，原数字 / 证据原样保留。**不得写成字面 C 门 PASS**。
- 放行含义：owner 原话「允许进入 D」是进入 D 阶段的直接授权；按此授权，C 门以 **waiver-aware PASS** 放行进入 D（不是字面 C 门通过，不是 C 阶段范围全部完成）。

## 2. 授权范围（精确到 5 个 exit criterion id；其它一律不 waive）

| criterion | waiver 前 | literal 事实（原样保留，不删不改） | waiver 后 |
|---|---|---|---|
| `C-EXIT-1` | NOT_DONE | 全仓无 C 阶段 20 分钟新人试玩记录（`docs/reviews/` 仅 `b1-bypass-review.md`）；无参与者、时长、原话、问题清单、意愿记录 | `waived: true`；status 仍 `NOT_DONE` |
| `C-EXIT-3a` | NOT_DONE | 门洞：4/20 source portal objects audited（4 街段门户），16 unaudited（含红门宫 3 侧门 `Portal_WestCourtGate` / `Portal_EastCourtGate` / `Portal_YuanjunHall`）；「旧模型不穿模」无专项断言 | `waived: true`；status 仍 `NOT_DONE` |
| `C-EXIT-4` | NOT_DONE | 无目标中端机 1080p / 60 fps / p95 ≤16.7 ms 测量；`b6-budget-report.status = baseline-only-target-midrange-not-measured`；只有 dev host（1440×900，headless Chromium，非目标机）数字 | `waived: true`；status 仍 `NOT_DONE` |
| `C-EXIT-5` | NOT_DONE | 无 C 构建 network trace / cold+warm 首可操作 / 50 Mbps / p99 ≤50 ms / 每 10 分钟 >33 ms 卡顿 0 / 内存测量；`b6-budget-report.gaps` 明写 first playable set / transfer / memory budgets not measured | `waived: true`；status 仍 `NOT_DONE` |
| `C-EXIT-7` | NOT_DONE | 已补 c:slice:e2e → check:e2e、validate-c-gate、C-status / C-qa-status；仍缺：人工验收 / 试玩、C QA 矩阵（限速 / WebKit / 弱算力）重跑、C 截图基线、e2e snapshot hash 绑定、音频听感验收 | `waived: true`；status 仍 `NOT_DONE` |

保留的 5 个 PASS 及其限定（不因 waiver 改变）：C-EXIT-2（自动化范围无软锁）、C-EXIT-3b / 3c（B 门 waiver-aware 口径：B2 literalPass=false、Q-09 literal 13/90、Q-05 hits 375、D-04 1.4323× 预算）、C-EXIT-3d（仅 collider-proxy 层，66,012 poses / 0 violations）、C-EXIT-6（23 条 reload 检查 PASS，localStorage 单槽）。

允许措辞：**“C gate waiver-aware PASS, literal blockers remain waived”**（C 门 waiver-aware PASS；literal blockers 仍 waived / NOT_DONE）。
不允许措辞：**“C gate literal PASS”**、**“C 门字面通过”**、**“20 分钟试玩通过”**、**“目标中端机达标”**、**“20/20 portal 通过”**、**“C 阶段范围完成”**。

## 3. Caveats（不得写 literal PASS）

1. **literal PASS is NOT claimed.** 5 个 waived criterion 的 `status` 保持 `NOT_DONE`；报告 `literalVerdict: NOT_PASS`、`literalExitCriteriaMet: false`；只新增 `waived: true` + `literalStatus: 'NOT_DONE'` 字段。原数字、证据、限定全部保留。
2. **no data deleted, no number changed, no threshold relaxed.** 4/20、16/20、375 Q-05 hits、Q-09 literal 13/90、D-04 1.4323× over budget、66,012 poses、272/272、537/537 等原数字与所有 WARN / ADVISORY 全部保留。
3. **只 waive 这 5 个 criterion id。** 任何其它 FAIL / NOT_DONE（包括 waiver manifest 缺失 / 无效 / 范围对不上）仍是 C 门 blocker → 回到 literal NOT_PASS（exit 1）；fail-safe。
4. **task-72 当次不改 B1 / B gate 逻辑。** `scripts/validate-b1-gate.mjs` / `scripts/validate-b-gate.mjs` 未动；随后 task-73（c-map-keybinds）按既有流程只 amend `appTsSha256`（app.ts a8fd→91ba…，B1 仍 29/29 PASS），`evidence/b6-b-gate-report.json` 仅刷新 snapshot（仍 waiver-aware PASS / literal NOT_PASS）。
5. **owner 授权是「允许进入 D」**，按 waiver-aware 放行进入 D 阶段；**不宣称**字面 C 门 PASS、20 分钟试玩通过、目标中端机 60 fps/p95、首包 / 首可操作 / 流式卡顿达标、20/20 portal 审计、C 阶段范围完成。
6. **carry-forward debt**：5 个 waived 项不因 waiver 消失，仍列为 D / 后续验收未尽事项；owner 可撤回 waiver，`--no-waiver` 可复现 literal 口径 exit 1。
7. **C 门 waiver 仅影响判门口径**（active block 计数与 verdict / exit code）；不改 world、几何、测试和既有证据数字。

## 4. Validator 行为（waiver-aware）

- `scripts/validate-c-gate.mjs` 读取本文 §5 的 fenced JSON manifest，并把本文 sha256 写进报告 `waiver.docSha256`、C-status（waiver-aware）与 `waiver.ownerScope` check 的 `data.docSha256`。
- 对 5 个被 waive 且当前是 NOT_DONE 的 criterion：**不改 `status`**，新增 `waived: true`、`literalStatus: 'NOT_DONE'`、`waiverId`、`waiverDisposition`；原 detail / gaps / evidence / 数字全部保留。
- 新增 blocking check `waiver.ownerScope`：校验 owner 原话逐字在文档中、日期 / waiverId / 5 个 id 的精确集合、literalStatus 与 caveats；校验 manifest `blockerIds` 与本次运行 literal blockers 完全一致；通过才算 waiver 生效（绑定文档 sha）。
- verdict 以 **active blockers**（未被 waive 的 FAIL / NOT_DONE）为准：0 active → `verdict: PASS`、`verdictBasis: 'waiver-aware'`、`exitCode: 0`；同时记录 `literalVerdict: 'NOT_PASS'`、`literalExitCriteriaMet: false`、`summary.waivedBlockers: 5`、`summary.activeBlockers: 0`。原 `summary.pass: 5 / fail: 0 / notDone: 5` 不变。
- `--no-waiver`：忽略 manifest，按 literal 口径重算（read-only 负控，不得与 `--report / --write-docs / --status` 同用）→ exit 1 NOT_PASS，`waivedBlockers: 0`、`activeBlockers: 5`。
- waiver 文档缺失 / manifest 校验失败 / 范围不匹配：不 waive 任何 criterion，`waiver.ownerScope` FAIL → verdict 回到 literal NOT_PASS（exit 1）。

## 5. 机器可读 waiver manifest（validator 读取；sha256 绑定本文件）

```json
{
  "schemaVersion": "c-owner-waiver-1",
  "waiverId": "C-OWNER-WAIVER-2026-12-20",
  "type": "scope-limited-owner-waiver",
  "approvedOn": "2026-12-20",
  "timezone": "Asia/Shanghai",
  "recordedBy": "c-gate-automation",
  "task": "task-72",
  "relayedBy": "lead",
  "ownerQuote": "允许进入 D",
  "scope": "C gate (stage C exit) verdict only: waiver-aware PASS; literal NOT_DONE blockers remain waived; owner authorizes entering D; NOT a literal PASS",
  "blockerIds": ["C-EXIT-1", "C-EXIT-3a", "C-EXIT-4", "C-EXIT-5", "C-EXIT-7"],
  "waived": [
    { "id": "C-EXIT-1", "literalStatus": "NOT_DONE", "disposition": "waived-for-C-gate", "literalFact": "no C-stage 20-minute new-player playtest record (docs/reviews only b1-bypass-review.md)" },
    { "id": "C-EXIT-3a", "literalStatus": "NOT_DONE", "disposition": "waived-for-C-gate", "literalFact": "4/20 source portals audited; 16 unaudited incl. 3 Hongmengong side gates; no dedicated old-model clipping audit" },
    { "id": "C-EXIT-4", "literalStatus": "NOT_DONE", "disposition": "waived-for-C-gate", "literalFact": "no target-midrange 1080p 60 fps / p95 <= 16.7 ms measurement; dev-host baseline candidate only" },
    { "id": "C-EXIT-5", "literalStatus": "NOT_DONE", "disposition": "waived-for-C-gate", "literalFact": "no C-build network trace / cold-warm first-operable / 50 Mbps / p99 <= 50 ms / stall / memory measurement" },
    { "id": "C-EXIT-7", "literalStatus": "NOT_DONE", "disposition": "waived-for-C-gate", "literalFact": "human acceptance, C QA matrix rerun, C screenshot baseline, e2e snapshot hash binding, audio listening acceptance still missing" }
  ],
  "caveats": [
    "literal PASS is NOT claimed: the 5 waived criteria keep status NOT_DONE; literalVerdict stays NOT_PASS; literalExitCriteriaMet stays false",
    "no data, count, evidence or threshold is deleted or relaxed (4/20 portals, 16/20 unaudited, 375 Q-05 hits, Q-09 literal 13/90, D-04 1.4323x over budget, 66012 camera poses all retained)",
    "task-72 does not touch B1/B gate logic (B1 29/29 PASS; B6 waiver-aware PASS / literal NOT_PASS); task-73 later only re-bound appTsSha256 and refreshed the B6 snapshot; all PASS caveats retained",
    "waiver covers exactly these 5 exit criterion ids; any FAIL/NOT_DONE outside this list, or an absent/invalid/out-of-scope waiver manifest, remains a C gate blocker",
    "owner quote '允许进入 D' authorizes entering stage D via this scope-limited waiver; not claimed: literal C gate PASS, 20-minute playtest, target-midrange 60 fps/p95, first packet/first operable budgets, 20/20 portal audit, full stage-C scope",
    "waived items remain carry-forward debt for D / final acceptance; owner may revoke, after which the C gate returns literal NOT_PASS (--no-waiver reproduces the literal verdict, exit 1)"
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

- `docs/gates/C-status.md` — waiver-aware C 门状态（自动汇总）。
- `docs/plans/C-qa-status.md` — QA / 证据健康（自动汇总，含 waiver 记录）。
- `scripts/validate-c-gate.mjs` — waiver-aware validator（`--no-waiver` 负控）。
- `evidence/c-gate-report.json` — waiver-aware 报告（`waiver` 块带本文 sha256）。
- `docs/gates/B.md` — 追加 C 门 waiver 记录。
