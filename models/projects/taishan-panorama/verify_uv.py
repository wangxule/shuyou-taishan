"""Read TEXCOORD_0 of Terrain_DEM from the GLB: range + peak UV / lon-lat orientation."""
import json, struct, numpy as np
from pathlib import Path
raw = Path("deliverables/taishan-panorama.glb").read_bytes()
jlen, jtype = struct.unpack_from("<II", raw, 12)
g = json.loads(raw[20:20+jlen].decode("utf-8"))
boff = 20 + jlen
blen, btype = struct.unpack_from("<II", raw, boff)
BIN = raw[boff+8:boff+8+blen]

def read_accessor(i):
    a = g["accessors"][i]; bv = g["bufferViews"][a["bufferView"]]
    start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    n = a["count"]; comp = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}[a["componentType"]]
    ncomp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
    arr = np.frombuffer(BIN, dtype=comp, count=n * ncomp, offset=start).reshape(n, ncomp).copy()
    return arr

m = next(m for m in g["meshes"] if m["name"] == "Terrain_DEM")
pr = m["primitives"][0]
pos = read_accessor(pr["attributes"]["POSITION"]).astype(float)
uv = read_accessor(pr["attributes"]["TEXCOORD_0"]).astype(float)
tmax = json.loads(Path("inputs/terrain.json").read_text(encoding="utf-8"))
b = tmax["bbox"]
print("terrain verts", len(pos), "uv min", uv.min(axis=0).round(5).tolist(), "uv max", uv.max(axis=0).round(5).tolist())
print("uv outside [0,1]:", int(((uv < -1e-5) | (uv > 1 + 1e-5)).any(axis=1).sum()))
i = int(pos[:,1].argmax())
u, v = uv[i]
lon = b["lonMin"] + u * (b["lonMax"]-b["lonMin"])
lat = b["latMax"] - v * (b["latMax"]-b["latMin"])
print("highest vertex: pos", pos[i].round(3).tolist(), "uv", uv[i].round(4).tolist(), "-> lon %.5f lat %.5f" % (lon, lat))
# summit hotspot uv expectation
lh = json.loads(Path("layout.json").read_text(encoding="utf-8"))
yh = next(h for h in lh["hotspots"] if h["id"] == "yuhuangding")
print("yuhuangding hotspot:", yh["x"], yh["y"], yh["z"], " expected uv", round((yh["x"]/28)+0.5,4), round((yh["z"]/27.88186)+0.5,4))
# coarse sanity: centre of terrain UV 0.5,0.5 -> lon/lat midpoint
print("centre lonlat:", b["lonMin"] + 0.5*(b["lonMax"]-b["lonMin"]), b["latMax"] - 0.5*(b["latMax"]-b["latMin"]))
# north check: vertex at z=-13.94 grid edge has uv v near 0 (top of image), z=+13.94 -> v near 1
for zt in (-13.5, 13.5):
    j = int(np.abs(pos[:,2]-zt).argmin()); print("z=%.2f -> uv v=%.4f u=%.4f" % (pos[j,2], uv[j,1], uv[j,0]))
