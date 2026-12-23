# PANORAMA P1 批量 batch1 · 岱宗坊 / 关帝庙 / 一天门·孔子登临处 / 红门宫 接入

> 2026-12-20 · pano-batch1（task-100）· 按 P1 daimiao 样板接入 4 景；world.v3 additive only（contentHash `a4d255d335514a7f` 未变）。
> 结论：**4 景资产 + manifest 已落盘并合入 world.v3（gate 33/33）；运行时 5 站可 enterStation / 可导览（arrival+hero+精选旧站机位）；5 站 collision 全部就绪（估算障碍）；panorama-e2e 144/144 PASS，unit 842/840 pass，d-mainline e2e 450/450 回归 PASS。**
> 最后一步：已接收 pano-lod-hlod（task-101）的 `DAIMIAO MANIFEST FINAL` 并 merge+restage → daimiao 变 **ready**（lod0 198,135 tris + hlod 1,837 tris），4 个 batch1 仍 partial；见 §12。

## 0. TL;DR

| 项 | 值 |
|---|---|
| 新接入站（4） | `daizongfang`（岱宗坊）· `guandimiao`（关帝庙）· `yitianmen`（一天门·孔子登临处）· `hongmengong`（红门宫） |
| world.v3 | **651,717 B** / sha256 `35eac4cef0d42ba3…` / contentHash **`a4d255d335514a7f`（未变）** / attractionsHash `0e4800ec9524829f`（含 pano-lod-hlod 的 daimiao final；之前为 648,939 B / `82b43c48da286eea`） |
| attractions | `{ready:1, partial:4, contract-only:21}`（daimiao=ready，4 个 batch1=partial）；visitable 5；views 10（arrival 5 / hero 5）；lod0 ready 5、lod1 ready 5、**hlod ready 1 / missing 25**、collision ready 5 |
| P0 panorama gate | **PASS 33/33**，0 errors，1 warning（license claimed-not-legally-reviewed，既有） |
| validate-world v3 | PASS 0 errors / 240 warnings（既有 warnings） |
| 运行时 | `enterStation('daizongfang'|'guandimiao'|'yitianmen'|'hongmengong')` 全部 guided/arrival；LOD0 可见、LOD1 远距切换、路线上可走（simulate 3 m，0 fall） |
| collision | 5 站全部 ready：daimiao 298 + daizongfang 7 + guandimiao 23 + yitianmen 3 + hongmengong 49 = **380 proxies**（4 个新站为 **estimate 障碍盒**，无地坪/围墙，见 §6） |
| panorama-e2e | **PASS 144/144**，0 console errors / 0 page errors（原 88 项 + batch1 56 项） |
| unit | `npm run test:unit` **842 tests / 840 pass / 0 fail / 2 skipped**；attractionContract 14/14；panoramaRuntime 11/11 |
| 回归 | d-mainline 450/450 · pano-config-ui 53/53 · avatar-app 52/52 · c-slice 308/308 全 PASS（见 §9） |
| 未做 | 4 站 hlod 仍 missing（→ status=partial）；collision 是估算；4 站 arrival 用精选旧站机位（站点点位眼高被挡）；未改 world.v2 / route-stations / full-profile / 旧站 |

## 1. 新增 / 修改文件

**新增（按站）**

| 路径 | 说明 |
|---|---|
| `world-src/landmarks/<id>/source.glb` | 旧站 source GLB，逐字节拷贝（只读源） |
| `world-src/landmarks/<id>/manifest.json` | P1 batch1 landmark manifest（world.v3 attraction 兼容，过 Ajv + validateAttractions） |
| `public/data/landmarks/<id>/lod0.glb` | world-baked LOD0（前 3 站逐字节拷贝；yitianmen 由 source 自烘） |
| `public/data/landmarks/<id>/lod1.glb` | world-baked LOD1（同上） |
| `public/data/landmarks/<id>/collision.json` | collider-proxy-v1 估算障碍（见 §6） |

**新增（工具 / 证据 / 文档）**

| 路径 | 说明 |
|---|---|
| `scripts/landmark-import-batch1.mjs` | batch import：audit / `--write` / `--check`（复制 source、LOD；yitianmen 自烘；写 manifest + audit + check） |
| `scripts/landmark-collision-batch1.mjs` | 4 站估算障碍 collision 生成器（2m 栅格 + route carve，写 collision.json + 回填 manifest collision/budget） |
| `evidence/panorama-p1-batch1-audit.json` | 4 站审计（源审计、bbox、LOD 计数、视图、检查 14/14 each） |
| `evidence/panorama-p1-batch1-check.json` | `--check` 47/47 PASS（合并后 world 绑定） |
| `evidence/panorama-p1-batch1/collision-report.json` | 障碍栅格统计 |
| `evidence/panorama-p1-batch1/panorama-e2e.json` + `shots/` | 144/144 e2e + 22 张截图（10 既有 + 12 batch1） |
| `evidence/panorama-p1-batch1/regression-d-mainline-e2e.json` | d-mainline 回归 450/450 |
| `docs/plans/PANORAMA-P1-BATCH1.md` | 本文 |

**修改**

| 路径 | 改动 |
|---|---|
| `world-src/panorama/attractions.json` | 4 份 manifest merge 进对应 attraction（placeholder → partial），再 merge daimiao final → attractionsHash `0e4800ec9524829f` |
| `public/data/world.v3.json` | restage（routes/contentHash 与 world.v2 逐字节相等；仅 attractions[]/attractionsHash/panorama 变） |
| `src/attractions/attractionRegistry.ts` | `tourViews` 支持按 attraction 的 `tourExtraViewIds`（缺省时 daimiao 仍用原 `TOUR_EXTRA_VIEW_IDS`） |
| `src/attractions/tourDirector.ts` | **bugfix**：`currentView()` 改用 `registry.tourViews()`（之前用 `registry.view()`，legacy tour 机位在 transition 结束后 `snapshot.camera` 为 null，仅因末帧姿态残留而看起来可用） |
| `src/game/app.ts` | 多站 collision：`loadLandmarkCollisions(registry)` 加载所有 `collision.state==='ready'` 的站（5 个），`LandmarkCollisionView`（per-station + totals）；原先只加载 daimiao 单实例 |
| `tests/unit/attractionContract.test.mjs` | 5 partial / 21 contract-only、views 10、collision ready 5；负例改用 contract-only 站（wanxianlou）；deriveStatus 用剥离后的世界 |
| `tests/unit/panoramaRuntime.test.mjs` | 5 visitable / 5 collision；batch1 tourViewIds、arrival curated、进入/环视视角与 camera pose 断言 |
| `tests/panorama-e2e.mjs` | 计数 1→5、collision 380、overview 5 enabled；新增 L 段 batch1（4 站 × enter/arrival/hero/extras/LOD 切换/走 3 m/碰撞站级）；contract-only 负例改 wanxianlou |
| `evidence/p0-panorama-contract/*` | stage-world-v3 自动重写的 stage/validation/contract-only gate 报告 |

未改：`public/data/world.v2.json`（sha `29451dc168bcd6f3…`）、`world-src/route-stations.json`（sha `d2c35d4b…`）、`public/data/generated/full-profile.json`、旧站任何文件、`world-src/landmarks/daimiao/*`（等 pano-lod-hlod 的 daimiao manifest final 后再 merge）。

## 2. s / anchor / stationAnchor（post-P2）

P2（task-98）已把 full 主路 s 在 daimiao 段之后整体 +33.691069。本次全部用 **当前** `route-stations.json` 的 s（不再用旧快照/旧 source-s），`stationAnchor` 由 `sampleFullProfile(profile, s)` 重采样：

| id | s（post-P2） | anchor (x, y=el, z, yaw) | stationAnchor (x, y, z) | yawDeg | dist→anchor | row | nav entryNode / dist |
|---|---:|---|---|---:|---:|---:|---|
| daizongfang | 698.780328 | -0.79, 164, -619.26, 0 | -12.5, 164.01, -619.865 | 177.049 | 11.726 | 667 (s 698.274) | 2002 / 0.506 m |
| guandimiao | 1682.937845 | -211.82, 229, -1571, 0 | -200.708, 228.996, -1569.144 | 170.5 | 11.266 | 1652 (s 1682.335) | 4960 / 0.406 m |
| yitianmen | 1902.472889 | -246.96, 240, -1783.59, 0 | -248.54, 240.708, -1778.318 | 220.081 | 5.504 | 1881 (s 1902.386) | 5644 / 0.087 m |
| hongmengong | 1908.109861 | -259.45, 243, -1780.47, 0 | -252.75, 242.87, -1782.053 | 229.086 | 6.884 | 1897 (s 1907.904) | 5695 / 0.154 m |

- `anchor` = 旧 manifest anchor（== inventory.anchor；4 站 anchorMatchesPlacement=true、yaw=0、无 M9 warp）→ 同时写 `anchor.source='inventory:anchor(=legacy-manifest-anchor)'`；`anchor.y === elevationM`。
- `stationAnchor.elevationM` = route-stations.altitudeM（164/229/240/243），**不是** 采样 y（164.01/228.996/240.708/242.87）；`stationAnchor.s === attraction.s`。
- `insideWorldBounds=true`（4 站站点都在 world-baked LOD0 bbox 内）。
- `navigation.entry = [stationAnchor.x, y, z]`；entryNode 由 full nav graph 最近节点重算，并与 placeholder 的既有值一致（gate `attractions.navigation` PASS）。
- `bounds` = world-baked LOD0 **全顶点** bbox（非访问器 min/max）：daizongfang `[-19.231,163.6,-642.26]..[17.658,175.646,-596.26]`；guandimiao `[-240.845,228.6,-1601.89]..[-193.82,241.923,-1544]`；yitianmen `[-264.359,238.23,-1815.906]..[-229.545,251.839,-1763.577]`；hongmengong `[-302.184,236.422,-1821.47]..[-221.45,255.957,-1713.47]`。

## 3. 资产与 LOD（逐站实测）

| id | source tris / bytes | lod0 tris / bytes | lod1 tris / bytes | 来源 |
|---|---:|---:|---:|---|
| daizongfang | 29,818 / 6,020,584 | 29,818 / 6,022,976 | 5,474 / 447,272 | legacy source + world LOD0/LOD1 逐字节拷贝 |
| guandimiao | 117,954 / 13,809,196 | 117,954 / 13,923,464 | 27,136 / 2,261,496 | 同上 |
| yitianmen | 32,356 / 7,116,572 | **30,100 / 5,618,384** | **730 / 62,240** | 自行从 source 烘（无旧站自有 LOD，见 §4） |
| hongmengong | 176,938 / 22,721,980 | 175,170 / 22,510,576 | 16,304 / 1,349,384 | legacy source + world LOD0/LOD1 逐字节拷贝 |

- 3 站（daizongfang / guandimiao / hongmengong）做了 source@anchor → world-baked LOD0 的 **全顶点** bbox 校验（仅 keep 节点）：daizongfang/guandimiao max err **0**，hongmengong 0（legacy 已 drop `Site_Hillside`，按 keep 子集比对）；legacy manifest 的 `camerasWorld` 与 layout cameras 变换一致（3 站 4/5/6 个机位全匹配，max err ≤0.005 m）。
- yitianmen：legacy world layer 为 `aliasOf=hongmengong`（旧 manifest lod0/lod1 = null，旧 hongmengong LOD 含的是被挪位的同源石坊 re-authoring，**不是** yitianmen 自己的几何）→ 不走 alias 拷贝；见 §4。
- 资产 hash / bytes / triangles 全部写入 manifest 并 `--check` 比对（sha16 + sha256Full）。
- 预算：4 站 lod0 全部 <200k、lod1 <30k（guandimiao lod0 117,954；hongmengong 175,170；daizongfang 29,818；yitianmen 30,100）；texture max（inventory 实测）1500/1024/1100/1100 ≤2048。`budget.violations` 只剩 `hlod missing`。

## 4. yitianmen：alias 站的 LOD 自烘（重要）

- 旧站 `world/manifest.json` 把 yitianmen 记为 `aliasOf=hongmengong`，`lod0/lod1=null`；inventory state=`fix`（`alias-no-own-lod`）。但 yitianmen **有自己的 source GLB**（`v2/models/landmarks/yitianmen.glb`, 32,356 tris, 21 个 keep 节点）与 layout（4 机位）→ 按 P1 样板以其自身 source **重烘自有 world LOD**：
  - LOD0：legacy `buildWorldSubset`（`scripts/v2/world-assets/glb.mjs`）用 anchor `{x:-246.96, z:-1783.59, baseElevationM:240, yawDeg:0}` 把 keep 21 节点（= placement 声明 keep；**drop `Site_Yitianmen_Terrain`**）烘到 world 坐标 → **30,100 tris / 5,618,384 B**，bbox `[-264.359,238.23,-1815.907]..[-229.545,251.839,-1763.577]`。
  - LOD1：legacy `buildLod1`（`scripts/v2/world-assets/lod1.mjs` + material-colors['yitianmen']），lod1Keep 17 节点、sourceTris 6,136 → target 700（=max(700, 0.016*source)）→ **730 tris / 62,240 B**，bbox `[-253.7,238.23,-1798.39]..[-240.22,248.24,-1771.17]`，simplification error 0.0383，bboxKeep 0.905（>0.88，按旧世界 builder 规则接受）。
- 没有改旧站 / 没有拿 hongmengong 的 LOD 冒充。**inventory P0 快照未改**（state 仍 fix/alias-no-own-lod）；manifest `source.inventoryState='fix'` 与 inventory 对齐（gate `inventory.stateMatch` PASS），`source.lodBake` 记录自烘过程，notes 说明该 P0 state 是 import 前快照。
- 遗留：hongmengong 的 legacy LOD0 自身仍含它那份（位置不同的）石坊几何，未裁剪（保持 byte-identical 拷贝）；两站同屏时是 legacy 模型自带重叠，不是本次新烘引入的重复。

## 5. Views（contract + 精选旧站机位）

每站 `views[]` = `[arrival, hero]`（P0 合同），`legacyViews` = 旧 layout 全部机位经 anchor 变换（4/5/4/6 个）；`tourExtraViewIds` 指定加入导览的旧站机位（`attractionRegistry.tourViews` 读它）。

| id | arrival（curated） | hero（legacy layout hero） | tour 顺序（arrival,hero,+extras） |
|---|---|---|---|
| daizongfang | `aerial` 西南俯瞰 [14.21,176,-603.76]→[-0.79,166.8,-619.26] fov46 | 南面全景 [6.01,168.2,-601.66]→[-0.79,167.4,-619.26] fov46 | arrival, hero, **detail, north** |
| guandimiao | `aerial` 西南俯瞰 [-189.82,247,-1546]→[-211.82,232,-1576] fov50 | 山门与露台 [-210.22,234,-1551.4]→[-211.82,233.6,-1558.2] fov66 | arrival, hero, **gate, detail, courtyard** |
| yitianmen | `detail` 孔子登临处坊 [-245.76,241.6,-1777.79]→[-246.96,241.6,-1783.59] fov52 | 石坊群南望北 [-246.16,241.6,-1766.39]→[-246.96,240,-1782.09] fov60 | arrival, hero, **tianjie, aerial** |
| hongmengong | `overview` 红门宫全景·西南俯瞰 [-284.95,260.5,-1748.47]→[-259.45,246.2,-1777.47] fov46 | 飞云阁·红门中轴 [-258.55,245,-1759.97]→[-259.45,247.4,-1780.47] fov56 | arrival, hero, **detail, archways, aerial, interior** |

**为什么 arrival 用 curated 旧站机位**：P1 daimiao 的 arrival 是「stationAnchor + 眼高 1.65 m → 望 hero target」派生。这 4 站照搬后 e2e 截图实测**不可用**：daizongfang 眼点在拱门西柱后（被柱子挡）；guandimiao 眼点贴着东侧红墙（满屏墙）；yitianmen 眼点在坡上高于坊顶（俯视墙帽，坊出画）；hongmengong 眼点在红墙内（满屏红）。因此 `arrival` 改为 **旧 layout 精选机位（经 anchor 变换）**；`views[0].derivation.stationDerivedEye` 仍保留被否决的站点派生眼点数值、`reason` 写明原因。`hero` 始终是 legacy layout `hero`。

## 6. Collision（4 站估算障碍；**无地坪/围墙**）

脚本 `scripts/landmark-collision-batch1.mjs`：以 world-baked LOD0 的**全部非植被**三角（含结构/碑/台）做 2m 栅格 top raster；`top > anchor.elevationM + 0.8` 记 blocked（`distPointTriXZ(center) ≤ 0.5` 覆盖薄墙/柱）；沿 full-profile 的 station ±35 m 路线采样，**3 m 走廊 carve**；贪心矩形合并成 solid box；`bottom = min(anchor.elevationM, minRouteY) − 2`。

| id | 栅格 nx×nz | blockedRaw | carved | after | obstacle boxes | bytes | sha16 |
|---|---:|---:|---:|---:|---:|---:|---|
| daizongfang | 20×26=520 | 20 | 1 | 19 | 7 | 6,528 | `01f133229fff2809` |
| guandimiao | 27×31=837 | 304 | 46 | 258 | 23 | 19,673 | `b912ea7e0ceb500b` |
| yitianmen | 9×19=171 | 10 | 4 | 6 | 3 | 3,238 | `ebac8207f8519f75` |
| hongmengong | 44×57=2508 | 437 | 62 | 375 | 49 | 41,135 | `d2afd267c31ad7f6` |

- 4 份 collision.json 均过 `validateColliderProxyDocument`（ok, 0 errors, 0 warnings）；cellId/routeId = `landmark:<id>`，`s=[0,1]`，`overlapM=0`，estimated。
- **不是** daimiao 式「ground slab + perimeter + 障碍」：这 4 站位于坡地/台地（station ±30 m 内 route y 跨度：daizongfang 2.0 m、guandimiao 2.8 m、yitianmen 8.1 m、hongmengong 8.6 m），一块平地坪要么和 route ramp 打架要么悬空 → 本次**不造地坪/围墙**（如实）。
- 因此：**对路线以外仍没有地面**（离开 route 仍会 fall→回起点，与改前一致）；obstacle 只提供「贴近 structures 的实体阻挡」。`yitianmen` 仅 3 个 box（坊/碑是薄片几何，2m 栅格命中少）；是名义上的估算碰撞，不是可逛院落的 collision 模型。
- 全部障碍盒都在 3 m 走廊之外（carve 保证）；e2e 实测 4 站 `simulate(3)` 沿路线前进 3 m：stuck=false、fallRespawns=0、grounded 72–93 ticks。
- 运行时：`app.ts` 的 `loadLandmarkCollisions(registry)` 启动时加载 **所有** `collision.state==='ready'` 的 doc（5 个，380 proxies）→ `tour.snapshot().collision = {loaded, proxies:380, error:null, stations:[…], loadedStations:5, expectedStations:5}`；单站失败只记 errors 不阻塞。

## 7. world.v3 合入（additive only）

流程：`node scripts/landmark-import-batch1.mjs --write` → `node scripts/landmark-collision-batch1.mjs --write` → 4× `node scripts/merge-landmark-manifest.mjs <id>` → `node scripts/stage-world-v3.mjs`。

| 项 | 值 |
|---|---|
| world.v3 | 651,717 B / sha256 `35eac4cef0d42ba3ba6197947a01df2cb2311cdf9c37ea51597c0a00228a08da`（pano-lod-hlod final 后） |
| contentHash | **`a4d255d335514a7f`**（== world.v2；routes 逐字节相等，additive 检查 PASS；daidiao-manifest merge 前后都不变） |
| attractionsHash | `0e4800ec9524829f` |
| attractions.json | 194,462 B / sha256 `c7c800ed968111a0…` |
| 状态 | `{ready:1, partial:4, contract-only:21}`；views 10；lod0/lod1 ready 5；collision ready 5；hlod ready 1（daimiao） |
| P0 gate | **PASS 33/33**（含 Ajv 2020-12、contract crossField、inventory state/license/anchor 绑定、stationAnchor、navigation） |
| validate-world v3 | PASS，0 errors / 240 warnings |
| `landmark-import-batch1.mjs --check` | **47/47 PASS**（资产 sha/bytes、world 绑定、contentHash 等） |

**pano-lod-hlod（task-101）交接已完成**：他们只改 `world-src/landmarks/daimiao/manifest.json`（+ lod0/hlod 文件，collision 不动）。收到 `DAIMIAO MANIFEST FINAL` 后已执行 `node scripts/merge-landmark-manifest.mjs daimiao && node scripts/stage-world-v3.mjs`（见 §12）：attractionsHash `82b43c48… → 0e4800ec…`，contentHash 仍 `a4d255d335514a7f`，gate 仍 33/33，e2e 重跑 144/144。本报告 §0–§11 的其余数字（batch1 4 站 / collision 380 / 视图 / e2e）不变。

## 8. 运行时改动

1. **`attractionRegistry.tourViews`**：按 attraction 的 `tourExtraViewIds`（manifest 字段）从 `legacyViews` 追加导览机位；无该字段时 daimiao 仍用 TOUR_EXTRA_VIEW_IDS。4 站的 tour 顺序见 §5。
2. **`tourDirector.currentView()` bugfix**：改用 `registry.tourViews()` 查找当前 view（原 `registry.view()` 只含 contract views → 走到 legacy 机位时 transition 结束后 `snapshot.camera === null`；`pose()` 返回 null → app 只保留末帧姿态）。修后 legacy 机位有完整 camera pose，可 orbit、可 photo seed；新增单测断言。
3. **`app.ts` 多站 collision**：`loadDaimiaoCourtyardCollision(attr)` → `loadLandmarkCollisions(registry)`；`landmarkCollision` 单实例 → `Map<stationId, CollisionCellInstance>` + `Map<stationId, error>`；`landmarkCollisionView(): LandmarkCollisionView`（新增 type，snapshot 与 `tour.collision()` 共用）。其余入口不变（`tourEnterStation` 本就通用，5 站直接走通；预载仍只预载 daimiao）。
4. 未改：`landmarkRuntime.ts`（多站 LOD 本来就按 anchor 距离全量 updateCamera，5 站共存 OK）；`tourOverlay.ts` 计数动态（26 按钮 · 可进入 5 · 契约占位 21）；`mainline` 自动启用 site runtime 逻辑不变。

## 9. 验证（实际跑过）

| 项 | 结果 |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run test:unit` | **842 tests / 840 pass / 0 fail / 2 skipped**（原 841；+1 batch1 test） |
| `node --test tests/unit/attractionContract.test.mjs` | 14/14 |
| `node --test tests/unit/panoramaRuntime.test.mjs` | 11/11 |
| `node scripts/validate-world.mjs --world public/data/world.v3.json`（由 stage 调） | PASS |
| `node scripts/validate-panorama-gate.mjs` | **PASS 33/33** |
| `node scripts/landmark-import-batch1.mjs --check` | **47/47 PASS** |
| `node tests/panorama-e2e.mjs`（静态 preview 4195，dist=b-c160f5d0cfd7） | **PASS 144/144**，0 console/page errors |
| `node tests/d-mainline-e2e.mjs`（回归，4195） | **PASS 450/450** |
| `node tests/pano-config-ui-e2e.mjs`（回归，4195） | **PASS 53/53** |
| `node tests/avatar-app-e2e.mjs`（回归，4195） | **PASS 52/52** |
| `node tests/c-slice-e2e.mjs`（回归，4195） | **PASS 308/308** |
| collision docs `validateColliderProxyDocument` | 4/4 ok, 0 errors/warnings |

**panorama-e2e 新增 56 项（L 段，4 站 × 14）**：`enterGuidedArrival` / `arrivalSettled` / `arrivalCamera` / `tourViewIds` / `landmarksReady`（lod0/lod1 loadedTriangles = 声明值）/ `lod0Arrival`（dist ≈ arrival→anchor，<60）/ `collisionStationLoaded`（站级 proxies）/ `teleportedToStation`（|Δs|≤1.2、xz<0.7）/ `heroView` / `curatedExtraViews`（camera pose = legacyViews 对应机位）/ `nextWrapsToArrival` / `playerUnchangedDuringTour` / `walkRouteAfterTour`（simulate(3)）/ `lodSwitchFarNear`（+120 m → lod1，回来 → lod0）。

**e2e 关键实测**：enterStation（已预载/首次加载）215/240/188/463 ms（daizongfang/guandimiao/yitianmen/hongmengong；含 700ms transition 等待外的加载）；arrival→anchor 距离 24.68 / 37.85 / 6.14 / 44.50 m（全 LOD0）；tour views 4/5/4/6；far 120m LOD1 距离 120.7/115.1/118.4/119.8；near 回 LOD0 5.9–11.9 m；walk start→end：699.29→702.28 / 1683.34→1686.34 / 1902.75→1905.54 / 1908.24→1911.27（grounded 72/72/86/93，fall 0）。

**e2e 既有 daimiao 段全部 PASS**（88 项：overview 26 站 / 5 enabled、daimiao arrival/hero/tiankuang/extras/orbit/photo/courtyard/WASD interrupt/mainline 等）；改动的只有计数（1→5、collision 298→380、可进入 1→5、占位 25→21）与 contract-only 负例（hongmengong→wanxianlou）。

**证据**：
- `evidence/panorama-p1-batch1/panorama-e2e.json`（144 checks + samples + inputs）
- `evidence/panorama-p1-batch1/shots/`（01–09 既有 10 张 + `b1-<id>-arrival|hero|extra.png` 12 张）
- `evidence/panorama-p1-batch1/collision-report.json`
- `evidence/panorama-p1-batch1/regression-{d-mainline-e2e,pano-config-ui-e2e,avatar-app-e2e,c-slice-e2e}.json`
- `evidence/panorama-p1-batch1-audit.json` / `…-check.json`

## 10. 复现

```bash
cd openworld
node scripts/landmark-import-batch1.mjs --write
node scripts/landmark-collision-batch1.mjs --write
foreach ($id in 'daizongfang','guandimiao','yitianmen','hongmengong') { node scripts/merge-landmark-manifest.mjs $id }
node scripts/stage-world-v3.mjs
node scripts/validate-panorama-gate.mjs
node scripts/landmark-import-batch1.mjs --check
npm run typecheck; npm run test:unit
npm run build:e2e
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4195 --strictPort --bypass-lock &
$env:OPENWORLD_URL='http://127.0.0.1:4195'; $env:PANORAMA_E2E_OUT='evidence/panorama-p1-batch1/panorama-e2e.json'; $env:PANORAMA_E2E_SHOTS='evidence/panorama-p1-batch1/shots'
node tests/panorama-e2e.mjs
```

## 11. 未做 / 限制（如实）

- 4 站 **hlod missing** → `status=partial`（非 release-ready）；LOD0 未压；无纹理压缩。
- collision 是 **estimated 障碍**：2m 栅格 + 3m carve，无地坪、无围墙、无 navmesh；yitianmen 只 3 盒；离开路线仍会 fall→spawn（和改前一样）；未做实际「被障碍挡住」的 Havok 走测（只有加载数、边界 carve 与路线走测证据）。
- arrival 不是站点派生眼高机位（被挡；见 §5），而是旧站 curated 机位；`derived.stationDerivedEye` 保留原派生值。
- 旧站 `world-placement` 的 `registration.confidence` 对 yitianmen/hongmengong 是 medium；anchor 是 legacy 放置锚点，未做测绘复测。
- 未更新 B1/C/D/E/F gate 证据（world contentHash 未变仍 a4d255d；但 app.ts/attractionsHash 已变 → 旧 gate 的 appTs/哈希绑定 stale；按 lead 统一 re-freeze 策略留给后续）。
- `inventory` 的 P0 state 未改（yitianmen 仍 fix/alias-no-own-lod；daizongfang fix/no-reference-photos）；manifest 以 `source.inventoryState` 对齐以过 gate。
- （已做）pano-lod-hlod 的 daimiao manifest final 已 merge+restage（§12）；4 个 batch1 站 hlod 仍 missing。

## 12. pano-lod-hlod（task-101）final 合入（2026-12-20）

收到 `DAIMIAO MANIFEST FINAL` 后：`node scripts/merge-landmark-manifest.mjs daimiao && node scripts/stage-world-v3.mjs`。

| 项 | 前 | 后 |
|---|---|---|
| daimiao manifest | 17,412 B / sha `5da2d20f…` | 19,990 B / sha `12313d9863df0d04…` |
| daimiao lod0 | 467,081 tris / 31,321,916 B / sha `a8bd698a…` | **198,135 tris / 17,650,296 B / sha `2f684815ac2da58c…`** |
| daimiao hlod | missing | **ready** 1,837 tris / 96,840 B / sha `da0289486234b75a…` |
| daimiao status | partial | **ready**（collision 仍 298 / sha `a6c6769c…` 未变；budget violation 只剩 texture 4096） |
| world.v3 | 648,939 B / `b6b96ec1…` / attractionsHash `82b43c48…` | **651,717 B / `35eac4cef0d42ba3…` / attractionsHash `0e4800ec9524829f`** |
| contentHash | a4d255d335514a7f | **a4d255d335514a7f（未变）** |
| registry | visitable 5, hlodReady 0 | visitable 5, **hlodReady 1**，byStatus `{ready:1, partial:4, contract-only:21}` |
| P0 gate | 33/33 | **33/33 PASS** |
| validate-world v3 | PASS | PASS 0 errors / 240 warnings |
| `landmark-import-batch1 --check` | 47/47 | **47/47 PASS** |
| unit | 842 / 840 pass / 2 skip | **842 / 840 pass / 2 skip** |
| panorama-e2e | 144/144 | **144/144 PASS**（重跑；daimiao lod0 数值从 world.v3 动态读取） |
| d-mainline e2e | 450/450 | 见 evidence（重跑，见 `regression-d-mainline-e2e.json`） |

未改：`world-src/landmarks/daimiao/collision.json` / lod1 / source；4 个 batch1 manifest 与 collision；`attractions.json` 的 batch1 记录。
