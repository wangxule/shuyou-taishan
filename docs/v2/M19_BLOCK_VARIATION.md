# M19 — 错缝 2–4 石块/级 × granite_paving a/b/c 随机 + UV 偏移/翻转 + 色差

> 用户：台阶不要全都一样 → 每级、每块都不同；石头衔接；每阶石块多少也不一样。
> 2026-12-20 10:58–11:23 · 候选文件独立；**M14 hero 未动**；不 propagate。

## 做法 (基于 M18b 的 UV / 石栏墙 / 压顶)
1. **M16 式块划分**：每级 2–4 块长条石（12 种 BLOCK_PATTERNS，hash(k,3) 取），错缝；joint = 成对列 ±1 cm（2 cm 缝）+ 暗缝 quad（色×0.22，低 6 mm）；块顶平（±1.5 mm），鼻缘 chip ≤1.5 cm（y 向）；不再有旧 M15 s 向位移。
2. **每块独立材质**：granite_paving a / b / c 三套纹理（各 3 张 albedo/normal/ORM）→ 3 个 stair primitive + 3 个材质；parapet 用 a。
3. **每块随机 UV**：u = lat/4（全局物理，不 reset）+ 随机 u 偏移 (0–0.9 tile)；v = 局部踏深 0–0.14 + **亮带偏移**（每 variant 预选亮 band：a [0.688..0.855]、b [0..0.531]、c [0..0.043,0.852]）；随机 uflip / vflip。
4. **每块色差**：vertex-colour tint 0.86–1.14（在 1.55 基线上）+ M16 的 per-block tint；块高 ±1.5 mm / chip。
5. 保留 M18b：tread 局部 v、riser 独立顶点 v=heightDelta/4、wall u=s/4 v=y/4、cap u=lat/4 v=s/4、中性日光 + anisotropy；因每块 tint 平均 ~1.0 且随机 band 略暗，**顶点色 boost 从 1.55 提高到 2.8**（校准：eye2 中心均值 92.0 vs M18b 95.5；lookdown 83.2 vs 82.4）。

## 数字 / QA（corridor-v4-m19-qa.json，9/9 PASS）
- **50,776 v / 25,388 t / 2,544,360 B**（stairs 46,656 v / 23,328 t；parapet 4,120 v / 2,060 t）
- 4 primitives（3 stair variants + parapet）· 3 materials `v4_paving_slab_all_a/b/c` · 9 images
- centerTopDev +0.018–0.030 · 108 steps · **hero M14 intact**

## 文件
- 候选 GLB：`public/v4/corridor/yudao-man18-start-60m-m19-block-variant.glb`
- manifest `corridor-v4-m19-manifest.json`；QA `corridor-v4-m19-qa.json`；preview `preview-m19.html`（eye2/lookdown/hero/nose/close/eye）
- 截图：docs/v2/screenshots/m19-{hero,eye,eye2,lookdown,nose,close}.png；对比 `m19-vs-m18b.jpg`
- 生成器 `scripts/v4/build-corridor-v4-m19.mjs`（quad-soup：按块材质分 3 容器；修正 top quad 绕序）

## 已知
- 亮度已校准到接近 M18b（eye2 92.0 vs 95.5）；每块色差 tint 0.86–1.14 仍带来斑驳变化（有意）。
- 视觉上不同级/块的纹理明显不同（a 浅灰、b 中灰、c 深灰），缝与块数错落。