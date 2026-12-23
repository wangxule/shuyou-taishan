# PANORAMA · 岱庙正阳门外全景入场（entry vista）

> 2026-12-20 · pano-entry-vista (task-110) · **状态：已实现 + 真机 e2e PASS**
> 用户要求：整个线路初始起点放到岱庙大门一定距离，既体现岱庙宏大，也能远看泰山、看见整个线路。
> 结果：`?zone=full&mainline=1` 默认从 **岱庙坊南侧中轴 · 正阳门外 48 m**（世界 30.32, 153.99, 240.0）出发，
> 朝北 352.8° 看正阳门；点击开始后 **第一帧 = 全景 establishing shot**（高空 岱庙全景 + 泰山天际线
> + 3D 金色「泰山御道全览线」+ 全线路平面/海拔 overview），再按「开始朝山」把镜头交给玩家，步行
> 岱庙坊 → 正阳门 → 岱庙 → 泰山御道。**历史站点 s 轴不动**（`lastS = guide.nearest(spawn).s = 0`）。

## 1. 坐标证据：岱庙正阳门 / 南门外

| 来源 | 坐标 | 说明 |
|---|---|---|
| 《泰安历史文化遗迹志》/《泰安市情》岱庙条目 | **36.194583°N, 117.125111°E**（= 东经 117°07′30.4″，北纬 36°11′40.5″） | 岱庙整体点位；「正阳门居岱庙南墙正中」 |
| OpenStreetMap · 岱庙 place_of_worship（way 300632066） | 36.1941825, 117.1251051 | 岱庙范围中心 |
| OSM · 岱庙景区南门（way 376480936） | 36.1923642, 117.1254753 | 景区售票南门，约在遥参亭/岱庙坊一侧，比模型正阳门偏南 ~67 m（不同口径，仅佐证） |
| OSM · 厚载门 | 36.1958673, 117.1249348 | 与模型 厚载门 local z=-193.9 对齐（南北 405.7 m 量级一致） |
| OSM · 天贶殿 | 36.1948751, 117.1250923 | 与模型天贶殿位置同量级 |
| **模型 portal**：`Portal_正阳门`（岱庙 layout，B1-portals-coverage §6） | local **(0, 0, 193.9)** → world **(24.30, 192.37)** → WGS84 **36.192932°N, 117.124796°E** | `daimiao.anchor.yawDeg=7.2`；world→WGS84 用 UTM 50N 反算（原点 511195.767E / 4005547.405N = 36.194667,117.124528） |

- 采用口径：**模型坐标（portal `Portal_正阳门`）= 可走世界里的「门道」**；WGS84 由同一 UTM50N 原点反算。
- 正阳门中券门：B1 证据记录为「门洞宽 4.03 m / 进深 17.7 m / 高 4.97 m」，城台 `Structure_正阳门_五凤楼`
  world bbox **z 179.44–205.30**，南缘 z=205.3。
- 遥参亭（local z 244–320 / world z 242–320.5）的**南山门在 collision 里是关闭的**（三扇朱红门是实心 trimesh）：
  实测从 z=332 沿中轴 W 走，**在 (39.74, 314.57) 被挡**（见 §6 实测记录）。因此入口点放在
  **遥参亭北侧、岱庙坊南侧**的 岱庙坊前中轴，而不是遥参亭更南 —— 这样「走进正阳门」是真正一步一步可走的。
- 世界方位：+z 南、−z 北；app 的 yaw 满足 forward=(sin yaw, cos yaw)，yaw=π 朝北。
  HUD bearing = 180 − yawDeg（0=北）。

## 2. 初始点（spawn）与距离

| 项 | 值 |
|---|---|
| 世界坐标 | **x 30.32, y 153.99, z 240.0**（ground slab top 153.97；静止脚高 153.95–153.99） |
| 位置 | 岱庙坊南侧中轴（世界 x = z·tan7.2°），在 岱庙坊（z 222.7–229.7）以南 10.3 m、遥参亭北缘以北 2.2 m |
| 到 **正阳门中券门** 中心 | **48.0 m**（水平 XZ；直线） |
| 到 **正阳门城台南缘** | **34.7 m**（z 240 → 205.3） |
| WGS84 | 36.192503°N, 117.124862°E |
| 朝向 | yaw 187.2°（yawRad −3.015868）→ **bearing 352.8°（北，偏西 7.2°）**，正对正阳门中轴；pitch +0.05 |
| 原 s=0 起点 (26.56, −4.30) | 距此 244.3 m（旧起点在岱庙院内天贶殿前） |
| 历史 s 轴 | **不改**：`guide.nearest(spawn).s = 0`；26 站 s（`sNearestCurrent`）、`sMax=9887.0186` 全部原样 |

**为什么是 48 m 而不是更近/更远**：
- 更近（如 15–20 m 门洞前）：只看到门脸，看不到 岱庙坊 → 正阳门（五凤楼）→ 城垣 的层次，没有「宏大」；
- 更远（>100 m，如遥参亭南缘）：被遥参亭南山门挡住（且门是关的，走不进去）；
- 48 m：站在 岱庙坊前，正面一屏是 **岱庙坊 → 正阳门（匾额/门洞）+ 五凤楼 + 城垣 + 远山**；
  按 W 直行 22 步（≈ 48 m）过 岱庙坊，再 5 步到门洞，穿过 正阳门进入岱庙。
- 地面安全：属 daimiao courtyard collision 的 ground slab（z ≤ 335.68）；实测 teleport 落地 grounded、0 fall。
- 注意：`?vista=0` 可恢复旧 spawn（26.4, −5.3）用于对照；默认开启。

## 3. 体验流程（full / mainline 默认）

1. **标题**：镜头在门外 spawn，正对 岱庙坊 + 正阳门。标题文案改为
   「从岱庙正阳门外 48 m（岱庙坊前 · 朝北）出发：岱庙坊 → 正阳门 → 岱庙 → 泰山御道 …」。
   HUD 新增按钮 **全景路线**（`#entry-vista-btn`）。
2. 点击 **开始行走** → **第一帧 panoramic establishing shot**：
   - 相机：`daimiao legacyViews[hero]` 机位 (46.62, 216, 369.07) → lookAt (8.15, 160, 64.49)，
     fov **21.7° → 45°**（把泰山天际线纳进画面），并从 (+8, +24, +46) 的高位用 6.5 s 平滑推近到 hero 机位；
   - **3D 金色「泰山御道全览线」**：沿 full-profile 每 20 m 采样（496 点，s 0 → 9887.0186）铺金色发光带
     （核心带宽 6.5 → 16 m 渐变、glow 26 → 46 m，抬升 2.45–2.6 m），25 座站光柱（除岱庙起点）；
     只在该镜头/总览时可见（`setEnabled`），无物理、不可拾取、不参与碰撞；
   - **全线路 overview** 面板（右侧）：平面（北↑）+ 海拔剖面（154→1534 m，+1380 m）+ 26 个站点圆点
     + 5 个里程碑；标题「泰山御道 · 26 站 · 9.887 km」；
   - 左上：距正阳门 48 m / 城台南缘 34.7 m / 朝北 352.8° / WGS84 / 世界坐标 / 步行路线；
   - **开始朝山 · 走进正阳门**（Enter 同效）→ 0.9 s 镜头俯冲到门外 eye pose（1.62 m），交还玩家控制 +
     pointer lock；HUD 恢复，提示加「L 全景路线」。
3. 步行：W 直行即可 岱庙坊 → 正阳门 → 岱庙院内（e2e 实测 64.7 m、0 fall、s 保持 0）。
4. **全景路线** 随时可看：`L` 键 / HUD「全景路线」按钮 / `window.__openworld.entryVistaShow()`
   → 相机回到 hero 机位 + 路线线 + overview（**只动相机**，玩家位置/物理冻结）；`Esc` 或「返回行走」
   关闭并回到步行（位置不变）。
5. `R` / `reset()` → 回到门外 spawn（不再是旧院内 spawn）。
6. 数据开关：`?vista=0`（或 `?entryVista=0`）→ 旧 `?zone=full` spawn（`route.spawn.s=0.5`）。

`?panorama=1`（P1 全景模式）与 plain `?zone=full` 也在 full 路由上 → 同样得到 vista spawn；
但**自动 establishing shot 只在 `mainline=1`（一日登顶，用户默认入口）触发**（P1 演示/QA 的既有 O 总览流程不要被挡）。
`?panorama=1` 下仍可按 `L` / HUD「全景路线」打开同一 overview；`startForTest()` 同样跳过 establishing。
（第一版曾在 `?panorama=1` 也自动播 establishing，panorama-e2e 的 `overview.openViaO` 因此在 16/21 处失败；改成 mainline-only 后重跑。）

## 4. 改动文件

**新增（全部 task-110）**

| 文件 | 说明 |
|---|---|
| `world-src/panorama/entry-vista.json` | 数据：gate/spawn/distances/shots/routeLine(496 点)/stations(26)/sources（由脚本生成） |
| `scripts/build-entry-vista.mjs` | 数据生成器：full-profile → 路线线；portal + anchor → world→WGS84（UTM50N 反算）；`--check` |
| `src/attractions/entryVista.ts` | 纯数据/helper：`ENTRY_VISTA`、`entryVistaEnabledFor`、overview 几何、`entryVistaStationsMatchMapData` |
| `src/attractions/entryVistaRouteLine.ts` | Babylon：金色渐变路线带（496 点，2 带）+ 25 站光柱；`setVisible`；只读视觉，无物理 |
| `src/ui/entryVistaOverlay.ts` | establishing / overview 抽屉（门线信息、全线路 SVG、开始朝山/返回按钮）+ HUD 全景路线按钮 + CSS |
| `tests/unit/entryVista.test.mjs` | 9 tests：坐标/距离/朝向、s 轴一致、路线线、overview、来源 |
| `tests/entry-vista-e2e.mjs` | 55 checks 真机 e2e（boot→establishing→handoff→步行进门→总览→reset→vista=0） |
| `scripts/entry-vista-pixel-diff.mjs` | 路线线开/关截图 diff（sharp）→ `evidence/.../route-line-pixel-diff.json` |
| `docs/plans/PANORAMA-ENTRY-VISTA.md` | 本文 |
| `evidence/pano-entry-vista/` | e2e json、12 张 1280×800 截图、pixel diff、manifest |

**修改**

- `src/game/app.ts`（唯一改动的既有源码）：
  - 新增 imports / `EntryVistaPhase` 状态字段 / `entryVista*` 方法区（~340 行）；
  - `init()`：`entryVistaEnabled = entryVistaEnabledFor(zone.id, location.search)`；`input.yaw/pitch`、
    `PlayerController` 起点用 vista spawn；`initEntryVista()` 在 `initLandscape()` 后调用；
  - `begin()`：首次开始 → `entryVistaOpen('establishing')`（不立刻 pointer lock）；
  - `startForTest()`：跳过 establishing，直接门外步行（e2e 旧流程兼容）；
  - `frame()` 相机分派加 vista 分支；`fixedTick()` 在 vista 拥有相机时 freeze 胶囊；
  - `onKey()`：vista 期间 Enter/Space/Esc 处理；`L` = 全景路线（`O` 仍是景点总览）；
  - pointerlock 失锁 / `updateResumeTip` 增加 vista 守卫（不误暂停）；
  - `resetPlayer()`（R / fall）回门外 spawn；`teleportAtS/Point`、`tourEnterStation` 先关 vista；
  - `applyZoneCopy()`：mainline/panorama 标题文案（保留「D MAINLINE」「26 站」「设计级」等既有子串）；
  - `installApi()`：`entryVista()`、`entryVistaShow()`、`entryVistaHandoff()`、`entryVistaClose()`；
  - `dispose()`：销毁 overlay + route line。
- **未改**：world.v2 / world.v3 / route-stations / full-profile / 任何 collision / ground / gate 证据 /
  d-mainline content / panorama-e2e / d-mainline-e2e / package.json / 其他 e2e。

## 5. 验证

| 项 | 结果 | 证据 |
|---|---|---|
| `npx tsc --noEmit` | exit 0 | — |
| `node --experimental-strip-types --test tests/unit/entryVista.test.mjs` | **9/9 PASS** | stdout |
| `node tests/entry-vista-e2e.mjs`（隔离 e2e build / preview 4198） | **55/55 PASS** | `evidence/pano-entry-vista/entry-vista-e2e.json` |
| route line 像素开关 diff | **4897 px changed (0.48%)**，bbox [435,37,758,378] = 路线投影框 | `route-line-pixel-diff.json` |
| 全线路在屏（establishing 相机投影 496 采样） | **496/496 (100%) in view**，bbox [435,39,738,385] | e2e samples.routeScreenCoverage |
| `tests/d-mainline-e2e.mjs`（**未改**断言/脚本） | **450/450 PASS** | `evidence/pano-entry-vista/d-mainline-e2e-after-entry-vista.json` |
| `tests/pano-landscape-e2e.mjs`（sanity） | **44/44 PASS** | `evidence/pano-entry-vista/sanity-pano-landscape-e2e.json` |
| `tests/b6-camera-e2e.mjs`（sanity，plain `?zone=full`） | **11/11 PASS**（288 poses / 0 violations） | `evidence/pano-entry-vista/sanity-b6-camera-e2e.json` |
| `tests/pano-config-ui-e2e.mjs`（sanity） | **53/53 PASS** | `evidence/pano-entry-vista/sanity-pano-config-ui-e2e.json` |
| **app.ts sha256** | **b958037bab61a55e5fd3375b102916d200da47bb656fff77a791352dbeef9628** · 195,084 B | 冻结时（panorama-e2e PASS 后）；之后交 pano-avatar / c-audio-bus 再接 app.ts |
| world | contentHash **a55922c3543c803e**（未动）· world.v3 969,460 B / sha 53241ebe… | 与 pano-batch1 交接值一致 |
| `tests/panorama-e2e.mjs` | **522/522 PASS**（consoleErrors 0 / pageErrors 0） | `evidence/pano-entry-vista/panorama-e2e-after-entry-vista.json`（shots 在 `panorama-shots-after/`） |
| 步行实测 | W 28 s：z 240 → 175.92（进 正阳门 至院内），x 22.22，y 153.97，grounded，0 fall，s=0 | e2e walk.track / 07-09 截图 |
| reset | `reset()` → (30.32, 240) | e2e |
| `?vista=0` | enabled false，spawn 回到旧院内 (26.4, −5.29)，s≈1.0 | e2e optout |

关键 e2e 断言（完整 55 条见 json）：
- `boot.spawnAtGateVista` (30.32, 153.92, 240.0) · `boot.sAxisUnchangedAtZero` s=0 · `boot.gateDistance48m` 48.01 m · `boot.facingGateNorth` bearing 352.8°
- `establishing.cameraAtHeroVista` [46.62,216,369.07]→[8.15,160,64.49] fov 45 · `establishing.overviewSvg26Stations` (26/26 点) · `establishing.wholeRouteOnScreen` 496/496 · `establishing.routeLineVisible`（27 mesh / 25 光柱）
- `handoff.atGateSpawn` · `handoff.pointerLocked` · `handoff.firstPersonEye`（eye 1.62）· `handoff.fovRestored` 67.61°
- `walk.throughZhengyangmen` / `walk.insideDaimiao` / `walk.noFalls` / `walk.sAxisStillZero`
- `overview.opensWithL` / `overview.playerPositionFrozen` / `overview.escCloses` / `overview.escDoesNotPause`
- `hud.buttonOpensOverview` / `overview.closeButtonCloses` / `reset.returnsToGateSpawn` / `optout.oldSpawnRestored`
- `errors.console` = `errors.page` = `errors.api` = 0

复现：
```bash
cd openworld
node scripts/build-entry-vista.mjs             # regenerate data (already committed)
npx vite build --mode e2e --outDir .tmp/pano-entry-vista/e2e-dist --emptyOutDir
npx vite preview --host 127.0.0.1 --port 4198 --strictPort --outDir .tmp/pano-entry-vista/e2e-dist
# 另一个终端：
$env:OPENWORLD_URL='http://127.0.0.1:4198'; node tests/entry-vista-e2e.mjs
node scripts/entry-vista-pixel-diff.mjs
node --experimental-strip-types --test tests/unit/entryVista.test.mjs
```

## 6. 过程实测 / 取舍记录（可复现）

- 候选点（walk teleport + 真实截图，1280×800）：
  - (41.94, 332) 遥参亭南山门前中轴：画面是遥参亭「遥参亭」匾额/石狮/红墙，很好看；但 **W 走 7 步在
    (39.74, 314.57) 被遥参亭关闭的红门挡住** → 不能「走进正阳门」；且看不到泰山 → 弃用。
  - (85–100, 305–333) 东南角：能看到 遥参亭+城垣+远山，但 正阳门被遥参亭挡住，且不在中轴 → 弃用。
  - (30.32, 240) 岱庙坊前：看到 岱庙坊 → 正阳门 + 五凤楼 + 城垣，W 直行可穿过 岱庙坊/正阳门 → **采用**。
  - (24–55, 212–236) 门洞前 10–25 m：太近，只见门脸 → 不让「宏大」。
- 旧 s=0.5 spawn：在岱庙院内 tiankuang 前广场（26.4, −5.29），被本次默认 spawn 取代（`?vista=0` 可回）。
- 8 张候选/对比截图保存在 `.tmp/pano-entry-vista/probe*/sheet.png`（非交付证据）。
- 地球坐标对照：模型 正阳门 WGS84 (36.192932, 117.124796) vs OSM 岱庙景区南门 (36.192364, 117.125475)
  相差约 76 m —— OSM 那个 POI 是景区售票南门（遥参亭一线），不是 正阳门中券门；正阳门按模型 portal 定。
  gazetteer 岱庙点位 (36.194583, 117.125111) 距本模型 正阳门 ~186 m（同一院落尺度，可接受）。

## 7. 已知限制 / 未做

- 最初 3 帧为纯镜头（establishing），**不改变** 玩家胶囊/游戏状态（fixedTick early-return）；
  跳过 establishing 可用 `startForTest()` / `?vista=0`。
- establishing 站位仍用 legacy hero 机位（不是新拍的实景）；fov 放宽到 45° 后右侧被 overview 卡片覆盖的区域
  也在画面内（路线投影 bbox x≤738 < 卡片左缘 810，全线路不被卡片遮挡）。
- 步道从 spawn 到 正阳门 是「离开 guide 的自由走」（s 一直 =0）——符合 P2 B 去主路化（s<284 无 route ramp）。
  没有新增 nav 节点；`simulate()` 仍沿 guide，不覆盖这段（e2e 用真实 W 键走）。
- 遥参亭南山门仍是关闭碰撞（本次未改任何 collision/gate）；若以后开遥参亭门，可再把 vista 南移到 遥参亭前。
- 未改 gate 证据 / ledger；app.ts sha 从 49581c75… → **b958037b…**（task-110 冻结值）→ 需 pano-gate-rebind 在其后统一重绑（之后 pano-avatar / c-audio-bus 还会再改 app.ts）。
- evidence/pano-entry-vista 共 139 文件（12 张 shots + panorama 重跑 shots + sanity shots）→ `manifest.json` 有 bytes+sha256；app 冻结 sha 见 manifest.appSha256AtVistaFreeze（b958…）。
- 无 git 操作。
---

# W15 / task-124 — 开场体验：泰山序章 loading + 岱庙 landmark gate + 全线一览面板重设计

> 2026-12-20 · pano-entry-vista · 用户反馈：
> ① 初始加载动画不够宏观；岱庙模型没加载完就播 initial animation 不行——必须等岱庙 landmark 全 loaded 再 show；loading 阶段也要更宏观的泰山主题序章（不是空白/title）。
> ② 右上「整条线路」面板灰色单调没层次 → 重设计（深青墨 / 金 / 山绿，层次、阴影、玻璃、海拔剖面）。
> 本轮 **只改 entryVista / taishanPrologue / app.ts 小接线**；main.ts / styles.css 保持 pano-ui-copy 的 W14 版（未动）。

## W15.1 改动清单

| 文件 | 类型 | 说明 |
|---|---|---|
| `src/ui/taishanPrologue.ts` | **新增** | 泰山序章 loading 屏（自带 CSS，`mountTaishanPrologue()` 在 app.init 开头原地重建 #load-layer） |
| `src/ui/entryVistaOverlay.ts` | 改 | W15 全线一览面板：新 CSS + 重画 SVG（配色/卡片/图例/海拔剖面/站点配色），pano-ui-copy W14 文案原样保留 |
| `src/attractions/entryVista.ts` | 改 | `buildEntryVistaOverview().stationDots[]` 加 `chapter`（plan/elev 站点按四章配色） |
| `src/game/app.ts` | 改（小接线） | ① init 开头 `mountTaishanPrologue()`；② `setLoad` 里 `updateTaishanPrologue(fraction)`；③ `preloadPanoramaLandmark` 返回 promise + `awaitEntryVistaLandmarkGate()` + init 里 **ready 前 await gate**；④ `begin()` 安全网 await gate；⑤ `entryVistaOpen('establishing')` 记 `openedAt`；⑥ `entryVistaSnapshot().landmarkGate`；⑦ API `prologue()`；⑧ establishing drift 起点改小（保 LOD0） |
| `tests/entry-vista-e2e.mjs` | 改 | 新文案断言 + W15 prologue/gate/panel 断言；**55 → 72 checks** |
| `evidence/pano-entry-vista/` | 改 | W15 新 shots / w15 before-after / e2e json / pixel diff / manifest |

未改：world.v2/v3、route-stations、collision、full-profile、main.ts、styles.css、其他 e2e、package.json；no gate / no git。

## W15.2 ① 泰山序章 loading（`src/ui/taishanPrologue.ts`）

`app.init()` 第一行（`gameRoot.transition('loading')` 之后）调用 `mountTaishanPrologue()`：把 main.ts 里的静态 `#load-layer` 内容原地替换成**整屏泰山序章**（自带 `<style id="taishan-prologue-style">`，不依赖 styles.css）：

- 背景：深墨青→山绿的 dawn 渐变天幕 + 3 层手绘 SVG 山脊（远 #6f9aa0→#2c5055 / 中 #2f5f5c→#0e2c30 / 近 #123237→#030c0f）+ 日轮光晕（呼吸动画）+ 两道雾带 + 巨大「泰」字水印；
- 主文：《诗经·鲁颂·閟宫》**「泰山岩岩 / 鲁邦所詹」**（与 title 的「岱宗夫如何」区分，「不是 title」）；eyebrow「泰山序章 · 渐入佳境」；
- 天阶进度：`#load-chapter`（第一幕 山麓晨钟 … 第四幕 岱顶日出）+ `#load-percent` + **26 颗站点圆点**（`data-station-id`，随进度点亮，当前站最大带光晕）+ 4 个地标标签（岱庙 / 中天门 / 南天门 / 日观峰）+ 章节叙事句 + `#load-phase`/`#load-detail` + 金绿渐变进度条 `#load-bar-inner` + 页脚「26 站 · 9.887 km · 154 → 1534 m」；
- 保留原 ids（`#load-phase/#load-detail/#load-percent/#load-bar-inner`）→ `setLoad()` 全部照旧；`setLoad()` 追加 `updateTaishanPrologue(fraction)` 驱动 26 点/章节/叙事；
- z-index 60（盖住 loading 期间的 `#audio-guide-fab` / subtitle 等）；`prefers-reduced-motion` 关闭动画。

**Before**：旧 loading 只有一个居中的 `.load-card` 文字卡（「岱宗夫如何」+ 2px 进度条）。
**After**：见 `evidence/pano-entry-vista/shots/00-loading-prologue.png`（第一幕 10% 时）与 `w15/after-loading-prologue.png`。
## W15.3 ② 岱庙 landmark gate（必须全 loaded 再 show）

- `init()` 顺序：`initPanorama`（建 LandmarkRuntime）→ `initAvatar` → `initLandscape` → `initEntryVista` → **`await awaitEntryVistaLandmarkGate()`** → 才 `readyAt / ready=true / transition('title')`。
- gate 条件：`landmarkRuntime.loadAttraction(daimiao)` 完成，且 `view.status === 'ready' && lod0.state==='ready' && lod1.state==='ready'`（ready 时 `loadedTriangles = 203,191` = LOD0 198,135 + LOD1 5,056）。
- 等待期间 `setLoad('岱庙入景 · 重檐入画…', 0.985)` → 天阶 99% 停在该句（e2e 延迟测试实测看到此句）。
- `begin()` 安全网：若 gate 尚不 ready（异常路径）→ 显示 `#load-layer` + 该句 → `await` gate → 隐藏 → 再 `entryVistaOpen('establishing')`；**不会在未 loaded 时播 establishing**。
- `entryVista().landmarkGate`（debug）：`{ required, ready, status, lod0, lod1, loadedAt, loadedTriangles, readyAt, openedAt, waitedMs, error }`；`openedAt` 在 establishing 打开时记 → `openedAt >= readyAt`。
- **LOD0 漂移修复**：W15 前 establishing 的 drift 起点 = hero + (8,24,46) → 距 daimiao anchor 427.4 m > 400 m（daimiao LOD0 override 阈值）→ 前 ~2.5 s 走的是 **LOD1 低模（灰白）**。改为 hero + **(4,14,5)**（385.1 m 起 → 377.1 m 止）+ fov +0.07 rad，始终在 396 m 滞回线内 → **establishing 第一帧起 daimiao.activeLod === 'lod0'**（e2e `establishing.landmarkLod0FromFirstFrame`: activeLod lod0, distanceM 384.945）。
- 对比 before：之前 preload 在 ready 之后异步发生 → 点开始可能 landmark not ready 就播 establishing（且 drift 起点在 LOD1 半径）；现在 ready 时 gate 已过、相机在 LOD0 半径内。
## W15.4 ③ 「泰山御道 · 全线一览」面板重设计（`entryVistaOverlay.ts`）

保留 pano-ui-copy W14 文案/ids：**望岳之门** / **启程 · 走进正阳门** / **御道鸟瞰** / **泰山御道 · 全线一览** / #ev-* 全部 DOM contract。

- 面板：16px 圆角深墨青玻璃卡 → `radial gold glow + radial 山绿 glow + linear-gradient #0e282b→#051216`、`backdrop-filter: blur(20px) saturate(1.25)`、4 层阴影 + 内高光、顶部金色 hairline + 左侧金线；
- 头部：eyebrow「— 泰山御道 · 全线一览」/ serif 标题 **岱庙 → 日观峰** +「二十六站 · 9.887 km · 一程山水，一程故事」/ 右侧金框徽章「154 → 1534 · 拔升 1380 m」；
- **4 格数据条**：全程 9.887 km / 爬升 +1380 m / 站点 26 站 / 章回 4 章；
- **山行略图** 内卡：地形等高装饰线 + glow 路线 + 26 个**四章配色**站点（山麓晨钟 #d9b36c · 红门松石 #7fae88 · 云梯天险 #eba949 · 岱顶日出 #f5e2b8）、岱庙起点环/日观峰终点、地名小注；
- **海拔剖面** 内卡：金→山绿渐变面积 + 渐变描边 + 云海日出光晕 + 4 条海拔网格 154/843/1416/1534 + 里程碑（岱庙起点 154 / 中天门 843 / 南天门 1416）+ 两端公里标；
- 底部 **四章图例**（带色点）+ footer；左上文案加 **渐变 scrim**（亮天际线下可读）；`entry-vista-active` 时额外隐藏 **#audio-guide-subtitle**（之前 W14 只在 hidden 列表里放了 fab，字幕条盖住按钮）；`.ev-top` max-width 650 避免副题换行；南天门标注左移 22px 避开 1534 网格字。
- 3D 御道线/光柱沿用（金色，与面板配色一致）。

Before/after 对照：`evidence/pano-entry-vista/w15/before-establishing-panel.png`（旧灰底面板 + audio subtitle 遮挡）→ `w15/after-establishing-panel.png`（= shots/03-establishing-settled.png）。干净无 UI：shots/04-establishing-clean.png。
## W15.5 验证（隔离 e2e build · .tmp/pano-entry-vista-w15/e2e-dist · preview 4206）

| 项 | 结果 |
|---|---|
| `npx tsc --noEmit` | exit 0 |
| `tests/unit/entryVista.test.mjs` | **9/9 PASS** |
| `tests/entry-vista-e2e.mjs` | **72/72 PASS**（55 → 72 checks；新增 prologue 4 · gate 7 · panel design · early LOD0 · delayed gate 4） |
| route-line pixel diff（新 shots 03 vs 05） | 4724 px / 0.46%，bbox [435,37,758,378] PASS |
| `tests/d-mainline-e2e.mjs` | **450/450 PASS**（w15/d-mainline-e2e-w15.json） |
| `tests/pano-single-route-e2e.mjs` | **25/25 PASS**（w15/pano-single-route-e2e-w15.json） |
| `tests/panorama-e2e.mjs` | 513/523 — 10 个 FAIL 全在 `g.*`（ground terrace 走测，与本 W15 无关：boot/overview/mainline/batch1/batch2/final 全 PASS）；见 w15/panorama-e2e-w15.json。**非 W15 引入**（未改 collision/ground；留给 pano-site25-fix / gate-rebind 复核） |

- **W15 验证 build 的 app.ts sha256 = `3eab9a9f73e6ad5316dbc3d6fac2259d0051f9c8c38db372cc42fdf2d4fbae7c`（21:12:55，含 pano-ui-copy 最后的 plainUiCopy 字符串 patch；72/72 entry-vista + 450/450 d-mainline + 25/25 single-route 即此 build）。之后 21:18:29 其他 agent 又改 app.ts → `6daa8f5e…`（W15 代码未受影响，grep 核对）；**gate-rebind 请按最终 app sha amend**。
- W15 freeze 文件 sha256（前 16）：entryVista.ts `09965c4e…` · entryVistaOverlay.ts `a09f33d7…` · taishanPrologue.ts `fd677cc7…` · tests/entry-vista-e2e.mjs `697725de…`；实时见 `evidence/pano-entry-vista/manifest.json`（appSha256AtW15VerifiedBuild / appSha256AtManifestTime）。

关键 W15 断言（完整见 entry-vista-e2e.json）：
- **prologue**: `prologue.mounted` steps 26 / ridges 3 / visible；`prologue.taishanTheme` title「泰山岩岩鲁邦所詹」+ chapter「第一幕 · 山麓晨钟」+ narrative；`prologue.notTitleOrBlank` start-layer is-hidden、phase + percent 有值；`prologue.completedAtReady` onSteps 26 →「第四幕 · 岱顶日出」。
- **gate**: `gate.landmarkFullyLoadedBeforeReady`（ready/status/lod0/lod1 all ready, loadedTriangles 203191）；`gate.loadedAtBeforeReadyAt`（loadedAt == timeOrigin+readyAt）；`gate.notOpenedBeforeStart` openedAt null；`gate.landmarkStationReady` (meshes 255, activeLod lod0)；`gate.openedAfterLandmarkReady` openedAt 8732.9 ≥ readyAt 7265.9；`establishing.landmarkLod0FromFirstFrame`（activeLod lod0, 384.945 m）。
- **delayed gate**（page.route 把 `landmarks/daimiao/lod0.glb` 延迟 2500 ms）：`gate.delayHoldsOnDaimiaoDuringLoad` 看到 **「岱庙入景 · 重檐入画…」** + load-layer 可见 + start-layer is-hidden + ready=false（5.86s）；ready 延后到 9.54s；`gate.delayedLandmarkFullyReady` ready true/openedAt null；`gate.delayedEstablishingAfterLoad` openedAt 10435.9 ≥ readyAt 9240。
- **panel**: `establishing.w15PanelDesign`（4 stats、4 legend、4 章色、backdropFilter blur、boxShadow、gradient bg、radius 16px）；`establishing.overviewSvg26Stations` 26/26 dots、4 chapters、planD 5851、elevD 6083；`establishing.titleCopy` 望岳之门；`establishing.primaryButton` 启程 · 走进正阳门；`boot.hudOverviewButton` 御道鸟瞰；`establishing.overviewCopy` 26 站 / 9.887 km / 154 / 1534 / 48 m / 36.192932。

复现（W15）：
```bash
cd openworld
npx vite build --mode e2e --outDir .tmp/pano-entry-vista-w15/e2e-dist --emptyOutDir
npx vite preview --host 127.0.0.1 --port 4206 --strictPort --outDir .tmp/pano-entry-vista-w15/e2e-dist --bypass-lock
$env:OPENWORLD_URL='http://127.0.0.1:4206'; node tests/entry-vista-e2e.mjs
node scripts/entry-vista-pixel-diff.mjs
```

## W15.6 备注 / 限制

- 序章是纯 DOM/SVG（无新贴图/GLB 资源）；`mountTaishanPrologue()` 覆盖 main.ts 的旧 `#load-layer` 静态块（旧块保留作无 JS 回退）；`#fatal-layer .load-card` 不受影响。
- 新增 gate 使 mainline / panorama 首屏 ready 前多等 landmark 载入（实测 waitedMs ~640–760 ms 本地；慢网更久 → 序章 99%「岱庙入景」等候）。
- W15 途中曾因 drain 起点 427 m 触发 LOD1（见 W15.3 LOD0 漂移修复）；修后 `establishing.landmarkLod0FromFirstFrame` 通过。
- `tests/panorama-e2e.mjs` 由 pano-ui-copy 改了文案断言（line 166 document bug 已由其修，start.hudChromeVisible 新增）；W15 只读了它没有改它。
- W15 没改 `tests/pano-w14-ui-capture.mjs`（pano-ui-copy 自行把 wait 放宽到 180s）。
- 仍无 git；无 gate/ledger 更改。
## W15.7 W15-fix（2026-12-20 21:20）用户反馈：点击「启程 · 走进正阳门」要停留在正阳门前，不要进岱庙里面

- **根因**：mainline entry-vista 载入时 initGameplay 用 loadActiveSave() 的 saved.state.s 调 restorePlayerAtS → 若上次存档在岱庙内（实测 s=120.66, x=6.89, z=-116.28），reload → 开始 → establishing → 点「启程」后 handoff 的 camera/player 回到该存档点（岱庙院内），不是正阳门外。
- **修复**：entryVistaEnabled && mainlineRequested 时跳过 restorePlayerAtS(saved.state.s)（stamps / quests / codex / flags 仍经 savedState 正常恢复）；begin() 开 establishing 前若 Math.abs(lastS) > 0.001 则 resetPlayer(false) 兜底。title screen 回到望岳之门 vista（s=0, x=30.32, z=240）。
- **e2e 新增 5 checks（entry-vista 72 → 77）**：save.ready / save.seededInsideDaimiao（teleportAtS(120) 在岱庙内）→ gameplaySave → reload → save.reloadReturnsToGateVista（s=0 / x=30.32 / z=240 / title）→ save.gameplayProgressStillRestored → 开始→establishing→启程 → save.qichengStaysAtZhengyangmenFront（s=0, grounded, playing, phase off）。截图 shots/13-after-save-qicheng-gate-front.png。
- **回归**：entry-vista 77/77；d-mainline 450/450（含 reload 段）。验证 build：app 7fa4cf3d…（W17 同版）、world 0fec749e（当时快照）。
