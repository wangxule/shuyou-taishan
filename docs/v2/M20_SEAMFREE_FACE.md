# M20 — M19 错缝块几何 + SEAM-FREE granite_face a/b/c（去掉烘焙 Voronoi 缝）

> 用户：M19 好多了，但 'seams inside the texture are wrong — seams should be perpendicular to stair direction' → 用 texture-builder 的新无缝花岗岩面贴图，只保留几何 2cm 块缝 + 级边。
> 2026-12-20 11:11–11:31 · 候选独立文件；**M14 hero 未动**；不 propagate。

## 改了什么（只换贴图）
- **几何 = M19 完全不变**：每级 2–4 长条石块错缝；joint = 成对列 ±1cm → 2 cm 几何缝（暗色 gap quad、−6 mm）；块顶平；chip ≤1.5 cm。缝线为 constant-lat 直线 → **严格垂直于台阶上行方向**（跨台阶宽度的横向缝）。
- **贴图 = texture-builder 新 SEAM-FREE granite_face a/b/c**（`public/v4/textures/granite_face/granite_face_{a,b,c}_{albedo,normal,orm}.png`，2048²，4 m repeat）：由 granite_paving 面的**内部**（joints/bevel 剔除）生成，无烘焙缝（最大 seam ratio 1.28；dark<95 像素 0.1–0.2%），均匀 → 不再有错向的 Voronoi 缝。
- 材质：`v4_granite_face_a/b/c`（3 个 stair primitive + parapet 用 a）；9 images；normal 1.0；ORM 不变。
- UV：保留 M18b/M19 规则（tread u=lat/4, v=局部踏深/4；riser dup verts v=heightDelta/4；wall u=s/4 v=y/4；cap u=lat/4 v=s/4）；**去掉旧的 bright-band v 偏移列表**（新贴图均匀无亮暗带）→ 每块 `ov` 直接 hash 随机 0..1（任意 local v band），u 偏移/flip/tint 保留。
- 顶点色 boost 2.8 保留（granite_face 均值 128–131 略高于 granite_paving 123–125，亮度 ok）。

## QA corridor-v4-m20-qa.json 9/9 PASS
- **50,776 v / 25,388 t / 2,544,332 B**（与 M19 相同拓扑）
- 4 primitives（3 stair variants + parapet）· 3 materials `v4_granite_face_a/b/c` · 9 images all `/granite_face/`（无 granite_paving）
- centerTopDev +0.018–0.030 · 108 steps · **hero M14 intact**

## 文件
- `public/v4/corridor/yudao-man18-start-60m-m20-seamfree-face.glb`；`corridor-v4-m20-manifest.json`；`corridor-v4-m20-qa.json`；`preview-m20.html`
- 截图 `docs/v2/screenshots/m20-{hero,eye,eye2,lookdown,nose,close}.png`；对比 `m20-vs-m19.jpg`（eye2/lookdown/hero 三组 before/after）
- 生成器 `scripts/v4/build-corridor-v4-m20.mjs`

## 备注
- 首次截图出现大块黑色：granite_face PNG 更大（5–8MB），3 个材质纹理解码未完成就截图 → 等待 3 s 后重拍正常（非几何问题）。
- texture-builder: granite_face 在 `public/v4/textures/granite_face/`（不是 textures-v4）；docs `docs/v2/M20_GRANITE_FACE.md`。