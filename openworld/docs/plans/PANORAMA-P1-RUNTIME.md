# 全景 P1 运行时 · attractionRegistry / landmarkRuntime / TourDirector + 岱庙接入 + e2e

> 2026-12-20 · pano-p1-runtime（task-94）· 可选 `?panorama=1` 运行；不改 world.v2 / 旧站 / 既有 gate 语义。
> **⚠️ 最终状态以 `10「用户反馈追加修复」为准**：`0–`9 是首版落盘记录（68 checks / world.v3 601,450 B / 无碰撞）；`10 是随后按高优用户反馈补的场院碰撞、一日登顶接入、旧站正面机位（88 checks / world.v3 602,268 B）。冲突处以 `10 为准。
> 结论：**P1 运行时已接通并通过真浏览器 e2e 68/68；岱庙 lod0/lod1 在真实 app 里加载并随距离切 LOD；四种模式可往返；B1 gate 经 ledger amend 恢复 29/29 PASS；既有 e2e 回归全 PASS。**

## 0. TL;DR

- **新运行时（5 个新文件）**：`src/attractions/attractionRegistry.ts`（读 world.v3 attractions + 两个 hash 校验）、
  `src/attractions/landmarkRuntime.ts`（加载 daimiao lod0/lod1 + 距离 LOD + 失败隔离）、
  `src/attractions/tourDirector.ts`（纯状态机：walk/guided/orbit/overview）、`src/ui/tourOverlay.ts`（26 站总览 + 导览条）。
- **接入**：`src/game/app.ts` 仅在 `?panorama=1` 时加载 registry、建 TourDirector/LandmarkRuntime/TourOverlay、挂 `window.__openworld.tour` API；
  无该参数时 **0 tour DOM / 0 registry fetch / tour.snapshot()===null**（e2e 已验 opt-out）。
- **岱庙合入**：`node scripts/merge-landmark-manifest.mjs daimiao` → `node scripts/stage-world-v3.mjs`：
  world.v3 601,450 B / sha256 `b15cc1ac…d7d7` / attractionsHash `b60b33aab8487092` / contentHash **不变** `deb17775e7544583`；
  daimiao **contract-only → partial**（lod0/lod1 ready + bounds + arrival/hero 两机位），其余 25 仍 contract-only；P0 panorama gate 33/33 PASS。
- **真浏览器 e2e**：`node tests/panorama-e2e.mjs` → **PASS 68/68 checks，0 console errors，0 page errors**；
  LOD0 467,081 tris / 253 meshes，LOD1 5,056 tris / 2 meshes（共 472,137 tris / 255 meshes，实测）；
  arrival 机位距 anchor 26.956 m → **LOD0**；hero 机位 377.134 m → **LOD1**；photo 实拍 PNG 1280×800（818,460 B）。
- **回归**：typecheck PASS；`test:unit` **823/823**（813 + 10 新）；`panorama:test` 14/14；`check:e2e` PASS（含 C 308/308、B6 camera 11/11、B4 NPC 34/34）；
  D mainline 450/450；E NPC 72/72；F save UI 89/89；**B1 gate 经 app.ts-only ledger amend 恢复 29/29 PASS**。
- **未宣称**：hlod/collision 仍 missing（不伪造）；LOD0 超 tris/贴图预算（467k tris / 31.32 MB / 4096px 贴图）→ 仍非 release-ready；
  orbit 是「视点固定、有界 yaw/pitch 环视」，非 positional 轨道；导览无自动定时切换（手动 next/prev/API）；未测中端 GPU 帧率。

## 1. 新增 / 修改文件

**新增（运行时 + UI + 测试）**

| 路径 | 说明 |
|---|---|
| `src/attractions/attractionRegistry.ts` | world.v3 attractions registry；校验 `contentHash`、`attractionsHash`；26 站摘要、views 排序（arrival→hero→其余）、`visitable`、`overview()` |
| `src/attractions/landmarkRuntime.ts` | Babylon `LoadAssetContainerAsync` 载 lod0/lod1；距离 LOD + 4 m 迟滞；`updateCamera()`；站点级/槽级错误隔离；`debugView()` |
| `src/attractions/tourDirector.ts` | 纯状态机 + 相机 pose 计算；无 DOM/Babylon；假时钟可单测；700 ms smoothstep 过渡；orbit 边界；overview 关闭恢复 |
| `src/ui/tourOverlay.ts` | 动态挂载（无 index.html / styles.css 改动）：`#tour-open-btn`、`#tour-overview`(26 按钮)、`#tour-bar`(机位/prev/next/环视/拍照/总览/退出) |
| `tests/panorama-e2e.mjs` | 真浏览器 e2e 68 checks → `evidence/p1-panorama-runtime/panorama-e2e.json` + `shots/*.png` |
| `tests/unit/panoramaRuntime.test.mjs` | 10 单测：registry hash 拒绝、viewPose、过渡、orbit clamp、overview 恢复、错误路径、snapshot |
| `docs/plans/PANORAMA-P1-RUNTIME.md` | 本文 |
| `evidence/p1-panorama-runtime/*` | e2e / gate / 回归日志 / 截图（见 `6–7） |

**修改**
- `src/game/app.ts`：`?panorama=1` parse（未给 `zone` 时默认 `full`）、`initPanorama()` / 预载 daimiao、tour API、photo seeding、
  pointer-lock 失锁保护（overview/guided/orbit 不误触发 pause）、guided/orbit 冻结物理罐并允许 WASD 打断回 walk、`O` 开总览、`Esc` 退出、overlay 渲染。
  **app.ts 是唯一被 B1 snapshotChain 绑定的文件 → 已 ledger amend。**
- `world-src/panorama/attractions.json`、`public/data/world.v3.json`：合入 daimiao manifest 并 restage（见 `2）。
- `tests/unit/attractionContract.test.mjs`：P0 单测原断言 26/26 contract-only；合入 daimiao 后改为 merge-aware（见 `2.3）。
- `package.json`：`panorama:runtime:test`、`panorama:e2e`；`test:unit` 末尾追加 `tests/unit/panoramaRuntime.test.mjs`。
- `evidence/b1-arc-reparam.json` + B1 报告/档案：app.ts-only hash amendment（见 `6.3）。
- `evidence/p0-panorama-contract/world-v3-stage.json` 等 3 个 restage 文件由 `stage-world-v3.mjs` 更新为合并后状态（P1 合入的预期动作）。

未改：`public/data/world.v2.json`（sha `fc28790c…376a` 未动）、`world-src/route-stations.json`、collision/nav/visual 资产、既有 gate 脚本/阈值、`src/main.ts`、`index.html`、`src/styles.css`。

## 2. world.v3 合入（daimiao → partial）与 restage

命令（本次已执行）：
```bash
node scripts/merge-landmark-manifest.mjs daimiao          # dry-run 0 errors → 实际合入
node scripts/stage-world-v3.mjs                           # 写 public/data/world.v3.json + P0 evidence
node scripts/validate-panorama-gate.mjs --report evidence/p1-panorama-runtime/panorama-gate-report.json
```

| 项 | 值 |
|---|---|
| world.v3 bytes / sha256 | **601,450 B** / `b15cc1ac4b8e926787aa001588a38be2ea3efaf4bd94de34a3d8bfe1345ed7d7` |
| contentHash（routes） | `deb17775e7544583`（= world.v2，未变） |
| attractionsHash | `b60b33aab8487092` |
| attractions 状态 | `{partial:1, contract-only:25}`；daimiao views 2（arrival, hero）；lod0/lod1 ready 各 1；hlod 0；collision 0 |
| P0 panorama gate | **PASS 33/33 checks，0 errors，1 warning**（license claimed-not-legally-reviewed） |
| attractions.json | `b4f3bf0b33a7be5e4eabc551f6501ba280ca0cba17fd0d1d1cef502875f6ba1b` |
| world.v2 | 未动：`fc28790c7c7573de…8fff376a` / 459,131 B |

### 2.1 daimiao record（运行期读到的关键字段）
- `anchor = {x:0,y:154,z:0,yawDeg:7.2}`，`stationAnchor = {s:0,x:26.56,y:154,z:-4.3}`。
- `views.arrival = {position:[26.56,155.65,-4.3], lookAt:[-10.13,165,-80.16], fovDeg:55}`。
- `views.hero = {position:[46.62,216,369.07], lookAt:[8.15,160,64.49], fovDeg:21.7}`。
- `lods.lod0 = landmarks/daimiao/lod0.glb`（31,321,916 B / 467,081 tris / sha `a8bd698a…6671c7`），
  `lods.lod1 = landmarks/daimiao/lod1.glb`（310,012 B / 5,056 tris / sha `7c432e2f…fb0124`）。
- `hlod=missing`、`collision=missing`（原样保留；不造数据）。
- 两个 lod 都是 world-baked 坐标 → **运行时不再套 anchor 变换**。

### 2.2 P0 gate 仍 PASS 的原因
`validate-panorama-gate.mjs` 按「当前声明 = 派生 status」校验，不要求全 contract-only；合入后仍 33/33（已由 pano-p1-daimiao 预先验证过 dry-run）。
P0 的 evidence 文件里 `world-v3-stage.json / world-v3-validation.json / panorama-gate-contract-only.json` 被 restage 覆盖为合并后状态（值见上）。

### 2.3 P0 单测的 merge-aware 修正（`tests/unit/attractionContract.test.mjs`）
P0 测试原本硬编码「26/26 contract-only / lod0 全 missing / views=0」；合入 daimiao 后这些断言过期。只改断言、不改 validator：
- validator summary → `byStatus {partial:1,'contract-only':25}`，lod0/lod1 `{ready:1,missing:25}`，views 2（arrival 1 / hero 1）。
- 每站循环：`deriveAttractionStatus(a) === a.status`；contract-only 才断言 missing/null/[]；非 contract-only 断言 bounds、views[0]=arrival、views[1]=hero。
- 负例（status mismatch、non-missing slot、Ajv badLod）改用 index 1（daizongfang，contract-only）避免与已合入的 daimiao 冲突。
- 结果：`npm run panorama:test` **14/14 PASS**；`npm run test:unit` **823/823 PASS**（813 基线 + 10 新）。

## 3. attractionRegistry API

`loadAttractionRegistry(url='./data/world.v3.json', {expectedCount:26})` → 校验后返回 `AttractionRegistry`：
`buildAttractionRegistry(manifest, {verifyHashes:true})` 会重算 `sha16(JSON.stringify(routes))===contentHash` 与 `sha16(JSON.stringify(attractions))===attractionsHash`，不一致直接抛错（不静默回退）。
- `get(id) / require(id) / has(id) / ids() / list() / size`
- `views(id)`（arrival 先、hero 次、其余按来源顺序） / `view(id, viewId)` / `viewIds(id)` / `visitable(id)`
- `summary(id)`（id/order/name/area/s/status/viewIds/lod 状态/tris/anchor/stationAnchor）
- `summaries()`（按 order 排序的 26 条，overview 用）
- `overview()`（total/visitable/byStatus/byArea/lod0Ready/lod1Ready/hlodReady/collisionReady/views）

运行期读 world.v3，**不读旧站路径**；daimiao 唯一 `visitable`（有 views）；其余 25 在总览里为 disabled「待接入」。

## 4. landmarkRuntime（LOD）与实测

- 只用 manifest 里 `state==='ready'` 的槽：`LoadAssetContainerAsync(baseUrl + url, scene, {pluginExtension:'.glb'})` → `container.addAllToScene()`；
  逐 mesh `isPickable=false / receiveShadows=true / computeWorldMatrix(true)`，按 LOD 切换 `mesh.setEnabled()`。
- **LOD 规则（P1 暂定，未锁参）**：相机到 `attraction.anchor` 的 3D 距离 ≤ **60 m** → LOD0；> 60 m → LOD1；4 m 迟滞防抖。
  `updateCamera()` 每帧调用（app `frame()` + `applyTourCamera()`）。
- **实测（本次 e2e，headless Chrome + d3d11）**：
  - 载入：lod0 **253 meshes / 467,081 tris / 1,953 ms**；lod1 **2 meshes / 5,056 tris / 153 ms**；合计 **255 meshes / 472,137 tris**。
  - arrival 距离 26.956 m → `activeLod='lod0'`；hero 距离 377.134 m → `activeLod='lod1'`；切回 arrival → `lod0`（LOD 往返验证）。
  - 失败隔离：单槽失败 → slot `state='error'`，站点 `status='partial'`/`error`，errors 入 `debugView().errors` 与 `landmark.errors`，不抛进 frame loop；全部失败则 `error`。
  - 无占位/无伪造：hlod/collision missing → 不加载、不生成碰撞代理。
- **不重申运行时 hash**：world.v3 的 sha256Full 已由 P0/P1 gate 与文件 hash 绑定；运行时只信 registry 校验过的 manifest。（如后续需要，可加 fetch→blob→digest，但会重复下载 31 MB。）
- 生命周期：`loadAttraction(attraction)` 幂等（并发共享 promise）；`disposeStation(id)/disposeAll()` 已提供但 P1 未做自动卸载。
- `debugView()`：`{lod0DistanceM,lodHysteresisM,activeStationId,stations[],loadedStations,errors[]}`，每槽含 declared/loaded triangles、meshes、loadMs、error。
## 10. 追加 · 用户反馈优先修复（岱庙场院可行走 / 碰撞 / 一日登顶接入 / 旧站正面机位）

> 最终状态 · 2026-12-20 · 本节数字优先于 `0–`9。优先级依据 lead 转达的「高优用户反馈」：不要把时间花在 gate 记账。

### 10.1 反馈 → 根因 → 修复

| 用户反馈 | 根因 | 修复 | 证据（e2e） |
|---|---|---|---|
| 岱庙模型「无法识别」/ 只在主线上看不到 | `?zone=full&mainline=1` 不启 site runtime → 无 GLB；HUD 还写「全路线 QA 探针」 | **一日登顶默认启用 site runtime**（registry+landmark+碰撞+tour overlay）；HUD `hud-zone` 改「岱庙 · 一日登顶」/「岱庙 · 全景 P1」；HUD hint 加「O 景点总览」 | `mainline.*`（7 项）；`08-mainline-daimiao.png`、`09-mainline-arrival.png` |
| 没有碰撞 | `world.v3 collision=missing`；landmark 无碰撞代理 | 新 `public/data/landmarks/daimiao/collision.json`（collider-proxy-v1，**302 proxies**：1 ground + 5 段城垣边界 + 296 个 2m 栅格 obstacle 盒）；运行时 `instantiateCollisionDocument` 载入 302 静态 Havok body | `boot.collisionLoaded`、`courtyard.wallBlocksPlayer`（x 26.40→29.56 停住）、`courtyard.wallStopsFurtherAdvance`（+0.0000002）、`walkBackFromWall` |
| 偏离线路就死 | 现有 full-route 碰撞只有 ±2.3 m 窄带；院落地坪没碰撞 → 掉出 `lowestAllowedY` 即 `fallRespawns++` | **ground slab** top y=153.97 覆盖 world bbox（x −142.85…157.95，z −216.1…335.7），离开石道站上院落地坪；不再 fall | `courtyard.leaveRouteNoDeath`（侧向 15 m → (38.165,154.103,−26.46)，fall 0）、`courtyard.farSideNoDeath`（35 m → (57.905,154.103,−29.66)）、`courtyard.keyboardWalkInCourtyard`（W 1.4s 走 3.08 m） |
| 旧站 GLB 正面/机位 | tour 只有 arrival/hero 两个机位 | registry `tourViews()` = 契约 views + `legacyViews` 精选 **天贶殿·重檐庑殿正面 (tiankuang)** / 东南 3/4 (tiankuang_3q) / 正阳门·城台与五凤楼 (zhengyangmen)；tour 5 机位（契约 `views` 仍只 2 条，P0 合同不变） | `guided.nextViewOldSiteViews`、`04b-tiankuang.png` |
| 「只是放一日登顶线上」/ 导览不能走 | guided 冻结物理罐；overview 开时 pointer lock 被释放 → WASD 没 intent | 保留「导览只改相机」；**WASD 移动意图打断回 walk**（e2e 在 pointer lock 下用真 W 键验证）；Esc 退导览（失 pointer lock 的 pause 已用 `suppressPointerPauseUntil` 守卫）；点击 resume-tip 重新获取 pointer lock 后键盘可行走 | `courtyard.guidedBeforeInterrupt`、`courtyard.wasdInterruptsGuidedToWalk`、`key.escapeExitsTourNoPause` |

### 10.2 碰撞代理（estimated P1 场院可玩性代理，不冒充测绘/验收）

- 生成器 `scripts/daimiao-courtyard-collision.mjs`：读 world-baked `lod0.glb` 与 `full-profile.json`。
  - 2 m 栅格 x∈[−150,165], z∈[−225,100]；扫描 structure 三角 273,463 个；每格最高点 > 154.6 m 记 blocked → 6500 格。
  - **route carve**：距 full-route 中心线 ≤3.0 m 的格子清空（234 格）→ 6266 blocked → greedy rectangle merge → **296 个 solid box**。
  - **ground**：1 个 box，top **153.97 m**（略低于 s=0 route ramp 154.0，避免双层地面在起点打架）。
  - **perimeter**：5 个 solid band（南/东/西 + 北侧两段），城垣 extents ±141.7 / ±215；**北侧留 x 22…44 的缺口** 给 full-route 出口（route 在 z≈−215, x≈33 出城）——所以沿 route 的 simulate 仍可走。
  - 输出 `collision.json`：**245,432 B**，sha256 `081412b4f67715b0…bafaf`；`collider-proxy-v1` JSON Schema valid（Ajv）；`colliderProxy` 结构 valid。`cellId=routeId=landmark:daimiao, s:[0,1], overlapM:0`（standalone 文档，不冒充 world.v2 cell）。
  - manifest：`collision.state=ready`、url `landmarks/daimiao/collision.json`、bytes/sha256/sha256Full；并加 `courtyard` 信息块。`budget.violations` 去掉 “collision missing”（tris 超预算仍在）。
- world.v3 restage：**602,268 B** / sha256 `571bc4a2b13d3206…ed99f` / attractionsHash `3cb6e6bd5a768bca` / contentHash `deb17775e7544583`（未变）；registry `collisionReady=1`；status 仍 `partial`（hlod missing）；P0 panorama gate 33/33 PASS（重跑）。
- 运行时：`initPanorama()` → `loadDaimiaoCourtyardCollision(registry.get('daimiao'))`：fetch → 字节数 + sha16 校验 → `instantiateCollisionDocument(scene, doc, bytes)` → 保存在 `this.landmarkCollision`；错误进 `landmarkCollisionError` / `errors[]`，不抛。`tour.snapshot().collision = {loaded, proxies, error}`，`tour.collision()` API。
- 注意（如实）：这是 **estimated** 代理（栅格近似、top 高度、盒状）；不是逐面精确碰撞；沿 s≈20–110 的既有主路本来就穿过模型建筑（旧 placement 与当前 full-profile 的既有矛盾），route carve 保留了这条“穿建筑走廊”让主线仍可走；**场院旁的墙/殿会挡**，但顺着主路走仍会看到旧模型内部（未重排路线/重烘 placement）。北侧缺口以外无地坪（沿主路继续走靠 route 碰撞）。
- 其他限制：无 navmesh；guided/orbit 相机仍不做碰撞射线；ground slab 是平面（视觉 Ground_岱庙 153.98–154.09），s 大时 route 高度 > floor，离开主路会落到院落地坪（可走回 s 低处再上主路）；没有跳上屋顶等。

### 10.3 一日登顶（mainline）接入

- `siteRuntimeRequested = panoramaRequested || mainlineRequested`：`initPanorama` / 预载 / tour overlay 都按它；`?panorama=1` 行为不变；`?zone=full`（无 mainline、无 panorama）仍是原 QA 探针，不加载。
- `applyZoneCopy` 中 **D mainline copy 优先**（eyebrow『TAISHAN YUDAO · D MAINLINE · 一日登顶』、chip『26 站』、lead『设计级』保持）；`hud-zone` 在 mainline 显示「岱庙 · 一日登顶」而非 QA 探针。
- e2e 验证：mainline boot 时 `tour.snapshot()≠null`、collision loaded、landmark 预载达 ready/lod0、#tour-open-btn 存在；startForTest 后走到 s≈1 时模型可见（08 截图）；按 O → overview → 点 daimiao → arrival 机位（09 截图）。**d-mainline-e2e 450/450 通过**（mainline 原有玩法/D 门证据未被破坏）。
- 回归 e2e 全部跑在静态 preview（`npm run build:e2e` + 4195 端口）上：跑期间另一个 agent 在改 `src/game/avatarVisual.ts`，dev server HMR 会整页 reload 打断长 evaluate（观测到 2 次「Execution context destroyed」）；静态 preview 无 HMR，最终结果干净：`PANORAMA=0 CHECK_E2E=0 D_MAINLINE=0 E_NPC=0 F_SAVE_UI=0`。
### 10.4 旧站机位（tour only，不改 contract views）

- `attractionRegistry.ts`：`TOUR_EXTRA_VIEW_IDS = ['tiankuang','tiankuang_3q','zhengyangmen']`；`tourViews(id)` = `orderedAttractionViews` + 上述 legacy views（来自合并后 attraction 的 `legacyViews`，已 anchor 变换、P1 已验证）；`tourViewIds`。契约 `views` 仍 arrival+hero（P0 gate views total 2，contract tests 14/14）。
- TourDirector 改用 `tourViews/tourViewIds`：`viewIds = ['arrival','hero','tiankuang','tiankuang_3q','zhengyangmen']`；`nextView/prevView` 在这 5 个里循环；`s.station.viewIds`（summary）仍是 arrival,hero。
- e2e 更新：`viewIdsAndIndex` → 5 个；`guided.nextViewOldSiteViews` 依次 tiankuang→tiankuang_3q→zhengyangmen→wrap arrival；旧站 tiankuang 截图 `04b-tiankuang.png`（天贶殿重檐庑殿正面 + 匾额，辨识度高）。
- 单测 `panoramaRuntime.test.mjs` 同步 10/10 PASS；补 `tourViewIds` 断言。

### 10.5 最终证据与回归（`evidence/p1-panorama-runtime/`）

| 项 | 最终结果 |
|---|---|
| `panorama-e2e.json` / `.log` | **PASS 88/88 checks**，0 console/page errors；10 张截图（01,02,03,04,04b,05,06,07,08,09） |
| `panorama-gate-report.json` | P0 panorama gate **33/33 PASS**（collisionReady 1，views 2，hlod missing） |
| `unit.log` / `panorama-contract-test.log` / `typecheck.log` | **823/823** · **14/14** · tsc exit 0 |
| `regression-check-e2e.log` | **CHECK-E2E: PASS**（B6 camera 11/11；B4 NPC 34/34；C-SLICE 308/308；smoke 4/4 + probe-state）— 静态 preview 4195 |
| `regression-d-mainline.log` | **D-MAINLINE-E2E: PASS — 450/450** |
| `regression-e-npc.log` / `regression-f-save-ui.log` | **72/72** · **89/89** |
| `npm-check.log` | `npm run check` exit 0：typecheck → world:validate → test:unit 823 → check:b1 29/29 → b6:camera 66012 poses / 23764 blocked / 0 violations |
| `daimiao-courtyard-collision.json` | 生成器报告（stats / checks） |
| `b1-gate-pre-amend.json` / `b1-gate-post-amend.json` | 28/29（仅 appTs）→ **29/29 PASS** |
| ledger | sha `9af7d2feec2710b6…3aafd`（`p1PanoramaRuntime` + `p1PanoramaCourtyard` 两块；appTs 终值 `dfe7fe23…db4c`）；`evidence/b1-gate-report.json` sha `0cb5f4f9…4582` generatedAt 2026-12-20T04:42:35Z |

### 10.6 ledger amend（第二次，app.ts only）

- 首版 amend（`p1PanoramaRuntime`）之后又改了 app.ts → 再跑 pre-amend gate：28/29，唯一 `evidence.snapshotChain`、唯一 mismatch `appTsSha256 b263214b → dfe7fe23`。
- 新块 `p1PanoramaCourtyard`（at/by/task/amendment/reason/old/new app hash/changed[10]/mismatchesBefore/preAmendGate/archive/evidence[13]），`p1PanoramaRuntime.supersededBy` 标注；archive 前版 ledger `7f3f724d…` → `evidence/b1-arc-reparam.s14-p1-courtyard-archive.json`，gate → `…s14-p1-courtyard-archive.json` / `…preamend.json`；`inputs.final.appTsSha256` 更新；assertions 仍 28/28；**不改**任何 world.v2/geometry/collision/nav/visual/walk evidence。
- 最终 `npm run check` exit 0；B1 gate 29/29。

### 10.7 复现（追加）

```bash
node scripts/daimiao-courtyard-collision.mjs --write   # → public/data/landmarks/daimiao/collision.json
node scripts/merge-landmark-manifest.mjs daimiao && node scripts/stage-world-v3.mjs
npm run panorama:gate
npm run panorama:runtime:test && npm run panorama:test
npm run build:e2e
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4195 --strictPort --bypass-lock &
$env:OPENWORLD_URL='http://127.0.0.1:4195'
node tests/panorama-e2e.mjs
npm run check:e2e
node tests/d-mainline-e2e.mjs ; node tests/e-npc-runtime-e2e.mjs ; node tests/f-save-ui-e2e.mjs
# 之后：ledger / B1 gate
```

（改完 src 立刻跑 dev-server e2e 要等 HMR 稳定；他人改 src 时请用静态 preview 避免整页 reload。静态 preview 4195 与 4181 共存因 vite preview command lock —— 需 `--bypass-lock`。）
