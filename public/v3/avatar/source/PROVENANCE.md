# 泰山行者 · 云阶 — 资产来源与许可 (v2)

本目录只保存来源副本与许可说明；实际加载的资源是上层的 `taishan-xingzhe.glb`。

## 1. 人体 / 骨骼 / 蒙皮 / 贴图

- 来源：**Microsoft Rocketbox Avatar Library**，人物 `Male_Adult_05`（`m009_hipoly_81_bones_opacity`，80 关节 + 175 面部 morph target，7,836 tris）。
- 获取渠道：Hugging Face 数据集 `codepawl/rocketbox-avatars-glb` — `objects/male-adult-05/male-adult-05.glb`
  <https://huggingface.co/datasets/codepawl/rocketbox-avatars-glb>
- 原始仓库：<https://github.com/microsoft/Microsoft-Rocketbox>（Copyright (c) 2020 Microsoft）。
- 许可：**MIT**。许可文本与引用：`LICENSES.md`（本目录）；论文引用 Gonzalez-Franco et al. 2020, doi:10.3389/frvir.2020.561558。
- 副本：`rocketbox-avatar/male-adult-05.source.glb`（3,173,396 B，sha256 `9d5502be…92daa6`）。原始为 meshopt/WebP/quantized 的 `objects` 版；构建时用 gltf-transform 解压 meshopt 并合并动画，**网格/骨骼/贴图未改**。

## 2. 动捕动作（Idle / Walk / WalkSlow / Run / RunJog / TurnLeft / TurnRight）

- 来源：**Microsoft Rocketbox Motion Capture clips**（同一 Microsoft-Rocketbox 仓库），commit `0943055db6ec570bcef9f2c8b41c9e5467c808f9`。
- 原始 FBX（`Assets/Animations/all_animations_max_motextr_*`）：`m_idle_neutral_01`（static）、`m_walk_fast_01`、`m_run_fast_01`、`m_walk_neutral_01`、`m_run_neutral_01`（xy，有前进位移→已去根位移成原地）、`m_turn_left_90`、`m_turn_right_90`（xyz，原地 90° 回旋）。
- 转换：Blender 5.2.1 + `ch-bas/rocketbox-threejs` 的 `pipeline/convert-anim.py`（MIT，把 FBX 动捕转写到参考骨架 `Male_Adult_01` 上）；输出在 `rocketbox-clips/*.glb`。
- 重定向：`scripts/v3/avatar-build-v2.mjs` 把「ch-bas 转换骨架（世界 rest 与 avatar 一致、局部基不同）」的每帧世界朝向转到 Rocketbox HF 骨架的世界 rest 上：`D=W_old(t)·W_old_rest⁻¹`，`W_new=D·W_new_rest`，`local_new=W_new_parent⁻¹·W_new`；pelvis 平移通过新 Bip01 矩阵换算；walk/run 去掉线性前进位移并记录 naturalSpeed。
- 许可：**MIT**（Copyright (c) 2020 Microsoft）。

## 3. 跳跃（Jump）

- 来源：**Quaternius Universal Animation Library 1 (UAL1)** — `Jump_Start`、`Jump_Loop`、`Jump_Land`；CC0 1.0。
- 取用副本：`ual1/UAL1_Standard.glb`（7,618,436 B，来自 <https://github.com/NafisRayan/Animate-Rigged-Humanoid-No-Blender> 对 UAL1 的镜像；原始发布 <https://quaternius.com/>）。
- 重定向：`scripts/v3/avatar-jump-retarget.mjs`。UAL1 是 T-pose，Rocketbox rest 是 A-pose，故使用「rest 对齐的世界朝向」公式 `W_tgt(t)=T·S⁻¹·W_src(t)`（T/S 为 target/source 的世界 rest 四元数），再转局部；21 根躯干/四肢骨骼映射，手指/面部保持 rest。
- 合成：`Jump_Start[0..0.25s] + Jump_Loop[0..0.61s] + Jump_Land[0..0.75s]` → 1.61 s；`Jump_Land` 从 0.86 s 开始，使落地蹲（0.2 s 处）对齐物理落地时刻（vy=5.2、g=9.81 → 1.06 s）。

## 4. 斗笠 / 披风（项目原创）

- `src/game/avatar/xingzheStyle.ts`：CanvasTexture 披风贴图（松绿织纹 + 金边 + 「泰」纹章）与程序化斗笠（ConeGeometry + Torus …，挂 `Bip01_Head`）。
- `src/game/avatar/Cloak.ts`：9×12 verlet 布料网格，锚定 `Bip01_Spine2`，世界空间模拟 + 躯干胶囊/地面碰撞 + 风，逐帧写回非蒙皮 Mesh。
- 原创几何/贴图，随项目许可；无外部图片。

## 5. v1（已取代）

- KayKit Character Pack: Adventurers 1.0 的 `Rogue_Hooded`（CC0，Kay Lousberg）chibi 版「泰山行者 · 云阶」仍留在 `source/`（`kaykit-rogue-hooded.glb`、`KAYKIT-LICENSE.txt`、`KAYKIT-README.md`）备查，但已不再被 viewer 或 `taishan-xingzhe.glb` 使用。

## 6. 构建脚本

- `scripts/v3/avatar-build-v2.mjs` — decode meshopt avatar → retarget 7 Rocketbox clips → merge → write `taishan-xingzhe.glb`（约 10.0 MB）。
- `scripts/v3/avatar-jump-retarget.mjs` — retarget UAL1 jump set → append `Jump` clip → 最终 10,592,836 B，sha256 `ad7c8725…c6c8293`。
- `scripts/v3/avatar-inspect.mjs`、`avatar-verify.mjs`（Playwright QA）、`avatar-contact.py`。
- 构建期依赖：`.tmp/gt` 中安装的 `@gltf-transform/core|extensions`、`meshoptimizer`（仅构建时，不进产品依赖）；Blender 5.2.1（仅构建时）。
