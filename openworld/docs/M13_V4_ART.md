# M13 · openworld 接入 M12 v4 写实资产（十八盘 man18 + 全廊道 allpaving）

日期：2026-12-19（task-74 / task-76 M14 同步）。范围：只改 `openworld/`。备份在 `.tmp-v4-backup/`。

> **M14 同步（15:50）**：world-builder 的 M14 重做几何 + 照片颗粒贴图已传播到全 638.6 m man18 与 allpaving。本目录重新 `npm run assets` 同步：v4 树 **160 files / 163,379,425 B**（clean copy；`prepare-assets` 先删旧 `public/data/v4` 再复制），man18 **193,001 v / 288,784 t / 11,995,628 B**，allpaving 66 chunks（170,391 v / 312,984 t，`granite_paving` a/b/c 变体 by `chunk%3`，同一 material 名 `v4_paving_slab_all`），`textures/**` 同步 M14（同文件名）。world.v2 经 `build-world.mjs` 重建：M14 首建 hash `777694355d6da2a0`；随后其他 agent 在 15:51 又更新 B1 decisions 重建为 **`134d92033446017c`**（v4 overlay 每次自动重跑，11 stairs cells / 295,122 tris 不变），3 routes / 80 cells；M14 证据在 `evidence/m14-v4/`。下文 M13 具体数字保留作对照。

## 接入内容

- **资产复制**：`scripts/prepare-assets.mjs` 现在先清掉旧 `public/data/v4` 再把 `../public/v4` 整树复制到 `public/data/v4`（M13 时 147 files / 107,283,968 B；M14 时 160 files / 163,379,425 B，含 `corridor/man18_*.glb`、`corridor/allpaving/paving-*.glb`、共享 `textures/**` 与 manifest/QA）。外部贴图 URI 原样保留：man18 为 `../textures/...`，allpaving 为 `../../textures/...`。
- **生成器**：新增 `scripts/v4-overlay.mjs`，在 `scripts/build-world.mjs` 末尾（B1 全路线探针之后）调用；`npm run assets` 一次重建全部（约 2.6 s）。overlay 之后重算 cell `contentHash` 与 `world.v2.contentHash`，并写 `worldV2.v4` 摘要。
- **full 路线（0–10412.2 m，66 cells）**：visual 记录从 `corridor/corridor-XXX.glb` 换成 `v4/corridor/allpaving/paving-XXX.glb`（与 v3 同几何：170,391 verts / 312,984 tris；只换 v4 铺装 PBR+UV+顶点色）。cell s 区间、guide（`generated/full-profile.json`）、collision（`generated/full/*.collision.json`）不变。
- **stairs 路线（8251.5–8890.1 m，11 cells）**：由 `v4/corridor/man18_000…010.glb` 重建为 `stairs-00…stairs-10`（旧 2 cells 8250–8342 被替换；spawn 8252.2 不变）。M13 时合计 439,493 verts / 408,420 tris / 24,277,020 B；M14 重做几何后为 **193,001 verts / 288,784 tris / 11,995,628 B**（长条石板踏面 + 素石栏墙），加 props 共 295,122 tris / 12,146,896 B；`visual.records` 附每 cell 的 v3 非石栏 props（pines/cypress/rocks/steles，共 6,338 tris），按剖面横向 |lat|≥3.2 过滤，剔除与 v4 石栏重复的 63,444 tris 旧石栏。
- **stairs 碰撞**：每个 man18 chunk 生成一份 `generated/stairs-XX.collision.json`（`p1-stairs-collision-cell-1`，原始 profile 非 riser 行，3 列 `lats [-2.3,0,2.3]`、`dys [0,0.018,0]`，两端 1.2 m overlap），原 stairs 的 `stairs-a/b` 生成逻辑保留在 `cells.manifest.json`（deprecated）中但不再进入 world.v2。
- **guide 范围**：`createCorridorGuide(profile, sMin?, sMax?)` 增加可选范围；`stairsWorld` 传入 `route.sMin/sMax`，HUD 的 `s / sMax` 现在显示 `… / 8890.1 m`。
- **运行时贴图加载**：Babylon `GLTFLoader._ValidateUri` 会拒绝含 `..` 的外部贴图 URI。`stairsWorld` 改用模块级 `ImportMeshAsync(file, scene, { rootUrl, pluginExtension:'.glb', onProgress, pluginOptions:{ gltf:{ preprocessUrlAsync: url => new URL(url, document.baseURI).href } } })`，不复制/改写贴图。street 路径不动。
- **文案**：`app.ts` 只改 4 条 stairs 文案（`SHIBAPAN · V4 WALK 8252 → 8890`、`十八盘 · v4 638.6 m 全段` 等）。
- **来源账本**：`world-src/sources.json` 新增 `v4-allpaving-manifest`、`v4-man18-full-manifest`、`v4-textures-manifest`（validator 会校验路径/字节/哈希）。

## 验证

- `npm run assets` → exit 0；`npm run world:validate` → **3 routes / 80 cells PASS**（street 3 + stairs 11 + full 66），`contentHash a2cb3b48bb864854`；警告 320 条为既有 null 层。
- `npm run typecheck` → exit 0；`npm run build` → exit 0（约 0.8 s，dist 含 107 MB 的 `data/v4`）。
- Playwright（dev 4180，`tests/probe-v4.mjs`，`evidence/m13-v4/v4-verify-report.json`）：stairs 5 处（8254/8355/8520/8700/8876）+ full 2 处（5660/9000）共 7 张 1440×900 截图；**23 个 `/data/v4/**` 请求全部 200，consoleErrors=0、pageErrors=0、failed=0**。
  - 场景里出现 `v4_stair_stone` / `v4_balustrade_stone` / `v4_paving_slab_all` 材质与 `v4_* (Base Color|Normal|Metallic Roughness)` 贴图；stairs 流式 loaded 始终为 current+next（如 `stairs-04,stairs-05`），HUD 显示 8890.1。
  - 截图：`v4-stairs-8254-man18-000.png`、`v4-stairs-8355-man18-001.png`、`v4-stairs-8520-man18-004.png`、`v4-stairs-8700-man18-007.png`、`v4-stairs-8876-man18-010.png`、`v4-full-5660-paving-028.png`、`v4-full-9000-paving-058.png`。
- 走测（`tests/probe-v4-walk.mjs`，`evidence/m13-v4/v4-walk-report.json`）：原有 smoke 目标仍通过 — `simulate(65,{stopAt:8340})` 从 8252.62 → **8340.43, ok, 0 fallRespawns, 0 stuck**。
- 延长走测：`simulate` 默认 lookAhead=4 时在 **8342.66** 卡住（0 fall）——原因是 8343.78→8344.34 的 ~43° 急折角，autopilot 的 4 m 前视点把角色带向内侧石栏；不是碰撞缺口/guard 墙。改用 `lookAhead:1.5` 后从 8340.43 走到 **8588.46** 才停：正好是 B1 旧审计的 topmost 低净空块 **8588.5–8592.3（min 0.42 m，zone 08）**，v3/v4 同几何，非本次引入。见 `v4-walk-extended-lookahead-report.json`。

## 已知限制（留给后续）

- 638.6 m 全段**尚未全程可走**：8588.46 起被 B1 low-clearance 块挡住（属 B1 清理范围，本轮不改几何/collision 语义）。
- 8343.8 急折角会让默认 4 m 前视的 autopilot 卡住；人控或更小 lookAhead 可通过。
- full 仍是 B1 QA 探针（0–10412.2），只换铺装材质；其既有悬浮/几何探针状态未变。
- stairs 里保留的 6,338 tris v3 props（松/柏/石/碑）是旧 low-poly；v4 未提供配套植被。v4 石栏替换了旧 v3 石栏（避免 z-fighting）。
- stairs 光照沿用旧 stairsWorld（hemi 0.85 + 暖色 sun 2.5，无环境贴图）；不是 v4 preview 的 lookdev。
- 旧 `stairs-a`/`stairs-b` 记录仅存在于 deprecated `cells.manifest.json` 和 sources ledger；`world.v2` 中已不存在。

## 回归（check:e2e）

- `RESULT_LABEL=m13-v4-check npm run check:e2e` → **CHECK-E2E: PASS**，4/4 用例通过（street/stairs × standard/high）；stairs 两档 `simulate(65,{stopAt:8340})` 均到 8340.43、0 fallRespawns、0 errors；appReady 约 0.56–0.73 s，~118 fps；probe-state 状态机通过。报告：`test-results/p0-matrix-m13-v4-check.json`。
- 复现截图/状态：`OPENWORLD_URL=http://127.0.0.1:4180 node tests/probe-v4.mjs`（dev 模式才暴露 `window.__openworld` / `window.__openworldApp`；prod preview 隐藏 e2e API）；走测 `node tests/probe-v4-walk.mjs`。

## M14 同步验证（15:50）

- `npm run assets` → exit 0（3.1 s，clean v4 copy 160 files 与 `../public/v4` 逐文件一致）；`npm run world:validate` → **PASS 3 routes / 80 cells**（M14 首建 `777694355d6da2a0`；15:51 B1 重建后 `134d92033446017c`，仍含 v4、stairs 295,122 tris）；stairs 12,146,896 B，full 312,984 tris / 11,369,504 B。
- `npm run typecheck` → exit 0；`npm run build` → exit 0（约 1.1 s）。
- Playwright M14（dev 4180，`V4_EVIDENCE=evidence/m14-v4 node tests/probe-v4.mjs`，`evidence/m14-v4/v4-verify-report.json`）：7 张 1440×900 截图全部重拍；**29 个 `/data/v4/**` 请求全部 200**（含 `granite_paving_b/c` 变体贴图），consoleErrors=0、pageErrors=0、failed=0；材质仍 `v4_stair_stone` / `v4_balustrade_stone` / `v4_paving_slab_all`。截图里换成 M14 长条石板踏面 + 素石栏墙（无望柱），allpaving 为 M14 不规则石板+颗粒。
- screenshot：`evidence/m14-v4/v4-stairs-{8254,8355,8520,8700,8876}*.png`、`v4-full-{5660,9000}*.png`；M13 旧图保留在 `evidence/m13-v4/` 可对比。
- e2e：`RESULT_LABEL=m14-v4-check npm run check:e2e` → **CHECK-E2E: PASS，4/4 用例**（street/stairs × standard/high；stairs 两档 8258.77→8340.43、0 falls、0 errors、~117–119 fps；probe-state PASS）。报告 `test-results/p0-matrix-m14-v4-check.json`。
- 走测（`V4_EVIDENCE=evidence/m14-v4 node tests/probe-v4-walk.mjs`，`evidence/m14-v4/v4-walk-report.json`）：M14 smoke `simulate(65,{stopAt:8340})` 8252.62→**8340.43** ok、0 fall；extended 默认 lookAhead=4 仍在 **8342.66** 卡住（0 fall，与 M13 相同的 8343.8 急折角；碰撞层未变）。


## M22 同步（2026-12-20，man18 M22 全段传播）

- **资产**：`../public/v4/corridor/man18_000..010.glb` 换成 M22（M21 2/3 块错缝深缝 + 深缝泥土色 + `granite_face` a/b/c 贴图 + `joint_dirt_512`）：**1,050,376 v / 525,188 t / 52,591,792 B**，同一 s 区间 8251.5–8890.1（1633 步）；manifest `m22-corridor-v4-full-1.0`，QA 13/13。allpaving 仍 M14（66 chunks，312,984 t，11,369,504 B）。`public/data/v4` clean copy = **245 files / 353,079,822 B**（与 `../public/v4` 逐文件一致）。
- **重建（重要）**：`npm run assets`（prepare-assets + build-world 默认）会复制 M22 并跑 v4 overlay，但 **B2 collider-proxy / B4 nav 是 env 门控**，单独 `npm run assets` 会把 collision 退回 legacy → WorldStreamer v2 报 `stairs-ramp-rows-v1 is not collider-proxy-v1`。规范重建链：`npm run assets` → `$env:B2_COLLISION_ROUTES='all'; $env:B4_NAV='1'; node scripts/build-world.mjs` → `node scripts/update-route-stations.mjs` → `node scripts/pwa-chapters.mjs` → `node scripts/stage-b3-streaming.mjs` → `node scripts/stage-b4-nav.mjs` → `Copy-Item public/data/world.v2.json public/data/world.v2.b2.json` → `npm run build`。
- **结果**：canonical contentHash **`deb17775e7544583`**，sha256 `fc28790c…376a`，459,131 B；3 routes / 80 cells；stairs 11 cells **531,526 t**（man18 525,188 + props 6,338）/ **52,743,060 B**；full 66 / 312,984 t / 9,869.63 arc s；collision 全部 `collider-proxy-v1`（80/80 docs valid，897 proxies，0 errors / 0 warnings；stairs 每 cell 35 proxies）；B4 nav 80 cells / 49,665 nodes / 148,435 edges / 77 portals。`world.v2.b2/b3/b4.json` 与 canonical 逐字节相同；route-stations / route-stations.b3/b4 与 pwa-chapters 均绑 `deb17775…`。
- **hash pin 更新**（world 内容变，B4/Nav/PWA 单测硬编码 hash 必须跟）：`tests/unit/b4Navigation.test.mjs`（CANON_CONTENT_HASH / SHA256 / BYTES=459131 / S10 proj sha `73937873…` / proj contentHash `93736f7d09048314` / manifestSha16 full `7e5c8349…` street `4f2e7d60…` stairs `7bb37139…` / proj.bytes=398489）；`tests/unit/navGraph.test.mjs`（同上 projection/hash/bytes）；`tests/unit/pwa.test.mjs`、`tests/unit/worldDatabase.test.mjs`、`tests/b6-camera-collision.mjs`、`tests/probe-nav-allroutes.mjs`（`deb17775…`）；`tests/unit/b2CollisionAdoption.test.mjs` 在读取冻结的 pre-B2 baseline 后从磁盘刷新 visual bytes/sha（只对齐 M22 文件，不改 legacy collision）。
- **验证**：`npm run typecheck` PASS；`npm run world:validate` PASS（80/80 docs，897 proxies，0 errors/0 warnings）；`npm run test:unit` **799/799 PASS**；`npm run build` PASS；`npm run check:e2e` → **CHECK-E2E: PASS**（smoke 4/4 + probe-state + b6 camera + b4 NPC + C-slice 308/308）。`npm run check` 前段全过，最后卡在 `check:b1`：B1 gate evidence 仍冻结在旧快照 7dc11b8179f2715b（11:18 重冻），world 改后 10 个 binding/走测 blocker FAIL → **需 B1 owner 重新 freeze 证据链**（非本次资产接入问题；未伪造）。
- **M22 截图**（`evidence/m22-v4/`，`tests/probe-m22.mjs` 每张新开页面取干净计时）：`m22-stairs-{8254,8355,8520,8700,8876}.png` + start；**wallReadyMs 573–686 ms**，目标 cell load **785–2112 ms**；18 个 `/data/v4/**` 请求全部 200（man18_000/001/002/004/005/007/008/010 + granite_face a/b/c + joint_dirt_512）；0 console/page/failed；材质 `v4_granite_face_a/b/c` + `v4_seam_dirt`（+ v3 `kit_vertex_colour`）；每页 textures=21（贴图跨 cell 复用）、meshes 11–20。
- 走测：`check:e2e` 的 smoke 4/4 仍通过（stairs std/high 8258.77→8340.43，0 fall，0 errors）。M22 只改 visual，collision/guide 未变。
