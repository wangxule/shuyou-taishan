# W28 — 按 W23 新 full-profile 重烘 25 站 ground/terrace/shell + 悬空模型校正 + jingshiyu arrival 视角

> task-145 · owner pano-site25-fix · 2026-12-21 · **W28 final** · 未 gate 重绑 / 未 git / 未改 app

## 0. 最终哈希（W28 final，09:05Z 状态）

| 对象 | 值 |
|---|---|
| full-profile | `e73bd7d488dae4cc` (22,246 rows / 6,249 steps，**W28 未改**) |
| world contentHash | `ce981b251e6ba171`（W28 未改；08:52:39 W23 follow-up 由 `01b39b5b` 变来，见 §1.4） |
| world.v3 sha16 | `cab85948f85003e2`（1,043,803 B） |
| world.v2 sha16 | `6139c33577c0fdd8` |
| attractionsHash | `33740da972f85b4d` |
| attractions.json sha16 | `53dabbf6cbb8a59b` |
| landmark-inventory sha16 | `f4565346822aea64` |

W28 过程中的 attractionsHash 演进：`9298606e`（ground/shell 重烘）→ `6b8e2bc6`（wangrensong/wuyueduzun 模型上移）→ `bb826a52`（jingshiyu arrival 视角）→ `33740da9`（budget lodBytes 对齐后 final）。world.v3 对应 `50fc4710` → `8140f3f3` → `c9a52a53` → `702b8f8e` → `cab85948`。contentHash 全程 `ce981b25` 不变。

## 1. 背景与根因

### 1.1 W23 改了 full-profile y（6249 阶）→ 25 站 ground terrace 全部是旧 y
- W23 (task-141) 把 22,246 行 profile 的 y 重排为 6,249 阶阶梯；**只重烘了 zhongtianmen** 的 ground terrace，其余 24 站 ground 仍是 15:xx 的旧 y。
- 量测（`evidence/pano-w28/ground-staleness-before.json`，对 ground trimesh 在 route 中心采样）：**9,655 行 |ground−route|>1 m，worst −47.07 m @wangrensong s7196.7**；yitianmen −8.0 / jingshiyu −28.5 / kuaihuosanli −30.5 / yunbuqiao −26.4 / wangrensong −47.1 / duisongshan −14.2 / bixiaci −13.6 / wuyueduzun −21.3 …（= W9 看到的 terrain −13.8…−47 m）。
- W23 的 y 抬升还使 **stationAnchor.y 变了 11 站**（wangrensong +43.19、chaoyangdong +21.44、jingshiyu +15.18、bixiaci +2.0、duisongshan +0.26…），但 `anchor`/`bounds`/LOD0 未动。

### 1.2 两个模型悬空（stationAnchor 在模型 bounds 之外）
- 扫 25 站：只有 **wangrensong**（stationAnchor 968.2 vs bounds 909.2–939.3 → gap 28.9 m）与 **wuyueduzun**（1532.7 vs 1479.6–1519.0 → gap 13.7 m）的 stationAnchor.y 落在模型 bounds 之外（wuyueduzun 的 gap 是 W23 前就有的；W23 前没暴露）。
- 其余 stationAnchor.y 变化站（jingshiyu+15.18 / chaoyangdong+21.44 / duisongshan / yunbuqiao / tianjie / …）**bounds 都覆盖 stationAnchor，不动**。

### 1.3 jingshiyu arrival 视角被新地形埋住
- W23 stationAnchor +15.18 → 新 ground/terrain 抬升；W9 terrain 在 jingshiyu arrival 机位处 478.3 m，legacy valley 机位 y=466 → **埋 12.3 m**（W9 diag：全 25 站 views 唯一被埋的一处）。

### 1.4 08:52:39 的 contentHash `01b39b5b → ce981b25` 来源（lead 要求确认）
- **不是 W28**：W23 owner（pano-stair-research）在 08:52 做 W23 follow-up —— 修 `build-w23-man18-arc` 的 cross-gap riser 问题 → 重新生成 40 个 w23stair chunk → 12 个 full-visual cell（w23-paving-*.glb）+ nav manifest 重绑 → contentHash 变 `ce981b251e6ba171`（`world.v2` 08:52:39 写；`route-stations` snapshot 08:52:49；`.tmp/pano-w23/postfix-sync.mjs` + `mirror-v3.mjs`；W23 owner 消息确认）。
- W28 的 sync 读的是已含该改动的 world.v3（保留其 top-level mirror），没有回退它。

## 2. W28 修改

### 2.1 25 站 ground terrace + boundary walls 重烘（`scripts/landmark-ground-collision.mjs --write`，W8_EXTEND_IDS=huimaling,kuaihuosanli,duisongshan）
- 25/25 站按 W23 profile 重算 h(x,z) 高度场 trimesh + boundary walls；3 站扩 rect 保持（huimaling 46×45 / kuaihuosanli 36×50 / duisongshan 49×42）。
- 修 generator 的严格校验：W8/W25 之后 doc 里 shell trimesh 总数已超 colliderProxy 的 4096 单 cell 预算 → 只对 **重生成的 ground+walls 子集**做 `validateColliderProxyDocument`（旧 shell 的预算/重复 tri 是 W8/W25 既有状态，与本任务无关）。
- **结果**：ground−route 从 worst −47.07 → **worst −2.90 m / max 0.00 m**（残差 = TASK-109 的 5 m corridor clamp：ground 永不高于 route）；|d|>1m 行 9,655→8,476（都是 clamp 正常值）。
- 证据：`evidence/pano-w28/ground-staleness-before.json`、`ground-staleness-after-ground.json`、`ground-report-w28.json`、`w28-ground-align-audit.json`。

### 2.2 25 站 structure shell + tree-trunk colliders 重对 y（`landmark-shell-collision.mjs --write`，W25 设置 CORRIDOR_R=2.4 / band −0.05 / bixiaci W19 特判）
- 重烘后：**136,510 shell tris（25 站）+ 516 trees**（+daimiao 既有 131,916 tris / 84 trees → 26 站审计合计 268,426 tris / 600 trees）。
- W28 初烘 shell 时 wangrensong / wuyueduzun 因模型悬空 → shell 0；模型上移后重跑：wangrensong 1,594 tris / 13 trees；wuyueduzun 4,901 tris / 4 trees。最终 **zeroShell=0**。
- 证据：`evidence/pano-w28/shell-report-w28-final.json` / `shell-rebake-final.log`。

### 2.3 wangrensong / wuyueduzun 模型 y 上移（`scripts/w28-shift-model-y.mjs --write`）
- Δ = stationAnchor.y − anchor.y：**wangrensong +48.20281**（anchor 920→968.20，bounds 957.36–987.47）；**wuyueduzun +21.6954**（anchor 1511→1532.70，bounds 1501.34–1540.72）。
- 平移对象：**lod0 / lod1 / hlod GLB 全部 POSITION y +Δ**（glTF-transform 读写，13 张贴图保留；新 sha 写回 lods；例：wangrensong lod0 5,819,848 B `109d8278…`；wuyueduzun lod0 6,353,600 B `fef51232…`）；`anchor.y/elevationM`、`bounds` y、`views`/`legacyViews` 的 position/lookAt y、`anchorDecision`/`anchorProvenance` 的 anchor 副本；`landmark-inventory` 的 anchor/placementAnchor baseElevationM + lod0 bboxWorld y；`budget.actual.lod*Bytes` 对齐。
- 未动：x/z/s/yaw、`boundsLocal`、`dimensionsM`、`prior` 记录、stationAnchor、navigation、W23 的 top-level。
- 结果：**25/25 站 stationAnchor 落在模型 bounds 内（0 outside）**；offset 后 GLB bbox == bounds（±0.02）。
- 证据：`evidence/pano-w28/w28-model-y-shift.json`（含每站 delta/old/new/bounds/lod sha）、`.tmp/pano-w28/backup-glb/`。

### 2.4 jingshiyu arrival 视角（`scripts/w28-fix-jingshiyu-arrival-view.mjs`）
- arrival.position.y **466 → 484（+18）**；同步 legacyViews.valley（同源机位）与 manifest；`w28TerrainFix` 字段记录。
- 结果：机位高于 terrain **5.7 m**；sightline 最坏 −7.8 m（无遮挡）；W9 `diag-occluded-views-w28` → **occluded views 0**（修前 jingshiyu arrival 12.3）。
- 证据：`evidence/pano-w28/w28-jingshiyu-view-fix.json`。

### 2.5 同步（`scripts/w28-sync-collision.mjs`）
- 只把 25 站 manifest 的 `collision` / `collisionSummary` / `budget` 抄回 attractions（**保留 W23 同步的 stationAnchor/navigation**）；重算 attractionsHash；更新 world.v3 attractions/attractionsHash；`panorama.sourceSha256/sourceBytes/inventorySha256`。
- world.v2 / contentHash 未动；full-profile 未动。

## 3. 验证

| 检查 | 结果 |
|---|---|
| validate-world v2 | PASS（3 routes / 80 cells） |
| validate-world v3 | PASS（26 attractions） |
| validate-panorama-gate | **33/33 PASS**（0 err / 1 warning license） |
| pwa-chapters --check | OK — worldHash ce981b25 |
| `audit-w28-ground-align.mjs` | PASS：groundAboveRoute=false，worst −2.90 ≥ −3.5，emptyGround 0 |
| `audit-w28-26-align.mjs` | PASS：26/26 stationAnchor in bounds，zeroShell 0，zeroGround 0 |
| `audit-w28-views-terrain.mjs` | PASS：50 primary views（arrival/hero）occluded 0（修前 jingshiyu arrival 12.3） |
| `tests/pano-w28-ground-align-e2e.mjs` | **108/108 PASS**（26 站：teleportAtS→ensureCoverage→grounded→30 tick 前进 moved≈0.97m→fall 0；collision 按 W24 lazy streaming 逐站 loaded） |
| validateAttractions | 0 errors（每次 sync 内存校验） |

## 4. 已知残留 / 警告（不阻塞 W28）

- **legacy views 仍被地形遮挡 5 个**（这些是历史机位，部分在 tourExtraViewIds 中）：hongmengong interior 1.1 / wanxianlou north 3.9 / kuaihuosanli cliff 11.0 / yunbuqiao waterfall 3.1 / yunbuqiao bridge_detail 2.4（`w28-views-terrain-audit.json`）。主视角（50 arrival/hero）0 遮挡。
- **4 个 primary view 的 lookAt 点低于当前 terrain**（sightline 被地形穿）：kuaihuosanli arrival 9.4 m、yunbuqiao arrival 5.3、yunbuqiao hero 4.7、tianjie hero 1.5 —— 相机不埋但目标点在 terrain 内，建议 W9/后续复查（未改）。
- **W9 terrain 需在 W28 model shift 后再烘一次**：terrain fusion 读 attraction bounds，而 wangrensong/wuyueduzun 的 bounds 在 09:00Z 上移了 +48.2 / +21.7（W9 08:59 那轮 rebake 用的是 shift 前 bounds）。已通知。
- **W11 pines / W18 street**：full-profile e73bd7d4 未变，已通知按此重烘/对齐。
- **W24/W25 physicalRoam**：landmark boundary walls 未在数据层打新标志；25 站 collision proxies 已有 `kind: 'landmark-boundary-wall'`（id 含 `:boundary:wall:`、semantic solid、layer 2）→ 加载侧按 kind 过滤即可（建议 W24/W25 在 physicalRoam 模式跳过）。
- **W22 site25-entries / waypoints / zhongtianmen courtyard**：W28 未重算（W23 后已失效过），需 W24/W22 后续处理。
- 未 gate 重绑、未 git、未改 app。

## 5. 复现命令

```
$env:W8_EXTEND_IDS='huimaling,kuaihuosanli,duisongshan'
node --experimental-strip-types scripts/landmark-ground-collision.mjs --write
node scripts/landmark-shell-collision.mjs --write
node scripts/w28-sync-collision.mjs
node scripts/w28-shift-model-y.mjs --write      # only wangrensong, wuyueduzun (stationAnchor outside bounds)
node scripts/landmark-shell-collision.mjs --write --id wangrensong
node scripts/landmark-shell-collision.mjs --write --id wuyueduzun
node scripts/w28-sync-collision.mjs
node scripts/w28-fix-jingshiyu-arrival-view.mjs
node scripts/audit-w28-ground-align.mjs && node scripts/audit-w28-26-align.mjs && node scripts/audit-w28-views-terrain.mjs
OPENWORLD_URL=http://127.0.0.1:4215 node tests/pano-w28-ground-align-e2e.mjs
```

（注：实际执行顺序里 model shift 在首轮 sync 之后、view fix 最后；脚本幂等性：shift 不可重复执行——按 anchor.y 与 stationAnchor 差判断会变成 0 于是 skip。）

## 6. 文件

- 新脚本：`scripts/w28-sync-collision.mjs`、`w28-shift-model-y.mjs`、`w28-fix-jingshiyu-arrival-view.mjs`、`audit-w28-ground-align.mjs`、`audit-w28-26-align.mjs`、`audit-w28-views-terrain.mjs`；`tests/pano-w28-ground-align-e2e.mjs`。
- 改：`scripts/landmark-ground-collision.mjs`（ground+walls 子集校验）。
- 数据：`public/data/landmarks/*/collision.json`(25)、`world-src/landmarks/*/manifest.json`(25+view)、`world-src/landmarks/{wangrensong,wuyueduzun}/{lod0,lod1,hlod}.glb`、`world-src/panorama/attractions.json`、`landmark-inventory.json`、`public/data/world.v3.json`。
- 证据：`evidence/pano-w28/`（README + audits + e2e + reports + logs）。
- 备份：`.tmp/pano-w28/backup/`（W28 前 world/attractions/inventory/manifests/collisions）、`.tmp/pano-w28/backup-glb/`（shift 前 lod0/1/hlod）。

*W28 · task-145 · pano-site25-fix · 2026-12-21 · world contentHash ce981b251e6ba171 · attractionsHash 33740da972f85b4d · 无 gate 重绑 / 无 git。*


## 7. 后记 — W23 owner courtyard-cut follow-up（09:07Z，W28 之后）

- W23 owner（pano-stair-research）修 `w23-paving-full-001` 的 courtyard cut（s 219.2→284.302，row 258）并重算 derived：**contentHash `ce981b25 → 2012082d530306d1`**、world.v2 → `d87b73c182da996c`、**world.v3 → `544f88cb75d8efe6`**、nav → `2a2dd164ab0c0dc1`、route-stations → `dffa7be938b97f7b`、pwa → `f58fad92c1a9086a`。**attractionsHash 仍 `33740da972f85b4d` 未变**（W28 的 wangrensong/wuyueduzun anchor/lod、jingshiyu arrival、25 站 ground/shell 全保留）。
- 复核（09:13Z）：validate-world v2/v3 PASS、panorama gate 33/33 PASS、pwa check OK（worldHash 2012082d）、audit-w28-26-align PASS（26/26 stationAnchor in bounds，zeroShell 0）。W28 的 attraction-level 证据（attractionsHash 33740da9）继续有效；涉及 world contentHash 的句子以 `2012082d` 为当前值。

## 8. 后记 — 中天门 s6012 仰视“岩板/天花板”问题（lead 裁决 A：接受，不改 ground）

**现象**：W11/W9 报中天门 s6012 仰视被一块“岩板”遮天（截图 `.tmp/w11/probe-w23/e1-zhongtian-6012.png`）。

**分析（W9 + W28 复核）**：
- `bench-zhongtianmen` 最高 **842.3 = ground 843.44 − 1.15**（W9 bench 定义）；该 843.44 来自 **nearest-centreline 落在 L 形转弯外侧腿**：本段 s6012 y 837.4 距该点 26.2 m，转弯后的下一段 s6051–6061 y 843.44 仅 6.6 m → hAt 取到后者，形成拐角内角的一个平台。
- underlying DEM 在该平台 **839.2**（bench 比自然 DEM 高 3.1 m）→ 从 s6012（眼高约 838.7）20 m 外仰视 842.3 → ~14° 仰角 → 像天花板。
- 不是 W28 重烘 bug：ground 是 W8 以来 25 站统一的 nearest-centreline 高度场（W28 只是按 W23 新 y 重算）；不是 rim；单把该处 ground 压低会让 s6051–6061 上段路周边地面低于路线 ~6 m（上段路悬空）。

**裁决（lead，09:2xZ）**：**A —— 接受该地形形状，不改 ground / 不改 world**（gate-rebind 正在最终重绑，不再动 world）。**W28 未做任何数据修改**（contentHash 2012082d / attractionsHash 33740da9 / world.v3 544f88cb 不变）。

**后续可选修法（B，未实施，留档）**：W9 侧 cut-only —— 对 “bench−DEM > 1.5 m 且距中心线 > 8 m” 的格，令 `bench = min(ground−1.15, DEM+0.5)`（或 bench hole → 使用 eroded DEM）；可见 terrain 842.3 → ~839.7，从 s6012 看基本为自然坡面，且仍满足 “terrain 不高于可行走 ground”（≤ ground−1.15）。备选 C（W28 ground 侧，代价更大、需全量 audit + W9 重烘）：对 “距中心线 >5 m 且 ground 比 underlying DEM 高 >1.5 m” 的格把 H 收到 DEM+0.3 → zhongtianmen 平台 843.44→~839.5；会影响其它站内角，需全量重跑。

**B 判据补充（W9，09:3xZ）**：原判据 `bench−DEM>1.5 且 nearest-centreline>8 m` 会漏（842.3 平台不少格 nearest 仅 6.6 m <8 m）；且全 20 个 bench 中 `bench−DEM>1.5` 有 6,253 格（其中 dist>8 m 3,842 格 / 18 站）→ 若不限 s 区间会动很多站。**未来若做 B，应只限 zhongtianmen 842.3 平台（s≈6045–6070 L 弯内侧）+ 逐格 bench−DEM>1.5**（W9 已写入 W9 doc 末尾 W28 后记；W9 已 FROZEN）。

**证据**：`.tmp/pano-w9/diag-ztm-bench-grid.mjs`、`diag-ztm-slope-profile.mjs`、`.tmp/w11/probe-w23/e1-zhongtian-6012.png`；W28 复核脚本 `.tmp/pano-w28/ztm-under-compare.mjs`、`ztm-slopecap-test.mjs`。
