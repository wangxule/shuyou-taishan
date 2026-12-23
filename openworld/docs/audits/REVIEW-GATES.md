# REVIEW-GATES — 门证 / 测试诚信独立审阅（task-138）

> **审阅**：`review-gates`（team task-138） · 2026-12-21 07:45–08:10 +08（2026-12-20 23:45–00:10Z）
> **范围**：`docs/gates/*.md`、`scripts/validate-*-gate.mjs`、`evidence/*gate-report*.json`、`tests/`（e2e + unit）、`package.json`、相关 `docs/plans/*`。
> **方法**：静态读 + 只读复跑（stdout / `%TEMP%` 输出；未改 gate / code / evidence；本文件是唯一写入）。未重跑浏览器 e2e（会写 evidence），未跑 `--no-waiver` 负控，未重跑 B2 QA。
> **时点**：磁盘 gate 报告 = **2026-12-20T17:39:08–09Z**（= 2026-12-21 01:39 +08）· app.ts `f7c9d6a12630e55a`（248,241 B）· world.v2 `7e4c5242ed684f3a` / `c214814abe65aaa7` · world.v3 `56ee29871ff232d6`。
> ⚠️ 审阅期间 `pano-avatar` 于 23:45:51Z 改 `src/game/avatarVisual.ts`、23:45:56Z 改 `tests/avatar-app-e2e.mjs`（23:46Z 写 `evidence/p1-avatar/*`）→ **§1 的「复跑」是这之后的状态**，即 17:39Z gate 快照的 stale 断点。若之后有人重跑 gate，以新报告为准。

## 0. 一页结论

**17:39Z 的 gate 快照自洽、口径诚实（literal NOT_PASS 保留得很好，未发现伪造 PASS）；但它已过期——现在只读复跑，F 门 = NOT_PASS / exit 1，C 门带着 1 个 health FAIL 仍报 PASS。当前不能把磁盘上的 `*-status.md` 当作 "current green" 引用。**

1. **快照自洽**：6 份报告的 snapshot（path+sha256）对当前文件 0 mismatch（C 17 / D 22 / E 31 / F 57 / B6 12 / B1 13 条）；核心数字与 evidence 一致：c-slice 309/309、d-mainline 450/450、e-npc 72/72、e-save 32/32、f-save-ui 89/89、pwa 42/42、B1 29/29、camera 64,836 poses / 0 violations、roundtrip 533,900 ticks。`--no-waiver` 负控存在；B6/C/D/E/F 的 `literalVerdict` 均为 `NOT_PASS`，waived 项 `status` 仍为 `NOT_DONE`。
2. **现在是否绿：不是**（见 §1、G-01/G-02）。最新源码改动后只读复跑：
   - **F = NOT_PASS / exit 1，36/37**；唯一 FAIL 是 `ev.freshness`：`newest input tests/avatar-app-e2e.mjs @ 2026-12-20T23:45:56.873Z`，8 份 F 证据 stale。
   - **C = PASS (waiver-aware) / exit 0**，但 evidenceHealth 由 13 PASS / 7 WARN / 0 FAIL → **10 PASS / 9 WARN / 1 FAIL**：`ev.unit.log` FAIL（log mtime 早于最新 src），`ev.cslice.freshness` WARN（最新输入 `src/game/avatarVisual.ts` @ 23:45:51Z），`ev.typecheck.log` WARN。
   - **D / E / B6 复跑仍 PASS**（D 15/15、E 18/18、B6 24P/5 waived/4 adv）：它们的 freshness 输入集合不含 `avatarVisual.ts`。
   - 磁盘报告与 `docs/gates/*-status.md` 未重生成（仍是 17:39Z）。
3. **waiver 面**：C/D/E/F 28 条退出条款 = **13 PASS / 15 NOT_DONE（全 waived）**；B6 33 = 24 PASS / 5 waived / 4 ADVISORY；B2 QA `literalPass=false`。真正 literal PASS 的只有 B1 29/29（candidate 级）与 panorama P0 contract 33/33（独立、非阶段门）。文档大多明写了「literal NOT_PASS / 不是字面 PASS」。
4. **waiver 授权强度不一**（G-03）：只有 B6 的 ownerQuote 明确含「批准范围 waiver」。C = 「允许进入 D」；D/E/F = 同一句泛化授权「后续所有事项都由你根据最优方案执行，直到所有任务完成」，`relayedBy: lead`。validator 的 "owner quote verified verbatim" 只是在同一份自写 waiver 文档里查子串，不是独立授权证明。
5. **仍在报告 / 状态页里的 stale count**（G-04…G-07）：D 报告/状态仍写 `546,544 行`、`278,753 tick`（当前 B6 = 533,900 / 272,054）；B6 `exit.seams` 写 `89/90 literal`（当前 Q-09 = 89/89 literalPass）；`exit.emptyCell` 写 `66/66 cells`（data: 65）；B6 warnings / `adv.b2.literal` 写 `375 hits / 13/90`（当前 272 / 89-89）；C waiver caveats 仍留 `375 / 13/90 / 66012 poses`（当前 272 / 89-89 / 64,836）；README 仍写 `308/308`、`554/554`；`docs/gates/B6.md` 标 "CURRENT" 的快照还是 `7dc11b…`（当前 `7e4c52…`）；C-status 仍说 animationState「未进 test:unit / 未接 app」（现已在 test:unit 且 app/avatarVisual 用了它）。
6. **测试覆盖缺口**（G-08…G-12）：`test:unit` 1019 含 **2 个 skip**（按 pass+skipped===tests 放过）；**7 个 unit 用例不在 test:unit**（avatarRobe 4 + panoW14Copy 3，单独跑 7/7 过）；2 个空转 check（`pano-pines-e2e:363`、`pwa-e2e:198`）；C-EXIT-1 / C-EXIT-5 / E-EXIT-3 的 PASS 由**文件名或文档关键词正则**触发；D-EXIT-2 第 26 站（岱庙）只写 "panorama-e2e 覆盖"，**没有 gate 读 panorama-e2e 证据**；W22 site25 209/209 中 11/26 站 `truncated:true`（只在 check detail 里）；W22 与 audio-autoguide 各有 1 次 flake 仅记录在文档/extras。
7. **入口缺口**（G-13）：`npm run check` 不含 `check:e2e` 与 c/d/e/f gate；`check:e2e` 也不跑 gate；无 `gate:all`；唯一的全量汇总 `final-verification.json` 在 `.tmp/pano-gate-rebind2/`，不在 evidence。A 门无 validator（手写，2 routes / 5 cells 的旧快照）。

| 严重度 | 编号 | 一句话 |
|---|---|---|
| P0 | G-01 | 最新源码改动后 F 门只读复跑 NOT_PASS（exit 1）；磁盘报告仍 PASS |
| P0 | G-02 | C/D 的 verdict 不把 evidenceHealth FAIL 计入；freshness 只是 WARN |
| P1 | G-03 | C/D/E/F waiver 授权是 lead 转述 / 泛化授权；仅 B6 是明确 "批准范围 waiver" |
| P1 | G-04 | D 报告 + D-status 内 stale tick（546,544 / 278,753） |
| P1 | G-05 | B6 报告 detail/warning/advisory 内 stale Q-09 / Q-05 / cell 计数 |
| P2 | G-06 | C waiver caveats 旧数字；C-status 的 animationState 断言过时（`!animIncluded` 逻辑） |
| P2 | G-07 | README / B6.md 等顶层 / 状态文档 stale 计数 |
| P2 | G-08 | unit tally：2 skip 算 OK；7 个 unit 用例不在 test:unit |
| P2 | G-09 | 多条退出条款由文件名 / 文档关键词正则判定（可被命名"做出来"） |
| P2 | G-10 | D-EXIT-2 的岱庙站位仅 "panorama-e2e 覆盖" 文字，无 gate 读该证据 |
| P2 | G-11 | W22 site25 209/209 的 11/26 站 truncated；flake 只记在文档；不在 gate |
| P3 | G-12 | 2 个空转 check；flake 无重试协议 |
| P3 | G-13 | check / check:e2e 不含 gate；无 gate:all；汇总在 .tmp；A 门无 validator |

---

## 1. 快照与只读复跑

### 1.1 磁盘快照（2026-12-20T17:39:08–09Z，app `f7c9d6a1…`）

| Gate | 报告 generatedAt | 存档 verdict | literalVerdict | 计数 | health |
|---|---|---|---|---|---:|
| B1 | 17:38:37.420Z | **PASS** | PASS | 29/29 | — |
| B6 | 17:39:08.716Z | PASS (waiver-aware) | NOT_PASS | 33 = 24 PASS / 0 FAIL / 5 NOT_DONE waived / 4 ADVISORY | — |
| C | 17:39:08.971Z | PASS (waiver-aware) | NOT_PASS | 10 = 5 PASS / 0 FAIL / 5 NOT_DONE waived | 13 P / 7 W / 0 F (20) |
| D | 17:39:09.129Z | PASS (waiver-aware) | NOT_PASS | 8 = 5 PASS / 0 FAIL / 3 NOT_DONE waived | 15/15 |
| E | 17:39:09.248Z | PASS (waiver-aware) | NOT_PASS | 4 = 1 PASS / 0 FAIL / 3 NOT_DONE waived | 18/18 |
| F | 17:39:09.402Z | PASS (waiver-aware) | NOT_PASS | 6 = 2 PASS / 0 FAIL / 4 NOT_DONE waived | 37/37 |
| panorama P0 | 14:17:45.563Z | PASS | — | 33/33 checks, 1 warning | — |
| B2 QA | 17:32:36.304Z | pass (waiver-aware) | literalPass=false | Q-05 272 hits; Q-09 89/89 literal; stairs 1.4323× budget (waived) | — |

### 1.2 2026-12-21 07:47–07:53 +08（23:47–23:53Z）只读复跑

| 命令 | 结果 | 与 17:39Z 报告差异 |
|---|---|---|
| `node scripts/validate-f-gate.mjs` | **NOT_PASS, exit 1** — 36/37 PASS；`ev.freshness` FAIL | 唯一 FAIL：`newest input tests/avatar-app-e2e.mjs @ 2026-12-20T23:45:56.873Z`；stale: f-gate-unit.log, f-gate-typecheck, f-gate-c-slice-e2e, f-gate-d-mainline-e2e, f-gate-npc-e2e, f-gate-save-e2e, f-pwa-e2e, f-save-ui-e2e |
| `node scripts/validate-c-gate.mjs` | **PASS (waiver-aware), exit 0** — 5 PASS / 5 waived；health **10 P / 9 W / 1 F** | 新增：`ev.unit.log` **FAIL**、`ev.cslice.freshness` WARN、`ev.typecheck.log` WARN |
| `node scripts/validate-d-gate.mjs` | PASS (waiver-aware), exit 0；health 15/15 | 无（freshness 输入集不含 avatarVisual.ts） |
| `node scripts/validate-e-gate.mjs` | PASS (waiver-aware), exit 0；18/18 | 无（同上） |
| `node scripts/validate-b-gate.mjs` | PASS (waiver-aware); 24 P / 5 waived / 4 adv；live at 23:51:53Z：unit 1017/1019，tc 0，b1 PASS | 无 freshness 检查（不检测 avatar 改动） |
| `node scripts/validate-b1-gate.mjs` | PASS 29/29 | 无 |
| `node scripts/validate-panorama-gate.mjs --report %TEMP%\…` | PASS 33/33，world sha `56ee29871ff232d6` 相符 | 无 |
| `npm run test:unit` | exit 0；**1019 tests / 1017 pass / 2 skipped / 0 fail** | 与 17:32Z log 同数（fresh 复跑，未写回 evidence） |
| `npx tsc --noEmit` | exit 0 | — |

> 复跑全部 read-only：stdout / `%TEMP%`。`evidence/*gate-report*.json` 与 `docs/gates/*-status.md` mtime 仍为 01:39 +08（未被我改）。

### 1.3 快照 hash 复核

- 6 份 gate 报告 snapshot 中所有 `{path, sha256}`（unique）对当前文件 **0 mismatch**：C 17 / D 22 / E 31 / F 57 / B6 12 / B1 13。
- 但这只说明 **17:39Z 时** 的 hash 仍对（snapshot 不含 `src/game/avatarVisual.ts` / `tests/avatar-app-e2e.mjs`），**不代表现在 fresh**。F 的 freshness 输入是 `[...listRel('src'), ...listRel('tests'), indexHtml, viteConfig, manifest, swTemplate, pwaCatalog, world]`（`scripts/validate-f-gate.mjs:467`），所以只有它抓到了 23:45Z 的改动。
- `evidence/pano-w8/pano-site25-enter-e2e.json` 在 17:41:36Z 被 W22 覆盖（晚于 17:39 gate 报告）→ 它本就不在 gate 的 snapshot/检查里（见 G-10）。

---

## 2. 发现（findings）

### G-01 · P0 · gate 快照对当前工作树已 stale：F 门只读复跑 NOT_PASS，但存档报告 / 状态页仍 PASS

**事实**
- 存档：`evidence/f-gate-report.json` `generatedAt 2026-12-20T17:39:09.402Z`，`verdict PASS`，`summary 6 = 2 PASS / 4 waived`，`healthSummary 37/37`；`docs/gates/F-status.md` 同。
- 23:45:51Z `src/game/avatarVisual.ts`（103,079 B）与 23:45:56Z `tests/avatar-app-e2e.mjs` 被改（pano-avatar；同时 `evidence/p1-avatar/*` 23:46Z）。
- 只读复跑 `node scripts/validate-f-gate.mjs` → **exit 1，verdict NOT_PASS，36/37**；`ev.freshness` FAIL detail：`newest input tests/avatar-app-e2e.mjs @ 2026-12-20T23:45:56.873Z · stale: f-gate-unit.log, f-gate-typecheck, f-gate-c-slice-e2e, f-gate-d-mainline-e2e, f-gate-npc-e2e, f-gate-save-e2e, f-pwa-e2e, f-save-ui-e2e`（`scripts/validate-f-gate.mjs:466-481`）。
- C 复跑：`ev.cslice.freshness` WARN（`c-slice-e2e generatedAt 17:37:27.867Z 早于最新输入 mtime 2026-12-20T23:45:51.074Z (src/game/avatarVisual.ts)`）；`ev.unit.log` FAIL；`ev.typecheck.log` WARN。**verdict 仍 PASS (waiver-aware), exit 0**（见 G-02）。
- 上一次同型事件有修复流程：`.tmp/pano-gate-rebind2/S16-W22-final-summary.md` 记录 W22 改 tests 后 F freshness 失败 → 重跑 pipeline from tc。**本轮（avatar 改动后）没有重跑**。

**为什么是 P0**：现在任何人引用 `docs/gates/*-status.md` 的 "waiver-aware PASS" 都是在引用 stale 证据；其中 F 门实际已经红。只读门（validators）不会自动阻止 stale 引用。
**建议**：立刻按 `.tmp/pano-gate-rebind2` 的 pipeline 重跑（至少 tc / unit / check:e2e / d-mainline / e-npc / e-save / f-save-ui / pwa-e2e / rebind / b6 / gates）；重跑前在 status 顶部加 "STALE: 23:45Z edit after this report"。

### G-02 · P0 · C/D 的 verdict 不把 evidenceHealth FAIL 当 blocker；freshness 只是 WARN，stale e2e 仍可满足 C-EXIT-2/6

**证据（代码）**
- `scripts/validate-c-gate.mjs:241`：`e2eOk` 只检查 ok / fail===0 / pass===total / 无 failed id / console|page errors 0，**不比较 freshness**。
- `scripts/validate-c-gate.mjs:456-458`：`ev.cslice.freshness` 仅 `WARN`（`e2eFresh ? PASS : WARN`）。
- `scripts/validate-c-gate.mjs:711-715`：`activeBlockerIds` 只来自 criteria 的 FAIL/NOT_DONE（且未 waived）；`exitCriteriaMet = activeBlockers.length===0 && (literalPass || waiverCheckOk)` → **health FAIL 不影响 verdict**。
- `scripts/validate-d-gate.mjs:860` 同款：`exitCriteriaMet = activeBlockerIds.length===0 && (literalPass || waiverCheckOk)`，health 不参与。
- 对照：E `validate-e-gate.mjs:687-689` 与 F `validate-f-gate.mjs:762-764` 有 `allChecksPass` → 任一 check FAIL 会翻 verdict（本次 F 正是这样翻红）。
- 本次实况：C 复跑 health 10 P / 9 W / **1 FAIL**（`ev.unit.log`）仍 `PASS ... exit 0`。

**为什么是问题**：C-EXIT-2（无软锁）、C-EXIT-3b/3c/3d、C-EXIT-6（存档）的 PASS 依据都可以来自旧 e2e；e2e 过期时 C 不会红。D-EXIT-3/4/8 的 runtime 也只看 D 自己的 `runtimeE2eFresh`（`validate-d-gate.mjs:474-477` 的窄输入集），同样看不到通用 src 改动。四个门的 freshness 输入集互不相同：

| gate | newestInput 覆盖 | 对 23:45Z avatar 改动 |
|---|---|---|
| C | all `src/**` + cSliceE2eTest + world（`validate-c-gate.mjs:309-316`） | 抓到（WARN + unit FAIL）但不翻 verdict |
| D | designInputs = `src/gameplay/**` + gameplayController + dTest + dContent；runtimeInputs = app + gameplayUi + gameplayController + dContent + dTest + d-mainline-e2e（`validate-d-gate.mjs:444,474`） | 未抓到 → 15/15 PASS |
| E | 固定 18 个文件列表（app/main/index/vite/save*/npc*/roster/content/world/e2e tests）（`validate-e-gate.mjs:419`） | 未抓到 → 18/18 PASS |
| F | 全 `src/**` + 全 `tests/**` + index/vite/manifest/sw/pwaCatalog/world（`validate-f-gate.mjs:467`） | 抓到 → NOT_PASS |
| B6 | 无 freshness check（有 live typecheck/unit/b1） | 未捕捉（仍 PASS） |

**建议**：① 把 `evidenceHealth` 的 FAIL（未被 waiver 的）纳入 C/D verdict（与 E/F 对齐）；② `e2eOk` 加 `e2eFresh`；③ 统一一个 `newestGateInput` 集合给所有门；④ 给 B6 加同类 freshness；⑤ 任何门改动后统一命令重跑。

### G-03 · P1 · "owner scope waiver" 的授权强度被 overstate：C/D/E/F 的 quote 不是明确 waiver；仅 B6 的含「批准范围 waiver」

**事实**（`evidence/*-gate-report.json.waiver.ownerQuote` / `docs/gates/*-owner-waiver-*.md`）：

| waiver | ownerQuote | relayedBy |
|---|---|---|
| B6 | 「批准范围 waiver，后续所有事项都由你根据最优方案执行，直到所有任务完成。」 | lead |
| C | 「允许进入 D」 | lead |
| D | 「后续所有事项都由你根据最优方案执行，直到所有任务完成」 | lead |
| E | 同上 | lead |
| F | 同上 | lead |

- 只有 B6 的引文里有 "waiver" 字样。C 的引文是 "允许进入 D"；D/E/F 三份 waiver 共用同一句泛化授权（E/F waiver 文档自己也写「owner 长期授权由 lead 转达」）。
- 所谓 "owner quote verified verbatim"（`validate-c-gate.mjs:700` 等）只是 checks 该字符串**出现在同一份自写 waiver 文档里**；validator 的 manifest 也是同文档的 fenced JSON 自证。没有独立签名 / 时间戳 / 对话原句链接。
- 文档口径本身是诚实的：`literalVerdict NOT_PASS`、waived 项 `status` 仍 `NOT_DONE`、caveats 列明「不宣称字面 PASS」、`--no-waiver` 负控可复现 exit 1。这一条不是"造假"，是**授权级别应降格标注**。

**建议**：把 C/D/E/F 的 waiver 标为 `waiverBasis: lead-relayed-delegation`（非 `owner-waiver`）；只有 B6 可自称 owner waiver；或者向 owner 要一句明确「同意 C/D/E/F 门按 …范围 waive」。别把「owner 长期授权做最优方案」的泛化委托当作逐条退出条款的 waiver。

### G-04 · P1 · 最新 D gate 报告 / D-status 里的 stale tick 数字（546,544 / 278,753）

- `scripts/validate-d-gate.mjs:567` 在 **current** D 报告 D-EXIT-1 detail 里硬编码：`exit.trace PASS：546,544 行 per-tick trace，66/66 cells、nullCell 0。exit.fps33 PASS：33 fps 帧节奏下同 278,753 tick 到达`。
- 但同一份 `evidence/d-gate-report.json` 的 D-EXIT-1 `data.simulatedTicks=533900`；同一快照的 `evidence/b6-b-gate-report.json.snapshot.trace.rows=533900`、`exit.trace.detail` 写 `533900 rows`、`exit.fps33.detail` 写 `simulatedTicks 272054 (forward baseline 272055 …)`。
- 同文重复：`docs/gates/D-status.md:115`（detail）、`:345`（表）、`docs/gates/D-owner-waiver-2026-12-20.md:30`（"546,544 tick 连续往返"）。
- `scripts/validate-d-gate.mjs:1037` 也写 `继承 B6 exit.roundTrip（546,544 tick…）`。

**建议**：改为从 `rtData*` / trace 数据取值；至少全部改 533900 / 272054 并注明旧值来源。注意这发生在"最新"的 D 报告（17:39Z），说明 D 的 detail 文本未随 B6 重跑更新。

### G-05 · P1 · B6 报告 detail / warnings / advisory 里的 stale 数字

- `scripts/validate-b-gate.mjs:480`：`… Q-09 seam fixtures pass=true (waiver-aware; Q09-R1 reverse grounded literal fails retained: ' + q09?.literalPassCount + '/90 literal)'` → 当前 q09 `literalPass=true, literalPassCount=89, fixtures=89`（`evidence/b2-collider-qa-canonical.json`）；Q09-R1 已不再 apply（`waivers.applied: ["Q05-G1a"]`）。`/90` 分母是硬编码的。
- `validate-b-gate.mjs:518` 硬编码 `trace 66/66 cells`，但同报告 `exit.trace.detail` 是 `65/65 cells`、`exit.trace.data.cellsVisited=65`。
- `validate-b-gate.mjs:522` warning：`… Q05-G1a (375 ground self-local hits), Q09-R1 (13/90 literal) …`；`:562` `adv.b2.literal` 同 375/13-90；当前 canonical = **272 hits / 89-89 literal / Q09 不再 waiver**。
- `validate-b-gate.mjs:768` note：`from the authoritative 546,544-row walk trace.` → 当前 533900。
- 对应 `evidence/b6-b-gate-report.json` 的 `warnings` 仍带 375/13/90，`checks[exit.seams].detail` 仍带 89/90。

**建议**：B6 detail 里所有数字都从已解析的 q09/q04/trace 读取；fixed literal 改成计算式或删掉；顺便更新 snapshot/evidence 的 QA 旧数字。

### G-06 · P2 · C waiver caveats 的旧数字；C-status 的 animationState 断言已过时（`!animIncluded` 逻辑）

- `evidence/c-gate-report.json:108,159,829` 的 caveat 文本写 `375 Q-05 hits, Q-09 literal 13/90, … 66012 camera poses all retained`；当前 canonical 为 **272 / 89-89 / 64,836**（C 报告自己的 C-EXIT-3b 行也已写 89/89 & 272；C-EXIT-3d 写 64836）。这三处是转抄自 12-19 的 waiver 文字（`docs/gates/C-owner-waiver-2026-12-20.md`），随报告一起复制。
- `docs/gates/C-status.md:97,100,115` / `docs/plans/C-qa-status.md:23,57,122` 仍写「animationState 87 条独立单测未进 test:unit」「未接 app」。实际：`package.json:21` 的 `test:unit` **已包含** `tests/unit/animationState.test.mjs`（1019 里）；`src/game/app.ts` 与 `src/game/avatarVisual.ts` 已引用 animationState（app 2 处、avatarVisual 17 处）。
- 这同时暴露一个 **gate 逻辑 bug**：`validate-c-gate.mjs:393` `animOk = … && !animIncluded`，把 "已纳入 test:unit" 判成 WARN；`validate-c-gate.mjs:479` 生成的文案自相矛盾：`in test:unit=true → npm run test:unit 1019 不含它`。
- 建议：`ev.animation.state` 的判据改为 `animIncluded`（或去重单列"已包含"），并同步删/改 C-status 的 87 条独立断言。C waiver caveat 的旧数字要么用数据重算，要么换成带日期的"当时数字（历史，非当前）"。

### G-07 · P2 · 顶层 README / B6.md / A.md 的 stale 状态

- `README.md:28,29,31,75` 仍写 `当前 e2e 总 308/308`、`unit 554/554`、`npm run c:slice:e2e (308/308)` → 当前 **309/309**、**1017/1019（2 skip）**；`554` 是早两轮基线。
- `docs/gates/B6.md:10` 把 `contentHash 7dc11b8179f2715b` / `459,116 B` / `546,544 行` 的 12-19 快照标成 "CURRENT … owner scope waiver"；当前 `b6-b-gate-report` 是 `7e4c5242ed684f3a` / `472,383 B` / `533,900 行`。`:316/:324` 写 33 checks（数字对）但 `11.5` 的 hash 表是旧的（`validate-b-gate.mjs` `a3ab770a…` vs 现 `31205d6b…`、`b6-b-gate-report.json` `41ae2b17…` vs 现 `7cdd02…`）。B6.md mtime 12-20 02:54（+08）。**没有 B 门自动生成的 status**（C/D/E/F 都有）。
- `docs/gates/A.md` 是 12-19 的手写 PASS（`2 routes / 5 cells`、unit 5/5），无 validator；后续 3 routes / 80 cells 与它无关。要引用 A 门需标 "历史"。
- 建议：README 的数字改成引用 `C-status`/`evidence`（或删掉手写计数）；B6.md 顶部 "CURRENT" 标记废掉 / 加 stale banner（最好生成 `B-status`）；A.md 标 "历史 snapshot，无机器复验"。

### G-08 · P2 · unit tally：1019 里 2 个 skip 被 "pass+skipped===tests" 当 OK；7 个 unit 用例不在 test:unit

- `npm run test:unit` 实测（23:52Z 左右）：`tests 1019 / pass 1017 / fail 0 / skipped 2`，exit 0。2 个 SKIP 是 `tests/unit/b2CollisionAdoption.test.mjs:591` 与 `:635`（legacy G2 full collision / S4 mixed cutover，cutover 后已不适用）。
- 合法化逻辑：`validate-c-gate.mjs:373` `unitOk = … pass + (skipped ?? 0) === tests …`；`validate-e-gate.mjs:394` 同款。**"1017/1019 PASS" 的写法把 2 个 skip 说成 pass。** 文档多处（C/D/E/F-status）都写 `1017/1019 PASS, fail 0`，未列 `2 skipped`。
- `tests/unit` 52 个文件，`test:unit` 只列 50 个：`tests/unit/avatarRobe.test.mjs`（4 tests）与 `tests/unit/panoW14Copy.test.mjs`（3 tests）**不在** `test:unit`（`package.json:21`）；我单独跑 `node --experimental-strip-types --test tests/unit/avatarRobe.test.mjs tests/unit/panoW14Copy.test.mjs` → 7/7 PASS。它们不进 1019，也没有 npm script。`docs/plans/PANORAMA-P1-AVATAR.md:805` 有一个 standalone 命令。
- 建议：写 `1017 pass / 2 skipped / 0 fail`；把 2 个 skip 写明原因；把 avatarRobe/panoW14Copy 加回 `test:unit`（或显式 `test:unit:standalone` 并计入总账）；`unitOk` 不要用 pass+skipped 掩盖 skip。

### G-09 · P2 · 部分退出条款靠「文件名 / 文档关键词正则」判定，可被命名"做出来"

- C-EXIT-1：`validate-c-gate.mjs:441-444` 在 `docs/reviews/*.md` 里找「试玩 / playtest」且「20 分钟 / 20 min」关键词，命中即 `PASS`（`:522-529`）。任意一份文档提到这两个词就翻绿，不校验参与者 / 时长 / 原话 / 意愿。
- C-EXIT-5：`validate-c-gate.mjs:609-612`：`firstPlayableFiles = listRel('evidence').filter(f => /first[-_.]?(playable|operable)|network[-_.]?trace|transfer|cold|warm|memory[-_.]?budget/i.test(f))`，只要 `firstPlayableFiles.length>0` 且 budget gap 文案不含 "not measured" 即 `PASS` —— 一个文件名合适的空文件即可。
- E-EXIT-3：`validate-e-gate.mjs:451,506` `lockCandidates = listRel('docs').filter(p => /(content[-_]?lock|release[-_]?candidate|E[-_].*(lock|rc)\b|E-RC)/i.test(p))`；有同名文件即 `PASS`（不读内容、不校验冻结哈希 / 负责人 / 解冻流程）。
- E-EXIT-4 是硬编码 `NOT_DONE`（`:522-535`），不读任何缺陷台账；F 的 `rcDocs/privacyDocs/licenseDocs/matrixFiles` 同样按文件名（`validate-f-gate.mjs:453-461`）。
- 建议：这些"存在性"判据至少要求结构化 evidence（schema + 必填字段 + 数值阈值），或继续显式 NOT_DONE；不要让文件名 / 关键词决定 PASS。当前没有触发（都已 waived），属"下次可能误翻绿"的结构性风险。

### G-10 · P2 · D-EXIT-2 第 26 站（岱庙）只靠 "panorama-e2e 覆盖" 的文字，没有 gate 读 panorama-e2e

- `validate-b-gate.mjs:466` / `validate-d-gate.mjs:596-597` 的 `exit.stations26` detail 写 `1 courtyard station (daimiao@s=0) … covered by panorama-e2e, not a route walk`。
- 条件式：`stOk = stGaps.length===26 && stBelow.length===1 && stWalk.length===25 && stWalk.every(reached) …` —— 只要 25 个 walk 站过了 + 恰好 1 个 below-cut，就 PASS。**没有任何 validator 读取 `evidence/p1-panorama-runtime/panorama-e2e.json`**（grep 全部 validate-*-gate：只有 3 处文本提及，无路径 / 无 sha / 无 523 校验）。
- 因此 "26 站全可到" 里 1/26 站（岱庙）的覆盖是 prose-only；若 panorama-e2e 回归 / 过期，gate 不会红。`pano-site25-enter` 的 209/209 也完全不在 gate 输入里（grep 无命中）。
- 建议：给 `exit.stations26` 加一个 check 读 panorama-e2e（sha + 523/523 + fresh + 包含 daimiao 断言），或者把措辞改为 "25/26 route-walk verified；daimiao 未由本 gate 验证"。

### G-11 · P2 · W22 site25-enter 209/209 的 11/26 站是 `truncated:true`；flaky 只在文档 / extras 记

- `docs/plans/PANORAMA-W22-SITE25-ENTRY.md:21,28`：11 站 truncated（到能走到的最后 passed 点当 courtyard：guandimiao, yitianmen, yunbuqiao, wudafusong, duisongshan, shibapan, shengxianfang, tianjie, bixiaci, tangmoya, yuhuangding）。`evidence/pano-w8/pano-site25-enter-e2e.json` 的 11 条 `s.*.courtyardReached` detail 里确有 `"truncated":true`（26 条出现），但 checks 仍然全 `ok:true`，无顶层 `truncated` 汇总。
- `PANORAMA-W22-SITE25-ENTRY.md:37`：一次 208/209（bixiaci wi1 stuck 142 tick），隔离 4/4 过，复跑 209/209；"原因未定位…残余 flake 风险如实记录"。`.tmp/pano-gate-rebind2/final-verification-extras.json` notes 里 `audio-autoguide-e2e` 也是 `47/47 (rerun after 1st run FAIL 46/47 … flake)`。**这两次 flake 没有进任何 gate 的失败记录 / 重试协议**；extras 的 "pass" 只有最终那次。
- 建议：把 `truncated` 变成结构化字段 + 汇总（如 "15/26 全路径、11/26 truncated"）；把 flake 记录成 `flaky: true` 的 evidence 字段；flake 未定位前，该 e2e 不应被当作 "209/209 全绿" 口径引用。

### G-12 · P3 · 2 个空转 check

- `tests/pano-pines-e2e.mjs:363` `check('B.simTicksStable', true, 'n/a')` — 恒真（无断言）。
- `tests/pwa-e2e.mjs:198` `check('boot.startScreen', true, samples.bootMs + ' ms')` — 在 `waitStart` 之后立刻记 true（只是记时间）。
- 两者进入各自 e2e 的 pass 计数（pines 48、pwa 42）。建议改成有内容的断言或标 advisory，不计入 pass。

### G-13 · P3 · 入口 / 汇总：check 不含 gate；全量汇总在 .tmp；A 门无 validator

- `package.json:23` `"check": "npm run typecheck && npm run world:validate && npm run test:unit && npm run check:b1 && npm run b6:camera"`：**没有** `check:e2e`、没有 c:gate/d:gate/e:gate/f:gate（也无 c/d/e/f report 重生成）。
- `scripts/check-e2e.mjs:30-37`（smoke → probe → camera → b4npc → c-slice）也不跑 gate validator。
- 没有 `gate:all` / `gate:report:all`；gate validators 各自只读。`.tmp/pano-gate-rebind2/final-verification.json`（17:39:09Z）只是临时目录的汇总（不在 evidence，`docs/audits/PLAN-CONFORMANCE-2026-12-21.md` 引用它）。
- 建议：加 `npm run gate:all`（跑 c/d/e/f/b6/b1 gate + 汇总 JSON）；`check` 串上 `check:e2e` 和 gate 汇总；把 final-verification 落 evidence/（或明确它是一次性运行物）。

---

## 3. 诚实 / 做得好的地方（不要读成「全部造假」）

1. **literal / waiver 分层写得很清楚**：B6/C/D/E/F 全部 `literalVerdict: NOT_PASS`；C-status 等页头明确「不是字面 C 门 PASS」；waived 项 `status` 保留 `NOT_DONE` 且原数字原样。没有发现把 waived 改写成 PASS 的字段。
2. **fail-safe waiver**：manifest 的 blockerIds 必须精确等于当前 literal blockers（`validate-c-gate.mjs:669-690`）；缺 waiver / 无效 → 回到 literal NOT_PASS；`--no-waiver` 负控 exit 1 可用。
3. **snapshot 绑定**：所有 snapshot hash 对生成时文件 0 mismatch；B1 ledger `inputs.final.appTsSha256 == app.ts`；camera / npc e2e 带 world hash / app sha 绑定；`c-map-keybinds-integration.json` 里 app/test sha、unit/e2e 计数、b1 报告 sha 都核对得上。
4. **阈值改动有记录**：如 `exit.fps33` 由严格相等改 |Δ|<=10 有 task-93 记录（`validate-b-gate.mjs:494-496`）；`exit.emptyCell` 自述 gate-level only；`exit.stations26` 自述 25/25 route-walk；`exit.portals` 4/20 明写 NOT_DONE。已 waiver 项的原数字（4/20、1.4323×、Q05 hits）都保留。
5. **测试不是空壳**：c-slice 309、d-mainline 450、e-npc 72、e-save 32、f-save-ui 89、pwa 42 等都是真浏览器 / 真 app e2e（harness 有 ok/failed 汇总与 exitCode，有 console/page error 预算）；unit 1019 是真 node --test。我们 fresh 复跑 unit / typecheck 均 0。没发现 `.only`（仅 2 个显式 skip，见 G-08）。
6. **有 flake 的主动披露**（W22 208/209、audio autoguide 46/47）——尽管没有进 gate 协议。

## 4. 未覆盖 / 建议的验证缺口（补充）

- **30/60/120 Hz 时间一致性**（plan §4）：gate 级没有断言；目前只有 animationState.test 的脚步声 30/60/120 Hz 单测（`tests/unit/animationState.test.mjs:1069`）。若要用作 §4 证据，需注明是 unit-level。
- **`__openworld` 生产全局**：A 门声明「生产无调试全局」后，代码加了 `HAS_E2E_ADAPTER = import.meta.env.DEV || VITE_E2E==='1'`（`src/game/app.ts:713`）；但没有 gate 复验 prod build 无 `__openworld`（原 `a-prod-surface.json` 是旧 P0 构建 1654.6m 数据）。低优先。
- **C-EXIT-7 自述的 e2e snapshot hash binding 缺口仍在**：`c-slice-e2e.json` 无 app/world hash 字段（`validate-c-gate.mjs:459-462` 的 `ev.cslice.binding` WARN）；靠 `c-map-keybinds-integration.json` 的 sha 补。
- **C QA 矩阵（限速 / WebKit / 弱算力）** 仍是 12-19 旧证据：`p1-webkit.json`、`p1-cpu-throttle.json` 的 generatedAt 早于 c-slice e2e（`ev.qa.matrix` WARN）。
- **C/D/E/F 门的 waiver 未跑 `--no-waiver` 负控**（本轮未跑，以免只读命令误写）；文档说 exit 1，未独立验证；建议 CI 定期跑。
- **证据新鲜度不是 CI**：没有 CI 配置；所有 freshness 依赖手工 pipeline；`.tmp/pano-gate-rebind2` 才是实际的全量入口（不在 repo 的常规路径）。
- **D-EXIT-1 的「0→10412→0」与实际 sMax**：D 条款文写 10412，实测 s 是弧长 9887.0（`sMax`），在 detail/gaps 里已披露；引用时别把 10412 当实测弧长。

## 5. 建议的修复顺序（可直接派活）

1. **（立刻）** 重跑 `.tmp/pano-gate-rebind2` pipeline 或等价命令（tc → unit → b2qa → b3 → b4 → check:e2e → d-mainline → e-npc → e-save → f-save-ui → pwa-build → pwa-e2e → rebind → b6 → c/d/e/f gate → verify）；重生成 C/D/E/F status。**重跑前把 `docs/gates/*-status.md` 标 stale。**
2. **（本轮）** 把 C/D verdict 接入 evidenceHealth FAIL（或至少 fresh WARN 变 blocker），统一 freshness 输入集；给 B6 加 freshness。
3. **（本轮）** 修 D/B6/C waiver 的 stale 数字（§G-04..G-06）；改 `animOk` 的 `!animIncluded`。
4. **（下一轮）** 修 README / B6.md / A.md；加 B-status 自动生成。
5. **（下一轮）** unit 总账：2 skip 写明、7 个 orphan 归队；2 个空转 check 改真断言；site25 的 truncated 结构化。
6. **（下一轮）** 把 daimiao 覆盖 / gate 证据接 gate（G-10）；把 `gate:all` 接入 `check`。
7. **（口径）** 将 C/D/E/F 的 waiver 授权等级标注为 lead-relayed delegation；或者向 owner 要明确 waiver 句。

---

## 附录 A · 复跑记录（2026-12-21 07:47–07:53 +08）

```text
node scripts/validate-c-gate.mjs
  verdict: PASS (waiver-aware) -- 5 PASS / 0 FAIL / 5 NOT_DONE (waived 5, active 0) [exit 0]
  EVIDENCE HEALTH (10 PASS / 9 WARN / 1 FAIL):
  [WARN] ev.cslice.freshness — c-slice-e2e generatedAt 2026-12-20T17:37:27.867Z 早于最新输入 mtime 2026-12-20T23:45:51.074Z (src/game/avatarVisual.ts)
  [FAIL] ev.unit.log — c-npc-unit.log: tests 1019 / pass 1017 / fail 0; ... log mtime 2026-12-20T17:32:30.513Z 早于最新 src mtime

node scripts/validate-f-gate.mjs        # exit 1
  F gate: NOT_PASS (literal) — literalVerdict NOT_PASS — 2 PASS / 0 FAIL / 4 NOT_DONE (4 waived, 0 active blockers)
  evidence: ... checks 36/37 PASS
  FAIL ev.freshness — newest input tests/avatar-app-e2e.mjs @ 2026-12-20T23:45:56.873Z · stale: f-gate-unit.log, f-gate-typecheck, f-gate-c-slice-e2e, f-gate-d-mainline-e2e, f-gate-npc-e2e, f-gate-save-e2e, f-pwa-e2e, f-save-ui-e2e

node scripts/validate-d-gate.mjs        # exit 0 — PASS (waiver-aware)
node scripts/validate-e-gate.mjs        # exit 0 — PASS (waiver-aware)
node scripts/validate-b-gate.mjs        # exit 0 — PASS (waiver-aware); live at 2026-12-20T23:51:53.263Z: unit 1017/1019, typecheck 0, b1 PASS
node scripts/validate-b1-gate.mjs       # exit 0 — PASS 29/29
node scripts/validate-panorama-gate.mjs --report %TEMP%\panorama-gate-now.json   # PASS 33/33
npm run test:unit                       # exit 0 — tests 1019 / pass 1017 / fail 0 / skipped 2
npx tsc --noEmit                        # exit 0
```

## 附录 B · 相关文件与 mtime（2026-12-21 +08）

| 文件 | mtime | 说明 |
|---|---|---|
| evidence/{c,d,e,f}-gate-report.json / b6-b-gate-report.json | 01:39:08–09 | 最后一份 gate 快照（17:39Z） |
| docs/gates/{C,D,E,F}-status.md · docs/plans/C-qa-status.md | 01:39:08–09 | 同步生成 |
| src/game/avatarVisual.ts | 07:45:51 | 最后一次改动（gate 之后） |
| tests/avatar-app-e2e.mjs | 07:45:56 | 同上（newest input） |
| docs/plans/PANORAMA-P1-AVATAR.md | 07:47:11 | 同上 |
| evidence/p1-avatar/* | 07:46 | 新增（不在旧 gate snapshot） |
| evidence/pano-w8/pano-site25-enter-e2e.json | 01:41:36 | 晚于 gate 报告（W22；不在 gate） |

## 附录 C · 本次复跑的只读性

- 未改任何 gate / src / tests / evidence / status 文件；只在 `%TEMP%` 写临时 JSON 并读回。
- `evidence/*gate-report.json` 和 `docs/gates/*-status.md` 的 mtime 仍为 01:39:08–09 +08（复跑后核对）。
- 唯一新增文件：`docs/audits/REVIEW-GATES.md`（本文件）。

_审阅结束。凡「PASS」均应连同 `literalVerdict`、waiver 范围、`generatedAt` 与 `newestInput` 一起引用；单引 waiver-aware PASS 即不准确。_

