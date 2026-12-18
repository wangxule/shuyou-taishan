# -*- coding: utf-8 -*-
"""五大夫松 — 五大夫松石坊 · 五松亭 · 两株古松 · 飞来石 · 乾隆诗刻（节录）.

World: +X east, +Y up, +Z south, metres.  Origin: 五大夫松石坊 中心柱脚；y=0 为坊前地面 (海拔约 914 m)。
五松亭台地 y≈1.55；石坊在 z=+7；五松亭在 z≈-6.4。
"""
import math, random
import bpy
from kit import *
from build_yunbuqiao import _inscr_slab, _text_plane, _stairs_linear, _rail, _boxmask

ID = "wudafusong"
STONE_GATE_Z = 7.0
HALL_CZ = -6.4
TERRACE_Y = 1.55


# ---------------------------------------------------------------------------
# Terrain
# ---------------------------------------------------------------------------
def path_y(z):
    if z >= 16.0:
        return -1.4 - 0.06 * (z - 16.0)
    if z >= 7.0:
        return -1.4 * (z - 7.0) / 9.0
    if z >= 2.2:
        return TERRACE_Y * (7.0 - z) / 4.8
    return TERRACE_Y + 0.24 * max(0.0, -11.2 - z)


def terrain_y(x, z):
    ax = abs(x)
    base = path_y(z)
    side = 0.085 * max(0.0, ax - 7.5) ** 1.55 * (1.18 if x < 0 else 0.85)
    h = base + side
    # corridor flatten south of the terrace
    mc = (1.0 - smoothstep(2.5, 4.4, ax)) * smoothstep(2.0, 3.2, z)
    h = h * (1 - mc) + base * mc
    flat = mc
    # terrace
    mt = _boxmask(x, z, -11.0, 11.0, -11.2, 2.5, 0.7)
    h = h * (1 - mt) + TERRACE_Y * mt
    flat = max(flat, mt)
    # 飞来石 pad (west of gate)
    mf = _boxmask(x, z, -8.4, -2.8, 8.6, 13.0, 0.8)
    h = h * (1 - mf) + (-0.5) * mf
    flat = max(flat, mf)
    # plateau in front of the gate
    mg = _boxmask(x, z, -3.6, 3.6, 5.8, 8.4, 0.7)
    h = h * (1 - mg) + 0.02 * mg
    flat = max(flat, mg)
    rough = 1.0 - min(1.0, flat)
    h += rough * (0.8 * (fbm(x * 0.25, z * 0.25, 4, 3.1) - 0.5) + 0.45 * (ridge(x * 0.65, z * 0.65, 3, 8.6) - 0.5))
    return h


def terrain_col(x, z, y):
    t = 0.75 + 0.28 * (fbm(x * 0.2 + 2.0, z * 0.2 + 7.0, 3, 4.8) - 0.5)
    moss = smoothstep(0.46, 0.82, fbm(x * 0.14 + 1.0, z * 0.14 + 3.0, 3, 11.3))
    r = t * (1 - 0.16 * moss); g = t * (1 + 0.01 * moss); b = t * (1 - 0.22 * moss)
    return (max(0.5, min(1.0, r)), max(0.5, min(1.0, g)), max(0.5, min(1.0, b)))


def build_terrain(coll):
    mb = MB("Terrain_Wudafusong_Slope")
    xs = [-26.0 + 0.70 * i for i in range(75)]
    zs = [-27.0 + 0.70 * j for j in range(72)]
    if xs[-1] < 26.0:
        xs.append(26.0)
    if zs[-1] < 23.0:
        zs.append(23.0)
    Y = [[terrain_y(x, z) for z in zs] for x in xs]
    for i in range(len(xs) - 1):
        for j in range(len(zs) - 1):
            p00 = (xs[i], Y[i][j], zs[j]); p01 = (xs[i], Y[i][j + 1], zs[j + 1])
            p11 = (xs[i + 1], Y[i + 1][j + 1], zs[j + 1]); p10 = (xs[i + 1], Y[i + 1][j], zs[j])
            uv = [(xs[i] / 4.0, zs[j] / 4.0), (xs[i] / 4.0, zs[j + 1] / 4.0),
                  (xs[i + 1] / 4.0, zs[j + 1] / 4.0), (xs[i + 1] / 4.0, zs[j] / 4.0)]
            cols = [terrain_col(xs[i], zs[j], Y[i][j]), terrain_col(xs[i], zs[j + 1], Y[i][j + 1]),
                    terrain_col(xs[i + 1], zs[j + 1], Y[i + 1][j + 1]), terrain_col(xs[i + 1], zs[j], Y[i + 1][j])]
            mb.quad(p00, p01, p11, p10, "terrain", smooth=True, cols=cols, uv=uv)
    return mb.finalize(coll)


# ---------------------------------------------------------------------------
# Roof helper: hip / hip-and-gable-like grey tile roof with upturned eaves
# ---------------------------------------------------------------------------
def roof_hip(mb, cx, cz, W, D, y_eave, y_ridge, ridge_w=None, mat="roof",
             upturn=0.32, out=0.22, hip_tubes=True, ridge_mat="granite_warm"):
    hw = W / 2.0; hd = D / 2.0
    if ridge_w is None:
        ridge_w = W * 0.46
    hrw = ridge_w / 2.0
    SE = (cx + hw + out, y_eave + upturn, cz + hd + out)
    SW = (cx - hw - out, y_eave + upturn, cz + hd + out)
    NE = (cx + hw + out, y_eave + upturn, cz - hd - out)
    NW = (cx - hw - out, y_eave + upturn, cz - hd - out)
    RL = (cx - hrw, y_ridge, cz); RR = (cx + hrw, y_ridge, cz)
    # front / back slopes
    quad_h(mb, SW, SE, RR, RL, mat, (0, 1, 0), smooth=True)
    quad_h(mb, NE, NW, RL, RR, mat, (0, 1, 0), smooth=True)
    # end hips
    tri_h(mb, SE, NE, RR, mat, (0, 1, 0), smooth=True)
    tri_h(mb, NW, SW, RL, mat, (0, 1, 0), smooth=True)
    # eave fascia
    for (a, b) in ((SW, SE), (SE, NE), (NE, NW), (NW, SW)):
        mx = (a[0] + b[0]) / 2; my = (a[1] + b[1]) / 2 - 0.10; mz = (a[2] + b[2]) / 2
        ex = b[0] - a[0]; ez = b[2] - a[2]
        L = math.hypot(ex, ez) or 1.0
        ux = (ex / L, 0, ez / L); uz = (-ez / L, 0, ex / L)
        obox(mb, (mx, my, mz), ux, (0, 1, 0), uz, L / 2 + 0.03, 0.11, 0.09, "granite_dark")
    # ridge beam
    box(mb, cx - hrw - 0.20, cx + hrw + 0.20, y_ridge - 0.05, y_ridge + 0.24, cz - 0.17, cz + 0.17, ridge_mat)
    # hip ridges (eaves corner -> ridge end)
    if hip_tubes:
        for (a, b) in ((SE, RR), (NE, RR), (SW, RL), (NW, RL)):
            tube(mb, [a, b], [0.075, 0.06], ridge_mat, sides=5)
    # ridge-end ornaments (upturned chiwen-like stone tips)
    for sx in (-1, 1):
        xr = cx + sx * (hrw + 0.16)
        tube(mb, [(xr, y_ridge + 0.12, cz), (xr + sx * 0.16, y_ridge + 0.42, cz)], [0.13, 0.045], ridge_mat, sides=5)
    return RR, RL


# ---------------------------------------------------------------------------
# 五大夫松石坊 (stone archway, 1984 重修的形制: 二柱一间 + 石顶)
# ---------------------------------------------------------------------------
def build_stone_gate(coll):
    mb = MB("Wudafusong_StoneGate")
    cx, cz = 0.0, STONE_GATE_Z
    y0 = 0.0
    for sx in (-1, 1):
        gx = cx + sx * 1.55
        box(mb, gx - 0.42, gx + 0.42, y0, y0 + 0.34, cz - 0.56, cz + 0.56, "granite_dark")
        box(mb, gx - 0.32, gx + 0.32, y0 + 0.34, y0 + 0.58, cz - 0.42, cz + 0.42, "granite_warm")
        box(mb, gx - 0.25, gx + 0.25, y0 + 0.58, y0 + 3.42, cz - 0.23, cz + 0.23, "granite")
        # 抱鼓石 / 戗石
        for ssz in (-1, 1):
            blob(mb, (gx, y0 + 0.64, cz + ssz * 0.42), 0.26, 0.36, 0.20, "granite_warm", seg=8, rings=3, jitter=0.04)
        # side stone wing wall stub
        box(mb, gx + sx * 0.25, gx + sx * 0.95, y0, y0 + 1.05, cz - 0.14, cz + 0.14, "granite_dark")
        box(mb, gx + sx * 0.22, gx + sx * 1.02, y0 + 1.05, y0 + 1.17, cz - 0.19, cz + 0.19, "granite_warm")
    # lintel + plaque band
    box(mb, cx - 2.06, cx + 2.06, y0 + 2.86, y0 + 3.42, cz - 0.21, cz + 0.21, "granite_warm")
    box(mb, cx - 1.42, cx + 1.42, y0 + 2.94, y0 + 3.38, cz + 0.21, cz + 0.25, "granite_warm")
    # 五大夫松 — traditional right-to-left: displayed 松 夫 大 五
    add_text_mb(mb, "松夫大五", 0.40, (cx, y0 + 3.17, cz + 0.275),
                (1, 0, 0), (0, 1, 0), (0, 0, 1), "text_red", font=FONT_KAI,
                extrude=0.012, spacing=1.24)
    # 五斗 + eave band
    box(mb, cx - 2.22, cx + 2.22, y0 + 3.42, y0 + 3.66, cz - 0.30, cz + 0.30, "granite")
    for ux in (-1.55, -0.78, 0.0, 0.78, 1.55):
        box(mb, cx + ux - 0.19, cx + ux + 0.19, y0 + 3.66, y0 + 3.87, cz - 0.20, cz + 0.20, "granite_dark")
        box(mb, cx + ux - 0.26, cx + ux + 0.26, y0 + 3.87, y0 + 4.02, cz - 0.27, cz + 0.27, "granite")
    # small stone roof (eave 4.02, ridge 4.66)
    roof_hip(mb, cx, cz, 4.85, 2.1, y0 + 4.02, y0 + 4.66, ridge_w=1.35, mat="granite_warm",
             upturn=0.20, out=0.16, hip_tubes=True)
    # three stone finials on the ridge (as in wudafusong-1)
    for fx, fh in ((0.0, 0.62), (-0.78, 0.5), (0.78, 0.5)):
        cyl(mb, cx + fx, cz, y0 + 4.72, y0 + 4.84, 0.14, "granite_warm", seg=8, rtop=0.10)
        blob(mb, (cx + fx, y0 + 4.84 + fh * 0.52, cz), 0.13, fh * 0.52, 0.13, "granite_warm", seg=8, rings=3, jitter=0.02)
        cyl(mb, cx + fx, cz, y0 + 4.84 + fh * 0.9, y0 + 4.84 + fh * 1.12, 0.05, "granite_warm", seg=6, rtop=0.02)
    return mb.finalize(coll)


# ---------------------------------------------------------------------------
# 五松亭 hall
# ---------------------------------------------------------------------------
def build_hall(coll):
    mb = MB("Wusongting_Hall")
    cx = 0.0; cz = HALL_CZ
    W = 13.4; D = 7.8
    floor = TERRACE_Y + 0.56
    # stone platform
    box(mb, cx - 8.0, cx + 8.0, TERRACE_Y - 0.2, floor, cz - D / 2 - 1.25, cz + D / 2 + 1.25, "granite_dark")
    box(mb, cx - 8.12, cx + 8.12, floor - 0.12, floor + 0.02, cz - D / 2 - 1.37, cz + D / 2 + 1.37, "stone_trim")
    # platform top paving (slightly raised)
    box(mb, cx - 7.7, cx + 7.7, floor, floor + 0.03, cz - D / 2 - 0.95, cz + D / 2 + 0.95, "pave")
    # front steps (3)
    zf = cz + D / 2 + 1.25
    _stairs_linear(mb, (cx, zf, TERRACE_Y), (cx, zf + 1.15, floor), 3.6, 4, "pave", thick=0.12, extra=0.28)
    # hall body: red wall box set back from the front colonnade
    bt = floor + 3.25
    box(mb, cx - 5.85, cx + 5.85, floor, bt, cz - D / 2 + 0.35, cz + D / 2 - 0.75, "redwall")
    # colonnade front: 6 columns
    colx = [-5.65, -3.39, -1.13, 1.13, 3.39, 5.65]
    zc = cz + D / 2 - 0.42
    for px in colx:
        cyl(mb, cx + px, zc, floor, floor + 0.22, 0.32, "granite_dark", seg=10)
        cyl(mb, cx + px, zc, floor + 0.22, floor + 4.18, 0.235, "redcol", seg=10)
        cyl(mb, cx + px, zc, floor + 4.18, floor + 4.32, 0.30, "redcol", seg=10)
    # side walls closing the colonnade
    for sx in (-1, 1):
        box(mb, cx + sx * 5.86, cx + sx * 6.12, floor, floor + 4.3, cz + D / 2 - 0.75, cz + D / 2 - 0.42, "redwall")
    # front bays: lattice windows / doors
    for k in range(5):
        xa = colx[k] + 0.32; xb = colx[k + 1] - 0.32
        z1 = cz + D / 2 - 0.72; z2 = z1 + 0.06
        if k in (1, 2, 3):
            # door: dark opening, lower panel, lattice upper
            box(mb, cx + xa, cx + xb, floor, floor + 2.55, z1, z2 + 0.02, "dark_open")
            box(mb, cx + xa, cx + xb, floor, floor + 0.72, z2 + 0.02, z2 + 0.07, "redcol")
            for bx in (0.25, 0.5, 0.75):
                xx = cx + xa + (xb - xa) * bx
                box(mb, xx - 0.025, xx + 0.025, floor + 0.72, floor + 2.55, z2 + 0.05, z2 + 0.09, "redcol")
            for by in (1.05, 1.5, 1.95, 2.4):
                box(mb, cx + xa, cx + xb, floor + by, floor + by + 0.05, z2 + 0.05, z2 + 0.09, "redcol")
            # threshold
            box(mb, cx + xa, cx + xb, floor, floor + 0.16, z2 + 0.02, z2 + 0.10, "granite_warm")
        else:
            # lattice window
            ylo = floor + 1.02; yhi = floor + 2.62
            box(mb, cx + xa, cx + xb, ylo, yhi, z1, z2 + 0.02, "dark_open")
            for bx in (0.2, 0.4, 0.6, 0.8):
                xx = cx + xa + (xb - xa) * bx
                box(mb, xx - 0.025, xx + 0.025, ylo, yhi, z2 + 0.05, z2 + 0.09, "redcol")
            for by in (1.25, 1.55, 1.85, 2.15, 2.45):
                box(mb, cx + xa, cx + xb, floor + by, floor + by + 0.045, z2 + 0.05, z2 + 0.09, "redcol")
            box(mb, cx + xa, cx + xb, floor + 0.62, ylo, z2 + 0.02, z2 + 0.07, "redcol")
    # beams / bands
    box(mb, cx - 6.05, cx + 6.05, floor + 4.3, floor + 4.66, zc - 0.24, zc + 0.24, "redcol")
    box(mb, cx - 6.05, cx + 6.05, floor + 4.44, floor + 4.56, zc + 0.24, zc + 0.28, "text_gold")
    # simplified dougong blocks under the eave
    for i, px in enumerate(colx):
        for j in range(2 if i < len(colx) - 1 else 1):
            xb = px + (0.56 if j == 1 else 0.0) + (0.28 if j == 0 and i < 5 else 0.0)
            if i == 5 and j == 0:
                continue
            bx = cx + xb
            box(mb, bx - 0.30, bx + 0.30, floor + 4.66, floor + 4.86, zc - 0.30, zc + 0.30, "redcol")
            box(mb, bx - 0.42, bx + 0.42, floor + 4.86, floor + 5.02, zc - 0.42, zc + 0.42, "redcol")
    # eave fascia
    box(mb, cx - 6.65, cx + 6.65, floor + 5.02, floor + 5.16, cz + D / 2 - 0.1, cz + D / 2 + 0.1, "redcol")
    # roof
    eave = floor + 5.28
    ridge = eave + 2.55
    roof_hip(mb, cx, cz, W + 2.6, D + 2.3, eave, ridge, ridge_w=6.4, mat="roof", upturn=0.42, out=0.35)
    # 五松亭 plaque above the centre door (name from official 古建筑; 悬匾未证, 示意)
    pz = cz + D / 2 + 0.14
    box(mb, cx - 1.02, cx + 1.02, floor + 4.28, floor + 4.94, pz, pz + 0.10, "plaque_dark")
    box(mb, cx - 1.09, cx + 1.09, floor + 4.22, floor + 4.30, pz - 0.02, pz + 0.12, "text_gold")
    box(mb, cx - 1.09, cx + 1.09, floor + 4.92, floor + 5.00, pz - 0.02, pz + 0.12, "text_gold")
    for i, ch in enumerate("亭松五"):   # right-to-left reads 五松亭
        add_text_mb(mb, ch, 0.42, (cx - 0.66 + i * 0.66, floor + 4.61, pz + 0.115),
                    (1, 0, 0), (0, 1, 0), (0, 0, 1), "text_gold", font=FONT_KAI, extrude=0.012)
    return mb.finalize(coll)


# ---------------------------------------------------------------------------
# 五松亭 side hall (east, smaller 3-bay) — from the aerial photo wudafusong-2
# ---------------------------------------------------------------------------
def build_side_hall(coll):
    mb = MB("Wusongting_SideHall")
    cx, cz = 10.6, -9.0
    W = 5.6; D = 4.4
    floor = TERRACE_Y + 0.34
    box(mb, cx - W / 2 - 1.1, cx + W / 2 + 1.1, TERRACE_Y - 0.2, floor, cz - D / 2 - 0.9, cz + D / 2 + 0.9, "granite_dark")
    box(mb, cx - W / 2 - 0.8, cx + W / 2 + 0.8, floor, floor + 0.03, cz - D / 2 - 0.6, cz + D / 2 + 0.6, "pave")
    bt = floor + 2.7
    box(mb, cx - W / 2 + 0.25, cx + W / 2 - 0.25, floor, bt, cz - D / 2 + 0.2, cz + D / 2 - 0.35, "redwall")
    for px in (-W / 2 + 0.35, -W / 6, W / 6, W / 2 - 0.35):
        cyl(mb, cx + px, cz + D / 2 - 0.15, floor, bt + 0.75, 0.15, "redcol", seg=8)
    for k in range(3):
        xa = cx - W / 2 + 0.45 + k * (W - 0.9) / 3 + 0.15
        xb = xa + (W - 0.9) / 3 - 0.3
        box(mb, xa, xb, floor, floor + 2.25, cz + D / 2 - 0.45, cz + D / 2 - 0.38, "dark_open")
        box(mb, xa, xb, floor + 0.7, floor + 0.76, cz + D / 2 - 0.36, cz + D / 2 - 0.32, "redcol")
    eave = bt + 0.78
    ridge = eave + 1.9
    roof_hip(mb, cx, cz, W + 1.5, D + 1.6, eave, ridge, ridge_w=2.6, mat="roof", upturn=0.25, out=0.20)
    return mb.finalize(coll)


# ---------------------------------------------------------------------------
# Stones, stairs, walls, stele
# ---------------------------------------------------------------------------
def build_paving(coll):
    mb = MB("Paving_Stairs_Walls")
    # approach path from the south (z 16 → 7)
    _stairs_linear(mb, (0.0, 16.4, path_y(16.4)), (0.0, 7.9, 0.0), 3.1, 13, "pave", thick=0.14, extra=0.34)
    # gate → terrace
    _stairs_linear(mb, (0.0, 6.8, 0.0), (0.0, 2.35, TERRACE_Y), 3.0, 9, "pave", thick=0.15, extra=0.34)
    # landing in front of the gate
    box(mb, -3.0, 3.0, -0.35, 0.03, 5.9, 8.0, "pave")
    # terrace top paving (flat area, terrain is 1.55)
    box(mb, -10.9, 10.9, 1.35, 1.55, -11.1, 2.45, "pave")
    # balustrade of the terrace along its west and east edges (short runs; leave stair gaps)
    _rail(mb, [(-10.8, 2.3), (-10.8, -3.2)], 1.55, h=0.92)
    _rail(mb, [(10.8, 2.3), (10.8, -6.4)], 1.55, h=0.92)
    _rail(mb, [(2.5, 2.45), (7.5, 2.45)], 1.55, h=0.92)
    _rail(mb, [(-7.5, 2.45), (-2.5, 2.45)], 1.55, h=0.92)
    # retaining wall north of the terrace (behind the hall)
    box(mb, -11.4, 13.4, 0.9, 3.4, -12.3, -11.25, "granite_dark")
    box(mb, -11.5, 13.5, 3.4, 3.62, -12.4, -11.15, "granite_warm")
    # west retaining wall
    box(mb, -11.6, -11.05, 0.6, 2.5, -11.5, 2.5, "granite_dark")
    box(mb, -11.7, -10.95, 2.5, 2.72, -11.6, 2.6, "granite_warm")
    # east lower wall
    box(mb, 11.05, 11.6, 1.0, 2.4, -7.0, 2.5, "granite_dark")
    box(mb, 10.95, 11.7, 2.4, 2.62, -7.1, 2.6, "granite_warm")
    # small kerb / step along the terrace front
    box(mb, -10.9, -2.6, 1.42, 1.56, 2.42, 2.55, "granite_warm")
    box(mb, 2.6, 10.9, 1.42, 1.56, 2.42, 2.55, "granite_warm")
    return mb.finalize(coll)


def build_stele(coll):
    mb = MB("Stele_Qianlong_Poem")
    cx, cz = -4.9, 0.7
    yaw = 0.05
    # pedestal
    box(mb, cx - 0.85, cx + 0.85, 1.55, 1.95, cz - 0.42, cz + 0.42, "granite_dark")
    # slab
    _inscr_slab(mb, cx, 3.25, cz, 1.42, 2.5, yaw=yaw, thick=0.22)
    box(mb, cx - 0.78, cx + 0.78, 4.5, 4.68, cz - 0.20, cz + 0.20, "granite_warm")
    ca, sa = math.cos(yaw), math.sin(yaw)
    ax = (ca, 0, -sa); ay = (0, 1, 0); az = (sa, 0, ca)
    lines = ["何人補署大夫名", "五老須眉宛笑迎", "即此今兮即此昔", "抑為辱也抑為榮"]
    offs = [0.42, 0.14, -0.14, -0.42]
    for off, line in zip(offs, lines):
        add_text_column(mb, line, 0.165, (cx + ax[0] * off + az[0] * 0.125, 3.32, cz + ax[2] * off + az[2] * 0.125),
                         ax, ay, az, "text_dark", font=FONT_KAI, step=0.215, extrude=0.012)
    add_text_column(mb, "御製詠五大夫松節錄", 0.085,
                    (cx + ax[0] * (-0.68) + az[0] * 0.125, 3.45, cz + ax[2] * (-0.68) + az[2] * 0.125),
                    ax, ay, az, "text_dark", font=FONT_KAI, step=0.115, extrude=0.008)
    add_text_mb(mb, "乾隆戊辰御筆", 0.075, (cx + az[0] * 0.125, 2.35, cz + az[2] * 0.125),
                ax, ay, az, "text_dark", font=FONT_KAI, extrude=0.008)
    return mb.finalize(coll)


def build_feilaishi(coll):
    """飞来石 boulder + red inscription (right-to-left, per wudafusong-1 photo)."""
    mb = MB("Feilaishi_Boulder")
    rng = random.Random(3301)
    # rock body
    rock(mb, (-5.9, 0.75, 10.9), (2.9, 2.0, 2.3), "cliff_plain", rng, seg=12, rings=6, smooth=False, jitter=0.15, yaw=0.2)
    rock(mb, (-7.2, 0.0, 11.6), (1.8, 1.2, 1.8), "cliff_plain", rng, seg=9, rings=4, smooth=False, jitter=0.2)
    rock(mb, (-4.1, 0.1, 11.3), (1.3, 0.9, 1.4), "granite_dark", rng, seg=8, rings=4, smooth=False, jitter=0.2)
    # flat inscribed face, leaning slightly back
    cx, cy, cz = -5.75, 1.15, 12.45
    yaw = 0.16
    _inscr_slab(mb, cx, cy, cz, 2.65, 1.4, yaw=yaw, thick=0.42)
    _text_plane(mb, "石來飛", 0.72, cx, cy, cz, yaw, "text_red", spacing=1.28, offset=0.25)
    # small rock base
    rock(mb, (-5.7, -0.5, 12.3), (2.0, 0.8, 1.2), "cliff_plain", rng, seg=8, rings=4, smooth=False, jitter=0.2)
    return mb.finalize(coll)


def build_rocks(coll):
    mb = MB("Rocks_Wudafusong")
    rng = random.Random(5519)
    mats = ["cliff_plain", "granite_warm", "granite_dark", "granite"]
    spots = [
        (-10.2, 3.6, -2.4, 2.2, 2.0, 2.1),
        (-13.6, 4.8, 0.2, 2.8, 2.8, 2.6), (14.3, 5.0, -3.0, 2.6, 2.5, 2.4),
        (-8.9, 2.8, 8.4, 1.8, 1.6, 1.6), (8.9, 3.0, 8.9, 1.6, 1.5, 1.5),
        (-14.0, 5.5, -8.5, 2.9, 2.7, 2.6), (15.5, 5.6, -8.0, 2.8, 2.6, 2.5),
        (-12.0, 6.2, -14.0, 2.8, 2.6, 2.5), (13.5, 6.4, -14.5, 2.8, 2.6, 2.5),
        (-3.9, 2.6, 10.4, 1.3, 1.1, 1.2), (5.4, 2.9, 10.2, 1.4, 1.3, 1.2),
        (8.4, 1.6, 12.9, 1.2, 1.0, 1.1), (-8.2, 1.2, 13.2, 1.4, 1.2, 1.3),
        (16.0, 6.0, 4.0, 2.0, 1.9, 1.8), (-15.5, 6.4, 5.0, 2.1, 2.0, 1.9),
    ]
    for i, (x, _y, z, sx, sy, sz) in enumerate(spots):
        yy = terrain_y(x, z) + sy * 0.42
        rock(mb, (x, yy, z), (sx, sy, sz), mats[i % 4], rng, seg=8, rings=4, smooth=False,
             jitter=0.22, yaw=rng.uniform(-0.5, 0.5))
    return mb.finalize(coll)


# ---------------------------------------------------------------------------
# Hero pines
# ---------------------------------------------------------------------------
def hero_pine(mb, nb, x, y, z, h, rng, lean=(-0.15, 0.05), spread=1.0, seed=0):
    base = y - 0.35
    n = 7
    tp = []
    for i in range(n):
        t = i / (n - 1)
        tp.append((x + lean[0] * h * t + 0.16 * math.sin(t * 3.0 + seed),
                   base + h * 0.80 * t,
                   z + lean[1] * h * t + 0.14 * math.sin(t * 2.5 + seed * 1.7)))
    radii = [0.072 * h, 0.062 * h, 0.053 * h, 0.046 * h, 0.038 * h, 0.030 * h, 0.022 * h]
    tube(mb, tp, radii, "bark", sides=8)
    # root flare
    for k in range(5):
        a = 2 * math.pi * k / 5 + 0.3
        tube(mb, [(x, base + 0.4, z), (x + 0.55 * h * 0.15 * math.cos(a), base + 0.08, z + 0.55 * h * 0.15 * math.sin(a)),
                  (x + 1.0 * h * 0.17 * math.cos(a), base - 0.15, z + 1.0 * h * 0.17 * math.sin(a))],
             [0.075, 0.055, 0.022], "bark", sides=5)
    # branches
    nbranch = 8
    for k in range(nbranch):
        t = 0.40 + 0.52 * k / (nbranch - 1)
        j = min(n - 2, int(t * (n - 1)))
        f = t * (n - 1) - j
        bx0 = tp[j][0] + (tp[j + 1][0] - tp[j][0]) * f
        by0 = tp[j][1] + (tp[j + 1][1] - tp[j][1]) * f
        bz0 = tp[j][2] + (tp[j + 1][2] - tp[j][2]) * f
        ang = k * 2.39996 + rng.uniform(-0.35, 0.35) + seed
        L = h * spread * (0.40 - 0.17 * t) * rng.uniform(0.82, 1.2)
        ex = bx0 + math.cos(ang) * L
        ez = bz0 + math.sin(ang) * L
        ey = by0 + L * rng.uniform(0.16, 0.42) + 0.15
        mx = (bx0 + ex) * 0.5 + rng.uniform(-0.2, 0.2)
        my = (by0 + ey) * 0.5 + 0.22
        mz = (bz0 + ez) * 0.5 + rng.uniform(-0.2, 0.2)
        rb = 0.030 * h * (1 - 0.35 * t) + 0.025
        tube(mb, [(bx0, by0, bz0), (mx, my, mz), (ex, ey, ez)],
             [rb, rb * 0.72, rb * 0.42], "bark", sides=5)
        for sw in (-1, 1):
            tw = ang + sw * rng.uniform(0.5, 0.9)
            tl = L * rng.uniform(0.35, 0.55)
            twx = mx + math.cos(tw) * tl; twz = mz + math.sin(tw) * tl; twy = my + tl * rng.uniform(0.15, 0.38)
            tube(mb, [(mx, my, mz), (twx, twy, twz)], [rb * 0.55, rb * 0.25], "bark", sides=4, caps=False)
            sz = h * rng.uniform(0.16, 0.24)
            add_pad(nb, (twx, twy + sz * 0.18, twz), sz, rng,
                    "needles_light" if rng.random() < 0.4 else "needles_dark", n=2)
            add_pad(nb, (twx + rng.uniform(-0.5, 0.5), twy + sz * 0.42, twz + rng.uniform(-0.5, 0.5)),
                    sz * 0.92, rng, "needles_dark", n=2)
        for tt in (0.55, 0.8, 1.0):
            px = bx0 + (ex - bx0) * tt; py = by0 + (ey - by0) * tt; pz = bz0 + (ez - bz0) * tt
            sz = h * (0.18 + 0.07 * (1 - t)) * rng.uniform(0.85, 1.2)
            add_pad(nb, (px, py + sz * 0.16, pz), sz, rng,
                    "needles_light" if rng.random() < 0.33 else "needles_dark", n=2)
            if tt == 1.0:
                add_pad(nb, (px + rng.uniform(-0.4, 0.4), py + sz * 0.45, pz + rng.uniform(-0.4, 0.4)),
                        sz * 0.95, rng, "needles_dark", n=2)
    # leader
    top = tp[-1]
    for k in range(3):
        add_pad(nb, (top[0] + rng.uniform(-0.7, 0.7), top[1] + h * 0.14 + k * h * 0.05, top[2] + rng.uniform(-0.7, 0.7)),
                h * rng.uniform(0.22, 0.30), rng, "needles_dark" if k else "needles_light", n=2)


def _blocked_tree(x, z):
    if -12.5 < x < 18.5 and -14.0 < z < 21.5:
        return True
    if abs(x) < 6.0 and z < -10.0:
        return True
    return False


def build_vegetation(coll):
    rng = random.Random(11407)
    mb = MB("Vegetation_Trunks")
    nb = NeedleBuilder()
    # the two ancient pines in front (east) of 五松亭 — 南北并列
    hero_pine(mb, nb, 5.7, TERRACE_Y, 2.4, 9.2, rng, lean=(-0.16, 0.03), spread=1.05, seed=0.5)
    hero_pine(mb, nb, 7.7, TERRACE_Y, -3.4, 10.0, rng, lean=(0.10, -0.03), spread=1.05, seed=2.1)

    # feature pines round the terrace / slopes
    feature = [(-12.8, -7.0, 8.5, True), (13.6, -8.5, 8.2, False), (-9.6, -14.0, 8.6, True),
               (10.2, -15.0, 8.4, False), (-15.0, 4.0, 8.8, True),
               (-14.0, 11.0, 8.0, True), (-10.0, 15.0, 8.0, True),
               (-14.5, -12.5, 9.0, True), (14.5, -13.5, 8.6, False),
               (-8.0, -20.0, 9.0, True), (8.5, -20.5, 9.2, False), (1.5, -21.0, 8.8, True),
               (-16.0, -18.0, 8.5, False), (17.5, -18.0, 8.5, True), (-19.0, -2.5, 8.2, False),
               (20.0, -3.0, 8.0, True), (-19.0, 10.0, 8.5, True), (20.0, 13.0, 8.5, False)]
    for (x, z, h, light) in feature:
        y = terrain_y(x, z)
        add_simple_pine(mb, nb, x, y, z, h, rng, light=light, detail=1.15)

    count = 0; tries = 0
    while count < 40 and tries < 900:
        tries += 1
        x = rng.uniform(-25.0, 25.0); z = rng.uniform(-26.0, 22.0)
        if _blocked_tree(x, z):
            continue
        y = terrain_y(x, z)
        if y < -2.0:
            continue
        add_simple_pine(mb, nb, x, y, z, rng.uniform(4.6, 8.6), rng, light=(rng.random() < 0.26), detail=0.9)
        count += 1

    count = 0; tries = 0
    while count < 16 and tries < 500:
        tries += 1
        x = rng.uniform(-24, 24); z = rng.uniform(-25, 22)
        if _blocked_tree(x, z):
            continue
        y = terrain_y(x, z)
        if y < -3.0:
            continue
        add_leaf_tree(mb, nb, x, y, z, rng.uniform(4.0, 7.5), rng, spread=1.0)
        count += 1

    for (x, z, h) in [(-12.0, 4.6, 5.0), (17.6, 7.0, 5.5), (-16.5, -5.5, 5.2), (17.4, -7.2, 5.2)]:
        add_autumn_tree(mb, nb, x, terrain_y(x, z), z, h, rng)

    # shrubs
    count = 0; tries = 0
    while count < 50 and tries < 500:
        tries += 1
        x = rng.uniform(-18, 18); z = rng.uniform(-22, 20)
        if _blocked_tree(x, z):
            continue
        y = terrain_y(x, z)
        if y < -3.0:
            continue
        s = rng.uniform(0.45, 1.0)
        mat = "leaf_green" if rng.random() < 0.6 else "leaf_dark"
        add_spray(nb, (x, y + s * 0.5, z), s * 1.15, rng.uniform(0, math.pi), mat, tilt=0.1)
        add_flat_card(nb, (x, y + s * 0.6, z), s * 1.25, rng.uniform(0, math.pi), mat, tilt=0.3)
        count += 1

    mb.finalize(coll)
    nb.finalize(coll)


CAMERAS = [
    dict(id="hero", name="五大夫松 · 石坊与五松亭（东南望西北）",
         position=[15.0, 8.8, 19.5], target=[0.3, 3.0, 0.0], fov=48),
    dict(id="gate_detail", name="五大夫松石坊与「五大夫松」额",
         position=[2.6, 2.0, 12.8], target=[0.0, 2.7, 7.0], fov=42),
    dict(id="pines", name="两株古松与五松亭",
         position=[11.8, 4.6, 7.6], target=[5.2, 5.0, -0.6], fov=47),
    dict(id="hall", name="五松亭正面",
         position=[0.0, 4.2, 5.5], target=[0.0, 4.3, -6.5], fov=58),
    dict(id="overview", name="五松亭台地与松林 · 东南俯瞰",
         position=[19.0, 15.5, 22.5], target=[0.0, 2.2, -3.0], fov=50),
]


def build():
    c = new_coll("wudafusong")
    build_terrain(c)
    build_paving(c)
    build_stone_gate(c)
    build_hall(c)
    build_side_hall(c)
    build_stele(c)
    build_feilaishi(c)
    build_rocks(c)
    build_vegetation(c)
    return {"cameras": CAMERAS, "defaultCamera": "hero",
            "originNote": "局部米制坐标：+X 东、+Y 上、+Z 南。原点在五大夫松石坊中心、坊前地面（y=0，海拔约 914 m）。五松亭台地 y≈1.55；石坊在 z=+7；五松亭在 z≈−6.4；飞来石在坊西 z≈+11。",
            "orbit": {"target": [0.0, 3.0, 0.0], "minDistance": 2.0, "maxDistance": 110.0}}