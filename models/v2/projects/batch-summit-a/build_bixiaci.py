# -*- coding: utf-8 -*-
"""碧霞祠 1:1 procedural build (batch-summit-a). Dimensions per 碧霞祠官网《碧霞祠建筑详解》/《泰安市情》:
overall 76.4 m (N-S) x 39 m (E-W), 2979.6 m2; 大殿 5间 24.7x15.1x13.7, 大山门 19.8x11.2x12.15,
配殿 13x7.7x8.4, 御碑亭 6.2x6.2x7.9, 钟鼓楼 5.4x5.4x7.38, 香亭 5.8x5.8x8.3, 南神门(歌舞楼) 9.79x4.95.
Local axes: +X east, +Y up, +Z south. Origin = 祠中轴 × 大山门南檐前院中心 (0,0,0)."""
import os, sys, math
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
os.environ.setdefault('BA_PROJECT_DIR', HERE)
import batch_common as BC
DL = BC.begin()
import kit
from kit import *
import bixia_m4 as M4


def build():
    # ---------------- site ground / terrace / walls ----------------
    g = DL.acc('Ground_碧霞祠', 'Ground')
    add_quad(g, (-27, 0.0, -46), (27, 0.0, -46), (27, 0.0, 48), (-27, 0.0, 48), 'stone_paving',
             [(0, 0), (11, 0), (11, 19), (0, 19)])
    # surrounding mountain soil / grass apron
    add_quad(g, (-55, -0.15, -55), (55, -0.15, -55), (55, -0.15, 62), (-55, -0.15, 62), 'grass',
             [(0, 0), (28, 0), (28, 28), (0, 28)])
    # upper courtyard terrace (after 大山门): y = 1.5
    box(g, -18.6, 18.6, 0.0, 1.5, -36.8, 2.6, 'stone_plain')
    add_quad(g, (-18.6, 1.5, -36.8), (18.6, 1.5, -36.8), (18.6, 1.5, 2.6), (-18.6, 1.5, 2.6), 'stone_paving',
             [(0, 0), (16, 0), (16, 17), (0, 17)])
    stairs(g, 0, 2.62, 12.0, 1.5)          # steps up to the upper court
    # outer perimeter walls (red, grey tile caps)  x +/-19.5 ; z from -37 to 23.2
    wa = DL.acc('Structure_碧霞祠_院墙', 'Structure_Walls')
    H = 3.3
    for x0, x1, z0, z1 in [(-19.6, 19.6, -37.3, -36.7),                       # north
                           (-19.8, -19.2, -36.7, 19.0), (19.2, 19.8, -36.7, 19.0),  # E/W (north part)
                           (-19.8, -19.2, 27.4, 28.2), (19.2, 19.8, 27.4, 28.2),
                           (-19.6, -4.9, 22.9, 23.5), (4.9, 19.6, 22.9, 23.5)]:  # south wall around 南神门
        box(wa, x0, x1, 0.0, H, z0, z1, 'wall_red')
        box(wa, x0 - 0.08, x1 + 0.08, H, H + 0.22, z0 - 0.08, z1 + 0.08, 'stone_plain')
        box(wa, x0 - 0.12, x1 + 0.12, H + 0.22, H + 0.34, z0 - 0.12, z1 + 0.12, 'roof_grey')
    # 东西神门: stone gate + 阁楼 at x = +/-19.5, z = 23.2 (extends 19.0..26.9)
    for sx in (-1, 1):
        xg = sx * 19.5
        z0, z1 = 19.2, 26.8
        # flank blocks with 3.25m opening around z=23.0 +/-1.6
        box(wa, xg - 1.7, xg + 1.7, 0.0, 3.4, z0, 21.35, 'stone_plain')
        box(wa, xg - 1.7, xg + 1.7, 0.0, 3.4, 24.7, z1, 'stone_plain')
        box(wa, xg - 1.7, xg + 1.7, 2.95, 3.4, 21.35, 24.7, 'stone_plain')
        box(wa, xg - 1.55, xg + 1.55, 3.4, 5.05, z0 + 0.2, z1 - 0.2, 'wall_red')
        roof_hip(wa, xg, (z0 + z1) / 2, 4.4, 9.0, 5.05, 6.3, mat='roof_grey', ridge_mat='ridge_grey')
    # ---------------- 照壁 (south, 5.22 x 0.65 x 3.45) ----------------
    a = DL.acc('Structure_碧霞祠_中轴', 'Structure_MainAxis')
    box(a, -2.61, 2.61, 0.0, 1.25, 35.69, 36.34, 'stone_plain')
    box(a, -2.61, 2.61, 1.25, 3.0, 35.69, 36.34, 'wall_red')
    box(a, -2.7, 2.7, 3.0, 3.16, 35.6, 36.43, 'stone_plain')
    # 五脊墙顶: small gable cap
    roof_gable(a, 0, 36.02, 5.7, 1.0, 3.16, 3.62, mat='roof_grey')
    plaque(a, 0, 2.05, 35.67, 3.3, 1.35, 'plaque_wandai', 'north')
    # ---------------- 火池 / 金藏库 (5.3 x 5.3 x 5.7) ----------------
    DL.hall(a, 0, 29.3, 5.3, 5.3, 5.7, base=0.25, bays=1, roof='xieshan', tile='roof_grey',
            door_bays=(0,), door_tex='lattice', base_ext=(0.35, 0.35), steps_w=2.4,
            eave_frac=0.55, dougong_s=0.45, col_r=0.2, ov=1.2, panelled_sides=False,
            back_panels=False, rail=False)
    # ---------------- 南神门 + 歌舞楼 (gate 2.7 wide x 5.26 deep x 2.73 high; 楼 9.79 x 4.95) ----
    zg = 23.6
    for xa, xb in ((-4.9, -1.35), (1.35, 4.9)):
        box(a, xa, xb, 0.0, 3.0, zg - 2.63, zg + 2.63, 'stone_plain')
        box(a, xa - 0.05, xb + 0.05, 3.0, 3.12, zg - 2.7, zg + 2.7, 'stone_plain')
    box(a, -1.35, 1.35, 2.73, 3.12, zg - 2.63, zg + 2.63, 'stone_plain')
    DL.hall(a, 0, zg, 9.79, 4.95, 8.5, base=3.12, make_base=False, bays=3, roof='xieshan',
            tile='roof_grey', door_bays=(1,), door_tex='lattice', base_ext=(0, 0), steps_front=False,
            eave_frac=0.52, dougong_s=0.42, col_r=0.2, ov=1.25, panelled_sides=True)
    # side small rooms flanking 南神门
    for sx in (-1, 1):
        box(a, sx * 6.1 - 1.1, sx * 6.1 + 1.1, 0, 2.7, zg - 1.6, zg + 1.6, 'wall_red')
        roof_gable(a, sx * 6.1, zg, 2.6, 3.8, 2.7, 3.3, mat='roof_grey')
    # ---------------- 大山门 (5间 19.8 x 11.2, H 12.15) ----------------
    DL.hall(a, 0, 8.6, 19.8, 11.2, 12.15, base=1.5, bays=5, roof='xieshan', tile='roof_grey',
            plaque_tex=None, door_bays=(1, 2, 3),
            door_tex='lattice', base_ext=(2.2, 2.4), steps_w=8.5,
            eave_frac=0.56, dougong_s=0.68, col_r=0.32, ov=2.2)
    # 正门竖匾「碧霞祠」3 金大字（inscriptions-batch §7.2）：挂在正间门楣上方、檐下（y 4.95–6.95）
    plaque(a, 0, 5.95, 8.6 + 11.2 / 2 + 0.62, 1.0, 2.0, 'plaque_bixiaci_vertical', 'south')
    # 石狮 pair in front of 大山门
    lion(a, -3.6, 16.0, s=0.9, mat='stone_plain')
    lion(a, 3.6, 16.0, s=0.9, mat='stone_plain')
    # ---------------- 钟鼓楼 5.4 x 5.4, H 7.38 (double eave, grey) ----------------
    for sx in (-1, 1):
        DL.pavilion(a, sx * 12.6, 1.2, 5.4, 5.4, floor=1.5, H=7.38, tile='roof_grey', double=True)
    # ---------------- 御碑亭 6.2 x 6.2, H 7.9 (double eave, yellow) ----------------
    for sx in (-1, 1):
        DL.pavilion(a, sx * 11.6, -6.8, 6.2, 6.2, floor=1.5, H=7.9, tile='roof_yellow', double=True,
                    stele_h=2.5, stele_w=0.9)
    # ---------------- 香亭 5.8 x 5.8, H 8.3 (double eave yellow) + extra 12-col ring ----------------
    DL.pavilion(a, 0, -13.8, 5.8, 5.8, floor=1.5, H=8.3, tile='roof_yellow', double=True)
    # extra columns of 香亭 ring (周列角柱和辅角柱共12根, simplified: 8 outer posts)
    for k in range(8):
        ang = 2 * math.pi * k / 8 + math.pi / 8
        column(a, 3.35 * math.cos(ang), -13.8 + 3.35 * math.sin(ang), 1.5, 4.1, 0.16, seg=10, base=False)
    # ---------------- 东西配殿: 3间 13 x 7.7, H 8.4, 硬山 铁瓦, rotated to face courtyard ------
    rot = []
    for sx, nm, deg in ((1, 'Structure_碧霞祠_配殿东', -90), (-1, 'Structure_碧霞祠_配殿西', 90)):
        b = DL.acc(nm, 'Structure_SideCourts')
        DL.hall(b, 0, 0, 13.0, 7.7, 8.4, base=1.5, bays=3, roof='gable', tile='roof_grey',
                door_bays=(1,), door_tex='lattice', base_ext=(1.5, 1.7), steps_w=4.8,
                eave_frac=0.56, dougong_s=0.58, col_r=0.26, ov=1.7)
        rot.append((nm, sx * 14.9, -17.2, deg))
    # ---------------- 大殿 5间 24.7 x 15.1, H 13.7, 九脊歇山 铜瓦 ----------------
    DL.hall(a, 0, -26.6, 24.7, 15.1, 13.7, base=2.4, bays=5, roof='xieshan', tile='roof_bronze',
            ridge_mat='gold', door_bays=(1, 2, 3), door_tex='lattice', base_ext=(2.6, 3.0),
            steps_w=10.5, eave_frac=0.56, dougong_s=0.74, col_r=0.36, ov=2.5, open_bays=(1, 2, 3))
    # M4: 大殿 interior — 神台 + 碧霞元君 + 侍女 + 东/西次间神像 + 供桌五供 + 藻井 + 匾
    top_deity = M4.build_hall_interior(a)
    print('deity top y', round(top_deity, 2))
    # M4: courtyard censers & lanterns
    M4.build_courtyard_censers(a)
    M4.build_lanterns(a)
    M4.build_xiangting_shrine(a)
    M4.build_extra_lanterns(a)
    M4.build_extra_banners(a)
    # interior point lights (scene only; export_lights=False)
    import bpy as _bpy
    for ln, lx, ly, lz, le, lc in [('Bixia_Int_Key', 0, 6.8, -21.0, 420, (1.0, 0.86, 0.64)),
                                    ('Bixia_Int_Statue', 0, 6.4, -26.0, 520, (1.0, 0.84, 0.60)),
                                    ('Bixia_Int_E', 4.2, 6.2, -29.0, 280, (1.0, 0.86, 0.66)),
                                    ('Bixia_Int_W', -4.2, 6.2, -29.0, 280, (1.0, 0.86, 0.66)),
                                    ('Bixia_Int_Front', 0, 5.4, -19.6, 160, (0.95, 0.93, 0.88))]:
        ld = _bpy.data.lights.new(ln, 'POINT'); ld.energy = le; ld.color = lc; ld.shadow_soft_size = 1.0
        lo = _bpy.data.objects.new(ln, ld); lo.location = (lx, -lz, ly)
        _bpy.context.scene.collection.objects.link(lo)
    # stone railing / balustrade on terrace front edge (both sides of steps)
    for sx in (-1, 1):
        balustrade(a, [(sx * 6.3, 2.55), (sx * 17.8, 2.55)], 1.5, h=0.95)
    # ---------------- trees & rocks ----------------
    veg = DL.acc('Vegetation_碧霞祠', 'Vegetation')
    # 2 big pines flanking 大山门 (from t324 photo) + pines around the courts & hill
    tree(veg, -8.8, 17.2, kind='pine', s=1.25, seed=11, y0=0.0)
    tree(veg, 8.8, 17.2, kind='pine', s=1.25, seed=12, y0=0.0)
    for i, (tx, tz, ss) in enumerate([(-16.5, 18.5, 1.0), (16.5, 18.5, 0.95), (-16.0, 5.5, 0.9), (16.0, 5.5, 0.9),
                                       (-16.2, -30.0, 1.1), (16.2, -30.0, 1.1), (-8.5, -34.5, 1.0), (8.5, -34.5, 1.0),
                                       (24.0, -8.0, 1.15), (-24.0, -8.0, 1.15), (25.0, 20.0, 1.05), (-25.0, 20.0, 1.05),
                                       (12.0, 31.0, 0.95), (-12.0, 31.0, 0.95),
                                       (-17.5, 8.5, 1.0), (17.5, 8.5, 1.0), (-17.5, -7.5, 0.95), (17.5, -7.5, 0.95),
                                       (0, 24.5, 1.05), (-13.0, 24.5, 0.95), (13.0, 24.5, 0.95), (-21.5, -22.0, 1.0), (21.5, -22.0, 1.0),
                                       (-31.0, -18.0, 1.15), (31.0, -18.0, 1.15), (-31.0, 12.0, 1.05), (31.0, 12.0, 1.05),
                                       (-21.0, -43.0, 1.05), (21.0, -43.0, 1.05), (-30.0, 42.0, 1.0), (30.0, 43.0, 1.0),
                                       (-10.0, 44.0, 0.95), (10.0, 44.0, 0.95), (0.0, -47.0, 1.15)]):
        tree(veg, tx, tz, kind='pine', s=ss, seed=20 + i, y0=0.0)
    for i, (rx, rz, rs) in enumerate([(-23, 27, 2.2), (23, 28, 2.0), (-27, -20, 3.0), (27, -20, 3.2),
                                       (-25, 5, 2.4), (25, 6, 2.4), (0, -42, 3.0), (-30, 36, 2.4), (30, 35, 2.6)]):
        rock(veg, rx, rz, s=rs, seed=40 + i, mat='rock_cliff')
    return rot


if __name__ == '__main__':
    rot = build()
    BC.finish('bixiaci', rotlist=rot)
    CAMS = [
        {"id": "hero", "name": "碧霞祠 · 自南俯瞰中轴（照壁—火池—南神门—大山门—香亭—铜瓦大殿）", "position": [15, 26, 66], "target": [0, 3.0, -8], "fov": 30},
        {"id": "aerial", "name": "碧霞祠 · 东南俯瞰（铜瓦大殿/东西配殿/御碑亭/重檐香亭）", "position": [40, 40, 30], "target": [0, 3, -12], "fov": 32},
        {"id": "shanmen", "name": "大山门正面 · 竖匾「碧霞祠」· 石狮 · 双松", "position": [0, 11, 26], "target": [0, 4.5, 8.6], "fov": 33},
        {"id": "hall", "name": "正殿内 · 碧霞元君神像（凤冠/莲台/侍女/背光）· 供桌五供 · 藻井", "position": [0, 6.35, -22.4], "target": [0, 5.8, -29.4], "fov": 46},
        {"id": "courtyard", "name": "香亭与御碑亭 · 重檐黄琉璃 · 院内石栏", "position": [6.5, 7.5, -2.0], "target": [0, 4.0, -14], "fov": 34},
    ]
    BC.dump_cams(CAMS, 'bixiaci')
    print('da bixiaci done')
