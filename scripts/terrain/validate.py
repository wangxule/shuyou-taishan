#!/usr/bin/env python3
"""Consistency checks for the Taishan terrain deliverables (no network needed).

Verifies: heightmap encoding/size/orientation, meta/terrain.json agreement,
satellite and relief image sizes, peaks <-> heightmap agreement, route-profile
distances/elevations/summary recomputation, and stops provenance.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C

FAIL: list[str] = []
CHECKS = 0


def check(cond: bool, msg: str) -> None:
    global CHECKS
    CHECKS += 1
    if not cond:
        FAIL.append(msg)
        print("FAIL:", msg)


def bilinear(h: np.ndarray, lat: float, lon: float) -> float:
    x = (lon - C.BBOX["lonMin"]) / (C.BBOX["lonMax"] - C.BBOX["lonMin"]) * C.HEIGHT_W - 0.5
    y = (C.BBOX["latMax"] - lat) / (C.BBOX["latMax"] - C.BBOX["latMin"]) * C.HEIGHT_H - 0.5
    x = min(C.HEIGHT_W - 1.0, max(0.0, x))
    y = min(C.HEIGHT_H - 1.0, max(0.0, y))
    x0, y0 = int(math.floor(x)), int(math.floor(y))
    x1, y1 = min(x0 + 1, C.HEIGHT_W - 1), min(y0 + 1, C.HEIGHT_H - 1)
    fx, fy = x - x0, y - y0
    return float(
        h[y0, x0] * (1 - fx) * (1 - fy)
        + h[y0, x1] * fx * (1 - fy)
        + h[y1, x0] * (1 - fx) * fy
        + h[y1, x1] * fx * fy
    )


def main() -> int:
    meta = json.loads((C.TERRAIN_DIR / "meta.json").read_text(encoding="utf-8"))
    terrain = json.loads((C.DATA_DIR / "terrain.json").read_text(encoding="utf-8"))
    peaks = json.loads((C.TERRAIN_DIR / "peaks.json").read_text(encoding="utf-8"))
    route = json.loads((C.DATA_DIR / "route-profile.json").read_text(encoding="utf-8"))

    # ---- heightmap ----
    blob = (C.TERRAIN_DIR / "heightmap.bin").read_bytes()
    check(len(blob) == C.HEIGHT_W * C.HEIGHT_H * 2, f"heightmap.bin size {len(blob)}")
    h = np.frombuffer(blob, dtype="<u2").reshape(C.HEIGHT_H, C.HEIGHT_W).astype(np.float64)
    check(int(h.min()) == meta["minElevation"] == terrain["minElevation"], "minElevation")
    check(int(h.max()) == meta["maxElevation"] == terrain["maxElevation"], "maxElevation")
    mi = np.unravel_index(int(np.argmax(h)), h.shape)
    check([int(mi[0]), int(mi[1])] == [meta["maxElevationLocation"]["row"], meta["maxElevationLocation"]["col"]],
          "maxElevationLocation row/col")
    check(1400 < h.max() < 1560, "heightmap max in plausible range")
    check(90 < h.min() < 200, "heightmap min in plausible range")
    # row 0 is north: northern mountain rim must be higher than the southern Tai'an plain.
    check(h[:64].mean() > h[-64:].mean() + 200, "row order: north rows higher than south rows")
    check(h[:, :].mean() > 300, "mean elevation")
    # pixel-level round trip through heightmap.png
    png = np.asarray(Image.open(C.TERRAIN_DIR / "heightmap.png"))
    check(png.shape == (C.HEIGHT_H, C.HEIGHT_W) and np.array_equal(png.astype(np.int32), h.astype(np.int32)),
          "heightmap.png equals heightmap.bin")

    # ---- bbox / tile ranges ----
    for k in ("latMin", "latMax", "lonMin", "lonMax"):
        check(abs(meta["bbox"][k] - C.BBOX[k]) < 1e-9, f"meta bbox {k}")
        check(abs(terrain["bbox"][k] - C.BBOX[k]) < 1e-9, f"terrain bbox {k}")
    check(C.BBOX["latMin"] <= C.REQUESTED_BBOX["latMin"] and C.BBOX["latMax"] >= C.REQUESTED_BBOX["latMax"],
          "bbox covers requested lat range")
    check(C.BBOX["lonMin"] <= C.REQUESTED_BBOX["lonMin"] and C.BBOX["lonMax"] >= C.REQUESTED_BBOX["lonMax"],
          "bbox covers requested lon range")
    check(meta["xRange"] == [3379, 3381] and meta["yRange"] == [1603, 1606], "elevation xRange/yRange")
    check(meta["satelliteTileRange"]["count"] == 36, "sat satellite tile count 36")
    check(meta["elevationTileRange"]["count"] == 12, "elev elevation tile count 12")
    check(terrain["width"] == meta["width"] == 512 and terrain["height"] == meta["height"] == 512, "512x512")
    check("sample" in meta and "bilinear" in meta["sample"] and "js" in meta["sample"], "sample formulas present")

    # ---- images ----
    sat = Image.open(C.MEDIA_DIR / "satellite.jpg")
    check(sat.size == (1536, 1536) and sat.format == "JPEG", f"satellite {sat.size} {sat.format}")
    check((C.MEDIA_DIR / "satellite.jpg").stat().st_size > 300_000, "satellite jpeg plausible size")
    relief = Image.open(C.TERRAIN_DIR / "shaded-relief.png")
    check(relief.size == (1024, 1174), f"shaded-relief {relief.size}")
    check((C.MEDIA_DIR / "route-profile.png").is_file(), "route-profile.png")
    check((C.MEDIA_DIR / "terrain-overview.png").is_file(), "terrain-overview.png")

    # ---- peaks ----
    check(len(peaks["peaks"]) == 14, "14 named peaks")
    check(len(peaks["demLocalMaxima"]) == 20, "20 DEM local maxima")
    for p in peaks["peaks"]:
        check(C.BBOX["latMin"] <= p["lat"] <= C.BBOX["latMax"] and C.BBOX["lonMin"] <= p["lon"] <= C.BBOX["lonMax"],
              f"peak {p['id']} inside bbox")
        got = round(bilinear(h, p["lat"], p["lon"]), 1)
        check(abs(got - p["demElevation"]) <= 0.11, f"peak {p['id']} dem {got} vs {p['demElevation']}")
        if p.get("referenceElevation") is not None:
            check(abs((p["demElevation"] - p["referenceElevation"]) - p["differenceM"]) < 0.11,
                  f"peak {p['id']} differenceM")
        check(p.get("confidence") in ("high", "medium", "low"), f"peak {p['id']} confidence")
        check(bool(p.get("coordinateSource")) and bool(p.get("confidenceBasis")), f"peak {p['id']} provenance")
    top = peaks["demLocalMaxima"][0]
    check(top["elevation"] == h.max() and top["row"] == int(mi[0]) and top["col"] == int(mi[1]),
          "top DEM local maximum == heightmap max cell")
    yh = next(p for p in peaks["peaks"] if p["id"] == "yuhuangding")
    check(yh["referenceElevation"] == 1532.7, "Yuhuangding reference 1532.7")
    check(abs(yh["demElevation"] - 1514.1) < 0.2, f"Yuhuangding DEM sample {yh['demElevation']}")
    for e in terrain["peaks"]:
        src = next(p for p in peaks["peaks"] if p["id"] == e["id"])
        check(abs(e["elevation"] - src["demElevation"]) < 0.01, f"terrain peaks entry {e['id']}")

    # ---- route profile ----
    pts = route["points"]
    check(len(pts) == 26, f"26 stops, got {len(pts)}")
    ids = [p["id"] for p in pts]
    check(len(set(ids)) == 26, "unique stop ids")
    d = [p["distanceKm"] for p in pts]
    check(d[0] == 0.0 and all(d[i] < d[i + 1] for i in range(len(d) - 1)), "cumulative distances strictly increasing")
    # recompute haversine chain
    cum = 0.0
    for i in range(1, len(pts)):
        cum += C.haversine_km(pts[i - 1]["lat"], pts[i - 1]["lon"], pts[i]["lat"], pts[i]["lon"])
        check(abs(cum - pts[i]["distanceKm"]) < 0.003, f"haversine cum {ids[i]}: {cum:.4f} vs {pts[i]['distanceKm']}")
    for p in pts:
        check(C.BBOX["latMin"] <= p["lat"] <= C.BBOX["latMax"] and C.BBOX["lonMin"] <= p["lon"] <= C.BBOX["lonMax"],
              f"stop {p['id']} inside bbox")
        got = round(bilinear(h, p["lat"], p["lon"]), 1)
        check(abs(got - p["demElevation"]) <= 0.11, f"stop {p['id']} dem {got} vs {p['demElevation']}")
    prof = route["profile"]
    check(prof[0]["distanceKm"] == 0.0, "profile starts at 0")
    check(abs(prof[-1]["distanceKm"] - round(route["summary"]["lengthKm"], 3)) <= 0.011, "profile ends at length")
    check(all(prof[i]["distanceKm"] < prof[i + 1]["distanceKm"] for i in range(len(prof) - 1)), "profile sorted")
    gaps = np.diff([p["distanceKm"] for p in prof])
    check(float(gaps.max()) <= 0.1001, f"profile max gap {gaps.max():.4f} km")
    for i, p in enumerate(prof):
        got = round(bilinear(h, p["lat"], p["lon"]), 1)
        check(abs(got - p["elevation"]) <= 0.11, f"profile[{i}] elevation {got} vs {p['elevation']}")
    e = np.array([p["elevation"] for p in prof])
    s = route["summary"]
    check(abs(s["minElevation"] - e.min()) < 0.01 and abs(s["maxElevation"] - e.max()) < 0.01, "summary min/max == profile")
    check(abs(s["ascentM"] - np.diff(e)[np.diff(e) > 0].sum()) < 0.51, "summary ascent recalculated")
    check(abs(s["descentM"] - (-np.diff(e)[np.diff(e) < 0].sum())) < 0.51, "summary descent recalculated")
    check(abs(s["lengthKm"] - pts[-1]["distanceKm"]) <= 0.011, "summary length == last stop distance")
    check(s["stopCount"] == 26 and s["profilePointCount"] == len(prof), "summary counts")
    check(max(p["demElevation"] for p in pts) <= s["maxElevation"] + 0.01, "summary max covers stops")
    check(terrain["routeSummary"]["ascentM"] == s["ascentM"], "terrain.json routeSummary ascent")
    check(terrain["routeSummary"]["lengthKm"] == s["lengthKm"], "terrain.json routeSummary length")

    # ---- stops.json provenance ----
    if (C.DATA_DIR / "stops.json").exists():
        stops = json.loads((C.DATA_DIR / "stops.json").read_text(encoding="utf-8"))
        stops = stops["stops"] if isinstance(stops, dict) and "stops" in stops else stops
        check(len(stops) == 26, "stops.json has 26 stops")
        ids2 = [x["id"] for x in sorted(stops, key=lambda x: x.get("order", 0))]
        check(ids2 == ids, "stops.json ids match route-profile ids in order")
        by = {x["id"]: x for x in stops}
        maxd = 0.0
        for p in pts:
            x = by[p["id"]]
            maxd = max(maxd, abs(float(x["lat"]) - p["lat"]), abs(float(x["lon"]) - p["lon"]))
        check(maxd < 1e-4, f"stops.json coords match route-profile (max delta {maxd})")
        rk_bad = [
            p["id"] for p in pts
            if (by[p["id"]].get("route_km") is not None
                and abs(float(by[p["id"]]["route_km"]) - p["distanceKm"]) > 0.011)
        ]
        check(not rk_bad, f"stops.json route_km matches route-profile distanceKm ({rk_bad})")
        print("stops.json present: ids/coords/route_km match route-profile")
    else:
        print("NOTE: data/stops.json absent at validation time; route-profile uses pre-release seed table.")

    print(f"{CHECKS} checks, {len(FAIL)} failures")
    if FAIL:
        for f in FAIL:
            print(" -", f)
        return 1
    print("ALL TERRAIN CHECKS PASSED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
