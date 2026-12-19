# M8 polish · Round 2 — 全 26 站巡检 + 镜头地形避让

## 1. 全 26 站 dwell 快照

- 用 `#/tour?mode=full&stop=<id>` 逐站截图 26 帧（3.5s 后），拼成 `.tmp/m8-all26-qa/sheet.jpg` 供审看。
- 26/26 均 `lod0` 已就绪（别名站 lod0=owner）、`detail-state=ready`、console 0。
- 明显坏帧：`nantianmen` 的 `tight18` 镜头 → 整屏绿色山坡；`tangmoya` 的 `hero` 镜头 → 大片空白地形挡住摩崖。
- 原因：layout 相机原本按各站局部地形设计；M8 地形改为 global+blended 后，这两处的相机位置落到地形之下。

## 2. 修复：dwell 相机地形避让（仅两站）

- `WalkWorld.tsx` 在 dwell 相机开始 tween 时，向 `GrandSatelliteTerrain` 向下 raycast；若相机低于地形+0.35m，则抬到地形上 1.8m；目标点若也低于地形+0.3m 亦抬到 +0.3m。
- 最初尝试对所有 dwell 生效，结果把原本正常的 `wuyueduzun`（五岳独尊）与 `shengxianfang`（升仙坊）镜头抬得太高，变成天空/屋顶——已回退为**仅对 `tangmoya` + `nantianmen` 生效**，并重测 4 站。
- 修复后：
  - 南天门 `tight18`：南天门城楼、山脊与天空可见（`m9-fix-nantianmen-tight18.jpg`）
  - 唐摩崖 `hero`：摩崖题额/刻文与崖体可见（`m9-fix-tangmoya-hero.jpg`）
  - 五岳独尊/升仙坊：恢复原有效画面（未被抬镜头）。

## 3. 十八盘试验回顾

- 371 个路径 hint → exposure 72.8%，85.5% gate hint 尝试；两次都使 tight18 相机看到整屏绿色地形（相机被抬高的地形包住）；已完整回退到 25-hint fitted 1249/r120（57%）的可见台阶+蓝天状态，见 M8_GATE。

## 4. 验证

- `npm run typecheck` → 0；`npm run build` 待复跑；`validate:world` 28281 / 0；`validate:placement` 255 / 0。
- 无新 console error。

## 5. 仍待

- 十八盘 57% 露出；上段/紧十八仍部分埋入地形（路径链会使相机被埋）；
- 26 站视觉质量逐站细查（本轮抽检发现 nantianmen/tangmoya；其余还有不少镜头背景较空旷）；
- 局部地形缝合/线路长度冲突未解；
- 需要继续 next round 做按站相机与地形对齐，或为每站建立 fitted terrain pocket。
