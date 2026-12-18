# -*- coding: utf-8 -*-
"""Mesh + material helpers for the batch-summit-b builds (bpy only, contract axes: x east, y up, z south)."""
import bpy, math, random
from mathutils import Vector

FONT_KAI = r'C:\Windows\Fonts\simkai.ttf'
FONT_SONG = r'C:\Windows\Fonts\simsun.ttc'
UV_TILE = {}
UV_DEFAULT = 2.0
_FONT_CACHE = {}


def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_lin(hx):
    hx = hx.lstrip('#')
    return tuple(srgb_to_lin(int(hx[i:i + 2], 16) / 255.0) for i in (0, 2, 4))


def make_material(name, hexcol, metallic=0.0, rough=0.8, emission=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    col = hex_lin(hexcol)
    bsdf.inputs['Base Color'].default_value = (*col, 1.0)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = rough
    if emission > 0:
        bsdf.inputs['Emission Color'].default_value = (*col, 1.0)
        bsdf.inputs['Emission Strength'].default_value = emission
    m.use_backface_culling = False
    m.diffuse_color = (*[c ** (1 / 2.2) for c in col], 1.0)
    return m


def add_box_uv(me, tiles=None, default=None):
    """Box-projected UVs in world metres (Blender coords: x east, y north, z up)."""
    tiles = UV_TILE if tiles is None else tiles
    if default is None:
        default = UV_DEFAULT
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    uvl = me.uv_layers.new(name='UVMap')
    data = uvl.data
    mnames = [m.name if m else '' for m in me.materials]
    vs = me.vertices
    loops = me.loops
    for poly in me.polygons:
        mi = poly.material_index
        mn = mnames[mi] if mi < len(mnames) else ''
        tile = float(tiles.get(mn, default))
        n = poly.normal
        ax = 2
        if abs(n.x) > abs(n.y) and abs(n.x) >= abs(n.z):
            ax = 0
        elif abs(n.y) > abs(n.z) and abs(n.y) > abs(n.x):
            ax = 1
        off = (sum(ord(c) for c in mn) % 53) * 0.043
        for li in range(poly.loop_start, poly.loop_start + poly.loop_total):
            co = vs[loops[li].vertex_index].co
            if ax == 2:
                u, v = co.x, co.y
            elif ax == 0:
                u, v = co.y, co.z
            else:
                u, v = co.x, co.z
            data[li].uv = (u / tile + off, v / tile + off * 0.7)


class MB:
    """Accumulate contract-space geometry (x east, y up, z south) with per-face material + optional uv/colour."""

    def __init__(self, name):
        self.name = name
        self.verts = []
        self.faces = []
        self.fmats = []
        self.fsmooth = []
        self.fcols = []
        self.fuv = []
        self.has_vcol = False
        self.has_uv = False

    def add(self, pts, mat, smooth=False, cols=None, uvs=None):
        i0 = len(self.verts)
        self.verts.extend([(float(p[0]), float(p[1]), float(p[2])) for p in pts])
        self.faces.append(tuple(range(i0, i0 + len(pts))))
        self.fmats.append(mat)
        self.fsmooth.append(bool(smooth))
        self.fcols.append(cols)
        self.fuv.append(uvs)
        if cols is not None:
            self.has_vcol = True
        if uvs is not None:
            self.has_uv = True
        return i0

    def quad(self, a, b, c, d, mat, smooth=False, cols=None, uvs=None):
        return self.add((a, b, c, d), mat, smooth, cols, uvs)

    def tri(self, a, b, c, mat, smooth=False, cols=None, uvs=None):
        return self.add((a, b, c), mat, smooth, cols, uvs)

    def merge(self, other):
        base = len(self.verts)
        self.verts.extend(other.verts)
        self.faces.extend(tuple(i + base for i in f) for f in other.faces)
        self.fmats.extend(other.fmats)
        self.fsmooth.extend(other.fsmooth)
        self.fcols.extend(other.fcols)
        self.fuv.extend(other.fuv)
        self.has_vcol = self.has_vcol or other.has_vcol
        self.has_uv = self.has_uv or other.has_uv

    def finalize(self, collection, mats):
        names = []
        for mn in self.fmats:
            if mn not in names:
                names.append(mn)
        me = bpy.data.meshes.new(self.name)
        bv = [(p[0], -p[2], p[1]) for p in self.verts]
        me.from_pydata(bv, [], [list(f) for f in self.faces])
        for mn in names:
            me.materials.append(mats[mn])
        mi = {n: i for i, n in enumerate(names)}
        me.polygons.foreach_set('material_index', [mi[m] for m in self.fmats])
        me.polygons.foreach_set('use_smooth', self.fsmooth)
        me.update()
        add_box_uv(me)
        # explicit uvs override
        if self.has_uv:
            uvl = me.uv_layers.active.data
            li = 0
            for fi, poly in enumerate(me.polygons):
                uvs = self.fuv[fi]
                if uvs is not None:
                    for k, uv in enumerate(uvs):
                        uvl[poly.loop_start + k].uv = uv
        if self.has_vcol:
            attr = me.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='CORNER')
            flat = []
            for fi, f in enumerate(self.faces):
                cols = self.fcols[fi]
                if cols is None:
                    for _ in f:
                        flat.extend((1.0, 1.0, 1.0, 1.0))
                else:
                    for c in cols:
                        flat.extend((c[0], c[1], c[2], 1.0))
            attr.data.foreach_set('color', flat)
            try:
                me.color_attributes.active_color_index = 0
                me.color_attributes.render_color_index = 0
            except Exception:
                pass
        me.update()
        ob = bpy.data.objects.new(self.name, me)
        collection.objects.link(ob)
        return ob


def obox(mb, c, ux, uy, uz, hx, hy, hz, mat, cols=None):
    """Oriented box. c centre, unit axes ux/uy/uz, half sizes hx/hy/hz."""
    def P(sx, sy, sz):
        return (c[0] + ux[0] * hx * sx + uy[0] * hy * sy + uz[0] * hz * sz,
                c[1] + ux[1] * hx * sx + uy[1] * hy * sy + uz[1] * hz * sz,
                c[2] + ux[2] * hx * sx + uy[2] * hy * sy + uz[2] * hz * sz)
    F = [
        [(1, -1, -1), (1, 1, -1), (1, 1, 1), (1, -1, 1)],
        [(-1, -1, -1), (-1, -1, 1), (-1, 1, 1), (-1, 1, -1)],
        [(-1, 1, -1), (-1, 1, 1), (1, 1, 1), (1, 1, -1)],
        [(-1, -1, -1), (1, -1, -1), (1, -1, 1), (-1, -1, 1)],
        [(-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)],
        [(-1, -1, -1), (-1, 1, -1), (1, 1, -1), (1, -1, -1)],
    ]
    for face in F:
        mb.add([P(*s) for s in face], mat, False, cols)


def box(mb, x0, x1, y0, y1, z0, z1, mat):
    """Axis-aligned box from min/max contract coords."""
    c = ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    obox(mb, c, (1, 0, 0), (0, 1, 0), (0, 0, 1), abs(x1 - x0) / 2, abs(y1 - y0) / 2, abs(z1 - z0) / 2, mat)


def bar(mb, p0, p1, r, mat, sides=4, up_hint=(0, 1, 0)):
    """Prism between two world points."""
    ax = (p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2])
    L = math.sqrt(sum(v * v for v in ax))
    if L < 1e-6:
        return
    ax = (ax[0] / L, ax[1] / L, ax[2] / L)
    uh = up_hint
    sx = ax[1] * uh[2] - ax[2] * uh[1]
    sy = ax[2] * uh[0] - ax[0] * uh[2]
    sz = ax[0] * uh[1] - ax[1] * uh[0]
    sl = math.sqrt(sx * sx + sy * sy + sz * sz)
    if sl < 1e-6:
        sx, sy, sz = 1, 0, 0; sl = 1
    sx, sy, sz = sx / sl, sy / sl, sz / sl
    uy = (sy * ax[2] - sz * ax[1], sz * ax[0] - sx * ax[2], sx * ax[1] - sy * ax[0])
    rings = []
    for p in (p0, p1):
        ring = []
        for k in range(sides):
            a = 2 * math.pi * (k + 0.5) / sides
            ca, sa = math.cos(a), math.sin(a)
            ring.append((p[0] + (sx * ca + uy[0] * sa) * r,
                         p[1] + (sy * ca + uy[1] * sa) * r,
                         p[2] + (sz * ca + uy[2] * sa) * r))
        rings.append(ring)
    for k in range(sides):
        k2 = (k + 1) % sides
        mb.quad(rings[0][k], rings[0][k2], rings[1][k2], rings[1][k], mat)
    mb.add(list(reversed(rings[0])), mat)
    mb.add(rings[1], mat)


def beam(mb, p0, p1, w, h, mat, up=(0, 1, 0)):
    """Rectangular beam between two points (w across, h vertical-ish)."""
    ax = (p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2])
    L = math.sqrt(sum(v * v for v in ax))
    if L < 1e-6:
        return
    ax = (ax[0] / L, ax[1] / L, ax[2] / L)
    sx = ax[1] * up[2] - ax[2] * up[1]
    sy = ax[2] * up[0] - ax[0] * up[2]
    sz = ax[0] * up[1] - ax[1] * up[0]
    sl = math.sqrt(sx * sx + sy * sy + sz * sz) or 1.0
    ux = (sx / sl, sy / sl, sz / sl)
    uy = (ux[1] * ax[2] - ux[2] * ax[1], ux[2] * ax[0] - ux[0] * ax[2], ux[0] * ax[1] - ux[1] * ax[0])
    c = ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2)
    obox(mb, c, ax, ux, uy, L / 2, w / 2, h / 2, mat)


def add_text_mb(mb, text, size, origin, ax, ay, az, mat, font=FONT_KAI,
                extrude=0.015, align='CENTER', spacing=1.0, line_spacing=1.0):
    cu = bpy.data.curves.new('tmp_text', type='FONT')
    cu.body = text
    if font not in _FONT_CACHE:
        _FONT_CACHE[font] = bpy.data.fonts.load(font)
    cu.font = _FONT_CACHE[font]
    cu.size = size
    cu.resolution_u = 2
    cu.align_x = align
    cu.align_y = 'CENTER'
    cu.extrude = extrude
    cu.space_character = spacing
    cu.space_line = line_spacing
    ob = bpy.data.objects.new('tmp_text_obj', cu)
    bpy.context.scene.collection.objects.link(ob)
    deps = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(deps))
    bpy.context.scene.collection.objects.unlink(ob)
    bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.curves.remove(cu)
    base = len(mb.verts)
    for v in me.vertices:
        x, y, z = v.co.x, v.co.y, v.co.z
        mb.verts.append((origin[0] + ax[0] * x + ay[0] * y + az[0] * z,
                         origin[1] + ax[1] * x + ay[1] * y + az[1] * z,
                         origin[2] + ax[2] * x + ay[2] * y + az[2] * z))
    for p in me.polygons:
        mb.faces.append(tuple(base + i for i in p.vertices))
        mb.fmats.append(mat)
        mb.fsmooth.append(False)
        mb.fcols.append(None)
        mb.fuv.append(None)
    bpy.data.meshes.remove(me)
    return base


def add_text_column(mb, text, size, origin, ax, ay, az, mat, font=FONT_KAI,
                    step=None, extrude=0.015, spacing=1.0):
    chars = [c for c in text if not c.isspace()]
    n = len(chars)
    if step is None:
        step = size * 1.06
    total = step * (n - 1)
    for i, ch in enumerate(chars):
        oy = total / 2 - i * step
        add_text_mb(mb, ch, size, (origin[0] + ay[0] * oy, origin[1] + ay[1] * oy, origin[2] + ay[2] * oy),
                    ax, ay, az, mat, font=font, extrude=extrude, align='CENTER', spacing=spacing)


def blob(mb, c, rx, ry, rz, mat, seg=7, rings=3, jitter=0.06, rng=None, smooth=True):
    cx, cy, cz = c
    pts = []
    for j in range(rings):
        t = (j + 1) / (rings + 1)
        lat = math.pi * (t - 0.5)
        rr = math.cos(lat); yy = math.sin(lat)
        row = []
        for k in range(seg):
            a = 2 * math.pi * k / seg + j * 0.31
            jr = 1.0 + (rng.uniform(-jitter, jitter) if rng else 0.0)
            row.append((cx + math.cos(a) * rx * rr * jr, cy + yy * ry * (1 + (rng.uniform(-jitter, jitter) if rng else 0)), cz + math.sin(a) * rz * rr * jr))
        pts.append(row)
    bot = (cx, cy - ry * 1.02, cz)
    top = (cx, cy + ry * 1.02, cz)
    for k in range(seg):
        mb.tri(bot, pts[0][(k + 1) % seg], pts[0][k], mat, smooth)
    for j in range(rings - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            mb.quad(pts[j][k], pts[j][k2], pts[j + 1][k2], pts[j + 1][k], mat, smooth)
    for k in range(seg):
        mb.tri(pts[-1][k], pts[-1][(k + 1) % seg], top, mat, smooth)


def rock(mb, c, size, mat, rng, seg=6, rings=3):
    cx, cy, cz = c
    sx, sy, sz = size
    pts = []
    for j in range(rings):
        lat = math.pi * ((j + 0.5) / rings - 0.5)
        rr = math.cos(lat); yy = math.sin(lat)
        row = []
        for k in range(seg):
            a = 2 * math.pi * k / seg + j * 0.4
            jr = rng.uniform(0.78, 1.18)
            row.append((cx + math.cos(a) * sx * rr * jr, cy + yy * sy * (0.9 + 0.2 * rng.random()), cz + math.sin(a) * sz * rr * jr))
        pts.append(row)
    bot = (cx + rng.uniform(-0.2, 0.2) * sx, cy - sy, cz + rng.uniform(-0.2, 0.2) * sz)
    top = (cx + rng.uniform(-0.2, 0.2) * sx, cy + sy, cz + rng.uniform(-0.2, 0.2) * sz)
    for k in range(seg):
        mb.tri(bot, pts[0][(k + 1) % seg], pts[0][k], mat, False)
    for j in range(rings - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            mb.quad(pts[j][k], pts[j][k2], pts[j + 1][k2], pts[j + 1][k], mat, False)
    for k in range(seg):
        mb.tri(pts[-1][k], pts[-1][(k + 1) % seg], top, mat, False)


def uv_panel(mb, p0, p1, p2, p3, mat, uvs=((0, 0), (1, 0), (1, 1), (0, 1))):
    """Quad with explicit 0..1 UVs: p0 bottom-left, p1 bottom-right, p2 top-right, p3 top-left as seen from the front."""
    mb.quad(p0, p1, p2, p3, mat, False, None, list(uvs))


def uv_plane(mb, c, right, up, w, h, mat, uvs=((0, 0), (1, 0), (1, 1), (0, 1))):
    """Billboard quad centre c, half-width w/2, half-height h/2; right/up unit vectors."""
    r = (right[0] * w / 2, right[1] * w / 2, right[2] * w / 2)
    u = (up[0] * h / 2, up[1] * h / 2, up[2] * h / 2)
    p0 = (c[0] - r[0] - u[0], c[1] - r[1] - u[1], c[2] - r[2] - u[2])
    p1 = (c[0] + r[0] - u[0], c[1] + r[1] - u[1], c[2] + r[2] - u[2])
    p2 = (c[0] + r[0] + u[0], c[1] + r[1] + u[1], c[2] + r[2] + u[2])
    p3 = (c[0] - r[0] + u[0], c[1] - r[1] + u[1], c[2] - r[2] + u[2])
    mb.quad(p0, p1, p2, p3, mat, False, None, list(uvs))


def polyline_balustrade(mb, pts, y0, height=0.95, post_every=1.7, mat='granite', postmat='granite_dark', with_panel=True):
    """Stone balustrade along a polyline (list of (x,z)); y0 = base height."""
    for i in range(len(pts) - 1):
        x0, z0 = pts[i]; x1, z1 = pts[i + 1]
        L = math.hypot(x1 - x0, z1 - z0)
        if L < 0.05:
            continue
        n = max(1, int(round(L / post_every)))
        dx, dz = (x1 - x0) / L, (z1 - z0) / L
        px, pz = -dz, dx
        for k in range(n + 1):
            t = k / n
            cx = x0 + (x1 - x0) * t; cz = z0 + (z1 - z0) * t
            if i == 0 or k > 0:
                box(mb, cx - 0.13, cx + 0.13, y0, y0 + height + 0.28, cz - 0.13, cz + 0.13, postmat)
                box(mb, cx - 0.18, cx + 0.18, y0 + height + 0.28, y0 + height + 0.40, cz - 0.18, cz + 0.18, mat)
                blob(mb, (cx, y0 + height + 0.48, cz), 0.13, 0.12, 0.13, mat, seg=6, rings=2, smooth=True)
        # rail (top) and optional solid panel
        _rails = [(height - 0.08, height + 0.06, 0.11)]
        if with_panel:
            _rails.append((0.28, height - 0.22, 0.07))
        for (h0, h1, thick) in _rails:
            cp0 = ((x0 + dx * 0.14), y0 + (h0 + h1) / 2, (z0 + dz * 0.14))
            cp1 = ((x1 - dx * 0.14), y0 + (h0 + h1) / 2, (z1 - dz * 0.14))
            beam(mb, cp0, cp1, thick * 2, h1 - h0, mat, up=(0, 1, 0))
        # small vertical bars to read as stone lattice
        nb = max(1, int(L / 0.42)) if with_panel else 0
        for k in range(1, nb):
            t = k / nb
            cx = x0 + (x1 - x0) * t; cz = z0 + (z1 - z0) * t
            box(mb, cx - 0.035, cx + 0.035, y0 + 0.28, y0 + height - 0.22, cz - 0.035, cz + 0.035, mat)


def stone_post(mb, x, z, y0, h=1.3, w=0.26, mat='granite', capmat='granite_dark'):
    box(mb, x - w / 2, x + w / 2, y0, y0 + h, z - w / 2, z + w / 2, mat)
    box(mb, x - w * 0.68, x + w * 0.68, y0 + h, y0 + h + 0.14, z - w * 0.68, z + w * 0.68, capmat)
    blob(mb, (x, y0 + h + 0.3, z), w * 0.52, w * 0.46, w * 0.52, mat, seg=6, rings=2, smooth=True)