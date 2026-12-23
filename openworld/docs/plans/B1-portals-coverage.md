# B1 · G5 portal coverage 清点（4 个 street portal 之外）

日期：2026-12-19 · 任务：task-29（b1-portal-coverage）· 状态：**只读清点；未改 build / world / gate / runtime；不宣称 G5 通过**

配套机器可读：`world-src/route-audit/portals-coverage.json`（schema `portal-coverage-1`）。路径相对 repo root `shuyou-taishan/`（`openworld/` 是 B1 工作树；`public/`、`data/`、`docs/` 为源数据）。

**快照（volatile，仅 capture 时值）**：capture 2026-12-19 19:34 +08（task-27 重布线第一次写后）时：full-profile sha256 `6be8fc57…`（1,921,688 B，13,042 行，arc s 0–9847.382177）；world.v2 sha256 `e2885e5f…` / contentHash `ce666f1c7cce7f49`（generatedAt 11:32:57.544Z）；route-stations sha256 `b44d19c8…`（generatedAt 11:33:35.721Z；`node scripts/update-route-stations.mjs --check` exit 0，high 16 / medium 10 / low 0）。**这不是 current**：task-27 随后继续重写（19:36 见 full-profile `2ca8e09f…` sMax 9877.706 / world `52db81c6…` / route-stations `63f12315…`；19:37 见 `f3e1fc83…` / `2393c8ce…` / `9d18bff9…`）。**portal 结论只绑定静态源文件（layout / street / centerline / world-placement / hike-route / manifest / docs）的 hash，不依赖此 candidate-guide 瞬态**；读时以 `route-stations.json` 当前值 + `--check` 为准（§9）。

## 1. 结论（TL;DR）

- **G5 `portals.coverage` 仍 NOT_DONE**：只有 4 个 street portal 有同口径 `s + width + height + clearanceS`。`validate-b1-gate.mjs` 的 `portals.coverage` 是硬编码 NOT_DONE；`validate-world.mjs` 没有任何 portal 检查。本文件只做 source-level 清点，不是 gate 通过。
- **源 layout 的结构化 portal 对象共 20 个（4 audited + 16 unaudited）**：

  | 来源 | 数量 | 有 s | 有宽高 | 说明 |
  |---|---:|---:|---:|---|
  | 4 street（audited） | 4 | 4 | 4 | `yitianmen-fang` 1827 / `kongzi-denglinchu-fang` 1844 / `tianjie-fang` 1861 / `hongmen-arch` 1898 |
  | `hongmengong.layout.portals` 未审 | 3 | 0 | 3 | `Portal_WestCourtGate` 1.9×2.6、`Portal_EastCourtGate` 1.8×2.4、`Portal_YuanjunHall` 2.6×2.62；无 s |
  | `daimiao.layout.portals` 未审 | 12 | 0 | 0 | 只有 local position + outward；无 width/height、无 s |
  | `shibapan.anchors.nantianmen.portal` 未审 | 1 | 0 | 1 | center + 3.7×3.25 m；无全局 s |
  | **结构化 portal 合计** | **20** | **4** | **8** | **coverage 4/20 = 20%（按源 portal 对象口径）** |

- `M11_CORRIDOR_PLAN §5` 的「7 portal」**就是** `hongmengong.layout.portals` 的 7 条（3 座石坊 + 红门拱洞 + 红门宫三山门 / 弥勒院山门 / 元君殿正门；4 street + 3 侧门），不是全部门户。B1 门写的「4 street + the rest」也没有定义「rest」是否包含 daimiao 12、shibapan 1。**portal 口径/计数未定**。
- 另有 **2 个 anchor gate 候选**（`longmenfang` centerline anchor source-s 8471.3、`shengxianfang` 8735.6，2.82×4.6 m 柱距×高）与 **15 条 text-level opening candidate**（壶天阁拱洞 3.5×3.1、万仙楼拱洞 2.9×3.4、中天门石坊净宽 2.45、朝阳洞洞口 ~4.4×11、云步桥桥面 12.2×4.35、岱宗坊中门 3.2 …）与 **9 条 name-only mention**（白云洞、青云洞、隐真洞、高老桥…）。都不是 portal 对象，**不计入 20**。
- **没有编造**：16 个未审 portal 的 `s` 都是 null；daimiao 12 条 width/height 都是 null；没有把 layout 的建筑/坊体尺寸当净宽净高（原文未给就 null）；也没有把 anchor 投影当 portal s——3 座坊的 layout anchor xz 与 centerlineWorld 差 22.0–30.1 m（与 M11_STREET §5 的 20–30 m caveat 一致，§6）。
- **4 street 的净空也只有解析预检，不是 Havok Q-06 通过**：3 条覆盖段 PASS，`hongmen-arch` 有 9 个 s 样本（s>1896.6）无地面 → 不完整（B2-street-candidate §6）。「有同口径定义」≠「净空通过」。
- 下一步：先定 portal 口径/计数（20? 7? 20 + 2 anchors?）→ 补未审对象 s/宽/高 → 净空 QA + validator（§7 / §8）。

## 2. 基线：4 个 street portal（唯一已审计）

| id | 名称 | s (source-s) | 宽×高 (m) | clearanceS | 挂靠 station（语义链接） |
|---|---|---:|---|---|---|
| `yitianmen-fang` | 一天门坊 | 1827 | 2.65×2.8 | 1825.075–1828.925 | yitianmen |
| `kongzi-denglinchu-fang` | 孔子登临处坊 | 1844 | 3.1×3.1 | 1841.85–1846.15 | yitianmen |
| `tianjie-fang` | 天阶坊 | 1861 | 2.5×2.8 | 1859.15–1862.85 | yitianmen |
| `hongmen-arch` | 红门拱洞 | 1898 | 2.95×2.6（深 11） | 1892.5–1897.5 | hongmengong |

- **来源链 4/4 相等**：`portals-street.json`（schema `route-portal-audit-1`）↔ `street-layout.json#/portals` ↔ `street-colliders.json#/openings` ↔ `collision-candidate/street-b.collider-proxy.json`（2）+ `street-c.collider-proxy.json`（2）的 portal 对象 → id / s（sCenter）/ clearanceS（sRange）/ widthM（clearWidthM）/ heightM（clearHeightM）逐字段相等；`route-stations.json#/portals` 也是同 4 条。
- **s 来源**：`M11_CORRIDOR_PLAN §5` 的中心线 s（1827 / 1844 / 1861 / 1898），不是从 v2 layout 世界坐标投影来的（M11_STREET §5：投影横向偏 20–30 m）。
- **clearanceS**：坊类 = s ± (宽/2 + 0.6 m) → 1825.075–1828.925 / 1841.85–1846.15 / 1859.15–1862.85；`hongmen-arch` = 11 m 深 1892.5–1903.5，被 street sMax 1897.5 截到 1892.5–1897.5。
- **s 域**：以上 s 都是 **source-s**（street s / centerline distM），与 B1 G2 后的 station `s`（arc s，0–9847.38）不同尺；**不要相减**（B1-stations §3.6、§2.1）。
- **净空状态**：`B2-street-candidate.md §6` 只有解析预检：yitianmen / kongzi / tianjie「覆盖段 PASS」；`hongmen-arch`「覆盖段 PASS；9 个 s 样本无地面 → 未完整」，Q-06 未全过（不是 Havok 实测，§7 明确未宣称）。

## 3. 源 layout 的全部结构化 portal 对象（20）

扫描 26 个 `public/v2/layout/*.json`：**仅 3 个 layout 有结构化 portal 对象** —— `hongmengong.json`（`portals[]` 7）、`daimiao.json`（`portals[]` 12）、`shibapan.json`（`anchors.nantianmen.portal` 1）。其余 23 个 layout 没有任何 portal 对象。

### 3.1 `hongmengong.layout.portals`（7：4 audited + 3 unaudited）

| id（source portal） | 名称 | local [x,y,z] | 宽×高 m | s（source-s） / clearanceS | 状态 / 备注 |
|---|---|---|---|---|---|
| `Portal_HongmenArch (audit `hongmen-arch`)` | 红门拱洞 | [0, 1.3, 0] | 2.95×2.6（深 11） | 1898 / 1892.5–1897.5 | audited-street |
| `Portal_WestCourtGate` | 红门宫三山门（中门） | [-9.2, 1.8, 6] | 1.9×2.6 | — | source-defined-unaudited — no s/clearance audit; M11_CORRIDOR_PLAN §5 only gives an approximate range s≈1878–1898 for the non-street hongmengong portals (not a per-portal s). |
| `Portal_EastCourtGate` | 弥勒院山门 | [9.2, 1.8, 4.6] | 1.8×2.4 | — | source-defined-unaudited — no s/clearance audit; M11_CORRIDOR_PLAN §5 only gives an approximate range s≈1878–1898 for the non-street hongmengong portals (not a per-portal s). |
| `Portal_YuanjunHall` | 元君殿正门（中扇敞开） | [-20, 2, -1.83] | 2.6×2.62（interior Interior_YuanjunHall） | — | source-defined-unaudited — no s/clearance audit; M11_CORRIDOR_PLAN §5 only gives an approximate range s≈1878–1898 for the non-street hongmengong portals (not a per-portal s). |
| `Portal_KongziPaifang (audit `kongzi-denglinchu-fang`)` | 孔子登临处坊 | [0, 1.4, 44.2] | 3.1×3.1 | 1844 / 1841.85–1846.15 | audited-street |
| `Portal_TianjiePaifang (audit `tianjie-fang`)` | 天阶坊 | [0, 1.4, 30] | 2.5×2.8 | 1861 / 1859.15–1862.85 | audited-street |
| `Portal_YitianmenPaifang (audit `yitianmen-fang`)` | 一天门坊 | [0, 1.4, 56] | 2.65×2.8 | 1827 / 1825.075–1828.925 | audited-street |

- 3 条侧门 `Portal_WestCourtGate`（红门宫三山门（中门），outward east）、`Portal_EastCourtGate`（弥勒院山门，outward west）、`Portal_YuanjunHall`（元君殿正门（中扇敞开），带 `interior: Interior_YuanjunHall`）**有宽/高/坐标，无 s**。M11 的 s≈1878–1898 只是近似区间，不是逐 portal s。
- 4 条 street 的 layout 值为：一天门坊 2.65×2.8 @ [0,1.4,56]；孔子登临处坊 3.1×3.1 @ [0,1.4,44.2]；天阶坊 2.5×2.8 @ [0,1.4,30]；红门拱洞 2.95×2.6（深 11）@ [0,1.3,0]。与 `portals-street` 的 width/height 相等；`Portal_HongmenArch` 有 depthM=11。
- `yitianmen.json`（独立石坊群模型）**没有 `portals[]`**（3 座坊被重做一份、但不含 portal 定义）；权威 portal 定义在 `hongmengong.layout.portals`。

### 3.2 `daimiao.layout.portals`（12，全 unaudited）

| id（source portal） | 名称 | local [x,y,z] | layoutWorldXZ | outward | 宽×高 / s | 状态 |
|---|---|---|---|---|---|---|
| `Portal_遥参亭` | 遥参亭南山门 | [0, 0, 312] | [39.1, 309.54] | south | — / — | source-defined-unaudited |
| `Portal_岱庙坊` | 岱庙坊中门 | [0, 0, 228] | [28.58, 226.2] | south | — / — | source-defined-unaudited |
| `Portal_正阳门` | 正阳门中券门 | [0, 0, 193.9] | [24.3, 192.37] | south | — / — | source-defined-unaudited |
| `Portal_配天门` | 配天门明间 | [0, 0, 96.3] | [12.07, 95.54] | south | — / — | source-defined-unaudited |
| `Portal_仁安门` | 仁安门明间 | [0, 0, 35.9] | [4.5, 35.62] | south | — / — | source-defined-unaudited |
| `Portal_天贶殿` | 天贶殿明间门洞 | [0, 2.65, -72] | [-9.02, -71.43] | south | — / — | source-defined-unaudited |
| `Portal_后寝宫` | 后寝宫明间 | [0, 0, -126.5] | [-15.85, -125.5] | south | — / — | source-defined-unaudited |
| `Portal_厚载门` | 厚载门券门 | [0, 0, -193.9] | [-24.3, -192.37] | north | — / — | source-defined-unaudited |
| `Portal_东华门` | 东华门（青阳门） | [109.4, 0, -70] | [99.76, -83.16] | east | — / — | source-defined-unaudited |
| `Portal_西华门` | 西华门（素景门） | [-109.4, 0, -70] | [-117.31, -55.74] | west | — / — | source-defined-unaudited |
| `Portal_汉柏院` | 汉柏院炳灵门 | [71, 0, 128] | [86.48, 118.09] | south | — / — | source-defined-unaudited |
| `Portal_东御座` | 东御座垂花门 | [77, 0, -95.4] | [64.44, -104.3] | south | — / — | source-defined-unaudited |

- 只有 `id / name / position（local）/ outward`：**没有 widthM / heightM / s / clearanceS**。layout notes 的「正阳门总高 19 m」「天贶殿 43.67×17.18 m」等是建筑尺度，**不能当净空** → null，等回源量测。
- `Portal_天贶殿` 带 interior（`Interior_天贶殿`；interior.enter = [0,2.65,-73.2]）；`Portal_遥参亭` 位于 z=312（岱庙最南端）。`layoutWorldXZ` 是 anchor+yaw 变换（§6），不是 centerline 点。

### 3.3 `shibapan.layout.anchors.nantianmen.portal`（1，unaudited）

| 字段 | 值 |
|---|---|
| id（本清点分配；源无 id） | `shibapan.anchors.nantianmen.portal` |
| name | 南天门城台券门 |
| center（local） | [0.77, 271.6, -391.68] |
| widthM × heightM | 3.7 × 3.25 |
| world portalCenter | (-2372.3, 1417.6, -6819.12)（`world-placement.stops.nantianmen.zoneAnchor.portalCenter`） |
| anchorSLocal | 799.85（shibapan walkPath 0–799.85；**不是 source-s**） |
| centerline anchor | `nantianmen` distM 8890.1（stop / 台阶锚，不是 portal center） |
| s / clearanceS | null / null |
| 状态 | source-defined-unaudited |

`note` 原文：「南天门城台券门（门洞宽 3.7 m、高 3.25 m）」；shibapan `interior.note` 也写「升仙坊为跨路石坊，南天门券门为可通行门洞」。无全局 s；见 §6 与 G5-PC-05。

### 3.4 交叉校验

- `public/v2/world/manifest.json` 的 `stops[0].stats.lod0Nodes` 有 **12 个 `Portal_*`**，与 daimiao 12 条 id 集合相等；`stops[4]` 有 **7 个 `Portal_*`**，与 hongmengong 7 条 id 集合相等；全 manifest 共 **19** 个 `Portal_*`，只有这两站有。
- `models/v2/projects/daimiao/build.py` 的 `add_portals()` 12 条、`models/v2/projects/hongmengong/build.py` 的 `build_portals()` 7 条：id 集合与 layout.portals 相等（源定义 ↔ 导出 一致）。
- 与 `hike-route.json` 的 xz 折线命中：daimiao 8/12（未命中是 4 个不在中轴路线上的侧门：东华门 / 西华门 / 汉柏院 / 东御座）；hongmengong 6/7（未命中 `Portal_EastCourtGate`）。→ layoutWorldXZ 推导与既有 world 用法一致。
- **枚举完整性**：26 layout 全扫 + 全仓含 `"portals"` 键的 15 个 JSON 都核对过（排除 node_modules/.tmp/dist）：除本文件外只有 street 的副本/派生（`public/v3/street/street-layout.json` = 同一组 4 条；collider-proxy 3 份；reports；schema；route-stations）。`data/v2/tours/hongmen.json` / `data/v2/routes.json` / `data/stops.json` / `data/v2/content/pilot-landmarks.json` 无 portal 字段。没有发现其它 portal 定义。

## 4. Anchor gate 候选（不是 portal 对象，2 条）

| id | 名称 | centerline anchor（source-s） | shibapan layout anchor（local s） | 尺寸 | 证据 / 备注 |
|---|---|---|---|---|---|
| `anchor.longmenfang` | 龙门坊 | `longmenfang` distM 8471.3（index 663；x -2166.53, z -6425.74） | s 349.85；pos [8.16, 70, 51.98] | — | centerline anchor 名「龍門牌坊（臺階5643）」+ shibapan layout anchor「longmen」= 龙门坊平台；无尺寸、无 portal 对象、无独立 GLB 节点（shengxianfang notes[4] 把「龙门坊遗址」列为未做石碑）；world-placement Procrustes anchor 误差 9.7 m。 |
| `anchor.shengxianfang` | 升仙坊 | `shengxianfang` distM 8735.6（index 689；x -2264.64, z -6646.97） | s 649.85；pos [-22.4, 195, -240.82]；archCenter [-22.53, 195, -239.45] | 升仙坊 2.82×4.6 m（2.82 m 柱距、4.6 m 高，R2 审计后尺寸；非净宽/净高） | centerline anchor 名「昇仙坊（臺階6429）」；shibapan anchors.shengxianfang.archCenter；shibapan 说明「升仙坊为跨路石坊」；manifest lod0Nodes 有 Shengxianfang_Archway 节点；world-placement Procrustes anchor 误差 64 m。 |

- 这 2 个来自 `data/v2/geo/hongmen-centerline.json#/anchors`（OSM 锚点）+ `shibapan.layout.anchors`；**无 widthM/heightM（升仙坊只有 2.82×4.6 m 柱距×高）**，没有 `portals[]` 记录。是否算 portal coverage 由 owner 定（G5-PC-06）。
- 两个 anchor 的 source-s 分别是 8471.3 / 8735.6；**shibapan layout anchor 的 s 是 model-local（349.85 / 649.85 / 799.85）**，不是 source-s（十八盘 centerline 638.6 m vs 模型 walkPath 799.1 m）。
- 升仙坊：stop sourceS 8732.5 与 anchor distM 8735.6 差 3.1 m（B1-stations G8）；有 `Shengxianfang_Archway` GLB 节点。龙门坊：无独立 node（`shengxianfang` notes[4] 把「龙门坊遗址」列为未做石碑）。
- 另：`nantianmen` centerline anchor distM 8890.1 属于 §3.3 的南天门 portal，不在本表（避免重复）。

## 5. Text-level opening candidate（不是 portal 对象，15 条）

这些只在 layout notes / features / stops.json 有文字+尺寸；**无 portal 对象、无 anchor、无 s**。`clearWidthM×clearHeightM` 只在原文明确说「净宽/洞宽/拱高…」时填；`otherDimensionsAsStated` 是原文数字，不是净空结论；`—` = 原文没给。

| id | 名称 | 站 | 明示净宽×净高 (m) | 原文尺寸（按原文） | 来源 |
|---|---|---|---|---|---|
| `daizongfang-zhongmen` | 岱宗坊中门 | daizongfang | 3.2×— | 通高 7.5 m、宽 9.8 m、进深 4.41 m；两次门各 1.77 m | `public/v2/layout/daizongfang.json`/notes/0 |
| `guandimiao-shanmen` | 关帝庙山门 | guandimiao | — | — | `public/v2/layout/guandimiao.json`/notes/0 |
| `wanxianlou-arch` | 万仙楼拱洞 | wanxianlou | 2.9×3.4 | 下层石砌门洞 17.4×13.65×4.4 m（原文顺序未注明含义；不拿 4.4 当净高） | `public/v2/layout/wanxianlou.json`/notes/0 |
| `doumugong-shanmen` | 斗母宫山门（南山门/西山门） | doumugong | — | 南山门 6.59×5 m、3.15 m（建筑尺寸） | `public/v2/layout/doumugong.json`/notes/2 |
| `hutian-arch` | 壶天阁拱洞 | hutian | 3.5×3.1 | 下层 12 层条石，东西 14.5 m × 高 4.75 m × 进深 7.95 m（北 2.4 m 后拓） | `public/v2/layout/hutian.json`/notes/1 |
| `huimaling-fang` | 回马岭石坊 | huimaling | — | 全石二柱单门式，宽 2.9 m、通高 5.0 m（坊体总尺寸） | `public/v2/layout/huimaling.json`/notes/0 |
| `zhongtianmen-fang` | 中天门石坊 | zhongtianmen | 2.45×— | 通高 5.20 m、满外阔 3.65 m、进深 1.6 m | `public/v2/layout/zhongtianmen.json`/notes/0 |
| `yunbuqiao-bridge` | 云步桥桥面 | yunbuqiao | — | 桥长 12.2 m、宽 4.35 m、单孔跨度 11.8 m | `public/v2/layout/yunbuqiao.json`/notes/0 |
| `wudafusong-fang` | 五大夫松石坊 | wudafusong | — | 高约 5.3 m、面宽约 4.6 m（estimated，按照片/人物比例估算，无公开实测数据） | `public/v2/layout/wudafusong.json`/notes/2 |
| `chaoyangdong-cave` | 朝阳洞洞口 | chaoyangdong | 4.4×— | 模型洞口宽约 4.4 m、洞深约 11 m；方志/官方只作「深约十几米、宽约四五米」 | `public/v2/layout/chaoyangdong.json`/notes/0 |
| `bixiaci-gates` | 碧霞祠山门群（大山门 / 南神门 / 东西神门） | bixiaci | — | 大山门 5 间 19.8×11.2×12.15 m；南神门（歌舞楼）9.79×4.95 m；东西神门 3.25×3.4×5.4 m 拱门 | `public/v2/layout/bixiaci.json`/notes/0 |
| `tianjie-fang` | 天街坊 | tianjie | — | — | `public/v2/layout/tianjie.json`/notes/1 |
| `yuhuangding-shanmen` | 玉皇庙山门 | yuhuangding | — | 山门 3.57×2.5×4.45 m（建筑尺寸） | `public/v2/layout/yuhuangding.json`/notes/0 |
| `hongmengong-fang` | 红门宫坊 | hongmengong | — | — | `public/v2/layout/hongmengong.json`/features/3 |
| `jingshiyu-shuyu-bridge` | 经石峪漱玉桥（示意） | jingshiyu | — | — | `public/v2/layout/jingshiyu.json`/notes/6 |

- `bixiaci-gates` 的 3 个成员：大山门 5 间 19.8×11.2×12.15 m；南神门（歌舞楼）9.79×4.95 m；东西神门 3.25×3.4×5.4 m 拱门（仅东西神门明说「拱门」）。
- `wanxianlou-arch` 的「门洞 17.4×13.65×4.4 m」原文未给字段顺序；净空只取原文明确写的「拱高 3.4 m×宽 2.9 m」。`zhongtianmen-fang` 只取「门净宽 2.45 m」；`hutian-arch` 取「拱形门洞宽 3.5 m × 高 3.1 m」；`daizongfang-zhongmen` 取「中门宽 3.2 m」；`chaoyangdong-cave` 的 4.4 / 11 是「模型…约」估值。
- **name-only mention（9 条，排除，不计）**：岱庙南 5 门里正阳门之外的 2 掖门 / 仰高 / 见大，遥参坊，白云洞，青云洞，隐真洞（只作小龛+洞名牌），高老桥，步天桥，神聆桥，龙门坊遗址碑。详见 JSON `nameOnlyMentions[]`。
- `红门宫坊`（`hongmengong.layout.features[3]` / inscriptions 提到）不在 `portals[]` 7 条里，无 position/width/height → 列在 textCandidates（无尺寸），不是源 portal 对象。

## 6. 坐标推导与交叉校验（不编 s）

### 6.1 layoutWorldXZ（派生；**不是 centerline 点**）

- hongmengong：anchor `(-259.45, -1780.47)`，yaw 0° → `xw = local.x − 259.45`，`zw = local.z − 1780.47`。
- daimiao：anchor `(0,0)`，yaw 7.2° → `xw = x·cos 7.2° + z·sin 7.2°`，`zw = −x·sin 7.2° + z·cos 7.2°`（与 world-placement registration 同式）。
- 与 `public/v2/world/hike-route.json` 的 xz 折线点位命中：daimiao 8/12、hongmengong 6/7（差 ≤0.06 m；未命中见 §3.4）→ 推导一致。
- shibapan portal center：`[0.77,271.6,-391.68]` 经 placement（yaw 27.909°, tx −2189.646, tz −6472.635）→ `(-2372.30, -6819.12)`，等于 `world-placement.stops.nantianmen.zoneAnchor.portalCenter`；elevation 1146+271.6=1417.6。

### 6.2 不能拿 layoutWorldXZ 投影求 portal s

| street portal | layout anchor world xz | street centerlineWorld | 水平差 |
|---|---|---|---:|
| yitianmen-fang | (-259.45, -1724.47) | (-230.519, -1732.631) | 30.06 m |
| kongzi-denglinchu-fang | (-259.45, -1736.27) | (-236.848, -1748.393) | 25.65 m |
| tianjie-fang | (-259.45, -1750.47) | (-242.405, -1764.445) | 22.04 m |
| hongmen-arch | (-259.45, -1780.47) | (-258.516, -1778.187) | 2.47 m |

与 `M11_STREET.md §5`「v2 hongmengong portal 世界坐标投影到中心线时横向偏离 20–30 m（回弯导致）」一致（hongmen 只差 2.47 m）。→ **3 个侧门（在回弯内侧）的 s 也不能用 anchor 投影直接补**；M11 §5 的 s≈1878–1898 只作近似区间。

### 6.3 十八盘 / 南天门：模型 local s ≠ centerline source-s

- `world-placement.stops.shibapan.registration.calibration`：4 个 anchor 的刚体 Procrustes 拟合 RMS 79.19 m（误差 123.3 / 9.7 / 64.0 / 75.5 m），model walkPath 799.1 m vs centerline 十八盘段 638.6 m。
- centerline anchor `nantianmen` distM 8890.1 是 stop/台阶锚；portal center 最近中心线投影 sourceS≈8955.6 @29.6 m（只作 context）。**不把投影 s 当 portal s，不把 shibapan local s 当 source-s**。

### 6.4 centerline anchors（source-s）

| key | name | distM | index | x | z |
|---|---|---:|---:|---:|---:|
| shibapan-start | 十八盤起點標誌鐵石碑（臺階5089） | 8251.5 | 641 | -2067.63 | -6237.04 |
| longmenfang | 龍門牌坊（臺階5643） | 8471.3 | 663 | -2166.53 | -6425.74 |
| shengxianfang | 昇仙坊（臺階6429） | 8735.6 | 689 | -2264.64 | -6646.97 |
| nantianmen | 南天門（臺階6912 / stop nantianmen） | 8890.1 | 702 | -2359.4 | -6741.72 |

来源：`data/v2/geo/hongmen-centerline.json#/anchors`。

## 7. Coverage 判定与缺口

**判定：`B1 G5 portals.coverage = NOT_DONE`（不变）。** 本任务可签收的只是：4 street portal 的四源一致 + 20 个源 portal 对象 / 2 anchor gate / 15 text candidate / 9 name-only mention 的清点。未签收：任何 portal 净空、任何非 street portal 的 s/宽/高、validator/build 接入。

**结构化 portal 覆盖矩阵（按源 portal 对象 = 20）**

| | total | 有 s | 有宽+高 | 有 clearanceS |
|---|---:|---:|---:|---:|
| audited street | 4 | 4 | 4 | 4 |
| unaudited | 16 | 0 | 4 | 0 |
| **合计** | **20** | **4** | **8** | **4** |

缺口（全文/证据见 JSON `gaps[]`，本表是摘要）：

| gap id | severity | 摘要 |
|---|---|---|
| `G5-PC-01-portal-universe-not-frozen` | blocking | 没有权威的「全部 portal」清单/计数：B1 门写「4 street + the rest」，M11_CORRIDOR_PLAN §5 写「7 portal」且那 7 条 = hongmengong.layout.portals 的 7 条；源 layout 另外还有 daimiao 12 条 portal 对象、shibapan anchors.nantianmen.portal 1 条、2 个 anchor gate、15 条 … |
| `G5-PC-02-only-4-street-portals-audited` | blocking | 4/20 个源 portal 对象有同口径 s + widthM/heightM + clearanceS：yitianmen-fang 1827、kongzi-denglinchu-fang 1844、tianjie-fang 1861、hongmen-arch 1898。其余 16/20 没有 s、没有 clearanceS（3 hongmengong 侧门 + 12 daimiao + 1 shibapan 南天门）。按源 por… |
| `G5-PC-03-hongmengong-3-side-portals-no-s` | blocking | hongmengong.layout.portals 剩余 3 条：Portal_WestCourtGate（红门宫三山门（中门），1.9×2.6 m）、Portal_EastCourtGate（弥勒院山门，1.8×2.4 m）、Portal_YuanjunHall（元君殿正门（中扇敞开），2.6×2.62 m）——有 width/height + local position，但无 s。M11_CORRIDOR_PLAN §5 只给「… |
| `G5-PC-04-daimiao-12-portals-no-width-height-or-s` | blocking | daimiao.layout.portals 12 条只有 id/name/position/outward：无 widthM/heightM、无 s、无 clearance。要审净空需回源量测，不能拿 layout notes 里建筑/城门体量（如正阳门总高 19 m、天贶殿 43.67×17.18 m）当净宽/净高。 |
| `G5-PC-05-shibapan-nantianmen-portal-no-global-s` | blocking | shibapan.layout.anchors.nantianmen.portal 有 center [0.77,271.6,-391.68] + widthM 3.7 + heightM 3.25（world portalCenter -2372.3,-6819.12,1417.6），但没有全局 s。centerline anchor nantianmen distM=8890.1 是 stop/台阶锚，不是 portal 中心；po… |
| `G5-PC-06-anchor-gate-candidates-not-portal-objects` | warning | centerline.anchors 另有 2 个门户类锚：longmenfang distM 8471.3（龍門牌坊，台阶5643；shibapan anchors.longmen s=349.85；无 width/height；无 GLB 节点，notes 称「龙门坊遗址」石碑未做）、shengxianfang distM 8735.6（昇仙坊，台阶6429；anchors.shengxianfang s=649.85/archCe… |
| `G5-PC-07-text-opening-candidates-not-portals` | warning | 15 条 text-level opening candidate（见 textCandidates）只在 layout notes/features 或 stops.json 里描述并带部分尺寸（壶天阁拱洞 3.5×3.1、万仙楼拱洞 2.9×3.4、中天门石坊净宽 2.45、朝阳洞洞口~4.4×深11、云步桥桥面 12.2×4.35、岱宗坊中门 3.2 等），没有 portal 对象 / anchor / s；不能当 portal … |
| `G5-PC-08-no-portal-clearance-qa-beyond-street-precheck` | blocking | 16 个未审 portal 没有任何净空测量。4 个 street portal 也只有 B2 street-candidate 的解析预检（不是 Havok Q-06）：yitianmen/kongzi/tianjie 覆盖段 PASS；hongmen-arch 有 9 个 s 样本（s>1896.6）无地面 → 覆盖不完整、Q-06 未全过。validate-world.mjs 0 处 portal；validate-b1-gate… |
| `G5-PC-09-no-validator-or-build-consumer` | blocking | validate-b1-gate.mjs 的 portals.coverage 只读 portals-street.json 计数并硬编码 NOT_DONE；validate-world.mjs 无 portal 字样；world.v2 无 portal 表；build-world 不读 portal 数据。portals-coverage.json 是本任务新文件，当前没有任何 validator 消费它（不是 gate 通过）。 |
| `G5-PC-10-snapshot-rolled-during-capture` | caveat | capture 窗口内快照滚动：19:31 +08 还是 stale（full-profile 4e013c96…/13042 行/sMax 8821.601574565528；world.v2 6c103241…/contentHash a61a0495…/11:20:32.903Z；route-stations 10:41:37.139Z 记 worldV2 b1188e55…/10:39:50.588Z；--check exit … |
| `G5-PC-11-b1-stations-portal-wording-outdated` | caveat | B1-stations.md §3.6 写「其余 22 站没有 portal 记录」——仅对 world-src 的 portal 审计文件成立。源 layout 里 daimiao 12 条 + shibapan 1 条 portal 对象 + 2 个 anchor gate 未进 world-src 审计。同段「M11 的 7 portal 还有 3 个没有同口径 s/宽/高」：那 3 个侧门其实有 width/height（1.9… |

补充：`G5-PC-10` 记录 capture 窗口内快照 4e013c96…→6be8fc57… 的滚动（task-27 重布线：sMax 8821.602→9847.382，confidence 13/6/7→16/10/0）；`G5-PC-11` 记录 `B1-stations.md` §3.6「其余 22 站没有 portal 记录」和「7 portal 只有 4 个有净空数据」的措辞只对 world-src 审计文件成立（源 layout 的 16 条 portal 对象 + 2 anchor 不在 world-src 审计里）。

## 8. 下一步（建议，未实施）

- **N1-freeze-portal-universe** — owner/lead 定 coverage 口径：A) 最小 = M11 7 portal（hongmengong.layout.portals 7，4 audited + 3 侧门）；B) 全部 20 个结构化 portal 对象（加 daimiao 12 + shibapan 南天门 1）；C) 再加 2 anchor gate 与 15 text candidate。建议先在 B1-stations §3.6/G5 里写明计数口径，再谈 coverage PASS。
- **N2-hongmengong-three-side-portals** — 3 个侧门：有 width/height / local pos → 可以先补「scene-local s / 净空」；若要中心线 s，需按 M11 口径（s≈1878–1898）逐门给证据或设计值，不能用 anchor 投影（20–30 m 偏）。Portal_YuanjunHall 还带 interior=Interior_YuanjunHall。
- **N3-daimiao-portals** — daimiao 12 条：先补 width/height（从 GLB/建模源码量，或明确只做位置锚点、不做净空 gate）；当前 layout 只有 position/outward，不能定义净空。4 个侧门（东华门/西华门/汉柏院/东御座）+ 8 个中轴门洞一起纳入。
- **N4-shibapan-nantianmen** — shibapan 南天门券门：有 center+3.7×3.25；s 用 shibapan walkPath 的 local s（anchor 799.85 附近，portal center z=-391.68 vs anchor z=-388.55）或保留 anchor+delta 的明确注释；若必须 centerline source-s，标注 low confidence 并给误差（投影 8955.6 @29.6 m）。
- **N5-clearance-qa-and-validator** — 把 4 street 之外所有被 owner 采纳的 portal 补进 net clearance QA；在 validate-world / validate-b1-gate 增加读 portals-coverage.json 的 blocking check（当前 portals.coverage 硬编码 NOT_DONE）。在补数据前 gate 仍 NOT_DONE。
- **N6-text-candidates** — 15 条 text candidate 与 9 条 name-only mention：非 portal 对象，仅在 owner 决定扩大口径后，按「layout note 尺寸 → 设计估算（标 estimated）」进入候选；不得写成实测净空。
- **N7-rerun-after-reroute** — task-27 重布线已把 capture 快照改成 6be8fc57（sMax 9847.382，confidence 16/10/0，--check exit 0）。若再改：重跑 node scripts/update-route-stations.mjs 并确认 --check；B1-stations.md 正文/AUTO 一致性一起确认；本文件的 snapshot 只是 capture 时值。

## 9. 快照、来源与复算

- **capture 快照（volatile，仅 19:34 时值；不是 current）** (2026-12-19 19:34 +08)
  - `full-profile.json` sha256 `6be8fc572f71c036263bfeade2f16b8a3b923f7f9f5bf594e97447d06408497a`, 1,921,688 B, rows 13,042, sMax 9847.382177408714, sourceSMax 10412.2, zeroLengthSteps 1633
  - `world.v2.json` sha256 `e2885e5fda08431e545147220dcfce32af50946dc1bd6fc6492f054ff5a48f4a`, contentHash `ce666f1c7cce7f49`, generatedAt 2026-12-19T11:32:57.544Z
  - `route-stations.json` sha256 `b44d19c82f43e3d6889d9acd410fe157d7ea51e70910197a02ce25c52422a1ca`, generatedAt 2026-12-19T11:33:35.721Z；`--check` exit 0（full-profile 6be8fc57…、world contentHash ce666f1c…、26 stations、high 16 / medium 10 / low 0；AUTO block ok）
  - `B1-stations.md` sha256 `5e5d79c75fd9836a…`（19:33:35 +08 由 task-27 更新）
  - 早段（19:31）曾读到 stale：`route-stations` 的 snapshot 还是 4e013c96…（13,042 行，sMax 8821.601574565528）/ world.v2 `6c103241…` (`a61a0495…`, 11:20:32.903Z) / route-stations 10:41:37.139Z，`--check` exit 1（4 diffs）、B1-stations AUTO block stale（正文仍写 08e43c31…/13043 行/8902.465）。task-27 重写后已是 current。
  - **after capture（不绑定）**：task-27 仍 in_progress 继续改写；19:36:06 见 full-profile `2ca8e09f…`（sMax 9877.706）/ world `52db81c6…` / route-stations `63f12315…`；19:37:08 见 full-profile `f3e1fc83…` / world `2393c8ce…` / route-stations `9d18bff9…`。→ 以上 snapshot 数字只是 capture 时记录，**不是 current**；静态 portal 源（下表前 14 行）hash 未变。读时重新 hash / `--check`。
- **输入 hash 表**（sha256 前 16；全 64 位见 JSON `sources[]`）：

| file | bytes | sha256 (16) | 用途 |
|---|---:|---|---|
| `public/v2/layout/hongmengong.json` | 10293 | `f1e6e39da1770a98` | portal 源：7 条 layout portal |
| `public/v2/layout/daimiao.json` | 13398 | `2aa1ebfb196284ef` | portal 源：12 条 layout portal |
| `public/v2/layout/shibapan.json` | 23830 | `aef48c88f376e008` | portal 源：anchors.nantianmen.portal + longmen/shengxianfang anchors |
| `openworld/public/data/street/street-layout.json` | 75459 | `eb07dd70116a54e1` | street portal 源：4 条 s/clearanceS/centerlineWorld |
| `openworld/public/data/street/street-colliders.json` | 210165 | `285362d1d057f7a8` | street openings 4（交叉校验） |
| `openworld/world-src/route-audit/portals-street.json` | 996 | `a23cbe4855408a7b` | 4 street portal 审计基线 |
| `openworld/world-src/route-stations.json` | 90022 | `b44d19c82f43e3d6` | station↔portal 链接、snapshot、--check |
| `openworld/public/data/generated/full-profile.json` | 1921688 | `6be8fc572f71c036` | 当前 candidate full guide（snapshot 背景） |
| `openworld/public/data/world.v2.json` | 248234 | `e2885e5fda08431e` | world 快照（contentHash） |
| `openworld/world-src/decisions/data-repairs.json` | 76686 | `31ebb9e7d66e02db` | decisions 快照 |
| `openworld/docs/plans/B1-stations.md` | 61186 | `5e5d79c75fd9836a` | G5 站表 / §3.6 portal（措辞见 G5-PC-11） |
| `data/v2/geo/hongmen-centerline.json` | 132325 | `17635edc1861f819` | centerline anchors distM（longmenfang 8471.3, shengxianfang 8735.6, nantianmen 8890.1） |
| `data/v2/world-placement.json` | 122152 | `f72df9f4cd4e9fcf` | layout anchor/yaw、nantianmen portalCenter、shibapan calibration |
| `public/v2/world/hike-route.json` | 8056 | `37f21e5ae9105652` | layoutWorldXZ 交叉校验（daimiao 8/12, hongmengong 6/7） |
| `public/v2/world/manifest.json` | 145170 | `24f736c363814ff7` | lod0Nodes Portal_* 19 个（12+7） |
| `docs/v2/M11_CORRIDOR_PLAN.md` | 11152 | `baae105a7dc9388b` | 「7 portal」说法与 street portal s（1827/1844/1861/1898） |
| `docs/v2/M11_STREET.md` | 20072 | `4cd0aac2696c6bb2` | street 4 portal 表 + §5 投影 20–30 m caveat |
| `docs/v2/M10_HIKE_ROUTE.md` | 15763 | `55e0f3d92b92772a` | portal 派生的站内 hike 路线（world xz） |
| `openworld/docs/plans/B2-street-candidate.md` | 26355 | `75941b758071d7dd` | street portal Q-06 解析预检（非 Havok） |
| `openworld/docs/gates/B1-status.md` | 24457 | `f4a5bdddd1f90da7` | G5 状态：portal 净空清单 NOT DONE |
| `openworld/public/data/collision-candidate/street-a.collider-proxy.json` | 78625 | `6e7d97ed25a4882e` | collider-proxy-v1 street-a：0 portal |
| `openworld/public/data/collision-candidate/street-b.collider-proxy.json` | 103961 | `7d4de8777193c572` | collider-proxy-v1 street-b：2 portal |
| `openworld/public/data/collision-candidate/street-c.collider-proxy.json` | 30301 | `014999603f1b34b5` | collider-proxy-v1 street-c：2 portal |
| `models/v2/projects/daimiao/build.py` | 85474 | `ada458e20fe7032e` | 12 个 Portal_* 定义（与 layout 一致） |
| `models/v2/projects/hongmengong/build.py` | 134737 | `b5aa043f50881149` | 7 个 Portal_* 定义（与 layout 一致） |

> 表中 `full-profile.json` / `world.v2.json` / `route-stations.json` / `B1-stations.md` / `data-repairs.json` 的 sha256 是 **19:34 capture 时值（volatile）**：task-27 之后仍在改写（见 §9）；不是 current。其余静态 portal 源 hash 未变。JSON `sources[]` 对这 5 条有 `volatile: true`。

- 复算：`portals[].layoutWorldXZ` 按 §6.1 可算；`portals[].s / clearanceS` 直接复制 `portals-street.json`（4 条）；`textCandidates[].quote` 已逐条用 `JSON.stringify(file).includes(quote)` 校验；所有 null 都是「源没给」，不是 0。`portals-coverage.json` 本身不是任何 validator 的输入（G5-PC-09）。

## 10. 未做 / 边界

- 未改 `build-world.mjs` / `validate-world.mjs` / `validate-b1-gate.mjs` / `world.v2.json` / `full-profile.json` / `route-stations.json` / 任何 src 或 decisions；未跑 build / 走测；无 git 操作。只新增本文件与 `portals-coverage.json`。
- 未测量任何未审 portal 的净空；未为 16 个未审 portal 编造 s/宽/高；未把 text candidate 或 anchor gate 当 portal 对象。
- 未独立验证 task-27 重布线结果（只引用其 route-stations.summary 数字）；未把 portal s 换算成 arc s。
- 快照是 capture 时值；task-27 仍 in_progress、gate 状态可能继续变。读时以文件 hash / `update-route-stations --check` 为准。
