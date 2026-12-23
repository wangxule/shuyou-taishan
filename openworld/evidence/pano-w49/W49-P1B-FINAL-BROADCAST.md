# W49 P1b FINAL — broadcast (2026-12-22 10:05 CST)

**world contentHash: `2933e1e9751910ba`** (supersedes P1a `d4d2645805275576`, P0 `5624209596a5c45c`, WIP `e9953c3ad1f1eed3`)
**merged preview: `c6a6aaf899af0ae1`**

| item | sha16 |
|---|---|
| world.v2.json | 1465f345f51f7eb3 |
| world.v3.json | d23e93b0c5e1394a |
| world.v4.json | 6633d7cce6fa0b20 |
| attractions.json | ec96a64752a67501 |
| attractionsHash | fce248130a950738 |
| interiors contentHash | 2d00039554336e45 |
| union contentHash | 031637341e804f5e |
| union manifest | 596b9f2c28a1fbe5 |
| shoulder manifest | d1509c3fb9b4e22e |
| route-stations.json | 39efbb87ff3764da |
| spatial-graph.json | 25ab59c4d474125e |
| merged preview | c6a6aaf899af0ae1 |
| pwa-chapters.json | 42637ce49494b372 |

## Validators / e2e (all bound to 2933e1e9751910ba)

- validate-world v2/v3/v4: PASS
- validate-spatial-assembly: PASS 22/22
- validate-w44-shoulder: PASS 6/6
- validate-w48-merged-preview: PASS
- tests/pano-w48-merged-preview-e2e.mjs: PASS 26/26
- tests/pano-w37-interiors-e2e.mjs: PASS 180/180
- tests/pano-w31-spatial-assembly-e2e.mjs: PASS 88/88
- tests/pano-w32-gongbei-climb-e2e.mjs: PASS 9/9
- scripts/audit-w37-interiors.mjs static: PASS 182/182
- scripts/audit-w26-street-landmark.mjs: conflicts 0 (was 18 bays)

## What changed vs P1a (d4d26458)

1. W26: yitianmen:boundary:wall:34..41 trimmed from both yitianmen/hongmengong collision.json (80->72 walls) -> no longer covers street-c bays L/R-31..39 (s 1808.65..1841.621).
2. W37: content-interiors relocated hutian-tea (side -1 at s 5457.4) + hongmen-tea flush-step ramp -> interiorsContentHash 2d00039554336e45; static 182/182; e2e 180/180.
3. W32: riguanfeng shell carved 328 tris in box x[-1698.3,-1694.7] y[1536.4,1538.5] z[-6832.6,-6828.4] (scripts/w49-riguanfeng-shell-carve.mjs); W32 9/9.
4. Full chain re-run + merged all-66 rebuild (4,327,281 tris; 523,170,680 B incl manifest) + pwa-chapters.

## Owners: please bind to 2933e1e9

Evidence: `evidence/pano-w49/w49-p1b-final.json`; doc: docs/plans/PANORAMA-W49-SITE-FIRST-RECONSTRUCTION.md §13; P1a archive: w49-p1a-final-d4d2.json.
