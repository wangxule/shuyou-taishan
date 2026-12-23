# 阶段 A 基线记录（2026-12-19）

本文件冻结阶段 A 开始时的可验证事实，作为后续退化的对照。完整历史见 `P0_GATE.md`、`P1_GATE.md`。

## 当前可运行范围

- 独立 Vite 项目 `openworld/`，旧站与旧资产未改；当前 Git 状态只有 `?? openworld/`。
- 验证区：红门街（s 1652.6–1897.5，3 cells）、十八盘（s 8250–8342，2 cells）；两区不连续，不能称为全线。
- 角色：Havok `PhysicsCharacterController` 胶囊 r=0.32 m、h=1.72 m、眼高 1.62 m；固定 60 Hz；W/Space/Shift/鼠标；第一人称；地面为隐藏的派生 strip，视觉网格不作物理。
- 街段 cell：A 4,833,184 B / 45,231 tris / 174 OBB；B 6,203,596 B / 59,750 tris / 227 OBB；C 2,787,260 B / 18,887 tris / 56 OBB。
- 十八盘 cell：A 292,380 B / 9,846 tris；B 312,860 B / 10,728 tris；props 为源 props 在 8250–8342 的 10,974 tris 空间子集；每 cell 1 个坡面 ground + 24/28 个边界墙。
- 流式：下一 cell 预热、旧 cell 滞后卸载、每 tick 覆盖保护；流式事件在 `state().streaming.events`。

## 当前已通过验收（开发机）

- `test-results/p0-matrix-p1-dev.json`、`...prod.json`、`...prod-throttled.json`：均 4/4。
- 生产 50 Mbps / 30 ms：街道 1.80/1.88 s，十八盘 1.05/1.21 s 可开始（street/stairs × standard/high 的实测顺序见文件）；本机 fps 116–119（headless 120 Hz rAF）。
- WebKit：4/4 功能通过（Playwright WebKit；无 GPU 环境 36–38 fps，不代表真实 Safari）；`quality=high` 因无 navigator.gpu 回退 WebGL2，页面显示原因。
- CPU 降速（同 Arc GPU）：1× 116.8 fps；4× 96.5 fps；8× 38.1 fps / p95 61.3 ms / dropped ticks 80，8× 不达标。
- 主入口 JS 1,250,844 B / 305.39 kB gzip（Vite 视觉输出；KiB 计 1,221 KB / 294 KiB）；routeGuide chunk 806 KB / 191 KB gzip；共享 chunk 与本机结果不直接等于实际网络字节，B 阶段需用传输与内存测量替换。

## 已知缺口（进入 A 阶段）

- 所有发布前未实现项见 `development-plan.md` §1.3。
- 候选数据修法：街段发卡弯弦（s 1874.6–1896.6，10.83 m）与十八盘 riser 行删除后的 3 列坡面。两者是设计级近似，未经过源数据/现场复核。
- 数据分段仍是两套 zone manifest（street/stairs 各自读 `cells.manifest.json` 的片段）；尚无统一 `world.v2`、来源/置信度/许可记录与独立层。
- 调试 API `window.__openworld` 在生产构建仍存在，需在 A 阶段移入 e2e 专用适配器。
- 尚无 unit/sim/perf 测试脚本与 CI；现有 smoke/cross-browser/throttle-cpu 是手工启动脚本。
