# -*- coding: utf-8 -*-
"""南天门（含摩空阁）standalone 1:1 site (batch-upper-a).
Local coords: +X east, +Y up, +Z south. Origin = 南天门 gate centre on its floor (y=0);
gate front face at z=+3.13, terrace extends north (z<0), approach stairs south (z>6.2).
"""
import bpy, math, os, sys, time, random
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import r2lib as L
import sitekit as K
from build_kit import MB, hex_lin, add_text_mb, bar, blob, rock, obox

T0 = time.time()
RNG = random.Random(20261220)
SC = 800.0  # z = SC - s (s: local station; gate centre = 799.85)


def y_path(s):
    return float(np.where(s < 793.8, (s - 793.8) * 0.69, 0.0)) if np.isscalar(s) else None


def yp_arr(s):
    return np.where(s < 793.8, (s - 793.8) * 0.69, 0.0)


def w_arr(s):
    return np.where(s < 793.8, 3.2,
                    np.where(s <= 800.0, 3.0 + 9.0 * np.clip((s - 793.8) / 6.2, 0, 1) ** 1.5, 34.0))


def station_t(s):
    s = float(s)
    return (0.0, SC - s, float(yp_arr(np.array([s]))[0]), 0.0, float(w_arr(np.array([s]))[0]))


L.STATION_FN = station_t


def terr_y(x, z):
    x = np.asarray(x, dtype=np.float64); z = np.asarray(z, dtype=np.float64)
    s = SC - z
    yp = yp_arr(s)
    w = w_arr(s)
    de = np.maximum(0.0, np.abs(x) - w * 0.5 - 1.15)
    H = np.interp(z, [-52.0, -30.0, -10.0, 4.0, 20.0, 38.0], [42.0, 40.0, 40.0, 38.0, 32.0, 27.0])
    t = np.clip(de / 26.0, 0.0, 1.0)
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
    # hill rising behind the 台地 (z < -36)
    base = np.clip((-36.0 - z) * 0.55, 0.0, 22.0) * np.clip((26.0 - np.abs(x)) / 10.0, 0.0, 1.0)
    y = y + base
    return y, de, yp, w


# =====================================================================
c_arch = bpy.data.collections.new("Nantianmen_Architecture"); bpy.context.scene.collection.children.link(c_arch)
c_stairs = bpy.data.collections.new("Nantianmen_Stairs"); bpy.context.scene.collection.children.link(c_stairs)
c_ground = bpy.data.collections.new("Nantianmen_Terrain"); bpy.context.scene.collection.children.link(c_ground)
c_bal = bpy.data.collections.new("Nantianmen_Balustrade"); bpy.context.scene.collection.children.link(c_bal)
c_veg = bpy.data.collections.new("Nantianmen_Vegetation"); bpy.context.scene.collection.children.link(c_veg)

# ---- the full 南天门 complex (城台 + 摩空阁 + 翼墙 + 关帝庙 + 台地) — reused R2 builder ----
L.build_nantianmen(c_arch)
print("[ntm] gate complex", round(time.time() - T0, 1))

# ---- approach stairs + landing + widening ramp up to the gate ----
mb = MB("Nantianmen_Stairs")
K.add_landing(mb, SC, 770.0, 774.0, float(yp_arr(np.array([774.0]))[0]), lambda s: 3.2, RNG, nc=4)
K.add_steps(mb, SC, 774.0, 793.8, lambda s: float(yp_arr(np.array([s]))[0]), lambda s: 3.2, RNG, tread=0.23)
K.add_landing(mb, SC, 793.8, 799.85, 0.0, lambda s: float(w_arr(np.array([s]))[0]), RNG, step=0.55, nc=6)
mb.finalize(c_stairs, L.MATS)
print("[ntm] stairs", round(time.time() - T0, 1))

# ---- balustrades along stairs + widening landing (stop at gate front s=799.6) ----
K.build_balustrade(c_bal, station_t, 775.0, 799.4, RNG, name="Nantianmen", step=1.2)
print("[ntm] balustrade", round(time.time() - T0, 1))

# ---- local mountain terrain ----
xs = np.arange(-44.0, 44.01, 1.5)
zs = np.arange(-52.0, 38.01, 1.5)
XX, ZZ = np.meshgrid(xs, zs)
YY, DE, YP, WW = terr_y(XX, ZZ)
ss = SC - ZZ
tint = np.clip(0.86 + 0.22 * L._fbm(XX * 0.05 + 3.0, ZZ * 0.05 - 2.0, 2, seed=17.3), 0.78, 1.0)
COL = np.stack([tint, tint, tint], axis=-1)
COL = np.where((DE <= 0)[..., None], np.array([0.30, 0.30, 0.28])[None, None, :], COL)
UV = np.empty(XX.shape + (2,), dtype=np.float32)
UV[..., 0] = ss / 12.0
UV[..., 1] = (YY + 270.0) / 12.0
K.make_grid_mesh("Nantianmen_Terrain", XX, ZZ, YY, COL, UV, c_ground)
print("[ntm] terrain", round(time.time() - T0, 1))

# ---- pine accents on the slopes + boulders ----
mbv = MB("Nantianmen_Pines")
nb = L.NeedleBuilder()
rng2 = random.Random(55221)
for i in range(16):
    side = rng2.choice((-1, 1)); z = rng2.uniform(-30.0, -4.0) if rng2.random() < 0.45 else rng2.uniform(25.0, 36.0); de = 1.6 + rng2.random() ** 1.2 * 9.5
    s = SC - z
    x = side * (float(w_arr(np.array([s]))[0]) / 2 + 1.15 + de)
    y = float(terr_y(np.array([x]), np.array([z]))[0][0])
    L.add_pine(mbv, nb, x, y, z, rng2.uniform(4.5, 8.5), rng2, light=(rng2.random() < 0.3))
for i in range(22):
    side = rng2.choice((-1, 1)); z = rng2.uniform(-34.0, -6.0) if rng2.random() < 0.5 else rng2.uniform(26.0, 36.0); de = 6.0 + rng2.random() * 15.0
    s = SC - z
    basew = float(w_arr(np.array([s]))[0]) / 2
    x = side * (basew + 1.15 + de)
    y = float(terr_y(np.array([x]), np.array([z]))[0][0])
    L.add_far_pine(mbv, nb, x, y, z, rng2.uniform(4.0, 8.0), rng2, rng2.choice(("needles_dark", "needles_dark", "needles_light")))
mbr = MB("Nantianmen_Boulders")
for i in range(16):
    side = rng2.choice((-1, 1)); z = rng2.uniform(9.0, 36.0); de = rng2.uniform(0.3, 7.0)
    s = SC - z
    x = side * (float(w_arr(np.array([s]))[0]) / 2 + 1.15 + de)
    y = float(terr_y(np.array([x]), np.array([z]))[0][0])
    sy = rng2.uniform(0.35, 1.2); sx = rng2.uniform(0.4, 1.5); sz2 = rng2.uniform(0.4, 1.4)
    rock(mbr, (x, y - sy * 0.25, z), (sx, sy, sz2), rng2.choice(("boulder_a", "boulder_b", "boulder_c")), rng2, seg=6, rings=3)
mbv.finalize(c_veg, L.MATS); nb.finalize(c_veg, L.MATS); mbr.finalize(c_ground, L.MATS)
print("[ntm] vegetation", round(time.time() - T0, 1))

K.setup_world_sun("Nantianmen")
K.setup_camera((0.0, -6.5, 18.0), (0.0, 4.6, 0.0), 46)

blend = os.path.join(HERE, "scene_nantianmen.blend")
bpy.ops.wm.save_as_mainfile(filepath=blend)
print("[ntm] DONE %.1fs -> %s" % (time.time() - T0, blend))
