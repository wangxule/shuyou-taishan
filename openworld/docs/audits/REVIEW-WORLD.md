# REVIEW-WORLD — 世界 / 路线 / 碰撞 / 流式 / 导航 / 景点 runtime 独立代码审查（team task-136）

> **审阅**：`review-world`（team task-136） · 2026-12-21 · 只读独立审查
> **范围**：`src/world/**`、`src/attractions/**`、`src/nav/**`、`src/game/{playerController,travelGuard,routeRuntime,routeGuide,camera,cameraRig}.ts`、`src/game/{cityStreet,streetCMainline}.ts`，以及 world contract / bake 入口（`scripts/validate-world.mjs`、`scripts/stage-b3-streaming.mjs`、`scripts/build-world.mjs` 的 courtyard/full 段、`public/data/world.v2.json`、`world.v3.json`）。
> **快照**：world.v2 `contentHash 7e4c5242ed684f3a`（472,383 B / 3 routes / 80 cells / sMax 9887.018595794769）+ world.v3 `attractionsHash 5e201d612ccc6f97`（26 attractions）；审阅时磁盘上的 app.ts 为 `f7c9d6a1…` 之后版本（248,241 B）。
> **性质**：只读报告；**未改代码 / 未改 gate / 未改 evidence / 未 git**；本文件是唯一写入。只跑不会写证据的只读复跑（tsc、定向 unit、validator 报告写到 `%TEMP%`）与 Playwright 探针（route 拦截在浏览器侧注入故障，不改磁盘）。
> **方法**：全量读 src/world + nav + attractions + playerController/travelGuard + route runtime；对当前数据重算 hash/bytes/overlap/nav 统计；用多轮 headless Chromium（127.0.0.1:4180 的 Vite dev server）故障注入探针验证 3 个 P1；定向 unit 与 typecheck 回归。

---

## 0. 一页结论

| 严重度 | 编号 | 证据 | 一句话 |
|---|---|---|---|
| **P1** | W-01 | 实测 | **主入口 mainline 的岱庙 collision 加载失败是 fail-open**：仍然 `ready`，而出生点唯一的 ground 就是这份 landmark collision → 出生即无限掉落（fallRespawns 0→1→3） |
| **P1** | W-02 | 实测 | **裸 `?zone=full` / `?zone=full&vista=0` 起点在无 collision 的 courtyard**（entry vista 仍启用、landmark collision 却不加载）→ 出生即落底、fallRespawns 持续增长；多个 e2e 脚本正在用这个入口 |
| **P1** | W-03 | 实测 | **`awaitTicket()` 每轮 `tick(16)+setTimeout(0)` 把流式逻辑钟加速 ≈3.6×**：`layerTimeoutMs=15000` 在 ≈3.7 s 墙钟触发 → 一个 5 s 才返回的 collision 请求被判 3 次 timeout → `cell.failed` 终止 / `simulate()` 抛错 |
| **P2** | W-04 | 静态+实测 | 必需层终态失败后**没有用户可用的重试/恢复**：`fixedTick` 停在 gate 前不再 step，`retryStreaming` 只有 `window.__openworld` 调试口，`stream.stalled`/`cell.failed` 没有 UI 消费 |
| **P2** | W-05 | 静态 | **visual 层运行时从不校验 bytes/sha**（B3 S-17 / AC-12 要求）；两条街（cityStreet / streetCMainline）的 GLB、collider 也声明了 sha256 却从不校验 |
| **P2** | W-06 | 静态+数据 | **LandmarkRuntime 永不卸载参观过的站**（26 站 LOD0 合计 263.6 MB / 1.96 M tris 可全部常驻）；`app.dispose()` 也不 `zone.dispose()`、不释放 landmarkRuntime / landmarkCollisions，render loop 后 streamer 仍 tick |
| **P2** | W-07 | 静态 | `loadNavigationManifest()` 的注释承诺「cell summaries 必须匹配 world route cells、stats 自洽」，实现只比了数组长度，不比对 cell id/s/blob/sha/stats |
| **P3** | W-08 | 静态 | `retry(cellId, layer)` 在 halted cell 还有其它 failed 必需层时是 no-op（`halted` 清不掉） |
| **P3** | W-09 | 静态 | point/cells anchor 不带 `routeId` 时不会更新 `activeRouteId` → `isCovered`/`getConfig` 仍按旧 route |
| **P3** | W-10 | 静态 | validator 与 runtime 对 `streaming.lookaheadM` 的校验不一致（离线放过缺失/非数，runtime 直接 throw） |
| **P3** | W-11 | 静态 | 同时加载的 world.v2 与 world.v3 没有交叉 hash 绑定（v3 只验证自身 contentHash）；anchor 坐标来自 v3、物理来自 v2 |
| **P3** | W-12 | 静态 | `restorePlayerAtS()`（存档恢复）漏 `travelGuard.resetSafe()` / `zone.tickStreaming()`，与其它 teleport helper 不一致 |
| **P3** | W-13 | 静态 | 硬编码：entry vista 概览海拔区间 140–1560 m、全路线 sMax 在 mapData/musicScore 重复常量、启动即加载全部 26 站 collision（34.8 MB / 2094 bodies） |

**一句话判定**：默认 mainline **正常路径**能玩、typecheck / 定向 unit / world validator 全绿、当前数据的 hash/bytes/overlap/nav 统计都自洽；但**故障路径（landmark collision 失败、非 mainline full 入口、慢载流）会直接掉坑或误判 timeout**，而且这些路径没有被现有测试断言覆盖。以上 P1 均有浏览器实测复现，不是推测。

---

## 1. P1 缺陷（实测复现）

### W-01 [P1] 主入口 mainline：岱庙 landmark collision 加载失败 fail-open，出生点无地面 → 无限掉落

**代码路径**

- `src/game/app.ts:4621-4645` — `loadLandmarkCollisions()` 对每个 attraction 的 collision 逐站 `try/catch`；失败只写 `landmarkCollisionErrors` + `this.errors.push('landmark-collision:…')`，然后**继续**。
- `src/game/app.ts:1046` — `if (this.siteRuntimeRequested) await this.initPanorama()`；`initPanorama`（`4535-4561`）里 `await this.loadLandmarkCollisions(registry)` 不抛；catch 只写 `panoramaError`。
- `src/game/app.ts:1063` → `awaitEntryVistaLandmarkGate()`（`4581-4593`）**只看 LOD0/LOD1 是否 ready**，完全不看 collision；`entryVistaLandmarkGateReady` 与 collision 无关。
- `public/data/world.v2.json:1520`（`"courtyardSMax": 284`）与 `:1566-1577`（full-000 `visual:null, collision:null, navigation:{…}`）；`src/world/worldStreamer.ts:1559-1563` 对 `s[1] <= courtyardSMax` 的 cell 把 `collision` 从 requiredLayers 过滤掉（`src/world/worldDatabase.ts:68-75` 同语义）——**s<284 这段唯一的地面就是 landmark collision**（app 注释也这么写，`4539-4541`）。
- 所以 full-000 的 gate 只等 `navigation`（`worldStreamer.ts:1553-1567`），collision 失败不在任何 gate 里。

**复现（Playwright，已实测）**

1. `page.route('**/landmarks/daimiao/collision.json', r => r.fulfill({ status: 404, body: 'nope' }))`；
2. 打开 `/?zone=full&mainline=1&quality=standard`，等 `window.__openworld.state().ready` → **true**；
3. `errors()` = `["landmark-collision:daimiao: HTTP 404 for landmarks/daimiao/collision.json"]`；collision view 不存在；
4. `startForTest()` 后：200 ms `grounded=false, y=150.29` → 800 ms `y=150.98, fallRespawns=1` → 1.5 s `y=152.76, fallRespawns=3`。

对照（同一 URL，不拦 404）：`grounded=true, y=153.975, fallRespawns=0`。

**影响**：默认用户入口（mainline）在单站 collision 失败时**直接不可玩**：无 fatal / 无重试 UI，只有 `errors()` 里一条。触发条件包括 404、CDN 坏版本、sha/bytes 不匹配、JSON 截断——`loadLandmarkCollisions` 的 `catch` 会把它们全部降级成「静默继续」。`loadLandmarkCollisions` 的单站隔离设计可以理解，但 **daimiao collision 是 courtyard 的唯一 load-bearing ground**，不能当作可忽略失败。

**建议方向**：把 daimiao collision 作为 boot 前置门（失败即 fatal + 可重试），或在 courtyard cut 生效前确认 landmark collision 已成功实例化；让 `awaitEntryVistaLandmarkGate` 同时要求 collision loaded。另：给「collision 404」写一条 e2e 断言「不 ready / 明确报错」。

---

### W-02 [P1] 裸 `?zone=full` / `?zone=full&vista=0`：起点落在无 collision 的 courtyard，fallRespawns 持续增长

**代码路径**

- `src/game/app.ts:928` — `siteRuntimeRequested = panoramaRequested || mainlineRequested`（裸 `?zone=full` 两者皆 false）。
- `src/game/app.ts:991` — `entryVistaEnabled = entryVistaEnabledFor(this.zone.id, location.search)`；`src/attractions/entryVista.ts:116-123` 对 `zoneId==='full'` 一律 true（只认 `vista=0` 等 opt-out），**没有要求 mainline/siteRuntime**。
- `src/game/app.ts:1010-1012` — `initialSpawn = entryVistaEnabled ? ENTRY_VISTA.spawn : this.zone.spawn`；`1020-1028` 连 step 8 次并 `recordSafe`。
- `src/game/app.ts:1046` — 只有 `siteRuntimeRequested` 才 `initPanorama()` → `loadLandmarkCollisions`（`4541`）**不执行**。
- `public/data/world.v2.json:1566-1577` + `worldStreamer.ts:1559-1563` + `worldDatabase.ts:68-75` — full-000 没有 route collision；**此时没有任何系统为 s<284 的地面负责**。
- `src/game/app.ts:3464-3476` — `resetPlayer()` 对 `entryVistaEnabled` 的 full 路线也是回 `ENTRY_VISTA.spawn`（同样无地面）。

**复现（Playwright，已实测）**

| URL | 结果（`startForTest()` 之后） |
|---|---|
| `?zone=full&quality=standard` | ready 1.57 s。+100 ms `grounded=false y=152.49 fr=0`；+600 ms **y=153.82 fr=1**；+1600 ms fr=2；+3600 ms **y=152.84 fr=4**。`streaming.loaded=[full-000,full-001]`，`failed=[]`，errors=[] |
| `?zone=full&vista=0&quality=standard` | +1200 ms `grounded=false, y=151.47, s=1.0028, fallRespawns=1` |
| `?zone=full&mainline=1&quality=standard`（对照） | `grounded=true, y=153.975, fallRespawns=0` |

**影响**：这是代码里明确保留的 QA 深链（`app.ts:916-921`、`D-mainline-integration.md:11`），且 4 个 e2e 文件（5 处 URL）就在用它：`tests/b6-camera-e2e.mjs:78`（`?zone=full&quality=standard&camera=third`）、`tests/polish-loco-smooth-e2e.mjs:40`、`tests/audio-experience-e2e.mjs:46/180`、`tests/audio-autoguide-e2e.mjs:58`。它们的断言只看 `boot.ready` / 后续 teleport，**不检查 boot 时是否 grounded**（`b6-camera-e2e.mjs:79-85` 只查 ready/cameraMode/routeMaxS），所以现行 evidence 全绿也掩盖了这一点。按 R 重生也会回无地面的点（entryVistaEnabled 时是 ENTRY_VISTA.spawn，vista=0 时是 zone.spawn s=0.5）。

**建议方向**：`entryVistaEnabled` 与 `siteRuntimeRequested` 必须同时成立（或者反过来：任何 full 入口都装 daimiao collision）；`resetPlayer` 的 ENTRY_VISTA 分支也要受同一个门控。加一条 e2e：boot 后不 teleport，等 1.5 s 断言 `grounded===true && fallRespawns===0`。

---

### W-03 [P1] `awaitTicket()` 把流式逻辑钟加速 ≈3.6×：15 s 的 layerTimeout 在 ≈3.7 s 墙钟就触发 → 慢载 cell 被误判 timeout 并永久 halted

**代码路径**

- `src/game/routeRuntime.ts:194-204` —
  ```ts
  async function awaitTicket<T>(promise: Promise<T>): Promise<T> {
    ...
    for (;;) {
      streamer.tick(16)
      const result = await Promise.race([settled, sleep0().then(() => null)])
      ...
  ```
  每轮只用 `setTimeout(0)` 让出事件循环，却给流式逻辑钟加 **16 ms**；Chromium 嵌套定时器下限 ≈4 ms → 逻辑钟约 **3.6–4× 墙钟**。
- `src/game/app.ts:3300` — `this.zone.tickFrame?.(dt * 1000)` 在 `simulating` 期间**也照跑**（没有 `!this.simulating` 守卫），与 `awaitTicket` 的 tick(16) 叠加。
- `src/world/worldStreamer.ts:2032-2041` — `processTimeouts()` 用 `attempt.timeoutAt = startedAt + cfg.layerTimeoutMs`（`2414`）；`layerTimeoutMs=15000`、`retry.maxAttempts=3`、base 400→800（`public/data/world.v2.json route.streaming`）。
- 进入该循环的两个入口：boot 的初始 gate（`routeRuntime.ts:207-215` + `awaitTicket(initTicket)`）与 `simulate()` 每 tick 的 `ensureCoverage`（`routeRuntime.ts:295-305`、`app.ts:4345/4359`）。

**复现（Playwright，已实测）**

1. `page.route('**/collision/full-025.collider-proxy.json', async r => { await sleep(5000); await r.continue() })`（5 s 的慢响应，远小于 15 s timeout）；
2. 正常 boot `?zone=full&mainline=1&quality=standard` → `startForTest()` → `teleportAtS(5000)`；
3. 调 `window.__openworld.simulate(0.2, { stopAt: 5005 })`；
4. 结果：**墙钟 12,449 ms** 后抛出 `StreamError: layer attempt timed out after 15000ms`；`streamer().failed = [{cellId:'full-025', layer:'collision', code:'timeout', attempts:3}]`；counters `timeouts:3, retries:2, stalls:1`；
5. 事件逻辑钟：`layer.start 822 → layer.failed 15824 (attempt1) → 31273 (attempt2) → 46999 (attempt3, terminal) → cell.failed`。**45 s 逻辑钟只花了 12.4 s 墙钟（3.6×）**。
   也就是说：5 s 的延迟本该在 15 s 预算内成功，却被 3 次 timeout 后终止 → `cell.failed` → `simulate` reject。
6. 同一机制也在 boot 的 `awaitTicket(initTicket)` 上（boot 第一次 gate 载入用同一个 for 循环）。实测给 `generated/nav/cells/full-000.nav.json` 注入 5 s 延迟时，boot 仍能 `ready`（约 20 s、3 次 fetch），但**超时余量从 15 s 缩到 ≈4 s 墙钟**。

**影响**：`simulate()` 是全部 B1/B6 走测、autopilot e2e 的驱动方式；慢网/大 GLB 时 gate 会被提前判 timeout、3 次后 cell 永久 halted（见 W-04）。boot 冷启动 gate 同样受影响。`docs/plans/B3-streamer-v2.md:657` 把 `layerTimeoutMs` 定义为「从 attempt dispatch 起的内部时钟」——内部时钟本身没问题，但 app 的 pump 让它与用户感知的 15 s 脱钩。

**建议方向**：`awaitTicket` 用真实墙钟差（`performance.now()` 增量，cap 250）驱动 `tick(dt)` 而不是固定 16；或把 timeout/stall 计时与调度 tick 解耦。`simulate` 期间应抑制 `frame()` 的 `tickFrame`。补一条「5 s 延迟必须成功」的 e2e。

---

## 2. P2 缺陷

### W-04 [P2] 必需层终态失败后没有用户可达的恢复路径（卡在 gate 前）

- `src/world/worldStreamer.ts:2618-2636` `stopCellAfterTerminal()` 置 `cs.halted=true`；`1298-1325` 的 `retry(cellId)` 是唯一出口；`2576-2589` 终态时 `emit cell.failed`。
- `src/game/app.ts:3389-3392`：`if (this.zone.isCovered && !this.zone.isCovered(this.lastS)) { tickStreaming; return }` → 终端失败后 `isCovered` 永远 false，**玩家按 WASD 不 step、原地卡死**。
- `src/game/routeRuntime.ts:313-321` `retryStreaming()` 仅被 `app.ts:5096` 的 `window.__openworld.retryStreaming` 暴露（安装 API 只在 e2e 构建/调试时）；`app.ts` 未订阅 `stream.stalled` / `cell.failed`（grep：`projectLegacyEvents` 只在 `routeRuntime.ts:56-75` 映射进 snapshot events；`streamingInfo()` 的 `failed` 也未用于 UI）。
- `PLAN-CONFORMANCE-2026-12-21.md:331` 自己也写了「无 UI 重试入口（B3 自述未宣称）」。
- 恢复只能：刷新页面 / `__openworld.retryStreaming()` / 往回走过 `keepBehindM`（full=100 m）让失败 cell 被 evict 后再回来。`updateStall` 在 terminal 时主动清掉计时（`2140-2147`），连 `stream.stalled` 都不会再发。
- **实测**：W-03 探针里 `cell.failed` 后 `simulate` 直接抛 `StreamError`；交互 play 下即永久 frozen。
- **建议**：订阅 `cell.failed`/`stream.stalled`，给「重试加载」按钮 + 自动重试（anchor 重新进入/按钮点击触发 `retryStreaming`），并加 e2e。

### W-05 [P2] runtime 不校验 visual 层的 bytes/sha；两条街的 GLB/collider 同样不校验

- `src/world/streamerLoaders.ts:47-107` `createVisualLayerLoader.load()`：`records.reduce` 只把 manifest `bytes` 用来算进度（`52`, `65`, `84-86`）；`LoadAssetContainerAsync(url, scene, …)`（`62-72`）**直接拿 URL 加载**，没有 fetch bytes → 不比对 `bytes`、不算 sha256。对照：`collisionLoader.ts:151-163`（bytes+sha16）、`navigationLoader.ts:123-129`（bytes+sha16+sha256Full）都做了。
- 契约依据：`docs/plans/B3-streamer-v2.md:84`（S-17 指出运行时层完整性校验缺失是待修项）、`:900`（AC-12「runtime 层 sha/bytes 校验失败有错误码」）。`streamerLoaders.ts` 自己的注释（`110`）只为 collision 写了 AC-12。
- `cityStreet.ts:117-121 / 171-177` 与 `streetCMainline.ts:190-194 / 244-250`：ground collider 与 chunk collider/GLB 全部只 `res.ok` + schemaVersion 就实例化；但 `streetCMainline.ts:116` 强制要求 `glbSha256`/`colliderSha256` 存在，`public/data/city-street/manifest.json` 也声明了 `glbSha256`/`colliderSha256` 却从不用。`parseStreetCMainlineManifest` 校验了这些字段存在但没人消费。
- 数据现状：我已核对 current manifest 的 159 个 collision/navigation 记录 + 92 个 visual 文件（121.6 MB）的 bytes/sha **全部一致**（0 mismatch）——所以这是**防御缺口**而非现存 stale。
- **影响**：CDN/缓存返回旧版本或截断的 GLB 会被静默装进场景（错画面 / 错三角数 / 预算按 manifest 值算而实际不符）；没有 error code / 不能触发重试。streetC / cityStreet 同理（且它们的 collider 决定能否走）。
- **建议**：visual 也走 fetch → bytes/sha 验后从 buffer 装载（或校验 Content-Length/sha），失败抛 `hash-mismatch`；两条街的 sha 字段至少校验。

### W-06 [P2] LandmarkRuntime 从不卸载参观过的站；app.dispose() 不释放 zone / landmark 资源

- `src/attractions/landmarkRuntime.ts:187-199` `loadAttraction()` 把 entry 永久缓存（仅 `disposeStation` 能删，`325-338`）；`updateCamera()`（`311-321`）只切换 `setEnabled`。`disposeStation` / `disposeAll` 在 `src` 中**没有任何调用者**（grep 仅定义）。
- `src/game/app.ts:4718` `tourEnterStation()` → `loadAttraction(attr)`；地图点站 `playStationArrival`（`2503`）也走它。用户点 26 站就加载 26 站的 LOD0+LOD1 容器：world.v3 合计 **LOD0 263.6 MB / 1,963,697 tris（最高单站 daimiao 17650296 B / jingshiyu 26708896 B）**，LOD1 12.9 MB，HLOD 5.4 MB；都是常驻 scene、只按距离切 enabled。
- `src/game/app.ts:3885-3927` `dispose()`：释放 avatar/landscape/entry vista/cityStreet/streetC/audio，但**没有** `this.zone.dispose()`（全 src 只有 `routeRuntime.ts:344` 的定义）、`this.landmarkRuntime?.disposeAll()`、`landmarkCollisions`（`852`/`4637` 的 `CollisionCellInstance` map）（tourOverlay 本身也没有 dispose API）。注释明说「render loop keeps running」——`app.ts:3300` 的 `zone.tickFrame` 会继续跑，streamer 还会继续 dispatch/下载。
- 另：`landmarkRuntime.ts:226-279` `doLoad()` 全程没有 disposed/epoch 检查；`disposeStation()`（`325-334`）在加载中途调用时，`await LoadAssetContainerAsync` 返回后仍会 `addAllToScene` 并把 container/mesh 写进已从 map 删掉的 entry → 僵尸容器（现在 app 不调 disposeStation，属潜在）。
- **建议**：按「当前站 ± 邻站」做 landmark LRU/显式卸载（保留 LOD1/HLOD 亦可）；app.dispose 补 `zone.dispose()`/`landmarkRuntime.disposeAll()`/collision instances release；doLoad 加 disposed token 检查。评估「启动即实例化 26 站 collision：34.8 MB / 2094 proxies（`app.ts:4621-4645`）」的 boot 成本（目前无关卡）。

### W-07 [P2] `loadNavigationManifest()` 的「cell summaries / stats 自洽」校验只在注释里

- `src/world/navigationLoader.ts:153-157` 注释：「The manifest's cell summaries must match the world route cells and its stats must be self-consistent; blocks are NOT loaded here.」
- 实现 `171-176` 只检查：`schemaVersion`、`routeId`、`cells.length === route.cells.length`、`portals.length === route.cells.length - 1`。**没有**逐 cell 比对 `id`/`s`/`block`/`bytes`/`sha256`（manifest.cells[] 有这些字段，例如 street-a `block:'cells/street-a.nav.json', sha256:'53f6…'`），没有 `stats`/`checks` 自洽核对，也没有 `lanes` 核对。也**未校验 `sha256Full`**（record 只有 sha256 16-hex）。
- `loadNavWorld()`（`navWorld.ts:676-712`）随后会用 `createNavGraph(manifest, blocks)` 校验 cell/s 与 node 数，但 `loadNavigationManifest` 作为独立导出（供运行时/API 直接读 portal 表）并不受这层保护。
- **影响**：同基数但来自旧快照的 nav manifest（portal 表/节点映射不同）可以静默通过这个 gate；comment 的承诺给读者错误安全感。
- **建议**：逐 cell 对 route.cells 的 id/s 和 navigation layer record 的 url/bytes/sha 比对，并核对 stats 求和；或删掉注释承诺。

---

## 3. P3 / 代码质量与维护风险

| 编号 | 位置 | 问题 |
|---|---|---|
| W-08 | `worldStreamer.ts:1298-1325`（1319-1322） | `retry(cellId, layer)` 只重置指定层；`cs.halted` 只有在「没有任何 required layer status==='failed'」才清除。若 collision+navigation 都 terminal failed，`retry(cell,'collision')` 后 navigation 仍 failed → halted 仍是 true → `syncDemand` 把它又压回 idle → 空操作。无参 `retry(cellId)`（app 走这条）才有效。 |
| W-09 | `worldStreamer.ts:1010-1012`、`1343-1350`、`1380-1386`、`1545-1551` | `setAnchor({kind:'point' / 'cells'})` 未带 `routeId` 时 `activeRouteId` 保持旧值；`getConfig()/currentConfig()/isCovered()` 都按 `activeRouteId` 取 route config/gate。`refreshPlan` 用 allRoutes 建 plan，`windowFor` 却拿旧 route。app 目前只用 route anchor，属 API 漏洞。 |
| W-10 | `scripts/validate-world.mjs:171` vs `src/world/worldDatabase.ts:42` | validator 只在 `isNum(st.lookaheadM)` 时检查负数，缺失/字符串会被放过；runtime 的 `validateStreamingContract` 直接对非有限数 throw（`streaming-invalid`）。离线 PASS 不等于 loadWorldDatabase 可载入。 |
| W-11 | `app.ts:957` / `4537`；`attractionRegistry.ts:232-239` | v2（worldDb，物理/guide/streaming）与 v3（attractions 的 anchor/views/stationAnchor）各自独立加载；v3 只验自身 contentHash/attractionsHash，**没有比对** `v3.contentHash === worldDb.manifest.contentHash`（当前都是 `7e4c52…`）。若只重烘 v2，anchor 仍来自旧 v3 也无人报错。 |
| W-12 | `app.ts:1958-1973`（调用 1295） vs `4492`/`4514` | 存档恢复 `restorePlayerAtS()` 只 teleport+setS，不调 `travelGuard.resetSafe()`，也不 `zone.tickStreaming(this.lastS)`/`ensureCoverage`（另外两处 teleport helper 都调了）。当前 `vista=0&mainline=1` 恢复时 boot 尚无敌对 `_safe`（1028 的 recordSafe 发生在 collision 加载前，grounded=false → no-op），所以暂未看到事故；但与其它入口的 reset 契约不一致，属定时炸弹。 |
| W-13 | `src/attractions/entryVista.ts:180-183`；`src/ui/mapData.ts:43`；`src/audio/musicScore.ts:27` | 硬编码：elevation 图 `altMin=140, altMax=1560`（当前数据 154–1534 才没溢出），全路线 `sMax=9887.018595794769` 在 mapData / musicScore 与 world.v2 各存一份；world 重新 arc-reparam 后会静默 stale。 |
| W-14 | `landmarkRuntime.ts:226-279` / `325-334` | `disposeStation()` 在 `doLoad()` 在途时无法取消：await 返回后仍 `addAllToScene` + 写已删除的 entry → 资源泄漏；目前 app 不调它，潜在。 |
| W-15 | `app.ts:4621-4645` | 启动即遍历 26 站 `collision.state==='ready'` 全部 fetch+verify+instantiate：**34.8 MB JSON / 2094 proxies** 在任何站被访问前就建体（`loadLandmarkCollisions` 不是按站 lazy）。当前 mainline 首可操作预算（目标 ≤10 s 冷启）下这是显著固定成本；未见按需加载/卸载。 |

---

## 4. 已核对、未发现问题的点（避免误报）

- **typecheck**：`node node_modules/typescript/bin/tsc --noEmit` → exit 0。
- **定向 unit**（13 个文件：worldStreamer / worldDatabase / navGraph / navWorld / b2Runtime / b2CollisionAdoption / playerB5 / cameraRig / travelGuard / panoramaRuntime / entryVista / attractionContract / b4Navigation）：`tests 188 / pass 186 / fail 0 / skipped 2`（2 skip 是已注明的 legacy collision 过渡用例 `b2CollisionAdoption.test.mjs:591,635`）。
- **world validator**（report 写到 `%TEMP%\review-world-validation.json`）：exit 0；3 routes / 80 cells；B4 nav 3 route PASS；G2 arc-length PASS；warnings 242（显式 null 层）。未发现当前数据 hash/schema 违规。
- **数据自洽重算**：v2 contentHash == sha16(JSON.stringify(routes))；v3 routes 与 v2 逐字节一致；attractionsHash 重算一致；159 个 collision/navigation record 文件 bytes+sha 全对；92 个 visual 文件共 121.6 MB bytes+sha 全对（**尽管运行时 visual 不验**）；全 65 份 full collision doc 的 `overlapM` == route streaming `groundOverlapM` 且 s 边界一致；nav 统计（nodes/edges/portalEdges）与逐块重算一致；3 路由 80 块共 148,435 条 block edge + 539 条 portal edge 的 cost 与 3D 欧氏距离一致（ratio 1.0000，A* 启发式可采纳）。
- **world.v3 26 站**：`navigation.entry === stationAnchor` 全对（0 mismatch），`stationAnchor.s === s` 全对。
- **流式状态机**：unit 覆盖 U-01…U-23 全过（anchor 窗口/方向、gate-first、dedupe、abort 晚到、退避、timeout/stall、teleport hold/回滚、switchRoute、budget/LRU、dispose、preload、pause）；未发现我对这些路径的静态异议。
- **collision 数值**：`boxExtentsFromHalfExtents` = 2×half（F-01 修复在）；capsule/cylinder/convex/trimesh 构造与 world 坐标一致；dispose 顺序 body→shape→tempMesh→node 与 idempotent 标志、超时后 late resource 的 discard 均合理。
- **travelGuard / playerController / cameraRig**：边缘探针方向与 playerController 的 forward/strafe 约定一致（`travelGuard.ts:78-84` vs `playerController.ts:378-379`）；coyote/jump buffer/ground follow/surfaceGap 与相应测试匹配；未发现新逻辑错误。
- **courtyard cut 的 requiredLayers 过滤**（worldStreamer/worldDatabase/validator 三处）语义一致；full-000 仅缺 collision/visual 是数据设计的预期（问题在于谁负责 ground：见 W-01/W-02）。

---

## 5. 复现脚本与证据

所有探针均在 `%TEMP%\review-world-probe*.mjs`（临时文件，不属于仓库），用 Playwright（Chromium headless, `--use-angle=d3d11`）连接当时运行在 `http://127.0.0.1:4180` 的 Vite dev server；故障通过 `page.route(...)` 在浏览器侧注入，不改仓库文件。要点：

```js
// W-01: daimiao collision 404 → mainline ready 但仍掉
await page.route('**/landmarks/daimiao/collision.json', r => r.fulfill({ status: 404, body: 'nope' }))
await page.goto('http://127.0.0.1:4180/?zone=full&mainline=1&quality=standard')
// → ready=true; errors()=["landmark-collision:daimiao: HTTP 404 ..."]
// → startForTest(); 200/800/1500ms: grounded=false, fallRespawns 0→1→3

// W-02: 裸 ?zone=full / vista=0
await page.goto('http://127.0.0.1:4180/?zone=full&quality=standard')
// → startForTest(); 100ms grounded=false y=152.49 fr=0; 600ms fr=1; 3600ms fr=4
// 对照 ?zone=full&mainline=1: grounded=true y=153.975 fr=0

// W-03: 5s 慢 collision → 15s timeout 在 ~3.7s 墙钟触发
await page.route('**/collision/full-025.collider-proxy.json', async r => { await sleep(5000); await r.continue() })
await page.goto('http://127.0.0.1:4180/?zone=full&mainline=1&quality=standard')
// startForTest(); teleportAtS(5000); simulate(0.2,{stopAt:5005})
// → wall 12449ms; StreamError "layer attempt timed out after 15000ms"
// → failed=[{full-025,collision,timeout,attempts:3}]; counters.timeouts=3
// → events at: 822 start → 15824/31273/46999 failed (15002/15005/14986 logical)
```

**局限**：没有跑会写 evidence 的完整 e2e；没有做长跑/内存实测（W-06 的 263.6 MB 是 manifest 的 LOD0 字节总和，不是实测 RSS）；headless dev host 的单次实测存在时序抖动，但 W-01/W-02 的 grounded/fallRespawns 与 W-03 的 3.6× 比值是同一 session 内对照得到的；未对 GPU / 真实网络限速做测试。
