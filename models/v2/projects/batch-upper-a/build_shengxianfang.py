# -*- coding: utf-8 -*-
"""升仙坊 standalone 1:1 site (batch-upper-a) — archway + 紧十八 approach, cliffs, inscriptions, pines.
Local coords: +X east, +Y up, +Z south. Origin = 升仙坊 arch centre at platform floor (y=0).
"""
import bpy, math, os, sys, time, random, json
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import r2lib as L
import sitekit as K
from build_kit import MB, hex_lin, add_text_mb, bar, blob, rock, obox

T0 = time.time()
RNG = random.Random(20261219)
SC = 648.5  # local station at arch centre

# ---- local route profile (station s: 630 south steps -> 642.9 platform -> 649.85 + 紧十八stairs) ----
S_KNOTS = np.array([624.0, 630.0, 642.9, 649.85, 664.0, 667.0, 688.0, 700.0])
Y_KNOTS = np.array([-6.97, -6.97, 0.0, 0.0, 9.7635, 9.7635, 24.2535, 24.2535])
W_KNOTS = np.array([3.6, 3.6, 3.8, 4.3, 4.3, 3.9, 3.7, 3.7, 3.4, 3.2, 3.2])
W_S = np.array([624.0, 630.0, 638.0, 642.9, 649.85, 655.0, 664.0, 667.0, 675.0, 688.0, 700.0])


def y_path(s):
    return float(np.interp(s, S_KNOTS, Y_KNOTS))


def width_sf(s):
    return float(np.interp(s, W_S, W_KNOTS))


def station_sf(s):
    s = float(s)
    return (0.0, SC - s, y_path(s), 0.0, width_sf(s))


L.STATION_FN = station_sf


def terr_y(x, z):
    x = np.asarray(x, dtype=np.float64); z = np.asarray(z, dtype=np.float64)
    s = SC - z
    yp = np.interp(s, S_KNOTS, Y_KNOTS)
    w = np.interp(s, W_S, W_KNOTS)
    de = np.maximum(0.0, np.abs(x) - w * 0.5 - 1.15)
    H = np.interp(z, [-52.0, -30.0, -10.0, 6.0, 22.0], [44.0, 38.0, 32.0, 27.0, 23.0])
    t = np.clip(de / 24.0, 0.0, 1.0)
    h = H * np.power(t, 0.78)
    nb = L._fbm(x * 0.030 + 13.7, z * 0.030 - 4.2, 4, seed=1.3)
    nm = L._fbm(x * 0.090 - 2.1, z * 0.090 + 8.3, 4, seed=4.9)
    nf = L._fbm(x * 0.25 + 5.2, z * 0.25 + 1.9, 3, seed=9.2)
    grow = L._smooth(0.01, 0.25, t)
    h = h * (1.0 + 0.22 * (nb - 0.5) * grow)
    h = h + (H * 0.14) * (nm - 0.5) * L._smooth(0.05, 0.40, t)
    h = h + 1.8 * (nf - 0.5) * L._smooth(0.02, 0.20, t)
    h = h + 0.5 * np.sin(h * 0.74 + 2.4 * nb + 1.1 * nm) * L._smooth(0.05, 0.26, t)
    y = yp + h
    under = de <= 0.0
    y = np.where(under, yp - 0.42, y)
    return y, de, yp, w


# =====================================================================
# scene
# =====================================================================
c_arch = bpy.data.collections.new("Shengxianfang_Architecture"); bpy.context.scene.collection.children.link(c_arch)
c_stairs = bpy.data.collections.new("Shengxianfang_Stairs"); bpy.context.scene.collection.children.link(c_stairs)
c_ground = bpy.data.collections.new("Shengxianfang_Terrain"); bpy.context.scene.collection.children.link(c_ground)
c_bal = bpy.data.collections.new("Shengxianfang_Balustrade"); bpy.context.scene.collection.children.link(c_bal)
c_insc = bpy.data.collections.new("Shengxianfang_Inscriptions"); bpy.context.scene.collection.children.link(c_insc)
c_veg = bpy.data.collections.new("Shengxianfang_Vegetation"); bpy.context.scene.collection.children.link(c_veg)

# ---- the 升仙坊 arch (reused R2 builder, exact 2.82 x 4.6 m) ----
L.build_shengxianfang(c_arch)
print("[sf] arch", round(time.time() - T0, 1))

# ---- stairs + landings ----
mb = MB("Shengxianfang_Stairs")
K.add_landing(mb, SC, 626.0, 630.0, y_path(628.0), width_sf, RNG, nc=4)
K.add_steps(mb, SC, 630.0, 642.9, y_path, width_sf, RNG, tread=0.30)
K.add_landing(mb, SC, 642.9, 649.85, 0.0, width_sf, RNG, nc=5)
K.add_steps(mb, SC, 649.85, 664.0, y_path, width_sf, RNG, tread=0.23)
K.add_landing(mb, SC, 664.0, 667.0, 9.7635, width_sf, RNG, nc=4)
K.add_steps(mb, SC, 667.0, 688.0, y_path, width_sf, RNG, tread=0.23)
K.add_landing(mb, SC, 688.0, 700.0, 24.2535, width_sf, RNG, nc=4)
mb.finalize(c_stairs, L.MATS)
print("[sf] stairs", round(time.time() - T0, 1))

# ---- balustrades (leave gaps at the arch so the span reads cleanly? no - keep continuous like R2) ----
K.build_balustrade(c_bal, station_sf, 626.5, 699.0, RNG, name="Shengxianfang", step=1.25)
print("[sf] balustrade", round(time.time() - T0, 1))

# ---- terrain (local gorge) ----
xs = np.arange(-30.0, 30.01, 1.35)
zs = np.arange(-52.0, 22.01, 1.35)
XX, ZZ = np.meshgrid(xs, zs)
YY, DE, YP, WW = terr_y(XX, ZZ)
ss = SC - ZZ
tint = np.clip(0.86 + 0.22 * L._fbm(XX * 0.05 + 3.0, ZZ * 0.05 - 2.0, 2, seed=17.3), 0.78, 1.0)
COL = np.stack([tint, tint, tint], axis=-1)
COL = np.where((DE <= 0)[..., None], np.array([0.30, 0.30, 0.28])[None, None, :], COL)
UV = np.empty(XX.shape + (2,), dtype=np.float32)
UV[..., 0] = ss / 12.0
UV[..., 1] = (YY + 195.0) / 12.0
K.make_grid_mesh("Shengxianfang_Terrain", XX, ZZ, YY, COL, UV, c_ground)
print("[sf] terrain", round(time.time() - T0, 1))

# ---- cliff inscriptions (audit-corrected traditional text; s from research/v2/inscriptions.md) ----
imb = MB("Shengxianfang_Inscriptions")
INSC = [
    (642.0, 1, "天門雲梯", 0.74, 0.95, 4.1, 1.35),
    (639.5, -1, "天地交泰", 0.60, 0.95, 3.35, 1.15),
    (650.5, 1, "神貺崇朝", 0.60, 0.95, 3.35, 1.15),
    (659.0, 1, "飛龍岩", 0.80, 0.95, 3.55, 1.25),
    (662.0, -1, "翔鳳嶺", 0.80, 0.95, 3.55, 1.25),
    (631.0, -1, "層崖空谷", 0.70, 0.95, 3.95, 1.30),
]
for (s, side, txt, cs, y0, H, W) in INSC:
    L.add_inscription(imb, s, side, txt, cs, y0, H, W)
imb.finalize(c_insc, L.MATS)
print("[sf] inscriptions", round(time.time() - T0, 1))

# ---- vegetation (alpha-card pines) + boulders ----
mbv = MB("Shengxianfang_Pines")
msv = MB("Shengxianfang_Shrubs")
nb = L.NeedleBuilder()
rng2 = random.Random(44117)
n_near = 16
for i in range(n_near):
    s = rng2.uniform(628.5, 695.0); side = rng2.choice((-1, 1)); de = 1.4 + rng2.random() ** 1.3 * 10.5
    x = side * (width_sf(s) / 2 + 1.15 + de); z = SC - s
    y = float(terr_y(np.array([x]), np.array([z]))[0][0])
    h = rng2.uniform(4.6, 8.8)
    L.add_pine(mbv, nb, x, y, z, h, rng2, light=(rng2.random() < 0.3))
for i in range(26):
    s = rng2.uniform(628.0, 696.0); side = rng2.choice((-1, 1)); de = 8.0 + rng2.random() * 16.0
    x = side * (width_sf(s) / 2 + 1.15 + de); z = SC - s
    y = float(terr_y(np.array([x]), np.array([z]))[0][0])
    L.add_far_pine(mbv, nb, x, y, z, rng2.uniform(4.0, 8.5), rng2, rng2.choice(("needles_dark", "needles_dark", "needles_light")))
# rocks
mbr = MB("Shengxianfang_Boulders")
for i in range(18):
    s = rng2.uniform(630.0, 694.0); side = rng2.choice((-1, 1)); de = rng2.uniform(0.3, 8.0)
    x = side * (width_sf(s) / 2 + 1.15 + de); z = SC - s
    y = float(terr_y(np.array([x]), np.array([z]))[0][0])
    sy = rng2.uniform(0.35, 1.2); sx = rng2.uniform(0.4, 1.5); sz2 = rng2.uniform(0.4, 1.4)
    rock(mbr, (x, y - sy * 0.25, z), (sx, sy, sz2), rng2.choice(("boulder_a", "boulder_b", "boulder_c")), rng2, seg=6, rings=3)
mbv.finalize(c_veg, L.MATS); nb.finalize(c_veg, L.MATS); mbr.finalize(c_ground, L.MATS)
print("[sf] vegetation", round(time.time() - T0, 1))

# ---- world / sun / hero camera placeholder ----
K.setup_world_sun("Shengxianfang")
K.setup_camera((0.0, 4.2, 16.0), (0.0, 2.6, 0.0), 48)

blend = os.path.join(HERE, "scene_shengxianfang.blend")
bpy.ops.wm.save_as_mainfile(filepath=blend)
print("[sf] DONE %.1fs -> %s" % (time.time() - T0, blend))
