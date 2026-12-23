# evidence/pano-w40 — W40 living-taishan (task-157)

**世界 4997064cd74b8e0d（W49 P1c FINAL · b6 shengxianfang stairs carve，冻结未改）** · anchors sha `5561bbe2f13207f8` · unit **11/11** · audit **37/37** · e2e **67/67**

> 最新重绑链：4b4daf39 → b96bf9ba（W41）→ d38126de（W43/W44）→ 7f3e4970 → f6e2015b → 4c379caa（FINAL #3 hairpin）→ 797d387c（W47 FINAL）→ d4d26458（W49 P1）→ 2933e1e9（W49 P1b）→ **4997064c**（W49 P1c FINAL：b6 shengxianfang stairs carve；union 0a86a610）。见 `rebind-4997064c.json`。W40 不写 world 数据，只读 contentHash。

设计文档：`docs/plans/PANORAMA-W40-LIVING.md` · 机器摘要：`summary.json`。

## 交付一句话

在不改任何几何/碰撞/导航/world 数据的前提下，补上泰山「山事」生活世界：晨钟→日出→开市→暮鼓→收市五件定时事件（随日出日落滑动）、香火烟柱+余烬（6 庙宇站点）、山事 HUD、5 个合成钟鼓 cue、天气联动读数（开收市/人声/香火/灯火/蒸汽）、红门街市 NPC roster 扩到 full 主线、6 hero 场景 staging 截图 + 动态 audit。

## 结果

| 验证 | 结果 | 文件 |
|---|---|---|
| 单测 | **11/11 PASS** | `tests/unit/w40Living.test.mjs` |
| 静态+模型 audit | **37/37 PASS**（+ `world.w44ShoulderRecords` 65） | `evidence/pano-w40/living-audit.json` |
| 真浏览器 e2e | **67/67 PASS**（W44 后修 weather 读数等待：63→67） | `evidence/pano-w40/pano-w40-living-e2e.json`、`e2e-run.log` |
| typecheck | `npx tsc --noEmit` exit 0（app.ts patch 后） | — |
| 世界哈希 | **4997064cd74b8e0d**（W49 P1c FINAL）；union **0a86a610cf984450**（manifest ee401c17）；v2 e3bb50e0 · v3 bba552e5 · v4 01b2e7c3；graph 25ab59c4；shoulder 98875979（58）；attrHash **ad9e1925** · attr(sha) **c98e5c6a** · inventory 1d293ac0 · route-stations aa92bee9 · interiors 2d000395 · merged 31c134cb | `living-audit.json`、`rebind-4997064c.json` |

## 文件

| 文件 | 说明 |
|---|---|
| `living-audit.json` | 静态+模型 audit：世界冻结、anchors、五事日历（春夏冬）、六 hero staging、天气联动、既有系统盘点（灯笼 440 / 旗幡 220 / 8 层声景 / 30 NPC / 24 looks …） |
| `pano-w40-living-e2e.json` | 真浏览器动态 audit：boot、事件编排、天气联动、NPC、6 hero 快照、香火 A/B、FPS 采样、零错误 |
| `summary.json` | 最终哈希 + 关键数字 + 文件 sha16 + caveats |
| `rebind-4997064c.json` | **最新** W49 P1c FINAL 重绑记录（4997064c；b6 shengxianfang stairs carve；union 0a86a610；checks） |
| `rebind-2933e1e9.json` | 历史：W49 P1b FINAL 重绑记录（2933e1e9，后被 P1c 取代） |
| `rebind-d4d26458.json` | 历史：W49 P1 FINAL candidate 重绑记录（后被 P1b 取代） |
| `rebind-797d387c.json` | 历史：W47 FINAL 重绑记录（797d387c） |
| `rebind-4c379caa.json` | 历史：FINAL #3 重绑记录（4c379caa；hairpin 守卫）含 w47Step1 visual-carve 记录 |
| `rebind-final-f6e2015.json` | 历史：FINAL FREEZE 重绑记录（f6e2015，删 6 stale shoulder） |
| `rebind-d381.json` | 历史：W43/W44 首次重绑（d381）记录 |
| `e2e-run.log` | 最新 e2e stdout（含 PASS/FAIL 行） |
| `shots/hero1-dawn-bell.png` … `hero6-summit-sunrise.png` | **6 张 hero 场景**（1440×900，HUD 隐藏） |
| `shots/hero1-daimiao-axial.png`, `hero4-shibapan-lookback.png`, `hero5-tianjie-walk.png`, `hero6-riguanfeng-corridor.png` | hero 补充机位（岱庙中轴 / 十八盘回望云海 / 天街步行 / 观日长廊） |
| `shots/event-dawn-bell-hud.png`, `event-sunrise-riguanfeng-hud.png` | 山事 HUD 可见的事件时刻（晨钟 / 日出） |
| `shots/incense-daimiao-closeup.png` | 岱庙香火近看（6 烟柱 + 1 余烬） |
| `shots/ab-incense-on.png` / `ab-incense-off.png` | 香火层 ON/OFF A/B（同机位） |
| `shots/w40-hero-contact-sheet.jpg` | 6 hero 联系表（1426×1473，带时刻/天气标注） |

## 六 hero 场景（anchors.heroShots，同一份数据驱动 e2e/审计/文档）

| # | hero | 机位 | 时刻 | 天气 | 现场动态（e2e 实测） |
|---|---|---|---|---|---|
| 1 | 山麓晨钟 | 岱庙 `arrival`（山门内望天贶殿） | 06:21 | 晴 | 晨钟 active；香火 0.64（**6 烟柱+1 余烬** activeSites=incense-daimiao）；temple 声景 0.64 |
| 2 | 红门街市 | 步行 s=1780，切向视角 | 10:01 | 晴 | 满市 1.0；**24 山客可见 / 27 在岗**；market 声景 0.95；roadsideLife 120 灯 / 28 幡 / 36 蒸汽 / 40 bays |
| 3 | 松石溪桥 | 云步桥 `waterfall` | 10:01 | 雨后 | 飞瀑 1.0 + 溪流 1.0；mist 0.10；rain 0.12 |
| 4 | 云梯天险 | 十八盘 `hero`（不紧不慢又十八） | 09:01 | 雨后 | 云海 0.764；海拔 1230.6 m |
| 5 | 天门天街 | 南天门 `hero`（紧十八仰望） | 16:46 | 阴 | 云海 0.778；voice 0.88；lantern 0.095（阴天早亮） |
| 6 | 岱顶日出 | 日观峰 `sunrise`（观日长廊日出云海） | 06:53 | 雨后 | 日出 active；云海 0.617；金边 0.957；香火 0.766 |

补充机位：岱庙中轴全景（06:21 晨钟 active）、十八盘回望云海 0.764、天街步行（16:46 云海 0.78）、观日长廊（06:53 日出 active）。

## 动态 audit 关键数字

- **事件编排**：04:00 quiet → 05:55 晨钟（cue templeBell 1，toast 含「晨钟」）→ 06:35 日出（near 于 9840 时 cue sunriseChime 1；远 s=40 不播）→ 07:30 开市（marketOpen）→ 10:00 满市 → 17:10 暮鼓（eveningDrum）→ 17:40 收市（marketClose）→ 20:30 quiet。五 cue 各 ≥1，transition 日志含 begin/end。
- **天气联动**（10:00 红门街市）：crowd 晴 1.0 → 雨 0.34 / 雾 0.62 / 雨后 0.96；lantern 晴 0 → 雨 0.21 / 雾 0.175；incense 晴 0.50 → 雨 0.31 → 雨后 0.46；rain 声景层 0.72；weatherVisual 随 rain。
- **云海 A/B**（十八盘 1230 m，晴 vs 雨后）：0.420 → **0.763**（cloudDeck 2 / cloudPuffs 14 / birds 12 enabled）。
- **NPC（full 主线红门街市窗）**：10:00 可见 24 / 在岗 27（stall 24, full 3/reduced 3/billboard 18）；09–17 每小时可见均 24（min 24 ≥ 12）；03:30 rest → 可见 0；s=40（岱庙）自动 cull → 0。
- **香火 FX**：s=40 近看 activeSites=[incense-daimiao]，6 puffs + 1 ember；livingWorldSetEnabled(false) → puffs 0 / ember 0 / HUD hidden；整帧 A/B changedRatio 2.71%（W49 P1c 复跑，含烟/余烬与 HUD/粒子）。
- **成本**：living tick avg **0.09 ms** / max 3.7 ms（2332 ticks，W49 P1c 复跑）；FX 池 37 mesh（6 站×puff 5–6 + ember，70 m 内才启用）。FPS 观测本机 12.96 (on) vs 12.5 (off) / ratio 1.037；p50 43.85 vs 49.75 ms（本轮同机被其它 e2e 占满，极低，仅观测） —— **headless 共享机噪声大，不作硬门**（历轮 38–103 fps 波动）；判据用单帧成本 + mesh 预算。
- **错误**：apiErrors 0 / consoleErrors 0 / pageErrors 0。
- **W43/W44 回归检查**：无 world 回归；仅 e2e weather 块因 W44 增记录后首帧变慢，clear 读数撞上旧 20:30 view → 加 `setClockWait`/`setWeatherWait` 后 67/67。
- **世界冻结**：app worldDb contentHash **4997064cd74b8e0d**；v2/v3/v4 同 hash；80 cell 六层计数 gameplay/audio/hlod 80, visual 79, collision/navigation 80 未变；W44 road-shoulder records **58**（= manifest 58）；union 0a86a610 / graph 25ab59c4 / profile 2ad6f730 未变。

## 复现

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
node scripts/build-w40-living.mjs
node --experimental-strip-types --test tests/unit/w40Living.test.mjs
node --experimental-strip-types scripts/audit-w40-living.mjs
npx vite build --mode e2e --outDir .tmp/w40-dist --emptyOutDir
npx vite preview --outDir .tmp/w40-dist --port 4230 --strictPort --host 127.0.0.1 --bypass-lock
$env:OPENWORLD_URL='http://127.0.0.1:4230'; node tests/pano-w40-living-e2e.mjs
node scripts/w40-contact-sheet.mjs
```

（e2e 用独立 build 跑，dev server 的并发 HMR 不会打断；也可 `OPENWORLD_URL=http://127.0.0.1:4180` 对 dev server 跑。）

## 缺口 / 注意

- 云海/雾/日轮仍是 sceneryFx（weather+altitude）的视觉；W40 只加 日出 山事窗口 + goldenHour 读数，不造新天气。
- NPC 仍在红门街市 s≈1652–1897（W40 扩到 full 主线同窗）；岱庙/十八盘/岱顶无 roster；24 looks 仍是轻量 marker mesh。
- 香火为程序化 billboard + 余烬，非粒子物理；anchors lateral 为设计级美术位，未做 raycast 标定（70 m 外不启用）。
- 钟/鼓为 WebAudio 合成 cue，无实录素材；仅 near 时才 cue + toast。
- 6 hero 截图是 W40 生活世界 staging 证据（5 个 tour 机位 + hero2 步行），非独立 critic 视觉票。
- 无节庆/庙会内容；未新增 NPC 天气联动数量（天气体现在 crowd/voice 读数与市集/香火强度上）。

## 协调

- W36：晨钟暮鼓支线（s 0 / 1677）与灯笼帖（s 1897）与 W40 事件地点对齐；未改 w36 数据。
- W37：content-interiors 的 app.ts 改动（interiors()/interiorTeleport()/imports）全部保留；W40 只加 living 锚点（9 hunk，文件 13:59:49 版）。
- W38：未触碰 footIK/avatarFootIK。
- 重绑链：4b4daf39（W39）→ b96bf9ba（W41）→ d38126de（W43/W44）→ 7f3e4970 → f6e2015b → 4c379caa（FINAL #3）→ **797d387c（W47 FINAL）** —— W40 只读并重绑 anchors/expected-hash/e2e；`rebind-4997064c.json` 记录。**7f3e49 时我们审计发现 6 条 stale road-shoulder visual records（65 vs manifest 59）并报 world-unify → 删后 f6e2015；18:39:55 hairpin 守卫后 4c379caa；W47 LOD0+lod1+hlod carve 后 797d387c；W49 P1 site-first reconstruction 后 d4d26458；W49 P1b interiors rebake 后 2933e1e9；W49 P1c b6 shengxianfang stairs carve 后 4997064c**。


## FINAL FREEZE 重绑（f6e2015b946a7019）

- world：**f6e2015b946a7019** · v2 `b497cd84…` 819,094 B · v3 `272fc286…` 1,553,459 B · v4 `01bb61fd…` 1,293,378 B · union `a574dcb5…` · graph `5e4bf06b…` · attr `c7eecebe…` · shoulder manifest `9293e951…` (59 chunks)。
- anchors sha → `0126ac5b1f0556ac`；audit union → a574dcb5；`world.w44ShoulderRecords` → 59。
- 重跑：unit 11/11 · audit 37/37 · e2e 67/67（world f6e2015，截图/联系表重出）· pwa-chapters --check OK · tsc exit 0。
- 无回归；`7f3e49`→`f6e2015` 的触发：W40 audit 发现 world.v4 visual.records 65 条 road-shoulder（含 6 个 W37-protected）而 manifest/proxies 59 → 报 world-unify → 删 6 条 stale → FINAL。


## FINAL #3 重绑（4c379caa9a1961fb · 18:39:55 hairpin 守卫后）

- W44 switchback guard：full-061 hairpin 整 chunk 回退 pre-W44 3 列 ramp（lats ±2.3）+ 无 shoulder → protected 7 chunks，wide 58 + 3-col 7 + noRamp 1；after-bypass flagged 0/0。
- world：**4c379caa9a1961fb** · v2 6f4e59fe (818,559 B) · v3 **50351566** (1,552,755 B，W47 carve) · v4 **7d5a3eb9** (1,292,843 B) · union 58aed72b (manifest c6870a33) · graph 25ab59c4 · shoulder manifest 82e1825a (58 chunks / 143,106 tris / 4,080,608 B) · attrHash **3fa3cd7a** · profile 2ad6f730。
- post-FINAL#3 stationSource sync（历史，后由 W47 覆盖）：attractions.json sha 41e6cac48ca26e56 → 现 **6f108af7c72d66f8** · inventory 22665e731f415c24（不变）· route-stations 085f24d49d2b4130（不变）。
- **W47 step1 visual carve（20 landmark LOD0，13,745 tris）**：attractions.json sha **6f108af7c72d66f8** (550,048 B) · attractionsHash **3fa3cd7a9b0cb2f1** · world.v3 **50351566c02bc9f9** · world.v4 **7d5a3eb95cc974d0**；v2 6f4e59fe / union 58aed72b / graph 25ab59c4 / contentHash 4c379caa / inventory 22665e73 / route-stations 085f24d4 / lod1+hlod 不变。
- anchors sha → `0b07d747fb201516`；audit union → 58aed72b；`world.w44ShoulderRecords` → 58。
- 重跑：unit 11/11 · audit 37/37 · e2e 67/67（world 4c379caa，截图/联系表重出）· pwa-chapters --check OK · tsc exit 0。无回归。


## post-FINAL#3 stationSource sync（contentHash 仍 4c379caa）

- （历史）触发：route-stations 追加 w41/w45 字段 → panorama gate 31/33 → 重跑 w23-sync-panorama → world.v3 sha bc01687e642b78be（原 8afb39dc）、attractions.json 41e6cac48ca26e56、inventory 22665e731f415c24、route-stations 085f24d49d2b4130（91,802 B）。（**已被 W47 覆盖**：v3 50351566、attr 6f108af7、attrHash 3fa3cd7a、v4 7d5a3eb9）
- 不变：contentHash 4c379caa9a1961fb · world.v2 6f4e59fe · world.v4 3bc18dec · union 58aed72b · graph 25ab59c4 · attractionsHash c7eecebe · profile 2ad6f730；panorama gate 33/33。
- W40：evidence/rebind-4c379caa.json 与 summary.json 记录新 sha；audit 37/37、unit 11/11、e2e 67/67 复跑仍 PASS（contentHash 未变）。


## W47 step1 visual carve 重绑（contentHash 仍 4c379caa9a1961fb）

- W47 按 W8 shell 判据裁了 20 个 landmark LOD0（13,745 tris；doumugong 2083 / shibapan 2097 / bixiaci 3002 / yuhuangding 1026 / tianjie 1010 / tangmoya 984 / riguanfeng 816 / shengxianfang 755 / wuyueduzun 609 / yitianmen 122 / hongmengong 321 / wanxianlou 218 …）；lod1/hlod 未 carve；full-009 仍 3-col ramp。
- **新 sha**：attractions.json **6f108af7c72d66f8** · attractionsHash **3fa3cd7a9b0cb2f1** · world.v3 **50351566c02bc9f9** · world.v4 **7d5a3eb95cc974d0**；v2 6f4e59fe / union 58aed72b / graph 25ab59c4 / contentHash 4c379caa / inventory 22665e73 / route-stations 085f24d4 / profile 2ad6f730 不变。
- 重跑：unit 11/11 · audit 37/37 · e2e 67/67（world 4c379caa 不变；截图按 carve 后 LOD0 重出）· pwa-chapters --check OK · tsc exit 0。
- 未完成（world-unify）：s3656.7 bench/zone 岩板归属未定未修；lod1/hlod 未 carve。


## W47 FINAL 重绑（797d387c5b8c8114 · 20:16）

- W47 FINAL = 20 landmark LOD0 carve（13,745 tris）+ 19 landmark lod1/hlod carve（38 文件）+ terrain cap s3600–3760 → **contentHash 797d387c5b8c8114**。
- **新 sha**：world.v2 **c8f479e9d193eb41** (818,559 B) · world.v3 **f5a7a735ba0b19ce** (1,552,756 B) · world.v4 **52f5e3b2b56c836e** (1,292,844 B) · attractions **14b43e27bb07f958** (550,049 B) · attractionsHash **4c1fafefb2bf40aa** · inventory **2bef84297ea3df29** · route-stations **da8ed2918a92bf00**；union 58aed72b / graph 25ab59c4 / shoulder 82e1825a (58) / profile 2ad6f730 不变。
- anchors sha → **be067c13c797bd74**（worldContentHash 797d387c）；audit 37/37 · unit 11/11 · e2e 67/67（world 797d387c；6 hero+4 补充截图与联系表已按 W47 FINAL 重出，观感无回归）· pwa-chapters --check OK · tsc exit 0。


## W49 P1 FINAL candidate 重绑（d4d2645805275576）

- W49 P1 site-first reconstruction：4 个 P0 courtyard station 移位（doumugong +27.4 / bixiaci −10.5 / tianjie +17.9 / yuhuangding −20.4）+ pathside 11 + shibapan 栏杆按 profile 重建 → **contentHash d4d2645805275576**；union **b4e808095d0ce5b3**（manifest 67889850）；shoulder 603196d5（58）；graph 25ab59c4 / profile 2ad6f730 不变；merged preview 06ffb8cc。
- **新 sha**：world.v2 **6ba8e85f8ae9f742** (818,903 B) · world.v3 **65d3d15a60f8ddbd** (1,292,981 B) · world.v4 **0a0adece34b83015** (1,292,981 B) · attractions **ee80ee8629b35d0b** (549,842 B) · attractionsHash **f0ac20ac1a585f5d** · inventory **fc69a1bced507aef** (214,165 B) · route-stations **57cf1a27507bec31** (91,802 B)。
- anchors sha → **7fbfcbc17056fc31**；unit 11/11 · audit 37/37 · e2e 67/67（world d4d26458；6 hero + 4 补充截图与联系表已按 W49 P1 重出，观感无回归）· pwa-chapters --check OK · tsc exit 0。


## W49 P1b FINAL 重绑（2933e1e9751910ba）

- W49 P1b：W37 interiors apply（interiorsContentHash **2d00039554336e45**）后重建 union→shoulder→world→nav→rebind→merged；trim yitianmen/hongmengong boundary walls（34–41）→ **contentHash 2933e1e9751910ba**；union **031637341e804f5e**（manifest 596b9f2c）；shoulder **d1509c3fb9b4e22e**（58）；merged **c6a6aaf899af0ae1**；graph 25ab59c4 / profile 2ad6f730 不变。
- **新 sha**：world.v2 **1465f345f51f7eb3** (818,912 B) · world.v3 **d23e93b0c5e1394a** (1,292,989 B) · world.v4 **6633d7cce6fa0b20** (1,292,989 B) · attractions **ec96a64752a67501** (549,841 B) · attractionsHash **fce248130a950738** · inventory fc69a1bced507aef (214,165 B) · route-stations **39efbb87ff3764da** (91,802 B)。
- anchors sha → **7af9e10351e50f5c**；unit 11/11 · audit 37/37 · e2e 67/67（world 2933e1e9；6 hero + 4 补充截图与联系表已按 W49 P1b 重出，观感无回归）· pwa-chapters --check OK · tsc exit 0。


## W49 P1c FINAL 重绑（4997064cd74b8e0d）

- W49 P1c：b6 camera collision @stairs s8746.71 —— shengxianfang shell tris carve（535；shell00 350 / shell01 185；|lat|<=2.4，stairs profile s8734–8794）；chain 重建 union→shoulder→world→nav→w23/pwa → **contentHash 4997064cd74b8e0d**；union **0a86a610cf984450**（manifest ee401c17）；shoulder **98875979d807b60b**（58）；merged **31c134cb4cda8e5c**；interiors 2d000395（不变）；graph 25ab59c4 / profile 2ad6f730 不变。
- **新 sha**：world.v2 **e3bb50e0d4cd0036** (818,912 B) · world.v3 **bba552e5321ef8f7** (1,552,986 B) · world.v4 **01b2e7c389b3f044** (1,292,988 B) · attractions **c98e5c6a0d08f964** (549,840 B) · attractionsHash **ad9e1925a84a9366** · inventory **1d293ac0088cc790** (214,165 B) · route-stations **aa92bee9366293cc** (91,802 B)。
- anchors sha → **5561bbe2f13207f8**；unit 11/11 · audit 37/37 · e2e 67/67（world 4997064c；6 hero + 4 补充截图与联系表已按 W49 P1c 重出，观感无回归）· pwa-chapters --check OK · tsc exit 0。
