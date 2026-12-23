# 全景音频体验 — 六段原创配乐 · 山林声景 · 26 站解说 · AI 导游（task-111）

> 2026-12-20 · owner `c-audio-bus` · 用户反馈：「整体背景音乐只是嗡嗡响的声音，没有旋律；希望有宏大的音乐背景、不同路段不同配乐、山林风声虫鸟，系统性地设计音乐；并增加泰山景点解说音频、历史典故，甚至接入 AI 介绍解读。」
>
> 状态：新模块 / 素材 / 文案 / 单测 / app 接线 / e2e 完成（§8–§9）。设计级内容，文化审校 pending。未执行 git。
>
> **一句话结果**：把旧的 2 条 drone（110/165 Hz 与 196/293/392 Hz 正弦嗡鸣）换成 **6 首原创、各有旋律与配器的乐章（按 route+s 自动切换，1.4 s 交叉淡化）+ 8 层地形/时段/天气驱动的声景 + 26 站 10.4 分钟解说（带字幕、典故）+ 离线可用的 AI 导游**。全部音频为本项目原创合成/TTS，无第三方音乐采样。

---

## 1. 交付物

| 文件 | 内容 |
|---|---|
| `src/audio/musicScore.ts` | 6 乐章元数据（id/title/chapter/调式/BPM/小节/s 区间/曲目/配器/叙事）+ `musicSectionFor(routeId, s)` / `musicSectionProgress` / `musicSectionBoundaries`。纯数据，无依赖。 |
| `src/audio/soundscape.ts` | 8 层声景 + `computeSoundscape(ctx)`、`soundscapeFromView(routeId, s, timeWeatherView)`、`daylightFromHour`。纯函数，可测。 |
| `src/audio/aiGuide.ts` | 离线知识库检索（IDF 加权 bigram）、`buildGuidePrompt`、`askAiGuide`（OpenAI 兼容，失败回退离线）、AI 配置 sanitize/load/save、`suggestedQuestions`。 |
| `src/audio/audioExperience.ts` | 运行时：读 guide → 解码 buffer → 乐章切换/交叉淡化、8 层声景增益平滑、解说播放 + 字幕 cue + duck −9 dB、`askGuide`。共用 `AudioBus` 六 bus。 |
| `src/ui/audioGuidePanel.ts` | 「听山」浮层：当前乐章/声景、站点选择、解说播放/字幕/进度/全文/典故、AI 问答 + 推荐问题 + AI 接口配置（localStorage）。自带 CSS，自包含。 |
| `scripts/audio/synthlib.py` | numpy 离线合成库（拨弦/笛/弦乐/号角/合唱/钟/鼓/锣/钹/混响/折叠循环/MP3 编码）。 |
| `scripts/audio/taishan_music.py` | 6 首配乐的作曲 + 渲染 → `public/audio/music/*.mp3` + manifest。 |
| `scripts/audio/taishan_soundscape.py` | 8 条声景 loop 合成 → `public/audio/ambience/*.mp3` + manifest。 |
| `scripts/audio/gen_guide_tts.py` | 读 `world-src/audio/taishan-guide.json` → edge-tts 配音 + SentenceBoundary 字幕 → `public/audio/guide/*.mp3` + `public/audio/guide.json`。 |
| `scripts/audio/build_audio_manifest.py` | 合并 manifest → `public/audio/manifest.json`，逐文件校验 bytes/sha256、26 站 id/顺序。 |
| `scripts/audio/audit_audio_assets.py` | QA：mutagen 复核 MP3 实际时长、字幕 cue 数、文案统计 → `evidence/pano-audio/audio-assets-qa.json`。 |
| `world-src/audio/taishan-guide.json` | 26 站解说文案 + 53 条典故 + 55 条问答 + 12 条通识 FAQ + 21 条公开来源（来源 URL）。 |
| `public/audio/music/*.mp3` | 6 首配乐（5.67 MB）。 |
| `public/audio/ambience/*.mp3` | 8 条声景（2.77 MB）。 |
| `public/audio/guide/*.mp3` | 26 条解说（3.59 MB；合计 626.6 s / 10.4 分钟）。 |
| `public/audio/manifest.json` | 统一清单（music/ambience/guide + totals + sha256）。 |
| `tests/unit/panoramaAudio.test.mjs` | 14 个测试（见 §9）。 |
| `tests/audio-experience-e2e.mjs` | 43 项真浏览器 e2e（见 §9）。 |

> 单测文件在 `tests/unit/`；`package.json` 的 `test:unit` 是否追加见 §9（接线时处理）。

---

## 2. 用户问题 → 直接回应

| 用户反馈 | 本次回应 |
|---|---|
| 「背景音乐只是嗡嗡响，没有旋律」 | 删去旧的 2 条正弦 drone（`AudioDirector` 的 5 个 oscillator 床，接线时用 `beds:false` 关闭；见 §8）。改为 **6 首有人声级主旋律的原创乐章**：竹笛/古琴/竖琴/号角/合唱/太鼓/定音鼓/庙钟等分层编曲，每首 16–24 小节完整曲式（A→B→A′ 或 A→B→C），不是无休止的持续音。 |
| 「宏大」 | 第 4 乐章《云梯天险》（太鼓 + 低弦固定音型 + 号角 + 合唱）与第 6 乐章《旭日东升》（全编弦乐 + 号角 + 合唱 + 太鼓 + 定音鼓 + 庙钟）是高潮；主题动机贯穿六段。 |
| 「不同路段不同配乐」 | 6 乐章按 full route 的 s 区间划分（边界=站 s 锚）：岱庙 0–694 → 红门 694–1902 → 山道 1902–6019 → 云梯 6019–8523 → 天街 8523–9602 → 日出 9602–9887。street→红门章、stairs→云梯章（各自 s 轴用 route override）。进入边界自动交叉淡化 1.4 s。 |
| 「山林风声鱼虫鸟叫」 | 8 层声景：山风、林鸟、虫鸣、溪流、飞瀑、街市人声、庙宇钟诵、雨。按 **路段 + 时段 + 季节 + 天气 + 风力** 实时混合（§4），并非一条循环到底。 |
| 「系统性地设计音乐」 | §3：一个泰山主题动机、六种调式/速度/配器/曲式、每章叙事与声景、统一电平目标、切换规则、音频资产分层与复现脚本。 |
| 「景点介绍解说音频、历史典故」 | 26 站各 20–40 s 解说（TTS，共 10.4 分钟）+ 113 条字幕 cue + 53 条典故 + 55 条站点 QA + 12 条通识 FAQ + 21 条公开来源。见 §5。 |
| 「甚至接入 AI 介绍解读」 | AI 导游：默认离线知识库可用；填 OpenAI 兼容 endpoint/model/key 即可升级为 AI 自由问答。prompt 以本站解说/典故/QA/通识为资料，强制区分「相传」与史实。见 §6。 |
| 不依赖外部音乐/版权 | 所有音乐/声景由 `scripts/audio/*.py` numpy 原始合成；解说为 edge-tts 合成（非真人录音）；无外部采样。 |

> 说明：用户提到「风声鱼虫」——按语境理解为「风声、虫鸣、鸟叫」，未设「鱼」声层。

---

## 3. 系统性音乐设计（六乐章）

### 3.1 一条主题动机，六种面目

**泰山主题动机（五声 1-2-3-5-3 轮廓）**

```text
D 宫： D4  E4  F#4  A4  F#4     （《旭日东升》A 段开场，全曲终章回望）
D 羽： D4  F4  G4   A4  F4      （《云梯天险》《岱庙晨钟》的羽调式变体）
G 宫： G4  A4  B4   D5  B4      （《林泉问道》《红门朝圣》的宫调式变体）
```

每首乐章都拥有**独立可辨的主旋律**（A/B 段或 A/B/C 段），但共享这个五声骨架，使整条御道像一部套曲：从岱庙的晨钟低吟，到十八盘的号角鼓阵，再到日观峰的全编高潮。

| # | 乐章 | 全线路段（full arc s） | 对应站点 | BPM | 调式 | 小节/时长 | 配器（合成音色） | 情绪 |
|---|---|---|---|---|---|---|---|---|
| 1 | 《岱庙晨钟》 | 0 – 694.13 | 岱庙 → 岱宗坊 | 72 | D 羽 | 16 / 53.33 s | 庙钟、古琴、低弦、竹笛、合唱（oh）、定音鼓 | 晨钟古韵 · 礼始 |
| 2 | 《红门朝圣》 | 694.13 – 1902.46 | 岱宗坊 → 红门宫 | 96 | G 宫 | 24 / 60.00 s | 竹笛、古筝拨弦、轻鼓、木块、沙锤、弦乐、合唱（ah） | 红门街市 · 人间烟火 |
| 3 | 《林泉问道》 | 1902.46 – 6018.70 | 红门宫 → 中天门 | 84 | G 宫 | 24 / 68.57 s | 长笛、竖琴/古筝琶音、弦乐、轻鼓、合唱（oo）、庙钟 | 山道林泉 · 一步一景 |
| 4 | 《云梯天险》 | 6018.70 – 8523.39 | 中天门 → 南天门 | 100 | D 羽 | 24 / 57.60 s | 号角 + 长笛、太鼓阵、低弦固定音型、铜管和弦、合唱、钹、定音鼓、锣 | 云梯攀登 · 史诗 |
| 5 | 《天街云阙》 | 8523.39 – 9601.52 | 南天门 → 玉皇顶 | 76 | F 宫 | 20 / 63.16 s | 长笛、钟磬、古筝、合唱（oo）、高垫弦乐、轻鼓、沙锤 | 天街云阙 · 仙气 |
| 6 | 《旭日东升》 | 9601.52 – 9887.02 | 玉皇顶 → 日观峰 | 84 | D 宫 | 24 / 68.57 s | 全编弦乐、号角、合唱（ah）、太鼓、定音鼓、钹、锣、庙钟 | 日出终章 · 宏大 |

### 3.2 曲式 & 旋律（每首可循环的完整乐段）

- **《岱庙晨钟》** 16 小节，`Dm Dm F C | Dm Bb F C | F C Dm F | Dm F F Dm`（D 羽五声：D F G A C）。A 段：`A4 D5 C5 A4 | G4 A4 F4 | D4 F4 A4 G4 | A4 | C5 D5 F5 D5 | C5 A4 G4 | F4 G4 A4 C5 | A4`；B 段：`F5 D5 C5 A4 | G4 A4 C5 | D5 C5 A4 G4 | F4 G4 A4 | F5 D5 C5 D5 | C5 A4 G4 | F4 A4 G4 F4 | D4`。开场庙钟 D3+A3+锣 55 Hz；古琴在 B 段低八度叠主题；低频 drone（D2/A2 弦乐）铺底；后半段合唱 oh。
- **《红门朝圣》** 24 小节，`G D Em C G D C D` ×3 段（A/A′/B）。A：`D5 E5 D5 B4 | A4 B4 D5 | E5 D5 B4 D5 | A4 G4 A4 | B4 D5 E5 D5 | B4 A4 G4 | A4 B4 D5 E5 | D5`；B：`G5 E5 D5 B4 | E5 D5 B4 | D5 E5 G5 E5 | D5 B4 A4 | B4 D5 E5 G5 | E5 D5 B4 | A4 B4 D5 E5 | D5`。8 分拨弦 ostinato、笛子叠拨弦重音、太鼓 1/2.5/3 拍、木块、第 3 段加沙锤。
- **《林泉问道》** 24 小节，A `G Em C D G Bm C D` → B `C G G D Em Em C D` → A′。A：`B4 D5 E5 D5 | B4 A4 G4 | A4 B4 D5 B4 | A4 G4 E4 | G4 A4 B4 D5 | E5 D5 B4 | A4 B4 D5 E5 | D5`；B：`E5 D5 B4 A4 | B4 D5 E5 | D5 E5 G5 E5 | D5 B4 A4 | B4 D5 E5 D5 | B4 A4 G4 | A4 B4 D5 E5 | D5`。竖琴 8 分琶音 + 高音 3 音回声；B 段加合唱 oo；温柔太鼓 + 沙锤。
- **《云梯天险》** 24 小节，A `Dm Bb F C Dm Bb F Dm` → B `F C Dm F F C Dm Dm` → C `Dm Dm F C Bb F Dm Dm`。A：`D4 A4 G4 F4 | D4 F4 G4 A4 | C5 A4 G4 F4 | G4 A4 C5 | D5 C5 A4 G4 | F4 G4 A4 | C5 A4 G4 F4 | D4`；C 全奏：`D5 F5 D5 C5 | A4 C5 D5 | F5 D5 C5 A4 | G4 A4 C5 | D5 F5 G5 F5 | D5 C5 A4 | C5 D5 F5 D5 | D4`。每小节 8 分低弦 ostinato；太鼓 4/4 疾进 + 16 分 fill；定音鼓每 2 小节；C 段加合唱/锣/钹。
- **《天街云阙》** 20 小节，A `F C Dm Bb F C Bb C` → B `Dm Bb F C Dm Bb C C` → A′ 4 小节。A：`C5 A4 C5 D5 | C5 A4 G4 | A4 C5 D5 F5 | D5 C5 A4 | C5 A4 C5 D5 | F5 D5 C5 | A4 C5 D5 C5 | A4 G4`；B：`D5 C5 A4 G4 | F4 G4 A4 | C5 D5 F5 D5 | C5 A4 G4 | A4 C5 D5 F5 | D5 C5 A4 | C5 D5 C5 A4 | G4`。钟琴 8 分琶音 + 古筝 8 分 + 高垫弦乐 + 合唱 oo。
- **《旭日东升》** 24 小节，A `D Bm G A D Bm A D` → B `G A F#m Bm G A D D` → C `D Bm G A D Bm G A`。A 主题 `D4 E4 F#4 A4 | B4 A4 F#4 | E4 F#4 A4 B4 | A4 F#4 E4 A4 | D4 E4 F#4 A4 | B4 D5 A4 | B4 A4 F#4 E4 | D4`；B 段弦乐接管；C 段号角+长笛+高弦全奏；由独笛→弦乐+合唱→全编渐强。

### 3.3 配器（numpy 合成，无采样）

`scripts/audio/synthlib.py`：`pluck`（加法拨弦=古筝/古琴/竖琴）、`flute`（竹笛）、`strings`（3 声部失谐锯齿+FFT 低通）、`brass`（号角）、`choir`（元音 ah/oh/oo 共振峰加法合唱）、`bell`（非谐波庙钟）、`gong`、`taiko`、`timpani`、`cymbal`、`woodblock`、`shaker`，外加 `reverb`（FFT 卷积混响，合成指数衰减 IR）与 `fold_loop`（把混响尾折回开头，loop 无缝）。

### 3.4 循环、切换与电平

- **无缝 loop**：每章按 `n_loop + 4.5 s` 尾缀渲染 → 卷积混响 → 把尾部混响折回开头 → 峰值/RMS 归一。
- **交叉淡化**：`MUSIC_CROSSFADE_MS = 1400`；新乐章 gain 0 → 1（linear ramp），旧乐章 1 → 0 并在 `now+1.45 s` 停源（AudioBufferSourceNode.stop 定时，无 JS 定时器）。
- **触发**：`AudioExperience.update({routeId, s, timeWeather})` 在 app 每帧调用；`musicSectionFor(routeId, s)` 选章；只有 section 变化才换曲。`street` / `stairs` 用 `ROUTE_SECTION_OVERRIDES`（street→红门，stairs→云梯）。
- **电平**：每章按 RMS 目标归一（0.096–0.120），峰值上限 0.94；128 kbps stereo 44.1 kHz MP3。总线默认音量下（music 0.6 × master 0.8）→ 有效系数 ≈0.48；对话/解说 duck −9 dB。
- **主题音量**：music 总线走 AudioBus，设置里的「音乐」滑杆/静音/duck 全部生效；不另设音量。

---

## 4. 声景设计（8 层，路段 × 时段 × 季节 × 天气 × 风力）

| 层 | 文件（loop） | 听感 | 何时出现（规则摘要） |
|---|---|---|---|
| 山风 `wind` | `wind.mp3` 29.5 s | pink noise 阵风 + 窄带哨音 | 一直在；`base[section] × (0.32+0.68·wind) × 天气`；山顶>山道>岱庙；雪/雨更强 |
| 林鸟 `birds` | `birds.mp3` 28.0 s | 多种 FM 啁啾/颤音/莺鸣/远处布谷 | 白天为主：`0.72·base·dayFactor·dawnBoost·天气·季节`；清晨 ×1.25；雨 0.15 / 雪 0.2 / 夜 0 |
| 虫鸣 `insects` | `insects.mp3` 28.5 s | 蟋蟀脉冲串 + 蝉浪 | 暖季夜间：`0.62·base·warm·天气·(0.12+0.88·夜)`；夏 1 / 秋 .55 / 春 .35 / 冬 0；雨 .35 |
| 溪流 `stream` | `stream.mp3` 20.8 s | 带通噪声 + 气泡 blip | 经石峪（s≈3738.7，±110→220）0.7；云步桥（s≈7038.4，±70→160）0.85；雨后 ×1.25 |
| 飞瀑 `waterfall` | `waterfall.mp3` 20.2 s | 宽频瀑声 + 低频 + 高频嘶声 | 云步桥（s≈7038.4，±40→100）；雨后 ×1.25 / 雨 ×1.2 / 雪 ×0.5 |
| 街市人声 `market` | `market.mp3` 28.0 s | 远处人声 babble（无清晰语义）+ 陶器/木响 + 小铃 | 红门街市（s≈1785，±105→185）主；天街（8812.9）0.55；中天门（6018.7）0.32；白天为主（夜 ×0.25）；雨 ×0.55 |
| 庙宇钟诵 `temple` | `temple.mp3` 30.0 s | 低音 drone + 元音合唱 + 庙钟/锣 + 香火底噪 | 岱庙（s≈40）0.8；红门宫 0.35；斗母宫 0.5；碧霞祠（9168.2）0.8；玉皇顶 0.35；夜晚稍弱 |
| 雨 `rain` | `rain.mp3` 22.5 s | 雨嘶声 + 雨滴 + 低 rumble | 仅 weather=rain：0.72；afterrain：0.12 余滴；其它 0 |

- **输入**：`soundscapeFromView(routeId, s, timeWeatherView)` 读取 `clock.minuteOfDay` → hour、`ambient.daylight`、`ambient.wind`、`weather`、`season`、`temperatureC`；没有 view 时用 hour 的 `daylightFromHour`（5→7 升，17→20 降）与默认 wind 0.35。默认 10:00、clear。
- **平滑**：8 条 loop 加载后全部以 gain 0 启动；`applyMix` 每层目标 gain 变化 >0.005 时从当前值 linearRamp 1.2 s。`update` 每帧调用但只做功在变化时；`computeSoundscape` 是纯函数（<0.02 ms）。
- **分区掩码**：`bandMask(s, center, half, fade)`：中心 1、半宽边缘线性衰减到 0。street/stairs 的自己的 s 轴数值也落在对应 mask 内（street 1785 ≈ 红门街市；stairs 8251–8890 → 云梯/南天门段）。
- **真实感手段**：非单频正弦——山风为 pink noise + 慢包络 + 窄带哨；鸟为多种 FM 啁啾/颤音/远布谷 + 空间 pan + 轻混响；虫为 3.1 kHz 调幅脉冲蟋蟀 + 72–86 Hz 调幅带通蝉浪；溪流为带通噪声 + 420 个上滑 blip 气泡 + 60 个低 gurgle；瀑布为 3 频段噪声；市声为 10 条共振峰 babble 声部 + 敲击/陶铃；庙宇为 choir/低弦/庙钟。
- **限制**：全部合成为主，非实录采样；听感验收需要真机试听（§11）。30 s 左右 loop，长时间可能听出循环周期（可后续加随机 offset/多 loop 变体）。

---

## 5. 26 站解说 · 典故 · 字幕

### 5.1 内容

- 来源文案：`world-src/audio/taishan-guide.json`（`schemaVersion: taishan-guide-1`，`designLevel: true`，`culturalReview: pending`）。
- **26 站，每站**：`id`（与 route-stations 同 id 同序）、`name`、`title`（如「十八盘 · 云梯天险」）、`s`、`narration`（20–40 s 解说词）、`anecdotes`（2–3 条典故）、`qa`（2–4 条问答）、`keywords`、`sourceRefs`（指向 `sources` 的 21 条公开来源）；构建后追加 `audio`、`durationSec`、`cues`。
- 统计：解说词 **2,871 字** → 总计 **626.6 s（10.4 min）**；**113 条字幕 cue**；**53 条典故**；**55 条站点 QA**；**12 条通识 FAQ**。
- 文体：面向游客的口语化讲解（20–40 s 一站），数字用「约」、传说用「相传」；重要事实（1633 级台阶、1545 m、1008 年、726 年等）在 `qa` 与 `anecdotes` 中重复可查。全部标 `designLevel`，**未做文化/史实审校**——见 §11。
- 例（十八盘）：解说「十八盘，是泰山最险峻的一段路……紧十八，慢十八，不紧不慢又十八……」；典故「常见统计：慢十八 393 级、不紧不慢十八 767 级、紧十八 473 级，合计 1633 级……」；QA「十八盘有多少级台阶？」→「常见统计 1633 级……不同口径略有出入」。
- 来源（`guide.sources`，节选）：泰山管委红门游览线、泰山管委望人松/五大夫松、故宫博物院经石峪、山东地情档案（岱宗坊/万仙楼/斗母宫/唐摩崖/对松山）、光明网十八盘、碧霞祠官网、新浪岱顶、齐鲁晚报岱庙、中国新闻网岱庙、中国道教协会红门宫、央视网天街等。

### 5.2 TTS 配音

- `scripts/audio/gen_guide_tts.py`：**edge-tts 7.4.2 · zh-CN-YunyangNeural（男声，专业沉稳）· rate −4%**，`boundary='SentenceBoundary'`。
- 输出 `public/audio/guide/<id>.mp3`（26 个），同时把每句边界写进 `public/audio/guide.json` 的 `cues: [{startMs, endMs, text}]`；cue 时间来自 TTS 真实句边界（100 ns 单位换算 ms），不是按字数估算。
- `gen_guide_tts.py` 可重跑：`--only <id>` 单站重配；失败自动 1.5 s 退避重试 3 次；输出含 `audio.voice`、`audio.generator`、`synthetic:true`。
- 说明：**是合成语音，不是真人录音**；TTS 服务为 Microsoft Edge TTS，重跑需要网络。运行时只读 mp3 + cues，不依赖 TTS 服务。
- 字幕 UI：`audioGuidePanel` 每 150 ms 读 `getGuideState()` → 当前 cue 文本 + 进度条 + `elapsed / duration`。

### 5.3 播放 & duck

- 播放走 `AudioBus.getInput('voice')`（设置里的「语音」音量生效）。
- `playGuide(stationId)`：懒加载 guide.json → 按需 fetch 该站 mp3 → `decodeAudioData` → `AudioBufferSourceNode`（非 loop）→ voice bus → `bus.duck({owner:'guide:<id>', depthDb:-9, attackMs:60, releaseMs:400})`。结束（`onended` 或 update 里 elapsed 超限）→ 停源 + 释放 duck。可中途 stop；重复播放先停旧的。
- `stopGuide()`、`getGuideState()`（`stationId/title/playing/finished/elapsedMs/durationMs/cueIndex/cueText`）、`getNearestStation()`、`getGuideStation(id)`。
- 当前站选择：面板默认取 `getNearestStation()`（|s − station.s| 最近）；下拉可切换 26 站。播 A 站时切到别的站不会自动打断（refresh 把选中同步回正在播放的站）；按「停止」/再按「播放解说」才停。
- 字幕结束态：`finished:true`，保留最后 cue 与时长；开始新解说/stop 清 finished。

---

## 6. AI 导游（离线可用，可接 OpenAI 兼容接口）

### 6.1 离线知识库（默认，无网络）

`answerGuideOffline(guide, question, {stationId})`：
1. 归一化：小写 + 去掉标点空白；去掉疑问填充词（有什么/是什么/在哪里/多少/怎么/介绍/吗…）后取 **content bigrams**。
2. 语料：26 站 `qa`（55）+ 12 条 `faq` + 26 条「介绍一下X」→ narration + 26 条「X有什么典故」→ anecdotes（共 ~145 候选）。
3. **IDF 加权覆盖分**：`df` 统计每个 bigram 的候选出现数，`idf=log(1+N/(1+df))`；`score=Σ idf(hit)/Σ idf(q)`。避免「有什么」这种高频词造成误匹配（例：「泰山有什么特色小吃？」→ 正确 fallback，而不是误配「对松山有什么特别」）。
4. 加分：当前站 +0.12；命中候选 keyword +0.18/个；FAQ 无站上下文 +0.02；站名被提及（最长站名匹配）→ 至少给该站介绍。阈值 0.34。
5. 返回：`{ok, mode:'offline', kind:'qa'|'faq'|'station'|'fallback', text, stationId, stationName, matchedQuestion, confidence, suggestions[], citations[]}`。
6. 加分机制：站名提及（「碧霞祠…」）→ 该站相关；站上下文下泛问（「这里有什么典故？」按当前站返回该站典故/介绍）；未命中 → 推荐问题 + 提示可配置 AI。
7. **已测**：「十八盘有多少级台阶？」→ 1633；「五大夫松是五棵松吗？」→ 不是；「泰山有多高？」→ 1545；「岱庙有什么好看的？」→ 天贶殿；「五岳独尊是谁题的？」→ 玉构；「碧霞祠供奉的是谁？」→ 碧霞元君；「经石峪刻的什么字？」→ 金刚；无关问题 → fallback。`suggestedQuestions` 给出当前站 QA + 典故问题 + 全局 FAQ。

### 6.2 接入 AI（OpenAI 兼容）

- 配置：`shuyou-ts.ai-guide.v1`（localStorage，与音频设置分开），`AiGuideConfig = {schemaVersion:1, enabled, endpoint, model, apiKey, timeoutMs, temperature}`；`sanitizeAiGuideConfig` 仅接受 http(s) endpoint、clamp timeout 2–60 s、temperature 0–1.5；无 endpoint → 仅离线。
- `endpoint` 可以是 base（`https://api.example.com/v1` → 自动补 `/chat/completions`）或完整 URL。`chatCompletionsUrl()` 测试覆盖。
- `buildGuidePrompt(guide, question, {stationId, history})`：system：泰山御道中文 AI 导游；只依据资料；资料没有就直说；传说写「相传」；不编造实时信息；80–220 字；最后可标来源。user：当前景点名/title、本站解说、典故、本站 QA、12 条泰山通识、游客问题；`history` 作为对话轮次插入。
- `askAiGuide`：POST `{model, messages, temperature, stream:false}`；`Authorization: Bearer <apiKey>`（若有）；AbortController 超时；解析 `choices[0].message.content`（string 或 content parts 数组）；**任何失败都回退离线答案**并带 `error`（HTTP 500、网络异常、超时…），不抛错、不挡 UI。
- UI：`audioGuidePanel` 右侧「AI 导游 · 问山」：推荐问题 chips、输入框、回答卡（显示 离线知识库 / AI 导游 / 匹配问题 / 回退错误）；details 里可填 endpoint/model/apiKey → 保存 (localStorage) / 清除（离线）。配置状态一行提示。
- **隐私/安全**：无项目方代理；浏览器直接把问题发到用户填的 endpoint。API key 存本机 localStorage（明文）；同源 XSS 可读——文档明示。不填接口完全离线，不发送任何请求。CSP 未改。
- **没有真实 API key 演示**：单测用 mock fetch 验证请求/解析/回退；真实 AI 输出质量依赖所配模型，未验收。

---

## 7. 运行时架构

```text
App tick ──> AudioExperience.update({routeId, s, timeWeather})
                ├─ musicSectionFor(route, s) → 6 章之一 → AudioBufferSourceNode(loop) → gain → bus.getInput('music')
                ├─ computeSoundscape(...)   → 8 层 gain → bus.getInput('ambience')
                ├─ guide: buffer source → bus.getInput('voice') + bus.duck(-9 dB)
                └─ getGuideState() → subtitle cue / progress
App / UI ──> AudioGuidePanel (KeyU / ♪ 听山) → playGuide / stopGuide / askGuide
AudioDirector（旧）→ 短 cue（ui/stamp/quest…） + dialogueOpen/Close duck；beds:false 关闭旧 drone
AudioBus（task-41）→ 6 bus 音量 / mute / duck / pause / resume / volume settings
```

- `AudioExperience` 与旧的 `AudioDirector` 共用同一个 `AudioBus`（app 已有 `this.audioBus`）；短 cue 与解说/音乐互不抢总线。
- 懒加载：`start()` 只 `await bus.start()`，随后 `_loadAll()` 后台加载 guide.json + 6 曲 + 8 层；`whenReady()` 可 await。`playGuide` 按需加载该站 mp3（缓存）。
- 失败隔离：任意 clip 404/解码失败只记 `status().errors`（去重，最多 20 条），不影响其它 clip 与游戏；`update` 里 try/catch；UI 刷新也 try/catch。
- `dispose()`：停 loop/source、释放 duck、清 buffer；不 dispose 共享的 AudioBus（app 管）；`started=false`；之后调用 update 是 no-op。
- **不新增 DOM/全局事件**：AudioExperience 无 DOM；面板自己在 mount 时挂 DOM。

### 7.1 manifest / 数据契约

- `public/audio/manifest.json`（`taishan-audio-1`）：`music.tracks[6]`（id/title/chapter/bpm/key/bars/loopSec/file/bytes/sha256/rms/blurb）、`ambience.layers[8]`（id/title/file/loopSec/bytes/sha256/rms/blurb）、`guide {data, manifest, voice, rate, stationCount, totalDurationSec}`、`totals`。
- `public/audio/guide.json`（`taishan-guide-1`）：guide 内容 + 每站 `audio`、`durationSec`、`cues`；`faq`、`sources`、`_meta`。可由 `world-src/audio/taishan-guide.json` + `gen_guide_tts.py` 重建。
- 资产共 12.6 MB（6 曲 5.67 MB、8 声景 2.77 MB、26 解说 3.59 MB），全部静态文件，Vite `public/` 原样发布。start 后一次性解码 6 曲 + 8 声景（~9 MB）⇒ 后续可改按章懒加载；当前 e2e 机器可接受。

---

## 8. App 接线（已完成 · 最终 app.ts sha256 `FE357724…4813`，208,505 B）

窗口顺序：pano-entry-vista → pano-avatar（66/66 PASS，hash ffb0d7f5…）→ 本任务 → 冻结（已通知 pano-gate-rebind）。最终 app.ts = `FE357724872A172983713B1DD88899353DEDD35E89C0CDC71B92005C1D7B4813`（208,505 B，17:06:58；在 `FA7ACEB4…F3474` 上仅追加 HUD locked 提示 ` · U 听山` 12 B，随后冻结）。`world.v2/v3 contentHash = a55922c3543c803e` **未变**（未动 world 数据）。

**app.ts 改动点**：

- import `AudioExperience` + `AudioExperienceStatus`、`AudioGuidePanel` + `AudioGuidePanelDebug`；`OpenWorldApi` 增加 `audioExperience()` / `audioGuide()` / `audioGuideToggle(force?)`。
- 字段：`audioExperience` / `audioGuidePanel`（与 `audioBus` 同排）。boot：`new AudioExperience({ bus: this.audioBus })`（在 `audioBus` 建好之后，不建 AudioContext）；`initAudioGuide()`（在 `initPhotoSettingsUi()` 之后）挂载面板 → `#audio-guide-fab` + `#audio-guide-layer`。
- `initGameplay()`：`new AudioDirector({ bus: this.audioBus, beds: false })` → 旧 5 个 oscillator drone 不再启动。`AudioDirectorOptions.beds?: boolean` 默认 true（旧单测仍以 default 路径验证）；app 传 false。`gameplayAudio.status().beds === false`。
- `begin()`（用户手势）＋ `startForTest()`：`void this.audioExperience?.start()`；`frame()` 中 `tickLandscape(dt)` 之后 `tickAudioExperience()` → `audioExperience.update({ routeId: this.zone?.id ?? null, s: this.lastS, timeWeather: gameplay?.timeWeatherRenderView() ?? null })`。
- `onGameplayScreenChange()`：当没有 `gameplayAudio`（stairs / plain full）时，`paused→audioExperience.pause()`、`playing→audioExperience.resume()`；有 gameplayAudio 时双方共用 AudioBus，由 AudioDirector 调一次 bus.pause/resume（避免重复 resume）。
- pointer-lock 丢失自动暂停的条件增加 `&& !this.audioGuidePanel?.isOpen()`（同 map/settings 的处理）；`onOverlayScreenChange` 在离开 playing/title 时关闭面板。
- `onKey()`：面板打开时 Esc 或 U 关闭并吞掉后续；playing/title 时 **U** 打开面板；`audioGuideToggle(force?)` 为 fab / U / Esc / dev API 的同一入口。
- `initAudioGuide()` 的 onOpen：`input.releaseKeys()` + 若 pointer lock 在本 canvas 则 `exitPointerLock()`；pointerlockchange 的 guard 已在上面加 `audioGuidePanel.isOpen()` → 屏幕保持 playing（c-slice 同款）。
- `dispose()`：`audioGuidePanel.destroy()`、`audioExperience.dispose()` 后置 null（不 dispose 共享 AudioBus）。
- `window.__openworld` 新增：`audioExperience()`（完整 status：section/musicPlaying/loadedMusic/loadedAmbience/soundscape/guide/bus snapshot/errors）、`audioGuide()`（open/stationId/playing/finished/cueIndex/asking/aiMode/aiConfigured/historyLen）、`audioGuideToggle(force?)`。

**交互路径**：开始行走（点击 `#start-btn`）→ AudioBus resume → 后台加载 guide.json + 6 曲 + 8 声景 → 当前乐章自动播放。HUD 操作提示（`#hud-hint`）在 pointer lock 时追加「· U 听山」。按 **U** 打开「听山」：当前乐章/声景条、26 站下拉、▶ 播放解说（字幕 + 进度 + duck −9 dB）、历史典故、右侧 AI 导游（离线/已配置 AI）。Esc 关闭面板（仍 playing，pointer lock 已释放）；再按 Esc 进入暂停 → bus suspended；Esc 恢复。HUD 右上另常驻 `♪ 听山 · <乐章>` 浮动按钮（pointer lock 时被 canvas 覆盖，鼠标点击不可用——这是浏览器 pointer lock 的固有行为，故主入口是 U 键；未锁定时可点 fab）。

---

## 9. 测试与证据（2026-12-20 · Node v24.15.0 · Chromium headless）

| 检查 | 命令 | 结果 |
|---|---|---|
| TypeScript | `npx tsc --noEmit` | exit 0（无输出） |
| 全量 unit | `npm run test:unit` | **905 tests / 903 pass / 2 skipped / 0 fail**（本任务前 891 → 新增 14 个 panoramaAudio）；其他线随后再补测试，17:09 最新 **951 / 949 pass / 2 skipped / 0 fail** |
| 其他线在 FE3577 复核 | pano-avatar avatar-app-e2e | **66/66 PASS**（`evidence/p1-avatar/app-e2e.json`，inputs.appTsSha256=fe3577…） |
| 新模块 unit | `node --experimental-strip-types --test tests/unit/panoramaAudio.test.mjs` | **14 / 14 pass** |
| 音频体验 e2e | `node tests/audio-experience-e2e.mjs`（= `npm run audio:e2e`） | **43 / 43 PASS** → `evidence/pano-audio/audio-experience-e2e.json` |
| C 切片 e2e 回归 | `node tests/c-slice-e2e.mjs` | **309 / 309 PASS**（原 308；改 1 断言 + 加 1 check）→ `evidence/c-slice-e2e.json` |
| D 主线 e2e 回归 | `node tests/d-mainline-e2e.mjs` | **450 / 450 PASS**（未变） |
| 音频资产 QA | `python scripts/audio/audit_audio_assets.py` | ok=true（6/8/26 全有，mutagen 时长匹配，sha256 对 manifest）→ `evidence/pano-audio/audio-assets-qa.json` |

**给 pano-gate-rebind 的变动清单**（已 message 交接）：

- `tests/c-slice-e2e.mjs`：`start.audioStarted` 中 `g.audio.beds === true` → `=== false`（旧 drone 已禁用）；新增 `start.audioExperienceStarted` check → 308→**309**。
- `package.json`：`test:unit` 末尾追加 `tests/unit/panoramaAudio.test.mjs`（891→**905** tests）；新增 script `audio:e2e`（**43** checks）。未接 `check:e2e`/`check` 聚合（避免 gate 重绑时改变既有脚本调用链，lead/gate 可决定是否纳入）。
- 新增 e2e 文件 `tests/audio-experience-e2e.mjs` @ `?zone=full&vista=0&quality=standard`：boot 未启动 → 点击 start → AudioBus running、6 曲 + 8 声景 loaded、daimiao 起播 → teleport s=1785/3000/7038/9168/9700 → hongmen/shandao/yunti/tiandao/riguan 六段全部切到且 soundscape（market/birds/stream+waterfall/temple）正确 → U 开面板（pointer lock 释放，screen 仍 playing）→ 26 站 options、玉皇顶解说、scene 条 → 播放解说：subtitle cue、elapsed>500、duck 1 且 music gain 0.48→0.17 → stop → 离线 AI 答「十八盘有多少级台阶？」含 1633、mode 离线 → 切到十八盘解说/典故含 1633 → Esc 关面板（仍 playing）→ Esc 暂停（bus suspended）→ Esc 恢复（bus running）→ no errors。
- `evidence/pano-audio/task-111-summary.json`：app sha、world contentHash、文件清单、计数汇总。
- **未改**：`world.v2/v3` 数据/contentHash（仍 `a55922c3543c803e`）、任何 gate 脚本/evidence gate 报告、B1 证据、`check:e2e` 脚本、`docs/gates/`。
- **已知 flake**：一次 c-slice 运行 `extend.timeHudMatchesView` 失败（游戏分钟边界的既有时间 HUD race，非音频断言）；同一 app hash 立即重跑 309/309 PASS。

**单元测试覆盖（14）**：资产/ manifest 一致性（6 曲 + 8 层 + 26 站存在、bytes/sha256、cue 顺序/时长）；musicScore 六段连续边界 + route override + progress；soundscape 的风/鸟/虫随时段/季节/天气/海拔单调性 + 8 层位置掩码（溪/瀑/市/庙）+ soundscapeFromView 映射；aiGuide 配置 sanitize/存储/URL、离线检索 seeded QA + 拒绝无关问题 + 站上下文、prompt/history、AI mock 成功/HTTP 失败/网络异常/分段 content 回退；AudioExperience 加载/六段切换/交叉淡化/8 层增益/解说播放/duck/字幕 cue/结束/stop/onended/未启动/失败隔离/askGuide 离线+AI；UI helpers。

**未验收项**：见 §11（听感、文化审校、真实 AI key）。

---

## 10. 复现

```powershell
cd D:/project/opensource/shuyou-taishan/openworld
python scripts/audio/taishan_music.py            # 6 首（numpy，~80 s）
python scripts/audio/taishan_soundscape.py       # 8 层（numpy，~35 s）
python scripts/audio/gen_guide_tts.py            # 26 站 TTS（edge-tts，需网络，~42 s）
python scripts/audio/build_audio_manifest.py     # 合并 + 校验
python scripts/audio/audit_audio_assets.py       # mutagen 时长/QA → evidence
node --experimental-strip-types --test tests/unit/panoramaAudio.test.mjs
npx tsc --noEmit
```

依赖：Python 3.12 + numpy + lameenc（mp3 编码）+ edge-tts（仅配音需要）+ mutagen（仅审计需要）。生成脚本在 `scripts/audio/`，均带 `--only` 便于单曲/单层重渲染。

---

## 11. 边界 / 未做 / 风险

- **听感未人工验收**：配乐/声景是程序合成，**没有**经过真人试听评估；「是否宏大、是否好听、循环是否自然」需要 lead/用户真机听一遍再迭代。可由音频导演调整旋律/配器/电平；数据与脚本都可改。
- **文化/史实未校审**：26 站解说与典故为 design-level 改写（源自公开资料），年代、数字、传说需文化顾问复核；`culturalReview: pending`。传说均写「相传」；仍可能有出入。来源 URL 在 `guide.sources`。
- **TTS 合成**：zh-CN-YunyangNeural 合成语音，语气/断句受 TTS 影响；非真人录音；需要网络重新生成。发布前建议换自录/授权配音或保留 TTS 声明。
- **没有外部音乐素材**：所有配乐/声景原创合成（无版权风险）；代价是音色真实度不如专业采样库。若后续引入授权采样，可替换 `public/audio/music/*.mp3`/声景同名文件，不改代码（manifest 需重生成）。
- **AI 接口未经真实 key 验证**：只做 mock 测试；AI 输出质量、CORS、模型可用性取决于用户的 endpoint。API key 存 localStorage（明文）——文档明示，未做后端代理。
- **性能**：start 后一次解码 14 个 buffer（约 9 MB mp3→PCM），可能增加 ~1 s 后台解码；未做按需加载。8 条声景 loop 全部常开（低增益）；CPU 占用轻但非 0。字幕 UI 150 ms 轮询仅面板打开时。
- **未做**：音乐自适应编曲（按天气/季节变化配乐）——目前只有声景；多语言解说；语音识别问答（只文本）；脚步/钟声 3D 空间化；离线 AI；句子级字幕高亮（只有 cue 级）。
- **demo 与真实环境**：e2e 走 Chromium headless；headless 播放音频的真实输出未听。音频上下文需要用户手势（start 在「开始行走」点击里调用，沿用既有约定）。
- **旧 AudioDirector drone**：必须通过 `beds:false` 关闭，否则与新区配乐叠着「嗡嗡」；见 §8 接线。旧单测的 `beds:true` 默认路径仍保留。

---

## 12. 与用户验收的对应

1. 「有旋律、宏大」→ 进游戏后点 ♪ 听山 → 选站听解说；或到玉皇顶/日观峰段自动切至《旭日东升》听配乐。
2. 「不同路段不同配乐」→ 走过 0 / 700 / 2000 / 6100 / 8600 / 9700 m 应分别听到 6 首不同曲；切换点见 `musicSectionBoundaries()`。
3. 「山林风声虫鸟」→ 山道（s 1902–6019）白天听林鸟 + 山风；夏夜听虫鸣；云步桥附近听溪 + 瀑布；红门街市听市声；岱庙/碧霞祠听庙钟。可设时间/天气验证：`window.__openworld.gameplaySetTime(...)` / `gameplaySetWeather('rain')`。
4. 「景点解说、历史典故」→ ♪ 听山 → 选择当前/任意站 → ▶ 播放解说 → 字幕 + 故事；面板下方「历史典故」。
5. 「AI 介绍解读」→ 面板右栏提问；不配 endpoint 为离线知识库（可答预设 55+12 问及站上下文）；在 details 填 endpoint/model/key → AI 自由问答。

---

## 13. Audio-v2（task-112）：到点自动解说 · 28 个 POI · 行走字幕 · 设置开关

> 2026-12-20 追加 · owner `c-audio-bus` · 用户反馈：「听解说能否在操作时同步播放，听解说到了固定地点要自动播放，可以在设置里面设置关闭等。听解说内容要再全面一些，特别是 26 个景点……甚至人物跑到石碑或建筑物都有响应的来历、故事介绍，自动播放。」

### 13.1 做了什么（一句话）

走近 **26 站** 与 **28 个石碑/建筑/古树/泉瀑/山石/门坊/观景 POI** → 按 x/z 距离自动播对应解说（无需打开「听山」、不退出 pointer lock）；行走时底部出现**非模态字幕 HUD**；设置 → 音量新增「到点自动解说」「自动解说字幕」两个开关（默认开、即时生效、localStorage）；26 站解说扩写近一倍，并新增 28 段 POI 来历/故事解说。关闭面板不再停止解说。

### 13.2 数据 & 素材（audio-v2 之后）

| 项 | task-111 | audio-v2 |
|---|---:|---:|
| 站解说字数 | 2,871 | **5,349**（每站 170–305 字） |
| 站解说时长 | 626.6 s / 10.4 min | **1,149.3 s / 19.2 min** |
| POI 解说 | — | **28 个 / 4,977 字 / 1,066.0 s / 17.8 min** |
| 解说总时长 / 字幕 cue | 626.6 s / 113 | **2,215.3 s / 36.9 min / 327** |
| guide 音频体积 | 3.59 MB | **12.70 MB**（26 站 + 28 POI，TTS `zh-CN-YunyangNeural` −4%） |
| 音频总资产 | 12.62 MB | **21.14 MB**（music 5.67 + ambience 2.77 + guide 12.70） |
| 自动触发点 | — | **54 = 26 站 + 28 POI** |

- 源数据：`world-src/audio/taishan-guide.json`（扩写后的 26 站 + `pois` + `autoGuide` + 每站 x/z/triggerRadiusM）；新增 `world-src/audio/taishan-pois.json`（28 POI 源）。
- 产物：`public/audio/guide.json`（含 `pois`、x/z、cues）、`public/audio/guide/*.mp3`（26 站重配音 + 28 个 `poi.*.mp3`）、`public/audio/guide/manifest.json`、`public/audio/manifest.json`（schema `taishan-audio-2`，guide.poiCount=28, totalDurationSec=2215.3）。
- TTS：`scripts/audio/gen_guide_tts.py` 已支持 stations + pois（edge-tts SentenceBoundary → cues）；`build_audio_manifest.py` / `audit_audio_assets.py` 校验 26 + 28 音频、时长、cue、x/z、stationId。
- 新增证据：`evidence/pano-audio/audio-autoguide-e2e.json`（39 checks）、`audio-experience-e2e.json`（44 checks）、`audio-assets-qa.json`（guidePois 28 / guideTriggerCount 54 / guideCueCount 327）。

**28 个 POI 清单**（kind / stationId / x,z / radiusM）：

| # | POI | kind | station | x,z | r |
|---|---|---|---|---|---:|
| 1 | 天贶殿 | 建筑 | daimiao | -10.13, -80.16 | 34 |
| 2 | 汉柏院 | 古树 | daimiao | 82.47, 86.34 | 32 |
| 3 | 正阳门 | 门坊 | daimiao | 24.31, 192.47 | 26 |
| 4 | 岱庙坊 | 门坊 | daimiao | 28.58, 226.20 | 28 |
| 5 | 铜亭（金阙） | 建筑 | daimiao | 27.57, -164.75 | 24 |
| 6 | 遥参亭 | 建筑 | daimiao | 37.60, 297.63 | 26 |
| 7 | 飞云阁 | 建筑 | hongmengong | -259.45, -1780.47 | 22 |
| 8 | 元君殿 | 建筑 | hongmengong | -279.45, -1789.27 | 22 |
| 9 | 孔子登临处坊 | 门坊 | yitianmen | -246.96, -1783.59 | 20 |
| 10 | 《金刚经》石坪 | 碑刻 | jingshiyu | -626.44, -3362.12 | 28 |
| 11 | 高山流水亭 | 建筑 | jingshiyu | -650.64, -3366.52 | 20 |
| 12 | 云桥飞瀑 | 泉瀑 | yunbuqiao | -1609.42, -5678.66 | 24 |
| 13 | 五大夫松古松 | 古树 | wudafusong | -1619.38, -5710.99 | 22 |
| 14 | 望人松 | 古树 | wangrensong | -1689.51, -5735.66 | 22 |
| 15 | 万丈碑 | 碑刻 | chaoyangdong | -1743.11, -5740.63 | 20 |
| 16 | 对松山松海 | 观景 | duisongshan | -1887.12, -6143.26 | 30 |
| 17 | 龙门坊 | 门坊 | shibapan | -2173.10, -6444.03 | 22 |
| 18 | 紧十八盘 | 观景 | shibapan | -2359.78, -6740.73 | 30 |
| 19 | 摩空阁 | 建筑 | nantianmen | -2359.80, -6740.70 | 20 |
| 20 | 天街坊 | 门坊 | tianjie | -2168.13, -6734.48 | 22 |
| 21 | 碧霞祠铜瓦大殿 | 建筑 | bixiaci | -1937.64, -6783.87 | 26 |
| 22 | 《纪泰山铭》 | 碑刻 | tangmoya | -1900.32, -6809.97 | 24 |
| 23 | 五岳独尊石刻 | 碑刻 | wuyueduzun | -1897.70, -6886.89 | 22 |
| 24 | 极顶石 | 山石 | yuhuangding | -1935.98, -6917.75 | 20 |
| 25 | 拱北石 | 山石 | riguanfeng | -1697.49, -6830.60 | 24 |
| 26 | 玉液泉 | 泉瀑 | kuaihuosanli | -1519.24, -5235.73 | 26 |
| 27 | 中天门石坊 | 门坊 | zhongtianmen | -1441.15, -4891.01 | 20 |
| 28 | 乾隆《回马岭》诗刻 | 碑刻 | huimaling | -1519.52, -4513.92 | 24 |

坐标来源：`public/data/world.v3.json` 各 `attraction.legacyViews[].lookAt` 的 x/z（设计级近似，非实测）；站 x/z 来自 `world-src/route-stations.json` 的 x/z。

### 13.3 自动解说规则（`src/audio/autoGuide.ts`，纯状态机）

- **进入**：玩家 x/z 到 trigger 中心距离 ≤ `radiusM`（站 30 m、POI 20–34 m）；**离开**：> radius + hysteresis（默认 12 m）才算出区（抖动不重触发）。
- 进入即 enqueue（去重；上限 `queueMax=4`）。队列排序：**站 priority 0 先于 POI priority 1**，同级按进入时距离近者先。
- `takeNext(nowMs)` 仅在当前无解说时被调用：跳过「已经走出它的区」或仍在 `cooldownMs=15000` 的条目；选中后 `playingId` 置位、记 cooldown。离开后重新进入可再次触发（过 cooldown 后）。
- 密集处（如五大夫松站+古松 POI、一天门+红门宫+飞云阁+孔子登临处、碧霞祠+铜瓦大殿）：先播站，再播仍在其区内的 POI；若已走远，排队的 POI 被丢弃（不迟到播报）。
- `setEnabled(false)`：清队列/inside/cooldown/playing；`setEnabled(true)` 后下一帧会重新发现当前所在区并（重新）触发。手动 `playGuide` 会清空自动队列且 `auto=false`；手动解说不会被 autoGuide 开关打断。
- 播放条件：`scene.playing === true`（`gameRoot.state === "playing"`）才观察触发；暂停时 AudioBus suspend；**进入对话时 app 调 `stopGuide(true)`**（立即释放 guide duck，保证 c-slice `audio.dialogueDuck` 的 `ducks === 1`），对话结束不会立刻重播同区。
- 自动解说自然播完：duck 立即释放（避免自动串播/对话前释放中 duck 叠加）；手动切换解说：上一 duck 立即释放；`playGuide` 结束后 `_finishedGuide` 保留 `entryId/entryKind/auto`。
- 若自动开始失败（如 mp3 缺失）：`onStartFailed` 回滚 cooldown 与 playing，让下次进入可重试（错误进 status().errors）。

**AudioExperience API 增量**：`AudioScene` 新增 `x` / `z` / `playing`；`playGuide(entryId, {auto?})` 同时接受 station 与 POI；`getGuideState()` 新增 `entryId` / `entryKind` / `auto`；新增 `getGuideEntry`、`getPoisForStation`、`setAutoGuide`、`isAutoGuideEnabled`、`getAutoGuideState`；`status().autoGuide`（enabled/queue/inside/playingId/autoStartingId/triggerCount）；`stopGuide(immediate?)`。

### 13.4 UI / 设置 / app 接线

- **非模态字幕 HUD** `#audio-guide-subtitle`（`src/ui/audioGuidePanel.ts`，200 ms timer）：仅当「面板未开 + guideSubtitles 开 + 正在播」时显示；`pointer-events:none`；内容 =「自动解说 · 标题 / 当前字幕句 / 0:12 / 1:04 · 按 U 打开听山 · 设置可关闭自动解说」。
- **关闭「听山」面板不再 stopGuide**（这是行为改变：之前 close 会停）；可点播解说→Esc/关闭→边走边听字幕。面板新增：`#ag-auto-status`（到点自动解说开/关、54 个触发点、是否自动播放）、`#ag-pois`（当前站 POI 按钮，点击试听，如岱庙 6 个）。
- **设置**：`settings.ts` 新增 `autoGuide: true`、`guideSubtitles: true`（`sanitizeSettings` 用 `!== false`；SettingsPatch 同步）；`settingsPanel.ts` 音量区新增 `#settings-autoguide`「到点自动解说（走近 26 站与石碑/建筑自动播放）」与 `#settings-guidesubtitles`「自动解说字幕（行走时底部显示解说文字）」，`settingsControlPatch` 映射 + render/setChecked + data attrs。
- **app.ts**：`tickAudioExperience()` 传 `x: snapshot.x, z: snapshot.z, playing: gameRoot.state === "playing"`；`initAudioGuide()` 按 settings 调 `setAutoGuide` / `setSubtitlesEnabled`；`applySettingsToRuntime()` 即时应用两设置；`onGameplayScreenChange` 在 `screen === "dialogue"` 时 `audioExperience.stopGuide(true)`；其余（pointer lock guard、U/Esc、dispose 等）沿用 task-111。
- 未改 world contentHash（仍 `a55922c3543c803e`）、未改 gate 脚本；auto-guide 无世界几何改动（纯 x/z 距离）。

> **最终合并 app.ts**（audio-v2 + pano-avatar 脚步音/跪拜）：sha256 `E45D5522167ED0862F7775D3E1EF70EB5A19F9F7141F8B3275A25ACBA151ADF1`，211,493 B，2026-12-20 17:58:48。audio-v2 的 `stopGuide(true)` / `setAutoGuide` / `setSubtitlesEnabled` / `x,z,playing` 钩子在合并后全部保留；unit 967、audio e2e 44/44、audio-autoguide e2e 39/39 均在最终 app 上重跑。

### 13.5 测试与证据（追加）

- `npx tsc --noEmit` → 0。
- `npm run test:unit` → 最终合并 app：**967 tests / 965 pass / 2 skipped / 0 fail**（audio-v2 新增 10：`tests/unit/audioAutoGuide.test.mjs` 8 个纯逻辑含 settings + `panoramaAudio.test.mjs` 2 个 AudioExperience 自动解说集成；`panoramaAudio` 14 → 16，资产断言更新为 26 + 28；其余 +6 为 pano-avatar 的 footstep 测试）。
- `node tests/audio-autoguide-e2e.mjs` → **39/39 PASS**：设置默认/真实 UI 开关、启动即自动播岱庙、无面板/pointer lock 保留、行走 0.43 m 时解说继续、U 开面板显示 POI 列表（岱庙 6 个）与 auto 状态、Esc 关面板解说继续、字幕回归、s=81 自动播天贶殿 POI、设置关当前+拦下一条、重开重新发现、字幕开关、五大夫松站→古松 POI 排队。
- `node tests/audio-experience-e2e.mjs` → **44/44 PASS**（原 43 + 手动流程开始前 `settingsUpdate({autoGuide:false})` 的 1 条；所有原断言保持）。
- `node tests/c-slice-e2e.mjs` → **309/309 PASS**（自动解说在对话打开时立即 stopGuide(true)，`audio.dialogueDuck` 仍 `ducks===1`；无音频相关回归）。
- `node tests/d-mainline-e2e.mjs` → **450/450 PASS**（主线 26 站全程：自动解说未影响任务/对话/事件/存档）。
- `node tests/pano-config-ui-e2e.mjs` → **53/53 PASS**（设置面板新增 2 个 checkbox 未破坏 preset/焦点/jump 等原断言）。
- `python scripts/audio/build_audio_manifest.py` + `audit_audio_assets.py` → ok=True；`guideStations 26 / guidePois 28 / guideTriggerCount 54 / guideCueCount 327 / guideNarrationChars 10326`。
- **world 冻结后复跑（18:10–18:13）**：world.v3 sha `6d441c69…`（contentHash `a55922c3543c803e` 不变）、daimiao collision `ddf8feba…`（pano-daimiao-routefix 18:09:26 冻结）→ audio e2e 44/44、audio-autoguide 39/39、c-slice 309/309、d-mainline 450/450 全部 PASS；unit 967。最终 app `E45D5522…`。

### 13.6 边界 / 风险（audio-v2 新增）

- POI 的 x/z 是 legacyViews lookAt 设计级近似，不是实测点位；部分岱庙院内 POI（汉柏院 106 m、正阳门 197 m、岱庙坊 231 m 离主路线最近点）需要真的走近（进院）才触发；主路近点（天贶殿 29.5 m、云步桥飞瀑 9.2 m、五大夫松 1.1 m、唐摩崖 1.8 m、拱北石 3.7 m 等）正常触发。
- 自动解说可能很长（站 36–64 s、POI 33–44 s），密集处靠 queue + 离开丢弃 + cooldown 控制；如用户觉得吵可在设置关闭；自动解说不会在暂停/对话/拍照时开新条。
- 未做真人听感验收、未做真实 AI key；文案仍 `designLevel=true, culturalReview=pending`；POI 文案同样待文化顾问审校。
- 只在 Chromium headless 1280×800 验收；未做移动端/读屏器完整回归。

---

## 14. Audio-v3（task-116）：去嗡降噪（背景声杂音/嗡嗡响修复）

> 2026-12-20 19:47 用户反馈：「背景声有杂音，嗡嗡响。」 · owner `c-audio-bus` · 授权：lead（task-116）。只动音频资产 / `scripts/audio` / 文档 / 证据；**未改 `app.ts` / `soundscape.ts` 权重 / autoGuide / guide TTS / world**。

### 14.1 诊断（改前频谱审计）

默认起点（`full`, s=0，岱庙坊）实测 `audioExperience().soundscape` = **temple 0.80 + wind 0.262 + birds 0.236**（music = 《岱庙晨钟》）。对 14 个 mp3 做 ffmpeg decode → 44.1 kHz mono → mean Hann 65536-pt PSD 审计后：

- **temple 0.8**：持续 73 Hz（D2）峰值 32 dB over local median；<120 Hz 占 **12.9%** 能量；源为 `strings D2/A2` 低弦 drone + choir D3/A3/D4 + 48 Hz gong。
- **music 六首**：低弦 D2/A2 + `add_pad`/`add_bass`（根音 98–175 Hz）；<120 Hz 总和 **50.4%**（逐首 2.5–21.3%），147/262/293 Hz 等峰值 20–34 dB。
- **wind**：90–900 Hz 粉噪 + whistle；<120 Hz 14.6%，rms 0.11（全资产最高，−17.5 dB），90 Hz high-pass 太低。
- **waterfall** <120 Hz **42.7%**；**market** 19.3%；**rain** 5.4%；stream 0.4%；birds 0%；insects 0.8%。
- 排除其它原因：无 click（>8×rms 0 次）、DC≈0、loop seam = 0–0.001、peak ≤0.9（无削波）→ 是**持续低频 drone/rumble + 噪声层**，不是爆音/DC/接缝；另 ambience 仅 **112 kbps**、music 128 kbps（LAME 低码率对噪声层会有 swish 杂音）。

### 14.2 改了什么（audio-v3）

- `synthlib.tame_low_end()`：零相位 high-pass + low-shelf（只在 master 阶段削 sub/low band，不动旋律中频）。
- **music**：`finish()` 加 high-pass 78 Hz (order 2) + low-shelf −8 dB @ 220 Hz，再按原 target_rms 归一；《岱庙晨钟》D2 drone 0.16→0.05、A2 0.10→0.03；编码 **128→160 kbps**。
- **temple**：**删掉 D2/A2 低弦 drone 与 48 Hz gong**；choir 移到 D4/A4/D5 且更轻（0.18/0.11/0.05）；保留钟声（D3/A3/D4）；room tone 改 500–2600 Hz 轻气声；tame_low_end hp120/−6@260；rms 0.06→0.05；编码 192。
- **wind**：body band 90→170 Hz high-pass；air 0.24→0.32；whistle 0.5→0.32；tame_low_end hp160/−6@320；rms 0.11→0.075。
- **waterfall**：low band `high=45→130` 且 0.9→0.4；tame hp100/−6@240；rms 0.115→0.09。
- **market**：bed high-pass 70→150 Hz，0.13→0.07；tame hp110/−4@240；rms 0.07→0.055。
- **rain**：body high 260→320；低雨 rumble 0.05→0.02（hp110）；tame hp130/−4@280；rms 0.085→0.07。
- **stream**：tame hp100/−4@260；rms 0.075→0.065。**birds/insects 不变**（无低频问题）。
- **编码**：ambience **112→192 kbps**；music **128→160 kbps**。manifest 增 `audioRevision: "audio-v3"`；`build_audio_manifest.py` / `audit_audio_assets.py` / 新 `audit_low_end.py` 重跑。
- 未改 `soundscape.ts` 任何权重/语义/`SOUNDSCAPE_LAYERS` 文案（原单测断言原样通过）；未改 `app.ts`（audio-v3 期间 app 由其他线更新到新 hash，与音频无关）。

### 14.3 结果（同一审计，改前 → 改后）

| 文件 | rms dB | <120 Hz % | centroid Hz | 最强低峰 |
|---|---|---|---|---|
| music:daimiao | −20.3 → −20.5 | 5.1 → **0.3** | 430 → 489 | 147Hz:34→33dB |
| music:hongmen | −18.9 → −19.0 | 5.4 → **1.2** | 576 → 658 | 293Hz:31→31dB |
| music:shandao | −19.9 → −19.9 | 3.1 → **0.7** | 474 → 519 | 165Hz:27→28dB |
| music:yunti | −19.2 → −19.4 | 21.3 → **3.9** | 443 → 601 | 262Hz:31→31dB |
| music:tiandao | −19.9 → −19.8 | 2.5 → **0.8** | 488 → 531 | 174Hz:34→34dB |
| music:riguan | −18.6 → −18.6 | 13.0 → **3.5** | 437 → 523 | 147Hz:28→29dB |
| ambience:wind | −17.5 → **−20.7** | 14.6 → **0.2** | 639 → 1617 | 无窄峰 |
| ambience:temple | −24.4 → **−26.1** | 12.9 → **1.2** | 400 → 482 | 73Hz:32→37dB（瞬态钟 0.5× 分音，非持续；steady −0.49） |
| ambience:waterfall | −19.3 → **−21.2** | 42.7 → **0.6** | 681 → 2285 | 无窄峰 |
| ambience:market | −23.5 → **−25.4** | 19.3 → **0.6** | 364 → 559 | 166Hz:8dB |
| ambience:rain | −22.1 → **−23.4** | 5.4 → **0.1** | 4543 → 6081 | 无窄峰 |
| ambience:stream | −22.9 → **−24.0** | 0.4 → **0.1** | 1553 → 1654 | 无窄峰 |
| ambience:birds | −26.9 → −26.8 | 0 → 0 | 2512 → 2514 | — |
| ambience:insects | −24.1 → −24.0 | 0.8 → 0.8 | 5361 → 5465 | — |

- 汇总：**music <120 Hz 50.4% → 10.4%**（−79%）；**ambience <120 Hz 96.1% → 3.6%**（−96%）。
- 电平：ambience 下调（wind −3.2 dB、temple −1.7、waterfall −1.9、market −1.9、rain −1.3、stream −1.1）；music 基本不变（−0.2 ~ 0.0 dB）→ 背景声不再盖过音乐。
- 体积：总音频 21.14 → **24.54 MB**（music 7.08 + ambience 4.76 + guide 12.70 不变）；音频文件 6+8 重新生成；guide TTS 未动。
- QA 阈值（`audit_low_end.py`）：music <120% ≤5.0、ambience <120% ≤2.0、peak ≤0.95 → **ok=true**（见 `evidence/pano-audio/audio-noise-audit.json`，含 baseline 对照）。

### 14.4 测试（audio-v3 后）

- `python scripts/audio/audit_low_end.py` → ok=true；`build_audio_manifest.py` → OK 24.54MB；`audit_audio_assets.py` → ok=true。
- `npm run test:unit` → **991 tests / 989 pass / 2 skipped / 0 fail**（当前全仓；`panoramaAudio` 16 项原样通过，soundscape 权重断言不变）。
- `node tests/audio-experience-e2e.mjs` → **44/44 PASS**；`node tests/audio-autoguide-e2e.mjs` → **39/39 PASS**（在 audio-v3 资产上重跑）。
- 其它 e2e（c-slice/d-mainline 等）未在 audio-v3 改动后重跑（不改 TS 语义，由 lead 统一 gate 重绑全量覆盖）。

### 14.5 边界

- 量化验收基于频谱审计 + e2e；**没有人工监听**（无法在本环境监听），请用户实际听感反馈。若仍觉得 wind 太“飒”或 temple 钟声偏低，可再调。
- temple 的 73 Hz 是 D3 钟的 0.5× 瞬态分音（钟声自然衰減，非持续 drone）；其低带能量占比 1.2%，steady −0.49（高度不恒定）。
- `tame_low_end` 是全局零相位 EQ：music 的低音会变薄/变清晰；已通过保持 target RMS 使听感响度不降。
- 未改 `soundscape.ts` 的层级权重/语义，因此原各层相对关系与测试完全保持；若用户需要更「安静」，下一步可单独调音量或场景权重。

---

## 15. Audio-v4（task-128）：诗咏 · 帝王封禅听史

> 2026-12-20 · 用户：「根据景点，把著名古人对景点或泰山的古诗，词，典故等加入听山讲解音频。」并补充：「包括帝王封禅泰山的历史等内容。」 · owner `c-audio-bus` · 只改音频数据 / TTS / 听山 UI / 文档 / 证据；**未改 app.ts**。

### 15.1 交付概览

- **33 条诗咏/经典**（26 站全覆盖，每站 1–2 条）：顶部 `guide.poems`，每条 `{id, stationId, title, author, dynasty, text, note, sourceRefs}`；站上 `poemIds` 建立关联。**诗原文与作者直接并入站 narration 并重配 TTS**（不是只显示文字）——自动解说与手动播放都会把诗读出来。
- **7 章「帝王封禅 · 听史」**：`guide.history` 每章 `{id, order, name, title, era, text, sourceRefs, audio, durationSec, cues}`；可在「听山」面板中逐章点播（`GuideHistory` / `entryKind: 'history'`）。
- **「听山」UI**：新增「诗咏 · 古人题泰山」卡片（标题 / 朝代·作者 / 原文 / 注 / 来源）与「帝王封禅 · 听史」7 条按钮（点播、当前播放高亮、关面板续播）。
- 新增/修正 `guide.sources` 到 58 条（古籍、泰山管委诗刻、山东地情档案等）；全部 content 仍 **designLevel=true / culturalReview=pending**（设计级整理，待文化顾问审校）。

**规模变化**：站 narration 5,349 → **7,319 字**（每站 45–92 s；原 36–64 s），站时长 1,149.3 → **1,570.2 s**；POI 不变（4,977 字 / 1,066.0 s / 28）；history **927 字 / 198.7 s / 26 cues / 7 章**；**总解说 47.2 min（2,834.8 s）/ 449 cues / guide 16.24 MB**；总音频 24.54 → **28.09 MB**。

### 15.2 26 站诗咏清单

| 站 | 诗咏（朝代·作者《篇》） |
|---|---|
| 岱庙 | 先秦·《诗经》《鲁颂·閟宫（节选）》；清·乾隆《谒岱庙》 |
| 岱宗坊 | 唐·杜甫《望岳》 |
| 关帝庙 | 宋·文天祥《正气歌（节选）》；传世·佚名《泰山关帝庙楹联》 |
| 一天门·孔子登临处 | 战国·孟子及其弟子《孟子·尽心上（节选）》；先秦·《礼记》《礼记·中庸（节选）》 |
| 红门宫 | 清·沈德潜《红门》 |
| 万仙楼 | 清·赵国麟《万仙楼二首（其一·节选）》 |
| 斗母宫 | 清·宋思仁《斗母宫》 |
| 经石峪 | 明·崔应麒《题晒经石水帘》；后秦·鸠摩罗什 译《金刚经》偈（节选）》 |
| 壶天阁 | 清·乾隆《游壶天阁》 |
| 回马岭 | 清·乾隆《回马岭》 |
| 中天门 | 明·萧协中《二天门》 |
| 快活三里 | 明·李学诗《快活三》 |
| 云步桥 | 明·陈凤梧《云步桥》 |
| 五大夫松 | 清·乾隆《咏五大夫松》 |
| 望人松 | 春秋·孔子及其弟子《论语·子罕（节选）》 |
| 朝阳洞 | 清·乾隆《咏朝阳洞》 |
| 对松山 | 清·乾隆《对松山》 |
| 十八盘 | 清·江春《登泰山（其二·节选）》；清·姚鼐《登泰山记（节选）》 |
| 升仙坊 | 唐·李白《游泰山六首（其一·节选）》 |
| 南天门 | 明·陈沂《登南天门》；传世·佚名《南天门楹联》 |
| 天街 | 明·冯时可《泰山记（节选）》 |
| 碧霞祠 | 明·查志隆《碧霞宫（节选）》 |
| 唐摩崖 | 唐·唐玄宗《纪泰山铭（节选）》 |
| 五岳独尊 | 宋·石介《泰山》 |
| 玉皇顶 | 明·袁䅮《玉皇顶》 |
| 日观峰·拱北石 | 清·姚鼐《登泰山记（节选）》；唐·李白《日出行（节选）》 |

- 部分为**景点自身的题刻**（乾隆《咏五大夫松》《咏朝阳洞》《回马岭》《游壶天阁》《对松山》《谒岱庙》，崔应麒《题晒经石水帘》，陈沂《登南天门》，陈凤梧《云步桥》，李学诗《快活三》，萧协中《二天门》，沈德潜《红门》，宋思仁《斗母宫》，赵国麟《万仙楼》，查志隆《碧霞宫》，袁䅮《玉皇顶》等）；部分为咏泰山/登岱名篇（杜甫《望岳》、李白《游泰山六首》《日出行》、谢灵运/谢道韫《泰山吟》背景、姚鼐《登泰山记》、石介《泰山》、江春《登泰山》等）；部分为与景点直接相关的经典（《诗经·鲁颂·閟宫》、《孟子·尽心上》、《礼记·中庸》、《论语·子罕》、《金刚经》偈、文天祥《正气歌》、唐玄宗《纪泰山铭》、冯时可《泰山记》）。
- 每条 poem 的 `note` 说明出处/背景/用典；`sourceRefs` 可追溯。诗文本有异文者（如乾隆《游壶天阁》从泰山管委诗刻页；《对松山》“岱岳最佳处，对松真绝奇”）已按官方诗刻页校正，旧版“岱宗最佳处，对松真奇绝”已改。

### 15.3 帝王封禅 · 听史（7 章）

| # | 章名 | 年代 | 要点 |
|---|---|---|---|
| 01 | 封禅，从上古说起 | 上古—先秦 | “封”泰山祭天、“禅”祭地；《史记·封禅书》管仲“封泰山禅梁父者七十二家”；齐桓公欲封禅 |
| 02 | 秦始皇封禅与五大夫松 | 秦 · 前219 | 始皇二十八年东巡封禅；立石颂功（李斯小篆）；遇雨避松，封“五大夫”（二十等爵第九级，不是五棵松） |
| 03 | 汉武帝七登泰山 | 西汉 · 前110—前89 | 元封元年至征和四年共七次登泰山、五次封禅（《泰安市志》）；仪程秘；汉柏传说 |
| 04 | 汉光武帝与唐高宗武则天 | 东汉—唐 · 56 / 666 | 建武三十二年（56）汉光武封禅；乾封元年（666）唐高宗与武则天封禅，武则天亚献 |
| 05 | 唐玄宗与《纪泰山铭》 | 唐 · 725—726 | 开元十三年封禅；次年刻《纪泰山铭》（隶书，1008 字）于大观峰；慈、俭、谦三德 |
| 06 | 宋真宗：最后一位封禅的皇帝 | 北宋 · 1008 | 大中祥符元年，最后一次有明确记载的封禅；建天贶殿 |
| 07 | 从封禅到祭祀：明清的泰山 | 明—清 | 洪武三年去泰山神封号、只称东岳泰山之神，改封禅为常规祭祀；康熙乾隆谒岱庙、登岱顶、题诗刻石 |

来源：`sd_fengshan_history`（泰安市志·历代帝王封禅）、`classic_shiji_fengshan`、`classic_shiji_qinshihuang`、`sd_taishan_rites`、`sd_jitaishanming` 等。

### 15.4 实现

- `src/audio/aiGuide.ts`：新增 `GuidePoem`、`GuideHistory`；`GuideStation.poemIds?`；`TaishanGuide.poems?` / `history?`。
- `src/audio/audioExperience.ts`：`GuideEntryLike = GuideStation | GuidePoi | GuideHistory`；`entryKind` 增 `history`；`getGuideEntry()` 可查 history；`playGuide('history.fengshan.05')` 正常走 voice bus/duck/cues（`stationId=null`，`stationName=name`，`title=title`）。**autoGuide 触发表仍 54 = 26 站 + 28 POI，不自动播封禅史**（避免自动连播过长；用户在听山面板点播）。
- `src/ui/audioGuidePanel.ts`：左栏新增 `#ag-poems-wrap / #ag-poems`（`_renderPoems` 按 station.poemIds 渲染）与 `#ag-history-wrap / #ag-history`（`_renderHistory` 7 条，`_playHistory`）；`refresh` 同步当前 history 高亮；`debugState` 新增 poemCount/historyCount/poemCards/historyItems。
- `scripts/audio/gen_guide_tts.py`：支持 `history` 与 `poems`（history 用 `text` 合成 `history.*.mp3`）；26 站重配 TTS（含诗）+7 章封禅史 TTS；POI 未重配。97.1 s。
- `build_audio_manifest.py` / `audit_audio_assets.py`：校验 33 poems（stationId/poemIds/sourceRefs）、7 history（audio/cues）；`audioRevision=audio-v4`、`guidePoemCount 33`、`guideHistories 7`、总时长 2834.8 s / 449 cues / 28.09 MB。
- **未改 `app.ts`、`soundscape.ts` 权重、autoGuide 规则**；`app.ts` 在 audio-v4 期间被其他线（c-time-weather 等）持续修改并触发 HMR，不属于本任务。

### 15.5 验证

- `npx tsc --noEmit` → 0。
- `node --experimental-strip-types --test tests/unit/panoramaAudio.test.mjs` → **17/17**（+1 封禅史 playGuide 集成；资产断言新增 poems/history/poemIds/sourceRefs 校验）。
- `node tests/audio-autoguide-e2e.mjs` → **47/47 PASS**（39 → +8：诗咏卡片 2 张含《鲁颂·閟宫》/《谒岱庙》、history 7 条、debug、点播 history.fengshan.05、cue 推进、高亮、关面板续播）。
- `node tests/audio-experience-e2e.mjs` → **44/44 PASS**（在 2EC44C app 上重跑；曾因其他线改 app.ts 触发 HMR reload 中断 1 次，非断言失败）。
- `audit_audio_assets.py` → ok=true；`build_audio_manifest.py` → OK。

### 15.6 边界 / 风险

- 诗咏文本按公开资料（古籍/地方志/泰山管委诗刻）整理，仍有**异文、断句、作者传说**等需文化顾问复核；部分经典为“关联引用”（如文天祥《正气歌》、李白《于五松山赠南陵常赞府》未收、现只《论语》等），每首 note 已说明。
- 站 narration 因加诗变长（45–92 s），自动解说在站密集处更依赖 queue/离开丢弃；封禅史 7 章不自动触发，只在听山面板点播。
- 未做人工听感验收；TTS 为合成音（zh-CN-YunyangNeural −4%）；地名/古音多音字可能被读错，待听校。
- 未改 app.ts；audio-v4 的 UI 改动只涉及 audioGuidePanel.ts（33.5 → 39,534 B）。
- 全量 `npm run test:unit` 在 21:52 为 1003 tests / 979 pass / 2 skipped / **22 fail**：失败项均为其他线并发改动中的 world/nav/B5/slice 断言（world.v3/nav graph/app B5 wiring/gameplayController），与 audio-v4 无关；audio 相关 17 项全部通过。
- audio-v4 验证时 app.ts = `2EC44C57…`（21:47:03；其他线所改，audio-v4 未动）。
