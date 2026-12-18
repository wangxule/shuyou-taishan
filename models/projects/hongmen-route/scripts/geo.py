"""Low-level procedural geometry accumulator for the Hongmen route sandbox."""
import math, random
import numpy as np


class Acc:
    def __init__(self):
        self.b = {}
    def add(self, mat, verts, faces):
        d = self.b.setdefault(mat, {'v': [], 'f': []})
        base = len(d['v'])
        d['v'].extend((float(v[0]), float(v[1]), float(v[2])) for v in verts)
        d['f'].extend(tuple(base + i for i in f) for f in faces)
    def tris(self):
        return sum(len(f) - 2 for d in self.b.values() for f in d['f'])
    def verts(self):
        return sum(len(d['v']) for d in self.b.values())


def _rot(x, z, deg):
    if not deg: return x, z
    r = math.radians(deg); c, s = math.cos(r), math.sin(r)
    return x * c - z * s, x * s + z * c


def box(a, mat, cx, y0, cz, sx, sy, sz, rot=0.0):
    hx, hz = sx / 2.0, sz / 2.0
    ring = [(-hx, -hz), (-hx, hz), (hx, hz), (hx, -hz)]
    vs = []
    for (x, z) in ring:
        rx, rz = _rot(x, z, rot); vs.append((cx + rx, y0, cz + rz))
    for (x, z) in ring:
        rx, rz = _rot(x, z, rot); vs.append((cx + rx, y0 + sy, cz + rz))
    fs = [(4, 5, 6, 7), (3, 2, 1, 0), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (3, 0, 4, 7)]
    a.add(mat, vs, fs)


def boxc(a, mat, cx, cy, cz, sx, sy, sz, rot=0.0):
    box(a, mat, cx, cy - sy / 2.0, cz, sx, sy, sz, rot)


def cyl(a, mat, cx, y0, cz, r0, h, r1=None, sides=8, rot=0.0, cap=True):
    if r1 is None: r1 = r0
    vs = []
    for (r, y) in ((r0, y0), (r1, y0 + h)):
        for k in range(sides):
            ang = 2 * math.pi * k / sides + math.radians(rot)
            vs.append((cx + r * math.cos(ang), y, cz + r * math.sin(ang)))
    fs = []
    for k in range(sides):
        k2 = (k + 1) % sides
        fs.append((k, sides + k, sides + k2, k2))
    if cap:
        fs.append(tuple(reversed(range(sides, 2 * sides))))
        fs.append(tuple(range(sides)))
    a.add(mat, vs, fs)


def cone(a, mat, cx, y0, cz, r, h, sides=7, rot=0.0):
    cyl(a, mat, cx, y0, cz, r, h, 0.001, sides=sides, rot=rot, cap=True)


def sphere(a, mat, cx, cy, cz, rx, ry=None, rz=None, seg=8, rings=5, jitter=0.0, seed=0, flat_bottom=False):
    ry = rx if ry is None else ry; rz = rx if rz is None else rz
    rng = random.Random(seed)
    vs = [(cx, cy + ry, cz)]
    for i in range(1, rings):
        th = math.pi * i / rings
        sy = math.cos(th); sr = math.sin(th)
        for k in range(seg):
            ph = 2 * math.pi * k / seg
            j = 1.0 + jitter * (rng.random() * 2 - 1)
            vs.append((cx + rx * sr * math.cos(ph) * j, cy + ry * sy * j, cz + rz * sr * math.sin(ph) * j))
    vs.append((cx, cy - ry, cz))
    fs = []
    last = len(vs) - 1
    for k in range(seg):
        fs.append((0, 1 + (k + 1) % seg, 1 + k))
    for i in range(rings - 2):
        r0 = 1 + i * seg; r1 = r0 + seg
        for k in range(seg):
            k2 = (k + 1) % seg
            fs.append((r0 + k, r0 + k2, r1 + k2, r1 + k))
    r0 = 1 + (rings - 2) * seg
    for k in range(seg):
        fs.append((last, r0 + k, r0 + (k + 1) % seg))
    if flat_bottom:
        for i, v in enumerate(vs):
            if v[1] < cy - ry * 0.3: vs[i] = (v[0], cy - ry * 0.3, v[2])
    a.add(mat, vs, fs)


def rock(a, mat, cx, y0, cz, sx, sy, sz, seed=0, seg=7, rings=4, rot=0.0):
    # irregular boulder; base sits on y0 (approx)
    rng = random.Random(seed * 7919 + 17)
    vs = [(0.0, sy * 1.0, 0.0)]
    for i in range(1, rings):
        th = math.pi * i / rings
        for k in range(seg):
            ph = 2 * math.pi * k / seg + (i % 2) * 0.35
            rad = 0.82 + 0.28 * rng.random()
            x = math.sin(th) * math.cos(ph) * sx * 0.5 * rad
            z = math.sin(th) * math.sin(ph) * sz * 0.5 * rad
            y = math.cos(th) * sy * 0.8 + sy * 0.32
            vs.append((x, y, z))
    vs.append((0.0, -sy * 0.16, 0.0))
    last = len(vs) - 1
    fs = []
    for k in range(seg):
        fs.append((0, 1 + (k + 1) % seg, 1 + k))
    for i in range(rings - 2):
        r0 = 1 + i * seg; r1 = r0 + seg
        for k in range(seg):
            k2 = (k + 1) % seg
            fs.append((r0 + k, r0 + k2, r1 + k2, r1 + k))
    r0 = 1 + (rings - 2) * seg
    for k in range(seg):
        fs.append((last, r0 + k, r0 + (k + 1) % seg))
    if rot:
        vs = [(cx + x * math.cos(math.radians(rot)) - z * math.sin(math.radians(rot)), y0 + y, cz + x * math.sin(math.radians(rot)) + z * math.cos(math.radians(rot))) for (x, y, z) in vs]
    else:
        vs = [(cx + x, y0 + y, cz + z) for (x, y, z) in vs]
    a.add(mat, vs, fs)


def hip(a, mat, cx, y0, cz, w, d, h, rw=0.42, rot=0.0):
    """Closed hip roof: rectangle base, ridge along local x, ridge length = rw*w."""
    hw, hd = w / 2.0, d / 2.0; hr = rw * w / 2.0
    base = [(-hw, 0, hd), (hw, 0, hd), (hw, 0, -hd), (-hw, 0, -hd)]
    ridge = [(-hr, h, 0), (hr, h, 0)]
    pts = base + ridge
    vs = [(cx + _rot(x, z, rot)[0], y0 + y, cz + _rot(x, z, rot)[1]) for (x, y, z) in pts]
    fs = [(0, 1, 5, 4), (2, 3, 4, 5), (3, 0, 4), (1, 2, 5), (0, 3, 2, 1)]
    a.add(mat, vs, fs)


def gable(a, mat, cx, y0, cz, w, d, h, rot=0.0):
    hw, hd = w / 2.0, d / 2.0
    pts = [(-hw, 0, hd), (hw, 0, hd), (hw, 0, -hd), (-hw, 0, -hd), (-hw, h, 0), (hw, h, 0)]
    vs = [(cx + _rot(x, z, rot)[0], y0 + y, cz + _rot(x, z, rot)[1]) for (x, y, z) in pts]
    fs = [(0, 1, 5, 4), (2, 3, 4, 5), (3, 0, 4), (1, 2, 5), (0, 3, 2, 1)]
    a.add(mat, vs, fs)


def roof(a, mat, trim, cx, y0, cz, w, d, h, rot=0.0, rw=0.40, eave=0.10, ridge_trim=True):
    """Chinese hip roof: eave slab, hip body, gold ridge line, upturned corner horns."""
    if eave > 0:
        box(a, mat, cx, y0 - 0.035, cz, w + 2 * eave, 0.055, d + 2 * eave, rot)
    hip(a, mat, cx, y0 + 0.02, cz, w, d, h, rw=rw, rot=rot)
    if ridge_trim:
        box(a, trim, cx, y0 + h - 0.012, cz, rw * w + 0.05, 0.045, 0.075, rot)
    # upturned gold horn tips at the four eave corners
    for sxn in (-1, 1):
        for szn in (-1, 1):
            lx = sxn * (w / 2 + eave); lz = szn * (d / 2 + eave)
            x, z = _rot(lx, lz, rot)
            box(a, trim, cx + x, y0 + 0.005, cz + z, 0.13, 0.075, 0.13, rot + 45)
            box(a, trim, cx + x, y0 + 0.06, cz + z, 0.055, 0.11, 0.055, rot + 45)


def bar(a, mat, p0, p1, w=0.04, h=0.04, y_center=None):
    """Horizontal bar between p0=(x,z), p1=(x,z); bottom at y0/y1 given separately? Simpler: p0,p1=(x,y,z)."""
    (x0, y0, z0), (x1, y1, z1) = p0, p1
    dx, dy, dz = x1 - x0, y1 - y0, z1 - z0
    L = math.sqrt(dx * dx + dz * dz) or 1e-6
    ux, uz = dx / L, dz / L
    px, pz = -uz * w / 2.0, ux * w / 2.0
    vs = []
    for (bx, by, bz) in ((x0, y0, z0), (x1, y1, z1)):
        vs += [(bx - px, by - h / 2, bz - pz), (bx - px, by + h / 2, bz - pz), (bx + px, by + h / 2, bz + pz), (bx + px, by - h / 2, bz + pz)]
    fs = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    a.add(mat, vs, fs)


def rod(a, mat, p0, p1, r=0.02, sides=4):
    """Thin 3D rod between two points (posts, cables, ropes)."""
    p0 = np.array(p0, dtype=float); p1 = np.array(p1, dtype=float)
    axis = p1 - p0; L = np.linalg.norm(axis)
    if L < 1e-6: return
    axis = axis / L
    ref = np.array([0.0, 1.0, 0.0]) if abs(axis[1]) < 0.9 else np.array([1.0, 0.0, 0.0])
    u = np.cross(axis, ref); u /= np.linalg.norm(u)
    v = np.cross(axis, u)
    vs = []
    for p in (p0, p1):
        for k in range(sides):
            ang = 2 * math.pi * k / sides
            q = p + (u * math.cos(ang) + v * math.sin(ang)) * r
            vs.append(tuple(q))
    fs = []
    for k in range(sides):
        k2 = (k + 1) % sides
        fs.append((k, sides + k, sides + k2, k2))
    fs.append(tuple(reversed(range(sides, 2 * sides))))
    fs.append(tuple(range(sides)))
    a.add(mat, vs, fs)


def arch_wall(a, mat, ringmat, cx, y0, cz, w, h, t, aw, spring, rot=0.0):
    """A wall with a semicircular arched opening facing +z (south). Local x=width, z=thickness."""
    R = aw / 2.0; th = 0.13
    def addq(pts):
        # pts local (x,y,z) -> world
        vs = []
        for (lx, ly, lz) in pts:
            rx, rz = _rot(lx, lz, rot); vs.append((cx + rx, y0 + ly, cz + rz))
        a.add(mat, vs, [tuple(range(len(vs)))])
    # side piers
    for sgn in (-1, 1):
        pw = w / 2.0 - R
        lx = sgn * (R + pw / 2.0)
        rx, rz = _rot(lx, 0, rot)
        box(a, mat, cx + rx, y0, cz + rz, pw, spring + R, t, rot)
    # top lintel
    lx0, lz0 = _rot(0, 0, rot)
    box(a, mat, cx + lx0, y0 + spring + R, cz + lz0, aw, h - spring - R, t, rot)
    # spandrel slices + intrados
    n = 7
    for k in range(n):
        x0 = -R + 2 * R * k / n; x1 = -R + 2 * R * (k + 1) / n
        yb0 = spring + math.sqrt(max(0.0, R * R - x0 * x0))
        yb1 = spring + math.sqrt(max(0.0, R * R - x1 * x1))
        # front + back faces (z = +t/2, -t/2)
        for zz, flip in ((t / 2.0, False), (-t / 2.0, True)):
            pts = [(x0, yb0, zz), (x1, yb1, zz), (x1, spring + R, zz), (x0, spring + R, zz)]
            if flip: pts = list(reversed(pts))
            addq(pts)
        # intrados (inner arch surface)
        addq([(x0, yb0, t / 2.0), (x0, yb0, -t / 2.0), (x1, yb1, -t / 2.0), (x1, yb1, t / 2.0)])
    # decorative arch ring on the front face
    if ringmat:
        for k in range(10):
            a0 = math.pi * k / 10.0; a1 = math.pi * (k + 1) / 10.0
            r_out = R + 0.105; zz = t / 2.0 + 0.012
            pts = [(r_out * math.cos(a0), spring + r_out * math.sin(a0) + 0.03, zz),
                   (r_out * math.cos(a1), spring + r_out * math.sin(a1) + 0.03, zz),
                   (R * math.cos(a1), spring + R * math.sin(a1), zz),
                   (R * math.cos(a0), spring + R * math.sin(a0), zz)]
            addq(pts)


def quad(a, mat, pts, double=False):
    vs = [tuple(p) for p in pts]
    fs = [tuple(range(len(vs)))]
    if double:
        fs.append(tuple(reversed(range(len(vs)))))
    a.add(mat, vs, fs)


def ribbon(a, mat, left, right, y_off=0.0, double=False):
    """Quad strip between two polylines (lists of (x,y,z) same length)."""
    vs = []; fs = []
    n = len(left)
    for i in range(n):
        vs.append((left[i][0], left[i][1] + y_off, left[i][2])); vs.append((right[i][0], right[i][1] + y_off, right[i][2]))
    for i in range(n - 1):
        f = (2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2)
        fs.append(f)
        if double: fs.append(tuple(reversed(f)))
    a.add(mat, vs, fs)
