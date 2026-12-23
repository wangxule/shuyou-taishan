# W38 URGENT hotfix — root cause (2026-12-21)

## Symptom
Default-on W38 foot IK after the first wiring: standing avatar legs bent / pulled up (looked like a jump).

## Root cause (Babylon 9 API)
`Quaternion.invert()` in Babylon 9 **returns a new quaternion and does NOT mutate** (`invertInPlace()` mutates).
First version did:
```ts
const inv = q.clone(); inv.invert(); // inv === q  (return value dropped)
local = inv.multiply(qWorld)          // = pq * qWorld, should be pq^-1 * qWorld
```
Two places affected:
1. `applyWorldQuat()` — thigh/calf world rotations wrong (leg bent up ~0.59 m knee error);
2. sole-normal calibration — `soleLocal = qFoot * up` instead of `qFoot^-1 * up` → sole normal off by 38° → alignment capped at 38° → left toe lifted 0.44 m, reach clamped.

## Fix
Use the return value: `const inv = pq.invert()` (and `qFoot.invert()` for calibration).
After fix, `?footik=1` idle at 岱庙: alignDeg 0.00, appliedLift 0.003/−0.0002, toeHeight 0.004, pelvisDrop 0, weight 1 → identical standing pose (`screens/02-footik-on-idle.png`).

## Hotfix switch
- `app.ts` `footIKEnabled = false` by default; only `?footik=1|true|on` enables (also `?footik=0` explicit off).
- `loadAvatarVisual()` without explicit `footIK` option = off.
- Runtime: `window.__openworld.footIKSetEnabled(false|true)`.
- Default-off screenshot: `default-off-standing.png` sha16 7E2CAC880AF19CCC; after-fix footik-on idle: `../screens/02-footik-on-idle.png` (sha16 430E131F8A339D9A).

## Secondary findings fixed while verifying standing/walk
- stance latch must use rel height `toe.y − state.y` (not `toe.y − groundY`): stair tread tops made 91 mm swing height look like stance → anchor dragged 0.9 m.
- per-foot corridor s hint (planted foot trails player lastS ≤ ~0.5 m).
- foot-normal alignment only for terrain tilt >8° (flat forced alignment fought toe-off → drop 0.18).
- idle→walk: suppress stance until first swing (stale standing anchor swallowed first step).
- maxPelvisDrop 0.09, stanceExit 0.045.
- stair anchor raise: anchored toe on a riser boundary -> nearest s flips to the higher tread -> raise anchor.y to it (only upward).
- reach-clamp release: after capped drop, reachRatio > margin+0.02 (real over-reach from a low-fps stride) -> release stance + zero weight instead of dragging the foot 10-25 cm (one flaky 0.25 m slip came from this).
- penetration checks decoupled from drift checks in e2e (`bothFit` = penetration only).
