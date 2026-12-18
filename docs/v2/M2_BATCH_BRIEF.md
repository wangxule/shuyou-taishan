# M2 批量：25 景（剩余 23 景）生产简报

用户已批准 R2（commit 44a59e2）；现在按计划进入 M2 批量。目标：**25 景一件不缺**，把 3 件 R2 样板 + 23 件新景接到新 1:1 主站。

## 清单（23 个新 id，按 `data/v2/landmarks.seed.json` 顺序）

| 簇 | ids | 主题 |
| --- | --- | --- |
| lower-a | daizongfang, guandimiao, yitianmen, wanxianlou | 岱宗坊石坊、关帝庙、一天门/孔子登临处石坊群、万仙楼门楼 |
| lower-b | doumugong, jingshiyu, hutian | 斗母宫、经石峪（摩崖/溪谷）、壶天阁 |
| mid-a | huimaling, zhongtianmen, kuaihuosanli | 回马岭、中天门（重点）、快活三里（缓坡盘道） |
| mid-b | yunbuqiao, wudafusong, wangrensong, chaoyangdong | 云步桥瀑布、五大夫松、望人松、朝阳洞 |
| upper-a | duisongshan, shengxianfang, nantianmen | 对松山、升仙坊、南天门（含摩空阁） |
| summit-a | tianjie, bixiaci, tangmoya | 天街街肆、碧霞祠（重点）、唐摩崖《纪泰山铭》 |
| summit-b | wuyueduzun, yuhuangding, riguanfeng | 五岳独尊刻石、玉皇顶/玉皇庙、日观峰·拱北石 |

已有：daimiao（R2，17 机位）、hongmengong（R2，6 机位）、shibapan（R2，14 机位）。`yitianmen`、`shengxianfang`、`nantianmen` 虽包含在 R2 场景中，也必须有**独立**的 GLB/layout。

## 每个新景交付（硬性）

- `public/v2/models/landmarks/<id>.glb` — 自包含（贴图内嵌，无外链 URI）；可用 glTF2；**1 unit = 1 m**；局部坐标 +X 东、+Y 上、+Z 南；y=0 为场地地面；原点在景点中心/主入口（layout 里说明）。保持与 `landmarks.seed.json` 的 `elevationM` 真实尺度；**不要放大建筑来填画面**。
- `public/v2/layout/<id>.json` — 兼容现有 viewer：`id`, `name`（不要写 M1/v2/样板字样）, `glb`（`v2/models/landmarks/<id>.glb`）, `units:'m'`, `dimensionsM{x,y,z}`, `bbox{min,max}`, `originNote`, `cameras[{id,name,position,target,fov}]` **2–5 个**（hero + detail + 特色机位，确保相机到 target 的下俯角合理；viewer 有 maxPolarAngle 限制，R2 后按 layout 全部机位动态计算，只要相机不低于 target 即可）, `defaultCamera`, `orbit{target,minDistance,maxDistance}`（minDistance 建议 1.5–5，别再用 15 逼得近景被推远）, `references[]`（仅用存在的 `media/images/...` 文件；7 个无实拍站可留空并在 notes 说明）, `stats`（三角面/字节等）, `sourceProject`, `notes[]`。
- 项目源：`models/v2/projects/<cluster>/`（build.py、可复跑脚本、scene.blend、renders/hero 或 cameras、research 笔记；如能用 `dsh-blender-anything` 的 `scripts/ba_blender.py` / build/export 流程就用；至少真实 Blender 导出，不手工伪造 GLB）。
- `research/v2/<cluster>.md` — 每站的来源、measured/estimated 说明、真实尺寸与出处、题刻/匾联逐字来源（没有证据就不写，标 `无法确认`）、模型统计（tri/bytes）、局限。

## 质量要求（以 R2 样板为门槛）

- **PBR**：至少为石材、砖/墙、木、瓦、金属等主材质提供嵌入的 baseColorTexture 与 normalTexture（必要时 roughness/metallic/emissive）；不要只有顶点色或单色平涂。屋顶/石面/树皮要有细纹与风化。
- **建筑**：真实形制（硬山/歇山/庑殿/攒尖）、屋面瓦垄/瓦当/脊兽、柱网/梁枋/斗拱/格扇/匾额/台基/踏跺/石栏等；每站按内容做到可辨认的轮廓与关键细节，不堆同款 box。
- **树/石**：`wudafusong`, `wangrensong`, `duisongshan` 等必须以真实形态（松、古柏、山石）作为主体；用枝干+alpha 针叶/叶簇卡（可从 R2 项目参考），不做团块。多树用实例/简化 LOD，给预算。
- **题刻/匾额/碑记**：严格一点。核字（繁体/异体）与读向（传统匾额右起、竖排自上而下、楹联上联在观者右），来源写明（照片/官方/方志）。无据的文字不要造；不确定标出。**优先保证最著名的**（如经石峪《金刚经》摩崖、唐摩崖《纪泰山铭》、五岳独尊、南天门匾、碧霞祠匾、玉皇顶等）；尽可能用官方照片/参考视频帧核对。
- **规模感**：中天门、南天门、碧霞祠、天街、玉皇庙要明显是重点（多建筑/层次）；自然景点（经石峪、云步桥、对松山、日观峰）靠地形、植被、云雾/远山背景，不要只做一块立牌。
- **预算（每件）**：一般 30k–200k tris / 4–20 MB；重点（中天门、南天门、天街、碧霞祠、玉皇顶）可至 250k–350k tris / ≤30 MB；全部内嵌贴图；总批量目标 ≤200 MB。极端细节优先放在主视角。
- **布局**：参考机位数 2–5；`hero` 必须是能一眼认出该景的机位（人视或略俯）；至少一个 detail（匾额/题刻/建筑细部）；自然景至少一个看山/看云的远机位。

## 并行与文件所有权

各簇只写自己的 `models/v2/projects/<cluster>/`、`public/v2/models/landmarks/<自己的 ids>.glb`、`public/v2/layout/<自己的 ids>.json`、`research/v2/<cluster>.md`。**不要改** 现有 `public/v2/models/pilots/*`、`public/v2/layout/{daimiao,hongmengong,shibapan}.json`、`src/`、`data/`、其他簇的文件；不要 git commit。`web-v2` 负责把 26 站接到主站；lead 负责最终 gate/提交/校验。

## 验收（lead 自动做）

- `node scripts/v2/audit-glb.mjs` / 图片存在 / 无外部 URI；`validate-v2` 扩展到 26 个 layout 并全部通过；每个 GLB > 25k tris、有 baseColor+normal 贴图（自然景也要有）；layout 相机/参考/尺寸正确。
- 主站/浏览器：26 站可选、全部能加载、无 console error；轮换 26 站的 hero 截图。
- 用户验收：M2 全山 25 景 + 岱庙。
