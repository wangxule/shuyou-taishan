# 全景 P2 · 动态沿途风景（task-104）

> 状态：**DONE — PASS**（2026-12-20，pano-scenery-fx）。unit 20/20；e2e 60/60（真 Chrome headless，high=WebGPU）；既有 `npm run test:unit` 841 pass / 0 fail / 2 skip（未回归）。
> 新模块：`src/game/sceneryFx.ts` · 接线：`src/game/app.ts`（仅 app，未动 world / gate）
> 证据：`evidence/pano-scenery-fx/scenery-fx-e2e.json` + `evidence/pano-scenery-fx/shots/` + `evidence/pano-scenery-fx/contact-sheet.png`

## 1. 目标

在**既有 timeWeather 视觉**（`weatherVisual.ts` 的太阳/环境光/雾/湿雪）之上，补一层**轻量、可配置、
随天气/时段/风/海拔动态变化的沿途氛围**：

- **云海**（云层平面 + 云团 billboard）：只在高海拔（≥1080 m 渐入，1300 m 全开）可见；雨后最强、阴天次之；
- **雾气**（近景 mist billboard）：随 fogDensity + 晨昏带 + 海拔变化；雾天最强、晴天中午≈0；
- **太阳**（sun glow billboard + 低角度光柱 light shafts）：按真实太阳方位角/高度角摆放，只在低太阳时出光柱；
- **风**（wind）：驱动云团旋转漂移、雾气漂移、落叶旋涡速度、雪花飘向；
- **海拔**（world y = 米，154 岱庙 → 1534 日观峰）：云海海拔门控 + 高空减雾 + 云/雾/日颜色按日光与海拔；
- **鸟群**：晴天白天在镜头前方盘旋的小群剪影（雾/雨/雪/夜 = 0）；
- **落叶/花瓣**：季节 + 风 + 日光驱动，秋季最强、冬季≈0，春季为花瓣粉；
- **雪粒**：`weather === 'snow'`（或残雪 `view.snow > 0`）时在镜头周围飘落。

**不做**：不改世界几何/碰撞/导航/灯光/场景雾（`scene.fog` 仍归 weatherVisual）；不加雨线（rain 只通过
湿材质 + 风/雾驱动）；不接 gate；不改 `weatherVisual` 的基线语义；不动 world.v3 / landmark / HLOD。

## 2. 驱动模型（纯函数，可单测）

`mapSceneryFxState(view: TimeWeatherView, altitudeM: number) → SceneryFxTarget`（`src/game/sceneryFx.ts`）。
没有任何 Babylon 类型，全部 0..1 强度 + 颜色，确定性（无 `Math.random`）。

| 字段 | 来源 / 公式 | 含义 |
|---|---|---|
| `altitudeBand` | `smoothstep(1080, 1300, altitudeM)` | 云海海拔门（1080 m 起、1300 m 满） |
| `cloudSea` | `altitudeBand × W[weather] × (0.12 + 0.88·daylight)`，W: afterrain 1 / cloud .82 / snow .6 / clear .55 / rain .45 / fog .35 | 云海强度 |
| `mist` | `(0.16·fog + 0.62·fog² + 0.20·dawnBand + 0.08·cloudCover) × (0.3+0.7·daylight) × (1−0.35·altitudeBand)` | 近景雾气（高空减雾） |
| `sunGlow` | `sunAbove × (0.25+0.75·sunIntensity) × (0.35+0.65·(1−cloudCover))` | 太阳光晕/日轮 billboard |
| `lightShafts` | `lowSunBand × sunAbove × (1−0.75·cloudCover) × (0.35+0.65·daylight)`，lowSunBand 以 6° 为中心 ±14° 衰减 | 低太阳光柱 |
| `birds` | `Wbird[weather] × daylightGate × (0.7+0.3·lowSunBand)`；Wbird: clear 1 / afterrain .9 / cloud .6 / rain .06 / snow .05 / fog 0 | 鸟群活动度 |
| `leaves` | `SeasonLeaf[season] × (0.35+0.65·windFactor) × Wleaf[weather] × (0.25+0.75·daylight)`；SeasonLeaf: autumn 1 / spring .55 / summer .3 / winter .05 | 落叶/花瓣活动度 |
| `snow` | `(weather==='snow' ? 1 : clamp(view.snow)) × (0.45+0.55·daylight)` | 雪粒 |
| `windSpeedMps` | `0.4 + wind×8`（美术向漂移速度，非物理） | 云/雾/叶动画速度 |

`fogAmount` 复用 `weatherVisual.mapFogAmount(ambient.fogDensity)`；`wind/cloudCover/daylight/sun*` 直接来自
`TimeWeatherView`。颜色也由 `ambient.fogColor/skyColor/sunColor` + `daylight` + `lowSunBand` 推导
（`cloudColor/mistColor/sunColor/leafColor/birdColor/snowColor`）。

## 3. 视觉实现（Babylon，池化）

全部为**透明、无碰撞、不可 pick、不投影、无物理体**的 quad / disc；共享 9 张 **RawTexture**（程序化 RGBA，
不依赖 DOM/canvas，NullEngine 可测）与 9 个 `StandardMaterial`（`disableLighting=true` + `emissiveTexture`
亮度着色 + `emissiveColor` 着色；`fogEnabled=false`、`disableDepthWrite=true`、`backFaceCulling=false`；
太阳/光柱用 `ALPHA_ADD`，其余 `ALPHA_COMBINE`；逐 mesh 用 `mesh.visibility` 调透明度）。

| 组 | high 数 | standard 数 | 几何 | 说明 |
|---|---|---|---|---|
| `cloudDeck` | 2 | 1 | `CreateDisc` 半径 780/610 m，`y=1130` / `1182` | 固定世界海拔的云层平面，跟相机 XZ 平移；`rotation.y` 随云角缓转；纹理 alpha 有洞 + RGB 亮度斑驳 |
| `cloudPuffs` | 14 | 6 | `CreatePlane` 170–360 m，billboard | 云团在相机周围 190–710 m 环带、`y=1140–1218`，随 `cloudAngle` 缓慢绕转、上下浮动 |
| `mist` | 10 | 5 | 9–23 m，billboard | 距相机 8–34 m，贴地 0.4–4.6 m；随 `mistAngle` 漂移 |
| `sunGlow` | 1 | 1 | 1×1 billboard，scaling 170–280 | 放在 `camera + sunDir×620 m`（真实太阳方位/高度）；Radial core+halo+4 道星芒 |
| `lightShafts` | 8 | 4 | 2.4–5 m 宽 × 34–80 m 高 | 低太阳时在太阳方位 ±31° 扇面、距相机 28–84 m 竖立；按相机方位朝相机旋转；additive |
| `birds` | 12 | 6 | 1.0–2.2 m 翼展 billboard | 镜头前 78 m / 上 26 m 的松散鸟群，绕心盘旋 + 展翅缩放；离群>220 m 或转头后重新播种 |
| `leaves` | 20 | 10 | 0.16–0.36 m | 相机周围 3.5–19.5 m 旋涡，下沉+回卷+翻飞缩放 |
| `snowflakes` | 24 | 12 | 0.05–0.135 m | 相机周围 1.6–13.6 m 缓慢旋转下落 |

**预算（默认密度 1）**：high = **91 mesh / 808 vertex / 9 material / 9 texture（≈584 KB RawTexture）**；
standard = **45 mesh**（约一半）。每帧 `tick()` 只做浮点运算（无分配），**强度为 0 的组 `setEnabled(false)`**：
岱庙（154 m，云海 0）时只有 51/91 mesh 可见；夜间/雪天等仅对应组开启。`snapshot().avgTickMs` 实测远小于 0.1 ms。

## 4. 接线（app.ts）

```
initWeatherVisual(): createWeatherVisual → initSceneryFx() → syncWeatherVisual()
syncWeatherVisual(): view = gameplay.timeWeatherRenderView()
                     weatherVisual.apply(view) → applySceneryFx(view)   // 同一 view（60 Hz timeWeather tick + setTime/setWeather）
frame(): … camera pose → tickSceneryFx(dt) → … → scene.render()      // 每渲染帧：dt + 相机位置/朝向 + 实时海拔
dispose(): stopSceneryFx()                                            // 应用销毁时释放池
```

- **timeWeather tick 挂接**：`tickGameplayClock()` 里 `tickTimeWeather(FIXED_DT)` → `syncWeatherVisual()` → `applySceneryFx(view)`；
  `gameplaySetTime / gameplaySetWeather / gameplayClearWeather` 同样走 `syncWeatherVisual()`。
- **海拔**：`sceneryAltitudeM() = snapshot.y`（路线 world y 即海拔，154→1534 m）。`tick()` 检测海拔变化 >0.4 m
  时**不必等 timeWeather tick** 就重算 target（teleportAtSim 后立刻更新云海门控）。
- **相机**：`camera.getDirectionToRef` 取视线前向（photo/tour 相机也成立），用于鸟群/光柱/雾环朝向。
- **失败隔离**：FX 的 create/apply/tick 全部 try/catch → 记 `errors` 并 `stopSceneryFx()`，**不连坐** weatherVisual。
- **API**（`window.__openworld`，仅 e2e/dev）：`sceneryFx()`（snapshot；无 timeWeather 时 null，被配置关闭时返回
  `enabled:false` 的 disabled snapshot）、`sceneryFxSet({enabled?, density?})`（运行时重建池，返回新 snapshot）。

## 5. 配置（可配置 + 只 high 的默认策略）

默认：**只在 high 质量档开启**（`quality=auto` 且设备走 WebGPU/WebGL2-high 即开）；standard 档默认完全不变
（0 个 FX mesh、0 像素变化，既有 standard 像素门槛 e2e 不受影响）。

| 入口 | 值 | 效果 |
|---|---|---|
| URL `?fx=` | （缺省）/ `high` / `auto` | 默认策略：仅 high 档启用 |
| | `1` / `on` / `true` / `all` | 任意档强制启用（预算按当前渲染档） |
| | `0` / `off` / `false` / `none` | 任意档强制关闭 |
| | `standard` / `low` | 仅 standard 档启用 |
| URL `?fxBudget=` | `high` / `standard` | 覆盖预算档（如 standard 强制启用时仍用 high 预算） |
| URL `?fxDensity=` | 0.25–2 | 粒子数量倍率（`scaledSceneryFxBudget`；每组至少 1） |
| 运行时 | `sceneryFxSet({ enabled:false })` / `{enabled:true}` / `{density:0.5}` | 销毁/重建池；`source:'api'` |

## 6. 验收（e2e，真 app + 真 WebGPU-high / WebGL2-standard）

```
node --experimental-strip-types --test tests/unit/sceneryFx.test.mjs
node tests/scenery-fx-e2e.mjs          # OPENWORLD_URL 默认 http://127.0.0.1:4180
```

**unit（20 项）**：配置解析（默认 high-only / ?fx / ?fxBudget / ?fxDensity 钳制）、预算 91/45 与 density；
云海海拔门（154→0、1080→0、1300→1、afterrain 最强）；雾（fog>0.45、clear noon<0.01、晨雾、高空减雾）；
太阳（7:00 光柱>0.5、正午 0、夜 0、云量衰减、黄昏）；鸟（晴昼/雾 0/雨/夜 0）；叶（秋/冬/春/雨风）；
雪；确定性；9 张纹理（透明角/非平凡 alpha/云层有洞+亮度变化）；NullEngine 绑定（91 池、组可见性、
tick、海拔跟随、风→叶旋涡路径、dispose 清 0、disabled snapshot）；app.ts 静态接线守卫。

**e2e（场景 A–E）**：
- A `?zone=street&quality=standard`：`sceneryFx()` 返回 disabled snapshot（enabled:false、meshCount 0、target null）；
  scene 无 `scenery-fx:` mesh；weatherVisual 仍工作；0 error。
- B `?zone=street&quality=high`：默认开启、91 mesh/808 vert、9 mat/9 tex、8 组预算；154 m 时 cloudSea 0 且云组 0 可见；
  sunGlow/shafts/birds/leaves 可见；等 500 ms → tickCount/timeSec 增长 & bird/leaf probe 移动；avgTickMs<2；
  startForTest 后 1.3 s → applyCount 增长 + clockText/sunAzimuth 变化（**timeWeather tick 驱动**）；
  `sceneryFxSet({enabled:false})` → 池清 0、weatherVisual.applyCount 仍增长；`enabled:true` → 91 池恢复；
  `density:0.5` → 46 mesh（cloudPuffs 7）；恢复 1 → 91。
- C 配置：`quality=standard&fx=1` → 45 mesh standard 预算；`quality=high&fx=0` → off；
  `zone=stairs&quality=high`（无 gameplay/timeWeather）→ `sceneryFx() === null`、0 FX mesh。
- D `?zone=full&mainline=1&quality=high`：
  - 154 m afterrain 12:00 → cloudSea 0；`teleportAtS(8103)`（十八盘 ~1228 m）→ altitudeBand>0.6、cloudSea>0.4、
    cloudDeck 2 / cloudPuffs 14 可见，cloudDeck probe y=1130；`altitudeM ≈ state.y`。
  - **像素证据**：同一机位（下坡 yaw、pitch −0.12）FX on vs `sceneryFxSet({enabled:false})` 的 screenshot
    平均绝对差与变化像素占比 > 阈值（见 evidence 回填）→ FX 确实被渲染；重新 enabled → 云海恢复。
  - 07:00 clear → lightShafts>0.4、sunGlow>0.4、8 光柱可见、sunGlow probe 朝向与太阳方位 dot>0.95 且 y>camY；
    12:00 → lightShafts=0 / 0 可见，sunGlow>0.9。
  - fog → mist>0.45 & mist 10 可见、birds=0；snow → snow>0.5 & snowflakes 24 可见、birds=0；
    23:00 clear → daylight 0、sunGlow/lightShafts/birds=0、云海 <0.12 微光；秋（day 60）→ leaves>0.4 &
    雨风速下 `motion.leafSwirl` 角速度 > clear 的 1.3×（wind 驱动）；回到 154 m → cloudSea 0 云海关闭；
  - console/page/API errors = 0。
- E 生成 `contact-sheet.png`（6 张：云海 on/off、晨光柱、雾、雪、夜）。

## 7. 边界 / 未做

- **需要 timeWeather 源**：`sceneryFx` 只在 gameplay 存在时启用（street 默认、`zone=full&mainline=1`）。
  `?panorama=1`（P1 全景巡览）、`zone=stairs` 目前**没有** timeWeather/gameplay → 不建 FX（`sceneryFx() === null`）。
  若要 P1 巡览也出动态风景，需要先把 timeWeather 挂给 panorama 模式（不在本任务范围，未改）。
- 没有接入 settings UI 开关（`src/ui/settingsPanel.ts` 不在本任务写权）；配置走 URL + `sceneryFxSet`。
- 云海/云团是"美术向轻量 billboard"：不参与阴影、不写深度、材质 `fogEnabled=false` 以免被既有场景雾重复染色；
  不使用自定义 shader、不依赖 WebGPU-only 特性；WebGPU 与 WebGL2 都走 StandardMaterial/RawTexture。
- 未做实体化遮挡/深度相交处理（billboard 穿地形是已知的透明叠层取舍）；未做雨线（rain 仅风/雾/湿材质）。
- 未改 world / landmark / HLOD / gate / package.json（unit 尚未进 `npm run test:unit` 列表；可加
  `tests/unit/sceneryFx.test.mjs`，e2e `node tests/scenery-fx-e2e.mjs`）。

## 8. 复现

```
node --experimental-strip-types --test tests/unit/sceneryFx.test.mjs
node tests/scenery-fx-e2e.mjs
# 手动看：?zone=full&mainline=1&quality=high → 开始行走 → 走到 high 段或
#   window.__openworld.teleportAtS(8103); gameplaySetWeather('afterrain'); gameplaySetTime({hour:7});
#   window.__openworld.sceneryFx() / window.__openworld.sceneryFxSet({enabled:false})
```

## 9. 本轮验收结果（evidence 回填）

来源：`evidence/pano-scenery-fx/scenery-fx-e2e.json`（60/60 PASS，base=http://127.0.0.1:4180，6 个隔离 context boot 1.9–2.9 s）+ `tests/unit/sceneryFx.test.mjs`（20/20 PASS）。

| 项 | 结果 |
|---|---|
| 默认策略 | `quality=standard` → `sceneryFx()` enabled:false / meshCount 0 / 0 个 `scenery-fx:` mesh（既有 standard 基线不变）；`quality=high` → 默认 ON：91 mesh / 808 vert / 9 mat / 9 tex |
| 低海拔（street 229 m / mainline 154 m） | altitudeBand 0 → cloudSea 0；cloudDeck/cloudPuffs 0 可见；sunGlow 1 + lightShafts 8 + birds 12 + leaves 20 + mist 10 可见（51/91） |
| 高海拔（`teleportAtS(8103)` → y≈1230.6 m，十八盘） | altitudeBand 0.7644 → afterrain noon cloudSea 0.7644；cloudDeck 2 + cloudPuffs 14 可见；cloudDeck probe y=1130（probe puff y≈1209.6）；altitudeM==state.y |
| **FX 渲染像素证据**（同机位 on vs off） | meanAbs **18.711** / changedRatio **0.3190**（102.4 万像素）；off 后 scene `scenery-fx:` mesh=0；重新 enabled → 云海恢复（cloudSea 0.7644 / deck 2），weather 匹配 |
| 晨光柱（clear 07:00，太阳 el≈2.06° az≈112.2°） | lightShafts 0.578 / sunGlow 0.7841 → 8 光柱 + sunGlow 可见；sunGlow probe 方向 dot(太阳方位)=1.0 且 probeY 1254.5 > camY 1230.6；正午 → lightShafts 0 / 0 可见，sunGlow 0.9675 |
| 雾（fog，noon） | mist 0.6211（10 可见）、birds 0、cloudSea 0.2675（云海被压暗）、sunGlow 0.1958 |
| 雪（snow，noon） | snow 1 → snowflakes 24 可见、birds 0 |
| 夜（clear 23:00） | daylight 0 → sunGlow/lightShafts/birds=0；cloudSea 0.0504 微光；云海组仍微弱可见 |
| 风（autumn day60 noon） | clear wind 0.21 / windSpeed 2.08 → leafSwirl **0.6935 rad/s**；rain wind 0.4725 / windSpeed 4.18 → **1.0613 rad/s**（1.53×）；leaves 0.623→0.8196 |
| 回落到 154 m | cloudSea 0，cloudDeck/cloudPuffs 0 可见（海拔门控关闭） |
| timeWeather tick 挂接 | startForTest 后 1.3 s：applyCount 18→96，clock 08:00→08:01，sunAz 121.78→122.01（与 HUD timeWeather 一致）；tickCount 12→26 / 0.5 s，bird 移动 1.21 m、leaf 移动 4.63 m |
| 配置 | `?fx=1` on standard → 45 mesh / 400 vert（standard 预算，cloudPuffs 6 / birds 6 / leaves 10 / snow 12）；`?fx=0` on high → enabled:false 0 mesh；`zone=stairs&quality=high` → sceneryFx()===null；`sceneryFxSet({density:.5})` → 46 mesh（cloudPuffs 7）→ 恢复 91；disabled 时 weatherVisual.applyCount 120→150 仍增长 |
| FX tick 成本 | avgTickMs **0.0885 ms**，max 0.3 ms（snapshot 自带统计；91 mesh、强度 0 的组 setEnabled(false)） |
| errors | console / page / API 全部 0 |

截图（`evidence/pano-scenery-fx/shots/`）：`01-street-high-0800.png`、`02-cloudsea-afterrain-noon-on.png` /
`02-cloudsea-afterrain-noon-fxoff.png`（同机位对照）、`03-dawn-light-shafts.png`、`04-fog-mist.png`、
`05-snow-flurries.png`、`06-clear-night.png`；拼图：`evidence/pano-scenery-fx/contact-sheet.png`。

**复现命令**：`node --experimental-strip-types --test tests/unit/sceneryFx.test.mjs`；
`OPENWORLD_URL=http://127.0.0.1:4180 node tests/scenery-fx-e2e.mjs`（dev server 在跑即可；脚本自带 5 个隔离 context，
每个都 `?run=Date.now()`，不写共享 evidence 之外的路径）。
