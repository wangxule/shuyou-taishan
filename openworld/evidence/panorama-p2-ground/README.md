# panorama P2 ground evidence (task-105) — 25-station walkable terrace + boundary walls

- `ground-report.json` — generator report (20 clusters, 25 stations): sRange, rect, grid, trimesh triangles, ground proxies, boundary walls, gap ranges.
- `panorama-e2e.json` — **522/522 PASS** (task-109 后; 0 console/page errors; bootMs 3447) — full 26-station e2e including `ground` stage 83 checks: 25×3 per-station leave-route landing + walk + terrace collision doc; 4×2 boundary-wall probe (daizongfang, guandimiao, tianjie, riguanfeng).
- `task109-rim-fix.json` — TASK-109 rim check (`scripts/check-ground-rim.mjs`): 26,215 ramp samples over 20 clusters, max(terrace−route) = −0.190 m (before +0.279), 0 samples >0.02; includes the 3 walkfix stall spots + e2e/walkfix results.
- task-109 state: world.v3 969,460 B / sha256 `53241ebe586f2634…` / attractionsHash `96e08569a0e41f9e` / contentHash `a55922c3543c803e` (unchanged).
- `shots/` — e2e screenshots (26-station tour shots, same as before; ground stage takes no new screenshots).

Docs: `docs/plans/PANORAMA-P2-GROUND.md`.

Key state: world.v3 sha256 `d0b1e3cb0c5016af…` / 979,315 B / attractionsHash `39a5cbe3dd4ef519` / contentHash `a4d255d335514a7f` (unchanged).
25 non-daimiao collision docs got: landmark-ground-terrace trimesh chunks (49 proxies, 69,766 tris) + landmark-boundary-wall convex prisms (1267) + kept obstacles (1530). daimiao collision untouched (298 proxies).
