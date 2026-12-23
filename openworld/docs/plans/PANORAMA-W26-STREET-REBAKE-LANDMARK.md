# W26 — 按 W23（6249 阶）profile 重烘街景 + 消除 关帝庙 / 一天门·孔子登临处 / 红门宫 重叠

> 2026-12-21 · owner pano-street-city · 无 git / 无 gate 重绑
> world `2012082d530306d1` (sha d87b73c1…) · full-profile `e73bd7d488dae4cc` · 15 stair sections / 6249 steps

## 0. TL;DR

- **重烘**：`build-city-street.mjs` 重跑（162 bays 不变）；`build-street-c-mainline.mjs` 按 W23 profile 重算并用 LOD0 landmark 包络裁切；`build-roadside-life.mjs` 重建（stairs glints 从旧 W16 3 段 → W23 **15 段 972 glints**）。
- **消除重叠**：street-c 从 **98 bays / 1677.705–1891.607** 裁为 **58 bays / 1723.745–1841.621**（117.9 m，29 侧），删 40 bay：
  - 关帝庙段共 22 bay（L/R 00–10）：LOD0 地上包络 1658.5–1709.5 + 正面边界墙 s 1720.74–1721.75（lat 4.58–20.7）→ 街从墙后 **1723.745** 开始（距墙 1.99 m）。
  - 红门宫/一天门段共 18 bay（L/R 40–48）：hongmengong LOD0 地上包络从 **1846.5** 开始（一天门坊 1847.55）→ 街在 **1841.621** 止（距 4.88 m，恰好停在牌坊前）。
  - 审计 `after.conflictCount = 0`（before 36 个冲突 bay；40 = 36 + 4 个边界安全垫）。
- **W16/W23 不双载**：world 66 cell 的 visual records = 40 `w23stair_*` + 49 `w23-paving-*`；0 `man18arc_*` / 0 旧 `generated/full-visual/paving*`；`w16StairsVisual.supersededBy='w23StairsVisual'`；e2e 请求日志 16 次 w23stair / 12 次 w23-paving / **0 次旧 URL**。
- **solids**：streetC **150** = 58 bay + 50 post + 28 stall + **14 tree**（W26 给每棵街树加 trunk box collider）；+ 1 ground ramp（122 rows / 11 lats ±5.5 m，s 1722–1843，不碰 landmark 墙/台）；cityStreet 447 = 162 bay + 164 post + 100 stall + 9 planter(tree) + 10 lamp + 2 stele（已覆盖树池/石灯/石敢当）。
- **验证**：`pano:w26:unit` **9/9** · `pano:w26:e2e` **68/68**（evidence/pano-w26/pano-w26-e2e.json）· `tsc` 0 · W4 cityStreet 仍工作、?streetC=0 可关。

## 1. 审计：为什么会重叠（W18→W26 之前）

W24 开始 26 个 LOD0 landmark 会随 s 自动流式加载；W18 street-c（s 1677.7–1891.6）在之前是“空 mainline 只有石板”时放的，于是盖在三处 landmark 上：

| landmark | LOD0 地上包络（|lat|≤15 m，y>route+0.2）| collision 边界墙 | 对 W18 street 的影响 |
|---|---|---|---|
| 关帝庙 guandimiao | 1658.5 – 1709.5 | wall:00–05 @ 1720.74–1721.75, lat 4.58–20.7 | L/R-00..08 叠模型；L/R-09/10 穿正面边界墙 |
| 红门宫 hongmengong | 1846.5, 1848.5–1851.5, 1853.5…1920 | wall:23–28 @ 1847.63–1857.62 | L/R-40..48 叠红墙/台 |
| 一天门·孔子登临处 yitianmen | 1879.5–1916 | (same walls) | 与 hongmengong 同一片，均落 L/R-40..48 |

`evidence/pano-w26/before/` 保存 before 截图：`pre2-s1680.png`（红墙穿街）、`pre2-s1700.png`（landmark 古松在街中）、`pre-s1870.png`（红墙压街）、`pre-s1880.png`（墙内）、`pre-s1890.png`、`pre-s1896.png`（台内）。
（`w26-audit.json.before.conflicts` = 36 个冲突 bay；另有 4 个边界安全垫 bay。）

## 2. 重烘结果（street-c-mainline）

| | W18（旧）| W26（新）|
|---|---:|---:|
| range | 1677.705–1891.607 (213.9 m) | **1723.745–1841.621 (117.876 m)** |
| bays | 98 (49/side) | **58 (29/side)** |
| chunks | 3 | 3: 1723.745–1761.683 / 1761.683–1800.143 / 1800.143–1841.621 |
| triangles | 117,538 | **67,790** (21,276 + 20,736 + 25,778) |
| vertices | 235,902 | **135,990** |
| solids | 243 (+ bollard 12) | **150** = bay 58 / post 50 / stall 28 / tree 14 |
| ground | s1673–1896, 224 rows, 11 lats | **s1722–1843, 122 rows, 11 lats ±5.5 m**, dys = 原 addPaving 断面 |
| portals | 3（三座牌坊）| **0**（三座坊都在被裁的段，街正好停在一天门坊前）|
| lantern strings / trees | 7 / 32 | 3 / **14**（都有 trunk collider）|
| landmark conflict | 36 bays | **0** |

- 保留的 58 个 bay 全部是原 M11-C1 layout id（L/R-11..39）；原 kit/原 sign atlas/6 张原纹理 byte-identical（unit 校验）。
- 自检：`laneClear` ±3.4 m 8260 samples 0 hits；`minLatHit=3.45`；facadeCoverage 0.9943（L-37 一个窄楔 bay 的 0.57% 缺口，不变）；facadeSamples 174；ground QA 通过；collider-proxy validator 通过。
- `landmarkExclusion` 写进 manifest：`removedBays` (40 ids)、`removedGuandimiao` (22)、`removedHongmengong` (18)、`keptFromS/keptToS`、method。
- `vegetationExclusion` 更新为 **1723–1842 |lat|<20**（W9 terrain 重烘已读：removed 122 条）；cityStreet exclusion 仍 298–646/239。

## 3. 其余重烘

- **cityStreet（W4，298–646）**：`build-city-street.mjs` 重跑；162 bays / 60,648+63,044+62,178 tris / 447 colliders / ground 359×15 不变。街内没有 landmark（daimiao 地上包络止于 284、daizongfang 662 起）→ 无裁切；`?cityStreet` 相关逻辑未动。
- **roadside-life anchors**：streetC 58 bay → lantern 116、steam 28；`stairs` 改为读 `full-profile.stairSections`（15 段 6249 阶）：**972 glints**（每段 rail+tread），`stairs.sections[15]`；`roadsideLife.updateGlints` 改为 `nearSection = sections.find(|s−sec|≤25)` → `weather.inStairs / stairSection`；洞测 8100=`man-shibapan`、2360=`w23-u05`、2200 段外 `inStairs=false`。
  - 旧 W16 `arcRange` 7913.993–8523.388 仍为 W23 前 3 段，但 glints 现在覆盖所有 15 段（u04 1904.254 / u05 2299.7 / … / u19 9367.3–9480.2）。
- `cityStreet` 重烘后 manifest sha 由 53c6dea7 → **5ab6b026**（generatedAt + 新 profile 读入）；`street-c-mainline` manifest → **1d12f23a**，layout → **8150a8fa**，anchors → **d16dddda**。

## 4. W16/W23 stairs 双模型审计（静态 + 运行时）

- world 静态：66 cells visual records 合计 89 条：`v4/corridor/w23stair_*` 40、`generated/full-visual-w23/w23-paving-*` 49；`man18arc_*` **0**，旧 `generated/full-visual/paving*` **0**。
- `world.w16StairsVisual.supersededBy = 'w23StairsVisual'`；w23StairsVisual：steps 6249 / stairSections 15 / man18Chunks 40。
- 运行时 e2e 记录请求：`w23stair_*` **16**（teleport 8100 等触发 full-041–057 新 chunk）、`w23-paving*` **12**、`man18arc|w16|full-visual/paving` **0**。无 W16/W23 双载。
- 注意：W16 的旧 GLB 仍在盘上但 world 不引用；旧 `tests/pano-w16-*` / 旧 `pano-w18` e2e 脚本已过时（W26 用新 e2e/unit）。

## 5. Solids 覆盖 / 可行走（回 lead「随处可走、随处有碰撞含动态商铺/树」）

| 集合 | 结果 |
|---|---|
| streetC | 150 solid：bay 58（每 bay 一个 box，`L/R-id`）；post 50；stall 28（= counts.stalls）；**tree 14（W26 新加，0.36×trunkH×0.36 的 trunk box，kit addTree 原本只画不撞）**；+ ground ramp 1（±5.5 m）|
| cityStreet | 447 solid：bay 162 / post 164 / stall 100 / **planter 9（树池/国槐）** / lamp 10 / stele 2；ground 15 lats ±7.25 m |
| roadsideLife | 不动 collision（纯视觉：灯笼光晕 sprite、1.4–2.8 m 高的旗幡、蒸汽 sprite、台阶湿光 glint；无实体）；**不引入隐形阻挡** |
| W11 古松 | 仍 visual-only（不在 W26 street 段：s 6021–8098 无 cityStreet/street-c；不属 W26 solids 改动） |
| 可行走 | simulate 1728→1840: 3044 ticks / 0 ungrounded / 0 fall / 0 stuck；1840→1728: 3057 ticks 全过；**1842→1890 穿过一天门/红门宫：1310 ticks 0 fall 0 stuck**（街拆后 landmark 区可走）|
| 碰撞 | 1734.5 KeyD→+3.09（stall 前）、KeyA→−5.11（bay 墙）；1747 KeyD→+3.13、KeyA→−5.11；按下不动、不摔 |
| W25 guard | 未改 guard；`travelGuard.ts` 已是 W25 final (a8a8672d)；streetC 净宽 ±3.4、ground ±5.5；e2e 侧向用物理碰撞验证 |

## 6. E2E（68/68，`tests/pano-w26-street-landmark-e2e.mjs` → `evidence/pano-w26/pano-w26-e2e.json`）

1. A 启动：3 chunk / range / ground 122 rows / life 挂载 / 0 errors。
2. B 街 sweep（8 stops 1730..1840）：active window & visibleTriangles 21,276→42,012→67,790；grounded。landmark stops 1680..1905 截图；before→after 像素差：1680 meanAbs 12.0 / 1700 24.2 / 1870 32.7 / 1880 11.3（changedRatio 0.28–0.69）；1890/1896 在 landmark 内部本来就同（1.3/2.0）→ `insideLandmarkStable`；1870 处 `Structure_YitianmenPaifang…` 等 LOD0 模型在（不是 colmesh）。census 30 streetC meshes，0 physicsBodyOnVisual。
3. C 走测 + across landmark（见 §5）。
4. D 碰撞（见 §5）。
5. E 动态：08:00 42 active bays open 33/closed 9、steam 36、glow 126；02:00 open 9/closed 35、steam 0；13:00 restore；banner 1 s 位移 >0.01 m、glow sprite 位移 >0.001（实测 `E.animBanner/E.animGlow` 值）；clear→rain wind .23→.52 / wave↑ / wetness↑；cityStreetSet(false/true) 停/启 life 层。
6. F 湿光：8100 wet .592 → glints 21、weatherVisual granite 12 材质 roughness drop .164；pines wind swayed 1；**新 W23 窗 2360（w23-u05）wet .576 → glints 22**；2200 段外 `inStairs=false, glints 0`。
7. G W4 cityStreet s300：60,648 tris、colliderBodies 146（1 ground + chunk0 145）、life activeCluster city-street；H `?streetC=0` 不建 streetC；I w23 only 请求审计。

e2e 里 `page.routeWebSocket('**', ws=>ws.close())` 屏蔽 Vite HMR 自动 reload（其他线仍可能写 src），并过滤因此产生的 `[vite] failed to connect to websocket` console.error；`pageErrors=0, consoleErrors=0`。

## 7. 复现 & 哈希

```bash
npm run pano:w26:build   # build-city-street + build-street-c-mainline + build-roadside-life + audit-w26-street-landmark
npm run pano:w26:unit    # 9/9
npm run pano:w26:e2e     # 68/68 (needs dev :4180)
```

| 对象 | sha256(16) / 值 |
|---|---|
| world.v2 contentHash | **2012082d530306d1** · sha d87b73c182da996c |
| full-profile | e73bd7d488dae4cc |
| street-c manifest / layout | 1d12f23a0952e9be / 8150a8facc976379 |
| roadside-life anchors | d16ddddab3ae010c |
| city-street manifest | 5ab6b026769b62d8 |
| w26-audit.json / pano-w26-e2e.json | 9f9a2502391a3077 / 648211077b6d3980（2026-12-21 10:28 经 W18 retired 路径转发重跑；68/68）|
| terrain-high / landscape / terrain-collision | b5ae555d9cd7042d / 74104c1a5a98f9cc / 9bd0e5465acd6cc6 |
| app.ts / travelGuard.ts | 06bc3ff6d5c383b8 / a8a8672d3780b86a |

## 8. 未做 / 备注

- **W9 terrain / W11 pines**：W26 不改其文件；W9 已在 W28/W23 后重烘（terrain-high b5ae555d，读 street-c exclusion 122）；W11 在 09:12 重烘（world 544f88cb per its msg）。W26 street 地面/锚点用当前 profile 复核：e2e 走测 / anchor <0.5 m / ground rows assert 已过。
- **landmark 模型本身**（W24/W28）：红墙/古松/一天门坊等仍如原样；W26 只保证不再与自动商铺/街铺重叠。经石峪/山体贴合是 W28/landmark 范围，不在 W26。
- **「随处可走」**：W26 侧已验证 streetC 净宽 ±3.4、ground ±5.5、landmark 区可通行；cityStreet 宽 14.5 m。未改 travelGuard（W25 final）。
- 街 ends 1841.621 到 红门宫站 1902.46 之间约 61 m 是 landmark 区 + W23 full-profile 石板路，不再是商铺街；这是按要求删重后的结果（不是缺数据）。
- **W18 e2e 已明确 retire（2026-12-21）**：旧 `tests/pano-w18-roadside-e2e.mjs` 源码存档于 `tests/archive/pano-w18-roadside-e2e.W18-historical.mjs`（勿跑）；原路径现为 forwarding shim → 调 `tests/pano-w26-street-landmark-e2e.mjs`（仍 68/68，写 evidence/pano-w26）。`evidence/pano-w18/RETIRED.md`、`pano-w18-e2e.json`（retired pointer）、`pano-w18-e2e.stale-after-w26.json`（W26 后旧断言 56/62，6 个 stale: A.streetCInstalled/A.streetCGround/B.tailUnchanged/B.census/D.1717.KeyD/KeyA）记录了原因。`pano:w18:unit/e2e` 别名也指 W26 测试；请用 `pano:w26:*`。
- world contentHash 在 W26 期间被 W23 courtyard-cut / W28 / pines 等多次重写：最终为 **2012082d530306d1**（W23 的 `ce981b25` 是中间态）。