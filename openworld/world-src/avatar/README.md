# world-src/avatar — 旧站「泰山行者 · 云阶」资产导入记录

task-95 · 2026-12-20 · 只读来源：`D:\project\opensource\shuyou-taishan`（不修改旧站）

## 运行期资产（public/data/avatar/）

| 文件 | 大小 | sha256 |
|---|---:|---|
| `taishan-xingzhe.glb` | 10,609,640 B | `723255cb85166ac62a0a6732cb0add491cec7bcc02754402e1da2661c1870fe8` |
| `avatar-manifest.json` | 11,174 B | `dfaccd47673763aa6b01422ed5e4820e51cb8f410ad708c15dbbb29304f15a10` |
| `PROVENANCE.md` | 5,059 B | 旧站 source/PROVENANCE.md 原样副本 |
| `LICENSES-rocketbox.md` | 394 B | 旧站 source/rocketbox-avatar/LICENSES.md 原样副本 |

- 两份二进制文件与旧站 `public/v3/avatar/` **逐字节一致**（`Get-FileHash` 比对，true）。
- 机器可读记录：`world-src/avatar/import-record.json`（含 8 clip 的时长、80 joints、扩展、许可、目标路径）。
- 许可：人体 + 7 段动捕 = Microsoft Rocketbox（**MIT**, © 2020 Microsoft）；Jump = Quaternius UAL1（**CC0 1.0**）。
  旧站完整溯源（含转换/重定向公式）见 `public/data/avatar/PROVENANCE.md`。
- 旧站 `src/game/avatar/*` 是 Three.js 实现（AvatarController / Cloak / SpringArmCamera / xingzheStyle），
  只作行为/阈值参考，**没有**被 openworld 导入；Babylon 适配见 `src/game/avatarVisual.ts`。
  （2026-12-20 下午补：`Cloak.ts` 的 9×12 verlet 披风已以 Babylon 版回迁到 `src/game/avatarCloak.ts`，
  纹理程序化生成、不来自 GLB；斗笠仍未移植。详见 plan §10。）

## GLB 事实（解析 JSON chunk 得到，tests/unit/avatarVisual.test.mjs 漂移守卫）

- 82 nodes / 1 scene root (`Bip01`) / 1 skin / 80 joints / 1 skinned mesh（3 primitives）
- 7,836 tris / 4,982 verts / 175 morph targets / 3 materials / 5 WebP textures
- 8 animations：Idle 11.67 s, Walk 1.07 s, Run 0.60 s, WalkSlow 1.20 s, RunJog 0.73 s,
  TurnLeft 2.33 s, TurnRight 2.17 s, Jump 1.60 s（manifest 四舍五入为 1.61）
- 扩展：`EXT_texture_webp` + `KHR_mesh_quantization`（required；无 meshopt / 无 KTX2）
- 坐标：Y-up 米，面朝 +Z，脚在局部 y=0。Babylon 实测蒙皮 rest 包围盒高 1.812 m；
  `AvatarVisual` 默认按旧站 `modelHeight=1.75` 归一（normalizeScale≈0.965577，`setScale(1)` = 1.75 m），
  传 `normalizeHeightM: null` 可保留原始 1.812 m。

## 复现导入

```powershell
$src = 'D:\project\opensource\shuyou-taishan\public\v3\avatar'
$dst = 'D:\project\opensource\shuyou-taishan\openworld\public\data\avatar'
Copy-Item (Join-Path $src 'taishan-xingzhe.glb') $dst -Force
Copy-Item (Join-Path $src 'avatar-manifest.json') $dst -Force
Copy-Item (Join-Path $src 'source\PROVENANCE.md') $dst -Force
Copy-Item (Join-Path $src 'source\rocketbox-avatar\LICENSES.md') (Join-Path $dst 'LICENSES-rocketbox.md') -Force
Get-FileHash (Join-Path $dst 'taishan-xingzhe.glb') -Algorithm SHA256
```

导入/运行时验证与截图：`docs/plans/PANORAMA-P1-AVATAR.md`、`evidence/p1-avatar/`。
