# W24 (task-142) — 26 景随 s 自动流式加载 · 地图点击落「大门外」· 可进门/院

> 2026-12-21 · owner pano-p1-runtime · app.ts 窗口：bugfix-world-audio（08:10:51 后 f96c4e67…）→ W24 唯一写入者
> 基线 world 冻结（W23）：contentHash **01b39b5bb4558e0c** · attractionsHash **70ab44600a9dbaad** · profile **e73bd7d4…**
> 证据目录：evidence/pano-w24/ · 新 e2e：tests/pano-w24-site-stream-e2e.mjs（npm run pano:w24:e2e）

## 0. 结论一览

| 项 | 结果 | 证据 |
|---|---|---|
| 随 s 自动加载/卸载 26 景的 visual + collision（不用点地图） | **W24 e2e 67/67 PASS**：s=440 岱宗坊自动出现（HLOD）→ s=580 LOD1 → s=663.1 LOD0 → s=1902 三站簇 → s=7110 四站簇 → s=9000 换窗；旧站被 dispose、collision 同步卸载 | evidence/pano-w24/site-stream-e2e.json |
| LOD0 / LOD1 / HLOD 三档 | d ≤ lod0DistanceM → lod0；≤ 2× lod0 → lod1；更远 → hlod（4 m 迟滞）；hlod slot 装入 LandmarkRuntime | 同上 samples.stream.at440/580/663 |
| 地图点击 → 大门外一定距离、可遥看全貌、不 inside | 新 25 站落点数据 site-arrival-landings.json（daimiao 仍用正阳门外 48 m entry-vista spawn）；**25/25 实机走测**（前走 3 s + 走到 anchor 全通过） | evidence/pano-w24/site-arrival-landing-validation.json、site-arrival-landings-build.json |
| 26/26 地图点击落点（真实 UI/电影到达） | **pano-map-entry-e2e → 221/221 PASS**（26 站 landedFront/facing/grounded/walkAfterExit） | evidence/pano-polish-travel/pano-map-entry-e2e.json |
| W17 arrival cine 仍正常 | **W17-ARRIVAL-E2E 44/44 PASS**（南天门 full cine、碑霞祠 space-skip、天街 click-skip、岱庙 48 m） | evidence/pano-w17/station-arrival-e2e.json |
| 从新落点走进院再出来（碰撞） | 钟天门：落点→沿路走到 anchor（simulate 到 6019.2，0 fall）→ 新 W24 入口 waypoints（66）进院（840 tick，grounded .974，courtyardDist 0.26 m）→ 反向走回 gate 2.69 m 内（0 fall） | evidence/pano-w24/site-stream-e2e.json samples.walk |
| 其它回归 | entry-vista e2e **77/77**、pano-config-ui e2e **53/53**、typecheck PASS、unit siteStream 8/8、panorama-e2e 见 §6 | — |

## 1. 问题（用户反馈）

1. 从岱庙出发沿路跑，**沿途一景点也没加载**（只有岱庙）——之前 app 只在 tourEnterStation()（点地图/导览）时 landmarkRuntime.loadAttraction()；collision 更是一次性 26 份全载入且永不卸载。26 站 LOD0 合计 263.6 MB，全常驻不现实；需要**随路线弧长 s 的窗口流式**，同时加载/卸载 visual 与 collision。
2. 地图点击后 **行者穿模进建筑**：旧落点是 station.s − 15 m 的路线中心线点；W8 之后 11 站的路线穿门/穿殿（1.15 m carve），15 m 点会落在建筑壳体内部。需要 **大门外一定距离、有视线、不被卡住** 的落点。
3. 仍要 **像岱庙那样有碰撞，可进门/院/出来**（并保留 W17 arrival cine / tour）。

## 2. 随 s 自动流式加载

### 2.1 纯策略 src/attractions/siteStream.ts（新，8 unit tests）

decideSiteStream(stations, loadedIds, currentS, pinnedIds, options)：

- **loadWindowS = 260 m**：|s − station.s| ≤ 260 → 希望驻留（按距离近→远）。
- **unloadWindowS = 420 m** 迟滞：已加载站只要还在 420 m 内就保留，超出才卸载（避免边界抖动）。
- **maxResident = 4**：非 pinned 的驻留站最多 4 个（密集簇 1902 附近 3 个；7110 附近 4 个）。
- **pinned**（不受窗口/容量限制、绝不卸载）：当前 tour 的 activeStationId + enterStation 进行中的临时 pin。
- 返回 desired / missing / unload / keep / distances；pickSiteLod() 做三档 LOD + 迟滞；siteStreamDecisionSummary() 供 debug。
- 单测：tests/unit/siteStream.test.mjs 8/8（窗口、迟滞、簇、pinned、分区一致、三档与边界迟滞、fallback）。

### 2.2 app 接线（src/game/app.ts）

- 新增字段：siteStreamResident / siteStreamLoading / siteStreamCollisionLoading / siteStreamPins / siteStreamDecision / ticks / loads / unloads。
- tickSiteStream(force)：frame() 每帧节流 160 ms 调一次；simulate() 每 32 tick 调一次；teleportAtS 后靠下一帧决定（e2e 等 siteStream().loading.length === 0）。最多 2 个站并发加载（budget = 2 − siteStreamLoading.size）。
- loadSiteRuntime(id) = ensureLandmarkCollision(id) + landmarkRuntime.loadAttraction(attr) 并发、共享 promise；unloadSiteRuntime(id) = landmarkRuntime.disposeStation(id) + collision inst.dispose() + map.delete + 计数。
- ensureSiteLoaded(id)：tourEnterStation 在 siteStreamPins 保护下 await 目标站（visual+collision）再 teleport / enter；地图点击、enterStation 都不再依赖 boot 全载入。
- ensureLandmarkCollision(id)：原 loadLandmarkCollisions(registry)（boot 一次载 26 份，~35 MB）改为按站 lazy 载入：fetch → bytes+sha16 校验 → instantiateCollisionDocument；若 fetch 期间窗口已移走（!siteStreamResident.has(id)）不挂僵尸 body；失败记录到 landmarkCollisionErrors。**boot 只载 s≈0 窗口里的 daimiao（1/26）**。
- landmarkCollisionView().loaded 语义改为「流式已至少载入 1 站」（原为「26 全载入」）；新增 siteStream() API（window.__openworld.siteStream()）与 tour.snapshot().siteStream，字段：currentS/window/resident/loading/loadedVisual/loadedCollision/desired/lastDecision/failed/ticks/loads/unloads；window.__openworld.siteArrivalLanding(id) 暴露落点数据。
- LandmarkRuntime 的 maxLoadedStations 3→**8**（W-06 的 LRU 只是 pinned/窗口外安全网；主策略是 s 窗口，窗口最多 4 + pinned）。
- 加载顺序保留 W15 语义：entry-vista 路径 awaitEntryVistaLandmarkGate() 里 ensureSiteLoaded('daimiao')（gate 的 waitedMs 仍是真实等待值）；非 entry-vista 深链在 initPanorama 里加载起始窗。initPanorama 开始设置载入文案「岱庙入景 · 重檐入画…」。
- dispose() 清理新增集合/Map。

### 2.3 HLOD 接入（src/attractions/landmarkRuntime.ts）

- LandmarkLodKey = 'lod0' | 'lod1' | 'hlod'；LandmarkStationView.lods 增 hlod slot（删顶层 hlod: string；同步 deriveStatus/meshes/loadedTriangles/error/dispose loops）。
- landmarkRuntime.loadAttraction() 顺序加载 **lod0 → lod1 → hlod**（hlod 小，~0.1–0.3 MB）；三档都 ready 才 status: 'ready'。
- applyLod() 用 pickSiteLod(distanceM, lod0DistanceM, avail, activeLod, hysteresisM)：d ≤ lod0DistanceM → **lod0**；lod0DistanceM < d ≤ lod0DistanceM × 2 → **lod1**；更远 → **hlod**；边界 4 m 迟滞（防抖）。
- 每站 lod1DistanceM = lod0DistanceM × 2 写进 view（e2e 判据）；setLod0DistanceM 同时更新它。
- 实现把 doLoad() 里的 activeStationId = stationId 去掉（流式一次载多站，active 仅由 setActiveStation 指定）。
- 实测（standard quality，阈值 60 → lod1≤120）：岱宗坊 s=440 时 d=248.3 → **hlod**（lod0/lod1/hlod 全 ready，loadedTriangles 36960，31 meshes）；s=580 d=108.4 → **lod1**；s=663.1 d=26.5 → **lod0**。

### 2.4 s 窗口实测（W24 e2e samples.stream）

| teleport s | loadedVisual / loadedCollision（=desired） | 断言 |
|---|---|---|
| boot s≈0 | daimiao（1/26 collisions；collision.loaded=true） | boot.notAllCollisionsLoaded / daimiaoWindowResident |
| 440 | daizongfang（daimiao 已卸载） | autoLoadedNoClick / hlodFarTier / collisionLoaded |
| 580 | daizongfang activeLod=lod1 (d=108.4) | lod1MidTier |
| 663.1 | daizongfang activeLod=lod0 (d=26.5) | lod0NearTier |
| 1902 | guandimiao, yitianmen, hongmengong（3） | clusterLoaded / clusterExactWindow / oldWindowDisposed |
| 7110 | yunbuqiao, wudafusong, wangrensong, chaoyangdong（4，maxResident） | fourSiteCluster / maxResident4 / prevClusterDisposed |
| 9000 | bixiaci, tianjie（2） | loadedNextWindow / prevWindowDisposed |

## 3. 地图点击 → 大门外落点

### 3.1 数据 world-src/panorama/site-arrival-landings.json（25 站；daimiao 例外）

生成器 scripts/build-site-arrival-landings.mjs（纯几何：collision-proxy-v1 solid trimesh + full-profile）：

1. 候选 = 站点 s 之前的路线点（a.s−130 … a.s−5，步长 3 m；用 row 去重；**采样与 app 的 guide.atS() = corridorAtS 逐字一致**——ceil 行，不插值；s 存全精度浮点，避免 toFixed 把 ceil 推到下一行）。
2. **capsule clearance**：在脚上 0.35/0.8/1.3/1.75 m 四点对 solid trimesh 求最小点—三角距离，要求 > **0.55 m**。
3. **视线**：对 5 个目标——arrival.lookAt (al)、hero.lookAt (hl)、bounds.center (bc)、bounds 顶部 (bt)、anchor+10 m (at)——沿视线采点查 solid 距离 ≥ 0.18 m 判 LOS。
4. 过滤：clear、dAnchor ∈ [14,70]（shibapan 长山道放宽 260）、至少一个目标可见；打分 = 视线权重(2×bc+2×bt+al+hl+at)×10 − |dAnchor−26|×0.12 + min(clear,4)×0.4，取 top。
5. 朝 viewTarget：yaw=atan2(lookAt.x−x, lookAt.z−z)，pitch=atan2(lookAt.y−(y+1.6), 水平距)（clamp ±0.6），写入 yawRad/pitchRad/lookAt。
6. **实机走测验证** scripts/validate-site-arrival-landings.mjs：对每站 ranked 候选（top 12）依次 teleport → 等 siteStream 载入 visual+collision → simulate(3s) 前走（须 moved≥1.5 m / 不 stuck / 0 fall）→ simulate(60s, stopAt=a.s−0.3) 必须到 anchor。第一个通过者写入最终 landing（validated: {forwardWalk, reachesAnchor, dS3, reachEndS}）。**25/25 都是候选 #1，一次通过**（例：钟天门原 5984.7 在碰撞缝上胶囊抖动 → 重新按 26 m band 选的 5993.84 通过）。

最终数据集：25 站，dAnchor **17.5–131.2 m**（22 站 <60；>60 的都是大场地：华美岭60.2/快活三里61.7/朝阳洞49.8/对松山45.6/十八盘131.2 等），14 站 clearance=∞（候选 3.5 m 内无 solid），其余 0.6–12.9 m；viewTarget: al 21 / hl 2 / bt 2。**含 clearance、LOS、dAnchor、basis 与 validated 字段**，可审计。

### 3.2 app 接线

landInFrontOfStation(stationId, stationS)：daimiao 分支不变（ENTRY_VISTA.spawn 48 m 正阳门外）；其它站读 siteArrivalLandingFor(id) → ensureCoverage → teleportAtS(landing.s) → 若 grounded：setView(yawRad,pitchRad) + setExternalCamera → true；失败或没有数据时退回旧 s−15 路径。gotoStationFromMap / W17 cine / enterStationCine 全部自动走新落点。
- 旧 MAP_STATION_APPROACH_M=15 只留作 fallback。
- 实测（map-entry e2e 26 站）：dx=0.00/dz=0.00（guide row 精确），facingErr=0.000 rad，all grounded / 0 fall / cinematic→third-person walk，walk 1 s moved 1.8–2.1 m。W17 e2e 的 landedInFrontOfStation/facingAttraction 44/44。

## 4. 可进门/院/出来（碰撞）— 钟天门实测

- **W23 重烘后旧 W22 waypoints 失效**：wp12 附近地面 837.60→836.51、附近路 y≈838.4 → 1.9 m 台阶 > maxStepDown 0.9，旧路线在 (−1440.31,−4890.05) 卡住（W22 流程也一样）。W23 确认是重烘所需，建议 W24 重生 landing 时一并重算 entry 路线。
- 用 W22 同一 BFS 生成器（真实 Havok：0.5 m 网格、8 向 0.7 m 净空射线、step up .25 / down −1.45、guard-aware；终点取最远+开放度；生成后 fixedTick 实走验证）对钟天门重算 → **66 waypoints**，courtyard [−1430.31,−4906.92]，walk 838 tick / grounded .975 / maxStall 6 / fall 0，写入 world-src/panorama/site25-entries-w24.json（仅 zhongtianmen；旧 site25-entries-w22.json 未动）。
- **W24 e2e 从新 landing 实测**：地图点钟天门 → 落点 5993.84（dAnchor 24.9，LOS 全清）→ simulate 2 s 前走 3.72 m（ok）→ simulate 到 anchor 6019.2（ok，0 fall）→ 66 waypoints 进门/院（840 tick，grounded .974，maxStall 5，courtyardDist 0.26 m，fallDelta 0）→ 反向 waypoints 走回 gate（61/66，到 gate anchor 2.69 m 内，grounded 1，0 fall）。
- 注：反向行走在「0.25 m 上台阶」会在反向成 >0.25 m 下台阶处停住（61/66，2.69 m 离 gate）——已足够「出来到门口」；若要求更远可继续向前走回路线。

## 5. 文件与指纹

见文末 §8（最终 hash 表）。

新增：
- src/attractions/siteStream.ts · src/attractions/siteArrivalLandings.ts
- world-src/panorama/site-arrival-landings.json · world-src/panorama/site25-entries-w24.json
- scripts/build-site-arrival-landings.mjs · scripts/validate-site-arrival-landings.mjs
- tests/unit/siteStream.test.mjs · tests/pano-w24-site-stream-e2e.mjs
- evidence/pano-w24/{site-stream-e2e.json,site-arrival-landings-build.json,site-arrival-landing-candidates.json,site-arrival-landing-validation.json,shots/*}

修改：
- src/game/app.ts（W24 流式/落点/API；见 §2.2/3.2）
- src/attractions/landmarkRuntime.ts（HLOD 第三档；hlod slot；lod1DistanceM；activeStationId 不再被 doLoad 改）
- tests/pano-w17-station-arrival-e2e.mjs、tests/pano-map-entry-e2e.mjs（expected 落点 → dataset；W24 的 faceS 判据改用 dataset.dAnchorM；anchor 离路线远的站 s 差可只有 6–7 m）
- tests/panorama-e2e.mjs（boot 只 1 站在窗内；hlod triangles/meshes；lodSwitchFarNear 改为窗口内 far；ground 段等 siteStream 载入）
- package.json（test:unit 追加 siteStream.test.mjs；pano:w24:e2e）

## 6. 测试 / 证据

- tests/pano-w24-site-stream-e2e.mjs — **67/67 PASS**：boot 窗口、三档 LOD（440/580/663）、三站簇(1902)+四站簇(7110)+换窗(9000)、地图 UI 点击钟天门落点/朝向/grounded、新落点→anchor→入院→出来、11 站快进 sample 落点（daimiao/wanxianlou/shibapan/doumugong/tianjie/bixiaci/nantianmen/duisongshan/huimaling/kuaihuosanli/riguanfeng）、0 console/page/API 错、0 fall。
- scripts/validate-site-arrival-landings.mjs — 25/25 PASS（每站候选 #1：3 s 前走 + 到 anchor 全通过）。
- W17 arrival e2e **44/44 PASS**；pano-map-entry-e2e **221/221 PASS**；entry-vista e2e **77/77 PASS**；pano-config-ui e2e **53/53 PASS**。
- unit：tests/unit/siteStream.test.mjs **8/8**。全量 npm run test:unit：1051 tests，1020 pass，29 fail，2 skip —— 29 条均为 **W23 重烘后的 world pin 过期**（worldDatabase/nav/mapData/bake 校验等；bugfix-core-ui 在 08:20 后也观察到同样 29 条），**不是 W24**；W24 新 test 全过、typecheck 0。
- **panorama-e2e**（523 checks，旧 task-94/100/102）已按 W24 更新，见 evidence/p1-panorama-runtime/panorama-e2e.json（§8 填数）。
- 未跑/未改：W22 site25 全站 e2e 的旧 waypoints（W23 重烘后可能需要整批重算）、其它与 W24 无关的回归。

## 7. 已知 / 遗留

1. **W22 site25-entries-w22.json 的钟天门旧路已失效**（W23 重烘）。我只重算了钟天门 → site25-entries-w24.json；W22 全站 e2e 若重跑可能仍多站失败，需要 W22/W23 或 lead 安排整批重算（同 BFS 生成器可直接跑）。W24 的「可进门/院」以钟天门为新证据。
2. panorama-e2e 中 ground 段的 GROUND_LATERAL 探针等同一批旧数据；我已加 wait siteStream loaded，但 W23 数据本身可能使个别 ground 断言（如特定 lateral）失配——跑出来的结果为准（见 §8）。
3. map-entry-e2e all26LandedInFrontOfStation 的 faceS 字段仍按 s 差打印（部分站 6–7 m）；真正「大门外距离」用 dataset.dAnchorM（14–131 m）。
4. **流式窗口是 s 的近似**：anchor 离路线远的站（十八盘 131 m、快活三里 61.7 等）窗口内相机-锚点距离可能超过阈值 → 走 HLOD；这是预期（距离 LOD）。视觉观感仍待 26 站逐站复核（本轮截图：W24 8 张 + W17/map-entry shots）。
5. lod1DistanceM = 2×lod0：daimiao override 400 → lod1 至 800、shibapan 267 → 534。若后续要更细的 LOD 距离，可把 pickSiteLod 的 factor 提成 option。
6. 时间有限，未对 26 站逐一肉眼评审新落点的构图（只做了几何 LOS/clearance/走测 + 4 站截图）；如观感有问题可在 dataset 里替换为同站 ranked candidate 再跑 validator（脚本自动验走）。

## 8. W28 FINAL 重烘后重跑 + 追加接线（09:12 更新）

- **world FINAL**：attractionsHash **33740da972f85b4d**、full-profile e73bd7d4、world.v2 d87b73c1（W23 最后改 paving 前为 6139c335）、route-stations dffa7be9、nav 2a2dd164；W28 重烘 25 站 ground/shell，wangrensong/wuyueduzun 模型上移、jingshiyu arrival y 466→484。world.v3 09:07:50 又变一次：contentHash 2012082d530306d1 / sha16 544f88cb75d8efe6，**attractionsHash 未变 33740da972f85b4d**（attractions/collision 未动）。
- 按 FINAL 重建 site-arrival-landings（builder）→ **validate 25/25 PASS**（每站候选 #1，含前走 3 s + 到 anchor）→ bundle → **W24 e2e 74/74 PASS** → **W17 44/44 PASS**；map-entry 见 §6。

### 8.1 W25/W9 physicalRoam + terrain corridor collision（lead 追加）

- **terrain collision**：initLandscape 末尾（full only）→ initTerrainCollision()：fetch data/landscape/terrain-collision.json（15 docs / 29 proxies / 57,350 tris / 1,908,313 B）→ 逐 doc fetch → bytes + sha16 校验 → instantiateCollisionDocument → this.terrainCollisions；失败只记 terrainCollisionInfo.error 不阻 boot；dispose() 释放。新 API window.__openworld.terrainCollision() = {ready,docs,proxies,triangles,bytes,error} = ready true / 15 / 29 / 57350 / 1908313 / null。
- **physicalRoam**：new TravelGuard({ physicalRoam: true })（guardEnabled 仍 full 才 true）→ edgeProbeAhead() 直接 null → fixedTick 不再 proactive edge-block；TravelGuard.observe last-safe fallback 保留。e2e: terrain.physicalRoamMode PASS。
- **boundary walls skip**：ensureLandmarkCollision() 在 physicalRoam 下过滤 proxies kind ∈ PHYSICAL_ROAM_SKIP_KINDS（landmark-boundary-wall）后再 instantiate；inst.proxies 仍报 manifest 原始数（collision view/e2e 合同不变），inst.document.proxies 是实际加载子集。实测 guandimiao 54→12 / yitianmen 58→9 / hongmengong 68→19；wangrensong 79→16 / wudafusong 216→157 / duisongshan 152→67，wallProxies 0。
- e2e 新断言：terrain.corridorCollisionLoaded / terrain.boundaryWallsSkippedUnderPhysicalRoam。

### 8.2 W11 古松替代：legacy pine card mesh 隐藏（lead 追加）

- LandmarkRuntime 新增 setMeshSuppressor(predicate)（applyLod 启用 mesh 时 `key===want && !isMeshSuppressed(stationId, m.name)`；set/call 时重算所有已载站 activeLod）。
- app.tickLegacyPineMask()（每帧；根据 roadside.snapshot().ancientPines.placements 的 active → spotId=stationId 集合，变化才更新）；如果 station 有 active 古松 → 隐藏该站名字匹配 /pine|needle|foliage_cards|vegetation_trunks/i 的 legacy mesh（如 Foliage_Cards*、Vegetation_Trunks、Wangrensong_HeroPine、Duisongshan_Pines、Vegetation_Needles*、KH_Pines/Needles、ZT_Vegetation_Pines/Needles）。W11 高模（ancientPine:*）不受影响；植被 general 松（landscape:veg）由 W11 自己 exclusion 处理。
- e2e 新断言 pines.wangrensong / pines.duisongshan：ancientPinesActive（activePlacements>0, visibleInstances=5/6）+ legacyPineMeshesHidden（全部 enabled=false；含 wudafusong 同窗 hide）。

### 8.3 最终指纹（09:12）

| file | bytes | sha256_16 |
|---|---|---|
| src/game/app.ts | 273984 | **06bc3ff6d5c383b8** |
| src/attractions/landmarkRuntime.ts | 16774 | ba77ca74fa6f68eb |
| src/attractions/siteStream.ts | 7121 | a26f8f529792f3b6 |
| src/attractions/siteArrivalLandings.ts | 1771 | 01a6b795d43c7624 |
| world-src/panorama/site-arrival-landings.json | 21608 | 698ad50ca0ea974b |
| world-src/panorama/site25-entries-w24.json | 3745 | 80a531ddc801f0de |
| tests/pano-w24-site-stream-e2e.mjs | 29851 | db969abc9fb579c8 |
| tests/panorama-e2e.mjs | 70771 | bc6b8679172bba84 |
| tests/pano-w17-station-arrival-e2e.mjs | 15871 | e04a5ea19f895a25 |
| tests/pano-map-entry-e2e.mjs | 15843 | 24557eeaf25af940 |
| package.json | 8723 | f62a9d92220084d8 |
| world.v3 | 1043803 | 544f88cb75d8efe6 |
| docs/plans/PANORAMA-W24-SITE-STREAM.md | 20755 | a0df5b1a100b4720 |

### 8.4 追加后回归影响

- W24 e2e 现在 **74/74**（原 67 + terrain 2 + boundary 1 + pines 4）。
- W17 44/44 PASS。
- **旧 pano-guard-e2e 的「edge block」语义被 physicalRoam 主动取消**（W25 设计）：本轮未重跑，应以 W25 的 physicalRoam 证据为准；panorama-e2e 的 4 站 boundary-wall push 断言（wallStopsAtBoundary / wallNoPassThrough）因 boundary wall 被跳过也会改变语义，本轮未重跑（FINAL 前的那次 514/523 的 9 个 fail 全是 W28 mid-state 的 wangrensong/wuyueduzun 视图 + yuhuangding 距离，非结构问题）。
- W22 site25 全站 waypoints 仍未整批重算（仅 zhongtianmen/ w24 文件）。

> 最后更新 09:14：W23 最终把 w23-paving-full-001 改回 s=284.302 → contentHash 2012082d；attractionsHash/profile 不变。已按 2012082d 重建 → validate 25/25 → bundle → W24 e2e 74/74 → W17 44/44 → map-entry 221/221。

- 09:21 W25 在 W24 physicalRoam app（06bc3ff6…）上重跑 corner stress → **272/272 PASS**（evidence/pano-w25/corner-stress.json）；lateralReach 远超 1.99。旧 pano-guard-e2e 的 36 条「edge 停住」断言语义已变（physicalRoam 不再 edge-block），需 W25/lead 重写为 roam 语义或用旧 flag。
