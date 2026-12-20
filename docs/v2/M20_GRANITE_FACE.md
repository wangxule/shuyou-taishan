# M20 — 无接缝花岗岩面砖（granite_face_a/b/c）

> texture-builder · 2026-12-20 11:14 · 衔接 M19 几何（矩形石块 + 几何接缝）· timebox 15min
> 用户：台阶是矩形方块石；**贴图里烘焙的 Voronoi 缝方向不对**（缝应垂直于台阶方向）。需要 **无烘焙缝** 的花岗岩面 tile，颗粒/颜色与主线 `granite_paving` 一致，缝由几何块缝提供。

## 结论

在 **`public/v4/textures/granite_face/`** 新增 3 个 **seam-free** 2048² tile（`granite_face_a/b/c`），由主线 `granite_paving` a/b/c 的**石块内部**采样 + 环面拼贴而来；**不含任何烘焙的 Voronoi 缝/边**（dark<95 像素 0.1–0.2%）。UV/repeat 与 granite_paving 完全相同（4 m × 4 m，u=lat/4；v=局部踏深/4）→ 直接替换材质即可，M19 几何缝（2 cm 块缝）负责所有缝。

![M20 source comparison](screenshots/m20-source-compare.jpg)
![M20 preview grid](screenshots/m20-preview-grid.jpg)

## 文件

```
public/v4/textures/granite_face/
├─ granite_face_a_{albedo,normal,roughness,orm}.png   # 2048², from granite_paving a
├─ granite_face_b_{albedo,normal,roughness,orm}.png   # 2048², from granite_paving b
├─ granite_face_c_{albedo,normal,roughness,orm}.png   # 2048², from granite_paving c
├─ textures-manifest.json                          # 3 sets: stats / seam / normal / sha
├─ preview-grid.jpg  /  source-compare.jpg
└─ README.md
docs/v2/screenshots/m20-preview-grid.jpg, m20-source-compare.jpg
scripts/v4/textures/build_granite_face.py, m20_previews.py, validate_granite_face.py
```

## 怎么来的（只取石块内部）

1. 读 `public/v4/textures/granite_paving/granite_paving{,_b,_c}_{albedo,normal,roughness}.png`（M14 主线 a/b/c）。
2. **石头掩码**：albedo 亮度 >100 为石面；`gauss_blur(mask,22px) > 0.975` 腐蚀 → 只保留距缝/倒角 >~40px 的内部（约 55–58% 面积）。
3. 在内部用 160px 窗口（stride 32）找出全部合法 patch（a 335 / b 278 / c 181 → 随机取 120），**albedo/normal/roughness 同一批 patch**。
4. **环面羽化拼贴**（`m14_photo.quilt`, stride 80）到 **2048²**；相同 seed → albedo/normal/roughness 位置对齐、无缝（U/V 取模）。
5. **对比度/法线强度还原**（拼贴重叠平均会把细节压软）：
   - albedo：线性缩放到源石块内部 face 的均值/std（a std ×1.51、b ×1.53、c ×1.37），通道均值对齐 face 均值；
   - normal：对 nx,ny 乘 k，使 mean nz 回到源 face 的 0.941–0.944（k≈1.6）；再归一化；
   - roughness：对齐源 face 均值/std。
6. 输出 albedo / normal(OpenGL +Y) / roughness / orm（R255, G=rough, B=0）。**没有添加任何 procedural 像素**。

## 指标（manifest，validate 重算）

| id | 源 | 分辨率 | repeat | mean sRGB | lum span | rough mean | p95 tilt | mean nz | seam max | dark<95 |
|---|---|---|---|---|---|---|---|---|---|---|
| granite_face_a | granite_paving | 2048² | 4×4 m | 133,132,123 | 28 | 0.622 | 34.2° | 0.941 | 1.185 | 0.13% |
| granite_face_b | granite_paving_b | 2048² | 4×4 m | 133,128,117 | 26 | 0.613 | 32.5° | 0.943 | 1.284 | 0.19% |
| granite_face_c | granite_paving_c | 2048² | 4×4 m | 131,128,120 | 27 | 0.613 | 33.4° | 0.944 | 1.150 | 0.10% |

源 face 内部：mean 128/126/126、std 11.15/10.5/10.5 → 还原后 tile 的 span 26–28（无接缝 tile 本来就没有缝的暗部对比）；颜色与源 a/b/c 的灰暖色一致（b 略暖、c 偏冷灰）。

## 给 world-builder 的接线（已消息）

- 文件：`public/v4/textures/granite_face/granite_face_{a,b,c}_{albedo,normal,roughness,orm}.png`（2048²）。
- URIs 示例：`../textures/granite_face/granite_face_a_albedo.png`、`_normal.png`、`_orm.png`（替换原 `../textures/granite_paving/granite_paving*`）。
- **repeatMeters [4.0, 4.0]，tilingAxes uv，U+V 均无缝**（seam ≤1.28）；`normalTexture.scale=1.0`；ORM 同旧约定（metallicRoughnessTexture + metallicFactor 1 + roughnessFactor 1）。
- 贴图是**统计均匀**的（无亮带/暗带）→ **可去掉 per-variant v-band 偏移**：u=lat/4（随机 u 偏移/flip 仍可）、v=(s−stepStart)/4；任何 v band 都行。几何块缝（2cm）负责缝的方向（垂直于台阶）。
- 对应关系：a←granite_paving a（浅灰）、b←granite_paving b、c←granite_paving c；可继续按块随机 a/b/c + tint/UV 偏移。

## 验证

`python scripts/v4/textures/validate_granite_face.py` → **sets 3 / files 12 / max seam 1.284 / PASS**（sha、尺寸、normal 单位长、ORM 一致、seam≤1.5、无暗缝 (<95 像素 ≤0.5%)、预览存在）。

## 已知

- 去掉缝后 tile 本身对比更低（span 26–28 vs 主线含缝 31–34）：这是无接缝 face 的正常状态；颗粒靠 normal（nz 0.941 与源 face 相同）+ 引擎光照体现。
- 来自 M14 granite_paving（photo high-pass 的灰暖花岗岩），不是 M15 照片包；按 lead 指定“derived from mainline granite_paving”。
- 若 M19 使用 per-variant 亮带偏移遇暗块：新 tile 无亮暗带，可去掉该偏移。
