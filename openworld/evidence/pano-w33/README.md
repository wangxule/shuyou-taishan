# evidence/pano-w33 — W33 岱宗坊→关帝庙 斜上坡石道（task-150）

- `w33-slope-design.json` / `w33-slope-audit.json` — data patch + audit (10/10 simulated)
- `w33-slope-curve.json` / `w33-slope-chart.png` — before/after curve + 100m window chart
- `baseline/s*.png` — before screenshots (s700–1690)
- `preview/sim-s*.png` — route-intercepted simulation (patch y + W33 visual; terrain hidden pending W31)
- `screens/w33-s*.png` — official after screenshots (after W31 apply)
- `w33-slope-e2e.json` — official runtime e2e; `w33-visual-apply.json` — apply record
- `w33-slope-design.json`; design doc `docs/plans/PANORAMA-W33-SLOPE.md`

## FINAL (applied 12:48 window)
- contentHash **d38126de356a2a8b** · world.v2 **e6b97688d1736ecd** · world.v3 **b9ce232115a856e8** · attractionsHash **d390f52959c70fd1** · profile **2ad6f730da7c47ac**
- world.v4 48293cf9a3f9cfcf / contentHash d38126de356a2a8b · union 790d038a56d15c2f · spatial-graph 4d8808d633ad50ac · spatialAssembly 21/21 PASS (W31)
- W33 e2e **22/22 PASS** (`w33-slope-e2e.json`), audit 10/10 applied (`w33-slope-audit.json`), walk 26903/26825 ticks 0 ungrounded/0 fall/0 stuck
- screenshots: `screens/w33-s{700,900,1100,1300,1500,1620}.png`; hashes: `w33-final-hashes.json`; W33 visual manifest `60f6b658e382e74a`

**W31 final union switch（13:10 freeze）**: contentHash d38126de356a2a8b; world.v2 e6b97688d1736ecd; world.v3 b9ce232115a856e8; world.v4 48293cf9a3f9cfcf; union 790d038a56d15c2f; spatial-graph 4d8808d633ad50ac; W33 e2e rerun 22/22 PASS bound b377130b; panorama gate 33/33; validate-world PASS.

**W39 FINAL（13:31）**: contentHash d38126de356a2a8b; w2 e6b97688d1736ecd; w3 b9ce232115a856e8; v4 48293cf9a3f9cfcf; W33 e2e 22/22 PASS bound 4b4daf39.

**W43/W44 FINAL (17:32)**: contentHash d38126de356a2a8b; w2 e6b97688d1736ecd; w3 b9ce232115a856e8; v4 48293cf9a3f9cfcf; union ff9096d9165c127a; attr d390f52959c70fd1; W33 e2e 22/22 PASS bound d38126de; W44 adds road-shoulder record per full cell (W33 cells records [w33-slope, shoulder]).

**FINAL f6e2015b946a7019 (18:03:37)**: w2 b497cd842ed6efd1; w3 272fc286346888f9; v4 01bb61fdc1c42264; union a574dcb593ac1459 / graph 5e4bf06b0d75a01c unchanged; attr 3fa3cd7a9b0cb2f1; W33 e2e 22/22 PASS bound f6e2015b.

**WORLD FINAL #3 4c379caa9a1961fb (18:45)**: w2 6f4e59fe; v3 bc01687e (after 10:48 panorama sync); v4 3bc18dec; union 58aed72b / manifest c6870a33 / graph 25ab59c4; attr c7eecebe; route-stations 085f24d4; nav 4b2ce466; pwa a51f3467; attractions 41e6cac4; inventory 22665e73; terrain-collision 62fdec13. W33 e2e 22/22 PASS bound 4c379caa.

**W47 step1 (20:00)**: contentHash 4c379caa unchanged; attr 3fa3cd7a; v3 50351566; v4 7d5a3eb9; attractions 6f108af7; pwa 82f0a852. W33 e2e rerun 22/22 PASS with attr 3fa3cd7a.

**W47 FINAL 797d387c5b8c8114 (20:16)**: w2 c8f479e9; v3 f5a7a735; v4 52f5e3b2; attr 14b43e27; attrHash 4c1fafef; route-stations da8ed291; nav f7b3e54c; pwa ed479198; inventory 2bef8429; terrain-high 66a22fe4; terrain-collision d18f4b09; union 58aed72b/graph 25ab59c4 unfixed. W33 e2e 22/22 PASS bound 797d387c.

**W49 P1c FINAL 4997064cd74b8e0d (18:45)**: w2 e3bb50e0; v3 bba552e5; v4 01b2e7c3; attr c98e5c6a; attrHash ad9e1925; union 0a86a610 / ee401c17; route-stations aa92bee9; nav cfb15ec7; pwa 48b417f0; inventory 1d293ac0; terrain-collision a59a26a1. W33 e2e 22/22 PASS bound 4997064c.
