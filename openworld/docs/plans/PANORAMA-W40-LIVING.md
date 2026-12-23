# PANORAMA W40 — 山事 · 泰山生活世界（living-taishan, task-157）

> 世界：**4997064cd74b8e0d**（W49 P1c FINAL · b6 shengxianfang stairs carve，冻结未改；W40 只读，重绑链见 §9 / `evidence/pano-w40/rebind-4997064c.json`）· 80 cells · gameplay/audio/hlod 80/80 · 本包不改几何、不改 world.v2/v3/v4、不改 union/collision/nav。
> 哈希链：4b4daf39（W39）→ b96bf9ba（W41）→ d38126de（W43/W44）→ 7f3e4970 → f6e2015b → 4c379caa（FINAL #3）→ 797d387c（W47 FINAL）→ d4d26458（W49 P1）→ 2933e1e9（W49 P1b）→ **4997064c**（W49 P1c FINAL）· v2 e3bb50e0 · v3 bba552e5 · v4 01b2e7c3 · union 0a86a610 · graph 25ab59c4 · shoulder 98875979（58）· attrHash ad9e1925 · attr(sha) c98e5c6a · inventory 1d293ac0 · route-stations aa92bee9 · interiors 2d000395 · merged 31c134cb · anchors sha `5561bbe2f13207f8`。
> 证据：`evidence/pano-w40/`（`living-audit.json` / `pano-w40-living-e2e.json` / `shots/` / `summary.json` / `README.md`）。

## 1. 目标与边界

ONE-TAISHAN-V2 §4 W40：**泰山街市/庙宇气氛：晨钟暮鼓、开收市、香火、灯笼旗幡、人声、雾/云海/日出、天气联动、NPC 密度/日程；6 类 hero 场景截图 + 动态 audit；不降低交互帧率。**

基线（`docs/audits/PLAN-CONFORMANCE-2026-12-21.md` §1.3.7 / §1.3.8）指出的缺口：

| 项 | 基线状态 | W40 处理 |
|---|---|---|
| 晨钟暮鼓 | 只在文案/配乐名，**无定时事件系统** | 新增纯「山事」日历：晨钟/日出/开市/暮鼓/收市五事随日出日落滑动；事件边界 → toast + 合成钟鼓 cue |
| 开收市 | NPC 日程有 stall/closeStall 5 活动；`roadsideLife` 有 shop hours | 新增市集相位机（closed/opening/open/closing/evening）+ 天气加权 intensity；开市/收市事件 + 收市锣/鼓 cue |
| 香火 | 仅香烛店文案；无香火视觉 | 新增 6 处庙宇香火（烟柱 billboard + 余烬）：岱庙/关帝庙/红门宫/斗母宫/碧霞祠/玉皇顶；`incense` 强度随晨钟、白昼、天气 |
| 灯笼旗幡 | `roadsideLife` 已有 440 灯笼 / 220 旗幡（2 cluster、220 bays）；**仅 full route 的 cityStreet 驱动** | 复用为 hero2 街市证据；新增 `lantern` 强度（夜/暮/雾雨雪白天也亮）与 HUD「灯火」 |
| 人声 | `soundscape` 8 层含 market/temple；`roadsideLife` steam | 新增 `voice/crowd` 天气联动读数；hero2 以 soundscape `market` 0.95 + 30 名山客作为动态证据 |
| 雾/云海/日出 | `sceneryFx` 云海（海拔 ≥1080m，weather-weighted）+ 日晕/光柱；非事件 | 新增 日出 山事窗口（sunrise−20..+35）与 `goldenHour` 读数；hero4 云海 0.75 / hero6 0.59，与 cloud sea 联动审计 |
| 天气联动 | timeWeather 6 态 + weatherVisual + sceneryFx + soundscape | `LIVING_WEATHER_FACTORS`：雨雪减人声/香火、雾雨白天点灯、雨后回升；e2e 逐项 A/B |
| NPC 密度/日程 | 30 人 / 24 looks / 6 职业 / 5 named；min 12 可见，**仅 zone=street** | W40 把同一 roster 扩到 **full 主线的红门街市 s 窗**（1652–1897，同 s 轴；窗外自动 cull）；09–17 采样 ≥12 可见 |
| hero 场景 | 只有 attraction hero 机位，无生活世界 6 景 | 6 hero 场景（山麓晨钟/红门街市/松石溪桥/云梯天险/天门天街/岱顶日出）× 定时/定天气 staging 截图 + 动态 audit |

**不做**：不改任何几何/碰撞/导航/世界数据（W40 本身零 world 写入；world 由 W43/W44 与后续 FINAL 推进到 4997064c（W49 P1c FINAL），W40 只重绑 anchors/expected-hash）；不新增 world cell 层；不替换原有 `sceneryFx`/`weatherVisual`/`soundscape`/`roadsideLife` 公式；不改 W36 内容、不碰 W37 interior 包。

## 2. 设计：一日山事（随太阳滑动）

纯函数 `src/game/livingTaishan.ts`（无 DOM / 无 Babylon / 无 Date.now / 无 Math.random）。事件窗口以 `view.sun.sunriseMinute` / `sunsetMinute` 为锚；同一春分日（day 0：日出 06:50，日落 17:10）为：

| 山事 | 窗口 | 地点 | 听/看 | cue |
|---|---|---|---|---|
| 晨钟 | 05:40–06:25（sunrise−70..−25） | 岱庙 · 钟楼（s 30，听半径 1150m） | 香火随之起（头炷香）、temple 声景 0.64 | `templeBell` |
| 日出 | 06:30–07:25（sunrise−20..+35） | 日观峰 · 观日台（s 9840，半径 460m） | 云海金边、sunrise 声景/日晕光柱 | `sunriseChime` |
| 开市 | 07:15–07:55（sunrise+25..+65） | 红门街市 · 关帝庙前（s 1785，半径 280m） | 摊主/山客就位、市声、蒸汽 | `marketOpen` |
| 暮鼓 | 16:54–17:34（sunset−15..+25） | 关帝庙 · 鼓楼（s 1677，半径 700m） | 三通鼓、收摊 | `eveningDrum` |
| 收市 | 17:29–18:09（sunset+20..+60） | 红门街市 · 关帝庙前（s 1785，半径 280m） | 收摊、灯笼初上 | `marketClose` |

- 换季自动移动：day 40（夏）晨钟 03:38、暮鼓 18:56；day 100（冬）晨钟 06:01、暮鼓 16:33（`livingScheduleRows`）。
- `near`：|s−siteS| ≤ siteRadiusM。只有 near 才播 cue + toast；事件本身的 active/记录始终发生。
- `livingTransition(prev,next)`：只比较 activeEvents 集合 → `began` / `ended`；跨日不触发；初始化首帧静默。
- 跨午夜：事件不跨零点；`nextEvent` 给出次日最近事件与 `inMinutes`。

### 2.1 天气联动（`LIVING_WEATHER_FACTORS`）

| weather | crowd | voice | incense | lantern(加亮) | steam | 备注 |
|---|---|---|---|---|---|---|
| clear | 1.00 | 1.00 | 1.00 | 0 | 0.65 | 山色澄明，人声与香火俱盛 |
| cloud | 0.90 | 0.88 | 0.95 | 0.18 | 0.78 | 灯笼早亮一分 |
| fog | 0.62 | 0.65 | 0.82 | 0.35 | 0.85 | 人声与香火低回 |
| rain | 0.34 | 0.36 | 0.62 | 0.42 | 0.55 | 人声/香火弱，灯与蒸汽显 |
| afterrain | 0.96 | 0.94 | 0.92 | 0.14 | 0.75 | 云海最盛，人气回升 |
| snow | 0.30 | 0.30 | 0.68 | 0.50 | 0.95 | 游人稀少，灯暖 |

派生读数（0..1 + 中文 label）：`market`（phase/label/open/intensity/baseIntensity/openCloseClock）、`crowd`、`voice`、`incense`、`lantern`、`steam`、`sun{goldenHour}`、`weatherLink{rain,snow,foggy,afterrain,notes}`、`scheduleLine`、`signature`。

- `incense = clamp01((0.16 + 0.34·daylight + 0.48·bellAffinity) · factor.incense)`（晨钟前 30 分至后 30 分满分）；
- `lantern = clamp01(clamp01(1 − 1.65·daylight) + factor.lantern·(1 − 0.5·daylight))`（夜/暮满灯；雾/雨/雪白天也点）；
- `market` 相位：closed → opening（日出前 65 分起）→ open（日出后 65 分满市）→ closing（日落前 15 分起）→ evening（日落后 75 分后夜市余灯）→ closed（21:00 收净）；`intensity = baseIntensity · crowdFactor`。

### 2.2 香火 FX（`src/game/livingTaishanFx.ts`）

- 6 处设计级锚点（`world-src/living/living-taishan.anchors.json`）：`s` 取 station s（岱庙 s52、关帝庙 s1683、红门宫 s1904、斗母宫 s3175、碧霞祠 s9168、玉皇顶 s9601），`lateralM` −3.0 … 3.0 为美术位（未做地面 raycast；标注 design-level；勘定后岱庙香炉放中轴院左侧，避免落进回廊）。
- 每处：5–6 片 billboard 烟（`sceneryFx` 的 mist 程序纹理）+ 1 片 additive 余烬（sunGlow 纹理）；共用 2 个 StandardMaterial + 2 张 RawTexture；池化 ≤ 6×6+6 = 42 mesh，**只启用 70 m 内站点**（46 m 起淡出），实际同屏 ~5–8 片。
- 逐帧：烟随 `timeWeather.wind` 飘、按 `living.incense.intensity` 调透明度、随 daylight 变暖灰；余烬 2.7 Hz 呼吸。**不写深度、不投影、不拾取、无碰撞**。
- 快照 `window.__openworld.livingWorld().fx`：`activeSites / visiblePuffs / visibleEmbers / sites[].distanceM / avgTickMs`。

### 2.3 声音 prompt（`src/audio/audioDirector.ts`）

新增 5 个合成 cue（纯 WebAudio 振荡器，无新音频素材）：

- `templeBell`：130.81 Hz 基音 + 196/261.63/392/523.25/1046.5 非谐泛音，4.2 s 衰减 + 击槌瞬态；
- `eveningDrum`：三通低鼓（72/48/138 Hz，at 0 / 0.82 / 1.64 s）；
- `marketOpen` / `marketClose`：上行 / 下行小锣铃；`sunriseChime`：C-D-E-G-A 五声长微光。
- 事件开始且 `near` → `gameplayAudio.cue(cue)` + `toast('晨钟 · 岱庙 · 钟楼 · …')`；`audio.cueCounts` 在 e2e 里核。

### 2.4 HUD（`src/ui/livingHud.ts`）

时间/天气条正下方一条紧凑「山事」：`[山事] 晨钟 · 岱庙 · 钟楼 · 05:40–06:25 | 街市 · 市声鼎沸 | 香火 · 香烟袅袅`；无 active 时显示 `下一事 · 暮鼓 16:54`；夜间/雨天 `灯火 · 灯笼初上`。

- 仅 `screen=playing && settings.showTimeWeatherHud !== false && !photo` 时显示；`body.hud-no-timeweather` 也隐藏；`data-active-event / data-market-phase / data-incense / data-lantern / data-day-phase` 与读模型同源。
- 独立模块（不依赖 gameplayUi 内部）；随 app dispose 卸下。

### 2.5 NPC：把红门街市 roster 接到 full 主线

`initNpcPopulation()` 原条件 `zone.id !== 'street' → return`；W40 改为 `street || full`：同一个 `e-npc-roster`（30 人 / 24 looks / 6 职业 / 5 named，slots s≈1652–1897 与 full 同 s 轴）→ `guide.atS(s)` 解析 world x/z 在 full 上一致；窗外（如岱庙/十八盘/岱顶）`computeNpcPopulationFrame` 距离 cull → 0 可见。

- 仅视觉 marker + 活动，无碰撞；`npcPopulation()` 在 full-route hero2 可读，`09:00–17:00` 可见 ≥12。
- 未新增山顶/岱庙 NPC（无 roster 数据；见 §6 缺口）。

## 3. 六个 hero 场景（staging）

`anchors.heroShots` 是 e2e + 审计 + 文档同一份数据：

| # | hero | 镜头 | s | 时刻 | 天气 | 期望动态 |
|---|---|---|---|---|---|---|
| 1 | 山麓晨钟 | 岱庙到站机位（tour `daimiao/arrival`，山门内望天贶殿） | 0 | 06:20 | clear | 晨钟 active；香火 0.64（6 烟柱 + 1 余烬）；temple 声景 0.64；灯火 1.0 |
| 2 | 红门街市 | 步行主街（s 1780，切向视角） | 1780 | 10:00 | clear | 满市 1.0；山客 N 人可见；market 0.95；440 灯笼 / 220 旗幡 |
| 3 | 松石溪桥 | 云步桥 · 云桥飞瀑（tour `yunbuqiao/waterfall`） | 7038 | 10:00 | afterrain | 飞瀑 1.0 + 溪流 1.0；雾/雨余 0.12 |
| 4 | 云梯天险 | 十八盘 `hero`（不紧不慢又十八 · 石阶仰望） | 8090 | 09:00 | afterrain | 云海 0.76（海拔 1230.6m）；另 `hero4-shibapan-lookback` 回望云海 |
| 5 | 天门天街 | 南天门 `hero`（紧十八仰望 · 南天门门洞） | 8523 | 16:45 | cloud | 云海 0.779；voice 0.88；lantern 0.095（阴天早亮）；另 `hero5-tianjie-walk` 天街步行照 |
| 6 | 岱顶日出 | 日观峰 · 观日长廊日出云海（tour `riguanfeng/sunrise`） | 9887 | 06:52 | afterrain | 日出 active；云海 0.617；金边 0.957；香火 0.766；另 `hero6-riguanfeng-corridor` 观日长廊 |

hero 1/2/6 的「晨钟/开市/日出」事件在 staging 时刻为 active；hero 4 云海 / hero 3 飞瀑以 `sceneryFx` + `soundscape` 读数为证。

补充机位（`anchors.heroExtras`，同一 staging 时间/天气）：`hero1-daimiao-axial`（岱庙中轴全景，晨钟 active）、`hero4-shibapan-lookback`（回望云海 0.764）、`hero5-tianjie-walk`（s=8760 天街步行，云海 0.782）、`hero6-riguanfeng-corridor`（观日长廊，日出 active）。

## 4. 实现文件

| 文件 | 说明 |
|---|---|
| `src/game/livingTaishan.ts` | **NEW** 纯山事日历 + 天气联动读模型（`evaluateLivingTaishan` / `livingTransition` / `livingScheduleRows` / `LIVING_WEATHER_FACTORS`） |
| `src/game/livingTaishanFx.ts` | **NEW** 香火烟/余烬 FX + anchors loader/validator（`LivingTaishanFx`） |
| `src/ui/livingHud.ts` | **NEW** 山事 HUD 条（`LivingHud`） |
| `src/audio/audioDirector.ts` | +5 合成 cue（templeBell/eveningDrum/marketOpen/marketClose/sunriseChime） |
| `src/game/app.ts` | 小锚点：import / 8 字段 / init+tick / API `livingWorld()` `livingWorldSetEnabled()` / NPC full 条件 / dispose |
| `scripts/build-w40-living.mjs` | **NEW** 生成 anchors（world-src + public 同文） |
| `scripts/audit-w40-living.mjs` | **NEW** 静态+模型 audit → `evidence/pano-w40/living-audit.json` |
| `world-src/living/living-taishan.anchors.json` + `public/data/living/…` | **NEW** 6 香火点 + 6 hero staging + eventDesign + npcStreet；`anchorsSha256` |
| `tests/unit/w40Living.test.mjs` | **NEW** 11 tests（历法/换季/转移/市集/天气/近场/纯/anchors） |
| `tests/pano-w40-living-e2e.mjs` | **NEW** 真浏览器 6 hero 截图 + 动态 audit（事件/cue/天气/NPC/香火 visible/FPS） |
| `evidence/pano-w40/*` | **NEW** audit/e2e/summary/README/shots |

**零世界写入**：`world.v2/v3/v4` contentHash、union、collision、nav、80 cell 层均未改（`living-audit.json` 校验；`living-*` 为独立 `public/data/living/` 附加数据）。

## 5. 验证与证据（W49 P1c 4997064c · anchors sha 5561bbe2f13207f8）

| 验证 | 结果 | 证据 |
|---|---|---|
| 单测 `tests/unit/w40Living.test.mjs` | **11/11 PASS** | 历法/换季/转移/市集相位/天气因子/近场/纯函数/anchors sha |
| 静态+模型 audit | **37/37 PASS**（含 W44 `world.w44ShoulderRecords` 58 == manifest 58） | `evidence/pano-w40/living-audit.json` |
| 真浏览器 e2e | **67/67 PASS**（W43/W44 后：63→67 修 weather 等待；此前 62→65→66） | `evidence/pano-w40/pano-w40-living-e2e.json` + `e2e-run.log` |
| typecheck | `npx tsc --noEmit` exit 0 | app.ts patch 后 / content-interiors 版本上 |
| 世界冻结 | **4997064cd74b8e0d**；union **0a86a610cf984450**；v2 e3bb50e0 / v3 bba552e5 / v4 01b2e7c3；graph 25ab59c4；shoulder 98875979（58）；attrHash ad9e1925 / attr sha c98e5c6a / inventory 1d293ac0 / route-stations aa92bee9 / interiors 2d000395 | audit + e2e `world.hashStillFrozen` + `rebind-4997064c.json` |
| 视觉 | 6 hero + 4 补充 + 2 HUD 事件 + 香火近景 + A/B 共 15 张（另有联系表） | `evidence/pano-w40/shots/` |

关键实测：

- 事件：04:00 quiet → 05:55 晨钟（toast「晨钟 · 岱庙 · 钟楼」+ templeBell）→ 06:35 日出（near 9840 才 sunriseChime）→ 07:30 开市 → 10:00 满市 → 17:10 暮鼓 → 17:40 收市 → 20:30 quiet；五 cue 各 1，事件过渡日志 begin/end 完整。
- 天气：crowd 晴 1.0 / 雨 0.34 / 雾 0.62 / 雨后 0.96；lantern 晴 0 → 雨 0.21 / 雾 0.175；incense 晴 0.50 → 雨 0.31 → 雨后 0.46；rain 声景 0.72；云海（十八盘 1230m）晴 0.420 → 雨后 0.763。
- NPC（full 主线红门街市）：10:00 可见 24 / 在岗 27（stall 24；full 3 / reduced 3 / billboard 18）；09–17 每小时可见均 24（min 24 ≥ 12）；03:30 可见 0；s=40 自动 cull → 0。
- 香火：s=40 近看 6 puffs + 1 ember（incense-daimiao，dist 12.8m）；toggle off → 0/0、HUD hidden；整帧 A/B changedRatio 2.71%（W49 P1c 复跑；含烟/余烬与 HUD/粒子）；re-enable → 6。
- 成本：living tick avg **0.09 ms** / max 3.7 ms（2332 ticks，W49 P1c 复跑）；FX 池 37 mesh（70 m 窗内 7–8 个启用）。FPS 观测 12.96(on) vs 12.5(off)、ratio 1.037、p50 43.85 vs 49.75 ms（本轮同机被其它 e2e 占满，极低）—— headless 共享机轮次波动大（13–120fps），**仅作记录，不作硬门**；判据用单帧成本 + mesh 预算。
- 零错误：apiErrors 0 / consoleErrors 0 / pageErrors 0。

复现命令见 `evidence/pano-w40/README.md` 与 §7。

## 6. 缺口 / NOT_DONE（如实）

- 云海/雾/日轮仍是 `sceneryFx`(timeWeather+altitude) 的视觉，不是独立 gameplay 事件；W40 只新增 日出 山事窗口 + 金色读数。
- NPC population 仅红门街市 s≈1652–1897（W40 扩到 full 主线同窗）；岱庙/十八盘/岱顶无 roster，山客密度非全山覆盖；24 looks 仍是名册 + 轻量 marker mesh。
- 香火为程序化 billboard + 余烬（非粒子物理，无新增几何）；锚点 lateral 为设计级美术位，未做地面 raycast 标定；远观（>70m）不启用。
- 钟/鼓为 WebAudio 合成（无实录素材）；仅 near 播 cue + toast。
- 6 hero 截图是 W40 的生活世界 staging 证据（5 个走 tour hero 机位 / hero2 步行），**不是**独立 critic 视觉票；美术水准仍需 W42 盲审。
- 未新增节庆/庙会内容；未做 NPC 与天气的可见数量联动（NPC 活动由日程表驱动；天气联动体现在 crowd/voice 读数、市集与香火）。

## 7. 复现

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
node scripts/build-w40-living.mjs
node --experimental-strip-types --test tests/unit/w40Living.test.mjs
node --experimental-strip-types scripts/audit-w40-living.mjs
# e2e：建议独立 build（不受并发 HMR 影响）
npx vite build --mode e2e --outDir .tmp/w40-dist --emptyOutDir
npx vite preview --outDir .tmp/w40-dist --port 4230 --strictPort   # 另开终端
$env:OPENWORLD_URL='http://127.0.0.1:4230'; node tests/pano-w40-living-e2e.mjs
```

## 8. 与 W36/W37/W38/W39 的协调

- **W36**：`晨钟暮鼓` 支线（s 0 听钟 / 1677 听鼓 / 1677 交帖）与 `红门街市 · 灯笼帖`（s 1897）与 W40 事件地点一致；`w36-route-life` 数据未改。
- **W37**：只新增 `public/data/interiors/` + `interiorRuntime.ts`；W40 不写这些文件；双方均不改 world hash。
- **W38**：只动 footIK/avatarFootIK；W40 不碰。
- **W39**：world 4b4daf39 基线；W41 b96bf9ba；W43/W44 d38126de；过渡 7f3e4970；FINAL FREEZE f6e2015b；FINAL #3 4c379caa；W47 FINAL 797d387c；W49 P1 d4d26458；W49 P1b FINAL 2933e1e9；**W49 P1c FINAL 4997064c** — W40 只读并逐版重绑 anchors/expected-hash。
- **W43/W44**：portal 重定位 / 关帝庙左移 10.5m / union 扩列 / road-shoulder 后 W40 全项重跑通过（无回归；仅 e2e weather 块加 wait，见 §9）。

## 9. 世界重绑链（W41 → W43/W44 → f6e2015 → 4c379caa → 797d387c → d4d26458 → 2933e1e9 → 4997064cd74b8e0d · W49 P1c FINAL）

W40 不写 world，只读 world.v4 contentHash；世界由其他 owner 推进，W40 随每版重绑 anchors / expected-hash / evidence：

| 阶段 | world contentHash | anchors sha | 说明 |
|---|---|---|---|
| W40 交付 | 4b4daf39ae2ba9f6 | f9b48582a5bc97ed | W39 FINAL |
| W41 rebind | b96bf9bae2acf55e | 0a1ee24b820a1b34 | 内容/层重绑 |
| W43/W44 | d38126de356a2a8b | cb39bb5eca0161e8 | portal 重定位 / 关帝庙左移 10.5 m / union 3→13 列 / 65 road-shoulder records；e2e weather 块加 wait（63→67） |
| 过渡 | 7f3e49703f64a675 | — | W37 6 内景 chunk 回退 3 列 ramp、shoulder manifest 59；world.v4 road-shoulder visual records 仍 65 |
| FINAL FREEZE | f6e2015b946a7019 | 0126ac5b1f0556ac | 删 6 条 stale road-shoulder visual records → 59 == manifest 59；union a574dcb5 |
| FINAL #3 | 4c379caa9a1961fb | 0b07d747fb201516 | 18:39:55 **W44 switchback guard**：full-061 hairpin 整 chunk 回退 pre-W44 3 列 ramp + 无 shoulder（protected 7 chunks）→ 58 shoulder chunks；after-bypass flagged 0/0；union 58aed72b；graph 25ab59c4；shoulder manifest 82e1825a（58 chunks） |
| W47 FINAL | 797d387c5b8c8114 | be067c13c797bd74 | 20:16：20 landmark LOD0 carve 13,745 tris + 19 landmark lod1/hlod carve（38 文件）+ terrain cap s3600–3760 → contentHash 变（hlod record/sha 链）；union/graph/shoulder 不变 |
| W49 P1 | d4d2645805275576 | 7fbfcbc17056fc31 | site-first reconstruction：4 P0 courtyard station 移位（doumugong +27.4 / bixiaci −10.5 / tianjie +17.9 / yuhuangding −20.4）+ pathside 11 + shibapan 栏杆重建；union b4e80809；shoulder 603196d5（58）；merged 06ffb8cc（被 P1b 取代） |
| W49 P1b FINAL | **2933e1e9751910ba** | **7af9e10351e50f5c** | W37 interiors apply（interiors 2d000395）后重烘 union→shoulder→world→nav→rebind→merged + trim yitianmen/hongmengong boundary walls 34–41；union 03163734（manifest 596b9f2c）→ shoulder d1509c3f（58）；merged c6a6aaf8；graph/profile 不变 |
| **W49 P1c FINAL (当前)** | **4997064cd74b8e0d** | **5561bbe2f13207f8** | b6 camera collision @stairs s8746.71：shengxianfang shell tris carve（535；shell00 350 / shell01 185；|lat|<=2.4，stairs profile s8734–8794）→ chain union→shoulder→world→nav→w23/pwa；union 0a86a610（manifest ee401c17）→ shoulder 98875979（58）；merged 31c134cb；interiors 2d000395 不变 |

最终哈希（**4997064c · W49 P1c FINAL**，2026-12-22）：v2 **e3bb50e0…** (818,912 B) · v3 **bba552e5…** (1,552,986 B) · v4 **01b2e7c3…** (1,292,988 B) · union **0a86a610…** (manifest ee401c17…, 126,604 B) · graph 25ab59c4… · attrHash **ad9e1925…** · profile 2ad6f730… · shoulder manifest 98875979…（58 chunks）· attractions.json sha **c98e5c6a…** (549,840 B) · inventory **1d293ac0…** (214,165 B) · route-stations **aa92bee9…** (91,802 B) · interiors 2d000395… · merged preview **31c134cb…**。

**W49 P1 FINAL candidate**：site-first reconstruction —— 4 P0 courtyard station 移位（doumugong +27.4 / bixiaci −10.5 / tianjie +17.9 / yuhuangding −20.4）、pathside 11、shibapan 栏杆按 profile 重建 → contentHash 797d387c → **d4d26458**；union→b4e80809、shoulder 603196d5（58）；graph/profile 不变；merged preview 06ffb8cc。W40 重绑：anchors sha 7fbfcbc17056fc31，unit 11/11 · audit 37/37 · e2e 67/67；6 hero + 4 补充截图与联系表按 W49 P1 重出，观感无回归。

**W49 P1b FINAL**：W37 interiors apply 后重烘 union→shoulder→world→nav→rebind→merged + trim yitianmen/hongmengong boundary walls（34–41）→ contentHash d4d26458 → **2933e1e9**；union→03163734、shoulder d1509c3f（58）、merged c6a6aaf8、interiors 2d000395；graph/profile 不变。W40 重绑：anchors sha 7af9e10351e50f5c，unit 11/11 · audit 37/37 · e2e 67/67；6 hero + 4 补充截图与联系表按 W49 P1b 重出，观感无回归。

**W49 P1c FINAL**：b6 camera collision @stairs s8746.71 —— shengxianfang shell tris carve（535；shell00 350 / shell01 185；|lat|<=2.4，stairs profile s8734–8794）；chain 重建 union→shoulder→world→nav→w23/pwa → contentHash 2933e1e9 → **4997064c**；union→0a86a610、shoulder 98875979（58）、merged 31c134cb、interiors 2d000395 不变；graph/profile 不变。W40 重绑：anchors sha 5561bbe2f13207f8，unit 11/11 · audit 37/37 · e2e 67/67；6 hero + 4 补充截图与联系表按 W49 P1c 重出，观感无回归。

**W47 FINAL**：20 landmark LOD0 carve 13,745 tris（doumugong 2083 / shibapan 2097 / bixiaci 3002 / yuhuangding 1026 / tianjie 1010 / tangmoya 984 / riguanfeng 816 / shengxianfang 755 / wuyueduzun 609 / yitianmen 122 / hongmengong 321 / wanxianlou 218 …）+ 19 landmark lod1/hlod carve 38 文件 + terrain cap s3600–3760。contentHash 4c379caa → **797d387c**；union 58aed72b / graph 25ab59c4 / shoulder 82e1825a 不变。W40 重绑：anchors sha be067c13c797bd74，unit 11/11 · audit 37/37 · e2e 67/67；6 hero + 4 补充截图与联系表按 W47 FINAL 重出，观感无回归。

**W47 step1 visual carve**：20 个 landmark LOD0 沿 W8 shell 走廊裁 13,745 tris（doumugong 2083 / shibapan 2097 / bixiaci 3002 / yuhuangding 1026 / tianjie 1010 / tangmoya 984 / riguanfeng 816 / shengxianfang 755 / wuyueduzun 609 / yitianmen 122 / hongmengong 321 / wanxianlou 218 …）；lod1/hlod 未 carve；contentHash/routes 未动。新 sha：attr **6f108af7**、attrHash **3fa3cd7a**、v3 **50351566**、v4 **7d5a3eb9**。W40 evidence 已重绑并复跑（unit 11/11 · audit 37/37 · e2e 67/67）；未完成：s3656.7 bench/zone 岩板归属未定未修（world-unify）。

**post-FINAL#3 stationSource sync（历史，已被 W47 覆盖）**：route-stations 追加 w41/w45 字段后 panorama gate 31/33 → 重跑 w23-sync-panorama → world.v3 sha 8afb39dc → bc01687e、attractions sha 41e6cac4、inventory 22665e73、route-stations 085f24d4；contentHash / v2 / v4 / union / graph / attrHash 不变；panorama gate 33/33。W40 evidence 已按新 sha 更新，audit 37/37 / unit 11/11 / e2e 67/67 仍 PASS。

**W40 重绑（4c379caa9a1961fb · 历史）**
1. `node scripts/build-w40-living.mjs` → anchors `worldContentHash=4c379caa9a1961fb`，`anchorsSha256=0b07d747fb201516`；station s 未变，6 香火点 / 6 hero staging 仍对齐。
2. expected-hash：`tests/unit/w40Living.test.mjs`(2) / `scripts/audit-w40-living.mjs` / `tests/pano-w40-living-e2e.mjs` → 4c379caa9a1961fb；audit union → 58aed72b75d9fc0d；`world.w44ShoulderRecords` → **58**（= manifest 58，hairpin 修后再少 1 chunk）。
3. 重跑：unit **11/11** · audit **37/37** · e2e **67/67**（e2e world 4c379caa；6 hero + 4 补充 + 2 HUD + 香火近景 + A/B + 联系表已重出）· pwa-chapters --check OK · tsc exit 0。
4. 证据：`evidence/pano-w40/rebind-4c379caa.json`（哈希链 / 改动 / checks）、`summary.json`、README；历史 rebind 文件保留。

**W40 重绑（797d387c5b8c8114 · W47 FINAL · 历史）**
1. `node scripts/build-w40-living.mjs` → anchors `worldContentHash=797d387c5b8c8114`，`anchorsSha256=be067c13c797bd74`；station s 未变，6 香火点 / 6 hero staging 仍对齐。
2. expected-hash：`tests/unit/w40Living.test.mjs`(2) / `scripts/audit-w40-living.mjs` / `tests/pano-w40-living-e2e.mjs` → 797d387c5b8c8114；audit union 58aed72b / `world.w44ShoulderRecords` 58 **未变**（本来即 58）。
3. 重跑：unit **11/11** · audit **37/37** · e2e **67/67**（e2e world 797d387c；截图/联系表重出）· pwa-chapters --check OK · tsc exit 0。
4. 证据：`evidence/pano-w40/rebind-797d387c.json`、`summary.json`、README；历史 rebind 文件保留。

**W40 重绑（d4d2645805275576 · W49 P1 · 历史）**
1. `node scripts/build-w40-living.mjs` → anchors `worldContentHash=d4d2645805275576`，`anchorsSha256=7fbfcbc17056fc31`；station s 未变，6 香火点 / 6 hero staging 仍对齐。
2. expected-hash：`tests/unit/w40Living.test.mjs`(2) / `scripts/audit-w40-living.mjs` / `tests/pano-w40-living-e2e.mjs` → d4d2645805275576；audit union → b4e808095d0ce5b3；`world.w44ShoulderRecords` 58 未变。
3. 重跑：unit **11/11** · audit **37/37** · e2e **67/67**（e2e world d4d26458；截图/联系表重出）· pwa-chapters --check OK · tsc exit 0。
4. 证据：`evidence/pano-w40/rebind-d4d26458.json`、`summary.json`、README；历史 rebind 文件保留。

**W40 重绑（2933e1e9751910ba · W49 P1b FINAL · 历史）**
1. `node scripts/build-w40-living.mjs` → anchors `worldContentHash=2933e1e9751910ba`，`anchorsSha256=7af9e10351e50f5c`；station s 未变，6 香火点 / 6 hero staging 仍对齐。
2. expected-hash：`tests/unit/w40Living.test.mjs`(2) / `scripts/audit-w40-living.mjs` / `tests/pano-w40-living-e2e.mjs` → 2933e1e9751910ba；audit union → 031637341e804f5e；`world.w44ShoulderRecords` 58 未变。
3. 重跑：unit **11/11** · audit **37/37** · e2e **67/67**（e2e world 2933e1e9；截图/联系表重出）· pwa-chapters --check OK · tsc exit 0。
4. 证据：`evidence/pano-w40/rebind-2933e1e9.json`、`summary.json`、README；历史 rebind 文件保留。

**W40 最新重绑（4997064cd74b8e0d · W49 P1c FINAL）**
1. `node scripts/build-w40-living.mjs` → anchors `worldContentHash=4997064cd74b8e0d`，`anchorsSha256=5561bbe2f13207f8`；station s 未变，6 香火点 / 6 hero staging 仍对齐。
2. expected-hash：`tests/unit/w40Living.test.mjs`(2) / `scripts/audit-w40-living.mjs` / `tests/pano-w40-living-e2e.mjs` → 4997064cd74b8e0d；audit union → 0a86a610cf984450；`world.w44ShoulderRecords` 58 未变。
3. 重跑：unit **11/11** · audit **37/37** · e2e **67/67**（e2e world 4997064c；截图/联系表重出）· pwa-chapters --check OK · tsc exit 0。
4. 证据：`evidence/pano-w40/rebind-4997064c.json`、`summary.json`、README；历史 rebind 文件保留。

**历史 stale shoulder 记录**：7f3e49 时 world.v4 visual.records road-shoulder 65 条（含 6 W37-protected），manifest/proxies 59 → W40 audit 发现并报 world-unify → 删后 f6e2015 → hairpin 守卫后 4c379caa（protected 7 / shoulder 58）→ W47 FINAL 797d387c → W49 P1 d4d26458 → W49 P1b 2933e1e9 → W49 P1c 4997064c。

**W43/W44 后回归**：无 world 回归；唯一修复是 e2e weather 块在 teleport 后轮询 living view（`setClockWait`/`setWeatherWait`）避免读到旧 view（63→67）。
