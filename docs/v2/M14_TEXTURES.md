> **补充（M15，2026-12-19 16:39）**：新增**真实照片像素材质包** [`public/v4/textures-v4`](../../public/v4/textures-v4/)（见 [M15_TEXTURES.md](M15_TEXTURES.md)）。M14 的 `public/v4/textures` 保留为程序/high-pass 版本，供对比与回退；用户最新方向以 M15 为准。

# M14 照片颗粒自然花岗岩贴图 — 全量重做（textures-v3）

> `task-71` 续作 · texture-builder · 2026-12-19 · 时间盒 15:33–16:08
> 用户否决 r2：“textures still too stiff, looks European/American style, no stone grain at all — redo.”
> 本轮 **不使用 r2 作为最终版**：直接覆盖 `public/v4/textures`（旧路径保留，便于 world-builder 无需改 UV/路径），`revision: M14 photo-derived natural granite rebuild (v3)`。

## 0. 结论 / 与 r2 的区别

| | r2（被否） | **M14（本轮）** |
|---|---|---|
| 石纹来源 | 纯程序调色板 + 平滑噪声，**无真实石粒** | **照片高反差细节**：对官方照片裁切做透视校正 → 亮度 high-pass（σlo 30 / σhi 2 px）→ 20×20 块 192 px 随机拼贴（环面羽化融合）；叠加照片 chroma 的低饱和冷暖标量。**不是把照片直接贴上去**，但纹理里是真照片颗粒 |
| 铺装形制 | 规则矩形石板（错缝） | **不规则乱石（warped Voronoi）**：16 块 1 m 级乱石/4 m tile，边线扭曲、边缘崩口、缝细且深；无矩形砖网格 |
| 台阶 | 4 行规则 0.5 m 踏面，浅踏鼻 | 4 行长条踏面 + **磨亮/崩缺的踏鼻**（不规则 chip mask）、中央踩磨、水渍；颗粒来自 yitianmen/shengxianfang 校正后的阶梯 + 花岗岩颗粒 |
| 石栏 | 如意云纹圆光浮雕（被指“欧美/太硬”） | **素面錾凿花岗岩**：完全无圆光/浮雕；细錾痕 + 照片颗粒 + 轻微水痕/地衣；1.42×0.90 m 双轴可平铺 |
| 崖壁 | 程序裂隙 | 照片颗粒（shibapan/yunbuqiao）+ 局部节理 + 层理；无“龟裂泥地”感 |
| 对比 | r2 过平（paving span 17） | **适中**：albedo p10–p90 span 26–38（r1 44–68 过重、r2 14–17 过平） |
| 变化 | 1 套 | **8 个 tile**：paving a/b/c、stair a/b、balustrade、cliff a/b（共 32 张 PNG）；独立布局/种子，可哈希轮换 |
| 苔藓 | 独立 moss_dirt 叠层 | **只在缝里**（paving/stair 缝内零星；cliff 裂隙内）；**删除 moss_dirt 套件** |
| 预览 | r2 网格 | **preview-grid / preview-variants / source-crops-m14 / calibrated-vs-photo**；重拍 eye-level；world-builder M14 engine 截图 |

![M14 source crop comparison](screenshots/m14-source-crops-m14.jpg)
![M14 preview grid](screenshots/m14-preview-grid.jpg)
![M14 calibrated vs photo](screenshots/m14-calibrated-vs-photo.jpg)

## 1. 照片细节怎么来的（可复现）

`scripts/v4/textures/m14_photo.py`：
1. **裁切/校正**：对 1200-px 官方照片取石面小裁切。台阶两张做了透视校正（PIL `QUAD`，把阶梯梯形展平）：`yitianmen-1` (720,630)→(980,850)、`shengxianfang-1` (155,330)→(560,800)；其余为干净石面裁切。
2. **亮度 high-pass**：`lum → lum − blur(lum,30px)`（中尺度，权重 0.14）＋ `lum − blur(lum,2px)`（细颗粒，权重 0.86）；单位化后 **clip ±1.6σ** 抑制强边缘/高光；去均值。
3. **照片色**：`chroma = RGB − lum` 取 `R−B` 标量（低饱和冷暖），σ=2 blur、归一化、clip ±1.4；在 albedo 上只加 ±2.2–2.4 sRGB 的 R/B 反向偏移（不引入秋叶/天空的饱和色）。
4. **拼贴**：每个来源按权重取 n 个 192×192 随机块（允许翻转）；1024² tile 上 stride 96 的 11×11 次羽化（Hanning）叠加，wrap 取模 → 天生无缝。再 bicubic 放大到 2048（或 1024）并标准化。
5. **构图**：把「照片细节层」当高度/反照率细节，叠加到程序构图上（乱石 Voronoi / 4 行踏面 / 素面 / 崖壁块+层理）；再叠加细晶粒（fft 噪声 1.1/2.2 px）、水渍、ochre、地衣、缝内苔、崩口。
6. 法线 = 合成高度场（布局 + 照片细节 + 晶粒）→ OpenGL 切线空间（p95 倾角 36–42°，`normalTexture.scale=1.0`）。

**源照片权重**（patch 数）:
- `granite_paving`：daimiao-8 左/右/中（5/5/4）+ yunbuqiao-3 岩粒（10）+ hongmengong-1 基座石（6）→ 干净铺石颗粒为主
- `stair_tread`：yitianmen-1（3+3，透视校正）+ shengxianfang-1（3，透视校正）+ yunbuqiao-3（11）→ 以颗粒为主，避免“木纹条带”
- `stone_balustrade`：yitianmen-1 石门柱（5）+ daimiao-8 栏板（5）+ yunbuqiao-3（10）+ hongmengong-1 基座/雕石（4+5）
- `cliff_rock`：yunbuqiao-3（8）+ yunbuqiao-1（8）+ shibapan-1（7+7）+ yitianmen-1（4）

**源裁切对照**（`source-crops-m14.jpg`）逐行：官方裁切 2–3 张 → 我们的 albedo；另有 4 列（`reference-crops/<id>__<photo>__<i>.jpg`）与 manifest `sourcePhotos[]`（裁切框/实测色/来源 URL/许可）。

### 照片来源（均为泰山景区官网，仅非商业演示/学习，逐条 URL 见 manifest `sourcePhotos[].sourceUrl`）

| 套件 | 照片 | 裁切 | 作用 |
|---|---|---|---|
| paving | `daimiao-8` 宋天贶殿 | [0,610,380,684] / [720,610,1040,684] | 广场铺石颗粒、灰调 |
| paving | `yunbuqiao-3` 云桥飞瀑 | [600,300,932,650] | 花岗岩颗粒（主） |
| paving | `hongmengong-1` 红门宫 | [0,700,150,800] | 基座石颗粒 |
| stair | `yitianmen-1` 一天门 | [650,630,980,850]（quad） | 石阶踏面颗粒/踏鼻磨痕 |
| stair | `shengxianfang-1` 升仙坊 | [120,330,560,800]（quad） | 长条踏面 + 灰棕调 |
| stair | `yunbuqiao-3` | [600,300,932,650] | 花岗岩颗粒（主，防条带） |
| balustrade | `yitianmen-1` | [700,300,830,560] | 石门柱风化颗粒 |
| balustrade | `daimiao-8` | [0,430,260,560] | 石栏浅灰调 |
| balustrade | `hongmengong-1` | [0,470,190,800] | 雕石錾痕/基座颗粒 |
| balustrade | `yunbuqiao-3` | [600,300,932,650] | 颗粒 |
| cliff | `shibapan-1` 十八盘 | [620,180,921,500] | 崖壁岩块颗粒 |
| cliff | `yunbuqiao-3` / `yunbuqiao-1` | [600,300,932,650] / [600,240,900,580] | 湿崖花岗岩颗粒 |
| cliff | `yitianmen-1` | [700,300,830,560] | 风化花岗岩颗粒 |

## 2. 交付文件（`public/v4/textures/`，覆盖 r2）

```
textures-manifest.json          # schema v3：8 sets / families / variants / photoDerivation / stats / seams / preview
preview-grid.jpg                # 1680×1586 四套主变体 albedo/normal/roughness/lit
preview-variants.jpg            # 1520×868 全部 8 个变体 albedo
source-crops-m14.jpg            # 1456×1386 源照片裁切→albedo 对照
calibrated-vs-photo.jpg         # 1560×1632 人眼校准渲染 vs 官方照片
preview-eye-level.png           # 1440×900 eye-level（1.62 m）
preview/eye-level-{steps,balustrade}.png, preview/eye-level.html
reference-crops/*.jpg           # 15 张实际使用的源裁切（<set>__<photo>__<i>.jpg）
granite_paving/{granite_paving, granite_paving_b, granite_paving_c}_{albedo,normal,roughness,orm}.png
stair_tread/{stair_tread, stair_tread_b}_{albedo,normal,roughness,orm}.png
stone_balustrade/stone_balustrade_{albedo,normal,roughness,orm}.png
cliff_rock/{cliff_rock, cliff_rock_b}_{albedo,normal,roughness,orm}.png
```

**8 个 tile = 32 张 PNG**，总计 ~**125 MiB**（2048² 6 个 + 1024² 2 个）。`orm` = R255/G=rough/B0，用法不变（metallicRoughnessTexture + metallicFactor 1 + roughnessFactor 1）。

### 变体使用建议（world-builder，可选）
- `granite_paving`（4 m repeat）：沿路每 ~8 m 或按 (floor(s/8)+floor(lat/4)) % 3 选 a/b/c → 8–24 m 视觉不重复；主路径 `granite_paving_albedo.png` 不需变。
- `stair_tread`（4 m × 2 m，4 行）：每 4 级用 a/b 交替（如 `(step//4)%2`），或按 step hash 切；主路径不变。
- `cliff_rock`：按位置 hash 选 a/b；主路径不变。
- 所有变体同尺寸、同映射、同文件名规则（`<id>_<map>.png` 在 family 目录下）。

## 3. 8 个 set 的实测指标

| id | 分辨率 | repeat | mean sRGB | span p10–p90 | rough mean (p5–p95) | p95 tilt | strength | max seam | MB |
|---|---|---|---|---|---|---|---|---|---|
| granite_paving | 2048 | 4×4 m | 127,125,119 | 34 | 0.620 (0.553–0.698) | 38° | 17.2 | 1.149 | 17.5 |
| granite_paving_b | 2048 | 4×4 m | 126,123,116 | 31 | 0.618 (0.557–0.698) | 38° | 17.4 | 1.211 | 17.4 |
| granite_paving_c | 2048 | 4×4 m | 125,123,118 | 31 | 0.616 (0.553–0.694) | 38° | 17.6 | 1.153 | 17.5 |
| stair_tread | 2048 | 4×2 m | 133,129,121 | 26 | 0.608 (0.518–0.682) | 36° | 18.0 | 1.129 | 16.9 |
| stair_tread_b | 2048 | 4×2 m | 128,125,117 | 27 | 0.589 (0.510–0.663) | 36° | 18.1 | 1.048 | 16.9 |
| stone_balustrade | 1024 | 1.42×0.90 m | 153,150,142 | 29 | 0.631 (0.580–0.682) | 36° | 15.4 | 1.039 | 4.6 |
| cliff_rock | 2048 | 4×4 m | 109,106,96 | 38 | 0.650 (0.616–0.690) | 42° | 23.2 | 1.038 | 16.1 |
| cliff_rock_b | 2048 | 4×4 m | 111,108,97 | 37 | 0.653 (0.620–0.694) | 42° | 23.3 | 1.061 | 16.2 |

对比：r1 span 44–68（重、深褐/苔斑被否）；r2 span 14–17（太平、无颗粒被否）；**M14 26–38**。r1 法线 52–62°、r2 30–40°；**M14 36–42°**（照片颗粒自带细凹凸，强度中等）。

## 4. 验证（已实跑）

```powershell
& $PY scripts/v4/textures/build_textures_v3.py     # 8 变体全量 ~95 s（生成 + 写 PNG + manifest）
& $PY scripts/v4/textures/m14_previews.py          # preview-grid / variants / source-crop + reference crops
& $PY scripts/v4/textures/validate_textures_v3.py  # → sets: 8 files: 32 max seam 1.211 referenced: 67 → RESULT: PASS
node scripts/v4/textures/eye_level_preview.mjs ... # 重拍 eye-level（M14）
& $PY scripts/v4/textures/compose_compare.py       # calibrated-vs-photo (M14)
```

`validate_textures_v3.py` 检查：32 个文件存在/字节/sha256；分辨率=声明 1024–2048；normal 单位长（mean 1.000）且 nz>0；ORM G==roughness、R=255、B=0；逐图重算 seam 与 manifest 一致、平铺轴 ≤1.5（最大 **1.211**）；15 个 source crop 存在/裁切框合法；families↔variants 对应；paving/stair/cliff ≥2 variants；预览存在；无未引用文件 → **PASS**（0 warning）。

seam 处理：每个 builder 结束后 `roll_origin()` 把所有 3 张图滚到**最平滑 wrap 点**（按 3 张图 seam 比最大值 argmin），避免 wrap 正好落在石板缝/踏面缝上。

## 5. 人眼校准与引擎内对照

- 校准场景不变（`preview/eye-level.html`，three.js，1.62 m 眼高，50°，sun 2.35 + sky 1.55 + fill 0.65，ACES 1.0，native repeat，无调色）。M14 材质重拍：`preview-eye-level.png` / `preview/eye-level-{steps,balustrade}.png` / `docs/v2/screenshots/m14-eye-level.png`。
- `calibrated-vs-photo.jpg`：stairs / balustrade / paving / cliff 四行，第 1 列 M14 eye-level 渲染，其余列为官方裁切（对照色/颗粒/对比）；行标题写明 M14 版本。
- **引擎内**：world-builder 已按 M14 重做几何（长条踏板 + 素面石栏 + 中性日光），并在 **15:45:22–15:45:35** 用最终 M14 贴图重拍：`docs/v2/screenshots/m14-{hero,eye,eye2,close,nose,bal}.png`、`m14-lookdev-before-after.jpg`（r2 → M14）。
- 注意：渲染里仍能看出 **4 m 平铺重复**（尤其 `m14-eye.png` 的远处崖壁/铺地）；变体 a/b/c 就是为此准备（见 §2 建议），world-builder 若时间允许可按 hash 轮换。

## 6. 已知限制 / 诚实说明

1. 源照片上限 1200 px，石面裁切 ~100–400 px；放大到 4 m tile 后单像素≈数毫米，颗粒是真实照片高频 + 细晶粒合成，不是微距扫描。近看（<0.5 m）会偏软。
2. 照片 high-pass 仍带少量原始结构残留（台阶横纹、柱面刻线、暗斑）；本轮已把条带来源权重降到 3/11 并改以岩粒为主，但 stair/ pave 仍可见轻微横向纹理；这是照片颗粒与“木纹感”的折中。
3. 铺装的深色椭圆形斑可能是照片污渍/水渍（被 highpass 放大）；当成“不规则水渍/风化”保留。若嫌重可把 detail 振幅从 8.5 再降（`build_textures_v3.py` `build_paving`）。
4. 乱石是 Voronoi 程序布局（不是真实石板测绘图）；边缘崩口/缝形为程序 + 照片纹理叠加。
5. 石栏已改为素面錾凿（无圆光）；若之后要任何中式雕花，需要单独设计+照片。
6. 删除 `moss_dirt` 整套（用户要求“moss only in seams”）；如需从 r2 取回见 docs M12（旧文件已删，可重跑 build_textures.py r2 脚本重新生成，但 manifest 会被覆盖——不推荐）。
7. eye-level 场景的崖壁仍按 4 m repeat 平铺，远处重复明显；仅作为材质校准，不代表最终构图。

## 7. 复现

- 生成：`python scripts/v4/textures/build_textures_v3.py`（~95 s），再 `m14_previews.py`；校验 `validate_textures_v3.py`。
- 种子：paving 3101/3102/3103；stair 3201/3202；bal 3301；cliff 3401/3402。所有 RNG 固定种子，重跑字节一致（sha256 已入 manifest）。
- 依赖：numpy 2.3.5 + Pillow 12.3.0（workspace Python）；eye-level 截图用 Playwright chromium（路径见 `eye_level_preview.mjs`），要求本地 4174 静态服务指向 `public/`。
- 旧脚本保留：`build_textures.py`/`validate_textures.py` 为 r1/r2 历史（**不再使用**）；`m14_photo.py`, `build_textures_v3.py`, `m14_previews.py`, `validate_textures_v3.py`, `eye_level_preview.mjs`, `compose_compare.py` 为当前链路。
