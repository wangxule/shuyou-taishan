# W23 — 山路全线阶梯化（W10 core 6249 阶）+ W16 man18 视觉保留

> **2026-12-21 follow-up（单模型/重复渲染审计）**：用户反馈「原登山路和阶梯没重叠」→ 修 W23 man18 cross-gap riser bug + terrain 重烘（pano-terrain-fusion）；contentHash 01b39b5b→ce981b25→**2012082d530306d1**（后再修 courtyard cut）；详见 `docs/plans/PANORAMA-W23-SINGLE-MODEL-AUDIT.md` 与 `w23-single-model-audit.json`（11/11）/ `w23-single-model-runtime.json`（15/15）。本文下表已更新为最终 hash。

> task-141 · owner pano-stair-research · 2026-12-21 · **WORLD FROZEN** · 未 gate 重绑 / 未 git
> **final** contentHash `2012082d530306d1` · world.v2 sha256 `d87b73c182da996c…` (497,329 B) · world.v3 sha256 `544f88cb75d8efe6…` (1,043,803 B) · attractionsHash `33740da972f85b4d`
> full-profile sha256 `e73bd7d488dae4cc…` (3,701,671 B, **22,246 rows**, **6,249 steps**, **15 stairSections**) · route-stations `dffa7be938b97f7b…`
> 证据：`evidence/pano-w23/{w23-stairs-audit.json,w23-stairs-route-e2e.json,w23-full-route-probe.json,w23-final-hashes.json,w23-stair-profile.json,screens/,w23-stairs-montage.png}`

## 0. 结论（TL;DR）

- **按 lead 确认的 W10 core 6249 阶实施**（1633 既有十八盘 + 4616 新阶 / 12 新窗；不做 U03 可选 128 阶；未找到所谓 6426 方案，W10 plan core=6249）。
- **y 重排**：按 W10 的 12 个 s 窗把原本平滑的上坡变成真实台阶（step rise 0.1208–0.1999 m、run 0.431–0.452 m、平均台阶高 0.169 m）。U04–U07 余段仍为 11.17 / 5.06 / 6.21 / 6.67% 缓坡；U09/U11–U14/U16/U18/U19 余段 0%（平）。既有十八盘 1633 阶逐值不动。平路（快活三里 0.21%、玉皇顶→日观峰 0.36%、岱庙→岱宗坊 1.55%）保留。
- **全链重烘**：full-profile → full collision (65 ramps) → nav (66 cells / 66,738 nodes / 199,752 intra edges / 65 portals) → visual (40 个 man18-arc chunks + 49 个 paving trims, 208 MB) → anchors (11 站 stationAnchor.y / nav entry / attractionsHash) → route-stations/pwa/panorama 绑定 → budgets 64/96 → **128/192 MiB**。
- **验证**：静态审计 **13/13 PASS** · W23 runtime e2e **57/57 PASS** · 全程**双向走测** PASS（0 stuck / 0 fall）· validate-world v2/v3 PASS · validate-panorama-gate **33/33 PASS** · pwa check OK。
- **协同**：W25 travel-guard 的 shell carve 2.4 + collision 更新已包含在 final world 中（我之后仅改 budgets 并重算 contentHash/snapshot/panorama/pwa）；W22 zhongtianmen 的旧 wp12 路线因 W23 ground terrace 改变会卡（见 §5，需 W24/waypoint 重算）。


## 1. 设计（W10 core，按 W8 后 current y 重算）

- **窗口边界**：用 current full-profile 行值 snap W10 的 s 窗（偏差 ≤ ~0.9 m）；每个新窗的 `N` = W10 targetSteps；`run = (snap b − snap a)/N`；
  `stepRise`：U04=0.18，U05–U07=0.17，U09/U11–U14/U16/U18/U19 = 窗内总Δy/N（使 rest=0）。
- **18 盘 1633 阶**：`zoneIdx 0–2`（man / bujinbuman / jin）逐值保留（s/x/y/z/tx/tz/stepIdx/zoneIdx/riser 与 baseline 相同，22246 行里 old-zone keys=1633）。新窗 `zoneIdx 3..14`，stepIdx 在每个 zone 内 0..N-1（符合原 per-zone 约定）。
- **行结构**：每阶 2 行（riser=s 处升 y、tread=run 后同 y）。另外在 tread 内插入旧折线顶点行（≥0.001 m 间距 filter）以保证 G2 `|ds−horizontal| ≤ 1e-9`（否则跨旧顶点 chord 切角导致 4e-5..4e-3 误差）；对残留 2 个 sub-mm 误差做了 ≤4e-5 m 弦长微调。**zeroLengthSteps 1633→6249**（=riser 数）。

| 新窗 | s 范围 (m) | 阶数 | 窗长 m | meanRise m | run m | 余段坡 |
|---|---|---:|---:|---:|---:|---:|
| w23-u04 | 1904.3–1931.8 | 61 | 27.6 | 0.1800 | 0.4520 | 11.17% |
| w23-u05 | 2299.7–2423.7 | 276 | 124.0 | 0.1700 | 0.4492 | 5.06% |
| w23-u06 | 3175.5–3268.4 | 208 | 92.9 | 0.1700 | 0.4468 | 6.21% |
| w23-u07 | 3679.2–4015.4 | 748 | 336.2 | 0.1700 | 0.4495 | 6.67% |
| w23-u09 | 5595.0–6016.7 | 978 | 421.7 | 0.1732 | 0.4311 | 0% |
| w23-u11 | 6573.0–6701.5 | 287 | 128.5 | 0.1998 | 0.4479 | 0% |
| w23-u12 | 7039.3–7269.7 | 514 | 230.4 | 0.1999 | 0.4483 | 0% |
| w23-u13 | 7307.6–7577.9 | 601 | 270.3 | 0.1998 | 0.4498 | 0% |
| w23-u14 | 7722.8–7844.6 | 272 | 121.8 | 0.1986 | 0.4477 | 0% |
| w23-u16 | 8523.8–8669.7 | 324 | 145.9 | 0.1208 | 0.4504 | 0% |
| w23-u18 | 9162.7–9204.7 | 96 | 42.0 | 0.1255 | 0.4379 | 0% |
| w23-u19 | 9367.3–9480.2 | 251 | 113.0 | 0.1679 | 0.4500 | 0% |
| **新窗合计** | — | **4,616** | **2,054.2** | — | — | — |
| 既有十八盘 | 7913.99–8523.39 | 1,633 | 609.4 | 0.148 | 0.300–0.570 | — |
| **全部** | **15 段** | **6,249** | **2,663.7** (26.9%) | — | — | — |

- 台阶 rise 合计 1059.0 m；全路线非台阶 **≥15% 的段 1756.8m→109.4m**（128 row，全部是 baseline 就有的 keep-unit/boundary 自带陡点，逐点对照 old ≥15%：128/128 inherited，**新引入 0**）；非台阶 max 74.0%→54.6%（原 @ 1899–1904.3 保留）。
- 平路：快活三里 6016.7–6572.6 → 0.21%；玉皇顶→日观峰 → 0.36%；岱庙→岱宗坊 → 1.55%。
- 锚点：**11 站** stationAnchor.y 变（full-profile@station.s 重采样）：`["wanxianlou:0.20","doumugong:0.20","jingshiyu:15.18","yunbuqiao:0.38","wudafusong:-0.92","wangrensong:43.19","chaoyangdong:21.44","duisongshan:0.26","tianjie:0.03","bixiaci:1.63","tangmoya:0.12"]`（m）。其余 15 站 y 不变；x/z/s/yaw 不变。
- 设计值 `w23-stair-profile.json`（windows / anchorYDiffs）与 `w10-stair-plan.json`（原 W10 提案，W8 前数字）并存。

## 2. 实施（按顺序）

| 步骤 | 脚本 | 输出 |
|---|---|---|
| 1 | `scripts/build-w23-stair-profile.mjs` | 新 full-profile：22,246 rows；15 stairSections；`evidence/pano-w23/w23-stair-profile.json` |
| 2 | `scripts/build-w23-man18-arc.mjs` | 40 个 `v4/corridor/w23stair_000..039.glb` + `w23stair-full-manifest.json`（6249 步 / 4,022,376 verts / 2,011,188 tris / 201,384,616 B / centerTopDev 0.018–0.030） |
| 3 | `scripts/w23-stairs-visual.mjs` | 49 个 `generated/full-visual-w23/w23-paving-<cell>-<k>.glb`（6,353,784 B / 174,120 tris）+ `w23-full-visual-manifest.json`；改 66 full cell visual layers |
| 4 | `scripts/w23-rebake-world.mjs` | full.guide/arcLength；`adoptColliderProxyV1(routes:["full"])` + courtyard cut（65 ramp，1.34 MB）；strip nav → `attachNavigationToWorld`（full 66,738 nodes / 199,752 intra / 65 portals） |
| 5 | `scripts/w23-sync-anchors.mjs` | world.v3 attractions：11 stationAnchor.y、26 navigation entry（最近节点重算）、anchorDecision.stationPoint、anchorProvenance.currentStationPoint、attractionsHash；v2 top-level→v3 |
| 6 | `scripts/w23-sync-panorama.mjs` | attractions.json attractions/inputs、inventory.stationSourceSha、world.v3.panorama 绑定 |
| 7 | `scripts/w23-raise-budgets.mjs` | full.streaming.budgets 128/192 MiB；contentHash ce981b25；route-stations snapshot + inventory + panorama + pwa 重算 |
| 8 | `scripts/audit-w23-stairs.mjs` / `tests/pano-w23-stairs-route-e2e.mjs` | 静态审计 13/13；runtime e2e 57/57 + 12 张截图 |

### 2.1 collision 细节
- **route-ground**：从 filtered collision profile（跳过一个 tread 内的内部折线顶点行，只保留 tread-end 行）生成 65 个 ramp（full-000 仍 courtyard cut null，同前）；lats `[-2.3,0,2.3]`，dys `[0,0.035,0]` **未改**（W25 未来可放宽）。
- collision 位置 = 新 full-profile y；斜坡为台阶 tread 端点的线性 ramp（step h/run → 18–25°，≤50° assert）；new `collisionBytes 1,340,760` / 13,909 s rows。
- **W25 的 shell carve**：travel-guard 将 `landmark-shell-collision.mjs` 的 CORRIDOR_R 默认 1.15→**2.4**、band 下沿 ry+0.25→ry−0.05，并重跑 25 站（08:28:28–34）；其 collision/attractions 改动保留在 final。W23 walk 修复用到的 `zhongtianmen` ground terrace 重烘也保留（见 §5）。
- 走测曾卡在 2272.74（旧 shell 穿 new 路线）与 5974（old zhongtianmen terrace 高于 new 路 1.6m）：分别由 shell 重烘与 zhongtianmen ground terrace 重烘解决。

### 2.2 visual 组成
- `artSetCounts`: `w23-man18-arc` 19 cells（纯 man18）· `w23-man18-arc+w23-paving` 21 cells · `w23-paving` 25 cells · `none` 1 (full-000 courtyard)
- `records` 数分布：1 条×44 · 2 条×18 · 3 条×3 · 0×1
- 所有 66 cell 的 `layers.visual` 换新（不再引用旧 `generated/full-visual/paving-*.glb`、也不引用 `man18arc_*`）；旧 W16 文件保留在盘上、world 不引用；`w16StairsVisual.supersededBy = w23StairsVisual`；`full.artSet = w23-man18-arc+w23-paving`；`full.visualSource` 指向 `w23-full-visual-manifest.json`。
- 旧 `stairs` route（1633 步 raw 十八盘）**未动**；`full-profile` 的 `stairSections` 变成 15 段（旧 3 段对象保持原样在前，新 12 段追加在尾，zoneIdx 3..14）。

### 2.3 预算（为什么 64→128）
- W23 visual 208 MB（40 个 w23stair 201.4MB + 49 paving 6.4MB）。首次 e2e（12 个 teleport）在 s=8140 附近 `budgetSkips=7`，peak loaded 71.3 MB > 64 MiB visual budget；提高 `full.streaming.budgets` = `{maxVisualBytes:134217728, maxTotalBytes:201326592}` 后 e2e `budgetSkips=0`。仅 full route。
- 重算 -> contentHash `2012082d530306d1`（`w23-raise-budgets.mjs`）；route-stations snapshot sha/dates、attractions inputs.world、world.v3.panorama source binding、pwa-chapters 全部随新 hash 重算。

## 3. 验证（final state）

### 3.1 静态审计 `node scripts/audit-w23-stairs.mjs` → `w23-stairs-audit.json`：**13/13 PASS**
- A01 rows 22,246 / sMax 9887.018595794769 / maxArcErr 9.28e-10
- A02 old 1633 keys & step y 逐值保留（old-zone keys 1633）
- A03 6249 distinct (zone:step) = 1633+4616；15 stairSections
- A04 new rise 0.1208–0.1999 / run 0.4311–0.4520 / steps 4616
- A05 stair length 2663.73 m（26.9%）· stair steps 6249 · stair rise 1059.0 m
- A06 ≥15% non-stair 1937 rows→128 rows（109 m），128/128 inherited；max 74.0→54.6%；新引入 0
- A07 平路保留（快活三里 0.21%、玉皇顶→日观峰 0.36%、岱庙→岱宗坊 1.55%）
- A08 11 stationAnchor.y 变更；A09 contentHash/attractionsHash/guide bind；A10 budgets 128/192；A11 e2e 57/57；A12 双向走测；A13 counts

### 3.2 走测（`tests/probe-full-route.mjs`，e2e preview 4207；`evidence/pano-w23/w23-full-route-probe.json`）

| 方向 | start→end | ticks | grounded/ungrounded | stuck | fall |
|---|---|---:|---|---|---|
| forward | 284.3 → 9886.92 | 273984 | 273732/252 | false | 0 |
| reverse | 9886.92 → 283.17 | 261761 | 261759/2 | false | 0 |

`binding.before === after === 2012082d530306d1`, `world.served.selfConsistent=true`, B1-EVIDENCE-CHECK PASS (24/24)。
（forward 从 284.3 起——courtyard cut 后 `full` 碰撞起点；reverse 到 283.17。）

### 3.3 W23 runtime e2e（`tests/pano-w23-stairs-route-e2e.mjs`，preview 4207）→ **57/57 PASS**
- 12 个采样（s=1920,2360,4000,5800,6600,7100,7400,7800,8140,8550,9200,9400）：当前 cell 正确、scene 有 `v4_granite_face_a/b/c`+`v4_seam_dirt`（manMeshes>0）、对应 w23stair chunk 被请求、visualLoaded=true。
- 36 个 w23stair chunks 被请求（覆盖 12 窗+十八盘）；**0 个** 旧 `generated/full-visual/paving-*.glb` 请求；**0 个** `man18arc_*` 请求。
- `budgetSkips=0`, `failed=[]`, console/page/request errors 0。
- 截图：`evidence/pano-w23/screens/w23-s{...}.png` ×12；拼图 `w23-stairs-montage.png`。

### 3.4 其它验证
- `validate-world` v2 PASS（0 err / 242 warn），v3 PASS（0 err）；`validate-panorama-gate` 33/33 PASS（1 warning license）；pwa-chapters --check OK（worldHash ce981b25…）。
- B4 nav contract PASS：66 blocks / 66,738 nodes / 199,752 intra edges / 65 portals / 455 portal edges。
- G2 arc-length PASS：sMax 9887.018595794769 == horizontal length；max|ds−h| 9.28e-10；zeroLengthSteps 6249；65 collision cells / 13,909 s rows。

### 3.5 W16 视觉保留
- 老 18 盘 1633 阶的 s/x/y/z/stepIdx/zoneIdx/riser 逐值同 baseline（A02）；8140 e2e 采样仍为 man18（`w23stair_023`，65 manMeshes）。
- W16 的 `man18arc_*` 17 个 GLB 被 W23 的 40-chunk 统一 man18-arc 替代（同样 M22 配方/材质/石栏）；旧 W16 e2e 脚本按旧 URL（man18arc_、w16-paving-*-tail/head）硬编码，**现已过期**，由 `pano-w23-stairs-route-e2e.mjs` 取代；没有旧 URL 请求。

## 4. 关键数字 / 文件

| 对象 | sha256 (16) / 值 |
|---|---|
| world.v2 | `d87b73c182da996c` (497,329 B) · contentHash `2012082d530306d1` |
| world.v3 | `544f88cb75d8efe6` (1,043,803 B) · attractionsHash `33740da972f85b4d` |
| full-profile | `e73bd7d488dae4cc` (3,701,671 B) |
| route-stations | `dffa7be938b97f7b` (90,927 B) |
| nav full manifest | `2a2dd164ab0c0dc1` (91,321 B) |
| w23stair-full-manifest | `2e690440ec4acdc7` (19,049 B) |
| w23-full-visual-manifest | `d8c2c367ab5053c1` (11,788 B) |
| pwa-chapters | `f58fad92c1a9086a` |
| attractions.json | `71afb6a172cdf018` (549,492 B) |

其它：`w23stair_000..039.glb` ×40，201,384,616 B；`w23-paving-*.glb` ×49，6,353,784 B；`evidence/pano-w23/w23-stairs-audit.json` / `w23-stairs-route-e2e.json` / `w23-full-route-probe.json` / `w23-final-hashes.json`。

## 5. 未做 / 已知问题 / 交接

- **W22 zhongtianmen wp12 会卡（已知回归）**：W23 新 y 后 zhongtianmen ground terrace 必须重烘（否则 full walk 在 5974 被 old terrace 挡）。重烘后 at `(−1440.31, −4890.05)` 地面 837.60→836.51，而附近路 y≈838.4 → 需爬 ~1.9 m > maxStepDown 0.9 → w22 wp12 旧 waypoint 卡住（pano-p1-runtime 报）。需 W24/landing 或 w22 waypoint 基于新 ground 重算；W23 不再改 collision。
- **terrain / pines / roadside / street-c 未随 W23 重烘**：W9 landscape（build-landscape 读 full-profile）、W11 ancient pines、W18 roadside-life anchors、W18 street-c-mainline 等均读 full-profile；W23 改 y（最多 85m）后这些数据仍按旧 profile。后续若要一致重烘：`build-landscape.mjs` → `build-ancient-pines.mjs` → `build-roadside-life.mjs` → `build-street-c-mainline.mjs`（顺序依赖；会改 terrain/landmark data，未在 W23 做）。
- **gate 未重绑**：validate-world / validate-panorama-gate 通过，但 B1/B6/C/D gate 的旧 evidence（1633/3 段、old contentHash 等）全部 stale；`validate-b-gate` 的 `stairCoverage.length===3 && stairSteps===1633`、`audit-stairs-qa`（3 段 1633 口径）、`audit-after-bypass` 的 badSlopeCount 等需 W12 重绑。
- **`update-route-stations.mjs` 不能直接重跑**：它的 sourceS 重构假定 old 13042 行表（`stepIdx mismatch inside b1-8588-stairs-redrape`）；W23 手动 patch `route-stations.json` snapshot sha/contentHash + w23 note，26 站 s/sNearest 未变（s 域未变）；`--check` 会报 stale（需 W12 重写该脚本）。B1-stations.md 的 AUTO 数字仍旧（未改）。
- `w16StairsVisual` 的 sourceProfile 仍指旧 profile（历史字段；已标 supersededBy）；`full.visualSource.counts` 等旧字段改新 w23 版本但没有旧 gate 认；`full-visual` 旧目录与 `man18arc_*` 文件保留但无引用。
- 26 站 `elevationM` (source altitude) 未变；`anchor`（inventory 放置锚点）未变；`stationAnchor.y` 11 站按新 profile 重采样。
- 未跑全量 site25-enter e2e / W22 e2e；除 zhongtianmen 外其它站可能也受 ground 重烘影响（ground 仅重烘了 zhongtianmen；其余未重烘，full walk 全程能过）。
- 未做 `W25` 的 full route-ground lats ±3.2（仍 ±2.3，travel-guard 后续做）；W25 shell carve 2.4 已包含。
- 由 lead 确认的 6249 core（不是 6426）；W10 原提案里的「非阶梯 max 11.19%」在 W8 后实际 profile 不成立——W23 后实测 54.6%（余下均为 baseline 已有 keep-unit/boundary 陡点，新引入 0），见 A06。

## 6. 复现链

```
node scripts/build-w23-stair-profile.mjs        # baseline full-profile (2d09eb06) -> 22246 rows / 6249 steps
node scripts/build-w23-man18-arc.mjs            # 40 w23stair_*.glb + w23stair-full-manifest.json (~201 MB)
node scripts/w23-stairs-visual.mjs              # 49 paving trims + w23-full-visual-manifest.json + cell visuals
node scripts/w23-rebake-world.mjs               # guide/collision/nav
node scripts/w23-sync-anchors.mjs               # stationAnchor/nav entry/attractionsHash/v3 top-level
node scripts/w23-sync-panorama.mjs              # attractions.json inputs / inventory / world.v3.panorama
node scripts/w23-raise-budgets.mjs              # budgets 128/192 + snapshot & inventory
node scripts/w23-sync-panorama.mjs && node scripts/pwa-chapters.mjs  # re-bind after contentHash ce981b25
node scripts/validate-world.mjs && node scripts/validate-world.mjs --world public/data/world.v3.json
node scripts/validate-panorama-gate.mjs && node scripts/pwa-chapters.mjs --check
node scripts/audit-w23-stairs.mjs               # 13/13 PASS
OPENWORLD_URL=http://127.0.0.1:4207 node tests/pano-w23-stairs-route-e2e.mjs   # 57/57 PASS
B1_PROBE_OUT=evidence/pano-w23/w23-full-route-probe.json B1_PROBE_NO_EVIDENCE=1 OPENWORLD_URL=http://127.0.0.1:4207 node tests/probe-full-route.mjs
```

> 注：`w23-rebake-world.mjs` 对 collision 使用 filtered collision profile（跳过 tread 内的内部折线顶点）；`landmark-shell-collision.mjs` 被 W25 改为默认 CORRIDOR_R=2.4（当前 world 的 shell carve）；`zhongtianmen` ground terrace 由 `W8_ONLY_IDS=zhongtianmen node --experimental-strip-types scripts/landmark-ground-collision.mjs --write` 后用 `node scripts/landmark-shell-collision.mjs --write --id zhongtianmen` + W25 all-25 再烘。

*W23 · task-141 · pano-stair-research · WORLD FROZEN contentHash 2012082d530306d1 · 无 gate 重绑 / 无 git。*


## 7. Follow-up 2 — 岱庙 courtyard cut prefix（lead 2026-12-21 09:xx）

- 发现 `w23-paving-full-001` 从 s=219.2 起（旧 W16 =284.3）→ 会在岱庙院内重铺主路。已修 `scripts/w23-stairs-visual.mjs`：`CUT_ROW = lb(A.s, full.courtyardSMax=284)` → row 258（s=284.301902）；`full-001` rowFrom 200→258，bytes 174,332→124,452；`full-001` 现 [284.302, 426.708]。
- 重算：pav bytes 6,403,664→6,353,784；pav tris 175,512→174,120；contentHash `2012082d530306d1`；world.v2 `d87b73c182da996c`；world.v3 `544f88cb75d8efe6`（1,043,803 B）；route-stations `dffa7be938b97f7b`；nav full `2a2dd164ab0c0dc1`；w23 visual manifest `d8c2c367ab5053c1`；pwa `f58fad92c1a9086a`；attractions.json `71afb6a172cdf018`；inventory `692ccdf2cb96cdc8`；attractionsHash 不变 33740da972f85b4d；profile 未变 e73bd7d4。
- 复查：validate-world v2/v3 PASS；panorama gate 33/33；audits 13/13 + 11/11；e2e 57/57（4209，dist3）；single-model runtime 15/15；full walk probe PASS（binding 2012082d）；terrain-fusion audit 重跑（worldContentHash 2012082d）。
