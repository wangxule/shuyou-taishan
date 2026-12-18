# -*- coding: utf-8 -*-
"""回马岭 1:1 场景 — batch-mid-a. Blender 5.2 bpy build.
Contract axes: +X east, +Y up, +Z south, metres. Origin = 回马岭石坊中心（盘道中部）。
Run: blender -b --factory-startup -P build_huimaling.py"""
import bpy, math, os, sys, json, time, random
import numpy as np
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path: sys.path.insert(0, HERE)
from build_kit import MB, obox, bar, add_text_mb, blob, rock, hex_lin
import midlib as ML
from midlib import (Fr, bf, inscr_text, roof_gable, roof_hip, stairs_run, stone_balustrade,
                    NeedleBuilder, add_pine, add_far_pine, add_autumn_tree, terrain_mesh, cyl)

T0 = time.time()
RNG = random.Random(20261219)
bpy.ops.wm.read_factory_settings(use_empty=True)
MATS = ML.init_materials()
SC = bpy.context.scene

def scoll(name):
    c = bpy.data.collections.new(name); SC.collection.children.link(c); return c

def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0); return t * t * (3 - 2 * t)

def rz(z):
    z = np.asarray(z, float)
    y = np.zeros_like(z)
    y = np.where((z > 3.0) & (z <= 16.0), -5.1 * (z - 3.0) / 13.0, y)
    y = np.where(z > 16.0, -5.1 - 0.30 * (z - 16.0), y)
    y = np.where((z < -3.0) & (z >= -15.0), 5.1 * (-z - 3.0) / 12.0, y)
    y = np.where(z < -15.0, 5.1 + 0.26 * (-z - 15.0), y)
    return y

def terrain_field(X, Z):
    X = np.asarray(X, float); Z = np.asarray(Z, float)
    base = rz(Z)
    d = np.maximum(np.abs(X) - 2.3, 0.0)
    drop = 0.78 * d + 0.042 * d * d
    n = (np.sin(X * 0.32 + Z * 0.17) * 0.55 + np.sin(Z * 0.41 - X * 0.21) * 0.45 + np.sin(X * 0.71 + Z * 0.53) * 0.30)
    y = base - drop + n * (0.14 + 0.05 * np.minimum(d, 25.0))
    # craggy shoulders / 石关 outcrops flanking the arch (drawn from the rock outcrop meshes too)
    crag = 2.9 * np.exp(-(((np.abs(X) - 4.7) ** 2) / 4.2 + ((Z + 0.2) ** 2) / 10.0))
    y = y + crag * np.clip((np.abs(X) - 2.8) / 1.4, 0, 1)
    # keep the stair corridor just below the treads
    y = y - 0.22 * np.exp(-(d / 1.6) ** 2)
    # east viewing terrace pad at z 0.5..4.5
    tm = (1 - sstep(1.8, 2.5, np.abs(X - 3.5))) * (1 - sstep(1.3, 1.9, np.abs(Z - 2.6)))
    y = y * (1 - tm) + (-0.30) * tm
    return np.maximum(y, -38.0)

def ty(x, z):
    return float(terrain_field(np.array([x]), np.array([z]))[0])

def face_quad(mb, fr, u0, u1, y0, y1, w, mat):
    mb.quad(fr.p(u0, y0, w), fr.p(u1, y0, w), fr.p(u1, y1, w), fr.p(u0, y1, w), mat)

# =====================================================================
# terrain + backdrop
# =====================================================================
def build_terrain(coll):
    xs = np.arange(-44.0, 44.01, 0.9)
    zs = np.arange(-64.0, 52.01, 0.9)
    XX, ZZ = np.meshgrid(xs, zs)
    Y = terrain_field(XX, ZZ)
    gy = np.gradient(Y, 0.9); slope = np.hypot(gy[0], gy[1])
    n1 = 0.5 + 0.5 * np.sin(XX * 0.16 + np.sin(ZZ * 0.09) * 2.0)
    n2 = 0.5 + 0.5 * np.sin(ZZ * 0.19 + np.sin(XX * 0.12) * 1.9)
    g1 = np.array([0.34, 0.45, 0.28]); g2 = np.array([0.56, 0.65, 0.42])
    gr = g1[None, None, :] * (1 - n1[..., None]) + g2[None, None, :] * n1[..., None]
    gr = gr * (0.82 + 0.30 * n2[..., None])
    rk = np.array([0.82, 0.79, 0.69])
    rf = np.clip((slope - 0.7) * 1.3, 0, 1) * (0.45 + 0.55 * n2)
    col = gr * (1 - rf[..., None]) + rk[None, None, :] * rf[..., None]
    # path corridor: pale rock/dust
    d = np.maximum(np.abs(XX) - 2.3, 0.0)
    pc = np.exp(-(d / 1.9) ** 2) * 0.75
    col = col * (1 - pc[..., None]) + np.array([0.72, 0.69, 0.60])[None, None, :] * pc[..., None]
    terrain_mesh('HL_Terrain', XX, ZZ, Y, np.clip(col, 0, 1), coll, uv_scale=9.0)
    return XX, ZZ, Y

def build_skirt(coll, XX, ZZ, Y):
    mb = MB('HL_Terrain_Skirt'); nz, nx = Y.shape; bot = -36.0
    for i in range(nx - 1):
        for j in (0, nz - 1):
            mb.quad((float(XX[j, i]), float(Y[j, i]), float(ZZ[j, i])), (float(XX[j, i + 1]), float(Y[j, i + 1]), float(ZZ[j, i + 1])),
                    (float(XX[j, i + 1]), bot, float(ZZ[j, i + 1])), (float(XX[j, i]), bot, float(ZZ[j, i])), 'skirt_rock')
    for j in range(nz - 1):
        for i in (0, nx - 1):
            mb.quad((float(XX[j, i]), float(Y[j, i]), float(ZZ[j, i])), (float(XX[j + 1, i]), float(Y[j + 1, i]), float(ZZ[j + 1, i])),
                    (float(XX[j + 1, i]), bot, float(ZZ[j + 1, i])), (float(XX[j, i]), bot, float(ZZ[j, i])), 'skirt_rock')
    mb.finalize(coll, MATS)

def build_backdrop(coll):
    xs = np.arange(-200.0, 200.01, 9.0); zs = np.arange(-230.0, 190.01, 9.0)
    XX, ZZ = np.meshgrid(xs, zs)
    n1 = 0.5 + 0.5 * np.sin(XX * 0.037 + 1.0) * np.cos(ZZ * 0.029)
    n2 = 0.5 + 0.5 * np.sin(XX * 0.081 + ZZ * 0.025 + 2.3)
    hN = (46 + 34 * n1) * np.exp(-((ZZ + 112.0) / 44.0) ** 2)
    hE = (36 + 30 * n2) * np.exp(-((XX - 92.0) / 40.0) ** 2)
    hW = (34 + 30 * n1) * np.exp(-((XX + 98.0) / 42.0) ** 2)
    hS = (24 + 18 * n2) * np.exp(-((ZZ - 102.0) / 38.0) ** 2)
    far = np.maximum.reduce([hN, hE, hW, hS]) + 5.0
    dx = np.maximum(np.abs(XX) - 42.0, 0.0); dz = np.maximum(np.maximum(-62.0 - ZZ, ZZ - 50.0), 0.0)
    dd = np.hypot(dx, dz); f = sstep(0.0, 36.0, dd)
    Y = far * f + (-36.0) * (1 - f)
    g1 = np.array([0.32, 0.42, 0.28]); g2 = np.array([0.54, 0.62, 0.42]); rk = np.array([0.80, 0.77, 0.68])
    tt = np.clip(0.25 + 0.8 * n1 + 0.4 * (n2 - 0.5), 0, 1)
    col = g1[None, None, :] * (1 - tt[..., None]) + g2[None, None, :] * tt[..., None]
    rf = np.clip((Y - 24.0) / 24.0, 0, 1) * 0.6
    col = col * (1 - rf[..., None]) + rk[None, None, :] * rf[..., None]
    terrain_mesh('HL_Backdrop_Ridges', XX, ZZ, Y, np.clip(col, 0, 1), coll, uv_scale=22.0)

# =====================================================================
# stairs + landing + terrace
# =====================================================================
def build_path(coll):
    # south flight: z 3..16, y 0..-5.1, 30 steps
    mb = MB('HL_Stairs_South')
    fr = Fr(0.0, 9.5, 0.0)   # z = 9.5 + w ; w -6.5..6.5 -> z 3..16
    stairs_run(mb, fr, -1.85, 1.85, -6.5, 6.5, 0.0, -5.1, 30, 'step_top', 'step_riser')
    # flanking kerbs
    for sgn in (-1, 1):
        for i in range(0, 30, 5):
            t0 = i / 30.0; t1 = min(1.0, (i + 5) / 30.0)
            z0 = 3.0 + 13.0 * t0; z1 = 3.0 + 13.0 * t1; y0 = -5.1 * t0; y1 = -5.1 * t1
            pts = [(sgn * 2.05, y0, z0), (sgn * 2.05, y1, z1)]
            # curb blocks
            bf(mb, Fr(sgn * 2.05, (z0 + z1) / 2, 0), 0.0, (y0 + y1) / 2 + 0.22, 0.0, 0.15, 0.28, (z1 - z0) / 2 + 0.05, 'parapet')
    mb.finalize(coll, MATS)
    # north flight: z -3..-15, y 0..5.1
    mb2 = MB('HL_Stairs_North')
    fr2 = Fr(0.0, -9.0, 0.0)  # z=-9+w; w -6..6 -> z -15..-3
    stairs_run(mb2, fr2, -1.85, 1.85, 6.0, -6.0, 0.0, 5.1, 30, 'step_top', 'step_riser')
    for sgn in (-1, 1):
        pts = []
        for k in range(0, 31, 3):
            t = k / 30.0; z = -3.0 - 12.0 * t; y = 5.1 * t
            pts.append((sgn * 2.05, y, z))
        stone_balustrade(mb2, pts, post_every=4.5, rail=True, h=0.82, mat='parapet', mat_d='coping_dark', mat_post='coping')
    mb2.finalize(coll, MATS)
    # landings
    mb3 = MB('HL_Landings')
    mb3.quad((-2.1, 0.02, -3.0), (2.1, 0.02, -3.0), (2.1, 0.02, 3.0), (-2.1, 0.02, 3.0), 'pave_a')
    mb3.quad((-2.2, 0.02, 16.0), (2.2, 0.02, 16.0), (2.2, -5.1, 20.0), (-2.2, -5.1, 20.0), 'pave_b')
    mb3.quad((-2.2, 5.1, -19.0), (2.2, 5.1, -19.0), (2.2, 5.1, -15.0), (-2.2, 5.1, -15.0), 'pave_b')
    # east viewing terrace
    mb3.quad((2.3, 0.05, 1.0), (4.8, 0.05, 1.0), (4.8, 0.05, 4.3), (2.3, 0.05, 4.3), 'pave_warm')
    mb3.quad((4.8, 0.05, 1.0), (4.8, -0.7, 1.0), (4.8, -0.7, 4.3), (4.8, 0.05, 4.3), 'stone_trim_d')
    mb3.quad((2.3, 0.05, 4.3), (4.8, 0.05, 4.3), (4.8, -0.7, 4.3), (2.3, -0.7, 4.3), 'stone_trim_d')
    # terrace balustrade east + south edge
    stone_balustrade(mb3, [(4.95, 0.05, 1.0), (4.95, 0.05, 4.3), (2.7, 0.05, 4.3)], post_every=2.5, rail=True, h=0.9, mat='parapet', mat_d='coping_dark', mat_post='coping')
    # stone bench on terrace
    bf(mb3, Fr(4.1, 2.7, 90), 0.0, 0.50, 0.0, 0.20, 0.07, 0.85, 'pave_warm')
    bf(mb3, Fr(4.1, 2.7, 90), -0.65, 0.26, 0.0, 0.14, 0.25, 0.30, 'stone_base')
    bf(mb3, Fr(4.1, 2.7, 90), 0.65, 0.26, 0.0, 0.14, 0.25, 0.30, 'stone_base')
    mb3.finalize(coll, MATS)

# =====================================================================
# 回马岭石坊 — 1937 重建; 全石二柱单门式, 宽2.9 m, 通高5.0 m, 七斗, 五脊四注顶, 四翼角飞翘
# =====================================================================
def build_arch(coll):
    FR = Fr(0.0, 0.0, 0.0)
    mb = MB('HL_Arch_Huimaling')
    for sgn in (-1, 1):
        uc = sgn * 1.24
        # two-layer 条石基
        bf(mb, FR, uc, 0.10, 0.0, 0.48, 0.10, 0.36, 'stone_base')
        bf(mb, FR, uc, 0.28, 0.0, 0.40, 0.08, 0.30, 'stone_trim_d')
        # square pillar 0.42 m, 2.9 m tall
        bf(mb, FR, uc, 0.37 + 1.45, 0.0, 0.21, 1.45, 0.21, 'inscr_rock')
        bf(mb, FR, uc, 0.50, 0.0, 0.26, 0.09, 0.26, 'stone_trim')
        bf(mb, FR, uc, 3.20, 0.0, 0.26, 0.06, 0.26, 'stone_trim')
        # 抱鼓石 front and back
        for sw in (-1, 1):
            bf(mb, FR, uc, 0.56, sw * 0.50, 0.20, 0.22, 0.18, 'stone_trim_d')
            blob(mb, FR.p(uc, 0.86, sw * 0.55), 0.235, 0.36, 0.20, 'stone_trim', seg=8, rings=3, jitter=0.04, rng=RNG, smooth=True)
            bf(mb, FR, uc, 0.72, sw * 0.62, 0.13, 0.20, 0.06, 'stone_trim')
    # 额枋, 额板, 过梁
    bf(mb, FR, 0.0, 3.38, 0.0, 1.50, 0.11, 0.27, 'stone_trim')
    bf(mb, FR, 0.0, 3.48, 0.0, 1.50, 0.02, 0.30, 'stone_trim_d')
    bf(mb, FR, 0.0, 3.79, 0.0, 1.05, 0.25, 0.155, 'inscr_rock')
    bf(mb, FR, 0.0, 4.05, 0.0, 1.50, 0.025, 0.30, 'stone_trim_d')
    bf(mb, FR, 0.0, 4.16, 0.0, 1.50, 0.08, 0.30, 'stone_trim')
    # 回馬嶺 — 右起 (display 嶺馬回). 额字据《泰安历史文化遗迹志》/游记 (1937 吴绍曾题额，字序按通例)
    inscr_text(mb, '嶺馬回', 0.46, (0.0, 3.79, 0.162), FR, FR.ux(), (0, 1, 0), FR.uz(), 'text_red', vertical=False, step=0.63, extrude=0.028)
    # seven 斗
    for uu in (-1.05, -0.70, -0.35, 0.0, 0.35, 0.70, 1.05):
        bf(mb, FR, uu, 4.315, 0.0, 0.135, 0.08, 0.17, 'stone_trim_d')
        bf(mb, FR, uu, 4.40, 0.0, 0.175, 0.025, 0.20, 'stone_trim')
    bf(mb, FR, 0.0, 4.455, 0.0, 1.70, 0.05, 0.74, 'stone_trim_d')
    roof_hip(mb, FR, -1.55, 1.55, -0.66, 0.66, 4.50, 0.33, ov=0.12,
             mat='inscr_rock', mat_d='stone_trim_d', mat_r='stone_trim_d', ridges=7, ridge_frac=0.34, upturn=0.15, horn=0.72)
    mb.finalize(coll, MATS)
    return FR

# =====================================================================
# 乾隆《回马岭》诗刻 — 坊西岩石之上 (tsgw 2023 录文；版式：竖排，右起)
# 昔人回馬地，進馬跋巖扃。天子有明訓，功毋一簣停。 落款：丁丑清和度回馬嶺作
# =====================================================================
def build_poem(coll):
    FR = Fr(-3.42, -2.0, math.radians(90.0))   # faces east toward the path
    mb = MB('HL_Qianlong_Poem_Rock')
    # dressed slab set into a rough outcrop
    bf(mb, FR, 0.0, 1.55, -0.24, 1.04, 1.26, 0.20, 'inscr_rock')
    bf(mb, FR, 0.0, 2.86, -0.24, 1.10, 0.07, 0.24, 'stone_trim_d')
    bf(mb, FR, -1.08, 1.55, -0.24, 0.06, 1.26, 0.22, 'stone_trim_d')
    bf(mb, FR, 1.08, 1.55, -0.24, 0.06, 1.26, 0.22, 'stone_trim_d')
    # 4 columns, right-to-left; 5 characters each
    cols = ['昔人回馬地', '進馬跋巖扃', '天子有明訓', '功毋一簣停']
    for i, col in enumerate(cols):
        u = 0.66 - i * 0.37
        inscr_text(mb, col, 0.255, (u, 1.72, -0.045), FR, FR.ux(), (0, 1, 0), FR.uz(), 'text_red', vertical=True, step=0.305, extrude=0.022)
    inscr_text(mb, '丁丑清和度回馬嶺作', 0.135, (-0.84, 1.35, -0.045), FR, FR.ux(), (0, 1, 0), FR.uz(), 'text_red', vertical=True, step=0.155, extrude=0.018)
    mb.finalize(coll, MATS)
    # rough host outcrop around the slab
    mr = MB('HL_Poem_Outcrop')
    rock(mr, (-5.25, 1.35, -2.05), (1.25, 1.85, 1.55), 'boulder_a', RNG, seg=8, rings=4)
    rock(mr, (-5.0, 3.2, -1.6), (0.95, 1.05, 1.15), 'boulder_b', RNG, seg=7, rings=3)
    rock(mr, (-4.95, 1.15, -3.6), (1.0, 1.3, 1.0), 'boulder_c', RNG, seg=7, rings=3)
    rock(mr, (-4.9, 1.2, -0.25), (0.85, 1.15, 0.85), 'boulder_b', RNG, seg=7, rings=3)
    mr.finalize(coll, MATS)

# =====================================================================
# distant 壶天阁 hint (south, on a knoll) + rocks, pines
# =====================================================================
def build_hutian_hint(coll):
    hx, hz = 10.5, 40.5
    hy = ty(hx, hz)
    fr = Fr(hx, hz, 0.0)
    mb = MB('HL_Hutian_Hint')
    bf(mb, fr, 0.0, hy + 0.2, 0.0, 3.3, 0.2, 2.4, 'stone_base')
    bf(mb, fr, 0.0, hy + 1.65, 0.0, 2.9, 1.3, 1.9, 'red_wall')
    bf(mb, fr, 0.0, hy + 0.95, 1.92, 0.55, 0.85, 0.05, 'window_dark')
    roof_gable(mb, fr, -3.0, 3.0, -2.0, 2.0, hy + 2.95, 1.05, ov=0.45, mat='roof_grey', mat_d='roof_grey_d',
               mat_r='roof_ridge', ridges=10, gable_mat='red_wall', wall_top=hy + 2.9)
    mb.finalize(coll, MATS)

def build_rocks_veg(coll):
    rng = random.Random(71501)
    mr = MB('HL_Rocks_Outcrops'); mb = MB('HL_Pines'); nb = NeedleBuilder(); ms = MB('HL_Shrubs')
    # crag masses flanking the pass
    crags = [(-6.9, 2.9, 2.2, 2.6, 2.2), (4.4, 1.4, 1.9, 2.2, 1.8), (-8.0, -2.6, 2.5, 3.0, 2.4), (5.0, -1.8, 2.3, 2.8, 2.2),
             (-9.0, 0.5, 2.9, 3.2, 2.8), (7.0, 0.0, 3.0, 3.4, 2.6), (-10.4, -7.0, 3.4, 3.6, 3.0), (8.4, -6.2, 3.3, 3.5, 3.0),
             (-6.4, 6.8, 2.4, 2.5, 2.0), (6.4, 7.2, 2.5, 2.7, 2.2), (9.2, 12.0, 2.8, 2.5, 2.6), (-9.0, 13.0, 3.0, 2.7, 2.8),
             (-10.4, -11.5, 3.6, 3.8, 3.2), (10.2, -11.0, 3.4, 3.6, 3.0), (11.5, 4.0, 2.6, 2.8, 2.4), (-11.5, 3.5, 2.7, 2.7, 2.4),
             (9.0, 20.0, 2.6, 2.4, 2.6), (-9.8, 21.5, 2.8, 2.5, 2.8), (12.0, -17.5, 2.8, 2.8, 2.6), (-12.0, -17.0, 2.9, 2.8, 2.7)]
    bm = ['boulder_a', 'boulder_b', 'boulder_c']
    for (x, z, sx, sy, sz) in crags:
        y = ty(x, z)
        # build 2-3 stacked lumps to make crags
        rock(mr, (x, y + sy * 0.45, z), (sx, sy, sz), rng.choice(bm), rng, seg=7, rings=4)
        rock(mr, (x + rng.uniform(-0.8, 0.8), y + sy * 0.95, z + rng.uniform(-0.7, 0.7)), (sx * 0.65, sy * 0.7, sz * 0.65), rng.choice(bm), rng, seg=6, rings=3)
    for k in range(45):
        x = rng.uniform(-30, 30); z = rng.uniform(-45, 36)
        if abs(x) < 2.8: continue
        y = ty(x, z); s = rng.uniform(0.4, 1.4)
        rock(mr, (x, y + s * 0.3, z), (s, s * 0.8, s * 0.9), rng.choice(bm), rng, seg=6, rings=3)
    # pines: keep the corridor + terrace clear
    def ok(x, z):
        if abs(x) < 3.1 and -22 < z < 24: return False
        if 2.0 < x < 6.2 and 0.0 < z < 5.2: return False
        if -6.8 < x < -2.4 and -5.0 < z < 1.2: return False
        if abs(x - 10.5) < 4.0 and abs(z - 40.5) < 4.0: return False
        return True
    for k in range(58):
        for _ in range(30):
            x = rng.uniform(-34, 34); z = rng.uniform(-52, 40)
            if not ok(x, z): continue
            y = ty(x, z); h = rng.uniform(4.4, 9.0)
            add_pine(mb, nb, x, y, z, h, rng, light=(rng.random() < 0.25)); break
    for k in range(55):
        for _ in range(30):
            x = rng.uniform(-40, 40); z = rng.uniform(-58, 46)
            if not ok(x, z): continue
            y = ty(x, z)
            add_far_pine(mb, nb, x, y, z, rng.uniform(4.0, 8.5), rng, rng.choice(('needles_dark', 'needles_dark', 'needles_light'))); break
    for k in range(14):
        for _ in range(30):
            x = rng.uniform(-32, 32); z = rng.uniform(-50, 38)
            if not ok(x, z): continue
            y = ty(x, z); add_autumn_tree(mb, nb, x, y, z, rng.uniform(2.2, 4.0), rng); break
    for k in range(90):
        x = rng.uniform(-34, 34); z = rng.uniform(-52, 40)
        if not ok(x, z): continue
        y = ty(x, z); r = rng.uniform(0.45, 1.25)
        blob(ms, (x, y + r * 0.42, z), r, r * 0.55, r, rng.choice(('shrub_green', 'shrub_dark', 'shrub_green')), seg=5, rings=2, jitter=0.25, rng=rng, smooth=True)
    mb.finalize(coll, MATS); ms.finalize(coll, MATS); mr.finalize(coll, MATS); nb.finalize(coll, MATS, 'HL_Needles')

# =====================================================================
# main
# =====================================================================
c_ground = scoll('HL_Terrain'); c_path = scoll('HL_Path'); c_arch = scoll('HL_Architecture'); c_veg = scoll('HL_Vegetation')
XX, ZZ, Y = build_terrain(c_ground)
build_backdrop(c_ground); build_skirt(c_ground, XX, ZZ, Y)
build_path(c_path)
build_arch(c_arch)
build_poem(c_arch)
build_hutian_hint(c_arch)
build_rocks_veg(c_veg)
print('[hl] built %.1fs' % (time.time() - T0))

# world + sun
w = bpy.data.worlds.new('World_Huimaling'); SC.world = w; w.use_nodes = True
nt = w.node_tree; bg = nt.nodes['Background']
sky = nt.nodes.new('ShaderNodeTexSky'); sky.sky_type = 'MULTIPLE_SCATTERING'
sky.sun_elevation = math.radians(28.0); sky.sun_rotation = math.radians(218.0); sky.sun_disc = False
sky.altitude = 669.0; sky.air_density = 1.0; sky.aerosol_density = 1.3
nt.links.new(sky.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = 0.42
sd = bpy.data.lights.new('Sun_Huimaling', type='SUN'); sd.energy = 3.5; sd.angle = math.radians(1.5); sd.color = (1.0, 0.92, 0.80)
so = bpy.data.objects.new('Sun_Huimaling', sd); SC.collection.objects.link(so)
so.rotation_euler = Vector((0.48, 0.60, -0.64)).to_track_quat('-Z', 'Y').to_euler()

def add_cam(name, pos, tgt, fov):
    cd = bpy.data.cameras.new(name); cd.sensor_width = 36.0; cd.lens = 18.0 / math.tan(math.radians(fov) / 2.0)
    co = bpy.data.objects.new(name, cd); SC.collection.objects.link(co)
    p = (pos[0], -pos[2], pos[1]); t = (tgt[0], -tgt[2], tgt[1])
    co.location = p; co.rotation_euler = (Vector(t) - Vector(p)).to_track_quat('-Z', 'Y').to_euler()
    return co

cams = {
  'hero': ((0.7, 2.9, 12.2), (0.0, 2.0, 0.0), 50.0),
  'arch_front': ((0.7, 3.5, 9.5), (0.0, 2.5, 0.0), 56.0),
  'plaque': ((0.35, 4.0, 3.3), (0.0, 3.8, 0.05), 30.0),
  'lookback': ((2.0, 7.75, -18.0), (0.0, 1.2, -0.5), 52.0),
  'poem': ((2.25, 1.9, -1.9), (-3.55, 1.55, -2.0), 48.0),
}
for nm, (p, t, fv) in cams.items(): add_cam('Cam_' + nm, p, t, fv)

SC.render.engine = 'BLENDER_EEVEE'; SC.render.film_transparent = False
SC.view_settings.view_transform = 'AgX'
try: SC.view_settings.look = 'AgX - Medium High Contrast'
except Exception: pass
SC.view_settings.exposure = -0.45
SC.render.image_settings.file_format = 'PNG'; SC.render.image_settings.color_mode = 'RGB'
SC.render.resolution_x = 1280; SC.render.resolution_y = 720
try: SC.eevee.taa_render_samples = 32
except Exception: pass
try: SC.eevee.use_raytracing = True
except Exception: pass
SC.camera = bpy.data.objects['Cam_hero']
blend_path = os.path.join(HERE, 'scene_huimaling.blend')
bpy.ops.wm.save_as_mainfile(filepath=blend_path)
glb_path = os.path.join(HERE, 'deliverables', 'huimaling.glb')
bpy.ops.export_scene.gltf(filepath=glb_path, export_format='GLB', export_apply=True, export_yup=True, export_cameras=False, export_lights=False)
print('[hl] exported', os.path.getsize(glb_path), '%.1fs' % (time.time() - T0))
for nm in ('hero', 'arch_front', 'plaque', 'lookback', 'poem'):
    SC.camera = bpy.data.objects['Cam_' + nm]
    SC.render.filepath = os.path.join(HERE, 'renders', 'huimaling_' + nm + '.png')
    bpy.ops.render.render(write_still=True)
    print('[hl] rendered', nm, '%.1fs' % (time.time() - T0))
print('[hl] DONE %.1fs' % (time.time() - T0))

