# B1 G5 — 16 个未审 portal 的公开来源研究：净宽 / 净高 / derived s

- **任务**：`task-35` · `b1-portal-researcher` · 生成 2026-12-19 20:39 +08
- **机器可读产物**：[`portals-web-research.json`](../world-src/route-audit/portals-web-research.json)（`schemaVersion: portal-web-research-1`）
- **范围**：`world-src/route-audit/portals-coverage.json` 的 16 个 `coverage: source-defined-unaudited` 对象（hongmengong 3 · daimiao 12 · shibapan 1）。4 个 `audited-street` 只作 s 投影 calibration 对照。
- **只读边界**：只新增这两个文件；**未改** world/build/gate、未改 `portals-coverage.json`、未算 `clearanceS`、未接 validator。**不是净空 QA，不是实测。**

> **一句话**：**4/16** 找到明文「门洞净宽×净高」的公开来源（2 high 志书 + 2 medium 百科）；**5/16** 只有「正间宽 / 面阔」proxy（不能当净宽）；**3/16** 只有建筑体量；**4/16** 无公开尺寸。**s 没有直接来源**：centerline 最近投影 derived 6 low / 4 very-low / 6 端点无效；M10 hike-route d 不是 s。

## 0. 计数总览

| 净宽/净高证据等级 | 数 | portal |
|---|---:|---|
| 明示门洞净宽 + 净高（high 志书 / medium 百科） | 4 | Portal_遥参亭 · Portal_正阳门 · Portal_厚载门 · shibapan.anchors.nantianmen.portal |
| 只有开间 proxy（正间宽/面阔，非净宽） | 5 | Portal_EastCourtGate · Portal_配天门 · Portal_仁安门 · Portal_天贶殿 · Portal_汉柏院 |
| 只有建筑体量（面阔/进深/通高） | 3 | Portal_YuanjunHall · Portal_岱庙坊 · Portal_后寝宫 |
| 只有描述 / 无尺寸 | 4 | Portal_WestCourtGate · Portal_东华门 · Portal_西华门 · Portal_东御座 |

| s 状态 | 数 | portal |
|---|---:|---|
| 直接来源 s | 0 | —（公开文献没有本项目 s） |
| centerline 最近投影 derived · low | 6 | Portal_WestCourtGate · Portal_EastCourtGate · Portal_YuanjunHall · Portal_天贶殿 · Portal_东御座 · shibapan.anchors.nantianmen.portal |
| centerline 最近投影 derived · very-low（距离 >30 m） | 4 | Portal_后寝宫 · Portal_厚载门 · Portal_东华门 · Portal_西华门 |
| centerline 最近投影塌缩到 s=0 端点 → 无效 | 6 | Portal_遥参亭 · Portal_岱庙坊 · Portal_正阳门 · Portal_配天门 · Portal_仁安门 · Portal_汉柏院 |
| M10 hike-route d（**不是 s**，另列） | 15 available / 10 on-route | 见 §3 |

**没有填的字段**：12/16 的 `clearWidthM` / `clearHeightM` 为 `null`（含 5 个开间 proxy 对象）。`clearanceS` 未计算。`s`（direct）全部为 `null`；`sDerived` 只有 10 个非端点对象有数值。

## 1. 口径与置信度

- `clearWidthM` / `clearHeightM`：**只有原文明确写「门洞宽 / 券石拱形门，宽 / 拱形门洞宽…高」才填**。
- `bayWidthProxyM`：「正间宽 / 面阔」开间尺寸 **不是净宽**；只是净宽的上界候选（净宽 ≤ 面阔）。
- **不当净高的数字**：`通高`（如天贶殿 22.3、正阳门 19、厚载门 9.2）、五凤楼高 11、门扇/朱红大门高 8.6、台基高 2.65、下层门洞体高 4.7 —— 全部只进 `documentedDims` 且 `isClearHeight: false`。
- `s`：**source-s = centerline `cumulativeM`（0–10412.2）**，与 `portals-street.json` 的 s 同域；**不是** B1 G2 的 full-route arc s。
- `sDerived`：把 portal 的 `layoutWorldXZ` 投影到 centerline 折线的最近点，按该点 cumulativeM 线性插值得出（见 §4）。**derived，不是实测/审计 s。**
- `hikeRouteD`：M10 station-local hike-route 的 d 参数（HikeWorld `sampleAtWorld` 的 dIn..dOut 窗口，按折线弧长比例线性映射）；**不是 source-s**（§4.3 有反证）。
- `clearDimsConfidence`：`high` = 志书原文明确门洞；`medium` = 百度百科原文明确门洞；`none` = 无明示净空（有 proxy 的另见 `bayWidthProxyM`）。**这是文献可信度，不是实测精度。**

## 2. 表 A — 净宽 / 净高（16 行）

| # | portal | 净宽 m | 净高 m | 口径 / proxy | conf | 原文摘录（完整 quote 在 §5 / JSON） |
|---|---|---:|---:|---|---|---|
| 1 | **红门宫三山门（中门）** `Portal_WestCourtGate` | — | — | 仅描述 / 无尺寸 | — | 「西院…东向有３门…中门…」只记形制，无尺寸 |
| 2 | **弥勒院山门** `Portal_EastCourtGate` | — | — | 仅开间 proxy：1.8 m（非净宽） | — | 「面阔１．８米，进深２．１米，通高３．７米，有木板大门」→ 面阔 proxy，非净宽 |
| 3 | **元君殿正门（中扇敞开）** `Portal_YuanjunHall` | — | — | 仅建筑体量：10.8 × 10.75 × 8.4 | — | 「面阔１０．８米，进深１０．７５米，通高８．４米…正间施隔扇门」→ 殿体，无净空 |
| 4 | **遥参亭南山门** `Portal_遥参亭` | 2.3 | 2.9 | 明示门洞（净宽/净高） | high | 「正间前后为券石拱形门，高２．９米，宽２．３米」 |
| 5 | **岱庙坊中门** `Portal_岱庙坊` | — | — | 仅建筑体量：9.8 × 3 × 11.3 | — | 「四柱三门式，宽９．８米，进深３米，通高１１．３米」→ 坊体，无中门宽 |
| 6 | **正阳门中券门** `Portal_正阳门` | 4.03 | 4.97 | 明示门洞（净宽/净高） | medium | 「门洞宽4.03米，进深17.7米，高4.97米」；另志书「宽6.2米」冲突 |
| 7 | **配天门明间** `Portal_配天门` | — | — | 仅开间 proxy：4.45 m（非净宽） | — | 「正间宽４．４５米，前后开门…」→ 明间面阔，非净宽 |
| 8 | **仁安门明间** `Portal_仁安门` | — | — | 仅开间 proxy：4.6 m（非净宽） | — | 「正间宽４．６米，前后开门…」→ 明间面阔，非净宽 |
| 9 | **天贶殿明间门洞** `Portal_天贶殿` | — | — | 仅开间 proxy：5.3 m（非净宽） | — | 「正间宽５．３米…通高２２．３米」→ 明间面阔，非净宽 |
| 10 | **后寝宫明间** `Portal_后寝宫` | — | — | 仅建筑体量：23.1 × 13.27 × 11.7 | — | 「面阔２３．１米…通高１１．７米；正、次间开门」→ 无明间宽 |
| 11 | **厚载门券门** `Portal_厚载门` | 4.6 | 4.35 | 明示门洞（净宽/净高） | medium | 「门洞宽4.6米，进深14米，高4.35米」 |
| 12 | **东华门（青阳门）** `Portal_东华门` | — | — | 仅描述 / 无尺寸 | — | 「东有东华门，又名青阳」→ 只有门名 |
| 13 | **西华门（素景门）** `Portal_西华门` | — | — | 仅描述 / 无尺寸 | — | 「西有西华门，又名素景」→ 只有门名 |
| 14 | **汉柏院炳灵门** `Portal_汉柏院` | — | — | 仅开间 proxy：3.56 m（非净宽） | — | 「正间宽３．５６米，次间宽２．５９米」→ 明间面阔，非净宽 |
| 15 | **东御座垂花门** `Portal_东御座` | — | — | 仅描述 / 无尺寸 | — | 「垂花门，方形…装棋盘式大门」→ 只有描述（1.55/4.12 是仪门，已排除） |
| 16 | **南天门城台券门** `shibapan.anchors.nantianmen.portal` | 3.7 | 3.25 | 明示门洞（净宽/净高） | high | 「拱形门洞宽３．７米，高３．２５米」；与 layout 3.7×3.25 一致 |

**读表注意**：
- 只有 4 行有 non-null 的「净宽 / 净高」：遥参亭南山门、正阳门中券门、厚载门券门、南天门城台券门。
- 5 个开间 proxy：弥勒院山门 1.8、配天门 4.45、仁安门 4.6、天贶殿 5.3、汉柏院炳灵门 3.56 —— **都只在 `bayWidthProxyM`，`clearWidthM` 仍是 null**。
- 岱庙坊 9.8 是四柱三门**总宽**，不是中门净宽；元君殿 10.8 / 后寝宫 23.1 是**总面阔**；一律只在 `overallWidthM`。
- 正阳门：百科 4.03 是「门洞宽」，志书「宽6.2」**冲突未裁断** → 本表取 4.03（保守、字面为门洞），6.2 保留在 `overallWidthM` / documentedDims / evidence 里。

## 3. 表 B — s derived（16 行）

| # | portal | centerline 投影 s | 投影距离 m | s conf | endpoint 塌缩 | M10 hike d（**非 s**） | hike d 距离 m |
|---|---|---:|---:|---|---|---|---:|
| 1 | **红门宫三山门（中门）** `Portal_WestCourtGate` | 1897.5 | 10.7 | low | 否 | 1891.7 / 1910 | 0 |
| 2 | **弥勒院山门** `Portal_EastCourtGate` | 1887.9 | 2.9 | low | 否 | 1881 | 9.2 |
| 3 | **元君殿正门（中扇敞开）** `Portal_YuanjunHall` | 1897.5 | 21 | low | 否 | 1900.9 | 0 |
| 4 | **遥参亭南山门** `Portal_遥参亭` | —（端点→s=0） | 314.1 | none | 是 → sDerived=null | 6.8 | 0 |
| 5 | **岱庙坊中门** `Portal_岱庙坊` | —（端点→s=0） | 230.5 | none | 是 → sDerived=null | 46.3 | 0 |
| 6 | **正阳门中券门** `Portal_正阳门` | —（端点→s=0） | 196.7 | none | 是 → sDerived=null | 62.4 | 0 |
| 7 | **配天门明间** `Portal_配天门` | —（端点→s=0） | 100.9 | none | 是 → sDerived=null | 108.3 | 0 |
| 8 | **仁安门明间** `Portal_仁安门` | —（端点→s=0） | 45.6 | none | 是 → sDerived=null | 136.7 | 0 |
| 9 | **天贶殿明间门洞** `Portal_天贶殿` | 82.9 | 13.7 | low | 否 | 187.4 | 0 |
| 10 | **后寝宫明间** `Portal_后寝宫` | 94.3 | 44.7 | very-low | 否 | 213.1 | 0 |
| 11 | **厚载门券门** `Portal_厚载门` | 238.3 | 59.2 | very-low | 否 | 244.8 | 0 |
| 12 | **东华门（青阳门）** `Portal_东华门` | 132.2 | 60.1 | very-low | 否 | 186.5 | 109.4 |
| 13 | **西华门（素景门）** `Portal_西华门` | 84.3 | 123.1 | very-low | 否 | 186.5 | 109.4 |
| 14 | **汉柏院炳灵门** `Portal_汉柏院` | —（端点→s=0） | 136.3 | none | 是 → sDerived=null | 93.4 | 71 |
| 15 | **东御座垂花门** `Portal_东御座` | 144.6 | 24.8 | low | 否 | 198.4 | 77 |
| 16 | **南天门城台券门** `shibapan.anchors.nantianmen.portal` | 8955.6 | 29.6 | low | 否 | — | — |

**说明**：`s`（direct）16/16 为 null。上表「centerline 投影 s」= JSON `sDerived`（derived，low/very-low）；`centerlineNearestS` 在端点塌缩时也照实存（值为 0，但 `sDerived=null`，**不能当 s 用**）。`hikeRouteD` 列仅为 M10 站内参数，**不是 s**。

## 4. s 是怎么导出的 / 校准

### 4.1 方法（centerline 最近点投影）

- 输入：`data/v2/geo/hongmen-centerline.json` `pointsXZ`（873 点）+ `cumulativeM`（0–10412.2）。
- 对每个 `layoutWorldXZ` 逐段求最近点：`t = clamp(((p−a)·(b−a))/|b−a|², 0, 1)`，`s = cum[i] + t·(cum[i+1]−cum[i])`，`d = |p − (a+t(b−a))|`。
- 若最近点是折线**起点或终点端点** → `sDerivedEndpointCollapsed: true`，`sDerived: null`，只保留 `centerlineNearestS`（=0）和距离作记录。6 个 daimiao portal 落在这一类（见 4.2）。
- 置信度：投影距离 ≤30 m → `low`；>30 m → `very-low`；端点 → `none`。

### 4.2 4 个已审 street portal 对照（同一投影）

| portal | 已审 s | centerline 投影 s | Δ m | 横向投影距离 m |
|---|---:|---:|---:|---:|
| 红门拱洞 `Portal_HongmenArch` | 1898 | 1897.5 | -0.5 | 2 |
| 孔子登临处坊 `Portal_KongziPaifang` | 1844 | 1841.2 | -2.8 | 25.5 |
| 天阶坊 `Portal_TianjiePaifang` | 1861 | 1853.4 | -7.6 | 20.7 |
| 一天门坊 `Portal_YitianmenPaifang` | 1827 | 1830.2 | +3.2 | 29.9 |

→ **|Δ| 0.5–7.6 m（mean 3.52）**，但 layoutWorldXZ↔centerline 横向距离可达 29.9 m。结论：centerline 最近投影**只能算 ±8 m 的 derived 粗估**（且只在 hongmengong 回弯段有 4 个对照）；**不是 audit-grade s**，不可把 sDerived 写成审计 s，更不能用它生成 clearanceS。

**daimiao 的 domain 问题**：centerline 起点 s=0 在 (26.56, −4.30)（岱庙院落中部），且不沿中轴走。12 个 daimiao portal 里 6 个的最近点是 s=0 端点（45.6–314.1 m）→ 无有效 s（遥参亭、岱庙坊、正阳门、配天门、仁安门、汉柏院）；其余 6 个也只是「中心线最近路过点」（天贶殿 13.7 m、东御座 24.8 m → low；后寝宫 44.7 m、厚载门 59.2 m、东华门 60.1 m、西华门 123.1 m → very-low）。**不可把 centerlineNearestS 的 0 写回这些 portal 的 s。**

### 4.3 M10 hike-route d **不是 s**（反证）

| portal | 已审 s | hike-route d | Δ m |
|---|---:|---:|---:|
| Portal_HongmenArch | 1898 | 1884.2 | -13.8 |
| Portal_KongziPaifang | 1844 | 1853.9 | +9.9 |
| Portal_TianjiePaifang | 1861 | 1863.6 | +2.6 |
| Portal_YitianmenPaifang | 1827 | 1845.8 | +18.8 |

→ 同一批已审 street portal 上，hike d 与已审 s 差 **−13.8…+18.8 m** → 不能当 s。`hikeRouteD` 只是 `HikeWorld.sampleAtWorld(d)` 的站内移动参数（dIn=0→dOut=280 for daimiao；1825→1935 for hongmengong，按折线弧长比例线性映射）。**想给 daimiao 中轴 8 个门一个「站内 route 参数」时可用它；写进 `s` 字段会错。**

### 4.4 怎么用这些 s

- 不要改写 `portals-coverage.json` 的 `s: null` 为这些 derived 数（本任务未改）。若 owner 决定采纳：建议新增字段 `sSource:"derived-centerline-projection"`、`sConfidence:"low"|"very-low"`、`sDerivedDistanceM`，保留 `clearanceS:null`。
- 对 hongmengong 3 侧门：centerline 投影 1897.5 / 1887.9 / 1897.5 与 M11 的 s≈1878–1898 区间不矛盾，但投影横向距离 2.9–21.0 m（回弯）→ low。hike d 是可用的站内参数：西院三山门 1891.7/1910.0、元君殿 1900.9。
- 对南天门：centerline 投影 8955.6 @29.6 m 依然是 context only（原 B1 coverage 口径）；8890.1 是 stop/台阶 anchor，不是 portal center；模型 local anchor 799.85 不是 source-s。

## 5. 逐 portal 证据卡

> 每个 quote 已做「去空白后为源快照子串」的校验（38/38 通过）。`sourceId` 对应 §7 来源表。`kind` 见 JSON `definitions.evidenceKind`。

### 1. 红门宫三山门（中门） — `Portal_WestCourtGate`

- **净空**：clearWidth = —, clearHeight = —, confidence = none; bayWidthProxy = —; overall W×D×H = — × — × —
- **s**：s(direct)=null；sDerived=1897.5（low，距离 10.7 m，index 124）；endpoint=false；hikeRouteD=1891.7 / 1910（distance 0 m）
- **notes**：志书无「三山门」称谓；对应《泰山志·红门宫》「西院…东向有３门…中门」+ 泰安历史文化遗迹志「庙门为东向三门…中门」→ 本 portal = 西院庙门的中门（outward east）。 ｜ 两本志书均只写形制与「中门和左右门均装有木板门」，无任何宽/高数字。 ｜ layout 自带 1.9×2.6 m 是模型定义值（public/v2/layout/hongmengong.json），不是公开来源证据。 ｜ M10 hike-route 去程/回程两次经过西院三山门：hike d=1891.7（去）/1910.0（回）；两者均不是 source-s。

**evidence**:
- `TSZ_328_HONGMENGONG` · `description-only` · supports: identity
  > 西院是碧霞元君的中庙，由庙门、元君殿、且止亭、南茶亭等组成。　　东向有３门，中门前有二柱石坊，额刻“红门宫”。坊与门相连，门为单脊仰瓦顶筒瓦压梢。左（南面）门和右（北面）门相同，亦为卷棚瓦顶，额匾分别为“泰山圣母”、“显佑万方”。中门和左右门均装有木板门。
  - 确认是西院东向3门的中门；无尺寸。
- `TSWH_354_HONGMENGONG` · `description-only` · supports: identity
  > 庙门为东向三门：中门前有二柱石坊，额刻“红门宫”。坊与门相连，门为单脊仰瓦顶筒瓦压梢；其左右侧各有一门，分别题额“泰山圣母”、“显佑万方”；三门均为卷棚顶。
  - 再次确认东向三门形制；无尺寸。

### 2. 弥勒院山门 — `Portal_EastCourtGate`

- **净空**：clearWidth = —, clearHeight = —, confidence = none; bayWidthProxy = 1.8; overall W×D×H = — × 2.1 × 3.7
- **s**：s(direct)=null；sDerived=1887.9（low，距离 2.9 m，index 121）；endpoint=false；hikeRouteD=1881（distance 9.2 m）
- **notes**：「面阔１．８米」是开间宽（含柱/砖垛），不是门洞净宽；「通高３．７米」是山门建筑总高，不是净高。 ｜ layout widthM=1.8 与志书面阔 1.8 同值 → 可判定 layout 把面阔当 portal 宽；这是 proxy，不能写净宽。layout heightM=2.4 无公开来源。 ｜ 东院即弥勒院（泰安历史文化遗迹志：「东院原为更衣亭…后改弥勒院」）。

**evidence**:
- `TSZ_328_HONGMENGONG` · `bay-width-proxy` · supports: bayWidthProxyM, overallDepthM, totalHeightM
  > 东院由山门、弥勒殿、更衣亭、南穿堂等组成。　　山门西向，四柱四檩卷棚歇山顶，由两柱砖砌与院墙相连，东二柱木制。面阔１．８米，进深２．１米，通高３．７米，有木板大门。
  - 面阔1.8 / 进深2.1 / 通高3.7；无净空。
- `TSWH_354_HONGMENGONG` · `description-only` · supports: identity
  > 东院原为更衣亭（清聂剑光《泰山道里记》曰：“凡士大夫登岱者，至是易便服以行”），后改弥勒院。由山门、弥勒殿、更衣亭、南穿堂等建筑组成。山门向西，四柱四檩卷棚硬山顶。
  - 确认东院=弥勒院；该志不给面阔数字。

### 3. 元君殿正门（中扇敞开） — `Portal_YuanjunHall`

- **净空**：clearWidth = —, clearHeight = —, confidence = none; bayWidthProxy = —; overall W×D×H = 10.8 × 10.75 × 8.4
- **s**：s(direct)=null；sDerived=1897.5（low，距离 21 m，index 124）；endpoint=false；hikeRouteD=1900.9（distance 0 m）
- **notes**：《泰山志》只说「正间施隔扇门，次间施隔扇窗」，未给正间面阔，也未给门洞净宽/净高。 ｜ 「元君殿正门（中扇敞开）」是模型命名；志书称「元君正殿」/「元君殿」。 ｜ layout 的 2.6×2.62 m 是模型定义值，无公开来源。

**evidence**:
- `TSZ_328_HONGMENGONG` · `building-dimensions-only` · supports: overallWidthM, overallDepthM, totalHeightM, identity
  > 元君正殿在飞云阁西，３间，面阔１０．８米，进深１０．７５米，通高８．４米，四柱七檩五脊筒瓦硬山顶。前带四檩悬山卷棚式走廊，正间施隔扇门，次间施隔扇窗。
  - 只有殿体尺度与「正间施隔扇门」的形制描述。
- `TSWH_354_HONGMENGONG` · `building-dimensions-only` · supports: overallWidthM, overallDepthM, totalHeightM
  > 元君殿三间，面阔10.8米，进深10.75米，通高8.4米，四柱七檩五脊筒瓦硬山顶，前带悬山卷棚走廊。正间施隔扇门，次间隔扇窗。
  - 第二来源一致；仍无净空数字。

### 4. 遥参亭南山门 — `Portal_遥参亭`

- **净空**：clearWidth = 2.3, clearHeight = 2.9, confidence = high; bayWidthProxy = —; overall W×D×H = 12.95 × 5.8 × 7.6
- **s**：s(direct)=null；sDerived=—（none，距离 314.1 m，index 0）；endpoint=true；hikeRouteD=6.8（distance 0 m）
- **notes**：「正间前后为券石拱形门，高２．９米，宽２．３米」是明示的门洞宽/高 → 转成 2.3×2.9（高×宽原序）。 ｜ 「通高７．６米」是南山门建筑总高，不能当净高；「面宽１２．９５米」是3间总面宽。 ｜ 次间是「券石拱形窗」（1.65×1.25），不是门洞。

**evidence**:
- `TSZ_325_DAIMIAO` · `explicit-clear-opening` · supports: clearWidthM, clearHeightM
  > 南山门３间，面宽１２．９５米，进深５．８米，通高７．６米，三柱五檩五架梁中柱式，筒瓦九脊歇山顶，檐下施斗拱。正间前后为券石拱形门，高２．９米，宽２．３米。次间南北各开一券石拱形窗，高１．６５米，宽１．２５米。
  - 明示券石拱形门 宽2.3 高2.9（原文先高后宽）。

### 5. 岱庙坊中门 — `Portal_岱庙坊`

- **净空**：clearWidth = —, clearHeight = —, confidence = none; bayWidthProxy = —; overall W×D×H = 9.8 × 3 × 11.3
- **s**：s(direct)=null；sDerived=—（none，距离 230.5 m，index 0）；endpoint=true；hikeRouteD=46.3（distance 0 m）
- **notes**：两本志书都只给四柱三门坊体总尺寸，没有「中门宽」。9.8 m 是整座石坊总宽，不是中门净宽；11.3/12 m 是坊体通高，不是净高。 ｜ 泰山志：通高 11.3；泰安地区志：通高 12 → 两志相差 0.7 m（已并列，不裁断）。 ｜ 没有找「中门宽」的任何公开数字（见 negativeSearches）。

**evidence**:
- `TSZ_364_DAIMIAOFANG` · `building-dimensions-only` · supports: overallWidthM, overallDepthM, totalHeightM
  > 位于遥参亭与岱庙之间，清康熙年间建。四柱三门式，宽９．８米，进深３米，通高１１．３米。坊建在两个石座上，座长３．３米，宽３．１５米，高０．８米。
  - 四柱三门总宽9.8；无中门宽。
- `TAZQD_1047_DAILU` · `building-dimensions-only` · supports: totalHeightM
  > 岱庙坊位于岱庙与遥参亭之间，四柱三门九脊庑殿歇山式全石建筑。通高12米，宽9.8米，进深3米。
  - 通高记12 m（与泰山志11.3差0.7 m）；宽9.8一致。

### 6. 正阳门中券门 — `Portal_正阳门`

- **净空**：clearWidth = 4.03, clearHeight = 4.97, confidence = medium; bayWidthProxy = —; overall W×D×H = 6.2 × 17.7 × 19
- **s**：s(direct)=null；sDerived=—（none，距离 196.7 m，index 0）；endpoint=true；hikeRouteD=62.4（distance 0 m）
- **notes**：百度百科原文「门洞宽4.03米，进深17.7米，高4.97米」→ 净宽4.03 / 净高4.97（medium；百科，不是志书）。 ｜ 冲突：《泰安历史文化遗迹志》「正阳门…宽6.2米，进深17.8米」；6.2 与 4.03 相差2.17 m，6.2 更像门址/城台宽，不能当净宽。本表取 4.03（保守的「门洞宽」口径）并保留 6.2 并列，供 owner 裁定。 ｜ 「正阳门高8.6米」「五凤楼高11米」「总高19米」都不是门洞净高；净高只取 4.97。

**evidence**:
- `BAIKE_ZHENGYANG` · `explicit-clear-opening` · supports: clearWidthM, clearHeightM, overallDepthM
  > 门洞宽4.03米，进深17.7米，高4.97米，两扇朱红大门高8.6米，门上镶有81个铁制馒钉和铺首
  - 明确写「门洞宽…高…」；百度百科（medium）。
- `BAIKE_ZHENGYANG` · `overall-dimensions` · supports: totalHeightM, tower-height
  > 正阳门上的五凤楼高11米，共5间，为九脊单檐歇山顶，覆黄色琉璃瓦，总高19米。
  - 总高19、楼高11 不是净高。
- `TSWH_351_DAIMIAO` · `overall-dimensions` · supports: overallWidthM
  > 正阳门 是岱庙的正门，居岱庙南墙正中，宽6.2米，进深17.8米；正门左右两旁平列置有东、西掖门，皆宽5.9米；掖门两侧复有“仰高”、“见大”二门。各门的进深同正门，均为17.8米。正阳门上有楼五间，名“五凤楼”，通高19米，为单檐歇山顶，覆黄色琉璃瓦。
  - 志书的「宽6.2米」不是门洞净宽；与百科4.03冲突，未裁断。
- `TSGW_DAIMIAO` · `disambiguation` · supports: —
  > 正阳门高8.6米，上面的五凤楼高11米，共5间，为九脊单檐歇山顶，覆黄色琉璃瓦，24根四方明柱
  - 官方景区页把「8.6米」写作正阳门高，与百科「两扇朱红大门高8.6米」同数 → 不是净高。

### 7. 配天门明间 — `Portal_配天门`

- **净空**：clearWidth = —, clearHeight = —, confidence = none; bayWidthProxy = 4.45; overall W×D×H = 25.35 × 10.5 × 11.1
- **s**：s(direct)=null；sDerived=—（none，距离 100.9 m，index 0）；endpoint=true；hikeRouteD=108.3（distance 0 m）
- **notes**：「正间宽４．４５米」是明间面阔（开间尺寸），不是门洞净宽；原文说「前后开门，各装四扇四抹方格玻璃窗，配上下亮窗」，也没有给净高。 ｜ 通高11.1是建筑总高。可使用 4.45 做宽的上界/候选，但只能标 proxy。

**evidence**:
- `TSZ_325_DAIMIAO` · `bay-width-proxy` · supports: bayWidthProxyM
  > 正间宽４．４５米，前后开门，各装四扇四抹方格玻璃窗，配上下亮窗。
  - 正间宽=面阔；非净宽。
- `TSZ_325_DAIMIAO` · `overall-dimensions` · supports: overallWidthM, overallDepthM, totalHeightM
  > 配天门位于正阳门北，５间，面阔２５．３５米，进深１０．５米，通高１１．１米
  - 整体建筑尺度。
- `TAZS_880_DAIMIAO` · `corroboration` · supports: overallWidthM, overallDepthM, totalHeightM
  > 配天门5间，面阔25.35米、进深10.5米、通高11.1米，黄琉璃瓦九脊歇山顶。
  - 《泰安市志》同数；只给建筑总尺度。

### 8. 仁安门明间 — `Portal_仁安门`

- **净空**：clearWidth = —, clearHeight = —, confidence = none; bayWidthProxy = 4.6; overall W×D×H = 25.25 × 11.15 × 11
- **s**：s(direct)=null；sDerived=—（none，距离 45.6 m，index 0）；endpoint=true；hikeRouteD=136.7（distance 0 m）
- **notes**：「正间宽４．６米」是明间面阔，非门洞净宽；原文「前后开门，装两扇玻璃门，加上亮窗」，无净高数字。 ｜ 通高11是建筑总高。4.6 只作宽 proxy。

**evidence**:
- `TSZ_325_DAIMIAO` · `bay-width-proxy` · supports: bayWidthProxyM
  > 正间宽４．６米，前后开门，装两扇玻璃门，加上亮窗。次间４．２５米，稍间４．３７米，前开窗，装上下两层玻璃窗。
  - 正间宽=面阔；非净宽。
- `TSZ_325_DAIMIAO` · `overall-dimensions` · supports: overallWidthM, overallDepthM, totalHeightM
  > 仁安门５间，面阔２５．２５米，进深１１．１５米，通高１１米
  - 整体建筑尺度。
- `TAZS_880_DAIMIAO` · `corroboration` · supports: overallWidthM, overallDepthM, totalHeightM
  > 仁安门5间，面阔25.25米、进深11.15米、通高11米，三柱七架梁黄琉璃瓦九脊歇山顶。
  - 《泰安市志》同数；只给建筑总尺度。

### 9. 天贶殿明间门洞 — `Portal_天贶殿`

- **净空**：clearWidth = —, clearHeight = —, confidence = none; bayWidthProxy = 5.3; overall W×D×H = 43.67 × 17.18 × 22.3
- **s**：s(direct)=null；sDerived=82.9（low，距离 13.7 m，index 5）；endpoint=false；hikeRouteD=187.4（distance 0 m）
- **notes**：「正间宽５．３米」是明间面阔，不是门洞净宽；「通高２２．３米」是殿通高，不是净高；台基 2.65 也不是净高。 ｜ 原文没有给出天贶殿明间门洞净宽或净高。 ｜ 前廊宽1.48m（柱间距）也不是门洞。

**evidence**:
- `TSZ_325_DAIMIAO` · `bay-width-proxy` · supports: bayWidthProxyM
  > 正间宽５．３米，次间４．５米，再次间４米，末次间３．７５米，稍间３．８米，前廊宽１．４８米（柱间距），木柱６０根，柱径０．７８米。
  - 正间宽=面阔；非净宽。
- `TSZ_325_DAIMIAO` · `overall-dimensions` · supports: overallWidthM, overallDepthM, totalHeightM
  > 正殿９间，面阔４３．６７米，进深４间１７．１８米，通高２２．３米。
  - 殿体尺度，不是门洞。

### 10. 后寝宫明间 — `Portal_后寝宫`

- **净空**：clearWidth = —, clearHeight = —, confidence = none; bayWidthProxy = —; overall W×D×H = 23.1 × 13.27 × 11.7
- **s**：s(direct)=null；sDerived=94.3（very-low，距离 44.7 m，index 5）；endpoint=false；hikeRouteD=213.1（distance 0 m）
- **notes**：原文只说「正、次间开门，各装六抹方格隔扇窗４扇」，未给正间面阔，也未给门洞净宽/净高。 ｜ 陷阱：同段的「正间宽４．６２米，次间３米」主语是「东西寝宫」不是后寝宫，不能挪用。 ｜ 通高11.7是建筑总高。

**evidence**:
- `TSZ_325_DAIMIAO` · `building-dimensions-only` · supports: overallWidthM, overallDepthM, totalHeightM
  > 后寝宫５间，面阔２３．１米，进深１３．２７米，通高１１．７米，四柱五架梁，重梁起架，九檩前后双步廊式，后廊括入殿中，黄琉璃瓦九脊歇山顶。正、次间开门，各装六抹方格隔扇窗４扇，稍间各装四抹隔扇窗４扇。
  - 无正间宽、无净高。
- `TAZS_880_DAIMIAO` · `corroboration` · supports: overallWidthM, overallDepthM, totalHeightM
  > 后寝宫有中、 东、西三殿。中殿5间，面阔23.10米、进深13.27米、通高11.70米， 黄琉璃瓦九脊歇山顶。
  - 《泰安市志》同数（中殿=后寝宫）。
- `TSZ_325_DAIMIAO` · `disambiguation` · supports: —
  > 东西寝宫各３间，分居后寝宫两侧，均面阔１２．７米、进深９．４５米、通高９．６米
  - 「正间宽４．６２米，次间３米」属于东西寝宫（同段后文），非后寝宫。
- `BAIKE_TIANKUANG` · `disambiguation` · supports: —
  > 正间宽4.62米，次间3米；
  - 百度百科同段主语为东西寝宫；不能当后寝宫明间宽。

### 11. 厚载门券门 — `Portal_厚载门`

- **净空**：clearWidth = 4.6, clearHeight = 4.35, confidence = medium; bayWidthProxy = —; overall W×D×H = — × 14 × 9.2
- **s**：s(direct)=null；sDerived=238.3（very-low，距离 59.2 m，index 15）；endpoint=false；hikeRouteD=244.8（distance 0 m）
- **notes**：百度百科原文「门通高9.2米，门洞宽4.6米，进深14米，高4.35米」→ 净宽4.6 / 净高4.35（medium；百科）。 ｜ 「门通高9.2米」是门楼总高，不是净高。 ｜ 《泰安历史文化遗迹志》只记「门上有望云阁，通高9.2米」没有门洞数字。

**evidence**:
- `BAIKE_HOUZAI` · `explicit-clear-opening` · supports: clearWidthM, clearHeightM, overallDepthM
  > 门通高9.2米，门洞宽4.6米，进深14米，高4.35米
  - 明确写「门洞宽…高…」；百度百科（medium）。
- `TSWH_351_DAIMIAO` · `overall-dimensions` · supports: totalHeightM, identity
  > 厚载门 明称后宰门，也称鲁瞻门，为岱庙后门。门上有望云阁，通高9.2米，单檐歇山顶，覆黄色琉璃瓦，此系1984年仿宋代形制重建。
  - 志书确认通高9.2（总高），无门洞宽高。

### 12. 东华门（青阳门） — `Portal_东华门`

- **净空**：clearWidth = —, clearHeight = —, confidence = none; bayWidthProxy = —; overall W×D×H = — × — × —
- **s**：s(direct)=null；sDerived=132.2（very-low，距离 60.1 m，index 8）；endpoint=false；hikeRouteD=186.5（distance 109.4 m）
- **notes**：志书只有门名/门楼/城垣记载，无门洞宽高。 ｜ 《泰安历史文化遗迹志》同段「各门的进深同正门，均为17.8米」→ 只给进深类比 17.8 m，没有宽/高。 ｜ 东华门又名青阳门。

**evidence**:
- `TSZ_325_DAIMIAO` · `description-only` · supports: identity
  > 南面５门：中为正阳，两侧有掖门，再东为仰高，再西为见大。东有东华门，又名青阳；西有西华门，又名素景；北有厚载门。各门有门楼，四角有角楼，后均毁。
  - 只有门名；无尺寸。
- `TSWH_351_DAIMIAO` · `description-only` · supports: identity
  > 岱庙城垣共辟八门：南向五门，中为正阳门，正阳门东为仰高门、西为见大门；东向为青阳门，也称东华门；西向为素景门，也称西华门；北为厚载门。
  - 无东华门尺寸。

### 13. 西华门（素景门） — `Portal_西华门`

- **净空**：clearWidth = —, clearHeight = —, confidence = none; bayWidthProxy = —; overall W×D×H = — × — × —
- **s**：s(direct)=null；sDerived=84.3（very-low，距离 123.1 m，index 5）；endpoint=false；hikeRouteD=186.5（distance 109.4 m）
- **notes**：志书只有门名/门楼/城垣记载，无门洞宽高。 ｜ 《泰安历史文化遗迹志》同段「各门的进深同正门，均为17.8米」→ 只给进深类比 17.8 m，没有宽/高。 ｜ 西华门又名素景门。

**evidence**:
- `TSZ_325_DAIMIAO` · `description-only` · supports: identity
  > 南面５门：中为正阳，两侧有掖门，再东为仰高，再西为见大。东有东华门，又名青阳；西有西华门，又名素景；北有厚载门。各门有门楼，四角有角楼，后均毁。
  - 只有门名；无尺寸。
- `TSWH_351_DAIMIAO` · `description-only` · supports: identity
  > 岱庙城垣共辟八门：南向五门，中为正阳门，正阳门东为仰高门、西为见大门；东向为青阳门，也称东华门；西向为素景门，也称西华门；北为厚载门。
  - 无西华门尺寸。

### 14. 汉柏院炳灵门 — `Portal_汉柏院`

- **净空**：clearWidth = —, clearHeight = —, confidence = none; bayWidthProxy = 3.56; overall W×D×H = 11.72 × 8.58 × 8.3
- **s**：s(direct)=null；sDerived=—（none，距离 136.3 m，index 0）；endpoint=true；hikeRouteD=93.4（distance 71 m）
- **notes**：「正间宽３．５６米」是明间面阔，不是门洞净宽；原文「安装两扇棋盘式大门」但无门洞宽高。 ｜ 通高8.3是建筑总高。 ｜ 炳灵门原名东宫门，1956年重建（汉柏院内的门）。

**evidence**:
- `TSZ_325_DAIMIAO` · `bay-width-proxy` · supports: bayWidthProxyM
  > 正间宽３．５６米，次间宽２．５９米，檐柱下施坐凳栏杆。
  - 面阔，不是净宽。
- `TSZ_325_DAIMIAO` · `building-dimensions-only` · supports: overallWidthM, overallDepthM, totalHeightM
  > 炳灵门原名东宫门，１９５６年重建。３间，面阔１１．７２米，进深８．５８米，通高８．３米，三柱五架梁（对接双步廊）五檩前廊式，五脊硬山顶，檐下施斗拱。柱头科一斗二升承托菊花头式梁头，平身科一斗二升交菊花头，其上饰墨线大点金彩绘。中柱间上部有二层走马板，下部装抱柱抱框余塞板，安装两扇棋盘式大门，次间直棂窗。
  - 含「两扇棋盘式大门」描述；无门洞宽高。

### 15. 东御座垂花门 — `Portal_东御座`

- **净空**：clearWidth = —, clearHeight = —, confidence = none; bayWidthProxy = —; overall W×D×H = — × — × —
- **s**：s(direct)=null；sDerived=144.6（low，距离 24.8 m，index 9）；endpoint=false；hikeRouteD=198.4（distance 77 m）
- **notes**：《泰山志》只描述垂花门形制与「装棋盘式大门」，无面阔/进深/高数字。 ｜ 陷阱1：搜索摘要常把「面阔１．５５米，通高４．１２米」挂在垂花门名下；原文该句主语是「仪门又称塞门」→ 不是垂花门。 ｜ 陷阱2：「东西寝宫两侧各有一个垂花门，１９７２年建，面阔２．９８米，进深１．９５米，通高４．５米」是东西寝宫的垂花门，不是东御座垂花门。 ｜ 东御座垂花门：方形、五檩卷棚悬山顶、坐东朝西、中柱间走马板/抱柱/塞板、棋盘式大门。无任何尺寸。

**evidence**:
- `TSZ_325_DAIMIAO` · `description-only` · supports: identity
  > 垂花门，方形，对接五架梁，五檩卷棚悬山顶。坐东朝西，内侧施方形檐柱，外侧为莲抱垂珠，中柱间施走马板、抱柱、塞板，装棋盘式大门。
  - 东御座垂花门只有描述，无尺寸。
- `TSZ_325_DAIMIAO` · `disambiguation` · supports: —
  > 仪门又称塞门，与在东华门内的仪门相对。双柱三檩三架担梁，卷棚歇山顶，柱石为方形施墩石。面阔１．５５米，通高４．１２米，柱间施走马板３方。
  - 1.55/4.12 是仪门尺寸，不是垂花门。
- `TSZ_325_DAIMIAO` · `disambiguation` · supports: —
  > 东西寝宫两侧各有一个垂花门，１９７２年建，面阔２．９８米，进深１．９５米，通高４．５米，两砖柱下施担梁（三架梁），三檩卷棚歇山顶。
  - 这是东西寝宫垂花门，不是东御座。
- `TSWH_351_DAIMIAO` · `disambiguation` · supports: —
  > 垂花门西向，方形，对接五架梁五檩，卷棚悬山顶，门东与岱庙东华门相对。中间有两仪门（又称塞门）与东华门相对应，仪门均为双柱，三檩三架担梁，卷棚歇山顶，柱石为方形墩石，均面阔1.55米，通高4.12米。
  - 原文明确：1.55/4.12 是仪门均尺寸。

### 16. 南天门城台券门 — `shibapan.anchors.nantianmen.portal`

- **净空**：clearWidth = 3.7, clearHeight = 3.25, confidence = high; bayWidthProxy = —; overall W×D×H = — × — × —
- **s**：s(direct)=null；sDerived=8955.6（low，距离 29.6 m，index 710）；endpoint=false；hikeRouteD=—（distance — m）
- **notes**：《泰山志·南天门》「拱形门洞宽３．７米，高３．２５米」与 layout 的 widthM=3.7 / heightM=3.25 完全一致 → 高置信，且为 layout 值的公开来源。 ｜ 「东西总长９．６５米，南北进深６．２６米，高４．７米」是下层门洞体尺度，不是净高；净高只取 3.25。 ｜ s：centerline 最近投影 8955.6 @29.6 m 只作 context；nantianmen anchor 8890.1 是 stop/台阶锚，不是 portal center；模型 local anchor 799.85 不是 source-s。

**evidence**:
- `TSZ_351_NANTIANMEN` · `explicit-clear-opening` · supports: clearWidthM, clearHeightM
  > 南天门分上下两层。下层为拱形门洞，条石垒砌，券石起拱，顶铺条石，四周冰盘式出檐，东西总长９．６５米，南北进深６．２６米，高４．７米。拱形门洞宽３．７米，高３．２５米，上镶石匾额“南天门”贴金。
  - 明确写「拱形门洞宽3.7 高3.25」；与 layout 一致。

## 6. 反陷阱表 — 像净空但不是净高的数字

| 数字 | 真实含义 | 是否可用于净空 |
|---|---|---|
| 正阳门 19 m / 五凤楼 11 m | 正阳门总高 / 五凤楼高 | 否（建筑总高） |
| 正阳门 8.6 m | 「两扇朱红大门高8.6米」/官方「正阳门高8.6米」 | 否（门扇/门体，不是门洞净高） |
| 厚载门 9.2 m | 「门通高9.2米」 | 否（门楼总高） |
| 天贶殿 22.3 m / 台基 2.65 m | 殿通高 / 台基高 | 否 |
| 天贶殿 5.3 m | 正间宽（明间面阔） | 否，proxy 上界 |
| 配天门 11.1 m / 4.45 m | 通高 / 正间宽 | 否：通高不可；4.45 只是 proxy |
| 仁安门 11 m / 4.6 m | 通高 / 正间宽 | 否：同上 |
| 后寝宫 11.7 m / 23.1 m | 通高 / 通面阔 | 否 |
| 后寝宫「正间宽 4.62 m」 | **东西寝宫** 正间宽 | 否（主语不是后寝宫） |
| 汉柏院炳灵门 8.3 m / 3.56 m | 通高 / 正间宽 | 否（3.56 为 proxy） |
| 弥勒院山门 3.7 m / 1.8 m | 通高 / 面阔 | 否（1.8 为 proxy） |
| 东御座 1.55 m / 4.12 m | **仪门** 面阔 / 通高 | 否（不是垂花门） |
| 东西寝宫垂花门 2.98×1.95×4.5 | 东西寝宫两侧垂花门（1972） | 否（不是东御座垂花门） |
| 岱庙坊 9.8 m / 11.3 m | 四柱三门总宽 / 通高 | 否（不是中门净宽/净高） |
| 遥参亭 7.6 m / 12.95 m | 通高 / 3间总面宽 | 否；净空只取 2.9×2.3 |
| 南天门 4.7 m | 下层门洞体高（东西 9.65 / 进深 6.26） | 否；净高只取 3.25 |
| 元君殿 8.4 m / 10.8 m | 通高 / 面阔 | 否 |

## 7. 来源（source registry）

| id | 文献 / 页面 | 类型 | 质量 | URL | 用途 |
|---|---|---|---|---|---|
| `TSZ_325_DAIMIAO` | 1．岱庙 · 《泰山志》 | local-gazetteer | high | [open](https://shandong-chorography.org/database/b9/section/1/article/325/) | 遥参亭南山门 clear 2.3×2.9；配天门/仁安门/天贶殿/后寝宫/汉柏院 正间宽与建筑尺寸；东御座垂花门/仪门/东西寝宫垂花门 辨别；东华门/西华门 名称。 |
| `TSZ_328_HONGMENGONG` | 4．红门宫 · 《泰山志》 | local-gazetteer | high | [open](https://shandong-chorography.org/database/b9/section/1/article/328/) | 弥勒院山门 面阔1.8/进深2.1/通高3.7；元君殿 10.8×10.75×8.4；红门宫西院东向3门 形制。 |
| `TSZ_351_NANTIANMEN` | 3．南天门 · 《泰山志》 | local-gazetteer | high | [open](https://shandong-chorography.org/database/b9/section/1/article/351/) | 南天门城台券门 拱形门洞宽3.7/高3.25；下层门洞体 9.65×6.26×4.7（非净空）。 |
| `TSZ_364_DAIMIAOFANG` | 16．岱庙坊 · 《泰山志》 | local-gazetteer | high | [open](https://shandong-chorography.org/database/b9/section/1/article/364/) | 岱庙坊 四柱三门 宽9.8/进深3/通高11.3；石座 3.3×3.15×0.8。 |
| `TSWH_351_DAIMIAO` | 岱 庙 · 《泰安历史文化遗迹志》 | local-gazetteer | high | [open](https://shandong-chorography.org/database/b9/section/13/article/351/) | 正阳门 宽6.2/进深17.8（与百科4.03冲突）；东御座垂花门/仪门 1.55/4.12；岱庙城垣8门；厚载门通高9.2；炳灵门11.72×8.58×8.3。 |
| `TSWH_354_HONGMENGONG` | 红门宫 · 《泰安历史文化遗迹志》 | local-gazetteer | high | [open](https://shandong-chorography.org/database/b9/section/13/article/354/) | 红门宫西院东向三门；东院=弥勒院；元君殿三间 10.8×10.75×8.4；飞云阁门洞 2.6×2.95×11（已审对照）。 |
| `TAZQD_1047_DAILU` | 第一节 岱麓景区 · 《泰安地区志》 | local-gazetteer | high | [open](https://shandong-chorography.org/database/b9/section/2/article/1047/) | 岱庙坊 通高12/宽9.8/进深3（与泰山志 11.3 差 0.7）。 |
| `TAZS_880_DAIMIAO` | 第二节 岱庙 · 《泰安市志》 | local-gazetteer | high | [open](https://shandong-chorography.org/database/b9/section/3/article/880/) | 配天门/仁安门/后寝宫 建筑尺寸互证；未给门洞净空。 |
| `TSGW_DAIMIAO` | 岱庙（景点介绍） · 泰山风景名胜区管理委员会 | official-tourism | high | [open](https://tsgw.taian.gov.cn/art/2021/6/13/art_198322_10286362.html) | 正阳门高8.6/五凤楼11（非净高，disambiguation）；遥参亭院落描述。 |
| `BAIKE_ZHENGYANG` | 正阳门（泰山岱庙的南向正门） · 百度百科 | encyclopedia | medium | [open](https://baike.baidu.com/item/%E6%AD%A3%E9%98%B3%E9%97%A8/4025163) | 正阳门 门洞宽4.03/进深17.7/高4.97；大门高8.6；五凤楼11；总高19。 |
| `BAIKE_HOUZAI` | 厚载门（岱庙的北门，始建于宋代） · 百度百科 | encyclopedia | medium | [open](https://baike.baidu.com/item/%E5%8E%9A%E8%BD%BD%E9%97%A8/20419683) | 厚载门 门洞宽4.6/进深14/高4.35；门通高9.2。 |
| `BAIKE_TIANKUANG` | 天贶殿 · 百度百科 | encyclopedia | medium | [open](https://baike.baidu.com/item/%E5%A4%A9%E8%B4%B6%E6%AE%BF/11032321) | 后寝宫 通高11.7；东西寝宫正间宽4.62（disambiguation）；东西寝宫垂花门 2.98×1.95×4.5（disambiguation）。 |

**consulted but not cited**（看过、无新增净空数字）:
- [配天门 · 百度百科](https://wapbaike.baidu.com/item/%E9%85%8D%E5%A4%A9%E9%97%A8/8104773) — 只重述面阔五间/进深三间；无门洞净空数字。
- [仁安门 · 百度百科](https://wapbaike.baidu.com/item/%E4%BB%81%E5%AE%89%E9%97%A8/22923366) — 只重述面阔五间/进深两间；无门洞净空数字。
- [汉柏院 · 百度百科](https://wapbaike.baidu.com/item/%E6%B1%89%E6%9F%8F%E9%99%A2/8163419) — 无炳灵门宽高。
- [岱庙 · 百度百科](https://wapbaike.baidu.com/item/%E5%B2%B1%E5%BA%99/595493) — 只给建筑总尺度与历史；未给 12 个门洞净宽/净高。
- [泰山岱庙古建筑群的研究 · 聊城大学 2022](https://zxyj.lcu.edu.cn/xgyd/dywhxmk/439416.htm) — 调研报告；无门洞净空数据，只有建筑总尺度。
- [17．岱宗坊 · 泰山志](https://shandong-chorography.org/database/b9/section/1/article/365/) — 岱宗坊中门宽3.2（textCandidate 范围，非本16对象）。

## 8. 未找到 / 负结果（negative searches）

- **东华门 / 西华门 门洞尺寸** — queries: `岱庙 东华门 门洞 宽 高 青阳门` `岱庙 西华门 素景门 门洞 宽 高` `岱庙 东华门 门洞 几米 宽 高` `岱庙 西华门 门洞 几米 宽 高` `岱庙 东华门 门洞 尺寸` `岱庙 西华门 门洞 尺寸` `岱庙 东华门 青阳门 面阔 门洞` `岱庙 东华门 门洞 宽 高 数据` → 只有门名/门楼/城垣记载；未找到宽或高。仅「各门的进深同正门，均为17.8米」可作进深类比。
- **后寝宫 明间/门 尺寸** — queries: `岱庙 后寝宫 明间 面阔 宽` `岱庙 后寝宫 门 宽 高 正间` `岱庙 后寝宫 明间 门 几米` → 只有通面阔23.1/进深13.27/通高11.7；无正间宽，无净空。4.62 是东西寝宫正间宽（已排除）。
- **天贶殿 明间门洞 尺寸** — queries: `天贶殿 明间 门洞 宽 高` `天贶殿 明间 门洞 宽 高 5.3` `岱庙 天贶殿 正间 5.3 隔扇门` → 只有正间宽5.3（明间面阔）与通高22.3/台基2.65；无门洞净宽/净高。
- **配天门 / 仁安门 门洞尺寸** — queries: `岱庙 配天门 门洞 尺寸` `岱庙 配天门 正间 4.45 门洞` `岱庙 仁安门 门洞 尺寸` `岱庙 仁安门 正间 4.6 门 宽` → 只有正间面阔 4.45 / 4.6 与建筑总尺度；无门洞净空。
- **东御座 垂花门 尺寸** — queries: `东御座 垂花门 面阔 进深 通高` `东御座 垂花门 面阔 进深 通高` `岱庙 东御座 垂花门 平面 尺寸` → 摘要误把 1.55/4.12 归给垂花门；原文属仪门。未见东御座垂花门宽高。
- **红门宫 三山门 / 元君殿 / 弥勒院山门 尺寸** — queries: `红门宫 三山门` `红门宫 西院 庙门 三山门 宽` `红门宫 西院 中门 几米 宽` `红门宫 元君殿 门 宽 高` `红门宫 元君殿 门 几米` `红门宫 弥勒院 山门 宽 高` → 「三山门」非志书称谓；志书只给西院东向3门的形制。弥勒院山门只给面阔1.8/进深2.1/通高3.7；元君殿只给殿体尺度。
- **岱庙坊 中门 尺寸** — queries: `岱庙坊 中门 宽 米` `岱庙坊 中门 净宽 几米` `岱庙 岱庙坊 中门 宽 高` → 只有四柱三门总宽9.8/进深3/通高11.3（另一志12）；无中门宽。
- **正阳门 / 厚载门 门洞数据出处** — queries: `岱庙 正阳门 门洞 宽 高 券门` `泰山志 岱庙 正阳门 门洞` `厚载门 门洞宽4.6米 进深14米 高4.35米` `岱庙 正阳门 门洞宽 4.03 进深 17.7 高 4.97` → 找到百度百科（明文门洞宽/高）+ 官方页（只给门高8.6/楼11/总19）；未找到志书级门洞数据。
- **通用「岱庙 门洞 净宽 净高」** — queries: `岱庙 门洞 净宽 净高` `泰山岱庙古建筑群的研究 聊城大学 2022 门洞` → 无；聊城大学调研报告也无净空数字。

## 9. Caveats / 没声称

- 没有任何 s 直接来自公开来源：s 是本项目坐标，公开文献不会给。16 个 s 全是 derived（或 invalid），不得写成实测/审计 s。
- centerline 最近点投影仅作粗估：4 个已审 street portal 上 |Δ|=0.5–7.6 m（mean 3.52），横向距离可达 29.9 m；只在 hongmengong 回弯段做过校准。
- daimiao 的 centerline 从 s=0 的 (26.56,−4.30) 开始且不走中轴：6 个 portal 的最近点是 s=0 起点端点（45.6–314.1 m）→ sDerived=null；不得把 0 当它们的 s。
- M10 hike-route d 与已审 s 在 4 个街门户上差 −13.8…+18.8 m → 不是 s，只是 HikeWorld 站内参数（本文件单列为 hikeRouteD）。
- dimension confidence 是文献可信度，不是实测精度。high=志书明示门洞；medium=百度百科明示门洞；bay-proxy=开间尺寸。
- 「通高/总高/楼高/门扇(朱红大门)高/台基高」全部单列 documentedDims 并 isClearHeight:false，没有当净高。
- 正阳门 4.03（百科）与《泰安历史文化遗迹志》6.2（志书）冲突未裁断；本表取 4.03 作门洞宽保守值，6.2 存 overallWidthM 并注明 disputed。
- 误配排除：后寝宫 4.62 属东西寝宫；东御座 1.55/4.12 属仪门；2.98×1.95×4.5 是东西寝宫垂花门，不是东御座垂花门。原话已放 disambiguation evidence。
- 岱庙坊通高 11.3（泰山志）vs 12（泰安地区志）差 0.7 m，两值并列，未裁断。
- 百度百科是众编，不是测绘报告；本次未找到 4.03/4.97、4.6/4.35 的志书级原始出处（官方 tourism 页只给 8.6 门高/11 楼高/19 总高）。
- 全部 quote 采用「去空白后的原文子串」程序校验：38/38 通过（source 快照下载于 2026-12-19）。URL 可能随后变化。
- 未计算 clearanceS；未做碰撞/净空 QA；未接 validator；未改 world/build/gate/portals-coverage.json。

## 10. 建议

- 若要把 derived s 写进 register：只把非端点的 10 个 sDerived 作为「sSource: derived-centerline-projection，confidence low/very-low」登记；6 个 endpoint 保持 s=null。不要把 hikeRouteD 写成 s。
- 若下游要 clearance：优先用 4 个显式净空 (遥参亭 2.3×2.9、正阳门 4.03×4.97、厚载门 4.6×4.35、南天门 3.7×3.25) 做候选，但仍须现场/模型量测；5 个 bay proxy 仅可作宽的上界初筛。
- 正阳门 4.03 vs 6.2 的冲突建议找泰安市博物馆/现场量测定值（或查《岱庙》1992 山东科学技术出版社）。
- 另外 12 个没有净宽的 portal，公开来源无法补齐；要回模型几何量（GLB 门洞 mesh）或现场尺量，并按审计口径写 document。
- 下一轮如果做 clearanceS：用哪套 s 要先 owner 定口径（source-s 还是 full-arc s），本文件全是 source-s；full-arc s 需要另做 sourceS→arcS 映射。

---

**输入快照（sha256）**：`portals-coverage.json` 752450a7…，`hongmen-centerline.json` 17635edc…，`hike-route.json` 37f21e5a…，`world-placement.json` f72df9f4…，`daimiao.json` 2aa1ebfb…，`hongmengong.json` f1e6e39d…，`shibapan.json` aef48c88…。全值见 JSON `inputBinding`。
**本次只新增**：`openworld/world-src/route-audit/portals-web-research.json`、`openworld/docs/plans/B1-portals-web-research.md`。
