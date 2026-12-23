# world-src/spatial — world v4 spatial root (W31)

world v4 以 `spatial-graph.json` 为根：**80 chunks = 80 route cells**，每 chunk 一份 combined walkable collider。

## 文件

- `spatial-graph.json` — 生成物（`scripts/build-spatial-graph.mjs`）：axis/stations/edges + 80 chunks + surfaces + placements + portals(14) + views(52) + ambient + gameplay。
- `patches/` — 外部 owner 投放的 add-only patch（W31 在重烘时读取，不改 patch 本体）：
  - `w32-gongbei-climb.json` — collider-proxy-v1 add-only doc（riguanfeng → full-065）：`w32:gongbei:rock:trimesh` 9452v/4381 tris（anchor carve 后）、`w32:gongbei:climb-ramp:trimesh` 28v/26 tris。schemaVersion=collider-proxy-v1，routeId=`landmark:riguanfeng`。
  - `w33-slope.json` — full-profile y 重坡 data patch（987 rows；s 694.126–1677.313）。**已由 W33 owner 在 W31 窗口 apply 到 `public/data/generated/full-profile.json`**（现 sha 2ad6f730da7c47ac）；不再由 union builder 读。
  - `w33-slope-visual/` — W33 视觉 staged（6 GLB + manifest + patch）；已 apply 到 public/data/generated/full-visual-w33 与 world cells full-003..008。
- `patches/` 里的东西是输入；spatial-graph 是输出。改输入 → 重跑 union/graph/v4/validator（见下）。

## 重烘顺序（必须整链）

```powershell
node scripts/build-walkable-union.mjs       # public/data/spatial/{walkable-union.json,union/*.json}
node scripts/build-spatial-graph.mjs        # world-src/spatial/spatial-graph.json (bounds 等来自 union)
node scripts/build-world-v4.mjs --project   # world.v4 + world.v2/v3 mirrors（新 contentHash）
node scripts/validate-spatial-assembly.mjs  # 21 checks
node scripts/audit-w31-source-coverage.mjs
# 再跑 tests/pano-w31-spatial-assembly-e2e.mjs（默认 union 模式）
```

改 union 后必须先重跑 graph→world-v4，否则 world.v4 的 collision record bytes/sha 与 union doc 不一致（streamer 会报 `collision record bytes mismatch`）。

## 归属规则摘要

- full 66：route 自家 doc + terrain/landmark trimesh 按三角 centroid nearest-full-s 分区；box/cylinder/convex 按 bbox s-span（大件跨 chunk 复制到每个覆盖 chunk）；extra ramp 按 rows.s 切片（±1.2 overlap）；city-street/street-C mainline 同规则；W32 patch → full-065。
- street 3：street 自家 route collision + street-C mainline（street-axis 归属）；不含 full 对齐 terrain/landmark（会把 street guide 抬 0.65–1.12 m → autopilot stall）。
- stairs 11：stairs 自家 route collision + terrain/landmark 按 stairs-axis（corridor/profile.json）。
- 排除：`landmark-boundary-wall`（1378，W25 retired）、stairs guardrail 不回灌 full、collision-candidate 不读。
- portal masks：4 street portals（street 域）+ 10 W27 gate corridor；union builder 有 mask cut（最终 0 tris cut，blocked=0）。

## 冻结 hash

- union contentHash `790d038a56d15c2f` · spatial-graph sha16 `da108afb87026914` · world contentHash `b377130bda375cf6`。
- 详细设计见 `docs/plans/PANORAMA-W31-WORLD-V4.md`。
