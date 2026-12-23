# W18 roadside e2e / evidence — RETIRED (superseded by W26, 2026-12-21)

> The old W18 suite and its evidence are **historical only** after W23 (6249-step profile), W24
> (auto-streamed 26 LOD0 landmarks) and W26 (landmark-clear street cut). **Do not use the W18 numbers**
> for the current world.

## What changed

| | W18 (2026-12-20) | W26 (2026-12-21, current) |
|---|---|---|
| street-c range | 1677.705–1891.607 (98 bays) | **1723.745–1841.621 (58 bays)** |
| triangles / solids | 117,538 / 243 | **67,790 / 150 (+ ground)** |
| stairs | W16 man18 arc 7913.99–8523.39 (3 sections) | **W23 6249 steps / 15 sections** (glints 972) |
| landmark overlap | 36 conflict bays | **0** (关帝庙段 & 红门宫·一天门段 removed) |
| world contentHash | 7e4c5242… | **2012082d530306d1** |
| e2e result | 62/62 (then) | **68/68** → `evidence/pano-w26/pano-w26-e2e.json` |

## Where the W18 files went

- `tests/pano-w18-roadside-e2e.mjs` → now a **forwarding shim**: `node tests/pano-w18-roadside-e2e.mjs`
  prints RETIRED and imports `tests/pano-w26-street-landmark-e2e.mjs` (68/68, evidence → `evidence/pano-w26/`).
- Original W18 source archived: `tests/archive/pano-w18-roadside-e2e.W18-historical.mjs` (do not run).
- The last W18 run after W26 (56/62, 6 stale assertions: A.streetCInstalled, A.streetCGround, B.tailUnchanged,
  B.census, D.1717.KeyD, D.1717.KeyA) is kept as `pano-w18-e2e.stale-after-w26.json` (and the old contact sheet
  as `contact-sheet.stale-after-w26.png`) only to document why the W18 suite was retired.
- `pano-w18-e2e.json` in this directory is now a small **retired pointer** (not a check result).
- Other W18 files here (w18-audit.json, street-c-build.json, before/, shots/) are historical W18 evidence,
  superseded by `evidence/pano-w26/` and `docs/plans/PANORAMA-W26-STREET-REBAKE-LANDMARK.md`.
- `pano:w18:unit` / `pano:w18:e2e` in package.json point to the current W26 tests; use `pano:w26:*`.

## Current (use this)

- e2e: `tests/pano-w26-street-landmark-e2e.mjs` → `evidence/pano-w26/pano-w26-e2e.json` (**68/68 PASS**)
- unit: `tests/unit/streetCMainline.test.mjs` (**9/9**)
- audit: `scripts/audit-w26-street-landmark.mjs` → `evidence/pano-w26/w26-audit.json`
- doc: `docs/plans/PANORAMA-W26-STREET-REBAKE-LANDMARK.md`
- contact sheet: `evidence/pano-w26/contact-sheet.png`
