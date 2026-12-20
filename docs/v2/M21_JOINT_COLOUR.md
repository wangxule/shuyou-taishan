# M21 接缝颜色 — 从 references-m16 实拍暗缝/土像素采样（sRGB 目标）

> texture-builder · 2026-12-20 11:35 · 用户：M21 接缝颜色不对 → 用真实暗缝/土像素给 world-builder 精确 sRGB 目标 + 512px joint dirt/moss tile（timebox 10min）

![M21 joint colour targets](screenshots/m21-joint-colour-targets.jpg)

## 1. 采样方法

- 3 张 `docs/v2/references-m16/*.png`，`luma = 0.2126R + 0.7152G + 0.0722B`，mask = luma < 50（与 lead 报的口径一致）。
- 另取 30–50（次暗带）、50–70（缝侧壁过渡）、dirt（luma 45–95 & sat>0.25）、moss（G 明显高于 R/B & luma<120）。

## 2. 实测（sRGB 8-bit）

| 样本 | dark<50 均值 | 中位 | 30–50 带 | 50–70 带 | dirt | moss |
|---|---|---|---|---|---|---|
| ref-01 阳光 | **35,29,23** `#231d17` | 37,31,24 | 46,40,32 | 65,60,52 | 74,62,50 | 57,70,48 |
| ref-02 暮色 | **25,29,31** `#191d1f` | 25,31,31 | 37,42,40 | 57,61,56 | 59,65,49 | 55,67,50 |
| ref-03 阴天 | **27,34,25** `#1b2219` | 28,37,26 | 35,43,32 | 55,63,51 | 53,75,44 | 55,76,46 |
| 三张合并 | 30,30,26 | — | — | — | — | — |
| 日光(ref01+03) | 33,30,23 | — | — | — | — | — |
| lead 报的 dark<50 均值 | 34,32,26 / 40,38,36 / 38,38,35 → 平均 **37,36,32** | — | — | — | — | — |

（像素级实测比 lead 报的略暗、略偏暖；lead 数字可能来自缩放/阈值差异。下面推荐目标取两者折中：`0.5×lead均值 + 0.5×日光实测` → gap_bottom 35,33,28。）

**关键事实**：ref-01 暖棕黑（R>G>B，暗缝是暖土色不是中性灰/蓝灰）；ref-02 暮色偏蓝（(25,29,31)）是色温，**不要**照搬到中性日光；ref-03 阴天带苔绿（G 高 7–9）。

## 3. 推荐目标（中性日光，sRGB）

| 用途 | sRGB | hex | 线性 (glTF baseColorFactor / COLOR_0 用) |
|---|---|---|---|
| **缝底 gap_bottom**（主色） | **35,33,28** | `#23211c` | 0.0171, 0.0152, 0.0115 |
| 缝底最深处 gap_bottom_deep | 29,27,22 | `#1d1b16` | 0.0117, 0.0103, 0.0082 |
| **缝侧壁顶部 gap_wall_top**（贴石边） | **62,58,51** | `#3e3a33` | 0.047, 0.041, 0.033 |
| dirt accent 土色 | 74,62,50 | `#4a3e32` | 0.066, 0.046, 0.032 |
| moss accent 苔绿 | 55,75,46 | `#374b2e` | 0.036, 0.070, 0.026 |
| shadow cool（仅暮色/冷阴影用） | 25,29,31 | `#191d1f` | 0.0097, 0.0123, 0.0137 |

建议缝内纵向渐变：底 `35,33,28` → 侧面中部 `~48,44,37` → 贴顶 `62,58,51`（即 photo 里 30–50 带 46,40,32 与 50–70 带 65,60,52 的衔接）；**最暗不低于 sRGB 25**，否则像洞。

## 4. 现有 M21 顶点色为什么偏亮（换算）

- granite_face mean sRGB (133,132,123) → 线性 (0.2346, 0.2307, 0.1981)。
- 目标 gap_bottom 线性 (0.0171,0.0152,0.0115) → 相对 face 的线性倍率 == **0.073 / 0.066 / 0.058**（即 1× albedo 时 COLOR_0≈0.07）。
- M21 现在 `dm(A.col,0.14)` bottom、`0.42` top，而 A.col 含 boost 2.8：有效倍率 = tint(~0.9–1.1)×2.8×dm → bottom ≈0.35、top≈1.06（top 几乎等于石面亮度）→ **太亮/发灰**。
- **如果继续用顶点色**（boost 2.8，tint≈0.9）：**dm_bottom ≈ 0.029 / 0.026 / 0.023（按通道），dm_wall_top ≈ 0.082 / 0.073 / 0.067**；或干脆给缝单独 material 用 `baseColorFactor = 线性目标`。
- glTF 的 baseColorFactor / COLOR_0 都是**线性**，别直接填 sRGB 数值。

## 5. 512px joint dirt/moss tile

- **`public/v4/textures/granite_face/joint_dirt_512.png`** — 512×512 RGB，环面拼贴（U+V 可平铺）。
- 来源：**真实暗缝/土像素 patches**（64px；ref-01 ×20 暖土、ref-03 ×8 苔、ref-02 ×4 冷影；要求 dark<60 比例 >0.62、均值<68、无高亮物 (>100)<1%、低饱和 ≤0.5、无粉紫）→ `m14_photo.quilt` 512。
- 均值 (48,44,38) `#302c26`，std (14.5,13.1,12.7)：比 gap_bottom 目标略亮（含土/苔），适合做缝壁/缝底 albedo，再用 AO/vertex colour 压到目标。
- 用法（可选）：给缝几何 (侧壁/底/鼻端端盖) 用单独材质 `v4_joint_dirt`：baseColorTexture=joint_dirt_512.png（或乘 baseColorFactor 线性 0.73 使其落到 gap 目标），roughness≈0.9，normal 可留 flat；也可只把上面的 sRGB 目标当 vertex colour/constant 用，不必换材质。
- 元数据：`granite_face/joint_dirt_512.json`（采样统计、目标、公式、tile 均值）、preview `joint-colour-targets.jpg` → 已复制 `docs/v2/screenshots/m21-joint-colour-targets.jpg`。

## 6. 复现

`python scripts/v4/textures/build_joint_dirt.py`（~2 s）：读 refs → 统计 → quilt → 写 tile/json/preview。

## 7. 备注

- 采样是整图 dark<50，包含深阴影、缝隙、暗脏/苔；不是只缝隙。缝底目标取自其中的中间值（35,33,28），贴近 lead 数值。
- dirty tile 是真实暗区拼贴，读作暗色砾土/苔；不是平滑泥土，如需更干净的“泥”可只用其均值色 + 少量低频噪声。
