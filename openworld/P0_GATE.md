# P0 Web-first 真机可行性门禁 · 首轮结果

> **后续更新（Round 2）**：本文是 P0 首轮历史记录；随后 P1 已把两处工作区移入 `scripts/build-world.mjs`、拆出 3 个 street cells、改为深路径导入并补了 WebKit/CPU 限速测试。最新数字（首屏资产从 13.76 MB 降到 4.83 MB，生产限速冷启动约 1.7–1.9 s）见 [P1_GATE.md](P1_GATE.md)。下文保留原 P0 数以便追踪变化。

日期：2026-12-19。范围：独立 `openworld/` 工程，不修改旧站。

## 结论

**在开发机上四象限（街段/十八盘 × WebGPU/WebGL2）均能启动、键盘可走、固定 60 Hz 自动行走通过；生产构建在 50 Mbps / 30 ms 模拟网络下 2–3.4 秒达到可开始行走。** 这是「Web-first 值得继续」的第一份正面证据，但**不是最终 Go**：只有一台高配机、没有弱机/手机/跨浏览器矩阵；街段与十八盘都用了 P0 阶段的数据 workaround；尚无流式加载、完整碰撞层与可接受的首包体积。

## 环境

- 日期 2026-12-19；Chrome 159（headless=new），Windows；Intel Arc B390 GPU，16 逻辑核，32 GB 内存，DPR 1。
- Chrome flags：`--ignore-gpu-blocklist --enable-gpu --enable-webgl --enable-unsafe-webgpu --enable-features=Vulkan --use-angle=d3d11`。
- WebGPU adapter 报告：`intel xe-3lpg`。
- 生产版：`npm run build` + `vite preview :4181`。网络条件通过 CDP：下行 50 Mbps、上行 20 Mbps、30 ms RTT，fresh browser context（冷缓存）。
- 开发版不用于网络判定：Vite dev 逐模块请求在 30 ms 延迟下出现约 10 秒额外延迟（~13 秒到 ready）；生产包消除了该瀑布，故下结论用生产构建。

## 测试内容

每个用例（`tests/smoke.mjs`）：

1. 加载 `?zone=…&quality=…`，等待 `window.__openworld.state().ready`。
2. 记录 wall clock、应用内加载阶段耗时、资产字节、GLB 三角面数、静态碰撞体数量。
3. 点击 `#start-btn`（真实 Pointer Lock）→ 按 `W` 1.2 秒 → 确认里程 s 增长。
4. 稳态 6 秒采样帧时（无 JS 模拟阻塞）。
5. 回到起点，固定 60 Hz 自动行走：街段要求到 `routeMaxS-1`（≈1896.6），十八盘到 8340。记录 grounded/ungrounded、落差、重生、轨迹尾段。
6. 采集 pageerror / console.error / API error，要求 0。

## 结果（生产构建，50 Mbps / 30 ms）

| 用例 | 实际后端 | 冷启动→可开始（墙钟） | 应用内 ready | 稳态平均 fps / p95 帧时 | 真实键盘 W 后 s 增量 | 自动行走结果 | 错误 |
|---|---|---:|---:|---:|---:|---|---:|
| 街段 / standard | WebGL2 | 3.35 s | 2.79 s | 118.1 / 8.5 ms | 2.0 m | 1660.6 → 1896.6，5759 ticks，0 重生，10 个非 grounded tick | 0 |
| 街段 / high | **WebGPU** | 3.35 s | 2.74 s | 117.3 / 8.5 ms | 2.0 m | 1660.6 → 1896.6，5759 ticks，0 重生，10 个非 grounded tick | 0 |
| 十八盘 / standard | WebGL2 | 2.00 s | 1.45 s | 118.7 / 8.5 ms | 2.8 m | 8258.8 → 8340.4，2316 ticks，0 重生，25 个非 grounded tick | 0 |
| 十八盘 / high | **WebGPU** | 1.96 s | 1.40 s | 118.1 / 8.5 ms | 2.2 m | 8258.8 → 8340.4，2316 ticks，0 重生，25 个非 grounded tick | 0 |

补充：

- 开发机非限速生产构建：冷启动 ~1.1–1.2 s，稳态 117–119 fps；p95 8.5 ms（120 Hz headless 的 rAF 节奏）。
- 街段加载：`street-full.glb` 13,763,184 B，运行时读取 123,868 三角面 / 9 个 mesh，地面碰撞 976 三角面，碰撞体总数 458（1 地面 trimesh + 457 OBB）。应用内 `fetchMs≈4 ms`，GLB≈100–147 ms，物理≈24–26 ms（本地磁盘，非网络）。
- 十八盘加载：2 个 corridor chunk + `props-shibapan.glb`，共 4,654,920 B / 79,382 三角面 / 6 个 mesh；profile 656 个可见地面三角（去 riser）；53 个碰撞体（1 地面 trimesh + 52 边界墙）。
- 自动行走的少量非 grounded tick 来自下坡/接缝的 support 状态切换；没有坠落、没有重生、没有结束时空。P0 目前只按「通过」记录，后续需看 grounding 抖动是否对动画/脚 IK 造成可见影响。
- Pointer Lock 与键盘路径在 headless 中真实通过：点击后 `document.pointerLockElement.id === 'view'`；W 使 s 增长 2.0–2.8 m/1.2 s，符合起步加速（走 2.3 m/s，带加速度）。
- 生产构建产物未压缩的 JS 首包约 7.42 MB（gzip 1.64 MB）；按 P0 的「gzip ≤2–3 MB」预算算 **PASS**，但 7.42 MB 原始 chunk 过大（主要来自 @babylonjs/core 桶入口），P1 必须做深路径 import/按需模块拆分与真实移动网络压测。

## P0 过程中发现的两个数据/几何问题

### 1. 红门宫前街段 lane 有折返死角，5.4 m 宽的生成地面会自交叠

- `street-colliders.json` 的 lane 在 s≈1878.6–1883.6 出现折返：1878.6 与 1883.6 两点只隔 0.16 m，路径在同一段街上绕回；5.4 m 宽 ribbon 会自折叠。
- 首次自动行走在 s≈1874.6 停住，附近 **没有任何 OBB**（按 AABB 检查 4 m 内为 0）；地面三角形的 1.7°–3° 正常区之后再往前出现倒卷三角形（法线 y<0，坡角 >90°），导致胶囊卡住。
- P0 基准修法（**不是生产修法**）：在 `data.ts:repairStreetHairpinChord()` 将 1874.6→1896.6 的地面/导引线用直线弦替换；弦长 10.83 m，沿途离所有现有 OBB 的 AABB 至少 3.7 m；这是 `notes` 与 UI/HUD 外的内部测试状态。源 JSON 未改。
- 生产要求：回到源数据解决折返（把街段里「出—回」的重复路线在 source 中只保留一次，或按真实街道/门洞几何重做 centerline），并在 bake 时做「topmost / 重叠 / 负法线」扫描；不能再靠运行期兜底。

### 2. 十八盘 profile 的「踏面 + 立面」双行直接给胶囊会挡路；坡面碰撞可行

- profile 每个台阶有两条相同 s 的行：踏面起点（约 1174.63 m）与立面上缘（1174.80 m），直接构 trimesh 时每 0.56 m 一道竖直墙。把 `maxStepHeight` 从 0.15 调到 1.0 都不能通过（卡在 s≈8252.62 → 8253.18）。
- 改为删去 `riser=1` 行，生成 3 列（lat −2.3/0/+2.3）连续坡面碰撞后，行走从 8252.6 → 8340.4 用 2316 ticks（38.6 秒）爬升约 25.4 m，全程 grounded 2291、非 grounded 25、0 重生。视觉 GLB 仍为原台阶几何。
- 生产要求：这条「视觉台阶 + 连续坡面代理」必须由世界构建器从**同一份台阶数据**生成并写入 manifest，而不是在运行时删行；同时把脚 IK 对齐视觉台阶（P0 尚未做）。

## 未通过 / 未验证项（P1 必须关掉）

- 没有 **中端/低端/手机/其他浏览器** 实测；WebGPU 检测到就能跑，不代表真实人群覆盖。
- 没有 **流式加载**：两 zone 靠整页刷新切换，单 GLB 13.76 MB；没有 prefetch/abort/unload、cell manifest 运行时；未测试切区。
- 楼梯的栏杆/散点没有逐件碰撞；只用 52 个不可见边界墙。街道地面是旧 lane ribbon 而非自动派生的碰撞层。
- 没有**道具/屋顶/门洞**的完整碰撞、门可开合、动态对象、NPC、导航网格。
- 没有镜头碰撞、跳跃全部边缘、重力落地、贴地动画；仅第一人称胶囊。
- 没有中低端画质档差异（当前 high/standard 主要是 backend 与 DPR/抗锯齿，视觉基本相同）。
- 没有弱网重试、超时、缓存策略、Service Worker 离线；无手机触摸输入。
- 视觉与性能尚未代表最终质量：十八盘画面缺地形背景、天空/光照、全量道具；街段仍是旧美术。当前帧率只证明引擎与数据规模能跑，不证明成品。
- 首包 7.42 MB JS 原始 / 1.64 MB gzip；gzip 体积在预算内但原始 chunk 过大，需拆包与深路径导入优化。

## 门禁判定

| 门禁 | 结果 |
|---|---|
| 开发机四象限启动 / 输入 / 行走 | **PASS（临时）** |
| 生产构建 50 Mbps 下首可操作 ≤10 s | **PASS**：街段 3.35 s、十八盘 2.00 s（本机） |
| 首包 JS ≤2–3 MB gzip | **PASS（1.64 MB gzip）**；但原始 7.42 MB 过大，P1 仍要拆包与深导入优化 |
| 非开发机（中端核显/手机/其他浏览器） | **未测 → 不算 PASS** |
| 源数据无自交叠 / 无运行期 workaround | **FAIL**：两处 workaround 已记录 |
| 流式 cell / 完整碰撞层 | **未做** |

**决策：进入 P1（核心完善），但 P0 不能宣布正式通过。** 下一步在该项目里补 cell 流式与数据构建器、把 workaround 变回 source、压首包、补弱机和跨浏览器测试；在真实手机上只做轻量导览，不做完整世界。

## 证据

- `test-results/p0-matrix-dev.json`、`test-results/p0-matrix-prod-throttled.json`（逐用例数据）。
- `test-results/p0-{street,stairs}-{high,standard}-{start,hud,end}.png`：启动画面、真实点击后在 HUD 中行走的画面、自动走到尽头的画面。
- 复现脚本：`tests/smoke.mjs`、`tests/probe-walk.mjs`、`tests/probe-stairs-detail.mjs`、`tests/probe-input.mjs`。
