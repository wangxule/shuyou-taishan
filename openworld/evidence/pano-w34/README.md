# evidence / pano-w34 — W34 泰山全景飞览（v3：原近景 focus + 直弦 travel）

- `overview-e2e.json` — `tests/pano-overview-e2e.mjs` 最新：**51/51 checks pass**（默认 URL，world.v4 union）；
  world **W49 P1c FINAL contentHash 4997064cd74b8e0d**（sha16 w2 e3bb50e0d4cd0036 / w3 bba552e5321ef8f7 / w4 01b2e7c389b3f044；post-FINAL#3 stationSource sync：attractions.json c98e5c6a0d08f964 / inventory 1d293ac0088cc790 / route-stations aa92bee9366293cc；union 0a86a610cf984450 / manifest ee401c17de3bd44d / spatial 25ab59c4d474125e / attractions ad9e1925a84a9366 / interiors 2d00039554336e45 / shoulder 98875979d807b60b）。
  gate（W49 P1c FINAL 20:20）44009 → 45337 → 48867 → 48869，autoWaitedMs 44488，hlod loadMs 2820（W47 step1 轮 10603→11477→13036→13037 / 12118 / 857；此前 18:47 11114→…→14001 / 12793 / 1224；均为负载波动，e2e 仍 51/51）；hlod 26/26 43,667 tris 5,646,440 B；
  plan totalMs 78,709.6；transit chord 7674.2 / route 9287 / cut 1612.8 / liftApplied 5；
  e2e 5 站 focus 距离 63.2 / 63.3 / 64.0 / 69.0 / 83.7 m；visited=seen=[0..25]；sRun n=246–393 sStart−244 sEnd 9887。
  W37 src union-seam fix（14:06:48）后重跑 51/51。
- unit 12/12。

## 2026-12-21 13:42 用户反馈（v3 定稿）

- 用户：「只是不要拐弯了，不改变原来的视角和效果，现在离得景点太远了」。
- v3：**focus 沿用原版近景机位**（sLook−70 m、路线包络 34–66 m、hero lookAt、距离 49–92 m）；
  **travel 改水平直弦**（不再沿 routeLine 回头弯），5 条过脊弦加 `lift·sin(πf)^0.5`（≤86 m，按 terrain-standard 扫描 ≥25 m 净空）。
- 新断言：`plan.chordTransit`（chord 7674 < route 9287，cut 1612.8，lift 5 段）、`coverage.sPathInOrder`（pose.s 单调 −244→9887）、
   unit 直弦共线（偏离 <1e-6）、focus 20–95 m、look turn <15°、lift 检查。
- v2「一条直线飞 170→1680」已知离景点太远（137–1069 m），已废弃。
- 另修：manual start（FAB/N）以前不 await HLOD 资产 → reload 后手动飞览只有地形；现在所有来源都 await ensureOverviewCineAssets，截图 05–09 恢复站体近景。

## shots（1440×900）

- `01-title-auto.png` … `11-title-after-completion.png`（v3 截图：`05..09` 为 中天门/玉皇顶/南天门/日观峰/岱庙 的站体 HLOD 近景）
- `12-old-site-home-4174.png`（旧站首页 + 新 header 入口）· `13-old-site-hike-4174.png`（旧站自己的 #/hike HikePage）

## 旧站 4174 最终态（用户后续要求）

- 旧站 `SiteHeader/SiteFooter`「键盘徒步」→ **还原旧站自己的 #/hike**（旧 HikePage）；entry.ts 已删。
- SiteHeader `.site-header__side` 新增 1 入口「进入数游泰山游览」→ http://127.0.0.1:4180/（target=_blank）。
- 4180 首页「键盘徒步」→ 4174/#/hike、「回官网」→ 4174/（由 W35/hike-merge 改 main.ts）。

复跑：`npm run pano:overview:e2e`（4180 dev）；unit：`node --experimental-strip-types --test tests/unit/mountainOverviewCine.test.mjs`。
文档：`docs/plans/PANORAMA-W34-OVERVIEW.md`。

## 最终 src 绑定（W49 P1c FINAL world 797d387c，2026-12-21 18:47 重跑）

- `srcBinding.digest` = `9a08c791785ce2e6`（118 个 src 文件的目录哈希）
- app.ts `cb72b09b38c97bdd` · walkableUnion `6977d33821990743` · physicsWorld `60201ad29d7b3364` · mountainOverviewCine `9ff54d19c09dceb2` · main.ts `0c3315101c4babee`
- e2e 51/51；world contentHash 797d387c / sha16 c8f479e9 · f5a7a735 · 52f5e3b2 / union 58aed72b / attractions 4c1fafef / interiors 04d58eb5 / shoulder 82e1825a
- 历史绑定：f6e2015b（b497cd84·272fc286·01bb61fd）、d38126de（e6b97688·b9ce2321·48293cf9）、4b4daf39（bee255f5·1a239c49·e66f07b2）、W37/W40 src digest 0e42e2c7…
- 历史绑定：W37/W40 完成态 src digest 0e42e2c78cab68a6（117 files）；world 4b4daf39 / bee255f5·1a239c49·e66f07b2。
- 说明：W43/W44 后 unit 12/12 与 e2e 51/51 均通过；transit 7674.2 / 9287 / 1612.8，totalMs 78,709.6 未变。

## W47 step1 visual carve（20:00）

- attractions.json c98e5c6a0d08f964 · attractionsHash ad9e1925a84a9366 · v3 bba552e5321ef8f7 · v4 01b2e7c389b3f044 · v2 c8f479e9 / union 58aed72b / graph 25ab59c4 不变 · contentHash 797d387c。
- 重跑 unit 12/12、e2e 51/51（gate 10603→11477→13036→13037，waited 12118，loadMs 857）。

## W49 P1c FINAL（20:20）

- contentHash 4997064cd74b8e0d；v2 c8f479e9 / v3 f5a7a735 / v4 52f5e3b2；attractions.json 14b43e27 / attractionsHash 4c1fafef / route-stations da8ed291 / inventory 2bef8429；union 58aed72b / graph 25ab59c4 不变。
- unit 12/12、e2e 51/51；src digest 9a08c791785ce2e6（app.ts 89e68938510f84c5）。

## W49 P1c FINAL（18:46）

- contentHash 4997064cd74b8e0d；v2 e3bb50e0 / v3 bba552e5 / v4 01b2e7c3；attr c98e5c6a / attrHash ad9e1925 / union 0a86a610 / manifest ee401c17 / shoulder 98875979 / routeStations aa92bee9 / inventory 1d293ac0 / interiors 2d000395 / merged 31c134cb。
- unit 12/12、e2e 51/51；gate 69059→72138→80613→80619（waited 69627，loadMs 7759）；src digest 9a08c791785ce2e6。
- e2e 手动进入 waitFor 5s→30s。
