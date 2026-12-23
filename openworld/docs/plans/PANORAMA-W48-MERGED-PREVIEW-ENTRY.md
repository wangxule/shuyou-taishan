# W48 · `?merged=1` 融合世界预览入口（app 侧）

> 2026-12-22 · owner pano-p1-runtime（app 侧）· 协作 world-merge-study（merged world）+ world-unify（worldDatabase seam）
> 相关：`docs/plans/PANORAMA-W48-MERGED-PREVIEW.md`（world-merge-study 主报告）· `evidence/pano-w48/merged-preview-e2e.json`

## 0. 目标

- 用户可看 W46 全量 merged 世界；**默认世界完全不动**（world.v2.json / world.v3.json 仍为 797d387c5b8c8114）。
- 独立入口：**`?merged=1`**；首页 start-links 加「融合世界预览」链接，merged 页显示「返回默认世界」。

## 1. 入口行为

| 项 | 默认（无 flag） | `?merged=1` |
|---|---|---|
| world manifest | `./data/world.v2.json` → 797d387c5b8c8114 | `./data/world.v2.merged.json` → **7ebc504f8f600977** |
| attraction registry | `./data/world.v3.json` | `./data/world.v3.merged.json`（attractionsHash 4c1fafef 不变） |
| `siteStream.mergedStations` | 0 | 26（含 daimiao） |
| 标题 | 数游泰山 · 泰山御道 · 一日登顶 | 数游泰山 · 融合世界预览 |
| start-zone-chip | 岱庙正阳门外 · 一日登顶 · 26 站 | … · 融合世界预览 |
| 首页链接 `#merged-preview-link` | 融合世界预览 → `?merged=1` | 返回默认世界 → `?` |
| 所有 route/quality 链接 | 不含 merged | 均保留 `merged=1` |

`?merged=1` 接受 `1|true|on|yes`。`worldDatabase.ts` seam 由 world-unify 加：`?merged=1` 且 url 匹配 world.v2.json → world.v2.merged.json（merged 优先于 union=1；merged world 自带同一 union collision）。

## 2. app 侧改动（本轮）

- `src/game/app.ts` **b1f8af930114bc6b**（342,888 B）：
  - `mergedWorldRequested` 字段 + query 解析；
  - `initPanorama`：`loadAttractionRegistry(mergedWorldRequested ? './data/world.v3.merged.json' : './data/world.v3.json')`；
  - `updateQualityLinks`：zone/mainline/panorama/quality 链接保留 `merged=1`；首页预览链接默认↔merged 文案/href 切换；
  - merged 徽标 + document.title。
- `src/main.ts` **9ba519390a3035da**（8,693 B）：start-links 增加 `<a id="merged-preview-link" href="?merged=1">融合世界预览</a>`。
- 复用上一轮 W46 app 支持（未改）：`app.ts` computeMergedStations / merged 站只跳过 landmarkRuntime.loadAttraction（仍 ensureLandmarkCollision）/ merged daimiao gate；`streamerLoaders.ts` 70f6cec196b99218（merged 按 URL 扩展名 .gltf/.glb）；`routeRuntime.ts` eeafb8ce5a0b9d5d（merged route timeout 180s，?layerTimeoutMs≥60000 可调；budgets 512/768MB）。
- 协作：`src/world/worldDatabase.ts` 2e9da602325866c2（world-unify 加 merged seam）。
- world 侧：`public/data/world.v{2,3,4}.merged.json`（contentHash 7ebc504f8f600977）+ `world.v2.merged.meta.json`；assets `public/data/merged/`（66 gltf+66 bin+430 textures, 497MB）。

## 3. 验证

- **`tests/pano-w48-merged-preview-e2e.mjs` → `evidence/pano-w48/merged-preview-e2e.json`：PASS 26/26**
  - default: ready 11.5s / contentHash 797d / mergedStations 0 / link「融合世界预览」→?merged=1 / title 默认 / 0 errors；
  - merged: ready 9.1s / contentHash 7ebc / mergedStations 26 / title+chip / back link / links keep merged / 0 errors；点 #start-btn → playing；
  - 1892.6：visualLoaded full-009 4.9s；siteStream.loadedVisual=[]（无 duplicate LOD0）；loadedCollision [guandimiao,hongmengong,yitianmen]；landmarkRuntime stations=0；merged lmMeshes 53；walk 0.97m 0 fall；
  - 9168.2：full-061 4.5s；collision [bixiaci,tangmoya]；loadedVisual []；0 errors；
  - 返回默认世界 → 797d / mergedStations 0。
- W24 默认入口回归 e2e **74/74 PASS**（W24-SITE-STREAM-E2E）。
- world-merge-study `?merged=1` URL e2e：26 站 0 errors / loadedVisual=[] / collision 保留 / walk 54 grounded / 截图基线一致（enTri 差异来自 merged LOD0 常驻：1892.6 605,865 vs 489,720；9168.2 639,553 vs 583,214）。
- world-unify `?merged=1` e2e 17/17 + preview-validation PASS + tsc --noEmit 0；default world.* 未变。

## 4. 已知限制

- merged 用 66 个外链贴图 `.gltf`（498MB），首次 chunk 视觉加载要等 5–25s（dev 实测 4.5–5.8s）；teleport 后需等 `state().streaming.visualLoaded` 含目标 cell。
- merged world contentHash 7ebc 与默认 797d 不同 → 旧存档会提示 worldVersion 变更（预览入口预期）。
- merged 站 `siteStream.loadedVisual` 为空是设计（LOD0 由 merged chunk 提供）；`landmarkRuntime.debugView().stations` 为 0。
- 全量 merged 下 guandimiao/wuyueduzun/yuhuangding 等相邻站 LOD0 也常驻 → 超集 enTri 大于 baseline（world-merge-study 报告）。

## 5. W49 P1c FINAL rebind（2026-12-22）

- 当前世界：**4997064cd74b8e0d** · merged preview **31c134cb4cda8e5c**（P1a d4d26458 / P1b 2933e1e9 均已被取代）。
- `?merged=1` e2e 在 4997064c 上重跑 **26/26 PASS**（`evidence/pano-w48/merged-preview-e2e.json`）。
- 另见 `docs/plans/PANORAMA-W49-P1-RUNTIME-REBIND.md`（W24 landings 重生成 · W26/W28 重绑）。
