# -*- coding: utf-8 -*-
"""快活三里 1:1 场景 — batch-mid-a. Blender 5.2 bpy build.
Contract axes: +X east, +Y up, +Z south, metres. Origin = 缓坡中段（斩云剑以南盘道中心）。
Run: blender -b --factory-startup -P build_kuaihuosanli.py"""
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
RNG = random.Random(20261220)
bpy.ops.wm.read_factory_settings(use_empty=True)
MATS = ML.init_materials()
SC = bpy.context.scene

def scoll(name):
    c = bpy.data.collections.new(name); SC.collection.children.link(c); return c

def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0); return t * t * (3 - 2 * t)

# =====================================================================
# path centreline: s 0 (south, 中天门 side) -> 150 (north, 云步桥 side)
# z = 70 - s ; x = 3.2 sin(s/150 * pi * 1.6) ; y = 1.5 - 0.02 s  (seed: 中天门 843 -> 快活三里 840 m, 缓降 3 m)
# =====================================================================
SS = np.arange(0.0, 150.0001, 0.5)
PXS = 3.2 * np.sin(SS / 150.0 * math.pi * 1.6)
PYS = 1.5 - 0.02 * SS
PZS = 70.0 - SS
_tx = np.gradient(PXS, SS); _tz = np.gradient(PZS, SS)
_tl = np.hypot(_tx, _tz); TXS = _tx / _tl; TZS = _tz / _tl
RXS = -TZS; RZS = TXS    # viewer's right when walking north (east)

def face_quad(mb, fr, u0, u1, y0, y1, w, mat):
    mb.quad(fr.p(u0, y0, w), fr.p(u1, y0, w), fr.p(u1, y1, w), fr.p(u0, y1, w), mat)

def door_rect(mb, fr, u0, u1, y0, y1, w, leaf='door_red', frame='wood_light', fw=0.09, seam=True):
    face_quad(mb, fr, u0, u1, y0, y1, w + 0.012, leaf)
    bf(mb, fr, (u0 + u1) / 2, y1 - fw / 2, w + 0.06, (u1 - u0) / 2 + fw, fw / 2, 0.06, frame)
    bf(mb, fr, u0 + fw / 2, (y0 + y1) / 2, w + 0.06, fw / 2, (y1 - y0) / 2, 0.06, frame)
    bf(mb, fr, u1 - fw / 2, (y0 + y1) / 2, w + 0.06, fw / 2, (y1 - y0) / 2, 0.06, frame)
    if seam:
        bf(mb, fr, (u0 + u1) / 2, (y0 + y1) / 2, w + 0.05, 0.022, (y1 - y0) / 2, 0.03, frame)

def path_at(s):
    s = float(np.clip(s, 0.0, 150.0)); i = int(round(s * 2))
    return PXS[i], PYS[i], PZS[i], TXS[i], TZS[i], RXS[i], RZS[i]

def Poff(s, off, dy=0.0):
    x, y, z, tx, tz, rx, rz = path_at(s)
    return (x + rx * off, y + dy, z + rz * off)

def nearest_idx_arrays(X, Z):
    xr = np.asarray(X, float).ravel(); zr = np.asarray(Z, float).ravel()
    D = (xr[:, None] - PXS[None, :]) ** 2 + (zr[:, None] - PZS[None, :]) ** 2
    idx = D.argmin(1).reshape(np.asarray(X).shape)
    return idx

def terrain_field(X, Z):
    X = np.asarray(X, float); Z = np.asarray(Z, float)
    idx = nearest_idx_arrays(X, Z)
    px = PXS[idx]; pz = PZS[idx]; py = PYS[idx]
    d = np.hypot(X - px, Z - pz)
    rx = RXS[idx]; rz = RZS[idx]
    side = (X - px) * rx + (Z - pz) * rz
    de = np.maximum(d - 1.75, 0.0)
    east = -(0.62 * np.minimum(de, 2.2) + 0.10 * np.clip(de - 2.2, 0, 2.6) - 1.35 * np.maximum(de - 4.8, 0.0))
    west = 0.24 * np.minimum(de, 6.0) + 0.82 * np.maximum(de - 6.0, 0.0)
    y = np.where(side > 0, py + east, py + west)
    n = (np.sin(X * 0.23 + Z * 0.15) * 0.55 + np.sin(Z * 0.37 - X * 0.19) * 0.45 + np.sin(X * 0.61 + Z * 0.43) * 0.30)
    y = y + n * np.clip(de * 0.13, 0.0, 0.85) * np.where(side > 0, 1.0, 0.7)
    w = sstep(1.35, 2.3, d)
    y = (py - 0.16) * (1 - w) + y * w
    return np.maximum(y, -25.0)

def ty(x, z):
    return float(terrain_field(np.array([x]), np.array([z]))[0])

# =====================================================================
# terrain + backdrop
# =====================================================================
def build_terrain(coll):
    xs = np.arange(-28.0, 26.01, 0.85); zs = np.arange(-84.0, 80.01, 0.85)
    XX, ZZ = np.meshgrid(xs, zs)
    Y = terrain_field(XX, ZZ)
    gy = np.gradient(Y, 0.85); slope = np.hypot(gy[0], gy[1])
    n1 = 0.5 + 0.5 * np.sin(XX * 0.13 + np.sin(ZZ * 0.08) * 2.0)
    n2 = 0.5 + 0.5 * np.sin(ZZ * 0.17 + np.sin(XX * 0.10) * 1.8)
    g1 = np.array([0.33, 0.44, 0.27]); g2 = np.array([0.56, 0.65, 0.41])
    gr = g1[None, None, :] * (1 - n1[..., None]) + g2[None, None, :] * n1[..., None]
    gr = gr * (0.82 + 0.30 * n2[..., None])
    rk = np.array([0.82, 0.79, 0.69])
    rf = np.clip((slope - 0.55) * 1.2, 0, 1) * (0.45 + 0.55 * n2)
    col = gr * (1 - rf[..., None]) + rk[None, None, :] * rf[..., None]
    idx = nearest_idx_arrays(XX, ZZ)
    d = np.hypot(XX - PXS[idx], ZZ - PZS[idx])
    pc = np.exp(-(np.maximum(d - 1.5, 0) / 1.3) ** 2) * 0.8
    col = col * (1 - pc[..., None]) + np.array([0.72, 0.69, 0.60])[None, None, :] * pc[..., None]
    # darker wet band at the stream (east)
    side = (XX - PXS[idx]) * RXS[idx] + (ZZ - PZS[idx]) * RZS[idx]
    sb = np.exp(-((d - 4.7) / 1.5) ** 2) * (side > 0)
    col = col * (1 - 0.45 * sb[..., None]) + np.array([0.30, 0.36, 0.30])[None, None, :] * (0.45 * sb[..., None])
    terrain_mesh('KH_Terrain', XX, ZZ, Y, np.clip(col, 0, 1), coll, uv_scale=9.0)
    return XX, ZZ, Y

def build_skirt(coll, XX, ZZ, Y):
    mb = MB('KH_Terrain_Skirt'); nz, nx = Y.shape; bot = -24.0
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
    xs = np.arange(-190.0, 190.01, 9.0); zs = np.arange(-220.0, 200.01, 9.0)
    XX, ZZ = np.meshgrid(xs, zs)
    n1 = 0.5 + 0.5 * np.sin(XX * 0.035 + 1.4) * np.cos(ZZ * 0.027)
    n2 = 0.5 + 0.5 * np.sin(XX * 0.077 + ZZ * 0.024 + 2.0)
    hN = (42 + 30 * n1) * np.exp(-((ZZ + 118.0) / 46.0) ** 2)
    hE = (32 + 28 * n2) * np.exp(-((XX - 92.0) / 42.0) ** 2)
    hW = (36 + 28 * n1) * np.exp(-((XX + 92.0) / 44.0) ** 2)
    hS = (16 + 14 * n2) * np.exp(-((ZZ - 120.0) / 42.0) ** 2)
    far = np.maximum.reduce([hN, hE, hW, hS]) + 5.0
    dx = np.maximum(np.abs(XX) - 27.0, 0.0); dz = np.maximum(np.maximum(-82.0 - ZZ, ZZ - 78.0), 0.0)
    dd = np.hypot(dx, dz); f = sstep(0.0, 34.0, dd)
    Y = far * f + (-24.0) * (1 - f)
    g1 = np.array([0.33, 0.43, 0.28]); g2 = np.array([0.55, 0.63, 0.42]); rk = np.array([0.80, 0.77, 0.68])
    tt = np.clip(0.25 + 0.8 * n1 + 0.4 * (n2 - 0.5), 0, 1)
    col = g1[None, None, :] * (1 - tt[..., None]) + g2[None, None, :] * tt[..., None]
    rf = np.clip((Y - 20.0) / 22.0, 0, 1) * 0.6
    col = col * (1 - rf[..., None]) + rk[None, None, :] * rf[..., None]
    terrain_mesh('KH_Backdrop_Ridges', XX, ZZ, Y, np.clip(col, 0, 1), coll, uv_scale=22.0)

# =====================================================================
# path ribbon, curbs, stream
# =====================================================================
def build_path_stream(coll):
    mb = MB('KH_Path_Ribbon'); ms = MB('KH_Stream'); mcu = MB('KH_Path_Curbs')
    for i in range(len(SS) - 1):
        x0, y0, z0 = PXS[i], PYS[i], PZS[i]
        x1, y1, z1 = PXS[i + 1], PYS[i + 1], PZS[i + 1]
        r0 = (RXS[i], RZS[i]); r1 = (RXS[i + 1], RZS[i + 1])
        a0 = (x0 - r0[0] * 1.5, y0 + 0.03, z0 - r0[1] * 1.5); b0 = (x0 + r0[0] * 1.5, y0 + 0.03, z0 + r0[1] * 1.5)
        a1 = (x1 - r1[0] * 1.5, y1 + 0.03, z1 - r1[1] * 1.5); b1 = (x1 + r1[0] * 1.5, y1 + 0.03, z1 + r1[1] * 1.5)
        mb.quad(a0, b0, b1, a1, 'pave_a' if (i // 6) % 2 else 'pave_b')
        # curbs (left and right)
        for sgn in (-1, 1):
            e0 = (x0 + sgn * r0[0] * 1.5, y0 + 0.03, z0 + sgn * r0[1] * 1.5)
            e1 = (x1 + sgn * r1[0] * 1.5, y1 + 0.03, z1 + sgn * r1[1] * 1.5)
            f0 = (x0 + sgn * r0[0] * 1.78, y0 + 0.11, z0 + sgn * r0[1] * 1.78)
            f1 = (x1 + sgn * r1[0] * 1.78, y1 + 0.11, z1 + sgn * r1[1] * 1.78)
            mcu.quad(e0, f0, f1, e1, 'stone_trim' if (i // 4) % 3 else 'stone_trim_d')
            mcu.quad(f0, (f0[0], y0 - 0.3, f0[2]), (f1[0], y1 - 0.3, f1[2]), f1, 'stone_trim_d')
        # stream (east, offset +4.5..+5.8, about 1.35 m below path)
        sa0 = (x0 + r0[0] * 4.4, y0 - 1.35, z0 + r0[1] * 4.4); sb0 = (x0 + r0[0] * 5.8, y0 - 1.35, z0 + r0[1] * 5.8)
        sa1 = (x1 + r1[0] * 4.4, y1 - 1.35, z1 + r1[1] * 4.4); sb1 = (x1 + r1[0] * 5.8, y1 - 1.35, z1 + r1[1] * 5.8)
        ms.quad(sa0, sb0, sb1, sa1, 'water' if (i // 7) % 2 else 'water_dark')
    mb.finalize(coll, MATS); ms.finalize(coll, MATS); mcu.finalize(coll, MATS)

# =====================================================================
# inscriptions: slabs embedded in the east cliff, 玉液泉, 斩云剑, 蛟龙石, 五岳之尊
# =====================================================================
def facing_fr(s, off):
    x, y, z, tx, tz, rx, rz = path_at(s)
    cx = x + rx * off; cz = z + rz * off
    fx, fz = -rx, -rz
    return Fr(cx, cz, math.atan2(fx, fz)), (cx, cz)

def cliff_slab(mb, s, off, text, char, base_rel=0.5, small=None, mat_face='inscr_rock', step_k=1.10):
    fr, (cx, cz) = facing_fr(s, off)
    x, y, z, tx, tz, rx, rz = path_at(s)
    n = len(text)
    step = char * step_k
    H = step * (n - 1) + char * 1.25 + 0.55
    W = char * 1.35 + 0.60
    ybot = y + base_rel
    yc = ybot + H / 2
    bf(mb, fr, 0.0, yc, 0.0, W / 2, H / 2, 0.32, mat_face)
    bf(mb, fr, 0.0, yc + H / 2 + 0.06, 0.0, W / 2 + 0.08, 0.08, 0.36, 'stone_trim_d')
    bf(mb, fr, 0.0, yc - H / 2 - 0.06, 0.0, W / 2 + 0.09, 0.09, 0.38, 'stone_trim_d')
    bf(mb, fr, -W / 2 - 0.07, yc, 0.0, 0.07, H / 2 + 0.1, 0.36, 'stone_trim_d')
    bf(mb, fr, W / 2 + 0.07, yc, 0.0, 0.07, H / 2 + 0.1, 0.36, 'stone_trim_d')
    inscr_text(mb, text, char, (0.0, yc, 0.33), fr, fr.ux(), (0, 1, 0), fr.uz(), 'text_red', vertical=True, step=step, extrude=0.03)
    if small:
        inscr_text(mb, small, char * 0.28, (-(W / 2 - 0.22), yc - 0.2, 0.33), fr, fr.ux(), (0, 1, 0), fr.uz(), 'text_red', vertical=True, step=char * 0.32, extrude=0.02)
    return fr, (cx, yc, cz)

def build_east_cliff(coll):
    mb = MB('KH_East_Cliff_Inscriptions')
    info = {}
    info['yunlu'] = cliff_slab(mb, 108.5, 8.2, '雲路先聲', 0.96, 0.45)
    info['shanhui'] = cliff_slab(mb, 115.0, 8.6, '山輝川媚', 0.96, 0.55)
    info['renjian'] = cliff_slab(mb, 121.5, 8.4, '人間天上', 0.96, 0.50)
    info['mingzhan'] = cliff_slab(mb, 129.0, 9.2, '天下名山第一', 0.86, 0.95)
    info['wuyue'] = cliff_slab(mb, 137.5, 7.0, '五嶽之尊', 0.44, 0.55, small='富波王普題')
    # '如' (李和谦 字谜, 形似如意) on a small rock face, east side around s=99
    fr, _ = facing_fr(99.0, 5.6)
    x, y, z = Poff(99.0, 5.6); y = ty(x, z)
    bf(mb, fr, 0.0, y + 1.35, 0.0, 0.62, 0.78, 0.25, 'inscr_rock')
    inscr_text(mb, '如', 0.82, (0.0, y + 1.36, 0.27), fr, fr.ux(), (0, 1, 0), fr.uz(), 'text_red', vertical=True, step=0.9, extrude=0.03)
    mb.finalize(coll, MATS)
    return info

def build_spring(coll):
    """玉液泉 — 武中奇题; 路东/南侧名泉, 泉池 + 题刻."""
    mb = MB('KH_Yuyequan')
    s = 27.0; off = 3.9
    x, y, z = Poff(s, off); y0 = ty(x, z)
    # octagonal spring basin (stone rim), sunken water
    cx, cz = x, z
    r_out, r_in = 1.65, 1.25
    for i in range(8):
        a0 = 2 * math.pi * i / 8 + math.pi / 8; a1 = 2 * math.pi * (i + 1) / 8 + math.pi / 8
        p0o = (cx + r_out * math.cos(a0), y0 + 0.30, cz + r_out * math.sin(a0))
        p1o = (cx + r_out * math.cos(a1), y0 + 0.30, cz + r_out * math.sin(a1))
        p0i = (cx + r_in * math.cos(a0), y0 + 0.30, cz + r_in * math.sin(a0))
        p1i = (cx + r_in * math.cos(a1), y0 + 0.30, cz + r_in * math.sin(a1))
        mb.quad(p0i, p1i, p1o, p0o, 'stone_trim')
        mb.quad(p0o, p1o, (p1o[0], y0 - 0.15, p1o[2]), (p0o[0], y0 - 0.15, p0o[2]), 'stone_base')
    rim = [(cx + r_in * math.cos(2 * math.pi * i / 8 + math.pi / 8), y0 + 0.30, cz + r_in * math.sin(2 * math.pi * i / 8 + math.pi / 8)) for i in range(8)]
    mb.add(rim, 'stone_trim_d')
    wpts = [(cx + (r_in - 0.03) * math.cos(2 * math.pi * i / 8 + math.pi / 8), y0 + 0.16, cz + (r_in - 0.03) * math.sin(2 * math.pi * i / 8 + math.pi / 8)) for i in range(8)]
    mb.add(list(reversed(wpts)), 'water')
    # spring spout from the east rock
    cyl(mb, cx + 1.9, cz, y0 + 0.05, y0 + 0.55, 0.32, 'stone_base', seg=6)
    rock(mb, (cx + 2.35, y0 + 0.55, cz - 0.25), (0.85, 0.75, 0.65), 'boulder_a', RNG, seg=7, rings=3)
    # 玉液泉 slab (武中奇题) facing west toward the path, just south of the basin
    sx = cx - 0.7; sz = cz + 2.55
    fr = Fr(sx, sz, -math.pi / 2.0)   # front faces west
    bf(mb, fr, 0.0, y0 + 1.42, 0.0, 0.62, 1.30, 0.17, 'inscr_rock')
    bf(mb, fr, 0.0, y0 + 2.78, 0.0, 0.67, 0.06, 0.21, 'stone_trim_d')
    bf(mb, fr, 0.0, y0 + 0.12, 0.0, 0.72, 0.12, 0.26, 'stone_base')
    inscr_text(mb, '玉液泉', 0.56, (0.0, y0 + 1.72, 0.18), fr, fr.ux(), (0, 1, 0), fr.uz(), 'text_red', vertical=True, step=0.68, extrude=0.026)
    inscr_text(mb, '武中奇', 0.16, (0.40, y0 + 1.2, 0.18), fr, fr.ux(), (0, 1, 0), fr.uz(), 'text_red', vertical=True, step=0.19, extrude=0.02)
    # small channel from basin to stream
    mb.quad((cx + 1.0, y0 + 0.08, cz), (cx + 2.3, y0 - 0.7, cz + 0.6), (cx + 2.9, y0 - 0.9, cz + 0.35), (cx + 1.0, y0 + 0.08, cz + 0.45), 'water')
    mb.finalize(coll, MATS)

def build_zhanyunjian(coll):
    """斩云剑 — 路西石笋如剑, 上刻「斩云剑」. 石笋 + 刻字面."""
    mb = MB('KH_Zhanyunjian_Spire')
    s = 69.0; off = -4.4
    x, y, z = Poff(s, off); y0 = ty(x, z)
    rock(mb, (x, y0 + 1.7, z), (1.35, 1.9, 1.25), 'boulder_b', RNG, seg=7, rings=4)
    rock(mb, (x - 0.15, y0 + 3.55, z + 0.08), (0.92, 1.25, 0.85), 'boulder_a', RNG, seg=7, rings=3)
    rock(mb, (x + 0.05, y0 + 4.85, z - 0.05), (0.48, 0.95, 0.44), 'boulder_c', RNG, seg=6, rings=3)
    rock(mb, (x + 0.12, y0 + 5.75, z), (0.22, 0.55, 0.2), 'boulder_a', RNG, seg=5, rings=2)
    # dressed inscription face on the east side, facing the path
    fr = Fr(x + 1.46, z + 0.15, math.pi / 2.0)  # faces east, in front of the spire rock
    cy = y0 + 2.55
    bf(mb, fr, 0.0, cy, 0.0, 0.54, 1.42, 0.16, 'inscr_rock')
    bf(mb, fr, 0.0, cy + 1.5, 0.0, 0.60, 0.07, 0.2, 'stone_trim_d')
    bf(mb, fr, 0.0, cy - 1.5, 0.0, 0.60, 0.07, 0.2, 'stone_trim_d')
    inscr_text(mb, '斬雲劍', 0.66, (0.0, cy + 0.02, 0.17), fr, fr.ux(), (0, 1, 0), fr.uz(), 'text_red', vertical=True, step=0.80, extrude=0.028)
    mb.finalize(coll, MATS)
    return (x + 1.46, cy, z + 0.15)

def build_jiaolong(coll):
    """蛟龙石 — 路东巨石, 纹理盘旋若龙, 上刻「蛟龙石」."""
    mb = MB('KH_Jiaolong_Boulder')
    s = 95.5; off = 3.6
    x, y, z = Poff(s, off); y0 = ty(x, z)
    rock(mb, (x, y0 + 0.75, z), (2.15, 1.55, 1.85), 'boulder_a', RNG, seg=9, rings=4)
    rock(mb, (x + 0.5, y0 + 1.35, z - 0.4), (1.2, 0.9, 1.1), 'boulder_b', RNG, seg=7, rings=3)
    # inscription face (west side, facing the path)
    fr = Fr(x - 1.55, z + 0.1, -math.pi / 2.0)
    cy = y0 + 1.48
    bf(mb, fr, 0.0, cy, 0.0, 0.56, 1.20, 0.18, 'inscr_rock')
    inscr_text(mb, '蛟龍石', 0.55, (0.0, cy, 0.19), fr, fr.ux(), (0, 1, 0), fr.uz(), 'text_red', vertical=True, step=0.68, extrude=0.026)
    mb.finalize(coll, MATS)
    return (x - 1.55, cy, z + 0.1)

def build_waterfall(coll):
    """小龙口 — 东崖两石相衔, 中喷清泉; 石峡飞泉."""
    mb = MB('KH_Xiaolongkou_Waterfall')
    s = 111.0
    x, y, z = Poff(s, 6.1); yb = ty(x, z)
    for (dx, dz, sx, sy, sz) in ((-0.95, -0.25, 1.2, 1.8, 1.1), (0.95, 0.15, 1.25, 1.9, 1.2), (0.05, 0.4, 1.0, 1.6, 0.8)):
        rock(mb, (x + dx, yb + sy * 0.55, z + dz), (sx, sy, sz), 'boulder_b', RNG, seg=7, rings=3)
    # water chute from between the rocks down into the stream
    for (k, (yy0, yy1, ww)) in enumerate(((yb + 3.25, yb + 1.8, 0.50), (yb + 1.8, yb - 0.5, 0.62), (yb - 0.5, yb - 1.35, 0.75))):
        mb.quad((x - ww, yy0, z - 0.32), (x + ww, yy0, z - 0.32), (x + ww, yy1, z - 0.52), (x - ww, yy1, z - 0.52), 'water' if k % 2 else 'water_dark')
    # pool ripple
    mb.quad((x - 1.4, yb - 1.32, z - 0.4), (x + 1.4, yb - 1.32, z - 0.4), (x + 1.4, yb - 1.32, z + 1.5), (x - 1.4, yb - 1.32, z + 1.5), 'water')
    mb.finalize(coll, MATS)

# =====================================================================
# rest stop: 2 small shophouses, benches, lamps
# =====================================================================
def build_rest(coll):
    mb = MB('KH_Rest_Stop')
    for (s, off, wdt, dep) in ((16.0, -8.2, 6.6, 4.2), (43.0, -8.8, 5.6, 3.8)):
        x, y, z = Poff(s, off); y0 = ty(x, z)
        # frame facing the path (east-ish)
        fr = Fr(x, z, math.pi / 2.0 + 0.12)
        bf(mb, fr, 0.0, y0 + 0.14, 0.0, wdt / 2 + 0.35, 0.22, dep / 2 + 0.3, 'stone_base')
        bf(mb, fr, 0.0, y0 + 0.37, 0.0, wdt / 2 + 0.25, 0.02, dep / 2 + 0.2, 'pave_b')
        bf(mb, fr, 0.0, y0 + 1.65, -0.2, wdt / 2, 1.25, dep / 2 - 0.2, 'red_wall')
        bf(mb, fr, 0.0, y0 + 0.80, dep / 2 - 0.18, wdt / 2 - 0.25, 0.46, 0.06, 'wood_dark')
        # door + windows
        for (uu, ww) in ((-wdt * 0.22, 0.85), (wdt * 0.24, 0.85)):
            bf(mb, fr, uu, y0 + 1.35, dep / 2 - 0.14, ww / 2, 0.62, 0.03, 'lattice')
            for kk in range(1, 3):
                bf(mb, fr, uu - ww / 2 + ww * kk / 3.0, y0 + 1.35, dep / 2 - 0.10, 0.02, 0.62, 0.025, 'wood_light')
        door_rect(mb, fr, -0.6, 0.6, y0 + 0.38, y0 + 2.15, dep / 2 - 0.12, leaf='window_dark', frame='wood_light', fw=0.07)
        # awning
        mb.quad(fr.p(-wdt / 2 + 0.2, y0 + 2.45, dep / 2 - 0.15), fr.p(wdt / 2 - 0.2, y0 + 2.45, dep / 2 - 0.15),
                fr.p(wdt / 2 - 0.2, y0 + 2.05, dep / 2 + 1.15), fr.p(-wdt / 2 + 0.2, y0 + 2.05, dep / 2 + 1.15), 'cloth_green')
        for uu in (-wdt / 2 + 0.25, wdt / 2 - 0.25):
            bar(mb, fr.p(uu, y0 + 2.42, dep / 2 - 0.15), fr.p(uu, y0 + 2.03, dep / 2 + 1.1), 0.025, 'wood_dark', sides=4)
        # roof
        bf(mb, fr, 0.0, y0 + 2.95, 0.0, wdt / 2 + 0.2, 0.09, dep / 2 + 0.15, 'wood_dark')
        roof_gable(mb, fr, -wdt / 2, wdt / 2, -dep / 2, dep / 2, y0 + 3.05, 1.15, ov=0.5, mat='roof_grey', mat_d='roof_grey_d',
                   mat_r='roof_ridge', ridges=12, gable_mat='red_wall', wall_top=y0 + 2.95)
    # stone benches along the path
    for (s, off) in ((19.0, -2.45), (58.0, 2.35), (86.0, -2.4), (118.0, 2.3)):
        x, y, z = Poff(s, off); yb = ty(x, z); fr = Fr(x, z, math.atan2(-path_at(s)[5], -path_at(s)[6]))
        bf(mb, fr, 0.0, yb + 0.46, 0.0, 0.95, 0.085, 0.28, 'pave_warm')
        bf(mb, fr, -0.7, yb + 0.23, 0.0, 0.15, 0.23, 0.24, 'stone_base')
        bf(mb, fr, 0.7, yb + 0.23, 0.0, 0.15, 0.23, 0.24, 'stone_base')
    # simple wooden signpost (no historical text): a direction post near the south end
    x, y, z = Poff(7.0, 2.35); yb = ty(x, z)
    bar(mb, (x, yb, z), (x, yb + 2.45, z), 0.06, 'wood_dark', sides=5)
    bf(mb, Fr(x, z, math.pi / 2), 0.0, yb + 2.15, 0.15, 0.52, 0.20, 0.045, 'wood_light')
    mb.finalize(coll, MATS)

# =====================================================================
# rocks & vegetation
# =====================================================================
def build_rocks_veg(coll):
    rng = random.Random(424242)
    mr = MB('KH_Rocks'); mb = MB('KH_Pines'); nb = NeedleBuilder(); ms = MB('KH_Shrubs'); ma = MB('KH_Autumn')
    # crag boulders around inscriptions / stream / spring / spire
    for (s, off, sc) in ((107.0, 7.0, 2.4), (110.5, 9.3, 2.9), (113.5, 6.8, 2.1), (116.5, 9.8, 3.0), (119.5, 6.9, 2.2),
                         (123.5, 9.7, 3.0), (126.5, 7.2, 2.3), (131.5, 10.5, 3.2), (134.0, 7.6, 2.0), (140.0, 6.0, 2.2),
                         (143.0, 9.4, 2.7), (104.5, 9.0, 2.6), (102.0, 6.2, 1.7), (99.0, 7.5, 2.2), (96.0, 6.6, 1.8),
                         (91.0, 5.8, 1.8), (86.5, 4.9, 1.4), (80.0, 6.0, 1.9), (74.0, 6.3, 2.0), (64.0, 5.5, 1.9),
                         (58.0, 6.2, 2.4), (52.0, 5.2, 1.8), (46.0, 5.6, 1.6), (40.0, 4.9, 1.5), (34.0, 5.0, 1.7),
                         (22.0, 6.0, 2.0), (15.0, 5.2, 1.7), (8.0, 5.5, 1.8), (2.0, 5.1, 1.6), (-5.0, 5.8, 2.0),
                         (65.0, 2.7, 1.0), (72.0, 3.0, 1.1), (60.0, 2.8, 0.9), (49.0, 2.6, 1.0), (30.0, 2.7, 0.9),
                         (12.0, 2.6, 0.9), (90.0, 2.6, 0.9), (112.0, 2.5, 0.8), (128.0, 2.7, 0.9), (138.0, 2.6, 0.9),
                         (84.0, -3.4, 1.7), (67.0, -4.0, 2.0), (57.0, -3.2, 1.9), (45.0, -3.6, 2.1), (33.0, -3.6, 1.9),
                         (20.0, -3.4, 1.8), (8.0, -3.2, 1.6), (97.0, -3.4, 1.8), (118.0, -3.4, 1.9), (131.0, -3.6, 2.0)):
        if 103.0 < s < 143.0 and 0 < off < 10.4: continue
        x, y, z = Poff(s, off); yb = ty(x, z)
        w = rng.uniform(0.75, 1.15) * sc
        rock(mr, (x, yb + sc * 0.32, z), (w, sc * 0.9, w * 0.9), rng.choice(('boulder_a', 'boulder_b', 'boulder_c')), rng, seg=7, rings=4)
    for k in range(18):
        s = rng.uniform(104, 143); off = rng.uniform(10.6, 14.0)
        x, y, z = Poff(s, off); yb = ty(x, z); sc = rng.uniform(1.8, 3.0)
        rock(mr, (x, yb + sc * 0.45, z), (sc, sc * 1.05, sc), rng.choice(('boulder_a', 'boulder_b', 'boulder_c')), rng, seg=7, rings=4)
    for k in range(40):
        s = rng.uniform(0, 150); off = rng.choice((-1, 1)) * rng.uniform(2.6, 8.0)
        x, y, z = Poff(s, off); yb = ty(x, z); sc = rng.uniform(0.35, 0.8)
        if s > 102 and off > 0 and off < 10: continue
        rock(mr, (x, yb + sc * 0.35, z), (sc, sc * 0.8, sc), rng.choice(('boulder_a', 'boulder_b', 'boulder_c')), rng, seg=5, rings=3)
    # pines on the west slope and above the east cliff
    for k in range(60):
        s = rng.uniform(2, 149); off = rng.choice((-1, 1)) * rng.uniform(3.6, 14)
        if off > 0 and 102 < s < 140: continue
        if off > 0 and off < 7.2: continue
        if off < 0 and abs(off) < 3.4: continue
        if 50 <= s <= 80 and abs(off) < 9.0: continue
        if 20 <= s <= 34 and off > 0: continue
        x, y, z = Poff(s, off); yb = ty(x, z)
        add_pine(mb, nb, x, yb, z, rng.uniform(4.3, 8.8), rng, light=(rng.random() < 0.25))
    for k in range(55):
        s = rng.uniform(0, 150); off = rng.choice((-1, 1)) * rng.uniform(8.0, 22.0)
        x, y, z = Poff(s, off); yb = ty(x, z)
        add_far_pine(mb, nb, x, yb, z, rng.uniform(4.0, 8.0), rng, rng.choice(('needles_dark', 'needles_dark', 'needles_light')))
    for k in range(10):
        s = rng.uniform(4, 146); off = rng.choice((-1, 1)) * rng.uniform(3.8, 9.0)
        if off > 0 and 102 < s < 140: continue
        x, y, z = Poff(s, off); yb = ty(x, z)
        add_autumn_tree(mb, nb, x, yb, z, rng.uniform(2.2, 3.8), rng)
    for k in range(90):
        s = rng.uniform(0, 150); off = rng.choice((-1, 1)) * rng.uniform(2.2, 12.0)
        if off > 0 and 102 < s < 140: continue
        x, y, z = Poff(s, off); yb = ty(x, z); r = rng.uniform(0.3, 0.7)
        blob(ms, (x, yb + r * 0.42, z), r, r * 0.55, r, rng.choice(('shrub_green', 'shrub_dark', 'shrub_green')), seg=5, rings=2, jitter=0.25, rng=rng, smooth=True)
    mb.finalize(coll, MATS); ms.finalize(coll, MATS); mr.finalize(coll, MATS); nb.finalize(coll, MATS, 'KH_Needles'); ma.finalize(coll, MATS)

# =====================================================================
# main
# =====================================================================
c_ground = scoll('KH_Terrain'); c_path = scoll('KH_Path'); c_ins = scoll('KH_Inscriptions'); c_rest = scoll('KH_Rest_Stop'); c_veg = scoll('KH_Vegetation')
XX, ZZ, Y = build_terrain(c_ground)
build_backdrop(c_ground); build_skirt(c_ground, XX, ZZ, Y)
build_path_stream(c_path)
ins_info = build_east_cliff(c_ins)
build_spring(c_ins)
zhan = build_zhanyunjian(c_ins)
jiao = build_jiaolong(c_ins)
build_waterfall(c_ins)
build_rest(c_rest)
build_rocks_veg(c_veg)
print('[kh] built %.1fs' % (time.time() - T0))

# world + sun
w = bpy.data.worlds.new('World_Kuaihuosanli'); SC.world = w; w.use_nodes = True
nt = w.node_tree; bg = nt.nodes['Background']
sky = nt.nodes.new('ShaderNodeTexSky'); sky.sky_type = 'MULTIPLE_SCATTERING'
sky.sun_elevation = math.radians(30.0); sky.sun_rotation = math.radians(214.0); sky.sun_disc = False
sky.altitude = 840.0; sky.air_density = 1.0; sky.aerosol_density = 1.3
nt.links.new(sky.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = 0.42
sd = bpy.data.lights.new('Sun_Kuaihuosanli', type='SUN'); sd.energy = 3.5; sd.angle = math.radians(1.5); sd.color = (1.0, 0.92, 0.80)
so = bpy.data.objects.new('Sun_Kuaihuosanli', sd); SC.collection.objects.link(so)
so.rotation_euler = Vector((0.45, 0.61, -0.64)).to_track_quat('-Z', 'Y').to_euler()

def add_cam(name, pos, tgt, fov):
    cd = bpy.data.cameras.new(name); cd.sensor_width = 36.0; cd.lens = 18.0 / math.tan(math.radians(fov) / 2.0)
    co = bpy.data.objects.new(name, cd); SC.collection.objects.link(co)
    p = (pos[0], -pos[2], pos[1]); t = (tgt[0], -tgt[2], tgt[1])
    co.location = p; co.rotation_euler = (Vector(t) - Vector(p)).to_track_quat('-Z', 'Y').to_euler()
    return co

cams = {
  'hero': ((0.2, 4.4, 63.0), (2.5, 0.8, 18.0), 56.0),
  'zhanyunjian': ((2.55, 4.2, 12.0), (zhan[0] + 0.1, 3.2, zhan[2]), 42.0),
  'yuyequan': ((2.6, 2.95, 38.6), (6.3, 0.9, 43.4), 52.0),
  'cliff': ((-0.8, 5.7, -27.5), (2.6, 1.7, -54.0), 64.0),
  'overview': ((-5.0, 15.5, 72.0), (0.0, 0.4, -12.0), 58.0),
}
for nm, (p, t, fv) in cams.items(): add_cam('Cam_' + nm, p, t, fv)

SC.render.engine = 'BLENDER_EEVEE'; SC.render.film_transparent = False
SC.view_settings.view_transform = 'AgX'
try: SC.view_settings.look = 'AgX - Medium High Contrast'
except Exception: pass
SC.view_settings.exposure = -0.55
SC.render.image_settings.file_format = 'PNG'; SC.render.image_settings.color_mode = 'RGB'
SC.render.resolution_x = 1280; SC.render.resolution_y = 720
try: SC.eevee.taa_render_samples = 32
except Exception: pass
try: SC.eevee.use_raytracing = True
except Exception: pass
SC.camera = bpy.data.objects['Cam_hero']
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'scene_kuaihuosanli.blend'))
glb_path = os.path.join(HERE, 'deliverables', 'kuaihuosanli.glb')
bpy.ops.export_scene.gltf(filepath=glb_path, export_format='GLB', export_apply=True, export_yup=True, export_cameras=False, export_lights=False)
print('[kh] exported', os.path.getsize(glb_path), '%.1fs' % (time.time() - T0))
print('[kh] landmarks', json.dumps({'zhan': zhan, 'jiao': jiao, 'yunlu': ins_info['yunlu'][1], 'wuyue': ins_info['wuyue'][1]}))
for nm in ('hero', 'zhanyunjian', 'yuyequan', 'cliff', 'overview'):
    SC.camera = bpy.data.objects['Cam_' + nm]
    SC.render.filepath = os.path.join(HERE, 'renders', 'kuaihuosanli_' + nm + '.png')
    bpy.ops.render.render(write_still=True)
    print('[kh] rendered', nm, '%.1fs' % (time.time() - T0))
print('[kh] DONE %.1fs' % (time.time() - T0))

