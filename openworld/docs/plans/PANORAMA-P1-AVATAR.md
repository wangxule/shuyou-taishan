# 全景 P1 · 旧站「泰山行者 · 云阶」数字人 → Babylon AvatarVisual

> task-95 · 2026-12-20 · owner: pano-avatar
> 范围：**只新增文件**（未改 `app.ts` / `package.json` / 既有模块 / 世界数据；未使用 git；旧站只读）。
> 结论：旧站 v2.2 GLB（10.6 MB / 80 joints / 8 clips）已逐字节导入 `openworld/public/data/avatar/`；
> 新增 Babylon 显示模块 `src/game/avatarVisual.ts`（load / 8 clip 播放 / 速度状态选 clip / 位置-朝向-缩放 / attach / 跨淡 / dispose）；
> **31/31 单测**、**84/84 真浏览器 e2e**（console errors 0 / page errors 0）、typecheck 0 错；
> 10 张 1280×800 截图 + 3×3 contact sheet。**按 lead 指示未接 app.ts**（§5 给最小接线片段）。

> **task-95 追加（2026-12-20 下午，owner: pano-avatar；用户反馈「披风」）**：旧站披风已回迁到 Babylon
> （新 `src/game/avatarCloak.ts` + `avatarVisual.ts` 自动挂载）+ 逐帧步进/拖尾/提亮/转身跳跃测试。
> 最新数据：avatar-visual-e2e **99/99 PASS**、avatar-app-e2e **56/56 PASS**、avatar 单测 43/43（avatarVisual 31 + avatarCloak 12）、
> `npm run test:unit` 886 tests（884 pass / 2 skipped / 0 fail）、typecheck 0 错。
> **§10 为披风相关最新事实**；§0–§9 仍是 task-95 / task-96 当时快照（数字未回改）。

> **task-95 追加 2（2026-12-20 16:40–16:50，owner: pano-avatar；用户：行者动作/跪拜 + 斗笠 + 脸部特写/全身）**：
> 旧站斗笠已移植（`avatarHat.ts` + BabylonHat）；新增程序化礼仪动作 **kneel 跪拜**（3.8 s：下跪→合十俯首→hold→起身）与 **bow 作揖**（1.9 s），
> 用叠加姿态 + 两骨手臂 IK（GLB 8 clip 里没有跪/拜）。预览相机新增 face / bust / fullbody 写真机位并出图。
> **avatar-visual-e2e 111/111 · avatar-app-e2e 66/66（含 app 内 B 跪拜 / H 观相）· avatar 单测 48/48 · npm run test:unit 951 tests（949 pass / 2 skipped / 0 fail）· tsc 0**。
> **§11 为最新事实**；§0–§10 是前两轮快照（数字未回改）。**app.ts 已由 pano-avatar 在 entry-vista 冻结窗口内接上 B 跪拜 + H 观相（§11.8；app.ts sha fe357724…）**。

> **task-95 追加 3（2026-12-20 17:29–18:10，owner: pano-avatar；用户：披风贴背 + mocap 精致动效 + 跑走声效）**：
> ① 披风瞬态离背修复（avatarCloak anchor crouch-recovery rehang，§12.1）；② 跪拜改用 **mocap**：UAL1 `Fixing_Kneeling`→Rocketbox 重定向为 `KneelMocap`（5.2 s，19 轨，追加进 GLB；8 个 state-machine clips 不变，§12.2），合十由既有手臂 IK 叠加；
> ③ 脚步音：animationState footstep events → 程序化 WebAudio 合成（walk/jog/run/sprint 强度 × stone/stairs/earth 材质，§12.3），app.ts 已接（e45d5522…）。
> **avatar-visual-e2e 112/112 · avatar-app-e2e 69/69 · avatar 单测 54/54 · npm run test:unit 967 tests（965 pass / 2 skipped / 0 fail）· tsc 0**。
> **§12 为最新事实**；§0–§11 为此前快照（数字未回改）。


> ---
> **task-96 增补（2026-12-20，owner: pano-avatar-wire）**：`avatarVisual` 已接入 `src/game/app.ts`
> （`initAvatar()` 在 ready 前载入；`fixedTick`/`simulateTicks` 每 tick `updateFromPlayer(this.snapshot, FIXED_DT)`；
> 仅第三人称可见（photo / tour 隐藏）；`window.__openworld.avatar()` 调试视图；`OpenWorldApp.dispose()`）。
> **app 内真 e2e 52/52 PASS**（`tests/avatar-app-e2e.mjs`，截图 `evidence/p1-avatar/app-shots/`）。
> **§5 的“未接”状态已被 §9 取代**；§0/§5/§6 中“未接 app.ts”的表述保留为 task-95 当时快照，以 §9 为准。

## 0. TL;DR

- **资产**：`public/data/avatar/taishan-xingzhe.glb`，10,609,640 B，sha256
  `723255cb…870fe8`，与旧站 `public/v3/avatar/` 逐字节一致（同 manifest 的 sha256/bytes）。
  另复制 `avatar-manifest.json`、`PROVENANCE.md`、`LICENSES-rocketbox.md`；导入记录在
  `world-src/avatar/import-record.json` / `README.md`。
- **模块**：`src/game/avatarVisual.ts`（1105 行）：
  - `loadAvatarVisual(scene, opts)` → `LoadAssetContainerAsync` + `TransformNode` root + 8 个 `AnimationGroup`；
  - `AvatarVisual`：`setPosition/setYaw/setScale/setPose/setVisible`、`attach(parent)/detach()`、
    `playClip()`、`setSpeedState()`、`updateFromPlayer(snapshot, dt)`、`update(dt)`、`snapshot()`、`dispose()`；
  - 纯逻辑（`AvatarVisual` + `planSpeedStateClip`…）运行期**不 import Babylon**，单测用可注入 `AvatarVisualRig`。
- **速度状态**：复用既有 `src/game/animationState.ts` 的 `tickAnimation()`（单一真源阈值/时长/步态），
  `frame.clip` → `AnimationGroup`、`frame.timeScale` → `group.speedRatio`：
  idle→Idle；walk→Walk（<1.25 m/s 用 WalkSlow）；jog→RunJog；run→Run；sprint→Run；
  jump/fall/land→Jump；TurnLeft/TurnRight 默认**不自动触发**（见 §3.4）。
- **实测**（Chromium 159 / WebGL2 / d3d11，1280×800）：GLB 载入 **1238 ms**（model.loadMs 1225.3）；
  8 groups / 3 skinned primitives（7836 tris / 4982 verts）/ 1 skeleton / 80 bones / 5 textures / 3 materials；
  rest 蒙皮包围盒高 **1.812 m**，默认按旧站 `modelHeight=1.75` 归一（normalizeScale=0.96558；`setScale(1)` = 1.75 m）。
- **真浏览器 e2e**：`node tests/avatar-visual-e2e.mjs` → **PASS 84/84**，0 console error / 0 page error；
  截图 10 张 + `avatar-clip-contact-sheet.png`（3×3：Idle/Walk/Run/WalkSlow/RunJog/Sprint→Run/TurnLeft/TurnRight/Jump）。
- **未接 app.ts**：app.ts 是 pano-p1-runtime 写域且任务明确“先不抢”。接入片段 + 注意点见 §5。

## 1. 新增文件一览

| 路径 | 说明 |
|---|---|
| `public/data/avatar/taishan-xingzhe.glb` | 只读复制的 v2.2 GLB（10,609,640 B，已校验 sha） |
| `public/data/avatar/avatar-manifest.json` | 只读复制（11,174 B；8 clip 时长/naturalSpeed/loop 的漂移真源） |
| `public/data/avatar/PROVENANCE.md` | 旧站完整溯源副本（Rocketbox MIT / UAL1 CC0 / 转换公式） |
| `public/data/avatar/LICENSES-rocketbox.md` | Rocketbox 许可说明副本 |
| `world-src/avatar/import-record.json` | 机器可读导入记录：源/目标路径、hash、GLB 结构、许可 |
| `world-src/avatar/README.md` | 导入记录说明 + 复现导入命令 |
| `src/game/avatarVisual.ts` | **Babylon 适配模块**（核心 + Babylon rig + loader） |
| `tests/unit/avatarVisual.test.mjs` | 纯逻辑单测 31 条（node:test，无浏览器） |
| `tests/avatar-visual-e2e.mjs` | 真 Chromium + WebGL2 e2e，84 checks，写 evidence |
| `evidence/p1-avatar/preview.html` | 独立预览/e2e 页面（非 app；Vite dev 路径 `/evidence/p1-avatar/preview.html`） |
| `evidence/p1-avatar/preview.ts` | 预览场景（right-handed、plinth/ground、灯光/阴影）+ `window.__avatarPreview` |
| `evidence/p1-avatar/avatar-e2e.json` | e2e 结果（84 checks、samples、timings、console） |
| `evidence/p1-avatar/avatar-e2e.log` | e2e 控制台日志 |
| `evidence/p1-avatar/shots/*.png` | 10 张 1280×800 截图（9 clip / 1 pose） |
| `evidence/p1-avatar/avatar-clip-contact-sheet.png` | 3×3 clip contact sheet（2000×1526） |
| `evidence/p1-avatar/make-contact-sheet.py` | 生成 contact sheet 的 Pillow 脚本 |
| `evidence/p1-avatar/unit.log` / `unit-all.log` | 本模块单测 31/31；整套 `npm run test:unit` 823/823 |
| `evidence/p1-avatar/typecheck.log` | `npx tsc --noEmit`：空（0 错） |
| `evidence/p1-avatar/README.md` | 证据索引 + 复现命令 |
| `docs/plans/PANORAMA-P1-AVATAR.md` | 本文 |

没有修改：`src/game/app.ts`、`package.json`、`src/game/animationState.ts`、`playerController.ts`、
`world.v2`/`world.v3` 或任何世界/碰撞/渲染数据；旧站目录未写。`.tmp/` 下是过程探针，不属于交付。

## 2. 资产导入与完整性

源：`D:\project\opensource\shuyou-taishan\public\v3\avatar\`（只读），控制器参考
`src/game/avatar/AvatarController.ts`（Three.js，未导入）与 `docs/v2/M11_AVATAR.md`。

| 项 | 值 |
|---|---|
| GLB | `public/data/avatar/taishan-xingzhe.glb` · 10,609,640 B · sha256 `723255cb85166ac62a0a6732cb0add491cec7bcc02754402e1da2661c1870fe8` |
| manifest | 11,174 B · sha256 `dfaccd47673763aa6b01422ed5e4820e51cb8f410ad708c15dbbb29304f15a10` · v2.2 |
| 源一致性 | `Get-FileHash` 旧站/新站两边相等 = true；manifest.bytes / manifest.sha256 也等于实测 |
| 节点 | 82 nodes，1 scene root（`Bip01`），1 skin，80 joints（Babylon skeleton 名 `Bip01`） |
| 网格 | 1 skinned mesh / 3 primitives → Babylon 3 个 skinned Mesh（+ loader 的 0 顶点 `__root__` helper）；7,836 tris / 4,982 verts；175 morph targets |
| 材质/贴图 | 3 materials / 5 张 WebP；扩展 `EXT_texture_webp` + `KHR_mesh_quantization`（required），无 meshopt/KTX2 |
| 动画 | 8：Idle 11.6667 / Walk 1.0667 / Run 0.6 / WalkSlow 1.2 / RunJog 0.7333 / TurnLeft 2.3333 / TurnRight 2.1667 / Jump 1.6000 s |
| 许可 | 人体 + 7 段动捕 = Microsoft Rocketbox **MIT**（© 2020 Microsoft）；Jump = Quaternius UAL1 **CC0 1.0**；溯源/PROVENANCE 已随包复制 |

- **归一**：Babylon 实测 rest 蒙皮包围盒 `minY=-0.0009, maxY=1.8115, height=1.8124 m` →
  默认 `normalizeHeightM=1.75`（同旧站 `AvatarController.modelHeight` 默认），
  `normalizeScale=0.96557689`。`setScale(s)` 是乘在该 1.75 m 之上的倍数；`setScale(1)` = 1.75 m。
  传 `normalizeHeightM: null` 关闭（原始 1.812 m）。`model.bounds` 记录的是原始测量值；`model.normalizeScale` / `normalizedHeightM` 记录归一。
- 旧站 Three.js 的**程序化斗笠 + verlet 披风**（`xingzheStyle.ts` / `Cloak.ts`）**未移植**（**披风已在 §10、斗笠已在 §11 回迁**）；
  本次交付是原 GLB 的 Rocketbox 人体 + 8 段动捕 clip。
- 漂移守卫：单测重新解析 GLB JSON chunk（magic/version/length、82 nodes、80 joints、7836 tris、4982 verts、
  175 morphs、8 clip 名与 accessor 时长），并把 manifest ↔ `AVATAR_CLIP_METADATA` 逐项对比。
  注：manifest 把 Jump 的 1.6000 s 四舍五入为 1.61；Babylon `getLength()` 也是 1.6，单测按 0.011 s 容差。

## 3. 模块设计与 API（`src/game/avatarVisual.ts`）

### 3.1 结构

- **纯核心**：`AvatarVisual`（引擎无关）、`planSpeedStateClip()`、`normalizeYaw()`、`angleDelta()`、`resolveAvatarUrl()`、类型与常量。
  运行期不 import Babylon（只有 `import type`），`tests/unit/avatarVisual.test.mjs` 直接用假 rig 驱动。
- **Babylon rig**（`BabylonAvatarRig`，未导出）：建 `TransformNode` root（名 `avatar:taishan-xingzhe#N`），
  把 loader 的顶层节点挂到 root 下；`LoadAssetContainerAsync` + `import('@babylonjs/loaders/glTF/2.0')`；
  8 个 `AnimationGroup` 按 clip 名映射；`mesh.isPickable=false / receiveShadows / alwaysSelectAsActiveMesh`；
  `dispose()` → 停 group → `container.dispose()` → `root.dispose()`。
- **`loadAvatarVisual(scene, opts)`**：默认 URL `./data/avatar/taishan-xingzhe.glb`（`url` / `baseUrl` 可覆盖）；
  默认 `requireAllClips:true`（8 个期望 clip 若有缺失即抛错并列出 found）；
  默认 `autoIdle:true`（载入后立即以 weight 1 播 Idle）。失败时清理 container/root 再抛出。

### 3.2 常用 API

```ts
import { loadAvatarVisual, planSpeedStateClip, type AvatarVisual } from './avatarVisual'

const avatar = await loadAvatarVisual(scene, { visible: false })   // 默认 URL；normalizeHeightM 默认 1.75
avatar.setPosition(x, y, z)      // 脚底世界/父级局部坐标
avatar.setYaw(radians)           // 0 面朝 +Z；正 = 左转（同 app cameraForward 约定）
avatar.setScale(1.12)            // 1 = 1.75 m；>0
avatar.attach(parentNode)        // 挂到 TransformNode（局部 pose 随父变换合成）；detach()/attach(null) 回场景根
avatar.playClip('Jump')          // 直接放任意 clip；默认 loop 取 manifest，one-shot 播完自动回 Idle
avatar.setSpeedState('walk', { speed: 1.35 })   // 手动速度状态 → clip + timeScale
avatar.updateFromPlayer(snapshot, dt)           // 推荐：接 playerController 快照，自动状态机
avatar.update(dt)                // 手动模式推进跨淡；one-shot 结束 → Idle
avatar.snapshot()                // 纯数据快照（见 3.5）
avatar.dispose()                 // 释放 groups / skeleton / 3 skinned meshes
```

- `avatar.root` → root `TransformNode | null`（也可从 snapshot.model 拿模型信息）。
- `setPose({ x, y, z, yaw, scale })` 可一次改任意子集；`getTransform()` 返回拷贝。
- `attach(parent)` 的语义是 **root.parent = parent**，`setPosition/setYaw/setScale` 变成父级局部坐标；
  e2e 验证：carrier`(10,0,0), yaw π/2` + 局部 (2,0,0) → 世界 (10,0,−2)，再移动 carrier → (12,1,1)，detach 后恢复局部。
- 常量：`AVATAR_CLIP_NAMES`、`AVATAR_ASSET`、`AVATAR_SPEED_STATES`、`AVATAR_SPEED_STATE_DEFAULT_SPEED`、`DEFAULT_AVATAR_URL`、`DEFAULT_CLIP_FADE_SECONDS=0.18`。
- 约束：`yaw` 约定要求 right-handed 场景（生产 `quality.ts` 已 `scene.useRightHandedSystem = true`；e2e 同样）。
  非有限数 → `RangeError`；未知 clip → 列出可用 clip 的 `Error`；`dispose()` 后改状态的方法抛 `AvatarVisual: disposed`。

### 3.3 速度状态 → 动画（`updateFromPlayer`，推荐路径）

`updateFromPlayer(sample, dt)`：接收 `PlayerSnapshot` 的结构子集（`x,y,z,speed,yaw,vy,grounded,landed,landingSpeed,airTime`；
另可选 `slopeRadians` / `stairs`），调用既有 `tickAnimation()`（默认 `DEFAULT_ANIMATION_TUNING`），
然后应用 `frame.clip` / `frame.timeScale` / `frame.loop` / `frame.crossFadeSeconds`，并把 x/y/z/yaw 写入 pose。

**速度阈值**（`animationState.ts` 默认，滞回 + 0.06 s dwell；逐档最多一级）：

| animationState | 进入阈值 | clip（默认 bindings） | 备注 |
|---|---|---|---|
| idle | speed < 0.25 | `Idle` | loop 11.67 s |
| walk | ≥0.25 → 2.6 | `Walk` / speed<1.25 → `WalkSlow` | ts=clamp(speed/1.495 或 1.012 × 坡度因子, 0.55, 1.8) |
| jog | ≥2.6 → 4.2 | `RunJog` | natural 2.88 |
| run | ≥4.2 → 5.5 | `Run` | natural 5.839 |
| sprint | ≥5.5 | `Run`（复用 Run clip） | |
| jump / fall / land | grounded / vy | `Jump`（loop=false） | 见 §6 限制 |
| turn | 仅 `enableTurnInPlace: true` | `TurnLeft` / `TurnRight` | 默认关，见 §3.4 |

B5 档实测（dwell 后）：1.35 m/s → walk `Walk` ts **0.9030**；2.2 → walk；3.4 → jog `RunJog` ts **1.1806**；
5.0 → run `Run` ts **0.8563**；6.0 → sprint `Run` ts **1.0276**；0.8 → `WalkSlow` ts **0.7905**；
0 → idle `Idle` ts 1。e2e 从 idle 以 6.0 起步看到
`idle→walk→jog→run→sprint`（tick 0/3/7/11/15；clip `Idle→Walk→RunJog→Run→Run`，滞回/dwell 生效）。

坡度：`slopeRadians` 进 `tickAnimation` → timeScale × (1 + clamp(slope, ±0.45)×0.5)、lean，terrain/stateKey（`walk_uphill` 等）；
`stairs:'up'|'down'` → `stairsUp` / `stairsDown`。单测覆盖。

**手动路径**：

- `setSpeedState(state, { speed?, fadeSeconds? })`：state ∈ `idle|walk|jog|run|sprint`，
  `planSpeedStateClip()` 用同一套 `clipBindings` / `clipMetadata` / `walkSlowBelowSpeed` / min/maxTimeScale 选 clip 与 ts；
  `speed` 省略时用 B5 档默认（1.35 / 3.4 / 5.0 / 6.0）。**不运行** state machine；之后调 `updateFromPlayer` 即恢复自动路径。
- `playClip(clip, { loop?, speedRatio?, fadeSeconds?, restart? })`：任意 8 clip；loop 默认取 `AVATAR_CLIP_METADATA`（Turn*/Jump 为 false）。
  手动 one-shot 播完，`update(dt)` 检测 `isClipPlaying()==false` 后自动 crossfade 回 Idle（e2e：TurnLeft 800 ms 仍在播、约 2.3 s 后回 Idle；Jump 约 1.6 s 后回 Idle）。

### 3.4 跨淡（crossfade）与 Turn 的取舍

- 默认跨淡 0.18 s（state machine 的 `frame.crossFadeSeconds`：locomotion 0.18 / jump 0.08 / land 0.06 / turn 0.10）。
  核心维护一个 `fadeFrom → clip`：新 clip `start weight=0`，旧 clip weight 1→0、新 clip 0→1（线性，每帧写
  `AnimationGroup.weight`，Babylon 的 weighted late-animation 合并），结束时 `stop` 旧 group。
  e2e 真实 0.3 s 跨淡中段抓到 `{Idle:0.778, Walk:0.222}`、两个 group 都 started；结束 `{Walk:1}`、仅 Walk started。
  snapshot 的 `weights` / `fade{from,to,progress}` 可见；快速连续换 clip 会停掉更老的 fade 源。
- **Turn 默认关闭**：TurnLeft/TurnRight 的 pelvis 会原地转 ±90°；旧 Three 控制器在 `root.rotation.y` 减 pelvis yaw 做补偿，
  Babylon 版 P1 未移植该补偿，所以 `updateFromPlayer` 默认把 `turnRate` 传 0（不自动进 turn）。
  `playClip('TurnLeft')` / `playClip('TurnRight')` 仍可显式播放（调用方自行改 heading）；
  `enableTurnInPlace: true` 可启用自动 turn 状态（单测覆盖 yaw 差分 → `TurnLeft` → 回 idle），**但无补偿，属 opt-in 实验**。
- 手动 `playClip('Jump')` 与 `updateFromPlayer` 的 jump/fall/land 共用 `Jump` clip；state machine 的
  `fall` / `land` 绑定同一个 Jump clip，因此 clip 相同不重启（jump→fall→land 连续播）；到 `land` 后按
  `landDuration`（0.12–0.30 s）回 idle（e2e：jump tick0 → fall 32 → land 64 → idle 79）。

### 3.5 `snapshot()` 字段

`version, ready, disposed, mode('player'|'speedState'|'clip'|null), visible, pose{x,y,z,yaw,scale}, parent, clip, loop, timeScale,
clipTime, weights, fade{from,to,progress}, transitions, state, stateKey, terrain, speed, speedState, turnRate, airborne,
clips[], model{url,loadMs,meshes,skinnedMeshes,triangles,vertices,skeletons,joints,materials,textures,clips,clipDurations,bounds,normalizeScale,normalizedHeightM}`。

- `pose.scale` 是**公开倍数**（1=1.75 m）；Babylon root 实际 scaling = `pose.scale × model.normalizeScale`。
- `mode='player'` 时 `state/stateKey/terrain/speedState/turnRate/airborne` 来自 `AnimationFrame`；手动路径为 null（speedState 除外）。
- 拷贝防御：修改返回的 pose/weights/clips 不影响内部状态（单测）。

### 3.6 场景接入约定

- 必须 right-handed（`scene.useRightHandedSystem=true`，生产 `quality.ts` 已设）。Babylon 9.40.0。
- root 节点下会挂 loader 的顶层节点（实测为 80 个骨骼镜像 TransformNode / `Bip01` / `m009…` 等 + 3 个 skinned Mesh + `__root__` helper）；
  模块不依赖层级细节，只整体挂到 root 下。
- `model.meshes` 只数**有顶点的几何 mesh**（3 = 3 个 skinned primitives）；`container.meshes` 另有 0 顶点的 `__root__` helper。
- 场景里其它 mesh 的计数会因 loader 的 80 个 TransformNode 增加（e2e before transformNodes 0 → after 84）。`dispose()` 会移除 8 groups、3 skinned mesh、1 skeleton、80 bones。

## 4. 测试与证据

### 4.1 单测（`tests/unit/avatarVisual.test.mjs`，31 条）

```bash
cd openworld
node --experimental-strip-types --test tests/unit/avatarVisual.test.mjs
# 31 tests · 31 pass · 0 fail（evidence/p1-avatar/unit.log）
```

覆盖：① 资产身份（sha/bytes/manifest ↔ 常量、raw GLB 82 nodes/80 joints/7836 tris/4982 verts/175 morphs/8 clip 名与时长、
manifest ↔ animationState 元数据漂移、provenance/license 文件）；② `planSpeedStateClip`（idle/WalkSlow/Walk/RunJog/Run/sprint、
1.25 边界、ts clamp 0.55/1.8、自定义 clipBindings）；③ yaw 归一/最短角差/URL 解析；④ 构造与 `setPosition/setYaw/setScale/setPose/setVisible`、
非法值、attach/detach、snapshot 防御拷贝；⑤ `playClip`：默认 loop、ts、未知 clip、同 clip 更新 speedRatio/restart；
⑥ 0.18 s 跨淡逐 tick 权重（0.5/0.5 → 完成 stop 旧 clip）、跨淡中再切换；⑦ 手动 one-shot 播完自动 Idle；
⑧ `setSpeedState` 各档与 timeScale、默认速度、手动 update 推进 clipTime；⑨ `updateFromPlayer`：6 m/s 全链三档 dwell、
5→3.4→1.35→0.8→0 逐档 clip/ts、滞回与 dwell 防抖、pose/scale、坡度 timeScale+terrain/stateKey（含 2° 退出）、stairs stateKey、
jump→fall→land→idle、turn 默认禁用、`enableTurnInPlace` 的 TurnLeft 与松手回 idle、dt=0 合法性；⑩ dispose/idempotent/后续抛错；JSON-safe。
**未在单测中 import Babylon**（纯核心路径）。

整套回归：`npm run test:unit` → **823/823 pass**（`evidence/p1-avatar/unit-all.log`；原来的 823 个，未把新单测追加到 package.json 的列表）。
`npx tsc --noEmit` → 0 输出（`evidence/p1-avatar/typecheck.log`）。`npm run check:e2e` 未重跑（不在本任务写域）。

### 4.2 真浏览器 e2e（`tests/avatar-visual-e2e.mjs`，84 checks）

前提：dev server `http://127.0.0.1:4180`（`npm run dev`）在跑；Playwright 1.61.1 与本机 Chrome（可用
`OPENWORLD_URL` / `PLAYWRIGHT_MODULE` / `PLAYWRIGHT_CHROMIUM` 覆盖）。
驱动独立页面 `/evidence/p1-avatar/preview.html`（不加载 app.ts；right-handed Babylon 场景 + plinth/ground + 方向光 + 2048 阴影贴图）。
记录里的 `consoleWarnings` 为空；`consoleErrors` / `pageErrors` 为空。

```bash
node tests/avatar-visual-e2e.mjs
# AVATAR E2E PASS 84/84 checks · console errors 0 · page errors 0
# → evidence/p1-avatar/avatar-e2e.json + shots/*.png
```

| 组 | 数量 | 关键断言（实测） |
|---|---:|---|
| boot | 1 | preview API 就绪 |
| load | 15 | ready；right-handed；8 group 全名；3 skinned / 7836 tris / 4982 verts / 80 joints / 3 materials / 5 textures；clipDuration 对齐 manifest；bounds 1.812 m；高度归一 1.75（0.96558）；仅 Idle started & weight 1；root `avatar:taishan-xingzhe#1`；载入 1238 ms |
| idle | 2 | 0.51 s 内 clipTime 0.613→1.123；`Bip01 Head` quat Δ0.016 rad（动画真的在动） |
| speed-* | 15 | walk→Walk ts .9030；run→Run ts .8563；walk(.8)→WalkSlow ts .7905；jog→RunJog ts 1.1806；sprint→Run ts 1.0276；每档仅该 group started、weight 1、loop true、clipTime 前进 |
| clip | 9 | TurnLeft/TurnRight/Jump：开始 clip=loop=false；800 ms 仍在播（clipTime≈0.79）；播完自动回 Idle（~2.3/2.2/1.6 s） |
| fade | 4 | Idle→Walk 0.3 s 中段 weights {Idle:0.778, Walk:0.222}，两 group started；结束 {Walk:1}、仅 Walk started |
| pose | 8 | setPosition (5,.25,−3) → origin 相等；yaw π/2→+X、π→−Z、−π/2→−X（|scale| 归一后）；setScale(2) → scaleFromMatrix 1.931=2×0.9656；visible 切 root.enabled；reset 归位 |
| attach | 7 | parent='avatar-carrier'；局部 (2,0,0)+carrier(10,0,0,yaw π/2) → world (10,0,−2)、forward +X；移动 carrier→(12,1,1)；detach 回局部 |
| player | 10 | 6 m/s：idle→walk→jog→run→sprint（ticks 0/3/7/11/15；Idle/Walk/RunJog/Run/Run）；ts 1.0276；clipTime 0→0.31；5→run、3.4→jog、1.35→walk、0.8→WalkSlow、0→idle；dwell≥3 tick |
| jump | 4 | states jump→fall→land→idle（tick 0/32/64/79）；jump/fall/land 都 clip=Jump & loop=false；airborne true/true/false；结束 Idle weights {Idle:1} |
| playerPose | 3 | updateFromPlayer 写 x2.5,y.25,z−1.5,yaw.6 → origin 相等；forward 单位向量 (0.5646,0,0.8253)=sin/cos(.6)；状态 walk ts .903 |
| dispose | 4 | groups 8→0；skinned 3→0、skeleton 1→0、bones 80→0；meshes 7→3（只剩 ground/plinth/rim）；snapshot Null |
| console | 2 | console errors 0；page errors 0 |

### 4.3 截图与 contact sheet

`evidence/p1-avatar/shots/`（1280×800，真实 WebGL2 画面；每张左上 HUD 写着当前 clip/state/timeScale/pose）：

- `01-idle.png`、`02-walk.png`、`03-run.png`、`04-walkslow.png`、`05-runjog.png`、`06-sprint-run.png`
- `07-turnleft.png`、`08-turnright.png`、`09-jump.png`、`10-pose-position-yaw-scale.png`（x0.8 z0.5 yaw0.45 scale1.12）
- `avatar-clip-contact-sheet.png`：3×3 拼图（2000×1526，638,900 B，sha256 `a2f80126…590d`）— 9 个 clip 的可见姿势各不相同。

注：预览里的 plinth/地面材质/灯光/阴影只在 `evidence/p1-avatar/preview.ts`（证据场景），**不属于** `avatarVisual.ts`；
模块只负责载入 + 骨骼动画 + 变换，不带灯光/相机/地面，也不自动 cast shadow（接入方可自行把 `avatar.root` 下 mesh 加 shadow caster）。

## 5. 接入 `src/game/app.ts`（task-95 时未做；**task-96 已落地，见 §9**）

> **task-96 已按本节 + 下述扩展落地**：最终实现、实测数字、e2e 与截图见 **§9**。下面保留 task-95 当时的最小接线草案。

任务明确“先不抢 app.ts”（pano-p1-runtime 正在改该文件）。最小接线（约 12 行，供 lead 在 freeze 后接）：
```ts
import { loadAvatarVisual, type AvatarVisual } from './avatarVisual'
// class OpenWorldApp 字段:
private avatarVisual: AvatarVisual | null = null
// init(): createRenderer(...) 之后（this.scene 已设；this.ready 之前任意时机）
void loadAvatarVisual(this.scene, { visible: false }).then((v) => { this.avatarVisual = v })
// frame(): 在 updateCameraFromState(dt) 之后、this.scene.render() 之前（当前约 app.ts:2131–2134）
if (this.avatarVisual && this.snapshot) {
  this.avatarVisual.updateFromPlayer(this.snapshot, dt)      // dt = 帧 dt（app 已 clamp 0.25），不要用 FIXED_DT
  this.avatarVisual.setVisible(this.cameraMode === 'third')  // 仅第三人称显示；photo/tour 可自行排除
}
// dispose(): this.avatarVisual?.dispose()
```

注意：
- `this.snapshot` 是 `PlayerSnapshot`（x/y/z=脚底、speed、yaw=相机 yaw、grounded/vy/landed/landingSpeed/airTime），结构上可直接传；
  若 `snapshot` 尚未初始化（title screen）就先判断存在。`this.cameraMode==='third'`（V 切）时才有必要显示；
  调用 `updateFromPlayer` 可以一直做（保持状态机连续），只是 first-person 时 hide。
- `updateFromPlayer` 把 `snapshot.yaw` 当作朝向（=镜头前方）。侧移/后退时角色仍面朝镜头方向；
  若想面向移动方向：`const yaw = Math.atan2(snapshot.vx, snapshot.vz); this.avatarVisual.updateFromPlayer({ ...snapshot, yaw }, dt)`（速度>0.5 时）。
  模块不自动做，因为 PlayerSnapshot 没有独立 heading 字段。
- 第三人称相机 spring-arm 的 pivot 1.55 m / 眼高 1.62 与 avatar 1.75 m 相配；物理胶囊仍是 `PLAYER_HEIGHT=1.72`（未改）。
- photo/tour 模式下 `cameraMode` 可能仍为 third；是否隐藏 avatar 由接入方选（如 `!photo.active && !tourCameraOwned()`）。
- 如果 lead 希望我接 app.ts / 加 `package.json` 的 `test:unit` 项（`tests/unit/avatarVisual.test.mjs`），请 ping 我并确认写窗口；本文件不动。
- 接入后建议补一条 app 内真 e2e：`?camera=third` → 有 avatar / clip 随速度变 / 0 console error（本任务未做，不能宣称已接入可用）。

## 6. 已知限制 / 未宣称

1. ~~**未接入 app.ts**~~ **task-96 已接入**（见 §9）：app 内真 e2e 52/52、第三人称截图 + 像素 A/B 证据；旧 preview 证据仍保留。剩余未做：中端 GPU 帧率/内存、tour/overview 下的 avatar e2e（photo 已测隐藏）。
2. ~~未移植斗笠~~：**斗笠已于 §11 回迁**（`avatarHat.ts` + BabylonHat；GLB 本身无帽）。**披风已于 §10 回迁**（都不在 GLB 里，是程序化 mesh）。
3. **Turn 默认不自动**：TurnLeft/TurnRight 需 `playClip` 手动（或 `enableTurnInPlace:true` opt-in，无 pelvis-yaw 补偿）；自动路径不会出现 turn 状态（单测验证 rapid yaw 仍 idle；e2e 的 player 链也只出现 locomotion + jump 状态）。
4. **jump/fall/land 都用 Jump clip**：`land` 持续时间默认 0.12–0.30 s（animationState），短于 1.6 s 的 Jump clip；落到 Idle 时可能截断落地恢复。可用 `tuning@{ landSoftDuration, landHardDuration }` 调。无独立 fall/land clip、无 root motion、无脚 IK、无表情/175 morph 驱动。
5. **朝向**：`updateFromPlayer` 直接使用 `snapshot.yaw`；不会自动 face velocity；也不对 root 施加 slope lean / turn bank（`frame.leanRadians` / `frame.bankRadians` 未应用到骨骼，snapshot 也不含这两个字段）。
6. **normalize 1.75 m** 来自对 Babylon 蒙皮 rest 包围盒（1.812 m）的缩放（旧站 Three 的 Box3 结果也不保证逐位一致）；若下游对身高有硬约束，请以 `model.normalizeScale` 或实测为准。
7. **跨淡**是 group weight 线性混合（0.18 s 默认），没做匹配相位/滑步修正；快速连续切换会丢弃更老的 fade 源（避免三组权重叠加）。
8. **性能/移动端**：只测 headless Chrome + d3d11，1280×800；未跑中端 GPU 帧率/内存；10.6 MB GLB 冷载 ~1.2 s（本地 dev server）。多实例/重复加载未测。
9. **错误路径**：`requireAllClips` 缺失、网络失败、WebGL 不可用 没有浏览器级 e2e（代码会清理并抛出）；单测覆盖未知 clip/非法参数/dispose 后调用。
10. **包集成**：没改 `package.json`（`test:unit` 仍是 823 条，不含新单测）；没改 `tsconfig`（evidence 的 `preview.ts` 不在 typecheck 范围，e2e 真实运行验证）。
11. `model.meshes=3` 指几何 mesh；loader 的 `__root__` 空 mesh 与 80 个骨骼 TransformNode 仍在 scene/transformNodes 计数中（dispose 后清掉）。
12. 未做 LOD、阴影配置、碰撞代理、语音口型（披风物理见 §10）；无旧站 Three `AvatarController` 的 all behaviors（turn/pelvis 补偿/faceMovement/slope lean 写 root）逐项等价复刻；只保证 §3 列出的行为有测试。

## 7. 复现命令

```bash
cd D:\project\opensource\shuyou-taishan\openworld

# 1) 单测（31/31）
node --experimental-strip-types --test tests/unit/avatarVisual.test.mjs

# 2) typecheck（0 错）
npx tsc --noEmit

# 3) 真浏览器 e2e（需要 4180 dev server 已起；独立 preview 页，不依赖 app.ts）
#    终端 A: npm run dev     （http://127.0.0.1:4180）
#    终端 B:
node tests/avatar-visual-e2e.mjs

# 4) 手动预览（浏览器打开）
#    http://127.0.0.1:4180/evidence/p1-avatar/preview.html
#    控制台: window.__avatarPreview.load() → .setSpeedState('run',{speed:5}) / .playClip('Jump') / .snapshot()

# 4b) app 内 avatar e2e（task-96；需要 4180 dev server 在跑）
node tests/avatar-app-e2e.mjs
node --experimental-strip-types --test tests/unit/avatarWiring.test.mjs

# 5) 重新生成 contact sheet（可选；用 bundled Python + Pillow）
& 'D:\tool\dsh-home\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe' evidence/p1-avatar/make-contact-sheet.py
```

可选（未做，征求 lead）：把 `tests/unit/avatarVisual.test.mjs` 追加到 `package.json` 的 `test:unit` 列表；补 `avatar:test` / `avatar:e2e` script。

## 8. 交付清单 / 复核入口

- 资产：`public/data/avatar/{taishan-xingzhe.glb,avatar-manifest.json,PROVENANCE.md,LICENSES-rocketbox.md}`；`world-src/avatar/{import-record.json,README.md}`
- 模块：`src/game/avatarVisual.ts`；单测：`tests/unit/avatarVisual.test.mjs`；e2e：`tests/avatar-visual-e2e.mjs`
- 证据：`evidence/p1-avatar/avatar-e2e.json`（84/84）、`avatar-e2e.log`、`unit.log`、`unit-all.log`、`typecheck.log`、
  `shots/` 10 图、`avatar-clip-contact-sheet.png`、`README.md`
- 文档：本文 `docs/plans/PANORAMA-P1-AVATAR.md`
- 无 git 操作。旧站只读。无 app.ts / package.json / 既有 src 修改。

## 9. task-96 增补：接入 `src/game/app.ts`（第三人称可见）+ app 内 e2e

> 2026-12-20 · owner: pano-avatar-wire · 前置：task-95 模块已 ready。
> 用户问「数字人为何不进场景」→ 根因：`avatarVisual` 模块此前未接 app（task-95 只交模块 + 独立 preview 页）。
> 本次把 **泰山行者 · 云阶** 接到真实 app 的 `PlayerSnapshot` 上，并补 app 内真 e2e。

### 9.1 接线（`src/game/app.ts`，+203 行 / -1 行；`avatarVisual.ts` +`shouldShowAvatar`）

| 点 | 实现 |
|---|---|
| import | `loadAvatarVisual, shouldShowAvatar, type AvatarVisual, type AvatarVisualSnapshot` |
| boot | `init()` 在 `this.ready = true` 之前 `await this.initAvatar()`：`loadAvatarVisual(this.scene, { visible: false })`。GLB 载入 ~0.77–0.80 s（boot 从 ~0.3 s → ~1.5 s；载入阶段文案「载入泰山行者…」）。失败隔离：`avatarLoadState='error'` + `errors.push('avatar-load: …')` + console.warn，不阻断行走 |
| 每 fixed tick 驱动 | `fixedTick()` 与 `simulateTicks()` 写入 `this.snapshot` 之后各调一次 `updateAvatarFromSnapshot(FIXED_DT)` → `avatar.updateFromPlayer(this.snapshot, FIXED_DT)` —— **同一份 B5 PlayerSnapshot**（x/y/z/yaw/speed/vy/grounded/landed/landingSpeed/airTime） |
| dt=0 贴 pose | `resetPlayer()` / `restorePlayerAtS()` / `teleportAtS()` / `setView()` 写 snapshot 后 `updateAvatarFromSnapshot(0)`（只同步 pose，不推进状态机） |
| 可见性规则 | `avatarShouldBeVisible()` → `shouldShowAvatar({ cameraMode, photoActive: state==='photo', tourCameraOwned: tourCameraOwned() })`：**仅第三人称可见**；photo 自由相机 / guided·orbit 导览隐藏；第一人称隐藏但 `updateFromPlayer` 照常每 tick 跑（切回第三人称状态连续） |
| 可见性同步 | `frame()` 每次 `scene.render()` 前 `syncAvatarVisibility()`（去重，只在变化时 `setVisible` → root.setEnabled）；另在 `setCameraMode()` / `photoEnter()` / `photoExit()` / 初始载入时即时同步 |
| 调试 API | `window.__openworld.avatar()` → `AvatarDebugInfo` = `AvatarVisualSnapshot` + `loadState` / `error` / `shouldBeVisible` + `scene` 现场证据：`rootEnabled`、`geometryMeshes`、`enabledMeshes`、`activeMeshes`、`bones`、`screenBox{x0,y0,x1,y1,onScreen}`（投影后的屏幕包围盒） |
| dispose | `OpenWorldApp.dispose()`（幂等）：`avatar.dispose()`（停 8 groups → `container.dispose()` → `root.dispose()`）+ `avatarLoadToken++` 防 in-flight 晚挂；之后 `avatar()` → null，渲染循环/状态机继续（无 avatar） |

- **未改** `cameraRig.ts` / `camera.ts` / `playerController.ts` / 世界数据 / `package.json`（`tests/unit/avatarWiring.test.mjs` 独立运行，未追加进 `test:unit` 列表）。
- 无 git 操作。

### 9.2 第三人称初始能看到角色（实测，未改相机参数）

- `?camera=third` 启动：b5 camera `mode=third`、`armLength=desiredArmLength=4.2107`（=√(4.2²+0.3²)）、`blocked=false`、pivot = 脚上 1.55 m；
  `avatar()` screenBox = `{x0:553,y0:372,x1:640,y1:627,onScreen:true}`（87×255 px，中心 (597,500) ≈ 画面中心 640×400 的下方中央），**title 屏就 visible=true**。
- 默认第一人称（无 `?camera`）启动 → avatar 隐藏（enabledMeshes 0 / activeMeshes 0）；点「开始行走」→ 按 `V` → `cameraMode=third` → 立刻 visible=true、enabledMeshes=3、activeMeshes=3、screenBox 同上、arm 4.2107 且 `blocked=false`。
- `?panorama=1&camera=third`（岱庙 s≈1 出生点）probe：avatar 也 visible、screenBox onScreen、arm 4.2107 未 blocked（未纳入 52-check e2e，属额外探针）。
- 结论：接线后第三人称相机**一开始就能看到角色**（无需改 cameraRig / pitch / 初始朝向）；第一人称仍隐藏（相机在头部内）。

### 9.3 app 内真 e2e（`tests/avatar-app-e2e.mjs`，**52/52 PASS**，console errors 0 / page errors 0）

`node tests/avatar-app-e2e.mjs` → `evidence/p1-avatar/app-e2e.json` + `app-e2e.log` + `app-shots/` 11 图。
真实 Chromium/WebGL2 + 真 `?camera=third` app + `#start-btn` 真点击（pointer lock）+ 真 WASD/Shift/V 键。

| 组 | n | 关键断言（本次实测） |
|---|---:|---|
| boot | 11 | ready 1549 ms；avatar loadState=ready；clip Idle / state idle / mode player；tris 7836 / verts 4982 / joints 80 / skinned 3 / clips 8 / 1.75 m；rootEnabled=true、geometryMeshes=enabledMeshes=activeMeshes=3、bones 80；screenBox 553..640×372..627 onScreen；pose=state 逐位相等；arm 4.2107 blocked=false；title 屏 visible；idle clipTime 0.216→0.65 |
| start | 2 | startForTest → screen playing；仍 visible / 3 active / Idle |
| photo | 5 | photoEnter → screen photo、`body.photo-mode`；**avatar 隐藏**（visible=false、rootEnabled=false、enabled/active=0、clip 仍 Idle）；photo 机位 = 第三人称机位（position 相等，yaw |Δ|<0.002，fov 1.18）；**像素 A/B**：同一相机，隐藏 avatar 后阈值 64 的变化 12598 px 中 11670 落在 screenBox 内（占 box 52.0%），box 外 928 / 267560 = 0.347%，左右同尺寸 control 0.38% / 0.11%（≥15× 对比），变化质心 (598,495) vs box 中心 (596,500)；photoExit 恢复 visible+3 active |
| walk | 7 | 真 pointer lock（lock true）→ W 1.2 s：speed 2.195、state walk / clip Walk / ts 1.468；pose≡snapshot；moved 2.50 m；visible 3 active；clipTime 0.583→0.962 |
| run | 3 | +Shift 1.1 s：speed 4.988、state run / clip Run / ts .854；visible 3 active |
| stop | 1 | 松键 1.5 s：speed 0、state idle / clip Idle / weights{Idle:1} |
| first / third | 2 | V → first：cameraMode first、visible=false、enabled/active 0；再 V → third：visible=true、3 active、screenBox onScreen |
| sim | 6 | reset → pose 贴 snapshot，snapshot.landed ⇒ 一次 land/Jump 拍后 settle Idle；`simulate(1.2,{speedTier:'run'})`：72 ticks、s 1654.6→1659.6、afterSim state=run/clip=Run、transitions 9→12、pose≡state、speed 4.988；1600 ms 后回 Idle |
| teleport | 1 | `teleportAtS(1700,0)` 同步返回的 state 与 avatar pose/yaw 逐位相等（dt=0 快照，不等下一 tick） |
| dispose | 4 | scene: skinned 3→0、skeleton 1→0、animationGroups 8→0、meshes 146→142（3 skinned + `__root__`）、transformNodes 490→406；`avatar()`=null；再调 dispose 不抛；state.ready 仍 true；无新 errors |
| default | 6 | 新 context 无 `?camera`（第一人称）：avatar 隐藏（enabled 0）、状态机仍在跑（Idle）；点 `#start-btn`（pointer lock true）→ V：third、visible、3 active、screenBox 553..640×372..627、arm 4.2107 blocked=false；0 errors |
| final | 4 | consoleErrors 0、pageErrors 0、api errors 0、截图 11 张 |

**像素 A/B 做法**（为什么能证明“在截图里真的看得到”）：photo 模式用同一台相机（seed 自第三人称 camera pose），且按规则隐藏 avatar；
同机位截 `02-third-idle-visible.png`（有角色）与 `03-photo-same-camera-avatar-hidden.png`（无角色），
在**同一页 offscreen canvas** 里解码比对（不开第二个 tab：Chromium 会节流后台页 rAF + 拒绝 pointer lock）。
`04b-avatar-ab-crop.png` 是角色 box 左右并排（有/无）；`05-avatar-pixel-diff.png` 阈值 64 的差异图（红色 = 变化）。
统计量见 `evidence/p1-avatar/app-e2e.json` → `samples.photoAB`。

### 9.4 证据 / 复现（task-96 新增）

| 文件 | 说明 |
|---|---|
| `tests/avatar-app-e2e.mjs` | app 内真浏览器 e2e（52 checks；`evidence/p1-avatar/app-e2e.json`） |
| `tests/unit/avatarWiring.test.mjs` | **5** 条：`shouldShowAvatar` 真值表 + app.ts 接线静态守卫（每 tick/可见性/dispose/debug API） |
| `evidence/p1-avatar/app-e2e.json` / `app-e2e.log` | 52/52 PASS；consoleErrors 0 / pageErrors 0；inputs 含 app.ts/avatarVisual.ts/GLB sha256 |
| `evidence/p1-avatar/app-shots/` | 11 图：01-third-title、02-third-idle-visible、03-photo-same-camera-avatar-hidden、04b-avatar-ab-crop、05-avatar-pixel-diff、06-third-walk、07-third-run、08-first-person-avatar-hidden、09-third-after-sim-idle、10-after-dispose、11-v-toggle-third-person-default |
| `evidence/p1-avatar/unit-wiring.log` | avatarWiring 5/5 |
| `evidence/p1-avatar/unit.log` | avatarVisual 31/31（未回归） |
| `evidence/p1-avatar/typecheck.log` | `npx tsc --noEmit` 0 错（空） |
| `evidence/p1-avatar/build.log` | `npm run build`：**编译成功**（✓ built in 1.57 s）后被 PWA 新鲜度插件拦下 —— 见 §9.5（world freeze 阻塞） |

```bash
cd D:\project\opensource\shuyou-taishan\openworld
# 需要 4180 dev server（npm run dev）在跑
node tests/avatar-app-e2e.mjs
node --experimental-strip-types --test tests/unit/avatarWiring.test.mjs
npx tsc --noEmit
```

### 9.5 回归 / 门（world 回滚冻结后最终态，2026-12-20 13:07）

> 12:53–13:15 pano-daimiao-routefix 曾做 baseline rebuild 改 `world.v2.json`（contentHash `0002000d…`）导致短暂 810→811/823、build 被 pwa-chapters stale 拦；
> **13:15 已回滚 canonical**（world.v2 sha `fc28790c…` / contentHash `deb17775e7544583`、world.v3 `571bc4a2…`、full-profile `f3e1fc83…`）。
> 回滚后重跑：**test:unit 828/828、build exit 0、app e2e 52/52、B1 gate 29/29 PASS**。

| 验证 | 结果 | 证据 |
|---|---|---|
| `npm run test:unit`（含新 `avatarWiring` 5） | **828/828 PASS**（823 + 5；0 fail） | `evidence/p1-avatar/unit-all.log` |
| `npm run build` | **exit 0**：`✓ built in 1.52 s`；`[pwa] pwa-build.json: build b-6ec0b0446042 · world deb17775e7544583 · precache 220 urls` | `evidence/p1-avatar/build.log` |
| app 内 e2e（canonical world 重跑） | **52/52 PASS**（0 console/page errors） | `evidence/p1-avatar/app-e2e.json` |
| panorama e2e 回归（输出到 `.tmp`，未覆盖 task-94 证据） | **88/88 PASS**（0 console/page errors） | `evidence/p1-avatar/regression-panorama-e2e.json` / `.log` |
| `npx tsc --noEmit` | 0 错（空） | `evidence/p1-avatar/typecheck.log` |
| avatarVisual / avatarWiring 单测 | 31/31 · 5/5 | `unit.log` · `unit-wiring.log` |
| **B1 gate** | **29/29 PASS**（0 fail / 0 notDone） | `evidence/b1-gate-report.json`（sha `01f48559…`；`npm run check:b1` 重跑后） |

**B1 app-only amend（已完成）**
- pre-amend gate：28/29 FAIL，唯一 mismatch `appTsSha256`（17/18 hashes，metaOk=true、assertionsOk=true）→ `evidence/p1-avatar/b1-gate-pre-amend.json`。
- `evidence/b1-arc-reparam.json`：`inputs.final.appTsSha256` `dfe7fe23…` → **`ce9484feff58dec3a058bc866b20395f87a6d2eba3532bfba108c52a1cbbc869`**；`lastAmendedBy='pano-avatar-wire (task-96)'`；新增 `p1AvatarWire` 块（changed / evidence / archive / preAmendGate）；`p1PanoramaCourtyard.supersededBy='p1AvatarWire'`；ledger sha `9af7d2fe…` → `876fb1b7e7ebb7cb…`。
- archive：`evidence/b1-arc-reparam.s14-p1-avatar-archive.json`、`evidence/b1-gate-report.s14-p1-avatar-archive.json`、`evidence/b1-gate-report.s14-p1-avatar-preamend.json`。
- post-amend gate：**29/29 PASS**，`evidence.snapshotChain` PASS 18/18 hashes → `evidence/b1-gate-report.json` + copy `evidence/p1-avatar/b1-gate-post-amend.json`。
- 只改 `inputs.final.appTsSha256`（+ 说明块）；world / geometry / collision / nav / visual / walk evidence 未动；不声称新 B1 walk 证据。**B6/C/D/E/F gate 重绑未做**（lead：统一后做）。

**其它**
- `package.json`：`test:unit` 列表追加 `tests/unit/avatarWiring.test.mjs`（823 → 828）；`tests/unit/avatarVisual.test.mjs`（31）仍独立运行（task-95 原样，未进 test:unit）。
- 接线期间修掉的唯一既有单测回归：`avatarLoadToken` 的子串 `token` 命中 `cAppExtend.test.mjs` 的「no extension content ids hardcoded」→ 改名 `avatarLoadSeq`（app.ts + avatarWiring.test.mjs）；cAppExtend 22/22 恢复。
- 仍未做：B6/C/D/E/F gate 重绑（task-93 域，lead 统一部署）；中端 GPU 帧率/内存测量；tour/overview 下 avatar 隐藏仅有规则+代码路径，无独立 e2e（photo 已测）。


## 10. 披风回迁 + 动效调优（2026-12-20 下午，owner: pano-avatar；用户反馈）

> 用户第一轮：「数字人的披风去掉了吗？最好带着披风，披风动效可以再处理下。特别是转身，跳跃等随身体的动画。」
> 用户第二轮：「现在这个披风效果不好，颜色偏暗，与跑动动画不协调，感觉很卡顿。」
>
> 结论：旧站 Three.js 的 9×12 verlet 披风（`Cloak.ts` + `xingzheStyle.makeCloakTexture()`）已移植为 Babylon 版并**默认随 avatar 加载**；
> 逐条处理了颜色/跑动/卡顿/转身/跳跃。**app.ts 未由 pano-avatar 修改**（task-108 的 pano-walkfix 在 16:20 改过 app.ts 是 s≈8040 走测修复的另一条线）。

### 10.1 增量改动（全部本轮）

| 路径 | 改动 |
|---|---|
| `src/game/avatarCloak.ts`（新，837 行） | 纯逻辑 verlet 布料：layout/constraints/tether/collision/wind/trail + 纹理绘制；**无 Babylon runtime import** |
| `src/game/avatarVisual.ts`（1105 → 1470 行） | `cloak` 选项（默认 true）；`AvatarCloakRig` + `snapshot.cloak`；`BabylonCloak` / `createBabylonCloak()`（mesh/贴图/材质/observer）；`syncCloak()` |
| `tests/unit/avatarCloak.test.mjs`（新，12 条） | 布料纯逻辑 12 tests（见 10.4） |
| `tests/avatar-visual-e2e.mjs` | 84 → **99 checks**（+15：cloak load/trail/turn/jump/dispose）；截图 +3 |
| `tests/avatar-app-e2e.mjs` | 52 → **56 checks**（cloak loaded / 逐帧步进 / photo 隐藏恢复 / dispose mesh 4→5） |
| `evidence/p1-avatar/preview.ts` | `driveTurn` / `driveJump` 驱动、`jump` 机位、Vite HMR reload 守卫（长 e2e 不再被 app.ts 改动 reload） |
| `package.json` | `test:unit` 列表追加 `avatarVisual.test.mjs` + `avatarCloak.test.mjs`（此前不在列表） |
| `evidence/p1-avatar/shots/` | 旧 10 张全部重拍（带披风）；新增 `11-cloak-turn-mid.png`、`11b-cloak-turn-end.png`、`12-cloak-jump-apex.png`（共 13 张） |
| `evidence/p1-avatar/avatar-clip-contact-sheet.png` | 用带披风的 9 clip 图重生成（sha 38a4c6c5…） |
| `evidence/p1-avatar/avatar-cloak-motion-sheet.png`、`make-cloak-sheet.py`（新） | 6 格动效图：app idle/run/walk + preview run 5 m/s + turn-end back view + jump apex（2000×1056，sha 0d09e669…） |
| `docs/plans/PANORAMA-P1-AVATAR.md`、`evidence/p1-avatar/README.md`、`world-src/avatar/README.md` | 本文 §10 / 数字更新 |

未改：`src/game/app.ts`、`animationState.ts`、`playerController.ts`、world/碰撞/关卡数据、旧站（只读）。未用 git。

### 10.2 披风设计（旧 Three.js `Cloak.ts` → Babylon）

- **网格**：9 列 × 12 行 = **108 顶点 / 176 三角形**；rest 布局同旧版：topY 1.43、长 1.02 m、上宽 0.52、下摆 0.84、topZ −0.13；
  461 条距离约束（struct 1 / shear .38 / bend .2/.22）、逐列 tether max = 到该列锚点 rest 距离 × 1.07。
- **锚点**：9 个上排点绑定到动画中的 **`Bip01 Spine2` TransformNode**（不是 Skeleton Bone：Bone 的 world 值在 100× 局部单位里，不可直接用）。
  - 标定：rest 时 `anchorLocal = inv(spineWorld) * (rootWorld * restAnchor / normalizeScale)`（rest 姿态一次；不在 jump/land 时校正）。
  - 每帧：`spine.computeWorldMatrix(true)` → `anchorWorld = spineWorld * anchorLocal`；root/heading 来自 root world matrix
    (`heading = atan2(m[8], m[10])`，与 AvatarVisual yaw 一致)。锚点随 spine 的弯腰/转身/蹲起真实移动。
- **世界空间惯性**：粒子在世界米制下 verlet（不是 root 局部）→ 转身时布体滞留、滞后甩开；跳跃时随身体上下、落地回摆。
- **碰撞**：torso capsule（relY .18–1.58 m；半径 .235×{1.06/.96/.81}）、"留在身后"平面（|lx|≤.33 → lz≤−.045）、
  y 上限 topY+.08、地面钳制 ry+.03（**airborne 时跳过**）；顺序 = 平面→capsule，tether 后再跑一次 capsule 防 tether 拉回体内。
  e2e 断言 `torsoViolations === 0` 且 `maxTorsoPenetrationM < 0.04`。
- **风**：旧版双频 flutter，确定性（无 random）；idle 下摆有 0.1–0.2 m 自然摆幅。
- **跑步拖尾（本轮新加，回应「与跑动不协调」）**：`trailA = min(6, 0.65×speed)` 的 −forward 加速度，按排深度 0.3→1 加权；
  5 m/s 时后摆明显加大，速度 0 时无拖尾力。
- **转身**：root yaw 是瞬时 pose（app 里 = `snapshot.yaw`）；spine 锚点转过去 → 布料滞后并绕身甩。~180° 在 0.9 s 内转完时
  e2e 测到 `max|bottomLateralM| ≈ 0.21–0.31`、`maxLag 0.5–0.56`（静止 base ~0.26–0.31），随后摆回 (|lat|<0.2)。
- **跳跃**：`updateFromPlayer` 的 `frame.airborne`（jump/fall）→ 跳过地面钳制；手动 `playClip('Jump')` 也按 airborne 处理。
  e2e 弹道（root y 到 1.38 m）：`hemAboveFeet 0.40 → max 1.35`（披风随身体抬升）、land→idle 后回到 ~0.40；
  `torsoViolations 0`、pen 0。
- **传送重挂**：root **水平**位移 > 0.8 m 或竖直 > 2.5 m 或 scale 变化 → 重新按 rest 挂起（`teleportResets`++）。
  ⚠️ 重要修正：旧代码用 3D 距离；我们的 root.y 是真实跳跃高度（→1.38 m）会被误判成传送而中途重挂（表现：跳跃时披风突然刷新/穿身）。
  现改为水平距离为主（竖直阈值 2.5 m），单测锁定「jump 不触发 teleport」。
- **scale / heightNorm**：rest 布局以 1.75 m 为基准；`frame.scale = pose.scale × heightNorm`，`heightNorm=(normalizedHeightM ?? rawHeight)/1.75`。
- **渲染**：`StandardMaterial`（diffuseTexture=DynamicTexture 512×768、backFaceCulling=false + twoSidedLighting=true、specular .09、emissive .05/.075/.06、anisotropy 4）；
  mesh 名 `XingzheCloak#N`，`isPickable=false` / `receiveShadows` / `alwaysSelectAsActiveMesh=true` / metadata.avatarAccessory='cloak'。
  **它挂在 scene 根而不是 avatar.root 下**（世界空间顶点）→ app 现有 geometryMeshes/enabledMeshes/activeMeshes=3 语义不变；
  可见性/销毁仍由 `AvatarVisual.setVisible` / `dispose()` 同步（rig.setVisible → root + cloak；rig.dispose → cloak）。e2e 已验「photo 隐藏 cloak.visible=false / 退出 true」「dispose 后 cloak mesh 0」。
- **逐帧步进（回应「卡顿」）**：`BabylonCloak` 注册 `scene.onBeforeRenderObservable`，每个 rendered frame（scene.animate 之后）用
  `performance.now()` dt（cap .05）推进 sim，然后 `mesh.updateVerticesData('position'|'normal')`。
  `AvatarVisual.updateFromPlayer()` / `update()` 只做 `cloak.sync({scale, airborne, speed})`（**不再在固定 60 Hz tick 里步进**）。
  app e2e：`cloak.updates +75 == renderFrames +75`（600 ms）→ 证明逐帧；app 稳定后 probe：avgFps 82.59 / p50 8.6 ms / p95 16.8 ms，cloak updates 304 vs renderFrames 305（1.9 s）。
  隐藏（第一人称/photo）时 observer 跳过（lastFrameTime=null），重新可见时从 dt=0 起算，不会补一大步。
- **纹理（回应「颜色偏暗」）**：同旧版设计（松绿渐变 + 织纹 + 金边/云纹/双金环「泰」+「行 者」+「· 云 阶 ·」），
  调色板整体提亮：`#1d3d32/#173328/#0d211b → #2f6754/#275442/#193f32`；金 `#c9a45f → #e2bd72`，`#d3ae69 → #edc87c`，字 `#e0bc78 → #f3d28a`；material emissive 抬到 .05/.075/.06。
  纹理绘制确定性（LCG），单测用假 2D ctx 验证「泰」「行  者」「云 阶」与调色板。
- **snapshot.cloak**（`AvatarCloakSnapshot`）：`enabled,visible,points,triangles,anchorBone,initialized,timeSec,teleportResets,updates,lastDt,lastAirborne,scale,
  bounds{minX..maxZ}, bottomCenter, topCenter, anchorCenter, hemAboveFeetM, bottomCenterAboveFeetM, bottomLagM, bottomBehindM, bottomLateralM,
  maxTetherRatio, torsoViolations, maxTorsoPenetrationM, maxAnchorDistanceM`。app 的 `window.__openworld.avatar()` 因 spread snapshot 自动带 cloak。
- **选项**：`loadAvatarVisual(scene, { cloak: false })` 关披风；`cloak: { wind, drag, length, bodyRadius, teleportVerticalDistanceM, … }` 覆盖 `CloakOptions`。

### 10.3 验证（本轮）

| 验证 | 结果 | 证据 |
|---|---|---|
| avatar 单测 | **43/43**：avatarVisual 31 + avatarCloak 12 | `evidence/p1-avatar/unit.log`（31+12）· `unit-cloak.log` |
| `npm run test:unit` | **886 tests · 884 pass · 2 skipped · 0 fail**（新增 avatarVisual 31 + avatarCloak 12 入列；总数为本轮实测） | `evidence/p1-avatar/unit-all.log` |
| `npx tsc --noEmit` | 0 错（空） | `evidence/p1-avatar/typecheck.log` |
| avatar-visual-e2e | **PASS 99/99**，console errors 0 / page errors 0（原 84 → +15 cloak checks） | `evidence/p1-avatar/avatar-e2e.json` / `.log` |
| avatar-app-e2e | **PASS 56/56**，console errors 0 / page errors 0（原 52 → +4 cloak checks；dispose mesh delta 4→5） | `evidence/p1-avatar/app-e2e.json` / `.log` |
| 截图 | `shots/` 13 张（新增 11-cloak-turn-mid / 11b-cloak-turn-end / 12-cloak-jump-apex）+ `app-shots/` 11 张；clip contact sheet + 新 cloak motion sheet 重生成 | `evidence/p1-avatar/` |
| `npm run build` / `check:e2e` / gates | **未由 pano-avatar 重跑**（app.ts 已冻结为 49581c…，交 pano-gate-rebind） | — |

**本轮 avatar-visual-e2e 新增 15 条（实测值取自最近一跑，有抖动区间）**
- cloak.loaded：108 pts / 176 tris / anchor `Bip01 Spine2`；cloak.meshInScene：`XingzheCloak#1` 108 verts、非 skin；cloak.anchoredOnSpine（topCenter↔anchorCenter 距 <5cm）；cloak.hangsBehind（behind 0.32–0.37、hem 0.40）；cloak.noBodyPenetrationAtIdle（pen≈0, maxAnchorDist≈1.03）。
- cloak.runTrailsBehind：idle 0.31 → run 0.60 / sprint 0.46（同一跑）；cloak.noPenetrationAcrossSpeeds：5 档 all viol 0 / pen<0.04。
- cloak.turnSwing：baseLag 0.26–0.31 → maxLag 0.50–0.56，max|lat| 0.21–0.31；cloak.turnSettles：再等 0.7 s 后 |lat|<0.2、behind>0；cloak.turnNoPenetration：pen 0。
- cloak.jumpLiftsWithBody：maxY 1.38、baseHem 0.40 → maxHem 1.35；cloak.jumpAirborneFlag；cloak.jumpRecovers：idle、hem≈0.40；cloak.jumpNoPenetration：pen 0。
- dispose.cloakRemoved：dispose 后 XingzheCloak mesh 0；dispose.meshesBackToBase 8→3（3 skinned + __root__ helper + cloak = 5）。

**测试覆盖（avatarCloak.test.mjs，12）**：layout（108/176/461、UV、tether）、restAnchorWorld 旋转/缩放、
idle settle（top/anchor、hem、behind、pen）、idle wind sway、turn（180°/0.8 s → maxLat>0.2、maxLag>0.3、settle、no teleport）、
run trail（speed 5 → behind+0.2、无穿透、回 0 后衰减）、jump（弹道 → 离地/抬升/恢复/no teleport）、
teleport & scale 重挂、reset、确定性、法线、纹理绘制（假 ctx 验证「泰」/「行  者」/「云 阶」与新调色板）。
另 avatarVisual.test.mjs 31 条原样通过（fake rig 无 cloak 时 snapshot.cloak=null，纯核心不受影响）。

**app 内新增 4 条（app-e2e）**：boot.cloakLoaded（108/176/Spine2、behind .24、hem .44、pen .0001）、
boot.cloakStepsPerRenderedFrame（该跑 cloakUpdates +38 == renderFrames +38；上一跑 +75 == +75）、
photo.hidesCloak（cloak.visible=false）、photo.exitRestoresCloak（=true）。dispose.sceneCleaned 改为 5（3 skinned + __root__ + cloak）。
app e2e 的 `inputs.appTsSha256` = `49581c75863a9bc54acaeb98ff8e8c58dc89f5ad1761d679975f0734e51b1703`（pano-walkfix 回退后的 15:35:52 原版），
`avatarVisualSha256` = `95eafd9521c0cfd62945a17eee7dd074f1a9f9035b896a77fa8aa28ece74da20`。

### 10.4 已知限制 / 未宣称（披风）

1. **斗笠仍未移植**（本轮只做用户点名的披风）：旧站 xingzheStyle 的帽 = Cone/Torus 组，未做。
2. **turn 自动转身状态仍默认关**（沿用 §3.4）：这里的转身响应是「root yaw 改变 → 锚点转动 → 披风滞后甩动」；不是 TurnLeft/TurnRight clip 的 pelvis 补偿（仍未实现）。自动 state machine 路径不含 turn 状态。
3. **披风 mesh 不在 avatar.root 子节点里**：是 world-space scene 级 mesh（为保 app 现有 geometryMeshes=3 指标）；外部若直接 root.setEnabled(false) 不会隐藏披风，必须用 avatar.setVisible()（app 走该路径）。外部直接改 root.position（绕过 setPosition/updateFromPlayer）披风不会跟（正常 API 会）。attach(parent) 时 root world matrix 参与 sim（未单独 e2e 断言 cloak 跟随 attach，只测了 root 的世界变换）。
4. 披风为 CPU verlet（108 点、≤6 substep/帧、461 约束×3 迭代，per-frame）；未做 GPU/worker。测量（headless，1280×800）app 稳定后 avgFps 82.59 / p50 8.6 ms / p95 16.8 ms；**没有改动前后 A/B 的同机帧率对照**，也未测中端/移动 GPU。
5. 物理是近似：torsoViolations 阈值 4 cm（更小穿入不报）；maxTetherRatio 对接近 top 的行可 >1（tether 上限很小、capsule 推开导致，属诊断噪声，不用于断言）；只断言 maxAnchorDistanceM<1.2 与 penetration。
6. **跳跃时披风大幅上摆**（hem 0.40→~1.35）来自 tether/世界惯性；落地后会有 0.6–1.0 s 的摆动衰减；是否够“自然”仍属主观，只有 2 张静态截图 + 数值轨迹，没有视频级 QA。
7. 风/摆动在 e2e 里有时间抖动（阈值已放宽并留余量；同一 e2e 多次运行曾出现 run/sprint behind 差异 0.39→0.60）。e2e 易受 Vite HMR reload 影响：preview.ts 已加 vite:beforeFullReload 守卫；**avatar-app-e2e 用真 app 页、无守卫**，需在 app.ts 稳定窗口跑（本轮 16:20 被 pano-walkfix 的 app.ts 修改打断过两次，回退后 56/56）。
8. 未做 photo 模式/全景 tour 的披风独立截图测试（只验证 photo 隐藏 cloak.visible=false + 退出 true）；未测与 NPC/移动碰撞；未做布料自撞、风场/天气耦合（风强恒定）。
9. npm run build / check:e2e / B1/B6/C/D/E/F gate 未由 pano-avatar 重跑（app.ts 已冻结 49581c…，交 pano-gate-rebind 统一重绑）。B1 snapshotChain 的 20 项 map 不含 avatarVisual/avatarCloak，app.ts hash 未变。

### 10.5 复现

```bash
cd openworld
node --experimental-strip-types --test tests/unit/avatarVisual.test.mjs tests/unit/avatarCloak.test.mjs   # 43
npx tsc --noEmit
node tests/avatar-visual-e2e.mjs     # 99；需 4180 dev server；preview.ts 已挡其它文件 HMR reload
node tests/avatar-app-e2e.mjs        # 56；需要 app.ts 稳定窗口（~40 s；app.ts sha 49581c…）
npm run test:unit                    # 886 tests（含 avatarVisual 31 + avatarCloak 12）
# 手动： http://127.0.0.1:4180/evidence/p1-avatar/preview.html → __avatarPreview.load()
#        → .setSpeedState('run',{speed:5}) / .playClip('Jump') / .snapshot().cloak
```


## 11. 行者动作 / 斗笠 / 写真镜头 — 分析与落地（2026-12-20 下午第二轮）

> 用户：「增加行者的动作，比如跪拜，到了寺庙神像可以跪拜。斗笠移植过来。能否增加行者的脸部特写？可以看到全身等？仔细分析下。」

### 11.1 先回答四个问题

| 问题 | 结论（可复核） |
|---|---|
| 能否加「跪拜」等动作？ | **GLB 只有 8 个 locomotion clip**（Idle/Walk/Run/WalkSlow/RunJog/TurnLeft/TurnRight/Jump；Jump 只有 19 channel），**没有**跪/拜/鞠躬可用。本轮做了 **2 个程序化礼仪动作**：`kneel` 跪拜 3.8 s、`bow` 作揖 1.9 s（骨骼叠加：pelvis 下沉 + 膝/脚折叠 + 脊柱/颈/头前倾 + 两骨解析 IK 合掌）。视觉见 shots 13–16；质量=可辨识、能演示，**不是 mocap 级**。 |
| 到寺庙神像能否跪拜？ | 数据已备：6 个寺庙站的 `AVATAR_WORSHIP_SITES`（s 取自 mapData：岱庙 0 / 关帝庙 1677.3 / 红门宫 1904 / 斗母宫 3175 / 碧霞祠 9161.8 / 玉皇顶 9521.7）+ `nearestWorshipSite(s,8)`。**app.ts 接线已落盘（§11.8）**：6 个寺庙站 8 m 内静止 → 底部提示「B 跪拜祈福 · 关帝庙 — 关圣帝君」→ B 触发 `playGesture('kneel')`；e2e 用关帝庙实测。 |
| 斗笠能移植吗？ | ✅ **已移植**：旧站 `makeStrawHat()` 参数 1:1（cone r .55 / h .28 / 24 段，brim .548, .022 ×30，band .2, .022 ×22，knob .045 ×10，scale .58，offset y .155 z .01，rot .035/.35/.02，三色 #c9a45f/#8f6f3c/#6f2f22）→ 4 个 mesh（1917 verts / 3652 tris）挂 `Bip01 Head`。e2e：跪拜时 hatY 1.68→1.12 随头；setVisible/dispose 同步；app 截图 02/07 可见。 |
| 能否脸部特写 / 全身？ | ✅ **模型质量足够**：Rocketbox 人脸近景清晰（`19-showcase-face-closeup.png`）、半身 `18-showcase-half-body.png`、全身 `17-showcase-full-body.png` 已出。预览页新增 `face`（fov .42）/ `bust`（.5）/ `frontwide` 机位。**游戏内**已可 H 键循环 全身 → 半身 → 脸部特写 → 关（§11.8；观相时自动隐 HUD）。 |

### 11.2 本轮已落地（avatar 层；不改 app.ts）

| 路径 | 内容 |
|---|---|
| `src/game/avatarHat.ts`（新，65 行） | 旧站斗笠 spec（尺寸/安装位/三色）+ `AvatarHatSnapshot` / `AvatarHatRig` 类型 |
| `src/game/avatarGesture.ts`（新，161 行） | 动作时间线权重 `avatarGestureWeights/avatarGesturePhase`、**`AVATAR_GESTURE_BONES` 16 骨**、`AVATAR_WORSHIP_SITES` + `nearestWorshipSite` |
| `src/game/avatarVisual.ts`（1470→2017 行） | `BabylonHat`（4 mesh、head 世界矩阵逐帧跟随、scene 级）；`BabylonGesture`（observer insertFirst → 在 animate 之后、cloak/hat 之前应用姿态；两骨 IK、slerp 权重）；`playGesture()/cancelGesture()/isGestureActive()`；`snapshot.hat` / `snapshot.gesture`；options `hat/gesture`（默认 true） |
| `tests/unit/avatarHatGesture.test.mjs`（新，5 条） | hat spec 1:1；kneel/bow 时间线/相位/权重；worship sites；AvatarVisual.playGesture 的取消逻辑（speed>0.3 / playClip） |
| `tests/avatar-visual-e2e.mjs` | 99 → **111** checks（+12：hat 3、gesture 8、showcase 1；dispose +hat）；shots 13→**20**（新增 13–19 + 16） |
| `tests/avatar-app-e2e.mjs` | 56 → **57** checks（+`boot.hatLoaded`；dispose meshes delta 5→9 因 4 hat mesh）；app 图已带斗笠 |
| `evidence/p1-avatar/preview.ts` | camera presets `face/bust` + fov；`playGesture/cancelGesture` API |
| `package.json` | test:unit 列表 += `avatarHatGesture.test.mjs`（951 tests：949 pass / 2 skipped / 0 fail） |
| `evidence/p1-avatar/` | shots（20 张）、`avatar-action-camera-sheet.png`（新 3×3，sha 050c33f6…）、clip contact sheet 重生成（sha a67c84bd…）、avatar-e2e.json（111/111，08:46:35Z）、app-e2e.json（66/66，app.ts sha fe357724…，avatarVisual sha 599d45a3…）；app-shots 16 张（+12–16 寺庙提示/跪拜/观相） |

**斗笠实现要点**
- 旧站用 `head.attach(hat)` 保 world 变换；这里先把 rest 时 `hatWorld = T(headPos+(0,.155,.01))·R(yaw .35,pitch .035,roll .02)·S(.58)` 换成 `localToHead = hatWorld * inv(headWorld)`；每帧（after animate）`hatWorld = localToHead * headWorld` → decompose 写回 hat node。**scene 级**（不挂 root 子节点）→ app `geometryMeshes/enabledMeshes/activeMeshes=3` 检查不变；`setVisible`/`dispose` 由 AvatarVisual→rig 同步（e2e 断言 hat.visible false/true、dispose 后 hat meshes 0）。
- 颜色：旧 `#c9a45f` 在本场景偏荧光黄 → `diffuse×0.8` + specular .035 / emissive .012；观感为草黄（app screenshot 02/07）。
- 帽是刚体随头：跪拜俯首时帽沿会朝前遮住脸（真实，但遮住合十手）；见 shots 14。未做“摘帽”。

**跪拜/作揖 实现要点（叠加姿态，非新 clip）**
- `BabylonGesture` observer 用 `add(cb, -1, insertFirst=true)` → 同一帧在 scene.animate 之后、cloak(spine anchor)/hat(head) observer **之前**跑（否则帽/披风慢一帧：帽会悬在空中的旧位置）。
- 权重：`kneel` 0–.65 s 下跪（pelvis.position.y −= 44.3×w 即世界 −.43 m；L/R Calf local z +1.75 rad、Foot +.6 rad）、`bow` 0.45–1.15 s（Spine .12 / Spine1 .18 / Spine2 .22 / Neck .18 / Head .15 rad，用后局部 z 轴）、`arms` 0.35–.95 s（两骨解析 IK → 目标 = (已俯身) Spine2 世界位置 + 前方 .23·k、上方 .11·k；pole = 根坐标 ±.55/−1/.2；quat 结果按 weight 从当前动画局部 quat slerp）。hold → rise 2.35–3.8 s 反向。`bow` 1.9 s 没有 kneel 权重。
- 实测（最新 e2e）：kneel max {kneel:1,bow:1,arms:1}、phases enter→worship→hold→rise；cloak topY 1.431→1.005（身体下沉 .43）、hatY 1.680→1.117；回收 topY 1.438、hatY 1.673、clip Idle、gesture null；全程 torsoViolations 0 / maxPen 0；bow: 0.825 s 时 bow 1 arms 1 kneel 0 → 结束 null。
- 取消：`updateFromPlayer` 中 speed>0.3 或 grounded===false → gesture.cancel()；`playClip()/setSpeedState()` 也会 cancel（单测覆盖）；没有做起身淡出，移动时直接回到 locomotion 姿态（可后续加 0.2 s fade）。
- `AvatarVisualSnapshot.gesture`：`{name,active,elapsed,duration,progress,phase,kneel,bow,arms}`；`AvatarVisualSnapshot.hat`：`{enabled,visible,anchorBone,meshCount,vertices,triangles,worldPosition}`。

### 11.3 新增验证（本轮）

| 验证 | 结果 | 证据 |
|---|---|---|
| avatar 单测 | **48/48**（avatarVisual 31 + avatarCloak 12 + avatarHatGesture 5） | `evidence/p1-avatar/unit.log` |
| `npm run test:unit` | **951 tests · 949 pass · 2 skipped · 0 fail** | `unit-all.log` |
| `npx tsc --noEmit` | 0 错（空） | `typecheck.log` |
| avatar-visual-e2e | **PASS 111/111**，console errors 0 / page errors 0；shots 20 | `avatar-e2e.json` / `avatar-e2e.log` |
| avatar-app-e2e | **PASS 66/66**，console errors 0 / page errors 0；app.ts sha fe357724…；avatarVisual sha 599d45a3… | `app-e2e.json` / `app-e2e.log` |
| 新截图 | 13-kneel-enter / 14-kneel-worship / 15-kneel-rise / 16-bow / 17-showcase-full-body / 18-showcase-half-body / 19-showcase-face-closeup | `evidence/p1-avatar/shots/` |
| 新拼图 | `avatar-action-camera-sheet.png`（3×3，1984×1490） | `evidence/p1-avatar/` |

**avatar-visual-e2e 新 12 条**：hat.loaded / hat.meshesInScene / hat.onHead；gesture.kneelTimeline / kneelBodyDrop / hatFollowsHead / kneelNoPenetration / kneelRecovers；gesture.bowApplied / bowRecovers；showcase.cameraViews；dispose.hatRemoved（另 dispose.meshesBackToBase 现在 12→3，−9）。
**avatar-app-e2e**：boot.hatLoaded 新增（hat 4 mesh 1917/3652，world y 230.838 即海拔）；photo 像素 diff 在带帽后仍过（inside 13678/ratio .6165，outside .00358，changedBox 落在 screenBox±10 内）——因为 app 的 screenBox 仍只量 root 3 个 skinned mesh，帽沿恰好仍在 ±10 px 内；**这不是通用保证**，见 §11.4。
**flake 修复**：boot.idleClipAdvances 曾两次 0 -> 0（boot 慢时 350 ms 不够）→ 改成最多 3 s 的轮询；之后 66/66 连续通过。

### 11.4 限制 / 未宣称（务必读）

1. **程序化动作不是 mocap**：没有手脚接触约束/足 IK（膝/小腿位置来自角度 + pelvis 平移，截图看起来贴着地但无物理断言）；无 root motion。kneel 的鞋底朝后上（跪姿自然），膝/胫接近地面；无逐帧视频 QA。
2. **帽子是刚体随头**（同旧站），跪拜俯首时帽檐挡脸（shot 14）；不提供“摘帽”；帽 4 个独立 mesh/3 material（未合并，多 4 draw call）。
3. **脸特写**：Rocketbox 2010 纹理人脸近景可看（19），但无 facial rig/眨眼/表情/口型；175 morph targets 未用。镜头只在 preview 里（face/bust/frontwide），**游戏内没有 UI/按键**。
4. **app.ts 接线已落（§11.8）**：B 跪拜 + H 观相已接，app e2e 66/66。仍没有：photo 模式的「行者入镜」开关、神像 3D anchor（B 以站点 s 8 m 判定）、剧情/任务联动。16:41 前 app.ts 由其它线占用；16:56–17:05 我在 entry-vista 冻结窗口内改；之后 c-audio-bus 等线可能继续改 → app.ts sha 会变（需要重跑 app e2e）。
5. **screenBox 不含斗笠**：app 的 avatarSceneInfo 只量 root 子 mesh（3 skinned），斗笠 scene 级不计；所以屏幕框比视觉小（帽沿在内）。photo pixelDiff 这次仍过，但若以后帽更宽/近景，需把 accessory 并入 screenBox 或调阈值。
6. 没有把 nearestWorshipSite 接进 gameplay interactions / 存档 / 任务；只是纯数据+helper。6 个 s 是“站点锚点”，**不是神像本体坐标**；world 数据里没有逐神像 anchor（只有全景照片/描述）。真正“到神像前”需要再定 3D 站位或加 anchor。
7. npm run build / check:e2e / B1/B6/C/D/E/F gate 未由 pano-avatar 重跑（app.ts 仍被其他线改；交给 pano-gate-rebind 最后统一）。B1 snapshotChain 不含本次新增文件。
8. avatar-app-e2e 的 66/66 是对 app.ts fe357724… 的一跑；其它线继续改 app.ts 会变 sha（需重跑）。

### 11.5 下一步（P2 已落地 §11.8；以下保留为记录）

- **P2（小，约 30–60 行 app.ts）寺庙跪拜入口**：fixedTick/每帧取 `const site = nearestWorshipSite(this.lastS, 8)`，玩家静止 (snapshot.speed<.2) 且 avatarVisual 可见时，在 HUD 底部提示「B 跪拜祈福 · {site.name}」；按 B → avatarVisual.playGesture('kneel')（可面向殿宇 yaw）；移动自动取消（AvatarVisual 已做）；3.8 s 后自动回 Idle。**不需改 gameplay content/存档**。若想严格“神像前”，再加 6 个 (x,z,yaw) anchor（站到殿门前）而不是只按 s。
- **P2（小）游戏内观相镜头**：在 app 加 `avatarView: 'full'|'bust'|'face'|null`（例如 H 键或人物面板按钮）；在 `updateCameraFromState()` 里 third 模式下覆盖：用 preview 的机位（相对 avatar 的 local 位置→root matrix 转世界，yaw 随人）或简单用 cameraRig 的 armLength/fov；退出恢复。**风险：app.ts 热区**。
  - 更省事的替代：让 photo 模式支持「行者入镜」开关（photo 现在 hide avatar；改 shouldShowAvatar 里 photoActive 条件 + 按钮）；利用现成自由相机实现脸部特写/全身。
- **P3（研究/大）**：接入额外 mocap clip（授权+retarget，80 joints Rocketbox），表情/口型，帽檐 flex，视频级 QA。

### 11.6 接入草图（**已按此落盘**，最终实现见 §11.8）

```ts
// app.ts imports:
import { nearestWorshipSite } from './avatarGesture'
// fixedTick (playing, after this.lastS = ...):
const site = nearestWorshipSite(this.lastS, 8)
this.worshipPrompt = site && this.avatarVisual && this.snapshot?.speed !== undefined && this.snapshot.speed < 0.2 ? site : null
// HUD: draw「B 跪拜祈福 · 碧霞祠」 (现有 #gp-prompt 旁边/复用)
// onKey:
if (code === 'KeyB' && this.worshipPrompt) { this.avatarVisual?.playGesture('kneel'); return true }
// updateCameraFromState() 观相 override (可选):
if (this.avatarView && this.avatarVisual && this.cameraMode === 'third') {
  // preview poses (avatar origin at feet, yaw from pose):
  //   full: local (2.15,1.45,4.2) look (0,.9,0) fov .6
  //   bust: local (0.55,1.5,1.9) look (0,1.35,0) fov .5
  //   face: local (0.18,1.57,0.93) look (0,1.56,0) fov .42
  // rotate local offset by pose.yaw → world, apply pose.x/y/z; set camera pos/target/fov; cameraPose=...
  return
}
```
> 状态：已落盘（§11.8）—— 实际使用关帝庙 s=1677.3 做 app 内 e2e；app.ts 接线后 sha fe357724…（接线前 b958037b…）。

### 11.7 复现

```bash
cd openworld
node --experimental-strip-types --test tests/unit/avatarVisual.test.mjs tests/unit/avatarCloak.test.mjs tests/unit/avatarHatGesture.test.mjs  # 48
npx tsc --noEmit
node tests/avatar-visual-e2e.mjs   # 111；preview page（4180 dev server）
node tests/avatar-app-e2e.mjs      # 66；app.ts 需稳定（本轮 fe357724…；之后其它线改会变）
npm run test:unit                  # 951 tests
# 手动： /evidence/p1-avatar/preview.html → __avatarPreview.load() → .playGesture('kneel') / .cameraPreset('face')
```

### 11.8 app.ts 接线落地（2026-12-20 16:56–17:05，owner: pano-avatar；唯一一次 app.ts 写）

lead 批准后，在 pano-entry-vista 冻结的窗口（接线前 sha `b958037b…`）内改 `src/game/app.ts`：**195,084 → 200,298 B，我接线后的 sha = ffb0d7f5…**。随后 c-audio-bus 又加 1 行 HUD 提示（` · U 听山`，+12 B）→ **最终冻结 app.ts = `fe357724872a172983713b1dd88899353dedd35e89c0cdc71b92005c1d7b4813`（208,505 B，17:06:58）**；`avatar-app-e2e` 66/66 已在最终版上重跑（`inputs.appTsSha256=fe357724…`）；`npm run test:unit` 此时为 **951 tests（949 pass / 2 skipped / 0 fail）**（audio 线新增测试）。
c-audio-bus 已收到「窗口释放 + 新 sha」，之后 app.ts 若再被别的线修改，sha 会变（需重跑 app e2e；`avatar-visual-e2e` 不受影响）。

**app.ts 改动（+~60 行逻辑 + 类型/API）**
- import `nearestWorshipSite` + `AvatarWorshipSite`；新字段 `avatarView: 'full'|'bust'|'face'|null`、`avatarWorshipSite`、`avatarWorshipEl`。
- `updateCameraFromState()` 最前：若 `avatarView && cameraMode==='third' && avatarVisual && state==='playing'` → `avatarViewCamera()` 用与 preview 相同的机位覆盖（相对脚底 origin，按 `pose.yaw/scale` 旋转缩放）：full (2.15,1.45,4.2)→(0,.9,0) fov .6；bust (.55,1.5,1.9)→(0,1.35,0) fov .5；face (.18,1.57,.93)→(0,1.56,0) fov .42。
- `cycleAvatarView()`（**H** 键）：关 → 全身 → 半身 → 脸部特写 → 关；观相时 body `hud-hidden`（已有，隐藏 #hud-root）+ `setGameplayHudHiddenForView(true)`（`#gameplay-root` visibility:hidden → 任务面板/天时条/交互 prompt 让位）出干净写真；退出恢复 `settings.fov` + HUD；切第一人称 / dispose 清状态。
- `refreshAvatarWorshipPrompt()`（每帧 after `syncAvatarVisibility()`）：`site = nearestWorshipSite(this.lastS, 8)`，条件 playing + avatarShouldBeVisible + speed < .25 + 无 gesture + avatarView===null → 显示 `#avatar-worship-prompt`（fixed bottom 182px，「B 跪拜祈福 · 关帝庙 — 关圣帝君」）；离开/移动/跪拜中/观相中隐藏。
- `tryAvatarWorship()`（**B** 键）：`avatarVisual.playGesture('kneel')` + toast「跪拜祈福 · {site.name} · {site.shrine}」；不在寺前 → toast 指引六站。跪拜中移动自动取消（`AvatarVisual.updateFromPlayer` speed>.3），3.8 s 完回 Idle，prompt 自动回来。
- `onKey`：`KeyH → cycleAvatarView()`、`KeyB → tryAvatarWorship()`（固定附加键，不占 settings 的 11 个可改键 / keybindings 注册表不变）。HUD hint 加 ` · H 观相`。
- debug API（window.__openworld）：`avatarWorship()`（site/view/gestureActive/promptVisible/promptText/camera）、`avatarViewCycle()`、`avatarViewSet(view)`、`avatarGesture(name)` + OpenWorldApi 类型。
- `dispose()`：清 avatarView / site / prompt / hud 类。

**app 内 e2e（tests/avatar-app-e2e.mjs 57 → 66；app-shots 11 → 16；app.ts sha fe357724…，avatarVisual sha 599d45a3…）**
新增 stage `avatar-worship` / `avatar-view`（street zone，`teleportAtS(1677.3)` = 关帝庙）：
`worship.promptAtTemple`（site guandimiao、promptVisible、display flex、文案含 跪拜祈福/关帝庙）→ `KeyB` → `worship.kneelStarts`（0.5 s gesture name kneel）→ `worship.kneelBows`（1.5 s kneel=1/bow=1/arms=1）→ `worship.kneelRecovers`（gesture null、Idle、prompt 回来）；
`KeyH` ×4 → `view.fullBody`（fov .6, dot 4.2）→ `view.halfBody`（.5, 1.9）→ `view.faceCloseup`（.42, .93）→ `view.offRestoresCamera`（view null, fov 1.18=settings.fov）→ `dispose.avatarWiringCleared`。
新截图：`app-shots/12-third-worship-prompt.png`、`13-third-kneel.png`、`14-avatar-full-body.png`、`15-avatar-half-body.png`、`16-avatar-face-closeup.png`（观相时 HUD 自动隐藏，仅 toast 一行提示）。
另：把 `boot.idleClipAdvances` 的固定 350 ms 等待改成 ≤3 s 轮询（慢 boot 两次出现 0→0 flake）；此前 app e2e 有 1 次 65/66（唯一失败=该 flake），修后 66/66 连续通过。
接线后重跑：`npx tsc --noEmit` = 0；`npm run test:unit` = 951 tests（949 pass / 2 skipped / 0 fail）；`avatar-visual-e2e` 111 不变（不加载 app.ts）。

**已知限制（app 接线）**：B 判据是站点弧长 s 附近 8 m（不是神像 3D anchor；world 里没有逐神像 anchor）；6 个寺庙站；观相相机不做碰撞/遮挡检测（街里近景通常可用，贴墙可能穿）；观相不锁鼠标（鼠标 yaw 会转 avatar，相机保持面向 avatar）；H/B 不在可改键设置里；观相时移动会跟随；V 切第一人称会清 view；photo/tour 仍优先于观相；app.ts 后续被其它线再改 → sha 变、app e2e 需重跑。

## 12. 追加 3：披风贴背修复 · mocap 跪拜 · 跑走脚步音（2026-12-20 17:29–18:10）

用户三点反馈：①“披风没有跟紧后背” ②“完成 mocap 精致动效” ③“增加人物跑动，走路等生效”→ lead 确认“生效”=**声效**。
本轮改动（全部 pano-avatar；app.ts 在 c-audio-bus audio-v2 的 `310e57…` 之上 → **`e45d5522…`，211,493 B**）：
`avatarCloak.ts`（§12.1）· `avatarVisual.ts` / `avatarGesture.ts` + GLB `KneelMocap`（§12.2）· 新 `avatarFootsteps.ts` + app 接线（§12.3）· 测试/manifest/package/docs。

**最新数字**：avatar-visual-e2e **112/112** · avatar-app-e2e **69/69** · avatar 单测 **54/54**（31+12+5+6）· `npm run test:unit` **967 tests（965 pass / 2 skipped / 0 fail）** · tsc 0。

c-audio-bus 在 app.ts **e45d5522…** 上复核：audio e2e 44/44、audio-autoguide 39/39、c-slice 309/309、d-mainline 450/450 —— 音频未破。**_待 world 冻结后由 lead 统一 ping gate-rebind 终绑_**（pano-daimiao-routefix 18:01–18:02 仍在改 daimiao collision/world.v3）。

### 12.1 披风“没有跟紧后背” → anchor crouch-recovery rehang

- 复现（`?panorama=1` → `teleportAtS(0)` 岱庙顶视）：传送后 app 状态机播一次 land/Jump beat → Spine2 锚点相对 root 先下探 **0.37 m** 再回升（~0.3 s）。世界空间布料被压皱（maxAnchorDistance 1.06→0.49），锚点回升时整片布被提起：`hemAboveFeetM` .39→**.79–1.03**、`bottomBehindM` .38–.52，持续 ~1 s——正是截图里“披风飞离后背”。稳态 idle 本来正常：behind .09–.16 m（均值 .12）。
- 修复（`src/game/avatarCloak.ts` `e0af49ed…`，33,052 B）：`crouchRehangM=.18`（anchor 中心相对 root 高度偏离 hung rest >.18 → crouched）、`crouchRecoverM=.08`（回到 rest 附近且稳定 3 帧 |Δ|<.004 → `initialize()` re-hang）；`snapshot.crouchResets` 诊断；`reset()` 清状态。新选项默认关闭不了（固定默认值），不改其它动画逻辑。
- 验证：纯 sim（anchor 下探 .30 m → crouchResets=1，hem .37）；浏览器 teleport 探针：修前 hem 峰值 .79–1.03 → 修后 ~.4 s 回 .39（crouchResets=1），顶视截图不再离背。e2e：avatar-visual 112/112 / app 69/69 内 cloak 断言全过（jump/turn/run/trail）。
- 备注：这是 **瞬时** 问题（teleport/land 后约 1 s），不是 wind 稳态；稳态 wind 2.1 下 behind 0.09–0.16 无需再调。

### 12.2 mocap 跪拜：UAL1 `Fixing_Kneeling` → Rocketbox `KneelMocap`

- 素材盘点：Rocketbox 326 段 static 动捕按 id 搜 kneel/pray/bow/worship = 0；Quaternius UAL1 43 段里只有 `Fixing_Kneeling`（5.2 s，站→单膝跪→俯身→起身；CC0）；UAL2 43 段无。外部 KinemIQ/3DTexel/Mixamo 需许可或登录，本轮未用。
- 重定向：新 `scripts/avatar-mocap-retarget.mjs`（`b8018297…`）复用旧站 `avatar-jump-retarget.mjs` 的 hybrid retarget（躯干/头/锁骨 world-delta W_src·S⁻¹·T；四肢 aim 到源子关节；pelvis 平移按 0.977 身高比 + Bip01 矩阵）。采样 157 键 @60 fps（5.2 s），写 **18 根骨骼 rotationQuaternion 轨道 + Bip01 Pelvis translation = 19 通道**，追加为 `KneelMocap`。
- GLB：**10,609,640 → 10,662,080 B，sha `b96406d21a7ded71…`**；animations 8 → **9**（`AVATAR_CLIP_NAMES` 仍 8；`KneelMocap` 不进 byName / model.clips，不参与 animationState clip metadata）；manifest `31c33a1b…` 更新 bytes/sha + `gestureClips` + revision。
- 运行时（`avatarVisual.ts` `d1f1d4c8…`）：load 时把 `KneelMocap` AnimationGroup 从 byName 拆出 → `extractMocapClip()` 取关键帧 → 传 `BabylonGesture`；`playGesture('kneel')` 时按 3.8 s 时间轴**时间压缩**采样（mt = elapsed/3.8 × 5.2），`applyMocapPose()` 写 18 根骨 rotationQuaternion + pelvis translation；**跳过程序化 kneel 与 bow**（mocap 已含下跪/俯身），**保留两骨手臂 IK 合十**；结束回 Idle。`snapshot.gesture.mocap=true`（新增可选字段）；bow 仍纯程序化。`AVATAR_GESTURE_DURATION.kneel=3.8` 不变（语义/测试兼容）。
- 测试更新：avatar-visual-e2e 111→**112**：`gesture.kneelBodyDrop` 阈值 .3→.15（实测 top 1.431→1.251，跌 .18；程序化时是 .43）；`gesture.hatFollowsHead` 仍过（hat 1.68→1.174，跌 .506）；新增 `gesture.kneelIsMocap`。app e2e 66→**69**：新增 `worship.kneelUsesMocap`（另有 2 条 footsteps，见 §12.3）。`load.sceneCountsAfter`/groupNames 8→9；`dispose.sceneCleaned` animationGroups Δ 8→9；`AVATAR_ASSET` bytes/sha + `gestureClipCount:1`；unit import 断言 8→9 clips。
- 截图：`shots/13-kneel-enter`、`14-kneel-worship`、`15-kneel-rise` 已换成 mocap；`avatar-action-camera-sheet.png` 重生成（sha `3b165221…`）。app `app-shots/13-third-kneel.png` 也换成 mocap。
- loco 评估：UAL1 还有 Walk_Loop 1.333 s / Jog_Fwd_Loop .933 s / Sprint_Loop .667 s，但现有 Walk/Run/WalkSlow/RunJog 已是 Rocketbox 动捕且 B5 步速/clipBinding 测试全绑在 8 clips 上；改用 UAL1 还要重新标定 stride/速度，**本轮不启用**（避免破坏 B5 速度/动画测试）。
- 限制：mocap 时间压缩 ×1.37（5.2→3.8 s）；合十手仍为程序化 IK；单膝跪姿是“Fixing_Kneeling”语义（非专用拜佛动作）；斗笠随俯首遮脸；无足底接触 IK。

### 12.3 跑走脚步音（walk / jog / run / sprint × 材质）

- 事件源：`animationState.ts` 已按 footstepPhase 发 `AnimationFootstepEvent`（state / terrain / foot / intensity / stepIndex）。此前 app.ts 完全没消费。加 `AvatarVisual.drainAnimationEvents()`（缓存最新 tick 的 events，512 上限；playClip/setSpeedState/dispose 清空）。
- 新 `src/game/avatarFootsteps.ts`（`3b8aba2c…`，331 行）：
  - `footstepSurfaceForTerrain`：flat→stone、uphill/downhill→earth、stairsUp/Down→stairs；`footstepSurfaceForContext(terrain, zoneId)`：非 flat 用 terrain，flat 时 stairs zone→stairs 其余 stone。
  - `footstepVoiceSpec(ev, surface)`（纯函数）：gain = gait(.5/.66/.84/1) × (.45+.55×intensity)，实测 walk(.45)→.2511、run(.8)→.5383（×volume .72）；材质频谱：stone click 2050 Hz/body 104 Hz、stairs click 2750/body 126/更短、earth click 520/body 74/更闷更长；按 stepIndex+foot 有 ±6% pitch 确定性抖动。
  - `WebAudioFootstepSink`：WebAudio 合成（noise band-pass click + sine thump）；异常吞掉不影响游戏；`AvatarFootsteps` 路由：只吃 footstep（忽略 stateChange/landing…），volume，enabled，surfaceFor 覆盖，snapshot（played/dropped/errors/last/audioState/hasSink）。
- app.ts 接线（e45d5522…）：`updateAvatarFromSnapshot` → dt>0 时 `drainAvatarFootsteps()` → `ensureAvatarFootsteps().handleEvents(events)`；volume = `settings.volume.muted ? 0 : sfx × master`（默认 .9×.8=.72；`applySettingsToRuntime` 即时同步）；dispose 释放；debug API `window.__openworld.avatarFootsteps()`。surfaceFor 用 `footstepSurfaceForContext(ev.terrain, this.zone.id)`。
- 验证：unit `tests/unit/avatarFootsteps.test.mjs` **6/6**（材质映射、walk<jog<run<sprint、三材质 timbre、确定性 variance、事件路由/volume/override、无 sink 安全）。app e2e（69/69）：`footsteps.walkPlayed`（played 0→3，last state walk、surface stone、gain .2511、volume .72、audioState running、hasSink）与 `footsteps.runLouder`（played 3→8，last state run、gain .5383 > walk）。audio ready state 在 headless 实测为 running。
- 限制：app 的 `AvatarPlayerLike` 目前没接 slope/stairs 信号 → 事件 `terrain` 恒 flat → app 内实际是 street→stone、stairs zone→stairs（靠 context fallback）；earth 已实现+单测覆盖但 app 当前路径不会触发。WebAudio 为合成音（非实录脚步采样）；未做“听感”人工 QA（只有数值/状态证据）。

### 12.4 复现命令 & 关键 hash（本轮）

```
node scripts/avatar-mocap-retarget.mjs     # 需旧站 .tmp/ual/UAL1_Standard.glb + .tmp/gt deps + three（绝对路径）
npx tsc --noEmit
npm run test:unit                         # 967 tests → 965 pass / 2 skipped
node tests/avatar-visual-e2e.mjs          # 112/112
node tests/avatar-app-e2e.mjs             # 69/69（需要 dev server 4180）
```

关键 hash：app.ts `e45d5522167ed0862f7775d3e1ef70eb5a19f9f7141f8b3275a25acba151adf1` · avatarVisual `d1f1d4c83ee1bc394486dfd20c0ad7c4b1045984e33b94b6bfbb19cd0d1cfe6b` · avatarGesture `6f2617f33818d5e49b717c32d83053c40524de28cf8ea1cced895a425f57acf7` · avatarFootsteps `3b8aba2c4f3b62adee131ba6fba88253ff7e11bda17fa78b66babf3aaa1def77` · avatarCloak `e0af49ed74b54cb5ada66c60655be7a46c33ded1360c9591f3255701e614e607` · GLB `b96406d21a7ded719da4b431bd80ab9721121e49a3426dc2353724284657f337` · manifest `31c33a1ba8577b6be07950b555f7b5a83e00208934f97be2f69d06d5a263770d` · scripts/avatar-mocap-retarget.mjs `b8018297…` · tests/avatar-visual-e2e `f4bee27a…` · tests/avatar-app-e2e `776bdaff…` · tests/unit/avatarFootsteps `f57c9acf…` · tests/unit/avatarVisual `b202cd17…` · package.json `7ef14e9e…` · sheet `3b165221…`。

> app.ts 仍由 c-audio-bus 做最终 audio e2e 确认；之后 gate-rebind 终绑（本轮所有 changed files 需重跑/重绑）。avatar 侧自本轮完成后 → **final freeze**。


## 13. W12 反馈：回滚贴图脸/古典袍 + 披肩/内衬 + 双膝下跪叩首（2026-12-20 20:50–21:05）

用户看完 W11 截图后：**贴图脸太差 → 换回原头像；古典袍不好做 → 先换回（或试王者荣耀李白）；披风要“披在肩上”不能直挺挺挂；B 跪拜应为双膝下跪 + 叩首**。

- **回滚脸 + 袍**：GLB 从 0a050acc…(11,297,576 B) 回滚到 **b96406d2…（10,662,080 B，原脸/原服装贴图）**；AVATAR_ASSET/manifest/unit/e2e 常量同步回 b964。`avatarRobe.ts` 保留为**实验**（`options.robe === true` 才启用，默认 OFF）；e2e `robe.defaultOff` / `face.originalTextureRestored` 确保默认不出现。测试 `avatarRobe.test` 仍验证几何/权重/画布（62/62 avatar 单测通过）。
- **披风“披在肩上”**：新增两个 CPU-skinned 覆盖层（复用 BabylonRobe 皮肤路径，走 `covers` 数组）：
  - **披肩 `XingzheShoulderDrape`**（9×24，216 v / 384 tris，y 1.56→1.05，环绕肩胸）披在肩上的绿色短披肩（用 cloak 同款绿布纹 泰），挡住肩线；
  - **披风内衬 `XingzheCloakLiner`**（9×10，90 v / 144 tris，y 1.46→0.08 到脚踝，背面 ±69° arc）在披风甩开时兜底，不再露后背/裤腿；
  - 主披风加大：topWidth **0.82**、bottomWidth **1.50**、topZ **−0.18**、length **1.32**（hem ≈ .03）；cloak 单测阈值按新尺寸更新（hem .01–.12、maxAnchorDistance <1.5、rest layout y .11 / ±.41 / −.75 等）。
  - snapshot 新增 `covers: AvatarRobeSnapshot[]`（2 项：`shoulder-mantle-9x24`、`cloak-backcover-9x10`）。
- **跪拜 → 双膝下跪 + 叩首**：mocap `Fixing_Kneeling` 是单膝“修东西”语义 → 禁用（`BabylonGesture.useMocapKneel=false`，mocap 代码/资产保留不删）。回到 procedural：pelvis −44.3cm + 双 Calf 折 1.78 rad + 双 Foot .62 rad + 双 Thigh 微张 ±.1 rad（双膝着地）；**bow 权重 ×2**（Spine .24 / Spine1 .36 / Spine2 .44 / Neck .36 / Head .30 ≈1.7 rad）→ 头低向地（叩首）；双臂仍用既有两骨 IK 合十当胸（mocap 臂已 skip；`armTarget` kneel 分支在头下方 Spine2 前 0.17m）。`gesture.mocap` 不再为 true。
- **测试**：avatar-visual-e2e **120/120**（覆盖层 3 条 + 双膝 2 条 + 叩首 1 条：`covers.loaded`、`covers.mantleDrapedOnShoulders`、`covers.backCoverReachesAnkles`、`gesture.kneelProcedural`、`gesture.kneelBothKneesDown`、`gesture.kowtowDeepBow`；删除 `kneelIsMocap`；dispose Δ −11）；avatar-app-e2e **72/72**（`boot.coversLoaded`、`worship.kneelProcedural`、`photo.outsideRatio ≤.05`、dispose Δ −11）；avatar 单测 **62/62**（35+12+5+6+4）。
- **李白形象未做**：王者荣耀的李白是腾讯版权/商标角色，仓库内没有可授权模型/贴图；照搬风险大。若要做该风格，建议用可授权素材或原创（青莲/月白/剑客意象），请 lead 定。
- 备注：app.ts 本轮不由 pano-avatar 改；现由 pano-ui-copy 21:05 改为 4458ac7e…（UI 文案；我们只改了 avatar 侧），avatar-app-e2e 72/72 即在该版本上跑。worship 的 prompt 文案（B 跪拜祈福…）仍沿用上一轮。
- 残留：披风转向时画面仍能看到正常裤装（正面视角自然会看到腿，披风只是不能“甩开露背”）；披肩的 泰 纹样偏大（用 cloak 同款布纹），如需要可换纯色/云纹。

### 13.1 复现（W12）

```
node tests/avatar-visual-e2e.mjs   # 120/120
node tests/avatar-app-e2e.mjs      # 72/72 (app.ts 4458ac7e…, main.ts 21:00 固定)
node --experimental-strip-types --test tests/unit/avatarVisual.test.mjs tests/unit/avatarCloak.test.mjs tests/unit/avatarHatGesture.test.mjs tests/unit/avatarFootsteps.test.mjs tests/unit/avatarRobe.test.mjs  # 62
```

关键 hash（W12 终态）：avatarVisual `7e857901…` · avatarCloak `3c44b453…` · avatarRobe `acf96008…` · GLB `b96406d2…`（10,662,080 B）· manifest `fbaa6749…` · tests/avatar-visual-e2e `e68533d0…` · tests/avatar-app-e2e `dc8c8684…` · tests/unit/avatarRobe `5554aad0…` · app.ts `4458ac7e…`（pano-ui-copy，非本轮 avatar 改动）。


## 14. W12b 披风回滚原尺寸 + 披肩弧形肩线（2026-12-20 21:18–21:22）

用户看 W12 截图后：披肩像大绿碗/盖肩板，要求“**还是恢复原来，修正下披肩位置，与人物肩部自然合二为一**”。

- **回滚**：W12 的披肩 `XingzheShoulderDrape` 与披风内衬 `XingzheCloakLiner` 默认 **OFF**（`options.mantle/backCover === true` 才启用，代码保留实验）；`covers` 默认为空。
- **披风恢复原尺寸**：topWidth **0.52**、bottomWidth **0.84**、topZ **−0.13**、length **1.02**（回到 W12 放大前）。
- **披肩位置（W12b 新做法）**：仅改 `buildCloakLayout` 的**顶行（top row）**，让它沿肩线成弧形：
  - 中心列（颈后）：y 1.43 / z −0.13（原地）
  - 外侧列（肩头）：y **1.375**（−0.055·su²）、z **−0.13+0.075+0.06 → +0.005**（向前包到肩顶）；即顶边从颈后向两侧下斜、前伸，像披在肩上而非一块直板。
  - 该改动的测试：`rest[4*3+1]=1.43`、`rest[1]≈1.375`、`rest[2]>−0.08`；`cloak.shoulderArch` e2e 用 anchorCenter 与 topCenter 验证（mean 更低、更靠前）。
- **阈值回原**：cloak 单测 hem .25–.5、maxAnchorDistance<1.2、jest 等回到原尺寸口径（12/12 通过）；visual e2e 119/119；app e2e 72/72（app.ts **6daa8f5e…** 21:18 由 audio/map 等改动，非 pano-avatar；在该版上重跑通过）；avatar 单测 62/62；tsc 0。
- 关键 hash（W12b 终态）：avatarVisual **0445153a…** · avatarCloak **e8ed15a5…** · avatarRobe **acf96008…** · GLB **b96406d2…** · manifest **fbaa6749…** · visual e2e **94de9e1f…** · app e2e **acbcaf98…** · unit/avatarCloak **63763575…**。
- 注：app.ts 在 21:18 变 6daa8f5e（pano-entry-vista 说不是它；怀疑 audio/map）；app e2e 的 inputs.appTsSha256 已是 6daa8f5e…。若再改 app.ts 需重跑。


## 15. W13：跪拜收腿（脚背贴地）+ 跑动披风稳批风（2026-12-20 21:29–21:37）

用户看跪拜截图：双腿在身后翘着露鞋底、披风/跑动闪动晃眼 → 修复。

- **跪拜腿**：`Bip01 Calf` 1.78→**1.86** rad；`Bip01 Foot` 0.62→**−1.1** rad（脚尖向后收，鞋底不再朝镜头）；去掉上一轮 Thigh ±.1 的外撇 → 两膝并拢。
  实测（worship 1.5s）：Calf y .07 / .05；Foot y **.005 / .073**（之前 .62 角度→ −.025/.043 且鞋底竖起）。e2e 新增 `gesture.kneelFeetOnGround`（foot y ∈ (−.02,.2)）。
- **跑动闪动**（`avatarCloak`，只作用于 speed>0.5，idle/turn 不动）：
  1) 跑速−风：wind /(1+speed·0.45)、flutter 幅度随速缩减；
  2) 侧向速度阻尼 `exp(−speed·2.4·h)`；
  3) spine anchor 低通（τ .16s，speed>0.5 时）抹平动画脊柱左右摆；
  4) 侧向回中弹簧：每 substep 把相对锚柱的侧偏拉回 `keep=1−min(.5,.09·speed)`，随后重新 `applyBodyCollision`。
  实测 900px 预览 |lat| max **.009**（此前 .31），hemSpread **.098**（此前 .21）；e2e `cloak.runCalm`（maxLat<.12, hemSpread<.16）& unit `run calm (W13)`。`cloakSpeed`：run behind .668 / sprint .601，无穿透。
- **测试**：avatar-visual-e2e **121/121**（+kneelFeetOnGround、+runCalm；共 121）· avatar-app-e2e **72/72**（app.ts **7fa4cf3d…** 21:36 版，inputs 一致）· avatar 单测 **63/63** · tsc 0。
- 关键 hash（W13 终态）：avatarVisual **fcbcdda9…** · avatarCloak **af0a4ab3…** · avatarRobe acf96008… · GLB b96406d2… · tests/visual **2dfaa14c…** · tests/app acbcaf98… · unit/avatarCloak **3341ba51…** · app.ts **7fa4cf3d…**。
- 注：app.ts 21:18 6daa8f5e → 21:36 7fa4cf3d（不是 pano-avatar 改的；app e2e 已在 7fa4cf3d 上重跑）。


## 16. W14：披风默认移除（2026-12-21 07:45–07:50）

用户截图：跑动时披风整块脱离身体飘在后上方 → **“披肩还是不行，跑起来都脱离身体了，不行去掉吧。”**

- **默认移除披风**：`AvatarVisualOptions.cloak` 语义从 default-on 改为 **default OFF**（`if (options.cloak)` 才创建；传 true / CloakOptions 仍可 opt-in）。app 的 `loadAvatarVisual(...)` 不传 cloak → 实际游戏不再挂披风；`snapshot.cloak === null`。
- 仅证据页 `evidence/p1-avatar/preview.ts` 仍显式 `cloak: true` 加载（`avatar-visual-e2e` 121/121 的披风/物理回归继续跑，作为可选组件回归）。`avatar-app-e2e` 验证正式 app 中 `boot.cloakRemoved`/`photo.cloakRemoved`。
- app e2e 去掉 4 项披风专属检查（cloakLoaded / HangsNatural / cloakStepsPerRenderedFrame / hidesCloak→cloakRemoved / exitRestoresCloak→exitCloakStillRemoved）；dispose 网格 Δ 9→**8**（不再含 scene-level cloak）。**70/70 PASS**。
- 其余不变：披肩/内衬/robe 默认 OFF；脸/服装回滚保持；双膝跪拜 + 叩首、跑动稳批风代码仍在（opt-in cloak 时生效）。
- 测试：avatar-visual-e2e **121/121** · avatar-app-e2e **70/70**（app.ts **f7c9d6a1…**，07:46 版）· avatar 单测 **63/63** · tsc 0。
- hash（W14 终态）：avatarVisual **cd583507…** · avatarCloak af0a4ab3… · preview.ts **c92e7a41…** · tests/app **1a8bb86f…** · tests/visual 2dfaa14c… · app.ts **f7c9d6a1…** · GLB b96406d2…。
- 截图：`app-shots/02-third-idle-visible.png` / `07-third-run.png` 已无披风；preview 的 03-run 等仍展示可选披风。


## 17. W15：跪拜折叠方向修正（小腿向后收，正面不再見腿）（2026-12-21 08:39–08:43）

用户截图：跪拜时双腿仍摊在身后 → “跪拜腿在后面，不是改过了吗”。

- 原因：W13 的 calf/foot 符号方向其实是把小腿折向 **前方**（实测 Foot z≈+0.29，膝盖 z −0.09，脚在膝前、摊在角色身前），看起来像“腿在身后/摊开”。
- 修正：`Calf` +1.86→**−1.45 rad**、`Foot` −1.1→**0** → 小腿折向身后：Foot z **−0.46 / −0.41**、y **0.15 / 0.13**（膝 z −.09），脚背贴地、双膝仍着地；从正面看腿被身体遮住（仅侧后露一点鞋尖）。
- 验证：tsc 0 · avatar 单测 63/63 · avatar-visual-e2e 121/121 · avatar-app-e2e 70/70（app.ts **b79bceba…** 08:41 版）。
- 新鲜 app 观相 full 截图：`.tmp/app-kneel-view.png`（腿已收在身后，正面基本不见）；preview side/front 同。 
- 关键 hash：avatarVisual **53f5048d…** · app.ts b79bceba… · visual/app e2e 未变。
