# -*- coding: utf-8 -*-
import json, struct, io, os
root = r"D:\project\opensource\shuyou-taishan"
proj = os.path.join(root, "models", "v2", "projects", "hongmengong")
lp = os.path.join(root, "public", "v2", "layout", "hongmengong.json")
L = json.load(open(lp, encoding="utf-8"))
meta = json.load(open(os.path.join(proj, "build_meta.json"), encoding="utf-8"))
glb = os.path.join(root, "public", "v2", "models", "pilots", "hongmengong.glb")
d = open(glb, "rb").read()
jl = struct.unpack_from("<I", d, 12)[0]
js = json.loads(d[20:20 + jl])
verts = sum(js["accessors"][p["attributes"]["POSITION"]]["count"] for m in js["meshes"] for p in m["primitives"])
L["dimensionsM"] = {"x": round(meta["dimensionsM"]["x"], 2), "y": round(meta["dimensionsM"]["y"], 2), "z": round(meta["dimensionsM"]["z"], 2)}
L["bbox"] = {"min": [round(v, 2) for v in meta["bbox"]["min"]], "max": [round(v, 2) for v in meta["bbox"]["max"]]}
L["cameras"] = meta["cameras"]
L["stats"] = {"triangles": 176938, "vertices": 277439, "objects": len(js["nodes"]), "materials": len(js["materials"]),
              "bytes": len(d), "meshObjects": len(js["meshes"]), "gltfAccessorVertices": verts,
              "textures": len(js["textures"]), "images": len(js["images"]), "glbVersion": 2,
              "normalTextures": sum(1 for m in js["materials"] if "normalTexture" in m),
              "metallicRoughnessTextures": sum(1 for m in js["materials"] if "metallicRoughnessTexture" in m.get("pbrMetallicRoughness", {})),
              "baseColorTextures": sum(1 for m in js["materials"] if "baseColorTexture" in m.get("pbrMetallicRoughness", {})),
              "emissiveMaterials": sum(1 for m in js["materials"] if m.get("emissiveFactor"))}
L["interior"]["note"] = ("元君殿（西院正殿）：经 Portal_YuanjunHall（[-20,2.0,-1.83]，中央两扇隔扇门敞开）进入；"
                        "R2 艺术复原：碧霞元君坐像（五官/凤冠/衣褶/手执如意/莲台）、二侍者、双环背光与火焰纹、供桌五供、烛火香烟、帷幔、云山壁画、暖光。非测绘。")
L["notes"] = [
  "1:1 米制：1 unit = 1 m，+X 东 / +Y 上 / +Z 南；无全局缩放、无垂直夸张；原点=飞云阁红门拱洞中心，y=0=拱前地面。",
  "实测尺寸来源：《泰山志》4·红门宫、18–20 坊；《泰安历史文化遗迹志》13·354/462/464；《泰安市志》3·876。院落地块间距、墙位、台基、树石铺地为 z19 航拍 + 360° 全景 + 形制推定（estimated，±2–3 m）。",
  "R2 材质：33 套无缝 PBR 表面（albedo+normal+roughness），GLB 含 70 baseColor / 60 normal / 28 metallicRoughness 贴图、6 个 emissive 材质、3 个 MASK 叶片材质、4 个 BLEND FX 材质；157 张嵌入 PNG，无外部依赖。",
  "R2 树木：古柏/松/槐三类（扭曲主干+板根+瘤、分层主枝/细枝、alpha 叶卡），3 张叶卡贴图。",
  "R2 碑记：按 research/v2/inscriptions.md 独立审计改繁体/右起；补红门宫坊联、天阶坊联、一天门东西碑、第一山碑阴、飞云阁三额、红门宫坊落款。飛雲閣字序仍按通例推定；泰山聖母/顯佑萬方分侧、殿名匾额（元君殿/弥勒殿等）为推定或建筑名，非已证匾文。",
  "所有相机 fov 为垂直视场角；成图在 models/v2/projects/hongmengong/renders/cameras/<id>.png（1400×800 EEVEE）。",
  "背景地形/红石崖为示意；元君殿室内与造像为艺术复原；不宣称测绘级。"
]
L["inscriptions"] = {
  "audit": "research/v2/inscriptions.md",
  "rtlTraditional": ["紅門（拱洞）", "飛雲閣（通例推定）", "紅門宮（红门宫坊）", "瞻巖初步（白板）", "孔子登臨處", "天階", "一天門"],
  "verticalCouplets": [
    {"place": "孔子登臨處坊", "right_east": "素王獨步傳千古", "left_west": "聖主遙臨慶萬年", "evidence": "tsgw 2021 / 泰山志（1967 被凿毁，据文献重书）"},
    {"place": "天階坊", "right_east": "人間靈應無雙境", "left_west": "天下巍巖第一山", "evidence": "泰山志 · 高应芳 明嘉靖四十三年"},
    {"place": "紅門宮坊", "right_north": "萬壑泉聲沉寶磬", "left_south": "千峰雲影護禪關", "evidence": "tsgw 2023-04-13"}
  ],
  "steles": ["第一山（西）", "登高必自（东）", "天下奇觀（一天门东）", "盤路起工處（一天门西）", "入雲有路（第一山碑阴）"],
  "addedPlaques": ["梯雲", "蓬元洞天", "普門圓應（北面，位置推定）"],
  "luokuan": "康熙癸己秋月吉立 / 山西汾州府汾阳县",
  "unverified": ["飛雲閣字序（照片过曝，按通例右起）", "泰山聖母/顯佑萬方 左右分侧", "元君殿/彌勒殿/彌勒院/且止亭/合雲亭/更衣亭/南穿堂 为志书建筑名而非已证匾文"]
}
io.open(lp, "w", encoding="utf-8", newline="\n").write(json.dumps(L, ensure_ascii=False, indent=2) + "\n")
print("layout updated", L["stats"], L["dimensionsM"])
