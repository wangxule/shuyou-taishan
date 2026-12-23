# PANORAMA W45 · 单一大静态世界网格：可行性 + 原型（static merge study）

> task-162 · owner **world-merge-study** · 2026-12-21 · 只读 world / 原型在 `.tmp/pano-w45/` · 证据 `evidence/pano-w45/`
> 用户建议：如果没更好的衔接方案，就把除动态渲染外所有静态模型（terrain+路+台阶+景点 LOD0）放进一个模型里。

## 0. 结论（先看这里）

| 问题 | 答案 |
|---|---|
| 做“一个全局静态模型”当运行时默认？ | **不做。** 4.65M tris / 8.27M verts / 400.4 MiB（几何 only，无贴图）单包；整包一次加载本地 2.67 s、JS heap 432 MB；active tris = 当前 streaming 基线中位数的 **17.9×**；丢 landmark LOD0/LOD1/HLOD 与 route streaming；terrain 按 s 分块后单 chunk bbox 覆盖整座山并出现拼布洞。 |
| 接缝问题要靠合并视觉解决？ | **不用。** 根因是碰撞 ramp 3 列 vs 视觉 deck 13 列（不同源）。W44 已按本 study 的发现把 union route-ground 扩成 13 列 + 65 段 road-shoulder（已落盘 d38126de）→ ±2.5..6.5 m void 0；这是更便宜的“视觉↔碰撞同源”。 |
| 多 chunk 静态合并可行？ | **技术可行**：66 个 s-cell chunk 合并 GLB，单 chunk median 33.7k tris/3.3 MB，加载 65–160 ms；但只建议做离线/概览原型，或下一步的 **ground-only** 融合层，不建议替换现有视觉/LOD 流式。 |
| 需要 single source 的最小方案 | 每 chunk 一个 **ground-only** 融合网格（near-route terrain corridor + 13-col deck + stairs + landmark ground）同时喂 visual + collision；建筑/树/细节仍走 LOD0/LOD1/HLOD。 |

**数值锚点**（full route, `quality=standard`）：core static = **4,653,131 tris / 8,271,883 verts**；合并 GLB = **419,889,616 B**（400.4 MiB）。W31 union full（b96）= 472,331 tris / 16.93 MB；W44 后 full union = 911,772 tris / 22.72 MB（total 943,166 / 2,818 / 24.18 MB）。

**快照说明**：任务给定基线是 world `b96bf9bae2acf55e`；本 study 期间 W43/W44 落地，最终 world 为 `d38126de356a2a8b`（union `ff9096d9165c127a`）。合并原型构建于中间态 `1bfe2e56f93e0734`（与 b96 的 tri 计数一致，仅关帝庙已位移），**不含 W44 shoulder 视觉**；W44 后若把 shoulder GLB 也并入，合并 core = 4,815,695 tris / ~424.5 MB。下文除特别标注外均为 b96/原型快照。

## 1. 范围与方法

- **范围（full 路线，默认 standard tier）**：route visual（含 W23 台阶 / W33 斜坡 deck 的全部 89 个 GLB record）+ 26 个 landmark LOD0 + landscape terrain（main+zones+benches+rims）+ W4 city-street（3 chunk）+ W18 street-C mainline（3 chunk）。
- **排除**：avatar、NPC pop、living FX、scenery FX/weather、banners、UI/audio；**静态但本轮未并入**：古松 15 株（132,513 tris）、6 个 interiors（4,698 tris）、HLOD 回退（~50k tris）、roadside vegetation 实例（≈7,051 inst / ≈208k tris，实例化、按 s-zone 流式）。
- **工具**：Node（`@gltf-transform` 只用于读取试验；合并是自写 raw-GLB 读取 + 顶点/索引拼接 + 最小 GLB writer，1.5 s 完成 66 chunk）；standalone Babylon 9 viewer（`scene.useRightHandedSystem=true`，与 `src/game/quality.ts:144` 一致；1 material/chunk，调色板顶点色 = 来源：terrain 土黄 / route 浅灰 / landmark 米橙 / city / streetC）。
- **不改 public/data / world-src**：所有 GLB、候选 doc、截图都在 `.tmp/pano-w45/`；evidence 为最终拷贝。

## 2. 静态资产盘点（`evidence/pano-w45/inventory.json`）

| 类别 | 文件数 | tris | verts | bytes | 备注 |
|---|---:|---:|---:|---:|---|
| route visual（full 65 cell 的 89 record） | 89 | 2,220,372 | 4,187,960 | 211,278,856 | 另有外链贴图 **186,765,576 B**（v4/textures） |
| 26 × landmark LOD0 | 26 | 1,963,697 | 3,448,646 | 276,438,000 | 内嵌图 150,151,261 B；1,842 primitives |
| terrain standard | — | 215,402 | 151,587 | 1,158,898 | main 80,732（已挖 conflict-zone 洞）+ zone 71,536 + bench 57,046 + rim 6,088 |
| city-street（W4） | 3 | 185,870 | 372,820 | 22,641,740 | 含贴图 |
| street-C mainline（W18） | 3 | 67,790 | 135,990 | 10,815,424 | 含贴图 |
| **core 合计** | 115 GLB + 1 terrain | **4,653,131** | **8,271,883** | **522,332,918** | 源 GLB/JSON；+ route 贴图后 ≈ **709 MB** |

排除的静态候选：古松 standard 132,513 tris / 6.37 MB（high 780,472）；interiors 4,698 tris / 0.63 MB；HLOD ~50k tris / 1.07 MB；vegetation 实例 ≈208k tris。

W44 落地后（d381）：route visual 2,382,936 tris / 215,913,184 B（+65 road-shoulder record，162,564 tris / 4,634,328 B）；union 943,166 tris / 2,818 proxies / 24,181,485 B。

## 3. 原型 A：66-chunk 静态合并 GLB

### 3.1 做法

- chunk = W31 的 66 个 full cell（s 区间相同，`full-000..full-065`）。
- route visual → 本 cell；landmark LOD0 → 按其 `attraction.s` 所在 cell（**整座 LOD0**，不按三角形切）；city-street / street-C → 按 chunk 中点 s 归入；terrain → 三角形三顶点 nearest-s 的均值 → cell（与 W31 union 同一 nearest-s 规则；nearest 用 24 行采样 + ±48 行细化，快 60×）。
- 每 chunk 写 1 个 geometry-only GLB：POSITION/NORMAL/TEXCOORD_0/COLOR_0(float3 调色板) + Uint32 indices，1 个 PBR 材质（unlit 调色板色），无贴图。

### 3.2 结果

- **66 chunk · 4,653,131 tris · 8,271,883 verts · 419,889,616 B（400.4 MiB）**；构建 1.5 s。
- per chunk（`merged-manifest.json`）：median **33,695 tris / 3.30 MB**；p25 13,248；p75 103,542；p90 196,827；max **241,026 tris / 23.59 MB（full-037 五大夫松/云步桥）**；min 5,528（full-023）。
- 最大 10 chunk：037 241k / 061 236k / 009 233k / 038 226k / 000 205k / 019 204k / 008 197k / 040 180k / 015 157k / 030 152k。
- 归因：full-000 几乎全是 daimiao LOD0（198,135）；full-061 含 bixiaci LOD0 196,340；full-009 含 yitianmen 30,100 + hongmengong 175,170 + 台阶视觉 23,598；full-037 含 wudafusong 75,322 + wangrensong 19,648。

### 3.3 截图（`evidence/pano-w45/shots/`）

- `merged-009-aerial.png` — 一个 mesh 里同时有：山体 terrain、白色 13 列 route deck（含台阶）、hongmengong + yitianmen LOD0 与树；
- `merged-009-road.png` — 路面视角：白色 deck + 古树/殿宇（全部一个 mesh）；
- `merged-000-daimiao.png` — 岱庙 LOD0 + terrain 同 chunk；
- `merged-061-bixiaci.png` — 碧霞祠 LOD0 + 盘山路 deck + terrain；
- `merged-065-riguanfeng.png`、`merged-037-wudafusong.png`；
- `merged-all66-aerial.png` — 66 chunk 全部加载后的整座山（4.65M tris）。

**截图暴露的问题**：单 chunk 的 terrain 有拼布洞（邻 chunk 的三角形未加载），bbox 覆盖整座山；这正是 “按 s 切 terrain” 不可直接上线的原因（见 §6）。

### 3.4 加载 / 性能（standalone viewer，1280×800，headless Chrome，ANGLE d3d11）

| case | load ms | tris | heap | avgFps | p50 / p95 ms | activeMeshes |
|---|---:|---:|---:|---:|---|---:|
| 单 chunk full-009 | 135–160 | 232,933 | 49 MB | 120 | 8.3 / 8.5 | 1 |
| 单 chunk full-000 | 96 | 204,662 | 43 MB | — | — | 1 |
| 单 chunk full-061 | 97–126 | 236,016 | 45 MB | — | — | 1 |
| 单 chunk full-065 | 65–72 | 46,771 | 33 MB | — | — | 1 |
| 单 chunk full-037 | 132–143 | 241,026 | 51 MB | — | — | 1 |
| **全 66 chunk（= 整世界）** | **2,670** | **4,653,131** | **432 MB** | **108.7** | **8.4 / 16.6** | **66** |

> viewer 没有贴图/LOD；本机 headless 的 fps 只作工作量对照，不代表中端机保证。全 66 时 p95 16.6 ms（有 16.7 ms 档的抖动）。

### 3.5 当前 streaming baseline（10 站点，settled；`runtime-baseline-settled.json`）

10 个 s 站点：0 / 600 / 1000 / 1850 / 3000 / 5000 / 7000 / 8500 / 9500 / 9880；每次 teleport 后等 8.5 s（teleportHold 5 s + evictGrace 2 s）再测。

- **enabled+visible tris**：median **260,517**（216k–471k，mean 297,564）；total（含隐藏 collision temp meshes）median 566,236（434k–850k）。
- mesh count 293–800；heap **140–319 MB**（median 189, mean 200）；avgFps 102.8–119；p95 8.5–18.9 ms。
- 全合并 active tris 4.65M = baseline enTri median 的 **17.9×**，= max(471k) 的 9.9×。

## 4. 视觉↔碰撞同源：13 列 wide ramp + 过渡带（W44 已采纳）

### 4.1 关键发现

`world.v4.routes.full.visualSource` / `full-profile.lats + crossSectionDy`：视觉 deck 是 **13 列**，lats = `[-6.5,-5.5,-4.5,-3.2,-2.3,-1.6,0,1.6,2.3,3.2,4.5,5.5,6.5]`，dy = `[-0.807,-0.567,-0.327,-0.015,0,0.018,0.035,0.018,0,-0.015,-0.327,-0.567,-0.807]`。W31 union 的 route-ground ramp 只有 **3 列** `[-2.3,0,2.3]` / `[0,0.035,0]`。
→ ±2.3 m 外的 top ground 立刻落回 terrain（约 −1.3 m）或 void。

### 4.2 候选：`wide-ramp`（65 full chunk collider doc；full-000  courtyard cut 没有 route-ground ramp）

- 把 union doc 中 route-ground 的 `shape.lats/dys` 换成 full-profile 13 列，rows 原样不动；其余 proxy 逐字节不变。→ `.tmp/pano-w45/proto/wide-ramp/*.collider-proxy.json`（65 份，12,360,656 B）。
- ramp tris：**(rows−1)×2×(lats−1)**：55,376 → 332,256（+276,880）；union full 472,331 → 749,211。
- 结构校验 `validateColliderProxyDocument`：union 文档本来就有 896 个严格错误；候选 **896→896、0 docs changed**（无新增）。
- **W44 已落地等价改动**（`build-walkable-union.mjs`），之后又加 65 段 shoulder trimesh（162,564 tris）→ full union 911,772 tris · 1,765 proxies · 22.72 MB；total 943,166 / 2,818 / 24.18 MB；spatialAssembly 22/22、W31 e2e 87/87 在 d381 上 PASS。

### 4.3 Lateral 0–8 m 采样（`lateral-analysis.json`, 图 `shots/lateral-before-after.png`）

202,692 samples = 65 chunk（ramp rows 抽样）× 19 lats（0, ±2.3, ±2.5, ±3.2, ±4.5, ±5.5, ±6.5, ±7, ±7.5, ±8）；`GroundSampler` top ground − row.y。

| lat | before mean | after mean | before <−1m / void | after <−1m / void |
|---:|---:|---:|---:|---:|
| ±2.3 | 0 | 0 | 0 / 0 | 0 / 0 |
| **±2.5** | **−1.76 / −1.78** | **−0.003** | 8,316 / 483（+）· 8,272 / 513（−） | **0 / 0** |
| ±3.2 | −1.72 | −0.014 | 8,233 | 0 |
| ±4.5 | −1.56 | −0.30 | 6,820 | 0 |
| ±5.5 | −1.44 | −0.43 | 6,701 | 0 |
| ±6.5 | −1.37 | **−0.56**（min −0.81） | 6,786 | 0 |
| ±7.0 | −1.34 | −1.33 | 6,712 | 6,671 |
| ±8.0 | −1.31 | −1.31 | 7,218 | 7,192 |

### 4.4 6.5→terrain 过渡带（`transition-analysis.json`）

wide ramp 到 ±6.5 m 结束（edge y = row−0.807）。再往外：
- 6.75 m：median **−1.15 m**（p05 −4.03），mean −1.42；→ 从 edge 出 0.34 m step；
- 8 m：median −1.15，p05 −3.70，**26.8% 样本 <−2 m**；
- `playerController.ts:258 maxStepHeight = 0.26` → **0.34 m 台阶回程上不去**。
→ 建议：**road-shoulder 过渡带**把 deck edge 接到 terrain 落点（W44 已实现：65 chunk，每行两侧各 4 列 t=0/1/3/2/3/1 → 162,564 tris；`w44.shoulderSmooth` p99 0.19 m、p999 1.21 m、>0.45 m 0.39%；coverage void 1.34%、gap rows 4.15%（terrain 无落点处））。

## 5. 与 union 对照（同一 66-chunk s 分区）

| 指标 | W31 union full（b96） | wide-ramp 候选 | W44 后 full union | **merged static（本原型）** |
|---|---:|---:|---:|---:|
| tris | 472,331 | 749,211 | 911,772 | **4,653,131** |
| proxies | 1,700 | 1,700 | 1,765 | — |
| doc bytes | 16,930,103 | — | 22,720,267 | **419,889,616**（GLB） |
| avg per chunk tris | 7,157 | 11,352 | 13,814 | **70,502**（median 33,695） |
| 覆盖 | collision only | collision only | + shoulder trimesh | visual（调色板 geometry only） |

- merged / union(b96) = **9.86× tris, 24.8× bytes**；merged / union(W44) = 5.1× tris。
- 面积/语义也不是同一层：union 只含 ground/solid/rail；merged 含全部视觉（含 LOD0 建筑细节、树叶、装饰）。
- union 已有 13-col ramp + shoulder = 视觉 deck 与碰撞 ramp **同源**（同一 full-profile lats/dys、同一 rows）；再合并全视觉并不会让碰撞更准，只会把碰撞 body 从 0.94M tris 推高到 4.65M tris（参考：full-000 现 116 proxies / 136k tris → boot physicsMs 436；线性外推 4.65M tris 约 15 s+，不可取）。

## 6. 接缝 / 失败模式（为什么“单模型”本身不解决）

1. **接缝是 collision 源的问题**：视觉本身在 ±6.5 m 是连续的 13 列 deck（dy −0.807 缓降）。把视觉合并不改 collision 仍会掉；反过来把 collision 改成 13 列（W44）就够了。
2. **terrain 按 s 分区 ≠ 空间分区**：`nearest-s` 把山体四面八方的三角形分给最近的 s-cell → 单 chunk bbox 可达整座山（full-009 x −12,776..7,082, z −4,203..1,839），frustum culling 失效；只加载邻 chunk 时 terrain 是拼布洞（见 `merged-009-aerial.png` 的锯齿边缘）。真做 chunked merge 必须 terrain 空间 tiling + skirt。
3. **LOD 损失**：26 个 LOD0 全量 1.96M tris；现 streaming 只在 60 m（`lod0DistanceM`）内用 LOD0，否则 LOD1/HLOD。合并到 chunk 后，chunk 在内存即全 LOD0 → all-66 场景 active 4.65M（17.9× baseline enTri median）。
4. **材质/贴图**：26 LOD0 = 1,842 primitives、150 MB 内嵌贴图；route 外链 187 MB 贴图。合并 GLB 的贴图/材质去重、纹理图集、压缩都未做——真做出来体量和加载只会比 400 MiB 几何-only 更大。
5. **合并本身不省字节**：合并后 8.27M verts 与源同量级（未做 weld/dedup）；palette 顶点色 12 B/vert 占 ~99 MB。若去色（32 B/v）≈ 283 MB；quantize 后还能降，但没做。
6. **“视觉+碰撞同源”的直接做法（4.65M tris trimesh）不可行**：Havok body 建造成本按现有 136k tris/436 ms 外推 ≈ 15 s。应使用同源的 **ground-only** 子集（W44 已做：13-col ramp + shoulder = 332,256 + 162,564 tris）。

## 7. 决策 & 建议

1. **不把 one global static mesh 作为运行默认**（理由见 §0/§6）。W44 的 13 列 ramp + shoulder 已解决用户反馈的“路两边陷进去”，并且保持现有 streaming/LOD。
2. **本 study 的 wide-ramp candidate 已被 W44 采纳并集成**（d38126de）：不需要再单独合入；本目录 `wide-ramp/` 留作对照与可复现证据。
3. 如果后续仍想要“单一静态源”：做 **ground-only 融合层**（每 chunk：near-route terrain corridor + 13-col deck + stairs + landmark ground），**同一份网格**喂 visual 与 collision；建筑/树/细节继续 LOD0/LOD1/HLOD。可先以 W44 shoulder 为过渡。
4. 若只为“整山总览 / 影视镜头”：可直接用本原型的 66 merged chunk 全量加载（geometry-only 2.67 s 本地；真材质需另做）或真正的空间 terrain tiles；不要用于正常行走模式。
5. W44 残留（已披露）：shoulder coverage void 1.34%、gap rows 4.15%、少数 steep step（p999 1.21 m）在 terrain 洞/断崖处；如要清零，需要 terrain rebake 或 ground-only merged infill。

## 8. 文件 & 复现

- 文档：本文件；证据：`evidence/pano-w45/README.md` + JSON + `shots/` + `scripts/`。
- `.tmp/pano-w45/`：`build-merged.mjs`（66 chunk GLB）、`build-wide-ramp.mjs`（65 candidate doc）、`analyze-wide-ramp.mjs`、`analyze-transition.mjs`、`probe-viewer.mjs` / `viewer.html|js`、`probe-perf.mjs`、`probe-sites-settled.mjs`、`validate-wide-ramp-diff.mjs`、`chart.py`。
- 产物：`.tmp/pano-w45/proto/chunks/*.static.glb`（66）、`.tmp/pano-w45/proto/merged-manifest.json`、`.tmp/pano-w45/proto/wide-ramp/*`。
- 未改：`public/data/**`、`world-src/**`、`src/**`、`scripts/**`（W44 的改动全部属 world-unify）。
- 相关：`docs/plans/PANORAMA-W31-WORLD-V4.md`、`docs/plans/PANORAMA-W44-SURFACE-FUSION.md`、`evidence/pano-w44/`。

## 9. 局限

- 合并原型为 geometry-only 调色板（不是最终可发布素材）；没有做真实材质/贴图合并的加载基准。
- viewer fps 为单机 headless；不代表中端设备。
- baseline settled 采样发生在 W43/W44 rebake 期间（同一页面 teleport，8.5 s settle）；只作量级对照，不作 gate。
- terrain 拼接规则与 W31 union 相同（nearest-s），没有做空间 tiling；拼布洞是原型固有的，不是要交付的最终视觉。