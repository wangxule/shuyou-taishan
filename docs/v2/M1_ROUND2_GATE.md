# M1 第二轮返修验收记录（R2）

**状态：R2 机器验收通过；等待用户视觉验收。未进入 25 景批量。**

依据用户 2026-12-18 对 R1 的反馈（材质/树/建筑/碑刻/神像仙气；去 v2 概念直接覆盖主站），本轮返修了三件 1:1 样板并把新 1:1 首页立为主站。R1 记录见 [M1_GATE.md](M1_GATE.md)（已被本轮取代）。

## 1. 用户反馈逐项回应

| 反馈 | 本轮做了什么 | 证据 |
| --- | --- | --- |
| **材质精细逼真** | 三件 GLB 重做 PBR：Daimiao 0→44 normalTexture、0→15 metallicRoughness、112 内嵌图；Hongmen 60 normal / 28 roughness / 157 图；Shibapan 从 0 贴图→38 baseColor / 34 normal / 72 textures / 3 叶卡 alpha MASK。含瓦、砖、红墙、木、金、铜、铁、石、汉白玉、树皮、草、苔、水渍、风化、裂隙。 | `node scripts/v2/audit-glb.mjs`；[daimiao-model.md](../../research/v2/daimiao-model.md)、[hongmengong-model.md](../../research/v2/hongmengong-model.md)、[shibapan-model.md](../../research/v2/shibapan-model.md) 的 R2 段 |
| **树木逼真** | 团块树冠全部退场：弯曲主干+板根/树瘤+2–3级枝+**alpha 叶簇卡**；Daimiao 汉柏/古槐/松，Hongmen 古柏/松/槐、紫藤，Shibapan 150 近景松+260 远景松（每棵约 43 个针叶喷片）。 | 上述研究记录；GBL alphaMode MASK 统计；hero 04/08、cameras/overview 等 |
| **建筑精致** | Daimiao 3D 瓦垄加密（0.42m 间距，起伏，+约10万 tris）、脊兽/瓦当/滴水、斗拱、格扇、彩画、柱础、御碑亭、廊核等；Hongmen 屋顶瓦件/斗拱/彩画重绘；Shibapan 南天门重檐加 **108 个瓦当端 + 38 组斗拱**，升仙坊加石瓦。 | `models/v2/projects/*/build.py`、R2 hero renders、compare-03/02 |
| **石刻/碑记严格还原** | 独立 [inscription-audit](<../../research/v2/inscriptions.md>) 逐项核字、读向、版式；三个模型按审计改字/改序/增补/删伪：Daimiao「岱廟」楼匾右起、「正陽門」石额、「宋天貺殿」、「天下歸仁」、「泰山第一行宮」、「資生普潤」、岱庙坊删假匾、柱联繁体；Hongmen 紅門/飛雲閣/紅門宮/瞻巖初步/孔子登臨處/天階 right-to-left 繁体，补红门宫坊联/天阶坊联/一天门两碑/飞云阁三额；Shibapan 南天門改右起繁体、15 条崖刻按 tsgw 石刻库移位、删 4 通无据石碑。 | `research/v2/inscriptions.md`；各项目 `*-inscriptions.md`/model.md；布局 `inscriptions[]` |
| **神像更精致、仙气飘飘** | Daimiao：4.4m 泰山神重塑（五官/须髯/冕冠 60 珠旒/层叠袍褶/持圭/龙首扶手/须弥座）、4 侍从、5m 背光+光晕、香烟卡、46 光点、4 幡、宫灯、烛焰；Hongmen：元君重塑（凤冠/五官/ robes/玉如意/莲座）+2 位侍者+双光环+火焰背光+五供+幔帐+云山壁画；网页 viewer 加入室内氛围层（2 光晕、3 光柱、暖点光、96 香烟粒子、110 微尘）。 | `renders/hero/16/17`、`cameras/interior.png`、[home-1440-daimiao-deity.png](screenshots/home-1440-daimiao-deity.png)、[home-1440-hongmengong-interior.png](screenshots/home-1440-hongmengong-interior.png) |
| **不要 v2 概念，直接覆盖主站** | `#/` 就是新的 1:1 世界+三件精雕；旧 HomePage 不再引入；没有 `06 v2 预览` 导航。`#/v2`→`#/`，`#/v2?pilot=`→`#/pilot/<id>`，`#/home`→`#/`。改 title/README/导航/按钮文案：首批开放 / 精雕 / DATA CARD；可见文本与 aria/title/alt 扫描无 v2/M1/v1/PREVIEW。 | [PREVIEW.md](PREVIEW.md)；`src/App.tsx`, `src/lib/hash.ts`, `src/components/SiteHeader.tsx` |

## 2. 最终资产与尺度

| 样板 | GLB 大小/三角面 | 材质/贴图 | 机位 | 尺度（未改） |
| --- | --- | --- | --- | --- |
| 岱庙 | 31,171,452 B · 467,081 tris（布局统计） · 652,164 verts | 68 材质 · 112 图 · 44 normal · 15 roughness-metal · 5 emissive | 17 | 城垣 405.7×236.7m；遥参亭/坊外扩总 527.3×236.7×24.55m |
| 红门宫 | 22,721,980 B · 176,938 tris · 277,439 verts | 84 材质 · 157 图 · 60 normal · 28 roughness-metal · 6 emissive | 6 | 86×116×20.9m；飞云阁门洞 2.95×2.60×11m |
| 十八盘 | 25,870,364 B · 324,673 tris · 568,839 verts | 48 材质 · 20 图/72 textures · 38 baseColor · 34 normal · 3 alpha MASK | 14 | 1633 级（393/767/473）；799.85m；+270m（400m 文献另记） |

**总**：三件共 79,763,796 B、968,692 tris；全部内嵌贴图，无外链。尺度、坐标系、路网与 1:1 无垂直夸张均未变。

## 3. 验证

- `npm run validate:v2`：**71 checks / 0 failures**；`node scripts/v2/validate-geo.mjs`：**68 PASS / 0 FAIL**。
- `npm run typecheck`：0 错误；`npm run build`：通过（约 1.12 MB JS / 110 kB CSS）。
- Playwright（Chromium，1440×900 / 390×844）：新主页与三 tab 加载成功；无 console error / pageerror / requestfailed；无横向溢出；tab 与机位 17/6/14 可达；Daimiao 神像近景的遮挡 bug 已修（根因：OrbitControls `minDistance`/`maxPolarAngle` 把相机推到格扇外；`orbit.minDistance` 15→2.0，9 个违规机位等效调整，17/17 合规）。
- 可见文本扫描：`#/` 与三 tab 内 **v2 / M1 / v1 / PREVIEW / 预览 0 命中**（并删掉 layout.notes 中残留的 `web-v2`、`research/v2` 等开发路径）。
- 生产构建 preview 已验证（web-v2，4181）；新截图 `docs/v2/screenshots/home-*.png` 全部按 R2 模型重拍（1440×900 与 390×844）。
- 独立审计：`research/v2/inscriptions.md`（D-/H-/S- 逐条、A/B/C 证据等级、异说/无法确认列）；本轮据其修正；**不可证实的碑文未硬写**（如秦刻石只 10 字；宣和/封祀坛仅名或节录；4 通无据石碑删除）。

## 4. 新截图（本轮）

- [home-1440-hero.png](screenshots/home-1440-hero.png) / [home-390-hero.png](screenshots/home-390-hero.png)
- [home-1440-world.png](screenshots/home-1440-world.png) / [home-390-world.png](screenshots/home-390-world.png)
- [home-1440-pilot-daimiao.png](screenshots/home-1440-pilot-daimiao.png) · [home-1440-daimiao-deity.png](screenshots/home-1440-daimiao-deity.png) · [home-1440-daimiao-interior.png](screenshots/home-1440-daimiao-interior.png)
- [home-1440-pilot-hongmengong.png](screenshots/home-1440-pilot-hongmengong.png) · [home-1440-hongmengong-interior.png](screenshots/home-1440-hongmengong-interior.png)
- [home-1440-pilot-shibapan.png](screenshots/home-1440-pilot-shibapan.png) · [home-1440-shibapan-tight18.png](screenshots/home-1440-shibapan-tight18.png)
- 机位/参考对照见 `home-1440-*.png` 其余文件。

## 5. 仍需诚实说明

- **不是扫描级写实**：神像/壁画是程序化艺术复原（没有可用的现场高精度照片/扫描）；面庞与衣褶有雕塑感但非真人级。斗拱仍简化、瓦垄是几何起伏+贴图非逐瓦逐件；树冠用 alpha 叶卡（近看有卡片感）；远景/崖壁 2.4m 网格仍略碎。
- 证据冲突：十八盘 400m 说 vs 控制点 270m（不拉伸）；「如登天」3字 vs 泰山志「如登天际」；「千嶂/千障」等异文保留在 layout flags。
- 旧 `#/route` 26站长卷仍是 v1 数据模型（导航保留红门御道为已有内容入口）；本轮只重做了首页与三件 1:1 精雕；25 景批量与新游览引擎尚未开始。
- **等待用户验收**：若认可本轮，回复通过，才进入 25 景批量；否则按具体项目返修。
