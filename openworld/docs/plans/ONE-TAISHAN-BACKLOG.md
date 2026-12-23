# ONE TAISHAN v2 — Wave 0 backlog 映射（2026-12-21）

来源：docs/audits/PLAN-CONFORMANCE-2026-12-21.md、REVIEW-*、当前门证快照（app 06bc3ff6，world 2012082d）。

| 缺口 | 现状 | 承接 |
|---|---|---|
| 世界统一/碰撞/自由走 | legs 存在；physicalRoam 已接但非统一组合体 | W31, W32, W33 |
| 拱北石 | RGF_Gongbei_Rock 9452v/13284i 无 climb collider | W32 |
| 岱宗坊→关帝庙斜上坡 | 数据 6.58% 已上坡；可见性不足 | W33 |
| 全景飞览 | 无 26 站 aerial cine | W34 |
| #/hike 融合 | 旧站 HikePhysicsShell；openworld 无 hash 路由 | W35 |
| 密度 0.68/100m | 目标≥3 点/100m | W36 |
| 支线 2/10 | 缺 8 | W36 |
| 内景 0 | 目标 5–8 | W37 |
| 脚部 IK | 无 | W38 |
| 门洞 4/20 | 20 candidate | W36 |
| 桥 0 | 全部 route bridge feature | W36 |
| 六层 gameplay/audio/hlod 80/80 null | 只到三层 | W39 |
| 泰山街市/庙宇/云海/日出氛围 | 已有部分，但没统一艺术方向 | W40 |
| C–F 15 NOT_DONE waived、B6 5 waived | literal NOT_PASS | W41/W42 重审 |
| 旧 known limitation zhongtianmen bench | 接受 | W31 重做后重验 |

运行规则：唯一 world writer；source → 重烘 → 冻结 hash → 衍生 + gate；每包写 evidence JSON；不 commit。