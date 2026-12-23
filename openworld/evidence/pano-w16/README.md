# evidence/pano-w16 — W16 主线十八盘 man18 视觉回归

task-125 · 2026-12-20 · owner pano-stair-research · 无 gate / 无 git。
起点（W8 后）：world.v2 contentHash `e18aeadfd14da843`；full-profile sha16 `2d09eb0687e58b28`。
终态：world.v2 contentHash **`7e4c5242ed684f3a`**；world.v2 sha16 `c214814abe65aaa7`；world.v3 sha16 `3f433e44caf83de0`；full-profile 未变。

## 文件
- `before/` — W16 前 full 十八盘 = paving（before-s7960/8140/8300/8450.png + before-probe.json）
- `after/` — W16 后 man18-arc（after-s7915/7960/8140/8300/8450/8520/8535.png，由 e2e 写入）
- `before-after-s7960/8140/8300/8450.png`、`before-after-montage.png` — 同机位对比
- `w16-stairs-visual-audit.json` — 静态审计（18/18 PASS）: arc mapping、旧 man18 mismatch、17 chunk→cell、trim、未动字段
- `w16-stairs-visual-apply.json` — 阶段 1 视觉 patch 记录（intermediate contentHash 0fec；postDerivedSync → 7e4c）
- `w16-derived-sync.json` — derived 同步链（nav manifest / route-stations / pwa-chapters / panorama）与最终 hash / 验证
- `w16-geometry-spot.json` — 几何对位 spot check
- `pano-w16-stairs-visual-e2e.json` — 运行时 e2e 28/28 PASS
- `baseline.json` / `baseline-world.v2.json` / `baseline-world.v3.json` — W16 前快照（回滚用）
- 主文档：`docs/plans/PANORAMA-W16-STAIRS-VISUAL.md`
- 脚本：`scripts/build-w16-man18-arc.mjs` · `scripts/w16-stairs-visual.mjs` · `scripts/w16-sync-derived.mjs` · `scripts/audit-w16-stairs-visual.mjs` · `tests/pano-w16-stairs-visual-e2e.mjs`

## 复跑顺序（world 从 baseline 重建时）
```
node scripts/build-w16-man18-arc.mjs            # 17 man18arc GLB + manifest
node scripts/w16-stairs-visual.mjs --write      # 2 paving trims + patch world.v2/v3 (visual/budget)
node scripts/w16-sync-derived.mjs               # nav manifest sources.world + routing manifest sha + contentHash
node scripts/update-route-stations.mjs          # snapshot + B1-stations.md AUTO
node scripts/pwa-chapters.mjs                   # pwa-chapters.json
# panorama 绑定（attractions.json inputs / landmark-inventory canonical.stationSourceSha256 / world.v3.panorama.*）见 w16-derived-sync.json D4
node scripts/audit-w16-stairs-visual.mjs
OPENWORLD_URL=http://127.0.0.1:4180 node tests/pano-w16-stairs-visual-e2e.mjs
```

注：`w16-stairs-visual.mjs --write` 以 current world.v2 为 input；从 baseline 跑要先恢复 baseline-world.v2/v3。