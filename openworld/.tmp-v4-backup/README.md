# 数游泰山 · Web-first 开放世界验证场

这是按照 [交付路线调研](../shuyou-taishan-delivery-strategy-2026-12-19.md) 落地的独立 **Web-first P0→P1 验证项目**。旧站代码与旧数据不被修改；这里验证「Web 能不能在真机上走起来、世界能不能按 cell 加载」。

> **阶段 A 进行中（2026-12-19）**：全面开发计划见 [docs/development-plan.md](docs/development-plan.md)；当前门禁进度见 [docs/gates/A.md](docs/gates/A.md)。数据契约已迁到 `world.v2`（`public/data/world.v2.json` + `npm run world:validate`），运行时用统一 `WorldDatabase`；`cells.manifest.json` 仅作旧文件保留、不再被运行时读取。按计划，最终验收前不提交 Git。

## 当前状态（P1 首轮）

- **双区流式加载**：街段拆 3 个 cell（4.83 / 6.20 / 2.79 MB，走过后保留 40 m 再卸载）；十八盘拆 2 个 cell（292 KB / 313 KB，每 cell 含 chunk + 空间筛选 props + 坡面碰撞，保留 15 m 再卸载）。只等当前 cell 才可进入；下一 cell 后台预热；卸载会释放视觉、地面与碰撞资源。
- **构建期数据烘焙**：`scripts/build-world.mjs` 从源 GLB 切 cell、生成 per-cell 碰撞子集、标准化街段路线、生成十八盘坡面碰撞。运行时不修补几何；所有数据决策带源哈希写进 `public/data/cells.manifest.json`。
- **固定 60 Hz 物理**：Babylon.js 9.40 + `@babylonjs/havok` 1.3.14，Havok `PhysicsCharacterController` 胶囊角色（r=0.32 m、h=1.72 m）。
- **两级质量档**：WebGPU 高画质 + WebGL2 标准；WebGPU 不可用自动回退并显示原因。
- **真实输入**：点击「开始行走」→ Pointer Lock → WASD / Shift / Space / 鼠标；F 全屏；R 回起点；Tab 隐藏 HUD。
- **验收**：四象限自动验收（街段/十八盘 × WebGPU/WebGL2）、50 Mbps 限速、WebKit（Safari 家族近似）与 CPU 4×/8× 降速。

详细证据与未通过项见 [P0_GATE.md](P0_GATE.md)（历史）与 [P1_GATE.md](P1_GATE.md)（最新）。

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

- 红门街：`http://127.0.0.1:4180/?quality=high&zone=street`
- 十八盘：`http://127.0.0.1:4180/?quality=high&zone=stairs`
- 强制 WebGL2 标准档：`?quality=standard`

## 自动验收

开发服务器运行时：

```powershell
$env:RESULT_LABEL='p1-dev'; node tests/smoke.mjs
npm run build
npx vite preview --host 127.0.0.1 --port 4181 --strictPort
$env:OPENWORLD_URL='http://127.0.0.1:4181'; $env:RESULT_LABEL='p1-prod'; node tests/smoke.mjs
$env:THROTTLE='1'; $env:RESULT_LABEL='p1-prod-throttled'; node tests/smoke.mjs
node tests/cross-browser.mjs   # Playwright WebKit
node tests/throttle-cpu.mjs    # Chromium CPU 1×/4×/8×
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
