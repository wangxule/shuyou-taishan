# M18 — M17 UV 修正（无拉伸 / 无折叠）：局部踏深 + 立面独立顶点

> 用户：M17 贴图被拉伸、台阶折叠 → 只改 UV：世界尺度平面投影按台阶实际尺寸，硬边复制顶点避免跨鼻缘插值
> 时间 2026-12-20 10:41–11:01 · **候选，M14 hero 未动**（sha 验证）；候选文件独立：`yudao-man18-start-60m-m18-mainline-stone-uvfix.glb`

## 问题（M17）
- 用 `v = s/4` 连续（allpaving 同款）：踏面深度只有 0.56 m → v 只走 0.14；更糟的是**鼻缘行与下一级 back 行同 s、同 v** → 立面 quad 的 v 差 = 0 → 纹理在立面上折叠/拉成条。

## M18 做法（只改 UV + 复制顶点）
- **踏面**：`u=lat/4`, `v=(s−stepStart)/4` → 0..0.14（= 0.56 m/4）逐级局部深度，**不再跨级连续**。
- **立面**：**独立复制顶点**，`u=lat/4`, `v=heightDelta/4`（0..~0.051）；与踏面在鼻缘硬边处 UV 不连续（不插值、不折叠）。
- 实现：跳掉原 grid 中边界行的 quad（0、4+4k）；另建 riser strip（顶点从 G.P 复制后 vtx 追加，颜色×0.86 略暗）→ stairs verts 9,093→**17,733**，tris 不变 17,280。
- 材质/UV 其余：仍 **granite_paving_c**（allpaving chunk 41 同 variant）`v4_paving_slab_all`；石栏 u=s/4, v=(y−ground)/4 不变；无 rubble/rail；中性日光 + anisotropy。
- 曾试 per-step v 随机偏移（3.2 m hash）→ 取样到暗块，画面变暗、失去花岗岩感 → 回退（保留局部 0..0.14）。

## QA 9/9 PASS（corridor-v4-m18-qa.json）
- candidate path · 2 prims · 1 material v4_paving_slab_all · granite_paving_c+ORM · tris 19,340 · verts 21,853（含 seam 复制）· centerTopDev +0.018..0.030 · 108 steps · **hero M14 未动**
- 生成器 `scripts/v4/build-corridor-v4-m18.mjs`；manifest `corridor-v4-m18-manifest.json`；预览 `preview-m18.html`（eye2/eye/lookdown/hero/nose/close）
- 截图：docs/v2/screenshots/m18-{hero,eye,eye2,lookdown,nose,close,bal}.png；对比 `m18-vs-m17.jpg`、`m18-vs-mainline.jpg`

## 对比
- m18-vs-m17.jpg：eye2 与 lookdown 两组 before/after —— M17 纵向条纹/拉伸明显；M18 踏面呈花岗岩颗粒（无条纹），立面单独 UV。
- m18-vs-mainline.jpg：M18 lookdown ↔ 用户主线 allpaving 截图。
## M18b（10:43–10:58）— 石栏墙/压顶物理尺度 UV + 踏面亮度

lead 反馈：M18 的 side wall + cap 仍是旧 s/4 → 条纹/折叠；踏面 0..0.14 band 太暗（炭黑 vs 主线浅灰）。

### 1) 石栏墙/压顶 UV（按 lead 规格）
- wall 面：`u=s/4`, `v=y/4`（世界 y）；cap-top 面：`u=lat/4`, `v=s/4`。
- 每个 quad 各自 vtx → 硬边天然复制顶点（top 与墙面的 UV 不插值）。删掉旧的 B.U 后处理（s/4,(y−ground)/4）。
- 效果：m18b-vs-m18.jpg 右侧可见墙/压顶不再是条纹，呈花岗岩块面。

### 2) 踏面亮度
- 测了 granite_paving 3 变体每 0.14 band 的均值：c 127.5（best, off 0）…120；primary 124.9；b 123.2 → **band 选不出更亮的**（c 的 0..0.14 已是最亮 band）；切主变体 `granite_paving`（= 用户 mainline 截屏 s≈1 / allpaving chunk 0 的 variant）。
- 用 preview debug（?nofn / ?noorm / texture offset）排除 normal/ORM/band 影响 → 亮度差异来自 M18 seam-split 后 tread 顶点法线/顶色的变化（M18 eye2 中心平均 55）。
- **处理**：tread 顶点色 ×1.55（riser ×1.55 同样）→ eye2 中心均值 **95.5**（lookdown 82.1；mainline 参考 135；M17 原为 95）。花岗岩颗粒现在清晰可读。

### 3) 文件 / QA
- `public/v4/corridor/yudao-man18-start-60m-m18b-mainline-stone-uvfix.glb`（1,196,344 B）；manifest `corridor-v4-m18b-manifest.json`；QA `corridor-v4-m18b-qa.json` 9/9 PASS（21,853 v / 19,340 t · centerTopDev +0.018–0.030 · 108 steps · hero M14 intact）
- preview `preview-m18b.html`；screens `docs/v2/screenshots/m18b-{hero,eye,eye2,lookdown,nose,close}.png`；对比 `m18b-vs-m18.jpg`、`m18b-vs-mainline.jpg`
- 生成器 `scripts/v4/build-corridor-v4-m18b.mjs`；M18 candidate 保持（m18 文件已按原 builder 重建恢复）；hero 仍 M14。