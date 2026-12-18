# M7 清理记录 — 移除「第一人称·登十八盘」

2026-12-19 00:35

用户反馈：「第一人称登十八盘效果太差，你浏览器看下，不行就去掉了。」

## 浏览器复查

- 打开 `#/tour?stop=shibapan`（全山模式十八盘，12 秒 / 14 镜）连续抓 18 帧（每 0.5s 一帧），拼成 [m7-before-climb-review.png](screenshots/m7-before-climb-review.png)。
- 观察：约 f00–f02 过渡黑场；f03–f14 大多在剧烈的镜头切换中对着背光的台阶面/挡墙，画面暗、构图重复；最后几帧才有树/远景。14 个镜头在 12 秒内每约 0.86s 切一次，镜头 tween 还没落稳就切下一镜；步态微颠和快速抬头进一步加重眩晕和机械感。
- 结论：效果确实不行，不是改文案的问题。按用户授权直接去掉，不再保留这个特效入口。

## 已移除

- `#/tour` hero 的「第一人称·登十八盘」按钮；
- 「SPECIAL SHOT · 全山特别镜头 / 一步一阶，登十八盘」整套推荐区和底部 CTA；
- TourPlayer 的 `CLIMB_STOP_ID` 导入、`isClimbStop/isClimbing`、`tour-player--climb`、`tour-shotnow--climb`、「第一人称 · 登十八盘」徽标、`climbing` prop；
- StopStage 的 `climbing` prop 和 `tour-pilot--climb` class；
- `cinema.ts` 的 14 镜头十八盘快速登阶序列与 `CLIMB_STOP_ID` 导出；
- 文案中的「第一人称登阶镜头」改为「在全山 26 站里停到第十八盘，或点 26 处景点里的十八盘」。

## 现在十八盘的样子

- 全山 26 站模式里，十八盘仍有普通停靠（12 秒 / 4 镜，3 秒/镜），没有第一人称标签、没有步态动画：
  1. `overview` · 俯瞰（十八盘全景）
  2. `slow18` · 细看（慢十八·盘道）
  3. `lookback` · 回望（南天门回望十八盘）
  4. `tight18` · 仰望（紧十八 · 仰望南天门）
- `#/tour?stop=shibapan` 仍可用：从默认精华点选十八盘，会自动进全山模式并从十八盘开始；只是变成普通的站内镜头。
- 全山模式总镜头数 **149 → 139**（仅十八盘 14→4）；其余 25 站 135 镜不变。默认「云上朝圣」6:35 / 25 镜不变。

## 验证

- `npm run typecheck` → 0；`npm run build` → 成功。
- `#/tour` 可见文本不再有「第一人称」「登十八盘」。
- `#/tour?stop=shibapan`：`data-shot-count=4`，顺序为 overview → slow18 → lookback → tight18；无 climb class、无徽标；console 0。
- 全山 26 站仍可看，默认精华不变；其余验证见 M6_GATE。
