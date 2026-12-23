# C · 时间天气视觉接入 — weatherVisual (task-67)

> 状态：**完成（实现 + 单测 + e2e + B1 gate 重冻）**。这是 C 阶段一个实现任务的交付记录，**不是 C gate signoff**（C 门状态审计见 task-69 的 `docs/gates/C-status.md`）。
> 不碰 world/几何/导航数据；未使用 git。
>
> **2026-12-20 后续更新（task-129，用户反馈夜间太暗）**：新增月光 + 夜间 hemi/天空提亮 + 设置开关（时间/天气/月光）；夜间映射和旧数值已变，详见 [PANORAMA-NIGHT-MOON.md](PANORAMA-NIGHT-MOON.md)。本文中的「夜 sunIntensity=0 / 近黑」是改前基线；现在 `sunIntensity` 是**有效方向光**（夜=月光），纯太阳读 `solarIntensity`，`lightSource` 判别 sun/moon。

## 0. 结论（TL;DR）

- 新增 `src/game/weatherVisual.ts`：把 `timeWeather` 的纯读模型（sun / ambient / sky / fog / wetness / snow）映射到 Babylon scene 已有的灯、雾、天空与材质。
  - **基线相对映射**：以「春 day 0 08:00 晴」的参考视图归一化，默认首帧的强度/颜色/clearColor 与 zone loader 的原值**完全相等**（灯光方向仅偏 6.5°，见 `3）；不改变默认观感。
  - 太阳：方位角用真实 solar azimuth，高度角经过 art-directed 曲线（0→16°、参考 12.6°→49.8°、正午 37.2°→71.9°、天顶→78°），灯向 = ENU 反方向。
  - 雾：`Scene.FOGMODE_EXP2`，`fogDensity = clamp(1.732 / visibilityM, 0.0002, 0.012)`；雾天（visibility 195 m）→ 0.00888，晴天 ≈ 0.0003。
  - 湿地面：PBR albedo ×(1−0.18·w)、roughness ×(1−0.45·w)；Standard 只压 diffuse；湿→干自动还原。
- 接线：`app.ts` 在 `initGameplay()` 建 `WeatherVisual`，在 `tickGameplayClock()` 的 `tickTimeWeather(FIXED_DT)` 后同步，在 `gameplaySetTime/SetWeather/ClearWeather` 三条命令路径立即同步；新增调试 API `window.__openworld.weatherVisual()`。
- 新增 `GameplayController.timeWeatherRenderView()`（完整 `TimeWeatherView`，渲染用；原 `timeWeatherView()` 的 HUD 形状不变）。
- 验收：**typecheck exit 0 · unit 471/471（446→+25）· c:slice:e2e 233/233（212→+21 条 `weather.*`）· check:e2e PASS · build/build:e2e exit 0 · B1 gate 29/29（appTsSha 重冻）**。
- 像素层面有实测（canvas-only mean/std）：正午 142.64 → 深夜 32.21 → 雾 104.18 → 雨 91.45 → 雪 103.15 → 复位 133.41。

## 1. 改动清单

| 文件 | 变更 |
|---|---|
| `src/game/weatherVisual.ts` | **新增**（28,186 B）。纯映射函数 + `WeatherVisual` 场景绑定 + `WeatherVisualSnapshot` 诊断。 |
| `src/game/app.ts` | import/字段/`initWeatherVisual()`/`syncWeatherVisual()`/`weatherVisualSnapshot()`；`initGameplay()` 调 `initWeatherVisual()`（L748）；`tickGameplayClock()` 在 `tickTimeWeather` 后 `syncWeatherVisual()`（L855）；`performGameplaySetTime/SetWeather/ClearWeather` 后同步（L1022/1030/1038）；`OpenWorldApi.weatherVisual()`（L329）与 `installApi`（L2286）。 |
| `src/ui/gameplayController.ts` | 新增 `timeWeatherRenderView(): TimeWeatherView`（L460）：`getTimeWeatherView(this.timeWeather)` 的完整视图（含 `sun.direction/azimuthDeg`、`ambient.*`）。HUD 的 `timeWeatherView()` 未改。 |
| `tests/unit/weatherVisual.test.mjs` | **新增** 25 条 node:test 单测（纯映射 + NullEngine 场景）。 |
| `tests/c-slice-e2e.mjs` | 新增 21 条 `weather.*` e2e 检查（boot baseline、正午/深夜/雾/雨/雨后/雪/复位、材质湿滑、像素、tick 跟随）。 |
| `package.json` | `test:unit` 列表末尾追加 `tests/unit/weatherVisual.test.mjs`。 |
| `docs/plans/C-weather-visual.md` | 本文档。 |
| `evidence/c-weather-*` | 日志、4 张截图、`c-weather-visual.json` 汇总。 |
| `evidence/c-slice-e2e.json` | 刷新：233/233，含 21 条 `weather.*` + `samples.weather*`。 |
| `evidence/b1-arc-reparam.json` + `b1-gate-report.json` | appTsSha 重冻（见 `6）。新增 `*.s13-cweather-archive.json` 两份归档。 |

**未改**：`src/world/timeWeather.ts`、`world-src/**`、`public/data/**`、`routeRuntime.ts`、`streamerLoaders.ts`、几何/碰撞/导航/流式/存档 schema。stairs/full zone 不建 `WeatherVisual`，灯光保持原固定值。

## 2. 接线（app 生命周期）

```text
init() → initGameplay() [street only]
           → new GameplayController(...)
           → bindGameplayEvents()
           → initWeatherVisual(): createWeatherVisual(scene) → syncWeatherVisual()
           → syncGameplayUi()
tickGameplayClock() [playing/dialogue，固定 60 Hz]
   → gameplay.tick(FIXED_DT)
   → gameplay.tickTimeWeather(FIXED_DT)
   → syncWeatherVisual(): weatherVisual.apply(gameplay.timeWeatherRenderView())
gameplaySetTime() / gameplaySetWeather() / gameplayClearWeather() → syncWeatherVisual() 立即刷新
```

- **错误隔离**：`initWeatherVisual`/`syncWeatherVisual` 用 try/catch；失败记入 `this.errors` 并把 `weatherVisual` 置 null（不会打断固定 tick / 存档路径）。
- **只在可见的玩法时间推进**：暂停/标题不调用 `tickGameplayClock` → 时间天气冻结 → 视觉不动（与 task-65 的时钟语义一致）。
- **快照 API**：`window.__openworld.weatherVisual()` 返回 `WeatherVisualSnapshot | null`（非 street 或未初始化时 null）。快照 JSON-safe、数值 round4，含 `baseline`、`sunLight/hemiLight`、`wetMaterials`（最多 8 条明细）、`materialKinds`、`applyCount`、`lastAppliedAt`。
- **材质加载时序**：首帧 `materialCount=0`（首个 visual cell 尚未落地）；之后每次 `apply` 重扫 `scene.materials`，新加载的材质也会在下次 apply 时被捕获基线并施加湿滑（e2e 中 `materialCount=19`：18 PBR + 1 Standard；`wetMaterialCount=19`）。
- **非 street**：`GameplayController` 只在 street 创建（既有事实），`weatherVisual` 也为 null；未给 stairs/full 增加视觉变化。

## 3. 映射设计（timeWeather view → Babylon scene）

参考视图：`createTimeWeather({ day: 0, hour: 8, weather: 'clear' })`（= 应用默认开局）；`WEATHER_VISUAL_REFERENCE` 里的值：`sunIntensity 1.0`、`ambientIntensity 0.64`、`ambientColor [0.5978,0.6685,0.8027]`、`skyColor [0.4016,0.5432,0.7379]`、`sunColor [1,0.7277,0.5632]`、`fogDensity 0.0361`。

### 3.1 基线（构造时从 scene 捕获）

`createWeatherVisual(scene)` 先按名字找 `street-sun` / `stairs-sun` 与 `street-sky-fill` / `stairs-sky-fill`（再退化到第一个 `DirectionalLight`/`HemisphericLight`）；若 scene 完全没有灯，则自建 `weather-visual-sun` / `weather-visual-sky`（默认值 = street baseline；用于单测/未来 zone）。捕获：

- `sunIntensity / sunColor / sunDirection(normalized)`
- `hemiIntensity / hemiDiffuse / hemiGroundColor`
- `clearColor`（4 元组）、`sceneAmbientColor`
- `fogMode / fogDensity / fogColor / fogStart / fogEnd / fogEnabled`

street baseline 实测：`sun.intensity 2.6`、`sun.diffuse [1,0.87,0.68]`、`sun.direction [-0.453,-0.8053,0.3825]`（elev≈53.6°）；`hemi.intensity 0.85`、`hemi.diffuse [0.76,0.85,1]`、`hemi.groundColor [0.23,0.2,0.16]`；`clearColor [0.43,0.58,0.71,1]`；`ambientColor [0.25,0.28,0.3]`；`fogMode 0 (NONE)`。

### 3.2 公式

设 `base` = 捕获基线，`ref` = 参考视图，`a = view.ambient`；`ratio(x) = x / ref`（逐通道），结果 clamp 0..1：

| Babylon 目标 | 公式 |
|---|---|
| `DirectionalLight.direction` | `sunLightDirection(visualSunElevationDeg(sun.elevationDeg), sun.azimuthDeg)` = `[-cos(el)sin(az), -sin(el), -cos(el)cos(az)]` |
| `sun.intensity` | `base.sunIntensity · a.sunIntensity / ref.sunIntensity` |
| `sun.diffuse` | `clamp01(base.sunColor · sunColor/ref.sunColor)`（正午→白；黄昏→暖橙） |
| `hemi.intensity` | `base.hemiIntensity · a.ambientIntensity / ref.ambientIntensity` |
| `hemi.diffuse` | `clamp01(base.hemiDiffuse · a.ambientColor/ref.ambientColor)` |
| `hemi.groundColor` | `clamp01(base.hemiGroundColor · 同上 ambient ratio)` |
| `scene.ambientColor` | `clamp01(base.sceneAmbientColor · ambient ratio)` |
| `scene.clearColor` | `clamp01(base.clearColor.rgb · a.skyColor/ref.skyColor)`，alpha 保留 baseline |
| `scene.fogMode` | `Scene.FOGMODE_EXP2`（2） |
| `scene.fogDensity` | `clamp(1.732 / a.visibilityM, 0.0002, 0.012)` |
| `scene.fogColor` | `a.fogColor` 原值 |
| `scene.fogEnabled` | `true`（dispose 还原 baseline） |
| 材质 wetness | 见 `3.4 |

**参考态还原**：`mapTimeWeatherToVisual(ref, baseline)` → `sunIntensity 2.6`、`hemiIntensity 0.85`、`sunColor`/`hemiDiffuse`/`hemiGroundColor`/`sceneAmbientColor`/`clearColor` 与 baseline 逐位相等；`fogDensity = 1.732/5634 = 0.000307`（原 `fogMode 0` 无雾；此密度在 100 m 处 `exp(-(0.0307)^2)=0.999`，视觉上为 0）；灯光方向与旧固定方向夹角 **6.5°**（cos 0.9936，见 `D1）。

### 3.3 太阳高度 art curve

`visualSunElevationDeg(e) = 16 + 62 · (1 − exp(−max(0,e)/16))`，上限 78°。

| 太阳高度 e | 0° | 1.8°(17:00) | 12.6°(08:00 参考) | 20° | 37.2°(正午) | 60° | 90° |
|---|---|---|---|---|---|---|---|
| 灯用高度 | 16.0° | 22.6° | 49.8° | 60.2° | 71.9° | 76.5° | 77.8° |

理由：旧固定灯方向约 53.6°，而 08:00 真实太阳高度只有 12.6°；若直接用原值，水平地面受光 `sin(12.6°)/sin(53.6°)≈0.27`，默认画面会暗约 3.6 倍，违反「别乱改现有 visual」。方位角不加工（真实 solar azimuth；正午 180.1°）。**这是 art direction，不是测光级物理**。

### 3.4 雾

- `mapFogAmount(fogDensity) = clamp01((fogDensity − 0.02)/(0.85 − 0.02))`：clear 0.02→0，fog 0.85→1，rain 0.28→0.313，snow 0.35→0.398，afterrain 0.22→0.241。
- `mapSceneFogDensity(visibilityM) = clamp(1.732/visibilityM, 0.0002, 0.012)`：EXP2 shader `fogCoeff = exp(-(d·density)^2)`，取 K=1.732 使「95% 雾点」≈ visibilityM。clear 5822 m→0.000297；08:00 5634 m→0.000307；fog 195 m→**0.00888**；rain 3170 m→0.000546；snow 2595 m→0.000667；afterrain 3710 m→0.000467。
- 雾颜色用 `view.ambient.fogColor`；无体积雾/高度雾/云层。

### 3.5 湿地面（可选层，默认开启，湿=0 时零改动）

- 仅 `view.wetness > 0.01` 才动材质；首次遇到某材质时先捕获原始值（`WeakMap<Material, baseline>`），再施加：
  - PBR：`albedoColor ×= (1 − 0.18·w)`；`roughness ×= (1 − 0.45·w)`（`roughness` 原本为 null 时不改）。
  - Standard：`diffuseColor ×= (1 − 0.18·w)`。
  - 其它 class（无 albedo/diffuse）跳过。
- 湿 → 干（w ≤ 0.01）时按基线还原；`dispose()` 也还原。
- e2e 实测（afterrain，w=0.5983）：`m11_paving` `albedo 1 → 0.8923`、`roughness 0.96 → 0.7015`；19/19 材质被处理（18 PBR + 1 Standard）。
- 不做的：snow albedo 泛白、法线/贴图切换、水洼贴花、雨水粒子。

## 4. 实测（e2e 样本，`evidence/c-slice-e2e.json` samples.weather*）

| 状态（day0, 春） | sunI | hemiI | 灯高度 | clearColor | fogD | 湿 | 像素 mean/std（canvas 160×100） |
|---|---|---|---|---|---|---|---|
| boot 08:00 clear | 2.6 | 0.85 | — | [0.43,0.58,0.71] | 0.0003 | 0 | — |
| 12:00 clear | 2.6 | 0.85 | 71.93° | [0.3914,0.5876,0.7448] | 0.0003 | 0.1744 | **142.64 / 51.49** |
| 23:00 clear | 0 | 0.1939 | 16° | [0.0331,0.0538,0.1046] | 0.0003 | 0.1744 | **32.21 / 18.26** |
| 12:00 fog | 0.65 | 0.5302 | 71.93° | [0.4093,0.5167,0.5747] | **0.0089**（amount 1, vis 195 m） | 0.1744 | **104.18 / 32.14** |
| 12:00 rain | 0.468 | 0.5003 | 71.93° | [0.3295,0.4341,0.5389] | 0.0005 | 0.182 | **91.45 / 31.02** |
| 12:00 afterrain | 1.95 | 0.743 | 71.93° | [0.376,0.549,0.689] | 0.0005 | **0.5983**（19 湿材质） | — |
| 12:00 snow | 0.728 | 0.5429 | 71.93° | [0.4192,0.5348,0.6279] | 0.0007 | 0.5983 | **103.15 / 35.92** |
| reset 08:00 clear | 2.6 | 0.85 | 49.76° | [0.4289,0.5802,0.711] | 0.0003 | 0.5922 | **133.41 / 47.29** |

- 正午方向 `[0.0007,-0.9507,0.3102]`（从南向下），与 baseline 方向 cos 0.8839（方向确实变了）；23:00 `sunI=0`、`daylight=0`、`phase 'night'`。
- reset：`cos(sunDirection, baseline)=0.9938`（时间已走到 08:00 出头 → 与精确 08:00 的 0.9936 略差）、sunI/hemiI 回到 baseline 值。
- tick 跟随：700 ms 内 `applyCount 497 → 540`，`solarAzimuthDeg 180.0351 → 180.2506`，sunDirection.x 0.0002 → 0.0014。
- 截图为整页（含 HUD）：`evidence/c-weather-clear-noon.png`、`c-weather-night.png`、`c-weather-fog.png`、`c-weather-afterrain.png`。
- 像素数字来自 `canvas.toDataURL`（只含 3D 画面，不含 HUD，160×100 下采样）。e2e 断言：正午 mean>100/std>20；深夜 mean < 正午×0.6 且 <60；雾 mean < 正午−4 且 std < 正午 std；雨 mean < 正午；雪 mean < 正午 且 > 夜×1.5；复位 mean>夜×1.5 且 >90。**这是启发式亮度统计，不是感知 diff**。
- 进入 weather 段时的初始湿度为 0.18（前面 reload 段下雨累积）；所以表里 clear noon 的 wetness 非 0，材质已经带湿滑。afterrain 的 0.5983 是 floor 0.6 在 400 ms 等待内自然干燥一点（断言 `wetness >= 0.55`）。
- 第一轮 e2e 曾 2 处阈值过紧：wetness 0.5983<0.6、cos 0.9938<0.995；改为 0.55 / 0.99 后 233/233（这是按实测校准阈值，不是改行为）。

## 5. 测试

### 5.1 unit — `tests/unit/weatherVisual.test.mjs`（25/25，新增）

`node --experimental-strip-types --test tests/unit/weatherVisual.test.mjs` → `tests 25 / pass 25 / fail 0`。

- **纯映射（16）**：reference 逐位还原 baseline（强度/颜色/clearColor）+ 参考方向 cos>0.99；参考雾 <0.001；高度曲线单调/端点/参考 49.8°/clip/NaN；ENU 方向约定（天顶→[0,-1,0]、东→−x、南→+z）；正午参数；深夜参数；黄昏暖色+西侧；上午/下午方向分居两侧+azimuth 原样；6 天气 dimming 公式；fog 量/密度/颜色/vis；rain/snow/afterrain 关系 + afterrain wetness 0.6；fog helper 边界与单调；snow 透传与 clamp；stairs baseline 缩放；输入不可变。
- **NullEngine 真实 scene（9）**：捕获 named street lights/baseline；apply 写灯/clearColor/ambientColor/EXP2 fog；正午↔夜切换；fog 状态→density/colour/dim；wetness→PBR/Standard 改色+roughness+snapshot 明细+干还原；`applyMaterialWetness:false`；dispose 还原 baseline+拒绝再 apply；无灯 scene 的 fallback 灯 + stairs 灯选择；首帧后新加载材质被下次 wet apply 捕获。
- 全量：`npm run test:unit` → **471/471 pass，0 fail**（原 446 → +25；约 7.0 s）。

### 5.2 e2e — `tests/c-slice-e2e.mjs`（**233/233**，原 212 → +21）

新增检查（按出现顺序）：`weather.bootBaselineUnchanged`、`weather.visualWired`、`weather.visualMatchesTimeWeather`、`weather.clearNoonParams`、`weather.noonSunFromSouthHigh`、`weather.noonSunDirectionChangedFromBaseline`、`weather.clearNoonBlueSky`、`weather.clearNoonBrightPixels`、`weather.nightParams`、`weather.nightPixelsDarker`、`weather.fogParams`、`weather.fogPixelsHaze`、`weather.rainParams`、`weather.rainPixelsDimmer`、`weather.afterrainWetness`、`weather.wetMaterialsGlossy`、`weather.snowParams`、`weather.snowPixelsDim`、`weather.resetToBaseline`、`weather.resetPixelsRecover`、`weather.followsClockTick`。

入口校验：boot 在 title 屏（未开局）时 `weatherVisual()` 已是 `clear @ 08:00`、`sunI 2.6`、`hemiI .85`、`clearColor [0.43,0.58,0.71]` 与 baseline 逐位一致（`fogDensity .0003`）→ 默认观感不变。

### 5.3 其它

- `npx tsc --noEmit` → exit 0（无输出）→ `evidence/c-weather-typecheck.log`。
- `npm run build` → exit 0；`npm run build:e2e` → exit 0 → `evidence/c-weather-build.log`。
- `npm run check:e2e` → **CHECK-E2E: PASS**（smoke 4/4 cases；probe-state 含暂停/恢复；B6 camera e2e 11/11，288 poses；B4 NPC e2e 34/34）→ `evidence/c-weather-check-e2e.log`。
- 以上均在同一个 4180 Vite dev server 上跑（`OPENWORLD_URL` 默认 4180）。

## 6. B1 gate 29/29 与账本重冻

- 改 `app.ts` 后，`evidence.snapshotChain` 的 `inputs.final.appTsSha256` 过期 → gate **FAIL 28/29**（仅 `evidence.snapshotChain` 一项；见 `.tmp/weather-gate-check.json`）。
- 重冻（只重绑 `app.ts` 哈希；world/geometry/collision/nav/visual/walk 证据全部保持 S13 字节不变；**未重跑 546,544 tick 的 B1 walk**）：
  - 归档：`evidence/b1-arc-reparam.s13-cweather-archive.json`（sha `19888ad8…`）、`evidence/b1-gate-report.s13-cweather-archive.json`（sha `ec020156…`）。
  - 写 `cWeatherVisual` 块（reason/changed/mismatchesBefore/archive/evidence/stale/notClaimed），更新 `generatedAt`/`lastAmendedAt` = `2026-12-20T00:46:22.375Z`、`lastAmendedBy` = `c-weather-visual (task-67)`，`status` 追加一句。
  - `mismatchesBefore`: `appTsSha256` `fd2451f1…` → `a503839e…`（对应 `src/game/app.ts` 99,892 B）。
  - 第一次重冻后 ledger sha `7a8f7a34…`；`npm run check:b1` → **PASS 29/29**（`evidence.snapshotChain` 18/18 + 27/27 assertions），gate report sha `d009bd24…`。
- 最终收尾（同一 appTsSha，未再改 `app.ts`）：首轮 e2e 之后又修了一个 **wet→dry→wet 材质还原回归** —— `WeatherVisual.applyWetness` 在每次湿相位重新登记 touched material（基线仍在 WeakMap 里；此前第二次 dry 不会还原），并给单测加了二轮 wet→dry 断言。随后重跑 typecheck / unit 471/471 / c:slice:e2e 233/233 / check:e2e PASS / build exit 0，并刷新 `cWeatherVisual.evidence` 里的证据哈希 + `generatedAt`/`lastAmendedAt` = `2026-12-20T00:50:54.363Z`（`evidenceRefreshedAt` = `2026-12-20T00:50:54.363Z`），再跑一次 gate → **PASS 29/29**。
  - 最终 ledger sha `8c216a27…`（78,040 B）；gate report sha `bbeeada4…`（54,620 B）。
- 说明：任务配额中断后 lead 先做过一次最小 `appTsSha` 重绑 + 占位 `cWeatherVisual.note`；本轮把该占位补成完整 amendment 记录并归档（`leadNote` 字段保留原话）。gate 对 `cWeatherVisual` 只读 `inputs.final`/`assertions`，新增字段不影响判定。

## 7. 设计决定 / 边界 / 未宣称

| # | 决定 / 边界 |
|---|---|
| D1 | 默认观感「不变」= baseline 强度/颜色/clearColor 逐位相同 + 灯光方向 6.5°（art elevation 49.8° vs 旧 53.6°）；e2e `weather.bootBaselineUnchanged` 只断言强度/颜色/雾，不断言方向（方向随太阳走是功能）。 |
| D2 | 高度角 art curve（`3.3`）：为了不把默认 08:00 画面压暗 3.6×；方位角保持真实；不是星历级光照。 |
| D3 | 雾由 `visibilityM` 一条量驱动（`3.4`）；云/雨/雪的雾是温和的（0.0005–0.0007），只有 fog 态是明显浓雾（0.0089）。 |
| D4 | wetness 只在 >0.01 才动材质，并 lazy 捕获基线、干/`dispose` 还原；只处理 PBR/Standard；snapshot 只列前 8 条；材质新增/换 cell 后下一 tick 生效；不处理贴图通道。 |
| D5 | 仅 street：`GameplayController` 只 street 创建 → stairs/full 无 `weatherVisual`，灯光不变。 |
| D6 | 视觉不写 gameplay 状态，只读 `timeWeatherRenderView()`；不改 `timeWeather.ts` / 存档 / HUD 结构。 |
| D7 | `lastAppliedAt` 用 `Date.now()` 仅作诊断，不参与映射（映射本身纯）；`apply` 每固定 tick 调一次（e2e 700 ms → +42 次）。 |
| D8 | **未做**：雨/雪粒子、体积雾、云层、风、雷电、雪 albedo 泛白、水洼法线、太阳阴影（DirectionalLight.position 未动）、HUD 新指示。 |
| D9 | 像素断言是启发式（mean/std），不是感知指标；截图 4 张仅供人看。 |
| D10 | 这是 C 实现任务交付，不是 C gate；C 门审计由 task-69 独立完成（`docs/gates/C-status.md`）。 |

## 8. 复现

```bash
# 在 openworld/，4180 dev server 起（npm run dev）时：
npx tsc --noEmit
node --experimental-strip-types --test tests/unit/weatherVisual.test.mjs
npm run test:unit          # 471/471
npm run c:slice:e2e       # 233/233 (OPENWORLD_URL 默认 http://127.0.0.1:4180)
npm run check:e2e         # CHECK-E2E: PASS
npm run build && npm run build:e2e
npm run check:b1          # 29/29 (after ledger appTsSha amend)
```

重冻脚本以一次性脚本形式留在 `.tmp/c-weather-refreeze.mjs`（与 task-66 的 `.tmp/c-photo-refreeze.mjs` 同法；`.tmp` 不入正式资产）。

## 9. 证据索引

| 证据 | 说明 |
|---|---|
| `evidence/c-weather-visual.json` | 本任务机器可读汇总（计数/ledger/像素/文件 sha）。 |
| `evidence/c-slice-e2e.json` + `evidence/c-weather-c-slice-e2e.log` | 233/233 e2e（含 21 `weather.*` + samples）。 |
| `evidence/c-weather-unit.log` | `test:unit` 471/471；`evidence/c-weather-typecheck.log`；`evidence/c-weather-build.log`。 |
| `evidence/c-weather-check-e2e.log` | check:e2e PASS（smoke 4/4、B6 11/11、B4 NPC 34/34）。 |
| `evidence/c-weather-b1-gate.log` + `evidence/b1-gate-report.json` | gate 29/29（after amend）。 |
| `evidence/b1-arc-reparam.json` / `…s13-cweather-archive.json` | 重冻 ledger / 归档。 |
| `evidence/c-weather-{clear-noon,night,fog,afterrain}.png` | 四态截图（1280×800 整页）。 |
