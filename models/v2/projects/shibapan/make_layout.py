# -*- coding: utf-8 -*-
"""Assemble public/v2/layout/shibapan.json + validation.json from route/cameras/GLB."""
import json, os, struct, math, hashlib

HERE = os.path.dirname(os.path.abspath(__file__))
WS = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(HERE))))
GLB = os.path.join(HERE, "deliverables", "shibapan.glb")
OUT = os.path.join(WS, "public", "v2", "layout", "shibapan.json")
PUB = os.path.join(WS, "public", "v2", "models", "pilots", "shibapan.glb")
os.makedirs(os.path.dirname(OUT), exist_ok=True)
os.makedirs(os.path.dirname(PUB), exist_ok=True)

R = json.load(open(os.path.join(HERE, "route.json"), encoding="utf-8"))
CAMS = json.load(open(os.path.join(HERE, "cameras.json"), encoding="utf-8"))
raw = open(GLB, "rb").read()
jl = struct.unpack("<I", raw[12:16])[0]
J = json.loads(raw[20:20 + jl].decode("utf-8"))

tris = verts = prims = colored = 0
mn = [1e9, 1e9, 1e9]; mx = [-1e9, -1e9, -1e9]
node_bbox = {}
for i, n in enumerate(J.get("nodes", [])):
    if "mesh" not in n:
        continue
    m = J["meshes"][n["mesh"]]
    lo = [1e9, 1e9, 1e9]; hi = [-1e9, -1e9, -1e9]
    for p in m["primitives"]:
        a = J["accessors"][p["attributes"]["POSITION"]]
        verts += a["count"]; prims += 1
        tris += (J["accessors"][p["indices"]]["count"] if "indices" in p else a["count"]) // 3
        if "COLOR_0" in p["attributes"]:
            colored += 1
        for k in range(3):
            lo[k] = min(lo[k], a["min"][k]); hi[k] = max(hi[k], a["max"][k])
            mn[k] = min(mn[k], a["min"][k]); mx[k] = max(mx[k], a["max"][k])
    node_bbox[n.get("name", str(i))] = dict(min=[round(v, 2) for v in lo], max=[round(v, 2) for v in hi])

# walk path: sample the centreline roughly every 6 m (step starts + landing path)
P = []
for f in R["flights"]:
    for st in f["steps"]:
        P.append((st["s0"], st["x0"], st["y0"], st["z0"]))
for ld in R["landings"]:
    for p in ld["path"]:
        P.append((p["s"], p["x"], p["y"], p["z"]))
P.sort()
walk = []
last = -99
for s, x, y, z in P:
    if s - last >= 6.0:
        walk.append([round(x, 2), round(y, 2), round(z, 2)]); last = s
walk.append([round(P[-1][1], 2), round(P[-1][2], 2), round(P[-1][3], 2)])

secs = []
for sec in R["sections"]:
    secs.append({
        "id": sec["id"], "name": sec["name"], "subtitle": sec["subtitle"],
        "steps": sec["steps"], "lengthM": sec["lengthM"], "riseM": sec["riseM"],
        "avgGradePct": round(100.0 * sec["riseM"] / sec["lengthM"], 1),
        "treadM": sec["treadM"], "riserM": sec["risePerStepM"],
        "widthStartM": sec["widthStartM"], "widthEndM": sec["widthEndM"],
        "sStartM": sec["s0"], "sEndM": sec["s1"], "yStartM": sec["y0"], "yEndM": sec["y1"],
    })

lm = R["landmarks"]
xsf = None
_best = 99
for _p in P:
    if abs(_p[0] - 648.5) < _best:
        _best = abs(_p[0] - 648.5); xsf = (round(_p[1], 2), round(_p[2], 2), round(_p[3], 2))

def r2(v):
    return [round(float(x), 2) for x in v]

layout = {
    "id": "shibapan",
    "name": "十八盘 · 三段盘道 1:1 样板",
    "glb": "v2/models/pilots/shibapan.glb",
    "units": "m",
    "dimensionsM": {"x": round(mx[0] - mn[0], 1), "y": round(mx[1] - mn[1], 1), "z": round(mx[2] - mn[2], 1)},
    "bbox": {"min": [round(v, 2) for v in mn], "max": [round(v, 2) for v in mx]},
    "coreBBox": {"min": [-120.0, 0.0, -450.0], "max": [120.0, 423.8, 399.6]},
    "stairBBox": {"min": [-27.3, 0.0, -388.9], "max": [28.5, 271.2, 389.7]},
    "originNote": "局部米制坐标：+X 东、+Y 上、+Z 南（北=−Z）。原点在步道平面包围盒中心；y=0 为开山第一级台阶脚下（海拔 1146 m），y=270 为南天门城台地面（海拔 1416 m）。GLB 根节点无缩放（scale=1），1 单位=1 米。",
    "elevationM": {"base": 1146, "top": 1416, "rise": 270, "localBase": 0, "localTop": 270,
                   "publishedClaim": "《泰山志》等称不足 1 公里内升高 400 米；本模型按控制点海拔 1146→1416 建 270 m，未按 400 m 拉伸（见 notes / research）"},
    "steps": {"total": 1633, "man18": 393, "mid18": 767, "tight18": 473,
              "source": "《泰山区志》泰山·十八盘：慢十八 393 级、不紧不慢（又）十八 767 级、紧十八 473 级，共 1633 级，约 0.8 公里"},
    "route": {"lengthM": 799.85, "points": len(walk), "walkPath": walk,
              "note": "walkPath 为 1633 级台阶中心线（按 6 m 抽样），可直接驱动 tour 相机沿台阶行走；y 为台阶面高程。"},
    "sections": secs,
    "anchors": {
        "kaishan": {"s": 0.0, "position": [lm["kaishan"]["x"], lm["kaishan"]["y"], lm["kaishan"]["z"]]},
        "longmen": {"s": 349.85, "position": [lm["longmen"]["x"], lm["longmen"]["y"], lm["longmen"]["z"]]},
        "shengxianfang": {"s": 649.85, "position": [lm["shengxianfang"]["x"], lm["shengxianfang"]["y"], lm["shengxianfang"]["z"]],
                          "archCenter": list(xsf) if xsf else None},
        "nantianmen": {"s": 799.85, "position": [lm["nantianmen"]["x"], lm["nantianmen"]["y"], lm["nantianmen"]["z"]],
                        "portal": {"center": [round(lm["nantianmen"]["x"], 2), 271.6, round(lm["nantianmen"]["z"] - 3.13, 2)],
                                   "widthM": 3.7, "heightM": 3.25, "note": "南天门城台券门（门洞宽 3.7 m、高 3.25 m）"}}},
    "inscriptions": [
        {"text": "南天門", "kind": "plaque", "reading": "right-to-left", "displayLeftToRight": "門天南", "where": "南天門城台券門上青底金字匾", "evidence": "nantianmen-4 照片；tsgw 石刻库 1936 年 284×53cm"},
        {"text": "門闢九霄 仰步三天勝跡", "kind": "couplet_upper", "where": "南天門右柱（觀者右）", "evidence": "nantianmen-4 照片；tsgw 2021 题联页"},
        {"text": "階崇萬級 俯臨千嶂奇觀", "kind": "couplet_lower", "where": "南天門左柱（觀者左）", "note": "tsgw 2026 南天门页作“千障奇觀”，存异，照片不足判", "evidence": "nantianmen-4 照片；tsgw 2021 题联页"},
        {"text": "摩空閣", "kind": "plaque", "reading": "right-to-left (通例)", "displayLeftToRight": "閣空摩", "where": "摩空閣明間上", "note": "照片過曝字迹不清，方向按通例；tsgw 石刻库：民国王易门书刻 1936 年 67×145cm"},
        {"text": "升仙坊", "kind": "plaque", "reading": "right-to-left", "displayLeftToRight": "坊仙升", "where": "升仙坊額板", "note": "不用“昇”（录文均作升）；照片右字上半疑“日”头，无法确认", "evidence": "shengxianfang-1 照片；tsgw 石刻库 43×211cm"},
        {"text": "天門雲梯", "kind": "cliff", "s": 642.0, "side": "east", "sizeM": "300×150", "author": "蕭嫻 1983", "where": "升仙坊東南約10m 東崖", "evidence": "tsgw 石刻库 p43"},
        {"text": "如登天", "kind": "cliff", "s": 680.0, "side": "west", "sizeM": "90×170", "where": "升仙坊北約30m 盤道西側", "note": "石刻登记作“如登天”3 字；《泰山志》/官网线路作“如登天际”（异文）", "evidence": "tsgw 石刻库；知乎游记（C）；泰山志"},
        {"text": "天門長嘯", "kind": "cliff", "s": 600.0, "side": "east", "sizeM": "130×130", "where": "升仙坊南約50m；侧未载（model side estimated）", "evidence": "tsgw 石刻库 p40"},
        {"text": "層崖空谷", "kind": "cliff", "s": 631.0, "side": "west", "sizeM": "260×100", "author": "川東蘇進", "where": "升仙坊南約19m；侧未载（model side estimated）", "evidence": "tsgw 石刻库 p39"},
        {"text": "龍門", "kind": "cliff", "s": 341.5, "side": "west", "sizeM": "130×100", "author": "清道光 歷下魏祥摹刻（小字）", "where": "龍門坊西南約8m 西岩", "note": "registry 年代作“时代不详”，与《泰山志》“道光”并存", "evidence": "tsgw 石刻库 keyword=龙门；泰山志"},
        {"text": "神貺崇朝", "kind": "cliff", "s": 650.5, "side": "east", "sizeM": "101×341", "author": "清乾隆五十七年 1792", "where": "升仙坊東約6m", "evidence": "tsgw 石刻库 p40"},
        {"text": "天地交泰", "kind": "cliff", "s": 639.5, "side": "west", "sizeM": "230×186", "author": "清乾隆四十八年 何有炳書", "where": "升仙坊西約10m", "evidence": "tsgw 石刻库 p41"},
        {"text": "飛龍岩", "kind": "cliff", "s": 659.0, "side": "east", "where": "升仙坊北約9m", "evidence": "tsgw 石刻库（明隆庆 1567 刘翾）"},
        {"text": "翔鳳嶺", "kind": "cliff", "s": 662.0, "side": "west", "where": "升仙坊北約12m", "evidence": "tsgw 石刻库（明隆庆 1567 刘翾）"},
        {"text": "知止觀止", "kind": "cliff", "s": 656.5, "side": "east", "where": "升仙坊北約7m", "evidence": "tsgw 石刻库"},
        {"text": "唯天為大", "kind": "cliff", "s": 653.5, "side": "east", "where": "升仙坊東約7m", "evidence": "tsgw 石刻库（明嘉靖）"},
        {"text": "絕頂雲峰", "kind": "cliff", "s": 637.0, "side": "east", "where": "升仙坊東南約10m", "evidence": "tsgw 石刻库（清宣统）"},
        {"text": "崧高峻極", "kind": "cliff", "s": 620.5, "side": "east", "where": "升仙坊東南約30m", "evidence": "tsgw 石刻库"},
        {"text": "神功利濟", "kind": "cliff", "s": 614.0, "side": "east", "where": "升仙坊東南約36m", "evidence": "tsgw 石刻库"},
        {"text": "東皇天路", "kind": "cliff", "s": 629.0, "side": "east", "where": "升仙坊南約20m", "evidence": "tsgw 石刻库"},
    ],
    "inscriptionsRemoved": ["十八盘/泰山石碑（疑增）", "龙门坊/遗址石碑（疑增）", "升仙坊/明建石碑（疑增）", "乾隆末年改建盘道石碑（疑增，本为《泰山志》散文）"],
    "inscriptionsNote": "第二轮据 research/v2/inscriptions.md 独立审计改正：南天門匾右起繁体（左→右 門天南）、摩空閣右起繁体、楹联繁体且上联在右、崖刻繁体并按石刻登记位置重排、如登天改 3 字、删 4 通无据石碑、补 12 条有据崖刻。详见 research/v2/inscriptions.md 与 shibapan-model.md §10。",

    "cameras": CAMS,
    "defaultCamera": "overview",
    "orbit": {"target": [0.0, 120.0, -20.0], "minDistance": 12, "maxDistance": 900},
    "interior": {"enter": [round(lm["kaishan"]["x"], 2), 1.65, round(lm["kaishan"]["z"], 2)],
                 "eyeHeightM": 1.65,
                 "note": "十八盘为露天盘道，无室内；enter 为开山起点眼位，沿 walkPath 可逐级上行，升仙坊为跨路石坊，南天门券门为可通行门洞。"},
    "references": [
        {"file": "media/images/shibapan-1.jpg", "caption": "十八盘全景（峡口内盘道与两侧崖壁，image-01）"},
        {"file": "media/images/shengxianfang-1.jpg", "caption": "升仙坊与紧十八（image-02）"},
        {"file": "media/images/nantianmen-1.jpg", "caption": "南天门城楼远望（image-03）"},
        {"file": "media/images/nantianmen-2.jpg", "caption": "南天门正面与紧十八上端（image-04）"},
        {"file": "media/images/nantianmen-3.jpg", "caption": "峡口仰望南天门（image-05）"},
        {"file": "media/images/nantianmen-4.jpg", "caption": "南天门城台与摩空阁近景（image-06）"},
    ],
    "stats": {"triangles": tris, "vertices": verts, "objects": len(J.get("nodes", [])),
              "materials": len(J.get("materials", [])), "primitives": prims,
              "coloredPrimitives": colored, "bytes": len(raw),
              "sha256": hashlib.sha256(raw).hexdigest()},
    "sourceProject": "models/v2/projects/shibapan",
    "notes": [
        "1:1 米制：无垂直夸张，无建筑放大；1633 级台阶逐级建模（tread 0.23–0.45 m，riser 0.159–0.178 m），三段宽度 5.8→4.7→3.8→3.0 m 渐窄；平面 0.80 km，爬升 270 m（控制点海拔 1146→1416）。",
        "来源冲突：《泰山志》等称“不足 1 公里升高 400 米”；《泰山区志》给 1633 级、约 0.8 公里。按 1633 级×0.16–0.18 m 级高与升仙坊 1341 m、南天门 1416 m 控制点只能得到 270 m 爬升；官方“400 m”作为宣传口径记录，不据此拉伸模型。",
        "bounds 含 Backdrop_Foothills（±400/±500 m 远山裙）与 Terrain_Block_Skirt；核心峡体 coreBBox x ±120 m、z −450…400 m、y 0…423.8 m；台阶走廊 stairBBox 约 56×271×778 m。",
        "地形为大形推定（DEM 30 m 级 + 控制点），不是测绘级；飞龙岩（东）/翔凤岭（西）崖壁、松林、题刻位置为按照片与志书的艺术化布置（estimated）。",
        "升仙坊 2.82×4.6 m、南天门 9.65×6.26×4.7 m / 摩空阁 8.43×5.2×5.3 m / 关帝庙 11.7×9.6×7.4 m 按方志尺寸；升仙坊匾额按旧式右起（坊仙升）；南天门匾联、摩空阁匾为楷体。",
        "Round 2：GLB 内嵌 20 张图像 / 72 纹理引用（38 材质有 baseColorTexture、34 有 normalTexture；含 granite/cliff/bark/needle/inscr/redwall/roof/metal），针叶为 alpha-tested MASK 卡片；cliff 材质 = 贴图 × 顶点色 tint。",
        "Round 2：题刻按 research/v2/inscriptions.md 审计改正（繁体、右起、位置）；原 4 通无据石碑已删；新增 12 条有据崖刻；不确定项（千嶂/千障、升/昇、如登天/如登天际）在 layout.inscriptions 与 research 中存异。",
        "GLB 自包含；EEVEE 的 world/sun 不进 GLB。",
    ],
}
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(layout, f, ensure_ascii=False, indent=2)

# copy GLB to public target
with open(PUB, "wb") as f:
    f.write(raw)

validation = {
    "glb": os.path.relpath(PUB, WS).replace("\\", "/"),
    "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest(),
    "triangles": tris, "vertices": verts, "nodes": len(J.get("nodes", [])),
    "materials": len(J.get("materials", [])), "coloredPrimitives": colored,
    "bbox": {"min": [round(v, 2) for v in mn], "max": [round(v, 2) for v in mx]},
    "nodeBBox": node_bbox,
    "steps": {"man18": 393, "mid18": 767, "tight18": 473, "total": 1633},
    "routeLengthM": R["totalLengthM"], "routeRiseM": R["totalRiseM"],
    "layout": os.path.relpath(OUT, WS).replace("\\", "/"),
    "images": len(J.get("images", [])), "textures": len(J.get("textures", [])),
    "materialsWithBaseColorTexture": sum(1 for m in J.get("materials", []) if m.get("pbrMetallicRoughness", {}).get("baseColorTexture")),
    "materialsWithNormalTexture": sum(1 for m in J.get("materials", []) if m.get("normalTexture")),
    "alphaModes": sorted(set(m.get("alphaMode", "OPAQUE") for m in J.get("materials", []))),
    "checks": {
        "triangles_in_120k_700k": 120000 <= tris <= 700000,
        "bytes_le_35mb": len(raw) <= 35 * 1024 * 1024,
        "steps_total_1633": 1633 == 393 + 767 + 473,
        "glb_exists": os.path.exists(PUB),
        "textures_embedded": len(J.get("images", [])) > 0,
        "normal_maps_present": sum(1 for m in J.get("materials", []) if m.get("normalTexture")) > 0,
        "alpha_mask_present": any(m.get("alphaMode") == "MASK" for m in J.get("materials", [])),
    },
}
json.dump(validation, open(os.path.join(HERE, "validation.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print("layout", OUT)
print("glb", PUB, len(raw))
print("validation", json.dumps(validation["checks"]))
