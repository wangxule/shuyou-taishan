# W25 physicalRoam: panorama-e2e boundary-wall assertions retired / re-measured (task-147)

Date: 2026-12-21 · owner: pano-gate-rebind (task-147) · no git.

## Why
`src/game/travelGuard.ts` W25/W9: `PHYSICAL_ROAM_SKIP_KINDS = ['landmark-boundary-wall']` and
`physicalRoam` returns no proactive edge block. Under W23/W25/W28 the travel guard therefore no longer
blocks walking beyond the legacy `collision.ground.rect` boundary of a landmark terrace; the boundary-wall
proxies stay in the collision document (structurally checked by `g.<id>.terraceCollisionDoc`).

The old `panorama-e2e.mjs` checks assumed the wall stopped the player inside the rect:
- `g.<id>.wallStopsAtBoundary`  (stalled && in-rect && edge < 2.5)
- `g.<id>.wallNoPassThrough`     (dx < 0.5 && in-rect)
for id in daizongfang, guandimiao, tianjie, riguanfeng. Under physicalRoam the walk now crosses the legacy
rect boundary (edge < 0) and halts on terrain, so those assertions were invalid, not a regression of the new
physics. They were **retired**, not loosened.

## What changed in tests/panorama-e2e.mjs (task-147)
Replaced the 2 old checks per station with 2 physicalRoam checks measured from the same outward walk:
- `g.<id>.physicalRoamCrossesLegacyBoundary` — the outward walk stalls/leaves and ends outside the legacy ground
  rect (edge < 0), with fallRespawns 0. Observed: daizongfang edge −0.39 (steps 5), guandimiao −0.50 (steps 8),
  tianjie −0.52 (steps 6), riguanfeng −0.50 (steps 7).
- `g.<id>.physicalRoamOutwardNoFall` — a further 700 ms outward push keeps fallRespawns 0 (and moves or stays
  ungrounded). Observed afterDx 0.46 / 0.07 / 0.11 / 0.09; afterEdge −0.85 / −0.57 / −0.64 / −0.58; fall 0.

Disclosure: after crossing the legacy boundary 3 of 4 stations read `grounded:false` (player has left the
terrace surface; fallRespawns stays 0). daizongfang remains grounded at the loop end (grounded:true) and becomes
ungrounded after the outward push. Recorded verbatim in `samples.ground["wall:<id>"]` (with `retired` list).

## Evidence
- `evidence/p1-panorama-runtime/panorama-e2e.json` — PANORAMA-E2E PASS 523/523, consoleErrors 0, pageErrors 0
- rerun: `OPENWORLD_URL=http://127.0.0.1:4195 node tests/panorama-e2e.mjs`
- F-gate freshness: tests changed -> tc/unit/c-slice/d-mainline/e-npc/e-save/f-save-ui/pwa-e2e evidence must be
  re-run and gates rebound (`run-final2.mjs --from=tc --force` then rebind/gates).