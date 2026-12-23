# W11 泰山古松精模 — evidence (FINAL · W23 重烘)

> task-121 · owner pano-pines-hires · generated 2026-12-20，**W23 重烘 2026-12-21 09:15**
> **FINAL（2026-12-21 09:15）**：W23 山路阶梯化（full-profile `e73bd7d4…`，22,246 行 / 6,249 阶）→ W28 重烘 25 站 ground terrace → W9 重烘 terrain（`b5ae555d…`，924,340 B）→ W11 重烘古松（新布局 7 点改位）。W24 现已按 W11 active 隐藏 legacy 松 mesh（`LandmarkRuntime.setMeshSuppressor` + `app.tickLegacyPineMask`）。
> 上一版（12-20 21:55，W8 final / 3f433e44 / 2d09eb06 / 8bd326c9）已被本版取代 —— 全文以本 README / §13 的 12-21 数据为准。

## 输入快照（来自 pano-pines-e2e.json.samples.inputs）

| 输入 | sha256 |
|---|---|
| `public/data/generated/full-profile.json` | `e73bd7d488dae4cc200446cfc3368d7e56a1b47891fa09f836c2aad1f4504cef` |
| `public/data/landscape/terrain-high.json` | `b5ae555d9cd7042d0c628ce9a4a2b320d1a194d1522d5fceb4367c9ec64ba212` |
| `public/data/world.v3.json` | `544f88cb75d8efe658b33b4932924402a1006d9d7da88b6293990dce8e44d197` |
| `public/data/trees/manifest.json` | `99aaf466cf3c43b5833f57afa2a64bd7e2e11915df60b6db18c0da58d64296e3` |

- `pines-build.json.generatedAt` = 2026-12-21T01:12:42.788Z
- `pano-pines-e2e.json.generatedAt` = 2026-12-21T01:15:03.924Z（`ok: true`, 48/48）
- world contentHash `2012082d530306d1` / attractionsHash `33740da972f85b4d`；terrain-high 924,340 B；benches 30,065 verts / 57,046 tris
- 测试：`pano:pines:unit` 9/9 PASS · `pano:pines:e2e` 48/48 PASS · `landscapeBackdropVeg` 18/18 PASS · `tsc --noEmit` 0 error（W23 重烘 + W24 mask 后）

## 文件

| 文件 | 内容 |
|---|---|
| `pines-build.json` | 6 资产×2 tier triangles/vertices/bytes/sha/尺寸；15 placement 审计（corridor 10.3 / slope 0.40 / obstacle / spacing）；剔除 9 pine + 2 broadleaf；`ok:true` |
| `pano-pines-e2e.json` | 48 项检查 + samples（场景、window、triangles、loadMs、fps、pixel diff、inputs sha） |
| `shots/*.png` | 15 张 1280×800 截图（W23 新相机；见下） |
| `contact-sheet.png` | 4×3 缩略图 |
| `before-after.png` | 2×2：望人松（7190 view）/ 五大夫松（7120 view）× (?pines=0 BEFORE vs W11 high AFTER) |

## 关键数字（W23 FINAL）

- 6 资产 high 合计 337,018 tri / 16.31 MB；standard 56,871 tri / 2.65 MB（tier ratio 0.17）。
- 15 株 / 7 点：五大夫松 3（7106,13 / 7114,11.5 / **7138,−12**）、望人松 2（**7196,−12** hero / **7152,12**）、对松山 6（7693,13.5 / 7693,−12 / 7709,−11 / 7713,10.3 / 7718,19.5 / 7753,16.5）、快活三里 **6574,13.5**、中天门 6021,14.8、云步桥 7011,12.5、十八盘 8098,13.3。
- **低模替换：9 株 low-poly pine + 2 株 broadleaf**（15 circles；W23/W9 重烘后减少，此前 17+4）→ 望人松 7170 窗 low-poly pine **424**（C 基准 433）。
- 窗口峰值：五大夫松+望人松同窗 **298,220 tri / 5 instances / 8 meshes**（s 7170）；对松山 **279,924 tri / 6 instances / 4 meshes**（s 7693–7753）。7106 窗现 4 株 / 214,300 tri。
- 首次 4 资产 load：`loadMs` 545.8 ms（fetchCount 4；12.5 MB localhost）；到对松山再拉 2 资产（fetchCount 6）。
- 走测：`simulate(1.2s, walk)` with/without pines → endS 7724.18 / 72 ticks 完全一致（纯 visual）。
- 像素：古松 on→off @7190 `meanAbs 2.290 / changedRatio 0.0634`；?pines=0→W11 @7190 望人松 `7.045 / 0.2133`；五大夫松（7120 回看）`4.007 / 0.1191`。
- FPS（headless，共享机）：古松 ON avg 120 / p95 8.4 ms；OFF 120；gameplay on/off 均 120；`perf()` since-boot avg 84.3 / p95 23.6 / p99 76.4（含首次加载尖峰 250 ms）。
- W24 legacy 隐藏：古松 active（active placements 的 spotId）→ 该站 legacy 名匹配 `/pine|needle|foliage_cards|vegetation_trunks/i` 的 mesh 被 `setMeshSuppressor` 隐藏（wangsong/duisong 实测 5/6 active 时 legacy 全 disabled、`ancientPine:*` 不动）。`?pines=0` 时无 active → mask off → legacy 松重新可见（即 before 图）。

## 截图索引（shots/，W23 新相机）

| 文件 | 内容 |
|---|---|
| `01-wangrensong-high.png` | 望人松 hero（**s=7190**，看 7196,−12）· 同机位 A/B |
| `02-wangrensong-high-pines-off.png` | 同机位 `ancientPines.setEnabled(false)`（像素 on/off diff 用） |
| `03-wangrensong-lowpoly-before.png` | 同机位 `?pines=0` 基准（legacy 松 + 无 W11） |
| `03b-wudaifusong-lowpoly-before.png` | 五大夫松 7120 回看 `?pines=0` 基准 |
| `04-wudaifusong-pair-high.png` | 五大夫松 pair+灯笼 · **s=7120** 回看 north（aim 3.0） |
| `05-wudaifusong-closeup-high.png` | 五大夫松近景（7105,4.5 → south 2.2） |
| `06-duisongshan-walk-high.png` | 对松山步行视角（**s=7695** 前行，两侧高松夹道） |
| `07-duisongshan-grove-high.png` | 对松山松海（**7700 看 tall-02@7693**，aim 4.5） |
| `08-kuaihuosanli-high.png` | 快活三里古松（**6564**，aim 5.0） |
| `09-zhongtianmen-high.png` | 中天门古松（6012；上方被 W9 bench 的 switchback 上层平地遮天 — W28 ground terrace 形状，W9 已报 lead+W28；非 W11，树可见） |
| `10-yunbuqiao-high.png` | 云步桥古松 |
| `11-shibapan-high.png` | 十八盘古松 |
| `12-wangrensong-standard.png` | standard tier（50,065 tri / 5 株）望人松 @7190 |
| `13-ancient-pine-closeup.png` | 岱宗古松近景（**7132** 看 wudafusong-old@7138,−12） |
| `14-wudaifusong-walk-high.png` | 五大夫松步行视角（s=7100） |

## e2e 检查概览（48 checks，W23 布局）

- A street 默认：landscape off → 无古松、无 `ancientPine:` mesh。
- B full+mainline+high：runtime attached；spawn idle；五大夫松 7106 窗 **4 株 / 3 assets / 6 mesh / 214,300 tri**；visual-only；thin instances（`thinOf(ids)` 动态）；loadBudget；7120 回看；望人松 7170 窗 5 株 / 298,220 tri；pines on/off 像素；toggle 恢复；gameplay FPS；对松山 6 株 279,924 tri / 4 mesh；走测不变；沿路单点；`landscapeSet({vegetation:false})`；回 s=0 窗口清空；无错误。
- C `?pines=0`：ancientPines null、0 mesh；7190 同机位像素 diff 7.045；7120 五大夫松基准 diff 4.007。
- D standard：tier=standard，50065 tri（< high 25%）；duisong standard 48030 tri。
- E `?landscape=0`：nothing loaded。

## 备注

- W23 重烘后，新 terrain 下 7 处原位的坡度超阈，已改位（见 docs/plans/PANORAMA-W11-PINES.md §13 表）；最终 corridorMin 10.3 / slopeMax 0.40 / auditOk。
- 12-20 版遗留：`?panorama=1` 导览里的 legacy 松模型——W24 mask 现按 W11 active spots 在 mainline 隐藏 legacy 松（已实测 wangren/duisong）；导览双树建议参见 docs §9。
- 地形/路线数据由 W23/W28/W9 维护；若再改 full-profile / terrain / collision，请重跑 `node scripts/build-ancient-pines.mjs` → unit → e2e（会重算 y 与校验）。
- 复现：`npm run pano:pines:unit` · `node tests/pano-pines-e2e.mjs` · `node scripts/build-ancient-pines.mjs`（dev server 4180）。
