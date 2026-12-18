# -*- coding: utf-8 -*-
"""斗母宫 (Doumu Palace) 1:1 multi-courtyard temple complex — batch-lower-b.
Contract axes: +X east, +Y up, +Z south. Origin = centre of the middle courtyard
at its floor (y=0); west gate faces the climbing path on the west (-X); the
Zhongxi stream is on the east (+X). 91 m N-S x 22 m E-W (《泰安历史文化遗迹志》).
Building dimensions from 《泰山志》3.斗母宫 + 《泰安历史文化遗迹志》斗母宫条."""
import math, random, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kit
from kit import MB, Frame, realize, coll, text_panel, world_quad

kit.init_scene()
random.seed(20261218)

def floor_at(z):
    if z > 24.0:
        return -1.6
    if z > -8.0:
        return 0.0
    return 1.6

def path_y(z):
    return -0.04 * z

def stream_y(z):
    return path_y(z) - 1.35

def gh(x, z):
    if -11.6 <= x <= 11.3:
        return floor_at(z) - 0.75
    if x > 11.3:
        # east retaining bank -> Zhongxi stream -> rising hillside
        t = min(1.0, (x - 11.3) / 2.4)
        y = (floor_at(z) - 0.75) * (1 - t) + (stream_y(z) - 0.55) * t
        if x > 19.0:
            y += (x - 19.0) * 0.52
            y += 0.16 * math.sin(x * 0.42) * math.cos(z * 0.31)
        return y
    if x >= -18.6:
        return path_y(z) - 0.06
    return path_y(z) + 0.55 * (-x - 18.6) + 0.16 * math.sin(z * 0.24 + x * 0.1)

def build_terrain():
    xs = [-36 + 1.5 * i for i in range(50)]
    zs = [-54 + 1.5 * j for j in range(75)]
    kit.grid_mesh('Terrain_Doumugong', '00_Site', xs, zs, gh, 'hill_ground', 0.55)

# ---------------------------------------------------------------------------
# paving helpers
# ---------------------------------------------------------------------------
def flagstones(mb, x0, x1, z0, z1, y, seed=1, base=None):
    rnd = random.Random(seed)
    if base:
        mb.box(x0, x1, y - 0.35, y - 0.045, z0, z1, base)
    z = z0
    while z < z1 - 0.05:
        d = min(rnd.uniform(1.15, 2.05), z1 - z)
        x = x0
        while x < x1 - 0.05:
            w = min(rnd.uniform(1.0, 2.1), x1 - x)
            m = rnd.choice(['paving_a', 'paving_b', 'paving_c', 'paving_a'])
            mb.box(x + 0.025, x + w - 0.025, y - 0.05, y - 0.008, z + 0.025, z + d - 0.025, m)
            x += w
        z += d
    # a light runner strip through the court centre
    mb.box(x0 + 0.4, x0 + 1.2, y - 0.01, y + 0.012, z0 + 4.0, z1 - 4.0, 'paving_c')

def build_paving():
    mb = MB('Site_Courtyards')
    # middle court
    flagstones(mb, -11.0, 11.0, -8.0, 24.0, 0.02, seed=11, base='cobble')
    # south court
    flagstones(mb, -11.0, 11.0, 24.0, 46.0, -1.58, seed=12, base='cobble')
    # north court
    flagstones(mb, -11.0, 11.0, -46.0, -8.0, 1.62, seed=13, base='cobble')
    # steps between courts at the side strips
    # (the 南穿堂 stair & the north court transition)
    for i in range(8):
        mb.box(-11.0, 11.0, 0.0 + i * 0.2 - 0.35, 0.2 + i * 0.2, -8.4 - i * 0.28, -8.4 - (i - 1) * 0.28 + 0.01, 'paving_c')
    realize(mb, '00_Site')

def build_path():
    """The climbing 盘道 on the west side; gently stepping 2 m slabs."""
    mb = MB('Site_Path')
    xc = -15.4; half = 2.7
    z = 56.0
    while z > -56.0:
        z2 = z - 2.0
        y = path_y((z + z2) / 2)
        mb.box(xc - half, xc + half, y - 0.35, y, z - 1.95, z - 0.02, 'paving_c' if int(round(z)) % 4 == 0 else 'paving_a')
        # nosing strip on the north edge
        mb.box(xc - half, xc + half, y - 0.045, y + 0.015, z - 2.02, z - 1.93, 'stone_light')
        # edge kerbs
        mb.box(xc - half - 0.35, xc - half, y - 0.35, y + 0.16, z - 2.0, z, 'stone_grey')
        mb.box(xc + half, xc + half + 0.35, y - 0.35, y + 0.16, z - 2.0, z, 'stone_grey')
        z = z2
    # low stone retaining wall on the temple side of the path
    z = 46.0
    while z > -46.0:
        y0 = path_y(z) + 0.18
        fy = floor_at(z - 0.01)
        mb.box(-12.15, -11.55, y0 - 0.4, max(y0 + 0.45, fy + 0.30), z - 2.0, z, 'stone_grey')
        z -= 2.0
    realize(mb, '00_Site')

# ---------------------------------------------------------------------------
# stream, bank, rocks
# ---------------------------------------------------------------------------
def build_stream():
    mb = MB('Site_Zhongxi_Stream')
    # water ribbon: gently winding, 4.6 m wide
    n = 56
    zs = [-52 + 104.0 * i / n for i in range(n + 1)]
    vs = []; fs = []; uvs = []
    for i, z in enumerate(zs):
        xc = 15.6 + 0.9 * math.sin(z * 0.12) + 0.35 * math.sin(z * 0.31)
        y = stream_y(z)
        for dx in (-2.4, 2.4):
            vs.append((xc + dx, y, z))
            uvs.append(((xc + dx) * 0.16, z * 0.16))
    for i in range(n):
        a = i * 2; b = a + 1; c = a + 2; d = a + 3
        fs.append((a, c, d, b))
    kit.mesh_obj('Zhongxi_Water', '01_Stream', vs, fs, 'water', uvs, smooth=True)
    # bed (dark wet rock) under the water
    mb2 = MB('Stream_Bed_Rocks')
    rr = random.Random(88)
    for i in range(64):
        z = rr.uniform(-50, 50)
        x = 15.6 + 0.9 * math.sin(z * 0.12) + rr.uniform(-2.6, 2.6)
        gy = stream_y(z) - 0.55
        rx = rr.uniform(0.35, 1.0); ry = rr.uniform(0.25, 0.6); rz = rr.uniform(0.35, 0.9)
        kit.rock_blob(mb2, x, gy + ry * 0.3, z, rx, ry, rz, 'rock_grey' if i % 3 else 'rock_red', seed=900 + i, n=7, rings=4, jitter=0.28)
    # big bank boulders
    for i, (x, z) in enumerate([(12.4, 28), (13.0, 17), (12.2, 6), (12.6, -4), (13.2, -16), (12.6, -27), (13.0, -39), (18.4, 20), (18.9, 2), (18.6, -12), (19.2, -25), (18.8, -40)]):
        gy = stream_y(z) - 0.4 if x < 18 else stream_y(z) + 0.0
        rx = rr.uniform(1.0, 2.0); ry = rr.uniform(0.7, 1.3); rz = rr.uniform(1.0, 1.8)
        kit.rock_blob(mb2, x, gy + ry * 0.35, z, rx, ry, rz, 'rock_grey' if i % 4 else 'rock_red', seed=950 + i, n=8, rings=5, jitter=0.26)
    realize(mb2, '01_Stream')
    # east retaining wall below the temple terrace
    mb3 = MB('Site_East_Retaining')
    for z in range(-46, 46, 2):
        fy = floor_at(z + 0.01)
        y_top = max(fy + 0.35, stream_y(z) + 0.6)
        mb3.box(10.85, 11.45, stream_y(z) - 0.9, y_top, z, z + 2.0, 'stone_grey')
        mb3.box(10.80, 11.50, y_top, y_top + 0.14, z, z + 2.0, 'stone_light')
    realize(mb3, '01_Stream')

# ---------------------------------------------------------------------------
# props: bronze incense burner, stele
# ---------------------------------------------------------------------------
def lathe(mb, cx, cz, prof, mat, n=24):
    rings = []
    for (y, r) in prof:
        rings.append([(cx + r * math.cos(2 * math.pi * i / n), y, cz + r * math.sin(2 * math.pi * i / n)) for i in range(n)])
    for k in range(len(rings) - 1):
        A, B = rings[k], rings[k + 1]
        for i in range(n):
            j = (i + 1) % n
            mb.face([A[i], A[j], B[j], B[i]], mat, True)
    mb.face(list(reversed(rings[0])), mat, True)
    mb.face(rings[-1], mat, True)

def censer(mb, cx, cz, gy, s=1.0):
    # stone plinth
    mb.cyl(cx, cz, gy, gy + 0.18 * s, 1.05 * s, 1.0 * s, 'stone_grey', 20)
    y0 = gy + 0.18 * s
    # three legs
    for k in range(3):
        a = math.radians(90 + 120 * k)
        lx = cx + 0.68 * s * math.cos(a); lz = cz + 0.68 * s * math.sin(a)
        mb.tube((lx, y0 + 0.62 * s, lz), (lx * 0.96 + cx * 0.04, y0 + 0.10 * s, lz * 0.96 + cz * 0.04), 0.17 * s, 0.11 * s, 'bronze', n=9)
        mb.blob(lx, y0 + 0.05 * s, lz, 0.17 * s, 0.09 * s, 0.17 * s, 'bronze_dark', n=9, rings=4)
    # bowl
    prof = [(y0 + 0.56 * s, 0.36 * s), (y0 + 0.70 * s, 0.66 * s), (y0 + 0.92 * s, 0.86 * s),
            (y0 + 1.20 * s, 0.94 * s), (y0 + 1.48 * s, 0.92 * s), (y0 + 1.60 * s, 0.86 * s),
            (y0 + 1.68 * s, 0.96 * s), (y0 + 1.72 * s, 0.99 * s)]
    lathe(mb, cx, cz, prof, 'bronze', 28)
    # ornamental bands
    for (yy, rr, hh) in ((y0 + 1.10 * s, 0.955 * s, 0.07 * s), (y0 + 1.50 * s, 0.935 * s, 0.055 * s), (y0 + 1.70 * s, 0.985 * s, 0.06 * s)):
        mb.cyl(cx, cz, yy, yy + hh, rr, rr, 'gold', 28, cap=False)
    # upright loop handles
    for sx in (-1, 1):
        mb.box(cx + sx * 0.62 * s - 0.07 * s, cx + sx * 0.62 * s + 0.07 * s, y0 + 1.72 * s, y0 + 2.22 * s, cz - 0.14 * s, cz + 0.14 * s, 'bronze')
        mb.box(cx + sx * 0.62 * s - 0.09 * s, cx + sx * 0.62 * s + 0.09 * s, y0 + 2.22 * s, y0 + 2.30 * s, cz - 0.17 * s, cz + 0.17 * s, 'gold')
    # round sign disc on top (faces west, toward the path)
    mb.blob(cx, y0 + 2.65 * s, cz, 0.05 * s, 0.46 * s, 0.46 * s, 'bronze_dark', n=20, rings=5, smooth=True)
    mb.blob(cx - 0.04 * s, y0 + 2.65 * s, cz, 0.035 * s, 0.36 * s, 0.36 * s, 'bronze', n=20, rings=5, smooth=True)
    mb.box(cx - 0.02 * s, cx + 0.02 * s, y0 + 2.18 * s, y0 + 2.36 * s, cz - 0.07 * s, cz + 0.07 * s, 'bronze')

def stele(mb, cx, cz, gy, rot=0.0):
    mb.box(cx - 0.85, cx + 0.85, gy, gy + 0.30, cz - 0.62, cz + 0.62, 'stone_light')
    mb.box(cx - 0.72, cx + 0.72, gy + 0.30, gy + 0.48, cz - 0.52, cz + 0.52, 'stone_light')
    mb.box(cx - 0.52, cx + 0.52, gy + 0.48, gy + 1.95, cz - 0.135, cz + 0.135, 'stone_dark')
    # cap
    mb.box(cx - 0.62, cx + 0.62, gy + 1.95, gy + 2.08, cz - 0.24, cz + 0.24, 'stone_light')
    mb.box(cx - 0.30, cx + 0.30, gy + 2.08, gy + 2.20, cz - 0.16, cz + 0.16, 'stone_light')
    # textured face toward the path (west) = -X
    kit.world_quad('05_Text', 'Stele_Doumugong',
                   (cx - 0.525, gy + 0.56, cz - 0.36), (cx - 0.525, gy + 0.56, cz + 0.36),
                   (cx - 0.525, gy + 1.88, cz + 0.36), (cx - 0.525, gy + 1.88, cz - 0.36), 'stele_doumugong')

def build_props():
    mb = MB('Props_Censer_Stele')
    censer(mb, -14.2, 9.0, path_y(9.0) + 0.02, 1.0)
    stele(mb, -15.1, 12.6, path_y(12.6) + 0.02)
    realize(mb, '06_Props')

# ---------------------------------------------------------------------------
# site red walls with tile caps (west boundary + between courts)
# ---------------------------------------------------------------------------
def red_wall(mb, x0, x1, z0, z1, y0, y1):
    mb.box(x0, x1, y0, y1, z0, z1, 'red_plaster')
    # stone plinth + tile coping
    mb.box(x0 - 0.06, x1 + 0.06, y0, y0 + 0.35, z0 - 0.03, z1 + 0.03, 'stone_grey')
    mb.box(x0 - 0.16, x1 + 0.16, y1, y1 + 0.14, z0 - 0.06, z1 + 0.06, 'tile_dark')
    mb.box(x0 - 0.22, x1 + 0.22, y1 + 0.14, y1 + 0.24, z0 - 0.07, z1 + 0.07, 'tile_grey')

def build_walls():
    mb = MB('Site_Boundary_Walls')
    # west boundary wall (between gate, bell tower, drum tower)
    for (z0, z1) in [(16.0, 24.0), (10.9, 12.0), (5.0, 6.1), (-8.0, 1.0), (-24.0, -8.0), (-46.0, -24.0)]:
        fy = floor_at(z0 - 0.01)
        red_wall(mb, -10.95, -10.50, z0, z1, fy, fy + 2.35)
    # south boundary walls beside 南山门
    for (x0, x1) in [(-11.0, -2.4), (4.0, 11.0)]:
        red_wall(mb, x0, x1, 46.0, 46.45, -1.6, -1.6 + 2.35)
    # north boundary wall behind 观音堂
    red_wall(mb, -11.0, 11.0, -46.4, -45.95, 1.6, 3.95)
    realize(mb, '00_Site')

# ---------------------------------------------------------------------------
# bell / drum towers
# ---------------------------------------------------------------------------
def tower(mb, cx, cz, seed=1, bell=False):
    fr = Frame(cx, cz, 'E')
    fy = 0.0
    # stone basement 4 x 4 m
    mb.box(cx - 2.0, cx + 2.0, fy - 0.25, fy + 2.45, cz - 2.0, cz + 2.0, 'ashlar_blue')
    mb.box(cx - 2.14, cx + 2.14, fy - 0.25, fy + 0.28, cz - 2.14, cz + 2.14, 'stone_grey')
    mb.box(cx - 2.10, cx + 2.10, fy + 2.35, fy + 2.52, cz - 2.10, cz + 2.10, 'stone_light')
    # east-facing arched doorway (dark recess) + tiny square window
    xf = cx + 2.012
    arc = [(-0.55, fy + 0.05), (0.55, fy + 0.05), (0.55, fy + 1.35)]
    for i in range(9):
        a = math.pi * i / 8.0
        arc.append((0.55 * math.cos(a), fy + 1.35 + 0.55 * math.sin(a)))
    mb.face([(xf, y, cz + u) for u, y in arc], 'void')
    # stone surround
    mb.box(xf - 0.02, xf + 0.05, fy + 1.9, fy + 1.66 + 0.6, cz - 0.7, cz + 0.7, 'stone_light')
    # open upper pavilion: 4 posts, beam ring, railing
    for sx in (-1.55, 1.55):
        for sz in (-1.55, 1.55):
            mb.cyl(cx + sx, cz + sz, fy + 2.45, fy + 4.55, 0.16, 0.14, 'wood_red', 10)
            mb.cyl(cx + sx, cz + sz, fy + 2.45, fy + 2.62, 0.23, 0.21, 'stone_light', 10)
    for (dx, dz, w, d) in [(0, -1.62, 4.0, 0.18), (0, 1.62, 4.0, 0.18), (-1.62, 0, 0.18, 4.0), (1.62, 0, 0.18, 4.0)]:
        mb.box(cx + dx - w / 2, cx + dx + w / 2, fy + 4.34, fy + 4.62, cz + dz - d / 2, cz + dz + d / 2, 'paint_green')
        mb.box(cx + dx - w / 2, cx + dx + w / 2, fy + 4.15, fy + 4.34, cz + dz - d / 2 - 0.03, cz + dz + d / 2 + 0.03, 'paint_blue')
        mb.box(cx + dx - w / 2, cx + dx + w / 2, fy + 4.62, fy + 4.72, cz + dz - d / 2, cz + dz + d / 2, 'gold')
    # simple railing between the posts
    for sd in (-1, 1):
        mb.box(cx - 1.5, cx + 1.5, fy + 2.95, fy + 3.05, cz + sd * 1.62 - 0.05, cz + sd * 1.62 + 0.05, 'wood_red')
        mb.box(cx + sd * 1.62 - 0.05, cx + sd * 1.62 + 0.05, fy + 2.95, fy + 3.05, cz - 1.5, cz + 1.5, 'wood_red')
    kit.roof_hip(mb, fr, 4.0, 4.0, fy + 4.72, fy + 6.65, tile='tile_grey', ridge_mat='tile_dark', ov=0.45, ove=0.45, kind='rolled')
    if bell:
        # bronze bell hanging inside the upper pavilion
        mb.cyl(cx, cz, fy + 3.35, fy + 4.05, 0.34, 0.26, 'bronze', 14)
        mb.cyl(cx, cz, fy + 3.28, fy + 3.35, 0.42, 0.40, 'bronze_dark', 14)
        mb.box(cx - 0.05, cx + 0.05, fy + 4.05, fy + 4.30, cz - 0.05, cz + 0.05, 'bronze_dark')
        mb.box(cx - 1.7, cx + 1.7, fy + 4.30, fy + 4.42, cz - 0.11, cz + 0.11, 'wood_dark')

def build_towers():
    mb = MB('Courtyard_Bell_Drum_Towers')
    tower(mb, -9.0, 3.0, seed=1, bell=True)     # 钟楼 north of the west gate
    tower(mb, -9.0, 14.0, seed=2, bell=False)   # 鼓楼 south of the west gate
    realize(mb, '02_Courtyard_Towers')

# ---------------------------------------------------------------------------
# west gate 西山门
# ---------------------------------------------------------------------------
def build_west_gate():
    mb = MB('West_Gate_Shanmen')
    fr = Frame(-9.95, 8.5, 'W')
    kit.hall(mb, fr, W=4.8, D=2.7, floor_y=0.05, wall_h=2.75, ridge_h=0.72,
             platform_h=0.62, roof='hard', roof_kind='rolled', tile='tile_grey', ridge_mat='tile_dark',
             wall_mat='red_plaster', n_bays=1, veranda=0.55, plaque_key='plaque_doumugong',
             plaque_w=1.90, plaque_h=0.58, plaque_y=2.30, door_bays=(0,), leaf_h=2.15,
             brackets=False, steps_w=3.6, steps_run=1.15, platform_front=0.55,
             platform_side=0.12, gable_mat='red_plaster', name='WestGate')
    realize(mb, '03_West_Gate')

# ---------------------------------------------------------------------------
# main buildings
# ---------------------------------------------------------------------------
def build_main_hall():
    mb = MB('Main_Hall_Doumudian')
    fr = Frame(4.55, 8.0, 'W')
    kit.hall(mb, fr, W=10.0, D=8.0, floor_y=0.70, wall_h=3.50, ridge_h=3.88,
             platform_h=0.70, roof='hard', tile='tile_green', ridge_mat='tile_green',
             wall_mat='red_plaster', col_mat='wood_red', n_bays=3, veranda=1.30,
             plaque_key='plaque_doumudian', plaque_w=1.90, plaque_h=0.58,
             door_bays=(1,), leaf_h=2.65, sill_h=0.92,
             gable_mat='red_plaster', steps_w=4.2, steps_run=1.15,
             platform_front=0.95, name='DoumuHall')
    # west-facing gable steps and side stone bench blocks
    realize(mb, '04_MainHall')

def build_east_hall():
    mb = MB('East_Side_Hall')
    fr = Frame(3.4, -3.2, 'S')
    kit.hall(mb, fr, W=9.92, D=8.8, floor_y=0.45, wall_h=3.40, ridge_h=3.23,
             platform_h=0.45, roof='hard', tile='tile_grey', ridge_mat='tile_dark',
             wall_mat='red_plaster', n_bays=3, veranda=1.25, door_bays=(1,),
             leaf_h=2.5, sill_h=0.9, gable_mat='red_plaster', steps_w=3.6,
             steps_run=1.0, platform_front=0.85, name='EastHall')
    realize(mb, '05_SideHalls')

def build_south_chuantang():
    mb = MB('South_Chuantang')
    fr = Frame(2.5, 24.0, 'S')
    kit.hall(mb, fr, W=8.05, D=5.25, floor_y=0.05, wall_h=2.70, ridge_h=2.83,
             platform_h=1.85, roof='hard', tile='tile_grey', ridge_mat='tile_dark',
             wall_mat='red_plaster', n_bays=3, veranda=0.9, door_bays=(1,),
             leaf_h=2.2, gable_mat='red_plaster', steps_w=3.4, steps_run=2.0,
             platform_front=0.8, name='Chuantang')
    realize(mb, '05_SideHalls')

def build_south_gate():
    mb = MB('South_Gate')
    fr = Frame(0.7, 43.2, 'S')
    kit.hall(mb, fr, W=6.59, D=5.0, floor_y=-1.2, wall_h=1.9, ridge_h=0.73,
             platform_h=0.40, roof='hard', tile='tile_grey', ridge_mat='tile_dark',
             wall_mat='red_plaster', n_bays=3, veranda=0.8, door_bays=(1,),
             leaf_h=1.75, gable_mat='red_plaster', steps_w=3.0, steps_run=0.9,
             platform_front=0.6, name='SouthGate')
    realize(mb, '06_SouthCourt')

def build_jiyunlou():
    mb = MB('Jiyun_Lou')
    # two-storey pavilion: stone semi-basement + timber upper storey
    cx, cz = 6.55, 34.5
    # stone base (semi basement)
    mb.box(cx - 2.25, cx + 2.25, -2.4, 0.42, cz - 9.25, cz + 9.25, 'ashlar_blue')
    mb.box(cx - 2.42, cx + 2.42, 0.30, 0.46, cz - 9.45, cz + 9.45, 'stone_light')
    # lower stone windows: dark arches on the west face
    for k in range(5):
        zc = cz - 7.2 + k * 3.6
        mb.box(cx - 2.29, cx - 2.24, -1.2, 0.1, zc - 0.55, zc + 0.55, 'void')
        mb.box(cx - 2.33, cx - 2.26, -1.3, 0.18, zc - 0.72, zc + 0.72, 'stone_light')
    fr = Frame(cx, cz, 'W')
    kit.hall(mb, fr, W=18.3, D=4.2, floor_y=0.45, wall_h=2.5, ridge_h=3.23,
             roof='hip', tile='tile_grey', ridge_mat='tile_dark', wall_mat='red_plaster',
             col_mat='wood_red', n_bays=5, veranda=0.78, plaque_key='plaque_jiyunlou',
             plaque_w=1.55, plaque_h=0.5, door_bays=(1, 2, 3), leaf_h=2.05,
             ov=0.5, ove=0.55, skip_platform=True, step=False, name='JiyunLou')
    realize(mb, '06_SouthCourt')

def build_north_court():
    mb = MB('North_Court_Guanyintang')
    fr = Frame(0.0, -41.0, 'S')
    kit.hall(mb, fr, W=10.3, D=8.2, floor_y=2.15, wall_h=4.2, ridge_h=3.63,
             platform_h=0.55, roof='hard', tile='tile_grey', ridge_mat='tile_dark',
             wall_mat='red_plaster', n_bays=3, veranda=1.4,
             plaque_key='plaque_guanyintang', plaque_w=1.9, plaque_h=0.58,
             door_bays=(1,), leaf_h=2.7, sill_h=0.95, gable_mat='red_plaster',
             steps_w=4.0, steps_run=1.15, platform_front=0.95, name='Guanyintang')
    realize(mb, '07_NorthCourt')

    mb = MB('North_Court_West_Hall')
    fr = Frame(-7.25, -23.5, 'E')
    kit.hall(mb, fr, W=11.95, D=5.7, floor_y=2.10, wall_h=3.2, ridge_h=2.98,
             platform_h=0.50, roof='hard', tile='tile_grey', ridge_mat='tile_dark',
             wall_mat='red_plaster', n_bays=4, veranda=1.0, door_bays=(1, 2),
             leaf_h=2.3, sill_h=0.9, gable_mat='red_plaster', steps_w=2.8,
             steps_run=0.8, platform_front=0.7, name='WestHall')
    realize(mb, '07_NorthCourt')

    mb = MB('North_Court_Tingquan')
    fr = Frame(7.05, -23.0, 'W')
    kit.hall(mb, fr, W=9.4, D=7.15, floor_y=2.45, wall_h=3.3, ridge_h=3.13,
             platform_h=0.55, roof='hard', tile='tile_grey', ridge_mat='tile_dark',
             wall_mat='red_plaster', n_bays=3, veranda=1.15,
             plaque_key='plaque_tingquan', plaque_w=2.05, plaque_h=0.56,
             door_bays=(1,), leaf_h=2.5, sill_h=0.9, gable_mat='red_plaster',
             steps_w=3.4, steps_run=0.95, platform_front=0.85, name='Tingquan')
    realize(mb, '07_NorthCourt')

    mb = MB('North_Court_Longquan_Pavilion')
    fr = Frame(7.6, -34.5, 'W')
    kit.hall(mb, fr, W=8.95, D=4.57, floor_y=2.30, wall_h=2.8, ridge_h=2.13,
             platform_h=0.50, roof='hard', roof_kind='rolled', tile='tile_grey',
             ridge_mat='tile_dark', wall_mat='red_plaster', col_mat='stone_light',
             n_bays=3, veranda=0.8, door_bays=(1,), leaf_h=2.1,
             sill_h=0.8, gable_mat='red_plaster', steps_w=3.0, steps_run=0.8,
             platform_front=0.7, name='Longquan')
    realize(mb, '07_NorthCourt')

    mb = MB('North_Court_Chandfang')
    fr = Frame(-8.0, -40.0, 'E')
    kit.hall(mb, fr, W=5.4, D=3.4, floor_y=2.0, wall_h=2.3, ridge_h=1.1,
             platform_h=0.4, roof='hard', tile='tile_grey', ridge_mat='tile_dark',
             wall_mat='red_plaster', n_bays=2, veranda=0.6, door_bays=(0,),
             leaf_h=1.9, gable_mat='red_plaster', steps_w=2.0, steps_run=0.7,
             platform_front=0.5, name='Chandfang')
    realize(mb, '07_NorthCourt')

# ---------------------------------------------------------------------------
# vegetation
# ---------------------------------------------------------------------------
def build_trees():
    mb = MB('Vegetation_Trunks')
    # courtyard / gate ancient trees
    spots = [
        (-12.8, 16.5, path_y(16.5) - 0.1, 21, 11.5, 4.9, 'huai', 0.62),
        (-12.6, 3.2, path_y(3.2) - 0.1, 22, 10.5, 4.3, 'cypress', 0.46),
        (-3.2, 1.4, 0.0, 31, 9.2, 3.6, 'cypress', 0.40),
        (7.6, 20.5, 0.0, 32, 9.8, 3.8, 'cypress', 0.42),
        (-7.8, 29.0, -1.6, 33, 9.0, 3.5, 'cypress', 0.38),
        (8.6, 27.0, -1.6, 34, 9.2, 3.5, 'huai', 0.42),
        (-6.8, -12.0, 1.6, 35, 8.5, 3.3, 'cypress', 0.36),
        (-1.8, -15.4, 1.6, 36, 8.8, 3.4, 'cypress', 0.38),
        (-6.2, -33.0, 1.6, 37, 8.8, 3.4, 'cypress', 0.36),
        (2.8, -34.0, 1.6, 38, 8.4, 3.2, 'cypress', 0.35),
        (-2.6, 37.5, -1.6, 39, 8.8, 3.4, 'cypress', 0.37),
        (2.0, 29.5, -1.6, 40, 8.4, 3.2, 'cypress', 0.35),
    ]
    for (x, z, gy, seed, h, cr, kind, tr) in spots:
        kit.tree(mb, x, z, gy, h=h, seed=seed, crown=cr, kind=kind, trunk_r=tr)
    # hillside pines / cypresses east of the stream and west above the path
    rr = random.Random(500)
    for k in range(26):
        if k < 16:
            x = rr.uniform(21.5, 33.0); z = rr.uniform(-50, 50); kind = 'pine' if k % 3 else 'cypress'
        else:
            x = rr.uniform(-34.0, -20.0); z = rr.uniform(-50, 50); kind = 'pine' if k % 2 else 'cypress'
        gy = gh(x, z) - 0.2
        kit.tree(mb, x, z, gy, h=rr.uniform(7.0, 10.5), seed=100 + k, crown=rr.uniform(3.0, 4.2), kind=kind, trunk_r=rr.uniform(0.28, 0.42))
    kit.realize_leaf_meshes('20_Vegetation')
    realize(mb, '20_Vegetation')

def build_rocks():
    mb = MB('Site_Rocks')
    rr = random.Random(700)
    for k in range(18):
        if k < 12:
            x = rr.uniform(20.5, 33.0); z = rr.uniform(-48, 48)
        else:
            x = rr.uniform(-34.0, -20.5); z = rr.uniform(-48, 48)
        gy = gh(x, z)
        kit.rock_blob(mb, x, gy + 0.4, z, rr.uniform(1.0, 2.4), rr.uniform(0.6, 1.4), rr.uniform(1.0, 2.2), 'rock_grey' if k % 3 else 'rock_red', seed=710 + k, n=8, rings=5, jitter=0.26)
    realize(mb, '00_Site')

# ---------------------------------------------------------------------------
CAMERAS = [
    {'id': 'hero', 'name': '斗母宫·西山门与香炉（人视）', 'position': [-20.6, 2.7, 14.3], 'target': [-10.6, 2.2, 8.9], 'fov': 55},
    {'id': 'overview', 'name': '斗母宫·三进院落全景（西南俯瞰）', 'position': [-31.0, 25.0, 46.0], 'target': [0.6, 2.2, 1.0], 'fov': 46},
    {'id': 'detail', 'name': '斗母宫·山门匾额与铜香炉', 'position': [-15.9, 3.0, 12.5], 'target': [-10.2, 2.5, 8.6], 'fov': 55},
    {'id': 'mainhall', 'name': '斗母殿·中院正殿', 'position': [-6.6, 3.5, 6.2], 'target': [3.4, 3.0, 8.0], 'fov': 55},
    {'id': 'northcourt', 'name': '北院·听泉山房与观音堂', 'position': [2.8, 4.6, -13.5], 'target': [6.2, 2.2, -30.0], 'fov': 55},
]

def main():
    build_terrain()
    build_paving()
    build_path()
    build_stream()
    build_walls()
    build_west_gate()
    build_towers()
    build_main_hall()
    build_east_hall()
    build_south_chuantang()
    build_south_gate()
    build_jiyunlou()
    build_north_court()
    build_props()
    build_rocks()
    build_trees()
    kit.finish('doumugong', CAMERAS, sun=(0.46, -0.72, -0.52), sun_energy=4.5, fill=1.2, exposure=0.18)

if __name__ == '__main__':
    main()
