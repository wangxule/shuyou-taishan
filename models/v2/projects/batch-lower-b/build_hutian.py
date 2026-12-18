# -*- coding: utf-8 -*-
"""壶天阁 (Hutian Pavilion gate tower) 1:1 model — batch-lower-b.
Coordinates: +X east, +Y up, +Z south. Origin = centre of the arch tunnel at the
threshold floor (y=0). South (front) = +Z. 1 unit = 1 m.
Sources: 《泰安历史文化遗迹志》壶天阁条 (14.5 x 4.75 m base, arch 3.5 x 3.1 m,
depth 7.95 m, upper hall 10 x 5.4 x 5.9 m, 元君殿 11.5 x 7.2 x 7.46 m),
《泰山道里记》引, tsgw 2023 楹联, hutian-1..3 photos."""
import math, random, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kit
from kit import MB, Frame, realize, coll, text_panel, world_quad, quad_uv_obj

kit.init_scene()
random.seed(1031)

# ---------------------------------------------------------------------------
# terrain
# ---------------------------------------------------------------------------
def gh(x, z):
    # keep terrain below the engineered paving / stair boxes to avoid z-fighting
    if abs(x) <= 9.3 and 10.8 <= z <= 22.3:
        return -2.58
    if abs(x) <= 2.85 and 4.0 <= z <= 12.2:
        return -2.4 * min(1.0, (z - 4.0) / 8.0) - 0.35
    base = 0.0
    if z > 4.0:
        base = -2.4 * min(1.0, (z - 4.0) / 8.0)
        if z > 21.0:
            base -= (z - 21.0) * 0.22
    elif z < -6.0:
        base = 0.0 + (-6.0 - z) * 0.015
    side = min(12.0, max(0.0, abs(x) - 13.5))
    base += side * 0.34 + side * 0.012 * min(22.0, abs(z))
    if z < -25.0:
        base += min(5.0, (-25.0 - z) * 0.30)
    if z > 26.0:
        base += min(4.0, (z - 26.0) * 0.30)
    n = 0.14 * math.sin(x * 0.35) * math.cos(z * 0.29) + 0.08 * math.sin(x * 0.9 + z * 0.7)
    return base + n * min(1.0, max(0.0, (abs(x) - 8.5) / 4.0))

def build_terrain():
    xs = [-42 + 1.5 * i for i in range(57)]
    zs = [-40 + 1.5 * j for j in range(47)]
    kit.grid_mesh('Terrain_Hutian', '00_Site', xs, zs, gh, 'hill_ground', 0.55)

# ---------------------------------------------------------------------------
# site paving, stairs, parapets
# ---------------------------------------------------------------------------
def build_site():
    mb = MB('Site_Paving_Stairs')
    # forecourt at foot of the steps
    mb.box(-9.0, 9.0, -2.62, -2.40, 11.2, 22.0, 'paving_c')
    mb.box(-9.1, -8.5, -2.45, -2.28, 11.2, 22.0, 'stone_light')
    mb.box(8.5, 9.1, -2.45, -2.28, 11.2, 22.0, 'stone_light')
    # a couple of runner strips for scale
    for xx in (-1.0, 1.0):
        mb.box(xx - 0.32, xx + 0.32, -2.41, -2.395, 12.4, 21.8, 'paving_a')
    for zz in (13.6, 15.8, 18.1, 20.3):
        mb.box(-8.6, 8.6, -2.41, -2.396, zz - 0.06, zz + 0.06, 'paving_b')
    # threshold landing in front of the arch
    mb.box(-2.45, 2.45, -0.22, 0.0, 2.5, 4.0, 'paving_c')
    # arch passage floor
    mb.box(-1.75, 1.75, -0.22, 0.0, -4.0, 3.98, 'paving_c')
    # north path (west of 元君殿)
    mb.box(-6.0, -2.5, -0.25, 0.02, -24.0, -4.0, 'paving_c')
    mb.box(-1.75, 2.0, -0.25, 0.02, -10.5, -4.0, 'paving_c')
    mb.box(-6.1, -6.0, -0.1, 0.12, -24.0, -4.0, 'stone_grey')
    mb.box(-2.5, -2.4, -0.1, 0.12, -24.0, -10.5, 'stone_grey')
    realize(mb, '00_Site')

    # main stair flight: top z=4.0 y=0 -> bottom z=12.0 y=-2.4, 18 steps
    sf = Frame(0.0, 0.0, 'S')
    mb = MB('Site_Stair_Flight')
    kit.stairs_f(mb, sf, -2.1, 2.1, 4.0, 12.0, 0.0, -2.4, 18, 'paving_c', 'paving_a')
    # cheek walls flanking the flight (stepped blocks + sloped cap)
    for sx in (-1, 1):
        ua, ub = sx * 2.10, sx * 2.72
        lo, hi = min(ua, ub), max(ua, ub)
        for i in range(18):
            yt = -2.4 + (i + 1) * (2.4 / 18)
            z0 = 4.0 + i * (8.0 / 18); z1 = z0 + 8.0 / 18 + 0.01
            mb.box(lo, hi, -2.7, yt + 0.45, z0, z1, 'stone_grey')
            mb.box(lo - 0.04, hi + 0.04, yt + 0.45, yt + 0.56, z0, z1 + 0.02, 'stone_light')
        # newel posts at foot
        for zz, yy in ((12.05, -2.4), (4.05, 0.0)):
            cx = (lo + hi) / 2
            mb.box(cx - 0.24, cx + 0.24, yy - 0.1, yy + 1.02, zz - 0.24, zz + 0.24, 'stone_light')
            mb.box(cx - 0.30, cx + 0.30, yy + 1.02, yy + 1.16, zz - 0.30, zz + 0.30, 'stone_light')
            mb.blob(cx, yy + 1.25, zz, 0.19, 0.16, 0.19, 'stone_light', n=8, rings=4)
    realize(mb, '00_Site')

def build_parapet():
    """Cross-hole brick screen (十字孔砖花墙) on the south edge of the gate wall top."""
    mb = MB('Gate_Parapet_CrossHole')
    y0 = 4.75; y1 = 4.95; y2 = 5.35; y3 = 5.56
    z0, z1 = 3.52, 3.90
    # bottom & top courses
    mb.box(-7.22, 7.22, y0, y1, z0, z1, 'brick_grey')
    mb.box(-7.22, 7.22, y2, y3, z0, z1, 'brick_grey')
    mb.box(-7.28, 7.28, y3, y3 + 0.10, z0 - 0.05, z1 + 0.08, 'stone_light')
    # four corner blocks per cell leave a plus-shaped void (十字孔)
    cell = 0.86; gap = 0.06
    x = -7.10
    while x + cell <= 7.12:
        xa, xb = x + 0.05, x + cell - 0.05
        mid = (xa + xb) / 2
        for x0_, x1_ in ((xa, mid - gap), (mid + gap, xb)):
            mb.box(x0_, x1_, y1, (y1 + y2) / 2, z0, z1, 'brick_grey')
            mb.box(x0_, x1_, (y1 + y2) / 2, y2, z0, z1, 'brick_grey')
        x += cell + 0.10
        mb.box(x - 0.10, x - 0.02, y1, y2, z0 - 0.02, z1 + 0.02, 'brick_grey')
    # short end returns of the screen
    for sx in (-1, 1):
        mb.box(sx * 7.18, sx * 7.30, y0, y3 + 0.10, z0 - 0.05, z1 + 0.04, 'brick_grey')
    realize(mb, '02_Gate')

# ---------------------------------------------------------------------------
# gate wall with a clean arched opening
# ---------------------------------------------------------------------------
R = 1.75; YSPR = 1.35; WALL_H = 4.75; HW = 7.25; ZF = 3.95; ZB = -4.0

def arch_top(x):
    return YSPR + math.sqrt(max(0.0, R * R - x * x))

def build_gate_wall():
    mb = MB('Gate_Ashlar_Wall')
    N = 16
    xs = [-R + 2 * R * i / N for i in range(N + 1)]
    # front & back faces
    for zf in (ZF, ZB):
        for sx in (-1, 1):
            xa, xb = (R, HW) if sx == 1 else (-HW, -R)
            mb.face([(xa, 0, zf), (xb, 0, zf), (xb, WALL_H, zf), (xa, WALL_H, zf)], 'ashlar_blue')
        for i in range(N):
            xa, xb = xs[i], xs[i + 1]
            ya, yb = arch_top(xa), arch_top(xb)
            mb.face([(xa, ya, zf), (xb, yb, zf), (xb, WALL_H, zf), (xa, WALL_H, zf)], 'ashlar_blue')
    # top face
    mb.face([(-HW, WALL_H, ZB), (HW, WALL_H, ZB), (HW, WALL_H, ZF), (-HW, WALL_H, ZF)], 'paving_c')
    # outer side faces
    for sx in (-1, 1):
        mb.face([(sx * HW, 0, ZB), (sx * HW, 0, ZF), (sx * HW, WALL_H, ZF), (sx * HW, WALL_H, ZB)], 'ashlar_blue')
    # vault intrados
    for i in range(N):
        xa, xb = xs[i], xs[i + 1]
        ya, yb = arch_top(xa), arch_top(xb)
        mb.face([(xa, ya, ZF), (xb, yb, ZF), (xb, yb, ZB), (xa, ya, ZB)], 'stone_dark')
    # jambs
    for sx in (-1, 1):
        mb.face([(sx * R, 0, ZF), (sx * R, 0, ZB), (sx * R, YSPR, ZB), (sx * R, YSPR, ZF)], 'stone_dark')
    # bottom faces beside the opening
    for sx in (-1, 1):
        xa, xb = (R, HW) if sx == 1 else (-HW, -R)
        mb.face([(xa, 0, ZB), (xb, 0, ZB), (xb, 0, ZF), (xa, 0, ZF)], 'stone_dark')
    # coping course
    mb.box(-HW - 0.10, HW + 0.10, WALL_H - 0.03, WALL_H + 0.14, ZB - 0.06, ZF + 0.08, 'stone_light')
    # corner quoins (alternating light stone blocks)
    ch = 0.3958
    for i in range(12):
        y0 = i * ch; y1 = y0 + ch - 0.01
        for sx in (-1, 1):
            if i % 2 == 0:
                wq = 0.62
            else:
                wq = 0.40
            xa = sx * HW; xb = sx * (HW - wq)
            mb.box(min(xa, xb), max(xa, xb), y0, y1, ZF, ZF + 0.035, 'stone_light')
            mb.box(min(xa, xb), max(xa, xb), y0, y1, ZB - 0.035, ZB, 'stone_light')
    realize(mb, '02_Gate')

def build_arch_ring():
    """Radiating voussoir rings: cinnabar-red inner band + pale stone outer band."""
    mb = MB('Gate_Arch_Voussoirs')
    for zf, depth in ((ZF, 0.13), (ZB, -0.10)):
        for (r0, r1, mat, n) in ((R, R + 0.44, 'stone_cinnabar', 21), (R + 0.44, R + 0.70, 'stone_light', 17)):
            for i in range(n):
                a0 = math.pi * i / n; a1 = math.pi * (i + 1) / n
                ia = 0.012
                ax0, ay0 = (r0 - ia) * math.cos(a0), YSPR + (r0 - ia) * math.sin(a0)
                ax1, ay1 = (r0 - ia) * math.cos(a1), YSPR + (r0 - ia) * math.sin(a1)
                bx0, by0 = r1 * math.cos(a0), YSPR + r1 * math.sin(a0)
                bx1, by1 = r1 * math.cos(a1), YSPR + r1 * math.sin(a1)
                mid = zf + depth
                # front face (slightly proud of wall) + outer arc surface + returns
                mb.face([(ax0, ay0, mid), (ax1, ay1, mid), (bx1, by1, mid), (bx0, by0, mid)], mat)
                mb.face([(ax0, ay0, zf), (ax1, ay1, zf), (ax1, ay1, mid), (ax0, ay0, mid)], mat)
                mb.face([(bx0, by0, zf), (bx0, by0, mid), (bx1, by1, mid), (bx1, by1, zf)], mat)
    # springer blocks at the arch feet
    for sx in (-1, 1):
        mb.box(sx * 1.90 - 0.42, sx * 1.90 + 0.42, 0.0, 1.10, ZF + 0.02, ZF + 0.16, 'stone_light')
        mb.box(sx * 1.90 - 0.34, sx * 1.90 + 0.34, 1.10, 1.34, ZF + 0.02, ZF + 0.18, 'stone_cinnabar')
    realize(mb, '02_Gate')

# ---------------------------------------------------------------------------
# plaques and couplets on the south wall
# ---------------------------------------------------------------------------
def build_wall_text():
    zcq = ZF + 0.055
    mb = MB('Gate_Text_Backboards')
    # inner couplet boards (photo-confirmed: viewer right = 登此山一半已是壺天)
    for sx in (-1, 1):
        x = sx * 3.02
        mb.box(x - 0.29, x + 0.29, 0.55, 4.55, ZF, zcq, 'stone_light')
    for sx in (-1, 1):
        x = sx * 5.32
        mb.box(x - 0.29, x + 0.29, 0.72, 4.22, ZF, zcq, 'stone_light')
    # main plaque 壺天閣: above the arch ring (outer ring top = 3.80), proud of the ring
    pw, ph = 1.92, 0.60; py = 4.08
    mb.box(-pw / 2 - 0.09, pw / 2 + 0.09, py - ph / 2 - 0.09, py + ph / 2 + 0.09, ZF + 0.02, ZF + 0.22, 'stone_light')
    mb.box(-pw / 2 - 0.12, pw / 2 + 0.12, py - ph / 2 - 0.12, py + ph / 2 + 0.12, ZF + 0.215, ZF + 0.235, 'stone_dark')
    realize(mb, '02_Gate')
    # textured quads (slightly in front of the boards)
    zt = zcq + 0.02
    ztp = ZF + 0.245
    kit.world_quad('05_Text', 'Plaque_Hutian', (-pw / 2, py - ph / 2, ztp), (pw / 2, py - ph / 2, ztp),
                   (pw / 2, py + ph / 2, ztp), (-pw / 2, py + ph / 2, ztp), 'plaque_hutian')
    for (x, key) in ((3.02, 'couplet_hutian_r'), (-3.02, 'couplet_hutian_l')):
        kit.world_quad('05_Text', 'Couplet_' + key, (x - 0.245, 0.60, zt), (x + 0.245, 0.60, zt),
                       (x + 0.245, 4.50, zt), (x - 0.245, 4.50, zt), key)
    for (x, key) in ((5.32, 'couplet_hutian_outer_r'), (-5.32, 'couplet_hutian_outer_l')):
        kit.world_quad('05_Text', 'Couplet_' + key, (x - 0.245, 0.78, zt), (x + 0.245, 0.78, zt),
                       (x + 0.245, 4.16, zt), (x - 0.245, 4.16, zt), key)

# ---------------------------------------------------------------------------
# upper pavilion (三清殿) and rear 元君殿
# ---------------------------------------------------------------------------
def build_upper():
    mb = MB('Upper_Sanqing_Pavilion')
    fr = Frame(0.0, -0.20, 'S')
    # deck over the wall
    mb.lbox(fr, -5.35, 5.35, 4.60, 4.76, -3.1, 3.55, 'paving_c')
    mb.lbox(fr, -5.38, 5.38, 4.56, 4.62, -3.1, 3.58, 'stone_light')
    # low stone kerb along the front edge, leaving the stair gap
    for sx in (-1, 1):
        mb.lbox(fr, sx * 5.35, sx * 5.55, 4.76, 4.96, -3.2, 3.6, 'stone_grey')
    out = kit.hall(mb, fr, W=10.0, D=5.4, floor_y=4.76, wall_h=3.30, ridge_h=2.40,
                   roof='hip', tile='tile_yellow', ridge_mat='tile_yellow', wall_mat='red_plaster',
                   col_mat='wood_red', n_bays=3, veranda=1.10, plaque_key='plaque_sanqing',
                   plaque_w=1.55, plaque_h=0.50, plaque_y=7.20, door_bays=(1,),
                   ov=0.50, ove=0.55, skip_platform=True, step=False, name='Sanqing')
    # east-side small stair from the wall top to the yard behind (as in the gazetteer)
    for i in range(7):
        mb.box(9.0, 10.4, 4.75 - (i + 1) * 0.42, 4.75 - i * 0.42 + 0.1, -1.2 - i * 0.42, -1.2 - (i - 1) * 0.42 + 0.1, 'stone_grey')
    realize(mb, '03_Upper_Pavilion')

def build_yuanjun():
    mb = MB('Rear_Yuanjun_Hall')
    fr = Frame(1.5, -15.5, 'S')
    kit.hall(mb, fr, W=11.5, D=7.2, floor_y=0.85, wall_h=3.70, ridge_h=2.79,
             platform_h=0.80, roof='hard', tile='tile_grey', ridge_mat='tile_dark',
             wall_mat='red_plaster', n_bays=3, veranda=1.20,
             plaque_key='plaque_yuanjun', plaque_w=2.15, plaque_h=0.58,
             door_bays=(1,), leaf_h=2.6, sill_h=0.9, gable_mat='red_plaster',
             steps_w=4.4, steps_run=1.2, platform_front=0.95, name='Yuanjun')
    realize(mb, '04_Rear_Hall')

# ---------------------------------------------------------------------------
# cypresses on the wall top with roots gripping the facade
# ---------------------------------------------------------------------------
def build_trees():
    mb = MB('Vegetation_Trunks')
    # two ancient cypresses rooted on the wall top (signature of every hutian photo)
    for (x, z, seed, h, cr, tr) in ((-4.55, 3.1, 71, 10.8, 4.4, 0.56), (4.62, 3.0, 82, 10.2, 4.2, 0.52)):
        y0 = 4.68
        # root buttresses: leave the trunk base, cross the parapet and run down the ashlar face
        rr = random.Random(seed)
        for k in range(5):
            ux = rr.uniform(-0.55, 0.55)
            r1 = rr.uniform(0.11, 0.17)
            p1 = (x + ux * 0.5, y0 + 0.22, z - 0.20)
            p2 = (x + ux, 4.42, ZF + 0.08)
            p3 = (x + ux * 1.25 + rr.uniform(-0.12, 0.12), 3.78, ZF + 0.09)
            p4 = (x + ux * 1.35 + rr.uniform(-0.15, 0.15), 2.95 + rr.uniform(-0.3, 0.3), ZF + 0.10)
            mb.tube(p1, p2, r1 * 1.5, r1 * 1.1, 'bark', n=8)
            mb.tube(p2, p3, r1 * 1.1, r1 * 0.85, 'bark', n=8)
            mb.tube(p3, p4, r1 * 0.85, r1 * 0.38, 'bark', n=7)
            for f in range(2):
                q = (p3[0] + rr.uniform(-0.5, 0.5), 2.7 + rr.uniform(-0.35, 0.2), ZF + 0.11)
                mb.tube(p3, q, r1 * 0.50, 0.025, 'bark', n=6)
        kit.tree(mb, x, z, y0, h=h, seed=seed, crown=cr, kind='cypress', trunk_r=tr)
    # trees by 元君殿 and on the slopes
    for (x, z, gy, seed, h, cr, kind, tr) in [
        (-2.6, -10.0, 0.05, 33, 9.0, 3.4, 'cypress', 0.34),
        (8.0, -10.4, 0.05, 44, 8.5, 3.2, 'cypress', 0.32),
        (-13.5, -7.0, gh(-13.5, -7.0) - 0.2, 51, 8.0, 3.4, 'pine', 0.32),
        (14.5, -3.0, gh(14.5, -3.0) - 0.2, 52, 8.4, 3.6, 'pine', 0.34),
        (-16.0, 6.0, gh(-16.0, 6.0) - 0.2, 53, 9.0, 3.8, 'pine', 0.35),
        (15.5, 8.0, gh(15.5, 8.0) - 0.2, 54, 8.6, 3.6, 'cypress', 0.33),
        (-15.5, 18.0, gh(-15.5, 18.0) - 0.2, 55, 8.2, 3.4, 'pine', 0.32),
        (14.5, 20.0, gh(14.5, 20.0) - 0.2, 56, 8.4, 3.5, 'cypress', 0.32),
        (-19.0, -16.0, gh(-19.0, -16.0) - 0.2, 57, 9.5, 4.0, 'pine', 0.38),
        (19.0, -18.0, gh(19.0, -18.0) - 0.2, 58, 9.0, 3.8, 'pine', 0.36),
        (-9.5, -26.0, gh(-9.5, -26.0) - 0.2, 59, 9.0, 3.8, 'cypress', 0.35),
        (10.0, -28.0, gh(10.0, -28.0) - 0.2, 60, 9.5, 4.0, 'pine', 0.36),
        (0.5, -31.0, gh(0.5, -31.0) - 0.2, 61, 9.0, 3.8, 'cypress', 0.35),
        (-22.0, 22.0, gh(-22.0, 22.0) - 0.2, 62, 8.5, 3.4, 'pine', 0.33),
        (22.0, 24.0, gh(22.0, 24.0) - 0.2, 63, 8.2, 3.4, 'cypress', 0.33),
    ]:
        kit.tree(mb, x, z, gy, h=h, seed=seed, crown=cr, kind=kind, trunk_r=tr)
    kit.realize_leaf_meshes('20_Vegetation')
    realize(mb, '20_Vegetation')

# ---------------------------------------------------------------------------
# rocks on the slopes
# ---------------------------------------------------------------------------
def build_rocks():
    mb = MB('Site_Rocks')
    rr = random.Random(600)
    spots = [(-11.5, 5.5), (12.0, 2.0), (-13.0, 12.0), (13.5, 14.0), (-12.0, 19.0), (12.5, 21.0),
             (-17.0, -4.0), (17.5, -8.0), (-15.0, -20.0), (16.5, -22.0), (6.0, -25.0), (-5.0, -27.0)]
    for i, (x, z) in enumerate(spots):
        gy = gh(x, z)
        rx = rr.uniform(1.2, 2.4); ry = rr.uniform(0.7, 1.3); rz = rr.uniform(1.1, 2.0)
        kit.rock_blob(mb, x, gy + ry * 0.35, z, rx, ry, rz, 'rock_grey', seed=700 + i, n=8, rings=5, jitter=0.25)
        kit.rock_blob(mb, x + rx * 0.7, gy + ry * 0.22, z + rz * 0.3, rx * 0.55, ry * 0.6, rz * 0.6, 'rock_grey', seed=750 + i, n=7, rings=4, jitter=0.28)
    realize(mb, '00_Site')

# ---------------------------------------------------------------------------
# lights / cameras
# ---------------------------------------------------------------------------
CAMERAS = [
    {'id': 'hero', 'name': '壶天阁·盘道仰望（略俯）', 'position': [1.4, 5.6, 23.5], 'target': [0.0, 4.3, 0.0], 'fov': 50},
    {'id': 'detail', 'name': '壶天阁·石匾与内联（近景）', 'position': [0.5, 3.9, 10.0], 'target': [0.0, 2.9, 3.95], 'fov': 54},
    {'id': 'oblique', 'name': '壶天阁·西南侧望（双柏与踏跺）', 'position': [-13.5, 8.2, 15.5], 'target': [0.2, 4.5, 1.2], 'fov': 45},
    {'id': 'yuanjun', 'name': '壶天阁·后院元君殿（瓊霄珠照）', 'position': [2.8, 5.2, -5.6], 'target': [1.5, 3.2, -14.6], 'fov': 56},
    {'id': 'aerial', 'name': '壶天阁·山门与元君殿全景', 'position': [25.0, 21.0, 24.0], 'target': [0.5, 4.0, -4.0], 'fov': 42},
]

def main():
    build_terrain()
    build_site()
    build_gate_wall()
    build_arch_ring()
    build_parapet()
    build_wall_text()
    build_upper()
    build_yuanjun()
    build_rocks()
    build_trees()
    kit.finish('hutian', CAMERAS, sun=(0.35, -0.72, -0.60), sun_energy=4.4, fill=1.15, exposure=0.15)

if __name__ == '__main__':
    main()
