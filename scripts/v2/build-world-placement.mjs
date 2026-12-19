#!/usr/bin/env node
// M8-0 world placement manifest builder + validator.
// Reads: data/v2/landmarks.seed.json, public/v2/layout/*.json, data/v2/geo/hongmen-centerline.json,
//        data/v2/geo/terrain-corners.json, data/terrain/heightmap.bin, public/v2/models/**/*.glb (JSON chunk node names).
// Writes: data/v2/world-placement.json.  Usage: node scripts/v2/build-world-placement.mjs [--check]
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const R = (p) => readFileSync(join(ROOT, p), 'utf8')
const J = (p) => JSON.parse(R(p))
const CHECK = process.argv.includes('--check')
const OUT = 'data/v2/world-placement.json'

const seed = J('data/v2/landmarks.seed.json')
const world = J('data/v2/world.json')
const centerline = J('data/v2/geo/hongmen-centerline.json')
const corners = J('data/v2/geo/terrain-corners.json').corners
const SEED_BY_ID = Object.fromEntries(seed.map((s) => [s.id, s]))
const CL_STOP = Object.fromEntries(centerline.stops.map((s) => [s.id, s]))

// ---- exact copy of src/v2/grand/terrain.ts sampleGrandTerrainHeight (inverse corner UV + triangle interp) ----
const H_BUF = readFileSync(join(ROOT, 'data/terrain/heightmap.bin'))
const HW = 512, HH = 512
const HEIGHTS = new Uint16Array(HW * HH)
for (let i = 0; i < HW * HH; i++) HEIGHTS[i] = H_BUF.readUInt16LE(i * 2)
function inverseCornerUV(c, x, z) {
  const nw = [c.nw.x, c.nw.z], ne = [c.ne.x, c.ne.z], sw = [c.sw.x, c.sw.z], se = [c.se.x, c.se.z]
  const bx = ne[0] - nw[0], bz = ne[1] - nw[1], cx = sw[0] - nw[0], cz = sw[1] - nw[1]
  const dx = nw[0] - ne[0] - sw[0] + se[0], dz = nw[1] - ne[1] - sw[1] + se[1]
  let u = 0.5, v = 0.5
  for (let k = 0; k < 12; k++) {
    const px = nw[0] + bx * u + cx * v + dx * u * v, pz = nw[1] + bz * u + cz * v + dz * u * v
    const ex = x - px, ez = z - pz
    const au = bx + dx * v, az = bz + dz * v, bu = cx + dx * u, bz2 = cz + dz * u
    const det = au * bz2 - bu * az
    if (Math.abs(det) < 1e-9) return null
    u += (ex * bz2 - bu * ez) / det; v += (au * ez - ex * az) / det
    if (!Number.isFinite(u) || !Number.isFinite(v)) return null
  }
  return [u, v]
}
function sampleGrandTerrainHeight(x, z) {
  const uv = inverseCornerUV(corners, x, z); if (!uv) return null
  const u = Math.min(1, Math.max(0, uv[0])), v = Math.min(1, Math.max(0, uv[1]))
  const ci = Math.min(HW - 1, Math.max(0, u * HW - 0.5)), cj = Math.min(HH - 1, Math.max(0, v * HH - 0.5))
  const i0 = Math.min(HW - 2, Math.max(0, Math.floor(ci))), j0 = Math.min(HH - 2, Math.max(0, Math.floor(cj)))
  const fx = Math.min(1, Math.max(0, ci - i0)), fy = Math.min(1, Math.max(0, cj - j0))
  const h00 = HEIGHTS[j0 * HW + i0], h10 = HEIGHTS[j0 * HW + i0 + 1], h01 = HEIGHTS[(j0 + 1) * HW + i0], h11 = HEIGHTS[(j0 + 1) * HW + i0 + 1]
  if (fx + fy <= 1) return h00 + fx * (h10 - h00) + fy * (h01 - h00)
  return h11 + (1 - fx) * (h01 - h11) + (1 - fy) * (h10 - h11)
}

// ---- GLB node inventory (names + triangle counts; node transforms are identity/translation in these exports) ----
function parseGlbNames(rel) {
  const b = readFileSync(join(ROOT, 'public', rel))
  const jl = b.readUInt32LE(12)
  const g = JSON.parse(b.subarray(20, 20 + jl).toString('utf8'))
  const out = []
  for (const n of g.nodes || []) {
    let tris = 0
    if (n.mesh !== undefined) for (const p of g.meshes[n.mesh].primitives || []) {
      tris += Math.floor((p.indices !== undefined ? g.accessors[p.indices].count : g.accessors[p.attributes.POSITION].count) / 3)
    }
    out.push({ name: n.name || '', tris })
  }
  return out
}

// ---- anchor-theory helpers (2D rigid fit, no scale: x' = x cos + z sin + tx; z' = -x sin + z cos + tz) ----
function rigidFit(P, Q) {
  let pcx = 0, pcz = 0, qcx = 0, qcz = 0
  for (let i = 0; i < P.length; i++) { pcx += P[i][0]; pcz += P[i][1]; qcx += Q[i][0]; qcz += Q[i][1] }
  pcx /= P.length; pcz /= P.length; qcx /= P.length; qcz /= Q.length
  let A = 0, B = 0, D = 0
  for (let i = 0; i < P.length; i++) {
    const px = P[i][0] - pcx, pz = P[i][1] - pcz, qx = Q[i][0] - qcx, qz = Q[i][1] - qcz
    A += px * qx + pz * qz; B += px * qz - pz * qx; D += px * px + pz * pz
  }
  const th = Math.atan2(-B, A), c = Math.cos(th), s = Math.sin(th)
  const tx = qcx - (pcx * c + pcz * s), tz = qcz - (-pcx * s + pcz * c)
  const pred = P.map((p) => [p[0] * c + p[1] * s + tx, -p[0] * s + p[1] * c + tz])
  const errs = pred.map((q, i) => Math.hypot(q[0] - Q[i][0], q[1] - Q[i][1]))
  const rms = Math.sqrt(errs.reduce((a, b) => a + b * b, 0) / errs.length)
  return { thetaDeg: th * 180 / Math.PI, c, s, tx, tz, pred, errs, rms }
}

// ---- shibapan calibration: layout.anchors <-> centerline.anchors (no scale) ----
const SHIBAPAN_LOCAL = {
  kaishan: [0.77, 388.55],
  longmen: [8.16, 51.98],
  shengxianfang: [-22.4, -240.82],
  nantianmen: [0.77, -388.55],
}
const SHIBAPAN_WORLD = {
  kaishan: [centerline.anchors[0].x, centerline.anchors[0].z],
  longmen: [centerline.anchors[1].x, centerline.anchors[1].z],
  shengxianfang: [centerline.anchors[2].x, centerline.anchors[2].z],
  nantianmen: [centerline.anchors[3].x, centerline.anchors[3].z],
}
const SB_KEYS = Object.keys(SHIBAPAN_LOCAL)
const SB_FIT = rigidFit(SB_KEYS.map((k) => SHIBAPAN_LOCAL[k]), SB_KEYS.map((k) => SHIBAPAN_WORLD[k]))
const SB_ANCHOR = { x: +SB_FIT.tx.toFixed(3), z: +SB_FIT.tz.toFixed(3), yawDeg: +SB_FIT.thetaDeg.toFixed(3) }
const sbApply = (x, z) => [x * SB_FIT.c + z * SB_FIT.s + SB_FIT.tx, -x * SB_FIT.s + z * SB_FIT.c + SB_FIT.tz]
const SB_ARCH = sbApply(-22.53, -239.45)
const SB_NTM = sbApply(0.77, -388.55)
const SB_NTM_PORTAL = sbApply(0.77, -391.68)

// ---- per-stop decisions (audited 2026-12-19) ----
// base: absolute metres above sea level at model local y=0 (= anchor.baseElevationM).
// yaw: rotation about +Y applied to local XZ (see conventions.yaw).
const D = {
  daimiao: {
    base: 154, baseConf: 'medium',
    baseEv: 'world.json origin.elevationM=154 (landmarkId daimiao) = seed.elevationM=154; originNote: y=0 = 院落地坪',
    yaw: 7.2, yawConf: 'high',
    yawEv: 'originNote: 实测主轴线相对真北偏西约 7.2°；模型整体纯旋转 7.2° 使中轴对齐 −Z → 世界还原 rotation.y=+7.2° (local −Z → N7.2°W)',
    terrainPolicy: 'global', clip: [], drop: [],
    uncertain: ['yaw 符号按 three.js rotation.y=+θ 约定（local −Z 指向 N7.2°W）；主轴线若需反向请复核。'],
  },
  daizongfang: {
    base: 164, baseConf: 'medium', baseEv: 'seed.elevationM=164 control; originNote: y=0 = 坊前红门路路面',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；无场地旋转记录',
    terrainPolicy: 'global', clip: [], drop: [], uncertain: [],
  },
  guandimiao: {
    base: 229, baseConf: 'medium', baseEv: 'seed.elevationM=229 control; originNote: y=0 = 场地地面',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；无场地旋转记录',
    terrainPolicy: 'global', clip: [], drop: [], uncertain: [],
  },
  yitianmen: {
    base: 240, baseConf: 'medium', baseEv: 'seed.elevationM=240 control; originNote: y=0 = 孔子登临处坊中心、平台顶',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；无场地旋转记录',
    terrainPolicy: 'global', clip: [], drop: ['Site_Yitianmen_Terrain'],
    ownerOverride: 'hongmengong',
    zoneAnchorSource: 'hongmengong Portal_KongziPaifang (local z=44.2) → anchor(-259.45,-1780.47)+local; elevation 243-2.45=240.55',
    uncertain: ['ownerZones=[hongmengong]: hongmengong GLB embeds 一天门/孔子登临处/天阶坊 (Portal_KongziPaifang local z=44.2). If the standalone yitianmen GLB is preferred instead, upgrade its zone and drop the hongmengong embedded 一天门 cluster.', 'seed anchors yitianmen↔hongmengong only 12.6 m apart while hongmengong model puts 孔子登临处 44.2 m south of 飞云阁 → overlap; zoneAnchor recommended = (-259.45,-1736.27) (孔子坊).'],
  },
  hongmengong: {
    base: 243, baseConf: 'medium', baseEv: 'seed.elevationM=243 control; originNote: y=0 = 飞云阁红门拱洞中心、拱前盘道地面',
    yaw: 0, yawConf: 'low', yawEv: 'originNote: +X 东/+Y 上/+Z 南；research image-02 rotated to 盘道走向 N20.9°W — possible trail-aligned site axis (candidate yaw +20.9°), not asserted by originNote → default 0',
    yawCandidate: 20.9,
    terrainPolicy: 'global', clip: [], drop: ['Site_Hillside'],
    uncertain: ['yaw candidate +20.9°: research/v2/hongmengong-model.md image-02 was rotated to trail bearing N20.9°W and the model path runs along ±Z; if the site is trail-aligned rather than true-north-aligned, use yaw 20.9 (not applied: originNote declares +X 东/+Z 南 and no site rotation).', 'ownerZones=[hongmengong]: owns yitianmen (embeds 一天门/孔子登临处/天阶坊 cluster); drop duplicated standalone yitianmen GLB or drop these nodes here.'],
  },
  wanxianlou: {
    base: 295, baseConf: 'medium', baseEv: 'seed.elevationM=295 control; originNote: y=0 = 拱前盘道地面',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；无场地旋转记录',
    terrainPolicy: 'global', clip: [], drop: [], uncertain: [],
  },
  doumugong: {
    base: 380, baseConf: 'medium', baseEv: 'seed.elevationM=380 control; originNote: y=0 = 中院院面中心',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；无场地旋转记录',
    terrainPolicy: 'global', clip: [], drop: ['Terrain_Doumugong'], uncertain: [],
  },
  jingshiyu: {
    base: 452, baseConf: 'low', baseEv: 'seed.elevationM=452 control; originNote: y=0 = 南坡脚基准面（非实测点高）',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；无场地旋转记录',
    terrainPolicy: 'clip-corridor', clip: ['Terrain_Jingshiyu'], drop: [],
    uncertain: ['baseElevation 452 adopted from seed site control; model y=0 is a designed south-slab-foot datum (y=0.82 @ south edge, 5.0 @ north), not a measured spot height → ±2–4 m.'],
  },
  hutian: {
    base: 665, baseConf: 'medium', baseEv: 'seed.elevationM=665 control; originNote: y=0 = 壶天阁拱洞中心门洞内盘道地面',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；无场地旋转记录',
    terrainPolicy: 'clip-corridor', clip: ['Terrain_Hutian'], drop: [], uncertain: [],
  },
  huimaling: {
    base: 669, baseConf: 'high', baseEv: 'layout.elevationM.base=669 (《泰安历史文化遗迹志》); originNote: y=0 = 石坊下盘道平台 海拔 669 m',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；石坊正面朝南、盘道沿 −Z；无场地旋转记录',
    terrainPolicy: 'clip-corridor', clip: ['HL_Terrain'], drop: ['HL_Terrain_Skirt', 'HL_Backdrop_Ridges'], uncertain: [],
  },
  zhongtianmen: {
    base: 843, baseConf: 'high', baseEv: 'layout.elevationM.base=843 (方志/seed; 官方 847 异说见 layout.note); originNote: y=0 = 广场地面',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；石坊自身偏东 25° 是模型内几何（Fr(0,0,25°)），整站不旋转 → yaw 0',
    terrainPolicy: 'clip-corridor', clip: ['ZT_Terrain'], drop: ['ZT_Backdrop_Ridges'], uncertain: ['石坊面向东南偏东 25° 已烘焙于模型内，不要把它误当整站 yaw。'],
  },
  kuaihuosanli: {
    base: 840, baseConf: 'high', baseEv: 'layout.elevationM.base=840; originNote: y=0 = 缓坡中段盘道中心线 (s=75 m)，南 +1.5 → 北 −1.5',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；无场地旋转记录',
    terrainPolicy: 'clip-corridor', clip: ['KH_Terrain'], drop: ['KH_Terrain_Skirt', 'KH_Backdrop_Ridges'], uncertain: [],
  },
  yunbuqiao: {
    base: 892, baseConf: 'high', baseEv: 'layout.elevationM=892 (《泰安市情》); originNote: y=0 = 云步桥桥面中心',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；无场地旋转记录',
    terrainPolicy: 'clip-corridor', clip: ['Terrain_Yunbuqiao_Gorge'], drop: [], uncertain: [],
  },
  wudafusong: {
    base: 914, baseConf: 'high', baseEv: 'layout.elevationM=914; originNote: y=0 = 五大夫松石坊前地面',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；无场地旋转记录',
    terrainPolicy: 'clip-corridor', clip: ['Terrain_Wudafusong_Slope'], drop: [], uncertain: [],
  },
  wangrensong: {
    base: 920, baseConf: 'high', baseEv: 'layout.elevationM=920; originNote: y=0 = 望人松树根基岩（观景台 y≈−4.4）',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；无场地旋转记录',
    terrainPolicy: 'clip-corridor', clip: ['Terrain_Wangrensong_Slope'], drop: ['Backdrop_FarRidge'], uncertain: [],
  },
  chaoyangdong: {
    base: 1000, baseConf: 'high', baseEv: 'layout.elevationM=1000; originNote: y=0 = 朝阳洞洞口中心、洞前平台地面（海拔约 1000 m）',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；洞口朝南（+Z）；无场地旋转记录',
    terrainPolicy: 'clip-corridor', clip: ['Terrain_Chaoyangdong_Foreground'], drop: [], uncertain: [],
  },
  duisongshan: {
    base: null, baseConf: 'derived', baseEv: 'derived: least-squares fit of model valley path y=clip((45−z)*0.20,0,18) to centerline elevation at anchor xz (yaw 0); mean 1110.28 m (±~1.5). seed 1120 is the stop control (mid-site), not y=0.',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；无场地旋转记录',
    terrainPolicy: 'clip-corridor', clip: ['Duisongshan_Terrain'], drop: ['Cube'],
    uncertain: ['baseElevationM 1110.3 is DERIVED (centerline profile fit), NOT in layout.elevationM; seed 1120 is stop control at mid-site, y=0 is the south valley path start (z=+45). ±~2 m; confirm after placement. Alternative: if team insists seed control = origin altitude, use 1120 (then model top 1138 feeds ~12 m above centerline at north end).', 'anchor xz = seed local xz; centerline stop is 43 m away and the model origin is its south entry (z=+45).', 'footprint overlaps yunbuqiao/wudafusong/wangrensong neighbors; clip corridor to sub-bbox and seam-check.'],
  },
  shibapan: {
    base: 1146, baseConf: 'high', baseEv: 'layout.elevationM.base=1146 (y=0 = 开山第一级台阶脚下; top 1416 @ y=270); NOT seed 1228 and NOT DEM 1224.57',
    yaw: SB_ANCHOR.yawDeg, yawConf: 'medium', yawEv: 'derived: rigid 2D Procrustes fit of 4 layout.anchors (开山/龙门坊/升仙坊/南天门) ↔ centerline.anchors; no scale, 1:1 kept',
    terrainPolicy: 'clip-corridor', clip: ['Terrain_Gorge_Shibapan'], drop: ['Terrain_Block_Skirt', 'Backdrop_Foothills'],
    uncertain: ['anchor xz/yaw are a least-squares compromise: model walkPath 799.1 m vs centerline 十八盘 638.6 m (OSM) → no rigid transform can align all 4 anchors. RMS 79.2 m (per-anchor 123/9.7/62.6/78.0 m).', 'Use shibapan walkPath (layout.route.walkPath) as stair centreline inside the clip corridor; do NOT expect the 873-pt centerline to pass through all anchors.', 'Top-pair alternative (升仙坊+南天门 fit, yaw 53.92°, anchor -2051.3,-6517.7) aligns those two anchors to ~9-11 m but 开山 is 335 m off; ICP path-fit alternative yaw 26.2° anchor (-2199.5,-6501.3), path≤23.4 m.', 'Centerline elevation at 开山 (dist 8251.5) is 1174.3 m vs model base 1146 → +28.3 m gap to reconcile; centerline at 升仙坊 1342.5 vs 1341; 南天门 1416 = 1416.', 'Huge bbox 800×1000 (core 240×850): overlaps tianjie/shengxianfang; clip terrain corridor to stairBBox + seam-check.'],
  },
  shengxianfang: {
    base: 1341, baseConf: 'high', baseEv: 'layout.elevationM=1341; originNote: y=0 = 升仙坊石坊中心、平台地面',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；无场地旋转记录',
    terrainPolicy: 'clip-corridor', clip: ['Shengxianfang_Terrain'], drop: ['Cube'],
    ownerOverride: 'shibapan',
    zoneAnchorSource: 'shibapan.anchors.shengxianfang.archCenter [-22.53,195,-239.45] via shibapan transform → xz (-2321.45,-6673.29), elevation 1146+195=1341',
    uncertain: ['ownerZones=[shibapan]: shibapan GLB embeds Shengxianfang_Archway at local (-22.53,195,-239.45). In unified world do NOT load separate shengxianfang.glb; use zoneAnchor + shibapan geometry/cameras (shibapan layout has shengxianfang & shengxianfang_close cameras).', 'zoneAnchor is 62.8 m from the seed anchor (-2259.5,-6649.76) — direct consequence of the path-length mismatch; flagged.'],
  },
  nantianmen: {
    base: 1416, baseConf: 'high', baseEv: 'layout.elevationM=1416; originNote: y=0 = 南天门城台中心、城台地面',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；无场地旋转记录',
    terrainPolicy: 'clip-corridor', clip: ['Nantianmen_Terrain'], drop: ['Cube'],
    ownerOverride: 'shibapan',
    zoneAnchorSource: 'shibapan.anchors.nantianmen.position [0.77,270,-388.55] via shibapan transform → xz (-2370.68,-6815.94), elevation 1146+270=1416 (portal center z 271.6 → 1417.6)',
    uncertain: ['ownerZones=[shibapan]: shibapan GLB embeds Nantianmen_GateTower + Nantianmen_Terrace at local anchors (portal center [0.77,271.6,-391.68]). In unified world do NOT load separate nantianmen.glb; use zoneAnchor + shibapan geometry (shibapan layout has nantianmen/nantianmen_close cameras).', 'zoneAnchor is 78.9 m from seed anchor (-2359.4,-6741.72) — consequence of path-length mismatch; flagged.'],
  },
  tianjie: {
    base: 1450, baseConf: 'medium', baseEv: 'seed.elevationM=1450 control; originNote: y=0 = 天街坊街心石铺',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: 街轴为 X 轴，+X 向东（往碧霞祠），+Z 向南（崖边）；无场地旋转记录',
    terrainPolicy: 'clip-corridor', clip: ['Ground_天街'], drop: [],
    uncertain: ['Ground_天街 includes street paving + cliff + cloud_sea (233×66×217 m); propose clipping to the street corridor (structure x −13..105, z −25..16) and dropping the rest → fallback global if seam check fails.'],
  },
  bixiaci: {
    base: 1477, baseConf: 'medium', baseEv: 'seed.elevationM=1477 control; originNote: y=0 = 祠前石铺地坪（上院台地 y=1.5）',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；无场地旋转记录',
    terrainPolicy: 'global', clip: [], drop: [], uncertain: [],
  },
  tangmoya: {
    base: 1490, baseConf: 'medium', baseEv: 'seed.elevationM=1490 control; originNote: y=0 = 摩崖中轴崖面/平台地坪',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；崖面朝南；无场地旋转记录',
    terrainPolicy: 'global', clip: [], drop: [], uncertain: [],
  },
  wuyueduzun: {
    base: 1511, baseConf: 'high', baseEv: 'layout.elevationM=1511 (seed); originNote: y=0 = 石刻前石铺平台地面（海拔约 1511 m）',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；无场地旋转记录',
    terrainPolicy: 'clip-corridor', clip: ['Terrain_Daiding_Summit'], drop: ['WY_CloudSea', 'WY_Mist'], uncertain: [],
  },
  yuhuangding: {
    base: 1532.7, baseConf: 'high', baseEv: 'layout.elevationM=1532.7; originNote: y=0 = 玉皇庙院落地面（海拔 1532.7 m）',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；无场地旋转记录',
    terrainPolicy: 'clip-corridor', clip: ['Terrain_Tianzhu_Peak'], drop: ['YHD_CloudSea', 'YHD_Mist'], uncertain: [],
  },
  riguanfeng: {
    base: 1534, baseConf: 'high', baseEv: 'layout.elevationM=1534; originNote: y=0 = 日观峰观日平台中心地面（海拔约 1534 m）',
    yaw: 0, yawConf: 'medium', yawEv: 'originNote: +X 东/+Y 上/+Z 南；无场地旋转记录',
    terrainPolicy: 'clip-corridor', clip: ['Terrain_Riguan_Peak'], drop: ['RGF_CloudSea', 'RGF_Mist', 'RGF_Sun'], uncertain: [],
  },
}

// ---- derive duisongshan base from the centerline elevation profile (only stop with a non-central origin) ----
const DUI_ANCHOR = [SEED_BY_ID.duisongshan.local.x, SEED_BY_ID.duisongshan.local.z]
function nearestCenterlineIndex(x, z, i0, i1) {
  let mi = i0, md = Infinity
  for (let i = i0; i <= i1; i++) {
    const p = centerline.points[i]; const d = (p[0] - x) ** 2 + (p[2] - z) ** 2
    if (d < md) { md = d; mi = i }
  }
  return mi
}
const duiSamples = []
for (let zl = 45; zl >= -45; zl -= 5) {
  const yl = Math.min(18, Math.max(0, (45 - zl) * 0.2))
  const i = nearestCenterlineIndex(DUI_ANCHOR[0], DUI_ANCHOR[1] + zl, 600, 641)
  const el = centerline.points[i][1]
  duiSamples.push({ localZ: zl, localY: yl, worldZ: +(DUI_ANCHOR[1] + zl).toFixed(1), centerlineElevM: el })
}
const duiBase = duiSamples.reduce((s, r) => s + r.centerlineElevM - r.localY, 0) / duiSamples.length
D.duisongshan.base = +duiBase.toFixed(1)

// ---- build stops ----
const modelGlbs = {}
for (const s of seed) {
  const l = J('public/v2/layout/' + s.id + '.json')
  modelGlbs[s.id] = l.glb
}
const stops = {}
const allChecks = []
const partial = []
function ck(id, ok, detail) { allChecks.push({ id, ok: !!ok, detail }) }

for (const s of seed) {
  const id = s.id
  const l = J('public/v2/layout/' + id + '.json')
  const d = D[id]
  if (!d) throw new Error('missing decision for ' + id)
  const nodes = parseGlbNames(l.glb)
  const names = nodes.map((n) => n.name)
  const clip = [...new Set(d.clip || [])]
  const drop = new Set(d.drop || [])
  for (const n of clip) if (!names.includes(n)) throw new Error(id + ': clip node missing: ' + n)
  for (const n of drop) if (!names.includes(n)) throw new Error(id + ': drop node missing: ' + n)
  const clipSet = new Set(clip)
  const keep = names.filter((n) => !drop.has(n) && !clipSet.has(n))
  for (const n of keep) if (/Terrain|Backdrop|CloudSea|Mist|^Cube$|^RGF_Sun$/.test(n)) throw new Error(id + ': terrain-ish node left in keep: ' + n)
  const union = new Set([...keep, ...drop, ...clip])
  ck('geometry-partition:' + id, union.size === names.length && union.size === keep.length + drop.size + clip.length, 'keep=' + keep.length + ' drop=' + drop.size + ' clip=' + clip.length + ' nodes=' + names.length)

  const anchorX = id === 'shibapan' ? SB_ANCHOR.x : s.local.x
  const anchorZ = id === 'shibapan' ? SB_ANCHOR.z : s.local.z
  const demY = sampleGrandTerrainHeight(anchorX, anchorZ)
  const oldDem = sampleGrandTerrainHeight(s.local.x, s.local.z)
  const cs = CL_STOP[id]
  const owner = d.ownerOverride || id
  const rec = {
    id, order: s.order, name: s.name, chapter: s.chapter, type: s.type,
    anchor: { x: anchorX, z: anchorZ, baseElevationM: d.base, yawDeg: d.yaw },
    footprintM: [+l.dimensionsM.x.toFixed(2), +l.dimensionsM.z.toFixed(2)],
    terrainPolicy: d.terrainPolicy,
    ownerZones: [owner],
    geometry: { keep, drop: [...drop], clip },
    lod: { '0': 'world/' + id + '.lod0.glb', '1': 'world/' + id + '.lod1.glb' },
    registration: {
      anchorXZ: id === 'shibapan' ? 'calibrated from layout.anchors ↔ centerline.anchors (rigid Procrustes); input anchor would be seed (' + s.local.x + ',' + s.local.z + ')' : 'seed.local.x/z (data/v2/landmarks.seed.json)',
      baseElevation: d.baseEv,
      yaw: d.yawEv,
      footprint: 'layout.dimensionsM [x,z]',
      confidence: { base: d.baseConf, yaw: d.yawConf, anchorXZ: id === 'shibapan' ? 'medium' : 'high' },
      centerlineStop: { distM: cs.distM, x: cs.x, z: cs.z, elevationM: cs.elevationM, demM: cs.demM, deltaM: cs.deltaM },
      legacyAnchor: { x: s.local.x, z: s.local.z, yDem: +oldDem.toFixed(2) },
      newAnchorDemM: +demY.toFixed(2),
      baseMinusLegacyAnchorDemM: +(d.base - oldDem).toFixed(2),
      baseMinusNewAnchorDemM: +(d.base - demY).toFixed(2),
    },
    uncertain: d.uncertain || [],
  }
  if (l.coreBBox) rec.coreFootprintM = [+(l.coreBBox.max[0] - l.coreBBox.min[0]).toFixed(1), +(l.coreBBox.max[2] - l.coreBBox.min[2]).toFixed(1)]
  if (d.yawCandidate !== undefined) rec.registration.yawCandidateDeg = d.yawCandidate
  if (d.ownerOverride) {
    rec.registration.ownerZones = 'proposed owner ' + d.ownerOverride + ' — see uncertain; zoneAnchorSource: ' + d.zoneAnchorSource
  }
  if (id === 'shibapan') {
    rec.registration.calibration = {
      method: '2D rigid least squares / Procrustes, rotation+translation only (1:1, no scale): xw = x·cosθ + z·sinθ + tx, zw = −x·sinθ + z·cosθ + tz',
      thetaDeg: SB_ANCHOR.yawDeg, tx: SB_ANCHOR.x, tz: SB_ANCHOR.z,
      rmsM: +SB_FIT.rms.toFixed(2), maxM: +Math.max(...SB_FIT.errs).toFixed(2),
      anchors: SB_KEYS.map((k, i) => ({ key: k, local: SHIBAPAN_LOCAL[k], centerlineAnchor: SHIBAPAN_WORLD[k], predicted: [+SB_FIT.pred[i][0].toFixed(1), +SB_FIT.pred[i][1].toFixed(1)], errorM: +SB_FIT.errs[i].toFixed(1) })),
      pathLength: { modelWalkPathM: 799.1, centerlineSectionM: 638.6, ratio: 0.799 },
      elevationGapAtKaishanM: 28.28,
      alternatives: {
        icpPathFit: { thetaDeg: 26.2, tx: -2199.5, tz: -6501.3, pathToCenterlineM: 23.4, centerlineToPathM: 13.4, anchorErrorsM: { kaishan: 93, longmen: 33, shengxianfang: 85, nantianmen: 112 } },
        topPairFit: { thetaDeg: 53.92, tx: -2051.3, tz: -6517.7, anchorErrorsM: { kaishan: 335, longmen: 176, shengxianfang: 9, nantianmen: 11 }, note: 'aligns 升仙坊+南天门; 慢十八段 far off' },
        chordCenter: { thetaDeg: 30.03, tx: -2213.52, tz: -6489.38, anchorErrorsM: { kaishan: 97, longmen: 27, shengxianfang: 96, nantianmen: 100 } },
        seedUnrotated: { thetaDeg: 0, tx: -2135.44, tz: -6392.44, anchorErrorsM: { kaishan: 243, longmen: 94, shengxianfang: 108, nantianmen: 229 }, note: 'current anchor; root-cause baseline' }
      },
      decision: 'anchor.x/z/yawDeg = Procrustes fit (per plan: anchor-based calibration). World-builder MUST use shibapan.route.walkPath as the stair line inside the corridor; centerline 873-pt route is 638.6 m and cannot match this 799.1 m model.',
    }
  }
  if (id === 'shengxianfang') rec.zoneAnchor = { x: +SB_ARCH[0].toFixed(2), z: +SB_ARCH[1].toFixed(2), elevationM: 1341, derivedFrom: 'shibapan transform × layout.anchors.shengxianfang.archCenter' }
  if (id === 'nantianmen') rec.zoneAnchor = { x: +SB_NTM[0].toFixed(2), z: +SB_NTM[1].toFixed(2), elevationM: 1416, portalCenter: { x: +SB_NTM_PORTAL[0].toFixed(2), z: +SB_NTM_PORTAL[1].toFixed(2), elevationM: 1417.6 }, derivedFrom: 'shibapan transform × layout.anchors.nantianmen.position' }
  if (id === 'yitianmen') rec.zoneAnchor = { x: -259.45, z: -1736.27, elevationM: 240.55, derivedFrom: 'hongmengong anchor + Portal_KongziPaifang local z=44.2 (hongmengong layout/base 243 − 2.45)' }
  stops[id] = rec
  partial.push({ id, anchorX, anchorZ, base: d.base, yaw: d.yaw, demY: +demY.toFixed(2), delta: +(d.base - demY).toFixed(2) })
}

// ---- validation ----
ck('stops-count-26', Object.keys(stops).length === 26, Object.keys(stops).length + ' stops')
ck('order-ids-match-seed', seed.every((s, i) => stops[s.id] && stops[s.id].order === i + 1), 'seed order 1..26 preserved')
for (const s of seed) {
  const r = stops[s.id]
  ck('anchor-finite:' + s.id, [r.anchor.x, r.anchor.z, r.anchor.baseElevationM, r.anchor.yawDeg].every(Number.isFinite), JSON.stringify(r.anchor))
  ck('footprint-positive:' + s.id, r.footprintM[0] > 0 && r.footprintM[1] > 0, JSON.stringify(r.footprintM))
  ck('terrain-policy-enum:' + s.id, ['global', 'clip-corridor', 'no-terrain'].includes(r.terrainPolicy), r.terrainPolicy)
  ck('policy-clip-consistent:' + s.id, (r.terrainPolicy === 'clip-corridor') === (r.geometry.clip.length > 0), r.terrainPolicy + ' clip=' + r.geometry.clip.length)
  ck('owner-zone-nonempty:' + s.id, Array.isArray(r.ownerZones) && r.ownerZones.length > 0, r.ownerZones.join(','))
  ck('lod-keys:' + s.id, typeof r.lod['0'] === 'string' && typeof r.lod['1'] === 'string', JSON.stringify(r.lod))
  const l = J('public/v2/layout/' + s.id + '.json')
  if (typeof l.elevationM === 'number') ck('base-from-layout-elevationM:' + s.id, r.anchor.baseElevationM === l.elevationM, s.id + ' ' + r.anchor.baseElevationM + ' vs ' + l.elevationM)
  else if (l.elevationM && typeof l.elevationM.base === 'number') ck('base-from-layout-elevationM.base:' + s.id, r.anchor.baseElevationM === l.elevationM.base, s.id + ' ' + r.anchor.baseElevationM + ' vs ' + l.elevationM.base)
  ck('anchor-inside-terrain-bbox:' + s.id, r.anchor.x > -12777 && r.anchor.x < 10945 && r.anchor.z > -17308 && r.anchor.z < 6306, s.id)
  ck('base-plausible-range:' + s.id, r.anchor.baseElevationM > 100 && r.anchor.baseElevationM < 1600, String(r.anchor.baseElevationM))
}
ck('daimiao-yaw-7.2', stops.daimiao.anchor.yawDeg === 7.2, 'daimiao yaw = ' + stops.daimiao.anchor.yawDeg)
ck('only-daimiao-and-shibapan-nonzero-yaw', seed.filter((s) => s.id !== 'daimiao' && s.id !== 'shibapan' && stops[s.id].anchor.yawDeg !== 0).length === 0, 'only daimiao 7.2 and calibrated shibapan are non-zero (hongmengong 20.9 flagged candidate only)')
ck('shibapan-base-1146', stops.shibapan.anchor.baseElevationM === 1146, 'base=' + stops.shibapan.anchor.baseElevationM)
ck('shibapan-yaw-fitted', Math.abs(stops.shibapan.anchor.yawDeg - 27.909) < 0.01, 'yaw=' + stops.shibapan.anchor.yawDeg)
ck('shibapan-anchor-adjusted', Math.hypot(stops.shibapan.anchor.x - SEED_BY_ID.shibapan.local.x, stops.shibapan.anchor.z - SEED_BY_ID.shibapan.local.z) > 50, 'moved ' + Math.hypot(stops.shibapan.anchor.x - SEED_BY_ID.shibapan.local.x, stops.shibapan.anchor.z - SEED_BY_ID.shibapan.local.z).toFixed(1) + ' m from seed')

// ---- report: base mismatches vs old anchor DEM ----
const baseMismatches = seed.map((s) => {
  const r = stops[s.id]
  const dem = r.registration.legacyAnchor.yDem
  const base = r.anchor.baseElevationM
  return { id: s.id, order: s.order, name: s.name, seedElevationM: s.elevationM, oldAnchorYDemM: dem, newBaseElevationM: base, deltaM: +(base - dem).toFixed(2), absDeltaM: +Math.abs(base - dem).toFixed(2), note: r.registration.baseElevation }
}).sort((a, b) => b.absDeltaM - a.absDeltaM)

// ---- footprint overlap report (core footprint where coreBBox exists) ----
const rects = seed.map((s) => {
  const r = stops[s.id]
  const w = r.coreFootprintM ? r.coreFootprintM[0] : r.footprintM[0]
  const d = r.coreFootprintM ? r.coreFootprintM[1] : r.footprintM[1]
  return { id: s.id, x0: r.anchor.x - w / 2, x1: r.anchor.x + w / 2, z0: r.anchor.z - d / 2, z1: r.anchor.z + d / 2 }
})
const RESOLUTION = {
  'hongmengong|yitianmen': 'duplicate geometry — ownerZones yitianmen→hongmengong (both embed 一天门/孔子登临处/天阶坊); do not load both',
  'shengxianfang|shibapan': 'duplicate geometry — ownerZones shengxianfang→shibapan (shibapan embeds Shengxianfang_Archway); zoneAnchor (-2321.45,-6673.29)',
  'shibapan|tianjie': 'adjacent zones — shibapan core z up to −6922 overlaps tianjie; clip shibapan corridor to stairBBox & tianjie Ground_天街 to street corridor',
  'shengxianfang|tianjie': 'adjacent — due to tianjie full bbox; resolved by tianjie clip corridor',
  'bixiaci|tangmoya': 'adjacent summit sites (51 m apart) — neighbour footprint overlap is expected; clip/keep only paving; no duplicate structures',
  'wudafusong|yunbuqiao': 'adjacent natural sites — clip both terrain corridors to local stair bbox; expected overlap of terrain envelopes',
  'wangrensong|yunbuqiao': 'adjacent natural sites — same',
  'wangrensong|wudafusong': 'adjacent natural sites — same',
  'chaoyangdong|wangrensong': 'adjacent natural sites — same',
}
const overlaps = []
for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
  const a = rects[i], b = rects[j]
  const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oz = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0)
  if (ox > 0 && oz > 0 && ox * oz > 50) {
    const key = [a.id, b.id].sort().join('|')
    overlaps.push({ a: a.id, b: b.id, overlapM: [+ox.toFixed(1), +oz.toFixed(1)], overlapAreaM2: +(ox * oz).toFixed(0), resolution: RESOLUTION[key] || 'unclassified — check', kind: RESOLUTION[key] ? (RESOLUTION[key].startsWith('duplicate') ? 'duplicate' : 'adjacent') : 'unclassified' })
  }
}
ck('overlap-all-classified', overlaps.every((o) => o.resolution !== 'unclassified — check'), overlaps.length + ' overlapping pairs')

// ---- summary ----
const absDeltas = baseMismatches.map((m) => m.absDeltaM)
const fmt = (n) => (Math.round(n * 100) / 100)
const report = {
  summary: {
    stopCount: seed.length,
    baseMismatchCount: baseMismatches.filter((m) => m.absDeltaM >= 0.05).length,
    baseMismatchOver5m: baseMismatches.filter((m) => m.absDeltaM > 5).length,
    baseMismatchMeanAbsM: fmt(absDeltas.reduce((a, b) => a + b, 0) / absDeltas.length),
    baseMismatchMaxAbsM: Math.max(...absDeltas),
    baseMismatchMaxId: baseMismatches[0].id,
    yawNonZero: seed.filter((s) => stops[s.id].anchor.yawDeg !== 0).map((s) => s.id + ':' + stops[s.id].anchor.yawDeg),
    terrainPolicyCounts: { global: seed.filter((s) => stops[s.id].terrainPolicy === 'global').length, 'clip-corridor': seed.filter((s) => stops[s.id].terrainPolicy === 'clip-corridor').length, 'no-terrain': seed.filter((s) => stops[s.id].terrainPolicy === 'no-terrain').length },
    ownerZonesNonSelf: seed.filter((s) => stops[s.id].ownerZones[0] !== s.id).map((s) => s.id + '→' + stops[s.id].ownerZones[0]),
    overlaps: overlaps.length,
  },
  baseMismatches,
  footprintOverlaps: overlaps,
  checks: { passed: allChecks.filter((c) => c.ok).length, failed: allChecks.filter((c) => !c.ok).length, failures: allChecks.filter((c) => !c.ok), all: allChecks },
  warnings: [
    'shibapan: anchor xz/yaw is a LS compromise across 4 anchors; per-anchor error up to 123 m (model path 799.1 m vs centerline 638.6 m). See stops.shibapan.registration.calibration.',
    'shibapan/centerline elevation conflict: centerline 开山 1174.3 m vs model base 1146 (+28.3 m); top (南天门 1416) matches. World-builder must splice walkPath and/or re-elevate.',
    'duisongshan baseElevationM=1110.3 is derived (centerline profile LS), not layout-declared; seed 1120 is stop control at mid-site.',
    'hongmengong yaw 0 (originNote) but trail-aligned candidate +20.9° not applied; see uncertain.',
    'ownerZones proposals for shibapan→{shengxianfang,nantianmen} and hongmengong→{yitianmen} are flagged uncertain; standalone GLBs duplicate embedded geometry.',
    'clip-corridor terrain nodes must be clipped to their owner footprint + seam-checked against global DEM; on failure drop them and fall back to global.',
    'global terrainPolicy: DEM at anchor differs from baseElevationM by −15.8..+19.3 m (see baseMismatches) → local cut/fill blend to base required at every footprint.',
  ],
}

ck('all-checks-pass', allChecks.every((c) => c.ok), allChecks.length + ' checks')

const out = {
  schemaVersion: '1.0',
  artifact: 'M8-0 world placement manifest (canonical, single source of truth for model placement)',
  generatedBy: 'scripts/v2/build-world-placement.mjs',
  generatedAt: '2026-12-19',
  units: 'm',
  frame: { x: 'east (m)', y: 'elevation above sea level (m), up', z: 'south (m, north=−z)', origin: 'world.json origin (岱庙 easting 511195.767 / northing 4005547.405)' },
  conventions: {
    anchor: 'anchor.x/z = world XZ of the model local origin (0,0); anchor.baseElevationM = absolute altitude (m) at model local y=0; anchor.yawDeg = rotation about +Y from local to world.',
    yaw: 'xw = ax + xl*cos(yaw) + zl*sin(yaw); zw = az − xl*sin(yaw) + zl*cos(yaw); yw = baseElevationM + yl. Equivalent to THREE.Object3D.rotation.y = yawDeg·π/180. Positive yaw turns local −Z (north) toward west.',
    geometry: 'keep/drop/clip are EXACT GLB node names taken from the model JSON chunk. drop wins; clip nodes require mesh clipping to the station corridor before display (else drop → global fallback); keep = render at LOD0 as-is. keep ∪ drop ∪ clip = all nodes.',
    terrainPolicy: 'global = drop station terrain shells, use global DEM (blend/clamp to baseElevationM at anchor); clip-corridor = geometry.clip nodes are retained only after clipping to the station footprint/stair corridor and passing a seam check against global DEM (fallback = drop → global); no-terrain = no station terrain at all (unused in this revision).',
    ownerZones: 'ownerZones[0] = zone owner stop id whose geometry supplies this stop (self unless duplicate geometry is shared). For shared zones do not load the standalone GLB; use the owner geometry and zoneAnchor.',
    lod: 'proposed paths relative to public/v2/models/: world/<id>.lod0.glb (near, cleaned keep+clipped terrain) and world/<id>.lod1.glb (far silhouette). Files are to be generated by the world builder; not present yet.',
    baseElevation: 'layout.elevationM(.base) if declared; otherwise the station control altitude (seed.elevationM) is adopted at the originNote y=0 point (flagged medium/low); duisongshan is derived (centerline profile fit). Never DEM at anchor.',
  },
  zones: (() => { const z = {}; for (const s of seed) { const o = stops[s.id].ownerZones[0]; (z[o] = z[o] || { owner: o, stops: [] }).stops.push(s.id) } return z })(),
  stops,
  report,
}

if (CHECK) {
  if (!existsSync(join(ROOT, OUT))) { console.error('missing ' + OUT); process.exit(1) }
  const disk = J(OUT)
  const a = JSON.stringify({ ...disk, report: null, generatedAt: null }); const b = JSON.stringify({ ...out, report: null, generatedAt: null })
  if (a !== b) { console.error('FAIL: ' + OUT + ' is stale relative to builder (run node scripts/v2/build-world-placement.mjs)'); process.exit(1) }
  if (!disk.report.checks || disk.report.checks.failed !== 0) { console.error('FAIL: checks failed'); process.exit(1) }
  console.log('world-placement --check: OK (' + disk.report.checks.passed + ' checks, 0 failures); 26 stops; stale=no')
  process.exit(0)
}

writeFileSync(join(ROOT, OUT), JSON.stringify(out, null, 2) + '\n')
const fail = allChecks.filter((c) => !c.ok)
console.log('wrote ' + OUT + ': ' + Object.keys(stops).length + ' stops, ' + allChecks.length + ' checks, failures ' + fail.length)
for (const f of fail) console.log('FAIL ' + f.id + ' :: ' + f.detail)
console.log('base mismatches (top 10):')
for (const m of baseMismatches.slice(0, 10)) console.log('  ' + m.id.padEnd(13) + ' oldDem ' + String(m.oldAnchorYDemM).padStart(7) + '  newBase ' + String(m.newBaseElevationM).padStart(7) + '  Δ ' + (m.deltaM > 0 ? '+' : '') + m.deltaM)
console.log('overlaps: ' + overlaps.length + '  ' + overlaps.map((o) => o.a + '×' + o.b + '(' + o.kind + ')').join(', '))
console.log('terrain policies:', JSON.stringify(report.summary.terrainPolicyCounts), ' owner non-self:', report.summary.ownerZonesNonSelf.join(', '))
if (fail.length) process.exit(1)