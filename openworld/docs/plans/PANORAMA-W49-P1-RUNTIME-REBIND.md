# W49 P1c FINAL（4997064c）· pano-p1-runtime 侧重绑（W48 入口 / W24 落地数据 / W26·W28 extras）

> 2026-12-22 · owner pano-p1-runtime · **W49 P1c FINAL contentHash 4997064cd74b8e0d · merged preview 31c134cb4cda8e5c**
> 沿革：P1a d4d2645805275576 / merged 06ffb8cc → P1b 2933e1e9751910ba / merged c6a6aaf8 → **P1c 4997064cd74b8e0d / merged 31c134cb4cda8e5c（当前生效）**。
> §0–§4 是 P1a 时的记录；**当前生效值见 §5**。
> 上游：`docs/plans/PANORAMA-W49-SITE-FIRST-RECONSTRUCTION.md` §12 · `evidence/pano-w49/w49-p1-final.json`

## 0. W49 P1 FINAL 链指纹（来自 broadcast）

s world contentHash **d4d2645805275576** · v2 6ba8e85f8ae9f742 · v3 65d3d15a60f8ddbd · v4 0a0adece34b83015 · attractions ee80ee8629b35d0b · attrHash f0ac20ac1a585f5d · union b4e808095d0ce5b3 · unionManifest 67889850e0795835 · shoulder 603196d50eba76d3 · routeStations 57cf1a27507bec31 · merged preview **06ffb8cc48ec7997**。

app 代码本轮**未改**（仍为 W48 入口版本）：app.ts b1f8af930114bc6b · main.ts 9ba519390a3035da · streamerLoaders 70f6cec196b99218 · routeRuntime eeafb8ce5a0b9d5d · worldDatabase 2e9da602325866c2。

## 1. W48 `?merged=1` e2e 重绑 — PASS 26/26

- 命令：`OPENWORLD_URL=http://127.0.0.1:4180 node tests/pano-w48-merged-preview-e2e.mjs` → `evidence/pano-w48/merged-preview-e2e.json`。
- 默认：contentHash d4d26458 / mergedStations 0 / 链接「融合世界预览」→?merged=1 / boot ~18.3s；merged：**06ffb8cc** / 26 mergedStations / boot ~14.6s；点击 #start-btn→playing。
- 1892.6：visualLoaded full-009 7.8s；siteStream.loadedVisual=[]；loadedCollision [guandimiao,hongmengong,yitianmen]；landmarkRuntime stations=0；merged lmMeshes 65；walk 0.97m / 0 fall。
- 9168.2：full-061 9.0s；collision [bixiaci,tangmoya]；loadedVisual []；0 errors。
- 返回默认世界 → d4d26458 / mergedStations 0。
- 注：09:03 那次重跑被 W49 P1 WIP (e9953c3a) 中途覆盖 → 25/26，已另存 `evidence/pano-w48/wip-w49-p1/`（历史，不算）；e995/562420 均已被取代。

## 2. W24 到场落点数据集重生成（W49 P1 移位后必需）

- W49 P1 移位/加宽 22 站后，`world-src/panorama/site-arrival-landings.json`（W24 外景落点，25 站）仍按旧站位 → 25/25 落点都偏（例：wanxianlou 2274.7→站 2299.1；doumugong 3153.4→3175.0）；W24 e2e 首跑 69/74（kuaihuosanli 落点不 settle）。
- 重生成：`node scripts/build-site-arrival-landings.mjs --write` → report `evidence/pano-w24/site-arrival-landings-build.json`：all25 / allClear / allVisible / allBeforeStation / allInsideRoute 全 PASS。
  - 新落点（s）：daizongfang 654.7 · guandimiao 1643.7 · yitianmen 1875.6 · hongmengong 1877.6 · wanxianlou 2268.7 · doumugong 3159.4 · jingshiyu 3656.7 · hutian 5417.4 · huimaling 5587.6 · zhongtianmen 5993.8 · kuaihuosanli 6565.5 · yunbuqiao 7011.0 · wudafusong 7017.0 · wangrensong 7169.8 · chaoyangdong 7269.3 · duisongshan 7715.8 · shibapan 8056.6 · shengxianfang 8353.1 · nantianmen 8495.4 · tianjie 8749.3 · bixiaci 9044.6 · tangmoya 9331.4 · wuyueduzun 9453.7 · yuhuangding 9496.2 · riguanfeng 9868.6。
- W24 e2e 加 Vite HMR websocket block（其它 agent 写文件不再中途 reload）；dev 4180 重跑 → **74/74 PASS**。
- 注意：production `dist` 没有 `window.__openworld`（`HAS_E2E_ADAPTER = DEV || VITE_E2E=1`）→ W24/W48 e2e 必须跑 dev 4180（或 `npm run build:e2e`）。已用新 landings 重新 `npm run build`（dist 09:53）供预览。

## 3. W26 / W28 旧 extras 重绑

- W28 `tests/pano-w28-ground-align-e2e.mjs` → （见下方结果）
- W26 `tests/pano-w26-street-landmark-e2e.mjs` → （见下方结果）

## 4. 文件改动清单

- `world-src/panorama/site-arrival-landings.json`（W49 P1 重生成）
- `tests/pano-w24-site-stream-e2e.mjs`（HMR websocket block + console filter）
- `evidence/pano-w24/site-stream-e2e.json` · `evidence/pano-w24/site-arrival-landings-build.json` · `evidence/pano-w48/merged-preview-e2e.json` · `evidence/pano-w26/pano-w26-e2e.json` · `evidence/pano-w28/pano-w28-ground-align-e2e.json`
- `dist/`（npm run build，含新 landings）

## 5. W49 P1b → P1c 重绑（当前生效 · 4997064c）

### 5.1 P1c FINAL 链指纹

world contentHash **4997064cd74b8e0d** · v2 e3bb50e0d4cd0036 · v3 bba552e5321ef8f7 · v4 01b2e7c389b3f044 · attractions c98e5c6a0d08f964 · attrHash ad9e1925a84a9366 · union 0a86a610cf984450 · unionManifest ee401c17de3bd44d · shoulder 98875979d807b60b · routeStations aa92bee9366293cc · inventory 1d293ac0088cc790 · merged preview **31c134cb4cda8e5c**（v2.merged 8ee776edba49b898 / v4.merged bbc7795b1ccb6be5）。

- P1b (2933e1e9)：W26 yitianmen boundary wall trim（80→72 walls）、W37 interiors relocation、W32 riguanfeng shell carve 328 tris、merged rebuild；
- P1c (4997064c)：shengxianfang shell 535 tris carve（b6 camera collision @stairs s8746.71）；
- app 源码仍未改：app b1f8af93 · main 9ba51939 · streamerLoaders 70f6cec1 · routeRuntime eeafb8ce · worldDatabase 2e9da602。

### 5.2 e2e 重跑 @4997064c

- **W48 ?merged=1 e2e PASS 26/26** → `evidence/pano-w48/merged-preview-e2e.json`（defaultHash 4997064c / mergedHash 31c134cb；该次 boot default 116.6s / merged 101.5s（环境慢），full-009 wait 58.6s、full-061 63.9s；其余 26 项全过）。
- W24 `site-stream-e2e`: **PASS 74/74** → `evidence/pano-w24/site-stream-e2e.json`（含 W49 P1 重生成 landings + HMR block）。
- W28 `ground-align`: **PASS 108/108** → `evidence/pano-w28/pano-w28-ground-align-e2e.json`。
- W26 `street-landmark`: **PASS 68/68** → `evidence/pano-w26/pano-w26-e2e.json`。
- landing builder dry-run @4997064c：25/25 落点与 09:40 生成版相同（all25/allClear/allVisible 全 PASS）→ 无需重生成。
