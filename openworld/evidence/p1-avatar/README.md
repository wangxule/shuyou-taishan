# evidence/p1-avatar — task-95 证据索引

旧站「泰山行者 · 云阶」→ Babylon `AvatarVisual` 的导入与显示验证。
文档：`docs/plans/PANORAMA-P1-AVATAR.md`。资产：`public/data/avatar/` / `world-src/avatar/`。

> **最新（2026-12-20 下午 · 披风回补 & 动效调优）**：avatar-visual-e2e **99/99**、avatar-app-e2e **56/56**
> （app.ts sha256 49581c75863a9bc54acaeb98ff8e8c58dc89f5ad1761d679975f0734e51b1703，pano-walkfix 回退后的 15:35:52 原版）、
> avatar 单测 **43/43**（avatarVisual 31 + avatarCloak 12）、`npm run test:unit` **886 tests / 884 pass / 2 skipped / 0 fail**、typecheck 0 错。
> 下文 task-95 / task-96 的 31 / 84 / 52 / 828 等数字是当时快照；披风最新事实见文末「披风回补」章与 plan §10。


> **最新（17:05 · 斗笠 + 跪拜/作揖 + 写真镜头 + app.ts 接线）**：avatar-visual-e2e **111/111**、avatar-app-e2e **66/66**（app.ts sha fe357724…）、
> avatar 单测 **48/48**（31+12+5）、`npm run test:unit` **951 tests（949 pass / 2 skipped / 0 fail）**、typecheck 0 错。
> 看 §11（plan）与文末「追加 2 / 追加 3」。**app.ts 已接：B 寺庙跪拜 + H 观相（全身/半身/脸部特写）**。

> **最新（18:05 · 披风贴背修复 + mocap 跪拜 + 跑走脚步音）**：avatar-visual-e2e **112/112**、avatar-app-e2e **69/69**（app.ts sha e45d5522…）、
> avatar 单测 **54/54**（31+12+5+6 脚步）、`npm run test:unit` **967 tests（965 pass / 2 skipped / 0 fail）**、typecheck 0 错。
> 看 plan §12 与文末「追加 4」：`KneelMocap` = UAL1 `Fixing_Kneeling`→Rocketbox mocap；脚步音由 animationState footstep events 驱动。

## 结果（2026-12-20）

| 验证 | 结果 | 文件 |
|---|---|---|
| 单测（纯逻辑 + 资产完整性） | **31/31 pass** | `unit.log` |
| 整套 `npm run test:unit` 回归 | **823/823 pass** | `unit-all.log` |
| `npx tsc --noEmit` | **0 错（空输出）** | `typecheck.log` |
| 真浏览器 e2e（Chromium + WebGL2 + Babylon 9.40.0） | **84/84 PASS**，console errors 0，page errors 0 | `avatar-e2e.json` · `avatar-e2e.log` |
| 截图 | 10 × 1280×800 PNG + 3×3 contact sheet | `shots/` · `avatar-clip-contact-sheet.png` |

e2e 关键数（来自 `avatar-e2e.json` 本次运行）：
- GLB 载入 1238 ms（model.loadMs 1225.3）；8 AnimationGroups / 3 skinned mesh / 1 skeleton / 80 bones / 7836 tris / 4982 verts。
- 蒙皮 rest 包围盒 1.812 m → normalizeScale 0.96558 → 1.75 m。
- Idle 0.51 s 内 clipTime 0.613→1.123、`Bip01 Head` quat Δ0.016 rad。
- 速度状态：1.35→Walk ts .903；5.0→Run ts .856；0.8→WalkSlow ts .791；3.4→RunJog ts 1.181；6.0→sprint→Run ts 1.028。
- updateFromPlayer 6 m/s：idle→walk→jog→run→sprint（ticks 0/3/7/11/15；Idle→Walk→RunJog→Run→Run）。
- jump/fall/land→Idle 在 tick 0/32/64/79；都播 Jump（loop=false），最后 Idle。
- 跨淡中段 `{Idle:0.778, Walk:0.222}`（0.3 s fade）；结束 `{Walk:1}`。
- attach：carrier(10,0,0,yaw π/2) + 局部(2,0,0) → world (10,0,−2)；移动 carrier → (12,1,1)。
- dispose：groups 8→0、skinned 3→0、skeleton→0、bones 80→0、meshes 7→3。

## 文件

| 文件 | 说明 |
|---|---|
| `preview.html` + `preview.ts` | 独立预览/e2e 场景（right-handed、plinth + paving floor、方向光 + 2048 阴影、HUD）；`window.__avatarPreview` API |
| `avatar-e2e.json` | 84 checks + samples（load/bounds/idle/speed/oneShots/fade/pose/attach/player/jump/dispose）+ timings + console |
| `avatar-e2e.log` | e2e stdout（每项 PASS 行） |
| `shots/01-idle.png … 10-pose-position-yaw-scale.png` | 9 clip 截图（idle/walk/run/walkslow/runjog/sprint-run/turnleft/turnright/jump）+ pose 截图 |
| `avatar-clip-contact-sheet.png` | 3×3 clip 拼图（2000×1526；sha256 a2f80126…590d） |
| `make-contact-sheet.py` | Pillow 拼图脚本 |
| `unit.log` | 本模块单测 31/31 |
| `unit-all.log` | npm run test:unit 823/823（不含新单测——package.json 未改） |
| `typecheck.log` | 空文件 = tsc 0 错 |

## 复现

```bash
cd openworld
node --experimental-strip-types --test tests/unit/avatarVisual.test.mjs
npx tsc --noEmit
# 需要 4180 dev server（npm run dev）；独立 preview 页，不加载 app.ts
node tests/avatar-visual-e2e.mjs
# 手动： http://127.0.0.1:4180/evidence/p1-avatar/preview.html → window.__avatarPreview.load()
```

产物为覆盖写：重跑 e2e 会刷新 `avatar-e2e.json` / `avatar-e2e.log` 与 10 张截图。
preview 的灯光/地面/阴影只是证据场景，不属于 `src/game/avatarVisual.ts`。

## 未包含 / 未宣称

- ~~未接 app.ts~~ → **task-96 已接入**（见下方「task-96 增补」；plan §9）。
- 旧站斗笠/披风已在「追加 2」/「披风回补」章回迁（其余未移植）；turn 默认不自动（无 pelvis-yaw 补偿）；jump/fall/land 共用 Jump clip；无 foot IK / morph / LOD / 碰撞；
  未测移动端与中端 GPU 帧率；未跑 `npm run check:e2e` / build（避免干扰并行 agent 的 dist 与 e2e）。

---

# task-96 增补：接入 app.ts（第三人称可见）+ app 内 e2e（2026-12-20）

文档：`docs/plans/PANORAMA-P1-AVATAR.md` §9。

| 验证 | 结果 | 文件 |
|---|---|---|
| app 内真浏览器 e2e（`tests/avatar-app-e2e.mjs`） | **52/52 PASS**；console errors 0 / page errors 0 | `app-e2e.json` · `app-e2e.log` |
| 接线单测（`tests/unit/avatarWiring.test.mjs`） | **5/5 pass** | `unit-wiring.log` |
| avatarVisual 单测回归（task-95） | **31/31 pass** | `unit.log` |
| typecheck | `npx tsc --noEmit` 0 错 | `typecheck.log` |
| 截图 | 11 张 1280×800（`app-shots/`） | 见下 |
| 整套 `npm run test:unit`（含 avatarWiring） | **828/828 pass**（823 + 5） | `unit-all.log` |
| `npm run build` | **exit 0**（✓ built in 1.52 s；world deb17775e7544583） | `build.log` |
| panorama e2e 回归（输出到 .tmp） | **88/88 PASS**，0 console/page errors | `regression-panorama-e2e.json` · `.log` |
| **B1 app-only amend** | pre 28/29（唯一 appTsSha256 mismatch）→ 改 ledger → **post 29/29 PASS**（snapshotChain 18/18） | `b1-gate-pre-amend.json` · `b1-gate-post-amend.json` · `evidence/b1-gate-report.json` |

**app 内实测**（`?camera=third&quality=standard`，Chromium/WebGL2，真点击开始 + pointer lock + WASD/Shift/V）：
- boot ~1.5–1.6 s（avatar loadMs ~0.77–0.80 s）；avatar `loadState=ready`，3 skinned meshes / 80 bones / 7836 tris / 4982 verts / 8 clips / 1.75 m。
- 第三人称初始：screenBox `553..640 × 372..627`（onScreen、87×255 px、中心 (597,500)），arm 4.2107（blocked false），title 屏即 visible；默认第一人称隐藏 → 点开始行走 → V → 同 screenBox / arm 立即出现。
- 真键盘：W → speed 2.195 / state walk / clip Walk（ts 1.468）；+Shift → speed 4.988 / state run / clip Run（ts .854）；松键 → Idle。moved 2.50 m；clipTime 0.559→0.937。
- `simulate(1.2,{speedTier:'run'})`：72 ticks、s 1654.6→1659.6、afterSim state=run/clip=Run（transitions 9→12）、pose≡snapshot；`teleportAtS` 后 pose 与 state 同帧一致。
- photo 模式：同机位（position 相等、yaw Δ<0.002、fov 1.18）但 **avatar 隐藏** → 像素 A/B：阈值 64 时 11670/22440（52.0%）变化落在 screenBox 内，box 外仅 0.347%，左右同尺寸 control 为 0.38% / 0.11%（≥15×）；质心 (598,495) vs box 中心 (596,500)。
- V 第一人称：visible=false、enabled/active=0；V 回第三人称：3 active、screenBox onScreen。
- dispose：skinned 3→0、skeleton 1→0、animationGroups 8→0、meshes 146→142（3 skinned + `__root__`）；`avatar()`→null；幂等。

**证据图（`app-shots/`）**：
`01-third-title.png` · `02-third-idle-visible.png` · `03-photo-same-camera-avatar-hidden.png` · `04b-avatar-ab-crop.png` · `05-avatar-pixel-diff.png` · `06-third-walk.png` · `07-third-run.png` · `08-first-person-avatar-hidden.png` · `09-third-after-sim-idle.png` · `10-after-dispose.png` · `11-v-toggle-third-person-default.png`

**复现**：
```bash
cd openworld   # 需 4180 dev server 在跑（npm run dev）
node tests/avatar-app-e2e.mjs
node --experimental-strip-types --test tests/unit/avatarWiring.test.mjs
npx tsc --noEmit
```

## task-96 最终状态（2026-12-20 13:07）：**绿色 · 已冻结**

- world 回滚 canonical（`deb17775e7544583` / sha `fc28790c…`）后重跑：`npm run test:unit` **828/828 PASS**（823 + avatarWiring 5）、`npm run build` **exit 0**（✓ 1.52 s）、app e2e **52/52 PASS**、panorama e2e **88/88 PASS**（→ .tmp）、`npx tsc --noEmit` 0 错、avatarVisual 31/31、avatarWiring 5/5。
- **B1 app-only amend**：pre 28/29（唯一 `appTsSha256` mismatch，17/18 hashes）→ `inputs.final.appTsSha256` `dfe7fe23…` → `ce9484feff58dec3a058bc866b20395f87a6d2eba3532bfba108c52a1cbbc869` + `p1AvatarWire` 块（ledger sha `9af7d2fe…` → `876fb1b7…`）→ post **29/29 PASS**（snapshotChain 18/18）。
  - archive：`evidence/b1-arc-reparam.s14-p1-avatar-archive.json`、`evidence/b1-gate-report.s14-p1-avatar-archive.json`、`evidence/b1-gate-report.s14-p1-avatar-preamend.json`；pre/post gate 副本在本目录 `b1-gate-pre-amend.json` / `b1-gate-post-amend.json`。
  - 只改 appTsSha256（+ 说明），world/geometry/collision/nav/visual/walk evidence 未动；**未碰 B6/C/D/E/F gate 重绑**。
- `package.json`：`test:unit` += `tests/unit/avatarWiring.test.mjs`（823 → 828）；`avatarVisual.test.mjs`（31）仍独立（task-95 原样）。
- 期间修掉的唯一接线副作用：`avatarLoadToken` 子串 `token` 命中 cAppExtend no-extension-id 断言 → 改名 `avatarLoadSeq`。
- 剩项：B6/C/D/E/F gate 重绑（task-93/lead 统一部署）；中端 GPU 帧率/内存未测；tour/overview 隐藏 avatar 无独立 e2e（photo 已测）。
- 12:53–13:15 期间 task-97 曾临时改 world.v2 → 短时 811/823 / build stale；已回滚，最终以本节重跑数字为准。


---

# 披风回补 + 动效调优（2026-12-20 下午，owner: pano-avatar）

用户反馈 ①：「数字人的披风去掉了吗？最好带着披风，披风动效可以再处理下。特别是转身，跳跃等随身体的动画。」
用户反馈 ②：「现在这个披风效果不好，颜色偏暗，与跑动动画不协调，感觉很卡顿。」

→ 旧站 Three.js 的 9×12 verlet 披风（泰纹章贴图、Spine2 锚点、torso capsule、世界空间惯性）已回迁到 Babylon，
默认随 avatar 加载；并解决颜色偏暗（调色板提亮 + emissive）、跑动不协调（速度拖尾力）、卡顿（逐帧 onBeforeRender 步进）、
补了转身 / 跳跃动效测试。**app.ts 未由 pano-avatar 修改**（16:20 pano-walkfix 改的 app.ts 已回退为 49581c…）。

| 验证 | 结果 | 文件 |
|---|---|---|
| avatar 单测 | **43/43**（avatarVisual 31 + avatarCloak 12） | `unit.log` · `unit-cloak.log` |
| `npm run test:unit` | **886 tests · 884 pass · 2 skipped · 0 fail** | `unit-all.log` |
| `npx tsc --noEmit` | 0 错（空） | `typecheck.log` |
| avatar-visual-e2e | **99/99 PASS**，0 console/page errors（+15 cloak checks） | `avatar-e2e.json` · `avatar-e2e.log` |
| avatar-app-e2e | **56/56 PASS**，0 console/page errors（+4 cloak checks；dispose mesh 4→5） | `app-e2e.json` · `app-e2e.log` |
| 截图 | `shots/` 13 张（+11-cloak-turn-mid / 11b-cloak-turn-end / 12-cloak-jump-apex）+ `app-shots/` 11 张 + 新 `avatar-cloak-motion-sheet.png` | 见下 |

**cloak 关键数（最近一跑，e2e 时序有抖动）**
- loaded：108 pts / 176 tris / anchor `Bip01 Spine2` / mesh `XingzheCloak#1` 108 verts / behind .32–.37 / hem .40 / pen≈0。
- 速度（speed state、fade 0、等待 550ms）：idle behind .31 → walk .28 → run .60 → sprint .46；5 档全部 torsoViolations 0、pen<0.04。
- 转身（`driveTurn`：yaw 0→π / 0.9 s）：baseLag .26–.31 → maxLag .50–.56，max|bottomLateralM| .21–.31；0.7 s 后摆回 |lat|<.2；pen 0。
- 跳跃（`driveJump`：root y 弹道到 1.38 m）：baseHem .40 → maxHem 1.35；land→idle 后 hem .40；pen 0；跳完不触发 teleport 重挂。
- 逐帧：app e2e `boot.cloakStepsPerRenderedFrame` 测 cloakUpdates +75 == renderFrames +75（600 ms；另一跑 +38==+38）。
- 颜色：旧 `#1d3d32/#173328/#0d211b` → `#2f6754/#275442/#193f32`；金 `#e2bd72/#edc87c/#f3d28a`；emissive .05/.075/.06。
- 截图：`11-cloak-turn-mid.png`（转身中段）、`11b-cloak-turn-end.png`（180° 转完回望：披风侧甩、泰纹章最清楚）、`12-cloak-jump-apex.png`（跳跃顶点，跳台机位）；`avatar-clip-contact-sheet.png` 已用带披风的 9 clip 重生成（sha 38a4c6c5… / 669,310 B）；新 `avatar-cloak-motion-sheet.png`（6 格动效图，2000×1056，sha 0d09e669…）。

**新增 / 修改**
- 新 `src/game/avatarCloak.ts`（837 行，纯逻辑 + 纹理）；`src/game/avatarVisual.ts`（1105→1470 行：cloak 选项默认 true、`AvatarCloakRig`/`BabylonCloak`、`snapshot.cloak`、`syncCloak()`，observer 逐帧步进，scene-level mesh）。
- 新 `tests/unit/avatarCloak.test.mjs`（12）；`tests/avatar-visual-e2e.mjs` 84→99；`tests/avatar-app-e2e.mjs` 52→56；`evidence/p1-avatar/preview.ts`（driveTurn/driveJump/jump 机位/HMR reload 守卫）。
- `package.json`：`test:unit` 追加 `tests/unit/avatarVisual.test.mjs` + `tests/unit/avatarCloak.test.mjs`。
- 新截图 `shots/11-cloak-turn-mid.png`、`shots/11b-cloak-turn-end.png`、`shots/12-cloak-jump-apex.png`（13 张 shots）；contact sheet + cloak motion sheet 重生成。
- 文档：plan §10（设计/实测/限制），以及本文件。

**限制**：斗笠未移植；turn 自动状态仍默认关（无 pelvis-yaw 补偿）；cloak 为 scene 级 mesh（不随 root.setEnabled 直接隐藏，请用 avatar.setVisible()）；
CPU verlet 每帧（108 点），app 稳定后 probe avgFps 82.59 / p50 8.6ms / p95 16.8ms，但无 A/B 帧率对照；跳跃大幅上摆/落地回摆属物理近似（无数值视频 QA）；
风摆使 e2e 时间抖动（阈值放宽）；app 页 e2e 需 app.ts 稳定窗口；未重跑 build/check:e2e/gates（交 pano-gate-rebind）。
详见 plan §10.4。


---

# 追加 2：斗笠 / 跪拜·作揖 / 写真镜头（2026-12-20 16:40–16:50）

用户：「增加行者的动作，比如跪拜，到了寺庙神像可以跪拜。斗笠移植过来。能否增加行者的脸部特写？可以看到全身等？仔细分析下。」
→ 详见 plan §11。本轮只做 avatar 层（未动 app.ts）。

| 验证 | 结果 | 文件 |
|---|---|---|
| avatar 单测 | **48/48** = avatarVisual 31 + avatarCloak 12 + avatarHatGesture 5 | `unit.log` |
| `npm run test:unit` | **951 tests · 949 pass · 2 skipped · 0 fail** | `unit-all.log` |
| `npx tsc --noEmit` | 0 错 | `typecheck.log` |
| avatar-visual-e2e | **111/111 PASS**，0 console/page errors；shots 20 | `avatar-e2e.json` · `avatar-e2e.log` |
| avatar-app-e2e | **66/66 PASS**，0 console/page errors；app.ts sha fe357724…；avatarVisual sha 599d45a3… | `app-e2e.json` · `app-e2e.log` |

**新增/改动**
- 新 `src/game/avatarHat.ts`（斗笠 spec，65 行）；新 `src/game/avatarGesture.ts`（kneel/bow 时间线 + 16 骨 + 6 寺庙礼拜点 + nearestWorshipSite，161 行）；
  `src/game/avatarVisual.ts` 1470→2017 行（BabylonHat、BabylonGesture 两骨 IK、playGesture/cancelGesture、snapshot.hat/gesture、options hat/gesture）。
- 新 `tests/unit/avatarHatGesture.test.mjs`（5）；`tests/avatar-visual-e2e.mjs` 99→111；`tests/avatar-app-e2e.mjs` 56→57；`package.json` test:unit += avatarHatGesture（951）。
- 新截图 13-kneel-enter / 14-kneel-worship / 15-kneel-rise / 16-bow / 17-showcase-full-body / 18-showcase-half-body / 19-showcase-face-closeup（shots 共 20）；新 `avatar-action-camera-sheet.png`（sha 050c33f6…）；clip contact sheet 重生成（sha a67c84bd…）。
- `evidence/p1-avatar/preview.ts`：camera presets face/bust（fov .42/.5）+ playGesture/cancelGesture。

**关键数（e2e 最新一跑）**
- hat：4 mesh / 1917 verts / 3652 tris / anchor Bip01 Head；hat world y 1.680 → 跪拜俯首 1.117（随头）；setVisible(false) → hat.visible false；dispose → hat meshes 0；app boot.hatLoaded world y 230.838（海拔）。
- kneel：kneel 1 / bow 1 / arms 1；phases enter→worship→hold→rise；cloak topY 1.431→1.005（身体下沉 .43 m）；结束 topY 1.438、gesture null、clip Idle；torsoViolations 0 / pen 0。
- bow：0.825 s 时 bow=1 arms=1 kneel=0 → 结束 null；1.9 s。
- 镜头：17 全身（frontwide fov .6）/ 18 半身（bust .5）/ 19 脸部特写（face .42，1280×800）。
- app e2e：photo 像素 diff 带帽后仍过（insideRatio .6165，outsideRatio .00358，bbox 落在 screenBox±10）；dispose mesh 12→3（−9，含 4 hat mesh）；**app.ts 之后由 pano-avatar 在 entry-vista 冻结窗口内接线**（16:56–17:05 → fe357724…；接线前 b958037b…）。

**限制（详 §11.4）**：程序化动作非 mocap（无足 IK/视频 QA）；帽刚体随头、俯首遮脸；**游戏内 H 观相已接（§11.8）**；**B 寺庙跪拜已接**（站点 s 8m，不是神像 3D 坐标）；screenBox 不含斗笠（本轮 photo diff 仍过属侥幸）。


---

# 追加 3：app.ts 接线 — B 寺庙跪拜 / H 观相镜头（2026-12-20 16:56–17:05）

lead 批准 → 在 pano-entry-vista 冻结窗口内改 `src/game/app.ts`（接线前 b958037b… → **fe357724…**，195,084→200,298 B；之后 c-audio-bus 等线会再改）。
- **B**：近 6 寺庙站（nearestWorshipSite(lastS,8)）且静止 → 底部提示「B 跪拜祈福 · 关帝庙 — 关圣帝君」→ `playGesture('kneel')`；移动自动取消；3.8 s 后回 Idle，提示回。
- **H**：观相 关 → 全身 → 半身 → 脸部特写 → 关；观相时自动隐 HUD（hud-root + gameplay-root），退出恢复 settings.fov。
- debug API：avatarWorship() / avatarViewCycle() / avatarViewSet() / avatarGesture()。
- e2e：**avatar-app-e2e 66/66 PASS**（+9：worship.* 4、view.* 4、dispose.avatarWiringCleared 1）；app-shots 11→16（12-third-worship-prompt / 13-third-kneel / 14-avatar-full-body / 15-avatar-half-body / 16-avatar-face-closeup）；e2e 用街市 zone 关帝庙 s=1677.3；其它 5 站同一 helper 可触发（full route）。
- 重跑：tsc 0、test:unit 967（965 pass/2 skip）、avatar 单测 48/48；avatar-visual-e2e 111 不受影响。boot.idleClipAdvances 改成 ≤3 s 轮询（修慢 boot 0→0 flake）。
- 限制：B 以站点 s 8m 判定（非神像 3D anchor）；观相相机无碰撞；H/B 不在可改键；app.ts 后续再改 sha 会变、app e2e 需重跑。


---

# 追加 4：披风贴背 + mocap 跪拜 + 跑走脚步音（2026-12-20 17:29–18:10）

**结果**：avatar-visual-e2e **112/112** · avatar-app-e2e **69/69** · avatar 单测 **54/54**（31+12+5+6）· test:unit **967（965 pass / 2 skipped）** · tsc 0。
c-audio-bus 在 e45d 上复核 audio e2e 44/44、autoguide 39/39、c-slice 309/309、d-mainline 450/450 ✓；**待 world 冻结 → lead 统一 ping gate-rebind**。
docs：plan §12；本轮全部 hashes 见 §12.4。

## 1) 披风没有跟紧后背（瞬态修复）
- 复现：`?panorama=1` → `teleportAtS(0)` 顶视。teleport 的 land beat 让 Spine2 锚点下探 .37 m 再回升；布料被压皱（maxAnchorDistance 1.06→.49）后被提起到 `hem .79–1.03` / `behind .38–.52` 约 1 s（=截图）。稳态 idle behind 本来 .09–.16。
- 修：`avatarCloak.ts` `e0af49ed…` 新增 anchor crouch-recovery rehang（`crouchRehangM .18` / `crouchRecoverM .08`；下探超过 → 回稳 3 帧 → initialize；`crouchResets`）。修后 hem ~.4 s 回 .39，顶视截图正常；cloak 相关 e2e 全过。

## 2) mocap 跪拜
- `KneelMocap` = Quaternius UAL1 `Fixing_Kneeling`（CC0, 5.2 s）→ Rocketbox hybrid retarget（`scripts/avatar-mocap-retarget.mjs`，18 rotation + pelvis translation = 19 轨 / 157 keys）。GLB **10,662,080 B，sha b96406d2…**，animations 8→9；`AVATAR_CLIP_NAMES` 仍 8（byName/model.clips 不含 KneelMocap）。
- `avatarVisual.ts` 解出 mocap tracks → `BabylonGesture`：kneel 时按 3.8 s 时间轴时间压缩采样（×5.2/3.8）；跳过程序化 kneel/bow；两骨手臂 IK 合十叠加；`snapshot.gesture.mocap=true`。bow 不变。
- e2e：avatar-visual 111→112（kneelBodyDrop 阈值 .3→.15，实测 top 1.431→1.251，hat 1.68→1.174；新增 `gesture.kneelIsMocap`）；app 66→69（含 `worship.kneelUsesMocap`）；group count 8→9 / dispose Δ 9 / `AVATAR_ASSET` bytes+sha+gestureClipCount / manifest / unit import 断言更新；截图 13–15、`avatar-action-camera-sheet.png`(3b165221…) 更新。
- 限制：压缩 5.2→3.8 s；合十是程序化 IK；单膝 Fixing_Kneeling 非专用拜佛；帽遮脸；loco UAL1 clips 评估后未启用（B5/8-clip 测试绑定）。

## 3) 跑走脚步音（walk/jog/run/sprint × 材质）
- 新 `src/game/avatarFootsteps.ts` `3b8aba2c…`：`footstepVoiceSpec`（gain = gait .5/.66/.84/1 × (.45+.55 intensity)；walk .2511 / run .5383 @vol .72）+ stone(2050Hz)/stairs(2750Hz)/earth(520Hz) 三材质 → WebAudio noise click + sine thump；`AvatarFootsteps` 只吃 footstep 事件（`AvatarVisual.drainAnimationEvents()`）。
- app.ts `e45d5522…`（211,493 B，在 c-audio-bus 310e57… 之上）：`updateAvatarFromSnapshot` dt>0 → drain → handleEvents；volume = muted?0: sfx×master；settings 即时；dispose；`window.__openworld.avatarFootsteps()`。
- 证据：unit 6/6；app e2e `footsteps.walkPlayed`（played 0→3, state walk, stone, gain .2511, volume .72, audioState running）与 `footsteps.runLouder`（3→8, run, .5383）。app 内 terrain 恒 flat（PlayerSnapshot 未接 slope）→ street=stone / stairs zone=stairs；earth 已实现/单测但 app 路径不触发。合成音，无人工听感 QA。


---

# 追加 5（W12）：回滚贴图脸/古典袍 → 披肩/内衬 + 双膝下跪叩首（2026-12-20 20:50–21:05）

用户看 W11 截图认为**贴图脸太差**、袍子也粗糙 → 回滚原脸/原服装；并指出**披风不能直挺挺挂肩上**、**B 跪拜应是双膝下跪 + 叩首**。

- **回滚**：GLB 回 `b96406d2…`（10,662,080 B，原火箭盒脸/原装）；`avatarRobe` 默认 OFF（`options.robe===true` 才开）；`robe.defaultOff` / `face.originalTextureRestored` e2e 守门。avatarRobe.ts 实验代码/测试保留。
- **披肩披在肩上**：新增 `XingzheShoulderDrape`（披肩, 9×24, 216v, y1.56→1.05，环绕肩胸）+ `XingzheCloakLiner`（披风内衬, 9×10, 90v, 后弧 ±69°, y1.46→0.08 到脚踝），均 CPU-skinned、用 cloak 绿布纹；`snapshot.covers` 2 项。主披风放大 topWidth .82 / bottomWidth 1.50 / topZ −.18 / length 1.32（hem≈.03）；cloak 单测相应更新。→ 披风甩动时有内衬兜底，不再露后背/腿。
- **双膝下跪 + 叩首**：禁掉单膝 `KneelMocap`（`useMocapKneel=false`，资产/代码保留）；procedural：pelvis −.43m、双 Calf 1.78 rad、双 Foot .62、双 Thigh ±.1 → 双膝着地；bow ×2（总 ~1.7 rad）→ 头叩向地；手仍为双臂 IK 合十当胸。`gesture.mocap` 不再 true。
- **测试**：avatar-visual-e2e **120/120**（+6 新：covers 3、kneel 双膝 2、kowtow 1）、avatar-app-e2e **72/72**（+boot.coversLoaded、worship.kneelProcedural）、avatar 单测 **62/62**。截图 17–19/13–15 等已重生成；`avatar-makeover-sheet.png` 是 W11 试作（已被回滚，留作记录）。
- **李白形象**未做：王者荣耀角色属腾讯版权/商标，仓库无授权 3D 模型/贴图；照搬有风险，建议可授权素材或原创“青莲剑仙风”。
- 备注：`app.ts` 本轮没动（pano-ui-copy 21:05 改 UI copy → `4458ac7e…`，app e2e 72/72 在该版）。W12 终态 hash：avatarVisual `7e857901…`、avatarCloak `3c44b453…`、avatarRobe `acf96008…`、GLB `b96406d2…`、manifest `fbaa6749…`。


---

# 追加 6（W12b）：披风回滚原尺寸 + 披肩弧形肩线（2026-12-20 21:18–21:22）

用户：W12 的披肩太大像绿碗 → **恢复原来披风；修正披肩位置，与肩部自然合二为一**。

- 披肩 XingzheShoulderDrape + 披风内衬 XingzheCloakLiner 默认 OFF（options.mantle/backCover === true 才开，代码留实验）；`snapshot.covers` 默认 []；e2e covers.defaultOff。
- cloak 尺寸回原：topWidth .52 / bottomWidth .84 / topZ −.13 / length 1.02。
- 肩线：`buildCloakLayout` 顶行改成肩弧 —— 中心列 (y1.43,z−.13)；外侧列 y **1.375**、z **+0.005**（从颈后向肩头下垂前包）。unit + e2e `cloak.shoulderArch` 验证。
- 结果：avatar-visual-e2e **119/119** · avatar-app-e2e **72/72**（app.ts 6daa8f5e… W15/其他改动后重跑）· avatar 单测 **62/62** · tsc 0。
- hash：avatarVisual 0445153a… · avatarCloak e8ed15a5… · avatarRobe acf96008… · GLB b96406d2… · manifest fbaa6749… · visual e2e 94de9e1f… · app e2e acbcaf98… · unit/avatarCloak 63763575…。
- 截图：shots/17-showcase-full-body.png（正面）、03-run.png；.tmp robe-back-idle.png（背面肩弧）。


---

# 追加 7（W13）：跪拜收腿 + 跑动披风稳批风（2026-12-20 21:29–21:37）

用户：跪拜时腿在后边（鞋底朝镜头）、披风/跑动闪动晃眼。

- 跪拜：Calf 1.78→1.86 rad、Foot .62→−1.1 rad（脚尖后收）、去 Thigh 外撇；实测 Foot y .005/.073 贴地，鞋底不再竖起；e2e gesture.kneelFeetOnGround。
- 跑动闪动：avatarCloak 加跑速风衰减 + 侧向速度阻尼 exp(−speed·2.4·h) + anchor 低通 τ.16s + 侧向回中弹簧（keep=1−max .09·speed），之后补 applyBodyCollision；实测 |lat| .009（原 .31）、hemSpread .098（原 .21）；e2e cloak.runCalm、unit run calm (W13)。
- 测试：avatar-visual-e2e 121/121 · avatar-app-e2e 72/72（app.ts 7fa4cf3d… 21:36 版）· avatar 单测 63/63 · tsc 0。
- hash：avatarVisual fcbcdda9… · avatarCloak af0a4ab3… · avatarRobe acf96008… · GLB b96406d2… · visual e2e 2dfaa14c… · app e2e acbcaf98… · unit/avatarCloak 3341ba51…。


---

# 追加 8（W14）：披风默认移除（2026-12-21 07:45–07:50）

用户：披风跑起来脱离身体 → 去掉。

- `AvatarVisualOptions.cloak` 改 **default OFF**（if (options.cloak) 才创建）；app 不传 → `snapshot.cloak === null`；仅 preview.ts 显式 cloak:true 供 121 项回执回归，cloak 组件保留 opt-in。
- app e2e 改为 `boot.cloakRemoved`/`photo.cloakRemoved`，删 4 项披风步骤检查，dispose 网格 Δ=8 → **70/70**；visual **121/121**；unit **63/63**；tsc 0。
- hash：avatarVisual cd583507… · preview c92e7a41… · tests/app 1a8bb86f… · app.ts f7c9d6a1…（07:46 版，非我改）· avatarCloak af0a4ab3… · GLB b96406d2…。
- 截图：app-shots/02-third-idle-visible.png、07-third-run.png（无披风）。


---

# 追加 9（W15）：跪拜小腿向后折（2026-12-21 08:39–08:43）

用户截图说跪拜腿还在后面。查明 W13 的 calf 正向把小腿折到了**前方**（Foot z +.29）。改 Calf −1.45 rad / Foot 0 → 小腿向后折：Foot z −.46/−.41、y .15/.13；膝 z −.09。正面腿被身体遮住；双膝仍着地。tsc0 · unit 63/63 · visual 121/121 · app 70/70（app.ts b79bceba… 08:41 版）。avatarVisual 53f5048d…；app-kneel-view.png 为 app 观相 full 验证图。
