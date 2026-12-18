# 红门御道 · 二十六站 — 泰山长卷沙盘

Deliverable files: `hongmen-route.blend` (Blender scene) and `hongmen-route.glb` (self-contained glTF binary).

## Modeling plan

以 data/stops.json 的 26 站真实经纬度与海拔为骨架，用 DEM 残差与沿路『龙脊』高度场生成连续山体；26 处可辨识站点模型沿 70.9 单位的盘道石阶自南低向北高展开。建筑尺度为艺术放大，无实测尺寸。

## Scale

- Status: **estimated**
- Basis: 真实数据：1 世界单位 = 400 经度单位 × 460 纬度单位（约 240 m 水平），垂直 y=0.80+(海拔-150)×0.012（约 83 m/单位，垂直夸张 2.9×）；建筑按 1 单位≈15–25 m 艺术放大，仅用于沙盘读图。
- Unit: world-unit

## Evidence (22)

| ID | Source | Observation | Confidence |
| --- | --- | --- | --- |
| E1 | image-14 | 官方导览图：26 站自岱庙（南、低）经红门、斗母宫、壶天阁、中天门、十八盘、南天门、天街、碧霞祠，至玉皇顶与日观峰（北、最高）；路线总体向北偏西爬升。 | estimated |
| E2 | image-14-detail-04 | 导览图图例与红门御道景点序列可读出 26 个站点名称与先后次序，用于与 data/stops.json 对齐。 | estimated |
| E3 | data/route-profile.json | 26 站 WGS84 坐标、官方海拔（154 m 岱庙 → 1532.7 m 玉皇顶）、DEM 采样海拔；总程 8.41 km，累计上升约 1403 m。 | measured |
| E4 | image-11 | DEM 山影：泰山主峰区为放射状山脊与沟谷，南坡长而陡；山体从南部平原 ~150 m 抬升到 1530 m。 | measured |
| E5 | image-10 | 卫星影像：路线走廊沿山脊/谷地北行，两侧为林地覆盖的沟谷与侧脊；南端岱庙位于城市平原。 | measured |
| E6 | image-02 | 岱庙：红墙围合的大型院落群，中轴大殿为黄色/金色歇山顶，南侧有城门式门楼，院落里有古柏。 | estimated |
| E7 | image-03 | 岱庙正门：石基座 + 红色墙体 + 多拱门洞 + 上方门楼，墙顶灰瓦与石栏。 | estimated |
| E8 | image-06 | 红门宫：朱红门墙（拱门），上有门楼与匾额，石阶进入；两侧红墙与古树。 | estimated |
| E9 | image-01 | 碧霞祠：红色大殿 + 灰绿瓦顶 + 檐下朱柱、红灯笼，前方石阶与广场。 | estimated |
| E10 | image-08 | 南天门：建在山脊隘口上的城门楼，石砌城台开拱门，上为重檐楼阁，两侧红墙；前后皆陡阶。 | estimated |
| E11 | image-15 | 唐摩崖：巨大的黄色崖壁刻满金色隶书《纪泰山铭》，崖前有石栏平台。 | estimated |
| E12 | image-07 | 经石峪：倾斜的大片石坪上刻满《金刚经》大字，石坪在溪谷旁，周边有护栏与树。 | estimated |
| E13 | image-16 | 望人松：一棵探向一侧、枝干横展的古松，生于岩石旁，游人栏杆围护。 | estimated |
| E14 | image-17 | 五大夫松：刻字巨石（红字）+ 石坊/松亭 + 数株古松，位于道旁。 | estimated |
| E15 | image-12 | 升仙坊：跨在陡峭石阶上的单间石坊，石柱、额枋、额题「升仙坊」，两侧有石栏与岩壁。 | estimated |
| E16 | image-13 | 十八盘：两山夹峙的陡长石阶，抬头见南天门；石阶极密，两侧峭壁与松。 | estimated |
| E17 | image-19 | 中天门：山脊平台上的牌坊、平房与缆车索道，背景为群山。 | estimated |
| E18 | image-04 | 斗母宫：红墙小院，正殿灰瓦、古树、香炉（铜鼎），门前石阶。 | estimated |
| E19 | image-05 | 关帝庙：山道旁的小型院落与门殿，灰瓦红柱，石阶与古树。 | estimated |
| E20 | image-18 | 玉皇顶：岱顶上的玉皇庙（红墙金瓦）与刻字极顶石；山巅平台被石栏围合。 | estimated |
| E21 | image-09 | 日观峰·拱北石：一块向东北探出的大片斜石（探海石），周围石栏、台阶与亭。 | estimated |
| E22 | refs/terrain_preview.png | 程序化地形预览：山脊沿盘道抬升、两侧跌落，路线全程 70.9 世界单位（含十八盘折返），用于布局与相机预演。 | estimated |

## Parts (32)

| ID | Name | Dimensions (m) | Position (m) | Confidence | Evidence |
| --- | --- | --- | --- | --- | --- |
| daimiao | 岱庙｜3.0×2.2×1.5 世界单位：红墙围合院落、南门楼、中轴金顶大殿、配殿、香炉、古柏 | 2 × 1.3 × 1.4 | — | estimated | E6, E7 |
| daizongfang | 岱宗坊｜四柱三间石牌坊，暖灰石，额题「岱宗坊」，约 1.9×0.6×1.5 | 2 × 1.3 × 1.4 | — | estimated | E1 |
| guandimiao | 关帝庙｜红墙院落 + 门殿 + 灰绿顶正殿 + 铜香炉 + 古松，约 2.1×1.5 | 2 × 1.3 × 1.4 | — | estimated | E19 |
| yitianmen | 一天门·孔子登临处｜两座石坊并列（一天门 / 孔子登临处）+ 石阶 + 石碑，约 2.0×1.2 | 2 × 1.3 × 1.4 | — | estimated | E1, E2 |
| hongmengong | 红门宫｜朱红宫墙 + 拱形红门 + 门楼 + 大殿 + 古松，约 2.2×1.7 | 2 × 1.3 × 1.4 | — | estimated | E8 |
| wanxianlou | 万仙楼｜石基拱门 + 两层重檐楼阁 + 匾额，约 1.8×1.3×2.0 | 2 × 1.3 × 1.4 | — | estimated | E1 |
| doumugong | 斗母宫｜红墙小院、正殿、配殿、铜鼎香炉、古柏，约 2.1×1.5 | 2 × 1.3 × 1.4 | — | estimated | E18 |
| jingshiyu | 经石峪｜倾斜《金刚经》刻经巨石 + 流溪 + 石栏 + 小亭，约 1.9×1.4 | 2 × 1.3 × 1.4 | — | estimated | E12 |
| hutian | 壶天阁｜圆拱门石台 + 两层阁楼 + 重檐屋顶 + 匾额，约 1.7×1.2×2.0 | 2 × 1.3 × 1.4 | — | estimated | E1 |
| huimaling | 回马岭｜单间石坊 + 石阶 + 石碑，约 1.4×0.8 | 2 × 1.3 × 1.4 | — | estimated | E1 |
| zhongtianmen | 中天门｜三间石牌坊、平台、候车厅、索道塔与缆车，约 2.8×2.0 | 2 × 1.3 × 1.4 | — | estimated | E17 |
| kuaihuosanli | 快活三里｜平缓山道、四角亭、石碑、茶棚、松，约 2.2×1.3 | 2 × 1.3 × 1.4 | — | estimated | E1 |
| yunbuqiao | 云步桥｜石拱桥 + 桥亭 + 瀑布溪谷 + 石栏，约 2.0×1.4 | 2 × 1.3 × 1.4 | — | estimated | E1 |
| wudafusong | 五大夫松｜五株古松 + 松亭 + 红字刻石「五大夫松」，约 1.9×1.2 | 2 × 1.3 × 1.4 | — | estimated | E14 |
| wangrensong | 望人松｜斜倚探枝的标志性古松 + 石栏平台 + 题名石，约 1.8×1.4 | 2 × 1.3 × 1.4 | — | estimated | E13 |
| chaoyangdong | 朝阳洞｜崖壁洞口 + 依崖小阁 + 石阶 + 题刻，约 1.7×1.2 | 2 × 1.3 × 1.4 | — | estimated | E1 |
| duisongshan | 对松山｜两崖夹峙的对松 + 松亭 + 题名石 + 峡谷松林，约 2.2×1.5 | 2 × 1.3 × 1.4 | — | estimated | E1 |
| shibapan | 十八盘｜陡峭长阶（沿路径折返）、题名巨石、两侧崖壁与松，约 1.8×1.5 | 2 × 1.3 × 1.4 | — | estimated | E16 |
| shengxianfang | 升仙坊｜跨阶单间石坊「升仙坊」+ 石狮/望柱 + 陡阶，约 1.5×0.8 | 2 × 1.3 × 1.4 | — | estimated | E15 |
| nantianmen | 南天门｜石砌城台拱门 + 重檐城楼 + 红墙 + 匾额「南天门」，约 2.5×1.6×2.4 | 2 × 1.3 × 1.4 | — | estimated | E10 |
| tianjie | 天街｜两侧街屋 6 间 + 灯笼 + 店幡 + 石铺街面，约 3.1×1.5 | 2 × 1.3 × 1.4 | — | estimated | E1 |
| bixiaci | 碧霞祠｜门殿 + 红墙院落 + 重檐金顶正殿 + 配殿 + 香炉 + 灯笼，约 3.1×2.2 | 2 × 1.3 × 1.4 | — | estimated | E9 |
| tangmoya | 唐摩崖｜金色隶书《纪泰山铭》大崖壁 + 石栏平台 + 小亭，约 2.1×1.0 | 2 × 1.3 × 1.4 | — | estimated | E11 |
| wuyueduzun | 五岳独尊｜「五岳独尊」刻字巨石 + 石座 + 石栏 + 小刻石，约 1.6×1.1 | 2 × 1.3 × 1.4 | — | estimated | E1 |
| yuhuangding | 玉皇顶｜玉皇庙（红墙金瓦）+ 极顶石 + 山巅平台石栏 + 匾额，约 2.3×1.8 | 2 × 1.3 × 1.4 | — | estimated | E20 |
| riguanfeng | 日观峰·拱北石｜探海石（斜探巨岩）+ 观日亭 + 石栏 + 日观峰题石，约 2.0×1.3 | 2 × 1.3 × 1.4 | — | estimated | E21 |
| terrain | 龙脊山体：DEM + 沿路山脊高度场，网格 150×240 | — | — | estimated | E4, E5, E22 |
| path | 登山盘道：约 600–800 级石阶 + 路缘 + 石栏 + 灯幡 | — | — | estimated | E1, E22 |
| plinth | 墨青漆金长卷底座 + 卷轴 | — | — | estimated | E22 |
| forest | 松林 300+ 株（云片松 / 塔松 / 望人松） | — | — | estimated | E4, E13 |
| rocks | 岩块、崖壁与流瀑溪涧 | — | — | estimated | E4, E12 |
| clouds | 云气 / 雾气 | — | — | guessed | E22 |

## Assumptions

- 26 站锚点在真实 lat/lon 仿射映射后做局部松弛（簇内最小间距 ≈1.8–2.3 单位），避免一天门/红门宫、唐摩崖—玉皇顶—日观峰等紧邻站点模型重叠；整体走向与相对方位保持地理关系。
- 5 个缺 official altitude 的站点用 route-profile DEM 海拔补齐（十八盘 1228、天街 1449、五岳独尊 1511、日观峰 1534 等）。
- 山体不是 DEM 直出：真实 DEM 提供大尺度残差与远场形态，路线近旁由站点海拔插值成脊，保证『龙脊』戏剧性；属于艺术化地形。
- 建筑采用程序化低多边形模型 + 3D 汉字匾额；未做内部结构，背面与细节为合理推测。

---
Confidence legend: **measured** — directly observed or fixed by a known dimension; **estimated** — inferred from proportions or perspective; **guessed** — not visible in the references.

## Scene statistics

- Objects: 36
- Mesh objects: 33
- Vertices: 114453
- Triangles: 181449
- Materials: 33
- Collections: 1

## Reference inputs

19 source file(s) were indexed. The reference images and video frames remain in the project's references/ directory; they are not embedded in the GLB.

## Limits

This is an AI-assisted reconstruction from the supplied references. Areas never shown in the references are guesses, and the GLB does not contain reference photography. Check `plan.json` for measured, estimated, and guessed items before relying on dimensions.
