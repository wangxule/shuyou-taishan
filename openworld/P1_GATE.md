# P1 核心完善 · 首轮结果

日期：2026-12-19。承接 [P0_GATE.md](P0_GATE.md)。

## 结论

P1 首轮 **有实质进展、可以继续**：街段（3 cells）与十八盘（2 cells）均已流式加载；数据修补从运行时移入明确的构建流水线；深路径导入使主 JS 入口从 7.42 MB 降到 1.22 MB；生产构建在 50 Mbps / 30 ms 冷启动下街段约 1.8–1.9 秒、十八盘约 1.1–1.2 秒可开始；Playwright WebKit 四象限功能通过。

但 **P1 还不能正式关闭**：两个数据修法仍是候选（需源数据/现场确认）；碰撞层仍只完成了地面与粗略边界；CPU 8× 降速/手机未达 60 fps；未测真实 Safari、Firefox、微信 WebView。当前证据只把「Web-first 值得继续」从 P0 的单个可行性，推进到了「流式 + 打包 + 跨引擎」可工作的内核。

## 1. 构建期数据流水线（替代 P0 运行时修补）

`scripts/build-world.mjs` 现在在 `npm run assets` 时运行，读源资产并生成 `public/data` 下的 bake 产物：

1. **街段标准化** `generated/street.normalized.json`：候选发卡弯弦修复（s 1874.6–1896.6，10.83 m）写入标准化 lane；运行时 `data.ts` 的修补函数已删除。
2. **街段三个 cell** `street/cells/street-{a,b,c}.glb`：对源 GLB 的 9 个 primitive 按三角形质心最近 lane 的 s 归属筛选；`cloneDocument` + `weld()` 压实顶点缓冲 + `prune()`；保留 6 张贴图/9 种材质。
3. **每 cell 碰撞子集** `street/cells/street-{a,b,c}.colliders.json`：按碰撞盒中心最近的 s 分配，174+227+56 = 457（与源一致）。
4. **十八盘坡面碰撞** `generated/stairs.collision.json`（整体参考）与 `generated/stairs-{a,b}.collision.json`（运行时读取）：从 profile 的 326 行删掉 162 条 riser 行，得到 164 行；运行时删行逻辑已移除。
5. **十八盘两个 cell** `corridor/cells/stairs-{a,b}.props.glb`：将 props-shibapan 的 69,782 三角面按源 profile 最近 s 归属筛选到 8250–8342，保留 10,974 个三角面；与 corridor-041/042 分别组合；A 292,380 B / 9,846 tris，B 312,860 B / 10,728 tris。
6. 源文件哈希、schema、cell 范围、字节/三角面/碰撞体计数写入 `public/data/cells.manifest.json`。

### Cell 划分（边界对齐开间/门户留空）

| cell | s 范围 | 三角面 | GLB 字节 | OBB 数 | 覆盖 |
|---|---:|---:|---:|---:|---|
| street-a | 1652.6–1733 | 45,231 | 4,833,184 B | 174 | 街口—烟火街前段 |
| street-b | 1733–1846.15 | 59,750 | 6,203,596 B | 227 | 街市核心；结束在孔子登临处坊净空尾 |
| street-c | 1846.15–1897.5 | 18,887 | 2,787,260 B | 56 | 天阶坊—红门宫 |

总三角 123,868、总 OBB 457，与原 GLB 全量一致；三 cell GLB 合计 13.824 MB，对比原始 13.76 MB 无实质膨胀。

> 边界 1733 约为 1682 + 12×4.25 m（开间边界）；1846.15 为门户净空后首个开间起点。Cells 按质心 s 切割，因此跨边界的单个三角形归最近的一侧；接缝处由两 cell ground overlap 1.2 m 覆盖，实测无缺失。

## 2. Cell 流式加载

### 街段（`src/game/streetWorld.ts`）

- 启动只等出生 cell A（4.83 MB）的视觉+碰撞+地面；**才开放「开始行走」**。
- 进入后立刻启动 B 的后台加载；在当前 cell 中且距下一 cell ≤85 m（`lookaheadM`）时预热下一 cell；C 在 s≈1761.6 开始加载。
- 当前 cell 结束且已越过 40 m（`unloadBehindM`）后卸载旧 cell：释放 body、碰撞节点、mesh、ground 和克隆材质/贴图。
- 每次固定 tick 调用 `tickStreaming`；自动验收在每一步前 `ensureCoverage`。真实浏览器里加载由事件循环异步进行；同步自动验收中会在边界等加载，属于测试方式的结果，不代表真实行走会卡。
- `window.__openworld.state().streaming` 给出 current / loaded / pending / loadedBytes / events。

### 十八盘（`src/game/stairsWorld.ts`）

- 使用同一套 streamer 规则：启动仅等 stairs-a（292,380 B）；后台预热 stairs-b（312,860 B）；进入后超过 15 m 才卸载 A。
- 每个 cell 只带自己的 corridor chunk、自己的 props 子集和自己的坡面碰撞 JSON；释放时一并移除视觉、ground 与边界墙。
- 实测事件（生产、无限速、standard）：t≈73 ms `load-end stairs-a`；t≈81 → 182 ms 后台预热 `stairs-b`（在玩家仍位于开始页时）；走过 s=8292.9 后在 s=8308 卸载 A；结束只 loaded `stairs-b`（312,860 B）。
- 实测自动行走：8258.8 → 8340.4，2316 ticks，0 重生；跨 cell 边界时无空窗/无等待（B 早已预热完）。

**街段实测事件（生产构建、无限速、标准档）**：

1. t≈110 ms：`load-end street-a`（仅 4.83 MB；入口就绪）。
2. t≈118 → 276 ms：`load-start/load-end street-b`（在玩家仍站在开始页时后台预热）。
3. 模拟行走到 s=1761.6：`load-start street-c`；s=1773.6：`unload street-a`。
4. 到边界 s=1846.6：`ensure-wait street-c` 约 47.5 ms（仅同步模拟里；实际 85 m 路程有几十秒可后台完成）；`load-end` 后继续。
5. s=1886.6：`unload street-b`；结束只剩 `street-c`（loadedBytes 2.88 MB）。

**首屏加载变化（生产构建，50 Mbps / 30 ms，中位）**：

| 用例 | P0 首轮（单 GLB 13.76 MB） | P1（首 cell 4.83 MB + 新包） | 变化 |
|---|---:|---:|---:|
| street / standard | 3.35 s | 1.80 s | −46% |
| street / high | 3.35 s | 1.88 s | −44% |
| stairs / standard（单切片→首 cell 292 KB） | 2.00 s | 1.05 s | −48% |
| stairs / high | 1.96 s | 1.21 s | −38% |

（P1 数字为 wall-clock，含导航/脚本；见 `p0-matrix-p1-prod-throttled.json`。）

## 3. 包体：深路径导入与 WebGPU 按需加载

- 从 `@babylonjs/core` 桶入口改为深路径（`Engines/engine.js`、`scene.js`、`Physics/v2/...` 等）；`WebGPUEngine` 用动态 import，只在请求 high 且支持 WebGPU 时加载。
- 深导入时发现并补上 `@babylonjs/core/Materials/standardMaterial.js` 的副作用注册（否则场景默认材质报「StandardMaterial needs to be imported before」）；glTF 2.0 loader 改为 `@babylonjs/loaders/glTF/2.0` 以避开 1.0 loader。
- 构建前后：

| 指标 | P0（桶入口） | P1（深路径） |
|---|---:|---:|
| 主入口 JS 原始 / gzip | 7,422 KB / 1,644 KB | 1,221 KB / 294 KB |
| 共享世界模块 chunk | （并入主包） | 806 KB / 191 KB |
| WebGPU 模块 | 并入主包 | 260 KB / 65 KB，仅 high 动态加载 |
| dist JS 文件数 | 大量小 chunk | 227（总 6.19 MB raw / 1.68 MB gzip，含所有可选模块） |

注意：这些是构建产物字节，不是每次必然下载量；standard 不加载 WebGPU chunk。`npm run build` 无错误，`tsc --noEmit` 0。

## 4. 跨引擎与弱算力近似测试

### WebKit（Playwright 1.61 自带 WebKit，Windows；仅方向性）

- 四象限全部 `ready`、WebGL2 实际后端、固定 tick 走完全程、0 page/console/API error。
- `quality=high` 时 `navigator.gpu is unavailable` → 正确回退 WebGL2，页面仍正常行走（回退原因出现在 `state.quality.reason`）。
- 1280×720 headless WebKit 平均 36–38 fps，p95 31–36 ms（无 GPU 的测试环境，不代表真实 Safari）。
- 未提供可用的 Firefox Playwright 二进制；未测真实 macOS Safari/手机。

### CPU 降速（Chromium CDP，同一 Intel Arc B390，1280×720，street/standard）

| CPU 降速 | 冷启动→ready | 稳态 fps | p95 帧时 | 掉 tick | 结果 |
|---|---:|---:|---:|---:|---|
| 1× | 0.61 s | 116.8 | 8.5 ms | 0 | 正常 |
| 4× | 1.79 s | 96.5 | 9.9 ms | 30 | 基本可玩 |
| 8× | 4.74 s | 38.1 | 61.3 ms | 80 | 明显不达标 |

8× 降速时 1.2 s 的 W 只让 s 前进约 1 m（正常 2 m），说明 CPU 主线程已经限制输入→物理→渲染节奏。仍需做中端核显/手机的 real-device 测试；单靠这组数据不能宣称弱机通过。

## 5. 自动化验收（全部用例）

`tests/smoke.mjs` 在开发、生产（无限速）、生产（50 Mbps/30 ms）三组，均 4/4 通过：

- 加载：入口可玩前只加载首 cell；未出现 console/page/API error。
- 真实键盘：点击 `#start-btn` 后 Pointer Lock = true；W 1.2 s 前进 2.0–2.8 m。
- 固定 tick：街段 1660.6 → 1896.6（5759–5761 ticks，0 重生，6 个非 grounded tick）；十八盘 8258.8 → 8340.4（2316–2318 ticks，0 重生，29–33 个非 grounded tick）。
- 性能：本机 117–119 fps，p95 8.5 ms（headless 约 120 Hz 的 rAF）；p95 必须与更严格的目标机测试一起读，不能外推。
- 流式事件：street 结束 loaded 仅 `street-c`（A/B 依次卸载）；stairs 结束 loaded 仅 `stairs-b`；两个 zone 都在未就绪时由覆盖保护暂停物理，没有踩空。
- 返回起点：走到街尾（loaded 仅 street-c）后调用 reset，覆盖保护在 A 未就绪时暂停物理，约 90 ms 后 A 加载完毕并恢复：s=1654.6、grounded=true、fallRespawns=0、已加载 [street-a, street-b]。证据：`tests/probe-reset-stream.mjs`。

## 6. 尚未闭合 / 下一轮（P1 hardening）

1. **数据修法变实测**：发卡弯弦是工程候选；需要回到 OSM/实测中心线，修正街段生成器并重跑 visual+collider+topology 检查。十八盘 riser 删行也应由台阶生成器在源级完成，并接脚 IK。
2. **流式补齐**：街段与十八盘已有 2–3 个 cell；还没有室内独立 cell、远景 HLOD、预取取消/失败重试持久化；没有真实 CDN/弱网切换设备实测。
3. **碰撞/导航完整层**：栏杆与散点逐件碰撞（鞋盒/胶囊/挡墙）；门洞/桥/可交互物；NavMesh；动态障碍。街段已用 cell 碰撞子集与源 OBB，但还不是可发布碰撞层。
4. **画质档与性能**：high/standard 视觉差仍小；没有阴影、LOD 开关、动态分辨率、森林/植被、真实 GI；需要低端自动档与 real-device/browser matrix。
5. **手机**：当前没有触摸行走/虚拟摇杆与轻量手机场景；只有桌面键盘证据。
6. **工程**：无 CI 自动跑、无提交/分支/协议 JSON schema 校验；所有新文件仍是 untracked，需在评审后提交。

## 7. 证据

- `test-results/p0-matrix-p1-dev.json`、`p0-matrix-p1-prod.json`、`p0-matrix-p1-prod-throttled.json`
- `test-results/p1-webkit.json`、`p1-cpu-throttle.json`
- `test-results/p0-*-{start,hud,end}.png` 与 `evidence/` 中的副本
- 复现：`npm run assets` → `npm run dev` → `tests/smoke.mjs`；`npm run build` + preview → 设 `OPENWORLD_URL=http://127.0.0.1:4181` 重跑；`tests/cross-browser.mjs`、`tests/throttle-cpu.mjs`。
