> ⛔ **状态：已按 lead 还原至 M14（见 docs/v2/M16_REVERTED.md）。** 本文为 M16 试验记录；current hero = M14。
> 截图已用 texture-builder M16 校准后的 stair_tread_photo_a 重拍（10:19，证据用，非 current）。

# M16 御道写实 v4 — 60 m hero 稳定基线重做（平顶长条石块错缝 + 细缝 2cm + 简素石栏墙）

> 用户反馈：M15 hero 有 broken spikes → 从稳定基线（M14）重做；只做 60 m hero，不 propagate
> 时间 2026-12-20 10:15–10:40 · 参考 docs/v2/references-m16/{ref-01,ref-02,ref-03}

## 1. 为什么要重做 / 修了什么
- M15 的 rubble 块（cbox 乱石 3 层）+ 圆管扶手/立柱 + per-column nosing s 位移＋大 chip → 视觉上「炸开」/尖刺。
- M16 回到 **M14 稳定基线** 的干净坡面与行结构（back/flat/bevel/nose），只在其上做受控的块缝：
  - **2–4 块长条矩形石块/级、错缝**（12 种 block pattern；joint 候选 −1.75/−1.2/−0.6/0/0.6/1.2/1.75）。
  - **细缝 2 cm**：成对列 ±1 cm，沟槽只 −6 mm，深色 0.56；无 s 方向位移、无尖刺。
  - **平顶 watertight**：块顶只允许 ±1.5 mm 高度差；**不再有 per-column s 回缩**。
  - **小崩口 ≤1.5 cm**：仅鼻缘行（type 3）按块 y 下移 3–15 mm（+ bevel 0–2 mm）；无 s 位移。
  - 逐块 tint ±1.5%；中心磨亮 +0.02；边缘污渍 −0.03（轻）。
- **石栏 = 简素墙 + 压顶**：连续 wall ribbon（|lat| 2.44–2.86，高 0.46 m）+ 压顶 ribbon（|lat| 2.40–2.90，厚 0.10 m）；**无乱石块、无 rail**（按 lead：可省略扶手）。
- 贴图：沿用 M15 `public/v4/textures-v4`（stair_tread_photo_a 1.6 m 连续 UV；parapet_rubble_photo 2.4×1.2；parapet_cap_photo 2.4×0.6；ORM，normal 1.0）；paving_photo 仅 spec。
- 中性日光 + anisotropy（sky #aab6c2, sun 1.35, hemi 1.0, amb 0.16, exposure 0.84）。

## 2. 数字 / QA
- **17,308 verts / 25,920 tris / 1,077,832 B**：stairs 12,124 v；wall 2,592 v；cap 2,592 v。
- primitives **3**（stairs / wall / cap）；materials **4**（stair, wall, cap, paving spec）；QA 脚本已适配。
- **QA 11/11 PASS** · centerTopDev **+0.018 … +0.030 m** · 108 steps (0–107) · 1633 profile steps 不变 · s 8251.5→8311.9。
- 生成器：scripts/v4/build-corridor-v4-m16.mjs（V4_PHOTO=1）；M14 备份 .tmp/m14-before/（若仍被拒 → restore）。

## 3. 交付 / 截图
- public/v4/corridor/yudao-man18-start-60m-v4.glb（M16 重写，同路径）
- public/v4/corridor/corridor-v4-manifest.json（M16 features + m16 block + textures）
- docs/v2/screenshots/m16-{hero,eye,eye2,nose,close,bal}.png
- **m16-vs-ref01.jpg**（左 ref-01 参考，右 M16 eye2 平视）· m16-vs-m15.jpg（before/after）
- preview.html: view=eye|eye2|hero|close|nose

## 4. 与 ref-01 对照
- 参考：巨大花岗岩块台阶，每级 1–3 块，细黑缝 1–2 cm，块顶平、粗糙颗粒、鼻缘小缺口；左侧素石墙+压顶（+细圆管扶手）。
- M16：实现 2–4 块错缝 + 2 cm 深缝 + 平顶 + ≤1.5 cm 崩口；石栏简素墙+压顶；扶手省略。
- 已知差距：贴图仍带 M15 photo 贴图的条状纹理观感（textures-v4 是 M15 final）；表面色泽比 ref-01 稍暗、纹理细度靠 4x zoom 才明显。