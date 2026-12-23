# PANORAMA W46 · 大静态融合世界：A/B 试点 + 全量接入方案

> task-163 · owner **world-merge-study** · 2026-12-21 · world **4c379caa9a1961fb**（W47 step-1 visual carve 后）
> 证据：`evidence/pano-w46/` · W45 feasibility：`docs/plans/PANORAMA-W45-STATIC-MERGE-FEASIBILITY.md` · W47：`docs/plans/PANORAMA-W47-CLIPPING-DIAGNOSIS.md`

## 0. 结论（先看这里）

用户否决了 W45 的「不做 single merged world」判断（截图穿模；「哪怕 420M 也要先保证效果」）。W46 改走 **66-chunk merged static world 作为运行时默认** 的路线，本轮完成：

1. **材质保留的 merged chunk 构建** 已跑通：full-009 pilot 228,427 tris · 87 materials · 166 textures · 336 prims · embedded GLB **90.42 MB**（或 .gltf+bin+共享贴图 90.58 MB）。
2. **in-app A/B 试点**（真实 app，route-interception 把 full-009 的 visual 换成 merged chunk，关掉 siteStream 的 LOD0 重复）：同机位 s=1892.6 渲染与 baseline **一致**（场景区 mean abs diff 0.28/255，>8 diff 仅 0.98%）；**meshes 892→733 · materials 185→129 · textures 325→205 · steady fps 119.9→119.9 · teleport→visual 3.98→4.89 s · heap 197→345 vs 202→315 MB · 0 errors**。
3. **全量 66 chunk 材质合并 build** 已跑完：**4,313,466 tris · 344.95 MB 几何 + 153.39 MB 去重共享贴图（430 张）= 498.34 MB（475.2 MiB）**；66 chunk 构建 8.3 s。
4. **collider=visual pilot**（post-carve merged visual 的 corridor trimesh 23,599 tris / 14 proxies 替换 union 3-col ramp）做了静态验证：center blocked 0→0、±2.5m top-ground mean −1.089→+0.127（gap 修好）；**但 centerline void 2/116、drop>1m 8/116**（视觉 deck 有拼缝、台阶几何）→ **暂不 adopt**，需先做「融合地面层」派生（见 §5）。

**下一步（全量接入）**：把 merged 记录写进 world（writer=world-unify）+ app 按 merged cell 关 siteStream/LOD0 重复加载 → 先 4 个代表 chunk → 全 66；collider 先用 union（视觉 merged 已经是同源顶点），ground collider 融合层作为后续。详见 §6。

**世界快照**：`4c379caa9a1961fb`（W47 step-1 visual carve：20 landmark LOD0 裁 13,745 tris；v4 `7d5a3eb95cc974d0` · v3 `50351566c02bc9f9` · attractions `6f108af7c72d66f8` / attrHash `3fa3cd7a9b0cb2f1` · profile `2ad6f730da7c47ac`）。W47 仍待修 s3656 bench / lod1 / hlod；world 之后还会变。

## 1. 为什么是 W46（用户反馈 → 路线切换）

- W47 根因（world-unify）：三处 collider 都空（可走），是 **visual LOD0 压走廊**（W8 corridor carve 只做 collision 没做 visual）：s1892.6 = hongmengong + yitianmen 的 StoneLions/AncientTrees/Nanchuantang/EastCourtGate/Paving/Steps/walls；s3153.4 = doumugong South_Chuantang；s3656.7 = W9 bench-jingshiyu 岩板 + cz-0 zone。
- W47 step-1 已 carve 20 个 landmark LOD0 共 13,745 tris（yitianmen 122 / hongmengong 321 / doumugong 2083 / …）→ 4c379caa 的 s1892.6 走廊已清（baseline 截图也不再是红墙堵路）。
- 用户要求「哪怕 420M，也要先保证效果」→ 不再以“体积/预算”为由否决合并；W46 把 W45 的 66-chunk 原型做成 **保留材质、可被 app 载入、visual 与 collision 可同源** 的运行时默认方案。

## 2. Pilot：full-009 material-preserved merged chunk

### 2.1 构建

- **源（4c379caa，post-carve）**：full-009 visual records 3 个 GLB（w23-paving ×2 + v4/corridor/w23stair_000，23,598 tris）+ 该 cell 的 landmark LOD0 2 个（yitianmen 29,980 tris + hongmengong 174,849 tris）→ 228,427 tris。
- **工具**：`@gltf-transform/core` NodeIO + `mergeDocuments` → coalesce scenes → `unpartition()` → `dedup()`（贴图 217→166，材质 110→87）→ 贴图按 sha256(内容) 命名写入共享 `textures/`（166 张 / 75,659,895 B）→ 写 `.gltf + .bin`（398,785 + 14,521,152 B）与 embedded `.glb`（90,421,220 B）。
- 产物：`.tmp/pano-w46/proto-pilot/full-009.merged.{gltf,bin,glb}` + `textures/`。构建 0.5 s。
- 结果：**228,427 tris · 399,950 verts · 336 prims · 337 meshes · 87 materials · 166 textures**。
- viewer 实测加载：**1.44–1.88 s**（standalone Babylon 9，right-handed），heap ~146 MB。

### 2.2 in-app A/B（真实 app，不改 public/src）

`probe-app-ab.mjs`（Playwright）：
1. baseline：`?quality=standard` 正常启动 → `startForTest()` → teleportAtS(1892.6) → ensureCoverage → setView(yaw,−0.03) → 等 full-009 visualLoaded → 截图。
2. merged：`page.route('**/data/world.v2.json*')` 把 full-009 的 `layers.visual.records` 换成一个 merged record（url → `.tmp/pano-w46/proto-pilot/full-009.merged.glb`，triangles=228,427，bytes=90,421,220；`contentHash = sha16(JSON.stringify(routes))` 重算，否则 boot 报 contentHash mismatch）；启动后在页面里 `app.siteRuntimeRequested=false` + unload siteStream 已载 LOD0（否则 hongmengong/yitianmen LOD0 会被 siteStream 再加载一次 → 重复）；其余同 baseline。
3. 相机与 baseline 完全一致：pos (−246.52, 243.36, −1774.65)，fov 1.18，pitch −0.03（app 实测 camera 值）。

| 指标（s=1892.6，1280×800，headless Chrome） | baseline | merged | delta |
|---|---:|---:|---:|
| enabled+visible tris | 489,120 | 492,435 | +3,315 |
| scene meshes | 892 | 733 | −159 |
| materials | 185 | 129 | −56 |
| textures | 325 | 205 | −120 |
| teleport → full-009 visual ready | 3,984 ms | 4,887 ms | +903 ms |
| heap before → after | 197 → 345 MB | 202 → 315 MB | after −30 MB |
| steady fps（2.6s 窗口） | 119.9 | 119.9 | 0 |
| console/page errors | 0 | 0 | — |

**截图一致性**：场景区（去 HUD：x 335..1275, y 115..610）mean abs diff **0.28/255**，>8 diff **0.98%**，>24 diff **0.37%**（两次独立运行 08:04/08:05 光照略有差别）→ 同机位视觉一致。
→ merged chunk 可无缝替换当前 full-009 的 visual 流（含 LOD0）；且 meshes/materials/textures 更少（因为 2 个 LOD0 + 3 个 visual GLB 合成 1 个 chunk）。

**注意**：merged 模式下 siteStream 被整体关闭（`siteRuntimeRequested=false`）；这是 pilot 的简化。正式接入需 per-cell 判定（见 §6）。

## 3. 全量 66 chunk 材质合并 build

`build-all-merged.mjs`：对 66 个 full cell 逐一 merge（cell 的 visual records + 按 station s 归属的 landmark LOD0；scenes coalesce、unpartition、dedup；贴图按 sha256 内容共享），输出 `.tmp/pano-w46/proto-all/chunks/full-XXX.merged.gltf|.bin` + `textures/`（430 张）+ `manifest.json`。

| 项 | 数值 |
|---|---:|
| chunks | 66 |
| tris | **4,313,466**（= route 2,363,478 + LOD0 1,949,988，与 manifest 完全相等） |
| gltf JSON | 2,937,836 B |
| .bin 几何 | 342,009,568 B |
| 去重共享贴图 | 430 张 / 153,391,861 B |
| **合计** | **498,339,265 B（475.2 MiB）** |
| 构建耗时 | 8.3 s |
| top chunk | full-037 236,404 tris / 20.66 MB；full-009 228,427 / 14.92 MB；full-061 228,112 / 14.25 MB；full-038 223,314 / 18.92 MB；full-019 206,729 / 17.34 MB |

**与 W45 对比**：W45 geometry-only 调色板 66 chunk = 419.9 MB / 4.65M tris（含 terrain）；W46 材质保留版 = **498.3 MB / 4.31M tris**（不含 terrain/cityStreet/streetC）。也就是「420M」量级 → **475 MiB** 就能有真材质（贴图去重后只 153 MB）；用户「哪怕 420M」的预算可以装下。

**全 66 一次性加载 benchmark**（standalone viewer 一次 load 66 个 merged gltf，非 streaming）：loaded 66/66 · **load 35,197 ms** · 4,313,466 tris · 7,732,534 verts · **2,221 meshes** · 967 materials · scene.textures 1,774（共享 430）· activeMeshes 1,870 · **heap 3.31 GB** · steady **72.9 fps**（p50 16.6 / p95 16.8 ms）。→ **不能一次性全载**：35s / 3.3GB / 73fps。必须沿用现有 s-window streaming 逐 chunk 载（pilot：90MB → teleport→visual 4.9s，heap +113MB）。另：merged chunk 的 mesh 数偏多（009: 337 meshes；66 chunk: 2,221），如需降 draw call 可做“同材质合并/实例化”优化。

**未并入本 build**：terrain（建议保留 world-base：215k tris 常驻，不能按 s 切 → W45 的拼布洞）；W4 city-street（3 chunk）；W18 street-C mainline（3 chunk）；古松 15 株；6 个 interiors；HLOD。见 §6 的全量接入。

## 4. 「visual+collision 同源」pilot

### 4.1 候选

post-carve 的 merged visual 里，**|lat| ≤ 6.5 的三角形恰好 = 23,599 tris 的 route deck**（landmark 已被 carve 到 6.5m 外）→ 用它们生成 14 个 trimesh ground proxies（≤1,800 tris/proxy），替换 union 009 的 3-col route-ground ramp；其余 52 个 union proxies（terrain / landmark / streetc）保留。
- 候选：`.tmp/pano-w46/proto-pilot/collision/full-009.merged.collider-proxy.json`（1,622,695 B，sha16 `830131e45b0db28a`，66 proxies）。

### 4.2 静态验证（GroundSampler / SolidSampler；116 ramp rows，8 lats）

| 指标 | before（union） | after（collider=visual） |
|---|---:|---:|
| center blocked（y+0.9 / +1.5） | 0 | 0 |
| lateral ±1.6 blocked | 0 | 0 |
| ±2.5m mean top-ground vs route | −1.089 | **+0.127** |
| ±3.2m mean | −0.995 | −0.031 |
| ±4.5m mean | −0.697 | −0.248 |
| ±6.5m mean | −0.480 | −0.408 |
| centerline void | 0/116 | **2/116** |
| centerline drop >1m | 0/116 | **8/116** |
| ±6.5m void | 12/232 | 8/232 |
| worst | — | s1848.6 lat −6.5 dy −2.19 |

→ **改善**：2.3–6.5m 的路肩 gap 被 deck 面补上（mean 从 −1.09 到 +0.13），blocked 仍 0（carve 后走廊无墙）。
→ **不行**：raw 视觉 deck 三角形有拼缝（w23stair 与 paving 段、台阶几何）→ centerline 2/116 void、8/116 drop>1m，**不能直接当 ground collider**。

### 4.3 结论 / 下一步

- 本轮 **不 adopt** raw visual→collider 替换；先保持 union collision。
- 下一步「**融合地面层**」（ground-only fallback）：对 merged visual 做 top-surface 重采样（每 0.5–1m 行 × 横向 −6.5..6.5 列 raycast 取顶面）→ 补洞/平滑台阶（对台阶用等效 ramp 跨过 riser）→ 生成 ramp/trimesh ground；再跑 walk e2e + lateral no-void 后才切。
- 「同源」的更强保证：对 merged cell 的 **solid**（墙）也可直接从 visual 的 steep / overhead 三角形派生；carve 后 corridor 内无 solid（blocked 0）→ 目前 union solid 集合与 visual 无冲突。

## 5. 全量接入方案

### 5.1 数据（world.v4 → 运行时 world.v2 投影）

1. 产物入库：`public/data/merged/{chunks/full-XXX.merged.gltf|.bin, textures/, manifest.json}`（或 `spatial/merged/`）；贴图共享 430 张。**注意路径解析**：app 的 `createVisualLayerLoader` 对 full 启用 `resolvePageRelativeUrls`（`preprocessUrlAsync: new URL(u, document.baseURI)`）。pilot 用 embedded GLB 规避；用 `.gltf` 时需把 buffer/image URIs 写成 **page-root 相对**（如 `data/merged/textures/xxx.png`）或给 merged 记录关闭 preprocess（建议后者：`resolvePageRelativeUrls=false` for merged）。
2. `world.v4.json`（并经 build-world-v4 投影 world.v2）full cell：`layers.visual.records` → **单条 merged record**（`schemaVersion:'gltf2'`, url, triangles, bytes, `merged:true`）；`stats.visualBytes/triangles` 对齐；`contentHash` 按 `sha16(JSON.stringify(routes))` 重算（`worldDatabase.ts:184`）。world.v2/v3 同步镜像；`sources` 加 merged manifest。
3. 每个 cell 标记 `layers.visual.merged = true`（或 top-level `mergedStatic`）→ 运行时按此分支。

### 5.2 app 需要的最小改动

| 位置 | 改动 | 原因 |
|---|---|---|
| `worldStreamer`/`siteStream` | merged cell **不再加载 LOD0/LOD1/HLOD 及 landmark collision**（siteStream 的 loadSiteRuntime 对 merged cell skip；或全量 merged 时 `siteRuntimeRequested=false` 的等价开关） | merged chunk 已含 LOD0（pilot: 关 siteStream 后 eq 489k→492k tris，无重复）；否则同一 LOD0 会双份 |
| `landmarkRuntime` | 同站 tour/arrival 的显式 loadAttraction 需跳过 merged cell（或让其引用已载入 mesh） | 同上 |
| cityStreet / streetC | 二选一：(a) 保持其独立 runtime（merged 不含它们 → 无重复，pilot A/B 即如此）；(b) 把它们并进对应 merged chunk 后关闭 runtime | 本轮全量 build **不含** cityStreet/streetC |
| terrain | **保留 landscape world-base**（常驻 215k tris），不并入 chunk | 按 s 切 terrain → 单 chunk bbox 跨整山 + 拼布洞（W45 截图）；terrain 是全局同一份，天然同源 |
| hlod | merged cell 不做 HLOD fallback（hlod 层默认隐藏） | LOD0 已常驻 |
| collision | 先用 union（pilot 同一份）；待 §4.3 融合地面层就绪再切 collider=visual | raw visual trimesh 有洞 |

### 5.3 分期（可回退）

1. **P0（本轮）**：full-009 in-app A/B via interception（不写 public/src）→ 已完成。
2. **P1**：world-unify 在 4c379caa 之后的最终 world 上落 merged 记录（先 **4 个代表 chunk**：009（s1892.6）、015（s3153.4）、018（s3656.7）、061（W44 hairpin guard 3-col））→ 跑 W31 e2e / W44 / W47 / 走测（simulate forward/back） + A/B 截图；保留原 world 文件备份可回退。
3. **P2**：全 66 chunk 切换默认；跑全链 gate + 独立 e2e；测全 66 在真实路线多站点（0/1850/3000/5000/7000/8500/9500/9880）的 enTri/heap/fps/load（本轮仅 pilot 单点 + all66 build）。
4. **P3**（可选）：ground-only 融合层 + collider=visual；把 cityStreet/streetC 并入 merged；PWA precache 更新（+498MB 资产 → SW 体积策略需重新设计）。

### 5.4 预算 & 风险

- 资产：+475 MiB（几何 345 + 贴图 153）。原 static 源 ~522MB GLB/JSON + 贴图 → merged 并不更大（去重后）。**PWA precache 只应缓存必要章节**（当前 314 条 → 需改为 merged chunk 文件）。
- 网络/加载：pilot chunk 90.4MB → teleport→visual 4.9s（本地 dev，含 008/010 与并发）；Gzip 对 GLB 帮助小；**建议合并 chunk 后按 s 就近加载（现有 window）**。
- 内存：pilot heap after +113MB（vs baseline +148MB）；全 66 若一次载入 498MB + GPU 纹理 ≈ 需实测（本轮未做）。
- 视觉/LOD：LOD0 常驻（原 LOD1/HLOD 失效）；在 1892.6 处 enTri 持平（489k vs 492k）；全路线其他站点需 P2 测。
- 贴图：166 textures/chunk（009）；pilot 加载 1.9s（viewer）。
- 回退：world 保留旧 snapshot；app 以 `merged` 标记分支；可逐 chunk 回退。

## 6. 文件 & 复现

- 证据：`evidence/pano-w46/README.md` + `summary.json` + `ab-pilot-009.json` + `collider-visual-pilot.json` + `all66-merged-build.json` + `shots/*.png` + `scripts/`。
- 原型：`.tmp/pano-w46/proto-pilot/`（full-009 merged + collider candidate）、`.tmp/pano-w46/proto-all/`（66 chunk + 共享贴图 + manifest）、`.tmp/pano-w46/shots/`。
- 脚本：`.tmp/pano-w46/{build-pilot-merge,build-all-merged,probe-app-ab,derive-visual-collider,validate-visual-collider,probe-merged}.mjs` + `viewer*.{html,js}`。
- 复现：`node --max-old-space-size=12288 .tmp/pano-w46/build-all-merged.mjs`（8.3 s）；`node .tmp/pano-w46/probe-app-ab.mjs baseline,merged`（需 :4180 的 vite dev）；`node .tmp/pano-w46/validate-visual-collider.mjs`。

## 7. 局限（诚实披露）

1. 全 66 材质合并只 build 验证（tri 数 = 源 sum 精确相等），**未在 app 全量加载**；全载入的 heap/GPU/时间未测。
2. pilot 未含 terrain / cityStreet / streetC / 古松 / interiors / HLOD。
3. collider=visual 仅 static 验证；raw corridor trimesh 有 void，未做 Havok 走测，未 adopt。
4. A/B 用 route interception；未改 public/src；正式默认切换需 world-unify 写 world + app 分支改造。
5. W47 仍未收尾（s3656 bench / lod1 / hlod）；最终 world hash 会变。
6. 截图 diff 0.98% 来自两次独立运行的时段光照差（08:04 vs 08:05）与少量 HUD 文本；非几何差异。
## 8. 接入准备（20:15 追加）

- 见 docs/plans/PANORAMA-W46-INTEGRATION-PREP.md：merged record 格式 + merged-records.json（66 cell）+ w46-merged-apply.mjs + app per-cell skip 清单 + 4→66 里程碑。
- 20:15 状态：W47 已落 lod1/hlod carve（attr 4c1fafef、v4 6840b4b9）+ terrain-cap，仍 contentHash 4c379caa；等 W47 final 后 rebuild all66。
- pilot-4 = full-009/015/018/061；dry-run（从 4c379caa 起算）contentHash 5e1839c9f303201e。



## 9. pilot-4 in-app A/B 实跑（20:56，W47 FINAL 797d387c）

- **方法**：临时 world 经 Playwright route-intercept（`.tmp/pano-w46/pilot4/world.v2.embedded.json`，contentHash `f1dca7f40dc6134b`）+ embedded 单文件 GLB；app `89e68938` / streamerLoaders `70f6cec1` / routeRuntime `eeafb8ce`；**未写 public/data**。
- **4 sites**：full-009@1892.6 · full-015@3153.4 · full-018@3656.7 · full-061@9168.2；同机位、固定 time 10:00 + clear weather。
- **enTri 完全一致**：489,720 / 435,405 / 559,487 / 583,214（baseline == pilot4）。
- **固定天气后截图近像素一致**：meanAbs 0.12 / 0.19 / 0.00 / 0.00；>8 像素 0.51% / 0.76% / 0% / 0%。（不固定时差主要是游戏内时刻/天气：08:31 晴 vs 09:21 雨）
- **walk smoke 全过**：simulate(0.9s) 4 站点 = 54 grounded ticks, 0 ungrounded, 0 fall, 0 stuck，endS 与 baseline 相同。
- **siteStream 生效**：`mergedStations=[bixiaci,doumugong,hongmengong,yitianmen]`；merged 站点的 `loadedVisual` 消失（1892.6: [guandimiao]；3153.4: []；9168.2: [tangmoya]），`loadedCollision` 保留；0 errors。
- **加载**：embedded 68.7–90.4MB/站；本机 CPU 79% 争用下 pilot4 24.5–44.1s vs baseline 12.5–21.7s（早先空闲 4.6s）。merged route 的 `layerTimeoutMs` 经 routeRuntime 抬到 180s → 不再 timeout。外链贴图 .gltf 版在 app 内 **22s（168 requests）> 15s** 原超时 → **pilot4 用 embedded；全 66 需 texture 压缩/去重/图集或 raise timeout 组合**。
- **W41**：pilot4 未写 world → **W41 按 797d387c 封版**；adoption（拷 498MB → public/data/merged + 写 records → 新 contentHash）另开一轮重绑。
- 证据：`evidence/pano-w46/pilot4-ab.json` · `shots/pilot4-*.png` · `scripts/{probe-pilot4,build-pilot4-embedded,make-pilot4,make-pilot4-embedded-world}.mjs`。
