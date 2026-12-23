# W37 · content-interiors — 6 个可进 hero 内景（真实门洞 / 碰撞 / portal-lease / 内容 / audio）

> task-154 · owner **content-interiors** · 2026-12-21 · FINAL world contentHash **4997064cd74b8e0d**（W49 P1c）· interiors contentHash **2d00039554336e45**（W49 P1b 迁址 + hongmen ramp）
> Evidence: `evidence/pano-w37/` · 相关：PANORAMA-W31-WORLD-V4.md / PANORAMA-W36-CONTENT.md / PANORAMA-W39-LAYERS.md / B3-streamer-v2.md §6.6

## 0. 一句话

把 **6 个可进 hero 内景**（红门茶肆 / 壶天茶寮 / 云步茶亭 / 天街客舍 / 玉皇殿 / 唐摩崖·拓经书坊）正式注册成 `world.v4.interiors.cells`（kind `interior`，六层、portal、24 anchors、hash），
每处都有 **1.4 × 2.3 m 真实门洞**（碰撞前墙左右两片 + 门楣，中间留空）、可行走地板/台阶/家具碰撞；由 **同一个 WorldStreamer** 的 `acquire()` portal-lease 在门前 ~16 m 加载、离开 >24 m 释放并由正常 evictGrace 卸载；
内容并入现有 GameplayController（25 interactions / 18 codex / 7 items / 1 条新支线「五内景·山门访帖」，只在 inside flag 成立时可见可点），audio 并入 cell-audio-v1 + AudioExperience 室内声景衰减。

**e2e 180/180 PASS**：6 处都从路线中心线 `fixedTick` 真走入洞、用交互、撞侧墙/后墙不穿、再从门洞走出；离开 30 m 后 lease 释放 + cell 被驱逐（六层全 null）、回去可重新加载。**static audit 182/182**，**unit 9/9**，`validate-world` v2/v3/v4 全 PASS。

## 1. 验收一览

| 要求 | 结果 | 证据 |
|---|---|---|
| 5–8 个可进 hero 内景 | **6**（先 5：红门/壶天/云步/天街/玉皇殿 + 唐摩崖书坊） | `world.interiors.cells` 6；build.totals.interiors=6 |
| 真实门洞 | 1.4 m 宽 × 2.3 m 高；前墙 collider 拆 front-left / front-right / lintel 三块，门洞留空；门框/门楣/匾额外形 + 两扇折开的门叶为 visual | static-audit `.doorClearWidth`=1.35 (grid 0.05) / `.doorClearHeight`=2.3；e2e `.walkedInThroughDoor` / `.walkedOutThroughDoor` 6/6 |
| 可进可出、不穿墙 | 6/6 走入→inside→交互→走门洞出；侧墙/后墙 walking 150 tick 不越界（maxAbsA 1.44–1.45 vs aMax 1.86；maxB ≤ bMax）；0 fall | e2e `.walkedInThroughDoor` `.sideWallBlocks` `.backWallBlocks` |
| collision | 6 份 collider-proxy-v1：ground 地板（含 0.9 m apron + 台阶）+ solid 墙/顶/家具；用世界坐标 **trimesh box**（避免轴旋转歧义），78 proxies | world.interiors.*.layers.collision；static-audit B 段 |
| 独立/明确加载卸载 | 同一 WorldStreamer `acquire(cell, “w37-interior”)`；门前 16 m（loadRadiusM）加载，离开 >24 m 释放，2 s evictGrace 后卸载；重进可再加载 | e2e `.leaseLoadedFromRoute` `.releasedAndEvicted` `.reloadAfterEvict`；interiors snapshot 有 leasing/phase/layers |
| 接入 gameplay/quests/audio | W37 GameplayContent 合并进 dmain/cslice 两个 controller；promptFilter 只在 inside 显示 `int.w37.*`；inside flag 写入 GameplayState；1 条新支线（3 阶段）；audio cell-audio-v1 + AudioExperience interiorId 室内混合 | e2e `.interact.*` `.quest.completed` `.audioInteriorScene`；unit quest walkthrough 9/9 |
| 纳入密度与图鉴 | +49 可感知点（see24/hear6/do13/keep6）；W36 769 → **818**；393 窗 0 窗 <3，min=3；每内景 7–9 点；18 codex | `world-src/content/w37-interior-density.json`；`evidence/pano-w37/content-density.json` |
| 不改 world geometry（除 interior cells） | W37 只在 world JSON 顶层加 `interiors` 块（v2/v3/v4 一致），80 主 cell/routes/union 未动（交付时 contentHash 4b4daf39… / union 790d038a…）。之后 W43/W44/W41 另改 routes：最终 contentHash **4c379caa9a1961fb**、union **58aed72b75d9fc0d**（见 §8A）；W37 的 6 interior cells 未变 | validate-world v2/v3/v4 PASS；static-audit A |
| 不要 git | 未做任何 git 操作 | — |

### 最终快照（FREEZE）

| 对象 | 值 |
|---|---|
| world contentHash | **4997064cd74b8e0d**（W49 P1c FINAL，18:40；W37 交付时为 4b4daf39…） |
| world.v2 sha16 / bytes | **e3bb50e0d4cd0036** / 818,912 |
| world.v3 sha16 / bytes | **bba552e5321ef8f7** / 1,552,986 |
| world.v4 sha16 / bytes | **01b2e7c389b3f044** / 1,292,988 |
| world.interiors contentHash | **2d00039554336e45**（W49 P1b：hutian side −1 + hongmen ramp；6 cells: `w37-hongmen-tea`, `w37-hutian-tea`, `w37-yunbu-tea`, `w37-tianjie-inn`, `w37-yuhuang-hall`, `w37-tangmoya-study`） |
| W31 union | **0a86a610cf984450**（FINAL；manifest ee401c17de3bd44d；80 chunks）；W37 交付时为 790d038a56d15c2f |
| 回滚 | `.tmp/w37/backup-pre-apply/`（第一次 apply 前的 world v2/v3/v4，不含 interiors） |

> W34 overview-cine 已在本组 sha16 上重跑 **51/51 PASS** 并重绑 evidence。world contentHash 未变 → nav manifests/route-stations/attractions/W39 layers 全部保持有效（validate-world B4 nav-source projection 已显式 strip `interiors`）。

## 2. 六个内景（design-level）

| id | 名称 | hero area | 站 | host s | 门位 (x,z) · floorY | 主题 / 家具 |
|---|---|---|---|---|---|---|
| `w37-hongmen-tea` | 红门茶肆 | 红门街市 | 一天门·孔子登临处（天阶坊旁） | 1874.611 | (-242.19, -1757.11) · 240.44 | teahouse：茶柜/茶罐架/茶案+凳/长凳；1 级石阶 + 1.15 m 石基（房内地面差 0.93 m） |
| `w37-hutian-tea` | 壶天茶寮 | 松石溪桥 | 壶天阁 | 5457.435 | (-1395.75, -4408.72) · 665.77 | teahouse：松萝茶柜/药草架/松木茶案/泥炉；**W49 P1b 迁至同 s side −1**（原 side +1 被壶天阁 shell 占） |
| `w37-yunbu-tea` | 云步茶亭 | 松石溪桥 | 云步桥 | 7026.337 | (-1591.42, -5670.83) · 897.45 | teahouse：云步茶台/观瀑长凳/石茶案/石鼓凳 |
| `w37-tianjie-inn` | 天街客舍 | 天门天街 | 天街 | 8849.662 | (-2133.77, -6761.96) · 1457.52 | inn：木榻/木案/行囊木箱/灯盏架/炭盆 |
| `w37-yuhuang-hall` | 玉皇殿 | 岱顶 | 玉皇顶 | 9594.935 | (-1903.79, -6946.43) · 1532.77 | shrine：香案/玉皇金身座/铜香炉/朱柱×2 |
| `w37-tangmoya-study` | 唐摩崖·拓经书坊 | 岱顶 | 唐摩崖 | 9342.978 | (-1887.38, -6790.12) · 1490.57 | study：拓印案/晾拓长案/碑帖架/墨凳 |

全部 6 处：房体 4.4 × 5.6 m、墙高 3.2 m、墙厚 0.34 m、门 1.4×2.3 m、双坡灰瓦屋顶（檐口/正脊/脊饰；玉皇殿金瓦）、匾额、灯（emissive glow 单独 primitive）、内墙裙/卷轴/横梁；每个 GLB 712–844 tris（总 4,698 tris / 632,440 B）。

**选址方法**：沿 full-profile 弧长轴取 host s、按切向取左右法向（side × lateralM），用 union 的 `GroundSampler` / `SolidSampler`（其中 trimesh 改用 3D 点-三角形距离 `blockedStrict`，因为原 `pointInTriVertical` 的 XZ 投影会漏掉竖直面）做严检：
房体（含墙/顶）内部 0 union solid、approach 中心带 ±0.45 m 0 union solid、apron/台阶 0 union solid、地面连续（0.2 m 采样 maxStep ≤ 0.27）、房内高差 ≤ 1.05 m。
迭代记录：初选 hongmen s1894/d8.2、s1896/d5.8、s1898.5/d9、hutian s5469/d2.2、s5465.4/d6.2 都在更严探针下发现 union landmark structure 表面擦入房间/入口带 → 用「严格占用图」（s×lateral 0.5 m 栅格 × 5 高度 + nearTri3D）重新筛址，最终定：hongmen **s=1874.6 / side −1 / d=2.2**，hutian **s=5457.4 / side +1 / d=2.2**（W49 P1 后 hutian 迁至同 s side −1，见 §8B）。其余 4 处一次通过。

## 3. world 注册（`world.interiors`，v2/v3/v4 同块）

```jsonc
world.interiors = {
  schemaVersion: "w37-interiors-1", contract: "world.v4.interiors", contentHash: "04d58eb556847cac",
  streaming: { mode: "portal-lease", anchorKind: "cells", requiredLayers: ["collision","navigation"],
               leaseLayers: [gameplay,collision,navigation,visual,audio,hlod], loadRadiusM:16, unloadRadiusM:24, owner:"w37-interior" },
  counts: { interiors:6, portals:6, anchors:24, layers:36, mainCells:80 },
  cells: [ { id, kind:"interior", routeId:"full", title, host:{routeId,s,chunkId,stationId,heroArea,side,lateralM,rowIndex},
             s:[hostS,hostS+2], bounds:{min,max}, contentHash, localFrame:{origin,ux,uz,vx,vz,yawRad},
             roomLocal:{aMin:-1.86,aMax:1.86,bMin:0.34,bMax:5.26,floorY},
             anchors:{door,entry,exit,center,lookAt,list}, portal:{...}, streaming:{...}, approach:{...},
             content:{codex,interact,hear,quest}, layers:{visual,collision,navigation,gameplay,audio,hlod}, stats:{...} } ],
  portals: [...6], anchors: [...24], sources: [design, content, layerPack]
}
```

- **W37 不改 route.cells**：W37 交付时 80 主 cell 原样（contentHash 4b4daf39…，union 790d038a…）。后续 W43/W44/W41 才改 routes/union → 最终 f6e2… / a574…（见 §8A）；`world.interiors`（6 cells / 04d58eb5…）全程未变。
- **WorldDatabase** 把 `world.interiors.cells` 加进同一 `cellMap`（`db.cell(id)` / `interiorCells()` / `hasInterior()`）；`loadWorldDatabase` 额外校验 interiors 块（schemaVersion / kind / routeId / bounds / collision+visual records / 无重复 id）。
- **validate-world.mjs** 新增 W37 interiors contract（6 cells / 6 portals / 24 anchors / 36 layers / 49 gameplay nodes / 78 collision proxies）：逐层 bytes/sha/record、cell.contentHash、collision doc 绑定（cellId/routeId/s/units/overlapM/portals/semanticCounts）、nav block 结构、gameplay nodes/contentRefs/questStages、audio musicSection + computeSoundscape 公式 + 所有 mp3 引用 sha、HLOD GLB 三角数回读、anchor in bounds。v2/v3/v4 全 **0 errors / 0 warnings**。
- **nav 不破**：`navProjectionSource` 显式 strip `interiors` → 既有 B4 nav manifest 的 `sources.world` projection 仍逐字节一致（validate-world v2/v3/v4 B4 全 PASS）。
- 派生文件：W37 交付后 W41/W43/W44/W45 已按最终 f6e2 重绑（route-stations、attractions、landmark-inventory、nav manifests、pwa chapters、terrain-collision、W39/W42 layers、gates）。W37 自己的证据已按 f6e2 重跑（§8A）。
- 新增 source 只放在 `world.interiors.sources`（不改 world.sources，避免影响 nav projection）。

## 4. 几何与碰撞

- `collider-proxy-v1` 每内景 1 份（`public/data/interiors/<id>.collider-proxy.json`），proxies = 1 ground 地板（a±2.2, b−0.9…5.6, 顶 floorY, 厚 1.15 m 兼作石基）+ 0–1 级台阶 ground + 6 墙/顶 solid + N 家具 solid。78 proxies（hongmen 15 / hutian 13 / yunbu 12 / tianjie 13 / yuhuang 13 / tangmoya 12）。
- 前墙 collision 三块：`front-left` a[-2.2,-0.7]、`front-right` a[0.7,2.2]、`lintel` a[-0.7,0.7] y[floorY+2.3, +3.2]（b 0…0.34） → **门洞 1.4 × 2.3 m 物理留空**。侧墙/后墙/顶（+0.18）闭合；家具（茶案/柜/榻/香案/金身座/柱…）各一块 solid。
- 全部用 **世界坐标 trimesh box**（12 tri/块）而非 box+yaw：① 与 union 的 trimesh 一致、② 不受 box yaw 约定歧义影响；Havok 以 `PhysicsShapeMesh` 实例化，`semantic ground` layer1 mask3840、`solid` layer2 mask3840（同 union）。
- **union seam 冲突修复**：W31 的 `physicsWorld.instantiateCollisionDocument` 在 union active 时把所有非 union doc 当 legacy 抑制为 empty instance → 初测 e2e 时玩家掉到 240.0（union ground）而不是 floorY 240.44。修：`walkableUnion.ts` 新增 `isW37InteriorColliderDoc(doc)`（generator 含 `build-w37-interiors`）；union mode 下 **实例化但不算 union chunk**（不污染 unionDocIds/stats）。修后 e2e teleport entry → y=floorY+0.1 grounded；走入门洞 y 从 240.31→240.44。
- 静态 clearance（audit 182 项）：门洞净宽 1.35 m（0.05 m grid，declared 1.4）、净高 2.3 m；中心线 depth −2.0…+1.5 m × 3 高度 0 blocked；15 个墙/顶 near-face 探针全 solid；家具 24 件全 solid；房体（1.86×5.26 内域，0.12 步 × 5 高）**0 union solid**；approach 带（±0.45）**0 union solid**；apron/台阶 **0 union solid**；approach 地面连续（0.1 m 采样 maxStep≤0.27，无缺地面）。
- 门洞两侧/门楣的**视觉**：红/深木门柱+门楣+匾（4 个金色字块占位，文字在 UI/内容里）+ 两扇折开的门叶（视觉，不 collision）；阈值石 0.045 m 视觉（不挡）。

## 5. 流式 — 统一 WorldStreamer 的 portal-lease（B3 §6.6）

1. 引擎仍是同一个 `routeRuntime` 的 `WorldStreamer`（`requiredLayers=[collision,navigation]`，loaders 未变）。
2. `src/game/interiorRuntime.ts`（新，~300 行）：每 tick 以玩家 feet 坐标对所有 interior cell 做距离/房间局部坐标判定（`localFrame` + `roomLocal`）。
   - **wanted = inside || dist(portal center) ≤ 16 m** → 还没 lease 就 `streamer.acquire(id, "w37-interior", {layers:["gameplay","visual","audio","hlod"], priority:"critical"})`；`closureLayers` 自动补 host route required `collision,navigation` → 六层全部由既有 loaders 加载/校验。
   - **!inside && dist > 24 m** → `lease.release()`；cell 失去 demand，按 route `evictGraceMs=2000` 被正常 `evictCell()` 卸载六层（visual/audio/hlod dispose、collision 释放 Havok body）。
   - `inside` 用 localFrame 变换后在 `roomLocal` 内（margin 0.08）→ 变化时回调 `onInsideChange`。
   - `ensureLoaded(id)` / `snapshot()` / `isLoaded(id)` / `stats()` 调试用；`dispose()` 释放所有 lease。
3. `routeRuntime`：`tickStreaming(s, pos?)` / `tickFrame(dt, pos?)` / `ensureCoverage(s, pos?)` 现带玩家 feet（app.ts 各 call site 传 `this.player?.feet`）→ 在 `updateAnchor`、`awaitTicket` pump、`ensureCoverage` 后都调 `interiors.update(lastPos)`；`runtime.interiors` 暴露。
4. app.ts：`onInteriorChange` 把 inside flag 写入 GameplayState（`w37.inside.<cellId>`）、toast「步入内景 · …」、AudioDirector `cue("ui")`、更新 promptFilter 可见集；`interiors()` / `interiorTeleport(id)` 进 `window.__openworld`（e2e 用）。
5. `world.interiors.streaming` 记录 loadRadiusM 16 / unloadRadiusM 24 / leaseLayers；portal + anchors(door/entry/exit/center/锚) 均在 cell 上，`world.interiors.portals/anchors` 聚合。

E2E 实测（`pano-w37-interiors-e2e.json`）：boot 时 loaded=[]、leasing=[]；teleport host.s 后 lease 自动加载（6 层齐，collisionBodies=proxies 12–15、visual 712–844 tris、hlod 16 tris、audio music + interiorAudio）；teleport host.s+30 后约 2–3 s 内 loaded 不含该 id、六层 false；再回 host.s 能重新加载。

## 6. 内容（并入现有 GameplayController / Quest / Codex / Inventory）

- 新文件 `world-src/gameplay/w37-interiors.content.json`（`validateGameplayContent` 0 errors）：**25 interactions / 18 codex / 7 items / 1 quest**。
- app.ts 用现有 `mergeGameplayContent()` 把 W37 content 合并进 **dmain（full mainline）** 与 **cslice（street）** 两个 controller；不改 d-mainline / c-slice 内容文件。
- **inside-only**：每个 W37 interaction 带 `conditions: [{type:"flag", id:"w37.inside.<cellId>"}]`；另在 `GameplayControllerOptions` 加可选 `promptFilter`（app 传 `interiorPromptVisible`），非 0.5 在门外时**完全不显示** W37 的 blocked prompt；`onInteriorChange` 同步 `interiorInsideInteractionIds`。
- 每处 3 个免费互动（看匾/用茶/看茶牌等，once+codex/item），5 处另有 `int.w37.<key>.visit`「山门访帖 · 行程」；红门茶肆有 `int.w37.quest.take`，玉皇殿有 `int.w37.quest.turnin`。
- **新支线 `w37.side.inners`「五内景 · 山门访帖」**：stage1 红门茶肆「案上的山门访帖」揭帖（startQuest）→ stage2 五内景逐一 `visit` 记行程（5 个 interact objective）→ stage3 回玉皇殿交帖 → onComplete：`item.w37.visit_rubbing` + `codex.w37.quest` + flag `w37.side.inners.done` + counter `w37.side.completions`。
- codex：5 主图鉴（茶肆/茶寮/茶亭/客舍/玉皇殿）+ 12 细目（女儿茶/松萝/壶天泉/云步山泉/临瀑窗/天街宿帖/风灯/香案/长明灯/拓片/碑帖架…）+ 1 支线图鉴 = 18；items：6 免费+1 支线奖励 = 7。
- 内容与原 W36 的 10 支线/769 点**并存不冲突**（新 id 全 `w37.*`），W36 内容文件未改（W39 哈希链不变）。

## 7. audio 接入

- 每内景有 `cell-audio-v1`（`public/data/audio/cells/<id>.audio.json`）：音乐 movement = `musicSectionFor("full", midS)`（真实 mp3 url/bytes/sha256）、8 层 ambience = `computeSoundscape(ctx)` 的确定性答案（逐层验证）、`interiorAudio` 内景声景提示 + `guide:{stations:[],pois:[],poems:[]}`。
- `AudioExperience`：`AudioScene.interiorId?: string|null`；`app.tickAudioExperience()` 每帧传当前 `interiorInsideId`；`getSoundscapeMix()` 在 interiorId 时对户外层 ×0.32（wind/birds/insects/stream/waterfall/market/rain）、temple +0.16（cap 1）→ **室内声景**；`status().interiorId` 暴露；`onInteriorChange` 里 `AudioDirector.cue("ui")`。e2e 验证进入后 `audioExperience().interiorId===id`，走出后恢复 null。
- 未加新音频资产；内景音频是现有 6 音乐/8 ambience 的复用 + 室内衰减。

## 8. 验收证据（`evidence/pano-w37/`）

| 检查 | 结果 | 文件 |
|---|---|---|
| 真浏览器 e2e（full mainline） | **180/180 PASS**（~70 s，0 console/page error） | `pano-w37-interiors-e2e.json` + `shots/w37-*.png`（18 张：approach/inside/door）+ `shots/contact-w37-e2e.png` |
| static audit（cleanroom 探针） | **182/182 PASS** | `static-audit.json` |
| unit | **9/9 PASS** | `unit-w37Interiors.log` |
| validate-world v2/v3/v4 | 全 PASS，0 errors / 0 warnings；W37 interiors 6 cells 全查 | `world-v{2,3,4}-validation.json` |
| typecheck | PASS（EXIT 0） | `typecheck.log` |
| W39 layer unit 回归 | 7/7 PASS（contentHash 未变 → 仍绿） | 运行输出 |
| W34 overview e2e（外部 owner 重跑） | 51/51 PASS on final sha16 | overview-cine 报告 |
| density | 769 → **818**；0/393 窗 <3；min 3；+49（see24/hear6/do13/keep6） | `content-density.json` |
| build/apply | 6 cells；4,698 visual tris / 632,440 B；78 proxies / 72,617 B collision；96 HLOD tris；90 nav nodes；49 nodes | `build.json` `apply-report.json` |

### e2e 每内景检查（28–29 项）

- `leaseLoadedFromRoute` / `leaseOwner` / `collisionBodiesInstantiated`（bodies==proxies>0）/ `visualLoaded` / `gameplayAudioHlodLoaded`；
- `walkedInThroughDoor`（teleport host.s→fixedTick 朝门→insideId 翻转，71–80 tick，0 fall，end y==floorY±0.1），`insideFlagSet`，`promptInsideAvailable`，`audioInteriorScene`；
- 互动：`interact.*` 全部 ok（含 take / visit / turnin）；`w37CodexUnlocked`；
- `sideWallBlocks`（150 tick 走侧墙：maxAbsA 1.44–1.45 ≤ aMax 1.86+0.12 且 ≥ aMax−0.45；inside 不变），`backWallBlocks`，`wallWalkGroundedNoFall`；
- `walkedOutThroughDoor`（34 tick 走出，insideId null），`exitFlagCleared`，`exitPromptGone`，`exitGroundedNoFall`，`audioInteriorClearedAfterExit`；
- `releasedAndEvicted`（六年层 false、lease inactive），`streamerNoLongerLoaded`，`reloadAfterEvict`；
- 全局 `quest.completed` / `quest.rewardItem` / `quest.codexUnlocked` / `quest.w37CodexCoverage`（≥14→实际 18）/ 零 console/page errors。

## 8A. 最终世界（W43/W44/W41）与 W37 回归修复

W37 交付时（W41 之前）world contentHash=**4b4daf39ae2ba9f6**，union=790d038a…。之后 W43（portal 重定位 / 关帝庙左移）、W44（wide ramp + shoulder）、W41 重绑，最终冻结点为：

| 对象 | FINAL（W49 P1c · 4997） |
|---|---|
| world contentHash | **4997064cd74b8e0d** |
| world.v2 | **e3bb50e0d4cd0036** · 818,912 B |
| world.v3 | **bba552e5321ef8f7** · 1,552,986 B |
| world.v4 | **01b2e7c389b3f044** · 1,292,988 B |
| union | **0a86a610cf984450** · manifest **ee401c17de3bd44d**（80 chunks） |
| spatial-graph / profile / attractionsHash | **25ab59c4d474125e** / **2ad6f730da7c47ac** / **ad9e1925a84a9366** |
| world.interiors | **2d00039554336e45**（W49 P1b 迁址+ramp 后） |

**W44→W37 回归（已修）**：W44 的 13 列 wide route-ground ramp 盖到 hongmen 室内 → old terrace 239.7 → 240.2（approach/step 带高度未变）。PhysicsCharacterController._tryStepUp 的 down-cast 命中 floor 前缘 normal=[0.76,0.59,-0.27] → dot(up)=0.59 < maxSlopeCosine 0.6428 → 返回 -1 → 玩家卡在 b=-1.17 / y=240.33；W37 e2e 160/198。已排除 maxStepHeight（0.26→0.4 无效）与 step collider（摘掉无效）。
**修复（world-unify，d381→7f3e）**：6 个 W37 interior chunk（full-009 / 027 / 036 / 059 / 062 / 063）回退 pre-W44 **3 列 route-ground ramp**（±2.3，同 b96）且不生成 shoulder；其余 59 full chunk 保持 13 列 + shoulder。hongmen 室内 ground 回到 239.71。
**f6e2（FINAL #2，18:03:37）**：build-world-v4 修订删 6 条 stale shoulder records（7f3e → f6e2；union/graph 不变）。之后被 FINAL #3 取代。
**post-FINAL#3 stationSource sync（18:48:43）**：当时 world.v3 sha → bc01687e642b78be（原 8afb39dc）、attractions.json 41e6cac48ca26e56、inventory 22665e731f415c24、route-stations 085f24d49d2b4130；contentHash 4c379caa9a1961fb 不变。随后 **W47 步骤1** 又更新了 v3 / attractions（见下）。

**4c37 上 W37 复跑**：validate-world v2/v3/v4 PASS（W37 interiors contract 6 cells）· static audit **182/182** · unit **9/9** · **e2e 180/180 PASS**（0 console/page errors；本文件与 evidence/* 已是 4c37 版本）。

**FINAL #3（4c379caa9a1961fb，18:39:55）**：W44 hairpin guard — W41 after-bypass 4 flagged / 1 zone（full-061 hairpin：上层支路 s9223–9232 y≈1490.5 距下层走廊 s9116.6 y≈1473.5 仅 6.9–9.8 m，被 13 列 wide ramp ±6.5 覆盖）→ **full-061 整 chunk 回退 pre-W44 3 列 route-ground ramp（±2.3）+ 无 shoulder**（与 6 个 W37 protected chunk 同法）→ protected 7 chunks；wide 58 + 3-col 7 + noRamp 1；shoulder 58 chunks（82e1825a3d2bd9ca / 143,106 tris / 4,080,608 B）。after-bypass 重跑 **flagged 0 / zones 0 / maxEx 0**。
**4c37 上 W37 复跑**：validate-world v2/v3/v4 PASS（W37 interiors contract 6 cells）· static audit **182/182** · unit **9/9** · **e2e 180/180 PASS**（0 console/page errors，首轮即通过）· tsc 0。本文件与 evidence/* 均为 4c37 版本。

**W47 步骤1 · visual carve（~19:57）**：20 个 landmark LOD0 按 W8 shell 判据裁 13,745 tris（doumugong 2083 / shibapan 2097 / bixiaci 3002 / yuhuangding 1026 / tianjie 1010 / tangmoya 984 / riguanfeng 816 / shengxianfang 755 / wuyueduzun 609 / yitianmen 122 / hongmengong 321 / wanxianlou 218 …）；lod1/hlod 未改。新 sha：attractions.json **6f108af7c72d66f8** · attractionsHash **3fa3cd7a9b0cb2f1** · v3 **50351566c02bc9f9** · v4 **7d5a3eb95cc974d0**；v2 6f4e59fe、contentHash 4c379caa、union 58aed72b、graph 25ab59c4、inventory 22665e73、route-stations 085f24d4 不变。W37 复跑：validate-world v2/v3/v4 PASS · static 182/182 · unit 9/9 · **e2e 180/180 PASS**（w4sha16 7d5a3eb9）。注：e2e 首跑 179/180 为 Chromium 临时目录 254 个旧 profile 导致 console ERR_CACHE_WRITE_FAILURE；清理旧 playwright profile 后重跑 180/180。

**W47 FINAL（797d387c5b8c8114，20:16）**：LOD0 carve（step1）+ **19 landmark lod1+hlod carve 38 文件**（同 corridor 判据无 shell 过滤）→ 更新 a.lods/lod manifest + hlod layer 的 landmark-hlod record（16 cells 的 triangle/bytes/sha、hlod.bytes/triangles、stats）→ 新 contentHash；**terrain cap**：s3600–3760 半径 45 m 内 terrain-high 顶点压到 route−1.15（main 2 处 / cz-0 155 处，max 16.6 m）→ 3656.7 岩板消失（terrain-high sha 66a22fe4c59f6f7d，不影响 world hash）。最终 sha：v2 **c8f479e9d193eb41** · v3 **f5a7a735ba0b19ce** · v4 **52f5e3b2b56c836e** · attractions.json **14b43e27bb07f958** · attractionsHash **4c1fafefb2bf40aa** · route-stations **da8ed2918a92bf00**；union 58aed72b · graph 25ab59c4 · profile 2ad6f730 · shoulder 82e1825a 不变。W37 复跑：validate-world v2/v3/v4 PASS · static 182/182 · unit 9/9 · **e2e 180/180 PASS**（w4sha16 52f5e3b2，0 console/page error）· tsc 0。

## 8B. W49（site-first P1 / P1b / P1c）后的 W37 变更：hutian 迁址 + hongmen 门槛缓坡

W49 把 21 站 site-first 重排。中间态：P1 `d4d2645805275576` → P1b `2933e1e9751910ba` → **P1c FINAL `4997064cd74b8e0d`**。最终：v2 e3bb50e0 · v3 bba552e5 · v4 01b2e7c3 · attr c98e5c6a · attrHash ad9e1925 · union 0a86a610 · manifest ee401c17 · shoulder 98875979 · routeStations aa92bee9 · inventory 1d293ac0 · merged 31c134cb · **interiors 2d000395**。

1) **w37-hutian-tea 迁址（W49 P1 → P1b）**：W49 P1 把 hutian 整组 lat +13.4 + widen 后，壶天阁 shell trimesh 盖住原 w37-hutian-tea 的 room body（static audit **329/6720 hits**，181/182 FAIL；local a −0.66…1.86、b 0.46…5.26 全高）。lead/world-unify 裁决 **B**：W49 site-first 优先，W37 内景迁址。候选扫描（同 s side −1 + 附近 s ±30 m 两侧）：**同 s 5457.435 的另一侧 side −1（lateral 2.2）通过全部 union 探针**（roomBody 0 / approach 0 / apron 0 / flat 0.83）。改 design `w37-hutian-tea.side 1→-1`（hostS 5457.435 / lateralM 2.2 不变）→ rebuild → apply。新 localFrame origin [-1395.749, 665.77, -4408.722]，ux −0.481 · uz −0.8767 · vx −0.8767 · vz 0.481；door (−1395.75, −4408.72)；floorY 665.77。内容 s 锚点不变（同 s）。
2) **w37-hongmen-tea 门槛缓坡（W49 P1 → P1b）**：W49 P1 改 yitianmen 附近后，hongmen 室内 union ground 239.71→239.67 → rebuild 后 floorY 240.44→240.45、step top 240.29→240.30 → step-up 又失效（down-cast normal dot 0.564 < 0.6428，卡 b=−1.17）。修：`build-w37-interiors.mjs` 加 `triRamp`；design hongmen `rampStep:true` → `ground:step:0` 由 15 cm 台阶盒换成 **~18° 缓坡**（b −1.5…−0.9，顶 240.30→240.45）；visual 台阶不变；roomLocal/localFrame/floorY 未变；proxy 数不变（78）。e2e hongmen 29/29 恢复。
3) **interiors contentHash**：04d58eb5（W37 交付）→ cfd8e22d（hutian side −1）→ **2d00039554336e45**（+ hongmen ramp）。
4) **P1c FINAL 复跑**：validate-world v2/v3/v4 PASS · static audit 182/182 · unit 9/9 · **e2e 180/180 PASS**（w4 01b2e7c3；0 console/page error）· tsc 0。

## 9. 诚实边界 / 未做

1. **design-level**：选址 s、房体尺寸、家具、匾额/文案/codex/任务全是本项目设计级内容，不是测绘/史料；`designLevel:true` 全标。
2. **不是掏空既有庙宇 model**：6 个内景是贴着 host 路线建的新独立 room volume（严格避开 union 现有 solid），并非把岱庙/碧霞祠既有建筑网格挖出室内。红门茶肆在红门街市天阶坊旁（s1874.6），不是 W36 POI「红门街市·茶肆(s1790)」同一坐标，但同属红门街市 hero 区。
3. **画面**：vertex-colour 低模风格（无贴图/PBR 法线）；有门框、匾、屋面瓦垄、梁、灯、家具、卷轴等，但只算「可读的 hero 内景」，不是 4K PBR 级美术。
4. **audio**：室内声景为现有 soundscape 的确定性衰减（不是新录的室内 ambience 素材）；ambience/music 引用是既有 mp3；`interiorAudio` 是描述性 cue。
5. **导航**：每个内景有合法 nav-cell-v1（15 nodes/32 edges）+ 计入六层，但 NPC/NavWorld 不吃 interior 节点（仅玩家可走）。
6. **门洞尺寸**：declared clearWidth=1.4 / clearHeight=2.3；0.05–0.1 m 网格探针读 1.35 / 2.3（相邻墙面被算进边界一步）。e2e 真走通过。
7. 旧证据（旧 world sha16 绑定的）需 W41 重绑；world contentHash 未变使 W39/derived 仍有效。
8. 未跑全量 `npm run test:unit` / 全 e2e 回归（W41 负责重绑）；已跑 W37 unit 9/9、W39 unit 7/7、tsc、validate-world ×3、static audit、W37 e2e。
9. 没有 git 操作（未 diff/commit/push）。

## 10. 复现

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
node scripts\build-w37-interiors.mjs        # 6 visual GLB + collider + gameplay/audio/nav/hlod + content + ledger
node scripts\apply-w37-interiors.mjs        # world.interiors → world.v2/v3/v4（.tmp/w37/backup-pre-apply 为回滚）
node scripts\validate-world.mjs
node scripts\validate-world.mjs --world public\data\world.v3.json
node scripts\validate-world.mjs --world public\data\world.v4.json
node scripts\audit-w37-interiors.mjs        # static 182/182
node --experimental-strip-types --test tests\unit\w37Interiors.test.mjs
$env:OPENWORLD_URL='http://127.0.0.1:4180'; node tests\pano-w37-interiors-e2e.mjs   # 180/180 + shots
```

改 content 后需重跑 `build-w37-interiors` → `apply-w37-interiors` → validate-world（W39 那套 chain 同理：任何 world.json 重写要重跑 apply，不然 layer sha 会与 world 记录不一致）。

## 11. 文件

**新（W37）**：
- design: `world-src/interiors/w37-interiors.design.json` · layer pack `world-src/interiors/w37-interiors.by-cell.json` · `world-src/gameplay/w37-interiors.content.json` · `world-src/content/w37-interior-density.json`
- data: `public/data/interiors/<id>.visual.glb` / `.collider-proxy.json` / `.gameplay.json`（6 each）；`public/data/audio/cells/w37-*.audio.json`（6）；`public/data/generated/nav/interior/cells/w37-*.nav.json`（6）；`public/data/hlod/cells/w37-*.hlod.glb`（6）
- scripts: `scripts/build-w37-interiors.mjs` · `scripts/apply-w37-interiors.mjs` · `scripts/audit-w37-interiors.mjs`
- src: `src/game/interiorRuntime.ts`（新）
- tests: `tests/unit/w37Interiors.test.mjs` · `tests/pano-w37-interiors-e2e.mjs`
- evidence: `evidence/pano-w37/{build,apply-report,static-audit,pano-w37-interiors-e2e,content-density,summary}.json`、`world-v{2,3,4}-validation.json`、`{typecheck,unit-w37Interiors}.log`、`shots/w37-*.png`（18）+ `contact-w37-e2e.png`、`README.md`
- doc: 本文件

**改（小锚点，均可回退）**：
- `src/game/routeRuntime.ts`（interiors 实例 + pos 参数 + update + 返回/ dispose）· `src/game/zone.ts`（pos 参数 + interiors 类型）
- `src/game/app.ts`（W37 content merge、promptFilter、onInteriorChange/inside flags、`interiors()`/`interiorTeleport()`、所有 tick/coverage 传 `player.feet`、tickAudioExperience interiorId）
- `src/ui/gameplayController.ts`（`promptFilter?` 选项 + promptsAt 过滤）· `src/audio/audioExperience.ts`（`AudioScene.interiorId` + 室内 soundscape 衰减 + status.interiorId）
- `src/world/worldDatabase.ts`（注册 interiors cell + 块校验）· `src/world/walkableUnion.ts` + `src/world/physicsWorld.ts`（W37 interior collider 在 union mode 下实例化，不计 union 统计）
- `scripts/validate-world.mjs`（W37 interiors contract + nav projection strip interiors）· `package.json`（w37:* scripts + test:unit 加 w37Interiors）
- data: `public/data/world.v2.json` / `world.v3.json` / `world.v4.json`（顶层 + `interiors` 块；routes 未改）· `.tmp/w37/backup-pre-apply/`（回滚）
