/**
 * RETIRED — W18 roadside e2e (task-127, 2026-12-20) — superseded by W26 on 2026-12-21.
 *
 * The W18 suite asserted the 98-bay street at full s 1677.7–1891.6 (117,538 tris, W16 man18 stairs).
 * W23 changed full-profile to 6249 steps (e73bd7d4), W24 auto-streamed all 26 LOD0 landmarks and W26 cut
 * the 关帝庙/红门宫·一天门 overlap (→ 58 bays / 1723.745–1841.621, 67,790 tris) — so those assertions
 * are structurally stale (56/62 after W26). The original source is archived (history only) at
 *   tests/archive/pano-w18-roadside-e2e.W18-historical.mjs
 * and must not be run against the current world.
 *
 * This path is kept as a forwarding shim so old commands still work:
 *   node tests/pano-w18-roadside-e2e.mjs  →  tests/pano-w26-street-landmark-e2e.mjs  (68/68)
 * Current result: evidence/pano-w26/pano-w26-e2e.json · doc docs/plans/PANORAMA-W26-STREET-REBAKE-LANDMARK.md
 * W18 historical evidence is marked in evidence/pano-w18/RETIRED.md.
 */
console.log('[pano-w18-roadside-e2e] RETIRED → forwarding to W26 suite (tests/pano-w26-street-landmark-e2e.mjs)')
console.log('[pano-w18-roadside-e2e] current evidence: evidence/pano-w26/pano-w26-e2e.json · historical note: evidence/pano-w18/RETIRED.md')
await import('./pano-w26-street-landmark-e2e.mjs')
