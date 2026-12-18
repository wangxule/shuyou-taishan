# 数游泰山 · 媒体版权与来源致谢（CREDITS）

> 最后更新：2026-12-18 · 采集与整理：media-collector（task-2）
> 配套元数据：`data/media.json`；采集笔记与证据：`research/media-notes.md`

## 0. 一句话区分

- **本项目原创代码与自建内容（MIT）**：本仓库自行编写的应用代码、三维模型与脚本等，按 MIT 许可使用（见第 1 节）。
- **第三方媒体（版权归原权利人）**：`media/` 下的官方景点图片、官方导览图、官方视频及其封面、B 站视频封面等，**仅用于非商业演示与学习，不构成再许可，不得商用或再分发**（见第 2 节）。

---

## 1. 本项目原创 / MIT 代码

除非文件内另有说明，以下由本项目原创的部分以 **MIT License** 提供（若仓库根目录后续补充 `LICENSE` 文件，以该文件为准）：

| 范围 | 说明 | 许可 |
|---|---|---|
| `app/**`、`scripts/**`、`package.json` 等应用源码 | 界面、Three.js 场景、路线导览与构建脚本等项目原创代码 | MIT |
| `models/**`、`models/model-meta.json` | 本项目自建/程序生成的三维模型与材质数据 | MIT |
| `data/stops.json`、`data/route-info.json` 等自撰整理数据 | 依据公开资料整理的景点文案与结构化数据（引用的原文表述见来源字段） | MIT（数据整理部分） |
| `data/terrain*.json`、`data/route-profile.json`、`media/terrain/**` | 由公开 DEM / 卫星影像（AWS Terrain Tiles、Esri World Imagery）生成的派生数据，来源说明见 `research/terrain.md` | 项目原创部分 MIT；底层影像与高程数据权利归各自提供方 |
| `docs/CREDITS.md`、`research/media-notes.md` 等自撰文档 | 本项目原创文字 | MIT |

> 说明：MIT 许可**只覆盖本项目原创部分**，不覆盖第 2 节所列任何第三方媒体。MIT 代码许可不等于对第三方图片/视频/地图的转授权。

---

## 2. 第三方媒体（版权归原权利人；仅非商业演示与学习，不作再许可）

**统一使用限制**：以下全部媒体版权归原作者/原机构所有，未取得商业授权。本项目仅将其用于**非商业的演示与学习**，**不作任何形式的再许可**；不得商用、不得二次分发、不得用于训练或再发布。若需正式上线或商用，请逐项联系原权利人取得授权，或替换为自有/已授权素材。

### 2.1 泰山景区官网景点实景图（39 张）

来源机构：**泰山风景名胜区管理委员会（泰山景区官网，https://tsgw.taian.gov.cn）**。获取日期：2026-12-18（首轮 30 张；同日增补 9 张，来自《云步桥和仙人桥》《醉心石和壶天阁的双层谷》《题诗、题联石刻》3 个官网页面）。原图来自以下官网文章页（逐项列于表格「来源页」），访问题名与正文段落用于判定图片内容。处理方式：长边等比缩放至 1200 px（Lanczos）、JPEG q88；另存 480 px 缩略图于 `media/thumbs/`。

| # | 文件 | 标题 | 来源页 | 原图 URL | 说明 |
|---|---|---|---|---|---|
| 1 | `media/images/daimiao-1.jpg` | 岱庙全景 | [《岱庙（景点介绍）》](https://tsgw.taian.gov.cn/art/2021/6/13/art_198322_10286362.html) | [原图](https://tsgw.taian.gov.cn/picture/0/ff3c63b384834f45a0b253c609500a71.jpg) | 官网《岱庙（景点介绍）》开篇配图，自岱庙上空远眺泰山。 |
| 2 | `media/images/daimiao-2.jpg` | 遥参坊（岱庙前庭） | [《岱庙（景点介绍）》](https://tsgw.taian.gov.cn/art/2021/6/13/art_198322_10286362.html) | [原图](https://tsgw.taian.gov.cn/picture/0/682610ad93e3418ab63b1fa71b4a6f24.jpg) | 官网《岱庙（景点介绍）》遥参亭一节配图，画面为遥参坊。 |
| 3 | `media/images/daimiao-3.jpg` | 岱庙坊 | [《岱庙（景点介绍）》](https://tsgw.taian.gov.cn/art/2021/6/13/art_198322_10286362.html) | [原图](https://tsgw.taian.gov.cn/picture/0/0d38b141a1cb4e89888607384fa47d81.jpg) | 官网《岱庙（景点介绍）》岱庙坊一节配图。 |
| 4 | `media/images/daimiao-4.jpg` | 岱庙正阳门 | [《岱庙（景点介绍）》](https://tsgw.taian.gov.cn/art/2021/6/13/art_198322_10286362.html) | [原图](https://tsgw.taian.gov.cn/picture/0/10f3c35b6f0a490da722b06933778400.jpg) | 官网《岱庙（景点介绍）》正阳门一节配图。 |
| 5 | `media/images/daimiao-5.jpg` | 岱庙汉柏 | [《岱庙（景点介绍）》](https://tsgw.taian.gov.cn/art/2021/6/13/art_198322_10286362.html) | [原图](https://tsgw.taian.gov.cn/picture/0/87386a74508a48edbbc526e7c73d8ed3.jpg) | 官网《岱庙（景点介绍）》汉柏一节配图。 |
| 6 | `media/images/daimiao-6.jpg` | 岱庙铜亭（金阙） | [《岱庙（景点介绍）》](https://tsgw.taian.gov.cn/art/2021/6/13/art_198322_10286362.html) | [原图](https://tsgw.taian.gov.cn/picture/0/7951aacee35a43f28e04a9e27655cba8.jpg) | 官网《岱庙（景点介绍）》铜亭一节配图。 |
| 7 | `media/images/daimiao-7.jpg` | 秦泰山刻石（李斯碑） | [《岱庙（景点介绍）》](https://tsgw.taian.gov.cn/art/2021/6/13/art_198322_10286362.html) | [原图](https://tsgw.taian.gov.cn/picture/0/649e67e0a055497fbbcf92747868f33d.jpg) | 官网《岱庙（景点介绍）》秦泰山刻石一节配图。 |
| 8 | `media/images/daimiao-8.jpg` | 宋天贶殿 | [《岱庙（景点介绍）》](https://tsgw.taian.gov.cn/art/2021/6/13/art_198322_10286362.html) | [原图](https://tsgw.taian.gov.cn/picture/0/cf396ebc819847b29f550ee185c6b83b.jpg) | 官网《岱庙（景点介绍）》宋天贶殿一节配图。 |
| 9 | `media/images/guandimiao-1.jpg` | 关帝庙 | [《红门游览线（景点介绍）》](https://tsgw.taian.gov.cn/art/2021/5/26/art_198322_10286095.html) | [原图](https://tsgw.taian.gov.cn/picture/0/f695602fd5fe41709fd6872d5f99be21.jpg) | 官网《红门游览线（景点介绍）》关帝庙一节配图。 |
| 10 | `media/images/hongmengong-1.jpg` | 红门宫 | [《红门游览线（景点介绍）》](https://tsgw.taian.gov.cn/art/2021/5/26/art_198322_10286095.html) | [原图](https://tsgw.taian.gov.cn/picture/0/73ffa93bffaf4b8495b2109e233a00aa.jpg) | 官网《红门游览线（景点介绍）》红门宫一节配图。 |
| 11 | `media/images/jingshiyu-1.jpg` | 经石峪《金刚经》摩崖刻石 | [《红门游览线（景点介绍）》](https://tsgw.taian.gov.cn/art/2021/5/26/art_198322_10286095.html) | [原图](https://tsgw.taian.gov.cn/picture/0/6c396ba0c8614964954caa430729bf6f.jpg) | 官网《红门游览线（景点介绍）》经石峪一节配图。 |
| 12 | `media/images/zhongtianmen-1.jpg` | 中天门 | [《红门游览线（景点介绍）》](https://tsgw.taian.gov.cn/art/2021/5/26/art_198322_10286095.html) | [原图](https://tsgw.taian.gov.cn/picture/0/5a1c07d4911349fb961cbeb964934e45.jpg) | 官网《红门游览线（景点介绍）》中天门一节配图。 |
| 13 | `media/images/wudafusong-1.jpg` | 五大夫松 | [《红门游览线（景点介绍）》](https://tsgw.taian.gov.cn/art/2021/5/26/art_198322_10286095.html) | [原图](https://tsgw.taian.gov.cn/picture/0/7397c922e4c64e22b3ecf9454b7bf646.jpg) | 官网《红门游览线（景点介绍）》五大夫松一节配图。 |
| 14 | `media/images/wangrensong-1.jpg` | 望人松 | [《红门游览线（景点介绍）》](https://tsgw.taian.gov.cn/art/2021/5/26/art_198322_10286095.html) | [原图](https://tsgw.taian.gov.cn/picture/0/721f655b4e2b4b55b90408a00af81687.jpg) | 官网《红门游览线（景点介绍）》望人松一节配图。 |
| 15 | `media/images/shibapan-1.jpg` | 十八盘 | [《红门游览线（景点介绍）》](https://tsgw.taian.gov.cn/art/2021/5/26/art_198322_10286095.html) | [原图](https://tsgw.taian.gov.cn/picture/0/4ac625a9c8f24b52966f59e6de9799a9.jpg) | 官网《红门游览线（景点介绍）》十八盘一节配图（竖构图）。 |
| 16 | `media/images/shengxianfang-1.jpg` | 升仙坊 | [《红门游览线（景点介绍）》](https://tsgw.taian.gov.cn/art/2021/5/26/art_198322_10286095.html) | [原图](https://tsgw.taian.gov.cn/picture/0/28c6534d330d4436967a92b302800d42.jpg) | 官网《红门游览线（景点介绍）》升仙坊一节配图。 |
| 17 | `media/images/nantianmen-1.jpg` | 南天门 | [《红门游览线（景点介绍）》](https://tsgw.taian.gov.cn/art/2021/5/26/art_198322_10286095.html) | [原图](https://tsgw.taian.gov.cn/picture/0/39403f34d7894ee4b32cb47fe38b73d8.jpg) | 官网《红门游览线（景点介绍）》南天门一节配图。 |
| 18 | `media/images/hongmengong-2.jpg` | 红门宫（古建筑） | [泰山世界地质公园《古建筑》](https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320987.html) | [原图](https://tsgw.taian.gov.cn/picture/0/790aa38b99da48f886e508bbcf4712ae.png) | 官网泰山世界地质公园《古建筑·红门宫》配图。 |
| 19 | `media/images/guandimiao-2.jpg` | 关帝庙（古建筑） | [泰山世界地质公园《古建筑》](https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320986.html) | [原图](https://tsgw.taian.gov.cn/picture/0/f93f3b9022624bfca2a94ef49570c3c9.png) | 官网泰山世界地质公园《古建筑·关帝庙》配图。 |
| 20 | `media/images/doumugong-1.jpg` | 斗母宫 | [泰山世界地质公园《古建筑》](https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320985.html) | [原图](https://tsgw.taian.gov.cn/picture/0/0bce6bd5c70b4887b76d05481404b304.png) | 官网泰山世界地质公园《古建筑·斗母宫》配图。 |
| 21 | `media/images/doumugong-2.jpg` | 斗母宫及盘道全景 | [泰山世界地质公园《古建筑》](https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320985.html) | [原图](https://tsgw.taian.gov.cn/picture/0/750e3320495d4c6c8a26d0ee0076abc2.png) | 官网泰山世界地质公园《古建筑·斗母宫》配图，俯瞰斗母宫一带盘道。 |
| 22 | `media/images/wudafusong-2.jpg` | 五松亭 | [泰山世界地质公园《古建筑》](https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320984.html) | [原图](https://tsgw.taian.gov.cn/picture/0/a0fdc085414b48afbe936be7adea57ab.png) | 官网泰山世界地质公园《古建筑·五松亭》配图。 |
| 23 | `media/images/nantianmen-2.jpg` | 南天门 | [泰山世界地质公园《古建筑》](https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320983.html) | [原图](https://tsgw.taian.gov.cn/picture/0/41280495665340f6a4f659771ef2628d.png) | 官网泰山世界地质公园《古建筑·南天门》配图。 |
| 24 | `media/images/nantianmen-3.jpg` | 南天门（云海远眺） | [泰山世界地质公园《古建筑》](https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320983.html) | [原图](https://tsgw.taian.gov.cn/picture/0/f4371ae1909f4a35a1927528c44cd231.png) | 官网泰山世界地质公园《古建筑·南天门》配图。 |
| 25 | `media/images/bixiaci-1.jpg` | 碧霞祠 | [泰山世界地质公园《古建筑》](https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320982.html) | [原图](https://tsgw.taian.gov.cn/picture/0/3abef4cc9fae4f95af418424f2e6b8c5.png) | 官网泰山世界地质公园《古建筑·碧霞祠》配图。 |
| 26 | `media/images/bixiaci-2.jpg` | 碧霞祠全景 | [泰山世界地质公园《古建筑》](https://tsgw.taian.gov.cn/art/2026/3/23/art_363608_10320982.html) | [原图](https://tsgw.taian.gov.cn/picture/0/3c281304f5a24f70aab1d0d2f17b20fa.png) | 官网泰山世界地质公园《古建筑·碧霞祠》配图。 |
| 27 | `media/images/yuhuangding-1.jpg` | 玉皇顶岩体 | [泰山世界地质公园《地质遗产》](https://tsgw.taian.gov.cn/art/2026/1/21/art_363473_10320291.html) | [原图](https://tsgw.taian.gov.cn/picture/0/f972aa3bcbff4fe391ef297f85bfe8eb.png) | 官网泰山世界地质公园《地质遗产·玉皇顶岩体》配图（地质岩体，非玉皇庙建筑）。 |
| 28 | `media/images/riguanfeng-1.jpg` | 拱北石 | [泰山世界地质公园《地质遗产》](https://tsgw.taian.gov.cn/art/2026/1/21/art_363473_10320288.html) | [原图](https://tsgw.taian.gov.cn/picture/0/6c8745e68aef4ddeb12b218b260d0a8a.png) | 官网泰山世界地质公园《地质遗产·拱北石》配图。 |
| 29 | `media/images/tangmoya-1.jpg` | 唐摩崖《纪泰山铭》 | [《石阙、碑碣、摩崖碑》](https://tsgw.taian.gov.cn/art/2021/6/16/art_162237_10286435.html) | [原图](https://tsgw.taian.gov.cn/picture/0/37b39af6a30c4d70878de6ca9129a338.jpg) | 官网《石阙、碑碣、摩崖碑》唐摩崖一节配图。 |
| 30 | `media/images/riguanfeng-2.jpg` | 拱北石日出云海 | [《泰山奇观》](https://tsgw.taian.gov.cn/art/2022/4/2/art_162237_10294914.html) | [原图](https://tsgw.taian.gov.cn/picture/0/7c59908660804a20a7bd04f1b3f43233.jpg) | 官网《泰山奇观》日出段配图；画面左下可见“拱北石”刻石，为拱北石日出云海实景；与 riguanfeng-1 为同一地标的不同视角。 |
| 31 | `media/images/yunbuqiao-1.jpg` | 云步桥·云桥飞瀑 | [《云步桥和仙人桥》](https://tsgw.taian.gov.cn/art/2018/5/16/art_363469_10321322.html) | [原图](https://tsgw.taian.gov.cn/picture/0/a45c170ab384485ea6daa38bb2027206.png) | 官网《云步桥和仙人桥》第 1 张配图：云步桥与云桥飞瀑。 |
| 32 | `media/images/yunbuqiao-2.jpg` | 云步桥（石桥与盘道） | [《云步桥和仙人桥》](https://tsgw.taian.gov.cn/art/2018/5/16/art_363469_10321322.html) | [原图](https://tsgw.taian.gov.cn/picture/0/c8e15f2c4a8a4dd39279b178d851aa12.png) | 官网《云步桥和仙人桥》第 2 张配图：石桥、台阶盘道与飞瀑。 |
| 33 | `media/images/yunbuqiao-3.jpg` | 云桥飞瀑（近景） | [《云步桥和仙人桥》](https://tsgw.taian.gov.cn/art/2018/5/16/art_363469_10321322.html) | [原图](https://tsgw.taian.gov.cn/picture/0/5b4479365419434ca6b989d6dcbacd20.png) | 官网《云步桥和仙人桥》第 3 张配图：断崖飞瀑近景。 |
| 34 | `media/images/hutian-1.jpg` | 壶天阁（山门） | [《醉心石和壶天阁的双层谷》](https://tsgw.taian.gov.cn/art/2018/5/5/art_363469_10321318.html) | [原图](https://tsgw.taian.gov.cn/picture/0/5a8441d022e84cf5b4a879e6c4df1067.png) | 官网《醉心石和壶天阁的双层谷》第 5 张配图：壶天阁山门。 |
| 35 | `media/images/hutian-2.jpg` | 壶天阁（盘路石阶） | [《醉心石和壶天阁的双层谷》](https://tsgw.taian.gov.cn/art/2018/5/5/art_363469_10321318.html) | [原图](https://tsgw.taian.gov.cn/picture/0/7b58716356c24e54904c08aebf30d4a1.png) | 官网《醉心石和壶天阁的双层谷》第 6 张配图：盘路石阶仰视壶天阁。 |
| 36 | `media/images/hutian-3.jpg` | 壶天阁（门洞） | [《题诗、题联石刻》](https://tsgw.taian.gov.cn/art/2021/6/16/art_162237_10286433.html) | [原图](https://tsgw.taian.gov.cn/picture/0/1abff2517771414598da5b48d770756b.jpg) | 官网《题诗、题联石刻》壶天阁坊联段配图，全石拱门与石阶。 |
| 37 | `media/images/yitianmen-1.jpg` | 一天门·孔子登临处坊 | [《题诗、题联石刻》](https://tsgw.taian.gov.cn/art/2021/6/16/art_162237_10286433.html) | [原图](https://tsgw.taian.gov.cn/picture/0/5285665edd214d4f902516bb235be0bd.jpg) | 官网《题诗、题联石刻》孔子登临处坊联段配图：坊额“孔子登临处”，两侧“第一山”“登高必自”碑。 |
| 38 | `media/images/chaoyangdong-1.jpg` | 朝阳洞御风崖“万丈碑” | [《题诗、题联石刻》](https://tsgw.taian.gov.cn/art/2021/6/16/art_162237_10286433.html) | [原图](https://tsgw.taian.gov.cn/picture/0/e1f68ced35f444a79bbeea1db868ae57.jpg) | 官网《题诗、题联石刻》所载清乾隆《朝阳洞》诗刻（俗称“万丈碑”，位于朝阳洞东御风崖）；画面为摩崖诗刻，不是朝阳洞洞窟本身。 |
| 39 | `media/images/nantianmen-4.jpg` | 南天门（全景） | [《题诗、题联石刻》](https://tsgw.taian.gov.cn/art/2021/6/16/art_162237_10286433.html) | [原图](https://tsgw.taian.gov.cn/picture/0/ae6e120e5aec477794b261e4fd51734c.jpg) | 官网《题诗、题联石刻》南天门门联段配图。 |

逐项版权说明：上表 39 张图片的 `credit` 均为「泰山风景名胜区管理委员会（泰山景区官网）」，`licenseNote` 均为「第三方媒体，版权归原权利人所有；仅用于本项目非商业演示与学习，不作再许可，不得商用或再分发。」完整字段见 `data/media.json` 的 `images[]`。

### 2.2 官方导览图（1 张）

| 文件 | 标题 | 来源页 | 原图 URL | 版权/许可 |
|---|---|---|---|---|
| `media/official/taishan-guide-map.jpg` | 泰山导览图（泰山全景地图） | [泰山导览图（官网）](https://tsgw.taian.gov.cn/art/2026/2/9/art_77180_10286714.html) | [原图](https://tsgw.taian.gov.cn/picture/0/92634d383ad0477bbb2cf0a7ead9fd07.jpg) | 泰山风景名胜区管理委员会（泰山景区官网）；仅非商业演示与学习，不再许可 |

- 原图 4559×3366（CMYK JPEG，4,317,074 字节），由 `.tmp/taishan-guide-map.jpg` 用 Pillow 转 RGB 后保存为 JPEG q90（2,187,574 字节）。官网原图与本地原文件字节数一致。

### 2.3 视频（7 条；含官方 1 条 + B 站 6 条）

| # | 标题 | 作者 / 机构 | 时长 | 链接 | 本地文件 | 许可说明 |
|---|---|---|---|---|---|---|
| 1 | 新华社：世界遗产在中国｜一览众山小：泰山 | 新华社 / 中国新华新闻电视网（CNC） | 231s | [tsgw.taian.gov.cn/art/2022/7/21/art_198376_10297721.html](https://tsgw.taian.gov.cn/art/2022/7/21/art_198376_10297721.html) | `media/video/tsgw-xinhua-world-heritage.mp4` | 官方媒体视频，版权归新华社/中国新华新闻电视网（CNC）及原权利人所有；仅用于本项目非商业演示与学习，不作再许可，不得商用或再分发。 |
| 2 | 走进大美泰山 | LZM李泽民 | 359s | [www.bilibili.com/video/BV1Vx1GYCEpF](https://www.bilibili.com/video/BV1Vx1GYCEpF) | `research/video/reference-bv1vx1gycepf.mp4` | B站用户上传视频，版权归原UP主所有；仅作研究参考与学习，不纳入应用主推播放，不作再许可，不得商用或再分发。 |
| 3 | 登泰山而小天下｜1545m的独尊之行，主包带你云吸氧 | 弈恒决东 | 279s | [www.bilibili.com/video/BV1uXKS6kEKP](https://www.bilibili.com/video/BV1uXKS6kEKP) | — | B站用户上传视频，版权归原UP主所有；仅作研究参考与学习，不纳入应用主推播放，不作再许可，不得商用或再分发。 |
| 4 | 2025.08.09东岳泰山玉皇顶登顶记录 | 春秋只轉載要事L | 14032s | [www.bilibili.com/video/BV1ToYrzwEfU](https://www.bilibili.com/video/BV1ToYrzwEfU) | — | B站用户上传视频，版权归原UP主所有；仅作研究参考与学习，不纳入应用主推播放，不作再许可，不得商用或再分发。 |
| 5 | [4K航拍]泰山之巅｜五岳独尊｜王者荣耀原声 | 信标工坊 | 72s | [www.bilibili.com/video/BV1dH28YPEtt](https://www.bilibili.com/video/BV1dH28YPEtt) | — | B站用户上传视频，版权归原UP主所有；仅作研究参考与学习，不纳入应用主推播放，不作再许可，不得商用或再分发。 |
| 6 | 泰山之巅下雪了❄️瑞雪兆丰年，转发这份美好！ | 人民网 | 17s | [www.bilibili.com/video/BV1opCkzzE5Z](https://www.bilibili.com/video/BV1opCkzzE5Z) | — | B站用户上传视频，版权归原UP主所有；仅作研究参考与学习，不纳入应用主推播放，不作再许可，不得商用或再分发。 |
| 7 | 泰山，天下第一名山！ | 自然哥_ | 305s | [www.bilibili.com/video/BV1Crwwe6EMr](https://www.bilibili.com/video/BV1Crwwe6EMr) | — | B站用户上传视频，版权归原UP主所有；仅作研究参考与学习，不纳入应用主推播放，不作再许可，不得商用或再分发。 |

**重要提示**：`research/video/reference-bv1vx1gycepf.mp4` 是研究参考（B 站 UP 主 LZM李泽民《走进大美泰山》，BV1Vx1GYCEpF，qn=64，85,125,637 字节），**不作为应用主推的再分发视频**；仅本地研究比对用，不在应用中公开播放/分发。

### 2.4 视频封面（poster，7 张）

- `media/posters/bili-bv*.jpg`（6 张）：来自 B 站公开 API `view.pic` 字段（UP 主/平台视频封面），版权归原投稿者/平台所有，仅随条目索引在学习场景引用。
- `media/posters/xinhua-world-heritage.jpg`：新华社官网文章内嵌的《世界遗产在中国》官方海报（1000×1499，来自 `img-xhpfm.xinhuaxmt.com`，非视频抽帧），版权归新华社/CNC 所有。

### 2.5 仅作事实核对、未下载媒体的官方页面

- [红门游览路：最经典的登山线路](https://tsgw.taian.gov.cn/art/2019/4/28/art_198322_5665476.html)（景点名单与路线顺序）
- [泰山游览路线攻略](https://tsgw.taian.gov.cn/art/2026/4/30/art_198322_10323388.html)（官方线路图）
- [泰山石刻 · 清光绪宗室玉构题“五岳独尊”刻石](https://tsgw.taian.gov.cn/art/2023/4/13/art_322517_1472.html)（文字核对，无图）
- 官方《泰山影像》视频页（未下载）：[中华泰山 国泰民安](https://tsgw.taian.gov.cn/art/2026/3/13/art_198496_10320873.html)、[走进泰山](https://tsgw.taian.gov.cn/art/2021/5/6/art_198496_10286365.html)、[方寸之间](https://tsgw.taian.gov.cn/art/2026/4/17/art_198496_10322695.html)
- 泰山世界地质公园《古建筑》列表页：https://tsgw.taian.gov.cn/TaiShanGeopark/col363608/index.html

### 2.6 未纳入的第三方来源

- Wikimedia Commons、Unsplash 直连在本机不可达，未使用；未采用百度百科、携程、马蜂窝等聚合站图片（版权不可确认）。
- B 站视频的配乐、字体与素材版权属原权利人，本项目仅索引链接，不再分发；`bili-bv1dh28ypett` 标题标注“王者荣耀原声”，其配乐版权另属原权利人。

---

## 3. 未覆盖的景点图片（详述见 research/media-notes.md）

- 26 个 stop 中，已覆盖 **19** 个；缺少 **7** 个官方/可靠实景图：`daizongfang`, `wanxianlou`, `huimaling`, `kuaihuosanli`, `duisongshan`, `tianjie`, `wuyueduzun`。
- 2026-12-18 增补 9 张（来自 lead 新找到的 3 个官网页面）：`yunbuqiao-1..3`、`hutian-1..3`、`yitianmen-1`、`chaoyangdong-1`、`nantianmen-4`；新增覆盖 `yunbuqiao`、`hutian`、`yitianmen`、`chaoyangdong` 4 个 stop。`chaoyangdong-1` 实为朝阳洞东御风崖的乾隆《朝阳洞》诗刻（万丈碑），非洞窟本身。
- 原因：泰山景区官网这些点位没有可检索到的独立图文页（部分仅有碑刻文字页，无图）；为避免错配或使用版权不明图片，未擅自配图。`riguanfeng` 的两张图分别来自世界地质公园《拱北石》页与《泰山奇观》日出配图，后者画面可见“拱北石”刻石。

## 4. 变更与联系方式

- 首次采集：2026-12-18。若原页面失效，可用 `data/media.json` 中 `sourceUrl` 的哈希文件名在官网 `/picture/0/` 下定位原图。
- 版权问题请联系各原权利人；本项目不主张对第三方媒体的任何权利。
