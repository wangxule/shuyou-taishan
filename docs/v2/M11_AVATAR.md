# M11-D v2.1：高保真「泰山行者 · 云阶」—— 真人数字人 + 全动作状态机 + 实时披风

> 状态：**v2.1 完成，取代 v1 chibi 版**（v1 的 KayKit 素材留在 source/ 备查）。v2.1 为用户反馈修复：披风纹章镜像 / 跳跃扭曲 / 披风连贯与穿模 / 登阶卡顿，详见 §12。
> 范围：`public/v3/avatar/**`、`src/game/avatar/**`、`scripts/v3/avatar*`、本文档、`docs/v2/screenshots/m11-avatar-*`。
> **未改 HikePage / HikePhysicsPage / App / hash**；现有 `HikePhysicsPage` 的第三人称接线**无需改动即可直接显示 v2 真人**（见 §8）。

## 0. 本次升级（相对 v1）

| 维度 | v1（已取代） | v2（本次） |
|---|---|---|
| 人体 | KayKit `Rogue_Hooded` Q 版 chibi，41 骨骼，6,035 tris | **Microsoft Rocketbox 真人 `Male_Adult_05`**：80 骨骼、7,836 tris、4,982 verts、**175 面部 blendshape**、5 张 WebP 写实贴图（脸/皮肤/马甲/裤/鞋），归一 **1.75 m** |
| 动作 | 3 段（Idle/Walk/Run） | **8 段**：Idle、Walk、Run、WalkSlow、RunJog、**TurnLeft、TurnRight、Jump**（Rocketbox 动捕 7 段 + Quaternius UAL1 跳 3 段合成） |
| 状态机 | 速度三态 | 速度三态 + **原地左右转向（根朝向补偿）** + **跳跃（显式信号或从竖直位移推断）** + 落地恢复 + 坡度/侧倾 |
| 披风 | 无 | **9×12 verlet 布料披风**：松绿金边「泰」纹章布面、锚 `Bip01 Spine2`、随奔跑/起跳/转身/风摆动、躯干胶囊 + 地面碰撞 |
| 斗笠 | KayKit head 骨 | 重挂 Rocketbox `Bip01_Head`（比例重调） |
| QA / 截图 | 19 断言 / 5 图 | **32 断言 0 失败** / **8 张 1440 图 + 3×3 contact sheet** |
| 集成 | 需新接线 | `new AvatarController(gltf, {...})` / `dressXingzhe(ctrl)` / `avatar.update(dt, {...})` **签名不变，直接兼容** |

## 1. TL;DR

- **资产**：`public/v3/avatar/taishan-xingzhe.glb` — **10,609,640 B**（sha256 `723255cb…870fe8`），plain GLB（无 meshopt，无需额外 decoder；仅 `EXT_texture_webp` + `KHR_mesh_quantization`，three r187 GLTFLoader 原生支持），82 nodes / 80 joints / 7,836 tris / 175 morphs / 8 clips。
- **来源**：人体与 7 段动捕 = Microsoft Rocketbox（**MIT**，Copyright 2020 Microsoft）；Jump 三小段 = Quaternius UAL1（**CC0**）；斗笠/披风 = 项目原创程序化。完整溯源 `public/v3/avatar/source/PROVENANCE.md`、机器可读清单 `avatar-manifest.json`。
- **联动**：`src/game/avatar/{AvatarController,Cloak,SpringArmCamera,xingzheStyle,index}.ts` + dev viewer `viewer.html` (`/src/game/avatar/viewer.html`)。
- **集成零改动**：`HikePhysicsPage` 现有的 `dressXingzhe(ctrl)` 会同时挂斗笠 + 披风；`avatar.update()` 读 `speed/slopeRadians/groundY/heading/x/z` 即可；速度 2.7 → Walk（timeScale 1.8 ≈ 自然速度 2.69），6.0 → Run（timeScale 1.03 ≈ 5.84）；跳跃/转向用推断（可选传 `airborne/verticalVelocity` 更精确，见 §8）。

## 2. 许可与来源

| 内容 | 来源 | 许可 |
|---|---|---|
| 人体 mesh/skeleton/skin/贴图/morph | **Microsoft Rocketbox Avatar Library** — `Male_Adult_05`（HF 镜像 `codepawl/rocketbox-avatars-glb` `objects/male-adult-05/male-adult-05.glb`） | **MIT**（© 2020 Microsoft）；许可文本 `source/rocketbox-avatar/LICENSES.md` |
| 7 段动捕（idle/walk_fast/run_fast/walk/run/turn_left_90/turn_right_90） | Microsoft Rocketbox 动捕 FBX（repo commit `0943055d…`）→ ch-bas `convert-anim.py`（MIT）Blender 转换 | **MIT** |
| Jump（Jump_Start / Jump_Loop / Jump_Land） | **Quaternius UAL1**（CC0），副本 `source/ual1/UAL1_Standard.glb`；rest-aligned 重定向 | **CC0 1.0** |
| 斗笠、披风几何与披风贴图 | 项目原创（`xingzheStyle.ts` / `Cloak.ts`，CanvasTexture） | 随项目 |
| v1 KayKit chibi 素材 | 留在 `source/` 备查，**不再被使用** | CC0 |

- 源副本：`source/rocketbox-avatar/male-adult-05.source.glb`（sha256 `9d5502be…92daa6`）、`source/rocketbox-clips/*.glb`（7 个 Blender 原始输出）、`source/ual1/UAL1_Standard.glb`。
- 引用：Gonzalez-Franco et al., *The Rocketbox library and the utility of freely available rigged avatars*, Frontiers in Virtual Reality 2020, doi:10.3389/frvir.2020.561558。
- 详细转换/重定向公式与修改说明见 `public/v3/avatar/source/PROVENANCE.md`。

## 3. 资产规格（v2）

| 项 | 值 |
|---|---|
| 文件 / 大小 / sha256 | `public/v3/avatar/taishan-xingzhe.glb` / 10,609,640 B / `723255cb85166ac62a0a6732cb0add491cec7bcc02754402e1da2661c1870fe8` |
| 网格 | 7,836 tris / 4,982 verts / 1 个 SkinnedMesh 对象（3 个 primitive：body/head/opacity） / 3 材质 / 5 张 WebP 贴图 |
| 骨骼 | 80 joints（3ds Max Biped：`Bip01 Pelvis`、`Bip01 Spine`/Spine1/Spine2、`Bip01 Neck`、`Bip01 Head`、四肢、手指、面部骨）; root `Bip01` |
| 面部 | 175 个 morph target（visemes/FACS/ARKit）随 GLB 保留，**当前未驱动**（可后续做眨眼/表情） |
| 坐标 / 朝向 | Y-up，米；面朝 +Z；归一 1.75 m，脚在局部 y=0，x/z 居中；rest 为 Rocketbox **A-pose** |
| three 骨名 | GLTFLoader 会把空格换下划线：three 里是 `Bip01_Pelvis`、`Bip01_Head`、`Bip01_Spine2`…（`Cloak` / `xingzheStyle` 两种写法都兼容） |
| 扩展 | only `EXT_texture_webp` + `KHR_mesh_quantization`（**不需要** MeshoptDecoder / KTX2Loader）；无动画压缩 |
| 体积 | 10.0 MB（原 3.17 MB meshopt）→ gzip 后显著更小；比 v1 的 0.44 MB 大，但这是写实人体的贴图 + 175 morph + 8 段动作的代价 |

## 4. 动作片段（8 段）

| clip | 时长 | 循环 | 自然地面速度 | 来源 / 说明 |
|---|---|---|---|---|
| `Idle` | 11.6667 s | ✓ | — | m_idle_neutral_01（原地） |
| `Walk` | 1.0667 s | ✓ | **1.495 m/s** | m_walk_fast_01（去水平位移→原地） |
| `Run` | 0.6 s | ✓ | **5.839 m/s** | m_run_fast_01（原地） |
| `WalkSlow` | 1.2 s | ✓ | **1.012 m/s** | m_walk_neutral_01；速度 < 1.25 时自动选 |
| `RunJog` | 0.7333 s | ✓ | **2.88 m/s** | m_run_neutral_01；run 态速度 < 4.2 时自动选 |
| `TurnLeft` | 2.3333 s | 单次 | — | m_turn_left_90：pelvis 原地转 **+90°**（根 yaw 被补偿，见 §5） |
| `TurnRight` | 2.1667 s | 单次 | — | m_turn_right_90：−90° |
| `Jump` | 1.61 s | 单次 | — | UAL1 `Jump_Start[0..0.25]` + `Jump_Loop[0..0.61]` + `Jump_Land[0..0.75]`；**v2.1 混合重定向**（躯干/头/锁骨 delta；四肢 aim 到源子关节方向；见 §12.2），18 骨轨道；落地蹲（land+0.2 s）对齐物理落地 1.06 s |

- 动画通道：只保留 `rotation`（逐骨，按 >0.4° 运动过滤，通常 53–56 条）+ `Bip01 Pelvis.translation` + Jump 的 22 根映射骨；无 scale 轨道；无 root motion 轨道。
- 重定向：ch-bas 转换骨架与 HF 骨架**世界 rest 相同、局部基不同** → 逐帧 `D=W_old(t)·W_old_rest⁻¹`，`W_new=D·W_new_rest`，`local_new=W_new_parent⁻¹·W_new`；pelvis 平移经新 `Bip01` 矩阵换算。walk/run 去掉线性前进位移并按「位移/时长」得到 naturalSpeed。Jump 的 UAL1 是 T-pose rest、Rocketbox 是 A-pose rest：v2.1 改为**混合重定向** — 躯干/头/锁骨用 world delta `W_tgt=W_src(t)·S⁻¹·T`（世界轴动作正确），四肢用 **aim**（把目标 rest 的「骨→子关节」世界方向转到源当前方向，避免 T→A 过冲）；手掌/脚趾随其后骨保持 rest。
- 构建：`node scripts/v3/avatar-build-v2.mjs` → `node scripts/v3/avatar-jump-retarget.mjs`（详见 §9）。

## 5. 状态机（`AvatarController`，v2）

**选择优先级**：`jump` > `turnLeft/turnRight` > `run` > `walk` > `idle`。

| 状态 | 进入条件 | clip | timeScale |
|---|---|---|---|
| `idle` | speed < 0.25 | `Idle` | 1 |
| `walk` | 0.25 ≤ speed < 3.6；speed<1.25 用 `WalkSlow`，否则 `Walk` | Walk / WalkSlow | `clamp(speed/natural × (1 + clamp(slope,±0.45)×0.5), 0.55, 1.8)` |
| `run` | speed ≥ 3.6；speed<4.2 用 `RunJog`，否则 `Run` | Run / RunJog | 同上（natural=5.839 / 2.88） |
| `turnLeft` | speed < 0.55 **且** turnRate > +0.7 rad/s | `TurnLeft` | `clamp(|turnRate| / 0.673, 0.55, 1.8)` |
| `turnRight` | speed < 0.55 **且** turnRate < −0.7 rad/s | `TurnRight` | 同上（0.725 rad/s） |
| `jump` | 见下 | `Jump` | 1 |

- **交叉淡入**：`nextAction.reset().play()` + `crossFadeFrom(prev, 0.18 s)`，不 warp。实测 45 ms 时 Idle .77 / Walk .23，约 0.42 s 后 Walk 1.0。
- **turnRate**：由 heading 差分得到（`angleDelta(prev,cur)/dt`，12/s 阻尼；单帧 >1.2 rad 视为传送→0）。
- **坡度**：`timeScale × (1 + clamp(slopeRadians,±0.45)×0.5)`；`leanPivot.rotation.x` 以 10/s 阻尼趋向 `clamp(slope×0.16, ±0.22 rad)`（上坡前倾、下坡后仰）；行走/奔跑时按 `turnRate` 做 `rotation.z = clamp(−turnRate×0.07, ±0.16 rad)` 的**转弯侧倾**。
- **左右转向**：`TurnLeft/Right` 的 pelvis 自身会转 ±90°。为配合外部 `heading`，`AvatarController` 把该 yaw 曲线从根节点里减去（乘 action 权重，含淡出阶段）：
  `root.rotation.y = heading − pelvisYaw(action.time) × actionWeight`；可见朝向始终 = `heading`。`heading` 停转后 turnRate 衰减→回 idle，权重淡到 0 时根 yaw 无缝回到 heading（实测归位后 `rootYaw === heading`，Δheading 正好 90°）。
  turn 的倍率由 `|turnRate| / naturalRate` 决定：`HikePhysicsPage` 的 ←/→ 速度 1.8 rad/s → timeScale 1.8；90° 回旋约 0.98 s 完成。
- **跳跃**（两种触发，等效）：
  1. **显式**（推荐，最精确）：`airborne: true`（或 `jump:true`）→ 开始；`airborne:false` → 落地。可另给 `verticalVelocity`（仅辅助，不用于触发）；
  2. **推断**（现有集成零改动）：看 `groundY` 在 ≤0.14 s 窗口内的上升量，减去当前坡度预期上升 `max(0,tan(slope))×speed×dtWindow` 后 **> 0.32 m** → 起跳（并 seek clip 到 0.08 s、`jumpStartY`=窗口初值）；落到 `jumpStartY+0.03` 以下或 vy 回落 → 落地。单帧 >0.9 m 视为传送（重置基线，不触发）。**上台阶（每级 0.16 m）与 25° 斜坡冲刺均不会误触**（QA 覆盖 steps 25.2°；另有 expectedRise 保护）。
  - **落地恢复**：落地后不立刻切走——保持 `Jump` 到 clip 末尾（1.61 s；本次落地约在 1.06 s）再交还 Idle/Walk/Run，避免「蹲一半→跑」跳变。若调用方传 `airborne:false` 且落地时已靠近 clip 尾，则立即交还。
  - 物理参考：`vy=5.2 m/s, g=9.81` → 滞空 1.06 s、最高 1.38 m；viewer 的 jump 模式即用同一抛物线驱动 `groundY`。
- **地面同步**：每帧 `root.position=(x, groundY, z)`，`root.rotation.y=heading−yawComp`；台阶上 groundY 目标逐级 0.16 m → 脚落在踏步顶（无脚 IK）。**v2.1 台阶缓动**：walk/run 时若 `|ΔgroundY| ≤ 0.25 m`，`root.position.y` 以 16/s 阻尼趋向目标（不再 0.16 m 瞬跳）；跳跃/传送/idle 直接对齐。`slopeRadians` 以 8/s 阻尼（过滤台阶端与射线抖动）。`snapshot().groundTargetY` 为未缓动的目标值。QA 采样 90 帧：max 每帧 ΔY = **0.0202 m**（此前 0.16 m 跳变），groundTarget 仍精确为 0.16 的倍数。
- **新输入字段**（都可选，旧调用照常）：`airborne?: boolean`、`verticalVelocity?: number`、`jump?: boolean`；输出 `snapshot()` 增加 `clip`、`turnRate`、`jumpElapsed`，`weights` 改为 `Record<string, number>`（clip 名 → 权重）。
- **兼容**：`walkSpeed` / `runSpeed` 选项仍接受（防旧调用 TS 报错）但**不再参与 timeScale**（改用 naturalSpeed）；`runThreshold` 默认 **3.6**（原来是 2.7）——游戏 2.7 m/s 现在对应 Walk，6.0 m/s 对应 Run。

## 6. 造型：斗笠 + 实时披风

- **斗笠**（`xingzheStyle.ts`）：还原 ConeGeometry + Torus 檐/箍 + 顶珠程序化几何；挂到 `Bip01_Head`（world attach，随头部动画），缩放 0.58、抬高到发际线以上，正面可见脸。
- **披风**（`Cloak.ts`，v2.1）：
  - 9 列 × 12 行质点（108 个）verlet 布料，**世界空间**模拟；顶行锚定 `Bip01_Spine2`（随躯干动画 / 跑跳起伏）。
  - **v2.1：UV 反向修正**（`u = 1 − c/(cols−1)`）：从身后看，「泰」纹章与「行者·云阶」正向可读（此前是镜像）。
  - **v2.1：固定步长子步**：每帧把 dt 拆成 ≤1/60 s 的子步（≤6 步），低帧率下也平滑稳定，不再用 clamp 把动作拖慢；约束权重修正（此前 free-free 对每端各做 100% 修正 = 2× 过冲，会注入能量导致上飘/抖动）。
  - **v2.1：防飘/防穿**：每个质点对列锚点做 tether（rest 距离 ×1.07，超出即拉回）；躯干胶囊（按身高收窄，用 **heading** 而非 root.rotation.y 作身体朝向帧）、「不可越过躯干正面」平面（local z ≤ −0.045）、地面钳制（**跳跃时跳过**，否则会把布压到空中脚底→翻到头顶）、肩高 +8 cm 上限；传送（单帧 root 位移 >0.8 m）时披风瞬时重挂到新姿态，不再被拖拽 3 m 而塌缩。
  - 风：两频叠加 `sin(2.6t+…) + sin(6.3t+…)` × 阵风包络（2.1 m/s²），行/列相位差 → 可见的连续抖动；阻尼 1.15/s、重力 9.8；约束 竖 1.0 / 横 0.38 / 斜 0.2 / 弯 0.22，3 迭代。
  - 渲染：非蒙皮 BufferGeometry（顶行 v=1、底行 v=0），每帧 computeVertexNormals；`DoubleSide`、castShadow、`frustumCulled=false`；512×768 Canvas 贴图（松绿织纹 + 金边 + 云纹 + 圆形「泰」纹章 + 「行者 · 云阶」）。
  - 驱动：`dressXingzhe(avatar)` 创建并把 `avatar.cloak` 设上；`AvatarController.update()` 末尾调用 `cloak.update(dt, this)`；`cloak.stats()` 给 QA 看 root-local 边界。
- **性能**：108 质点 × 约 400 约束 × 3 迭代 ≈ 1,300 次距离修正/帧，可忽略；每个披风 1 draw call。

## 7. 第三人称弹簧臂相机（`SpringArmCamera`，沿用 v1）

默认 fov 46、distance 4.9 m、targetHeight 1.32 m、pitch 0.2 rad、sphereRadius 0.28 m、groundClearance 0.35 m、armDamping 9/s、targetDamping 12/s。
- `camera = target + (sin(yaw)cos(pitch), sin(pitch), cos(yaw)cos(pitch)) × arm`，`yaw=heading+π` 即正后方（viewer 默认 orbitOffset −0.32 取 3/4 背身）。
- **球探**：中心 + 垂直臂平面内 ±r 的 4 条射线（共 5 条）取最小命中−0.04 为可用臂长；缩短**即时**、伸长 9/s 阻尼；`groundSampler` 把相机抬到地面 +0.35 以上；目标点 12/s 平滑、>8 m 跳变 snap。
- **实测**（QA）：身后 1.9 m 处 6×4×0.32 m 墙 → rest 4.90 m → **1.7126 m**（缩 3.187 m），移墙恢复 4.90 m；相机离脚 1.525 m。
- 未改 API：`update(dt, feetTarget, {yaw,pitch,distance,targetHeight}) → {armLength, restLength, blocked, cameraPosition}`。

## 8. 集成（给 lead / 现有 HikePhysicsPage）

**当前 `HikePhysicsPage.tsx` 的接线无需改动**即可得到 v2 真人 + 披风 + 斗笠 + 转向 + 跳跃推断：
```ts
const ctrl = new avMod.AvatarController(gltf, { walkSpeed: 2.7, runSpeed: 6.0 }) // 旧参数接受但忽略
stage.scene.add(ctrl.root); ctrl.root.visible = false
avMod.dressXingzhe(ctrl)            // 现在 = 斗笠 + 披风（并设好 ctrl.cloak）
...
avatar.update(dt, { speed: st.speed, slopeRadians: slope, groundY: st.y, heading, x: st.x, z: st.z })
```
- 速度映射（默认 naturalSpeed）：**2.7 m/s → `Walk` timeScale 1.806 ≈ 2.69 m/s**；**6.0 m/s → `Run` timeScale 1.028 ≈ 6.0 m/s**（跑跳间不会滑步太多）。若将来用别的速度，可直接传 `clipSpeeds` 覆盖，或调 `runThreshold`。
- 转向：`heading` 来自 `yaw+π` 的差分 → 站定按 ←/→ 自动 `TurnLeft/Right`；跑动中的转向是侧倾（bank），不必改代码。
- 跳跃：现有 `groundY: st.y` 的短窗口上升量已能触发 `Jump`（带坡度补偿防误触）。**想更精确/防边缘情况**，把物理状态里的两个字段传进来即可（可选，一行）：
  ```ts
  avatar.update(dt, { speed: st.speed, slopeRadians: slope, groundY: st.y, heading, x: st.x, z: st.z,
                      airborne: !st.grounded, verticalVelocity: st.vy })
  ```
  （`CharacterState` 已有 `grounded`、`vy`；有显式 `airborne` 时不再走窗口推断。）
- `C` 键 / 相机 / `HikePhysicsShell` 不用改：`spring` 的 `collisionObjects` 仍传 `visualRoots`；注意**不要把 avatar.root / cloak 放进 colliders**。
- 若 HUD 想显示中文状态：`snapshot().state` 新增 `turnLeft | turnRight | jump`（原来只有 idle/walk/run）。
- **集成冒烟（现有 HikePhysicsPage，零改动，Playwright 实测）**：`#/hike` → 古街，按 C 开第三人称 →
  - 按住 W：`state=walk, clip=Walk, speed=2.7, timeScale=1.8`；
  - Shift+W：`state=run, clip=Run, speed=6.0, timeScale=1.12`（含坡度因子）；
  - 按住 ←（站定）：`state=turnLeft, clip=TurnLeft, timeScale=1.8`，松开→`idle`；
  - 按 Space：`state=jump, clip=Jump`（推断触发，`jumpStarts=1`）；落地后恢复段播完自动回 `idle`，无二次误触发；
  - 全程 console 无 error。
- 可选升级：把 `walk → run` 的阈值按你的手感调；当前 3.6 让 2.7 落 Walk、6.0 落 Run。
- 旧 v1 字段：`avatar.actions` 从 Record 变 Map（viewer 已同步；lead 未直接用）；`setState()` 保留。

## 9. Viewer / QA / 截图

**打开**：`npm run dev` → `http://127.0.0.1:4173/src/game/avatar/viewer.html`（本次截图用已在运行的 `http://127.0.0.1:4174/src/game/avatar/viewer.html`）。Vite dev 页面，非生产路由。

**操作**：底部按钮或数字键 1–8：站立 / 行走 / 奔跑 / 登阶 / 上坡 / 左转 / 右转 / 跳跃；拖拽环视、滚轮缩放、R 复位。

**场景**：flat 石板曲径 + 松树/石灯/「泰山」石碑 + 远山晨雾（站/走/跑/转/跳）；steps 40 级 5 m 宽石阶（0.16 rise / 0.34 run / +6.4 m，25.2°）+ 护栏 + 「十八盘」石碑；slope 12° 22 m 长坡。
- 跳跃模式：原地抛物线（v=5.2, g=9.81）+ 前进 5.2 m/s；落地后播完 Jump 恢复段再循环。
- 转向模式：镜头固定，角色以 1.6 rad/s 原地转 90° 后停；可看到根朝向补偿（贴近自然回旋）。
- `window.__avatarDemo` QA API：`setMode / setOrbit / setPaused / setJumpSignal(inferred) / getSnapshot / probeCollision`。

**QA**：`node scripts/v3/avatar-verify.mjs`（需 dev server；`AVATAR_VIEWER_URL` 可覆盖）→ **32 PASS / 0 FAIL，console errors 0 / warnings 0**（`scripts/v3/avatar-verify-results.json`）。覆盖：
- idle 状态 / 权重 / 披风存在 / 臂长；idle→walk 淡入权重（.77/.23）；walk speed 1.5 × ts 1.003；run speed 5.6 × ts 0.959；
- 登阶 25.2°：groundTarget 1.92 = 12×0.16（仍是踏步顶）；rootY 缓动至目标（|y−target|<0.17）；WalkSlow × ts 1.205（= speed/natural × slopeFactor）；**逐帧采样 90 帧 max ΔY=0.0202 m**；12° 坡 ts 1.1084、y 随坡；
- Jump 显式：腾空 y>0.85、ts=1、jumpElapsed>0.18；落地恢复→Idle；**推断 Jump**（无 airborne 信号）也进入 Jump；
- TurnLeft：state/clip、heading +、rootYaw 补偿（Δ1.09 rad @ heading 1.44）、结束 +90° 且 rootYaw===heading；TurnRight 同理 −90°；
- 弹簧臂球探 4.90→1.7126 m 并恢复 4.90 m。
- **披风健康（v2.1 新增）**：idle 风摆 90 帧 hem 波动 0.013 m（有风、不飘走）；登阶传送后重挂正常；落地/转身后披风回到身后（bottomCenterY<0.9、maxY<1.5）。
- 性能（headless Chromium, 1440×900）：idle 约 114–120 fps。

**截图**（`docs/v2/screenshots/`，1440×900）：

| 文件 | 画面 |
|---|---|
| `m11-avatar-idle-standing-1440.png` | 站立，正面 3/4，斗笠+马甲+披风侧边，HUD arm 3.60 |
| `m11-avatar-walk-1440.png` | 行走 1.50 m/s，披风（泰纹章正向）背面 |
| `m11-avatar-run-1440.png` | 奔跑 5.60 m/s |
| `m11-avatar-steps-1440.png` | 登阶 25.2°、0.16 m 台阶吸附、披风 |
| `m11-avatar-slope-1440.png` | 12° 上坡，timeScale 1.11，前倾 |
| `m11-avatar-jump-1440.png` | 腾空 0.9 m：混合重定向 Jump 姿势（提膝/张臂），披风拖在身后、纹章正向 |
| `m11-avatar-turn-left-1440.png` | 左转 90° 回旋中（固定机位） |
| `m11-avatar-turn-right-1440.png` | 右转 90° |
| `m11-avatar-contact-sheet.jpg` | 以上 8 张 3×3 标注拼图（2160×1350） |

## 10. 已知限制 / 后续

- **写实度**：Rocketbox 是 2019 年的写实风格扫描级资产（7.8k tris、2K→WebP 贴图、175 blendshape）；比 chibi 真人化巨大一步，但不是 MetaHuman/照片级；远景/第三人称距离观感好，近景脸部贴图会显年代感。
- **面部**：175 morph target 保留但未驱动（无眨眼/口型/表情）；可后续在 `AvatarController` 里做偶发眨眼（eyeBlink morph）。
- **无脚 IK**：台阶 groundTarget 仍按 0.16 m 逐级（现已用 rootY 16/s 缓动 + slope 8/s 平滑，消除瞬跳）；脚掌没有独立落地 IK，极端速度（> clamp 1.8×）仍会滑步。
- **Jump**：UAL1 混合重定向（躯干 delta + 四肢 aim）后与源姿态一致；手指保持 rest、肩/手细节与 Rocketbox 动捕略有风格差；跳跃过程地面钳制关闭（避免布被压到脚底）；落地恢复约 0.55 s 可在 `jumpRecovering` 里剪短。
- **Turn**：单次 90° 回旋按箭头转头速度（1.8 rad/s）≈0.98 s；若按住转向键 >1.3 s，clip 播完后会停在末帧（权重补偿仍让角色朝 `heading`），松手才回 idle。连续长转可考虑把 turn 改 LoopRepeat（未做）。
- **披风物理**：轻量 verlet（非 PBD 精修）；碰撞用躯干胶囊 + 背平面 + 脚下地面（未接地形 sampler，陡下坡可能轻微入地/前摆时靠背平面兜底）；极端快速 180° 转身仍可能瞬间穿身；披风不计入碰撞。
- **弹簧臂**：仍只对传入网格 + groundSampler 生效；无角色遮挡淡出；不参与物理。
- **体积**：10.0 MB vs 0.44 MB；首次加载会明显变久；可对 GLB 做 gzip/brotli（服务器通常自动）。
- **viewer 仅 Vite dev**；未改生产入口。
- **构建脚本**：读 `.tmp/rb-avatar-05.glb`、`.tmp/rb-src/*.glb`、`.tmp/ual/UAL1_Standard.glb` 与 `.tmp/gt` 依赖；这些交付后可能被清掉——同内容副本在 `public/v3/avatar/source/`，重跑时把路径指过去即可（`PROVENANCE.md` §6）。
- 未改其他文档（`docs/v2/M11_INTEGRATION.md` 等仍是 v1 描述）。

## 11. 变更文件

- **新增/替换**：`public/v3/avatar/taishan-xingzhe.glb`（v2 10.6 MB）、`avatar-manifest.json`（v2）、`source/{PROVENANCE.md,rocketbox-avatar/*,rocketbox-clips/*,ual1/*,build-info-v2.json}`。
- **修改**：`src/game/avatar/AvatarController.ts`（v2 重写）、`xingzheStyle.ts`（斗笠+披风贴图）、`index.ts`、`viewer.ts` / `viewer.html`（8 模式 HUD）；**新增** `Cloak.ts`。
- **新增**：`scripts/v3/avatar-build-v2.mjs`、`avatar-jump-retarget.mjs`、`avatar-verify.mjs`（重写）、`avatar-contact.py`（重写）、`avatar-verify-results.json`。
- **截图**：`docs/v2/screenshots/m11-avatar-{idle-standing,walk,run,steps,slope,jump,turn-left,turn-right}-1440.png` + `m11-avatar-contact-sheet.jpg`。
- **未改**：`HikePhysicsPage.tsx`、`HikePhysicsShell.tsx`、`HikePage.tsx`、`App.tsx`、`hash.ts`、`package.json`、`vite.config.ts`、v2/v3 其他资产。
- 临时探针 `avatar-preview-*.mjs` 已删除；`.tmp` 里的 scratch 不属于交付。

## 12. v2.1 反馈修复记录（2026-12-19 r2）

用户反馈四类问题及处理：

| 反馈 | 根因 | 修复 |
|---|---|---|
| 披风「泰」字从后面看是反的 | 从背后看屏幕右 = local −X，而 UV 的 u 从 −X→+X 递增，文字被水平镜像 | `Cloak.ts` 生成 UV 时 **u = 1 − c/(cols−1)**；纹章/文字从背后正向可读（见 `m11-avatar-walk-1440.png`）。同时把碰撞用的身体局部帧从 `root.rotation.y` 改为 `avatar.heading`（转向补偿时 root 带 yaw 偏移，原帧是错的）。 |
| 跳跃动作扭曲、腿部不对 | UAL1 是 T-pose rest，Rocketbox 是 A-pose rest（世界 rest 朝向差 100–165°）。v2 的 rest-aligned 公式 `T·S⁻¹·W_src` 对躯干轴线/四肢方向都不对 | `avatar-jump-retarget.mjs` 改为**混合重定向**：躯干/头/锁骨用 world delta `W_src(t)·S⁻¹·T`；四肢（上臂→前臂、前臂→手、大腿→小腿、小腿→脚、脚→趾）用 **aim**：`q = setFromUnitVectors(targetRestDir, sourceCurrentDir)`，`W = q·T`。手掌/脚趾保留 rest 局部。18 根骨轨道（原 22）。对照 UAL1 源姿态截图：提膝、张臂、落地蹲一致。 |
| 披风帧数不够 / 跑偏 / 穿模 | ① 约束权重 `wA=wB=.5` 后又 ×2 → 自由-自由对每步做 2× 修正（过冲/注能）；② 帧 dt 被 clamp 到 33 ms → 低帧率步长大；③ 无 tether；④ 跳跃时把 root.y 当“地面”把布压到脚底→翻到头顶；⑤ `setMode` 传送 3 m 后披风留在原地被 tether 拉回 → 瞬间塌成披肩；⑥ 洞穴/转向时身体帧用错 | 见 §6：固定 1/60 子步、权重修正、tether、跳跃跳过地面钳制、传送重挂、heading 帧、背平面+胶囊+肩高上限、双频风。 |
| 登阶卡顿、不连贯 | ① groundY 每级 0.16 m 瞬跳（rootY 直接等于目标）；② slope 在台阶端突跳，timeScale 抖动；③ 1.3 m/s 时台阶节奏与步幅不匹配 | ① rootY 16/s 缓动（QA 实测每帧 ΔY ≤ 0.0202 m）；② slopeRadians 8/s 阻尼；③ 登阶速度 1.0 m/s → 自动用 `WalkSlow`（natural 1.012），timeScale 1.205，步频更贴合台阶；④ 仍保留 0.16 m 目标吸附。 |

- 相关 QA：32 PASS / 0 FAIL（`checks.passed=32,total=32`）；新增/更新断言：`idle: cloak hem flutters in the wind`、`steps: cloak re-hangs after the mode teleport`、`jump: cloak hangs back down after landing`、`turnLeft: cloak settles back behind after the pivot`、`steps: root Y eased…`、`steps: per-frame root-Y delta stays small (<0.08 m)`、`steps: slope-aware timeScale`（用 WalkSlow 1.012）、`steps: ground target snapped…`（用 groundTargetY）。
- 额外发现并修复：披风锚点原先在「首次初始化时的姿态」下标定（在蹲姿 re-hang 时会把肩点抬高 ~0.3 m → 披风被拖到肩上）；改为**在构造器里用 bind rest 姿态**标定 anchorLocal，再随 Spine2 骨世界矩阵走。
- `avatar-manifest.json` version 2.1；GLB sha 更新为 `723255cb85166ac62a0a6732cb0add491cec7bcc02754402e1da2661c1870fe8`（10,609,640 B；Jump 重定向后每骨通道数 18 + pelvis translation）。
## 13. 用户反馈：A/D、W+A、W+D 的朝向变化（2026-12-19 r3）

**现象**：`HikePhysicsPage` 每帧传 `heading = yaw + π`（相机前方）且 A/D 用 `strafe` 位移、W+A/W+D 斜走 → 角色始终面向相机前方、身体侧滑，没有转身/朝向变化。

**修复（只改 `AvatarController`，`HikePhysicsPage` 未改）**：
- 新增 `facing`（可见朝向）与 `inputHeading`：由 root 实际位移 `(dx,dz)/dt` 得到 `moveHeading = atan2(dx, dz)`；`faceMovement` 默认 true 时 `facing` 以 10/s 阻尼追向 `moveHeading`（`dampAngle`），`root.rotation.y = facing − yawComp`。
- 当调用方**主动转 heading**（←→ / 鼠标 / viewer 的 Turn 片段）时 `facing` 直接 snap 到 input heading，原有 Turn 片段与 90° yaw 补偿不变。
- 忽略传送：位移速度 >12 m/s（setMode / 重生）不当作移动方向，facing 跟 input heading；<0.3 m/s 的微动忽略。
- `bank` 侧倾改用 `facingRate`（横移/斜走转向也会自然压身）；`snapshot().heading` 现在是可见 facing，新增 `snapshot().inputHeading`（调用方传入的 heading）；`turnRate` 仍由 input heading 变化算（Turn 片段触发不变）。
- 视角：相机 yaw 仍由鼠标 / ←→ 控制（未自动跟转）；按住 A/D 时相机保持原朝向，可看到角色转向侧/斜前方行走；松键后朝向保留，再按 W 会转回相机前方。

**实测（#/hike 古街，Playwright，base inputHeading=3.205 不变）**：
- D 按住 650 ms：`heading 3.21 → 1.85`（Δ −1.36 rad，目标 −π/2），state walk 2.7 m/s；
- W+D：`heading → 2.40`（Δ −0.81 ≈ −π/4）；W+A：`→ 3.79`（Δ +0.58，向 +π/4 收敛中）；S：`→ 3.08`（≈π，转身面向相机走）；W（从朝左 1.48 恢复）：→ 0。
- 说明：W+D/W+A 位移是 forward+strafe 未归一化（3.82 m/s，旧物理行为）→ 触发 RunJog（阈值 3.6）；这是既有物理实现，未在本轮改动。

** Viewer QA 新增**：`strafe` 模式（`__avatarDemo.setMode('strafe')`，沿路走但 input heading 偏 90°，模拟按 D）：
- `strafe: facing turns away from the 90°-off input heading toward travel (~π/2)` → off = 1.5569 rad；
- `strafe: visible facing matches the actual travel direction (<0.2 rad)` → faceErr = 0.0013 rad；
- QA 合计 **32 PASS / 0 FAIL**，0 console error/warning。