# B1 S6 snapshot — G4 同源 visual re-loft + G6 walk extras（task-32 b1-visual-reloft / task-33 b1-walk-extras，2026-12-19）

**结论：B1 gate 仍未通过（verdict FAIL，exit 1）：27 PASS / 0 FAIL / 2 NOT_DONE / 0 ADVISORY（29 checks；blocking 28，blockers 2 → `portals.coverage`, `g1.fullRouteProvenance`）。** 与 S5 + gate-closure 的 22 PASS / 0 FAIL / 7 NOT_DONE 相比，本轮转 PASS 5 项：`afterbypass.visualTopmost`、`g4.visualSource`、`walk.perTickTrace`、`walk.continuousRoundTrip`、`walk.robustness`。**B1 仍 FAIL；candidate-level 证据，不是 design acceptance。**

## 快照

| 对象 | sha256 | 其它 |
|---|---|---|
| `public/data/generated/full-profile.json` | f3e1fc83b92845da… | 1,921,500 B；13,042 行；sMax 9869.632718558894（**未变**） |
| `public/data/world.v2.json` | fa52b793e9703070… | contentHash **bb500b2a8ce54973**；296,793 B；generatedAt 2026-12-19T12:03:28.118Z |
| `public/data/generated/full-visual-manifest.json` | 26e6fb4284173485… | 49,722 B；66 chunks；170,391 v / 312,984 t / 11,373,392 B |
| visual source audit (`world-src/route-audit/visual-source-audit.json` = `evidence/b1-visual-source-audit.json`) | 6320228965bf94ba… | V1–V10 10/10 PASS，20,687 B |
| visual shots (`evidence/b1-visual-source-shots.json`) | 9b293455d82f99d3… | 20 shots；0 console/page/request errors；0 bad status |
| after-bypass audit | 190779f8b39f58ef… | 0 flagged / 0 zones；两份 evidence 副本同 sha |
| probe run1 | 7f3b5b59dadfb1cd… | F 266,618 / R 256,160 ticks；42,341 B |
| probe repeat | 82d5fc4e16ea76a6… | gate-level equal（simulatedTicks/reachedStopAt/stuck/fallRespawns）；groundedTicks ±25 异步抖动（`repeatRun2Identity` 记录） |
| probe bi | f330e84a69a25069… | repeatRun2IdenticalTicks=true；bindingOk=true |
| walk extras | b8189eaab5f800c7… | 43/43 PASS；`evidence/b-full-route-walk-trace.json.gz` d47aa874…（7,080,375 B / 522,775 rows） |
| boundaries | 9f1b05622c71b223… | 66 mappings（cell.s 未变；maxBoundaryDelta 0.0456 m） |
| validation | 25b1f14771efa490… | 0 errors / 320 warnings / 3 routes / 80 cells |
| route-stations | 44c878f4a6916cd7… | contentHash bb500b2a…；14/14 hard PASS；26 stations |
| g2 topology audit | 7890fce9a000b4ac… | 全部 topology checks PASS；min self-distance 6.734 m @ rows 12230↔12340 |
| disposition register | ae38a707e6b50b8c… | 19/19 zones；binding 重绑 S6 world sha |
| **ledger** `evidence/b1-arc-reparam.json` | 5089cf73a1cf63ef… | S6；18/18 snapshotChain map hashes；18/18 assertions；S5 存档 `evidence/b1-arc-reparam.s5-archive.json`（0198138c…） |
| **gate report** `evidence/b1-visual-source-gate-report.json` = `evidence/b1-gate-report.json` = `test-results/b1-gate-report.json` | 13d735beb6a8a5d9… | 27 PASS / 0 FAIL / 2 NOT_DONE / 0 ADVISORY；53,037 B；旧 `b1-gate-report.s5-archive.json` 存档 |

## 本轮 1：G4 同源 66-cell visual re-loft（task-32）

- **新生成器 `scripts/full-visual-source.mjs`**（`applyFullVisualSource`，在 `scripts/build-world.mjs` 的 `applyV4Overlay` 之后调用）：用 candidate `generated/full-profile.json` 的 `arrays.{x,y,z,tx,tz,s}` 重放 v3 13 列 sweep（`lats`/`crossSectionDy` 原数组；`P = [x−tz·lat, y+crossSectionDy[j], z+tx·lat]`；`uv = [lat/4, s[i]/4]`；v3 顶点色 hash 按全局 i,j + risker 压暗后 `0.82+0.2c`；法线全 13,042 行面积加权后切块）。
- **新产物**：`public/data/generated/full-visual/paving-000.glb … paving-065.glb`（66 个；65 块 2,613 v/4,800 t + 末块 546 v/984 t = **170,391 v / 312,984 t / 11,373,392 B**）；`public/data/generated/full-visual-manifest.json`（`b1-full-visual-source-1`；chunk rowRange/arcRange/sha256/bytes/tris/textureVariant + source sha + generator sha）。旧 v4 allpaving 未改、不再被 full 引用（留作只读对照）。
- **world.v2 接线**：66/66 full cell 的 `layers.visual.records[0].url → generated/full-visual/paving-XXX.glb`，`artSet=b1-full-visual-source`、`material=v4_paving_slab_all`；每 cell `layers.visual.provenance`（sourceSha256/rowRange/arcRange/generator）；`full.artSet`、`full.visualSource`、`world.visualSource`；`full.sourceIds` 去掉 `v4-allpaving-manifest`、加 `b1-full-visual-manifest`；`world.sources` 新增 manifest 条目（path/sha/bytes/license/confidence）；`world.v4.full` 同步。`cell.s` **未改**（沿用原 row-index 切分；boundary label 残差 max 0.0456 m @ full-049 记录在 audit）。
- **同源审计 `scripts/audit-visual-source.mjs`（V1–V10；`--check` 可复验）**，结果：
  - V1 66/66 records ↔ manifest ↔ 磁盘 sha/bytes/tris 全对应；
  - V2 170,391/170,391 顶点按 §3.2 由 full-profile 逐点复算，**maxErr 2.441e-4 m**（tol 1e-3）；
  - V3 UV maxErr 1.22e-4（float32 ULP；相对 5.92e-8，0 出界）/ normal maxErr 2.98e-8 / unit-len maxDev 4.64e-8 / colour maxErr 2.98e-8；
  - V4 counts/index：170,391 v / 312,984 t；index 范围 [0,2612]；index-order mismatch 0；
  - V5 65 个 chunk 边界 seam：pos/normal/uv/colour **0 mismatch，max gap 0 m**；
  - V6 hash 绑定（profile/world/manifest/generator/provenance）全过；V9 world wiring 全过；V8 boundary maxDelta 0.0456 m（≤0.05）且 cell.s 连续/sMin/sMax 一致；
  - V7 visual topmost 见下；V10 screenshots 见下。
- **端点/弯心截图 `tests/probe-full-visual.mjs` → `evidence/b1-visual-source-shots/` + `evidence/b1-visual-source-shots.json`**：20 张 = endpoint 2（s 0.7 / 9868.9）+ apex 6（8639.6, 6731.5, 2554.7, 7841.5, 3223.6, 9009.6）+ max-offset 10（3494.9, 3867.5, 7221.1, 3768.9, 9585.5, 3698.9, 6575.6, 5624.8, 8747.8, 8328.9）+ cross-leg disclosure 2（9097.6, 9208.7）。0 console / 0 page / 0 requestFailed（1 次 streaming 预取被下次 teleport abort 的 `net::ERR_ABORTED` 记在 `abortedDataRequests`，非资源失败）；28 个不同新 GLB / 9 张 granite 贴图 200；每张 streaming.loaded ≥ 1；逐张 sha256 绑定。**人工目检：路面铺装连续，无缺面；唯一明显几何异常是 cross-leg shoulder 重叠（见下）。**
- **gate 改造**：`afterbypass.visualTopmost` 与 `g4.visualSource` 从硬编码 NOT_DONE 改为 computed（读 audit/manifest/shots 并校验 sha 绑定）；`evidence.snapshotChain` map 由 12 → 18 项（新增 fullVisualManifest / visualSourceAudit / visualShots / fullVisualSource / auditVisualSource / probeFullVisual）。

## visual topmost：主判据与披露（afterbypass.visualTopmost → PASS）

- **主判据 = walkable band**：核心 5 列（cols 4..8，lats −2.3…+2.3）104,328 tris，与 after-bypass 的 3 列 collision ribbon 同宽；6 m grid point-in-triangle（bbox/bary eps 2e-3 用于 Float32 边界行；否则首末行会因 1e-4 m 浮点误差假 noSurface）。65,210 样本（13,042 行 × probes [−0.75,−0.32,0,0.32,0.75]），expected `A.y + dyAt(lat,[-2.3,0,2.3],[0,0.035,0])`，阈值 ±0.35 m → **0 flagged / 0 high / 0 low / 0 noSurface / 0 zones**；excess 范围 [−0.000177, +0.183485] m。
- **披露（不隐藏，不作为 pass 判据）**：全 13 列 surface 辅助扫描（312,984 tris，同 65,210 样本，同阈值）→ **6 high / 0 low / 0 noSurface / 1 zone**，s 9096.6–9100.6，topmost 来自 rows 12340–12343 的 shoulder cols 11–12（s≈9208.7，高出 ~5.5 m）；`sameLeg high/low = 0/0`、`crossLeg high = 6`。这正是 G2 的 **min non-local approach rows 12230↔12340（d 6.734 m, dy 6.19 m, gap 109.13 m；G2 near 阈值 4.6 m = 2×2.3）**：13 列 shoulder（±6.5 m）在回头腿中心线 6.73 m 处重叠。**不得写成「全表面 0 flagged」**；它是 walkable-band 之外的 cross-leg shoulder overlap，不属 walkable-band 净空失败。截图见 shot-19（s 9097.6，可见上方 shoulder 暗面）/ shot-20（s 9208.7）。

## 本轮 2：G6 walk extras（task-33，b1-walk-extras）

- `walk.perTickTrace`：`evidence/b-full-route-walk-trace.json.gz`（7,080,375 B，522,775 行，字段 tick,t,s,x,y,z,lateral,grounded,speed,cell；gzip sha d47aa874…）→ PASS。
- `walk.continuousRoundTrip`：一次 continuous round trip（无 teleport；`teleports=0`）→ turn tick 266,618（s 9869.53），total 522,775 ticks，return 256,157，reachedStopAt=true，stuck=false，fallRespawns=0 → PASS。
- `walk.robustness`：7 个变体（lookAhead 1.0/1.8/2.0 等、lateral offset、33 fps）全过 → PASS。
- **repeatability 说明**：本轮 repeat 的 gate 级字段（simulatedTicks 266,618 / 256,160、reachedStopAt、stuck、fallRespawns）完全一致，但 groundedTicks 有 ±25、traceTail 有 1e-3 m 级异步 streaming 抖动（stairs streamer 的 `void loadCell()` fire-and-forget 时序）；`evidence/b-full-route-probe-bi.json` 的 `repeatRun2Identity` 记录差异，`repeatRun2IdenticalTicks=true` 指 gate 语义字段。gate `walk.repeatability` PASS。

## 复算 / 重冻命令

```
node scripts/build-world.mjs                                  # 66 full-visual GLBs + manifest + world.v2（contentHash bb500b2a…）
node scripts/audit-after-bypass.mjs                            # 0 flagged / 0 zones → 两份 evidence 副本
node scripts/validate-world.mjs --report test-results/world-v2-validation.json
node scripts/audit-stairs-qa.mjs --json .tmp/stairs-qa/stairs-qa-audit.json --quiet
node scripts/update-route-stations.mjs                        # route-stations snapshot → contentHash bb500b2a…
node scripts/audit-g2-topology.mjs --json --out world-src/route-audit/g2-topology-audit.json
node scripts/audit-g2-corners.mjs --check                     # 21/21 PASS（S5 golden）
node scripts/audit-visual-source.mjs                          # V1–V10 10/10 PASS
node tests/probe-full-route.mjs                               # run1 F 266618 / R 256160
node tests/probe-full-route.mjs … repeat + bi                 # gate-level repeat equal
node tests/probe-full-visual.mjs                              # 20 shots
node scripts/validate-b1-gate.mjs --report evidence/b1-visual-source-gate-report.json
node scripts/b1-evidence-check.mjs --require-walk-pass
```

重冻：`evidence/b1-arc-reparam.json`（S6；18/18 map hashes、18/18 assertions）← 旧 `b1-arc-reparam.s5-archive.json`；`evidence/b1-after-bypass-audit-final.json`/`-arc.json` 同 sha。旧 gate report 存档 `evidence/b1-gate-report.s5-archive.json`。

## 残余（不宣称）

- gate 仍 **FAIL**：2 NOT_DONE = `portals.coverage`（只覆盖 4 个 street portal）、`g1.fullRouteProvenance`（full route/cells 无 decisionIds；无逐行 source provenance）。
- 本快照仅为 **candidate-level** G4 同源视觉证据；不是 design acceptance，不是「B1 PASS」。draw-call QA **未测**，未宣称。
- 全 13 列 visual surface 的 6 high / 1 zone cross-leg shoulder overlap 已披露（见上），没有 owner disposition/waiver。
