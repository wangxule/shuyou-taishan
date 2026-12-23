# evidence/pano-w42 — W42 layer-consumer (W39 follow-up)

> **W49 P1c FINAL（18:45 +08 · world `4997064cd74b8e0d`）**：W49 site-first 重构最终版（P0+P1b+P1c；shengxianfang shell carve + b6 camera 修复；W47 carve 已为 P0/P1 回退）→ contentHash **4997064cd74b8e0d** · v2 `e3bb50e0d4cd0036` · v3 `bba552e5321ef8f7` · v4 `01b2e7c389b3f044` · attr `c98e5c6a0d08f964` · attrHash `ad9e1925a84a9366` · union `0a86a610cf984450` · manifest `ee401c17de3bd44d` · shoulder `98875979d807b60b` · routeStations `aa92bee9366293cc` · inventory `1d293ac0088cc790` · app sha `b1f8af930114bc6b…`。hlod 层：**50,920 tris / 9,939,272 B**（landmark 43,636；ribbon 7,284；106 records）→ W39 unit hlod 断言 = 50920。在 4997064c 重跑：validate-world v2/v3/v4 0err/0warn；W39 audit 31/31；unit 12/12；W39 e2e 34/34；W42 e2e 32/32（80/80 sweep；prompt gating；hlod fallback）；landmark probe 6/6。`evidence/pano-w39/rebind-final-4997064c.json`。

> **W47 FINAL（20:13 +08 · world `797d387c5b8c8114`）**：LOD0 carve（step1）+ lod1/hlod carve（19 landmarks, 38 files）+ terrain cap（s3656 岩板）→ contentHash **797d387c5b8c8114** · v2 `c8f479e9d193eb41` (818,559 B) · v3 `f5a7a735ba0b19ce` (1,552,756 B) · v4 `52f5e3b2b56c836e` (1,292,844 B) · union `58aed72b75d9fc0d` · graph `25ab59c4d474125e` · attractions `14b43e27bb07f958` · attractionsHash `4c1fafefb2bf40aa` · route-stations `da8ed2918a92bf00` · inventory `2bef84297ea3df29`。**hlod 层被 carve 重绑**：landmark-hlod 43,667→**41,684** tris（总 50,951→**48,968**，ribbon 7,284 不变）；bytes 6,696,372→**7,081,088**；records 106 / cells 80 不变。已按 797d 重跑：validate-world v2/v3/v4 0err/0warn；W39 audit **31/31**（landmark tris 从 records 动态算）；unit **12/12**；W39 e2e **34/34**；W42 e2e **32/32**；landmark probe 6/6（loadedTriangles 36,917）；app.ts sha 现 `89e68938…`。重绑记录 `evidence/pano-w39/rebind-final-797d387c.json`。

> **W47 步骤1 · visual carve（19:57 +08 · contentHash 仍 `4c379caa9a1961fb`）**：20 landmark LOD0 carve（13,745 tris）后 attractions.json `6f108af7c72d66f8` · attractionsHash `3fa3cd7a9b0cb2f1` · v3 `50351566c02bc9f9` · v4 `7d5a3eb95cc974d0`；v2 `6f4e59fe` / union `58aed72b` / graph `25ab59c4` 不变。已重跑 validate-world v2/v3/v4 0err/0warn、W39 audit 31/31、unit 12/12；e2e 的 contentHash/v2 未变（W39 34/34、W42 32/32 仍有效）。`rebind-final-4c379caa.json` 已刷新。

> **FINAL #3（18:39 +08 · world `4c379caa9a1961fb`）**：W44 switchback guard 把 full-061 整 chunk 回退 3 列 ramp（±2.3）+ 无 shoulder → 58 shoulder chunks。快照：v2 `6f4e59fe55e79612` (818,559 B) · v3 `bc01687e642b78be` (1,552,755 B；post-FINAL#3 stationSource sync 后，原 8afb39dc) · v4 `3bc18dec62abe2dd` (1,292,843 B) · union `58aed72b75d9fc0d`（manifest `c6870a339dfcc52d`） · graph `25ab59c4d474125e` · attrHash `c7eecebed5e8dcd4`（attractions.json `41e6cac48ca26e56` · inventory `22665e731f415c24` · route-stations `085f24d49d2b4130`，post-sync） · profile `2ad6f730da7c47ac`。**已在 4c37 重跑**：validate-world v2/v3/v4 0err/0warn；W39 audit 31/31；W39/W42 unit 12/12；W39 e2e 34/34；W42 e2e 32/32；landmark probe 6/6；app sha 仍 `cb72b09b…`。重绑记录 `evidence/pano-w39/rebind-final-4c379caa.json`。此前 f6e2015 为历史。

> **W43/W44/W26 最终 rebind（18:03 FINAL world `f6e2015b946a7019`）**：v2 `b497cd84` · v3 `272fc286` · v4 `01bb61fd` · union `a574dcb5` · graph `5e4bf06b` · attr `c7eecebe` · app sha `cb72b09b…`。已按 f6e2015 重跑：W42 e2e **32/32 PASS**（80/80 normal-flow sweep + prompt gating + hlod fallback）、audit 31/31、validate-world 0err/0warn、W39 e2e 34/34、landmark probe 6/6、unit 12/12。详见 `rebind-final-f6e2015.json` / `summary.json`；下文 b96bf9ba 等为 W42 当时时点。

Final world contentHash **b96bf9bae2acf55e** · world.v2 `bcbad992b5ba2047` · v3 `7a2a9c2aa26b650e` · v4 `2d4a1df05fad5f01` · app.ts sha256 `cb72b09b38c97bdd98851b3c9d119577fe2ae440a6d384252c1d9c8736cc8d1c` (338,518 B).
Design/doc: `docs/plans/PANORAMA-W42-LAYER-CONSUMER.md`; W39 six-layer evidence: `evidence/pano-w39/`.

## Files

| File | What |
|---|---|
| `pano-w42-layer-consumer-e2e.json` | **32/32 PASS** real-browser e2e: normal-flow sweep 80/80 cells (gameplay 80/audio 80/hlod 80, **no __w39Streamer.ensureLayers**), prompt-gating proof (delayed full-019 gameplay doc: hidden→appears), HLOD fallback proof (abort full-020 visual GLB → hlod auto-shown); world/app sha bound |
| `summary.json` | machine summary: hashes, counters, pass flags, file sha256 |
| `layers-audit.json` | copy of updated W39 audit (30/30; nodes 1116) — same as evidence/pano-w39/layers-audit.json |
| `world-v4-validation.json` | copy of the post-change validate-world v4 report (0 errors / 0 warnings, six-layer 80/80) |

Related (updated in evidence/pano-w39): `apply-report.json` (this apply), `world-v{2,3,4}-validation.json`, `layers-audit.json`, `pano-w39-layers-e2e.json` (34/34, hlod-fallback semantics), `hlod-landmark-tier.json` (6/6), `unit-w39Layers.log`, `summary.json`.

## Key results

- world contentHash **b96bf9bae2acf55e**; changes: requiredLayers → ['gameplay','collision','navigation'] (all 3 routes + preNavStreaming + interiors.streaming); gameplay docs rebuilt with s=9887.019→sMax clamp (full-065 4→18; total nodes 1072→1116); derived fully rebound (nav projection ba846cd585005beb; nav manifests d7f43552/8d8dcacc/8121558d; route-stations a2182622; attractions 7ac2c2a1; inventory b203b201; pwa-chapters b96bf9ba).
- runtime consumer: `src/game/layerContent.ts` LayerContentConsumer ← `onW39LayerEvent` (streamerLoaders) ← WorldStreamer layer.ready/dispose.
  - gameplay: `layerPromptVisible` — prompt shown only if loaded cell-gameplay-v1 doc has node `int:<interactionId>` (W37 interior prompts exempt via interiorPromptVisible).
  - audio: loaded cell-audio-v1 `music.sectionId` → `AudioScene.layerPlan` → AudioExperience.getSection() (musicSectionFor fallback); `status().layerPlan.applied`.
  - hlod: loaded cell-hlod-v1 auto-shown (`w39SetHlodCellVisible`) when visual layer not loaded & not the delegated full-000; hidden again when visual ready (`tickLayerContent`).
- W42 e2e: normal-flow sweep passed: full 66 (48.0s), street 3 (0.68s), stairs 11 (6.1s) — 80/80 gameplay+audio+hlod; gating proof: before doc `loaded=false, nearby=[], isCovered=false` → after: jingshiyu prompts incl. `int.d.jingshiyu.seal/stop/talk`; fallback proof: `hlodAutoVisible=['full-020']`, `enabledMeshes=2`, `hlodVisible=false`.
- Post-change checks: validate-world v2/v3/v4 PASS 0err/0warn; W39 audit 30/30; W39 unit 7/7; W42 unit 5/5; W39 e2e 34/34; landmark HLOD probe 6/6; typecheck 0; pwa-chapters check OK.
- W36 e2e on new world: 75/75 PASS; W37 interiors 180/180 PASS (rerun by W36).

## Handoff (W41)

- Old gates/pins (world hash 4b4daf39 and earlier) are stale after 4b4daf39→b96bf9ba; W41 acknowledged and is re-binding pins/gates/ledger on the new hash.
- Expected pin changes: tests asserting `requiredLayers === ['collision','navigation']` → `['gameplay','collision','navigation']` (b4Navigation.test.mjs, worldDatabase.test.mjs); node count pins 1072→1116; app sha cb72b09b….
- `validate-collider-proxy --allow-non-v1 --qa` legacy B2 validator still not W31-union-aware (pre-existing 3,145 errors; none about W39/W42 layers).
