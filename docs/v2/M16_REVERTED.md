# M16 试验结果：未采纳，已还原至 M14

用户提供三张十八盘实照（docs/v2/references-m16/）后，M16 以 M14 稳定基线重建 60m hero：2–4 块长条石错缝 + 2cm 接缝 + 平顶小崩口 + 素墙/压顶；17,308 v / 25,920 t，QA 11/11 PASS。

实拍眼平截图仍不合格：踏面纹理纵向拉伸明显（石阶看起来像拉长的条纹），墙面 cap 贴图出现重复三角。按用户‘不行就还原’，已将以下文件恢复到上一次稳定 M14（32ea9b5）状态：
- public/v4/corridor/yudao-man18-start-60m-v4.glb
- public/v4/corridor/corridor-v4-manifest.json
- public/v4/corridor/corridor-v4-qa.json
- public/v4/corridor/preview.html

M15/M16 的实验证据、参考照片、生成器和截图保留（docs/v2/M15_REALISM_REDO.md、M16_REALISM_REDO.md、public/v4/textures-v4/），但均未接入 openworld；openworld 当前仍是 M14。

若要继续，只接受真实多视角照片集或点云/摄影测量数据；不再沿用 M15/M16 的程序化/拼贴方案。
