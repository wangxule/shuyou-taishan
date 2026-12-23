# 全景 P1-A · 岱庙旧 GLB 只读导入 / landmark import-bake 原型 / manifest

> 2026-12-20 · pano-p1-daimiao（task-91）· 旧站只读，只新增文件，不改 app / world / git。
> 结论：**P1-A daimiao 样板已落盘并通过 33/33 自检（含 attraction.schema.json 校验）**；LOD0/LOD1 ready，`status=partial`，HLOD/collision 缺失，LOD0 超 tris 预算、1 张贴图 >2K —— 是导入原型，不是 release-ready 成品。

## 0. 一句话结论

- 旧站 `public/v2/models/pilots/daimiao.glb`（31,171,452 B）原样复制为 `world-src/landmarks/daimiao/source.glb`；旧站 world-baked LOD0/LOD1 原样复制为 `public/data/landmarks/daimiao/lod0.glb` / `lod1.glb`。
- 用 **anchor = {x:0, y:154, z:0, yawDeg:7.2, elevationM:154}**（旧 placement / legacy manifest / inventory 三方一致）对 652,164 个源顶点做 `T(anchor)·Ry(yaw)` 变换，得到的 world bbox 与旧 world-baked LOD0 bbox 的最大误差 **5.722e-6 m**（阈值 0.01 m）；17/17 旧 layout 机位与 legacy `camerasWorld` 匹配（最大 0.00493 m）。
- 当前 station `s=0` 的 full-profile 点 `(26.56, 154, -4.30)` 在模型 world bounds 内、距 anchor 26.906 m（≈ route-stations 的 snapDistM 26.9）。**anchor 保持模型放置锚点（城垣矩形中心），不把模型吸附到 station s 点**；station 点单独记为 `stationAnchor` 并用作 arrival 眼点。
- 新增可复用脚本 `scripts/landmark-import.mjs`：audit / write / check 三模式；旧站输入前后 hash+mtime 不变（20/20 audit checks pass；33/33 check）。
- `manifest.json` 可直接作为 `world.v3 attractions[]` 的单站记录过 `world-src/schema/attraction.schema.json`；`status='partial'` 与 `deriveAttractionStatus()` 结果一致。

## 1. 新增文件（全部为新文件）

| 路径 | 大小 | 说明 |
|---|---:|---|
| `world-src/landmarks/daimiao/source.glb` | 31,171,452 B | 旧站 pilot 源模型，逐字节拷贝（局部坐标，锚点未烘） |
| `world-src/landmarks/daimiao/manifest.json` | 16,576 B | P1 daimiao landmark manifest（world.v3 attraction 兼容） |
| `public/data/landmarks/daimiao/lod0.glb` | 31,321,916 B | 旧 world-baked LOD0，逐字节拷贝（worldBaked=true） |
| `public/data/landmarks/daimiao/lod1.glb` | 310,012 B | 旧 world-baked LOD1（vertex-colour proxy，5,056 tris） |
| `scripts/landmark-import.mjs` | — | 可复用 import/audit/bake 原型（纯 Node，无新依赖） |
| `evidence/panorama-p1-daimiao-audit.json` | 67,189 B | 只读审计 + anchor 判定 + transform 校验 + 20 项 audit checks |
| `evidence/panorama-p1-daimiao-check.json` | 5,322 B | `--check` 的 33 项自检结果（含 JSON Schema） |
| `docs/plans/PANORAMA-P1-DAIMIAO.md` | 本文 | 证据、口径与复现 |

旧站 6 个输入（source GLB / layout / placement / manifest / lod0 / lod1）在写入前后 sha256 与 mtime 均未变（见 evidence 的 `legacy.inputs` 与 `writer.legacyAfter`）。未改任何已有文件。

### 只读输入（旧站）

| 角色 | 旧站路径 | sha256 |
|---|---|---|
| source | `public/v2/models/pilots/daimiao.glb` | `e9a866926053ba398bd15d0484df7f3e6dcb6aa8f34e11297f8f187195b95e51` |
| lod0 | `public/v2/world/daimiao.lod0.glb` | `a8bd698a5d8846c7e7b6db31aaec0347dc87517982eb0e3d721630e3ce6671c7` |
| lod1 | `public/v2/world/daimiao.lod1.glb` | `7c432e2f5dc899d07f97e3c18958e8fc60ef04b51c3fefb8413a4d84cbfb0124` |
| layout | `public/v2/layout/daimiao.json` | — |
| placement | `public/v2/data/world-placement.json#stops.daimiao` | — |
| manifest | `public/v2/world/manifest.json#stops[id=daimiao]` | — |

## 2. 源 GLB 审计（实测）

| 项 | 实测 |
|---|---:|
| 版本 / generator | glTF 2.0 / `Khronos glTF Blender I/O v5.2.40` |
| bytes / sha256 | 31,171,452 B / `e9a86692…95e51` |
| scenes / nodes | 1 / 32（20 mesh nodes + 12 Portal marker nodes） |
| meshes / primitives | 20 / 252 |
| triangles / POSITION refs | **467,081** / **652,164** |
| materials / textures / images | 68 / 115 / 112（全部内嵌，0 外部 URI） |
| image bytes / max dim | 6,441,656 B / 4096×256（`mural_taishan`，唯一 >2K 图） |
| animations / skins / cameras | 0 / 0 / 0 |
| extensionsUsed | `KHR_materials_emissive_strength` |
| local bbox（节点变换后实测） | min `[-118.35, -0.4386, -203.9]` → max `[118.35, 24.2025, 323.4]` |
| 尺寸（实测） | **236.7 × 24.6411 × 527.3 m** |
| 顶点 bbox 中心 | `[0, 11.8819, 59.75]`（≠ 原点） |

**原点/尺度/轴向**（`layout.originNote` + 实测）：

- 本地原点 `[0,0,0]` = 岱庙**城垣矩形中心**（中轴线 × 城垣南北中点），`y=0` 为院落地坪；+X 东、+Y 上、+Z 南（north=−Z），1 unit = 1 m，无缩放、无垂直夸张。
- 原点在 bbox 内，但**不是 bbox 中心**：bbox 中心 z=+59.75 m，因为南向前导段（遥参亭 / 岱庙坊）把 z 拉到 +323.4；城垣本体南北约 −203.9…+201.8。
- **20 个 mesh node 全部是单位变换**（0 个 node 带 translation/rotation/scale/matrix）→ 没有额外 node 级缩放/旋转；12 个 Portal marker 只有 translation。故 `scale=1`，anchor 的 yaw 是唯一旋转。
- `layout.dimensionsM` 写 `{x:236.7, y:24.55, z:527.3}`、`layout.bbox.min.y=-0.35`，与实测 `minY=-0.4386` 差 −0.0886 m（y 尺寸差 +0.0911 m）。**本文与 manifest 一律采用实测值**（`dimensionsM.y=24.6411`）；x/z 与 layout 完全一致。
- 几何计数与 `layout.stats` 一致（467,081 tris / 652,164 verts / 31,171,452 B）。

**节点三角数 Top**：`Vegetation_古柏古槐` 191,672（41%）→ `Structure_天贶殿_Exterior` 40,708 → `Structure_遥参亭` 36,954 → `Structure_后寝宫` 25,770 → `Structure_东御座` 19,392 …（全表见 evidence `sourceAudit.perNode`）。

**贴图分布**：512×512 ×81、512×256 ×14、128×1024 ×6、384×768 ×4、256×512 ×4、4096×256 ×1（mural_taishan）、256×256 ×1、512×128 ×1。1 张超 2048；1 张超 1024。

## 3. Anchor 怎么定（旧 placement / 旧 station / 当前 station s）

**采用的 anchor = 模型放置锚点**（不是 station s 点）：

```json
{ "x": 0, "y": 154, "z": 0, "yawDeg": 7.2, "elevationM": 154 }
```

依据与交叉核对：

1. **旧 placement**：`world-placement.json#stops.daimiao.anchor = {x:0,z:0,baseElevationM:154,yawDeg:7.2}`；`conventions.anchor`：anchor.x/z = 模型局部原点 (0,0) 的 world XZ，baseElevationM = 局部 y=0 的绝对海拔，yawDeg = 绕 +Y 从 local 到 world 的旋转。registration confidence：base medium / yaw high / anchorXZ high。
2. **旧 manifest**：`manifest.stops[id=daimiao].anchor` 与 placement 相同；`manifest.bounds` 与旧 LOD0 实测差 ≤0.0005 m。
3. **当前 station s**：`route-stations.json#daimiao.s=0` → 当前 `full-profile.json` 第 0 行（s=0 精确命中）：`(x,y,z)=(26.56,154,-4.30)`，切线 `(tx,tz)=(-0.16,-0.987)`；与 route-stations 的 x/z 一致（差 0 m），`snapDistM=26.9`，与 `hypot(station.x−anchor.x, station.z−anchor.z)=26.906` 相符。
4. 该 station 点在模型 world bounds 内（x 26.56 ∈ [−142.84,157.95]，z −4.30 ∈ [−216.08,335.68]，y 154 ∈ [153.56,178.20]）→ **没有必要平移模型**；保留旧 placement anchor。旧 route-stations 备注也写明「岱庙是面状院落，s 以 snap 后步道点为准」。

结论：`anchor` 用于模型 placement（城垣矩形中心）；`stationAnchor` 另存当前 full-profile s=0 点：

```json
{ "s": 0, "x": 26.56, "y": 154, "z": -4.3, "yawDeg": 189.208, "elevationM": 154,
  "tx": -0.16, "tz": -0.987, "distanceToAnchorM": 26.906, "insideWorldBounds": true }
```

`stationAnchor.yawDeg=189.208` 沿用 contract 的 `atan2(tx,tz)` 取模 360 约定；`navigation={routeId:'full', entry:[26.56,154,-4.3], entryNodeId:1, entryNodeS:0, entryNodeDistanceM:0.035}` 由 world.v2 full 的 nav graph 最近节点算出，与 contract 占位记录逐字段相同。

yaw 约定（`world-placement.json.conventions.yaw`）：

```
xw = ax + xl*cos(yaw) + zl*sin(yaw)
zw = az − xl*sin(yaw) + zl*cos(yaw)
yw = ay + yl          （等价 THREE.Object3D.rotation.y = +yawDeg·π/180）
```

anchor 优先级（脚本可复用）：`legacy manifest anchor`（旧 world 实际烘焙的 anchor）> `world-placement` prior。daimiao 两者相等；3 个 M9 warp 站（shibapan 等）以 legacy manifest anchor 为准（contract 文档口径）。

## 4. Views（arrival / hero / 17 legacy views）

`manifest.views` 只放 world.v3 合约要求的 2 条；`manifest.legacyViews` 保留旧 layout 的 17 个机位（经 anchor 变到 world，保留 id/name/fov）。`suggestedViewIds=[arrival, hero, iso, tiankuang, zhengyangmen]`。

| id | position | lookAt | fovDeg | 来源 |
|---|---|---|---:|---|
| `arrival` | `[26.56, 155.65, -4.3]` | `[-10.13, 165, -80.16]` | 55 | 派生：stationAnchor (s=0 点) + 眼高 1.65 m；lookAt = 旧 `layout.cameras[tiankuang].target [0,11,-80.8]` 经 anchor 变到 world（即天贶殿主殿）；直线 84.78 m |
| `hero` | `[46.62, 216, 369.07]` | `[8.15, 160, 64.49]` | 21.7 | 旧 layout `hero` 机位经 anchor 变换（中轴全景·自南向北） |

- `arrival` 是**建议到站机位**：眼点 = 站点点位 `(26.56,154,−4.3)` 抬高 1.65 m，朝北偏西望向天贶殿；不是旧机位，已在 manifest 的 `derivation` 中写明推导，避免被误读为实测相机。`views.arrival.eye`、`views.arrival.insideBounds` 两项均 PASS。
- `hero` / 17 legacy views 是**旧站机位**，经过与顶点相同的 anchor 旋转验证：17/17 与旧 manifest `camerasWorld` 匹配（最大位置误差 0.00493 m，为旧 manifest 的 2 位小数舍入；fov 误差 0）。
- 17 个旧机位 id：hero, iso, zhengyangmen, tiankuang, tiankuang_3q, tiankuang_close, interior, hanbaiyuan, daimiaofang, yaocan, peitianmen, corridor, houzai, east_overview, bronze_pavilion, tiankuang_deity, tiankuang_deity_3q。

## 5. 最小 transform 校验（数值证明）

对**全部 652,164 个源 POSITION 顶点**（先套 node world 矩阵，node 全部单位变换）做 `world = T(anchor.x, anchor.y, anchor.z)·Ry(anchor.yawDeg)`：

| 项 | 结果 |
|---|---|
| source@anchor world bbox | min `[-142.8406, 153.5614, -216.0837]`, max `[157.9495, 178.2025, 335.6831]` |
| legacy world LOD0 实测 bbox | 同上（全部坐标） |
| **最大绝对误差** | **5.722e-6 m**（阈值 0.01 m）→ PASS |
| 与旧 manifest `bounds`（3 位小数）差 | 0.000499 m |
| 源 ↔ LOD0 几何 | 467,081 tris / 652,164 verts 两边一致 |
| LOD0 烘焙状态 | scene.extras.worldBaked=true；mesh node transform 偏差 0 |
| 旧 layout 机位变换 | 17/17 匹配，max 0.00493 m（tol 0.02） |
| LOD1 bbox ⊂ LOD0 bbox | 是（5,056 tris；bbox min[-141.72,154,-214.96] max[141.72,176.38,316.39]） |

**消费者注意**：`lod0.glb` / `lod1.glb` 已是 world 坐标（worldBaked=true，旧 build 把 anchor+yaw 烘进顶点）。**不要再次套 anchor 变换**；manifest.anchor 只作为 placement 元数据/校验用。

## 6. LOD / 预算 / 缺口

| slot | state | url（相对 public/data） | bytes | triangles | sha256(16) |
|---|---|---|---:|---:|---|
| lod0 | ready | `landmarks/daimiao/lod0.glb` | 31,321,916 | 467,081 | `a8bd698a5d8846c7` |
| lod1 | ready | `landmarks/daimiao/lod1.glb` | 310,012 | 5,056 | `7c432e2f5dc899d0` |
| hlod | missing | — | — | — | — |
| collision | missing | — | — | — | — |

预算目标（PANORAMA-MASTERPLAN §3.3，尚未锁参）/ 实测：

| 指标 | 目标 | 实测 | 结果 |
|---|---:|---:|---|
| LOD0 triangles | ≤200,000 | 467,081 | **超 2.34×** |
| LOD1 triangles | ≤30,000 | 5,056 | PASS |
| HLOD triangles | ≤2,000 | — | missing |
| texture max dim | ≤2,048 | 4,096（`mural_taishan` 4096×256） | **1 张超** |
| LOD0 bytes | —（先 5–10MB 量级） | 31.32 MB | 未压缩；待 bake |
| image bytes | — | 6.44 MB | 内嵌 |

- 对应的 inventory 分类：`state='fix'`，`stateReasons=['lod0-over-200k-budget','texture-over-2k-budget']`；manifest 的 `source.inventoryState='fix'`。
- **缺口**：hlod 未做；collision 未做；无 decimate / 纹理压缩 / 节点拆除；无真实 app 加载 / 渲染 / 性能测量；无 tour/e2e。`status='partial'`，不要当作 release-ready。
- 若后续要压 tris，优先看 `Vegetation_古柏古槐`（191,672 tris，41%）与 `Structure_天贶殿_Exterior`（40,708）等；本任务只做导入与验证，未修改几何。

## 7. Manifest 与 world.v3 attraction 合约

`world-src/landmarks/daimiao/manifest.json` 按 `world-src/schema/attraction.schema.json` 的字段落盘，并通过 Ajv 2020 校验（`--check` 的 `schema.attraction` = PASS）；`status='partial'` 与 `deriveAttractionStatus()` 推导一致。关键字段：

- `id/stationId='daimiao'`, `order=1`, `name='岱庙'`, `englishName='Dai Temple'`, `type='博物馆'`, `s=0`, `area='山麓'`, `status='partial'`
- `anchor` / `stationAnchor` / `navigation` / `bounds` / `lods` / `collision` / `views` / `refs` / `audioZoneId='audio.daimiao'` / `gameplay` / `source` / `license`
- `gameplay`：`stampId=stamp.d.daimiao`、`stopId=int.d.daimiao.stop`、`storyId=codex.d.station.daimiao`、`sealInteractionId=int.d.daimiao.seal`、`stopDialogueId=dlg.d.daimiao.stop`、`questId=dmain.ch1.shanlu`、`stageId=stage.dmain.daimiao`（均在 d-mainline.content.json 中解析通过）
- `source`：`inventoryId/legacyHotspotId='daimiao'`、`origin`、`inventoryState='fix'`、legacy paths + sha；`license.status='claimed-not-legally-reviewed'`（旧站 docs/CREDITS.md §1 把 models/** 列为项目原创 MIT；属 claimed，发布前需复核）
- 额外信息：`boundsLocal`、`dimensionsM`、`legacyViews`、`anchorDecision`、`anchorProvenance`、`budget`、`validation`、`notes`

**交叉校验**：把 manifest 当成 `attractions[0]` 替换进 26 条占位列表（其余 25 条 contract-only）后跑 `scripts/attraction-contract.mjs` 的 `validateAttractions(..., {dataDir:'public/data', gameplay, checkAssetFiles:true})`：**0 errors / 0 warnings**（`byStatus: partial 1 / contract-only 25`；views arrival 1 / hero 1；lod0 ready 1、lod1 ready 1）。详见 `evidence/panorama-p1-daimiao-contract-validator.json`。

**合入（给 lead）**：world.v3 `attractions[]` 里 daimiao 记录可从本 manifest 取 `bounds` / `lods` / `collision` / `views` / `status` / `budget` / `anchor` / `stationAnchor` / `navigation` / `source` / `license` / `gameplay` / `refs` / `audioZoneId`（这些字段在 manifest 中已过 schema；`attractionsHash` 需按合并后 26 条重算）。其余 25 条保持 contract-only 占位。注意：`world.v3` 的数组级校验还要求 26 条齐全与顺序，单条 manifest 不能单独跑 `validateAttractions`。

## 8. `scripts/landmark-import.mjs` 用法（可复用）

```bash
cd openworld
node scripts/landmark-import.mjs --station daimiao            # 只读 audit（不改任何文件）
node scripts/landmark-import.mjs --station daimiao --write    # 复制 source/lod0/lod1 + 写 manifest + evidence，随后 --check
node scripts/landmark-import.mjs --station daimiao --check    # 33/33 自检 PASS（exit 0；FAIL 时 exit 1）
```

选项：`--force`（仅当已存在且字节不同才覆盖）、`--no-lod1`、`--legacy-root <dir>`（默认 openworld 的父目录 = 旧站根）、`--report <file>`、`--json`、`--quiet`。

流程：读当前 route-stations / full-profile + 旧 placement / layout / manifest → 读取源 GLB → 顶点级审计（bbox、节点、tri、贴图尺寸）→ anchor 判定（legacy manifest anchor > placement prior，并核对 station s）→ vertex transform 校验 + 17 机位校验 → 生成 views（arrival 派生 + hero/17 legacy）→ 复制并 hash 校验 source/lod0/lod1 → 写 manifest 与 audit evidence → `--check` 重新计算并比对（含 schema）。

**复用到其他站**：脚本按 `stationId` 读 legacy `layout.glb` / placement / manifest / lod0 / lod1、当前 `route-stations` + `full-profile`；anchor 取 legacy manifest anchor（post-warp）并把 placement 当 prior。daimiao 已端到端验证；其他站尚未运行（尤其 3 个 M9 warp 站的 anchor 与机位可能不同，执行前先 audit 一遍、再决定 lod0 是否重烘）。

`--write` 的前置安全检查：已存在但字节不同的 staged 文件会拒绝覆盖（除非 `--force`）；旧站输入前后 hash+mtime 断言。

## 9. 未做 / 限制（不夸大）

- 未改 app / world.v3 / 任何运行时（按任务要求）；无加载器、无 tourDirector、无 e2e、无截图/渲染。
- HLOD、collision、collision proxy 未做；LOD0 超预算、1 张 4096 贴图未压缩；state='fix' → 不是 release-ready。
- anchor 取自旧 placement/manifest（实测验证与当前 world 坐标一致）；没有独立测绘/GPS 复测。
- 许可为旧站文档 claimed MIT（项目原创程序化模型），未做法务复核；旧站 8 张官网参考图未拷贝、未随 GLB 分发。
- `arrival` 是派生建议机位（眼高 1.65 m + 旧 tiankuang target），不是实测相机；使用时可按 tour 需要微调。

## 10. 复现与证据

```bash
cd openworld
node scripts/landmark-import.mjs --station daimiao --check
# → [landmark-import --check] PASS · 33/33 checks
```

- `evidence/panorama-p1-daimiao-audit.json`：完整审计（legacy hashes、sourceAudit、anchor、transformValidation、lodAudit、views、budget、gameplay、20 项 checks、writer 前后 hash）
- `evidence/panorama-p1-daimiao-check.json`：33 项 check（文件 hash、bounds、views、lods、schema、status 推导…）
- `evidence/panorama-p1-daimiao-contract-validator.json`：把 manifest 替换进 26 条 attractions 占位列表后跑 `validateAttractions`（含资产文件/hash 校验）→ **0 errors / 0 warnings**，`byStatus={partial:1, contract-only:25}`, views arrival=1 hero=1
- 关键数字：三份 GLB sha256 见 §1；transform max err 5.722e-6 m；camera max err 0.00493 m；station→anchor 26.906 m；bounds max 157.9495/178.2025/335.6831；tris 467,081；bytes 31,321,916 / 310,012；LOD1 5,056 tris。
