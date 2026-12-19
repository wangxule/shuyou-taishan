# public/v3/street — M11-C1 古风商铺街 (generated)

Do not hand-edit geometry here: rebuild with: node scripts/v3/build-street.mjs
Sign atlas: node scripts/v3/street-sign-atlas.mjs (dev-time Playwright, checked-in PNG).

- street-full.glb — full 244.9 m, both sides, 104 bay faces
- street-gap-1682-1801.glb — the 119 m missing gap only, 56 bay faces (28/side)
- street-layout.json — bays, runs, portals, coverage, camera views, kit metadata
- street-colliders.json / street-colliders-gap.json — oriented collision boxes, lane polyline, openings
- street-manifest.json — summary + validation + file index
- index.html — local three.js viewer (not wired into the app)
- textures/ — procedural PBR-lite albedo maps + signs-atlas.png
