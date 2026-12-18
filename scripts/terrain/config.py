"""Shared paths, bbox and Web-Mercator helpers for the Taishan terrain pipeline."""
from __future__ import annotations

import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT / "data"
TERRAIN_DIR = DATA_DIR / "terrain"
MEDIA_DIR = ROOT / "media" / "terrain"
CACHE_DIR = Path(__file__).resolve().parent / "cache"

Z_ELEV = 12
Z_SAT = 13

# Search window quoted in the brief ("约 lat 36.14-36.34, lon 116.99-117.23").
# It is expanded outward to the z=13 tile grid (6 columns x 7 rows = 42 tiles,
# 1536x1792 px). The z=12 elevation tiles (3x4=12) are then cropped to the
# exact same rectangle, so heightmap and satellite share one bbox.
REQUESTED_BBOX = {"latMin": 36.14, "latMax": 36.34, "lonMin": 116.99, "lonMax": 117.23}

HEIGHT_W = 512
HEIGHT_H = 512


def _lon_to_tile_x(lon: float, z: int) -> float:
    return (lon + 180.0) / 360.0 * (2 ** z)


def _lat_to_tile_y(lat: float, z: int) -> float:
    lat_r = math.radians(lat)
    return (1.0 - math.asinh(math.tan(lat_r)) / math.pi) / 2.0 * (2 ** z)


def tile_x_to_lon(x: float, z: int) -> float:
    return x / (2 ** z) * 360.0 - 180.0


def tile_y_to_lat(y: float, z: int) -> float:
    return math.degrees(math.atan(math.sinh(math.pi * (1.0 - 2.0 * y / (2 ** z)))))


def tile_range_for_bbox(bbox: dict, z: int) -> tuple[int, int, int, int]:
    """Inclusive (x0, x1, y0, y1) XYZ tiles that cover bbox."""
    x0 = math.floor(_lon_to_tile_x(bbox["lonMin"], z) + 1e-9)
    x1 = math.ceil(_lon_to_tile_x(bbox["lonMax"], z) - 1e-9) - 1
    y0 = math.floor(_lat_to_tile_y(bbox["latMax"], z) + 1e-9)
    y1 = math.ceil(_lat_to_tile_y(bbox["latMin"], z) - 1e-9) - 1
    return x0, x1, y0, y1


# z=13 satellite tile range for the requested window: x 6758..6763, y 3207..3213.
SAT_X0, SAT_X1, SAT_Y0, SAT_Y1 = tile_range_for_bbox(REQUESTED_BBOX, Z_SAT)

# Final raster bbox = exact outer edges of those z=13 tiles. The requested
# window is fully contained: lat 36.14..36.34 inside 36.1024..36.3505,
# lon 116.99..117.23 inside 116.9824..117.2461.
BBOX = {
    "latMin": round(tile_y_to_lat(SAT_Y1 + 1, Z_SAT), 8),
    "latMax": round(tile_y_to_lat(SAT_Y0, Z_SAT), 8),
    "lonMin": round(tile_x_to_lon(SAT_X0, Z_SAT), 8),
    "lonMax": round(tile_x_to_lon(SAT_X1 + 1, Z_SAT), 8),
}

# z=12 elevation tiles covering BBOX (3 columns x 4 rows = 12 tiles).
ELEV_X0, ELEV_X1, ELEV_Y0, ELEV_Y1 = tile_range_for_bbox(BBOX, Z_ELEV)

ELEV_TILE_COLS = ELEV_X1 - ELEV_X0 + 1
ELEV_TILE_ROWS = ELEV_Y1 - ELEV_Y0 + 1
SAT_TILE_COLS = SAT_X1 - SAT_X0 + 1
SAT_TILE_ROWS = SAT_Y1 - SAT_Y0 + 1

# z=12 mosaic is 768x1024; crop it to BBOX (pixel rows 128..1024 -> 768x896).
ELEV_CROP_X0 = round((_lon_to_tile_x(BBOX["lonMin"], Z_ELEV) - ELEV_X0) * 256)
ELEV_CROP_X1 = round((_lon_to_tile_x(BBOX["lonMax"], Z_ELEV) - ELEV_X0) * 256)
ELEV_CROP_Y0 = round((_lat_to_tile_y(BBOX["latMax"], Z_ELEV) - ELEV_Y0) * 256)
ELEV_CROP_Y1 = round((_lat_to_tile_y(BBOX["latMin"], Z_ELEV) - ELEV_Y0) * 256)
ELEV_RAW_W = ELEV_CROP_X1 - ELEV_CROP_X0
ELEV_RAW_H = ELEV_CROP_Y1 - ELEV_CROP_Y0

# Web Mercator ground resolution at the bbox centre (metres per degree).
LAT_CENTER = (BBOX["latMin"] + BBOX["latMax"]) / 2.0
LON_CENTER = (BBOX["lonMin"] + BBOX["lonMax"]) / 2.0
M_PER_DEG_LAT = 111132.92 - 559.82 * math.cos(2 * math.radians(LAT_CENTER)) \
    + 1.175 * math.cos(4 * math.radians(LAT_CENTER))
M_PER_DEG_LON = 111412.84 * math.cos(math.radians(LAT_CENTER)) \
    - 93.5 * math.cos(3 * math.radians(LAT_CENTER))


def tile_url(kind: str, z: int, x: int, y: int) -> str:
    if kind == "elev":
        return f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
    if kind == "sat":
        return (
            "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/"
            f"MapServer/tile/{z}/{y}/{x}"
        )
    raise ValueError(f"unknown tile kind: {kind}")


def tile_cache_path(kind: str, z: int, x: int, y: int) -> Path:
    ext = "png" if kind == "elev" else "jpg"
    return CACHE_DIR / kind / str(z) / f"{x}_{y}.{ext}"


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in kilometres (mean Earth radius 6371.0088 km)."""
    r = 6371.0088
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def lonlat_to_index(lat: float, lon: float, bbox: dict | None = None,
                    width: int = HEIGHT_W, height: int = HEIGHT_H) -> tuple[float, float]:
    """Continuous (col, row) index of a WGS84 coordinate in the height grid.

    Pixel-centre convention: (0, 0) is the centre of the north-west pixel.
    Returns unbounded floats; callers clamp/interpolate.
    """
    b = bbox or BBOX
    u = (lon - b["lonMin"]) / (b["lonMax"] - b["lonMin"])
    v = (b["latMax"] - lat) / (b["latMax"] - b["latMin"])
    return u * width - 0.5, v * height - 0.5


def index_to_lonlat(col: float, row: float, bbox: dict | None = None,
                    width: int = HEIGHT_W, height: int = HEIGHT_H) -> tuple[float, float]:
    b = bbox or BBOX
    lon = b["lonMin"] + (col + 0.5) / width * (b["lonMax"] - b["lonMin"])
    lat = b["latMax"] - (row + 0.5) / height * (b["latMax"] - b["latMin"])
    return lat, lon


if __name__ == "__main__":
    print("requested bbox:", REQUESTED_BBOX)
    print("sat  tiles: x", SAT_X0, "..", SAT_X1, " y", SAT_Y0, "..", SAT_Y1,
          f"({SAT_TILE_COLS}x{SAT_TILE_ROWS}={SAT_TILE_COLS * SAT_TILE_ROWS})")
    print("elev tiles: x", ELEV_X0, "..", ELEV_X1, " y", ELEV_Y0, "..", ELEV_Y1,
          f"({ELEV_TILE_COLS}x{ELEV_TILE_ROWS}={ELEV_TILE_COLS * ELEV_TILE_ROWS})")
    print("snapped bbox:", BBOX)
    print("bbox spans deg:", round(BBOX["latMax"] - BBOX["latMin"], 6),
          round(BBOX["lonMax"] - BBOX["lonMin"], 6))
    print("elev crop px:", (ELEV_CROP_X0, ELEV_CROP_X1, ELEV_CROP_Y0, ELEV_CROP_Y1),
          f"-> {ELEV_RAW_W}x{ELEV_RAW_H}")
    print("heightmap pixel m:", round((BBOX["lonMax"] - BBOX["lonMin"]) * M_PER_DEG_LON / HEIGHT_W, 2),
          round((BBOX["latMax"] - BBOX["latMin"]) * M_PER_DEG_LAT / HEIGHT_H, 2))
    print("raw z12 pixel m:", round((BBOX["lonMax"] - BBOX["lonMin"]) * M_PER_DEG_LON / ELEV_RAW_W, 2),
          round((BBOX["latMax"] - BBOX["latMin"]) * M_PER_DEG_LAT / ELEV_RAW_H, 2))
