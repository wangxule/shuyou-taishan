> **已被 M14 取代（2026-12-19 15:44）**：r2 贴图被用户否决（"still too stiff / European / no stone grain"），已全量重做为 M14 照片颗粒版（`public/v4/textures`，原路径覆盖），见 [M14_TEXTURES.md](M14_TEXTURES.md)。本文仅作 r1/r2 历史记录，**不要**再把 r2 当最终版。

# M12-A / r2 照片依据 PBR 石材贴图包 — 写实低对比返修

> 任务：`task-71`（texture-builder） · 日期：2026-12-19 · r1 14:43 交付 → **r2 14:49 返修**（用户反馈“textures too harsh, not realistic”） → world-builder 14:50–14:52 重接 / 重拍。
> 用户诉求（r2）：albedo 对比大幅降低（去掉大块深褐/湿渍云和苔藓斑块，中性灰暖花岗岩，参考 yitianmen / shibapan 日光）；微细节更克制；法线强度降到 0.35–0.55×；缝更深但更细；roughness 更平滑；避免明显 2 m 重复（多尺度+变化）；谨慎使用照片颜色（照片里有饱和秋叶）；给**实际人眼高度光照**的校准预览并与照片对照。

## 0. r2 修订一览（数字来自 manifest，均为实测）

| 维度 | r1（被否） | **r2（本次）** |
|---|---|---|
| albedo 亮度跨度 p10–p90（越窄越柔） | paving 49 · stair 44 · bal 68 · cliff 57 · moss 49 | **paving 17 · stair 14 · bal 35 · cliff 25 · moss 40** |
| 大块污渍 | 深褐/湿渍云 + 大片地衣 + 苔斑（±20–40%） | **删除**：湿渍最多 ~8% 压暗、ochre ~16% 暖移、地衣 ≤12% 且阈值极高；苔仅缝内零星小点 |
| 中性灰暖花岗岩（mean sRGB） | paving 135,129,116 · stair 131,121,106 | **paving 137,133,123 · stair 136,130,118 · bal 158,152,139 · cliff 119,114,101** |
| 法线强度（p95 倾角 / strength） | 52° / 56.7 · 52° / 51.1 · 56° / 70.6 · 62° / 120.2 · 56° / 61.9 | **30° / 37.4 · 30° / 41.8 · 33° / 40.7 · 40° / 109.2 · 34° / 43.9**（≈0.40–0.50×） |
| mean nz | 0.90 / 0.89 / 0.90 / 0.84 / 0.80 | **0.97 / 0.98 / 0.96 / 0.92 / 0.94** |
| 缝 | 17–19 px 宽深槽 + 大 AO（0.70） | **~6 px 细深缝**（4 m/2048 → ~12 mm）；边 AO 提到 0.86，缝色仍深（#46433a / #44403a） |
| roughness mean（p5–p95） | 0.653 (0.584–0.745) · 0.647 (0.525–0.753) · 0.673 (0.545–0.831) · 0.783 (0.710–0.859) · 0.903 | **0.558 (0.525–0.596) · 0.532 (0.463–0.580) · 0.547 (0.494–0.612) · 0.663 (0.631–0.698) · 0.825 (0.796–0.855)** |
| 防重复 | paving 2 m×2 m；stair 2 m×1 m（2 行） | **paving 4 m×4 m（7 排、每排 2–4 块）；stair 4 m×2 m（4 行 = 4 级循环，2048²）**；world-builder 再加 step u hash jitter 0.30 + 镜像 |
| Roughness 接入 | 无人使用（仅 roughnessFactor） | 新增 **`<set>_orm.png`**（R=255, G=roughness, B=0）→ world-builder 已接 metallicRoughnessTexture（metallicFactor 1 / roughnessFactor 1） |
| 校准预览 | 只有 2×2 平铺预览 | **人眼 1.62 m / 50° / 日光** three.js 校准场景 (`preview-eye-level.png` + steps/balustrade) + **与官方照片对照** `calibrated-vs-photo.jpg` |

**r2 预览**：[`preview-grid.jpg`](../../public/v4/textures/preview-grid.jpg) · [`calibrated-vs-photo.jpg`](../../public/v4/textures/calibrated-vs-photo.jpg) · 人眼校准 [`preview-eye-level.png`](../../public/v4/textures/preview-eye-level.png) / [steps](../../public/v4/textures/preview/eye-level-steps.png) / [balustrade](../../public/v4/textures/preview/eye-level-balustrade.png)

![M12 r2 calibrated vs photo](screenshots/m12r2-calibrated-vs-photo.jpg)

![M12 r2 eye-level](screenshots/m12r2-eye-level.png)

**引擎内交叉验证**（world-builder 14:50–14:52 接入 r2 后重拍）：[`m12b-v4-lookdev-before-after.jpg`](screenshots/m12b-v4-lookdev-before-after.jpg)（before 14:45 → after 14:52）、[`m12b-v4-eye.png`](screenshots/m12b-v4-eye.png)、[`m12b-v4-eye2.png`](screenshots/m12b-v4-eye2.png)、`m12b-v4-{hero,close,bal,nose,paving}.png`。

![M12-B lookdev before/after](screenshots/m12b-v4-lookdev-before-after.jpg)

## 1. 交付文件

```
public/v4/textures/
├─ textures-manifest.json          # r2 清单：约定/路径/物理尺度/源照片/校验/ORM/eye-level 元数据/许可
├─ preview-grid.jpg                # 1680×1938：albedo 2×2 / normal / roughness / 打光预览（r2 重生成）
├─ calibrated-vs-photo.jpg         # 1560×1632：人眼校准渲染（ours） vs 官方照片裁切（stairs/balustrade/paving/cliff）
├─ preview-eye-level.png           # 1440×900 人眼校准全景（wide）
├─ preview/eye-level.html          # three.js 校准场景（可复现，读原生贴图）
├─ preview/eye-level-steps.png     # 人眼贴地近景：台阶（1.28 m 眼高）
├─ preview/eye-level-balustrade.png# 人眼近景：栏板（1.55 m 眼高）
├─ reference-crops.jpg + reference-crops/  # 15 个源照片裁切证据（同 r1，未改）
├─ granite_paving/  granite_paving_{albedo,normal,roughness,orm}.png   (2048, 4 m×4 m)
├─ stair_tread/     stair_tread_{albedo,normal,roughness,orm}.png       (2048, 4 m×2 m, 4 行)
├─ stone_balustrade/ stone_balustrade_{albedo,normal,roughness,orm}.png (1024, 1.42 m×0.90 m, U 平铺)
├─ cliff_rock/      cliff_rock_{albedo,normal,roughness,orm}.png       (2048, 4 m×4 m)
└─ moss_dirt/       moss_dirt_{albedo,normal,roughness,mask}.png      (1024, 1.5 m×1.5 m, 可选)
scripts/v4/textures/
├─ build_textures.py               # 生成全部贴图 + ORM + 预览 + manifest；--only <set>
├─ pbr_common.py                   # 周期噪声 / Voronoi / 石板布局 / 法线 / 无缝度量
├─ validate_textures.py            # 复核 20 文件、sha、ORAM、接缝、源裁切、预览
├─ eye_level_preview.mjs           # Playwright 截 eye-level.html（1440×900）
└─ compose_compare.py              # 合成 calibrated-vs-photo.jpg
docs/v2/screenshots/m12r2-*.png|jpg, m12-textures-preview.jpg, m12-texture-source-crops.jpg
```

规模：**5 套 × (albedo/normal/roughness)** + 4× ORM + moss mask = **20 张 PNG 贴图**；含预览/裁切总计约 **58.9 MiB**。

### 约定（与 manifest `conventions` 一致）

- **albedo**：sRGB 8-bit RGB PNG；只烘焙漫反射风化/污渍，无方向光照明；r2 对比度刻意压低（见 §0）。
- **normal**：切线空间 **OpenGL**（R=+X 右，G=+Y 上/green up，B=+Z 出）；平面=(128,128,255)，`n = rgb/127.5 − 1`；DirectX 请翻 G。`normalStats` 记录 strength/meanNz/p95TiltDeg/maxTiltDeg。**r2 的 normalTexture.scale 应保持 1.0**（强度已经在贴图里降好）。
- **roughness**：线性 8-bit 灰度 PNG；r2 平均 0.53–0.66、波动明显收窄；乘 `roughnessFactor`。
- **orm**：`granite_paving` / `stair_tread` / `stone_balustrade` / `cliff_rock` 新增：**R=255（中性 AO）、G=roughness、B=0（metallic）**。按 glTF 正确用法：`metallicRoughnessTexture` + `metallicFactor=1` + `roughnessFactor=1.0`；three.js 读 roughness=G、metalness=B=0。**不要把灰度 roughness 直接当 metallicRoughnessTexture**（B 会被当金属度）。
- **mask**：`moss_dirt_mask.png`，255=苔藓覆盖，可作叠层权重。
- **UV**：u→右，v→下；物理尺度=`世界米 / repeatMeters`。r2 物理 repeat 有变：**paving 4×4 m；stair 4×2 m；balustrade 1.42×0.90 m（仅 U 平铺）；cliff 4×4 m；moss 1.5×1.5 m**。
- **无缝**：周期 FFT 噪声 + 周期 Voronoi + 环面石板布局；paving/stair/cliff 在生成末尾把 tile 原点滚到最平滑处（seam 落石面/顺纹），seam 比 ≤1.18。

## 2. 各套（r2）

### 2.1 `granite_paving` — 2048²，4.0 m × 4.0 m，UV 双向

- 7 排石板（0.52–0.62 m 深），每排 2–4 块（宽 0.95–2.2 m），错缝；**细深缝 ~6 px（~12 mm）**，倒角 20 px buff；边缘崩口稀疏、3 条发丝裂；细微晶粒 + 长石亮屑/云母暗屑；per-slab tone ±3.5%，warm/cool ±2.6。
- 色彩：mean `137,133,123`、median `#8a867b`；lum p10–p90 = 122–139（span **17**，r1 49）；无大面积深斑。
- 用法：`u=lat/4, v=s/4`；双向可平铺；可旋转 90°。world-builder 已按此接线。
- seam：albedo 0.98/0.99 · normal 1.00/1.00 · roughness 0.99/1.03。

### 2.2 `stair_tread` — 2048²，4.0 m (u) × 2.0 m (v)，**4 排 0.5 m 踏面**，UV 双向

- 4 行 = 4 级循环：行 0 整板 / 行 1 两拼（0.57/0.43）/ 行 2 整板 / 行 3 两拼（0.36/0.64）；每行行首（v=row start）是**磨光踏鼻带**（高斯 band，albedo +~6–8、roughness 下探 0.41、height 微凹），中央踩磨略亮，细缝 + 缝内零星苔，2 条发丝裂；tone ±3.5%。
- 色彩：mean `136,130,118`，median `#898277`；span **14**（r1 44）。
- 用法（**r2 新 UV**）：`u=(lat+2.62)/4.0`；`v = 0.25*(step%4) + 0.25*(sB−s)/RUN`（sB=踏面前缘；v=row start 朝前缘）。world-builder 实现为 `u=(lat+2.62)/4 + 0.30*hash(step)` + 按级镜像，`v=0.25*(step%4)+0.25*t`。
- seam：albedo 0.95/1.10 · normal 0.97/1.00 · roughness 0.98/1.05。

### 2.3 `stone_balustrade` — 1024²，1.42 × 0.90 m，**U 平铺**（V=整块栏板高）

- 仍为寻杖 / 束腰 / 边框+凹板（如意云纹圆光、宝珠、四角云头、云卷、顶部小如意、七瓣莲瓣、连珠）/ 须弥座；**浮雕幅度 0.155（r1 0.25→-38%），p95 33°（r1 56°）**。
- 色彩：mean `158,152,139`，median `#a49f90`，span **35**（r1 68）；凹处积灰从 0.62→0.30，AO 0.22→0.12，neck 0.20，地衣 ≤0.20，雨痕 0.24；暖灰更亮更柔。
- 用法不变：`u=s/1.42`，`v=1−(y−ground)/0.90`；world-builder 已接。V 不是平铺轴（seam 21.3 属面板边界）。U seam 1.18。

### 2.4 `cliff_rock` — 2048²，4.0 × 4.0 m，UV 双向

- 中性灰花岗岩（mean `119,114,101`，median `#787366`）：块状 Voronoi 节理（4×3，局部裂）+ 次级细裂（9×7，更稀）+ 层理岩脊；节理更细（0.040/0.060），裂暗混合 0.55/0.18（r1 0.85/0.35）；块面 tone ±7%，ochre 0.22、水渍 0.28、地衣 0.24、缝苔 0.36；AO 0.82–1.00。
- 法线 p95 **40°**（r1 62°）；roughness mean 0.663。seam：0.04 span...→ albedo 1.04/0.95 · normal 1.00/0.99 · roughness 0.98/1.00（tile 原点搜到最平滑处）。
- 用法不变：`UV = 米 / 4`；可旋转/翻转；可叠 moss_dirt。

### 2.5 `moss_dirt` — 1024²，1.5 × 1.5 m，可选

- 低对比苔藓/腐殖土叠层：褪色绿→黄绿、枯叶、石子、湿土；mean `76,76,53`；normal p95 34°（r1 56°）；roughness 0.825；seam 全 ≤1.02；mask 0.94/1.01。
- 用法：opq 地被，或 `mix(stone, moss, mask)` 叠在缝/崖壁。

## 3. 照片依据（裁切 + 实测色，r1 起未改）

源图均来自 `public/media/images/`（泰山景区官网；版权归原权利人，仅本项目非商业演示/学习，不再许可）。裁切框为 1200 px 宽副本上的 `[x0,y0,x1,y1]`；`median / p10–p90` 是裁切实测 sRGB（含现场光影，只作色锚，不等于 albedo 均值）。**r2 取色只用石/台阶区域；不取秋叶/天空；ochre 仅保留低饱和暖移。**

| 套件 | 照片（id） | 裁切框 | 用途 | 实测 median / p10–p90 lum | 来源页 |
|------|-----------|--------|------|---------------------------|--------|
| granite_paving | `daimiao-8` 宋天贶殿 | [120,500,980,680] | 广场石板尺度 + 日照灰调 | #dcd6cd / 122–225 | [官网·岱庙](https://tsgw.taian.gov.cn/art/2021/6/13/art_198322_10286362.html) |
| granite_paving | `shengxianfang-1` 升仙坊 | [120,330,560,800] | 盘道石板比例 + 风化灰棕调 | #868175 / 73–160 | [官网·红门游览线](https://tsgw.taian.gov.cn/art/2021/5/26/art_198322_10286095.html) |
| stair_tread | `shengxianfang-1` 升仙坊 | [120,330,560,800] | 踏面主参考：长条石板、灰棕、踏鼻磨亮 | #868175 / 73–160 | [同上](https://tsgw.taian.gov.cn/art/2021/5/26/art_198322_10286095.html) |
| stair_tread | `yitianmen-1` 一天门·孔子登临处坊 | [300,640,900,850] | 日照暖赭色石阶（仅取石色，不含红叶） | #ca9974 / 106–223 | [官网·题诗题联石刻](https://tsgw.taian.gov.cn/art/2021/6/16/art_162237_10286433.html) |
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

逐条 sourceUrl/credit/licenseNote/实测 RGB 在 manifest `sets[].sourcePhotos[]`；裁切图 `public/v4/textures/reference-crops/<set>__<photo>.jpg`；总表 `docs/CREDITS.md`。

## 4. 人眼高度校准预览（r2 新增）

**目的**：r1 的 2×2 平铺预览看不出“在场景里好不好看”；用户否的是场景观感。r2 用**固定、公开的校准参数**在 three.js 里搭一个 1:1 尺度的场景，再用**官方照片**并排对照。

- 页面：`public/v4/textures/preview/eye-level.html`（three.js r187，读原生贴图）；截图：`preview-eye-level.png`（1440×900 wide）、`preview/eye-level-steps.png`、`preview/eye-level-balustrade.png`。
- 相机：`PerspectiveCamera(50°)`，**眼高 1.62 m**；wide 在 (0.42,1.62,2.62) 看向 (0,1.05,−3.2)；steps 1.28 m / bal 1.55 m。
- 光照（模拟晴天日光、**无后期调色**）：HemisphereLight 1.55（sky `#dce8f5` / ground `#8d8779`）＋ DirectionalLight 2.35（`#fff2dc`，位置 6.5,16,8.5，2048 PCFSoft 阴影）＋ fill 0.65（`#c4d5e6`）；ACESFilmic 曝光 1.0，sRGB 输出；雾 `#c3d5e2` 14–72（让 26 m 外崖壁轻微空气透视）。
- 几何：4 m 铺地大平面；8 级台阶（run 0.55 m / rise 0.17 m / 宽 3.2 m，接近 v4 十八盘步幅）；两侧各 3 块 1.42×0.90 m 栏板（y=0..0.90）；远处 26 m 崖壁。所有贴图用**原生 repeatMeters、normalScale 1.0，并接 roughnessMap**（与 r2 交付一致）。
- 注意：这是**校准场景，不是 v4 御道网格**；引擎内证据用 world-builder 的 `m12b-v4-eye*.png` / 重拍图。

**对照表** `calibrated-vs-photo.jpg`：4 行 = stairs / balustrade / paving / cliff；第 1 列 = 我们的 eye-level 渲染，后面 2–3 列 = 对应官方照片裁切。

读法 / 结论：
- 石面亮度：paving albedo 均值 137,133,123（#8a867b）落在 shengxianfang 梯面实测 #868175 附近；stair 136,130,118（#898277）；bal 158,152,139（#a49f90）比 daimiao 白栏在阴影里的 #8a7f74 略亮（photo 含阴影，作色锚 OK）。
- 视觉：删掉大块 sepia 云/苔斑后，eye-level 里石面读作**灰暖花岗岩**而不是“脏泥/锈水”；细深缝 + 轻倒角仍保留板缝节律；台阶只剩轻微磨亮鼻缘与中央踩磨。
- 照片的秋叶、天空、游客、强烈日照暖色**未**进入 albedo（只取石面实测色/形制；yitianmen 的橙调只取了很小一部分）。
- 局限：校准场景里直线台阶/直栏板是简化版，没有 v4 的 bullnose 几何与错缝变宽；因此它验证的是“材质在日光人眼尺度的读感”，不是最终构图。

## 5. 验证（r2 已实跑）

```powershell
& $PY scripts/v4/textures/build_textures.py      # 全量 ~39 s（含 ORM、2× 分辨率 stair、预览）
& $PY scripts/v4/textures/validate_textures.py   # → sets: 5  max seam ratio: 1.182  referenced files: 20
#    RESULT: PASS
node scripts/v4/textures/eye_level_preview.mjs <out.png> wide|steps|bal   # 需本地 server 4174 指向 public/
& $PY scripts/v4/textures/compose_compare.py      # → calibrated-vs-photo.jpg
```

`validate_textures.py` 除 r1 的项外：检查 **20 个贴图文件**、ORM 的 G==roughness / R==255 / B==0、所有预览文件存在（含 eye-level 三张 + calibrated-vs-photo）、平铺轴 seam ≤1.5（现在含 ORM 与 mask）；结果 **PASS**，无 warning。

### 5.1 seam 比（wrap 差 ÷ 邻像素差，≤1.5 通过）

| set | albedo u/v | normal u/v | roughness u/v | 平铺轴最大 |
|-----|-----------|-----------|----------------|-----------|
| granite_paving | 0.980 / 0.986 | 0.997 / 1.001 | 0.986 / 1.026 | 1.026 |
| stair_tread | 0.948 / 1.098 | 0.974 / 0.997 | 0.981 / 1.049 | 1.098 |
| stone_balustrade | 1.182 / 21.313 | 0.985 / 1.726 | 1.069 / 1.078 | 1.182（仅 U） |
| cliff_rock | 1.038 / 0.949 | 0.998 / 0.986 | 0.975 / 0.999 | 1.038 |
| moss_dirt | 0.953 / 0.979 | 0.966 / 1.015 | 0.964 / 0.990 | 1.015（mask 0.94/1.01） |

### 5.2 统计（r2）

| set | albedo mean sRGB | median hex | lum p10–p90 (span) | lum std | rough mean (p5–p95, std) | normal p95 / strength / meanNz |
|-----|------------------|------------|---------------------|---------|---------------------------|-----------------------------------|
| granite_paving | 137,133,123 | #8a867b | 122–139 (17) | 9.23 | 0.558 (0.525–0.596, 0.029) | 30° / 37.4 / 0.970 |
| stair_tread | 136,130,118 | #898277 | 121–135 (14) | 7.82 | 0.532 (0.463–0.580, 0.038) | 30° / 41.8 / 0.976 |
| stone_balustrade | 158,152,139 | #a49f90 | 131–165 (35) | 13.88 | 0.547 (0.494–0.612, 0.041) | 33° / 40.7 / 0.962 |
| cliff_rock | 119,114,101 | #787366 | 99–124 (25) | 10.0 | 0.663 (0.631–0.698, 0.023) | 40° / 109.2 / 0.918 |
| moss_dirt | 76,76,53 | #474b32 | 52–91 (40) | 15.31 | 0.825 (0.796–0.855, 0.023) | 34° / 43.9 / 0.939 |

法线由高度场自动定 strength 到目标 p95 倾角；`normalUnitLenMean` 全 1.000–1.001。r1→r2 对比见 §0。文件大小（r2）：paving 4.60/7.10/1.84/2.25 MB（albedo/normal/roughness/orm）；stair 4.44/7.27/1.76/2.16；bal 0.32/1.95/0.42/0.53；cliff 4.36/8.84/1.16/1.50；moss 1.09/2.33/0.34/0.42 + mask 0.42。

## 6. 与 v4 御道接入（r2）

- world-builder 已在 **14:50–14:52** 接入 r2：`stair_tread` 4×2 m（`u=(lat+2.62)/4 + 0.30*hash(step)` + 按级镜像；`v=0.25*(step%4)+0.25*t`）；`granite_paving` 4×4 m（u=lat/4, v=s/4）；`stone_balustrade` 不变；**ORM 已接 metallicRoughnessTexture（metallicFactor 1, roughnessFactor 1）**；`normalTexture.scale` 回 1.0；顶点色 joint tint 0.70、slab tint 0.955–1.04；balustrade 提到 weathered grey；预览光照变柔。
- 截图：`docs/v2/screenshots/m12b-v4-lookdev-before-after.jpg`（before 14:45 → after 14:52）、`m12b-v4-eye.png`、`m12b-v4-eye2.png`、以及重拍 `m12b-v4-{hero,close,bal,nose,paving}.png`（14:50–14:51，对应 r2 14:49:48 的最终贴图）。
- 本包未改引擎 / `src` / `public/v3` / `public/v4/corridor`；写入范围：`public/v4/textures/**`、`scripts/v4/textures/**`、`docs/v2/M12_TEXTURES.md`、`docs/v2/screenshots/m12*`。

## 7. 许可

- 照片：第三方媒体，版权归原权利人（泰山风景名胜区管理委员会 / 泰山景区官网）；仅本项目非商业演示/学习用，不再许可、不商用、不再分发。逐条 `credit/sourcePage/sourceUrl/licenseNote` 在 manifest。
- 贴图：基于照片调色板/形制观察的程序化衍生图，沿用项目非商业研究/演示许可；源裁切保留在 `reference-crops/`。

## 8. 已知限制 / 后续

1. 照片只作色锚+形制参考（非像素拼贴、非扫描）；r2 对比度压得很低是有意的（用户反馈 harsh），在很暗/很平的引擎光照里可能偏平，可让引擎调曝光/环境光；不要再叠重 vertex-colour 对比。
2. 防重复：4 m 贴图 + 7 排/4 行 + world-builder 的 step u hash jitter + 镜像，足够打散 60 m 样板；超长直道若要更强，可后续加低频 macro 叠色（未做，world-builder 目前没接）。
3. `stone_balustrade` 雕饰仍为程式化如意云纹/莲瓣，不是具体实物复刻；V 不是平铺轴；石块的高光/阴影主要靠 normal 与光照。
4. 校准场景是简化版（无 v4 的 bullnose 网格、宽缝变化），只用于材质读感校准；最终以 world-builder 的引擎截图为准。
5. 生成耗时 ~39 s；eye-level 截图依赖本地 server 4174 + Playwright chromium（路径写在 `eye_level_preview.mjs`）。
