import json, struct
p = r"D:\project\opensource\shuyou-taishan\models\v2\projects\hongmengong\deliverables\hongmengong.glb"
d = open(p,"rb").read()
jl = struct.unpack_from("<I", d, 12)[0]
js = json.loads(d[20:20+jl])
print("bytes", len(d), "nodes", len(js["nodes"]), "meshes", len(js["meshes"]), "materials", len(js["materials"]), "textures", len(js.get("textures",[])), "images", len(js.get("images",[])))
mats = js["materials"]
print("baseColorTexture", sum(1 for m in mats if "baseColorTexture" in m.get("pbrMetallicRoughness",{})))
print("normalTexture", sum(1 for m in mats if "normalTexture" in m))
print("metallicRoughnessTexture", sum(1 for m in mats if "metallicRoughnessTexture" in m.get("pbrMetallicRoughness",{})))
print("emissive", sum(1 for m in mats if m.get("emissiveFactor") or "emissiveTexture" in m))
print("emissive sample", [ (m.get("name"), m.get("emissiveFactor"), m.get("extensions")) for m in mats if m.get("emissiveFactor")][:8])
print("alphaMode", {a: sum(1 for m in mats if m.get("alphaMode")==a) for a in ("OPAQUE","MASK","BLEND")})
print("alpha sample", [(m.get("name"), m.get("alphaMode"), m.get("alphaCutoff")) for m in mats if m.get("alphaMode") in ("MASK","BLEND")][:10])
print("doubleSided", sum(1 for m in mats if m.get("doubleSided")))
print("extensionsUsed", js.get("extensionsUsed"))
tris=0
for m in js["meshes"]:
    for pr in m["primitives"]:
        tris += js["accessors"][pr["indices"]]["count"]//3
print("tris", tris)
print("node samples new:", [n.get("name") for n in js["nodes"] if n.get("name","").startswith(("Interior_","Stele_","Couplet_","Inscription_","Plaque_"))][:40])
print("has TEXCOORD_0:", sum(1 for m in js["meshes"] for pr in m["primitives"] if "TEXCOORD_0" in pr.get("attributes",{})), "prims", sum(len(m["primitives"]) for m in js["meshes"]))
