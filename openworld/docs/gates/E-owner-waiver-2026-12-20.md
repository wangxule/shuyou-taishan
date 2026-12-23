# E 门 owner scope waiver — 2026-12-20（task-84）

**waiver id**: `E-OWNER-WAIVER-2026-12-20`  
**性质**: scope-limited owner waiver（仅覆盖 E 门 3 个 literal NOT_DONE 的判门口径）— **E gate waiver-aware PASS, literal blockers remain waived**  
**记录**: task-84 · agent `e-gate-closure` · owner 授权由 lead 转达

## 1. Owner 授权（原话）

> 后续所有事项都由你根据最优方案执行，直到所有任务完成

> 所有事项由你最优方案执行直到完成

- 日期：2026-12-20（Asia/Shanghai）。
- 转达：lead（task-84）。
- 授权一（长期委托，前序 B6/C/D waiver 已逐字记录）：「后续所有事项都由你根据最优方案执行，直到所有任务完成」—— 用户把后续所有事项交给 lead 按最优方案执行，直到全部任务完成。见 `docs/gates/B6-owner-waiver-2026-12-20.md`、`docs/gates/C-owner-waiver-2026-12-20.md`、`docs/gates/D-owner-waiver-2026-12-20.md`。
- 授权二（task-84 lead 转达的同一长期授权短句）：「所有事项由你最优方案执行直到完成」—— lead 在 task-84 指派中逐字转达 owner 长期授权，并指示：E NPC runtime / save migration 已接线，若 E 门仍有 NOT_DONE，按 owner 长期授权写 E-owner-waiver、waiver-aware PASS 并保留 literal NOT_PASS。
- 本文件落案：以上 owner 长期授权 → **E 门 scope-limited owner waiver**。当前 E 门 3 个 literal NOT_DONE（`E-EXIT-1`、`E-EXIT-3`、`E-EXIT-4`）在 E 门判门中记 `waived`（`waived: true`），`activeBlockers = 0` → **E gate waiver-aware PASS（exit 0）**；`literalVerdict` 仍为 `NOT_PASS`，这 3 项的 literal `status` 仍为 `NOT_DONE`，原数字 / 证据 / 缺口原样保留。**不得写成字面 E 门 PASS**。
- `E-EXIT-2`（对话/任务/商店/收集/Save migration 回归）本轮**已转 literal PASS**，不在 waiver 范围（不 waive）。
- 放行含义：按 owner「所有事项按最优方案执行直到全部完成」的授权，E 门以 waiver-aware PASS 关闭阶段 E 退出，可继续 F 阶段工作。**不是**字面 E 门通过，**不是** E 阶段范围全部完成；3 个 waived 项仍是 carry-forward debt。

## 2. 授权范围（精确到 3 个 exit criterion id；其它一律不 waive）

| criterion | waiver 前 | literal 事实（原样保留，不删不改） | waiver 后 |
|---|---|---|---|
| `E-EXIT-1` | NOT_DONE | 内容密度 0.68/100 m（67 interactions ÷ 98.70 个 100 m；d 主线 0.60）< 3，无分类账；支线 2/10；可进内景 0/5–8；日程 5/6（缺「起床」）；节庆 / 云海 / 晨钟暮鼓 / 雨后瀑布 0；24 looks 仍 design-level 名册 + 轻量 marker（非 24 套模型）。NPC 人口运行时已接 street：30 cast / 24 looks / 6 职业 / 5 named / 10:00 主街 23 visible · 27 active / 1440 采样全 ≥12；LOD + 避让 e2e 72/72。 | `waived: true`；status 仍 `NOT_DONE` |
| `E-EXIT-3` | NOT_DONE | 无 RC / content lock 文档、无 lock manifest / 冻结哈希表 / 版本日期负责人 / 解冻流程；E 内容本身未完成，无物可锁。本轮新增 `scripts/validate-e-gate.mjs` + `e:gate` / `e:gate:report` + `evidence/e-gate-report.json`，只补「无 E 验证器 / 无 E evidence」缺口。 | `waived: true`；status 仍 `NOT_DONE` |
| `E-EXIT-4` | NOT_DONE | 全仓无缺陷台账 / P0–P1 分诊 / E QA 轮次；`docs/reviews/` 只有 `b1-bypass-review.md`；无 60–90 分钟试玩、无崩溃/内存回归。D-status 的 5 类 P1 未达项 + 3 个 waived literal NOT_DONE 仍 carry-forward。 | `waived: true`；status 仍 `NOT_DONE` |

**本轮 literal PASS（不 waive，原样保留）：**

- `E-EXIT-2`（所有对话/任务/商店/收集/Save migration 回归通过）：`npm run test:unit` **769/769 pass / 0 fail**（含 saveMigration 61 + npcPopulationRuntime 10）；c-slice e2e **308/308**；d-mainline e2e **450/450**；e-npc-runtime e2e **72/72**；e-save-migration e2e **32/32**（migrat.* 30 条）；`npx tsc --noEmit` exit 0。全程在当前 `app.ts` 快照 `b96b2f34cd478e99…` 上重跑，e2e 严格晚于全部相关源码 mtime；`e-npc-runtime-e2e.json.provenance` 的 app / frame / runtime / roster / e2e sha 与当前文件逐一匹配。AUDIT-EXIT-2 的限定：『所有』= 当前存在的 C+D 内容（7 quests / 67 interactions / 91 codex / 28 stamps / 3 shops 等）+ Save migration 回归；E 新增内容不存在（属 E-EXIT-1）；e2e 是 headless Chromium + teleportAtS/模拟 tick；IndexedDB adapter 仅 Node fake-IDBFactory 单测。
- E 范围子项中 4 项系统能力 PASS（E-SYS-4 键位重映射 / E-SYS-5 完整地图 / E-SYS-6 任务日志 / E-SYS-8 不做赌博式机制）+ 本轮 NPC 运行时新增 E-NPC-3 / E-NPC-4 / E-NPC-7；E-QA-4 存档回归（含迁移）转 PASS。详见 `docs/gates/E-status.md` §5。

允许措辞：**“E gate waiver-aware PASS, literal blockers remain waived”**（E 门 waiver-aware PASS；literal blockers 仍 waived / NOT_DONE）。
不允许措辞：**“E gate literal PASS”**、**“E 门字面通过”**、**“E 阶段范围完成”**、**“内容密度达标”**、**“发布候选内容锁定”**、**“无 P0/P1 缺陷”**、**“24 套 NPC 造型完成”**。

## 3. 逐项 literal 缺口（原样保留，不因 waiver 消失）

### E-EXIT-1 · 内容密度与 NPC/事件数量达标 — NOT_DONE（waived）

- 内容密度：67 interactions / 9869.63 m = 0.68 / 100 m（d 主线 59 / 9869.63 = 0.60）< 3；无可看 / 可听 / 可做 / 可留分类账。
- 支线 2/10（`cslice.side.tea`、`cslice.side.market`）；指定题材（松石铭记 / 等一场日出等）0 条。
- 可进内景 0/5–8：`world.v2.json` 80/80 cells `kind=route`，interior 0。
- 日程 5/6：`NPC_ACTIVITIES = stall / mountain / meal / closeStall / rest`，缺「起床」；`TAISHAN_STREET_VENDOR_SCHEDULE` 仍 1 本。
- 节庆 / 云海 / 晨钟暮鼓 / 雨后瀑布 0；明信片 / 季节回访 0；成就式体验 0。
- NPC：24 looks 只到 design-level 名册 + 120 个轻量 marker mesh（cyl / sphere / billboard）→ 无 24 套模型 / 骨骼 / 贴图；E-NPC-6（对话/交易/任务条件绑定）与 E-NPC-8（读档不瞬移专项回归）未做。
- 已闭环（不改变本条 NOT_DONE）：NPC 人口运行时接 street —— 30 cast / 24 looks / 6 职业 / 5 named / 10:00 主街中心 23 visible · 27 active / 08:00 18 visible / 09:00–17:00 1440 采样全 ≥12（min 13）；LOD 3 档 + hysteresis + maxVisible + 避让 yield-player + 活动色/位移；e2e 72/72、单测 10/10；`?npcs=12` → 12 visible，`?npcs=0` → null。

### E-EXIT-3 · 发布候选内容锁定 — NOT_DONE（waived）

- 无「发布候选内容锁定」文档 / 清单 / 冻结哈希表（无 content lock / RC 文档）；无锁版 manifest / 版本号 / 日期 / 负责人 / 解冻流程。
- 本轮已补：`scripts/validate-e-gate.mjs`（waiver-aware，E 门只读聚合）、`evidence/e-gate-report.json`、`e:gate` / `e:gate:report` npm script、`docs/gates/E-status.md` 自动重审。
- E 内容本身（支线 / 内景 / 节庆 / 事件）未完成，无物可锁。

### E-EXIT-4 · 无 P0/P1 缺陷 — NOT_DONE（waived）

- 全仓无缺陷台账 / P0–P1 分诊表；`docs/reviews/` 只有 `b1-bypass-review.md`；无 E QA 轮次。
- 无 60–90 分钟试玩；无「泰山瞬间」体验问题关闭记录；无崩溃回归；无内存回归（`b6-budget-report.gaps` 明写 memory budgets not measured）。
- D-status §6 的 5 类 P1 未达项 + 3 个 waived literal NOT_DONE 仍 carry-forward；C-EXIT-1 试玩等 waived 项继续 carry-forward。

## 4. Caveats（不得写 literal PASS）

1. **literal PASS is NOT claimed.** 3 个 waived criterion 的 `status` 保持 `NOT_DONE`；报告 `literalVerdict: NOT_PASS`、`literalExitCriteriaMet: false`；只新增 `waived: true` + `literalStatus: 'NOT_DONE'` 字段。原数字、证据、缺口全部保留。
2. **no data deleted, no number changed, no threshold relaxed.** 0.68/100 m、2/10 支线、0 内景、5/6 活动、24 looks / marker-only、0 节庆、无 RC、无缺陷台账等原数字与全部缺口保留。
3. **只 waive 这 3 个 criterion id。** 任何其它 FAIL / NOT_DONE（包括 waiver manifest 缺失 / 无效 / 范围对不上）仍是 E 门 blocker → 回到 literal NOT_PASS（exit 1）；fail-safe。`E-EXIT-2` 是 literal PASS，不在 waiver 里。
4. **task-84 不改 B1 / B / C / D gate 值。** 本轮只新增 E waiver + `scripts/validate-e-gate.mjs` + `package.json`（e:gate / e:gate:report）+ `docs/gates/E-status.md` + `evidence/e-gate-report.json` + E e2e 重跑证据。B/C/D waiver 不被 E 门继承（E 门只应用本文 E-OWNER-WAIVER-2026-12-20）。
5. **owner 授权是「后续所有事项都由你根据最优方案执行，直到所有任务完成」**（lead 转达短句「所有事项由你最优方案执行直到完成」）：按 waiver-aware 关闭 E 门 → 可继续 F 阶段；**不宣称**字面 E 门 PASS、内容密度达标、支线/内景/节庆完成、发布候选内容锁定、无 P0/P1 缺陷、E 阶段范围完成。
6. **carry-forward debt**：3 个 waived 项不因 waiver 消失，仍列为 F / 最终验收未尽事项；owner 可撤回 waiver；`--no-waiver` 可复现 literal 口径 exit 1。
7. **E 门 waiver 仅影响判门口径**（active block 计数与 verdict / exit code）；不改 world、几何、测试和既有证据数字。

## 5. Validator 行为（waiver-aware）

- `scripts/validate-e-gate.mjs` 读取本文 §6 的 fenced JSON manifest，并把本文 sha256 写进报告 `waiver.docSha256`、`waiver.ownerScope` check 的 `data.docSha256` 与 `snapshot.waiver.docSha256`；E-status 显示该 sha。
- 对被 waive 且当前是 NOT_DONE 的 criterion：**不改 `status`**，新增 `waived: true`、`literalStatus: 'NOT_DONE'`、`waiverId`、`waiverDisposition`；原 detail / gaps / evidence / 数字全部保留。
- 新增 blocking check `waiver.ownerScope`：校验 owner 两段原话逐字在文档中、日期 / waiverId / 3 个 id 的精确集合、literalStatus 与 caveats；校验 manifest `blockerIds` 与本次运行 literal blockers 完全一致；通过才算 waiver 生效（绑定文档 sha）。
- verdict 以 **active blockers**（未被 waive 的 FAIL / NOT_DONE）为准：0 active → `verdict: PASS`、`verdictBasis: 'waiver-aware'`、`exitCode: 0`；同时记录 `literalVerdict: 'NOT_PASS'`、`literalExitCriteriaMet: false`、`summary.waivedBlockers: 3`、`summary.activeBlockers: 0`。原 `summary.pass: 1 / fail: 0 / notDone: 3` 不变。
- `--no-waiver`：忽略 manifest，按 literal 口径重算（read-only 负控，不得与 `--report / --write-docs / --status` 同用）→ exit 1 NOT_PASS，`waivedBlockers: 0`、`activeBlockers: 3`。
- waiver 文档缺失 / manifest 校验失败 / 范围不匹配：不 waive 任何 criterion，`waiver.ownerScope` FAIL → verdict 回到 literal NOT_PASS（exit 1）。
- 接线：`npm run e:gate`（waiver-aware 只读，exit 0；不跑浏览器/构建/测试，只读 evidence）、`npm run e:gate:report`（写 `evidence/e-gate-report.json` 并重生成 `docs/gates/E-status.md`）。`check:e2e` **不**调用本 validator（不重写 canonical evidence）。

## 6. 机器可读 waiver manifest（validator 读取；sha256 绑定本文件）

```json
{
  "schemaVersion": "e-owner-waiver-1",
  "waiverId": "E-OWNER-WAIVER-2026-12-20",
  "type": "scope-limited-owner-waiver",
  "approvedOn": "2026-12-20",
  "timezone": "Asia/Shanghai",
  "recordedBy": "e-gate-closure",
  "task": "task-84",
  "relayedBy": "lead",
  "ownerQuote": "后续所有事项都由你根据最优方案执行，直到所有任务完成",
  "leadRelayQuote": "所有事项由你最优方案执行直到完成",
  "scope": "E gate (stage E exit) verdict only: waiver-aware PASS; 3 literal NOT_DONE blockers (E-EXIT-1, E-EXIT-3, E-EXIT-4) remain waived; E-EXIT-2 is a literal PASS and is not waived; NOT a literal PASS",
  "blockerIds": ["E-EXIT-1", "E-EXIT-3", "E-EXIT-4"],
  "waived": [
    { "id": "E-EXIT-1", "literalStatus": "NOT_DONE", "disposition": "waived-for-E-gate", "literalFact": "density 0.68/100m < 3 with no ledger; side quests 2/10; interior 0/5-8; activities 5/6 (no 起床); festivals/cloud sea/bell-drum/waterfall 0; 24 looks are design-level roster + lightweight markers, not 24 models; E-NPC-6/8 unbound; NPC runtime wired (30 cast, 23 visible at 10:00, e2e 72/72)" },
    { "id": "E-EXIT-3", "literalStatus": "NOT_DONE", "disposition": "waived-for-E-gate", "literalFact": "no release-candidate content lock doc, lock manifest, frozen hash table, version/date/owner or unfreeze process; E content itself incomplete; validator/e:gate evidence added this round but content has nothing to lock" },
    { "id": "E-EXIT-4", "literalStatus": "NOT_DONE", "disposition": "waived-for-E-gate", "literalFact": "no defect ledger or P0-P1 triage, no E QA round, no 60-90 minute playtest, no crash or memory regression; D-status 5 P1 classes and 3 waived literal NOT_DONE carry forward" }
  ],
  "caveats": [
    "literal PASS is NOT claimed: the 3 waived criteria keep status NOT_DONE; literalVerdict stays NOT_PASS; literalExitCriteriaMet stays false",
    "no data, count, evidence or threshold is deleted or relaxed (0.68/100m, 2/10 side quests, 0 interior, 5/6 activities, 24 looks design-level only, 0 festivals, no RC lock, no defect ledger all retained)",
    "task-84 does not change B1/B/C/D gate values (B1 29/29 PASS; B6/C/D waiver-aware PASS); B/C/D waivers are not inherited by the E gate",
    "waiver covers exactly these 3 exit criterion ids; E-EXIT-2 is a literal PASS and is not waived; any FAIL/NOT_DONE outside this list, or an absent/invalid/out-of-scope waiver manifest, remains an E gate blocker",
    "owner quote authorizes all remaining work by best plan until complete; not claimed: literal E gate PASS, content density met, 10 side quests, 5-8 interiors, release candidate lock, no P0/P1 defects, full stage-E scope",
    "waived items remain carry-forward debt for F / final acceptance; owner may revoke, after which the E gate returns literal NOT_PASS (--no-waiver reproduces the literal verdict, exit 1)"
  ],
  "validator": {
    "expectedVerdict": "PASS",
    "verdictBasis": "waiver-aware",
    "literalVerdict": "NOT_PASS",
    "retainLiteralStatus": true,
    "waivedBlockers": 3,
    "activeBlockers": 0
  }
}
```

---

_recorded: task-84 · e-gate-closure · 2026-12-20 · owner 授权由 lead 转达 · 未执行 git_