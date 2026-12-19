# M10 全站地形融合 + 巡游站内路线（用户实地反馈）

用户反馈：十八盘/升仙坊在山里；南天门像废墟、位置不对、往上的路飘/堵；云步桥地下；对松山树飘；多个站点地下/悬空/嵌入；hike 到景点一直按全局山路走而穿模。

## 已改（M10）

1. **地形混合规则**：weighted-mean → **nearest-anchor-wins**；`terrain.ts` 已接，hike/tour 同规则。
2. **mesh 一致采样**：build/audit/trail 用 `makeMeshBlendSampler`（复刻 512² DEM 网格+三角插值），修正 analytic 20+ m 偏差；tour/hike trail 对 mesh 最大偏差 ~0.28m。
3. **逐站修正**：base hint 偏移（yunbuqiao −14、wuyueduzun −14、tianjie −8、zhongtianmen −4、bixiaci −2、doumugong −2、kuaihuosanli −2、hutian −2、riguanfeng −2、yuhuangding −1、chaoyangdong +4）；+51 pedestal hints（daimiao 25 / huimaling 20 / wangrensong 6），hints 920→971；shibapan corridor base −4（hike variant 再 −4）。
4. **南天门 topRigid**：s>760 平滑过渡 rigid（θ=−51.1°），城门/城台恢复原形；门+台地 exposure 100%；14/14 相机 clearance≥2.32m。
5. **南天门“蓝洞”**：实际是 GrandWorld camera near=20 裁掉 6m 内前景 → 加**自适应 near**（0.3–20，随 tween 插值），home/pilot focus 正常显示门楼台阶。
6. **对松山树**：不再删除——Pines/Needles 回到 LOD0，按每顶点 y′ = terrain + (y − terrain −13)·0.4 下沉 13m、压到 40% 树高；exposure 96.7，p50 10，p95 26.1（旧 p50 31.8/p95 76.9）。
7. **导览相机**：chaoyangdong/wuyueduzun/duisongshan 被地形遮挡的镜头换成同站安全机位（计数不变 139/25）。
8. **hike 站内路线**：`hike-route.json`；已启用 **7/26** 站（daimiao 中轴、hongmengong 门洞/院落、bixiaci 山门-大殿、tianjie 街肆、zhongtianmen、yunbuqiao、duisongshan），在 dIn..dOut 改走局部折线而非全局中心线；其余 19 仍 centerline。

## 结果 / 验证

- mesh audit：23/23 非 alias 站 exposure ≥90（min **92.3**，mean 97.1；原 min39.3）；hike 除 shibapan 93.9 相同。
- 残留 float 指标：huimaling p50 21.2/p95 34；chaoyangdong p95 37；其余达标。**tianjie hero 背后 terrain 平台硬边尚未消除**（已记录）。
- QA 29/29；validator 28,281 / 0；typecheck 0；build 成功；validate:placement 255/0、validate:tour 1,033、validate:batch 472/0。
- 26 站 7s 稳定 tour 截图 sweep（lead）+ 26 站截图 docs/v2/world-shots/m10-stops/；关键：m10-tour-tight18.png、m10-duisongshan-reground.png、m10-camfix-*.png。
- 文档：M10_TERRAIN.md、M10_HIKE_ROUTE.md、m10-exposure-deltas-{tour,hike}.json、M8_RUNTIME.md。

## 仍未结 / 下一轮

- **hike 站内路线只覆盖 7/26**；其余 19 站还是 centerline，可能仍有穿墙/穿景，需按 M10_HIKE_ROUTE 计划逐站生成。
- huimaling、chaoyangdong 的 float 残差；tianjie 平台地形硬边。
- 对松山树是“整体下沉+压缩”的救急（树卡 4 顶点，非实体树），不是重种；近看仍可能失真。
- 地形的“切坡走廊/双地形 r20 vs r3 差最多 5.01m”仍存在；离“按山体走势完美融入”还有差距。


## M10 round 1 追加（10:56）

- 天街台地硬边：新增 32 个 downhill rim ramp hints（半径 56–104，过滤掉距 shibapan-cl <60m 的溢出），地面从断崖台地变成坡面；tianjie 97.3%、shibapan 96.2%，其余不变；anchors 1003。
- hike 站内路线 7→**14/26**：新增 guandimiao、doumugong、jingshiyu、chaoyangdong、wudafusong、wanxianlou、hutian；W 窗口测试 route true→true→false、console 0。
- 19 站 baseline audit（6s 截图）：6 个真实穿模站已全部修复（上述 7 包含）；其余 12 站 centerline 抽查 OK（yitianmen 由 hongmengong route 窗口覆盖）。仍保留 centerline 的 12 站为 audited-OK，不是未修穿模。
- 仍接受残差：huimaling p50 21.2/p95 34、chaoyangdong p95 37；huimaling/nantianmen/yuhuangding 本地路线尝试后因效果更差已回退。
- 验证：typecheck 0，build 成功，validate:world / validate:tour 仍通过。
