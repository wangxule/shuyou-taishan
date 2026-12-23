# W42 · layer-consumer — 六层走正常流 + 真实 runtime 消费（W39 follow-up）

> **W49 P1c FINAL（18:45 +08 · world `4997064cd74b8e0d`）**：W49 site-first 重构最终版（P0+P1b+P1c；shengxianfang shell carve + b6 camera 修复；W47 carve 已为 P0/P1 回退）→ contentHash **4997064cd74b8e0d** · v2 `e3bb50e0d4cd0036` · v3 `bba552e5321ef8f7` · v4 `01b2e7c389b3f044` · attr `c98e5c6a0d08f964` · attrHash `ad9e1925a84a9366` · union `0a86a610cf984450` · manifest `ee401c17de3bd44d` · shoulder `98875979d807b60b` · routeStations `aa92bee9366293cc` · inventory `1d293ac0088cc790` · app sha `b1f8af930114bc6b…`。hlod 层：**50,920 tris / 9,939,272 B**（landmark 43,636；ribbon 7,284；106 records）→ W39 unit hlod 断言 = 50920。在 4997064c 重跑：validate-world v2/v3/v4 0err/0warn；W39 audit 31/31；unit 12/12；W39 e2e 34/34；W42 e2e 32/32（80/80 sweep；prompt gating；hlod fallback）；landmark probe 6/6。`evidence/pano-w39/rebind-final-4997064c.json`。

> **W47 FINAL（20:13 +08 · world `797d387c5b8c8114`）**：LOD0 carve（step1）+ lod1/hlod carve（19 landmarks, 38 files）+ terrain cap（s3656 岩板）→ contentHash **797d387c5b8c8114** · v2 `c8f479e9d193eb41` (818,559 B) · v3 `f5a7a735ba0b19ce` (1,552,756 B) · v4 `52f5e3b2b56c836e` (1,292,844 B) · union `58aed72b75d9fc0d` · graph `25ab59c4d474125e` · attractions `14b43e27bb07f958` · attractionsHash `4c1fafefb2bf40aa` · route-stations `da8ed2918a92bf00` · inventory `2bef84297ea3df29`。**hlod 层被 carve 重绑**：landmark-hlod 43,667→**41,684** tris（总 50,951→**48,968**，ribbon 7,284 不变）；bytes 6,696,372→**7,081,088**；records 106 / cells 80 不变。已按 797d 重跑：validate-world v2/v3/v4 0err/0warn；W39 audit **31/31**（landmark tris 从 records 动态算）；unit **12/12**；W39 e2e **34/34**；W42 e2e **32/32**；landmark probe 6/6（loadedTriangles 36,917）；app.ts sha 现 `89e68938…`。重绑记录 `evidence/pano-w39/rebind-final-797d387c.json`。

> **W47 步骤1 · visual carve（19:57 +08 · contentHash 仍 `4c379caa9a1961fb`）**：20 landmark LOD0 carve（13,745 tris）后 attractions.json `6f108af7c72d66f8` · attractionsHash `3fa3cd7a9b0cb2f1` · v3 `50351566c02bc9f9` · v4 `7d5a3eb95cc974d0`；v2 `6f4e59fe` / union `58aed72b` / graph `25ab59c4` 不变。已重跑 validate-world v2/v3/v4 0err/0warn、W39 audit 31/31、unit 12/12；e2e 的 contentHash/v2 未变（W39 34/34、W42 32/32 仍有效）。`rebind-final-4c379caa.json` 已刷新。

> **FINAL #3（18:39 +08 · world `4c379caa9a1961fb`）**：W44 switchback guard 把 full-061 整 chunk 回退 3 列 ramp（±2.3）+ 无 shoulder → 58 shoulder chunks。快照：v2 `6f4e59fe55e79612` (818,559 B) · v3 `bc01687e642b78be` (1,552,755 B；post-FINAL#3 stationSource sync 后，原 8afb39dc) · v4 `3bc18dec62abe2dd` (1,292,843 B) · union `58aed72b75d9fc0d`（manifest `c6870a339dfcc52d`） · graph `25ab59c4d474125e` · attrHash `c7eecebed5e8dcd4`（attractions.json `41e6cac48ca26e56` · inventory `22665e731f415c24` · route-stations `085f24d49d2b4130`，post-sync） · profile `2ad6f730da7c47ac`。**已在 4c37 重跑**：validate-world v2/v3/v4 0err/0warn；W39 audit 31/31；W39/W42 unit 12/12；W39 e2e 34/34；W42 e2e 32/32；landmark probe 6/6；app sha 仍 `cb72b09b…`。重绑记录 `evidence/pano-w39/rebind-final-4c379caa.json`。此前 f6e2015 为历史。

> **W43/W44/W26 最终 rebind（18:03 FINAL world `f6e2015b946a7019`）**：W43 portal 对齐 / W44 road-shoulder / W26 boundary-wall 退役 / W37 内景回归修复之后，world 经 b96bf9ba → d38126de → 7f3e4970 → **f6e2015b** 多次重绑。最终快照：v2 `b497cd842ed6efd1` (819,094 B) · v3 `272fc286346888f9` (1,553,459 B) · v4 `01bb61fdc1c42264` (1,293,378 B) · union `a574dcb593ac1459` (manifest `bf21c8c1ed493af5`) · spatial-graph `5e4bf06b0d75a01c` · attractionsHash `c7eecebed5e8dcd4` · shoulder 59 chunks。**六层数据未变**：nodes 1116 / contentRefs 793 / questStages 82 / hlod 50951 tris / 6696372 B / 106 records / delegatedVisual 1。已在 f6e2015 重跑：validate-world v2/v3/v4 0err/0warn；W39 audit **31/31**；W39 unit 7/7 + W42 unit 5/5（12/12）；W39 e2e **34/34**；W42 e2e **32/32**；landmark HLOD probe 6/6；app sha 未变 `cb72b09b…`。重绑记录：`evidence/pano-w39/rebind-final-f6e2015.json`；摘要 `summary.json` 已更新。下文中的 b96bf9ba / d38126de 等 hash 为历史时点。
> task-156 follow-up（lead 指派）· owner **layer-completion** · 2026-12-21 14:35–15:00 +08
> 最终 world contentHash **b96bf9bae2acf55e** · world.v2 `bcbad992b5ba2047` · v3 `7a2a9c2aa26b650e` · v4 `2d4a1df05fad5f01`
> app.ts final sha256 `cb72b09b38c97bdd98851b3c9d119577fe2ae440a6d384252c1d9c8736cc8d1c`（338,518 B，含 W36 wiring）
> Evidence: `evidence/pano-w42/` · 相关：`PANORAMA-W39-LAYERS.md`、`PANORAMA-W36-CONTENT.md`、`PANORAMA-W37-INTERIORS.md`

## 0. 为什么有 W42

W42 独立验收（`docs/audits/W42-ACCEPTANCE-REVIEW.md` W42-03/07）指出 W39 的三个软肋：
1. gameplay loader 只把 `{cellId, nodes:count}` 记下，**没有 gameplay consumer**；
2. 六层只在 `__w39Streamer.ensureLayers` 的 e2e debug 调用里加载（不是正常游玩流）；`requiredLayers` 仍是 `['collision','navigation']`，gameplay 层从不进入 gate；
3. audio/hlod 只是 load 后记录，没有被消费。

W42 补完：**requiredLayers → B3 gate triad `['gameplay','collision','navigation']`**，正常流（boot/移动/simulate gate）就会加载 gameplay（以及窗口内的 audio/hlod）；加载到的文档由 `LayerContentConsumer` 真实消费：gameplay 节点 = prompt 权威、audio plan = AudioExperience 的 music movement 主源、hlod = visual 未就绪时的 fallback massing。

## 1. 最终快照（FREEZE，只改这一次）

| 对象 | 值 |
|---|---|
| world contentHash | **b96bf9bae2acf55e**（上一版 4b4daf39ae2ba9f6） |
| world.v2.json | `bcbad992b5ba2047` · 787,036 B |
| world.v3.json | `7a2a9c2aa26b650e` · 1,260,804 B |
| world.v4.json | `2d4a1df05fad5f01` · 1,260,804 B |
| nav projection | contentHash `ba846cd585005beb` · sha256 `bb2600e2f693…` · 784,498 B |
| nav manifests | street `d7f43552da584c9d` / stairs `8d8dcacc492d8920` / full `8121558da56500f1` |
| route-stations.json | 91,613 B · `a218262251e34538…`（snapshot 重绑） |
| attractions.json | `7ac2c2a1c6dab6c0…` |
| landmark-inventory.json | `b203b2019a48f5be…` |
| pwa-chapters.json | worldHash b96bf9ba…；`node scripts/pwa-chapters.mjs --check` OK（street 21f / stairs 90f / full 467f） |
| W31 union / spatial-graph / full-profile | 未改：`790d038a56d15c2f` / `da108afb87026914` / `2ad6f730da7c47ac` |
| backup | `.tmp/w39-layers/backup-pre-apply-2026-12-21T06-44-42-487Z/` |

`evidence/pano-w39/apply-report.json` 为本次 apply 机器报告；旧 W39 FREEZE（4b4daf39，world sha bee255f5/1a239c49/e66f07b2）只作历史。

## 2. World 改动（一次性，lead 批准 A）

1. **gate triad**：3 条 routes 的 `streaming.requiredLayers = ['gameplay','collision','navigation']`；同步 `navigation.preNavStreaming.requiredLayers`（否则 nav projection 会把旧值带回来）与 `interiors.streaming.requiredLayers`；删除 `legacyRequired`。这是 B3 原本设计的 gate 三元组（`GATE_LAYERS`）。`audio`/`hlod` 仍**永不 gate**（B3 设计；走视觉/预取 band 正常加载）。
2. **gameplay 层重建 + riguanfeng 边界修复**：W39 建构时 `s=9887.019` 比 full sMax `9887.018595794769` 大 0.0004 m，导致 `full-065` 的 3 个 d-mainline interactions + 9 ledger 点 + region/stamp 被严格 `[s0,s1]` 丢掉（`full-065` 只有 4 nodes）。W42 在 `build-w39-layers.mjs` 加 `ANCHOR_EDGE_EPS=0.02` 边界 clamp（只对 ≤2 cm 越界锚点），重建后 `full-065` 4→**18 nodes**；全 80 cell 节点 1072→**1116**（see 704 / hear 119 / do 212 / keep 81；contentRefs 793；questStages 82）。
   - 这不改 cell `s` 范围、不改 union/collision/nav/visual；只重建 gameplay/audio layer doc（audio 重算同值；hlod 未变）。
3. `apply-w39-layers.mjs --gate-triad` 完成 world 合并 + 全部 derived rebind（nav projection → nav manifests → route-stations snapshot → inventory → attractions inputs → world.panorama → terrain-collision → pwa-chapters 重生成）。

## 3. Runtime 消费（src）

### 3.1 新 `src/game/layerContent.ts` — `LayerContentConsumer`（node 可单测，无 DOM/Babylon）

- 输入：WorldStreamer `layer.ready` 事件带来的完整 doc（`cell-gameplay-v1` / `cell-audio-v1` / hlod info）。
- 状态：`gameplay` doc map + `nodeIds` 集合；`audio` doc map；`hlod` info map；计数（ingests/events/dropped）。
- API：`ingestGameplay/ingestAudio/ingestHlod`、`drop(cellId, layer?)`、`hasNode(id)`、`audioPlanForS(s)`（**只在已加载的当前 cell s 范围内**有效，不做越界 fallback）、`loaded*Cells()`、`snapshot(s)`。
- 拒绝 schema/cellId 不符的 doc（不抛错，不污染状态）。

### 3.2 正常流加载（不再是 debug）

- gate triad 生效后：`ensureCoverage`/`simulate`/正常帧都要求 gameplay 层；`WorldStreamer.computeDemand` 仍按原 B3 规则自动加载 current cell 的 audio、窗口内 hlod。
- e2e **完全不调用** `__w39Streamer.ensureLayers`；直接 boot + `teleportAtS` + `simulate(0.06)`：80/80 cell 的 gameplay+audio+hlod 全部由正常流加载（详见 §4）。
- `routeRuntime` 的 `__w39Streamer`/`__w39LayerRuntime` 仍在（旧 W39 e2e/诊断用），但 W42 的消费路径不依赖它。

### 3.3 `src/world/streamerLoaders.ts` 增量

- 新 `onW39LayerEvent(cb)`：loader 成功后 emit `{type:'layer.ready', layer, cellId, routeId, doc|info}`，dispose 时 emit `layer.dispose`（gameplay/audio/hlod 各自独立 drop；模块内 try/catch 保证 consumer 出错不影响加载）。
- 新 `w39SetHlodCellVisible(cellId, visible)` + `w39State.hlodCellVisible` 集合；`w39LayerRuntimeSnapshot()` 增 `hlodAutoVisible` / `totals.hlodAutoVisibleCells`；`__w39LayerRuntime.setHlodCellVisible` 暴露。`w39SetHlodVisible(true)`（全局强制）语义保留。

### 3.4 gameplay consumer — loaded gameplay 节点 = prompt 权威

- `init()`（在 loadStreamerZone 之前）创建 `LayerContentConsumer`、`setRoute(route.id)`、订 `onW39LayerEvent`；`layerPromptGating = route.streaming.requiredLayers.includes('gameplay')`（旧快照/旧 world 仍为 false，兼容）。
- 两个 GameplayController 的 `promptFilter` 变为 `... && this.layerPromptVisible(prompt.id)`：
  - `layerPromptVisible(id)`：gating 关 → true；`int.w37.*` → true（W37 interior prompts 由 interior lease 的 `interiorPromptVisible` 管，不走 route gameplay doc）；否则 `this.layerContent.hasNode('int:' + id)`。
  - 结果：**只有当前/已加载 cell-gameplay-v1 文档里存在该 interaction 节点时才显示 prompt**；W36 297 interactions、d-mainline 59、cstreet 6、cslice-extend 2 均在层里（0 missing；riguanfeng clamp 修复后原来缺的 3 个 dmain 也回来了）。
- `window.__openworld.layerContent()`（debug/e2e view，不是加载器 debug）：`{loadedGameplayCells, loadedAudioCells, loadedHlodCells, nodesLoaded, byCategory, audioPlan, hlod:[...], layerEvents, gameplayIngests, audioIngests, hlodIngests, dropped, promptGating, hlodAutoVisible}`。

### 3.5 audio consumer — loaded cell-audio-v1 → AudioExperience music movement

- `AudioScene` 增 `layerPlan?: {cellId?, sectionId?}`；`AudioExperience.update` 保存它；`getSection()` 先看 plan（合法 MusicSectionId 才用）→ 否则回退 `musicSectionFor(routeId, s)`；`status().layerPlan = {cellId, sectionId, applied}`。
- app `tickAudioExperience()` 每帧取 `layerContent.audioPlanForS(this.lastS)` → 传 `layerPlan`；只有对应 cell 的 audio doc 已加载时才生效（否则 null → 旧公式，行为不会回退错乱）。
- 未改：ambience mix 仍由 timeWeather+soundscape 实时计算（layer doc 的 mix 是 representative context 的静态参考，不能覆盖实时天气）；guide narration 仍用 guide.json。

### 3.6 hlod consumer — loaded cell-hlod-v1 → visual 未就绪时的 fallback massing

- `app.tickLayerContent()`（每帧 + `fixedTick` 里调用）：对 `layerContent.loadedHlodCells()` 中每个 cell，读 `streamerSnapshot().visualLoaded`：
  - `delegatedVisual`（full-000，`layers.visual===null`，由 daimiao landmark runtime 负责）→ **不**自动显示；
  - 其他 cell：`want = !visualLoaded.has(cellId)` → `w39SetHlodCellVisible(cellId, true)`，visual ready 后立刻 false；cell 的 hlod 被卸载时也清掉。
- 即：hlod loader 仍是「默认 hidden」，但 visual 层没到/失败时自动作为 fallback 显示（不是只给 debug toggle）；`__w39LayerRuntime.snapshot().hlodAutoVisible` 记录当前自动显示的 cells。
- `W39 e2e` 的 hlod 默认检查已按新语义更新：`hlodVisible=false` 且 enabledMeshes 恰等于 autoVisible cells 的 meshes（street boot 时曾观测到 auto fallback）。

## 4. 验收证据

### 4.1 W42 e2e — `tests/pano-w42-layer-consumer-e2e.mjs` → `evidence/pano-w42/pano-w42-layer-consumer-e2e.json`

**32/32 PASS** · world `b96bf9bae2acf55e` · v2 sha16 `bcbad992b5ba2047` · app sha256 `cb72b09b…` · **未调用 `__w39Streamer.ensureLayers`**。

| 段 | 结果 |
|---|---|
| A 正常流 sweep（3 个 zone 页；`teleportAtS` + `simulate(0.06)`，无 debug） | **80/80 cell**：gameplay 80、audio 80、hlod 80 全部加载。full 66（48.0 s）、street 3（0.68 s）、stairs 11（6.1 s）；0 failures；`promptGating=true`；consumer ingests>0 |
| A consumer 数据真实 | full：`layerContent.nodesLoaded` == Σ loaded gameplay docs 的 nodes（逐 docs 读盘比对）；`gameplay().view.nearby` 非空；`audioExperience().layerPlan.applied=true` 且 `cellId/sectionId` == 最后 cell 的 audio doc；`layerContent.audioPlan` 同；0 console/page/API errors（本 run `cacheWriteErrors=0`） |
| B prompt gating 证明 | 给 `full-019.gameplay.json` 加 4 s 延迟：teleport 到 s=3738.664 后、文档未到时 `loadedGameplayCells` 不含 full-019、`gameplay().view.nearby=[]`、`zone.isCovered=false`（gate 等 gameplay 层）；文档到达后 nearby 出现 `int.d.jingshiyu.seal/stop/talk`（+ w36 side 3 条），`zone.isCovered=true` |
| C HLOD fallback 证明 | abort `v4/corridor/w23stair_007.glb` → full-020 visual 未 loaded；gate 仍开（gameplay loaded）；loaded full-020 hlod 自动显示：`hlodAutoVisible=['full-020']`、`hlodVisible=false`、`enabledMeshes=2` |

### 4.2 其它验证

| 检查 | 结果 | 证据 |
|---|---|---|
| validate-world v2 / v3 / v4 | 全部 **0 errors / 0 warnings**；six-layer 80/80；delegatedVisual=1；W37 interiors 6 cells 合约 PASS | `evidence/pano-w39/world-v{2,3,4}-validation.json`（新 hash 重跑） |
| W39 audit | **30/30 PASS**（nodes 1116, contentRefs 793, hlod 50951 tris） | `evidence/pano-w39/layers-audit.json` |
| W39 unit | **7/7 PASS** | `tests/unit/w39Layers.test.mjs`；`evidence/pano-w39/unit-w39Layers.log` |
| W42 unit | **5/5 PASS**（ingest/hasNode/drop/audioPlan 范围/hlod/snapshot） | `tests/unit/w42LayerConsumer.test.mjs` |
| W39 e2e（旧 debug ensureLayers 路径回归） | **34/34 PASS**，80/80；hlod 默认检查按 W42 fallback 语义更新 | `evidence/pano-w39/pano-w39-layers-e2e.json` |
| landmark 3-tier HLOD probe | **6/6 PASS**（s=440 → daizongfang hlod 248.3 m / 36,960 tris / 31 meshes） | `evidence/pano-w39/hlod-landmark-tier.json` |
| W36 route-life e2e（W36 在新 hash 重跑） | **75/75 PASS**（prompt gating 生效下 8 支线可接、3 条完成、reload 恢复） | `evidence/pano-w36/pano-w36-route-life-e2e.json` |
| W37 interiors e2e（W36 复跑） | **180/180 PASS**（interiorPromptVisible inside-only 改动后） | `evidence/pano-w37/pano-w37-interiors-e2e.json` |
| tsc | 0 errors（`npx tsc --noEmit`） | — |
| 全量 `npm run test:unit`（W41 已改 pins 后） | **1146 tests / 1138 pass / 0 fail / 8 skipped**（exit 0，19.2 s） | `evidence/pano-w42/unit-full.log` |
| PWA chapters | 重生成 + `--check` OK（worldHash b96bf9ba） | `public/pwa-chapters.json` |

### 4.3 仍待 W41

- world hash 变 4b4daf39→b96bf9ba 后，所有旧 gate / unit hash pins / ledger / evidence sha 需要 W41 再重绑一次（W41 已 ack 并说按新 hash 重跑 pins/gate/ledger）。
- W41 已（14:49）把 `tests/unit/b4Navigation.test.mjs` & `tests/unit/worldDatabase.test.mjs` 的 requiredLayers 断言更新为 `['gameplay','collision','navigation']` → 全量 `npm run test:unit` 现 1138 pass / 0 fail / 8 skipped。其余 gate/ledger/hash pin 仍由 W41 在新 hash 上重绑中。
- `npm run world:validate` 的第二段 legacy B2 `validate-collider-proxy` 仍是 W31-union 前旧校验（3,145 errors 全是 union collider/sourceRef，0 条 W42 相关）；非本次引入。

## 5. 复现

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
node scripts/build-w39-layers.mjs                  # rebuild (clamp fix) — 1116 nodes
node scripts/apply-w39-layers.mjs --gate-triad    # merge layers + set requiredLayers triad + rebind derived
node scripts/validate-world.mjs --report evidence/pano-w39/world-v2-validation.json
node scripts/validate-world.mjs --world public/data/world.v3.json --report evidence/pano-w39/world-v3-validation.json
node scripts/validate-world.mjs --world public/data/world.v4.json --report evidence/pano-w39/world-v4-validation.json
node scripts/audit-w39-layers.mjs
node scripts/pwa-chapters.mjs && node scripts/pwa-chapters.mjs --check
node --experimental-strip-types --test tests/unit/w39Layers.test.mjs tests/unit/w42LayerConsumer.test.mjs
$env:OPENWORLD_URL='http://127.0.0.1:4180'
node tests/pano-w39-layers-e2e.mjs
node tests/pano-w42-layer-consumer-e2e.mjs
node tests/probe-w39-landmark-hlod.mjs
```

## 6. 改动文件

- 新：`src/game/layerContent.ts`、`tests/unit/w42LayerConsumer.test.mjs`、`tests/pano-w42-layer-consumer-e2e.mjs`、`evidence/pano-w42/`、`docs/plans/PANORAMA-W42-LAYER-CONSUMER.md`
- 改：`src/game/app.ts`（consumer 订阅/字段/prompt gate/audio layerPlan/hlod fallback/tick/window API/dispose；保留 W36 wiring + W37）、`src/world/streamerLoaders.ts`（layer event bus + per-cell hlod visible）、`src/audio/audioExperience.ts`（layerPlan）、`scripts/build-w39-layers.mjs`（clamp）、`scripts/apply-w39-layers.mjs`（--gate-triad）、`tests/pano-w39-layers-e2e.mjs`（hlod 检查新语义）、`package.json`（w42:unit/e2e；test:unit 加 w42Layers）、`world` 数据 + derived（见 §1）
- 未改 `app.ts` 之外 app 逻辑；无 git。
