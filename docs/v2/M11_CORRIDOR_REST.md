# M11 r7：corridor-rest 9.46km 环境 props（scatter / rails / 云步桥）接线

状态：task-70 完成 · 2026-12-19 · 默认 corridor 生效

## 接线

- `public/v3/corridor/props-corridor-rest.glb`（7.98MB；5,500 个对象统计里 2575 props：pine 651 / cypress 448 / broadleaf 147 / rock 556 / rail 758 / bridge-parapet 14 / bridge 1；276,984 verts / 111,176 tris）
  - 资产范围：[0,1600] ∪ [1910,8251.5] ∪ [8890.1,10412.2]（已排除 street 1600–1910 与 18pan 8251.5–8890.1）。
  - 加载：corridor full（strip 默认）boot 时**整包加载一次** → stage.scene + visualRoots（SpringArm 碰撞）→ **完整 trimesh collider**（111,176 tris，friction .8）→ `extraColliders += 1`。
  - 统计：`restPropsTris = 111176`；host dataset `physicsRestProps`；triangles 计入。
- 其他 area 不加载（仅 isFullCorridor）；`shibapan-corridor` 仍用 props-shibapan；street 仍 street OBB；`?nostrip=1` 行为未动。

## 实测（1440×900，0 console error）

| 起点 | ready | colliders | tris | simulateFollow |
| --- | --- | --- | --- | --- |
| corridor s0 | 6006ms | 2 (strip+rest) | 125,616 | 45s → s126, byp 0 (1 次瞬时 g=false) |
| corridor s2600 | 5177ms | 2 | 125,656 | 45s → s2722 y334.6（props 可见：松/柏/石）|
| corridor s1652 | 6609ms | 459 (strip+street457+rest) | 125,656 | 45s → 1774 allG |
| corridor s8251.5 | 6113ms | 3 (strip+rest+props) | 195,538 | 45s → 8320.9 allG；rail 2.38 ✓ |
| corridor s5800 | — | — | — | 30s → 5886（byp5 cl5）|
| corridor s7362 (云步桥) | — | — | — | 30s → 7449（byp5 cl10）|

- **全段链**（默认，无参数）：0→1546→3107→4674→6238→7561（同 page ~1300m 后 stuck，同 r6m 现象）→ fresh 7561→9143.1→**10412.1 DONE**。→ 加 rest props collider 未引入新 blocker。
- ready 时间由 ~3.5–5s → ~5–6.6s（+~1s，整包 8MB + trimesh build）。

## 截图

- docs/v2/screenshots/m11r7-corridor-rest-s2600.png（松/柏/石可见）
- docs/v2/screenshots/m11r7-corridor-rest-s5800-rails.png（陡坡 rail 段；可见 rails/树）
- docs/v2/screenshots/m11r7-corridor-rest-s7362-bridge.png（云步桥：栏板/拱券几何；视角下可见桥体/拱顶）
- docs/v2/screenshots/m11r7-corridor-rest-s1652-street.png（street 仍正常）

## 已知

- 云步桥 s7362 第一人称截图有大块拱顶/桥体几何在上方（同一 asset 的 bridge parapet/intrados）；不影响 simulateFollow（7449 通过）。
- 同 page 长走 (~1300m) 到 7561 偶发 stuck（r6m 已有，fresh page 续跑即通）。