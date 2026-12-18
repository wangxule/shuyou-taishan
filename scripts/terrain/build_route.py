#!/usr/bin/env python3
"""Build data/route-profile.json: per-stop DEM elevations, cumulative haversine
distances and a 100 m-interpolated elevation profile for the Hongmen route.

Stop order/coordinates come from data/stops.json when it exists (sorted by its
'order' field; ids are slugs), otherwise from scripts/terrain/route_seed.json
(the pre-release stop table supplied by stops-researcher, with OSM coordinates
for the four stops that were still missing).

Run:
  python scripts/terrain/build_route.py
  python scripts/terrain/build_route.py --source seed   # force the seed table
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C

NOW = datetime.now(timezone.utc).isoformat(timespec="seconds")
STOPS_PATH = C.DATA_DIR / "stops.json"
SEED_PATH = Path(__file__).resolve().parent / "route_seed.json"
OUT_PATH = C.DATA_DIR / "route-profile.json"


def load_heightmap() -> np.ndarray:
    arr = np.frombuffer((C.TERRAIN_DIR / "heightmap.bin").read_bytes(), dtype="<u2")
    assert arr.size == C.HEIGHT_W * C.HEIGHT_H
    return arr.reshape(C.HEIGHT_H, C.HEIGHT_W).astype(np.float64)


def sample_bilinear(h: np.ndarray, lat: float, lon: float) -> float:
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


def load_stops(force_seed: bool) -> tuple[list[dict], str]:
    if not force_seed and STOPS_PATH.exists():
        raw = json.loads(STOPS_PATH.read_text(encoding="utf-8"))
        stops = raw["stops"] if isinstance(raw, dict) and "stops" in raw else raw
        if isinstance(stops, dict):
            stops = list(stops.values())
        if isinstance(stops, list) and stops:
            for i, s in enumerate(stops):
                if "order" not in s:
                    s["order"] = i + 1
            stops.sort(key=lambda s: (s.get("order", 10 ** 6), str(s.get("id", ""))))
            return stops, "data/stops.json"
    seed = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    seed.sort(key=lambda s: s["order"])
    return seed, "scripts/terrain/route_seed.json (pre-release stop table; data/stops.json absent at build time)"


def stop_altitude(s: dict):
    for key in ("altitude_m", "altitude", "elevation_m", "elevation"):
        v = s.get(key)
        if isinstance(v, (int, float)):
            return float(v)
    return None


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--source", choices=["auto", "seed"], default="auto")
    args = ap.parse_args()

    h = load_heightmap()
    stops, source_name = load_stops(args.source == "seed")
    assert len(stops) >= 2, "need at least two stops"

    for s in stops:
        assert isinstance(s.get("lat"), (int, float)) and isinstance(s.get("lon"), (int, float)), s
        assert C.BBOX["latMin"] <= s["lat"] <= C.BBOX["latMax"], (s["id"], s["lat"])
        assert C.BBOX["lonMin"] <= s["lon"] <= C.BBOX["lonMax"], (s["id"], s["lon"])

    # Cumulative haversine distance along the stop chain.
    cum = [0.0]
    for a, b in zip(stops[:-1], stops[1:]):
        cum.append(cum[-1] + C.haversine_km(a["lat"], a["lon"], b["lat"], b["lon"]))
    total = cum[-1]

    def point_at(s_km: float) -> tuple[float, float]:
        if s_km <= 0:
            return stops[0]["lat"], stops[0]["lon"]
        if s_km >= total:
            return stops[-1]["lat"], stops[-1]["lon"]
        for i in range(len(stops) - 1):
            if cum[i] <= s_km <= cum[i + 1]:
                span = cum[i + 1] - cum[i]
                f = 0.0 if span <= 0 else (s_km - cum[i]) / span
                return (
                    stops[i]["lat"] + (stops[i + 1]["lat"] - stops[i]["lat"]) * f,
                    stops[i]["lon"] + (stops[i + 1]["lon"] - stops[i]["lon"]) * f,
                )
        return stops[-1]["lat"], stops[-1]["lon"]

    # 100 m profile grid plus every stop distance, so the exact stop samples
    # (e.g. the Yuhuangding high point) are part of the profile and summary.
    step_km = 0.1
    n_full = int(math.floor(total / step_km + 1e-9))
    distances = {round(i * step_km, 4) for i in range(n_full + 1)}
    distances |= {round(c, 4) for c in cum}
    distances.add(round(total, 4))
    distances = sorted(distances)
    profile = []
    for s_km in distances:
        lat, lon = point_at(s_km)
        profile.append({
            "distanceKm": round(s_km, 3),
            "lat": round(lat, 6),
            "lon": round(lon, 6),
            "elevation": round(sample_bilinear(h, lat, lon), 1),
        })
    # Sanity: profile ends exactly at the last stop.
    assert abs(profile[-1]["distanceKm"] - round(total, 3)) <= 0.001

    e = np.array([p["elevation"] for p in profile], dtype=float)
    diffs = np.diff(e)
    ascent_raw = float(diffs[diffs > 0].sum())
    descent_raw = float(-diffs[diffs < 0].sum())
    # A second, noise-tolerant figure: ignore |delta| < 2 m (DEM noise floor).
    ascent_thr = float(diffs[diffs >= 2.0].sum())
    descent_thr = float(-diffs[diffs <= -2.0].sum())

    points = []
    for i, s in enumerate(stops):
        dem = sample_bilinear(h, s["lat"], s["lon"])
        alt = stop_altitude(s)
        p = {
            "id": s["id"],
            "name": s.get("name", s["id"]),
            "order": int(s.get("order", i + 1)),
            "lat": round(float(s["lat"]), 6),
            "lon": round(float(s["lon"]), 6),
            "demElevation": round(dem, 1),
            "altitude_m": alt,
            "distanceKm": round(cum[i], 3),
        }
        if alt is not None:
            p["demMinusAltitudeM"] = round(dem - alt, 1)
        if s.get("coordinateSource"):
            p["coordinateSource"] = s["coordinateSource"]
        points.append(p)

    max_idx = int(np.argmax(e)); min_idx = int(np.argmin(e))
    summary = {
        "lengthKm": round(total, 2),
        "minElevation": round(float(e.min()), 1),
        "maxElevation": round(float(e.max()), 1),
        "ascentM": round(ascent_raw, 0),
        "descentM": round(descent_raw, 0),
        "ascentMThreshold2m": round(ascent_thr, 0),
        "descentMThreshold2m": round(descent_thr, 0),
        "startElevation": profile[0]["elevation"],
        "endElevation": profile[-1]["elevation"],
        "stopCount": len(points),
        "profileStepM": 100,
        "profileSampling": "100 m grid plus every stop distance (sorted union); positions linearly interpolated along stop-to-stop chords",
        "profilePointCount": len(profile),
        "minElevationPoint": {"distanceKm": profile[min_idx]["distanceKm"],
                              "lat": profile[min_idx]["lat"], "lon": profile[min_idx]["lon"]},
        "maxElevationPoint": {"distanceKm": profile[max_idx]["distanceKm"],
                              "lat": profile[max_idx]["lat"], "lon": profile[max_idx]["lon"]},
        "ascentMethod": (
            "sum of positive elevation differences between consecutive 100 m profile samples "
            "(raw bilinear DEM; no smoothing). ascentMThreshold2m ignores |delta|<2 m as a "
            "DEM noise sensitivity check."
        ),
    }

    out = {
        "generatedAt": NOW,
        "title": "泰山红门—玉皇顶（—日观峰）路线高程剖面",
        "source": {
            "stops": source_name,
            "dem": "data/terrain/heightmap.bin (512x512 uint16 LE, ~46 m, area-mean of z=12 AWS Terrain Tiles / SRTM)",
            "sampling": "bilinear at lat/lon (formula in data/terrain/meta.json -> sample.bilinear)",
            "distance": "haversine, mean Earth radius 6371.0088 km, summed between consecutive stops; profile positions linearly interpolated along each stop-to-stop chord",
        },
        "coordinateReferenceSystem": "WGS84 (EPSG:4326)",
        "bbox": C.BBOX,
        "points": points,
        "profile": profile,
        "summary": summary,
        "notes": [
            "points[].distanceKm is cumulative along the straight-line stop chain, not the paved trail centreline; true walking distance is larger (the official 红门→玉皇顶 trail is usually quoted as 8.5-9.5 km / 7000+ steps).",
            "points[].demElevation is the bilinear DEM sample at the stop coordinate; altitude_m is the published/gazetteer value from stops data (not measured here).",
            "Profile elevation uses the DEM only; it is ~10-20 m lower than official summit heights because the 30 m SRTM is area-averaged to 46 m.",
            "profile is sampled every 100 m plus at every stop distance, so summary min/max match the stop DEM extremes; ascentM/descentM sum the deltas over that ordered sample set. The 2 m-threshold variants are provided for noise sensitivity. Do not interpret them as GPS-measured climbing.",
            "Coordinate provenance: see points[].coordinateSource and research/terrain.md. If data/stops.json was absent, this file uses the pre-release stops table; re-run scripts/terrain/build_route.py to refresh from stops.json.",
        ],
    }
    OUT_PATH.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Add a light route summary to data/terrain.json for front-end convenience.
    terrain_path = C.DATA_DIR / "terrain.json"
    terrain = json.loads(terrain_path.read_text(encoding="utf-8"))
    terrain["routeSummary"] = {
        "file": "data/route-profile.json",
        "lengthKm": summary["lengthKm"],
        "minElevation": summary["minElevation"],
        "maxElevation": summary["maxElevation"],
        "ascentM": summary["ascentM"],
        "descentM": summary["descentM"],
        "stopCount": summary["stopCount"],
        "profileStepM": 100,
        "stopsSource": source_name,
    }
    terrain["routeProfileFile"] = "data/route-profile.json"
    terrain_path.write_text(json.dumps(terrain, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print("stops source:", source_name)
    print(f"{'#':>2} {'id':15s} {'name':8s} {'dem':>7s} {'alt':>6s} {'distKm':>7s}")
    for p in points:
        print(f"{p['order']:2d} {p['id']:15s} {p['name']:8s} {p['demElevation']:7.1f} "
              f"{str(p['altitude_m']):>6s} {p['distanceKm']:7.2f}")
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
