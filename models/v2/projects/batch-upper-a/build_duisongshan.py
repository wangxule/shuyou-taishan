# -*- coding: utf-8 -*-
"""对松山 standalone 1:1 natural site (batch-upper-a) — twin pine-clad crags, pine sea, trail, cliff inscriptions, 对松亭.
Local coords: +X east, +Y up, +Z south. Origin = valley trail centre; y=0 at trail foot (z=45).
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
RNG = random.Random(20261221)
TRAIL_W = 2.8


def ytrail(z):
    return float(np.clip((45.0 - z) * 0.20, 0.0, 18.0))


def terrain_y(x, z):
    x = np.asarray(x, dtype=np.float64); z = np.asarray(z, dtype=np.float64)
    yt = np.clip((45.0 - z) * 0.20, 0.0, 18.0)
    d = np.maximum(0.0, np.abs(x) - 3.2)
    slope = 24.0 * np.power(1.0 - np.exp(-d / 18.0), 1.15)
    w = 46.0 * np.exp(-(((x + 30.0) / 21.0) ** 2 + ((z + 6.0) / 22.0) ** 2))
    e = 52.0 * np.exp(-(((x - 30.0) / 21.0) ** 2 + ((z + 10.0) / 22.0) ** 2))
    back = 26.0 * np.exp(-((x / 42.0) ** 2 + ((z + 52.0) / 24.0) ** 2))
    pk = (w + e + back) * L._smooth(1.0, 18.0, d)
    y = yt + slope + pk
    nb = L._fbm(x * 0.022 + 13.7, z * 0.022 - 4.2, 4, seed=1.3)
    nm = L._fbm(x * 0.075 - 2.1, z * 0.075 + 8.3, 4, seed=4.9)
    nf = L._fbm(x * 0.22 + 5.2, z * 0.22 + 1.9, 3, seed=9.2)
    g = L._smooth(2.0, 16.0, d)
    y = y * (1.0 + 0.20 * (nb - 0.5) * g)
    y = y + 7.0 * (nm - 0.5) * g + 1.8 * (nf - 0.5) * L._smooth(0.5, 4.0, d)
    y = y + 0.9 * np.sin(y * 0.72 + 2.4 * nb + 1.1 * nm) * g
    under = d <= 0.0
    y = np.where(under, yt - 0.42, y)
    return y, d, yt


# =====================================================================
c_ground = bpy.data.collections.new("Duisongshan_Terrain"); bpy.context.scene.collection.children.link(c_ground)
c_trail = bpy.data.collections.new("Duisongshan_Trail"); bpy.context.scene.collection.children.link(c_trail)
c_veg = bpy.data.collections.new("Duisongshan_Vegetation"); bpy.context.scene.collection.children.link(c_veg)
c_insc = bpy.data.collections.new("Duisongshan_Inscriptions"); bpy.context.scene.collection.children.link(c_insc)
c_structure = bpy.data.collections.new("Duisongshan_Structure"); bpy.context.scene.collection.children.link(c_structure)

# ---- terrain: twin crags + valley ----
xs = np.arange(-68.0, 68.01, 1.9)
zs = np.arange(-58.0, 58.01, 1.9)
XX, ZZ = np.meshgrid(xs, zs)
YY, DD, YT = terrain_y(XX, ZZ)
tint = np.clip(0.86 + 0.22 * L._fbm(XX * 0.05 + 3.0, ZZ * 0.05 - 2.0, 2, seed=17.3), 0.78, 1.0)
COL = np.stack([tint, tint, tint], axis=-1)
COL = np.where((DD <= 0)[..., None], np.array([0.30, 0.30, 0.28])[None, None, :], COL)
UV = np.empty(XX.shape + (2,), dtype=np.float32)
UV[..., 0] = (XX + 40.0) / 12.0
UV[..., 1] = YY / 12.0
K.make_grid_mesh("Duisongshan_Terrain", XX, ZZ, YY, COL, UV, c_ground)
print("[ds] terrain", round(time.time() - T0, 1), "ymax", round(float(YY.max()), 1))

# ---- trail paving ribbon (stone path, 2.8 m wide) ----
mb = MB("Duisongshan_Trail")
matpool = ["pave_a", "pave_b", "pave_c", "pave_warm", "pave_dark"]
zz = 42.0
while zz > -36.0:
    z1 = zz - 1.4
    ys = ytrail(zz); ys1 = ytrail(z1)
    for k in range(4):
        u0 = -0.5 + k / 4; u1 = -0.5 + (k + 1) / 4
        a0 = u0 * TRAIL_W; b0 = u1 * TRAIL_W
        mb.quad((a0, ys, zz), (b0, ys, zz), (b0, ys1, z1), (a0, ys1, z1), RNG.choice(matpool), smooth=False)
    zz = z1
mb.finalize(c_trail, L.MATS)

# ---- cliff inscriptions (audit: 松门 / 松云绝壁 / 举足腾云 at 谷口; 西崖 永居九幽) ----
def station_ds(s):
    s = float(s)
    z = 45.0 - s
    return (0.0, z, ytrail(z), 0.0, 6.4)


L.STATION_FN = station_ds
imb = MB("Duisongshan_Inscriptions")
for (s, side, txt, cs, y0, H, W) in [
    (20.0, 1, "松門", 1.05, 0.95, 3.5, 1.8),
    (30.0, 1, "舉足騰雲", 0.70, 0.95, 3.95, 1.30),
    (50.0, -1, "松雲絕壁", 0.70, 0.95, 3.95, 1.30),
    (60.0, -1, "永居九幽", 0.70, 0.95, 3.95, 1.30),
    (15.0, 1, "發育萬物峻極于天", 0.45, 0.95, 4.65, 1.05),
]:
    L.add_inscription(imb, s, side, txt, cs, y0, H, W)
imb.finalize(c_insc, L.MATS)
print("[ds] inscriptions", round(time.time() - T0, 1))

# ---- pine sea (alpha-needle pines) ----
mbv = MB("Duisongshan_Pines")
nb = L.NeedleBuilder()
rng2 = random.Random(77123)
placed = 0
tries = 0
while placed < 120 and tries < 900:
    tries += 1
    x = rng2.uniform(-46.0, 46.0); z = rng2.uniform(-38.0, 44.0)
    if abs(x) < 4.2:
        continue
    y = float(terrain_y(np.array([x]), np.array([z]))[0][0])
    if y > 82.0:
        continue
    h = rng2.uniform(4.4, 9.4)
    L.add_pine(mbv, nb, x, y, z, h, rng2, light=(rng2.random() < 0.3))
    placed += 1
placed2 = 0
tries = 0
while placed2 < 260 and tries < 800:
    tries += 1
    x = rng2.uniform(-64.0, 64.0); z = rng2.uniform(-54.0, 50.0)
    if abs(x) < 4.2:
        continue
    y = float(terrain_y(np.array([x]), np.array([z]))[0][0])
    if y > 95.0:
        continue
    L.add_far_pine(mbv, nb, x, y, z, rng2.uniform(4.4, 9.2), rng2, rng2.choice(("needles_dark", "needles_dark", "needles_light")))
    placed2 += 1
mbr = MB("Duisongshan_Boulders")
for i in range(34):
    x = rng2.uniform(-42.0, 42.0); z = rng2.uniform(-32.0, 40.0)
    if abs(x) < 2.2:
        continue
    y = float(terrain_y(np.array([x]), np.array([z]))[0][0])
    sy = rng2.uniform(0.4, 1.7); sx = rng2.uniform(0.5, 2.0); sz2 = rng2.uniform(0.45, 1.8)
    rock(mbr, (x, y - sy * 0.25, z), (sx, sy, sz2), rng2.choice(("boulder_a", "boulder_b", "boulder_c")), rng2, seg=6, rings=3)
mbv.finalize(c_veg, L.MATS); nb.finalize(c_veg, L.MATS); mbr.finalize(c_ground, L.MATS)
print("[ds] vegetation", round(time.time() - T0, 1), placed, placed2)

# ---- 对松亭: small hexagonal pavilion beside the trail (accent, not hero) ----
def add_pavilion(cx, cz):
    mbp = MB("Duisongshan_Duisongting")
    gy = float(terrain_y(np.array([cx]), np.array([cz]))[0][0])
    # stone base hexagon
    R = 2.3
    n = 6
    c0 = (cx, gy + 0.05, cz)
    top = [(cx + math.cos(math.pi / 3 * i) * R, gy + 0.42, cz + math.sin(math.pi / 3 * i) * R) for i in range(n)]
    for i in range(n):
        j = (i + 1) % n
        mbp.tri((cx, gy - 0.1, cz), top[j], top[i], "stone_base")
    mbp.add(top[::-1], "pave_b")
    # columns
    for i in range(n):
        px = cx + math.cos(math.pi / 3 * i + 0.52) * (R - 0.35)
        pz = cz + math.sin(math.pi / 3 * i + 0.52) * (R - 0.35)
        bar(mbp, (px, gy + 0.42, pz), (px, gy + 3.05, pz), 0.13, "red_column", sides=6)
    # eave ring + roof pyramid (6 sectors with upturned corners)
    eR = R + 0.7
    ey = gy + 2.95
    ap = (cx, gy + 5.15, cz)
    eave = [(cx + math.cos(math.pi / 3 * i + 0.52) * eR, ey + (0.30 if i % 1 == 0 else 0), cz + math.sin(math.pi / 3 * i + 0.52) * eR) for i in range(6)]
    mid = [(cx + math.cos(math.pi / 3 * i + 0.52) * eR * 0.55, gy + 4.25, cz + math.sin(math.pi / 3 * i + 0.52) * eR * 0.55) for i in range(6)]
    for i in range(n):
        j = (i + 1) % n
        mbp.quad(eave[i], eave[j], mid[j], mid[i], "roof_grey", smooth=True)
        mbp.tri(mid[i], mid[j], ap, "roof_grey_d", smooth=True)
        # hip ridge
        bar(mbp, eave[i], ap, 0.05, "roof_grey_d", sides=4)
    # finial
    blob(mbp, (cx, gy + 5.35, cz), 0.22, 0.28, 0.22, "roof_grey_d", seg=6, rings=2, smooth=True)
    # low stone edge blocks around base (4 gaps)
    for i in range(n):
        if i in (0, 3):
            continue
        j = (i + 1) % n
        mx = (top[i][0] + top[j][0]) * 0.5; mz = (top[i][2] + top[j][2]) * 0.5
        obox(mbp, (mx, gy + 0.68, mz), (1, 0, 0), (0, 1, 0), (0, 0, 1), 0.84, 0.26, 0.15, "parapet")
        obox(mbp, (mx, gy + 0.98, mz), (1, 0, 0), (0, 1, 0), (0, 0, 1), 0.90, 0.05, 0.19, "coping")
    mbp.finalize(c_structure, L.MATS)


add_pavilion(4.9, 9.0)
print("[ds] pavilion", round(time.time() - T0, 1))

K.setup_world_sun("Duisongshan")
K.setup_camera((0.0, 34.0, 78.0), (0.0, 30.0, -8.0), 52)
blend = os.path.join(HERE, "scene_duisongshan.blend")
bpy.ops.wm.save_as_mainfile(filepath=blend)
print("[ds] DONE %.1fs -> %s" % (time.time() - T0, blend))
