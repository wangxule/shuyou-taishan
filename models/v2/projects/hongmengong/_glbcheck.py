# -*- coding: utf-8 -*-
import json, struct, os
p = r"D:\project\opensource\shuyou-taishan\models\v2\projects\hongmengong\deliverables\hongmengong.glb"
with open(p, "rb") as f:
    data = f.read()
magic, ver, total = struct.unpack_from("<4sII", data, 0)
off = 12
chunks = []
while off < len(data):
    clen, ctype = struct.unpack_from("<I4s", data, off)
    chunks.append((ctype, data[off+8:off+8+clen]))
    off += 8 + clen
js = json.loads(chunks[0][1].decode("utf-8"))
print("glb bytes", len(data), "version", ver, "chunks", [c[0].decode() for c in chunks])
print("asset", js.get("asset"))
print("scenes", len(js.get("scenes", [])), "nodes", len(js.get("nodes", [])), "meshes", len(js.get("meshes", [])))
print("materials", len(js.get("materials", [])), "textures", len(js.get("textures", [])), "images", len(js.get("images", [])))
print("accessors", len(js.get("accessors", [])), "bufferViews", len(js.get("bufferViews", [])))
tris = 0; verts = 0; prims = 0
for m in js.get("meshes", []):
    for pr in m.get("primitives", []):
        prims += 1
        if "indices" in pr:
            tris += js["accessors"][pr["indices"]]["count"] // 3
        else:
            tris += js["accessors"][pr["attributes"]["POSITION"]]["count"] // 3
        verts += js["accessors"][pr["attributes"]["POSITION"]]["count"]
print("triangles", tris, "vertices(prim-split)", verts, "primitives", prims)
print("has COLOR_0:", any("COLOR_0" in pr.get("attributes", {}) for m in js["meshes"] for pr in m["primitives"]))
print("has TEXCOORD_0:", any("TEXCOORD_0" in pr.get("attributes", {}) for m in js["meshes"] for pr in m["primitives"]))
print("images:", [(im.get("mimeType"), im.get("name", "")[:30]) for im in js.get("images", [])][:60])
print("node names sample:", [n.get("name") for n in js["nodes"][:100] if n.get("name")][:60])
print("empty nodes (no mesh/camera):", [n.get("name") for n in js["nodes"] if "mesh" not in n][:40])
print("extensionsUsed", js.get("extensionsUsed"))
print("materials sample:", json.dumps(js["materials"][:2])[:800])
print("doubleSided:", sum(1 for m in js["materials"] if m.get("doubleSided")))
