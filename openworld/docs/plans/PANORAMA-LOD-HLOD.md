# 全景 LOD/HLOD：岱庙（task-101）+ 剩余 25 站批量（task-103）

> 状态：**DONE — PASS**（2026-12-20，pano-lod-hlod）。
> LOD0 467,081 → **198,135 tris**（≤200,000），31,321,916 → **17,650,296 B**（−43.65 %）。
> hlod missing → **hlod.glb ready**（1,837 tris ≤2,000，vertex-cluster massing）。
> A/B：6 个 LOD0 机位 SSIM **0.8837–0.9854**，前景轮廓 IoU **0.9919–0.9978**；噪声地板 0（两次 baseline 逐像素一致）。
> 证据：`evidence/pano-lod/`（report.json / build-report.json / ab/ / hlod-preview/）。


---

## 0. task-103 批量更新（2026-12-20）— 剩余 25 站 HLOD + bixiaci LOD0

> **状态：DONE — PASS**（pano-hlod-batch）。本节是最新状态；下方 §1–§10 为 task-101 岱庙单站记录（保留历史状态）。

- **25 站 HLOD**：全部 ready；605–1,975 tris（合计 41,830 tris / 5,549,604 B）；`hlod-vertex-cluster-massing`（单材质 COLOR_0、0 贴图）；源 = **LOD1 顶点色代理**；cell = 从 0.1 m 起最小可行格 0.1–2.1 m（8 站触底 0.1）。
- **bixiaci LOD0**：252,554 → **196,340 tris**（−22.26%），17,351,400 → **13,099,532 B**；v2 保护 54 prims/99,158 tris 原样（只动 paints/roofs/植被）；A/B min SSIM **0.9570**，min fg IoU **0.9956**，noise floor 0；bbox delta ≤0.0002 m。
- **manifest**：25 站 `lods.hlod.state=ready`、`status=ready`、`budget.actual` 补全并重算 violations；`hlodReady` 1 → **26**（registry.overview 动态值）；`attractions.status` ready 26/26。
- **world.v3 restage**：944,536 B / sha `e041167cf687e07c…`；**contentHash a4d255d335514a7f 不变**；attractionsHash `b9aa4b9310279b1b`；`validate-panorama-gate` **33/33 PASS**；`panorama-e2e` **438/438 PASS**。
- **残留**：texture >2k（jingshiyu 4096 / tangmoya 2552 / wuyueduzun 2304 + daimiao 4096）；inventory 未重标（同 task-101 先例）；HLOD 未接 runtime；HLOD source 改 LOD1 源（LOD0 源 preview 过散已弃）；bbox 缩水 worst yunbuqiao 38.44%（其余 ≤3.4%，12/25=0）。
- 完整表/证据见 `evidence/pano-hlod-batch/README.md`、`build-report.json`、`verification.json`、`ab/metrics.json`、`hlod-preview/`；下面 §11 为摘要。

## 1. 起点（task-101 接受时）

| 项 | 值 |
|---|---|
| landmark | daimiao（岱庙，station 1，s=0） |
| lod0.glb | 467,081 tris / 652,164 verts / 31,321,916 B / sha256 a8bd698a… / 20 nodes, 68 mats, 112 textures |
| lod1.glb | 5,056 tris / 310,012 B / sha256 7c432e2f…（未改） |
| hlod | **missing**（null） |
| collision | ready（collider-proxy-v1，242,225 B，sha a6c6769c…；**未改**） |
| budget violations | lod0Triangles 467081 > 200000；textureMaxDimension 4096 > 2048；hlod missing |
| status | partial |

原资产来自旧站 world-baked GLB：`world-src/landmarks/daimiao/backup/lod0.original.glb`（= 改前的 public lod0 = legacy copy，sha256 a8bd698a…）。
`world-src/landmarks/daimiao/source.glb`（31,171,452 B，sha e9a86692…）也未改。

## 2. 备份（先做，可回滚）

`world-src/landmarks/daimiao/backup/`：

| 文件 | bytes | sha256 |
|---|---|---|
| lod0.original.glb | 31,321,916 | a8bd698a5d8846c7e7b6db31aaec0347dc87517982eb0e3d721630e3ce6671c7 |
| lod1.original.glb | 310,012 | 7c432e2f5dc899d07f97e3c18958e8fc60ef04b51c3fefb8413a4d84cbfb0124 |
| manifest.original.json | 17,412 | 5da2d20fb2489c837afe9432bbcae2ab8a8e3df47ca2e476bd4caf55baa65c4f |
| collision.original.json | 242,225 | a6c6769cd5559746ffd0c4bf88562306f863221d9c1751c77a2f0faf3bb0b410 |

回滚：把 `backup/lod0.original.glb` 拷回 `public/data/landmarks/daimiao/lod0.glb`，`backup/manifest.original.json` 拷回 manifest，删除 `hlod.glb`，再让 batch 重 merge/restage。**原 lod0 与 source 始终未被覆盖**（备份与 source 的 sha 已校验）。

## 3. 可用工具与本轮结论

- **没有 Blender**（Program Files 无，PATH 也没有）；也没有 gltf-transform CLI 可执行。
- node 里已装 `@gltf-transform/core|extensions|functions` 4.5.x（无 simplify 依赖）、`sharp`。
- `meshoptimizer` 1.3.0 不在项目依赖：本轮 `npm install --prefix .tmp/pano-lod-hlod --no-save meshoptimizer@1.3.0`，并把 `meshopt_simplifier.js`（wasm 内嵌，MIT）+ LICENSE 复制到 `scripts/vendor/meshoptimizer/`（可复现，无网络依赖）。
- python：trimesh 5.2.2 / numpy / pillow（只用于统计与 A/B 图像指标，不参与资产生成）。
- gltf-transform 的 `simplify` 需要 MeshoptSimplifier 实例（没有现成 CLI）；**本脚本直接用 MeshoptSimplifier**，逐 primitive 控预算。

## 4. 减面策略（为什么不是全局 ratio）

`node scripts/pano-lod-hlod.mjs`（= 生成器，确定性）。

对 467,081 tris / 252 primitives 的分析：

- 有 181,016 tris 是 **不共享位置顶点的 quad soup**（avg verts/tri≈2.0）：`paint_teal` 44,928、`paint_blue` 33,660、`leaf_*` 30,906、`gold` 12,176、`brick_grey` 11,432、`wood_dark` 9,016、`ridge_*` 13,944、`marble` 5,876 …。对它们直接 `simplify()` 会**卡住**（拓扑不连通）：例：遥参亭 paint_teal 8928 tris → 8928（0 减少）。
- 位置 welding 后可以简化；但纹理 quad soup 的 UV island 不连续（weld 后大量多值 UV：gold 8,866/9,414、brick 7,380/7,656、wood_dark 6,159/6,436、stone_plain 18,032/18,696、wood_red 9,666/9,696 …），weld 会用代表顶点 UV 破坏花纹 → 不能盲 weld。

于是分档（`PLAN`）：

| 类别 | 规则 | 结果 |
|---|---|---|
| **保护** small | tri ≤ 500 的 prim（162 prims，57,160 tris）完全不动（byte-identical）：匾额/楹联/碑刻/`lattice` 窗格/`caihua` 彩画/`door_red`/`mural`/`fx_*`… | 保住了 “峻极于天” 匾、窗格、彩画带 |
| **保护** 纹理 quad soup (>500) | `tex && vpt>=1.5`：不 weld 不简化（gold / brick_grey / wood_dark / marble / 多数 stone_plain / 叶子） | 保住金色饰件与砖/木/石花纹 |
| 纯色 quad soup | 无 baseColorTexture 且 vpt>=1.5 → **位置 weld → simplify**，ratio 0.35（paint_teal / paint_blue / ridge_yellow / ridge_grey / skin / robe_gold / robe_red / stone_dark / white / jade / black …） | 约 100k → 35k |
| 连通纹理 | direct simplify：roof_yellow **0.75**、roof_grey **0.70**、其余 0.55 | roof 是主景，优先多留 |
| 植被 | `Vegetation_古柏古槐`：bark 0.15、leaf 0.23（最大单项：191,672 → 30,733） | 34.8 % 的削减来自这里 |
| Ground_岱庙 / 小件 | ≤500 → 保护（146 tris 原样） | |

把 roof_yellow 从 0.55 提到 0.75 后，tiankuang 的 SSIM 从 0.8256→0.9199（同时把植被 0.16→0.15）。最终 198,135，距 200,000 还有 1,865 的余量。

## 5. 结果（LOD0）

| 指标 | before | after |
|---|---|---|
| triangles | 467,081 | **198,135** (−57.58 %) |
| bytes | 31,321,916 | **17,650,296** (−43.65 %) |
| vertices | 652,164 | 280,607 |
| nodes / materials / textures | 20 / 68 / 112 | 20 / 68 / 112（全部保留） |
| primitives（含保护） | 252 | 252（162 个原样） |
| bbox | min (−142.8406, 153.5614, −216.0837) max (157.9495, 178.2025, 335.6831) | **完全相同**（delta 0,0,0） |
| sha256 | a8bd698a5d8846c7… | **2f684815ac2da58c1fefbaa33b46db2e9f1a60622551e6cba42f2a80c7b603f1** |

分节点（tris in → out）摘录：天贶殿_Exterior 40,708→25,565；遥参亭 36,954→20,347；后寝宫 25,770→14,198；东御座 19,392→10,418；雨花道院 18,264→10,798；汉柏院 16,268→9,903；角楼 15,536→8,560；Interior 14,134→8,809；唐槐院 13,909→8,145；正阳门_五凤楼 13,398→8,960；厚载门 13,090→7,516；仁安门 11,852→7,352；配天门 11,716→6,865；CityWall 9,812→9,812（保护）；环廊 7,678→4,312；金阙铁塔 2,578→2,054；岱庙坊 2,404→2,404（保护）；碑刻香炉石狮 1,800→1,238；Ground 146→146。完整表见 `evidence/pano-lod/build-report.json > lod0.perNode`。

## 6. HLOD（`public/data/landmarks/daimiao/hlod.glb`）

- **kind**：`hlod-vertex-cluster-massing`（3D 顶点聚类 massing proxy；不是 imposter 图片）。
- cell 7.3 m → 1,375 clusters → **1,837 tris** / 1,842 verts / **96,840 B** / 1 material（vertex colors）/ 0 textures；sha256 `da0289486234b75a…`。
- 颜色：每三角面取原材质平均色（baseColorFactor × 纹理均值），`COLOR_0`；单材质 `HLOD_Daimiao_Massing`。
- 预览：把 hlod.glb 临时当作 lod0 用 Playwright interception 渲染，`evidence/pano-lod/hlod-preview/`（arrival/tiankuang）——**块状 massing，只适合远景**。近景明显不行。
- **bbox 缩水**：x 21.5 m / y 4.8 m / z 17.9 m（聚类取质心 + 2-tri 的 brick_ground 退化被丢）；是核心建筑群的 massing，不含铺地 fringe。远距离 silhouette 可用，不是精确 bounds。
- **runtime 尚未接 HLOD**：`landmarkRuntime` 只加载 lod0/lod1（`hlod` 字段目前仅在 registry/contract 中）。本轮只补齐 contract/budget；e2e 未覆盖 hlod 加载。
- hlod 预算通过：1,837 ≤ 2,000。

## 7. A/B 验证（“不失主景”）

**方法**（`evidence/pano-lod/ab/`，Playwright headless Chrome 1280×800，真实 app `?panorama=1` → `enterStation('daimiao')` → `tour.setView(...)`，隐藏 UI）：
- 机位：`arrival`、`arrival_orbit_l/r/back`（orbits，arrival 相机）、`tiankuang`、`tiankuang_3q`、`zhengyangmen`（LOD1）、`hero`（LOD1）。
- 关键点：legacy tour view 的 `tour.snapshot().camera` 为 null（当前 P1 runtime 的已知缺陷，非本任务修），相机停在 transition 的最后一帧 → 初次 A/B 有噪声（SSIM 差 ~0.04）。改为对 legacy views 连续 `setView` 6 次收敛 → **before vs before-repeat 像素完全相同（MAE 0）**，噪声地板为 0，SSIM 可信。
- before = 改前用原 lod0 拍；after = 安装后（public lod0 已是新文件，无拦截）拍；before-repeat = 安装后通过请求拦截送回备份原 lod0 拍（= 噪声地板对照）。summary.json 记录每张的 sha、相机、loadedTriangles。
- 指标：grayscale SSIM（8×8 均匀窗、1/4 采样）；foreground mask IoU（非天空像素，天空色取左上角）。

| view | SSIM | MAE | PSNR | >32 px % | foreground IoU |
|---|---|---|---|---|---|
| arrival | **0.9541** | 1.49 | 28.01 | 2.01 % | 0.9919 |
| arrival_orbit_l | 0.9615 | 1.19 | 30.12 | 1.18 % | 0.9978 |
| arrival_orbit_r | 0.9866 | 0.45 | 32.81 | 0.56 % | 0.9956 |
| arrival_orbit_back | 0.9854 | 0.49 | 32.64 | 0.69 % | 0.9978 |
| tiankuang | **0.9199** | 2.32 | 27.20 | 2.99 % | 0.9950 |
| tiankuang_3q | **0.8837** | 4.24 | 23.18 | 5.41 % | 0.9970 |
| zhengyangmen (LOD1) | 1.0000 | 0 | — | 0 | 1.0 |
| hero (LOD1) | 1.0000 | 0 | — | 0 | 1.0 |
| **noise floor（before vs before-repeat）** | **1.0000** | **0** | — | 0 | 1.0 |

**验收阈值（事先定的）**：lod0 ≤200k；hlod ≤2k；20 节点全在；bbox delta 0；6 个 LOD0 机位 SSIM≥0.85 且 foreground IoU≥0.99；主景目视无损。
**结果：PASS**。min SSIM 0.8837（tiankuang_3q），min IoU 0.9919。
**目视**：天贶殿重檐屋顶/脊饰、“峻极于天” 匾、窗格、彩画带、门洞、殿内神像均保留；彩画带/窗格/匾额在早期候选（v1/v2）曾被减面破坏，保护 ≤500 与不 weld 纹理 quad soup 后恢复（见 contact sheet）。剩余差异集中在金色屋面的瓦纹微纹理（roof_yellow 32,328→约 24,000 tris）与前景树叶疏密（植被 191,672→30,733）；轮廓与结构不变。`evidence/pano-lod/ab/contact-sheet-before-after.png` 为 4 个关键机位 before|after|diff 拼图。

**失败则回滚**：未触发。阈值以上均通过；备份与回滚步骤见 `2。

## 8. 状态与影响

- `world-src/landmarks/daimiao/manifest.json`（sha256 `12313d98…`）：lods.lod0 更新（198,135 / 17,650,296 / 2f684815…，含 original 与 derivation）；lods.hlod = ready（1,837 / 96,840 / da028948…）；**status = ready**；budget.actual/violations/note 更新（剩 texture 4096）。
- 由 pano-batch1（task-100）merge + restage：`world.v3.json` sha256 `35eac4ce…`、attractionsHash `0e4800ec9524829f`、contentHash `a4d255d335514a7f`（不变）；daimiao status ready；hlodReady 1。`node scripts/validate-panorama-gate.mjs` → **PASS 33/33**（报告 `evidence/pano-lod/panorama-gate-after.json`）。`merge-landmark-manifest --dry-run` 0 errors。
- collision：**未改**，state ready（sha a6c6769c…）。
- 影响文件：`public/data/landmarks/daimiao/{lod0.glb,hlod.glb}`、`world-src/landmarks/daimiao/{manifest.json, backup/*}`、`scripts/pano-lod-hlod.mjs`、`scripts/vendor/meshoptimizer/*`、`evidence/pano-lod/*`、本文件。**未改** world.v2、app、tests、legacy 旧站、world-src/panorama/attractions.json（batch1 负责）。未 git。
- 测试：pano-batch1 已把 unit 改为动态（842/840 pass 2 skip）并跑通 panorama-e2e 144/144；本轮 `node --experimental-strip-types --test tests/unit/panoramaRuntime.test.mjs tests/unit/attractionContract.test.mjs` → 25/25 pass。

## 9. 未做 / 风险 / 后续

1. **texture budget 仍违例**：`mural_taishan` 4096×256（127,043 B）> 2048；未改（主景壁画，不在 task-101 范围）。inventory state 仍是 `fix`（其旧原因 `lod0-over-200k-budget` 已过时；未改 inventory，P0 gate 仍 PASS 因为只比 state 相等）。
2. **HLOD 未接 runtime**（`landmarkRuntime` 只 load lod0/lod1）；远距离目前用 lod1（5,056 tris）；HLOD 的用途要等 runtime 接 hlod 或后续 performance 阶段。
3. **HLOD bbox 缩水**（见 `6）；若要更贴轮廓，可加 ground slab / 保极端顶点，本轮未做。
4. **未采用 gltf-transform quantize**：试过 `KHR_mesh_quantization` → 17.65MB→14.32MB，Babylon 能加载（用了 quant 版截图验证）；但 extension required，为工具链兼容性未采纳，记录在案。
5. 旧 `world-src/panorama/attraction-anchor-prior.json` 里 prior 的 legacyTriangles 还是旧值（prior 只读历史，不动）。
6. `legacyViews` 的 tour snapshot.camera=null / orbit no-op 是既存 P1 runtime 问题（本任务未修）；A/B 通过重复 setView 规避。

## 10. 复现

```
node scripts/pano-lod-hlod.mjs                  # 读 backup/lod0.original.glb → 写 lod0.glb + hlod.glb + manifest + evidence/pano-lod/build-report.json
node scripts/merge-landmark-manifest.mjs daimiao --dry-run   # 验证 merge（0 errors）
node scripts/merge-landmark-manifest.mjs daimiao && node scripts/stage-world-v3.mjs   # 由 batch 主进程执行
node scripts/validate-panorama-gate.mjs       # P0 gate 33/33
```

A/B：`evidence/pano-lod/ab/{before,before-repeat,after}/`（每个目录 summary.json 记录相机/loadedTriangles/sha）；指标结果见 `evidence/pano-lod/ab/metrics.json`。


---

# task-103 追加：剩余 25 站 HLOD 批量 + bixiaci LOD0 预算内减面

> 2026-12-20，pano-hlod-batch。§1–§10 上面是 task-101 岱庙单站的历史记录（其数字/sha 为当时值）；本节为最新状态。

## 11.1 范围与结果

- 输入：task-102 后的 25 站（除 daimiao）：status 全 partial、hlod missing；bixiaci lod0 252,554 > 200k 是唯一 lod0 超预算站（其余最大 hongmengong 175,170）；lod1 全部 ≤30k（max guandimiao 27,136）；texture 预算此前未登记（actual null）。
- 输出：25 个 `public/data/landmarks/<id>/hlod.glb`；bixiaci lod0 重写；25 个 manifest 更新；`world-src/panorama/attractions.json` merge；`public/data/world.v3.json` restage。
- 结果：status ready 26/26；hlodReady 26；26 站 hlod 全部 ≤2,000（25 站 605–1,975 tris，合计 41,830 tris / 5,549,604 B；含 daimiao 1,837 → 26 站 43,667 tris / 5,646,444 B）。
- 完整逐站表、budget、bbox 缩水：`evidence/pano-hlod-batch/README.md` 与 `build-report.json`。

## 11.2 HLOD 方法（LOD1 顶点色代理 → 顶点聚类 massing）

- **source = LOD1 顶点色代理**（单材质 + COLOR_0；所有 25 站均满足）。为什么不用 LOD0：先用 task-101 原版（LOD0 聚类）做了 25 站，preview 显示多站是稀疏飘浮三角（bixiaci/shibapan/zhongtianmen 几乎不可辨），bbox 缩水也大（zhongtianmen 65.45%、duisongshan 32.74%）。改 LOD1 源后 preview 成可辨 massing（bixiaci 红墙绿瓦院落、guandimiao、zhongtianmen 山门），bbox 缩水收敛到 ≤3.4%（除 yunbuqiao 38.44%）。daimiao 保留 task-101 的 LOD0 源 hlod 不动。
- 算法（同 task-101）：world 坐标顶点（mesh node world matrix 均 identity，已断言）；cell = floor(x/cell),floor(y/cell),floor(z/cell) 聚类；顶点 = cell 均值；三角形 = 映射后非退化三角形按 (排序 cluster ids) 去重；每三角面颜色 = 原三顶点 LOD1 顶点色均值（write into COLOR_0），法线 = 面法线；单材质 `HLOD_<id>_Massing`，无贴图，`COLOR_0`，非索引（3 顶点/三角），文件 80–262 KB。
- cell：从 0.1 m 起逐 0.1 m 扫描，取第一个 tris ≤2,000 的 cell（0.1–2.1 m；8 站 0.1 m 触底 → hlod 接近 LOD1，因为 LOD1 本身已 ≤2k）。exact 复核：chosen cell 三角面 == manifest；chosen−0.1 m 全部 >2,000（非 0.1 底者）；见 `hlod-cell-boundary-check.json`。
- manifest lods.hlod: `state: ready`, `kind`, `sourceLod: 'lod1'`, `cellM`, `clusters`, `vertexColors: true`, `textures: 0`, sha256/bytes/triangles。

## 11.3 bixiaci LOD0：v1 被否 → v2 保护优先

- v1（uniform: structureSolid .765 / connected .865 / roofYellow .91 / roofGrey .91 / bark .425 / leaf .525）：198,728 tris，A/B **min SSIM 0.8021 / fg IoU 0.8502**。hall（室内）SSIM .8744 / IoU .9261（神像袍服/帘幕/格栅退化）、shanmen .8021/.8502（前景松枝）未过 task-101 的 SSIM≥0.85 / IoU≥0.99 门槛 → **否决**。
- v2（采纳，196,340 tris，−22.26%）：只动 14 个 prims；**54 prims / 99,158 tris 原样**（全部 interior 神像/robe/skin/gold/格栅/匾额/彩画/石刻…）。改动：paint_teal 0.5（47,616→23,808）、paint_blue 0.5（23,808→11,904）、roof_grey 0.85（26,092→22,176）、roof_yellow 0.9（11,088→9,979）、roof_bronze 0.85（8,004→6,803）、bark 0.6（32,148→19,264）、leaf_pine 0.7（4,640→3,248）。welded prims 7。
- 新 lod0：196,340 tris / 246,237 verts / 13,099,532 B / sha256 18f74dd2…；6 nodes / 38 mats / 59 textures 保持；bbox delta ≤0.0002 m；原 lod0 backup 保持 `82b692d1…`。
- A/B（Playwright 1280×800，8 机位；before 252,554 → after 196,340；loadedTriangles = lod0+lod1 270,990→214,776）：
  arrival .9578/.9998、arrival_orbit_l .9992/1.0、arrival_orbit_r .9823/1.0、arrival_orbit_back 1.0/1.0、hero .9570/.9988、shanmen .9589/.9956、hall .9999/1.0、courtyard .9730/.9980（SSIM / fg IoU）；noise floor 0。**PASS**（min SSIM .9570，min IoU .9956）。
  （hall 为室内，fg 的 sky-mask 语义无效，以 SSIM 为准。）

## 11.4 验证

- `node scripts/validate-panorama-gate.mjs --report evidence/pano-hlod-batch/panorama-gate-after.json` → **PASS 33/33**，0 errors，1 warning（license claim 既存）；同时刷新 canonical `evidence/p0-panorama-contract/panorama-gate-report.json`（world sha e041… / ready 26）。
- `node tests/panorama-e2e.mjs`（→ evidence/pano-hlod-batch/）→ **PASS 438/438**，console/page errors 0。
- `verification.json` pass=true：contentHash a4d255d3… == sha16(routes)（前后相等）；world.v2 sha 未变；added 仅 attractions/attractionsHash/panorama；26/26 status ready + 四槽全 ready；registry.overview hlodReady 26 / byStatus.ready 26 / views 52；26 站 HLOD GLB readback 全过；budget 22/26 零违例 + 4 条 texture（3 新 + daimiao 旧）；25 份 manifest 备份 + bixiaci lod0 备份齐全。
- 单测：`node --experimental-strip-types --test tests/unit/attractionContract.test.mjs tests/unit/panoramaRuntime.test.mjs` → 26/26 PASS。更新了两处对旧状态（25 partial / hlod missing）的断言 + 两个 negative 断言构造。`npm run test:unit` 843 tests → 841 pass / 0 fail / 2 skip；`npm run typecheck` EXIT 0（最终合并树）。
- 未改 B1/D 等 gate 证据（不 gate rebind）；未 git。

## 11.5 残留 / 限制

1. HLOD 未接 runtime：landmarkRuntime 仅加载 lod0/lod1；hlodReady 是 overview 动态计数（world.v3 无该字段）。HLOD 是粗 massing，仅远距；做了 5 站 HLOD-as-LOD0 preview，未逐站视觉对照。
2. HLOD source 是 LOD1 而非 task-101 的 LOD0（原因见 `11.2）；8 站 cell 触底 0.1 m，hlod 接近 LOD1（LOD1 本来 ≤2k）。daimiao 仍为 task-101 LOD0 源。
3. texture 超 2k 3 站（jingshiyu 4096 / tangmoya 2552 / wuyueduzun 2304）未改，只登记；daimiao 4096 仍在。故：22 站零违例，4 站仅有 texture 违例。
4. inventory 未改（state 仍 ready 12/fix 12/rebuild 2；bixiaci 旧 flag lod0-over-200k-budget 仍在），`attraction.source.inventoryState` 不变（gate stateMatch）。同 task-101 先例，需要单独 inventory 重标任务。
5. `ready` = 资产合同完备（四槽 ready + bounds + arrival/hero）；不代表 license 法审或 texture 预算清零。
6. HLOD bbox 缩水 worst yunbuqiao 38.44%（y 下沿 −6.77 m）、guandimiao 3.38%、huimaling 3.04%；12/25 站 0 缩水。
7. merge 顺序注意：bixiaci 必须先 merge（其 lod0 文件已改）；或一次性重跑时先暂时移走 world.v3 让 merge 跳过 in-memory validate，最后 stage 统一校验。

## 11.6 复现

```powershell
node scripts/pano-hlod-batch.mjs
node scripts/merge-landmark-manifest.mjs bixiaci      # must be first (lod0 file changed)
# ... then the other 24 merges (see evidence README); or temporarily remove world.v3, merge all 25, then stage
node scripts/stage-world-v3.mjs
node scripts/validate-panorama-gate.mjs --report evidence/pano-hlod-batch/panorama-gate-after.json
$env:PANORAMA_E2E_OUT='.../evidence/pano-hlod-batch/panorama-e2e.json'; $env:PANORAMA_E2E_SHOTS='.../evidence/pano-hlod-batch/panorama-shots'; node tests/panorama-e2e.mjs
node scripts/pano-hlod-ab-capture.mjs evidence/pano-hlod-batch/ab/after --id bixiaci   # before/before-repeat + metrics.py see evidence README
```

回滚、完整表、证据索引：`evidence/pano-hlod-batch/README.md`。
