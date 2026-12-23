# evidence/pano-scenery-fx — task-104 动态沿途风景 e2e

- 生成：2026-12-20T06:32:08.448Z · base=http://127.0.0.1:4180 · **60/60 PASS**（0 fail）
- 机器可读：`scenery-fx-e2e.json`（checks / samples / runs / shots）
- 截图：`shots/`（同机位 on/off 对照、晨光柱、雾、雪、夜、街上空）
- 拼图：`contact-sheet.png`（2×3：云海 on / off / 晨光柱 / 雾 / 雪 / 夜）

## 关键数字

| 项 | 值 |
|---|---|
| high 默认 FX | 91 mesh / 808 vert / 9 material / 9 texture；standard 默认 OFF（0 mesh） |
| standard + `?fx=1` | 45 mesh / 400 vert |
| 海拔门（afterrain 12:00，s=8103 y=1230.62 m） | altitudeBand 0.7644 → cloudSea 0.7644；cloudDeck 2 / cloudPuffs 14 可见 |
| FX on vs off 同机位像素差 | meanAbs 18.711 / changedRatio 0.319（1024000 px） |
| 晨光柱 07:00 clear | lightShafts 0.578 / sunGlow 0.7841；8 光柱可见；sunGlow 方向 dot=1 |
| fog noon | mist 0.6211（10 mist 可见）/ birds 0 / cloudSea 0.2675 |
| snow noon | snow 1 → 24 snowflakes 可见；birds 0 |
| night 23:00 | daylight 0 / sunGlow 0 / lightShafts 0 / birds 0；cloudSea 0.0504 |
| 风（autumn） | leafSwirl 0.6935 → 1.0613 rad/s（×1.53） |
| FX tick | avg 0.0885 ms / max 0.3 ms（snapshot.avgTickMs / maxTickMs） |
| 错误 | console / page / API 全 0 |

复现：`node --experimental-strip-types --test tests/unit/sceneryFx.test.mjs`；`node tests/scenery-fx-e2e.mjs`（默认 OPENWORLD_URL=http://127.0.0.1:4180）。
