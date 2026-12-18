#!/usr/bin/env python3
"""Derive named-peak DEM samples and unnamed DEM local maxima for Taishan.

Reads  data/terrain/heightmap.bin + data/terrain/meta.json
       scripts/terrain/peaks_reference.json (curated names, coords, published heights)
Writes data/terrain/peaks.json and adds a compact 'peaks' block to data/terrain.json.
"""
from __future__ import annotations

import json
import math
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C

NOW = datetime.now(timezone.utc).isoformat(timespec="seconds")


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    return C.haversine_km(lat1, lon1, lat2, lon2) * 1000.0


def load_heightmap() -> np.ndarray:
    raw = (C.TERRAIN_DIR / "heightmap.bin").read_bytes()
    arr = np.frombuffer(raw, dtype="<u2")
    assert arr.size == C.HEIGHT_W * C.HEIGHT_H, arr.size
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


def cell_lonlat(row: int, col: int) -> tuple[float, float]:
    lat = C.BBOX["latMax"] - (row + 0.5) / C.HEIGHT_H * (C.BBOX["latMax"] - C.BBOX["latMin"])
    lon = C.BBOX["lonMin"] + (col + 0.5) / C.HEIGHT_W * (C.BBOX["lonMax"] - C.BBOX["lonMin"])
    return round(lat, 6), round(lon, 6)


def nearby_max(h: np.ndarray, lat: float, lon: float, radius_px: int = 4) -> dict:
    """Highest heightmap cell within +/-radius_px of the sampled location."""
    x = (lon - C.BBOX["lonMin"]) / (C.BBOX["lonMax"] - C.BBOX["lonMin"]) * C.HEIGHT_W - 0.5
    y = (C.BBOX["latMax"] - lat) / (C.BBOX["latMax"] - C.BBOX["latMin"]) * C.HEIGHT_H - 0.5
    cx, cy = int(round(x)), int(round(y))
    r0, r1 = max(0, cy - radius_px), min(C.HEIGHT_H, cy + radius_px + 1)
    c0, c1 = max(0, cx - radius_px), min(C.HEIGHT_W, cx + radius_px + 1)
    sub = h[r0:r1, c0:c1]
    iy, ix = np.unravel_index(int(np.argmax(sub)), sub.shape)
    row, col = r0 + int(iy), c0 + int(ix)
    plat, plon = cell_lonlat(row, col)
    return {
        "elevation": round(float(sub[iy, ix]), 1),
        "lat": plat, "lon": plon,
        "distanceM": round(haversine_m(lat, lon, plat, plon), 1),
    }


def detect_local_maxima(h: np.ndarray, limit: int = 20) -> list[dict]:
    """5x5-neighbourhood local maxima, de-duplicated, with isolation & local relief."""
    pad = np.pad(h, 2, mode="edge")
    win = np.lib.stride_tricks.sliding_window_view(pad, (5, 5)).reshape(C.HEIGHT_H, C.HEIGHT_W, 25)
    is_max = (h == win.max(axis=2)) & (h > 400)
    ys, xs = np.where(is_max)
    vals = h[ys, xs]
    order = np.argsort(vals)[::-1]
    px_m_x = (C.BBOX["lonMax"] - C.BBOX["lonMin"]) * C.M_PER_DEG_LON / C.HEIGHT_W
    px_m_y = (C.BBOX["latMax"] - C.BBOX["latMin"]) * C.M_PER_DEG_LAT / C.HEIGHT_H

    picked: list[tuple[int, int, float]] = []
    for k in order:
        y, x = int(ys[k]), int(xs[k])
        if any((x - px) ** 2 + (y - py) ** 2 <= 16 for py, px, _ in picked):  # >4 px apart
            continue
        picked.append((y, x, float(vals[k])))
        if len(picked) >= limit:
            break

    # Isolation: distance to the nearest strictly higher cell (Euclidean metres).
    all_y, all_x = np.indices((C.HEIGHT_H, C.HEIGHT_W))
    out = []
    for y, x, v in picked:
        higher = h > v
        if higher.any():
            hy, hx = np.where(higher)
            d2 = ((hx - x) * px_m_x) ** 2 + ((hy - y) * px_m_y) ** 2
            iso = float(math.sqrt(float(d2.min()))) / 1000.0
        else:
            iso = round(max(C.HEIGHT_W * px_m_x, C.HEIGHT_H * px_m_y) / 1000.0, 2)
        r0, r1 = max(0, y - 10), min(C.HEIGHT_H, y + 11)
        c0, c1 = max(0, x - 10), min(C.HEIGHT_W, x + 11)
        relief = float(v - h[r0:r1, c0:c1].min())
        lat, lon = cell_lonlat(y, x)
        out.append({
            "rank": len(out) + 1,
            "elevation": round(v, 1),
            "lat": lat, "lon": lon,
            "row": y, "col": x,
            "isolationKm": round(iso, 2),
            "localReliefM": round(relief, 0),
        })
    return out


def main() -> int:
    h = load_heightmap()
    meta = json.loads((C.TERRAIN_DIR / "meta.json").read_text(encoding="utf-8"))
    refs = json.loads((Path(__file__).resolve().parent / "peaks_reference.json").read_text(encoding="utf-8"))

    peaks = []
    for r in refs:
        dem = sample_bilinear(h, r["lat"], r["lon"])
        ref = r.get("referenceElevation")
        nm = nearby_max(h, r["lat"], r["lon"], radius_px=4)
        p = dict(r)
        p["elevation"] = round(dem, 1)
        p["demElevation"] = round(dem, 1)
        p["demElevationRounded"] = int(round(dem))
        p["differenceM"] = round(dem - ref, 1) if ref is not None else None
        p["nearbyDemMax"] = nm
        peaks.append(p)

    maxima = detect_local_maxima(h, limit=20)
    for m in maxima:
        best = None
        for p in peaks:
            d = haversine_m(m["lat"], m["lon"], p["lat"], p["lon"])
            if best is None or d < best[1]:
                best = (p["id"], d)
        if best and best[1] <= 400:
            m["nearestNamedPeak"] = best[0]
            m["nearestNamedDistanceM"] = round(best[1], 1)
        else:
            m["nearestNamedPeak"] = None
            m["nearestNamedDistanceM"] = round(best[1], 1) if best else None
        m["note"] = "DEM-only local maximum; unnamed unless matched within 400 m of a named peak."

    max_row, max_col = np.unravel_index(int(np.argmax(h)), h.shape)
    max_lat, max_lon = cell_lonlat(int(max_row), int(max_col))
    yh = next(p for p in peaks if p["id"] == "yuhuangding")
    rg = next(p for p in peaks if p["id"] == "riguanfeng")

    summit_check = {
        "highestDemCell": {
            "elevation": int(h.max()), "lat": max_lat, "lon": max_lon,
            "row": int(max_row), "col": int(max_col),
            "nearestNamedPeak": "riguanfeng",
            "distanceToRiguangfengM": round(haversine_m(max_lat, max_lon, rg["lat"], rg["lon"]), 1),
            "distanceToYuhuangdingM": round(haversine_m(max_lat, max_lon, yh["lat"], yh["lon"]), 1),
        },
        "yuhuangdingDemSample": yh["elevation"],
        "yuhuangdingReference": 1532.7,
        "yuhuangdingDemOffsetM": round(yh["elevation"] - 1532.7, 1),
        "yuhuangdingNearbyDemMax": yh["nearbyDemMax"]["elevation"],
        "yuhuangdingNearbyDemMaxOffsetM": round(yh["nearbyDemMax"]["elevation"] - 1532.7, 1),
        "demGlobalMaxOffsetM": round(int(h.max()) - 1532.7, 1),
        "conclusion": (
            "DEM 最高格点 1521 m 位于日观峰附近 (36.25604,117.10576)，而玉皇顶点采样 1514.1 m、"
            "其 4 px 邻域最高 1520 m。较国家测绘局 1532.7 m 低 12-19 m（约 0.8-1.2%）。"
            "30 m SRTM 对窄峰顶做平滑 + 46 m 面积平均重采样是主因；"
            "日观峰在 DEM 中略高于玉皇顶属分辨率不足造成的排序伪影，"
            "不应据此改写‘玉皇顶为最高峰’的事实。"
        ),
        "adjustmentSuggestion": (
            "展示时海拔以 referenceElevation（玉皇顶 1532.7 m）为准；若必须与 DEM 剖面对齐，"
            "可给整幅 DEM 加一个 +12~15 m 的常数偏移，或仅对玉皇顶/日观峰峰顶做 clamped 校准；"
            "不要做非均匀拉伸（会破坏中天门-南天门之间的相对高差）。"
        ),
    }

    out = {
        "generatedAt": NOW,
        "title": "泰山主要峰/高点：DEM 采样与资料对照",
        "elevationUnit": "m",
        "source": {
            "dem": "data/terrain/heightmap.bin (512x512 uint16 LE; ~46 m; area-mean of z=12 AWS Terrain Tiles / SRTM)",
            "sampling": "bilinear at the named coordinate, pixel-centre convention; see data/terrain/meta.json -> sample.bilinear",
            "namesAndCoordinates": "OSM Overpass nodes (natural=peak) for extra summits; stops.json/stops-researcher coords for the four route landmarks; gazetteer values from 山东省情网/泰安市情 (shandong-chorography.org), 百度百科, 中国气象局",
        },
        "confidenceScale": {
            "high": "坐标有 OSM 节点/景区坐标支持，且高程有权威资料；DEM 偏差在 SRTM 噪声可解释范围内",
            "medium": "坐标有 OSM/公开资料支持，但无权威高程或资料存在冲突",
            "low": "坐标或高程存在明显不确定性，仅作参考",
        },
        "caveats": [
            "DEM 源为 30 m SRTM（z=12 Terrarium），重采样到约 46 m 的 512x512 面积平均栅格；峰顶被平滑，普遍偏低 10-30 m。",
            "峰顶的 DEM 采样 = 坐标处双线性值；nearbyDemMax = 坐标 ±4 px（约 ±185 m）内最高格点。",
            "坐标误差 ±1 像素 ≈ 46 m 就会带来数米至十余米高程差；不要在 DEM 上做亚像素峰顶高程比较。",
            "referenceElevation 是资料值，不是本 DEM 的测量结果；两者之差 differenceM 用于说明误差量级。",
            "名称为人工整理（OSM + 方志/百科）；未命名的 DEM 局部最高点仅来自算法检测。",
        ],
        "peaks": peaks,
        "demLocalMaxima": maxima,
        "summitCheck": summit_check,
    }
    (C.TERRAIN_DIR / "peaks.json").write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    terrain_path = C.DATA_DIR / "terrain.json"
    terrain = json.loads(terrain_path.read_text(encoding="utf-8"))
    terrain["peaks"] = [
        {
            "id": p["id"], "name": p["name"], "kind": p["kind"],
            "lat": p["lat"], "lon": p["lon"],
            "elevation": p["elevation"], "referenceElevation": p["referenceElevation"],
            "confidence": p["confidence"],
        }
        for p in peaks
    ]
    terrain["highestDemPoint"] = summit_check["highestDemCell"]
    terrain["summitCheck"] = {
        "yuhuangdingReference": summit_check["yuhuangdingReference"],
        "yuhuangdingDemSample": summit_check["yuhuangdingDemSample"],
        "yuhuangdingDemOffsetM": summit_check["yuhuangdingDemOffsetM"],
    }
    terrain["peaksFile"] = "data/terrain/peaks.json"
    terrain_path.write_text(json.dumps(terrain, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print("named peaks:", len(peaks), "| local maxima:", len(maxima))
    for p in peaks:
        print(f"  {p['name']:6s} {p['lat']:.5f},{p['lon']:.5f} dem={p['elevation']:7.1f} "
              f"ref={p['referenceElevation']} nearMax={p['nearbyDemMax']['elevation']} "
              f"conf={p['confidence']}")
    print(json.dumps(summit_check, ensure_ascii=False, indent=2)[:1200])
    print("TOP DEM MAXIMA:")
    for m in maxima[:10]:
        print(" ", m["rank"], m["elevation"], m["lat"], m["lon"], "iso", m["isolationKm"],
              "relief", m["localReliefM"], "near", m["nearestNamedPeak"], m["nearestNamedDistanceM"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
