# W39 · layer-completion — 80 cell six-layer completion (gameplay / audio / HLOD)

> **W49 P1c FINAL（18:45 +08 · world `4997064cd74b8e0d`）**：W49 site-first 重构最终版（P0+P1b+P1c；shengxianfang shell carve + b6 camera 修复；W47 carve 已为 P0/P1 回退）→ contentHash **4997064cd74b8e0d** · v2 `e3bb50e0d4cd0036` · v3 `bba552e5321ef8f7` · v4 `01b2e7c389b3f044` · attr `c98e5c6a0d08f964` · attrHash `ad9e1925a84a9366` · union `0a86a610cf984450` · manifest `ee401c17de3bd44d` · shoulder `98875979d807b60b` · routeStations `aa92bee9366293cc` · inventory `1d293ac0088cc790` · app sha `b1f8af930114bc6b…`。hlod 层：**50,920 tris / 9,939,272 B**（landmark 43,636；ribbon 7,284；106 records）→ W39 unit hlod 断言 = 50920。在 4997064c 重跑：validate-world v2/v3/v4 0err/0warn；W39 audit 31/31；unit 12/12；W39 e2e 34/34；W42 e2e 32/32（80/80 sweep；prompt gating；hlod fallback）；landmark probe 6/6。`evidence/pano-w39/rebind-final-4997064c.json`。

> **W47 FINAL（20:13 +08 · world `797d387c5b8c8114`）**：LOD0 carve（step1）+ lod1/hlod carve（19 landmarks, 38 files）+ terrain cap（s3656 岩板）→ contentHash **797d387c5b8c8114** · v2 `c8f479e9d193eb41` (818,559 B) · v3 `f5a7a735ba0b19ce` (1,552,756 B) · v4 `52f5e3b2b56c836e` (1,292,844 B) · union `58aed72b75d9fc0d` · graph `25ab59c4d474125e` · attractions `14b43e27bb07f958` · attractionsHash `4c1fafefb2bf40aa` · route-stations `da8ed2918a92bf00` · inventory `2bef84297ea3df29`。**hlod 层被 carve 重绑**：landmark-hlod 43,667→**41,684** tris（总 50,951→**48,968**，ribbon 7,284 不变）；bytes 6,696,372→**7,081,088**；records 106 / cells 80 不变。已按 797d 重跑：validate-world v2/v3/v4 0err/0warn；W39 audit **31/31**（landmark tris 从 records 动态算）；unit **12/12**；W39 e2e **34/34**；W42 e2e **32/32**；landmark probe 6/6（loadedTriangles 36,917）；app.ts sha 现 `89e68938…`。重绑记录 `evidence/pano-w39/rebind-final-797d387c.json`。

> **W47 步骤1 · visual carve（19:57 +08 · contentHash 仍 `4c379caa9a1961fb`）**：20 landmark LOD0 carve（13,745 tris）后 attractions.json `6f108af7c72d66f8` · attractionsHash `3fa3cd7a9b0cb2f1` · v3 `50351566c02bc9f9` · v4 `7d5a3eb95cc974d0`；v2 `6f4e59fe` / union `58aed72b` / graph `25ab59c4` 不变。已重跑 validate-world v2/v3/v4 0err/0warn、W39 audit 31/31、unit 12/12；e2e 的 contentHash/v2 未变（W39 34/34、W42 32/32 仍有效）。`rebind-final-4c379caa.json` 已刷新。

> **FINAL #3（18:39 +08 · world `4c379caa9a1961fb`）**：W44 switchback guard 把 full-061 整 chunk 回退 3 列 ramp（±2.3）+ 无 shoulder → 58 shoulder chunks。快照：v2 `6f4e59fe55e79612` (818,559 B) · v3 `bc01687e642b78be` (1,552,755 B；post-FINAL#3 stationSource sync 后，原 8afb39dc) · v4 `3bc18dec62abe2dd` (1,292,843 B) · union `58aed72b75d9fc0d`（manifest `c6870a339dfcc52d`） · graph `25ab59c4d474125e` · attrHash `c7eecebed5e8dcd4`（attractions.json `41e6cac48ca26e56` · inventory `22665e731f415c24` · route-stations `085f24d49d2b4130`，post-sync） · profile `2ad6f730da7c47ac`。**已在 4c37 重跑**：validate-world v2/v3/v4 0err/0warn；W39 audit 31/31；W39/W42 unit 12/12；W39 e2e 34/34；W42 e2e 32/32；landmark probe 6/6；app sha 仍 `cb72b09b…`。重绑记录 `evidence/pano-w39/rebind-final-4c379caa.json`。此前 f6e2015 为历史。

> **W43/W44/W26 最终 rebind（18:03 FINAL world `f6e2015b946a7019`）**：W43 portal 对齐 / W44 road-shoulder / W26 boundary-wall 退役 / W37 内景回归修复之后，world 经 b96bf9ba → d38126de → 7f3e4970 → **f6e2015b** 多次重绑。最终快照：v2 `b497cd842ed6efd1` (819,094 B) · v3 `272fc286346888f9` (1,553,459 B) · v4 `01bb61fdc1c42264` (1,293,378 B) · union `a574dcb593ac1459` (manifest `bf21c8c1ed493af5`) · spatial-graph `5e4bf06b0d75a01c` · attractionsHash `c7eecebed5e8dcd4` · shoulder 59 chunks。**六层数据未变**：nodes 1116 / contentRefs 793 / questStages 82 / hlod 50951 tris / 6696372 B / 106 records / delegatedVisual 1。已在 f6e2015 重跑：validate-world v2/v3/v4 0err/0warn；W39 audit **31/31**；W39 unit 7/7 + W42 unit 5/5（12/12）；W39 e2e **34/34**；W42 e2e **32/32**；landmark HLOD probe 6/6；app sha 未变 `cb72b09b…`。重绑记录：`evidence/pano-w39/rebind-final-f6e2015.json`；摘要 `summary.json` 已更新。下文中的 b96bf9ba / d38126de 等 hash 为历史时点。
> **W42 后续（14:44 +08）**：W39 follow-up 已把 `requiredLayers` 升为 B3 gate triad `['gameplay','collision','navigation']`、加真实 runtime consumer（gameplay prompt gating / audio layerPlan / hlod fallback）、并修 `s=9887.019` 边界丢点（nodes 1072→**1116**）。**最终 world contentHash = b96bf9bae2acf55e**（v2 bcbad992 / v3 7a2a9c2a / v4 2d4a1df0）· app sha256 cb72b09b…。详见 **PANORAMA-W42-LAYER-CONSUMER.md** 与 `evidence/pano-w42/`。
> 本文下面的 4b4daf39 数值是 W39 当时 freeze 的历史快照；除 hash / node count 外，六层结构与验收结论仍适用，最新验证报告见 `evidence/pano-w39/world-v*-validation.json`（已按新 hash 重跑）。

> task-156 · owner **layer-completion** · 2026-12-21 · 原 W39 world contentHash **4b4daf39ae2ba9f6**（W42 后 **b96bf9bae2acf55e**）
> Evidence: `evidence/pano-w39/` · 相关：`PANORAMA-W31-WORLD-V4.md`、`PANORAMA-W36-CONTENT.md`、`PANORAMA-AUDIO.md`、`PANORAMA-LOD-HLOD.md`

## 0. 一句话

W39 之前：80 cells 的 `gameplay` / `audio` / `hlod` **全部是 null**（240 个空槽），`validate-world` 不认 world.v4，HLOD 只是 26 站 attraction 的字段（cell 层没有 HLOD，streamer 无 hlod loader）。
现在：**80/80 cell 的 gameplay、audio、hlod 全部非 null**，全部是带 `url / bytes / sha256 / schemaVersion` 的真实文件；`validate-world` 支持 world.v4 并做全层契约校验（v2/v3/v4 均 **0 errors / 0 warnings**）；80 个 cell-HLOD GLB 由 WorldStreamer 的 hlod loader 真正加载（e2e 80/80），并保留 26 站 landmark HLOD 三档运行时证据。

## 1. 最终快照（FREEZE）

| 对象 | 值 |
|---|---|
| world contentHash | **4b4daf39ae2ba9f6** |
| world.v2.json | `995c82b8eda867b3` · 692,551 B |
| world.v3.json | `85e15d7e0359701a` · 1,166,319 B |
| world.v4.json | `1f4359bf1c0c696a` · 1,166,319 B（与 v3 仅 schemaVersion 不同） |
| nav projection | contentHash `c0339fce767856a1` · sha256 `5e4013668299…` · 784,424 B |
| nav manifests | street `7c4fc54b5019c2dc` / stairs `053d896a2a636cbf` / full `c196c0bd33d3b843` |
| route-stations.json | 91,272 B · `184f6cc77d4e1904…`（snapshot.worldV2 已重绑） |
| attractions.json | `10d4a2e0b4d6ab09…`（inputs world/nav/gameplay/stationSource/inventory 已重绑） |
| landmark-inventory.json | `aa04d50a89e9588f…`（canonical.stationSourceSha256 已重绑） |
| pwa-chapters.json | `worldContentHash 4b4daf39ae2ba9f6`；`node scripts/pwa-chapters.mjs --check` OK（street 21f / stairs 90f / full 467f） |
| W31 union | contentHash **790d038a56d15c2f**（未变，80 chunks） |
| full-profile / spatial graph / collision | 未改（`2ad6f730…` / `da108afb…`） |
| W36 inputs | `w36-density-ledger.json` `deae0dad96aa6fef…`（270,957 B · 769 pts · pass · 0/393 below3） |

回滚：`.tmp/w39-layers/backup-pre-apply-2026-12-21T05-31-02-711Z/`（apply 前的 world v2/v3/v4、route-stations、attractions、inventory、nav ×3、pwa-chapters、terrain-collision）。
应用/重绑报告：`evidence/pano-w39/apply-report.json`。

> 说明：W36 的 `evidence/pano-w36/summary.json` 里 `world.contentHash` 是 W39 前快照 `b377130bda375cf6`；W39 以 `evidence/pano-w39/` 为准（W36 也如此注明）。W36 内容文件冻结于 13:29:57，W39 最后一次 rebuild 读入的是其最终 sha（`deae0dad…`）。

## 2. 交付内容

### 2.1 Gameplay layer — `cell-gameplay-v1`（80 个 cell JSON）

- 文件：`public/data/gameplay/cells/<cellId>.gameplay.json`（80）；world 里每 cell `layers.gameplay`：`format/schemaVersion cell-gameplay-v1` + `records:[{schemaVersion:'cell-gameplay-v1',url,bytes,sha256,sha256Full}]` + `nodes/byCategory/questStages/contentRefNodes` 摘要。
- **1072 个节点**：byCategory see 698 / hear 118 / do 178 / keep 78；每 cell 1–100 个（min 1，无空 cell）。节点 = W36 density-ledger 769 点（含 W36 新内容 297 条 route-life nodes） + content regions（26 d-mainline + 2 w36 + 1 cslice）+ stamps 26 + 空间结构派生 view / landmark / portal / bridge。
- 节点带 `id, category (see|hear|do|keep), kind, label, s, source, evidence, designLevel`，bounded to cell.s；`contentRef`（**749 个**可解析到源文件的 collection/id，例如 `int:int.d.jingshiyu.seal` → `d-mainline.content.json#interactions/int.d.jingshiyu.seal`；view → `spatial-graph.json#views.list/<id>`；poem → `taishan-guide.json#poems/<id>`；landmark → `attractions.json#attractions/<id>`；portal → `spatial-graph.json#portals/<id>`）。
- 每个 node 的 `source` 必须在 doc 的 `contentSources[]` 里并做 sha256/bytes 比对；`contentSources` 里 `route-stations.json` 与 `attractions.json` 是 **volatile**（existence-checked；权威 hash 由 world.panorama/snapshot 绑定）避免与 rebind 形成 hash 环；其余（W36 ledger/content、d-mainline、c-street、w36-inscription、trees、roadside、taishan-guide、spatial-graph 等）逐 cell 哈希。
- `questStages`（72 条）：从 content objectives（interact/reach 目标）反查 stage→cell，校验 questId/stageId/objectiveId 真实存在（含 W36 8 条支线 quests）。
- 跨区复用：full-axis 节点按 O(nearest guide x/z) 投影到 street（104 个，max d 19.8 m）与 stairs（37 个，max d 12.5 m）；street 另用 c-street-slice 的 street-axis 内容；stairs 额外条目来自 full 轴投影。
- W36 W39 接法：W36 `w36-density-ledger.json` points（769）是节点主索引；`w36-route-life.content.json` 的 297 interactions 经 ledger 的 `int:int.w36.…` id 去重并入；W36 的 `portal-clearance.json`（20 行）/ `route-bridges.json`（2）经 ledger 并入 portal/bridge 节点。

### 2.2 Audio layer — `cell-audio-v1`（80 个 cell JSON）

- 文件：`public/data/audio/cells/<cellId>.audio.json`（80）；world 里 `layers.audio` 记录带 `format/schemaVersion cell-audio-v1` + `musicSection/musicTitle/guideStations/guidePois/poems/activeAmbience` 摘要。
- **music**：直接复用 `src/audio/musicScore.ts` 的 `musicSectionFor(routeId, midS)`（full 按弧长，street→hongmen，stairs→yunti）；doc 记录 section 边界、bpm/key/loopSec/palette、track 的 mp3 url/bytes/sha256（来自 `public/audio/music/manifest.json`）、`crossesBoundary/boundariesInCell`。六个 movement 全用到（daimiao/hongmen/shandao/yunti/tiandao/riguan）。
- **ambience**：直接调用 `src/audio/soundscape.ts` 的 `computeSoundscape({routeId, s:midS, hour:10, wind:0.35, weather:'clear', season:'spring'})` 得到 8 层 mix；doc 存 context、mix、active、8 层真实 mp3（url/bytes/sha256/loopSec/gain）。
- **guide**：26 站解说 + 28 POI + 33 诗咏按 station→cell 归属（full 用 station.s；street/stairs 用 nearest guide geometry）：跨 80 cell 共 32 station 记录 / 34 POI / 43 poem 记录（跨 zone 重复计入）；全部 mp3 带真实 url/bytes/sha256（来自 `public/audio/guide/manifest.json`）。
- 每个 audio doc 的 mp3 引用都被 validator 校验存在/bytes/sha 前缀；全 80 doc 合计 786 条 asset refs → **68 个不同音频文件**（6 music + 8 ambience + 26 station guide + 28 POI = 68，正好全覆盖）。
- 说明：ambience mix 是「代表场景（白天/晴/春/风 0.35）」的确定性 plan；运行时实时混音仍由现有 timeWeather + soundscape 驱动（W39 不改音频调度）。

### 2.3 HLOD layer — `cell-hlod-v1` / `hlod-glb-set-v1`（80 个真实 GLB）

- 文件：`public/data/hlod/cells/<cellId>.hlod.glb`（80，共 6,696,376 B / 50,951 tris）。`scripts/build-w39-hlod.mjs` 生成。
- 每 cell 一条 `cell-massing` record：由该 cell 自己的 guide（full-profile / corridor-profile / street-lane）采样生成的 vertex-colour ribbon（顶面 + 两侧 skirt，flat shaded，无纹理，doubleSided）：**7,284 tris**，采样 ~4–10 m 一段，halfWidth 5.4 m（stairs 4.6 / street 5.0），skirt 1.4–1.8 m；每条带 `sha256/sha256Full/bytes/triangles/vertices/samplingM/halfWidthM`。
- 23 个承载站点的 full cell 追加 **26 条真实 landmark HLOD** record（引用既有 `public/data/landmarks/<id>/hlod.glb`：43,667 tris；`role:'landmark-hlod'`；sha/bytes/triangles 与 attraction lods.hlod 一致，不复制文件）。
- 合计 106 records：80 条 cell-massing + 26 条 landmark-hlod。每层 `bytes == Σrecords.bytes`、`triangles == Σrecords.triangles`。
- **不是替代近景**：这是 far-distance massing proxy（ribbon + 既有点位 HLOD），没有做基于 cell visual 的减面，也不用于替换 lod0/lod1。`budget.hlodTrianglesMax=12000`。
- 运行时：`src/world/streamerLoaders.ts` 新增 `createHlodLayerLoader(scene)`（WorldStreamer `hlod` loader）。它 `LoadAssetContainerAsync` 加载每条 GLB、核对 loaded triangles == manifest triangles、默认 `setEnabled(false)` 隐藏；`globalThis.__w39LayerRuntime.setHlodVisible(true)` 可显示已加载的 massing（默认不抢视觉）。hlod 不在 `requiredLayers` 里，**永不参与门禁**（B3 设计）。

### 2.4 world 合并 + 全层校验（validate-world 改造）

- `scripts/apply-w39-layers.mjs`：把 3 层写入 80 cell 的 `cell.layers`（顺序 visual/collision/gameplay/navigation/audio/hlod），重算 cell.contentHash / world contentHash；加 `stats.{gameplayNodes,gameplayBytes,audioGuideStations,audioBytes,hlodTriangles,hlodBytes}`；给 world.sources 追加 5 条 provenance（w39-layer-pack / w39-hlod-by-cell / w36-density-ledger / audio-guide-data / audio-asset-manifest）。
- 后续绑定全量重绑（同脚本）：nav manifests `sources.world`（nav-source projection）→ route.navigation.manifest.sha/bytes → contentHash 固定点；route-stations.snapshot.worldV2；landmark-inventory.canonical.stationSourceSha256；attractions.inputs（world/gameplay/navigationManifest/stationSource/inventory）；world.panorama（sourceSha256/sourceBytes/stationSourceSha/inventorySha）；pwa-chapters.worldContentHash；terrain-collision.sources.worldContentHash。之后 `node scripts/pwa-chapters.mjs` 重生成章节清单（已 `--check` OK）。
- `scripts/validate-world.mjs` 改造：
  - 接受 `world.v4`（v4 按 v3 同口径做 attractions 合约、nav projection = v2 投影）；额外要求 `walkableUnion.active` 且 `spatial.unionContentHash == walkableUnion.contentHash`。
  - **six-layer mode**（world.v4 或带任一新层的世界）：六层全部必填、逐层 records 校验（存在/bytes/sha/schema）、`layer.bytes==Σrecords`、stats 一致；新增 layer-specific 校验：
    - gameplay：doc schema/cellId/routeId/s 对齐；nodes 非空；summary/byCategory 计数；node.sample 在 cell.s 内；node.source ∈ contentSources；contentSources/indexSources sha+bytes；contentRef 可解析到真实 collection/id；questStages 的 quest/stage/objective 存在。
    - audio：music.sectionId == `musicSectionFor(routeId, midS)`；ambience mix == `computeSoundscape(context)`；8 层齐全、gain 与 mix 一致；doc 内所有 `{url,bytes,sha256}` 引用都验文件/bytes/sha；guide/POI/poem 计数与 layer 一致。
    - hlod：每 record 是 GLB（magic/version/JSON chunk）；从 accessor 重算三角形数 == record.triangles；layer.triangles == Σ；必有 cell-massing 且 url == `hlod/cells/<cellId>.hlod.glb`。
  - 报告新增 `layerCoverage`：layerCounts（visual 79 + **delegatedVisual 1**；其余 5 层 80）、nullSlots 1、coverage（nodes 1072 / byCategory / questStages 72 / contentRefs 749 / assetRefs 68 / hlod 50951 tris …）、allDelivered true。
  - **full-000 visual 的显式 delegation**：岱庙 courtyard cut（`full-000`, s 0–219.2）自 W24 起由 attraction `daimiao` 的 landmark runtime LOD0/1/HLOD 承担视觉，route `layers.visual` 仍为 null。W39 在 validator 里把它记为 `delegatedVisual`（要求 courtyard cell + daimiao lod0 ready），不算 null 缺失、不再 warn。**这是唯一的非 null 槽**（480 槽中 479 真 layer + 1 delegated）。

### 2.5 运行时接入（不改 app.ts）

- `src/world/streamerLoaders.ts`：新增 `createGameplayLayerLoader()` / `createAudioLayerLoader()` / `createHlodLayerLoader(scene)`（fetch/校验 sha+bytes/schema/cellId；hlod 用 AssetContainer 并核对三角形数）。
- `src/game/routeRuntime.ts`（3 处 additive，保留 W38 stairSurface 改动）：把 3 个 loader 注册进 `WorldStreamer.loaders`（`requiredLayers` **不变**：仍为 `['collision','navigation']`，所以不影响门禁/回归）；`globalThis.__w39Streamer = {ensureLayers, request, snapshot, getLayer, tick}` 供 e2e 显式请求层；`globalThis.__w39LayerRuntime = {snapshot, setHlodVisible}`（来自 streamerLoaders）供 HLOD 运行时证据。
- 结果：启动后当前 cell 的 audio + hlod 自动加载；`ensureLayers(cellId,['gameplay','audio','hlod'])` 可在同一 streamer pump 里加载任意 cell 的这三层（仍走 gate collision/navigation 先决）；audio/hlod 不参与门禁。
- `window.__openworld` / `app.ts` 未改。typecheck 0 errors。

## 3. 验收证据

| 检查 | 结果 | 证据 |
|---|---|---|
| `validate-world` world.v4 | **PASS**：0 errors / 0 warnings；six-layer 80/80；layerCoverage.allDelivered=true；delegatedVisual=1 | `evidence/pano-w39/world-v4-validation.json` |
| `validate-world` world.v2（默认运行快照） | **PASS**：0 errors / 0 warnings；six-layer 80/80 | `evidence/pano-w39/world-v2-validation.json` |
| `validate-world` world.v3 | **PASS**：0 errors / 0 warnings；attractions 26/26 ready | `evidence/pano-w39/world-v3-validation.json` |
| 独立 static audit | **30/30 PASS**（coverage / content / audio / GLB readback / union binding / validator report） | `evidence/pano-w39/layers-audit.json` |
| unit（W39） | **7/7 PASS**（含 validator 正/负控） | `tests/unit/w39Layers.test.mjs`；log `evidence/pano-w39/unit-w39Layers.log` |
| e2e 六层运行时（80 cells） | **34/34 PASS**：3 个 zone 页（full 66/street 3/stairs 11）逐 cell `ensureLayers(['gameplay','audio','hlod'])` → 80/80 gameplay+audio+hlod loaded；nodes 1072、hlod 50951 tris / 6,696,376 B / 212 meshes / 106 records，与 manifest 全等；0 console/page/API errors | `evidence/pano-w39/pano-w39-layers-e2e.json` |
| HLOD 运行时（cell hlod） | 80/80 cell 加载；默认 hidden（`hlodEnabledMeshes=0`）；`setHlodVisible(true)` → 4 meshes/1969 tris（resident full-000）全部 enabled；set false → 0；截图 2 张 | 同上 + `evidence/pano-w39/shots/w39-hlod-{visible,hidden}.png` |
| HLOD 运行时（landmark 三档） | **6/6 PASS**：s=440 → daizongfang 248.3 m，activeLod=`hlod`，lod0/lod1/hlod 全 ready，36,960 tris / 31 meshes | `evidence/pano-w39/hlod-landmark-tier.json` + 截图 `shots/w39-landmark-hlod-tier.png` |
| 空间装配（W31） | 21/21 PASS（重跑；union 未动） | `evidence/pano-w31/spatial-assembly.json` |
| 全景 gate（P0） | 33/33 PASS（重跑；attractions 合约仍绿） | `evidence/p0-panorama-contract/panorama-gate-report.json` |
| PWA 章节 | 重新生成后 `--check` OK（worldHash 4b4daf39…；street 21f / stairs 90f / full 467f） | 命令输出 / `public/pwa-chapters.json` |

### 3.1 e2e 关键数字（`pano-w39-layers-e2e.json`）

- `checksPassed 34 / 34`，`totals: {cells:80, gameplayCells:80, audioCells:80, hlodCells:80, gameplayNodes:1072, hlodTriangles:50951, hlodBytes:6696376, hlodMeshes:212, hlodRecords:106}`。
- zone：full 66/66（4,849 ms）、street 3/3（117 ms）、stairs 11/11（401 ms）逐 cell ensureLayers 成功；`cell.*.layersRuntime` 全 ok。
- 每 cell：gameplay `nodes === doc.nodes.length > 0` 且含 contentRef；audio musicSection == manifest musicSection 且 track 有 url；hlod triangles/ribbon/landmark/meshes/records 与 manifest 全等。
- boot 后：audio 与 hlod 自动加载（等最多 30 s）；hlod 默认 hidden；全 80 加载后 `setHlodVisible(true)` 生效、false 复原。
- `hlodRuntime`: residentCells 1（loop 后 anchor 窗口仅 full-000 驻留；逐 cell 加载时的数据在 perCell），residentTriangles 1969，enabledMeshesWhenVisible 4。
- 截图：`shots/w39-hlod-visible.png`（可见态）、`shots/w39-hlod-hidden.png`。
- 说明：hlod massing 视觉上只是「路面 ribbon + landmark HLOD」。s=0 处视觉里已有铺地/岱庙模型，所以 visible/hidden 截图差异很细；运行时证据以 loaded triangles/meshes + enabled 计数 + per-cell comparison 为主。

### 3.2 unit（`w39Layers.test.mjs`）

1) 80 cell 层覆盖（visual 79 + delegated 1；其余 80）；2) v2/v3/v4 同 contentHash + union 未变 + 每 record bytes/sha + stats；3) gameplay nodes/contentRef/questStages 真实解析；4) audio music section+ambience mix 公式一致 + mp3 hash + guide/poi/poem；5) hlod 80 GLB parse + 50951 tris + 26 landmark records/23 cells；6) validator v4 0 err/0 warn + allDelivered；7) 负控：把 gameplay 置 null → validator 报 `six-layer mode: layer gameplay is null`。

## 4. 重要限制 / 未做（诚实披露）

1. **B1 gate 未重绑**：world contentHash 由 `b377130b…` 变 `4b4daf39…` 后，旧 B1 证据链（walk probe / after-bypass / g4 visual / snapshotChain 等）与其它旧 gate 必然 stale。已跑 `validate-b1-gate` 得 **FAIL 11 blocking**（都是 hash-chain / walk 证据需要重冻）——这是 W41 qa-gate-rebind 的工作。W39 没有伪改 gate 证据。
2. **B2 legacy collider-proxy validator（`validate-collider-proxy --allow-non-v1 --qa`）在 W31 union 后已不兼容**：本次跑 3145 errors，全部是 union collider 的 source_unknown / schema / trimesh 预算等（**0 条涉及 gameplay/audio/hlod**）；W31 只把 `validate-world` 改成 union-aware，未改此 B2 validator。不是 W39 引入的，未修（需 W41 / 后续）。
3. `full-000` 的 `layers.visual` 仍是 null → validator 记为 **delegatedVisual**（由 daimiao landmark runtime 的 lod0/lod1/hlod 负责）。全部 80 cell 的 gameplay/audio/hlod 均非 null；「六层」= 479 真 layer + 1 delegated，并未把 full-000 的 visual 假填。
4. `requiredLayers` 仍是 `['collision','navigation']`。gameplay 已可用 `__w39Streamer.ensureLayers(cellId,['gameplay'])` 显式加载并通过同一 WorldStreamer，但**没有升为 gate 层**（B3 gate 三元组未启用，避免打破 B3/B4 e2e 与门禁语义）。audio/hlod 按 B3 设计永不参与门禁。
5. cell-HLOD 是 **massing proxy**：ribbon 来自 guide 采样，不是对 visual 的减面；`hlod` loader 默认隐藏，`setHlodVisible` 手动显示；**没有**做「距离阈值自动切换 cell hlod ↔ visual」（不替代现有 landmark runtime 的三档 LOD）。landmark 三档 HLOD 运行时实测见 `hlod-landmark-tier.json`。
6. gameplay 的 323/1072 节点没有 `contentRef`（主要是 street-bay 220、portal-clearance 27、trees 16、bridges 2 及少量新 ledger 条目——其源 collection 是嵌套/多重结构，id 不在扁平 array）。它们都有 `source` + `contentSources` 的 sha/bytes 校验；其余 749 有可解析 contentRef（审计阈值 65% → 实际 69.9%）。
7. audio 的 ambience mix 是固定代表 context（hour 10, wind .35, clear, spring）的 deterministic plan；没有把 6 时辰/4 季/7 天气全表写进 cell doc。实时声景仍走现有 timeWeather + soundscape。
8. 未跑全量 `npm run test:unit` / `npm run check` / 全 e2e 回归（world contentHash 改变会让一批 hash-pinned 测试失败，属预期，W41 统一重绑）。已跑：W39 unit 7/7、W39 e2e 34/34、landmark hld probe 6/6、validate-world v2/v3/v4、W39 audit 30/30、W31 spatial-assembly 21/21、panorama gate 33/33、pwa-chapters check、typecheck。
9. 没有 git 操作。

## 5. 复现

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
node scripts/build-w39-hlod.mjs          # 80 HLD GLB + world-src/layers/w39-hlod.by-cell.json
node scripts/build-w39-layers.mjs         # 80 gameplay docs + 80 audio docs + w39-layers.by-cell.json
node scripts/apply-w39-layers.mjs         # merge layers into world v2/v3/v4 + all derived rebind
node scripts/validate-world.mjs --report evidence/pano-w39/world-v2-validation.json
node scripts/validate-world.mjs --world public/data/world.v3.json --report evidence/pano-w39/world-v3-validation.json
node scripts/validate-world.mjs --world public/data/world.v4.json --report evidence/pano-w39/world-v4-validation.json
node scripts/audit-w39-layers.mjs
node scripts/pwa-chapters.mjs && node scripts/pwa-chapters.mjs --check
node --experimental-strip-types --test tests/unit/w39Layers.test.mjs
$env:OPENWORLD_URL='http://127.0.0.1:4180'
node tests/pano-w39-layers-e2e.mjs
node tests/probe-w39-landmark-hlod.mjs
```

> ⚠ 构建顺序是链式的：改 W36 content → `build-w39-layers` → `apply-w39-layers` → validators。若只重跑 `build-w39-layers` 不 apply，world 仍指旧 doc sha → validate-world 会报 layer doc sha mismatch（我们自己也踩过）。

## 6. 文件

- **新 scripts**：`scripts/build-w39-hlod.mjs`、`scripts/build-w39-layers.mjs`、`scripts/apply-w39-layers.mjs`、`scripts/audit-w39-layers.mjs`
- **新 tests**：`tests/pano-w39-layers-e2e.mjs`、`tests/probe-w39-landmark-hlod.mjs`、`tests/unit/w39Layers.test.mjs`
- **改**：`scripts/validate-world.mjs`、`src/world/streamerLoaders.ts`、`src/game/routeRuntime.ts`（+3 loader + debug hooks；保留 W38 stairSurface）、`package.json`（w39:* scripts；test:unit 加 w39Layers）
- **新数据**：`public/data/gameplay/cells/*.gameplay.json`（80）、`public/data/audio/cells/*.audio.json`（80）、`public/data/hlod/cells/*.hlod.glb`（80）、`world-src/layers/w39-hlod.by-cell.json`、`world-src/layers/w39-layers.by-cell.json`
- **改数据（apply/rebind）**：`public/data/world.v2.json` / `world.v3.json` / `world.v4.json`、`public/data/generated/nav/{,street/,stairs/}manifest.json`、`world-src/route-stations.json`、`world-src/panorama/attractions.json`、`world-src/panorama/landmark-inventory.json`、`public/pwa-chapters.json`、`public/data/landscape/terrain-collision.json`
- **证据**：`evidence/pano-w39/{apply-report,layers-build,hlod-build,layers-audit,world-v2-validation,world-v3-validation,world-v4-validation,pano-w39-layers-e2e,hlod-landmark-tier}.json`、`evidence/pano-w39/shots/*.png`、`evidence/pano-w39/README.md`、`evidence/pano-w39/summary.json`
- **重跑覆盖**：`evidence/pano-w31/spatial-assembly.json`、`evidence/p0-panorama-contract/panorama-gate-report.json`（同一命令重跑，新 world hash）
