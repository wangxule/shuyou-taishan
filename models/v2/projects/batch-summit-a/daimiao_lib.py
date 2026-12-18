# -*- coding: utf-8 -*-
"""岱庙 Daimiao — 1:1 M1 pilot, procedural build (Blender 5.2, bpy).
Local axes: +X east, +Y up, +Z south. 1 unit = 1 m. Site centre at walled-city centre.
Axis convention: the real main axis is ~7.2 deg west of true north (Esri z19 measurement);
the local site grid is aligned to the axis (a rigid rotation, no scale change).
"""
import bpy, math, os, sys, random
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
from kit import (Acc, init_materials, MATERIALS, add_quad, add_tri, box, obox, cyl,
                 uvsphere, ico, tube, extrude_profile, _roof_ring, roof_hip,
                 roof_xieshan, roof_gable, roof_skirt, column, segbox, prism_zy,
                 stairs, balustrade, dougong, beam_band, beam_band_z, plaque,
                 storey_wall, lion, incense_burner, iron_vat, stele, tree, rock)

HERE = os.path.dirname(os.path.abspath(__file__))

# =====================================================================
#  SITE CONSTANTS (metres) — sources in plan.json / research doc
# =====================================================================
OUT_X = 118.35          # outer face of E/W city wall  (236.7 m wide)
OUT_Z = 202.85          # outer face of N/S city wall  (405.7 m long, walled 岱庙)
WALL_CX = 109.4         # city wall centreline
WALL_CZ = 193.9
WALL_H = 8.2
WALL_BASE = 17.9        # 泰山志: 下宽17.9m
WALL_TOP = 10.8         # 上宽10.8m

Z_ZHENGYANG = 193.9
Z_PEITIAN = 96.3
Z_RENAN = 35.9
Z_TIANKUANG = -80.8
Z_HOUQIN = -126.5
Z_HOUZAI = -193.9
Z_YAOCAN = 280.5
Z_DAIMIAOFANG = 228.0

# =====================================================================
#  COLLECTIONS
# =====================================================================
COLL = {}
def setup_collections():
    sc = bpy.context.scene.collection
    names = ['Structure_MainAxis', 'Structure_Walls', 'Structure_SideCourts',
             'Interior_Tiankuang', 'Corridors', 'Props', 'Vegetation', 'Ground', 'Portals']
    for n in names:
        c = bpy.data.collections.new(n)
        sc.children.link(c)
        COLL[n] = c

ACCS = {}
def acc(name, coll):
    a = Acc(name, COLL[coll])
    ACCS[name] = a
    return a


# =====================================================================
#  GENERIC HALL
# =====================================================================
def bay_xs(W, bays, center_boost=1.16):
    ws = [1.0] * bays
    if bays % 2 == 1:
        ws[bays // 2] = center_boost
    tot = sum(ws)
    xs = [-W / 2.0]
    c = -W / 2.0
    for w in ws:
        c += W * w / tot
        xs.append(c)
    return xs


def facade_panels(acc, xs, z, floor, top, facing='south', door_bays=(), tile='lattice',
                  rail=True, sill=0.75, grille_posts=False, open_bays=()):
    """Bay infill panels (lattice doors/windows) on the plane z; facing south(+z) or north(-z)."""
    b = len(xs) - 1
    for i in range(b):
        if i in open_bays:
            continue
        xa = xs[i] + 0.18; xb = xs[i + 1] - 0.18
        y0 = floor + sill
        mm = tile if i not in door_bays else 'lattice'
        if i in door_bays and i == b // 2:
            mm = 'door_red'
        if facing == 'south':
            add_quad(acc, (xa, y0, z), (xb, y0, z), (xb, top, z), (xa, top, z), mm,
                     [(0, 0), (1, 0), (1, 1), (0, 1)])
            add_quad(acc, (xa, floor, z), (xb, floor, z), (xb, y0, z), (xa, y0, z), 'wall_red',
                     [(0, 0), (1, 0), (1, 1), (0, 1)])
        else:
            add_quad(acc, (xb, y0, z), (xa, y0, z), (xa, top, z), (xb, top, z), mm,
                     [(0, 0), (1, 0), (1, 1), (0, 1)])
            add_quad(acc, (xb, floor, z), (xa, floor, z), (xa, y0, z), (xb, y0, z), 'wall_red',
                     [(0, 0), (1, 0), (1, 1), (0, 1)])
        if rail:
            # thin rails and mullions just proud of the panel
            zz = z + (0.06 if facing == 'south' else -0.06)
            obox(acc, (xa + xb) / 2, y0 + 0.04, zz, xb - xa, 0.10, 0.07, 'wood_dark')
            obox(acc, (xa + xb) / 2, top - 0.04, zz, xb - xa, 0.10, 0.07, 'wood_dark')
            for k in (1, 2, 3):
                xx = xa + (xb - xa) * k / 4.0
                obox(acc, xx, (y0 + top) / 2, zz, 0.09, top - y0, 0.07, 'wood_dark')
            if grille_posts:
                for k in (1, 3):
                    xx = xa + (xb - xa) * k / 4.0
                    obox(acc, xx, (y0 + top) / 2, zz, 0.11, top - y0, 0.10, 'wood_red')


def hall(acc, cx, cz, W, D, H, base=1.0, make_base=True, bays=5, roof='xieshan',
         tile='roof_yellow', ridge_mat=None, plaque_tex=None, plaque_size=(2.5, 1.0),
         steps_w=7.0, steps_front=True, door_bays=None, door_tex=None,
         base_ext=(2.6, 2.6), col_r=None, eave_frac=0.58, ov=2.2,
         gable_mat='wall_red', dougong_s=0.70, panelled_sides=True,
         back_panels=True, rail=True, front_only=False, open_bays=()):
    """Generic Chinese hall / gate tower.  H = total height above ground (ridge)."""
    floor = base
    eave = floor + (H - floor) * eave_frac
    xs = bay_xs(W, bays)
    if col_r is None:
        col_r = 0.30 if W >= 18 else 0.24
    if door_bays is None:
        door_bays = (bays // 2,) if bays % 2 == 1 else ()
    if roof == 'gable':
        ridge_mat = ridge_mat or 'ridge_grey'
        tile = tile or 'roof_grey'
    else:
        ridge_mat = ridge_mat or ('ridge_yellow' if tile == 'roof_yellow' else 'ridge_grey')

    # ---- platform ----
    if make_base:
        ex, ez = base_ext
        box(acc, cx - W / 2 - ex, cx + W / 2 + ex, 0, floor, cz - D / 2 - ez, cz + D / 2 + ez, 'stone_plain')
        # top slab lip
        box(acc, cx - W / 2 - ex - 0.12, cx + W / 2 + ex + 0.12, floor - 0.14, floor + 0.02,
            cz - D / 2 - ez - 0.12, cz + D / 2 + ez + 0.12, 'stone_plain')
        if steps_front:
            zf = cz + D / 2 + ez + 0.1
            stairs(acc, cx, zf, steps_w, floor, 0.0, mat='stone_plain')
    # ---- columns ----
    col_top = eave - 1.1
    for xx in xs:
        column(acc, cx + xx, cz + D / 2, floor, col_top, col_r)
        column(acc, cx + xx, cz - D / 2, floor, col_top, col_r)
    for zz in (cz - D / 2, cz + D / 2):
        for xx in xs:
            pass
    # side columns at intermediate bay boundaries
    for xx in xs[1:-1]:
        column(acc, cx + xx, cz + D / 2, floor, col_top, col_r * 0.92, base=False)
        column(acc, cx + xx, cz - D / 2, floor, col_top, col_r * 0.92, base=False)
    # ---- side walls ----
    if panelled_sides:
        for sx in (-1, 1):
            xw = cx + sx * (W / 2)
            box(acc, xw - 0.28, xw + 0.28, floor, col_top, cz - D / 2, cz + D / 2, 'wall_red')
    # ---- back / front facade ----
    zf = cz + D / 2 - 0.26
    xs_abs = [cx + xx for xx in xs]
    facade_panels(acc, xs_abs, zf, floor, col_top, 'south', set(door_bays), tile=door_tex or 'lattice', rail=rail, open_bays=open_bays)
    if back_panels:
        zb = cz - D / 2 + 0.26
        facade_panels(acc, xs_abs, zb, floor, col_top, 'north', set(door_bays), tile=door_tex or 'lattice', rail=rail)
    # ---- beam bands ----
    yband0 = col_top; yband1 = col_top + 0.52
    beam_band(acc, cx - W / 2, cx + W / 2, cz + D / 2 + 0.02, yband0, yband1, 'caihua', 'south')
    if back_panels:
        beam_band(acc, cx - W / 2, cx + W / 2, cz - D / 2 - 0.02, yband0, yband1, 'caihua', 'north')
    beam_band_z(acc, cz - D / 2, cz + D / 2, cx + W / 2 + 0.02, yband0, yband1, 'caihua', 'east')
    beam_band_z(acc, cz - D / 2, cz + D / 2, cx - W / 2 - 0.02, yband0, yband1, 'caihua', 'west')
    # ---- dougong rows ----
    y_dg = eave - 0.65
    for i in range(bays):
        n = max(2, int(round((xs[i + 1] - xs[i]) / 1.15)))
        for j in range(n + 1):
            xx = xs[i] + (xs[i + 1] - xs[i]) * j / n
            dougong(acc, cx + xx, y_dg, cz + D / 2 + 0.05, s=dougong_s)
            if back_panels:
                dougong(acc, cx + xx, y_dg, cz - D / 2 - 0.05, s=dougong_s)
    for sz in (-1, 1):
        for i in (0, 1, 2):
            zz = cz + sz * (D / 2) * (0.15 + 0.35 * i)
            dougong(acc, cx - W / 2 - 0.05, y_dg, zz, s=dougong_s)
            dougong(acc, cx + W / 2 + 0.05, y_dg, zz, s=dougong_s)
    # ---- roof ----
    Wr = W + 2 * ov; Dr = D + 2 * ov
    if roof == 'xieshan':
        roof_xieshan(acc, cx, cz, Wr, Dr, eave, H, mat=tile, ridge_mat=ridge_mat, gable_mat=gable_mat)
    elif roof == 'hip':
        roof_hip(acc, cx, cz, Wr, Dr, eave, H, mat=tile, ridge_mat=ridge_mat)
    elif roof == 'gable':
        roof_gable(acc, cx, cz, Wr, Dr, eave, H, mat=tile, gable_mat=gable_mat, ridge_mat=ridge_mat)
    # ---- plaque ----
    if plaque_tex:
        pw, ph = plaque_size
        plaque(acc, cx, col_top + 0.18, cz + D / 2 + 0.62, pw, ph, plaque_tex, 'south')
    return dict(eave=eave, col_top=col_top, xs=xs)


def double_eave_hip(acc, cx, cz, W, D, floor, H, tile='roof_yellow', ov=1.8,
                    sb1=1.5, sb2=2.6, lift=1.0, nr=5, band_mat='wall_red'):
    """Double-eave hip (重檐庑殿) roof stack on a hall body of size W x D."""
    Wr = W + 2 * ov; Dr = D + 2 * ov
    eave1 = floor + (H - floor) * 0.50
    y1 = floor + (H - floor) * 0.62
    W1 = Wr - 2 * sb1; D1 = Dr - 2 * sb1
    roof_skirt(acc, cx, cz, Wr, Dr, eave1, W1, D1, y1, mat=tile, lift=lift, nr=nr)
    # upper storey band
    y2 = floor + (H - floor) * 0.66
    storey_wall(acc, cx, cz, W1 - 0.2, D1 - 0.2, y1 - 0.25, y2, band_mat)
    # caihua band around upper storey
    yb0 = y2 - 0.45; yb1 = y2
    beam_band(acc, cx - W1 / 2 + 0.1, cx + W1 / 2 - 0.1, cz + D1 / 2 - 0.1, yb0, yb1, 'caihua', 'south')
    beam_band(acc, cx - W1 / 2 + 0.1, cx + W1 / 2 - 0.1, cz - D1 / 2 + 0.1, yb0, yb1, 'caihua', 'north')
    beam_band_z(acc, cz - D1 / 2 + 0.1, cz + D1 / 2 - 0.1, cx + W1 / 2 - 0.1, yb0, yb1, 'caihua', 'east')
    beam_band_z(acc, cz - D1 / 2 + 0.1, cz + D1 / 2 - 0.1, cx - W1 / 2 + 0.1, yb0, yb1, 'caihua', 'west')
    # upper dougong row
    for (x0, x1, fixed, axis) in ((cx - W1 / 2, cx + W1 / 2, cz + D1 / 2 - 0.15, 'x'),
                                  (cx - W1 / 2, cx + W1 / 2, cz - D1 / 2 + 0.15, 'x')):
        nn = max(3, int((x1 - x0) / 1.3))
        for i in range(nn + 1):
            dougong(acc, x0 + (x1 - x0) * i / nn, y2 - 0.42, fixed, s=0.62)
    for (z0, z1, fixed) in ((cz - D1 / 2, cz + D1 / 2, cx + W1 / 2 - 0.15),
                            (cz - D1 / 2, cz + D1 / 2, cx - W1 / 2 + 0.15)):
        for i in (1, 2):
            dougong(acc, fixed, y2 - 0.42, z0 + (z1 - z0) * i / 3, s=0.62)
    # upper roof
    eave2 = floor + (H - floor) * 0.70
    W2 = W + 2 * (ov * 0.62); D2 = D + 2 * (ov * 0.62)
    roof_hip(acc, cx, cz, W2, D2, eave2, H, mat=tile, lift=lift * 0.8, nr=nr)
    return eave1, eave2


def double_eave_xieshan(acc, cx, cz, W, D, floor, H, tile='roof_yellow', ov=1.9,
                        sb1=1.4, sb2=2.4, lift=0.9, nr=5, band_mat='wall_red'):
    Wr = W + 2 * ov; Dr = D + 2 * ov
    eave1 = floor + (H - floor) * 0.50
    y1 = floor + (H - floor) * 0.63
    W1 = Wr - 2 * sb1; D1 = Dr - 2 * sb1
    roof_skirt(acc, cx, cz, Wr, Dr, eave1, W1, D1, y1, mat=tile, lift=lift, nr=nr)
    y2 = floor + (H - floor) * 0.68
    storey_wall(acc, cx, cz, W1 - 0.2, D1 - 0.2, y1 - 0.25, y2, band_mat)
    yb0 = y2 - 0.42; yb1 = y2
    beam_band(acc, cx - W1 / 2 + 0.1, cx + W1 / 2 - 0.1, cz + D1 / 2 - 0.1, yb0, yb1, 'caihua', 'south')
    beam_band(acc, cx - W1 / 2 + 0.1, cx + W1 / 2 - 0.1, cz - D1 / 2 + 0.1, yb0, yb1, 'caihua', 'north')
    beam_band_z(acc, cz - D1 / 2 + 0.1, cz + D1 / 2 - 0.1, cx + W1 / 2 - 0.1, yb0, yb1, 'caihua', 'east')
    beam_band_z(acc, cz - D1 / 2 + 0.1, cz + D1 / 2 - 0.1, cx - W1 / 2 + 0.1, yb0, yb1, 'caihua', 'west')
    for (x0, x1, fixed) in ((cx - W1 / 2, cx + W1 / 2, cz + D1 / 2 - 0.15),
                            (cx - W1 / 2, cx + W1 / 2, cz - D1 / 2 + 0.15)):
        nn = max(3, int((x1 - x0) / 1.2))
        for i in range(nn + 1):
            dougong(acc, x0 + (x1 - x0) * i / nn, y2 - 0.42, fixed, s=0.58)
    for (z0, z1, fixed) in ((cz - D1 / 2, cz + D1 / 2, cx + W1 / 2 - 0.15),
                            (cz - D1 / 2, cz + D1 / 2, cx - W1 / 2 + 0.15)):
        for i in (1, 2):
            dougong(acc, fixed, y2 - 0.42, z0 + (z1 - z0) * i / 3, s=0.58)
    eave2 = floor + (H - floor) * 0.72
    W2 = W + 2 * (ov * 0.62); D2 = D + 2 * (ov * 0.62)
    roof_xieshan(acc, cx, cz, W2, D2, eave2, H, mat=tile, lift=lift * 0.8, nr=nr)
    return eave1, eave2


# =====================================================================
#  MAIN AXIS STRUCTURES
# =====================================================================
def build_zhengyang():
    a = acc('Structure_正阳门_五凤楼', 'Structure_MainAxis')
    zc = Z_ZHENGYANG
    # gate platform with three arched openings: central 4.0/4.6m wide, side 掖门
    holes = [dict(cx=0, w=4.4, top=5.3), dict(cx=-15.5, w=3.2, top=4.0), dict(cx=15.5, w=3.2, top=4.0)]
    arch_wall(a, -24.0, 24.0, 0.0, 8.2, zc - 10.0, zc + 10.0, holes, uvs=3.0)
    # top paving & crenellated parapet
    add_quad(a, (-24, 8.2, zc - 10), (24, 8.2, zc - 10), (24, 8.2, zc + 10), (-24, 8.2, zc + 10), 'stone_paving')
    crenels_x(a, -24.0, 24.0, zc + 9.55, 8.2, half=0.34, period=2.6, h=0.95)
    crenels_x(a, -24.0, 24.0, zc - 9.55, 8.2, half=0.34, period=2.6, h=0.95)
    # arch trim rings (decorative stone frames)
    for h in holes:
        for (sx, zz) in ((1, zc + 10.03), (-1, zc - 10.03)):
            arc = []
            r = h['w'] / 2; spring = h['top'] - r
            for k in range(13):
                aa = math.pi * k / 12
                arc.append((h['cx'] + r * math.cos(aa), spring + r * math.sin(aa)))
            # left & right jambs and arch band via tube (square section)
            pts = [(h['cx'] - r, 0.0, zz)] + [(px, py, zz) for px, py in reversed(arc)] + [(h['cx'] + r, 0.0, zz)]
            tube(a, pts, 0.16, 'stone_plain', sides=4)
    # open red door leaves for the central arch
    for sx in (-1, 1):
        hx = sx * 2.2; hz = zc + 8.3
        ang = math.radians(72) * sx
        dx = math.cos(ang) * 2.2; dz = -math.sin(ang) * 2.2
        p0 = (hx, 0.05, hz); p1 = (hx + dx, 0.05, hz + dz)
        add_quad(a, p0, p1, (p1[0], 4.75, p1[2]), (hx, 4.75, hz), 'door_red',
                 [(0, 0), (1, 0), (1, 1), (0, 1)])
        add_quad(a, (hx, 4.75, hz), (p1[0], 4.75, p1[2]), p1, p0, 'door_red',
                 [(0, 1), (1, 1), (1, 0), (0, 0)])
    # ---- 五凤楼: 5-bay gate tower ----
    hall(a, 0, zc - 1.0, 24.0, 9.5, 19.0, base=8.2, make_base=False, bays=5,
         roof='xieshan', tile='roof_yellow', plaque_tex='plaque_daimiao',
         plaque_size=(2.4, 1.05), door_bays=(0, 1, 2, 3, 4), door_tex='lattice',
         eave_frac=0.58, ov=2.1, dougong_s=0.68)
    # 门洞正上方石额「正陽門」(右起, audit D-02)
    box(a, -1.3, 1.3, 5.64, 6.44, zc + 10.0, zc + 10.08, 'stone_plain')
    add_quad(a, (-1.22, 5.70, zc + 10.10), (1.22, 5.70, zc + 10.10), (1.22, 6.38, zc + 10.10), (-1.22, 6.38, zc + 10.10),
             'plaque_zhengyang', [(0, 0), (1, 0), (1, 1), (0, 1)])
    # balustrade to either side of the tower on platform
    for sx in (-1, 1):
        balustrade(a, [(sx * 12.3, zc + 8.6), (sx * 23.3, zc + 8.6)], 8.2, h=0.95)
    return a


def build_houzai():
    a = acc('Structure_厚载门_望岳阁', 'Structure_MainAxis')
    zc = Z_HOUZAI
    arch_wall(a, -11.0, 11.0, 0.0, 7.6, zc - 10.0, zc + 10.0, [dict(cx=0, w=4.6, top=4.5)], uvs=3.0)
    add_quad(a, (-11, 7.6, zc - 10), (11, 7.6, zc - 10), (11, 7.6, zc + 10), (-11, 7.6, zc + 10), 'stone_paving')
    crenels_x(a, -11, 11, zc - 9.55, 7.6, half=0.34, period=2.5, h=0.9)
    crenels_x(a, -11, 11, zc + 9.55, 7.6, half=0.34, period=2.5, h=0.9)
    # 望岳阁: 5-bay, double-eave hip-and-gable, 通高 ~15.9 m
    cx = 0.0; cz = zc + 0.2; W = 16.5; D = 9.0; fl = 7.6; H = 15.9
    xs = bay_xs(W, 5)
    eave1 = fl + (H - fl) * 0.50
    col_top = eave1 - 1.1
    for xx in xs:
        column(a, cx + xx, cz + D / 2, fl, col_top, 0.27)
        column(a, cx + xx, cz - D / 2, fl, col_top, 0.27)
    for xx in xs[1:-1]:
        column(a, cx + xx, cz + D / 2, fl, col_top, 0.25, base=False)
        column(a, cx + xx, cz - D / 2, fl, col_top, 0.25, base=False)
    for sx in (-1, 1):
        box(a, cx + sx * W / 2 - 0.26, cx + sx * W / 2 + 0.26, fl, col_top, cz - D / 2, cz + D / 2, 'wall_red')
    xsa = [cx + xx for xx in xs]
    facade_panels(a, xsa, cz + D / 2 - 0.25, fl, col_top, 'south', {2}, tile='lattice')
    facade_panels(a, xsa, cz - D / 2 + 0.25, fl, col_top, 'north', {2}, tile='lattice')
    beam_band(a, cx - W / 2, cx + W / 2, cz + D / 2 + 0.02, col_top, col_top + 0.52, 'caihua', 'south')
    beam_band(a, cx - W / 2, cx + W / 2, cz - D / 2 - 0.02, col_top, col_top + 0.52, 'caihua', 'north')
    beam_band_z(a, cz - D / 2, cz + D / 2, cx + W / 2 + 0.02, col_top, col_top + 0.52, 'caihua', 'east')
    beam_band_z(a, cz - D / 2, cz + D / 2, cx - W / 2 - 0.02, col_top, col_top + 0.52, 'caihua', 'west')
    for i in range(5):
        for j in range(4):
            xx = xs[i] + (xs[i + 1] - xs[i]) * j / 4.0
            dougong(a, cx + xx, eave1 - 0.65, cz + D / 2 + 0.05, s=0.66)
            if j in (0, 2):
                dougong(a, cx + xx, eave1 - 0.65, cz - D / 2 - 0.05, s=0.66)
    plaque(a, cx, col_top + 0.18, cz + D / 2 + 0.62, 2.4, 0.92, 'plaque_houzai', 'south')
    double_eave_xieshan(a, cx, cz, W, D, fl, H, tile='roof_yellow', ov=1.9, sb1=1.4, sb2=2.4, lift=0.85, nr=5)
    return a


def build_yaocan():
    """遥参亭 forecourt: 66.2m x 52m, z 248..315; 正殿 19.15x11.4 h11.9; gates & side halls."""
    a = acc('Structure_遥参亭', 'Structure_MainAxis')
    cz = Z_YAOCAN
    # enclosing red walls
    for sx in (-1, 1):
        xw = sx * 26.0
        box(a, xw - 0.35, xw + 0.35, 0, 2.9, 248.0, 315.0, 'wall_red')
        # grey tile coping
        _wall_cap(a, xw, 248.0, 315.0, 2.9, along='z')
    # south + north boundary walls (with gate gaps)
    for zz in (315.0, 248.0):
        for xa, xb in ((-26.0, -7.0), (7.0, 26.0)):
            box(a, xa, xb, 0, 2.9, zz - 0.35, zz + 0.35, 'wall_red')
            _wall_cap(a, zz, xa, xb, 2.9, along='x')
    # south gate (南山门) 3 bay, 12.95 x 5.8, 7.6 m
    hall(a, 0, 312.0, 12.95, 5.8, 7.6, base=0.55, bays=3, roof='xieshan', tile='roof_grey',
         plaque_tex='plaque_taishanxinggong', plaque_size=(2.7, 0.82), door_bays=(1,),
         base_ext=(1.4, 1.6), steps_w=4.8, eave_frac=0.60, ov=1.8, dougong_s=0.58)
    # 山门内柱联 (audit D-13, B: 倚山踞城無雙地／奉神祈福第一宮; 上联在观者右=东)
    for sx, ct in ((1, 'couplet_yaocan_a'), (-1, 'couplet_yaocan_b')):
        add_quad(a, (sx * 3.05 - 0.24, 1.25, 314.86), (sx * 3.05 + 0.24, 1.25, 314.86),
                 (sx * 3.05 + 0.24, 3.75, 314.86), (sx * 3.05 - 0.24, 3.75, 314.86), ct,
                 [(0, 0), (1, 0), (1, 1), (0, 1)])
    # north gate same size
    hall(a, 0, 250.6, 12.95, 5.8, 7.6, base=0.55, bays=3, roof='xieshan', tile='roof_grey',
         door_bays=(1,), base_ext=(1.4, 1.6), steps_w=4.8, eave_frac=0.60, ov=1.8, dougong_s=0.58)
    # main hall 5-bay 19.15 x 11.4 x 11.9 on 21.5 x 14.4 x 0.65 platform
    hall(a, 0, cz, 19.15, 11.4, 11.9, base=0.65, bays=5, roof='xieshan', tile='roof_yellow',
         plaque_tex='plaque_zishengpurun', plaque_size=(2.5, 0.9), door_bays=(1, 2, 3),
         base_ext=(1.2, 1.5), steps_w=6.0, eave_frac=0.57, ov=2.0, dougong_s=0.66)
    # east & west 配殿: 3 bays, 10.8 x 7.75, 7.9 m, hard gable, grey tile
    for sx in (-1, 1):
        hall(a, sx * 17.6, cz + 2.0, 10.8, 7.75, 7.9, base=0.4, bays=3, roof='gable',
             tile='roof_grey', door_bays=(1,), base_ext=(1.2, 1.4), steps_w=4.5,
             eave_frac=0.60, ov=1.6, dougong_s=0.55, plaque_tex=None)
    # 遥参坊 (stone archway) in front: 4 posts, 3 bays, ~10.6m wide
    build_archway(a, 0, 321.0, width=10.6, depth=1.4, height=7.6, style='stone', variant='yaocanfang')
    # iron lions either side
    for sx in (-1, 1):
        lion(a, sx * 4.6, 317.0, s=0.9, mat='iron', face=1)
    # 仪门: small two-column pavilion gate behind south gate
    _small_gate(a, 0, 300.6, W=6.2, D=2.4, H=4.6)
    return a


def _wall_cap(acc, cx_or_cz, z0, z1, y, along='z', length=None):
    """Small grey tile coping on a red courtyard wall."""
    if along == 'z':
        x = cx_or_cz
        box(acc, x - 0.62, x + 0.62, y, y + 0.16, z0, z1, 'ridge_grey')
        # two sloped faces
        add_quad(acc, (x - 0.62, y + 0.16, z0), (x - 0.62, y + 0.16, z1), (x, y + 0.42, z1), (x, y + 0.42, z0), 'roof_grey')
        add_quad(acc, (x + 0.62, y + 0.16, z1), (x + 0.62, y + 0.16, z0), (x, y + 0.42, z0), (x, y + 0.42, z1), 'roof_grey')
    else:
        z = cx_or_cz
        box(acc, z0, z1, y, y + 0.16, z - 0.62, z + 0.62, 'ridge_grey')
        add_quad(acc, (z0, y + 0.16, z + 0.62), (z1, y + 0.16, z + 0.62), (z1, y + 0.42, z), (z0, y + 0.42, z), 'roof_grey')
        add_quad(acc, (z1, y + 0.16, z - 0.62), (z0, y + 0.16, z - 0.62), (z0, y + 0.42, z), (z1, y + 0.42, z), 'roof_grey')


def _small_gate(acc, cx, cz, W=6.2, D=2.4, H=4.6):
    """仪门-like small two-column gate with rolling eave roof."""
    for sx in (-1, 1):
        column(acc, cx + sx * (W / 2 - 0.3), cz, 0.25, H - 1.2, 0.2)
    box(acc, cx - W / 2, cx + W / 2, 0, 0.25, cz - D / 2, cz + D / 2, 'stone_plain')
    beam_band(acc, cx - W / 2, cx + W / 2, cz + 0.12, H - 1.2, H - 0.75, 'caihua', 'south')
    roof_gable(acc, cx, cz, W + 0.8, D + 1.4, H - 0.75, H, mat='roof_grey', gable_mat='wall_red', ridge_mat='ridge_grey')


def build_archway(acc, cx, cz, width=9.8, depth=3.0, height=11.3, style='stone', variant='daimiaofang'):
    """四柱三间三楼式石坊 (岱庙坊) or plain 遥参坊."""
    cols = [-width / 2, -width / 6, width / 6, width / 2]
    H = height
    for i, xx in enumerate(cols):
        hcol = H * (0.78 if i in (0, 3) else 0.86)
        obox(acc, cx + xx, hcol / 2, cz, 0.55 if i in (0, 3) else 0.62, hcol, 0.55, 'stone_plain')
        # base blocks
        obox(acc, cx + xx, 0.55, cz, 1.1, 1.1, 1.3, 'stone_plain')
        obox(acc, cx + xx, 0.18, cz, 1.5, 0.36, 1.8, 'stone_plain')
        # 抱鼓石
        for sz in (-1, 1):
            ico(acc, cx + xx, 0.9, cz + sz * 0.85, 0.36, 0.68, 0.28, 'stone_plain', 1, True)
    # lintels (2 levels) across the three bays
    for yy, hh in ((H * 0.60, 0.55), (H * 0.74, 0.62)):
        obox(acc, cx, yy, cz, width + 0.8, hh, 0.42, 'stone_plain')
    # central bay: 匾板
    # audit D-09: 岱庙坊中央是透雕龙纹石额板，无题名匾；遥参坊额「遙參亭」
    if variant == 'daimiaofang':
        add_quad(acc, (cx - 1.38, H * 0.67 - 0.42, cz + 0.28), (cx + 1.38, H * 0.67 - 0.42, cz + 0.28),
                 (cx + 1.38, H * 0.67 + 0.42, cz + 0.28), (cx - 1.38, H * 0.67 + 0.42, cz + 0.28), 'relief_dragon',
                 [(0, 0), (1, 0), (1, 1), (0, 1)])
        add_quad(acc, (cx + 1.38, H * 0.67 - 0.42, cz - 0.28), (cx - 1.38, H * 0.67 - 0.42, cz - 0.28),
                 (cx - 1.38, H * 0.67 + 0.42, cz - 0.28), (cx + 1.38, H * 0.67 + 0.42, cz - 0.28), 'relief_dragon',
                 [(0, 0), (1, 0), (1, 1), (0, 1)])
    else:
        plaque(acc, cx, H * 0.67, cz + 0.3, 2.6, 0.8, 'plaque_yaocan', 'south')
        plaque(acc, cx, H * 0.67, cz - 0.3, 2.6, 0.8, 'plaque_yaocan', 'north')
    # 匾额 above central bay
    # roofs: 3 small 歇山-ish (楼) — use roof_gable-ish slabs with ridge ornaments
    for (ll, rr, ytop, rh) in ((-width / 2 - 0.8, -width / 6 - 0.2, H * 0.83, 1.25),
                               (-width / 6 + 0.1, width / 6 - 0.1, H * 0.96, 1.6),
                               (width / 6 + 0.2, width / 2 + 0.8, H * 0.83, 1.25)):
        ww = rr - ll
        mid = (ll + rr) / 2
        roof_gable(acc, cx + mid, cz, ww, depth + 1.0, ytop, ytop + rh, mat='roof_grey',
                   gable_mat='stone_plain', ridge_mat='ridge_grey', ornament=True)
        obox(acc, cx + mid, ytop - 0.18, cz, ww + 0.2, 0.36, depth + 0.7, 'stone_plain')
    # couplets on the two inner columns (front / back)
    for sx, tex in (((-1, 'couplet_south_b'), (1, 'couplet_south_a')) if variant == 'daimiaofang' else ()):
        xx = cx + sx * (width / 6 - 0.02)
        add_quad(acc, (xx - 0.19, H * 0.30, cz + 0.36), (xx + 0.19, H * 0.30, cz + 0.36),
                 (xx + 0.19, H * 0.60, cz + 0.36), (xx - 0.19, H * 0.60, cz + 0.36), tex,
                 [(0, 0), (1, 0), (1, 1), (0, 1)])
    for sx, tex in (((-1, 'couplet_north_a'), (1, 'couplet_north_b')) if variant == 'daimiaofang' else ()):
        xx = cx + sx * (width / 6 - 0.02)
        add_quad(acc, (xx + 0.19, H * 0.30, cz - 0.36), (xx - 0.19, H * 0.30, cz - 0.36),
                 (xx - 0.19, H * 0.60, cz - 0.36), (xx + 0.19, H * 0.60, cz - 0.36), tex,
                 [(0, 0), (1, 0), (1, 1), (0, 1)])
    # 石狮 pair in front of inner columns (大狮子)
    if variant == 'daimiaofang':
        for sx in (-1, 1):
            lion(acc, cx + sx * (width / 6 + 0.55), cz + 2.5, s=0.82, mat='stone_plain', face=1, pedestal_h=1.0)
            lion(acc, cx + sx * (width / 6 + 0.55), cz - 2.5, s=0.82, mat='stone_plain', face=-1, pedestal_h=1.0)


def build_peitian():
    a = acc('Structure_配天门', 'Structure_MainAxis')
    hall(a, 0, Z_PEITIAN, 25.35, 10.5, 11.1, base=1.0, bays=5, roof='xieshan',
         tile='roof_yellow', plaque_tex='plaque_peitian', plaque_size=(2.6, 1.0),
         door_bays=(1, 2, 3), base_ext=(2.4, 2.7), steps_w=7.4, eave_frac=0.57,
         ov=2.15, dougong_s=0.68)
    # bronze lions before the gate
    for sx in (-1, 1):
        lion(a, sx * 5.2, Z_PEITIAN + 10.6, s=1.0, mat='bronze', face=1, pedestal_h=0.95)
    return a


def build_renan():
    a = acc('Structure_仁安门', 'Structure_MainAxis')
    hall(a, 0, Z_RENAN, 25.25, 11.15, 11.0, base=1.0, bays=5, roof='xieshan',
         tile='roof_yellow', plaque_tex='plaque_renan', plaque_size=(0.98, 1.9),
         door_bays=(1, 2, 3), base_ext=(2.4, 2.7), steps_w=7.4, eave_frac=0.57,
         ov=2.15, dougong_s=0.68)
    # 门楣横匾「天下歸仁」(audit D-06)
    plaque(a, 0, 4.35, Z_RENAN + 11.15 / 2 + 0.62, 2.6, 0.82, 'plaque_tianxiaguiren', 'south')
    for sx in (-1, 1):
        lion(a, sx * 5.2, Z_RENAN + 10.6, s=1.0, mat='stone_plain', face=1, pedestal_h=0.95)
    return a


# =====================================================================
#  ARCHED WALL
# =====================================================================
def arch_wall(acc, u0, u1, v0, v1, w0, w1, holes, mat='brick_grey', uvs=3.0, xf=None):
    """Wall slab with arched openings. Local frame (u horizontal, v up, w depth).
    holes: list of dict(cx, w, top) — semicircular arch, spring line = top - w/2.
    """
    if xf is None:
        xf = lambda u, v, w: (u, v, w)
    holes = sorted(holes, key=lambda h: h['cx'])
    NS = 12
    def P(u, v, w):
        return xf(u, v, w)
    def fq(a, b, c, d, mm=mat, uv=None):
        add_quad(acc, a, b, c, d, mm, uv)

    # ---- front / back faces ----
    for side, ww in ((0, w0), (1, w1)):
        cur = u0
        for h in holes:
            hw = h['w'] / 2.0
            xl = h['cx'] - hw; xr = h['cx'] + hw
            r = hw; spring = h['top'] - r
            if xl > cur + 1e-6:
                q = [P(cur, v0, ww), P(xl, v0, ww), P(xl, v1, ww), P(cur, v1, ww)]
                add_quad(acc, *q, mat, [(cur / uvs, v0 / uvs), (xl / uvs, v0 / uvs), (xl / uvs, v1 / uvs), (cur / uvs, v1 / uvs)])
            # spandrel over the arch
            for k in range(NS):
                xa = xl + (xr - xl) * k / NS
                xb = xl + (xr - xl) * (k + 1) / NS
                ya = spring + math.sqrt(max(0.0, r * r - (xa - h['cx']) ** 2))
                yb = spring + math.sqrt(max(0.0, r * r - (xb - h['cx']) ** 2))
                add_quad(acc, P(xa, ya, ww), P(xb, yb, ww), P(xb, v1, ww), P(xa, v1, ww), mat,
                         [(xa / uvs, ya / uvs), (xb / uvs, yb / uvs), (xb / uvs, v1 / uvs), (xa / uvs, v1 / uvs)])
            cur = xr
        if cur < u1 - 1e-6:
            add_quad(acc, P(cur, v0, ww), P(u1, v0, ww), P(u1, v1, ww), P(cur, v1, ww), mat,
                     [(cur / uvs, v0 / uvs), (u1 / uvs, v0 / uvs), (u1 / uvs, v1 / uvs), (cur / uvs, v1 / uvs)])

    # ---- outer rim (top, bottom, ends) ----
    for (a, b) in (((u0, v1), (u1, v1)), ((u0, v0), (u1, v0)), ((u0, v0), (u0, v1)), ((u1, v0), (u1, v1))):
        add_quad(acc, P(a[0], a[1], w0), P(b[0], b[1], w0), P(b[0], b[1], w1), P(a[0], a[1], w1), mat)

    # ---- tunnel surfaces for each hole ----
    for h in holes:
        hw = h['w'] / 2.0
        xl = h['cx'] - hw; xr = h['cx'] + hw
        r = hw; spring = h['top'] - r
        # jambs
        for xx in (xl, xr):
            add_quad(acc, P(xx, v0, w0), P(xx, spring, w0), P(xx, spring, w1), P(xx, v0, w1), mat)
        # arch barrel
        for k in range(NS):
            xa = xl + (xr - xl) * k / NS
            xb = xl + (xr - xl) * (k + 1) / NS
            ya = spring + math.sqrt(max(0.0, r * r - (xa - h['cx']) ** 2))
            yb = spring + math.sqrt(max(0.0, r * r - (xb - h['cx']) ** 2))
            add_quad(acc, P(xa, ya, w0), P(xb, yb, w0), P(xb, yb, w1), P(xa, ya, w1), mat)


def crenels_x(acc, x0, x1, zc, y, half=0.45, period=2.8, h=1.05, mat='brick_grey'):
    """Battlements (城堞) along an X-run at height y.  zc is the merlon centre line."""
    L = x1 - x0
    n = max(1, int(L / period))
    w = L / n
    for i in range(n):
        a = x0 + i * w + w * 0.14
        b = x0 + i * w + w * 0.86
        box(acc, a, b, y, y + h, zc - half, zc + half, mat)
        # little cap
        box(acc, a - 0.05, b + 0.05, y + h, y + h + 0.12, zc - half - 0.06, zc + half + 0.06, mat)


def crenels_z(acc, z0, z1, xc, y, half=0.45, period=2.8, h=1.05, mat='brick_grey'):
    L = z1 - z0
    n = max(1, int(L / period))
    w = L / n
    for i in range(n):
        a = z0 + i * w + w * 0.14
        b = z0 + i * w + w * 0.86
        box(acc, xc - half, xc + half, y, y + h, a, b, mat)
        box(acc, xc - half - 0.06, xc + half + 0.06, y + h, y + h + 0.12, a - 0.05, b + 0.05, mat)


# =====================================================================
#  CITY WALL
# =====================================================================
def wall_x(acc, x0, x1, zc, out_sign, gates=()):
    """Straight wall run along X. out_sign = +1 if outer face is +z, -1 if -z.
    gates: list of (cx, w, top).  y from 0..WALL_H.  Tapered section."""
    hb = WALL_BASE / 2.0; ht = WALL_TOP / 2.0
    if gates:
        # local frame: u = x, v = y, w = z ; outer face is at w = zc + out_sign*hb(y)
        # easiest: build flat-ish slab with taper approximated by outer face strips via arch_wall at half thickness
        # Use a slab of thickness = average (base+top)/2 placed on the centreline; add batter skirt below.
        t = WALL_TOP / 2.0
        xf = lambda u, v, w: (u, v, zc + w)
        arch_wall(acc, x0, x1, 0.0, WALL_H, -t, t, [dict(cx=c[0], w=c[1], top=c[2]) for c in gates], xf=xf)
        # batter skirt: outside widening (trapezoid)
        yb = 1.2
        for sgn in (1, -1):
            z_in = zc + sgn * (t - 0.01); z_out = zc + sgn * (hb)
            add_quad(acc, (x0, 0, z_in), (x0, 0, z_out), (x1, 0, z_out), (x1, 0, z_in), 'brick_grey')
            add_quad(acc, (x0, 0, z_out), (x0, yb, z_in), (x1, yb, z_in), (x1, 0, z_out), 'brick_grey',
                     [(x0 / 3, 0), (x0 / 3, 0.4), (x1 / 3, 0.4), (x1 / 3, 0)])
        # top walkway
        add_quad(acc, (x0, WALL_H, zc - t), (x1, WALL_H, zc - t), (x1, WALL_H, zc + t), (x0, WALL_H, zc + t),
                 'stone_paving', [(x0 / 4, -t / 4), (x1 / 4, -t / 4), (x1 / 4, t / 4), (x0 / 4, t / 4)])
        return

    # plain tapered run
    # front / outer face
    for sgn in (1, -1):
        a = (x0, 0, zc + sgn * hb); b = (x1, 0, zc + sgn * hb)
        c = (x1, WALL_H, zc + sgn * ht); d = (x0, WALL_H, zc + sgn * ht)
        add_quad(acc, a, b, c, d, 'brick_grey',
                 [(x0 / 3, 0), (x1 / 3, 0), (x1 / 3, WALL_H / 3), (x0 / 3, WALL_H / 3)])
    # top
    add_quad(acc, (x0, WALL_H, zc - ht), (x1, WALL_H, zc - ht), (x1, WALL_H, zc + ht), (x0, WALL_H, zc + ht),
             'stone_paving', [(x0 / 4, -ht / 4), (x1 / 4, -ht / 4), (x1 / 4, ht / 4), (x0 / 4, ht / 4)])
    # ends
    for xx in (x0, x1):
        add_quad(acc, (xx, 0, zc - hb), (xx, 0, zc + hb), (xx, WALL_H, zc + ht), (xx, WALL_H, zc - ht), 'brick_grey')
    # battlements outer edge, parapet inner edge
    zc_m = zc + out_sign * (ht - 0.5)
    crenels_x(acc, x0, x1, zc_m, WALL_H)
    zc_p = zc - out_sign * (ht - 0.25)
    box(acc, x0, x1, WALL_H, WALL_H + 0.72, zc_p - 0.22, zc_p + 0.22, 'brick_grey')


def wall_z(acc, z0, z1, xc, out_sign, gates=()):
    """Straight wall run along Z. out_sign=+1 if outer face is +x, -1 if -x."""
    hb = WALL_BASE / 2.0; ht = WALL_TOP / 2.0
    if gates:
        t = WALL_TOP / 2.0
        if out_sign > 0:
            xf = lambda u, v, w: (xc + w, v, u)
        else:
            xf = lambda u, v, w: (xc - w, v, u)
        arch_wall(acc, z0, z1, 0.0, WALL_H, -t, t, [dict(cx=c[0], w=c[1], top=c[2]) for c in gates], xf=xf)
        yb = 1.2
        for sgn in (1, -1):
            x_in = xc + sgn * (t - 0.01); x_out = xc + sgn * hb
            add_quad(acc, (x_out, 0, z0), (x_in, 0, z0), (x_in, yb, z0), (x_out, 0, z0), 'brick_grey')
            add_quad(acc, (x_out, 0, z0), (x_out, 0, z1), (x_in, yb, z1), (x_in, yb, z0), 'brick_grey')
        add_quad(acc, (xc - t, WALL_H, z0), (xc - t, WALL_H, z1), (xc + t, WALL_H, z1), (xc + t, WALL_H, z0),
                 'stone_paving')
        return

    for sgn in (1, -1):
        add_quad(acc, (xc + sgn * hb, 0, z0), (xc + sgn * hb, 0, z1),
                 (xc + sgn * ht, WALL_H, z1), (xc + sgn * ht, WALL_H, z0), 'brick_grey',
                 [(z0 / 3, 0), (z1 / 3, 0), (z1 / 3, WALL_H / 3), (z0 / 3, WALL_H / 3)])
    add_quad(acc, (xc - ht, WALL_H, z0), (xc - ht, WALL_H, z1), (xc + ht, WALL_H, z1), (xc + ht, WALL_H, z0), 'stone_paving')
    for zz in (z0, z1):
        add_quad(acc, (xc - hb, 0, zz), (xc + hb, 0, zz), (xc + ht, WALL_H, zz), (xc - ht, WALL_H, zz), 'brick_grey')
    crenels_z(acc, z0, z1, xc + out_sign * (ht - 0.5), WALL_H)
    xc_p = xc - out_sign * (ht - 0.25)
    box(acc, xc_p - 0.22, xc_p + 0.22, WALL_H, WALL_H + 0.72, z0, z1, 'brick_grey')


def build_city_wall():
    """Outer wall ring with gate openings; north wall 厚载门, east 东华门, west 西华门,
    south: 正阳门 block + 仰高门 (east) / 见大门 (west)."""
    a = acc('Structure_CityWall', 'Structure_Walls')
    # south wall runs: from west corner to 见大门, to 正阳门 block, to 仰高门, to east corner
    # gate block footprints: 正阳门 block x[-24,24] z[183.9,203.9]; 见大门 x=-68; 仰高门 x=+68
    S = Z_ZHENGYANG
    # segments left/right of 正阳门 block
    wall_x(a, -WALL_CX, -76.0, S, +1)
    wall_x(a, -60.0, -24.0, S, +1)
    wall_x(a, -76.0, -60.0, S, +1, gates=[(-68, 3.4, 4.6)])
    wall_x(a, 24.0, 60.0, S, +1)
    wall_x(a, 60.0, 76.0, S, +1, gates=[(68, 3.4, 4.6)])
    wall_x(a, 76.0, WALL_CX, S, +1)
    # north wall: two runs flanking 厚载门 block (block x[-11,11], z[-203.9,-183.9])
    wall_x(a, -WALL_CX, -11.0, -WALL_CZ, -1)
    wall_x(a, 11.0, WALL_CX, -WALL_CZ, -1)
    # west wall: gap for 西华门 at z=-70 (block z[-82,-58])
    wall_z(a, -WALL_CZ, -82.0, -WALL_CX, -1)
    wall_z(a, -58.0, WALL_CZ, -WALL_CX, -1)
    # east wall: gap for 东华门 at z=-70
    wall_z(a, -WALL_CZ, -82.0, WALL_CX, +1)
    wall_z(a, -58.0, WALL_CZ, WALL_CX, +1)

    # small gate blocks: 仰高门 / 见大门
    for gx in (-68, 68):
        arch_wall(a, gx - 6.5, gx + 6.5, 0, 8.4, S - 9.5, S + 9.5, [dict(cx=gx, w=3.4, top=4.6)], xf=None)
        box(a, gx - 6.9, gx + 6.9, 8.4, 8.9, S - 10.0, S + 10.0, 'brick_grey')
        # thin parapet
        box(a, gx - 6.9, gx + 6.9, 8.9, 9.6, S - 10.0, S - 9.5, 'brick_grey')
        box(a, gx - 6.9, gx + 6.9, 8.9, 9.6, S + 9.5, S + 10.0, 'brick_grey')
    # 东华门 / 西华门 blocks
    for gx, sgn in ((-WALL_CX, -1), (WALL_CX, 1)):
        arch_wall(a, -82.0, -58.0, 0, 8.6, gx - 8.95, gx + 8.95, [dict(cx=-70.0, w=3.8, top=4.8)],
                  xf=lambda u, v, w: (w, v, u))
        box(a, gx - 8.95, gx + 8.95, 8.6, 9.1, -83.0, -57.0, 'brick_grey')
    return a

# =====================================================================
#  天贶殿 — main hall + interior
# =====================================================================
TK_XS = [-21.835, -17.398, -13.019, -8.348, -3.094, 3.094, 8.348, 13.019, 17.398, 21.835]
TK_Z = [-89.39, -85.5, -81.6, -77.7, -73.7, -72.21]


def loft_ellipse(acc, cx, cz, rows, mat, seg=16, smooth=True, fold=0.0, nfold=10, phase=0.0):
    """Loft elliptical rings: rows = [(y, rx, rz), ...]; optional radial fold (pleats)."""
    rings = []
    for (yy, rx, rz) in rows:
        ring = []
        for k in range(seg):
            aa = 2 * math.pi * k / seg
            ff = 1.0 + fold * math.cos(nfold * aa + phase)
            ring.append((cx + rx * ff * math.cos(aa), yy, cz + rz * ff * math.sin(aa)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            add_quad(acc, rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k], mat, None, smooth)


def caisson(acc, cx, cz, s, y=9.5, depth=1.0, seg=4):
    """Sunken coffered ceiling (藻井): stepped inverted square pyramid with gold centre."""
    w = s / 2.0
    levels = 4
    prev_w = w; prev_y = y
    for k in range(1, levels + 1):
        wk = w * (1 - 0.22 * k)
        yk = y + depth * k / levels
        m = 'paint_teal' if k % 2 == 1 else 'gold'
        # vertical inner band (4 sides)
        for (ax, az, bx, bz) in ((1, 1, -1, 1), (-1, 1, -1, -1), (-1, -1, 1, -1), (1, -1, 1, 1)):
            add_quad(acc,
                     (cx + ax * prev_w, prev_y, cz + az * prev_w), (cx + bx * prev_w, prev_y, cz + bz * prev_w),
                     (cx + bx * prev_w, yk, cz + bz * prev_w), (cx + ax * prev_w, yk, cz + az * prev_w), m)
            add_quad(acc,
                     (cx + ax * prev_w, yk, cz + az * prev_w), (cx + bx * prev_w, yk, cz + bz * prev_w),
                     (cx + bx * wk, yk, cz + bz * wk), (cx + ax * wk, yk, cz + az * wk),
                     'gold' if k % 2 == 0 else 'paint_blue')
        prev_w = wk; prev_y = yk
    # top medallion
    ww = prev_w
    add_quad(acc, (cx - ww, prev_y, cz + ww), (cx + ww, prev_y, cz + ww), (cx + ww, prev_y, cz - ww), (cx - ww, prev_y, cz - ww), 'gold')
    ico(acc, cx, prev_y - 0.12, cz, ww * 0.6, 0.16, ww * 0.6, 'gold', 1, True)


def build_tiankuang():
    a = acc('Structure_天贶殿_Exterior', 'Structure_MainAxis')
    it = acc('Interior_天贶殿', 'Interior_Tiankuang')
    cz = Z_TIANKUANG
    fy = 2.65

    # ---------------- terraces ----------------
    # lower terrace 49.82 x 35.2
    box(a, -24.91, 24.91, 0, 2.05, -100.0, -64.8, 'stone_plain')
    add_quad(a, (-24.91, 2.052, -100.0), (24.91, 2.052, -100.0), (24.91, 2.052, -64.8), (-24.91, 2.052, -64.8), 'stone_paving',
             [(0, 0), (12.4, 0), (12.4, 8.8), (0, 8.8)])
    # stone lip around terrace
    box(a, -25.15, 25.15, 0, 0.35, -100.25, -64.55, 'stone_dark')
    # 殿基 45.67 x 19.75 x 0.6  (top = floor 2.65)
    box(a, -22.835, 22.835, 2.05, 2.65, -91.8, -72.05, 'stone_plain')
    add_quad(a, (-22.835, 2.652, -91.8), (22.835, 2.652, -91.8), (22.835, 2.652, -72.05), (-22.835, 2.652, -72.05),
             'stone_floor', [(0, 0), (15, 0), (15, 6.5), (0, 6.5)])
    # 大露台 29.5 x 21.85, h 2.45
    box(a, -14.75, 14.75, 0, 2.45, -64.8, -42.95, 'stone_plain')
    add_quad(a, (-14.75, 2.452, -64.8), (14.75, 2.452, -64.8), (14.75, 2.452, -42.95), (-14.75, 2.452, -42.95),
             'stone_paving', [(0, 0), (7.4, 0), (7.4, 5.5), (0, 5.5)])
    box(a, -15.0, 15.0, 0, 0.32, -64.8, -42.7, 'stone_dark')
    # steps to 露台 (south) and step from 露台 up to 殿基
    stairs(a, 0, -42.9, 7.6, 2.45, 0.0, mat='stone_plain')
    for sx in (-1, 1):
        stairs(a, sx * 10.2, -42.9, 3.2, 2.45, 0.0, mat='stone_plain')
    box(a, -7.0, 7.0, 2.45, 2.65, -65.15, -64.7, 'stone_plain')
    # balustrades: terrace outer perimeter & 露台
    balustrade(a, [(-24.5, -99.5), (-24.5, -64.9)], 2.05, h=1.05, mat='marble')
    balustrade(a, [(24.5, -99.5), (24.5, -64.9)], 2.05, h=1.05, mat='marble')
    balustrade(a, [(-24.5, -64.9), (-15.1, -64.9)], 2.05, h=1.05, mat='marble')
    balustrade(a, [(15.1, -64.9), (24.5, -64.9)], 2.05, h=1.05, mat='marble')
    balustrade(a, [(-14.5, -64.7), (-14.5, -43.2)], 2.45, h=1.05, mat='marble')
    balustrade(a, [(14.5, -64.7), (14.5, -43.2)], 2.45, h=1.05, mat='marble')
    balustrade(a, [(-14.5, -43.2), (-4.0, -43.2)], 2.45, h=1.05, mat='marble')
    balustrade(a, [(4.0, -43.2), (14.5, -43.2)], 2.45, h=1.05, mat='marble')

    # ---------------- 60 columns ----------------
    for xx in TK_XS:
        column(a, xx, TK_Z[-1], fy, 9.0, 0.39, seg=14)
        column(a, xx, TK_Z[0], fy, 9.0, 0.39, seg=14)
    for zz in TK_Z[1:5]:
        column(a, -21.835, zz, fy, 9.0, 0.39, seg=14)
        column(a, 21.835, zz, fy, 9.0, 0.39, seg=14)
    for zz in TK_Z[1:5]:
        for xx in TK_XS[1:-1]:
            column(a, xx, zz, fy, 9.0, 0.39, seg=14)

    # ---------------- walls ----------------
    box(a, -21.835, 21.835, fy, 9.0, -89.39, -88.85, 'wall_red')         # back (north)
    box(a, 21.3, 21.835, fy, 9.0, -89.39, -72.21, 'wall_red')           # east
    box(a, -21.835, -21.3, fy, 9.0, -89.39, -72.21, 'wall_red')         # west

    # ---------------- front facade: 9 bays ----------------
    zf = -72.05
    for i in range(9):
        xa = TK_XS[i] + 0.42; xb = TK_XS[i + 1] - 0.42
        if i == 4:   # centre bay open doorway
            # tall transom / 走马板 above the door
            add_quad(a, (xa, 7.35, zf), (xb, 7.35, zf), (xb, 9.0, zf), (xa, 9.0, zf), 'lattice',
                     [(0, 0), (1, 0), (1, 1), (0, 1)])
            obox(a, (xa + xb) / 2, 7.30, zf + 0.03, xb - xa, 0.16, 0.14, 'wood_dark')
            # door jambs
            for xx in (xa, xb):
                obox(a, xx, 4.9, zf + 0.05, 0.20, 4.6, 0.22, 'wood_dark')
        else:
            y0 = fy + (0.75 if i in (3, 5) else 3.0)
            add_quad(a, (xa, y0, zf), (xb, y0, zf), (xb, 9.0, zf), (xa, 9.0, zf), 'lattice',
                     [(0, 0), (1, 0), (1, 1), (0, 1)])
            add_quad(a, (xa, fy, zf), (xb, fy, zf), (xb, y0, zf), (xa, y0, zf), 'wall_red')
            for yy in (y0 + 0.04, 8.9):
                obox(a, (xa + xb) / 2, yy, zf + 0.03, xb - xa, 0.12, 0.10, 'wood_dark')
            for k in (1, 2, 3):
                xx = xa + (xb - xa) * k / 4.0
                obox(a, xx, (y0 + 9.0) / 2, zf + 0.03, 0.10, 9.0 - y0, 0.10, 'wood_red')
    # ---------------- beam band + dougong ----------------
    beam_band(a, -21.835, 21.835, -72.16, 9.0, 9.55, 'caihua', 'south')
    beam_band(a, -21.835, 21.835, -89.42, 9.0, 9.55, 'caihua', 'north')
    beam_band_z(a, -89.39, -72.21, 21.86, 9.0, 9.55, 'caihua', 'east')
    beam_band_z(a, -89.39, -72.21, -21.86, 9.0, 9.55, 'caihua', 'west')
    for i in range(9):
        for j in range(4):
            xx = TK_XS[i] + (TK_XS[i + 1] - TK_XS[i]) * j / 4.0
            dougong(a, xx, 10.1, -71.95, s=0.78)
            if j in (0, 2):
                dougong(a, xx, 10.1, -89.65, s=0.78)
    for j in range(2, 4):
        for zz in (TK_Z[j], TK_Z[j + 1]):
            dougong(a, 21.98, 10.1, zz, s=0.78)
            dougong(a, -21.98, 10.1, zz, s=0.78)

    # ---------------- roof: 重檐庑殿 ----------------
    roof_skirt(a, 0, cz, 50.0, 28.0, 10.8, 36.0, 14.0, 14.6, mat='roof_yellow', lift=1.35, power=1.45, nr=6)
    storey_wall(a, 0, cz, 36.0, 14.0, 14.3, 16.0, 'wall_red')
    beam_band(a, -18.0, 18.0, cz + 7.02, 14.9, 15.5, 'caihua', 'south')
    beam_band(a, -18.0, 18.0, cz - 7.02, 14.9, 15.5, 'caihua', 'north')
    beam_band_z(a, cz - 7.0, cz + 7.0, 18.02, 14.9, 15.5, 'caihua', 'east')
    beam_band_z(a, cz - 7.0, cz + 7.0, -18.02, 14.9, 15.5, 'caihua', 'west')
    for i in range(15):
        xx = -17.0 + 34.0 * i / 14.0
        dougong(a, xx, 15.42, cz + 7.05, s=0.62)
        if i % 2 == 0:
            dougong(a, xx, 15.42, cz - 7.05, s=0.62)
    for zz in (cz - 3.5, cz + 3.5):
        dougong(a, 18.05, 15.42, zz, s=0.62)
        dougong(a, -18.05, 15.42, zz, s=0.62)
    roof_hip(a, 0, cz, 42.0, 20.5, 16.0, 22.3, mat='roof_yellow', lift=1.25, nr=6)
    # vertical plaque 宋天贶殿 between the two eaves
    plaque(a, 0, 15.05, cz + 7.22, 0.98, 1.92, 'plaque_tiankuang', 'south')
    # corner ridge stones / chiwen handled by roof functions

    # ---------------- 御碑亭 (2), 香炉, 铁桶, 扶桑石, 阁老池 ----------------
    for sx in (-1, 1):
        pavilion(a, sx * 24.6, -21.0, 6.2, 6.2, 1.0, 7.9, tile='roof_yellow', double=True,
                 stele_h=3.0, stele_w=0.95, stele_tex='stele_weathered')
    # large incense burner on the terrace; two iron vats
    incense_burner(a, 0, -48.2, s=1.05, mat='iron', y0=2.45)
    for sx in (-1, 1):
        iron_vat(a, sx * 9.5, -55.0, s=1.0, mat='iron', y0=2.45)
    # 孤忠柏, 扶桑石, 阁老池
    tree(a, 0, -52.5, 'cypress', s=0.85, seed=7)
    rock(a, 0, -57.5, s=1.25, seed=3, mat='stone_dark')
    _geisao_pool(a, 0, -66.0)
    # a pair of stone steles in courtyard (e.g. 大观圣作之碑)
    stele(a, 14.0, -52.0, w=1.1, h=3.4, tex='stele_fengsi')   # 大宋封祀壇頌 (天贶殿前东碑台)
    stele(a, -14.0, -52.0, w=1.1, h=3.4, tex='stele_weathered')
    stele(a, 16.0, -78.0, w=1.0, h=2.8, tex='stele_weathered')
    stele(a, -16.0, -78.0, w=1.0, h=2.8, tex='stele_weathered')

    # =============== INTERIOR ===============
    # floor
    add_quad(it, (-21.6, 2.655, -89.2), (21.6, 2.655, -89.2), (21.6, 2.655, -72.0), (-21.6, 2.655, -72.0), 'stone_floor',
             [(0, 0), (14, 0), (14, 5.6), (0, 5.6)])
    # red carpet in the centre aisle
    box(it, -2.6, 2.6, 2.655, 2.70, -84.0, -73.0, 'robe_red')
    # murals: east (u .00-.27), north (.27-.73), west (.73-1.0)
    m_y0, m_y1 = 3.35, 6.65
    add_quad(it, (21.29, m_y0, -73.2), (21.29, m_y0, -88.8), (21.29, m_y1, -88.8), (21.29, m_y1, -73.2), 'mural',
             [(0.0, 0), (0.27, 0), (0.27, 1), (0.0, 1)])
    add_quad(it, (21.3, m_y0, -88.84), (-21.3, m_y0, -88.84), (-21.3, m_y1, -88.84), (21.3, m_y1, -88.84), 'mural',
             [(0.27, 0), (0.73, 0), (0.73, 1), (0.27, 1)])
    add_quad(it, (-21.29, m_y0, -88.8), (-21.29, m_y0, -73.2), (-21.29, m_y1, -73.2), (-21.29, m_y1, -88.8), 'mural',
             [(0.73, 0), (1.0, 0), (1.0, 1), (0.73, 1)])
    # gold trim above the mural band
    for (x0, x1, zz) in ((-21.3, 21.3, -88.78),):
        box(it, x0, x1, 6.68, 6.78, zz - 0.03, zz + 0.03, 'gold')
    # ceiling plane
    add_quad(it, (-21.6, 9.5, -89.0), (21.6, 9.5, -89.0), (21.6, 9.5, -72.0), (-21.6, 9.5, -72.0), 'ceiling',
             [(0, 0), (9, 0), (9, 3.6), (0, 3.6)])
    # beams below ceiling
    for zz in TK_Z[1:5]:
        obox(it, 0, 9.28, zz, 43.0, 0.40, 0.34, 'wood_red')
    for xx in TK_XS[1:-1]:
        obox(it, xx, 9.36, -81.0, 0.30, 0.26, 15.6, 'wood_red')
    # 藻井: 明间 + 两次间
    caisson(it, 0, -81.5, 5.3, 9.5, 1.05)
    caisson(it, -5.72, -81.5, 4.4, 9.5, 0.95)
    caisson(it, 5.72, -81.5, 4.4, 9.5, 0.95)

    # ================= ROUND-2: sculpted 泰山神 / 神龛 / 侍从 / 背光 / 香烟 / 光晕 =================
    rngd = random.Random(2026)

    def ribbon(p0, p1, w, mat):
        d = Vector((p1[0] - p0[0], p1[1] - p0[1], 0.0))
        if d.length < 1e-6:
            return
        d.normalize()
        nx, ny = -d.y * w / 2, d.x * w / 2
        add_quad(it, (p0[0] - nx, p0[1] - ny, p0[2]), (p0[0] + nx, p0[1] + ny, p0[2]),
                 (p1[0] + nx, p1[1] + ny, p1[2]), (p1[0] - nx, p1[1] - ny, p1[2]), mat)

    # ---------- 须弥座 + 宝座 + 靠背 ----------
    box(it, -3.05, 3.05, fy, fy + 0.22, -87.15, -82.85, 'wood_dark')
    box(it, -2.75, 2.75, fy + 0.22, fy + 0.62, -86.95, -83.05, 'wood_dark')
    box(it, -3.05, 3.05, fy + 0.62, fy + 0.82, -87.15, -82.85, 'robe_red')
    box(it, -3.1, 3.1, fy + 0.80, fy + 0.88, -87.2, -82.8, 'gold')
    box(it, -2.35, 2.35, fy + 0.88, fy + 2.05, -86.75, -84.05, 'wood_dark')          # seat
    box(it, -2.42, 2.42, fy + 2.0, fy + 2.18, -86.85, -83.95, 'robe_red')
    box(it, -2.48, 2.48, fy + 2.16, fy + 2.26, -86.9, -83.9, 'gold')
    # backrest + carved frame
    box(it, -2.35, 2.35, fy + 2.2, 8.55, -87.1, -86.82, 'wood_dark')
    box(it, -2.45, 2.45, 8.55, 8.7, -87.15, -86.75, 'gold')
    for sx in (-1, 1):
        box(it, sx * 2.3 - 0.1, sx * 2.3 + 0.1, fy + 2.2, 8.55, -86.95, -86.7, 'gold')
        # dragon-head armrest
        tube(it, [(sx * 2.15, 4.95, -86.6), (sx * 2.22, 4.95, -85.7), (sx * 2.12, 5.15, -85.0), (sx * 1.98, 5.42, -84.55)],
             0.12, 'gold', sides=6, smooth=True)
        ico(it, sx * 1.96, 5.46, -84.48, 0.17, 0.19, 0.22, 'gold', 2, True)
        ico(it, sx * 1.96, 5.52, -84.28, 0.09, 0.08, 0.11, 'gold', 1, True)
    # step in front
    box(it, -2.0, 2.0, fy, fy + 0.24, -82.85, -82.15, 'stone_plain')

    # ---------- 背光 (halo mandorla) + aura ----------
    halo_z = -86.66
    add_quad(it, (-2.5, 4.6, halo_z), (2.5, 4.6, halo_z), (2.5, 9.4, halo_z), (-2.5, 9.4, halo_z),
             'fx_halo', [(0, 0), (1, 0), (1, 1), (0, 1)])
    add_quad(it, (-3.4, 3.6, halo_z - 0.04), (3.4, 3.6, halo_z - 0.04), (3.4, 9.4, halo_z - 0.04), (-3.4, 9.4, halo_z - 0.04),
             'fx_aura', [(0, 0), (1, 0), (1, 1), (0, 1)])

    # ---------- 神像: 坐姿泰山神, 4.4 m (y 4.75..8.2) ----------
    # lower robe (red hem) + gold upper robe, with 12 radial pleats
    loft_ellipse(it, 0, -84.75, [(4.82, 1.86, 1.12), (5.05, 1.80, 1.08), (5.32, 1.70, 1.02), (5.62, 1.60, 0.96)],
                 'robe_red', seg=28, fold=0.055, nfold=12, phase=0.2)
    loft_ellipse(it, 0, -84.75, [(5.60, 1.60, 0.96), (5.88, 1.50, 0.92), (6.15, 1.40, 0.87), (6.40, 1.30, 0.82),
                                  (6.62, 1.20, 0.76), (6.82, 1.08, 0.68), (6.98, 0.94, 0.60), (7.12, 0.72, 0.48),
                                  (7.22, 0.48, 0.36), (7.28, 0.34, 0.30)],
                 'robe_gold', seg=28, fold=0.045, nfold=12, phase=0.2)
    # gold trim at hem boundary + sash
    loft_ellipse(it, 0, -84.75, [(5.56, 1.66, 1.0), (5.64, 1.64, 0.99)], 'gold', seg=28, fold=0.05, nfold=12)
    loft_ellipse(it, 0, -84.75, [(6.14, 1.44, 0.90), (6.24, 1.42, 0.89)], 'robe_red', seg=28, fold=0.045, nfold=12)
    # lap / knees (seated, knees forward)
    for sx in (-1, 1):
        ico(it, sx * 0.95, 5.28, -83.78, 0.68, 0.60, 0.66, 'robe_gold', 2, True)
        ico(it, sx * 0.95, 5.20, -83.34, 0.43, 0.36, 0.32, 'robe_red', 2, True)
    # 蔽膝 (front apron panel) + gold edges
    add_quad(it, (-0.44, 4.95, -83.66), (0.44, 4.95, -83.66), (0.30, 6.1, -83.68), (-0.30, 6.1, -83.68), 'caihua',
             [(0, 0), (1, 0), (1, 1), (0, 1)])
    ribbon((-0.435, 4.96, -83.65), (-0.31, 6.08, -83.67), 0.055, 'gold')
    ribbon((0.435, 4.96, -83.65), (0.31, 6.08, -83.67), 0.055, 'gold')
    # chest medallion (团龙) + necklace/璎珞
    ico(it, 0, 6.72, -83.72, 0.30, 0.30, 0.05, 'gold', 2, True)
    ico(it, 0, 6.72, -83.68, 0.20, 0.20, 0.04, 'robe_red', 1, True)
    for sx in (-1, 1):
        for k in range(4):
            ico(it, sx * (0.55 + 0.12 * k), 6.92 - 0.11 * k, -83.78, 0.05, 0.05, 0.04, 'gold', 0, True)
    # lapels (交领) crossing chest
    ribbon((-0.62, 7.12, -84.0), (0.12, 5.95, -83.74), 0.16, 'robe_red')
    ribbon((0.62, 7.12, -84.0), (-0.12, 5.95, -83.74), 0.16, 'robe_red')
    ribbon((-0.58, 7.10, -83.99), (0.14, 5.97, -83.73), 0.035, 'gold')
    ribbon((0.58, 7.10, -83.99), (-0.14, 5.97, -83.73), 0.035, 'gold')
    # 云肩 (cloud collar, pleated)
    loft_ellipse(it, 0, -84.65, [(6.80, 1.22, 0.78), (6.90, 1.14, 0.74), (7.02, 0.9, 0.62)], 'gold',
                 seg=24, fold=0.16, nfold=10, phase=0.3)
    # shoulders, upper arms, sleeves, hands holding 圭
    for sx in (-1, 1):
        ico(it, sx * 1.16, 6.72, -84.45, 0.42, 0.36, 0.46, 'robe_gold', 3, True)
        ico(it, sx * 1.24, 6.2, -84.3, 0.29, 0.42, 0.34, 'robe_gold', 3, True)
        ico(it, sx * 0.90, 5.98, -83.98, 0.30, 0.38, 0.32, 'robe_red', 3, True)
        ico(it, sx * 0.68, 6.05, -83.8, 0.22, 0.26, 0.22, 'robe_gold', 2, True)
        # palm + fingers gripping the tablet
        ico(it, sx * 0.30, 6.28, -83.66, 0.135, 0.17, 0.11, 'skin', 2, True)
        for k in range(4):
            ico(it, sx * (0.18 + 0.055 * k), 6.24 + 0.065 * (k - 1.5), -83.62, 0.05, 0.03, 0.05, 'skin', 1, True)
        ico(it, sx * 0.20, 6.10, -83.62, 0.055, 0.07, 0.05, 'skin', 1, True)   # thumb
    # 圭 (jade tablet) with gold grip
    box(it, -0.115, 0.115, 5.92, 6.72, -83.68, -83.58, 'jade_white')
    add_quad(it, (-0.115, 6.72, -83.68), (0.115, 6.72, -83.68), (0.115, 6.72, -83.58), (-0.115, 6.72, -83.58), 'jade_white')
    # pointed tip (ends below chin so it never hides the face)
    tip = (0, 6.90, -83.63)
    for a0, b0 in (((-0.115, 6.72, -83.68), (0.115, 6.72, -83.68)), ((0.115, 6.72, -83.58), (-0.115, 6.72, -83.58))):
        it.face([a0, b0, tip], 'jade_white', None, False)
    for a0, b0 in (((-0.115, 6.72, -83.68), (-0.115, 6.72, -83.58)), ((0.115, 6.72, -83.58), (0.115, 6.72, -83.68))):
        it.face([a0, b0, tip], 'jade_white', None, False)
    box(it, -0.14, 0.14, 5.88, 6.02, -83.70, -83.56, 'gold')
    # neck
    cyl(it, 0, -84.48, 7.12, 7.34, 0.25, 'skin', 16)
    # head: skull + jaw
    ico(it, 0, 7.60, -84.56, 0.40, 0.43, 0.41, 'skin', 3, True)
    ico(it, 0, 7.42, -84.42, 0.325, 0.30, 0.31, 'skin', 3, True)
    # ears
    for sx in (-1, 1):
        ico(it, sx * 0.405, 7.57, -84.54, 0.055, 0.13, 0.11, 'skin', 2, True)
    # brows (angled)
    for sx in (-1, 1):
        ico(it, sx * 0.175, 7.66, -84.17, 0.115, 0.022, 0.030, 'wood_dark', 2, True, rot=(0, sx * 0.22, 0))
    # eyes: sclera + iris + upper lid
    for sx in (-1, 1):
        ico(it, sx * 0.172, 7.575, -84.168, 0.056, 0.026, 0.020, 'white', 2, True)
        ico(it, sx * 0.166, 7.573, -84.146, 0.026, 0.027, 0.020, 'black', 1, True)
        ico(it, sx * 0.172, 7.606, -84.164, 0.080, 0.016, 0.024, 'skin', 1, True)
        ico(it, sx * 0.172, 7.548, -84.166, 0.070, 0.010, 0.020, 'skin', 1, True)
    # nose: bridge + tip + wings
    ico(it, 0, 7.535, -84.13, 0.045, 0.145, 0.065, 'skin', 3, True)
    ico(it, 0, 7.448, -84.035, 0.058, 0.050, 0.070, 'skin', 3, True)
    for sx in (-1, 1):
        ico(it, sx * 0.056, 7.43, -84.08, 0.036, 0.032, 0.045, 'skin', 2, True)
    # cheeks
    for sx in (-1, 1):
        ico(it, sx * 0.205, 7.43, -84.19, 0.10, 0.115, 0.085, 'skin', 3, True)
    # lips
    ico(it, 0, 7.325, -84.125, 0.10, 0.022, 0.045, 'robe_red', 2, True)
    ico(it, 0, 7.295, -84.125, 0.085, 0.025, 0.04, 'robe_red', 2, True)
    # moustache (two curved strands per side) + chin beard
    for sx in (-1, 1):
        tube(it, [(sx * 0.025, 7.365, -84.12), (sx * 0.12, 7.34, -84.12), (sx * 0.23, 7.28, -84.11), (sx * 0.28, 7.20, -84.1)],
             0.012, 'wood_dark', sides=5, smooth=True)
        tube(it, [(sx * 0.02, 7.34, -84.105), (sx * 0.10, 7.31, -84.11), (sx * 0.19, 7.24, -84.11)],
             0.010, 'wood_dark', sides=4, smooth=True)
    ico(it, 0, 7.17, -84.18, 0.16, 0.20, 0.13, 'wood_dark', 2, True)
    tube(it, [(0, 7.26, -84.15), (0, 7.05, -84.16), (0, 6.86, -84.17), (0, 6.68, -84.18)],
         0.085, 'wood_dark', sides=6, smooth=True, radii=[0.11, 0.115, 0.07, 0.02])
    for sx in (-0.11, 0.11):
        tube(it, [(sx, 7.22, -84.17), (sx * 1.2, 7.0, -84.18), (sx * 1.25, 6.78, -84.18)],
             0.05, 'wood_dark', sides=5, smooth=True, radii=[0.06, 0.05, 0.015])
    # hair sideburns
    for sx in (-1, 1):
        ico(it, sx * 0.33, 7.66, -84.42, 0.09, 0.17, 0.13, 'black', 1, True)
    # ---------- 冕冠 ----------
    cyl(it, 0, -84.56, 7.86, 7.99, 0.405, 'black', 18, rtop=0.42)
    cyl(it, 0, -84.56, 7.80, 7.86, 0.43, 'gold', 18, rtop=0.43)
    ico(it, 0, 8.0, -84.16, 0.10, 0.10, 0.06, 'gold', 2, True)
    # 綖板 + gold edging
    box(it, -0.84, 0.84, 8.02, 8.13, -85.12, -84.0, 'black')
    box(it, -0.86, 0.86, 8.0, 8.05, -85.14, -83.98, 'gold')
    box(it, -0.85, 0.85, 8.115, 8.16, -85.13, -83.99, 'gold')
    # 簪 (pin)
    tube(it, [(-0.56, 7.99, -84.56), (0.56, 7.99, -84.56)], 0.022, 'gold', sides=5, smooth=True)
    # 旒 (bead strings, front 6 x 4 beads, back 6 x 3)
    for k in range(6):
        bx = -0.625 + 0.25 * k
        for j, yy in enumerate((7.96, 7.855, 7.75, 7.645)):
            ico(it, bx, yy, -84.11, 0.030, 0.030, 0.030, ('gold' if j % 2 == 0 else 'jade_green'), 1, True)
        for yy in (7.96, 7.87, 7.78):
            ico(it, bx, yy, -85.01, 0.030, 0.030, 0.030, ('gold' if yy > 7.9 else 'jade_green'), 1, True)

    # ---------- 供桌 / 五供 / 香炉 / 烛焰 ----------
    box(it, -2.3, 2.3, fy, 3.78, -82.3, -81.05, 'wood_dark')
    box(it, -2.45, 2.45, 3.78, 3.88, -82.45, -80.9, 'wood_dark')
    box(it, -2.47, 2.47, 3.87, 3.92, -82.47, -80.88, 'gold')
    # yellow table runner
    add_quad(it, (-1.4, 3.925, -82.4), (1.4, 3.925, -82.4), (1.4, 3.925, -80.95), (-1.4, 3.925, -80.95), 'gold')
    incense_burner(it, 0, -81.65, s=0.42, mat='bronze', y0=3.9)
    for sx in (-1, 1):
        cyl(it, sx * 1.55, -81.65, 3.9, 4.05, 0.2, 'bronze', 10, rtop=0.12)
        cyl(it, sx * 1.55, -81.65, 4.05, 4.5, 0.055, 'bronze', 8)
        cyl(it, sx * 1.55, -81.65, 4.5, 4.57, 0.18, 'bronze', 10)
        cyl(it, sx * 1.55, -81.65, 4.57, 4.82, 0.075, 'white', 8)
        ico(it, sx * 1.55, 4.90, -81.65, 0.032, 0.075, 0.032, 'flame_glow', 1, True)
        loft_ellipse(it, sx * 0.85, -81.65, [(3.9, 0.12, 0.12), (4.12, 0.21, 0.21), (4.4, 0.16, 0.16), (4.58, 0.1, 0.1)], 'bronze', 12)
        # offering plates with fruit
        for kx in (-0.3, 0.3):
            cyl(it, sx * 0.85 + kx, -81.65, 3.9, 3.96, 0.12, 'gold', 10)
            ico(it, sx * 0.85 + kx, 4.03, -81.65, 0.085, 0.085, 0.085, 'robe_red', 1, True)
    # 拜垫
    box(it, -0.95, 0.95, 2.66, 2.78, -80.1, -79.2, 'robe_red')
    box(it, -1.05, 1.05, 2.64, 2.7, -80.25, -79.05, 'gold')
    # plaques
    plaque(it, 0, 8.35, -72.75, 2.3, 0.88, 'plaque_dadeyuesheng', 'north')
    plaque(it, 0, 8.62, -84.15, 2.4, 0.78, 'plaque_peitianzuozhen', 'south')

    # ---------- 侍从 4 尊 ----------
    def attendant(ax, az, s=1.0, robe='robe_red', beard=True, cap='wings'):
        y0a = fy
        box(it, ax - 0.45 * s, ax + 0.45 * s, y0a, y0a + 0.16, az - 0.45 * s, az + 0.45 * s, 'stone_plain')
        yb = y0a + 0.16
        hh = 2.85 * s
        loft_ellipse(it, ax, az, [(yb, 0.36 * s, 0.26 * s), (yb + hh * 0.18, 0.40 * s, 0.29 * s),
                                   (yb + hh * 0.40, 0.34 * s, 0.25 * s), (yb + hh * 0.55, 0.33 * s, 0.24 * s),
                                   (yb + hh * 0.70, 0.38 * s, 0.27 * s), (yb + hh * 0.83, 0.42 * s, 0.28 * s),
                                   (yb + hh * 0.90, 0.24 * s, 0.20 * s), (yb + hh * 0.95, 0.15 * s, 0.14 * s)],
                     robe, seg=14, fold=0.05, nfold=8)
        hy = yb + hh * 0.99
        ico(it, ax, hy, az, 0.19 * s, 0.22 * s, 0.195 * s, 'skin', 2, True)
        # eyes
        for sx in (-1, 1):
            ico(it, ax + sx * 0.075 * s, hy + 0.02 * s, az + 0.17 * s, 0.03 * s, 0.015 * s, 0.015 * s, 'black', 0, True)
        if beard:
            ico(it, ax, hy - 0.16 * s, az + 0.13 * s, 0.10 * s, 0.16 * s, 0.08 * s, 'wood_dark', 1, True)
        if cap == 'wings':
            box(it, ax - 0.16 * s, ax + 0.16 * s, hy + 0.16 * s, hy + 0.30 * s, az - 0.15 * s, az + 0.15 * s, 'black')
            for sx in (-1, 1):
                box(it, ax + sx * 0.33 * s - 0.16 * s, ax + sx * 0.33 * s + 0.16 * s, hy + 0.20 * s, hy + 0.24 * s,
                    az - 0.035 * s, az + 0.035 * s, 'black')
        else:
            ico(it, ax, hy + 0.20 * s, az, 0.13 * s, 0.12 * s, 0.13 * s, 'black', 1, True)
        # sleeves + hands in front holding a 笏
        for sx in (-1, 1):
            ico(it, ax + sx * 0.41 * s, yb + hh * 0.69, az + 0.03 * s, 0.17 * s, 0.36 * s, 0.17 * s, robe, 2, True)
            ico(it, ax + sx * 0.28 * s, yb + hh * 0.60, az + 0.28 * s, 0.11 * s, 0.13 * s, 0.11 * s, 'skin', 1, True)
        box(it, ax - 0.045 * s, ax + 0.045 * s, yb + hh * 0.58, yb + hh * 0.83, az + 0.30 * s, az + 0.34 * s, 'jade_white')
        # sash
        loft_ellipse(it, ax, az, [(yb + hh * 0.56, 0.355 * s, 0.26 * s), (yb + hh * 0.60, 0.345 * s, 0.25 * s)], 'gold', seg=14)

    attendant(-3.55, -82.6, 1.06, 'robe_red', True, 'wings')
    attendant(3.55, -82.6, 1.06, 'robe_red', True, 'wings')
    attendant(-5.8, -81.8, 0.90, 'robe_gold', False, 'bun')
    attendant(5.8, -81.8, 0.90, 'robe_gold', False, 'bun')

    # ---------- 幡 (hanging banners) / 宫灯 ----------
    for bx, bz in ((-8.6, -80.6), (8.6, -80.6), (-10.6, -76.0), (10.6, -76.0)):
        bw = 0.55
        by0, by1 = 5.0, 9.35
        add_quad(it, (bx - bw / 2, by0, bz), (bx + bw / 2, by0, bz), (bx + bw / 2, by1, bz), (bx - bw / 2, by1, bz), 'robe_red',
                 [(0, 0), (1, 0), (1, 1), (0, 1)])
        add_quad(it, (bx - bw / 2 - 0.02, by0, bz - 0.02), (bx - bw / 2 + 0.06, by0, bz - 0.02), (bx - bw / 2 + 0.06, by1, bz - 0.02), (bx - bw / 2 - 0.02, by1, bz - 0.02), 'gold')
        add_quad(it, (bx + bw / 2 - 0.06, by0, bz - 0.02), (bx + bw / 2 + 0.02, by0, bz - 0.02), (bx + bw / 2 + 0.02, by1, bz - 0.02), (bx + bw / 2 - 0.06, by1, bz - 0.02), 'gold')
        box(it, bx - bw / 2 - 0.06, bx + bw / 2 + 0.06, by1, by1 + 0.1, bz - 0.05, bz + 0.05, 'gold')
        for k in range(3):
            tube(it, [(bx - 0.15 + 0.15 * k, by0, bz), (bx - 0.15 + 0.15 * k, by0 - 0.35, bz)], 0.02, 'gold', sides=4)
    for lx, lz in ((-8.2, -77.4), (8.2, -77.4)):
        tube(it, [(lx, 9.4, lz), (lx, 7.3, lz)], 0.02, 'wood_dark', sides=4)
        ico(it, lx, 6.95, lz, 0.30, 0.36, 0.30, 'robe_red', 2, True)
        ico(it, lx, 7.31, lz, 0.20, 0.06, 0.20, 'gold', 1, True)
        ico(it, lx, 6.58, lz, 0.20, 0.06, 0.20, 'gold', 1, True)
        ico(it, lx, 6.95, lz, 0.14, 0.18, 0.14, 'mote_glow', 1, True)

    # ---------- 香烟 (smoke cards) + 光点 motes ----------
    for (scx, scz, sw, sh, ang) in ((0.0, -81.6, 1.5, 3.2, 0.0), (0.05, -81.55, 1.1, 2.8, 1.1), (-0.05, -81.6, 1.2, 3.0, 2.2)):
        ca, sa = math.cos(ang), math.sin(ang)
        ux = (ca * sw / 2, 0, sa * sw / 2)
        c0 = (scx, 4.4, scz)
        add_quad(it, (c0[0] - ux[0], c0[1], c0[2] - ux[2]), (c0[0] + ux[0], c0[1], c0[2] + ux[2]),
                 (c0[0] + ux[0], c0[1] + sh, c0[2] + ux[2]), (c0[0] - ux[0], c0[1] + sh, c0[2] - ux[2]),
                 'fx_smoke', [(0, 0), (1, 0), (1, 1), (0, 1)])
    for i in range(46):
        mx = rngd.uniform(-5.0, 5.0)
        my = rngd.uniform(4.2, 8.8)
        mz = rngd.uniform(-86.0, -78.0)
        rr = rngd.uniform(0.008, 0.028)
        ico(it, mx, my, mz, rr, rr, rr, 'mote_glow', 0, True)

    return a




# =====================================================================
#  GROUND, CORRIDORS, SIDE COURTS, GARDEN, TREES
# =====================================================================
def build_ground():
    a = acc('Ground_岱庙', 'Ground')
    add_quad(a, (-118.35, -0.02, -202.85), (118.35, -0.02, -202.85), (118.35, -0.02, 323.4), (-118.35, -0.02, 323.4), 'brick_ground',
             [(-118.35 / 4, -202.85 / 4), (118.35 / 4, -202.85 / 4), (118.35 / 4, 323.4 / 4), (-118.35 / 4, 323.4 / 4)])
    # main stone walkways (slightly raised)
    def pave(x0, x1, z0, z1):
        add_quad(a, (x0, 0.015, z0), (x1, 0.015, z0), (x1, 0.015, z1), (x0, 0.015, z1), 'stone_paving',
                 [(x0 / 4, z0 / 4), (x1 / 4, z0 / 4), (x1 / 4, z1 / 4), (x0 / 4, z1 / 4)])
    pave(-5.5, 5.5, -42.0, 317.0)
    pave(-5.5, 5.5, -202.0, -100.0)
    pave(-100, 100, 60.0, 66.0)
    pave(-100, 100, 180.0, 186.0)
    pave(-31.0, 31.0, -26.0, -20.0)
    pave(-49.0, 49.0, 196.0, 204.0)
    # green beds / lawns
    beds = [
        (8, 32, 108, 176), (-32, -8, 108, 176),
        (8, 30, 44, 84), (-30, -8, 44, 84),
        (46, 96, 70, 125), (-96, -46, 70, 125),
        (56, 100, -148, -100), (-100, -56, -148, -100),
        (-96, 96, -190, -134),
        (17, 29, -40, -22), (-29, -17, -40, -22),
    ]
    for (x0, x1, z0, z1) in beds:
        box(a, x0, x1, 0.0, 0.09, z0, z1, 'grass')
    return a


def corridor(acc, x0, x1, z0, z1, h_eave=2.9, h_ridge=3.9):
    """Covered corridor (廊庑) running along Z (rectangle footprint)."""
    cx = (x0 + x1) / 2.0
    W = x1 - x0
    n = max(1, int(round((z1 - z0) / 2.8)))
    for i in range(n + 1):
        zz = z0 + (z1 - z0) * i / n
        for xx in (x0 + 0.22, x1 - 0.22):
            column(acc, xx, zz, 0.0, h_eave - 0.45, 0.15, mat='stone_plain', seg=8, base=False)
    # low back wall (stele wall) on the side further from the courtyard (outer side)
    # (handled by caller via corridors orientation; here: both sides get a low sill)
    # beams
    for xx in (x0 + 0.22, x1 - 0.22):
        box(acc, xx - 0.12, xx + 0.12, h_eave - 0.45, h_eave - 0.20, z0, z1, 'wood_red')
    beam_band_z(acc, z0, z1, x1 - 0.22, h_eave - 0.70, h_eave - 0.32, 'caihua', 'east')
    beam_band_z(acc, z0, z1, x0 + 0.22, h_eave - 0.70, h_eave - 0.32, 'caihua', 'west')
    # roof: two slopes (ridge along z)
    for sgn, xe in ((-1, x0 - 0.55), (1, x1 + 0.55)):
        add_quad(acc,
                 (xe, h_eave, z0), (xe, h_eave, z1), (cx, h_ridge, z1), (cx, h_ridge, z0),
                 'roof_grey', [(z0 / 2.6, 0), (z1 / 2.6, 0), (z1 / 2.6, 0.8), (z0 / 2.6, 0.8)], smooth=True)
    box(acc, cx - 0.16, cx + 0.16, h_ridge - 0.02, h_ridge + 0.22, z0, z1, 'ridge_grey')
    # end caps
    for zz in (z0, z1):
        for sgn, xe in ((-1, x0 - 0.55), (1, x1 + 0.55)):
            acc.face([(xe, h_eave, zz), (cx, h_ridge, zz), (cx, h_eave, zz)], 'roof_grey', None, False)


def build_corridors():
    a = acc('Corridors_环廊', 'Corridors')
    # east / west long corridors, z -112 .. 29
    corridor(a, 30.0, 33.6, -112.0, 29.0)
    corridor(a, -33.6, -30.0, -112.0, 29.0)
    # north corridor
    corridor(a, -33.6, -1.8, -115.0, -112.0)   # handled along z; use short block
    # NOTE: make north cross-corridor via 2 rotated cheap runs: use roof_gable-like slabs instead
    # (we simply extend the side corridors with a gable-roofed cross corridor)
    for (xa, xb) in ((-30.0, 30.0),):
        zc = -113.5
        box(a, xa, xb, 2.65, 2.85, zc - 1.4, zc + 1.4, 'wood_red')
        nn = 17
        for i in range(nn + 1):
            xx = xa + (xb - xa) * i / nn
            for zz in (zc - 1.15, zc + 1.15):
                column(a, xx, zz, 0.0, 2.55, 0.15, mat='stone_plain', seg=8, base=False)
        for zz, xe in ((zc - 1.55, zc - 1.9), (zc + 1.55, zc + 1.9)):
            add_quad(a, (xa, 2.85, zz), (xb, 2.85, zz), (xb, 3.75, zc), (xa, 3.75, zc), 'roof_grey',
                     [(xa / 2.6, 0), (xb / 2.6, 0), (xb / 2.6, 0.85), (xa / 2.6, 0.85)], smooth=True)
        box(a, xa, xb, 3.72, 3.95, zc - 0.16, zc + 0.16, 'ridge_grey')
    # south return corridors from 仁安门 to the side corridors
    for (xa, xb) in ((-30.0, -13.6), (13.6, 30.0)):
        zc = 30.5
        for i in range(6):
            xx = xa + (xb - xa) * (i + 0.5) / 6
            column(a, xx, zc - 1.05, 0.0, 2.55, 0.15, mat='stone_plain', seg=8, base=False)
            column(a, xx, zc + 1.05, 0.0, 2.55, 0.15, mat='stone_plain', seg=8, base=False)
        for zz, xe in ((zc - 1.4, zc - 1.8), (zc + 1.4, zc + 1.8)):
            add_quad(a, (xa, 2.85, zz), (xb, 2.85, zz), (xb, 3.75, zc), (xa, 3.75, zc), 'roof_grey',
                     [(xa / 2.6, 0), (xb / 2.6, 0), (xb / 2.6, 0.85), (xa / 2.6, 0.85)], smooth=True)
        box(a, xa, xb, 3.72, 3.95, zc - 0.16, zc + 0.16, 'ridge_grey')
    return a


def _court_walls(acc, x0, x1, z0, z1, h=2.9, gaps=()):
    """Red courtyard wall perimeter with tiled coping. gaps: list of (side, a, b)."""
    def gap(side, a, b):
        for g in gaps:
            if g[0] == side and not (b <= g[1] or a >= g[2]):
                return True
        return False
    # sides: 'S' (z1), 'N' (z0), 'W' (x0), 'E' (x1)
    if not gap('S', x0, x1):
        box(acc, x0, x1, 0, h, z1 - 0.3, z1 + 0.3, 'wall_red'); _wall_cap(acc, z1, x0, x1, h, 'x')
    if not gap('N', x0, x1):
        box(acc, x0, x1, 0, h, z0 - 0.3, z0 + 0.3, 'wall_red'); _wall_cap(acc, z0, x0, x1, h, 'x')
    if not gap('W', z0, z1):
        box(acc, x0 - 0.3, x0 + 0.3, 0, h, z0, z1, 'wall_red'); _wall_cap(acc, x0, z0, z1, h, 'z')
    if not gap('E', z0, z1):
        box(acc, x1 - 0.3, x1 + 0.3, 0, h, z0, z1, 'wall_red'); _wall_cap(acc, x1, z0, z1, h, 'z')


def build_hanbaiyuan():
    a = acc('Structure_汉柏院', 'Structure_SideCourts')
    # enclosure x 42..100, z 66..130; gate 炳灵门 on south side
    _court_walls(a, 42, 100, 66, 130, gaps=[('S', 63, 79)])
    hall(a, 71, 128.0, 11.72, 8.58, 8.3, base=0.7, bays=3, roof='gable', tile='roof_grey',
         plaque_tex='plaque_bingling', plaque_size=(1.9, 0.8), door_bays=(1,),
         base_ext=(1.4, 1.6), steps_w=4.6, eave_frac=0.58, ov=1.7, dougong_s=0.55)
    # 汉柏亭: on 3-tier platform, 卷棚歇山, 5.75 m
    box(a, 61.0, 81.0, 0, 0.6, 88.0, 108.0, 'stone_plain')
    box(a, 63.5, 78.5, 0.6, 1.15, 90.5, 105.5, 'stone_plain')
    box(a, 66.0, 76.0, 1.15, 1.6, 93.0, 103.0, 'stone_plain')
    stairs(a, 71, 108.05, 4.0, 0.6, 0.0)
    stairs(a, 71, 105.55, 3.2, 0.55, 0.6)
    stairs(a, 71, 103.05, 3.0, 0.45, 1.15, n=3, run=0.25)
    pavilion(a, 71, 96.0, 5.4, 5.4, 1.6, 6.8, tile='roof_grey', double=False)
    # 5 汉柏
    for (tx, tz, ts, sd) in ((53.0, 86.0, 1.15, 21), (63.0, 79.0, 0.92, 22), (88.0, 85.0, 1.02, 23),
                              (90.0, 104.0, 1.1, 24), (60.0, 113.0, 0.95, 25)):
        tree(a, tx, tz, 'hanbai', s=ts, seed=sd)
    # 南茶亭
    pavilion(a, 87.0, 118.0, 3.3, 3.3, 0.35, 4.2, tile='roof_grey', double=False)
    # stele row (碑廊) along east wall
    for i in range(8):
        stele(a, 97.0, 78.0 + i * 5.5, w=0.85, h=2.1, tex='stele_weathered')
    for i in range(4):
        stele(a, 48.0 + i * 0.0, 112.0 + i * 0.0001, w=0.7, h=1.8) if False else None
    return a


def build_dongyuzuo():
    a = acc('Structure_东御座', 'Structure_SideCourts')
    _court_walls(a, 52, 102, -152, -94, gaps=[('S', 73, 83)])
    hall(a, 77, -112.0, 18.8, 10.1, 6.9, base=1.7, bays=5, roof='gable', tile='roof_grey',
         plaque_tex='plaque_dongyuzuo', plaque_size=(2.0, 0.82), door_bays=(1, 2, 3),
         base_ext=(1.6, 1.8), steps_w=5.6, eave_frac=0.60, ov=1.8, dougong_s=0.56)
    for sx in (-1, 1):
        hall(a, 77 + sx * 17.2, -111.0, 9.6, 7.0, 6.1, base=0.7, bays=3, roof='gable',
             tile='roof_grey', door_bays=(1,), base_ext=(1.0, 1.2), steps_w=3.8,
             eave_frac=0.60, ov=1.5, dougong_s=0.5)
    # 垂花门 on south wall
    _small_gate(a, 78.0, -95.4, W=3.4, D=2.0, H=4.5)
    # 秦刻石 stele inside (small)
    stele(a, 77.0, -122.0, w=0.62, h=1.35, tex='stele_qin')   # 秦泰山刻石十字
    obox(a, 77.0, 0.25, -122.0, 1.5, 0.5, 0.8, 'marble')
    # steles in courtyard
    for i, xx in enumerate((58.0, 62.0, 94.0, 98.0)):
        stele(a, xx, -100.0, w=0.7, h=2.1, tex='stele_weathered')
    return a


def build_tanghuaiyuan():
    a = acc('Structure_唐槐院', 'Structure_SideCourts')
    _court_walls(a, -100, -42, 66, 130, gaps=[('S', -78, -64)])
    # Big 唐槐 + 古槐抱子
    tree(a, -68.0, 96.0, 'tanghuai', s=1.18, seed=31)
    tree(a, -56.0, 104.0, 'huai', s=0.78, seed=32)
    # small reconstructed hall (延禧殿 site)
    hall(a, -70.0, 118.0, 12.8, 8.6, 7.4, base=0.6, bays=3, roof='gable', tile='roof_grey',
         door_bays=(1,), base_ext=(1.2, 1.4), steps_w=4.4, eave_frac=0.60, ov=1.6, dougong_s=0.5)
    # stele + stone
    stele(a, -84.0, 110.0, w=0.9, h=2.4, tex='stele_weathered')
    stele(a, -48.0, 118.0, w=0.8, h=2.2, tex='stele_weathered')
    rock(a, -88.0, 88.0, s=0.8, seed=7)
    tree(a, -88.0, 76.0, 'cypress', s=0.85, seed=33)
    tree(a, -48.0, 80.0, 'cypress', s=0.9, seed=34)
    return a


def build_yuhuadaoyuan():
    a = acc('Structure_雨花道院', 'Structure_SideCourts')
    _court_walls(a, -100, -56, -152, -96, gaps=[('S', -82, -70)])
    hall(a, -78.0, -117.0, 17.0, 9.0, 7.2, base=0.8, bays=5, roof='gable', tile='roof_grey',
         door_bays=(1, 2, 3), base_ext=(1.4, 1.6), steps_w=5.0, eave_frac=0.60,
         ov=1.7, dougong_s=0.5)
    for i, (tx, tz) in enumerate(((-92, -104), (-64, -104), (-90, -138), (-67, -136), (-88, -124))):
        tree(a, tx, tz, 'cypress', s=0.9 + 0.05 * i, seed=40 + i)
    for i in range(3):
        stele(a, -86.0 + i * 6.0, -101.0, w=0.75, h=2.0, tex='stele_weathered')
    return a


def build_backgarden():
    a = acc('Structure_后花园_金阙铁塔', 'Structure_SideCourts')
    # 铜亭 金阙: raised stone platform, bronze double-eave pavilion 4.45 x 3.27 x 5.6
    cx, cz = 48.0, -160.0
    box(a, cx - 4.8, cx + 4.8, 0, 0.7, cz - 3.9, cz + 3.9, 'stone_plain')
    box(a, cx - 3.8, cx + 3.8, 0.7, 1.35, cz - 2.9, cz + 2.9, 'stone_plain')
    add_quad(a, (cx - 3.7, 1.352, cz - 2.8), (cx + 3.7, 1.352, cz - 2.8), (cx + 3.7, 1.352, cz + 2.8), (cx - 3.7, 1.352, cz + 2.8), 'stone_paving')
    stairs(a, cx, cz + 2.95, 2.4, 1.35, 0.0, n=8, run=0.26)
    W, D, fl = 4.45, 3.27, 1.35
    for sx in (-1, 1):
        for sz in (-1, 1):
            column(a, cx + sx * (W / 2 - 0.22), cz + sz * (D / 2 - 0.22), fl, fl + 2.55, 0.15,
                   mat='bronze', seg=10, base=False)
    # bronze wall rails (open pavilion, low bronze balustrade)
    for sx in (-1, 1):
        box(a, cx + sx * (W / 2 - 0.1) - 0.07, cx + sx * (W / 2 - 0.1) + 0.07, fl, fl + 0.7,
            cz - D / 2 + 0.15, cz + D / 2 - 0.15, 'bronze')
    box(a, cx - W / 2 + 0.1, cx + W / 2 - 0.1, fl + 2.2, fl + 2.55, cz - D / 2 + 0.1, cz + D / 2 - 0.1, 'bronze')
    # double-eave bronze roof
    eave1 = fl + 2.5; y1 = fl + 3.4
    Wr = W + 2.3; Dr = D + 2.3
    roof_skirt(a, cx, cz, Wr, Dr, eave1, Wr - 1.5, Dr - 1.5, y1, mat='bronze', lift=0.65, nr=4, ridge_mat='gold')
    storey_wall(a, cx, cz, Wr - 1.6, Dr - 1.6, y1 - 0.2, fl + 3.9, 'bronze')
    roof_xieshan(a, cx, cz, W + 1.1, D + 1.1, fl + 4.05, fl + 5.6, mat='bronze', ridge_mat='gold', gable_mat='bronze', lift=0.6, nr=4)
    # 铁塔: octagonal iron pagoda (明嘉靖), 5 tiers
    tx, tz = -40.0, -160.0
    cyl(a, tx, tz, 0, 0.5, 1.7, 'stone_plain', 8)
    cyl(a, tx, tz, 0.5, 0.8, 1.35, 'stone_plain', 8)
    y = 0.8
    for k in range(5):
        r = 0.95 - 0.12 * k
        h = 0.8 - 0.05 * k
        cyl(a, tx, tz, y, y + h, r, 'iron', 8, rtop=r * 0.88)
        # eave skirt
        cyl(a, tx, tz, y + h, y + h + 0.12, r + 0.42, 'iron', 8, rtop=r * 0.95)
        y += h + 0.12
        # little window arches (dark quads on 4 faces)
    cyl(a, tx, tz, y, y + 0.5, 0.3, 'iron', 8, rtop=0.12)
    ico(a, tx, y + 0.62, tz, 0.2, 0.24, 0.2, 'gold', 1, True)
    # small 'shadow' dark arch panels
    for k in range(4):
        ang = math.pi * k / 2
        xx = tx + (0.8) * math.cos(ang); zz = tz + (0.8) * math.sin(ang)
        add_quad(a, (xx - 0.18, 1.0, zz + 0.18), (xx + 0.18, 1.0, zz + 0.18),
                 (xx + 0.18, 1.6, zz + 0.18), (xx - 0.18, 1.6, zz + 0.18), 'black')
    # garden rocks & steles
    rock(a, -20.0, -150.0, s=1.2, seed=5)
    rock(a, 22.0, -175.0, s=1.0, seed=6)
    return a


TREES = [
    # front courtyard (z 105..190)
    (-12, 116), (12, 116), (-24, 116), (24, 116),
    (-12, 136), (12, 136), (-24, 136), (24, 136),
    (-12, 156), (12, 156), (-24, 156), (24, 156),
    (-12, 176), (12, 176), (-24, 176), (24, 176),
    (-40, 128), (40, 128), (-40, 158), (40, 158), (-40, 176), (40, 176),
    (-54, 145), (54, 145), (-54, 178), (54, 178), (-62, 110), (62, 110),
    # between 配天门 and 仁安门
    (-12, 56), (12, 56), (-22, 66), (22, 66), (-22, 82), (22, 82),
    # 天贶殿 courtyard
    (-13, -32), (13, -32), (-20, -37), (20, -37), (-20, -49), (20, -49),
    (-21, -61), (21, -61), (-20, -70), (20, -70), (-20, -84), (20, -84),
    (-20, -96), (20, -96), (-28, -104), (28, -104), (-15, -108), (15, -108),
    # between 后寝宫 and 后花园
    (-12, -142), (12, -142), (-30, -142), (30, -142), (-12, -154), (12, -154),
    (-26, -164), (26, -164), (-14, -174), (14, -174), (-32, -176), (32, -176),
    (-60, -142), (60, -142), (-70, -158), (70, -158), (-52, -174), (52, -174),
    (-78, -170), (78, -170), (-84, -150), (84, -150),
    # east/west edges near walls
    (-104, 70), (-104, 40), (-104, 5), (104, 70), (104, 40), (104, 5),
    (104, 150), (-104, 150), (104, 185), (-104, 185),
]


def build_trees():
    a = acc('Vegetation_古柏古槐', 'Vegetation')
    rnd = random.Random(99)
    for i, (tx, tz) in enumerate(TREES):
        s = 0.82 + 0.35 * rnd.random()
        if i % 5 == 3:
            tree(a, tx, tz, 'pine', s=s * 0.9, seed=100 + i)
        else:
            tree(a, tx, tz, 'cypress', s=s, seed=100 + i)
    return a


def build_props_extra():
    a = acc('Props_碑刻香炉石狮', 'Props')
    # 宣和碑 & 封东岳碑 in front of 配天门 (southeast / southwest)
    stele(a, 18.0, 105.0, w=1.2, h=4.4, tex='stele_xuanhe')
    stele(a, -18.0, 105.0, w=1.2, h=4.4, tex='stele_weathered')
    # 碑林 in front courtyard east side
    for i in range(4):
        for j in range(3):
            stele(a, 34.0 + i * 5.0, 132.0 + j * 7.5, w=0.85, h=2.3, tex='stele_weathered')
    # 环廊 steles (east & west corridor, facing the courtyard)
    for i in range(11):
        zz = -108.0 + i * 12.5
        stele(a, 31.6, zz, w=0.8, h=2.2, tex='stele_weathered')
        stele(a, -31.6, zz, w=0.8, h=2.2, tex='stele_weathered')
    return a


def add_portals():
    col = COLL['Portals']
    pts = [
        ('Portal_遥参亭', (0, 0, 312.0)),
        ('Portal_岱庙坊', (0, 0, 228.0)),
        ('Portal_正阳门', (0, 0, 193.9)),
        ('Portal_配天门', (0, 0, 96.3)),
        ('Portal_仁安门', (0, 0, 35.9)),
        ('Portal_天贶殿', (0, 2.65, -72.0)),
        ('Portal_后寝宫', (0, 0, -126.5)),
        ('Portal_厚载门', (0, 0, -193.9)),
        ('Portal_东华门', (109.4, 0, -70.0)),
        ('Portal_西华门', (-109.4, 0, -70.0)),
        ('Portal_汉柏院', (71, 0, 128.0)),
        ('Portal_东御座', (77, 0, -95.4)),
    ]
    for nm, loc in pts:
        e = bpy.data.objects.new(nm, None)
        e.empty_display_type = 'PLAIN_AXES'
        e.empty_display_size = 1.5
        e.location = loc
        col.objects.link(e)


def main():
    init_materials()
    setup_collections()
    build_ground()
    build_city_wall()
    build_corner_towers()
    build_zhengyang()
    build_yaocan()
    build_archway(acc('Structure_岱庙坊', 'Structure_MainAxis'), 0, Z_DAIMIAOFANG,
                  width=9.8, depth=3.0, height=11.3, style='stone')
    build_peitian()
    build_renan()
    build_tiankuang()
    build_houqin()
    build_houzai()
    build_corridors()
    build_hanbaiyuan()
    build_dongyuzuo()
    build_tanghuaiyuan()
    build_yuhuadaoyuan()
    build_backgarden()
    build_trees()
    build_props_extra()
    add_portals()

    total_tris = 0
    for a in ACCS.values():
        ob = a.build_object()
        total_tris += a.tri_count()
    print('Daimiao build objects:', len(ACCS), 'triangles (pre-export):', total_tris)

    # ---- final orientation: Blender Z-up convention (X east, Y north, Z up) ----
    # glTF export (export_yup=True) maps Blender (x, y, z) -> glTF (x, z, -y),
    # i.e. glTF (+X east, +Y up, +Z south) as required by PILOT_CONTRACT.
    from mathutils import Matrix
    R = Matrix.Rotation(math.radians(90.0), 4, 'X')
    for ob in list(bpy.data.objects):
        if ob.type == 'MESH':
            ob.data.transform(R)
        else:
            ob.location = R @ ob.location

    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE'
    sc.unit_settings.system = 'METRIC'
    sc.unit_settings.scale_length = 1.0

    # ---- scene lighting / world for EEVEE lookdev (not exported to glTF) ----
    w = bpy.data.worlds.new('DaimiaoSky')
    w.use_nodes = True
    bg = w.node_tree.nodes.get('Background')
    if bg:
        bg.inputs[0].default_value = (0.42, 0.56, 0.78, 1.0)
        bg.inputs[1].default_value = 0.85
    sc.world = w
    sd = bpy.data.lights.new('Sun_Daimiao', 'SUN')
    sd.energy = 4.2
    sd.angle = math.radians(2.0)
    sd.color = (1.0, 0.93, 0.82)
    sun = bpy.data.objects.new('Sun_Daimiao', sd)
    sc.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(52), 0.0, math.radians(32))
    return total_tris



def _geisao_pool(acc, cx, cz):
    """阁老池: circular stone pool with 9 玲珑石."""
    r = 5.2
    # rim ring (stone)
    for k in range(24):
        a0 = 2 * math.pi * k / 24; a1 = 2 * math.pi * (k + 1) / 24
        x0 = cx + r * math.cos(a0); z0 = cz + r * math.sin(a0)
        x1 = cx + r * math.cos(a1); z1 = cz + r * math.sin(a1)
        segbox(acc, x0, z0, x1, z1, 0.0, 0.42, 0.36, 'stone_plain')
    # water disc
    n = 24
    for k in range(n):
        a0 = 2 * math.pi * k / n; a1 = 2 * math.pi * (k + 1) / n
        add_quad(acc, (cx, 0.12, cz), (cx + (r - 0.2) * math.cos(a0), 0.12, cz + (r - 0.2) * math.sin(a0)),
                 (cx + (r - 0.2) * math.cos(a1), 0.12, cz + (r - 0.2) * math.sin(a1)), (cx, 0.12, cz), 'water')
    rnd = random.Random(5)
    for k in range(9):
        aa = 2 * math.pi * k / 9 + 0.3
        rr = 3.4 if k % 2 == 0 else 1.5
        rock(acc, cx + rr * math.cos(aa), cz + rr * math.sin(aa), s=rnd.uniform(0.45, 0.85), seed=k + 11)


def pavilion(acc, cx, cz, W, D, floor, H, tile='roof_yellow', double=False,
             stele_h=None, stele_w=0.95, stele_tex=None, square=True):
    """Square pavilion: platform, 4 corner columns, band, roof; optional central stele."""
    ex = 1.3
    box(acc, cx - W / 2 - ex, cx + W / 2 + ex, 0, floor, cz - D / 2 - ex, cz + D / 2 + ex, 'stone_plain')
    box(acc, cx - W / 2 - ex - 0.12, cx + W / 2 + ex + 0.12, floor - 0.14, floor + 0.02,
        cz - D / 2 - ex - 0.12, cz + D / 2 + ex + 0.12, 'stone_plain')
    stairs(acc, cx, cz + D / 2 + ex + 0.1, min(3.6, W * 0.6), floor, 0.0)
    cols = [(sx * (W / 2 - 0.35), sz * (D / 2 - 0.35)) for sx in (-1, 1) for sz in (-1, 1)]
    eave_h = floor + (H - floor) * (0.55 if not double else 0.50)
    for (dx, dz) in cols:
        column(acc, cx + dx, cz + dz, floor, eave_h - 0.9, 0.26, seg=12)
    # beams
    beam_band(acc, cx - W / 2 + 0.2, cx + W / 2 - 0.2, cz + D / 2 - 0.25, eave_h - 0.9, eave_h - 0.42, 'caihua', 'south')
    beam_band(acc, cx - W / 2 + 0.2, cx + W / 2 - 0.2, cz - D / 2 + 0.25, eave_h - 0.9, eave_h - 0.42, 'caihua', 'north')
    beam_band_z(acc, cz - D / 2 + 0.2, cz + D / 2 - 0.2, cx + W / 2 - 0.25, eave_h - 0.9, eave_h - 0.42, 'caihua', 'east')
    beam_band_z(acc, cz - D / 2 + 0.2, cz + D / 2 - 0.2, cx - W / 2 + 0.25, eave_h - 0.9, eave_h - 0.42, 'caihua', 'west')
    for (dx, dz) in cols:
        dougong(acc, cx + dx, eave_h - 0.42, cz + dz, s=0.6)
    if double:
        Wr = W + 3.0; Dr = D + 3.0
        eave1 = floor + (H - floor) * 0.50
        y1 = floor + (H - floor) * 0.63
        W1 = Wr - 2 * 1.0; D1 = Dr - 2 * 1.0
        roof_skirt(acc, cx, cz, Wr, Dr, eave1, W1, D1, y1, mat=tile, lift=0.75, nr=4)
        storey_wall(acc, cx, cz, W1 - 0.2, D1 - 0.2, y1 - 0.2, floor + (H - floor) * 0.70, 'wall_red')
        eave2 = floor + (H - floor) * 0.72
        roof_xieshan(acc, cx, cz, W + 2.0, D + 2.0, eave2, H, mat=tile, lift=0.7, nr=4, ridge_mat=('ridge_yellow' if tile == 'roof_yellow' else 'ridge_grey'))
    else:
        roof_xieshan(acc, cx, cz, W + 3.0, D + 3.0, eave_h, H, mat=tile, lift=0.75, nr=4, ridge_mat=('ridge_yellow' if tile == 'roof_yellow' else 'ridge_grey'))
    if stele_h:
        stele(acc, cx, cz, w=stele_w, h=stele_h, tex=stele_tex, y0=floor + 0.35)
        obox(acc, cx, floor + 0.18, cz, stele_w + 1.0, 0.36, 1.3, 'stone_plain')


def build_houqin():
    a = acc('Structure_后寝宫', 'Structure_MainAxis')
    hall(a, 0, Z_HOUQIN, 23.1, 13.27, 11.7, base=1.2, bays=5, roof='xieshan',
         tile='roof_yellow', plaque_tex='plaque_houqin', plaque_size=(2.2, 0.9),
         door_bays=(1, 2, 3), base_ext=(2.4, 2.6), steps_w=6.6, eave_frac=0.57,
         ov=2.1, dougong_s=0.66)
    for sx in (-1, 1):
        hall(a, sx * 20.6, Z_HOUQIN - 1.0, 12.7, 9.45, 9.6, base=0.8, bays=3,
             roof='xieshan', tile='roof_grey', door_bays=(1,), base_ext=(1.6, 1.8),
             steps_w=4.2, eave_frac=0.58, ov=1.8, dougong_s=0.58)
        # 垂花门 beside the side halls
        _small_gate(a, sx * 6.8, Z_HOUQIN + 9.2, W=3.0, D=1.9, H=4.5)
    return a


def build_corner_towers():
    a = acc('Structure_角楼', 'Structure_Walls')
    for sx in (-1, 1):
        for sz in (-1, 1):
            cx = sx * WALL_CX; cz = sz * WALL_CZ
            box(a, cx - 5.5, cx + 5.5, WALL_H, WALL_H + 0.45, cz - 5.5, cz + 5.5, 'brick_grey')
            for ax in (-1, 1):
                for az in (-1, 1):
                    column(a, cx + ax * 2.55, cz + az * 2.55, WALL_H + 0.45, 13.4, 0.26, seg=10)
            storey_wall(a, cx, cz, 6.0, 6.0, WALL_H + 0.45, 13.0, 'wall_red')
            double_eave_hip(a, cx, cz, 6.0, 6.0, WALL_H + 0.45, 19.4, tile='roof_yellow',
                            ov=1.5, sb1=0.9, sb2=1.5, lift=0.75, nr=4)
    return a


if __name__ == '__main__':
    main()
