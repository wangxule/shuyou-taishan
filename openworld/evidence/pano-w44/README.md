# evidence/pano-w44 — W44 road-shoulder fusion

最终 hash：world contentHash **d38126de356a2a8b** · union **ff9096d9165c127a** · graph `4d8808d633ad50ac` · profile `2ad6f730da7c47ac`。

| 文件 | 内容 |
|---|---|
| `shoulder-build.json` | 65 chunks / 162,564 tris / 108,964 verts / 4,634,328 B GLB / gapRows 577（4.15%）/ worstSlope 28.36 |
| `shoulder-validation.json` | W44 shoulder validator **PASS 6/6**：wideRamp 65/65；lateral 2.5–6.3 void 0、99.9% ≤0.23m；6.6–8 void 1.34%；p99 step 0.19m |

问题→方案：视觉 deck 13 列（±6.5m） vs 旧 collision ramp 3 列（±2.3m）→ 扩到 13 列同源 + 每 chunk `road-shoulder` trimesh/GLB（6.5m 边 smoothstep 到 terrain）。
设计/复现：`docs/plans/PANORAMA-W44-SURFACE-FUSION.md`。
## FINAL (4c379caa9a1961fb)

W43/W44 后续修复（W37 内景 6 chunk 回退 3 列 ramp、W26 boundary-wall 退让、nav half-width 2.3）→ world contentHash **4c379caa9a1961fb**（v2 7d86fae1 / v3 4abe1603 / v4 8e459475，union a574dcb5，graph 5e4bf06b）。W37 e2e 180/180、W31 e2e 88/88、spatialAssembly 22/22、W44 6/6、validate-world v2/v3/v4 PASS。详见 docs §7。
> **post-FINAL#3 stationSource sync（18:52）**：route-stations.json 在 10:43Z 被 W41/W45 追加 w41/w45 字段（91802B, sha 085f24d49d2b4130）后重跑 `w23-sync-panorama`：world.v3 sha → **bc01687e642b78be**、attractions.json → **41e6cac48ca26e56**、inventory → **22665e731f415c24**；contentHash **4c379caa9a1961fb 不变**（v2 6f4e59fe / v4 3bc18dec / union 58aed72b / graph 25ab59c4 / attrHash c7eecebe 不变）；panorama gate 33/33 PASS。引用旧 w3/attract sha 的 evidence 请改绑新值。
