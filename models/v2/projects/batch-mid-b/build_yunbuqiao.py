# -*- coding: utf-8 -*-
"""云步桥 — 单孔石拱桥 + 云桥飞瀑 + 御帐坪崖壁 + 酌泉亭.  World: +X east, +Y up, +Z south, m.

Origin: centre of bridge deck; y=0 = 桥面（海拔约 892 m）; 溪谷/潭面 y≈-2.95.
"""
import math, random
import bpy
from kit import *
import materials

ID = "yunbuqiao"

# ---------------------------------------------------------------------------
# Terrain field
# ---------------------------------------------------------------------------
PROFILE_SOUTH = [(0, -4.7), (1.8, -4.7), (2.5, -4.0), (3.4, -2.2), (4.6, -0.8), (5.6, -0.15), (7.5, 0.25),
                 (11, 2.2), (16, 4.8), (22, 8.5), (30, 14)]
PROFILE_BRIDGE = [(0, -4.5), (2.2, -4.5), (3.2, -3.8), (4.4, -2.2), (5.3, -0.8), (6.0, -0.15), (8.5, 0.45),
                  (11, 2.2), (16, 4.8), (22, 8.5), (30, 14)]
PROFILE_POOL = [(0, -3.9), (4.4, -3.9), (5.0, -3.5), (5.6, -2.6), (6.5, -1.1), (8.0, 0.3), (11, 2.2),
                (16, 4.8), (22, 8.5), (30, 14)]
PROFILE_PLATEAU = [(0, 0.35), (1.4, 0.35), (2.2, 0.8), (3.5, 1.05), (7, 1.7), (11, 3.0), (16, 5.0),
                   (22, 8.5), (30, 14)]

STAIR_X0, STAIR_Z0, STAIR_Y0 = -8.7, -2.3, 0.0
STAIR_X1, STAIR_Z1, STAIR_Y1 = -7.3, -11.4, 1.05
PAV_CX, PAV_CZ, PAV_Y = 9.9, -4.3, 0.55


def pw(d, pts):
    if d <= pts[0][0]:
        return pts[0][1]
    for i in range(len(pts) - 1):
        if d <= pts[i + 1][0]:
            a, b = pts[i], pts[i + 1]
            return a[1] + (b[1] - a[1]) * (d - a[0]) / max(1e-9, b[0] - a[0])
    return pts[-1][1]


def _boxmask(x, z, x0, x1, z0, z1, s=0.55):
    return (smoothstep(x0 - s, x0, x) * (1 - smoothstep(x1, x1 + s, x)) *
            smoothstep(z0 - s, z0, z) * (1 - smoothstep(z1, z1 + s, z)))


def _stair_proj(x, z):
    vx = STAIR_X1 - STAIR_X0
    vz = STAIR_Z1 - STAIR_Z0
    L2 = vx * vx + vz * vz
    t = ((x - STAIR_X0) * vx + (z - STAIR_Z0) * vz) / L2
    tc = max(0.0, min(1.0, t))
    px = STAIR_X0 + vx * tc
    pz = STAIR_Z0 + vz * tc
    return tc, math.hypot(x - px, z - pz)


def terrain_y(x, z):
    d = abs(x)
    hs = pw(d, PROFILE_SOUTH)
    hb = pw(d, PROFILE_BRIDGE)
    hp = pw(d, PROFILE_POOL)
    hl = pw(d, PROFILE_PLATEAU)
    if z >= 2.4:
        h = hs
    elif z >= 0.9:
        t = smoothstep(0.9, 2.4, z); h = hb * (1 - t) + hs * t
    elif z >= -2.4:
        h = hb
    elif z >= -4.2:
        t = smoothstep(-4.2, -2.4, z); h = hp * (1 - t) + hb * t
    elif z >= -11.0:
        h = hp
    elif z >= -13.6:
        t = smoothstep(-13.6, -11.0, z); h = hl * (1 - t) + hp * t
    else:
        h = hl

    flat = 0.0
    # paved landings / terraces / paths
    ms = [
        (_boxmask(x, z, -12.8, -5.95, -2.45, 2.45), 0.0),
        (_boxmask(x, z, 5.95, 10.6, -2.45, 2.45), 0.0),
        (_boxmask(x, z, 7.2, 12.7, -6.85, -2.45), PAV_Y),
        (_boxmask(x, z, -10.4, -6.2, 2.45, 16.0), 0.0),
        (_boxmask(x, z, 6.2, 10.4, 2.45, 14.0), 0.0),
        (_boxmask(x, z, -6.9, -3.0, -29.0, -12.9), 1.04),
    ]
    for m, target in ms:
        h = h * (1 - m) + target * m
        flat = max(flat, m)
    # west stair ramp
    tc, dd = _stair_proj(x, z)
    sm = (1 - smoothstep(1.35, 2.0, dd)) * smoothstep(-0.08, 0.12, tc) * (1 - smoothstep(0.96, 1.0, tc))
    h = h * (1 - sm) + (STAIR_Y0 + (STAIR_Y1 - STAIR_Y0) * tc) * sm
    flat = max(flat, sm)

    rough = 1.0 - min(1.0, flat)
    n1 = fbm(x * 0.23, z * 0.23, 4, 1.7) - 0.5
    n2 = ridge(x * 0.62, z * 0.62, 3, 4.2) - 0.5
    n3 = fbm(x * 1.4, z * 1.4, 2, 7.9) - 0.5
    h += rough * (0.85 * n1 + 0.42 * n2 * 0.8 + 0.12 * n3)
    # craggy waterfall cliff band
    cband = smoothstep(-14.2, -13.0, z) * (1 - smoothstep(-10.4, -9.6, z))
    h += rough * cband * (0.95 * ridge(x * 0.42, z * 0.42, 3, 9.1) - 0.35 + 0.4 * n3)
    return h


def terrain_col(x, z, y):
    t = 0.74 + 0.28 * (fbm(x * 0.22 + 5.0, z * 0.22 + 2.0, 3, 6.6) - 0.5)
    moss = smoothstep(0.46, 0.82, fbm(x * 0.15 + 1.0, z * 0.15 + 4.0, 3, 12.3))
    # moss stronger near the pool and on the shaded flanks
    moss = min(1.0, moss * 0.72 + 0.30 * smoothstep(-1.0, -2.5, y))
    r = t * (1.0 - 0.16 * moss)
    g = t * (1.0 + 0.01 * moss)
    b = t * (1.0 - 0.22 * moss)
    return (max(0.5, min(1.0, r)), max(0.5, min(1.0, g)), max(0.5, min(1.0, b)))


def _flat_at(x, z):
    return 1.0 if terrain_y(x, z) >= -3.2 else 0.0


# ---------------------------------------------------------------------------
# Terrain mesh
# ---------------------------------------------------------------------------
def build_terrain(coll):
    mb = MB("Terrain_Yunbuqiao_Gorge")
    xs = [(-30.0 + 0.76 * i) for i in range(80)]
    zs = [(-32.0 + 0.76 * j) for j in range(75)]
    if xs[-1] < 30.0:
        xs.append(30.0)
    if zs[-1] < 24.0:
        zs.append(24.0)
    Y = [[terrain_y(x, z) for z in zs] for x in xs]
    for i in range(len(xs) - 1):
        for j in range(len(zs) - 1):
            p00 = (xs[i], Y[i][j], zs[j])
            p01 = (xs[i], Y[i][j + 1], zs[j + 1])
            p11 = (xs[i + 1], Y[i + 1][j + 1], zs[j + 1])
            p10 = (xs[i + 1], Y[i + 1][j], zs[j])
            uv = [(xs[i] / 4.0, zs[j] / 4.0), (xs[i] / 4.0, zs[j + 1] / 4.0),
                  (xs[i + 1] / 4.0, zs[j + 1] / 4.0), (xs[i + 1] / 4.0, zs[j] / 4.0)]
            cols = [terrain_col(xs[i], zs[j], Y[i][j]), terrain_col(xs[i], zs[j + 1], Y[i][j + 1]),
                    terrain_col(xs[i + 1], zs[j + 1], Y[i + 1][j + 1]), terrain_col(xs[i + 1], zs[j], Y[i + 1][j])]
            mb.quad(p00, p01, p11, p10, "terrain", smooth=True, cols=cols, uv=uv)
    return mb.finalize(coll)


# ---------------------------------------------------------------------------
# Water: pool + stream, plateau stream, waterfall sheets, foam, mist
# ---------------------------------------------------------------------------
def build_water(coll):
    mb = MB("Water_Pool_Stream")
    # pool + downstream stream rows
    rows = []
    z = -10.9
    while z < 22.0:
        if z < -2.4:
            hw = 5.35 if z > -9.5 else 4.3
            y = -2.95
        elif z < 2.4:
            hw = 4.4
            y = -2.95
        else:
            hw = 3.2 - 0.03 * (z - 2.4)
            y = -2.95 - 0.05 * (z - 2.4)
        rows.append((z, hw, y))
        z += 0.9
    nx = 6
    for r in range(len(rows) - 1):
        z0, hw0, y0 = rows[r]
        z1, hw1, y1 = rows[r + 1]
        for j in range(nx):
            u0 = -1 + 2 * j / nx
            u1 = -1 + 2 * (j + 1) / nx
            a = (u0 * hw0, y0, z0); b = (u1 * hw0, y0, z0)
            c = (u1 * hw1, y1, z1); d = (u0 * hw1, y1, z1)
            uv = [(a[0] / 4.0, a[2] / 4.0), (b[0] / 4.0, b[2] / 4.0),
                  (c[0] / 4.0, c[2] / 4.0), (d[0] / 4.0, d[2] / 4.0)]
            quad_h(mb, a, b, c, d, "water", (0, 1, 0), smooth=True, uv=uv)
    # upper stream on the plateau (above the fall lip)
    for r in range(18):
        za = -31.5 + r * 1.05
        zb = za + 1.05
        ha = 1.25 + 0.7 * smoothstep(-31.5, -13.2, za)
        hb = 1.25 + 0.7 * smoothstep(-31.5, -13.2, zb)
        ya = 0.66; yb = 0.64
        a = (-ha, ya, za); b = (ha, ya, za); c = (hb, yb, zb); d = (-hb, yb, zb)
        uv = [(a[0] / 3.5, a[2] / 3.5), (b[0] / 3.5, b[2] / 3.5), (c[0] / 3.5, c[2] / 3.5), (d[0] / 3.5, d[2] / 3.5)]
        quad_h(mb, a, b, c, d, "water", (0, 1, 0), smooth=True, uv=uv)
    mb.finalize(coll)

    # ---- waterfall sheets ----
    fb = MB("Waterfall_Yunqiao")

    def ribbon(cx, wtop, wbot, ztop, zbot, ytop, ybot, nx=8, ny=12, u_off=0.0, u_scale=1.0,
               bulge=0.32, seed=0.0, dip=0.10):
        grid = []
        for i in range(ny + 1):
            t = i / ny
            y = ytop + (ybot - ytop) * (t ** 1.07)
            z = ztop + (zbot - ztop) * (t ** 0.92)
            w = wtop + (wbot - wtop) * t
            row = []
            for j in range(nx + 1):
                u = j / nx * 2 - 1
                x = cx + u * w + 0.24 * math.sin(2.0 * t + seed * 1.7) * u
                zz = z + bulge * (1 - u * u) * (0.3 + 0.7 * t)
                yy = y - dip * (1 - u * u) * math.sin(math.pi * t)
                row.append((x, yy, zz))
            grid.append(row)
        for i in range(ny):
            for j in range(nx):
                a = grid[i][j]; b = grid[i][j + 1]; c = grid[i + 1][j + 1]; d = grid[i + 1][j]
                u0 = (j / nx) * u_scale + u_off
                u1 = ((j + 1) / nx) * u_scale + u_off
                v0 = 1 - i / ny
                v1 = 1 - (i + 1) / ny
                fb.quad(a, b, c, d, "waterfall", smooth=True,
                        uv=[(u0, v0), (u1, v0), (u1, v1), (u0, v1)])

    # main fall, then side cascades (wide fan like the official photo)
    ribbon(-0.9, 2.3, 3.2, -12.65, -10.45, 0.68, -2.90, nx=10, ny=14, u_off=0.0, u_scale=1.0, bulge=0.42, seed=0.3)
    ribbon(-0.55, 1.4, 2.1, -12.7, -10.65, 0.68, -2.90, nx=8, ny=12, u_off=0.35, u_scale=0.7, bulge=0.55, seed=1.7)
    ribbon(-4.8, 0.7, 1.1, -12.9, -10.7, 0.60, -2.92, nx=5, ny=10, u_off=0.62, u_scale=0.6, bulge=0.3, seed=2.4)
    ribbon(2.6, 0.36, 0.62, -12.7, -10.65, 0.62, -2.92, nx=4, ny=10, u_off=1.2, u_scale=0.55, bulge=0.3, seed=3.1)
    ribbon(-6.2, 0.35, 0.6, -13.0, -11.0, 0.52, -2.95, nx=4, ny=9, u_off=0.15, u_scale=0.4, bulge=0.22, seed=4.2)
    fb.finalize(coll)

    # ---- foam patches ----
    fm = MB("Foam_Pool")
    def foam_quad(cx, cz, w, d, y, uvx=2.2, uvy=1.5):
        a = (cx - w / 2, y, cz - d / 2); b = (cx + w / 2, y, cz - d / 2)
        c = (cx + w / 2, y, cz + d / 2); dd = (cx - w / 2, y, cz + d / 2)
        uv = [(0, 0), (uvx, 0), (uvx, uvy), (0, uvy)]
        quad_h(fm, a, b, c, dd, "foam", (0, 1, 0), smooth=False, uv=uv)
    foam_quad(-0.8, -9.8, 6.0, 2.2, -2.915, 2.0, 0.9)
    foam_quad(-0.3, -10.1, 3.4, 1.5, -2.905, 1.2, 0.6)
    foam_quad(-4.6, -10.0, 1.5, 1.3, -2.91, 0.6, 0.5)
    fm.finalize(coll)

    # (mist billboards removed: they washed out the waterfall in the hero view)


# ---------------------------------------------------------------------------
# Stone arch bridge 云步桥 (L 12.2 m, W 4.35 m, single span 11.8 m)
# ---------------------------------------------------------------------------
def build_bridge(coll):
    mb = MB("Yunbu_Bridge_StoneArch")
    hw = 2.175
    span = 5.9
    R = 9.41
    yc = -10.23
    th = math.asin(span / R)
    N = 30
    phis = [-th + 2 * th * i / N for i in range(N + 1)]
    itr = [(R * math.sin(p), yc + R * math.cos(p)) for p in phis]

    # spandrel walls (front/back) as strips from the extrados to the deck
    for side in (1, -1):
        z = side * hw
        for i in range(N):
            x0, y0 = itr[i]; x1, y1 = itr[i + 1]
            quad_h(mb, (x0, y0, z), (x1, y1, z), (x1, 0.0, z), (x0, 0.0, z), "granite", (0, 0, side))
        # abutments
        xa, xb = (span, 6.1) if side > 0 else (-6.1, -span)
        box(mb, xa, xb, -3.8, 0.0, -hw, hw, "granite_dark")

    # arch ring band, proud of the wall, + intrados soffit
    for side in (1, -1):
        zf = side * (hw + 0.075)
        for i in range(N):
            p0 = itr[i]; p1 = itr[i + 1]
            q0 = ((R + 0.50) * math.sin(phis[i]), yc + (R + 0.50) * math.cos(phis[i]))
            q1 = ((R + 0.50) * math.sin(phis[i + 1]), yc + (R + 0.50) * math.cos(phis[i + 1]))
            quad_h(mb, (p0[0], p0[1], zf), (p1[0], p1[1], zf), (q1[0], q1[1], zf), (q0[0], q0[1], zf),
                   "granite_warm", (0, 0, side))
            # inner lip of the band (faces the opening)
            quad_h(mb, (p0[0], p0[1], side * hw), (p1[0], p1[1], side * hw),
                   (p1[0], p1[1], zf), (p0[0], p0[1], zf), "granite_warm",
                   (-p0[0], yc - p0[1], 0.0))
            # outer lip
            quad_h(mb, (q0[0], q0[1], zf), (q1[0], q1[1], zf),
                   (q1[0], q1[1], side * hw), (q0[0], q0[1], side * hw), "granite_warm",
                   (q0[0], q0[1] - yc, 0.0))
        # bottom return at z wall to proud band, hidden but closes gap cleanly

    # keystone (single, spans both faces, slightly proud)
    box(mb, -0.32, 0.32, -0.90, -0.23, -(hw + 0.10), hw + 0.10, "granite_warm")

    # intrados soffit
    for i in range(N):
        p0 = itr[i]; p1 = itr[i + 1]
        quad_h(mb, (p0[0], p0[1], -hw), (p1[0], p1[1], -hw), (p1[0], p1[1], hw), (p0[0], p0[1], hw),
               "granite_dark", (-p0[0], yc - p0[1], 0.0))

    # deck top
    nxd = 20
    for i in range(nxd):
        x0 = -6.1 + 12.2 * i / nxd
        x1 = -6.1 + 12.2 * (i + 1) / nxd
        quad_h(mb, (x0, 0.0, -hw), (x1, 0.0, -hw), (x1, 0.0, hw), (x0, 0.0, hw), "pave", (0, 1, 0))

    # parapets: posts + solid panels + cap rails
    post_x = [-5.62, -2.86, 0.0, 2.86, 5.62]
    for side in (1, -1):
        zc = side * (hw - 0.21)
        box(mb, -5.78, 5.78, 0.0, 0.16, zc - 0.15, zc + 0.15, "granite_warm")
        for k in range(len(post_x) - 1):
            xa = post_x[k] + 0.20
            xb = post_x[k + 1] - 0.20
            box(mb, xa, xb, 0.16, 0.80, zc - 0.085, zc + 0.085, "granite")
            # carved recess panel frame (subtle raised border)
            box(mb, xa + 0.12, xb - 0.12, 0.26, 0.70, zc - 0.105, zc + 0.105, "granite_warm")
        box(mb, -5.78, 5.78, 0.80, 0.92, zc - 0.12, zc + 0.12, "granite_warm")
        box(mb, -5.78, 5.78, 0.92, 1.00, zc - 0.165, zc + 0.165, "granite_warm")
        for px in post_x:
            box(mb, px - 0.165, px + 0.165, 0.0, 1.14, zc - 0.165, zc + 0.165, "granite")
            box(mb, px - 0.21, px + 0.21, 1.14, 1.22, zc - 0.21, zc + 0.21, "granite_warm")
            cyl(mb, px, zc, 1.22, 1.34, 0.13, "granite_warm", seg=8, rtop=0.075)
            blob(mb, (px, 1.39, zc), 0.085, 0.085, 0.085, "granite_warm", seg=6, rings=2, jitter=0.02)

    # a few voussoir joint lines on the ring band (thin darker blocks) for legibility
    for side in (1, -1):
        zf = side * (hw + 0.085)
        for i in range(3, N - 2, 3):
            p = itr[i]
            q = ((R + 0.5) * math.sin(phis[i]), yc + (R + 0.5) * math.cos(phis[i]))
            mx = (p[0] + q[0]) / 2; my = (p[1] + q[1]) / 2
            ex = q[0] - p[0]; ey = q[1] - p[1]
            L = math.hypot(ex, ey)
            if L < 0.05:
                continue
            tux = (ex / L, ey / L, 0.0)       # along the band (arc direction, in x-y plane)
            tuy = (ey / L, -ex / L, 0.0)      # across the band (radial)
            obox(mb, (mx, my, zf), tux, tuy, (0, 0, 1), 0.018, 0.27, 0.012, "granite_dark")
    return mb.finalize(coll)


# ---------------------------------------------------------------------------
# Paving, stairs, railings
# ---------------------------------------------------------------------------
def _stairs_linear(mb, p0, p1, width, n, mat="pave", thick=0.16, extra=0.35):
    dx = p1[0] - p0[0]; dz = p1[1] - p0[1]
    L = math.hypot(dx, dz)
    ux = (dx / L, 0.0, dz / L); uz = (-dz / L, 0.0, dx / L)
    for i in range(n):
        cxx = p0[0] + dx * (i + 0.5) / n
        czz = p0[1] + dz * (i + 0.5) / n
        top = p0[2] + (p1[2] - p0[2]) * (i + 1) / n
        obox(mb, (cxx, top - (thick + extra) / 2, czz), ux, (0, 1, 0), uz,
             L / n / 2 + 0.015, (thick + extra) / 2, width / 2, mat)


def _rail(mb, pts, y0, h=0.95, mat="granite_warm", post_every=1.7):
    # simple stone posts + top/mid rails along a polyline (x,z)
    for k in range(len(pts) - 1):
        x0, z0 = pts[k]; x1, z1 = pts[k + 1]
        dx = x1 - x0; dz = z1 - z0
        L = math.hypot(dx, dz)
        if L < 0.05:
            continue
        ux = (dx / L, 0, dz / L); uz = (-dz / L, 0, dx / L)
        nsub = max(1, int(round(L / post_every)))
        for s in range(nsub + 1):
            t = s / nsub
            px = x0 + dx * t; pz = z0 + dz * t
            box(mb, px - 0.11, px + 0.11, y0, y0 + h + 0.12, pz - 0.11, pz + 0.11, mat)
            blob(mb, (px, y0 + h + 0.16, pz), 0.10, 0.07, 0.10, mat, seg=6, rings=2, jitter=0.01)
        for yy, th in ((y0 + h - 0.07, 0.10), (y0 + h * 0.45, 0.07)):
            obox(mb, ((x0 + x1) / 2, yy, (z0 + z1) / 2), ux, (0, 1, 0), uz, L / 2, th / 2, 0.055, mat)


def build_paving_and_stairs(coll):
    mb = MB("Paving_Stairs_Railings")
    # west / east bridge landings
    box(mb, -12.6, -6.1, -0.35, 0.03, -2.2, 2.2, "pave")
    box(mb, 6.1, 10.4, -0.35, 0.03, -2.2, 2.2, "pave")
    # south continuation of the path on the west bank
    box(mb, -10.2, -7.6, -0.35, 0.03, 2.2, 14.0, "pave")
    # narrow kerbs along landings
    for (xa, xb) in ((-12.6, -6.1), (6.1, 10.4)):
        box(mb, xa, xb, 0.03, 0.16, -2.32, -2.2, "granite_dark")
        box(mb, xa, xb, 0.03, 0.16, 2.2, 2.32, "granite_dark")
    # pavilion terrace (terrain flattened at 0.55)
    box(mb, 7.25, 12.65, 0.2, 0.55, -6.8, -2.15, "pave")
    # steps up to terrace from east landing
    _stairs_linear(mb, (9.6, -2.15, 0.03), (9.6, -3.05, 0.55), 2.3, 3, "pave", thick=0.14, extra=0.3)
    # west stair to the plateau
    _stairs_linear(mb, (STAIR_X0, STAIR_Z0, 0.02), (STAIR_X1, STAIR_Z1, STAIR_Y1), 2.25, 8,
                   "pave", thick=0.15, extra=0.35)
    # stair cheek walls
    for s in (-1, 1):
        off = s * 1.22
        p0 = (STAIR_X0 + off * 0.75, STAIR_Z0, 0.1)
        p1 = (STAIR_X1 + off * 0.75, STAIR_Z1, STAIR_Y1 + 0.15)
        # a sloped box (use tube square-ish)
        tube(mb, [p0, ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2), p1],
             [0.16, 0.18, 0.16], "granite_dark", sides=4, smooth=False)
    # plateau path (terrain flattened 1.04)
    box(mb, -6.9, -3.0, 0.7, 1.04, -29.0, -12.9, "pave")
    # small landing where the west stairs meet the plateau
    box(mb, -8.2, -4.2, 0.7, 1.05, -13.8, -11.9, "pave")

    # red safety railing along the cliff rim (like the official photo)
    rail = "redcol"
    rim_pts = [(-6.6, -12.95), (-2.6, -13.1), (2.2, -13.15), (5.7, -12.9)]
    for k in range(len(rim_pts) - 1):
        x0, z0 = rim_pts[k]; x1, z1 = rim_pts[k + 1]
        dx = x1 - x0; dz = z1 - z0
        L = math.hypot(dx, dz)
        nsub = max(2, int(L / 1.15))
        for s in range(nsub + 1):
            t = s / nsub
            px = x0 + dx * t; pz = z0 + dz * t
            py = 1.04
            cyl(mb, px, pz, py, py + 1.05, 0.035, rail, seg=6)
            blob(mb, (px, py + 1.08, pz), 0.06, 0.05, 0.06, rail, seg=6, rings=2)
        for yy in (1.78, 1.42):
            tube(mb, [(x0, yy, z0), (x1, yy, z1)], 0.028, rail, sides=4)

    # stone rail on the south edge of the pavilion terrace
    _rail(mb, [(7.35, -1.45), (12.5, -1.45)], 0.55, h=0.9)
    _rail(mb, [(12.6, -2.0), (12.6, -6.7)], 0.55, h=0.9)
    # stone rail at the plateau overlook (both sides of the path)
    _rail(mb, [(-2.4, -13.35), (-1.2, -13.45)], 1.04, h=0.85)

    return mb.finalize(coll)


# ---------------------------------------------------------------------------
# 酌泉亭 (square grey-tile pavilion on the east terrace)
# ---------------------------------------------------------------------------
def build_pavilion(coll):
    mb = MB("Zhuoquan_Pavilion")
    cx, cz = PAV_CX, PAV_CZ
    # plinth + floor
    box(mb, cx - 2.35, cx + 2.35, 0.5, 0.66, cz - 2.35, cz + 2.35, "granite_dark")
    box(mb, cx - 2.1, cx + 2.1, 0.66, 0.74, cz - 2.1, cz + 2.1, "pave")
    # 4 columns with stone drum bases
    hx = 1.55
    for sx in (-1, 1):
        for sz in (-1, 1):
            px = cx + sx * hx; pz = cz + sz * hx
            cyl(mb, px, pz, 0.74, 0.98, 0.21, "granite_dark", seg=10)
            cyl(mb, px, pz, 0.98, 3.62, 0.155, "redcol", seg=10)
            cyl(mb, px, pz, 3.62, 3.75, 0.20, "redcol", seg=10)
    # lintel beams
    for zz in (cz - hx, cz + hx):
        box(mb, cx - hx - 0.24, cx + hx + 0.24, 3.48, 3.70, zz - 0.105, zz + 0.105, "redcol")
    for xx in (cx - hx, cx + hx):
        box(mb, xx - 0.105, xx + 0.105, 3.48, 3.70, cz - hx - 0.24, cz + hx + 0.24, "redcol")
    # low benches between columns (three sides)
    for (x0, x1, z0, z1) in [(cx - hx + 0.05, cx + hx - 0.05, cz - hx - 0.15, cz - hx + 0.09),
                              (cx - hx - 0.15, cx - hx + 0.09, cz - hx, cz + hx),
                              (cx + hx - 0.09, cx + hx + 0.15, cz - hx, cz + hx)]:
        box(mb, x0, x1, 1.02, 1.12, z0, z1, "granite_warm")
        box(mb, x0 + 0.06, x1 - 0.06, 0.86, 1.02, z0 + 0.04, z1 - 0.04, "redcol")
    # roof: 4 curved-ish slopes (eave ring -> mid ring -> apex), grey tile material
    e = 2.85
    ye = 3.72
    corner = [(cx + e, ye + 0.30, cz + e), (cx - e, ye + 0.30, cz + e),
              (cx - e, ye + 0.30, cz - e), (cx + e, ye + 0.30, cz - e)]
    mid = [(cx + 1.42, ye + 0.78, cz + 1.42), (cx - 1.42, ye + 0.78, cz + 1.42),
           (cx - 1.42, ye + 0.78, cz - 1.42), (cx + 1.42, ye + 0.78, cz - 1.42)]
    apex = (cx, ye + 1.62, cz)
    # eave soffit board
    box(mb, cx - e + 0.5, cx + e - 0.5, ye - 0.12, ye + 0.02, cz - e + 0.5, cz + e - 0.5, "redcol")
    for k in range(4):
        a = corner[k]; b = corner[(k + 1) % 4]
        m0 = mid[k]; m1 = mid[(k + 1) % 4]
        quad_h(mb, a, b, m1, m0, "roof", (0, 1, 0), smooth=True)
        tri_h(mb, m0, m1, apex, "roof", (0, 1, 0), smooth=True)
        # hip ridges
        tube(mb, [a, m0, apex], [0.075, 0.06, 0.045], "granite_warm", sides=5)
        # eave edge
        tube(mb, [a, b], 0.075, "granite_warm", sides=5)
        # little upturned corner tip
        tip = (a[0] + (a[0] - cx) * 0.12, a[1] + 0.16, a[2] + (a[2] - cz) * 0.12)
        tube(mb, [a, tip], [0.075, 0.028], "granite_warm", sides=5)
    # finial
    cyl(mb, cx, cz, ye + 1.58, ye + 1.92, 0.16, "granite_warm", seg=10, rtop=0.09)
    blob(mb, (cx, ye + 2.02, cz), 0.14, 0.15, 0.14, "granite_warm", seg=8, rings=3, jitter=0.02)
    cyl(mb, cx, cz, ye + 2.14, ye + 2.42, 0.035, "granite_warm", seg=8)

    # plaque 酌泉亭 (name from stop description; traditional right-to-left ordering)
    pz = cz + hx + 0.16
    box(mb, cx - 0.82, cx + 0.82, 3.14, 3.72, pz - 0.045, pz + 0.045, "plaque_dark")
    box(mb, cx - 0.88, cx + 0.88, 3.09, 3.17, pz - 0.055, pz + 0.055, "text_gold")
    for i, ch in enumerate("亭泉酌"):  # right-to-left reads 酌泉亭
        add_text_mb(mb, ch, 0.34, (cx - 0.52 + i * 0.52, 3.43, pz + 0.055),
                    (1, 0, 0), (0, 1, 0), (0, 0, 1), "text_gold", font=FONT_KAI, extrude=0.012)

    return mb.finalize(coll)


# ---------------------------------------------------------------------------
# Rocks / boulders around the pool and cliff
# ---------------------------------------------------------------------------
def build_rocks(coll):
    mb = MB("Rocks_Yunbuqiao")
    rng = random.Random(8821)
    mats = ["cliff_plain", "granite_warm", "granite_dark", "granite"]
    # (cx, cy, cz, sx, sy, sz, scale_smooth, yaw)
    rocks = [
        (-4.7, -2.55, -9.7, 2.3, 2.1, 2.1), (4.7, -2.45, -9.4, 2.2, 1.9, 2.0),
        (-2.6, -2.4, -10.3, 1.0, 1.25, 1.1), (2.5, -2.5, -10.15, 1.0, 1.15, 1.0),
        (-6.9, -0.3, -10.2, 3.0, 3.1, 2.8), (8.6, -0.6, -10.0, 2.5, 2.8, 2.4),
        (-8.5, 1.4, -12.2, 2.8, 3.0, 2.6), (8.3, 1.2, -12.3, 2.7, 3.0, 2.5),
        (-10.5, 2.9, -13.8, 3.0, 3.0, 2.8), (10.2, 2.5, -13.9, 2.8, 3.0, 2.8),
        (-13.8, 1.0, 0.8, 2.2, 2.2, 2.0),
        (-11.8, 0.6, -10.0, 2.2, 2.4, 2.0), (11.6, 0.4, -10.4, 2.2, 2.5, 2.0),
        (-13.4, 2.4, -14.6, 3.0, 3.0, 2.6), (13.0, 2.2, -14.8, 3.0, 2.8, 2.5),
        (-8.0, 4.0, -15.5, 2.3, 2.0, 2.0), (8.6, 4.2, -15.5, 2.2, 2.0, 2.0),
        (14.5, 2.9, -17.5, 2.6, 2.7, 2.2), (-15.0, 3.2, -17.0, 2.5, 2.6, 2.2),
        (-11.5, -1.6, 7.5, 1.8, 1.5, 1.6),
    ]
    for i, (cx, cy, cz, sx, sy, sz) in enumerate(rocks):
        rock(mb, (cx, cy, cz), (sx, sy, sz), mats[i % len(mats)], rng, seg=8, rings=4,
             smooth=False, jitter=0.20, yaw=rng.uniform(-0.5, 0.5))
    # small pebble field in the stream and along the bank
    for k in range(40):
        x = rng.uniform(-8, 8); z = rng.uniform(-11.5, 16)
        y = terrain_y(x, z)
        if y < -2.9:
            continue
        s = rng.uniform(0.25, 0.7)
        rock(mb, (x, y + s * 0.25, z), (s, s * 0.75, s * 0.8), mats[k % 3], rng, seg=6, rings=3,
             smooth=False, jitter=0.25)
    return mb.finalize(coll)


# ---------------------------------------------------------------------------
# Inscription rocks / tablets
# ---------------------------------------------------------------------------
def _inscr_slab(mb, cx, cy, cz, w, h, yaw=0.0, thick=0.5, face_mat="inscr", tilt=0.0):
    """A blocky inscription slab facing +Z (south), rotated about Y by yaw (radians)."""
    ca, sa = math.cos(yaw), math.sin(yaw)
    ux = (ca, 0, -sa)   # along the slab (screen right)
    uz = (sa, 0, ca)    # slab normal, toward south-ish
    # box: width w along ux, height h, thickness thick along uz
    c = (cx, cy, cz)
    obox(mb, c, ux, (0, 1, 0), uz, w / 2, h / 2, thick / 2, face_mat)
    # a slightly lighter inset face plane just in front
    f = 0.02
    a = (cx - ux[0] * w * 0.42 + uz[0] * (thick / 2 + f), cy - h * 0.42, cz - ux[2] * w * 0.42 + uz[2] * (thick / 2 + f))
    b = (cx + ux[0] * w * 0.42 + uz[0] * (thick / 2 + f), cy - h * 0.42, cz + ux[2] * w * 0.42 + uz[2] * (thick / 2 + f))
    cc = (b[0], cy + h * 0.42, b[2]); d = (a[0], cy + h * 0.42, a[2])
    quad_h(mb, a, b, cc, d, face_mat, (uz[0], 0, uz[2]))
    return ux, uz


def _text_plane(mb, text, size, cx, cy, cz, yaw, mat="text_red", font=FONT_KAI,
                vertical=False, step=None, extrude=0.015, offset=0.05, spacing=1.0):
    ca, sa = math.cos(yaw), math.sin(yaw)
    ax = (ca, 0, -sa)
    ay = (0, 1, 0)
    az = (sa, 0, ca)
    ox = cx + az[0] * offset; oz = cz + az[2] * offset
    if vertical:
        add_text_column(mb, text, size, (ox, cy, oz), ax, ay, az, mat, font=font,
                        step=step, extrude=extrude, spacing=spacing)
    else:
        add_text_mb(mb, text, size, (ox, cy, oz), ax, ay, az, mat, font=font,
                    extrude=extrude, align="CENTER", spacing=spacing)


def build_inscriptions(coll):
    mb = MB("Inscriptions_Yunbuqiao")

    # 1) 河山元脉 — official photo yunbuqiao-1, right-to-left; displayed left→right: 脈元山河
    cx, cy, cz = 4.5, 0.0, -12.55
    yaw = 0.12
    _inscr_slab(mb, cx, cy, cz, 2.7, 1.15, yaw=yaw, thick=0.55)
    _text_plane(mb, "脈元山河", 0.58, cx, cy, cz, yaw, "text_red", spacing=1.18, offset=0.33)

    # 2) 雲橋飛瀑 — 1928 杨其观题刻, 云步桥北侧 10 m (版式按竖排推定)
    cx, cy, cz = 7.3, 2.15, -14.1
    yaw = -0.18
    _inscr_slab(mb, cx, cy, cz, 1.2, 3.3, yaw=yaw, thick=0.7)
    _text_plane(mb, "雲橋飛瀑", 0.64, cx, cy, cz, yaw, "text_red", vertical=True, step=0.72, offset=0.40)

    # 3) 籋雲天衢 — 邵元冲题, 云步桥下西首 (竖排)
    cx, cy, cz = -9.9, 1.05, 3.05
    yaw = -0.10
    _inscr_slab(mb, cx, cy, cz, 1.05, 2.3, yaw=yaw, thick=0.55)
    _text_plane(mb, "籋雲天衢", 0.46, cx, cy, cz, yaw, "text_red", vertical=True, step=0.55, offset=0.30)

    # 4) 紅橋飛瀑 — 崖壁题刻 (stops.json history), vertical
    cx, cy, cz = -7.25, 1.6, -13.5
    yaw = 0.18
    _inscr_slab(mb, cx, cy, cz, 1.15, 3.0, yaw=yaw, thick=0.65)
    _text_plane(mb, "紅橋飛瀑", 0.58, cx, cy, cz, yaw, "text_red", vertical=True, step=0.66, offset=0.37)

    # 5) 雲步橋 tablet on the east approach (1937 杨承训题; 版式未证，竖排示意)
    tx, tz = 8.8, 4.6
    yaw = 0.06
    box(mb, tx - 0.85, tx + 0.85, 0.0, 0.34, tz - 0.45, tz + 0.45, "granite_dark")
    _inscr_slab(mb, tx, 1.35, tz, 1.25, 1.95, yaw=yaw, thick=0.28)
    _text_plane(mb, "雲步橋", 0.52, tx, 1.55, tz, yaw, "text_red", vertical=True, step=0.58, offset=0.15)
    _text_plane(mb, "民國二十六年楊承訓題", 0.095, tx - 0.42, 1.42, tz, yaw, "text_dark",
                vertical=True, step=0.125, offset=0.15)
    # small stone top cap
    box(mb, tx - 0.66, tx + 0.66, 2.3, 2.42, tz - 0.22, tz + 0.22, "granite_warm")

    return mb.finalize(coll)


# ---------------------------------------------------------------------------
# Vegetation
# ---------------------------------------------------------------------------
def _blocked_tree(x, z):
    # paths, terraces, bridge, pool, pavilion, falls + central view corridor
    if -13.0 < x < -5.7 and -2.8 < z < 17.0:
        return True
    if 5.7 < x < 13.2 and -7.2 < z < 15.0:
        return True
    if abs(x) < 7.0 and -14.0 < z < 4.0:
        return True
    if abs(x) < 2.6 and z < -13.0:
        return True
    if math.hypot(x - 9.9, z + 4.3) < 3.9:
        return True
    if -8.5 < x < 17.5 and -13.5 < z < 19.0:
        return True
    return False


def build_vegetation(coll):
    rng = random.Random(20261218)
    mb = MB("Vegetation_Trunks")
    nb = NeedleBuilder()
    sh = MB("Vegetation_Shrubs")

    # chosen feature pines
    feature = [(-11.2, -6.0, 8.5, True), (12.6, -7.4, 8.0, False), (-15.0, 2.8, 9.0, True),
               (15.2, 2.2, 8.4, False), (-7.2, -17.2, 9.5, True), (8.0, -17.5, 9.0, False),
               (11.8, -19.5, 8.2, True), (-12.8, -18.0, 9.0, False), (-17.5, -10.5, 7.8, True),
               (17.4, -12.4, 7.6, False), (14.0, -25.0, 9.0, True), (-10.5, -24.5, 8.6, False),
               (-13.5, 12.0, 8.4, False), (18.0, 6.0, 8.0, True), (-11.6, 8.6, 7.4, True)]
    for (x, z, h, light) in feature:
        y = terrain_y(x, z)
        add_simple_pine(mb, nb, x, y, z, h, rng, light=light, detail=1.15)

    # background pines: rejection sampling
    count = 0
    tries = 0
    while count < 30 and tries < 900:
        tries += 1
        x = rng.uniform(-27.5, 27.5); z = rng.uniform(-30.0, 22.5)
        y = terrain_y(x, z)
        if y < -1.7 or _blocked_tree(x, z):
            continue
        h = rng.uniform(4.5, 8.5)
        # far ones get cheap pines
        add_simple_pine(mb, nb, x, y, z, h, rng, light=(rng.random() < 0.25), detail=0.9)
        count += 1

    # leafy green trees
    count = 0; tries = 0
    while count < 16 and tries < 600:
        tries += 1
        x = rng.uniform(-26, 26); z = rng.uniform(-29, 21)
        y = terrain_y(x, z)
        if y < -0.5 or _blocked_tree(x, z):
            continue
        if abs(x) < 9.0 and z < -12.0:
            continue
        add_leaf_tree(mb, nb, x, y, z, rng.uniform(4.5, 8.5), rng, spread=1.0)
        count += 1

    # a few autumn accents
    for (x, z, h) in [(17.0, 7.6, 5.5), (-15.5, 8.0, 6.0), (17.6, -5.0, 5.2), (-17.0, -6.5, 5.8)]:
        add_autumn_tree(mb, nb, x, terrain_y(x, z), z, h, rng)

    # shrubs along banks / path edge (alpha leaf cards + small pads)
    count = 0; tries = 0
    while count < 56 and tries < 800:
        tries += 1
        x = rng.uniform(-20, 20); z = rng.uniform(-28, 18)
        y = terrain_y(x, z)
        if y < -2.5 or _blocked_tree(x, z):
            continue
        s = rng.uniform(0.45, 1.0)
        mat = "leaf_green" if rng.random() < 0.6 else "leaf_dark"
        add_spray(nb, (x, y + s * 0.5, z), s * 1.15, rng.uniform(0, math.pi), mat, tilt=0.1)
        add_flat_card(nb, (x, y + s * 0.6, z), s * 1.25, rng.uniform(0, math.pi), mat, tilt=0.3)
        count += 1

    mb.finalize(coll)
    nb.finalize(coll)
    sh.finalize(coll)


# ---------------------------------------------------------------------------
# Cameras
# ---------------------------------------------------------------------------
CAMERAS = [
    dict(id="hero", name="云步桥 · 云桥飞瀑（东南望西北）",
         position=[12.8, 5.2, 12.8], target=[0.0, -0.4, -5.8], fov=52),
    dict(id="waterfall", name="云桥飞瀑 · 御帐坪崖壁仰观",
         position=[2.6, 1.2, -3.0], target=[0.2, -0.6, -11.4], fov=58),
    dict(id="bridge_detail", name="云步桥 · 单孔石拱近景",
         position=[-10.5, 1.9, 7.4], target=[0.0, -1.0, -0.6], fov=46),
    dict(id="zhuoquan", name="酌泉亭与潭边",
         position=[12.4, 5.2, 3.6], target=[9.5, 2.2, -4.1], fov=50),
    dict(id="overview", name="云步桥峡谷全景 · 东南俯瞰",
         position=[18.0, 19.0, 24.0], target=[0.0, -1.0, -5.0], fov=52),
]


def build():
    c = new_coll("yunbuqiao")
    build_terrain(c)
    build_water(c)
    build_bridge(c)
    build_paving_and_stairs(c)
    build_pavilion(c)
    build_rocks(c)
    build_inscriptions(c)
    build_vegetation(c)
    return {"cameras": CAMERAS, "defaultCamera": "hero",
            "originNote": "局部米制坐标：+X 东、+Y 上、+Z 南（北=−Z）。原点在云步桥桥面中心；y=0 为桥面（海拔约 892 m），潭面 y≈−2.95，御帐坪崖顶 y≈1.0。GLB 根节点 scale=1，1 单位=1 米。",
            "orbit": {"target": [0.0, 0.0, -4.0], "minDistance": 2.0, "maxDistance": 95.0}}