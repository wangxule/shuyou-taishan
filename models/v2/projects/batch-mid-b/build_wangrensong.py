# -*- coding: utf-8 -*-
"""望人松 — 拦住山东坡上的标志古松：倾斜主干 + 3 m 处斜伸下垂的「招手枝」+ 华盖树冠 + 山崖/远山.

World: +X east, +Y up, +Z south, metres.  Origin: 望人松树根基岩（y=0，海拔约 920 m）。
观景台在东南坡 y≈−4.4；树高 ~7.5 m、冠幅 ~15 m（官方 2026 古树名木：高 7.52 m，冠幅 14.8×15 m）。
"""
import math, random
import bpy
from kit import *
from build_yunbuqiao import _stairs_linear, _rail, _boxmask

ID = "wangrensong"
TREE_X, TREE_Z = 0.0, 0.0
TERRACE_Y = -4.4


# ---------------------------------------------------------------------------
# Terrain
# ---------------------------------------------------------------------------
def terrain_y(x, z):
    h = -0.30 * x - 0.18 * z
    # flattened ledge around the pine roots
    r = math.hypot(x - 0.33 * z, z + 0.15 * x) * 0.82
    m = 1.0 - smoothstep(2.8, 4.6, math.hypot(x, z))
    h = h * (1 - m) + 0.0 * m
    flat = m
    # viewing terrace
    mt = _boxmask(x, z, 8.4, 12.8, 5.3, 9.9, 0.8)
    h = h * (1 - mt) + TERRACE_Y * mt
    flat = max(flat, mt)
    # path south of the terrace
    mp = _boxmask(x, z, 9.9, 12.5, 9.9, 18.5, 0.6)
    h = h * (1 - mp) + (TERRACE_Y - 0.11 * (z - 9.9)) * mp
    flat = max(flat, mp)
    rough = 1.0 - min(1.0, flat)
    h += rough * (0.95 * (fbm(x * 0.22, z * 0.22, 4, 2.7) - 0.5) +
                  0.55 * (ridge(x * 0.58, z * 0.58, 3, 5.1) - 0.5) +
                  0.18 * (fbm(x * 1.3, z * 1.3, 2, 8.4) - 0.5))
    return h


def terrain_col(x, z, y):
    t = 0.76 + 0.28 * (fbm(x * 0.21 + 5.0, z * 0.21 + 2.0, 3, 6.7) - 0.5)
    moss = smoothstep(0.44, 0.8, fbm(x * 0.15 + 1.0, z * 0.15 + 4.0, 3, 12.3))
    r = t * (1 - 0.17 * moss); g = t * (1 + 0.01 * moss); b = t * (1 - 0.24 * moss)
    return (max(0.5, min(1.0, r)), max(0.5, min(1.0, g)), max(0.5, min(1.0, b)))


def build_terrain(coll):
    mb = MB("Terrain_Wangrensong_Slope")
    xs = [-27.0 + 0.80 * i for i in range(68)]
    zs = [-30.0 + 0.80 * j for j in range(68)]
    if xs[-1] < 27.0:
        xs.append(27.0)
    if zs[-1] < 24.0:
        zs.append(24.0)
    Y = [[terrain_y(x, z) for z in zs] for x in xs]
    for i in range(len(xs) - 1):
        for j in range(len(zs) - 1):
            p00 = (xs[i], Y[i][j], zs[j]); p01 = (xs[i], Y[i][j + 1], zs[j + 1])
            p11 = (xs[i + 1], Y[i + 1][j + 1], zs[j + 1]); p10 = (xs[i + 1], Y[i + 1][j], zs[j])
            uv = [(xs[i] / 4.2, zs[j] / 4.2), (xs[i] / 4.2, zs[j + 1] / 4.2),
                  (xs[i + 1] / 4.2, zs[j + 1] / 4.2), (xs[i + 1] / 4.2, zs[j] / 4.2)]
            cols = [terrain_col(xs[i], zs[j], Y[i][j]), terrain_col(xs[i], zs[j + 1], Y[i][j + 1]),
                    terrain_col(xs[i + 1], zs[j + 1], Y[i + 1][j + 1]), terrain_col(xs[i + 1], zs[j], Y[i + 1][j])]
            mb.quad(p00, p01, p11, p10, "terrain", smooth=True, cols=cols, uv=uv)
    mb.finalize(coll)

    # ---- distant ridge to the north-west (looking over the pine into the sky) ----
    rb = MB("Backdrop_FarRidge")
    rx = [-95.0 + 4.0 * i for i in range(33)]
    rz = [-98.0 + 3.0 * j for j in range(24)]   # -98 .. -29
    def ridge_h(x, z):
        rise = smoothstep(-30.0, -52.0, z)
        peaks = 12.0 + 36.0 * fbm(x * 0.035 + 4.2, z * 0.03 + 1.2, 4, 7.7) ** 1.4 \
                + 8.0 * fbm(x * 0.11 + 1.7, z * 0.09 + 2.2, 2, 3.9)
        return -6.0 + rise * peaks
    RY = [[ridge_h(x, z) for z in rz] for x in rx]
    for i in range(len(rx) - 1):
        for j in range(len(rz) - 1):
            p00 = (rx[i], RY[i][j], rz[j]); p01 = (rx[i], RY[i][j + 1], rz[j + 1])
            p11 = (rx[i + 1], RY[i + 1][j + 1], rz[j + 1]); p10 = (rx[i + 1], RY[i + 1][j], rz[j])
            def col(hh):
                t = max(0.0, min(1.0, 0.55 + hh * 0.015))
                return (0.60 + 0.28 * t, 0.68 + 0.24 * t, 0.76 + 0.20 * t)
            cols = [col(RY[i][j]), col(RY[i][j + 1]), col(RY[i + 1][j + 1]), col(RY[i + 1][j])]
            uv = [(rx[i] / 12.0, rz[j] / 12.0), (rx[i] / 12.0, rz[j + 1] / 12.0),
                  (rx[i + 1] / 12.0, rz[j + 1] / 12.0), (rx[i + 1] / 12.0, rz[j] / 12.0)]
            rb.quad(p00, p01, p11, p10, "terrain", smooth=True, cols=cols, uv=uv)
    rb.finalize(coll)


# ---------------------------------------------------------------------------
# The hero pine
# ---------------------------------------------------------------------------
def _poly_at(pts, t):
    """Sample a polyline (list of 3-tuples) at parameter t in [0,1] by arc length."""
    seg = []
    tot = 0.0
    for i in range(len(pts) - 1):
        dx = pts[i + 1][0] - pts[i][0]; dy = pts[i + 1][1] - pts[i][1]; dz = pts[i + 1][2] - pts[i][2]
        L = math.sqrt(dx * dx + dy * dy + dz * dz)
        seg.append((tot, L, pts[i], pts[i + 1])); tot += L
    d = t * tot
    for (s0, L, a, b) in seg:
        if d <= s0 + L or (s0, L, a, b) == seg[-1]:
            f = 0.0 if L < 1e-9 else max(0.0, min(1.0, (d - s0) / L))
            return (a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f)
    return pts[-1]


def build_hero_tree(coll):
    mb = MB("Wangrensong_HeroPine")
    nb = NeedleBuilder()
    rng = random.Random(77001)

    tp = [(0.0, -0.45, 0.0), (0.28, 0.55, 0.22), (0.66, 1.45, 0.48), (1.12, 2.35, 0.76),
          (1.62, 3.15, 1.02), (2.18, 3.85, 1.30), (2.70, 4.45, 1.52), (3.08, 5.05, 1.68),
          (3.32, 5.60, 1.76), (3.45, 6.05, 1.78)]
    radii = [0.46, 0.41, 0.36, 0.32, 0.29, 0.26, 0.23, 0.19, 0.145, 0.09]
    tube(mb, tp, radii, "bark", sides=10)
    # root flare
    for k in range(6):
        a = 2 * math.pi * k / 6 + 0.25
        tube(mb, [(0.0, 0.25, 0.0), (0.62 * math.cos(a), 0.18, 0.62 * math.sin(a)),
                  (1.42 * math.cos(a), -0.10, 1.42 * math.sin(a))],
             [0.21, 0.15, 0.045], "bark", sides=5)

    def branch(pts, r0, r1, pad_sz=2.0, npad=5, twigs=True, light_frac=0.28):
        n = len(pts)
        rr = [r0 + (r1 - r0) * (i / (n - 1)) for i in range(n)]
        tube(mb, pts, rr, "bark", sides=6)
        for k in range(npad):
            t = 0.33 + 0.67 * k / max(1, npad - 1)
            px, py, pz = _poly_at(pts, t)
            sz = pad_sz * (0.82 + 0.28 * rng.random()) * (0.86 if k == 0 else 1.0)
            add_pad(nb, (px, py + 0.24 * sz, pz), sz, rng,
                    "needles_light" if rng.random() < light_frac else "needles_dark", n=3)
            if k >= npad - 2:
                add_pad(nb, (px + rng.uniform(-0.7, 0.7), py + 0.48 * sz, pz + rng.uniform(-0.7, 0.7)),
                        sz * 0.88, rng, "needles_dark", n=2)
        if twigs:
            for tt in (0.48, 0.66, 0.84):
                px, py, pz = _poly_at(pts, tt)
                a2 = rng.uniform(0, 2 * math.pi)
                tl = pad_sz * rng.uniform(0.75, 1.15)
                ex = px + math.cos(a2) * tl; ez = pz + math.sin(a2) * tl
                ey = py + tl * rng.uniform(0.05, 0.3)
                tube(mb, [(px, py, pz), (ex, ey, ez)], [0.035, 0.014], "bark", sides=4, caps=False)
                add_pad(nb, (ex, ey + 0.3, ez), pad_sz * rng.uniform(0.68, 0.95), rng,
                        "needles_light" if rng.random() < 0.3 else "needles_dark", n=2)

    # 1) the famous drooping "welcoming arm" (from ~3.2 m, reaching SE and hanging down)
    arm = [(1.62, 3.12, 1.02), (2.50, 3.55, 1.86), (3.55, 3.86, 2.96), (4.75, 3.76, 4.06),
           (5.86, 3.12, 5.06), (6.70, 2.26, 5.80), (7.25, 1.48, 6.24), (7.48, 0.96, 6.46)]
    branch(arm, 0.205, 0.035, pad_sz=2.25, npad=8, twigs=True, light_frac=0.22)

    # 2) wide "canopy" limbs (华盖 ~15 m spread)
    limbs = [
        ([(2.18, 3.85, 1.30), (1.20, 4.60, 0.90), (-0.60, 5.02, 0.40), (-2.70, 4.92, -0.10),
          (-4.90, 4.40, -0.40), (-6.20, 3.70, -0.60)], 0.17, 0.032, 2.15, 6),
        ([(2.55, 4.30, 1.40), (2.10, 5.10, -0.40), (1.20, 5.52, -2.40), (0.20, 5.42, -4.30),
          (-0.50, 4.90, -5.60)], 0.16, 0.030, 2.05, 5),
        ([(2.75, 4.60, 1.50), (4.00, 5.20, 1.40), (5.60, 5.35, 0.90), (7.00, 4.90, 0.50),
          (7.80, 4.20, 0.10)], 0.15, 0.030, 2.0, 5),
        ([(2.90, 5.00, 1.60), (1.80, 5.60, 0.30), (0.60, 6.00, -0.90), (-0.80, 6.00, -2.10),
          (-2.40, 5.60, -3.00)], 0.14, 0.026, 1.95, 5),
        ([(2.70, 5.30, 1.60), (1.80, 5.80, 2.40), (0.40, 5.90, 3.50), (-1.10, 5.50, 4.50),
          (-2.50, 5.00, 5.20)], 0.14, 0.026, 1.95, 5),
        ([(3.05, 5.55, 1.72), (3.90, 6.10, 2.00), (4.90, 6.50, 2.30), (5.90, 6.50, 2.50),
          (6.50, 6.10, 2.60)], 0.12, 0.024, 1.85, 5),
        ([(3.10, 5.50, 1.72), (3.50, 6.20, 0.80), (3.70, 6.60, -0.20), (3.60, 6.40, -1.20)],
         0.12, 0.024, 1.85, 4),
    ]
    for pts, r0, r1, psz, npad in limbs:
        branch(pts, r0, r1, pad_sz=psz, npad=npad, twigs=True)

    # 3) top leader pads to reach ~7.5 m
    for k, (dx, dy, dz, sz) in enumerate([(0.2, 6.55, 1.85, 2.1), (1.2, 6.95, 1.5, 1.9),
                                           (3.7, 6.85, 1.9, 1.9), (2.6, 7.25, 1.6, 1.7),
                                           (3.1, 7.05, 0.9, 1.7)]):
        add_pad(nb, (dx, dy, dz), sz, rng, "needles_light" if k == 0 else "needles_dark", n=3)

    mb.finalize(coll)
    nb.finalize(coll)


# ---------------------------------------------------------------------------
# Viewing terrace, steps, rail, rocks, vegetation, backdrop
# ---------------------------------------------------------------------------
def build_terrace(coll):
    mb = MB("Terrace_Steps_Rail")
    # viewing terrace on the slope
    box(mb, 8.55, 12.65, -5.0, TERRACE_Y, 5.45, 9.85, "pave")
    box(mb, 8.45, 12.75, TERRACE_Y, TERRACE_Y + 0.10, 5.45, 9.85, "granite_warm")
    # retaining walls under the terrace edges
    box(mb, 8.35, 8.55, -6.6, TERRACE_Y, 5.3, 9.9, "granite_dark")
    box(mb, 8.55, 12.65, -6.6, TERRACE_Y, 5.25, 5.45, "granite_dark")
    # steps down from the terrace south edge
    _stairs_linear(mb, (11.2, 9.85, TERRACE_Y), (11.2, 12.6, TERRACE_Y - 1.25), 2.4, 7, "pave",
                   thick=0.14, extra=0.32)
    # path continues south
    box(mb, 9.95, 12.45, -6.9, TERRACE_Y - 1.27, 12.55, 18.4, "pave")
    # west and north parapet of the terrace (viewpoint)
    _rail(mb, [(8.62, 9.7), (8.62, 5.55)], TERRACE_Y + 0.08, h=0.92)
    _rail(mb, [(8.62, 5.55), (10.0, 5.55)], TERRACE_Y + 0.08, h=0.92)
    _rail(mb, [(12.45, 5.55), (12.62, 5.55)], TERRACE_Y + 0.08, h=0.92)
    return mb.finalize(coll)


def build_rocks(coll):
    mb = MB("Rocks_Wangrensong")
    rng = random.Random(88103)
    mats = ["cliff_plain", "granite_warm", "granite_dark", "granite"]
    # boulder ledge below / around the hero pine
    ledge = [
        (0.0, -1.6, 0.2, 3.4, 2.3, 3.0), (2.2, -2.4, 1.8, 2.2, 2.0, 2.1),
        (-2.4, -2.1, -0.6, 2.4, 2.2, 2.2), (1.2, -3.5, -1.6, 2.4, 2.1, 2.3),
        (-1.6, -3.4, 2.1, 2.2, 2.0, 2.0), (4.0, -4.0, 0.6, 2.2, 1.9, 2.0),
        (-3.8, -4.2, 1.8, 2.3, 1.8, 2.0), (-4.8, -3.8, -1.6, 2.0, 1.8, 1.8),
        (3.0, -4.6, 3.4, 2.2, 1.8, 1.9), (-2.2, -1.6, 3.2, 1.8, 1.5, 1.7),
        (6.8, -3.6, 4.6, 1.9, 1.6, 1.8), (7.6, -3.9, 1.2, 2.0, 1.6, 1.8),
    ]
    for i, (x, y, z, sx, sy, sz) in enumerate(ledge):
        rock(mb, (x, y, z), (sx, sy, sz), mats[i % 4], rng, seg=9, rings=5, smooth=False,
             jitter=0.20, yaw=rng.uniform(-0.5, 0.5))
    # scattered outcrops on the slope
    for k in range(34):
        x = rng.uniform(-24, 24); z = rng.uniform(-25, 20)
        if -6 < x < 13 and -6 < z < 12:
            continue
        if 8.3 < x < 12.8 and 5.2 < z < 10.0:
            continue
        y = terrain_y(x, z)
        s = rng.uniform(0.5, 1.8)
        rock(mb, (x, y + s * 0.35, z), (s, s * 0.75, s * 0.9), mats[k % 4], rng, seg=7, rings=4,
             smooth=False, jitter=0.24)
    return mb.finalize(coll)


def _blocked_tree(x, z):
    if -9.0 < x < 23.0 and -9.0 < z < 23.0:
        return True
    if -24.0 < x < 7.0 and -24.0 < z < 5.0:
        return True
    return False


def build_vegetation(coll):
    rng = random.Random(20812)
    mb = MB("Vegetation_Trunks")
    nb = NeedleBuilder()
    feature = [(26.0, -4.0, 8.2, True), (26.0, 14.0, 8.0, False), (18.5, -16.0, 8.5, True),
               (10.5, -18.0, 8.2, False), (-19.0, 13.0, 8.4, True), (-22.0, 0.0, 8.2, False),
               (-17.0, -10.0, 8.0, True)]
    for (x, z, h, light) in feature:
        add_simple_pine(mb, nb, x, terrain_y(x, z), z, h, rng, light=light, detail=1.15)

    count = 0; tries = 0
    while count < 14 and tries < 900:
        tries += 1
        x = rng.uniform(-25.0, 25.0); z = rng.uniform(-27.0, 22.0)
        if _blocked_tree(x, z):
            continue
        y = terrain_y(x, z)
        if y < -9.0:
            continue
        add_simple_pine(mb, nb, x, y, z, rng.uniform(4.6, 8.4), rng, light=(rng.random() < 0.26), detail=0.9)
        count += 1

    count = 0; tries = 0
    while count < 7 and tries < 500:
        tries += 1
        x = rng.uniform(-24, 24); z = rng.uniform(-26, 22)
        if _blocked_tree(x, z):
            continue
        y = terrain_y(x, z)
        add_leaf_tree(mb, nb, x, y, z, rng.uniform(4.0, 7.5), rng, spread=1.0)
        count += 1

    for (x, z, h) in [(-12.5, 12.5, 4.6), (22.0, 15.5, 4.8), (15.0, -11.5, 4.6), (4.0, -13.0, 4.8),
                      (-12.0, 4.0, 4.4), (-14.0, -4.5, 4.6)]:
        add_autumn_tree(mb, nb, x, terrain_y(x, z), z, h, rng)

    count = 0; tries = 0
    while count < 40 and tries < 600:
        tries += 1
        x = rng.uniform(-20, 20); z = rng.uniform(-24, 20)
        if _blocked_tree(x, z):
            continue
        y = terrain_y(x, z)
        s = rng.uniform(0.45, 1.05)
        mat = "leaf_green" if rng.random() < 0.6 else "leaf_dark"
        add_spray(nb, (x, y + s * 0.5, z), s * 1.15, rng.uniform(0, math.pi), mat, tilt=0.1)
        add_flat_card(nb, (x, y + s * 0.6, z), s * 1.25, rng.uniform(0, math.pi), mat, tilt=0.3)
        count += 1

    mb.finalize(coll)
    nb.finalize(coll)


CAMERAS = [
    dict(id="hero", name="望人松 · 招手枝与华盖（观景台仰观）",
         position=[10.6, -2.4, 9.3], target=[0.5, 3.6, 0.5], fov=58),
    dict(id="arm_detail", name="望人松 · 招手枝近景",
         position=[9.8, 0.6, 10.0], target=[4.2, 2.8, 4.6], fov=42),
    dict(id="wide", name="望人松与东麓远山（东南望西北）",
         position=[19.5, 1.0, 17.5], target=[0.5, 3.8, 0.5], fov=46),
    dict(id="path", name="五松亭盘路旁远眺望人松",
         position=[14.2, -1.4, 5.8], target=[0.3, 4.2, 0.3], fov=52),
    dict(id="overview", name="拦住山东坡 · 东南俯瞰",
         position=[23.0, 13.5, 21.0], target=[0.0, 3.0, 0.0], fov=52),
]


def build():
    c = new_coll("wangrensong")
    build_terrain(c)
    build_hero_tree(c)
    build_terrace(c)
    build_rocks(c)
    build_vegetation(c)
    return {"cameras": CAMERAS, "defaultCamera": "hero",
            "originNote": "局部米制坐标：+X 东、+Y 上、+Z 南。原点在望人松树根基岩（y=0，海拔约 920 m）；主干向东南倾斜，招手枝自 3 m 余高处斜伸向东南并下垂。东南侧观景台 y≈−4.4。",
            "orbit": {"target": [0.8, 3.4, 0.8], "minDistance": 2.0, "maxDistance": 120.0}}