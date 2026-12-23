# evidence / pano-w38 — W38 foot-ik（task-155）

> 2026-12-21 · owner foot-ik · world 未改 · 未 git
> 状态：**opt-in / default OFF**（lead 决定：默认切换待独立视觉评审后）；`?footik=1` 可用。文档：`docs/plans/PANORAMA-W38-FOOTIK.md`。

## W49 P1c FINAL 重绑（4997064cd74b8e0d，2026-12-22 18:56）

- **world contentHash `4997064cd74b8e0d`**（W49 P1c FINAL：shengxianfang shell carve → b6 camera 修复）：v2 `e3bb50e0d4cd0036` · v3 `bba552e5321ef8f7` · v4 `01b2e7c389b3f044` · attractions.json `c98e5c6a0d08f964` · **attractionsHash `ad9e1925a84a9366`** · union `0a86a610cf984450` · union manifest `ee401c17de3bd44d` · graph `25ab59c4d474125e` · profile 2ad6f730。
- `footik-e2e.json`：**40/40 PASS ×2**（`generatedAt 2026-12-22T10:56:21.386Z` → `10:58:07.846Z`），`base 4180`，world 文件 sha16 全链绑定 4997；manifestSha16 已与文件 sha 一致（bug 已修）。
- 数字（末轮）：flat 滑移 L 0.008/R 0.006；slope 0.014/0.003；stairs 0.007/0.003、基线穿阶 247帧 −0.211m→0；gongbei 1537.92/−6831.3 grounded、pen 214→4；idle align 0 / lift 0.003·0.0002 / drop 0 / reach 0.993·0.990。
- 期间 W49 P1 d4d26458 / P1b 2933e1e9 两次重绑尝试撞上 world 重烘（stream timeout / boot sha mismatch / land 状态 flake）→ 不作证据；给 e2e 加了 4 处健壮性（idle 帧轮询、gongbei 自适应、jump 落地轮询、walk 启动检测+一次 re-teleport 恢复）。4997 两轮均未触发恢复。
- 摘要：`rebind-w49p1c-4997064c.json`。
## W49 FINAL 重绑（5624209596a5c45c，2026-12-22 09:07）— 暂存 · 待下一 FINAL

- **world contentHash `5624209596a5c45c`**（W49 P0 4 站 site-first 重构）· v2 `c56941296e983ab3` · v3 `f3af2dcadf187844` · v4 `98b60adc36179822` · attractions.json `5d61152187c64a06` · **attractionsHash `d98769c232e3c1de`** · union `4c20004713c364c4` · route-stations `f8edb20ba73d10da` · profile 2ad6f730 · graph 25ab59c4。
- `footik-e2e.json`：**40/40 PASS**（`generatedAt 2026-12-22T01:06:41.983Z`，4180）。
- ⚠️ `world.v4.walkableUnion.manifestSha16` = `66eec7ea7828153b` 是旧值（world-unify 已确认 bug）；实际 union 文件 sha16 = `fe364146292cd96e`。e2e `world` 同时记 `unionManifestSha16`（world 字段, 旧）与 `unionManifestFileSha16`（实测文件 = fe364146）。修复在 W49 P1 WIP（contentHash e9953c3a）→ **勿绑 e995**；等下一 FINAL 再重绑。
- 备注：修 bug 期间一次确认跑（01:08:53Z）落到 WIP e995（40/40）→ 已废弃，报告恢复为 5624 绑定的 01:06:41Z 版。
- 数字：flat 滑移 L 0.007/R 0.006；slope 0.004/0.003；stairs 0.002/0.005、基线穿阶 225帧 −0.196m→0；gongbei 1537.98/−6832.0 grounded、pen 164→0；idle align 0 / lift 0.007·0.004 / drop 0 / reach 0.987·0.984。
- 摘要：`rebind-w49-5624.json`（status: provisional）。
## W47 FINAL 重绑（797d387c5b8c8114，2026-12-21 20:22）

- **world contentHash `797d387c5b8c8114`**（W47 FINAL：LOD0 + lod1/hlod carve、terrain cap 3656）· v2 `c8f479e9d193eb41` · v3 `f5a7a735ba0b19ce` · v4 `52f5e3b2b56c836e` · union `58aed72b75d9fc0d`（manifest `c6870a339dfcc52d`）· graph `25ab59c4d474125e` · attractions.json `14b43e27bb07f958` · **attractionsHash `4c1fafefb2bf40aa`** · route-stations `da8ed2918a92bf00` · profile 2ad6f730。
- `footik-e2e.json` 重跑：**40/40 PASS ×2**（`generatedAt 2026-12-21T12:24:43.024Z` → `12:27:43.046Z`）；`world` 字段文件 sha16 已绑新链。
- 数字（末轮）：flat 滑移 L 0.004/R 0.007；slope 0.006/0.002；stairs 0.004/0.006、基线穿阶 284帧 −0.211m→0；gongbei 1537.98/−6831.5 grounded、pen 213→10；idle align 0 / lift 0.002·−0.001 / drop 0 / reach 0.994·0.991。
- 重绑摘要：`rebind-w47final-797d387c.json`。
## W47 visual carve 重绑（contentHash 仍 4c379caa，attrHash → 3fa3cd7a，2026-12-21 20:02）

- 20 landmark LOD0 carve（13,745 tris）后：**contentHash `4c379caa9a1961fb` 不变**；**attractionsHash `3fa3cd7a9b0cb2f1`**；attractions.json `6f108af7c72d66f8`；v3 `50351566c02bc9f9`；v4 `7d5a3eb95cc974d0`；v2 `6f4e59fe55e79612` 不变；union/graph 不变。
- `footik-e2e.json` 重跑：**40/40 PASS ×2**（`generatedAt 2026-12-21T12:02:47.057Z` → `12:04:01.769Z`）；`world` 字段新增文件 sha16：`worldV2Sha16/worldV3Sha16/worldV4Sha16/attractionsJsonSha16/unionManifestFileSha16`。
- 数字（末轮）：flat 滑移 L 0.003/R 0.004；slope 0.004/0.004；stairs 0.004/0.006、基线穿阶 256帧 −0.203m→0；gongbei 1537.98/−6832.0 grounded、pen 227→2；idle align 0 / lift 0.003·0.0003 / drop 0 / reach 0.992·0.989。
- `rebind-w47-3fa3cd7a.json`。
## FINAL #3 重绑（4c379caa9a1961fb，2026-12-21 18:47）

- **world contentHash `4c379caa9a1961fb`**（W44 hairpin guard：full-061 回退 3 列 ramp；18:39:55 落盘）· union `58aed72b75d9fc0d` · manifest `c6870a339dfcc52d` · graph `25ab59c4d474125e` · profile `2ad6f730da7c47ac` · attrHash `c7eecebed5e8dcd4`。
- `footik-e2e.json`：**40/40 PASS ×2**（`generatedAt 2026-12-21T10:47:41.226Z` → `10:49:11.026Z`），`base http://127.0.0.1:4180`，`world` 字段绑定上述 hash。
- 数字（末轮）：flat 滑移 L 0.006/R 0.008；slope 0.005/0.004；stairs 0.004/0.002、基线穿阶 257帧 −0.202m→0；gongbei 1537.98/−6831.9 grounded、pen 257→6；idle align 0 / lift 0.003·0.0001 / drop 0 / reach 0.992·0.989。
- 首轮 39/40 = `B.idle.enabled` 负载时序 flake（1.2s 只渲染 10 帧；已改轮询到 frames>10），非回归。
- post-FINAL#3 stationSource sync：contentHash 不变；world.v3→`bc01687e642b78be`、attractions.json→`41e6cac48ca26e56`、inventory→`22665e731f415c24`。W38 evidence 只引 contentHash/union/graph/profile/attrHash（均未变），无需改绑。
- 重绑摘要：`rebind-4c379caa.json`；f6e/d381 历史保留。
## 文件

| 文件 | 内容 |
|---|---|
| `footik-e2e.json` | `tests/pano-w38-footik-e2e.mjs` 的完整报告：40/40 PASS ×2 连过（generatedAt 2026-12-21T06:02:40Z / 06:04:35Z），checks + 每场景 metrics + shots |
| `screens/01-default-off-idle.png` | 默认（无 ?footik）站姿 = W38 前；footIK.enabled=false, frames=0 — hotfix 回归 |
| `screens/02-footik-on-idle.png` | `?footik=1` 站姿：与 01 同姿态；toeHeight 0.004、align 0、lift 0.003、drop 0、reach 0.992 |
| `screens/03-flat-walk-footik-on.png` | 平路 s≈6100 走路后停步 |
| `screens/04-slope-walk-footik-on.png` | W33 坡道 s≈1000 (6.6%) |
| `screens/05-stairs-walk-footik-on.png` | W23 u16 台阶 s≈8554.5→8562 |
| `screens/06-run-footik-on.png` | run tier（stateWeight 0.8） |
| `screens/07-gongbei-top-footik-on.png` | W32 拱北石爬顶后站定（1537.98 / −6832.0） |
| `hotfix/default-off-standing.png` | URGENT hotfix 时默认 OFF 站姿截图（sha16 7E2CAC880AF19CCC） |
| `hotfix/default-off-info.json` | `{enabled:false, frames:0, cameraMode:'third', avatar:'Idle'}` |
| `hotfix/idle-flat-footik-on.png` | 根因修复后 `?footik=1` 站姿截图（sha16 2AEA998B504ADCF9） |
| `w38-hashes.json` | 源文件 / 测试 / 证据 / 截图 sha256(16) + bytes |
| `backup-manifest.json` | `.tmp-w38-backup/` 回退备份 manifest（改动前 4 文件 sha256） |
| `hotfix/root-cause.md` | URGENT hotfix 根因 + 修复摘要 |

## 关键结果（e2e 40/40 PASS）

- **默认 OFF 回归**：无 `?footik` → `enabled=false, frames=0`，idle 站姿 = 改前（`screens/01`）。
- **idle（`?footik=1`）**：both stance / weight 1 / toeHeight 0.004 m / alignDeg 0 / appliedLift 0.003·0.0001 / pelvisDrop 0 / reach 0.9923·0.9892（腿直，站姿不变）。
- **flat s=6100**：IK stance 漂移 0.006/0.005 m vs 动画基线 0.036–0.166 / 0.023–0.270；settled/swing 穿地 0；drop ≤0.09。
- **slope s=1000 (6.6%)**：漂移 0.003/0.004 m vs 基线 0.037–0.174 / 0.032–0.468；穿地 0。
- **stairs s=8554.5 (w23-u16, 324 阶)**：漂移 0.004/0.005 m vs 基线 0.059–0.161 / 0.016–0.265；**基线穿阶 301 帧 / 最深 −0.212 m / 累计 28.8 m → IK 后 0 帧**（2 cm 容差）；groundKind=stair 100%。
- **run**：stateWeight 0.8、无穿地、0 fall。
- **jump**：92 airborne 帧 stateWeight=0（IK 关），落地回 idle/grounded。
- **gongbei**：brisk 爬到 1537.98/−6832.0，endGrounded=1，0 fall；ramp 帧 1025；穿地 321→3 帧。
- **toggle**：footIKSetEnabled(false) → frames 冻结；true → 恢复。
- **回归**：W32 gongbei e2e 9/9；W23 stairs e2e 57/57（静默窗重跑）；`footIK.test.mjs` 13/13；avatarWiring 5/5。

## 复跑
```
node tests/pano-w38-footik-e2e.mjs     # → footik-e2e.json （40/40）
node --experimental-strip-types --test tests/unit/footIK.test.mjs
node tests/pano-w32-gongbei-climb-e2e.mjs
node tests/pano-w23-stairs-route-e2e.mjs
```

注：并发 agent 写 src → Vite HMR full reload 会打断 e2e（`window.__openworld undefined`）。跑 e2e 需要 1–2 分钟安静窗。
