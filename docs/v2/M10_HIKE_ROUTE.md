# M10 · #/hike 站内路线：到景点沿景点自己的路线走，不再穿墙

2026-12-19 · task-47（tour-ui）· 依赖 M9 的 hike 页面与 world-builder/grand-world 的 warp/hike 双地形。

## 1. 问题与目标

用户反馈：`#/hike` 一直沿泰山全局中心线走，到景点时直接穿模（如红门宫整面墙、碧霞祠屋顶/香亭、天街商铺/题刻、岱庙内部）。目标：到 26 站时从全局线切到「景点自己的路线」——穿门 → 院落 → 殿/景 → 回到 trail；不破坏速度、UI、26 站和 M9 已有功能。

## 2. 已实施：站内路线数据 + 切换（4 个最严重站）

新增 **`public/v2/world/hike-route.json`**：每条站内路线 = 中心线距离窗口 `[dIn, dOut]` + **世界 xz 折线**（首尾与 `centerline`/`trail` 在窗口两端衔接）。`#/hike` 载入后，`HikeWorld.sampleAtWorld(d)` 在窗口内按行进比例 p 沿折线走，**窗口外照旧走 trail/中心线**；高度仍取 `centerline.sample(d).y` + 融合地形 eye clearance；HUD 显示「站内路线 · 标签」。

| 站 | 窗口 (m) | 路线（world xz 折线来源） |
|---|---|---|
| **岱庙** | `dIn 0 → dOut 280` | 遥参亭(门外起步)→遥参亭→岱庙坊→正阳门→配天门→仁安门→天贶殿→后寝宫→厚载门→东侧出（接中心线 280m）。点位来自 **layout.portals**（全部中轴门洞，yaw 7.2° + anchor 0,0 变换；与 manifest 相机 target 一致）。从起点改为遥参亭外 8m 起步，避免从殿内开始。 |
| **红门宫** | `dIn 1825 → dOut 1935` | 一天门→孔子登临处→天阶坊→红门拱洞→西院三山门→元君殿→西院三山门→红门拱洞→接中心线 1935m。来自 **layout.portals**（7 个 portal 里选中轴+西院序列，anchor -259.45,-1780.47，yaw0）。 |
| **碧霞祠** | `dIn 9600 → dOut 9829` | 中心线 9600 → 大山门前 → 大山门(山门 target) → 香亭/御碑亭前 → 铜瓦大殿 → 原路折返 → 回到中心线 9829（`centerline(9829)≈(-1883.5,-6785.1)`；原来窗口 9600–9724 时 stop.distM=9653.6 正好落在殿内，现窗口把 stop 落在山门—香亭前院）。点位取 **camerasWorld：shanmen / courtyard / hall targets**（axis x=-1938）。 |
| **天街** | `dIn 9200 → dOut 9340` | 中心线 9200 → 天街坊(fang target -2168,-6734) → hero target(-2156,-6736) → 街心 street target(-2116,-6737) → 南侧下行(-2114,-6760) → 接中心线 9340。点位取 **camerasWorld targets**；由原来的「穿商铺墙」变为沿街面走。 |

- 路线长度与中心线窗口长度无关（按 p 线性映射沿折线弧长），所以进入景点会自动放慢（如碧霞祠 229m 窗口走 ~207m 路线，倍率 0.9；岱庙 280m 窗口走 ~560m 轴线，明显慢下来细看）。
- **窗口切换连续**：折线首/尾点就是对应中心线（trail）点（除岱庙起点外）；窗口边界处位置连续，只有切线由折线变为 trail，已实测穿越。
- 无碰撞是既定设计（可穿门洞），但路线沿门洞/中轴/街面，画面不再对着墙/屋面内部。
- 其它 22 站：**回退原 trail 中心线**（路线表里没有就 sampleAt）。**未改 world-builder 地形/warp 文件**。

## 3. 验证（2026-12-19，dev 4174，post-hike dual-terrain）

- `npx tsc --noEmit` 0；`npm run build` 0；`npm run validate:batch` 472/0。
- 4 站窗口进出（滑杆设 `dIn+5` → 按 W 1s → 设 `dOut+5`）：
  - 岱庙 5→29（24m，W 1s）→ 285：`route` true→true→false，h2 岱庙→岱宗坊。
  - 红门宫 1830→1852（22m）→ 1940：route true→false，h2 一天门→万仙楼。
  - 碧霞祠 9605→9611（LOD0 加载中帧率低，只 6m）→ 9835：route true→false，h2 碧霞祠→唐摩崖。
  - 天街 9205→9229（24m）→ 9345：route true→false，h2 天街→碧霞祠。
  - console/pageerror 0。
- 截图（1440×900，`#/hike?stop=...` / `#/hike`，等 LOD 6–7.8s 后）：
  - **改前**（`m10-hike-before-*`）：红门宫整屏暗红墙；碧霞祠在屋面/檐下；天街在墙与题刻里面。
  - **改后**（`m10-hike-route-*`）：岱庙=遥参亭石坊+院内大殿；红门宫=红墙院落+古树（不再贴墙）；碧霞祠=完整殿宇山门/屋顶（在院中，不再在殿内）；天街=街肆+石栏+题刻（不在墙里）。
- 代表站初测（改前）：`yunbuqiao` 沿 trail 望向桥/瀑布、`duisongshan` 沿 trail 远望松海、`shibapan` 用 M9 的 trail-hike 十八盘（已对齐）、`nantianmen` 门洞拱内——未见墙内穿模，暂留中心线；`zhongtianmen` 视角贴近石坊石柱（待排期）。
- 快捷方式/UI 未改：W/↑、S/↓、Shift、A/D、拖拽、V 俯瞰、滑杆、26 站列表、`?stop=` 深链全部可用；HUD 新增「站内路线 · …」标签。

## 4. 未完成 / 全 26 站计划（时间优先）

**已做 4 站**（改前截图确认是最严重的墙内/屋顶内/匾额内 clip）：岱庙、红门宫、碧霞祠、天街。

**剩余 22 站按优先级（建议）**：
1. **P0（明显贴/穿结构）**：中天门（路径贴石坊柱，需从广场侧绕过石坊/慈恩亭）、南天门（结束点在门洞内；可做 门洞→城台→回望 环线）、升仙坊/十八盘（沿用 trail-hike；可补 升仙坊门洞点）、望人松/五大夫松（路边位置，检查是否贴树/石）。
2. **P1（需绕景点一圈而非只走边线）**：云步桥（桥面/瀑布）、对松山（松林/对松亭）、壶天阁、回马岭、万仙楼、斗母宫、经石峪、快活三里、朝阳洞、唐摩崖、五岳独尊、玉皇顶、日观峰、孔子登临处等——多数看不到明显墙内 clip，但「沿景点自己的路线」尚未作者化。
3. **做法**：每站按本文件同一 schema 加 `dIn/dOut + points`；优先使用 layout.portals / poi / camerasWorld targets / `bounds` 与 world-builder 的 exposure/Clearance 数据核验：route 点必须在 blended terrain 之上 ≥ eye；沿路至少每 2–4 m 采样贴地；用 7 个代表站键盘走查 + 截图验收。目前没有碰撞体，无法自动判「是否穿墙」；只能按 data/机位与截图人工复核。

## 5. 局限

- 路线为直线折线（逐点），不是平滑 spline；拐角处切线突变（视角跟随会一抖）。
- 点位来自 portal/camera target 的近似轴线，不代表实测可走地面；「大殿」点=hall target 在殿内，为穿殿式走法；台阶/门槛可能无高差（eye 高度来自 terrain+centerline）。
- 碧霞祠路线为原路折返（上香式）；会让 dOut 前重复同一段。
- 只在 4 个站启用；其它 22 站仍可能局部贴墙（未逐一截图确认）。下一步需要 world-builder 的 exposure + 碰撞/可行走数据来批量。
- `#/hike` 的 4 站窗口仅在 `window` 内生效，geographic distance 仍用原 centerline 值（HUD 的 km / elevation / 下一站不变）。

## 6. 文件

- 新：`public/v2/world/hike-route.json`
- 改：`src/v2/hike/HikeWorld.tsx`（`HikeRoute` 类型、routeTables、`sampleAtWorld`；`sampleAt` 仍为 trail fallback）、`src/pages/HikePage.tsx`（`routeState`/ready gate/`localRoute` HUD 标签）、`src/styles/hike.css`（`.hike-hud__route`）
- 新截图：`docs/v2/screenshots/m10-hike-route-{daimiao,hongmengong,bixiaci,tianjie}.png`；`m10-hike-before-{hongmengong,bixiaci,tianjie}.png`
- 文档：`docs/v2/M10_HIKE_ROUTE.md`


## 7. M10 terrain rebuild（10:31）后复查 + P0 扩站（10:39–10:59）

### 7.1 灯塔相机 3 个 unsafe 替换（worldCinema.ts FULL_OVERRIDES，139 镜计数不变）
terrain rebuild 后 lead 7s 稳定 sweep 报的 3 个问题机位，已用同站安全机位替换（每站 5 镜仍 5 镜；该站只有 5 个 camerasWorld 机位，坏机位无处可换 → 复用同站安全机位）：
- **chaoyangdong shot 05 `interior`**（blank green terrain）→ `hero` 回望（看万丈碑/崖壁/石阶，已截图确认，不空）。
- **wuyueduzun shot 04 `group`**（bush filling screen）→ 序列改为 aerial→hero→detail→clouds→aerial（shot 04=clouds 远眺, shot 05=aerial 回望）；shot 05 截图确认 aerial 俯瞰岩群正常。
- **duisongshan shot 04 `pines`**（pines dropped 后空）→ 序列改为 overlook→hero→hero_valley→inscriptions→hero；shot 05=hero 截图确认是山坡+林木+步道（不空，不贴灌木）；shot 04=inscriptions=「悬崖」石刻（原 pines 位置）。
- 这 3 站不在 25 镜精华里，essence/全山计数不变：full 139 / essence 25。
- 截图：`m10-camfix-{chaoyangdong,wuyueduzun,duisongshan}-shot5.png`。**没有重跑全 139 的 7s 截图 sweep**（20min timebox），仅核对这 3 站替换帧 + lead 已报清单；其余工位未改。

### 7.2 hike 站内路线扩 5 站尝试 → 保留 3 站（总 7 站）
新增并试拍：`zhongtianmen` d6241–6311（石坊→慈恩亭→索道站前；截图：左红墙+右侧景，可接受但一半红墙）、`yunbuqiao` d7321–7391（桥面→酌泉亭→飞瀑；截图：山溪/石桥/白 trail，可接受）、`duisongshan` d8003–8115（松林→崖刻→双峰；截图：崖刻「绝壁」+松林+步道，明显更好）。
- `huimaling` d5744–5800（石坊折返）和 `nantianmen` d8820–8932 试拍后**比原中心线更差**（回马岭镜头对山坡；南天门变成红墙近景），已从 hike-route.json **撤回** → 这两站回到 centerline 兜底。待有 portal/ground 数据再作者化。
- 启用站：daimiao, hongmengong, bixiaci, tianjie（M10 初版）+ zhongtianmen, yunbuqiao, duisongshan = **7/26**；剩 19 站 centerline。
- 截图：`m10-hike-route-{zhongtianmen,yunbuqiao,duisongshan}.png`。
- 状态：tsc 0 / build 0 / validate:batch 472/0。


### 7.3 全 139 + 25 镜 sweep（terrain rebuild 10:31 之后，20min timebox）
- 方法：`#/tour?mode=full` 逐 26 站，逐镜中点 `range.fill` → 等 800ms → 截 `.tour-player__stage`（共 139 张）+ 每张 160×90 像素统计（mean/std/green/dark）→ `.tmp/terrain3-sweep-all.json`；essence 25 张另扫（`.tmp/terrain3-sweep-essence.json`）。全程 0 console error；full 139 / essence 25 计数不变。
- 低方差/高绿名单人工看 contact sheet（`docs/v2/screenshots/m10-sweep-suspects.png`、`-essence.png`）：
  - **chaoyangdong shot 04 `cave_front` 也是 blank green**（比 lead 报的 shot05 多一镜）→ 已改为 `stele` 细看；shot 03 hero, shot04 stele, shot05 hero 都是万丈碑崖壁（`m10-camfix-chaoyangdong-shot4.png` 已确认）。**最终 chaoyangdong 序列**：overview→stele→hero→stele→hero（5 镜）。
  - **duisongshan** 5 镜（除 #3 inscriptions 有「绝壁」崖刻+步道外）仍是稀疏草坡+幼树（pines 被 drop 的后果）——非空白，但整站偏空；等 world-builder reground pines。当前序列 overlook→hero→hero_valley→inscriptions→hero；**没有更安全的机位可换**（同站 5 机位全部扫过）。
  - **jingshiyu #1–3** 是大片石坪/裸地（非空白，有树/围栏/亭子）；lead 未报，暂留；如要改需换镜头/补模型。
  - wangrensong 0–4 草坡+树石（树还在，非空）；其余低方差多为室内（interior/dark）或正常建筑近景，已看 sheet 确认。
- 除上述外**未改其它镜头**；没有对未报问题的机位做主观替换。
- 任务时间盒内完成；hike 启用 7/26 站（daimiao, hongmengong, bixiaci, tianjie, zhongtianmen, yunbuqiao, duisongshan），huimaling/nantianmen 试拍更差已回退 centerline。


## 8. task-48 / M10 goal round 1：19 余站审计 + 新增 7 条站内路线（14/26）

### 8.1 19 余站 baseline 审计（`#/hike?stop=…`，6s 截图；before sheet: `m10r2-before-sheet.png`）
- **真·穿模（已修）**：guandimiao（整屏黑/灰 = 墙内）、doumugong（石墙占满左 75%）、jingshiyu（石顶岩板压顶 = 岩石内）、chaoyangdong（模糊树叶/结构内）、wudafusong（岩板压顶/大灰地）、wanxianlou（门洞内，居中后略好）。
- **已可接受，保 centerline**：daizongfang（松林御道）、hutian→已加路线；huimaling（山坡小径；此前试作路线更差已回退）、kuaihuosanli（步道）、wangrensong（松石）、shengxianfang（仰看升仙坊）、nantianmen（门洞拱券内）、shibapan（trail-hike 石阶）、tangmoya（题刻岩壁）、wuyueduzun（题刻+树）、yuhuangding（院内红墙/庭院）、riguanfeng（拱北石）。
- **yitianmen** 位于 hongmengong 站内 window（1825–1935）内，已经走红门宫站内路线（无需另设）；它 own camerasWorld 只有 archways。
- 试作 **yuhuangding** d10093–10143（approach→gate→courtyard）：截图变成整屏红墙 → **已撤回**，回 centerline。**huimaling/nantianmen** 上轮已回退。
- 试作 **hutian** 5540–5592 通过（壶天阁匾额/门洞近景，可接受，保留）。

### 8.2 新增 7 条（总 14/26）
均写入 `public/v2/world/hike-route.json`，沿用既有 `sampleAtWorld`（窗内折线/窗外 trail，HUD 站内路线标签）：

| stop | dIn→dOut | label / 点位 |
|---|---|---|
| guandimiao | 1596→1708 | 关帝庙：山门(-216,-1553)→前院(-212,-1558)→大殿(-212,-1575)→后院(-212,-1587)（cameras gate/hero/courtyard targets） |
| doumugong | 3140→3223 | 斗母宫：前院(-756,-2909)→detail(-751,-2911)→hero target(-745,-2914)→北院(-729,-2953)（cameras） |
| jingshiyu | 3731→3871 | 经石峪：approach(-632,-3339)→pavilion(-644,-3355)→pavilion target(-651,-3367)→回环接中心线（避开原 centerline 顶端岩板下） |
| chaoyangdong | 7591→7647 | 朝阳洞：hero pos(-1756,-5720)→cave_front pos(-1757,-5733)→洞口 target(-1757,-5741)→(-1745,-5750)→原线（不再进洞内/模糊） |
| wudafusong | 7390→7440 | 五大夫松：hero pos(-1610,-5691)→gate(-1622,-5698)→pines pos(-1613,-5703)→hero target(-1624,-5710)→hall(-1625,-5717)（出岩板下，见殿+松） |
| wanxianlou | 2249→2347 | 万仙楼：hero pos(-391,-2121)→detail(-399,-2131)→拱门 target(-400,-2144)→north(-401,-2165)（居中穿门） |
| hutian | 5540→5592 | 壶天阁：hero pos(-1400,-4372)→detail(-1400,-4385)→target(-1401,-4395)→yuanjun pos(-1398,-4401)→target(-1399,-4410) |

### 8.3 每站验证（W 窗口进/出 + 7s 截图）
- W 测试（slider 到 dIn+5 → 按 W 1s → 设 dOut+5）：guandimiao 1600→1611→1715；doumugong 3145→3165→3230；jingshiyu 3735→3758→3875；chaoyangdong 7595→7611→7650；wudafusong 7395→7419→7445；wanxianlou 2255→2279→2350；hutian 5545→5566→5595。全部 route true→true→false，console 0。
- 每站 `#/hike?stop=` ready 后等 7000ms 截图（LOD0 settle），见 `m10r2-route-*.png` 与 `m10r2-after-sheet.png`；before 对照 `m10r2-before-sheet.png`。
- 未改 tour/cinema/camera；139 full / 25 essence 不受影响（本轮只改 hike-route.json + docs/screens）。
- 当前启用 14/26：daimiao, hongmengong, bixiaci, tianjie, zhongtianmen, yunbuqiao, duisongshan, guandimiao, doumugong, jingshiyu, chaoyangdong, wudafusong, wanxianlou, hutian。余 12 站 centerline（含 yitianmen，已落在 hongmengong window 内）：daizongfang, huimaling, kuaihuosanli, wangrensong, shengxianfang, nantianmen, shibapan, tangmoya, wuyueduzun, yuhuangding, riguanfeng (+yitianmen)。
- 未完成/风险：弯路点仍为手工折线、无碰撞/高度数据；doumugong/guandimiao 路径里部分点贴近墙面但截图在院/门外；wanxianlou 仍为门洞近景；尚未做全 26 自动 coverage（只验证新 7 站 + 保留旧 7 站不回归，旧 7 站本次未重跑截图）。
