
# =====================================================================
# 8. VEGETATION — pines, shrubs, autumn accents
# =====================================================================
def _scatter_xz(entries):
    xs = np.empty(len(entries)); zs = np.empty(len(entries))
    for i, (s, side, de) in enumerate(entries):
        x, z, y, hd, w = station(s)
        a = math.radians(hd)
        xs[i] = x + side * math.cos(a) * (w / 2 + 1.15 + de)
        zs[i] = z + side * math.sin(a) * (w / 2 + 1.15 + de)
    yy, _, _ = terrain_field(xs, zs)
    return xs, zs, yy


def add_pine(mb, x, y, z, h, rng, light=False):
    """Layered pine: tapered trunk + 4-6 foliage pads."""
    base = y - 0.3
    n = 5
    leanx = rng.uniform(-0.17, 0.17) * h
    leanz = rng.uniform(-0.17, 0.17) * h
    r0 = 0.045 * h + 0.10
    rings = []
    for t in (0.0, 0.35, 0.68, 0.92):
        cx = x + leanx * t; cz = z + leanz * t
        cy = base + h * t
        rr = r0 * (1.0 - 0.72 * t)
        ring = []
        for k in range(n):
            a = 2 * math.pi * k / n
            ring.append((cx + math.cos(a) * rr, cy, cz + math.sin(a) * rr))
        rings.append(ring)
    for j in range(len(rings) - 1):
        for k in range(n):
            k2 = (k + 1) % n
            mb.quad(rings[j][k], rings[j][k2], rings[j + 1][k2], rings[j + 1][k], "trunk")
    mat_lo = "pine_mid" if light else "pine_dark"
    mat_hi = "pine_light" if light else "pine_mid"
    npads = 5 if h > 5 else 4
    for k in range(npads):
        t = 0.48 + 0.5 * k / (npads - 1)
        ang = rng.uniform(0, 2 * math.pi)
        rad = (1.0 - 0.55 * t) * h * 0.26 + 0.2
        cx = x + leanx * t + math.cos(ang) * rad
        cz = z + leanz * t + math.sin(ang) * rad
        cy = base + h * t + rng.uniform(-0.06, 0.06) * h
        r = h * (0.235 - 0.11 * t) + 0.25
        blob(mb, (cx, cy, cz), r, r * 0.42, r * rng.uniform(0.8, 1.15),
             mat_hi if k >= npads - 2 else mat_lo, seg=6, rings=3, jitter=0.20, rng=rng, smooth=True)
    blob(mb, (x + leanx, base + h * 1.02, z + leanz), h * 0.16 + 0.2, h * 0.13 + 0.12, h * 0.16 + 0.2,
         mat_hi, seg=5, rings=2, jitter=0.15, rng=rng, smooth=True)


def add_far_pine(mb, x, y, z, h, rng, mat):
    blob(mb, (x, y + h * 0.45, z), h * 0.24, h * 0.42, h * 0.24, mat, seg=5, rings=2, jitter=0.2, rng=rng, smooth=True)
    alt = "pine_far" if mat == "pine_mid" else "pine_mid"
    blob(mb, (x + rng.uniform(-0.3, 0.3), y + h * 0.85, z + rng.uniform(-0.3, 0.3)), h * 0.14, h * 0.30, h * 0.14, alt,
         seg=5, rings=2, jitter=0.2, rng=rng, smooth=True)


def build_vegetation(coll):
    rng = random.Random(77123)
    mb = MB("Vegetation_Pines")
    ms = MB("Vegetation_Shrubs")
    entries = []
    for k in range(170):
        s = rng.uniform(2, 797)
        side = rng.choice((-1, 1))
        de = 1.3 + (rng.random() ** 1.35) * 20.0
        entries.append((s, side, de))
    xs, zs, yy = _scatter_xz(entries)
    for i in range(len(entries)):
        h = rng.uniform(4.2, 9.5)
        add_pine(mb, float(xs[i]), float(yy[i]), float(zs[i]), h, rng, light=(rng.random() < 0.28))

    ent2 = []
    for k in range(260):
        s = rng.uniform(0, 796)
        side = rng.choice((-1, 1))
        de = 10.0 + (rng.random() ** 0.9) * 62.0
        ent2.append((s, side, de))
    x2, z2, y2 = _scatter_xz(ent2)
    for i in range(len(ent2)):
        h = rng.uniform(4.0, 9.0)
        add_far_pine(mb, float(x2[i]), float(y2[i]), float(z2[i]), h, rng, rng.choice(("pine_far", "pine_mid", "pine_far")))

    ent3 = []
    for k in range(150):
        s = rng.uniform(1, 798)
        side = rng.choice((-1, 1))
        de = 0.9 + rng.random() * 16.0
        ent3.append((s, side, de))
    x3, z3, y3 = _scatter_xz(ent3)
    for i in range(len(ent3)):
        r = rng.uniform(0.5, 1.5)
        mat = rng.choice(("shrub_green", "shrub_dark", "shrub_green", "autumn_gold", "autumn_red"))
        blob(ms, (float(x3[i]), float(y3[i]) + r * 0.45, float(z3[i])), r, r * 0.55, r, mat,
             seg=5, rings=2, jitter=0.25, rng=rng, smooth=True)

    ent4 = []
    for k in range(26):
        s = rng.uniform(30, 640)
        side = rng.choice((-1, 1))
        de = 1.6 + rng.random() * 8.0
        ent4.append((s, side, de))
    x4, z4, y4 = _scatter_xz(ent4)
    for i in range(len(ent4)):
        h = rng.uniform(2.6, 5.0)
        base = float(y4[i]) - 0.2
        bar(mb, (float(x4[i]), base, float(z4[i])), (float(x4[i]) + rng.uniform(-0.5, 0.5), base + h, float(z4[i]) + rng.uniform(-0.5, 0.5)), 0.09, "trunk", sides=4)
        for k in range(3):
            rr = rng.uniform(0.9, 1.7)
            blob(mb, (float(x4[i]) + rng.uniform(-0.8, 0.8), base + h * rng.uniform(0.65, 1.05), float(z4[i]) + rng.uniform(-0.8, 0.8)),
                 rr, rr * 0.65, rr, rng.choice(("autumn_red", "autumn_gold", "autumn_red")), seg=5, rings=2, jitter=0.25, rng=rng, smooth=True)
    mb.finalize(coll, MATS)
    ms.finalize(coll, MATS)


# =====================================================================
# 9. BOULDERS & 迎客佛
# =====================================================================
def build_rocks(coll):
    mb = MB("Boulders_Outcrops")
    rng = random.Random(5511)
    bmats = ["boulder_a", "boulder_b", "boulder_c"]
    for k in range(70):
        s = rng.uniform(2, 796); side = rng.choice((-1, 1)); de = rng.uniform(0.2, 16.0)
        x, z, y, hd, w = station(s)
        a = math.radians(hd)
        xx = x + side * math.cos(a) * (w / 2 + 1.15 + de)
        zz = z + side * math.sin(a) * (w / 2 + 1.15 + de)
        yy, _, _ = terrain_field(np.array([xx]), np.array([zz]))
        sy = rng.uniform(0.35, 1.5); sx = rng.uniform(0.45, 1.9); sz = rng.uniform(0.4, 1.6)
        rock(mb, (xx, float(yy[0]) + sy * 0.35, zz), (sx, sy, sz), rng.choice(bmats), rng, seg=6, rings=3)
    for (s, side, de, sc) in [(52, 1, 3.0, 2.6), (155, -1, 4.0, 3.0), (250, 1, 3.5, 2.8), (410, -1, 4.5, 3.2),
                               (555, 1, 3.5, 2.8), (612, -1, 3.8, 3.0), (672, 1, 4.0, 3.4), (720, -1, 5.0, 3.2), (760, 1, 4.0, 3.4)]:
        x, z, y, hd, w = station(s); a = math.radians(hd)
        xx = x + side * math.cos(a) * (w / 2 + 1.15 + de)
        zz = z + side * math.sin(a) * (w / 2 + 1.15 + de)
        yy, _, _ = terrain_field(np.array([xx]), np.array([zz]))
        rock(mb, (xx, float(yy[0]) + sc * 0.5, zz), (sc * rng.uniform(0.8, 1.1), sc * 0.85, sc * rng.uniform(0.7, 1.0)),
             rng.choice(bmats), rng, seg=7, rings=4)
    s = 707.0; side = -1.0
    x, z, y, hd, w = station(s); a = math.radians(hd)
    bx = x + side * math.cos(a) * (w / 2 + 1.15 + 9.5)
    bz = z + side * math.sin(a) * (w / 2 + 1.15 + 9.5)
    byv, _, _ = terrain_field(np.array([bx]), np.array([bz]))
    by = float(byv[0])
    rock(mb, (bx, by + 2.0, bz), (2.5, 2.6, 2.3), "boulder_a", rng, seg=7, rings=4)
    rock(mb, (bx + 0.4, by + 5.0, bz), (1.45, 1.6, 1.35), "boulder_b", rng, seg=7, rings=4)
    rock(mb, (bx + 0.6, by + 5.15, bz + 1.15), (0.42, 0.5, 0.55), "boulder_c", rng, seg=5, rings=2)
    rock(mb, (bx + 1.2, by + 6.35, bz), (1.0, 0.5, 1.0), "boulder_a", rng, seg=6, rings=3)
    mb.finalize(coll, MATS)

