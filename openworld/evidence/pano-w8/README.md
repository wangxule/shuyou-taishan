# W8 evidence — pano-site25-fix (task-118)

Final W8 data snapshot (frozen):
- full-profile sha256_16: 2d09eb0687e58b28 (y reprofile 1605 rows; x/z/tx/tz/s unchanged)
- attractionsHash: 25cde4c399d42d49 (25-site shell collision 129,998 tris + 433 trees + 3-site ground rect extension)
- W8 contentHash snapshot: e18aeadfd14da843; current world contentHash: 7e4c5242ed684f3a (W16 stairs visual added after W8; W8 inputs unchanged)
- world.v3: 1,005,131 B at W8 snapshot; full-profile, collision, entries final.

## Files

- shell-report.json — 15876 B — sha16 915d3271319d5c05
- y-reprofile.json — 4108 B — sha16 af4092ec039a570b
- y-reprofile-conflict-eval.json — 7974 B — sha16 a525d62d2f538ef9
- live-y-reprofile-walk3m.json — 11335 B — sha16 113407b708bbc873
- live-sitewindow-walk.json — 47314 B — sha16 5b800920d603c3e6
- site25-entries-build.json — 6814 B — sha16 1d62763683cc201e
- pano-site25-enter-e2e.json — 26776 B — sha16 edc776b8b7b12097
- e2e-attempt3-partial-summary.json — 3006 B — sha16 619d1afc8b90e4a5
- shots/ — e2e screenshots (w8-<id>-courtyard.png for 4 sites + daimiao)

## What each file is
- shell-report.json: per-station shell/tree/carve counts and sha (from scripts/landmark-shell-collision.mjs)
- y-reprofile.json: per-station y-reprofile stats (targets, changed rows, delta) — from scripts/site25-y-reprofile.mjs
- y-reprofile-conflict-eval.json: in-memory blocked-route conflict eval (pre-fix baseline; historical)
- live-y-reprofile-walk3m.json: live app teleport + simulate(3m, stopAt s+3) after y reprofile: all 25 OK except riguanfeng (route end, expected)
- live-sitewindow-walk.json: live simulate(s-25 -> s+25) all 25 PASS after shell+carve+ground ext
- site25-entries-build.json: builder summary (reachable cells, waypoint counts, courtyard, wall)
- pano-site25-enter-e2e.json: last e2e run (attempt3, interrupted at chaoyangdong) — partial 75 PASS / 27 FAIL; read e2e-attempt3-partial-summary.json for the per-station breakdown
- e2e-attempt3-partial-summary.json: derived per-station pass/fail summary (honest)

## Not passed (honest)
- e2e not fully green: fully passing stations in attempt3: yitianmen, jingshiyu, wangrensong; walk-passing also hongmengong, kuaihuosanli.
- Root cause of remaining fails: travelGuard edge probe (maxStepDownM 0.9) blocked where the y-reprofile leftover puts guide 0.9-1.6m above real floor; see docs/plans/PANORAMA-W8-SITE25.md §4.
- See doc §6 limitations: corridor carve instead of full reroute/courtyard cut; small reachable areas at some sites; kuaihuosanli wall probe null; gates not rebound (per instruction).

