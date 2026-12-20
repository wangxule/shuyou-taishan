# M16 贴图最小校准 — 粗粒灰花岗岩（stair_tread_photo_a/b）

> texture-builder · 2026-12-20 10:20 · 衔接 [M15_TEXTURES.md](M15_TEXTURES.md) · 配合 world-builder 的 M16 60 m 样板

## 结论

用户新给 3 张参考 `docs/v2/references-m16/`（**粗粒花岗岩 granule、灰色、无木纹**）。**只对 `stair_tread_photo_a` / `stair_tread_photo_b` 做了原地最小校准**（同 id、同路径、同 UV/repeat 1.6×1.6 uv、同 tiling），其余 4 套（riser/cap/rubble/paving）未动。M15 其余内容仍是候选包。

![M16 source crops](screenshots/m15-source-crops-m15.jpg)

## 新参考（用户提供，docs/v2/references-m16/）

| 文件 | 尺寸 | 看见的事实 | 用在 |
|---|---|---|---|
| `ref-01-huge-stair-granite-blocks.png` | 960×1177 | 阳光粗粒花岗岩大石块台阶（2–4 块错缝）；黑白长石/石英颗粒明显，灰 | a（主） |
| `ref-03-stone-stair.png` | 500×667 | 粗颗粒花岗岩台阶，横向凿痕但**颗粒为主**，非木纹 | a（辅） |
| `ref-02-dusk-handrail-stair.png` | 690×920 | 暮色光，偏冷的深灰粗粒花岗岩；扶手/栏杆/游客多 | b |

## 改了什么（只改 a/b 的像素与来源）

| | M15 旧 a（29.jpg） | **M16 a** | M15 旧 b（39.jpg） | **M16 b** |
|---|---|---|---|---|
| 来源 | 29.jpg 下部石阶 | **ref-01 [30,650,930,1177] + ref-03 [0,330,500,667]** | 39.jpg | **ref-02 [0,520,690,920]** |
| patches | 64×256²，严格结构过滤 | **40×192² (ref-01) + 24×192² (ref-03)**，granule 友好过滤（std 30–65, aniso ≤1.5, gradient ≤55） | 64×256² | **48×192²**，同 granule 过滤 |
| mean sRGB | 137,131,120 | **132,130,125** | 116,114,106 | **117,115,110** |
| span p10–p90 | 41 | **47** | 39 | **40** |
| roughness mean | 0.657 | 0.665 (0.588–0.800) | 0.746 | 0.748 (0.667–0.890) |
| p95 tilt / strength | 34° / 0.755 | 34° / 0.507 | 34° / 0.655 | 34° / 0.528 |
| seam U/V | 0 / 1.229 | 0 / **1.425** | 0 / 1.235 | 0 / **1.327** |
| hash | — | new sha in manifest | — | new sha in manifest |

做法不变：新参考的**真实照片像素** → 192px 块（只取楼梯区域、按亮度/方差/暗部/梯度/各向异性过滤）→ 1024 环面羽化拼贴 → 2048；亮度按目标均值/std 校准（不重绘）；normal = 照片亮度 high-pass (σ26 0.70 + σ1.6 0.30) → 高度 → OpenGL 切线法线；roughness = 0.48+0.28(1−lum)+0.18·hf；ORM 同旧。U 缝 roll+64px 交叉融合（seam u=0）；V seam 1.33–1.43（<1.5，通过）。

**验证**：`validate_textures_v4.py` → `sets: 6 files: 24 max seam ratio 1.425 referenced: 37 → RESULT: PASS`。

## 没改的

- `stair_riser_photo`、`parapet_cap_photo`、`parapet_rubble_photo`、`paving_photo` 完全未动（同 sha；见 M15 文档）。
- 目录/文件名/UV/repeat 不变：`public/v4/textures-v4/stair_tread_photo_a/stair_tread_photo_a_{albedo,normal,roughness,orm}.png` 等；world-builder 的 M15 接线（连续 UV u/v / 1.6 m）无需改。
- 新参考仅用于 a/b；`docs/v2/references-m15/` 旧源保留（riser 等还在用 29/39）。

## 协调 / 时间线（重要）

- 10:14:52 lead 指示：新 refs → 只做 a/b 最小校准，支持 world-builder M16 60m（20min 时间盒）。
- 10:15:47–10:16:21 world-builder 首拍 `m16-*`（**校准前** a/b）。
- **10:16:51 lead 把 M16 hero 回退到 M14**（`docs/v2/M16_REVERTED.md`；当前 corridor-v4 hero 是 M14）。
- **10:16:56 本次 a/b 校准完成**（新 sha；same paths）。
- **10:18:55–10:19:09 world-builder 用校准后的 a 重拍了一轮 M16 证据截图**：`docs/v2/screenshots/m16-{hero,eye,eye2,nose,close,bal}.png` + `m16-vs-ref01.jpg` + `m16-vs-m15.jpg`。**= M16 几何 + 校准后贴图，EVIDENCE ONLY（非当前 hero；M16 已回退 M14、未接入 openworld）。**
- 已把 a/b 新 sha/来源/统计发给了 world-builder。若要继续重渲染即可（同路径、无需改 UV）；按 M16_REVERTED 的结论（只接受多视角照片集/点云），本校准仅作候选资料保留。
- M16 仅 60 m hero 样板（不 broad redo；不 propagate）。

## 引擎内 M16 证据截图（10:18:55–10:19:09，校准后 a）

- `m16-hero.png` / `m16-eye.png` / `m16-eye2.png` / `m16-nose.png` / `m16-close.png` / `m16-bal.png`
- `m16-vs-ref01.jpg`（左 ref-01 参考，右 M16 eye2）· `m16-vs-m15.jpg`（before/after）
- 状态：**M16 已回退 M14**（约 10:16:51；`M16_REVERTED.md`）；当前 `public/v4/corridor/yudao-man18-start-60m-v4.glb` 是 M14。M16 截图只作实验证据；可见校准后 a 的粗粒花岗岩颗粒已出现在踏面，但引擎 UV 拉伸仍明显（world-builder 记录了该问题），所以实验未采纳。

![M16 vs ref-01 (evidence only)](screenshots/m16-vs-ref01.jpg)

