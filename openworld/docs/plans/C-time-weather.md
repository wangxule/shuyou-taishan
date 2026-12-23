# C · 时间 / 天气核心模块 — timeWeather

> task-63 · 阶段 C「活的世界」· 2026-12-20 · owner `c-time-weather`
> 交付（仅新增，未改任何既有文件）：
> - `src/world/timeWeather.ts`（新，1254 行）
> - `tests/unit/timeWeather.test.mjs`（新，1204 行）
> - `docs/plans/C-time-weather.md`（新，本文件）
> 状态：**核心实现 + 单测 + typecheck 完成**；未接入 app（任务要求只新文件）；未执行任何 git 操作。
> 证据：`node --experimental-strip-types --test tests/unit/timeWeather.test.mjs` → **48 tests / 48 pass / 0 fail**；
> `npx tsc --noEmit` → **exit 0**；既有 `npm run test:unit` → **315 / 315 pass**（未包含本新测试，见 §12）。
>
> **2026-12-20 后续更新（task-129）**：view 新增 `moon`（`computeMoonAngles` / `getMoonSample`；`view.moon`、`moonAzimuthDeg`、`moonElevationDeg`、`moonlight`），并新增设置开关 `timeCycleEnabled` / `weatherEnabled` / `moonlightEnabled` + 夜间月光映射；详见 [PANORAMA-NIGHT-MOON.md](PANORAMA-NIGHT-MOON.md)。timeWeather 的存档格式（v1）未变，原 48 测试加 2 个 moon 测试后为 50。

## 1. 结论（TL;DR）

- 新增 engine-free、无 import、无 `Date.now()` / `Math.random()` 的纯数据时间天气核心：
  **24h 游戏时钟 + 4 季（默认 30 天/季，120 天/年）+ 6 种天气
  （`clear` / `cloud` / `fog` / `rain` / `afterrain` / `snow`）
  + 确定性状态机 + 太阳方位/高度 + 湿度/积雪累积 + 环境光/天空/雾/风/温度参数**。
- 所有状态与读模型都是 plain JSON-safe 对象；API 是纯函数（输入 state 从不被修改）。一个
  `createTimeWeather(options)` → `advanceTimeWeather / tickTimeWeather` → `getTimeWeatherView` 就够接 app。
- 天气由 **mulberry32 PRNG** 驱动（种子存 state），同 seed + 同游戏时长 → 同一天气时间线；
  **与 tick 粒度无关**：地表 ODE 按绝对时间 5 分钟固定网格积分。实测 1s / 5s / 30s tick 跑完 6 真实小时
  （= 15 游戏日）：clock / weather / weatherStart / weatherEnd / rngState 完全一致，wetness 差 ≤ 8.5e-6，snow 差 0。
- 脚本优先级：`forceWeather(state, id, durationMinutes?)` 立即接管（定时或无限期），期间不自动切换；
  `clearForcedWeather` 交还自动调度。未知 id / 坏 id 一律退化成 `clear`；坏存档不抛错。
- 单测覆盖：时钟、季节、太阳（含极昼/极夜 clamp）、全部 6 状态 × 4 季转移表、PRNG、120 天模拟、
  forced 优先级、wetness/snow ODE、ambient 实测关系、view、存档往返/损坏恢复、纯函数不变量、
  tick 粒度一致性、与 gameplay 条件 DSL 的 `timeContext` 对接（用真的 `evaluateCondition` 验证）。
- 未做 / 边界：没有接 app、没有 HUD/渲染/音频/天气事件、没有独立 `cloudsea` 状态、没有天气粒子；
  `package.json` 的 `test:unit` 清单尚未加入本测试（见 §12 的 Lead 待办）。

## 2. 任务要求 → 实现 → 证据

| 要求（task-63 / lead 消息） | 实现（`src/world/timeWeather.ts`） | 单测证据（`timeWeather.test.mjs`） |
|---|---|---|
| game clock 24h | `GameClock { day, minuteOfDay }`；`normalizeClock` / `createClock` / `addClockMinutes` / `tickClock` / `clockToAbsMinutes` / `absMinutesToClock` / `parseClockMinutes` / `formatClock` / `timeContext` | `clock: 24h normalization, midnight rollover, day arithmetic`；`clock: tickClock honours the time scale ...`；`clock: parseClockMinutes / formatClock mirror the gameplay 24h contract` |
| 4 seasons | `SEASONS = spring/summer/autumn/winter`；`seasonForDay` / `dayOfSeason` / `dayOfYear` / `daysPerYear` / `seasonProgress`；默认 30 天/季；day 0 = 春 | `seasons: four equal seasons, 120-day year, boundary and wrap`；`seasons: progress fraction and GameplayRuntime-ready timeContext` |
| 6 weather states | `WEATHER_STATES`（规范顺序）/ `WEATHER_IDS` / `WEATHER_LABELS` / `WEATHER_PROFILES` | `weather: six states in canonical order with complete profiles and labels` |
| deterministic transition | 4 季 × 6 源状态权重表 `TRANSITION_WEIGHTS`；`fogHourWeight` 晨雾加权；`pickNextWeather` / `weatherTransitionWeights`；mulberry32 `nextRandom` + `rngState`；整数分钟 hold 区间 | `weather: transition table has no self loops ...`；`weather: dawn fog multiplier ...`；`weather: pickNextWeather is deterministic ...`；`weather state: same seed reproduces the same timeline`；`weather state: arrival time is independent of tick granularity`；`weather state: 120-day simulation reaches all six states` |
| 脚本事件与随机优先级 / 不可用退化成晴 | `forceWeather`（定时/无限期）+ `clearForcedWeather`；`normalizeWeatherId` 未知 → `clear`；坏存档恢复 | `weather override: timed forceWeather wins ...` 等 4 个 override 测试；`save: invalid payloads never throw ...`；`save: legacy saves, unknown weather ...` |
| sun azimuth / elevation（sun angle param） | `computeSunAngles` → `elevationDeg` / `azimuthDeg` / `direction`(ENU) / `elevation01` / `daylight` / `phase` / sunrise/sunset/daylightMinutes；`sunAzimuthElevation` / `getSunSample` | `sun: equinox noon ...`；`sun: summer noon is high ...`；`sun: azimuth tracks east -> south -> west ...`；`sun: phase, daylight factor ...`；`sun: polar day / polar night ...` |
| wetness / snow accumulation | `state.wetness`、`state.snow`（0..1）；雨 → 指数湿润；干 → 指数干燥；雪 → 冷时累积、暖时融化；`afterrain` 湿地面下限 0.6 | `wetness: rain wets ...` 等 3 个 wetness 测试；`snow: accumulates in freezing winter snow ...`；`snow: only accumulates in freezing air ...` |
| ambient | `getAmbientSample` / `view.ambient`：phase/daylight/light/ambientColor/ambientIntensity/skyColor/sunIntensity/sunColor/fogDensity/fogColor/visibilityM/wind/cloudCover/temperatureC；`computeTemperatureC` | `ambient: clear noon is bright ...` 等 5 个 ambient 测试（含全 4 季 × 6 天气 × 5 时刻的取值域矩阵） |
| tests | 48 个 node:test，0 依赖 | 见 §10；`node --experimental-strip-types --test tests/unit/timeWeather.test.mjs` → 48 pass |
| 纯数据、无 app；只新文件；不要 git | 模块 0 import；测试只 import 本模块 + 纯数据 `src/gameplay/conditions.ts`；未改既有文件；未执行 git | 文件清单见头部；`npx tsc --noEmit` → exit 0 |

## 3. 状态与数据模型

```ts
interface TimeWeatherState {
  version: 1
  clock: { day: number; minuteOfDay: number }   // minuteOfDay ∈ [0,1440)，可小数
  weather: WeatherId
  weatherStartAbsMin: number                    // day*1440 + minuteOfDay 的绝对游戏分钟
  weatherEndAbsMin: number | null               // null = 无限期 forced（没有自动切换）
  forced: boolean                               // 是否脚本覆盖中
  rngState: number                              // mulberry32 uint32（自动切换的随机流）
  seed: number                                  // 创建时 seed（信息字段；rngState 才是权威）
  daysPerSeason: number                         // 默认 30
  latitudeDeg: number                           // 默认 36.25（泰山）
  gameMinutesPerSecond: number                  // 默认 1（1 真实秒 = 1 游戏分钟 → 1 天 = 24 真实分钟）
  wetness: number                               // 0..1
  snow: number                                  // 0..1（积雪覆盖度）
}
```

- 状态是 plain JSON-safe object（`JSON.stringify` 安全），可直接放存档；`serializeTimeWeatherState` 返回深拷贝。
- **季不从 state 读取，而是每次由 `clock.day` 推导**（`seasonForDay`）；读档/跨日不会出现 season 与 day 不一致。
- 绝对分钟 = `clock.day * 1440 + clock.minuteOfDay`；天气的 start/end 用绝对分钟，跨日/跨季不重置。
- 纯函数契约：`advanceTimeWeather` / `tickTimeWeather` / `forceWeather` / `clearForcedWeather` / `deserializeTimeWeatherState` 均返回新对象，不改输入（有单测 JSON 对比）。
- delta ≤ 0 调用 `advanceTimeWeather` / `tickTimeWeather` 返回同一 state 对象（no-op）；NaN / Infinity 抛 `RangeError`。

## 4. 游戏时钟与四季

- 默认起点：`createTimeWeather()` → day 0, **08:00**, seed 1, weather `clear`, wetness 0, snow 0；`createClock()` 同样默认 08:00。
- 默认时间流速：`DEFAULT_GAME_MINUTES_PER_SECOND = 1`（1 真实秒走 1 游戏分钟；24 真实分钟 = 1 游戏日）。
  `createTimeWeather({ gameMinutesPerSecond: 1/60 })` 可改成 1 真实分钟 = 1 游戏分钟；`tickClock(clock, sec, scale)` 也接受 scale。
- 24h 字符串：`parseClockMinutes('05:30') === 330`，`24:00` 非法（与 `src/gameplay/conditions.ts` 的 `parseClockMinutes` 同契约，有对照测试）；
  `formatClock` 输出零填充 `HH:MM`。
- 四季：`SEASONS = ['spring','summer','autumn','winter']`；默认每季 30 天（`DEFAULT_DAYS_PER_SEASON`），120 天一年；
  `daysPerSeason` 可配置（例如 7 → 28 天一年）。day 0–29 春、30–59 夏、60–89 秋、90–119 冬，120 回到春。
  负 day 按模回绕（`seasonForDay(-1) === 'winter'`，用于 helper 容错；正常时钟 day ≥ 0）。
- `timeContext(clock)` / `view.timeContext` → `{ minuteOfDay: 整数 0..1439, season }`，**正好是 `GameplayRuntime.setTime` 的 `TimeContext` 形状**；
  `view.weather` 是字符串 id，正好喂 `setWeather` 与条件 DSL 的 `{type:'weather', anyOf}`。
- 集成测试用真实 `evaluateCondition` 验证了：13:45 命中 `12:00–18:00`、不命中 `22:00–04:00`；23:30 反之；`seasons` 过滤与 `weather.anyOf` 一致（`gameplay contract: ...` 测试）。
- 跨日：`advanceTimeWeather(state, n)` 的 clock 自然进位；day 29 23:58 + 4 分钟 → day 30 00:02，season 春→夏，`timeContext` 同步变 `summer`（有测试）。
- 时间只有**游戏内本地时间**：不读 `Date`、不涉时区/DST/真实日期；「读档/跨日/时区」的时区部分按计划界定为纯游戏本地钟。

## 5. 天气状态机

### 5.1 状态与 profile

`WEATHER_STATES = ['clear','cloud','fog','rain','afterrain','snow']`（`WEATHER_LABELS` 分别为 晴 / 阴 / 雾 / 雨 / 雨后 / 雪）。`WEATHER_PROFILES` 是每状态的数值艺术参数（不是物理测量）：

| id | label | cloudCover | fogDensity | wind | tempOffset°C | sunFactor | wetting/min | drying/min | meltFactor | hold (game min) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| clear | 晴 | 0.05 | 0.02 | 0.20 | 0 | 1.00 | 0 | 0.016 | 1.2 | 45–150 |
| cloud | 阴 | 0.80 | 0.10 | 0.25 | −1 | 0.45 | 0 | 0.007 | 0.8 | 30–100 |
| fog | 雾 | 0.85 | 0.85 | 0.05 | −2 | 0.25 | 0 | 0.005 | 0.6 | 15–50 |
| rain | 雨 | 0.95 | 0.28 | 0.45 | −3 | 0.18 | 0.030 | 0.004 | 1.8 | 20–60 |
| afterrain | 雨后 | 0.35 | 0.22 | 0.15 | −1 | 0.75 | 0 | 0.007 | 1.5 | 15–40 |
| snow | 雪 | 0.90 | 0.35 | 0.30 | −4 | 0.28 | 0 | 0.004 | 0.4 | 25–80 |

另有 `tint`（sRGB 0..1 三通道）用于天气色偏：clear [1,1,1]、cloud [0.82,0.86,0.92]、fog [0.84,0.87,0.88]、rain [0.66,0.73,0.84]、afterrain [0.88,0.93,0.97]、snow [0.85,0.90,0.97]。

季节气候 `SEASON_CLIMATE`：

| season | label | baseTemperatureC | diurnalAmplitudeC | windFactor | dryingFactor |
|---|---|---:|---:|---:|---:|
| spring | 春 | 12 | 5.0 | 1.15 | 1.0 |
| summer | 夏 | 23 | 4.5 | 0.85 | 1.45 |
| autumn | 秋 | 13 | 5.0 | 1.05 | 1.0 |
| winter | 冬 | −2 | 3.5 | 1.30 | 0.6 |

### 5.2 转移权重（`TRANSITION_WEIGHTS`，相对权重，无自环）

| from | spring | summer | autumn | winter |
|---|---|---|---|---|
| clear | cloud 45, fog 12, rain 33 | cloud 25, fog 5, rain 70 | cloud 40, fog 18, rain 42 | cloud 30, fog 15, rain 5, snow 50 |
| cloud | clear 30, fog 15, rain 45 | clear 20, fog 5, rain 75 | clear 25, fog 20, rain 55 | clear 20, fog 15, rain 10, snow 55 |
| fog | clear 30, cloud 50, rain 20 | clear 35, cloud 45, rain 20 | clear 30, cloud 50, rain 20 | clear 25, cloud 35, snow 40 |
| rain | afterrain 100 | afterrain 100 | afterrain 100 | afterrain 70, snow 30 |
| afterrain | clear 55, cloud 45 | clear 60, cloud 40 | clear 45, cloud 55 | clear 35, cloud 45, snow 20 |
| snow | clear 40, cloud 40, rain 20 | clear 40, cloud 40, rain 20 | clear 40, cloud 50, rain 10 | clear 35, cloud 45, fog 20 |

- **无自环**；每季每行权重和 > 0（表驱动，测试遍历校验）。
- **雪只在冬天成为目标**（spring/summer/autumn 的权重里 `snow === 0`）；但三季仍保留 `snow` 源行，强制雪结束后照常离开。
- **雨 → 雨后必达**（各季 `rain: { afterrain: 100 }` 或冬天 70/30）；`afterrain` 只从 rain 进入，随后回 clear/cloud（冬天可再入 snow）。
- 雾目标另乘 **时段因子** `fogHourWeight(minuteOfDay)`：05:00 为 1.65×、17:00 为 0.35×（`0.35 + 1.3*peak^2`，peak = (1+cos(2π(h−5)/24))/2）。
  例：春 clear 的 fog 权重 05:00 = 19.8、17:00 = 4.2；同一 roll 0.5 在 05:00 选到 fog，17:00 选到 cloud（有测试）。
- 抽样：候选顺序 = `WEATHER_STATES` 去掉 from；`roll∈[0,1)` 乘总权重线性落桶；
  `pickNextWeather(from, season, minuteOfDay, roll)` 可独立单测（纯函数）；空行兜底 `clear`。
- 每次自动切换抽两次 PRNG：① 选下一个天气；② 在 `holdMinutes` 的整数区间抽 hold（`min + floor(roll*(max−min+1))`，含端点）。
- `nextRandom(state)` = mulberry32 单步：返回 `{ value ∈ [0,1), state: uint32 }`；种子映射 `seed >>> 0`。⛔ 不用 `Math.random()`。

### 5.3 推进算法（`advanceTimeWeather(state, deltaGameMinutes)`）

1. `startAbs = clockToAbsMinutes(state.clock)`，`endAbs = startAbs + delta`，新 clock 由 `absMinutesToClock(endAbs)` 得到。
2. 循环：当 `weatherEndAbsMin !== null && endAbs + 1e-9 >= weatherEndAbsMin` →
   先对 `[cursor, boundary]` 做地表积分；令 `boundaryClock = absMinutesToClock(boundary)`，用 **boundary 时刻**的 season / minuteOfDay 选下一个天气；
   `weatherStartAbsMin = boundary`、`weatherEndAbsMin = boundary + hold`、`forced = false`（定时强制到点即交还自动调度）。可以循环多次（大步长跨多段）。
3. 余下 `[cursor, endAbs]` 用地表 ODE 积分；若 epsilon 吸附导致新天气 start 略晚于 endAbs，则把 start 夹回 endAbs（保证 view 的 age ≥ 0）。
4. 超过 `100000` 次切换（极端 delta）抛 `RangeError`，防止死循环。
5. **切换点只依赖绝对分钟边界，不依赖 tick 分块**；RNG 只在切换点抽。实测 6 真实小时=15 游戏日、1s/5s/30s tick：
   clock / weather / weatherStartAbsMin / weatherEndAbsMin / rngState 完全一致；wetness 最大差 8.43e-6、snow 差 0（有测试）。
6. 120 天（10 分钟步长，17280 步）模拟：**3106 次切换**，六态都出现（clear 6287 / cloud 4815 / fog 629 / rain 2541 / afterrain 1771 / snow 1237 步）；
   **snow 起点全部落在 winter**（0 次非冬）。（测试已断言）

### 5.4 脚本覆盖（最高优先级）

| API | 语义 |
|---|---|
| `forceWeather(state, id, durationMinutes?)` | 立即切到 id；`forced=true`；`weatherStartAbsMin=now`；给了正有限 `durationMinutes` → `weatherEndAbsMin=now+duration`（到点自动离开）；否则 `weatherEndAbsMin=null` 无限期直到再次 force / clear。**不消耗 PRNG**（rngState 不变）。未知 id → `clear`。 |
| `clearForcedWeather(state)` | 非 forced → 原样返回（同对象）。定时覆盖：`forced=false` 但**保留剩余窗口**，到 `weatherEndAbsMin` 照常切换。无限期覆盖：从 now 重新抽一个当前天气的 hold，`forced=false` 后恢复自动。 |
| `forced` 字段（view） | true 时显示覆盖中；`weatherRemainingMinutes` 为 null 代表无限期（定时 forced 则仍显示剩余分钟）。 |

- 定时强制 rain 60 min 的测试：59 分仍 rain forced；61 分 → `afterrain`（rain 唯一后继）且 `forced=false`、`weatherStartAbsMin===原 boundary`；强制的 60 分钟也积分了湿润（wetness ≈ 0.83）。
- 无限期 force fog + 走 3 天：仍 fog forced，`weatherAgeMinutes===4320`；`clearForcedWeather` 后 hold ∈ fog 15–50，到点离开 fog。
- 未知强制 id `'meteor'` → `clear` 且 forced（有测试）。
- 进入 `afterrain` 时若 wetness < `AFTERRAIN_WETNESS_FLOOR (0.6)` → 提到 0.6（无论自动进入、forceWeather、createTimeWeather 都适用）；这是「雨后地湿」的可感知保证。

## 6. 太阳方位 / 高度（sun angle param）

输入：`clock` + `daysPerSeason`（默认 30）+ `latitudeDeg`（默认 36.25，泰山）。简化太阳模型（**不是星历**）：

- `dayOfYear` 为 0..4·per−1；`declinationDeg = 23.44 * sin(2π * (doy − per/2) / (4*per))` → 季中点即春分/秋分（0°），夏至 +23.44°，冬至 −23.44°（day 15/45/75/105 当 per=30）。
- `hourAngleDeg = (minuteOfDay/60 − 12) * 15`（太阳正午固定 12:00；**无时差方程、无经度修正**）。
- `sin(el) = sinφ·sinδ + cosφ·cosδ·cosH`；`el = asin(clamp(…))`。
- `az = atan2(sinH, cosH·sinφ − tanδ·cosφ) + 180°`，归一化 0..360；**从北顺时针**（0=N, 90=E, 180=S, 270=W）。
- 日出/日落：`cosH0 = −tanφ·tanδ`；`H0=acos(clamp)`；`sunrise = 720 − 4·H0`，`sunset = 720 + 4·H0`（分钟）；
  `cosH0 ≤ −1` → 极昼（sunrise 0, sunset 1440, daylightMinutes 1440）；`cosH0 ≥ 1` → 极夜（720/720/0）。
- `daylight = smoothstep(−6°, +6°, el)`（0 深夜 → 1 白天；晨昏用 −6..+6° 的平滑带）；`isDaylight = el > 0`；
  `phase`：`el > 6` → day；`el > −6` 且 minute<720 → dawn，否则 dusk；其余 night。
- `elevation01 = clamp(el/90, 0, 1)`（「sun angle」归一化参数）；`direction` = ENU 单位向量
  `[cos(el)·sin(az), sin(el), cos(el)·cos(az)]`（+x 东, +y 上, +z 北）；给方向光用 `−direction`。
- `SunSample` 字段：`elevationDeg, azimuthDeg, direction, elevation01, daylight, isDaylight, phase, sunriseMinute, sunsetMinute, daylightMinutes, declinationDeg`。
  `view` 顶层还有 `sunAzimuthDeg / sunElevationDeg` 快捷字段。

实测（默认 36.25°N）：

| 时刻 | elevationDeg | azimuthDeg | 日照分钟 |
|---|---:|---:|---:|
| 春分（day 15）12:00 | 53.75 | 180 | 720（6:00–18:00） |
| 夏至（day 45）12:00 | 77.19 | 180 | 868.29（4:46–19:14） |
| 冬至（day 105）12:00 | 30.31 | 180 | 571.71（7:14–16:46） |
| 春分 07:00 / 17:00 | +12.05 | 99.0 / 261.0 | — |
| 春分 06:15 / 18:15 | +3.02 / −3.02 | 92.2 / 272.2 | — |

- 极昼/极夜测试：lat=80°、day 45 00:00 → daylight 1 / sunrise 0 / sunset 1440 / phase day；day 105 12:00 → daylight 0 / 720/720 / phase night / el<0。
- 单测断言：春分正午 53.75°±1e-6 正南；夏至>75°、冬至 28–33°、夏至日照>13h、冬至<10h；东→南→西的方位顺序与 ENU 向量方向（东向 x>0、正午 z<0、傍晚 x<0）；单位长度/ y=sin(el)；phase/daylight；极昼极夜；非法 latitude 回退默认。

## 7. 湿地面 / 积雪 ODE

所有系数按**游戏分钟**计；在绝对时间对齐的 **5 分钟网格**（`SURFACE_INTEGRATION_STEP_MINUTES`）上分段，用中点系数求线性 ODE 的指数精确解 → 与 tick 粒度几乎无关。

**wetness（0..1）**

- rain：`W(t) = 1 − (1 − W0)·exp(−0.03·t)`（`wettingPerMinute=0.03`）。
- 非 rain：`W(t) = W0·exp(−k·t)`，`k = dryingPerMinute × season.dryingFactor × (0.55 + 0.45·daylight)`。
- `AFTERRAIN_WETNESS_FLOOR = 0.6`：进入 afterrain 时 `W = max(W, 0.6)`。
- 实测：rain 20 min → 0.4512（=1−e^−0.6）；140 min → 0.9850；从 0.9850 转 clear，60 min → 0.3772、600 min → 0.00026。
- 同天气拆 1 分钟 ×30 与一次 30 分钟 → 差 5.6e-16（<1e-12）。带天气边界的 90 分钟 1 分钟步进 vs 一次 → wetness 差 <1e-4（有测试）。

**snow（0..1）**

- 下雪（snow）时 `kAcc = 0.03 × clamp01((2 − T)/4)`：只有冷空气才累积（−2°C 及以下 =1，+2°C 及以上 =0）。
- 融化（T>0 才发生）：`kMelt = T × 0.0035 × meltFactor × (0.8 + 0.2·daylight)`；rain 的 meltFactor=1.8 加速融雪。
- 合并：`dS/dt = kAcc(1−S) − kMelt·S`，解为 `S(t) = Seq + (S0−Seq)·exp(−(kAcc+kMelt)t)`，`Seq = kAcc/(kAcc+kMelt)`。
- 实测：冬（day 105）14:00 force snow：30 min → snow 0.5934（=1−e^−0.9）；150 min → 0.9727；wetness 保持 0。
  春（day 15）14:00，snow 预设 1、force clear：30 min → 0.1195；60 min → 0.0144。
  夏（day 45）12:00 force snow：30 min → snow 仍 0（T=21.14°C，kAcc=0）。
  春/夏强制 snow 30 min 也保持 0；冬天长雪不超 1；暖 5h 融到 <0.01。
- 说明：融雪**不额外增加 wetness**（未建模）；snow 与 wetness 两个独立 0..1 量，读模型分别给出。

**气温**（`computeTemperatureC(season, minuteOfDay, weather)`，view.temperatureC / ambient.temperatureC 同值）：

`T = baseTemperatureC + diurnalAmplitudeC·(1 − 0.5·cloudCover)·cos(2π·(hour − 14)/24) + temperatureOffsetC`

峰值 14:00、谷值 02:00；云量压缩日较差（clear 日较差 > cloud）。示例：春 14:00 clear = 16.875°C；冬 14:00 clear = 1.4125°C；冬 14:00 snow = −2.59°C；夏 12:00 snow = 21.14°C。

## 8. Ambient（光 / 天空 / 雾 / 风 / 温度）

`getAmbientSample(state)` / `view.ambient` 返回：

| 字段 | 含义 / 公式 |
|---|---|
| `phase`, `daylight` | 同太阳：night/dawn/day/dusk；smoothstep 日光因子 0..1 |
| `light` | `clamp01(0.05 + 0.95·daylight·(0.35 + 0.65·sunFactor))` → 深夜 0.05、晴正午 1.0、阴 0.66、雨 0.49、雾 0.54 |
| `ambientIntensity` | `0.12 + 0.52·light` → 深夜 0.146、晴正午 0.64 |
| `ambientColor` / `skyColor` | 夜 ↔ 昼按 daylight 混色，再按 `horizonGlow=clamp01(1−|el|/15)` 混入暖色地平线光，再乘天气 tint；天空另按云量去饱和（overcast 灰）。sRGB 0..1 |
| `sunIntensity` | `daylight · sunFactor`（夜 0；晴正午 1；阴 .45；雾 .25；雨 .18；雨后 .75；雪 .28） |
| `sunColor` | 高日 [1,.96,.9] ↔ 近地平线暖光 [1,.56,.32]（按 el<30° 插值） |
| `fogDensity` | `clamp01(profile.fogDensity + mistSeason·horizonGlow)`，mistSeason: 春/秋 .10、冬 .07、夏 .04（晨雾/暮雾） |
| `fogColor` | 夜雾 ↔ 昼雾按 daylight 混，再 35% 混 ambientColor |
| `visibilityM` | `round(60 + 6000·(1−fogDensity)^2)`（启发式：晴 ~5.8 km；雾 ~195 m） |
| `wind` | `clamp01(profile.wind · season.windFactor)` |
| `cloudCover` | `profile.cloudCover` |
| `temperatureC` | 同 `computeTemperatureC`（view 顶层同值） |

- 证实的关系（单测）：晴正午 light≥0.99、ambientIntensity>0.6、sunIntensity=1；02:00 night light≤0.06、sunIntensity=0、ambientIntensity<0.2；
  同正午 clear > cloud > rain 的 sunIntensity/light；fog.fogDensity > rain > clear；fog visibility<300 m、clear>5000 m；rain wind>clear；dawn 比 14:00 fogDensity 高（晨雾）；
  dawn ambient 偏暖（r>g>b）而正午偏冷（b>r）；4 季 × 6 天气 × 5 时刻 120 个样本所有值域/有限性/颜色通道 0..1/单位向量通过。
- 颜色是 **sRGB 0..1 艺术调参**（不是线性空间/物理光度）；接引擎时由集成方转换/乘曝光。没有实现 bloom/tonemap/光照预算。

## 9. 读模型与存档

### 9.1 `getTimeWeatherView(state)`

`clock, clockText, absoluteMinute, season, seasonLabel, dayOfSeason, dayOfYear, seasonProgress, weather, weatherLabel, weatherAgeMinutes, weatherRemainingMinutes, forced, wetness, snow, temperatureC, sun, sunAzimuthDeg, sunElevationDeg, ambient, timeContext`。

- `clockText` 用 floor 的 `HH:MM`；`timeContext.minuteOfDay` 整数（地板）——13:45.75 → `{minuteOfDay: 825, season: 'summer'}`（测试）。
- `weatherAgeMinutes = max(0, now − weatherStartAbsMin)`；`weatherRemainingMinutes` = 到 `weatherEndAbsMin` 的分钟数；无限期 forced → `null`。
- `seasonProgress` 含当天分钟部分（0..1）。`view.clock` 是副本。
- 读模型是纯函数：同 state 多次调用同结果（无隐藏缓存/随机）。视图不写 state。

### 9.2 保存 / 读取（save v1）

- `serializeTimeWeatherState(state)` → 深拷贝的 plain object；可直接 `JSON.stringify`。`version: 1`（`TIME_WEATHER_VERSION`）。
- `deserializeTimeWeatherState(raw, fallback?)` 宽容恢复、**绝不抛错**：
  - `null / undefined / 非对象 / 数组 / 数字 / version≠1` → 用 fallback 选项的 `createTimeWeather(fallback)`（默认 clear, day0 08:00）。
  - 缺 `version`（旧存档）仍按 v1 抢救；未知天气 → `clear`，其余字段尽量保留。
  - 坏 clock（非数字/NaN）→ fallback clock；wetness/snow clamp 0..1；非法 daysPerSeason/lat/scale → 默认；非法 rngState → seed → 1。
  - `weatherStartAbsMin` 缺失/负/>now → now；非 forced 且 end 缺失/≤now → 用 rngState 抽一个新 hold（确定性）；forced 且 end≤now → 变非 forced 并重抽。
  - forced + `weatherEndAbsMin: null` → 无限期强制，原样往返。
  - 合法 state 往返 **deepEqual**（含小数 minuteOfDay 的 fast path 保持 bit 级）；恢复后继续推进与原 state 完全一致（forced/非 forced 两测）。
  - 同一坏 raw → 相同修复结果（确定性）。
- 读档/跨日/时区边界：clock 是绝对 day+minuteOfDay；跨日、跨季自动生效；无时区/DST。真实墙钟不会影响。
- 兼容性：新增字段走 `version`；未来改 schema 可在 `deserialize` 加迁移，当前 version≠1 统一 fallback。

## 10. 测试与证据

命令（在 `openworld/` 下，Node v24.15.0，Windows）：

```text
node --experimental-strip-types --test tests/unit/timeWeather.test.mjs
# ℹ tests 48 / pass 48 / fail 0 / duration ≈ 190 ms

npx tsc --noEmit
# exit 0

npm run test:unit
# 既有 315 tests / 315 pass / 0 fail（本新测试不在其写死的清单里；见 §12）
```

分组（48 test）：

| 组 | 数 | 覆盖 |
|---|---:|---|
| clock | 3 | 24h 归一化/跨日/加法/负值 clamp、tick scale、parse/format（对齐 gameplay） |
| seasons | 2 | 4 季边界/年回绕/自定义长度、progress、timeContext（整数+season） |
| sun | 6 | 春分正午 53.75° 正南、夏/冬正午与日长、东→南→西方位+ENU向量、phase/daylight、极昼极夜、非法参数回退 |
| weather 表/PRNG | 6 | 6 态枚举+profile 完整、normalize 到 clear、无自环/正权重/雪仅冬/afterrain 仅 rain、晨雾因子、weighted pick、mulberry32 流 |
| state 确定性 | 6 | 创建默认与 hold、纯/确定性/边界精确、同 seed 同时间线/异 seed 分叉、tick 粒度一致（1s/5s/30s）、120 天全 6 态且雪只在冬、rain→afterrain |
| override | 4 | 定时 force→到期 afterrain、无限期 force→clear 恢复、定时 clear 保窗口、未知 id→clear + afterrain 地板 |
| wetness | 3 | 指数湿润/饱和、干燥归零不回负、afterrain 地板+固定天气 tick 一致 |
| snow | 2 | 冷雪累积 + 暖春融化、夏/春不累积 + 长暖融尽 + 上界 |
| ambient | 5 | 正午/深夜、天气压光/加雾、气温日较差/季节/offset、晨雾与暮色暖度、120 组合值域矩阵 |
| view | 3 | 季边界 read model、age/remaining/无限期 null、跨日/跨季 rollover |
| save | 5 | 合法往返+续跑一致、非 forced 往返、坏输入不抛错、legacy/unknown/expired 抢救、forced 往返 |
| purity/scale/contract | 3 | 不改输入 + no-op + 非法 delta、时间倍率、真实 `evaluateCondition` 接入 |

未改既有文件：本任务新增只有上述 3 个路径；没有 `git` 操作。既有 `npm run test:unit` 315/315 通过确认无回归（新测试不在其中）。

## 11. 与 C 阶段 app 的接线指南（未实施）

本任务只新文件，未改 `src/game/app.ts` / `src/ui/gameplayController.ts` / 存档 schema / package.json。建议接法（全部纯数据 API）：

```ts
import {
  createTimeWeather, tickTimeWeather, getTimeWeatherView,
  forceWeather, clearForcedWeather,
  serializeTimeWeatherState, deserializeTimeWeatherState,
} from './world/timeWeather.ts'

// boot / load
let tw = save?.timeWeather
  ? deserializeTimeWeatherState(save.timeWeather)
  : createTimeWeather({ seed: 20261220 })   // 默认 day 0 08:00, clear, 1 game min / real sec

// 固定 tick（推荐用固定 dt；本模块不依赖帧率）
tw = tickTimeWeather(tw, dtSec)
const view = getTimeWeatherView(tw)

gameplay.runtime.setTime(view.timeContext)   // { minuteOfDay: int, season } -> gameplay 条件 DSL 的 time
gameplay.runtime.setWeather(view.weather)     // weather id 字符串 -> weather 条件

// 渲染/音频读 view（只读，不写 state）:
//   view.sun.elevationDeg / azimuthDeg / direction (ENU, 给灯用 -direction) / elevation01 / daylight
//   view.ambient.light / ambientColor / ambientIntensity / skyColor / fogDensity / fogColor / visibilityM / wind
//   view.wetness / view.snow / view.temperatureC

// 脚本/剧情：保证日出或云海（本核心无 cloudsea 态；用 clear 保证）
tw = forceWeather(tw, 'clear', 360)         // 6 游戏小时（可 script 调用；优先级最高）
// tw = clearForcedWeather(tw)               // 提前交还自动调度

// 存档（稳定点）:
save.timeWeather = serializeTimeWeatherState(tw)
```

- `GameplayController.runtime` 是 public 的 `GameplayRuntime`（它有 `setTime(time)` / `setWeather(weather)`）。
  可在 app 的固定 tick（playing/dialogue 且未暂停）处先 `tickTimeWeather` 再同步这两个 setter；**不要**用 `gameplay.tick` 的单调秒代替世界时钟。
- 时间事件（`time.changed` / 阈值 05:30 等）：本核心不发事件；集成方可比较前后 `view.timeContext.minuteOfDay`（跨午夜）后调用
  `gameplay.runtime.notify({ kind: 'time', target: '05:30' })`（或监听 time）。天气切换同理比较 `view.weather`。
- 渲染接入需要改现有 lighting（当前 street/stairs 是固定 direction + ambientColor）；本模块只给参数，未改 app。
- 存档 schema：把 `serializeTimeWeatherState(tw)` 放到新字段（建议 `save.state.timeWeather` 或顶层）；旧档缺该字段用默认回退。
  注意 `GameplayState` 的既存字段不受影响。

## 12. 设计决定、偏差、已知边界

| # | 决定 | 理由 / 影响 |
|---|---|---|
| D1 | day 0 = 春 day 0；默认 30 天/季（120 天/年）；`daysPerSeason` 可配置并存 state | 边界明确可测；D 阶段可按内容改长度；季由 day 推导，读档不会错位 |
| D2 | 默认 08:00 起始、seed 1、clear、wetness/snow 0；默认 1 游戏分 / 真实秒 | 一天 24 真实分钟；可由 options 调；单测不依赖真实时间 |
| D3 | 天气切换是**边界事件**（整数 game-minute hold），RNG 只在边界抽；绝不每 tick 丢骰子 | 同 seed 同时间线；tick 粒度无关（1s/5s/30s 同结果）；可存档续跑 |
| D4 | 权重表按季，非自环；rain→afterrain 固定；afterrain 仅从 rain 进；雪只在 winter 为目标；fog 有 05:00 峰时段因子 | 状态语义清楚、可验证；如要改平衡只改表 |
| D5 | 强制覆盖 = `forceWeather`（定时/无限期），`clearForcedWeather` 返回自动；不消耗 RNG | 满足「脚本事件与随机天气优先级」；可保证关键日出（clear）；无限期可写剧情天气 |
| D6 | 未知/缺失天气 → clear；坏存档不抛错并确定性修复；version≠1 → fallback | 满足「不可用时退化成晴」；不因坏档卡死存档/读档 |
| D7 | afterrain 进入时 wetness ≥ 0.6 | 「雨后」必须可感知地湿；forced/创建/自动均适用；随后自然干燥 |
| D8 | snow 只在 T<+2°C 累积（−2°C 满速）；融雪由 T>0 × meltFactor × 日照驱动；wetness 与 snow 独立 | 冬雪能积、春夏雪即融（force snow 也不积）；行为可测 |
| D9 | 太阳：太阳正午固定 12:00，无时差方程/经度；declination 用季内正弦（季中点 0/±23.44°），纬度默认 36.25；无大气折射 | 明确「设计级」非星历；用于光向/日长/日光因子足够；可传 latitudeDeg/daysPerSeason 覆盖；极昼/极夜 clamp |
| D10 | `daylight` = smoothstep(−6..+6°)，phase 以 ±6° 分 dawn/dusk；`elevation01` = el/90 归一 | 给 ambient 平滑过渡 + 「sun angle」标量；isDaylight 用 el>0。日出/日落分钟用几何 H0（不做折射） |
| D11 | ambient 是 sRGB 0..1 艺术参数 + 明确公式，非物理光照 | 集成方只需乘曝光/转 linear；没有 tonemap/bloom；颜色常量在文件里集中可调 |
| D12 | 未加 `cloudsea` 状态（任务限定 6 态）；「云海/日出」用 `forceWeather('clear', …)` 保证 | 开发计划提到云海，但本任务枚举的 6 态不含云海；云海更适合后续做特效/事件，不混进状态机 |
| D13 | 无天气/时间事件 emitter；纯数据无回调 | 保持 pure/无 app；集成方比较 view 或按 clock 阈值自行 notify（见 §11） |
| D14 | 不做「海拔温度」「风朝向」「降水粒子/雷暴」「天气音效」 | 超出 task-63；可由后续 system 用视图字段扩展 |
| D15 | 不修改 `package.json` / app / 存档 schema / 既有测试；不 git | 「只新文件；不要 git」。集成方需要把新测试加入 test 清单（下） |

**Lead 待办（我未做，因只新文件）**：把 `tests/unit/timeWeather.test.mjs` 追加进 `package.json` 的 `test:unit` 脚本（可放在 `audioDirector.test.mjs` 后，或 C 阶段统一测试入口时加）。
单独运行命令见 §10。

**未接 app（明确）**：本任务只交付核心与测试；`src/game/app.ts` / HUD / 渲染灯光 / 音频 / 存档 UI 都未改。上面的接线是建议，不是已实施。

**未做（可选后续）**：天气变化事件/阈值自动化、天气粒子（雨线/雪花）、雾体积、云海、雷电、风向、海拔温度梯度、昼夜 NPC 日程联动、把 wetness/snow 用作材质 blending（PBR）、真实性能基准。
