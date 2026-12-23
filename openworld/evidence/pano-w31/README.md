# evidence/pano-w31 — W31 world v4 union 验收证据

W31 freeze: world contentHash `b377130bda375cf6`。

**当前最终（W39 layer-completion 后，13:31）：world contentHash `4b4daf39ae2ba9f6`**（v2 sha `995c82b8…` 692,551B / v3 sha `85e15d7e…` 1,166,319B / v4 sha `1f4359bf…` 1,166,319B）；W31 union `790d038a56d15c2f` · spatial-graph `da108afb87026914` · profile `2ad6f730da7c47ac` **未变**。W31 validator 21/21 与 e2e 87/87 已在 4b4daf39 上复跑 PASS，e2e evidence worldContentHash=4b4daf39。

| 文件 | 内容 |
|---|---|
| `spatial-assembly.json` | spatialAssembly validator：**PASS 21/21**（static；结构/anchor/ground/terrain/seam/portal/overlap） |
| `pano-w31-spatial-assembly-e2e.json` | 浏览器 e2e（默认 union 模式）：**PASS 87/87**（80/80 cells walk、24 random lateral、66 roundtrip、69 corner、20 gate） |
| `union-build.json` | build-walkable-union 报告：80 chunks、2,753 proxies、503,725 tris、18,393,186 B、contentHash 790d038a… |
| `spatial-graph-build.json` | spatial graph 生成报告（sha16 da108afb…） |
| `world-v4-build.json` | world.v4 / projection 报告（contentHash b377130b…） |
| `source-audit.json` | 旧源清点（route 80 / terrain 15 / landmark 26 / city 4 / streetC 4；boundary wall 1378）↔ union 组成 |
| `summary.json` | 机器可读 final freeze 汇总（hash / verdict / key metrics） |

## 关键数字

- 80 chunk union docs：full 66（1,700 proxies / 472,331 tris / 16.93 MB）、street 3（631 / 1,004 / 0.24 MB）、stairs 11（422 / 30,390 / 1.22 MB）。
- anchor 26/26 in bounds、grounded（max 0.223 m）、capsule clear。
- centerline 21,988 rows 0 void max|d| 0.200；lateral 197,892 samples 0 void max|d| 0.207 step 0.03；terrain 5,977 tris within 2.5 m 0 over（max −1.0）；seam 65/65 maxDiff 0；portals 4+10 blocked 0；minClearSpan 2.75 m。
- e2e 87/87：66 full + 3 street + 11 stairs = 80/80 walked；0 console errors / 0 page errors；default-world-v4-union（无 union 参数）。
- W32：full-065 = 28 proxies / 16,785 tris / 805,317 B；rock 4381 tris (carved) + tread 26 tris；W32 默认 e2e 9/9（evidence/pano-w32）。

## 复现

```powershell
cd D:\project\opensource\shuyou-taishan\openworld
node scripts/validate-spatial-assembly.mjs
$env:OPENWORLD_URL='http://127.0.0.1:4180'; node tests/pano-w31-spatial-assembly-e2e.mjs
```

设计/审计/限制见 `docs/plans/PANORAMA-W31-WORLD-V4.md`。
