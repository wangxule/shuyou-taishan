# M15 御道写实重做 — 60 m 样板（2–4 长条石块错缝踏面 + 乱石石栏墙 + 压顶石 + 圆管扶手）

> 用户判 M14「not real」→ 按高分辨率实拍参考重做 60.4 m hero 样段
> 时间 2026-12-19 16:31–17:01 · 只做 60 m 样板（未 propagate）· v3 未动
> 参考：docs/v2/references-m15/{29,39,31,09,70,61,22}.jpg（3456×4608 等；index.json）

## 1. 参考照片里看到的事实（29/39/31/09）
- **踏面 = 每级 2–4 块长条矩形石块，横向错缝**（joint 位置逐级变化，不是通宽整板，也不是 Voronoi 拼花）。石块宽 ~0.6–2.3 m、深 ~0.56 m。
- 每块有独立磨损/色差；**鼻缘有崩口、缺角**，边线不齐。
- **石栏 = 乱石砌墙**（不规则毛石、3 层左右）+ 顶部**大块平整压顶石**（长 0.7–1.5 m、宽 ~0.5 m、厚 ~0.09 m，暖色）；墙内侧有**圆管金属扶手**（锈褐/深灰，小立柱支撑）。
- 花岗岩面颗粒粗、水渍/黑斑、缝隙积灰；中性日光下是灰—浅暖灰。

## 2. M15 改动（vs M14）
| | M14（被拒） | M15 |
|---|---|---|
| 踏面 | 每级 1 整条通宽板 | **2–4 块长条石块 + 错缝**：12 种 block pattern（joint 候选 −1.75/−1.2/−0.6/0/0.6/1.2/1.75），每级随机 → 错缝；joint 用**成对列**（±2 cm）→ 4 cm 深色凹缝 |
| 磨损 | 全级统一 wear | **逐块**：块内 tint 0.93–1.05、块整体 dy ±3 mm + tilt ±2 mm、**逐块鼻缘崩口**（前缘回缩 ≤8 cm、下落 1.5–5 cm） |
| 石栏 | 连续素面石墙（光滑长块） | **乱石砌墙**（3 层，0.26–0.60 m 宽乱石，逐块材质色）+ **大块压顶石板**（0.75–1.45 m 长 × 0.56 m 宽 × 0.09 m 厚）+ **圆管金属扶手**（r=0.024 8 边管，深锈金属 mat，1.9 m 小立柱） |
| 贴图 | M14 photo-grain 4 m 大 tile | **M15 实拍贴图包** public/v4/textures-v4/：stair_tread_photo_a（1.6 m，逐块 hash UV 偏移）、parapet_rubble_photo（2.4×1.2 m）、parapet_cap_photo（2.4×0.6 m）、paving_photo（2.4 m spec）；ORM；normal 1.0 |
| 光照 | 中性日光 | 保持中性日光（sky #aab6c2, sun 1.35, hemi 1.0, amb 0.16, exposure 0.84, max anisotropy） |

## 3. 数字 / QA
- **44,300 verts / 39,416 tris / 2,428,516 B**（stairs 12,124 v；rubble 21,048 v；cap 2,616 v；rail 8,512 v）
- primitives 4（stairs / rubble / cap / rail）；materials 5（含 paving spec + metal）
- centerTopDev **+0.018 … +0.030 m**；108 steps（0–107）；1633 profile steps 不变；s 8251.5→8311.9
- QA scripts/v4/qa-corridor-v4.mjs（已适配 4 prim / 5 mat）**11/11 PASS**
- 生成器：scripts/v4/build-corridor-v4-m15.mjs（V4_PHOTO=1）
- 备份（M14 hero）：.tmp/m14-before/；M14 版 GLB 已被 M15 覆盖（同路径）

## 4. 文件 / 预览
- public/v4/corridor/yudao-man18-start-60m-v4.glb（M15 重写）
- public/v4/corridor/corridor-v4-manifest.json（M15 features + m15 block）
- public/v4/corridor/preview.html（view=hero|close|nose|eye|eye2；中性日光）
- 截图：docs/v2/screenshots/m15-{hero,eye,eye2,nose,close,bal}.png；before/after：m15-lookdev-before-after.jpg
- 未 propagate：man18/allpaving 仍为 M14（待用户接受 M15 后再传播）

## 5. 验收点（对照参考）
- 29.jpg 前景：石阶 2–4 长条块错缝 + 斑驳颗粒 → M15 block pattern + photo 贴图
- 39.jpg：雾天深色石 + 左侧乱石墙 + 大压顶石 + 扶手 → M15 rubble/cap/rail
- 31/09：错缝踏面 + 乱石石栏墙 + 金属扶手
## 6. 最终贴图 / 截图（16:40）
- texture-builder M15 FINAL：public/v4/textures-v4（manifest 16:39:21；6 sets / 24 PNG / validator PASS）。已接线：stair_tread_photo_a、parapet_rubble_photo、parapet_cap_photo（paving_photo 仅 spec）。未用：stair_tread_photo_b、stair_riser_photo（下一轮可交替/立面用）。
- UV 试验：per-block UV offset（1.6 / 0.35 / 0.4 m）→ 出现「被面拼布」对比；最终 = 连续 UV（ou=ov=0）+ 逐块 tint ±1.5%，块感来自 4 cm joint 凹缝 + 逐块 dy/tilt/chip。
- 截图：docs/v2/screenshots/m15-{hero,eye,eye2,nose,close,bal}.png；before/after：m15-lookdev-before-after.jpg（M14 → M15 四组对照）。
- 文档：docs/v2/M15_TEXTURES.md（texture-builder）。
