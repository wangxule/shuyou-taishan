# evidence/pano-w39 — W39 layer-completion (task-156)

> **W49 P1c FINAL（18:45 +08 · world `4997064cd74b8e0d`）**：W49 site-first 重构最终版（P0+P1b+P1c；shengxianfang shell carve + b6 camera 修复；W47 carve 已为 P0/P1 回退）→ contentHash **4997064cd74b8e0d** · v2 `e3bb50e0d4cd0036` · v3 `bba552e5321ef8f7` · v4 `01b2e7c389b3f044` · attr `c98e5c6a0d08f964` · attrHash `ad9e1925a84a9366` · union `0a86a610cf984450` · manifest `ee401c17de3bd44d` · shoulder `98875979d807b60b` · routeStations `aa92bee9366293cc` · inventory `1d293ac0088cc790` · app sha `b1f8af930114bc6b…`。hlod 层：**50,920 tris / 9,939,272 B**（landmark 43,636；ribbon 7,284；106 records）→ W39 unit hlod 断言 = 50920。在 4997064c 重跑：validate-world v2/v3/v4 0err/0warn；W39 audit 31/31；unit 12/12；W39 e2e 34/34；W42 e2e 32/32（80/80 sweep；prompt gating；hlod fallback）；landmark probe 6/6。`evidence/pano-w39/rebind-final-4997064c.json`。

> **W47 FINAL（20:13 +08 · world `797d387c5b8c8114`）**：LOD0 carve（step1）+ lod1/hlod carve（19 landmarks, 38 files）+ terrain cap（s3656 岩板）→ contentHash **797d387c5b8c8114** · v2 `c8f479e9d193eb41` (818,559 B) · v3 `f5a7a735ba0b19ce` (1,552,756 B) · v4 `52f5e3b2b56c836e` (1,292,844 B) · union `58aed72b75d9fc0d` · graph `25ab59c4d474125e` · attractions `14b43e27bb07f958` · attractionsHash `4c1fafefb2bf40aa` · route-stations `da8ed2918a92bf00` · inventory `2bef84297ea3df29`。**hlod 层被 carve 重绑**：landmark-hlod 43,667→**41,684** tris（总 50,951→**48,968**，ribbon 7,284 不变）；bytes 6,696,372→**7,081,088**；records 106 / cells 80 不变。已按 797d 重跑：validate-world v2/v3/v4 0err/0warn；W39 audit **31/31**（landmark tris 从 records 动态算）；unit **12/12**；W39 e2e **34/34**；W42 e2e **32/32**；landmark probe 6/6（loadedTriangles 36,917）；app.ts sha 现 `89e68938…`。重绑记录 `evidence/pano-w39/rebind-final-797d387c.json`。

> **W47 步骤1 · visual carve（19:57 +08 · contentHash 仍 `4c379caa9a1961fb`）**：20 landmark LOD0 carve（13,745 tris）后 attractions.json `6f108af7c72d66f8` · attractionsHash `3fa3cd7a9b0cb2f1` · v3 `50351566c02bc9f9` · v4 `7d5a3eb95cc974d0`；v2 `6f4e59fe` / union `58aed72b` / graph `25ab59c4` 不变。已重跑 validate-world v2/v3/v4 0err/0warn、W39 audit 31/31、unit 12/12；e2e 的 contentHash/v2 未变（W39 34/34、W42 32/32 仍有效）。`rebind-final-4c379caa.json` 已刷新。

> **FINAL #3（18:39 +08 · world `4c379caa9a1961fb`）**：W44 switchback guard 把 full-061 整 chunk 回退 3 列 ramp（±2.3）+ 无 shoulder → 58 shoulder chunks。快照：v2 `6f4e59fe55e79612` (818,559 B) · v3 `bc01687e642b78be` (1,552,755 B；post-FINAL#3 stationSource sync 后，原 8afb39dc) · v4 `3bc18dec62abe2dd` (1,292,843 B) · union `58aed72b75d9fc0d`（manifest `c6870a339dfcc52d`） · graph `25ab59c4d474125e` · attrHash `c7eecebed5e8dcd4`（attractions.json `41e6cac48ca26e56` · inventory `22665e731f415c24` · route-stations `085f24d49d2b4130`，post-sync） · profile `2ad6f730da7c47ac`。**已在 4c37 重跑**：validate-world v2/v3/v4 0err/0warn；W39 audit 31/31；W39/W42 unit 12/12；W39 e2e 34/34；W42 e2e 32/32；landmark probe 6/6；app sha 仍 `cb72b09b…`。重绑记录 `evidence/pano-w39/rebind-final-4c379caa.json`。此前 f6e2015 为历史。

> **W43/W44/W26 最终 rebind（18:03 FINAL world `f6e2015b946a7019`）**：v2 `b497cd842ed6efd1` (819,094 B) · v3 `272fc286346888f9` (1,553,459 B) · v4 `01bb61fdc1c42264` (1,293,378 B) · union `a574dcb593ac1459` · graph `5e4bf06b0d75a01c` · attractionsHash `c7eecebed5e8dcd4`。本目录 validation / layers-audit / e2e / landmark probe / unit log 已按 f6e2015 重跑：validate-world v2/v3/v4 0err/0warn；audit **31/31**；W39 e2e **34/34**；landmark probe 6/6；unit 7/7；W42 unit 5/5；W42 e2e **32/32**（见 pano-w42）。详见 `rebind-final-f6e2015.json` 与 `summary.json`（`apply-report.json` / `layers-build.json` 是 W42 b96bf9ba 的历史构建记录）。

> **W42 follow-up（14:44 +08）**：world contentHash 现为 **b96bf9bae2acf55e**（v2 bcbad992b5ba2047 / v3 7a2a9c2aa26b650e / v4 2d4a1df05fad5f01）；`requiredLayers=['gameplay','collision','navigation']`；gameplay nodes **1116**；runtime consumer/e2e 在 `evidence/pano-w42/` + `docs/plans/PANORAMA-W42-LAYER-CONSUMER.md`。本目录内 validation / audit / e2e / apply-report / summary 已按新 hash 重跑更新（unit log、e2e-run.log 亦同）；`hlod-build.json` 的 base hash 4b4daf39 是 HLOD GLB 构建时值（GLB 未变，hlod layer 内容 hash 未变）。W39 原始 freeze 4b4daf39 的数字为历史。

Final world contentHash **b96bf9bae2acf55e** · 80 cells · six layers: gameplay 80/80, audio 80/80, hlod 80/80 (+ visual 79 + 1 delegated daimiao, collision 80, navigation 80).
Design/summary: `docs/plans/PANORAMA-W39-LAYERS.md` · machine summary: `summary.json`.

## Files

| File | What |
|---|---|
| `apply-report.json` | W39 apply + derived rebind: old/new contentHash, world v2/v3/v4 hashes, nav projection + 3 nav manifest hashes, route-stations/inventory/attractions hashes, backup dir |
| `layers-build.json` | build-w39-layers output: 80 cells, 1072 gameplay nodes (byCategory), 749 contentRefs, 72 questStages, audio 80 docs / 32 stations / 34 POIs / 43 poems, projection stats, ledger sha |
| `hlod-build.json` | build-w39-hlod: 80 cell GLBs, 7284 ribbon tris + 43,667 landmark tris = 50,951; 6,696,376 B; 23 cells / 26 landmark records; by-cell file sha |
| `world-v2-validation.json` / `world-v3-validation.json` / `world-v4-validation.json` | `validate-world` reports: **0 errors / 0 warnings**; `layerCoverage.allDelivered=true`, delegatedVisual=1; full layer-specific checks (contentRefs, music mix, GLB triangle readback) |
| `layers-audit.json` | independent audit script report: **30/30 PASS** + per-cell table (nodes / refs / music / guide / hlod tris) |
| `pano-w39-layers-e2e.json` | real-browser e2e: **34/34 PASS** — 80/80 cells loaded gameplay+audio+hlod via WorldStreamer (`ensureLayers`), counts equal manifest, HLOD toggle runtime evidence, 0 console/page/API errors; per-cell records |
| `hlod-landmark-tier.json` | 26-station landmark HLOD 3-tier probe on final world: **6/6 PASS** — s=440 → daizongfang 248.3 m activeLod=`hlod`, lod0/1/hlod ready, 36,960 tris / 31 meshes |
| `shots/w39-hlod-visible.png`, `shots/w39-hlod-hidden.png` | cell-HLOD massing visible / hidden (full-000 resident, 1969 tris / 4 meshes when visible) |
| `shots/w39-landmark-hlod-tier.png` | daizongfang at s=440 in hlod tier |
| `unit-w39Layers.log` | `tests/unit/w39Layers.test.mjs` 7/7 PASS |
| `e2e-run.log` | latest e2e stdout |
| `summary.json` | final hashes + metrics + caveats (machine-readable) |

## Repro

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
node scripts/build-w39-hlod.mjs
node scripts/build-w39-layers.mjs
node scripts/apply-w39-layers.mjs
node scripts/validate-world.mjs --report evidence/pano-w39/world-v2-validation.json
node scripts/validate-world.mjs --world public/data/world.v3.json --report evidence/pano-w39/world-v3-validation.json
node scripts/validate-world.mjs --world public/data/world.v4.json --report evidence/pano-w39/world-v4-validation.json
node scripts/audit-w39-layers.mjs
node --experimental-strip-types --test tests/unit/w39Layers.test.mjs
$env:OPENWORLD_URL='http://127.0.0.1:4180'
node tests/pano-w39-layers-e2e.mjs
node tests/probe-w39-landmark-hlod.mjs
```

## Key numbers (final)

- world contentHash **4b4daf39ae2ba9f6**; world.v2 `995c82b8eda867b3` (692,551 B); world.v3 `85e15d7e0359701a`; world.v4 `1f4359bf1c0c696a` (1,166,319 B each).
- union unchanged `790d038a56d15c2f` (80 chunks); spatial-graph unchanged `da108afb87026914`; full-profile unchanged `2ad6f730da7c47ac`.
- gameplay: 1072 nodes (see 698 / hear 118 / do 178 / keep 78), 749 contentRefs, 72 questStages, 80/80 non-empty (min 1, max 100), W36 ledger sha `deae0dad96aa6fef…`.
- audio: 80 docs; 6 movements used; 32 station + 34 POI + 43 poem assignments; 68 distinct mp3 assets (6 music + 8 ambience + 26 station guide + 28 POI) all sha/bytes-verified.
- hlod: 80 cell GLBs (7,284 ribbon tris) + 26 landmark HLOD records in 23 cells (43,667 tris) = 106 records / 50,951 tris / 6,696,376 B; 80/80 GLB readback ok; 80/80 loaded at runtime, 212 meshes; default hidden.
- e2e: 34/34 PASS; 80/80 cells (full 66 + street 3 + stairs 11); 0 console/page/API errors.

## Not done / handoff

- W41 must rebind old gate evidence: after world hash change `validate-b1-gate` is FAIL (11 blocking, all stale hash-chain/walk evidence); W39 did **not** rewrite gate evidence.
- legacy `validate-collider-proxy --allow-non-v1 --qa` is not W31-union-aware (pre-existing 3,145 errors, all union collider/sourceRef schema — 0 mention gameplay/audio/hlod).
- full-000 `layers.visual` stays null → validator records `delegatedVisual: 1` (daimiao landmark runtime visual; not a fake layer).
- `requiredLayers` stays `['collision','navigation']`; gameplay is explicitly loadable via `__w39Streamer.ensureLayers`, not a gate layer; audio/hlod never gate.
- cell-HLOD is far-distance massing only (guide ribbon + landmark HLOD); hidden by default; no automatic distance-based switch; not a replacement for lod0/lod1.
- No git; no app.ts edits (routeRuntime.ts additive loader registration + debug hooks only; W38 stairSurface preserved).
