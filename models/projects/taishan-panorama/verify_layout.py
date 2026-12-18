"""Extra semantic checks: layout <-> stops, hotspots above DEM, camera preset sanity."""
import json, math
from pathlib import Path
import numpy as np
P = Path(__file__).resolve().parent
root = P.parents[2]
L = json.loads((P / "layout.json").read_text(encoding="utf-8"))
stops = json.loads((root / "data" / "stops.json").read_text(encoding="utf-8"))
if isinstance(stops, dict): stops = stops.get("stops", stops)
stops = sorted(stops, key=lambda s: s["order"])
bbox = L["world"]["bbox"]
W, D = 28.0, L["world"]["footprint"]["depthZ"]
issues = []
if len(L["hotspots"]) != 26: issues.append("hotspot count %d" % len(L["hotspots"]))
if [h["id"] for h in L["hotspots"]] != [s["id"] for s in stops]: issues.append("hotspot ids/order mismatch")
for h, s in zip(L["hotspots"], stops):
    x = (s["lon"] - (bbox["lonMin"]+bbox["lonMax"])/2) / (bbox["lonMax"]-bbox["lonMin"]) * W
    z = ((bbox["latMin"]+bbox["latMax"])/2 - s["lat"]) / (bbox["latMax"]-bbox["latMin"]) * D
    if abs(x-h["x"]) > 0.002 or abs(z-h["z"]) > 0.002: issues.append("xy mismatch " + h["id"])
preset_ids = [c["id"] for c in L["cameraPresets"]]
for need in ["overview","summit","nantianmen","zhongtianmen","hongmen"]:
    if need not in preset_ids: issues.append("missing preset " + need)
if L["defaultPreset"] != "overview": issues.append("default preset")
dists = {}
for c in L["cameraPresets"]:
    p = np.array(c["position"], float); t = np.array(c["target"], float)
    d = float(np.linalg.norm(p - t)); dists[c["id"]] = round(d,2)
    if d < 10.2 or d > 72.6: issues.append("preset distance out of orbit range %s %.2f" % (c["id"], d))
    if p[1] < 2: issues.append("camera too low " + c["id"])
for h in L["hotspots"]:
    if not (L["bbox"]["min"][0] <= h["x"] <= L["bbox"]["max"][0] and L["bbox"]["min"][2] <= h["z"] <= L["bbox"]["max"][2]): issues.append("hotspot xz out of bbox " + h["id"])
    if not (0.15 <= h["y"] - 0.42 <= 9.8902): issues.append("hotspot surface y out of range " + h["id"])
rl = L["routeLine"]
print(json.dumps({"hotspots": len(L["hotspots"]), "presets": preset_ids, "distances": dists, "routeLinePoints": len(rl), "bbox": L["bbox"], "issues": issues}, ensure_ascii=False, indent=2))
