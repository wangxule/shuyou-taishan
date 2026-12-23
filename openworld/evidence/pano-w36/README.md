# evidence/pano-w36 — W36 content-route-life (task-153)

Design-level content + audit evidence for W36. No git; no world.v4/v2/v3 writes (world contentHash stays
`b377130bda375cf6`; W39 layer-completion owns the 80-cell layers + final contentHash/derived rebind).

## Files

| File | What |
|---|---|
| `content-density-baseline.json` | W36 ledger baseline (pre-W36 sources only; `--no-w36`): 415 pts, 4.20/100m mean, 282/393 windows <3 -> FAIL |
| `content-density-baseline-proxy.json` | conformance proxy (interactions only): 67 / 98.87 百m = 0.68 -> FAIL |
| `content-density-final.json` | W36 ledger final: 769 pts, 7.78/100m mean, min window 3, 0/393 <3 -> PASS |
| `content-density-final-proxy.json` | interaction-only proxy final: 364 pts, 3.68/100m, min window 3, 0/393 <3 -> PASS |
| `portal-clearance.json` | 20/20 portal clearance rows (s / dims / source / confidence / union static probe) |
| `route-bridges.json` | 2/2 route bridge-deck features (云步桥桥面, 经石峪漱玉桥示意) |
| `summary.json` | machine summary + sha256 of all W36 files |
| `unit-w36Content.log` | `tests/unit/w36Content.test.mjs` 6/6 PASS log |

## Key results

- content density: **0.68 -> 3.68** (interaction proxy) / ledger **4.20 mean, 282/393 windows <3 -> 7.78 mean, 0/393 windows <3, min window 3**.
- side quests: **2 -> 10** (8 new: 松石铭记 / 等一场日出 / 听泉辨水 / 寻诗摩崖 / 五松认名 / 晨钟暮鼓 / 红门街市·灯笼帖 / 岱顶留影).
- portals: **4/20 -> 20/20** rows (4 street-audited + 16 union-static-probe; 20/20 probe pass; NOT walked e2e — see caveats).
- bridges: **0 -> 2/2** route bridge features (static union deck probe pass; rails not modelled; 漱玉桥 is 示意).
- ledger cell coverage: full 66/66, street 3/3, stairs 11/11 (numeric full-s overlap; W39 projects by geometry).
- `validateGameplayContent(w36 content) == 0 errors`; `tests/unit/w36Content.test.mjs` 6/6 PASS.

## Reproduction

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
node scripts/build-w36-content.mjs            # regenerate w36 content/pois/nodes/manifest (deterministic)
node scripts/audit-content-density.mjs --label baseline --no-w36
node scripts/audit-content-density.mjs --label baseline --proxy --no-w36
node scripts/audit-content-density.mjs --label final
node scripts/audit-content-density.mjs --label final --proxy
node scripts/audit-portal-clearance.mjs
node scripts/audit-route-bridges.mjs
node --experimental-strip-types --test tests/unit/w36Content.test.mjs
```

Full design + caveats: `docs/plans/PANORAMA-W36-CONTENT.md`.

## W42-03 runtime wiring (2026-12-21 14:45) — added after the W42 review

- `src/game/app.ts` now imports `w36-route-life.content.json` and merges it into the mainline
  controller: `D_MAINLINE_W37_W36_CONTENT = mergeGameplayContent(D_MAINLINE_W37_CONTENT, W36_ROUTE_LIFE_CONTENT)`.
  Two small prompt-visibility rules: inside an interior only `int.w37.*` prompts are visible; the repeatable
  `int.d.daimiao.talk` is hidden while ch1 stage>=1 and `w36.side.bell` is not completed (so the bell take anchor is reachable).
- New e2e: `tests/pano-w36-route-life-e2e.mjs` → `pano-w36-route-life-e2e.json` (75/75 PASS, world
  b96bf9bae2acf55e, app.ts sha256 cb72b09b…): journal 13 quests (4 mainline + w37.side.inners + 8 w36.side.*),
  all 8 w36 side quests accepted through the real `#gp-prompt` + KeyG, 3 completed (bell/photo/sunrise) with rewards,
  save→reload restored, W36 POI codex unlocked, street journal still has the 2 c-slice side quests →
  **11 distinct playable side quests** = 8 w36 + 1 w37 + 2 c-slice.
- Regression: W37 interiors e2e re-run 180/180 PASS → `w37-regression-e2e.log` / `w37-regression-e2e.json`.
- `package.json`: `pano:w36:unit` / `pano:w36:e2e`; `test:unit` now includes `tests/unit/w36Content.test.mjs`.
- w36 content / ledger / world data hashes unchanged (only app.ts + tests/docs/evidence changed).
- Frozen: app.ts sha256 `cb72b09b38c97bdd98851b3c9d119577fe2ae440a6d384252c1d9c8736cc8d1c` (338,518 B);
  world contentHash `b96bf9bae2acf55e`.

## W43/W44 final world recheck (d38126de356a2a8b, 17:40)

- W36 e2e re-run on d38126de356a2a8b: **75/75 PASS** (app sha cb72b09b… unchanged) → pano-w36-route-life-e2e.json.
- W36 world-bound data files NOT rewritten (sha bound by W39 cell gameplay contentSources).
- Portal-clearance W43 note: 4 street portals relocated (W43): s 1847.631 / 1864.617 / 1881.604 / 1903.686; W36 portal-clearance.json street s are the older derived values → use **w43-recheck-portal-clearance.json** (evidence-only replay with W43 alignment: **20/20 pass** on d381).
- Bridges recheck: **2/2 pass** → w43-recheck-route-bridges.json.
- w36Content unit 6/6 on d381.

## FINAL FREEZE f6e2015b946a7019 (18:08)

- W36 e2e **75/75 PASS** on f6e2015b946a7019 (w4sha16 01bb61fd…, app cb72b09b…).
- portal recheck 20/20 pass; bridge recheck 2/2; w36Content unit 6/6. W36 data files unchanged.
- (Interim 7f3e run was aborted because world changed to f6e mid-run; not counted.)
- Docs: PANORAMA-W36-CONTENT.md §13. World-bound data files NOT rewritten.

## FINAL #3 4c379caa9a1961fb (18:45) — current final

- W36 e2e **75/75 PASS** on 4c379caa9a1961fb (w4sha16 3bc18dec…, app cb72b09b…); portal recheck 20/20; bridge recheck 2/2; unit 6/6.
- W36 data files unchanged. Docs: PANORAMA-W36-CONTENT.md §14. History: d381 → 7f3e(aborted) → f6e → 4c37.
