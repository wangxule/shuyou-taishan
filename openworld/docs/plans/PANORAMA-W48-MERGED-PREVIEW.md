# PANORAMA W48 · W46 merged 全量接入 + ?merged=1 独立预览入口

> 2026-12-22 · task-165 · owner **world-unify** · 执行 world-merge-study（资产/预览 world/验证/证据）· app seam **pano-p1-runtime**
> 证据：`evidence/pano-w48/` · 前序：`docs/plans/PANORAMA-W46-STATIC-MERGE-ADOPTION.md` · `PANORAMA-W46-INTEGRATION-PREP.md`
> **当前生效快照 = §11 W49 P1c FINAL（world 4997064c → merged 31c134cb）**。§1–§8 为 W48 首版 / W49 P0 历史数据（797d→7ebc、5624→357eb 等）。

## 0. 结论（TL;DR）

用户批准的 W46 merged 世界**全量 66 chunk 预览入口已上线**：`?merged=1` → 加载独立 preview-only world manifests（**contentHash 7ebc504f8f600977**）；**默认世界完全不动**（仍 797d387c5b8c8114）。

- 资产：`public/data/merged/` = 66 `.merged.gltf` + 66 `.merged.bin` + 430 张共享贴图 = **497,155,288 B**（含 manifest）。
- preview world：`public/data/world.v2.merged.json` / `world.v3.merged.json` / `world.v4.merged.json` → **7ebc504f8f600977**。
- 入口：`http://127.0.0.1:4180/?merged=1&quality=standard`（首页有「融合世界预览」链接；标题「数游泰山 · 融合世界预览」）。
- 结构验证 **PASS**（`scripts/validate-w48-merged-preview.mjs`）：66/66 merged visual、asset bytes/sha、cell/contentHash、非 visual 层与 default 逐 cell 相等、default sha 未变。
- `?merged=1` e2e 4 站 PASS（0 errors、26 mergedStations、loadedVisual=[]、loadedCollision 保留、walk 0 fall/0 stuck、截图 vs baseline 近像素一致）。
- 代价：merged chunk 常驻 **LOD0** → enTri 在 1892.6 489,720→605,865（+23.7%）、9168.2 583,214→639,553（+9.7%），其余 2 站相同；同机位截图一致（多出来的 tris 不在视野内）。

## 1. 资产 `public/data/merged/`（497,155,288 B）

| 项 | 数量 | 字节 |
|---|---:|---:|
| `full-XXX.merged.gltf` | 66 | 1,732,194 |
| `full-XXX.merged.bin` | 66 | 342,009,568 |
| `textures/*`（共享） | 430 | 153,391,861 |
| `manifest.json` | 1 | 21,665 |
| **合计** | 563 files | **497,155,288** |

- 来源：`.tmp/pano-w46/proto-all/`（W46 build-all-merged，W47 FINAL 797d 源上重跑；4,313,466 tris = route 2,363,478 + landmark LOD0 1,949,988）。
- 布局：flat（gltf / bin / `textures/` 同目录），gltf 内 image URI = `textures/<sha>.png`（相对 gltf 目录）；记录 url = `merged/full-XXX.merged.gltf`。
- 注意：URI finalize 后 gltf 从 build-time 2,937,836B 缩到 1,732,194B（JSON 重写成 `textures/...` 相对 URI），`manifest.totals` 已按实际值更新（note 保留 build 数）。
- 历史：`public/data/merged/chunks` 重复目录（拷贝残留）已清掉；`.tmp/pano-w46/proto-all/chunks` 亦清理。

## 2. preview-only world manifests（默认 world.* 不动）

由 `scripts/w48-build-preview-worlds.mjs` 生成：从 default 797d 的 v2/v3/v4 出发，对 full route 66 个 cell 整块替换 `layers.visual` = merged layer、`stats.visualBytes/triangles` 同步、`cell.contentHash=sha16(JSON.stringify(layers))`、`world.contentHash=sha16(JSON.stringify(routes))`。其余字段（collision/nav/gameplay/audio/hlod、attractions、walkableUnion、spatial、interiors...）**逐字节沿用 default**。

| 文件 | 字节 | contentHash |
|---|---:|---|
| `world.v2.merged.json` | 558,025 | 7ebc504f8f600977 |
| `world.v3.merged.json` | 934,143 | 7ebc504f8f600977 |
| `world.v4.merged.json` | 934,143 | 7ebc504f8f600977 |
| `world.v2.merged.meta.json` | — | 元数据（previewOnly/sourceWorld/mergedContentHash） |

`?merged=1` 时 app 读 `./data/world.v2.merged.json` + `./data/world.v3.merged.json`（attractionRegistry；attractionsHash 仍 4c1fafef，未变）。

## 3. app seam（pano-p1-runtime + world-unify）

- `worldDatabase.ts`（2e9da602…）：`?merged=1` → `world.v2.json` → `world.v2.merged.json` 替换（不改默认）。
- `app.ts`（b1f8af93…）：`mergedWorldRequested`；`computeMergedStations` 全 26；`loadAttractionRegistry(world.v3.merged.json)`；daimiao gate 按 merged（collision ready → gate ready，lod0/lod1 显示 'merged'）；首页「融合世界预览」链接；标题「数游泰山 · 融合世界预览」；preview 内链接回默认世界并保留 quality。
- `routeRuntime.ts`（eeafb8ce…）：merged route → layerTimeoutMs 180s（`?layerTimeoutMs=` 可调 ≥60000）、maxVisualBytes 512MB / maxTotalBytes 768MB。
- `streamerLoaders.ts`（70f6cec1…）：merged record → pluginExtension 按 URL 扩展名（.gltf/.glb）、关 page-relative preprocess。
- main.ts（9ba51939…）：首页链接；app.ts b1f8af930114bc6b。

## 4. 验证

### 4.1 结构验证（`scripts/validate-w48-merged-preview.mjs` → `evidence/pano-w48/preview-validation.json`）PASS

- default 未动：v2 sha c8f479e9d193eb41、v3 f5a7a735ba0b19ce、v4 52f5e3b2b56c836e；default contentHash 797d。
- 3 份 preview contentHash == sha16(routes) == 7ebc504f8f600977；top-level 除 contentHash 全等于 default。
- full 66/66：`layers.visual.merged===true`、1 record（merged）、url `merged/<cell>.merged.gltf`、bytes==实际文件、sha256==文件 sha16、bin bytes/sha 对、triangles/stats 对、cell contentHash 对。
- collision/navigation/gameplay/audio/hlod 逐 cell JSON 与 default 相等；其余 cell 字段除 visual/stats.visualBytes/stats.triangles/contentHash 外无漂移；非 full routes 未变。
- 合计：4,313,466 tris；visualBytes 1,732,194；textures 430/153,391,861 B。

### 4.2 `?merged=1` URL e2e（`evidence/pano-w48/e2e-merged-url.json`）

boot：ready ~11s（10.9 / 11.8s），`mergedStations=26`，daimiao gate ready（merged），0 errors。

| site | enTri | baseline | delta | loadMs | loadedVisual | loadedCollision | walk |
|---|---:|---:|---:|---:|---|---|---|
| 1892.6 | 605,865 | 489,720 | +116,145 | 9,613 | [] | guandimiao,hongmengong,yitianmen | 54 ticks, 0 ungrounded, 0 fall, 0 stuck |
| 3153.4 | 435,405 | 435,405 | 0 | 7,941 | [] | doumugong | 同上 |
| 3656.7 | 559,487 | 559,487 | 0 | 10,767 | [] | jingshiyu | 同上 |
| 9168.2 | 639,553 | 583,214 | +56,339 | 13,025 | [] | bixiaci,tangmoya | 同上 |

- `loadedVisual=[]`（merged 站不再由 siteStream 载 LOD0）· `loadedCollision` 保留（union/landmark collision 照旧）。
- 截图 parity vs baseline（固定 time 10:00 + clear）：meanAbs **0.1 / 0.23 / 0.0 / 0.0**；>8 像素 0.44% / 0.68% / 0% / 0%。
- walk：4 站 simulate(0.9s) 均 54 grounded ticks、0 ungrounded、0 fallRespawns、0 stuck，endS 同 baseline。
- 另有 `e2e-route-intercept.json`（pre-seam route 拦截版，数值相同）与 `merged-preview-e2e.json`（world-unify 终版 **17/17** checks：按 cell 等 `streamer.visualLoaded` 出现 full-009/015/018/061 后才截图与 simulate，waitMs 4.5–6.2s；walk 全部 grounded/0 fall/0 stuck；default 入口 797d + mergedStations 0）。

### 4.3 默认入口未变（`default-vs-merged.json`）

| 入口 | worldHash | mergedStations | title |
|---|---|---:|---|
| 无参数 `?quality=standard` | 797d387c5b8c8114 | 0 | 数游泰山 · 泰山御道 · 一日登顶 |
| `?quality=standard&merged=1` | 7ebc504f8f600977 | 26 | 数游泰山 · 融合世界预览 |

## 5. 代价 / 观察（quality-first）

1. **LOD0 常驻**：merged chunk 含 cell 内所有 landmark LOD0 → 不再按距离用 LOD1。1892.6 的 +116,145 主要来自 guandimiao LOD0（117,954 tris；baseline 在 ~215m 外只用 ~2.2k 的 LOD1）；9168.2 的 +56,339 来自 full-063 里前方的 wuyueduzun/yuhuangding LOD0。3153.4 / 3656.7 与 baseline 一致。截图同机位一致 → 多出的 tris 在视野外。
2. **加载**：外链共享贴图（每 chunk 最多 166 张 / 75.7MB）→ 首次 teleport 6–13s（本次；高负载时曾测 22s）。routeRuntime 已为 merged route 抬 `layerTimeoutMs=180s` / budgets 512MB/768MB。
3. 全 66 一次加载不可取（W46：35.2s / 3.3GB heap / 72.9fps）→ 仍按 s-window 逐 chunk 流式；preview 沿默认 streaming。

## 6. 未做 / 局限（preview 边界）

- preview-only：不改默认 world.*、world-src、nav/derived（`validate-world` 因 derived 仍绑 797d 的失败已接受）；不 commit。
- collision 沿用 union（与 default 同一份）；collider=visual 未做（W46 raw 有 void）。
- terrain / cityStreet / streetC / 古松 / interiors 未并入 merged；仍走 default world-base / 原 runtime。
- 无 landmark LOD1/HLOD（merged 常驻 LOD0）；PWA 未接预览入口。
- 若未来正式切默认：需重绑 contentHash（7ebc…）、derived/nav/gates、PWA chapters，并评估 LOD 策略与贴图压缩/图集。

## 7. 文件 & 复现

- 证据：`evidence/pano-w48/`（README · preview-validation.json · e2e-merged-url.json · e2e-route-intercept.json · default-vs-merged.json · shots/ · scripts/）。
- 脚本：`scripts/w48-build-preview-worlds.mjs` · `scripts/validate-w48-merged-preview.mjs`；`.tmp/pano-w48/probe-w48-{url,preview,default-vs-merged}.mjs`。
- 复现：`node scripts\w48-build-preview-worlds.mjs` → `node scripts\validate-w48-merged-preview.mjs` → 打开 `http://127.0.0.1:4180/?merged=1&quality=standard`。
## 8. W49 rebind（2026-12-22 09:00）

W49 FINAL（4 站 site-first 重构 + 全链重绑）后：world **5624209596a5c45c**（v2 c56941296e983ab3 · v3 f3af2dcadf187844 · v4 98b60adc36179822 · attrHash d98769c232e3c1de · union 4c20004713c364c4）→ 重建 merged all-66 + preview：**357eb370b05eadd3**。

- preview worlds：v2 558,142B · v3 934,218B · v4 934,218B。
- assets：gltf 66=1,753,668B · bin 66=352,516,528B · textures 430=153,391,861B · manifest 16,335B → **507,678,392B**；4,320,597 tris（W49 站点移位后 +7,131）。manifest.totals 已按实际 on-disk 修正（build-time 2,971,910 → 存 buildTimeTotals）；meta attrHash 改 d98769c232e3c1de。
- validator：`preview-validation-w49-5624.json`（09:00 PASS）；e2e `merged-preview-e2e.json` 26/26（world-unify）。
- 我 W49 的 `?merged=1` 4 站 URL e2e（`e2e-merged-url-w49.json`）：0 errors；walk 全 54 grounded/0 fall/0 stuck；enTri 1892.6 605,865 · 3153.4 437,484 · 3656.7 559,487 · 9168.2 643,583（doumugong/bixiaci 移位后较 W48 有变）；boot 55s / teleport 38–119s（本轮机器忙，非性能结论）。
- ⚠️ **09:02:45 default 又变为 e9953c3ad1f1eed3（W49 P1 channel WIP）** → preview 357eb（基于 5624）与 default 不一致：09:07 validator FAIL 12（walkableUnion top-level + street/stairs routes）。等 P1 freeze 后需 rebuild merged preview，本节待更新。
- 上文 §1–§4 的 797d / 7ebc / 4,313,466 数字为 W48 首版（W47 FINAL 797d）时点快照。
 
 
 ## 9. W49 P1 FINAL rebind（2026-12-22 · 01:36Z）
 
 W49 P1 FINAL world **d4d2645805275576**（v2 6ba8e85f8ae9f742 · v3 65d3d15a60f8ddbd · v4 0a0adece34b83015 · attr ee80ee8629b35d0b · attrHash f0ac20ac1a585f5d · union b4e808095d0ce5b3）→ 重建 merged all-66 + preview：**06ffb8cc48ec7997**。
 
 - preview worlds：v2 558,260 B · v3 934,171 B · v4 934,171 B；4,327,281 tris；assets gltf 1,827,148 + bin 367,929,952 + textures 153,391,861（430）+ manifest 21,701 = **523,170,662 B**。
 - validator：`evidence/pano-w48/preview-validation.json` PASS（动态 hash 校验）；`merged-preview-e2e.json` **26/26 PASS**（defaultHash d4d26458 / mergedHash 06ffb8cc）；W37 interiors 180/180、W31 spatial-assembly 88/88 同 world。
 - `w48-build-preview-worlds.mjs` / `validate-w48-merged-preview.mjs` 改为动态读取当前 default world hash / manifest totals（不再写死 5624 / 357eb）。
- 上文 §8 的 5624 / 357eb 为 W49 P0 FINAL 时点快照（已被本节取代）。
 
 ## 10. W49 P1b FINAL rebind（2026-12-22 · 02:05Z）
 
 W49 P1b FINAL world **2933e1e9751910ba**（v2 1465f345f51f7eb3 · v3 d23e93b0c5e1394a · v4 6633d7cce6fa0b20 · attr ec96a64752a67501 · attrHash fce248130a950738 · union 031637341e804f5e · interiors 2d00039554336e45）→ merged preview **c6a6aaf899af0ae1**（4,327,281 tris；523,170,680 B）。
 
 - `preview-validation.json` PASS · `merged-preview-e2e.json` 26/26 · W37 static 182/182 · W37 e2e 180/180 · W31 88/88 · W32 9/9 · W26 conflicts 0。
 - `dist` 重建后为 2933e1e9 / c6a6aaf8；pwa-chapters worldHash 2933e1e9（sha 42637ce4）。
- 上文 §9 的 d4d26458 / 06ffb8cc 为 P1a 时点快照（已被本节取代）。
 
## 11. W49 P1c FINAL rebind（2026-12-22 · 10:40Z）

W49 P1c FINAL world **4997064cd74b8e0d**（v2 e3bb50e0d4cd0036 · v3 bba552e5321ef8f7 · v4 01b2e7c389b3f044 · attr c98e5c6a0d08f964 · attrHash ad9e1925a84a9366 · union 0a86a610cf984450 · interiors 2d00039554336e45）→ merged preview **31c134cb4cda8e5c**（4,327,281 tris）。

- P1c 修 b6 camera collision @ stairs s8746.71：shengxianfang shell carve 535 tris；全链重烘。
- `preview-validation.json` PASS · `merged-preview-e2e.json` 26/26（defaultHash 4997064c / mergedHash 31c134cb）· W37 static 182/182 · W37 e2e 180/180 · W31 88/88 · W32 9/9 · W26 conflicts 0 · spatial 22/22 · W44 6/6。
- pwa-chapters worldHash 4997064c（sha 48b417f0）· dist 重建后 world 4997064c / merged 31c134cb。
- 上文 §10 的 2933e1e9 / c6a6aaf8 为 P1b 时点快照（已被本节取代）。
- **world-merge-study 复验**：`scripts/validate-w48-merged-preview.mjs` 重跑 PASS（topDiff []）；preview worlds v2 558,274B · v3 934,183B · v4 934,183B；assets gltf 1,827,148 + bin 367,929,952 + textures 153,391,861 + manifest 16,535 = **523,165,496B**；`?merged=1` 4 站 URL e2e（`e2e-merged-url-w49p1c.json`）0 errors、walk 全部 54 grounded/0 fall/0 stuck；enTri 606,216 / 437,484 / 559,506 / 645,170；boot 55s / teleport 77–96s（本轮机器忙，非性能结论）；`default-vs-merged-w49p1c.json` default 4997064c · mergedStations 0 → merged 31c134cb · 26；截图 `shots/w49p1c-url-*.png`。
