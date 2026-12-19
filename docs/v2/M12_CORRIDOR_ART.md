# M12-B 御道写实升级 v4 — 十八盘样段 + 铺装样段

> task-72 · additive（只新增 public/v4，不改 v3 / 引擎）· 时间 2026-12-19 14:34–15:09
> 参考照片：public/media/images/shibapan-1.jpg（十八盘远景）、nantianmen-2.jpg（南天门石阶近景）、nantianmen-1.jpg
> 依赖：public/v3/corridor/profile.json（只读）；贴图见 §4。

## 1. 交付物

| 文件 | 内容 |
|---|---|
| public/v4/corridor/yudao-man18-start-60m-v4.glb | **hero 样段**：十八盘慢十八盘起点 60.4 m（s 8251.5→8311.9，stepIdx 0–107，共 108 级），v4 新台阶 + 新石栏 + PBR |
| public/v4/corridor/yudao-paving-12m-v4.glb | **全廊道铺装样段**：平缓段 s 5660→5672（12 m），v4_paving_slab 石板铺装 atlas |
| public/v4/corridor/preview.html | 预览页（three.js + GLTFLoader，本地 lib/ 已带）：?view=hero|close|bal，?asset=paving |
| public/v4/corridor/corridor-v4-manifest.json | 清单：范围/特性/QA/计数/材质/换贴图说明 |
| public/v4/corridor/corridor-v4-qa.json | QA：11/11 PASS（见 §3） |
| public/v4/textures/** | **task-71 texture-builder 照片依据 PBR 包**：stair_tread / stone_balustrade / granite_paving（已接入 hero 与铺装样段，2048/1024），另 cliff_rock/moss_dirt 备选 |
| public/v4/corridor/textures/*.png | fallback 程序 PBR 贴图 9 张（V4_PHOTO!=1 时用） |
| scripts/v4/build-corridor-v4.mjs | hero 样段生成器（从 profile 读 stepY/中心线） |
| scripts/v4/build-paving-sample-v4.mjs | 铺装样段生成器 |
| scripts/v4/gen-fallback-textures.py | fallback PBR 贴图生成（numpy+PIL） |
| scripts/v4/qa-corridor-v4.mjs | QA 脚本 |
| docs/v2/screenshots/m12b-v4-{hero,close,bal,paving}.png | 预览截图 4 张 |

## 2. 升级内容

### 2.1 台阶（参考 nantianmen-2 的十八盘石阶）
- **磨损鼻缘 (bullnose)**：每级踏面由 4 条 s-行组成：后缘 → 平面（sB−0.16）→ 斜鼻（sB−0.085, −12 mm）→ 鼻尖（sB, −45 mm），形成磨圆的倒角 + 前突下弯的鼻头；立面与上一级鼻尖相接（riser 0.22 m）。
- **中心磨损下凹 (wear sag)**：每级中心 6–22 mm 的下凹（按 step hash），高斯衰减到两侧（1.3 m）。
- **变宽石板拼缝**：10 种 joint pattern（每级随机），把 4.6 m 路宽分成 2–4 块不同宽度石板（joint 列：−1.2/−1.75/−0.6/0.6/1.2/1.75 组合）；拼缝列：−6 mm 凹槽 + 深色顶点色（0.42）。
- **逐板色差**：每块石板独立 tint（0.90–1.08×）+ 逐级变化；顶点色调制 albedo。
- **原有断面保留**：路宽 ±2.3 m 冠形 + 路缘/路肩 ±2.62/±6.5 与 v3 dyFor 公式一致；竖向仅 +0.013–0.029 m 偏差（冠 − 磨损）。
- 108 级 stepIdx 0–107，与 v3 profile 完全对齐（stepY 直接取 profile arrays，步长 RUN=(8311.9−8251.5)/108=0.55929 m，rise 0.1747 m 级）。

### 2.2 石栏（参考 nantianmen-2 两侧石栏）
- **望柱**：0.36×0.36 柱础（plinth）→ 0.24 方柱身 → 0.28 颈带 → **莲瓣柱头**（lathe：10 边、8 瓣调制的 7 环轮廓，0.98→1.205 m）。
- **栏板**：地栿（0.14×0.16）→ 栏板（0.095 厚，0.52 高）→ **浮雕卡框**（0.13 厚凸起，0.28 高）→ **寻杖**（0.16×0.15）+ 寻杖帽（0.20×0.05）。
- **抱鼓石**：样段两端各一（10 边鼓形 + 底座）。
- 望柱间距 1.82 m（33 根 + 端柱，与 v3 同）；栏板 |lat|=2.8（与 v3 一致）。总 28,712 verts / 14,016 tris。

### 2.3 铺装（全廊道 spec）
- **v4_paving_slab**：2 m × 2 m atlas（1.0×0.5 m 石板，1/2 错缝 running bond，深缝 + 石纹），配 2 m repeat UV：u=lat/2，v=s/2。
- 铺装样段 12 m（s5660–5672）：525 verts / 960 tris，逐板 subtle tint；验证 UV/材质。
- 全廊道套用 spec：v3 chunk 的 TEXCOORD_0 为 u=(lat+6.5)/13、v=s/4 → 乘以 repeat：u_new=u*13/2、v_new=v*4/2；把 v3 表面材质换为 v4_paving_slab 即得全廊道铺装（未改引擎，只有 spec）。
- 材质定义都在 manifest（materials[] 里 v4_paving_slab 已带贴图引用）。

### 2.4 PBR 材质与贴图（已接 task-71 照片贴图）
| 材质 | 照片贴图 set | UV 映射（已实现） | 说明 |
|---|---|---|---|
| v4_stair_stone | public/v4/textures/stair_tread (**v2 4.0×2.0m**, 4 rows×0.5m) | u=(lat+2.62)/4.0 (+0.30 hash jitter, hash>0.5 镜像), v=0.25*(step%4)+0.25*(sB−s)/RUN | 鼻缘 band 在 v=0 朝前缘；逐级 4 行轮换 + jitter → 无统一条纹 |
| v4_balustrade_stone | public/v4/textures/stone_balustrade (1.42×0.90m, 1024) | u=s/1.42, v=1−(y−ground)/0.90 | 寻杖/云纹栏板/须弥座带；望柱用同图 |
| v4_paving_slab | public/v4/textures/granite_paving (**v2 4×4m**, 2048) | u=lat/4, v=s/4 | 错缝石板（更大 layout），低对比 |
- 法线：**OpenGL +Y green up**（v2 map 强度已降 0.4–0.5×，normalTexture.scale=1.0）；albedo sRGB。
- **ORM 已接**：<set>_orm.png 作 metallicRoughnessTexture（G=roughness, B=0 metal），metallicFactor=1, roughnessFactor=1.0。
- 常驻 fallback：public/v4/corridor/textures（程序生成，V4_PHOTO!=1 时用），不依赖照片包也能出图。regen: `$env:V4_PHOTO='1'; node scripts/v4/build-corridor-v4.mjs`。
- 贴图来源/许可：public/v4/textures/textures-manifest.json（task-71：sourcePhotos + licensing + 裁切，paving/楼梯/石栏照片均取自 public/media/images）。

- 顶点色 COLOR_0 直接乘 albedo（glTF 规范）：做石板色差/拼缝/路肩土色。
- task-71 照片贴图已到并已接入（build 时 V4_PHOTO=1）；glb 内 images 用相对路径 ../textures/<set>/<set>_{albedo,normal}.png。

## 3. QA（scripts/v4/qa-corridor-v4.mjs → corridor-v4-qa.json，11/11 PASS）
- hero：37,805 verts / 31,296 tris / 2,042,708 B GLB（照片贴图 v2 + ORM 版）；2 primitives（stairs 9,093 v 17,280 t；balustrade 28,712 v 14,016 t）；3 materials。
- 与 v3 profile：**center top 偏差 +0.013…+0.029 m（mean +0.021）**（冠 − 磨损；≤ 0.04 m 预算）。
- **profile 不变**：总 step 数 1633（三 zone 合计）不变；hero slice step 108（0–107）。
- glTF 2.0：magic/version ok，POSITION min/max 有效，normal + albedo 引用存在。
- 铺装样段：525 verts / 960 tris；v4_paving_slab。
- v3 目录未改（git status 仅新增 v4/docs/scripts/v4）。
- **碰撞兼容**：本资产纯视觉；v3 collider 不动即可。v4 顶面 ≤ +0.03 m 于 v3 profile，路宽/肩宽/石栏 lat 2.8 不变 → 现有 strip/collider 仍适用。若接引擎时把 v4 当碰撞面：需注意 v4 踏面为连续坡（鼻缘 −45 mm 只视觉），最大步高 0.22 m < autostep 0.35 m。

## 4. 预览
- 页面：`http://127.0.0.1:4174/v4/corridor/preview.html`（?view=hero|close|bal；`?asset=paving` 看铺装）。
- 截图：docs/v2/screenshots/m12b-v4-{hero,close,bal,nose,paving}.png（**14:45 用 texture-builder 最终版贴图 14:43 重拍**，validator PASS）。
- 用 three.js r（v3 corridor-demo 的 three.module.js）+ GLTFLoader；`window.__v4ready` 供截图脚本等待。

## 5. 局限 / 下一步
- 仅 60.4 m hero 样段 + 12 m 铺装样段（additive）；全廊道仍是 v3 几何。
- 未接引擎（按任务要求 no engine edits）；接法：corridor-full 的 8251.5–8311.9 段用 v4 GLB 替换/叠加 v3 对应 60 m；或复用本生成器按 step 循环生成全 638.6 m 十八盘。
- 石栏“莲瓣”柱头为程序化 lathe 近似（10 边 8 瓣），不是雕刻级；栏板浮雕为凸框式（非写实云纹雕刻）。
- 照片贴图（task-71）到位后可替换 fallback（见 §2.4）。
## 6. Lookdev pass v2（14:52）— 按用户反馈「贴图太硬/不真实」

**Before**（14:45 旧 v1 贴图）: 高对比褐黄云斑、强法线、深色拼缝 (vertex 0.42)、深色石栏、面板浮雕过深、逐级统一条纹 → [m12b-v4-lookdev-before-after.jpg](screenshots/m12b-v4-lookdev-before-after.jpg) 左列。
**After**（14:52，texture-builder realism pass v2 + 资产/光照调整）: 右列。

改动（几何不变，QA 11/11 PASS）：
- 贴图换 texture-builder **v2**（低对比中性灰、细缝、法线强度已烘入 0.4–0.5×）；UV/repeat 随 v2 改：stair 4×2 m（4 行）、paving 4×4 m（u=lat/4, v=s/4）、balustrade 不变（1.42×0.90）；normalTexture.scale 回 1.0。
- **ORM 接入**：<set>_orm.png 作 metallicRoughnessTexture（metallicFactor=1, roughnessFactor=1）。
- 顶点色对比降低：台阶 slab tint 0.955–1.04（原 0.90–1.08），拼缝 0.70（原 0.42），kerb/路肩提亮；石栏 stone 1.04/1.02/0.95（原 .94/.92/.86），dark 0.94、finial 1.02 → 风化灰。
- 栏板浮雕减弱：凸出 0.13→0.103，高 0.28→0.24，颜色改与板同（原 stoneD）。
- 台阶去掉统一条纹：逐级 u 偏移 0.21→0.30 + 镜像（hash>0.5）、v 按 step%4 轮换 0.25*(step%4)+0.25*t + 深度 jitter → 板宽/踏面纹理逐级变化。
- 预览光照柔化：hemisphere 1.38 (原 1.0)、sun 1.45 (原 2.4)、fill 0.55、ambient 0.22、exposure 1.0；新增**平视（eye-level）**视图 ?view=eye / ?view=eye2（相机 1.68 m，沿中心线行位置）。
- 对比图：docs/v2/screenshots/m12b-v4-lookdev-before-after.jpg（上：远景 before/after；下：近景 before/after）。新平视图：m12b-v4-eye.png / m12b-v4-eye2.png。
- 未动：几何 37,805 v / 31,296 t、centerTopDev +0.013–0.029 m、108 steps / 1633、QA。
