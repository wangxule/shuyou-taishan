# 全景游泰山 · 第七轮全面精修计划（2026-12-20）

基线：app E45D5522…，world a55922c3543c803e，world.v3 6d441c69…，B1 29/29；B6/C/D/E/F waiver-aware PASS；unit 967/965 pass；panorama-e2e 522/522。

## 工作流

W1 地图即游览入口：地图 26 景点/名单可点击 → 选安全落点（站点附近，不在墙内）→ 关闭地图、定位、进入该景 tour/可继续步行。目标：26/26 点击直达；点击后能走、不 fall；e2e。
W2 全路线路边防坠：沿 full 路线 / 各景点场院，靠近不可走边缘自动停住（capsule 安全护栏或 last-safe 夹停），不 fall 回起点。目标：30+ 采样点外走被挡，0 fall/0 teleport；保留岱庙院内自由走。
W3 岱庙出口接登山路：实测 s284 connector 到 s330+ 全程 grounded；修复剩余重合/错位；从正阳门外一路接入 full 1 号 cell。
W4 岱庙—岱宗坊街景：联网检索泰安市街区/岱庙周边资料；用红门街 kit 做 250–450m 的城市/香客街 cluster（店招、灯笼、特产、石灯、树池、街面等），别再用零散草坪树；形成可走真实街道。
W5 跑动不协调：复现 Daimiao/街道跑步时小坎触发 jump/fall 动画；给 grounding/support 加容差/滞回、平滑过渡，轻微地面起伏不播跳；真跳仍正常。
W6 单一登山路线：默认只显示 full/mainline 一条路线；隐藏/清理 zone 选择器、旧 street/stairs/试玩/测试入口与文案；保留内部测试代码但不外露。
W7 计划缺口复审：按 development-plan + PANORAMA-MASTERPLAN 列表，更新 backlog/优先级，补能实施的 E/F 内容。

## 协作
- W1/W2/W3/W6 共享 app.ts，由 pano-travel-guard 统一写；其他线先新文件或改独立模块。
- W4 street 独立数据/脚本（不碰 app.ts）；W5 loco 先改 animationState/avatarVisual；W7 只读。
- 全部完成后由 pano-gate-rebind 统一重新 build/e2e/gate；当前门只作基线。


## 第二轮追加（用户新反馈）

- W8：除岱庙外的 25 景，按岱庙样板做可进入场地：结构壳/真实门洞/入口通路/场院碰撞/避免路线穿模、出入口不卡。
- W9：25 景点与泰山山体融合：用旧站 placement 的 terrainPolicy / 地形 clamp、基座/岩台，不再悬空/被地形盖住。
- W10：联网研究泰山台阶数量与分布；把登山路线做成合理平路+阶梯（很多阶梯），用数据/坡度校验。
- W11：泰山古松精模：粗壮、高大、数百年，精度与真实感远胜 low-poly；替换沿路关键松树。
- 上述完成后 W12：统一 build/e2e/gate 重绑。
