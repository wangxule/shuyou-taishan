# M8 · #/tour 同世界镜头：dwell 改用 UnifiedWorld camerasWorld，移除 StopStage

2026-12-19 · task-42（tour-ui）· 依赖 grand-world task-41 的 WalkWorld `dwellCamera` / `focusStopId` 与 world manifest。

## 1. 改动一句话

`#/tour` 的停靠（dwell）不再切到 `StopStage` + 本地整块 GLB，而是**同一块 WalkWorld 画布 / 同一座 UnifiedWorld 场景**：每镜用 `public/v2/world/manifest.json` 的 `camerasWorld` 世界机位，经 WalkWorld `dwellCamera` 0.9 s 相机飞行；`focusStopId` 强制该站 LOD0 加载（alias 站映射到 owner zone）。默认云上朝圣 6:35、全山 26 站 139 镜、26 点景 picker、所有深链保持一致。

## 2. 关键文件

- 新增 `src/v2/tour/worldCameras.ts`：fetch `v2/world/manifest.json` → `stops[].camerasWorld` → `WorldCameraIndex`（per-stop byId / list、全局 byCameraId）；`useWorldCameras()` hook；数据格式：`{id,name,position[x,y,z],target[x,y,z],fov}`。
- 新增 `src/v2/tour/worldCinema.ts`：M8 镜头表（角色 + 相机 id [+ owner source]）、`resolveWorldCamera(index, stopId, shot)`、`worldShotsFor(stopId,index,mode)`、`worldFullShotCount`。
- `src/v2/tour/TourPlayer.tsx`：删除 StopStage / useTourAssets / 本地 layout 机位 / cameraRequest / worldHold；新增 `dwellCamera`（`{position,target,fov,seq}`）与 `focusStopId` 传给 WalkWorld；shot 序列、手动选镜/自动、HUD 标签/序列、picker、模式切换、深链、hash 全部保留。
- 删除 `src/v2/tour/StopStage.tsx`、`src/v2/tour/useTourAssets.ts`（tour 内已无引用；`PilotViewer` 仍留给 `#/pilot` 等，不属本任务）。
- `src/styles/tour.css`：dwell 不再 `tour-world-out`（`.tour-player--dwell .tour-player__world { animation:none; opacity:1 }`），世界在 dwelling 期间保持可见；cableway 仍 world-out。
- 未改 WalkWorld / grand / App / hash / 数据。

## 3. 世界镜头表（`camerasWorld`）

- 26 站全部停靠都有世界机位；**全山 139 镜**（与 M7 相同），**精华 25 镜**（与 M6 相同）。
- 非 alias 站沿用 M7 的镜头顺序/角色，只把每个 `camera id` 解析到 manifest 的 `camerasWorld` 世界姿态（id 全部存在：daimiao 17、daizongfang 4、guandimiao 5、hongmengong 6、wanxianlou 4、doumugong 5、jingshiyu 5、hutian 5、huimaling 5、zhongtianmen 5、kuaihuosanli 5、yunbuqiao 5、wudafusong 5、wangrensong 5、chaoyangdong 5、duisongshan 5、shibapan 4、tianjie 5、bixiaci 5、tangmoya 5、wuyueduzun 5、yuhuangding 5、riguanfeng 5）。
- **3 个 owner-zone alias 站** 的 manifest 只带 1/2/2 个自有 `camerasWorld`（`ALIAS_CAMERAS`），M7 旧本地 layout 机位已不存在；用 owner zone 的世界相机补全为同数序列（全部是 manifest 中现存的世界机位）：
  - `yitianmen`（owner hongmengong，4 镜）：aerial 俯瞰 → overview 俯瞰 → archways 推近 → hero 全景。
  - `shengxianfang`（owner shibapan，5 镜）：overview 俯瞰 → shengxianfang 推近 → shengxianfang_close 细看 → tianmen_yunti 细看 → lookback 回望。
  - `nantianmen`（owner shibapan，5 镜）：overview 俯瞰 → tight18 仰望 → nantianmen 推近 → nantianmen_close 细看 → lookback 回望。
  - 每镜 `source` 指定 owner 站（`hongmengong` / `shibapan`），`resolveWorldCamera` 先查 source 的 byId，避免全局同 id 冲突（hero/overview 等在 8–22 站重复）。
- **精华五站**：岱庙 9 镜、红门宫 4 镜、碧霞祠 4 镜、日观峰 3 镜沿用 M6 的世界机位序列；**南天门**因 alias 旧 5 机位不存在，使用上文 owner-zone 5 镜（overview→tight18→nantianmen→nantianmen_close→lookback）。合计 25 镜不变。
- 取消旧「所有 layout 机位都用」的 149→139 说法；M8 全山仍 139 镜。镜头时长仍 = dwell/n，shot→shot 用 0.9 s 相机 tween；全山单镜约 0.9–3 s，精华 2.7–4.25 s。

## 4. 相机管线（同场景、无硬切）

```
now → shotIndex = floor(f*n)（或手动选镜）
    → currentShot → resolveWorldCamera(index, stopId, shot) → pose {position,target,fov}
    → useEffect: dwellSeqRef++ → setDwellCamera({...pose, seq})
    → <WalkWorld dwellCamera={...} focusStopId={dwellStop.id} active={true} mode="walk" active…… />
    → WalkWorld: 0.9 s easeInOutCubic 从当前相机/看向/fov 到 pose，然后保持；
       stage.update(dt, camera, focusStopId, null) → UnifiedSiteLayer 强制该站 LOD0（alias → owner）
```

- **walk → dwell**：`dwellCamera` 首镜出现时 WalkWorld 从当前航拍机位 eases 到世界机位 0.9 s（无 cut）。
- **shot → shot**：`shotIndex` 变 → 新 seq → 0.9 s tween；同一 seq 不重复触发，保持静止。
- **dwell → walk**：`dwellCamera=null` → grand-world 的 WalkWorld walk-entry 0.9 s tween（从最后的 dwell 相机到 chapter chase）——已在 08:29 的 WalkWorld 中落地；dwell 转场无 cut。
- **dwell → cableway**：world-out（cableway 阶段隐藏世界、显示索道）；**cableway → outro**：world 重新进入 outro 相机。
- **mode switch / picker / 深链 / seek**：仍走原 `applyModeAndSeek`；dwell 中换站/换镜时 `dwellCamera` seq 变化 → 同一 WalkWorld 相机从当前位姿飞向新站/新 mirror 机位（不再换画布）；`cameraState` 清空（`switchMode`）→ 从新时间线的 `autoShotIndex` 开始。
- **LOD0**：`focusStopId` 在整个 dwell 期间 = dwellStop.id（WalkWorld 会 alias→owner 映射）；walk 时为 null → 恢复 480 m 半径自动 LOD0。dwell 时若相机在 480 m 外（如十八盘 overview）也被强制加载。
- **物性/性能**：dwell 不再加载本地 layout/GLB（useTourAssets 删除），只用统一世界资产；首屏 #/tour 实测 unified 1.1 s 内 ready、23/23 LOD1、trail ready。

## 5. fallback（manifest 不可用）

`worldShotsFor(stopId, null, mode)` 返回 M7 旧镜头表（只用于 HUD 标签/计数）；`resolveWorldCamera` 返回 null → `dwellCamera=null`，WalkWorld 以 walk chase 相机停在 stop.distM 处（仍同场景，不白屏、不报错）。manifest 到位后自动重算 shots 并 tween 到世界机位。不会回退 StopStage。

## 6. 验证（2026-12-19，最终树；dev 4174 restarted）

- `npx tsc --noEmit` 0；`npm run build` 0；`npm run validate:batch` 472/0。
- **全山模式**（`#/tour?mode=full&stop=daimiao` 逐站 hash 遍历 26 站、逐镜中点 fill）：**139/139 镜**、`data-shot-world="1"`、fov 全部有效、index/count 一致、mode=full 全程；shot 计数：daimiao17 daizongfang4 guandimiao5 yitianmen4 hongmengong6 wanxianlou4 doumugong5 jingshiyu5 hutian5 huimaling5 zhongtianmen5 kuaihuosanli5 yunbuqiao5 wudafusong5 wangrensong5 chaoyangdong5 duisongshan5 shibapan4 shengxianfang5 nantianmen5 tianjie5 bixiaci5 tangmoya5 wuyueduzun5 yuhuangding5 riguanfeng5；0 mismatch、0 console/pageerror。
- **精华**：5 站 25/25 镜同样全部 `shotWorld=1`+fov（9/4/5/4/3），0 mismatch；总长 395 s / 06:35。
- **Unified 世界**：fresh `#/tour` → `data-grand-unified=1`、`data-grand-trail=ready`、`data-grand-lod1=23/23`；t=20 daimiao dwell → `data-dwell-camera=world`、`shotCamera=yaocan`、fov 26、`grandLod0=daimiao`；画面含同一山体/天空（见截图）。
- **LOD0 强制**（轮询 `data-grand-lod0`）：essence 岱庙 0.75 s、碧霞祠 1.3 s、日观峰 0.75 s 加载；南天门 → owner `shibapan`；full shengxianfang→shibapan、yitianmen→hongmengong、shibapan→shibapan、nantianmen→shibapan。
- **390**：390/390 无横向溢出；`m8-tour-390-essence.png`。
- **DOM**：`.tour-player__pilot` / `.tour-pilot` = 0（StopStage 已移除）；dwell 期间 `.tour-player--dwell .tour-player__world` opacity 1、canvas 在同一个 `.tour-walk`。
- 已知世界资产问题（非 tour 代码；报告给 lead/world-builder）：`shibapan` LOD0 在 tight18 机位上空有漂浮的树/石块（`m8-tour-1440-full-shibapan.png` 顶部）；`nantianmen` 机位上空也有 2 块漂浮岩块；`bixiaci` 屋顶/U 型结构有破面/花纹异常（`m8-tour-1440-essence-bixiaci.png`）。这些是 M8 LOD0 清理/地形裁剪资产问题，runtime / tour 相机与 LOD0 加载逻辑正常（daimiao 机位画面良好）。

## 7. 截图（`docs/v2/screenshots/`）

- `m8-tour-1440-walk.png`（云上飞越 岱宗坊，unified trail + LOD1 世界）
- `m8-tour-1440-essence-daimiao.png`（t=28.5 天贶殿 推近 06/09，同山体背景）、`m8-tour-1440-essence-daimiao-interior.png`（入殿）
- `m8-tour-1440-essence-hongmengong.png`、`m8-tour-1440-essence-nantianmen.png`（owner-zone 世界机位 03/05 南天门）、`m8-tour-1440-essence-bixiaci.png`、`m8-tour-1440-essence-bixiaci-hall.png`、`m8-tour-1440-essence-riguanfeng.png`
- `m8-tour-1440-full-shibapan.png`（全山十八盘 04/04 仰望）
- `m8-tour-390-essence.png`（移动端）

（M6 的截图/联系人表为 pre-M8 / StopStage 历史，不再代表当前默认体验。）

## 8. 历史文档

- M5/M6 的 StopStage「独立站内画面」描述自 M8 起为历史；全山 139 镜 / 精华 25 镜的数字仍成立，但机位来自 manifest `camerasWorld`、所有画面在同一 UnifiedWorld。`StopStage` / `useTourAssets` 已删除。


## M9 warp 后更新（2026-12-19 09:43 manifest）

- world-builder 的 shibapan 路径级 warp 改写了 manifest `camerasWorld`/`focus`（shibapan + aliases shengxianfang / nantianmen；140 相机条目、26 站计数不变）。
- 原 `nantianmen` / `nantianmen_close` 两个 alias close 机位在 warp 后出现大理石碎块/发夹弯畸变（lead 复查）；`worldCinema.ts` 的 `FULL_OVERRIDES.nantianmen`（= `ESSENCE_OVERRIDES.nantianmen`）改为只用安全的 shibapan-owner 相机，**仍 5 镜**：
  `overview 俯瞰 → slow18 推近 → shengxianfang 推近 → tight18 仰望 → lookback 回望`（source: shibapan）。
- 全山 139 镜 / 精华 25 镜不变。实测 `#/tour?stop=nantianmen`（essence）5 镜按上述顺序、`tour-walk grand-lod0=shibapan`、console 0；`#/tour?mode=full&stop=nantianmen` 同序列。
- 其它序列/相机解析未改；`#/tour` 6:35 默认、全山、picker 仍正常。已重拍 nantianmen 相关截图（`m9-warp2-nantianmen-*.png` 为验证帧；docs 旧 m8 nantianmen 截图代表 pre-warp）。


## M10 terrain rebuild（10:31）后 3 站相机替换
- chaoyangdong: overview→stele→hero→stele→hero（原 interior + cave_front 在 rebuild 后为 blank green terrain，均换 stele/hero；5 镜）；
- wuyueduzun: aerial→hero→detail→clouds→aerial（原 group=bush filling screen）；
- duisongshan: overlook→hero→hero_valley→inscriptions→hero（原 pines 在 pines dropped 后为空）；
- 全山 139 / 精华 25 计数不变；详见 docs/v2/M10_HIKE_ROUTE.md §7。
