# M12-A 照片依据 PBR 石材贴图包

> 任务：`task-71`（texture-builder） · 日期：2026-12-19 · 时间盒：~30 min（14:34 开工，14:45 前交付）
> 用户诉求：以真实泰山照片为依据做写实美术升级；先产出可复用的无缝 PBR 石材套件。

## 1. 结论

在 `public/v4/textures/` 交付 **5 套无缝 PBR 石材贴图**（albedo / OpenGL normal / roughness），全部 1024–2048 PNG，带源照片裁切证据、调色板测量、可复现生成脚本、自动校验与预览图：

| # | 套件 id | 内容 | 分辨率 | 物理重复 (u × v) | 无缝轴 | 主源照片 |
|---|---------|------|--------|------------------|--------|----------|
| 1 | `granite_paving` | 风化灰花岗岩铺石（5 排错缝石板 + 8–11 mm 凹缝、青苔、铁锈黄、地衣） | 2048² | 2.0 × 2.0 m | U+V | `daimiao-8` 广场石板；`shengxianfang-1` 盘道石板 |
| 2 | `stair_tread` | 磨损石阶踏面（每 tile 两排 0.5 m 踏面，前沿磨光踏鼻带 + 中央踩磨） | 1024² | 2.0 × 1.0 m | U+V | `shengxianfang-1`、`yitianmen-1`、`nantianmen-2` |
| 3 | `stone_balustrade` | 暖灰雕花石栏板（寻杖 + 束腰 + 如意云纹圆光 + 四角云头 + 莲瓣 + 连珠边框 + 须弥座线脚） | 1024² | 1.42 × 0.90 m | U（V=整块栏板高） | `daimiao-8`、`hongmengong-1`、`yunbuqiao-2` |
| 4 | `cliff_rock` | 裂隙花岗岩崖壁（块状节理 + 层理岩脊 + 水渍、铁锈、地衣、缝苔、石英脉） | 2048² | 4.0 × 4.0 m | U+V | `shibapan-1`、`yunbuqiao-1`、`tangmoya-1`、`jingshiyu-1` |
| 5 | `moss_dirt` | 苔藓/腐殖土覆层（可选；附 coverage mask 可叠加在石材/崖壁上） | 1024² | 1.5 × 1.5 m | U+V | `yunbuqiao-1`、`shengxianfang-1`、`shibapan-1` |

全部为**程序化合成**（周期 FFT 噪声、周期 Voronoi、环面石板布局、参数化浮雕）——照片用于**取样调色板、石板尺度/接缝形制、磨损/苔藓/水渍分布特征**并在 manifest 里逐条引用裁切框；**不是照片像素拼贴，也不是摄影测量扫描**。源裁切单独保存在 `reference-crops/` 供对照与署名。

**预览**：[`preview-grid.jpg`](../../public/v4/textures/preview-grid.jpg)（5 套 × albedo 2×2 / normal / roughness / 打光预览） · [`reference-crops.jpg`](../../public/v4/textures/reference-crops.jpg)（15 个源照片裁切证据）

![M12 texture preview](screenshots/m12-textures-preview.jpg)

![M12 source photo crops](screenshots/m12-texture-source-crops.jpg)

## 2. 交付文件

```
public/v4/textures/
├─ textures-manifest.json            # 机器可读清单（约定 / 路径 / 尺寸 / 物理尺度 / 源照片 / 校验 / 许可）
├─ preview-grid.jpg                  # 1680×1938 预览：2×2 平铺 albedo、normal、roughness、打光预览
├─ reference-crops.jpg               # 1464×1468 源照片裁切证据（15 格，带裁切框与用途）
├─ reference-crops/                  # 15 张裁切原图（<set>__<photo>.jpg）
├─ granite_paving/  granite_paving_{albedo,normal,roughness}.png
├─ stair_tread/     stair_tread_{albedo,normal,roughness}.png
├─ stone_balustrade/ stone_balustrade_{albedo,normal,roughness}.png
├─ cliff_rock/      cliff_rock_{albedo,normal,roughness}.png
└─ moss_dirt/       moss_dirt_{albedo,normal,roughness,mask}.png
scripts/v4/textures/
├─ build_textures.py                 # 生成全部贴图 + 预览 + 清单；--only <set> 可单建
├─ pbr_common.py                     # 周期噪声 / Voronoi / 石板布局 / 法线 / 无缝度量
└─ validate_textures.py              # 独立复核：文件、哈希、尺寸、法线单位长、接缝比、源裁切
docs/v2/screenshots/m12-textures-preview.jpg, m12-texture-source-crops.jpg
```

总大小约 **49.3 MiB**（16 张 PNG 贴图 + 预览/裁切/manifest）。

### 约定（与 manifest `conventions` 一致）

- **albedo**：sRGB 8-bit RGB PNG；只烘焙漫反射风化/污渍，不含方向光照明。
- **normal**：切线空间，**OpenGL 约定**（R=+X 右，G=+Y 上/green up，B=+Z 出）；平面法线 `(128,128,255)`，`n = rgb/127.5 − 1`。DirectX 需翻转 G（255−G）。Three.js / glTF 默认即 OpenGL。
- **roughness**：线性 8-bit 单通道灰度 PNG（0=光滑，255=粗糙）；乘 `roughnessFactor`；glTF 若要 ORM 包，可直接把该通道放 G。
- **mask**：仅 `moss_dirt_mask.png`，8-bit 灰度，255=苔藓覆盖，用于叠层混合权重。
- **UV**：图像像素 u→右、v→下；消费端若 v-up 请翻转。物理尺度：`UV = 世界米数 / repeatMeters`。
- **无缝**：周期 FFT 噪声 + 周期 Voronoi + 环面石板布局；`granite_paving`/`stair_tread` 生成后把 tile 原点平移到最大石板内部（让 wrap 缝落在石面而不是缝底）。`stone_balustrade` 只保证 **U 向**重复（V 是整块栏板高度：寻杖 → 须弥座），不应当作 V 向连续平铺。

## 3. 各套细节与用法

### 3.1 `granite_paving`（2048，2 m × 2 m）

- 5 排石板（高 0.35–0.45 m），每排随机 2–3 块（宽 0.28–0.57 比例），错缝；凹缝 8–11 mm，缝内土 + 苔藓；边缘倒角、崩边、细裂纹；花岗岩晶粒 + 长石亮斑/云母暗斑；铁锈黄斑、湿痕、浅色地衣。
- 用法：铺装/台阶平台/广场，`UV = 世界米 / 2.0`，两轴可平铺；旋转 90°、叠加 `moss_dirt` 可打散重复。
- 校验：seam U 0.97–1.00 / V 0.99–1.02（albedo·normal·roughness 全 ≤1.017）。

### 3.2 `stair_tread`（1024，2 m × 1 m）

- 每个 tile = **两排 0.5 m 踏面**（v=0 起第 1 排，v=0.5 起第 2 排）。**每排顶部（v = 行首）是磨光踏鼻带**：颜色偏亮暖灰、粗糙度降到 ~0.43–0.5、高度略凹；下方为中央踩磨、铁锈/湿痕、崩边、细裂纹；第 2 排带一道 61/39 的竖缝。
- 用法：踏面 UV 让行首朝**台阶前缘**；按步单独映射可 `v∈[0,0.5]`（或 `[0.5,1]`），`u` 沿阶宽重复。`world-builder` 在 v4 御道中的接法：`u=(lat+2.62)/2.0`，`v=0.5*(step%2)+0.5*(sB−s)/RUN`（`sB` 为踏面前缘弧长）；这一接法把踏鼻带放在前缘。
- 校验：seam 全 ≤1.016。

### 3.3 `stone_balustrade`（1024，1.42 m × 0.90 m，U 向可重复）

- 纵向分区（v）：`0–0.135` 寻杖圆顶扶手；`0.135–0.17` 束腰暗槽；`0.17–0.885` 栏板（外凸边框 + 内凹板心：如意云纹圆光/宝珠、四角云头、两侧云卷、顶部小如意、七瓣莲瓣带、连珠边）；`0.885–1.0` 须弥座线脚。整体高度场转法线（p95 56°），凹处积灰、雨痕、地衣、崩边与裂纹。
- 用法：栏板 `u=沿栏长/1.42`，`v=1−(离地高)/0.90`（v=0 是顶部扶手）；望柱/柱头可裁边框条带（u<0.115 或 u>0.885）当素石，或加色。`world-builder` v4 御道：`u=s/1.42, v=1−(y−ground)/0.90`。
- 说明：雕饰是**泰山石栏常见如意云纹/莲瓣的程式化设计**，不是对某一块实物栏板的拓摹；如需特定实物纹样请用照片裁切另行贴图。
- 校验：U 向 seam 1.00–1.04；V 不是平铺轴（albedo V seam 28.7 即寻杖↔须弥座接界，属设计内的面板边界）。

### 3.4 `cliff_rock`（2048，4 m × 4 m）

- 大块 Voronoi 节理（4×3，仅部分区域开裂，避免“龟裂泥地”感）+ 次级细裂（9×7，稀疏）+ 层理岩脊（各向异性 ridged 噪声）+ 块面错台/倾斜面 + 粗粒花岗岩晶粒；铁锈黄、竖向水渍、浅色地衣、缝内苔藓、石英亮脉、裂缝暗影。
- 用法：崖壁背板/巨石/挡墙，`UV = 米 / 4.0`，两轴平铺，可旋转/翻转；可叠 `moss_dirt` 或 triplanar。
- 校验：normal seam 0.30/0.06、roughness 1.01/0.96、albedo 1.22/1.32（略 >1，因有断层纹理跨过 wrap；≤1.5 阈值通过，2×2 预览无可见接缝）。

### 3.5 `moss_dirt`（1024，1.5 m × 1.5 m，可选）

- 苔藓团块（深绿→黄绿->黄尖）、腐殖土、枯叶、小石子、湿土暗斑；`moss_dirt_mask.png` 为覆盖率灰度（255=苔藓覆盖）。
- 用法：作为地被直接平铺；或作为叠层用 mask 与 `granite_paving`/`cliff_rock` 混合（`mix(stone, moss, mask)`），补缝苔、崖壁缝苔、路缘。
- 校验：seam 全 ≤1.033（含 mask ≤1.5）。

## 4. 照片依据（裁切 + 实测色）

源图均来自 `public/media/images/`（泰山景区官网，官方发布；版权归原权利人，仅本项目非商业演示/学习引用，不再许可）。裁切框为 1200 px 宽副本上的像素坐标 `[x0,y0,x1,y1]`；`median / p10–p90` 是对应裁切实测 sRGB（含现场光影，只作为色锚，不等于 albedo 均值）。

| 套件 | 照片（id） | 裁切框 | 用途 | 实测 median / p10–p90 lum | 来源页 |
|------|-----------|--------|------|---------------------------|--------|
| granite_paving | `daimiao-8` 宋天贶殿 | [120,500,980,680] | 广场石板尺度 + 日照灰调 | #dcd6cd / 122–225 | [官网·岱庙](https://tsgw.taian.gov.cn/art/2021/6/13/art_198322_10286362.html) |
| granite_paving | `shengxianfang-1` 升仙坊 | [120,330,560,800] | 盘道石板比例 + 风化灰棕调 | #868175 / 73–160 | [官网·红门游览线](https://tsgw.taian.gov.cn/art/2021/5/26/art_198322_10286095.html) |
| stair_tread | `shengxianfang-1` 升仙坊 | [120,330,560,800] | 踏面主参考：长条石板、灰棕、踏鼻磨亮 | #868175 / 73–160 | [同上](https://tsgw.taian.gov.cn/art/2021/5/26/art_198322_10286095.html) |
| stair_tread | `yitianmen-1` 一天门·孔子登临处坊 | [300,640,900,850] | 日照暖赭色石阶 | #ca9974 / 106–223 | [官网·题诗题联石刻](https://tsgw.taian.gov.cn/art/2021/6/16/art_162237_10286433.html) |
| stair_tread | `nantianmen-2` 南天门 | [360,640,760,1160] | 陡阶比例/踏面接缝 | #9a937a / 55–197 | [官网·古建筑](https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320983.html) |
| stone_balustrade | `daimiao-8` 宋天贶殿 | [0,430,260,600] | 汉白玉色 + 望柱/扶手比例 | #8a7f74 / 11–203 | [官网·岱庙](https://tsgw.taian.gov.cn/art/2021/6/13/art_198322_10286362.html) |
| stone_balustrade | `hongmengong-1` 红门宫 | [0,400,260,700] | 暖灰雕石柱/抱鼓石浮雕 | #6d303f / 1–221 | [官网·红门游览线](https://tsgw.taian.gov.cn/art/2021/5/26/art_198322_10286095.html) |
| stone_balustrade | `yunbuqiao-2` 云步桥（石桥与盘道） | [110,300,470,760] | 沿路石桥栏杆形制 | #122222 / 4–101 | [官网·云步桥和仙人桥](https://tsgw.taian.gov.cn/art/2018/5/16/art_363469_10321322.html) |
| cliff_rock | `shibapan-1` 十八盘 | [650,230,910,560] | 崖壁轮廓 + 花岗岩调 | #40484c / 35–152 | [官网·红门游览线](https://tsgw.taian.gov.cn/art/2021/5/26/art_198322_10286095.html) |
| cliff_rock | `yunbuqiao-1` 云步桥·云桥飞瀑 | [600,240,900,580] | 湿花岗岩崖面 + 苔 | #656153 / 32–153 | [官网·云步桥和仙人桥](https://tsgw.taian.gov.cn/art/2018/5/16/art_363469_10321322.html) |
| cliff_rock | `tangmoya-1` 唐摩崖《纪泰山铭》 | [280,220,760,620] | 赭黄色风化崖面/层理 | #68604e / 46–155 | [官网·石阙碑碣摩崖碑](https://tsgw.taian.gov.cn/art/2021/6/16/art_162237_10286435.html) |
| cliff_rock | `jingshiyu-1` 经石峪《金刚经》摩崖刻石 | [100,380,900,800] | 浅色花岗岩晶粒 + 风化斑 | #9e93a6 / 118–186 | [官网·红门游览线](https://tsgw.taian.gov.cn/art/2021/5/26/art_198322_10286095.html) |
| moss_dirt | `yunbuqiao-1` 云步桥·云桥飞瀑 | [600,240,900,580] | 湿崖苔藓 | #656153 / 32–153 | [官网·云步桥和仙人桥](https://tsgw.taian.gov.cn/art/2018/5/16/art_363469_10321322.html) |
| moss_dirt | `shengxianfang-1` 升仙坊 | [0,0,300,330] | 盘道边苔藓岩坡 | #6c6950 / 24–162 | [官网·红门游览线](https://tsgw.taian.gov.cn/art/2021/5/26/art_198322_10286095.html) |
| moss_dirt | `shibapan-1` 十八盘 | [650,230,910,560] | 崖壁植被色 | #40484c / 35–152 | [官网·红门游览线](https://tsgw.taian.gov.cn/art/2021/5/26/art_198322_10286095.html) |

逐条来源 URL / credit / licenseNote / 实测 RGB 都在 `textures-manifest.json` → `sets[].sourcePhotos[]`；裁切原图见 `public/v4/textures/reference-crops/<set>__<photo>.jpg`。原图总表见 `docs/CREDITS.md`。

## 5. 验证（已实际运行）

```powershell
# 生成（约 26 s；确定性种子）
& $PY scripts/v4/textures/build_textures.py
# 复核（读取 manifest 与磁盘文件重新计算）
& $PY scripts/v4/textures/validate_textures.py
# → sets: 5  max seam ratio: 1.316  referenced files: 16
# → RESULT: PASS
```

`validate_textures.py` 检查：manifest 结构、16 个文件存在、字节数 / sha256 与 manifest 一致、分辨率 1024–2048 且与声明一致、normal 法线单位长（mean 1.000）、nz>0、逐图重算 seam 比并与 manifest 一致、平铺轴 seam ≤1.5、15 个源裁切与裁切框合法、预览图存在、无未引用文件 → **PASS**。

### 5.1 接缝比（seam ratio）

定义：`wrap 缝两侧像素平均绝对差 ÷ 紧邻缝两侧的两对邻像素平均绝对差`。≈1 表示 wrap 缝和普通相邻像素一样平滑，≤1.5 通过（manifest `validation.seamRatioMeaning`）。已把 `granite_paving` / `stair_tread` 的原点平移到最大石板内部，令 wrap 落在石面而非缝底。

| set | albedo u/v | normal u/v | roughness u/v | 平铺轴最大 |
|-----|-----------|-----------|----------------|-----------|
| granite_paving | 0.968 / 1.006 | 0.995 / 1.017 | 0.975 / 0.988 | 1.017 |
| stair_tread | 1.010 / 1.010 | 1.011 / 1.003 | 0.988 / 1.016 | 1.016 |
| stone_balustrade | 1.035 / 28.714 | 1.012 / 1.564 | 1.003 / 1.179 | 1.035（仅 U） |
| cliff_rock | 1.221 / 1.316 | 0.296 / 0.055 | 1.012 / 0.956 | 1.316 |
| moss_dirt | 1.007 / 1.003 | 0.992 / 1.033 | 0.958 / 1.005 | 1.033（mask 亦 ≤1.04） |

### 5.2 统计与尺度

| set | albedo mean sRGB | median hex | lum p10–p90 | rough mean (p5–p95) | normal mean nz | p95 倾角 |
|-----|------------------|------------|-------------|---------------------|----------------|-----------|
| granite_paving | 135,129,116 | #8a8476 | 101–150 | 0.653 (0.584–0.745) | 0.901 | 52.0° |
| stair_tread | 131,121,106 | #857b6b | 96–140 | 0.647 (0.525–0.753) | 0.890 | 52.0° |
| stone_balustrade | 147,140,125 | #9e9889 | 99–167 | 0.673 (0.545–0.831) | 0.897 | 56.0° |
| cliff_rock | 107,100,83 | #6c6554 | 68–125 | 0.783 (0.710–0.859) | 0.786 | 62.0° |
| moss_dirt | 65,65,38 | #3a3922 | 37–86 | 0.903 (0.863–0.941) | 0.802 | 56.0° |

法线由高度场（`normal_from_height`，目标 p95 倾角自动定 strength）顺时针梯度转切线空间：`nx=-∂H/∂x`，`ny=+∂H/∂row`（OpenGL 绿向上），`nz=1` 归一化。每图 `normalStats.strength`、`meanNz`、`p95TiltDeg`、`maxTiltDeg` 已记入 manifest。

## 6. 与 v4 御道的接入

- `world-builder`（task-72）已把本包接入 v4 御道预览：踏面→`stair_tread`、栏杆→`stone_balustrade`、铺装采样→`granite_paving`，并保留原 fallback `public/v4/corridor/textures/`。首版截图摄于 14:41；**最终版贴图（manifest generatedAt 14:43:23）落地后，world-builder 已于 14:45 用同一几何/UV 重拍全部 5 张**：`docs/v2/screenshots/m12b-v4-{hero,close,nose,paving,bal}.png`（14:44:55–14:45:03）。
- 最终版相对首版的收敛：降低铺装/踏面污渍斑块对比（更接近 shengxianfang 实拍灰棕石面）、崖壁重做为“块状节理 + 层理 + 块面调子”、tile 原点平移到最大石板内部（wrap 缝落在石面）、修复预览列布局。路径/命名/UV 不变，**manifest sha256 以最终版为准**。未改任何 v4/引擎文件。
- 未触碰任何引擎 / `src` / `public/v3` / `public/v4/corridor` 文件；写入范围仅 `public/v4/textures/**`、`scripts/v4/textures/**`、`docs/v2/M12_TEXTURES.md`、`docs/v2/screenshots/m12-*`（与 task 写范围一致）。

## 7. 许可与署名

- **照片**：第三方媒体，版权归原权利人（泰山风景名胜区管理委员会 / 泰山景区官网）；仅用于本项目非商业演示与学习，不再许可、不商用、不再分发。逐条 `credit/sourcePage/sourceUrl/licenseNote` 在 manifest。
- **贴图**：基于照片调色板与形制观察的程序化衍生图，沿用项目非商业研究/演示许可；源裁切留在 `reference-crops/` 以便署名与核查。

## 8. 已知限制 / 后续可做

1. 是“照片取色 + 形制参考 + 程序化细节”，不是扫描级贴图；大面铺装/崖壁/台阶很合适，单块文物级近景（如某块摩崖刻字）仍应使用真实裁切或摄影测量。
2. 裁切实测色含拍摄光影（如 `jingshiyu-1` 有蓝紫偏色、`hongmengong-1` 是红墙/阴影），只作色锚；albedo 已去方向光但保留风化污渍。
3. `stone_balustrade` 的雕饰为程式化如意云纹/莲瓣，**并非特定实物的准确复刻**；V 向不是平铺轴。
4. 贴图为 PNG，未转 KTX2/WebP；如需运行时压缩可后续加（不属本次范围）。
5. 5 套贴图已覆盖任务要求的 4 项 + 可选苔藓/土；未做 AO/金属度/高度单图（高度场在生成脚本内部，未落盘——如下游要可加 `*_height.png` 或打包 ORM）。
6. 无引擎改动；本包是否进入实际 v4 运行时由 task-72 集成方决定（已接入首版，见 §6）。

## 9. 复现信息

- 生成器：`scripts/v4/textures/build_textures.py`（`pbr_common.py`）；Python 3.12.14 + numpy 2.3.5 + Pillow 12.3.0（workspace 自带）。
- 种子： granite 1201 / stair 1301 / balustrade 1401 / cliff 1501 / moss 1601；所有随机均来自 `np.random.default_rng(seed)`，重建结果逐字节一致（sha256 已入 manifest）。
- 单套重生成：`python scripts/v4/textures/build_textures.py --only granite_paving`（只写该套，不改 manifest/预览）。
- 生成耗时：全量 ~26 s（本机）。
