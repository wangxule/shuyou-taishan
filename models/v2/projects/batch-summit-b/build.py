# -*- coding: utf-8 -*-
"""batch-summit-b — 五岳独尊 / 玉皇顶·玉皇庙 / 日观峰·拱北石. Blender 5.2 headless build.

Run:  blender -b --factory-startup -P build.py -- <wuyueduzun|yuhuangding|riguanfeng> [--no-render]
Contract axes: +X east, +Y up, +Z south, metres. Blender build coords: x east, z up, y north(=-Z).
GLB exported with export_yup=True -> contract axes exactly.
"""
import bpy, os, sys, math, random, time, json
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from kit import (MB, obox, box, bar, beam, blob, rock, uv_panel, uv_plane, polyline_balustrade,
                 stone_post, hex_lin, add_text_mb, add_text_column)
import build_common as BC
from build_common import (new_coll, build_materials, setup_world_sun, finish, render_cameras,
                          fbm2, vnoise2, smoothstep, make_terrain_object, terrain_grid,
                          gable_roof, hip_roof, hex_roof, NeedleBuilder,
                          add_cross_spray, add_pine, add_far_pine, add_autumn_tree,
                          add_cloud_sea, add_mist_sprite, add_sun_glow)

T0 = time.time()


def log(msg):
    print('[build %.1fs] %s' % (time.time() - T0, msg), flush=True)


# ======================================================================
# generic helpers
# ======================================================================
def add_panel(mb, xc, yc, w, h, z, mat, tilt=0.0):
    """South-facing inscription quad at constant z (u=0 at west / viewer's left)."""
    p0 = (xc - w / 2, yc - h / 2, z)
    p1 = (xc + w / 2, yc - h / 2, z)
    p2 = (xc + w / 2, yc + h / 2, z)
    p3 = (xc - w / 2, yc + h / 2, z)
    if tilt:
        dz = math.tan(tilt) * h / 2
        p0 = (p0[0], p0[1], p0[2] - dz); p1 = (p1[0], p1[1], p1[2] - dz)
        p2 = (p2[0], p2[1], p2[2] + dz); p3 = (p3[0], p3[1], p3[2] + dz)
    uv_panel(mb, p0, p1, p2, p3, mat)


def add_panel_flipped(mb, xc, yc, w, h, z, mat):
    """North-facing inscription quad (viewed from the north looking south; u=0 at east)."""
    p0 = (xc + w / 2, yc - h / 2, z)
    p1 = (xc - w / 2, yc - h / 2, z)
    p2 = (xc - w / 2, yc + h / 2, z)
    p3 = (xc + w / 2, yc + h / 2, z)
    uv_panel(mb, p0, p1, p2, p3, mat)


def boulder_slab(mb, cx, cz, w, d, h, y0, rng, mat='boulder', nseg=22, nring=12, leanx=0.0,
                 leanz=0.0, noise=0.045, expo=3.2, taper=0.42, flat_front=True, flat_sides=0.0, seed=0.0):
    """Tall rounded slab boulder built as a superellipse loft. Returns the front z (south face)."""
    front = cz + d / 2 + leanz * 0.6
    rings = []
    for j in range(nring + 1):
        t = j / nring
        prof = 1.0
        if t > 0.66:
            prof *= 1.0 - taper * ((t - 0.66) / 0.34) ** 1.8
        prof *= 1.0 + 0.05 * (1 - t) ** 2
        rx = w / 2 * prof
        rz = d / 2 * prof
        cxx = cx + leanx * t
        czz = cz + leanz * t
        yy = y0 + h * t
        ring = []
        for k in range(nseg):
            a = 2 * math.pi * k / nseg
            ca, sa = math.cos(a), math.sin(a)
            xs = math.copysign(abs(ca) ** (2.0 / expo), ca)
            zs = math.copysign(abs(sa) ** (2.0 / expo), sa)
            nz = 1.0 + noise * (math.sin(a * 3.1 + j * 1.27 + seed) * 0.55 + math.sin(a * 7.3 - j * 0.8 + seed * 2.1) * 0.35)
            px = cxx + rx * xs * nz
            pz = czz + rz * zs
            if flat_front and zs > 0:
                pz = min(pz, front)
            py = yy + (noise * 0.5 * h) * math.sin(a * 2.3 + j * 0.9 + seed) if 0 < j < nring else yy
            ring.append((px, py, pz))
        rings.append(ring)
    # side quads
    for j in range(nring):
        for k in range(nseg):
            k2 = (k + 1) % nseg
            mb.quad(rings[j][k], rings[j][k2], rings[j + 1][k2], rings[j + 1][k], mat, True)
    # top cap
    top = (cx + leanx, y0 + h + 0.03, cz + leanz)
    for k in range(nseg):
        mb.tri(rings[nring][k], rings[nring][(k + 1) % nseg], top, mat, True)
    # bottom cap (usually buried)
    bot = (cx, y0 - 0.05, cz)
    for k in range(nseg):
        mb.tri(rings[0][(k + 1) % nseg], rings[0][k], bot, mat, True)
    return front


def natural_rock(mb, x, y, z, sx, sy, sz, rng, mat='boulder', seg=10, rings=6):
    """Lumpy boulder, y = centre height."""
    rock(mb, (x, y, z), (sx, sy, sz), mat, rng, seg=seg, rings=rings)


# ======================================================================
# 1. 五岳独尊
# ======================================================================
def terrain_wuyue(X, Z):
    X = np.asarray(X, dtype=np.float64); Z = np.asarray(Z, dtype=np.float64)
    d = np.sqrt(X * X + (Z - 2.0) ** 2)
    core = 1.0 - smoothstep(13.0, 27.0, d)
    drop = -31.0 * smoothstep(13.0, 37.0, d)
    n = fbm2(X, Z, 0.16, 3, 4.2)
    r = fbm2(X, Z, 0.018, 4, 7.0)
    ridge = (1.0 - np.abs(2.0 * r - 1.0)) ** 1.6
    farmask = smoothstep(46.0, 95.0, d) * (1.0 - smoothstep(165.0, 215.0, d))
    h = core * (-0.30 + 0.10 * (n - 0.5)) + drop + farmask * (44.0 * ridge + 6.0 * (fbm2(X, Z, 0.05, 3, 3.3) - 0.5))
    return h


def colors_wuyue(X, Z, Y):
    n = fbm2(X, Z, 0.10, 3, 11.3)
    n2 = fbm2(X, Z, 0.43, 2, 15.0)
    d = np.sqrt(X * X + (Z - 2.0) ** 2)
    rockc = np.array([0.97, 0.94, 0.86])
    vegc = np.array([0.70, 0.83, 0.58])
    vfac = np.clip((n - 0.43) * 2.8, 0, 1) * 0.9
    vfac = np.where(d > 42.0, np.clip(vfac + 0.42, 0, 1), vfac)
    col = rockc[None, None, :] * (1 - vfac[..., None]) + vegc[None, None, :] * vfac[..., None]
    col = col * (0.76 + 0.40 * n2[..., None])
    return np.clip(col, 0, 1)


def build_wuyueduzun():
    sc = bpy.context.scene
    c_ter = new_coll('WY_Terrain')
    c_plat = new_coll('WY_Platform')
    c_rock = new_coll('WY_RockGroup')
    c_ins = new_coll('WY_Inscriptions')
    c_veg = new_coll('WY_Vegetation')
    c_sky = new_coll('WY_Sky')
    rng = random.Random(20261218)

    # ---------------- terrain
    xs = np.concatenate([np.linspace(-220, -46, 14), np.linspace(-45, 45, 76), np.linspace(46, 220, 14)])
    zs = np.concatenate([np.linspace(-220, -40, 14), np.linspace(-39, 55, 80), np.linspace(56, 220, 13)])
    X, Z = terrain_grid(xs, zs)
    Y = terrain_wuyue(X, Z)
    COL = colors_wuyue(X, Z, Y)
    make_terrain_object(c_ter, 'Terrain_Daiding_Summit', X, Z, Y, COL)
    log('terrain')

    # ---------------- clouds / sky
    mb = MB('WY_CloudSea')
    add_cloud_sea(mb, 0, -17.5, -20, 420, 420, rot=0.0, uvscale=(3.0, 3.0))
    add_cloud_sea(mb, 30, -24.0, -20, 620, 620, rot=0.2, uvscale=(3.5, 3.5))
    mb.finalize(c_sky, BC.MATS)
    mb = MB('WY_Mist')
    for (mx, my, mz, mw, mh) in [(-35, -8, -38, 70, 24), (32, -7, -30, 60, 22), (-8, -6, -55, 90, 26), (60, -4, 0, 80, 24), (10, -9, 45, 70, 22)]:
        add_mist_sprite(mb, mx, my, mz, mw, mh, yaw=0.0)
    mb.finalize(c_sky, BC.MATS)
    log('clouds')

    # ---------------- platform & steps
    mb = MB('WY_Paving_Platform')
    box(mb, -10.8, 11.8, -0.55, 0.0, 0.55, 16.9, 'granite')
    # seam lines
    for xx in np.arange(-9.0, 11.0, 2.25):
        box(mb, float(xx) - 0.012, float(xx) + 0.012, -0.002, 0.006, 0.55, 16.9, 'granite_dark')
    for zz in np.arange(2.25, 16.5, 2.25):
        box(mb, -10.8, 11.8, -0.002, 0.006, float(zz) - 0.012, float(zz) + 0.012, 'granite_dark')
    # perimeter curb
    box(mb, -10.8, -10.45, 0.0, 0.30, 0.55, 16.9, 'granite_dark')
    box(mb, 11.45, 11.8, 0.0, 0.30, 0.55, 16.9, 'granite_dark')
    box(mb, -10.8, 11.8, 0.0, 0.30, 16.55, 16.9, 'granite_dark')
    box(mb, -10.8, -2.3, 0.0, 0.30, 0.55, 0.9, 'granite_dark')
    box(mb, 4.1, 11.8, 0.0, 0.30, 0.55, 0.9, 'granite_dark')
    # rock shelf slab
    box(mb, -8.3, 8.5, -0.4, 0.35, -7.8, 0.9, 'boulder')
    # front steps shelf 0.35 -> platform 0
    box(mb, -2.2, 3.9, 0.0, 0.235, 0.9, 1.38, 'granite')
    box(mb, -2.2, 3.9, 0.0, 0.115, 1.38, 1.86, 'granite')
    box(mb, -2.35, -2.2, 0.0, 0.42, 0.9, 1.86, 'granite_dark')
    box(mb, 3.9, 4.05, 0.0, 0.42, 0.9, 1.86, 'granite_dark')
    # low curb fragments along shelf front
    for xc, zc, ww in [(-6.9, 0.9, 2.3), (-4.3, 0.9, 1.9), (5.3, 0.9, 2.4)]:
        box(mb, xc - ww / 2, xc + ww / 2, 0.35, 0.62, zc - 0.16, zc + 0.16, 'granite_dark')
    mb.finalize(c_plat, BC.MATS)
    log('platform')

    # ---------------- rock group
    rg = MB('WY_RockGroup')
    # main 五嶽獨尊 slab
    f0 = boulder_slab(rg, 0.0, -3.25, 2.15, 1.55, 3.32, 0.28, rng, expo=3.4, taper=0.40, seed=1.0)
    # 昂頭天外 slab (viewer right)
    f1 = boulder_slab(rg, 1.30, -3.30, 1.15, 1.35, 3.12, 0.28, rng, expo=3.4, taper=0.45, seed=2.7)
    # left flank slab (仰觀俯察)
    f2 = boulder_slab(rg, -1.42, -3.52, 1.50, 1.45, 2.92, 0.28, rng, expo=3.4, taper=0.48, seed=4.1)
    # right big slab: 登高壯觀天地寬 + 絕頂
    f3 = boulder_slab(rg, 2.98, -4.16, 1.78, 1.72, 3.48, 0.28, rng, expo=3.6, taper=0.42, seed=5.6)
    # right-far boulder
    boulder_slab(rg, 4.40, -4.75, 1.55, 1.55, 2.80, 0.25, rng, expo=3.2, taper=0.55, seed=8.3)
    # background massif
    boulder_slab(rg, 0.55, -5.55, 3.0, 2.4, 4.35, 0.20, rng, expo=3.0, taper=0.55, seed=11.2)
    boulder_slab(rg, -3.25, -5.85, 2.75, 2.2, 3.50, 0.20, rng, expo=3.0, taper=0.58, seed=13.4)
    boulder_slab(rg, 4.95, -6.50, 2.8, 2.4, 3.85, 0.17, rng, expo=3.0, taper=0.55, seed=15.9)
    boulder_slab(rg, -6.25, -4.4, 2.4, 2.3, 2.25, 0.20, rng, expo=3.0, taper=0.58, seed=17.2)
    boulder_slab(rg, -5.9, -6.9, 2.3, 2.0, 3.05, 0.18, rng, expo=3.0, taper=0.60, seed=19.8)
    boulder_slab(rg, 7.3, -4.9, 2.0, 2.0, 2.35, 0.15, rng, expo=3.0, taper=0.60, seed=21.4)
    # scattered boulders at the shelf front / sides
    for (bx, by, bz, sx, sy, sz) in [(-7.2, 0.5, 0.25, 1.0, 0.55, 0.8), (-4.8, 0.52, 0.3, 0.85, 0.5, 0.7),
                                      (5.3, 0.55, 0.3, 0.95, 0.6, 0.75), (7.2, 0.52, 0.2, 1.15, 0.58, 0.85),
                                      (6.4, 0.8, -1.9, 0.85, 0.65, 0.85), (-6.6, 0.8, -1.7, 0.95, 0.68, 0.85),
                                      (-8.6, 0.55, -2.7, 1.15, 0.75, 1.05), (8.7, 0.55, -2.6, 1.05, 0.72, 1.0),
                                      (9.2, 0.4, 1.0, 0.7, 0.45, 0.7), (-9.3, 0.4, 0.7, 0.68, 0.42, 0.66)]:
        natural_rock(rg, bx, by, bz, sx, sy, sz, rng, mat='boulder', seg=9, rings=5)
    # small stones on platform edges
    for (bx, bz, sx, sy, sz) in [(9.8, 8.4, 0.45, 0.32, 0.5), (-9.6, 9.7, 0.55, 0.36, 0.45), (10.7, 14.8, 0.5, 0.32, 0.45)]:
        natural_rock(rg, bx, 0.1, bz, sx, sy, sz, rng, mat='boulder', seg=8, rings=4)
    rg.finalize(c_rock, BC.MATS)
    log('rock group')

    # ---------------- inscriptions
    ins = MB('WY_Inscriptions')
    add_panel(ins, 0.0, 1.88, 0.68, 2.18, f0 + 0.025, 'wuyue')
    add_panel(ins, 1.245, 1.99, 0.31, 0.94, f1 + 0.022, 'angtou')
    add_panel(ins, -1.46, 2.05, 0.35, 0.92, f2 + 0.022, 'stele_yangquan')
    add_panel(ins, 2.72, 2.02, 0.42, 2.20, f3 + 0.025, 'stele_denggao')
    add_panel(ins, 3.25, 2.10, 0.27, 0.62, f3 + 0.025, 'stele_jueding')
    ins.finalize(c_ins, BC.MATS)
    log('inscriptions')

    # ---------------- vegetation
    tr = MB('WY_Pine_Trunks')
    nb = NeedleBuilder()
    def ty(x, z):
        return float(terrain_wuyue(np.array([x]), np.array([z]))[0])
    pines = [(-11.2, 3.6, 5.6), (-12.4, -2.2, 6.9), (12.6, 3.0, 5.8), (12.9, -3.2, 6.5),
             (6.8, 2.9, 4.4), (-7.6, 2.7, 4.2), (-13.2, 8.8, 7.2), (13.2, 9.8, 6.4),
             (3.2, -9.2, 5.2), (-2.4, -9.6, 5.8), (8.0, -8.4, 4.8), (-9.6, -8.2, 5.4)]
    for (px, pz, ph) in pines:
        add_pine(tr, nb, px, ty(px, pz) - 0.15, pz, ph, rng, light=(rng.random() < 0.3))
    # small windswept pine on the rock shelf left
    add_pine(tr, nb, -6.95, 0.28, -2.15, 4.0, rng, light=True)
    # far pines on the slopes
    for k in range(24):
        ang = rng.uniform(0, 2 * math.pi); rr = rng.uniform(18, 50)
        px = math.cos(ang) * rr; pz = 2 + math.sin(ang) * rr
        add_far_pine(tr, nb, px, ty(px, pz) - 0.1, pz, rng.uniform(4.5, 8.0), rng,
                     rng.choice(('needles_dark', 'needles_dark', 'needles_light')))
    tr.finalize(c_veg, BC.MATS)
    nb.finalize(c_veg, BC.MATS, name='WY_Pine_Needles')
    sh = MB('WY_Shrubs')
    for k in range(28):
        ang = rng.uniform(0, 2 * math.pi); rr = rng.uniform(11.5, 26)
        px = math.cos(ang) * rr; pz = 2 + math.sin(ang) * rr
        r = rng.uniform(0.45, 1.05)
        blob(sh, (px, ty(px, pz) + r * 0.45, pz), r, r * 0.55, r, rng.choice(('cliff', 'cliff', 'boulder')), seg=5, rings=2, jitter=0.25, rng=rng, smooth=True)
    for (px, pz, r) in [(-9.0, 1.9, 0.55), (-9.7, 0.2, 0.6), (10.3, 1.5, 0.55), (10.9, 0.6, 0.5), (8.9, 0.2, 0.45), (8.0, -2.0, 0.5), (-7.8, -2.6, 0.5)]:
        blob(sh, (px, 0.35 + r * 0.4, pz), r, r * 0.6, r, 'cliff', seg=5, rings=2, jitter=0.25, rng=rng, smooth=True)
    sh.finalize(c_veg, BC.MATS)
    aut = MB('WY_Autumn')
    nb2 = NeedleBuilder()
    for (px, pz, ph) in [(-10.6, -5.5, 3.0), (10.8, -5.6, 2.8), (-11.5, 6.8, 2.6)]:
        add_autumn_tree(tr, nb2, px, ty(px, pz) - 0.1, pz, ph, rng)
    nb2.finalize(c_veg, BC.MATS, name='WY_Autumn_Needles')
    log('vegetation')

    # ---------------- cameras
    cams = [
        {'id': 'hero', 'name': '五岳独尊 · 正面人视', 'position': [4.2, 2.0, 8.6], 'target': [0.1, 2.0, -2.6], 'fov': 50},
        {'id': 'detail', 'name': '五嶽獨尊 · 题刻近景', 'position': [0.35, 1.92, 1.15], 'target': [0.0, 1.86, -2.8], 'fov': 32},
        {'id': 'group', 'name': '景观石群 · 东南侧', 'position': [8.6, 3.4, 5.6], 'target': [0.4, 1.8, -2.6], 'fov': 46},
        {'id': 'clouds', 'name': '岱顶云海 · 东南远眺', 'position': [8.4, 2.4, 5.0], 'target': [42.0, 0.7, 26.0], 'fov': 56},
        {'id': 'aerial', 'name': '岱顶岩群 · 俯瞰', 'position': [14.0, 13.5, 17.5], 'target': [0.0, 1.2, -2.0], 'fov': 42},
    ]
    return cams



# ======================================================================
# 2. 玉皇顶 / 玉皇庙
# ======================================================================
def terrain_yhd(X, Z):
    X = np.asarray(X, dtype=np.float64); Z = np.asarray(Z, dtype=np.float64)
    dx = np.maximum(np.abs(X) - 15.5, 0.0)
    dz = np.maximum(np.maximum(-12.5 - Z, Z - 29.0), 0.0)
    d = np.sqrt(dx * dx + dz * dz)
    d2 = np.maximum(np.sqrt((X + 19.0) ** 2 + (Z + 17.0) ** 2) - 6.5, 0.0)
    d3 = np.maximum(np.sqrt((X - 18.0) ** 2 + (Z - 17.0) ** 2) - 5.0, 0.0)
    dd = np.minimum(np.minimum(d, d2), d3)
    core = 1.0 - smoothstep(0.0, 15.0, dd)
    drop = -29.0 * smoothstep(0.0, 24.0, dd)
    n = fbm2(X, Z, 0.16, 3, 5.2)
    r = fbm2(X, Z, 0.018, 4, 8.4)
    ridge = (1.0 - np.abs(2.0 * r - 1.0)) ** 1.6
    dist = np.sqrt(X * X + (Z - 8.0) ** 2)
    farmask = smoothstep(55.0, 105.0, dist) * (1.0 - smoothstep(170.0, 220.0, dist))
    h = core * (-0.32 + 0.10 * (n - 0.5)) + drop + farmask * (46.0 * ridge + 6.0 * (fbm2(X, Z, 0.05, 3, 4.3) - 0.5))
    return h


def colors_yhd(X, Z, Y):
    n = fbm2(X, Z, 0.10, 3, 12.3)
    n2 = fbm2(X, Z, 0.43, 2, 16.0)
    d = np.sqrt(X * X + (Z - 8.0) ** 2)
    rockc = np.array([0.97, 0.94, 0.86])
    vegc = np.array([0.68, 0.82, 0.56])
    vfac = np.clip((n - 0.42) * 2.8, 0, 1) * 0.9
    vfac = np.where(d > 42.0, np.clip(vfac + 0.42, 0, 1), vfac)
    col = rockc[None, None, :] * (1 - vfac[..., None]) + vegc[None, None, :] * vfac[..., None]
    col = col * (0.77 + 0.40 * n2[..., None])
    return np.clip(col, 0, 1)


def rbox(mb, cx, cz, yaw, lx0, lx1, y0, y1, lz0, lz1, mat):
    ca, sa = math.cos(yaw), math.sin(yaw)
    lcx = (lx0 + lx1) / 2; lcz = (lz0 + lz1) / 2
    c = (cx + lcx * ca + lcz * sa, (y0 + y1) / 2, cz - lcx * sa + lcz * ca)
    ux = (ca, 0.0, -sa); uy = (0.0, 1.0, 0.0); uz = (sa, 0.0, ca)
    obox(mb, c, ux, uy, uz, (lx1 - lx0) / 2, (y1 - y0) / 2, (lz1 - lz0) / 2, mat)


def rp(cx, cz, yaw, lx, ly, lz):
    ca, sa = math.cos(yaw), math.sin(yaw)
    return (cx + lx * ca + lz * sa, ly, cz - lx * sa + lz * ca)


def lattice_flat(mb, xc, yc, w, h, z, nv=4, nh=3, frame='wood', dk='dark', fdepth=0.06):
    """South-facing lattice window / door grid on a wall at z."""
    box(mb, xc - w / 2, xc + w / 2, yc - h / 2, yc + h / 2, z - 0.02, z + 0.012, dk)
    ft = 0.09
    box(mb, xc - w / 2 - ft, xc + w / 2 + ft, yc + h / 2, yc + h / 2 + ft, z, z + fdepth, frame)
    box(mb, xc - w / 2 - ft, xc + w / 2 + ft, yc - h / 2 - ft, yc - h / 2, z, z + fdepth, frame)
    box(mb, xc - w / 2 - ft, xc - w / 2, yc - h / 2, yc + h / 2, z, z + fdepth, frame)
    box(mb, xc + w / 2, xc + w / 2 + ft, yc - h / 2, yc + h / 2, z, z + fdepth, frame)
    for i in range(1, nv + 1):
        xx = xc - w / 2 + i * w / (nv + 1)
        box(mb, xx - 0.022, xx + 0.022, yc - h / 2, yc + h / 2, z + 0.012, z + fdepth * 0.8, frame)
    for j in range(1, nh + 1):
        yy = yc - h / 2 + j * h / (nh + 1)
        box(mb, xc - w / 2, xc + w / 2, yy - 0.022, yy + 0.022, z + 0.012, z + fdepth * 0.8, frame)


def arch_face(mb, z, x0, x1, y0, ytop, acx, acy, ar, mat, n=14):
    """Wall face in the x/y plane at z with a semicircular arched opening."""
    lx = acx - ar; rx = acx + ar
    if lx > x0 + 0.01:
        mb.quad((x0, y0, z), (lx, y0, z), (lx, ytop, z), (x0, ytop, z), mat)
    if x1 > rx + 0.01:
        mb.quad((rx, y0, z), (x1, y0, z), (x1, ytop, z), (rx, ytop, z), mat)
    for i in range(n):
        a0 = math.pi - math.pi * i / n; a1 = math.pi - math.pi * (i + 1) / n
        xa = acx + ar * math.cos(a0); ya = acy + ar * math.sin(a0)
        xb = acx + ar * math.cos(a1); yb = acy + ar * math.sin(a1)
        mb.quad((xa, ya, z), (xb, yb, z), (xb, ytop, z), (xa, ytop, z), mat)


def arch_tunnel(mb, z0, z1, acx, acy, ar, y0=0.0, mat='granite_dark', n=14):
    """Inner reveal + vault of the arched gate opening."""
    mb.quad((acx - ar, y0, z0), (acx - ar, y0, z1), (acx - ar, acy, z1), (acx - ar, acy, z0), mat)
    mb.quad((acx + ar, y0, z0), (acx + ar, acy, z0), (acx + ar, acy, z1), (acx + ar, y0, z1), mat)
    for i in range(n):
        a0 = math.pi - math.pi * i / n; a1 = math.pi - math.pi * (i + 1) / n
        xa = acx + ar * math.cos(a0); ya = acy + ar * math.sin(a0)
        xb = acx + ar * math.cos(a1); yb = acy + ar * math.sin(a1)
        mb.quad((xa, ya, z0), (xb, yb, z0), (xb, yb, z1), (xa, ya, z1), mat)


def arch_ring(mb, z, acx, acy, ar, mat='granite', n=11, ring=0.22, depth=0.06):
    for i in range(n):
        a = math.pi * (i + 0.5) / n
        c = (acx + (ar + ring / 2) * math.cos(a), acy + (ar + ring / 2) * math.sin(a), z)
        ux = (math.cos(a), math.sin(a), 0.0)
        uy = (-math.sin(a), math.cos(a), 0.0)
        uz = (0.0, 0.0, 1.0)
        obox(mb, c, ux, uy, uz, ring / 2, (math.pi * (ar + ring / 2) / n) * 0.92, depth, mat)


def stele_at(mb, x, z, w, h, thick, facemat, y0=0.0, cap=True, base=True, roofcap=False):
    """Standing stele facing south with a textured front face."""
    if base:
        box(mb, x - w / 2 - 0.22, x + w / 2 + 0.22, y0, y0 + 0.22, z - thick / 2 - 0.18, z + thick / 2 + 0.18, 'granite_dark')
        box(mb, x - w / 2 - 0.12, x + w / 2 + 0.12, y0 + 0.22, y0 + 0.30, z - thick / 2 - 0.10, z + thick / 2 + 0.10, 'granite')
        yb = y0 + 0.30
    else:
        yb = y0
    box(mb, x - w / 2, x + w / 2, yb, yb + h, z - thick / 2, z + thick / 2, 'granite')
    if cap:
        box(mb, x - w / 2 - 0.06, x + w / 2 + 0.06, yb + h, yb + h + 0.10, z - thick / 2 - 0.06, z + thick / 2 + 0.06, 'granite_dark')
    if roofcap:
        gable_roof(mb, x, z, w + 0.18, thick + 0.22, yb + h + 0.08, yb + h + 0.42, overhang_end=0.14, overhang_side=0.12,
                   surface='roof_dark', rib='roof', ridge_mat='metal', tile_step=0.16, tile_ends=False, chiwen=False)
    add_panel(mb, x, yb + h / 2, w * 0.94, h * 0.94, z + thick / 2 + 0.012, facemat)
    return yb + h


def build_yuhuangding():
    sc = bpy.context.scene
    c_ter = new_coll('YHD_Terrain')
    c_plat = new_coll('YHD_Platform')
    c_temple = new_coll('YHD_Temple')
    c_fore = new_coll('YHD_Forecourt')
    c_ins = new_coll('YHD_Inscriptions')
    c_veg = new_coll('YHD_Vegetation')
    c_sky = new_coll('YHD_Sky')
    rng = random.Random(20261218)

    # ---------------- terrain
    xs = np.concatenate([np.linspace(-220, -56, 14), np.linspace(-55, 55, 86), np.linspace(56, 220, 14)])
    zs = np.concatenate([np.linspace(-220, -52, 14), np.linspace(-51, 62, 90), np.linspace(63, 220, 13)])
    X, Z = terrain_grid(xs, zs)
    Y = terrain_yhd(X, Z)
    COL = colors_yhd(X, Z, Y)
    make_terrain_object(c_ter, 'Terrain_Tianzhu_Peak', X, Z, Y, COL)
    log('terrain')

    mb = MB('YHD_CloudSea')
    add_cloud_sea(mb, 0, -17.0, -25, 420, 420, rot=0.0, uvscale=(3.0, 3.0))
    add_cloud_sea(mb, 20, -23.5, -25, 640, 640, rot=0.15, uvscale=(3.5, 3.5))
    mb.finalize(c_sky, BC.MATS)
    mb = MB('YHD_Mist')
    for (mx, my, mz, mw, mh) in [(-45, -7, -45, 80, 26), (40, -6, -35, 70, 24), (0, -5, -60, 95, 26), (66, -4, 5, 85, 24), (0, -8, 50, 80, 24)]:
        add_mist_sprite(mb, mx, my, mz, mw, mh, yaw=0.0)
    mb.finalize(c_sky, BC.MATS)
    log('clouds')

    # ---------------- main stone terrace + forecourt + retaining walls + stairs
    pl = MB('YHD_Terrace_Platform')
    # temple terrace (top y=0): x -15.2..15.2, z -12.2..12.0
    box(pl, -15.2, 15.2, -0.6, 0.0, -12.2, 12.0, 'granite')
    # slab seam hints on courtyard
    for xx in np.arange(-12.0, 12.1, 3.0):
        box(pl, float(xx) - 0.015, float(xx) + 0.015, -0.003, 0.006, -2.0, 10.2, 'granite_dark')
    for zz in np.arange(-0.0, 10.1, 3.0):
        box(pl, -14.0, 14.0, -0.003, 0.006, float(zz) - 0.015, float(zz) + 0.015, 'granite_dark')
    # forecourt slab (top y=0): x -11.2..15.6, z 12.0..19.2
    box(pl, -11.2, 15.6, -0.6, 0.0, 12.0, 19.2, 'granite')
    for xx in np.arange(-8.0, 15.0, 3.0):
        box(pl, float(xx), float(xx) + 0.03, -0.003, 0.006, 12.0, 19.2, 'granite_dark')
    # retaining wall around forecourt (south edge, west/east) down to lower plaza / terrain
    # south face from y 0 to -3.4 at z=19.2; slight batter
    box(pl, -11.2, -2.3, -3.4, 0.02, 19.2, 19.6, 'granite_dark')
    box(pl, 2.3, 15.6, -3.4, 0.02, 19.2, 19.6, 'granite_dark')
    box(pl, 15.2, 15.6, -3.4, 0.02, 12.0, 19.6, 'granite_dark')
    box(pl, -11.6, -11.2, -3.4, 0.02, 12.0, 19.6, 'granite_dark')
    # parapet on forecourt edge (stone rail): along south edge except centre stair gap
    polyline_balustrade(pl, [(-11.2, 18.9), (-2.35, 18.9)], 0.0, height=0.9, post_every=1.9, mat='granite', postmat='granite_dark')
    polyline_balustrade(pl, [(2.35, 18.9), (15.6, 18.9)], 0.0, height=0.9, post_every=1.9, mat='granite', postmat='granite_dark')
    polyline_balustrade(pl, [(15.35, 18.9), (15.35, 12.0)], 0.0, height=0.9, post_every=1.9, mat='granite', postmat='granite_dark')
    # stairs forecourt y=0 -> lower plaza y=-3.4, z 19.2..28.0, width 4.6
    nstep = 19; rise = 3.4 / nstep; run = (28.0 - 19.2) / nstep
    for i in range(nstep):
        yy = 0.0 - rise * (i + 1)
        z0 = 19.2 + run * i; z1 = z0 + run
        box(pl, -2.3, 2.3, yy, yy + rise + 0.02, z0, z1, 'granite' if i % 2 == 0 else 'granite_dark')
    # stair cheek walls
    for sx in (-1, 1):
        xa = sx * 2.3; xb = sx * 2.75
        for i in range(nstep):
            yy = -rise * (i + 1) + 0.45
            z0 = 19.2 + run * i; z1 = z0 + run + 0.01
            box(pl, min(xa, xb), max(xa, xb), yy, yy + 0.55, z0, z1, 'granite_dark')
    # lower plaza at y=-3.4: z 28.0..38.0 x -9..9
    box(pl, -9.0, 9.0, -4.0, -3.4, 28.0, 38.0, 'granite')
    for xx in np.arange(-6.0, 8.0, 3.0):
        box(pl, float(xx) - 0.015, float(xx) + 0.015, -3.403, -3.394, 28.0, 38.0, 'granite_dark')
    # lower plaza edge walls
    box(pl, -9.0, -8.6, -6.5, -3.4, 28.0, 38.0, 'granite_dark')
    box(pl, 8.6, 9.0, -6.5, -3.4, 28.0, 38.0, 'granite_dark')
    box(pl, -9.0, 9.0, -6.5, -3.4, 37.6, 38.0, 'granite_dark')
    polyline_balustrade(pl, [(-9.0, 37.7), (-1.6, 37.7)], -3.4, height=0.9, post_every=1.9, mat='granite', postmat='granite_dark')
    polyline_balustrade(pl, [(1.6, 37.7), (9.0, 37.7)], -3.4, height=0.9, post_every=1.9, mat='granite', postmat='granite_dark')
    # second stair lower z 38..43 down to y=-5.3
    for i in range(10):
        yy = -3.4 - 0.19 * (i + 1)
        box(pl, -1.7, 1.7, yy, yy + 0.2, 38.0 + i * 0.5, 38.5 + i * 0.5, 'granite')
    pl.finalize(c_plat, BC.MATS)
    log('platform')

    # ---------------- compound walls
    wl = MB('YHD_Compound_Walls')
    def wall(mb, x0, x1, z0, z1, y0=0.0, y1=2.85):
        box(mb, x0, x1, y0, y0 + 0.55, z0 - 0.02, z1 + 0.02, 'granite_dark')
        box(mb, x0, x1, y0 + 0.55, y1, z0, z1, 'red_wall')
        if x1 - x0 > z1 - z0:  # wall along x
            box(mb, x0 - 0.08, x1 + 0.08, y1, y1 + 0.14, z0 - 0.14, z1 + 0.14, 'roof_dark')
            bar(mb, ((x0 + x1) / 2 - (x1 - x0) / 2 + 0.05, y1 + 0.19, (z0 + z1) / 2), ((x0 + x1) / 2 + (x1 - x0) / 2 - 0.05, y1 + 0.19, (z0 + z1) / 2), 0.07, 'metal', sides=4)
        else:
            box(mb, x0 - 0.14, x1 + 0.14, y1, y1 + 0.14, z0 - 0.08, z1 + 0.08, 'roof_dark')
            bar(mb, ((x0 + x1) / 2, y1 + 0.19, (z0 + z1) / 2 - (z1 - z0) / 2 + 0.05), ((x0 + x1) / 2, y1 + 0.19, (z0 + z1) / 2 + (z1 - z0) / 2 - 0.05), 0.07, 'metal', sides=4)
    wall(wl, -14.2, -1.82, 11.25, 11.75)
    wall(wl, 1.82, 14.2, 11.25, 11.75)
    wall(wl, -14.2, -13.75, -11.5, 11.75)
    wall(wl, 13.75, 14.2, -11.5, 11.75)
    wall(wl, -14.2, 14.2, -11.75, -11.3)
    wl.finalize(c_temple, BC.MATS)
    log('compound walls')

    # ---------------- gate 山门 (x=0, z=11.5): 3.57w x 2.5d x 4.45h, arched opening 1.48w x 2.38h
    gt = MB('YHD_Gate_Shanmen')
    acx = 0.0; acy = 1.64; ar = 0.74; ytop = 2.95; gz0 = 10.25; gz1 = 12.75
    # piers
    for sgn in (-1, 1):
        xa = sgn * 1.785; xb = sgn * ar
        box(gt, min(xa, xb), max(xa, xb), 0.0, 0.65, gz0, gz1, 'granite_dark')
        box(gt, min(xa, xb), max(xa, xb), 0.65, ytop, gz0, gz1, 'red_wall')
        # subtle quoin stones at 4-course spacing (pier edges only, not full belts)
        for yy in (0.65, 1.42, 2.19):
            if xa < xb:
                box(gt, xa - 0.012, xa + 0.17, float(yy), float(yy) + 0.16, gz0 - 0.015, gz1 + 0.015, 'granite_dark')
            else:
                box(gt, xb - 0.17, xb + 0.012, float(yy), float(yy) + 0.16, gz0 - 0.015, gz1 + 0.015, 'granite_dark')
    # arch faces front/back
    arch_face(gt, gz1, -ar, ar, 0.0, ytop, acx, acy, ar, 'red_wall')
    arch_face(gt, gz0, -ar, ar, 0.0, ytop, acx, acy, ar, 'red_wall')
    arch_tunnel(gt, gz0, gz1, acx, acy, ar, 0.0, 'granite_dark')
    arch_ring(gt, gz1 + 0.02, acx, acy, ar, 'granite', 11, 0.22, 0.07)
    arch_ring(gt, gz0 - 0.02, acx, acy, ar, 'granite', 11, 0.22, 0.07)
    box(gt, -ar, ar, -0.04, 0.03, gz0 - 0.05, gz1 + 0.05, 'granite')
    # threshold stone
    box(gt, -ar - 0.06, ar + 0.06, 0.0, 0.12, gz1 - 0.12, gz1 + 0.22, 'granite_dark')
    # top beam / 额枋
    box(gt, -1.95, 1.95, 2.95, 3.10, gz0 - 0.22, gz1 + 0.22, 'wood')
    box(gt, -1.98, 1.98, 3.10, 3.24, gz0 - 0.30, gz1 + 0.30, 'red_wall')
    # simplified dougong blocks
    for xx in (-1.55, -0.78, 0.0, 0.78, 1.55):
        box(gt, xx - 0.17, xx + 0.17, 3.24, 3.34, gz0 - 0.12, gz1 + 0.12, 'wood')
        box(gt, xx - 0.23, xx + 0.23, 3.34, 3.44, gz0 - 0.2, gz1 + 0.2, 'red_wall')
    hip_roof(gt, 0.0, 11.5, 3.57, 2.5, 3.44, 4.45, overhang=0.46, ridge_frac=0.42, tile_step=0.30, tile_ends=True, chiwen=True)
    # plaques: front 敕修玉皇頂 (right-to-left), back 泰山極頂
    add_panel(gt, 0.0, 2.80, 1.45, 0.34, gz1 + 0.035, 'plaque_chixiu')
    add_panel_flipped(gt, 0.0, 2.80, 1.22, 0.31, gz0 - 0.035, 'plaque_taishanjiding')
    # wooden door leaves folded open inside the passage
    for sgn in (-1, 1):
        xo = sgn * (ar - 0.05)
        obox(gt, (xo - sgn * 0.06, 1.3, gz0 + 0.35), (1, 0, 0), (0, 1, 0), (0, 0, 1), 0.055, 1.28, 0.36, 'wood')
    gt.finalize(c_temple, BC.MATS)
    log('gate')

    # ---------------- main hall 玉皇殿: 3 bays 10 x 8 x 6.1, 硬山, front porch
    hm = MB('YHD_Yuhuang_Hall')
    # platform
    box(hm, -6.3, 6.3, 0.0, 0.55, -11.45, -2.55, 'granite_dark')
    box(hm, -6.15, 6.15, 0.55, 0.62, -11.3, -2.7, 'granite')
    # steps
    for i in range(3):
        yy = 0.55 - i * 0.183; z0 = -2.55 + i * 0.42; z1 = z0 + 0.42
        box(hm, -1.9, 1.9, 0.0, yy, z0, z1, 'granite')
    for sx in (-1, 1):
        box(hm, sx * 1.9, sx * 2.25, 0.0, 0.68, -2.55, -1.3, 'granite_dark')
    # building walls: footprint x -5..5, z -11..-4.25 front wall, porch z -4.25..-3.1
    box(hm, -5.0, 5.0, 0.62, 4.0, -11.0, -10.65, 'red_wall')
    box(hm, -5.0, -1.55, 0.62, 4.0, -4.6, -4.25, 'red_wall')
    box(hm, 1.55, 5.0, 0.62, 4.0, -4.6, -4.25, 'red_wall')
    box(hm, -1.55, 1.55, 3.25, 4.0, -4.6, -4.25, 'red_wall')
    box(hm, -4.65, 4.65, 0.5, 0.62, -10.65, -4.25, 'granite_dark')
    box(hm, -5.0, -4.65, 0.62, 4.0, -10.65, -4.6, 'red_wall')
    box(hm, 4.65, 5.0, 0.62, 4.0, -10.65, -4.6, 'red_wall')
    # stone plinth band
    box(hm, -5.06, 5.06, 0.62, 1.12, -11.06, -4.2, 'granite_dark')
    # front door opening: cut by building left/right side wall parts and lintel
    # front wall is currently full width; overlay dark doorway and lattice door
    # remove solid by alternating: instead build as dark doorway panel over (reads as opening)
    # frame: centre doorway x -1.55..1.55, y 0.62..3.25 is open (shows the interior)
    box(hm, -1.55, -1.30, 0.62, 3.25, -4.34, -4.18, 'wood')
    box(hm, 1.30, 1.55, 0.62, 3.25, -4.34, -4.18, 'wood')
    # transom lattice above the open door
    lattice_flat(hm, 0.0, 2.93, 2.6, 0.44, -4.26, nv=7, nh=0, fdepth=0.04)
    # open door leaves folded against the porch walls
    for sx in (-1, 1):
        box(hm, sx * 1.52, sx * 1.60, 0.66, 3.1, -4.2, -3.05, 'wood')
        box(hm, sx * 1.48, sx * 1.64, 2.2, 2.32, -4.24, -3.02, 'wood')
    # side bay windows
    for sx in (-1, 1):
        lattice_flat(hm, sx * 3.2, 2.15, 1.5, 1.35, -4.25, nv=4, nh=2, fdepth=0.05)
    # porch columns
    for xx in (-4.7, -1.62, 1.62, 4.7):
        box(hm, xx - 0.27, xx + 0.27, 0.62, 0.94, -3.75, -3.21, 'granite_dark')
        bar(hm, (xx, 0.9, -3.45), (xx, 4.0, -3.45), 0.17, 'wood', sides=10)
    # porch beams
    beam(hm, (-5.0, 3.82, -3.45), (5.0, 3.82, -3.45), 0.24, 0.36, 'wood')
    beam(hm, (-5.0, 3.42, -3.9), (5.0, 3.42, -3.9), 0.16, 0.24, 'wood')
    # dougong blocks along eave front
    for xx in (-4.4, -3.3, -2.2, -1.1, 0.0, 1.1, 2.2, 3.3, 4.4):
        box(hm, xx - 0.16, xx + 0.16, 3.98, 4.13, -3.62, -3.28, 'wood')
        box(hm, xx - 0.24, xx + 0.24, 4.13, 4.24, -3.7, -3.2, 'red_wall')
    # gable roof: w=10, d=8, centre z=-7.0
    gable_roof(hm, 0.0, -7.0, 10.0, 8.0, 4.0, 6.1, overhang_end=0.08, overhang_side=0.68, gable_mat='red_wall', tile_step=0.37, tile_ends=True, chiwen=True)
    # plaque 柴望遺風 over door
    add_panel(hm, 0.0, 3.66, 2.05, 0.5, -4.14, 'plaque_chaiwang')
    # interior: statue + pedestal (seen through open door)
    box(hm, -1.35, 1.35, 0.62, 1.24, -7.75, -6.55, 'granite_dark')
    box(hm, -1.15, 1.15, 1.24, 1.42, -7.55, -6.75, 'bronze_dark')
    blob(hm, (0.0, 2.18, -7.15), 0.62, 0.82, 0.42, 'bronze_glow', seg=12, rings=5, smooth=True)
    blob(hm, (0.0, 2.98, -7.1), 0.31, 0.36, 0.30, 'bronze_glow', seg=10, rings=4, smooth=True)
    blob(hm, (0.0, 3.28, -7.1), 0.28, 0.13, 0.27, 'gold_glow', seg=10, rings=3, smooth=True)
    blob(hm, (0.0, 3.42, -7.1), 0.12, 0.14, 0.12, 'gold_glow', seg=8, rings=2, smooth=True)
    for sx in (-1, 1):
        blob(hm, (sx * 0.52, 2.05, -6.98), 0.17, 0.5, 0.18, 'bronze_glow', seg=8, rings=3, smooth=True)
        blob(hm, (sx * 0.52, 2.5, -6.98), 0.12, 0.13, 0.12, 'bronze_glow', seg=8, rings=2, smooth=True)
    # warm halo glow behind statue (soft billboard)
    uv_plane(hm, (0.0, 3.0, -8.28), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), 2.4, 2.4, 'sun_glow')
    hm.finalize(c_temple, BC.MATS)
    log('main hall')

    # ---------------- east/west pavilions 迎旭亭 / 望河亭 (angle inward, 3 bays 8.27 x 6.8 x ~5.8)
    pv = MB('YHD_Pavilions')
    def pavilion(cx, cz, yaw, w=8.27, d=6.8, floor=0.36, wall_top=3.0, ridge=5.8):
        rbox(pv, cx, cz, yaw, -w / 2 - 0.85, w / 2 + 0.85, 0.0, floor, -d / 2 - 0.85, d / 2 + 0.85, 'granite_dark')
        rbox(pv, cx, cz, yaw, -w / 2 - 0.04, w / 2 + 0.04, floor, floor + 0.42, -d / 2 - 0.04, d / 2 + 0.04, 'granite')
        rbox(pv, cx, cz, yaw, -w / 2, w / 2, floor + 0.42, wall_top, -d / 2, d / 2, 'red_wall')
        # front facade details (local +z is front)
        zf = d / 2
        # door
        rbox(pv, cx, cz, yaw, -0.95, 0.95, floor + 0.02, floor + 2.25, zf, zf + 0.03, 'dark')
        rbox(pv, cx, cz, yaw, -1.15, -0.95, floor, floor + 2.45, zf, zf + 0.08, 'wood')
        rbox(pv, cx, cz, yaw, 0.95, 1.15, floor, floor + 2.45, zf, zf + 0.08, 'wood')
        rbox(pv, cx, cz, yaw, -1.15, 1.15, floor + 2.25, floor + 2.45, zf, zf + 0.08, 'wood')
        for k in range(1, 3):
            lx = -0.95 + k * 1.9 / 3
            rbox(pv, cx, cz, yaw, lx - 0.025, lx + 0.025, floor + 0.05, floor + 2.25, zf + 0.03, zf + 0.07, 'wood')
        for k in (1, 2, 3):
            ly = floor + 0.05 + k * 2.2 / 4
            rbox(pv, cx, cz, yaw, -0.95, 0.95, ly - 0.025, ly + 0.025, zf + 0.03, zf + 0.07, 'wood')
        # windows either side
        for sx in (-1, 1):
            wc = sx * 2.7
            rbox(pv, cx, cz, yaw, wc - 0.62, wc + 0.62, floor + 0.85, floor + 2.15, zf, zf + 0.03, 'dark')
            for k in (1, 2, 3):
                lx = wc - 0.62 + k * 1.24 / 4
                rbox(pv, cx, cz, yaw, lx - 0.025, lx + 0.025, floor + 0.85, floor + 2.15, zf + 0.03, zf + 0.07, 'wood')
            rbox(pv, cx, cz, yaw, wc - 0.68, wc + 0.68, floor + 1.48, floor + 1.54, zf + 0.03, zf + 0.07, 'wood')
        # porch columns + beam
        for lx in (-w / 2 + 0.42, -w / 6, w / 6, w / 2 - 0.42):
            p0 = rp(cx, cz, yaw, lx, floor, zf + 0.42); p1 = rp(cx, cz, yaw, lx, wall_top, zf + 0.42)
            bar(pv, p0, p1, 0.14, 'wood', sides=8)
            rbox(pv, cx, cz, yaw, lx - 0.22, lx + 0.22, floor, floor + 0.25, zf + 0.2, zf + 0.64, 'granite_dark')
        beam(pv, rp(cx, cz, yaw, -w / 2, wall_top - 0.16, zf + 0.42), rp(cx, cz, yaw, w / 2, wall_top - 0.16, zf + 0.42), 0.22, 0.3, 'wood')
        gable_roof(pv, cx, cz, w, d, wall_top, ridge, yaw=yaw, overhang_end=0.62, overhang_side=0.66, gable_mat='red_wall', tile_step=0.36, tile_ends=True, chiwen=True)
    pavilion(8.85, -1.55, math.radians(-30))
    pavilion(-8.85, -1.55, math.radians(30))
    pv.finalize(c_temple, BC.MATS)
    log('pavilions')

    # ---------------- side quarters 东禅房 / 西禅房
    cq = MB('YHD_SideQuarters')
    def quarter(x0, x1, z0, z1, eave, ridge, tile_step=0.35):
        cx = (x0 + x1) / 2; cz = (z0 + z1) / 2; w = x1 - x0; d = z1 - z0
        box(cq, x0 - 0.12, x1 + 0.12, 0.0, 0.35, z0 - 0.12, z1 + 0.12, 'granite_dark')
        box(cq, x0, x1, 0.35, eave, z0, z1, 'red_wall')
        box(cq, x0 - 0.04, x1 + 0.04, 0.35, 0.82, z0 - 0.04, z1 + 0.04, 'granite_dark')
        # door + windows on south wall
        zf = z1
        dx = cx
        box(cq, dx - 0.72, dx + 0.72, 0.35, 2.5, zf, zf + 0.03, 'dark')
        for k in range(1, 4):
            xx = dx - 0.72 + k * 1.44 / 4
            box(cq, xx - 0.025, xx + 0.025, 0.5, 2.5, zf + 0.03, zf + 0.07, 'wood')
        for sx in (-1, 1):
            wc = cx + sx * w * 0.3
            box(cq, wc - 0.5, wc + 0.5, 1.35, 2.4, zf, zf + 0.03, 'dark')
            for k in (1, 2):
                xx = wc - 0.5 + k * 1.0 / 3
                box(cq, xx - 0.025, xx + 0.025, 1.35, 2.4, zf + 0.03, zf + 0.07, 'wood')
        gable_roof(cq, cx, cz, w, d, eave, ridge, overhang_end=0.14, overhang_side=0.45, gable_mat='red_wall', tile_step=tile_step, tile_ends=True, chiwen=True)
    quarter(5.35, 14.15, -11.15, -7.35, 3.15, 4.35)
    quarter(-11.75, -5.35, -11.15, -7.35, 3.15, 4.35)
    cq.finalize(c_temple, BC.MATS)
    log('side quarters')

    # ---------------- courtyard: 极顶石 + 石栏 + steles + incense burner
    cy_ = MB('YHD_Courtyard')
    # Jiding stone (raised ~0.5 m above courtyard), surrounded by balustrade
    jf = boulder_slab(cy_, 0.0, 3.75, 2.35, 1.5, 0.92, -0.05, rng, mat='inscr_rock', expo=3.0, taper=0.35, nseg=20, nring=7, seed=31.0)
    add_panel(cy_, 0.0, 0.46, 0.68, 0.44, jf + 0.02, 'stele_jiding')
    # balustrade around 极顶石 with south-facing gate gap
    polyline_balustrade(cy_, [(0.8, 5.25), (2.15, 5.25), (2.15, 2.4), (-2.15, 2.4), (-2.15, 5.25), (-0.8, 5.25)], 0.0,
                        height=0.68, post_every=2.15, mat='granite', postmat='granite_dark', with_panel=False)
    # 泰山極頂 stele (old 1545 m marker) - west side of courtyard
    stele_at(cy_, -3.55, 2.05, 0.92, 1.12, 0.16, 'stele_taishanjiding', 0.0, cap=True, base=True)
    # 古登封臺 stele - east side
    stele_at(cy_, 3.55, 2.05, 0.58, 1.35, 0.16, 'stele_gudengfengtai', 0.0, cap=True, base=True)
    # bronze incense burner, in front of main hall steps
    box(cy_, -0.85, 0.85, 0.0, 0.25, 0.25, 0.95, 'granite_dark')
    blob(cy_, (0.0, 0.95, 0.6), 0.46, 0.34, 0.42, 'bronze_dark', seg=12, rings=4, smooth=True)
    blob(cy_, (0.0, 1.24, 0.6), 0.42, 0.26, 0.38, 'bronze', seg=12, rings=4, smooth=True)
    for sx in (-1, 1):
        bar(cy_, (sx * 0.36, 1.16, 0.6), (sx * 0.62, 1.52, 0.6), 0.055, 'bronze', sides=6)
    for sx in (-1, 1):
        for sz in (-1, 1):
            bar(cy_, (sx * 0.28, 0.15, 0.6 + sz * 0.22), (sx * 0.25, 0.68, 0.6 + sz * 0.2), 0.06, 'bronze_dark', sides=6)
    bar(cy_, (0.0, 0.18, 0.6), (0.0, 0.68, 0.6), 0.06, 'bronze_dark', sides=6)
    box(cy_, -0.4, 0.4, 1.36, 1.44, 0.4, 0.8, 'bronze_dark')
    cy_.finalize(c_temple, BC.MATS)
    log('courtyard')

    # ---------------- 无字碑 (blank 4.95 m stone) + 天东石牌 group on forecourt east
    fo = MB('YHD_Forecourt')
    # 无字碑 at forecourt west, 8 m in front of the gate line
    wx, wz = -7.0, 15.8
    box(fo, wx - 1.55, wx + 1.55, 0.0, 0.42, wz - 1.55, wz + 1.55, 'granite_dark')
    box(fo, wx - 1.25, wx + 1.25, 0.42, 0.55, wz - 1.25, wz + 1.25, 'granite')
    box(fo, wx - 0.48, wx + 0.48, 0.55, 4.25, wz - 0.48, wz + 0.48, 'granite')
    box(fo, wx - 0.32, wx + 0.32, 4.25, 4.42, wz - 0.32, wz + 0.32, 'granite_dark')
    box(fo, wx - 0.68, wx + 0.68, 4.42, 4.82, wz - 0.68, wz + 0.68, 'granite_dark')
    blob(fo, (wx, 4.88, wz), 0.62, 0.27, 0.62, 'granite_dark', seg=12, rings=3, jitter=0.02, smooth=True)
    # small explanatory side stele (blank, no text) - simple pair of low stones
    box(fo, wx + 1.28, wx + 1.62, 0.0, 0.45, wz - 0.2, wz + 0.2, 'granite_dark')
    # 天东石牌 group at east of forecourt: 雄峙天東 / 孔子小天下處 / 果然似我
    stele_at(fo, 9.9, 15.1, 0.62, 1.55, 0.16, 'stele_xiongzhi', 0.0, cap=False, base=True)
    box(fo, 9.55, 10.25, 1.86, 1.98, 14.95, 15.25, 'granite_dark')
    stele_at(fo, 11.95, 15.25, 0.62, 1.72, 0.16, 'stele_kongzi', 0.0, cap=False, base=True, roofcap=True)
    # 果然似我 on a natural rock face
    gx, gz = 13.6, 17.6
    gf = boulder_slab(fo, gx, gz, 1.9, 1.3, 1.6, 0.0, rng, mat='boulder', expo=2.8, taper=0.5, nseg=18, nring=8, seed=41.0)
    add_panel(fo, gx, 0.88, 0.95, 0.64, gf + 0.02, 'stele_guoran')
    # a couple of rock outcrops to frame the east stones
    natural_rock(fo, 8.2, 0.25, 16.8, 0.85, 0.7, 0.8, rng, 'boulder', seg=10, rings=5)
    natural_rock(fo, 12.9, 0.2, 13.4, 0.9, 0.65, 0.8, rng, 'boulder', seg=10, rings=5)
    natural_rock(fo, 15.1, 0.3, 15.8, 0.65, 0.55, 0.7, rng, 'boulder', seg=9, rings=4)
    fo.finalize(c_fore, BC.MATS)
    log('forecourt steles')

    # ---------------- 丈人峰 + 天下第一山 (NW knoll)
    wk = MB('YHD_Zhangren_Peak')
    # knoll base rocks (terrain there is about -0.3..-1)
    for (bx, bz, sx, sy, sz) in [(-19.0, -17.2, 4.6, 2.0, 3.8), (-16.4, -16.0, 2.8, 1.7, 2.6), (-21.3, -18.8, 3.4, 1.7, 3.0), (-18.0, -19.5, 3.0, 1.5, 2.6)]:
        natural_rock(wk, bx, 0.9, bz, sx, sy, sz, rng, 'boulder', seg=12, rings=6)
    zf = boulder_slab(wk, -18.6, -15.8, 1.9, 1.5, 3.6, 0.8, rng, expo=2.9, taper=0.5, nseg=22, nring=10, seed=44.0)
    add_panel(wk, -18.6, 2.42, 0.62, 1.86, zf + 0.025, 'stele_tianxia')
    for (bx, bz, sx, sy, sz) in [(-17.2, -14.6, 1.2, 0.9, 1.0), (-20.6, -15.4, 1.4, 1.1, 1.2), (-15.2, -17.6, 1.4, 1.0, 1.2)]:
        natural_rock(wk, bx, 0.9, bz, sx, sy, sz, rng, 'boulder', seg=10, rings=5)
    wk.finalize(c_fore, BC.MATS)
    log('zhangren peak')

    # ---------------- vegetation
    tr = MB('YHD_Pine_Trunks'); nb = NeedleBuilder()
    def ty(x, z):
        return float(terrain_yhd(np.array([x]), np.array([z]))[0])
    pines = [(-13.5, 15.5, 6.3), (-15.8, 4.5, 6.8), (15.8, 6.0, 6.0), (15.0, 22.0, 6.4), (-13.2, 24.0, 5.8),
             (17.6, -5.0, 6.8), (-16.8, -7.0, 7.0), (6.0, 22.8, 4.8), (-6.5, 24.5, 5.5), (18.6, 13.0, 6.6), (-17.3, 11.2, 5.6)]
    for (px, pz, ph) in pines:
        add_pine(tr, nb, px, ty(px, pz) - 0.2, pz, ph, rng, light=(rng.random() < 0.3))
    for k in range(34):
        ang = rng.uniform(0, 2 * math.pi); rr = rng.uniform(25, 60)
        px = math.cos(ang) * rr; pz = 8 + math.sin(ang) * rr
        add_far_pine(tr, nb, px, ty(px, pz) - 0.1, pz, rng.uniform(4.5, 8.5), rng, rng.choice(('needles_dark', 'needles_dark', 'needles_light')))
    tr.finalize(c_veg, BC.MATS)
    nb.finalize(c_veg, BC.MATS, name='YHD_Pine_Needles')
    sh = MB('YHD_Shrubs')
    for k in range(36):
        ang = rng.uniform(0, 2 * math.pi); rr = rng.uniform(18, 48)
        px = math.cos(ang) * rr; pz = 8 + math.sin(ang) * rr
        r = rng.uniform(0.5, 1.1)
        blob(sh, (px, ty(px, pz) + r * 0.45, pz), r, r * 0.55, r, rng.choice(('cliff', 'cliff', 'boulder')), seg=5, rings=2, jitter=0.25, rng=rng, smooth=True)
    # small shrubs on terrace corners / walls
    for (px, pz, r) in [(-13.8, 11.8, 0.55), (13.8, 11.8, 0.55), (15.2, 12.8, 0.5), (-11.0, 17.9, 0.5), (14.6, 18.6, 0.6)]:
        blob(sh, (px, r * 0.4, pz), r, r * 0.6, r, 'cliff', seg=5, rings=2, jitter=0.25, rng=rng, smooth=True)
    sh.finalize(c_veg, BC.MATS)
    log('vegetation')

    # ---------------- cameras (must satisfy camera.y >= target.y)
    cams = [
        {'id': 'hero', 'name': '玉皇顶 · 玉皇庙全景', 'position': [23.5, 14.5, 32.0], 'target': [0.0, 2.6, 0.0], 'fov': 45},
        {'id': 'approach', 'name': '御道 · 登山门', 'position': [1.2, 3.2, 26.8], 'target': [0.0, 2.9, 11.2], 'fov': 52},
        {'id': 'gate', 'name': '山门石匾 · 敕修玉皇頂', 'position': [2.6, 3.0, 17.4], 'target': [0.0, 2.8, 12.0], 'fov': 42},
        {'id': 'courtyard', 'name': '院中 · 极顶石与玉皇殿', 'position': [4.8, 2.9, 9.0], 'target': [-0.6, 2.2, -3.0], 'fov': 60},
        {'id': 'panorama', 'name': '岱顶 · 天柱峰远景', 'position': [-30.0, 19.0, 38.0], 'target': [0.0, 3.0, 2.0], 'fov': 42},
    ]
    return cams


# ======================================================================
# 3. 日观峰 · 拱北石
# ======================================================================
def terrain_rgf(X, Z):
    X = np.asarray(X, dtype=np.float64); Z = np.asarray(Z, dtype=np.float64)
    dx = np.maximum(np.maximum(-30.0 - X, X - 24.0), 0.0)
    dz = np.maximum(np.maximum(-7.0 - Z, Z - 26.0), 0.0)
    d = np.sqrt(dx * dx + dz * dz)
    core = 1.0 - smoothstep(0.0, 9.0, d)
    drop = -30.0 * smoothstep(0.0, 26.0, d)
    n = fbm2(X, Z, 0.16, 3, 6.2)
    r = fbm2(X, Z, 0.018, 4, 9.4)
    ridge = (1.0 - np.abs(2.0 * r - 1.0)) ** 1.6
    dist = np.sqrt((X - 2.0) ** 2 + (Z - 4.0) ** 2)
    farmask = smoothstep(60.0, 110.0, dist) * (1.0 - smoothstep(175.0, 220.0, dist))
    east_fac = smoothstep(16.0, 30.0, X)
    farmask = farmask * (1.0 - 0.88 * east_fac)
    h = core * (-0.30 + 0.11 * (n - 0.5)) + drop + farmask * (45.0 * ridge + 6.0 * (fbm2(X, Z, 0.05, 3, 4.9) - 0.5))
    # subtle rock rise beneath the Gongbei rock group
    h = h + 0.55 * np.exp(-(((X - 0.5) / 4.5) ** 2 + ((Z + 2.5) / 3.5) ** 2)) * core
    return h


def colors_rgf(X, Z, Y):
    n = fbm2(X, Z, 0.10, 3, 13.3)
    n2 = fbm2(X, Z, 0.43, 2, 17.0)
    d = np.sqrt((X - 2.0) ** 2 + (Z - 4.0) ** 2)
    rockc = np.array([0.95, 0.92, 0.84])
    vegc = np.array([0.64, 0.80, 0.55])
    vfac = np.clip((n - 0.43) * 2.8, 0, 1) * 0.9
    vfac = np.where(d > 45.0, np.clip(vfac + 0.45, 0, 1), vfac)
    col = rockc[None, None, :] * (1 - vfac[..., None]) + vegc[None, None, :] * vfac[..., None]
    col = col * (0.76 + 0.40 * n2[..., None])
    return np.clip(col, 0, 1)


def iron_fence(mb, pts, y0=0.0, h=1.12, xmat='metal', plinth=True):
    """Ornate wrought-iron fence: posts, rails, verticals + diamond scroll motif."""
    for i in range(len(pts) - 1):
        x0, z0 = pts[i]; x1, z1 = pts[i + 1]
        L = math.hypot(x1 - x0, z1 - z0)
        if L < 0.05:
            continue
        dx, dz = (x1 - x0) / L, (z1 - z0) / L
        nseg = max(1, int(round(L / 2.2)))
        for k in range(nseg + 1):
            t = k / nseg
            cx = x0 + dx * L * t; cz = z0 + dz * L * t
            box(mb, cx - 0.05, cx + 0.05, y0, y0 + h + 0.16, cz - 0.05, cz + 0.05, xmat)
            blob(mb, (cx, y0 + h + 0.24, cz), 0.085, 0.10, 0.085, xmat, seg=6, rings=2, smooth=True)
            box(mb, cx - 0.085, cx + 0.085, y0 + 0.12, y0 + 0.24, cz - 0.085, cz + 0.085, 'granite_dark')
        # horizontal rails
        for hh in (0.16, h - 0.10, h - 0.26):
            beam(mb, (x0 + dx * 0.05, y0 + hh, z0 + dz * 0.05), (x1 - dx * 0.05, y0 + hh, z1 - dz * 0.05), 0.045, 0.045, xmat)
        # balusters
        nb = max(4, int(L / 0.24))
        for k in range(1, nb):
            t = k / nb
            cx = x0 + dx * L * t; cz = z0 + dz * L * t
            bar(mb, (cx, y0 + 0.18, cz), (cx, y0 + h - 0.28, cz), 0.017, xmat, sides=4)
        # diamond scrolls + arch in each bay
        for k in range(nseg):
            ta = k / nseg + 0.10 / nseg; tb = (k + 1) / nseg - 0.10 / nseg
            xa = x0 + dx * L * ta; za = z0 + dz * L * ta
            xb = x0 + dx * L * tb; zb = z0 + dz * L * tb
            xm = (xa + xb) / 2; zm = (za + zb) / 2
            for (ya, yb) in ((y0 + h - 0.30, y0 + h - 0.64), (y0 + h - 0.64, y0 + h - 0.30)):
                beam(mb, (xa, ya, za), (xb, yb, zb), 0.032, 0.032, xmat)
            # top arch
            ytop = y0 + h - 0.22; ymid = y0 + h - 0.42
            for sx in (-1, 1):
                beam(mb, (xm + sx * 0.28, ymid, zm), (xm, ytop, zm), 0.032, 0.032, xmat)
            blob(mb, (xm, y0 + h - 0.62, zm), 0.11, 0.11, 0.06, xmat, seg=6, rings=2, smooth=True)
        if plinth:
            beam(mb, (x0, y0 + 0.05, z0), (x1, y0 + 0.05, z1), 0.34, 0.12, 'granite_dark')


def slope_panel(mb, c, right, up, w, h, mat):
    r = (right[0] * w / 2, right[1] * w / 2, right[2] * w / 2)
    u = (up[0] * h / 2, up[1] * h / 2, up[2] * h / 2)
    p0 = (c[0] - r[0] - u[0], c[1] - r[1] - u[1], c[2] - r[2] - u[2])
    p1 = (c[0] + r[0] - u[0], c[1] + r[1] - u[1], c[2] + r[2] - u[2])
    p2 = (c[0] + r[0] + u[0], c[1] + r[1] + u[1], c[2] + r[2] + u[2])
    p3 = (c[0] - r[0] + u[0], c[1] - r[1] + u[1], c[2] - r[2] + u[2])
    uv_panel(mb, p0, p1, p2, p3, mat)


def gongbei_rock(mb, rng):
    """拱北石: 6.5 m long, 30 deg from ground, pointing N by W 8 deg."""
    L = 6.5
    P0 = np.array([0.45, 0.92, -1.30])
    ang = math.radians(8.0); tilt = math.radians(30.0)
    a = np.array([-math.sin(ang), 0.0, -math.cos(ang)])
    a3 = np.array([a[0] * math.cos(tilt), math.sin(tilt), a[2] * math.cos(tilt)])
    n3 = np.array([-a[0] * math.sin(tilt), math.cos(tilt), -a[2] * math.sin(tilt)])
    b = np.array([a[2], 0.0, -a[0]])
    # profile tables (u: 0 root -> 6.5 tip)
    us = [0.0, 0.5, 1.2, 2.2, 3.3, 4.4, 5.4, 6.0, 6.5]
    ws = [1.15, 1.36, 1.52, 1.58, 1.52, 1.42, 1.24, 0.94, 0.42]
    ts = [0.62, 0.78, 0.86, 0.88, 0.83, 0.76, 0.66, 0.50, 0.22]
    nu = 26; nseg = 22
    rings = []
    for i in range(nu + 1):
        u = L * i / nu
        w = float(np.interp(u, us, ws)); t = float(np.interp(u, us, ts))
        C = P0 + a3 * u + n3 * (0.20 * math.sin(math.pi * u / L))
        ring = []
        for k in range(nseg):
            th = 2 * math.pi * k / nseg
            cs, sn = math.cos(th), math.sin(th)
            ex = math.copysign(abs(cs) ** (2.0 / 3.2), cs)
            ey = math.copysign(abs(sn) ** (2.0 / 3.2), sn)
            nn = 1.0 + 0.07 * (math.sin(th * 3.0 + u * 1.6 + 1.0) * 0.55 + math.sin(th * 5.0 - u * 0.9 + 2.0) * 0.35)
            if i == 0 or i == nu:
                nn *= 0.94
            p = C + b * (w * ex * nn) + n3 * (t * ey * nn)
            ring.append((float(p[0]), float(p[1]), float(p[2])))
        rings.append(ring)
    for i in range(nu):
        for k in range(nseg):
            k2 = (k + 1) % nseg
            mb.quad(rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k], 'boulder', True)
    c0 = P0; c1 = P0 + a3 * L + n3 * (0.20 * math.sin(math.pi))
    for k in range(nseg):
        mb.tri(tuple(rings[0][(k + 1) % nseg]), tuple(rings[0][k]), tuple(c0), 'boulder', True)
        mb.tri(tuple(rings[nu][k]), tuple(rings[nu][(k + 1) % nseg]), tuple(c1), 'boulder', True)
    def surf(u, off_b=0.0, th=math.pi / 2, lift=0.03):
        w = float(np.interp(u, us, ws)); t = float(np.interp(u, us, ts))
        C = P0 + a3 * u + n3 * (0.20 * math.sin(math.pi * u / L))
        # approximate surface point at angle th (superellipse)
        cs, sn = math.cos(th), math.sin(th)
        ex = math.copysign(abs(cs) ** (2.0 / 3.2), cs); ey = math.copysign(abs(sn) ** (2.0 / 3.2), sn)
        p = C + b * (off_b + w * ex) + n3 * (t * ey + lift)
        return (float(p[0]), float(p[1]), float(p[2]))
    return surf, a3, b, n3


def build_riguanfeng():
    sc = bpy.context.scene
    c_ter = new_coll('RGF_Terrain')
    c_plat = new_coll('RGF_Terrace')
    c_rock = new_coll('RGF_Gongbei_Rock')
    c_arch = new_coll('RGF_Corridor_Pavilion')
    c_ins = new_coll('RGF_Inscriptions')
    c_veg = new_coll('RGF_Vegetation')
    c_sky = new_coll('RGF_Sky')
    rng = random.Random(20261218)

    xs = np.concatenate([np.linspace(-220, -60, 13), np.linspace(-59, 59, 90), np.linspace(60, 220, 13)])
    zs = np.concatenate([np.linspace(-220, -58, 13), np.linspace(-57, 64, 92), np.linspace(65, 220, 12)])
    X, Z = terrain_grid(xs, zs)
    Y = terrain_rgf(X, Z)
    COL = colors_rgf(X, Z, Y)
    make_terrain_object(c_ter, 'Terrain_Riguan_Peak', X, Z, Y, COL)
    log('terrain')

    # ---------------- cloud sea + sunrise glow
    mb = MB('RGF_CloudSea')
    add_cloud_sea(mb, 40, -16.5, 0, 520, 520, rot=0.0, uvscale=(3.0, 3.0))
    add_cloud_sea(mb, 60, -23.0, -20, 700, 700, rot=0.2, uvscale=(3.5, 3.5))
    mb.finalize(c_sky, BC.MATS)
    mb = MB('RGF_Mist')
    for (mx, my, mz, mw, mh) in [(52, -6, 0, 85, 24), (48, -5, -40, 70, 22), (30, -7, 35, 85, 24), (70, -4, 30, 80, 25), (-40, -6, -30, 80, 23)]:
        add_mist_sprite(mb, mx, my, mz, mw, mh, yaw=0.0)
    mb.finalize(c_sky, BC.MATS)
    # sunrise sun disc + glow at east
    sx0, sy0, sz0 = 120.0, 15.0, 5.0
    mb = MB('RGF_Sun')
    blob(mb, (sx0, sy0, sz0), 2.6, 2.6, 2.6, 'sun', seg=14, rings=6, smooth=True)
    add_sun_glow(mb, sx0, sy0, sz0, 70.0)
    add_sun_glow(mb, sx0, sy0, sz0, 40.0)
    add_sun_glow(mb, sx0, sy0 - 3.0, sz0, 120.0)
    mb.finalize(c_sky, BC.MATS)
    log('sky')

    # ---------------- terrace, stairs, lower landing
    pl = MB('RGF_Terrace')
    box(pl, -7.0, 13.4, -0.55, 0.0, 0.35, 12.6, 'granite')
    for xx in np.arange(-6.0, 13.0, 2.6):
        box(pl, float(xx) - 0.014, float(xx) + 0.014, -0.003, 0.006, 0.35, 12.6, 'granite_dark')
    for zz in np.arange(2.6, 12.4, 2.6):
        box(pl, -7.0, 13.4, -0.003, 0.006, float(zz) - 0.014, float(zz) + 0.014, 'granite_dark')
    # curbs west/south edges
    box(pl, -7.0, -6.68, 0.0, 0.28, 0.35, 12.6, 'granite_dark')
    box(pl, -7.0, -2.9, 0.0, 0.28, 12.25, 12.6, 'granite_dark')
    box(pl, 7.5, 13.4, 0.0, 0.28, 12.25, 12.6, 'granite_dark')
    # stairs: z 12.6..20.0, y 0 -> -2.8, width 4.4 (x 0.8..5.2)
    nst = 14; rise = 2.8 / nst; run = (20.0 - 12.6) / nst
    for i in range(nst):
        yy = -rise * (i + 1)
        z0 = 12.6 + run * i
        box(pl, 0.8, 5.2, yy, yy + rise + 0.02, z0, z0 + run, 'granite' if i % 2 == 0 else 'granite_dark')
    for sxx in (0.8, 5.2):
        box(pl, sxx - 0.34 if sxx < 3 else sxx, sxx if sxx < 3 else sxx + 0.34, -3.0, 0.45, 12.6, 20.0, 'granite_dark')
    # lower landing
    box(pl, -0.3, 6.4, -3.4, -2.8, 20.0, 27.0, 'granite')
    box(pl, -0.3, 0.05, -4.5, -2.8, 20.0, 27.0, 'granite_dark')
    box(pl, 6.05, 6.4, -4.5, -2.8, 20.0, 27.0, 'granite_dark')
    # terrace edge stone posts along east side
    for zz in (1.1, 3.7, 6.3, 8.9, 11.5):
        stone_post(pl, 13.1, zz, 0.0, h=0.85, w=0.22, mat='granite', capmat='granite_dark')
    # low iron edge rail on cliff side east
    iron_fence(pl, [(13.2, 0.8), (13.2, 11.9)], y0=0.0, h=0.9, plinth=False)
    pl.finalize(c_plat, BC.MATS)
    log('terrace')

    # ---------------- Gongbei rock + supporting boulders
    rg = MB('RGF_Gongbei_Rock')
    surf, a3, bvec, n3 = gongbei_rock(rg, rng)
    # supporting boulder pile around root (kept low so the tilted slab reads clearly)
    sup = [(0.45, 0.45, -1.35, 1.85, 0.92, 1.55), (-1.15, 0.42, -1.05, 1.35, 0.78, 1.25),
           (1.85, 0.4, -1.35, 1.25, 0.72, 1.2), (0.5, 0.76, -0.35, 1.35, 0.82, 1.2),
           (-0.8, 0.72, -2.5, 1.45, 0.86, 1.3), (1.2, 0.68, -2.7, 1.25, 0.8, 1.2),
           (-2.4, 0.42, -2.4, 1.2, 0.78, 1.1), (2.9, 0.38, -2.0, 1.02, 0.62, 1.0),
           (-0.3, 0.36, -3.6, 1.2, 0.66, 1.2), (1.8, 0.4, -3.6, 1.05, 0.6, 1.0),
           (-2.2, 0.44, -4.2, 1.1, 0.66, 1.1), (2.9, 0.4, -4.2, 0.95, 0.6, 0.9)]
    for (bx, by, bz, sx, sy, sz) in sup:
        natural_rock(rg, bx, by, bz, sx, sy, sz, rng, 'boulder', seg=12, rings=6)
    # a few loose rocks on the terrace / cliff
    for (bx, by, bz, sx, sy, sz) in [(-6.1, 0.25, 5.8, 0.75, 0.5, 0.7), (11.8, 0.28, 2.2, 0.8, 0.55, 0.8),
                                      (6.7, 0.25, 10.8, 0.62, 0.42, 0.6), (-3.8, 0.2, 9.8, 0.6, 0.4, 0.55)]:
        natural_rock(rg, bx, by, bz, sx, sy, sz, rng, 'boulder', seg=9, rings=5)
    # outcrops on east cliff / north cliff
    for (bx, by, bz, sx, sy, sz) in [(23.4, -0.2, 2.5, 2.4, 1.6, 2.4), (23.8, -0.8, 14.0, 2.2, 1.7, 2.0),
                                      (16.0, -1.4, -9.4, 2.6, 1.9, 2.2), (4.0, -1.6, -9.8, 2.8, 2.0, 2.4),
                                      (-5.5, -1.2, -8.6, 2.0, 1.5, 2.0), (20.5, -0.7, 21.0, 2.0, 1.5, 1.8),
                                      (-12.0, 0.3, 1.8, 1.8, 1.3, 1.7), (-12.3, 0.2, 8.4, 1.3, 1.0, 1.2)]:
        natural_rock(rg, bx, by, bz, sx, sy, sz, rng, 'boulder', seg=12, rings=6)
    rg.finalize(c_rock, BC.MATS)
    log('gongbei rock')

    # ---------------- fences (iron) in front of rock, around viewing edge
    fc = MB('RGF_Iron_Fence')
    iron_fence(fc, [(-6.6, 0.60), (-4.2, 0.52), (-1.3, 0.68)], y0=0.0, h=1.12)
    iron_fence(fc, [(1.3, 0.68), (3.6, 0.55), (6.3, 0.62), (9.4, 0.52)], y0=0.0, h=1.12)
    fc.finalize(c_plat, BC.MATS)
    log('fence')

    # ---------------- inscriptions
    ins = MB('RGF_Inscriptions')
    # 雄峙天東 on a broad boulder at the west of the terrace (riguanfeng-2 foreground)
    xg, zg = -5.25, 3.55
    gf = boulder_slab(ins, xg, zg, 2.15, 1.45, 1.85, -0.05, rng, mat='boulder', expo=2.9, taper=0.42, nseg=24, nring=10, seed=55.0)
    add_panel(ins, xg, 1.02, 0.52, 1.30, gf + 0.025, 'stele_xiongzhi')
    # modern 拱北石 label stone near the entrance gap (designation, not an ancient engraving)
    lg = boulder_slab(ins, 4.25, 3.3, 1.1, 0.62, 0.72, 0.0, rng, mat='granite', expo=3.2, taper=0.30, nseg=20, nring=7, seed=57.0)
    add_panel(ins, 4.25, 0.47, 0.94, 0.585, lg + 0.02, 'stele_gongbei')
    # old inscriptions on the rock top (《泰山志》: 絕妙 / 船石岩 / 醉石)
    right_v = (-float(bvec[0]), 0.0, -float(bvec[2]))
    up_v = (float(a3[0]), float(a3[1]), float(a3[2]))
    c = surf(2.65, off_b=0.45, lift=0.035)
    slope_panel(ins, c, right_v, up_v, 0.52, 0.40, 'stele_jue')
    c = surf(3.55, off_b=-0.5, lift=0.035)
    slope_panel(ins, c, right_v, up_v, 0.34, 0.72, 'stele_chuanshi')
    c = surf(1.75, off_b=0.5, lift=0.035)
    slope_panel(ins, c, right_v, up_v, 0.32, 0.42, 'stele_zui')
    ins.finalize(c_ins, BC.MATS)
    log('inscriptions')

    # ---------------- 观日长廊 (30 m) along the east cliff + 六角亭
    ar = MB('RGF_Sunrise_Corridor')
    # corridor: x 15.6..20.2, z -4.5..26.0; ridge along z (yaw = 90 deg)
    box(ar, 15.55, 20.25, -0.1, 0.22, -4.6, 26.1, 'granite_dark')
    box(ar, 15.75, 20.05, 0.22, 0.28, -4.4, 25.9, 'granite')
    col_x = (16.1, 19.7)
    zcols = [-3.4, 0.0, 3.4, 6.8, 10.2, 13.6, 17.0, 20.4, 24.6]
    for xx in col_x:
        for zz in zcols:
            box(ar, xx - 0.22, xx + 0.22, 0.28, 0.56, zz - 0.22, zz + 0.22, 'granite_dark')
            bar(ar, (xx, 0.52, zz), (xx, 3.02, zz), 0.135, 'wood', sides=10)
        # beams along the length
        beam(ar, (xx, 2.9, -4.3), (xx, 2.9, 25.8), 0.18, 0.28, 'wood')
        beam(ar, (xx, 2.66, -4.3), (xx, 2.66, 25.8), 0.11, 0.16, 'wood')
    for zz in zcols:
        beam(ar, (16.1, 2.86, zz), (19.7, 2.86, zz), 0.16, 0.24, 'wood')
    # hanging lattice band (挂落) along both sides at y 2.5..2.75
    for xx in col_x:
        for i in range(len(zcols) - 1):
            z0 = zcols[i] + 0.24; z1 = zcols[i + 1] - 0.24
            if z1 - z0 < 0.5:
                continue
            beam(ar, (xx, 2.52, z0), (xx, 2.52, z1), 0.05, 0.07, 'wood')
            nb_ = max(2, int((z1 - z0) / 0.34))
            for k in range(1, nb_):
                zz = z0 + (z1 - z0) * k / nb_
                bar(ar, (xx, 2.52, zz), (xx, 2.76, zz), 0.018, 'wood', sides=4)
    # bench rail (美人靠) on east side
    beam(ar, (19.55, 0.74, -4.0), (19.55, 0.74, 25.6), 0.16, 0.09, 'wood')
    for zz in np.arange(-4.0, 25.6, 0.55):
        bar(ar, (19.55, 0.29, float(zz)), (19.55, 0.72, float(zz)), 0.024, 'wood', sides=4)
    # roof: 30.6 m long gable roof, ridge along z
    gable_roof(ar, 17.85, 10.75, 30.6, 4.3, 3.08, 4.45, yaw=math.pi / 2, overhang_end=0.25, overhang_side=0.55,
               gable_mat='red_wall', tile_step=0.36, tile_ends=True, chiwen=False)
    ar.finalize(c_arch, BC.MATS)
    # hexagonal pavilion at the north end
    hp = MB('RGF_Hex_Pavilion')
    pcx, pcz = 17.9, -7.9
    bar(hp, (pcx, 0.0, pcz), (pcx, 0.32, pcz), 2.85, 'granite', sides=6)
    bar(hp, (pcx, 0.32, pcz), (pcx, 0.40, pcz), 2.55, 'granite_dark', sides=6)
    for k in range(6):
        a = k * math.pi / 3 + math.pi / 6
        cx_ = pcx + math.cos(a) * 2.2; cz_ = pcz + math.sin(a) * 2.2
        box(hp, cx_ - 0.22, cx_ + 0.22, 0.4, 0.66, cz_ - 0.22, cz_ + 0.22, 'granite_dark')
        bar(hp, (cx_, 0.6, cz_), (cx_, 2.95, cz_), 0.13, 'wood', sides=10)
    for k in range(6):
        a0 = k * math.pi / 3 + math.pi / 6; a1 = (k + 1) * math.pi / 3 + math.pi / 6
        p0 = (pcx + math.cos(a0) * 2.2, 2.75, pcz + math.sin(a0) * 2.2)
        p1 = (pcx + math.cos(a1) * 2.2, 2.75, pcz + math.sin(a1) * 2.2)
        beam(hp, p0, p1, 0.16, 0.22, 'wood')
    hex_roof(hp, pcx, pcz, 3.35, 2.98, 5.35, rot=0.0, surface='roof_dark', rib='roof', ridge_mat='iron')
    hp.finalize(c_arch, BC.MATS)
    log('corridor & pavilion')

    # ---------------- weather station (west ridge, far context)
    ws = MB('RGF_Weather_Station')
    wcx, wcz = -24.0, -4.5
    wy = float(terrain_rgf(np.array([wcx]), np.array([wcz]))[0])
    box(ws, wcx - 3.0, wcx + 3.0, wy, wy + 3.0, wcz - 2.2, wcz + 2.2, 'white_stone')
    box(ws, wcx - 3.3, wcx + 3.3, wy + 3.0, wy + 3.22, wcz - 2.5, wcz + 2.5, 'roof_dark')
    mx, mz = wcx + 0.5, wcz
    bar(ws, (mx, wy, mz), (mx, wy + 23.0, mz), 0.16, 'metal', sides=8)
    for hh, half in ((8.0, 1.5), (13.0, 1.9), (17.5, 1.4), (20.5, 1.0), (22.0, 0.7)):
        beam(ws, (mx - half, wy + hh, mz), (mx + half, wy + hh, mz), 0.1, 0.12, 'metal')
        beam(ws, (mx, wy + hh, mz - half), (mx, wy + hh, mz + half), 0.1, 0.12, 'metal')
    blob(ws, (mx, wy + 12.0, mz + 1.2), 0.8, 0.8, 0.8, 'white_stone', seg=10, rings=4, smooth=True)
    blob(ws, (mx, wy + 23.2, mz), 0.25, 0.3, 0.25, 'sun', seg=6, rings=2, smooth=True)
    ws.finalize(c_arch, BC.MATS)
    log('weather station')

    # ---------------- vegetation
    tr = MB('RGF_Pine_Trunks'); nb = NeedleBuilder()
    def ty(x, z):
        return float(terrain_rgf(np.array([x]), np.array([z]))[0])
    pines = [(-9.2, 4.8, 5.4), (-10.4, 14.2, 6.4), (-8.6, 21.5, 5.6), (9.4, 16.8, 4.6), (12.8, 20.0, 6.0),
             (22.8, 9.4, 5.4), (-6.4, -5.6, 4.8), (-11.6, -3.2, 6.6), (10.8, -5.5, 4.8), (22.0, 18.4, 5.2),
             (-13.5, 7.0, 7.0), (14.4, 25.2, 5.2), (-2.5, 28.5, 5.4), (9.6, 28.8, 5.6)]
    for (px, pz, ph) in pines:
        add_pine(tr, nb, px, ty(px, pz) - 0.2, pz, ph, rng, light=(rng.random() < 0.3))
    for k in range(30):
        ang = rng.uniform(0, 2 * math.pi); rr = rng.uniform(30, 68)
        px = math.cos(ang) * rr; pz = 4 + math.sin(ang) * rr
        add_far_pine(tr, nb, px, ty(px, pz) - 0.1, pz, rng.uniform(4.5, 8.5), rng, rng.choice(('needles_dark', 'needles_dark', 'needles_light')))
    tr.finalize(c_veg, BC.MATS)
    nb.finalize(c_veg, BC.MATS, name='RGF_Pine_Needles')
    sh = MB('RGF_Shrubs')
    for k in range(36):
        ang = rng.uniform(0, 2 * math.pi); rr = rng.uniform(20, 55)
        px = math.cos(ang) * rr; pz = 5 + math.sin(ang) * rr
        r = rng.uniform(0.45, 1.05)
        blob(sh, (px, ty(px, pz) + r * 0.45, pz), r, r * 0.55, r, rng.choice(('cliff', 'cliff', 'boulder')), seg=5, rings=2, jitter=0.25, rng=rng, smooth=True)
    for (px, pz, r) in [(11.2, 3.0, 0.5), (11.9, 9.8, 0.45), (-6.4, 3.4, 0.5), (-6.3, 11.0, 0.5), (20.6, 3.0, 0.5), (21.0, 15.0, 0.55)]:
        blob(sh, (px, 0.45, pz), r, r * 0.6, r, 'cliff', seg=5, rings=2, jitter=0.25, rng=rng, smooth=True)
    sh.finalize(c_veg, BC.MATS)
    log('vegetation')

    cams = [
        {'id': 'hero', 'name': '日观峰 · 拱北石', 'position': [8.8, 2.9, 1.7], 'target': [-0.2, 2.3, -2.8], 'fov': 46},
        {'id': 'detail', 'name': '拱北石 · 探海近观', 'position': [6.4, 2.8, 0.2], 'target': [0.0, 2.6, -3.0], 'fov': 42},
        {'id': 'sunrise', 'name': '观日长廊 · 日出云海', 'position': [20.9, 2.5, 5.0], 'target': [45.0, 1.7, 2.5], 'fov': 54},
        {'id': 'corridor', 'name': '观日长廊与六角亭', 'position': [10.2, 2.8, 12.8], 'target': [17.6, 2.4, 4.0], 'fov': 50},
        {'id': 'overview', 'name': '日观峰 · 岱顶全景', 'position': [28.0, 22.0, 30.0], 'target': [2.0, 1.5, 0.0], 'fov': 44},
    ]
    return cams


BUILDERS = {'wuyueduzun': build_wuyueduzun, 'yuhuangding': build_yuhuangding, 'riguanfeng': build_riguanfeng}


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    site = argv[0] if argv else 'wuyueduzun'
    no_render = '--no-render' in argv
    import build_common
    build_common.reset_scene()
    build_materials()
    cams = BUILDERS[site]()
    setup_world_sun()
    st = finish(site, cams, render_only=([] if no_render else None))
    print('[done]', site, st['triangles'], 'tris', st['bytes'], 'bytes')


if __name__ == '__main__':
    main()
