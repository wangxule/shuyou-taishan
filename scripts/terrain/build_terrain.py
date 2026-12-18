#!/usr/bin/env python3
"""Build the Taishan DEM rasters, satellite mosaic and shaded relief.

Inputs (cached by fetch_tiles.py):
  scripts/terrain/cache/elev/12/{x}_{y}.png   AWS Mapzen Terrarium tiles (z=12, 3x4=12)
  scripts/terrain/cache/sat/13/{x}_{y}.jpg    Esri World Imagery tiles (z=13, 6x6=36)

Outputs:
  data/terrain/heightmap.bin      512x512 little-endian uint16, metres,
                                  row 0 = north, col 0 = west
  data/terrain/heightmap.png      16-bit greyscale copy of the same raster
  data/terrain/meta.json          bbox, sampling formulas, projection notes
  data/terrain.json               front-end summary (metadata + peaks/summary)
  media/terrain/satellite.jpg     1536x1536 mosaic, JPEG quality 90
  data/terrain/shaded-relief.png  hillshade + hypsometric tint preview
"""
from __future__ import annotations

import json
import math
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C

NOW = datetime.now(timezone.utc).isoformat(timespec="seconds")
FONT_CJK = r"C:\Windows\Fonts\msyh.ttc"


def load_elev_mosaic() -> np.ndarray:
    """Decode Terrarium RGB -> float metres. Row 0 is north, col 0 west."""
    mos = np.zeros((C.ELEV_TILE_ROWS * 256, C.ELEV_TILE_COLS * 256, 3), dtype=np.float64)
    for yi in range(C.ELEV_TILE_ROWS):
        for xi in range(C.ELEV_TILE_COLS):
            x = C.ELEV_X0 + xi
            y = C.ELEV_Y0 + yi
            path = C.tile_cache_path("elev", C.Z_ELEV, x, y)
            with Image.open(path) as im:
                rgb = np.asarray(im.convert("RGB"), dtype=np.float64)
            mos[yi * 256:(yi + 1) * 256, xi * 256:(xi + 1) * 256, :] = rgb
    elev = mos[:, :, 0] * 256.0 + mos[:, :, 1] + mos[:, :, 2] / 256.0 - 32768.0
    return elev


def load_sat_mosaic() -> np.ndarray:
    mos = np.zeros((C.SAT_TILE_ROWS * 256, C.SAT_TILE_COLS * 256, 3), dtype=np.uint8)
    for yi in range(C.SAT_TILE_ROWS):
        for xi in range(C.SAT_TILE_COLS):
            x = C.SAT_X0 + xi
            y = C.SAT_Y0 + yi
            path = C.tile_cache_path("sat", C.Z_SAT, x, y)
            with Image.open(path) as im:
                rgb = np.asarray(im.convert("RGB"), dtype=np.uint8)
            mos[yi * 256:(yi + 1) * 256, xi * 256:(xi + 1) * 256, :] = rgb
    return mos


def bilinear(arr: np.ndarray, x: np.ndarray, y: np.ndarray) -> np.ndarray:
    """Bilinear sample at continuous (col,row) indices, pixel-centre convention."""
    h, w = arr.shape
    x = np.clip(x, 0.0, w - 1.0)
    y = np.clip(y, 0.0, h - 1.0)
    x0 = np.floor(x).astype(np.int32)
    y0 = np.floor(y).astype(np.int32)
    x1 = np.minimum(x0 + 1, w - 1)
    y1 = np.minimum(y0 + 1, h - 1)
    fx = x - x0
    fy = y - y0
    return (
        arr[y0, x0] * (1 - fx) * (1 - fy)
        + arr[y0, x1] * fx * (1 - fy)
        + arr[y1, x0] * (1 - fx) * fy
        + arr[y1, x1] * fx * fy
    )


def resample_to_lonlat(raw: np.ndarray, out_w: int, out_h: int, ss: int = 3) -> np.ndarray:
    """Area-mean resample the Mercator elevation crop to an equirectangular grid.

    Each target cell is sampled at ss x ss points (uniform in lon/lat), each
    mapped through the Web-Mercator row coordinate into the z=12 mosaic and
    bilinearly sampled. This both un-projects the Mercator rows and low-pass
    filters the 30 m source to the ~46 m target pixel.
    """
    b = C.BBOX
    merc_top = math.asinh(math.tan(math.radians(b["latMax"])))
    merc_bot = math.asinh(math.tan(math.radians(b["latMin"])))
    offs = (np.arange(ss) + 0.5) / ss
    lons = b["lonMin"] + (np.arange(out_w)[:, None] + offs[None, :]).reshape(-1) / out_w * (
        b["lonMax"] - b["lonMin"]
    )
    lats = b["latMax"] - (np.arange(out_h)[:, None] + offs[None, :]).reshape(-1) / out_h * (
        b["latMax"] - b["latMin"]
    )
    xs = (lons - b["lonMin"]) / (b["lonMax"] - b["lonMin"]) * raw.shape[1] - 0.5
    merc_lat = np.arcsinh(np.tan(np.radians(lats)))
    ys = (merc_top - merc_lat) / (merc_top - merc_bot) * raw.shape[0] - 0.5
    XX, YY = np.meshgrid(xs, ys)
    sampled = bilinear(raw, XX, YY)
    out = sampled.reshape(out_h, ss, out_w, ss).mean(axis=(1, 3))
    return out


def hillshade(dem: np.ndarray, px_x: float, px_y: float, azimuth: float = 315.0,
              altitude: float = 45.0) -> np.ndarray:
    d_row, d_col = np.gradient(dem, px_y, px_x)  # d/d(south), d/d(east)
    d_north = -d_row
    slope = np.arctan(np.hypot(d_col, d_north))
    aspect = np.arctan2(d_col, d_north)
    az, alt = math.radians(azimuth), math.radians(altitude)
    hs = math.sin(alt) * np.cos(slope) + math.cos(alt) * np.sin(slope) * np.cos(az - aspect)
    return np.clip(hs, 0.0, 1.0)


def hypsometric(t: np.ndarray) -> np.ndarray:
    """Hypsometric colour ramp, t in [0,1] -> float RGB 0..255."""
    stops = [
        (0.00, (54, 96, 62)),
        (0.12, (89, 125, 74)),
        (0.28, (137, 148, 86)),
        (0.42, (170, 146, 96)),
        (0.56, (168, 123, 82)),
        (0.70, (158, 115, 84)),
        (0.82, (177, 152, 124)),
        (0.92, (207, 192, 170)),
        (1.00, (245, 242, 234)),
    ]
    out = np.zeros(t.shape + (3,), dtype=np.float64)
    for (t0, c0), (t1, c1) in zip(stops[:-1], stops[1:]):
        m = (t >= t0) & (t <= t1)
        f = (t[m] - t0) / max(t1 - t0, 1e-9)
        for k in range(3):
            out[m, k] = c0[k] + (c1[k] - c0[k]) * f
    return out


def draw_shaded_relief(dem: np.ndarray, px_x: float, px_y: float, path: Path) -> None:
    """1024x1024 hypsometric hillshade + 100 m contours + legend strip."""
    scale = 1024 // dem.shape[1]
    big = np.asarray(
        Image.fromarray(dem.astype(np.float32), mode="F").resize((1024, 1024), Image.BICUBIC),
        dtype=np.float64,
    )
    big = np.clip(big, dem.min(), dem.max())
    hs = hillshade(big, px_x / scale, px_y / scale)
    hs = np.power(np.clip(hs * 1.15 + 0.05, 0, 1), 0.9)
    t = (big - dem.min()) / (dem.max() - dem.min())
    rgb = hypsometric(t) * (0.42 + 0.72 * hs[..., None])
    # 100 m contour lines
    lv = np.floor(big / 100.0)
    contour = np.zeros_like(big, dtype=bool)
    contour[:, 1:] |= lv[:, 1:] != lv[:, :-1]
    contour[1:, :] |= lv[1:, :] != lv[:-1, :]
    rgb[contour] = rgb[contour] * 0.68 + np.array([40, 34, 30]) * 0.32
    rgb = np.clip(rgb, 0, 255).astype(np.uint8)

    panel_h = 150
    canvas = Image.new("RGB", (1024, 1024 + panel_h), (248, 246, 240))
    canvas.paste(Image.fromarray(rgb), (0, 0))
    draw = ImageDraw.Draw(canvas)
    try:
        f_title = ImageFont.truetype(FONT_CJK, 30)
        f_small = ImageFont.truetype(FONT_CJK, 17)
        f_tiny = ImageFont.truetype(FONT_CJK, 15)
    except OSError:
        f_title = f_small = f_tiny = ImageFont.load_default()

    # Title strip over the top of the map.
    draw.rectangle([0, 0, 1024, 58], fill=(20, 24, 20))
    draw.text((20, 11), "泰山区域 · 高程与山影", font=f_title, fill=(245, 243, 236))
    draw.text((740, 17), "DEM z=12 · ~30 m 源 / 46 m 栅格", font=f_small, fill=(215, 225, 210))

    # Legend: horizontal colour bar.
    bar_x0, bar_x1, bar_y = 24, 624, 1024 + 58
    for x in range(bar_x0, bar_x1):
        tt = (x - bar_x0) / (bar_x1 - bar_x0)
        c = hypsometric(np.array([tt]))[0].astype(int)
        c = tuple(np.clip(c * 0.95, 0, 255).astype(int).tolist())
        draw.line([(x, bar_y), (x, bar_y + 22)], fill=c)
    draw.rectangle([bar_x0, bar_y, bar_x1, bar_y + 22], outline=(60, 55, 48))
    for e in range(200, 1501, 200):
        xx = bar_x0 + (e - dem.min()) / (dem.max() - dem.min()) * (bar_x1 - bar_x0)
        draw.line([(xx, bar_y + 22), (xx, bar_y + 29)], fill=(60, 55, 48))
        draw.text((xx - 14, bar_y + 32), str(e), font=f_tiny, fill=(50, 45, 40))
    draw.text((bar_x0, 1024 + 10), "海拔 (m)", font=f_small, fill=(50, 45, 40))
    draw.text((bar_x0, bar_y + 58), "等高线间距 100 m · 山影方位 315° / 高度角 45°", font=f_tiny, fill=(90, 84, 76))

    # Scale bar (5 km) and north arrow at bottom-right.
    x0, x1 = 780, 980
    draw.rectangle([x0, bar_y + 8, x1, bar_y + 14], fill=(40, 40, 40))
    draw.rectangle([x0 + (x1 - x0) // 2, bar_y + 8, x0 + (x1 - x0) // 2 + 2, bar_y + 14], fill=(248, 246, 240))
    draw.text((x0, bar_y + 18), "0", font=f_tiny, fill=(50, 45, 40))
    draw.text((x0 + (x1 - x0) // 2 - 8, bar_y + 18), "2.5", font=f_tiny, fill=(50, 45, 40))
    draw.text((x1 - 18, bar_y + 18), "5 km", font=f_tiny, fill=(50, 45, 40))
    draw.text((906, 1024 + 10), "北 ↑", font=f_small, fill=(50, 45, 40))

    canvas.save(path, optimize=True)


def main() -> int:
    C.TERRAIN_DIR.mkdir(parents=True, exist_ok=True)
    C.MEDIA_DIR.mkdir(parents=True, exist_ok=True)

    print("decoding elevation tiles ...")
    mosaic = load_elev_mosaic()
    raw = mosaic[C.ELEV_CROP_Y0:C.ELEV_CROP_Y1, C.ELEV_CROP_X0:C.ELEV_CROP_X1]
    assert raw.shape == (C.ELEV_RAW_H, C.ELEV_RAW_W), raw.shape
    raw_max_flat = int(np.argmax(raw))
    raw_iy, raw_ix = divmod(raw_max_flat, raw.shape[1])

    def raw_lonlat(iy: int, ix: int) -> tuple[float, float]:
        # mercator row -> lat (north->south), col linear in lon
        ytop = C._lat_to_tile_y(C.BBOX["latMax"], C.Z_ELEV)
        y = ytop + (iy + 0.5) / 256.0
        lat = C.tile_y_to_lat(y, C.Z_ELEV)
        lon = C.BBOX["lonMin"] + (ix + 0.5) / raw.shape[1] * (C.BBOX["lonMax"] - C.BBOX["lonMin"])
        return round(lat, 6), round(lon, 6)

    raw_max_lat, raw_max_lon = raw_lonlat(raw_iy, raw_ix)
    print(f"raw crop {raw.shape}: min {raw.min():.1f} max {raw.max():.1f}")

    print("resampling to equirectangular 512x512 (area mean, 3x3 supersample) ...")
    dem = resample_to_lonlat(raw, C.HEIGHT_W, C.HEIGHT_H, ss=3)
    heights = np.rint(dem).astype(np.int32)
    lo, hi = int(heights.min()), int(heights.max())
    assert 0 <= lo and hi < 65536, (lo, hi)

    # Contract: uint16 LE, row-major, rows north->south, cols west->east.
    hmap = heights.astype("<u2")
    (C.TERRAIN_DIR / "heightmap.bin").write_bytes(hmap.tobytes(order="C"))
    Image.fromarray(heights.astype(np.uint16)).save(C.TERRAIN_DIR / "heightmap.png", optimize=True)

    max_iy, max_ix = np.unravel_index(int(np.argmax(heights)), heights.shape)
    min_iy, min_ix = np.unravel_index(int(np.argmin(heights)), heights.shape)

    def h_lonlat(iy: int, ix: int) -> dict:
        return {
            "lat": round(C.BBOX["latMax"] - (iy + 0.5) / C.HEIGHT_H * (C.BBOX["latMax"] - C.BBOX["latMin"]), 6),
            "lon": round(C.BBOX["lonMin"] + (ix + 0.5) / C.HEIGHT_W * (C.BBOX["lonMax"] - C.BBOX["lonMin"]), 6),
            "row": int(iy),
            "col": int(ix),
        }

    px_x = (C.BBOX["lonMax"] - C.BBOX["lonMin"]) * C.M_PER_DEG_LON / C.HEIGHT_W
    px_y = (C.BBOX["latMax"] - C.BBOX["latMin"]) * C.M_PER_DEG_LAT / C.HEIGHT_H

    print("building satellite mosaic ...")
    sat = load_sat_mosaic()
    assert sat.shape[0] == sat.shape[1] == 1536, sat.shape
    Image.fromarray(sat).save(C.MEDIA_DIR / "satellite.jpg", quality=90, optimize=True, subsampling=0)

    print("drawing shaded relief ...")
    draw_shaded_relief(heights.astype(np.float64), px_x, px_y, C.TERRAIN_DIR / "shaded-relief.png")

    sample_block = {
        "convention": (
            "heightmap[row * width + col] is an integer elevation in metres; "
            "row 0 is the northern edge, col 0 the western edge. "
            "Pixel (col,row) is centred at lonMin+(col+0.5)/width*(lonMax-lonMin), "
            "latMax-(row+0.5)/height*(latMax-latMin)."
        ),
        "nearest": (
            "u=(lon-lonMin)/(lonMax-lonMin); v=(latMax-lat)/(latMax-latMin); "
            "col=min(width-1, max(0, floor(u*width))); row=min(height-1, max(0, floor(v*height))); "
            "elev=heightmap[row*width+col]"
        ),
        "bilinear": (
            "x=u*width-0.5; y=v*height-0.5; clamp x to [0,width-1], y to [0,height-1]; "
            "x0=floor(x); y0=floor(y); x1=min(x0+1,width-1); y1=min(y0+1,height-1); "
            "elev=(1-fx)*(1-fy)*h[y0,x0]+fx*(1-fy)*h[y0,x1]+(1-fx)*fy*h[y1,x0]+fx*fy*h[y1,x1]"
        ),
        "js": (
            "function sampleTerrain(terrain, heightmap, lat, lon){"
            "const b=terrain.bbox, w=terrain.width, h=terrain.height;"
            "const u=(lon-b.lonMin)/(b.lonMax-b.lonMin), v=(b.latMax-lat)/(b.latMax-b.latMin);"
            "let x=Math.min(w-1,Math.max(0,u*w-0.5)), y=Math.min(h-1,Math.max(0,v*h-0.5));"
            "const x0=Math.floor(x), y0=Math.floor(y), x1=Math.min(x0+1,w-1), y1=Math.min(y0+1,h-1);"
            "const fx=x-x0, fy=y-y0;"
            "return Math.round((1-fx)*(1-fy)*heightmap[y0*w+x0]+fx*(1-fy)*heightmap[y0*w+x1]"
            "+(1-fx)*fy*heightmap[y1*w+x0]+fx*fy*heightmap[y1*w+x1]);}"
        ),
    }

    projection = {
        "sourceTiles": "Web Mercator / EPSG:3857 XYZ tiles (Terrarium z=12, Esri World Imagery z=13)",
        "outputGrid": "equirectangular (plate carree, WGS84 lat/lon) grid, linear in lon and lat",
        "meridional": (
            "A meridional (north-south) degree is treated as a constant ~111.0 km/deg across the "
            "0.213 deg window (WGS84 meridional radius varies by <0.01% here); an east-west degree "
            "is ~89.9 km/deg at the centre latitude (36.244 deg N), i.e. one lon degree is shorter "
            "than one lat degree because meridians converge. Distances must therefore use "
            "cos(lat) scaling (the haversine formula in route-profile.json does). "
            "The output grid is NOT an equal-area projection: a 512x512 grid spans 23.74 km "
            "east-west and 23.60 km north-south (46.3 m x 46.1 m pixels)."
        ),
        "mercatorUnprojection": (
            "z=12 Terrarium pixels are Web Mercator rows. Output rows were mapped through "
            "y_merc=asinh(tan(lat)) before bilinear sampling, so the lat/lon grid is uniform in "
            "latitude rather than Mercator y. Over this window the Mercator scale changes by only "
            "~0.27% from north to south; the un-projection moves row centres by <=0.26 z=12 pixel."
        ),
        "verticalDatum": "EGM96 / orthometric-like elevations as delivered by the AWS Terrain Tiles (SRTM); treat as metres above sea level, not WGS84 ellipsoid heights.",
    }

    source = {
        "elevation": {
            "name": "AWS Open Data - Terrain Tiles (Mapzen/Tilezen Terrarium)",
            "url": "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",
            "registry": "https://registry.opendata.aws/terrain-tiles/",
            "tiles": f"z={C.Z_ELEV}, x {C.ELEV_X0}-{C.ELEV_X1}, y {C.ELEV_Y0}-{C.ELEV_Y1} (3x4=12)",
            "decodedTiles": f"{C.ELEV_TILE_COLS}x{C.ELEV_TILE_ROWS} z=12 tiles ({C.ELEV_TILE_COLS * 256}x{C.ELEV_TILE_ROWS * 256} px), cropped to bbox {C.ELEV_RAW_W}x{C.ELEV_RAW_H} px",
            "formula": "elevation_m = R*256 + G + B/256 - 32768",
            "attribution": "Terrain Tiles by Mapzen / Tilezen, distributed via AWS Open Data; includes SRTM (NASA), GMTED2010 (USGS) and other sources. See https://registry.opendata.aws/terrain-tiles/ and https://github.com/tilezen/joerd/blob/master/docs/attribution.md",
            "license": "Terrain Tiles are open data; individual source datasets keep their own licences (SRTM: public domain / NASA; see attribution doc).",
        },
        "imagery": {
            "name": "Esri World Imagery (ArcGIS REST tile service)",
            "url": "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
            "tiles": f"z={C.Z_SAT}, x {C.SAT_X0}-{C.SAT_X1}, y {C.SAT_Y0}-{C.SAT_Y1} (6x6=36), 1536x1536 px",
            "attribution": "Esri, Maxar, Earthstar Geographics, and the GIS User Community",
            "license": "Subject to the Esri Master Agreement / Esri World Imagery terms; not an open-data licence. Used here as an attribution-required basemap for a non-commercial demo; do not redistribute separately from this credit.",
        },
        "accessDate": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
    }

    meta = {
        "dataset": "shuyou-taishan-terrain",
        "title": "泰山红门—玉皇顶区域 DEM 高程栅格 (SRTM / AWS Terrain Tiles)",
        "generatedAt": NOW,
        "bbox": C.BBOX,
        "requestedBbox": C.REQUESTED_BBOX,
        "bboxNote": (
            "Raster bbox is expanded outward from the requested window to the z=13 tile grid "
            "(6x6=36 tiles, 1536x1536 px). Requested window is fully contained: "
            "lat 36.14-36.34 inside 36.1379-36.3505; lon 116.99-117.23 inside 116.9824-117.2461. "
            "Elevation tiles (z=12, 3x4=12) were cropped to this same bbox."
        ),
        "width": C.HEIGHT_W,
        "height": C.HEIGHT_H,
        "z": C.Z_ELEV,
        "xRange": [C.ELEV_X0, C.ELEV_X1],
        "yRange": [C.ELEV_Y0, C.ELEV_Y1],
        "elevationTileRange": {
            "z": C.Z_ELEV, "xMin": C.ELEV_X0, "xMax": C.ELEV_X1,
            "yMin": C.ELEV_Y0, "yMax": C.ELEV_Y1,
            "cols": C.ELEV_TILE_COLS, "rows": C.ELEV_TILE_ROWS, "count": C.ELEV_TILE_COLS * C.ELEV_TILE_ROWS,
        },
        "satelliteTileRange": {
            "z": C.Z_SAT, "xMin": C.SAT_X0, "xMax": C.SAT_X1,
            "yMin": C.SAT_Y0, "yMax": C.SAT_Y1,
            "cols": C.SAT_TILE_COLS, "rows": C.SAT_TILE_ROWS, "count": C.SAT_TILE_COLS * C.SAT_TILE_ROWS,
        },
        "minElevation": lo,
        "maxElevation": hi,
        "meanElevation": round(float(heights.mean()), 1),
        "medianElevation": round(float(np.median(heights)), 1),
        "minElevationLocation": h_lonlat(int(min_iy), int(min_ix)),
        "maxElevationLocation": h_lonlat(int(max_iy), int(max_ix)),
        "rawMosaic": {
            "width": int(raw.shape[1]), "height": int(raw.shape[0]),
            "minElevation": round(float(raw.min()), 2), "maxElevation": round(float(raw.max()), 2),
            "maxLocation": {"lat": raw_max_lat, "lon": raw_max_lon},
            "note": "Decoded z=12 mosaic cropped to BBOX before resampling; values are unrounded Terrarium metres.",
        },
        "heightmapFile": "data/terrain/heightmap.bin",
        "heightmapPng": "data/terrain/heightmap.png",
        "heightmap": {
            "encoding": "uint16 little-endian (LE), row-major, width*height values, elevation in metres",
            "byteLength": int(hmap.nbytes),
            "rowOrder": "north to south (row 0 = north edge)",
            "colOrder": "west to east (col 0 = west edge)",
            "noData": None,
            "valueRange": [lo, hi],
        },
        "sample": sample_block,
        "projection": projection,
        "pixelSizeMeters": {"x": round(px_x, 2), "y": round(px_y, 2)},
        "extentKm": {
            "eastWest": round((C.BBOX["lonMax"] - C.BBOX["lonMin"]) * C.M_PER_DEG_LON / 1000.0, 2),
            "northSouth": round((C.BBOX["latMax"] - C.BBOX["latMin"]) * C.M_PER_DEG_LAT / 1000.0, 2),
        },
        "satelliteImage": {
            "file": "media/terrain/satellite.jpg",
            "width": 1536, "height": 1536,
            "bbox": C.BBOX,
            "format": "JPEG quality 90, 4:4:4 (subsampling=0), 1536x1536, no crop/scaling of the 6x6 z=13 tiles",
            "pixelSizeMeters": round((C.BBOX["lonMax"] - C.BBOX["lonMin"]) * C.M_PER_DEG_LON / 1536, 2),
        },
        "shadedRelief": {
            "file": "data/terrain/shaded-relief.png",
            "size": [1024, 1174],
            "method": "hypsometric tint + hillshade (azimuth 315 deg, altitude 45 deg) + 100 m contours from the 512x512 heightmap, upsampled to 1024 for display",
        },
        "sources": source,
        "licenseNote": "Elevation: open (see sources.elevation). Imagery: Esri World Imagery is attribution-required, not open-licensed; this demo uses it with credit only.",
        "knownLimitations": [
            "SRTM-derived 30 m DEM smooths narrow summits; the 46 m heightmap is an area mean, so peak heights are biased low by roughly 5-20 m (max cell value vs. the 1532.7 m official Yuhuangding elevation). Use peaks.json referenceElevation for published figures; use demElevation for model consistency.",
            "Vertical accuracy of SRTM is typically ~5-10 m RMSE (absolute) on gentle terrain and worse on steep ridges; treat differences <20 m as within noise.",
            "The tile service does not expose per-pixel source lineage; the Taishan block is SRTM-derived, not a LiDAR survey.",
            "Satellite tiles have seams/seasonal differences; they are a visual basemap only, not a survey.",
        ],
    }
    (C.TERRAIN_DIR / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    terrain = {
        "dataset": meta["dataset"],
        "title": meta["title"],
        "generatedAt": NOW,
        "bbox": C.BBOX,
        "width": C.HEIGHT_W,
        "height": C.HEIGHT_H,
        "z": C.Z_ELEV,
        "xRange": [C.ELEV_X0, C.ELEV_X1],
        "yRange": [C.ELEV_Y0, C.ELEV_Y1],
        "minElevation": lo,
        "maxElevation": hi,
        "meanElevation": meta["meanElevation"],
        "pixelSizeMeters": meta["pixelSizeMeters"],
        "extentKm": meta["extentKm"],
        "heightmapFile": "data/terrain/heightmap.bin",
        "heightmapPng": "data/terrain/heightmap.png",
        "heightmapFormat": "uint16 LE, row-major, rows north->south, cols west->east, metres",
        "metaFile": "data/terrain/meta.json",
        "sampling": sample_block,
        "projection": projection,
        "satellite": {"file": "media/terrain/satellite.jpg", "width": 1536, "height": 1536,
                      "bbox": C.BBOX, "pixelSizeMeters": meta["satelliteImage"]["pixelSizeMeters"]},
        "shadedRelief": {"file": "data/terrain/shaded-relief.png", "width": 1024, "height": 1174},
        "attribution": {
            "elevation": "Terrain Tiles by Mapzen/Tilezen via AWS Open Data (SRTM, NASA; see meta.json sources)",
            "imagery": "Esri, Maxar, Earthstar Geographics, and the GIS User Community",
        },
    }
    (C.DATA_DIR / "terrain.json").write_text(json.dumps(terrain, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(json.dumps({
        "heightmap": [C.HEIGHT_W, C.HEIGHT_H], "min": lo, "max": hi, "mean": meta["meanElevation"],
        "maxLocation": meta["maxElevationLocation"], "rawMax": meta["rawMosaic"]["maxElevation"],
        "rawMaxLocation": meta["rawMosaic"]["maxLocation"],
        "bytes": {"bin": hmap.nbytes, "sat": (C.MEDIA_DIR / "satellite.jpg").stat().st_size,
                  "relief": (C.TERRAIN_DIR / "shaded-relief.png").stat().st_size,
                  "terrain.json": (C.DATA_DIR / "terrain.json").stat().st_size},
    }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
