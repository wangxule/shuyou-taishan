# BUGFIX B · WORLD / AUDIO（task-140）

> 修复者：bugfix-world-audio · 2026-12-21 07:57–08:45 +08
> 依据：`docs/audits/REVIEW-WORLD.md`（W-01/W-02/W-03/W-06/W-07）+ `docs/audits/REVIEW-GAMEPLAY-AUDIO.md`（GA-01/02/03/04/05/07/08/10）
> 性质：源码修复 + 回归测试。**未做 gate 重绑，未用 git**。
> app.ts 分时窗口：bugfix-core-ui（task-139）08:01 先改完并交还 → 本线 08:10 一次性 patch → 验证后交还 pano-p1-runtime（task-142）。

---

## 0. 结论

| ID | 严重度 | 状态 | 一句话修复 | 回归证据 |
|---|---|---|---|---|
| W-01 | P1 | ✅ 已修 | 岱庙 collision 进入 boot gate；缺 collision → `assertCourtyardGround()` 抛错 → 不 ready + fatal 可见 + errors 含 404（不再 fail-open） | e2e `w01.*`（4 checks） |
| W-02 | P1 | ✅ 已修 | `siteRuntimeRequested` 纳入所有 `zone=full` 入口 → 裸 full / vista=0 也加载 26 站 landmark collision → 出生 grounded、0 fall | e2e `w02.bareFull.*` / `w02.vista0.*`（10 checks） |
| W-03 | P1 | ✅ 已修 | `awaitTicket` 用真实墙钟 dt（capped 250ms）而非固定 16ms；simulating 期间 frame 不再额外 `tickFrame` | e2e `w03.*`（5 checks）：5 s 慢 collision → 5065 ms、60 ticks、0 timeout |
| W-06 | P2 | ✅ 已修 | LandmarkRuntime LRU（`maxLoadedStations`，app 传 3）+ dispose 竞态防护；`app.dispose()` 补 zone / landmarkRuntime / landmarkCollisions 释放 | e2e `w06.*`（2 checks）+ `ga08.zone*` |
| W-07 | P2 | ✅ 已修 | `loadNavigationManifest` 逐 cell 比对 id/s/block/bytes/sha/计数 + stats/checks/portals/lanes 自洽 | unit `b4Navigation` 新增 3 条（13/13 过） |
| GA-01 | P1 | ✅ 已修 | `playGuide` 引入 generation token（`_guideRequestSeq`）；await 后 stale 即 abort；stopGuide/setAutoGuide(false)/dispose 反效；duck 不再泄漏 | unit `panoramaAudio` 新增 5 条（44/44 过） |
| GA-02 | P2 | ✅ 已修 | AudioBus pause/resume 生命周期串行（seq + 队列 + 等 idle）；await 后按最新状态收敛 | unit `audioBus` 新增 3 条（22/22 过） |
| GA-03 | P2 | ✅ 已修 | `fixedTick()` 在 `screen==='paused'` 时整体冻结；`enterPause()` 先 `player.haltHorizontal()` | e2e `ga03.*`：暂停 1.2 s 后 simTicks/s/x/z/avatar 全不变 |
| GA-04 | P2 | ✅ 已修 | `simulate()` 走 `gameplay.advance(..., { tickTimeWeather: timeCycleEnabled !== false })`；`advance` 新增可选 opts | e2e `ga04.*`：pinned minute 600→600（sim 150 ticks 仍走），unpinned 600→602 |
| GA-05 | P2 | ✅ 已修 | 脚步声复用 AudioBus 的 context + `sfx` leaf input；standalone sink 才 resume/close 自己的 ctx；音量不再二次衰减 | unit 新增 5 条（11/11 过）+ e2e `ga05.*` |
| GA-07 | P3 | ✅ 已修 | `applyWetness` 缓存 `(wetness, materials.length)`，不变则跳过全量扫描；`touchedWetMaterials` 改 Set | unit `weatherVisual` 新增 1 条（31/31 过） |
| GA-08 | P3 | ✅ 已修 | `app.dispose()` 补 npcPopulation/weatherVisual/landmarkRuntime/landmarkCollisions/tourOverlay/gameplayUi/gameplayAudio/audioBus；新增 `GameplayUi.unmount()`、`TourOverlay.dispose()` | e2e `ga08.*`（9 checks）+ `avatar-app-e2e` 70/70 |
| GA-10 | P3 | ✅ 已修 | `withTx` 快照/回滚 `dialogue.visited`（`visitedSnapshot/restoreVisited`）；`replaceState` 清 visited | unit `gameplayCore` 新增 1 条（52/52 过） |

**未修 / 留给后续**（非本线 top 范围，如实记录）：

- **W-04（P2）**：必需层终态失败后仍无用户可见的「重试加载」按钮（`retryStreaming` 仍只在 e2e API）。本次 W-01 把 daimiao collision 失败改为 fatal + 明确文案（刷新可恢复），但没有新 UI。
- **W-05（P2）**：visual 层 / 两条街的 bytes+sha 运行时校验未做。
- **W-08/W-09/W-10/W-11/W-12/W-13**：未做（其中 W-12 `restorePlayerAtS` 的 `travelGuard.resetSafe()` 由 bugfix-core-ui CUI-14 已补）。W-14 的「disposeStation 在途」部分已在本线修（`isEntryCurrent`）。
- **GA-06**：与 CUI-04 同一问题，已由 bugfix-core-ui 修复（本线未重复改）。
- **GA-09（P3）**：未改。`validateGameplayContent` 若严格校验 objective target 引用会打破 `tests/fixtures/gameplayCore.content.json`（该 fixture 有意含 `photo`/`time` objective 且无 `regions`），需先决定 photo/time objective 的生产者/契约，故本次未动。
- **GA-07 附注**：`writeTarget` 的 `scene.fogEnabled = true` 仍无条件写；未改（需单独确认 fog baseline 语义）。
- **GA-08 附注**：`settingsPanel / pauseMenu / saveManager / mapPanel / photoUi / tour` 等其它 UI/对象的 dispose 仍未覆盖（本次只补审计点名的 + tourOverlay/gameplayUi）。

---

## 1. 逐项修复（file:line 为改后行号）

### W-01（P1）— 岱庙 collision 失败 fail-open → 出生无限掉落

**根因**：`loadLandmarkCollisions()` 单站 `try/catch` 后继续；`awaitEntryVistaLandmarkGate()` 只看 LOD0/LOD1；`full-000` 在 courtyard cut（s<284）没有 route collision，出生点唯一地面是 landmark collision。404 之后仍 `ready=true` → 掉出 `lowestAllowedY` → fallRespawns 增长。

**修复**（`src/game/app.ts`）
- 新增 `daimiaoCollisionState()`（L4740）与 `assertCourtyardGround()`（L4752）：`requestedZone==='full'` 时若 `landmarkCollisions.get('daimiao')` 不存在/已 disposed → 抛 `Error('岱庙地坪碰撞未加载（courtyard spawn 无地面）: <原因>')`。
- `init()`：`awaitEntryVistaLandmarkGate()` 之后、`ready=true` 之前调用 `assertCourtyardGround()`（L1082）→ 进入原 catch → `showFatal` + `errors.push(...)`，`ready` 保持 false。
- `awaitEntryVistaLandmarkGate()`（L4711）与 `entryVistaLandmarkGateView()`（L4720）把 `collision.ready` 并入 `ready`；`EntryVistaLandmarkGateInfo` 新增 `collision: 'ready'|'missing'` + `collisionError: string|null`（L664+）。`entryVista().landmarkGate` 现在如实反映 collision。

**验证**（`tests/bugfix-world-audio-e2e.mjs` 场景 W-01，`page.route('**/landmarks/daimiao/collision.json', 404)`）：
- 3.1 s 内 `#fatal-layer` 可见、`window.__openworld.state().ready === false`；fatal 文案 = `岱庙地坪碰撞未加载（courtyard spawn 无地面）: HTTP 404 for landmarks/daimiao/collision.json`；`__openworldApp.errors` 含 `landmark-collision:daimiao: HTTP 404 …`。

### W-02（P1）— 裸 `?zone=full` / `?zone=full&vista=0` 起点无 collision → 持续 fallRespawns

**根因**：`siteRuntimeRequested = panoramaRequested || mainlineRequested`，裸 full 两者皆 false → 不 `initPanorama()` → 不加载 daimiao collision；但 `entryVistaEnabledFor('full', …)` 仍 true → 出生在无 collision 的 courtyard。

**修复**：`src/game/app.ts:938-943` — `siteRuntimeRequested = panoramaRequested || mainlineRequested || requestedZone === 'full'`。现在任何 full 入口都 `initPanorama()` → 加载 26 站 landmark collision（含 daimiao 地坪）。

**验证**（e2e `w02` 两组）：
| URL | ready | collision | 出生 1.5 s 后 |
|---|---|---|---|
| `?zone=full&quality=standard` | 3.4 s | loaded 26/26 | grounded=true y=153.988 s=0 fallRespawns=0 errors=[] |
| `?zone=full&vista=0&quality=standard` | 2.9 s | loaded 26/26 | grounded=true y=153.987 s=1 fallRespawns=0 errors=[] |

副作用：bare full / vista=0 的 QA 深链现在也加载 26 站 landmark collision + tour runtime（本地磁盘 ~1–2 s）；e2e 深链仍可正常 boot。

### W-03（P1）— `awaitTicket()` 把流式逻辑钟加速 ≈3.6× → 5 s 慢请求被判 15 s timeout

**修复**：
- `src/game/routeRuntime.ts:194-212`：`awaitTicket` 记录 `lastAt = performance.now()`，每轮 `dt = clamp(now-lastAt, 0, 250)` 再 `streamer.tick(dt)`（不再 `tick(16)`）。boot 初始 gate 与 `simulate()` 的 `ensureCoverage` 共用该函数。
- `src/game/app.ts:3379`：`frame()` 里 `if (!this.simulating) this.zone.tickFrame?.(dt * 1000)` — simulate 期间由 `awaitTicket` 独占墙钟，避免 2× 逻辑钟。

**验证**（e2e `w03`：`page.route('**/collision/full-025.collider-proxy.json', sleep 5000)` → `teleportAtS(5000)` → `simulate(1.0,{stopAt:5005})`）：
- delayed=1，wall=**5065 ms**，`simulate` 返回 60 ticks（endS 5000.63→5002.63），**无 StreamError**；`streaming.failed=[]`，`counters.timeouts=0, retries=0, stalls=1, errors=[]`。
- 旧行为（审查实测）：≈12.4 s 后抛 `StreamError: layer attempt timed out after 15000ms`、failed=[full-025 collision timeout attempts:3]。

### W-06（P2）— LandmarkRuntime 永不卸载 + 在途 dispose + app.dispose 不释放 zone

`src/attractions/landmarkRuntime.ts`：
- 新增 `LandmarkRuntimeOptions.maxLoadedStations`（可选；0/缺省 = 不限制）。`loadAttraction` 记录 `entry.touch`，`_evictOverflow(keepId)` 按 LRU 淘汰（不淘汰 keepId / activeStationId / 在途 promise）→ `disposeStation`。
- `isEntryCurrent(entry)` 在 `doLoad` 每个 await 后（GLB 返回后）检查：entry 已被 disposeStation/disposeAll 摘除时，迟到 container `dispose()` 后 return，不再 `addAllToScene` 写入僵尸 entry（W-14）。
- `app.ts:4663`：`new LandmarkRuntime(..., maxLoadedStations: 3)`（当前 + 最近 2 站）。

`app.ts` dispose（`W-06 / GA-08`，L4019 起）：`landmarkRuntime.disposeAll()` + 清 `landmarkCollisions`、`zone.dispose()` 等，详见 GA-08。

**验证**（e2e `w06`，裸 full）：依次 `enterStation(daimiao, daizongfang, guandimiao, yitianmen)` → resident 列表 `[daimiao] → [daimiao,daizongfang] → [daimiao,daizongfang,guandimiao] → [daizongfang,guandimiao,yitianmen]`（≤3）；再 `enterStation('daimiao')` → 3 resident 且 `status=ready, lod0/lod1=ready, errors=0`。

### W-07（P2）— `loadNavigationManifest()` 的注释承诺未实现（只比数组长度）

`src/world/navigationLoader.ts:178-258` 新增校验（全部 throw 带明确文案）：
- 逐 cell：`id`、`s`、`block`（对 world 记录的 url）、`bytes`、`sha256`（记录 16 位前缀 + `sha256Full` 全长）、`nodeCount/edgeCount/firstNodeId/lastNodeId` 对 `cell.layers.navigation`、`nodeCount === stationCount * lanes.length`；
- portals：逐条 `fromCell/toCell` 顺序、`s === from.s[1]`、edges 数组；
- stats：`cells/stations/nodes/portals/portalEdges/edges` 与逐 cell 求和一致（`edges = Σcell.edgeCount + Σportal.edges`）；`edgesByKind` 求和 = edges 且 portal = portal edges；
- checks：`cellCount/stationCount/nodeCount/edgeCount/portalCount/portalEdgeCount` 对实际值、`allPassed!==false`、`edgesByKind` 对 stats；
- route.navigation.stats / portals / portalEdges / lanes 与 manifest 互校。

**验证**：`tests/unit/b4Navigation.test.mjs` +3 条（sanity clone 可过；cell id/s/block/bytes/sha/nodeCount/firstNodeId 漂移）；stats/checks/portal/lanes/stationCount 漂移；原 10 条全过 → **13/13**。

### GA-01（P1）— `AudioExperience.playGuide()` 异步重入/取消失效（旁白重叠 + duck 永久泄漏）

`src/audio/audioExperience.ts`：
- 新字段 `_guideRequestSeq`（L249）。`playGuide` 在 `_ensureGuide()` 前 `const seq = ++_guideRequestSeq`，并在 **两次 await 后** 检查 `seq !== _guideRequestSeq || _disposed || !_started → return false`（L462、L485）→ stale 请求不建 source/duck。
- `stopGuide`（L528）、`dispose`（L321）递增 seq；`setAutoGuide(false)` 在 `_autoStartingId !== null`（自动旁白加载中）时递增 seq（L372），手动的 pending 仍照常播放。
- `_loadClip` 失败时只有仍是最新请求才 pushError。
- 只有 `_guidePlay.source === source` 的 onended 才触发 `_finishGuide`（原有），duck 的唯一持有者仍为当前 play。

**验证**（`tests/unit/panoramaAudio.test.mjs` +5）：并发 playGuide（A 慢 / B 快）→ A=false、B=true、1 duck(owner=daizongfang)、只多 1 source；finish 后 duck releasing → releaseAll 后 0 且 music gain 恢复；加载中 stopGuide → 无 source/duck；加载中 setAutoGuide(false) → 取消；手动加载中 setAutoGuide(false) → 仍播放；加载中 dispose → 无 source/duck。

### GA-02（P2）— `AudioBus.pause()/resume()` 异步竞态（paused 与 ctx.state 脱节）

`src/audio/audioBus.ts`：
- 字段 `_lifecycleSeq`、`_lifecycleTail`（L380-381）；`pause()`（L444-466）与 `resume()`（L468-492）各自 `seq=++_lifecycleSeq` 并 `_enqueueLifecycle(task)`；task 在真正执行时若 `seq !== _lifecycleSeq`（已被更新的请求覆盖）直接 no-op；await 后按最新 `_paused` 状态重查；失败时只在仍是最新请求才回滚 `_paused` 并抛出。
- 两个调用共享 tail：`_whenLifecycleIdle()` 等所有已排队（包括等待中新增的）任务收敛后，才 `_emitChange()` 返回 → 调用者返回时 `paused` 与 `ctx.state` 必然一致。
- `dispose()` 递增 seq（L528），使在途/排队任务失效。

**验证**（`tests/unit/audioBus.test.mjs` +3）：deferred suspend 期间 resume → paused=false 且 ctx 最终 running；deferred resume 期间 pause → paused=true 且 ctx 最终 suspended；连续 5 次快速切换收敛到最后请求。旧 2 条回滚测试仍过（22/22）。

### GA-03（P2）— 暂停只冻结世界时钟，fixedTick 仍推进 NPC/玩家残余位移/动画

`src/game/app.ts`：
- `fixedTick()` 开头（L3449）：`if (this.gameRoot.state === 'paused') return` — 与 `tickGameplayClock` 的 screen guard 对齐；`frame()` 只保留相机/FX/HUD 等表现层。
- `enterPause()`（L2943）：`this.player?.haltHorizontal?.()` — 立即清掉残余水平速度（暂停期间 fixedTick 不跑，否则恢复后会滑行）。

**验证**（e2e `ga03`，street + 真 `#start-btn` 点击 + pointer lock）：W 跑 900 ms（speed=2.2, avatar=walk, simTicks=111）→ Esc → 300 ms 后 paused；再等 1.2 s：**simTicks 111→111**、s/x/z 与 avatar 状态 `walk` 全部不变；恢复后 screen=playing。

### GA-04（P2）— `timeCycleEnabled=false` 被 `simulate()` 绕过

- `src/ui/gameplayController.ts:402-409`：`advance(dtSec, s, opts: { tickTimeWeather?: boolean } = {})`，默认行为不变（既有调用 `c.advance(30, s)` 仍 tick timeWeather）。
- `src/game/app.ts:1472`：`this.gameplay.advance(FIXED_DT, this.lastS, { tickTimeWeather: this.settings.timeCycleEnabled !== false })`。

**验证**（e2e `ga04`，mainline + `teleportAtS(300)`）：`settingsUpdate({timeCycleEnabled:false})` → minute=600/pinned=true；`simulate(2.5)` 150 ticks，s 300.68→305.70，**minute 600→600**；重新 enable 后 `simulate(2.5)` → minute 600→602。

### GA-05（P2）— 脚步声用独立 AudioContext，绕过共享 AudioBus/暂停/混音

`src/game/avatarFootsteps.ts`：
- 新增 `FootstepAudioBusLike`、`WebAudioFootstepSinkOptions`（`factory` / `bus`）；`WebAudioFootstepSink` 的 `bus` 模式：`getContext()` 取共享 ctx（bus 未 start 则本次静默、下次重试）、`getInput('sfx')` 作为 destination；`ownsContext=false` → **不 resume**、dispose **不 close** 共享 ctx。
- `AvatarFootstepsOptions.bus` + 默认 sink 用 `new WebAudioFootstepSink({ bus })`。

`src/game/app.ts`：
- `ensureAvatarFootsteps()`（L3897）传 `bus: this.audioBus`；
- `avatarFootstepVolume()`（L3885）：有 audioBus 时返回 1（master×sfx×mute 已由 bus 应用，避免二次衰减）；无 bus 的 fallback 保持原逻辑。

**验证**：`tests/unit/avatarFootsteps.test.mjs` +5（共享 ctx 路由到 sfx input、不 resume/不 close；pause 后 audioState=suspended；bus 未 start 不建第二 ctx；standalone sink 仍 resume+close 自己的 ctx；真实 AudioBus.pause() 挂起同一 ctx、dispose 只 close 一次）→ 11/11；e2e `ga05.*`：走路时 `avatarFootsteps().audioState=running`；Esc 后 `audioState=suspended` 且 bus suspended/paused=true；resume 后 running。

### GA-07（P3）— `WeatherVisual.applyWetness` 每 60 Hz 全量扫 material（湿态 O(n²)）

`src/game/weatherVisual.ts`：
- `touchedWetMaterials` 改 `Set<Material>`（O(1) has/add）。
- `applyWetness()` 增加缓存 `wetnessApplied` + `wetnessMaterialsSig`（存 `materials.length`）：相同 wetness 且 material 数量未变 → 直接 return（0 次 classify/写值）。新材质（数量变化）或 wetness 变化 → 重扫。`dispose()` 清缓存。

**验证**：`weatherVisual.test.mjs` +1（用 Proxy 统计 scene.materials 元素读取：首次 wet apply 有读取，随后 20 次相同 view 无 per-material 读取；新增材质后 wetMaterialCount 2→3；wet→dry 恢复；dry→wet 不读 stale cache）→ 31/31。

### GA-08（P3）— `app.dispose()` 清理不完整

`src/game/app.ts:4019-4044` 在 dispose 末尾补：`npcPopulation.dispose()`、`weatherVisual.dispose()`、`landmarkRuntime.disposeAll()`、`landmarkCollisions` 逐 instance dispose + clear、`tourOverlay.dispose()`、`zone.dispose()`、`gameplayUi.unmount()`、`gameplayAudio.dispose()`、`audioBus.dispose()`；并把对应字段置 null。
新增：`src/ui/gameplayUi.ts:170 unmount()`（移除 `#gameplay-root` + listener 状态复位）；`src/ui/tourOverlay.ts:183 dispose()`（移除 overview/bar/#tour-open-btn + `tour-active` body class）。

**验证**：e2e `ga08`（street）：`before.meshes 150 → after 0`、`streaming.loaded=[]`、`#gameplay-root` 消失、`weatherVisual()=null`、`npcPopulation()=null`、`audioBus.closed=true`、`state().ready` 仍 true、dispose 第二次不抛、之后 400ms `errors()=[]`。
`tests/avatar-app-e2e.mjs` 的 `dispose.sceneCleaned` 断言同步更新：skinned−3 / skeletons−1 / animationGroups−9 仍精确，mesh delta 改为 ≥8（因 zone visuals 也被释放）→ 重跑 **70/70 PASS**（dispose 后 meshes=0, transformNodes=1）。

### GA-10（P3）— 事务回滚不还原 `visited`

`src/gameplay/dialogue.ts:235-241` 新增 `visitedSnapshot()` / `restoreVisited()`；`src/gameplay/runtime.ts`：`withTx` 捕获 `visited`（L354）并在 catch 回滚时 `restoreVisited(visited)`（L366）；`replaceState` 清 `restoreVisited([])`。

**验证**：`gameplayCore.test.mjs` +1 — 开始/取消 dlg.guanmiao 后 visited=['greet']；`rt.withTx(() => { rt.dialogue.start('dlg.tea'); throw … })`（模拟同一事务内先访问节点再失败）→ `visitedNodes===['greet']`、cursor=null。
> 说明：当前公开流程里 `visited.push` 发生在 node effects 成功之后，我没找到能自然产生「脏 visited」的公开复现；此修复让回滚快照与 cursor 同源，属结构性修补（原审计为静态发现）。

---

## 2. 测试与验证

| 验证 | 命令 | 结果 |
|---|---|---|
| Typecheck | `node node_modules/typescript/bin/tsc --noEmit` | exit 0 |
| Unit 全量 | `npm run test:unit` | **1037 tests → 1035 pass / 0 fail / 2 skipped**（新增 18 条：GA-01×5、GA-02×3、GA-05×5、GA-07×1、W-07×3、GA-10×1） |
| 新 e2e | `node tests/bugfix-world-audio-e2e.mjs` | **47/47 PASS** → `test-results/bugfix-world-audio-e2e.json` |
| avatar e2e | `node tests/avatar-app-e2e.mjs` | **70/70 PASS**（更新 dispose 期望）→ `evidence/p1-avatar/app-e2e.json` |

`tests/bugfix-world-audio-e2e.mjs` 场景与关键样本（详见 JSON `samples`）：
- `w02.bareFull` / `w02.vista0`（10 checks）：ready 3.4s/2.9s；collision 26/26；grounded=true；fallRespawns=0。
- `w01`（4 checks）：404 → fatal visible / ready=false / fatal 文案 / errors 列表。
- `w03`（5 checks）：5 s delay → wall 5065 ms、60 ticks、endS 5002.63、timeouts 0、failed []。
- `ga04`（4 checks）：pinned 600→600；150 ticks 仍走（300.68→305.70）；unpinned 600→602。
- `ga03`+`ga05`（11 checks）：walk speed 2.2 / avatar walk → Esc paused → 1.2 s 冻结（simTicks 111→111）；footstep/bus suspended → resume running；0 errors。
- `ga08`（9 checks）：dispose 幂等 / meshes 150→0 / stream cleared / DOM 移除 / weather,npc null / audioBus closed / state 可读 / errors 0。
- `w06`（4 checks）：LRU 4 站 → 3 resident；evicted daimiao 重入 → ready。

### 既有 e2e 回归（本轮跑过）

| 套件 | 结果 | 备注 |
|---|---|---|
| `scripts/check-e2e.mjs`（smoke → probe-state → b6-camera-e2e → b4-npc-e2e → c-slice-e2e） | smoke 4/4 case；probe-state / b6-camera-e2e / b4-npc-e2e 全过；c-slice-e2e 首次 307/309 | 2 fail = `reload.playerPositionRestored`（s 1807.6→1654.6）与级联 `map.playerMarkerFollowsTeleport`；**单独复跑 c-slice-e2e → 309/309 PASS**（当时其它 agent 同机跑 e2e / dev-server 抖动，非稳定复现；复跑后 `evidence/c-slice-e2e.json` 已为 PASS 版本） |
| `tests/d-mainline-e2e.mjs` | **450/450 PASS**（复跑） | 首跑 449/450：仅 `errors.console` 一条 `ERR_INVALID_HTTP_RESPONSE`（网络抖动）；复跑 450/450。含 `optin.plainFullRouteHasNoGameplay` / `optin.plainFullRouteNoErrors`（W-02 改动后裸 full 仍无 gameplay、0 errors） |
| `tests/entry-vista-e2e.mjs` | **77/77 PASS** | 新 gate 字段 `collision:'ready'`、`collisionError:null`；delayed landmark gate 仍按原时序（gate.delayedLandmarkFullyReady / delayedEstablishingAfterLoad 通过）；optout old spawn 通过 |
| `tests/audio-experience-e2e.mjs` | **44/44 PASS** | 含 pause.busSuspended / pause.resume |
| `tests/audio-autoguide-e2e.mjs` | **47/47 PASS** | |
| `tests/avatar-app-e2e.mjs` | **70/70 PASS** | dispose.sceneCleaned 期望同步更新（GA-08）|

> 说明：本轮未跑（时间/范围所限）其它 panorama/pano-* e2e（panorama-e2e、pano-config-ui-e2e、pano-* 系列）。W-06 LRU 的 app 行为已由 `bugfix-world-audio-e2e` 的 `w06.*` 场景覆盖（4 站→3 resident、evicted 重入 reload）；pano-p1-runtime W24 会进一步接管 landmark 流式。

### W24（task-142）集成后复验（09:15–09:25）

- pano-p1-runtime 交还 app.ts **06bc3ff6d5c383b8… / 273984 B**；核对我的 W-01/W-02/GA-03/04/05/08 代码全部仍在。W24 把 `maxLoadedStations` 3→8（s-window 流式为主，`maxResident=4`），daimiao 加载移入 W15 gate 的 `ensureSiteLoaded`。
- `tests/bugfix-world-audio-e2e.mjs` 适配 3 条断言（适配 W24 流式语义，非放宽 bug 判定）后复跑 **47/47 PASS**：
  - `w02.*`：W24 起 collision 按 s 流式（boot 只载 1 站）→ 断言改为 `collision.loaded && daimiaoCollision.loaded && loadedStations>=1`；grounded / fallRespawns=0 不变。
  - `w06.*`：改为 `siteStream().resident.length <= 4` + LandmarkRuntime LRU cap 8、never all 26；round 后 counts n=1,1,2,3；重入 daimiao → ready、resident=1。
- `tsc --noEmit` OK；本线相关 unit 文件（panoramaAudio/audioBus/avatarFootsteps/weatherVisual/gameplayCore 5 个）全过；b4Navigation 5 条失败 = W23/W28 重烘后的旧 world 快照 pin（见下）。
- ⚠️ **全量 `npm run test:unit` 在 W24 后 = 1053 tests → 1025 pass / 26 fail / 2 skipped**（W24 之前 f96c4e67 时 = 1037 → 1035 pass / 0 fail）。pano-p1-runtime 复核确认：26 条均为 **W23/W28 重烘后的旧 world 快照 pin 漂移**（world.v2 contentHash `7e4c5242…` → `2012082d530306d1`、nav 计数 nodes 39126 → 66738、colliderProxy/b2、mapData、dMainline catalog、B4 S12 manifest 等），非 W24、非本线；pano 在 W24 前（08:50，1051 tests）已看到 29 fail。已告知 lead，待 W23/W28 owner 或 lead 统一 rebind。
- 上表 §3 的 app.ts 指纹为 bugfix 交付时（f96c4e67…）；W24 后最终为 06bc3ff6…。

---

## 3. 改动文件（sha256 前 16 位 / bytes）

| 文件 | bytes | sha256[:16] |
|---|---|---|
| `src/game/app.ts` | 257343 | `f96c4e671c8038e9` |
| `src/audio/audioExperience.ts` | 31476 | `9a007559f3bcdb7b` |
| `src/audio/audioBus.ts` | 36651 | `77b9c76b33540345` |
| `src/game/avatarFootsteps.ts` | 14974 | `384e5a55e464025b` |
| `src/game/weatherVisual.ts` | 35693 | `8b6649b41466bf96` |
| `src/game/routeRuntime.ts` | 15650 | `bb844773ff78d65a` |
| `src/world/navigationLoader.ts` | 18251 | `9cadfa64e0ff8fa6` |
| `src/attractions/landmarkRuntime.ts` | 15765 | `3e45d60470a3a481` |
| `src/gameplay/dialogue.ts` | 12261 | `7596b7863d14ba5a` |
| `src/gameplay/runtime.ts` | 22585 | `e8aa25502dd125a2` |
| `src/ui/gameplayController.ts` | 27618 | `6f4be85c19074942` |
| `src/ui/gameplayUi.ts` | 52113 | `381a7b28115ada43` |
| `src/ui/tourOverlay.ts` | 16844 | `8ab2d59954691e3a` |
| `tests/bugfix-world-audio-e2e.mjs`（新） | 20279 | `f3714897ba9ca665` |
| `tests/unit/panoramaAudio.test.mjs` | 49430 | `1ece6293268404c7` |
| `tests/unit/audioBus.test.mjs` | 32962 | `13c1bbb6c6104063` |
| `tests/unit/avatarFootsteps.test.mjs` | 12316 | `ce48cf336e099ed4` |
| `tests/unit/weatherVisual.test.mjs` | 33154 | `3e50033390365d4f` |
| `tests/unit/b4Navigation.test.mjs` | 26458 | `f5d4581008349e68` |
| `tests/unit/gameplayCore.test.mjs` | 70239 | `3fc0f178f8a8e992` |
| `tests/avatar-app-e2e.mjs` | — | 仅 dispose.sceneCleaned 期望（≥8） |
| `test-results/bugfix-world-audio-e2e.json` | — | e2e 报告 |
| `evidence/p1-avatar/app-e2e.json` | — | avatar e2e 重跑输出 |

**未触碰**：world 数据（world.v2/v3/full-profile）、build 脚本、gate 脚本/证据、git。
未做 gate 重绑：app.ts 变更会让既有 ledger 的 appTsSha256 失配，留给 lead 的统一 rebind。

---

## 4. 风险 / 注意

- **W-02 的代价**：裸 `?zone=full` 与 `?zone=full&vista=0` 现在也会 `initPanorama()`（26 站 collision ~34.8MB + tour overlay + landmarkRuntime）。本地 ready 实测 2.9–3.4 s；依赖这些 QA 深链的 e2e 若超时阈值很紧需注意（本轮已跑 check-e2e 验证）。
- **LRU 默认仅显式开启**：`LandmarkRuntime` 未传 `maxLoadedStations` 时仍不限制（向后兼容）；app 里传 3。pano-p1-runtime 的 W24（按 s 自动流式 landmark）可改此参数/自行管理。
- **W-03 的墙钟 cap 250 ms/tick**：极长事件循环停顿不会把逻辑钟一次推进几分钟（防 runaway）。
- **app.ts 窗口**：改完后没有其他 agent 同时 patch app.ts；下一窗口为 pano-p1-runtime（task-142）。
