# 第三方技能与来源（vendored skills）

本项目的 `.agents/skills/` 只收了 MIT 许可的 open-3d-skills 的三个技能，加上一个项目自写的适配说明。

## 来源

- 仓库：<https://github.com/Moh4696/open-3d-skills>
- 快照 commit：`abb53d2322de84e18c644c4fb43bbddd2cb6ca7e`（2026-11-30）
- 许可：MIT（原文见 `.agents/skills/LICENSE-open-3d-skills.txt`）
- 拉取日期：2026-12-18；快照完整副本在本次工作区的 `../../3d-skills-research/repos/open-3d-skills/`。

| 本地目录 | 上游路径 | 是否改动 |
| --- | --- | --- |
| `.agents/skills/threejs-scene/` | `skills/threejs-scene/` | 未改上游文件，只加 `ORIGIN.md` |
| `.agents/skills/site-check/` | `skills/site-check/` | 未改上游文件，只加 `ORIGIN.md` |
| `.agents/skills/frame-capture/` | `skills/frame-capture/` | 未改上游文件，只加 `ORIGIN.md` |
| `.agents/skills/shuyou-taishan-web3d/` | — | 本项目自写，说明如何在本项目用上面三项 |

- 机器可读记录：`.agents/skills/PROVENANCE.json`。
- 未引入上游的其它六项技能（`exploded-view`、`render-reel`、`scroll-film`、`motion-assets`、`alpha-cutout`、`cursor-rig`）仍在调研快照里可查，理由见 [SKILLS.md](SKILLS.md)。

## 更新 / 替换流程

1. 在调研快照查看上游新 commit 与 `skills/*/SKILL.md` 变更；不要盲目把原 `.agents/skills/` 覆盖成所有九项。
2. 只替换已选三项中的对应目录（保持目录名），更新 `.agents/skills/PROVENANCE.json` 的 `commit` / `vendoredAt` / `modifications`。
3. 确认 `SKILL.md` 的 frontmatter `name` 仍为 kebab-case、相对引用资源仍存在；更新 `ORIGIN.md` 中的 commit。
4. 若改动到代码，跑 `npm run typecheck`、`npm run build`。

## 隔离声明

`.agents/skills` 是**开发期给 agent 的说明**，不进入 Vite 构建，也不会发给浏览器。它不改变应用运行时依赖。
