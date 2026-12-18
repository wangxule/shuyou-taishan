# 岱庙 Daimiao — M1 1:1 泰山古建筑群样板

Deliverable files: `daimiao.blend` (Blender scene) and `daimiao.glb` (self-contained glTF binary).

## Modeling plan

1:1 metric reconstruction of the 岱庙 temple complex: full main axis 遥参亭→岱庙坊→正阳门→配天门→仁安门→天贶殿→后寝宫→厚载门, walled city 405.7×236.7 m, 汉柏院/东御座/唐槐院/雨花道院/后花园, corridor ring, 天贶殿 walk-in interior (statue, mural band, caissons, ceiling). Fully procedural bpy build from generated textures; dimensions from 泰山志/泰安市志 + Esri z19 satellite measurement.

## Scale

- Status: **known**
- Basis: 官方/志书公制尺寸（《泰山志》1·岱庙 / 《泰安市志》3·880 / 泰山管委官网）给出城垣 405.7×236.7 m 及逐座建筑面阔/进深/通高；院落到建筑中心距离以 Esri World Imagery z19 正射（0.241 m/px）量测。1 unit = 1 m。
- Unit: m

## Evidence (14)

| ID | Source | Observation | Confidence |
| --- | --- | --- | --- |
| E01 | image-01 | 鸟瞰：完整中轴 遥参亭—岱庙坊—正阳门—天贶殿—后寝宫—厚载门，城垣围合，三路院落；天贶殿重檐庑殿居后部高台，城垣四角有角楼。 | measured |
| E02 | image-08 | 天贶殿正面：面阔九间，重檐庑殿黄琉璃瓦，正中竖匾『宋天贶殿』，前檐红柱廊与三交六椀菱花隔扇；露台前天铁香炉；两侧方形重檐御碑亭；明间门洞可见殿内神像与供桌。 | measured |
| E03 | image-04 | 正阳门：城台三券门（中门敞红门扇），城台顶 5 间单檐歇山黄瓦五凤楼，24 根明柱，墨线大点金彩画；城墙灰砖、顶有城堞，城台两侧有掖门。 | measured |
| E04 | image-02 | 岱庙坊：四柱三间三楼石坊，浮雕、石狮、抱鼓石，柱上刻联；石坊后即正阳门红色城台。 | measured |
| E05 | image-03 | 岱庙坊近景：中楼高、次楼低，歇山仿木石构，螭吻、斗拱、匾『岱庙坊』和柱联文字可读（南面：峻极于天…／帝出乎震…）。 | measured |
| E06 | image-06 | 铜亭（金阙）：方形 4 柱、重檐歇山，铜色（鎏金剥蚀），坐于石台基上；高约 5.6 m。 | measured |
| E07 | image-05 | 汉柏院汉柏：2 株粗大扭结主干、枯干与新枝并存，树冠高约 11-13 m，围以汉白玉栏板。 | estimated |
| E08 | image-07 | 秦泰山刻石（东御座）：残石嵌于碑亭/碑龛内，拓片 10 字可见；现存 7 完整字+3 残字。本次以东御座院内小碑亭示意，不擅刻伪造全文。 | estimated |
| E09 | image-09 | Esri z19 正射卫星（0.241 m/px）：量得城垣 405.7 m 南北×236.7 m 东西；主轴线相对真北偏西 7.2°；逐座屋顶中心位置（以正阳门为原点，沿轴坐标）：配天门 -101 m、仁安门 -160 m、天贶殿 -278 m、后寝宫 -321 m、厚载门 -388 m、遥参亭正殿 +84 m；屋顶色块 197×121 px ≈ 47.5×29.2 m（天贶殿）。 | measured |
| E10 | image-10 | 带 100 px 坐标网格的总览卫星：城垣轴线全长 ~1680 px→405 m；城垣宽 ~985 px→237 m；遥参亭前庭在城垣南侧 ~460 px（≈111 m）外，遥参亭本院长 66 m。 | measured |
| E11 | image-01 | 《泰山志》1·岱庙：‘庙南北长406米，东西宽237米…城墙下宽17.9米，上宽10.8米，残存最高处8.2米’。天贶殿 43.67×17.18 m、台基 49.82×35.2 m、露台 29.5×21.85 m、通高22.3 m、60 柱柱径0.78 m、前廊柱距1.48 m，壁画高3.3 m 长62 m。 | measured |
| E12 | image-08 | 《泰山志》《泰安市志》：配天门5间 25.35×10.5 m 通高11.1 m；仁安门5间 25.25×11.15 m 通高11 m；后寝宫5间 23.1×13.27 m 通高11.7 m；东西寝殿 12.7×9.45 m 通高9.6 m；正阳门门洞宽4.03/进深17.7 m、五凤楼高11 m 总高19 m；遥参亭正殿 19.15×11.4 m 通高11.9 m、南山门 12.95×5.8 m 通高7.6 m；岱庙坊宽9.8 m 深3 m 高约11.3 m。 | measured |
| E13 | image-10 | 卫星判读侧院位置（沿轴 z、横向 x，m）：汉柏院 x42..100 / z66..130，东御座 x52..102 / z−152..−94，唐槐院 x−100..−42 / z66..130，雨花道院 x−100..−56 / z−152..−96；御碑亭在露台前两侧 (±25,−21)；后花园铜亭、铁塔在 z≈−160 两侧。 | estimated |
| E14 | image-08 | 天贶殿内部：正中泰山神坐像高4.4 m（冕旒、衮袍、持圭），龛上『配天作镇』匾，门内『大德曰生』匾；明间/次间藻井，其余天花板绘金龙；东、北、西三面墙壁画《泰山神启跸回銮图》3.3×62 m；供桌铜五供。 | estimated |

## Parts (16)

| ID | Name | Dimensions (m) | Position (m) | Confidence | Evidence |
| --- | --- | --- | --- | --- | --- |
| citywall | 城垣 + 城堞 + 角楼 + 八门 | 236.7 × 8.2 × 405.7 | 0, 0, 0 | measured | E01, E03, E09, E11 |
| yaocanting | 遥参亭前庭（南山门/正殿/东西配殿/仪门/北山门） | 52 × 12 × 66.2 | 0, 0, 280.5 | measured | E01, E10, E12 |
| daimiaofang | 岱庙坊（四柱三间三楼石坊） | 9.8 × 11.3 × 3 | 0, 0, 228 | measured | E04, E05, E12 |
| yaocanfang | 遥参坊（四柱三间石坊）+ 铁狮 | 10.6 × 7.6 × 1.4 | 0, 0, 321 | estimated | E10, E12 |
| zhengyangmen | 正阳门城台 + 五凤楼 | 48 × 19 × 20 | 0, 0, 193.9 | measured | E03, E12 |
| peitianmen | 配天门 | 25.35 × 11.1 × 10.5 | 0, 0, 96.3 | measured | E12 |
| renanmen | 仁安门 | 25.25 × 11 × 11.15 | 0, 0, 35.9 | measured | E12 |
| tiankuang | 天贶殿 exterior：重檐庑殿 + 台基/露台/石栏 | 49.82 × 22.3 × 35.2 | 0, 0, -80.8 | measured | E02, E11 |
| tiankuang_interior | 天贶殿 interior（神像/神龛/藻井/壁画/供桌） | 43.2 × 6.85 × 17.2 | 0, 2.65, -80.8 | estimated | E02, E14 |
| houqin | 后寝宫 + 东西寝殿 + 垂花门 | 23.1 × 11.7 × 13.27 | 0, 0, -126.5 | measured | E11, E12 |
| houzai | 厚载门 · 望岳阁 | 22 × 15.9 × 20 | 0, 0, -193.9 | estimated | E09, E12 |
| corridors | 环廊（三面 + 南接仁安门） | 67.2 × 4 × 144 | 0, 0, -42 | estimated | E01, E09 |
| side_courts | 汉柏院 / 东御座 / 唐槐院 / 雨花道院 | 176 × 8 × 180 | 0, 0, 0 | estimated | E01, E09, E13 |
| backgarden | 后花园：铜亭金阙 + 铁塔 | 4.45 × 5.6 × 3.27 | 48, 1.35, -160 | measured | E06, E13 |
| pavilions | 御碑亭×2 / 扶桑石 / 阁老池 / 孤忠柏 / 香炉 | 6.2 × 7.9 × 6.2 | 24.6, 0, -21 | estimated | E02, E14 |
| trees_steles | 古柏古槐 80+ / 石碑 30+ / 石狮铜狮 | 200 × 14 × 380 | 0, 0, 0 | estimated | E05, E07, E13 |

## Reference camera (optional)

- Position (m): 9, 12.5, -13
- Look at (m): 0, 11, -80.8
- Focal length: 44.6 mm
- Sensor width: 36 mm
- Confidence: estimated; source: hero 04_tiankuang_front (EEVEE, 1600×900, hFov 44°)
- Notes: 天贶殿正面 3/4 参考机位；fov 换算自 44° 水平视场。

## Assumptions

- 主轴线相对真北偏西约 7.2°（卫星实测）；按合同 +X 东/+Z 南 约定把场地主轴对齐 −Z（纯旋转，尺寸不变）。
- 官方 405.7 m 仅指城垣本体；遥参亭（66.2 m）+ 岱庙坊前导段位于城垣以南，全包络 527.3 m。
- 院落到建筑中心的间距以 z19 卫星配准（±3 m）；侧院配殿、廊庑、树石、内部装修为形制推定。
- 天贶殿神像 4.4 m、藻井、壁画为艺术复原（程序生成），不是文物扫描；壁画纹样为示意。
- 屋顶为曲面屋面+瓦纹贴图+脊线/脊兽几何，未逐瓦建模；树冠低面数。

---
Confidence legend: **measured** — directly observed or fixed by a known dimension; **estimated** — inferred from proportions or perspective; **guessed** — not visible in the references.

## Scene statistics

- Objects: 33
- Mesh objects: 20
- Vertices: 349560
- Triangles: 467081
- Materials: 68
- Collections: 10

## GLB readback

- Container: glTF 2; generator: Khronos glTF Blender I/O v5.2.40
- Scenes: 1; nodes: 32; meshes: 20; primitives: 252; indexed triangles: 467081
- Materials: 68; textures: 115; images: 112; binary payload: 30960252 bytes

## Reference inputs

10 source file(s) were indexed. The reference images and video frames remain in the project's references/ directory; they are not embedded in the GLB.

## Limits

This is an AI-assisted reconstruction from the supplied references. Areas never shown in the references are guesses, and the GLB does not contain reference photography. Check `plan.json` for measured, estimated, and guessed items before relying on dimensions.
