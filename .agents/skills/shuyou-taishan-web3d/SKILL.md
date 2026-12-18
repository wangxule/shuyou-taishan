---
name: shuyou-taishan-web3d
description: Working notes for the shuyou-taishan Three.js web app: scene diagnostics, browser QA with the vendored site-check/frame-capture skills, and boundaries for visual changes. Use when editing PanoramaScene, RouteScene, GLB loading, hotspots/cameras, lighting/mood, or running web 3D checks in this repository.
---

# 数游泰山 · web 3D working notes

## Ground truth

- Stack: Vite 8 + React 19 + TypeScript + `three` 0.187. There is no react-three-fiber and no backend; routing is hash-based and the site is a static build.
- Scenes are created manually in `src/components/PanoramaScene.tsx` (home / panorama) and `src/components/RouteScene.tsx` (Hongmen route). Each owns its renderer, camera, OrbitControls, RAF loop and cleanup.
- Layout/data live in `data/`; exported GLBs, layouts and review images live in `public/models/` (also copied by `scripts/sync-public.mjs`).
- Run `npm run typecheck`, `npm run validate`, `npm run build` after changes.

## Browser QA

1. Build the production site and run the wrapper (it serves `dist/` on port 4177 with the vendored Range server, runs `site-check`, then closes the server):

   ```powershell
   npm run build
   npm run check:web -- --quick   # home + route, 1440 Chromium; smoke
   npm run check:web              # 3D: 4 queries × 3 widths × 2 browsers + atlas/media/making
   ```

   Reports/sheets go to `.tmp/site-check/latest/{3d,other}/`. The wrapper auto-selects a cached Chromium via `CHROME_PATH` (Python Playwright 1.61.0's own Windows fallback can throw); Python `playwright` + `pillow` and WebKit are installed. If reinstalling: `python -m pip install playwright==1.61.0 pillow; python -m playwright install chromium webkit`.
2. To call the vendored script directly: `.agents/skills/site-check/scripts/check.py URL --out DIR --widths 1440,768,390 --browser both --ready "window.__ready === true" --query "" "#/route" "#/route?stop=nantianmen"`. For non-3D pages omit `--ready`. Query values starting with `#/` work with this app's hash router. Inspect `report.json` + `sheet.jpg`; headless `ms_per_frame` is only comparable on the same machine, never phone evidence.
3. `window.__app.renderer` and `window.__ready` come from `src/lib/sceneDiagnostics.ts`. A new scene must call `exposeRenderer(renderer)`, `markSceneReady()` after successful load, and `clearSceneDiagnostics(renderer)` on cleanup. Do not use these hooks for data or logic.
4. `frame-capture` is vendored for deterministic 60 fps recordings after QA (`--ready "window.__ready === true"`).
5. **Known baseline (2026-12-18)**: 3D baseline is green — 26 shots, 0 errors, 0 blank, 0 overflow; Chromium 8.2–8.3 ms/frame; WebKit on this Windows headless is 29–99 ms/frame (confirm on real Safari/macOS). `atlas` and `making` pass. `media` has 6/18 flagged: Chromium reports the mp4 request `net::ERR_ABORTED` although `video.readyState===4, duration===231.28, error===null` (likely benign); WebKit raises a built-in modern-media-controls `Temporal.Duration ... consistent sign` pageerror that reproduces on a bare `<video controls><source ...>` without app JS. Do not remove the video/controls to silence it; triage as a checker/WebKit issue. `html { color-scheme: dark; }` in `styles/base.css` fixed the WebKit white scrollbar strip.

## Scope boundaries

- `threejs-scene` is reference guidance. Its starter pins three r169 and has its own main loop; do **not** copy the starter into this r187 React app wholesale. Use its `references/performance.md`, `lighting.md`, `shaders.md` and `geometry.md` for targeted improvements after measuring.
- `exploded-view` is not wired in: `hongmen-route.glb` has 33 material-bucket meshes (e.g. `mesh_roof_gold`, `mesh_rock`), not 26 per-stop groups, so parts cannot slide apart cleanly. It would need a regrouped/re-authored GLB first. `taishan-panorama.glb` has only 17 named structural nodes. Do not promise an exploded view from the current files.
- Do not add AI-generated asset workflows (`motion-assets`, `alpha-cutout`, `cursor-rig`, `render-reel` defaults) without a content/licence decision. This site has explicit image credits and no runtime network dependency.
- Keep hash routes such as `#/route?stop=nantianmen` working. If a new state needs browser QA, make it addressable by a hash query.

## Attribution

The vendored skills are unmodified MIT content from Moh4696/open-3d-skills at commit abb53d2322de84e18c644c4fb43bbddd2cb6ca7e; see `docs/THIRD_PARTY_SKILLS.md` and `.agents/skills/PROVENANCE.json`.
