# -*- coding: utf-8 -*-
"""M4 碧霞祠 refinement: 大殿 interior + 碧霞元君 statue group, censers, altar vessels, lanterns."""
import math, random
from mathutils import Vector
import kit
from kit import box, obox, cyl, ico, tube, add_quad, column, plaque
from daimiao_lib import loft_ellipse


def ribbon(acc, p0, p1, w, mat):
    d = Vector((p1[0] - p0[0], p1[1] - p0[1], 0.0))
    if d.length < 1e-6:
        return
    d.normalize()
    nx, ny = -d.y * w / 2, d.x * w / 2
    add_quad(acc, (p0[0] - nx, p0[1] - ny, p0[2]), (p0[0] + nx, p0[1] + ny, p0[2]),
             (p1[0] + nx, p1[1] + ny, p1[2]), (p1[0] - nx, p1[1] - ny, p1[2]), mat)


# =====================================================================
#  大香炉 (bronze tripod censer, detailed)
# =====================================================================
def tripod_censer(acc, cx, cz, y0=0.0, s=1.0, mat='bronze'):
    # stone octagonal plinth + upper step
    cyl(acc, cx, cz, y0, y0 + 0.16 * s, 1.25 * s, 'stone_plain', 16)
    cyl(acc, cx, cz, y0 + 0.16 * s, y0 + 0.30 * s, 1.05 * s, 'stone_plain', 16)
    # three beast-head legs (curved tubes)
    for kk in range(3):
        aa = 2 * math.pi * kk / 3 + math.pi / 2
        dx, dz = math.cos(aa), math.sin(aa)
        tube(acc, [(cx + 0.42 * s * dx, y0 + 1.02 * s, cz + 0.42 * s * dz),
                   (cx + 0.62 * s * dx, y0 + 0.88 * s, cz + 0.62 * s * dz),
                   (cx + 0.66 * s * dx, y0 + 0.55 * s, cz + 0.66 * s * dz),
                   (cx + 0.70 * s * dx, y0 + 0.31 * s, cz + 0.70 * s * dz)],
             0.105 * s, mat, sides=8, smooth=True, radii=[0.14 * s, 0.11 * s, 0.09 * s, 0.12 * s])
        ico(acc, cx + 0.66 * s * dx, y0 + 0.55 * s, cz + 0.66 * s * dz, 0.17 * s, 0.19 * s, 0.17 * s, mat, 1, True)
    # belly (lofted)
    loft_ellipse(acc, cx, cz, [(y0 + 0.55 * s, 0.42 * s, 0.42 * s), (y0 + 0.63 * s, 0.64 * s, 0.64 * s),
                               (y0 + 0.78 * s, 0.82 * s, 0.82 * s), (y0 + 0.98 * s, 0.90 * s, 0.90 * s),
                               (y0 + 1.16 * s, 0.86 * s, 0.86 * s), (y0 + 1.30 * s, 0.80 * s, 0.80 * s)],
                 mat, seg=24, smooth=True)
    # decorative band + studs
    loft_ellipse(acc, cx, cz, [(y0 + 0.96 * s, 0.905 * s, 0.905 * s), (y0 + 1.04 * s, 0.905 * s, 0.905 * s)], 'gold', seg=24)
    for kk in range(20):
        aa = 2 * math.pi * kk / 20
        ico(acc, cx + 0.905 * s * math.cos(aa), y0 + 1.00 * s, cz + 0.905 * s * math.sin(aa), 0.045 * s, 0.045 * s, 0.045 * s, 'gold', 0, True)
    # rim
    loft_ellipse(acc, cx, cz, [(y0 + 1.30 * s, 0.82 * s, 0.82 * s), (y0 + 1.38 * s, 0.96 * s, 0.96 * s),
                               (y0 + 1.48 * s, 0.99 * s, 0.99 * s), (y0 + 1.54 * s, 0.93 * s, 0.93 * s)], mat, seg=24, smooth=True)
    # two loop ears (left/right)
    for sx in (-1, 1):
        pts = []
        for i in range(11):
            t = i / 10.0
            pts.append((cx + sx * (0.86 + 0.30 * math.sin(t * math.pi)) * s, y0 + (1.45 + 0.62 * t) * s, cz))
        tube(acc, pts, 0.07 * s, mat, sides=8, smooth=True)
    # lid (dome, 3 tiers) + finial
    loft_ellipse(acc, cx, cz, [(y0 + 1.54 * s, 0.88 * s, 0.88 * s), (y0 + 1.64 * s, 0.84 * s, 0.84 * s),
                               (y0 + 1.80 * s, 0.66 * s, 0.66 * s), (y0 + 1.98 * s, 0.40 * s, 0.40 * s),
                               (y0 + 2.08 * s, 0.22 * s, 0.22 * s)], mat, seg=24, smooth=True)
    ico(acc, cx, y0 + 2.16 * s, cz, 0.13 * s, 0.16 * s, 0.13 * s, 'gold', 2, True)
    ico(acc, cx, y0 + 2.34 * s, cz, 0.085 * s, 0.11 * s, 0.085 * s, 'gold', 1, True)
    # 3 smoke vents (dark inset discs)
    for kk in range(3):
        aa = 2 * math.pi * kk / 3
        ico(acc, cx + 0.36 * s * math.cos(aa), y0 + 1.9 * s, cz + 0.36 * s * math.sin(aa), 0.10 * s, 0.03 * s, 0.10 * s, 'black', 1, True)


def lantern(acc, x, y, z, s=1.0, cord=0.8):
    """Red hanging lantern with gold caps, cord and tassel."""
    tube(acc, [(x, y + 1.9 * s, z), (x, y + cord + 0.62 * s, z)], 0.016 * s, 'wood_dark', sides=4)
    ico(acc, x, y, z, 0.26 * s, 0.32 * s, 0.26 * s, 'robe_red', 2, True)
    for yy, rr in ((y + 0.30 * s, 0.15 * s), (y - 0.30 * s, 0.15 * s)):
        cyl(acc, x, z, yy - 0.035 * s, yy + 0.035 * s, rr, 'gold', 12)
    tube(acc, [(x, y - 0.36 * s, z), (x, y - 0.62 * s, z)], 0.022 * s, 'gold', sides=5, smooth=True)
    ico(acc, x, y - 0.66 * s, z, 0.05 * s, 0.09 * s, 0.05 * s, 'robe_red', 1, True)
    for kk in range(3):
        aa = 2 * math.pi * kk / 3
        tube(acc, [(x, y - 0.62 * s, z), (x + 0.07 * s * math.cos(aa), y - 0.92 * s, z + 0.07 * s * math.sin(aa))], 0.012 * s, 'gold', sides=4)


def lotus_throne(acc, cx, cz, y0, s=1.0):
    """Double lotus pedestal (仰覆莲)."""
    cyl(acc, cx, cz, y0, y0 + 0.16 * s, 1.02 * s, 'stone_plain', 20)
    cyl(acc, cx, cz, y0 + 0.16 * s, y0 + 0.30 * s, 0.88 * s, 'stone_plain', 20)
    for ring, (rr, yy, sz, n) in enumerate([(0.92, 0.33, 0.30, 14), (0.78, 0.46, 0.24, 12)]):
        for kk in range(n):
            aa = 2 * math.pi * kk / n
            ico(acc, cx + rr * s * math.cos(aa), y0 + yy * s, cz + rr * s * math.sin(aa), 0.24 * s, sz * s * 0.62, 0.15 * s,
                'marble', 1, True, rot=(0, 0, aa))
    cyl(acc, cx, cz, y0 + 0.30 * s, y0 + 0.56 * s, 0.70 * s, 'marble', 20)
    cyl(acc, cx, cz, y0 + 0.56 * s, y0 + 0.68 * s, 0.80 * s, 'gold', 20)
    return y0 + 0.68 * s


# =====================================================================
#  碧霞元君 (seated deity; face, phoenix crown, robes, hands, tablet)
# =====================================================================
def seated_deity(acc, cx, cz, y0, s=0.82, halo=True, halo_z=None, attendant=True):
    """Seated 碧霞元君; returns top y. Local design height ~3.5 at s=1."""
    def P(x, y, z):
        return (cx + x * s, y0 + y * s, cz + z * s)

    # ---- robe / body ----
    rows = [(0.00, 1.06, 0.90), (0.22, 1.16, 0.99), (0.50, 1.20, 1.00), (0.82, 1.15, 0.95),
            (1.16, 1.05, 0.86), (1.50, 0.95, 0.79), (1.82, 0.87, 0.71), (2.06, 0.79, 0.64),
            (2.26, 0.66, 0.53), (2.42, 0.46, 0.38), (2.52, 0.32, 0.29)]
    loft_ellipse(acc, cx, cz, [(y0 + r[0] * s, r[1] * s, r[2] * s) for r in rows], 'gold', seg=32,
                 fold=0.058, nfold=14, phase=0.3)
    # knees (seated, forward)
    for sx in (-1, 1):
        ico(acc, *P(sx * 0.62, 0.58, 0.66), 0.44 * s, 0.40 * s, 0.44 * s, 'gold', 3, True)
        ico(acc, *P(sx * 0.62, 0.50, 0.98), 0.30 * s, 0.24 * s, 0.22 * s, 'robe_red', 2, True)
    # 蔽膝 (front apron) with gold edges
    add_quad(acc, P(-0.42, 0.10, 0.95), P(0.42, 0.10, 0.95), P(0.30, 1.48, 0.84), P(-0.30, 1.48, 0.84), 'caihua',
             [(0, 0), (1, 0), (1, 1), (0, 1)])
    ribbon(acc, P(-0.42, 0.12, 0.95), P(-0.30, 1.46, 0.84), 0.06 * s, 'gold')
    ribbon(acc, P(0.42, 0.12, 0.95), P(0.30, 1.46, 0.84), 0.06 * s, 'gold')
    # waist sash + belt
    loft_ellipse(acc, cx, cz, [(y0 + 1.30 * s, 1.07 * s, 0.88 * s), (y0 + 1.42 * s, 1.02 * s, 0.84 * s)], 'robe_red', seg=32,
                 fold=0.045, nfold=14)
    loft_ellipse(acc, cx, cz, [(y0 + 1.36 * s, 1.06 * s, 0.87 * s), (y0 + 1.44 * s, 1.03 * s, 0.85 * s)], 'gold', seg=32)
    ico(acc, *P(0, 1.40, 0.87), 0.13 * s, 0.13 * s, 0.06 * s, 'robe_red', 1, True)
    # chest medallion (团凤) + 璎珞 beads
    ico(acc, *P(0, 1.92, 0.79), 0.25 * s, 0.25 * s, 0.05 * s, 'gold', 2, True)
    ico(acc, *P(0, 1.92, 0.83), 0.16 * s, 0.16 * s, 0.04 * s, 'robe_red', 1, True)
    for sx in (-1, 1):
        for kk in range(4):
            ico(acc, *P(sx * (0.42 + 0.10 * kk), 2.12 - 0.10 * kk, 0.68 + 0.02 * kk), 0.045 * s, 0.045 * s, 0.04 * s, 'gold', 0, True)
    # collar lapels (交领)
    ribbon(acc, P(-0.52, 2.46, 0.18), P(0.12, 1.72, 0.66), 0.16 * s, 'robe_red')
    ribbon(acc, P(0.52, 2.46, 0.18), P(-0.12, 1.72, 0.66), 0.16 * s, 'robe_red')
    ribbon(acc, P(-0.49, 2.44, 0.20), P(0.14, 1.74, 0.67), 0.035 * s, 'gold')
    ribbon(acc, P(0.49, 2.44, 0.20), P(-0.14, 1.74, 0.67), 0.035 * s, 'gold')
    # 云肩 (cloud collar, pleated)
    loft_ellipse(acc, cx, cz, [(y0 + 2.22 * s, 0.94 * s, 0.70 * s), (y0 + 2.36 * s, 0.88 * s, 0.66 * s),
                               (y0 + 2.50 * s, 0.60 * s, 0.48 * s)], 'gold', seg=24, fold=0.16, nfold=10, phase=0.3)
    # ---- arms, sleeves, hands, 圭 ----
    for sx in (-1, 1):
        ico(acc, *P(sx * 0.85, 2.24, -0.02), 0.36 * s, 0.30 * s, 0.39 * s, 'gold', 3, True)
        ico(acc, *P(sx * 0.96, 1.84, 0.16), 0.27 * s, 0.36 * s, 0.30 * s, 'gold', 3, True)
        ico(acc, *P(sx * 0.76, 1.60, 0.42), 0.27 * s, 0.31 * s, 0.27 * s, 'robe_red', 3, True)
        ico(acc, *P(sx * 0.56, 1.72, 0.60), 0.19 * s, 0.23 * s, 0.19 * s, 'gold', 2, True)
        ico(acc, *P(sx * 0.26, 1.88, 0.70), 0.115 * s, 0.14 * s, 0.10 * s, 'skin', 2, True)
        for kk in range(4):
            ico(acc, *P(sx * (0.15 + 0.05 * kk), 1.80 + 0.06 * (kk - 1.5), 0.71), 0.045 * s, 0.028 * s, 0.045 * s, 'skin', 1, True)
        ico(acc, *P(sx * 0.18, 1.66, 0.70), 0.05 * s, 0.06 * s, 0.045 * s, 'skin', 1, True)
    # 圭 (jade tablet held upright at chest)
    box(acc, cx - 0.10 * s, cx + 0.10 * s, y0 + 1.42 * s, y0 + 2.16 * s, cz + 0.63 * s, cz + 0.71 * s, 'jade_white')
    tip = P(0, 2.33, 0.67)
    a0 = P(-0.10, 2.16, 0.63); b0 = P(0.10, 2.16, 0.63); c0 = P(0.10, 2.16, 0.71); d0 = P(-0.10, 2.16, 0.71)
    acc.face([a0, b0, tip], 'jade_white', None, False)
    acc.face([b0, c0, tip], 'jade_white', None, False)
    acc.face([c0, d0, tip], 'jade_white', None, False)
    acc.face([d0, a0, tip], 'jade_white', None, False)
    box(acc, cx - 0.13 * s, cx + 0.13 * s, y0 + 1.38 * s, y0 + 1.52 * s, cz + 0.61 * s, cz + 0.73 * s, 'gold')
    # ---- neck & head ----
    cyl(acc, cx, cz, y0 + 2.50 * s, y0 + 2.74 * s, 0.20 * s, 'skin', 16)
    hy = y0 + 2.90 * s
    hz = cz
    ico(acc, cx, hy, hz, 0.33 * s, 0.35 * s, 0.33 * s, 'skin', 3, True)
    ico(acc, cx, hy - 0.15 * s, hz + 0.10 * s, 0.255 * s, 0.25 * s, 0.25 * s, 'skin', 3, True)
    for sx in (-1, 1):
        ico(acc, cx + sx * 0.325 * s, hy + 0.0 * s, hz - 0.02 * s, 0.045 * s, 0.10 * s, 0.09 * s, 'skin', 2, True)
        ico(acc, cx + sx * 0.145 * s, hy + 0.10 * s, hz + 0.285 * s, 0.095 * s, 0.020 * s, 0.030 * s, 'wood_dark', 2, True,
            rot=(0, sx * 0.20, 0))
        ico(acc, cx + sx * 0.145 * s, hy + 0.012 * s, hz + 0.30 * s, 0.068 * s, 0.030 * s, 0.022 * s, 'white', 2, True)
        ico(acc, cx + sx * 0.138 * s, hy + 0.010 * s, hz + 0.322 * s, 0.026 * s, 0.026 * s, 0.018 * s, 'black', 1, True)
        ico(acc, cx + sx * 0.145 * s, hy + 0.046 * s, hz + 0.30 * s, 0.075 * s, 0.014 * s, 0.022 * s, 'skin', 1, True)
        ico(acc, cx + sx * 0.175 * s, hy - 0.095 * s, hz + 0.27 * s, 0.085 * s, 0.095 * s, 0.07 * s, 'skin', 2, True)  # cheek
    ico(acc, cx, hy - 0.03 * s, hz + 0.30 * s, 0.042 * s, 0.135 * s, 0.06 * s, 'skin', 2, True)
    ico(acc, cx, hy - 0.11 * s, hz + 0.345 * s, 0.05 * s, 0.045 * s, 0.055 * s, 'skin', 2, True)
    for sx in (-1, 1):
        ico(acc, cx + sx * 0.045 * s, hy - 0.13 * s, hz + 0.32 * s, 0.03 * s, 0.028 * s, 0.035 * s, 'skin', 1, True)
    ico(acc, cx, hy - 0.19 * s, hz + 0.295 * s, 0.075 * s, 0.018 * s, 0.035 * s, 'robe_red', 2, True)
    ico(acc, cx, hy - 0.215 * s, hz + 0.295 * s, 0.062 * s, 0.02 * s, 0.03 * s, 'robe_red', 2, True)
    # hair side buns / back hair
    for sx in (-1, 1):
        ico(acc, cx + sx * 0.27 * s, hy + 0.14 * s, hz - 0.12 * s, 0.11 * s, 0.15 * s, 0.12 * s, 'black', 2, True)
    ico(acc, cx, hy + 0.10 * s, hz - 0.23 * s, 0.28 * s, 0.25 * s, 0.17 * s, 'black', 2, True)
    # ---- 凤冠 ----
    cyl(acc, cx, hz, hy + 0.26 * s, hy + 0.40 * s, 0.345 * s, 'gold', 24, rtop=0.375 * s)
    cyl(acc, cx, hz, hy + 0.40 * s, hy + 0.44 * s, 0.39 * s, 'gold', 24)
    loft_ellipse(acc, cx, hz, [(hy + 0.44 * s, 0.32 * s, 0.30 * s), (hy + 0.58 * s, 0.21 * s, 0.21 * s),
                               (hy + 0.70 * s, 0.10 * s, 0.10 * s)], 'gold', 16)
    # central phoenix: body + spread wings + head + tail
    ico(acc, cx, hy + 0.55 * s, hz + 0.28 * s, 0.10 * s, 0.15 * s, 0.09 * s, 'gold', 2, True)
    for sx in (-1, 1):
        ico(acc, cx + sx * 0.17 * s, hy + 0.60 * s, hz + 0.22 * s, 0.17 * s, 0.05 * s, 0.09 * s, 'gold', 2, True, rot=(0, 0, sx * 0.4))
        ico(acc, cx + sx * 0.25 * s, hy + 0.50 * s, hz + 0.20 * s, 0.12 * s, 0.035 * s, 0.07 * s, 'gold', 1, True, rot=(0, 0, sx * 0.8))
    ico(acc, cx, hy + 0.68 * s, hz + 0.26 * s, 0.06 * s, 0.07 * s, 0.07 * s, 'gold', 1, True)
    for kk in range(3):
        tube(acc, [(cx + (kk - 1) * 0.08 * s, hy + 0.62 * s, hz + 0.18 * s),
                   (cx + (kk - 1) * 0.16 * s, hy + 0.80 * s, hz + 0.08 * s),
                   (cx + (kk - 1) * 0.22 * s, hy + 0.92 * s, hz - 0.04 * s)], 0.024 * s, 'gold', sides=5, smooth=True)
    # side phoenixes
    for sx in (-1, 1):
        ico(acc, cx + sx * 0.27 * s, hy + 0.50 * s, hz + 0.20 * s, 0.08 * s, 0.12 * s, 0.08 * s, 'gold', 1, True)
        for kk in range(2):
            tube(acc, [(cx + sx * 0.27 * s, hy + 0.55 * s, hz + 0.18 * s),
                       (cx + sx * (0.32 + 0.05 * kk) * s, hy + 0.70 * s, hz + 0.08 * s),
                       (cx + sx * (0.36 + 0.06 * kk) * s, hy + 0.82 * s, hz - 0.02 * s)], 0.020 * s, 'gold', sides=4, smooth=True)
    # 珠旒 (bead strings): front 5 strings x 4 beads + side strings
    for bx in (-0.24, -0.12, 0.0, 0.12, 0.24):
        for j in range(4):
            ico(acc, cx + bx * s, hy + (0.34 - 0.065 * j) * s, hz + 0.34 * s, 0.026 * s, 0.026 * s, 0.026 * s,
                ('gold' if j % 2 == 0 else 'jade_green'), 1, True)
    for sx in (-1, 1):
        for j in range(3):
            ico(acc, cx + sx * 0.39 * s, hy + (0.28 - 0.07 * j) * s, hz + 0.10 * s, 0.026 * s, 0.026 * s, 0.026 * s, 'gold', 1, True)
    # 宝珠 on top
    ico(acc, cx, hy + 0.76 * s, hz + 0.05 * s, 0.075 * s, 0.09 * s, 0.075 * s, 'robe_red', 2, True)
    ico(acc, cx, hy + 0.85 * s, hz + 0.05 * s, 0.035 * s, 0.045 * s, 0.035 * s, 'gold', 1, True)
    top_y = y0 + (2.90 + 0.85) * s

    # ---- halo (fx_halo) + back screen ----
    if halo:
        zz = halo_z if halo_z is not None else cz - 1.35 * s
        w = 2.9 * s + 1.0
        add_quad(acc, (cx - w / 2, hy - 1.45 * s - 0.2, zz), (cx + w / 2, hy - 1.45 * s - 0.2, zz),
                 (cx + w / 2, hy + 1.55 * s, zz), (cx - w / 2, hy + 1.55 * s, zz), 'fx_halo',
                 [(0, 0), (1, 0), (1, 1), (0, 1)])
    return top_y


def attendant(acc, cx, cz, y0, s=1.0, robe='robe_red', holding='tray'):
    """Standing attendant (侍女) ~2.6 m."""
    rows = [(0.0, 0.30, 0.22), (0.2, 0.36, 0.27), (0.7, 0.32, 0.24), (1.2, 0.30, 0.22),
            (1.55, 0.33, 0.24), (1.8, 0.36, 0.25), (2.0, 0.22, 0.18), (2.08, 0.13, 0.12)]
    loft_ellipse(acc, cx, cz, [(y0 + r[0] * s, r[1] * s, r[2] * s) for r in rows], robe, seg=18, fold=0.05, nfold=9)
    cyl(acc, cx, cz, y0 + 2.05 * s, y0 + 2.2 * s, 0.10 * s, 'skin', 12)
    hy = y0 + 2.38 * s
    ico(acc, cx, hy, cz, 0.17 * s, 0.19 * s, 0.17 * s, 'skin', 2, True)
    for sx in (-1, 1):
        ico(acc, cx + sx * 0.065 * s, hy + 0.02 * s, cz + 0.145 * s, 0.025 * s, 0.014 * s, 0.014 * s, 'black', 0, True)
        ico(acc, cx + sx * 0.14 * s, hy + 0.15 * s, cz, 0.07 * s, 0.07 * s, 0.07 * s, 'black', 1, True)  # hair buns
        ico(acc, cx + sx * 0.32 * s, y0 + 1.55 * s, cz + 0.04 * s, 0.16 * s, 0.30 * s, 0.16 * s, robe, 2, True)
        ico(acc, cx + sx * 0.22 * s, y0 + 1.32 * s, cz + 0.22 * s, 0.10 * s, 0.11 * s, 0.10 * s, 'skin', 1, True)
    # 云肩
    loft_ellipse(acc, cx, cz, [(y0 + 1.92 * s, 0.30 * s, 0.23 * s), (y0 + 2.02 * s, 0.38 * s, 0.28 * s)], 'gold', seg=18)
    if holding == 'tray':
        # flat tray with small offerings
        box(acc, cx - 0.26 * s, cx + 0.26 * s, y0 + 1.36 * s, y0 + 1.41 * s, cz + 0.26 * s, cz + 0.42 * s, 'gold')
        for kk in (-1, 0, 1):
            ico(acc, cx + kk * 0.14 * s, y0 + 1.50 * s, cz + 0.34 * s, 0.06 * s, 0.06 * s, 0.06 * s, 'robe_red', 1, True)
    return hy + 0.3 * s


# =====================================================================
#  大殿 interior
# =====================================================================
def build_hall_interior(a):
    """碧霞祠正殿 interior: 神台 + 碧霞元君 + 2 侍女 + 东/西次间神像 + 供桌五供 + 匾 + 藻井."""
    FX, FZ = 0.0, -26.6
    floor = 2.4
    # floor + ceiling
    add_quad(a, (-12.15, floor + 0.012, -33.8), (12.15, floor + 0.012, -33.8), (12.15, floor + 0.012, -19.4), (-12.15, floor + 0.012, -19.4),
             'stone_floor', [(0, 0), (12, 0), (12, 6), (0, 6)])
    add_quad(a, (-12.15, 7.5, -33.8), (12.15, 7.5, -33.8), (12.15, 7.5, -19.4), (-12.15, 7.5, -19.4),
             'ceiling', [(0, 0), (10, 0), (10, 5), (0, 5)])
    # 井字天花梁
    for zz in (-31.0, -28.0, -22.6):
        obox(a, 0, 7.32, zz, 24.2, 0.34, 0.30, 'wood_red')
    for xx in (-7.6, 7.6):
        obox(a, xx, 7.32, -26.6, 0.28, 0.30, 14.2, 'wood_red')
    # 八角藻井 (octagonal caisson) above 正间
    cz0 = -25.6
    oct_rings = [(2.55, 7.5), (2.35, 7.5), (2.35, 7.12), (2.0, 7.12), (2.0, 6.86), (1.35, 6.86), (1.35, 6.70)]
    for i in range(8):
        a0 = 2 * math.pi * i / 8 + math.pi / 8
        a1 = 2 * math.pi * (i + 1) / 8 + math.pi / 8
        for (r0, y0) in [(2.55, 7.5), (2.35, 7.12), (2.0, 6.86)]:
            pass
    for k in range(4):
        r_out = [2.55, 2.35, 2.0, 1.35][k]
        r_in = [2.35, 2.0, 1.35, 0.45][k]
        y_top = [7.50, 7.40, 7.28, 7.18][k]
        y_bot = [7.50, 7.40, 7.28, 7.18][k]
        for i in range(8):
            a0 = 2 * math.pi * i / 8 + math.pi / 8; a1 = 2 * math.pi * (i + 1) / 8 + math.pi / 8
            p0 = (r_out * math.cos(a0), y_top, cz0 + r_out * math.sin(a0)); p1 = (r_out * math.cos(a1), y_top, cz0 + r_out * math.sin(a1))
            q0 = (r_in * math.cos(a0), y_bot, cz0 + r_in * math.sin(a0)); q1 = (r_in * math.cos(a1), y_bot, cz0 + r_in * math.sin(a1))
            add_quad(a, p0, p1, q1, q0, 'ceiling' if k % 2 == 0 else 'caihua', [(0, 0), (1, 0), (1, 1), (0, 1)])
            # vertical band between rings
            if k < 3:
                rv = r_in; yv0 = y_bot; yv1 = [7.40, 7.28, 7.18][k]
                add_quad(a, (rv * math.cos(a0), yv1, cz0 + rv * math.sin(a0)), (rv * math.cos(a1), yv1, cz0 + rv * math.sin(a1)),
                         q1, q0, 'caihua', [(0, 0), (1, 0), (1, 1), (0, 1)])
    # 盘龙 (golden dragon knot) at caisson centre
    # 藻井中心: 金色宝珠 (simplified 盘龙戏珠)
    ico(a, 0, 7.14, cz0, 0.16, 0.10, 0.16, 'gold', 2, True)
    ico(a, 0, 7.24, cz0, 0.07, 0.06, 0.07, 'robe_red', 1, True)
    # 金柱 (4 inner columns)
    for sx in (-1, 1):
        for zz in (-23.5, -29.7):
            column(a, sx * 3.05, zz, floor, 7.25, 0.30, 'wood_red', seg=16)
    # ================= 正间: 神台 + 碧霞元君 =================
    # 须弥座神台 (仰覆莲纹)
    box(a, -3.55, 3.55, floor, 2.72, -32.6, -26.7, 'stone_plain')
    box(a, -3.2, 3.2, 2.72, 3.14, -32.25, -27.05, 'stone_plain')
    box(a, -3.55, 3.55, 3.14, 3.38, -32.6, -26.7, 'stone_plain')
    box(a, -3.62, 3.62, 3.38, 3.5, -32.67, -26.63, 'marble')
    # 仰莲瓣 along front + sides
    for i in range(9):
        ico(a, -2.8 + i * 0.7, 3.60, -26.78, 0.31, 0.20, 0.16, 'marble', 1, True)
    for sx in (-1, 1):
        for i in range(5):
            ico(a, sx * 3.5, 3.60, -31.9 + i * 1.1, 0.16, 0.20, 0.31, 'marble', 1, True)
    # 束腰 gold studs
    for i in range(9):
        ico(a, -2.84 + i * 0.71, 2.93, -27.03, 0.06, 0.06, 0.03, 'gold', 0, True)
    # lotus throne
    top = lotus_throne(a, 0, -29.15, 3.5, s=0.86)
    # deity
    top_y = seated_deity(a, 0, -29.15, top, s=0.74, halo=True, halo_z=-30.85)
    # 2 侍女 flanking
    attendant(a, -1.95, -29.55, 3.5, s=0.93, robe='robe_red')
    attendant(a, 1.95, -29.55, 3.5, s=0.93, robe='robe_red')
    # back screen behind deity (golden carved screen) + halo aura
    box(a, -2.6, 2.6, 3.5, 7.4, -32.2, -31.95, 'wood_dark')
    box(a, -2.7, 2.7, 7.4, 7.55, -32.3, -31.85, 'gold')
    add_quad(a, (-1.95, 4.7, -31.9), (1.95, 4.7, -31.9), (1.95, 7.3, -31.9), (-1.95, 7.3, -31.9), 'fx_aura',
             [(0, 0), (1, 0), (1, 1), (0, 1)])
    # 神龛 frame: 4 金柱 + canopy beam
    for sx in (-1, 1):
        for zz in (-31.6, -27.3):
            column(a, sx * 2.95, zz, 3.5, 7.35, 0.14, 'gold', seg=12, base=False)
    obox(a, 0, 7.42, -29.4, 6.3, 0.22, 0.28, 'gold')
    # 帷帐 (side curtains)
    for sx in (-1, 1):
        add_quad(a, (sx * 2.78, 4.7, -31.5), (sx * 2.78, 4.7, -27.6), (sx * 2.78, 7.1, -27.6), (sx * 2.78, 7.1, -31.5),
                 'robe_red', [(0, 0), (1, 0), (1, 1), (0, 1)])
    # ================= 供桌 + 五供 =================
    box(a, -2.35, 2.35, 3.42, 3.58, -26.35, -25.35, 'wood_dark')
    for sx in (-1, 1):
        for zz in (-26.2, -25.5):
            obox(a, sx * 2.15, 2.45, zz, 0.16, 1.1, 0.16, 'wood_dark')
    box(a, -2.42, 2.42, 3.58, 3.66, -26.42, -25.28, 'gold')
    # 桌围 (red embroidered front)
    add_quad(a, (-1.95, 2.72, -25.34), (1.95, 2.72, -25.34), (1.95, 3.42, -25.34), (-1.95, 3.42, -25.34), 'robe_red',
             [(0, 0), (2, 0), (2, 0.7), (0, 0.7)])
    # centre small incense burner
    tripod_censer(a, 0, -25.85, y0=3.66, s=0.30)
    for sx in (-1, 1):
        # candlestick
        cyl(a, sx * 1.55, -25.85, 3.66, 3.76, 0.17, 'bronze', 12, rtop=0.10)
        cyl(a, sx * 1.55, -25.85, 3.76, 4.16, 0.045, 'bronze', 10)
        cyl(a, sx * 1.55, -25.85, 4.16, 4.24, 0.14, 'bronze', 12)
        cyl(a, sx * 1.55, -25.85, 4.24, 4.42, 0.055, 'white', 10)
        ico(a, sx * 1.55, 4.50, -25.85, 0.026, 0.06, 0.026, 'flame_glow', 1, True)
        # vase
        loft_ellipse(a, sx * 0.92, -25.85, [(3.66, 0.11, 0.11), (3.84, 0.19, 0.19), (4.08, 0.15, 0.15), (4.24, 0.085, 0.085),
                                            (4.30, 0.11, 0.11)], 'bronze', 14)
        for kk in range(5):
            aa = 2 * math.pi * kk / 5
            tube(a, [(sx * 0.92, 4.30, -25.85), (sx * 0.92 + 0.16 * math.cos(aa), 4.62, -25.85 + 0.16 * math.sin(aa))], 0.012, 'gold', sides=4)
            ico(a, sx * 0.92 + 0.17 * math.cos(aa), 4.66, -25.85 + 0.17 * math.sin(aa), 0.055, 0.055, 0.055, 'robe_red', 1, True)
        # offering plates with fruit
        for kk in (-1, 1):
            cyl(a, sx * 0.42 + kk * 0.0, -25.85, 3.66, 3.70, 0.15, 'gold', 12)
            for jj in range(3):
                ico(a, sx * 0.42 + (jj - 1) * 0.075, 3.80, -25.85 + (jj - 1) * 0.05, 0.075, 0.07, 0.075,
                    ('robe_red' if jj == 0 else 'gold'), 1, True)
    # ================= 东次间 眼光奶奶 / 西次间 送子娘娘 =================
    for sx, nm in ((1, '东次间'), (-1, '西次间')):
        px = sx * 5.35
        box(a, px - 1.55, px + 1.55, floor, 2.75, -31.9, -28.9, 'stone_plain')
        box(a, px - 1.55, px + 1.55, 2.75, 2.95, -31.9, -28.9, 'marble')
        lt = lotus_throne(a, px, -30.3, 2.95, s=0.62)
        seated_deity(a, px, -30.3, lt, s=0.46, halo=False)
        attendant(a, px - 0.85, -30.5, 2.95, s=0.62, robe='robe_gold')
        attendant(a, px + 0.85, -30.5, 2.95, s=0.62, robe='robe_gold')
        # small offering table
        box(a, px - 0.9, px + 0.9, 2.95, 3.12, -28.4, -27.8, 'wood_dark')
        tripod_censer(a, px, -28.1, y0=3.12, s=0.18)
    # 匾「福綏海宇」 inside front, above the door line, facing south
    plaque(a, 0, 7.0, -21.6, 2.6, 0.95, 'plaque_fusuihaiyu', 'south')
    # hanging banners (幡) inside front bays
    for bx in (-2.1, 2.1):
        add_quad(a, (bx - 0.26, 4.4, -22.9), (bx + 0.26, 4.4, -22.9), (bx + 0.26, 7.1, -22.9), (bx - 0.26, 7.1, -22.9),
                 'robe_red', [(0, 0), (1, 0), (1, 1), (0, 1)])
        box(a, bx - 0.3, bx + 0.3, 7.1, 7.18, -22.95, -22.85, 'gold')
    return top_y


def build_courtyard_censers(a):
    """大香炉 in the courtyard + pair of small censers + 2 铁鼎."""
    tripod_censer(a, 0, -10.2, y0=1.5, s=1.0)
    tripod_censer(a, -4.2, -20.2, y0=1.5, s=0.55)
    tripod_censer(a, 4.2, -20.2, y0=1.5, s=0.55)
    # two small stone lanterns / incense stands near 香亭
    for sx in (-1, 1):
        cyl(a, sx * 5.0, -12.6, 1.5, 1.72, 0.28, 'stone_plain', 12)
        cyl(a, sx * 5.0, -12.6, 1.72, 2.05, 0.18, 'stone_plain', 12)
        ico(a, sx * 5.0, 2.22, -12.6, 0.25, 0.22, 0.25, 'stone_plain', 2, True)


def build_lanterns(a):
    """Red lanterns under 大山门 / 香亭 / 御碑亭 eaves."""
    # 大山门 front eaves (5 bays): at eave line y≈6.7, z≈15.0
    for i in range(5):
        xx = -8.0 + i * 4.0
        lantern(a, xx, 6.55, 15.05, s=0.72, cord=0.35)
    # 香亭 corners
    for sx in (-1, 1):
        for sz in (-1, 1):
            lantern(a, sx * 3.05, 6.3, -13.8 + sz * 3.05, s=0.62, cord=0.5)
    # 御碑亭 front
    for sx in (-1, 1):
        lantern(a, sx * 11.6, 6.2, -3.6, s=0.65, cord=0.45)
    # 配殿 front (facing courtyard) - use x=±11.0, z=-17.2
    for sx in (-1, 1):
        for dz in (-2.0, 2.0):
            lantern(a, sx * 11.0, 5.9, -17.2 + dz, s=0.6, cord=0.4)


def build_xiangting_shrine(a):
    """香亭内神龛 + 小碧霞元君铜像（官网：香亭内设神龛，供碧霞元君铜像）."""
    cx, cz, fl = 0.0, -13.8, 1.5
    box(a, cx - 1.2, cx + 1.2, fl, fl + 0.32, cz - 1.0, cz + 0.75, 'stone_plain')
    box(a, cx - 1.05, cx + 1.05, fl + 0.32, fl + 0.5, cz - 0.85, cz + 0.6, 'marble')
    lt = lotus_throne(a, cx, cz - 0.25, fl + 0.5, s=0.5)
    seated_deity(a, cx, cz - 0.25, lt, s=0.40, halo=False)
    # small canopy frame
    for sx in (-1, 1):
        column(a, sx * 1.0, cz - 0.55, fl, fl + 2.55, 0.09, 'gold', seg=10, base=False)
        column(a, sx * 1.0, cz + 0.45, fl, fl + 2.55, 0.09, 'gold', seg=10, base=False)
    box(a, cx - 1.1, cx + 1.1, fl + 2.55, fl + 2.7, cz - 0.65, cz + 0.55, 'wood_dark')
    box(a, cx - 1.15, cx + 1.15, fl + 2.7, fl + 2.78, cz - 0.7, cz + 0.6, 'gold')
    # small offering table
    box(a, cx - 0.6, cx + 0.6, fl + 0.55, fl + 0.68, cz + 0.62, cz + 1.05, 'wood_dark')
    tripod_censer(a, cx, cz + 0.82, y0=fl + 0.68, s=0.16)
    for sx in (-1, 1):
        cyl(a, sx * 0.42, cz + 0.82, fl + 0.68, fl + 0.75, 0.06, 'bronze', 8)
        cyl(a, sx * 0.42, cz + 0.82, fl + 0.75, fl + 0.95, 0.02, 'bronze', 6)
        ico(a, sx * 0.42, fl + 0.99, cz + 0.82, 0.018, 0.045, 0.018, 'flame_glow', 1, True)


def build_extra_lanterns(a):
    """More lanterns: 南神门 / 钟鼓楼 / 东西配殿 / 大殿前檐."""
    for sx in (-1, 1):
        for zz in (-22.0, -24.0, -30.0, -32.0):
            lantern(a, sx * 12.1, 8.0, zz, s=0.62, cord=0.45)
        lantern(a, sx * 4.6, 6.1, 21.0, s=0.6, cord=0.4)
    for i in range(3):
        lantern(a, -4.0 + i * 4.0, 8.3, -19.1, s=0.6, cord=0.4)


def build_extra_banners(a):
    """Extra 幡 in the courtyard/under 大殿 eaves."""
    for bx in (-2.9, 2.9):
        add_quad(a, (bx - 0.28, 4.5, -20.0), (bx + 0.28, 4.5, -20.0), (bx + 0.28, 8.0, -20.0), (bx - 0.28, 8.0, -20.0),
                 'robe_red', [(0, 0), (1, 0), (1, 1), (0, 1)])
        box(a, bx - 0.32, bx + 0.32, 8.0, 8.08, -20.06, -19.94, 'gold')
