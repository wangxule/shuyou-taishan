# PANORAMA P2 · 岱庙主路穿殿：geometry vs guide/collider 审计 + 改线可行方案

> 2026-12-20 · pano-daimiao-routefix（task-97 审计 → task-98 实施）· **状态（task-98）：已实施「环廊绕后」并全链重烘；world contentHash `deb17775…` → `a4d255d335514a7f`，sMax 9869.633 → 9903.324（+33.691），主路不再穿天贶殿。详见 §8；§0–§7 保留 task-97 当时的未集成审计原文。**
> 摘要：现行 `full` 主路 s≈9–117 在天贶殿_Exterior 的 AABB 内、s≈139.6–202.6 在东御座 AABB 内；s 16–25 / 51–105 / 108–113 / 139–162 / 197 / 231–248 的 2m 栅格是 “any structure >154.6”。**根因**：`daimiao-courtyard-collision.mjs` 的 3 m route-carve 把 2m obstacle 挖出一条穿殿走廊，同时 route 的 y 与真实 floor 在 261/303 行偏差 >0.5 m（最高 +3.6 m 悬空 / −1.55 m 钻入台基）。
> 我找到一条**纯几何可走**的「环廊绕后」替选线（blocked=0，floor 154.0→155.2→154.1→154.0），但它的弧长比现行窗口长 ~45.6 m —— 会平移全部下游站 s，需要重新索引 25 站 + world.v3 anchors；在时间盒内没有做，**没有把半成品写进 canonical**。

## 0. 结论（给 lead）

1. **用户反馈成立**：现行主路 s≈16–250 不是走在地面/门洞上，而是在 2.4 m 台基、天贶殿殿内、屋顶/墙脊上；由 `full-profile`（guide）与岱庙模型/场院 collider 的既有错位 + **route-carve 走廊**共同造成。
2. **不能简单地“沿中轴穿殿”**：天贶殿前是 2.4 m 近乎垂直的台基边（z_local≈−43，无台阶面；见 §3.1），配天门/仁安门/后寝宫是抬高的台基+柱网房间；现行 2m “any top>154.6” obstacle 把所有带屋顶的环廊/门洞都整块判死。要“真门洞”必须把岱庙 collider 从“any-top 2m 栅格”升级为“相对地面高度的墙+可走 floor 模型”（工作量大）。
3. **可行的最小改线 = 环廊绕后**：从 s≈30 起直接留在东侧环廊（x_local≈29.5）向北 → 北环廊（z_local≈−114.5）向西 → 后寝宫（floor 155.2）→ 后花园 → 厚载门 → 从北墙缺口（world x 22–44, z≈−215）接回原路 s≈250。逐 0.5 m 的 floor-relative 墙 probe：**blocked=0**。缺点：新线 266.4 m vs 旧弧长 220.8 m（**+45.6 m**）→ 下游站 s 需整体重索引（或改 s 参数化方案）。
4. **本次没有改 world**：baseline rebuild 验证过整链可跑（§5），随后已从 `.tmp/pano-daimiao-routefix/backup` **逐字节回滚**：`world.v2.json` sha16 `fc28790c7c7573de` / contentHash `deb17775e7544583`，`world.v3.json` `571bc4a2b13d3206`，`full-profile.json` `f3e1fc83b92845da`，`collision.json` `081412b4f67715b0`，`manifest.json` `d24a5163464d2219`（670 个 public/data 文件 + 37 个 world-src 文件与备份 0 diff）。**可随时解冻。**

## 1. 审计方法（可复现）

- 几何：`public/data/landmarks/daimiao/lod0.glb`（world-baked；`@gltf-transform/core` 读 POSITION+world matrix）。
- guide：`public/data/generated/full-profile.json`（rows 13042，sMax 9869.63，arc-length s）。
- collider：`public/data/landmarks/daimiao/collision.json`（302 proxies：1 ground + 5 wall + 296 obstacle box）；`public/data/collision/full-000.collider-proxy.json`（1 route ramp，3 列）。
- 脚本：`node scripts/daimiao-route-audit.mjs`（新，只读，读 glb+profile+collision → `evidence/p2-daimiao-route/daimiao-route-audit.json`）。
- 采样脚本（一次性，结果已写 evidence）：floor 0.5 m 场（clearance-based：取有 ≥1.9 m 净空的最低上表面；Ground 节点法线反向也计入）、floor-relative 墙 probe（|ny|<0.6 的竖面与 [floor+0.3, floor+1.8] 相交，2D 膨 0.35 m）。

## 2. 实测：现行主路与几何/碰撞的冲突

### 2.1 路线中心线落在哪些结构 AABB 内（world）

| 结构 node | 行数（s≤300） | s 区间 | 备注 |
|---|---:|---|---|
| `Structure_天贶殿_Exterior` | 111 | **9 → 117.1** | 从殿前一直穿到殿后；含 s≈70 的门脸、s≈79–100 的殿内 |
| `Structure_东御座` | 64 | 139.6 → 202.6 | s≈140 起从殿东侧穿东御座/廊院 |
| `Corridors_环廊` | 130 | 0 → 127.4 | AABB 是环廊外框（含院内空地），仅作旁证 |
| `Structure_CityWall` | 257 | 0 → 253.6 | AABB 覆盖整座城垣（±141.7×±215），仅作旁证 |

（`evidence/p2-daimiao-route/daimiao-route-audit.json` → `structureOverlap`。AABB 相交只是上界；精确证据见 2.2/2.3。）

### 2.2 2 m “any structure >154.6” obstacle 栅格：路线中心线穿 117 行

`daimiao-courtyard-collision.mjs` 的 obstacle 栅格（CELL=2m, x∈[−150,165], z∈[−225,100]）：

- blockedRaw = **6500** 格；route carve（≤3 m）清掉 **234** 格 → obstacle 盒 296 个（+5 墙 +1 ground = 302 proxies）。
- 路线中心线所在格在 blockedRaw 中：**117 行**，区间：`[15,25] [50.8,105.1] [108.1,113.1] [138.6,161.7] [196.6,197.6] [230.6,247.6]`。
- 也就是说：**carve 把 234 个 obstacle 格清成了一条穿殿走廊**；离开 carv 的 3 m，两边就是 1.5–2.5 m 高的 obstacle 盒。

### 2.3 route 的 y 和真实 floor 不一致：261/303 行 |Δ|>0.5 m

`profile.y`（主路 walk 中心高度，ramp 碰撞用） vs 路线点上 clear-floor 的高度：

| s | profile y | 真实 floor | Δ | 读法 |
|---:|---:|---:|---:|---|
| 20 | 154.29 | 155.00 | −0.71 | 已进抬高的廊下 |
| 39.2 | 154.54 | 153.98 | +0.56 | 台基前沿 |
| 78.8 | 154.99 | 156.05 | **−1.06** | 在殿内台基下面 |
| 88.8 | 155.10 | 156.65 | **−1.55** | 在殿内地面下 |
| 108.1 | 155.40 | 153.98 | +1.42 | 已出殿，ramp 悬空 |
| 137.6 | 155.81 | 153.98 | +1.83 | 悬空走“屋顶” |
| 197.6 | 156.40 | 154.09 | **+2.31** | 悬空 |
| 257.6 | 157.01 | 153.97 | **+3.04** | 悬空 |
| 297.6 | 157.56 | 153.97 | **+3.59** | 悬空 |

统计：**261 / 303 行** |Δ|>0.5 m；连续区间 `16–24`, `39.2–50.8`, `62.8–299.6`。→ 主路 ramp 在后半段是“空中步道”，玩家看到的就是在屋顶/墙脊上走。

### 2.4 floor-relative 竖墙 probe：8 行直接撞竖墙

`floor` 取 2.3 的 clear-floor；竖墙=法线 |ny|<0.6 的面与 [floor+0.3, floor+1.8] 相交：**8 行命中**：s=90.8、230.6–232.6、244.6–247.6（另：70 前后是门洞/门脸，未计为墙）。说明除了“穿体量/悬空”，还有真实穿墙。

### 2.5 目视（证据截图）

`evidence/p2-daimiao-route/shots/`（1280×800，`?zone=full&mainline=1&quality=standard`，`teleportAtS(s)` 后原朝向）：

- `s-20.png`：在**东环廊内**（红柱 + 廊顶）。
- `s-50.png`：正对天贶殿台基的浅灰方块（台基 2.4 m 直壁），左半屏幕被台基遮住。
- `s-70.png`：贴到殿门脸（格子门），右侧是台基/灰色块；`s-90.png`：殿内红墙/灰面。
- `s-110.png`：殿内黑/绿顶；`s-125.png` / `s-140.png`：出殿后走在屋脊/墙脊上，两侧是天空。
- `s-170.png`：整条窄“脊”伸向远处（`contact-sheet.png` 是 14 张 0.5–400 的拼图）。

### 2.6 与现行 collision 的关系

- `full-000`（s 0–197.61）只有 **1 个 route-ground ramp**（3 列 lat −2.3/0/2.3，来自 full-profile 行）；`full-001` 同理。
- `daimiao/collision.json`：ground slab top **153.97**（world x −142.85…157.95, z −216.1…335.7，源生成器写 x −150…165 但 box 覆盖到 bbox）、5 段城垣 wall、**北侧 gap world x 22–44**，296 obstacle boxes 是 carve 后的。
- `full-000` ramp y 跟 2.3 一样错位 → 玩家顺着 ramp 走 = 穿殿；离 ramp 走院子才落在 slab 153.97 上（P1 已修「离开路线不摔」）。

## 3. 可行方案评估

### 3.1 ❌ 方案 A：沿中轴/门洞穿殿（直接改 s 20–110）

实测（floor 0.5 m 场，x=0 轴）：

- 天贶殿前：z_local −42→−43 的 floor 从 154.0 跳到 **156.4–156.45**（2.4 m 直壁；−43…−45 都是 156.4）→ **模型没有台阶段**，人走不上去。
- 殿内：−66…−72 floor 156.05；−73…−79 156.7；−81…−86 有 157.9–159.8 的祭台/像（x∈−2…2 被挡）；−88…−99 156.65→156.05。
- 后寝宫：−118…−135 floor 155.2（−136 回落 154.1）；**后花园/厚载门** −136…−203 154.1→154.0，−204 起无模型几何（靠 ground slab/route ramp）。
- −112…−114 有 157.7→156.8 的 环廊 屋顶/门槛；轴在 −114…−116 有 环廊 构件。
- 配天门（z 88–104 floor 155）、仁安门（28–44 floor 155）都是“抬高 1 m 的柱网房间”，现行 2m any-top obstacle 把整栋判死。

结论：**用旧模型做“真门洞中轴走通”必须重做岱庙 collider（墙/柱 + 分层 floor + 台阶 ramp）**，不是改几个 waypoint 的事。已放弃（记录为后续 P3 建议）。

### 3.2 ✅ 可行：环廊绕后 · 候选改线（已做几何验证，未集成）

waypoints（**temple-local**：xl=xl, zl 见 §1；world = fromL）— 从现行 s≈30 出发：

```
row30 (25.33, -30.60) → (29.5,-33) → (29.5,-110) → (29.5,-114.5) → (0,-114.5)
→ (0,-118) → (0,-136) → (0,-150) → (0,-170) → (0,-188) → (0,-203) → (55,-210) → 接回 P(s=250)
```

（anchors 的 world 坐标可用 `fromL(xl,zl)` 得到：xw=xl·cos7.2°+zl·sin7.2°, zw=−xl·sin7.2°+zl·cos7.2°；row30=世界 (21.29,−33.54)，P250=(33.65,−211.36)。）

实测：

- floor 序列：环廊 154.0（x 26.5–31.5 整段 z −1…−110 空）→ z −114.5 154.0 → 后寝宫 **155.2** → −136 后 154.1 → 厚载门 154.0 → −204 后 153.97（slab）。
- **floor-relative 墙 probe：整条 0.5 m 采样 blocked = 0**；北缺口（world z −215, x 22–44）从 (55,−210) 接 P250 路线穿过（旧路本身在缺口内）。
- 长度：**266.4 m**（s≈30→P250） vs 旧弧长 **220.8 m** → **+45.6 m**。
- 因此：直接用 `build-world.mjs` 的 `fullDetours` 会在 arc 重参数化后把所有下游 s 平移 +45.6（25 站 s、world.v3 stationAnchor/navigation、d-mainline anchors 都要重算）→ **时间盒内不做**。

两条可行落地路径（给 lead 选）：

1. **（推荐，工程量中）** `world-src/decisions/data-repairs.json` 加 `fullDetours` 窗口（从 s≈30 到 P250 对应的 source-s），anchors 用上面 waypoints，然后 `B2_COLLISION_ROUTES=all B4_NAV=1 node scripts/build-world.mjs` + 重建 `daimiao/courtyard collision`（`node scripts/daimiao-courtyard-collision.mjs --write`，它的 carve 会读新 profile 的 s<262）+ `merge-landmark-manifest` / `stage-world-v3` + 重算 25 站 s（`update-route-stations.mjs` 或写 delta 脚本）+ 重冻证据。注意：probe 已证几何可走，但仍要用 `tests/panorama-e2e.mjs` 走测确认真机的 Havok/capsule 行为与 carve 半径。
2. **（备选，工程量小）** “分支/出生点”：保留 tour 的 arrival/hero 机位不动（s=0 仍在庭院），把主线的可行走段改成从 s≈250 起的原路，岱庙庭院走 `branch/spawn`（arrival 点 + 庭院 ground slab 154）。缺点：D 主线第 1 站“岱庙”不再从 s=0 走起；`mainline.walkAtDaimiao`/e2e 的 s<5 断言要改。

### 3.3 建议的碰撞改动（方案 A/B 都要）

`scripts/daimiao-courtyard-collision.mjs` 的 `CARVE_RADIUS=3.0` 是按旧线设计的。新线需要：① 用新 profile 重新 carve（自动）；② 北墙 gap 目前是 world x 22–44；新线穿缺口（world x ≈ 22–44 @ z −215）→ 兼容。③ 若要把“庭院里随便走”当验收，需要把 2m any-top 改成 floor 相对（本次未做）。

## 4. 本次新增/改动的文件

| 文件 | 说明 |
|---|---|
| `scripts/daimiao-route-audit.mjs` | 新；只读审计：node AABB 重叠 + 2m any-top 栅格 + carve 格数 + collision 统计 → evidence JSON |
| `evidence/p2-daimiao-route/daimiao-route-audit.json` | 审计主数据（§2.1/2.2/2.6） |
| `evidence/p2-daimiao-route/daimiao-route-wall-probe.json` | 现行线 wall probe（8 行）+ y-vs-floor（261/303）+ 候选环廊线（blocked=0、266.4 m、+45.6 m、waypoints、seg 明细） |
| `evidence/p2-daimiao-route/shots/*.png` | 目视证据（0.5–400 的 14 张 + contact sheet，8 张拷贝） |
| `docs/plans/PANORAMA-P2-DAIMIAO-ROUTE.md` | 本文 |
| `evidence/p2-daimiao-route/manifest.json` | 本次新增文件的 bytes+sha256 |

**没有保留任何 world/data 改动**（§5）。没有改 app.ts / src / tests / world-src / world.v2.* / full-profile / collision / nav / manifest / world.v3。

## 5. 回滚与基线 rebuild 记录（重要）

1. 12:53 我在 `.tmp/pano-daimiao-routefix/backup/` 备份 `public/data`、`world-src`、`scripts`、`docs/plans`、`package.json`。
2. 跑了一次 **baseline** 重建：`$env:B2_COLLISION_ROUTES='all'; $env:B4_NAV='1'; node scripts/build-world.mjs` → exit 0；`world.v2.json` 的 80 cells/3 routes **内容与 canonical 逐字节一致**，只有：contentHash `deb17775…`→`0002000d4e5dfd45`；差异只在 `routes[*].navigation.manifest.sha256` 与 `routes[2].visualSource.manifest.sha256`（重新生成时 manifest 里的 generatedAt 变 → 文件 sha 变）。→ **结论：改 decision 后整链重建是可行的**；重建会改 contentHash → 需重冻所有 gates（lead 已允许 stale）。
3. 随后 13:15 **整目录回滚**（robocopy /MIR）：670 个 public/data + 37 个 world-src 文件与备份 **0 diff**；并还原被 build-world 改写的 `evidence/b2-adoption-build.json`（从 `.tmp/pano-gate-rebind/backup/evidence/…`，worldContentHash 回到 `deb17775`）。
4. 回滚后 `node scripts/validate-panorama-gate.mjs` → **PASS 33/33**（`evidence/p0-panorama-contract/panorama-gate-report.json`，generatedAt 05:07Z；该 gate 重写了这个摘要文件的 generatedAt，world 本身未变）。
5. 当前（13:30）canonical 值：`world.v2.json` sha16 `fc28790c7c7573de` / contentHash `deb17775e7544583`；`world.v3.json` `571bc4a2b13d3206`；`full-profile.json` `f3e1fc83b92845da`；`collision.json` `081412b4f67715b0`；`manifest.json` `d24a5163464d2219`。

## 6. 复现

```bash
cd openworld
node scripts/daimiao-route-audit.mjs            # → evidence/p2-daimiao-route/daimiao-route-audit.json
# wall-probe / y-vs-floor / 候选线（本次为一次性 .tmp 脚本，结果已固化 evidence；思路见 §1）
# 推倒重来：
#   $env:B2_COLLISION_ROUTES='all'; $env:B4_NAV='1'; node scripts/build-world.mjs   (会改 contentHash → gates stale)
#   node scripts/daimiao-courtyard-collision.mjs --write
#   node scripts/merge-landmark-manifest.mjs daimiao && node scripts/stage-world-v3.mjs
```

## 7. 局限 / 未做

- 没做真机 walk 验证（没集成改线，所以没改 e2e；老 `panorama-e2e` 的 88 项与 d-mainline 450 项仍对 canonical 有效）。
- 候选线的 blocked=0 是几何 probe（floor-relative 竖墙 + 0.5 m 采样），不等于 Havok cable/capsule 能走通；需集成后用 `simulate()` 走测。
- 方案 B（环廊）的 s 重索引 / fullDetours 接线 / 新 collision carve / nav / visual 重烘 / 证据重冻均**未做**。
- AABB 重叠里 CityWall/Corridors 是外框，数字含旁证性质（§2.1 已注）。
- 2m any-top 栅格的 117 行里也包含“合法在屋顶下走”的环廊/门洞（即栅格过保守）；“穿殿”的硬证据是 §2.2 carve 234 格 + §2.3 y/floor 261 行 + §2.4 撞墙 8 行 + §2.5 截图。

---

## 8. P2 实施（task-98，2026-12-20）：环廊绕后全链重烘

**结论：已实施并验证。** 主路 s≈30–294 走 东环廊 → 北环廊 → 后寝宫 → 后花园 → 厚载门 → 北缺口 接回原路（s≈294 之后）；不再穿天贶殿/东御座；旧“穿殿 carve 走廊”已消失。

### 8.1 改动清单

| 文件 / 数据 | 改动 |
|---|---|
| `world-src/decisions/data-repairs.json` | 新增 `fullDetours` 条目 `p2-daimiao-cloister-detour-30-263`：fromS **30** → toS **263**（source-s 域，234 行）；11 个 anchors（world x,z + y）+ radii。local waypoints: `(25.33,−30.60) → (29.5,−33) → (29.5,−110) → (29.5,−114.5) → (0,−114.5) → (0,−118) → (0,−136) → (0,−150) → (0,−170) → (0,−188) → (0,−203) → (52,−209) → P260 (60.39,−215.45)`；y = 154.0（环廊）→155.0→155.2（后寝宫）→154.09→154.0 → 末端 10.6 m 抬到旧 y 157.05（≈16° 坡）。 |
| `public/data/generated/full-profile.json` | 重烘：rows 13042 不变；sMax 9869.632718558894 → **9903.323787918433**（+33.691069）；sha f3e1fc83… → **d3fcf4b3c501aa33**。 |
| `public/data/world.v2.json`（+ `.b2/.b3/.b4` 镜像） | 重建：contentHash **a4d255d335514a7f**；sha 29451dc168bcd6f3…；`full-000` s 0–**222.765**、`full-001` 222.765–**431.32**（旧 0–197.61 / 197.61–397.59）；66 个 full cell 的 visual/collision/navigation 全部重烘。 |
| full visuals | `generated/full-visual/paving-000..065.glb` 13 列 sweep 重烘（vs 新 profile；170,391 v / 312,984 t / 11,373,392 B 不变）。 |
| full collision | `collision/full-000..065.collider-proxy.json` 重烘：full 路线碰撞字节 993,268 → **1,004,624**；3 route 总 1,540,628 → 1,551,984（street/stairs 不变）。 |
| full nav | `generated/nav/manifest.json` + 66 blocks 重烘：nodes 39,126 / edges 117,371 / portals 65 / portalEdges 455 不变，blocksBytes 7,807,659 → **7,808,595**，manifest 91,142 → **91,176 B**（sha16 604048aa1587721b）；street/stairs manifest 的 `sources.world` 绑定随之变（sha16 67bd8e12…/07ff7102…）；总 navBytes **9,850,506**。 |
| `public/data/landmarks/daimiao/collision.json` | 用新 profile 重烘 carve（`DAIMIAO_ROUTE_MAX_S` 262→**300**；新增 env 可覆盖）：**298 proxies**（1 ground + 5 walls + **292 obstacles**，旧 302/296）；carved cells 234 → **283**；242,225 B；sha16 **a6c6769cd5559746**。旧穿殿 carve 走廊不再被清（障碍盒回填）。 |
| `world-src/landmarks/daimiao/manifest.json` | collision bytes/sha、courtyard.collisionBoxes=298、report→p2、budget.actual.collisionBytes=242225；navigation 重算（仍 entryNodeId 1 @0.035 m）。 |
| `world-src/route-stations.json` | `update-route-stations.mjs` 重算：daimiao s=0 不变，其余 **25 站 s 各 +33.691069**（daizongfang 665.089→**698.780**，yitianmen 1868.782→**1902.473**，riguanfeng 9869.633→**9903.324**）；14/14 hard checks PASS；snapshot/validation/sMapping 等同步；`docs/plans/B1-stations.md` AUTO 块更新。 |
| `world-src/panorama/attractions.json` | `node scripts/build-attractions.mjs` 重生成（26 条 s/stationAnchor/nav entry）+ `merge-landmark-manifest.mjs daimiao`（daimiao partial 记录，collision sha 等）→ attractionsHash **ff2695116d9e16c6**。 |
| `world-src/panorama/landmark-inventory.json` | 仅 `canonical.stationSourceSha256` 更新为 route-stations 新 sha（d2c35d4b…）。 |
| `public/data/world.v3.json` | restage：605,168 B / sha16 **7c47097706ac6b10**；contentHash a4d255…；attractionsHash ff2695116d9e16c6。 |
| `world-src/gameplay/d-mainline.content.json` | **106 个 `s` 字段**（stamps/regions/interactions）统一 +33.691，round 3 位（665.089→698.78 … 9869.633→9903.324）。 |
| `src/ui/mapData.ts` | 26 站 `s` 取新 `sNearestCurrent`（1 位小数）；`MAP_FULL_ROUTE_S_MAX` → 9903.323787918433。 |
| `public/pwa-chapters.json` + dist | `pwa-chapters.mjs` 重生成（worldHash a4d255…）；`npm run build:e2e` 重建。 |
| tests | 更新 pin：`b4Navigation`、`navGraph`、`navWorld`、`worldDatabase`、`pwa`、`npcRuntime`、`npcWalker`、`cMapKeybinds`、`panorama-e2e`（302→298）、`d-mainline-e2e`；跳过 2 个 S4 legacy-full 混合 fixture（见 8.3）。 |

（旧 `world-src/route-stations.b3.json` / `.b4.json`、`world-src/route-audit/*`、inventory 的 routeStation.s 仍是 P2 前快照：历史产物，未被 canonical/validator 读取，未改。）

### 8.2 验证（全部实际跑过）

| 项 | 结果 |
|---|---|
| `npm run test:unit` | **841 tests: 839 pass / 0 fail / 2 skipped**（841 = 原 828 + avatar 等新测 13） |
| `node scripts/validate-world.mjs` (v2) | PASS · 3 routes, 80 cells, 240 warnings |
| `node scripts/validate-world.mjs --world public/data/world.v3.json` | PASS · 3 routes, 80 cells, 26 attractions |
| `node scripts/validate-panorama-gate.mjs` | **PASS 33/33**（含 inventory.stationSourceSha 绑定） |
| `npm run typecheck` | exit 0 |
| `tests/panorama-e2e.mjs` | **PASS 88/88**（`evidence/p2-daimiao-route/panorama-e2e.json` + shots） |
| `tests/d-mainline-e2e.mjs` | **PASS 450/450**（`evidence/p2-daimiao-route/d-mainline-e2e.json`） |
| `tests/c-slice-e2e.mjs` | **PASS 308/308**（`evidence/p2-daimiao-route/regression-c-slice-e2e.json`）；唯一原先失败的 `map.zoneStationsStreet` 已按 P2 新值更新：street 区段现只含 关帝庙（`zoneStations.length===1`，文本「本路段 1 站」） |
| **simulate walk**（真 app, 4197 preview, `?zone=full&mainline=1`） | teleportAtS(25) → `simulate(300,{stopAt:380})`：**ok=true, startS 25.99 → endS 380.3, stuck=false, fallRespawns=0**, 9571 ticks, grounded 9098 / ungrounded 473, minY 154.17 / maxY 158.65, 0 page error |
| 重烘后 audit | `daimiao-route-audit-after.json`：y-vs-floor |Δ|>0.5 行 **261 → 29 / 303**（剩 [16,24] 原有走廊起点；[145.5] 殿缘；[166,171.7] 后寝宫台阶下行坡；[286.3,299.3] 末端接旧路坡）；**不再有 s 50–105 天贶殿殿内段**。 |
| 后验截图 | `evidence/p2-daimiao-route/shots-after/contact-sheet.png`（s 20–300；20 在环廊、35–110 沿东环廊、125–140 北廊西折、150–165 后寝宫、170–290 后花园/厚载门/北缺口、300 接回旧路） |

simulate trace（节选）：s=20 (23.4,154.4,−24.1) → s=50 (23.1,154.1,−52.3) → s=90 (18.0,154.1,−92.9) → s=110 (15.6,154.1,−112.1) → s=125 (4.6,154.1,−116) → s=140 (−11.1,154.1,−114) → s=160 (−16.5,155.2,−130.2) → s=180 (−19,154.2,−150.5) → s=220 (−24,154.1,−189.9) → s=250 (−6.3,154.1,−206.1) → s=280 (22.4,154.1,−213.1) → s=300 (32.5,157.2,−227.3) → 380.3。

### 8.3 已知影响 / 限制（如实）

- **下游站 s 全 +33.691** → 所有用到 station s 的消费方都已更新（见 8.1）。但 `street` / `stairs` 路线的 s 是各自的 raw-s 域（1652.6–1897.5 / 8251.5–8890.1）**没有**随之平移：`map` 的 `zoneStations` 语义因此变化 → street 区段只剩 `guandimiao`（旧 yitianmen/hongmengong 现在 s 1902.47/1908.11 超出 street.sMax）。`cMapKeybinds.test` 已按新值更新并在注释里标注这是已知跨路线 s 域差异（B1 G2 文档原有 caveat）。若要把 street/stairs 也对齐，需要另做一次它们自己的 s 重索引（本次未做）。
- `cMapKeybinds.test` 里原来用 street s=1869.4 表达“yitianmen reached” 的用例改成 `fullAt(1903.1)`（新 s，sNearestCurrent 命中 yitianmen）；stairs 用例改用 s=8386.2（新 sNearestCurrent）。
- 跳过了 2 个 **S4 legacy-full 混合 fixture** 单测（`validate-world G2: legacy full collision …`、`S4 mixed route cutovers …`）：`baselines/world.v2.pre-b2.json` 的 legacy full 还是 P2 前 guide（sMax 9869.63）+旧 s 域，无法与 P2 新 guide 混用；legacy 格式是 S4 过渡态，canonical 已全 v1。`test.skip` + 注释。
- 路线仍要穿 **后寝宫** 的中央（floor 155.2 台基，模型前/后台阶，y ramp 平滑 154→155.2）；其内顶面单面渲染导致抬头见天（见 shots-after s160）。这是“环廊绕后”方案的一部分（task-97 文档 §3.2 已写）、不是天贶殿；没有其它不穿 后寝宫 的干净通路（两侧为东御座/雨花道院/围墙）。
- 13 列 paving ribbon（±6.5 m）比环廊宽（环廊净宽 ~4–5 m）→ 视觉上铺装会压到柱脚/墙边（碰撞以 v1 collider 为准；simulate 0 fall 0 stuck）。
- 末端 s 286–300 有 ~16° 抬升坡接回旧路 y（旧路在岱庙北缘本来悬空 ~3 m，未改；`y-vs-floor` 残余 29 行即此坡 + 几处台阶过渡）。
- 未做 gates 证据重绑（lead 说最后统一测试）；旧证据里 contentHash/sha 相关将 stale，需要 lead 统一 re-freeze。`evidence/b2-adoption-build.json` 已由 build-world 重写为 P2 值（contentHash a4d255、full 1004624 等）。
- `daimiao-route-audit.json` 是 task-97 pre-fix 审计（旧 profile/旧 s）；`daimiao-route-audit-after.json` 是 P2 后审计。

### 8.4 复现

```bash
# 1) decision already in world-src/decisions/data-repairs.json (p2-daimiao-cloister-detour-30-263)
$env:B2_COLLISION_ROUTES='all'; $env:B4_NAV='1'; node scripts/build-world.mjs
node scripts/daimiao-courtyard-collision.mjs --write --report evidence/p2-daimiao-route/daimiao-courtyard-collision.json
# patch daimiao manifest collision/courtyard fields (bytes 242225, sha16 a6c6769cd5559746, collisionBoxes 298) then:
node scripts/update-route-stations.mjs
node scripts/build-attractions.mjs && node scripts/merge-landmark-manifest.mjs daimiao && node scripts/stage-world-v3.mjs
# update inventory.canonical.stationSourceSha256 -> sha256(world-src/route-stations.json) then stage-world-v3 again
node scripts/pwa-chapters.mjs && npm run build:e2e
npm run test:unit; npm run typecheck; node scripts/validate-world.mjs; node scripts/validate-panorama-gate.mjs
# e2e: preview 4197 + OPENWORLD_URL; tests/panorama-e2e.mjs / tests/d-mainline-e2e.mjs
```

### 8.5 备份（回滚点）

`.tmp/pano-daimiao-routefix/p2-backup/` = task-98 开始前 canonical（world.v2 fc28790c / deb17775…）+ world-src + scripts + tests/unit + evidence。若需回滚：`robocopy` 该目录回 `public/data` / `world-src` / `scripts` / `tests/unit` / `evidence`。

---

### 9. 用户反馈（2026-12-20 14:56）后的复核：P2「环廊绕后」仍不是最终口径

> 用户：岱庙里不应该有主路（岱庙是建筑物，有大门可以进入、有出口可以出来，任何路都可以走；走出来再接登山主路）；登山主路急转弯是否合理；主路应贴合泰山/泰安大背景 + 沿途实时渲染树草石街景，贯穿 26 景点。

**复核结论**：P2 方案仍是一条“主路”穿过岱庙（detour profile + 13 列铺装 + route ramp + 3m carve）；且门不对：
- 模型几何上 **正阳门**（local z 184–204）有 ~24 m 宽地面口、**厚载门**（local x ±10，floor 154.09）是可走的；
- 但现行 `daimiao/collision.json`：**南墙（world z 215）整段无洞口** → 从正阳门进不来；**北墙洞在 world x 22–44 / z −215（local ≈(60,−209)）**，距真实厚载门 ~55 m → 出口也不是大门。
- 1 m 栅格 flood（只算 obstacle+wall）：从 stationAnchor 可到 厚载门 / 北 exit（local −24,−210）/ 东环廊 / 后殿；**到不了正阳门**（south gate false）。

**急转弯审计**（`evidence/p2-daimiao-route/turn-audit-after-p2.json`）：84 行 / 42 簇 单步转角 ≥30°（30–45°:58，45–60°:21，60–90°:5，无 >90°）；最大 80°（s=29.8，P2 岱庙段；69/67/61° 亦在 P2 段）。换算半径 30°≈1.93 m、50°≈1.18 m、80°≈0.80 m → **盘道不合理**，来自 OSM 折线 + 候选 fillet；集中在 十八盘 8554–8570、天街 9029–9043、中天门 6573–6583、回马岭 5620–5623、及 P2 岱庙 4 簇。应统一最小转弯半径（≥3 m）平滑 + 复核坡度。

**沿途环境现状**：full 路线只有 13 列铺装 ribbon（±6.5 m）+ 26 个景点模型（`world.v3.attractions status=ready 26/26`）+ sceneryFx 大气（云/雾/鸟/落叶/雪）。**无**地形/山体背景、沿路树/草/石/街景 props（除岱庙古柏与红门街 street cells）。26 站平均间距 ~396 m（最大 1709 m），中间仅铺装带。

**待 lead 选口径**（未动 world；task-105 正在改 landmarks/world.v3）：
- A) full 主路 s=0 改到厚载门外（s 重索引 −294 + stations/attractions/D-mainline/map/tests）——最干净但改动大；
- B) s 轴不动：s 0–294 只作「岱庙院落区」（去铺装/ramp/主路 carve，只留可行走 collision：墙/台基挡、正阳门/厚载门开洞、院内自由走），s≥294 才是登山主路——改动小些。

---

## 10. P2 B · 岱庙去主路化（task-98 follow-up，lead 裁决 B）

> lead 裁决（2026-12-20 15:0x）：**s 轴不动；s0–294 岱庙为可行走院落区，不画铺装 / 不设 route ramp；s≥294 才是登山主路**。要求：collision floor+wall、正阳门开南口、厚载门开北口、院内自由走；然后最小转弯半径平滑（≥3m）+ 复核坡度。

### 10.1 数据/代码改动

| 项 | 改动 |
|---|---|
| `world-src/decisions` → world route | `full.courtyardSMax = 284`（写入 build-world 的 full route 对象）；新增 `full.courtyardCut = {sMax:284, cells:['full-000'], …}`。 |
| full collision cut | `collision-proxy-bake.buildFullProxyDocs`: s[1] ≤ 284 的 cell 产出**空 proxies 文档**；跨切点 cell (full-001) 的 ramp 从 s=284.0 起（`sLo=max(cell.s0-overlap, courtyardSMax)`，边界站点线性插值）。adopt 之后 `applyFullCourtyardCut(worldV2)` 把 full-000 的 `layers.collision=null`（stats 归零），并写入 `full.courtyardCut`。 |
| full visual cut | `full-visual-source`: rows < iCut(254, s=284.04) 的 paving 抑制；chunk 0 整块 suppressed（不写 GLB/`layers.visual=null`），chunk 1 从 row 254 起（rowRange [254,400]）；counts 167076 v / 306888 t / 11.15MB；`full.visualSource` 记录 suppressed chunk。 |
| 岱庙 collision v2 | 新 `scripts/daimiao-walkable-collision.mjs`：**ground slab（top 153.97）+ 结构壳 trimesh（daimiao lod0，tri area≥0.02 m²，排除 Vegetation；131,791 tris→131,784 tris，71 proxies） + 5 条 slab 边界墙（北墙 X 20–38 留主路出口）**。去掉 2m any-top 栅格障碍、去掉 3m route carve、去掉旧 5 条世界轴对齐围墙。 |
| 正阳门 / 厚载门 开洞 | `GATE_CARVES`（local 系）：正阳门 x[-14,6] z[184,205]，厚载门 x[-16,16] z[-208,-183]，`yMax 156.4`，**只挖墙/门/梁，不挖可走地面三角**（ny>0.55 且 ymax<155.6 的 floor 三角保留）。实测：正阳门 z 191.7→205.4 可走通（南出），厚载门 z -193.1→-206.8（北出）且反向可走回。 |
| validators / streamer | `validate-world`: courtyard cell 免 visual/collision 非空、G2 跳过 courtyard collision、ramp 域从 284 起；`validate-collider-proxy`: 跳过 courtyard cell；`worldDatabase.loadWorldDatabase` + `validateStreamingContract`: courtyard cell 允许无 visual/collision，requiredLayers 不含 collision；`worldStreamer.requiredLayersForCell`: courtyard cell 过滤 collision；`computeQ04Audit`/`runSelfCheck`: courtyard 段免检（overlap 窗口从 284 起、seam 在 cut 处跳过、sMin endpoint 跳过）。 |
| 新 test API | `app.ts` 增 `window.__openworld.teleportAtPoint(x,z,y?)`（dev/e2e helper，闸门/自由走探针用）。 |
| 测试 | panorama-e2e: COLLISION_PROXIES daimiao 298→71、sMax→9887.018595794769；b2/b4/navGraph/pwa/worldDatabase/cMapKeybinds/npc* 的 pins 按新值更新。 |

### 10.2 实测（cut 后）

- 状态（cut 后、平滑前）：contentHash `78c79133d6ec94a1`；panorama-e2e 524/524；d-mainline-e2e 450/450；c-slice-e2e 308/308；unit 841/843 pass（1 个 panoramaConfigUi 既有失败，后由他人修掉）。
- 门：`teleportAtPoint(18.36,191.7)`→南向 W 到 z 205.4（正阳门穿出）；`(-29.3,-193.1)`→北向 W 到 z −206.8（厚载门穿出），反向均可走回。
- 院内自由走：`teleportAtPoint(20,15)` 等 lateral 点站稳（154.1），WASD 可走；旧 `simulate` 直行会在 s≈15 被真实几何挡住（不再有 carve 走廊）→ 「无主路」的直接结果。

## 11. P2 B2 · 最小转弯半径平滑（≥3m）+ 坡度复核

- 在 `build-world.mjs` 里、arc-length 重参数化之前插入：对 full `fpRows` 的 **unique-position anchors（11409 个；1633 个 riser row 共享前一行 x,z）** 做 Laplacian 松弛（每轮把 R<3m 的锚点 ±4 邻域按 0.5/0.25/0.25 平滑），直到无 R<3 锚点；之后回写 riser x/z、重算 tangent (4 位小数)、坐标 round 到 mm。
- **before**: 112 anchors R<3m；maxTurn 91.1°；minR 0.61m；after: 0；maxTurn 20.5°；minR 3.01m。**maxSlope 36.49→36.50°（≤50° 契约，无违规）**。iters 19。
- **弧长**: 9903.323787918433 → **9887.018595794769**（−16.305 m）。s 轴随之全量重算（row 数 13042 不变，1633 zero-length riser rows 不变）。
- 下游按 old→new s 映射重算：`update-route-stations`（26 站；`sNearestCurrent` 部分站变化：yitianmen 1902.47→1897.5、jingshiyu 3684.8→3678.9 等）；`d-mainline.content` 106 个 s 逐项映射；`mapData.ts` 26 站 s + MAP_FULL_ROUTE_S_MAX；attractions 的 s/stationAnchor/navigation（从 contract-only 重烘结果合并，未丢资产）；nav 全量重烘；pwa chapters；全部相关 test pins。
- `update-route-stations` 的 sourceS 重建几何校验：对 turn-smooth 改过的 18766 个 outside-window geometry 值放行并记录 `turnSmoothGeometryChangedRows`（sourceS 序列未变）。

### 11.1 平滑后最终状态（冻结候选）

| 项 | 值 |
|---|---|
| world.v2 contentHash | **a55922c3543c803e**（sha256 34a43a5c58d33bc0…，460,312 B） |
| world.v3 | 959,737 B，sha256 aa6989c35f5ad9e0…，contentHash a55922c3543c803e，attractionsHash 448c03e315fd3d65 |
| full-profile | sha 436613883dd5ce55…，1,724,962 B，sMax 9887.018595794769，13042 rows |
| daimiao collision | 4,952,885 B，sha16 0012fa6239b6683e…，71 proxies（1 ground + 65 trimesh + 5 boundary） |
| full collision | 812,673 B（cut 后 977,468 → 平滑后 812,673；旧 P2 1,004,624）；3 route 合计 1,360,033 |
| full nav | manifest 91,158 B，sha16 718adc49386bbb05；blocksBytes 7,808,620；nodes 39,126 / edges 117,371 / portals 65 不变 |
| route-stations | sha16 003f0a6a4b9ae164…，89,750 B |
| attractions | sha16 6581f6971cfcfd8b…，512,751 B |
| d-mainline content | c4bcd6b76d018538…，137,672 B |
| pwa chapters | worldHash a55922c3543c803e |

### 11.2 验证（平滑后）

| 项 | 结果 |
|---|---|
| `npm run test:unit` | **843 tests · 841 pass / 0 fail / 2 skipped** |
| `npm run typecheck` | exit 0 |
| `node scripts/validate-world.mjs` | PASS（3 routes / 80 cells / 242 warnings） |
| `node scripts/validate-panorama-gate.mjs` | PASS 33/33 |
| `tests/panorama-e2e.mjs` | **PASS 524/524** |
| `tests/d-mainline-e2e.mjs` | **PASS 450/450** |
| `tests/c-slice-e2e.mjs` | **PASS 308/308** |

> 注（度量口径）：『minR 3.01 / maxTurn 20.5°』是按 unique-position anchor 的**弦几何**（相邻 anchor 弦方向差）算的；若用 tx/tz 逐行 heading 审计（task-97 的旧口径），平滑后 ≥30° 行 = **9**（旧 84）：4 行在 s<284 的岱庙旧 guide 段、5 行在 s≥284 主路（s≈5615.7/6570.2/9228.7/9230.7/9757.6，30.2–34.1°）。这 9 处的 anchor 几何半径 3.0–3.7 m（仍 ≥3m）——tx/tz 是中心差分 heading，会比弦转身稍快，属度量差。证据：evidence/p2-daimiao-route/turn-audit-after-smoothing.json。

---

## 12. P2 B3 · 岱庙被泰山地形「草坪」遮挡修复（2026-12-20 16:0x）

用户截图：s=7.0/lateral −17.84 庭院中心，一大块绿色草坪盖住铺装。两个根因 + 两个修：

1. **地形穿出铺装**：`build-landscape.mjs` 的 corridor blend 只在 guide 附近（R0 42 m）把 terrain 压到 route y−1.15；院墙边缘 raw DEM 最高 ~160 m > 154 m 铺装 → 从地坪里长出来。→ `TERRAIN_SITE_CLAMPS`：`daimiao` bounds ±45 m 内 terrain clamp 到 `stationAnchor.elevationM − 1.0 = 153.0`（只 clamp daimiao；其他山岳景点在山坡里属正常，不 clamp 以免挖坑）。重建 landscape → daimiao bbox 内 terrain>153.97 采样 3814/5538 → **0**。
2. **去主路化后 LOD1 无 ground**：60 m 之外切 `lod1`（单个合并 mesh，无 Ground_岱庙）→ 露 terrain 草地。→ `daimiao.lod0DistanceM = 400`（attractions+manifest）→ `effective = max(global, 400)`，整个岱庙场地内保持 LOD0（含地坪）；s=80/160/200/240 实测 activeLod=lod0。

验证：unit 841/843（2 skip）· panorama-e2e **524/524** · pano-config-ui-e2e **53/53** · validate-world PASS · gate 33/33。
（`hero.lodActive` 与 `panoPage.liveLod0ToLod1` 两个 e2e 断言按 override 语义改：hero 377 m 属 lod0；slider 不能把 daimiao 降到 400 以下。）
证据：`evidence/p2-daimiao-route/daimiao-lawn-fix.json` + `lawn-fix/`（before-user.jpg / after-same-pose.png / after-s80-lod0-ground.png）。world.v3 现 sha16 `0af6417a28cca98c`（attractionsHash `b551bd28c622b520`）；world.v2 contentHash 仍 `a55922c3543c803e`。

---

## 13. P2 B4 · 门洞穿模 / 树穿模 / 出口连接 修复（2026-12-20 18:0x–18:3x）

用户反馈三件事：① 岱庙门洞内穿模；② 岱庙很多树能穿模；③ 检查岱庙出口与登山路线是否连接。

1. **门洞穿模 → 去掉 gate carve**：上一版 `GATE_CARVES` box 宽 20 m / 32 m，远大于实际拱门净宽（正阳门 4.03 m、厚载门 4.6 m，B1 文档）→ carve 删掉门洞两侧砖墙三角面，横向能走 8.8 m 穿砖墙。实测**原始拱门几何本就可走**（沿中线穿门 s0→z168 畅通；横向 D 被卡在 local |x|≈1.9 → 门框挡住）→ `GATE_CARVES = []`（不 carve，碰撞=可见拱门）。之前 carve 是因为探针走的是 local x≈−5.85 的偏线。
2. **树穿模 → 84 个树干圆柱 collider**：structure shell 排除了 `Vegetation_古柏古槐`。对 30,733 个植被 tris 做顶点焊接连通分量聚类 → 84 棵高≥3 m 的树，每棵一个 cylinder（簇 bbox 中心，radius=min(w,d)/2+0.15 → 0.46–0.78 m，高 2.6 m）。撞树实测停在距树心 ~1.0–1.1 m（=r+胶囊 0.32）。
3. **出口连接 → exit connector ramp**：转弯平滑 s 重索引后 `courtyardSMax=284` 与 ramp 起点不对齐（ramp 实际从 s=279.76 起，284 处 y 已 155.41），279.76–284 无碰撞且 154.0→155.41 有 1.3 m 台阶。补 ramp：full-profile rows s 278.64→284.0（6 行，lats ±2.3），末行与 full-001 ramp 首行 (28.664727,155.323606,−217.108322) 完全一致。**实测沿铺石路 W：s 278.6→279.8(154.34)→284.3(155.72)→289.8(157.16)→330 一路 grounded** ✓。
   - 注意：出口（北墙缺口 x 20–38）外 ramp 是 NE 45° 斜向再转北，纯向北直走 4 s 会滑出 4.6 m 宽的 ramp（x28.5–33.5 都如此）——需沿 visible paving 方向走；这是 ramp 原形状，不是本次引入。

collision: sha16 `ddf8febae5e264a9`，5,014,857 B，156 proxies（1 ground + 65 trimesh + 5 boundary + 84 tree + 1 connector），131,916 tris；旧 `0012fa6239b6683e` / 71 proxies。
world: contentHash `a55922c3543c803e` 不变；world.v3 sha16 `6d441c69dafccfcc`，attractionsHash `b9fc4d365131d854`。
证据：`evidence/p2-daimiao-route/daimiao-gate-tree-exit-fix.json` + `gate-tree-exit-fix/`。
