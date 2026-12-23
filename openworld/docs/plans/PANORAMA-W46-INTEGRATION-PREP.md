# PANORAMA W46 · 接入准备（merged record / app per-cell skip / 4→66）

> task-163 续 · owner world-merge-study · 2026-12-21 20:15 · 等 W47 final 后执行
> 主报告：`docs/plans/PANORAMA-W46-STATIC-MERGE-ADOPTION.md` · 证据：`evidence/pano-w46/`（含 `integration/`）

## 0. 当前状态

- W47 仍在收尾：20:12 已落 lod1/hlod carve（attractionsHash `4c1fafefb2bf40aa`）+ terrain-cap（s3656.7）；world contentHash 仍 **4c379caa9a1961fb**，v4 sha `6840b4b97981185e`，attr `df1b05c010d4744a`。**W46 的 merged build 要在 W47 final 后重跑**（`build-all-merged.mjs` 8.3 s）。
- 现有 merged 产物（proto-all 498.34 MB）是基于 post-step1 carve（attr 3fa3cd7a）的；LOD0 源在此后没变（lod1/hlod/terrain cap 不影响 merged 的 LOD0 输入），但最终 hash 要重绑。
- lead 方向：**merged record per chunk 取代 full visual records；app per-cell skip siteStream/landmark LOD0 重复；先 4 代表 chunk → 66；collider 继续 union；ground-only fusion 稍后**。已联系 pano-p1-runtime 确认 app 侧分工。
- 本轮新增：`evidence/pano-w46/integration/merged-records.json`（66 cell 的 merged layer + record 载荷）、`pilot4-dryrun-world-preview.json`、`w46-merged-apply.mjs`（apply 助手，dry-run 过：pilot-4 → contentHash `5e1839c9f303201e`，从 4c379caa 起算、待 final 重算）。

## 1. merged record 数据格式（world writer 要写的东西）

资产布局（目标）：`public/data/merged/full-XXX.merged.gltf` + `.bin` + `textures/`（430 张共享贴图 153.39 MB，全部同目录；由 `.tmp/pano-w46/proto-all/` 平铺目录直接拷贝）。总 498.34 MB。

每 full cell 的 `layers.visual` 整块替换为：

```json
{
  "format": "glb",
  "merged": true,
  "bytes": 234253,                 // = record.bytes = .gltf 文件实际字节（validate-world readAsset 要求）
  "triangles": 228427,
  "records": [{
    "schemaVersion": "gltf2", "triangles": 228427,
    "url": "merged/full-009.merged.gltf", "bytes": 234253, "sha256": "6c5d131b80e3beba",
    "merged": true, "materials": 87, "textures": 166, "prims": 336,
    "binUrl": "merged/full-009.merged.bin", "binBytes": 14521152, "binSha256": "5201b38debc6b9e5"
  }],
  "artSet": "w46-merged", "materials": 87, "textures": 166, "steps": 61,
  "provenance": { "schemaVersion": "w46-merged-1", ... }
}
```

同时：`cell.stats.visualBytes = layer.bytes` · `cell.stats.triangles = layer.triangles` · `cell.contentHash = sha16(JSON.stringify(cell.layers))` · `world.contentHash = sha16(JSON.stringify(world.routes))`。

**validate-world 约束（已读源码核对）**：
- `readAsset(rec)`：`rec.bytes == stat(url).size`、`rec.sha256 == sha16(file)`（我们只为 `.gltf` 建 record，`.bin`/贴图 用扁平字段不参与 readAsset）。
- `layer.bytes == sum(records.bytes)`；`stats.visualBytes == layer.bytes`、`stats.triangles == layer.triangles`。
- `cell.contentHash == sha16(JSON.stringify(cell.layers))`；`world.contentHash == sha16(JSON.stringify(routes))`。
- `full-000`（岱庙）：现在 visual=null（courtyard delegated）。merged 后 visual 非 null → `courtyardVisualDelegated=false`、W39 `layerCounts.visual.nonNull=80 / delegated=0` → W39 audit / 相关单测要同步改口径（可接受，但不是“零改动”）。
- `world.visualSource` / `w23StairsVisual` / `w33SlopeVisual` / `w44Shoulder` 等全局聚合仍指旧资产：本轮不动（可选后续重算）；`pwa-chapters` 必须重生成（新资产 + 体积）。
- `cell.layers.hlod` 原样保留（hlod loader 默认隐藏；merged LOD0 常驻后 HLOD fallback 不需要）。

## 2. apply 步骤（W47 final 后）

```powershell
# 1) 重 build（W47 final 的 world/attractions/LOD0 上）
node --max-old-space-size=12288 .tmp\pano-w46\build-all-merged.mjs
node .tmp\pano-w46\finalize-all-layout.mjs     # 把 chunks/*.gltf|.bin 移到 proto-all 根 + 恢复 textures/ 相对 URI（见脚本）
# 2) 资产入库（world-unify 或授权后）: 拷 .tmp/pano-w46/proto-all -> public/data/merged/
# 3) merged records 重生成，apply 到 world（pilot-4 or all）
node .tmp\pano-w46\gen-merged-records.mjs
node .tmp\pano-w46\integration\w46-merged-apply.mjs --world <world.v4.json> --records ...\merged-records.json --cells full-009,full-015,full-018,full-061 --out <tmp world>
# 4) world-unify 的 build-world-v4 / rebind（v2/v3 投影、derived、gates）
# 5) validate-world v4/v3/v2, spatialAssembly, W31 e2e, W44, W47, pwa-chapters
```

pilot-4 = **full-009（s1892.6）· full-015（s3153.4）· full-018（s3656.7）· full-061（bixiaci / W44 hairpin-guard 3-col）**；每个 cell 的 landmarkIds 见 merged-records.json。

## 3. app per-cell skip（给 pano-p1-runtime 的清单；待确认谁改）

判定：`cell.layers.visual?.merged === true`（或 records[0].merged）。station → cell：`cellAtS(attraction.s)`。merged cell 的 landmark LOD0 已在 chunk 内（build 时按 station s 归 cell），因此不能再用 siteStream 加载同一 station。

| 位置 | 改动 | 备注 |
|---|---|---|
| `src/world/streamerLoaders.ts` around 62 | merged record：`pluginExtension: '.gltf'`；**不要** `resolvePageRelativeUrls` preprocess（否则 `textures/x.png` 被 `new URL(u, baseURI)` 解析成 root/textures → 404；pilot 用 embedded .glb 规避） | 非 merged 保持原逻辑 |
| `app.ts` initPanorama（约 5388） | 建 `mergedStations: Set<string>`（遍历 full cells merged → 该 cell 内 attractions） | 或每次动态判 |
| `tickSiteStream()`（约 5598） | `stations = registry.list().filter(a=>!mergedStations.has(a.stationId))...` → 不进入 desired/missing | merged 站永不 load |
| `loadSiteRuntime()` / `ensureSiteLoaded()`（约 5620/5648） | 若 merged → immediate return（不加 resident，不 loadAttraction，不 ensureLandmarkCollision） | 兜底 |
| `preloadPanoramaLandmark()`（约 5429） | daimiao 是 merged → skip loadAttraction | |
| `awaitEntryVistaLandmarkGate()`（约 5447） | merged daimiao：`entryVistaLandmarkGateReady=true`（LOD0 由 merged chunk 提供；collision 由 union） | 否则 gate 永 false → begin() 等 gate |
| `tourEnterStation()`（约 5731） | merged station：跳过 ensureSiteLoaded 的加载（仍可 teleport + tour.setExternalCamera） | tour 仍用 merged chunk 的 LOD0 |
| `landmarkCollisionView()` / siteStreamDebug | merged 站 loadedVisual=0、loadedCollision=0（union 已有 collider） | 相关 e2e 断言需适配 |
| W39 layerCounts / sixLayer | full-000 visual 非 null → delegated 0；level counts 80 | 单测/audit 改口径 |
| `worldStreamer` / e2e | visual 层负载变大（90MB/chunk；009 228k tris），W31 e2e 的 `full66.unionDocsCovered` / 时间阈值可能受影响 | P1 复跑 |

pilot A/B 里我们验证过：`app.siteRuntimeRequested=false` + unload siteStream resident → 视觉/性能与 baseline 一致（enTri 489k→492k，fps 119.9 相同）→ 说明 per-cell skip 就是等效做法。

## 4. 4 → 66 里程碑

1. **P1（4 代表）**：W47 final → rebuild all66 → records → app per-cell skip → 4 cell merged → 跑 validate-world + W31 e2e + W47 三处 screenshot A/B + 走测（simulate forward/back）。
2. **P2（66）**：apply all → 全链 gate + W41 重绑 → 多站点（0/1850/3000/5000/7000/8500/9500/9880）enTri/heap/fps/load + 截图。
3. **P3**：ground-only fusion collider；cityStreet/streetC 并入；PWA chapters；多站点 polish。

## 5. 待确认 / 风险

- pano-p1-runtime 尚未回分工；如果由我做 app 改动，我会：加 helper + 3 处 skip + streamerLoaders merged 分支；加单测；跑 `npm run typecheck` + W31 e2e（只读后报结果）。
- 全 66 merged 的 enTri：pilot 在 1892.6 处持平（baseline 已载 2 个 LOD0）；**其它站点** baseline 可能没载 LOD0（原按 60m 距离）→ merged 后 LOD0 常驻 → enTri 可能上升，需要 P2 实测（W45 baseline 10 站点 enTri median 260k；full 66 merged 总量 4.31M；window 内 ~3 chunk ≈ 300–600k）。
- texture URL：merged `.gltf` 的贴图 require preprocess off；若改 app 不便，可走 embedded GLB（009：90.4MB）但全 66 体积会膨胀（贴图重复）→ 不推荐。
- PWA precache：498MB 资产 → pwa-chapters 必须重写/分章（不要全 precache）。
- 回退：保留当前 world 快照；`merged` 标记可逐 cell 回退。

## 3.1 per-cell skip 的坑（读码补充，20:18）

- **不要整体跳过 merged station 的 landmark collision**：`app.ts:5502 assertCourtyardGround()` 在 full 启动时要求 `landmarkCollisions.get('daimiao')` ready（`daimiaoCollisionState()` 只看 `landmarkCollisions`，不看 union）。若 daimiao merged 且 siteStream 完全跳过 → boot 抛 `岱庙地坪碰撞未加载`。→ merged station 应仍 `ensureLandmarkCollision(stationId)`（collision 侧本轮保持 union+landmark 现状），**只 skip `landmarkRuntime.loadAttraction(attr)`（visual LOD0/LOD1/HLOD）**。
- 因此 `loadSiteRuntime` 建议改为：先 await `ensureLandmarkCollision`；若 merged → 不 loadAttraction，直接记成功（siteStreamLoads++ / failed.delete）。`siteStreamDebug().loadedVisual` 会不含 merged 站（预期），`loadedCollision` 仍含。
- `awaitEntryVistaLandmarkGate`：`view`（landmarkRuntime debugView）对 merged daimiao 为 absent → 原公式 `lod0/lod1==='ready'` 为 false → `entryVistaLandmarkGateReady=false`，`begin()` 会再等一次 gate 但不会死等（直接继续）——应改成：merged daimiao 且 `daimiaoCollisionState().ready` → gate ready（LOD0 由 merged chunk 提供）。`entryVistaLandmarkGateView` 的 lod0/lod1 字段可填 'merged' 或 'ready'（注意 e2e 断言）。
- `preloadPanoramaLandmark()` 对 merged daimiao skip loadAttraction（否则又载一份 LOD0）。
- `tourEnterStation` → `ensureSiteLoaded` → `loadSiteRuntime`（仍走 collision，不 loadAttraction）；tour 镜头可照常用 merged chunk 的 LOD0。`landmarkRuntime.setActiveStation` 可保留。
- e2e 断言要改：`siteStream().loadedVisual` 不再含 merged 站；W39 `layerCounts.visual`（full-000 delegated→nonNull 80）；W31 `full66.unionDocsCovered` 仍看 collision 文档（不变），但 visual 加载耗时/字节变了。
- 若 pilot-4 不含 full-000（推荐：009/015/018/061），daimiao 仍走原 siteStream → boot 不受影响，只有 4 个站走 merged。全 66 时才需处理 daimiao merged gate。

## 6. 20:17 更新（当前 world 797d387c）

- world 20:16 由 W47 再改：contentHash **797d387c5b8c8114** · v4 **52f5e3b2b56c836e** · v3 **f5a7a735ba0b19ce** · v2 **c8f479e9d193eb41** · attr **4c1fafefb2bf40aa** / attractions **14b43e27bb07f958**；union 未变 **58aed72b75d9fc0d**（C6870A33）。
- 已在 797d387c 上重跑 build-all-merged：totals 完全相同 **4,313,466 tris / 498,339,265 B / 430 textures**；merged-records + pilot4 dryrun **contentHash a1215e71f1f0362d**（old 797d387c）。
- inalize-all-layout.mjs 已固化（挪平 chunks→proto-all 根 + 贴图 URI 	extures/...）。
- 若 world 再变：重跑 build-all（8.3s）+ finalize + gen-merged-records 即可（只依赖 full visual records + LOD0；W47 的 lod1/hlod/terrain 改动不影响本 build 输入）。
