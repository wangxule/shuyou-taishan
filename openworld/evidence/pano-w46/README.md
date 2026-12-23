# evidence/pano-w46 — W46 大静态融合世界：material-preserved merged chunk A/B 试点 + 全量接入方案

> task-163 · owner **world-merge-study** · 2026-12-21 · world **4c379caa9a1961fb**（W47 step-1 visual carve 后：v4 `7d5a3eb95cc974d0` · v3 `50351566c02bc9f9` · attrHash `3fa3cd7a9b0cb2f1` · profile `2ad6f730da7c47ac`）
> 设计/报告：`docs/plans/PANORAMA-W46-STATIC-MERGE-ADOPTION.md`。W45 可行性 study：`evidence/pano-w45/`。W47 诊断：`docs/plans/PANORAMA-W47-CLIPPING-DIAGNOSIS.md`。

> 后续 hash：W47 FINAL 797d387c → W49 FINAL 5624209596a5c45c（preview 357eb370b05eadd3），W49 后 W46 的 pilot 数字为 4c379caa→797d 时点快照；W48 preview 当前见 `evidence/pano-w48/`。

## 背景

用户否决 W45 的「不做 single merged world」判断（截图穿模：s1892.6 红墙/树穿路、3153.4 斗母宫、3656.7 头顶岩板，均为 collider 空、visual LOD0 压走廊 = W8 carve 只做 collision）。用户明确「哪怕 420M，也要先保证效果」→ W46 改走 **66-chunk merged static world 作为运行时默认**。W47（world-unify）先做 visual corridor carve；本 evidence 的 world 是 W47 step-1 carve 后的 **4c379caa**（20 landmark LOD0 裁 13,745 tris；s3656 bench / lod1 / hlod 仍待 W47 续做）。

## 关键结果（快查）

| 项 | 值 |
|---|---|
| **Pilot** | full-009 material-preserved merged chunk：**228,427 tris · 87 materials · 166 textures · 336 prims**，embedded GLB **90,421,220 B**（或 .gltf 398,785 + .bin 14,521,152 + 166 共享贴图 75,659,895 = 90,579,832 B） |
| **In-app A/B**（同机位 s=1892.6，exact app camera；route-intercept 替换 full-009 visual record + 关 siteStream LOD0 重复） | baseline → merged：**meshes 892→733 · materials 185→129 · textures 325→205 · enTri 489,120→492,435 · teleport→visual 3,984→4,887 ms · heap 197→345 vs 202→315 MB · steady fps 119.9→119.9**；0 errors |
| 截图一致性 | 场景区（去 HUD）mean abs diff **0.28/255**，>8 的像素 **0.98%**，>24 的 **0.37%**（两次独立运行 08:04/08:05 光照略差） → 同机位视觉一致 |
| **全量 66 chunk 材质合并 build** | **4,313,466 tris**；geometry 344,947,404 B（bin 342,009,568 + JSON 2,937,836）+ 430 张去重共享贴图 153,391,861 B = **498,339,265 B（475.2 MiB）**；66 chunk，构建 8.3 s |
| 全量 top chunk | full-037 236,404 tris/20.66MB · full-009 228,427/14.92MB · full-061 228,112/14.25MB · full-038 223,314/18.92MB · full-019 206,729/17.34MB |
| **全 66 一次性加载 benchmark**（viewer，非 streaming） | **35,197 ms** 载入 · 4,313,466 tris · 2,221 meshes · 967 materials · scene.textures 1,774（共享 430）· active 1,870 · **heap 3.31 GB** · steady **72.9 fps** (p50 16.6 / p95 16.8) → **一次性全载不可取；必须仍按 streaming window 逐 chunk 载** |
| **collider=visual pilot** | 用 post-carve merged visual 的 corridor（|lat|≤6.5，恰好 = 23,599 tris route deck）生成 trimesh ground（14 proxies，doc 1,622,695 B）替换 union 3-col ramp；center blocked 0→0；±2.5m mean −1.089→+0.127（gap 修好）**但** centerline void 2/116、drop>1m 8/116 → **暂不 adopt**（视觉 deck 有拼缝/台阶，直接当 ground collider 有洞 → 需融合地面层） |

## 文件

| 文件 | 内容 |
|---|---|
| `README.md` | 本文件 |
| `summary.json` | 机器摘要：hash、pilot、A/B delta、all66、collider 数字、verdict |
| `ab-pilot-009.json` | in-app A/B 原始结果（baseline/merged 的 meshes/materials/textures/enTri/load/heap/steadyFps/perf/errs）+ 截图 parity |
| `collider-visual-pilot.json` | collider=visual candidate meta（sha16 830131e4…、66 proxies、23,599 tris） + 前/后 lateral 与 centerline blocked 验证 |
| `all66-merged-build.json` | 全量 66 chunk 材质合并 manifest（每 chunk tris/materials/textures/bytes/landmarkIds/files/mergedMs）+ totals |
| `shots/ab-baseline-1892.6.png` | in-app baseline（post-carve）同机位：s1892.6，fov 1.18，08:05 |
| `shots/ab-merged-1892.6.png` | in-app merged full-009（A/B）同机位：08:04；与 baseline 视觉一致 |
| `shots/pilot-009-aerial.png` | material-preserved merged 009 俯视（材质正常：红墙、灰瓦、石阶、古树） |
| `shots/pilot-009-fwd-exact.png` | 同机位 exact 相机（独立 viewer，含材质，无 HUD） |
| `scripts/` | build-pilot-merge.mjs · build-all-merged.mjs · probe-app-ab.mjs · derive-visual-collider.mjs · validate-visual-collider.mjs · probe-merged.mjs · classify-postcarve.mjs · viewer-merged.js/html |

## 原型产物（.tmp/pano-w46/，未写入 public/data）

- `.tmp/pano-w46/proto-pilot/`: `full-009.merged.glb`（embedded 90.4MB）· `full-009.merged.gltf|.bin` + `textures/` 166 张 · `collision/full-009.merged.collider-proxy.json`
- `.tmp/pano-w46/proto-all/`: `chunks/full-XXX.merged.gltf|.bin`（66）· `textures/` 430 张共享贴图 · `manifest.json` · `chunks/` 总计 498.3MB
- `.tmp/pano-w46/shots/`: ab-*.png · pilot-*.png · ab-diff-scene.png

## 方法（A/B pilot，无 public/src 改动）

1. `build-pilot-merge.mjs`：gltf-transform `mergeDocuments`（route 3 GLB + yitianmen/hongmengong LOD0 post-carve）→ 合并 scenes → `unpartition()` → `dedup()` → 贴图按 sha256 去重写入 `textures/` → 写 .gltf/.bin + embedded .glb。
2. `probe-app-ab.mjs`（Playwright）：`page.route('**/data/world.v2.json*')` 把 full-009 的 `layers.visual.records` 换成一个 merged record（+重算 `contentHash = sha16(JSON.stringify(routes))`），启动 app，`startForTest`；merged 模式关闭 siteStream 并 unload 其 LOD0（避免同 LOD0 重复）；teleportAtS(1892.6) → ensureCoverage → 等 full-009 visualReady → setView(yaw,-0.03) → 截图 + 统计。
3. 同机位 baseline 同流程（不改 world）；steadyFps = 连续两次 `perf()` 的 renderFrames/elapsedSec 差。

## 分步接入方案（摘要，详见 doc）

1. 把 66 个 merged chunk + 共享贴图放进 `public/data/merged/`（或等价目录）；`world.v4.json` 的 full cell `layers.visual.records` 变成 1 条 merged record（内容 hash 重算、mirror v2/v3）。
2. app：merged cell 关闭 siteStream（LOD0/LOD1/HLOD + landmark collision）的重复加载；cityStreet/streetC 要么一起并入 merged，要么保持原 runtime；terrain 建议保持 world-base（不按 s 切 → 避免 W45 的拼布洞）。
3. 先 pilot 1 chunk（full-009，已做）→ 4 个代表 chunk（009/015/018/061）→ 全 66；保留旧 world 作为回退。
4. collider=visual：先从 merged visual 派生“融合地面层”（top-surface 重采样 + 补洞 + 平滑台阶），过 walk e2e 后再替换 union ground；raw corridor trimesh 本轮已试，**暂不 adopt**。

## 局限

- 全 66 材质合并只做了 build 与统计，**尚未在 app 全量加载**（只 pilot 009 在 app 内 A/B）；全 66 的总加载/内存未实测。
- pilot 没把 terrain/cityStreet/streetC 并进 merged chunk（terrain 建议保留 world-base；cityStreet/streetC 方案待定）。
- W47 仍未完成：s3656 bench/zone 岩板、lod1/hlod carve；最终 world 还会变。
- colllider=visual 的候选仅 static 验证（GroundSampler/SolidSampler），未做真实 Havok walk 测试。
- A/B 使用 route interception（不改 public/src），不是正式默认切换；接入需改 world data + app 逻辑。

## pilot-4 in-app A/B（20:56，W47 FINAL 797d387c）

- `pilot4-ab.json`：4 sites（009@1892.6 / 015@3153.4 / 018@3656.7 / 061@9168.2）baseline vs pilot4（temp route-intercept + embedded GLB，固定 time/weather）：enTri 完全相同；meanAbs 0.12/0.19/0/0；walk 相同（54 grounded ticks, 0 fall, 0 stuck）；mergedStations 4 个生效；0 errors。
- screenshots: `shots/pilot4-{baseline,pilot4}-{1892.6,3153.4,3656.7,9168.2}.png`。
- 注意：world 未写；W41 按 797d387c 封版；adoption 另开一轮。
 
 - **W49 P1 FINAL（01:36Z）**：world d4d2645805275576；merged all-66 重建（4,327,281 tris / 523,170,662 B）；W48 preview 06ffb8cc48ec7997 PASS。
