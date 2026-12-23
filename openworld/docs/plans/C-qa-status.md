# C QA 自动化与证据健康（C-qa-status · 自动汇总）

> 生成：`node scripts/validate-c-gate.mjs --write-docs` · **2026-12-22T11:55:18.849Z** · 机器可读：`evidence/c-gate-report.json`
> 门禁裁决见 [C-status.md](../gates/C-status.md)；本页是 QA / 证据 / 接线的自动汇总，**不是字面 C 门 signoff**。
> 当前门禁：**C 门 waiver-aware PASS（activeBlockers 0）** · literalVerdict **NOT_PASS** · waiverApplied=true · waivedBlockers=5

## 1. 当前自动化数字（最新快照）

| 项 | 当前结果 | 证据 |
|---|---|---|
| c:slice:e2e | **309/309 PASS**，fail 0，consoleErrors 0 / pageErrors 0 | `evidence/c-slice-e2e.json`（2026-12-22T11:50:57.096Z） |
| check:e2e（含 c:slice:e2e） | **PASS**：CHECK-E2E / camera / b4 npc / c-slice 标记 true/true/true/true；c-slice 309/309 | `evidence/c-gate-check-e2e.log` |
| unit | **1138/1146 PASS**，fail 0 | `evidence/c-npc-unit.log` |
| typecheck | exit 0（日志 0 B） | `evidence/c-npc-typecheck.log` |
| B1 gate | **PASS 29/29** | `evidence/b1-gate-report.json`（2026-12-22T11:53:22.570Z） |
| B6 B gate | **PASS**（literal NOT_PASS）；33 checks = 24 PASS / 5 NOT_DONE waived / 4 ADVISORY | `evidence/b6-b-gate-report.json` |
| 相机 | collision 68700 poses / violations 0；e2e 11/11（288 poses） | `evidence/b6-camera-collision.json`、`evidence/b6-camera-e2e.json` |
| 全路线往返 | 535693 tick，fallRespawns 0，stuck false | `evidence/b-full-route-walk-extras.json` |
| 4 象限 smoke | 4/4 ok；throttle=null | `test-results/p0-matrix-a-check.json`（2026-12-22T11:49:18.748Z） |
| portal coverage | 4/20 audited；16 unaudited | `world-src/route-audit/portals-coverage.json` |
| reload 检查 | 23/23 PASS | `evidence/c-slice-e2e.json` |
| task-73 c-map-keybinds | **PASS**：e2e 309/309（+36）；unit 1138/1146（+17）；appTs b1f8af930114 | `evidence/c-map-keybinds-integration.json` |
| task-74 animationState（独立） | **87/87** 独立单测；未进 test:unit；未接 app | `evidence/c-gate-animation-state-unit.log` |
| C 门 verdict | **PASS**（waiver-aware）· literalVerdict **NOT_PASS** · waivedBlockers 5 / activeBlockers 0 | `evidence/c-gate-report.json` |

## 2. 本轮接线（task-71）

- `scripts/check-e2e.mjs`：在 b4 npc e2e 之后运行 `tests/c-slice-e2e.mjs` → runs=true，afterB4Npc=true。
- `package.json`：`c:slice:e2e`="node tests/c-slice-e2e.mjs"；`c:gate`="node scripts/validate-c-gate.mjs"；`c:gate:report`="node scripts/validate-c-gate.mjs --report evidence/c-gate-report.json --write-docs"。
- `scripts/validate-c-gate.mjs`：只读汇总 10 条 C 退出门 + evidence health + wiring；task-72 起 **waiver-aware**（读 `docs/gates/C-owner-waiver-2026-12-20.md`；`--no-waiver` literal 负控 exit 1）。
- `docs/gates/C-status.md` 与 `docs/plans/C-qa-status.md`：由 `npm run c:gate:report` 重生成。
- 最新 check:e2e 日志：`evidence/c-gate-check-e2e.log`（c-slice 309/309）；`npm run c:gate:report` 写 `evidence/c-gate-report.json`。

## 3. Owner scope waiver（task-72）

- **owner 原话**：`允许进入 D`（2026-12-20 · Asia/Shanghai；relayedBy lead；task-72）
- **waiver id**：`C-OWNER-WAIVER-2026-12-20` · **文档**：`docs/gates/C-owner-waiver-2026-12-20.md` · **docSha256** `1d15590d30f4711f37b41b4a59d4b969af123f3056c49f3c14c2ad95344a798f`（10015 B）· schema `c-owner-waiver-1`
- **applied**=true；appliedTo=C-EXIT-1、C-EXIT-3a、C-EXIT-4、C-EXIT-5、C-EXIT-7；waivedBlockers=5；activeBlockers=0；literalVerdict=NOT_PASS；literalExitCriteriaMet=false
- **waiver.ownerScope check**：**PASS** — owner quote verified verbatim (2026-12-20); 5/5 declared criteria waived: C-EXIT-1, C-EXIT-3a, C-EXIT-4, C-EXIT-5, C-EXIT-7; literal statuses retained NOT_DONE; 6 caveats recorded; doc sha256 1d15590d30f4711f…; manifest c-owner-waiver-1; scope-limited: literalVerdict NOT_PASS
- **caveats（6 条）**：literal PASS not claimed；5 个 waived 项 status 仍 NOT_DONE；原数字 / 证据全部保留；只 waive 这 5 项；B1 / B gate 逻辑未改（task-73 仅 amend appTs）；waived 项仍是 carry-forward debt；owner 撤回后回 literal NOT_PASS。
- **负控**：`node scripts/validate-c-gate.mjs --no-waiver` → exit 1，literalVerdict NOT_PASS，waivedBlockers 0 / activeBlockers 5（只读，不写文件）。
- **放行**：owner 原话「允许进入 D」→ 按 waiver-aware PASS 进入 D 阶段；**不是字面 C 门 PASS / 不是 C 阶段范围全部完成**。

## 4. 证据健康（integrity / freshness）

汇总：**12 PASS / 8 WARN / 0 FAIL**（20 项）。WARN = 未达标 / 未测 / 时点差异，不直接改变 exit criteria。

| 检查 | 状态 | 详情 |
|---|---|---|
| `ev.cslice.result` | **PASS** | c-slice-e2e.json: ok=true; 309/309 PASS, fail 0; consoleErrors 0, pageErrors 0; generatedAt 2026-12-22T11:50:57.096Z; sha256 8777fef8f76e54ff |
| `ev.cslice.log` | **PASS** | 最新 c-slice 日志 evidence/c-slice-e2e.log: PASS 309/309 checks; 其它日志 evidence/c-npc-c-slice-e2e.log 309/309; log mtime 2026-12-22T11:50:57.491Z ≥ json generatedAt |
| `ev.cslice.freshness` | **PASS** | c-slice-e2e generatedAt 2026-12-22T11:50:57.096Z >= 最新输入 mtime 2026-12-22T11:48:28.020Z (tests/c-slice-e2e.mjs) |
| `ev.cslice.binding` | **WARN** | c-slice-e2e.json 无 binding/snapshot 字段（只有 generatedAt/base）— 时间序 + task-73 c-map-keybinds-integration 的 app/test sha 绑定佐证 (cmapOk=true)；建议 e2e 报告内嵌 app/world/test sha256（C-EXIT-7 剩余项） |
| `ev.cnpcwire.codeHashes` | **WARN** | task-70 历史快照: c-npc-wire.json code inputs 1/7 hash 匹配当前; mismatch: src/ui/gameplayController.ts, src/game/app.ts, src/ui/gameplayUi.ts, src/core/saveService.ts, tests/unit/npcScheduleWire.test.mjs, tests/c-slice-e2e.mjs → 已由 task-73 c-map-keybinds-integration 最新快照覆盖（ev.latestsnapshot.cmap）；c-npc-wire.json 未重写，不作为当前绑定; 非代码时点文件 stale 2（package.json, README.md）; evidence 时点输出 stale 6（evidence/c-slice-e2e.json, evidence/c-npc-c-slice-e2e.log, evidence/c-npc-unit.log, evidence/c-npc-check-e2e.log, evidence/b1-arc-reparam.json, evidence/b1-gate-report.json；task-71/73 重跑刷新，属时点记录） |
| `ev.b1gate.snapshot` | **PASS** | b1 gate PASS 29/29 PASS; snapshot 13/13 当前; ledger.inputs.final.appTsSha256 b1f8af930114 == app.ts; world 4997064cd74b8e0d |
| `ev.latestsnapshot.cmap` | **PASS** | c-map-keybinds-integration.json (task-73): appTsSha256 b1f8af930114 == app.ts; files 11/11 + evidence 22/22 当前; unit 1138/1146 == log 1138/1146; e2e 309/309 == 309/309; b1 PASS 29/29 report/ledger sha 当前; generatedAt 2026-12-22T11:55:18.677Z |
| `ev.animation.state` | **WARN** | task-74 animationState: src/game/animationState.ts + tests/unit/animationState.test.mjs present=true; standalone 87/87 (c-gate-animation-state-unit.log); in test:unit=true → npm run test:unit 1146 不含它; 未接 app；docs/plans/C-animation-state.md |
| `ev.b6gate.snapshot` | **PASS** | b6-b-gate-report: PASS (literal NOT_PASS); 33 checks = 24 PASS / 5 NOT_DONE waived / 4 ADVISORY; snapshot 12/12 当前; waived: exit.portals, exit.bridges, exit.midrange, scope.b3, scope.b4; generatedAt 2026-12-22T11:54:35.492Z |
| `ev.b6budget` | **WARN** | b6-budget-report.status=baseline-only-target-midrange-not-measured; gaps 5 条: target midrange device walk not measured (literal B gate exit clause NOT_DONE; waived for the B gate only by B6-OWNER-WAIVER-2026-12-20 — still not a target-device measurement) \| target-device frame pacing (1080p 60 fps, p95 <= 16.7 ms) not measured; probe endState.perf is headless and not an acceptance \| first playable set / transfer / memory budgets not measured in B6 \| B2 stairs collision is 1.4323x over its contract budget (D-04 waiver, NOT a budget PASS) \| B1 G4 visual 13-col disclosure: 6 high / 1 zone at cross-leg shoulder overlap (walkable band 0 flagged) |
| `ev.camera.binding` | **PASS** | camera collision 68700 poses / 26718 blocked / 0 violations / squeezed 9; e2e 11/11 (24 samples, 288 poses, 0 violations); world binding 当前 4997064cd74b8e0d |
| `ev.b4npc.binding` | **PASS** | b4-npc-e2e 34/34; binding.appTsSha256 b1f8af930114 == app.ts; worldContentHash 4997064cd74b8e0d |
| `ev.unit.log` | **PASS** | c-npc-unit.log: tests 1146 / pass 1138 / fail 0; test:unit 含 npcScheduleWire + npcSchedule + cMapKeybinds: true; log mtime 2026-12-22T11:55:17.019Z >= 最新 src mtime |
| `ev.typecheck.log` | **WARN** | typecheck 日志 evidence/c-npc-typecheck.log: 0 B; mtime 2026-12-21T07:27:04.196Z; c-npc-wire.typecheck.exit=0 |
| `ev.checke2e.log` | **PASS** | 最新 check:e2e 日志 evidence/c-gate-check-e2e.log: CHECK-E2E: PASS=true, B6 CAMERA E2E: PASS=true, B4 NPC E2E: PASS=true, C-SLICE-E2E: PASS=true (309/309); smoke 4/4 (p0-matrix-a-check.json 2026-12-22T11:49:18.748Z); log mtime 2026-12-22T11:50:57.491Z |
| `ev.wiring` | **PASS** | check:e2e -> tests/c-slice-e2e.mjs: true (after b4 npc: true); package c:slice:e2e="node tests/c-slice-e2e.mjs"; c:gate="node scripts/validate-c-gate.mjs"; c:gate:report="node scripts/validate-c-gate.mjs --report evidence/c-gate-report.json --write-docs" |
| `ev.qa.matrix` | **WARN** | C QA 矩阵未重跑: 当前 4 象限 smoke 4/4（p0-matrix-a-check.json 2026-12-22T11:49:18.748Z）; throttle=null; p1-webkit 2026-12-19T06:49:20.180Z, p1-cpu-throttle 2026-12-19T06:49:55.830Z 仍是 A 阶段旧证据 (< c-slice-e2e generatedAt) |
| `ev.qa.baseline` | **WARN** | baselines/ 只有 a/（A 阶段 12 张人工基线）; evidence/c-*.png 19 张未进 baseline; 无自动 diff |
| `ev.qa.playtest` | **WARN** | 未找到 C 阶段 20 分钟新人试玩记录; docs/reviews 现有: docs/reviews/b1-bypass-review.md |
| `waiver.ownerScope` | **PASS** | owner quote verified verbatim (2026-12-20); 5/5 declared criteria waived: C-EXIT-1, C-EXIT-3a, C-EXIT-4, C-EXIT-5, C-EXIT-7; literal statuses retained NOT_DONE; 6 caveats recorded; doc sha256 1d15590d30f4711f…; manifest c-owner-waiver-1; scope-limited: literalVerdict NOT_PASS |

## 5. 当前快照 hash / 版本

| 对象 | sha256 | bytes | 时间 |
|---|---|---|---|
| `src/game/app.ts` | `b1f8af930114bc6b…` | 342888 | 2026-12-21T23:57:30.077Z |
| `public/data/world.v2.json` | `e3bb50e0d4cd0036…` | 818912 | 2026-12-22T10:40:22.864Z |
| `tests/c-slice-e2e.mjs` | `b7dd8a190fbd6d55…` | 113355 | 2026-12-22T11:48:28.020Z |
| `package.json` | `600395272ad417f0…` | 10888 | 2026-12-21T07:01:46.445Z |
| `scripts/check-e2e.mjs` | `0a3af431f5129b3b…` | 3436 | 2026-12-20T01:08:22.075Z |
| `scripts/validate-c-gate.mjs` | `62634eb10bdcaaa3…` | 95807 | 2026-12-21T07:39:09.613Z |

| evidence | generatedAt | sha256 (16) | bytes |
|---|---|---|---|
| cSliceE2e | 2026-12-22T11:50:57.096Z | `8777fef8f76e54ff…` | 59026 |
| cMapIntegration | 2026-12-22T11:55:18.677Z | `094deec8d03bda5f…` | 13978 |
| cNpcWire | 2026-12-20T01:02:14.171Z | `10f47776c372527c…` | 8768 |
| b1Gate | 2026-12-22T11:53:22.570Z | `6e7e5abc471e5b11…` | 52838 |
| b1Ledger | 2026-12-22T11:30:09.308Z | `a3934a815d70e666…` | 139505 |
| b6Gate | 2026-12-22T11:54:35.492Z | `6fe3a625af0d0751…` | 66383 |
| b6Budget | 2026-12-22T11:54:35.466Z | `560368760269b390…` | 7833 |
| cameraSweep | 2026-12-22T11:53:31.515Z | `d36d42ea922614cd…` | 8565 |
| cameraE2e | 2026-12-22T11:50:00.881Z | `d060f7e0c41224c7…` | 8077 |
| b4NpcE2e | 2026-12-22T11:50:15.560Z | `40b5bf5fe0db4bcd…` | 58702 |
| owner waiver doc | 2026-12-20 | `1d15590d30f4711f…` | 10015 |

## 6. 未达标 / 未测项（诚实保留，不因本轮自动化消失）

C 门 literal blockers（NOT_DONE）：**C-EXIT-1、C-EXIT-3a、C-EXIT-4、C-EXIT-5、C-EXIT-7**。task-72 owner waiver 将其记 **waived**（activeBlockers 0 → waiver-aware PASS）；**literalVerdict 仍 NOT_PASS**，下列缺口原样保留。

- **C-EXIT-1 · NOT_DONE · waived**：≥1 名未参与开发者 20 分钟试玩（建议 3+）；认出泰山 / 红门街市与「愿意再走」的记录；卡点原话 / 问题清单 → docs/reviews/C-playtest.md 或 C gate 报告
- **C-EXIT-3a · NOT_DONE · waived**：16/20 未审，含 C 切片红门宫 3 侧门（Portal_WestCourtGate / Portal_EastCourtGate / Portal_YuanjunHall）；「旧模型不穿模」无专项穿模 / 接缝审计或同机位对照；B 门 exit.portals 的 owner waiver 不是 C 门验收
- **C-EXIT-4 · NOT_DONE · waived**：目标中端机 1080p 标准档 60 fps、p95 ≤16.7 ms 实测缺失；现有数字只是 dev host / headless Chromium / 1440×900 的 baseline candidate，不是目标机验收
- **C-EXIT-5 · NOT_DONE · waived**：目标：冷启动 ≤10 s、热缓存 ≤3 s（50 Mbps）；首包压缩字节 ≤15–20 MB；初始 JS ≤2–3 MB gzip；流式 p99 ≤50 ms；每 10 分钟 >33 ms 卡顿 0；内存标准档 ≤1.5–2 GB / 高画质 ≤2.5–3 GB
- **C-EXIT-7 · NOT_DONE · waived**：人工验收 / 试玩记录（含 C-EXIT-1）：0 条；C QA 矩阵：限速 / WebKit / 弱算力未在当前 C 快照重跑（p1-webkit / p1-cpu-throttle 仍是 2026-12-19T06:49Z 旧证据；当前 4 象限 smoke 4/4 但 throttle=null）；C 截图基线：未建（baselines/ 只有 a/；19 张 C evidence 截图未进 baseline、无自动 diff）；c-slice-e2e.json 未内嵌 app / world / test hash 绑定（仅有 generatedAt）；音频无听感验收记录

PASS 项的限定：

- **C-EXIT-2**：无真人 20 分钟试玩与对抗性 fuzz；dialogue.cancel 仅单测；浏览器 e2e 只测正常离开；对话结束需点一下画面重新取得 pointer lock（有提示，非软锁）
- **C-EXIT-3b**：waiver-aware 口径：B2 literalPass=false；Q-09 literal 89/89；Q-05 ground self-local hits 79；D-04 stairs collision 1.4323× 预算（waived）；B 门 waiver 不是 C 门验收
- **C-EXIT-3c**：同 3b 的 waiver 口径（B2 literalPass=false；Q-05 hits 79）；B 门 waiver 不是 C 门验收
- **C-EXIT-3d**：只覆盖 collider-proxy 阻挡层；单射线 + 0.22 m 碰撞半径；离线是采样不是连续证书；不覆盖纯视觉几何 / 近平面裁剪
- **C-EXIT-6**：只有 localStorage 单槽 shuyou-ts.save.v1；无 IndexedDB / 备份 / 导出导入 / 跨版本迁移；旧 v1 档只恢复 flags / stamps / inventory / quests 四字段（C-slice-integration.md:215）

C 阶段范围仍未达标 / 未测（08:51 审计 §3–§4；NPC 日程按 task-70、地图 / 键位按 task-73、动画核心按 task-74 更新）：

- 内容 · hero 内景 0 / 3–5 家：world.v2 80 cells 属 3 条既有 route，无 interior cell / 内景资产 / 门后独立加载。
- 内容 · NPC 6–10 个（有职业与动作）：只有 1 个 NPC 日程摊主（NpcRuntime marker / HUD，无可见 NPC 模型 / 动画 / 多 NPC）。
- 内容 · 灯笼 / 蒸汽 / 火炉 / 摊位动态对象：仅 v3 静态几何，无动态仿真 / 动画。
- 内容 · 十八盘 hero 挡墙 + 回望视点：无回望视点数据 / 截图 / 测试。
- 内容 · 旧模型不穿模：无专项穿模 / 接缝审计或同机位对照。
- 角色 · 旧站 v2 角色 / 动画许可与来源：未接入；无许可 / 来源审查记录。
- 角色 · 动画状态机核心已交付但未接 app（task-74：src/game/animationState.ts + 87 独立单测，未进 test:unit）；AnimationGroup / 音频接入、脚部 IK、脚步 / 落地音仍未做。
- 角色 · 第一 / 第三人称切换不跳变：直接切，无 blend。
- 状态与 UI · 地图 / 键位基础已交付（task-73：26 站路线地图 + 11 动作键位重映射，e2e 36 + 单测 17）；仍无任务标记、地形底图、缩放平移、点击站传送、移动键重绑、手柄、组合键。
- 呈现与声音 · 环境声 / 脚步 / 牌坊庙前声景、相机反馈：仅 2 条程序化 drone + 8 cue；无位置声景 / 听感验收 / 镜头反馈。
- 玩法 · 正式内容：3 quests / 3 dialogues / 8 interactions / 6 items / 6 codex / 2 stamps / 2 shops 全部 designLevel:true；不是正式「一日登顶」章节。
- QA · C QA 矩阵（限速 + WebKit + 弱算力）：仅 4 象限 smoke 4/4；p1-webkit / p1-cpu-throttle 仍是 A 阶段旧证据（2026-12-19T06:49Z）。
- QA · C 截图基线：baselines/ 只有 a/；C evidence 截图未进 baseline，无自动 diff。
- QA · ≥20 分钟新人试玩：无记录（同 C-EXIT-1）。
- QA · 门洞全量审计：4/20 audited；红门宫 3 侧门未审（同 C-EXIT-3a）。
- QA · 生产 surface 探针：test-results/a-prod-surface.json（00:34 旧构建，apiPresent=false / windowKeys=[]）未在 C 构建重跑。

## 7. 本轮订正的旧引用 / 日志

- `evidence/c-slice-e2e.json` 与最新 c-slice 日志 `evidence/c-slice-e2e.log` 均为 **309/309**（旧审计 233/233）；其它 c-slice 日志计数见 `ev.cslice.log`。
- `evidence/c-weather-c-slice-e2e.log`（233/233）与 `c-weather-visual.json` 等是 08:49 前后的历史基线，不代表当前；以本报告为准。
- 旧 `docs/gates/C-status.md` 中的 233/471、未接入 check:e2e、NPC 日程未接 app 等陈述已被本页/README 更新。
- `evidence/b6-b-gate-report.json`：snapshot 已按当前快照刷新（0 stale）。
- 历史 plan 文档（C-weather-visual.md 等）内的 233/471 是当时基线数字；不是当前快照。
- task-72：新增 `docs/gates/C-owner-waiver-2026-12-20.md`（owner 原话「允许进入 D」；doc sha256 `1d15590d30f4711f…`）；5 个 literal NOT_DONE 记 waived → waiver-aware PASS（exit 0），literalVerdict 仍 NOT_PASS；`--no-waiver` → exit 1。

## 8. 复现 / 刷新命令

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
npm run check:e2e        # smoke + probe-state + b6 camera + b4 npc + c:slice:e2e -> evidence/c-gate-check-e2e.log
npm run c:slice:e2e      # 单独重跑 309 条（需要 :4180 dev server）
npm run c:gate           # waiver-aware：exit 0=PASS（当前）；--no-waiver -> literal NOT_PASS exit 1
node scripts/validate-c-gate.mjs --no-waiver   # literal 负控（只读，不写文件）
npm run c:gate:report    # 写 evidence/c-gate-report.json + 重生成 C-status / C-qa-status
node scripts/validate-b-gate.mjs --report evidence/b6-b-gate-report.json --budget evidence/b6-budget-report.json  # 刷新 B 报告 snapshot
```

_生成：scripts/validate-c-gate.mjs · 2026-12-22T11:55:18.849Z · 不要手改；重跑 npm run c:gate:report。_
