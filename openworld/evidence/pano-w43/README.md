# evidence/pano-w43 — W43 portal alignment + 关帝庙侧移

最终 hash：world contentHash **d38126de356a2a8b** · union **ff9096d9165c127a** · graph `4d8808d633ad50ac`。

| 文件 | 内容 |
|---|---|
| `portal-alignment.json` | 4 street portal 重定位表 + 10 gate 校验 + 26 站分类（on-route-portal 11 / courtyard 1 / side 14）；sha16 d2f453186765d2a0 |
| `guandimiao-shift.json` | 关帝庙整庙左移 D=10.5m：delta、3 GLB、collision、attractionsHash d390f529… |
| `spatial-assembly.json` | spatialAssembly validator **PASS 22/22**（含 portal.onrouteRelocated、noLegacyStreetS）|
| `rebind.json` | gameplay contentSources / guandimiao hlod / sources 重绑报告 |
| `../pano-w31/pano-w31-spatial-assembly-e2e.json` | 默认 union e2e **87/87 PASS**（worldContentHash d38126de…） |

设计/复现：`docs/plans/PANORAMA-W43-PORTAL-ALIGN.md`。
## FINAL (4c379caa9a1961fb)

W43/W44 后续修复（W37 内景 6 chunk 回退 3 列 ramp、W26 boundary-wall 退让、nav half-width 2.3）→ world contentHash **4c379caa9a1961fb**（v2 7d86fae1 / v3 4abe1603 / v4 8e459475，union a574dcb5，graph 5e4bf06b）。W37 e2e 180/180、W31 e2e 88/88、spatialAssembly 22/22、W44 6/6、validate-world v2/v3/v4 PASS。详见 docs §7。
> **post-FINAL#3 stationSource sync（18:52）**：route-stations.json 在 10:43Z 被 W41/W45 追加 w41/w45 字段（91802B, sha 085f24d49d2b4130）后重跑 `w23-sync-panorama`：world.v3 sha → **bc01687e642b78be**、attractions.json → **41e6cac48ca26e56**、inventory → **22665e731f415c24**；contentHash **4c379caa9a1961fb 不变**（v2 6f4e59fe / v4 3bc18dec / union 58aed72b / graph 25ab59c4 / attrHash c7eecebe 不变）；panorama gate 33/33 PASS。引用旧 w3/attract sha 的 evidence 请改绑新值。
