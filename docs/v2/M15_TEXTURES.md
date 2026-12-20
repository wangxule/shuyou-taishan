# M15 真实照片像素材质包 v4（textures-v4）

> `task-71` 续作 · texture-builder · 2026-12-19 · 时间盒 16:31–17:01
> 新素材：`docs/v2/references-m15/{29,39,61,70,09,31,22}.jpg`（百度 CDN 高分辨率实拍，index.json 记来源）。
> **M16 校准（2026-12-20 10:20）**：用户提供 3 张新参考 `docs/v2/references-m16/`（粗粒花岗岩 granule、灰、无木纹）。只对 `stair_tread_photo_a` / `_b` 做了**原地最小校准**（同 id、同路径、同 UV/repeat 1.6×1.6 uv）：a 改用 **ref-01 + ref-03**，b 改用 **ref-02**；其余 4 套未动。详见 [M16_TEXTURES.md](M16_TEXTURES.md)。M15 引擎截图是校准前（16:39 包）的，world-builder 将用新 a/b 重拍 M16 60m。
> 用户/lead 最新方向：**直接用真实照片像素**（透视校正/裁切真实踏面、踏鼻、块缝、毛石栏墙、压顶石、铺地），不再只做 procedural 调色/high-pass。

**M15 包在 `public/v4/textures-v4/`，不改动 M14 的 `public/v4/textures/`。** 6 个 set / 24 张 PNG（albedo+normal+roughness+orm），共 ~70.3 MiB。

![M15 source crop comparison](screenshots/m15-source-crops-m15.jpg)
![M15 preview grid](screenshots/m15-preview-grid.jpg)

## 1. 6 个 set（真实照片像素）

| id | 来源照片（裁切框） | 像素 | repeatMeters | tiling | 内容 |
|---|---|---|---|---|---|
| `stair_tread_photo_a` | **M16 ref-01** [30,650,930,1177] + **ref-03** [0,330,500,667]（原 29.jpg） | 2048² | 1.6×1.6 m | uv | **粗粒灰花岗岩**（M16 校准：granule、无木纹）**真实石块踏面**；连续 UV（world-builder 实测） |
| `stair_tread_photo_b` | **M16 ref-02** [0,520,690,920]（原 39.jpg） | 2048² | 1.6×1.6 m | uv | **暮色粗粒灰花岗岩**（M16 校准）；可与 a 交替 |
| `stair_riser_photo` | 29.jpg + 39.jpg 低亮度暗面 | 1024² | 1.6×0.4 m | uv | 踏面立面/阴面较粗糙暗石（做踢面 riser） |
| `parapet_cap_photo` | 70.jpg [1380,763,1920,962] QUAD 透视校正 | 2048×512 | 2.4×0.6 m | none（照片板） | 暖阳下的**真实压顶石**（顶面 + 前棱 + 裂缝/接缝），亮度对比已校准 |
| `parapet_rubble_photo` | 61.jpg [0,1040,480,1440] + 70.jpg [1380,860,1900,1400] | 2048×1024 | 2.4×1.2 m | u | **真实毛石砌墙**（饱和度和纹理过滤去掉手杖/扶手）→ 拼贴；沿路可平铺 |
| `paving_photo` | 61.jpg [310,970,1790,1440] 前景铺地 | 2048×1024 | 2.4×1.2 m（名义） | none（照片板） | 61 的真实花岗岩板铺装（真实板缝、凿痕、颗粒），对比校准 |

## 2. 做法（照片像素 → albedo / normal / roughness）

`scripts/v4/textures/build_textures_v4.py`（+ `m14_photo.py` 的 toroidal 拼贴）：
1. **裁切/校正**：直接从 `docs/v2/references-m15/<n>.jpg` 取高分辨率裁切；压顶石用 PIL `QUAD` 把 70.jpg 的斜向压顶带透视校成 2048×512。
2. **选块**：在裁切里随机取 192–256 px 小片，按亮度均值/方差/暗部比例/梯度（台阶、块缝、扶手、人物、植被等）过滤；`stair_tread_photo_a` 用 64 块 256² 来自 29 的亮石块面（避开阴影/接缝），`_b` 同理 39。
3. **亮度校准（不是重绘）**：每块把亮度均值/方差对齐到目标灰（如 [137,131,120]，std 26），通道均值拉到同一中性；加 ±6% 的块间明暗微差（保留天然石色冷暖）。**albedo 像素仍来自照片**（拼贴羽化处是唯一混合）。
4. **拼贴**：1024² 环面羽化拼贴（192–256 块，stride=half），bicubic 放大 2048；`parapet_rubble` 直接 2048 拼贴后裁 2048×1024。
5. **normal**：照片亮度 → high-pass（σ26，占 0.70）+ micro（σ1.6，占 0.30）→ 高度场 → OpenGL 切线法线，p95 倾角 32–38°（strength 0.53–0.85）；**不是** procedural 噪声。
6. **roughness**：0.48 + 0.28·(1−lum) + 0.18·hf（hf=σ4 高频幅值，p95 归一化）；亮/平滑石面低，暗/粗石面高。
7. **ORM**：R255 / G=roughness / B=0（与 M14 相同用法）。
8. **接缝**：uv 的 4 套（a/b/riser/rubble）滚到最佳 wrap 点并在 U 缝 64px 交叉融合；U 向 seam 比 ≈0（完美 U 拼贴），V 向 1.16–1.24（<1.5）。cap/paving 是照片板，**不宣称无缝**（tilingAxes none，用单块/贴片方式映射）。

## 3. 实测指标（manifest，validate 重算一致）

| id | 分辨率 | repeat | tiling | mean sRGB | lum span | rough mean (p5–p95) | p95 tilt | strength | max seam（平铺轴） |
|---|---|---|---|---|---|---|---|---|---|
| stair_tread_photo_a | 2048² | 1.6×1.6 | uv | **132,130,125** | **47** | 0.665 (0.588–0.800) | 34.0° | 0.507 | **1.425** |
| stair_tread_photo_b | 2048² | 1.6×1.6 | uv | **117,115,110** | **40** | 0.748 (0.667–0.890) | 34.0° | 0.528 | **1.327** |
| stair_riser_photo | 1024² | 1.6×0.4 | uv | 89,87,81 | 34 | 0.824 (0.757–0.949) | 36.0° | 0.532 | 0.999 |
| parapet_cap_photo | 2048×512 | 2.4×0.6 | none | 147,139,128 | 56 | 0.636 (0.557–0.800) | 32.0° | 0.853 | —（照片板） |
| parapet_rubble_photo | 2048×1024 | 2.4×1.2 | u | 112,104,92 | 43 | 0.782 (0.706–0.925) | 38.0° | 0.603 | 0.0（U；V 3.69 非平铺轴） |
| paving_photo | 2048×1024 | 2.4×1.2 | none | 153,149,146 | 56 | 0.637 (0.565–0.773) | 32.0° | 0.620 | —（照片板） |

对比：M14 stair 平均 133,129,121 span 26；M15 a 137,131,120 span 41（照片自带的磨损/块缘反差），更“真”。

## 4. 接线（world-builder 已实接，2026-12-19 16:40–16:41）

- 目录：`public/v4/textures-v4/<id>/<id>_{albedo,normal,roughness,orm}.png`；UV 约定 = 世界米 / repeatMeters；`normalTexture.scale=1.0`，ORM 走 metallicRoughnessTexture + metallicFactor 1 / roughnessFactor 1。
- **已接（M15 60 m 样板）**：`stair_tread_photo_a`（**连续 UV**，ou=ov=0；见下）、`parapet_rubble_photo`、`parapet_cap_photo`；`paving_photo` 只作 spec（未上网格）。
- **未接（下一轮可用）**：`stair_tread_photo_b`（湿/暗石，可与 a 按 step hash 交替）、`stair_riser_photo`（踢面）。
- **stair_tread_photo_a UV 试验**：先前建议的 per-block UV 偏移（1.6 / 0.35 / 0.4 m）在引擎里出现“被面拼布”对比，world-builder 最终改成 **连续 UV（ou=ov=0）+ 逐块 tint ±1.5%**；块感来自几何 4 cm 缝 + 逐块 dy/tilt/chip（不是靠贴图 hash）。→ 后续若要打破 1.6 m 重复，建议改用**相邻块交替 a/b** 或按 4–8 m 段切换变体，而不是块内 UV 偏移。
- **parapet_rubble_photo**：`u=s/2.4` 沿路，`v` 跨墙高（U 可平铺）。
- **parapet_cap_photo**：2048×512 照片板（2.4×0.6 m 名义），沿压顶长度铺，按板高 v 跨 0.6 m；不无缝，跨多块用错位/每石 1:1。
- **paving_photo**：2048×1024 照片板（2.4×1.2 m 名义），用于前景铺地/平台；非无缝。
- **未 propagate**：world-builder 说明 M15 仅 60.4 m hero 样段（108 级）；man18 / allpaving 仍为 M14，待用户接受再传播。

## 5. 验证 + 引擎内 M15 截图

```powershell
& $PY scripts/v4/textures/build_textures_v4.py     # 6 sets, ~18 s
& $PY scripts/v4/textures/m15_previews.py          # preview-grid / source-crops + manifest preview
& $PY scripts/v4/textures/validate_textures_v4.py  # → sets: 6 files: 24 max seam 1.425 referenced: 37 → PASS
```

`validate_textures_v4.py`：6 个 set id 与预期一致；24 文件存在/字节/sha；尺寸与 manifest resolution 一致；normal 单位长（mean 1.000）；ORM G==rough/B==0/R==255；平铺轴 seam ≤1.5（最大 1.425，M16 a）；seamRatio 与重算一致；photo sources + cropFile 存在；预览存在；无未引用文件 → **PASS**。

**world-builder 引擎内 M15 截图（16:40:59–16:41:16，用当前 16:39:21 FINAL 包）**：`docs/v2/screenshots/m15-{hero,eye,eye2,nose,close,bal}.png`、`m15-lookdev-before-after.jpg`（M14 → M15 四组）；配套 `docs/v2/M15_REALISM_REDO.md`（几何：2–4 长条石块错缝踏面、逐块磨损/崩鼻、乱石栏墙 + 压顶石 + 圆管扶手；44,300 verts / 39,416 tris）。已接 set：**stair_tread_photo_a（连续 UV）、parapet_rubble_photo、parapet_cap_photo**（paving_photo 仅 spec）；未用：**stair_tread_photo_b、stair_riser_photo**。

![M15 in-world before/after](screenshots/m15-lookdev-before-after.jpg)

## 6. 来源与许可

- 高分辨率原图：`docs/v2/references-m15/*.jpg` + `index.json`（百度 CDN 搜索所得；来源为搜狐、百度百科、去哪儿/携程等第三方发布；原始标题/objurl/fromurl 见 index.json 与 manifest `photoDerivation.sources[]`）。**第三方版权归原作者，仅本项目非商业研究/演示使用，不再许可。**
- 使用裁切：29.jpg（[900,3200,3456,4608]）/ 39.jpg（[0,1400,3264,2448]）/ 61.jpg（[310,970,1790,1440] 铺地、[0,1040,480,1440] 毛石）/ 70.jpg（[1380,763,1920,962] 压顶 QUAD、[1380,860,1900,1400] 毛石）。逐条裁切在 `reference-crops/` 与 manifest。
- 证据：`source-crops-m15.jpg`（源裁切 → albedo 对照），`preview-grid.jpg`（albedo 拼贴/normal/roughness/lit），`preview-variants` 无（本轮按 lead 指定命名：a/b、riser、cap、rubble、paving）。

## 7. 已知限制

1. 拼贴是 photo-patch quilt：交界处是羽化混合（可能看到轻微重复肌理）。
2. `parapet_cap_photo` / `paving_photo` 是**非无缝照片板**（真实透视残留/亮调），不要 2×2 平铺；应作为单块或带偏移的贴片使用。
3. 压顶 QUAD 校正只做了近似（透视仍略有斜度）。
4. `parapet_rubble_photo` 采样已滤掉大部分手杖/扶手，但仍可能有个别扶手色斑；`stair_tread_photo_b` 有一块较亮的湿斑（来自照片）。
5. 已有 M15 引擎内 60 m 截图（见 §5）；仅 60 m 样板，未 propagate 全廊道。连续 UV 下 stair_tread_photo_a 1.6 m 重复仍可察觉（见 m15-eye）；可改用 a/b 交替或段级变体。
6. 未重做 cliff/大崖壁（本轮 lead 点名的是 stairs/riser/parapet/paving）；如需可后续从 09/31/29 的崖壁高分辨率裁切。

## 8. 复现

- 生成器 `scripts/v4/textures/build_textures_v4.py`（种子：a 1501–1503、b 1601–1603、riser 1701–1704、rubble 1801–1804、paving 无随机）；`m15_previews.py`；`validate_textures_v4.py`。
- 依赖：workspace Python（numpy 2.3.5 + Pillow 12.3.0）。全量重建 ~18 s。
- 旧包：M14 `public/v4/textures`（不动）；M13/r2 文档 `M12_TEXTURES.md` 标 superseded；M14 doc 顶部已加 M15 指向。
