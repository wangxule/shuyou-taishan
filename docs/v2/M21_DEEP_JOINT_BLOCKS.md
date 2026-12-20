# M21 — 2/3 块 小|大|小 布局 + 3–5cm 深缝(侧壁) + 边缘倒角/AO + 更大随机性

> 用户：接缝不明显；一节阶梯可能两块，或三块（左右小、中间大）；接缝更明显逼真；增加各级之间随机性。
> 2026-12-20 11:23–11:43 · 候选独立文件；**M14 hero 未动**；不 propagate。

## 布局 (per step)
- **2 或 3 块**：2 块 56 步，3 块 52 步。
- 3 块 = **小|大|小**：w1/w3 = 0.18–0.26，中间块 ≥0.48。
- 2 块 split 0.35–0.65（非居中）。
- 缝宽 **3–5 cm**（0.03–0.05，逐级随机）；缝深 **2.8–5.3 cm**；缝由双侧垂直壁 + 缝底 + 鼻端端盖组成（真 3D，侧壁可见）；缝底/侧壁用暗 AO 色。
- 块边 **倒角 0.8–2.0 cm**（3.5–4.5 cm 内收边柱），边缘 AO ×0.78 / 近边 ×0.93；**角部崩口** + 22% 块有 **big chip 1.8–4 cm**。

## 随机 (step-to-step)
- 每块：granite_face a/b/c variant，u/v flip + u/v offset，**tint 0.78–1.22**（原 0.86–1.14），**tilt ±12 mm** across block，per-block 高度抖动 ±1.75 mm，per-step wear 0.004–0.020。
- 每级：块数、边界位置、缝宽/缝深、chip 全随机。

## 保留
- M20 SEAM-FREE granite_face a/b/c（4m），M18b UV 规则（tread 局部 v；riser 独立顶点；wall u=s/4 v=y/4；cap u=lat/4 v=s/4），parapet 不变，boost 2.8，中性日光。
- **布局从固定 28 列 LATS 改为逐步动态列**：逐级 columns（块边/倒角内柱/中间采样）；riser 用两阶列 union 插值（无 T-junction）。

## QA 9/9 PASS（corridor-v4-m21-qa.json）
- **69,184 v / 34,592 t / 3,464,732 B**（stairs 65,064 v / 32,532 t）· centerTopDev 0.015–0.031（tilt 允许）· 108 steps · hero M14 intact
- 4 prims (3 stair variants + parapet) · 3 mats v4_granite_face_a/b/c · 9 images granite_face

## 文件
- `public/v4/corridor/yudao-man18-start-60m-m21-deep-joint-blocks.glb`；`corridor-v4-m21-manifest.json`；`corridor-v4-m21-qa.json`；`preview-m21.html`（含 topdebug 俯视）
- 截图 `docs/v2/screenshots/m21-{hero,eye,eye2,lookdown,nose,close,topdebug}.png`；`m21-vs-m20.jpg`；生成器 `scripts/v4/build-corridor-v4-m21.mjs`

## 备注
- 俯视 topdebug 图可见 2/3 块错缝布局（竖向短缝 3–5cm）。
- preview-m21 的 topdebug 分支：曾用 tools.read 改 preview 时把 CPT 长行截断（页面卡 loading），改为 node 脚本重建 preview 后正常。