# 数游泰山 · Web-first 开放世界验证场

这是按照 [交付路线调研](../shuyou-taishan-delivery-strategy-2026-12-19.md) 落地的独立 **Web-first P0→P1 验证项目**。旧站代码与旧数据不被修改；这里验证「Web 能不能在真机上走起来、世界能不能按 cell 加载」。

> **阶段 A 进行中（2026-12-19）**：全面开发计划见 [docs/development-plan.md](docs/development-plan.md)；当前门禁进度见 [docs/gates/A.md](docs/gates/A.md)。数据契约已迁到 `world.v2`（`public/data/world.v2.json` + `npm run world:validate`），运行时用统一 `WorldDatabase`；`cells.manifest.json` 仅作旧文件保留、不再被运行时读取。按计划，最终验收前不提交 Git。
>
> **M13/M14/M22 v4 写实资产（2026-12-20）**：`?zone=stairs` 已切到 11 个 `v4/corridor/man18_*.glb`（s 8251.5–8890.1，638.6 m；**M22：1,050,376 v / 525,188 t，深缝长石板 + granite_face 贴图**）。`?zone=full` 现为 B1 同源 visual（`generated/full-visual`，allpaving 仅保留在 v4 目录与旧 summary）。详见 [docs/M13_V4_ART.md](docs/M13_V4_ART.md)。

## 当前状态（P1 首轮）

- **双区流式加载**：街段拆 3 个 cell（4.83 / 6.20 / 2.79 MB，走过后保留 40 m 再卸载）；十八盘拆 2 个 cell（292 KB / 313 KB，每 cell 含 chunk + 空间筛选 props + 坡面碰撞，保留 15 m 再卸载）。只等当前 cell 才可进入；下一 cell 后台预热；卸载会释放视觉、地面与碰撞资源。
- **构建期数据烘焙**：`scripts/build-world.mjs` 从源 GLB 切 cell、生成 per-cell 碰撞子集、标准化街段路线、生成十八盘坡面碰撞。运行时不修补几何；所有数据决策带源哈希写进 `public/data/cells.manifest.json`。
- **固定 60 Hz 物理**：Babylon.js 9.40 + `@babylonjs/havok` 1.3.14，Havok `PhysicsCharacterController` 胶囊角色（r=0.32 m、h=1.72 m）。
- **两级质量档**：WebGPU 高画质 + WebGL2 标准；WebGPU 不可用自动回退并显示原因。
- **真实输入**：点击「开始行走」→ Pointer Lock → WASD / Shift / Space / 鼠标；F 全屏；R 回起点；Tab 隐藏 HUD。
- **验收**：四象限自动验收（街段/十八盘 × WebGPU/WebGL2）、50 Mbps 限速、WebKit（Safari 家族近似）与 CPU 4×/8× 降速。

详细证据与未通过项见 [P0_GATE.md](P0_GATE.md)（历史）与 [P1_GATE.md](P1_GATE.md)（最新）。

## C 垂直切片（红门街市，2026-12-20 已接线）

主入口 `?zone=street` 已接入 C 玩法切片：数据驱动交互 / 对话 / 任务 / 印章 / 图鉴 / 行囊、`GameplayController` 时间天气与商店钱包、拍照 / 设置 / 暂停、天气视觉，以及 **NPC 日程**、**路线地图与键位重映射**。

- **NPC 日程**：`src/gameplay/npcSchedule.ts` 的 `tickNpcSchedules` 在 `GameplayController.tickTimeWeather()` 之后按当前 day / 分钟 / 季节 / 天气 tick；默认 book = `TAISHAN_STREET_VENDOR_SCHEDULE`（红门街市摊主：摆摊 / 上山 / 用膳 / 收摊 / 休息）。详见 [docs/plans/C-npc-wire.md](docs/plans/C-npc-wire.md) 与 [docs/plans/C-npc-schedule.md](docs/plans/C-npc-schedule.md)。
  - HUD 时间天气条有 `#gp-npc-activity` 活动徽标（`data-activity` / `data-rule-id` / `data-activity-label`）。
  - 调试：`window.__openworld.gameplayNpcSchedule()` → `NpcScheduleView`（也在 `gameplay().view.npcSchedule`）；`?npc=street` / `npcStart()` 的 `npc()` 带 `activity`，`npc-route-marker` 按活动染色。
  - 存档：`SaveStateV1.npcSchedule`（可选；旧档缺字段时从恢复的 TimeWeather 上下文重新初始化）。
  - 测试：`tests/unit/npcScheduleWire.test.mjs`（11）；`tests/c-slice-e2e.mjs` 的 `npc.*` / `npcSchedule` 检查（当前 e2e 总 308/308；task-70 前基线 272）；`npm run check:b1` 保持 29/29（appTsSha 账本 amend）。
- **路线地图 + 键位重映射（task-73）**：M 键 / HUD「地图」/ 标题屏按钮打开 26 站御道全图；11 个动作键可重映射并写入 `shuyou-ts.settings.v1`；e2e 308/308（+36）、unit 554/554（+17）、B1 gate 29/29。详见 [docs/plans/C-map-keybinds.md](docs/plans/C-map-keybinds.md)。
- **动画状态机核心（task-74）**：`src/game/animationState.ts` + 87 条独立单测（未接 app、未纳入 `test:unit`，单独命令跑）。详见 [docs/plans/C-animation-state.md](docs/plans/C-animation-state.md)。
- 一键验收（4180 dev server 运行时）：`npm run c:slice:e2e`（308/308）、`npm run check:e2e`（smoke + probe-state + B6 camera + B4 NPC + c:slice:e2e）。C 门状态用 `npm run c:gate` 自动汇总；现状见 [docs/gates/C-status.md](docs/gates/C-status.md) 与 [docs/plans/C-qa-status.md](docs/plans/C-qa-status.md)（**task-72 owner waiver「允许进入 D」→ C 门 waiver-aware PASS，activeBlockers 0，literalVerdict NOT_PASS**；waiver 见 [docs/gates/C-owner-waiver-2026-12-20.md](docs/gates/C-owner-waiver-2026-12-20.md)）。

## F 阶段：PWA 离线 + 存档管理 UI + F gate（2026-12-20）

- **PWA 离线基础（task-85）**：`public/manifest.webmanifest` + `public/sw.js`（构建注入 buildId / worldHash / precache）→ 3 章 route 级离线目录（street 12 / stairs 56 / full 210 文件）；断网重载可继续游玩；update toast（不自动 skipWaiting）；配额用量 / 删除 / 清空。真实 Chrome e2e **42/42**、PWA 单测 12/12。详见 [docs/plans/F-pwa-basic.md](docs/plans/F-pwa-basic.md)。
- **存档管理 UI（task-87）**：导出/导入 JSON、多槽切换/删除、备份恢复、错误提示（save UI e2e 89/89）。详见 [docs/plans/F-save-ui.md](docs/plans/F-save-ui.md)。
- **F gate 自动化（task-86）**：`npm run f:gate`（waiver-aware 只读）/ `npm run f:gate:report`（写 `evidence/f-gate-report.json` + 重生成 [docs/gates/F-status.md](docs/gates/F-status.md)）/ `node scripts/validate-f-gate.mjs --no-waiver`（literal 负控，exit 1）。现状 **F gate waiver-aware PASS（literalVerdict NOT_PASS）**：F-EXIT-2 / F-EXIT-3 literal PASS；F-EXIT-1 / 4 / 5 / 6 NOT_DONE → `F-OWNER-WAIVER-2026-12-20` waived（[docs/gates/F-owner-waiver-2026-12-20.md](docs/gates/F-owner-waiver-2026-12-20.md)）。目标中端机性能/内存、许可隐私文化审阅、浏览器真机矩阵、发布候选仍为 carry-forward；不宣称字面 F 门通过。

## 快速开始

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
npm install
npm run assets        # 从 ../public 复制并执行 scripts/build-world.mjs
npm run dev           # http://127.0.0.1:4180
npm run typecheck
npm run build
```

打开：

- **默认（唯一主路线：full + mainline + entry vista）**：`http://127.0.0.1:4180/`
- 强制 WebGL2 标准档：`?quality=standard`
- 内部回归深链（不在界面露出）：红门街 `?zone=street` · 十八盘 `?zone=stairs` · 全景 P1 `?panorama=1`

> 2026-12-20 第七轮精修（task-112）：默认收口为单一「一日登顶」full/mainline 路线，标题屏不再显示路线切换/验证区文案。详见 [docs/plans/PANORAMA-POLISH-TRAVEL-GUARD.md](docs/plans/PANORAMA-POLISH-TRAVEL-GUARD.md)。

## 自动验收

> 第七轮精修 W1/W2/W3/W6（task-112）：`npm run pano:travel:unit` → 10/10；`npm run pano:travel:e2e` → map-entry 194/194 · guard 53/53 · exit-connect 13/13 · gate-exit 19/19 · single-route 25/25（详见 [docs/plans/PANORAMA-POLISH-TRAVEL-GUARD.md](docs/plans/PANORAMA-POLISH-TRAVEL-GUARD.md)）。
> W3 续（task-117）：正阳门外→院内→厚载门→出口→s330+ 连续走测 `node tests/pano-gate-exit-connect-e2e.mjs` → 19/19（16770 tick 100% grounded，0 fall/stuck；见 [docs/plans/PANORAMA-POLISH-W3.md](docs/plans/PANORAMA-POLISH-W3.md)）。

开发服务器运行时：

```powershell
$env:RESULT_LABEL='p1-dev'; node tests/smoke.mjs
npm run build
npx vite preview --host 127.0.0.1 --port 4181 --strictPort
$env:OPENWORLD_URL='http://127.0.0.1:4181'; $env:RESULT_LABEL='p1-prod'; node tests/smoke.mjs
$env:THROTTLE='1'; $env:RESULT_LABEL='p1-prod-throttled'; node tests/smoke.mjs
node tests/cross-browser.mjs   # Playwright WebKit
node tests/throttle-cpu.mjs    # Chromium CPU 1×/4×/8×

# C 切片（4180 dev server 运行时）
npm run c:slice:e2e           # 308/308 → evidence/c-slice-e2e.json
npm run check:e2e             # smoke + probe-state + camera + B4 NPC + c:slice:e2e（复用 :4180 或自起 :4190 preview）
npm run check:b1              # B1 gate 29/29
npm run c:gate                # C 门只读汇总（waiver-aware PASS → exit 0；--no-waiver → literal NOT_PASS exit 1）
node scripts/validate-c-gate.mjs --no-waiver   # literal 负控（只读，不写文件）
npm run c:gate:report         # 写 evidence/c-gate-report.json + 重生成 C-status / C-qa-status
```

结果写 `test-results/p0-matrix-<label>.json` 等；关键证据副本在 `evidence/`。

## 目录

```text
scripts/prepare-assets.mjs      从旧站 public 复制原始 P0 资产
scripts/build-world.mjs         P1 烘焙：标准化路线、街段 3 cells、十八盘 2 cells + props、坡面碰撞 JSON、manifest
src/game/quality.ts             WebGPU/WebGL2 创建、能力检测与降档
src/game/app.ts                 GameRoot、输入、固定 tick、HUD、自动验收 API
src/game/playerController.ts    Havok PhysicsCharacterController
src/game/streetWorld.ts         街段流式 cell（加载、预热、滞后卸载、碰撞）
src/game/stairsWorld.ts         十八盘双 cell 流式 + 构建期坡面碰撞 + 边界墙
src/game/data.ts                路线查询（无运行期几何修补）
tests/smoke.mjs                 四象限自动验收矩阵
tests/cross-browser.mjs         WebKit 功能验收（方向性）
tests/throttle-cpu.mjs          CPU 4×/8× 降速近似弱机
public/data/                   资产复制与 bake 产物（gitignore；npm run assets 重建）
```

## 仍然存在的限制（P1 关闭前要处理）

- **数据修法是候选**：发卡弯弦修复替代了原 lane 的折返 loop；需要回到原始中心线/测绘数据确认并修正 builder，而不是把 10.83 m 弦当成实测。当前运行时已不修补，但 `build-world.mjs` 的规则仍需现场复核。
- **流式范围有限**：目前只有街段与十八盘验证段；没有室内独立 cell、远景 HLOD、取消/重试工作流；未测真实 CDN/弱网。
- **碰撞层不完整**：街段用源 OBB 子集 + 派生路面；十八盘每 cell 用 3 列坡面 + 约 26 个不可见边界墙（全段 52 个），栏杆/散点不是逐件碰撞；无导航网格。
- **画质档差异有限**：high/standard 当前主要差 WebGPU/WebGL2、抗锯齿与 DPR；未做阴影/LOD/植被质量的真正分档。
- **弱机/手机**：CPU 8× 降速下约 32 fps / p95 83 ms，不满足 60 fps；手机与触摸未支持，未做轻量手机版。
- **兼容范围**：Playwright WebKit 四象限功能通过但只有约 35–41 fps（无 GPU 的测试环境）；未测真实 Safari/macOS、Firefox、微信 WebView、国产浏览器。
- **美术是 P0 切片**：街段沿用旧贴图；十八盘缺地形/最终天空与全套道具；这些不影响本次「走通」结论，但不是成品质量。