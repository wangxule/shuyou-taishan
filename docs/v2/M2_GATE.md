# M2 验收记录：全山 25 景 + 岱庙（26 站）

**状态（2026-12-18）：M2 机器验收通过；等待用户验收后进入 M3。**

承接 [R2 gate](M1_ROUND2_GATE.md)（用户已批准）。本轮按 [批量简报](M2_BATCH_BRIEF.md) 生产剩余 23 景，与 R2 三件（岱庙/红门宫/十八盘）合并为 **25 站红门御道 + 岱庙 = 26 站**。

## 1. 交付结果

- **26/26 站**有独立 `public/v2/layout/<id>.json` 与 GLB；23 新件在 `public/v2/models/landmarks/`，R2 三件保留在 `public/v2/models/pilots/`。
- 26 站合计 **2,587,837 tris / 301.0 MB**（23 新件 1,619,145 tris；R2 三件 968,692 tris）。
- 所有新站 4–5 个机位，所有新站有内嵌 baseColor + normal 贴图，无外部图片 URI，references 文件存在。
- 全山 26 站按 `data/v2/landmarks.seed.json` 的顺序与四章编排：山麓（4）/ 红门幽境（6）/ 中天云梯（10）/ 岱顶天街（6）；26 站深链 `#/pilot/<id>` 与全山世界 26 个标记均可打开检视台。
- 新 23 站的来源、实测/估计尺寸、题刻逐字来源、限制在 `research/v2/batch-*.md`（7 份）；独立[题刻速查](<../../research/v2/inscriptions-batch.md>)作为审字参考；各 `public/v2/layout/<id>.json` 带 stats / notes / references。

## 2. 23 件新景分组

| 簇 | 站 | 主要模型内容/数值 |
| --- | --- | --- |
| batch-lower-a | 岱宗坊 29,818；关帝庙 117,954；一天门·孔子登临处 32,356；万仙楼 31,756 | 四柱三间石坊、关帝庙院落与山门戏台、一天门/孔子登临处/天阶石坊群、万仙楼石洞与重檐阁楼 |
| batch-lower-b | 斗母宫 140,302；经石峪 83,510；壶天阁 47,936 | 三进院落斗母宫；经石峪巨石《金刚经》摩崖 + 溪谷亭桥；壶天阁拱门/三清殿/元君殿 |
| batch-mid-a | 回马岭 89,870；中天门 133,580；快活三里 82,250 | 回马岭石坊与诗刻；中天门广场/石坊/财神庙/茶楼/索道站/吊厢；快活三里 150 m 缓坡/泉/石刻 |
| batch-mid-b | 云步桥 71,742；五大夫松 86,122；望人松 30,368；朝阳洞 99,648 | 12.2 m 石拱桥 + 瀑布；五大夫松/飞来石；临崖望人松；朝阳洞岩穴与 30 字万丈碑 |
| batch-upper-a | 对松山 95,508；升仙坊 39,580；南天门 45,473 | 对松山双崖与 120 近/260 远松；升仙坊独立台 + 6 条崖刻；南天门城台/摩空阁/关帝庙 |
| batch-summit-a | 天街 65,924；碧霞祠 81,348；唐摩崖 45,324 | 天街坊/街肆/云海；碧霞祠正殿/山门/配殿/香亭/御碑亭；唐摩崖《纪泰山铭》996 字录文题额 |
| batch-summit-b | 五岳独尊 37,616；玉皇顶 68,556；日观峰·拱北石 62,604 | 五嶽獨尊/昂頭天外刻石；玉皇庙与极顶石/无字碑；拱北石/观日长廊/气象塔 |

完整 26 站清单与逐站 tris/MB/机位/参考数见 [PREVIEW.md](PREVIEW.md) §4；全 26 站默认机位拼版见 [m2-1440-heroes-26.jpg](screenshots/m2-1440-heroes-26.jpg)。

## 3. 主站变化

- `#/` 首页现在含：1:1 泰山世界 → 全山25景章节索引（已上线 26/26）→ 上一景/下一景 → 逐站检视台 → 路线摘要 → 数据口径。R2 三站仍沿用室内氛围；新站按 layout 自动加载 GLB。
- 站点内容：R2 三站用 `content/pilot-landmarks.json`；另外 23 站回退到 `data/stops.json`（description/history/highlights/tips/sources/quote + 实景参考），不走空白。
- 深链 `#/pilot/<26 ids>` 全部有效；`#/v2`→`#/`、`#/v2?pilot=`→`#/pilot/<id>` 旧地址仍兼容。
- 可见文本、aria/title/alt 扫描无 v2/M1/v1/PREVIEW 字样；导航仍是「泰山世界 / 红门御道 / 景点志 / 影像志 / 模型档案」。

## 4. 验证（22:10 CST）

- `npm run validate:batch` → **26/26 layouts，472 checks，0 failures**。检查：每站 layout、GLB 可解析、≥2 机位/preview/defaultCamera、dims、全新站 ≥25k tris、baseColor+normal、≥4 材质、无外链、references 文件存在。
  - 修复了三角面计数里 POSITION accessor 下标 0 被当作 falsy 的 bug（影响 wuyueduzun / shibapan 等以 0 号 accessor 开头的站）；修正后 wuyueduzun 37,616、shibapan 324,673 等与 layout.stats 一致。
- `npm run validate:v2` → 71 checks / 0 fails；`node scripts/v2/validate-geo.mjs` → PASS 68 / FAIL 0；`npm run validate`（v1 数据）→ 652 checks / 0 fails。
- `npm run typecheck` → 0 错误；`npm run build` → 成功（JS 1,125.75 kB / CSS 114.43 kB；`dist/` 约 374 MB）。
- 浏览器（Chromium headless 1440×900，26 站逐站默认机位轮换）：**26/26 成功，拼版 `m2-1440-heroes-26.jpg`**；五个新站深链（中天门/碧霞祠/南天门/五岳独尊/玉皇顶）与岱庙室内加载成功；console error / pageerror / requestfailed = **0**。
- 390×844：`scrollWidth=390`；首页/索引/中天门深链通过；无横向溢出。
- 截图：`m2-1440-hero/world/index/route/data.png`、`m2-1440-pilot-{zhongtianmen,bixiaci,nantianmen,wuyueduzun,yuhuangding}.png`、`m2-1440-daimiao-interior.png`、`m2-390-{hero,index,pilot-zhongtianmen}.png`；旧的 pending 截图保留为 fallback 证据。

## 5. 仍须诚实说明

- **这是精雕批量，不是测绘扫描**：岩体/地形/树/云海为程序化或艺术化复原；部分建筑形制、树石位置、尺寸为估计，详见各 `research/v2/batch-*.md`。
- **题刻异文/不确定项照实保留**：部分匾额/刻石以照片/官方/方志为据；无照片依据的只作建筑名或未刻；如「如登天/如登天际」「千嶂/千障」、快活三里「五嶽之尊」不是「五嶽獨尊」、经石峪为《金刚经》通行本排字示意（非现存 1069 字原位拓片复原，2799/2789/2794 等异文已注）。
- **7 站无实拍参考图**：岱宗坊、万仙楼、回马岭、快活三里、对松山、天街、五岳独尊（`layout.references=[]`；页面回退 data/stops 中也没有，不伪造参考图）。
- **预算**：新 23 件 4–5 机位；每件 30k–140k tris（除 R2 的 467k/177k/325k），部分重点（碧霞祠 81k）低于最初建议的 250–350k 重点预算，但通过了本轮最低 gate；如需要更精细可继续打磨。
- 本轮未开始 M3 的连续自动游览引擎（沿台阶穿门入室 + 索道吊厢）；旧 `#/route` 26站长卷仍是早期 v1 数据，新首页与 26 站精雕检视台是当前主体验。

**下一步**：请用户验收 26 站（尤其新 23 件）与主站；通过后进入 M3 自动游览引擎/索道/路线整合；不通过则按站点返修。
