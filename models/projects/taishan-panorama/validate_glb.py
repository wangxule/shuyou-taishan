"""Validate the exported GLB: structure, counts, materials, texture embedding, UVs."""
from __future__ import annotations
import json, struct, sys
from pathlib import Path

path = Path(sys.argv[1] if len(sys.argv) > 1 else "deliverables/taishan-panorama.glb")
raw = path.read_bytes()
magic, version, length = struct.unpack_from("<4sII", raw, 0)
assert magic == b"glTF" and version == 2, (magic, version)
assert length == len(raw), (length, len(raw))
off = 12
chunks = []
while off < length:
    clen, ctype = struct.unpack_from("<II", raw, off); off += 8
    chunks.append((ctype, raw[off:off+clen])); off += clen
json_chunk = next(c for t, c in chunks if t == 0x4E4F534A)
bin_chunk = next(c for t, c in chunks if t == 0x004E4942)
g = json.loads(json_chunk.decode("utf-8"))

def acc(i): return g["accessors"][i]

meshes = g.get("meshes", [])
nodes = g.get("nodes", [])
mats = g.get("materials", [])
images = g.get("images", [])
textures = g.get("textures", [])

tri = 0; verts = 0; prims = 0; attrs = {}
for m in meshes:
    for p in m["primitives"]:
        prims += 1
        if "indices" in p:
            tri += acc(p["indices"])["count"] // 3
        else:
            tri += acc(p["attributes"]["POSITION"])["count"] // 3
        verts += acc(p["attributes"]["POSITION"])["count"]
        for k in p["attributes"]: attrs[k] = attrs.get(k, 0) + 1

img_info = []
for im in images:
    bv = g["bufferViews"][im["bufferView"]]
    img_info.append({"name": im.get("name"), "mimeType": im.get("mimeType"), "bytes": bv["byteLength"], "embedded": "bufferView" in im and "uri" not in im})

# UV range of terrain & skirt primitives
uv_ranges = []
for m in meshes:
    nm = m.get("name", "")
    for p in m["primitives"]:
        if "TEXCOORD_0" in p["attributes"]:
            a = acc(p["attributes"]["TEXCOORD_0"])
            uv_ranges.append({"mesh": nm, "count": a["count"], "min": a.get("min"), "max": a.get("max")})

pos_stats = []
for m in meshes:
    for p in m["primitives"]:
        a = acc(p["attributes"]["POSITION"])
        pos_stats.append({"mesh": m.get("name"), "count": a["count"], "min": a.get("min"), "max": a.get("max"), "material": mats[p["material"]]["name"] if "material" in p else None})

ext = g.get("extensionsUsed", [])
report = {
    "file": str(path),
    "bytes": len(raw),
    "megabytes": round(len(raw) / 1048576, 3),
    "glbVersion": version,
    "generator": g.get("asset", {}).get("generator"),
    "gltfVersion": g.get("asset", {}).get("version"),
    "scenes": len(g.get("scenes", [])),
    "nodes": len(nodes),
    "meshNodes": sum(1 for n in nodes if "mesh" in n),
    "nodeNames": [n.get("name") for n in nodes],
    "meshes": len(meshes),
    "primitives": prims,
    "triangles": tri,
    "vertices": verts,
    "attributes": attrs,
    "materials": [m.get("name") for m in mats],
    "materialDetails": [
        {"name": m.get("name"), "hasBaseColorTexture": "baseColorTexture" in m.get("pbrMetallicRoughness", {}),
         "metallic": m.get("pbrMetallicRoughness", {}).get("metallicFactor"),
         "roughness": m.get("pbrMetallicRoughness", {}).get("roughnessFactor"),
         "emissiveFactor": m.get("emissiveFactor"),
         "emissiveStrength": m.get("extensions", {}).get("KHR_materials_emissive_strength", {}).get("emissiveStrength"),
         "doubleSided": m.get("doubleSided", False),
         "extensions": list(m.get("extensions", {}).keys())} for m in mats],
    "textures": len(textures),
    "images": img_info,
    "extensionsUsed": ext,
    "hasCameras": len(g.get("cameras", [])),
    "hasLightsExt": "KHR_lights_punctual" in ext,
    "animations": len(g.get("animations", [])),
    "uvRanges": uv_ranges,
    "positionStats": pos_stats,
    "jsonChunkBytes": len(json_chunk),
    "binChunkBytes": len(bin_chunk),
    "buffers": [{"byteLength": b.get("byteLength"), "uri": b.get("uri")} for b in g.get("buffers", [])],
}
print(json.dumps(report, ensure_ascii=False, indent=2))
Path("validation.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
