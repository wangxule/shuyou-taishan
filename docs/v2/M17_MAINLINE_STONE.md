# M17 候选 — 60 m hero × 主线全路线同款石材（granite_paving Voronoi 4 m）

> 用户决定：不用专用 stair_tread_photo 贴图，改用「全路线主线贴图」的石头纹理；先看 60m 候选再决定
> 时间 2026-12-20 10:25–10:45 · **候选，未覆盖 M14 hero**（`yudao-man18-start-60m-v4.glb` 保持 M14 未动，sha 验证）

## 做了什么
- 几何 = **M14 稳定 hero 几何原样**（长条踏石板、磨损、崩口鼻缘、素面石栏墙）：13,213 v / 19,340 t。
- 材质 = **主线 allpaving 同一材质** `v4_paving_slab_all`（granite_paving **c** variant — 即 allpaving chunk 41（s 8200–8292.9，覆盖本 60m）所用 variant；Voronoi 4×4 m albedo/normal/ORM，metallicFactor 1、roughnessFactor 1、normal 1.0）。
- UV = 与 allpaving 相同：**u = lat/4, v = s/4**（4 m repeat，global s）；石栏 u=s/4, v=(y−ground)/4。
- 不再使用 stair_tread_photo 贴图；无 rubble/rail 增量；中性日光 + anisotropy；eye-level 视图。

## 文件
- 候选 GLB：`public/v4/corridor/yudao-man18-start-60m-m17-mainline-stone.glb`（816,180 B）
- manifest：`corridor-v4-m17-manifest.json`；QA：`corridor-v4-m17-qa.json`（9/9 PASS）
- 预览：`preview-m17.html`（view=eye2|eye|hero|nose|close）
- 截图：`docs/v2/screenshots/m17-{hero,eye,eye2,nose,close,bal}.png` + `m17-vs-mainline.jpg`
- 生成器：`scripts/v4/build-corridor-v4-m17.mjs`

## QA 9/9 PASS
- 2 primitives (stairs+parapet) · 1 material v4_paving_slab_all · granite_paving_c albedo/normal/ORM
- verts/tris = 13,213 / 19,340（= M14 几何）· centerTopDev +0.018..0.030 · 108 steps（0–107）
- **current hero 仍为 M14**（corridor-v4-manifest schemaVersion m14-corridor-v4-1.0）

## 说明
- 当前候选是「主线石材铺在 M14 台阶几何上」。若用户想更像 mainline 截图那样的大块 Voronoi 石块，可再评估是否把 UV 缩放/旋转（当前完全同 allpaving 映射 u=lat/4, v=s/4）。
## 附加：lookdown 视图
- preview-m17.html?view=lookdown — 眼高 1.68m 向下看台阶（对齐 mainline 截屏视角）；截图 docs/v2/screenshots/m17-lookdown.png。
- 观察：因 UV = allpaving 同款 u=lat/4, v=s/4，台阶进深只有 0.56m → 纹理在踏面上被斜视压缩，眼平下呈纵向条纹感；俯视 hero 图可见花岗岩 Voronoi 质感。

