# -*- coding: utf-8 -*-
"""中天门 1:1 场景 — batch-mid-a. Blender 5.2 bpy build.
Contract axes: +X east, +Y up, +Z south, metres. Origin = 中天门石坊中心（广场前部）。
Run: blender -b --factory-startup -P build_zhongtianmen.py"""
import bpy, math, os, sys, json, time, random
import numpy as np
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path: sys.path.insert(0, HERE)
from build_kit import MB, obox, bar, add_text_mb, blob, rock, hex_lin
import midlib as ML
from midlib import (Fr, bf, inscr_text, roof_gable, roof_hip, roof_hex, stairs_run,
                    stone_balustrade, NeedleBuilder, add_pine, add_far_pine, add_autumn_tree,
                    terrain_mesh, cyl)

T0 = time.time()
RNG = random.Random(20261218)
bpy.ops.wm.read_factory_settings(use_empty=True)
MATS = ML.init_materials()
SC = bpy.context.scene

def scoll(name):
    c = bpy.data.collections.new(name)
    SC.collection.children.link(c)
    return c

def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)

CIEN_X, CIEN_Z, CIEN_Y = 27.0, -27.0, 9.6

def terrain_field(X, Z):
    X = np.asarray(X, float); Z = np.asarray(Z, float)
    r = ((np.abs(X) / 24.0) ** 4 + (np.abs(Z + 3.0) / 24.0) ** 4) ** 0.25
    p = 1.0 - sstep(0.86, 1.12, r)
    south = -0.34 * np.maximum(Z - 15.0, 0.0)
    north = 0.34 * np.maximum(-Z - 24.0, 0.0)
    he = 10.0 * np.exp(-(((X - CIEN_X) ** 2 + (Z - CIEN_Z) ** 2) / (13.0 ** 2)))
    hw = 8.0 * np.exp(-(((X + 36.0) ** 2 + (Z + 2.0) ** 2) / (14.0 ** 2)))
    rough = (np.sin(X * 0.13 + np.sin(Z * 0.08) * 2.1) * 0.9
             + np.sin(Z * 0.17 + np.sin(X * 0.09) * 1.7) * 0.7
             + np.sin((X + Z) * 0.05) * 1.2)
    y = (1 - p) * (south + north + he + hw + rough)
    pm = 1.0 - sstep(6.0, 11.0, np.hypot(X + 23.5, Z + 10.5))
    y = y * (1 - pm)
    cm = 1.0 - sstep(4.2, 8.0, np.hypot(X - CIEN_X, Z - CIEN_Z))
    y = y * (1 - cm) + CIEN_Y * cm
    return y

def ty(x, z):
    return float(terrain_field(np.array([x]), np.array([z]))[0])

def face_quad(mb, fr, u0, u1, y0, y1, w, mat):
    mb.quad(fr.p(u0, y0, w), fr.p(u1, y0, w), fr.p(u1, y1, w), fr.p(u0, y1, w), mat)

def window_rect(mb, fr, u0, u1, y0, y1, w, glass='window_blue', frame='white_trim', fw=0.07, bars=0, bar_mat='white_trim'):
    face_quad(mb, fr, u0, u1, y0, y1, w + 0.012, glass)
    bf(mb, fr, (u0 + u1) / 2, y1 - fw / 2, w + 0.05, (u1 - u0) / 2 + fw, fw / 2, 0.05, frame)
    bf(mb, fr, (u0 + u1) / 2, y0 + fw / 2, w + 0.05, (u1 - u0) / 2 + fw, fw / 2, 0.05, frame)
    bf(mb, fr, u0 + fw / 2, (y0 + y1) / 2, w + 0.05, fw / 2, (y1 - y0) / 2, 0.05, frame)
    bf(mb, fr, u1 - fw / 2, (y0 + y1) / 2, w + 0.05, fw / 2, (y1 - y0) / 2, 0.05, frame)
    for i in range(bars):
        uu = u0 + (u1 - u0) * (i + 1) / (bars + 1)
        bf(mb, fr, uu, (y0 + y1) / 2, w + 0.06, 0.03, (y1 - y0) / 2, 0.03, bar_mat)

def door_rect(mb, fr, u0, u1, y0, y1, w, leaf='door_red', frame='wood_light', fw=0.09, seam=True):
    face_quad(mb, fr, u0, u1, y0, y1, w + 0.012, leaf)
    bf(mb, fr, (u0 + u1) / 2, y1 - fw / 2, w + 0.06, (u1 - u0) / 2 + fw, fw / 2, 0.06, frame)
    bf(mb, fr, u0 + fw / 2, (y0 + y1) / 2, w + 0.06, fw / 2, (y1 - y0) / 2, 0.06, frame)
    bf(mb, fr, u1 - fw / 2, (y0 + y1) / 2, w + 0.06, fw / 2, (y1 - y0) / 2, 0.06, frame)
    if seam:
        bf(mb, fr, (u0 + u1) / 2, (y0 + y1) / 2, w + 0.05, 0.022, (y1 - y0) / 2, 0.03, frame)

# =====================================================================
# 1. TERRAIN + BACKDROP
# =====================================================================
def build_terrain(coll):
    xs = np.arange(-56.0, 56.01, 0.85)
    zs = np.arange(-72.0, 62.01, 0.85)
    XX, ZZ = np.meshgrid(xs, zs)
    Y = terrain_field(XX, ZZ)
    # vertex colour: forest green / rock / plateau paving
    r = ((np.abs(XX) / 24.0) ** 4 + (np.abs(ZZ + 3.0) / 24.0) ** 4) ** 0.25
    p = 1.0 - sstep(0.86, 1.12, r)
    gy = np.gradient(Y, 0.85)
    slope = np.hypot(gy[0], gy[1])
    n1 = 0.5 + 0.5 * np.sin(XX * 0.11 + np.sin(ZZ * 0.07) * 2.0)
    n2 = 0.5 + 0.5 * np.sin(ZZ * 0.15 + np.sin(XX * 0.09) * 1.9)
    g1 = np.array([0.40, 0.50, 0.30]); g2 = np.array([0.60, 0.68, 0.44])
    gr = g1[None, None, :] * (1 - n1[..., None]) + g2[None, None, :] * n1[..., None]
    gr = gr * (0.82 + 0.3 * n2[..., None])
    rk = np.array([0.82, 0.79, 0.69])
    rf = np.clip((slope - 0.55) * 1.3, 0, 1) * (0.45 + 0.55 * n2)
    col = gr * (1 - rf[..., None]) + rk[None, None, :] * rf[..., None]
    pv = np.array([0.74, 0.71, 0.63])
    col = col * (1 - p[..., None]) + pv[None, None, :] * p[..., None]
    ob = terrain_mesh('ZT_Terrain', XX, ZZ, Y, np.clip(col, 0, 1), coll, uv_scale=11.0)
    return XX, ZZ, Y

def build_skirt(coll, XX, ZZ, Y):
    mb = MB('ZT_Terrain_Skirt')
    nz, nx = Y.shape
    bot = -26.0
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
    xs = np.arange(-240.0, 240.01, 10.0)
    zs = np.arange(-260.0, 220.01, 10.0)
    XX, ZZ = np.meshgrid(xs, zs)
    n1 = 0.5 + 0.5 * np.sin(XX * 0.033 + 1.2) * np.cos(ZZ * 0.027)
    n2 = 0.5 + 0.5 * np.sin(XX * 0.071 + ZZ * 0.023 + 2.2)
    hN = (34 + 30 * n1) * np.exp(-((ZZ + 135.0) / 58.0) ** 2)
    hE = (28 + 26 * n2) * np.exp(-((XX - 115.0) / 52.0) ** 2)
    hW = (30 + 28 * n1) * np.exp(-((XX + 125.0) / 52.0) ** 2)
    hS = (10 + 12 * n2) * np.exp(-((ZZ - 130.0) / 45.0) ** 2)
    far = np.maximum.reduce([hN, hE, hW, hS]) + 6.0
    dx = np.maximum(np.abs(XX) - 54.0, 0.0)
    dz = np.maximum(np.maximum(-70.0 - ZZ, ZZ - 60.0), 0.0)
    dd = np.hypot(dx, dz)
    f = sstep(0.0, 42.0, dd)
    Y = far * f + (-30.0) * (1 - f)
    # colours
    g1 = np.array([0.36, 0.45, 0.30]); g2 = np.array([0.55, 0.62, 0.42]); rk = np.array([0.80, 0.77, 0.68])
    tt = np.clip(0.25 + 0.8 * n1 + 0.4 * (n2 - 0.5), 0, 1)
    col = g1[None, None, :] * (1 - tt[..., None]) + g2[None, None, :] * tt[..., None]
    rf = np.clip((Y - 26.0) / 26.0, 0, 1) * 0.55
    col = col * (1 - rf[..., None]) + rk[None, None, :] * rf[..., None]
    terrain_mesh('ZT_Backdrop_Ridges', XX, ZZ, Y, np.clip(col, 0, 1), coll, uv_scale=24.0)

# =====================================================================
# 2. PLAZA, STAIRS, BALUSTRADES
# =====================================================================
def build_plaza(coll):
    mb = MB('ZT_Plaza_Paving')
    # main terrace
    mb.quad((-21.0, 0.03, -25.0), (21.0, 0.03, -25.0), (21.0, 0.03, 16.0), (-21.0, 0.03, 16.0), 'pave_a')
    # axis paving bands
    for (z0, z1) in ((4.0, 16.0), (-24.0, -1.5)):
        mb.quad((-1.9, 0.045, z0), (1.9, 0.045, z0), (1.9, 0.045, z1), (-1.9, 0.045, z1), 'pave_warm')
    for (x0, x1) in ((-21.0, -19.8), (19.8, 21.0)):
        mb.quad((x0, 0.045, -25.0), (x1, 0.045, -25.0), (x1, 0.045, 16.0), (x0, 0.045, 16.0), 'pave_c')
    # decorative border around plaza
    for (z0, z1) in ((-25.0, -24.4), (15.4, 16.0)):
        mb.quad((-21.0, 0.05, z0), (21.0, 0.05, z0), (21.0, 0.05, z1), (-21.0, 0.05, z1), 'stone_trim')
    # kerb along south edge (left/right of stairs)
    for (x0, x1) in ((-21.0, -3.7), (3.7, 21.0)):
        mb.quad((x0, 0.03, 15.4), (x1, 0.03, 15.4), (x1, -0.5, 15.4), (x0, -0.5, 15.4), 'stone_trim_d')
        mb.quad((x0, 0.05, 15.4), (x1, 0.05, 15.4), (x1, 0.05, 16.0), (x0, 0.05, 16.0), 'stone_trim')
    mb.finalize(coll, MATS)

    # --- south stairs ---
    mbs = MB('ZT_Stairs_South')
    fst = Fr(0.0, 20.5, 0.0)   # z = 20.5 + w => w -4.5..4.5 maps z 16..25
    stairs_run(mbs, fst, -3.3, 3.3, 4.5, -4.5, -3.06, 0.0, 18, 'step_top', 'step_riser')
    # stair cheek walls / balustrades
    for sgn in (-1, 1):
        pts = [(sgn * 3.48, -3.06 * (k / 18.0), 16.0 + 9.0 * (k / 18.0)) for k in range(0, 19, 2)]
        stone_balustrade(mbs, pts, post_every=3.2, rail=True, h=0.85, mat='parapet', mat_d='coping_dark', mat_post='coping')
    mbs.finalize(coll, MATS)

    # --- north stairs ---
    mbn = MB('ZT_Stairs_North')
    fnt = Fr(0.0, -27.5, 0.0)  # w 3.5 => z=-24 ; w -3.5 => z=-31
    stairs_run(mbn, fnt, -2.4, 2.4, 3.5, -3.5, 0.0, 2.38, 14, 'step_top', 'step_riser')
    for sgn in (-1, 1):
        pts = [(sgn * 2.58, 2.38 * (k / 14.0), -24.0 - 7.0 * (k / 14.0)) for k in range(0, 15, 2)]
        stone_balustrade(mbn, pts, post_every=3.0, rail=True, h=0.85, mat='parapet', mat_d='coping_dark', mat_post='coping')
    mbn.finalize(coll, MATS)

    # --- plaza edge balustrade (south edge, both sides; east drop edge) ---
    mbb = MB('ZT_Plaza_Balustrade')
    for sgn in (-1, 1):
        xs = sgn * np.arange(4.3, 21.0, 2.6)
        pts = [(float(x), 0.03, 15.55) for x in xs]
        stone_balustrade(mbb, pts, post_every=3.2, rail=True, h=0.95, mat='parapet', mat_d='coping_dark', mat_post='coping')
    # short balustrade on terrace overlook near arch east
    pts = [(6.5, 0.03, 15.55), (10.5, 0.03, 15.55), (14.5, 0.03, 15.55)]
    mbb.finalize(coll, MATS)

# =====================================================================
# 3. 中天门石坊 (通高5.20 m, 满外阔3.65 m, 门净宽2.45 m, 进深1.6 m, 方柱0.48 m, 面向东南)
# =====================================================================
def build_arch(coll):
    FR = Fr(0.0, 0.0, math.radians(25.0))
    mb = MB('ZT_Arch_Zhongtianmen')
    # pad stones (0.7 x 1.6 m) + square pillars (0.48 m, 3.0 m tall)
    for sgn in (-1, 1):
        uc = sgn * 1.465
        bf(mb, FR, uc, 0.15, 0.0, 0.35, 0.15, 0.80, 'stone_base')
        bf(mb, FR, uc, 0.32, 0.0, 0.30, 0.03, 0.74, 'stone_trim_d')
        bf(mb, FR, uc, 1.80, 0.0, 0.24, 1.50, 0.24, 'inscr_rock')
        # plinth moulding and sill
        bf(mb, FR, uc, 0.50, 0.0, 0.28, 0.10, 0.28, 'stone_trim')
        bf(mb, FR, uc, 3.18, 0.0, 0.28, 0.055, 0.28, 'stone_trim')
        # 滚墩石 on the outer side + stone drum
        bf(mb, FR, sgn * 1.80, 0.33, 0.0, 0.09, 0.28, 0.60, 'stone_base')
        blob(mb, FR.p(sgn * 1.84, 0.66, 0.0), 0.16, 0.30, 0.34, 'stone_trim_d', seg=7, rings=2, jitter=0.04, rng=RNG, smooth=True)
    # lintel beams + inscription board
    bf(mb, FR, 0.0, 3.42, 0.0, 1.825, 0.12, 0.30, 'stone_trim')
    bf(mb, FR, 0.0, 3.55, 0.0, 1.825, 0.025, 0.335, 'stone_trim_d')
    bf(mb, FR, 0.0, 3.87, 0.0, 1.30, 0.30, 0.165, 'inscr_rock')
    bf(mb, FR, 0.0, 4.16, 0.0, 1.825, 0.035, 0.335, 'stone_trim_d')
    bf(mb, FR, 0.0, 4.28, 0.0, 1.825, 0.10, 0.34, 'stone_trim')
    # 中天門 — right-to-left (門天中), gathered from 经石峪大字 (石坊额书)
    inscr_text(mb, '門天中', 0.47, (0.0, 3.865, 0.172), FR, FR.ux(), (0, 1, 0), FR.uz(), 'text_red', vertical=False, step=0.80, extrude=0.028)
    # 5 斗 (bracket blocks)
    for uu in (-1.24, -0.62, 0.0, 0.62, 1.24):
        bf(mb, FR, uu, 4.47, 0.0, 0.205, 0.095, 0.20, 'stone_trim_d')
        bf(mb, FR, uu, 4.585, 0.0, 0.25, 0.03, 0.225, 'stone_trim')
    # stone eave plate + 五脊四坡顶 (stone-carved hipped roof)
    bf(mb, FR, 0.0, 4.64, 0.0, 1.95, 0.05, 0.86, 'stone_trim_d')
    roof_hip(mb, FR, -1.82, 1.82, -0.78, 0.78, 4.69, 0.36, ov=0.13,
             mat='inscr_rock', mat_d='stone_trim_d', mat_r='stone_trim_d', ridges=9, ridge_frac=0.36, upturn=0.13, horn=0.55)
    mb.finalize(coll, MATS)
    return FR

# =====================================================================
# 4. 天下奇觀碑 (video frame at 178-180 s：石坊右侧) + 诗刻
# =====================================================================
def build_stele(coll):
    FR = Fr(4.52, 1.75, math.radians(25.0))
    mb = MB('ZT_Tianxiaqiguan_Stele')
    bf(mb, FR, 0.0, 0.16, 0.0, 0.70, 0.16, 0.42, 'stone_base')
    bf(mb, FR, 0.0, 0.34, 0.0, 0.58, 0.03, 0.33, 'stone_trim_d')
    bf(mb, FR, 0.0, 1.55, 0.0, 0.50, 1.20, 0.135, 'inscr_rock')
    bf(mb, FR, 0.0, 2.78, 0.0, 0.545, 0.05, 0.17, 'stone_trim_d')
    # main text 天下奇觀 (vertical, 4 chars)
    inscr_text(mb, '天下奇觀', 0.47, (0.03, 1.66, 0.16), FR, FR.ux(), (0, 1, 0), FR.uz(), 'text_red', vertical=True, step=0.56, extrude=0.025)
    # small date column at viewer right: 庚午仲春吉旦 (from video frame 178.2, small colophon)
    inscr_text(mb, '庚午仲春吉旦', 0.115, (0.395, 1.62, 0.155), FR, FR.ux(), (0, 1, 0), FR.uz(), 'text_red', vertical=True, step=0.19, extrude=0.02)
    mb.finalize(coll, MATS)

# =====================================================================
# 5. 财神庙 — 3-bay hall, 坊北, facing south
# =====================================================================
def build_caishenmiao(coll):
    FR = Fr(-12.5, -12.0, 0.0)
    mb = MB('ZT_Caishenmiao')
    # platform + steps
    bf(mb, FR, 0.0, 0.28, 0.0, 5.9, 0.28, 4.3, 'stone_base')
    bf(mb, FR, 0.0, 0.57, 0.0, 6.05, 0.03, 4.45, 'pave_b')
    stairs_run(mb, FR, -1.7, 1.7, 5.9, 4.5, 0.0, 0.57, 4, 'step_top', 'step_riser')
    y0 = 0.60
    # walls: back/sides
    bf(mb, FR, 0.0, y0 + 1.55, -3.62, 4.9, 1.55, 0.16, 'red_wall')
    for sgn in (-1, 1):
        bf(mb, FR, sgn * 4.7, y0 + 1.55, -0.5, 0.16, 1.55, 3.1, 'red_wall')
        bf(mb, FR, sgn * 4.85, y0 + 1.55, -0.5, 0.08, 1.55, 3.25, 'red_wall_dark')
    # front wall: base band, top band, side bays lattice windows, centre doors
    bf(mb, FR, 0.0, y0 + 0.42, 2.95, 4.7, 0.42, 0.14, 'red_wall')
    bf(mb, FR, 0.0, y0 + 2.98, 2.95, 4.7, 0.42, 0.14, 'red_wall')
    for sgn in (-1, 1):
        bf(mb, FR, sgn * 3.7, y0 + 1.72, 2.95, 0.85, 0.86, 0.14, 'red_wall')
    # 4 red columns at front
    for uu in (-4.35, -1.55, 1.55, 4.35):
        bar(mb, FR.p(uu, y0, 3.12), FR.p(uu, y0 + 3.12, 3.12), 0.17, 'red_column', sides=8)
        bf(mb, FR, uu, y0 + 0.10, 3.12, 0.28, 0.10, 0.28, 'stone_trim')
    # lattice windows in side bays (dark lattice + frame)
    for (a, b) in ((-4.35, -1.72), (1.72, 4.35)):
        face_quad(mb, FR, a, b, y0 + 1.05, y0 + 2.55, 3.10, 'lattice')
        for k in range(1, 5):
            uu = a + (b - a) * k / 5.0
            bf(mb, FR, uu, y0 + 1.80, 3.14, 0.022, 0.75, 0.025, 'wood_light')
        for k in range(1, 4):
            yy = y0 + 1.05 + 1.5 * k / 4.0
            bf(mb, FR, (a + b) / 2, yy, 3.14, (b - a) / 2, 0.022, 0.025, 'wood_light')
        for (uu, yy, hu, hy) in ((a, y0 + 1.80, 0.055, 0.80), (b, y0 + 1.80, 0.055, 0.80), ((a + b) / 2, y0 + 2.56, (b - a) / 2 + 0.05, 0.055), ((a + b) / 2, y0 + 1.04, (b - a) / 2 + 0.05, 0.055)):
            bf(mb, FR, uu, yy, 3.14, hu, hy, 0.03, 'wood_dark')
    # centre bay: 6-leaf lattice doors (双扇) + transom lattice
    for (a, b) in ((-1.48, -0.04), (0.04, 1.48)):
        face_quad(mb, FR, a, b, y0 + 0.12, y0 + 2.42, 3.10, 'door_red')
        for k in range(1, 4):
            uu = a + (b - a) * k / 4.0
            bf(mb, FR, uu, y0 + 1.62, 3.14, 0.022, 0.76, 0.025, 'wood_light')
        for k in range(3):
            yy = y0 + 0.95 + 1.35 * k / 3.0
            bf(mb, FR, (a + b) / 2, yy, 3.14, (b - a) / 2, 0.022, 0.025, 'wood_light')
    face_quad(mb, FR, -1.48, 1.48, y0 + 2.55, y0 + 2.98, 3.10, 'lattice')
    # 匾额 財神廟 (dark board, gold text; name from stop data; no photograph verified)
    bf(mb, FR, 0.0, y0 + 2.93, 3.42, 0.95, 0.29, 0.06, 'plaque_dark' if 'plaque_dark' in MATS else 'wood_dark')
    # 匾文无法确认：仅保留无字素面匾板（inscription-audit §4.2：未获可靠录文，不造字）
    # eave beam
    bf(mb, FR, 0.0, y0 + 3.18, 3.15, 4.8, 0.13, 0.16, 'wood_dark')
    bf(mb, FR, 0.0, y0 + 3.08, 3.15, 4.8, 0.045, 0.19, 'gold_trim')
    # roof
    roof_gable(mb, FR, -5.0, 5.0, -3.9, 3.35, y0 + 3.30, 2.15, ov=0.72, mat='roof_grey', mat_d='roof_grey_d',
               mat_r='roof_ridge', ridges=18, gable_mat='red_wall', wall_top=y0 + 3.20)
    # steps' side cheek blocks
    for sgn in (-1, 1):
        bf(mb, FR, sgn * 1.78, 0.26, 5.2, 0.14, 0.26, 0.75, 'stone_trim_d')
    # incense burner in front (ground y=0)
    cx = FR.p(0.0, 0.0, 7.3)[0]; cz = FR.p(0.0, 0.0, 7.3)[2]
    cyl(mb, cx, cz, 0.0, 0.22, 0.60, 'stone_base', seg=8)
    cyl(mb, cx, cz, 0.22, 0.75, 0.42, 'bronze', seg=8, r1=0.48)
    cyl(mb, cx, cz, 0.75, 0.90, 0.50, 'bronze', seg=8)
    cyl(mb, cx, cz, 0.90, 1.10, 0.30, 'bronze', seg=8, r1=0.12)
    for i in range(3):
        a = 2 * math.pi * i / 3
        bar(mb, (cx + 0.55 * math.cos(a), 0.0, cz + 0.55 * math.sin(a)), (cx + 0.55 * math.cos(a), 0.72, cz + 0.55 * math.sin(a)), 0.035, 'bronze', sides=4)
    mb.finalize(coll, MATS)
    return FR

# =====================================================================
# 6. 仿古茶楼 (east of arch, 2 storeys)
# =====================================================================
def build_chalou(coll):
    FR = Fr(10.0, -10.5, math.radians(-70.0))
    mb = MB('ZT_Chalou')
    bf(mb, FR, 0.0, 0.22, 0.0, 4.5, 0.22, 3.6, 'stone_base')
    bf(mb, FR, 0.0, 0.46, 0.0, 4.6, 0.02, 3.7, 'pave_b')
    stairs_run(mb, FR, -1.4, 1.4, 4.6, 3.6, 0.0, 0.48, 3, 'step_top', 'step_riser')
    y0 = 0.48
    # core walls
    bf(mb, FR, 0.0, y0 + 1.45, -2.9, 3.95, 1.45, 0.15, 'red_wall')
    for sgn in (-1, 1):
        bf(mb, FR, sgn * 3.95, y0 + 1.45, 0.0, 0.15, 1.45, 3.0, 'red_wall')
    for sgn in (-1, 1):
        bf(mb, FR, sgn * 3.95, y0 + 4.3, 0.0, 0.15, 1.40, 3.0, 'red_wall')
    # first floor facade: door + windows
    bf(mb, FR, 0.0, y0 + 0.45, 2.95, 4.0, 0.45, 0.14, 'red_wall')
    door_rect(mb, FR, -0.65, 0.65, y0 + 0.12, y0 + 2.35, 2.95)
    for (a, b) in ((-3.2, -1.1), (1.1, 3.2)):
        window_rect(mb, FR, a, b, y0 + 1.15, y0 + 2.35, 2.95, glass='lattice', frame='wood_light', fw=0.07, bars=2, bar_mat='wood_light')
    # first floor top band + second storey
    bf(mb, FR, 0.0, y0 + 2.95, 2.95, 4.0, 0.10, 0.16, 'wood_dark')
    bf(mb, FR, 0.0, y0 + 2.75, 2.98, 3.95, 0.03, 0.13, 'gold_trim')
    # balcony slab at y0+3.05
    bf(mb, FR, 0.0, y0 + 3.12, 3.72, 4.3, 0.075, 0.85, 'wood_dark')
    bf(mb, FR, 0.0, y0 + 3.20, 3.72, 4.3, 0.02, 0.86, 'wood_light')
    for k in range(13):
        uu = -4.05 + 8.1 * k / 12.0
        bar(mb, FR.p(uu, y0 + 3.22, 4.48), FR.p(uu, y0 + 4.08, 4.48), 0.045, 'wood_dark', sides=4)
    for yy in (y0 + 3.62, y0 + 4.08):
        bar(mb, FR.p(-4.05, yy, 4.48), FR.p(4.05, yy, 4.48), 0.04, 'wood_dark', sides=4)
    # second floor front: 4 lattice windows
    for k in range(4):
        a = -3.5 + 1.75 * k; b = a + 1.4
        window_rect(mb, FR, a, b, y0 + 3.55, y0 + 5.0, 2.95, glass='lattice', frame='wood_light', fw=0.075, bars=2, bar_mat='wood_light')
    # corner/front columns full height
    for uu in (-3.95, -1.4, 1.4, 3.95):
        bar(mb, FR.p(uu, y0, 3.05), FR.p(uu, y0 + 5.55, 3.05), 0.15, 'red_column', sides=8)
    # second floor eave band + plaque (blank-ish wood board, no text)
    bf(mb, FR, 0.0, y0 + 5.55, 3.0, 4.05, 0.13, 0.16, 'wood_dark')
    bf(mb, FR, 0.0, y0 + 5.38, 3.05, 4.0, 0.04, 0.18, 'gold_trim')
    # roof: hip roof (歇山意向)
    roof_hip(mb, FR, -4.05, 4.05, -3.05, 3.05, y0 + 5.72, 1.75, ov=0.75, mat='roof_grey', mat_d='roof_grey_d',
             mat_r='roof_ridge', ridges=15, ridge_frac=0.5, upturn=0.45)
    mb.finalize(coll, MATS)

# =====================================================================
# 7. 东侧红墙蓝窗二层楼 (photo zhongtianmen-1：红墙、蓝窗、白栏、白挡墙)
# =====================================================================
def build_redbuilding(coll):
    FR = Fr(14.8, 3.0, math.radians(-78.0))
    mb = MB('ZT_RedBlueBuilding')
    # white stone retaining base / parapet
    bf(mb, FR, 0.0, 0.50, 3.55, 8.9, 0.52, 0.22, 'white_wall')
    bf(mb, FR, 0.0, 1.04, 3.55, 9.0, 0.05, 0.28, 'stone_trim')
    bf(mb, FR, 0.0, 0.20, 3.45, 8.8, 0.22, 0.16, 'stone_base')
    # 1F + 2F red mass
    bf(mb, FR, 0.0, 2.05, 0.0, 8.75, 1.50, 3.3, 'red_wall')
    bf(mb, FR, 0.0, 5.05, 0.0, 8.75, 1.50, 3.3, 'red_wall')
    # white string course between storeys
    bf(mb, FR, 0.0, 3.58, 3.32, 8.85, 0.07, 0.06, 'white_trim')
    # 2F balcony slab + white balustrade
    bf(mb, FR, 0.0, 3.68, 4.05, 8.95, 0.10, 0.75, 'white_trim')
    for k in range(15):
        uu = -8.7 + 17.4 * k / 14.0
        bar(mb, FR.p(uu, 3.78, 4.72), FR.p(uu, 4.55, 4.72), 0.055, 'white_trim', sides=4)
    for yy in (4.20, 4.50):
        bar(mb, FR.p(-8.7, yy, 4.72), FR.p(8.7, yy, 4.72), 0.04, 'white_trim', sides=4)
    # 2F blue windows with white frames (9 bays)
    for k in range(9):
        a = -8.1 + 1.93 * k; b = a + 1.45
        window_rect(mb, FR, a, b, 4.35, 5.95, 3.30, glass='window_blue', frame='white_trim', fw=0.09, bars=1, bar_mat='white_trim')
    # white pilasters between windows
    for k in range(10):
        uu = -8.46 + 1.88 * k
        bf(mb, FR, uu, 5.20, 3.335, 0.09, 1.00, 0.035, 'white_trim')
    # 1F: doors + windows
    for k in range(9):
        a = -8.1 + 1.93 * k; b = a + 1.45
        if k % 3 == 1:
            door_rect(mb, FR, a + 0.1, b - 0.1, 1.10, 3.10, 3.30, leaf='window_dark', frame='white_trim', fw=0.08)
        else:
            window_rect(mb, FR, a, b, 1.65, 3.05, 3.30, glass='window_blue', frame='white_trim', fw=0.09, bars=1, bar_mat='white_trim')
    # roof
    bf(mb, FR, 0.0, 6.62, 0.0, 8.95, 0.10, 3.45, 'white_trim')
    roof_hip(mb, FR, -8.75, 8.75, -3.3, 3.3, 6.72, 1.95, ov=0.85, mat='roof_grey', mat_d='roof_grey_d',
             mat_r='roof_ridge', ridges=26, ridge_frac=0.55, upturn=0.55)
    # side steps down to plaza (west front at u=+4.5 area) and a low wall
    stairs_run(mb, FR, 4.6, 7.4, 3.7, 5.6, 0.0, 0.0, 2, 'step_top', 'step_riser')
    mb.finalize(coll, MATS)

# =====================================================================
# 8. 北侧商铺带 (4 shops, tiled roofs, awnings)
# =====================================================================
def build_shops(coll):
    FR = Fr(11.5, -20.4, 0.0)
    mb = MB('ZT_Shop_Row')
    # base
    bf(mb, FR, 0.0, 0.12, 0.0, 6.6, 0.12, 2.3, 'stone_base')
    bf(mb, FR, 0.0, 0.26, 0.0, 6.6, 0.02, 2.3, 'pave_b')
    # unit walls (front at w=2.05)
    bf(mb, FR, 0.0, 1.60, -2.05, 6.5, 1.30, 0.12, 'red_wall')
    for sgn in (-1, 1):
        bf(mb, FR, sgn * 6.5, 1.60, 0.0, 0.12, 1.30, 2.05, 'red_wall')
    for k in range(5):
        uu = -6.5 + 3.25 * k
        if k not in (0, 4):
            bf(mb, FR, uu, 1.60, 0.0, 0.10, 1.30, 2.05, 'red_wall_dark')
    for k in range(4):
        a = -6.5 + 3.25 * k; b = a + 3.25; cu = (a + b) / 2
        door_rect(mb, FR, a + 0.45, b - 0.35, 0.30, 2.20, 2.05, leaf='window_dark', frame='wood_light', fw=0.08)
        # wooden sign board over unit
        bf(mb, FR, cu, 2.62, 2.16, 1.0, 0.22, 0.05, 'wood_light')
        bf(mb, FR, cu, 2.62, 2.20, 1.04, 0.035, 0.06, 'gold_trim')
        # sloped cloth awning
        mb.quad(FR.p(a + 0.12, 2.45, 2.10), FR.p(b - 0.12, 2.45, 2.10), FR.p(b - 0.12, 2.05, 2.95), FR.p(a + 0.12, 2.05, 2.95), 'cloth_red' if k % 2 else 'cloth_green')
        for uu in (a + 0.2, b - 0.2):
            bar(mb, FR.p(uu, 2.42, 2.12), FR.p(uu, 2.02, 2.92), 0.025, 'wood_dark', sides=4)
    # eave beam + roof
    bf(mb, FR, 0.0, 2.95, 0.0, 6.75, 0.10, 2.30, 'wood_dark')
    roof_gable(mb, FR, -6.5, 6.5, -2.05, 2.05, 3.05, 1.05, ov=0.5, mat='roof_grey', mat_d='roof_grey_d',
               mat_r='roof_ridge', ridges=22, gable_mat='red_wall', wall_top=2.95)
    mb.finalize(coll, MATS)

# =====================================================================
# 9. 中天门索道站 + 索道线 + 塔架 + 吊厢 (context; 方位示意)
# =====================================================================
def build_cableway(coll):
    FR = Fr(-23.5, -10.5, math.radians(78.0))
    mb = MB('ZT_Cableway_Station')
    # platform (flattened terrain pad at y=0)
    bf(mb, FR, 0.0, 0.22, 0.0, 6.4, 0.22, 4.0, 'stone_base')
    bf(mb, FR, 0.0, 0.46, 0.0, 6.5, 0.02, 4.1, 'pave_b')
    stairs_run(mb, FR, -2.0, 2.0, 4.0, 5.8, 0.0, 0.46, 3, 'step_top', 'step_riser')
    y0 = 0.48
    bf(mb, FR, 0.0, y0 + 2.35, 0.0, 5.8, 2.35, 3.3, 'red_wall')
    for sgn in (-1, 1):
        bf(mb, FR, sgn * 5.85, y0 + 2.35, 0.0, 0.10, 2.35, 3.35, 'red_wall_dark')
    # front big opening frame + glass
    face_quad(mb, FR, -2.2, 2.2, y0 + 0.05, y0 + 2.8, 3.31, 'window_dark')
    for uu in (-2.35, 2.35):
        bar(mb, FR.p(uu, y0, 3.38), FR.p(uu, y0 + 4.6, 3.38), 0.16, 'red_column', sides=8)
    bf(mb, FR, 0.0, y0 + 2.95, 3.36, 2.7, 0.15, 0.08, 'wood_dark')
    # station name sign 中天門索道 (modern label, not an inscription)
    bf(mb, FR, 0.0, y0 + 4.15, 3.42, 2.4, 0.33, 0.05, 'plaque_teal' if 'plaque_teal' in MATS else 'wood_dark')
    inscr_text(mb, '中天門索道', 0.42, (0.0, y0 + 4.15, 3.50), FR, FR.ux(), (0, 1, 0), FR.uz(), 'text_gold', vertical=False, step=0.62, extrude=0.02)
    # 2F strip windows
    for k in range(3):
        a = -4.2 + 2.8 * k
        window_rect(mb, FR, a, a + 2.2, y0 + 5.2, y0 + 6.0, 3.31, glass='window_blue', frame='white_trim', fw=0.07)
    # roof
    roof_hip(mb, FR, -5.8, 5.8, -3.3, 3.3, y0 + 4.75, 1.55, ov=0.75, mat='roof_grey', mat_d='roof_grey_d',
             mat_r='roof_ridge', ridges=19, ridge_frac=0.5, upturn=0.45)
    mb.finalize(coll, MATS)

    # --- cable line, towers, gondolas ---
    mc = MB('ZT_Cableway_Line')
    P0 = Vector((-24.0, 8.4, -14.5)); P1 = Vector((-31.0, 20.0, -33.0)); P2 = Vector((-37.0, 43.0, -56.0)); P3 = Vector((-45.0, 82.0, -86.0))
    # two parallel cables offset 0.8m sideways
    def offset(p, d): return Vector((p.x, p.y, p.z + d))
    for off in (-0.45, 0.45):
        prev = offset(P0, off)
        for j, (a, b) in enumerate(((P0, P1), (P1, P2), (P2, P3))):
            a = offset(a, off); b = offset(b, off)
            # sagging cable = 4 quadratic segments
            for k in range(4):
                t0 = k / 4.0; t1 = (k + 1) / 4.0
                def pt(t):
                    p = a.lerp(b, t); p.y -= 0.9 * math.sin(math.pi * t); return p
                bar(mc, pt(t0), pt(t1), 0.035, 'metal_dark', sides=4)
    # towers
    for (bp, th, basey, arm) in ((P1, 20.0, ty(P1.x, P1.z), 2.2), (P2, 43.0, ty(P2.x, P2.z), 2.2)):
        h = th - basey
        for sx in (-1, 1):
            for sz in (-1, 1):
                bar(mc, (bp.x + sx * 0.9, basey - 0.5, bp.z + sz * 0.9), (bp.x + sx * 0.35, th, bp.z + sz * 0.35), 0.075, 'metal_dark', sides=4)
        for k in range(1, 8):
            t = k / 8.0
            yy = basey + h * t
            w = 0.9 - 0.55 * t
            for sx in (-1, 1):
                bar(mc, (bp.x + sx * w, yy, bp.z - w), (bp.x + sx * w, yy, bp.z + w), 0.035, 'metal_dark', sides=4)
            bar(mc, (bp.x - w, yy, bp.z + w), (bp.x + w, yy, bp.z + w), 0.035, 'metal_dark', sides=4)
            bar(mc, (bp.x - w, yy, bp.z - w), (bp.x + w, yy, bp.z - w), 0.035, 'metal_dark', sides=4)
        # crossarm + sheave beam
        bar(mc, (bp.x, th, bp.z - 2.0), (bp.x, th, bp.z + 2.0), 0.13, 'metal_dark', sides=6)
        for off in (-0.45, 0.45):
            cyl(mc, bp.x, bp.z + off, th + 0.05, th + 0.12, 0.32, 'metal_green', seg=8)
    # gondolas (2) hanging from the cable
    for (a, b, t, yaw) in ((P0, P1, 0.55, 0.35), (P1, P2, 0.5, 0.35)):
        cp = a.lerp(b, t); cp.y -= 0.9 * math.sin(math.pi * t)
        gx, gy, gz = cp.x, cp.y, cp.z
        bar(mc, (gx, gy, gz), (gx, gy - 1.35, gz), 0.05, 'metal_dark', sides=4)
        bar(mc, (gx, gy - 1.35, gz), (gx + 0.2, gy - 1.5, gz), 0.045, 'metal_dark', sides=4)
        cfr = Fr(gx + 0.2, gz, yaw)
        bf(mc, cfr, 0.0, gy - 1.72, 0.0, 1.15, 0.11, 0.90, 'white_trim')
        bf(mc, cfr, 0.0, gy - 2.60, 0.0, 1.15, 0.55, 0.90, 'window_blue')
        bf(mc, cfr, 0.0, gy - 2.52, 0.0, 1.20, 0.045, 0.95, 'red_column')
        bf(mc, cfr, 0.0, gy - 3.25, 0.0, 1.15, 0.16, 0.90, 'red_column')
        for sx in (-1, 1):
            bf(mc, cfr, sx * 1.15, gy - 2.60, 0.0, 0.035, 0.55, 0.9, 'white_trim')
    mc.finalize(coll, MATS)

# =====================================================================
# 10. 慈恩亭 — 六角重檐攒尖亭 on 中溪山 (1989, 台胞陈英杰捐资; 亭内澎湖石)
# =====================================================================
def build_cien(coll):
    CX, CZ, CY = CIEN_X, CIEN_Z, CIEN_Y
    mb = MB('ZT_Cien_Pavilion')
    # stone hex base + 2 steps down to stair side
    cyl(mb, CX, CZ, 0.0, 0.55, 4.3, 'stone_base', seg=6)
    cyl(mb, CX, CZ, 0.55, 0.62, 4.45, 'pave_b', seg=6)
    # approach steps (from stair top at ~ (25.3,-24.6)): a short flight
    sfr = Fr(CX, CZ, math.radians(200.0))
    stairs_run(mb, sfr, -1.4, 1.4, 4.4, 6.5, 0.0, 0.62, 4, 'step_top', 'step_riser')
    # 6 columns + ring beams
    for i in range(6):
        a = 2 * math.pi * i / 6 + math.pi / 6
        px = CX + 2.75 * math.sin(a); pz = CZ + 2.75 * math.cos(a)
        bar(mb, (px, 0.62, pz), (px, 0.62 + 3.3, pz), 0.17, 'red_column', sides=8)
        cyl(mb, px, pz, 0.62, 0.78, 0.27, 'stone_trim', seg=8)
    # lintel ring
    for i in range(6):
        a0 = 2 * math.pi * i / 6 + math.pi / 6; a1 = 2 * math.pi * (i + 1) / 6 + math.pi / 6
        p0 = (CX + 2.75 * math.sin(a0), 3.85, CZ + 2.75 * math.cos(a0))
        p1 = (CX + 2.75 * math.sin(a1), 3.85, CZ + 2.75 * math.cos(a1))
        bar(mb, p0, p1, 0.15, 'wood_dark', sides=4)
        bar(mb, (p0[0], 3.62, p0[2]), (p1[0], 3.62, p1[2]), 0.09, 'gold_trim', sides=4)
    # lower hex roof
    roof_hex(mb, CX, CZ, 4.15, 4.0, 1.0, mat='roof_grey', mat_d='roof_grey_d', mat_r='roof_ridge', sides=6, upturn=0.38, rot=math.pi / 6)
    # drum + upper roof
    cyl(mb, CX, CZ, 4.75, 5.65, 2.25, 'red_wall', seg=6)
    roof_hex(mb, CX, CZ, 2.95, 5.65, 1.45, mat='roof_grey', mat_d='roof_grey_d', mat_r='roof_ridge', sides=6, upturn=0.34, rot=math.pi / 6)
    # low stone balustrade between columns (6 sides)
    for i in range(6):
        a0 = 2 * math.pi * i / 6 + math.pi / 6; a1 = 2 * math.pi * (i + 1) / 6 + math.pi / 6
        p = (CX + 3.55 * math.sin(a0), 0.62, CZ + 3.55 * math.cos(a0))
        q = (CX + 3.55 * math.sin(a1), 0.62, CZ + 3.55 * math.cos(a1))
        mid = ((p[0] + q[0]) / 2, 0.62, (p[2] + q[2]) / 2)
        stone_balustrade(mb, [p, q], post_every=2.8, rail=False, h=0.72, mat='parapet', mat_d='coping_dark', mat_post='coping')
    # 澎湖石 (a rough stone within the pavilion)
    rc = Fr(CX, CZ, 0.0)
    rock(mb, (CX, 0.62 + 0.95, CZ), (0.75, 0.95, 0.65), 'boulder_a', RNG, seg=7, rings=3)
    bf(mb, rc, 0.0, 0.70, -0.9, 0.55, 0.20, 0.22, 'stone_base')
    # 慈恩亭碑文未核原文，不录（inscription-audit §4.2）
    mb.finalize(coll, MATS, loc=(0.0, CY, 0.0))

def build_cien_stairs(coll):
    mb = MB('ZT_Cien_Stairs')
    A = Vector((21.5, 0.0, -15.5)); B = Vector((25.3, CIEN_Y, -24.8))
    dx = B.x - A.x; dz = B.z - A.z; L = math.hypot(dx, dz)
    yaw = math.atan2(dx, dz)
    fr = Fr((A.x + B.x) / 2, (A.z + B.z) / 2, yaw)
    stairs_run(mb, fr, -1.15, 1.15, -L / 2, L / 2, A.y, B.y, 58, 'step_top', 'step_riser')
    for sgn in (-1, 1):
        pts = []
        for k in range(0, 59, 4):
            t = k / 58.0
            pts.append((fr.p(sgn * 1.32, A.y + (B.y - A.y) * t, -L / 2 + L * t)[0], A.y + (B.y - A.y) * t, fr.p(sgn * 1.32, 0, -L / 2 + L * t)[2]))
        stone_balustrade(mb, pts, post_every=4.0, rail=True, h=0.82, mat='parapet', mat_d='coping_dark', mat_post='coping')
    mb.finalize(coll, MATS)

# =====================================================================
# 11. stalls, umbrellas, lamps, misc life
# =====================================================================
def build_stalls(coll):
    mb = MB('ZT_Stalls_Umbrellas')
    def umbrella(x, z, r=1.95, h=2.55, mat='cloth_green', yaw=0.0):
        y = ty(x, z)
        bar(mb, (x, y, z), (x, y + h, z), 0.035, 'metal_dark', sides=5)
        apex = (x, y + h + 0.85, z)
        for i in range(10):
            a0 = 2 * math.pi * i / 10; a1 = 2 * math.pi * (i + 1) / 10
            mb.tri(apex, (x + r * math.cos(a0), y + h, z + r * math.sin(a0)), (x + r * math.cos(a1), y + h, z + r * math.sin(a1)), mat)
        # table + goods
        fr = Fr(x, z, yaw)
        bf(mb, fr, 0.0, y + 0.72, 0.35, 1.05, 0.05, 0.55, 'wood_light')
        for sx in (-0.85, 0.85):
            bf(mb, fr, sx, y + 0.36, 0.35, 0.05, 0.36, 0.45, 'wood_dark')
        for k in range(4):
            bf(mb, fr, -0.7 + 0.45 * k, y + 0.86, 0.25, 0.17, 0.09, 0.22, ('cloth_red' if k % 2 else 'gold_trim'))
    for (x, z, m) in ((8.3, 8.5, 'cloth_green'), (11.2, 6.9, 'cloth_green'), (8.0, 12.4, 'cloth_green'), (12.0, 11.2, 'cloth_blue'), (4.6, 11.8, 'cloth_green')):
        umbrella(x, z, mat=m)

    # stone lamp posts
    for (x, z) in ((-4.2, 8.8), (4.2, 8.8), (-4.2, -6.0), (4.2, -6.0), (-19.2, -2.0), (19.0, -3.5), (8.5, -17.3)):
        y = ty(x, z) if abs(x) > 20 else 0.03
        cyl(mb, x, z, y, y + 0.18, 0.20, 'stone_base', seg=6)
        bar(mb, (x, y + 0.18, z), (x, y + 3.1, z), 0.055, 'metal_dark', sides=6)
        bf(mb, Fr(x, z, 0), 0.0, y + 3.25, 0.0, 0.15, 0.20, 0.15, 'gold_trim')
        bf(mb, Fr(x, z, 0), 0.0, y + 3.50, 0.0, 0.21, 0.04, 0.21, 'metal_dark')
    mb.finalize(coll, MATS)

# =====================================================================
# 12. vegetation + rocks
# =====================================================================
def build_vegetation(coll):
    rng = random.Random(90210)
    mb = MB('ZT_Vegetation_Pines'); nb = NeedleBuilder(); ms = MB('ZT_Vegetation_Shrubs'); mr = MB('ZT_Rocks_Boulders')
    excl = [(-12.5, -12.0, 9.0), (10.0, -10.5, 7.0), (14.8, 3.0, 12.0), (11.5, -20.4, 10.0), (-23.5, -10.5, 9.0), (CIEN_X, CIEN_Z, 6.0)]
    def ok(x, z):
        if abs(x) < 21.5 and -25.0 < z < 16.0: return False
        if abs(x) < 16.0 and z >= 16.0: return False
        if -3.9 < x < 3.9 and (15.5 < z < 32.0): return False
        if -2.9 < x < 2.9 and (-40.0 < z < -23.5): return False
        for (ex, ez, er) in excl:
            if (x - ex) ** 2 + (z - ez) ** 2 < er * er: return False
        # cien stairs corridor
        if abs((x - 21.5) * (-9.3) - (z + 15.5) * 3.8) < 3.2 and -25.5 < z < -14.5: return False
        return True
    placed = 0
    for k in range(100):
        for attempt in range(40):
            x = rng.uniform(-52, 52); z = rng.uniform(-66, 56)
            if not ok(x, z): continue
            y = ty(x, z)
            if y < -14: continue
            h = rng.uniform(4.2, 8.8)
            add_pine(mb, nb, x, y, z, h, rng, light=(rng.random() < 0.25))
            placed += 1; break
    for k in range(120):
        for attempt in range(30):
            x = rng.uniform(-54, 54); z = rng.uniform(-68, 58)
            if not ok(x, z): continue
            y = ty(x, z)
            if y < -16: continue
            add_far_pine(mb, nb, x, y, z, rng.uniform(4.0, 8.0), rng, rng.choice(('needles_dark', 'needles_dark', 'needles_light')))
            placed += 1; break
    for k in range(26):
        for attempt in range(30):
            x = rng.uniform(-50, 50); z = rng.uniform(-60, 56)
            if not ok(x, z): continue
            y = ty(x, z)
            if y < -12: continue
            add_autumn_tree(mb, nb, x, y, z, rng.uniform(2.4, 4.2), rng); break
    # shrubs
    for k in range(150):
        x = rng.uniform(-50, 50); z = rng.uniform(-62, 56)
        if not ok(x, z): continue
        y = ty(x, z)
        if y < -14: continue
        r = rng.uniform(0.5, 1.4)
        blob(ms, (x, y + r * 0.42, z), r, r * 0.55, r, rng.choice(('shrub_green', 'shrub_dark', 'shrub_green')), seg=5, rings=2, jitter=0.25, rng=rng, smooth=True)
    # rocks: crag outcrops around the plaza edges, cien hill and station
    bm = ['boulder_a', 'boulder_b', 'boulder_c']
    rock_spots = [(-22, 12, 2.2), (-17, 19, 1.8), (22.5, 14, 2.0), (20, 19, 1.6), (24, -18, 2.4), (30, -20, 2.6), (31.5, -31, 2.4), (22, -34, 2.0),
                  (-30, -22, 2.4), (-31, 1, 2.2), (-27, 16, 2.0), (15, -30, 2.6), (6, -34, 2.0), (-8, 27, 1.8), (10, 27, 2.0), (20, 30, 2.4), (-21, 28, 2.2),
                  (-36, -30, 2.6), (34, -8, 2.8), (34, 8, 2.2), (-35, 10, 2.5), (0, 43, 2.3), (-16, 43, 2.6), (18, 43, 2.4)]
    for (x, z, sc) in rock_spots:
        y = ty(x, z)
        rock(mr, (x, y + sc * 0.28, z), (sc * rng.uniform(0.8, 1.2), sc * 0.85, sc * rng.uniform(0.75, 1.1)), rng.choice(bm), rng, seg=7, rings=4)
    # extra small scattered stones
    for k in range(60):
        x = rng.uniform(-48, 48); z = rng.uniform(-58, 55)
        if not ok(x, z): continue
        y = ty(x, z); s = rng.uniform(0.35, 0.8)
        rock(mr, (x, y + s * 0.3, z), (s, s * 0.7, s), rng.choice(bm), rng, seg=5, rings=2)
    mb.finalize(coll, MATS); ms.finalize(coll, MATS); mr.finalize(coll, MATS); nb.finalize(coll, MATS, 'ZT_Vegetation_Needles')
    print('[ztm] vegetation pines placed', placed)

# =====================================================================
# main build
# =====================================================================
c_ground = scoll('ZT_Terrain'); c_plaza = scoll('ZT_Plaza'); c_arch = scoll('ZT_Architecture'); c_soft = scoll('ZT_Vegetation')
build_terrain(c_ground); print('[ztm] terrain %.1fs' % (time.time() - T0))
build_backdrop(c_ground)
build_plaza(c_plaza)
build_arch(c_arch)
build_stele(c_arch)
build_caishenmiao(c_arch)
build_chalou(c_arch)
build_redbuilding(c_arch)
build_shops(c_arch)
build_cableway(c_arch)
build_cien(c_arch)
build_cien_stairs(c_arch)
build_stalls(c_arch)
print('[ztm] architecture done %.1fs' % (time.time() - T0))
build_vegetation(c_soft)
print('[ztm] veg done %.1fs' % (time.time() - T0))

# =====================================================================
# 13. world, sun, cameras, render, export
# =====================================================================
def setup_world():
    w = bpy.data.worlds.new('World_Zhongtianmen'); SC.world = w; w.use_nodes = True
    nt = w.node_tree; bg = nt.nodes['Background']
    sky = nt.nodes.new('ShaderNodeTexSky')
    sky.sky_type = 'MULTIPLE_SCATTERING'
    sky.sun_elevation = math.radians(30.0)
    sky.sun_rotation = math.radians(215.0)
    sky.sun_disc = False
    sky.altitude = 843.0
    sky.air_density = 1.0; sky.aerosol_density = 1.3
    nt.links.new(sky.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 0.42
    sd = bpy.data.lights.new('Sun_Zhongtianmen', type='SUN'); sd.energy = 3.6; sd.angle = math.radians(1.6); sd.color = (1.0, 0.93, 0.82)
    so = bpy.data.objects.new('Sun_Zhongtianmen', sd); SC.collection.objects.link(so)
    so.rotation_euler = Vector((0.45, 0.62, -0.62)).to_track_quat('-Z', 'Y').to_euler()

def add_cam(name, pos, tgt, fov):
    cd = bpy.data.cameras.new(name); cd.sensor_width = 36.0; cd.lens = 18.0 / math.tan(math.radians(fov) / 2.0)
    co = bpy.data.objects.new(name, cd); SC.collection.objects.link(co)
    p = (pos[0], -pos[2], pos[1]); t = (tgt[0], -tgt[2], tgt[1])
    co.location = p
    co.rotation_euler = (Vector(t) - Vector(p)).to_track_quat('-Z', 'Y').to_euler()
    return co

setup_world()
SC.render.engine = 'BLENDER_EEVEE'
SC.render.film_transparent = False
SC.view_settings.view_transform = 'AgX'
try: SC.view_settings.look = 'AgX - Medium High Contrast'
except Exception: pass
SC.view_settings.exposure = -0.45
SC.render.image_settings.file_format = 'PNG'
SC.render.image_settings.color_mode = 'RGB'
SC.render.resolution_x = 1280; SC.render.resolution_y = 720
SC.render.resolution_percentage = 100
try: SC.eevee.taa_render_samples = 32
except Exception: pass
try: SC.eevee.use_raytracing = True
except Exception: pass

cams = {
  'hero': ((-14.0, 12.5, 34.0), (1.5, 2.5, -6.0), 55.0),
  'arch_front': ((2.0, 3.1, 10.2), (0.3, 2.5, 0.0), 54.0),
  'plaque': ((1.25, 4.15, 5.05), (0.05, 3.68, 0.1), 33.0),
  'overview': ((-22.0, 23.0, 35.0), (0.0, 2.0, -6.0), 55.0),
  'cien': ((14.5, 12.5, 8.0), (26.0, 11.6, -26.0), 44.0),
  'cableway': ((4.0, 12.5, 13.0), (-26.0, 9.5, -30.0), 52.0),
}
for nm, (p, t, fv) in cams.items(): add_cam('Cam_' + nm, p, t, fv)

def render_view(nm, res=(1280, 720)):
    co = bpy.data.objects.get('Cam_' + nm)
    SC.camera = co
    SC.render.resolution_x, SC.render.resolution_y = res
    SC.render.filepath = os.path.join(HERE, 'renders', 'zhongtianmen_' + nm + '.png')
    bpy.ops.render.render(write_still=True)
    print('[ztm] rendered', nm, '%.1fs' % (time.time() - T0))

# save blend + export GLB first (deliver early), then render
SC.camera = bpy.data.objects['Cam_hero']
os.makedirs(os.path.join(HERE, 'deliverables'), exist_ok=True)
blend_path = os.path.join(HERE, 'scene_zhongtianmen.blend')
bpy.ops.wm.save_as_mainfile(filepath=blend_path)
glb_path = os.path.join(HERE, 'deliverables', 'zhongtianmen.glb')
bpy.ops.export_scene.gltf(filepath=glb_path, export_format='GLB', export_apply=True, export_yup=True, export_cameras=False, export_lights=False)
print('[ztm] exported', glb_path, os.path.getsize(glb_path), 'bytes', '%.1fs' % (time.time() - T0))

for nm in ('hero', 'arch_front', 'plaque', 'cien', 'cableway'):
    render_view(nm)
print('[ztm] DONE %.1fs' % (time.time() - T0))

