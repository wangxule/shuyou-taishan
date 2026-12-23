# evidence/pano-w48 — W48 W46 merged 全量接入 + ?merged=1 独立预览入口

> **W49 rebind（2026-12-22 09:00）**：world FINAL **5624209596a5c45c** → merged preview **357eb370b05eadd3**（66/66、4,320,597 tris、assets 507,678,392B）。下方正文的 797d / 7ebc / 4,313,466 等数字是 W48 首版时点快照。
> ⚠️ 09:02:45 default world 又变 **e9953c3ad1f1eed3**（W49 P1 channel WIP）→ preview 357eb 现与 default 不一致；09:07 validator FAIL 12（见 `preview-validation-e995-wip.json`）。等 P1 冻结后再 rebuild merged preview。
> ✅ 已由 **W49 P1c FINAL（4997064c → 31c134cb）** 取代（见文末 P1c 节）；以上 09:00 段为历史。


> 2026-12-22 · task-165 · owner world-unify · W46 owner world-merge-study · app seam pano-p1-runtime
> 默认 world 不动（797d387c5b8c8114）；merged preview = **7ebc504f8f600977** · preview URL: `http://127.0.0.1:4180/?merged=1&quality=standard`
> 文档：`docs/plans/PANORAMA-W48-MERGED-PREVIEW.md`

## 结果摘要

| 项 | 值 |
|---|---|
| default world | contentHash **797d387c5b8c8114**（v2 c8f479e9 · v3 f5a7a735 · v4 52f5e3b2），**未动** |
| merged preview world | contentHash **7ebc504f8f600977**（v2 558,025B · v3 934,143B · v4 934,143B） |
| 资产 public/data/merged | 66 `.merged.gltf` (1,732,194B) + 66 `.merged.bin` (342,009,568B) + 430 shared textures (153,391,861B) + manifest 21,665B = **497,155,288B** |
| merged visual | 66/66 full cells；4,313,466 tris；1,732,194 visual bytes（.gltf record bytes）；collision/nav/gameplay/audio/hlod == default 逐 cell 相等 |
| structural validator | `preview-validation.json` → **pass=true**（66/66、asset bytes/sha、cell/contentHash、非visual层全等、default sha 不变） |
| ?merged=1 e2e | `e2e-merged-url.json`：4 sites 全过；mergedStations 26；loadedVisual=[]；loadedCollision 保留；0 errors；walk 54 grounded/0 fall/0 stuck |
| 截图 parity | vs baseline（固定 time 10:00 + clear）：meanAbs **0.1 / 0.23 / 0.0 / 0.0**；>8 像素 0.44% / 0.68% / 0% / 0% |
| 默认入口 | `default-vs-merged.json`：无参数 → worldHash 797d · mergedStations 0 · 正常标题；?merged=1 → 7ebc… · 26 · 「融合世界预览」 |

## e2e 4 站（?merged=1 URL）

| site | enTri merged | baseline | delta | loadMs | loadedVisual | loadedCollision | walk |
|---|---:|---:|---:|---:|---|---|---|
| 1892.6 | 605,865 | 489,720 | **+116,145** (+23.7%) | 9,613 | [] | guandimiao,hongmengong,yitianmen | 54 grounded / 0 fall / 0 stuck |
| 3153.4 | 435,405 | 435,405 | 0 | 7,941 | [] | doumugong | 同上 |
| 3656.7 | 559,487 | 559,487 | 0 | 10,767 | [] | jingshiyu | 同上 |
| 9168.2 | 639,553 | 583,214 | **+56,339** (+9.7%) | 13,025 | [] | bixiaci,tangmoya | 同上 |

enTri 升高的原因（quality-first 的预期代价）：merged chunk = cell 内全部 landmark **LOD0** 常驻，不再按距离用 LOD1。
- 1892.6：full-008 merged 含 guandimiao LOD0（117,954 tris）；baseline siteStream 在 215m 外只载 ~2.2k LOD1 → +116,145。
- 9168.2：full-063 merged 含 wuyueduzun+yuhuangding LOD0（前方站）→ +56,339。
- 3153.4 / 3656.7：本窗内站点 baseline 也是 LOD0 → 完全一致。
- 截图上（同机位）4 站 pixel 一致 → 多出的 tris 不在视野内。

## 文件

| 文件 | 说明 |
|---|---|
| `preview-validation.json` | W48 structural validator 输出（pass） |
| `e2e-merged-url.json` | `?merged=1` URL 4 站 e2e（boot + sites + walk + enTri baseline 对比） |
| `e2e-route-intercept.json` | pre-seam 验证（route 拦截 merged world，结果同 URL e2e） |
| `default-vs-merged.json` | 默认 vs merged worldHash/title/mergedStations |
| `merged-preview-e2e.json` | world-unify 终版 ?merged=1 e2e 17/17：按 cell 等 visualLoaded 后截图+walk（4.5–6.2s），default 入口 797d |
| `shots/w48url-*.png` | ?merged=1 4 站截图（固定 time 10:00 / clear） |
| `shots/w48-*.png` | route-intercept 版截图（1892.6/3153.4/3656.7） |
| `shots/w48-merged-*.png` | world-unify/p1 的截图（共享） |
| `scripts/` | w48-build-preview-worlds.mjs · validate-w48-merged-preview.mjs · probe-w48-url.mjs · probe-w48-preview.mjs · probe-w48-default-vs-merged.mjs · diff-url-vs-baseline.py |

## 复现

```powershell
# 1) build preview worlds (from default 797d + evidence/pano-w46/integration/merged-records.json)
node scripts\w48-build-preview-worlds.mjs
# 2) structural validator
node scripts\validate-w48-merged-preview.mjs
# 3) URL e2e (dev 4180 running)
node .tmp\pano-w48\probe-w48-url.mjs 1892.6,3153.4,3656.7,9168.2
```

## 注意 / 局限

- **preview-only**：不改默认 world.*、不重绑 nav/derived/world-src；`validate-world` 因 derived 仍绑 797d 的失败已接受（world-unify 确认）。
- collision 仍用 union（与 default 同一份）；**collider=visual 未做**（W46 已证 raw 有 void）。
- terrain / cityStreet / streetC / 古松 / interiors 未并入 merged（走默认 world-base / 原 runtime）。
- 无 LOD1/HLOD for landmarks（merged 常驻 LOD0）→ enTri 在 1892.6/9168.2 上升。
- 加载：外链 430 共享贴图（每 chunk 最多 166 张 / 75.7MB）→ 首次 teleport 6–13s（本次）；高负载时曾 22s；routeRuntime 已把 merged route 的 layerTimeoutMs 抬到 180s（p1）。
- PWA 不更新此预览入口；不 commit。

## W49 rebind（2026-12-22 09:00）

- world FINAL **5624209596a5c45c**（v2 c56941296e983ab3 · v3 f3af2dcadf187844 · v4 98b60adc36179822 · attrHash d98769c232e3c1de · union 4c20004713c364c4）→ merged preview **357eb370b05eadd3**（preview worlds：v2 558,142B · v3 934,218B · v4 934,218B）。
- 重建后 assets：gltf 66=1,753,668B · bin 66=352,516,528B · textures 430=153,391,861B · manifest 16,335B → **507,678,392B**（4,320,597 tris）。manifest.totals 已按实际值修正（build-time 2,971,910 存 buildTimeTotals）；meta attrHash 改 d98769c2。
- 验证：`preview-validation-w49-5624.json`（09:00 PASS）· `merged-preview-e2e.json` 26/26（world-unify）· 我的 `e2e-merged-url-w49.json`：4 站 0 errors、walk 全过；enTri 1892.6 605,865 · 3153.4 **437,484**（W48 435,405；doumugong 移位后变）· 3656.7 559,487 · 9168.2 **643,583**（W48 639,553；bixiaci 变）；boot 55s / teleport 38–119s（本轮机器忙，非性能结论）。
- ⚠️ 09:02:45 default → **e9953c3ad1f1eed3**（W49 P1 channel WIP）→ preview 357eb 与 default 不一致：09:07 validator FAIL 12（`preview-validation-e995-wip.json`：walkableUnion top-level + street/stairs routes differ）。等 P1 freeze 后 rebuild。
- W49 截图：`shots/w49url-{1892.6,3153.4,3656.7,9168.2}.png`。
 
- **W49 P1 FINAL（01:36Z）**：default world → **d4d2645805275576**；merged preview → **06ffb8cc48ec7997**（4,327,281 tris；assets 523,170,662 B）；`preview-validation.json` PASS · `merged-preview-e2e.json` 26/26。上文 §8 的 5624 / 357eb 为 P0 FINAL 时点快照。
- **W49 P1b FINAL（02:05Z）**：default world → **2933e1e9751910ba**；merged preview → **c6a6aaf899af0ae1**；`preview-validation.json` PASS · `merged-preview-e2e.json` 26/26 · W37 static 182/182 · W37 e2e 180/180 · W31 88/88 · W32 9/9 · W26 conflicts 0。P1a 的 d4d26458 / 06ffb8cc 为历史快照。
 - **W49 P1c FINAL（10:40Z）**：default world → **4997064cd74b8e0d**；merged preview → **31c134cb4cda8e5c**；`preview-validation.json` PASS · `merged-preview-e2e.json` 26/26 · W37 static 182/182 · W37 e2e 180/180 · W31 88/88 · W32 9/9 · W26 conflicts 0 · spatial 22/22 · W44 6/6。P1b 的 2933e1e9 / c6a6aaf8 为历史快照。

## W49 P1c FINAL · world-merge-study 复验（18:45）

- world **4997064cd74b8e0d**（v2 e3bb50e0d4cd0036 · v3 bba552e5321ef8f7 · v4 01b2e7c389b3f044 · attrHash ad9e1925a84a9366 · union 0a86a610cf984450 · shoulder 98875979d807b60b · routeStations aa92bee9366293cc · interiors 2d000395）→ merged preview **31c134cb4cda8e5c**（v2.merged 8ee776edba49b898 · v4.merged bbc7795b1ccb6be5）。preview worlds：v2 558,274B · v3 934,183B · v4 934,183B。
- assets：gltf 66=1,827,148B · bin 66=367,929,952B · textures 430=153,391,861B · manifest 16,535B → **523,165,496B**（4,327,281 tris）。
- validator 重跑 **PASS**（`preview-validation.json`：defaultShas v2/v3/v4 对、topDiff []、pass=true）；world-unify `merged-preview-e2e.json` 26/26 PASS。
- 我的 `?merged=1` 4 站 URL e2e（`e2e-merged-url-w49p1c.json`）：0 errors、mergedStations 26、loadedVisual []、loadedCollision 保留、walk 全 54 grounded/0 fall/0 stuck；enTri **606,216**（1892.6）· **437,484**（3153.4）· **559,506**（3656.7）· **645,170**（9168.2）；boot 55s / teleport 77–96s（本轮机器忙，非性能结论）。
- 默认入口未变（`default-vs-merged-w49p1c.json`）：无参数 → worldHash 4997064c · mergedStations 0 · 正常标题；?merged=1 → 31c134cb · 26 · 「融合世界预览」。
- 截图：`shots/w49p1c-url-{1892.6,3153.4,3656.7,9168.2}.png`。
