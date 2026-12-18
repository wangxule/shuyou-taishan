# 泰山十八盘 · 三段盘道 1:1 样板 (M1)

Deliverable files: `shibapan.blend` (Blender scene) and `shibapan.glb` (self-contained glTF binary).

## Modeling plan

基于 6 张实景照片、方志尺寸与 OSM 十八盘中心线，1:1 重建开山→南天门三段石阶（慢十八 393 级、不紧不慢又十八 767 级、紧十八 473 级，共 1633 级，平面 0.80 km，爬升 270 m）及升仙坊、南天门/摩空阁、崖壁石刻、石栏/铁扶手、松林。

## Scale

- Status: **known**
- Basis: 方志实测：升仙坊 2.82×4.6 m（基石 1.82×0.65×0.5 m，五斗，庑殿顶）；南天门城台 9.65×6.26×4.7 m、门洞 3.7×3.25 m、摩空阁 8.43×5.2×5.3 m、关帝庙 11.7×9.6×7.4 m；台阶数 393/767/473=1633、约 0.8 km（《泰山区志》）。高程控制：开山 1146、龙门 1216（GPS 轨迹）、升仙坊 1341、南天门 1416 m（《泰安市情》/《泰安历史文化遗迹志》）。
- Unit: m

## Evidence (13)

| ID | Source | Observation | Confidence |
| --- | --- | --- | --- |
| E1 | image-01 | 十八盘全景：V 形峡口，盘道自下而上多次折转、两侧崖壁与松林，谷底可见红亭（对松亭）。用于确定峡口大形与海拔递进。 | estimated |
| E2 | image-02 | 升仙坊：两柱单门石坊跨路，额板红字“升仙坊”（旧式右起：坊仙升），其上五斗、石雕庑殿顶，柱脚滚墩石；左侧石栏，右侧铁扶手；坊后紧十八继续陡上。 | measured |
| E3 | image-04 | 南天门正面：城台朱红墙、条石券门、门额“南天门”及左右楹联；城台上摩空阁三间、黄琉璃瓦重檐歇山顶；两侧红墙翼墙带垛口；石阶直抵门前。 | measured |
| E4 | image-06 | 南天门近景：券石分段（灰白相间）、门额贴金匾、青绿底金字竖联；上层两窗中门；重檐屋顶与戗脊轮廓。 | measured |
| E5 | image-05 | 峡口仰视：十八盘陡直上挂，两侧飞龙岩/翔凤岭高崖夹峙，南天门在峡口尽头；紧十八无明显缓段。 | estimated |
| E6 | image-03 | 南天门城楼远望：城台与山体、天街遗迹关系；用于确定山顶台地规模（estimated）。 | estimated |
| E7 | https://shandong-chorography.org/database/c91/section/6/article/37/ | 《泰山区志》“十八盘”：慢十八 393 级、不紧不慢（又）十八 767 级、紧十八 473 级，共 1633 级，约 0.8 公里；1956 年拓宽台阶、重建护墙、增设铁栏扶手及休息台。 | measured |
| E8 | https://shandong-chorography.org/database/b9/section/1/article/142/ | 《泰山志》“十八盘”：开山→龙门→升仙坊→南天门三段；称“不足 1 公里升高 400 米”，岩层倾角 70–80°（岩层，不是台阶角度）；石壁题刻“天门长啸/层崖空谷/天门云梯/如登天际”；紧十八西崖迎客佛。 | measured |
| E9 | https://shandong-chorography.org/database/b9/section/13/article/468/ | 《泰安历史文化遗迹志》升仙坊：两柱单门式，宽 2.82 m，通高 4.6 m；基石长 1.82、宽 0.65、高 0.5 m；方形柱、滚墩石；门楣/额板/额枋，枋上五斗；石雕庑殿顶，大脊圆头吻，浮雕瓦垄、滴水、勾头；额题楷书“升仙坊”。 | measured |
| E10 | https://shandong-chorography.org/database/b9/section/13-newsite-3510/article/454/ | 《泰安市情》2016-2 南天门：下层东西面阔 9.65、南北进深 6.26、高 4.7 m；中辟拱门宽 3.7、高 3.25 m；上层摩空阁面阔三间 8.43、进深 5.2、通高 5.3 m，黄琉璃瓦重檐歇山顶；关帝庙 11.7×9.6×7.4 m；门额“南天门”、楹联“门辟九霄仰步三天胜迹 / 阶崇万级俯临千嶂奇观”。 | measured |
| E11 | data/v2/geo/hongmen-centerline.json | geo-v2 红门中心线 十八盘段：慢十八 219.8 m/+68.7 m、不紧不慢 264.3 m/+99.5 m、紧十八 154.5 m/+73.5 m（共 638.6 m，+241.7 m），中心线取自 OSM 十八盘两步道(way 169049691 / 1456078095)，30 m DEM 控制点校正高程。用于平面走向与三段的相对坡度。 | estimated |
| E12 | https://www.2bulu.com/mc/community/detail?id=75878172 | 两步路轨迹：十八盘起点/开山约 1128–1130 m、龙门约 1212–1216 m、南天门约 1425 m；另一文“717 m 内 1146→1420 m”。与志书 1341/1416 m 相容，提示实际爬升约 270–290 m，与“400 m”宣传口径冲突。 | measured |
| E13 | image-02 | 从照片比例量得：升仙坊处台阶净宽约 3.0–3.5 m，坊宽 2.82 m 跨路；紧十八踏步狭陡，扶手+石栏并存。慢十八照片显示更宽（5–6 m）但缺精确尺，取 estimated。 | estimated |

## Parts (13)

| ID | Name | Dimensions (m) | Position (m) | Confidence | Evidence |
| --- | --- | --- | --- | --- | --- |
| man18 | 慢十八（开山→龙门坊）石阶 | 5.3 × 70 × 349.85 | 13.5, 34.9, 245.4 | estimated | E7, E8, E13 |
| mid18 | 不紧不慢又十八（龙门坊→升仙坊）石阶 | 4.3 × 125 × 300 | -8.4, 132.4, -89.6 | estimated | E7, E8, E13 |
| tight18 | 紧十八（升仙坊→南天门）石阶 | 3.4 × 75 × 150 | -11, 232.4, -310.7 | estimated | E7, E8, E13 |
| shengxianfang | 升仙坊（两柱单门石坊） | 2.82 × 4.6 × 1.82 | -22.4, 195, -240.8 | measured | E2, E9 |
| nantianmen_chengtai | 南天门城台 | 9.65 × 4.7 × 6.26 | 0.77, 272.35, -388.55 | measured | E3, E4, E10 |
| mokongge | 摩空阁（重檐歇山，黄琉璃瓦） | 8.43 × 5.3 × 5.2 | 0.77, 277.45, -388.55 | measured | E3, E4, E10 |
| guandimiao | 关帝庙（南天门内北侧） | 11.7 × 7.4 × 9.6 | 0.77, 273.7, -401 | measured | E10 |
| cliff_east | 飞龙岩（东崖）+ 西崖 翔凤岭 | 240 × 424 × 850 | 0, 140, -25 | estimated | E1, E5, E8 |
| balustrade | 石栏板 + 望柱 + 墨绿铁扶手 | 0.42 × 1.25 × 780 | 0, 135, -5 | estimated | E2, E7, E13 |
| inscriptions | 摩崖题刻与石碑 | 1.35 × 4.1 × 0.5 | -19, 205, -250.7 | estimated | E2, E8 |
| pines | 松林 + 灌丛 + 秋色点景 | 8 × 9.5 × 8 | 0, 120, 0 | estimated | E1, E5 |
| backdrop | 远山裙（Backdrop_Foothills）+ 块体裙边 + 台地 | 800 × 130 × 1000 | 0, 60, 0 | guessed | E1, E5 |
| yingkefo | 迎客佛（紧十八西崖悬岩） | 4.5 × 7.5 × 4.5 | -12, 248, -314 | guessed | E8 |

## Assumptions

- 官方“不足 1 公里升高 400 米”与 1633 级 × 0.16–0.18 m 级高、升仙坊 1341 m、南天门 1416 m 的控制点不一致；模型以控制点为准建 270 m 爬升，400 m 作为出版口径记录，不拉高。
- 平面中心线按 OSM 十八盘真实折线走向和 0.8 km 长度取舍：自设 16 处转弯落地平台 (慢十八 7 处、不紧不慢 11 处、紧十八 4 处) 使 1633 级与 800 m 相符；每段台阶的 tread/riser 取统一设计值。
- 崖壁形态、松树位置、题刻位置与迎客佛为照片/志书导向的艺术化推定 (estimated/guessed)，非测绘。
- 南天门两侧翼墙、台地、关帝庙屋顶细部与台阶护墙式样为推定。

---
Confidence legend: **measured** — directly observed or fixed by a known dimension; **estimated** — inferred from proportions or perspective; **guessed** — not visible in the references.

## Scene statistics

- Objects: 19
- Mesh objects: 17
- Vertices: 485547
- Triangles: 324673
- Materials: 48
- Collections: 7

## GLB readback

- Container: glTF 2; generator: Khronos glTF Blender I/O v5.2.40
- Scenes: 1; nodes: 17; meshes: 17; primitives: 79; indexed triangles: 324673
- Materials: 48; textures: 72; images: 20; binary payload: 25795112 bytes

## Reference inputs

6 source file(s) were indexed. The reference images and video frames remain in the project's references/ directory; they are not embedded in the GLB.

## Export warnings

- Mesh QA: Nantianmen_GateTower has 1 degenerate face(s) (area below 1e-10 m²); remove duplicate or collapsed faces.

## Limits

This is an AI-assisted reconstruction from the supplied references. Areas never shown in the references are guesses, and the GLB does not contain reference photography. Check `plan.json` for measured, estimated, and guessed items before relying on dimensions.
