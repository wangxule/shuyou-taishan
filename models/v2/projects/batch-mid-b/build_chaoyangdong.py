# -*- coding: utf-8 -*-
"""朝阳洞 — 天然石洞 + 洞内碧霞元君神龛/线刻 + 御风崖乾隆《咏朝阳洞》万丈碑 + 洞前平台.

World: +X east, +Y up, +Z south, metres.  Origin: 朝阳洞洞口中心、洞前平台地面（y=0，海拔约 1000 m）。
"""
import math, random
import bpy
from kit import *
from build_yunbuqiao import _stairs_linear, _rail, _boxmask, _inscr_slab, _text_plane

ID = "chaoyangdong"
CAVE_Z0 = 0.55           # facade front plane (approx)
CAVE_DEPTH = 11.2
ARCH_W = 2.25
ARCH_SPRING = 2.45
ARCH_RISE = 1.45


def arch_hw(y):
    if y <= 0.0:
        return ARCH_W
    if y <= ARCH_SPRING:
        return ARCH_W
    if y < ARCH_SPRING + ARCH_RISE:
        u = (y - ARCH_SPRING) / ARCH_RISE
        return ARCH_W * math.sqrt(max(0.0, 1.0 - u * u))
    return 0.0


# ---------------------------------------------------------------------------
# Foreground terrain
# ---------------------------------------------------------------------------
def fg_y(x, z):
    h = -2.0 + 0.48 * max(0.0, abs(x) - 3.2) ** 1.15 + 0.42 * max(0.0, 7.0 - z) ** 1.15
    m_plat = _boxmask(x, z, -5.2, 6.6, 0.6, 7.7, 0.65)
    h = h * (1 - m_plat) + 0.0 * m_plat
    flat = m_plat
    # steps ramp (z 7.7 → 10.7, y 0 → −2.0)
    m_st = _boxmask(x, z, -0.95, 2.35, 7.7, 10.7, 0.45)
    ramp = 0.0 - 2.0 * smoothstep(7.7, 10.7, z)
    h = h * (1 - m_st) + ramp * m_st
    flat = max(flat, m_st)
    m_path = _boxmask(x, z, -0.4, 2.4, 10.7, 17.0, 0.55)
    h = h * (1 - m_path) + (-2.0 - 0.11 * max(0.0, z - 10.7)) * m_path
    flat = max(flat, m_path)
    rough = 1.0 - min(1.0, flat)
    h += rough * (1.05 * (fbm(x * 0.24, z * 0.24, 4, 2.9) - 0.5) + 0.65 * (ridge(x * 0.62, z * 0.62, 3, 6.3) - 0.5))
    return h


def fg_col(x, z, y):
    t = 0.75 + 0.28 * (fbm(x * 0.2 + 3.0, z * 0.2 + 1.0, 3, 5.6) - 0.5)
    moss = smoothstep(0.45, 0.8, fbm(x * 0.14 + 2.0, z * 0.14 + 4.0, 3, 11.1))
    r = t * (1 - 0.16 * moss); g = t * (1 + 0.01 * moss); b = t * (1 - 0.22 * moss)
    return (max(0.5, min(1.0, r)), max(0.5, min(1.0, g)), max(0.5, min(1.0, b)))


def build_terrain(coll):
    mb = MB("Terrain_Chaoyangdong_Foreground")
    xs = [-25.0 + 0.80 * i for i in range(63)]
    zs = [0.8 + 0.80 * j for j in range(30)]
    if xs[-1] < 25.0:
        xs.append(25.0)
    if zs[-1] < 24.0:
        zs.append(24.0)
    Y = [[fg_y(x, z) for z in zs] for x in xs]
    for i in range(len(xs) - 1):
        for j in range(len(zs) - 1):
            p00 = (xs[i], Y[i][j], zs[j]); p01 = (xs[i], Y[i][j + 1], zs[j + 1])
            p11 = (xs[i + 1], Y[i + 1][j + 1], zs[j + 1]); p10 = (xs[i + 1], Y[i + 1][j], zs[j])
            uv = [(xs[i] / 4.0, zs[j] / 4.0), (xs[i] / 4.0, zs[j + 1] / 4.0),
                  (xs[i + 1] / 4.0, zs[j + 1] / 4.0), (xs[i + 1] / 4.0, zs[j] / 4.0)]
            cols = [fg_col(xs[i], zs[j], Y[i][j]), fg_col(xs[i], zs[j + 1], Y[i][j + 1]),
                    fg_col(xs[i + 1], zs[j + 1], Y[i + 1][j + 1]), fg_col(xs[i + 1], zs[j], Y[i + 1][j])]
            mb.quad(p00, p01, p11, p10, "terrain", smooth=True, cols=cols, uv=uv)
    return mb.finalize(coll)


# ---------------------------------------------------------------------------
# Cliff facade with arched cave mouth + tunnel + hilltop cap
# ---------------------------------------------------------------------------
def facade_z(x, y):
    return 0.35 - 0.95 * fbm(x * 0.21, y * 0.21, 4, 3.3) - 0.35 * fbm(x * 0.7, y * 0.7, 2, 8.8)


def hill_y(x, z):
    return 22.0 + 0.28 * max(0.0, -z) + 1.8 * (fbm(x * 0.12 + 1.7, z * 0.12 + 2.3, 3, 4.4) - 0.5)


def build_cliff(coll):
    mb = MB("Cliff_Yufengya_Facade")
    xs = [-25.0 + 0.62 * i for i in range(81)]
    ys = [-1.0 + 0.62 * j for j in range(37)]   # up to ~21.3
    XN = len(xs); YN = len(ys)
    Z = [[facade_z(x, y) for y in ys] for x in xs]
    # quads, skipping the arch opening
    for i in range(XN - 1):
        for j in range(YN - 1):
            xm = (xs[i] + xs[i + 1]) * 0.5
            ym = (ys[j] + ys[j + 1]) * 0.5
            if 0.0 < ym < ARCH_SPRING + ARCH_RISE and abs(xm) < arch_hw(ym) - 0.05:
                continue
            p00 = (xs[i], ys[j], Z[i][j]); p01 = (xs[i], ys[j + 1], Z[i][j + 1])
            p11 = (xs[i + 1], ys[j + 1], Z[i + 1][j + 1]); p10 = (xs[i + 1], ys[j], Z[i + 1][j])
            uv = [(xs[i] / 4.8, ys[j] / 4.8), (xs[i] / 4.8, ys[j + 1] / 4.8),
                  (xs[i + 1] / 4.8, ys[j + 1] / 4.8), (xs[i + 1] / 4.8, ys[j] / 4.8)]
            cols = [fg_col(xs[i], ys[j], ys[j]), fg_col(xs[i], ys[j + 1], ys[j + 1]),
                    fg_col(xs[i + 1], ys[j + 1], ys[j + 1]), fg_col(xs[i + 1], ys[j], ys[j])]
            quad_h(mb, p00, p01, p11, p10, "terrain", (0, 0, 1), smooth=True, cols=cols, uv=uv)
    mb.finalize(coll)

    # hilltop cap (starts just behind the facade top edge and rises northward)
    ht = MB("Cliff_Top_Hilltop")
    hx = [-27.0 + 1.2 * i for i in range(46)]
    hz = [-30.0 + 1.24 * j for j in range(25)]   # -30 .. -0.24
    HY = [[hill_y(x, z) for z in hz] for x in hx]
    for i in range(len(hx) - 1):
        for j in range(len(hz) - 1):
            p00 = (hx[i], HY[i][j], hz[j]); p01 = (hx[i], HY[i][j + 1], hz[j + 1])
            p11 = (hx[i + 1], HY[i + 1][j + 1], hz[j + 1]); p10 = (hx[i + 1], HY[i + 1][j], hz[j])
            uv = [(hx[i] / 4.8, hz[j] / 4.8), (hx[i] / 4.8, hz[j + 1] / 4.8),
                  (hx[i + 1] / 4.8, hz[j + 1] / 4.8), (hx[i + 1] / 4.8, hz[j] / 4.8)]
            cols = [fg_col(hx[i], hz[j], HY[i][j]), fg_col(hx[i], hz[j + 1], HY[i][j + 1]),
                    fg_col(hx[i + 1], hz[j + 1], HY[i + 1][j + 1]), fg_col(hx[i + 1], hz[j], HY[i + 1][j])]
            ht.quad(p00, p01, p11, p10, "terrain", smooth=True, cols=cols, uv=uv)
    ht.finalize(coll)


def build_tunnel(coll):
    mb = MB("Cave_Tunnel")
    ys_prof = [0.05, 0.45, 0.9, 1.4, 1.9, 2.45, 2.85, 3.2, 3.5, 3.72, 3.86]
    nz = 13
    rings = []
    for k in range(nz):
        t = k / (nz - 1)
        zz = CAVE_Z0 - 0.18 - (CAVE_DEPTH) * t
        scale = 1.0 - 0.10 * t - 0.05 * math.sin(t * 3.1)
        wz = 0.12 * math.sin(t * 5.3 + 1.1)
        ring = []
        for y in ys_prof:
            hw = arch_hw(y) * scale
            ring.append((-(hw + wz * 0.3), y * (1 - 0.06 * t), zz + 0.10 * math.sin(y * 1.3 + t * 2.0)))
        for y in reversed(ys_prof):
            hw = arch_hw(y) * scale
            ring.append(((hw + wz * 0.3), y * (1 - 0.06 * t), zz + 0.10 * math.sin(y * 1.3 + t * 2.0) + 0.06))
        rings.append(ring)
    nr = len(rings[0])
    for k in range(nz - 1):
        for i in range(nr):
            i2 = (i + 1) % nr
            a = rings[k][i]; b = rings[k][i2]; c = rings[k + 1][i2]; d = rings[k + 1][i]
            mx = (a[0] + b[0]) * 0.5
            my = (a[1] + b[1]) * 0.5
            quad_h(mb, a, b, c, d, "cliff_plain", (-mx, 2.2 - my, 0), smooth=True)
    # back wall (faces south toward the viewer)
    cx = 0.0; cy = 1.9; cz = rings[-1][0][2] - 0.05
    for i in range(nr):
        i2 = (i + 1) % nr
        tri_h(mb, (cx, cy, cz), rings[-1][i], rings[-1][i2], "cave_dark", (0, 0, 1))
    # cave floor
    for k in range(nz - 1):
        z0 = rings[k][0][2]; z1 = rings[k + 1][0][2]
        quad_h(mb, (-2.3, 0.02, z0), (2.3, 0.02, z0), (2.3, 0.02, z1), (-2.3, 0.02, z1),
               "pave_dark", (0, 1, 0))
    mb.finalize(coll)


# ---------------------------------------------------------------------------
# Shrine inside the cave
# ---------------------------------------------------------------------------
def build_shrine(coll):
    make_material("deity", "#8d7c60", 0.0, 0.86)
    from kit import apply_tex
    apply_tex("deity", "deity_line.jpg", None)
    UV_TILE["deity"] = 3.0

    mb = MB("Cave_Shrine")

    # 1) line-carved Bixia Yuanjun panel on the back wall (just in front of it)
    z = -10.80
    x0, x1 = -1.5, 1.5; y0, y1 = 0.55, 3.35
    quad_h(mb, (x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), "deity", (0, 0, 1),
           uv=[(0, 0), (1, 0), (1, 1), (0, 1)])
    # stone frame
    box(mb, x0 - 0.16, x1 + 0.16, y0 - 0.14, y0, z - 0.05, z + 0.10, "granite_dark")
    box(mb, x0 - 0.16, x0, y0, y1, z - 0.05, z + 0.10, "granite_dark")
    box(mb, x1, x1 + 0.16, y0, y1, z - 0.05, z + 0.10, "granite_dark")
    box(mb, x0 - 0.16, x1 + 0.16, y1, y1 + 0.14, z - 0.05, z + 0.10, "granite_dark")

    # 2) altar
    box(mb, -1.05, 1.05, 0.0, 0.82, -10.25, -9.5, "granite_dark")
    box(mb, -1.12, 1.12, 0.82, 0.90, -10.33, -9.42, "stone_trim")
    box(mb, -0.82, 0.82, 0.10, 0.78, -9.50, -9.46, "red_cloth")
    box(mb, -0.82, 0.82, 0.78, 0.84, -9.50, -9.45, "text_gold")

    # 3) seated Bixia Yuanjun statue (gold, lotus base)
    sx, sy, sz = 0.0, 0.90, -9.86
    blob(mb, (sx, sy + 0.16, sz), 0.60, 0.20, 0.52, "text_gold", seg=10, rings=3, jitter=0.03)
    blob(mb, (sx, sy + 0.58, sz), 0.44, 0.48, 0.33, "text_gold", seg=10, rings=4, jitter=0.05)
    blob(mb, (sx, sy + 0.46, sz + 0.10), 0.38, 0.32, 0.24, "red_cloth", seg=8, rings=3, jitter=0.05)
    blob(mb, (sx, sy + 1.16, sz), 0.19, 0.21, 0.18, "text_gold", seg=9, rings=3, jitter=0.03)
    # crown
    cyl(mb, sx, sz, sy + 1.32, sy + 1.46, 0.16, "text_gold", seg=8, rtop=0.09)
    blob(mb, (sx, sy + 1.52, sz), 0.07, 0.07, 0.07, "text_gold", seg=6, rings=2)
    # halo
    blob(mb, (sx, sy + 1.20, sz - 0.18), 0.40, 0.40, 0.035, "text_gold", seg=12, rings=3, jitter=0.01)
    # arms
    for sgn in (-1, 1):
        tube(mb, [(sx + sgn * 0.34, sy + 0.82, sz), (sx + sgn * 0.46, sy + 0.60, sz + 0.12),
                  (sx + sgn * 0.20, sy + 0.46, sz + 0.28)], [0.10, 0.085, 0.06], "text_gold", sides=6)

    # 4) candles + offering bowls
    for sgn in (-1, 1):
        cyl(mb, sgn * 0.82, -9.66, 0.90, 0.96, 0.10, "bronze", seg=8)
        cyl(mb, sgn * 0.82, -9.66, 0.96, 1.22, 0.035, "red_cloth", seg=6)
        blob(mb, (sgn * 0.82, 1.27, -9.66), 0.035, 0.07, 0.035, "glow", seg=6, rings=3, jitter=0.01)
    blob(mb, (0.0, 0.99, -9.60), 0.20, 0.075, 0.16, "bronze", seg=8, rings=3, jitter=0.02)

    # 5) small bronze incense burner inside
    cyl(mb, 0.0, -8.9, 0.02, 0.42, 0.24, "bronze", seg=10, rtop=0.30)
    for a in (0.4, 2.5, 4.6):
        tube(mb, [(0.18 * math.cos(a), 0.0, -8.9 + 0.18 * math.sin(a)),
                  (0.22 * math.cos(a), 0.28, -8.9 + 0.22 * math.sin(a))], 0.035, "bronze", sides=4)
    box(mb, -0.34, -0.30, 0.42, 0.62, -9.02, -8.78, "bronze")
    box(mb, 0.30, 0.34, 0.42, 0.62, -9.02, -8.78, "bronze")

    # 6) red hanging banners on both side walls near the mouth
    for sgn in (-1, 1):
        box(mb, sgn * 2.05 - 0.02, sgn * 2.05 + 0.02, 1.7, 3.0, -1.8, -0.9, "red_cloth")

    return mb.finalize(coll)


# ---------------------------------------------------------------------------
# Platform, steps, rail, big censer
# ---------------------------------------------------------------------------
def build_platform(coll):
    mb = MB("Platform_Steps_Rail_Censer")
    # platform paving
    box(mb, -5.2, 6.6, -0.5, 0.03, 0.55, 7.65, "pave")
    box(mb, -5.3, 6.7, 0.03, 0.14, 0.55, 0.7, "granite_warm")
    # lower kerb + edge
    box(mb, -5.3, 6.7, -0.4, 0.12, 7.55, 7.7, "granite_dark")
    # stairs
    _stairs_linear(mb, (0.7, 7.7, 0.0), (0.7, 10.7, -2.0), 3.1, 10, "pave", thick=0.14, extra=0.34)
    # cheek walls
    for sgn in (-1, 1):
        tube(mb, [(0.7 + sgn * 1.70, 7.7, 0.05), (0.7 + sgn * 1.70, 10.7, -1.95)], [0.20, 0.20],
             "granite_dark", sides=4, smooth=False)
    # path at the foot of the steps
    box(mb, -0.95, 2.35, -2.45, -2.0, 10.7, 17.0, "pave")
    # stone rails on the platform edges (leave the stair opening)
    _rail(mb, [(-5.1, 0.9), (-5.1, 7.5)], 0.03, h=0.95)
    _rail(mb, [(6.5, 0.9), (6.5, 7.5)], 0.03, h=0.95)
    _rail(mb, [(-5.1, 7.55), (-0.6, 7.55)], 0.03, h=0.95)
    _rail(mb, [(2.1, 7.55), (6.5, 7.55)], 0.03, h=0.95)

    # large bronze censer on the platform (洞前香炉)
    cx, cz = 0.8, 3.4
    box(mb, cx - 0.8, cx + 0.8, 0.03, 0.22, cz - 0.8, cz + 0.8, "granite_dark")
    cyl(mb, cx, cz, 0.42, 1.12, 0.42, "bronze", seg=14, rtop=0.55)
    cyl(mb, cx, cz, 1.12, 1.24, 0.58, "bronze", seg=14, rtop=0.50)
    for a in (0.5, 2.6, 4.7):
        tube(mb, [(cx + 0.36 * math.cos(a), 0.22, cz + 0.36 * math.sin(a)),
                  (cx + 0.46 * math.cos(a), 0.52, cz + 0.46 * math.sin(a))], 0.065, "bronze", sides=5)
    for sgn in (-1, 1):
        box(mb, cx + sgn * 0.55 - 0.06, cx + sgn * 0.55 + 0.06, 1.12, 1.48, cz - 0.06, cz + 0.06, "bronze")
        box(mb, cx + sgn * 0.55 - 0.06, cx + sgn * 0.55 + 0.06, 1.48, 1.56, cz - 0.20, cz + 0.20, "bronze")

    # small stone offering table + two round stools
    box(mb, -3.8, -2.4, 0.03, 0.62, 3.1, 3.8, "granite_dark")
    box(mb, -3.9, -2.3, 0.62, 0.70, 3.0, 3.9, "stone_trim")
    for sx, sz in ((-4.9, 4.3), (-1.7, 4.5)):
        cyl(mb, sx, sz, 0.03, 0.42, 0.24, "granite_warm", seg=10, rtop=0.27)

    return mb.finalize(coll)


# ---------------------------------------------------------------------------
# Inscriptions: 万丈碑 (Qianlong poem) + schematic cave name plaque
# ---------------------------------------------------------------------------
POEM_COLS = ["迥巒抱深凹曦光每獨受", "所以朝陽名名山率常有", "是處闢雲關坦區得數畝",
             "結構寄幽偏瀟灑開窗牖", "歷險欣就夷稍憩復進走", "即景悟為學無窮戒株守"]


def build_inscriptions(coll):
    mb = MB("Inscriptions_Chaoyangdong")

    # ---- 万丈碑: flat inset slab on the east cliff face ----
    cx, cz = 14.3, 1.0
    pw, ph = 11.4, 14.6
    cy = 11.4
    box(mb, cx - pw / 2, cx + pw / 2, cy - ph / 2, cy + ph / 2, cz - 1.1, cz, "inscr")
    # frame
    box(mb, cx - pw / 2 - 0.30, cx + pw / 2 + 0.30, cy + ph / 2, cy + ph / 2 + 0.32, cz - 1.25, cz + 0.10, "granite_dark")
    box(mb, cx - pw / 2 - 0.30, cx - pw / 2, cy - ph / 2, cy + ph / 2, cz - 1.25, cz + 0.10, "granite_dark")
    box(mb, cx + pw / 2, cx + pw / 2 + 0.30, cy - ph / 2, cy + ph / 2, cz - 1.25, cz + 0.10, "granite_dark")
    box(mb, cx - pw / 2 - 0.30, cx + pw / 2 + 0.30, cy - ph / 2 - 0.32, cy - ph / 2, cz - 1.25, cz + 0.10, "granite_dark")
    # 6 columns × 10 chars (right-to-left, top-to-bottom)
    col_x = [cx + 3.55, cx + 2.13, cx + 0.71, cx - 0.71, cx - 2.13, cx - 3.55]
    for cxx, col in zip(col_x, POEM_COLS):
        add_text_column(mb, col, 0.98, (cxx, cy, cz + 0.045), (1, 0, 0), (0, 1, 0), (0, 0, 1),
                        "text_dark", font=FONT_KAI, step=1.32, extrude=0.035)
    add_text_column(mb, "乾隆戊辰春仲御筆", 0.46, (cx - 5.12, cy + 1.6, cz + 0.045),
                    (1, 0, 0), (0, 1, 0), (0, 0, 1), "text_dark", font=FONT_KAI, step=0.58, extrude=0.025)

    # ---- cave-name plaque: schematic, explicitly not an attested ancient carving ----
    px, py, pz = 0.0, 5.05, 0.85
    box(mb, px - 0.48, px + 0.48, py - 0.92, py + 0.92, pz - 0.35, pz, "inscr")
    add_text_column(mb, "朝陽洞", 0.54, (px, py, pz + 0.03), (1, 0, 0), (0, 1, 0), (0, 0, 1),
                    "text_red", font=FONT_KAI, step=0.60, extrude=0.02)
    return mb.finalize(coll)


# ---------------------------------------------------------------------------
# Rocks, vegetation
# ---------------------------------------------------------------------------
def build_rocks(coll):
    mb = MB("Rocks_Chaoyangdong")
    rng = random.Random(66031)
    mats = ["cliff_plain", "granite_warm", "granite_dark", "granite"]
    # arch-mouth rock rim (hides the grid-cut opening edge)
    rim = [(-2.55, 0.5), (-2.72, 1.25), (-2.62, 2.0), (-2.35, 2.75), (-1.85, 3.45), (-1.15, 3.95),
           (-0.35, 4.22), (0.45, 4.2), (1.2, 3.95), (1.9, 3.45), (2.4, 2.75), (2.68, 2.0),
           (2.76, 1.25), (2.58, 0.5)]
    for i, (rx, ry) in enumerate(rim):
        s = rng.uniform(0.45, 0.78)
        rock(mb, (rx + rng.uniform(-0.1, 0.1), ry, facade_z(rx, ry) + 0.22), (s, s * 0.9, s * 0.8),
             mats[i % 3], rng, seg=7, rings=4, smooth=False, jitter=0.2)
    # boulders at the cliff foot left / right of the mouth
    foot = [(-4.6, 0.55, 0.2, 1.6, 1.4, 1.2), (-6.6, 0.9, 0.7, 2.2, 2.0, 1.9), (-8.0, 1.0, 0.5, 2.6, 2.4, 2.2),
            (4.8, 0.6, 0.15, 1.4, 1.2, 1.1), (6.2, 0.85, 0.5, 2.0, 1.8, 1.7), (7.9, 0.95, 0.5, 2.4, 2.2, 2.0),
            (-3.6, 0.4, 1.2, 1.0, 0.8, 1.0), (3.7, 0.4, 1.1, 1.0, 0.8, 1.0),
            (-10.0, 0.7, 2.0, 2.4, 2.2, 2.2), (10.2, 0.7, 2.0, 2.2, 2.0, 2.0),
            (-12.5, 0.0, 4.2, 2.0, 1.8, 1.9), (13.2, -0.2, 4.6, 2.0, 1.8, 1.9),
            (-4.2, -1.2, 9.0, 1.6, 1.4, 1.5), (3.8, -1.2, 9.2, 1.6, 1.4, 1.5),
            (8.2, -1.5, 11.2, 1.8, 1.6, 1.7), (-7.4, -1.3, 11.0, 1.8, 1.6, 1.7)]
    for i, (x, y, z, sx, sy, sz) in enumerate(foot):
        rock(mb, (x, y, z), (sx, sy, sz), mats[i % 4], rng, seg=8, rings=4, smooth=False,
             jitter=0.22, yaw=rng.uniform(-0.4, 0.4))
    # scattered small rocks on the foreground slopes
    for k in range(28):
        x = rng.uniform(-22, 22); z = rng.uniform(2.0, 22)
        if -6.0 < x < 7.5 and z < 11.5:
            continue
        y = fg_y(x, z)
        s = rng.uniform(0.4, 1.3)
        rock(mb, (x, y + s * 0.3, z), (s, s * 0.7, s * 0.85), mats[k % 4], rng, seg=7, rings=3,
             smooth=False, jitter=0.24)
    return mb.finalize(coll)


def _blocked_tree(x, z):
    if -8.5 < x < 23.0 and z < 22.0:
        return True
    if -7.0 < x < 22.0 and z < 2.0:
        return True
    return False


def build_vegetation(coll):
    rng = random.Random(20261219)
    mb = MB("Vegetation_Trunks")
    nb = NeedleBuilder()

    # foreground feature pines (left and right; avoid the stele face and the hero axis)
    fore = [(-8.8, 3.6, 7.2, True), (-11.5, 8.0, 8.4, False), (-7.4, 12.8, 6.8, True),
            (-16.5, 5.0, 8.0, True), (-19.5, 13.0, 7.6, True), (21.5, 18.0, 7.8, True),
            (23.0, 5.0, 7.0, False), (-22.5, 20.0, 7.4, False)]
    for (x, z, h, light) in fore:
        add_simple_pine(mb, nb, x, fg_y(x, z), z, h, rng, light=light, detail=1.15)

    # pines on the cliff top (hilltop): silhouette above the cliff edge
    for (x, z, h, light) in [(-10.0, -3.0, 7.5, True), (-4.0, -2.6, 8.0, False), (2.5, -3.2, 7.2, True),
                              (8.5, -4.4, 8.2, False), (15.0, -3.0, 7.4, True), (20.5, -5.0, 7.8, False),
                              (-16.5, -4.8, 7.6, False), (-21.0, -6.5, 7.2, True), (24.0, -8.0, 7.6, True),
                              (-6.0, -8.5, 8.5, True), (8.0, -9.5, 8.2, False), (18.0, -11.0, 8.4, True),
                              (1.0, -12.5, 8.0, False)]:
        add_simple_pine(mb, nb, x, hill_y(x, z) - 0.2, z, h, rng, light=light, detail=1.0)

    # random foreground pines
    count = 0; tries = 0
    while count < 26 and tries < 700:
        tries += 1
        x = rng.uniform(-23, 23); z = rng.uniform(1.5, 22.5)
        if _blocked_tree(x, z):
            continue
        y = fg_y(x, z)
        add_simple_pine(mb, nb, x, y, z, rng.uniform(4.5, 8.2), rng, light=(rng.random() < 0.26), detail=0.9)
        count += 1

    # leafy trees and autumn accents
    count = 0; tries = 0
    while count < 12 and tries < 400:
        tries += 1
        x = rng.uniform(-22, 22); z = rng.uniform(2.0, 22.0)
        if _blocked_tree(x, z):
            continue
        add_leaf_tree(mb, nb, x, fg_y(x, z), z, rng.uniform(4.0, 7.0), rng, spread=1.0)
        count += 1

    for (x, z, h) in [(-9.5, 6.8, 4.8), (21.8, 13.0, 4.8), (18.0, 22.0, 4.6), (-13.5, 16.0, 4.6)]:
        add_autumn_tree(mb, nb, x, fg_y(x, z), z, h, rng)

    # shrubs at the platform edges / slopes
    count = 0; tries = 0
    while count < 40 and tries < 400:
        tries += 1
        x = rng.uniform(-16, 16); z = rng.uniform(1.0, 20.0)
        if _blocked_tree(x, z):
            continue
        y = fg_y(x, z)
        s = rng.uniform(0.45, 0.95)
        mat = "leaf_green" if rng.random() < 0.6 else "leaf_dark"
        add_spray(nb, (x, y + s * 0.5, z), s * 1.15, rng.uniform(0, math.pi), mat, tilt=0.1)
        add_flat_card(nb, (x, y + s * 0.6, z), s * 1.25, rng.uniform(0, math.pi), mat, tilt=0.3)
        count += 1

    mb.finalize(coll)
    nb.finalize(coll)


def build_cave_light():
    # render-only fill so the shrine reads in EEVEE evidence renders (export_lights=False)
    ld = bpy.data.lights.new("CaveFill", "POINT")
    ld.energy = 95.0
    ld.color = (1.0, 0.82, 0.62)
    ld.shadow_soft_size = 1.2
    ob = bpy.data.objects.new("CaveFill", ld)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = (0.0, 2.2, -6.4)


CAMERAS = [
    dict(id="hero", name="朝阳洞 · 御风崖与万丈碑（南望北）",
         position=[1.5, 3.0, 21.5], target=[3.0, 6.2, 1.0], fov=62),
    dict(id="cave_front", name="朝阳洞洞口与洞前平台",
         position=[0.2, 1.5, 9.0], target=[0.0, 2.0, 0.5], fov=52),
    dict(id="interior", name="朝阳洞内 · 碧霞元君神龛与线刻",
         position=[0.0, 1.45, -0.2], target=[0.0, 1.8, -10.2], fov=62),
    dict(id="stele", name="万丈碑 · 乾隆《咏朝阳洞》诗刻",
         position=[14.0, 13.0, 22.0], target=[14.3, 11.6, 1.0], fov=50),
    dict(id="overview", name="朝阳洞与御风崖 · 东南俯瞰",
         position=[15.0, 23.0, 23.0], target=[4.0, 8.0, 0.0], fov=56),
]


def build():
    c = new_coll("chaoyangdong")
    build_terrain(c)
    build_cliff(c)
    build_tunnel(c)
    build_shrine(c)
    build_platform(c)
    build_inscriptions(c)
    build_rocks(c)
    build_vegetation(c)
    build_cave_light()
    return {"cameras": CAMERAS, "defaultCamera": "hero",
            "originNote": "局部米制坐标：+X 东、+Y 上、+Z 南。原点在朝阳洞洞口中心、洞前平台地面（y=0，海拔约 1000 m）；洞口朝南，洞深约 11 m；御风崖立面约 z≈0.3，崖顶 y≈20.8；万丈碑在洞口东侧崖面（x≈14.3，y≈11.4）。",
            "orbit": {"target": [2.0, 5.5, 0.0], "minDistance": 2.0, "maxDistance": 130.0}}