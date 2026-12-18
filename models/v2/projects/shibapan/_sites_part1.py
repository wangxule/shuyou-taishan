
# =====================================================================
# 6. FRAMES + SMALL HELPERS
# =====================================================================
class Frame:
    def __init__(self, x, y, z, hd):
        self.x, self.y, self.z = float(x), float(y), float(z)
        a = math.radians(hd)
        self.f = (math.sin(a), -math.cos(a))
        self.r = (math.cos(a), math.sin(a))

    def p(self, u, v, w=0.0):
        return (self.x + self.r[0] * u + self.f[0] * w,
                self.y + v,
                self.z + self.r[1] * u + self.f[1] * w)

    def ux(self):
        return (self.r[0], 0.0, self.r[1])

    def uy(self):
        return (0.0, 1.0, 0.0)

    def uz(self):
        return (self.f[0], 0.0, self.f[1])


def gate_frame():
    return Frame(GATE["x"], GATE["y"], GATE["z"], _last_hd)


def arch_frame():
    s = 648.5
    x, z, y, hd, w = station(s)
    return Frame(x, y, z, hd), s


def add_pyramid(mb, c, ux, uy, uz, half, h, mat):
    """4-sided pyramid cap: square base half at c, apex at c + uy*h."""
    corners = []
    for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        corners.append((c[0] + ux[0] * half * sx + uz[0] * half * sz,
                        c[1] + ux[1] * half * sx + uz[1] * half * sz,
                        c[2] + ux[2] * half * sx + uz[2] * half * sz))
    apex = (c[0] + uy[0] * h, c[1] + uy[1] * h, c[2] + uy[2] * h)
    for i in range(4):
        mb.tri(corners[i], corners[(i + 1) % 4], apex, mat)


def add_frustum(mb, c, ux, uy, uz, a0, a1, h, mat):
    """Square tapered shaft from c (half a0) to c+uy*h (half a1)."""
    b = []
    t = []
    for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        b.append((c[0] + ux[0] * a0 * sx + uz[0] * a0 * sz,
                  c[1] + ux[1] * a0 * sx + uz[1] * a0 * sz,
                  c[2] + ux[2] * a0 * sx + uz[2] * a0 * sz))
        t.append((c[0] + uy[0] * h + ux[0] * a1 * sx + uz[0] * a1 * sz,
                  c[1] + uy[1] * h + ux[1] * a1 * sx + uz[1] * a1 * sz,
                  c[2] + uy[2] * h + ux[2] * a1 * sx + uz[2] * a1 * sz))
    for i in range(4):
        j = (i + 1) % 4
        mb.quad(b[i], b[j], t[j], t[i], mat)
    mb.quad(t[0], t[1], t[2], t[3], mat)


def add_arch_panel(mb, P, u0, v0, wdt, hgt, wcoord, mat):
    """Flat arch-shaped dark panel on a gate-face plane (P(u,v,w) returns world)."""
    hw = wdt * 0.5
    spring = hgt - hw
    n = 10
    pts = [P(u0 - hw, v0, wcoord), P(u0 + hw, v0, wcoord), P(u0 + hw, v0 + spring, wcoord)]
    for i in range(1, n):
        a = math.pi * i / n
        pts.append(P(u0 + hw * math.cos(a), v0 + spring + hw * math.sin(a), wcoord))
    pts.append(P(u0 - hw, v0 + spring, wcoord))
    cx = u0
    cy = v0 + spring * 0.55
    cpt = P(cx, cy, wcoord)
    for i in range(len(pts)):
        mb.tri(cpt, pts[i], pts[(i + 1) % len(pts)], mat)


# =====================================================================
# 7. BALUSTRADE — stone parapet + posts + green iron handrail
# =====================================================================
def build_balustrade(coll):
    mb = MB("Balustrade_Stone")
    mr = MB("Balustrade_Handrail")
    S = np.arange(0.0, 799.3, 1.4)
    vals = np.array([station(float(s)) for s in S])
    X, Z, Y, HD, W = vals[:, 0], vals[:, 1], vals[:, 2], vals[:, 3], vals[:, 4]
    n = len(S)

    def lp(i, side, o):
        a = math.radians(float(HD[i]))
        return X[i] + side * o * math.cos(a), Z[i] + side * o * math.sin(a)

    for side in (-1, 1):
        for i in range(n - 1):
            w0 = max(float(W[i]), 2.5)
            w1 = max(float(W[i + 1]), 2.5)
            oi0, oi1 = w0 / 2 + 0.02, w1 / 2 + 0.02
            oo0, oo1 = w0 / 2 + 0.34, w1 / 2 + 0.34
            xi0, zi0 = lp(i, side, oi0); xi1, zi1 = lp(i + 1, side, oi1)
            xo0, zo0 = lp(i, side, oo0); xo1, zo1 = lp(i + 1, side, oo1)
            y0 = float(Y[i]); y1 = float(Y[i + 1])
            p_ib0 = (xi0, y0 - 0.35, zi0); p_ib1 = (xi1, y1 - 0.35, zi1)
            p_it0 = (xi0, y0 + 0.50, zi0); p_it1 = (xi1, y1 + 0.50, zi1)
            p_ot0 = (xo0, y0 + 0.50, zo0); p_ot1 = (xo1, y1 + 0.50, zo1)
            p_ob0 = (xo0, y0 - 0.35, zo0); p_ob1 = (xo1, y1 - 0.35, zo1)
            mb.quad(p_ib0, p_ib1, p_it1, p_it0, "parapet" if (i // 3) % 3 else "parapet_dark")
            mb.quad(p_it0, p_it1, p_ot1, p_ot0, "coping")
            mb.quad(p_ot0, p_ot1, p_ob1, p_ob0, "parapet_dark")
            ci0 = w0 / 2 - 0.05; ci1 = w1 / 2 - 0.05
            co0 = w0 / 2 + 0.42; co1 = w1 / 2 + 0.42
            cxi0, czi0 = lp(i, side, ci0); cxi1, czi1 = lp(i + 1, side, ci1)
            cxo0, czo0 = lp(i, side, co0); cxo1, czo1 = lp(i + 1, side, co1)
            q_ib0 = (cxi0, y0 + 0.50, czi0); q_ib1 = (cxi1, y1 + 0.50, czi1)
            q_it0 = (cxi0, y0 + 0.62, czi0); q_it1 = (cxi1, y1 + 0.62, czi1)
            q_ot0 = (cxo0, y0 + 0.62, czo0); q_ot1 = (cxo1, y1 + 0.62, czo1)
            q_ob0 = (cxo0, y0 + 0.50, czo0); q_ob1 = (cxo1, y1 + 0.50, czo1)
            mb.quad(q_ib0, q_ib1, q_it1, q_it0, "coping_dark")
            mb.quad(q_it0, q_it1, q_ot1, q_ot0, "coping")
            mb.quad(q_ot0, q_ot1, q_ob1, q_ob0, "coping_dark")

        post_s = np.arange(1.4, 798.0, 2.9)
        rail_pts = []
        for s in post_s:
            x, z, y, hd, w = station(float(s))
            a = math.radians(hd)
            rx, rz = math.cos(a), math.sin(a)
            fx, fz = math.sin(a), -math.cos(a)
            o = w / 2 + 0.18
            px = x + side * o * rx; pz = z + side * o * rz
            ux = (rx, 0.0, rz); uz = (fx, 0.0, fz)
            obox(mb, (px, y + 0.70, pz), ux, (0, 1, 0), uz, 0.135, 0.22, 0.135, "coping")
            obox(mb, (px, y + 0.94, pz), ux, (0, 1, 0), uz, 0.17, 0.045, 0.17, "stone_trim")
            add_pyramid(mb, (px, y + 0.985, pz), ux, (0, 1, 0), uz, 0.175, 0.24, "coping")
            bar(mr, (px, y + 0.60, pz), (px, y + 1.02, pz), 0.024, "metal_green", sides=4)
            rail_pts.append((px, y + 1.02, pz))
        for i in range(len(rail_pts) - 1):
            bar(mr, rail_pts[i], rail_pts[i + 1], 0.034, "metal_green", sides=5)
    mb.finalize(coll, MATS)
    mr.finalize(coll, MATS)

