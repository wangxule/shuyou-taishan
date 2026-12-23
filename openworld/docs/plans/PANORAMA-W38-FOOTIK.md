# W38 — foot-ik：双脚落点 IK / 坡阶适配 / 不滑脚（task-155）

> 2026-12-21 · owner foot-ik · world **未改**（W23 stairs / W32 拱北石 / world.v4 union 兼容验证）· 未 git
> 状态：**opt-in / default OFF**（`?footik=1` 可用；默认保持 W38 之前路径）。lead 决定（2026-12-21）：**默认切换待独立视觉评审后再议**，当前保持默认 OFF。

## 0. 结论 / 当前开关（先读）

- **默认 OFF**：`app.ts` 的 `footIKEnabled` 默认 `false`（= W38 之前纯动画路径，用户默认站姿恢复）。
  `?footik=1`（或 `true` / `on`）才启用 foot IK；`?footik=0` 亦可显式关闭。
- 运行时回退：`window.__openworld.footIKSetEnabled(false|true)`；诊断：`window.__openworld.footIK()`（= `avatar().footIK`）。
- **E2E：40/40 PASS** → `evidence/pano-w38/footik-e2e.json`（默认 OFF 回归、idle 站姿、平路/坡道/楼梯/跑步/跳跃/拱北石、A/B toggle）。
- **Unit：13/13 PASS** `tests/unit/footIK.test.mjs`（已加入 `npm run test:unit`）。
- **默认开关**：**opt-in / default OFF**。lead 2026-12-21 决定：保持默认 OFF（`?footik=1` 可用），默认切换待独立视觉评审后再议。

## 0.1 URGENT hotfix 记录（数字人站立腿弯缩悬空）

**现象**：W38 第一版把默认 foot IK 打开后，用户截图显示站立时双腿弯缩悬空像跳起。

**根因**：Babylon 9 的 `Quaternion.invert()` **返回新对象，不原地修改**（旧写法以为 in-place）。
第一版代码两处写 `const inv = q.clone(); inv.invert(); ... 用 inv ...` → `inv` 仍是原四元数：
1. `applyWorldQuat()`: `local = pq * qWorld`（应为 `pq^-1 * qWorld`）→ 腿骨世界旋转全错，膝盖乱折；
2. 脚底法线标定：`soleLocal = qFoot * up`（应为 `qFoot^-1 * up`）→ 脚底法线偏离 38° → 对齐封顶 38°、把脚抬起 0.44 m。

**修复**：使用返回值 `pq.invert()` / `qFoot.invert()`（第二处为标定）。修复后 `?footik=1` 站立：alignDeg 0.00、appliedLift 0.003 / −0.0002、toeHeight 0.004、pelvisDrop 0、weight 1，站姿与 OFF 完全一致。

**证据**：
- `evidence/pano-w38/hotfix/default-off-standing.png`（默认 OFF 站姿，sha16 `7E2CAC880AF19CCC`）
- `evidence/pano-w38/screens/02-footik-on-idle.png`（修复后 `?footik=1` 站姿，与 OFF 同姿态）
- `evidence/pano-w38/hotfix/default-off-info.json`：`footIK.enabled=false, frames=0`

**hotfix 状态**：`app.ts` 默认 `footIKEnabled=false`；`loadAvatarVisual()` 未显式传 footIK 时默认不启用（preview 等不受影响）。

## 1. 设计

### 1.1 新文件
| 文件 | 职责 |
|---|---|
| `src/game/footIK.ts` | 纯逻辑（无 Babylon）：W23 台阶踏面索引、stance latch/anchor 规划、two-bone 解析解、pelvis drop、状态权重、默认参数 |
| `src/game/avatarFootIK.ts` | Babylon 适配器：`scene.onAfterAnimationsObservable` 每渲染帧在动画之后执行；读骨 world 位姿 → 足底地面采样 → 解 IK → 写回大腿/小腿/脚世界旋转 + pelvis 位移 |
| `tests/unit/footIK.test.mjs` | 13 个纯单测 |
| `tests/pano-w38-footik-e2e.mjs` | Playwright 真机 e2e（40 checks） |

### 1.2 接线（都在 src/game，未改 world）
- `avatarVisual.ts`：`AvatarVisualRig.footIK?`、`AvatarVisualCoreOptions.footIK?`、`AvatarVisualSnapshot.footIK`；
  `syncFootIK()` 在 `updateFromPlayer()` 末尾调用（固定 60Hz 状态），渲染帧由 adapter 的 afterAnimations 观察者执行。
  `setFootIKEnabled / setFootIKStairSurface / footIKSnapshot`。
- `avatarFootIK.ts`：新建 `createBabylonFootIK()`，在 `loadAvatarVisual()` 里动态 import 后挂到 `BabylonAvatarRig.footIK`；`dispose()` 里卸载 observer。
- `routeRuntime.ts`：`loadStreamerZone` 的 full 分支用 `buildStairSurface(profile)` 建 `stairSurface`，随 zone 返回（street/stairs 老 zone 为 null）。
- `zone.ts`：`ZoneRuntime.stairSurface?`。
- `app.ts`：`?footik=1` opt-in（默认 off）；`initAvatar` 传 `footIK: this.footIKEnabled` + `setFootIKStairSurface(zone.stairSurface)`；
  `updateFromSnapshot` 给 `updateFromPlayer` 带 `s: this.lastS`（踏面查找 hint）；API `footIK()` / `footIKSetEnabled()`。
- `package.json`：`pano:w38:unit` / `pano:w38:e2e`；`footIK.test.mjs` 加入 `test:unit`。
- `tests/unit/avatarWiring.test.mjs`：把 3 条静态守卫改为 W38 新字符串（`footIK: this.footIKEnabled`、`updateFromPlayer({ ...snapshot, s })`）并新增 3 条 W38 接线断言。

### 1.3 每帧管线（adapter）
1. `scene.onAfterAnimationsObservable`（动画评估之后、onBeforeRender 之前）→ `frameStep()`。
2. 读 `Bip01 {L,R} Thigh/Calf/Foot/Toe0` + `Bip01 Pelvis` 的 world 位姿（动画原始态）。
3. **地面采样**（每脚）：
   - 有 `stairSurface` 且在 W23 楼梯段（`|lateral| ≤ 2.3`）→ 用 **踏面顶**：`step.y + 0.035*(1-(lat/2.3)^2)`（同 W23 builder 的 `dyV3`；不含 wear 1–2cm → 略偏保守），不再用被压平的碰撞 ramp；
   - 否则 Havok raycast（membership 0x800，`collideWith=ground|solid`，从 toe+0.8 到 toe−0.5；筛 normal.y ≥0.45 且 |y−state.y| ≤0.85）→ 坡道/平台/拱北石 ramp & rock top。
   - **per-foot s hint**：站定脚会落后玩家 lastS 最多 ~0.5 m，`guide.nearest` 的 hint 窗口会把脚对到下一级台阶 → 每脚维护 `hintS`（上一帧该脚的走廊 s）；这是 staircase 踏面正确性的关键修复。
4. **stance latch（rel 高度，不是地面 gap）**：`rel = toe.y − state.y`（动画脚相对玩家根的高度）。`rel≤0.02` latch，`rel>0.045` release。
   - 不能用 `toeHeight = toe.y − groundY`：在台阶上 groundY 是踏面（可高出 ramp），swing 中 `toeHeight` 会小到 0.003 而误判成 stance（实测 91 mm 悬空被当作 stance → anchor 拖 0.9 m → 旧 m 无解）。
5. **anchor lock**：latch 时把 toe.xz + `groundY+0.004` 记为世界 anchor；stance 中 `targetToe = lerp(toe, anchor, weight)`（weight 由 `stateWeight` 与 22/s 平滑）；release 时清 anchor。
   - **台阶边界抬高**：anchored toe 正好在 riser 边界时 nearest 的 s 会翻到上一级 → 若 `groundY+clearance > anchor.y+0.03` 则把 anchor.y 抬到新踏面（只抬不降），避免 toe 留在 riser 里 12 cm。
   - **reach-clamp 释放**：drop 已封顶但 `reachRatio > reachMargin+0.02`（真实超伸，如低帧率跨步）→ 释放 stance、weight 清零，下一帧重 latch；不再硬拖 10–25 cm（这是之前一次 0.25 m 滑移的来源）。
6. **摆腿穿地 clamp**：非 stance 且 `toeHeight<0` → 把 toe 目标抬到地面（`groundY+clearance`）。
7. **two-bone 解析解**：保持当前膝弯平面（pole=当前 knee）；目标超出 `(l1+l2)*0.995` 时沿 hip→target 方向 clamp（`reachClamped`）。
   - 写回：`qΔ1`(大腿) → `qΔ2`(小腿) → 脚世界方向 = `qAlign * qFoot_original`；逐骨 `computeWorldMatrix(true)`。
8. **pelvis 补偿**：`pelvisDropForReach()` 只把 pelvis 下压到刚好可达（封顶 `maxPelvisDrop=0.09`）；`pelvis.position` 用 parent world 逆矩阵平移（下一帧动画复位）。
9. **脚底法线对齐（只对陡坡）**：`terrainTilt=acos(normal.y)`；<8° 不对齐（保留动画的 heel-rise/toe-off 脚掌俯仰），8–20° 渐入，>20° 全量（<=38°）。
   - 早期版本对平地也全量对齐 → 与 toe-off 的脚掌俯仰打架（33°）→ 腿超伸、pelvisDrop 0.18。按地形倾角 gate 后消失。
10. **陡坡模式（>20°，拱北石 37.7°）**：不锁世界 xz anchor（一步内会超伸：60–75% 被测帧 clamp），只做垂直贴面 + 法线对齐。
11. **状态权重**：idle/walk/interact=1；jog .9；run/sprint .8；turn .7；land .55；jump/fall=0（reset）。
12. **idle→walk**：`sync()` 检测到 state 从 idle 变成移动 → `suppressStance=true` 并 reset，直到出现 rel>exit 的 swing 才重新允许 latch（否则站立时的 anchor 会把起步第一脚拉住 0.5 m）。
13. 传送（>0.6 m）/dt=0 / 不可见 / gesture active → reset contact；`?footik=0`/disabled 直接 return（零开销，不改骨）。

### 1.4 参数（`DEFAULT_FOOT_IK_OPTIONS`）
| key | 值 | 说明 |
|---|---|---|
| stanceEnter / stanceExit | 0.02 / 0.045 m | rel 高度阈值 |
| weightRate | 22 /s | 权重平滑 |
| soleClearance | 0.004 m | toe 离地余量（Idle 实测 toe 骨 ≈ 网格最低点 +3 mm） |
| alignMaxDeg | 38 | 只对 tilt>8° 地形；>20° 全量 |
| maxPelvisDrop | 0.09 m | 参与“贴地”的最大下蹲量（含 capsule hover 0.04–0.10 m 的补偿） |
| reachMargin | 0.995 | 两骨可达上限 |
| maxLift | 0.45 m | 单脚抬升保护 |

## 2. E2E 结果（`tests/pano-w38-footik-e2e.mjs` → `evidence/pano-w38/footik-e2e.json`）

**40/40 PASS ×2**（**W49 P1c FINAL `4997064cd74b8e0d`**，4180；generatedAt `2026-12-22T10:56:21.386Z` → `10:58:07.846Z`）；此前 W49 P1：5624（1×40/40）；W47 FINAL 797d、W47 step1、FINAL #3 4c37、f6e2015b、d38126de 均 40/40。headless Chrome 1280×800，rAF 采样 ~10–125 Hz 不稳定，指标按帧算。下表为 4997 末轮（10:58:07Z）：

| 场景 | IK stance 最大滑移 | 动画基线滑移范围（同 rel-stance 段） | settled 穿地 | swing 穿地 | 基线穿地帧 / 最深 | 最大 pelvisDrop |
|---|---:|---:|---:|---:|---:|---:|
| flat s=6100 | L 0.008 / R 0.006 m | L 0.032–0.151 / R 0.020–0.403 m | 0 / 0 | 0 / 0 | 0 / 0 | 0.09 |
| slope s=1000 (6.6%) | L 0.014 / R 0.003 m | L 0.047–0.234 / R 0.013–0.419 m | 0 / 0 | 0 / 0 | 0 / 0 | 0.09 |
| stairs s=8554.5 (w23-u16) | L 0.007 / R 0.003 m | L 0.048–0.151 / R 0.020–0.367 m | 0 / 0 | 0 / 0 | 247 帧 / −0.211 m (sum 25.0 m) | 0.09 |
- **穿地判据**：settled stance（weight≥0.9）用 anchor 地面 `anchor.y−0.004`；swing 用采样地面 `groundY`；容差 **2 cm**（W23 台阶 rise 0.12–0.20 m，基线穿深 19–22 cm）。
- **滑移阈值**：`SLIP_TOL = 6 cm`（踩稳段最大世界 xz 漂移）；末轮实测 0.003–0.006 m（通过轮典型 0.002–0.025 m；未修 reach-clamp 释放前曾出现 0.25 m 异常帧，已修）。
- **不滑判据**：settled stance 内 toe 世界 xz 最大漂移 ≤6 cm，且 < 基线最大漂移的一半（`baseDrifts` 是同一帧序列的动画原始 toeBefore 的 rel-stance 段漂移）。
- **before/after**：台阶上 `toeHeightBefore` 有 247 帧 < −1 cm（最深 −0.211 m，累计 25.0 m），IK 后 0 帧。
- **idle**：stance both、weight 1、toeHeight 0.004、alignDeg 0、appliedLift 0.003/0.0002、pelvisDrop 0、reach 0.9929/0.9897（腿直）。
- **run**：stateWeight 0.8（relaxed），无穿地、0 fall。
- **jump**：69 个 airborne 帧 stateWeight=0（IK 关闭），落地后回 idle/grounded。
- **拱北石**：brisk 爬坡到 top（maxY 1537.92 / minZ −6831.3，endGrounded=1，0 fallRespawn），`groundKind=ray`、坡面 normal.y≈0.79 的帧 624；`penAfter 4 / penBefore 214`。
- **toggle**：`footIKSetEnabled(false)` → enabled=false、frames 停住；`(true)` → 恢复并递增。
- **默认 OFF**：`?footik=` 缺省 → enabled=false, frames=0, idle 姿态；`?footik=1` → enabled。

截图：`evidence/pano-w38/screens/01..07-*.png`（default-off idle / footik-on idle / flat / slope / stairs / run / gongbei top）。

## 3. 兼容性 / 回归
- **world 未改**：未触碰 `public/data/world.v4.json`、union、W23/W32 数据。`git` 未用。
- **W32 拱北石 e2e**（default OFF）：`node tests/pano-w32-gongbei-climb-e2e.mjs` → 9/9 PASS（重新跑过）。
- **W23 台阶 e2e**：`node tests/pano-w23-stairs-route-e2e.mjs` → 13:49 / 13:50 两次被其它 agent 的 Vite HMR full reload 打断（`window.__openworld` undefined；mountainOverviewCine.ts 13:49:31、main.ts 13:50:33 被动过）；**静默窗重跑 57/57 PASS**。
- **unit**：`tests/unit/footIK.test.mjs` 13/13；`avatarWiring.test.mjs` 5/5（已更新 W38 的 3 条静态守卫）；
  `npm run test:unit` 全量 1094 tests：1070 pass / 22 fail — 其中 2 个是 avatarWiring 静态守卫（已修，现 5/5）；其余 20 个是旧 world/nav hash 断言（world 已被 W23/W31/W33/W35 重烘到 b377130b… / 4b4daf39…，非 W38 引起，未动）。
- **`routeRuntime.ts` 与 W39 的叠加**：W39 的 3 个 layer loader 改动保留；W38 只加 `buildStairSurface` 1 个 import、`let stairSurface`、full 分支建表、return 字段。
- **`app.ts` 与 W34/W40 的叠加**：W34/W40 的 overviewCine / living 字段保留；W38 只加 footIK 开关/API/s 传入（见 §1.2）。

## 3.1 最终 world 重绑链 — FINAL #3 `4c379caa9a1961fb`（2026-12-21 18:47）

- **最终绑定：world contentHash `4c379caa9a1961fb`**（`world.v4.json` 18:39:55；W44 hairpin guard：full-061 整 chunk 回退 3 列 ramp、无 shoulder → after-bypass flagged 0/0）。
  union `58aed72b75d9fc0d` · union manifest `c6870a339dfcc52d` · spatial-graph `25ab59c4d474125e` · profile `2ad6f730da7c47ac` · attractionsHash `c7eecebed5e8dcd4`。
- 在 4180 dev server 上重跑 W38 e2e：**40/40 PASS ×2**（`generatedAt 2026-12-21T10:47:41.226Z` → `10:49:11.026Z`，`base http://127.0.0.1:4180`）。`footik-e2e.json.world` 绑定 4c37 上述 hash。
- 首轮 39/40 的 1 个失败是 `B.idle.enabled` 的**负载时序 flake**（机器很慢，1.2s 只渲染 10 帧，阈值 frames>10 恰好挂；`frames=10, tf=5, state=idle`）→ 已把 idle 断言改为「轮询直到 frames>10 / tf≥5，最多 7.5s」，非 IK 回归。
- 4c37 末轮数字：flat 滑移 L 0.006/R 0.008；slope 0.005/0.004；stairs 0.004/0.002（基线穿阶 257 帧 / −0.202 m → 0）；gongbei 1537.98/−6831.9 grounded、0 fall、pen 257→6（ramp 帧 716）；run 穿地 0；jump 67 airborne 帧 weight 0；idle align 0 / lift 0.003·0.0001 / drop 0 / reach 0.992·0.989。
- **post-FINAL#3 stationSource sync**（W33/pano-stair-research 授权）：contentHash 仍 4c379caa 不变；world.v3 sha → `bc01687e642b78be`、attractions.json → `41e6cac48ca26e56`、inventory → `22665e731f415c24`、route-stations → `085f24d49d2b4130`。**W38 evidence 只引 contentHash / union / graph / profile / attrHash（皆未变），不引 v3-byte sha / attractions.json sha / inventory sha → 无需改绑**；`footik-e2e.json.world` 不记录这些字段。
- 历史：d38126de（W43/W44）→ 7f3e4970（中间 freeze）→ f6e2015b（18:03:37）→ **4c379caa（FINAL #3，18:39:55）**。W38 未改 world；各版均 40/40 PASS。d381/f6e 的 rebind 摘要保留为历史。
- 复跑：`node tests/pano-w38-footik-e2e.mjs`（4180；或 `OPENWORLD_URL`）。
- 重绑摘要：`evidence/pano-w38/rebind-4c379caa.json`。

## 3.2 W47 visual carve 重绑（contentHash 仍 4c379caa，attractionsHash 变）— 2026-12-21 20:02

- W47 步骤 1：20 个 landmark LOD0 按 W8 shell 判据 carve（共 13,745 tris）；**contentHash `4c379caa9a1961fb` 不变**（routes 未动）。新 sha 链：
  **attractionsHash `3fa3cd7a9b0cb2f1`**（原 c7eecebe）· attractions.json `6f108af7c72d66f8` · v3 `50351566c02bc9f9` · v4 `7d5a3eb95cc974d0` · v2 `6f4e59fe55e79612` 不变 · union `58aed72b75d9fc0d`/manifest `c6870a339dfcc52d` 不变 · graph `25ab59c4d474125e` 不变。
- 重跑 W38 e2e（4180）：**40/40 PASS ×2**（`generatedAt 2026-12-21T12:02:47.057Z` → `12:04:01.769Z`）。`footik-e2e.json.world` 新增文件 sha16 绑定：`worldV2Sha16/worldV3Sha16/worldV4Sha16/attractionsJsonSha16/unionManifestFileSha16` + `attractionsHash`。
- W47 末轮数字：flat 滑移 L 0.003/R 0.004；slope 0.004/0.004；stairs 0.004/0.006（基线穿阶 256 帧 / −0.203 m → 0）；gongbei 1537.98/−6832.0 grounded、0 fall、pen 227→2（ramp 帧 708）；run 穿地 0；jump 60 airborne 帧 weight 0；idle align 0 / lift 0.003·0.0003 / drop 0 / reach 0.992·0.989。
- 未见 W47 LOD0 carve 对 foot IK 的回归（只动 visual LOD0，collision/routes/auth unchanged）。
- 重绑摘要：`evidence/pano-w38/rebind-w47-3fa3cd7a.json`。

## 3.3 W47 FINAL 重绑 — `797d387c5b8c8114`（2026-12-21 20:22）

- **W47 FINAL world contentHash `797d387c5b8c8114`**（20:16:12 落盘，已冻结）：v2 `c8f479e9d193eb41` · v3 `f5a7a735ba0b19ce` · v4 `52f5e3b2b56c836e` · union `58aed72b75d9fc0d`（manifest `c6870a339dfcc52d` 未变）· graph `25ab59c4d474125e` 未变 · attractions.json `14b43e27bb07f958` · **attractionsHash `4c1fafefb2bf40aa`** · route-stations `da8ed2918a92bf00` · shoulder manifest 82e1825a 未变 · profile 2ad6f730 未变。
- 改了什么：LOD0 carve（20 landmark / 13,745 tris）+ lod1/hlod carve（19 landmark / 38 文件）+ terrain cap（s3600–3760、半径45m，3656 岩板消失）→ 新 contentHash。
- 4180 重跑 W38 e2e：**40/40 PASS ×2**（`generatedAt 2026-12-21T12:24:43.024Z` → `12:27:43.046Z`）。`footik-e2e.json.world` 随文件 sha16 自动绑到 797d 全链。
- W47 FINAL 末轮数字：flat 滑移 L 0.004/R 0.007；slope 0.006/0.002；stairs 0.004/0.006（基线穿阶 284 帧 / −0.211 m → 0）；gongbei 1537.98/−6831.5 grounded、0 fall、pen 213→10（ramp 帧 521）；run 穿地 0；jump 74 airborne 帧 weight 0；idle align 0 / lift 0.002·−0.001 / drop 0 / reach 0.994·0.991。
- 未见 W47 lod1/hlod carve 或 terrain cap 对 foot IK 的回归（只改 visual / terrain-high；collision/routes/union 不变）。
- 重绑摘要：`evidence/pano-w38/rebind-w47final-797d387c.json`。

## 3.4 W49 FINAL 重绑（暂存）— `5624209596a5c45c`（2026-12-22 09:07）

- **W49 FINAL world contentHash `5624209596a5c45c`**（P0 4 站 site-first 重构：doumugong +27.4 / bixiaci banded −10.5 / tianjie +17.9 / yuhuangding −20.4）：v2 `c56941296e983ab3` · v3 `f3af2dcadf187844` · v4 `98b60adc36179822` · attractions.json `5d61152187c64a06` · **attractionsHash `d98769c232e3c1de`** · union `4c20004713c364c4` · route-stations `f8edb20ba73d10da` · profile 2ad6f730 · graph 25ab59c4。
- 4180 重跑 W38 e2e：**40/40 PASS**（`generatedAt 2026-12-22T01:06:41.983Z`），world 绑 5624 链。
- ⚠️ **已知字段 bug（已由 world-unify 确认）**：`world.v4.walkableUnion.manifestSha16` = `66eec7ea7828153b`（旧值未随 union manifest 刷新）≠ 实际 union 文件 sha16 `fe364146292cd96e`（= w49-final unionManifest）。e2e 的 world 里两种都记了：`unionManifestSha16`（读 world 字段，旧）与 `unionManifestFileSha16`（实测文件 = fe364146）。world-unify 已在下一 WIP 修（回填 fe364146 → contentHash 变 `e9953c3ad1f1eed3`），**e995 是 W49 P1 WIP，勿绑**；等下一 FINAL 全链后重跑/重绑，届时两字段应相等。
- 备注：修 bug 期间第二次确认跑（01:08:53Z）正好落在 WIP e995（40/40 PASS）→ 已废弃并恢复 5624 绑定报告（`footik-e2e.json` 现为 01:06:41Z / 5624）。
- W49 数字（5624 轮）：flat 滑移 L 0.007/R 0.006（基线 0.058–0.148 / 0.029–0.406）；slope L 0.004/R 0.003（基线 0.038–0.140 / 0.017–0.431）；stairs L 0.002/R 0.005（基线 0.044–0.157 / 0.023–0.357；基线穿阶 225 帧 / −0.196 m → 0）；gongbei 1537.98/−6832.0 grounded、0 fall、pen 164→0（ramp 帧 564）；run 穿地 0；jump 52 airborne 帧 weight 0；idle align 0 / lift 0.007·0.004 / drop 0 / reach 0.987·0.984。
- 未见 W49 P0 4 站移位 / union 重烘对 foot IK 的回归。
- 重绑摘要：`evidence/pano-w38/rebind-w49-5624.json`（状态：**暂存，待下一 FINAL**）。




## 3.5 W49 P1c FINAL 重绑 — `4997064cd74b8e0d`（2026-12-22 18:56）

- **W49 P1c FINAL world contentHash `4997064cd74b8e0d`**：v2 `e3bb50e0d4cd0036` · v3 `bba552e5321ef8f7` · v4 `01b2e7c389b3f044` · attractions.json `c98e5c6a0d08f964` · **attractionsHash `ad9e1925a84a9366`** · union `0a86a610cf984450` · union manifest `ee401c17de3bd44d`（=文件 sha16）· graph `25ab59c4d474125e` · profile `2ad6f730da7c47ac` · routeStations `aa92bee9366293cc`。
- 4180 重跑 W38 e2e：**40/40 PASS ×2**（`generatedAt 2026-12-22T10:56:21.386Z` → `10:58:07.846Z`）。`world` 文件 sha16 全链已绑 4997；`unionManifestSha16 == unionManifestFileSha16 == ee401c17de3bd44d`（W49 P1 的 manifestSha16 bug 已修）。
- 4997 末轮数字：flat 滑移 L 0.008/R 0.006（基线 0.032–0.151 / 0.020–0.403）；slope L 0.014/R 0.003（基线 0.047–0.234 / 0.013–0.419）；stairs L 0.007/R 0.003（基线 0.048–0.151 / 0.020–0.367；基线穿阶 247 帧 / −0.211 m → 0）；gongbei 1537.92/−6831.3 grounded、0 fall、pen 214→4（ramp 帧 624）；run 穿地 0；jump 69 airborne 帧 weight 0；idle align 0 / lift 0.003·0.0002 / drop 0 / reach 0.993·0.990。
- 过程（W49 P1 → P1b → P1c，world 反复重烘期间）：d4d26458 / 2933e1e9 两次尝试撞上 public/data 被重写（stream timeout、boot `layer record sha256 mismatch`、`land` 状态循环）以及低帧时序（gongbei 未到顶、jump 未落地）→ 均判为**环境不稳/WIP flux，不作为最终证据**。已给 e2e 加 4 处健壮性（不改断言口径）：idle 轮询 frames>10；gongbei 爬坡自适应（到 y≥1537.9 或 z≤−6831.2 即停，≤12s）；jump 轮询落地（≤7s）；walk 启动检测 + 一次 re-teleport 恢复（应对 teleport 后偶发 `land` 循环锁步）。4997 两次运行均未触发恢复。
- 重绑摘要：`evidence/pano-w38/rebind-w49p1c-4997064c.json`。

## 4. 回退
1. **默认已回退**：不带 `?footik=1` 即走 W38 之前的纯动画路径；`?footik=0` 显式。
2. **运行时**：`window.__openworld.footIKSetEnabled(false)`。
3. **文件级备份**：`.tmp-w38-backup/`（manifest + 改动前 `app.ts`/`avatarVisual.ts`/`routeRuntime.ts`/`package.json` 的 sha256）。
   - ⚠️ 这 4 个文件之后又被 W34/W39/W40 改过：**不要整文件还原**（会丢别人改动）。要完全移除 W38：删除 4 个新文件；按 §1.2 的接线逐条删（app 6 处、avatarVisual 的 footIK 字段/方法、routeRuntime stairSurface、zone 类型、package.json 两脚本 + unit 列表、avatarWiring 3 条守卫）。
   - 若 W38 之后无人再改 `avatarVisual.ts`：可直接用 `.tmp-w38-backup/src__game__avatarVisual.ts` 覆盖。
4. 关闭后 `avatarFootIK` 不分配、不 raycast、不改骨（`frameStep` 首行 `if (!enabled) return`）。

## 5. 已知残余 / 不吹
- **拱北石陡坡**：37.7° 的 ramp 上，垂直贴面 + 法线对齐做了，但一步内腿长不够时 IK 会被 reach clamp（实测 clamp ≈ 44–47% 帧，脚会浮在坡面上方 0.1–0.3 m，`toeHeight>2cm` 约 49%）；**没有**达到“每帧贴地”。W32 的爬顶/站立/实心判据未受影响。
- **pelvis drop 0.09 封顶**在 flat/stairs 的 stance 中经常顶到（因 capsule hover 0.04–0.10 m 由脚 IK 拉回地面）；观感是走路时身体略低 4–9 cm（截图未见异常）。
- **stairs 的踏面边界**：脚落在一级台阶边缘时，`nearest` 的 s 会在两级之间抖（用 per-foot hint 后仍有边界帧），此时 `toeHeight` 采样会短暂跨到上一级；e2e 的 settled 穿地用 anchor 地面（站定脚自己的支撑面）判定。
- 未做：脚趾骨细节、脚步音相位重对齐（沿用 animationState 的 footstep 事件）、turn 状态专门测试。

## 6. 复跑命令
```
npm run pano:w38:unit        # node --experimental-strip-types --test tests/unit/footIK.test.mjs  → 13/13
npm run pano:w38:e2e         # node tests/pano-w38-footik-e2e.mjs → evidence/pano-w38/footik-e2e.json (40/40)
node tests/pano-w32-gongbei-climb-e2e.mjs   # 9/9 (default off)
```

## 7. 文件 / hash
- 见 `evidence/pano-w38/w38-hashes.json`（源文件、产物、截图的 sha256 16 位）。
- 关键 evidence：`evidence/pano-w38/footik-e2e.json`、`evidence/pano-w38/README.md`、`evidence/pano-w38/screens/*.png`、`evidence/pano-w38/hotfix/*`。
