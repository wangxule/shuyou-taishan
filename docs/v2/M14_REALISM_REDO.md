# M14 御道写实重做 — 60 m 样板（长条踏石板 + 素面石栏墙 + 中性日光）

> task-75 · 用户反馈 r2「still stiff, European style, no stone grain」→ 重做 60.4 m hero 样段
> 时间 2026-12-19 15:33–16:08 · 只改 60 m 样板（未 propagate 范围）· v3 未动
> 参考：public/media/images/nantianmen-2.jpg（十八盘石阶：每级一整条长条石 + 两侧素石栏墙）、yitianmen-1.jpg

## 1. 改了什么（相对 r2 / lookdev v2）

| | r2（被拒） | M14 重做 |
|---|---|---|
| 踏面 | 每级 2–4 块石板（10 种 joint pattern、随机色差、深色拼缝列）→ 像欧式碎石拼花 | **每级一整条长条矩形踏石板**（4.6 m 通宽，无横向拼缝列）；仅逐级轻微色差 (0.965–1.02) + 中心磨亮 + 边缘污渍 |
| 鼻缘 | 整齐 bevel + −45 mm nose（均匀条纹） | **崩口鼻缘**：逐 lateral 采样随机前缘回缩 0–6 cm、下坠 1–4 cm（hash 驱动），不规则磨损边；保留 bevel/鼻尖基本形 |
| 石栏 | 望柱 + 莲瓣 lathe 柱头 + 栏板浮雕 + 寻杖 + 地栿 + 抱鼓石（欧式/雕饰感） | **素面石栏墙**：连续缓坡顶的低石墙（|lat| 2.42–2.90，高 0.56 m，厚 0.44 m），长条石块 1.45–2.35 m + 3.6 cm 暗缝，逐块色调，顶部略外挑 0.02–0.04 m（压顶感）—— 按 nantianmen-2 照片的十八盘侧墙 |
| 贴图 | r2 低对比但缺石粒 | **texture-builder M14 photo-grain 贴图**（原位覆盖）：照片高通石粒/水渍/磨痕；stair_tread 长条踏面行；stone_balustrade 素面凿石（无云纹/徽章）；granite_paving 不规则铺石；ORM；normalTexture.scale 1.0 |
| 光照 | 暖调 directional + 深色背景（"stiff"） | **中性日光**：浅灰蓝天背景 (#aab6c2) + white sun 1.35 + hemisphere 1.0 + ambient 0.16，exposure 0.84；**texture anisotropy = max**（斜视角石粒不被 mip 糊掉）|
| 预览 | aerial 为主 | **eye-level**（?view=eye / eye2，相机 1.68 m 高于踏面，沿中心线行位置）+ aerial/nose 等；preview.html 开启 max anisotropy + 曝光 0.84 |

## 2. 数字 / QA（scripts/v4/qa-corridor-v4.mjs）
- 几何：**13,213 verts / 19,340 tris / 817,184 B**（r2: 37,805 / 31,296 / 2.04 MB —— 石栏简化 + 去拼缝列，大幅减面）
- stairs: 9,093 v / 17,280 t；parapet: 4,120 v / 2,060 t
- **stepIdx 0–107（108 级）不变**；profile 总步数 1633 不变；s 8251.5→8311.9（60.4 m）不变
- centerTopDev：**+0.018 … +0.030 m**（≤0.04 预算；含 ±1.2 mm 踏面 relief 与鼻缘 chip）
- QA 11/11 PASS（脚本不变）
- 生成器：`scripts/v4/build-corridor-v4-m14.mjs`（V4_PHOTO=1）
- 备份（r2 旧版）：`.tmp/m14-before/`（hero.glb / hero.png / eye.png / nose.png / builder.mjs）

## 3. 文件
- `public/v4/corridor/yudao-man18-start-60m-v4.glb`（M14 重写，同路径）
- `public/v4/corridor/corridor-v4-manifest.json`（M14 features + m14 block）
- `public/v4/corridor/preview.html`（view=hero|close|bal|nose|eye|eye2；中性日光）
- 截图：docs/v2/screenshots/m14-{hero,eye,eye2,nose,close,bal}.png；before/after: m14-lookdev-before-after.jpg
- 未 propagate：`man18_*.glb`（全段）与 `allpaving/` 仍是 r2 几何（同贴图 URI，新 M14 贴图自动生效）；下一步可复用 m14 builder 生成全段。

## 4. 参考依据
- nantianmen-2 裁切（.tmp/m14-ref-nantianmen-stairs.png）：可见踏面为贯通全宽的**长条石板行**（横向无碎拼缝）、鼻缘略不齐有缺口；两侧为**素面石墙**（长条石块、平缓顶），无莲瓣望柱、无雕花栏板。
- r2 → M14 就是把「拼花 + 雕饰」去掉、回到照片里的长条石 + 素墙。
## 5. M14 传播到全段（task-76，15:48–16:00）

- **man18_000 … man18_010（全 638.6 m，1633 steps）** 用 M14 几何重建（`scripts/v4/build-corridor-v4-full-m14.mjs`）：长条踏石板 + 崩口鼻缘 + 素面石栏墙（石栏墙按 chunk 分块、每块 ~1.45–2.35 m，缝 3.6 cm）；M14 photo-grain + ORM。
  - 新计数 **193,001 verts / 288,784 tris / 11,995,628 B（12.0 MB）**（r2: 439,493 / 408,420 / 24.28 MB）；centerTopDev **+0.018…+0.030 m**；QA `man18-full-qa.json` 10/10 PASS。
- **allpaving 66 chunks** 重新生成：v3 几何复用（170,391 v / 312,984 t）+ **M14 granite_paving**（Voronoi 不规则铺石、照片颗粒）4 m UV + ORM；**按 chunk%3 轮换 granite_paving → _b → _c** 破 4 m 重复；QA `allpaving/allpaving-qa.json` 6/6 PASS。
- 预览：`preview-man18.html`（overview 或 ?chunk=N）、`preview-allpaving.html?chunk=30`，改为 M14 中性日光 + max anisotropy；截图 `m14-full-{overview,chunk0,chunk5,allpaving-chunk30}.png`。
- **M14 hero 60 m 未动**；主 manifest 增加 `linked`（M14 数字）与 `m14_propagation`。
