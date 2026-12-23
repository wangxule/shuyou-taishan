# ONE TAISHAN — 外部参考核验（2026-12-21）

目的：为 v2 计划「质量优先、架构重构、泰山特色」提供可追溯的公开参考。仅借鉴思想，不复制素材或代码。

## 1. Unreal Engine World Partition（Epic 官方 5.6）
- URL: https://dev.epicgames.com/documentation/unreal-engine/world-partition-in-unreal-engine?application_version=5.6
- 要点：单一 persistent world 以 grid cells + 距离流式；Data Layers；HLOD 协同；告别手工 sublevel 管理。
- 采纳：一个世界数据源 / 语义层 / 按距离流式 / 分层 LOD；不采纳 UE 引擎本身。

## 2. Babylon.js 9 geospatial & MeshLoD
- https://blogs.windows.com/windowsdeveloper/2026/03/30/part-2-babylon-js-9-0-tooling-updates-and-new-geospatial-features/
- https://doc.babylonjs.com/lite/architecture/mesh-lod.md
- 要点：Babylon 9 geospatial 特性；MeshLoD 对大型静态网格按 cluster 分层、crack-free 逐级页面加载。
- 采纳：对地形、超长台阶、大型庙宇做 LOD/cluster 评估 spike；继续用 Babylon 9+Havok。

## 3. CesiumJS 3D Tiles
- https://cesium.com/learn/cesiumjs/ref-doc/Cesium3DTileset.html
- 要点：大规模地理数据的分层 tileset/streaming、bounding volume/refinement。
- 采纳：tile tree/索引概念与诊断；不引入 Cesium 运行时。

## 4. Digital Dunhuang 数字敦煌
- http://www.china.org.cn/english/china_key_words/2025-08/11/content_118020347.html
- 要点：高保真洞窟数字化 + 高清全景虚拟游览（30 经典洞窟），共享资源库。
- 采纳：「游」的慢看/全景/文化解说与「玩」并重；场景是文化遗址不是幻想要素。

## 5. 决定
- 保留 Babylon.js 9 + Havok，不换引擎；借鉴成熟大世界的数据组织与流式思想。
- 视觉不硬并一张 GLB；把空间真源+物理碰撞并为一份 world v4 / combined walkable collider。
- 质量优先：取消旧 memory budget 的前置硬门；性能/内存仍实测记录。