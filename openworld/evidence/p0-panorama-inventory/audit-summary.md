# P0 全景资产只读审计 · 证据摘要

> 自动生成：`openworld/scripts/panorama-inventory.mjs` · 2026-12-20T03:53:33.885Z
> inventory: `openworld/world-src/panorama/landmark-inventory.json` · inputsDigest `7b0efded0ca9042c0c549a5eef8cd2992fae1114ad102a5cab81f68bf461febe`

## 1. Joins / counts

| 口径 | 数量 |
|---|---:|
| route-stations 站 | 26 |
| panorama-layout hotspots | 26 |
| world manifest stops | 26 |
| self-geometry stops | 23 |
| alias stops | 3 (yitianmen->hongmengong, shengxianfang->shibapan, nantianmen->shibapan) |
| source models (landmarks + pilots) | 26 = 26 |
| world lod0 files | 23 |
| world lod1 files | 23 |
| world lod files (lod0+lod1) | 46 |
| layouts | 26 |
| references files | 46 (missing 0) |

## 2. 实测 totals（全部来自 GLB 二进制）

| 集 | files | bytes | triangles | positionRefs | images | imageBytes | materials |
|---|---:|---:|---:|---:|---:|---:|---:|
| source | 26 | 325,324,432 | 2,759,043 | 4,479,527 | 1128 | 158,928,718 | 824 |
| lod0 | 23 | 276,038,136 | 2,185,440 | 3,767,344 | 1006 | 138,556,468 | 688 |
| lod1 | 23 | 12,776,708 | 158,382 | 301,159 | 0 | 0 | 23 |

## 3. States（desk audit 建议，不是视觉验收）

- ready (12): guandimiao, hongmengong, doumugong, hutian, zhongtianmen, yunbuqiao, wudafusong, wangrensong, chaoyangdong, shibapan, yuhuangding, riguanfeng
- fix (12): daimiao, daizongfang, yitianmen, wanxianlou, jingshiyu, huimaling, duisongshan, shengxianfang, nantianmen, bixiaci, tangmoya, wuyueduzun
- rebuild (2): kuaihuosanli, tianjie
- unknown: 0

## 4. Flag summary

- `lod0-over-200k-budget` (2): daimiao, bixiaci
- `texture-over-2k-budget` (4): daimiao, jingshiyu, tangmoya, wuyueduzun
- `no-reference-photos` (7): daizongfang, wanxianlou, huimaling, kuaihuosanli, duisongshan, tianjie, wuyueduzun
- `alias-no-own-lod` (3): yitianmen, shengxianfang, nantianmen
- `source-has-terrain-shell` (20): yitianmen, hongmengong, doumugong, jingshiyu, hutian, huimaling, zhongtianmen, kuaihuosanli, yunbuqiao, wudafusong, wangrensong, chaoyangdong, duisongshan, shibapan, shengxianfang, nantianmen, tianjie, wuyueduzun, yuhuangding, riguanfeng
- `lod0-trimmed` (17): hongmengong, doumugong, jingshiyu, hutian, huimaling, zhongtianmen, kuaihuosanli, yunbuqiao, wudafusong, wangrensong, chaoyangdong, duisongshan, shibapan, tianjie, wuyueduzun, yuhuangding, riguanfeng
- `lod0-images-pruned` (9): hongmengong, doumugong, jingshiyu, hutian, shibapan, tianjie, wuyueduzun, yuhuangding, riguanfeng
- `partial-scope` (2): kuaihuosanli, tianjie
- `lod0-trimmed-by-override` (1): shibapan

## 5. Per-station (26)

| # | stationId | chapter | src tris | src B | lod0 tris | lod1 tris | refs | state | flags |
|---:|---|---|---:|---:|---:|---:|---:|---|---|
| 1 | daimiao | 山麓 | 467081 | 31171452 | 467081 | 5056 | 8 | fix | lod0-over-200k-budget, texture-over-2k-budget |
| 2 | daizongfang | 山麓 | 29818 | 6020584 | 29818 | 5474 | 0 | fix | no-reference-photos |
| 3 | guandimiao | 山麓 | 117954 | 13809196 | 117954 | 27136 | 2 | ready | - |
| 4 | yitianmen | 山麓 | 32356 | 7116572 | - | - | 1 | fix | alias-no-own-lod |
| 5 | hongmengong | 红门幽境 | 176938 | 22721980 | 175170 | 16304 | 3 | ready | - |
| 6 | wanxianlou | 红门幽境 | 31756 | 7850864 | 31756 | 11784 | 0 | fix | no-reference-photos |
| 7 | doumugong | 红门幽境 | 140302 | 19317956 | 133050 | 6636 | 2 | ready | - |
| 8 | jingshiyu | 红门幽境 | 83510 | 27697068 | 77570 | 1652 | 1 | fix | texture-over-2k-budget |
| 9 | hutian | 红门幽境 | 47936 | 12637608 | 42784 | 3912 | 3 | ready | - |
| 10 | huimaling | 红门幽境 | 89870 | 9390096 | 60090 | 5798 | 0 | fix | no-reference-photos |
| 11 | zhongtianmen | 中天云梯 | 133580 | 12710672 | 87838 | 5424 | 1 | ready | - |
| 12 | kuaihuosanli | 中天云梯 | 82250 | 8777136 | 53174 | 668 | 0 | rebuild | no-reference-photos, partial-scope |
| 13 | yunbuqiao | 中天云梯 | 71742 | 11210464 | 60050 | 2848 | 3 | ready | - |
| 14 | wudafusong | 中天云梯 | 86122 | 11393860 | 75322 | 3402 | 2 | ready | - |
| 15 | wangrensong | 中天云梯 | 30368 | 6823832 | 19648 | 2000 | 1 | ready | - |
| 16 | chaoyangdong | 中天云梯 | 99648 | 11685312 | 95994 | 9180 | 1 | ready | - |
| 17 | duisongshan | 中天云梯 | 95508 | 10001144 | 86834 | 644 | 0 | fix | no-reference-photos |
| 18 | shibapan | 中天云梯 | 324673 | 25870364 | 114595 | 13680 | 6 | ready | - |
| 19 | shengxianfang | 中天云梯 | 39580 | 6075812 | - | - | 1 | fix | alias-no-own-lod |
| 20 | nantianmen | 中天云梯 | 45473 | 6971500 | - | - | 4 | fix | alias-no-own-lod |
| 21 | tianjie | 岱顶天街 | 65924 | 5826740 | 65192 | 4544 | 0 | rebuild | no-reference-photos, partial-scope |
| 22 | bixiaci | 岱顶天街 | 252554 | 17254072 | 252554 | 18436 | 2 | fix | lod0-over-200k-budget |
| 23 | tangmoya | 岱顶天街 | 45324 | 5305148 | 45324 | 1602 | 2 | fix | texture-over-2k-budget |
| 24 | wuyueduzun | 岱顶天街 | 37616 | 7736780 | 15706 | 7184 | 0 | fix | texture-over-2k-budget, no-reference-photos |
| 25 | yuhuangding | 岱顶天街 | 68556 | 10834488 | 42266 | 2206 | 1 | ready | - |
| 26 | riguanfeng | 岱顶天街 | 62604 | 9113732 | 35670 | 2812 | 2 | ready | - |

## 6. Checks (39/39 pass)

- PASS `canonical-stations-26` — route-stations.stations=26
- PASS `hotspots-26` — hotspots=26
- PASS `hotspot-ids-equal-stations-order` — hotspot order == station order
- PASS `hotspot-ids-equal-stations-set`
- PASS `hotspot-coords-finite`
- PASS `world-manifest-stops-26` — stops=26
- PASS `world-manifest-alias-stops-3` — alias=yitianmen->hongmengong,shengxianfang->shibapan,nantianmen->shibapan
- PASS `world-placement-stops-26` — placement=26
- PASS `landmarks-seed-26` — seed=26
- PASS `old-data-stops-26` — data/stops.json=26
- PASS `layouts-26` — layout files=26
- PASS `source-models-26` — source files=26
- PASS `source-model-kind-counts-23-3` — {"landmark":23,"pilot":3}
- PASS `layout-glb-paths-match-source-files` — layout.glb == discovered source file
- PASS `world-lod-files-46` — lod files=46
- PASS `world-lod-coverage-23-self` — 23 self-geometry stops have lod0 + lod1
- PASS `alias-stops-have-no-lod-files` — yitianmen,shengxianfang,nantianmen
- PASS `world-lod-no-orphans`
- PASS `glb-measured-72-files` — source 26 + lod0 23 + lod1 23 = 72
- PASS `glb-length-matches-declared`
- PASS `glb-no-external-image-uris` — externalImageUris=0
- PASS `glb-no-missing-texture-refs` — missingTextureRefs=0
- PASS `glb-images-decodable-dims` — imageDecodeFailures=0
- PASS `no-placement-node-name-mismatch`
- PASS `lod0-bbox-equals-manifest-bounds` — maxDelta=0.0005m
- PASS `source-bbox-size-equals-layout-dims` — maxDelta=0.091m
- PASS `lod0-mesh-node-transforms-world-baked`
- PASS `lod1-mesh-node-transforms-world-baked`
- PASS `references-all-exist` — refs=46, missing=0
- PASS `all-states-known`
- PASS `states-sum-26`
- PASS `non-ready-have-reasons`
- PASS `reconciliation-25-is-26-minus-daimiao` — 26 - daimiao = 25
- PASS `hash-ledger-unique-72` — 72 hashes
- PASS `no-problems`
- PASS `tri-measured-equals-layout-and-manifest` — mismatches=0
- PASS `bytes-measured-equals-layout-and-manifest` — mismatches=0
- PASS `manifest-stats-tri-match` — ok
- PASS `landmarks-seed-order-equals-route-stations` — same order

## 7. 26 vs 25

- 25 = 26 − daimiao：旧 v2 方案把岱庙单列为“起点核心景区”，只把岱宗坊→日观峰·拱北石计为 25 个景点。仓库里没有一份独立的 25 项站表；25 只是 26 站去掉 daimiao 后的计数。
- 26 − daimiao = 25（holds）
- 决定：canonical = 26（26 个可到达景点都进 inventory，含 daimiao 与 riguanfeng·拱北石）。若 UI 仍用“25 景”，必须先内容提案明确“岱庙单列为起点核心景区（不在 25 计数内）”，不得静默漏掉已有模型。
- 数字校正：
  - PANORAMA-MASTERPLAN §0 写“lod0/lod1 共 48 个 GLB” → 实测 46（23 lod0 + 23 lod1）。3 个 alias 站（yitianmen→hongmengong、shengxianfang→shibapan、nantianmen→shibapan）没有自己的 LOD 文件；它们各有独立 source GLB（来自 public/v2/models/landmarks/），不在 world LOD 层。
  - PANORAMA-MASTERPLAN §0 写“26 个景点 GLB 约 310.3 MB” → 实测 26 个文件 325,324,432 B = 310.25 MiB = 325.32 MB（十进制）；若按 MiB 计一致，文档需标单位。
  - 旧站文档 docs/v2/PREVIEW.md:85 / M2_GATE.md:24 写 bixiaci 81,348 tris → 实测 252,554（M4 后升级，旧 doc 未更新）。旧站 26 站合计 2,587,837 → 实测 2,759,043（差值 171,206 = bixiaci 升级）。
  - PANORAMA-MASTERPLAN §3.4 的四段分组（5/6/9/6）与 route-stations.json chapter（4/6/10/6）不同：hongmengong 在 §3.4 归“山麓/入门”，chapter 是“红门幽境”；zhongtianmen 在 §3.4 归“红门幽境”，chapter 是“中天云梯”；kuaihuosanli 在 §3.4 归“中天云梯”，chapter 是“中天云梯”一致。area 若取 chapter，需在文档注明不等于 §3.4 分组。
  - 旧站 manifest.anchor 与 world-placement.anchor 有 3 站不等（shibapan / shengxianfang / nantianmen），原因是 M9 shibapan warp（manifest.warp）。world-baked LOD0 依 manifest.anchor 烘；inventory 同时给 anchor(manifest) 与 placementAnchor(legacy prior)。

