#!/usr/bin/env python3
"""Render the route elevation profile chart and the satellite overview map.

Outputs:
  media/terrain/route-profile.png   elevation profile + all 26 stops
  media/terrain/terrain-overview.png satellite + route + named peaks

Run after build_terrain.py, build_peaks.py and build_route.py.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config as C

FONT_CJK = r"C:\Windows\Fonts\msyh.ttc"
FONT_CJK_BOLD = r"C:\Windows\Fonts\msyhbd.ttc"


def font(size: int, bold: bool = False):
    path = FONT_CJK_BOLD if bold else FONT_CJK
    try:
        return ImageFont.truetype(path, size)
    except OSError:
        return ImageFont.load_default()


def text_bbox(draw: ImageDraw.ImageDraw, text: str, f) -> tuple[int, int, int, int]:
    return draw.textbbox((0, 0), text, font=f)


def draw_text_panel(draw, x, y, text, f, fg, bg, pad_x=8, pad_y=4, radius=6, border=None):
    l, t, r, b = text_bbox(draw, text, f)
    w, h = r - l, b - t
    box = (int(x), int(y), int(x + w + 2 * pad_x), int(y + h + 2 * pad_y))
    draw.rounded_rectangle(box, radius=radius, fill=bg, outline=border)
    draw.text((x + pad_x - l, y + pad_y - t), text, font=f, fill=fg)
    return box


# ---------------------------------------------------------------------------
# elevation profile
# ---------------------------------------------------------------------------
def render_route_profile(route: dict, out: Path) -> None:
    W, H = 1600, 960
    img = Image.new("RGB", (W, H), (247, 244, 236))
    d = ImageDraw.Draw(img)

    f_title = font(34, True)
    f_sub = font(18)
    f_axis = font(16)
    f_tick = font(15)
    f_name = font(17, True)
    f_leg = font(15)
    f_small = font(14)

    d.text((44, 26), "泰山红门—玉皇顶路线高程剖面", font=f_title, fill=(38, 34, 27))
    s = route["summary"]
    d.text(
        (44, 74),
        f"DEM：AWS Terrain Tiles / SRTM 30 m → 46 m 栅格   ·   26 站，{s['lengthKm']:.2f} km   ·   "
        f"DEM 海拔 {s['minElevation']:.0f}–{s['maxElevation']:.0f} m   ·   累计爬升 {s['ascentM']:.0f} m / 下降 {s['descentM']:.0f} m",
        font=f_sub, fill=(92, 82, 66),
    )

    x0, x1 = 88, 1560
    y0, y1 = 142, 600
    ylim = 1650.0
    xmax = float(s["lengthKm"])

    def X(km):
        return x0 + km / xmax * (x1 - x0)

    def Y(e):
        return y1 - e / ylim * (y1 - y0)

    # plot background and grid
    d.rectangle([x0, y0, x1, y1], fill=(255, 253, 247))
    for e in range(0, 1601, 200):
        yy = int(round(Y(e)))
        d.line([(x0, yy), (x1, yy)], fill=(231, 224, 210), width=1)
        d.text((x0 - 12, yy), str(e), font=f_tick, fill=(110, 100, 85), anchor="rm")
    for km in range(0, 9):
        if km > xmax:
            break
        xx = int(round(X(km)))
        d.line([(xx, y0), (xx, y1)], fill=(236, 230, 217), width=1)
        d.text((xx, y1 + 10), f"{km}", font=f_tick, fill=(110, 100, 85), anchor="mt")
    d.text((x1, y1 + 36), "累计距离 (km)", font=f_axis, fill=(70, 62, 50), anchor="rt")
    d.text((20, y0 - 32), "海拔 (m)", font=f_axis, fill=(70, 62, 50), anchor="lt")

    prof = route["profile"]
    pts = [(X(p["distanceKm"]), Y(p["elevation"])) for p in prof]
    poly = [(pts[0][0], y1)] + pts + [(pts[-1][0], y1)]
    d.polygon(poly, fill=(239, 220, 188))

    # lighter upper band to suggest the 1,000 m contour
    d.line(pts, fill=(176, 83, 32), width=4, joint="curve")
    d.line(pts, fill=(203, 103, 40), width=2, joint="curve")

    # published altitudes (hollow teal rings) for comparison
    for p in route["points"]:
        if p.get("altitude_m") is None:
            continue
        xx, yy = X(p["distanceKm"]), Y(p["altitude_m"])
        r = 4
        d.ellipse([xx - r, yy - r, xx + r, yy + r], outline=(19, 118, 111), width=2)

    # all stop dots
    for p in route["points"]:
        xx, yy = X(p["distanceKm"]), Y(p["demElevation"])
        r = 5
        d.ellipse([xx - r, yy - r, xx + r, yy + r], fill=(255, 252, 245), outline=(140, 58, 20), width=2)

    # key labels with simple collision avoidance (candidate offsets)
    key_ids = ["daimiao", "jingshiyu", "hutian", "zhongtianmen", "shibapan", "nantianmen",
               "bixiaci", "yuhuangding", "riguanfeng"]
    by_id = {p["id"]: p for p in route["points"]}
    placed: list[tuple[int, int, int, int]] = []
    cands = [
        (0, -30, "mb"), (0, 16, "mt"), (12, -30, "lb"), (-12, -30, "rb"),
        (16, -6, "lm"), (-16, -6, "rm"), (0, -52, "mb"), (0, 40, "mt"),
        (26, -54, "lb"), (-26, -54, "rb"), (26, 42, "lt"), (-26, 42, "rt"),
        (0, -76, "mb"), (0, 64, "mt"), (50, -40, "lb"), (-50, -40, "rb"),
    ]
    anchors = {"mb": (0.5, 1.0), "mt": (0.5, 0.0), "lb": (0.0, 1.0), "rb": (1.0, 1.0),
               "lm": (0.0, 0.5), "rm": (1.0, 0.5), "lt": (0.0, 0.0), "rt": (1.0, 0.0)}
    for i, pid in enumerate(key_ids):
        p = by_id[pid]
        tx, ty = X(p["distanceKm"]), Y(p["demElevation"])
        label = f"{p['name'].split('·')[0]} {p['demElevation']:.0f} m"
        bb = text_bbox(d, label, f_name)
        tw, th = bb[2] - bb[0] + 12, bb[3] - bb[1] + 8
        for dx, dy, mode in cands:
            ax, ay = anchors[mode]
            bx = int(round(tx + dx - tw * ax))
            by = int(round(ty + dy - th * ay))
            box = (bx, by, bx + tw, by + th)
            if box[0] < x0 - 40 or box[2] > x1 + 10 or box[1] < y0 - 10 or box[3] > y1 - 2:
                continue
            if any(not (box[2] + 3 < b[0] or box[0] > b[2] + 3 or box[3] + 3 < b[1] or box[1] > b[3] + 3) for b in placed):
                continue
            placed.append(box)
            # leader line from dot to the nearest point on the box
            lx = min(max(tx, box[0] + 4), box[2] - 4)
            ly = min(max(ty, box[1] + 4), box[3] - 4)
            d.line([(tx, ty), (lx, ly)], fill=(120, 96, 70), width=1)
            d.rounded_rectangle(box, radius=5, fill=(255, 250, 240), outline=(184, 140, 92), width=1)
            d.text((box[0] + 6, box[1] + 4 - bb[1]), label, font=f_name, fill=(96, 42, 16))
            break

    # legend for stop dots / alt rings
    d.ellipse([x0 + 2, 648, x0 + 12, 658], fill=(255, 252, 245), outline=(140, 58, 20), width=2)
    d.text((x0 + 20, 643), "DEM 双线性采样海拔", font=f_small, fill=(76, 68, 55))
    d.ellipse([x0 + 222, 648, x0 + 232, 658], outline=(19, 118, 111), width=2)
    d.text((x0 + 240, 643), "资料海拔（stops.altitude_m）", font=f_small, fill=(76, 68, 55))
    d.text((x0 + 500, 643), "方框标签：关键站点；全部 26 站见下表 / data/route-profile.json", font=f_small, fill=(120, 108, 90))

    # stop table in three columns
    cols = 3
    rows = math.ceil(len(route["points"]) / cols)
    col_w = (W - 96) // cols
    table_y0 = 682
    for j in range(cols):
        for r in range(rows):
            i = j * rows + r
            if i >= len(route["points"]):
                break
            p = route["points"][i]
            x = 48 + j * col_w
            y = table_y0 + r * 24
            d.text((x, y), f"{p['order']:02d}", font=f_leg, fill=(150, 105, 65))
            d.text((x + 30, y), p["name"].split("·")[0], font=f_leg, fill=(48, 42, 32))
            d.text((x + 108, y), f"{p['demElevation']:.0f} m", font=f_leg, fill=(90, 80, 66))
            if p.get("altitude_m") is not None:
                av = p["altitude_m"]
                av_s = f"{av:.0f}" if abs(av - round(av)) < 0.05 else f"{av:.1f}"
                d.text((x + 170, y), f"· 资料 {av_s} m", font=f_leg, fill=(120, 105, 88))

    d.line([(44, 930), (W - 44, 930)], fill=(220, 212, 196), width=1)
    d.text((44, 937), "剖面：每 100 m + 每个站点；海拔为 DEM 双线性采样，玉皇顶点 1516.6 m 比国家测绘局 1532.7 m 低 16 m（30 m SRTM 平滑）。",
           font=f_small, fill=(120, 108, 90))
    img.save(out, optimize=True)


# ---------------------------------------------------------------------------
# satellite overview map
# ---------------------------------------------------------------------------
def render_overview(route: dict, peaks: dict, out: Path) -> None:
    size = 1200
    MAP_H = size
    TITLE_H = 64
    FOOTER_H = 122
    W = size
    H = TITLE_H + MAP_H + FOOTER_H
    img = Image.new("RGB", (W, H), (18, 22, 20))
    map_img = Image.open(C.MEDIA_DIR / "satellite.jpg").convert("RGB").resize((size, size), Image.LANCZOS)
    # slightly darken satellite so the route and labels read clearly
    map_img = Image.eval(map_img, lambda v: int(v * 0.82))
    img.paste(map_img, (0, TITLE_H))
    d = ImageDraw.Draw(img)

    f_title = font(28, True)
    f_sub = font(15)
    f_lab = font(16, True)
    f_peak = font(15, True)
    f_small = font(13)

    d.rectangle([0, 0, W, TITLE_H], fill=(18, 22, 20))
    d.text((30, 12), "泰山红门—玉皇顶路线 · 卫星影像与 DEM 高程", font=f_title, fill=(248, 244, 232))
    d.text((W - 30, 22), "Esri World Imagery z=13 · AWS Terrain Tiles z=12", font=f_sub, fill=(180, 192, 176), anchor="rt")

    b = C.BBOX

    def XY(lat, lon):
        return (
            (lon - b["lonMin"]) / (b["lonMax"] - b["lonMin"]) * size,
            (lat - b["latMax"]) / (b["latMin"] - b["latMax"]) * size + TITLE_H,
        )

    # scale bar and north arrow
    ext_ew_km = (b["lonMax"] - b["lonMin"]) * C.M_PER_DEG_LON / 1000.0
    bar_km = 2.0
    bar_px = bar_km / ext_ew_km * size
    bx, by = 28, TITLE_H + MAP_H - 46
    d.rectangle([bx - 12, by - 12, bx + bar_px + 62, by + 34], fill=(16, 20, 18))
    d.rectangle([bx, by, bx + bar_px / 2, by + 7], fill=(245, 240, 226), outline=(245, 240, 226))
    d.rectangle([bx + bar_px / 2, by, bx + bar_px, by + 7], fill=(30, 34, 30), outline=(245, 240, 226))
    d.text((bx, by + 9), "0", font=f_small, fill=(245, 240, 226))
    d.text((bx + bar_px / 2 - 8, by + 9), "1", font=f_small, fill=(245, 240, 226))
    d.text((bx + bar_px - 22, by + 9), "2 km", font=f_small, fill=(245, 240, 226))

    nx, ny = W - 56, TITLE_H + 66
    d.ellipse([nx - 26, ny - 26, nx + 26, ny + 26], fill=(16, 20, 18), outline=(220, 210, 190), width=2)
    d.polygon([(nx, ny - 18), (nx - 8, ny + 8), (nx, ny + 3), (nx + 8, ny + 8)], fill=(245, 240, 226))
    d.text((nx, ny + 30), "N", font=f_small, fill=(245, 240, 226), anchor="mt")

    # route polyline: halo + orange core
    stop_xy = [XY(p["lat"], p["lon"]) for p in route["points"]]
    d.line(stop_xy, fill=(20, 20, 16), width=9, joint="curve")
    d.line(stop_xy, fill=(255, 186, 74), width=5, joint="curve")

    # stop dots (all 26)
    for p, (x, y) in zip(route["points"], stop_xy):
        d.ellipse([x - 5, y - 5, x + 5, y + 5], fill=(255, 248, 230), outline=(110, 54, 18), width=2)

    # peak triangles (named peaks, except those already labelled as route stops)
    skip_peak_ids = {"yuhuangding", "riguanfeng"}
    for pk in peaks["peaks"]:
        if pk["id"] in skip_peak_ids:
            continue
        x, y = XY(pk["lat"], pk["lon"])
        d.polygon([(x, y - 8), (x - 7, y + 6), (x + 7, y + 6)], fill=(140, 255, 208), outline=(10, 40, 34))
        d.line([(x - 1, y - 4), (x - 1, y + 1)], fill=(10, 40, 34), width=2)

    placed: list[tuple[int, int, int, int]] = []
    anchor_modes = {
        "mb": (0.5, 1.0), "mt": (0.5, 0.0), "lb": (0.0, 1.0), "rb": (1.0, 1.0),
        "lm": (0.0, 0.5), "rm": (1.0, 0.5),
    }
    cands = [(14, -36), (14, 14), (-14, -36), (-14, 14), (26, -14), (-26, -14),
             (0, -46), (0, 24), (40, -56), (-40, -56), (0, -80), (0, 56), (70, -20), (-70, -20)]

    def label_at(px, py, text, f, fg, bg, border, extra=""):
        bb = text_bbox(d, text, f)
        tw, th = bb[2] - bb[0] + 14, bb[3] - bb[1] + 8
        for dx, dy in cands:
            mode = "lm" if dx > 0 else "rm"
            if abs(dx) < 2:
                mode = "mb" if dy < 0 else "mt"
            ax, ay = anchor_modes[mode]
            bxx = int(round(px + dx - tw * ax))
            byy = int(round(py + dy - th * ay))
            box = (bxx, byy, bxx + tw, byy + th)
            if box[0] < 6 or box[2] > W - 6 or box[1] < TITLE_H + 4 or box[3] > TITLE_H + MAP_H - 70:
                continue
            if any(not (box[2] + 4 < q[0] or box[0] > q[2] + 4 or box[3] + 4 < q[1] or box[1] > q[3] + 4) for q in placed):
                continue
            placed.append(box)
            lx = min(max(px, box[0] + 4), box[2] - 4)
            ly = min(max(py, box[1] + 4), box[3] - 4)
            d.line([(px, py), (lx, ly)], fill=(245, 240, 226), width=2)
            d.rounded_rectangle(box, radius=6, fill=bg, outline=border, width=1)
            d.text((box[0] + 7, box[1] + 4 - bb[1]), text, font=f, fill=fg)
            return box
        return None

    # route key labels (drawn first so they win good positions)
    key = ["daimiao", "zhongtianmen", "nantianmen", "yuhuangding", "riguanfeng"]
    by_id = {p["id"]: p for p in route["points"]}
    for pid in key:
        p = by_id[pid]
        x, y = XY(p["lat"], p["lon"])
        if pid == "yuhuangding":
            label_at(x, y, "玉皇顶  1516.6 m（资料 1532.7）", f_lab, (255, 242, 200), (54, 32, 18), (220, 160, 80))
        elif pid == "riguanfeng":
            label_at(x, y, "日观峰  1514.6 m", f_lab, (255, 242, 200), (54, 32, 18), (220, 160, 80))
        elif pid == "nantianmen":
            label_at(x, y, "南天门  1426.4 m", f_lab, (255, 242, 200), (54, 32, 18), (220, 160, 80))
        elif pid == "zhongtianmen":
            label_at(x, y, "中天门  838.7 m", f_lab, (255, 242, 200), (54, 32, 18), (220, 160, 80))
        else:
            label_at(x, y, "岱庙（起点）", f_lab, (255, 242, 200), (54, 32, 18), (220, 160, 80))

    # peak labels for a readable subset
    peak_labels = {"aolaifeng": "傲徕峰 951.9 m", "yueguanfeng": "月观峰 1436.5 m",
                   "tianzhufeng": "天烛峰 964.5 m", "motianling": "摩天岭 969.3 m",
                   "dongyaoguanding": "东尧观顶 1455.9 m", "zhongxishan": "中溪山 908.2 m"}
    for pk in peaks["peaks"]:
        if pk["id"] in peak_labels:
            x, y = XY(pk["lat"], pk["lon"])
            label_at(x, y, peak_labels[pk["id"]], f_peak, (214, 255, 233), (12, 44, 36), (86, 190, 150))

    # footer
    fy = TITLE_H + MAP_H
    d.rectangle([0, fy, W, H], fill=(18, 22, 20))
    d.line([(0, fy), (W, fy)], fill=(120, 130, 110), width=1)
    s = route["summary"]
    d.text((30, fy + 12), f"红门路线：26 站 · {s['lengthKm']:.2f} km · DEM 海拔 {s['minElevation']:.0f}–{s['maxElevation']:.0f} m · 累计爬升 {s['ascentM']:.0f} m · 下降 {s['descentM']:.0f} m",
           font=font(19, True), fill=(245, 240, 226))
    d.text((30, fy + 46), "━ 路线（26 个景点；距离为站点间 haversine 弦长之和）   ● 景点   ▲ 命名峰 / 高点（部分标注）", font=f_small, fill=(190, 200, 182))
    d.text((30, fy + 72), "影像：Esri World Imagery（z=13，6×6=36 瓦片，1536×1536）© Esri, Maxar, Earthstar Geographics, GIS User Community",
           font=f_small, fill=(150, 160, 145))
    d.text((30, fy + 93), "高程：AWS Open Data Terrain Tiles / Mapzen-Tilezen（z=12，3×4=12 瓦片，SRTM）· 512×512 DEM · 详见 research/terrain.md",
           font=f_small, fill=(150, 160, 145))
    img.save(out, optimize=True)


def main() -> int:
    route = json.loads((C.DATA_DIR / "route-profile.json").read_text(encoding="utf-8"))
    peaks = json.loads((C.TERRAIN_DIR / "peaks.json").read_text(encoding="utf-8"))
    render_route_profile(route, C.MEDIA_DIR / "route-profile.png")
    render_overview(route, peaks, C.MEDIA_DIR / "terrain-overview.png")
    for p in ("route-profile.png", "terrain-overview.png"):
        print(p, (C.MEDIA_DIR / p).stat().st_size, "bytes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
