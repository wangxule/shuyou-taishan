# daimiao LOD/HLOD 备份（task-101）

改前原样备份（2026-12-20，pano-lod-hlod）。**禁止覆盖/删除**。

| 文件 | 来源 | bytes | sha256 |
|---|---|---|---|
| lod0.original.glb | public/data/landmarks/daimiao/lod0.glb（= world-src original，legacy copy） | 31,321,916 | a8bd698a5d8846c7e7b6db31aaec0347dc87517982eb0e3d721630e3ce6671c7 |
| lod1.original.glb | public/data/landmarks/daimiao/lod1.glb | 310,012 | 7c432e2f5dc899d07f97e3c18958e8fc60ef04b51c3fefb8413a4d84cbfb0124 |
| manifest.original.json | world-src/landmarks/daimiao/manifest.json | 17,412 | 5da2d20fb2489c837afe9432bbcae2ab8a8e3df47ca2e476bd4caf55baa65c4f |
| collision.original.json | public/data/landmarks/daimiao/collision.json | 242,225 | a6c6769cd5559746ffd0c4bf88562306f863221d9c1751c77a2f0faf3bb0b410 |

`../source.glb`（31,171,452 B, sha256 e9a866926053ba398bd15d0484df7f3e6dcb6aa8f34e11297f8f187195b95e51）从未改动。

## 回滚

```
Copy-Item world-src/landmarks/daimiao/backup/lod0.original.glb public/data/landmarks/daimiao/lod0.glb -Force
Copy-Item world-src/landmarks/daimiao/backup/manifest.original.json world-src/landmarks/daimiao/manifest.json -Force
Remove-Item public/data/landmarks/daimiao/hlod.glb
# 然后 merge-landmark-manifest daimiao + stage-world-v3（由 batch 主进程），并恢复 status=partial
```

（collision/lod1 未改动，无需回滚。）
