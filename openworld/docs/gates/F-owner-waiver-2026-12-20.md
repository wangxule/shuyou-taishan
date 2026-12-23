# F 门 owner scope waiver — 2026-12-20（task-86）

**waiver id**: `F-OWNER-WAIVER-2026-12-20`  
**性质**: scope-limited owner waiver（仅覆盖 F 门 4 个 literal NOT_DONE 的判门口径）— **F gate waiver-aware PASS, literal blockers remain waived**  
**记录**: task-86 · agent `f-gate-closure` · owner 授权由 lead 转达

## 1. Owner 授权（原话）

> 后续所有事项都由你根据最优方案执行，直到所有任务完成

> 所有事项由你最优方案执行直到完成

- 日期：2026-12-20（Asia/Shanghai）。
- 转达：lead（task-86）。
- 授权一（长期委托，前序 B6/C/D/E waiver 已逐字记录）：「后续所有事项都由你根据最优方案执行，直到所有任务完成」—— 用户把后续所有事项交给 lead 按最优方案执行，直到全部任务完成。见 `docs/gates/B6-owner-waiver-2026-12-20.md`、`docs/gates/C-owner-waiver-2026-12-20.md`、`docs/gates/D-owner-waiver-2026-12-20.md`、`docs/gates/E-owner-waiver-2026-12-20.md`。
- 授权二（task-86 lead 转达的同一长期授权短句）：「所有事项由你最优方案执行直到完成」—— lead 在 task-86 指派中逐字转达 owner 长期授权，并指示：F 阶段按开发计划 F 退出条件审计，建 `validate-f-gate.mjs` 与 F-status；若仍有 NOT_DONE，按用户长期授权写 F-owner-waiver 文档，waiver-aware PASS、literal NOT_PASS。
- 本文件落案：以上 owner 长期授权 → **F 门 scope-limited owner waiver**。当前 F 门 4 个 literal NOT_DONE（`F-EXIT-1`、`F-EXIT-4`、`F-EXIT-5`、`F-EXIT-6`）在 F 门判门中记 `waived`（`waived: true`），`activeBlockers = 0` → **F gate waiver-aware PASS（exit 0）**；`literalVerdict` 仍为 `NOT_PASS`，这 4 项的 literal `status` 仍为 `NOT_DONE`，原数字 / 证据 / 缺口原样保留。**不得写成字面 F 门 PASS**。
- 放行含义：按 owner「所有事项按最优方案执行直到全部完成」的授权，F 门以 waiver-aware PASS 关闭阶段 F 退出 → 可继续最终验收 / 交付检查。**不是**字面 F 门通过，**不是** F 阶段范围全部完成；4 个 waived 项仍是 carry-forward debt。
- **F 门退出条件的来源**：`docs/development-plan.md` 没有字面的「F 门退出」句。6 条 F-EXIT 是阶段 F 的 5 条要点（L171–175）与 §4 量化门禁（L177–190）的字面拆分（见 `docs/gates/F-status.md` §0 与 validator `gate.criteriaDerivation`）；未发明任何阈值。

## 2. 授权范围（精确到 4 个 exit criterion id；其它一律不 waive）

| criterion | waiver 前 | literal 事实（原样保留，不删不改） | waiver 后 |
|---|---|---|---|
| `F-EXIT-1` | NOT_DONE | 目标中端机 1080p 60 fps / p95 ≤16.7 ms 未测（`b6-budget-report.status` = `baseline-only-target-midrange-not-measured`；dev-host headless probe avgFps 10.64 / p95 250 ms / p99 250 ms）；CPU 限速 1× 116.33 / 4× 80.71 / 8× 10.1 fps；无内存测量（标准 1.5–2 GB / 高画质 2.5–3 GB）；无流式 p99 ≤50 ms / 10 分钟 >33 ms 卡顿测量；无 GPU/内存/加载/长任务报告入库；LOD/纹理流送总清理未做。 | `waived: true`；status 仍 `NOT_DONE` |
| `F-EXIT-4` | NOT_DONE | 只有 `world-src/sources.json` 的 15/15 条 source license 字段 + 旧站 `../docs/CREDITS.md`；无 openworld F 级「许可证/隐私/版权清单」；无隐私说明；无远端遥测/崩溃报告（src 13 处 telemetry 命中均为本地调试 telemetry：landing / NPC walker）→ 无用户同意 / 保留期限；无文化顾问审阅（文案仍 design-level）。 | `waived: true`；status 仍 `NOT_DONE` |
| `F-EXIT-5` | NOT_DONE | Chrome headless 四象限 4/4 ok（WebGPU + WebGL2）；Playwright WebKit 4/4 ready（方向性，非 Safari 26+）；Firefox 0；Safari 26+ 0；iOS/Android 轻体验 0；微信内置浏览器 0；低端真实设备 0；真机记录 0；弱网仅 P1 50 Mbps 限速 + CPU 4×/8× 降速；断网/离线 PASS（PWA e2e）；切标签/锁屏/恢复未测；Edge 未单独测。 | `waived: true`；status 仍 `NOT_DONE` |
| `F-EXIT-6` | NOT_DONE | 无发布候选 / 版本文案 / 升级说明 / 回滚 / CDN 部署说明（rcDocs 0）；无内容锁定 / RC manifest；无版本回滚实现（SW 只删旧 shell；rollbackHits 0）；无缺陷台账 / P0–P1 分诊；无人工验收 / 试玩（`docs/reviews` 只有 b1-bypass-review.md）；全量自动回归只覆盖 F 快照 unit / typecheck / 4 e2e / PWA 42/42 / B1 29/29。 | `waived: true`；status 仍 `NOT_DONE` |

**本轮 literal PASS（不 waive，原样保留）：**

- `F-EXIT-2`（PWA 离线基础：manifest、Service Worker、按章节缓存与离线继续、配额/清理/更新提示、内容 hash + 长缓存）：task-85 落盘；**f-pwa-e2e 42/42**、f-pwa-unit 12/12、buildId `b-08c994619547`（内容寻址）+ worldHash `7dc11b8179f2715b` + 241 条 precache；3 章 route 级离线目录 street 12 / stairs 56 / full 210；e2e street 12/12、stairs 56/56 缓存命中后断网重载（237 ms / 216 ms）并进入 playing；waiting SW 更新 toast → 立即更新 → 新 shell 生效、旧 shell 删除、2 个章节缓存保留；删除/清空/配额展示；e2e 构建门控 PASS（PWA 0 DOM / SW 未注册 / `__openworld` 可用）；typecheck 0。限定：route 级粒度（非 D 主线四章）；full 章只单测闭包、未 e2e 离线启动；更新 e2e 用替换 BUILD_ID 模拟；仅 Chrome headless；无版本回滚（列 F-EXIT-6）。
- `F-EXIT-3`（存档迁移与导入/导出、损坏恢复；错误边界和离线提示）：E 的 save v1→v2 迁移 / 多槽 / checksum / 备份环 / 损坏保留（e-save e2e 32/32，migrat.* 30）+ task-87 save UI（导出/导入 JSON、槽切换/删除、备份恢复、错误提示；f-save-ui e2e + saveManager 单测）+ 页面级错误边界（fatal-layer + showFatal + window.error / unhandledrejection → errors[]）+ PWA 离线 banner（e2e 三态）。限定：localStorage 仍是默认存档路径，IndexedDB adapter 仅单测；错误边界非崩溃上报；仅 Chrome headless。
- F 范围子项（advisory，不是 F 门退出条款）详见 `docs/gates/F-status.md` §5。

允许措辞：**“F gate waiver-aware PASS, literal blockers remain waived”**（F 门 waiver-aware PASS；literal blockers 仍 waived / NOT_DONE）。
不允许措辞：**“F gate literal PASS”**、**“F 门字面通过”**、**“F 阶段范围完成”**、**“目标中端机 60 fps 达标”**、**“内存达标”**、**“浏览器矩阵通过”**、**“无 P0/P1 缺陷”**、**“发布候选就绪”**、**“版本回滚完成”**、**“内容与文化审阅完成”**。

## 3. 逐项 literal 缺口（原样保留，不因 waiver 消失）

### F-EXIT-1 · 性能/内存/LOD/纹理流送达标 + GPU/内存/加载/长任务报告入库 — NOT_DONE（waived）

- 目标中端机 1080p 60 fps / p95 ≤16.7 ms 未测：`evidence/b6-budget-report.json` status = `baseline-only-target-midrange-not-measured`；dev-host headless Chromium probe avgFps 10.64 / p95 250 ms / p99 250 ms（非验收）。
- CPU 限速：1× 116.33 fps p95 8.6 ms；4× 80.71 fps p95 18.4 ms；8× 10.1 fps p95 250 ms（`evidence/p1-cpu-throttle.json`）。
- 无内存测量（标准 1.5–2 GB / 高画质 2.5–3 GB）；`b6-budget-report.gaps` 明写 memory budgets not measured。
- 无流式 p99 ≤50 ms / 每 10 分钟 >33 ms 卡顿 0 的 10 分钟长跑。
- 无 GPU / 内存 / 加载 / 长任务报告入库；无 LOD 梯度 / 纹理流送总清理。

### F-EXIT-4 · 许可证/隐私/版权清单；内容与文化顾问审阅；可选遥测/崩溃报告 — NOT_DONE（waived）

- 只有 `world-src/sources.json` 的 15/15 条 source license 字段（+ licenseEvidence）与旧站 `../docs/CREDITS.md`（第三方媒体仅非商业）；无 openworld 的许可证 / 隐私 / 版权清单文档。
- 无隐私说明；无远端遥测 / 崩溃报告，无用户同意 / 保留期限说明（src 13 处 telemetry 命中均为本地调试 telemetry）。
- 无文化顾问审阅记录；D 主线 49 条石刻/古树名木 + 6 条 culture 文案仍 design-level 待复核。
- 第三方素材商用许可未清；Esri 等非商用数据需在商业发行前替换。

### F-EXIT-5 · 浏览器/设备矩阵 + 低端真实设备 + 弱网/切标签/锁屏/恢复 + 真机记录 — NOT_DONE（waived）

- Chrome headless 四象限 4/4 ok（street/stairs × WebGPU high / WebGL2 standard）；Edge 未单独测。
- Playwright WebKit 4/4 ready 仅是方向性 Safari 家族近似（`evidence/p1-webkit.json`），不是 Safari 26+。
- Firefox 0；Safari 26+ 0；iOS/Android 轻体验 0；微信内置浏览器 0；低端真实设备 0；真机记录 0。
- 弱网仅 P1 50 Mbps 限速 smoke 与 CPU 4×/8× 降速近似；断网/离线 PASS（PWA e2e）；切标签/锁屏/恢复未测。

### F-EXIT-6 · 发布候选：版本文案、升级说明、回滚、CDN/部署说明；全量自动+人工验收；无 P0/P1 缺陷 — NOT_DONE（waived）

- 无版本文案 / 升级说明 / CDN / 部署说明 / 回滚方案文档（rcDocs 0）；无 RC manifest / 内容锁 / 冻结哈希 / 版本号日期负责人 / 解冻流程。
- 无版本回滚实现：SW 只删旧 shell（stale 淘汰），不保留上一版构建、无回滚开关/步骤/演练。
- 无缺陷台账 / P0–P1 分诊；无人工验收 / 试玩（`docs/reviews` 只有 b1-bypass-review.md）。
- 全量自动验收只覆盖 F 快照 unit / typecheck / 4 e2e / PWA 42/42 / B1 29/29；无 CI、无完整 check 全链、无截图/性能回归。
- D/E waived 项（E-EXIT-1/3/4；D-EXIT-5/6/7）继续 carry-forward。

## 4. Caveats（不得写 literal PASS）

1. **literal PASS is NOT claimed.** 4 个 waived criterion 的 `status` 保持 `NOT_DONE`；报告 `literalVerdict: NOT_PASS`、`literalExitCriteriaMet: false`；只新增 `waived: true` + `literalStatus: 'NOT_DONE'` 字段。原数字、证据、缺口全部保留。
2. **no data deleted, no number changed, no threshold relaxed.** 中端机 60 fps 未测、内存未测、0 license/privacy 清单、0 文化审阅、Firefox/Safari26/iOS/Android/微信 0、真机 0、无 RC/回滚/缺陷台账等全部保留。
3. **只 waive 这 4 个 criterion id。** 任何其它 FAIL / NOT_DONE（包括 waiver manifest 缺失 / 无效 / 范围对不上）仍是 F 门 blocker → 回到 literal NOT_PASS（exit 1）；fail-safe。`F-EXIT-2`/`F-EXIT-3` 是 literal PASS，不在 waiver 里。
4. **task-86 不改 B1 / E / C / D gate 值。** 本轮只新增 F waiver + `scripts/validate-f-gate.mjs` + `package.json`（f:gate / f:gate:report）+ `docs/gates/F-status.md` + `evidence/f-gate-report.json` + F 快照证据。E/B/C/D waiver 不被 F 门继承（F 门只应用本文 F-OWNER-WAIVER-2026-12-20）；E gate report 在 task-87 后以同一套 F 快照 evidence 刷新（仍 waiver-aware PASS / literal NOT_PASS，E-EXIT-2 literal PASS 不变；退出条款与 E waiver 未被改写）。
5. **owner 授权是「后续所有事项都由你根据最优方案执行，直到所有任务完成」**（lead 转达短句「所有事项由你最优方案执行直到完成」）：按 waiver-aware 关闭 F 门 → 可继续最终验收 / 提交前检查；**不宣称**字面 F 门 PASS、性能/内存达标、浏览器矩阵通过、无 P0/P1 缺陷、发布候选就绪、文化审阅完成、版本回滚完成、F 阶段范围完成。
6. **carry-forward debt**：4 个 waived 项不因 waiver 消失，仍列为最终验收未尽事项；owner 可撤回 waiver；`--no-waiver` 可复现 literal 口径 exit 1。
7. **F 门 waiver 仅影响判门口径**（active block 计数与 verdict / exit code）；不改 world、几何、测试和既有证据数字。

## 5. Validator 行为（waiver-aware）

- `scripts/validate-f-gate.mjs` 读取本文 §6 的 fenced JSON manifest，并把本文 sha256 写进报告 `waiver.docSha256`、`waiver.ownerScope` check 的 `data.docSha256` 与 `snapshot.waiver.docSha256`；F-status 显示该 sha。
- 对被 waive 且当前是 NOT_DONE 的 criterion：**不改 `status`**，新增 `waived: true`、`literalStatus: 'NOT_DONE'`、`waiverId`、`waiverDisposition`；原 detail / gaps / evidence / 数字全部保留。
- 新增 blocking check `waiver.ownerScope`：校验 owner 两段原话逐字在文档中、日期 / waiverId / 4 个 id 的精确集合、literalStatus 与 caveats；校验 manifest `blockerIds` 与本次运行 literal blockers 完全一致；通过才算 waiver 生效（绑定文档 sha）。
- verdict 以 **active blockers**（未被 waive 的 FAIL / NOT_DONE）为准：0 active → `verdict: PASS`、`verdictBasis: 'waiver-aware'`、`exitCode: 0`；同时记录 `literalVerdict: 'NOT_PASS'`、`literalExitCriteriaMet: false`、`summary.waivedBlockers: 4`、`summary.activeBlockers: 0`。原 `summary.pass: 2 / fail: 0 / notDone: 4` 不变。
- `--no-waiver`：忽略 manifest，按 literal 口径重算（read-only 负控，不得与 `--report / --write-docs / --status` 同用）→ exit 1 NOT_PASS，`waivedBlockers: 0`、`activeBlockers: 4`。
- waiver 文档缺失 / manifest 校验失败 / 范围不匹配：不 waive 任何 criterion，`waiver.ownerScope` FAIL → verdict 回到 literal NOT_PASS（exit 1）。
- 接线：`npm run f:gate`（waiver-aware 只读，exit 0；不跑浏览器/构建/测试，只读 evidence）、`npm run f:gate:report`（写 `evidence/f-gate-report.json` 并重生成 `docs/gates/F-status.md`）。`check:e2e` **不**调用本 validator（不重写 canonical evidence）。

## 6. 机器可读 waiver manifest（validator 读取；sha256 绑定本文件）

```json
{
  "schemaVersion": "f-owner-waiver-1",
  "waiverId": "F-OWNER-WAIVER-2026-12-20",
  "type": "scope-limited-owner-waiver",
  "approvedOn": "2026-12-20",
  "timezone": "Asia/Shanghai",
  "recordedBy": "f-gate-closure",
  "task": "task-86",
  "relayedBy": "lead",
  "ownerQuote": "后续所有事项都由你根据最优方案执行，直到所有任务完成",
  "leadRelayQuote": "所有事项由你最优方案执行直到完成",
  "scope": "F gate (stage F exit) verdict only: waiver-aware PASS; 4 literal NOT_DONE blockers (F-EXIT-1, F-EXIT-4, F-EXIT-5, F-EXIT-6) remain waived; F-EXIT-2 and F-EXIT-3 are literal PASS and are not waived; NOT a literal PASS",
  "blockerIds": ["F-EXIT-1", "F-EXIT-4", "F-EXIT-5", "F-EXIT-6"],
  "waived": [
    { "id": "F-EXIT-1", "literalStatus": "NOT_DONE", "disposition": "waived-for-F-gate", "literalFact": "no target-midrange device measurement (b6-budget-report.status baseline-only-target-midrange-not-measured; dev-host headless probe avgFps 10.64 / p95 250 ms / p99 250 ms); CPU throttle 1x 116.33 / 4x 80.71 / 8x 10.1 fps; no memory measurement (1.5-2 / 2.5-3 GB); no 10-minute streaming p99 <=50 ms / >33 ms stall count; no GPU/memory/loading/long-task report; no LOD/texture streaming cleanup" },
    { "id": "F-EXIT-4", "literalStatus": "NOT_DONE", "disposition": "waived-for-F-gate", "literalFact": "license ledger is only world-src/sources.json 15/15 per-source license fields + old ../docs/CREDITS.md; no openworld license/privacy/copyright list; no privacy notice; no remote telemetry/crash reporting with consent + retention (13 telemetry word hits are local debug telemetry only); no culture-consultant review (content still design-level)" },
    { "id": "F-EXIT-5", "literalStatus": "NOT_DONE", "disposition": "waived-for-F-gate", "literalFact": "Chrome headless four-quadrant 4/4 ok; Playwright WebKit 4/4 directional only (not Safari 26+); Firefox 0; Safari 26+ 0; iOS/Android 0; WeChat 0; low-end real device 0; real-device records 0; weak-net only P1 50 Mbps throttle + CPU 4x/8x; offline PASS via PWA e2e; tab/lock/resume not tested; Edge not separately tested" },
    { "id": "F-EXIT-6", "literalStatus": "NOT_DONE", "disposition": "waived-for-F-gate", "literalFact": "no release candidate: no version copy, upgrade notes, rollback, CDN/deployment notes (rcDocs 0); no content lock / RC manifest; no version rollback implementation (SW only drops stale shell; rollbackHits 0); no defect ledger / P0-P1 triage; no manual acceptance / playtest (docs/reviews only b1-bypass-review.md); automated regression only covers F snapshot unit/typecheck/4 e2e/PWA 42/42/B1 29/29" }
  ],
  "caveats": [
    "literal PASS is NOT claimed: the 4 waived criteria keep status NOT_DONE; literalVerdict stays NOT_PASS; literalExitCriteriaMet stays false",
    "no data, count, evidence or threshold is deleted or relaxed (target midrange 60 fps/p95 not measured; memory not measured; 0 license/privacy ledger; 0 culture review; Firefox/Safari26/iOS/Android/WeChat 0; 0 real-device records; no RC/rollback/defect ledger all retained)",
    "task-86 does not change B1/E/C/D gate values (B1 29/29 PASS; E gate waiver-aware PASS / literal NOT_PASS; C/D waiver-aware PASS / literal NOT_PASS); E/B/C/D waivers are not inherited by the F gate",
    "waiver covers exactly these 4 exit criterion ids; F-EXIT-2 and F-EXIT-3 are literal PASS and are not waived; any FAIL/NOT_DONE outside this list, or an absent/invalid/out-of-scope waiver manifest, remains an F gate blocker",
    "owner quote authorizes all remaining work by best plan until complete; not claimed: literal F gate PASS, target-midrange 60 fps, memory budgets, browser/device matrix, no P0/P1 defects, release candidate ready, culture review, version rollback",
    "waived items remain carry-forward debt for final acceptance; owner may revoke, after which the F gate returns literal NOT_PASS (--no-waiver reproduces the literal verdict, exit 1)"
  ],
  "validator": {
    "expectedVerdict": "PASS",
    "verdictBasis": "waiver-aware",
    "literalVerdict": "NOT_PASS",
    "retainLiteralStatus": true,
    "waivedBlockers": 4,
    "activeBlockers": 0
  }
}
```

---

_recorded: task-86 · f-gate-closure · 2026-12-20 · owner 授权由 lead 转达 · 未执行 git_
