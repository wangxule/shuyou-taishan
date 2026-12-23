# 夜间月光 + 时间 / 天气 / 月光设置开关（用户反馈 2026-12-20）

> task-129 · owner `c-time-weather` · 2026-12-20
> 用户反馈：「晚上时，太暗了，看不清，增加月光效果，当前视角下，增加亮度。在设置里面可以修改，是否开启时间，天气等。」
> 状态：**已实现 + 单测 + 真浏览器 e2e**；未执行 git。
> 新增/改动文件：`src/world/timeWeather.ts`、`src/game/weatherVisual.ts`、`src/core/settings.ts`、`src/ui/settingsPanel.ts`、`src/game/app.ts`、`tests/unit/timeWeather.test.mjs`、`tests/unit/weatherVisual.test.mjs`、`tests/unit/panoramaConfigUi.test.mjs`、`tests/c-slice-e2e.mjs`、`tests/night-moon-settings-e2e.mjs`（新）、本文件（新）、`evidence/night-moon-settings/`（新图）、`evidence/night-moon-settings-e2e.json`（新）。

## 1. 结论（TL;DR）

- **夜间不再看不清**：夜（晴，23:00）的 WebGL 画布均值从改前 `29.59` → 现在 **78.80**（std 42.29，r/g/b 73.1/78.2/85.1）；正午 134.99 仍明显更亮（夜 ≈ 0.58×正午）。抬升来源：
  - 同一盏 `DirectionalLight` 夜间变成**冷蓝月光**（晴夜 1.43，= baseline 2.6 × 0.55；仰角 66.3°、方位 142.3°）；
  - `HemisphericLight` 夜间下限 0.425（改前 0.194）；天空 clearColor `[0.0688, 0.1276, 0.2556]`（改前 `[0.0331, 0.0538, 0.1046]`）；scene.ambientColor `[0.1375, 0.1736, 0.24]`（改前 ≈[.054,.071,.105]）。
  - 不打额外灯、不加后处理/曝光：仍是既有 1 盏方向光 + 1 盏半球光；性能结构不变。
- **月光是被天气过滤的**：`moonAmount`（0..1）在 23:00 为 clear 1.0 → afterrain .75 → cloud .55 → snow .50 → rain .42 → fog .32；即使雾夜也留了 0.32 的月光 + 夜间 ambient 地板，不会回到近黑。
- **月光可以关**：设置里「夜间月光」关掉 → 映射精确回退到改前暗夜（e2e：均值 78.8 → 30.71，hemi .1939，sky 近黑）；打开 → 恢复 78.79。
- **设置里真的能开关时间 / 天气**（不是只隐藏 HUD）：在既有「山行画境」区新增 3 个勾选 + 已有「界面显示节气·天气状态条」：

  | 设置字段 | 控件 | 默认 | 关闭后做什么 |
  |---|---|---|---|
  | `timeCycleEnabled` | `#settings-time-cycle` | true | 时钟定格到 **10:00 白天**，并且 `tickTimeWeather` 停止（时间/天气都暂停）；再开从 10:00 继续走 |
  | `weatherEnabled` | `#settings-weather-enabled` | true | 立即 `setWeather('clear')` 无限期强制常晴（forced clear，可逆）；再开 `clearForcedWeather` 交还随机天气 |
  | `moonlightEnabled` | `#settings-moonlight` | true | 关闭月光/夜间地板 → 回到旧暗夜；再开恢复月光 |
  | `showTimeWeatherHud`（已有） | `#settings-twhud` | true | 仍只隐藏状态条，不影响时钟（既有行为不变） |

  四个勾选在 `#set-sec-pano` 的 `.ps-toggle-grid` 里两列排布；持久化在 localStorage `shuyou-ts.settings.v1`（schemaVersion 仍 2，追加字段），切换即时生效；重载后恢复并应用；「恢复默认」全部回 true。
- **e2e**：新 `tests/night-moon-settings-e2e.mjs` **26/26 PASS**（console 0 / page 0）；`tests/c-slice-e2e.mjs` 更新夜间断言后 **309/309 PASS**；`npm run typecheck` → exit 0。
- 单测：timeWeather **50/50**（+2 moon），weatherVisual **30/30**（+4 新，重写 2 个旧夜间），panoramaConfigUi **14/14**（+1 toggles）。受影响 3 套重点测试全绿。

## 2. 问题与改前改后数字

**改前**（`evidence/c-slice-e2e.json` 21:35 快照；`evidence/c-weather-night.png` 的旧画面）：晴夜 23:00 `sunIntensity = 0`、`hemiIntensity = 0.1939`、`clearColor = [0.0331, 0.0538, 0.1046]`、画布 160×100 均值 **29.59**（std 18.96），正午 135.82 → 夜不到正午 22%，基本只剩灯笼/自发光，路面与建筑看不清。

**改后**（本任务 e2e，同机位 1280×800、`?zone=street&quality=standard`、晴 23:00）：

| 指标 | 改前 | 改后（月光开） | 月光关（新开关） |
|---|---:|---:|---:|
| 画布 mean | 29.59 | **78.80** | 30.71 |
| 画布 std | 18.96 | 42.29 | — |
| 画布 rgb | — | 73.1 / 78.2 / 85.1（偏冷） | — |
| hemiIntensity | 0.1939 | **0.425** | 0.1939 |
| sunIntensity（有效方向光） | 0 | **1.43** | 0 |
| solarIntensity | 0 | 0 | 0 |
| moonIntensity | 0 | 1.43 | 0 |
| moonAmount | 0 | 1 | 0 |
| lightSource | none | **moon** | none |
| clearColor | [.033,.054,.105] | [.0688,.1276,.2556] | [.0331,.0538,.1046] |
| sceneAmbientColor | ≈[.054,.071,.105] | [.1375,.1736,.24] | ≈旧值 |

- 正午晴：`sunIntensity=2.6, hemiIntensity=0.85, lightSource='sun', moonAmount=0`，像素 mean 134.99 —— **参考态 08:00 重放 baseline 的既有单测仍逐位相等**（moonAmount=0，只走原太阳路径）。
- e2e 中的夜间可读性断言：`mean > 55 && mean < noon.mean*0.7 && std > 20 && b > r`。旧「night < 60 / hemi < 0.25 / near-black」断言按新需求改写成「still darker than noon but readable」，并保留 `snow > night*1.15` / `reset > night*1.3` 的相对关系。
- c-slice e2e 新读数：noon mean 135.88 → night 77.70（旧 29.59）、snow 99.72、reset 128.38。

## 3. 月光模型（timeWeather 纯数据）

新增 `MoonSample` / `computeMoonAngles(clock, options)` / `getMoonSample(state)`，并挂到 `TimeWeatherView`：`view.moon`、`view.moonAzimuthDeg`、`view.moonElevationDeg`、`view.moonlight`（= moon.moonlight）。

- **简化满月**：月亮与太阳相对（hour angle + 180°，declination 取反）→ `moon.elevationDeg === -sun.elevationDeg` 恒等（测试 1e-9）。夜间（太阳 < −6°）月亮必在地平线上（例：春分 23:00 moon el 51.17°、az 155.6°；冬至午夜 77.19°；夏至午夜 30.31°；春分午夜正南 53.75°）。不是月相/星历，也没有月亮盘/星星渲染。
- `moonlight = 1 - sun.daylight`：深夜深 1、晨昏 0.5、白天 0；`isMoonUp = elevationDeg > 0`；`elevation01 = clamp(el/90, 0, 1)`；`direction` 同太阳 ENU 约定。
- 新增导出：`MoonSample, computeMoonAngles, getMoonSample`。不影响原 sun 字段与既有 sun 测试（新增 2 个 moon 测试后 timeWeather 共 50）。

## 4. 月光 → 场景（weatherVisual）

### 4.1 公式 / 常量

新增导出常量（`src/game/weatherVisual.ts`）：

| 常量 | 值 | 用途 |
|---|---|---|
| `MOON_INTENSITY_RATIO` | 0.55 | 满月方向光 = `baseline.sunIntensity × 0.55 × moonAmount`（晴夜 2.6→1.43） |
| `MOON_COLOR` | [0.64, 0.78, 1.0] | 冷蓝月光漫反射色 |
| `MOON_WEATHER_VISIBILITY` | clear 1 / cloud .55 / fog .32 / rain .42 / afterrain .75 / snow .50 | 天气对月光的穿透 |
| `NIGHT_HEMI_FLOOR_RATIO` | 0.5 | 夜间半球光相对 reference ambient 的地板（晴夜 hemi = .85×.5=.425） |
| `NIGHT_AMBIENT_TINT_FLOOR` | [0.55, 0.62, 0.8] | sceneAmbientColor / hemiDiffuse / ground 的冷蓝下限 tint（× baseline） |
| `NIGHT_SKY_TINT_FLOOR` | [0.16, 0.22, 0.36] | 夜空 clearColor 的下限 tint（× baseline）；避免近黑 |
| `MOON_VISIBLE_ELEVATION_MAX_DEG` | 12 | 月出高度 → 可见度 smoothstep(0..12°)，月亮贴地时渐入 |

- `moonAmountForView(view) = clamp01(moon.moonlight × smoothstep(0..12°, moon.elevationDeg) × MOON_WEATHER_VISIBILITY[weather])`；23:00 晴 = 1；雨 = .42；雾 = .32；等。
- 夜间衰减 `fade = 0.5 + 0.5×moonAmount`：`ambientRatio = max(原 ambientRatio, 0.5×fade)`；`ambientTint[c] = max(原通道比, NIGHT_AMBIENT_TINT_FLOOR[c]×fade)`；`skyTint` 同理。这些 floor 只在 `moonlightEnabled && moonAmount>0` 时生效 → 白天/晨昏 untouched。
- 方向光二选一：`useMoon = moonIntensity > solarIntensity`。生效的 `sunIntensity / sunColor / sunDirection / lightElevationDeg` 是**有效方向光**：白天是太阳（原路径），夜里是月光。太阳的纯量另存为新字段 `solarIntensity`；并新增 `moonIntensity, moonAmount, moonElevationDeg, moonAzimuthDeg, moonDirection, moonColor, lightSource ('sun'|'moon'|'none'), moonlightEnabled`。
  ⚠️ 语义变化：旧 e2e/文档把 `sunIntensity` 当纯太阳（夜 0）；现在 `sunIntensity` 是**实际写入 DirectionalLight 的有效强度**（夜里 = 月光 1.43），纯太阳读 `solarIntensity`；`lightSource` 可直接判别。c-slice e2e 已按此更新。
- `moonlightEnabled` 是 `WeatherVisualOptions` / `WeatherMapOptions` 的开关（默认 true）：`mapTimeWeatherToVisual(view, baseline, { moonlightEnabled:false })` 精确产出旧暗夜（moonAmount=0、lightSource 'none'、hemi<.25、近黑 sky）；`WeatherVisual` 新增 `setMoonlightEnabled(bool)` / `isMoonlightEnabled()`，`apply(view)` 会按该标志映射，`snapshot()` 增列上述 moon/lightSource/moonlightEnabled 字段。
- 只改 1 盏既有方向光（无新灯），对性能结构零新增；不影响 fog / wetness / snow 计算。

### 4.2 日夜交接

白天 `moonlight=0` → `moonAmount=0` → 原太阳路径（08:00 参考/正午/黄昏断言全部保持）。
太阳落下后 `solarIntensity→0`，月升 `moonAmount→1` → `lightSource 'moon'`，太阳方位/仰角仍按真实几何报（`solarElevationDeg<0`）。`dusk` 时（17:00）仍是 sun 暖光；19:00 转 moon 冷光（单测 `day -> night handover`）。

## 5. 设置：时间 / 天气 / 月光

### 5.1 数据模型（`src/core/settings.ts`）

- `GameSettings` 追加（schemaVersion 仍 **2**，additive；旧记录缺字段→默认 true）：`timeCycleEnabled: boolean`、`weatherEnabled: boolean`、`moonlightEnabled: boolean`（默认值 / `sanitizeSettings` / `SettingsPatch` 同步新增）。
- 仅严格 `false` 关闭（`raw.x !== false`）；`sanitizeSettings({})` 仍深等于 `DEFAULT_SETTINGS`（默认值与字段顺序保持，e2e JSON 串比较通过）；三种开关不改画质预设推导（仍 balanced）。
- 持久化：localStorage `shuyou-ts.settings.v1` 同一记录。

### 5.2 UI（`src/ui/settingsPanel.ts`）

- 「山行画境」区 `#set-sec-pano` 内新增 `.ps-toggle-grid`（两列；窄屏单列）4 个 checkbox：
  - `#settings-time-cycle` → 「昼夜流转（关：定格白昼 10:00，天色长明）」
  - `#settings-weather-enabled` → 「天气变化（关：常晴，不再雨雾雪）」
  - `#settings-moonlight` → 「夜间月光（关：回归旧暗夜）」
  - `#settings-twhud`（已有）→ 「界面显示节气 · 天气状态条」（文案由旧「只隐去显示…」简化）
- `settingsControlPatch` 新 case：`settings-time-cycle / settings-weather-enabled / settings-moonlight` → 对应 patch；render() 同步 checked + `data-time-cycle/data-weather-enabled/data-moonlight` 属性；`#settings-pano-live` 追加「昼夜 流转/定格 · 天气 流转/常晴 · 月光 开/关」。
- 没有新增 section / 没有改 section 数量（仍是 7 个分区索引；pano-config e2e 的 jumps===7 仍成立；重跑 53/53 PASS）。

### 5.3 运行时行为（`src/game/app.ts`）

- 新增 `TIME_CYCLE_PIN_HOUR = 10` / `weatherSettingForcedClear` / `timeCyclePinned` / `applyTimeWeatherSettings()`（幂等；在 `initGameplay` 的 `initWeatherVisual` 之后、`applySettingsToRuntime` 每次设置 patch 时调用）。
- `timeCycleEnabled=false`：首次 → `gameplay.setTimeWeatherTime({hour:10, minute:0})` 定格到 10:00（会同步天气计时器相对位移，保留剩余 hold）；`tickGameplayClock` 里改为 `if (this.settings.timeCycleEnabled !== false) this.gameplay.tickTimeWeather(FIXED_DT)` → 时钟与天气都暂停。再开启：`timeCyclePinned=false`，从 10:00 继续 tick（不恢复旧时刻；文档明确）。`weatherEnabled=false` 时同样会强制晴。
- `weatherEnabled=false`：若当前非 clear 或未 forced → 调 `gameplay.setWeather('clear')`（无限期 forced clear），并置 `weatherSettingForcedClear=true`；之后 tick 继续，但 forced 无 end → 永不随机切换。再开启：`clearForcedWeather()` → forced=false，抽新 hold，自动天气恢复。如果启动时读档已是 forced clear（上次关闭状态存档）不会重复 setWeather（避免重置时间），直接把 flag 置 true 以便开启时释放。
- `moonlightEnabled`：`weatherVisual.setMoonlightEnabled(...)`；变更即时触发 `syncWeatherVisual()`。启动 / 重载时若为 false，init 后会重新 apply 出暗夜。
- 其它：`settingsDebug().effective` 新字段 `timeCycleEnabled / weatherEnabled / moonlightEnabled / timeCyclePinned / weatherSettingForcedClear`；`panoLiveLine()` 追加三开关状态。
- 与存档：世界 timeWeather 仍原样保存 clock/weather；设置是单独 localStorage。若关闭时间后存档 → 存的是 10:00 的 state；重载设置仍关闭→再 pin 10:00；重载开启→从 10:00 继续。若关闭天气后存档→存档 timeWeather 是 forced clear；重载设置仍关闭→保持；重载已开启→`weatherSettingForcedClear=false`，forced clear 仍会保留（旧存档的 forced 不属本次开关）——这是边界：**设置开启后旧 forced clear 不会被自动清除**（除非再关再开或 clear 天气 API）。

### 5.4 行为边界

- 关「昼夜流转」= 定格 10:00 的白天 + **时间与天气 tick 一起停**（因为天气由同一 tick 推进）；想常晴请另关「天气变化」。
- 关「天气变化」用 forced clear（HUD 状态条会显示既有「强制」小徽章；forced 字段=true，`weatherRemainingMinutes=null`），属预期可见状态；重开后自动释放。
- 开关状态跨 reload 保存并应用（e2e 全链路验证）；「恢复默认」把三个开关回 true 并恢复 tick 与月光。
- 没有「时间倍速 / 手动时刻」新增设置（已有开发 API `gameplaySetTime` 不变）；没有新的 section。

## 6. 测试与证据

```text
node --experimental-strip-types --test tests/unit/timeWeather.test.mjs      # 50/50 pass (+2 moon)
node --experimental-strip-types --test tests/unit/weatherVisual.test.mjs  # 30/30 pass (+4 new, 2 rewritten)
node --experimental-strip-types --test tests/unit/panoramaConfigUi.test.mjs # 14/14 pass (+1 toggles)
node tests/night-moon-settings-e2e.mjs   # 26/26 PASS  → evidence/night-moon-settings-e2e.json
node tests/c-slice-e2e.mjs                # 309/309 PASS → evidence/c-slice-e2e.json
node tests/pano-config-ui-e2e.mjs         # 53/53 PASS (重跑，设置回归)
npx tsc --noEmit                          # exit 0
```

- **新 e2e（26 条）**：默认 toggles + 控件可见/勾选/文案/live 行/data 属性 → 正午 baseline（moonAmount 0）→ 23:00 月光参数 + 像素可读 → UI 关月光立即回暗夜（30.71）→ 开回 78.79 → 雨（moonAmount .42）→ 关天气强制 clear（forced）→ 走 1.5s 仍 clear 且时钟前进 → 开天气 forced=false → 关时间：10:00/600 分/太阳 2.6/hemi .85 → 走 1.2s 仍 600、像素 132.56 → 开时间：601 分 → 三开关全关 → reload 后设置仍关、时钟 10:00、晴 forced、月光关（lightSource sun）→ 开始后仍冻结 600 → settingsReset → 全 true、pinned false、601 分、月光开 → console 0 / page 0。
- **c-slice e2e**：只改夜间相关 4 条（nightParams/nightPixelsDarker/snowPixelsDim/resetPixelsRecover）+ samples 字段，id 不变、总数仍 309 → 309/309 PASS。旧「夜色近黑」断言按新需求替换为「可读但暗于正午」。
- **单测细节**：timeWeather +2（opposite-sun arc、seasonal arc；现有 view assertion 加入 moon 字段）；weatherVisual +4（night moon params、moonlight off fallback、weather filtering、day-night handover）+ 改写 2 个 NullEngine 夜间测试（sun→moon→sun、constructor option）；panoramaConfigUi +1（三个 toggle 默认/sanitize/control patch/panel+app source guards/persist）。
- 证据图（`evidence/night-moon-settings/`）：`01-settings-toggles-default.png`、`02-clear-noon.png`、`03-night-moon-on.png`、`04-settings-moonlight-off.png`、`05-night-moon-off.png`、`06-settings-moonlight-on-again.png`、`07-settings-weather-off.png`、`08-settings-time-cycle-off.png`、`09-time-cycle-off-daylight.png`、`10-after-reset.png`。
- 旧证据：`evidence/c-weather-night.png` 被重跑覆盖为月光夜景；改前数值见本文件 §2 与旧 c-slice 证据 21:35 快照。`evidence/c-weather-visual.json` 是 task-67 历史基线，不适用新亮度。
- **⚠️ 全量 `npm run test:unit` 在本次改动后此刻为 1011 tests / 989 pass / 20 fail**：失败全部是并发进行中的世界内容 hash 重冻（worldDatabase / nav / collider proxy / dMainline）与别的 agent 在改的 app/gameplayController 源级断言（b5Wiring 缺 `if (!this.simulating)`、gameplaySlice 的 `item.cslice.stampbook`），**不在本次改动的文件/断言路径**；本次直接相关 3 个单测文件全绿（94/94）。等 gate rebind 完成后需重跑全量。
- 未做 git；untouched：world 数据、存档迁移 schema、gate 报告。

## 7. 设计决定 / 取舍

| # | 决定 | 理由 / 边界 |
|---|---|---|
| D1 | 月光 = 与太阳相对的满月（elevation = −sun elevation），不建月相/日历 | 满足「有月光 + 夜间可读」；可预测/可测；后续可换更真实月轨 |
| D2 | 复用同一盏 DirectionalLight（白天太阳、夜晚月亮，取更亮者） | 不加灯、不改光照预算；`lightSource` 明示哪个；`solarIntensity` 保留纯太阳 |
| D3 | 夜间不只加方向光，还加 hemi 地板 + ambient/sky tint floor | 方向光只照得到受光面；地板/半球提亮阴影面与天空，才叫「当前视角下增加亮度」 |
| D4 | 所有夜间 floor 只在 `moonlightEnabled && moonAmount>0` 时生效 | 08:00 参考态和白天/黄昏完全不变（baseline 逐位相等） |
| D5 | 月光按天气过滤但不归零（fog .32 / rain .42） | 恶劣天气可暗但不能「看不清」；e2e 断言夜雨/夜雾也 >0.3 方向光 + hemi>0.25 |
| D6 | `sunIntensity` 语义改为「有效方向光」，纯太阳看 `solarIntensity` | 现有 snapshot/调试直接看实际强度；c-slice e2e 同步更新；文档写明 |
| D7 | `timeCycleEnabled=false` 定格 10:00 并停 tick | 直接解决「晚上太暗」：一键回白昼；并用设置解释清楚「天色长明」 |
| D8 | `weatherEnabled=false` 用 forced clear 实现 | 复用现有强制优先级（原语义）；HUD「强制」徽章会出现；重开释放；不引入 timeWeather 新 API |
| D9 | `moonlightEnabled` 是渲染层开关（不影响 timeWeather/sun/moon 数据） | 关闭只是回旧观感，不影响游戏逻辑/条件/存档 |
| D10 | 设置放既有 pano section，不加第 8 个 section | 保持 7-section index / 旧 e2e jumps=7 契约；4 个 checkbox 用新的 2 列 grid |
| D11 | 设置不 bump schemaVersion（仍 2） | 沿用 keybinds / pano fields 的 additive 先例；缺字段→true；旧存档安全 |
| D12 | 关闭时间后再开从 10:00 续走，不恢复旧时刻 | 简单、可解释；文档明示；旧时刻不再存档（设置切换造成） |

**已知边界/未做**：无月亮盘/星星/月影/体积光；月光方向基于简化圆（非真实月轨/月相）；夜间 floor 会让夜空变成深蓝而不是纯黑（预期）；`timeCycleEnabled=false` 时 NPC 日程/任务 time 条件也停在 10:00；没有独立的「天气视觉强度」或「亮度」滑杆（用户可关月光回旧观感）；旧 forced clear 存档在 settings 重新开启后不会自动清除（见 §5.3）；全量单测受并发世界 hash 重冻影响未全绿（见 §6）。
