# 全景 P0 · world.v3 attractions 契约（task-90）

状态：已实现（P0，staged）· 2026-12-20 · owner: pano-p0-contract
依据：`docs/plans/PANORAMA-MASTERPLAN.md` §2.2 / §6 P0 / §7.2
交付：world.v3 staged manifest + attraction JSON Schema + 公共 TS 类型 + 共享 validator + 独立 P0 gate + 26 条 attractions source + 单测 + evidence。

## 0. TL;DR

- **world.v3 = canonical world.v2 原样 + `attractions[26]` + `attractionsHash` + `panorama{}`**；
  `routes` 与 `contentHash` 不变（`deb17775e7544583`）。加性 = 只新增 3 个顶层 key，其余顶层 key 逐一相等（gate 的 `additive.*` 33 项之一）。
- 26 条 attraction 全部 `status=contract-only`：station/area/s/anchor/stationAnchor/navigation entry/gameplay refs 都已对照 canonical 输入验证；
  `bounds=null`、`views=[]`、`lods/collision state=missing` —— **不宣称任何景点模型已交付**。
- 已 stage `public/data/world.v3.json`（585,711 B，sha256 `487cd430b69b2cc0…`，contentHash 不变）；
  canonical `public/data/world.v2.json` **未改动**（sha256 `fc28790c…`，459,131 B）。
- **P0 gate：PASS，33/33 checks，0 errors，1 warning**（26/26 license 仍是 claimed-not-legally-reviewed，见 §11）。
  inventory 26/26，state ready 12 / fix 12 / rebuild 2 / **unknown 0**。
- 旧 `world.v2` 校验输出逐字节不变（`D625ECDD…`）。`npm run typecheck` / `world:validate` / `test:unit`（813/813）/ `b6:camera` 通过；`npm run check` 在 **`check:b1` 停在进入本 task 前已 stale 的 B1 旧证据链**（详见 §9 回归，非 world.v3 引起）。
- 运行时未 cutover：`worldDatabase.ts` 仍只接受 `world.v2`；world.v3 仅供 staged 校验，P1+ 合入见 §10。

## 1. 边界 / 不变量

1. **additive only**：`world.v3.routes` 与 `world.v2.routes` 深相等，`contentHash = sha16(JSON.stringify(routes))` 语义不变；
   顶层只新增 `attractions` / `attractionsHash` / `panorama`，且 `schemaVersion` 由 world.v2 改为 world.v3（gate 检查 added/removed/changed）。
2. **不动 app / 视觉 / 旧资产 / 旧 gate**：未改 `src/game/**`、`src/ui/**`、PWA、既有 A–F gate 脚本与 waiver、canonical world.v2 / route-stations / collider / nav / GLB。
   唯一改到的运行时源码是 `src/world/worldContract.ts`（只追加类型，无行为变化）。
3. **运行时仍读 v2**：`WorldDatabase.load` 的 `schemaVersion !== 'world.v2'` 校验保留；world.v3 的 runtime 切读不在 P0。
4. **不造数据**：P0 不写任何未测的 bounds/views/lod 命中；legacy 先验只进 `prior` 并显式注明 "NOT measured"。
5. **不夸大 license**：inventory 的 `licenseStatus='claimed-not-legally-reviewed'` 原样保留并进 warning；P0 不宣称法务已核。

## 2. world.v3 顶层

```jsonc
{
  "schemaVersion": "world.v3",
  // … world.v2 的所有顶层字段原样保留：worldId / generatedAt / generatedBy / units / crs /
  // contentHash / routes / sources / decisions / validation / v4 / visualSource / b3Streaming …
  "attractions": [ /* 26 条，见 §3；顺序 = route-stations.stations 顺序 */ ],
  "attractionsHash": "2af90c28ece181ec",   // sha16(JSON.stringify(attractions))
  "panorama": {
    "contract": "panorama-attractions-1",
    "schema": "world-src/schema/world.v3.schema.json",
    "source": "world-src/panorama/attractions.json",
    "sourceSha256": "<attractions.json 的完整 sha256>",
    "sourceBytes": 129171,
    "generatedAt": "<attractions.json.generatedAt>",
    "generatedBy": "scripts/build-attractions.mjs",
    "stagedBy": "scripts/stage-world-v3.mjs",
    "stationSource": "world-src/route-stations.json",
    "stationSourceSha256": "b50c52646cfd68c64be86bfd9f2938c0436f5d3f5e8636489d9b87d571495659",
    "stationSourceBytes": 90029,
    "anchorPrior": "world-src/panorama/attraction-anchor-prior.json",
    "anchorPriorSha256": "adb8df5bc70522fc14faabdd3595f5de71ca79f9d04b880b2474f33c72dd41f0",
    "inventory": "world-src/panorama/landmark-inventory.json",
    "inventorySha256": "887032dc1622b34cc88516a476ec23e5c82de77de00b7809cb8d2c39f031c997"
  }
}
```

- `attractionsHash` 与 `contentHash` 同约定：`sha256(...).slice(0,16)`；改 attraction 必须重算并 restage（validate-world 会对不上报错）。
- `panorama.*Sha256` 是完整 64-hex。gate 会回读这些文件、比 sha/bytes，并把 `world.attractions` 与 `attractions.json.attractions` 做 JSON 全等比较 —— 任何一边单独改动都会因 stale 报错并提示 restage。

## 3. attraction 记录（`attraction.schema.json`）

```jsonc
{
  "id": "daimiao", "stationId": "daimiao", "order": 1, "name": "岱庙",
  "englishName": "Dai Temple", "type": "博物馆", "s": 0, "area": "山麓",
  "status": "contract-only",
  "anchor":        { "x": 0, "y": 154, "z": 0, "yawDeg": 7.2, "elevationM": 154, "source": "inventory:anchor(=legacy-manifest-anchor)" },
  "stationAnchor": { "s": 0, "x": 26.56, "y": 154, "z": -4.3, "yawDeg": 189.208, "elevationM": 154, "source": "full-profile@arc-s" },
  "bounds": null,
  "lods": { "lod0": { "state": "missing", "url": null, "bytes": null, "triangles": null, "sha256": null }, "lod1": { … }, "hlod": { … } },
  "collision": { "state": "missing", "url": null, "bytes": null, "sha256": null },
  "views": [],
  "audioZoneId": "audio.daimiao",
  "gameplay": { "stampId": "stamp.d.daimiao", "stopId": "int.d.daimiao.stop", "storyId": "codex.d.station.daimiao",
                "sealInteractionId": "int.d.daimiao.seal", "stopDialogueId": "dlg.d.daimiao.stop",
                "questId": "dmain.ch1.shanlu", "stageId": "stage.dmain.daimiao" },
  "refs": { "visual": "daimiao", "collision": "daimiao", "navigation": "daimiao", "gameplay": "daimiao", "audio": "daimiao" },
  "navigation": { "stationId": "daimiao", "routeId": "full", "s": 0, "entry": [26.56, 154, -4.3],
                  "entryNodeId": 1, "entryNodeS": 0, "entryNodeDistanceM": 0.035 },
  "source":  { "inventoryId": "daimiao", "inventoryState": "fix", "legacyHotspotId": "daimiao",
               "origin": "legacy-old-site-readonly", "legacyManifest": "public/v2/world/manifest.json#stops.daimiao",
               "legacyPlacement": "public/v2/data/world-placement.json#stops.daimiao", "legacyModelPath": "public/v2/models/pilots/daimiao.glb",
               "legacyLod0Path": "v2/world/daimiao.lod0.glb", "legacyLod1Path": "v2/world/daimiao.lod1.glb",
               "ownerZone": "daimiao", "aliasOf": null, "inventoryPath": "world-src/panorama/landmark-inventory.json" },
  "license": { "status": "claimed-not-legally-reviewed", "license": "MIT (claimed: …)", "licenseEvidence": [ … ], "source": "…" },
  "prior":   { "note": "legacy priors only: NOT measured bounds/views …", "anchorMatchesPlacement": true, "placementAnchor": {…},
               "boundsPrior": {…}, "footprintM": [236.7, 527.3], "terrainPolicy": "global", "ownerZone": "daimiao",
               "aliasOf": null, "legacyLod0": {…}, "legacyLod1": {…}, "legacyViewCount": 17, "legacyHero": {…} }
}
```

字段表（required 按 schema）：

| 字段 | 必需 | 定义 / 校验 |
|---|---|---|
| `id` | ✓ | 自然主键；必须 **等于** `stationId` |
| `stationId` | ✓ | `route-stations.json stations[].id`（26 个规范 id 之一） |
| `order` | ✓ | 必须 = station.order；且数组下标 = order-1（attractions 按站序） |
| `name` | ✓ | 必须 = station.name；`englishName`/`type` 可选，镜像 station |
| `s` | ✓ | 必须 = station.s（|Δ|≤1e-6）；不是旧的 routeKm/sourceS |
| `area` | ✓ | 4 章之一（`山麓`/`红门幽境`/`中天云梯`/`岱顶天街`）；必须 = station.chapter。**不是 §3.4 的 priority 批次**（见 §11-1） |
| `status` | ✓ | `contract-only` \| `partial` \| `ready`；必须 = 派生值（§3.3） |
| `anchor` | ✓ | 景点**放置锚点**（模型原点，当前 world 坐标）：`{x,y,z,yawDeg,elevationM,source?}`；`y === elevationM`。**不是 station s 点**（§3.1） |
| `stationAnchor` | ✓ | 站点到达点 = full-profile 在 station.s 的采样：`{s,x,y,z,yawDeg?,elevationM,source?}`；`s === attraction.s`，`elevationM = station.altitudeM` |
| `bounds` | ✓（可 null） | `null` 或 `{min:[3],max:[3],center?,radiusM?,basis?}`；min<max；`ready` 时必须非 null |
| `lods` | ✓ | 固定 3 键 `lod0/lod1/hlod`，每项 asset slot（§3.4） |
| `collision` | ✓ | asset slot（无 triangles；url 约定 `landmarks/<stationId>/collision.json`） |
| `views` | ✓ | `[{id,position:[3],lookAt:[3],fovDeg?,role?,name?,source?,note?}]`；id 唯一；`ready` 时必须含 `arrival` 与 `hero`；`contract-only` 时必须为 `[]` |
| `audioZoneId` | ✓ | 必须 = `audio.<stationId>`，全局唯一（保留 id；audio 层尚未交付，见 §11-4） |
| `gameplay` | ✓ | `{stampId,stopId,storyId}` 必需 + 可选 `sealInteractionId,stopDialogueId,questId,stageId`；全部解析到 `d-mainline.content.json` 且属同一 stationId（§4-6） |
| `refs` | ✓ | `{visual,collision,navigation,gameplay,audio}` 五键全部 **=== stationId**（§2.2 binding rule） |
| `navigation` | 可选（P0 26/26 都有） | `{stationId,routeId:'full',s,entry:[x,y,z],entryNodeId,entryNodeS,entryNodeDistanceM}`；`entry` = stationAnchor xyz；gate 验 node 存在/最近/|node.s−s|≤1m |
| `source` | ✓ | 必需 `inventoryId===stationId`、`legacyHotspotId===stationId`、`origin`；`inventoryState∈ready\|fix\|rebuild\|null`；其余 provenance 字段见上 |
| `license` | ✓ | 字符串或 `{status: string, …}`；`licenseStatusOf()` 取 status；gate 要求与 inventory.provenance.licenseStatus 一致（可带后缀） |
| `prior` | 可选 | 只读 legacy 先验盒子：placementAnchor（warp 前）、boundsPrior、footprintM、terrainPolicy、legacy lod/hero。**不是测量值**，不参与 status 派生 |
| 其它 | 允许 | attraction / anchor / view / source / license / gameplay / navigation 等对象 `additionalProperties: true`（additive 扩展；P1 manifest 的 anchorDecision、budget、validation 等可原样带入）；`refs` 与 `lods` 是封闭结构 |

### 3.1 anchor vs stationAnchor

- `anchor` = **模型的放置锚点**（model local origin 的 world 位置；yaw 为旧 placement 的 rotation.y 约定）。
  P0 取 `inventory.anchor`（= legacy M8-0 `world/manifest.json` 的当前 anchor —— world-baked LOD0 就是用它烘的）。
  **3 个 M9 shibapan-warp 站**（shibapan / shengxianfang / nantianmen）的 `anchor` 与 `prior.placementAnchor` 不同：
  取当前 manifest anchor，`prior.anchorMatchesPlacement=false` 保留 pre-warp 先验。见 inventory `anchorNote`。
- `stationAnchor` = **路线到达点**：`full-profile.json` 在 `station.s` 的线性插值采样（`x,y,z` 取 6 位小数），
  `yawDeg = atan2(tx,tz)`（AvatarController 同约定，[0,360)），`elevationM = station.altitudeM`。
  `navigation.entry = [x,y,z]`。
- 两者 xz 距离是**事实**：`summary.anchorGap.maxM = 87.1`（shibapan，面状景点 anchor 在院落中心，station 点在路边）；
  validator 只对 >250m 发 warning。不会强迫 anchor 等于 station 点。

### 3.2 area（4 章）

`area` 逐字取 `route-stations.json stations[].chapter`：山麓 4（daimiao…yitianmen）/ 红门幽境 6（hongmengong…huimaling）/
中天云梯 10（zhongtianmen…nantianmen）/ 岱顶天街 6（tianjie…riguanfeng）。
**与 masterplan §3.4 的资产优先级批次（5/6/9/6）不同**：§3.4 把 hongmengong 归山麓、zhongtianmen 归红门幽境（切点在 zhongtianmen→kuaihuosanli 之间）。
本契约 `area` 只做“四章/场域”绑定，取 canonical station 字段，避免两套边界；§3.4 批次优先级若需要，可另加 `priorityBatch` 可选字段（当前未加，未编造）。见 §11-1。

### 3.3 status 派生（`deriveAttractionStatus()`；声明值必须等于派生值）

| 派生 | 条件 |
|---|---|
| `contract-only` | lod0/lod1/hlod/collision 全部 `state=missing` 且 `bounds===null` 且 `views=[]` |
| `ready` | lod0/lod1/hlod/collision 全部 `state=ready`，`bounds` 数值存在，`views` 同时含 `arrival` 与 `hero` |
| `partial` | 其它（任一资产已交付但不满足 ready） |

P0 基线 26 条全部 `contract-only`；P1 daimiao 合并后为 `partial`（lod0/lod1 ready，hlod/collision missing，bounds+2 views）。

### 3.4 asset slot 状态机（`lods.lodN` / `collision`）

- `state`: `missing` | `staged` | `ready`
- `missing` ⇒ `url/bytes/sha256 = null`（lods 还要求 `triangles=null`）
- `staged` / `ready` ⇒ 必须 `url`（相对 `public/data/`，禁绝对/..），`bytes>0`，lods 还要 `triangles≥0`，`sha256` = 16-hex 前缀
  （沿用 world.v2 layer record 约定），可选 `sha256Full` 64-hex；validator 真读文件：存在、size===bytes、sha256 相符、sha256Full 相符。
- **同站绑定**：非 missing 的 `url` 必须以 `landmarks/<stationId>/` 开头（visual/collision 路径本身也点名同一 stationId）。
- `staged` 与 `ready` 的文件校验相同；差别是语义（staged=原型已入库未验收，ready=可验收）。`attraction.status=ready` 只认 `state=ready`。

## 4. 强制规则（`scripts/attraction-contract.mjs` 的 `validateAttractions()`）

world.v3 时由 `scripts/validate-world.mjs` 调用；P0 gate 再调用一次并叠加 schema/additive/inventory 检查。单测逐条覆盖负例。

1. **26 ↔ 26 双射**：attractions 条数 = stations 条数；stationId 唯一、集合相等、无 unknown；数组顺序 = station order；缺/重/多/错序皆 error。
2. **身份镜像**：`id===stationId`；`order/name/s/area` 必须等于 station 字段（s 容差 1e-6）。
3. **§2.2 refs 同 stationId**：`refs.{visual,collision,navigation,gameplay,audio}===stationId`（缺一个也报错）。
4. **资产路径同站**：非 missing 的 lod/collision url 前缀 `landmarks/<stationId>/`。
5. **audio**：`audioZoneId==='audio.'+stationId`，26 个互不重复。
6. **gameplay 同站**：`stampId==='stamp.d.'+id` 且在 content.stamps 中存在且 `stamp.stationId===id`；`stopId==='int.d.'+id+'.stop'`；
   `storyId==='codex.d.station.'+id` 且 category=station；给出的 `sealInteractionId/stopDialogueId/questId/stageId` 必须按约定 id 存在并属同一 station 的 quest stage。
7. **hash 账本**：`attractionsHash === sha16(JSON.stringify(attractions))`；每个非 missing 资产 bytes/sha 与真实文件一致。
8. **anchor/stationAnchor**：`anchor.y===anchor.elevationM`；`stationAnchor.s===attraction.s`；`navigation.entry` xz === stationAnchor xz；
   gate 另验 stationAnchor === full-profile 采样（≤0.01，含 yaw）；nav entry node 存在、是 full-route 最近节点、|node.s−s|≤1m、距离一致。
9. **status 派生**：声明 = 派生；`contract-only` 不得带 views；`ready` 不得缺 bounds/arrival/hero。
10. **source/license**：source 必须有 inventoryId/legacyHotspotId=stationId 和 origin；license 非空。gate 另要求 source.inventoryState===inventory.state、anchor===inventory.anchor、license.status 以 inventory.provenance.licenseStatus 开头。

## 5. JSON Schema

| 文件 | 作用 |
|---|---|
| `world-src/schema/attraction.schema.json` | 单条 attraction（`$id` 为 `https://shuyou-taishan.local/schemas/attraction.schema.json`；`$defs`：anchor / stationAnchor / bounds / lodState / collisionState / view / gameplay / refs / navigation / source / license） |
| `world-src/schema/world.v3.schema.json` | world.v3 顶层：`schemaVersion const world.v3`、26 条 `attractions`（`$ref attraction.schema.json`）、`attractionsHash`、`panorama` 必需项与 sha 形状；`routes/sources/decisions` 只要求非空数组（v2 细节仍由 validate-world 校验） |

- 引擎：Ajv 8.20.0（devDependency；`ajv/dist/2020.js`，draft 2020-12，`strict:false, allErrors:true, allowUnionTypes:true`）。
  gate 的 `schema.ajv` 同时 `validateSchema` 两个 schema 并 `validate(world.v3)`；staged manifest 0 errors。
- JSON Schema 不能表达的跨字段规则（双射、镜像、引用解析、bytes/sha、status 派生、hash）在 `attraction-contract.mjs`，文档与 schema description 都写明。
- P1 manifest 可带额外字段（`anchorDecision`/`budget`/`boundsLocal`/`legacyViews` 等）；attraction 顶层 `additionalProperties: true` 允许原样带入。

## 6. P0 数据来源（全部 canonical / 只读）

| 输入 | sha256 / 值 | 用法 |
|---|---|---|
| `world-src/route-stations.json` | sha256 `b50c5264…`，90,029 B | stationId/order/name/englishName/type/s/chapter(s)/altitudeM，anchor 的 station 锚 |
| `world-src/panorama/landmark-inventory.json` | sha256 `887032dc…`，213,799 B（task-89 终版） | anchor（当前 manifest 锚）、state（ready 12/fix 12/rebuild 2/unknown 0）、provenance（origin/license/legacyModelPath） |
| `public/data/generated/full-profile.json` | 13,042 rows，s 0–9869.6327 | stationAnchor = 在 station.s 的插值采样（1e-6 精度，yaw=atan2(tx,tz)）；gate 独立复算 |
| `public/data/world.v2.json` @ full navigation | full 66 cells / 39,126 nodes | 最近 nav node = navigation.entryNodeId；max distance 0.6 m；max |node.s−s| 0.53 m |
| `world-src/gameplay/d-mainline.content.json` | 26 stamps / 26 seal / 26 stop / 26 codex / 26 stage | gameplay 绑定（stampId、stopId、storyId + seal/dialogue/quest/stage） |
| `public/v2/world/manifest.json` + `public/v2/data/world-placement.json`（旧站只读） | 快照进 `world-src/panorama/attraction-anchor-prior.json`（38,869 B） | anchor 先验：current manifest anchor + placementAnchor（warp 前）+ boundsPrior/footprint/legacyHero 等 → 只进 `prior` |

- `scripts/extract-attraction-prior.mjs` 一次性把旧站先验快照进 world-src（**不运行时引用旧路径**）。
- 3 个 alias 站（yitianmen→hongmengong、shengxianfang→shibapan、nantianmen→shibapan）的 legacy lod0/lod1 为 null；
  P0 `prior.ownerZone/aliasOf` 记录；attraction 本身的 `lods` 仍是 `missing`（inventory 证实 3 站有自己的 source GLB 待 P1+）。
- 26 条 anchor 的 `anchorGap`（xz 到 stationAnchor）最大 87.1 m（shibapan）；仅 warning 阈值 250 m，不强制 anchor 在 station 点。

## 7. 文件清单

**新增**
- `world-src/schema/attraction.schema.json`、`world-src/schema/world.v3.schema.json`
- `world-src/panorama/attraction-anchor-prior.json`（legacy prior 快照）
- `world-src/panorama/attractions.json`（26 条 source；P0 基线；`attractionsHash=2af90c28ece181ec`）
- `public/data/world.v3.json`（staged manifest，585,711 B）
- `scripts/attraction-contract.mjs`（共享常量 + 跨字段 validator + 采样 helper）
- `scripts/extract-attraction-prior.mjs`（legacy prior 快照，一次性）
- `scripts/build-attractions.mjs`（生成 26 条 P0 记录）
- `scripts/world-v3-attach.mjs`（world.v2 → world.v3 加性 attach）
- `scripts/stage-world-v3.mjs`（stage + validate-world + contract gate + evidence）
- `scripts/validate-panorama-gate.mjs`（独立 P0 gate）
- `scripts/merge-landmark-manifest.mjs`（P1+ manifest 合入工具，见 §10）
- `tests/unit/attractionContract.test.mjs`（14 tests）
- `docs/plans/PANORAMA-P0-CONTRACT.md`（本文）
- `evidence/p0-panorama-contract/*`（7 个 JSON + 回归 log，见 §9）

**修改（最小）**
- `src/world/worldContract.ts`：追加 world.v3 类型（`WorldAttraction` / `WorldPanoramaMeta` / `WorldManifestV3` / `WorldManifest` / 常量）。无行为改动。
- `scripts/validate-world.mjs`：接受 `world.v3`；v2 若带 attractions 报错；world.v3 时跑 attraction 跨字段块；
  nav-source projection 对 v3 去掉加性 3 字段 + schemaVersion 还原（保证与 B4 manifest 里的 world.v2 sha 一致；v2 路径完全不变）。
- `scripts/build-world.mjs`：只加 `WORLD_V3_STAGE=1` 分支（attach attractions 后**只写** world.v3.json；不可与 B2/B4 stage 同用）。默认路径不改。
- `package.json`：`panorama:build|stage|gate|test` 四个脚本；`test:unit` 末尾追加 `tests/unit/attractionContract.test.mjs`。

**未动**：`public/data/world.v2.json`、`world-src/route-stations.json`、旧 gates/waivers、`src/game/**`、`src/ui/**`、PWA、collider/nav/visual 资产、`worldDatabase.ts` 运行时。

## 8. 复现 / 命令

```bash
cd openworld
node scripts/extract-attraction-prior.mjs     # 一次性：旧站只读 → world-src/panorama/attraction-anchor-prior.json
npm run panorama:build                        # world-src/panorama/attractions.json（26 条 contract-only）
npm run panorama:stage                        # world.v2 → world.v3 + validate-world + contract-only gate
npm run panorama:gate                         # 完整 P0 gate（含 inventory 26/26, 0 unknown）
npm run panorama:test                         # attraction contract 单测（14）
```

- `WORLD_V3_STAGE=1` 走 `build-world.mjs`：在完整 bake（canonical 同环境参数，如 `B2_COLLISION_ROUTES=all B4_NAV=1`）末尾 attach 并只写 `world.v3.json`；
  不可与 `B2_COLLISION_STAGE=1`/`B4_NAV_STAGE=1` 同用。**一般不需要**：`stage-world-v3.mjs` 直接从 canonical 加性 stage，无需重 bake。
- 只跑某一环：`node scripts/validate-world.mjs --world public/data/world.v3.json --stations world-src/route-stations.json`；
  `node scripts/validate-panorama-gate.mjs --world … --report …`；`--skip-inventory` 只跳过 inventory 部分（contract/schema/additive 仍验）。

## 9. 验证与证据（`evidence/p0-panorama-contract/`）

| 文件 | 结果 |
|---|---|
| `panorama-gate-report.json` | **PASS，33/33 checks，0 errors，1 warning**；world sha `487cd430…` / contentHash `deb17775e7544583` / attractionsHash `2af90c28ece181ec`；attractions 26/26 contract-only；schema ajv valid；inventory 26/26 unknown 0；additive added=[attractions,attractionsHash,panorama] changed=[] |
| `world-v3-stage.json` | canonical sha `fc28790c…`（untouched=true）→ staged sha `487cd430…`；attached 摘要；panorama 绑定 |
| `world-v3-validation.json` | world.v3 走 validate-world：**0 errors / 240 warnings**（与 v2 基线同样的显式 null layer 警告）；含 `attractions` summary |
| `panorama-gate-contract-only.json` | stage 时 `--skip-inventory` 的 contract/schema/additive gate（PASS） |
| `p1-daimiao-merge-dry-run.json` | 把 P1 daimiao manifest 合入的 dry-run：validateAttractions 0 errors，status contract-only→partial，hash `b60b33aab8487092` |
| `p1-daimiao-merge-gate-report.json` | 真合并→stage→gate 的模拟（随后已还原 P0 基线）：**PASS 33/33**，status {partial:1, contract-only:25}，lod0 ready 1；证明 P1 manifest 可直接合入且 gate 仍过 |
| `p1-daimiao-merge-stage.json` | 上述合并 wave 的 stage 证据（staged sha `5102791e…`，601,450 B） |
| `regression-check.log` / `regression.json` | `npm run check` 全量回归输出 + 机器可读摘要（见下） |

**回归**
- canonical world.v2：`node scripts/validate-world.mjs --report …` 输出与修改前 **逐字节相同**（sha256 `D625ECDD96365786FB22FCC4B1B04BB23326AF19D399F864F86D5782535828BC`；3 routes / 80 cells / 240 warnings）。
- `npm run typecheck`：通过（worldContract.ts 追加类型）。
- `npm run panorama:test`：14/14 pass。
- `npm run check` 的**真实现状**（见 `regression-check.log` / `regression.json`）：typecheck PASS → world:validate PASS → test:unit **813/813 PASS**（含 14 条新单测）→ **check:b1 FAIL**（19 PASS / 10 FAIL，exit 1）→ 未到 b6:camera。
  - 这是**进入本 task 前已存在的 stale B1 evidence**：世界在 11:45:30 (+08) 被重建（world.v2 sha `fc28790c…` / contentHash `deb17775…` / generatedAt 03:45:30Z），
    而 `evidence/b1-arc-reparam.json`（generatedAt 03:16:03Z）绑定的 `worldV2Sha256`、`validationSha256`、`fullVisualManifestSha256` 已变；
    任务前 `test-results/b1-gate-report.json`（generatedAt 03:18:48Z）仍是 snapshotChain 18/18 的旧 PASS。
  - 本次按任务要求改 `scripts/build-world.mjs`、`scripts/validate-world.mjs`，使旧 snapshotChain 中 `buildWorldSha256` / `validateWorldSha256` 两项**按定义**变化（当前 13/18 match）。
    B1 ledger/gate 重冻是 owner/lead 决策，本 task 不改 gate/ledger；world.v2 的 validate-world 输出逐字节未变，所以 **B1 FAIL 不是 world.v3 契约引入的回归**。
  - 单独跑 `npm run b6:camera` → **PASS**（66012 poses / 23763 blocked / 0 violations）。
  - 注意：本次 `npm run check` 把 `evidence/b1-gate-report.json` 从旧的 11:18 PASS 重写为当前 FAIL（真实状态；旧 PASS 副本仍在 `test-results/b1-gate-report.json`，generatedAt 03:18:48Z）。
- 代码未改任何既有测试；`test:unit` 仅在末尾追加新单测。

## 10. P1 合入路径（manifest → attractions）

P1 daimiao manifest 已按本 schema 落盘（`world-src/landmarks/daimiao/manifest.json`）并 cross-check 0 errors。
合入：

```bash
node scripts/merge-landmark-manifest.mjs daimiao   # 覆盖 placeholder 的契约字段 + 重算 attractionsHash/counts + 内存校验
npm run panorama:stage && npm run panorama:gate
```

- 覆盖字段：`anchor/stationAnchor/navigation/bounds/lods/collision/views/status/source/license/gameplay/refs/audioZoneId`（及 manifest 额外字段，如 anchorDecision/budget/validation）；
  placeholder 的 `prior` 在 manifest 没有 `prior` 时保留。
- 合入后 daimiao `status=partial`（lod0+lodi1 ready，hlod/collision missing，bounds 2 views）；gate 不要求 P0 全 contract-only，仍 33/33 PASS（已验证，见 §9）。
- **注意**：重跑 `npm run panorama:build` 会把 attractions.json 重置回 26 条 contract-only 基线（合并需重做）；`--dry-run` 可先看。
- 合入后必须重新 `panorama:stage`（`panorama.sourceSha256` / `inventorySha256` 等会变），否则 gate 的 sha binding 会报 stale。
- 当前交付的 `public/data/world.v3.json` 是 **P0 基线（26 contract-only）**；P1 合并是 lead 的下一步动作（或按 §7 由 P1 执行）。

## 11. 取舍 / 偏差 / 未决

1. **area = route-stations.chapter，不是 §3.4 批次**（重要）：四章 4/6/10/6；§3.4 的 5/6/9/6 把 hongmengong 归山麓、zhongtianmen 归红门幽境（切点不同；kuaihuosanli 仍在两套的中天云梯里，只是位置不同）。为避免两套边界冲突，`area` 只绑定 chapter；§3.4 的优先级批次不在本契约。若 P1 排期要机器可读批次，建议另加 `priorityBatch: 'p1-a'|…` 可选字段（未加，不编造）。
2. **anchor 用当前 manifest anchor，不用 pre-warp placement**：3 站（shibapan / shengxianfang / nantianmen）不同；`prior.placementAnchor` 保留旧值并标 `anchorMatchesPlacement=false`，`anchor` 取 inventory.anchor（LOD0 烘的是这个）。
3. **license 仅 claim**：26/26 `licenseStatus='claimed-not-legally-reviewed'`；gate 记 1 条 warning，不是 error（P0 exit 的 “0 unknown” 指 state unknown=0，inventory stateCounts.unknown=0，inventory 26/26 有 state）；**不是法务 clearance**，发布前需复核。
4. **audio 只是保留 id**：canonical `layers.audio` 全 null（240 warnings 的一部分）；`audioZoneId='audio.<id>'` 是契约占位，P4 交付；不是“已有音频”。
5. **P0 没有交付任何 models/bounds/views**：26 条 lods/collision missing、bounds null、views []；P1 daimiao 的 lod0/lod1 才刚导入（partial，hlod/collision 仍缺）。
6. **没有新增 cell kind / 不改 routes**；world.v3 不影响 `WorldDatabase`（仍 v2 only）；runtime cutover、TourDirector 等属后续阶段。
7. **§2.2 “每个 station 必须恰好 1 个 attraction”** 已 code-enforced（26 ↔ 26 双射 + 顺序）；“visual/collision/nav/gameplay/audio 同一 stationId” 通过 `refs` 五键 + url 前缀 + audio id + gameplay id 解析 + navigation.stationId 四重强制。
8. **P0 gate 不含 P1–P5 项**（landmark 预算、tour e2e、26 shot、real walk 等）；本脚本是独立 panorama gate 的 P0 起点，后续阶段可在同文件加 section 或另建。
9. **已知未改**：`world.v3` 里 `validation.validator` 仍是 world.v2 的字符串（来自 canonical）——只是 provenance 说明；不参与校验。
10. **attractions.json `inputs.inventory.sha256`**：已在 inventory 终版（887032dc… / 213,799 B）重算并 restage；若 inventory 再改，gate 会因 sha mismatch 提示重跑 stage。

## 12. P0 退出对照（masterplan §6）

| P0 条件 | 状态 | 证据 |
|---|---|---|
| landmark-inventory.json 26/26，0 unknown | ✓（task-89 交付；本 gate 复核） | `panorama-gate-report.json.inventory`（26/26, unknown 0） |
| world.v3 attraction 合同草稿 + schema 通过 | ✓ | `schema.ajv valid=true`；`contract.crossField 0 errors`；33/33 checks |
| staged world.v3.json | ✓ | `public/data/world.v3.json`（contentHash 不变；additive only） |
| 不回退既有 world/check | ✓（v2 逐字节不变；`npm run check` 的 check:b1 为进入前已 stale 的旧 B1 证据链，见 §9） | v2 report sha `D625ECDD…`；typecheck/world:validate/test:unit/b6:camera PASS |
| 文档 / 单测 / evidence | ✓ | 本文；14 tests；`evidence/p0-panorama-contract/` |