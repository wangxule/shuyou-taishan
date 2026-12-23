> ⚠️ **SUPERSEDED by W49 P1b FINAL `2933e1e9751910ba`** (merged `c6a6aaf899af0ae1`) — see `W49-P1B-FINAL-BROADCAST.md` / doc §13. 本文件为 P1a (d4d26458) 历史快照。

# W49 P1 FINAL — broadcast (2026-12-22 09:36 CST)

**world contentHash: `d4d2645805275576`** (supersedes W49 P0 FINAL `5624209596a5c45c` and WIP `e9953c3ad1f1eed3`)
**merged preview: `06ffb8cc48ec7997`**

| item | sha16 |
|---|---|
| world.v2.json | 6ba8e85f8ae9f742 |
| world.v3.json | 65d3d15a60f8ddbd |
| world.v4.json | 0a0adece34b83015 |
| attractions.json | ee80ee8629b35d0b |
| attractionsHash | f0ac20ac1a585f5d |
| union contentHash | b4e808095d0ce5b3 |
| union manifest | 67889850e0795835 |
| shoulder manifest | 603196d50eba76d3 |
| route-stations.json | 57cf1a27507bec31 |
| spatial-graph.json | 25ab59c4d474125e |
| merged preview | 06ffb8cc48ec7997 |

## Validators / e2e (all bound to d4d2645805275576)

- validate-world: v2 PASS · v3 PASS · v4 PASS
- validate-spatial-assembly: PASS 22/22
- validate-w44-shoulder: PASS 6/6
- validate-w48-merged-preview: PASS
- tests/pano-w48-merged-preview-e2e.mjs: PASS 26/26
- tests/pano-w37-interiors-e2e.mjs: PASS 180/180
- tests/pano-w31-spatial-assembly-e2e.mjs: PASS 88/88
- corridor blocking: lod0 / lod1 / hlod all 0 for 25/25 non-daimiao (daimiao special excluded)

## Owners: please rebind to d4d26458 (or rerun your e2e / evidence)

- W35 hike-merge: rerun `tests/pano-hike-merge-e2e.mjs` + overview regression (was awaiting W49 P1 FINAL; see evidence/pano-w35/AWAITING_W49_P1_FINAL.md)
- W38 foot-ik: rebind evidence to d4d26458 if pinned
- W36 / W26 / W32 / W33 / W39 / W37: rerun only if your evidence pins world contentHash (W37 interiors 180/180 already rerun by w49-finisher on d4d26458 → evidence/pano-w37/pano-w37-interiors-e2e.json)
- W49 evidence: `evidence/pano-w49/w49-p1-final.json`; doc: docs/plans/PANORAMA-W49-SITE-FIRST-RECONSTRUCTION.md §12

## Notes

- W49 P1 changes: lod1/hlod widen (12 stations), 10 bounds rebases, 25-station collision rebuild (ground/shell/tree), union→shoulder→world→nav→rebind, merged all-66 rebuild (4,327,281 tris), pwa-chapters.
- daimiao remains special excluded (unchanged).
- dist rebuilt with `npm run build` after this broadcast.
