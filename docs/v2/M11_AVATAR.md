# M11-D：第三人称数字人「泰山行者 · 云阶」+ 走 / 跑 / 登阶动画状态机原型

> 状态：完成（timebox）。范围：`public/v3/avatar/**`、`src/game/avatar/**`、`scripts/v3/avatar*`、本文档、`docs/v2/screenshots/m11-avatar-*`。
> **未改 HikePage / App / hash / 其他共享文件**；不接主路由，独立 viewer 在 Vite dev 下验证，供 lead 集成。

## 0. TL;DR

- **资产**：CC0 的 KayKit Character Pack: Adventurers 1.0（`Rogue_Hooded`）→ 去武器、只留三段动画、压缩为 **441,900 B** 的 `taishan-xingzhe.glb`（6,035 tris / 5,586 verts / 41 joints / 6 个蒙皮网格）。再叠加程序化**斗笠**（`xingzheStyle.ts`）→「泰山行者 · 云阶」。
- **状态机**：`AvatarController` 按速度切换 Idle ↔ Walk ↔ Run（阈值 0.25 / 2.7 m/s，0.16 s 交叉淡入）；播放速率随实际速度缩放；**坡度感知**：timeScale × `(1 + slope×0.5)` + 上/下坡身体前倾/后仰；根节点贴合调用方给的 groundY，台阶逐级吸附。
- **相机**：`SpringArmCamera` 第三人称弹簧臂：环绕 yaw/pitch、缩短即时 / 伸长阻尼、**5 射线球探（sphere cast，r=0.28 m）**、地面高度钳制。实测：1.9 m 后 6×4 m 墙使弹臂 4.90 → **1.71 m**，移墙后恢复 4.90 m。
- **Viewer**：`/src/game/avatar/viewer.html`（Vite dev）5 个演示模式：站立 / 行走 / 奔跑 / 登阶 / 上坡。
- **QA**：`node scripts/v3/avatar-verify.mjs` → **19 项断言全过、0 console error / 0 warning**；1440×900 截图 5 张 + contact sheet。

## 1. 交付物

| 路径 | 内容 |
|---|---|
| `public/v3/avatar/taishan-xingzhe.glb` | 成品 GLB：441,900 B，sha256 `54ca828e…5c00b9e2`，6,035 tris / 5,586 verts / 41 joints / 6 skinned meshes / 3 clips |
| `public/v3/avatar/avatar-manifest.json` | 来源、许可、SHA-256、clips 时长、骨骼/面数、归一化与 root-motion 说明 |
| `public/v3/avatar/source/` | 原始 `kaykit-rogue-hooded.glb`（3.60 MB）+ `KAYKIT-LICENSE.txt` + `KAYKIT-README.md`（溯源/复核用） |
| `src/game/avatar/AvatarController.ts` | glTF 加载结果 → 归一化 1.72 m 的 rig + Idle/Walk/Run `AnimationMixer` 状态机 |
| `src/game/avatar/SpringArmCamera.ts` | 第三人称弹簧臂 + sphere-cast 碰撞 + 地面钳制 |
| `src/game/avatar/xingzheStyle.ts` | 程序化斗笠，挂在 `head` 骨骼上跟随动画（`dressXingzhe`） |
| `src/game/avatar/index.ts` | 对外导出（lead 从 `src/game/avatar` 引入） |
| `src/game/avatar/viewer.html` + `viewer.ts` | 独立 dev 验证页（three.js 场景、5 模式、HUD、可重复 QA API） |
| `scripts/v3/avatar-build.mjs` | 源 GLB → 成品 GLB 的裁剪/压缩脚本（可重复） |
| `scripts/v3/avatar-inspect.mjs` | GLB 动画/骨骼/材质巡检小工具 |
| `scripts/v3/avatar-verify.mjs` + `avatar-verify-results.json` | Playwright QA：断言 + 截图 + 全量快照 JSON |
| `scripts/v3/avatar-contact.py` | 5 张截图 → 2 行 contact sheet（带标注） |
| `docs/v2/screenshots/m11-avatar-*.png/.jpg` | 1440×900 截图 + `m11-avatar-contact-sheet.jpg` |

## 2. 许可与来源（CC0 1.0）

- 来源：**KayKit Character Pack: Adventurers 1.0**，作者 Kay Lousberg / KayKit Game Assets（<https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0>，原发布页 <https://kaylousberg.itch.io/kaykit-adventurers>）。
- 许可：**CC0 1.0 Universal**（`public/v3/avatar/source/KAYKIT-LICENSE.txt` 原文：*“This content is free to use in personal, educational and commercial projects … crediting … is not mandatory”*）。无需署名；本页与 viewer 仍自愿署名。可商用、可修改、可再分发。
- 源文件：`source/kaykit-rogue-hooded.glb`，sha256 `93e6e252…abb91545`；仓内保留源文件与许可文本备查。
- 修改（`scripts/v3/avatar-build.mjs` 可复现）：
  1. 删除 5 个武器/投掷物节点：`Knife_Offhand`、`1H_Crossbow`、`2H_Crossbow`、`Knife`、`Throwable`（连同其父节点 children 引用与动画通道）→ 行者而非战斗盗贼；
  2. 仅保留 3 段动画并改名：`Idle`→`Idle`、`Walking_A`→`Walk`、`Running_A`→`Run`（其余 73 段丢弃）；
  3. 压缩未被引用的 accessor/bufferView；**网格、骨骼、贴图、材质未改**；`asset.generator`/`extras` 加溯源注释。
- 体积：3,597,652 B → **441,900 B**（−87.7%）。
- 斗笠为项目原创程序化几何（`xingzheStyle.ts`，纯 three.js 基础几何 + 纯色材质，无外部贴图）；源 rig 仍为 CC0，故整包可视为 CC0/项目自有。

## 3. 资产规格

| 项 | 值 |
|---|---|
| 文件 | `public/v3/avatar/taishan-xingzhe.glb` |
| 大小 / sha256 | 441,900 B / `54ca828e2ba893328c4c047bc089eb2350311cc52232993afe33d8bf5c00b9e2` |
| 网格 | 6,035 tris / 5,586 verts / 6 个 skinned meshes（Body、Head_Hooded、Arm L/R、Leg L/R）+ 斗笠（运行时 ~0.6k tris） |
| 骨骼 | 41 joints，1 个 skin；单材质 `rogue_texture`（1 张 1024² 渐变图集） |
| 坐标 | Y-up，米；**面朝 +Z**（viewer 正面机位 yawOffset=2.55 rad 能看到脸）；脚在局部 y=0，x/z 居中 |
| 归一化 | `AvatarController` 用 `Box3` 实测后等比缩放至 **1.72 m** 并平移脚底到 y=0（viewer 实测 bbox：x ±0.742，y 0–1.72，z ±0.442） |
| 动画 | `Idle` 1.0667 s / 123 ch，`Walk` 1.0667 s / 123 ch，`Run` 0.8 s / 122 ch |
| Root motion | **原地动画**：三段动画 root 骨水平位移均为 0；Run 仅有 0.05 m 垂直起伏 → 位移由调用方驱动 `avatar.root` |
| 风格 | KayKit 低模 chibi 比例（大头 Q 版）兜帽行者 + 程序化斗笠；非写实人体扫描 |

## 4. 动画状态机（`AvatarController`）

构造：`new AvatarController(gltf, options?)`；`gltf` 为 `GLTFLoader().loadAsync()` 的 `{ scene, animations }`。默认会找 clip 名 `Idle` / `Walk` / `Run`（可用 `clipNames` 覆盖）。

| 状态 | 进入条件（速度阈值） | 动画 | timeScale |
|---|---|---|---|
| `idle` | `speed < 0.25 m/s` | `Idle` | 1 |
| `walk` | `0.25 ≤ speed < 2.7 m/s` | `Walk` | `clamp(speed/1.35 × slopeFactor, 0.55, 1.8)` |
| `run` | `speed ≥ 2.7 m/s` | `Run` | `clamp(speed/4.0 × slopeFactor, 0.55, 1.8)` |

- **切换**：状态变化时 `nextAction.reset().play()` + `crossFadeFrom(prev, 0.16 s)`（不 warp）；权重线性过渡。实测 45 ms 时 idle 0.740 / walk 0.260，445 ms 后 walk 1.0 / idle 0。
- **速度缩放**：`walkSpeed = 1.35`、`runSpeed = 4.0` 为 timeScale=1 的参考速度（默认值，可调）；速度不足/超速时时间缩放（最小 0.55，最大 1.8）。
- **坡度感知（ascend / descend 的映射）**：没有独立的 ascend/descend clip；用 `slopeFactor = 1 + clamp(slopeRadians, ±0.45) × 0.5` 调慢上坡步频、调快下坡；`leanPivot.rotation.x` 以 10/s 阻尼趋向 `clamp(slopeRadians × 0.32, ±0.35 rad)`（约 ±20° 上限）：上坡前倾、下坡后仰。
- **地面同步**：调用方每帧传 `groundY`（以及可选 `x`、`z`、`heading`）→ `root.position.y = groundY`、`root.rotation.y = heading`；台阶上 groundY 逐级跳 0.16 m，脚底逐级落在踏步顶面（无脚部 IK）。
- **实测**（`avatar-verify-results.json`）：
  - 平地 walk 1.35 m/s → timeScale 1.0；平地 run 4.0 → 1.0；
  - 登阶（40 级，rise 0.16 / run 0.34，坡度 25.2°）速度 1.0 → timeScale **0.9036**（公式精确匹配），途中 y=2.08 恰为 13×0.16 台阶顶面；
  - 12° 坡速度 1.25 → timeScale **1.0229**（公式精确匹配），y 随 12° 坡面抬升；
  - Run→Idle 回切后 idle 权重 1.0。

`avatar.update(dt, { speed, slopeRadians, groundY, heading, x, z })` 返回本帧状态；`snapshot()` 给 HUD/QA 用（state、speed、timeScale、slopeDegrees、weights、clipTime）。

## 5. 第三人称弹簧臂相机（`SpringArmCamera`）

默认：fov 46、distance 4.9 m、targetHeight 1.32 m（肩/头线）、pitch 0.2 rad、sphereRadius 0.28 m、groundClearance 0.35 m、armDamping 9/s、targetDamping 12/s。

- **位置**：`target = feet + (0, targetHeight, 0)`；`camera = target + (sin(yaw)·cos(pitch), sin(pitch), cos(yaw)·cos(pitch)) × arm`，`camera.lookAt(smoothTarget)`。`yaw = heading + π` 即在角色正后方（viewer 加 `orbitOffset` 默认 −0.32 rad 取 3/4 背身）。
- **球探碰撞（sphere cast）**：沿臂方向发 5 条射线——中心 + 在垂直于臂的平面内偏移 ±r 的 4 条（r=0.28 m）；取最小命中距离 − 0.04 作为可用臂长，上限为 rest distance。碰撞对象由 `setColliders(objects)` 传入（递归 intersect）。
- **弹簧**：命中缩短**立即生效**（不穿墙），离开后以 9/s 阻尼回弹到 rest；目标点以 12/s 阻尼平滑，换场景/远距传送时自动 snap。
- **地面钳制**：`setGroundSampler((x,z)=>y|null)`，相机 y 不低于 `ground(x,z)+0.35`。
- **碰撞实测（QA 内 `probeCollision()`）**：在角色身后 1.9 m 放 6×4×0.32 m 墙，固定 yaw 朝墙 → rest arm **4.90 m** → blocked arm **1.7126 m**（缩短 3.187 m），相机离脚 1.525 m；移墙后恢复 4.90 m、`blocked=false`。
- 公开 API：`update(dt, feetTarget, {yaw,pitch,distance,targetHeight})` → `{armLength, restLength, blocked, cameraPosition}`；`setPose / orbit / reset / setColliders / setGroundSampler`；`camera` 属性即 `PerspectiveCamera`。

## 6. 集成用法（给 lead / HikePage 接线）

```ts
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { AvatarController, SpringArmCamera, dressXingzhe } from '../game/avatar'

// 1) 加载（一次性；GLB 走 public 路径）
const gltf = await new GLTFLoader().loadAsync('/v3/avatar/taishan-xingzhe.glb')
const avatar = new AvatarController(gltf, { walkSpeed: 1.35, runSpeed: 4.0 })
scene.add(avatar.root)
dressXingzhe(avatar) // 可选：斗笠；自动挂到 head 骨骼
avatar.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true } })

// 2) 相机（只需建一次）
const spring = new SpringArmCamera({
  collisionObjects: [terrainMesh, ...solidMeshes], // 地形/走廊/建筑实体网格；勿放角色自身
  groundSampler: (x, z) => groundAt(x, z) ?? null,
})
scene.add(spring.camera)

// 3) 每帧：hike 现有的 path/pivot 位置 → x,z,heading；速度 m/s；坡度 rad（上坡为正）
const state = avatar.update(dt, { speed, slopeRadians, groundY, heading, x, z })
const arm = spring.update(dt, new THREE.Vector3(x, groundY, z), {
  yaw: heading + Math.PI + orbitOffset, // orbitOffset: 鼠标/按键控制，0=正后方
  pitch: 0.2,
  distance: 4.9,
})
// 第一/第三人称切换：avatar.root.visible = thirdPerson; 第一人称时直接继续用现有眼高相机
```

- **速度**：若 hike 的行走/奔跑速度不是 1.35 / 4.0，请在构造参数里设实际巡航速度（`walkSpeed` / `runSpeed`），阈值 `walkThreshold`(0.25) / `runThreshold`(2.7) 也可调；速率 clamp 可到 1.8。
- **坡度**：从走廊中心线高程（或 ground sampler）取 `atan((h(s+1)-h(s))/1)` 即可；台阶段建议用整段平均坡度（如十八盘 ≈ 25°），HUD 可显示 `avatar.snapshot().slopeDegrees`。
- **碰撞体**：`SpringArmCamera` 用 three `Raycaster`，只测传入的网格；若已用 Rapier，可直接传可视 terrain/corridor mesh（不必转 collider）。不要传 `avatar.root` 的 skinned mesh，否则会自遮挡。
- **C 键**：本任务**未改 HikePage**（按要求）；lead 可在 `C` 里切换 `thirdPerson`：显示 `avatar.root`、用 `spring.update()` 的 `camera.position/quaternion` 驱替现有相机，退出时恢复。
- **不会新增依赖**：只用项目已装的 `three` + `three/addons/loaders/GLTFLoader.js`。

## 7. Viewer 与验证

**打开**：`npm run dev`（Vite dev，默认 4173）→ `http://127.0.0.1:4173/src/game/avatar/viewer.html`。本次截图使用的是已在运行的 dev 服务 `http://127.0.0.1:4174/src/game/avatar/viewer.html`。
> viewer 是 Vite dev 页面（TS 由 Vite 即时编译），**不是生产构建入口**，未改 `index.html`/`App.tsx`/路由；生产环境请用 `src/game/avatar` 模块。

**操作**：底部按钮或数字键 `1–5`：站立 / 行走 / 奔跑 / 登阶 / 上坡；鼠标拖拽环视、滚轮缩放、`R` 复位。顶部 HUD 显示 state、speed、slope、arm；右上角「弹臂 arm」变橙表示被球探碰撞缩短。

**场景**（均程序化搭建，仅测试用）：
- flat：石板曲径 + 松树/山石/石灯/「泰山」石碑 + 远山晨雾（idle/walk/run 自动沿路走，绕回起点）；
- steps：40 级石阶（5 m 宽，rise 0.16 m，run 0.34 m，+6.4 m，坡度 25.2°，两侧护栏/柱 + 「十八盘」石碑），自动登阶；
- slope：12° 长坡（22 m，+4.68 m）+ 护栏。

**QA**：
```sh
node scripts/v3/avatar-verify.mjs   # 需 Vite dev 已启动；AVATAR_VIEWER_URL 可覆盖
```
结果：**19 PASS / 0 FAIL；console errors 0；console warnings 0**（`scripts/v3/avatar-verify-results.json`）。断言覆盖：idle/walk/run 状态、权重淡入、速度与 timeScale、登阶 25.2° + 0.16 m 台阶吸附、12° 坡 timeScale、弹臂碰撞/恢复、run→idle 回切。HUD 在 1440×900 无 console 报错；headless Chromium idle 约 120 fps。

**截图（1440×900，`docs/v2/screenshots/`）**

| 文件 | 画面 |
|---|---|
| `m11-avatar-idle-standing-1440.png` | 站立 Idle，正面 3/4 机位，HUD 0.00 m/s / 0° / arm 3.60 m（主动拉近的肖像机位） |
| `m11-avatar-walk-1440.png` | 行走 Walk，1.35 m/s，平路，背身 3/4 春雾山径 |
| `m11-avatar-run-1440.png` | 奔跑 Run，4.00 m/s，平路 |
| `m11-avatar-steps-1440.png` | 登阶：25.2° 石阶上，HUD speed 1.00 / slope 25.2 / arm 4.90 m，脚踩台阶顶 |
| `m11-avatar-slope-1440.png` | 12° 上坡，HUD timeScale 1.02 |
| `m11-avatar-contact-sheet.jpg` | 以上 5 张的 2 行标注 contact sheet（2160×900） |

## 8. 已知限制 / 后续

- **风格**：KayKit 低模 chibi（大头短身）兜帽行者 + 斗笠，非写实；不是扫描/高精度人体。
- **没有独立 ascend/descend 动画**：坡度通过 timeScale + 身体倾角映射（可选要求的替代实现）；登阶时脚与台阶顶面逐级硬吸附（0.16 m 跳变），有轻微滑步，无脚部 IK / 步幅匹配。
- **无 strafe / 后退 / 跳跃动画**：仅 Idle/Walk/Run；如 lead 需要，可从源 GLB 的 75 段里再加 `Walking_Backwards` 等（`avatar-build.mjs` 里改 `CLIP_MAP` 即可）。
- **状态机无迟滞**：阈值附近抖动时可能频繁淡入淡出（原型可接受；可加 hysteresis）。
- **弹簧臂只对传入网格与 groundSampler 生效**：未做 Rapier capsule / 遮挡角色淡出 / 近裁剪面处理；不做墙体物理。
- **未接入 `#/hike`**：`C` 仍是占位；`HikePage.tsx` 未改（按要求，由 lead 接线）。
- **viewer 仅 dev**：Vite dev URL；未改生产入口，故生产 `dist` 不含 `/src/game/avatar/viewer.html`。

## 9. 变更文件

- 新增：`public/v3/avatar/{taishan-xingzhe.glb,avatar-manifest.json,source/*}`；`src/game/avatar/{AvatarController.ts,SpringArmCamera.ts,xingzheStyle.ts,index.ts,viewer.html,viewer.ts}`；`scripts/v3/avatar-{build,inspect,verify}.mjs`、`avatar-contact.py`、`avatar-verify-results.json`；`docs/v2/M11_AVATAR.md`；`docs/v2/screenshots/m11-avatar-*`（5 PNG + contact sheet）。
- 未改：`HikePage.tsx`、`App.tsx`、`src/lib/hash.ts`、`src/game/**` 其他文件、`package.json`、`vite.config.ts`、v2/v3 其他资产。
