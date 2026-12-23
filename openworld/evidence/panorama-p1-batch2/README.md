# panorama P1 batch2 evidence (task-102) — remaining 21 stations

- `panorama-e2e.json` — **438/438 PASS**, 26-station panorama e2e (daimiao + batch1 4 + batch2 21), 0 console/page errors; new batch2 section = 21 × 14 = 294 checks; all arrivals LOD0, all 26 collisions loaded (1828 proxies), far LOD1/near LOD0, walk 3 m (riguanfeng reversed).
- `shots/` — 85 screenshots: daimiao 10 + `b1-<id>-arrival|hero|extra.png` 12 + `b2-<id>-arrival|hero|extra.png` 63.
- `arrival-contact-sheet.png` — 21 batch2 arrival screenshots contact sheet (LOD0).
- `collision-report.json` — 21-station obstacle raster stats (1448 boxes total).
- `../panorama-p1-batch2-audit.json` — 21-station import audit (21 × 16 checks PASS).
- `../panorama-p1-batch2-check.json` — `landmark-import-batch2.mjs --check` 219/219 PASS.

See `docs/plans/PANORAMA-P1-BATCH2.md`.
- `regression-*.json` — 回归 e2e（d-mainline / pano-config-ui / avatar-app / c-slice）。
