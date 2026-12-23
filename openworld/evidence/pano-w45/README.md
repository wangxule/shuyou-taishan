# evidence/pano-w45 — W45 单一大静态世界网格：可行性 + 原型

> task-162 · owner **world-merge-study** · 2026-12-21 · 不改 world/public data（全部原型在 `.tmp/pano-w45/`）。
> 设计/报告：`docs/plans/PANORAMA-W45-STATIC-MERGE-FEASIBILITY.md`。

## 快照说明（world 在本 study 期间被 W43/W44 重烘）

| 时点 | world contentHash | 说明 |
|---|---|---|
| study 起点（任务基线） | **b96bf9bae2acf55e** | union 790d038a56d15c2f · profile 2ad6f730da7c47ac |
| 合并原型构建时 | 1bfe2e56f93e0734 | W43/W44 rebake 中间态；tri 计数与 b96 相同（仅关帝庙已位移→ LOD0 bytes 276,420,608） |
| W44 落地后（最终） | **d38126de356a2a8b** | union ff9096d9165c127a · union bytes 24,181,485 · tris 943,166 · proxies 2,818；route visual +65 road-shoulder records（162,564 tris / 4,634,328 B） |

W44 已把本 study 在 17:25 左右发现的 **13 列视觉-碰撞同源 ramp** 采纳并落地（`build-walkable-union.mjs`），并追加 65 段 road-shoulder band；本 study 的 wide-ramp candidate 与 W44 落地数值一致（rampTris 55,376→332,256，+276,880）。

## 结论（一句话）

**不做“一个全局静态模型”当运行时默认**：接缝的根因是 collision ramp 只有 3 列、视觉 deck 是 13 列（不同源），W44 的 13 列 wide ramp + shoulder band 已经用 ~+40% union tris 修掉它，不需要合并全部视觉。
**chunked static merge（66 个 s-cell 合并 GLB）技术上可行**（4.65M tris / 400.4 MiB，几何-only；整包 66 chunk 本地 2.67 s 可加载），但：比 union 多 9.9× tris（W44 后 5.1×）/ 24.8× bytes；不含贴图材质；丢 LOD0/LOD1/HLOD 与 streaming；terrain 按 nearest-s 分块 → 单 chunk bbox 覆盖整座山、局部加载出现拼布洞。**只作为离线/概览原型保留，不作为运行路径**。

## 文件

| 文件 | 内容 |
|---|---|
| `summary.json` | 机器摘要：hash、关键数字、verdict |
| `decision.json` | 决策 + 证据 + 下一步 + 被否方案 |
| `inventory.json` | 静态资产盘点（tris/verts/bytes）：route visual / 26 LOD0 / terrain / city-street / street-C；排除的静态候选与动态物；W44 后 delta |
| `merged-manifest.json` | 66 chunk 合并原型 manifest（每 chunk tris/verts/bytes/bounds/来源拆分） |
| `viewer-stats.json` | 独立 Babylon viewer 加载/帧时：单 chunk（6 个）与 all-66 对比 |
| `viewer-perf.json` | 1 chunk vs 全 66 chunk 的 rAF 帧时 / render 时间 / heap 原始值 |
| `runtime-baseline-settled.json` | 当前 app（streaming union）10 个 s 站点 settled 基线：enTri/totalTri/mesh/heap/fps |
| `lateral-analysis.json` | **202,692 采样** · 65 full chunks × 19 lats：before(W31 3-col) / after(13-col wide ramp) 的 top-ground−route y、void、<−1m 计数 |
| `transition-analysis.json` | wide ramp 后 6.5→10 m 的过渡带落差（6.75m median −1.15m → 0.34m step） |
| `wide-ramp-manifest.json` | 65 份 wide-ramp candidate collider doc 的 sha16/bytes/rows/tris |
| `wide-ramp-validation.json` | 候选 doc 结构校验：baseline 896 errors → candidate 896（无新增，0 docs changed） |
| `seam-analysis.json` | lateral + transition 摘要（带 W44 落地后 shoulder 数字） |
| `shots/lateral-before-after.png` | 接缝 before/after 曲线 + <−1m 占比柱状图 |
| `shots/merged-*.png` | 合并 chunk 截图：009 俯视/路面、000 岱庙、061 碧霞祠、065 日观峰、037 五大夫松、all-66 远览 |
| `shots/baseline-settled-*.png` | 现 world 在 s=0 / 1850 / 9500 的基线截图 |
| `scripts/` | 原型脚本副本（build-merged / build-wide-ramp / analyze-wide-ramp / analyze-transition / viewer / probe-viewer / probe-sites-settled / validate-wide-ramp / chart.py） |

## 关键数字（快查）

- core static（full route, standard tier）= **4,653,131 tris / 8,271,883 verts**：route visual 2,220,372 tris（89 GLB, 211,278,856 B）+ 26×landmark LOD0 1,963,697 tris（276,438,000 B, 内嵌图 150,151,261 B）+ terrain standard 215,402 tris + city-street 185,870 tris + street-C 67,790 tris。源 GLB/JSON = 522,332,918 B（另 route 外链贴图 186,765,576 B、terrain jpg 0.27 MB）→ 约 709 MB。
- 合并原型：**66 chunk · 419,889,616 B（400.4 MiB）· 4,653,131 tris · 8,271,883 verts**，geometry-only（POSITION/NORMAL/UV/COLOR_0 float，调色板顶点色），1 material/chunk，无贴图。
- per chunk：median 33,695 tris / 3.30 MB；p75 103,542；max **241,026 tris / 23.59 MB (full-037)**；min 5,528 (full-023)。top: 037 241k · 061 236k · 009 233k · 038 226k · 000 205k。
- viewer（右侧坐标系 = `scene.useRightHandedSystem=true`，与生产一致）：单 009 chunk 加载 135–160 ms / heap +约 25–30MB；6 个单 chunk 65–160 ms。**全 66 chunk 一次加载 2,670 ms，heap 432 MB，avg 108.7 fps（p50 8.4 ms, p95 16.6 ms）**。
- 当前 baseline（10 站点 settled）：enTri median **260,517**（216k–471k），totalTri median 566,236，heap median 189 MB（mean 200; 140–319），avgFps 102.8–119。→ 全合并 active tris = baseline median 的 **17.9×**。
- union full（b96）：472,331 tris · 1,700 proxies · 16,930,103 B；W44 后 full：911,772 tris · 1,765 proxies · 22,720,267 B（total union 943,166 / 2,818 / 24,181,485）。merged = union(b96) 的 9.86× tris / 24.8× bytes。
- **接缝（wide ramp）**：±2.5m before mean −1.755 m（8.2–8.7k/10.7k 样本 <−1m；void 483/513）→ after mean −0.003 m（0 <−1m；void 0）。±6.5m after mean −0.56 m（min −0.81）。
- **过渡带**：6.75m 起 terrain 中位 −1.15 m → 0.34 m step；player `maxStepHeight=0.26`；|lat|=8 有 26.8% terrain <−2m（p05 −3.7m）。→ W44 shoulder band 已补（p99 step 0.19 m；coverage void 1.34%；gap rows 4.15%）。

## 复现（不改 public）

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
node --max-old-space-size=8192 .tmp\pano-w45\build-merged.mjs      # 66 chunk GLB -> .tmp/pano-w45/proto/chunks
node .tmp\pano-w45\build-wide-ramp.mjs                             # 65 wide-ramp candidate docs -> .tmp/pano-w45/proto/wide-ramp
node .tmp\pano-w45\analyze-wide-ramp.mjs                          # lateral 0..8m before/after
node .tmp\pano-w45\analyze-transition.mjs                          # 6.5..10m transition band
node .tmp\pano-w45\probe-viewer.mjs '<views json>'                 # viewer 截图/加载统计 (需 vite dev on 4198)
node .tmp\pano-w45\probe-perf.mjs                                  # one vs all-66 fps
node .tmp\pano-w45\probe-sites-settled.mjs                        # baseline 10 sites (8.5s settle)
```

## 限制与诚实披露

1. 合并原型是 **geometry-only palette-colour**；未做材质/贴图合并（26 LOD0 = 1,842 primitives、150MB 内嵌图；route 外链贴图 187MB）。真实视觉合并的 bytes/加载会显著更高，未做基准。
2. viewer 的 fps 是 Windows headless Chrome（ANGLE d3d11）**工作负载对比**，不是中端设备保证；all-66 的 p95 16.6ms 说明存在 frame-time 抖动。
3. 66 chunk 的 terrain 按 triangle centroid nearest-s 分区（与 W31 union 同规则）：单 chunk bbox 覆盖整座山（如 full-009 x −12,776..7,082），部分加载时 terrain 有拼布洞（截图可见）。若真要做 chunked merge，terrain 需空间 tiling（本轮未做）。
4. baseline settled 是在 W43/W44 rebake 期间同页 teleport 采样（8.5s settle）；只做量级对照，不作 hash-pinned gate。
5. wide-ramp candidate 的 65 份 doc 与 W44 已集成版等价（W44 直接在 union builder 中做，另加 shoulder）；本项目未修改 public/data。
6. strict `validateColliderProxyDocument` 对 union 文档本身就有 896 个既有错误（duplicate tri 502 / pattern 372 / budget 20 等）；candidate 不新增任何错误（896→896，0 docs changed）。