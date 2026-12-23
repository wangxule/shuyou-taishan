# evidence/pano-config-ui — task-99 证据索引

全景体验配置界面（画质预设 / 渲染缩放 / 可见距离 / 地标 LOD0 / NPC 视距 / 时间天气 HUD）设计、实现与验收。
设计文档：`docs/plans/PANORAMA-CONFIG-UI.md`。

## 结果（2026-12-20，实跑）

最终源码 revision：`app.ts sha256 b6a1734d4bd884c4…`（全部回归与 `pano-config-ui-e2e.json.inputs` 一致）。

| 验证 | 结果 | 文件 |
|---|---|---|
| 新单测 `tests/unit/panoramaConfigUi.test.mjs` | **13/13 PASS** | `unit-pano-config.log` |
| 新 e2e `tests/pano-config-ui-e2e.mjs` | **53/53 PASS**，consoleErrors 0，pageErrors 0 | `pano-config-ui-e2e.json` · `e2e.log` |
| 截图 | 7 × 1280×800 PNG | `shots/01…07-*.png` |
| `npx tsc --noEmit` | **0 errors** | `typecheck.log` |
| `npm run test:unit`（全量 841） | **839 pass / 0 fail / 2 skipped**（复跑确认） | `unit-all.log` |
| `tests/f-save-ui-e2e.mjs`（回归） | **89/89 PASS** | `regression-f-save-ui-e2e.json` · `.log` |
| `tests/e-npc-runtime-e2e.mjs`（回归） | **72/72 PASS** | `regression-e-npc-runtime-e2e.json` · `.log` |
| `tests/c-slice-e2e.mjs`（回归） | **308/308 PASS**（并发 P2 改线修正其 map 断言后复跑）；**43 条 settings/keybind/pause 全过** | `regression-c-slice-e2e.json` · `.log` |

## e2e 关键实测（来自 `pano-config-ui-e2e.json`）

- 默认：`qualityPreset=balanced`，`effectivePixelRatio=1`，`renderWidth=1280`，`cameraMaxZ=1400`，`npcViewDistanceM=120`，`landmarkLodDistanceM=60`；`schemaVersion=2`。
- `performance` 预设 → renderScale 0.7：`effectivePixelRatio=0.7`、`hardwareScaling≈1.4286`、render 896×560、**canvas 896×560**、`cameraMaxZ=600`、`npcPopulation().lod.viewDistanceM=70`（override=70）、`.quality=standard`。
- `cinematic` 预设 → `settings.quality=high` 但 `effective.qualityRequested=standard`（URL 指定）+ `qualityNote` 含「下次载入」→ 诚实不谎报。
- 微调 renderScale 1.25 → DPR 1.25、hw 0.8、render **1600×1000**、canvas 1600×1000；预设自动 `custom`；viewDistance 900 → `cameraMaxZ 900`；npc 60 → `npcPopulation().lod.viewDistanceM=60`；`localStorage["shuyou-ts.settings.v1"]` 记录 schema 2 + 新字段。
- HUD `showTimeWeatherHud=false` → body class `hud-no-timeweather`、`#gp-twhud` computed display `none`、`timeWeatherHudVisible=false`；resume 后 1.4 s 世界时钟 `minuteOfDay 480→482`（隐藏不影响时钟）。
- reload：所有 custom 值持久化 + boot 即生效（DPR 1.25、canvas 1600、cameraMaxZ 900、NPC 60、HUD 隐藏）；`#settings-reset` 后 `settings == defaults`、DPR 1、canvas 1280×800、cameraMaxZ 1400、NPC 120、预设 balanced、HUD 恢复。
- `?panorama=1`：landmark `lod0DistanceM=60` → 滑块 90 → `tourSnapshot().landmark.lod0DistanceM=90`；daimiao arrival 距离 **26.956 m**，slider 20 → **activeLod=lod1**；slider 40 → **activeLod=lod0**；`landmark.errors=[]`、`panoramaError=null`；reload 后阈值 40 仍生效。
- boot/e2e timings：street boot 1536 ms；`enterStation(daimiao)` 719 ms（已预载）。

## 文件

| 文件 | 说明 |
|---|---|
| `pano-config-ui-e2e.json` | 53 checks + samples + inputs sha256（app/settings/settingsPanel/quality/landmarkRuntime） |
| `e2e.log` | e2e stdout 全量 PASS 行 |
| `shots/01-title-settings-default.png` | 默认设置 + 全景体验区 + sticky 索引 |
| `shots/02-preset-performance.png` | 流畅优先：70% 渲染 / 600m / LOD0 30m / NPC 70m / 当前生效行 |
| `shots/03-custom-tuned.png` | 自定义：125% 渲染 / 900m / LOD 45 / NPC 60 / 自定义预设 |
| `shots/04-hud-hidden-settings.png` | 暂停中设置：时间天气 HUD 取消勾选 |
| `shots/05-playing-hud-hidden.png` | 游玩中 HUD 时间天气条已隐藏（其余 HUD 正常） |
| `shots/06-reset-restored.png` | 恢复默认后回到 balanced / 100% / 1400m / LOD 60 / NPC 120 |
| `shots/07-panorama-lod-live.png` | `?panorama=1` 中 LOD0 阈值滑杆与「当前生效」读数（自定义 40m） |
| `unit-pano-config.log` | 新单测 13/13 |
| `unit-all.log` | `npm run test:unit` 全量 841 tests / 839 pass / 0 fail / 2 skipped |
| `typecheck.log` | `npx tsc --noEmit` 空输出 = 0 错 |
| `regression-f-save-ui-e2e.json` / `.log` | 89/89 PASS |
| `regression-e-npc-runtime-e2e.json` / `.log` | 72/72 PASS |
| `regression-c-slice-e2e.json` / `.log` | **308/308 PASS**（routefix 修正 map 断言后复跑；43 条 settings/keybind/pause 全过） |

## 复现

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
# 需 dev server: npm run dev (127.0.0.1:4180)
npm run pano:config:unit      # 13/13
npm run typecheck
npm run pano:config:e2e       # 53/53 → 本目录
```

## 声明 / 边界

- 未触碰 gate 报告（`evidence/*gate*` / `docs/gates/*` / `test-results/*` 未改）；c-slice e2e OUT 重定向到本目录。
- 并发 `pano-daimiao-routefix` 的 P2 改线重排 26 站 s：`test:unit` 首跑 6 条 map-data fail 在其 13:17 更新测试后复跑 **0 fail**；c-slice 的 `map.zoneStationsStreet` 由其 13:21 修正断言后复跑 **308/308 PASS**。均与本 task settings 改动无关。
- 画质后端切换需重建 engine → 诚实「下次载入」；`viewDistanceM` 只改 camera.maxZ，不改 WorldStreamer lookahead；`landmarkLodDistanceM` 仅 `?panorama=1`/mainline 有 runtime；`npcViewDistanceM` 仅 street 且上限 120m 是 roster billboard 天花板。详见设计文档 §6。
