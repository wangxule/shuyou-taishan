# -*- coding: utf-8 -*-
"""天街 1:1 procedural build (batch-summit-a): 天街坊（四柱三间三楼通天石坊）+ 崖边街肆 + 石栏云海。
Local: street axis = X (west→east, 0 at 天街坊), north = -Z (shops / cliff), south = +Z (balustrade / 云海).
Sources: 《泰山区年鉴》天街（1986 建天街坊、武中奇题额）; t206/t216/t318 视频帧."""
import os, sys, math, random
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
os.environ.setdefault('BA_PROJECT_DIR', HERE)
import batch_common as BC
DL = BC.begin()
import kit
from kit import *

kit.MATERIALS['cloud_sea'] = kit._make_material('cloud_sea', ('#FFFFFF', 'cloud_sea.png', 0.0, 0.95), alpha=True)


def tianjiefang(f):
    """四柱三间三楼冲天式石坊 (built in local x-y plane, front +z; later rotated to face west)."""
    # 4 columns, three bays: outer 3.6 m, centre 4.6 m (clear ~4.2)
    xs = [-6.0, -2.3, 2.3, 6.0]
    Hc = [8.6, 10.4, 10.4, 8.6]
    for i, (x, h) in enumerate(zip(xs, Hc)):
        # square stone shaft
        box(f, x - 0.34, x + 0.34, 0, h, -0.34, 0.34, 'stone_plain')
        # 盘龙柱: dragon coil (tube helix) around the shaft
        pts = []
        for k in range(46):
            t = k / 45.0
            ang = t * 2 * math.pi * 2.2
            rr = 0.50
            pts.append((x + rr * math.cos(ang), 1.1 + t * (h - 2.0), rr * math.sin(ang) * 0.9))
        tube(f, pts, 0.10, 'stone_plain', sides=5, smooth=True)
        # 柱头: 望柱 + 云纹 / 石狮
        box(f, x - 0.46, x + 0.46, h, h + 0.18, -0.46, 0.46, 'stone_plain')
        ico(f, x, h + 0.46, 0, 0.30, 0.36, 0.30, 'stone_plain', 2, True)
        # 抱鼓石 / 戗柱石麒麟 at base
        for sx in (-1, 1):
            ico(f, x + sx * 0.78, 0.55, 0.25, 0.36, 0.62, 0.52, 'stone_plain', 2, True)
            ico(f, x + sx * 0.78, 1.14, 0.36, 0.24, 0.28, 0.30, 'stone_plain', 1, True)
    # lintels (额枋): two long horizontal beams spanning all four columns
    for y0, y1 in ((4.15, 4.55), (5.15, 5.55)):
        box(f, -6.55, 6.55, y0, y1, -0.34, 0.34, 'stone_plain')
    # 匾额板 between lintels (centre bay): 天街 (right-to-left) — 武中奇题, 1986
    plaque(f, 0, 5.55, 0.42, 2.6, 0.92, 'plaque_tianjie', 'south')
    # side bay small panels (blank stone)
    for xc in (-4.15, 4.15):
        box(f, xc - 1.0, xc + 1.0, 4.55, 5.15, -0.30, 0.30, 'stone_plain')
    # 3 roof tiers (三楼): centre high (over bay 2), sides lower
    roof_xieshan(f, 0, 0, 5.6, 1.9, 6.0, 7.7, mat='stone_plain', ridge_mat='stone_plain', gable_mat='stone_plain', lift=0.55, nr=4)
    for xc in (-4.15, 4.15):
        roof_xieshan(f, xc, 0, 4.2, 1.7, 6.0, 7.15, mat='stone_plain', ridge_mat='stone_plain', gable_mat='stone_plain', lift=0.5, nr=4)
    # 正脊中央圆雕火焰 (火焰宝珠)
    ico(f, 0, 7.95, 0, 0.28, 0.62, 0.28, 'gold', 2, True)
    ico(f, 0, 8.55, 0, 0.16, 0.26, 0.16, 'gold', 1, True)
    # 匾 side 雕花
    for xc in (-4.15, 4.15):
        box(f, xc - 0.85, xc + 0.85, 6.1, 6.5, -0.28, 0.28, 'stone_plain')


def build():
    a = DL.acc('Structure_天街', 'Structure_MainAxis')
    g = DL.acc('Ground_天街', 'Ground')
    v = DL.acc('Vegetation_天街', 'Vegetation')
    # ---------- street paving (x -20..100, z -6..6) ----------
    add_quad(g, (-22, 0.0, -6.2), (100, 0.0, -6.2), (100, 0.0, 6.2), (-22, 0.0, 6.2), 'stone_paving',
             [(0, 0), (22, 0), (22, 2.4), (0, 2.4)])
    # kerbs / gutter edges
    for zz in (-5.9, 5.9):
        box(g, -22, 100, 0.0, 0.14, zz - 0.22, zz + 0.22, 'stone_plain')
    # west approach (slightly lower) + broad steps up to 天街坊
    add_quad(g, (-40, -0.9, -6.2), (-22, -0.9, -6.2), (-22, -0.9, 6.2), (-40, -0.9, 6.2), 'stone_paving',
             [(0, 0), (6, 0), (6, 2.4), (0, 2.4)])
    for i in range(5):
        x0 = -22 + i * 0.6
        box(g, x0, x0 + 0.62, -0.9 + (i + 1) * 0.18 - 0.18, -0.9 + (i + 1) * 0.18, -6.2, 6.2, 'stone_plain')
    # ---------- 天街坊 at x=0 (rotate -90 about Z; authored in local x-y) ----------
    f = DL.acc('Structure_天街坊', 'Structure_MainAxis')
    tianjiefang(f)
    # ---------- shopfronts along north side, facing south (+z) ----------
    shops = [(10.5, 9.0, 6.6, 6.3, 'gable'),
             (21.0, 8.0, 6.0, 6.0, 'gable'),
             (31.0, 10.5, 6.8, 7.2, 'xieshan'),     # 茶楼 two-storey
             (42.5, 8.5, 6.0, 6.2, 'gable'),
             (52.5, 9.5, 6.4, 6.4, 'gable'),
             (63.0, 8.0, 6.0, 6.0, 'gable'),
             (74.0, 11.0, 7.0, 7.4, 'xieshan'),
             (86.0, 9.0, 6.2, 6.3, 'gable')]
    for k, (cx, w, d, h, rf) in enumerate(shops):
        cz = -5.6 - d / 2.0
        DL.hall(a, cx, cz, w, d, h, base=0.32, bays=3, roof=rf, tile='roof_grey',
                door_bays=(1,), door_tex='lattice', base_ext=(0.5, 0.7), steps_w=3.0,
                eave_frac=0.56, dougong_s=0.46, col_r=0.22, ov=1.3,
                panelled_sides=True)
        # hanging lanterns at the eaves
        for lx in (cx - w * 0.28, cx + w * 0.28):
            ico(a, lx, 2.9, -5.15, 0.24, 0.30, 0.24, 'robe_red' if 'robe_red' in kit.MATERIALS else 'wood_red', 2, True)
            ico(a, lx, 3.22, -5.15, 0.16, 0.05, 0.16, 'gold', 1, True)
            tube(a, [(lx, 3.25, -5.15), (lx, 4.0, -5.15)], 0.02, 'wood_dark', sides=4)
        # blank wooden 招幌 / signboard (no text; no evidence for shop names)
        box(a, cx - 0.34, cx + 0.34, 2.55, 3.35, -4.84, -4.76, 'wood_dark')
        box(a, cx - 0.4, cx + 0.4, 3.35, 3.45, -4.86, -4.74, 'gold')
        # 2-storey tea house: balcony + railing
        if h >= 7.0:
            box(a, cx - w * 0.46, cx + w * 0.46, 3.95, 4.15, -5.35, -4.1, 'wood_red')
            for bx in range(int(w * 0.9 / 0.8) + 1):
                xx = cx - w * 0.45 + bx * 0.8
                box(a, xx - 0.05, xx + 0.05, 4.15, 4.95, -4.17, -4.07, 'wood_red')
            box(a, cx - w * 0.46, cx + w * 0.46, 4.9, 4.99, -4.16, -4.06, 'wood_red')
    # ---------- 石栏 along the south cliff edge ----------
    balustrade(a, [(-3.2, 5.55), (97.0, 5.55)], 0.0, h=1.05, mat='stone_plain', post_every=2.4)
    # a break in the railing around x=44 for the viewpoint
    # ---------- north cliff wall behind shops (rock_cliff) ----------
    rnd = random.Random(77)
    for i in range(9):
        cx = 4 + i * 11.0
        ico(a, cx, 5.0 + rnd.uniform(0, 2), -18.5 - rnd.uniform(0, 2), 9.0, 8.0, 4.2, 'rock_cliff', 2, True, jitter=0.16, rnd=rnd)
    # ---------- south cliff drop ----------
    for i in range(9):
        cx = -4 + i * 12.5
        ico(a, cx, -4.5 - rnd.uniform(0, 1.5), 10.5, 9.0, 6.5, 5.0, 'rock_cliff', 2, True, jitter=0.16, rnd=rnd)
    # sloping rock skirt between street edge and cliff boulders
    for i in range(12):
        x0 = -6 + i * 9.0
        add_quad(a, (x0, 0.0, 6.2), (x0 + 9.0, 0.0, 6.2), (x0 + 9.0, -4.0, 10.5), (x0, -4.0, 10.5), 'rock_cliff',
                 [(0, 0), (3, 0), (3, 2.4), (0, 2.4)], smooth=False)
    # ---------- 云海 ----------
    add_quad(g, (-80, -16.0, 16.0), (150, -16.0, 16.0), (150, -16.0, 160), (-80, -16.0, 160), 'cloud_sea',
             [(0, 0), (3, 0), (3, 2.2), (0, 2.2)])
    add_quad(g, (-40, -23.0, 30.0), (130, -23.0, 30.0), (130, -23.0, 190), (-40, -23.0, 190), 'cloud_sea',
             [(0, 0), (2.4, 0), (2.4, 1.8), (0, 1.8)])
    # far mountain silhouettes above the cloud sea
    for i, (mx, mz, mrx, mry) in enumerate([(-30, 150, 55, 22), (30, 170, 60, 26), (95, 155, 58, 20), (60, 125, 30, 12)]):
        ico(g, mx, -22 + mry * 0.4, mz, mrx, mry, mrx * 0.7, 'grass', 2, True, jitter=0.12, rnd=rnd)
        ico(g, mx + 8, -8 + mry * 0.6, mz, mrx * 0.45, mry * 0.8, mrx * 0.3, 'rock_cliff', 2, True, jitter=0.12, rnd=rnd)
    # ---------- pines ----------
    trees = [(26.0, 4.6, 0.85),
             (36.5, 4.6, 0.9), (47.5, 4.6, 0.8), (57.0, 4.7, 0.85), (68.5, 4.5, 0.8), (79.0, 4.6, 0.9),
             (90.0, 4.5, 0.85), (90.0, -4.6, 0.9), (68.0, -5.0, 0.8), (44.0, 9.0, 0.8), (82.0, 10.0, 0.8)]
    for i, (tx, tz, ts) in enumerate(trees):
        tree(v, tx, tz, kind='pine', s=ts, seed=100 + i, y0=0.0 if tz < 6.0 else -1.5)
    # rocks on the cliff side
    for i, (rx, rz, rs) in enumerate([(12, 8.5, 2.0), (24, 9.5, 2.4), (38, 8.8, 2.0), (52, 9.2, 2.2), (66, 8.6, 1.8), (80, 9.4, 2.4)]):
        rock(v, rx, rz, s=rs, seed=200 + i, mat='rock_cliff')
    return [('Structure_天街坊', 0, 0, -90)]


if __name__ == '__main__':
    rot = build()
    BC.finish('tianjie', rotlist=rot)
    CAMS = [
        {"id": "hero", "name": "天街 · 天街坊（四柱三间三楼）与崖边街肆", "position": [-16, 7.2, 5.0], "target": [12, 2.6, -2], "fov": 42},
        {"id": "aerial", "name": "天街 · 俯瞰街肆—北崖—南栏—云海", "position": [-26, 30, 46], "target": [28, 0, -3], "fov": 36},
        {"id": "street", "name": "天街街心 · 仿古商铺/茶楼/招幌/石栏", "position": [20, 5.2, 2.0], "target": [52, 2.6, -3], "fov": 38},
        {"id": "sea", "name": "天街南栏 · 俯瞰云海与远山", "position": [30, 4.6, 4.4], "target": [48, -6, 46], "fov": 46},
        {"id": "fang", "name": "天街坊近景 · 盘龙石柱 · 武中奇题额「天街」右起", "position": [-13.5, 5.6, 2.6], "target": [0, 4.6, 0], "fov": 42},
    ]
    BC.dump_cams(CAMS, 'tianjie')
    print('da tianjie done')
