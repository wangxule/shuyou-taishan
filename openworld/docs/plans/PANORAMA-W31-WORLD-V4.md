# W31 · world v4 空间图 + combined walkable union + spatialAssembly validator

> task-148 · owner **world-unify**（唯一 world writer）· 2026-12-21 · 已冻结（contentHash **b377130bda375cf6**）
> 证据：`evidence/pano-w31/` · 设计根：`world-src/spatial/spatial-graph.json` · 新 e2e：`tests/pano-w31-spatial-assembly-e2e.mjs`

> **2026-12-21 13:35 后记**：W39 layer-completion（task-156）六层补全重烘后 world contentHash = **4b4daf39ae2ba9f6**（v2 sha 995c82b8… / v3 sha 85e15d7e… / v4 sha 1f4359bf…）；W31 的 union **790d038a56d15c2f**、spatial-graph **da108afb87026914**、full-profile **2ad6f730da7c47ac** 均未改（只追加 gameplay/audio/hlod layers + stats）。W31 validator **21/21** 与 e2e **87/87** 已在 4b4daf39 上复跑 PASS，e2e evidence `worldContentHash` 现为 4b4daf39。详见 §12。

## 0. 最终 hash（FREEZE）

| 对象 | sha16 | 说明 |
|---|---|---|
| world contentHash | **b377130bda375cf6** | world.v2 / world.v3 / world.v4 同 contentHash |
| world.v2.json | `699aed92c4e57c64` | 448,541 B（默认运行投影） |
| world.v3.json | `a9921463a5a62f59` | 1,093,060 B（v3 + attractions + walkableUnion/spatial） |
| world.v4.json | `7d64f49aacc985ef` | 922,309 B（world v4；与 v3 除 schemaVersion 外语义一致） |
| walkable-union contentHash | **790d038a56d15c2f** | `public/data/spatial/walkable-union.json` sha16 `f1969be5757e2231` (123,125 B) |
| spatial-graph | `da108afb87026914` | `world-src/spatial/spatial-graph.json` (223,642 B) |
| full-profile | `2ad6f730da7c47ac` | W33 重坡后（22,246 rows / 6,249 steps） |
| route-stations | `6c9597501b73f9b9` | snapshot.worldV2 已重绑 b377130b |
| attractions | `765d4530f2a03feb` | attractionsHash `da98cbedbec3af26`；inputs.world 已重绑 |
| W32 patch | `e6f879db7ce46c7c` | w32-gongbei-climb.json (364,134 B) → full-065 |

80 份 union collider：`public/data/spatial/union/<cellId>.collider-proxy.json`，合计 **2,753 proxies / 503,725 tris / 18,393,186 B**。

## 1. 结论一览

| 验收项 | 结果 | 证据 |
|---|---|---|
| 80/80 chunk 有 combined walkable collider（= 80 cells，id 不变） | PASS：66 full + 3 street + 11 stairs，一 cell 一份 doc | `spatial-assembly.json` structure.* |
| anchor in bounds / grounded / capsule clear | 26/26；max |ground−anchor| 0.223 m；26/26 capsule ±0.6m×0.3–1.8m 清空 | anchor.* |
| ground≈route（中心线） | 21,988 rows（s≥284）0 void，max|d| 0.200 m | ground.centerline |
| lateral 0–2 m | 197,892 samples 0 void，max|d| 0.207 m，maxAdjacentStep 0.03 m | ground.lateralBand |
| terrain below road | 2.5 m 带内 5,977 tris，0 高于路面（max −1.0 m） | terrain.belowRoad |
| chunk 接缝 0 夹缝 | 65/65 边界两侧 ground 高度差 max 0.0 m，0 void | seam.continuity |
| portal mask（双向可通） | 4 street portals（1,743 samples）+ 10 W27 gate masks（4,250 samples）blocked 0 | portal.* |
| 0 stuck / 走廊净宽 | centreline 0 blocked；每 s 围绕中心线的连续净宽 min **2.75 m**；7 行有路边障碍（树/石）但不清空中心线 | overlap.walkBandClear |
| source partition | 全 full-zone：terrain 57,350 tris、landmark trimesh 342,638 tris 与源文档逐一相等 | structure.partition* |
| 默认 physicalRoam / union-only | 默认 URL 即 world.v4 union；legacy collision 文档由 seam 跳过（terrainCollision().proxies=0）；0 duplicate body | e2e union.* |
| e2e（真实浏览器） | **PASS 87/87**（default-world-v4-union）：66 full + 3 street + 11 stairs=80/80 walked；24 random lateral；66 roundtrip；69 corner；10 gate×双向 | `pano-w31-spatial-assembly-e2e.json` |
| 旧 gate 回归 | validate-world v2 **PASS** (3 routes/80 cells)；panorama gate PASS 33/33；pwa chapters OK；typecheck PASS；worldStreamer unit 48/48 | 见 §8 |

## 2. 审计（before）

旧世界碰撞分散在 5 条独立加载链，且各有自己的 s 语义/生命周期：

| 来源 | 文档 | proxies | bytes | 旧加载处 |
|---|---|---|---|---|
| route collision（full 65 有 + street 3 + stairs 11，full-000 为 null） | 80（79 有 proxy） | 896 | 1.90 MB | WorldStreamer 逐 cell |
| W9 terrain corridor doc-00..14 | 15 | 29 | 1.91 MB | app.initTerrainCollision（full 全局） |
| 26 站 landmark collision（ground/shell/tree/boundary-wall） | 26 | 2,180 | 38.22 MB | site stream 逐站 |
| W4 city-street colliders | 4 | 448 | 0.23 MB | cityStreet runtime |
| W18 street-C mainline colliders | 4 | 151 | 0.08 MB | streetCMainline runtime |

- `landmark-boundary-wall` **1,378 proxies** 在 W25 physicalRoam 下已被 skip；union 不再发出。
- `collision-candidate/` 是历史候选，不读。
- 旧语义问题：`full-000`（s 0–219）无 route collision（courtyard cut，靠 daimiao 地板）；各系统互不知情，物理上会叠加；portal 只在 street-a/b/c 的 3 份文档里有 4 条记录。
- 世界空间轴有 3 套：full-profile arc s（full + stairs 的 `corridor/profile.json` 旧对齐不同）与 street.normalized 的 street-domain s（portal s=1827 等属 street 域，**不能**与 full s 直接比）。union 分区按各 zone 自己的 guide 轴。

## 3. world v4 设计：spatial graph 为根

### 3.1 `world-src/spatial/spatial-graph.json`（root，schema `world.v4.spatial-1`）

- `roots`：union manifest contentHash、full-profile、3 route 摘要；`sources[]`：带 sha16/bytes/role/license/confidence 的源清单。
- `axis`：fullProfile（22,246 rows / 15 stairSections）、3 条 guides、**26 stations 节点**（stationAnchor/anchor/bounds/chunkId）、**25 edges**（站间 s 区间、length、rows、surfaceKind、bidirectional）。
- `chunks`：**80 个**（id/zone/s/bounds/center/unionDoc/unionSha16/proxies/triangles/semanticCounts/familyCounts/stationIds/portalIds）。
- `surfaces`：6 类（route-ground / terrain-corridor / landmark-ground / landmark-shell / stairs / street），各带 chunk 列表与 sourceRef。
- `placements`：26 landmark（anchor/lod0/collision/unionChunkIds）+ 分类计数（tree 536、rail 360、street-furniture…）+ kindCensus + byChunk。
- `portals`：14 = **4 street portals**（street-domain s + sRange + clearWidth/Height，来自 street collision portals）+ **10 gate-corridor masks**（W27 `pano-w27-portal-cross-e2e` 20/20 双向走过的站 s±8 m 走廊；derived，标注 measured）。
- `views`：52（26 arrival + 26 hero，来自 attraction contract）+ `arrivalLandings`（25 站 W24 落点）。
- `ambient`：timeWeather anchor、station→audioZoneId（既有系统引用，W31 不新造资产）、海拔范围。
- `gameplay`：26 站既有 attraction.gameplay 节点 id 映射。

### 3.2 chunk = cell（80）；一 chunk 一份 combined collider

`scripts/build-walkable-union.mjs` → `public/data/spatial/union/<id>.collider-proxy.json`（collider-proxy-v1，cellId/routeId/s/overlapM 与 cell 绑定），`public/data/spatial/walkable-union.json` 清单（doc sha16/bytes、bounds、semantic/family 计数、portalMasks、mask cuts、inputs/sources）。

**归属规则（full 66）**

- route 自家 ramp 直接归自己的 cell；`full-001` 的 daimiao exit-connector ramp（278.6–284）按 centroid 归 full-001（与 route ramp 284–427.9 按 +1.2 overlap 相接）。
- terrain trimesh：**按三角形 centroid 的 nearest full-profile s** 逐个三角分给 chunk（不复制，不丢：57,350/57,350）。
- landmark：trimesh 同样按三角形 centroid；box/cylinder/convex 用 **bbox 的 s-span** 决定归属（大件如 daimiao courtyard box/边界墙跨满多个 chunk → 每个覆盖到的 chunk 都带一份，避免 streaming 只持邻块时开洞）；extra ramp 按 rows.s 切片并保留两侧 ±1.2 m overlap。
- city-street / street-C mainline：box 按 bbox s-span；ground ramp 按 rows.s 切片（±1.2 m）。
- W32 patch：`world-src/spatial/patches/*.json` 中 schemaVersion=collider-proxy-v1 的 add-only patch：按 routeId=`landmark:riguanfeng` 的 station→full-065，id 前缀 `u:patch-w32-gongbei-climb:`。
- **exclude**：`landmark-boundary-wall`（1,378，W25 retired）；stairs-XX 的 guardrail **不**回灌 full（属旧 stairs 对齐，XZ 与 full 路线不同）；collision-candidate 不读。

**street 3 / stairs 11（legacy alternate zone 的 union）**

- street：只含 street 自家 route collision（street-a/b/c）+ 按 street-axis 归入的 street-C mainline colliders。**不加** full 对齐的 terrain/landmark——实测会把 old street guide 抬高 0.65–1.12 m（landmark terrace），autopilot 在 1692.6/1870.6 stall；旧 street zone 本来也没载入 landmark（siteRuntime 仅 full）。去掉后 street 3/3 可走。
- stairs：自家 route collision（stairs-XX，ramp+guardrail）+ 按 stairs-axis（`corridor/profile.json`）归入的 terrain/landmark。11/11 可走。
- 两 zone 的 axis 各自建 `ProfileIndex`；不用 full s 去套 street/stairs（会错位）。

**portal mask**

- `portalMasks` 14 条写进 union manifest：4 street portals（oriented clear volume，center/yaw/clearWidth/clearHeight/sRange）+ 10 gate corridor（s±8，lateralHalf 1.2，clearHeight 2.4）。
- union builder 有 **portal mask cut**：passable 门洞体积内的 blocking solid 三角会被剔除（`portalMaskCuts` 记录）。最终源集下 0 条需剔除（street 去掉 full 对齐 landmark 后 hongmen-arch 已无阻挡；早先版本曾 cut 58 tris）；validator 验证 4+10 个 mask 内 blocked=0。

### 3.3 为什么是「一份 combined」

- 80 chunk 的 full-zone 集合覆盖：terrain 57,350 + landmark trimesh 342,638 = 源文档逐三角相等；没丢三角、没把一个源三角分到两个 full chunk（`structure.partition*`）。
- 之前各加载链的 collision 文档在 union 模式下被 seam 抑制，不存在 legacy+union 双份 body。

## 4. 运行时 seam（**0 行 app.ts 改动**）

新增 `src/world/walkableUnion.ts`（纯状态/无 Babylon 依赖）：`activateWalkableUnion` / `isWalkableUnionActive` / `isWalkableUnionDoc`（generator 含 `build-walkable-union`）/ `noteLegacyCollisionSuppressed` / `noteUnionDocInstantiated` / `walkableUnionDebug`（挂到 `globalThis.__walkableUnionDebug()`）。

1. `worldDatabase.loadWorldDatabase`：接受 schemaVersion `world.v2|world.v4`；此前 `?union=1` 时把 world.v2.json → world.v4.json（opt-in 过渡）；manifest 带 `walkableUnion.active` 时调用 `activateWalkableUnion`。
2. `physicsWorld.instantiateCollisionDocument`：union active 且 doc 非 union doc → 返回**零 body 的 empty stand-in** 并记 suppressed（不再建 Havok body）。这样 app.ts 里仍存在的旧 terrain/landmark/cityStreet/streetCMainline 加载点不会再叠加碰撞；union doc 本身正常实例化并记入 debug。
3. `worldStreamer.requiredLayersForCell`：courtyard（s[1] ≤ courtyardSMax）的 collision 过滤仅在 `route.collisionUnion` 不存在时生效；union route 要求 collision → **full-000 的 union doc（daimiao ground/shell + terrain）会被真正加载**（旧逻辑把它当 courtyard 跳过 collision，会丢掉整个岱庙碰撞）。
4. `scripts/build-world-v4.mjs --project`：把每个 cell.layers.collision 换成 union 单条 record（含 `layer.union` 标记）+ proxies/semanticCounts/portals/overlapM；重算 cell.contentHash 与 world contentHash；world.v4 加 `walkableUnion`（active, contentHash, chunkIds, graph…）与 `spatial`，并镜像到 world.v2/world.v3；world.v3 同步 attractions/pane。
5. `window.__walkableUnionDebug()`：active/contentHash/chunkCount/unionDocs(ids)/unionProxies/unionTriangles/suppressedDocs/suppressedProxies/legacyDocsInstanced。

**默认化**：`build-world-v4.mjs --project` 已执行 → world.v2/v3 即 union 投影，无 query 参数即 union-only（e2e `mode=default-world-v4-union`）。`?union=1` 现在等价无害（world.v4 与 world.v2 同 routes）。

## 5. spatialAssembly validator（`scripts/validate-spatial-assembly.mjs` → `evidence/pano-w31/spatial-assembly.json`）

**21 checks，全 PASS**（static，Node，无浏览器）：

| 组 | checks |
|---|---|
| structure (8) | chunks80 / zones 66·3·11 / docsBound（80/80 sha+bytes+binding）/ unionTotals / partitionTerrain 57,350 / partitionLandmark 342,638 / terrainEveryChunk 66/66 / landmarks26 26/26 |
| anchor (3) | inBounds 26/26；grounded 26/26（max 0.223 m）；capsuleClear 26/26 |
| ground (4) | centerline 21,988 rows void 0 max 0.200；courtyardCut 258 rows void 0（slab 153.97）；lateralBand 197,892 samples void 0 max 0.207 step 0.03；courtyardLateral 2,322 void 0 |
| terrain (1) | belowRoad：2.5 m 带内 5,977 tris，over 0，maxOver −1.0 m |
| seam (1) | 65/65 边界 maxDiff 0.000，0 void |
| portal (2) | streetMasks 4/1,743 samples blocked 0；gateMasks 10/4,250 samples blocked 0 |
| overlap (2) | walkBandClear：centerBlocked 0 / minClearSpan **2.75 m** @s 9887.019 / obstacleSamples 8 rows 7（tree trunks ×3、W32 rock 肩部 ×5，均不改中心线）；placementBoundsDisclosure：9 对相邻站 bounds 重叠（披露项，非失败） |

语义补充：`ground.centerline` 的 s<284 为 **daimiao courtyard cut**（不是旧 route ramp），只查 0 void + 在 daimiao slab（153.97）上；s≥284 才做 |ground−route|≤0.35 的比对（实测 0.207）。`terrain.belowRoad` 只统计 centroid 距中心线 ≤2.5 m 的 terrain 三角。

## 6. e2e（`tests/pano-w31-spatial-assembly-e2e.mjs` → `evidence/pano-w31/pano-w31-spatial-assembly-e2e.json`）

**PASS 87/87**，`mode=default-world-v4-union`，worldContentHash b377130bda375cf6，union 790d038a56d15c2f，consoleErrors 0 / pageErrors 0。

- boot：`union.seamActive`（active+contentHash+chunkCount 80）、`union.seamSuppressedLegacy`（suppressedDocs>0）、`union.legacyTerrainNotInstanced`（terrainCollision().proxies=0 / triangles=0）。
- **66 full chunks**：每 chunk teleportAtS(mid)（full-000 用 s=0）→ ensureCoverage → simulate(0.6 s) → grounded、advance≥0.3 m、0 fall、not stuck；`full66.unionDocsCovered` 66/66；0 console/api error。
- **random lateral**：24 个 seeded 样本，lateral ±0.2–1.6 m、随机 s → 0 fall / not stuck / grounded。
- **bidirectional roundtrip**：66/66 chunks：6 m forward（stopAt）再 6 m backward（direction −1）均 reachedStopAt，0 fall，not stuck。
- **corner stress**：W25 26 个 corner 中剔除 courtyard-cut 内 3 个（s<284 旧 guide 已非可走路径）→ 23 corners × lateral {0,+1.5,−1.5} = 69：全部 through，0 fall，not stuck。
- **portal gates**：10 个 W27 gate 站 s−8 → s+8 → s−8 双向：20/20 reached，0 fall，not stuck。
- **street 3 + stairs 11**：另开 `?zone=street/stairs` 页，union active，11/11、3/3 chunks walked + union docs covered；与 full 66 合计 **coverage.80cells = 80/80**。

## 7. W32 / W33 集成

### W32 gongbei climb（pano-travel-guard）
- patch `world-src/spatial/patches/w32-gongbei-climb.json` sha16 **e6f879db7ce46c7c**（364,134 B）：`w32:gongbei:rock:trimesh` 9452v/**4381 tris**（anchor carve 47 tris 后）、`w32:gongbei:climb-ramp:trimesh` 28v/26 tris（1.6 m 宽 37.7° 踏面 + 贴石面）。
- union 归 full-065（riguanfeng）：28 proxies / 16,785 tris / 805,317 B（含 2 条 w32 proxy）。
- 审计发现 W32 rock 会把 riguanfeng stationAnchor 胶囊半径 0.32 m 吃掉（anchor 竖轴到 rock 最近 0.17 m @h0.6，33 tris <0.8 m）；W32 owner carve 47 tris 后最距 0.81 m；`anchor.capsuleClear` 通过。W32 默认（无注入）e2e 9/9 PASS（`evidence/pano-w32/gongbei-climb-e2e.json`）。

### W33 slope daizong-guandi（pano-stair-research，W31 窗口由 W33 owner 执行）
- full-profile `e73bd7d4` → **2ad6f730**（987 rows，s 694.126–1677.313；y 端点 164.76→229.44，+64.686 m；100m 窗 5.70–7.45%；0 step/riser）。
- 重烘：full collision ramps（65 proxies）、nav、W33 visual（full-003..008 artSet `w33-slope-daizong-guandi`，6 GLB 63,864 tris）、terrain-high + terrain-collision、daizongfang/guandimiao ground+shell、attractionsHash da98cbed；W33 e2e 22/22 PASS。
- W31 在 W33 后重烘 union → graph → world.v4 → validator **21/21 PASS**（数值见 §5）。

## 8. derived 重绑（W33 → union 投影后）

- nav：`navSourceProjection`（world 去 nav layer 的 projection）δ 变化 → 重算并写 3 份 nav manifest 的 `sources.world`，更新 route.navigation.manifest.sha → 迭代到 **fixed point**（world contentHash 最终 b377130b；projection 194e306f…/sha eeff40fa…，bytes 485,918）。
- `w23-sync-panorama`：attractions.inputs（world / stationSource / navigationManifest / inventory）+ world.v3.panorama + inventory.stationSourceSha 全同步。
- `route-stations.snapshot.worldV2`、`terrain-collision.sources.worldContentHash`、`pwa-chapters.json`（worldHash b377130b）已同步；panorama gate 33/33 PASS；validate-world v2 PASS（3 routes/80 cells）。
- `validate-world.mjs` 的 G2 弧长检查对 union 做了最小适配：只对 route 自家 ramp kind（route-ground / street-ground / stair-ramp）做 boundary-overlap domain 断言；union 中合法存在的 landmark exit-connector / city-street ground / terrain trimesh 不再被当 route ramp（否则 full-001 的 278.6–284 exit-connector 会让 284–427.9 的 domain 断言误报）。

## 9. 已知限制 / 退役的旧断言（诚实披露）

1. **旧 gates 需 W41 重绑**：union 模式下 `window.__openworld.terrainCollision()` 报告 ready=true、docs=15，但 proxies=0 / triangles=0（terrain 15 docs 被 seam 抑制，几何在 union 里）；W24 e2e 的 `terrain.corridorCollisionLoaded`（期望 29/57350）与 landmark collision `loaded` 语义（现在 site stream 拿到的 empty stand-in，bodies=0，views 的 loaded 仍会显示）会不再成立——**已由新的 canonical 证据（spatialAssembly + W31 e2e）替代**，旧断言待 W41 按新语义重绑。
2. **street zone union 不含 full 对齐的 terrain/landmark**（原因见 §3.2）；street zone 的地面=street 自家 route ramp + street-C mainline；这是让 legacy street 3 块可走的取舍。stairs zone 仍含 terrain/landmark（按 stairs 轴归属）。
3. **W25 旧 corner 3 个 retire**（s 27 / 138.7 / 224.9，位于 courtyard cut s<284）：P2 B 岱庙去主路化后旧 guide 线不再代表可走路径；daimiao 的可行走性由 anchor grounded（s=0）+ courtyardCut/courtyardLateral 0 void + e2e full-000 覆盖检验。
4. **obstacles**：7 行（s 3720.562/3720.691/7018.01/9365.749/9884.931/9885.93/9886.918）在 lat 边缘有障碍（3 树 + W32 rock 肩部），但 centreline 全清、连续净宽最小 2.75 m（≥ 胶囊直径 0.64 + 余量）。
5. `world-src/route-stations.json` 的 `update-route-stations.mjs`（重建 sourceS 的 stepIdx 校验）因 W33 的 y 重坡退役（`stepIdx mismatch`）；snapshot 的 worldV2 字段由 W31 rebind 直接更新。
6. lineage：W33 的 y patch 由 W33 owner 在 W31 窗口执行（`full-profile` / collision / terrain / visual / ground+shell / nav）；W31 只负责随后 union→graph→v4→validator 与派生 hash 绑定。

## 10. 复现（当前冻结态）

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
node scripts/build-walkable-union.mjs      # union docs + walkable-union.json (contentHash 790d038a…)
node scripts/build-spatial-graph.mjs       # world-src/spatial/spatial-graph.json (da108afb…)
node scripts/build-world-v4.mjs --project  # world.v4 + world.v2/v3 mirrors (contentHash b377130b…)
node scripts/validate-spatial-assembly.mjs # 21/21 PASS → evidence/pano-w31/spatial-assembly.json
node scripts/audit-w31-source-coverage.mjs # evidence/pano-w31/source-audit.json
$env:OPENWORLD_URL='http://127.0.0.1:4180'; node tests/pano-w31-spatial-assembly-e2e.mjs   # 87/87 PASS
npx tsc --noEmit; node --experimental-strip-types --test tests/unit/worldStreamer.test.mjs  # tsc OK; 48/48
node scripts/validate-world.mjs             # PASS 3 routes / 80 cells
node scripts/validate-panorama-gate.mjs     # 33/33 PASS
```

> 注：`build-world-v4 --project` 会把 current world.v2/v3 备份到 `.tmp/pano-w31/backup-before-v4/`（W33 baseline 已另存 `.tmp/pano-w33/pre-apply/`）。重跑 `build-walkable-union` 会改 union contentHash 与 doc sha，**必须**重跑 build-spatial-graph → build-world-v4 → validator → e2e；不要只跑前半段（会出现 bytes mismatch，正如开发中一次遇到）。

## 11. 文件

- 新：`world-src/spatial/spatial-graph.json`、`world-src/spatial/README.md`；`public/data/spatial/walkable-union.json`、`public/data/spatial/union/*.collider-proxy.json`（80）；`public/data/world.v4.json`；
- 新：`scripts/lib/spatial-geom.mjs`、`scripts/build-walkable-union.mjs`、`scripts/build-spatial-graph.mjs`、`scripts/build-world-v4.mjs`、`scripts/validate-spatial-assembly.mjs`、`scripts/audit-w31-source-coverage.mjs`；
- 新：`src/world/walkableUnion.ts`；改：`src/world/physicsWorld.ts`、`src/world/worldDatabase.ts`、`src/world/worldStreamer.ts`（courtyard union gate）、`scripts/validate-world.mjs`（union ramp domain）；
- 新：`tests/pano-w31-spatial-assembly-e2e.mjs`；
- 改（投影/重绑）：`public/data/world.v2.json`、`world.v3.json`、`public/data/generated/nav/{manifest,street/manifest,stairs/manifest}.json`、`world-src/route-stations.json`、`world-src/panorama/attractions.json`、`world-src/panorama/landmark-inventory.json`、`public/data/landscape/terrain-collision.json`、`public/pwa-chapters.json`；
- 证据：`evidence/pano-w31/{spatial-assembly.json, pano-w31-spatial-assembly-e2e.json, union-build.json, spatial-graph-build.json, world-v4-build.json, source-audit.json, README.md, summary.json}`。
## 12. 后记 — W39 layer-completion 重烘后（13:31，**当前最终**）

W39（task-156，layer-completion）补齐 80 cell 的 gameplay/audio/hlod 六层并重烘 world：

| 对象 | W39 后（当前） |
|---|---|
| world contentHash | **4b4daf39ae2ba9f6** |
| world.v2 | `995c82b8eda867b3` · 692,551 B |
| world.v3 | `85e15d7e0359701a` · 1,166,319 B |
| world.v4 | `1f4359bf1c0c696a` · 1,166,319 B |
| W31 union / spatial-graph / profile | `790d038a56d15c2f` / `da108afb87026914` / `2ad6f730da7c47ac`（**未变**） |

- W39 只追加 `cell.layers.gameplay/audio/hlod` + stats + 5 条 world.sources；collision/navigation/visual 原样（union 完好）。
- W31 复验（4b4daf39）：`validate-spatial-assembly.mjs` → **PASS 21/21**（`worldV3Sha16` 85e15d7e）；`pano-w31-spatial-assembly-e2e.mjs` → **PASS 87/87**（default union，`worldContentHash=4b4daf39ae2ba9f6`，0 console/page errors，recoveries 0）。
- e2e 加了「dev-server HMR 瞬时 reload → 等 ready + startForTest 重试一次」的 robust wrapper（此前一次运行在 roundtrip 阶段遇到 `Execution context was destroyed`；复跑 0 recoveries 通过）。`full66.unionDocsCovered` 改为汇总逐 chunk `unionDocs`，不再依赖最终 debug 快照。
- W39 derived rebind：nav projection c0339fce… / nav manifests 7c4fc54b, 053d896a, c196c0bd / route-stations 184f6cc7 / attractions 10d4a2e0 / inventory aa04d50a / pwa-chapters 4b4daf39（由 W39 owner 完成；validate-world v2/v3/v4 0 errors/0 warnings；W39 e2e 34/34）。
- 结论：**W39 的 4b4daf39 为当前最终 hash**（layer-completion 已确认不再改 world；W31 数据无变化）。
