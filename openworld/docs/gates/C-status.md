# 阶段 C 门禁状态（C-status · 自动汇总）

> 生成：`node scripts/validate-c-gate.mjs --write-docs` · **2026-12-22T11:55:18.849Z** · 机器可读：`evidence/c-gate-report.json`
> 对照：`docs/development-plan.md` 阶段 C（L137–148）· §4 量化门禁（L179–190）· 快照：app.ts `b1f8af930114` · world `4997064cd74b8e0d` / `e3bb50e0d4cd`
> 性质：**由 validate-c-gate.mjs 自动汇总的状态报告，不是字面 C 门 signoff，不修改源码 / 数据 / 既有 evidence。** 旧 08:51 审计的过时数字（233 / 471 / 未接入 check:e2e）已由本页取代；5 个 NOT_DONE 的原数字与缺口原样保留。

## 0. 总裁决

**C 门 waiver-aware PASS**（`verdict: PASS` / `verdictBasis: waiver-aware`）— 10 项退出条款：**5 PASS / 0 FAIL / 5 NOT_DONE（waived 5）**；**activeBlockers = 0**。

**literalVerdict = NOT_PASS；literalExitCriteriaMet = false。** 5 个 waived 项的 `status` 仍为 **NOT_DONE**（**waived**），原数字 / 证据 / 缺口保留；**这不是字面 C 门 PASS**。

| 判定 | 条款 |
|---|---|
| PASS | C-EXIT-2、C-EXIT-3b、C-EXIT-3c、C-EXIT-3d、C-EXIT-6 |
| FAIL | — |
| NOT_DONE（waived 5） | C-EXIT-1、C-EXIT-3a、C-EXIT-4、C-EXIT-5、C-EXIT-7 |

按 `development-plan.md:148`「只有通过此门，才允许批量铺全线内容」：owner 已以原话 **「允许进入 D」** 批准 scope-limited waiver → **activeBlockers 0，可进入 D 阶段**。这是 **waiver-aware 放行**，不是字面 C 门 PASS；5 个 waived 项的原始缺口仍是 carry-forward debt。

### Owner scope waiver（task-72）

- **owner 原话**：`允许进入 D` · 2026-12-20 · Asia/Shanghai · relayedBy lead · task-72
- **waiver id**：`C-OWNER-WAIVER-2026-12-20` · **文档**：`docs/gates/C-owner-waiver-2026-12-20.md` · **docSha256** `1d15590d30f4711f37b41b4a59d4b969af123f3056c49f3c14c2ad95344a798f`（10015 B）· schema `c-owner-waiver-1`
- **applied**=true；appliedTo=C-EXIT-1、C-EXIT-3a、C-EXIT-4、C-EXIT-5、C-EXIT-7；waivedBlockers=5；activeBlockers=0；literalVerdict=NOT_PASS
- caveats：6 条 — literal PASS not claimed；原数字保留；只 waive 这 5 项；B1 / B gate 逻辑未改（task-73 仅 amend appTs）；carry-forward debt；`--no-waiver` 复现 literal exit 1。详见 `docs/gates/C-owner-waiver-2026-12-20.md`。

## 1. C 门退出条件逐项判定（development-plan.md:148）

| 编号 | 退出条款 | 判定 | 当前快照证据 | 限定 / 缺口 |
|---|---|---|---|---|
| C-EXIT-1 | 未参与开发的人可在 20 分钟试玩中认出泰山 / 红门街市并愿意再走 | **NOT_DONE** · **waived** | 全仓无 C 阶段 20 分钟新人试玩记录（docs/reviews 仅 b1-bypass-review.md） | ≥1 名未参与开发者 20 分钟试玩（建议 3+）；认出泰山 / 红门街市与「愿意再走」的记录；卡点原话 / 问题清单 → docs/reviews/C-playtest.md 或 C gate 报告 |
| C-EXIT-2 | 无软锁 | **PASS** | c:slice:e2e 309/309 PASS，consoleErrors 0 / pageErrors 0；5 条软锁相关退出/恢复检查 PASS；B6 全路线连续往返 535693 tick，0 fall / 0 stuck | 无真人 20 分钟试玩与对抗性 fuzz；dialogue.cancel 仅单测；浏览器 e2e 只测正常离开；对话结束需点一下画面重新取得 pointer lock（有提示，非软锁） |
| C-EXIT-3a | 门洞问题 0 | **NOT_DONE** · **waived** | 4/20 source portal objects audited（4 街段门户有 clearanceS 双向走通）；16 unaudited（含红门宫 3 侧门 Portal_WestCourtGate / Portal_EastCourtGate / Portal_YuanjunHall）；「旧模型不穿模」无专项断言 | 16/20 未审，含 C 切片红门宫 3 侧门（Portal_WestCourtGate / Portal_EastCourtGate / Portal_YuanjunHall）；「旧模型不穿模」无专项穿模 / 接缝审计或同机位对照；B 门 exit.portals 的 owner waiver 不是 C 门验收 |
| C-EXIT-3b | 台阶问题 0 | **PASS** | B6 exit.stairs PASS；3/3 段楼梯双向走过；6249/1,633 级保留；B1 stairs.qa PASS；B2 Q-07 riseMax 0.18 ≤0.2，runMin 0.32 ≥0.3 | waiver-aware 口径：B2 literalPass=false；Q-09 literal 89/89；Q-05 ground self-local hits 79；D-04 stairs collision 1.4323× 预算（waived）；B 门 waiver 不是 C 门验收 |
| C-EXIT-3c | 栏杆问题 0 | **PASS** | B6 exit.rails PASS：B2 Q-09 stairsRail push pass（横向 0.172 m ≤ 0.5）；Q-08 truth table；streetSolid push pass | 同 3b 的 waiver 口径（B2 literalPass=false；Q-05 hits 79）；B 门 waiver 不是 C 门验收 |
| C-EXIT-3d | 镜头问题 0 | **PASS** | b6-camera-collision：68700 poses / 26718 blocked / violations 0 / squeezed 9；b6-camera-e2e 11/11，24 样本 288 poses，violations 0 | 只覆盖 collider-proxy 阻挡层；单射线 + 0.22 m 碰撞半径；离线是采样不是连续证书；不覆盖纯视觉几何 / 近平面裁剪 |
| C-EXIT-4 | 目标中端机 1080p 标准档 60 fps、p95 ≤16.7 ms | **NOT_DONE** · **waived** | 无目标中端机 1080p / 60 fps / p95 ≤16.7 ms 测量；b6-budget-report.status = baseline-only-target-midrange-not-measured；B6 exit.midrange = NOT_DONE | 目标中端机 1080p 标准档 60 fps、p95 ≤16.7 ms 实测缺失；现有数字只是 dev host / headless Chromium / 1440×900 的 baseline candidate，不是目标机验收 |
| C-EXIT-5 | 首包 / 首可操作时间 / 流式卡顿达标 | **NOT_DONE** · **waived** | 无 C 构建 network trace / cold+warm 首可操作 / 50 Mbps / p99 ≤50 ms / 每 10 分钟 >33 ms 卡顿 0 / 内存测量；b6-budget-report.gaps 明写 first playable set / transfer / memory budgets not measured | 目标：冷启动 ≤10 s、热缓存 ≤3 s（50 Mbps）；首包压缩字节 ≤15–20 MB；初始 JS ≤2–3 MB gzip；流式 p99 ≤50 ms；每 10 分钟 >33 ms 卡顿 0；内存标准档 ≤1.5–2 GB / 高画质 ≤2.5–3 GB |
| C-EXIT-6 | 存档继续正确 | **PASS** | c:slice:e2e 的 23 条 reload 检查全 PASS（reload.* + extend.reload.* + npc.reload.*）：位置 / 印章 / 不重复发奖 / 时间天气 / 钱包 / 商店库存 / NPC 日程 / HUD 等 | 只有 localStorage 单槽 shuyou-ts.save.v1；无 IndexedDB / 备份 / 导出导入 / 跨版本迁移；旧 v1 档只恢复 flags / stamps / inventory / quests 四字段（C-slice-integration.md:215） |
| C-EXIT-7 | 所有已完成功能均有自动化或人工验收记录 | **NOT_DONE** · **waived** | 本轮已补：c:slice:e2e 已接入 check:e2e、validate-c-gate.mjs + npm run c:gate / c:gate:report、C-status / C-qa-status 自动汇总、task-73 map/keybind 增量（e2e +36 / 单测 +17）。仍缺：人工验收 / 试玩、C QA 矩阵重跑、C 截图基线、e2e snapshot hash 绑定。 | 人工验收 / 试玩记录（含 C-EXIT-1）：0 条；C QA 矩阵：限速 / WebKit / 弱算力未在当前 C 快照重跑（p1-webkit / p1-cpu-throttle 仍是 2026-12-19T06:49Z 旧证据；当前 4 象限 smoke 4/4 但 throttle=null）；C 截图基线：未建（baselines/ 只有 a/；19 张 C evidence 截图未进 baseline、无自动 diff）；c-slice-e2e.json 未内嵌 app / world / test hash 绑定（仅有 generatedAt）；音频无听感验收记录 |

### PASS 项的限定（不可读成「0 缺陷」）

- **C-EXIT-2**：无真人 20 分钟试玩与对抗性 fuzz；dialogue.cancel 仅单测；浏览器 e2e 只测正常离开；对话结束需点一下画面重新取得 pointer lock（有提示，非软锁）
- **C-EXIT-3b**：waiver-aware 口径：B2 literalPass=false；Q-09 literal 89/89；Q-05 ground self-local hits 79；D-04 stairs collision 1.4323× 预算（waived）；B 门 waiver 不是 C 门验收
- **C-EXIT-3c**：同 3b 的 waiver 口径（B2 literalPass=false；Q-05 hits 79）；B 门 waiver 不是 C 门验收
- **C-EXIT-3d**：只覆盖 collider-proxy 阻挡层；单射线 + 0.22 m 碰撞半径；离线是采样不是连续证书；不覆盖纯视觉几何 / 近平面裁剪
- **C-EXIT-6**：只有 localStorage 单槽 shuyou-ts.save.v1；无 IndexedDB / 备份 / 导出导入 / 跨版本迁移；旧 v1 档只恢复 flags / stamps / inventory / quests 四字段（C-slice-integration.md:215）

## 2. waived NOT_DONE 项详情（literal 缺口原样保留）

### C-EXIT-1 · NOT_DONE · waived — 未参与开发的人可在 20 分钟试玩中认出泰山 / 红门街市并愿意再走

- **证据**：未找到 C 阶段 20 分钟新人试玩记录：docs/reviews 只有 docs/reviews/b1-bypass-review.md；无参与者、时长、原话、问题清单、意愿记录。
- **缺口**：
  - ≥1 名未参与开发者 20 分钟试玩（建议 3+）
  - 认出泰山 / 红门街市与「愿意再走」的记录
  - 卡点原话 / 问题清单 → docs/reviews/C-playtest.md 或 C gate 报告

### C-EXIT-3a · NOT_DONE · waived — 门洞问题 0

- **证据**：portal coverage: 4/20 source portal objects audited；16 unaudited（含 C 切片红门宫侧门 Portal_WestCourtGate / Portal_EastCourtGate / Portal_YuanjunHall 等）；portalCoverageGateStatus=NOT_DONE。4 个 audited 街段门户：hongmen-arch、kongzi-denglinchu-fang、tianjie-fang、yitianmen-fang。
- **缺口**：
  - 16/20 未审，含 C 切片红门宫 3 侧门（Portal_WestCourtGate / Portal_EastCourtGate / Portal_YuanjunHall）
  - 「旧模型不穿模」无专项穿模 / 接缝审计或同机位对照
  - B 门 exit.portals 的 owner waiver 不是 C 门验收

### C-EXIT-4 · NOT_DONE · waived — 目标中端机 1080p 标准档 60 fps、p95 ≤16.7 ms

- **证据**：没有目标中端机 1080p / 60 fps / p95 ≤16.7 ms 的测量。b6-budget-report.status=baseline-only-target-midrange-not-measured（basis 明写 NOT a target midrange device measurement）。仅有 dev host（Intel Core Ultra X7 358H / 16 逻辑核 / 31.5 GB / headless Chromium，1440×900 非 1080p）数字：street/standard: 113.28 fps, p95 8.5 ms, droppedTicks 3; street/high: 109.22 fps, p95 8.5 ms, droppedTicks 21; stairs/standard: 105.9 fps, p95 8.5 ms, droppedTicks 12; stairs/high: 110.16 fps, p95 8.5 ms, droppedTicks 6。B 门 waiver 不改变 literal NOT_DONE，也不是 C 门验收。
- **缺口**：
  - 目标中端机 1080p 标准档 60 fps、p95 ≤16.7 ms 实测缺失
  - 现有数字只是 dev host / headless Chromium / 1440×900 的 baseline candidate，不是目标机验收

### C-EXIT-5 · NOT_DONE · waived — 首包 / 首可操作时间 / 流式卡顿达标

- **证据**：无 C 构建的 network/timing 测量：firstPlayable 候选证据文件 0 个；b6-budget-report.gaps 明写 first playable set / transfer / memory budgets not measured；无 network trace、无 cold/warm 首可操作、无 50 Mbps 限速、无 p99 ≤50 ms、无「每 10 分钟 >33 ms 卡顿 0」、无内存数字。b6-budget-report.streaming 只有 end-state counters（stalls 0）— 不是时延测量。旧 P0 数字不适用于当前 C 构建。
- **缺口**：
  - 目标：冷启动 ≤10 s、热缓存 ≤3 s（50 Mbps）
  - 首包压缩字节 ≤15–20 MB；初始 JS ≤2–3 MB gzip
  - 流式 p99 ≤50 ms；每 10 分钟 >33 ms 卡顿 0；内存标准档 ≤1.5–2 GB / 高画质 ≤2.5–3 GB

### C-EXIT-7 · NOT_DONE · waived — 所有已完成功能均有自动化或人工验收记录

- **证据**：本轮已补：c:slice:e2e 已接入 check:e2e、validate-c-gate.mjs + npm run c:gate / c:gate:report、C-status / C-qa-status 自动汇总、task-73 map/keybind 增量（e2e +36 / 单测 +17）；最新 c-slice 日志 309/309。仍缺：人工验收 / 试玩记录（含 C-EXIT-1）：0 条；C QA 矩阵：限速 / WebKit / 弱算力未在当前 C 快照重跑（p1-webkit / p1-cpu-throttle 仍是 2026-12-19T06:49Z 旧证据；当前 4 象限 smoke 4/4 但 throttle=null）；C 截图基线：未建（baselines/ 只有 a/；19 张 C evidence 截图未进 baseline、无自动 diff）；c-slice-e2e.json 未内嵌 app / world / test hash 绑定（仅有 generatedAt）；音频无听感验收记录。
- **缺口**：
  - 人工验收 / 试玩记录（含 C-EXIT-1）：0 条
  - C QA 矩阵：限速 / WebKit / 弱算力未在当前 C 快照重跑（p1-webkit / p1-cpu-throttle 仍是 2026-12-19T06:49Z 旧证据；当前 4 象限 smoke 4/4 但 throttle=null）
  - C 截图基线：未建（baselines/ 只有 a/；19 张 C evidence 截图未进 baseline、无自动 diff）
  - c-slice-e2e.json 未内嵌 app / world / test hash 绑定（仅有 generatedAt）
  - 音频无听感验收记录

## 3. 本轮更新（相对 2026-12-20 08:51 审计）

- c:slice:e2e: 233/233 → 309/309（task-70 +39 npc.* / npcSchedule；task-73 +36 map / keybind）；最新 c-slice 日志 evidence/c-slice-e2e.log 为 309/309。check:e2e 在 b4 npc e2e 之后运行 c:slice:e2e。
- unit: 471/471 → 1138/1146（+npcSchedule 55 + npcScheduleWire 11 + cMapKeybinds 17；task-74 animationState 87 条独立单测未进 test:unit）；typecheck 0；B1 gate 29/29（task-73 app.ts 绑定 amend 91ba…）。
- NPC 日程基础已接 app（task-70）：TimeWeather tick → tickNpcSchedules → HUD #gp-npc-activity / npc marker 染色 / SaveStateV1.npcSchedule；e2e 39 条 + 单测 11。
- task-73 c-map-keybinds：26 站路线地图 + 11 动作键位重映射（settings 持久化）已接 app；app.ts a8fd→91ba…；B1 ledger/gate 同步 amend 29/29；B 门 waiver 结论不变。
- task-74 c-animation-sm：新增 src/game/animationState.ts 纯核心 + animationState.test.mjs 87 独立单测（未接 app / 未进 test:unit）；app.ts hash 不变。
- scripts/validate-c-gate.mjs：只读汇总 10 条 C 退出门 + evidence health + wiring；task-72 起 waiver-aware（读 C-owner-waiver-2026-12-20.md；--no-waiver 负控）；npm run c:gate / c:gate:report。
- B 门存档报告 snapshot 已刷新到当前（0 stale）；B6 仍为 waiver-aware PASS / literal NOT_PASS。
- task-72 owner waiver 生效（owner 原话「允许进入 D」）：5 个 literal NOT_DONE（C-EXIT-1、C-EXIT-3a、C-EXIT-4、C-EXIT-5、C-EXIT-7）记 waived；activeBlockers 0 → C gate waiver-aware PASS（exit 0）；literalVerdict 仍 NOT_PASS；waiver doc sha256 1d15590d30f4…。

## 4. C 阶段范围仍未达标 / 未测项（task-73/74 后更新）

> 来自 08:51 审计 §3–§4 的未达标 / 未测项；NPC 日程按 task-70、地图 / 键位按 task-73、动画核心按 task-74 更新。完整数字与复现见 `docs/plans/C-qa-status.md`。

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

## 5. 证据健康与自动化接线

- evidence health: **12 PASS / 8 WARN / 0 FAIL**（20 项）— 明细见 [C-qa-status.md](../plans/C-qa-status.md) §4。
- waiver.ownerScope: **PASS** — doc sha256 `1d15590d30f4711f…`；waivedBlockers 5；activeBlockers 0。
- 接线：check:e2e → tests/c-slice-e2e.mjs = true（after b4 npc = true）；npm run c:gate = "node scripts/validate-c-gate.mjs"；npm run c:gate:report = "node scripts/validate-c-gate.mjs --report evidence/c-gate-report.json --write-docs"。
- 当前快照：app.ts `b1f8af930114`；world contentHash `4997064cd74b8e0d` sha `e3bb50e0d4cd`；c-slice-e2e.json `8777fef8f76e`（2026-12-22T11:50:57.096Z）。

## 6. 复现 / 复核命令

```powershell
cd D:\project\opensource\shuyou-taishan\openworld

# 1) 一键回归（含 c:slice:e2e；复用 :4180 或自起 :4190 preview）
npm run check:e2e

# 2) 只读 C 门状态汇总（waiver-aware；exit 0=PASS，1=NOT_PASS，2=错误）
npm run c:gate
node scripts/validate-c-gate.mjs --json
node scripts/validate-c-gate.mjs --no-waiver   # literal 负控：exit 1, waivedBlockers 0 / activeBlockers 5（只读，不写文件）

# 3) 写机器可读报告并重生成 C-status / C-qa-status
npm run c:gate:report
```

_生成：scripts/validate-c-gate.mjs · 2026-12-22T11:55:18.849Z · 不要手改；重跑 npm run c:gate:report 重新生成。_
